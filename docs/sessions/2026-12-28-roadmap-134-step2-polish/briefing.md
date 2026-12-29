---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-29
approval_quote: "Ja, Plan- & Start-Go (Klasse B) für die komplette Kette bis zum PR!"
alex_option_choice: "ROADMAP #134 Nachzug: Doppelte Kopfzeile zusammenlegen (#mw-wizard-provider-badge in kompakte Karte, .mw-wizard-meta-header ausblenden) + schwebendes Plot-Popover (180 ms Hover-Delay + Tastatur-Fokus, nur bei abgeschnittenem 2-Zeilen-Plot, Live-Auswertung nach Sichtbarwerden von Schritt 2 + mouseenter)"
alex_option_date: 2026-12-29
---

# Technisches Briefing: `ROADMAP #134` Nachzug — Vereinte Schritt-2-Kopfzeile & schwebendes Plot-Popover (`?v=174`)

- **Datum:** 2026-12-29
- **Ausgangslage (Live-Handtest `v173` auf `nas-ts`):** Zwei gezielte UX-Feinschliffe für Schritt 2 im Film-/Doku-Assistenten:
  1. Doppelte obere Trefferzeile (`Otto's Eleven (2010) | TMDB` direkt über `Otto's Eleven (2010) | FSK 0 | Komödie | Metadaten bearbeiten ▾`) zu **einer** ruhigen Kopfzeile/Karte zusammenlegen.
  2. Wenn der 2-Zeilen-Plot abgeschnitten ist, beim kurzen Verweilen mit der Maus (`180 ms` Delay) oder per Tastatur-Fokus den vollständigen Plot als ruhiges, im Theme gestyltes **schwebendes Popover** anzeigen (kein natives `title`-Attribut, kein Layout-Sprung, kein Abschneiden, bei kurzen ungekürzten Plots kein Popover).

## 1. Verbindlicher Datei-Scope

- **Geänderte UI-Produktionsdateien (3):**
  1. `gui/static/index.html` (`#mw-wizard-step-2` + synchrones `?v=174`; `utilities.css?v=1` unverändert!)
  2. `gui/static/js/film_wizard.js` (1:1-DOM-Parität in `buildWizardDom()`, Plot-Truncation-Erkennung inkl. Re-Auswertung nach Sichtbarwerden von Schritt 2 + `requestAnimationFrame` + `mouseenter`/`focus`, Popover-Timing/Positionierung/Escape/Cleanup, synchrones `?v=174`)
  3. `gui/static/style.css` (Abschnitt `/* ROADMAP #134: Film-Wizard Step 2 Compact Metadata Preview */` erweitern: vereinte Kopfzeile, Quellen-Badge-Kontrast in `superfood-light`, `.mw-wizard-meta-plot-popover` mit undurchsichtigem `var(--bg-surface)`, Mobile `align-self: flex-start`, `forced-colors: active`)
- **Reiner Cache-Buster-Sync `?v=173` → `?v=174` (6 Produktionsdateien, KEINE funktionale Änderung!):**
  4. `gui/static/app.js` *(ausschließlich `?v=173` → `?v=174`)*
  5. `gui/static/js/nfo_editor.js` *(**STRIKT ausschließlich** `?v=173` → `?v=174` in Zeilen 8–9; `0` Zeilenänderung, `1070 <= 1073`, 7-Dateien-Budget `<= 7105` zwingend wahren!)*
  6. `gui/static/js/nfo_ui.js` *(ausschließlich `?v=173` → `?v=174`)*
  7. `gui/static/js/series_wizard.js` *(ausschließlich `?v=173` → `?v=174`)*
  8. `gui/static/js/tags_batch_ui.js` *(ausschließlich `?v=173` → `?v=174`)*
  9. `gui/static/js/tags_manage_ui.js` *(ausschließlich `?v=173` → `?v=174`)*
  10. `gui/static/js/tags_modal_ui.js` *(ausschließlich `?v=173` → `?v=174`)*
