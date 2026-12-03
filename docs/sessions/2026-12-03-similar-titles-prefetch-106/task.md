# Task (`ROADMAP #106`): Beschleunigung & Vorladen von Zielpfad-Vorschau und Ähnliche-Titel-Suche im Film-Assistenten (Ansatz 3)

## Ziel & Freigabe

Setze `ROADMAP #106` (Ansatz 3) gemäß dem von Alex freigegebenen Briefing (`docs/sessions/2026-12-03-similar-titles-prefetch-106/briefing.md`, Alex: „Ja, Ansatz 3. Bitte Umsetzungsplan ausarbeiten und den internen Reviewer drüber gucken lassen.“ / „ja Freigabe“) vollständig, sauber und testgesichert um.

## Strikt einzuhaltender Dateiscope (`--allowed-paths`)

Fasse **ausschließlich** diese 13 Dateien an (keine anderen Dateien, kein `.env` anlegen, keine Test-Artefakte ins Arbeitsverzeichnis schreiben, keine ungebetenen Refactorings, keine Trailing Whitespaces; bestehende Session-Dateien unter `docs/sessions/` im Workspace **nicht** verändern oder löschen!):
- `gui/core/similar_titles.py`
- `gui/workers/processor.py`
- `gui/api/nas_api.py`
- `gui/api/nas_renamer_api.py`
- `gui/static/js/film_wizard.js`
- `gui/static/app.js`
- `gui/static/index.html`
- `tests/conftest.py`
- `tests/test_similar_titles_hint.py`
- `tests/test_similar_titles_cache.py` (neu anlegen — reines `unittest.TestCase`, **kein `import pytest`**!)
- `tests/frontend/av1_smart_conversion.test.js`
- `tests/frontend/film_wizard_prefetch.test.js` (neu anlegen — `node:test` + `node:assert/strict`)
- `ROADMAP.md`

**Strikte Testinfrastruktur-Regel:** Produktivcode darf unter keinen Umständen erkennen, ob er in einer Testumgebung läuft (keine Prüfung auf `TESTING`, `PYTEST_CURRENT_TEST` oder Test-Umgebungsvariablen im Produktivcode!). Alle Dateien in Tests gehören in `tempfile.TemporaryDirectory()`.

---

## Exakte Umsetzungsschritte

### 1. Backend: Ein-Pass-`os.scandir`-Strukturindex, Lazy-NFO-Cache & Single-Flight in `gui/core/similar_titles.py`

Behalte die öffentlichen Signaturen und Rückgabeformate von `find_movie_folders_by_id(category_root, provider, movie_id, exclude_folder=None)` und `find_similar_movie_folders_by_name(category_root, movie_name, exclude_folders=None, limit=10)` zu 100 % bei und ergänze die beiden exportierten Cache-Helfer `invalidate_similar_titles_cache()` und `clear_similar_titles_cache()`:

1. **Konstanten & Cache-Zustand (`threading`, `time`):**
   - `_PRIMARY_NFO_VIDEO_EXTENSIONS = {".mkv", ".mp4", ".avi", ".m4v", ".ts", ".mov", ".wmv", ".webm", ".m2ts"}` (exakte Parität mit `gui/core/health.py:317` für `<videostem>.nfo`, während `VIDEO_EXTENSIONS` aus `gui.core.film_normalize` weiterhin für die Blattordner-Erkennung gegenüber Genre-Ordnern gilt!).
   - `_SNAPSHOT_TTL_S = 2.0`
   - `_MAX_CACHE_ENTRIES = 20_000`
   - `_cache_lock = threading.Lock()`
   - `_index_generation = 0`
   - `_inflight_scans: dict[tuple[int, str], dict] = {}`
   - `_category_snapshots: dict[str, dict] = {}`
   - `_folder_entry_cache: dict[str, dict] = {}`
   - `_nfo_id_cache: dict[str, tuple[tuple[int, int, int], str | None, str | None, str]] = {}`
   - Hilfsfunktion zum begrenzten Einfügen in `_folder_entry_cache` / `_nfo_id_cache`: übersteigt `len(cache_dict) >= _MAX_CACHE_ENTRIES`, entferne älteste Einträge per `next(iter(cache_dict))` (FIFO).

