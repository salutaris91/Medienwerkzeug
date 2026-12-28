---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-28
approval_quote: "ja go"
alex_option_choice: "Komplettpaket: Option A nach Anwenden + Fehler-Weiter-Knopf + Pre-Slice für Genres/Typ/FSK/Tag-Ausschluss (1A + 2A) + wählbare Blockgröße (50/100/200)"
alex_option_date: 2026-12-28
---

# Feature Briefing: Stapel-Tagging Durcharbeits-Fluss — Auto-Weiterladen, Pre-Slice für Genres/Typ/FSK/Tag-Ausschluss & wählbare Blockgröße (`ROADMAP #130`)

## 1. Problemstellung & Ziel

Aus Alex' Live-Handtest zu `v167` (`PR #225`, `ROADMAP #129`) und der gemeinsamen Wortlaut-Abstimmung ergeben sich vier eng zusammenhängende Verbesserungen für das zügige, unterbrechungsfreie Durcharbeiten großer Emby-Bibliotheken im Stapel-Tagging (`#modal-tags-batch-preview`, `gui/core/tags_batch.py`, `gui/static/js/tags_batch_ui.js`):

1. **Nahtloses Weiterarbeiten nach „Änderungen anwenden“ (Option A + Fehler-Weiter-Knopf):**
   - Bislang setzt `executeApply()` nach jedem `/apply` pauschal den gesamten Dialog zurück (`inv(); mode = 'apply';`), löscht alle aktiven Filter und blendet die Block-Navigation aus. Alex muss nach jedem Block zurück nach links auf *„Vorschau berechnen“* klicken und alle Filter neu setzen.
   - **Neu — Fehlerfreier Lauf (`0` Fehler, `0` NFO-Hinweise):** Oben bleibt das kompakte grüne Ergebnis-Banner (`#tags-batch-report`) sichtbar, und Medienwerkzeug lädt **automatisch ohne Zwischenklick** den nächsten Block nach — unter vollständigem Erhalt aller aktiven Filter (FSK, Typ, Genres, Tag-Ausschluss, *Nur Vorgemerkte*, Titelsuche, Blockgröße).
   - **Neu — Lauf mit Fehlern / NFO-Hinweisen (oder fehlgeschlagenes Auto-Nachladen):** Die Ansicht **stoppt bewusst** auf dem vollständigen Ergebnisbericht (alle Teilfehler/NFO-Hinweise bleiben sichtbar) und zeigt direkt unterhalb des Berichts in einem eigenen Geschwister-Container (`#tags-batch-continue-wrap`) den 1-Klick-Knopf `#btn-tags-batch-continue-next` (**„Mit dem nächsten Block fortfahren“** bzw. bei Einzelblock **„Mit offenen Titeln fortfahren“**), der mit einem Klick unter Erhalt aller vorherigen Filter die nächste Vorschau lädt.
2. **Vorfilterung vor dem Block-Schnitt auch für Genres (inkl. Nicht-Kinder-Genres), Medientyp (`Film`/`Serie`) & Tag-Ausschluss („Titel mit diesen Tags ausblenden“):**
   - Bislang sortiert der Server nur `presence_filter`, lokale übersprungene Titel, `only_prebooked` und `fsk_filter` vor dem Block-Schnitt aus; **Genres** und **Medientyp** filtern nur lokal nach dem Schnitt (halb-leere Blöcke), und ein Ausschluss anderer bereits vergebener Tags (z. B. beim Taggen von `emilia_ab_11` alle Titel ausblenden, die schon `emilia` tragen) fehlt noch ganz.
   - **Neu:** `POST /api/nas/tags-batch/preview` unterstützt zusätzlich die kombinierbaren, strikt validierten Pre-Slice-Parameter `media_type` (`"all" | "movie" | "tvshow"`), `include_genres` (`list[str]`), `exclude_genres` (`list[str]`) und `exclude_tags` (`list[str]`) sowie `summary.available_genres_all` und `summary.available_tags_all` (über die Basis-Menge **vor** den Ansichtsfiltern, damit Genre-Chips und Tag-Auswahl im UI nie verschwinden und Werte aus Block 2+ schon in Block 1 verfügbar sind!).
   - Im Frontend ergänzt `#tags-batch-filters` den neuen Filter **„Titel mit diesen Tags ausblenden“** (Dropdown-Platzhalter *„Tag zum Ausblenden wählen…“*, aktive abwählbare Chips **`− <tag> ×`** — Variante 1A). Der bestehende Such-Button `#btn-tags-batch-fsk-server-search` wird zum einheitlichen Vorfilter-Knopf mit klarem Wortlaut (Variante 2A): **`Filter auf alle Blöcke anwenden`** / **`Gesamtfilter aufheben`** — lokale Änderungen an FSK, Typ, Genres und Tag-Ausschluss reagieren weiter sofort synchron, und mit 1 Klick werden alle aktiven strukturellen Filter gemeinsam vor dem Block-Schnitt angewendet und beim Auto-Weiterladen beibehalten.
3. **Wählbare Blockgröße (`50` / `100` / `200` Titel pro Block, Standard `200`):**
   - Über `#tags-batch-page-size` lässt sich die Blockgröße zwischen **`50`**, **`100`** und **`200`** (Default `200`) wählen. Das harte Sicherheits- & Timeout-Schreiblimit `MAX_BATCH_ITEMS = 200` bleibt unangetastet (`page_size` strikt in `{50, 100, 200}` und `<= MAX_BATCH_ITEMS`).

## 2. Zielnutzer & Scope-Abgrenzung

- **Zielnutzer:** Alex (Heimserver-/Emby-Nutzer), der große Bibliotheken (`> 200` Titel) Block für Block ohne Leerlauf, ohne Filter-Neusetzen und ohne Timeout-Risiko pflegt.
- **Bewusst NICHT in diesem Briefing:**
  - Kein „Alle ohne Limit“ (`> 200` in einem einzelnen synchronen Apply-Request — bewusst gesperrt zum Schutz vor Emby-/Reverse-Proxy-/Browser-Timeouts).
  - Kein Chunked-Apply / Hintergrund-Job für `> 200` Schreibvorgänge (bleibt ggf. spätere Ausbaustufe).
  - Keine Änderung am Emby-Schreibpfad (`add_item_tags`, `remove_item_tags`), an `movie.nfo`/`tvshow.nfo`, an der lokalen Skipped-Persistenz (`data/tags_batch_skipped.json`) oder am `profile_gap`-FSK-Ausschlussverhalten.
  - Kein Anfassen der 7 Dateien des `7105`-Zeilen-Budgets (`collections.py`, `emby_connector.py`, `emby_pending.py`, `collection_artwork.py`, `collection_matcher.py`, `nfo_editor.js`, `collections_ui.js` — Ausnahme: zeilenneutraler 2-Zeilen-Import-Versionsbump `?v=167` → `?v=168` in `nfo_editor.js:8-9`).
  - Keine neuen Drittanbieter-Abhängigkeiten.