- **Doku & Tests (2):**
  11. `ROADMAP.md` (Abschnitt `## 134.` um den Nachzug `?v=174` ergänzen)
  12. `tests/frontend/roadmap_134_film_wizard_step2_compact.test.js` *(bestehende `#134`-Tests erweitern; **0** andere Alt-Testdateien ändern!)*

## 2. Feinschliff 1: Vereinte Kopfzeile (1:1-DOM-Parität `index.html` ↔ `film_wizard.js`)

In `<section id="mw-wizard-step-2">`:
```html
<div class="mw-wizard-meta-header hidden" aria-hidden="true">
    <span id="mw-wizard-selected-info" class="mw-wizard-selected-info"></span>
</div>
<div id="mw-wizard-duration-check" class="mw-wizard-duration-check hidden" role="status" aria-live="polite"></div>
<div id="mw-wizard-meta-compact-card" class="mw-wizard-meta-compact-card" aria-label="Metadaten-Vorschau">
    <div class="mw-wizard-meta-compact-top">
        <div class="mw-wizard-meta-compact-facts">
            <span id="mw-wizard-meta-compact-title" class="mw-wizard-meta-compact-title"></span>
            <span id="mw-wizard-meta-compact-fsk" class="mw-wizard-meta-compact-pill hidden"></span>
            <button type="button" id="mw-wizard-meta-compact-fsk-missing" class="mw-wizard-meta-compact-pill mw-wizard-meta-compact-pill-warn hidden">FSK fehlt · ergänzen</button>
            <span id="mw-wizard-meta-compact-genres" class="mw-wizard-meta-compact-genres hidden"></span>
        </div>
        <span id="mw-wizard-meta-compact-edit-label" class="mw-wizard-meta-compact-edit-label hidden">Metadaten bearbeiten</span>
        <div class="mw-wizard-meta-compact-actions">
            <span id="mw-wizard-provider-badge" class="mw-wizard-badge"></span>
            <button type="button" id="mw-wizard-meta-toggle-btn" class="btn btn-secondary btn-sm mw-wizard-meta-toggle-btn" aria-expanded="false" aria-controls="mw-wizard-nfo-editor-container">Metadaten bearbeiten ▾</button>
        </div>
    </div>
    <p id="mw-wizard-meta-compact-plot" class="mw-wizard-meta-compact-plot hidden"></p>
    <div id="mw-wizard-meta-plot-popover" class="mw-wizard-meta-plot-popover hidden" role="tooltip" aria-hidden="true"></div>
</div>
<div id="mw-wizard-nfo-editor-container" class="mw-wizard-editor-host"></div>
```

- `.mw-wizard-meta-header` ist dauerhaft `.hidden` (`display: none;`), sodass die doppelte Titelzeile vollständig verschwindet, während `#mw-wizard-selected-info` für abwärtskompatible Aufrufer im DOM bestehen bleibt.
- `#mw-wizard-provider-badge` sitzt in `.mw-wizard-meta-compact-actions` direkt neben `#mw-wizard-meta-toggle-btn` und bleibt damit **sowohl im eingeklappten als auch im aufgeklappten Zustand** (inkl. `TMDB`, `TMDB + OFDB`, `… · Lade Metadaten...`, `Teil-Erfolg`, `Metadaten manuell eintragen`, `Nicht erreichbar`) jederzeit klar sichtbar!
- `cardIdx` und `hostIdx` in `#mw-wizard-step-2` bleiben direkt aufeinanderfolgend (`hostIdx === cardIdx + 1`).
- **CSS-Detail:** `.mw-wizard-meta-header.hidden { display: none; }`, `.mw-wizard-meta-compact-actions { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }`, in `body.theme-superfood-light .mw-wizard-meta-compact-card .mw-wizard-badge { color: var(--primary); }` für WCAG-AA-Kontrast (`>= 4,5:1`), und im Mobile-Block `@media (max-width: 640px)` erhält `.mw-wizard-meta-compact-edit-label { align-self: flex-start; }` (linksbündig statt mittig).

