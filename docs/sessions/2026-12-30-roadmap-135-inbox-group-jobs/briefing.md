---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-30
approval_quote: "sehr gut, danbke, gerne Go"
source: roadmap#135
alex_option_choice: "ROADMAP #135 (Ansatz A): Entleerte Sample-Restordner von Gruppen-Jobs live beim Lesen ausblenden, hochgezogene Arbeitsdateien über retry_state.tv_renamed autoritativ tracken/sperren, aktive/eingereihte Gruppen-Jobs als eindeutige Gruppe (job:<id>) zusammenhalten und appliedInboxGroups selektiv in sessionStorage spiegeln"
alex_option_date: 2026-12-30
---

# Technisches Briefing: `ROADMAP #135` — Inbox-Gruppierung bei laufenden & eingereihten Serien-Gruppenaufträgen stabilisieren (Ansatz A, `?v=175`)

- **Datum:** 2026-12-30
- **Ausgangslage (Live-Befund `v174` auf `nas-ts`):**
  1. Startet ein Serien-Gruppenauftrag (`params["files"]`, `len >= 2`), zieht `gui/workers/processor.py` in Schritt 0 (`explicit_renames`, Zeilen 1941–1957; bzw. Fallback Zeile 2441) alle Hauptvideos sofort per `os.rename` aus ihren Unterordnern (`SCRBS1080.S02E01..08/...`) direkt nach `inbox_root` hoch (`Scrubs 2026 - S02E01 - ...mkv`), während `_finalize_job` die Quellordner erst am Auftragsende in Quarantäne verschiebt.
  2. Während der Laufzeit enthalten die Quellordner nur noch ihre ~50-MB-Sample-Datei (`non_sample_group_videos == []`). `/api/inbox/analyze` lieferte diese entleerten Sample-Restordner bisher weiter ohne `single_video_relpath` aus, sodass sie aus der Gruppe fielen und einzeln mit `~50 MB` + `Läuft` neben der Gruppe standen.
  3. Gleichzeitig kannte `/api/queue` nur die alten `params["files"]`-Pfade, nicht die nach `inbox_root` hochgezogenen `retry_state["tv_renamed"]`-Arbeitsdateien. Dadurch erschienen die hochgezogenen Arbeitsdateien als scheinbar ungesperrte neue Serie (`⚡ Alle verarbeiten` klickbar!) und lösten oben erneut das Banner *„Als Serie gruppieren“* aus.
  4. `appliedInboxGroups` lag nur flüchtig im RAM und wurde nicht aus aktiven/eingereihten Gruppen-Jobs (`j.files.length >= 2`) rekonstruiert: Nach `F5` (oder Start per Checkbox-Sammelauswahl) zerfielen selbst eingereihte Gruppen-Jobs (`Shogun`, Status `queued` / `Eingereiht`) wieder in einzelne `Eingereiht`-Zeilen.

## 1. Verbindlicher Datei-Scope

- **Geänderte Backend-Produktionsdateien (4):**
  1. `gui/workers/processor.py` (`try ... finally:`-Absicherung für `retry_state["tv_renamed"]` + `invalidate_inbox_cache()` nach `os.rename` in Schritt 0 und im Fallback-Rename bei `files_param is not None`)
  2. `gui/core/jobs.py` (`retry_state` in `_snapshot_jobs_for_claims`, Erfassung von `renamed_files` für `files`-Jobs in `_collect_claimed_inbox_top_folders_locked` & `_compute_cleanup_scopes_from_snapshots`, neuer lesender Snapshot-Helfer `get_group_job_emptied_source_folders_lower()`)
  3. `gui/api/queue_api.py` (optionales Feld `renamed_files` in `GET /api/queue` für Jobs mit `files`-Liste)
  4. `gui/api/project_api.py` (Live-Read-Filter in `get_inbox_suggestions()` außerhalb von `_inbox_state_lock` für entleerte Sample-Only-Quellordner von Gruppen-Jobs; `_scan_inbox_suggestions()` und `AK5` für unbeanspruchte Sample-Only-Ordner bleiben unangetastet!)
