# Projektverlauf – Historie

Hier befindet sich die kumulative Historie des projektfortschritts, ausgelagert aus `STAND.md`.

## 2026-12-09 — ROADMAP #108b (+ Registrierung #111): Offizielle ARTE-`500×750`-Dual-Poster (mit/ohne Titel), Empfehlungsfilter & ARD-Full-HD-Proxy-Entpacker (PR #193)

- **Umsetzung & Review (`55a8f83`, `267d884`, Squash-Merge `cc930c5`):** Schließt drei im Live-Handtest auf dem NAS mit echten *MediathekView*-Downloads (*„Die Rückkehr der Biber – Wilde Baumeister“* [ARTE] & *„alpha-Centauri – Woraus besteht das Universum?“* [ARD-alpha]) gefundene Sender-Besonderheiten direkt in `gui/mw_metadata.py`: (1) **ARTE `2:3`-Dual-Poster (Option A):** `_upgrade_broadcaster_image_urls` und `resolve_doku_artwork_candidates` fragen statt des von `api-cdn.arte.tv` abgelehnten `940×1410` beide offiziellen `2:3`-Hochkantstufen an — `poster` (`500x750?type=TEXT` → `300x450?type=TEXT` → `940x1410`, Badge `Sender · 2:3` auf Platz 1 vorausgewählt) und `poster_clean` (`500x750` → `300x450`, Badge `Sender · 2:3 (ohne Text)` auf Platz 2) sowie wasserzeichenfreie `16:9`-Backdrops (`1920x1080` → `940x530` → bereinigtes Original), abgesichert durch `expected_kind`-Prüfung und zweistufige SHA-256-Deduplizierung (Roh- und JPEG-Bytes) gegen identische Dubletten bei sendungsseitig fehlendem Titel-Overlay. (2) **Orientierungsbewusste Mindestmaße & ARTE-Karussellfilter:** `_meets_min_artwork_dimensions` (`max(w, h) >= 320` & `min(w, h) >= 180`) lässt offizielle `300×450`-Hochkantposter als Fallback zu; `_extract_mediathek_image_urls_from_html` löst ARTE-`/__SIZE__`-Templates auf `/1920x1080` auf und filtert Inline-ARTE-CDN-URLs fremder Nachbar-Sendungen aus Empfehlungsleisten über `primary_arte_bases` aus `og:image`/JSON-LD heraus. (3) **Fail-Closed ARD-`/img?url=`-Proxy-Entpacker:** Entpackt `ardmediathek.de/img?...&url=<encoded>` strikt fail-closed (`https`, `<= 2048` Zeichen, `MEDIATHEK_IMAGE_DOMAINS`) auf `api.ardmediathek.de/image-service/...` (`w=1920`, `1920×1078` statt `994×558`). Huckepack-Übertrag `#108 + #110` in `VERLAUF.md` (`4026` Bytes, SHA-256 verifiziert), `ROADMAP.md` (`#108` ergänzt, Nebenbefund `Doku-Serien`-Suche `type=tv` statt `type=doku` als `#111` erfasst), `scripts/refresh_graphify.sh` und Regressionstests in `tests/test_roadmap_108_e1_artwork.py` (`4 Dateien`, `+244 / -23 Zeilen`). Unabhängiger schreibgeschützter Code-Review (`VERDICT: APPROVE`, `0` Einwände, `PRE == POST`), GitHub-CI (`677` Backend-Pytests + `379` Frontend-Tests + Docker-Build) und Live-Rollout auf dem NAS bestanden.

## 2026-12-09 — ROADMAP #108 (+ Registrierung #110): Schritt-3-Artwork für Dokus & Nicht-TMDb-Medien — Senderbilder, Datei-Cover, veredelte `2:3`-Dual-Poster & `ffmpeg`-Video-Szenen (PR #192)

- **Umsetzung & Reviews (`bc1104d`, `845ed57`, `e3b9c69`, `5f83631`, `c3a2ef2`, `5483466`, Squash-Merge `6ce0a8b`):** Schließt die Schritt-3-Artwork-Lücke für Einzeldokus, öffentlich-rechtliche Mediathek-Sendungen und lokale Aufnahmen ohne TMDb-Eintrag mit `0` neuen Python-Abhängigkeiten in zwei Etappen (`docs/sessions/2026-12-08-doku-artwork-108-beratung/`): (1) **Etappe E1 (Backend — `gui/mw_metadata.py`, `gui/core/media.py`, `gui/api/search_api.py`, `API.md`):** Thread-sicherer Ephemeral-Staging-Store unter `<tempdir>/mw_artwork_stage` (`0o700`/`0o600`, `^[a-f0-9]{32}$`, `200` Dateien / `150 MiB`, `24 h` TTL für lange H.265-Queues, LRU-Verdrängung, Restart-Adoption) mit Auslieferung über `GET /api/artwork/staged/<candidate_id>` (`nosniff`, `CSP: default-src 'none'`, `Cache-Control: private, max-age=900`) und nicht-destruktiver Speicherung `mode: "staged"` (einzeln sowie in `backdrop` `mode: "multi"`) für `#95`-Job-Retries bei unverändertem `mode: "url"`/`"upload"`; SSRF-gehärteter Sender-Bild- & HTML-Abruf auf geschlossener `MEDIATHEK_IMAGE_DOMAINS`-Allowlist ohne Multi-Tenant-CDN-Wildcards mit echtem TCP-Socket-IP-Pinning je Redirect-Hop (`max_redirects=2`, Mixed-DNS blockiert, hartes `<= 3.0 s`-Gesamtbudget via `_DeadlineGuard`), `8 MiB`-Stream-Limit, EXIF-Thumbnail-sicherem Header-Dimensionsparser (`320×180 .. 36 MP`) und zwingendem `ffmpeg -map_metadata -1`-Re-Encode; `og:image`-/JSON-LD-/CDN-Extraktion für `mediathek_item:api:` & `mediathek_item:url:` inkl. `ARTE`/`ARD`/`ZDF`/`3sat`/`SRF`-Upgrader (`attempted_groups < 6` nach `hint`-Skip); pfad-, symlink- und sample-gesicherte Inbox-Auflösung `resolve_inbox_project_media`, `BoundedSemaphore(2)`-`ffprobe`/`ffmpeg`-Kapselung (`shell=False`, `-threads 2`), `attached_pic`-Stream-Trennung, 4 schnelle Keyframe-Szenen (`-ss` vor `-i`, `16/36/58/78 %` + `scene_offset 0..4`, Schwarzbild-Ausweich-Seek, `setsar=1`/`yadif`, `bt2020`-Fallback), veredelte `1000×1500`-Dual-Poster (`Poster-Karte` mit optischer Mitte `y=404` & `gblur=sigma=48` neben randlosem `2:3`-Ausschnitt) sowie zweistufiger Basis-/Offset-Cache `("base", project_real, mtime_ns, mid)` für stabile Sender-/Cover-`staged_id`s über `scene_offset 0..4`. (2) **Etappe E2 (Frontend & Roadmap — `gui/static/js/film_wizard.js`, `gui/static/index.html`, `gui/static/app.js`, `gui/static/style.css`, `ROADMAP.md`):** `mode: "staged"`-Zustandsmaschine inkl. gemischtem Multi-Backdrop, automatische 2-Hintergrundbilder-Vorauswahl (`✓ 1` = Sender/Cover `fanart.jpg`, `✓ 2` = Szene `fanart-1.jpg` bei `recommended_backdrop_count == 2`), `↻ Andere Szenen`, `↺ Sender & Video`, kontextsensitiv ausgeblendete TMDb-Attribution, `AbortController`, 1:1-DOM-Parität `index.html` ↔ `buildWizardDom()`, CLS-freier `2px`-Auswahlring & 5-Theme-WCAG-AA-Kontrast-Tokens (`4,70:1` bis `12,56:1`) außerhalb der E4-Hex-Verbotszone sowie `ROADMAP #108` erledigt und Folge-Kette `ROADMAP #110` (`KI-Artwork-Knopf & Logo-Generator clearlogo.png` inkl. `<= 36 MP`-Upload-Dimensions-Nachzug) neu aufgenommen. Synchrones Cache-Busting `app.js?v=144` / `style.css?v=144` (`utilities.css?v=1` unverändert), Huckepack-Übertrag `#93 + #47` in `VERLAUF.md`, `scripts/refresh_graphify.sh` sowie neue Suiten `tests/test_roadmap_108_e1_artwork.py` und `tests/frontend/roadmap_108_doku_artwork.test.js` (`29 Dateien`, `+5.989 / -121 Zeilen`). 4-Rollen-Beratung, unabhängiger Plan-Review (`APPROVE` R2), Gate-A2 `E1` & `E2` (`standard`, je `APPROVED` durch `gpt-6`, `backdoor_warnings: []`), unabhängiger Post-Gate-Rückkanal (`produktberater` + `advocatus` R2 `ABNAHME: JA` / `VERDICT: APPROVE`), 5-Theme-Browser-Probe (`0` Konsolenfehler) und GitHub-CI (`676` Backend-Pytests + `379` Frontend-Tests + Docker-Build) bestanden; live auf dem NAS ausgerollt und verifiziert (`app.js?v=144`).

## 2026-12-08 — ROADMAP #93 Stufe 1 + #47: Geführter Doku-Assistent, gehärtete Fremdquellen, Medientyp-Umschalter & 1-Klick-Google-Suche (PR #191)

- **Umsetzung & Reviews (`3de0385`, `7db6770`, `ec80735`, `1028e26`, `6af71ac`, `15504af`, `b52810c`, Squash-Merge `76740d2`):** Überführt Einzeldokus in den geführten 4-Schritte-Assistenten (`#modal-film-wizard`) und härtet Nicht-TMDb-Metadatenquellen in drei Etappen (`docs/sessions/2026-12-08-doku-assistent-93/`, Ansatz 2): (1) **Etappe E1 (Backend):** Zentrale SSRF-, Redirect- und Größen-Schranke `_fetch_mediathek_html_safe` (`SafeMediathekRedirectHandler` für `301/302/303/307/308`, max. 3 Hops, 5 s Timeout, `1,5 MiB` HTML- / `5 MiB` JSON-Limit, 18-Sender-Whitelist und `_is_public_global_ip` inkl. Tailscale `100.64.0.0/10`-, NAT64 `64:ff9b::/96`- und IPv6-Mapped-Sperre) auf allen Mediathek-URL-Pfaden; strukturierter URL-Metadaten-Resolver `resolve_mediathek_url_metadata` mit Untertitel-Erhalt (`ROADMAP #47`), reine `urllib.parse`-Auflösung für TMDb- und OFDb-Film-URLs in `GET /api/search`, Einzelsendungs-Suche `search_mediathek_items` (`mediathek_item:url:` / `mediathek_item:api:`, LRU-Cache `max=300` / `TTL=1800 s`, deterministischer Cache-Miss-Re-Lookup ohne `eps["1"]`), parallele 3-Quellen-Suche für `type=doku`, `media_type="doku"` in `/api/metadata/fetch`, pfad- und symlinksichere `extract_local_project_metadata` (`ffprobe`-Container-Tags + *MediathekView*-`.txt` `<= 64 KiB` in `GET /api/scan-project`) sowie signaturkompatible `provider`-Durchreichung in `gui/workers/processor.py` und absturzfreier Nicht-TMDb-NFO-Schreibpfad in `generate_movie_nfo` inkl. `[<Sender>]`-Bereinigung. (2) **Etappe E2 (Frontend & Roadmap):** Doku-Modus im Assistenten (`Doku-Assistent`, Vorbelegung `/Dokus/Einzelne Dokus`, versteckte `#context-movie`-DOM-Brücke), `<button type="button">`-Aufklapp-Umschalter `Film · Doku · Serie` in `Deine Projekte` (`inboxMediaTypeOverrides` + rennfreier `scanProject`-Generationsschutz, gemeinsame Film/Doku-Vorab-Queue), verlustfreier `Film | Doku`-Umschalter im Assistenten-Header + Serien-Ausweg-Button, dauerhaft sichtbarer Direkt-Link-Hinweis (`aria-describedby`) mit URL-Paste-Sofortauflösung, `Mediathek`- und lazy nachgeladene `Datei-Info`-Chips samt Laufzeit-Abgleich in Schritt 2 sowie `ROADMAP.md`-Pflege (`#47` erledigt, `#93` Stufe 1 erledigt, neu `#108` und `#109`). (3) **Etappe E3 (Handtest-Nachzug):** `_clean_doku_suggested_query` in `gui/api/project_api.py` behebt das Abschneiden von Doku-Titeln am Wort `Doku` (`ARTE_Doku_...`), ergänzt um das lizenzsaubere Inline-Websuche-Symbol rechts im Suchfeld (`#mw-wizard-google-query-link`) und den Dateinamen-Link `Auf Google suchen ↗` (`#mw-wizard-google-file-link`) neben `#mw-wizard-project-subtitle`. Synchrones Cache-Busting `app.js?v=143` / `style.css?v=143` (`utilities.css?v=1` unverändert), Huckepack-Übertrag `#107b` in `VERLAUF.md`, `scripts/refresh_graphify.sh` sowie neue Suiten `tests/test_roadmap_93_e1_fremdquellen.py` und `tests/frontend/doku_wizard_and_type_switch.test.js` (`39 Dateien`, `+6.456 / -514 Zeilen`). Kreativteam-Planung, interner Plan-Review (`APPROVE` R3), Gate-A2 `E1`/`E2` (`standard`) + `E3` (`light`, alle `APPROVED` R2, `backdoor_warnings: []`), unabhängiger Post-Gate-Review & Rückkanal (`ABNAHME: JA` / `VERDICT: APPROVE`), GitHub-CI (`372` Frontend-Tests + Backend-Suiten + Docker-Build) und lokaler Handtest bestanden; live auf dem NAS ausgerollt und verifiziert (`app.js?v=143`).

## 2026-12-04 — ROADMAP #107b: Leere Projekt-/Staffel-Ordnerhüllen im Aufräum-Dialog aufräumbar machen & Kategorie-Stammordner schützen (PR #190)

- **Umsetzung & Review (`3c0dbee`, `863e32c`, `e40705f`, Squash-Merge `061c2a8`):** Behebt den im Live-Handtest auf dem NAS aufgefallenen Randfall für leere bzw. nur OS-Metadateien (`.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*`) enthaltende Projekt- und Serien-Staffelordner (`docs/sessions/2026-12-04-auto-cleanup-107/empty-dirs-107b-review.md`): In `gui/core/cleanup.py` prüft `_inspect_empty_or_os_only_dir()` rekursiv, symlinksicher (`followlinks=False`) und Fail-Closed leere/OS-only Ordnerhüllen in Outbox (Film/Doku, Serien-Staffel, staffellose Serie) und Inbox und gibt sie als eigenen sicheren Status `empty_dir` (`preselected = not locked`, mit synthetischem Verzeichniseintrag `_make_empty_dir_file_entry`) aus, während die F5-Invariante für `show_metadata` (`s["status"] == "synced"`) strikt erhalten bleibt. Konfigurierte Kategorie-Stammordner und deren strikte Präfixe (`_is_category_or_strict_prefix`, z. B. `Filme`, `Serien`, `Dokus`, `Dokus/Einzelne Dokus`) sind sowohl in Phase A von `execute_paths_clean_request` (HTTP `400`) als auch in Phase C (`cleanup_empty_dirs_safe(..., is_protected_dir_fn=...)`) dauerhaft vor Bereinigung geschützt; Phase B prüft Verzeichnispfade unmittelbar vor `send_to_trash(..., force=False)` erneut TOCTOU-sicher auf Leerheit (HTTP `409`, falls inzwischen echte Dateien vorhanden sind) und räumt in Phase C leere Elternordner wie `Outbox/Serien/Dragon Ball (1986)` automatisch nach. Im Frontend (`gui/static/app.js`, `gui/static/index.html`, `gui/static/js/film_wizard.js`) ergänzt `PATHS_CLEAN_STATUS_META` das neutrale Badge `Leerer Ordner (Rest)`, `selectPathsCleanPreset("junk")` wählt `junk` + `empty_dir`, staffellose Serien-Knoten rendern direkte `proj.files` und reine Ordner-Bereinigungen melden sauber `"1 leerer Ordner wurde ..."` bzw. `"N leere Ordner wurden in die Quarantäne verschoben."`. Synchrones Cache-Busting `app.js?v=141` / `style.css?v=141` (`utilities.css?v=1` unverändert), aktualisierte `API.md`/`ROADMAP.md`, Huckepack-Übertrag `#107` in `VERLAUF.md` sowie Regressionstests für `Dragon Ball (1986)`, Kategorie-Schutz, TOCTOU-Ordner-Schutz und den manuellen `local_only`-Zweistufen-Override in `tests/test_cleanup_projects_e1.py` und `tests/frontend/cleanup_dialog_e1.test.js` (`10 Dateien`, `+587 / -57 Zeilen`). Unabhängiger interner Code-Review (`VERDICT: APPROVE`, `0` Einwände), GitHub-CI (`660` Backend-Pytests + `364` Frontend-Tests + Docker-Build) und Live-Handtest von Alex auf dem NAS (`app.js?v=141`, `Dragon Ball (1986)` bereinigt) bestanden.

## 2026-12-04 — ROADMAP #107 / #45: Verifizierter Projekt-Aufräum-Dialog, Sync-Ledger & Startseiten-Vorschlag (PR #189)

- **Umsetzung & Reviews (`4096092`, `11457fd`, `67db344`, `79711bc`, `3eeba21`, `6b3fccd`, `f7adf58`, Squash-Merge `7d2e0f9`):** Setzt die projektbezogene Inbox-/Outbox-Bereinigung mit verifiziertem Synchronisations-Status und Sicherheits-Härtung in zwei Etappen um (`docs/sessions/2026-12-04-auto-cleanup-107/`, Ansatz 2): (1) **Etappe E1 (`#107` + `#45`-Härtung):** `gui/core/trash.py` wehrt intakte wie defekte Symlinks vor `send2trash`/`shutil.move` per `os.path.islink()` ab; `gui/core/jobs.py` berechnet lock-freie Queue-/Active-Job-Schnappschüsse (`job_queue.mutex -> active_jobs_lock` ohne Disk-I/O) sowie bidirektionale Inbox-/Outbox-Claims (`get_claimed_cleanup_scopes`, `get_failed_cleanup_scopes`); `gui/core/cleanup.py` und `gui/api/project_api.py` (`GET /api/paths/preview_clean`, `POST /api/paths/clean`) gruppieren Bestände nach echten Film-, Serien-/Staffel- und Inbox-Projekten (inkl. `show_metadata`-Schutz F5), verifizieren Outbox-Einheiten live gegen alle aktiven NAS-Ziele (`resolve_target_destination`, Longest-Prefix-Kategorieauflösung, 3-s-Mount-Health-Gate, Fail-Closed auf `.mwtmp`/`.part`/`.tmp`/`_neu.mkv`/rsync-Temps und 0-Byte-Videos, exakte Videogröße + `mtime` ±2 s, Begleitdateien `> 0 B`, F2-Vorbehalt bei aktiver Cloud) und sichern `/api/paths/clean` dreiphasig ab (`validate_clean_rel_path`, `require_synced` -> `409`, Phase-B-Re-Check vor jedem `send_to_trash(..., force=False)` und symlinksicheres `cleanup_empty_dirs_safe` inkl. macOS-`._*`/`.DS_Store`). Im Frontend (`gui/static/index.html`, `gui/static/app.js`, `gui/static/style.css`) ersetzt das native `<dialog id="paths-clean-dialog">` mit `<details>`-Projektbaum, XSS-freier `createElement`/`textContent`-Erzeugung, 5-Theme-konformem `.btn-warning` (`5,02:1`) und zweistufiger F4-Warnbestätigung das alte `#paths-clean-modal-overlay`. (2) **Etappe E2:** `gui/core/persistence.py`, `gui/core/cleanup.py` und `gui/workers/processor.py` führen das thread-sichere, FIFO-gedeckelte (`3.000`) Video-Pfad-Ledger `data/sync_ledger.json` für echte Cloud-/Target-Erfolgspfade (`_handle_transfer_task`, `tool_manual_sync`, `tool_pcloud_sync`) sowie nach Konvertierung aufbewahrte, in-place umbenannte Nicht-`.mkv`-Inbox-Originale (inkl. `#95`-Step-Retry und Live-NAS-Prüfung) ein; `GET /api/cleanup/suggest` (15-Minuten-TTL, Generation-Single-Flight, zentrale Invalidierung in `project_api.py`, `system_api.py`, `processor.py` und Live-RAM-Claim-Filter) speist das ruhige Startseiten-Banner `#cleanup-suggestion-banner` mit 24-h-Snooze (`Synchronisiert (NAS & Cloud)`). Synchrones Cache-Busting `app.js?v=140` / `style.css?v=140` (`utilities.css?v=1` unverändert), aktualisierte `API.md`, `ROADMAP.md` (`#107` erledigt, `#45`-Querverweis), `docs/graphify-community-labels.labels`, Huckepack-Übertrag `#106` in `VERLAUF.md` sowie neue Suiten `tests/test_cleanup_projects_e1.py`, `tests/test_cleanup_suggest_ledger_e2.py`, `tests/frontend/cleanup_dialog_e1.test.js` und `tests/frontend/cleanup_suggest_banner_e2.test.js` (`36 Dateien`, `+6.834 / -415 Zeilen`). Kreativteam-Beratung, interner Plan-Review (`APPROVE` R3), Gate-A2 E1 & E2 (`standard`, je `APPROVED` R2, `backdoor_warnings: []`) und interner Post-Gate-Review (`APPROVE`, `0` Einwände) bestanden (`658` Backend-Pytests + `363` Frontend-Tests + `ci-checks.sh` + GitHub-CI grün); live auf dem NAS ausgerollt und verifiziert (`app.js?v=140`).

