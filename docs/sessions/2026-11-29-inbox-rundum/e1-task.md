# Aufgabe Etappe E1 — Lade-Transparenz, 2-Phasen-Analyse & `(mtime, size)`-Codec-Cache

Setze **Etappe E1** aus `docs/sessions/2026-11-29-inbox-rundum/briefing.md` (Freigabe Alex: `"ja Freigabe; läuzft npch ein anderer Gate A 2 Lauf, gerne danach#"`) vollständig, sauber und strikt innerhalb der `Erlaubte Dateien` von **E1** um (`E1-AK1` bis `E1-AK4`, `ADR-01`).

## Kernpunkte für die Umsetzung (E1)

1. **Backend `GET /api/inbox/analyze` & Codec-Cache (`gui/api/project_api.py`, `gui/api/system_api.py`, `gui/workers/processor.py`, `API.md`):**
   - `get_inbox_suggestions(...)` behält zwingend seinen `list[dict]`-Rückgabetyp (Abwärtskompatibilität für direkte Python-Aufrufer wie `tests/test_roadmap_94_live_search.py`!) und behandelt `_inbox_cache_time == 0` oder `not isinstance(_inbox_cache, list)` defensiv als Cache-Miss.
   - `api_inbox_analyze()` liefert über einen Envelope-Helper `{"suggestions": [...], "updated_at": <int_or_float_unix_ts>, "codecs_complete": <bool>}` und antwortet bei unbehandelten Ausnahmen mit **HTTP `500`** und `{"error": "...", "suggestions": []}` (plus Logging) statt HTTP `200`.
   - Query-Parameter `phase=structure` vs. `phase=full` (Default `full`) sowie `force=1`/`true`:
     - `phase=structure`: Liest Dateisystem (`os.listdir` / `os.walk(..., followlinks=False)` / `os.stat`), ignoriert Symlinks (`os.path.islink`) und temporäre Konvertierungsdateien auf `*_neu.mkv` (case-insensitiv), zählt Videos einheitlich mit `GROUP_VIDEO_EXTENSIONS` (10 Endungen aus `gui.core.helpers`), prüft NFO/Doku/Profile, übernimmt bereits im persistenten Codec-Cache vorhandene Ergebnisse mit `codec_checked: true` (`has_inefficient_codec` + Reason `"Codec ineffizient (H.265 empfohlen)"`), setzt für noch ungeprüfte Einträge `codec_checked: false` (`codecs_complete: false`) und startet **keinen** `ffprobe`-Subprozess. Sind alle Projekte bereits im Codec-Cache abgedeckt, liefert schon `phase=structure` `codecs_complete: true`.
     - `phase=full`: Berechnet fehlende Video-Codecs über `media.get_video_codec` (`ThreadPoolExecutor(max_workers=4)`), schreibt den persistenten Codec-Cache atomar (`.tmp` + `os.replace`) nach `os.path.join(gui.core.persistence.get_data_dir_path(), "inbox_codec_cache.json")` keyed nach `(relpath, st_mtime_ns, st_size)` (**niemals** über das zur Importzeit gebundene `utils.DATA_DIR`!), entfernt beim Speichern verwaiste `relpath`-Einträge nicht mehr existierender Dateien und liefert `codec_checked: true` / `codecs_complete: true`.
     - `force=1` (`true`): Umgeht sowohl den In-Memory-Cache als auch vorhandene Disk-Cache-Einträge (`phase=structure&force=1` liefert `codec_checked: false` / `codecs_complete: false`; `phase=full&force=1` misst Codecs per `ffprobe` frisch und überschreibt `inbox_codec_cache.json`).
   - **Concurrency & `invalidate_inbox_cache()`:** Single-Flight-Lock für `phase=full` (parallele Kaltstart-Requests starten `ffprobe` je Datei höchstens einmal) + monotoner `_inbox_generation`-Zähler (wird `invalidate_inbox_cache()` während eines laufenden Scans gerufen, verwirft der ältere Lauf sein Ergebnis, statt den Cache mit veralteten Daten zu überschreiben; Sicherheits-Fallback-TTL 60 s bleibt erhalten).
   - `invalidate_inbox_cache()` einhängen an:
     - `gui/workers/processor.py`: im `finally` von `job_queue_worker()` nach Job-Abschluss sowie am Ende von `execute_streamfab_import()`,
     - `gui/api/project_api.py`: nach `/api/delete-project`, `/api/clean-project`, `/api/paths/clean` (`/paths-clean`), `/api/merge-projects`, `/api/split-project-file`,
     - `gui/api/system_api.py`: nach Profil-Speichern/-Löschen (`_post_profile_logic`, `handle_api_profile`, `api_profiles`) sowie bei Änderung von `inbox_dir` in `POST /api/settings` (dort zusätzlich den Codec-Cache leeren).
   - `API.md` (Abschnitt `GET /api/inbox/analyze`) passend aktualisieren.

