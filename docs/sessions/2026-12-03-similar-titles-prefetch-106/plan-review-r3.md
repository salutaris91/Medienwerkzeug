# Plan-Review Runde 3 (`ROADMAP #105`)

Reviewer-Subagent: `8a264120-f91c-4866-b8a4-5c30b550832b` (`03-review-modus.md`)

---

## Abschließende Prüfung von Revision R3 (`ROADMAP #105`)

Keine offenen Befunde mehr. Alle kritischen, wichtigen und kosmetischen Punkte aus den Runden 1 und 2 sind vollständig, konsistent und kollisionsfrei gegen den Ist-Code (`main` auf `3c004a2`) in Revision R3 eingearbeitet:

- **ADR 1 (`gui/core/similar_titles.py`):** Ein-Pass-`os.scandir` mit deterministischer Sortierung, `OSError`-Absicherung, exakter Trennung zwischen Blattordner-Erkennung (`VIDEO_EXTENSIONS` + `.nfo`) und NFO-Auflösung (`_PRIMARY_NFO_VIDEO_EXTENSIONS` inkl. `.webm`/`.m2ts`), `(start_gen, norm_root)`-gesichertem Single-Flight, kurzem `2.0`-s-Snapshot-Fenster sowie Lazy-NFO-Cache mit `(st_mtime_ns, st_size, st_ino)`-Signatur und voller Log-/Fehler-Parität (inkl. Nicht-Cachen bei `os.stat`-`OSError`).
- **ADR 2 (`processor.py`, `nas_api.py`, `nas_renamer_api.py`, `conftest.py`):** Alle relevanten NAS-Schreibpfade (einschließlich `process_worker`, `job_queue_worker`, `handle_api_nas_resolve_duplicate_global`, `handle_api_fsk_batch_apply` und dem `finally:`-Block des Hintergrund-Threads `_run()` in `handle_api_normalize_films_apply`) sowie die `unittest`- und `pytest`-kompatible Test-Isolation via `clear_similar_titles_cache()` sind vollständig abgedeckt.
- **ADR 3 (`gui/static/js/film_wizard.js`, Cache-Busting `?v=137`):** Ein-Slot-Prefetch mit `(sessionSeq, previewKey)`-Deduplizierung, `prefetchedPreview === entry`-Instanz-Guard, Stale-Guard unmittelbar nach `await matchedPrefetch.promise`, `{ force: true }` auf den vier Step-4-Ziel-Options-Listenern und Retry-Button, schlankem Preview-Body ohne `artwork_overrides` bei vollem Erhalt im `/api/process`-Payload sowie zukunftssicherem Versions-Check (`>= 136` bzw. `>= 137`).
- **ADR 4 (`--allowed-paths` & `--test-cmd`):** Alle 13 Pfade in `--allowed-paths` und alle 7 Python-Testdateien im `--test-cmd` sind konsistent, real vorhanden (bzw. neu anzulegen) und ohne `pytest`-Abhängigkeit mit `python3 -m unittest` ausführbar.

VERDICT: APPROVE

Keine offenen Einwände (0 `[kritisch]`, 0 `[wichtig]`, 0 `[kosmetisch]`).
