# Plan-Review Runde 2 (`ROADMAP #105`)

Reviewer-Subagent: `8a264120-f91c-4866-b8a4-5c30b550832b` (`03-review-modus.md`)

---

## Prüfung von Revision R2 (`ROADMAP #105`)

Alle 8 Einwände aus Runde 1 (inkl. `_SNAPSHOT_TTL_S = 2.0` s, Lazy-NFO-Cache mit `(st_mtime_ns, st_size, st_ino)`, 9er-Extension-Set `_PRIMARY_NFO_VIDEO_EXTENSIONS`, `(start_gen, norm_root)`-Single-Flight, korrigierte Invalidierungsstellen samt `_run()`-`finally:` in `handle_api_normalize_films_apply`, `{ force: true }` auf den Step-4-Options-Listenern sowie `inbox_split_project.test.js` in `--allowed-paths`) sind sauber und vollständig gegen `main` (`3c004a2`) eingearbeitet. Sämtliche Zeilen- und Funktionsreferenzen in ADR 1–3 stimmen exakt mit dem Ist-Code überein.

Bei der Verifikation des neu ergänzten `--test-cmd` in ADR 4 gegen das echte `tests/`-Verzeichnis ist jedoch **ein kritischer Dateinamen-Fehler** aufgefallen, an dem der Gate-A2-Testlauf hart abbrechen würde, plus zwei kleine kosmetische Absicherungen:

### Findings (nach Schwere sortiert)

1. **`[kritisch]` ADR 4 (`--test-cmd`) — `tests/test_nas_renamer.py` existiert im Repository nicht (`ModuleNotFoundError`):**
   - Korrektur: `--test-cmd` ändern auf:
     `FLASK_SECRET_KEY=test-secret python3 -m unittest tests/test_similar_titles_hint.py tests/test_similar_titles_cache.py tests/test_movie_processing_fixes.py tests/test_nas_structure_fix.py tests/test_fsk_batch.py tests/test_film_normalize.py tests/test_nfo_and_series_folder_fixes.py && npm run test:frontend`
   - Zusätzlich explizit ergänzen, dass `tests/test_similar_titles_cache.py` als `unittest.TestCase` **ohne `import pytest`** geschrieben werden muss.

2. **`[kosmetisch]` ADR 3 (`gui/static/js/film_wizard.js`, `prefetchedPreview` Race-Leitplanken):**
   - Instanz-Identität beim Selbst-Löschen (`if (prefetchedPreview === entry) prefetchedPreview = null`), Deduplizierung bei identischem `(sessionSeq, key)` in `prefetchStep4Preview()` sowie Stale-Guard `if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;` direkt nach `await matchedPrefetch.promise`.

3. **`[kosmetisch]` ADR 1 (`gui/core/similar_titles.py`, `_load_cached_nfo_id` bei `os.stat`-Fehler):**
   - `OSError` bei `os.stat(nfo_path)` nicht dauerhaft in `_nfo_id_cache` cachen, sondern wie bisher über `⚠️ [Ähnliche Titel] NFO leer oder nicht lesbar: {nfo_path}` protokollieren und überspringen.

---

### Abschlussurteil

VERDICT: REVISE

1. `[kritisch]` ADR 4 (`--test-cmd`): Nicht-existente Datei `tests/test_nas_renamer.py` durch echte `unittest`-Dateien ersetzen und `unittest.TestCase` ohne `import pytest` für `tests/test_similar_titles_cache.py` festschreiben.
2. `[kosmetisch]` ADR 3 (`gui/static/js/film_wizard.js`): Instanz-Guard `if (prefetchedPreview === entry)` beim Selbst-Löschen, Deduplizierung bei identischem `(sessionSeq, key)` sowie Stale-Guard direkt nach `await matchedPrefetch.promise` ergänzen.
3. `[kosmetisch]` ADR 1 (`gui/core/similar_titles.py`): `OSError` bei `os.stat(nfo_path)` in `_load_cached_nfo_id` nicht cachen und mit bestehender Log-Parität behandeln.