- **Geänderte Frontend-Produktionsdatei (1):**
  5. `gui/static/app.js` (`renamed_files`-Tracking in `renderQueue` & `executeSeriesWorkflow`, Job-gestützte Seriengruppen `group_key: "job:" + j.id` mit Vorab-Abtrennung vor `detectInboxGroups`, Null-Safety für `m._se === null`, gezielter Re-Render/Refresh bei Änderungen aktiver Mehrdatei-Gruppen-Jobs, selektive `sessionStorage`-Persistenz für `appliedInboxGroups`, synchrones `?v=175`)
- **Reiner Cache-Buster-Sync `?v=174` → `?v=175` (8 Produktionsdateien, KEINE funktionale Änderung!):**
  6. `gui/static/index.html` *(ausschließlich `style.css?v=175` & `app.js?v=175`; `utilities.css?v=1` unverändert!)*
  7. `gui/static/js/film_wizard.js` *(ausschließlich `?v=174` → `?v=175`)*
  8. `gui/static/js/nfo_editor.js` *(**STRIKT ausschließlich** `?v=174` → `?v=175` in Zeilen 8–9; `0` Zeilenänderung, `1070 <= 1073`, 7-Dateien-Budget `<= 7105` zwingend wahren!)*
  9. `gui/static/js/nfo_ui.js` *(ausschließlich `?v=174` → `?v=175`)*
  10. `gui/static/js/series_wizard.js` *(ausschließlich `?v=174` → `?v=175`)*
  11. `gui/static/js/tags_batch_ui.js` *(ausschließlich `?v=174` → `?v=175`)*
  12. `gui/static/js/tags_manage_ui.js` *(ausschließlich `?v=174` → `?v=175`)*
  13. `gui/static/js/tags_modal_ui.js` *(ausschließlich `?v=174` → `?v=175`)*
- **Dokumentation (2):**
  14. `API.md` (`GET /api/inbox/analyze` Live-Ausblendung entleerter Sample-Quellordner + `GET /api/queue` Feld `renamed_files`)
  15. `ROADMAP.md` (neuer Eintrag `135` in Übersichtstabelle + Abschnitt `## 135.` als `[x] erledigt`)
- **Neue Tests (2 — KEINE bestehenden Alt-Testdateien ändern!):**
  16. `tests/test_roadmap_135_inbox_group_jobs.py` (`unittest.TestCase`)
  17. `tests/frontend/roadmap_135_inbox_group_jobs.test.js` (`node:test`)

---

## 2. Backend-Spezifikation im Detail

### 2.1 Schritt-0- & Fallback-Rename atomar protokollieren + Cache invalidieren (`gui/workers/processor.py`)
- **Schritt 0 (`explicit_renames`, Zeilen 1941–1958):**
  - Die Schleife `for r in filtered_renames:` wird in ein `try ... finally:` gefasst:
    ```python
    try:
        for r in filtered_renames:
            ...
    finally:
        if _step0_renamed:
            if task_id:
                commit_job_retry_state(task_id, retry_state={"tv_renamed": dict(_step0_renamed)})
            if files_param is not None:
                try:
                    from gui.api.project_api import invalidate_inbox_cache
                    invalidate_inbox_cache()
                except Exception as inv_err:
                    log_message(f"⚠️ Inbox-Cache konnte nach Schritt-0-Rename nicht invalidiert werden: {inv_err}")
    ```
  - Damit gehen bereits vollzogene `os.rename`-Schritte selbst dann nicht verloren, wenn eine spätere Datei in derselben Schleife einen Fehler wirft.
- **Fallback-Pfad ohne `explicit_renames` (Zeilen 2441–2448):**
  - Direkt nach `os.rename(filepath, target_filepath)` und `commit_job_retry_state(...)` wird für `files_param is not None` ebenfalls `invalidate_inbox_cache()` (in `try/except`) aufgerufen.

