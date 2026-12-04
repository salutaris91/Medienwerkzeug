---
kind: plan
status: approved
roadmap_item: "106"
session: 2026-12-03-similar-titles-prefetch-106
fp1_approved_by: alex
fp1_approved_on: 2026-12-03
fp1_approval_quote: "Ja, Ansatz 3. Bitte Umsetzungsplan ausarbeiten und den internen Reviewer drüber gucken lassen. Und ruhig dem sagen, dass der Ansatz auch noch nicht hundertprozentig feststeht, aber im Moment der sinnvollste ist, aber er sagen soll, wenn er irgendwelche Zweifel hat. Natürlich neben der Prüfung der technischen Optionen und Gegebenheiten."
approved_by: alex
approved_on: 2026-12-03
approval_quote: "ja Freigabe"
---

# Briefing (`ROADMAP #106`, Approved R3): Beschleunigung & Vorladen von Zielpfad-Vorschau und Ähnliche-Titel-Suche im Film-Assistenten (Ansatz 3)

## Freigabe-Zitate (Alex)

- Ansatzwahl (Ansatz 3 + Auftrag für internen Plan-Review): `Alex: „Ja, Ansatz 3. Bitte Umsetzungsplan ausarbeiten und den internen Reviewer drüber gucken lassen. Und ruhig dem sagen, dass der Ansatz auch noch nicht hundertprozentig feststeht, aber im Moment der sinnvollste ist, aber er sagen soll, wenn er irgendwelche Zweifel hat. Natürlich neben der Prüfung der technischen Optionen und Gegebenheiten.“` (2026-12-03)
- Plan- & Gate-A2-Freigabe (Klasse B, `--worker-model standard`): `Alex: „ja Freigabe“` (2026-12-03)
- Interner Plan-Review (`8a264120-f91c-4866-b8a4-5c30b550832b`): Runde 1 `REVISE` → Runde 2 `REVISE` → Runde 3 `VERDICT: APPROVE` (0 offene Einwände). *(Hinweis: Nach Parallel-Merge von `#105` `12ce3d1` auf `main` wurde die Nummerierung kollisionsfrei auf `ROADMAP #106` und Cache-Busting `?v=138` inkl. Anpassung von `tests/frontend/av1_smart_conversion.test.js` nachgezogen.)*

## Ausgangslage & Problemursache

Beim Verarbeiten von Filmen im Film-Assistenten (`gui/static/js/film_wizard.js`) dauert Schritt 4 („Übersicht“) — sichtbar an `Zielpfad: Wird berechnet...`, gesperrtem Button `Jetzt final verarbeiten` und verzögerter Box `Ähnliche Titel` — spürbar lange, insbesondere wenn im Hintergrund bereits ein Verarbeitungs-Job (`ffmpeg`, `rsync`, `rclone`) auf dem NAS läuft:

1. **Tausende ungecachte Dateisystem-Syscalls & NFO-Reads pro Vorschau (`gui/core/similar_titles.py`, `gui/api/queue_api.py:378–402`):**
   - `handle_api_preview_process()` ruft synchron nacheinander `find_movie_folders_by_id()` und `find_similar_movie_folders_by_name()` auf.
   - Beide durchlaufen unabhängig voneinander `_iter_candidate_folders(category_root)` (doppelter Walk mit `os.listdir`, `os.path.isdir`, `os.path.isfile` auf jedem Filmordner).
   - Stufe 1 (`find_movie_folders_by_id`) ruft zusätzlich für **jeden einzelnen Filmordner** `_resolve_movie_nfo()` (mehrere `os.path.isfile` + `find_primary_nfo` mit erneutem `os.listdir`) sowie `read_nfo_metadata()` (`open()` + `read()` + `ET.fromstring()`) ohne jeden Zwischenspeicher auf. Wenn `ffmpeg`/`rsync` parallel große Videodateien schreibt, verdrängt das den OS-Page-Cache für kleine `.nfo`-Dateien und erzwingt hunderte bis tausende konkurrierende HDD-Kopfbewegungen.
