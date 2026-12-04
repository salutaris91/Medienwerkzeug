# Post-Gate Code-Review: `feat/auto-cleanup-107` (`fbab2b4..6b3fccd`)

- **Reviewer:** Interner Plan- & Security-Reviewer (`40b4a1fe-4a8b-41af-8f3d-efdf81122c92`)
- **Datum:** 2026-12-04
- **Geprüfter Stand:** `fbab2b4..6b3fccd` (`feat/auto-cleanup-107`)

---

### Post-Gate Code-Review: `feat/auto-cleanup-107` (`fbab2b4..6b3fccd`)

Unabhängige, rein lesende Gesamtprüfung des Feature-Branches `feat/auto-cleanup-107` im Worktree `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107` (35 geänderte Dateien in 6 Commits: `4096092`, `11457fd`, `67db344`, `79711bc`, `3eeba21`, `6b3fccd`) gegen das freigegebene Briefing (`docs/sessions/2026-12-04-auto-cleanup-107/briefing.md`), die Hausregeln und `STAND.md`.

Es wurden **keine relevanten Fehler, Sicherheitslücken oder Spezifikationsabweichungen** gefunden.

---

### 1. Briefing-Erfüllung (`E1-AK1`–`E1-AK8`, `E2-AK1`–`E2-AK6`, `ADR 1`–`ADR 5`)

- **`E1-AK1` & `ADR 1.1` / `1.3` (Symlink-, Confinement- & `force=False`-Härtung):**
  - `gui/core/trash.py:54` prüft `if not os.path.exists(filepath) and not os.path.islink(filepath): return True` (hält alle `os.path.exists`-Mocks in `tests/test_trash.py` grün und fängt defekte/Offline-NAS-Symlinks ab); unmittelbar nach dem Zonen-Check (`trash.py:84–95`) blockiert `trash.py:97–98` jeden Symlink per `os.path.islink(filepath)` mit `TrashError`, bevor `send2trash` oder `shutil.move(real_path, ...)` ausgeführt wird.
  - `validate_clean_rel_path` (`gui/core/cleanup.py:1171–1195`) weist Nicht-Strings, Nullbytes, absolute Pfade, Windows-Laufwerkspräfixe, `.`/`..`/`.medienwerkzeug-trash`-Segmente, Datei- und Zwischenverzeichnis-Symlinks (segmentweise ab `base_real` via `os.path.islink`), Root-Selbstreferenzen (`cand_real != base_real`) sowie Ausbrüche aus `commonpath([cand_real, base_real]) == base_real` und `is_path_allowed` nebenwirkungsfrei in Phase A mit HTTP `400` ab (`cleanup.py:1256–1263`).
  - Alle Quarantäne-Aufrufe in Phase B (`cleanup.py:1298`) und Phase C (`cleanup.py:1243`) nutzen strikt `force=False`. `cleanup_empty_dirs_safe` (`cleanup.py:1198–1247`) traversiert mit `os.walk(..., topdown=False, followlinks=False)` und räumt Unterordner mit reinen regulären Nicht-Symlink-OS-Metadateien (`not os.path.islink` + `os.path.isfile` + `is_ignorable_os_file` für `.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*`) sauber ab.
- **`E1-AK2` & `ADR 1.2` / `1.3` (Lock-freie Queue-Schnappschüsse, Job-Sperren, TOCTOU & `require_synced`):**
  - `_snapshot_jobs_for_claims` (`gui/core/jobs.py:1058–1090`) hält die Lock-Reihenfolge `job_queue.mutex -> active_jobs_lock` strikt ein und führt unter den Locks keinerlei Disk-I/O, `realpath()` oder `load_settings()` aus.
  - `_compute_cleanup_scopes_from_snapshots` (`jobs.py:1093–1227`) berechnet außerhalb der Locks Inbox-Sperren (`project_name`, `files[]`, absolute Pfade unter `inbox_dir`, `__inbox_recursive__`) sowie Outbox-Sperren (`manifest`-Ziele inkl. übergeordnetem Serienordner, absolute `tool_*`-Pfade unter `outbox_dir`, geplante Filmordner inkl. `(YYYY)` aus `nfo_overrides.movie.year` sowie Serienordner inkl. `normalize_series_name()`-Abgleich).
  - `execute_paths_clean_request` (`cleanup.py:1266–1296, 1310–1339`) prüft Job-Claims vorab (Phase A -> `409`), bei `require_synced=True` gegen einen frischen `bypass_nas_cache=True`-Preview-Lauf (`cleanup.py:1274–1280` -> `409`), erneut vor **jeder** Datei in Phase B (`cleanup.py:1290–1295` inkl. erneutem `validate_clean_rel_path` gegen Mid-Loop-Parent-Symlink-Swaps!) und in Phase C gegen neu hinzugekommene Claims (`cleanup.py:1234–1240`).
