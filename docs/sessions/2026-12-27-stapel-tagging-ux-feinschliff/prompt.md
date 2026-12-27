# Kreativteam-Beratung (`Modus: beratung`) — Stapel-Tagging UX-Feinschliff

## 1. Modus, Rollen & strikte Grenzen

- **Modus:** `Modus: beratung` (reine Produkt-, UX- & Risiko-Vorabberatung vor dem technischen Bauplan).
- **Zu konsultierende Rollen (genau diese 3):** `produktberater`, `grafiker`, `advocatus`.
- **NICHT aufrufen:** `rechercheur` (im Headless-Betrieb verboten/auto-reject), `scout` (nicht angefordert — Alex wünscht gezielten Feinschliff seiner 7 Handtest-Punkte).
- **Stresstest:** `nein` (kein komplexer Architektur-Fork, sondern fokussierter Frontend-UX-Feinschliff).
- **Wichtige Scope-Grenze (Explizite Entscheidung von Alex, 26.12.2026):**
  - Diese Beratung betrifft **ausschließlich den reinen Frontend-UX-Feinschliff** des bestehenden Stapel-Tagging-Dialogs und der Werkzeug-Karte (7 konkrete Handtest-Wünsche unten).
  - **NICHT Teil dieser Runde:** Das gezielte *Entfernen/Löschen* von Tags (Backend + Umschalter) folgt als eigener, separater Folge-Schritt (Weg 1) und soll hier bewusst **nicht** konzipiert oder vermischt werden (höchstens ein 1-Satz-Hinweis, falls ein Layout-Detail den späteren Umschalter nicht verbauen sollte).
- **Keine Code-Änderungen, kein `briefing.md`, kein Raten von `Erlaubte Dateien`.** Den technischen Bauplan schreibt der Host-Agent anschließend direkt am Code.

## 2. Aufgabe & Ausgangslage (Alex' 7 Handtest-Wünsche nach `v164`)

Nach dem Live-Handtest von `v164` auf dem NAS (26.12.2026) wünscht sich Alex folgenden UX-Feinschliff am Stapel-Tagging (reines Frontend, keine Backend-Änderungen):

1. **Smarte Vorauswahl (Option 1):** Solange noch kein einzelner Titel manuell an-/abgehakt wurde, folgt die Vorauswahl automatisch den FSK- & Genre-Filtern (kein unnötiger gelber Warnbalken beim normalen Filtern); manuelle Einzel-Haken & Titelsuche bleiben geschützt.
2. **Werkzeug-Karte neu gewichten:** *„Stapel-Tagging starten…“* prominent als Hauptknopf nach vorn, *„Familien-Check…“* sekundär dahinter, *„Profile verwalten…“* dezent (aktuell stehen die Knöpfe umgekehrt: *Verwalten* links, *Familien-Check* Mitte, *Stapel-Vorschau öffnen* rechts).
3. **Klarere 2-Schritte-Führung („Mini-Wizard“) statt technischem *Bereich/Kategorie*:**
   - Links klar nummeriert: *1. Welche Filme oder Serien durchsuchen?* → *2. Welches Tag ergänzen?* → prominenter Start-Knopf *„Vorschau berechnen“*.
   - Rechts im Leerzustand: große, klare 1-2-3-Anleitung statt des winzigen grauen Einzeilers.
4. **„Tags jetzt anwenden“ sichtbar deaktivieren:** Echter `:disabled`-Stil (ausgegraut, kein leuchtender Türkis-Gradient vor der Vorschau); erst nach gültiger Vorschau mit `>= 1` gewähltem Titel leuchtend aktiv mit dynamischem Zähler (*„X Titel jetzt taggen“*).
5. **Zähler beruhigen:** Die 4 bunten `0`-Pillen im Leerzustand komplett ausblenden; nach Vorschau als schlichte Text-Statuszeile ohne `0`-Einträge (statt button-ähnlicher Kapseln).
6. **Additiv-/NFO-Hinweis hinter `ⓘ`-Knopf** (spart Platz links, per Klick aufklappbar, z. B. natives `<details>`/`<summary>`).
7. **„Schnell-Tags“ klarer benennen oder ausdünnen:** Statt „Schnell-Tags“ verständlicher *„Favoriten-Tags (1-Klick-Knöpfe)“* inkl. 1-Satz-Erklärung — und bewerten, ob sie überall einheitlich umbenannt werden sollen (Stapel-Dialog, Tag-Verwaltung, Film-/Serien-Assistent, Einstellungen) und wie präsent sie im Stapel-Dialog sein sollten (da Emby-Autocomplete bereits greift).

