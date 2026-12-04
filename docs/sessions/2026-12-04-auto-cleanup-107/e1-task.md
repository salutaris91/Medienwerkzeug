# Aufgabe Etappe E1 — Sicherheitshärtung, Live-NAS-Sync-Abgleich & projektbezogener Aufräum-Dialog (`ROADMAP #107`)

Setze **Etappe E1** aus `docs/sessions/2026-12-04-auto-cleanup-107/briefing.md` (Freigabe Alex am `2026-12-04`: `"passt gerne umsetzenm"`) vollständig, präzise und strikt innerhalb der `Erlaubte Dateien` von **E1** um (`E1-AK1` bis `E1-AK8`, `ADR 1`, `ADR 2`, `ADR 3`).

**Erlaubte Dateien in E1 (keine anderen Dateien anfassen!):**
`gui/core/cleanup.py`, `gui/core/jobs.py`, `gui/core/trash.py`, `gui/api/project_api.py`, `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/style.css`, `tests/test_cleanup_projects_e1.py`, `tests/test_trash.py`, `tests/frontend/cleanup_dialog_e1.test.js`, `API.md`, `ROADMAP.md`

---

## Verbindliche Umsetzungsschritte (E1)

### 1. Symlink- & Confinement-Härtung in `gui/core/trash.py` (`E1-AK1`, `ADR 1`)
- In `send_to_trash(filepath: str, force: bool = False)` (`gui/core/trash.py:53–96`):
  1. Zeile 54 von `if not os.path.exists(filepath): return True` ändern auf:
     `if not os.path.exists(filepath) and not os.path.islink(filepath): return True`
     *(Wichtig: Keinesfalls `os.path.lexists` verwenden, da bestehende Unit-Tests in `tests/test_trash.py` nur `os.path.exists` auf virtuellen Pfaden patchen!)*
  2. Direkt nach dem bestehenden Boundary-Check (`außerhalb der erlaubten Lösch-Zonen`, Z. 84–95, damit `test_symlink_resolution` in `tests/test_trash.py:134` unverändert grün bleibt) prüfen:
     `if os.path.islink(filepath): raise TrashError(f"Symlink-Quarantäne wird aus Sicherheitsgründen blockiert (Ziel wird nicht verschoben): {filepath}")`.

### 2. Lock-freie Queue-Schnappschüsse & bidirektionale Job-Sperren in `gui/core/jobs.py` (`E1-AK2`, `ADR 1`)
- Ergänze in `gui/core/jobs.py` `get_claimed_cleanup_scopes(inbox_dir: str, outbox_dir: str, settings: dict | None = None) -> dict`:
  - **Strikte Lock-Hygiene:** Unter `job_queue.mutex -> active_jobs_lock` darf **kein** `load_settings()`, `os.path.realpath()` oder Disk-I/O ausgeführt werden! Sammle unter den Queue-Locks nur leichtgewichtige Kopien `(job_id, status, job_type, params_copy, manifest_copy)` aller Jobs mit `status in ACTIVE_JOB_STATUSES` (`queued`, `running`, `pausing`, `paused`, `cancelling`) aus `active_jobs` und `job_queue.queue`.
  - Berechne außerhalb der Locks:
    - `inbox_lock_all` (`bool`) und `inbox_top_names_lower` (`set[str]`): relative `project_name`, `files[]`, absolute `project_name`-Pfade unter `realpath(inbox_dir)` (inkl. aller `tool_*`-Jobs) sowie `__inbox_recursive__` / `realpath(project_name) == realpath(inbox_dir)`.
    - `outbox_lock_all` (`bool`), `outbox_rel_prefixes_lower` (`set[str]`, POSIX-normalisiert relativ zu `realpath(outbox_dir)`) und `claimed_series_norm_names` (`set[str]`):
      1. Aus `manifest`: alle `dest_movie_dir_outbox`- und `dest_dir_outbox`-Pfade relativ zu `outbox_real` — bei Serien (`<cat_sub>/<Show>/<Staffel>/<Folge>`) zusätzlich den Serien-Wurzelpfad `<cat_sub>/<Show>`.
      2. Aus absoluten `project_name`-Pfaden innerhalb von `outbox_real` (alle `tool_*`-Jobs wie `tool_manual_sync`, `tool_pcloud_sync`, `tool_nfo_agent`, `tool_pull_files`, `tool_clean`, `tool_batch_convert`): das relative Präfix (bzw. `outbox_lock_all = True` bei Wurzelgleichheit).
      3. Vor Manifest-Schreibung für aktive `movie`-Jobs (`movie_name`): bereinigte Filmordnernamen (inkl. optionalem `(YYYY)` aus `nfo_overrides.movie.year`) über Film-/Doku-Kategorien.
      4. Vor Manifest-Schreibung für aktive `tv`-Jobs (`show_name` / `nas_show_folder`): sowohl `<cat_sub>/<clean_show_name>` als auch `normalize_series_name(nas_show_folder or show_name)` (`gui/core/helpers.py:215`) in `claimed_series_norm_names`, sodass bestehende Outbox-Serienordner wie `Dark (2017)` auch bei `show_name="Dark"` gesperrt sind!

