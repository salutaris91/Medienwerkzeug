# Unabhängiger Post-Gate-Rückkanal- & End-HEAD-Code-Review (`advocatus`) — ROADMAP #108 (Runde 1, `HEAD` `5f83631`)

- **Geprüfter Worktree:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108`
- **Branch / Commit-Kette:** `feat/doku-artwork-108` (`HEAD` `5f8363113636e4d829878b472229be0b00d8e68f`, Basis `main` `76740d2bd4e4abb3d2e62cd5bbc85cfd1e2a86f0`; 4 Commits: `bc1104dc` Huckepack-`VERLAUF`, `845ed57e` Beratungsartefakte/Briefing, `e3b9c69b` E1 Backend, `5f836311` E2 Frontend + `#108`/`#110` Roadmap)
- **Prüfmethode & Transparenzhinweis:** Strikt Read-Only-Quelltext-, Diff-, Mathematik- und Testcode-Verifikation aller geänderten und angrenzenden Dateien gegen `briefing.md` und `advocatus.md`. In dieser Read-Only-Subagent-Sandbox steht kein Shell-/Prozess-Tool zur erneuten Testausführung bereit; sämtliche Produktionspfade, Test-Assertions, Mocks und WCAG-Kontrastwerte wurden Zeile für Zeile statisch gegen den echten Code geprüft.

---

## 1. Prüfung Etappe E1 (Sicherheit, Ressourcen-Guards, Tests)

### 1.1 SSRF-Härtung, Socket-IP-Pinning, Redirects & Deadlines (`E1-AK2`)
- **Strikte Domain-Allowlist ohne Multi-Tenant-CDNs:** `MEDIATHEK_IMAGE_DOMAINS` in `gui/mw_metadata.py:187-198` umfasst exakt die 18 bestehenden `MEDIATHEK_URL_DOMAINS` plus `("ard.de", "srgssr.ch", "apa.at")`. Geteilte Multi-Tenant-CDNs (`akamaihd.net`, `cloudfront.net`, `fastly.net`) sind ausgeschlossen; `validate_tmdb_image_url()` (`gui/mw_metadata.py:1345-1371`) bleibt unangetastet strikt auf `https://image.tmdb.org` beschränkt.
- **Echtes Socket-IP-Pinning gegen DNS-Rebinding (TOCTOU-frei):** `_validate_pinned_url()` (`gui/mw_metadata.py:4568-4619`) blockiert Credentials, Steuerzeichen, URLs `> 2048` Zeichen und Nicht-Standard-Ports (`https:443` für Bilder, `http:80`/`https:443` für Senderseiten). Alle DNS-Antworten aus `_resolve_addrinfo_with_deadline()` müssen ausnahmslos `_is_public_global_ip()` bestehen (gemischte Public+Private-DNS-Antworten werden abgewiesen). `_PinnedHTTPSConnection.connect()` verbindet direkt auf `(self._pinned_ip, self.port)` mit explizitem TLS-SNI `server_hostname`.
- **Redirect-Re-Pinning & hartes 3,0-s-Wall-Clock-Budget:** `_fetch_pinned_bytes()` erlaubt maximal `max_redirects=2` (`301/302/303/307/308`) mit vollständiger Neu-Validierung + Neu-Pinning je Hop. `_DeadlineGuard` klammert DNS-Auflösung, Socket-Connect, Redirects und Chunk-Reads hart auf `<= 3.0 s` Gesamtzeit (`0` Retries bei `404`/`410`/SSRF/Timeout, max. `1` bei `502`/`503` innerhalb der Rest-Deadline).

### 1.2 Stream-Cap, Header-Dimensionsparser & Pflicht-Re-Encode (`E1-AK2`)
- **Vorab-Validierung vor Decoder-Aufruf:** Chunked-Streaming bricht bei `> 8 MiB` bzw. `> 15 MiB` für lokale Sidecars sofort ab. `_detect_image_magic_ext()` akzeptiert ausschließlich echte `JPEG`-, `PNG`- und `WebP`-Magic-Bytes (`SVG`, `HTML`, `GIF` abgewiesen).
- **EXIF-Thumbnail-sicherer Header-Parser:** `_parse_image_dimensions()` (`gui/mw_metadata.py:4422-4484`) parst PNG (`IHDR`), WebP (`VP8 `, `VP8L`, `VP8X`) und überspringt in JPEGs alle Nicht-SOF-Segmente (`APP0..APP15` inkl. eingebetteter EXIF-Thumbnails mit eigenem `SOF0`!) anhand ihrer 16-Bit-Segmentlänge, bevor die Hauptbild-SOF-Marker ausgewertet werden (`320×180 .. 36 MP`).
- **Pflicht-Re-Encode:** `reencode_artwork_to_jpeg()` (`gui/core/media.py:948-958`) transkodiert jedes Bild mit `-max_pixels 36000000 -map_metadata -1 -vf "scale='min(2400,iw)':-2,setsar=1" -pix_fmt yuvj420p -q:v 2` in ein sauberes Standard-JPEG.