2. **`invalidate_similar_titles_cache()` & `clear_similar_titles_cache()`:**
   - `invalidate_similar_titles_cache()`: erhöht unter `_cache_lock` `_index_generation += 1` und ruft `_category_snapshots.clear()` auf (`_folder_entry_cache` und `_nfo_id_cache` bleiben erhalten!).
   - `clear_similar_titles_cache()`: erhöht unter `_cache_lock` `_index_generation += 1` und leert `_category_snapshots.clear()`, `_folder_entry_cache.clear()` und `_nfo_id_cache.clear()`.

3. **Primäre NFO-Auflösung direkt auf den gescannten Dateinamen (`_resolve_movie_nfo_from_files(folder_path: str, visible_files: list[str]) -> str | None`):**
   - `raw_folder_name = os.path.basename(folder_path)`
   - `clean_folder_name = _strip_special_unicode(raw_folder_name)`
   - `file_set = set(visible_files)`
   - Prüfe zuerst exakt in dieser Reihenfolge:
     1. `"movie.nfo"` in `file_set` → `os.path.join(folder_path, "movie.nfo")`
     2. `f"{raw_folder_name}.nfo"` in `file_set` → `os.path.join(folder_path, f"{raw_folder_name}.nfo")`
     3. falls `clean_folder_name and clean_folder_name != raw_folder_name` und `f"{clean_folder_name}.nfo"` in `file_set` → `os.path.join(folder_path, f"{clean_folder_name}.nfo")`
   - Fallback exakt analog `find_primary_nfo(..., is_movie=True)` (`gui/core/health.py:313–337`):
     - `nfos = [f for f in visible_files if f.lower().endswith(".nfo")]` (wenn leer: `return None`)
     - `videos = [f for f in visible_files if os.path.splitext(f)[1].lower() in _PRIMARY_NFO_VIDEO_EXTENSIONS]`
     - falls `len(videos) == 1`: `expected_nfo = f"{os.path.splitext(videos[0])[0]}.nfo"`; falls `expected_nfo in nfos`: `return os.path.join(folder_path, expected_nfo)`
     - sonst erstes `nfo` in `nfos` mit `nfo.lower() == "movie.nfo"` → `os.path.join(folder_path, nfo)`
     - sonst `return None`.

4. **Sortiertes, `OSError`-sicheres Ein-Pass-Scannen mit Ordner-Strukturcache (`_inspect_folder_cached(folder_path: str, need_subdirs: bool)`):**
   - Ermittle `st = os.stat(folder_path)` (`try/except OSError` mit `log_message`). `dir_sig = (st.st_mtime_ns, st.st_ino)`.
   - Prüfe unter `_cache_lock` `_folder_entry_cache.get(folder_path)`: stimmt `cached["dir_sig"] == dir_sig` und (falls `need_subdirs`) `"subdirs" in cached`, verwende den Cache-Eintrag direkt ohne `os.scandir(folder_path)`!
   - Bei Miss: führe `with os.scandir(folder_path) as it: entries = sorted(list(it), key=lambda e: e.name)` aus (`try/except OSError` mit `log_message`).
   - Überspringe versteckte Einträge (`entry.name.startswith(".")`). Prüfe `entry.is_file()` und `entry.is_dir()` jeweils in eigenem `try/except OSError` + `log_message` (damit defekte Symlinks nie abbrechen).
   - `visible_files`: alle sichtbaren Dateien (`is_file() == True`).
   - `has_direct_media = any(os.path.splitext(fn)[1].lower() in VIDEO_EXTENSIONS or os.path.splitext(fn)[1].lower() == ".nfo" for fn in visible_files)` (exakte Parität zu `_has_direct_video_or_nfo`).
   - `nfo_path = _resolve_movie_nfo_from_files(folder_path, visible_files)`.
   - `subdirs`: falls `need_subdirs and not has_direct_media`, alle sichtbaren Unterordnernamen (`is_dir() == True`), sortiert nach Name; sonst `[]`.
   - Berechne `clean_name = _strip_special_unicode(os.path.basename(folder_path))` sowie `cleaned_title, meaningful_tokens = _clean_title_and_tokens(clean_name)` (`meaningful_tokens = frozenset(meaningful_tokens)`).
   - Speichere den Eintrag unter `_cache_lock` in `_folder_entry_cache[folder_path]`.