2. **Später Abrufzeitpunkt & unnötig großer Preview-Body im Film-Assistenten (`gui/static/js/film_wizard.js:1419–1530, 2398–2405`):**
   - `POST /api/preview_process` wird erst beim Betreten von Schritt 4 (`goToStep(4)`) gestartet, obwohl Projekt, gewählter Film (`provider`, `movie_id`), finalisierter Titel/Jahr aus Schritt 2 und Standard-Zielkategorie bereits beim Eintritt in Schritt 3 („Artwork“) vollständig feststehen.
   - Zudem schickt `loadStep4Preview()` bislang das volle `buildMovieBasePayload()` inklusive etwaiger `artwork_overrides` (bis zu 15 MB Base64-Bilddaten bei Custom-Uploads) an `/api/preview_process`, obwohl das Backend `artwork_overrides` dort überhaupt nicht auswertet.

## Strategische Abwägung aus dem internen Review

1. **Keine UI-Entkopplung von `Zielpfad`/`Jetzt final verarbeiten` und `similar_existing` in Schritt 4:**
   Würde der Start-Button in Schritt 4 freigeschaltet, *bevor* `similar_existing` geladen ist, ginge genau bei langsamem NAS der Schutzzweck von `#91` (*„Diesen Film hast du schon auf dem NAS“*) verloren (Klick vor Aufpoppen der Duplikat-Warnung + Layout-Springen). Die Vorschau bleibt daher bewusst atomar.
2. **Kurzes Snapshot-Fenster (`_SNAPSHOT_TTL_S = 2.0` s) + Lazy-NFO-Read:**
   Ein kurzes 2-Sekunden-Snapshot-Fenster eliminiert den Doppel-Walk innerhalb desselben `/api/preview_process`-Aufrufs (`< 1 ms` Abstand zwischen Stufe 1 und Stufe 2) und schnelles Doppelklicken über SMB, hält aber das Zeitfenster für externe In-Place-NFO-Edits minimal. Durch Lazy-NFO-Reads in Stufe 1 werden bei `manual`/`ofdb`-Filmen oder reinen Namenssuchen selbst beim Kaltstart **0** `.nfo`-Dateien geöffnet.
3. **Verbleibende Grenze von reinem Ansatz 3 (transparent benannt):**
   Nur beim **allerersten TMDb-Film nach einem Container-Start/-Update**, *falls* Schritt 3 sofort (< 1 s) übersprungen wird, muss der NFO-Cache einmalig kalt vom NAS aufgebaut werden; alle weiteren Filme im laufenden Container bedienen die NFO-IDs direkt aus dem RAM (ohne schlafende NAS-Platten im Leerlauf durch Boot-Scans aufzuwecken). Und `/api/estimate-conversion` (15-s-`ffmpeg`-Testkonvertierung) wird bewusst **nicht** nach Schritt 3 vorgezogen, um laufende Hintergrund-Jobs nicht auszubremsen.

---

## Architekturentscheidungen (ADRs)

