---
kind: plan
status: approved
roadmap_item: "103"
session: 2026-12-01-remove-jokes-and-quotes
fp1_approved_by: alex
fp1_approved_on: 2026-12-01
fp1_approval_quote: "ja Ansatz B, Mach gerne den Plan und lass den internen Reviewer drüber schauenb, insbeosndere im Hinblick auf Querverweise"
approved_by: alex
approved_on: 2026-12-01
approval_quote: "j GO"
---

# Briefing & Approved ADR-Plan (`ROADMAP #103`): Vollständiger Rückbau von „Witz des Tages“ & „Zitat des Tages“ (Ansatz B)

## Freigaben (Alex-Zitate)

- Ansatz-Entscheidung (2026-12-01): „ja Ansatz B, Mach gerne den Plan und lass den internen Reviewer drüber schauenb, insbeosndere im Hinblick auf Querverweise“
- Plan- & Gate-A2-Freigabe (2026-12-01): „j GO“
- Interner Plan-Review: Runde 1 `VERDICT: REVISE` (4 Punkte eingearbeitet) → Runde 2 `VERDICT: APPROVE — Keine Einwände.`

## Zusammenfassung

Vollständige End-to-End-Entfernung der beiden spielerischen Popups **„Witz des Tages“** (Job-Abschluss-Modal, GitHub-Startup-Abruf, `gui/resources/jokes.json`, `/api/joke`) und **„Zitat des Tages“** (App-Start-Modal, externer Abruf gegen `api.zitat-service.de`, `/api/quote`) inklusive ihrer Einstellungs-Checkboxen, Default-Settings, verwaisten Queue-Tracking-Variablen (`knownFinishedJobs`, `isFirstQueuePoll`), Alt-Tests und Dokumentationsstellen.

## Architekturentscheidungen (ADRs)

### ADR 1 — Vollständiger End-to-End-Rückbau in Backend, Frontend & Ressourcen
- **Backend:**
  - `gui/api/search_api.py` (`Z. 939–998`): Entfernen von `GET|POST /api/joke` (`handle_api_joke`) und `GET|POST /api/quote` (`handle_api_quote` inkl. `api.zitat-service.de`-Abruf und `backup_quotes`) → beide Routen liefern regulär HTTP `404`.
  - `gui/core/helpers.py` (`Z. 982–1032`): Entfernen von `fetch_online_jokes_async()` und `get_random_joke()`.
  - `gui/main.py` (`Z. 277–284`): Entfernen des asynchronen Startup-Abrufs `fetch_online_jokes_async()`.
  - `gui/resources/jokes.json`: Datei löschen.
- **Frontend & Cache-Busting:**
  - `gui/static/app.js`: Entfernen von `triggerLaunchQuote()` (`Z. 563`), `setCheckbox("settings-show-jokes" / "settings-show-quote")` (`Z. 7278–7279`), den Save-Feldern `show_jokes` / `show_quote` (`Z. 8576–8577`) sowie `showJokeModal`, `triggerLaunchJoke`, `triggerLaunchQuote` und `showQuoteModal` (`Z. 10246–10425`).
  - `gui/static/index.html` (`Z. 1644–1660`): Entfernen der beiden `.form-group`-Blöcke für `#settings-show-jokes` und `#settings-show-quote`.
  - Synchrones Cache-Busting auf `?v=135` in `gui/static/index.html` (`style.css?v=135`, `app.js?v=135`; `utilities.css?v=1` in `Z. 13` bleibt unverändert auf `1`), allen 12 relativen ES-Modul-Imports in `gui/static/app.js` und allen 3 relativen Imports in `gui/static/js/film_wizard.js`.

### ADR 2 — Mitentfernung der verwaisten Queue-Tracking-Variablen `knownFinishedJobs` & `isFirstQueuePoll`
- Entfernen von `knownFinishedJobs.delete(taskId)` in `runQueueAction` (`gui/static/app.js:9537–9539`), des Joke-Abschlussblocks am Ende von `renderQueue()` (`gui/static/app.js:9937–9964`) und der Modulvariablen (`gui/static/app.js:10243–10244`).
- Der Startseiten-Edge-Trigger `prevQueueHadActiveJobs` / `queueCompletionRefreshInFlight` am Anfang von `renderQueue()` (`gui/static/app.js:9576–9605`) bleibt vollständig erhalten.
- In `tests/frontend/roadmap_95_queue_control.test.js` (`AK7.2`, `Z. 257–322`) wird nur der `isFirstQueuePoll`/`knownFinishedJobs`-Teil durch die direkte Prüfung des `/api/queue/retry`-POSTs ersetzt; alle Status-, Escaping- und Button-Assertions bleiben erhalten.

