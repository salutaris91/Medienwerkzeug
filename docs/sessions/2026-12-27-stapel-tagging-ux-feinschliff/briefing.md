---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-27
approval_quote: "ja Go, Revbiewer deepseek"
---

# Feature Briefing: Stapel-Tagging UX-Feinschliff & 200er-Block-Filter `only_missing` (Weg 1)

## 1. Problemstellung

Nach dem Live-Handtest von `v164` (`PR #222`) auf dem NAS und der abgeschlossenen Kreativteam-Beratung (`docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/synthese.md`, Rollen: `produktberater`, `grafiker`, `advocatus`, 4 synthetische UI-Screenshots) bestehen sieben konkrete Alltags-Reibungen im Stapel-Tagging (`#widget-tags-batch`, `#modal-tags-batch-preview`, `gui/core/tags_batch.py`):

1. **Dauer-Warnbalken beim normalen Filtern:** `tags_batch_ui.js` kennt bislang keinen Auswahlmodus (`auto` vs. `manual`). Jeder FSK- oder Genre-Filter lässt die ursprüngliche Vorauswahl unverändert und löst sofort den gelben Warnbalken aus.
2. **Bereits getaggte Titel verstopfen 200er-Blöcke (Option 2B):** In `category`, `folder` und `collection` landen bereits getaggte Titel (`already_present`) vor dem `MAX_BATCH_ITEMS = 200`-Schnitt in Block 1 (`gui/core/tags_batch.py:299-302`), sodass ungetaggte Titel aus Platz 201+ nicht nachrücken können und Alex unnötig durch Blöcke voller bereits erledigter Titel blättern muss.
3. **Unklare 200er-Block- & Auswahl-Kommunikation (Option 1A):** Limitbanner (`#tags-batch-limit-info`) und Pager (`#tags-batch-pager-info`) wiederholen sich redundant; beim Blättern (`runPreview({ offset })`) gehen manuelle Abwahlen im aktuellen Block bislang lautlos verloren, und der Anwenden-Knopf nennt weder Anzahl noch Blockbezug.
4. **Fehlender `:disabled`-Stil am Hauptknopf:** In `gui/static/style.css:630-651` fehlt eine `:disabled`-Regel für `.btn-primary` — „Tags jetzt anwenden“ leuchtet bereits im Leerzustand in voller Signalfarbe.
5. **Gedrehte Button-Hierarchie & unklare Schrittfolge:** Auf der Werkzeug-Karte stehen die Knöpfe umgekehrt (*Verwalten* links, *Stapel-Vorschau* rechts); im Modal fehlen links klare 1-2-Schritte inkl. direktem Startknopf *„Vorschau berechnen“* und rechts ein erklärender 1-2-3-Leerzustand.
6. **Unruhige `0`-Pillen & dauerhaft aufgeklappter NFO-Block:** Vier bunte `0`-Badges im Leerzustand wirken wie klickbare Buttons; der mehrzeilige Additiv-/NFO-Hinweis belegt permanent vertikalen Platz links.
7. **Unklarer Begriff „Schnell-Tags“:** Der Begriff *„Schnell-Tags“* ist für Endnutzer nicht selbsterklärend und wird auf vier UI-Oberflächen (5 Dateien: `index.html`, `tags_batch_ui.js`, `tags_modal_ui.js`, `tags_manage_ui.js`, `tags_settings_ui.js`) verwendet.

## 2. Zielnutzer & Scope-Abgrenzung

- **Zielnutzer:** Alex (Heimserver-/Emby-Nutzer ohne vorausgesetztes Entwicklerwissen), der große Film-/Serienbibliotheken (`> 200` Titel) sicher, ruhig und mit sofort sichtbarer Treffer- und Block-Transparenz taggt.
- **Bewusst NICHT in diesem Briefing (Weg-1-Abgrenzung):**
  - **Gezieltes Entfernen/Löschen von Tags** (`POST /emby/Items/{Id}/Tags/Delete` + `tvshow.nfo`-Bereinigung + Umschalter im Stapel-Dialog): folgt als eigener, separat geprüfter Schritt direkt nach diesem Feinschliff (Schritt 2 im Modal bleibt strukturell so sauber als Container aufgebaut, dass später eine Modus-Zeile ergänzt werden kann, ohne das Layout umzubauen).
  - **Merken / Nach-unten-Sortieren bewusst abgewählter Titel** (*„bewusst beim letzten Mal nicht ausgewählt“*): wird nur als spätere Ausbaustufe in `ROADMAP.md` (`## 127.`) nachgeführt, nicht implementiert.
  - Keine Änderungen an `apply_tags_batch()`-Schreiblogik, Emby-API-Pfaden, `emby_connector.py` oder neuen Drittanbieter-Bibliotheken.