- **`E1-AK3` & `ADR 2.1`–`2.3` (Live-NAS-Verifikation, Mount-Gate & Cloud-Vorbehalt F2):**
  - `_check_nas_health` (`cleanup.py:412–443`) nutzt einen konfigurationsgebundenen 3-s-TTL-Cache `(runtime, nas_root, nas_enabled, cat_subs)` und schaltet nur bei `status == "connected"` frei.
  - `_build_category_entries` (`cleanup.py:446–466`) und `_resolve_nas_path` (`cleanup.py:527–535`) lösen mehrteilige Kategorien per Longest-Prefix-Match und Zielpfade je aktivem NAS-Target via `resolve_target_destination` auf.
  - `_verify_outbox_unit` (`cleanup.py:630–702`) und `_inspect_nas_dir` (`cleanup.py:547–585`) prüfen Fail-Closed auf Teildateien (`.mwtmp`, `.part`, `.tmp`, `_neu.mkv`, rsync-Temps `^\.(?!_).+\.[A-Za-z0-9]{6}$` ohne Fehlalarm auf `._*`/`.DS_Store`), 0-Byte-Videos (auch in verschachtelten NAS-Unterordnern), exakte Videogröße, `abs(nas_mtime - outbox_mtime) <= 2.0`, Begleitdateien mit `nas_size > 0` sowie fehlerhafte Jobs (`get_failed_cleanup_scopes`).
- **`E1-AK4` & `E1-AK5` (Projekt-Gruppierung, F5 `show_metadata` & API-Verträge):**
  - `handle_api_paths_preview_clean` (`gui/api/project_api.py:780–800`) scannt ohne explizite Parameter standardmäßig Inbox und Outbox (`True, True`), erhält `inbox_files`/`output_files` und liefert das vollständige Projekt-Schema (`cleanup.py:967–987`).
  - Serien (`get_category_media_type(cat) == "series"`, `tvshow.nfo` oder `is_season_folder_name`) gruppieren Staffeln und `show_metadata` separat; `show_metadata` wird gemäß F5 (`cleanup.py:830–834`) erst vorausgewählt, wenn alle vorhandenen Staffeln `"synced"` und ungesperrt sind (inkl. Schutz vor leeren/Symlink-Staffeln in `cleanup.py:806–815`).
  - Bei Quarantäne-Fehlern liefert `cleanup.py:1302` exakt HTTP `500` mit `"Quarantäne-Fehler bei {prefix}/{raw_f}: {exc}"` samt `deleted_files`/`deleted_dirs`.
- **`E1-AK6` & `E1-AK7` & `ADR 3` (Natives `<dialog>`, `<details>`-Baum, F4-Zweistufen-Schutz & 5-Theme-Tokens):**
  - `<dialog id="paths-clean-dialog">` (`gui/static/index.html:2164–2222`) ersetzt `#paths-clean-modal-overlay`; sämtliche ungeschützten Alt-Listener in `gui/static/app.js` sind entfernt und durch `?.addEventListener`-Bindings (`app.js:6663–6690`) ersetzt; `openPathsCleanModal`/`closePathsCleanModal` (`app.js:5182–5209`) kapseln `dialog.open` und Mock-DOMs ohne `showModal`/`close` defensiv.
  - Vollständige DOM-Erzeugung über `createElement`/`textContent` (`_mkCleanEl`, `app.js:5148–5153`), Chevron links in `<summary>`, keine Heading-Tags in `<summary>`, keine `alert()`/`confirm()`-Aufrufe, sauberer F4-Zweistufen-Bestätigungsfluss (`app.js:5275–5295, 5503–5527`) inkl. F5-Rückhalt (`requiresConfirm` auf nicht vorausgewählten `show_metadata`, `app.js:5391`).
  - `.btn-warning` nutzt in `gui/static/style.css:29–32, 184–187, 5037–5040` CSS-Tokens (`--warning-strong: #b45309`, `--text-on-warning: #ffffff`, Kontrast `5,02:1` ≥ `4,5:1` inkl. expliziter `body.theme-superfood-light`-Regel) und verzichtet vollständig auf `in oklch`.