### ADR 3 — Migrationsfreie Settings-Kompatibilität für Bestandsinstallationen
- Entfernen von `"show_jokes": True` und `"show_quote": True` aus `DEFAULT_SETTINGS` in `gui/core/persistence.py` (`Z. 171–172`).
- Die Filterbedingung `item != "jokes.json"` in `migrate_legacy_data()` (`gui/core/persistence.py:101–104`) bleibt erhalten, damit Altdaten-Migrationen keine alte `gui/data/jokes.json` nach `data/` kopieren.
- Bestehende `data/settings.json`-Dateien mit Legacy-Keys `"show_jokes"`/`"show_quote"` laden und speichern ohne Schreib-Migration fehlerfrei weiter.

### ADR 4 — Bereinigung aller Test- & Doku-Querverweise plus Negativ-Regressionstests
- `tests/test_remove_youtube_e1.py` (`Z. 84–149`): YouTube-Rückbau-Prüfungen (`Z. 86–130`) behalten; den Joke-Block (`Z. 131–148`) entfernen.
- `tests/test_migration.py` (`Z. 166–180`): `test_jokes_fallback` ersetzen durch Prüfung, dass `migrate_legacy_data()` eine alte `gui/data/jokes.json` nicht nach `data/jokes.json` kopiert.
- Neue Regressionstests: `tests/test_remove_jokes_and_quotes.py` (`unittest`) und `tests/frontend/remove_jokes_and_quotes.test.js` (`node:test`).
- `API.md` (`Z. 273–274`): Überschrift auf ``### `POST /api/toggle-visibility` `` und Beschreibung auf `Sichtbarkeits-Toggle für erlaubte Medienpfade.` ändern.
- `README.md`: Punkt `14. Witz des Tages` (`Z. 263`) streichen und `15.–22.` auf `14.–21.` umnummerieren; `resources/` + `jokes.json` aus dem Strukturbaum (`Z. 291–292`) entfernen; unter „Mit welchen Diensten das Tool spricht“ (`Z. 386–387`) `raw.githubusercontent.com` und `api.zitat-service.de` streichen, sodass `* api.github.com – Versions-/Update-Prüfung` steht.
- `ROADMAP.md`: Abschnitt `## 103.` als `[x] erledigt` ergänzen.

### ADR 5 — Gate-A2-Zuschnitt (`--worker-model light`)
- Erlaubte Dateien: `gui/api/search_api.py,gui/core/helpers.py,gui/core/persistence.py,gui/main.py,gui/resources/**,gui/static/app.js,gui/static/index.html,gui/static/js/film_wizard.js,tests/test_remove_youtube_e1.py,tests/test_migration.py,tests/test_remove_jokes_and_quotes.py,tests/frontend/roadmap_95_queue_control.test.js,tests/frontend/remove_jokes_and_quotes.test.js,API.md,README.md,ROADMAP.md`

## Akzeptanzkriterien

- **AK1:** `GET /api/joke`, `POST /api/joke`, `GET /api/quote` und `POST /api/quote` liefern jeweils HTTP `404` und stehen weder in `app.url_map` noch in `API.md`.
- **AK2:** `gui/resources/jokes.json` ist gelöscht, `gui.core.helpers` besitzt weder `fetch_online_jokes_async` noch `get_random_joke`, und `gui/main.py` enthält keinen Joke-Startup-Abruf mehr.
- **AK3:** `DEFAULT_SETTINGS` enthält weder `"show_jokes"` noch `"show_quote"`, `load_settings()` lädt bestehende `settings.json`-Dateien mit diesen Alt-Keys fehlerfrei, und `migrate_legacy_data()` kopiert `gui/data/jokes.json` weiterhin nicht nach `data/jokes.json`.
- **AK4:** `gui/static/index.html` ist frei von `#settings-show-jokes` und `#settings-show-quote`; `gui/static/app.js` enthält weder `showJokeModal`, `showQuoteModal`, `triggerLaunchJoke`, `triggerLaunchQuote`, `knownFinishedJobs`, `isFirstQueuePoll` noch `/api/joke` oder `/api/quote`, während `prevQueueHadActiveJobs` am Anfang von `renderQueue()` erhalten bleibt.
- **AK5:** Cache-Busting steht über `gui/static/index.html` (`style.css?v=135`, `app.js?v=135`, bei unverändertem `utilities.css?v=1`), alle 12 relativen Imports in `gui/static/app.js` und alle 3 relativen Imports in `gui/static/js/film_wizard.js` synchron auf `?v=135` (`>= 135`), und alle Frontend-Tests inkl. `roadmap_95_queue_control.test.js` laufen grün.