## 3. Akzeptanzkriterien

### Etappe 1 (`E1` — Rein lesendes `only_missing` vor 200er-Block-Schnitt, `API.md` & `ROADMAP.md`)
- [ ] **E1-AK1 (Strikte `only_missing`-Validierung & Pre-Slice-Filterung in `gui/core/tags_batch.py`):** Es prüft, dass `preview_tags_batch()` einen optionalen Boolean-Parameter `only_missing` akzeptiert: fehlt der Schlüssel oder ist `None`/`null`, gilt rückwärtskompatibel `False`; jeder andere Nicht-`bool`-Wert (`"true"`, `"false"`, `0`, `1`, `[]`, `{}`) wirft `TagsBatchValidationError` (HTTP `400`). Bei `only_missing=True` auf den Scopes `collection`, `category` und `folder` werden alle `status == "already_present"`-Treffer **vor** dem `items[offset : offset + MAX_BATCH_ITEMS]`-Schnitt herausgefiltert, sodass ungetaggte Titel aus Position `> 200` sauber in Block 1 nachrücken (`not_in_emby` und `error` bleiben erhalten). `total_found`, `truncated`, `has_more` und `limit_warning` beziehen sich auf die verbleibende gefilterte Kandidatenmenge (`summary.already_present == 0`); die Anzahl der ausgeblendeten `already_present`-Titel wird im `summary` als `hidden_already_present` (`int >= 0`) gemeldet (bei `only_missing=False`: `hidden_already_present == 0`). Bei `scope == "profile_gap"` wird `only_missing=True` ohne Fehler und ohne Doppelzählung akzeptiert (`hidden_already_present == 0`, da bereits getaggte Titel weiterhin in `gap_already_tagged` ausgewiesen sind). `apply_tags_batch()` bleibt strikt unverändert add-only (keine Schreibänderungen).
- [ ] **E1-AK2 (API- & Roadmap-Doku synchron):** Es prüft, dass `API.md` den neuen optionalen Preview-Parameter `only_missing` (`bool`, Default `false`, `null` → `false`, Nicht-`bool` → `400`) und das neue Antwortfeld `summary.hidden_already_present` beim Endpunkt `POST /api/nas/tags-batch/preview` dokumentiert und `ROADMAP.md` unter `## 127.` (Spätere Ausbaustufen) Alex' zurückgestellte Idee (*bewusst abgewählte Titel merken oder nach unten sortieren*) ergänzt, ohne abgeschlossene Abschnitte zu verfälschen.

