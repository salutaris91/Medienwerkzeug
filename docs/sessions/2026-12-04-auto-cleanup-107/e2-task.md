# Aufgabe Etappe E2 — Persistentes Sync-Ledger für Cloud/Inbox-Originale & proaktiver Startseiten-Vorschlag (`ROADMAP #107`)

Setze **Etappe E2** aus `docs/sessions/2026-12-04-auto-cleanup-107/briefing.md` (Freigabe Alex am `2026-12-04`: `"passt gerne umsetzenm"`) aufbauend auf der bereits umgesetzten Etappe E1 vollständig, präzise und strikt innerhalb der `Erlaubte Dateien` von **E2** um (`E2-AK1` bis `E2-AK6`, `ADR 4`, `ADR 5`).

**Erlaubte Dateien in E2 (keine anderen Dateien anfassen!):**
`gui/core/cleanup.py`, `gui/core/persistence.py`, `gui/workers/processor.py`, `gui/api/project_api.py`, `gui/api/system_api.py`, `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/style.css`, `tests/test_cleanup_suggest_ledger_e2.py`, `tests/frontend/inbox_loading_state.test.js`, `tests/frontend/cleanup_suggest_banner_e2.test.js`, `API.md`, `ROADMAP.md`

---

## Verbindliche Umsetzungsschritte (E2)

### 1. Persistenz-Helfer & kollisionsfreies Video-Pfad-Ledger `data/sync_ledger.json` (`gui/core/persistence.py`, `gui/core/cleanup.py`, `gui/workers/processor.py`) (`E2-AK1` bis `E2-AK3`, `ADR 4`)
- Ergänze in `gui/core/persistence.py` `sync_ledger_lock = threading.Lock()` und `get_sync_ledger_file_path()` (`<data_dir>/sync_ledger.json`).
- Implementiere in `gui/core/cleanup.py`:
  1. `record_outbox_target_sync(outbox_subtree_path, target_id, settings=None)`:
     - Prüft, dass `target` in `storage_targets` existiert und `target.get("enabled", True) is not False` gilt (`copy_to_cloud_target` liefert bei deaktiviertem Ziel `True` ohne Upload!), sowie dass `realpath(outbox_subtree_path)` innerhalb von `realpath(outbox_dir)` liegt.
     - Trägt für alle regulären Hauptvideos (`GROUP_VIDEO_EXTENSIONS`, `st_size > 0`) unterhalb von `outbox_subtree_path` unter ihrem relativen POSIX-Pfad ab `outbox_dir` additiv `targets[target_id] = now` und `size_bytes` ein (ändert sich `size_bytes`, wird `targets` auf `{target_id: now}` zurückgesetzt; FIFO-Deckelung auf `3.000` Einträge).
     - Entferne beim Aufräumen in `POST /api/paths/clean` verwaiste `outbox_transfers`- und `inbox_originals`-Ledger-Einträge der verschobenen Dateien.
  2. `record_retained_inbox_original(...)`:
     - Beachte das reale In-Place-Umbenennungsverhalten in `processor.py` (`Z. 1395, 1845` für TV; `Z. 2768` für Film) und `media.py:449`: Nicht-`.mkv`-Quellen (`.mp4`, `.avi`, `.ts`, `.mov`, `.m4v`, `.wmv`, `.webm`, `.m2ts`) bleiben bei `convert=True, delete_original=False` unter ihrem umbenannten `target_filepath` in `inbox_root` (auch als lose Wurzeldatei `is_single_file == True`!) erhalten.
     - Zeichne am Ende von `process_worker` (vor `_finalize_job`), wenn `not transfer_errors`, mindestens 1 Ziel aktiv war und alle aktiven Ziele `pipeline[t_id]["status"] == "done"` haben, den in `inbox_root` verbleibenden relativen Pfad samt `(source_size_bytes, source_mtime_ns)`, `outbox_rel_video_path`, `cat_sub`, `media_type` und `targets_completed` auf (FIFO-Deckelung `1.000`).
  3. Binde `record_outbox_target_sync` in `gui/workers/processor.py` fehlertolerant (`try/except Exception`) ausschließlich an den echten `success == True`-Stellen ein (`_handle_transfer_task` für NAS & Cloud, `tool_manual_sync` unter `outbox_dir` falls nicht sofort per `delete_original` gelöscht, `tool_pcloud_sync` unter `outbox_dir` bei `not delete_original`).
  4. Erweitere die Sync-Auswertung in `gui/core/cleanup.py`:
     - Outbox-Einheit bei aktivem Cloud-Ziel (`F2`): `status = "synced"` (`preselected = True`) genau dann, wenn Live-NAS grün ist **UND** jedes Hauptvideo der Einheit für jedes aktivierte Cloud-Ziel im Ledger mit passender `size_bytes` bestätigt ist.
     - Inbox-Einheit (`E2-AK3`): `status = "synced_inbox_original"` (`preselected = True`, Gruppe `"synced_original"`), wenn nicht `locked`, alle Nicht-Sample-Hauptvideos des Ordners/der Root-Datei im Ledger mit exakter `(source_size_bytes, source_mtime_ns)` stehen, alle aktuell aktivierten `storage_targets` in `targets_completed` enthalten sind **und** das jeweilige NAS-Zielvideo live auf dem NAS mit `st_size > 0` existiert! Auch `require_synced: true` in `POST /api/paths/clean` akzeptiert nun `synced_inbox_original`.