5. **Kategorie-Strukturindex `_get_category_index(category_root: str)` mit Snapshot-Fast-Path & Single-Flight:**
   - Falls `not category_root or not os.path.isdir(category_root)`: `return []`.
   - `norm_root = os.path.abspath(category_root)`
   - Prüfe `root_stat = os.stat(norm_root)` (`try/except OSError` → Log + `return []`); `root_sig = (root_stat.st_mtime_ns, root_stat.st_ino)`.
   - **Stufe-A-Snapshot-Prüfung:** Liegt unter `_cache_lock` ein `snap = _category_snapshots.get(norm_root)` vor mit `snap["generation"] == _index_generation`, `(time.monotonic() - snap["built_at"]) < _SNAPSHOT_TTL_S` und `snap["root_sig"] == root_sig`: prüfe außerhalb/kurz für jeden `(g_path, g_sig)` in `snap["genre_sigs"].items()`, ob `os.stat(g_path)` noch `(st_mtime_ns, st_ino) == g_sig` liefert. Wenn alle übereinstimmen (und `_index_generation == snap["generation"]` gilt), gib `snap["candidates"]` sofort zurück!
   - **Single-Flight pro `(start_gen, norm_root)`:**
     - Unter `_cache_lock`: `start_gen = _index_generation`, `sf_key = (start_gen, norm_root)`. Existiert `inflight = _inflight_scans.get(sf_key)` bereits (`is_leader = False`), warte außerhalb des Locks auf `inflight["event"].wait()` und gib `inflight["result"]` zurück (falls `_index_generation == start_gen` und `inflight["result"] is not None`, sonst baue einmal frisch für die neue Generation).
     - Ist der Aufrufer Leader (`is_leader = True`): trage `inflight = {"event": threading.Event(), "result": []}` in `_inflight_scans[sf_key]` ein und führe den Scan in `try ... finally:` aus (`finally:` setzt `inflight["event"].set()` und entfernt `_inflight_scans.pop(sf_key, None)` unter `_cache_lock`).
   - Im Scan:
     - Scanne `norm_root` mit `os.scandir`, sortiert nach `entry.name`, überspringe `.`-Einträge, prüfe `entry.is_dir()` mit `try/except OSError` + `log_message`.
     - Für jeden Ebene-1-Ordner `path1`: `clean_entry1 = _strip_special_unicode(entry1.name)`; falls leer, `continue`.
     - Rufe `_inspect_folder_cached(path1, need_subdirs=True)` auf (schlägt schon `stat(path1)` fehl, überspringen; schlägt nur das Lesen des Unterordners `scandir(path1)` fehl, bleibt Ebene 1 wie bisher als Kandidat mit `nfo_path=None` erhalten und `continue`).
     - Füge Kandidat 1 hinzu (`folder_name=clean_entry1`, `rel_path=clean_entry1`, `full_path=path1`, `cleaned_title`, `meaningful_tokens`, `nfo_path`).
     - Falls `not info1["has_direct_media"]`: merke `genre_sigs[path1] = info1["dir_sig"]` und iteriere `info1["subdirs"]` (`entry2_name`): `path2 = os.path.join(path1, entry2_name)`, `clean_entry2 = _strip_special_unicode(entry2_name)` (falls leer, `continue`), rufe `_inspect_folder_cached(path2, need_subdirs=False)` auf und füge Kandidat 2 (`folder_name=clean_entry2`, `rel_path=f"{clean_entry1}/{clean_entry2}"`, `full_path=path2`, `cleaned_title`, `meaningful_tokens`, `nfo_path`) hinzu.
     - Speichere unter `_cache_lock` den neuen Snapshot in `_category_snapshots[norm_root]` **nur dann, wenn `_index_generation == start_gen` noch gilt**.