## 2026-12-04 — ROADMAP #106: Beschleunigung & Vorladen von Zielpfad-Vorschau und Ähnliche-Titel-Suche im Film-Assistenten (PR #188)

- **Umsetzung & Reviews (`f1ee30e`, `30e18f1`, `6662607`, Squash-Merge `fbab2b4`):** Beseitigt die Wartezeit in Schritt 4 („Übersicht“) des Film-Assistenten bei Zielpfad-Berechnung und Ähnliche-Titel-Suche unter laufender NAS-Hintergrundlast (`docs/sessions/2026-12-03-similar-titles-prefetch-106/`, Ansatz 3): In `gui/core/similar_titles.py` ersetzen ein sortierter, `OSError`-gesicherter Ein-Pass-`os.scandir`-Strukturindex `_get_category_index()` mit zweistufigem Cache (`_SNAPSHOT_TTL_S = 2.0` s für `_category_snapshots` + FIFO-begrenzter `(st_mtime_ns, st_ino)`-Ordnercache `_folder_entry_cache`), Generation-gesichertem Single-Flight (`_inflight_scans` mit Double-Checked-Snapshot) und primärer NFO-Auflösung auf Basis von `_PRIMARY_NFO_VIDEO_EXTENSIONS` (inkl. `.webm`/`.m2ts`-Parität zu `find_primary_nfo`) sowie ein Lazy-NFO-Metadaten-Cache `_nfo_id_cache` mit `(st_mtime_ns, st_size, st_ino)`-Signatur (`0` NFO-Reads bei `manual`/`ofdb`/Stufe 2, kein Cachen von `os.stat`-Fehlern, volle Log-Parität für `AK6`/`AK19`) die bisherigen Doppel-Walks und ungecachten XML-Vollscans. `invalidate_similar_titles_cache()` aktualisiert den Stand auf allen NAS-Schreibpfaden (`process_worker` & `job_queue_worker` in `gui/workers/processor.py`, `gui/api/nas_renamer_api.py` sowie `resolve-duplicate`, `resolve-duplicate-global`, `health-fix`, `fsk-batch/apply`, `structure-fix/apply` und `_run()`-`finally:` in `normalize-films/apply` in `gui/api/nas_api.py`), ergänzt um `clear_similar_titles_cache()` in `tests/conftest.py` und den `unittest`-Suiten. Im Frontend (`gui/static/js/film_wizard.js`, `gui/static/app.js`, `gui/static/index.html`) lädt `prefetchStep4Preview()` `POST /api/preview_process` beim Eintritt in Schritt 3 still ohne `artwork_overrides` vor, während `loadStep4Preview({ force })` fertige Ergebnisse sofort übernimmt bzw. laufende Requests per In-Flight-Joining mit Stale-Guard nutzt (`{ force: true }` auf den vier Step-4-Zieloptionen und Retry; voller Erhalt von `artwork_overrides` in `POST /api/process`). Synchrones Cache-Busting `app.js?v=138` / `style.css?v=138` (`utilities.css?v=1` unverändert), dynamischer Versions-Check in `tests/frontend/av1_smart_conversion.test.js`, aktualisierte `ROADMAP.md` (`#106`), Huckepack-Übertrag `#105` in `VERLAUF.md` sowie Regressionstests `tests/test_similar_titles_cache.py` und `tests/frontend/film_wizard_prefetch.test.js` (`19 Dateien`, `+2.093 / -135 Zeilen`). Interner Plan-Review (`APPROVE` R3) und Gate-A2 (`standard`, `gemini-4-neon-high` + `reviewer-a2-opencode.sh`, `APPROVED` R2, `backdoor_warnings: []`) bestanden (`352` Frontend-Tests + Backend-Tests + `ci-checks.sh` + GitHub-CI grün); live auf dem NAS ausgerollt und verifiziert (`app.js?v=138`).

## 2026-12-03 — ROADMAP #105: AV1-/HEVC-/VP9-Vorauswahl für H.265-Konvertierung über alle Eingangswege reparieren (PR #187)

- **Umsetzung & Reviews (`c36dff2`, `0f24309`, Squash-Merge `12ce3d1`):** Verhindert ungefragte H.265-Konvertierungsvorauswahl und falsche „Codec ineffizient (H.265 empfohlen)“-Badges für bereits effiziente Codecs (`av1`, `av01`, `hevc`, `h265`, `hvc1`, `x265`, `vp9`, `vp09`) über alle Eingangswege (`docs/sessions/2026-12-03-av1-smart-conversion-105/`): In `gui/core/media.py` nutzt `get_video_codec()` `-select_streams V:0 -of default=noprint_wrappers=1:nokey=1` und `get_media_info()` ignoriert `attached_pic`-Coverstreams (`mjpeg`/`png`) bei Erststream-Schutz; in `gui/api/project_api.py` schließen `GET /api/scan-project` (ergänzt um `codec_checked`) und `GET /api/inbox/analyze` über `find_sample_video_files` erkannte Sample-Clips von der Codec-Prüfung aus. Im Frontend (`gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/index.html`) sorgen sofortige Inbox-Codec-Übergabe in `handleSmartInboxClick()`, `userTouchedConvert`-geschützte Nachsynchronisation (`applySmartConversionResult` inkl. `resetSizeEstimate()` auf Schritt 4), pro-Film-Auswertung samt asynchronem `phase=structure`-Nachzug mit Stale-Guard in `loadQueueItemAt()`, Gruppen-Prüfung in `startSeriesGroupWorkflow()`, Codec-Vorrang vor `profile.auto_h265 === "j"` in `selectShow()`, zerstörungsfreies Speichern von `auto_h265` in `#btn-preview-execute` (inkl. Erstprofil-Schutz), `isApplyingSmartConversion`-Schutz gegen `localStorage`-Überschreibung und das Unterbinden versteckter `POST /api/estimate-conversion`-Läufe auf ausgeblendeten Legacy-Panels für konsistente Vorauswahlen. Synchrones Cache-Busting `app.js?v=137` / `style.css?v=137` (`utilities.css?v=1` unverändert), aktualisierte `API.md`/`ROADMAP.md` (`#105`), Huckepack-Übertrag `#104` in `VERLAUF.md` sowie Regressionstests `tests/test_av1_smart_conversion.py` und `tests/frontend/av1_smart_conversion.test.js` (`16 Dateien`, `+1.735 / -75 Zeilen`). Interner Plan- & Kollisions-Review (`APPROVE` R3) und Gate-A2 (`standard`, `gemini-4-neon-high` + `reviewer-a2-opencode.sh`, `APPROVED` R2, `backdoor_warnings: []`) bestanden (`628` Backend-Pytests + `349` Frontend-Tests + `ci-checks.sh` + GitHub-CI grün); live auf dem NAS ausgerollt und verifiziert (`app.js?v=137`).

## 2026-12-03 — ROADMAP #104: Mehrvideo-Sammelordner in `Deine Projekte` aufteilen & Unterordner-Fix für Filmreihen (PR #186)

- **Umsetzung & Reviews (`3e10d2c`, `9ebe770`, Squash-Merge `3c004a2`):** Ergänzt `video_relpaths` in `GET /api/inbox/analyze` und härtet `POST /api/split-project-file` in `gui/api/project_api.py` für sichere Unterordner-Pfade sowie `split_all: true` (Sammel-Aufteilung ab 2 Hauptvideos) inkl. `commonpath`-/Symlink-/Temp-Guards, HTTP-`409`-Job-Claim-Sperre über `get_claimed_inbox_top_folders()`, Begleitdatei-Mitnahme im jeweiligen Elternordner ohne Verschlucken gleichpräfixiger Nachbar-Videos, kontext-erhaltender Ordnerbenennung (`_derive_split_project_base_name` mit Ein-Wort-Titelschutz und case-insensitiver `_1`/`_2`-Auflösung), konsistentem `suggested_query`-Schutz in `get_cleaner_suggested_query()`/`_scan_inbox_suggestions()`, garantierter `invalidate_inbox_cache()`-Invalidierung im `finally`-Block sowie vorab sample-gesicherter Quellordner-Quarantäne via `trash.send_to_trash` (inkl. Kriterium-2-Samples `< 300 MB`). Im Frontend (`gui/static/app.js`, `gui/static/style.css`, `gui/static/index.html`, `gui/static/js/film_wizard.js`) aufklappbares `.smart-inbox-split-panel` direkt in `Deine Projekte` (Mock-DOM-sicher, XSS-gehärtet, über den 6-s-Refresh persistent, `video_relpaths`-Live-Suche, In-Flight-/Job-Sperren in `updateProjectProcessingStatus()`, `refreshSmartInbox({ force: false })`, automatischer Kategorie-Filter-Reset `"tv" -> "all"` und Vorab-Auswahl neu entstandener Film-Projekte für „Als Filmreihe verarbeiten“), synchrones Cache-Busting `app.js?v=136` / `style.css?v=136` (`utilities.css?v=1` unverändert), aktualisierte `API.md`/`ROADMAP.md` (`#104` + Querverweis in `#71`), Huckepack-Übertrag `#103` in `VERLAUF.md` sowie Regressionstests `tests/test_inbox_split_project.py` und `tests/frontend/inbox_split_project.test.js` (`14 Dateien`, `+1.992 / -115 Zeilen`). Interner Plan- & Kollisions-Review (`APPROVE` R2), Gate-A2 (`standard`, `gemini-4-neon-high` + `reviewer-a2-opencode.sh`, `APPROVED` R2, `backdoor_warnings: []`) und Live-Handtest von Alex auf dem NAS (`app.js?v=136`) bestanden (`623` Backend-Pytests + `345` Frontend-Tests + `ci-checks.sh` + GitHub-CI grün).

## 2026-12-01 — ROADMAP #103: Vollständiger Rückbau von „Witz des Tages“ & „Zitat des Tages“ (PR #185)

- **Umsetzung & Reviews (`7eb7107`, `840f799`, `5cf56f8`, `458ab10`):** Vollständige End-to-End-Entfernung der Endpunkte `GET|POST /api/joke` (`handle_api_joke`) und `GET|POST /api/quote` (`handle_api_quote` inkl. `api.zitat-service.de`-Abruf und `backup_quotes`) in `gui/api/search_api.py`, der Helfer `fetch_online_jokes_async()`/`get_random_joke()` in `gui/core/helpers.py`, des asynchronen GitHub-Startup-Abrufs in `gui/main.py` sowie von `gui/resources/jokes.json`. Im Frontend (`gui/static/app.js`, `gui/static/index.html`, `gui/static/js/film_wizard.js`) Entfernung von `showJokeModal`, `showQuoteModal`, `triggerLaunchJoke`, `triggerLaunchQuote`, den Settings-Checkboxen `#settings-show-jokes`/`#settings-show-quote`, dem Job-Abschluss-Trigger und den verwaisten Queue-Hilfsvariablen `knownFinishedJobs`/`isFirstQueuePoll` bei vollem Erhalt des Startseiten-Edge-Triggers `prevQueueHadActiveJobs`/`queueCompletionRefreshInFlight`; Streichung von `"show_jokes"`/`"show_quote"` aus `DEFAULT_SETTINGS` (`gui/core/persistence.py`, kompatibel mit bestehenden `settings.json` und unter Beibehaltung des `jokes.json`-Migrationsfilters), synchrones Cache-Busting `app.js?v=135` / `style.css?v=135` (`utilities.css?v=1` unverändert), bereinigte `API.md`/`README.md`/`ROADMAP.md` sowie Regressionstests `tests/test_remove_jokes_and_quotes.py` und `tests/frontend/remove_jokes_and_quotes.test.js` (`21 Dateien`, `+546 / -987 Zeilen`). Interner Plan-Review (`APPROVE` R2) und Gate-A2 (`light`, `gemini-4-hydrogen-high` + `gpt-6`, `APPROVED` R2, `backdoor_warnings: []`) bestanden (`617` Backend-Pytests + `340` Frontend-Tests grün); nach `main` (`f13e130`) gemergt.

## 2026-12-01 — ROADMAP #102: 1-Klick-FSK-Websuche an allen FSK-Auswahlfeldern (PR #184)

- **Umsetzung & Review (`3feba86`, `564c8d9`, `1a6dacd`):** Ergänzt in `gui/static/js/nfo_editor.js` `buildFskLookupUrl()` (inkl. Deduplizierung nachgestellter `(YYYY)`-Jahreszahlen über `URLSearchParams`) und `syncFskLookupAnchor()` sowie den externen Suchlink **`FSK suchen ↗`** (`<a target="_blank" rel="noopener noreferrer">` außerhalb von `<label>`, beschreibendes `aria-label`, `:focus-visible`, WCAG-AA-Kontrast `5,95:1`–`12,56:1` über alle 5 Themes) an allen FSK-Auswahlfeldern: (1) im gemeinsamen `renderNfoEditor()` für **Film-Assistent Schritt 2** und **NFO-Agent Film** (inkl. Live-Sync bei Eingabe/Provider-Vergleich und `#nfo-agent-search-title`-Fallback bei `missing_nfo`), (2) im **NFO-Agenten Serie** (`#nfo-agent-show-fsk-lookup` im Voll-/Serienmodus, `#nfo-agent-episodes-fsk-lookup` im Episoden-/Staffel-Fokusmodus, synchroner Reset beim Öffnen/Schließen in `gui/static/app.js` & `gui/static/index.html`), sowie (3) einzeilig auf `38 px` Höhe im **FSK-Stapel-Dialog** (`#fsk-batch-lookup-link` in `#modal-fsk-batch-preview`, `var(--bg-card)`/`var(--bg-input)` für `superfood-light`, inkl. `series_path`/`season_path`-Weitergabe aus `.health-batch-fsk-btn`, `season.nfo`-/`S01`-Pfadauflösung in `extractFskBatchLookupSubject()` und Ausblendung bei Mehr-Titel-Stapeln). Synchrones Cache-Busting `app.js?v=134` / `style.css?v=134` über `index.html`, alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports sowie neue Testsuite `tests/frontend/fsk_lookup_link.test.js` (`9 Dateien`, `+765 / -46 Zeilen`). Live-Browser-Prüfung über alle 4 FSK-Ansichten + Themes und unabhängiger interner Reviewer (`VERDICT: APPROVE` in Runde 2) bestanden (`614` Backend-Pytests + `337` Frontend-Tests grün); nach `main` (`4719cb3`) gemergt und live auf dem NAS ausgerollt (`app.js?v=134`).

## 2026-12-01 — ROADMAP #101: Startseite überarbeiten & ent-KI-fizieren (PR #183)

- **Umsetzung & Reviews (Etappen E1–E2 + Live-Rollout):** (1) **E1 (`e3b6285`, `12bbb3b`):** Entkopplung von `/api/stats` aus dem 6-s-`loadStatus()`-Polling, Entfernung toter `#dashboard-queue-compact`-/`#backup-target-*`-/`#hero-*`-Blöcke und Schreiber, vollständige `textContent`/DOM-API-Härtung von `loadDashboard()` und `#folder-size-warning` gegen XSS, Entschärfung von Outbox- und `metrics_loading`-Fehlalarmen unterhalb `threshOutbox` (`50 GB`), balanciertes `.app-header`/`.status-indicators`-Markup, sichtbare Docker-NAS-Ampel (`#nas-status-container` ohne `#btn-connect-nas`), Token-Header mit solidem Fallback vor `color-mix(in oklab, ...)`, `.status-badge`-Kontraste ≥ 4,5:1 über alle 5 Themes, Entfernung von Pink-Violett-Hover und statischem `.card`-Spotlight/-Lift, Queue-Abschluss-Edge-Trigger (`active -> idle`) sowie 3-Datei-Cache-Busting in `tests/frontend/cache_busting.test.js` und `tests/frontend/homepage_hygiene_e1.test.js`. (2) **E2 + Browser-Probe-Nachzug (`6747776`, `bec1284`, `8852edb`):** Ruhiger Seitenkopf `Dein Medienwerkzeug` ohne Kasten/Verlauf, unveränderte Kachel 1 `Deine Projekte` (`#card-smart-inbox`) und konsolidierte Kachel 2 `Medienbibliothek` (`#card-media-library`, Variante K2, `28 px` Abstand, keine Card-in-Card-Verschachtelung) mit 5-Zustands-Badge + grauer Frische-Angabe + gecachtem Bestand aus rein lesendem `GET /api/nas/health-status` (`loadHomeLibrarySummary`), flachem NAS-Fortschrittsbalken (`< 75 %` / `≥ 75 %` / `≥ 90 %`) inkl. einmaligem Kaltstart-Metrik-Warmup und konditionalem `#hero-nas-connection-info` sowie standardmäßig geschlossenem `<details id="conversion-details">` mit ehrlicher Summary (auch für größenlose Alt-Einträge), 15-Balken-Chart und barrierefreier Protokolltabelle (`tabindex="0"`, `role="region"`, sticky `thead`), `app.js?v=133` / `style.css?v=133` sowie `tests/frontend/homepage_library_e2.test.js` (`30 Dateien`, `+5.975 / -506 Zeilen`). Plan-Review (`APPROVE`), Gate-A2 E2 (`APPROVED` R2, `gemini-4-neon-high` + `gpt-6`), Live-5-Theme-Browser-Probe, `backdoor_scan` (`0` Findings) und Kreativteam-Rückkanal (`ABNAHME: JA` / `VERDICT: APPROVE`) bestanden (`614` Backend-Pytests + `333` Frontend-Tests grün); nach `main` (`fe2ab79`) gemergt und live auf dem NAS ausgerollt (`app.js?v=133`).

## 2026-11-30 — ROADMAP #100: Rückbau YouTube, Abos & integrierter Video-/Mediathek-Downloader inkl. `yt-dlp` & `deno` (PR #182)

- **Umsetzung & Reviews (Etappen E1–E2 + Handtest):** (1) **E1 (`7f2bfaf`):** Kompletter Rückbau von `gui/api/youtube_api.py`, `gui/workers/youtube_worker.py`, allen 6 Stern-Imports, den Download-/Merge-/Abo-Pipelines in `gui/workers/processor.py` (`ValueError`-Guard in `_process_worker_body`) und `gui/core/transfers.py` (`run_ytdlp_with_progress`), HTTP-`400`-Ablehnung entfernter Job-Typen in `gui/api/queue_api.py` und `gui/core/jobs.py` (`retry_job`) sowie Streichung von `"youtube_subscriptions"` aus `DEFAULT_SETTINGS`; Umzug von `fetch_online_jokes_async`/`get_random_joke` nach `gui/core/helpers.py`; Entfernung von `yt-dlp` (`requirements.txt`, `.github/workflows/tests.yml`) und `deno` (`Dockerfile`, `check_dependency_status()`); Domain-Whitelist `MEDIATHEK_URL_DOMAINS` in `/api/search` vor `resolve_mediathek_url_topic()` bei vollem Erhalt von `provider == "mediathek"` für lokale Dateien sowie lokaler `"manual"`-Auffangzweig vor dem TMDb-Default in `gui/mw_metadata.py` und `<mw_data><provider>`-/`"youtube"`-Toleranz in `gui/core/health.py` inkl. `tests/test_remove_youtube_e1.py`. (2) **E2 (`fe864fe`):** Entfernung von `#nav-youtube-downloader`, `.homepage-hero`, `#card-hero-abos`, `#view-youtube`, Geschwister-Modals (`#yt-losslesscut-modal`, `#yt-mapping-modal`, `#yt-merge-modal`), `#view-youtube-abos`, allen zugehörigen `DOMContentLoaded`-Listenern und `fetchYoutubeSubscriptions`; neutrale Umbenennung von `#settings-local-folders-container` (`local_download_folders`) unter vollem Erhalt des `#97`-Multi-Root-Ordnerpickers, NFO-Agent-`"manual"`-Fallback für Alt-Provider, synchrones Cache-Busting `app.js?v=131` / `style.css?v=131`, Doku-/Wiki-/Roadmap-Nachzug (`#100` erledigt, Folgekette Startseite als `#101` erfasst) sowie `tests/frontend/remove_youtube_e2.test.js` (`58 Dateien`, `+1.266 / -6.283 Zeilen`). Interner Plan-Review (`APPROVE` R2), Gate-A2 (`E1` `APPROVED` R1, `E2` `APPROVED` R2), Post-Gate-Code-Review (`APPROVE` auf `cd064b6`), lokaler OrbStack-Handtest bestanden (`614` Backend-Pytests + `315` Frontend-Tests grün); nach `main` (`bf23b66`) gemergt und live auf dem NAS ausgerollt (`app.js?v=131`).

## 2026-11-30 — ROADMAP #68 / #70 / #81 / #82 / #87 / #90 / #99: Smart Inbox Rundum-Verbesserung & Straffziehen (PR #181)

