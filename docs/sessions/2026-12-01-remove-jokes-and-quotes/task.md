# Task (`ROADMAP #103`): Vollständiger Rückbau von „Witz des Tages“ & „Zitat des Tages“ (Ansatz B)

## Ziel & Freigabe

Setze `ROADMAP #103` gemäß dem von Alex freigegebenen Briefing (`docs/sessions/2026-12-01-remove-jokes-and-quotes/briefing.md`, Alex: „ja Ansatz B ...“ / „j GO“) vollständig um: restloser End-to-End-Rückbau von **„Witz des Tages“** und **„Zitat des Tages“** in Backend, Frontend, Ressourcen, Tests und Dokumentation.

## Strikt einzuhaltender Dateiscope (`--allowed-paths`)

Fasse **ausschließlich** diese Dateien an (keine anderen Dateien, kein `.env`, keine ungebetenen Refactorings):
- `gui/api/search_api.py`
- `gui/core/helpers.py`
- `gui/core/persistence.py`
- `gui/main.py`
- `gui/resources/jokes.json` (löschen)
- `gui/static/app.js`
- `gui/static/index.html`
- `gui/static/js/film_wizard.js`
- `tests/test_remove_youtube_e1.py`
- `tests/test_migration.py`
- `tests/test_remove_jokes_and_quotes.py` (neu anlegen, `unittest.TestCase`, kein `pytest`-Import!)
- `tests/frontend/roadmap_95_queue_control.test.js`
- `tests/frontend/remove_jokes_and_quotes.test.js` (neu anlegen, `node:test`)
- `API.md`
- `README.md`
- `ROADMAP.md`

## Exakte Umsetzungsschritte

1. **Backend & Ressource entfernen:**
   - `gui/api/search_api.py`: Entferne `@search_api.route('/joke', methods=['GET', 'POST']) def handle_api_joke()` (`Z. 939–947`) und `@search_api.route('/quote', methods=['GET', 'POST']) def handle_api_quote()` inkl. `api.zitat-service.de`-Abruf und `backup_quotes` (`Z. 951–998`). Achte auf keine Trailing Whitespaces am Dateiende.
   - `gui/core/helpers.py`: Entferne `fetch_online_jokes_async()` und `get_random_joke()` (`Z. 982–1032`).
   - `gui/main.py`: Entferne den Startup-Block `# Fetch jokes from online repository asynchronously on startup` (`try: from gui.core.helpers import fetch_online_jokes_async ...`, `Z. 277–284`).
   - `gui/core/persistence.py`: Entferne `"show_jokes": True,` und `"show_quote": True,` aus `DEFAULT_SETTINGS` (`Z. 171–172`). **Wichtig:** Lass `if item.endswith(".json") and item != "jokes.json":` in `migrate_legacy_data()` (`Z. 101–104`) bewusst unverändert bestehen!
   - Lösche `gui/resources/jokes.json` (`rm` / `git rm`).

2. **Frontend & Cache-Busting bereinigen:**
   - `gui/static/app.js`:
     - Entferne `triggerLaunchQuote();` im Startup-Block (`Z. 563`).
     - Entferne `setCheckbox("settings-show-jokes", ...)` und `setCheckbox("settings-show-quote", ...)` in `loadSettings` (`Z. 7278–7279`).
     - Entferne `show_jokes: ...` und `show_quote: ...` im `saveSettings`-Payload (`Z. 8576–8577`).
     - Entferne `if (action === "retry") { knownFinishedJobs.delete(taskId); }` in `runQueueAction` (`Z. 9537–9539`).
     - Entferne am Ende von `renderQueue()` ausschließlich den Joke-Block (`// Check for newly finished jobs to show joke` samt `knownFinishedJobs`- und `isFirstQueuePoll`-Block, `Z. 9937–9964`). **Wichtig:** Der Startseiten-Refresh-Block `prevQueueHadActiveJobs` / `queueCompletionRefreshInFlight` am Anfang von `renderQueue()` (`Z. 9576–9605`) muss vollständig erhalten bleiben!
     - Entferne `let isFirstQueuePoll = true;`, `let knownFinishedJobs = new Set();`, `showJokeModal`, `triggerLaunchJoke`, `triggerLaunchQuote` und `showQuoteModal` (`Z. 10243–10425`).
   - `gui/static/index.html`:
     - Entferne die beiden `.form-group`-Blöcke für `#settings-show-jokes` (`Witz des Tages (Flachwitze)`) und `#settings-show-quote` (`Zitat des Tages`) (`Z. 1644–1660`).
   - **Cache-Busting synchron auf `?v=135` anheben:**
     - `gui/static/index.html`: `style.css?v=135` (`Z. 9`) und `app.js?v=135` (`Z. 2250` bzw. Script-Tag). **`utilities.css?v=1` in `Z. 13` bleibt zwingend unverändert auf `1`!**
     - `gui/static/app.js`: Alle 12 relativen `./js/...?v=134`-Imports in `Z. 1–12` auf `?v=135` aktualisieren (Anzahl = 12 beibehalten).
     - `gui/static/js/film_wizard.js`: Alle 3 relativen `./...?v=134`-Imports in `Z. 1–6` auf `?v=135` aktualisieren.