6. **Lazy-NFO-Metadaten-Cache `_load_cached_nfo_id(nfo_path: str)` in `find_movie_folders_by_id()`:**
   - `_get_category_index` öffnet **niemals** `.nfo`-Dateien!
   - In `find_movie_folders_by_id`:
     - Vorab-Check wie bisher (`Z. 327–338`): `norm_provider not in ALLOWED_MOVIE_ID_PROVIDERS or not norm_movie_id` → Info-Log + `return []` (**0** Verzeichnis- oder NFO-Zugriffe!).
     - Hole Kandidaten aus `_get_category_index(category_root)`. Überspringe per `_is_excluded(...)` ausgeschlossene Ordner **bevor** irgendeine NFO geprüft wird!
     - Hat ein nicht-ausgeschlossener Kandidat kein `nfo_path` (`None`), falls z. B. der Ordner im `scandir`-Fallback lag, prüfe ggf. `_resolve_movie_nfo(full_path)`, sonst `continue`.
     - Für gesetztes `nfo_path`:
       - Rufe `st = os.stat(nfo_path)` auf. Bei `OSError`: **nicht** in `_nfo_id_cache` speichern, sondern `log_message(f"⚠️ [Ähnliche Titel] NFO leer oder nicht lesbar: {nfo_path}")` schreiben und Ordner überspringen!
       - `nfo_sig = (st.st_mtime_ns, st.st_size, st.st_ino)`.
       - Prüfe unter `_cache_lock` `_nfo_id_cache.get(nfo_path)`: stimmt `cached[0] == nfo_sig`, nutze `(meta_provider, meta_id, outcome) = cached[1], cached[2], cached[3]` ohne Datei-Read!
       - Bei Cache-Miss: rufe `meta = read_nfo_metadata(nfo_path)` auf:
         - falls `not meta`: `outcome = "empty"`, `meta_provider = None`, `meta_id = None`
         - sonst `meta_provider = str(meta.get("mw_provider") or "").strip().lower()`, `meta_id = str(meta.get("mw_showid") or "").strip()`:
           - falls `not meta_provider or not meta_id`: `outcome = "missing_id"`
           - falls `meta_provider not in ALLOWED_NFO_PROVIDER_LABELS`: `outcome = "non_whitelisted"`
           - sonst `outcome = "ok"`.
         - Speichere `(nfo_sig, meta_provider, meta_id, outcome)` unter `_cache_lock` in `_nfo_id_cache[nfo_path]`.
       - Gib sowohl bei Cache-Miss als auch bei Cache-Hit deterministisch die bestehenden Logs aus:
         - `outcome == "empty"`: `log_message(f"⚠️ [Ähnliche Titel] NFO leer oder nicht lesbar: {nfo_path}")`
         - `outcome == "missing_id"`: `log_message(f"⚠️ [Ähnliche Titel] Keine gültige ID in NFO gefunden: {nfo_path}")`
         - `outcome == "non_whitelisted"`: `log_message(f"ℹ️ [Ähnliche Titel] NFO-Provider '{meta_provider}' in '{rel_path}' nicht in TMDb-Whitelist, überspringe Ordner.")`
         - `outcome == "ok"` und `meta_id == norm_movie_id`: Treffer `{"folder": folder_name, "relative_path": rel_path}` aufnehmen!
   - In `find_similar_movie_folders_by_name`: nutze die vorberechneten `cand_clean, cand_meaningful` aus `_get_category_index(category_root)` bei unveränderter Wort-/Präfix-/Sortier-/Limit-Logik.

