# Kreativteam Chancen-Rückkanal (`ROADMAP #93` Stufe 2 — Kette 1)

Modus: chancen
Rollen: scout, produktberater, grafiker

## 1. Auftrag & Rahmen

Führe einen rein beratenden **Chancen- & Produkt-Rückkanal (`Modus: chancen`)** für die fertig umgesetzte und technisch bereits abgenommene **Kette 1 des geführten 5-Schritte-Serien- & Doku-Serien-Assistenten (`ROADMAP #93` Stufe 2)** durch.

- **Wichtig:** Kein `advocatus`-Code-Review, kein `ABNAHME: JA/NEIN`, niemals `rechercheur` aufrufen!
- **Schreibziel:** Schreibe **ausschließlich** die Datei `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/rueckkanal.md` (die Rollen-Rohoutputs werden durch `opencode-guarded-run.py --extract-raw-dir docs/sessions/2026-12-21-serien-assistent-93/chancen` automatisch extrahiert — tippe keine `<rolle>.md`-Dateien manuell ab und nimm keinerlei Codeänderungen vor!).

## 2. Verifizierter Projekt- & Umsetzungs-Kontext (alle Pfade innerhalb des Worktrees)

- **Freigegebenes Briefing (`status: approved`):**
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/briefing.md`
- **Vorab-Beratung & End-Review zum Abgleich:**
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/synthese.md`
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/end-head-review-r2.md` (`VERDICT: APPROVE`)
- **Status optionaler Projektdokumente:**
  - `docs/ABLAUFPLAN.md`: existiert im Projekt **nicht**.
  - `docs/designsprache.md`: existiert im Projekt **nicht**; relevante Design-/Theme-Referenz im Projekt ist `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/frontend-trust-redesign-audit.md`.
- **Synthetische, PII-freie Vorher-/Nachher-Screenshots der eigenen App (für `grafiker` / `produktberater` via `read` einsehbar):**
  - Vorher (`#context-series` Alt-Ansicht):
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/ist-context-series-1440px.png`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/ist-context-series-640px.png`
  - Nachher (`#modal-series-wizard` Neu-Ansicht — Schritt 3 Folgen-Tabelle mit Staffel-2+-Schnellweg & Schritt 4 `Folgen-Bilder (16:9)`-Staffel-Raster bei `1440px` und `640px`):
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/neu-series-wizard-step3-1440px.png`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/neu-series-wizard-step4-grid-1440px.png`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/neu-series-wizard-step4-grid-640px.png`
- **Exakte geänderte Produktiv-, Doku- & Testdateien (`main..HEAD` = `c9e8025..eb52364`, ohne gitignorierte Dateien wie `STAND.md` oder `graphify-out/`):**
  - Backend & API:
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/mw_metadata.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/api/search_api.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/api/queue_api.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/workers/processor.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/core/artwork_validators.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/core/nfo_helper.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/core/series_helper.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/core/cleanup.py`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/API.md`
  - Frontend & Roadmap:
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/js/series_wizard.js`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/js/nfo_ui.js`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/js/nfo_editor.js`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/js/film_wizard.js`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/app.js`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/index.html`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/style.css`
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/ROADMAP.md` (`## 93.` aktualisiert, `## 123.` für Bestands-Folgenbilder-Editor angelegt)
    - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/graphify-community-labels.labels`

## 3. Verbindliches Ausgabeformat für `rueckkanal.md`

Gliedere `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/rueckkanal.md` strikt in genau diese drei beratenden Abschnitte (knapp, konkret, alltagsnah für Alex' Serien- & Doku-Serien-Workflow auf NAS/Emby; bereits in Kette 2 oder `ROADMAP #123` geplante Punkte nicht als vermeintliche Lücke doppeln, sondern gezielt auf Mehrwert prüfen):

- `## 1. Stolpersteine für Alltag & Handtest (falls aufgefallen)` (falls keine echten Stolpersteine auffallen: `Keine aufgefallen.`)
- `## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)`
- `## 3. Spätere Ausbaustufen (ROADMAP-Ideen)`
