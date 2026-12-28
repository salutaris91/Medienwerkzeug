---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-28
approval_quote: "a, Plan- & Start-Go (Klasse B) für die komplette Kette bis zum PR!"
alex_option_choice: "Ansatz A: Kompakte Metadaten-Vorschaukarte + 1-Klick-Aufklappen + Auto-Öffnen nur bei Handlungsbedarf; FSK fehlt kompakt mit Klick-Fokus; nfo_editor.js funktional unangetastet"
alex_option_date: 2026-12-28
---

# Technisches Briefing: `ROADMAP #134` — Film-Assistent Schritt 2 weiter straffen (Ansatz A)

- **Datum:** 2026-12-28
- **Entscheidung Alex (freigegeben, Klasse B):** Ansatz A (kompakte Metadaten-Vorschaukarte + 1-Klick-Aufklappen + smartes Auto-Öffnen nur bei echtem Handlungsbedarf), `nfo_editor.js` funktional unangetastet (`?v=172` → `?v=173` ausschließlich in den 2 Import-Zeilen 8–9), bei fehlender FSK kompakt bleiben mit klickbarem `FSK fehlt · ergänzen`-Knopf (klappt auf & fokussiert `#mw-wizard-nfo-fsk`), leere Genres / fehlender Plot ruhig ohne kaputte Trennzeichen darstellen.

## 1. Verbindlicher Datei-Scope

- **Geänderte UI-Produktionsdateien (3):**
  1. `gui/static/index.html` (`#mw-wizard-step-2` + synchrones `?v=173` für `style.css` & `app.js`; `utilities.css?v=1` unverändert!)
  2. `gui/static/js/film_wizard.js` (1:1-DOM-Parität in `ensureWizardModalDom()`, kompakte Vorschau, Zustandsmaschine, Hintergrund-Schutz, FSK-Fokus, synchrones `?v=173`)
  3. `gui/static/style.css` (Abschnitt `/* ROADMAP #134: Film-Wizard Step 2 Compact Metadata Preview */`, 5-Theme-WCAG-AA, Mobile `<= 640px`, `forced-colors: active`)
- **Reiner Cache-Buster-Sync `?v=172` → `?v=173` (6 Produktionsdateien, KEINE funktionale Änderung!):**
  4. `gui/static/app.js` *(ausschließlich `?v=172` → `?v=173` in den 12 `./js/...`-Imports)*
  5. `gui/static/js/nfo_editor.js` *(**STRIKT ausschließlich** `?v=172` → `?v=173` in Zeilen 8–9; `0` Zeilenänderung, `1070 <= 1073`, 7-Dateien-Budget `<= 7105` zwingend wahren!)*
  6. `gui/static/js/nfo_ui.js` *(ausschließlich `?v=172` → `?v=173`)*
  7. `gui/static/js/series_wizard.js` *(ausschließlich `?v=172` → `?v=173`)*
  8. `gui/static/js/tags_batch_ui.js` *(ausschließlich `?v=172` → `?v=173`)*
  9. `gui/static/js/tags_manage_ui.js` *(ausschließlich `?v=172` → `?v=173`)*
  10. `gui/static/js/tags_modal_ui.js` *(ausschließlich `?v=172` → `?v=173`)*
- **Doku & Tests (2):**
  11. `ROADMAP.md` (neuen Abschnitt `## 134.` am Ende ergänzen, `- [x] **Status:** erledigt (2026-12-28 — ...)`)
  12. `tests/frontend/roadmap_134_film_wizard_step2_compact.test.js` *(neue Testdatei; **keine** bestehenden Alt-Testdateien ändern — dank PR `#231` laufen alle 71 bestehenden Testdateien ohne Änderung grün!)*

## 2. DOM-Struktur (1:1-Parität `index.html` ↔ `film_wizard.js` `ensureWizardModalDom()`)

In `<section id="mw-wizard-step-2">` direkt vor `#mw-wizard-nfo-editor-container`:

```html
<div id="mw-wizard-meta-compact-card" class="mw-wizard-meta-compact-card" aria-label="Metadaten-Vorschau">
    <div class="mw-wizard-meta-compact-top">
        <div class="mw-wizard-meta-compact-facts">
            <span id="mw-wizard-meta-compact-title" class="mw-wizard-meta-compact-title"></span>
            <span id="mw-wizard-meta-compact-fsk" class="mw-wizard-meta-compact-pill hidden"></span>
            <button type="button" id="mw-wizard-meta-compact-fsk-missing" class="mw-wizard-meta-compact-pill mw-wizard-meta-compact-pill-warn hidden">FSK fehlt · ergänzen</button>
            <span id="mw-wizard-meta-compact-genres" class="mw-wizard-meta-compact-genres hidden"></span>
        </div>
        <span id="mw-wizard-meta-compact-edit-label" class="mw-wizard-meta-compact-edit-label hidden">Metadaten bearbeiten</span>
        <button type="button" id="mw-wizard-meta-toggle-btn" class="btn btn-secondary btn-sm mw-wizard-meta-toggle-btn" aria-expanded="false" aria-controls="mw-wizard-nfo-editor-container">Metadaten bearbeiten ▾</button>
    </div>
    <p id="mw-wizard-meta-compact-plot" class="mw-wizard-meta-compact-plot hidden"></p>
</div>
<div id="mw-wizard-nfo-editor-container" class="mw-wizard-editor-host"></div>
```