---

### 2. Backend: Cache-Invalidierung auf allen NAS-Schreibpfaden & Test-Isolation

1. **`gui/workers/processor.py`:**
   - In `process_worker(params)` (`Z. 977–982`): kapsle `return _process_worker_body(params)` in `try: ... finally:`, sodass im `finally:` fehlertolerant (`try/except Exception`) `from gui.core.similar_titles import invalidate_similar_titles_cache; invalidate_similar_titles_cache()` aufgerufen wird.
   - Im `finally:`-Block von `job_queue_worker()` (`Z. 3848–3853`, direkt neben `invalidate_inbox_cache()`): rufe ebenfalls fehlertolerant `invalidate_similar_titles_cache()` auf.
2. **`gui/api/nas_renamer_api.py`:**
   - Rufe nach `nas_renamer.apply_renames(...)` in `handle_api_nas_renamer_apply` (`Z. 70–71`) und nach `nas_renamer.rollback_renames(...)` in `handle_api_nas_renamer_rollback` (`Z. 88–89`) jeweils fehlertolerant `invalidate_similar_titles_cache()` auf.
3. **`gui/api/nas_api.py`:**
   - Rufe nach erfolgreicher Änderung fehlertolerant `invalidate_similar_titles_cache()` auf in:
     - `handle_api_resolve_duplicate` (`Z. 513`),
     - `handle_api_nas_resolve_duplicate_global` (`Z. 645`),
     - `handle_api_health_fix` (`Z. 802`),
     - `handle_api_fsk_batch_apply` (`Z. 1563`),
     - `handle_api_structure_fix_apply` (`Z. 2063`),
     - sowie **zwingend im `finally:`-Block des Hintergrund-Threads `_run()`** in `handle_api_normalize_films_apply` (`Z. 2237–2240`, direkt neben `cleanup_job_control(...)` — nicht nur im äußeren HTTP-Handler!).
4. **`tests/conftest.py` & `tests/test_similar_titles_hint.py`:**
   - In `tests/conftest.py`: vor und nach `yield` defensiv `sim_mod = sys.modules.get("gui.core.similar_titles"); if sim_mod is not None and hasattr(sim_mod, "clear_similar_titles_cache"): sim_mod.clear_similar_titles_cache()`.
   - In `tests/test_similar_titles_hint.py`: importiere `clear_similar_titles_cache` aus `gui.core.similar_titles`, rufe es in `TestSimilarTitlesHint.setUp()` (und per `self.addCleanup(clear_similar_titles_cache)`) sowie zu Beginn jedes Subtests in `test_ak1_stage1_id_match_and_nfo_variants` (`Z. 114`) auf.

---

### 3. Frontend: Stilles Vorladen in Schritt 3, In-Flight-Joining & Cache-Busting `?v=138` (`gui/static/js/film_wizard.js`, `gui/static/app.js`, `gui/static/index.html`)

1. **Schlanker Preview-Request-Body & deterministischer Key in `gui/static/js/film_wizard.js`:**
   - `buildPreviewRequestPayload(basePayload = buildMovieBasePayload())`: erzeugt `const { artwork_overrides: _omitArtwork, ...previewBody } = basePayload; return previewBody;` (sendet keine großen Base64-`artwork_overrides` an `/api/preview_process`, lässt aber `basePayload` selbst und `buildProcessPayload()` für `/api/process` unangetastet!).
   - `computePreviewCacheKey(basePayload)`: gibt `JSON.stringify([basePayload.media_type || "movie", basePayload.project_name || "", basePayload.movie_name || "", String(basePayload.movie_id ?? ""), String(basePayload.provider || ""), Boolean(basePayload.copy_to_nas), Boolean(basePayload.copy_to_pcloud), String(basePayload.destination_id ?? ""), String(basePayload.nas_destination_id ?? ""), String(basePayload.pcloud_destination_id ?? ""), String((basePayload.nfo_overrides && basePayload.nfo_overrides.movie && basePayload.nfo_overrides.movie.year) || "")])` zurück.