### ADR 1 — Ein-Pass-`os.scandir`-Strukturindex, Lazy-NFO-Cache mit Inode-Signatur & Single-Flight in `gui/core/similar_titles.py`
- **Entscheidung:**
  - Einführung eines internen, Thread-sicheren Strukturindex `_get_category_index(category_root: str) -> list[_FolderIndexEntry]` sowie eines Lazy-NFO-Metadaten-Caches `_nfo_id_cache` in `gui/core/similar_titles.py`. Die öffentlichen Signaturen und Rückgabewerte von `find_movie_folders_by_id()` und `find_similar_movie_folders_by_name()` bleiben zu 100 % unverändert.
  - **Sortierte, fehlertolerante Ein-Pass-Verzeichnisanalyse via `os.scandir`:**
    - Alle `os.scandir`-Durchläufe (auf `category_root`, Ebene 1 und ggf. Ebene-2-Filmordnern) sortieren ihre `DirEntry`-Elemente nach `entry.name` (Parität zu `sorted(os.listdir(...))`) und sichern `os.scandir(...)`, `entry.is_dir()`, `entry.is_file()` und `entry.stat()` jeweils einzeln mit `try/except OSError` + `log_message(...)` ab (defekte Symlinks oder unlesbare Unterordner brechen den Scan niemals ab).
    - **Exakte Verhaltensparität bei Blattordner-Erkennung vs. primärer NFO-Auflösung:**
      - *Blattordner-Erkennung (Unterdrückung der Ebene-2-Traversierung):* Verwendet weiterhin exakt `VIDEO_EXTENSIONS` (`gui.core.film_normalize`) + `.nfo` (`entry.is_file()`). Enthält ein Ebene-1-Ordner weder ein solches Video noch eine `.nfo`-Datei, gilt er als Genre-Ordner (bleibt selbst als Kandidat in der Liste erhalten und seine sichtbaren Unterordner bilden Ebene 2).
      - *Primäre NFO-Auflösung pro Kandidatenordner (`_resolve_movie_nfo_from_entries`):* Ermittelt den `nfo_path` direkt aus den bereits per `os.scandir` gelesenen sichtbaren Dateinamen des Ordners ohne zweites `os.listdir`, unter Verwendung des 9er-Sets `_PRIMARY_NFO_VIDEO_EXTENSIONS = {'.mkv', '.mp4', '.avi', '.m4v', '.ts', '.mov', '.wmv', '.webm', '.m2ts'}` (`gui/core/health.py:317`) und exakt derselben Prioritätsreihenfolge wie bisher:
        1. `"movie.nfo"` (exakte Schreibweise),
        2. `f"{raw_folder_name}.nfo"`,
        3. `f"{clean_folder_name}.nfo"` (falls abweichend und nicht leer),
        4. Fallback exakt wie `find_primary_nfo(..., is_movie=True)`: existiert unter den sichtbaren Dateien genau 1 Video aus `_PRIMARY_NFO_VIDEO_EXTENSIONS`, dann `<videostem>.nfo` (exakt), sonst erstes `.nfo` mit `name.lower() == "movie.nfo"`, sonst `None`.
  - **Zweistufiger Struktur-Cache + Generation-gesichertes Single-Flight:**
    - **Single-Flight pro `(start_gen, norm_root)`:** `_get_category_index` liest unter `_cache_lock` `start_gen = _index_generation` und `norm_root = os.path.abspath(category_root)` und dedupliziert parallele Scans derselben Generation über `_inflight_scans[(start_gen, norm_root)]` mit `threading.Event` (analog `_probe_file_single_flight` in `gui/api/project_api.py:1550–1573`). `event.set()` und das Entfernen aus `_inflight_scans` stehen garantiert im `finally:`-Block; ein fertiggestellter Snapshot wird **nur** in `_category_snapshots` eingetragen, wenn `_index_generation == start_gen` noch gilt (kein Überschreiben nach paralleler Invalidierung!).
    - **Stufe B — Inkrementeller Ordner-Strukturcache (`_folder_entry_cache`, Obergrenze `20.000` Einträge mit FIFO-Kappung):**
      Speichert pro Ordnerpfad `(dir_mtime_ns, dir_ino)`, `is_leaf_movie`, vorberechnetes `(cleaned_title, frozenset(meaningful_tokens))`, `nfo_path` sowie bei Genre-Ordnern deren direkte Unterordnernamen. Solange `(st_mtime_ns, st_ino)` eines Filmordners unverändert ist, entfällt `os.scandir(movie_dir)` komplett.
    - **Stufe A — Kurzlebiger Kategorie-Snapshot (`_category_snapshots`, `_SNAPSHOT_TTL_S = 2.0` s):**
      Speichert pro `norm_root` die fertige Kandidatenliste samt `built_at` (`time.monotonic()`), `generation = start_gen`, `root_sig = (st_mtime_ns, st_ino)` von `category_root` und `genre_sigs: dict[str, tuple[int, int]]` aller Ebene-1-Genre-Ordner. Innerhalb von `2.0` s wird bei identischem `_index_generation`, `root_sig` und `genre_sigs` sofort die gecachte Kandidatenliste geliefert.
  - **Lazy-NFO-Metadaten-Cache mit Inode-Signatur (`_nfo_id_cache`, Obergrenze `20.000` Einträge):**
    - `_get_category_index` öffnet **keine** `.nfo`-Dateien. Dadurch lesen `find_similar_movie_folders_by_name()` (Stufe 2) sowie Aufrufe mit `provider not in ALLOWED_MOVIE_ID_PROVIDERS` (`manual`, `ofdb`, `mediathek`, leere `movie_id`) auch beim Kaltstart **0** `.nfo`-Dateien und erzeugen keine NFO-Warnlogs auf ausgeschlossenen Ordnern.
    - Erst in `find_movie_folders_by_id()` wird für nicht per `_is_excluded(...)` ausgeschlossene Kandidaten mit `nfo_path` über `_load_cached_nfo_id(nfo_path, rel_path)` geprüft:
      - `os.stat(nfo_path)` liefert `nfo_sig = (st.st_mtime_ns, st.st_size, st.st_ino)`. Schlägt `os.stat(nfo_path)` fehl (`OSError`, z. B. Datei zwischenzeitlich verschwunden oder keine Leserechte), wird das **nicht** dauerhaft in `_nfo_id_cache` gespeichert, sondern wie bisher (`gui/core/similar_titles.py:352–355`) über `⚠️ [Ähnliche Titel] NFO leer oder nicht lesbar: {nfo_path}` protokolliert und der Ordner übersprungen.
      - Bei Cache-Miss wird `read_nfo_metadata(nfo_path)` aufgerufen und `(nfo_sig, mw_provider, mw_showid, nfo_outcome)` in `_nfo_id_cache[nfo_path]` abgelegt (`nfo_outcome` aus `{"ok", "empty", "missing_id", "non_whitelisted"}`).
      - Sowohl bei Cache-Miss als auch bei Cache-Hit gibt `find_movie_folders_by_id()` für `"empty"`, `"missing_id"` und `"non_whitelisted"` exakt dieselben `log_message(...)`-Hinweise aus wie bisher (`gui/core/similar_titles.py:354, 361, 365–368`), sodass `AK6` und `AK19` deterministisch erhalten bleiben.