- `#mw-wizard-nfo-editor-container` und alle Eingabefelder (`#mw-wizard-nfo-title`, `-year`, `-genres`, `-fsk`, `-plot`) bleiben **jederzeit live im DOM** — im eingeklappten Zustand erhält lediglich `#mw-wizard-nfo-editor-container` die Klasse `.hidden` (CSS: `.mw-wizard-editor-host.hidden { display: none; }`).
- Im aufgeklappten Zustand erhält `#mw-wizard-meta-compact-card` die Klasse `.is-expanded`: `.mw-wizard-meta-compact-facts` und `#mw-wizard-meta-compact-plot` werden ausgeblendet (keine doppelten Felder/Texte!), stattdessen ist `#mw-wizard-meta-compact-edit-label` (*„Metadaten bearbeiten“*) links neben dem Button **`Vorschau einklappen ▴`** (`aria-expanded="true"`) sichtbar.

## 3. Verhalten & Zustandsmaschine (`gui/static/js/film_wizard.js`)

### Zustandsvariablen (Reset in `resetCurrentMovieState()`, `open()`, `loadQueueItemAt()`, `selectMovieInWizard()` und manuellem `nextStep()`):
- `metaEditorExpanded = false`
- `userTouchedMetaEditorToggle = false`
- `metaLoadFailed = false`
- `isMetaLoading = false`

### Automatisches Öffnen (`shouldAutoExpandMetaEditor()`):
Gibt genau dann `true` zurück, wenn mindestens eine der folgenden Bedingungen erfüllt ist:
1. Manuelle Eingabe: `!selectedMovie || selectedMovie.provider === "manual"`
2. Mehr-Quellen-Vergleich: `selectedProviders.length > 1`
3. Metadaten-Ladefehler: `metaLoadFailed === true` (bei HTTP-Fehler, Exception oder `okProviders.length === 0` in `loadMovieMetadata()`; zurückgesetzt bei neuem Film und erfolgreichem Load)
4. Leerer Titel nach Abschluss des Ladens: `!isMetaLoading && !String(nfoEditor.getValues().title || "").trim()`

**Explizit KEIN Auto-Öffnen:** Wenn bei einem regulären Treffer nur die FSK fehlt, bleibt der Editor eingeklappt und zeigt den Button `#mw-wizard-meta-compact-fsk-missing` (*„FSK fehlt · ergänzen“*).

### Disclosure-Sync (`syncMetaEditorDisclosure({ fromUser = false, forceExpanded = null } = {})`):
- Bei `fromUser === true`: `userTouchedMetaEditorToggle = true`; `metaEditorExpanded = forceExpanded !== null ? Boolean(forceExpanded) : !metaEditorExpanded`.
- Bei `fromUser === false`: aktualisiert `metaEditorExpanded = shouldAutoExpandMetaEditor()` **ausschließlich**, wenn `!userTouchedMetaEditorToggle && !nfoEditor.isDirty()`. Verzögerte Hintergrund-Nachläufe (`loadMovieMetadata()`, `ensureLocalProjectMetadataForStep2()`, `setProjectContext()`) dürfen einen vom Nutzer geöffneten oder geschlossenen Editor **niemals** umschalten und keine manuellen Eingaben überschreiben.
- DOM-Synchronisierung:
  - `editorContainer?.classList?.toggle("hidden", !metaEditorExpanded)`
  - `metaCompactCard?.classList?.toggle("is-expanded", metaEditorExpanded)`
  - `metaCompactEditLabel?.classList?.toggle("hidden", !metaEditorExpanded)`
  - `metaToggleBtn`: `setAttribute("aria-expanded", metaEditorExpanded ? "true" : "false")` und `textContent = metaEditorExpanded ? "Vorschau einklappen ▴" : "Metadaten bearbeiten ▾"`.