3. **Bestehende Tests anpassen & neue Regressionstests anlegen:**
   - `tests/test_remove_youtube_e1.py`: Benenne `test_e1_ak1_removed_modules_routes_imports_and_jokes` in `test_e1_ak1_removed_modules_routes_and_imports` um (oder aktualisiere den Docstring); behalte alle YouTube-Prüfungen (`Z. 86–130`) unverändert bei und entferne nur den Joke-Prüfblock (`Z. 131–148`). Falls `json` in dieser Datei sonst noch gebraucht wird, Import behalten!
   - `tests/test_migration.py`: Ersetze `test_jokes_fallback` (`Z. 166–180`) durch `test_migrate_legacy_data_skips_legacy_jokes_json`, der in `self.app_root` (`TemporaryDirectory`) prüft, dass eine Datei `gui/data/jokes.json` bei `migrate_legacy_data()` **nicht** nach `data/jokes.json` kopiert wird, während reguläre Cache-Dateien wie `health_scan_cache.json` kopiert werden.
   - `tests/frontend/roadmap_95_queue_control.test.js` (`AK7.2`, `Z. 257–322`): Entferne `isFirstQueuePoll = false;` in `Z. 275` (`env.run(\`renderQueue(${JSON.stringify(jobs)})\`)`) und ersetze die beiden `knownFinishedJobs.has("j-cancelled")`-Zeilen am Ende (`Z. 318–321`) durch den Klick auf `.queue-retry-btn` samt Assertion auf `env.fetchCalls` (`url === '/api/queue/retry'` und `JSON.parse(opts.body).task_id === 'j-cancelled'`). Alle übrigen Assertions in `AK7.2` bleiben unverändert!
   - `tests/test_remove_jokes_and_quotes.py` (neu, reines `unittest`, alle temporären Dateien via `tempfile.TemporaryDirectory()`, kein `pytest`-Import):
     - Prüft AK1–AK3: `GET` & `POST` auf `/api/joke` und `/api/quote` liefern `404` (mit gesetzter CSRF-Cookie/Header-Prüfung bzw. `url_map`-Prüfung, damit `POST` echt `404` und nicht `403` liefert!); keine `/api/joke`- oder `/api/quote`-Regel in `app.url_map`; `gui/resources/jokes.json` existiert nicht; `!hasattr(helpers, "fetch_online_jokes_async")` und `!hasattr(helpers, "get_random_joke")`; `gui/main.py` enthält kein `fetch_online_jokes_async`; `"show_jokes"` und `"show_quote"` fehlen in `DEFAULT_SETTINGS`; `load_settings()` lädt eine temporäre `settings.json` mit `{"show_jokes": True, "show_quote": True, "inbox_dir": "/tmp/in"}` ohne Exception.
   - `tests/frontend/remove_jokes_and_quotes.test.js` (neu, `node:test` + `node:assert/strict`):
     - Prüft AK4–AK5: `index.html` enthält weder `settings-show-jokes` noch `settings-show-quote`; `app.js` enthält weder `showJokeModal`, `showQuoteModal`, `triggerLaunchJoke`, `triggerLaunchQuote`, `knownFinishedJobs`, `isFirstQueuePoll` noch `/api/joke` oder `/api/quote`, enthält aber weiterhin `prevQueueHadActiveJobs`; Cache-Busting `Number(v) >= 135` konsistent über `index.html` (`style.css` + `app.js`), alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports, während `utilities.css?v=1` erhalten bleibt.

4. **Dokumentation & Roadmap aktualisieren:**
   - `API.md` (`Z. 273–274`): Ändere auf:
     ```markdown
     ### `POST /api/toggle-visibility`
     Sichtbarkeits-Toggle für erlaubte Medienpfade.
     ```
   - `README.md`:
     - Entferne Punkt `14. **Witz des Tages (Flachwitze):** ...` (`Z. 263`) und nummeriere die nachfolgenden Punkte `15.` bis `22.` lückenlos auf `14.` bis `21.` um.
     - Entferne im Projektstruktur-Baum (`Z. 291–292`) die beiden Zeilen `├── resources/` und `│   └── jokes.json`.
     - Ändere unter „Mit welchen Diensten das Tool spricht“ (`Z. 386–387`) die beiden Zeilen `* api.github.com, raw.githubusercontent.com ...` und `* api.zitat-service.de ...` zu einer einzigen Zeile:
       `* \`api.github.com\` – Versions-/Update-Prüfung`
   - `ROADMAP.md`: Ergänze am Ende einen neuen Abschnitt `## 103. Vollständiger Rückbau von „Witz des Tages“ & „Zitat des Tages“ (Ansatz B)` mit Status `- [x] **Status:** erledigt (2026-12-01, Branch \`feat/remove-jokes-and-quotes-103\`)` und kurzer Zusammenfassung der entfernten Routen, Popups, Settings und Doku-Stellen.

## Was ausdrücklich NICHT angefasst werden darf
- Keine Änderungen an `urllib.parse.quote`-Aufrufen oder Anführungszeichen-Parsern.
- Keine Änderungen an historischen Dokumenten (`VERLAUF.md`, frühere `ROADMAP`-Einträge, `docs/sessions/**`, `docs/frontend-trust-redesign-audit.md`).
- Keine Trailing Whitespaces einbauen (Pre-Commit-Hook prüft strikt!).