### 2. `GET /api/cleanup/suggest` & zentrale Invalidierung (`gui/core/cleanup.py`, `gui/api/project_api.py`, `gui/api/system_api.py`) (`E2-AK4`, `ADR 5`)
- Implementiere `GET /api/cleanup/suggest` (`?force=1` optional) mit 15-Minuten-RAM-Snapshot (`_SUGGEST_TTL_S = 900.0` s), Single-Flight-Lock und `_cleanup_suggest_generation`.
- Filtere den gecachten Snapshot bei jedem Lesezugriff live im RAM gegen `get_claimed_cleanup_scopes()`, sodass frisch eingereihte/laufende Jobs sofort herausfallen!
- Rufe `invalidate_cleanup_suggest_cache()` direkt in `invalidate_inbox_cache()` (`gui/api/project_api.py`), in `process_worker` (`finally:`) sowie nach erfolgreichem `POST /api/settings` (`gui/api/system_api.py`) auf.

### 3. Ruhiges Startseiten-Banner `#cleanup-suggestion-banner` & Testverträge (`gui/static/index.html`, `gui/static/app.js`, `gui/static/style.css`, `gui/static/js/film_wizard.js`) (`E2-AK5`, `E2-AK6`, `ADR 5`)
- Füge `<div id="cleanup-suggestion-banner" class="cleanup-suggestion-banner" style="display: none;"></div>` in `#card-smart-inbox` zwischen `#folder-size-warning` und `#smart-inbox-group-banner` ein (**niemals** Klasse `card` verwenden -> `homepage_library_e2.test.js:546`!).
- Implementiere `refreshCleanupSuggestion({ force = false, clearSnooze = false })` in `gui/static/app.js`:
  - Beim App-Start in `loadSettings().then(...)` **zwingend hinter `loadHomeLibrarySummary();`** (`homepage_library_e2.test.js:560`!),
  - im `justFinishedQueue`-Zweig (`renderQueue`) **direkt als Promise in `refreshTasks` ohne `setTimeout`** (`remove_jokes_and_quotes.test.js:113`!),
  - bei Klick auf `#btn-inbox-refresh` (`force: true, clearSnooze: true`) — passe `tests/frontend/inbox_loading_state.test.js` an der Refresh-Klick-Assertion sauber an — sowie nach erfolgreichem `executePathsClean` (`force: true`),
  - niemals im 6-s-`loadStatus()`-Polling!
- Rendere `#cleanup-suggestion-banner` per DOM-API (`createElement`/`textContent`), sichtbar ab `suggest === true && project_count >= 1` sofern nicht per `Für heute ausblenden` (`localStorage`-Key `"mw-cleanup-suggest-snooze-until"` für `24 h`) stummgeschaltet; `Prüfen & aufräumen` öffnet direkt `#paths-clean-dialog`.
- Erhöhe das Cache-Busting synchron auf **`?v=140`** in `index.html`, allen 12 `app.js`-Imports und allen 3 `film_wizard.js`-Imports (`utilities.css?v=1` unverändert!).
- Dokumentiere `GET /api/cleanup/suggest` in `API.md` und markiere `## 107.` in `ROADMAP.md` mit Umsetzungszusammenfassung als `- [x] **Status:** erledigt`.
- Schreibe `tests/test_cleanup_suggest_ledger_e2.py` (**reines `unittest.TestCase` ohne `import pytest`!**) und `tests/frontend/cleanup_suggest_banner_e2.test.js` (`node:test`, mit `Number(v) >= 140`-Check).