### ADR 2 — Vollständige Cache-Invalidierung auf allen NAS-Schreibpfaden & `unittest`-sichere Test-Isolation
- **Entscheidung:**
  - `gui/core/similar_titles.py` exportiert:
    1. `invalidate_similar_titles_cache()` — erhöht unter `_cache_lock` `_index_generation` und leert `_category_snapshots` (sodass sofort die exakte `(st_mtime_ns, st_size, st_ino)`-Prüfung aus `_folder_entry_cache` / `_nfo_id_cache` greift, ohne unveränderte Nachbar-Ordner/NFOs neu einzulesen).
    2. `clear_similar_titles_cache()` — erhöht `_index_generation` und leert `_category_snapshots`, `_folder_entry_cache` und `_nfo_id_cache` vollständig.
  - **Aufrufstellen für `invalidate_similar_titles_cache()` (jeweils fehlertolerant gekapselt):**
    - `gui/workers/processor.py`: sowohl im `try ... finally:` von `process_worker(params)` (`Z. 977–981`, deckt auch direkte `process_worker`-Aufrufe in Tests ab) als auch im `finally:`-Block von `job_queue_worker()` (`Z. 3848–3853`).
    - `gui/api/nas_renamer_api.py`: nach erfolgreichem `apply_renames` in `handle_api_nas_renamer_apply` (`Z. 70–71`) und nach `rollback_renames` in `handle_api_nas_renamer_rollback` (`Z. 88–89`).
    - `gui/api/nas_api.py`: in `handle_api_resolve_duplicate` (`Z. 513`), `handle_api_nas_resolve_duplicate_global` (`Z. 645`), `handle_api_health_fix` (`Z. 802`), `handle_api_fsk_batch_apply` (`Z. 1563`), `handle_api_structure_fix_apply` (`Z. 2063`) sowie im **`finally:`-Block des Hintergrund-Threads `_run()`** in `handle_api_normalize_films_apply` (`Z. 2237–2240`, **nicht** im äußeren HTTP-Wrapper!).
  - **`unittest`- & `pytest`-sichere Test-Isolation:**
    - `tests/conftest.py` ruft vor und nach jedem Test defensiv über `sys.modules.get("gui.core.similar_titles")` `clear_similar_titles_cache()` auf.
    - Da `python3 -m unittest` im Gate-A2-Worker-Container `tests/conftest.py` **nicht** lädt, rufen `TestSimilarTitlesHint.setUp()` (`tests/test_similar_titles_hint.py`) und `TestSimilarTitlesCache.setUp()` (`tests/test_similar_titles_cache.py`) zusätzlich direkt `clear_similar_titles_cache()` auf.
    - In `tests/test_similar_titles_hint.py:114` (`test_ak1_stage1_id_match_and_nfo_variants`) ruft jeder Subtest zu Beginn `clear_similar_titles_cache()` auf, damit alle drei NFO-Dateinamensvarianten im selben Ordner unabhängig von der 4-ms-Linux-Clock-Auflösung echt geprüft werden (keinerlei Testumgebungs-Erkennung im Produktivcode!).