- **Umsetzung & Reviews (Etappen E1–E3 + Handtest `1a`):** (1) **E1 (`#99`):** `GET /api/inbox/analyze` (`gui/api/project_api.py`, `API.md`) unterstützt 2-Phasen-Laden (`?phase=structure|full`, `?force=1`, echter HTTP-`500`-Fehlervertrag), persistenten `(relpath, mtime_ns, size)`-Codec-Cache (`data/inbox_codec_cache.json`) inkl. Orphan-Pruning, Single-Flight-`ffprobe`-Deduplizierung und `_inbox_generation`-Invalidierung; im Frontend (`gui/static/app.js`, `gui/static/js/welcome.js`, `gui/static/index.html`, `gui/static/style.css`) ergänzt um parallelen Startseiten-Abruf, Skeleton-Loader, `Aktualisiert vor …`-Frischeanzeige und `Neu scannen`. (2) **E2 (`#68`, `#81`, `#90`):** Root-Schutz gegen das Löschen fremder leerer Ordner unter `inbox_root`, vorbestandssichere Mitnahme frisch generierter `{clean_title}-thumb.jpg` in den Episoden-Outbox-Ordner (`tv_thumb_generated`-Retry-Status in `gui/core/jobs.py`, `gui/workers/processor.py`), atomare Quarantäne geleerter Einzelvideo-Quellordner nach `files[]`-Gruppenläufen (`run_quarantine_if_unclaimed_and_active`) sowie Top-Level-`Sample`-Schutz und konsolidierte `GROUP_VIDEO_EXTENSIONS` (`gui/core/helpers.py`, `gui/api/system_api.py`). (3) **E3 + Handtest `1a` (`#70`, `#72`, `#82`, `#87`, `#90`, `#95`):** Doppelter Sidebar-`INBOX`-Block (`#section-project-folders`) komplett entfernt (`1a`; Ausbau-Ideen für Inline-Ordner/Drag-&-Drop in `ROADMAP #71` erfasst), kompakte Pfadleiste, ruhige Sekundär-Buttons (`Inbox & Outbox aufräumen…`, Quarantäne-Icon mit `confirm()`), Filter-Chips + Schnellsuche (`#smart-inbox-search`), klickbare Live-Queue-Status-Badges, symmetrische Ordner↔Gruppen-Sperre, stabiler 2-s-Checkbox-Lock über `/api/queue`-Polls (`syncExclusiveCheckboxLocks()`), `+N Sample(s) ignoriert`, unescapte Tooltips, Auto-Unignore bei neuen Episoden (`#82`), sortierter Einzelstaffel-Bannerstart (`#87`) und Cache-Busting `?v=130`. Interner Plan-Review (`APPROVE` R2), Gate-A2 (`E1`/`E2`/`E3` jeweils `APPROVED` R2), Rückkanal- & `E3b`-Delta-Review (`ABNAHME: JA` / `VERDICT: APPROVE`) sowie Browser-Probes über alle 5 Themes grün (`496` Backend-Unittests + `314` Frontend-Tests grün); live auf dem NAS ausgerollt (`9bed601`).

## 2026-11-25 — ROADMAP #95: Jobs in der Warteschlange pausieren, fortsetzen, abbrechen & Step-Retry härten (PR #180)

- **Umsetzung & Reviews:** `gui/core/jobs.py` erweitert den Queue-Zustandsautomaten um `pausing`, `paused` (`paused_from`: `"queued"` | `"running"`), `cancelling` und `cancelled` unter strikter Lock-Reihenfolge (`job_queue.mutex` → `active_jobs_lock` → `_job_controls_lock`), ermöglicht sofortiges Überholen wartend pausierter Jobs, trennt auslaufende abgebrochene Worker über `bind_job_context` sauber von sofortigen `/api/queue/retry`-Läufen und schützt aktive/wartende Jobs in `clear_finished_jobs()`. Externe Subprozesse (`rsync`, `rclone`, `ffmpeg`, `yt-dlp` in `gui/core/transfers.py`, `gui/core/resilience.py`, `gui/core/media.py`) laufen in eigenen Prozessgruppen (`start_new_session=True`, `SIGTERM` → `1.5 s` → `SIGKILL` ohne Retries/Fallbacks/`delete_original`) und bereinigen Teildateien sowie neu angelegte leere NAS-Zielordner vorbestandssicher (`.mwtmp`-Tempdatei, kein `--inplace` auf unquarantänisiertem Vorbestand, kein Vorab-`os.makedirs` in `gui/workers/processor.py`). `prepare_outbox_manifest_entry`, `commit_job_manifest` und `commit_job_retry_state` sichern Step-Retry nach Abbruch für Film-Outbox-Moves, mehrteilige Serien-Jobs (`N >= 2`), `#96`-NFO-Schutz und `wizard_overrides`-Fingerprints. Ergänzt sind `POST /api/queue/{pause,resume,cancel}` (`gui/api/queue_api.py`, `API.md`), Busy-Guards in `system_api.py`/`nas_api.py` sowie die Queue-Panel-Steuerung (`gui/static/app.js`, `index.html`, `film_wizard.js`, `style.css`, Cache-Busting `app.js?v=127` / `style.css?v=71`). Interner Plan-Review (`APPROVE` R3), Gate-A2 (`r3` `heavy` + Delta `r5` `standard`, beide `APPROVED` R3) und Post-Gate-Review (`APPROVE` auf `d591aa0`); `602` Backend- + `306` Frontend-Tests grün.

## 2026-11-24 — ROADMAP #97: Speicherziel-Syncing: Multi-Root-Ordnerpicker, Hauptordner-Sperre & UI-/Test-Altlasten-Rückbau (PR #179)

- **Umsetzung & Reviews:** Im `#modal-folder-picker` (`gui/static/app.js`, `gui/static/index.html`, `gui/static/style.css`) sammelt `getConfiguredPickerRoots()` dedupliziert alle erlaubten POSIX-Wurzeln und blendet im Multi-Root-Modus `#folder-picker-roots` mit `aria-pressed`-Buttons zum 1-Klick-Wurzelwechsel ein — kompatibel mit getrennten Volume-Mounts wie auch verschachtelten Docker-Standard-Wurzeln (`NAS = /media`, `Input = /media/Input`, `Output = /media/Output`), abgesichert durch `isPathWithinRoot()`, `folderPickerRequestSeq` gegen Stale-Antworten und einmaligen Wurzel-Fallback bei gelöschten Unterordnern. Im `#modal-tool-runner` ergänzt `#tool-modal-target-shortcuts` Speicherziel-Shortcuts, belegt Sync-Tools (`tool_manual_sync`, `tool_pcloud_sync`) mit `outbox_dir || nasRoot || inbox_dir` vor und blockiert in `#btn-tool-modal-execute` `"/"`, Punkt-Segmente (`.`/`..`), kanonisierte Mehrfach-Slashes sowie Hauptwurzeln für Sync-Tools hart vor `closeToolRunnerModal()` (`confirm`-Warnung für übrige Tools). Zusätzlich nutzt `#btn-lib-tools-browse` im Desktop-Modus `/api/browse-folder` und unter Docker `nasRoot`, `openLibraryView()` leert `currentProject`, `#sync-modal-overlay` und der tote `tool_nfo_agent`-Zweig sind entfernt, Cache-Busting steht auf `app.js?v=126` / `style.css?v=70`, `TestInboxGroupFiles` (`tests/test_inbox_group_files.py`) isoliert `send_to_trash` in `self.temp_dir`, und der zurückgestellte Ansatz C ist als ROADMAP #98 dokumentiert. Interner Plan-Review (`APPROVE` R3), Gate-A2 (`2026-11-24-roadmap-97-folder-picker-sync`, `standard`, `APPROVED` R2) und Post-Gate-Review (`APPROVE` auf `61c50b4`); `589` Backend- + `302` Frontend-Tests grün.

## 2026-11-24 — ROADMAP #94: Dateinamen-Unterzeile & fehlertolerante Live-Suche im Film-Assistenten und in der Smart Inbox (PR #178)

- **Umsetzung & Reviews:** `get_inbox_suggestions()` und `/api/scan-project` (`gui/api/project_api.py`) liefern deterministisch sortierte Nicht-Sample-`video_filenames`. Im Kopf von `#modal-film-wizard` (`gui/static/index.html`, `gui/static/js/film_wizard.js`, `gui/static/style.css`) zeigt `#mw-wizard-project-subtitle` sowohl für Einzelfilme als auch in der Filmreihen-Queue Ordner- und Videodateinamen an (`Ordner: EMwimA2000 · Datei: Ey.Mann.wo.is.mein.Auto.2000.mkv`); in der Smart Inbox (`gui/static/app.js`) erscheint `.smart-inbox-filename-sub`, sobald der Videobasisname vom Ordnernamen abweicht, abgesichert durch `scanProjectSeq` gegen veraltete Scan-Antworten. Schritt 1 des Film-Assistenten ergänzt `380 ms`-Typeahead ab `>= 2` Zeichen mit `AbortController`, synchronem `.mw-wizard-loading`-Cleanup und IME-Schutz; `/api/search?type=movie` (`gui/api/search_api.py`) fragt TMDb und OFDb parallel über `ThreadPoolExecutor(max_workers=2)` ab, und `search_tmdb_movie` (`gui/mw_metadata.py`) ergänzt im 0-Treffer-Fall maximal 2 deduplizierte Fallback-Abrufe (Apostroph-/Funktionswort-Bereinigung, `year_hint`, 2-Wort-Kern). Cache-Busting auf `app.js?v=125` / `style.css?v=69`. Interner Plan-Review (`APPROVE` R2), Gate-A2 (`2026-11-24-roadmap-94-live-search`, `standard`, `APPROVED` R2) und Post-Gate-Review (`APPROVE` auf `3db784d`); `589` Backend- + `296` Frontend-Tests grün.

## 2026-11-24 — ROADMAP #96 / #97: NFO-Zuverlässigkeit bei `explicit_junk` & Provider-Fehlerprüfung (PR #177)