### 1.3 Pfad-/Symlink-Confinement & `ffmpeg`-Subprozess-Sicherheit (`E1-AK1`, `E1-AK4`)
- **Inbox-Confinement:** `resolve_inbox_project_media()` (`gui/core/media.py:789-887`) prüft `os.path.realpath` + `os.path.commonpath([real_inbox, real_target]) == real_inbox` + `is_path_allowed()`, traversiert mit `followlinks=False` und filtert Symlinks, Dotfiles, `.part`/`.tmp`/`.crdownload` sowie Sample-Videos aus.
- **Subprozess-Guards & Filtergraphen:** `BoundedSemaphore(2)`, `shell=False`, `stdin=subprocess.DEVNULL`, `timeout=8`, statische Filterkonstanten, saubere `attached_pic`-Trennung, schneller Input-Seek (`-ss` vor `-i`) und Dual-Poster-Erzeugung (`poster_card` `y=404` + `poster_crop`).

### 1.4 Ephemeral-Staging-Store, Auslieferung & 100 % Rückwärtskompatibilität (`E1-AK1`, `E1-AK5`)
- **Staging-Store & HTTP-Endpunkt:** `<tempdir>/mw_artwork_stage` (`0o700`/`0o600`, `200` Dateien / `150 MiB`, `24 h` TTL, LRU, Restart-Adoption); `GET /api/artwork/staged/<path:candidate_id>` prüft `^[a-f0-9]{32}$` vor Dateizugriff und liefert mit `nosniff`, `Content-Security-Policy: default-src 'none'`, `Cache-Control: private, max-age=900` aus.
- **Override-Verarbeitung & Routing:** `mode: "staged"` (einzeln + `multi`) kopiert nicht-destruktiv über `.part` + `os.replace`; `mode: "url"` und `mode: "upload"` blieben unverändert.

---

## 2. Prüfung Etappe E2 (Frontend-Zustandsmaschine, DOM/CSS, Regressionsschutz, Tests)

- **Kein Bruch bestehender TMDb-/Film-Flows:** `isBaseDokuContext()` gibt bei numerischer Schritt-1/2-TMDb-ID sofort `false` zurück.
- **2-Backdrop-Vorauswahl (`✓ 1` + `✓ 2`):** Hart auf `slice(0, 2)` begrenzt bei `recommended_backdrop_count >= 2`.
- **`AbortController` & Stale-Guards:** Sichern Typwechsel, Neuauswahl, Rescan, manuelle TMDb-Suche, `↺ Sender & Video` und `close()` ab.
- **1:1-DOM-Parität & 5-Theme-WCAG-AA-Kontraste:** `index.html` ↔ `buildWizardDom()` synchron; alle 5 Themes erreichen `4,70:1` bis `12,63:1` (`>= 4,5:1`) auf `.mw-wizard-tab.active` / `.mw-wizard-artwork-check` und `4,68:1` bis `10,35:1` (`>= 3,0:1`) auf Auswahl-/Fokusringen bei konstanter `border-width: 2px` außerhalb der E4-Hex-Verbotszone; `?v=144` synchron.

---

## 3. Wechselwirkungen & 6-s-Polling

- `setInterval(loadStatus, 6000)` und `setProjectContext()` greifen nirgends in `#modal-film-wizard` Schritt 3 oder `artworkState` ein.
- Huckepack-Commit `VERLAUF.md` (`bc1104dc`) stimmt byte-genau mit dem Anhang in `STAND.md` überein.

---

## 4. Nummerierte Findings nach Schweregrad

Keine `[kritisch]`- oder `[wichtig]`-Findings.
1. `[kosmetisch]` `gui/core/media.py:736` — `POSTER_CARD_FILTER_COMPLEX` skaliert das Vordergrund-Inlay fest auf `1000:562` (16:9, wie im Briefing spezifiziert); bei seltenen `4:3`-Archivquellen bleibt die Schwester-Kachel `poster_crop` verzerrungsfrei.
2. `[kosmetisch]` Optionale redaktionelle Notiz zu `API.md`.

VERDICT: APPROVE
ABNAHME: JA