## 3. Verifizierte Codebase-Fakten & Projekt-Kontext (strikt innerhalb des Worktrees)

- **Worktree-Wurzel:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish`
- **Optionale Projekt-Dateien:**
  - `docs/designsprache.md`: **existiert nicht** (bitte nicht suchen).
  - `docs/ABLAUFPLAN.md`: **existiert nicht** (bitte nicht suchen).
  - Eigene App-Screenshots: **vorab keine aufgenommen** (kein laufender Server mit synthetischen Daten gestartet; HTML/CSS-Struktur liegt direkt im Worktree vor).
- **Markt- & UX-Dossier:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/marktrecherche.md`
- **Relevante bestehende Dateien (verifiziert):**
  - Werkzeug-Karte (`#widget-tags-batch`, Z. 1195), Einstellungen Schnell-Tags (Z. 1490–1511), Stapel-Modal (`#modal-tags-batch-preview`, Z. 2686): `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/gui/static/index.html`
  - Stapel-Logik, Filtertrichter, Kinder-Vorausschluss (`KIDS_DEFAULT_EXCLUDED_GENRES`), `selIds`, `renderView()`, `setCounts()`, `runPreview()`, `runApply()`: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/gui/static/js/tags_batch_ui.js`
  - Tag-Modal / Schnell-Tags im Wizard: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/gui/static/js/tags_modal_ui.js`
  - Tag-Verwaltungsdialog (`#modal-tags-manage`): `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/gui/static/js/tags_manage_ui.js`
  - Einstellungen Tag-UI: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/gui/static/js/tags_settings_ui.js`
  - Styles inkl. 5 Themes (`body.theme-deep-space`, `body.theme-nordic-slate`, `body.theme-amber-warmth`, `body.theme-apple-black`, `body.theme-superfood-light`), Tag-Status-Tokens (`--tag-chip-*`, `--tag-status-{info,ok,warn,err}-*`, Z. 6442–6446), Stapel-Modal-CSS (Z. 6510–6586) und `.btn-primary` (Z. 630–651, aktuell komplett ohne `:disabled`-Stil!): `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/gui/static/style.css`
- **Bisheriges Auswahl-Verhalten in `tags_batch_ui.js`:**
  - `runPreview()` setzt `selIds` (bei `profile_gap`: nur nach Kinder-Vorausschluss sichtbare `will_add`-Titel; bei anderen Scopes: alle `will_add`-Titel).
  - Jeder spätere Filterwechsel (`status`, `mediaType`, `fsk`, `query`, Genre-Chips, `btnKidsPreset`, Reset) ruft nur `renderView()` auf, ohne `selIds` anzupassen → zeigt dann `#tags-batch-hidden-selected-warn` mit *„Nur sichtbare behalten“*.
  - `#btn-tags-batch-preview` liegt aktuell unten im Modal-Footer (`.mw-tb-ft`) neben *Schließen* und `#btn-tags-batch-apply`.
  - `#tags-batch-counters` rendert permanent 4 `.mw-tb-badge`-Pillen mit `0`-Werten im Leerzustand.
  - `#tags-batch-asymmetry-note` steht dauerhaft ausgeklappt links zwischen Tag-Auswahl und Filterbox.

## 4. Konkrete Beratungsfragen an die Rollen

Bitte prüft diese gezielten Feinschliff-Fragen (ohne Over-Engineering, Alltagsnutzer ohne Technik-Jargon):

1. **Smarte Vorauswahl (Punkt 1 — `produktberater` & `advocatus`):**
   - Welche Filter sollen im automatischen Modus (`selectionManual === false`) die Vorauswahl live mitführen (FSK, Genre-Chips, Kinder-Vorausschluss, Typ, Status, Reset) — und wie stellen wir sicher, dass **Titelsuche** und **manuelle Einzel-Haken** (sowie Klicks auf *Alle sichtbaren wählen* / *Sichtbare abwählen* / Blockwechsel per Pager) niemals überraschend überschrieben werden?
   - Was passiert, wenn im automatischen Modus per Titelsuche gesucht wird (versteckt andere ausgewählte Titel): Soll dann ein ruhiger Such-Hinweis statt eines Alarm-Gelbbalkens erscheinen, oder genau der Warnbalken, oder die Titelsuche nur beim Anwenden schützen? Wo lauern Fehl-Tagging-Fallen?