## 3. Architektur-Entscheidungen (ADRs)

### ADR-1: Streng validierte Pre-Slice-Filter `page_size`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags` & `available_*_all`
- **Entscheidung:** `POST /api/nas/tags-batch/preview` (`gui/core/tags_batch.py`) akzeptiert fünf neue, optionale, strikt validierte Lese-Parameter:
  - `page_size`: `int | None` (fehlend/`None` → `None`, effektive Blockgröße `eff_ps = MAX_BATCH_ITEMS` [wahrt `patch.object(tb, "MAX_BATCH_ITEMS", 2)` in Bestandstests!]; sonst strikt `not isinstance(raw, bool) and isinstance(raw, int) and raw in VALID_PAGE_SIZES` mit `VALID_PAGE_SIZES = (50, 100, 200)`, effektiv `min(raw, MAX_BATCH_ITEMS)`; jeder andere Typ/Wert → HTTP `400`).
  - `media_type`: `str | None` (fehlend/`None` → `"all"`; sonst strikt `isinstance(raw, str)` und `raw.strip().lower() in VALID_MEDIA_TYPE_FILTERS` mit `("all", "movie", "tvshow")`; sonst HTTP `400`).
  - `include_genres`, `exclude_genres`, `exclude_tags`: je `list[str] | None` (gemeinsamer Validierungshelfer: fehlend/`None` → `[]`; sonst strikt `isinstance(raw, list)` mit Roh-Länge `<= 200`, jedes Element `isinstance(x, str)`, nach `_CTRL_RE`-Bereinigung + `.strip()` nicht leer und `<= 60` Zeichen, case-insensitiv dedupliziert auf `<= 60` Einträge; sonst HTTP `400`).
- **Berechnungsreihenfolge in `_resolve_scope()` vor dem Slicing:**
  1. Scope auflösen & `present_in_scope_ids` erfassen.
  2. `profile_gap` / `presence_filter` → `hidden_already_present` / `hidden_missing`.
  3. Lokalen Übersprungen-Merker anwenden (`apply_skipped_filter=True`) → `hidden_skipped`.
  4. **Basis-Gesamtzähler & vollständige Genre-/Tag-Listen VOR allen Ansichtsfiltern berechnen:**
     - `prebooked_total`, `missing_fsk_total`, `other_rating_total`
     - **`available_genres_all = _avail_genres(items)`** (alle Genres über den gesamten Basis-Scope — verhindert das Verschwinden ausgeschlossener Genre-Chips im UI und zeigt Genres aus Block 2+ schon in Block 1!).
     - **`available_tags_all = _avail_tags(items)`** (alle in `item["current_tags"]` vorkommenden Tags über den gesamten Basis-Scope, case-insensitiv dedupliziert & `casefold`-sortiert).
  5. Kombinierbare Pre-Slice-Filter anwenden (bei **allen** bleiben `status == "error"`-Items sichtbar, damit Emby-Offline-Fehler nie verschluckt werden!):
     - `only_prebooked` (außer `profile_gap`) → `hidden_not_prebooked`
     - `fsk_filter` → `hidden_fsk`
     - `media_type` (`item["media_type"] == media_type`) → `hidden_media_type`
     - `include_genres` / `exclude_genres` (case-insensitiv auf `item["genres"]`; `exclude_genres` schlägt `include_genres`, exakt wie `filterBatchPreviewItems()` im Frontend!) → `hidden_genres`
     - `exclude_tags` (case-insensitiv auf `item["current_tags"]`: enthält ein Titel mindestens ein ausgeschlossenes Tag, wird er ausgeblendet) → `hidden_excluded_tags`
  6. Deterministisch sortieren und `items[offset : offset + eff_ps]` schneiden (`hm = (offset + len(page)) < tot`, `trunc = (tot > eff_ps or offset > 0)`).
  7. `limit_warning`: bei `trunc` weiterhin `f"Zeige {offset + 1}–{offset + len(page)} von {tot} Titeln (Limit: {eff_ps} pro Block)."` bzw. `Zeige 0 von {tot} …`.
  8. `summary` ergänzt abwärtskompatibel: `page_size` (`eff_ps`), `media_type_filter`, `include_genres`, `exclude_genres`, `exclude_tags`, `hidden_media_type`, `hidden_genres`, `hidden_excluded_tags`, `available_genres_all`, `available_tags_all`. Bestehendes `summary.available_genres` bleibt `_avail_genres(its)` (100 % abwärtskompatibel zu `test_roadmap_127_e2_filter_and_gap.py:49`), und `summary.max_batch_items` bleibt `MAX_BATCH_ITEMS` (`200`).