2. **Frontend Lade-, Fehler- & Frische-Transparenz (`gui/static/index.html`, `gui/static/style.css`, `gui/static/js/welcome.js`, `gui/static/app.js`, `gui/static/js/film_wizard.js`):**
   - `welcome.js`: `fetchSmartInboxSuggestions(options = {})` abwärtskompatibel um optionale `{ phase, force, signal }` erweitern (ohne Argumente unverändert `fetch("/api/inbox/analyze")`, `null` bei `!res.ok`, wirft bei Netzwerkfehler, damit `tests/frontend/welcome.test.js` grün bleibt; optional `throwOnHttpError`-Flag oder Statusprüfung für den Fehlerzustand in `app.js`).
   - `index.html` & `style.css`: Initiale Skeleton-Zeilen (`.smart-inbox-skeleton`, `aria-busy="true"`, ausschließlich bestehende CSS-Variablen) in `#smart-inbox-list`; im Header von `#card-smart-inbox` rechts `#smart-inbox-freshness` und `#btn-inbox-refresh` (`Neu scannen`). Bestehende Strukturen (`#smart-inbox-sort-bar`, `#smart-inbox-bulk-actions`, Leertext mit Teilstring `Keine verarbeitbaren`) nicht brechen!
   - `app.js`:
     - In `updateHomepageData()` startet der Smart-Inbox-Abruf **parallel** zu `fetchStats()` und `fetchYoutubeSubscriptions()` (kein serielles Warten mehr).
     - Ruft zuerst `phase=structure` ab, rendert sofort (`aria-busy="false"`, bei `codec_checked === false` dezentes `.smart-inbox-analysis-chip` `Medienanalyse läuft…`) und zieht `phase=full` mit Sequenz-Guard (`smartInboxFetchSeq`) **nur dann** nach, wenn `codecs_complete === false` ist (sodass im gecachten 6-s-Polling nur 1 schneller Request ohne Skeleton-Flackern läuft).
     - Bei `#btn-inbox-refresh` (`Neu scannen`): zeigt `#smart-inbox-freshness` `Wird aktualisiert…`, ruft mit `force=1` ab (`phase=structure&force=1` → `phase=full&force=1`).
     - `#smart-inbox-freshness` formatiert ehrlich das Server-Feld `updated_at` (niemals geschätzt).
     - Bei Server-/Netzwerkfehler: sichtbarer Fehlerblock `.smart-inbox-error` (`role="alert"`) mit `#btn-inbox-retry` (`Erneut versuchen`) + `console.error`.
   - Synchroner `?v=`-Cache-Buster-Bump in `gui/static/index.html` (`app.js?v=128`, `style.css?v=72`), `gui/static/app.js` (alle `./js/...?v=128`) **und** `gui/static/js/film_wizard.js` (alle 3 Imports `?v=128`).

3. **Tests (`tests/test_inbox_analyze_cache.py`, `tests/frontend/welcome.test.js`, `tests/frontend/inbox_loading_state.test.js`):**
   - Kompakte, aussagekräftige Tests für `E1-AK1` bis `E1-AK4`; alle Test-Artefakte strikt in temporären Verzeichnissen (`tempfile` / `MW_DATA_DIR`).
   - Keine Dateien außerhalb von E1 `Erlaubte Dateien` verändern; keine Änderungen aus E2 oder E3 vorziehen!