### ADR 3 — Stilles Ein-Slot-Vorladen in Schritt 3, In-Flight-Joining & volle State-Parität in `gui/static/js/film_wizard.js`
- **Entscheidung:**
  - **Schlanker Preview-Request-Body (`buildPreviewRequestPayload`):**
    - `POST /api/preview_process` sendet sowohl beim Prefetch in Schritt 3 als auch in `loadStep4Preview()` eine flache Kopie von `buildMovieBasePayload()` **ohne `artwork_overrides`** (`const { artwork_overrides: _omitArtwork, ...previewRequestBody } = basePayload;`). `buildMovieBasePayload()` selbst und `buildProcessPayload()` (`POST /api/process`) behalten `artwork_overrides` vollständig unverändert!
  - **Deterministischer Preview-Cache-Key (`computePreviewCacheKey`):**
    - Berechnet einen Schlüssel über alle preview-relevanten Felder: `media_type`, `project_name`, `movie_name`, `movie_id`, `provider`, `copy_to_nas`, `copy_to_pcloud`, `destination_id`, `nas_destination_id`, `pcloud_destination_id`, `nfo_overrides?.movie?.year || ""`.
  - **Strikte Ein-Slot-Prefetch-Semantik (`prefetchedPreview`):**
    - **Ausschließlich `prefetchStep4Preview()`** (aufgerufen beim Eintritt in Schritt 3 in `goToStep(3)` `Z. 2398–2401`, sofern `currentProjectName && selectedMovie && fetchFn` wahr sind) legt einen Eintrag `const entry = { session: sessionSeq, key: previewKey, promise: null, resolved: null }` an; hält `prefetchedPreview` bereits exakt dieselbe `(sessionSeq, previewKey)`, kehrt `prefetchStep4Preview()` sofort zurück ohne einen zweiten Request zu starten.
    - `prefetchStep4Preview()` fängt sämtliche Fehler intern ab (niemals `UnhandledPromiseRejection` in Schritt 3!) und löst `entry.promise` deterministisch auf ein Status-Envelope auf:
      1. `{ status: "ok", data }` genau dann, wenn `res && res.ok && data && typeof data === "object" && !data.error && typeof data.destination === "string" && Array.isArray(data.renames)` gilt (`if (prefetchedPreview === entry) entry.resolved = data`);
      2. `{ status: "invalid" }`, wenn `res && res.ok && (!data || !data.error)` zwar HTTP 200 liefert, aber kein vollständiges Preview-Objekt ist (z. B. generische `{}`-Mocks in bestehenden Step-3-Artwork-Tests) — räumt per Instanz-Guard `if (prefetchedPreview === entry) prefetchedPreview = null` auf;
      3. `{ status: "error", error: Error(...) }` bei `!res || !res.ok`, `data.error` oder geworfener Exception — räumt ebenfalls per Instanz-Guard `if (prefetchedPreview === entry) prefetchedPreview = null` auf und zeigt in Schritt 3 **keinen** Fehler-Banner.
  - **Übernahme, In-Flight-Joining & Optionswechsel in Schritt 4 (`loadStep4Preview({ force = false } = {})`, `Z. 1419`):**
    - Bei `force === true` wird `prefetchedPreview = null` gesetzt und immer ein frischer `fetchFn("/api/preview_process", ...)` ausgeführt.
    - **Alle vier Ziel-Options-Listener in Schritt 4** (`optCopyNas`, `optCopyPcloud`, `optNasDest`, `optPcloudDest` in `gui/static/js/film_wizard.js:3252–3279`) sowie der Retry-Button (`showError(..., () => loadStep4Preview({ force: true }))`) rufen `loadStep4Preview({ force: true })` auf!
    - Beim regulären Eintritt in Schritt 4 (`goToStep(4)` -> `loadStep4Preview()`, also `force === false`) gilt bei passendem `matchedPrefetch` (`prefetchedPreview && prefetchedPreview.session === reqSession && prefetchedPreview.key === previewKey`):
      - `prefetchedPreview = null` (einmalige Entnahme).
      - Ist `matchedPrefetch.resolved` bereits vorhanden (`status: "ok"`), überspringt `loadStep4Preview()` den Netzwerk-Call und durchläuft **exakt dieselbe Abschluss-Pipeline** (`film_wizard.js:1474–1508`): `snapshotPreviewCheckboxState()` vorab & danach, `moveExistingNfoToJunk`, `applyResultGroupState` (`renames`/`subs`/`junk`), `renderPreviewData`, `renderExistingNfoNote`, `currentPreviewPayload = basePayload` (**mit aktuellen `artwork_overrides` aus Schritt 3!**), `hasValidPreview = true`, Zurücksetzen von `queueCurrentError === "Vorschau fehlgeschlagen"`, `updateExecuteButtonState()`, `lastPreviewVideoFiles = extractVideoFiles(...)` und `refreshSizeEstimate()`.
      - Läuft `matchedPrefetch.promise` noch, wartet `loadStep4Preview()` auf `const outcome = await matchedPrefetch.promise` und prüft **unmittelbar danach** (vor jedem Fallback-Fetch oder Rendern) den Stale-Guard `if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;`:
        - bei `outcome.status === "ok"`: rendert `outcome.data` über dieselbe Abschluss-Pipeline;
        - bei `outcome.status === "invalid"`: fällt nahtlos auf den regulären Live-`fetchFn("/api/preview_process", ...)` zurück;
        - bei `outcome.status === "error"`: wirft `throw outcome.error` direkt in den regulären `catch (err)`-Block von `loadStep4Preview()`.
  - **Lückenloser Reset von `prefetchedPreview`:**
    - `prefetchedPreview = null` wird zentral zurückgesetzt in `resetCurrentMovieState()` (`Z. 2833`), `selectMovieInWizard()` (`Z. 2603`), `open()` (`Z. 2953`), `loadQueueItemAt()` (`Z. 2856`), `close()` (`Z. 3005`) sowie beim Verlassen von Schritt 4 (`goToStep` bei `currentStep === 4 && nextStepNum !== 4`, `Z. 2365`).
  - **Synchrones Cache-Busting auf `?v=138` & Anpassung der `#105`-Versionsprüfung:**
    - Erhöhung von `?v=137` auf `?v=138` in `gui/static/index.html` (`style.css?v=138`, `app.js?v=138`; **`utilities.css?v=1` in Zeile 13 bleibt unverändert auf `1`!**), allen 12 relativen Imports in `gui/static/app.js` und allen 3 relativen Imports in `gui/static/js/film_wizard.js`.
    - In `tests/frontend/av1_smart_conversion.test.js:354–371` (`AK5`) wird die hartcodierte Prüfung `?v=137` auf `Number(ver) >= 137` + synchronen Gleichlauf über `index.html`, `app.js` (12 Imports) und `film_wizard.js` (3 Imports) umgestellt (`#movie-option-convert` `checked` und `utilities.css?v=1` bleiben erhalten).