2. **Ein-Slot-Prefetch `prefetchedPreview` in Schritt 3 (`prefetchStep4Preview()`):**
   - Lege im Closure von `createFilmWizard` `let prefetchedPreview = null;` an.
   - Setze `prefetchedPreview = null;` zurück in:
     - `resetCurrentMovieState()` (`Z. 2833`),
     - `selectMovieInWizard()` (`Z. 2603`),
     - `open()` (`Z. 2953`),
     - `loadQueueItemAt()` (`Z. 2856`),
     - `close()` (`Z. 3005`),
     - und in `goToStep()` beim Verlassen von Schritt 4 (`if (currentStep === 4 && nextStepNum !== 4)` in `Z. 2365`).
   - In `goToStep(stepNumber)` (`Z. 2398–2401`): wenn `currentStep === 3`, rufe nach `ensureArtworkCandidatesForStep3();` zusätzlich `prefetchStep4Preview();` auf.
   - `prefetchStep4Preview()`:
     - Prüft `if (!fetchFn || !currentProjectName || !selectedMovie) return null;`.
     - Baut `const basePayload = buildMovieBasePayload(); const previewKey = computePreviewCacheKey(basePayload); const reqBody = buildPreviewRequestPayload(basePayload); const expectedSession = sessionSeq;`.
     - Falls `prefetchedPreview && prefetchedPreview.session === expectedSession && prefetchedPreview.key === previewKey`, gib `prefetchedPreview.promise` direkt zurück (keine Doppel-Anfrage!).
     - Lege `const entry = { session: expectedSession, key: previewKey, promise: null, resolved: null }; prefetchedPreview = entry;` an.
     - `entry.promise = (async () => { try { ... } catch (err) { ... } })();`:
       - Ruft `const res = await fetchFn("/api/preview_process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reqBody) });` auf.
       - Falls `!res || !res.ok`: lies Fehlermeldung analog `loadStep4Preview()` (`Z. 1455–1466`), räume per `if (prefetchedPreview === entry) prefetchedPreview = null;` auf und gib `{ status: "error", error: new Error(errorMsg) }` zurück.
       - `const data = await res.json();`
       - Falls `data && data.error`: räume per `if (prefetchedPreview === entry) prefetchedPreview = null;` auf und gib `{ status: "error", error: new Error(data.error) }` zurück.
       - Falls `!data || typeof data !== "object" || typeof data.destination !== "string" || !Array.isArray(data.renames)`: räume per `if (prefetchedPreview === entry) prefetchedPreview = null;` auf und gib `{ status: "invalid" }` zurück.
       - Sonst: `if (prefetchedPreview === entry) entry.resolved = data; return { status: "ok", data };`.
       - Im `catch (err)`: `if (prefetchedPreview === entry) prefetchedPreview = null; return { status: "error", error: err instanceof Error ? err : new Error(String(err)) };`.
     - Zeige in Schritt 3 bei Fehlern **keinen** Fehler-Banner und rufe in Schritt 3 **kein** `refreshSizeEstimate()` auf!

