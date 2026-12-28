---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-28
approval_quote: "ja go"
alex_option_choice: "Ansatz A: Automatisches Einklappen von Schritt 1 & 2 nach Vorschau berechnen + Blockgröße-Leerraum-Fix"
alex_option_date: 2026-12-28
---

# Briefing — `ROADMAP #131`: Stapel-Tagging Wizard-Einklappen (Ansatz A) & Blockgröße-Leerraum-Fix (`?v=169`)

- **status:** `approved` (Plan-Review R3 `VERDICT: APPROVE`; Alex' Klasse-B-Freigabe `2026-12-28`)
- **approval_quote:** `Alex: „ja go“`
- **decision_quote:** `Alex: „ja klingt gut“` (Wahl Ansatz A auf Basis Live-Handtest-Screenshot zu `v168`)
- **scope:** Reine Frontend-Änderung (`gui/static/index.html`, `gui/static/style.css`, `gui/static/js/tags_batch_ui.js`, synchrones `?v=168` → `?v=169` Cache-Busting, `ROADMAP.md`, Frontend-Tests). **Keine** Backend-, API-, Emby-, Persistence- oder NFO-Änderungen.

## Problem (Live-Handtest `v168`)

1. **Versteckter Filterbereich:** In `#modal-tags-batch-preview .mw-tb-col-left` stehen `#tags-batch-step-1`, `#tags-batch-step-2`, `#btn-tags-batch-preview`, `#tags-batch-core-hint` und `#tags-batch-asymmetry-details` über `#tags-batch-filters`. Nach *„Vorschau berechnen“* liegt der gesamte Filterbereich (inkl. *„Titel mit diesen Tags ausblenden“* und *„Filter auf alle Blöcke anwenden“*) unterhalb der Falte und ist erst nach Scrollen in der linken Spalte überhaupt erkennbar.
2. **CSS-Flex-Bug unter „Blockgröße“:** `#modal-tags-batch-preview .mw-tb-page-size-wrap` (und `#tags-batch-target-profile-gap-wrap` im Familien-Check) tragen `.mw-tb-fld` (`flex: 1 1 210px`) bzw. `.mw-tb-fld2` (`flex: 2 1 300px`) als direkte Kinder eines vertikalen Flex-Containers (`.mw-tb-step`, `flex-direction: column`). Dadurch wirkt `flex-basis` als vertikale Mindesthöhe (`210px` / `300px`) und erzeugt ~160 px leeren Raum im Schritt-2-Kasten.

## Architekturentscheidungen (ADR)

### ADR-1: CSS-Fix für `.mw-tb-fld` in vertikalen `.mw-tb-step`-Spalten & Spezifitäts-/Theme-Härtung
- **Entscheidung:** In `gui/static/style.css` unter einem neuen `/* ROADMAP #131 ... */`-Abschnitt:
  - `#modal-tags-batch-preview .mw-tb-step > .mw-tb-fld{flex:0 0 auto}` (behebt 210-px-Leerraum unter „Blockgröße“ und 300-px-Mindesthöhe von `#tags-batch-target-profile-gap-wrap`, lässt `.mw-tb-ctrl > .mw-tb-fld` unberührt und bewahrt `.mw-tb-fld.hidden{display:none}`).
  - `#modal-tags-batch-preview .mw-tb-setup-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px}`
  - `#modal-tags-batch-preview .mw-tb-setup-bar-info{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto}`
  - `#modal-tags-batch-preview .mw-tb-setup-bar-kicker{font-size:.72rem;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:var(--text-muted);line-height:1.2}`
  - `#modal-tags-batch-preview .mw-tb-setup-summary{font-size:.82rem;font-weight:600;color:var(--text-main);line-height:1.35;overflow-wrap:anywhere}`
  - `#modal-tags-batch-preview .mw-tb-setup-toggle{flex:0 0 auto;white-space:nowrap}`
  - `#modal-tags-batch-preview .mw-tb-setup-body{display:flex;flex-direction:column;gap:10px}`
  - **ID-gescopete `.hidden`-Regel (Spezifität ≥ Display-Regel!):**
    `#modal-tags-batch-preview .mw-tb-setup-bar.hidden,#modal-tags-batch-preview .mw-tb-setup-body.hidden{display:none}`
  - Fokus-Stil: `#modal-tags-batch-preview #btn-tags-batch-setup-toggle:focus-visible{outline:2px solid var(--artwork-focus-ring,var(--primary));outline-offset:2px}`
  - Mobile (`@media (max-width: 640px)`): `#modal-tags-batch-preview .mw-tb-setup-bar{flex-direction:column;align-items:stretch}` und `#modal-tags-batch-preview #btn-tags-batch-setup-toggle{min-height:36px;padding:6px 11px}`.
  - **Strikte `forced-colors: active`-Allowlist (geprüft durch `roadmap_119`, `roadmap_129`, `roadmap_130` bis EOF):** Kein `in oklch`, kein `color-mix(`, kein `color: var(--accent)`, im `@media (forced-colors: active)`-Block für `color`/`background`/`outline` **ausschließlich** Single-Keyword-Systemfarben (`Canvas`, `CanvasText`, `ButtonFace`, `ButtonText`, `GrayText`, `ButtonBorder`, `Highlight`, `HighlightText`, `Field`, `FieldText`; kein `outline`-Shorthand, kein `background: transparent`):
    ```css
    @media (forced-colors: active){
      #modal-tags-batch-preview .mw-tb-setup-bar{background:Canvas;color:CanvasText;border:1px solid CanvasText;forced-color-adjust:auto}
      #modal-tags-batch-preview #btn-tags-batch-setup-toggle{background:ButtonFace;color:ButtonText;border:1px solid CanvasText;forced-color-adjust:auto}
      #modal-tags-batch-preview #btn-tags-batch-setup-toggle:disabled{background:ButtonFace;color:GrayText;border-color:ButtonBorder;opacity:1}
    }
    ```
- **Alternativen:** `.mw-tb-fld`-Klasse aus dem HTML entfernen oder ungescopetes `.mw-tb-setup-bar.hidden` nutzen.
- **Begründung:** ID-gescopetes `.hidden` verhindert, dass `#modal-tags-batch-preview .mw-tb-setup-bar{display:flex}` das Ausblenden überstimmt; `.mw-tb-fld` bleibt für `.mw-tb-fld.hidden{display:none}` intakt.
- **Konsequenzen:** 5-Theme-WCAG-AA-konform und 100 % kompatibel mit allen bestehenden CSS-Guard-Tests bis EOF.

### ADR-2: Wizard-Einklappen über `#tags-batch-setup-bar` + `#tags-batch-setup-body` (kein `<details>`)
- **Entscheidung:** In `gui/static/index.html` innerhalb von `.mw-tb-col-left` wird die bestehende Einrichtung (`#tags-batch-step-1`, `#tags-batch-step-2`, `.mw-tb-preview-cta` mit `#btn-tags-batch-preview`) in ein `<div id="tags-batch-setup-body" class="mw-tb-col mw-tb-setup-body">...</div>` eingewickelt. Direkt davor sitzt die kompakte Zusammenfassungszeile:
  ```html
  <div id="tags-batch-setup-bar" class="mw-tb-box mw-tb-setup-bar hidden" role="region" aria-label="Aktuelle Auswahl"><div class="mw-tb-setup-bar-info"><span class="mw-tb-setup-bar-kicker">Auswahl</span><span id="tags-batch-setup-summary" class="mw-tb-setup-summary"></span></div><button type="button" id="btn-tags-batch-setup-toggle" class="btn btn-secondary btn-xs mw-tb-setup-toggle" aria-expanded="false" aria-controls="tags-batch-setup-body">Ändern</button></div>
  ```
  Reihenfolge der direkten Kinder von `.mw-tb-col-left`:
  1. `#tags-batch-setup-bar`
  2. `#tags-batch-setup-body` (enthält `#tags-batch-step-1`, `#tags-batch-step-2`, `.mw-tb-preview-cta`)
  3. `#tags-batch-filters`
  4. `#tags-batch-core-hint`
  5. `#tags-batch-asymmetry-details`
- **Alternativen:** (a) Natives `<details>` um Schritt 1+2, (b) zwei Tabs (`Einrichtung` / `Filter`), (c) Filter in die rechte Spalte verschieben.
- **Begründung:** Ein expliziter Button mit `aria-expanded` + `aria-controls` steuert Auto-Einklappen und manuelles Auf-/Zuklappen deterministisch (auch in `minDom`-Tests ohne `<details>`-`toggle`-Browserunterschiede), behält alle bestehenden IDs und Strukturen in `#tags-batch-step-1`/`2` unverändert bei und schiebt `#tags-batch-core-hint` + `#tags-batch-asymmetry-details` unter `#tags-batch-filters` (im `idle`-Zustand ist `#tags-batch-filters` `hidden`, daher bleiben die Hinweise im `idle`-Zustand visuell direkt unter *„Vorschau berechnen“*; im eingeklappten Arbeitszustand stehen die Filter sofort ganz oben direkt unter der kompakten `#tags-batch-setup-bar`).
- **Konsequenzen:** Bestehende Selektoren (`#tags-batch-step-1`, `#tags-batch-step-2`, `#tags-batch-page-size`, `#tags-batch-asymmetry-details`, `#tags-batch-core-hint`, `#tags-batch-filters`) bleiben 100 % kompatibel.

### ADR-3: Zustands-Invariante, Reload-Flackerschutz & Confirm-Bereinigung
- **Entscheidung:** Zwei interne State-Flags in `gui/static/js/tags_batch_ui.js`:
  - `let setupCollapsed = false;`
  - `let keepCollapsedWhileBusy = false;`
  - Zentrale Hilfen `canCollapseSetup()` und `syncSetupPanel()`:
    - `canCollapseSetup()` ist genau dann `true`, wenn `mode === 'preview' && Boolean(lastRes)` UND `showFilters` (`(lastRes.items?.length || 0) > 0 || curServerOnlyPrebooked || hasAnyServerViewFilter()`).
    - **Reload-Flackerschutz (`keepCollapsedWhileBusy`):** Vor `inv(keepF, ...)` in `runPreview()` (Zeile `1103`, noch vor `setBusy(true)` in Zeile `1104`) wird `keepCollapsedWhileBusy = Boolean(keepF && setupCollapsed);` gesetzt (und bei `executeApply()` mit `shouldAutoReload` wird `wasCollapsedBeforeApply` vor `inv()` gemerkt und vor dem Auto-Reload-`runPreview({ keepFilters: true })` `setupCollapsed = wasCollapsedBeforeApply` / `keepCollapsedWhileBusy = wasCollapsedBeforeApply` übernommen). Solange `keepCollapsedWhileBusy` wahr ist (direkt geprüft — **ohne** `busy &&`, weil `inv(keepF)` vor `setBusy(true)` läuft!), hält `syncSetupPanel()` `#tags-batch-setup-bar` sichtbar (`btnSetupToggle.disabled = true`) und `#tags-batch-setup-body` geschlossen — so springt beim Blättern, Server-Filtern oder Auto-Continue kein ~600-px-Wizard während der 1–3 s Ladezeit kurz auf und wieder zu.
    - **Harte Invariante (sobald `!keepCollapsedWhileBusy`):** Wenn `!canCollapseSetup()`, gilt zwingend `setupCollapsed = false`, `#tags-batch-setup-bar` ist `hidden` und `#tags-batch-setup-body` ist sichtbar (`!hidden`). Damit ist die linke Spalte **niemals** leer — weder im `idle`-Zustand, noch bei Validierungs-/HTTP-/Netzwerkfehlern, noch im `mode === 'apply'`-Fehlerbericht, noch bei einer 0-Treffer-Vorschau ohne aktive Server-Filter.
    - Im `finally` von `runPreview()`: `keepCollapsedWhileBusy = false; setBusy(false); syncSetupPanel();` — bei Fehler oder 0-Treffern ohne Server-Filter greift sofort die harte Invariante und öffnet das Setup.
    - **Auto-Einklappen:** Nach jeder erfolgreichen `runPreview()`, wenn `canCollapseSetup()` wahr ist, wird `setupCollapsed = true` gesetzt (und `didAutoCollapse = true` gemerkt).
    - **Manuelles Auf-/Zuklappen (`btnSetupToggle` click):**
      - Nur aktiv wenn `!busy && canCollapseSetup()`.
      - Beim **Einklappen** (`!setupCollapsed` → `true`): falls `pendingPreviewAction?.type === 'page_size'`, zuerst `clearPagerConfirm({ cancelled: true })` aufrufen (setzt `pageSizeSel.value` sauber auf `curPageSize` zurück und schließt das offene Confirm-Banner, kein Fokusleck auf ein verstecktes `<select>`).
      - Schaltet `setupCollapsed = !setupCollapsed`, ruft `syncSetupPanel()` auf und belässt den Fokus auf `btnSetupToggle` (WAI-ARIA-Disclosure-Muster).
      - Eingeklappt (`setupCollapsed === true`): Button-Text `Ändern`, `aria-expanded="false"`, `#tags-batch-setup-body` `hidden`.
      - Aufgeklappt während aktiver Vorschau (`setupCollapsed === false && canCollapseSetup()`): `#tags-batch-setup-bar` bleibt sichtbar mit Button-Text `Einklappen`, `aria-expanded="true"`, `#tags-batch-setup-body` sichtbar (`!hidden`).
    - **Lokales Filtern (`renderView()`):** `renderView()` verändert `setupCollapsed` **nicht** eigenmächtig auf `true`, sondern ruft lediglich `syncSetupPanel()` (welches nur bei `!canCollapseSetup()` zwangsweise öffnet). Ein manuell aufgeklapptes Setup bleibt beim Tippen im Suchfeld, Umschalten von FSK/Genre/Typ oder Anhaken einzelner Filme offen!
    - **In `setBusy(on)`:** Immer `if (btnSetupToggle) btnSetupToggle.disabled = busy;` setzen (analog `pageSizeSel` / `btnContinueNext`).
    - **In `inv()` / `open()` / `close()`:**
      - `inv()`: wenn `!keepCollapsedWhileBusy` (direkt ohne `keep &&`) → `setupCollapsed = false`; immer `syncSetupPanel()`.
      - `open()`: `keepCollapsedWhileBusy = false; setupCollapsed = false;` + `if (colLeft) colLeft.scrollTop = 0;` + `syncSetupPanel()`.
      - `close()`: `keepCollapsedWhileBusy = false;`.
- **Alternativen:** `inv(true)` immer sofort aufklappen lassen (flackert bei jedem Blockwechsel) oder Setup bei 0 Treffern eingeklappt lassen.
- **Begründung:** Verhindert sowohl Layout-Springen beim Blättern als auch leere Spalten bei Fehlern/0-Treffern und Fokus-/State-Lecks bei `page_size`-Confirm.
- **Konsequenzen:** Ruhiger, flackerfreier und sackgassenfreier Ablauf in allen Pfaden.

### ADR-4: Zusammenfassungstext (`formatSetupSummary`), `minDom`-Kompatibilität, Scroll-Reset & Real-Browser-Fokus
- **Entscheidung:**
  - **Defensive `minDom`-Helfer:**
    - `colLeft`: `const colLeft = modal.querySelector?.('.mw-tb-col-left') || setupBar?.parentNode || null;` (niemals ungeschütztes `modal.querySelector(...)`, da `roadmap_127_e2` & `roadmap_127_ux_polish` `minDom` ohne `.querySelector()` verwenden!).
    - `getSelectedOptionText(selEl, fallback = '')`: liest gewählten Optionstext defensiv über `Array.from(selEl?.options || selEl?.children || []).find((o) => String(o?.value ?? '') === String(selEl?.value ?? ''))?.textContent` (kein `.selectedOptions`, da kein `minDom` `.selectedOptions` oder `.options` hat).
    - `isInsideSetup(node)`: prüft gegen `setupBody` (`if (!setupBody || !node) return false; if (setupBody === node) return true; if (typeof setupBody.contains === 'function') return Boolean(setupBody.contains(node)); let cur = node.parentNode; while (cur) { if (cur === setupBody) return true; cur = cur.parentNode; } return node === prevBtn || node === pageSizeSel || node === freeIn || node === scSel || node === gapProfSel;`) — funktioniert in Browsern und allen `minDom`-Varianten inkl. ohne `.contains()`/`.parentNode`.
  - **`formatSetupSummary()` (reiner Text über `textContent`, niemals `innerHTML`):**
    - Bei `scope === 'profile_gap'`:
      - Aktive Profil-ID `pid = cln(lastPl?.profile_id || gapProfSel?.value)`.
      - Profilsuche in `profs`: Name `profName = cln(gp?.name || gp?.tag || gp?.id)`, FSK-Teil `gp?.max_fsk != null ? ` (FSK ≤ ${gp.max_fsk})` : ''`.
      - Kategorie: wenn `cln(lastPl?.category_id || gapCatSel?.value)` gesetzt → `cln(getSelectedOptionText(gapCatSel, 'Kategorie'))`, sonst `Alle Kategorien`.
      - Ergebnis: `${profName ? `Familien-Check: ${profName}${fskPart}` : 'Familien-Check'} · ${catLbl} · ${curPageSize}er-Block`.
    - Bei anderen Scopes (`all_categories`, `collection`, `category`, `folder`):
      - Tags: `const rawTags = (Array.isArray(lastRes?.target_tags) && lastRes.target_tags.length > 0) ? lastRes.target_tags : (Array.isArray(lastPl?.tags) && lastPl.tags.length > 0 ? lastPl.tags : sel);`
        1 Tag → `t[0]`, 2 Tags → `${t[0]}, ${t[1]}`, >2 Tags → `${t[0]}, ${t[1]} (+${t.length - 2})`.
      - Bereich:
        - `all_categories` → `Alle Kategorien`
        - `collection` → `cln(getSelectedOptionText(colSel, 'Sammlung')) || 'Sammlung'`
        - `category` → `cln(getSelectedOptionText(catSel, 'Kategorie')) || 'Kategorie'`
        - `folder` → `const rawPath = cln(lastPl?.path || fldIn?.value); const base = rawPath.split(/[\\/]+/).filter(Boolean).at(-1) || rawPath || 'Ordner';`
      - Anzeigemodus (`curPresence`, `multi = rawTags.length >= 2`):
        - `present` → `multi ? 'Mit gewählten Tags' : 'Nur mit diesem Tag'`
        - `missing` → `multi ? 'Noch nicht alle gewählten Tags' : 'Nur ohne dieses Tag'`
        - `all` → `Alle Titel`
      - Ergebnis: `${tagPart} · ${scopePart} · ${presPart} · ${curPageSize}er-Block`.
  - **Real-Browser-sicherer Fokus nach Auto-Einklappen in `runPreview()` (analog `restoreSkipped()` Zeilen `1316-1377`):**
    - **Vor `try`:** `let result = null; let didAutoCollapse = false;` und **vor `setBusy(true)`:** `const focusStartedInSetup = isInsideSetup(d?.activeElement);` festhalten (weil im echten Browser `prevBtn.disabled = true` / `pageSizeSel.disabled = true` das Element sofort blurrt und `d.activeElement` auf `d.body` springt!).
    - Im Erfolgszweig von `runPreview()` (vor `renderView()`): wenn `canCollapseSetup()`, setze `setupCollapsed = true; didAutoCollapse = true;` und `if (colLeft) colLeft.scrollTop = 0;`; statt frühem `return j;` (Zeile `1189`, was Code nach `finally` unerreichbar machen würde!) wird `renderView(); result = j;` gesetzt (im Fehlerzweig `!r?.ok || !j?.ok` entsprechend `result = { ...(j && typeof j === 'object' ? j : {}), ok: false };`, im `catch` `result = null;` — jeweils ohne frühes `return` im `try`/`catch`!).
    - **Nach `finally { keepCollapsedWhileBusy = false; setBusy(false); syncSetupPanel(); }` (wichtig: erst nachdem `btnSetupToggle.disabled === false` ist!):**
      ```js
      if (didAutoCollapse && setupCollapsed && btnSetupToggle) {
        const ae = d?.activeElement;
        if (isInsideSetup(ae) || (focusStartedInSetup && (!ae || ae === d?.body))) {
          foc(btnSetupToggle);
        }
      }
      return result;
      ```
    - **Fokus-Fallbacks überall sonst absichern:**
      - `dismissPagerConfirm({ restoreFocus: true })` (Zeile ~238): falls das Ziel `b` in `setupBody` liegt und `setupCollapsed` wahr ist → `foc(btnSetupToggle || btnNextPg || btnPrevPg)`.
      - `restoreSkipped()` Fallback (Zeile ~1374): `foc(setupCollapsed && btnSetupToggle ? btnSetupToggle : prevBtn)`.
      - `btnContinueNext` Erfolgs-Fokus (Zeile ~1619): `foc(appBtn && !appBtn.disabled ? appBtn : (setupCollapsed && btnSetupToggle ? btnSetupToggle : prevBtn))`.
- **Alternativen:** Fokus im `try`-Block vor `finally` setzen (im echten Browser unwirksam!) oder direkt in `#tags-batch-filter-query` fokussieren.
- **Begründung:** `#btn-tags-batch-setup-toggle` steht ganz oben in der linken Spalte, ist nach `finally` garantiert enabled/sichtbar und lässt Tastatur-/Screenreader-Nutzer per `Tab` direkt in die Filter gehen oder per `Enter` wieder aufklappen.
- **Konsequenzen:** Funktioniert identisch in echten Browsern und allen `minDom`-Testumgebungen.

### ADR-5: Synchrones Cache-Busting `?v=168` → `?v=169`, bestehender Test-Update & 7-Dateien-Budget
- **Entscheidung:**
  - Alle 9 Produktionsdateien mit `?v=168` (`gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js` [zeilenneutral `1070 <= 1073`], `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js`, `gui/static/js/tags_batch_ui.js`, `gui/static/js/tags_manage_ui.js`, `gui/static/js/tags_modal_ui.js`) sowie alle 14 Frontend-Testdateien mit `?v=168`-Pin werden synchron auf `?v=169` aktualisiert.
  - Zusätzlich wird in `tests/frontend/roadmap_130_tags_flow_ui.test.js:839` die bestehende Fokus-Assertion nach `btnContinueNext`-Retry bei eingeklapptem Setup von `$('btn-tags-batch-preview')` auf `$('btn-tags-batch-setup-toggle')` angepasst (entspricht ADR-4: niemals versteckten `prevBtn` fokussieren).
  - Keine neuen Zeilen in `nfo_editor.js` oder den übrigen 6 Budget-Dateien (`7105 / 7105` exakt gewahrt).
- **Begründung:** Konsistente ES-Modul-Versionen im Browser-Cache und grüne Gesamt-Suite ohne Regressionen.

## Umsetzungs-Etappe (1 kompakte Gate-A2-Etappe `E1`, `--worker-model light`)

### Geänderte Dateien
1. `gui/static/index.html` (Zeile 2687): `#tags-batch-setup-bar` + `#tags-batch-setup-body` Wrapper um Schritt 1, Schritt 2 & `.mw-tb-preview-cta`; `#tags-batch-core-hint` + `#tags-batch-asymmetry-details` hinter `#tags-batch-filters`; `?v=168` → `?v=169`.
2. `gui/static/style.css`: neuer Block `/* ROADMAP #131 Stapel-Tagging Wizard-Einklappen & Blockgröße-Fix (5-Theme WCAG-AA) */` gemäß ADR-1.
3. `gui/static/js/tags_batch_ui.js`: `setupBar`, `setupSummary`, `btnSetupToggle`, `setupBody`, `colLeft`, `setupCollapsed`, `keepCollapsedWhileBusy`, `canCollapseSetup()`, `formatSetupSummary()`, `syncSetupPanel()`, `isInsideSetup()`, `getSelectedOptionText()`, `runPreview()`/`executeApply()`/`inv()`/`open()`/`close()`/`setBusy()`/`dismissPagerConfirm()`/`restoreSkipped()`/`btnContinueNext` gemäß ADR-3 & ADR-4, `?v=168` → `?v=169`.
4. Cache-Busting `?v=168` → `?v=169` in den übrigen 7 JS-Dateien (`app.js`, `film_wizard.js`, `nfo_editor.js`, `nfo_ui.js`, `series_wizard.js`, `tags_manage_ui.js`, `tags_modal_ui.js`) + 14 bestehenden Frontend-Testdateien (inkl. Fokus-Assertion-Update in `tests/frontend/roadmap_130_tags_flow_ui.test.js:839`).
5. `ROADMAP.md`: neuer Eintrag `## 131.` (auf `[x] erledigt` nach Umsetzung).
6. Neue Testdatei `tests/frontend/roadmap_131_tags_wizard_collapse_ui.test.js`.

## Akzeptanzkriterien (als ausführbare Frontend-Tests in `roadmap_131_tags_wizard_collapse_ui.test.js`)

1. **AK1 (Blockgröße-Leerraum-Fix & DOM-Reihenfolge):** Es prüft, dass `gui/static/style.css` `#modal-tags-batch-preview .mw-tb-step > .mw-tb-fld` mit `flex:0 0 auto` (oder `flex: 0 0 auto`) und ID-gescopetes `#modal-tags-batch-preview .mw-tb-setup-bar.hidden` / `.mw-tb-setup-body.hidden` setzt, `#tags-batch-setup-bar` vor `#tags-batch-setup-body`, `#tags-batch-filters` direkt nach `#tags-batch-setup-body`, und `#tags-batch-core-hint` sowie `#tags-batch-asymmetry-details` nach `#tags-batch-filters` im DOM liegen, während `#tags-batch-page-size` weiterhin innerhalb von `#tags-batch-step-2` sitzt.
2. **AK2 (Initial- & Wiederöffnen-Zustand):** Es prüft, dass beim ersten Öffnen (`open()`) UND beim erneuten Öffnen nach einer vorherigen Sitzung mit eingeklapptem Setup `#tags-batch-setup-bar` versteckt (`hidden`), `#tags-batch-setup-body` sichtbar (`!hidden`) und `colLeft.scrollTop === 0` ist.
3. **AK3 (Auto-Einklappen nach erfolgreicher Vorschau + Zusammenfassungstext):** Es prüft, dass nach erfolgreicher `runPreview()` mit Treffern `#tags-batch-setup-body` automatisch `hidden` wird, `#tags-batch-setup-bar` sichtbar wird (`aria-expanded="false"`, Button-Text `Ändern`), `#tags-batch-filters` sichtbar ist, `#tags-batch-setup-summary` Tag, Bereich (inkl. Sammlung, Kategorie, Ordner mit abschließendem Slash, `profile_gap`), Anzeigemodus und Blockgröße korrekt (und XSS-sicher als Plaintext) enthält und `colLeft.scrollTop = 0` gesetzt wird.
4. **AK4 (Manuelles Auf-/Zuklappen, lokales Filtern, `page_size`-Confirm & Reload-Flackerschutz):** Es prüft, dass:
   - Klick auf `#btn-tags-batch-setup-toggle` `#tags-batch-setup-body` einblendet (`aria-expanded="true"`, `Einklappen`) und ein zweiter Klick wieder einklappt (`aria-expanded="false"`, `Ändern`),
   - lokales Filtern (`#tags-batch-filter-query`, FSK-Dropdown, Item-Checkbox → `renderView()`) ein manuell aufgeklapptes Setup **nicht** wieder zuklappt,
   - ein offenes `page_size`-Confirm beim manuellen Einklappen sauber abgebrochen und `pageSizeSel.value` auf `curPageSize` zurückgesetzt wird (kein Fokus auf verstecktes Element),
   - während eines laufenden `keepFilters: true`-Reloads (z. B. Pager/Server-Filter) das eingeklappte Setup **nicht** kurz aufklappt (`keepCollapsedWhileBusy`) und `btnSetupToggle.disabled === true` ist,
   - Änderungen an Tag/Bereich (`inv()`) das Setup öffnen und die nächste erfolgreiche Vorschau wieder sauber einklappt und die Zusammenfassung aktualisiert.
5. **AK5 (Null-Treffer- & Fehler-Invariante — niemals leere linke Spalte):** Es prüft, dass bei (a) Validierungsfehler (kein Tag gewählt), (b) HTTP-Fehler bei `runPreview()`, (c) 0-Treffer-Vorschau ohne aktive Server-Filter (`showFilters === false`) und (d) Apply-Fehler (`mode === 'apply'`) `#tags-batch-setup-body` **sichtbar** und `#tags-batch-setup-bar` **versteckt** bleibt; dagegen bei 0-Treffer-Vorschau **mit** aktivem Server-Filter `#tags-batch-filters` sichtbar bleibt und Setup eingeklappt ist; sowie bei fehlerfreiem Apply mit Auto-Continue das Setup nach dem Auto-Reload sauber eingeklappt bleibt/ist.
6. **AK6 (Real-Browser-Fokus-Sicherheit, Barrierefreiheit, `forced-colors` & `?v=169`-Sync):** Es prüft, dass beim Auto-Einklappen auch dann sicher auf `#btn-tags-batch-setup-toggle` (erst **nach** `busy === false`!) fokussiert wird, wenn `prevBtn` durch `setBusy(true)` im Browser geblurrt (`activeElement === body`) wurde; dass `setBusy(true)` `#btn-tags-batch-setup-toggle` deaktiviert; dass keine `?v=168`-Reste in `gui/static/` verbleiben; dass das 7-Dateien-Zeilenbudget (`<= 7105`) eingehalten ist; und dass `style.css` im `#131`-Block nur erlaubte Single-Keyword-`forced-colors`-Systemfarben sowie Mobile-`36px`-Tippfläche enthält.