- **Klarstellung `apply_tags_batch()`:** Ignoriert alle Preview-Filterparameter (`page_size`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags`) und ruft `_resolve_scope(..., page_size=None)` unverändert mit hartem `MAX_BATCH_ITEMS = 200` auf.

### ADR-2: Gemeinsamer `hasApplyIssues`-Helper, Auto-Weiterladen (Option A) & Geschwister-Weiter-Knopf
- **Entscheidung:**
  - **Einheitlicher Helper `hasApplyIssues(data, httpOk = true)`** (von `renderTagsBatchApplyReport()` **und** `executeApply()` gemeinsam genutzt!):
    `!httpOk || !data?.ok || Boolean(data?.partial) || data?.emby_available === false || (Array.isArray(data?.failed_items) && data.failed_items.length > 0) || Number(data?.summary?.error || 0) > 0 || Number(data?.summary?.applied_nfo_warning || 0) + Number(data?.summary?.removed_nfo_warning || 0) > 0 || Boolean(data?.emby_error) || Boolean(data?.skipped_error)`.
    Damit entsteht niemals ein grünes Banner mit `role="status"` bei einem gestoppten Fehlerlauf.
  - **Geschwister-Container für `#btn-tags-batch-continue-next`:** Direkt unterhalb von `#tags-batch-report` (außerhalb von `#tags-batch-report`, als Geschwisterelement in `.mw-tb-col-right`!) liegt `<div id="tags-batch-continue-wrap" class="mw-tb-continue-wrap hidden"><button type="button" id="btn-tags-batch-continue-next" class="btn btn-secondary btn-xs mw-tb-continue-btn">Mit dem nächsten Block fortfahren</button></div>`. So bleibt `repBox.textContent` 100 % rein (`roadmap_128_tags_centered_ui.test.js:544` bleibt unverändert grün!), und die Footer-Invariante (`['btn-tags-batch-cancel', 'btn-tags-batch-apply']`) bleibt unberührt.
  - **Filter-Snapshot & `continueCtx`:** Vor `inv()` sichert `executeApply()` `continueCtx` mit `{ scope, offset: curOff, pageSize: curPageSize, wasPaged, hadMore, presence: curPresence, serverOnlyPrebooked: isOnlyPrebookedActive(), serverFskFilter: curServerFskFilter, serverMediaType: curServerMediaType, serverIncludeGenres: [...curServerIncludeGenres], serverExcludeGenres: [...curServerExcludeGenres], serverExcludeTags: [...curServerExcludeTags], fltSnapshot: { ...flt, includeGenres: new Set(flt.includeGenres), excludeGenres: new Set(flt.excludeGenres), excludeTags: new Set(flt.excludeTags) } }`.
  - **Smart Next Offset (`computeContinueOffset(ctx, applyData)`):**
    - Schrumpfende Läufe (`ctx.scope === 'profile_gap'`, `ctx.presence === 'missing'`, oder `ctx.presence === 'present'` bei `removedTotal > 0 || Number(applyData?.summary?.not_present || 0) > 0`): **`nextOffset = ctx.offset`** (getaggte/übersprungene/entfernte Titel sind aus der offenen Liste herausgefallen, die nächsten Titel rücken auf `ctx.offset` nach!).
    - Nicht-schrumpfende Läufe (`ctx.presence === 'all'`, oder `ctx.presence === 'present'` ohne Entfernen/Fehlen): **`nextOffset = ctx.hadMore ? ctx.offset + ctx.pageSize : ctx.offset`**.
  - **Auto-Clamp direkt im `try`-Block von `runPreview()` (kein `busy`-Konflikt!):**
    - Erhält `runPreview({ ..., autoClamp = false })` bei `autoClamp === true`, `off > 0`, `r?.ok && j?.ok`, `j.items.length === 0` und `Number(j.summary?.total_found || 0) > 0`, berechnet es `clampedOff = Math.max(0, Math.floor((tot - 1) / effPs) * effPs)` (mit `clampedOff < off`) und führt **genau einen zweiten `post('/api/nas/tags-batch/preview', { ...previewBody, offset: clampedOff })` direkt innerhalb desselben `try`-Blocks** aus (vor State-Commit und Rendering — kein `if (busy) return null`-Konflikt, kein Flackern, max. 1 Versuch!).
  - **Fehlerfreier Lauf (`!hasApplyIssues(j, r?.ok)`):**
    1. `setBusy(false)` im `finally` des Apply-Calls (vor dem Folge-Preview).
    2. Grünes Ergebnis-Banner in `#tags-batch-report` rendern; `restoreFiltersFromSnapshot(ctx.fltSnapshot)` (setzt sowohl `flt` als auch die DOM-Elemente `fltSt`/`fltMt`/`fltFsk`/`fltQ`!) aufrufen.
    3. Automatisch `runPreview({ offset: nextOffset, pageSize: ctx.pageSize, onlyPrebooked: ctx.serverOnlyPrebooked, fskFilter: ctx.serverFskFilter, mediaTypeFilter: ctx.serverMediaType, includeGenres: ctx.serverIncludeGenres, excludeGenres: ctx.serverExcludeGenres, excludeTags: ctx.serverExcludeTags, keepFilters: true, keepReport: true, autoClamp: true })` ausführen.
    4. `keepReport: true` bewahrt `#tags-batch-report` während `inv(keepF, { keepReport: true })`; geleert wird `#tags-batch-report` wieder bei manuellem *„Vorschau berechnen“*, Scope-/Tag-/Presence-Wechsel, Filter-Reset (auch lokal ohne Server-Filter!) oder erneutem Apply.
    5. **Fehler-Fallback bei gescheitertem Auto-Reload:** `runPreview()` gibt bei `!r?.ok` stets `{ ok: false, ...j }` (bzw. `null` im Catch) zurück. Erkennt `executeApply()` `!nextRes || !nextRes.ok`, stellt es `mode = 'apply'` und `setCounts(j.summary)` wieder her, behält das grüne Apply-Banner (`renderTagsBatchApplyReport(repBox, j, d)`), speichert `lastContinueCtx`, blendet `#tags-batch-continue-wrap` ein und setzt den Fokus auf `#btn-tags-batch-continue-next`!
  - **Lauf mit Fehlern oder NFO-Hinweisen (`hasApplyIssues(j, r?.ok)`):**
    1. **Kein** automatisches Nachladen (`mode = 'apply'`), volle Fehler-/Hinweisliste bleibt sichtbar.
    2. `lastContinueCtx` wird gespeichert, `#tags-batch-continue-wrap` wird eingeblendet (`Mit dem nächsten Block fortfahren` bei `wasPaged || hadMore`, sonst `Mit offenen Titeln fortfahren`) und Fokus wandert auf `#btn-tags-batch-continue-next` (da `#btn-tags-batch-apply` deaktiviert ist).
    3. Klick auf `#btn-tags-batch-continue-next` ruft `restoreFiltersFromSnapshot(ctx.fltSnapshot)` auf, leert `lastContinueCtx` (`clearContinueAction()`), und startet `runPreview({ ..., keepFilters: true, keepReport: false, autoClamp: true })`.
    4. `clearContinueAction()` (setzt `lastContinueCtx = null` + versteckt `#tags-batch-continue-wrap`) wird bei `inv()`, `close()`, `pageSizeSel`-Wechsel im `apply`/`idle`-Modus (damit kein toter Knopf stehen bleibt!), sowie bei jedem Scope-/Tag-/Presence-Wechsel aufgerufen. `setBusy(on)` deaktiviert auch `#tags-batch-page-size` und `#btn-tags-batch-continue-next`.

### ADR-3: Wählbare Blockgröße `#tags-batch-page-size`, Tag-Ausschluss (1A) & einheitlicher Vorfilter-Knopf (2A)
- **Entscheidung:**
  - **Blockgröße `#tags-batch-page-size` (sicher gegen `minDom`/`mockDom`-`selected`-Falle!):**
    - In `gui/static/index.html` in Schritt 2 (`#tags-batch-step-2`): `<select id="tags-batch-page-size" class="form-select form-select-sm mw-tb-in"><option value="50">50 pro Block</option><option value="100">100 pro Block</option><option value="200" selected>200 pro Block (Standard)</option></select>`.
    - **Zwingend wegen `minDom`/`mockDom`:** `initTagsBatchUI()` startet hart mit `let curPageSize = 200;` und setzt aktiv `if (pageSizeSel) pageSizeSel.value = String(curPageSize);` (liest initial **niemals** aus `pageSizeSel.value`, weil `minDom` `selected` ignoriert und sonst `'50'` stünde!). `curPageSize` überlebt `inv()` und `open()`.
    - `runPreview({ pageSize })` nutzt bei fehlendem `pageSize` `curPageSize` und sendet `page_size` **nur** wenn `effPageSize !== 200` (wahrt exakte Payload-Assertions in Bestandstests).
    - `getPagerMeta()` prüft defensiv: `const rawPs = Number(s.page_size ?? s.max_batch_items ?? 200); const ps = Number.isFinite(rawPs) && rawPs > 0 ? rawPs : 200;`.
    - Wechsel von `#tags-batch-page-size`: No-op bei `nextPs === curPageSize`; im `preview`-Modus Aufruf von `requestPreviewReload` auf `offset: 0` (mit Confirm-Schutz + `onCancel`-Rückstellung von `pageSizeSel.value` + Confirm-Skip-Sync); im `idle`/`apply`-Modus `curPageSize = nextPs; clearContinueAction();`.
  - **Tag-Ausschluss-Filter (`exclude_tags`, Variante 1A):**
    - In `#tags-batch-filters` (`gui/static/index.html`):
      - Container `#tags-batch-filter-exclude-tags-wrap` (sichtbar sobald mindestens 1 auswählbares Tag oder aktiver Ausschluss existiert) mit `<label for="tags-batch-filter-exclude-tag-select" class="mw-tb-lbl">Titel mit diesen Tags ausblenden</label>`, `<select id="tags-batch-filter-exclude-tag-select" class="mw-tb-in"><option value="">Tag zum Ausblenden wählen…</option></select>` und `<div id="tags-batch-filter-exclude-tags" class="mw-tb-wrap"></div>`.
      - Optionen im Dropdown stammen aus `profs` (Profile zuerst mit Label `Name (tag)`), `quick`, `embyTags`, `res.summary.available_tags_all` sowie `item.current_tags` (case-insensitiv dedupliziert, bereits ausgeschlossene Tags ausgeblendet). **Zwingend wegen `minDom`/`mockDom` (falsy `""`):** Nach dem Anhängen aller `<option>`-Elemente in `renderView()` immer explizit `exTagSel.value = '';` setzen!
      - `flt.excludeTags` wird exakt wie `flt.includeGenres`/`flt.excludeGenres` als **`Set` aus kleingeschriebenen Tag-Keys** geführt (in `resetFlt()` als `new Set()`, im `isF`-Check von `renderView()` mitgezählt, kompatibel zu `toGSet()`, `sameSet()` und `[...flt.excludeTags]`); die Anzeige-Schreibweise für die Chips `− <tag>` wird in `renderView()` aus der Tag-Pool-`Map` aufgelöst (analog zu `fltGenBox`). Wahl eines Tags fügt `tag.toLowerCase()` zu `flt.excludeTags` hinzu, setzt `exTagSel.value = ''`, rendert den Chip `− <tag>` mit Entfernen-Button `×` (`data-remove-exclude-tag="<tag>"`, `aria-label="Tag-Ausschluss <tag> aufheben"`), und ruft `clearConfirms(); syncAutoSelection(); renderView();` auf.
      - `filterBatchPreviewItems(items, filters)` unterstützt `excludeTags` (case-insensitiv gegen `it.current_tags`: trägt ein Titel ein ausgeschlossenes Tag, wird er ausgefiltert).
  - **Einheitlicher Vorfilter-Knopf (`#btn-tags-batch-fsk-server-search`, Variante 2A, bestehende ID beibehalten!):**
    - Server-State im Modal: `curServerFskFilter`, `curServerMediaType`, `curServerIncludeGenres` (`Set`), `curServerExcludeGenres` (`Set`), `curServerExcludeTags` (`Set`). Bei Legacy-Mocks ohne neue Summary-Felder fallen diese auf die gesendeten Request-Werte (`nextMt`, `nextInc`, `nextExc`, `nextExcTags`, lowercase via `toGSet()`) zurück!
    - `hasAnyServerViewFilter()` = `curServerFskFilter !== 'all' || curServerMediaType !== 'all' || curServerIncludeGenres.size > 0 || curServerExcludeGenres.size > 0 || curServerExcludeTags.size > 0`.
    - `hasAnyLocalStructuralFilter()` = `flt.fsk !== 'all' || flt.mediaType !== 'all' || flt.includeGenres.size > 0 || flt.excludeGenres.size > 0 || flt.excludeTags.size > 0`.
    - `hasLocalServerFilterDiff()` vergleicht `flt` case-insensitiv gegen `curServer*`.
    - Sichtbar bei `(isPaged && hasAnyLocalStructuralFilter()) || hasAnyServerViewFilter()`.
    - **Zwei klare Texte (Variante 2A):**
      1. Lokale strukturelle Filter weichen vom Server ab (`hasLocalServerFilterDiff() && hasAnyLocalStructuralFilter()`): **`Filter auf alle Blöcke anwenden`** → lädt alle aktiven strukturellen Filter (`fsk_filter`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags`) samt `onlyPrebooked: isOnlyPrebookedActive()` und `pageSize: curPageSize` gemeinsam auf `offset: 0` nach.
      2. Server-Filter aktiv & deckungsgleich (oder alle lokalen strukturellen Filter auf neutral gestellt): **`Gesamtfilter aufheben`** → setzt `fsk='all'`, `mediaType='all'`, `includeGenres`, `excludeGenres`, `excludeTags` zurück und **behält dabei `onlyPrebooked: isOnlyPrebookedActive()` sowie `flt.status`/`flt.query`** (`roadmap_129_tags_polish_ui.test.js:636-640`!). *(Nur `#btn-tags-batch-filter-reset` setzt auch `onlyPrebooked`, `status`, `query` und `repBox` zurück.)*
    - `#tags-batch-filters` bleibt offen, sobald `all.length > 0 || curServerOnlyPrebooked || hasAnyServerViewFilter()`.
    - Wechsel von `fltFsk` → `'all'` (bei aktivem `curServerFskFilter !== 'all'`) und `fltMt` → `'all'` (bei aktivem `curServerMediaType !== 'all'`) heben den jeweiligen Server-Filter über `requestPreviewReload` (mit `onCancel`-Rückstellung) auf; nach `clearConfirms()` wird sowohl bei `fltFsk` als auch bei `fltMt` explizit `<select>.value = nextVal` nachgezogen (Confirm-Skip-Schutz).
    - `getResultGenres(res)` nutzt `res?.summary?.available_genres_all ?? res?.summary?.available_genres`.
    - `emptyText`: Hinweis auf den Vorfilter-Knopf links erscheint genau dann, wenn `all.length > 0 && vis.length === 0 && isPaged && hasLocalServerFilterDiff() && hasAnyLocalStructuralFilter()` (nennt `${ps}er-Block` und `Filter auf alle Blöcke anwenden`); bei `hidden_fsk > 0` bleibt das Wort `FSK-Stufe` erhalten (`roadmap_129_tags_polish_ui.test.js:287`); zusätzlich ehrliche Leertexte für `hidden_media_type > 0`, `hidden_genres > 0` und `hidden_excluded_tags > 0`.
    - `runPreview()` sendet `media_type` nur wenn `!== 'all'`, `include_genres`/`exclude_genres`/`exclude_tags` nur wenn nicht leer, `page_size` nur wenn `!== 200`.

### ADR-4: Synchrones Cache-Busting (`?v=167` → `?v=168`) & CSS-Invarianten
- **Entscheidung:** Synchroner Bump `?v=167` → `?v=168` über alle Static-Dateien und gepinnten Frontend-Tests. Neue CSS-Regeln ausschließlich am Dateiende von `gui/static/style.css` unter `/* ROADMAP #130 Durcharbeits-Fluss & Blockgröße (5-Theme WCAG-AA) */` — kein `in oklch`, kein `color-mix(`, kein `color: var(--accent)`; innerhalb `@media (forced-colors: active)` streng nur einzelne CSS-Systemfarb-Keywords (`ButtonFace`, `ButtonText`, `Canvas`, `CanvasText`, …); `:focus-visible` & Mobile `<= 640px` `min-height: 36px` für `#btn-tags-batch-continue-next`, `#tags-batch-page-size`, `#tags-batch-filter-exclude-tag-select` und `.mw-tb-extag-chip-rm`.

---

## 4. Akzeptanzkriterien

### Etappe 1 (`E1` — Backend: `page_size`, Pre-Slice `media_type` / `include_genres` / `exclude_genres` / `exclude_tags`, `available_*_all`, `API.md` & `ROADMAP.md`)

- [ ] **E1-AK1 (Wählbare Blockgröße `page_size` in `gui/core/tags_batch.py`):**
  Es prüft, dass `preview_tags_batch()` (`POST /api/nas/tags-batch/preview`):
  1. `page_size` optional akzeptiert: fehlend/`None` nutzt `MAX_BATCH_ITEMS` (wahrt gepatchtes `MAX_BATCH_ITEMS = 2` in Bestandstests); gesetzter Wert muss strikt `int` (nicht `bool`!) in `VALID_PAGE_SIZES = (50, 100, 200)` sein — jeder andere Wert (`0`, `-1`, `25`, `201`, `500`, `True`, `"50"`, `50.0`) wirft `TagsBatchValidationError` (HTTP `400`).
  2. bei `page_size = 50` oder `100` (effektiv `min(page_size, MAX_BATCH_ITEMS)`) Slicing, `offset`, `has_more`, `truncated`, `limit_warning` (`Zeige 1–50 von N …`) und `summary.page_size` exakt auf die gewählte Blockgröße anwendet, während `summary.max_batch_items` weiterhin `MAX_BATCH_ITEMS` (`200`) bleibt und `apply_tags_batch()` alle Preview-Parameter ignoriert sowie das harte Schreiblimit `MAX_BATCH_ITEMS = 200` unverändert durchsetzt.
- [ ] **E1-AK2 (Pre-Slice-Filter `media_type`, `include_genres`, `exclude_genres`, `exclude_tags` & `available_*_all`):**
  Es prüft, dass `preview_tags_batch()`:
  1. `media_type` strikt als `str | None` (`"all" | "movie" | "tvshow"`, fehlend/`None` → `"all"`, sonst HTTP `400`) sowie `include_genres`, `exclude_genres` und `exclude_tags` strikt als `list[str] | None` (Roh-Länge `<= 200`, jedes Element nicht-leerer String nach `_CTRL_RE`-Strip `<= 60` Z., dedupliziert `<= 60`, sonst HTTP `400`) validiert.
  2. `summary.available_genres_all` und `summary.available_tags_all` über die gesamte Basis-Menge **vor** `only_prebooked`, `fsk_filter`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags` und Block-Schnitt berechnet (während `summary.available_genres` weiterhin `_avail_genres(its)` der aktuellen Seite bleibt).
  3. `media_type`, `include_genres`, `exclude_genres` (`exclude` schlägt `include`) und `exclude_tags` (case-insensitiv gegen `item["current_tags"]`) **vor** dem Block-Schnitt (`page_size`) anwendet und frei mit `presence_filter`, `skipped`, `only_prebooked` und `fsk_filter` kombiniert — passende Titel aus Position `> 200` (bzw. `> 50`) rücken in Block 1 nach, und `status == "error"`-Items bleiben immer sichtbar.
  4. `summary` um `page_size`, `media_type_filter`, `include_genres`, `exclude_genres`, `exclude_tags`, `hidden_media_type`, `hidden_genres`, `hidden_excluded_tags`, `available_genres_all` und `available_tags_all` ergänzt und strikt **read-only** bleibt.
- [ ] **E1-AK3 (`API.md`, `ROADMAP.md` & Backend-Tests):**
  Es prüft, dass `API.md` alle neuen Preview-Parameter und Summary-Felder dokumentiert, `ROADMAP.md` `## 130.` anlegt (Status in Arbeit / E1 Backend umgesetzt) und `tests/test_roadmap_130_tags_flow_filters.py` alle `E1-AK1..E1-AK3` vollständig abdeckt (inkl. `page_size`, `media_type`, `include_genres`/`exclude_genres`, `exclude_tags`, `available_genres_all`/`available_tags_all`, `> 200` Pre-Slice-Nachrücken, Emby-`error`-Erhalt, `profile_gap` mit `exclude_genres` & `exclude_tags`, `400`-Fehlpfade, Read-only-Invariante; Doku-Test prüft robust auf `"## 130."` und `"E1 Backend"`, NICHT auf den Zwischenstand `"E1 Backend umgesetzt"`!). Alle bestehenden Backend-Tests bleiben 100 % grün.

### Etappe 2 (`E2` — Frontend: Option A Auto-Weiterladen + Geschwister-Weiter-Knopf, Blockgröße `50/100/200`, Tag-Ausschluss 1A, Vorfilter-Knopf 2A, CSS & `?v=168`)

- [ ] **E2-AK1 (Auto-Weiterladen bei 0 Fehlern & Geschwister-Weiter-Knopf `#btn-tags-batch-continue-next`):**
  Es prüft, dass in `gui/static/js/tags_batch_ui.js` und `gui/static/index.html`:
  1. Ein gemeinsamer Helper `hasApplyIssues(data, httpOk)` sowohl von `renderTagsBatchApplyReport()` als auch von `executeApply()` genutzt wird (inkl. `emby_available === false`, `partial`, `failed_items`, `error`, `applied_nfo_warning`, `removed_nfo_warning`, `emby_error`, `skipped_error`).
  2. Nach fehlerfreiem `/apply` (`!hasApplyIssues`) `restoreFiltersFromSnapshot(ctx.fltSnapshot)` alle Filter inkl. DOM-Selects/Input wiederherstellt und automatisch `runPreview({ ..., keepFilters: true, keepReport: true, autoClamp: true })` mit `nextOffset` (schrumpfende Läufe inkl. `present` bei `removedTotal > 0 || not_present > 0`: gleicher `offset`; Modus `all` bei `hadMore`: `offset + pageSize`) lädt — während `#tags-batch-report` als grünes Erfolgs-Banner sichtbar bleibt. Der einmalige `autoClamp`-Retry läuft als zweiter `post()` direkt im selben `try`-Block von `runPreview()` (kein `busy`-Konflikt!).
  3. Schlägt der automatische Folge-Preview fehl (`!nextRes || !nextRes.ok`), stellt `executeApply()` `mode = 'apply'` & `setCounts(applyJson.summary)` wieder her, behält das grüne Apply-Banner, zeigt die Fehlermeldung in `#tags-batch-error-inline`, blendet `#tags-batch-continue-wrap` ein und fokussiert `#btn-tags-batch-continue-next`.
  4. Bei `hasApplyIssues` erfolgt **kein** Auto-Reload (`mode === 'apply'`); `#tags-batch-continue-wrap` direkt unterhalb von `#tags-batch-report` (außerhalb `repBox`, sodass `repBox.textContent` unberührt bleibt!) zeigt `#btn-tags-batch-continue-next` (*„Mit dem nächsten Block fortfahren“* bei Mehrblock, *„Mit offenen Titeln fortfahren“* bei Einzelblock) und erhält Fokus. Klick darauf stellt alle vorherigen Filter wieder her und lädt die nächste Vorschau. `clearContinueAction()` versteckt den Knopf bei `inv()`, `close()`, `pageSizeSel`-Wechsel im `apply`-Modus und Scope-/Tag-/Presence-Wechsel; lokaler Filter-Reset leert ebenfalls `repBox` und `clearContinueAction()`. `setBusy(on)` deaktiviert auch `#tags-batch-page-size` und `#btn-tags-batch-continue-next`.
- [ ] **E2-AK2 (Wählbare Blockgröße `#tags-batch-page-size` — `50` / `100` / `200`, `minDom`-sicher):**
  Es prüft, dass:
  1. `gui/static/index.html` in `#tags-batch-step-2` `<select id="tags-batch-page-size">` mit `50`, `100`, `200` (`selected`) enthält; `initTagsBatchUI()` startet fest mit `curPageSize = 200` und setzt `if (pageSizeSel) pageSizeSel.value = '200';` aktiv (sicher gegen `minDom`!).
  2. `runPreview()` fehlendes `pageSize` auf `curPageSize` setzt und `page_size` nur sendet, wenn `!== 200`; `getPagerMeta()` defensiv `ps > 0 ? ps : 200` aus `s.page_size ?? s.max_batch_items ?? 200` nutzt.
  3. Wechsel von `#tags-batch-page-size` im `preview`-Modus über `requestPreviewReload` (mit Confirm-Schutz, `onCancel`-Reset & Confirm-Skip-Sync; No-op bei `nextPs === curPageSize`) auf `offset: 0` neu lädt und im `idle`/`apply`-Modus `curPageSize` aktualisiert + `clearContinueAction()` ausführt.
- [ ] **E2-AK3 (Tag-Ausschluss 1A & einheitlicher Vorfilter-Knopf 2A für FSK + Typ + Genres + Tag-Ausschluss):**
  Es prüft, dass:
  1. `filterBatchPreviewItems(items, filters)` `excludeTags` (case-insensitiv gegen `it.current_tags`) filtert.
  2. `#tags-batch-filters` den Bereich **„Titel mit diesen Tags ausblenden“** (`#tags-batch-filter-exclude-tags-wrap`, `<select id="tags-batch-filter-exclude-tag-select">` mit Platzhalter *„Tag zum Ausblenden wählen…“*, Chips `#tags-batch-filter-exclude-tags` mit `− <tag>` + `×`-Button, XSS-sicher via `textContent`) anbietet und aus Profilen, Favoriten-Tags, `embyTags`, `available_tags_all` & `item.current_tags` speist.
  3. `getResultGenres(res)` `available_genres_all ?? available_genres` nutzt; `curServerMediaType`/`curServerIncludeGenres`/`curServerExcludeGenres`/`curServerExcludeTags` bei Legacy-Mocks sauber auf die gesendeten Werte zurückfallen.
  4. `#btn-tags-batch-fsk-server-search` sich bei `(isPaged && hasAnyLocalStructuralFilter()) || hasAnyServerViewFilter()` zeigt: Text **`Filter auf alle Blöcke anwenden`** bei abweichenden lokalen Filtern bzw. **`Gesamtfilter aufheben`** bei aktivem deckungsgleichem Server-Filter (behält `onlyPrebooked: isOnlyPrebookedActive()` sowie `flt.status`/`flt.query`!).
  5. `#tags-batch-filters` bleibt bei `all.length > 0 || curServerOnlyPrebooked || hasAnyServerViewFilter()` offen; `fltFsk` → `'all'` und `fltMt` → `'all'` heben den jeweiligen Server-Filter mit `onCancel`-Schutz & Confirm-Skip-Sync auf; `emptyText` zeigt den Block-Hinweis nur bei `isPaged && hasLocalServerFilterDiff() && hasAnyLocalStructuralFilter()`, wahrt `FSK-Stufe` bei `hidden_fsk > 0` und unterscheidet ehrlich `hidden_media_type`, `hidden_genres` und `hidden_excluded_tags`. Pager, Filter-Reset, `restoreSkipped()` und Option-A-Auto-Reload reichen alle aktiven Server-Filter verlustfrei weiter.
- [ ] **E2-AK4 (5-Theme WCAG-AA CSS, `?v=168`-Sync, Projekt-Invarianten, `ROADMAP.md` & Frontend-Tests):**
  Es prüft, dass:
  1. `gui/static/style.css` neue Regeln ausschließlich am Dateiende unter `/* ROADMAP #130 Durcharbeits-Fluss & Blockgröße (5-Theme WCAG-AA) */` ergänzt (alle bestehenden Sektionskommentare unverändert, kein `in oklch`, kein `color-mix(`, kein `color: var(--accent)`, Single-Keyword-Systemfarben in `@media (forced-colors: active)`, `:focus-visible` & Mobile `<= 640px` `min-height: 36px` für `#btn-tags-batch-continue-next`, `#tags-batch-page-size`, `#tags-batch-filter-exclude-tag-select` und `.mw-tb-extag-chip-rm`).
  2. Synchrones Cache-Busting `?v=167` → `?v=168` über alle Static-Dateien und gepinnten Frontend-Tests; alle Projekt-Invarianten (`app.js` = 12 Imports, `film_wizard.js` = 3 Imports, `nfo_editor.js` `<= 1073` Zeilen & 32 Exports, `tags_settings_ui.js` = 0 lokale Imports, 7-Dateien-Summe `<= 7105`, Footer-Buttons `['btn-tags-batch-cancel', 'btn-tags-batch-apply']`, `ROADMAP.md` `## 130.` auf `[x] erledigt`) bleiben grün.
  3. Neue Testsuite `tests/frontend/roadmap_130_tags_flow_ui.test.js` deckt `E2-AK1..E2-AK4` vollständig ab; `npm run test:frontend` und `python3 -m unittest tests/test_roadmap_130_tags_flow_filters.py` laufen vollständig grün.

---

## 5. Etappen

### E1 — Backend: Wählbare Blockgröße `page_size` & Pre-Slice für `media_type`, `include_genres`, `exclude_genres`, `exclude_tags` + `available_*_all`
- **Ziel:** Abwärtskompatible, streng validierte und strikt lesende Pre-Slice-Erweiterung in `gui/core/tags_batch.py` (`page_size` `50/100/200`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags`, `available_genres_all`, `available_tags_all`), Doku in `API.md` & `ROADMAP.md` (`## 130.`) sowie umfassende Backend-Tests.
- **Akzeptanzkriterien:** `E1-AK1`, `E1-AK2`, `E1-AK3`
- **Erlaubte Dateien:**
  - `gui/core/tags_batch.py`
  - `API.md`
  - `ROADMAP.md`
  - `tests/test_*.py`
- **Diff-Schätzung:** ~16–25 KB.
- **Worker-Profil:** `standard` (Pre-Slice-Kombination inkl. `exclude_tags`, strikte Eingabevalidierung, `MAX_BATCH_ITEMS`-Patch-Kompatibilität & vollständige Regressionstests).
- **Abbruchkriterium:** Stopp, falls `page_size > MAX_BATCH_ITEMS` oder Nicht-`{50,100,200}` durchgelassen wird, `apply_tags_batch()` das harte `200`-Limit aufweicht, `preview_tags_batch()` auf Disk schreibt, das `7105`-Budget berührt wird oder bestehende Backend-Tests fehlschlagen.

### E2 — Frontend: Option A Auto-Weiterladen + Geschwister-Weiter-Knopf, Blockgröße `50/100/200`, Tag-Ausschluss 1A, Vorfilter-Knopf 2A, CSS & `?v=168`
- **Ziel:** Vollständiger, ruhiger Durcharbeits-Fluss im Stapel-Dialog (`tags_batch_ui.js`, `index.html`, `style.css`), synchrones `?v=168`, `ROADMAP.md` `## 130.` auf `[x] erledigt` sowie gezielter Nachzug der betroffenen Bestands-Tests und neue Testsuite `roadmap_130_tags_flow_ui.test.js`.
- **Akzeptanzkriterien:** `E2-AK1`, `E2-AK2`, `E2-AK3`, `E2-AK4`
- **Erlaubte Dateien:**
  - `gui/static/index.html`
  - `gui/static/style.css`
  - `gui/static/app.js`
  - `gui/static/js/nfo_ui.js`
  - `gui/static/js/nfo_editor.js`
  - `gui/static/js/film_wizard.js`
  - `gui/static/js/series_wizard.js`
  - `gui/static/js/tags_batch_ui.js`
  - `gui/static/js/tags_modal_ui.js`
  - `gui/static/js/tags_manage_ui.js`
  - `ROADMAP.md`
  - `tests/frontend/*.test.js`
- **Diff-Schätzung:** ~34–50 KB.
- **Worker-Profil:** `standard` (Apply→Auto-Reload-Zustandsmaschine mit Filter-Snapshot & In-Try-Auto-Clamp, Geschwister-Weiter-Knopf, Tag-Ausschluss 1A, einheitlicher Vorfilter-Knopf 2A, `minDom`-sichere Blockgröße, 5-Theme-CSS & Test-Nachzug).
- **Abbruchkriterium:** Stopp, falls eine Projekt-Invariante (`12` Imports `app.js`, `3` `film_wizard.js`, `<= 1073` Zeilen `nfo_editor.js`, `0` Imports `tags_settings_ui.js`, `<= 7105` 7-Dateien-Summe, Footer-Buttons, `?v=168`-Sync, Single-Keyword-`forced-colors`) verletzt wird, bei Fehlern/NFO-Hinweisen fälschlich automatisch weitergeladen wird oder bestehende Fehler-/Sicherheits-Assertions abgeschwächt werden.

### E3 — Code-, Logik- & Bedienbarkeits-Feinschliff aus den parallelen internen Reviews
- **Ziel:** Alle Befunde (`7` wichtig, `6` kosmetisch) aus dem unabhängigen End-to-End-Code-Review und dem Bedienbarkeits-/Barrierefreiheits-Review auf Commit `31e7f0d` minimal, sauber und rückwärtskompatibel beheben, ohne neue Features hinzuzufügen.
- **Akzeptanzkriterien:**
  - **E3-AK1 (Filter-Erhalt, `pageSizeSel`-Sync, Server-Filter-Abbau & Backend-Steuerzeichen):**
    1. `gui/static/js/tags_batch_ui.js` (`runPreview()`): Bei `keepFilters === true` und unverändertem Server-Filter dürfen lokale Zusatzfilter in `flt` (`excludeGenres`, `excludeTags`, `includeGenres`, `fsk`, `mediaType`) **nicht** durch `curServer*` überschrieben werden (lokale Erweiterungen über einem aktiven Gesamtfilter überleben Auto-Weiterladen, Weiter-Knopf, Pager & Blockgrößenwechsel, sodass keine ausgeblendeten Titel ungewollt wieder angehakt werden).
    2. Schlägt `runPreview()` mit HTTP-Fehler (`!r?.ok || !j?.ok`) oder Netzwerkfehler (`catch`) fehl, wird `if (pageSizeSel) pageSizeSel.value = String(curPageSize);` sauber zurückgestellt.
    3. Wird ein über `×` entfernter Tag-Ausschluss-Chip (oder ein abgewählter Genre-Chip / das Kinder-Preset) aus einem serverseitig aktiven Set (`curServerExcludeTags`, `curServerIncludeGenres`, `curServerExcludeGenres`) entfernt, löst dies analog zu `fltFsk`/`fltMt` direkt `requestPreviewReload` (mit Confirm-Schutz & `onCancel`-Rückstellung) aus, damit kein unsichtbarer Server-Filter hängen bleibt.
    4. `restoreSkipped()` übergibt `onlyPrebooked: isOnlyPrebookedActive()` (statt `curServerOnlyPrebooked`); bei `autoClamp && off > 0 && itemsLen === 0 && tot === 0` wird `curOff = 0` gesetzt (kein Pager auf „Block 2 (0 von 0)“).
    5. `gui/core/tags_batch.py` (`_matches_exclude_tags()`): Bereinigt Steuerzeichen analog zu `_avail_tags()` via `_CTRL_RE.sub("", t).strip().casefold()`.
  - **E3-AK2 (Layout-Klarheit, Fehler-Stopp-Offset & Retry-Fähigkeit):**
    1. `gui/static/index.html`: `#tags-batch-report` samt Geschwister-Container `#tags-batch-continue-wrap` (und einem neuen kleinen Geschwister-Hinweis `<div id="tags-batch-auto-next-hint" class="mw-tb-mut mw-tb-auto-next-hint hidden" role="status" aria-live="polite"></div>` direkt darunter — außerhalb von `#tags-batch-report`, sodass `repBox.textContent` 100 % unverändert bleibt!) sitzen oben in `.mw-tb-col-right` direkt unter `#tags-batch-error-inline`. `#btn-tags-batch-fsk-server-search` sitzt ganz unten am Ende von `#tags-batch-filters` (direkt unter `#tags-batch-filter-exclude-tags-wrap`).
    2. Nach erfolgreichem Option-A-Auto-Reload zeigt `#tags-batch-auto-next-hint` klar *„Gerade gespeichert — der nächste Block steht darunter bereit.“* (bzw. bei `0` offenen Titeln *„Gerade gespeichert — alle offenen Titel in diesem Bereich sind erledigt.“*; geleert bei `inv()` ohne `keepReport`, `close()`, lokalem Filter-Reset oder manuellem *„Vorschau berechnen“*).
    3. Bei fehlgeschlagenem `/apply` (`!r?.ok` **und** `catch (e)`): `continueCtx.nextOffset = continueCtx.offset` behalten (gescheiterten Block niemals überspringen!), in beiden Fällen `showContinueAction(continueCtx)` + `foc(btnContinueNext)` anbieten, und in `#tags-batch-list` statt des Idle-Tutorials einen ehrlichen kurzen Fehler-Leertext zeigen.
    4. `btnContinueNext`-Handler arbeitet `async`: bei `!nextRes || !nextRes.ok` bleibt der Weiter-Knopf wiederholbar (`showContinueAction(ctx)` + Fokus); nach erfolgreichem Laden wandert der Fokus sinnvoll in den geladenen Bereich (`appBtn` wenn aktiv, sonst `prevBtn`).
  - **E3-AK3 (Tastatur-Fokus, Alltagstexte, `forced-colors` & Tests):**
    1. Beim Entfernen eines Tag-Ausschluss-Chips (`×`) wandert der Fokus deterministisch auf den nächsten verbleibenden Chip-`×`-Button oder `#tags-batch-filter-exclude-tag-select`; beim Wählen des letzten Dropdown-Eintrags (wenn `#tags-batch-filter-exclude-tag-select` sich deaktiviert) wandert der Fokus auf den neuen Chip-`×`-Button.
    2. Mobil-neutraler Wortlaut *„unter ‚Filter‘ ‚Filter auf alle Blöcke anwenden‘ nutzen“* (statt *„links“*), präzisierte Kombi-Leertexte bei `hiddenNotPrebooked` (bei Kombination mit `hiddenFsk` nur *„Zurücksetzen“* für alle Titel nennen; bei `hiddenMediaType`/`hiddenGenres`/`hiddenExcludedTags` + `hiddenNotPrebooked` *„vorgemerkten“* ergänzen), und `opacity: 1` für deaktivierte Buttons in `@media (forced-colors: active)` (`gui/static/style.css`).
    3. Regressionstests in `tests/frontend/roadmap_130_tags_flow_ui.test.js` & `tests/test_roadmap_130_tags_flow_filters.py` decken alle E3-Punkte ab; `python3 -m unittest discover -s tests -p "test_roadmap_12*.py" && python3 -m unittest tests/test_roadmap_130_tags_flow_filters.py && npm run test:frontend` vollständig grün.
- **Erlaubte Dateien:**
  - `gui/core/tags_batch.py`
  - `gui/static/index.html`
  - `gui/static/js/tags_batch_ui.js`
  - `gui/static/style.css`
  - `tests/test_roadmap_130_tags_flow_filters.py`
  - `tests/frontend/roadmap_130_tags_flow_ui.test.js`
  - `tests/frontend/roadmap_129_tags_polish_ui.test.js`
- **Diff-Schätzung:** ~10–18 KB.
- **Worker-Profil:** `light` (eng begrenzte, vollständig benannte Logik-, Layout-, Fokus- und Text-Nachbesserungen).
- **Abbruchkriterium:** Stopp, falls `?v=168`-Sync, `7105`-Zeilen-Budget, `forced-colors` (Single-Keyword-Systemfarben) oder irgendein bestehender Backend-/Frontend-Test verletzt wird.

---

## 6. Explizit begründete Bestands-Test-Anpassungen in `E2`

- **`?v=167` → `?v=168`** in allen gepinnten Frontend-Tests (reine Versionsnummern-Synchronisation).
- **Nachzug für Option A (automatisches Weiterladen nach fehlerfreiem `/apply`):**
  - `tests/frontend/roadmap_127_e2_filter_and_gap.test.js` (Z. 79–90), `tests/frontend/roadmap_127_ux_polish.test.js` (Z. 104–105), `tests/frontend/roadmap_127_ux_feinschliff_e2.test.js` (Z. 169–170) und `tests/frontend/roadmap_129_tags_polish_ui.test.js` (Z. 387–428): Auf ein fehlerfreies `runApply()` folgt nun unmittelbar der automatische `/preview`-Reload. Assertions auf den Apply-Request prüfen gezielt den `/apply`-Eintrag (`reqs.filter((r) => r.u.endsWith('/apply')).at(-1)`) statt `reqs.at(-1)` — sämtliche Payload-Assertions (`emby_ids`, `remove_emby_ids`, `skipped_emby_ids`, fehlendes `offset`/`presence_filter`) bleiben 100 % unverändert strikt!
  - `tests/frontend/roadmap_129_tags_polish_ui.test.js:185-190`: Die Prüfung, dass `#tags-batch-count-prebooked` im `apply`-Modus `disabled` ist, prüft dies gezielt auf einem Apply-Lauf mit Hinweis/Teilfehler (wo `mode === 'apply'` bewusst stehen bleibt).
  - `tests/frontend/roadmap_129_tags_polish_ui.test.js:401`: Nach dem fehlerfreien Skip-only-Apply (`skipped_recorded: 3, error: 0`) lädt Option A direkt die aktualisierte Vorschau nach (Z. 400 auf `#tags-batch-report` bleibt dank `keepReport: true` unverändert grün; Z. 401 prüft statt der statischen Skip-only-Leerliste den automatischen `/preview`-Folgeabruf bzw. die statische Skip-only-Leerliste bei gestopptem Fehlerlauf).
- **Nachzug für den einheitlichen Vorfilter-Knopf 2A (`tests/frontend/roadmap_129_tags_polish_ui.test.js:280, 286, 291, 626, 627, 655`):** Anpassung der erwarteten Button- und `emptyText`-Texte von `#btn-tags-batch-fsk-server-search` auf die neuen, alle strukturellen Filter umfassenden Labels (`Filter auf alle Blöcke anwenden` / `Gesamtfilter aufheben`).
- **Unverändert geschützt (keine Anpassung nötig):** `tests/frontend/roadmap_128_tags_centered_ui.test.js:544` bleibt 100 % unberührt, weil `#btn-tags-batch-continue-next` im eigenen Geschwister-Container `#tags-batch-continue-wrap` außerhalb von `#tags-batch-report` gerendert wird.
- **Hinweis für `E1`-Test `tests/test_roadmap_130_tags_flow_filters.py`:** Prüft in `ROADMAP.md` robust auf `"## 130."` und `"E1 Backend"` (NICHT auf `"E1 Backend umgesetzt"`), damit der Test nach dem E2-Wechsel auf `[x] erledigt` in CI grün bleibt.
