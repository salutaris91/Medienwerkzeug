# Plan-Review Runde 1 (`ROADMAP #103`)

Reviewer-Subagent: `abd0896d-e3f2-4734-a95d-72017c10b77d` (`03-review-modus.md`)

---

### Plan-Review: `ROADMAP #103` — Rückbau „Witz des Tages“ & „Zitat des Tages“

Geprüft gegen `main` (`4719cb3`) in `/Users/alex/Documents/Medienwerkzeug` sowie gegen die reale Gate-A2-Infrastruktur (`run_agy_worker_a2.sh`, `mechanical_gate.py`, `worker-requirements.txt` und bisherige Container-Testlogs).

#### 1. `[wichtig]` `--test-cmd` in ADR 5 fehlt `FLASK_SECRET_KEY=test-secret` (schreibt `.env` ins Arbeitsverzeichnis) und lädt ungeprüft 51 Dateien ohne `conftest.py`-State-Reset (`gui/main.py:25-30`, `gui/core/persistence.py:388-439`, `tests/conftest.py:5-37`, `ADR 5`)
- Empfehlung: Auf `FLASK_SECRET_KEY=test-secret python3 -m unittest <explizite unittest-Suite inkl. tests/test_remove_jokes_and_quotes.py> && npm run test:frontend` umstellen.

#### 2. `[kosmetisch]` Veralteter Symbolname `wasQueueActiveLastPoll` in `pollQueue()` in ADR 2 (`gui/static/app.js:9563-9605`, `ADR 2`)
- Empfehlung: Auf `prevQueueHadActiveJobs` am Anfang von `renderQueue()` korrigieren.

#### 3. `[kosmetisch]` Verwaiste Beschreibung `"UI-Beiwerk und "` in `API.md:274` (`ADR 4`)
- Empfehlung: `API.md:274` auf `Sichtbarkeits-Toggle für erlaubte Medienpfade.` bereinigen.

#### 4. `[kosmetisch]` Schutzhinweis für `utilities.css?v=1` (`gui/static/index.html:13`, `ADR 1` / `Testfall 5`)
- Empfehlung: Explizit festhalten, dass `utilities.css?v=1` unverändert auf `1` bleibt.

---

VERDICT: REVISE
1. `[wichtig]` `ADR 5` (`--test-cmd`): `FLASK_SECRET_KEY=test-secret` + explizite `unittest`-Suite verwenden.
2. `[kosmetisch]` `ADR 2`: `prevQueueHadActiveJobs` in `renderQueue()` nennen.
3. `[kosmetisch]` `ADR 4`: `API.md:274` mitbereinigen.
4. `[kosmetisch]` `ADR 1` / `Testfall 5`: `utilities.css?v=1` schützen.
