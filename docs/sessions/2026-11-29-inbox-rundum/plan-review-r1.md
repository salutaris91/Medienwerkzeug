# Interner Plan-Review (Runde 1): „Rundum-Verbesserung & Straffziehen der Smart Inbox"

Geprüft wurden `briefing.md`, `ALEX_ZUSAMMENFASSUNG.md`, `AGENTS.md`, sämtliche Beratungs-Rohoutputs (`scout.md`, `grafiker.md`, `produktberater.md`, `advocatus.md`, `synthese.md`) sowie der echte Produktiv- und Testcode im Worktree `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum`.

---

## Kurzabgleich der Querschnittspflichten

- **Session-Abgleich:** Die Dissense D1–D6 aus `synthese.md` sowie Alex' FP1-Entscheidungen (`F1=1b`, `F2=2a`, `F3=Ja`, `F4=Ja`, `F5=5a`) und der `Dockerfile`-Single-Process-Nachweis sind in `briefing.md` sauber abgebildet. Einzelne Detail-Sicherheitsauflagen aus `advocatus.md` (§3.1/3.2 Episoden-Thumb-Kollision, R12 `force=1` vs. Disk-Cache, R15 Escaping-Check) sind im Briefing noch zu ungenau gefasst (siehe Findings #7, #8, #10).
- **Quellen, Referenzen & Lizenzen:** Vollständig und lizenzsauber (keine neuen Drittpakete, UI-Vorbilder klar als konzeptionelle Inspiration abgegrenzt, bestehende MIT-Lucide-SVGs benannt).
- **Alex-Zusammenfassung:** Inhaltlich konsistent mit `briefing.md` und kompakt (24 Zeilen, ≤ 1 Bildschirmseite); lediglich zwei kleine Fachbegriffe sollten sprachlich geglättet werden (siehe Finding #9).
- **Code- & Datei-Scope-Gegenprobe:** Es liegen **2 `[kritisch]`-Blocker** und **6 `[wichtig]`-Mängel** vor → **`VERDICT: REVISE`**.

---

## Urteil & Findings (Runde 1)

VERDICT: REVISE
1. [kritisch] `gui/static/js/film_wizard.js` fehlt in `Erlaubte Dateien:` von E1 (`briefing.md` Z. 72) und E3 (`briefing.md` Z. 88): `film_wizard.js` Z. 1–6 enthält 3 `?v=`-Imports, deren Synchronität mit `index.html` von `roadmap_94_live_search.test.js:696`, `roadmap_95_queue_control.test.js:402` und `roadmap_97_folder_picker_sync.test.js:631` hart geprüft wird → `gui/static/js/film_wizard.js` in E1 und E3 ergänzen.
2. [kritisch] E2 (`briefing.md` Z. 57 `E2-AK3`, Z. 81, Z. 104 `ADR-02`) übersieht zwei brechende Bestandstests in `tests/test_inbox_group_files.py` (`test_ak6_single_video_folder_job_execution` Z. 1063–1116 und `test_ak8_lanterns_group_job_no_nfo_collision_end_to_end` Z. 1207–1298) UND widerspricht der echten Aufrufreihenfolge in `gui/workers/processor.py` (`_finalize_job` Z. 2180 läuft *vor* `update_job(..., status="done")` in Z. 4466) → beide Testanpassungen explizit beauftragen und Status-/Self-Exclusion-Bedingung (`exclude_task_id`) in `E2-AK3`/`ADR-02` präzisieren.
3. [wichtig] `API.md` fehlt in `Erlaubte Dateien:` von E1 (`briefing.md` Z. 72) und E3 (`briefing.md` Z. 88), obwohl `GET /api/inbox/analyze` (`API.md` Z. 122–148) neue Query-Parameter und Response-Felder erhält → `API.md` in E1 und E3 aufnehmen.
4. [wichtig] `tests/test_roadmap_94_live_search.py` (Z. 49–50, 235–240; nicht im E1-Scope) erwartet `get_inbox_suggestions() -> list` und setzt `_inbox_cache = []`; außerdem wertet `gui/core/utils.py:18` `DATA_DIR` zur Importzeit aus → in E1 festschreiben, dass `get_inbox_suggestions()` weiterhin `list[dict]` liefert und `inbox_codec_cache.json` dynamisch über `gui.core.persistence.get_data_dir_path()` aufgelöst wird.
5. [wichtig] `briefing.md` Z. 131 übersieht `tests/frontend/film_queue.test.js` Z. 978 (`#smart-inbox-sort-bar` muss `flex-wrap: nowrap` behalten) → Filter-Chips + `#smart-inbox-search` in E3 als eigene Geschwister-Zeile `#smart-inbox-filter-bar` oberhalb von `#smart-inbox-sort-bar` im selben Eltern-Container spezifizieren.
6. [wichtig] Symmetrie-Lücken in `E3-AK1` / `ADR-04` (`briefing.md` Z. 59, 116): `executeSeriesWorkflow` (`app.js` Z. 4550) prüft bei Gruppenstarts keine laufenden Ordner-Jobs ohne `job.files`, `.smart-inbox-group-row` (`app.js` Z. 2622, 13990) ignoriert `activeProjectsProcessing`, und eine Status-Priorität bei Mehrfach-Jobs fehlt → alle drei Punkte in `E3-AK1`/`ADR-04` ergänzen.
7. [wichtig] Lücken im E1-2-Phasen-Vertrag (`briefing.md` Z. 51–53): `phase=full` im 6-s-Polling nur bei `codecs_complete === false` nachziehen, `force=1`-Semantik gegenüber `inbox_codec_cache.json` klären, `_post_profile_logic` in `gui/api/system_api.py:230` mit-invalidieren und verwaiste `relpath`-Einträge aus `inbox_codec_cache.json` bereinigen.
8. [wichtig] Detail-Fallstricke in `E2-AK1` (`briefing.md` Z. 55) und `E3-AK2(c)` (`briefing.md` Z. 60): Vorab im `inbox_root` liegende fremde `{clean_title}-thumb.jpg` nicht adoptieren und Ziel-Thumb nicht via `move_with_fallback` (`processor.py:505`) überschreiben; in `app.js` die 11er-Konstante `INBOX_VIDEO_EXT_RE` inkl. `.m4v` (`app.js:232`) beibehalten statt `.m4v` auf 10 Endungen zu kürzen.
9. [kosmetisch] `ALEX_ZUSAMMENFASSUNG.md` Z. 7 und Z. 15: „Kaltstart", „Video-Codec-Prüfung" und ``(`done`)`` in reine Alltagssprache glätten.
10. [kosmetisch] `briefing.md` Z. 27 (`ffprobe` nutzt bereits `max_workers=5`, blockiert aber den Request ohne Disk-Cache) präzisieren und in E3 einen expliziten Escaping-Halbsatz gemäß `advocatus R15` ergänzen.