### Live-Vorschau (`renderMetaCompactPreview()`):
- Liest live `const vals = nfoEditor.getValues();` und schreibt **ausschließlich** via `.textContent` (niemals `innerHTML` → XSS-sicher).
- **Titel & Jahr (keine kaputten Klammern/Trenner):**
  - `cleanTitle = String(vals.title || "").trim()`, `cleanYear = String(vals.year || "").trim()`.
  - Wenn `cleanTitle && cleanYear`: `"${cleanTitle} (${cleanYear})"`.
  - Wenn `cleanTitle && !cleanYear`: `cleanTitle`.
  - Wenn `!cleanTitle && isMetaLoading`: `"Metadaten werden geladen…"`.
  - Wenn `!cleanTitle && !isMetaLoading`: `"Ohne Titel"`.
- **FSK:**
  - `cleanFsk = String(vals.fsk ?? "").trim()`.
  - Wenn `cleanFsk`: `#mw-wizard-meta-compact-fsk` zeigt `"FSK ${cleanFsk}"` (sichtbar), `#mw-wizard-meta-compact-fsk-missing` ist `.hidden`.
  - Wenn `!cleanFsk && !isMetaLoading`: `#mw-wizard-meta-compact-fsk` ist `.hidden`, `#mw-wizard-meta-compact-fsk-missing` (*„FSK fehlt · ergänzen“*) ist sichtbar.
  - Wenn `!cleanFsk && isMetaLoading`: beide `.hidden` (kein voreiliger Warn-Flacker während des Ladens).
- **Genres (ruhig, ohne kaputte Trennzeichen):**
  - `cleanGenres = (Array.isArray(vals.genres) ? vals.genres : []).map((g) => String(g || "").trim()).filter(Boolean)`.
  - Wenn `cleanGenres.length > 0`: `textContent = cleanGenres.join(", ")`, `.hidden` & `.is-empty` entfernen.
  - Wenn `cleanGenres.length === 0 && !isMetaLoading`: `textContent = "Keine Genres"`, `.hidden` entfernen, `.is-empty` setzen.
  - Wenn `cleanGenres.length === 0 && isMetaLoading`: `textContent = ""`, `.hidden` setzen.
- **Plot (2-Zeilen-Auszug, ruhig bei fehlendem Plot):**
  - `cleanPlot = String(vals.plot || "").trim()`.
  - Wenn `cleanPlot`: `textContent = cleanPlot`, `.hidden` & `.is-empty` entfernen.
  - Wenn `!cleanPlot && !isMetaLoading`: `textContent = "Keine Handlung hinterlegt"`, `.hidden` entfernen, `.is-empty` setzen.
  - Wenn `!cleanPlot && isMetaLoading`: `textContent = ""`, `.hidden` setzen.
- Aufrufen bei: `nfoEditor` `onChange`, `selectMovieInWizard`, `loadMovieMetadata` (Start, Erfolg, Teil-Erfolg, Fehler), `applyLocalMetadataToEditor`, `goToStep(2)`, `skipCurrentStep` (nach `resetToInitial()`), `open()`, `loadQueueItemAt()`, manuellem Einstieg in `nextStep()`.

### Klick- & Fokus-Verhalten:
- Klick auf `#mw-wizard-meta-toggle-btn`: `syncMetaEditorDisclosure({ fromUser: true })`; beim Zuklappen Fokus defensiv auf `metaToggleBtn?.focus?.()` belassen.
- Klick auf `#mw-wizard-meta-compact-fsk-missing`: `syncMetaEditorDisclosure({ fromUser: true, forceExpanded: true })`, danach `getEl("mw-wizard-nfo-fsk")?.focus?.()` (direkt im FSK-Dropdown).
- In `nfoEditor` `onChange`: `if (nfoEditor.isDirty()) userTouchedMetaEditorToggle = true; renderMetaCompactPreview();` (neben bestehendem `syncCollectionsMatchContext`).

## 4. 5-Theme-WCAG-AA-CSS (`gui/static/style.css`)