## 3. Feinschliff 2: Schwebendes Plot-Popover (`180 ms` Hover-Delay, Tastatur-Fokus & WCAG 1.4.13)

### Konstanten & State (nutzen injiziertes `setTimeoutFn` / `clearTimeoutFn`):
- `PLOT_POPOVER_OPEN_DELAY_MS = 180`
- `PLOT_POPOVER_CLOSE_DELAY_MS = 120`
- `plotPopoverOpenTimer = null`, `plotPopoverCloseTimer = null`, `plotPopoverOpen = false`, `plotHoverActive = false`, `popoverHoverActive = false`, `plotFocusActive = false`.

### Exakte Truncation-Prüfung (ADR-3 inkl. Alex' Hinweis zu `display: none`!):
- `isMetaCompactPlotTruncated()`:
  - Gibt `false` zurück, wenn `!metaCompactPlot`, `metaEditorExpanded`, `currentStep !== 2`, `metaCompactPlot.classList?.contains("hidden")`, `metaCompactPlot.classList?.contains("is-empty")` oder `!String(metaCompactPlot.textContent || "").trim()`.
  - Prüft `const sh = Number(metaCompactPlot.scrollHeight || 0); const ch = Number(metaCompactPlot.clientHeight || 0); return ch > 0 && sh > ch + 1;`
- `syncMetaCompactPlotTruncation()`:
  - Rechnet `const truncated = isMetaCompactPlotTruncated();`
  - **Niemals** `title`-Attribut setzen (auch sicherheitshalber entfernen, falls vorhanden!).
  - Wenn `truncated`:
    - `metaCompactPlot.classList?.add("is-truncated")`
    - `metaCompactPlot.setAttribute?.("tabindex", "0")`
    - `metaCompactPlot.setAttribute?.("aria-describedby", "mw-wizard-meta-plot-popover")`
  - Wenn `!truncated`:
    - `metaCompactPlot.classList?.remove("is-truncated")`
    - `metaCompactPlot.removeAttribute?.("tabindex")`
    - `metaCompactPlot.removeAttribute?.("aria-describedby")`
    - `hideMetaPlotPopover()` (schließt sofort & räumt Timer ab!)
- `scheduleMetaCompactPlotTruncationSync()` **(entscheidend gegen `scrollHeight === 0` bei noch verstecktem Schritt 2!)**:
  - Ruft sofort `syncMetaCompactPlotTruncation()` auf **und** plant — falls `typeof globalThis.requestAnimationFrame === "function"` — zusätzlich einen `requestAnimationFrame(() => syncMetaCompactPlotTruncation())` (sobald Schritt 2 sichtbar gelayoutet ist).
  - Wird aufgerufen in:
    1. `renderMetaCompactPreview()`
    2. `goToStep(2)` (nachdem `#mw-wizard-step-2` sichtbar geschaltet wurde!)
    3. `syncMetaEditorDisclosure()` (nachdem `.is-expanded` entfernt wurde!)
    4. `window` `resize`-Listener (solange `currentStep === 2` und Modal offen; repositioniert oder schließt zudem ein offenes Popover!).
  - **Zusätzlich direkt live in `mouseenter` und `focus` auf `#mw-wizard-meta-compact-plot`:** Immer zuerst `syncMetaCompactPlotTruncation()` frisch ausführen, bevor entschieden wird, ob das Popover öffnet!