### ADR 4 — Teststrategie & Gate-A2-Zuschnitt (`--worker-model standard`)
- **Erlaubte Dateien (`--allowed-paths`):**
  `gui/core/similar_titles.py,gui/workers/processor.py,gui/api/nas_api.py,gui/api/nas_renamer_api.py,gui/static/js/film_wizard.js,gui/static/app.js,gui/static/index.html,tests/conftest.py,tests/test_similar_titles_hint.py,tests/test_similar_titles_cache.py,tests/frontend/av1_smart_conversion.test.js,tests/frontend/film_wizard_prefetch.test.js,ROADMAP.md`
- **Container-Testkommando (`--test-cmd`, alle 7 Python-Dateien sind reine `unittest.TestCase`-Suiten ohne `import pytest`; `tests/test_similar_titles_cache.py` darf zwingend kein `pytest` importieren):**
  `FLASK_SECRET_KEY=test-secret python3 -m unittest tests/test_similar_titles_hint.py tests/test_similar_titles_cache.py tests/test_movie_processing_fixes.py tests/test_nas_structure_fix.py tests/test_fsk_batch.py tests/test_film_normalize.py tests/test_nfo_and_series_folder_fixes.py && npm run test:frontend`

## Akzeptanzkriterien

- **AK1 (Ein-Pass-Strukturindex, Lazy-NFO-Read & Cache-Treffer):** Es prüft, dass (a) bei `manual`/`ofdb`-Providern sowie bei `find_similar_movie_folders_by_name()` `read_nfo_metadata` **0-mal** aufgerufen wird, (b) ein TMDb-Vorschau-Aufruf jede relevante NFO-Datei beim Kaltstart höchstens einmal liest und bei Folgeaufrufen für unveränderte Ordner/NFOs `read_nfo_metadata` **0-mal** erneut aufruft, und (c) das 9er-Video-Extension-Set inkl. `.webm`/`.m2ts` bei `<videostem>.nfo` exakt wie `find_primary_nfo` aufgelöst wird.
- **AK2 (Konsistenz, `(mtime_ns, size, ino)`-Prüfung, `os.stat`-Fehlertoleranz & Invalidierungspfade):** Es prüft, dass (a) neue/gelöschte Ordner auf Ebene 1 und in Genre-Ordnern auf Ebene 2 sofort erkannt werden, (b) nach `invalidate_similar_titles_cache()` (sowie nach `process_worker` / NAS-Fix-Pfaden) eine geänderte oder atomar per `os.replace` gleich groß ersetzte NFO sofort den neuen Treffer liefert, während unveränderte Nachbar-NFOs ungeöffnet bleiben, (c) ein `OSError` bei `os.stat(nfo_path)` nicht gecacht wird und die `NFO leer oder nicht lesbar`-Warnung schreibt, und (d) alle bestehenden Fälle `AK1–AK19` inkl. Log-Ausgaben in `tests/test_similar_titles_hint.py` grün laufen.
- **AK3 (Generation-gesichertes Single-Flight im Backend):** Es prüft, dass parallele Aufrufe auf denselben `category_root` denselben Scan teilen und eine parallele `invalidate_similar_titles_cache()`-Ausführung verhindert, dass ein veralteter Scan im Snapshot-Cache landet.
- **AK4 (Step-3-Prefetch ohne `artwork_overrides`, Step-4-Sofortübernahme & voller `/api/process`-Payload):** Es prüft im Film-Assistenten, dass `goToStep(3)` `POST /api/preview_process` still ohne `artwork_overrides` vorlädt (und bei identischem `(sessionSeq, key)` nicht doppelt startet), eine anschließende Artwork-Auswahl in Schritt 3 den Prefetch nicht verwirft, `goToStep(4)` das Ergebnis sofort ohne zweiten `/api/preview_process`-Call übernimmt (inkl. Checkbox-State & `refreshSizeEstimate`) und `executeStep4Process()` anschließend die vollen `artwork_overrides` an `POST /api/process` sendet.
- **AK5 (In-Flight-Joining inkl. Stale-Guard, `{}`-Stub-Fallback, stille Step-3-Fehler & Step-4-Optionswechsel):** Es prüft, dass (a) ein beim schnellen Wechsel `Step 3 -> Step 4` noch laufender Prefetch übernommen statt doppelt gestartet wird (und bei zwischenzeitlichem Optionswechsel/Navigation per Stale-Guard sauber verworfen wird), (b) ein in Schritt 3 fehlgeschlagener Prefetch dort keinen Fehler-Banner zeigt (und per Instanz-Guard keinen neueren Prefetch löscht), beim Beitritt oder späteren Wechsel nach Schritt 4 aber regulär den Step-4-Fehler-Banner samt `Erneut versuchen` (`force: true`) auslöst, (c) ein unvollständiger `{}`-Stub in Schritt 4 sauber live nachlädt und (d) Ziel-Optionswechsel (`optCopyNas`, `optCopyPcloud`, `optNasDest`, `optPcloudDest`) in Schritt 4 weiterhin frisch laden.
- **AK6 (Zukunftssicheres Cache-Busting `>= 138`):** Es prüft in `tests/frontend/film_wizard_prefetch.test.js` (mit `Number(v) >= 138` + Gleichlauf, nicht hart `=== "138"`) und `tests/frontend/av1_smart_conversion.test.js` (`>= 137`), dass `index.html`, alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports synchron auf `?v=138` stehen (`utilities.css?v=1` unverändert) und `npm run test:frontend` komplett grün läuft.