3. **Sofort-Übernahme, In-Flight-Joining & `{ force: true }` in `loadStep4Preview({ force = false } = {})` (`Z. 1419`):**
   - Alle vier Ziel-Options-Listener (`optCopyNas`, `optCopyPcloud`, `optNasDest`, `optPcloudDest` in `Z. 3252–3279`) sowie der Retry-Callback in `showError(..., () => loadStep4Preview({ force: true }))` (`Z. 1522`) rufen `loadStep4Preview({ force: true })` auf!
   - Zu Beginn von `loadStep4Preview({ force = false } = {})`:
     - Führe `snapshotPreviewCheckboxState()`, `reqSeq = ++previewRequestSeq`, `reqSession = sessionSeq`, `hideError()`, `basePayload = buildMovieBasePayload()`, `previewKey = computePreviewCacheKey(basePayload)`, `reqBody = buildPreviewRequestPayload(basePayload)` aus.
     - Bei `force === true`: `prefetchedPreview = null;`.
     - Prüfe vor dem Setzen der Lade-Platzhalter, ob bei `!force && prefetchedPreview && prefetchedPreview.session === reqSession && prefetchedPreview.key === previewKey` bereits ein `matchedPrefetch = prefetchedPreview` vorliegt (`prefetchedPreview = null` einmalig entnehmen!):
       - **Fall 1 (`matchedPrefetch.resolved` ist bereits da):** Setze `hasValidPreview = false; currentPreviewPayload = null; resetSizeEstimate();` und rufe direkt die gemeinsame Erfolgs-Renderfunktion `applyLoadedStep4PreviewData(matchedPrefetch.resolved, basePayload)` auf (kein Flackern auf `"Wird berechnet..."`, kein zweiter Fetch, `return matchedPrefetch.resolved;`!).
       - **Fall 2 (`matchedPrefetch.promise` läuft noch):** Setze die gewohnten Lade-Platzhalter (`"Wird berechnet..."` usw.), warte im `try`-Block auf `const outcome = await matchedPrefetch.promise;` und prüfe **sofort danach** den Stale-Guard `if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;`:
         - `outcome.status === "ok"` → `return applyLoadedStep4PreviewData(outcome.data, basePayload);`
         - `outcome.status === "error"` → `throw outcome.error;` (landet direkt im regulären `catch (err)`-Block von `loadStep4Preview()`!)
         - `outcome.status === "invalid"` → falle nahtlos durch auf den normalen `const res = await fetchFn("/api/preview_process", { ..., body: JSON.stringify(reqBody) })`-Pfad!
     - Im normalen Live-Fetch-Pfad sendet `fetchFn("/api/preview_process", ...)` `JSON.stringify(reqBody)` (ohne `artwork_overrides`) und ruft am Ende ebenfalls `applyLoadedStep4PreviewData(data, basePayload)` auf.
     - `applyLoadedStep4PreviewData(data, basePayload)` führt **exakt** alle bestehenden Schritte aus `Z. 1474–1508` aus (`moveExistingNfoToJunk`, `applyResultGroupState` für `renames`/`subs`/`junk`, `renderPreviewData`, `renderExistingNfoNote`, `snapshotPreviewCheckboxState()`, `currentPreviewPayload = basePayload` inkl. `artwork_overrides`, `hasValidPreview = true`, Zurücksetzen von `queueCurrentError === "Vorschau fehlgeschlagen"`, `updateExecuteButtonState()`, `lastPreviewVideoFiles = extractVideoFiles(displayData.renames)`, `refreshSizeEstimate()`, `return data`).

4. **Synchrones Cache-Busting auf `?v=138` & Anpassung in `tests/frontend/av1_smart_conversion.test.js`:**
   - Erhöhe `?v=137` auf `?v=138` in:
     - `gui/static/index.html`: `style.css?v=138` (`Z. 9`) und `app.js?v=138` (`Z. 2232`) — **`utilities.css?v=1` in Zeile 13 bleibt zwingend unverändert auf `1`!**
     - `gui/static/app.js`: alle 12 relativen `./js/...`-Imports (`Z. 1–12`) auf `?v=138`.
     - `gui/static/js/film_wizard.js`: alle 3 relativen `./...`-Imports (`Z. 1–6`) auf `?v=138`.
   - In `tests/frontend/av1_smart_conversion.test.js` (`AK5`, `Z. 354–371`): stelle die hartcodierte `?v=137`-Prüfung analog zu `tests/frontend/inbox_split_project.test.js:580–598` auf dynamische Versionsprüfung `const verMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/); assert.ok(verMatch && Number(verMatch[1]) >= 137); const ver = verMatch[1];` + synchronen Gleichlauf über `style.css?v=${ver}`, `app.js?v=${ver}`, alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports um (`#movie-option-convert` `checked` und `utilities.css?v=1` bleiben erhalten!).