### Etappe 2 (`E2` — Stapel-Tagging UX-Feinschliff: Smart-Auswahl, Pager-Schutz 1A, 2-Schritte-Mini-Wizard, ruhige Zähler, `ⓘ`-Disclosure, `:disabled`-Stil & Favoriten-Tags)
- [ ] **E2-AK1 (Werkzeug-Karte, 2-Schritte-Mini-Wizard, 1-2-3-Leerzustand & `ⓘ`-Disclosure):** Es prüft, dass:
  1. Auf `#widget-tags-batch` in `gui/static/index.html` die drei Knöpfe in neuer Gewichtung stehen: (1) `#btn-open-tags-batch` (`btn-primary`, *„Stapel-Tagging starten…“*), (2) `#btn-open-tags-family-check` (`btn-secondary`, *„Familien-Check…“*), (3) `#btn-tags-batch-card-manage` (dezent, `mw-tb-btn-subtle`, *„Profile verwalten…“*, gemäß Alex' Wunsch 2 bewusst kurz gehalten).
  2. Im Modal `#modal-tags-batch-preview` links zwei klar nummerierte Abschnitte führen:
     - **Schritt 1** (*„1. Welche Filme oder Serien durchsuchen?“*): Scope-Auswahl (`#tags-batch-scope-select`), Ziel-Auswahl (`collection`/`category`/`folder`) sowie Checkbox `#tags-batch-only-missing` (*„Bereits getaggte ausblenden“*, standardmäßig `checked`, bei `profile_gap` ausgeblendet).
     - **Schritt 2** (gemeinsamer äußerer Schritt-2-Container mit umschaltbarer Schritt-2-Überschrift *„2. Welches Tag ergänzen?“* vs. *„2. Welches Kinder-Profil prüfen?“*): umschließt sowohl `#tags-batch-tags-section` (sichtbar bei `collection`/`category`/`folder`, bei `profile_gap` weiterhin strikt `hidden` für `roadmap_127_e2_filter_and_gap.test.js:76`) als auch `#tags-batch-target-profile-gap-wrap` (sichtbar bei `profile_gap`, mit Kinder-Profil + optionaler Kategorie). `#tags-batch-gap-hint` zeigt bei `profile_gap` dynamisch zum gewählten Profil den konkreten Tag-Code + FSK-Grenze an (z. B. *„Prüft Titel mit FSK ≤ 6 ohne Tag ‚kind-leon‘.“*) und aktualisiert bei `change` auf `#tags-batch-gap-profile-select`.
     - Direkt unter Schritt 2 liegt genau ein Startknopf `#btn-tags-batch-preview` (*„Vorschau berechnen“*, im Leerzustand primär hervorgehoben, bei aktiver Vorschau sekundär); im Footer `.mw-tb-ft` stehen ausschließlich *„Schließen“* und `#btn-tags-batch-apply`.
  3. Rechts im Leerzustand (`mode === 'idle'`) zeigt `#tags-batch-list` eine strukturierte 1-2-3-Anleitung (`<ol class="mw-tb-guide">`), die explizit erklärt, dass „Vorschau berechnen“ nur prüft und noch nichts ändert.
  4. Links steht der kompakte 1-Zeilen-Kernhinweis (*„Bestehende Tags bleiben erhalten; Rücknahme derzeit in Emby.“*) immer sichtbar, während die ausführlichen Emby-/NFO-Details (`additiv`, `movie.nfo`, `tvshow.nfo`) eingeklappt in einem nativen `<details id="tags-batch-asymmetry-details"><summary>ⓘ Details zu Emby &amp; NFO</summary><div id="tags-batch-asymmetry-note" …>…</div></details>` liegen.
- [ ] **E2-AK2 (Smarte Vorauswahl `auto`/`manual`, geschützte Titelsuche, Pager-Schutz Option 1A & `only_missing`-Anbindung):** Es prüft, dass `gui/static/js/tags_batch_ui.js`:
  1. Bei `runPreview()` für `collection`/`category`/`folder` `only_missing: Boolean(onlyMissingCb?.checked)` im `/api/nas/tags-batch/preview`-Body sendet (nicht bei `profile_gap` und nicht auf `lastPl` / im `/apply`-Payload). Ein `change` auf `#tags-batch-only-missing` invalidiert eine aktive Vorschau sauber über `() => inv()` (nicht nacktes `inv`, damit das `Event`-Objekt nicht als `keepF=true` greift). Nach jedem Preview-Response setzt `runPreview()` `selectionManual = false` und initialisiert `selIds` für **alle** Scopes über `filterBatchPreviewItems(j.items || [], { ...flt, query: '' })` (bei `off === 0` im Normal-Scope ist `flt` leer; bei `off > 0` greifen beibehaltene strukturelle Filter konsistent auch auf Folgeseiten; bei `profile_gap` inkl. Kinder-Vorausschluss). Liefert die Vorschau `items.length === 0` bei `(j.summary?.hidden_already_present || 0) > 0`, zeigt `#tags-batch-list` statt *„Keine Filme oder Serien gefunden.“* einen ehrlichen Leertext (z. B. *„Alle N Titel besitzen dieses Tag bereits.“*).
  2. Im Modus `auto` (`selectionManual === false`) passen strukturelle Filter (`status`, `mediaType`, `fsk`, Genre-Chips, `btnKidsPreset`, Filter-Reset) `selIds` live auf `selIdsOf(filterBatchPreviewItems(lastRes.items || [], { ...flt, query: '' }))` an. `#tags-batch-hidden-selected-warn` bleibt im Modus `auto` strikt **ausgeblendet** (auch bei aktiver Titelsuche).
  3. **Titelsuche (`#tags-batch-filter-query`)** filtert ausschließlich die Anzeige, verändert weder `selIds` noch `selectionManual` und löst keinen neuen Server-Request aus. `#tags-batch-selection-count` (`role="status" aria-live="polite"`) zeigt stets unmissverständlich den aktiven Modus (`Auto` vs. `Manuell`), die blocklokal gewählte Anzahl sowie sichtbare/ausgeblendete Treffer (z. B. *„17 von 17 ausgewählt (Auto · 12 von 24 sichtbar)“* bzw. *„12 von 17 im Block ausgewählt (Manuell · 8 von 24 sichtbar · 4 ausgefiltert)“*).
  4. Jede manuelle Einzel-Checkbox-Änderung sowie die Sammel-Buttons (*Alle sichtbaren wählen*, *Sichtbare abwählen*, *Nur sichtbare auswählen*, *Nur sichtbare behalten*) setzen `selectionManual = true` (ohne neuen Server-Preview-Request!). In `manual` erhalten alle weiteren Filterwechsel und Reset `selIds` unverändert; genau bei `selectionManual && hid > 0` erscheint `#tags-batch-hidden-selected-warn` (`role="status" aria-live="polite"`) mit klarer Ausgefiltert-Zahl und *„Nur sichtbare behalten“*.
  5. **Pager-Schutz (Option 1A) & einheitlicher Block-Balken:** Bei `total_found > max_batch_items || offset > 0 || has_more` übernimmt `#tags-batch-pager` allein die Block-Information (*„Block X (Titel A–B von N) · Auswahl & Anwenden gelten jeweils für den aktuellen 200er-Block.“*) und blendet `#tags-batch-limit-info` aus, um doppelte Banner zu vermeiden (`#tags-batch-error-inline` bleibt separat). Klickt der Nutzer im Modus `manual` (`selectionManual === true`, unabhängig von `selIds.size`) auf *Vorheriger/Nächster Block*, wird zunächst eine kompakte Inline-Bestätigung `#tags-batch-pager-confirm` (*„Manuelle Auswahl in Block X geht beim Blockwechsel verloren — trotzdem wechseln?“* + `#btn-tags-batch-pager-confirm-yes` *„Ja, Block wechseln“* / `#btn-tags-batch-pager-confirm-no` *„Bleiben“*) eingeblendet statt sofort zu fetchen; erst *„Ja, Block wechseln“* führt `runPreview({ offset })` aus. Eine offene `#tags-batch-pager-confirm` wird bei `inv()`, `close()`, `runApply()`, `runPreview()` und Klick auf *„Bleiben“* verworfen/geschlossen. Im Modus `auto` (`selectionManual === false`) wechselt der Block sofort.
- [ ] **E2-AK3 (Ruhige Text-Statuszeile, echt deaktivierter `:disabled`-Apply-Knopf mit Block-/Titelzähler & 5-Theme WCAG-AA CSS):** Es prüft, dass:
  1. `#tags-batch-counters` (`role="status" aria-live="polite"`) im Leerzustand (`mode === 'idle'`) komplett `hidden` ist; nach Vorschau oder Anwendung werden ausschließlich Kennzahlen `> 0` als schlichte Text-Statuszeile (`.mw-tb-status-line`, ohne button-ähnliche Pillen-Rahmen, `tabular-nums`) angezeigt, während `0`-Einträge verborgen bleiben. Alle 6 bestehenden Counter-IDs und Labelmuster (`tags-batch-count-will-add` *„Werden ergänzt: N“*, `tags-batch-count-already`, `tags-batch-count-not-in-emby`, `tags-batch-count-error`, `tags-batch-count-prebooked`, `tags-batch-count-missing-fsk`) bleiben erhalten (ergänzt um `tags-batch-count-hidden-already` bei `hidden_already_present > 0`), damit bestehende Tests kompatibel bleiben.
  2. `#btn-tags-batch-apply` zeigt vor gültiger Vorschau bzw. bei `0` gewählten Titeln den Text *„Tags jetzt anwenden“* und ist `disabled`; bei aktiver Vorschau mit `N >= 1` gewählten Titeln zeigt er dynamisch die exakt gesendete Menge (`"1 Titel jetzt taggen"` / `"${N} Titel jetzt taggen"`, bei Mehrblock-Ansicht `"1 Titel aus Block ${B} jetzt taggen"` / `"${N} Titel aus Block ${B} jetzt taggen"`).
  3. In `gui/static/style.css` (neue Regeln sauber am Dateiende angehängt — alle bestehenden Sektionskommentare `ROADMAP #126 E1:`, `ROADMAP #126 E3`, `ROADMAP #127 E1:`, `ROADMAP #127 E2:`, `ROADMAP #127 UX-Polish` bleiben unverändert!) erhalten die Modal-Primärbuttons über ID-gescopte Selektoren inkl. Hover/Active (`#modal-tags-batch-preview .btn-primary:disabled, #modal-tags-batch-preview .btn-primary:disabled:hover, #modal-tags-batch-preview .btn-primary:disabled:active`) — höher spezifisch als `body.theme-apple-black .btn-primary:hover` und `.btn:hover` — einen echten neutralen Disabled-Stil über Theme-Tokens (`background: var(--bg-input); background-image: none; color: var(--text-muted); border: 1px solid var(--border-light); box-shadow: none; cursor: not-allowed; transform: none;`) ohne Accent-Gradient/Glow in allen 5 Themes sowie Systemfarben (`background: ButtonFace; color: GrayText; border-color: ButtonBorder`) in `@media (forced-colors: active)`, plus `<640px`-Responsiveness, `:focus-visible`, `aria-live="polite"` auf `#tags-batch-selection-count` & `#tags-batch-hidden-selected-warn`, und **kein** `in oklch`, `color-mix(` oder `color: var(--accent)`.
- [ ] **E2-AK4 (Appweite Umbenennung „Favoriten-Tags (1-Klick-Knöpfe)“ & Projekt-Invarianten):** Es prüft, dass alle vier UI-Oberflächen (5 Dateien: `gui/static/index.html`, `gui/static/js/tags_batch_ui.js`, `gui/static/js/tags_modal_ui.js`, `gui/static/js/tags_manage_ui.js`, `gui/static/js/tags_settings_ui.js`) durchgängig den verständlichen Begriff **„Favoriten-Tags (1-Klick-Knöpfe)“** bzw. **„Favoriten-Tag“** samt kurzem 1-Satz-Hinweis verwenden (internes `quick_tags`-Feld und `/api/settings`-Persistenz bleiben unverändert; im Stapel-Dialog bleibt die Favoriten-Reihe bei leerer Liste komplett ausgeblendet). Alle harten Projekt-Invarianten bleiben grün: synchrones Cache-Busting `?v=164` → `?v=165` über alle 9 Static-Dateien und gepinnten Frontend-Tests, `app.js` = 12 Imports, `film_wizard.js` = 3 Imports, `nfo_editor.js` `<= 1073` Zeilen & 32 Exports, `tags_settings_ui.js` = 0 lokale Imports (DAG), 7-Dateien-Summe `<= 7105`, 4 Einstellungs-Tabs, volle `minDom`/`mockDom`-Kompatibilität & XSS-Sicherheit (`textContent`).

---

## Etappen

Beide Etappen liegen weit unter dem Diff-Budget (`<= 80 KB`) und lassen sich getrennt mit passendem Worker-Profil und fokussierter Testsuite durch Gate A2 führen.

### E1 — Backend `only_missing` vor 200er-Block-Schnitt, `API.md` & `ROADMAP.md`
- **Ziel:** In `gui/core/tags_batch.py` den optionalen, strikt validierten Lese-Parameter `only_missing: bool` (Default `False`, `null` → `False`, Nicht-`bool` → `400`) für `preview_tags_batch()` vor dem 200er-Slicing ergänzen (`summary.hidden_already_present`), `API.md` aktualisieren, Alex' zurückgestellte Idee in `ROADMAP.md` (`## 127.`) festhalten und über Backend-Unittests absichern.
- **Akzeptanzkriterien:** `E1-AK1`, `E1-AK2`
- **Erlaubte Dateien:**
  - `gui/core/tags_batch.py`
  - `API.md`
  - `ROADMAP.md`
  - `tests/test_*.py`
- **Diff-Schätzung:** ~6–10 KB.
- **Worker-Profil:** `light` (eng begrenzte, rein lesende Erweiterung in 1 Backend-Modul + Doku + Tests).
- **Abbruchkriterium:** Stopp, falls `apply_tags_batch()`-Schreiblogik verändert wird, nicht-boolesche `only_missing`-Werte akzeptiert werden, `profile_gap` doppelt zählt oder bestehende Backend-Tests fehlschlagen.

### E2 — Frontend Stapel-Tagging UX-Feinschliff, Pager-Schutz 1A, Favoriten-Tags & `?v=165`
- **Ziel:** Alle 7 Handtest-Wünsche plus Pager-Bestätigung (Option 1A) und `only_missing`-Schalter im Stapel-Dialog umsetzen, *„Schnell-Tags“* appweit zu *„Favoriten-Tags (1-Klick-Knöpfe)“* umbenennen, `:disabled`-Stil (inkl. `:hover`/`:active` gegen `theme-apple-black`) und ruhige Statuszeile 5-Theme-WCAG-AA-sicher stylen, Cache-Busting synchron auf `?v=165` anheben (`app.js`, `nfo_editor.js`, `nfo_ui.js`, `film_wizard.js`, `series_wizard.js` ausschließlich für `?v=165`-Pin) und Frontend-Tests gezielt ergänzen/anpassen.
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
  - `gui/static/js/tags_settings_ui.js`
  - `tests/frontend/*.test.js`
- **Diff-Schätzung:** ~30–45 KB.
- **Worker-Profil:** `standard` (7 gekoppelte Frontend-UX-Änderungen inkl. Auswahl-Zustandsautomat, Inline-Pager-Bestätigung, 5-Theme-CSS und Test-Anpassungen).
- **Abbruchkriterium:** Stopp, falls eine harte Projekt-Invariante (`12` Imports in `app.js`, `3` in `film_wizard.js`, `<= 1073` Zeilen in `nfo_editor.js`, `0` Imports in `tags_settings_ui.js`, `<= 7105` 7-Dateien-Summe, `?v=165`-Sync), `forced-colors`/WCAG-AA-Disziplin oder XSS-Schutz verletzt wird, oder Bestands-Tests außerhalb der unten explizit begründeten fachlichen Änderungen abgeschwächt werden.

---

## 4. Bewusst verworfen & geprüfte Beratungshinweise (Scope-Eingrenzung)

- **Bewusst verworfen / zurückgestellt:**
  - *Gezieltes Tag-Entfernen (`Tags/Delete`):* Nach Alex' Entscheidung (Weg 1) bewusst eigener Folge-Schritt direkt im Anschluss.
  - *„Bewusst beim letzten Mal nicht ausgewählt“ merken / nach unten sortieren:* Nach Alex' Hinweis (*„kann man auch später machen“*) nur in `ROADMAP.md` (`## 127.`) nachgetragen.
  - *`localStorage` für Favoriten-Tags (`grafiker` Aufruf 1):* Verworfen, da `quick_tags` bereits serverseitig in `settings.json` persistiert sind.
  - *Server-Preview bei jedem Checkbox-Haken (`produktberater` Aufruf 1, in Aufruf 2 korrigiert):* Verworfen; lokale Haken aktualisieren nur `selIds` und Zähler sofort im Client.
  - *`window.confirm()` für Pager-Wechsel:* Verworfen zugunsten einer barrierefreien Inline-Bestätigungszeile (`#tags-batch-pager-confirm`) direkt im Pager-Bereich (testbar in `minDom`, themenkonform, kein Browser-Dialog-Blocker).
- **Am echten Code verifizierte Prüfhinweise `(b)` aus `synthese.md`:**
  1. *`1–200` vs. `1–24` im Screenshot 02:* Reines Mock-Artefakt des synthetischen Harness (`24` Beispiel-Items bei festem Mock-`limit_warning`); im echten Backend (`tags_batch.py:300-302`) nutzen beide `len(page)`, aber im UI zeigten `#tags-batch-limit-info` und `#tags-batch-pager-info` dieselbe Info redundant doppelt → in `E2-AK2(5)` zu einer einzigen Block-Anzeige in `#tags-batch-pager` konsolidiert.
  2. *`emby_ids` & Block-Semantik:* Verifiziert in `tags_batch.py:340-350` (`apply_tags_batch` verarbeitet strikt die gesendeten `emby_ids`, max. `200`).
  3. *`only_missing`-Schnitt:* Verifiziert in `tags_batch.py:299-317` (rein lesender Pre-Slice-Filter, ~15 Zeilen, 0 Änderungen am Schreibpfad).
  4. *Fehlender `:disabled`-Stil & Theme-Kontrast:* Verifiziert in `style.css:620-651` (keine `.btn-primary:disabled`-Regel vorhanden; `body.theme-apple-black .btn-primary:hover` hat Spezifität `0,3,1` → ID-Scope inkl. `:disabled:hover`/`:disabled:active` nötig; `--text-muted` auf `--bg-input` erreicht über alle 5 Themes `>= 4.57:1`).
  5. *ARIA & Footer:* Verifiziert in `index.html:2686` & `style.css:6530` (`.mw-tb-ft` hat `flex-wrap: wrap`; `#tags-batch-selection-count` & `#tags-batch-hidden-selected-warn` brauchen `aria-live="polite"`).
  6. *Explizit begründete Bestands-Test-Anpassungen in `E2`:*
     - `tests/frontend/roadmap_127_e2_filter_and_gap.test.js:61-65,69-70,74` (Auto-Vorauswahl ohne Warnbalken vor manuellem Haken → manuelle Aktion schützt Auswahl und triggert Warnbalken + „Nur sichtbare behalten“; nach manueller Auswahl öffnet Klick auf „Nächster Block“ zuerst `#tags-batch-pager-confirm` ohne Fetch und erst Klick auf „Ja, Block wechseln“ lädt `offset: 200`; Karten-Button-Label *„Familien-Check…“*).
     - `tests/frontend/roadmap_127_ux_polish.test.js:86-87,111,112-115,129` (konsolidierte Block-Info in `#tags-batch-pager-info` statt doppeltem `#tags-batch-limit-info`, während `#tags-batch-error-inline` separat bleibt; Auto-Filter vs. manuelle Aktion + Warnbalken; `<details>`-Wrapper um `#tags-batch-asymmetry-note`).
     - `?v=164 → ?v=165`-Pins in den gepinnten Frontend-Tests (ohne sonstige Assertions abzuschwächen).

## 5. Quellen, Referenzen & Lizenzen

- **Referenzen / Inspirationsquellen:**
  - Kreativteam-Beratung (`Modus: beratung`, Session `ses_d49bae4f4ffenUurjBh643RDtw`): `docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/synthese.md` samt mechanisch extrahierten Rohoutputs (`produktberater.md`, `grafiker.md`, `advocatus.md`), Markt-/UX-Dossier (`marktrecherche.md`) und 4 synthetischen PII-freien App-Screenshots (`screenshots/01-idle-disabled.png` bis `04-tools-card.png`).
  - Modern Web Guidance (`content-first-noise-reduction`): natives `<details>`/`<summary>` für aufklappbare Sekundärhinweise (Baseline Widely Available, kein Polyfill).
  - Mobbin MCP war mangels kostenpflichtigem Plan nicht verfügbar (keine Mobbin-Referenzen oder fremden Screenshots).
- **Third-Party-Code / Bibliotheken (inkl. Lizenz):** Keine neuen Drittanbieter-Bibliotheken (reines Python-Stdlib + Vanilla HTML/CSS/JS).
- **Assets / Icons / Fonts / Screenshots / Designs:** Keine neuen externen Assets; 4 eigene synthetische PNG-Screenshots ohne Produktivdaten/PII unter `docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/screenshots/`.
- **Lizenzstatus / offene Freigaben:** Keine offenen Lizenzfragen.