### 3. Neues Modul `gui/core/cleanup.py` & gehärtete Endpunkte in `gui/api/project_api.py` (`E1-AK1` bis `E1-AK5`, `ADR 1` & `ADR 2`)
- Baue `gui/core/cleanup.py` mit sauberer Projekt-Gruppierung, NAS-Live-Prüfung und Ausführungs-Validierung:
  - **Konfigurations-gekeyter NAS-Health-Check:** `_check_nas_health(settings, nas_health_fn=None)` mit 3-s-TTL-Cache pro `(runtime, nas_root, enabled, tuple_of_nas_subs)` und `clear_cleanup_caches()` für deterministische Tests. Nur `status == "connected"` ergibt `nas_state = "connected"`.
  - **Kategorie- & Ziel-Auflösung:** Longest-Prefix-Match gegen `sync_categories[].nas_sub.strip("/")` (plus Fallback `Filme`, `Serien`, `Dokus`, `Doku-Serien`, `Anime`); Zielpfad pro aktiviertem NAS-Target über `resolve_target_destination(target, "/" + cat_sub, media_type)` (`gui/core/transfers.py:1017`); Serien-Erkennung über `get_category_media_type(cat) == "series"` (`gui/core/helpers.py:722`) bzw. `tvshow.nfo` / `is_season_folder_name()` (`gui/core/helpers.py:148`).
  - **Live-NAS-Prüfung & Datei-Klassifikation:**
    - Ignoriere OS-Metadateien (`.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*`, `@eaDir`, `.@__thumb`, `.medienwerkzeug-trash`) bei der Gegenexistenz-Pflicht auf dem NAS.
    - Echte Teildateien (`.mwtmp`, `.part`, `.tmp`, `_neu.mkv`, `^\.(?!_).+\.[A-Za-z0-9]{6}$`) oder `0`-Byte-Videos im Outbox- oder NAS-Ordner sowie `error`-Jobs in `active_jobs` -> `status = "incomplete"`, `preselected = False`.
    - Hauptvideos (`GROUP_VIDEO_EXTENSIONS`): reguläre Datei am NAS-Ziel, `outbox_size > 0`, `nas_size == outbox_size` und `abs(nas_mtime - outbox_mtime) <= 2.0`.
    - Reguläre Begleitdateien: Existenz am NAS-Ziel mit `nas_size > 0` (`show_metadata` auf Serienebene gegen `_get_series_meta_files` / Serien-Artworks prüfen und gemäß **F5** nur vorauswählen, wenn alle vorhandenen Staffeln der Serie `"synced"` sind und die Serie nicht `locked` ist).
    - **Cloud-Weiche in E1 (F2):** Ist mindestens ein Cloud-Ziel (`type != "nas" and id != "nas"`) in `storage_targets` aktiviert, erhält ein auf dem NAS bestätigtes Outbox-Projekt in E1 ehrlich `status = "nas_only_cloud_unverified"` (`preselected = False`).
  - **Inbox-Gruppierung in E1 (F4):** `in_progress` (`locked: true`), `junk` (`preselected: true` für lose `.txt`/`.url`/`.sfv`/`.db`/`.ds_store` oder Ordner ohne Nicht-Sample-Hauptvideos, ohne Symlinks und ohne Temps) und `unprocessed` (`preselected: false` für Projekte mit Hauptvideo; `.nfo` neben unverarbeitetem Hauptvideo wird niemals isoliert über `Nur Junk` angehakt!).
