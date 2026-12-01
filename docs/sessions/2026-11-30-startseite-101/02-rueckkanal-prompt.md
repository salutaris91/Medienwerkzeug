# Rückkanal-Review — ROADMAP #101: Startseite überarbeiten & ent-KI-fizieren (Etappen E1 & E2)

Führe den Rückkanal-Review für die abgeschlossene 2-Etappen-Kette (`ROADMAP #101`) in **Medienwerkzeug** durch.

- **Arbeitsverzeichnis (`--dir`, strikte Sandbox-Grenze):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101` (absolut).
  - **WICHTIG:** Lies und schreibe ausschließlich Dateien unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101`. Leite niemals andere Verzeichnisse ab, greife niemals auf Pfade außerhalb dieses Worktrees zu, lies **nicht** `STAND.md` oder `grafiker.md`, und rufe **niemals** `rechercheur`, `repo-operator` oder `pr-operator` auf!

## Prüfgrundlagen (alle im Worktree vorhanden)

1. **Abgenommenes Briefing:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/briefing.md` (`E1-AK1..E1-AK9`, `E2-AK1..E2-AK9`, `ADR-01..ADR-06`, Alex-Zitate aus FP1 & FP2 `"ja go"`).
2. **Gesamt-Diff `bf23b66..HEAD` (Code, Tests, `ROADMAP.md`, `VERLAUF.md`):**
   `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/_tmp_diff_main_to_head.patch`
3. **Geänderte Dateien im Worktree:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/index.html`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/style.css`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/app.js`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/js/film_wizard.js`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/tests/frontend/cache_busting.test.js`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/tests/frontend/homepage_hygiene_e1.test.js`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/tests/frontend/homepage_library_e2.test.js`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/ROADMAP.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/VERLAUF.md`
4. **Verifizierte Lauf- & Browser-Probe-Fakten vom Host:**
   - **Etappe E1:** Nach Option-B-Freigabe durch Alex lokal zeilenweise geprüft + umgesetzt (`e3b6285`, `12bbb3b`).
   - **Etappe E2:** Über Gate A2 (`gemini-4-neon-high` + `gpt-6`-Reviewer) in Runde 2 mit `APPROVED` abgenommen (`6747776`), ergänzt um einen chirurgischen Nachzug (`bec1284`, `8852edb`) für den Kaltstart-Warmup (`"Lade Speicherdaten..."` einmalig nach `metrics_loading: false` auflösen) und Alt-Konvertierungseinträge ohne Größendaten (`total_files > 0 && size_in_total === 0` zeigt ehrlich `N Dateien konvertiert (ohne Größendaten)` statt `-100.0 %`).
   - **Automatisierte Tests & Scans auf `HEAD` (`8852edb`):**
     - `npm run test:frontend`: `333 / 333` bestanden (`0` Fehler).
     - `pytest -q`: `614 passed, 79 subtests passed` (`0` Fehler).
     - `backdoor_scan.py`: `0` Findings.
     - `scripts/refresh_graphify.sh`: Exit `0` (`0` Label-Konflikte).
   - **Live-5-Theme-Browser-Probe (`http://127.0.0.1:18511/`, `MW_RUNTIME=docker`, `1440×960` & `960×800`):**
     - `0` JS-/Netzwerkfehler beim Laden und bei sequenziellen Interaktionen; Docker-NAS-Badge im Header sichtbar, `#btn-connect-nas` ausgeblendet; exakt `28 px` Abstand zwischen `#card-smart-inbox` und `#card-media-library`; alle Kachel-Status-Badges in allen 5 Themes `>= 4.90:1` Kontrast; `:focus-visible`-Ring auf `<summary id="conversion-summary-toggle">` aktiv; `0 px` horizontaler Overflow bei `960×800`.
     - Zwei dokumentierte Randnotizen aus der Probe: (a) `body.theme-apple-black .btn-primary:hover` hellt auf `#0077ed` auf (`4.32:1` bei weißen Buchstaben im Hover, Ruhezustand `#0071e3` `4.70:1 >= 4.5:1`); (b) bei direkter Komposition von `.status-badge.online` über dem halbtransparenten `.app-header` in `superfood-light` wären es `4.10:1`, real liegt das Header-Badge jedoch in `.status-item` (`background: var(--bg-card)` = `#ffffff`) und erreicht dort `4.90:1 >= 4.5:1`.

## Auftrag

1. Konsultiere **`produktberater`** (Nutzerwert, Treue zu Alex' Entscheidungen Option A + Variante K2 + `"Dein Medienwerkzeug"` + `"Medienbibliothek"` + ruhige graue Frische-Angabe, Vollständigkeit, Chancen/Folgepunkte) und **`advocatus`** (Risiken, Regressionen, XSS-/DOM-Sicherheit, Polling-/Edge-Trigger-Zusammenspiel zwischen E1 und E2, Theme-/A11y-Randfälle). Übergib beiden die exakten Pfade unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101` direkt im Auftrag und weise sie an, ebenfalls **nur** unterhalb dieses Worktrees zu lesen.
2. Archiviere deren ungekürzte Rohoutputs unter:
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/produktberater-rueckkanal.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/advocatus-rueckkanal.md`
3. Schreibe das konsolidierte Ergebnis nach `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/rueckkanal.md` und gliedere es zwingend in:
   - **Findings zuerst** (nach Schweregrad sortiert: `[kritisch]`, `[wichtig]`, `[kosmetisch]`, mit konkreten Datei-/Zeilenangaben und Rollenzuordnung `[advocatus]` / `[produktberater]`).
   - **1. Prüfabschnitt je Etappe (`E1`, `E2`)** gegen `E1-AK1..E1-AK9` und `E2-AK1..E2-AK9`.
   - **2. Wechselwirkungen zwischen Etappen** (`updateHomepageData`, `loadDashboard`, `loadHomeLibrarySummary`, `renderQueue`-Edge-Trigger, `dashboardWarmupRefreshDone`, CSS-Token-/Badge-Kaskade im Gesamt-Diff `bf23b66..HEAD`).
   - **3. Huckepack-Prüfung (`VERLAUF.md`)**.
   - **4. Zurückgestellte Punkte / `ROADMAP.md`-Kandidaten**.
   - **5. Abschließendes Urteil** mit den beiden expliziten Zeilen:
     `ABNAHME: JA` (oder `ABNAHME: NEIN`)
     `VERDICT: APPROVE` (oder `VERDICT: REVISE`)