- **`E2-AK1`–`E2-AK3` & `ADR 4` (`data/sync_ledger.json`, Cloud-Beweis & In-Place-Inbox-Originale):**
  - `gui/core/persistence.py:14, 136–137` stellt `sync_ledger_lock` und `get_sync_ledger_file_path()` bereit; `record_outbox_target_sync` (`cleanup.py:134–205`, FIFO `3.000`) prüft `_is_target_enabled` (`enabled != False`) sowie `outbox_dir`-Confinement und setzt bei Größenänderung ältere Target-Bestätigungen zurück.
  - `gui/workers/processor.py` schreibt ausschließlich in echten Erfolgspfaden (`_handle_transfer_task` Z. `191–256, 357–376`, `tool_manual_sync` Z. `3907–3909`, `tool_pcloud_sync` Z. `3937–3938`) sowie für aufbewahrte, in-place umbenannte Nicht-`.mkv`-Inbox-Originale (Unterordner + lose Wurzeldateien, inkl. TV-/Movie-Step-Retry `#95`, `processor.py:88–137, 2326–2340, 2514–2524, 2876–2885, 3352–3360, 3382–3392`).
  - `_is_inbox_video_verified` (`cleanup.py:328–381`) verlangt unveränderte `(source_size_bytes, source_mtime_ns)`, Abdeckung aller aktuell aktiven Targets in `targets_completed`, `nas_state == "connected"` und Live-Existenz des NAS-Zielvideos (`st_size > 0`, kein Symlink), sowie Abwesenheit weiterer unregistrierter Hauptvideos im selben Ordner (`cleanup.py:907–918`). `execute_paths_clean_request` bereinigt verschobene Pfade im `finally:`-Block aus dem Ledger (`cleanup.py:1304–1308`).
- **`E2-AK4`–`E2-AK6` & `ADR 5` (`GET /api/cleanup/suggest` & `#cleanup-suggestion-banner`):**
  - `get_cleanup_suggestion` (`cleanup.py:1083–1150`) implementiert 15-Minuten-TTL, Generation-gesichertes Single-Flight-Coalescing (inkl. Nachladen frischer Settings nach Invalidierung während laufendem Scan) und Live-RAM-Filterung gegen `get_claimed_cleanup_scopes()` (`_filter_suggest_snapshot_live`, `cleanup.py:990–1080`). Zentrale Invalidierung greift in `invalidate_inbox_cache()` (`project_api.py:1501–1505`), `POST /api/settings` (`gui/api/system_api.py:130–134`) und `process_worker` (`processor.py:1071–1075`).
  - `#cleanup-suggestion-banner` (`index.html:431`, ohne `.card`) liegt exakt zwischen `#folder-size-warning` und `#smart-inbox-group-banner`; `refreshCleanupSuggestion` läuft nach `loadHomeLibrarySummary()` (`app.js:575–577`), im `justFinishedQueue`-Zweig ohne `setTimeout` (`app.js:10018–10020`), bei `#btn-inbox-refresh` mit `{ force: true, clearSnooze: true }` (`app.js:11116–11120`) und nach `executePathsClean` (`app.js:5534–5536`), niemals im 6-s-`loadStatus`-Polling.

---

### 2. Sicherheit, Confinement & Hausregeln

- **Confinement & Symlinks:** Intakte wie defekte Symlinks werden sowohl in `validate_clean_rel_path` (`cleanup.py:1183–1186`) als auch in `trash.send_to_trash` (`trash.py:54, 97–98`) und `cleanup_empty_dirs_safe` (`cleanup.py:1220, 1228`) abgewiesen; NAS-Ziele bleiben selbst bei simulierten Mid-Loop-Parent-Symlink-Swaps in Phase B/C unberührt (`tests/test_cleanup_projects_e1.py:474–520`).
- **Auth & XSS & Secrets:** `/api/cleanup/suggest` hängt am `project_api`-Blueprint hinter `auth_before_request` (`gui/main.py:46, 52`); das Frontend baut Dialog- und Banner-DOM ausschließlich via `createElement`/`textContent` ohne `innerHTML`-Konkatenation; keine Secrets, keine Test-Backdoors im Produktivcode (`nas_health_fn` ist sauberer Dependency-Injection-Parameter analog Standard-Unittesting), `/data/` ist in `.gitignore:9` ignoriert, und sämtliche Tests arbeiten ausschließlich in `tempfile.TemporaryDirectory()` / `tmp_path` ohne `import pytest` in den neuen `unittest`-Dateien.

---

### 3. Cache-Busting, Doku, Graphify & Huckepack-Prüfung