### Öffnen, Positionieren, Hoverable & Schließen:
- `positionMetaPlotPopover()`:
  - Verwendet `position: fixed` (`z-index: 1000015`) direkt relativ zu `metaCompactPlot.getBoundingClientRect()` (defensiv gegen fehlendes `getBoundingClientRect` in `minDom`):
    - Breite: `Math.min(680, Math.max(260, Math.round(anchorRect.width || 560)), Math.max(220, vw - 32))`.
    - Bevorzugt **direkt unter** dem Plot (`top = anchorRect.bottom + 6`); falls unten nicht genug Platz (`spaceBelow < popHeight && spaceAbove > spaceBelow`), sauber nach **oben** flippen (`top = Math.max(12, anchorRect.top - popHeight - 6)`).
    - Horizontal im Viewport klemmen (`left = Math.max(16, Math.min(anchorRect.left, vw - popWidth - 16))`).
- `showMetaPlotPopover()`:
  - Re-prüft `isMetaCompactPlotTruncated()`; setzt `metaPlotPopover.textContent = String(metaCompactPlot.textContent || "").trim()` (100 % XSS-sicher, niemals `innerHTML`!).
  - Entfernt `.hidden`, setzt `aria-hidden="false"`, `plotPopoverOpen = true`, ruft `positionMetaPlotPopover()` auf.
- `hideMetaPlotPopover()`:
  - Löscht `plotPopoverOpenTimer` und `plotPopoverCloseTimer`, setzt `plotPopoverOpen = false`, fügt `.hidden` hinzu, setzt `aria-hidden="true"`.
- **Events:**
  - `metaCompactPlot` `mouseenter`: `plotHoverActive = true`; `clearCloseTimer()`; `syncMetaCompactPlotTruncation()`; wenn `isMetaCompactPlotTruncated()` → `plotPopoverOpenTimer = setTimeoutFn(() => { if (plotHoverActive || plotFocusActive) showMetaPlotPopover(); }, PLOT_POPOVER_OPEN_DELAY_MS)`.
  - `metaCompactPlot` `mouseleave`: `plotHoverActive = false`; `clearOpenTimer()`; falls `!popoverHoverActive && !plotFocusActive` → `scheduleClosePopover(PLOT_POPOVER_CLOSE_DELAY_MS)`.
  - `metaPlotPopover` `mouseenter`: `popoverHoverActive = true`; `clearCloseTimer()`.
  - `metaPlotPopover` `mouseleave`: `popoverHoverActive = false`; falls `!plotHoverActive && !plotFocusActive` → `scheduleClosePopover(PLOT_POPOVER_CLOSE_DELAY_MS)`.
  - `metaCompactPlot` `focus`: `plotFocusActive = true`; `clearCloseTimer()`; `syncMetaCompactPlotTruncation()`; wenn `isMetaCompactPlotTruncated()` → `showMetaPlotPopover()`.
  - `metaCompactPlot` `blur`: `plotFocusActive = false`; `clearOpenTimer()`; falls `!plotHoverActive && !popoverHoverActive` → `hideMetaPlotPopover()`.
  - `handleEscapeKey(event)`: Wenn `isMetaPlotPopoverOpen()` → `preventDefault()`, `stopPropagation()`, `hideMetaPlotPopover()`, `return true` (schließt **nur** das Popover, nicht das Modal!).
  - **Sauberes Aufräumen (`hideMetaPlotPopover()` + Flags zurücksetzen):** bei `syncMetaEditorDisclosure()` (wenn `metaEditorExpanded`), `goToStep()` (wenn `nextStepNum !== 2`), `close()`, `open()`, `selectMovieInWizard()`, sowie beim Scrollen von `.mw-wizard-body`.

