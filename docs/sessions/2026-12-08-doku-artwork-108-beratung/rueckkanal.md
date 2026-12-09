# Gemeinsamer Post-Gate-Rückkanal-Review — `ROADMAP #108`

- **Geprüfter Branch / End-Code-HEAD:** `feat/doku-artwork-108` (`c3a2ef286c45b6f76d538bac24f26f21f439eda6`, Basis `main` `76740d2`)
- **Abgenommenes Briefing:** `docs/sessions/2026-12-08-doku-artwork-108-beratung/briefing.md` (`status: approved`, `approved_by: alex`, `approval_quote: "ja go"`)
- **Beteiligte unabhängige Prüfrollen (ungekürzte Rohoutputs im selben Ordner):**
  - Runde 1 (`5f83631`): `rueckkanal-produktberater-r1.md` (`VERDICT: REVISE`), `rueckkanal-advocatus-r1.md` (`VERDICT: APPROVE`)
  - Runde 2 nach Integrations-Fix `c3a2ef2`: `rueckkanal-produktberater-r2.md` (`VERDICT: APPROVE`), `rueckkanal-advocatus-r2.md` (`VERDICT: APPROVE`)
- **Mechanische Integrität & Tests auf `c3a2ef2`:**
  - 4-Punkt-Worktree-Integritätscheck (`PRE == POST`) in Runde 1 und Runde 2 bestanden (`status`/`diff` leer).
  - `backdoor_scan.py` auf `E1`- und `E2`-Patch jeweils Exit `0` (`0` Treffer).
  - Backend (`uv run --python 3.12 ... pytest -q`): `676 passed, 115 subtests passed` (inkl. 23 Tests in `tests/test_roadmap_108_e1_artwork.py` sowie unveränderten `tests/test_artwork_download.py` und `tests/test_roadmap_93_e1_fremdquellen.py`).
  - Frontend (`npm run test:frontend`): `379 pass, 0 fail` (inkl. `tests/frontend/roadmap_108_doku_artwork.test.js` und unverändertem `tests/frontend/film_wizard_artwork.test.js`).
  - 5-Theme Live-Browser-Probe (`1440×960`, Read-Only-Container `mw-probe-108`): `0` Konsolenfehler, `6/6` `1000×1500`-Dual-Poster geladen, automatische 2-Bilder-Hintergrund-Vorauswahl (`✓ 1` + `✓ 2`), 8-s-Polling-Stabilität, Textkontrast `>= 4,5:1` (`4,70:1` bis `12,56:1`) in allen 5 Themes und CLS-freier `2px`-Auswahlring.

---

## 1. Prüfabschnitt je Etappe

### Etappe `E1` — Backend (`gui/mw_metadata.py`, `gui/core/media.py`, `gui/api/search_api.py`, `API.md`, `tests/test_roadmap_108_e1_artwork.py`)
- **`E1-AK1`..`E1-AK6` vollständig erfüllt:**
  - Ephemeral-Staging-Store unter `<tempdir>/mw_artwork_stage` (`0o700`/`0o600`, `^[a-f0-9]{32}$`, `MAX_STAGED_FILES = 200`, `MAX_STAGED_BYTES = 150 MiB`, `STAGED_TTL_SECONDS = 86400`, LRU-Verdrängung, Restart-Adoption) sowie `GET /api/artwork/staged/<candidate_id>` mit `nosniff`, `Content-Security-Policy: default-src 'none'` und `Cache-Control: private, max-age=900`.
  - `mode: "staged"` einzeln und innerhalb von `backdrop: { mode: "multi", items }` nicht-destruktiv für `#95`-Job-Retries implementiert, bei 100 % unverändertem `mode: "url"` und `mode: "upload"`.
  - Geschlossene `MEDIATHEK_IMAGE_DOMAINS`-Allowlist ohne Multi-Tenant-CDNs, echtes TCP-Socket-IP-Pinning je Redirect-Hop (`max_redirects=2`, Mixed-DNS blockiert, hartes `<= 3.0 s`-Gesamtbudget via `_DeadlineGuard`), `8 MiB`-Stream-Limit, EXIF-Thumbnail-sicherer Header-Dimensionsparser (`320×180 .. 36 MP`) und zwingender `ffmpeg -map_metadata -1`-Re-Encode.
  - `og:image`-/JSON-LD-/CDN-Extraktion für `mediathek_item:api:` & `mediathek_item:url:` inkl. `ARTE`/`ARD`/`ZDF`/`3sat`/`SRF`-Upgrader (`attempted_groups < 6` nach `hint`-Skip in `c3a2ef2`).
  - Pfad-/Symlink-/Sample-Confinement in `resolve_inbox_project_media`, `BoundedSemaphore(2)`/`shell=False`, saubere `attached_pic`-Stream-Trennung, schnelle Keyframe-Seeks (`-ss` vor `-i`, Schwarzbild-Ausweich-Seek, `setsar=1`/`yadif`) und veredelte `1000×1500`-Dual-Poster (`Poster-Karte` `y=404` + `Ausschnitt`).
  - Saubere Trennung `tmdb_id` vs. `movie_id`, kuratierte Kandidaten-Reihenfolge und `recommended_backdrop_count = 2` bei `16:9`-Sender-/Coverbild + Video-Szene.
  - *Ampel-Notiz:* Grün (`APPROVED` durch `gpt-6` in Runde 3).

