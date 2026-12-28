---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-28
approval_quote: "Ja, kannst du gerne umsetzen, so wie du es vorgeschlagen hast."
alex_option_choice: "Ansatz 1A: Neuer Bereich Titel eines vorhandenen Tags (source_tag) in Schritt 2 mit Quell-Tag-Dropdown und automatischem Nur-ohne-dieses-Tag-Start"
alex_option_date: 2026-12-28
---

# Briefing — `ROADMAP #133`: Stapel-Tagging Bereich „Titel eines vorhandenen Tags“ (Tag-Übernahme nach Ansatz 1A, `?v=171`)

- **status:** `approved` (Plan-Review R2 `VERDICT: APPROVE`; Alex' Klasse-B-Freigabe `2026-12-28`)
- **approval_quote:** `Alex: „Ja, kannst du gerne umsetzen, so wie du es vorgeschlagen hast.“`
- **decision_quote:** `Alex: „ja Go“` (Wahl Ansatz 1A für Übernahme z. B. `Emilia_ab_11` → `Mattheo`)
- **depends_on:** `ROADMAP #132` (`?v=170`, aktuell im Gate-A2-Lauf; Umsetzung von `#133` startet erst auf aktualisiertem `main` nach Merge von `#132` und hebt Cache-Busting dann synchron auf `?v=171`).
- **scope:** `gui/core/tags_batch.py`, `gui/static/index.html`, `gui/static/js/tags_batch_ui.js`, synchrones `?v=170` → `?v=171` Cache-Busting (9 Produktionsdateien, `nfo_editor.js` zeilenneutral `<= 1073`, 7-Dateien-Budget `<= 7105`), `API.md`, `ROADMAP.md`, kausale Scope-Options-Assertion-Anpassung in `tests/frontend/roadmap_128_tags_centered_ui.test.js:101`, `?v=171`-Pins in bestehenden Frontend-Tests sowie 2 neue Testdateien (`tests/test_roadmap_133_source_tag_scope.py`, `tests/frontend/roadmap_133_source_tag_ui.test.js`). **Keine** Änderungen an Emby-/NFO-Schreibfunktionen, Auth/CSRF, Rate-Limiting oder `persistence.py`.

## Problemstellung & Ziel

Alex pflegt gezielt kuratierte Kinder-Tags wie `Emilia_ab_11` (ausgewählte FSK-12-Titel) und möchte diese kuratierten Titel komfortabel auf ein anderes Kind (z. B. `Mattheo`) übernehmen, ohne jeden Film einzeln suchen zu müssen. Dabei sollen bestehende Tags (insbesondere das Quell-Tag `Emilia_ab_11` und fremde Tags) unangetastet bleiben, und alle gewohnten Schutzfunktionen des Stapel-Taggings (Vorschau, Einzelabwahl, FSK-Hinweise aus `#132`, *„Alle sichtbaren wählen“*, Filtertrichter, Emby-Read-back, `tvshow.nfo`-Spiegelung, 200er-Blocklimit) sollen unverändert greifen.

## Architekturentscheidungen (ADR)

### ADR-1: Neuer pfad-konfinierter Scope `source_tag` in `gui/core/tags_batch.py`
- **Entscheidung:**
  - `VALID_SCOPES` erweitern um `"source_tag"`: `("collection", "category", "folder", "profile_gap", "all_categories", "source_tag")`.
  - Neuer Validator `_parse_source_tag(params: dict) -> str`:
    - Liest `params.get("source_tag")`. Muss `isinstance(raw, str)` sein; nach Steuerzeichen-Entfernung (`_CTRL_RE.sub("", raw).strip()`) muss der Wert nicht leer und `<= 60` Zeichen sein — sonst `TagsBatchValidationError`.
  - In `_resolve_scope()`:
    - Bei `scope == "source_tag"`:
      - Unzulässige Fremdparameter `path`, `category_id`, `collection_id` (wenn nicht `None`/`""`) mit `TagsBatchValidationError` abweisen (analog `all_categories`).
      - `src_tag = _parse_source_tag(params)` **vor** jedem Emby-Aufruf validieren (deterministisches HTTP `400` auch bei Offline-Emby).
      - `label = f"Quell-Tag: {src_tag}"`
      - Basis-Sammlung erfolgt über exakt dieselbe pfad-konfinierte Bibliotheks-Auflösung wie `all_categories` (`_all_category_dirs(cfg)` + `_scan_nfos` + `_lib()` + `_emby_confined` — identischer Symlink-/Confinement-Schutz, kein Ausbruch aus konfigurierten NAS-Kategorien!).
      - **Quell-Tag-Filterung (vor `present_in_scope_ids`, `presence_filter`, `skipped_items`, Pre-Slice-Filtern und Block-Schnitt):**
        - Wenn `avail` (Emby erreichbar): `src_cf = src_tag.casefold()`; `items = [i for i in items if i["status"] == "error" or any(isinstance(t, str) and _CTRL_RE.sub("", t).strip().casefold() == src_cf for t in (i.get("current_tags") or ()))]` (konsistent zu `_matches_exclude_tags` & `_avail_tags`).
        - Wenn `not avail` (Emby offline / `EmbyError`): `items` bleiben unverändert (`status == "error"`, `emby_available == False`, `emby_error` sichtbar — wie bei `all_categories`), damit der Nutzer eine ehrliche Offline-Meldung statt falscher „0 Treffer“ sieht.
      - **Schema in `summary` (`extra_sum` → `page_meta`):** Analog zu `profile_gap` (`gap_*`) wird `"source_tag": src_tag` **ausschließlich** bei `scope == "source_tag"` in `extra_sum` gesetzt (bei allen anderen Scopes wird der Key nicht gesetzt, sodass deren Schema unverändert bleibt) — erscheint in `preview_tags_batch` (`summary`), nicht in `apply_tags_batch`.
  - **`apply_tags_batch()`:** Nutzt unverändert `_resolve_scope(sc, pl, ...)` — dadurch gilt automatisch volle serverseitige Scope-Re-Prüfung: übergebene `emby_ids` / `remove_emby_ids` / `skipped_emby_ids` werden ausschließlich auf Titel angewandt, die tatsächlich das `source_tag` tragen und pfad-konfiniert sind!
- **Alternativen:** (a) Neuer separater Endpunkt `/api/nas/tags-batch/copy`; (b) Pre-Slice-Filter `include_tags` statt eigenem Scope.
- **Begründung:** Ein neuer Scope im bestehenden `_resolve_scope()` vermeidet doppelte Apply-/Security-/NFO-Logik, erzwingt automatisch Pfad-Confinement & Scope-Re-Prüfung in `apply_tags_batch()` und bildet Alex' Workflow „1. Ziel-Tag → 2. Quelle `Emilia_ab_11` → Vorschau → übernehmen“ im ersten Schritt ab.
- **Konsequenzen:** Keine Änderungen an `gui/api/nas_api.py` (delegiert bereits direkt an `preview_tags_batch`/`apply_tags_batch` mit Auth/CSRF/Rate-Limit) und keine Änderungen an Emby-/NFO-Schreibpfaden.

### ADR-2: UI-Integration in Schritt 2 (`#tags-batch-step-2`) & smarter Presence-Default
- **Entscheidung:**
  - In `gui/static/index.html` (Zeile 2687, innerhalb `#tags-batch-step-2`):
    - Im `<select id="tags-batch-scope-select">` direkt nach `all_categories` die Option einfügen:
      `<option value="source_tag">Titel eines vorhandenen Tags (übernehmen)</option>`
    - Direkt nach `#tags-batch-target-folder-wrap` innerhalb `.mw-tb-ctrl` das versteckte Feld einfügen:
      `<div id="tags-batch-target-source-tag-wrap" class="mw-tb-fld mw-tb-fld2 hidden"><label for="tags-batch-source-tag-select" class="mw-tb-lbl">Quell-Tag</label><select id="tags-batch-source-tag-select" class="form-select form-select-sm mw-tb-in"></select></div>`
  - In `gui/static/js/tags_batch_ui.js`:
    - DOM-Referenz `srcTagSel = tb('source-tag-select')`.
    - `renderSourceTagSelect()`:
      - Nutzt `getTagPool(lastRes).entries` (Profile zuerst als `Name (tag)`, dann Favoriten + Emby-Tags alphabetisch — exakt wie im Tag-Ausschluss-Dropdown).
      - Baut Platzhalter `<option value="">` (`(!embyLoaded && !entries.length) ? 'Emby-Tags werden geladen…' : 'Quell-Tag wählen…'`) + alle Einträge (`value: e.tag`, `text: e.label`, XSS-sicher via `mk(..., { text })`).
      - Bewahrt eine bereits getroffene Auswahl (`prevVal`) case-insensitiv stabil, wenn `renderTags()` oder asynchrones `ensureEmby()` das Dropdown neu befüllt, und setzt **bedingungslos** `srcTagSel.value = match ? match.tag : '';` (wichtig wegen der `minDom.appendChild`-Auto-Select-Falle bei falsy `""`, analog `fltExTagSel.value = ''`).
      - Aufgerufen aus `renderTags()` (wird auch am Ende von `populate()` bereits aufgerufen — kein redundanter Aufruf in `populate()`) und aus `ensureEmby()` (im `.then`/`.catch`).
    - In `syncScope()`:
      - `['source_tag', 'source-tag']` in die Target-Wrap-Liste aufnehmen (`tb('target-source-tag-wrap')`), sodass bei `scope === 'source_tag'` genau das Quell-Tag-Dropdown sichtbar ist (`#tags-batch-tags-section` und `#tags-batch-presence-wrap` bleiben sichtbar!).
    - **Smarter Presence-Default beim Scope-Wechsel & beim Öffnen (`scSel` `change`-Handler & `open()`):**
      - Wenn der Nutzer `#tags-batch-scope-select` auf `'source_tag'` umstellt und `curPresence === 'present'` aktiv war (Standard-Startzustand beim Öffnen!), schaltet der Handler automatisch `setPresenceFilter('missing', { invalidate: false })` um (bevor `inv()` läuft), damit direkt *„Nur ohne dieses Tag“* bereitsteht — der Nutzer kann danach natürlich jederzeit manuell auf *„Nur mit diesem Tag“* oder *„Alle“* umschalten.
      - Identisch in `open()`: nach dem Übernehmen von `initialScope` wird bei `(scSel?.value || 'all_categories') === 'source_tag' && curPresence === 'present'` ebenfalls `setPresenceFilter('missing', { invalidate: false })` (vor `syncPresenceButtons()`) aufgerufen.
      - Beim Wechsel auf `'source_tag'` (und in `openManage()` `onSaved` über `if (embyDetails?.open || scSel?.value === 'source_tag') ensureEmby(true);`) werden Emby-Tags bei Bedarf frisch geladen. *(In `executeApply()` hingegen kein konkurrierendes `ensureEmby(true)` vor Auto-Continue, damit `srcTagSel.value` während Auto-Continue stabil im Speicher bleibt.)*
    - `srcTagSel?.addEventListener('change', () => inv());`
    - In `isInsideSetup(node)`: `|| node === srcTagSel` im Fallback ergänzen.
    - In `runPreview()`:
      - Im `else`-Zweig für Scopes: `source_tag: ['source_tag', cln(srcTagSel?.value), 'Quell-Tag']` → `base = { scope: 'source_tag', tags, source_tag: v }` (bei fehlender Auswahl: `Bitte Quell-Tag wählen.`).
    - In `formatSetupSummary()` (kompakte eingeklappte Auswahlzeile aus `#131`):
      - `else if (scope === 'source_tag') scopePart = \`Quell-Tag: \${cln(lastRes?.summary?.source_tag || lastPl?.source_tag || srcTagSel?.value) || 'Tag'}\`;`
      - Beispiel: `Mattheo · Quell-Tag: Emilia_ab_11 · Nur ohne dieses Tag · 200er-Block`.
    - In `getEmptyPreviewText()`:
      - `embyAvailable` (`lastRes?.emby_available`), `scope` und `sourceTag` übergeben; der spezifische Leertext `Keine Filme oder Serien mit dem Quell-Tag ‚${sourceTag}‘ in der Bibliothek gefunden.` greift **ausschließlich** ganz am Ende (hinter allen `hidden*`-Checks wie `hiddenSkipped > 0`, `hiddenMissing > 0`, `hiddenAlready > 0`) UND nur wenn `embyAvailable !== false && scope === 'source_tag' && sourceTag` (bei Offline-Emby mit 0 lokalen NFOs bleibt der generische Text, sodass kein falscher „0 Treffer“-Eindruck entsteht).
    - In `setBusy(on)`: `if (srcTagSel) srcTagSel.disabled = busy;` (kein Ändern während laufender Anfrage).
- **Alternativen:** Freitext-Input mit Autocomplete für das Quell-Tag statt `<select>`.
- **Begründung:** Ein `<select>` aus `getTagPool()` (Profile + Favoriten + Emby-Tags) verhindert Tippfehler bei existierenden Tags, funktioniert nahtlos mit Tastatur/Mobile/Screenreader und passt optisch 1:1 zu `#tags-batch-collection-select` und `#tags-batch-category-select` ohne extra CSS-Risiko.
- **Konsequenzen:** Minimaler, leicht testbarer Frontend-Diff; harmoniert perfekt mit `#131` (Wizard-Einklappen) und `#132` (sichere Vorauswahl + *„Alle sichtbaren wählen“*).

### ADR-3: Doku (`API.md`, `ROADMAP.md`), Synchrones `?v=171` & 7-Dateien-Budget
- **Entscheidung:**
  - `API.md`: Abschnitt `/api/nas/tags-batch/*` um `ROADMAP #133` (`scope: "source_tag"` + Pflichtparameter `source_tag` + `summary.source_tag`) ergänzen.
  - `ROADMAP.md`: Eintrag `## 133.` anlegen und nach Umsetzung als `[x] erledigt` markieren.
  - Synchrones Cache-Busting `?v=170` → `?v=171` in allen 9 Produktionsdateien (`nfo_editor.js` strikt zeilenneutral `1070 <= 1073`, 7-Dateien-Budget `7105/7105`) und allen bestehenden Frontend-Testdateien.
  - Kausale Anpassung von `tests/frontend/roadmap_128_tags_centered_ui.test.js:101`: Erwartete Scope-Options-Liste in `#tags-batch-scope-select` von 5 auf 6 Werte erweitern (`['all_categories', 'source_tag', 'collection', 'category', 'folder', 'profile_gap']`).
  - Neue dedizierte Testdateien:
    - `tests/test_roadmap_133_source_tag_scope.py` (Backend)
    - `tests/frontend/roadmap_133_source_tag_ui.test.js` (Frontend)
- **Konsequenzen:** Alle übrigen bestehenden Tests bleiben ohne Funktionsänderung grün (`all_categories`, `collection`, `category`, `folder`, `profile_gap` unverändert).

## Umsetzungs-Etappe (1 Gate-A2-Lauf `E1`, `--worker-model standard`, nach Merge von `#132`)

### Erlaubte Dateien
- `gui/core/tags_batch.py`
- `gui/static/index.html`, `gui/static/js/tags_batch_ui.js`
- `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js`, `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js`, `gui/static/js/tags_manage_ui.js`, `gui/static/js/tags_modal_ui.js`
- `API.md`, `ROADMAP.md`
- Tests: `tests/test_roadmap_133_source_tag_scope.py`, `tests/frontend/*.test.js`

## Akzeptanzkriterien (als ausführbare Tests)

### Backend (`tests/test_roadmap_133_source_tag_scope.py`)
1. **AK-B1 (Validierung & Sicherheitsgrenzen):** Es prüft, dass `scope: "source_tag"` ohne/leerem/zu langem (`> 60`)/Nicht-String `source_tag` sowie in Kombination mit `path`, `category_id` oder `collection_id` HTTP `400` liefert (auch bei Offline-Emby), und dass Symlinks / Pfade außerhalb der konfigurierten NAS-Kategorien strikt ausgeschlossen bleiben (identisch zu `all_categories`).
2. **AK-B2 (Case-insensitive Filterung, `presence_filter`, Pre-Slice & `summary.source_tag`):** Es prüft, dass `scope: "source_tag"` mit `source_tag: "EMILIA_AB_11"` und `tags: ["Mattheo"]` + `presence_filter: "missing"` exakt die Filme & Serien mit `Emilia_ab_11` liefert, die `Mattheo` noch nicht tragen (mit korrekter `above_profile_fsk`- & Hinweis-Semantik aus `#132`), dass `hidden_already_present` nur innerhalb der `Emilia_ab_11`-Menge zählt, dass `summary.source_tag` gesetzt ist, dass `exclude_tags`/`fsk_filter`/`page_size` normal kombinierbar sind, und dass bei Offline-Emby ein ehrlicher `error`-Status statt falscher leerer Liste erscheint.
3. **AK-B3 (Sicheres `apply_tags_batch()` & Scope-Re-Prüfung):** Es prüft, dass `apply_tags_batch()` mit `scope: "source_tag"` nur gewählte `emby_ids` taggt, die tatsächlich das `source_tag` tragen (fremde `emby_ids` ohne `source_tag` werden ignoriert!), dabei das ursprüngliche `source_tag` (`Emilia_ab_11`) und fremde Tags vollständig erhält und `tvshow.nfo` bei Serien sauber additiv spiegelt.

### Frontend (`tests/frontend/roadmap_133_source_tag_ui.test.js`)
4. **AK-F1 (Scope-Option, Quell-Tag-Dropdown & smarter `missing`-Default):** Es prüft, dass `#tags-batch-scope-select` die Option `source_tag` enthält, beim Wechsel darauf `#tags-batch-target-source-tag-wrap` sichtbar wird, `#tags-batch-source-tag-select` Profile + Favoriten + asynchron nachgeladene Emby-Tags (ohne Verlust der aktiven Auswahl) anzeigt, und beim Wechsel von `present` auf `source_tag` automatisch `curPresence` auf `missing` (*„Nur ohne dieses Tag“*) springt (weiterhin manuell umstellbar).
5. **AK-F2 (End-to-End-Übernahme `Emilia_ab_11` → `Mattheo`, Wizard-Summary & Fehler-/Leer-Hinweise):** Es prüft, dass (a) fehlendes Quell-Tag die Meldung `Bitte Quell-Tag wählen.` zeigt, (b) `runPreview()` `{ scope: 'source_tag', tags: ['Mattheo'], source_tag: 'Emilia_ab_11', presence_filter: 'missing' }` sendet, (c) nach Erfolg die eingeklappte Auswahlzeile `#tags-batch-setup-summary` `Mattheo · Quell-Tag: Emilia_ab_11 · Nur ohne dieses Tag · 200er-Block` (XSS-sicher als Plaintext) anzeigt, (d) bei 0 Treffern ohne `hidden*` der klare Hinweis zum Quell-Tag erscheint, und (e) *„Alle sichtbaren wählen“* + *„Änderungen anwenden“* `scope: 'source_tag'` + `source_tag: 'Emilia_ab_11'` + `emby_ids` sauber an `/apply` sendet (inkl. `above_profile_fsk`-Titeln!).
6. **AK-F3 (`setBusy`, `?v=171`-Sync & 7-Dateien-Budget):** Es prüft, dass `setBusy(true)` `#tags-batch-source-tag-select` deaktiviert, keine `?v=170`-Reste in `gui/static/` verbleiben und das 7-Dateien-Zeilenbudget (`<= 7105`) eingehalten ist.