Abschnitt `/* ROADMAP #134: Film-Wizard Step 2 Compact Metadata Preview */`:
- `.mw-wizard-editor-host.hidden { display: none; }`
- `.mw-wizard-meta-compact-card` kompakt (`padding: 10px 12px`, `gap: 6px`, `background: var(--bg-surface)`, `border: 1px solid var(--border-glass)`, `border-radius: var(--radius-sm)`).
- `.mw-wizard-meta-compact-card.is-expanded .mw-wizard-meta-compact-facts, .mw-wizard-meta-compact-card.is-expanded .mw-wizard-meta-compact-plot { display: none; }`
- `.mw-wizard-meta-compact-top`: `display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;`
- `.mw-wizard-meta-compact-facts`: `display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; flex: 1 1 auto;`
- `.mw-wizard-meta-compact-title`: `font-weight: 600; color: var(--text-main); word-break: break-word;`
- `.mw-wizard-meta-compact-pill`: `display: inline-flex; align-items: center; font-size: 0.76rem; font-weight: 600; padding: 2px 8px; border-radius: var(--radius-sm); background: var(--bg-input); color: var(--text-main); border: 1px solid var(--border-light);`
- `.mw-wizard-meta-compact-pill-warn`: `background: var(--warning-strong); color: var(--text-on-warning); border: 1px solid var(--warning-border); cursor: pointer; font-family: inherit;` (Hover: `background: var(--warning-strong-hover);`)
- `.mw-wizard-meta-compact-genres`: `font-size: 0.82rem; color: var(--text-muted); word-break: break-word;` (`.is-empty`: `font-style: italic;`)
- `.mw-wizard-meta-compact-plot`: `margin: 0; font-size: 0.83rem; line-height: 1.38; color: var(--text-muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word;` (`.is-empty`: `font-style: italic;`)
- `.mw-wizard-meta-compact-edit-label`: `font-size: 0.84rem; font-weight: 600; color: var(--text-main); align-self: center;`
- `.mw-wizard-meta-toggle-btn`: `flex-shrink: 0; white-space: nowrap;`
- `.mw-wizard-meta-toggle-btn:focus-visible, .mw-wizard-meta-compact-pill-warn:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }`
- **Verboten im Abschnitt #134:** `in oklch`, `color-mix(`, `color: var(--accent)`.
- **`@media (max-width: 640px)`:** `.mw-wizard-meta-compact-top { flex-direction: column; align-items: stretch; }`, `min-height: 36px` für `.mw-wizard-meta-toggle-btn` und `.mw-wizard-meta-compact-pill-warn`.
- **`@media (forced-colors: active)`:** ausschließlich Single-Keyword-Systemfarben (`Canvas`, `CanvasText`, `ButtonFace`, `ButtonText`, `ButtonBorder`, `Highlight`, `HighlightText`).

## 5. Akzeptanzkriterien (`tests/frontend/roadmap_134_film_wizard_step2_compact.test.js`)

- **AK1 (1:1-DOM-Parität & ruhige Erstansicht):** Statisches `index.html` und `createFilmWizard()` erzeugen alle `#mw-wizard-meta-compact-*`-Elemente; nach normaler Einzel-Suche (TMDb mit Titel, Jahr, FSK, Genres, Plot) ist `#mw-wizard-nfo-editor-container` `.hidden`, `#mw-wizard-meta-toggle-btn` hat `aria-expanded="false"`, und die kompakte Karte zeigt Titel (Jahr), FSK, Genres und Plot ohne HTML-Injection (XSS-Test).
- **AK2 (Auto-Öffnen & `FSK fehlt · ergänzen`):** Manuelle Eingabe, Mehr-Quellen-Vergleich (`tmdb` + `ofdb`), Metadaten-Ladefehler und leerer Titel öffnen automatisch (`aria-expanded="true"`, Editor sichtbar). Fehlt bei regulärem Treffer nur FSK, bleibt der Editor eingeklappt, `#mw-wizard-meta-compact-fsk-missing` ist sichtbar, und ein Klick darauf öffnet den Editor und fokussiert `#mw-wizard-nfo-fsk`. Leere Genres & fehlender Plot zeigen ruhige Texte (`Keine Genres`, `Keine Handlung hinterlegt`) ohne kaputte Trennzeichen.
- **AK3 (Null Eingabeverlust & Hintergrund-Immunität):** Manuelle Änderungen an Titel, Jahr, FSK, Genres & Plot überleben mehrfaches Auf-/Zuklappen, aktualisieren die kompakte Vorschau live und landen in Schritt-4-Zusammenfassung + `buildWizardMovieOverrides()`. Verzögerte `/api/scan-project`- (`ensureLocalProjectMetadataForStep2`) und `setProjectContext()`-Updates klappen einen geöffneten Editor nicht wieder zu und überschreiben keine Nutzereingaben. Queue-Wechsel / Neu-Öffnen setzen den Toggle-Zustand sauber zurück.
- **AK4 (5-Theme-WCAG-AA, Mobile, `forced-colors`, `?v=173` & Projekt-Invarianten):** 5-Theme-Kontrastprüfung (`>= 4,5:1` Text, `>= 3,0:1` Fokusrahmen), kein `oklch`/`color-mix`/`color: var(--accent)`, Mobile `36px`, Single-Keyword-`forced-colors`, synchrones `?v=173` (mit `0` `?v=172`-Resten in `gui/static/`), `nfo_editor.js <= 1073` Zeilen (`1070`), `7105`-Budget gewahrt, `ROADMAP #134` als `[x] erledigt` eingetragen.