### 5-Theme-WCAG-AA-CSS (`gui/static/style.css` im Abschnitt `#134`):
- `.mw-wizard-meta-compact-plot.is-truncated`: `cursor: default;` + subtile visuelle Kennzeichnung beim Hover/Fokus (`color: var(--text-main);`), `:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: var(--radius-sm); }`.
- `.mw-wizard-meta-plot-popover`: `position: fixed; z-index: 1000015; max-width: min(680px, calc(100vw - 32px)); max-height: 45vh; overflow-y: auto; padding: 12px 14px; background: var(--bg-surface); color: var(--text-main); border: 1px solid var(--border-light); border-radius: var(--radius-md); box-shadow: var(--shadow-lg); font-size: 0.86rem; line-height: 1.5; white-space: pre-wrap; word-break: break-word; box-sizing: border-box;` (100 % undurchsichtig in allen 5 Themes inkl. `nordic-slate` und `superfood-light`!).
- `.mw-wizard-meta-plot-popover.hidden { display: none; }`
- In `@media (forced-colors: active)`: `.mw-wizard-meta-plot-popover { background: Canvas; color: CanvasText; border: 1px solid CanvasText; }`, `.mw-wizard-meta-compact-card .mw-wizard-badge { background: Canvas; color: CanvasText; border: 1px solid ButtonBorder; }`.
- Weiterhin strikt **verboten** im Abschnitt `#134`: `in oklch`, `color-mix(`, `color: var(--accent)`.

## Akzeptanzkriterien

*(Umzusetzen in `tests/frontend/roadmap_134_film_wizard_step2_compact.test.js`:)*

- **AK1–AK4 (bestehende Checks behalten & auf vereinte Kopfzeile / `?v=174` fortschreiben):**
  - 1:1-DOM-Parität prüft zusätzlich `.mw-wizard-meta-header.hidden`, `#mw-wizard-provider-badge` innerhalb von `#mw-wizard-meta-compact-card` (`.mw-wizard-meta-compact-actions`), sowie `#mw-wizard-meta-plot-popover` (`role="tooltip"`, `.hidden`).
  - Quellen-Badge bleibt in beiden Zuständen (eingeklappt & ausgeklappt, inkl. `TMDB + OFDB`, Laden, Teil-Erfolg, Manuell, Fehler) sichtbar.
- **AK5 (Plot-Popover: Truncation-Gate, `180 ms` Hover-Delay, Hoverable, Tastatur-Fokus, `Escape`-Dismiss & XSS):**
  - Kurzer, nicht abgeschnittener Plot (`scrollHeight <= clientHeight`): kein `.is-truncated`, kein `tabindex`, kein `title`-Attribut, `mouseenter` + Timer-Ablauf öffnet **kein** Popover.
  - Abgeschnittener Plot (`scrollHeight > clientHeight + 1`): bekommt `.is-truncated`, `tabindex="0"`, `aria-describedby="mw-wizard-meta-plot-popover"`, kein `title`; `mouseenter` öffnet erst nach `180 ms` (nicht vorher!), zeigt XSS-sicheren Volltext über `.textContent`; Wechsel auf `#mw-wizard-meta-plot-popover` (`mouseenter`) hält Popover offen (Hoverable); `mouseleave` schließt nach Grace-Delay; `focus` öffnet sofort, `Escape` schließt nur das Popover (Modal bleibt offen); Wechsel in aufgeklappten Editor oder Schritt 3 schließt Popover und räumt Timer ab.
  - Nachträgliche Auswertung: Start mit `scrollHeight = 0, clientHeight = 0` (simuliertes `display: none` vor Layout), danach realistische Höhen (`scrollHeight = 96, clientHeight = 40`) → `goToStep(2)` bzw. `mouseenter` erkennt Truncation frisch und öffnet das Popover sauber!
- **CSS / Budgets / Cache-Busting:** 5-Theme-WCAG-AA-Kontrast inkl. Popover (`var(--text-main)` auf `var(--bg-surface)`) und `#mw-wizard-provider-badge` in `superfood-light`, Mobile `align-self: flex-start`, Single-Keyword-`forced-colors`, synchrones `?v=174` (`0` `?v=173`-Reste in `gui/static/`), `nfo_editor.js` `1070 <= 1073`, `7105`-Budget, `ROADMAP #134` aktualisiert.