- **Synchrones Cache-Busting `?v=140`:** `gui/static/index.html:9` (`style.css?v=140`), `gui/static/index.html:2225` (`app.js?v=140`), alle 12 relativen `./js/`-Imports in `gui/static/app.js:1–12` und alle 3 relativen Imports in `gui/static/js/film_wizard.js:1–6` stehen synchron auf `?v=140`; `utilities.css?v=1` ist unverändert.
- **Dokumentation & Wissensgraph:** `API.md:172–200` und `ROADMAP.md:1402, 2647–2669` (`#45`-Querverweis + `#107` auf `[x] erledigt`) sind präzise nachgeführt. `docs/graphify-community-labels.labels:54–59` (`static_app_renderpathscleantree`, `gui_core_cleanup_py`) wurde gegen `graphify-out/graph.json` geprüft (`44` Labels valide, `0` fehlende Anker, `0` Community-Konflikte).
- **Byte-genaue Huckepack-Prüfung (`VERLAUF.md` `#106` & `ROADMAP.md`):**
  - Der in Commit `4096092` oben in `VERLAUF.md:5–7` eingefügte Block für `ROADMAP #106` hat `2.884` Bytes und stimmt **byte-identisch (`True`)** mit `Huckepack-Anhang 1` in `/Users/alex/Documents/Medienwerkzeug/STAND.md:18–20` überein.
  - Auch `Huckepack-Anhang 2` aus `STAND.md` (Commit `11457fd` inkl. `#45`-Querverweiszeile in `ROADMAP.md:1402`) wurde byte-genau übernommen und in `3eeba21` auf `[x] erledigt` aktualisiert.

---

### 4. Eigenständige Prüfbelege, Restrisiken & nicht ausgeführte Prüfungen

- **Ausgeführte Prüfungen (alle grün, Worktree anschließend sauber auf `## feat/auto-cleanup-107`):**
  - Frontend: `npm run test:frontend` -> `363` Tests grün (`0` Fehler).
  - Backend (im Read-Only-Container `:ro` mit Python `3.12`/`3.13`): `python3 -m unittest tests/test_cleanup_projects_e1.py tests/test_cleanup_suggest_ledger_e2.py tests/test_utils.py tests/test_inbox_analyze_cache.py tests/test_inbox_split_project.py tests/test_roadmap_95_queue_control.py tests/test_movie_processing_fixes.py` -> Exit `0` (inkl. aller `23` neuen E1/E2-Tests), `python3 -m unittest tests/test_auth.py` -> `18` Tests grün, `tests/test_trash.py` -> alle `12` Tests grün.
  - Hygiene: `git diff --check main..HEAD` -> `0` Whitespace-Fehler; Graphify-Anker-Prüfung gegen `graphify-out/graph.json` -> `0` Fehler.
- **Verbleibende Restrisiken (nicht-blockierend / dokumentierte Systemgrenzen):**
  - *In-Place-Rename loser Inbox-Wurzeldateien unter manuellem F4-Override:* Benennt ein aktiver Job eine lose Datei direkt in `inbox_dir` vor der Konvertierung um (`loose_raw.mp4 -> Titel (Jahr).mp4`, `processor.py:2905`), sperrt `get_claimed_cleanup_scopes` gemäß `ADR 1.2` den ursprünglichen `project_name`; im Normalpfad bleibt die umbenannte Datei über `status = "unprocessed"`, `preselected = false` und `require_synced: true` (`HTTP 409`) geschützt, nur ein bewusstes Überschreiben der F4-Zweistufen-Warnung (`require_synced: false`) während laufender Konvertierung einer losen Wurzeldatei wird nicht zusätzlich per `409` abgefangen.
  - *Leere Kategorie-Unterordner in `outbox_dir`:* Werden alle Projekte einer Outbox-Kategorie (z. B. `Outbox/Filme`) bereinigt, räumt `cleanup_empty_dirs_safe` auch den leeren Unterordner `Filme` in die Quarantäne; `processor.py` legt ihn beim nächsten Job automatisch per `os.makedirs(..., exist_ok=True)` neu an.
  - *Externe Cloud-Drift & Live-NAS-Handtest:* Manuelles Löschen direkt in `pCloud` außerhalb der App bleibt dem lokalen `sync_ledger.json` naturgemäß unbekannt (Live-NAS-Prüfung läuft immer mit); ein manueller Handtest gegen das echte NAS nach Deployment wird empfohlen.
- **Nicht ausgeführte Prüfungen:** Direkter `pytest`-Lauf auf dem macOS-Host entfiel, da `/usr/bin/python3` lokal Python `3.9` ist (`main` setzt bereits Python `3.12+` voraus); die Backend-Suiten wurden deshalb vollständig in isolierten Read-Only-Containern (`Python 3.12`/`3.13`) verifiziert.

VERDICT: APPROVE
Einwände: Keine (0 offene Einwände).