- In `gui/api/project_api.py`:
  - `GET|POST /api/paths/preview_clean` (und `/api/paths-preview-clean`): Default `scan_inbox = True, scan_output = True`, wenn keines der Flags übergeben wurde; liefert das exakte JSON-Schema aus `ADR 2.4` **inklusive** `inbox_files` und `output_files` für volle Abwärtskompatibilität (`tests/test_utils.py:2645`)!
  - `POST /api/paths/clean` (und `/api/paths-clean`):
    - Phase A: Lexikalische Prüfung + komponentenweise `os.path.islink == False`-Prüfung + `realpath`/`commonpath` + `is_path_allowed` -> sonst HTTP `400`; Job-Claim-Check -> sonst HTTP `409`; bei `require_synced: true` Server-Revalidierung, dass jede angeforderte Datei `synced` oder `junk` ist -> sonst HTTP `409` (Default `require_synced = False` für Legacy-Aufrufer).
    - Phase B: Schleifen-TOCTOU-Re-Check vor jedem Move (`409` mit bisherigen `deleted_files`), Aufruf `trash.send_to_trash(path_f, force=False)` über die in `gui.api.project_api` gebundenen Symbole (`load_settings`, `os.path.exists`, `is_path_allowed`, `trash.send_to_trash`), bei Fehler HTTP `500` mit `{"error": f"Quarantäne-Fehler bei inbox/{f}: {e}", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}` (`tests/test_trash.py:209`!).
    - Phase C: `cleanup_empty_dirs` mit `followlinks=False`, Symlink-/Lock-Ausschluss und Bereinigung ansonsten leerer Unterordner, die nur noch reguläre Nicht-Symlink-Dateien aus `_IGNORABLE_OS_FILES` (`.ds_store`, `thumbs.db`, `desktop.ini`, `._*`) enthalten.

### 4. Natives `<dialog id="paths-clean-dialog">` & 5-Theme-Styling (`gui/static/index.html`, `gui/static/app.js`, `gui/static/style.css`, `gui/static/js/film_wizard.js`) (`E1-AK6` bis `E1-AK8`, `ADR 3`)
- Ersetze `#paths-clean-modal-overlay` in `index.html` durch `<dialog id="paths-clean-dialog" class="mw-clean-dialog" aria-labelledby="paths-clean-title">` (ohne den alten Phase-1-Vorschaltschritt; alle bestehenden Startseiten-Selektoren in `#card-smart-inbox` bleiben unangetastet!).
- Löse in `gui/static/app.js:6377–6398` **alle** alten ungeschützten `getElementById("btn-paths-clean-...").addEventListener`-Aufrufe restlos ab (`?.addEventListener`), kapsle `showModal()`/`close()` defensiv für `dialog.open` und `node:test`-Mock-DOMs, rendere den `<details>`/`<summary>`-Projektbaum per DOM-API (`createElement`/`textContent`, keine Headings in `<summary>`, Chevron links), baue die F4-Zweistufen-Inline-Bestätigung (`require_synced: true` vs. `false` nach expliziter Warnbestätigung, null `window.alert`/`window.confirm`) ein.
- Ergänze in `gui/static/style.css` die Dialog-, `<details>`- und `.btn-warning`-Regeln ausschließlich auf CSS-Token-Basis (mit expliziter `body.theme-superfood-light .btn-warning`-Regel für Kontrast ≥ 4,5:1 und **niemals** `in oklch`!).
- Erhöhe das Cache-Busting synchron auf **`?v=139`** in `index.html` (`app.js?v=139`, `style.css?v=139`; `utilities.css?v=1` unverändert!), allen 12 `./js/...`-Imports in `app.js` und allen 3 `./...`-Imports in `film_wizard.js`.
- Aktualisiere `API.md` (und ergänze in `ROADMAP.md` unter `#107` kurz den E1-Fortschrittsvermerk, falls sinnvoll).
- Schreibe `tests/test_cleanup_projects_e1.py` (**reines `unittest.TestCase` ohne `import pytest`! Kein globales `MW_RUNTIME=docker`, sondern lokal `patch.dict` + `_get_mount_point`-Mock sowie `clear_cleanup_caches()` in `setUp`/`tearDown`!**) und `tests/frontend/cleanup_dialog_e1.test.js` (`node:test`, mit zukunftssicherem `Number(v) >= 139`-Check).