- **Ursache & Umsetzung:** Nachprüfung der NFO- und Sync-Pfade zeigte, dass `tool_manual_sync`/`tool_pcloud_sync` `.nfo`-Dateien nicht filtern, sondern in *Die Odyssee (2026)* `safe_move_recursive()` (`gui/workers/processor.py`) die frisch erzeugte `<clean_movie_name>.nfo` wegen der gleichnamigen Alt-NFO in `explicit_junk` übersprang und `_finalize_job()` sie samt Inbox-Ordner in die Quarantäne verschob (#96). Behoben durch `protected_paths` in `safe_move_recursive()` für frisch geschriebene Film- und Serien-Episoden-NFOs, strukturierte Fehlerrückgaben + `log_message()` in `generate_ofdb_nfo()` (`gui/mw_metadata.py`), verbindliche `res`-Prüfung im Film-Wizard (`if is_wizard_overrides:`, auch bei leerem `movie_overrides={}`) sowie in `tool_nfo_agent` (`movie` & `tvshow`) inkl. `tests/test_nfo_reliability_96.py`. Interner Plan-Review (`APPROVE` R2), Gate-A2 (`2026-11-24-nfo-reliability-96-r2`, `light`, `APPROVED` R1) und Post-Gate-Review (`APPROVE`); `585` Backend- + `292` Frontend-Tests grün. Zusätzlich **ROADMAP #97** (*Speicherziel-Syncing: Freie Wurzel-Auswahl im Docker-Ordnerpicker & UI-/Test-Altlasten*) erfasst.

## 2026-11-23 — ROADMAP #30: Größenbasiertes Cloud-Upload-Timeout, rclone-Fortschritt & `/api/logs`-WSGI-Fix (PR #176)

- **Ursache & Umsetzung:** NAS-Log-Diagnose zu *Die Odyssee (2026)* (27,02 GiB) zeigte drei Fehlerquellen: (1) starres `timeout_sec=3600` in `copy_to_cloud_target()` (`gui/core/transfers.py`) brach große pCloud-Uploads bei ~4,2 MB/s nach exakt 60 Minuten (~50 %) in allen 3 Retries ab, (2) fehlendes `--stats-log-level NOTICE` unterdrückte unter `rclone`s Standard-Level `NOTICE` sämtliche Fortschrittszeilen (`0 %` in der Warteschlange) und `handle_line()` verwarf Nicht-Prozent-Fehlerzeilen, (3) `'Connection': 'keep-alive'` in `/api/logs` (`gui/api/system_api.py`) warf unter Waitress einen PEP-3333-Hop-by-Hop-`AssertionError`. Behoben durch `_calculate_cloud_upload_timeout_sec()` (`3600s..172800s`), `--stats-log-level NOTICE`, `0 B/s`-fähiges `speed_pattern`, Retry-Reset, gebundenes Fehlerlogging und `'X-Accel-Buffering': 'no'` inkl. `tests/test_cloud_transfer_and_logs.py` (`wsgiref.validate.validator`). Gate-A2 (`2026-11-23-pcloud-upload-logs`, `light`): APPROVED in Runde 1 (0 Findings). Zusätzlich **ROADMAP #95** (*Jobs pausieren und abbrechen*) und **#96** (*Safe-Move überspringt neu generierte Film-NFO bei namensgleicher Alt-NFO in `explicit_junk`*) aufgenommen; live auf dem NAS ausgerollt (`6338a3f`).

## 2026-11-12 — ROADMAP #92 Etappe E6 / #69: Filmreihen-Vorab-Queue + Smart-Inbox- & Vorschau-Feinschliff (PR #174)

- **Umsetzung & Review (E6):** Getrennte Film-Mehrfachauswahl (`selectedInboxMovieProjects` + `.smart-inbox-movie-cb` in `gui/static/app.js`) öffnet den Film-Assistenten (`gui/static/js/film_wizard.js`, `gui/static/index.html`, `gui/static/style.css`) im Vorab-Queue-Modus (`#mw-wizard-series-context`, „Film X von N · <Projekt>“, Status-Chips für eingereihte/übersprungene Filme sowie sichtbares Fehler-/Teil-Erfolg-Badge `#mw-wizard-queue-error-chip`). Schritt 4 übernimmt Verarbeitungsoptionen innerhalb der Reihe automatisch auf Folgefilme (`Einreihen & nächster Film`), erlaubt Überspringen (`Film überspringen →`) und hält bereits eingereihte Filme `1..k-1` bei Abbruch intakt. Gate-A2 (`2026-11-11-e6-task-run1`): APPROVED nach 2 Runden; Post-Gate-Review: `VERDICT: APPROVE`.
- **Handtest & Nachzug E6b (OrbStack & NAS, Alex bestanden 2026-11-12):** Sechs Verbesserungen aus dem Handtest direkt nachgezogen (`2f4ec3a`, `3f7a4cc`, `app.js?v=124` / `style.css?v=68`) — (1) symmetrisches `Film ↔ Serie`-Überschreiben für Ordner und lose Einzeldateien ohne „Film (für Serie gesperrt)“ inkl. `scanProject`-NFO-Guard gegen fremde Provider-IDs, (2) lesbarer Hover-Kontrast auf allen Override-/Reset-Links und `--text-on-primary: #ffffff` in `Superfood Light`, (3) sprungfreie Inline-Bulk-Leiste in `#smart-inbox-sort-bar` (`min-height: 42px; position: sticky; top: 0;`), (4) wechselseitige Film-/Serien-Checkbox-Sperre mit klaren Button-Texten (`Als Filmreihe verarbeiten` / `Ausgewählte Folgen als Serie verarbeiten`) sowie (5) ungekürzte Junk-/Vorschau-Dateinamen mit Dateityp-Badge (`splitPreviewPath` in `gui/static/js/preview_render.js`). Gate-A2 (`2026-11-12-e6b-task-run1`): APPROVED nach 2 Runden; Post-Gate-Review: `VERDICT: APPROVE` (576 Backend- + 292 Frontend-Tests grün).

## 2026-11-11 — ROADMAP #92 Etappe E5 / #51: Artwork-Auswahl + Mehrfach-Hintergrundbild (PR #173)

- **Umsetzung & Review:** Schritt 3 (`Artwork`) des Film-Assistenten (`gui/static/js/film_wizard.js`, `gui/static/index.html`, `gui/static/style.css`) lädt TMDb-Bildkandidaten über `GET /api/search/artwork` (`gui/api/search_api.py`, `fetch_tmdb_artwork_candidates` in `gui/mw_metadata.py`) für `Poster (2:3)`, `Hintergrundbild (16:9)` und `Logo`, unterstützt eine separate TMDb-Bildsuche (`TMDb-Bildquelle` + `Bilder suchen`), eigene Datei-Uploads, explizites Abwählen (`Kein Bild für diese Rolle`) und zeigt den TMDb-Pflichthinweis. Im Backend speichert `apply_movie_artwork_selection` (`gui/mw_metadata.py`, eingebunden in `gui/workers/processor.py`) die Rollen serverkonform für Jellyfin/Emby/Plex (inkl. SSRF-Schutz auf `image.tmdb.org`, Magic-Bytes-Prüfung, Retry via `_download_with_retry` und `clearlogo.*` + `<clearlogo>`-Eintrag). Gate-A2 (`2026-11-11-e5-task`): APPROVED nach 2 Runden; Post-Gate-Reviews (E5 + E5b): `VERDICT: APPROVE`.
- **Handtest & Nachzug E5b (OrbStack, Alex bestanden 2026-11-11):** Nach Handtest-Runde 1 drei Verbesserungen als E5b direkt nachgezogen — (1) überlappungsfreies 4-Spalten-`Logo`-Grid ohne Doppel-Scrollbar und mit deckendem Hintergrund in `Superfood Light`, (2) Umbenennung des zweiten Tabs auf `Hintergrundbild (16:9)` sowie (3) geordnete Mehrfachauswahl (`✓ 1`..`✓ 10`) für Hintergrundbilder (`fanart.*` + `fanart-1.*`… bzw. `backdrop.*` + `backdrop-1.*`… mit lückenloser Nachrück-Logik bei Teilfehlern und Bereinigung alter Zusatzdateien), während `Poster (2:3)` und `Logo` strikt bei Einzelauswahl bleiben.

## 2026-11-11 — ROADMAP #92 Etappe E4 / #55 / #54 Teil 2: Provider-Vergleich + Abruf-Rahmenwerk (PR #172)

- **Umsetzung & Review:** Paralleler Multi-Provider-Abruf (`fetch_movie_comparison_data` in `gui/mw_metadata.py`, `providers`-Erweiterung in `/api/metadata/fetch`) für TMDb und OFDb mit ungemergten Feldern und Teil-Erfolg-Resilienz (`status: "ok" | "error"`). In Schritt 1 von `gui/static/js/film_wizard.js` paart ein 1-Klick automatisch den passenden Gegentreffer (`tmdb` ↔ `ofdb`, Titel + Jahr) und bietet optionale `.mw-wizard-compare-cb`-Checkboxen. In Schritt 2 rendert `gui/static/js/nfo_editor.js` klickbare `.mw-wizard-provider-badge`-Chips je Feld, füllt Lücken des Primär-Providers automatisch aus dem Zweit-Provider auf und kombiniert Genres standardmäßig dedupliziert. Zusätzlich wurden `get_fernsehserien_episodes`, `search_ofdb` und `resolve_mediathek_url_topic` auf `fetch_html_with_retry` umgestellt und `_download_with_retry` gegen 0-Byte-/Teil-Downloads (`Content-Length`, `IncompleteRead`) gehärtet (#54 Teil 2). Gate-A2 (`2026-11-11-e4-task`): APPROVED nach 2 Runden; Post-Gate-Review: `VERDICT: APPROVE`.
- **Handtest (OrbStack, Alex bestanden 2026-11-11):** 2 UX-Nachbesserungen im Lauf umgesetzt — deutlichere Hervorhebung ausgewählter Provider-Badges (`.mw-wizard-provider-badge.selected` mit `✓ `-Präfix und höherem Kontrast in `Superfood Light`), exklusive Genre-Quellenauswahl bei Klick auf `TMDb` oder `OFDb` sowie ein drittes Badge **`Kombinieren · Beide Quellen`** (`data-provider="all"`) zum jederzeitigen Wieder-Zusammenführen beider Genre-Quellen.

## 2026-11-10 — ROADMAP #92 Etappe E3: NFO-Agent-Filmpfad andocken + Altcode-Rückbau (PR #171)

- **Umsetzung & Review:** Der Film-Zweig (`mediaType === "movie"`) von `#modal-nfo-agent` nutzt jetzt das gemeinsame Editor-Modul `gui/static/js/nfo_editor.js` (inkl. optionaler Quellen-Badges `showSourceBadges`/`setFieldSource`/`getFieldSource` und verlustfreiem Moduswechsel `tvshow ↔ movie` im geöffneten Dialog). Der Übergabe-Altpfad aus E1 (`triggerHandover`, `getHandoverPayload`, `onHandoverCallback` in `film_wizard.js`, `wizardMovieOverrides` in `app.js`, `#btn-open-film-wizard` in `index.html`) wurde entfernt; `#mode-movie` öffnet bei regulären Filmen direkt den `Film-Assistent`, während `#context-movie` rein für den Doku-Pfad erhalten bleibt. Gate-A2 (`2026-11-10-e3-task`): APPROVED in Runde 3; Post-Gate-Commits durch unabhängigen Reviewer-Subagent mit `VERDICT: APPROVE` abgenommen.
- **Handtest (OrbStack, Alex bestanden 2026-11-10):** 3 UI-/Theme-Nachbesserungen im Lauf umgesetzt — symmetrisches 2-Spalten-Grid (`[Titel | Jahr]` + `[Genre | FSK]`, `height: 38px`) und Hover-Kontrast-Fix (`--accent-hover`), einklappbare Episoden-Karten (`Details`/`Einklappen`) im Serien-NFO-Agenten sowie vollständige Theme-Variablen (`--border-light`, `--bg-main`, `--bg-hover`, `#preview-modal`, `.mode-card`) für alle 5 Themes. Neues Folge-Item **ROADMAP #93 („Geführten Assistenten auf Doku und Serien ausweiten“)** aufgenommen.

## 2026-11-10 — ROADMAP #92 Etappe E2: Ergebnis-Schritt für Filme + R8-Fix (PR #170)

- **Umsetzung & Review:** Schritt 4 des Film-Assistenten ist echter Ergebnis-Schritt (Zielpfad, Umbenennungen, „Untertitel & Extras“, Junk, #91-Hinweis in einklappbaren Gruppen; H.265/Qualität/Original löschen mit Größenprognose über `/api/estimate-conversion`; NAS/pCloud-Ziele unter dem Zielpfad; „Jetzt final verarbeiten“ direkt aus dem Wizard, danach Rücksprung zur Startseite). Neues gemeinsames Modul `gui/static/js/preview_render.js` für Wizard und altes Vorschau-Modal inkl. R8-Fix (escapter Zielpfad). Gate-A2 (`2026-11-09-e2-task`): APPROVED nach 2 Runden; Handtest-/Review-Commits danach durch Prüf-Subagent (R1 REVISE → R2/R3 APPROVE).
- **Handtest (OrbStack, Alex bestanden 2026-11-10):** 4 Befunde im Lauf behoben – fehlender `style.css`-Cache-Buster, Bestands-NFO jetzt als Junk mit Hinweis (Papierkorb, Wizard schreibt neue NFO), Rücksprung zur Startseite nach Schließen/Verarbeiten, erledigte Stepper-Schritte mit ✓ in Theme-Akzent statt festem Grün. Vertagt (ROADMAP #92): abgewählte Bestands-NFO landet zusätzlich im Ziel; E3-Notiz toter Übergabe-Pfad.

## 2026-11-09 — ROADMAP #92 Etappe E1: Geführter Film-Assistent (Wizard-Rahmen, NFO-Editor & Backend-Overrides) (PR #168)

- **Umsetzung & Review:** Vier-Schritte-Film-Assistent (`gui/static/js/film_wizard.js`, `#modal-film-wizard` in `index.html`, `.mw-wizard-*` in `style.css`), wiederverwendbare Film-Editor-Komponente (`gui/static/js/nfo_editor.js`) und Backend-Override-Patching (`patch_nfo_fields(..., allow_clear=True)` für TMDb und OFDb in `processor.py`, `nfo_mutation.py` inkl. `wizard_overrides`-Flag und Fingerprint-Prüfung vor der ersten Mutation). Gate-A2-Reviewer (`2026-11-08-e1-reviewer-r2`): `VERDICT: APPROVE`.
- **Handtest & Live-Fixes (`d57c59d`, `fe78ea4`):** Handtest-Parcours auf OrbStack (`http://127.0.0.1:5812`) durchgeführt und bestanden (`docs/sessions/2026-11-06-film-assistent/handtest-protokoll.md`). Drei Live-Befunde behoben: `String(id)`-Normalisierung für numerische TMDb-IDs in `app.js`/`film_wizard.js`, Prozent-Kodierung von Umlauten/`ß` in `_ofdb_film_url` sowie `<span itemprop="description">`-Plot-Fallback in `_parse_ofdb_film_page` (`gui/mw_metadata.py`). Zudem Modal-Breite (`780px`), Stepper-Pills und Ladezustände im Assistenten geschärft.

## Stand am 05.11.2026 (Ähnliche-Titel-Hinweis vor finaler Verarbeitung: #158 Feature, #159 Fix nach Handtest, beide live auf dem NAS)

- **Feature (PR #158):** Im Vorschau-Dialog erscheint bei Filmen vor „Jetzt final verarbeiten“ eine nicht blockierende Box mit bereits vorhandenen Titeln der NAS-Zielkategorie. Stufe 1 „Diesen Film hast du schon auf dem NAS“: Abgleich der TMDb-ID gegen `<tmdbid>` in Film-NFOs (bis 2 Ebenen tief, max. 5 Treffer). Stufe 2 „Ähnliche Titel – gehören evtl. dazu“: großzügige Namens-Heuristik (Füllwörter, Jahr, Klammern, Release-Tags und Fortsetzungsnummern werden ignoriert; max. 10 Treffer vom Backend, 5 sichtbar, Rest eingeklappt). Neues Modul `gui/core/similar_titles.py`, Antwortfeld `similar_existing` (in `API.md`), fehlertolerante Scans. Im selben PR: XSS im Namenskonflikt-Hinweis behoben (`escapeHTML` auf NAS-Ordnernamen); Cache-Buster `app.js?v=105`.
- **Fix (PR #159):** Handtest auf dem NAS („Men in Black 3“) fand drei Fehler, die die Fixture-Tests nicht gefunden hatten: (1) Funktionswörter wie „in“ erzeugten Fehlalarme → Stoppwortliste erweitert (EN/DE); (2) NAS-Ordnernamen enthalten Private-Use-Zeichen (SMB-Zeichenabbildung) → Zeichen der Unicode-Kategorien Co/Cc/Cf/Cs werden für Anzeige, Vergleich und Ausschlüsse entfernt; (3) Unterordner eines Filmordners wurden als eigener Treffer geführt → Filmordner (direkte Video-/NFO-Datei) werden nicht weiter abgestiegen. Alex nach Update: „sieht richtig aus“.
- **Prozess:** Kreativteam (scout/advocatus/produktberater, plan-reviewer REVISE→APPROVE), Gate-A2 in zwei Etappen (E1 Backend, E2 Frontend) plus Fix-Lauf (APPROVED in Runde 1), Rückkanal `ABNAHME: JA`. Belege: 550 pytest + 238 Frontend-Tests (Feature), 552 + 238 (Fix). NAS-Update jeweils nach Merge und grünem Image-Build per `docker compose pull && docker compose up -d`.
- **Offen:** Restpunkte als ROADMAP #91 erfasst. Rohoutputs: `docs/sessions/2026-11-05-aehnliche-titel/` und `docs/sessions/2026-11-05-aehnliche-titel-fix/`.

## Stand am 14.09.2026 (Nachzüge zu Item #59: Cache-Busting 92→93 & 46→47, Escape-Abbruch Weg A mit Fokus-Transfer)

- **Zwei Nachzüge aus der Rückkanal-Abnahme zu Item #59 umgesetzt:**
  - **P1 (Cache-Busting nachgezogen):** `gui/static/index.html` auf `style.css?v=47` und `app.js?v=93` angehoben; alle 9 relativen Modul-Importe in `gui/static/app.js` konsistent auf `?v=93` gebumpt (`utilities.css?v=1` bleibt unverändert). Verhindert Auslieferung veralteter Caches im Browser.
  - **P2 (Escape-Abbruch real repariert):** In `gui/static/js/masked_input.js` wird nach `display: flex` des Confirm-Dialogs der Fokus sofort auf den Abbrechen-Button `confirmNoBtn` gelegt (vor dem Ausblenden des `×`-Buttons), wodurch der Fokus nicht auf `body` abstürzt. Tastatur-Listener am Dialog und Wrapper fangen `Escape` ab, schließen den Dialog, setzen die Flags zurück und fokussieren das Eingabefeld.
  - **Falsch-positiver Test behoben:** Test-Mock in `tests/frontend/masked_input.test.js` mit `focus()`/`blur()`, `document.activeElement` und Bubbling ausgestattet. Der Test sendet `Escape` an das fokussierte Element (nicht künstlich an das Input) und verifiziert Schließen, Rücksetzen und Fokus-Rückkehr.
  - **Scope-Treue (Abschnitt 4):** Weitere Rückkanal-Punkte (Save-Atomarität, E2E-Kette, hasKey, doppelte Flags, Undo) in `ROADMAP.md` als Item #63 festgehalten, nicht in diesem Nachzug vermischt.
  - 134 Frontend-Tests grün (inkl. 25 in `masked_input.test.js` und 3 in `cache_busting.test.js`; `cache_busting.test.js` unverändert belassen, da Item #61 vorbehalten).

## Stand am 14.09.2026 (Roadmap-Item #59 umgesetzt: Expliziter Löschweg für maskierte Key-Felder)

- **Roadmap-Item #59 (Expliziter Löschweg für maskierte Key-Felder) umgesetzt**:
  - Zweistufiger Inline-Lösch-Button (`.masked-key-delete-btn`) neben dem Badge in allen 6 `.masked-key-field`-Blöcken in `gui/static/index.html`.
  - Inline-Bestätigungsdialog (`.masked-key-confirm`) mit Bestätigen/Abbrechen direkt unter dem Feld, gesteuert über `gui/static/js/masked_input.js`.
  - Bei Abbruch oder `Escape`: Ausgangszustand wird wiederhergestellt.
  - Bei Bestätigung: Feld wird geleert, `dataset.deleted = "true"` gesetzt; `validateMaskedInput` liefert `{ valid: true, changed: true, value: "" }`, wodurch der leere Wert im bestehenden Save-Payload landet.
  - W1-Schutzwirkung für normales Leeren/Editieren ohne Löschbestätigung bleibt vollständig erhalten (`changed: false`, Blur-Restore).
  - Vollständige Frontend-Testsuite in `tests/frontend/masked_input.test.js` (AK1–AK7 + DOM-Struktur, 25 Tests in masked_input.test.js, 134 Tests gesamt grün).

## Stand am 08.09.2026 (Item #60 umgesetzt; Rückblick-Abnahme der zwei Nachzüge, Rückkanal ohne Blocker)

- **Roadmap-Item #60 (Theme-Autosave-Fehler sichtbar) umgesetzt** (Hauptimplementierung auf Branch `a2/20260908T063755Z`, Rückblick dazu unter `docs/sessions/2026-09-08-theme-autosave-rueckblick/`). Diese Session behandelt die **zwei Nachzüge** auf Branch `a2/20260908T095833Z` (ungemergt, kein Push — Git-Zustand hier nicht selbst verifizierbar): (1) hartcodiertes `style`-Attribut am Fehler-Element durch theme-fähige CSS-Klasse `.theme-autosave-error` mit `var(--danger, #ef4444)` ersetzt (`index.html:1729`, `style.css:3752-3756`), (2) in `ROADMAP.md` Item 60 die beim Abhaken gelöschte Zurückstellungs-Begründung wiederhergestellt (Zeile 1720).
- **Rückkanal-Konsultation (scout/advocatus/produktberater) durchgeführt, Urteil: keine Blocker.** [advocatus] bestätigt AC1/2/3/5 erfüllt, Scope-Treue eingehalten; fand als einziger Punkt den Widerspruch AC4-Wortlaut ("vier bestehende Tests unverändert") vs. Ist-Zustand (Struktur-Test erwartungsgemäß angepasst, 5. ROADMAP-Test ergänzt — Abdeckung inhaltlich nicht schwächer). [produktberater]: Nutzerbedürfnis erfüllt, beide Nachzüge als technische Hygiene bzw. Entscheidungsnachvollziehbarkeit sinnvoll, Scope-Disziplin "vorbildlich", Abnahme empfehlenswert. [scout]: richtige Entscheidung gegen Wiederverwendung von `.masked-key-error` (unterschiedliche Sichtbarkeits-Semantik); Anschlussideen u. a. Kontrast-Check `--danger` im Superfood-Light-Theme, dokumentarisches Prinzip "ROADMAP-Kontext bleibt beim Abhaken erhalten".
- **Erkenntnis zur Theme-Fähigkeit (advocatus N1, scout §1):** Kein Theme überschreibt aktuell `--danger` (einzige Definition `:root`, style.css:26) — der Nachzug 1 ist heute Konsistenz/Zukunftssicherheit, keine sichtbare Farbänderung. Gegenprobe: `.hidden` nutzt `display:none !important` (style.css:640), die neue Klasse hat kein `display` → Ausblend-Mechanismus robust (advocatus N3).
- **Offen vor Merge (nach Rückkanal):** AC4-Abweichung dokumentieren (advocatus S1), optional ROADMAP-Test auf Kernsatz verschärfen (S2), ROADMAP-Datum "Erledigt (2026-09-08)" erst mit echtem Merge bestätigen (S3); `npm run test:frontend` und Git-Status wurden in dieser Session **nicht** ausgeführt (bash deny) — Verifikation obliegt Alex/Worker. Rohoutputs: `docs/sessions/2026-09-08-rueckblick-theme-autosave-nachzuege/`.

## Stand am 06.09.2026 (Roadmap-Item 24 umgesetzt, Gate-A2-Orchestrierung real erprobt)

- **Roadmap-Item 24 (API-Key Maskierung UX) inhaltlich abgeschlossen**, real über die neue 2-Gate-Kreativteam-Planung + Gate-A2-Ausführung erprobt (Kit-PR #87): Kickoff-Freigabe → Kreativteam-Session (produktberater/advocatus/grafiker) → Plan-Freigabe → Ausführung über den Gate-A2 Worker/Reviewer-Zyklus → Anwendung auf einen neuen Branch → Kreativteam-Rückkanal (scout/advocatus/produktberater) → Alex' finale Entscheidung.
- **Zwei echte Nachbesserungsrunden**, beide vom Rückkanal selbst gefunden und real verifiziert: **K1** (Theme-Autosave schickte maskierte Key-Werte mit, Backend lehnte mit HTTP 400 ab, Theme-Wechsel schlug still fehl — genau die Fehlerklasse, die Item 24 beseitigen sollte) und **W1** (ein Feld, das nach Clear-on-Edit nie neu befüllt wurde, konnte beim Speichern den ursprünglichen Key löschen). Beide von advocatus mit Dateibelegen als behoben bestätigt.
- **Nebenwirkung des W1-Fixes gefunden und entschieden:** Löschen eines Keys über die UI ist dadurch aktuell nicht mehr möglich (nur noch über `.env`). Alex' Entscheidung: für Item 24 nur dokumentieren + toten Badge-Code entfernen (Option A), echten Löschen-Button als eigenes Folge-Item 59 zurückgestellt. Theme-Fehler-Sichtbarkeit ebenfalls als Item 60 zurückgestellt (Scope-Creep-Vermeidung).
- **Drei echte, vorher unsichtbare Infrastruktur-Bugs im Kit-Repo gefunden und behoben** (nicht in diesem Repo, aber diesen Lauf blockierend): `A2_TEST_CMD` wurde nie an den Docker-Container weitergereicht; `MAX_ARG_STRLEN`-Guard war zu konservativ (65536 statt real 131072 Byte Kernel-Grenze); `.env.example` wurde vom `.env.*`-Tar-Exclude fälschlich mitgetroffen und brach dadurch `git apply --check`. Außerdem ein Regex-Bug (`project_dir`-Mismatch-Heuristik griff auf eine `/`-Stelle MITTEN in einem relativen Pfad statt nur am Pfadanfang) und zweimal ein Whitespace-Pre-Commit-Hook-Konflikt durch worker-generierten Code (Fix als Kit-Roadmap-Punkt vorgemerkt: `git apply --whitespace=fix`).
- **Prozess-Erkenntnis (Alex, 06.09.2026):** Bei Gate-A2-Ausführungsläufen soll Claude als Orchestrator nur vermitteln (Läufe anstoßen, Ergebnisse berichten, an Freigabepunkten stoppen), nicht manuell in den Lauf eingreifen — jeder Punkt, an dem manuell nachgeholfen werden musste, ist ein struktureller Befund für die Pipeline selbst, kein einmalig zu behebendes Detail.
- **Branch:** `a2/20260906T055637Z` (Medienwerkzeug), aufbauend auf zwei vorherigen Zwischenständen, noch nicht gemergt, kein Push. Session-Artefakte unter `docs/sessions/2026-09-03-api-key-maskierung-ux/`, `docs/sessions/2026-09-05-abnahme-apikey-maskierung/`, `docs/sessions/2026-09-06-rueckblick-abnahme-apikey-maskierung/`.

## Stand am 02.09.2026 (Deployment-Notizen live verifiziert, Item 53 Schritt 1 gemergt)

- **Deployment-Notizen strukturiert und live verifiziert** (PR [#131](https://github.com/salutaris91/Medienwerkzeug/pull/131)/[#132](https://github.com/salutaris91/Medienwerkzeug/pull/132)/[#133](https://github.com/salutaris91/Medienwerkzeug/pull/133), alle gemergt): Auf Alex' Anstoß ("wie bekomme ich Updates, worauf muss ich achten") bekam `CLAUDE.md`s "Deployment-Notizen"-Abschnitt feste Unterpunkte (Update-Mechanismus, -Befehle, Verifikation, Rollback) — Vorlage dafür zusätzlich im Kit selbst (`CLAUDE.project.template.md`) generalisiert. Danach real gegen das NAS getestet (`ssh nas-ts`): Update `v90`→`v91` ausgeführt, alle drei Verifikationswege bestätigt (`/api/healthz`, App.js-Versionsabgleich, `docker inspect`-Image-Alter) — ein `docker inspect`-Befehl brauchte einen Fix (fehlendes Arbeitsverzeichnis).
- **Roadmap-Item 53, Schritt 1 umgesetzt und gemergt** (PR [#134](https://github.com/salutaris91/Medienwerkzeug/pull/134)): Health-Check-Anzeigemodus "Schweregrad" (kritisch/Warnung/Hinweis) komplett entfernt — Button, Umschalt-Logik, `HEALTH_SEVERITY`-Konstante, Gruppierung. Zähler-Chips zeigen jetzt Gesamtzahl + vier Gruppenzähler (Metadaten/Artwork/Dateien/Struktur). Backend/API/Cache (`severity`-Feld) bewusst unangetastet — nur die Frontend-Anzeige ignoriert es jetzt (Schritt 2, Backend-Bereinigung, bleibt offen). `app.js` dabei netto ~90 Zeilen kleiner.
- **Erster echter End-to-End-Durchlauf des neuen, gebündelten Kit-Werkzeugs** (`gate_run_and_review_task`, Kit-Repo-PR #85): Ausführung + Anwendung + Rückkanal-Abnahme in einem Aufruf getestet (Wegwerf-Repo), danach die eigentliche Item-53-Umsetzung weiterhin über die Einzelschritte gefahren, da das Bündel-Werkzeug zu dem Zeitpunkt noch nicht gemergt war.
- **Rückkanal-Abnahme (scout + advocatus) durchgeführt** — VERDICT: APPROVE, keine Blocker. `scout` empfiehlt als Nächstes: erst Item 56 (SCAN_VERSION-Regressionstest) als Sicherheitsnetz, dann Item 53 Schritt 2 (Backend-Bereinigung) mit `SCAN_VERSION`-Bump — beide zusammen in einem Branch. Session-Artefakte unter `docs/sessions/2026-09-01-rueckblick-item53-schritt1/`.
- **Prozess-Entscheidung (Alex, 02.09.2026):** STAND.md-Nachführung und Session-Artefakt-Archivierung sollen künftig standardmäßig passieren, ohne jedes Mal explizit nachzufragen.
- **Zwei technische Bugfixes unterwegs entdeckt und im Kit-Repo behoben** (nicht in diesem Repo): eine Fehlalarm-Erkennung im `project_dir`-Pfadschutz (Task-Text mit Schrägstrichen wurde fälschlich als Pfad erkannt) und ein agy-Timeout bei größeren Aufgaben (300s reichten für den Severity-Umbau nicht, auf 900s erhöht).

## Stand am 01.09.2026 (K1-Cache-Busting-Fix via Kreativteam-Orchestrierung, PR #130 gemergt)

- **Kit-Migration abgeschlossen:** `chore/adopt-ai-coding-kit` (PR #128) und die Kreativteam-Session-Artefakte (PR #129) sind gemergt. `main` trägt jetzt vollständig das AI-Coding-Starter-Kit inkl. Gate A2/A3.
- **Erster echter End-to-End-Durchlauf der vollen Kit-Orchestrierung** gegen dieses Projekt: Planungsteam (`ceo-planner` + `produktberater`/`advocatus`/`scout`, headless via OpenCode-Bridge) → Ausführungsteam (Gate A2, drei Läufe) → zurück ans Planungsteam (`repo-operator` committet/pusht/erstellt PR) → Alex merged.
- **Gefixt:** Cache-Busting-Versionsdrift (K1, von `advocatus` gefunden und gegen den echten Code verifiziert) — `app.js`/`index.html` liefen mit drei divergierenden Versionsständen (`?v=73/78/90`) auseinander, `style.css`/`utilities.css` hatten dieselbe Fehlerklasse. Alle jetzt vereinheitlicht (`v91`/`v45`/`v1`) plus drei neue Regressionstests (`tests/frontend/cache_busting.test.js`).
- **ROADMAP-Hygiene:** Fehlende Tabellenzeilen für Items 52–55 ergänzt, dangling `#58`-Referenz bei Item 39 auf den echten Fix in `auth_middleware.py` korrigiert, veraltete `v78`-Referenz robuster umformuliert. Zwei neue Backlog-Items (56/57): `SCAN_VERSION`-Bump-Absicherung für Item 53 Schritt 2, zentrales Versions-Bump-Skript.
- **PR:** [#130](https://github.com/salutaris91/Medienwerkzeug/pull/130), gemergt (`14a436c`). Session-Artefakte unter `docs/sessions/2026-09-01-k1-cache-busting-pr/`.
- **Offen:** Nach GitHub-Actions-Build folgt auf dem NAS `docker compose pull && docker compose up -d`. Roadmap-Item #53 (Health-Schweregrade entfernen) ist der von produktberater/ceo-planner empfohlene nächste Schritt.

## Stand am 18.07.2026 (OFDb-Filmdetails inkl. FSK im NFO-Agenten)

- **Anlass:** Klick auf ein OFDb-Suchergebnis lief in einen TMDB-404, weil `fetch_movie_nfo_data` keinen OFDb-Zweig hatte und die OFDb-ID in den TMDB-Zweig fiel. Zudem lieferte TMDB für „Killing Faith" keine FSK — verifiziert gegen die Rohdaten (DE-Einträge mit leerem Zertifikat); die OFDb-Seite führt dagegen „Freigabe: FSK 16".
- **Gemeinsamer Parser:** `_parse_ofdb_film_page` extrahiert Titel, Jahr, Plot, Schauspieler und neu FSK („Freigabe: …", validiert über `normalize_fsk`) sowie Genres; genutzt vom Detail-Abruf und von `generate_ofdb_nfo`.
- **Neuer Detail-Zweig:** OFDb-IDs füllen jetzt das NFO-Agent-Formular (inkl. FSK und Genres); Fehler werden geloggt und als Fehlermeldung mit „Erneut versuchen" angezeigt statt als irreführender TMDB-404.
- **Vollständigere OFDb-NFOs:** `generate_ofdb_nfo` schreibt jetzt auch `<mpaa>` und `<genre>`-Tags; der Seitenabruf nutzt den Retry-Helfer (`fetch_html_with_retry`, gemeinsame Basis `_open_with_retry`).
- **Roadmap:** Item 55 (Multi-Provider-Metadatenvergleich mit Feld-Badges, alternativ/kumulativ je Feld) als Ausbau des Wizards notiert.
- **Verifikation:** 5 neue OFDb-Tests (Parser, Detail-Abruf, Fehlerpfad, ungültige ID, NFO-Schreiben); volle Suiten grün.

## Stand am 16.07.2026 (Metadaten-Abrufe: Retry gegen transiente Timeouts)

- **Anlass:** Auf dem NAS schlugen TMDB-Suche und -Detailabruf sporadisch mit `The read operation timed out` fehl (unter Last), obwohl die Verbindung grundsätzlich in 0,2 s steht — verifiziert per Container-Test. Detail-Fehler wurden zudem nur an die UI gemeldet, nie geloggt.
- **Retry-Helfer:** `fetch_json_with_retry` in `mw_metadata.py` wiederholt Netzwerkfehler bis zu 3-mal mit kurzem Backoff (Timeout 15 s) und loggt jeden Fehlversuch sichtbar. Echte HTTP-Antworten (4xx/5xx) werden nie wiederholt.
- **Umgestellte Aufrufe:** TMDb-Film- und -Serien-Suche (ID- und Textsuche), TVDB- und TMDb-Serien-Details, TMDb-Film-Details, TMDb-Episoden-Details — die interaktiven Pfade des NFO-Agenten. Alle Fehlerpfade der Detail-Abrufe loggen jetzt zusätzlich per `log_message`.
- **UI statt Alert:** Scheitert ein Detail-Abruf endgültig, erscheint im Suchbereich eine Fehlerzeile mit „Erneut versuchen"-Button statt eines blockierenden Alerts.
- **Nicht angefasst:** Die übrigen ~25 Ein-Schuss-Abrufe (Episodenlisten, Artwork, OFDB, TVDB-Suche u. a.) — flächendeckende Umstellung siehe Roadmap-Item 54.
- **Verifikation:** 4 neue Backend-Tests (Retry, sichtbares Aufgeben, kein HTTP-Retry, Fehlerpfad), 1 neuer Frontend-Test (Inline-Retry statt Alert); volle Suiten grün.

## Stand am 16.07.2026 (Phase 2.5c – dritte Abnahmerunde: Button-Label & Mediathek-Treffer)

- **Button-Text folgt den sichtbaren Feldern:** „Trotz unvollständiger Metadaten fortfahren" bewertete bisher nur die Serien-Felder — im Staffel-/Folgenmodus sind die aber ausgeblendet, manuell ausgefüllte Episodenfelder zählten nicht. Jetzt bewertet der Button genau die Felder, die der aktive Modus anzeigt und schreibt, und aktualisiert sich live beim Tippen (auch in Episodenfeldern).
- **Mediathek-Treffer ohne TVDB-Irrweg:** Der Freitext-Eintrag „(Freie Mediathek-Suche)" wurde beim Anklicken auf den Provider TVDB gezwungen — daher die unpassende TVDB-Fehlermeldung (die Warnung hatte Substanz, war aber ein Routing-Fehler). Der Eintrag wirkt jetzt als Abkürzung zur manuellen Eingabe: Provider „Manuell", Titel vorbefüllt, keine ID-Abfrage.
- **Wizard als Follow-up beschlossen:** Der mehrstufige NFO-Agent-Wizard (Quelle wählen → Prüfen & Bearbeiten) ist als Roadmap-Item 52 dokumentiert und wird nach dem Merge dieses Branches separat umgesetzt.
- **Verifikation:** 97 Frontend-Tests grün (2 neue); Backend unverändert bei 459; Image neu gebaut.

## Stand am 16.07.2026 (Phase 2.5c – zweite Abnahmerunde: NFO-Agent-Korrekturen)

- **Zurück-Button nur bei echtem Rückweg:** „Zur vorherigen Ansicht" erscheint im NFO-Agenten nur noch, wenn der Einstieg über eine engere Ansicht (Folge/Staffel/Serien-NFO) erfolgte — beim Direkteinstieg „Ganze Serie bearbeiten" gibt es keinen Rückweg und keinen Button.
- **Provider-ID ist optional:** Ohne ID wird nicht mehr blockiert („Bitte gib eine Show- oder Movie-ID an"), sondern automatisch manuell verarbeitet: Die eingegebenen Formularfelder werden per Patch geschrieben, kein Metadatendienst wird abgefragt. Ein Film-Job ganz ohne Quelle schlägt sichtbar fehl statt still „Erfolg" zu melden.
- **Befunde verschwinden nach Korrektur sofort:** Nach erfolgreichem Schreiben prüft der Prozessor jede geschriebene NFO erneut (`refresh_issues_after_nfo_write`) und entfernt nur tatsächlich behobene Befunde (unvollständig/fehlend/FSK) aus dem aktuellen Scan-Ergebnis — derselbe Mechanismus wie beim FSK-Quick-Fix. Nicht behobene Felder bleiben sichtbar.
- **Verifikation:** Volle Test-Suiten grün (Backend + 95 Frontend-Tests, davon 4 neue); Image neu gebaut.

## Stand am 15.07.2026 (Phase 2.5c – Feedback aus der visuellen Abnahme)

- **Leeres Ignoriermodal behoben:** Ursache war ein Health-Cache aus einem Zwischenstand des Branches, dem die Besitzfelder (`scope_*`, `series_path`) fehlten — Version 4 wurde früh gebumpt, die Felder kamen später. Cache-Version 5 invalidiert solche Stände überall.
- **Modusleiste oben:** Die Leiste „Staffel/Folge/Serie bearbeiten" mit dem Wechsel „Ganze Serie bearbeiten" sitzt im NFO-Agenten jetzt direkt unter der Modal-Überschrift statt zwischen Optionen und Editor.
- **Serien/Filme-Tabs:** Die Medienansicht trennt Serien und Filme über Tabs mit Zählern; der aktive Tab bleibt über Status-Aktualisierungen erhalten. Die Emoji-Präfixe (📺/🎬) entfallen.
- **Kräftigere Karten:** Serien- und Filmkarten haben deutlichere Rahmen, eigenen Hintergrund, mehr Abstand und einen größeren Titel über den Status-Chips.
- **Verifikation:** 457 Backend- und 93 Frontend-Tests bestanden; Image neu gebaut, Smoke-Test grün.

## Stand am 15.07.2026 (Phase 2.5c – Review-Findings: typgenaue Ignorierregeln)

- **Typgenaue Ignorierregeln:** Bereichsbezogene Regeln speichern jetzt explizite Hinweisarten statt ganzer Gruppen. Eine Regel erfasst damit nie stillschweigend Hinweisarten, die erst nach dem Speichern registriert werden — die entsprechende Zusage aus dem Implementierungsplan gilt wieder.
- **Typgenaue Migration:** Alte strikte Staffel-Schlüssel für unvollständige NFOs und kleine Dateien werden pro Hinweisart überführt; frühe Gruppenregeln aus diesem Branch werden einmalig auf die zum Zeitpunkt der Migration registrierten, ignorierbaren Typen expandiert und so persistiert.
- **Feineres Modal:** Das Ignoriermodal zeigt jede vorhandene Hinweisart einzeln, gruppiert nach Katalog-Gruppe, mit Teilzustands-Gruppenschaltern und „Alle auswählen“. Gesendet werden ausschließlich die gewählten Hinweisarten; das Backend akzeptiert nur registrierte, ignorierbare Typen.
- **Umgebungsunabhängiger Runtime-Test:** Der OrbStack-Worktree-Test enthält jetzt die Compose-Datei im Fixture und läuft dadurch auch bei laufendem Docker grün — zuvor war er nur bei gestopptem Docker erfolgreich.
- **Dokumentierte Verträge:** `API.md` beschreibt jetzt die `findings`-Endpunkte (einzelne Schlüssel, bereichsbezogene Regeln, Wiederherstellen) sowie den `issue_catalog`- und Besitzpfad-Vertrag des Health-Status.
- **Verifikation:** 457 Backend- und 92 Frontend-Tests bestanden (bei laufendem Docker verifiziert); Syntax- und Whitespace-Prüfungen fehlerfrei.

## Stand am 15.07.2026 (Phase 2.5c – hierarchische Health-Ansicht und persistente Hinweisregeln)

- **Ein zentraler Befundkatalog:** Jeder Health-Typ besitzt nun eine stabile Definition für Bezeichnung, Gruppe, erlaubte Medienebenen, Reparaturweg und Ignorierbarkeit. Scanner, API, Oberfläche und Tests verwenden denselben Vertrag; unbekannte Typen fallen in einen sichtbaren, nicht ignorierbaren Sicherheitszustand.
- **Explizite Medienzugehörigkeit:** Befunde tragen kanonische Serien-, Staffel-, Folgen- beziehungsweise Filmpfade. Dadurch werden FSK-, NFO-, Artwork-, Datei- und Strukturhinweise ohne Frontend-Heuristiken der richtigen Ebene zugeordnet.
- **Ruhige Hierarchie:** Die medienorientierte Ansicht führt von der Serienzusammenfassung über einklappbare Staffeln zu einklappbaren betroffenen Folgen. Serien-, Staffel- und Folgenbefunde bleiben getrennt; jede Ebene bietet genau ihren passenden Metadaten-Workflow.
- **Staffel-Metadaten bearbeitbar:** Vorhandene `season.nfo` und betroffene Folgen lassen sich im Staffelkontext gemeinsam prüfen, ohne die `tvshow.nfo` unbeabsichtigt zu verändern. Eine fehlende `season.nfo` bleibt weiterhin optional.
- **Persistente, bereichsbezogene Hinweise:** Nutzer können für Film, Serie, Staffel oder Folge gezielt vorhandene Gruppen wie Metadaten, Artwork oder Dateien ausblenden. Ein Bestätigungsmodal zeigt nur tatsächlich betroffene Gruppen; alle Regeln können über „wieder einblenden“ vollständig zurückgenommen werden.
- **Kompatible Migration:** Alte exakte Ignorier-Schlüssel und Duplikat-Ausnahmen bleiben erhalten. Nur die früher mehrdeutigen strikten Staffel-Schlüssel für NFO- und Dateihinweise werden automatisch in das neue Regelschema überführt; ähnlich benannte Ordner wie `Staffel Backup` bleiben exakte Altregeln.
- **Verifikation:** 456 Backend- und 92 Frontend-Tests bestanden; Syntax-, Sicherheits-, Migrations- und Whitespace-Prüfungen sind fehlerfrei.

## Stand am 15.07.2026 (Phase 2.5c – vereinfachte Metadatenführung)

- **Ein gemeinsamer Prüf- und Bearbeitungsbereich:** Der NFO-Agent zeigt Datei- und Vollständigkeitsstatus jetzt direkt innerhalb der Film- beziehungsweise Serien-Metadaten. Der frühere separate Prüfabschnitt und die zweite Warnbox am Formularende entfallen.
- **Einfache Statussprache:** Statt Mengenangaben wie `2 Angaben fehlen` erscheint nur noch `Metadaten unvollständig`. Fehlende Dateien werden als `Fehlende Metadaten` und unlesbare Inhalte als `Metadaten nicht lesbar` bezeichnet.
- **Einheitliche Aktion:** In allen Health-Ansichten führen einzelne NFO- und FSK-Probleme über den gemeinsamen Button `Metadaten bearbeiten` in denselben NFO-Workflow. Technische Zusätze wie `FSK noch nicht setzbar` entfallen.
- **Ruhigere Darstellung:** `movie.nfo` und `tvshow.nfo` verwenden in den Health-Details dieselbe Typografie; die Zusammenfassung spricht nur noch von `Metadaten` statt von `NFO-Metadaten`.
- **Verifikation:** 445 Backend- und 87 Frontend-Tests bestanden; Syntax- und Whitespace-Prüfung sind fehlerfrei.

## Stand am 14.07.2026 (Phase 2.5c – kontextbezogene NFO-Bearbeitung)

- **Passender Einstieg:** Ein Klick auf `tvshow.nfo` öffnet ausschließlich die Serien-NFO-Bearbeitung. Ein Klick auf eine Episode öffnet genau diese Folge, wählt sie aus und blendet andere NFOs zunächst aus. Das gilt in medienorientierter, Schweregrad- und Fehlertyp-Ansicht.
- **Bewusste Erweiterung:** `Ganze Serie bearbeiten` erweitert dieselbe Ansicht um Serien-NFO und auswählbare Folgen. `Zur vorherigen Ansicht` stellt unabhängig vom Einstieg die ursprüngliche Serien- oder Folgenansicht wieder her.
- **Sicherer Payload:** Die Folgenansicht setzt `write_show_nfo=false` und sendet nur die fokussierte Episode. Die Serien-NFO-Ansicht sendet keine Episoden-Mappings. Fingerprints und bestehender Konfliktschutz bleiben unverändert.
- **Knappe, eindeutige Texte:** Zusätzliche Erklärungstexte entfallen. Fehlende Quellen werden als `Noch keine Angabe` beziehungsweise nach einer Suche als `Metadatensuche liefert keine Angabe` bezeichnet.
- **Verifikation:** 445 Backend- und 87 Frontend-Tests bestanden; Syntax- und Whitespace-Prüfung sind fehlerfrei.

## Stand am 14.07.2026 (Phase 2.5c – FSK als Bestandteil des NFO-Workflows)

- **Ein gemeinsamer Bearbeitungspfad:** Einzelne fehlende oder ungültige FSK-Werte öffnen jetzt den NFO-Agenten. Fehlende NFOs werden erstellt, vorhandene NFOs standardmäßig nur in den ausdrücklich ausgewählten Feldern ergänzt; vollständiges Ersetzen bleibt eine bewusste Option.
- **Transparente Metadaten:** Titel, Jahr, Plot, Genre und FSK zeigen ihre Herkunft aus vorhandener NFO, Metadatendienst oder manueller Eingabe. Fehlende Kernangaben erzeugen einen ruhigen, nicht blockierenden Hinweis und können ergänzt oder bewusst leer gelassen werden.
- **Sicheres Schreiben:** Der gemeinsame, byteerhaltende NFO-Schreiber verändert nur `title`, `year`, `plot`, `genre` und `mpaa`, erhält sonstige XML-Inhalte, Dateirechte und deklarierte Kodierungen und legt Backups an. Fingerprints verhindern Änderungen auf veralteter Vorschau; Episodenkonflikte werden als Jobfehler sichtbar.
- **Hierarchische Aktionen bleiben:** Staffel- und Serien-FSK-Aktionen bleiben für echte Gruppenfälle bestehen und verwenden weiterhin die sichere Stapelvorschau.
- **Verifikation:** 445 Backend- und 83 Frontend-Tests bestanden; zusätzliche Regressionstests prüfen Byte-Treue, Einzelfeld-Patches, Kodierungserhalt, sichtbare Metadienst-Fehler und Fingerprint-Konflikte.

## Stand am 14.07.2026 (Phase 2.5c – sichtbarer FSK-Status und klare NFO-Agent-Hierarchie)

- **FSK bleibt sichtbar:** Der medienorientierte Überblick behandelt FSK weiterhin als Teil der NFO-Metadaten, zeigt den konkreten Zustand aber wieder in einem eigenen kompakten Chip. Serien fassen betroffene Haupt-NFOs und Episoden verständlich zusammen; Filme zeigen fehlende, ungültige oder vorhandene Freigaben direkt.
- **Befund vor Bearbeitung:** Der NFO-Agent zeigt den Zustand der `tvshow.nfo` beziehungsweise `movie.nfo` jetzt oberhalb von Titel, Jahr und Plot. Status, kurze Erklärung und die Aktion `Verarbeiten`/`Überspringen` bilden einen gemeinsamen Befundkasten.
- **Saubere Abschnittstrennung:** Haupt-NFO, editierbare Haupt-Metadaten und Episoden-NFOs sind visuell und semantisch getrennt. Im Film-Modus wird der Episodenabschnitt vollständig ausgeblendet.
- **Verifikation:** 437 Backend- und 82 Frontend-Tests bestanden. Das aktuelle Image wurde in der isolierten OrbStack-Testumgebung gebaut und der Smoke-Test meldet `health=ok` sowie `runtime=docker`.

## Stand am 14.07.2026 (Phase 2.5c – autoritativer NFO-Agent-Medientyp)

- **Backend als Quelle der Wahrheit:** `/api/scan-project` bestimmt Film oder Serie vorrangig über die konfigurierte NAS-Kategorie. Für Inbox-Projekte bleiben NFO-Root, Dateinamen und Serienstruktur als kontrollierter Fallback erhalten.
- **Einheitlicher Haupt-NFO-Vertrag:** Die API liefert `main_nfo_status` für `movie.nfo`, Film-Sidecars oder `tvshow.nfo`; die bisherigen typspezifischen Statusfelder bleiben kompatibel.
- **Film-spezifischer NFO-Agent:** Filme zeigen Filmtexte, Filmprovider und genau ihre Haupt-NFO. Staffelwahl, `tvshow.nfo` und Episoden-Mappings werden nicht mehr fälschlich angezeigt.
- **FSK als NFO-Metadatenproblem:** Die ruhige Medienzusammenfassung gruppiert fehlende oder ungültige FSK unter `NFO-Metadaten: prüfen`. In den Details bleibt die sichere, feldgenaue Aktion `FSK setzen` getrennt vom vollständigen NFO-Agenten.
- **Verifikation:** Syntax-, Whitespace- und gezielte Regressionstests bestanden; vollständig grün mit 437 Backend- und 80 Frontend-Tests.

## Stand am 14.07.2026 (Phase 2.5c – ruhige Medienübersicht und eindeutige FSK-Aktionen)

- **Ruhige, klickbare Übersicht:** Der medienorientierte Health-Modus zeigt pro Film oder Serie eine dauerhaft sichtbare Zusammenfassung. Native, klar beschriftete Detailbereiche enthalten die einzelnen Befunde und Aktionen.
- **Keine doppelten NFO-Agenten:** NFO-Agent-Aktionen stehen ausschließlich an der konkreten NFO-Detailzeile. Eine fehlende `tvshow.nfo` erzeugt genau eine Aktion statt einer doppelten Serien- und Detailaktion.
- **Dateigenaue Episodenbefunde:** Fehlende Episoden-NFOs werden mit ihrem erwarteten NFO-Pfad und dem zugehörigen Staffelordner als Agent-Ziel erfasst. Backup-Ordner wie `Staffel Backup` sind durch eine zentrale, streng verankerte Staffelregel ausgeschlossen.
- **Staffel-NFO-Vertrag:** Vorhandene `season.nfo` wird in Staffel- und Serien-FSK-Scopes verarbeitet. Fehlt sie, wird sie nicht als obligatorische Datei oder eigener Health-Fehler erfunden.
- **Film-Modal und Abschlusszustand:** Einzelne Filme erhalten einen Film-spezifischen Titel ohne Serien-/Staffel-Scope, korrekte Singulartexte und ihren Mediennamen. Nach erfolgreichem Apply wird der Health-Status unmittelbar neu geladen und es bleibt genau eine Aktion `Fertig`.
- **Aktionsregeln:** Einzel-FSK-Buttons bleiben erhalten, solange keine echte Gruppenaktion dieselben Dateien abdeckt. Fehlende oder unlesbare NFOs bieten stattdessen den passenden NFO-Agenten an.
- **Verifikation:** 436 Backend- und 79 Frontend-Tests bestanden. Das aktuelle Image wurde in der isolierten OrbStack-Testumgebung gebaut und gestartet; Smoke meldet `health=ok` und `runtime=docker`, die Mount-Prüfung zeigt keinen NAS-Zugriff.

## Stand am 14.07.2026 (Docker-Neustart in OrbStack und NAS)

- **Ursache behoben:** Der In-App-Neustart beendete den Docker-Hauptprozess, während die OrbStack-Testumgebung den Container wegen `restart: "no"` ausgeschaltet ließ. Das Frontend wartete zugleich ohne Abbruchgrenze.
- **Laufzeitgerechter Neustart:** In Docker beendet die Anwendung nur noch den Hauptprozess und überlässt den Wiederanlauf dem Container-Supervisor. Die Desktop-Laufzeit behält den bisherigen Start eines Nachfolgeprozesses.
- **Produktionsnahe Testumgebung:** `compose.orbstack.yml` nutzt wie die NAS-Compose-Datei `restart: unless-stopped`, sodass der echte Neustartablauf vor dem Deployment geprüft werden kann.
- **Sichtbarer Fehlerzustand:** Die Browseroberfläche wartet höchstens 60 Statusabfragen und stellt danach Button und verständliche Fehlermeldung wieder her, statt endlos zu laden.
- **Regressionstests:** Runtime-, Backend- und Frontendtests prüfen Supervisor-Übergabe, Desktop-Kompatibilität, Compose-Policy, erfolgreichen Wiederanlauf und Zeitüberschreitung. Vollständig bestanden: 434 Backend- und 77 Frontendtests.

## Stand am 14.07.2026 (OrbStack – persistente Testeinstellungen über Worktrees)

- **Getrennte Lebenszyklen:** OrbStack-Testeinstellungen liegen jetzt projektweit unter `.runtime-test-shared/config`, während veränderliche Testmedien weiterhin je Worktree unter `.runtime-test/media-run` liegen.
- **Kein erneutes Onboarding:** Neue Feature-Worktrees verwenden automatisch die bereits eingerichtete Testkonfiguration des Git-Hauptrepositorys. Die vorherige isolierte Konfiguration wurde einmalig und bytegleich migriert.
- **Sicherer Reset:** `reset` ersetzt ausschließlich die Medien-Fixture des aktuellen Worktrees und verändert weder die gemeinsame Config noch branchbezogene Image-Metadaten.
- **Kompatibles Runtime-Env:** Vorhandene `runtime.env`-Dateien werden um `MW_TEST_CONFIG_DIR` ergänzt, ohne Image- oder Source-Metadaten zu verlieren.
- **Regressionstest:** Ein temporäres echtes Git-Worktree-Szenario prüft gemeinsame Config, lokale Medien, den Env-Upgradepfad und den Erhalt der Config beim Reset.
- **Runbook:** `docs/ORBSTACK_TESTING.md` erklärt das neue mentale Modell und die Speicherorte.

## Stand am 14.07.2026 (Phase 2.5c – FSK-Workflow-Abschlusskorrektur)

- **Worker-Zwischenstand bereinigt:** Die durch Leerzeilen auf 1.405 Zeilen aufgeblähte Backend-Testdatei wurde auf einen lesbaren Stand zurückgeführt; fachliche Regressionen wurden gezielt statt per globalem Whitespace-Skript ergänzt.
- **Backend-Sicherheitsverträge:** Tests sichern `agent_path` für flache und verschachtelte Episoden, Kategorie- und Serienroot-Grenzen, Symlink-Ausbrüche, vorhandene `season.nfo` sowie den Same-Count-Zielaustausch mit HTTP 409 und Schreibabbruch ab.
- **Produktionsnaher NFO-Agent-Lifecycle:** Die Frontend-Tests verwenden die echten Event-Bindings und den produktiven `/api/queue`-Pollingweg für erfolgreiche, fehlgeschlagene, abgebrochene und nicht mehr vorhandene Jobs.
- **Idempotente Event-Bindings:** Wiederholtes Binden erzeugt keine doppelten NFO-Agent- oder Health-Aktionslistener; Sonderzeichenpfade werden über die echte Event-Delegation korrekt an den NFO-Agenten übergeben.
- **Automatisierte Verifikation:** `python3 -m pytest tests/` mit 430 bestandenen Tests und `npm run test:frontend` mit 74 bestandenen Tests.
- **Projektwissen:** Der lokale Graphify-Wissensgraph und seine Wiki-/HTML-Exporte wurden nach Code und Dokumentation neu erzeugt.
- **OrbStack-Sicherheitscheck:** Der bestehende Testcontainer meldet `health=ok` und `runtime=docker`; seine Bind-Mounts zeigen ausschließlich auf `.runtime-test/media-run` und `.runtime-test/config` des bisherigen Fix-Worktrees. Ein aktueller Branch-Build und die visuelle Abnahme bleiben deshalb getrennte nächste Schritte.

## Stand am 14.07.2026 (Phase 2.5c-3 - FSK-Workflow-Integration Fix)

# Aktueller Stand

> Status: **FSK-Workflow-Integration (Phase 2.5c-1) fertig implementiert. Bereit für Code-Review & Tests.**

---

## Aktuelle Aufgabe

### Phase 2.5c-1 – FSK-Batch-Modal State-Machine & Sync
Alle 5 besprochenen Findings aus der Planungsphase wurden im Code erfolgreich behoben:
- [x] **Medientyp-Bootstrap:** Modal erhält `media_kind` aus strukturierter Übergabe. Fehlende Hierarchie bei gemischter Selektion wird berücksichtigt.
- [x] **Zustandsmodell (4-Phasen):** Modal verweilt im Zustand `Applying` und wechselt auf `Completed`, `Partial` oder `Failed`.
- [x] **Problem-Badges:** Issue-Keys werden in `renderHealthStatus` ausgelesen und als Badges angezeigt.
- [x] **NFO-Agent-Rückkehr:** FSK-Modal wird versteckt, wenn der NFO-Agent öffnet, und springt nach Erfolg des Agenten wieder auf inkl. Neu-Scan.
- [x] **Exakte Zielmengenprüfung:** Beim Apply wird ein strikter Realpath-Vergleich zwischen Preview- und Apply-Targets (inklusive Lückenüberprüfung) durchgeführt (HTTP 409).

## Erledigte Aufgaben

- [x] Code-Revision gemäß Review (Phase 2.5c-2).
- [x] Commit der Änderungen im Branch `fix/fsk-workflow-review`.
- [x] Graphify Knowledge-Graph aktualisiert.

## Nächster Schritt / Übergabe

- [ ] Alex: Branch `fix/fsk-workflow-review` lokal testen.
- [ ] Alex: Merge nach `main` (sofern alle Tests und UI-Flows passen).


## Stand am 14.07.2026 (Phase 2.5c-2 – Schritt 2: Serienorientierte Health-Ansicht & Gruppenaktionen abgeschlossen)

- **Phase 2.5c-2 (Schritt 2) – Serienorientierte Health-Ansicht & Gruppenaktionen (Branch `fix/fsk-workflow-review`):**
  * **Medienstruktur-Aggregation:** Health-Scan sammelt Filme, Serien, Staffeln und Episoden mitsamt Pfaden, FSK-Status und zugehörigen Issue-Keys.
  * **Cache-Upgrade:** `SCAN_VERSION` auf 3 angehoben, um alte v2-Zählerzustände im Cache zu entwerten und durch die neue medienorientierte `media_metadata` Struktur zu ersetzen.
  * **API-Erweiterung:** `/nas/health-status` liefert die aggregierte `media_structure` für Serien und Filme.
  * **UI-Integration:** Neue Ansicht `"Medienorientiert"` im Health-Anzeigemodus ermöglicht das Ausklappen von Serien -> Staffeln -> betroffenen Episoden.
  * **Serien- & Staffel-Gruppenaktionen:** Direktes Aufrufen des FSK-Batch-Modals für komplette Serien oder Staffeln mit Dropdown-Vorauswahl im Dashboard.
  * **Präzise Zähler- & Aktions-Trennung (Revision 2.2):** Die Prädikate `isEpAffectedGeneral` und `isEpFskActionable` trennen allgemeine Medienanzeige (`nfo_missing`, `unreadable`) von tatsächlichen FSK-Schreibaktionen.
  * **Konditionales Ausblenden:** FSK-Schreib-Buttons werden für unbeschreibbare Medien konsequent unterdrückt. Fehlt die `tvshow.nfo`, zählt die Serie selbst nicht als FSK-aktionsfähig. Sind jedoch mindestens zwei Episoden FSK-aktionsfähig, wird weiterhin eine Serien-Gruppenaktion angeboten, während an der Serie zusätzlich der `NFO Agent` verfügbar bleibt.
  * **Tests:** Python-Tests in `test_fsk_health.py` und erweiterte Node.js Frontend-DOM-Tests (69/69), welche insbesondere pfadbezogene DOM-Assertions für Mischfälle und FSK-Ausblendungen abdecken, erfolgreich umgesetzt.

## Stand am 13.07.2026 (Phase 2.5c-2 – Schritt 1: FSK Altersfreigaben Stapelverarbeitung & Integrität abgeschlossen)

- **Phase 2.5c-2 (Schritt 1) – FSK Altersfreigaben Stapelverarbeitung & Integrität (Branch `feature/fsk-workflow-overhaul`):**
  * **Binäres NFO-Schreiben:** Bytegenaue, binäre Ersetzung des Werts im `<mpaa>` Tag unter Erhalt von Dateirechten, Umlauten (BOMs), Attributen und Kommentaren.
  * **Race-Condition & mtime-Absicherung:** Präzise String-Repräsentation von `mtime_ns` im JSON-Plan zur Vermeidung von JavaScript-Rundungsfehlern. Toleranz gegenüber reinen mtime-Änderungen auf dem Server (keine Fehlalarme).
  * **Fehlende NFOs:** Korrekte Repräsentation als `status: "skipped_missing"` und `"fingerprint": null` im Clientplan. HTTP 409 bei Widersprüchen.
  * **Zentraler Media-Kind-Resolver:** Bestimmung von `media_kind` ausschließlich über den Resolver-Kategoriekontext (`walk_nas_categories`).
  * **UI & Barrierefreiheit:** Umstellung des FSK-Batch-Modals auf ein `<select>` Dropdown für den FSK-Zielwert. Inline-Fehlerpanel statt nativer `alert`/`confirm` Dialoge. Dynamische Beschriftung des Apply-Buttons ("X NFOs auf FSK Y ändern"). Monospace-Schrift für Pfadangaben.
  * **Testabdeckung:** Erstellung dedizierter Binärtests in `test_nfo_write.py` und API-Integrations- sowie UI-Tests in `test_fsk_batch.py` und `fsk_batch_dom.test.js`.

## Stand am 13.07.2026 (Phase 2.5c-1 – Hierarchische FSK-Zuweisung abgeschlossen)

- **Phase 2.5c-1 – Hierarchische FSK-Zuweisung (Plan v8):**
  * Der Review-Plan v8 wurde vollständig implementiert. Alle Backend- und Frontend-Tests laufen zu 100% grün, einschließlich der neuen Sidecar-Video-Validierungen und Partial-Status-Logik.
  * Backend-Zulässigkeitsprüfung `is_valid_media_nfo` mit strenger Video-Sidecar-Kopplung (für `/nas/health-fix` und `/nas/fsk-batch/apply`).
  * Unterstützung von `partial`/`failed` Statuswerten im `apply`-Endpunkt, inklusive Mapping von Exceptions auf feingranulare Status-Ergebnisse.
  * Update der Frontend-App-Logik (`app.js`) für das FSK-Batch-Modal, um dynamisch Hierarchie-Pfade (`series_path`, `season_path`) je nach Nutzer-Scope zu nutzen.
  * Frontend HTML-Render in `app.js` mit `data-scope-kind`, `data-series-path` und `data-season-path` Attributen ausgestattet.
  * Test-Suite für Plan v8 Lücken ergänzt (`test_fsk_batch.py`, `test_fsk_health.py`, `test_health_scan_cache.py`) und Dummy-Video-Dateien für Sidecar-Checks hinzugefügt.

## Stand am 12.07.2026 (FSK Batch: Hierarchische Zuweisung)

- **Hierarchische FSK-Batch-Zuweisung (Branch `feature/fsk-hierarchical-assignment`):**
  * **Scope-Auswahl:** Möglichkeit zur Zuweisung auf Datei- (`single`), Staffel- (`season`) oder Serien-Ebene (`series`).
  * **Preview & Payload:** Bei Änderung des Scopes wird die Preview mit den passenden Pfaden asynchron aktualisiert.
  * **Validierung:** `nas_api.py` führt strenge Security-Checks durch, sodass Ausbrüche aus dem NAS-Root per Symlink (inklusive temporären Dirs) konsequent geblockt werden.
  * **Unit Tests:** Vollständige DOM-Tests isolieren den FSK-Controller erfolgreich von globalem App-Status. Backend-Tests decken die hierarchische Pfadauflösung inklusive Scope-Prüfung ab.
  * **Test Isolation & Whitespace:** Der gesamte Branch ist whitespace-bereinigt. Der VM-Harness für Frontend-Tests läuft nun ohne irrelevante Timers und Fehler-Logs durch.

## Stand am 11.07.2026 (NFO-Agent: Kanonische Pfadauflösung & Health-Scan Ladeanzeige)

- **UX-Refinements & Ladeanzeige (Branch `feature/nfo-agent-refinements`):**
  * **Kanonischer tvshow.nfo Pfad:** Sowohl `/scan-project` als auch der NFO-Agent-Worker nutzen nun `resolve_series_root` für eine einheitliche Pfadauflösung (Elternordner bei Staffeln/Specials).
  * **Sicherheits-Härtung:** NFO-Agent validiert nun sowohl `current_dir` als auch den kanonischen Serienhauptordner `show_dir` per `is_path_allowed`.
  * **Optionales tvshow.nfo Schreiben:** Das Modal bietet für Serien eine optionale Kopfzeile (`⚙️ Verarbeiten` vs. `⏭️ Überspringen`) mit Statusbadges (`[Keine NFO]`, `[NFO fehlerhaft]`, `[NFO unvollständig]`, `[NFO vorhanden]`). Bei "skip" wird `write_show_nfo: false` übermittelt.
  * **Health-Scan Ladeanzeige:** Die Health-Tabelle fängt den Ladezustand nach Klick auf "Fertig" durch einen Lade-Spinner und einen Begleittext ("Health-Scan wird aktualisiert ...") ab. Suchparameter und KPIs werden ausgeblendet, bis der Scan abgeschlossen ist.
  * **Integrationstests & Review-Fixes:** Integrationstests decken die Cache-Invalidierung, das Patchen des DATA_DIR, den echten Workerpfad mit `write_show_nfo: false` sowie die API-Zustandsmatrix über den `/scan-project`-Response ab. Frontend-Tests verifizieren den sequenziellen `running -> warning` Übergang (Ausblenden des Spinners und Aktualisierung der Dashboard-Metadaten) und alle vier Statusbadges samt Payload-Semantik im NFO-Agenten. Alle 390 Backend- und 50 Frontend-Tests sind vollständig grün und Whitespace-bereinigt (`git diff --check` bestanden).

## Stand am 11.07.2026 (NFO-Agent: UX-Polish, Staffel-Ermittlung & Cache-Invalidierung)

- **UX-Polish & Polish (Branches `fix/nfo-agent-modal-ux` & `fix/nfo-agent-polish`):**
  * **Modal-Verhalten & done-Button:** Modal-Höhe ist nun auf `90vh` begrenzt; das Metadaten-Formular scrollt flexibel, damit die Buttons im Footer sichtbar bleiben. Ein neuer done-Button (kein Auto-Close) schließt das Modal erst auf Benutzer-Klick und triggert den Health-Scan neu.
  * **Polling über `/api/queue`:** Pollt nun den Fortschritt und Status direkt über die Queue-API `/api/queue` (Pipeline-Schritt `metadata`), was den nicht-existierenden `/api/jobs/logs`-Endpunkt vollständig ersetzt.
  * **NFO-Agent pro Einzelbefund:** Der obere Batch-Button wurde entfernt. Der NFO-Agent wird nun exklusiv per-Befund über einen `NFO Agent`-Button aufgerufen, da jedes Verzeichnis ein individuelles Mapping benötigt.
  * **Staffel-Ermittlung:** Erkennt die Staffelnummer automatisch aus dem Ordnernamen (z.B. `Staffel 2` oder `S03`) und befüllt das Staffel-Feld zur passenden Filterung der Episodenauswahl.
  * **Cache-Invalidierung:** Löscht bei erfolgreichem NFO-Agent-Lauf den Cache-Eintrag des Verzeichnisses und dessen Elternverzeichnisses (`HealthCacheManager.invalidate_entry`), damit korrigierte Befunde sofort nach dem Scan aus der Health-Liste verschwinden.
  * **Vergrößertes Log-Fenster:** Log-Fenster auf `200px` vergrößert.
  * **Unit-Tests:** Zusätzlicher Unit-Test `test_health_cache_invalidate_entry` hinzugefügt.

## Stand am 11.07.2026 (NFO-Agent: Auto-Suche & Metadaten-Vorbefüllung)

- **Auto-Suche & Metadaten-Vorbefüllung (Branch `feature/nfo-agent-autosearch`):**
  * **Backend-Namensbereinigung:** `get_clean_search_name` entfernt Provider-Tags (z.B. `[TVDB]`) und Staffel-Suffixe aus dem Pfadnamen, behält aber Jahreszahlen zur präzisen Suche.
  * **Parent-NFO-Lookup:** Sucht bei Staffelordnern im übergeordneten Elternverzeichnis nach `tvshow.nfo` und parst diese. Setzt `metadata_source = "nfo"`.
  * **Profil-Fallback:** Liefert Provider & ID aus dem Serienprofil, falls keine NFO existiert. Setzt `metadata_source = "profile"`.
  * **Frontend-Erweiterungen:**
    * Führt beim Öffnen des Modals automatisch die Metadaten-Suche mit dem bereinigten Namen aus.
    * Zeigt die Suchergebnisse in einer klickbaren Trefferliste an.
    * Kennzeichnet Treffer mit Badges (`aus tvshow.nfo`, `aus Serienprofil`, `Profil abweichend`) basierend auf normalisiertem Provider-Vergleich.
    * ID-Eingabe und Provider-Auswahl sind standardmäßig in eine einklappbare `<details>`-Box ausgelagert.
    * Blendet Fehlermeldungs-Alerts aus und öffnet stattdessen das Detail-Panel bei leeren oder fehlgeschlagenen Suchen.
  * **Videofilter-Bugfix:** Filtert in der Dateiliste Nicht-Video-Dateien (z.B. JPGs) zuverlässig heraus.
  * **Unit-Tests:** Zwei neue Backend-Tests in `test_utils.py` decken Parent-NFO-Lookup und Profil-Fallback ab.

## Stand am 11.07.2026 (NFO-Agent: Modal-Suche repariert & vorbefüllt)

- **Modal-Suche reparieren & vorbefüllen (Branch `fix/nfo-agent-modal-search`):**
  * **Endpunkte korrigiert:** Die Suche nutzt nun den existierenden Endpunkt `/api/search?type=tv|movie&q=...`. Details werden korrekt über `/api/metadata/fetch?media_type=tv|movie` abgerufen.
  * **Film-Provider-Mapping:** Mappt den Such-Provider `tmdb` bei Filmen automatisch auf `tmdb_movie`, damit die Dropdowns und das Backend die API-Anfragen korrekt zuordnen können.
  * **Profil-Vorbefüllung:** Nach dem Scan wird bei Serien optional ein Abruf über `/api/profile?show_name=...` gestartet. Fehlen Werte (ID, Name, Provider) in der NFO, befüllt das Profil diese Lücken automatisch (NFO hat Vorrang).
  * **Dynamic Episode Fetching:** Wählt der Benutzer ein Episoden-Mapping aus (oder ist eines vorgeladen), werden dessen Episoden-Metadaten (Titel, Plot) on-demand via `/api/metadata/fetch?media_type=episode...` geladen, um Daten-Redundanz zu vermeiden.
  * **UI-Klarstellungen:**
    * ID-Eingabefeld-Label zu „Show / Movie ID (wird autom. gefüllt)“ geändert.
    * Master-Überschreibschutz-Balken präzisiert zu: „Fertige NFOs werden übersprungen. Zum Reparieren leerer/kaputter NFOs ‚überschreiben‘ anhaken.“
  * **Verifikation:** Sämtliche backend-seitigen und frontend-seitigen Tests (`npm run test:frontend`) laufen fehlerfrei durch.

## Stand am 11.07.2026 (NFO-Agent: Dedizierter Metadaten-Job & Modal-Umbau - Ansatz A)


- **NFO Agent: Dedizierter Metadaten-Job & Modal-Umbau (Ansatz A - Revidiert):**
  - **Exklusiver Metadaten-Job:** Der NFO-Agent läuft jetzt über einen eigenen Job-Typ `tool_nfo_agent` mit einer minimalen, einstufigen Pipeline (`metadata`), wodurch Konvertierungen, Dateiverschiebungen oder Löschungen strukturell ausgeschlossen sind.
  - **Sicherheits-Pfad-Gate:** Der NFO-Agent prüft den Zielpfad aktiv über `is_path_allowed`, bevor Metadaten geschrieben werden, und bricht bei unerlaubten Pfaden sofort ab.
  - **Eigenes Modal-Interface:** `#modal-nfo-agent` in `index.html` bietet eine vollständige, gethemte Such- und Review-Maske inklusive Episoden-Mappings, Titel-/Plot-Overrides für Shows/Movies/Episoden und einem integrierten Live-Logstream.
  - **Datenschutz & Härtung:**
    - Show- und Movie-Overrides werden nur übermittelt, wenn der Benutzer sie in der UI wirklich geändert hat, was das ungewollte Überschreiben intakter Serien-/Film-NFOs verhindert.
    - Die Episodennummern und Staffeln werden im Backend zu Integern gecastet, was Formatierungs-Crashes bei unvorhergesehenen Zeichenketten im Mapping-Zweig strukturell ausschließt.
  - **Auto-Close & Scan-Refresh:** Nach erfolgreichem Abschluss schließt sich das Modal nach 1,5 Sekunden selbst und stößt im Hintergrund einen neuen Bibliotheks-Scan (`startHealthScan`) an.
  - **Tests & Verifikation:** 3 neue Tests in `tests/test_utils.py` decken Serien- und Filmverarbeitung sowie den unzulässigen Pfad-Abbruch ab. Die gesamte Testsuite läuft fehlerfrei durch.

## Stand am 11.07.2026 (UI-Integration des NFO-Agenten & NFO-Vollständigkeitsscan)

- **UI-Integration des NFO-Agenten (Branch: `feature/nfo-backfill-review`):**
  - **Review-UI Integration:** Klicks auf „NFO Agent“ (Dashboard oder Health-Befunde) öffnen nun direkt das interaktive Review- und Editier-Interface (Inbox-Workflow) für den jeweiligen NAS-Ordner, anstatt die stumme Terminal-Konsole zu öffnen.
  - **Sichere Überschreib-Politik:** Für jede Videodatei wird der NFO-Zustand (`exists` und `complete`) ermittelt. Im Review-Interface werden bereits vollständige NFOs standardmäßig im Mappings-Dropdown auf **„skip“** gesetzt, um handgepflegte Daten vor ungewolltem Überschreiben zu schützen. Nur unvollständige oder fehlende NFOs werden standardmäßig zur Generierung vorausgewählt.
  - **Option A (Konsistenter Haupt-NFO-Schutz):** Im Backend (`processor.py`) werden `tvshow.nfo` und Film-NFOs nur dann überschrieben, wenn sie unvollständig/beschädigt sind, fehlen oder der Benutzer explizit manuelle Metadaten-Änderungen in der UI vorgenommen hat (was das Vorhandensein von Overrides bewirkt).
  - **Auto-Load & Provider-Fallbacks:** Das `/api/scan-project` parst bei absoluten Pfaden (NAS-Ordnern) die vorhandene `tvshow.nfo` oder Film-NFO, liest Provider und IDs aus (inklusive Fallbacks auf `<tmdbid>` für Filme) und lädt diese Metadaten und die Episoden-Mappings vollautomatisch im Review-UI.
  - **Health-Scan Erweiterung:** Der Health-Scan prüft existierende NFOs auf Vollständigkeit (Severity `critical` bei fehlendem Titel/Plot, Severity `warning` bei fehlendem Produktionsjahr/Ausstrahlungsdatum) und meldet `incomplete_nfo` mit passenden Labels und Zähler-Einhängung im Dashboard.
  - **Unit-Tests:** 4 neue Testmethoden in `tests/test_utils.py` decken die absolute Pfad-Prüfung, die Sicherheits-Validierung, den Vollständigkeitsscan, das Überschreib-Schutzmodell und das Overwrite-Bypass-Verhalten im NFO-Generator ab. Cache-Tests wurden an die neue Vollständigkeitsprüfung angepasst.
  - **Testsuite:** Alle 379 Tests laufen erfolgreich durch.

## Stand am 10.07.2026 (NFO Overwrite Bug behoben)

- **Behebung des NFO-Overwrite-Bugs bei leeren Overrides (Branch: `fix/nfo-overwrite-empty`):**
  - **Backend-Härtung:** In `gui/mw_metadata.py` an allen 16 Stellen (Filme, Serien und Episoden) die Prüfung von `"field" in nfo_overrides` auf `nfo_overrides.get("field")` umgestellt. Dadurch werden leere Overrides ignoriert.
  - **Frontend-Payload-Hygiene:** In `gui/static/app.js` leere Override-Felder vor dem Absenden aus dem Payload entfernt, um unnötige Datenübertragungen zu vermeiden.
  - **Unit-Test:** Neuen Regressionstest `test_tvdb_episode_nfo_empty_overrides` hinzugefügt. Dieser prüft, dass leere Overrides die online abgerufenen Metadaten nicht überschreiben, und verwendet ein temporäres Verzeichnis (via `tempfile.gettempdir` Patch) zur Vermeidung von Cache-Seiteneffekten.
  - **Testsuite:** Die gesamte Testsuite mit 375 Tests läuft erfolgreich durch.

## Stand am 09.07.2026 (Nachkorrektur – TVDB-Suchlimit erhöht)

- **TVDB-Suchlimit erhöht (Branch: `fix/tvdb-search-limit`):**
  - **Anhebung des Limits:** In `gui/mw_metadata.py` (`search_tvdb`) das API-Schnittlimit von `[:8]` auf `[:25]` erhöht. Damit kommen auch tiefer platzierte offizielle Suchtreffer wie "Dragon Ball (1986)" an Position 11 durch und werden nicht vor dem Relevanz-Ranking verworfen.
  - **Spezifischer Relevanz-Test:** Ein neuer Test `test_tvdb_search_relevance` in `tests/test_utils.py` mockt eine TVDB-Suche mit 20 Ergebnissen, bei der der beste Treffer erst auf Platz 11 (hinter 10 Fan-Projekten) liegt. Der Test stellt sicher, dass das Limit die Serie durchlässt und das Relevanz-Ranking (`calculate_match_score`) sie korrekt an Index 0 platziert.
  - **Deduplizierung & API-Sauberkeit:** Der Test mockt die anderen Provider (TMDb, TVmaze) als leer, um eventuelle Nebeneffekte auszuschließen.
  - **Testsuite:** Alle 48 Tests in `test_utils.py` sowie die 21 Endpunkt-Tests laufen erfolgreich durch.

## Stand am 09.07.2026 (Nachkorrektur – NAS-Quarantäne geleert & Cleaner-Fix)

- **NAS-Quarantäne und Trash-Cleaner-Verbesserungen:**
  - **NAS-Quarantäne geleert:** 115 Einträge / 19 GB entfernt. SMB-Verzeichnis-Cache-Fehler behoben; restliche Lock-Dateien per POSIX-`unlink` direkt auf dem NAS gelöscht.
  - **Cleaner-Fix (PR #109, `fbe1507`):** `_empty_trash_core` fasst nun flach/fremd abgelegte Einträge nach `retention_days` an, gesichert durch denselben `_secure_delete_entry`-Guard. 4 neue Tests hinzugefügt.
  - **Doku-Fix (PR #110, `352ed9a`):** NAS-Bereitstellungspfad in CLAUDE.md/AGENTS.md auf `docker compose pull && up -d` korrigiert.

## Stand am 09.07.2026 (Nachkorrektur – Konvertierungsfortschritt sichtbar machen)

- **Queue-UX während H.265-Konvertierungen (Branch: fix/conversion-progress-visibility):**
  - **Sofort sichtbarer Konvertierungsstart:** `process_worker` setzt vor dem eigentlichen FFMPEG-Aufruf nun den Job-Hauptstatus und den Pipeline-Step `convert` auf `Konvertierung gestartet: ...`. Dadurch bleibt die Queue-Karte nicht mehr bei „Verarbeitung gestartet...“ stehen, wenn FFMPEG noch keine Prozentwerte ausgegeben hat.
  - **Fortlaufende Step-Meldungen:** FFMPEG-Progress-Callbacks spiegeln ihre Meldungen zusätzlich in `pipeline.convert.message` und `job.message`, damit die UI den aktuellen Konvertierungszustand ohne Entwicklerkonsole anzeigen kann.
  - **NAS-Transferabschluss korrigiert:** Erfolgreiche NAS-Transfers setzen ihren Pipeline-Step nun explizit auf `done` und `100`, damit die Kachel nach abgeschlossenem Kopieren nicht weiter blau als laufend angezeigt wird.
  - **pCloud-/Cloud-Start sichtbar:** Cloud-Uploads setzen ihren Pipeline-Step bereits vor dem ersten Progress-Callback auf `running` mit Startmeldung. Dadurch sieht der Nutzer nach dem NAS-Transfer sofort, dass Speicherziel 2 begonnen hat.
  - **Frontend-Anzeige:** `renderQueue` rendert Step-spezifische Pipeline-Messages direkt in den Prozesskacheln. Lange Meldungen werden umbrochen und als Tooltip vollständig verfügbar gemacht.
  - **Review-Nacharbeit:** Der Queue-Renderer nutzt nun den vorhandenen Helper `escapeHTML` statt des nicht existierenden `escapeHtml`. Der Convert-Start setzt bei Mehrdatei-Jobs den bestehenden Durchschnittsfortschritt statt eines harten `0%`-Resets.
  - **Regressionstests:** `test_movie_processing_with_convert` prüft den kritischen Zwischenzustand vor dem ersten FFMPEG-Progress. Zusätzlich prüfen `test_movie_nas_transfer_marks_pipeline_step_done` und `test_movie_cloud_transfer_is_visible_before_progress_callback` den NAS-Abschluss und den sichtbaren pCloud-Start. `renderQueue - pipeline step message uses existing HTML escaping helper` sichert den Frontend-Renderpfad für Step-Messages ab. `test_average_progress_preserves_multi_file_convert_progress` prüft den Mehrdatei-Fortschritt. `test_show_nas_transfer_marks_pipeline_step_done` deckt zusätzlich den serien-spezifischen NAS-Branch (Einzeldatei- plus Begleitdatei-Kopie) ab.
  - **Qualitätssicherung:** `python3 -m pytest` (369 passed), `npm run test:frontend` (47 passed), `git diff --check` (sauber) und `./scripts/refresh_graphify.sh` erfolgreich ausgeführt.

## Stand am 09.07.2026 (Phase 2.6b – Konvertierungsqualität / Archivqualität)

- **Qualitätsverbesserung & Archivmodus (Branch: feature/conversion-quality-polish):**
  - **VAAPI QP 18 für Archivqualität:** Die maximale VAAPI-Encodingqualität (`quality=100`) wurde von QP 22 auf QP 18 angehoben, um einen echten visuell verlustfreien Archivierungs-Modus bereitzustellen.
  - **Single Source of Truth:** Extraktion der kompletten Encoder- und Qualitätsmapping-Entscheidungslogik in eine gemeinsame Funktion `resolve_encoder_and_quality(quality, force_software=False) -> dict` in `gui/core/media.py`. Sowohl `build_hevc_ffmpeg_cmd` als auch die API nutzen diese gemeinsame Funktion, wodurch jeglicher Drift zwischen UI und FFMPEG-Befehlsausführung verhindert wird.
  - **Backend API:** Neuer GET-Endpunkt `/api/system/quality-info` liefert die encoder-spezifische Parametrisierung (`{encoder, param_name, param_value}`) für einen Qualitätswert zurück.
  - **Frontend-UX & Dynamischer Nomenklatur-Hinweis:** Vorkommen von "CRF" im UI-Code (auch in den Conversion Intelligence Texten) wurden durch den verständlichen Begriff "Qualität" oder "Qualitätswert" ersetzt. Im Frontend zeigt die Funktion `updateQualityIndicator` nun asynchron und Slider-spezifisch den tatsächlichen Encoder-Parameter an (z. B. `60 (libx265 CRF 26)` bzw. `100 (hevc_vaapi QP 18)`).
  - **Asynchroner Race-Guard & Cache:** Schutz vor Race-Conditions bei schnellen Bewegungen der Slider über `lastQualityRequestIds[valElId]`. Ein clientseitiger Cache (`qualityInfoCache`) schont die API.
  - **Testsuite:** Alle 10 Tests in `test_docker_conversion.py` (inkl. neuem `test_resolve_encoder_and_quality`) und der plattformunabhängig gemockte API-Test in `test_endpoints.py` laufen erfolgreich durch (365/365 Backend-Tests bestanden, 46/46 Frontend-Tests bestanden).
  - **Roadmap-Updates:** Die Tickets #44 (VAAPI QP 18) und #49 (Bibliotheks-Scan ohne Medienserver) in `AFTER_RELEASE_ROADMAP.md` wurden als `erledigt` markiert.

## Stand am 09.07.2026 (Phase 2.6a – Bibliotheksscan-Konfiguration und verständliche Preflight-Hinweise glätten)

- **Scan-Robustheit bei fehlendem Medienserver (Branch: feature/library-scan-config-polish):**
  - **Optionaler Medienserver:** Der Bibliotheksscan bricht bei fehlendem Medienserver nicht mehr ab. Medienserver-spezifische Artwork-Prüfungen (Poster, Fanart, Logo, Banner, Staffelposter) werden übersprungen, während die datei- und ordnerbasierten Strukturchecks weiterhin laufen.
  - **Cache-Härtung:** `calculate_hybrid_state` in `health_cache.py` fängt `validator=None` sauber ab. Bei Serien ohne Validator wird über einen rekursiven `os.walk` eine Erfassung aller Videodateien (`mtime` und `size`, als Listen serialisiert für JSON-Stabilität bei Roundtrips) und NFO-Dateien (`mtime`) durchgeführt.
  - **Backend API:** `/api/nas/health-scan` bricht nicht mehr mit HTTP 400 ab, wenn kein Medienserver konfiguriert ist, sondern startet den Scan regulär.
  - **Warnbanner im Frontend:** Wenn die Medienserver-Prüfung übersprungen wurde, zeigt das Dashboard über den Befunden ein gelbes Info-Warnbanner an mit direktem Navigationslink zu den Einstellungen (`Einstellungen > Speicher & Sync` bzw. `#nav-settings-dashboard`), um den Benutzer anzuleiten.
  - **Symmetrische Scanstart-Sperre:** Das Frontend filtert in `loadHealthCategories` unvollständige Sync-Kategorien (ohne NAS-Pfad `nas_sub`) aus. Gibt es 0 gültige Kategorien, wird ein Empty State mit Link zu den Einstellungen gerendert, der Button „Bibliothek prüfen“ wird deaktiviert und mit einem erklärenden Tooltip versehen. `resetHealthScanButton` prüft ebenfalls das Vorhandensein, damit Polling-Events den gesperrten Button nicht fälschlicherweise wieder aktivieren.
  - **Frontend-Sicherheitscheck:** In `startHealthScan` bricht das Frontend sofort ab, wenn keine Kategorien selektiert oder vorhanden sind, um Fehlstarts zu verhindern.
  - **Testsuite:** Aktualisierung des API-Tests in `test_health_scan_cache.py` und Ergänzung zweier neuer Unittests in `test_artwork_validation.py` für Filme und Serien ohne Validator. Im Serientest wird `os.path.isdir` gemockt, um den echten Pfad zu `_check_season` und deren validatorfreie Ausführung zu verifizieren.
  - **Code-Qualität:** Whitespace-Fehler auf Commit-Ebene vollständig bereinigt.

## Stand am 02.07.2026 (Phase 2.5d – UI/Preview-Fixes für Ordnerstrukturen)

- **UI/Preview-Fixes (Branch: feature/nas-structure-fix):**
  - **Vorschau-Modal im Vordergrund:** Das Vorschau-Modal (`#modal-structure-preview`) hat einen höheren z-index (`1000005`) erhalten, wodurch es sich nun zuverlässig vor dem Batch-Modal öffnet und bedienbar bleibt.
  - **Vorher/Nachher-Baum bei nested_duplicate korrigiert:** Der linke Baum ("Aktuelle Ordnerstruktur") zeigt nun die doppelte Ordnerebene (`Dracula.../Dracula.../...`) an, und der rechte Baum ("Geplanter Zielzustand") visualisiert die flache, bereinigte Struktur direkt unter dem Filmordner. Beide Bäume sind nun konsistent mit dem äußeren Ordner (`outer_name`) als Root präfixiert.
  - **Mehrfach verschachtelte identische Ordner:** Ketten wie `Film/Film/Film/datei.mkv` werden nun bis zum tiefsten Inhaltsordner erkannt. Dadurch entstehen keine falschen Zielkonflikte mehr, wenn der nächste gleichnamige Unterordner nur Teil der redundanten Verschachtelung ist. Nach dem Hochziehen werden leere Rest-Unterordner sicher in die Quarantäne verschoben.
  - **NAS-Pfad-UX-Fix:** Die geführte NAS-Eingabe löscht vorhandene IP-Adressen nicht mehr, wenn ein lokaler Mac-Pfad wie `/Volumes/Kino` gewählt wird. Dadurch bleibt automatisches Verbinden möglich, auch wenn zusätzlich ein lokaler Mount-Pfad gepflegt wird.
  - **Race-Condition im Vorschau-Dialog behoben:** Der aktive Vorschau-Pfad wird nun direkt am Modal gespeichert. Dadurch bleibt der Button „Struktur auflösen“ auch dann funktionsfähig, wenn währenddessen der Health-Status neu gerendert wird. Während der Batch-Prüfung bleiben Vorschauaktionen gesperrt, bis die Prüfung abgeschlossen ist.
  - **Einzelaktion getrennt:** In den Struktur-Befunden öffnet „Vorschau“ weiterhin die Vorher/Nachher-Ansicht. „Auflösen“ startet nun direkt nach einer Sicherheitsbestätigung; diese Bestätigung kann über „zukünftig nicht mehr anzeigen“ lokal deaktiviert werden.
  - **Batch-Abschluss repariert:** Nach erfolgreicher Sammelauflösung wird der Abschlussbutton zu einem echten „Fertig“-Button, der das Batch-Modal zuverlässig schließt.
  - **Filmstruktur-Widget geglättet:** Der separate Vorschau-Button im Widget „Filmstruktur aufräumen“ wurde entfernt, weil die Analyse über den zentralen Bibliotheksscan läuft. Der leere Zustand lautet nun neutral „Keine Auffälligkeiten gefunden.“ statt „Noch keine Vorschau erstellt.“ oder „Alles sauber – nichts zu normalisieren.“.
  - **Cache-Bust für Frontend-Fix:** `app.js` wurde auf `v=80` angehoben, damit Browser und Desktop-Runtime nach den Struktur-Fix-Nacharbeiten nicht versehentlich alte Event-Handler oder alte Vorschau-Logik weiterverwenden.
  - **Qualitätssicherung:** Unit-Tests in `test_nas_structure_fix.py` angepasst, und alle Backend- und Frontend-Tests erfolgreich verifiziert.

---

## Stand am 01.07.2026 (Phase 2.5d – Verschachtelte/doppelte Ordnerstrukturen & Sammelordner auflösen)

- **Ordnerstruktur auflösen (Branch: feature/nas-structure-fix):**
  - **Sicherheits- & Validierungslogik im Backend:** Die API prüft streng und unterscheidet präzise zwischen `nested_duplicate` und `genre_container`. Wenn ein Ordner kein Jahr im Namen hat, keine Videodateien direkt enthält und mindestens einen Unterordner mit Videos besitzt, wird er als `genre_container` eingestuft. Er wird in Serienkategorien blockiert. Vorhandene Dateien/Ordner am Zielort werden als Konflikte markiert.
  - **Plausibilitätsprüfung für Unterordner:** Verhindert das Mitverschieben von nicht-medialen Nebenordnern (wie `Extras/`) durch eine strenge Prüfung: Jeder Unterordner muss entweder ein Video enthalten oder wie ein Filmordner aufgebaut sein (eine Jahreszahl im Namen tragen). Andernfalls wird ein Konflikt ausgegeben.
  - **Umfassendes Items-to-move-Konzept:** Unterstützt sowohl das Flachklopfen einzelner Dateien/Unterordner (für `nested_duplicate`) als auch das Verschieben ganzer Filmordner eine Ebene nach oben (für `genre_container`).
  - **UX- & Begrifflichkeiten-Glättung:** Vermeidung von „sicheren Strukturproblemen“ in der UI. Nutzung von klareren Bezeichnungen:
    - „Alle sicheren Strukturprobleme prüfen“ &rarr; „Ordnerstrukturen vorbereiten“
    - „Sichere auflösen“ &rarr; „Geprüfte Ordnerstrukturen auflösen“
    - Status „Sicher“ &rarr; „Kann automatisch aufgelöst werden“
    - Status „Konflikt“ &rarr; „Manuelle Prüfung nötig“
  - **Vorschau-Modal (`modal-structure-preview`):** Zeigt detaillierte, typspezifische Vorher/Nachher-Ansichten mit angepassten Titeln und neutralem Wording („Filmordner verschieben“ vs. „Datei verschieben“).
  - **Batch-Prüfer & Abarbeitung (`modal-structure-batch`):** Prüft alle Befunde im Hintergrund. Wenn keine Befunde automatisch auflösbar sind, wird eine rote, klare Fehlermeldung gerendert, anstatt stillschweigend nichts zu tun.
  - **Stabile Klickverkabelung für Strukturaktionen:** Die neuen Buttons „Vorschau“, „Auflösen“ und „Ordnerstrukturen vorbereiten“ nutzen nun Event-Delegation auf dem Bibliotheksbereich, damit sie nach Polling/Re-Render weiterhin reagieren. Die Struktur-Modals werden nun korrekt mit `active` geöffnet und mit `hidden` geschlossen; vorher kamen die Preview-Requests zwar im Backend an, aber das Modal blieb unsichtbar. `app.js` wurde auf `v=76` gebumpt, damit der Browser den Fix sicher neu lädt.
  - **Quarantäne statt Löschen:** Leere Sammelordner und verschachtelte Unterordner werden sicher über `trash.send_to_trash(..., force=True)` in Quarantäne verschoben. Falls nach dem Verschieben noch nicht-mediale Dateien im Sammelordner verbleiben (z. B. `.txt` oder `.nfo`), bleibt der Ordner erhalten, und die API liefert eine präzise Warnmeldung an das Frontend zurück.
  - **Hundertprozentige Testabdeckung:** 12 Python-Tests in `tests/test_nas_structure_fix.py`, 45 Frontend-Tests und die komplette Python-Suite verifizieren alle Funktionalitäten, Fehlertypen, Warnungen und Konflikte fehlerfrei.

---

## Stand am 01.07.2026 (Phase 2.5b – Bibliothekspflege: Wartungs-Cockpit & UI-Polish)

- **Wartungs-Cockpit & Premium-Umbenennungs-Flow (Branch: feature/maintenance-cockpit):**
  - **Drei Haupttabs in „Bibliothek pflegen“:** Die Bibliothekspflege wurde in die drei Top-Level-Tabs *Übersicht*, *Aufräumen* und *Werkzeuge* aufgeteilt. Umschalten erfolgt ohne Seitenreload.
  - **Größere Tab-Navigation (UI-Polish):** Größere Schrift (`1.05rem`), erweitertes Padding (`12px 10px`) und 3px dicke aktive Akzent-Unterstreichung. Besserer Abstand zwischen den Tabs (`gap: 32px`).
  - **Zähler-Badges an Untertabs:** Die Subtabs in *Aufräumen* (*Struktur*, *Filme & Serien*, *Duplikate*) haben nun dynamische Zähler-Badges (z. B. `Struktur (45)`), die sich nach jedem Scan befüllen und filterbar sind.
  - **Fachlich präzise Bezeichnungen:** Umbenennung der Kartentitel im Aufräumen-Tab zu *Strukturprobleme*, *Auffälligkeiten in Filme & Serien* und *Doppelte Episoden*.
  - **Scan-Steuerung auf Übersicht zentriert:** Alle Scan-Startbuttons, die Tiefenscan-Checkbox, Kategorienauswahl und Scan-Statusanzeigen wurden komplett aus dem Aufräumen-Tab entfernt und auf dem Übersicht-Tab gebündelt. Der Klick auf „Bibliothek prüfen“ startet den Scan und leitet den Benutzer nach 500ms automatisch auf das Aufräumen-Ergebnis weiter.
  - **Premium-Umbenennungsdialog (`modal-health-rename`):** Dialog für sichere, direkte Einzelaktionen wie *Ordner an Dateiname anpassen*, *Dateiname an Ordner anpassen* und *Freien Namen vergeben*. Emojis wurden durch konsistente inline SVGs (`folder`, `file`, `search`) ersetzt.
  - **Pfadausnutzung bei Videobefunden:** Klick auf „Öffnen“ bei einer Datei löst den Pfad im Backend automatisch auf den parent Ordner auf, um reibungslose Container-Navigation zu gewährleisten.
  - **Zeilenumbrüche in Befundlisten:** Lange Pfade und Dateinamen nutzen nun `overflow-wrap: anywhere; word-break: break-word;`, um unschöne Ellipsen-Abschneidungen zu verhindern, während die Aktionsbuttons rechts stabil platziert bleiben.
  - **Zustandssynchronisierung im Medien-Tab:** Spezifischer Empty State („Keine Auffälligkeiten für einzelne Medien...“) wird gerendert, falls in der Gesamtliste noch ungelöste Strukturfehler vorliegen.

---

## Stand am 01.07.2026 (Phase 2.5a – Health Dashboard Fehlertyp-Gruppierung & Medienpflege-Konnektoren)

- **Umschaltbare Gruppierung im NAS Bibliotheks-Check (Branch: feature/maintenance-cockpit):**
  - **Kategorien & Fehlertyp-Labels:** `HEALTH_TYPE_LABELS` und `HEALTH_RECOMMENDED_ACTIONS` in `gui/static/app.js` hinterlegt, um maschinenlesbare Fehlertypen in sprechende deutsche Beschreibungen und Handlungsempfehlungen zu übersetzen.
  - **Umschaltbare Gruppierungs-Logik:** Im Dashboard kann nun nahtlos zwischen "Nach Schweregrad gruppieren" (Standard) und "Nach Fehlertyp gruppieren" gewechselt werden. Der ausgewählte Modus (`healthGroupMode`) bleibt bei Aktualisierungen des Scans erhalten.
  - **Checkboxen-Logik für Sammel-Aktionen:** Im Fehlertyp-Modus wurden Sammel-Auswahl-Checkboxen ("Select All") pro Gruppe sowie Einzel-Checkboxen mit automatischer Berechnung des Indeterminate-Zustands implementiert.
  - **Empfehlungen & Gruppen-Zähler:** Jede Fehlertyp-Gruppe zeigt nun direkt eine passende Empfehlung an, sowie die summierten Schweregrade (kritisch, Warnung, Hinweis) der enthaltenen Befunde.
  - **Batch-Fixes (Phase 2.5b/c):** Visuelle Buttons für FSK-Zuweisung, Ordner-Flachklopfen, NFO Agent, H.265-Batch-Konvertierung und Ordner-Bereinigung integriert und mit Alerts für die nächste Phase verdrahtet.
  - **Medienpflege-Konnektoren:** Direkte Verknüpfung der Gruppen mit den Medienwerkzeugen (`tool_nfo_agent`, `tool_batch_convert`, `tool_clean`) per `runContextTool` unter Übergabe des ersten ausgewählten Pfades (`presetPath` in `openToolRunnerModal`).

---

## Stand am 01.07.2026 (Phase 2.4a & Phase 2.4b – Startseite & Docker-NAS-Härtung)

- **Startseite / Medienwerkzeug-Übersicht zusammengeführt & nachbearbeitet (Branch: feature/phase2-home-overview):**
  - **Sendezentrale zu Medienwerkzeug:** Die Startseite (`view-empty`) heißt jetzt vollständig „Medienwerkzeug“. Der Hero-Text lautet einladend: „Willkommen in deinem Medienwerkzeug“.
  - **Dashboard-Konsolidierung:** Das bisherige separate Dashboard in der Sidebar wurde entfernt.
  - **Startseite gliedern:** Die Startseite ist nun in 5 logische Bereiche gegliedert:
    1. **Arbeitsbereich & Inbox:** Inbox/Outbox-Größen, Direktlinks zu Pfaden, Smart-Inbox Vorschläge, globaler `BEREINIGEN`-Button.
    2. **Speicher & Importquellen:** NAS-Speicherbelegung (kreisförmige Anzeige) und Import-Quellen-Status (mit optionalem manuellen Import-Trigger).
    3. **Konvertierungs-Verlauf & Statistiken:** Letzte Konvertierungen & Speicherplatzreduktion (Bar Chart) und die empfohlenen H.265-Zielqualitäten der Conversion Intelligence.
    4. **Detailliertes Konvertierungsprotokoll:** Chronologische Liste aller Videokomprimierungen.
    5. **Bibliothekszustand:** Der allgemeine Zustand der Bibliothek (z. B. "Sehr gut" oder "Noch keine Diagnose durchgeführt") sowie die Anzahl der Filme, Serien und Episoden werden übersichtlich dargestellt.
  - **Bibliothek pflegen:** Die Bibliotheksseite (`view-library`) wurde in „Bibliothek pflegen“ umbenannt und enthält nun die 4 Haupt-Wartungskacheln (*NAS Bibliotheks-Check*, *Duplikat-Erkennung*, *Filme normalisieren* und *NAS-Renaming-Tool*) im Standard-Layout. Diese sind fest integriert und nicht mehr ausblendbar.
  - **JS & Event-Handling bereinigt:** Alle ungenutzten Sidebar-Klick-Handler für das Dashboard sowie die Widgets-Ausblend-Logiken wurden im JS sauber entfernt oder zu No-Ops migriert, um Fehlerfreiheit zu garantieren.
  - **Mobile Optimierung:** Flexible Grid-Systeme (`dashboard-grid`) und responsives Layout stellen sicher, dass alle Controls auch auf kleinen Displays und Smartphones überlauf- und fehlerfrei dargestellt werden.
  - **UX- & Test-Nacharbeiten (Merge-Prüfung):**
    - Die Fehlermeldungen im NAS-Verbindungstest wurden präzisiert (Vermeidung von leeren `fehlt:` Klammern, klarer Scroll-Link zu den Sync-Kategorien).
    - Generator-Abbruch im NAS-Verbindungstest implementiert (`next(shows_gen)`), um extrem lange Ladezeiten bei großen Netzlaufwerken zu verhindern.
    - Fehlerbehandlung bei der Duplikat-Erkennungs-Startphase optimiert (direkte Auswertung von `data.error` statt pauschalem „Ein Scan läuft bereits“).
    - Korrekte Singular- und Plural-Unterteilung für Film-Normalisierungs-Vorschläge ("Vorschlag" / "Vorschläge").
    - Umfassende Frontend-Testabdeckungen in `tests/frontend/app_warning.test.js` integriert und DOM-Mocks für querySelector(All) erweitert.

- **Docker-NAS-Verbindungshärtung & Runtime-Awareness (Branch: feature/phase2-docker-nas-fixes, feature/phase2-docker-nas-header-fixes, feature/phase2-docker-nas-read-access & feature/phase2-docker-nas-read-access-details):**
  - **Docker-NAS-Härtung:** Im Docker-Betrieb reicht das bloße Vorhandensein des gemounteten Einhängepfades nicht mehr aus, um direkt "Verbunden" zu melden. Es werden nun wie im Desktop-Betrieb auch die Sync-Kategorien und Lesezugriffe auf die Unterordner geprüft und andernfalls der Warnstatus `connected_but_no_library_paths` zurückgegeben.
  - **SMB-Freigabe-Pflicht gelockert:** Im NAS-Verbindungstest wird die Angabe einer SMB-Freigabe für Docker-Setups oder rein lokal gemountete Pfade nicht mehr als zwingend erachtet (`share_required: false`), so dass der Verbindungstest ohne rot zu werden grün anzeigt.
  - **Settings-Bereich & Tooltips angepasst:** Platzhalter und Label-Beschreibungen wurden dynamisch an die Docker-Laufzeit angepasst (z. B. "Container-Pfad im Docker-Setup (z.B. /media)" statt macOS-spezifischem Text).
  - **Web-Folder-Picker Fallback:** Der Folder-Browse-Button für die NAS-Tools wurde im Docker-Modus mit dem HTML5-Web-Folder-Picker (`window.openFolderPicker`) als Fallback ausgestattet, um unklare Ausfälle im Container-Betrieb zu verhindern.
  - **Koppelung beim App-Start:** Das Laden der Capabilities (`loadCapabilities()`) steuert nun die gesamte Initialisierungskette der App, so dass die Settings und Storage-Targets niemals vorliegenden Capabilities-Daten rendern.
  - **Follow-up-Fixes & Trennung von Existenz und Lesbarkeit:**
    - Globalen NAS-Header-Badge-Warnstatus korrigiert (behandelt nun `connected_but_no_library_paths` als *Unvollständig* mit gelber Farbe, um eine einheitliche Anzeige zur Startseiten-Kachel zu gewährleisten).
    - Erreichbarkeits-Meldung für Container-Setups in `"Container-Pfad erreichbar"` umbenannt.
    - Container-Pfad-Priorisierung implementiert: Ein existierender und lesbarer Pfad im Container gilt nun immer als primärer Anker für die Erreichbarkeit, unabhängig davon, ob alte SMB-IP-Werte in der Konfiguration vorhanden sind.
    - Geführtes NAS-Eingabefeld im Docker-Modus von der SMB-Vorbelegung befreit (zeigt nun standardmäßig den Container-Pfad an).
    - Lesbarkeitsprüfung getrennt: Im Verbindungstest (`/api/nas/test`) wird nun getrennt `local_path_exists` (Pfad-Existenz) und `local_path_readable` (Leseberechtigungen) ermittelt und im JSON-Response zurückgeliefert. Das Frontend visualisiert beide Stati getrennt und liefert gezielte Handlungsempfehlungen bei fehlenden Rechten (Docker-Volume-Berechtigungen vs. Mac-Rechte) statt falschem „Pfad existiert nicht“-Feedback.
    - Regressionstests für den Fall, dass der Pfad zwar existiert, aber nicht lesbar ist, in der Testsuite verankert.

---

## Stand am 30.06.2026 (Phase 2.2e – Hauptflächen Emoji/UI-Polish)

- **Emoji-Polish der primären Ansichten, YouTube-Module, FAQ und Einstellungen (Branch: feature/phase2-main-surface-emoji-polish):**
  - **Login- & Einstellungsbereich:** Emojis bei Aktionen wie `🔒` (Passwort ändern), `🔓` (Abmelden), `💾` (Einstellungen speichern) und `🔓` (Anmelden) durch professionelle inline Lucide-SVGs (`lock`, `log-out`, `save`, `log-in`) ersetzt.
  - **YouTube-Abonnements & Details:**
    - Emojis in den Transferziel-Badges (`📁 NAS`, `☁️ pCloud`, `💻 Lokal`) sowie im Modus (`⚙️`), der Aktualisierung (`🔄`), Ausschlusskriterien (`🚫`), dem deutschen Sprachfilter (`🇩🇪`) und dem letzten Check (`⏱️`) durch passende inline Lucide-SVGs (`server`, `cloud`, `monitor`, `settings`, `refresh-cw`, `ban`, `clock`) bzw. neutralen Text ersetzt.
    - Die Buttons `Abo hinzufügen` (`➕`), `Jetzt alle prüfen` (`🔄`) und `Ignorieren` (`⌛`) auf SVGs umgerüstet.
  - **Smart-Inbox-Vorschläge:** Emojis in Medien-Typen-Badges (`🎬 Film`, `📺 Serie`, `🌿 Doku`, `🌸 Anime`) durch inline Lucide-SVGs (`film`, `tv`, `leaf`, `sparkles`) ersetzt.
  - **Ordnerauswahl, Statusmeldungen & Logs:**
    - Bereinigung verbleibender Emojis in der Normalisierungsvorschau (Ersetzen von `📂` und `📄` durch reinen Text) und im Dubletten-Vergleich (`💾 Auf NAS vorhanden` durch `server`-SVG ersetzt).
    - Entfernung von Emojis aus System-Erfolgsprotokollen in der Entwicklerkonsole (z. B. bei der Bereinigung, dem Import und dem Ordner-Merge).
  - **Software-Updates & Abhängigkeiten:** Update-Prüfbutton (`🔄 Auf Aktualisierung prüfen`) und Ladeindikatoren mit einheitlichen Lucide-SVGs (`refresh-cw`, `loader-2`) ausgestattet.

---

## Stand am 30.06.2026 (Phase 2.2c)

- **Inbox-Projekt-Cleanup & Sidebar-Entschlackung (Branch: feature/phase2-inbox-project-cleanup):**
  - **Startseite entschlackt:** Entfernung der kleinteiligen `Bereinigen`-Buttons neben Inbox und Outbox. Es verbleibt ein einziger, globaler `BEREINIGEN`-Button, der standardmäßig beides scannt.
  - **Quarantäne-Shortcut für Projekte:** Hinzufügen einer direkten Quarantäne-Aktion (`Quarantäne`-Button mit Papierkorb-SVG) an jedem erkannten Projekt in der Smart-Inbox-Vorschlagsliste der Startseite.
  - **Sichere Quarantäne:** Klick auf den Quarantäne-Button löst nach Bestätigung den Aufruf des bestehenden Endpunkts `/api/delete-project` aus, wodurch das Projektverzeichnis sicher in die Quarantäne verschoben wird.
  - **Sidebar-Entschlackung:** Die redundante Sidebar-Sektion `Projektordner` (`section-project-folders`) wurde komplett ausgeblendet, um Doppelungen zu vermeiden und Platz zu schaffen.
  - **Nullguards:** Robustheits-Guards im JavaScript sichern ab, dass keine Fehler auftreten, wenn die Sidebar-Elemente nicht gerendert oder ausgeblendet sind.

---

## Stand am 30.06.2026 (Phase 2.2b)

- **Phase 2.2b – Sicherer Output-Cleanup:**
  - Status: Erfolgreich implementiert und in `main` gemergt.
  - Anpassungen:
    - **Größenanzeige im Arbeitsbereich:** Hinzufügen von Echtzeit-Größenanzeigen (`inbox-size-display` und `outbox-size-display`) in der Startseiten-Kachel.
    - **Robuste Belegungserkennung:** Übergabe der exakten Bytes (`inbox_bytes`, `outbox_bytes`) über die Status-API, um auch KB-große Dateien zuverlässig zu erfassen und farblich als "nicht leer" zu markieren.
    - **Fokus im Modal:** Optische Hervorhebung der Output-Option (Medien Output) im Bereinigungs-Auswahl-Modal (Phase 1) mittels Akzentrahmen und eines `Empfohlen`-Badges zur Lenkung der Aufmerksamkeit.
    - **Strukturierte Vorschau:** Die Dateiliste im Bereinigungs-Modal gruppiert die Dateien nun strukturiert nach ihren übergeordneten Projektordnern, was die Auswertung stark vereinfacht.
    - **Dynamische Quarantäne-Semantik:** Kennzeichnung jeder Datei mit einem optischen `Quarantäne`-Badge (rot). Bei Abwahl ändert sich das Badge interaktiv zu `Behalten` (grün), um das Sicherheitsmodell visuell transparent zu machen.
    - **Sicherer Quarantäne-Flow:** Der Flow verschiebt Dateien ausschließlich in Quarantäne (`send_to_trash`), ohne endgültige Löschungen oder Emojis in der Haupt-UI einzuführen.

---

## Älterer Projektverlauf (v1.3.0 und davor)

- **Phase 2.2a – Informationsarchitektur Startseite, Output & Bibliotheks-Wartung:**
  - Die Startseiten-Kachel `card-smart-inbox` wurde in **„Arbeitsbereich & Inbox“** umbenannt und ist nun standardmäßig permanent sichtbar.
  - Integration von Inbox (Input) und Outbox (Output) Pfaden oben in der Kachel mit Direktaktionen (`Input öffnen` und `Output öffnen`), die über `window.openFolder` geladen werden.
  - Dynamische Anpassung der Button-Texte (`Input ansehen` / `Output ansehen`) im Docker-Modus, da `window.openFolder` dort die Web-Ordneransicht anzeigt.
  - Der Startseiten-Button wurde in **`BEREINIGEN`** umbenannt und mit dem Danger-Stil (`btn-danger`) als visuelle Risikoaktion ausgewiesen.
  - Bei 0 Projekten in der Inbox wird ein informativer Platzhalter-Hinweis angezeigt, anstatt die Karte auszublenden.
  - Die `Bibliotheks-Wartung` wurde mit einer neuen Sektion **„Medienpflege-Werkzeuge“** ausgestattet, in die die Kacheln für *NFO Agent*, *H.265 Batch-Konvertierung*, *Ordner bereinigen* und *Speicherziel-Syncing* gespiegelt wurden.
  - Präzisierung der Kachel-Untertitel für *Ordner bereinigen* zu **„Junk-Dateien & leere Ordner“** (sowohl in der Bibliotheks-Wartung als auch im Werkzeuge-Dashboard).
  - Die Original-Einstiege im *Werkzeuge*-Tab bleiben stabil und funktionsfähig erhalten.

- **Phase 2.1 Navigation & Konsole:**
  - Der Sidebar-Eintrag "Warteschlange" wurde gelöscht. Der Einstieg erfolgt nun ausschließlich über die Topbar.
  - Sidebar-Labels: "Online-Medien" wurde in "Video-Downloader" und "Bibliothek" in "Bibliotheks-Wartung" umbenannt. UI-Ansichten blieben unverändert.
  - Konsolen-Steuerung (Dev-Mode): Die Konsole wird nur noch angezeigt und ist nur noch ansteuerbar, wenn die Umgebungsvariable `MW_DEV_MODE=true` (bzw. 1, yes, on) aktiv ist UND `show_console=true` in den Einstellungen gesetzt ist.
  - Console-Checkbox: Die Checkbox "Entwickler-Konsole dauerhaft einblenden" wird in den Einstellungen bei inaktivem Entwicklermodus ausgeblendet.
  - Sicherheit & Handler: Alle Toggle-/Klick- und Weiterleitungspfade wurden abgesichert, so dass die Konsole im Nicht-Entwicklermodus niemals eingeblendet wird.

- **Frontend Trust Reskin Phase 1:**
  - Default-Theme (`body.theme-deep-space` & `:root`) auf mattes Zink/Graphit-Farbschema umgestellt.
  - Eckenradien verringert, Hover-Glows/Cone-Effekte deaktiviert.
  - Emojis aus der Navigations-Sidebar durch inline-SVGs im Lucide-Stil ersetzt.
  - Emojis und Texte von Primär- und Risikoaktionen bereinigt.
  - Emojis von Warnbannern und Card-Headern durch Lucide-SVGs ersetzt.
  - Warteschlangen-Rendering komplett emoji-frei überarbeitet: nutzt nun Lucide-Stil SVGs.

- **Ältere Bugfixes & Features:**
  - Behebung von TVDB-Episoden-NFO-Problemen und fuzzy matching.
  - Implementierung von pro-Job-Logging.
  - Härtung der pCloud-FUSE-Integration und Normalisierung von Episodentiteln.
  - Implementierung des unique session cookie names.
  - Härtung des asynchronen Queue-Waitings.