2. **2-Schritte-Mini-Wizard & Button-Hierarchie (Punkte 2, 3, 4 — `produktberater` & `grafiker`):**
   - Wie sollten Schritt 1 (*Welche Filme oder Serien durchsuchen?*), Schritt 2 (*Welches Tag ergänzen?* — bzw. Wegfall/Zusammenfassung im Familien-Check) und der Start-Knopf *„Vorschau berechnen“* im linken Bereich angeordnet werden?
   - Wo gehört *„Vorschau berechnen“* hin — direkt unter Schritt 2 links (und im Footer dann nur *Schließen* + *„X Titel jetzt taggen“*), oder im Footer belassen? Wie vermeiden wir doppelte Knöpfe und machen den Wechsel von „erst Vorschau berechnen“ zu „jetzt X Titel taggen“ sofort klar?
   - Wie sieht der große, ruhige 1-2-3-Leerzustand rechts idealerweise aus (auch für den Familien-Check-Einstieg), und wie gestalten wir `:disabled` für *„Tags jetzt anwenden“* über alle 5 Themes + `forced-colors` WCAG-AA-sicher?
3. **Ruhige Statuszeile, `ⓘ`-Aufklapphinweis & Favoriten-Tags (Punkte 5, 6, 7 — alle 3 Rollen):**
   - Wie formatieren wir die schlichte Text-Statuszeile nach der Vorschau (ohne `0`-Einträge, gute Lesbarkeit für Fehler/Vorgemerkt/Ohne FSK ohne Button-Look)?
   - Wie platzieren wir den `ⓘ`-Aufklapphinweis (`<details>`/`<summary>`) platzsparend links, ohne dass wichtige Hinweise (additiv, Rücknahme derzeit in Emby, NFO-Unterschied Film/Serie) komplett unsichtbar wirken?
   - Zu Punkt 7: Einheitliche Umbenennung zu *„Favoriten-Tags (1-Klick-Knöpfe)“* inkl. 1-Satz-Erklärung in der gesamten App (Stapel, Verwaltung, Assistent, Einstellungen) vs. nur im Stapel — und wie zurückhaltend sollten Favoriten-Tags im Stapel-Dialog erscheinen, wenn welche angelegt sind vs. wenn keine angelegt sind?
4. **Zukunftskompatibilität (1 Satz, kein Konzept):** Passt das vorgeschlagene 2-Schritte-Layout links später problemlos zu einem optionalen Umschalter *Ergänzen / Entfernen* (Weg-1-Folgeschritt), ohne das Layout wieder umbauen zu müssen?

## 5. Ergebnisformat & Abschlussregeln

- **Erwartete Zieldatei (exakter absoluter Pfad):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/synthese.md`
- **Rohoutputs (`produktberater.md`, `grafiker.md`, `advocatus.md`):** Werden mechanisch vom Wrapper (`--extract-raw-dir`) extrahiert — bitte **nicht** manuell abtippen oder selbst schreiben.
- **Inhalt von `synthese.md`:**
  - Kernthesen je Rolle (mit klarem Rollen-Tag `[produktberater]`, `[grafiker]`, `[advocatus]`),
  - Einigkeit,
  - Dissens (echte Zielkonflikte niemals glattbügeln),
  - Pflichtabschnitt `## Offene Fragen & Prüfhinweise für den Bauplan` getrennt in:
    - `(a)` max. 3–4 priorisierte Richtungsfragen an Alex (oder explizit `Keine.`, wenn alle Entscheidungen klar sind),
    - `(b)` konkrete Code-Prüfaufträge für den Host-Agenten (z. B. betroffene Tests, CSS-Kaskade, Theme-Kontrast),
  - Executive Recommendation (Empfehlung, Kurzbegründung, Trade-off/Risiko).
- **Informationsbedarf (Exit 11):** Nur falls eine Rolle ohne einen entscheidungsrelevanten Fakt oder einen synthetischen UI-Screenshot raten müsste, schreibe **ausschließlich** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/informationsbedarf.md` mit `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` (je mit Rollen-Tag) und stoppe.
- **Strenge Pfadgrenze:** Nur Dateien unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish` lesen oder schreiben; keine Code-Änderungen; keine Entscheidungen stellvertretend für Alex treffen.