### Etappe `E2` — Frontend & Roadmap (`gui/static/js/film_wizard.js`, `gui/static/index.html`, `gui/static/app.js`, `gui/static/style.css`, `ROADMAP.md`, `tests/frontend/*`)
- **`E2-AK1`..`E2-AK5` vollständig erfüllt:**
  - `mode: "staged"`-Zustandsmaschine (einzeln & gemischt mit `upload`/`url` in `backdrop` `mode: "multi"`), automatische 2-Hintergrundbilder-Vorauswahl (`✓ 1` + `✓ 2`, hart gekappt auf `slice(0, 2)`), quellenneutrale Schritt-4-Zusammenfassung (`Sender-/Video-Vorauswahl · Hintergrundbild: 2 Bilder`).
  - `1:1`-DOM-Parität `index.html` ↔ `buildWizardDom()` (`↻ Andere Szenen`, `↺ Sender & Video`, kontextsensitiv ausgeblendete `#mw-wizard-tmdb-attribution` im reinen Doku-/Lokal-Modus, kein `MM:SS`-Textfeld), `AbortController` + Stale-Guards.
  - CLS-freier `2px`-Auswahlring und WCAG-AA-Kontrast-Tokens über alle 5 Themes außerhalb der E4-Hex-Verbotszone, synchrones Cache-Busting `?v=144`.
  - `ROADMAP #108` als `[x] erledigt` dokumentiert, `ROADMAP #110` als `[ ] Offen` inkl. `<= 36 MP`-Upload-Dimensions-Nachzug ergänzt; Huckepack-Eintrag `#93 + #47` byte-genau in Commit #1 (`bc1104d`) in `VERLAUF.md` übernommen.
  - *Ampel-Notiz:* Gelb (nur wegen Diff-Budget-Hinweis `124 KB > 80 KB` durch die 1.204-zeilige neue Testdatei `roadmap_108_doku_artwork.test.js`; inhaltlich `APPROVED` durch `gpt-6` in Runde 2 ohne offene Findings).

---

## 2. Wechselwirkungen zwischen Etappen (`main..c3a2ef2`)

- **Behobener E1↔E2-Integrationsbefund aus Rückkanal Runde 1 (`c3a2ef2`):** In Runde 1 fiel auf, dass `resolve_doku_artwork_candidates()` bei Rotation von `scene_offset` (`↻ Andere Szenen`) neue zufällige `staged_id`s auch für unveränderte Sender-/Cover-Bilder vergab, wodurch `film_wizard.js` zuvor gewählte Sender-/Cover-Kacheln als verwaist zurücksetzte. Mit dem zweistufigen Basis-Cache `("base", project_real, mtime_ns, mid)` in `c3a2ef2` bleiben alle Sender-/Cover-`staged_id`s über `scene_offset 0..4` stabil (und doppelte HTTP-/`ffprobe`-/`gblur`-Läufe entfallen), während rotierte Szenen-IDs sauber aktualisiert werden.
- **Worker-Durchreichung & Hintergrund-Polling:** `processor.py` speichert `poster.jpg`, `fanart.jpg` und `fanart-1.jpg` über alle Provider (`mediathek`, `manual`/`local_info`, `ofdb`, `tmdb`); das 6-s-Hintergrund-Polling (`loadStatus`) lässt `#modal-film-wizard` und `artworkState` unberührt.

---

## 3. Zurückgestellte Punkte / ROADMAP-Kandidaten

- **`ROADMAP #110` (bereits in `ROADMAP.md` angelegt):** Optionaler 1-Klick-KI-Artwork-Knopf (`2:3`-Poster & `16:9`-Hintergrundbild auf Basis von `mode: "staged"`), Logo-Generator (`clearlogo.png`) sowie der Sicherheits-Nachzug `- [ ] Dimensions-Obergrenze (<= 36 MP) & Test-Fixture-Migration für manuelle Base64-Uploads in decode_and_validate_uploaded_image (mode: "upload")`.
- Optionaler späterer Feinschliff für `4:3`-Archivquellen im `poster_card`-Inlay (`force_original_aspect_ratio=decrease`), während `poster_crop` bereits verzerrungsfrei skaliert.

---

## 4. Abschließendes Urteil

Offene Findings: Keine (`0` `[kritisch]`, `0` `[wichtig]`, `0` `[kosmetisch]`).

VERDICT: APPROVE
ABNAHME: JA