### 2.2 Autoritatives `renamed_files`- & Quellordner-Tracking (`gui/core/jobs.py` & `gui/api/queue_api.py`)
- **Reiner Helfer `extract_group_job_renamed_root_files(params, retry_state) -> list[str]` in `gui/core/jobs.py`:**
  - Arbeitet **ausschließlich** für Gruppen-Jobs mit Arbeitsverzeichnis `inbox_root`, d. h. nur wenn `isinstance(params, dict)` und `isinstance(params.get("files"), (list, tuple, set))` und `len(params["files"]) >= 1`!
    *(Begründung: Bei normalen Ordner-TV-Jobs mit `files is None` benennt `tv_renamed` Dateien innerhalb von `<inbox_root>/<project_name>/` um — diese dürfen niemals auf Top-Level von `inbox_root` gemeldet werden!)*
  - Liest ausschließlich `tv_renamed = retry_state.get("tv_renamed")` (wenn `isinstance(retry_state, dict)` und `isinstance(tv_renamed, dict)`). **Kein** spekulatives Lesen von `explicit_renames` vor dem tatsächlichen `os.rename`!
  - Sammelt in stabiler Reihenfolge (case-insensitiv dedupliziert) alle Werte `new_val` aus `tv_renamed.values()` (bzw. Paare `old_key, new_val`), bei denen `isinstance(new_val, str)` und `new_val.strip()`, kein `/` oder `\` im bereinigten Namen vorkommt und `new_val.strip() not in (".", "..")`.
  - **Konvertierungs-Endungswechsel berücksichtigen:** Ist `bool(params.get("convert"))` wahr und `os.path.splitext(clean_new)[1].lower() != ".mkv"`, wird zusätzlich `f"{os.path.splitext(clean_new)[0]}.mkv"` (falls noch nicht enthalten) aufgenommen, damit auch eine bereits nach `.mkv` konvertierte, aber vor dem Outbox-Move pausierte/laufende Datei in `inbox_root` lückenlos erkannt wird.
- **Claims in `gui/core/jobs.py` erweitern:**
  - `_collect_claimed_inbox_top_folders_locked` (Zeilen 960–1021): Ruft für aktive Jobs (`ACTIVE_JOB_STATUSES`, inkl. `"cancelling"`) zusätzlich `extract_group_job_renamed_root_files(job.get("params"), job.get("retry_state"))` auf und fügt die Dateinamen zu `claimed` hinzu.
  - `_snapshot_jobs_for_claims` (Zeilen 1058–1090): Kopiert zusätzlich `retry_state = copy.deepcopy(item.get("retry_state")) if isinstance(item.get("retry_state"), dict) else {}` (5-Tupel → 6-Tupel oder rückwärtskompatibel intern an `_compute_cleanup_scopes_from_snapshots` übergeben; prüfe vorab per `grep`, ob externe Aufrufer `_snapshot_jobs_for_claims` direkt entpacken!).
  - `_compute_cleanup_scopes_from_snapshots` (Zeilen 1093–1228): Ruft für jeden Snapshot zusätzlich `_claim_path_token(rf)` für alle `rf` aus `extract_group_job_renamed_root_files(params, retry_state)` auf (schützt hochgezogene Dateien sowohl in `get_claimed_cleanup_scopes` als auch in `get_failed_cleanup_scopes`).
- **Neuer lesender Helfer `get_claimed_group_source_top_folders_lower() -> set[str]` in `gui/core/jobs.py`:**
  - Hält strikt `job_queue.mutex -> active_jobs_lock` (null Disk-I/O unter Locks!).
  - Sammelt Top-Level-Quellordnernamen (kleingeschrieben, d. h. `parts[0].lower()` für Einträge mit `len(parts) >= 2`, wobei `parts = [p for p in os.path.normpath(p_str).replace("\\", "/").strip("/").split("/") if p and p not in (".", "..")]`):
    1. Für alle Jobs in `ACTIVE_JOB_STATUSES` (`queued`, `running`, `pausing`, `paused`, `cancelling`, inkl. `job_queue.queue`) mit `isinstance(params.get("files"), (list, tuple, set))` aus allen Pfaden in `params["files"]`.
    2. Für fehlgeschlagene oder abgebrochene Gruppen-Jobs in `active_jobs` (`status in ("error", "cancelled")` mit `isinstance(params.get("files"), (list, tuple, set))`) aus allen `old_key`-Pfaden in `retry_state.get("tv_renamed", {})`, bei denen `old_key != new_val` und `len(parts) >= 2` gilt (d. h. das Hauptvideo dieses Unterordners wurde in Schritt 0 bereits tatsächlich nach `inbox_root` herausgezogen, sodass im alten Unterordner nur noch das Sample als Restmüll liegt).
- **`GET /api/queue` (`gui/api/queue_api.py`, Zeilen 997–1020):**
  - Wenn `params.get("files") is not None`:
    - `renamed_files = extract_group_job_renamed_root_files(params, j.get("retry_state"))`
    - Wenn `renamed_files` nicht leer ist (oder immer als Liste bei `files`-Jobs: liefere `job_item["renamed_files"] = renamed_files`, sobald `renamed_files` Einträge hat, oder als `list[str]` — prüfe bestehende Tests: in `tests/test_roadmap_95_queue_control.py` wird `/api/queue` getestet; ein bedingtes `if renamed_files: job_item["renamed_files"] = renamed_files` wie bei `paused_from` in Zeile 1016 hält alle unveränderten Queue-Payloads für Jobs ohne Renames 100 % byte-identisch!).

### 2.3 Live-Read-Filter für Sample-Only-Quellordner (`gui/api/project_api.py`)
- `_scan_inbox_suggestions()` bleibt **unverändert** (kein `continue` beim Scannen, damit `_inbox_cache` mit `60 s` TTL niemals über Job-Statusgrenzen wie `queued → cancel` oder `error → retry` vergiftet wird!).
- Stattdessen filtert ein kleiner Helfer `_filter_emptied_group_sample_folders(suggestions: list) -> list` am Rückgabepunkt von `get_inbox_suggestions()` (**außerhalb** von `_inbox_state_lock`!):
  - Holt `claimed_folders = get_claimed_group_source_top_folders_lower()` aus `gui.core.jobs`.
  - Ist `claimed_folders` leer, gibt er `list(suggestions)` unverändert zurück.
  - Sonst filtert er ausschließlich Einträge `s` heraus, für die **alle vier** Bedingungen gelten:
    1. `s.get("is_dir") is True`
    2. `int(s.get("video_count") or 0) > 0`
    3. `len(s.get("video_filenames") or []) == 0` *(d. h. 0 Nicht-Sample-Hauptvideos im Ordner übrig — ausschließlich ignorierte Samples!)*
    4. `str(s.get("project") or "").strip().lower() in claimed_folders`
  - **Garantie:**
    - Unbeanspruchte Ordner mit nur einem Sample (`OnlySampleName`, `OnlySamplePath` aus `AK5` in `tests/test_inbox_suggestions.py:424-459`) bleiben zu **100 % sichtbar**!
    - Sobald ein Gruppen-Job die Hauptdatei aus `SCRBS1080.S02E0X/` hochgezogen hat, verschwindet die ~50-MB-Sample-Hülle in `0 ms` aus `/api/inbox/analyze` (und `get_inbox_analyze_envelope` berechnet `codecs_complete` automatisch auf der gefilterten Liste).

---

## 3. Frontend-Spezifikation im Detail (`gui/static/app.js`)

### 3.1 `renamed_files` als aktive Job-Pfade registrieren
- **`renderQueue` (Zeilen 11281–11306):**
  - Wenn `Array.isArray(j.renamed_files)`, wird jeder String-Eintrag genauso wie `j.files` über `registerActiveKey` (inkl. Slash-Normalisierung) mit `j.status` in `activeSet` (`activeProjectsProcessing`) und `stateMap` (`activeProjectJobStates`) eingetragen.
- **`executeSeriesWorkflow` (Zeilen 5182–5195):**
  - Beim Aufbau von `activeFilesSet` wird neben `job.files` auch `job.renamed_files` (falls `Array.isArray(job.renamed_files)`) aufgenommen, damit hochgezogene Arbeitsdateien auch im Legacy-Serienpfad nicht doppelt gestartet werden können.

### 3.2 Job-gestützte Seriengruppen (`group_key: "job:<id>"`) & Vorab-Abtrennung vor `detectInboxGroups`
- **Matching-Regel für aktive Mehrdatei-Gruppen-Jobs:**
  - Ein aktiver Gruppen-Job ist ein Eintrag `j` aus `currentQueueJobs` mit `j && isQueueJobActive(j.status) && Array.isArray(j.files) && j.files.length >= 2`.
  - Für jeden solchen Job wird ein normalisiertes Pfad-Set (`jobPathSet`, Slashes `\` → `/`, führende `/` entfernt, exakter String- & Case-Insensitive-Vergleich) aus `j.files` und (falls vorhanden) `j.renamed_files` gebildet.
  - Ein Inbox-Suggestion-Item `item` (`!item.is_group`) gehört genau dann zu diesem Job, wenn mindestens einer seiner konkreten Dateipfade (`inboxFilesEntryForItem(item)`, `item.single_video_relpath`, oder — falls `item.is_dir === false` — `item.project`) nach Slash-Normalisierung in `jobPathSet` liegt. *(Kein bloßer Top-Ordner-Match auf Mehrvideo-Sammelordner ohne `single_video_relpath`; kein `media_type === "tv"`-Zwang, damit auch `"anime"`-Serien nach Profil-Save weiter matchen; jedes `item.project` wird maximal dem ersten passenden aktiven Job zugeordnet.)*
- **Episoden-Badge `_se` & Null-Safety (KRITISCH gegen `TypeError`!):**
  - Für jedes gematchte Job-Mitglied wird `_se` ermittelt über:
    1. falls `item.is_dir === true && item.single_video_relpath`: `extractStrictSeasonEpisode(basename(item.single_video_relpath)) || extractStrictSeasonEpisode(item.project)`,
    2. sonst: `extractStrictSeasonEpisode(item.project)`,
    3. falls weiterhin `null`: optional aus dem zugehörigen `j.files`-Eintrag, sonst bleibt `_se: null` (**niemals** eine künstliche Staffelnummer wie `{ season: 1, episode: 0 }` erfinden!).
  - **Null-safe Sortierung** (sowohl für reguläre Gruppen in `buildGroupedInboxSuggestions` Zeilen 13111–13115 als auch für Job-Gruppen):
    - Haben beide `a._se` und `b._se`: Sortierung nach `season`, dann `episode`, dann `project.localeCompare(..., "de", { numeric: true, sensitivity: "base" })`.
    - Hat nur eines `_se`: Eintrag mit `_se` kommt vor Eintrag ohne `_se`.
    - Haben beide `_se === null`: Sortierung nach `project.localeCompare(...)`.
  - **Null-safe `distinctSeasons` in `renderSmartInboxList` (Zeilen 14421–14428):**
    - `const distinctSeasons = Array.from(new Set(item.items.filter(m => m && m._se && Number.isInteger(m._se.season)).map(m => m._se.season))).sort((a, b) => a - b);`
    - Und beim Filtern in Zeile 14428: `item.items.filter(m => m && m._se && m._se.season === seasonNum)`.
    - Zusätzlich gilt: Ist `item.is_job_group === true`, wird `seasonsDiv` **nicht** gerendert (`if (!item.is_job_group && distinctSeasons.length >= 2)`), da der Job bereits eingereiht/gestartet ist.
- **Gruppen-Zeile für aktive Gruppen-Jobs (`>= 1` Treffer in `suggestions`):**
  - Solange **mindestens 1** Mitglied eines aktiven Mehrdatei-Gruppen-Jobs (`j.files.length >= 2`) noch in `suggestions` liegt (also auch bei der letzten noch konvertierenden Folge `1 Folge` bis zum Abschluss!), erzeugt `buildGroupedInboxSuggestions` einen Gruppen-Eintrag:
    - `is_group: true`, `is_job_group: true`
    - `group_key: "job:" + String(j.id || fallbackKey)` *(eindeutig pro Job — verhindert `data-group-key`- und `expandedInboxGroups`-Kollisionen bei zwei getrennten Staffel-Jobs derselben Serie!)*
    - `project: String(j.name || "").trim() || fallbackKey` *(sichtbarer Gruppentitel, Such- & Sortierfeld)*
    - `media_type: "tv"`, `is_dir: false`, `modified_at: maxModifiedAt`, `total_size: totalSize`, `video_count: sortedMembers.length`, `has_inefficient_codec`, `items: sortedMembers`, `reasons: [\`Seriengruppe (${sortedMembers.length} ${sortedMembers.length === 1 ? "Folge" : "Folgen"})\`]`.
  - In `renderSmartInboxList` zeigt Zeile 14381 für `item.video_count === 1` sauber `"1 Folge"` (ab `>= 2` unverändert `"${item.video_count} Folgen"`), und `updateGroupRowProcessingUI` sperrt `.btn-select-group` und blendet das klickbare Status-Badge (`Eingereiht`, `Läuft`, `Pausiert`, `Bricht ab…`) ein.
- **Vorab-Abtrennung vor `detectInboxGroups` (`renderSmartInboxList` Zeilen 14341–14345 & `buildGroupedInboxSuggestions`):**
  - Alle durch aktive Mehrdatei-Gruppen-Jobs beanspruchten `suggestions`-Einträge werden **vor** `detectInboxGroups` herausgenommen (`unclaimedSuggestions`).
  - `detectInboxGroups(unclaimedSuggestions)` und `updateGroupBannerUI(validGroups)` sehen ausschließlich noch nicht in Gruppen-Jobs laufende/eingereihte Einträge!
  - Dadurch erscheint für laufende/eingereihte Gruppen weder ein offener Vorschlag (`openGroups`) noch ein ausgeblendeter Vorschlag (`ignoredGroups`), während neu hinzugekommene ungestartete Folgen derselben Serie weiterhin regulär gruppiert werden können.
  - *Abwärtskompatibilität für direkte Unit-Test-Aufrufe:* `detectInboxGroups(suggestions)` als eigenständige Funktion behält ihre exakte Signatur und Logik; `buildGroupedInboxSuggestions(suggestions, appliedGroups)` berücksichtigt aktive Gruppen-Jobs aus `currentQueueJobs` (sofern `Array.isArray(currentQueueJobs)` nicht leer ist) und gruppiert die verbleibenden `unclaimedSuggestions` wie bisher über `detectInboxGroups` + `appliedGroups`.

### 3.3 Selektive `sessionStorage`-Persistenz für `appliedInboxGroups` (ohne Bruch von `AK7`!)
- `appliedInboxGroups` bleibt zwingend eine echte `Set`-Instanz (`globalThis.appliedInboxGroups = appliedInboxGroups`).
- Beim Modulstart wird einmalig über einen `try/catch`-geschützten Helfer `loadAppliedInboxGroupsFromSession()` aus `sessionStorage.getItem("smart-inbox-applied-groups")` (JSON-Array aus nicht-leeren Strings) vorbefüllt (`typeof sessionStorage !== "undefined" && sessionStorage !== null`).
- Ein Helfer `saveAppliedInboxGroupsToSession()` schreibt `JSON.stringify(Array.from(appliedInboxGroups))` **ausschließlich** an den expliziten Nutzer-Mutationsstellen im Banner-Apply-Handler (`appliedInboxGroups.add(groupKey)` in Zeile 13428 und Fehler-Rollback `appliedInboxGroups.delete(groupKey)` in Zeile 13441) — **niemals** während `renderSmartInboxList`, `buildGroupedInboxSuggestions` oder `setInboxGroupIgnored` (damit `mockSessionStorage.getWrites() === 0` in `tests/frontend/inbox_group_banner.test.js:1061` unangetastet bleibt!).

### 3.4 Gezielte Synchronisation in `renderQueue` (ohne Bruch von `inbox_comfort_e3` & `cleanup_suggest_banner_e2`!)
- Berechne in `renderQueue` (nach dem Setzen von `activeProjectsProcessing` / `activeProjectJobStates` und `updateSidebarProcessingStates`) die Signatur ausschließlich der **aktiven Mehrdatei-Gruppen-Jobs** (`j && isQueueJobActive(j.status) && Array.isArray(j.files) && j.files.length >= 2`):
  - `activeGroupJobIds`: `Set` der `String(j.id || "")` dieser aktiven Mehrdatei-Gruppen-Jobs.
  - `nextGroupJobsSig`: `JSON.stringify(...)` über `[{ id, status, name, files, renamed_files }]` dieser aktiven Mehrdatei-Gruppen-Jobs.
- Vergleiche mit dem vorherigen Modul-Zustand (`prevActiveGroupJobsSig`, `prevActiveGroupJobIds`):
  1. **Verschwand mindestens ein zuvor aktiver Mehrdatei-Gruppen-Job** (`hadGroupJobDisappear`: eine ID aus `prevActiveGroupJobIds` ist nicht mehr in `activeGroupJobIds`):
     - Falls `!justFinishedQueue` (d. h. ein anderer Job läuft noch weiter) und `typeof refreshSmartInbox === "function"` und `document.getElementById("smart-inbox-list")`: rufe `Promise.resolve().then(() => refreshSmartInbox({ force: false })).catch(() => {});` auf (**`force: false`**, damit `inbox_codec_cache.json` erhalten bleibt; das Backend hat `_inbox_cache` bereits beim Job-Ende invalidiert!).
     - Im `justFinishedQueue`-Block (Zeilen 11251–11267): Füge **hinter** dem `refreshCleanupSuggestion`-Block (zwingend am Ende von `refreshTasks`, damit der 900-Zeichen-Slice-Check in `tests/frontend/cleanup_suggest_banner_e2.test.js:212-215` auf `refreshCleanupSuggestion({ force: true })` unberührt bleibt!) bei vorhandenem `document.getElementById("smart-inbox-list")` und `Array.isArray(currentSmartInboxRawSuggestions) && currentSmartInboxRawSuggestions.length > 0` ebenfalls `refreshSmartInbox({ force: false })` zu `refreshTasks` hinzu.
  2. **Änderte sich `nextGroupJobsSig !== prevActiveGroupJobsSig`** (z. B. beim ersten `pollQueue()` nach `F5`, neu eingereihter Gruppen-Job, Statuswechsel `queued → running`, hinzukommende `renamed_files`) **und** `!hadGroupJobDisappear`:
     - Falls `Array.isArray(currentSmartInboxRawSuggestions) && currentSmartInboxRawSuggestions.length > 0`:
       rufe `renderSmartInboxList(currentSmartInboxRawSuggestions, activeProjectsProcessing)` auf!
     - *(WICHTIG: Bei Einzelprojekt-Jobs oder 1-Datei-Jobs mit `files.length < 2` bleibt `nextGroupJobsSig === "[]"`, sodass `renderSmartInboxList` **nicht** aufgerufen wird und bestehende Checkbox-DOM-Referenzen in `tests/frontend/inbox_comfort_e3.test.js:498-517` sowie Minimal-Sandboxes ohne `setAttribute` in `tests/frontend/remove_jokes_and_quotes.test.js` zu 100 % grün bleiben!)*

### 3.5 Synchrones Cache-Busting `?v=174` → `?v=175`
- Erhöhe `?v=174` synchron auf `?v=175` in allen 9 Dateien aus Abschnitt 1 (`gui/static/index.html` für `style.css` & `app.js` — `utilities.css?v=1` bleibt `1`! — sowie in allen relativen ES-Modul-Importen/-Re-Exports in `app.js`, `film_wizard.js`, `nfo_editor.js` [strikt nur Zeilen 8–9!], `nfo_ui.js`, `series_wizard.js`, `tags_batch_ui.js`, `tags_manage_ui.js`, `tags_modal_ui.js`). Unter `gui/static/` darf kein `?v=174` zurückbleiben.

---

## Akzeptanzkriterien

- [ ] AK 1: Es prüft im Backend (`tests/test_roadmap_135_inbox_group_jobs.py`), dass `GET /api/inbox/analyze` Sample-Only-Quellordner (`is_dir=True`, `video_count > 0`, `video_filenames == []`) ausblendet, sobald der Ordner zu den `files[]`-Quellordnern eines aktiven Gruppen-Jobs (`queued`, `running`, `pausing`, `paused`, `cancelling`) oder zu den bereits per `retry_state["tv_renamed"]` entleerten Quellordnern eines abgebrochenen/fehlgeschlagenen Gruppen-Jobs gehört — während unbeanspruchte Sample-Only-Ordner (`AK5`) ohne Cache-Vergiftung sofort sichtbar sind (inkl. Übergang `queued → cancel` ohne vorheriges `invalidate_inbox_cache()`).
- [ ] AK 2: Es prüft im Backend (`tests/test_roadmap_135_inbox_group_jobs.py`), dass `processor.py` Schritt-0-Umbenennungen (`explicit_renames` inkl. Teil-Erfolg bei Kollision/Fehler in `try/finally` sowie Fallback-Rename) sofort in `retry_state["tv_renamed"]` persistiert und `_inbox_cache` invalidiert, `GET /api/queue` für `files`-Jobs (und **nur** für diese, kein Leak bei normalen Ordner-TV-Jobs mit `files=None`) `renamed_files` (inkl. `.mkv`-Konvertierungsziel bei `convert=True` und Nicht-`.mkv`-Quelle) ausliefert und `get_claimed_inbox_top_folders()` sowie `get_claimed_cleanup_scopes()`/`get_failed_cleanup_scopes()` diese hochgezogenen Root-Dateien schützen.
- [ ] AK 3: Es prüft im Frontend (`tests/frontend/roadmap_135_inbox_group_jobs.test.js`), dass sowohl ein eingereihter Gruppen-Job (`Shogun`, 10 Ordner `Sho1080S01E01..10`, Status `queued`) als auch ein laufender Gruppen-Job mit hochgezogenen Arbeitsdateien (`Scrubs 2026`, `renamed_files`, Status `running`/`paused`, bis hinunter zur letzten verbleibenden Folge `1 Folge` sowie mit Dateien ohne `SxxExx` ohne `TypeError`) — auch nach leerem `appliedInboxGroups` (`F5`) und beim Eintreffen von `renderQueue` *nach* `renderSmartInboxList` — als genau **eine** `Serie (Gruppe)`-Zeile (`data-group-key="job:<id>"`) mit deaktiviertem `Alle verarbeiten`-Button, Status-Badge (`Eingereiht`/`Läuft`/`Pausiert`), erhaltenem manuellen Aufklapp-Zustand und **ohne** erneutes Gruppierungs-Banner dargestellt wird (während eine zweite ungestartete Serie dahinter im Banner normal vorgeschlagen wird).
- [ ] AK 4: Es prüft im Frontend (`tests/frontend/roadmap_135_inbox_group_jobs.test.js`), dass manuell über das Banner eingeklappte (noch ungestartete) Gruppen via `sessionStorage` (`smart-inbox-applied-groups`) einen Modul-Reload (`F5`) überleben, beim Abschluss eines Gruppen-Jobs `refreshSmartInbox({ force: false })` ausgelöst wird, `?v=175` synchron über alle 9 statischen Produktionsdateien (`0` `?v=174`-Reste unter `gui/static/`, `nfo_editor.js` `<= 1073` Zeilen, 7-Dateien-Budget `<= 7105`) gesetzt ist sowie `API.md` und `ROADMAP.md` (`## 135.` erledigt) aktualisiert sind.
