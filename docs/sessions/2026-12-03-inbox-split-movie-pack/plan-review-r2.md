# Plan-Review Runde 2 (`ROADMAP #104`)

Reviewer-Subagent: `5ddc5a47-9315-4c2f-9c0a-fa952900bd6f` (`03-review-modus.md`)

---

### Plan-Review Runde 2 (`ROADMAP #104` — Option A)

Keine relevanten Probleme oder offenen Kollisionen mehr gefunden. Alle 6 Befunde aus Runde 1 sind vollständig, konsistent und kollisionsfrei in `docs/sessions/2026-12-03-inbox-split-movie-pack/briefing.md` (`Z. 33–130`), `docs/sessions/2026-12-03-inbox-split-movie-pack/task.md` (`Z. 7–88`) und dem geplanten Gate-A2-Aufruf umgesetzt:

- **Befund #1 (`[kritisch]`, Mock-DOM):** `.btn-toggle-split-panel` wird direkt im `itemDiv.innerHTML`-Template vor `.btn-delete-smart` ausgegeben und mit `if (splitToggleBtn)`-Guard verdrahtet (`briefing.md:96`, `task.md:70`); `.smart-inbox-split-panel` wird nur aufgeklappt per `document.createElement` + `itemDiv.appendChild` angehängt (`briefing.md:97`, `task.md:71`); `insertBefore`, `parentNode` und `parentElement` stehen auf der expliziten Verbotsliste (`briefing.md:98`, `task.md:67`).
- **Befund #2 (`[kritisch]`, Kriterium-2-Sample-Quarantäne & Fehlerpfad):** `pre_move_sample_reals` wird vor der ersten Dateibewegung über `find_sample_video_files` bestimmt (`briefing.md:51–53`, `task.md:45, 61`), `trash.send_to_trash` ist in einem eigenen `try/except` gekapselt (`briefing.md:60`, `task.md:61`), und `invalidate_inbox_cache()` läuft garantiert im `finally` ab `len(new_projects) >= 1` (`briefing.md:42`, `task.md:58`).
- **Befund #3 (`[wichtig]`, `suggested_query`- & Ein-Wort-Titelschutz):** `query_source_item`-Schnittschutz mit `if sliced:`-Guard für `tv_pattern`/`doku_pattern`/`year_pattern` in `get_inbox_suggestions()` (`briefing.md:86`, `task.md:28–30`) und `stands_alone`-Erweiterung für Ein-Wort-Titel mit Jahreszahl oder `SxxExx` (`briefing.md:75–79`, `task.md:55`) schließen Kollisionen mit `tests/test_inbox_suggestions.py` und `tests/test_movie_processing_fixes.py` sauber aus.
- **Befund #4 (`[wichtig]`, Refresh, Codec-Cache & Kategorie-Filter):** `loadDashboard()` und parallele `loadStatus()`-Aufrufe sind ausgeschlossen, `refreshSmartInbox({ force: false })` schont `inbox_codec_cache.json`, und ein ausblendender Kategorie-Filter (`"tv"` → `"movie"`) wird automatisch auf `"all"` zurückgesetzt (`briefing.md:100–103`, `task.md:73–76`).
- **Befund #5 (`[wichtig]`, Gate-A2-Vertrag & `--test-cmd`):** `briefing.md:1–12, 123–130` erfüllt den `plan_contract.py`-Vertrag vollständig, `--briefing-file` ist im Aufruf eingeplant, der `docs/sessions/`-Schutzhinweis steht in `task.md:9`, und `tests/test_movie_processing_fixes.py` ist im `--test-cmd` enthalten.
- **Befund #6 (`[kosmetisch]`, Queue-Poll-Sperre, Live-Suche & Case-Kollision):** `isSplitting`-Sperre für `.btn-delete-smart`/`.btn-select-smart` ohne falsches Warteschlangen-Badge (`briefing.md:104–105`, `task.md:78–80`), `video_relpaths` in `matchesInboxSearchQuery` (`briefing.md:93`, `task.md:65`) und case-insensitive `_1`/`_2`-Auflösung (`briefing.md:83`, `task.md:56`) sind sauber spezifiziert.

### Verbleibende Restrisiken & nicht ausgeführte Prüfungen
- Da es sich um das Vorab-Review von Plan und Task-Spezifikation vor Start des Gate-A2-Laufs handelt, wurden noch keine Laufzeittests gegen fertigen Produktivcode und keine visuelle Browser-/5-Theme-Prüfung des aufgeklappten `.smart-inbox-split-panel` ausgeführt (folgt durch `--test-cmd` im Gate-A2-Container und die anschließende Host-Verifikation).
- Zwischen der `get_claimed_inbox_top_folders()`-Prüfung (`HTTP 409`) und den `shutil.move`-Operationen verbleibt ohne durchgehenden Queue-Lock über den Dateisystem-Transfer ein theoretisches Millisekunden-TOCTOU-Fenster bei zeitgleichem API-Doppelaufruf; im Einzelplatzbetrieb und mit aktiver Frontend-In-Flight-Sperre (`splittingInboxProjects`) ist dieses Restrisiko vernachlässigbar.

---

VERDICT: APPROVE
Keine offenen Einwände (0 `[kritisch]`, 0 `[wichtig]`, 0 `[kosmetisch]`).