---

### 4. Neue Tests & `ROADMAP.md`

1. **`tests/test_similar_titles_cache.py` (neu, `unittest.TestCase`, kein `import pytest`, `tempfile.TemporaryDirectory()`):**
   - Deckt AK1, AK2 und AK3 vollständig ab:
     - `0` Aufrufe von `read_nfo_metadata` bei `provider="manual"`/`"ofdb"` und bei `find_similar_movie_folders_by_name()`.
     - Höchstens 1 Aufruf von `read_nfo_metadata` pro NFO beim Kaltstart und `0` Aufrufe beim Warm-Hit sowie für unveränderte Nachbar-NFOs nach `invalidate_similar_titles_cache()`.
     - Exakte Auflösung von `<videostem>.nfo` bei `.webm` und `.m2ts` (`_PRIMARY_NFO_VIDEO_EXTENSIONS`), während die Blattordner-/Genre-Erkennung mit `VIDEO_EXTENSIONS` konsistent bleibt.
     - Sofortige Erkennung neuer/gelöschter Ordner auf Ebene 1 (`Filme/`) und Ebene 2 (`Filme/Action/`), geänderter NFO-IDs sowie atomarer `os.replace`-Updates gleicher Dateigröße (`st_ino`-Änderung) nach `invalidate_similar_titles_cache()`.
     - Nicht-Cachen und Warn-Log bei `OSError` auf `os.stat(nfo_path)`.
     - Single-Flight-Deduplizierung bei parallelen Threads auf demselben `category_root` + Schutz gegen veraltetes Snapshot-Schreiben bei paralleler `invalidate_similar_titles_cache()`-Ausführung.
2. **`tests/frontend/film_wizard_prefetch.test.js` (neu, `node:test` + `node:assert/strict`):**
   - Deckt AK4, AK5 und AK6 vollständig ab:
     - Step-3-Prefetch (`goToStep(3)`) sendet `POST /api/preview_process` ohne `artwork_overrides`, dedupliziert identisches `(sessionSeq, key)`, übersteht Artwork-Auswahl in Schritt 3, rendert in `goToStep(4)` sofort ohne zweiten `/api/preview_process`-Request und übergibt bei `executeStep4Process()` die vollen `artwork_overrides` an `POST /api/process`.
     - In-Flight-Joining beim schnellen Wechsel `Step 3 -> Step 4` (nur 1 Request) inkl. Stale-Guard bei Abbruch/Optionswechsel, `{}`-Stub-Fallback auf Live-Fetch in Schritt 4, stilles Verwerfen von Fehlern in Schritt 3 (inkl. Instanz-Guard) bei regulärem Fehler-Banner + `Erneut versuchen` (`force: true`) in Schritt 4 sowie frischer Reload bei Wechsel von `optCopyNas`/`optCopyPcloud`/`optNasDest`/`optPcloudDest` in Schritt 4.
     - Zukunftssicherer Cache-Busting-Check (`Number(ver) >= 138` + Gleichlauf über `index.html`, 12 `app.js`-Imports und 3 `film_wizard.js`-Imports, `utilities.css?v=1` unverändert).
3. **`ROADMAP.md`:**
   - Ergänze am Dateiende Abschnitt `## 106. Beschleunigung & Vorladen von Zielpfad-Vorschau und Ähnliche-Titel-Suche im Film-Assistenten (Ansatz 3)` als `- [x] **Status:** erledigt (2026-12-03, ...)` mit präziser technischer Zusammenfassung.
