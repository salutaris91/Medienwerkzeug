---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-27
approval_quote: "Mein Go hast du. Lass gerne den internen Reviewer drüber gucken. Einmal natürlich über den Code und dann noch einmal unter dem Hintergrund Bedienbarkeit, Verständlichkeit auch für Menschen."
---

# Feature Briefing: Stapel-Tagging „Tag im Mittelpunkt“ & gezieltes Entfernen (`ROADMAP #128`)

## 1. Problemstellung & Ziel

Nach dem Live-Rollout von `v165` (`PR #223`) kann das Stapel-Tagging (`#modal-tags-batch-preview`, `gui/core/tags_batch.py`) bislang ausschließlich Tags additiv ergänzen und zeigt bereits in Emby vorhandene Tags nur unsichtbar im Freitext-Autocomplete. Im Alltag möchte Alex jedoch das **Tag in den Mittelpunkt** stellen:

1. **Sichtbare Emby-Tags:** Auf einen Blick sehen, welche Tags in Emby überhaupt verwendet werden, und sie per 1 Klick auswählen.
2. **Bibliotheksweiter Blick (`Alle Kategorien`):** Für ein gewähltes Tag sofort alle Filme und Serien über sämtliche aktiven NAS-Kategorien sehen, die das Tag aktuell tragen (oder noch nicht tragen) — nicht nur innerhalb einzelner Sammlungen, Kategorien oder Ordner.
3. **Gezieltes Ergänzen & Entfernen ohne künstlichen Modus-Umschalter:** In derselben Trefferliste ohne Modus-Wechsel fehlende Titel (`+`) ergänzen und vorhandene Titel gezielt (`−`) entfernen — geschützt gegen versehentliches Löschen (keine zweideutige „Abhaken = Löschen“-Falle, Entfernen nur bei genau 1 gewähltem Tag, Inline-Bestätigung vor dem Entfernen, verpflichtendes Emby-`TagItems`-Read-back und gezieltes `<tag>`-Entfernen in `tvshow.nfo` mit `.bak`-Backup).

## 2. Zielnutzer & Scope-Abgrenzung

- **Zielnutzer:** Alex (Heimserver-/Emby-Nutzer ohne vorausgesetztes Entwicklerwissen), der große Bibliotheken (`> 200` Titel) sicher, ruhig und ohne Risiko für fremde Tags pflegt.
- **Bewusst NICHT in diesem Briefing:**
  - Kein automatisches Massen-Entfernen über Regeln/Profile (`profile_gap` / Familien-Check bleibt strikt add-only).
  - Kein Entfernen bei `>= 2` gleichzeitig gewählten Tags (Vermeidung mehrdeutiger Teil-Entfernungen).
  - Kein Eingriff in `movie.nfo` (Emby pflegt `movie.nfo` selbst; Serien werden gezielt in `tvshow.nfo` gespiegelt, niemals Staffel-/Episoden-NFOs).
  - Kein Ausblend-Merker *„bewusst beim letzten Mal nicht ausgewählt“* (bleibt spätere Ausbaustufe unter `ROADMAP #127`).
  - Keine neuen Drittanbieter-Abhängigkeiten.

## 3. Akzeptanzkriterien

### Etappe 1 (`E1` — Backend: Emby `Tags/Delete` + Read-back, byte-genaues NFO `tags_remove`, Scope `all_categories`, `presence_filter`, kombiniertes Apply, `API.md` & `ROADMAP.md`)

- [ ] **E1-AK1 (`EmbyConnector.remove_item_tags()` im `7105`-Zeilen-Budget):** Es prüft, dass `gui/core/emby_connector.py` einen gemeinsamen internen Helfer für `add_item_tags()` und das neue `remove_item_tags(emby_id, tags)` verwendet (plus No-op `remove_item_tags()` in `NullMediaServerConnector`), sodass die Gesamtzeilenzahl von `gui/core/emby_connector.py` **`<= 1546` Zeilen** bleibt (7-Dateien-Sammlungsbudget `<= 7105` in `tests/frontend/roadmap_117_118_e3_collections_split.test.js` darf nicht verletzt werden). `remove_item_tags()` validiert `emby_id` und `tags`, liefert bei leerer Tag-Liste `{"ok": True, "skipped": True, "verified": True, "emby_id": clean_id, "removed": [], "remaining": [], "tags": []}`, ruft sonst `POST /emby/Items/{clean_id}/Tags/Delete` mit `{"Tags": [{"Name": tag} ...]}` auf und führt zwingend ein Read-back via `GET /emby/Users/{admin_id}/Items/{clean_id}` gegen `_extract_emby_tag_items(dto)` durch: bleiben angeforderte Tags in `TagItems` zurück (case-insensitiv) oder ist `dto` ungültig, liefert es `ok=False, verified=False, remaining=[...], error=...`; sonst `ok=True, verified=True, removed=clean_tags, remaining=[], tags=confirmed`. `add_item_tags()` bleibt 100 % abwärtskompatibel.
- [ ] **E1-AK2 (Gezieltes, byte-genaues `<tag>`-Entfernen in `gui/core/nfo_mutation.py`):** Es prüft, dass `patch_nfo_fields()` das neue Feld `"tags_remove"` unterstützt (streng nur für `TAG_ALLOWED_ROOTS = {"movie", "tvshow"}`, sonst Fehler). `_remove_tags_targeted()` nutzt `_scan_root_direct_sets(..., target_tag=b"tag")` und `_expand_set_span()`, dekodiert den XML-Inhalt jedes direkten `<tag>`-Elements (inkl. XML-Entities wie `&amp;` und deklariertem Encoding), entfernt ausschließlich exakte case-insensitive Treffer und erhält alle fremden `<tag>`-Einträge sowie den gesamten übrigen Dateiinhalt byte-identisch. Gleichzeitiges Hinzufügen und Entfernen desselben Tags im selben `patch_nfo_fields()`-Aufruf wird abgelehnt. Ist keines der zu entfernenden Tags vorhanden, bleibt die Datei ohne unnötiges Backup unverändert (`True, "NFO war bereits unverändert."`). Bei Änderung gelten unverändert `expected_fingerprint`, `create_backup=True` (`MAX_NFO_BACKUPS = 3`), atomares `mkstemp`/`os.replace` und `ET.fromstring(updated)`-Post-Check.
- [ ] **E1-AK3 (Scope `all_categories` & `presence_filter` vor dem 200er-Schnitt in `gui/core/tags_batch.py`):** Es prüft, dass `preview_tags_batch()`:
  1. den neuen Scope `"all_categories"` unterstützt (`VALID_SCOPES`), der über einen gemeinsamen konfinierten `sync_categories`-Scanner (wie `_gap_dirs()`) sämtliche aktiven, symlink-freien, erlaubten NAS-Kategorien zusammenführt (Label `"Alle Kategorien (Bibliothek)"`, dedupliziert nach `realpath`/`emby_id`, lehnt gesetztes `path` oder `category_id` auf `all_categories` mit `400` ab, blockiert Symlinks / verbotene Roots mit `403`).
  2. den optionalen Parameter `presence_filter` (`"all" | "missing" | "present"`) unterstützt: fehlt `presence_filter`/`None`, greift abwärtskompatibel `only_missing: bool` (`True` → `"missing"`, sonst `"all"`); ungültige Werte oder widersprüchliche Kombinationen aus `presence_filter` und explizitem `only_missing` werfen `TagsBatchValidationError` (`400`).
  3. bei jedem Item abwärtskompatibel `tags_to_remove` (`[t for t in tags if t.casefold() in cur_cf]` bei gesetzter `emby_id` und ohne `err`, sonst `[]`) sowie im `summary` zusätzlich `presence_filter`, `hidden_missing` (`int >= 0`) und `removable` (`int >= 0`) liefert.
  4. die Filterung **vor** dem `items[offset : offset + MAX_BATCH_ITEMS]`-Schnitt ausführt (nicht bei `profile_gap`): `"missing"` blendet `already_present` aus (`hidden_already_present`, identisch zu bisher), `"present"` behält ausschließlich Titel mit nicht-leerem `tags_to_remove` sowie `status == "error"` (Emby-Offline-Fehler bleiben sichtbar!) und zählt ausgeblendete Titel in `summary.hidden_missing`.
- [ ] **E1-AK4 (Kombiniertes & reines Entfernen in `apply_tags_batch()` + harte Sicherheitsgrenzen):** Es prüft, dass `POST /api/nas/tags-batch/apply` (`apply_tags_batch()`) optional `remove_emby_ids` akzeptiert:
  1. `emby_ids` darf genau dann leer (`[]`) oder weggelassen sein, wenn `remove_emby_ids` eine gültige nicht-leere String-Liste ist (bei leerem `emby_ids: []` ohne `remove_emby_ids` bleibt `400`; sind weder `emby_ids` noch `remove_emby_ids` übergeben, bleibt das bisherige Add-Verhalten).
  2. **Harte Schranken (`400`):** `remove_emby_ids` bei `scope == "profile_gap"` abgelehnt; `remove_emby_ids` bei `len(tags) != 1` abgelehnt; Überschneidung `set(emby_ids) & set(remove_emby_ids)` abgelehnt; Gesamtsumme `len(add_ids) + len(remove_ids) > MAX_BATCH_ITEMS` abgelehnt; unbekannte/nicht im Scope liegende `remove_emby_ids` werden niemals außerhalb von `res["all_items"]` aufgerufen.
  3. Entfernen-Ausführung: Fehlt das Tag am Titel bereits → idempotentes Überspringen (`status: "not_present"`, `emby_ok: True`, `removed_tags: []`). Sonst Aufruf von `conn.remove_item_tags(eid, to_remove)` mit Pflicht-`verified=True`-Prüfung; bei `tvshow` Spiegelung via `patch_nfo_fields(..., {"tags_remove": to_remove}, expected_fingerprint=fp, create_backup=True, allow_clear=False)` inkl. 1× `NfoConflictError`-Retry (`status: "removed"` bzw. `"removed_nfo_warning"` bei NFO-Fehler/Fehlen); bei `movie` `status: "removed"`, `nfo_status: "emby_managed"` (`movie.nfo` unberührt).
  4. `summary` führt zusätzlich `removed`, `removed_nfo_warning`, `not_present` (zählt `removed + removed_nfo_warning` bei `emby_succeeded` mit; `removed_nfo_warning` zählt bei `partial` und `failed_items` mit).
- [ ] **E1-AK5 (`API.md`, `ROADMAP.md` & Backend-Tests):** Es prüft, dass `API.md` die neuen Parameter/Felder (`all_categories`, `presence_filter`, `tags_to_remove`, `summary.hidden_missing`, `summary.removable`, `remove_emby_ids`, `removed`, `removed_nfo_warning`, `not_present`, 1-Tag-Schranke) dokumentiert, `ROADMAP.md` einen neuen Abschnitt `## 128.` (Status in Arbeit / E1 umgesetzt) sauber ergänzt und `tests/test_roadmap_128_tags_remove_and_centered.py` alle Akzeptanzkriterien `E1-AK1..E1-AK5` abdeckt.

### Etappe 2 (`E2` — Frontend: „Tag im Mittelpunkt“-Dialog, sichtbare Emby-Tags, 3-Wege-Filter, sichere `+`/`−`-Zeilenaktionen, Inline-Bestätigung beim Entfernen, 5-Theme WCAG-AA CSS & `?v=166`)

- [ ] **E2-AK1 („Tag im Mittelpunkt“-Layout, sichtbare Emby-Tags & 3-Wege-Filter):** Es prüft, dass in `gui/static/index.html` und `gui/static/js/tags_batch_ui.js`:
  1. Auf `#widget-tags-batch` die 3-Button-Hierarchie erhalten bleibt (`#btn-open-tags-batch` `btn-primary`, `#btn-open-tags-family-check` `btn-secondary`, `#btn-tags-batch-card-manage` `mw-tb-btn-subtle`) und die Beschreibung sachlich beschreibt, dass Tags gezielt ergänzt **und** wieder entfernt werden können (ohne fremde Tags zu berühren).
  2. Im Modal `#modal-tags-batch-preview` links **Schritt 1** das Tag in den Mittelpunkt stellt (`#tags-batch-step-1`, Überschrift `#tags-batch-step1-title`: *„1. Welches Tag (oder Profil) bearbeiten?“*, bei `profile_gap`: *„1. Welches Kinder-Profil prüfen?“*): enthält Profile, Favoriten-Tags (ausgeblendet wenn leer), ein natives `<details id="tags-batch-emby-tags-details"><summary id="tags-batch-emby-tags-summary">…</summary><div id="tags-batch-emby-tags-list">…</div></details>` mit allen via `GET /api/emby/tags` geladenen Emby-Tags als klickbare 1-Klick-Chips (aktiv markiert bei Auswahl, Suchfilter oder direkte Chips, sauberer Text-Fallback wenn Emby offline/keine Tags), Freitext + Autocomplete + *„Als Favoriten-Tag merken“*, sowie einen ruhigen Hinweis `#tags-batch-multi-tag-hint`, sobald `>= 2` Tags gewählt sind (*„Mehrere Tags gewählt: Ergänzen aktiv. Für gezieltes Entfernen bitte genau 1 Tag wählen.“*).
  3. **Schritt 2** (`#tags-batch-step-2`, Überschrift `#tags-batch-step2-title`: *„2. Wo schauen?“*) enthält die Bereichsauswahl `#tags-batch-scope-select` mit den 5 Optionen (`all_categories` *„Alle Kategorien (Bibliothek)“* als Standardwert beim normalen Öffnen, `collection`, `category`, `folder`, `profile_gap`), die zielabhängigen Felder sowie (bei `scope !== 'profile_gap'`) den 3-Wege-Filter `#tags-batch-presence-filter` (`data-presence="present" | "missing" | "all"`, Buttons: *„Nur mit diesem Tag“* [Default], *„Nur ohne dieses Tag“*, *„Alle“*, jeweils mit `aria-pressed`). Bei `profile_gap` bleiben `#tags-batch-tags-section` und `#tags-batch-presence-wrap` strikt `hidden`, während `#tags-batch-target-profile-gap-wrap` (inkl. dynamischem `#tags-batch-gap-hint`) in Schritt 1 sichtbar ist.
  4. Rechts zeigt der Leerzustand (`mode === 'idle'`) die aktualisierte 1-2-3-Anleitung (Tag wählen → Bereich & Vorschau → gezielt ergänzen oder entfernen). Links bleiben der 1-Zeilen-Schutzhinweis (`#tags-batch-core-hint`) und das eingeklappte `<details id="tags-batch-asymmetry-details">` (enthält `movie.nfo`, `tvshow.nfo`, `additiv` / gezieltes Entfernen) erhalten.
- [ ] **E2-AK2 (Sichere `+`/`−`-Interaktion ohne Lösch-Falle, kontextabhängige Vorauswahl & Bilanz):** Es prüft, dass `gui/static/js/tags_batch_ui.js`:
  1. bei `runPreview()` für normale Scopes `presence_filter: curPresence` sendet (nicht bei `profile_gap` und nicht auf `lastPl`/`/apply`).
  2. **Kontextabhängiger Auswahlstart (keine Lösch-Falle!):**
     - Bei `scope === 'profile_gap'` oder `presence_filter === 'missing'`: fehlende Titel (`status === 'will_add'`) starten wie bisher im `auto`-Modus vorausgewählt (`selIds`), strukturelle Filter passen `selIds` live an, Titelsuche lässt `selIds` unberührt.
     - Bei `presence_filter === 'present'` oder `'all'`: sowohl `selIds` (ergänzen) als auch `removeIds` (entfernen) starten leer (`0` geplante Änderungen) — nichts wird blind zum Löschen oder Ergänzen markiert!
  3. **Zeilen-Aktionen in `renderTagsBatchPreview()`:**
     - Titel mit `status === 'will_add'` & `emby_id` erhalten die gewohnte Checkbox (`data-batch-item-id`), Status-Badge grün *„Wird ergänzt“* (wenn in `selIds`) bzw. ruhig *„Ohne Tag“* (wenn nicht ausgewählt).
     - Titel mit `tags_to_remove?.length > 0` & `emby_id` (und genau 1 Ziel-Tag, `scope !== 'profile_gap'`) erhalten einen klaren Toggle-Button (`data-batch-remove-id`, `aria-pressed="false|true"`): unmarkiert *„Entfernen“* (Badge *„Bereits vorhanden“*), markiert *„✓ Zum Entfernen markiert“* (Badge rot `is-will-remove` *„− Wird entfernt“*). Bei `>= 2` Ziel-Tags wird kein Entfernen-Button gerendert.
  4. **Getrennte Sammel-Aktionen:** Bestehende Auswahl-Buttons (`#btn-tags-batch-select-visible`, `#btn-tags-batch-deselect-visible`, `#btn-tags-batch-select-only-visible`, `#btn-tags-batch-keep-visible`) wirken ausschließlich auf `selIds` (Ergänzen) und markieren **niemals** bestehende Tags zum Entfernen! Für vorhandene Titel (sichtbar genau dann, wenn genau 1 Tag gewählt ist und mind. 1 entfernbarer Titel im Block liegt) gibt es klar getrennte Buttons `#btn-tags-batch-mark-remove-visible` (*„Sichtbare zum Entfernen markieren“*) und `#btn-tags-batch-clear-remove` (*„Entfernen-Markierung aufheben“*).
  5. **Pager-Schutz & Statuszeile:** Der Inline-Pager-Schutz (`#tags-batch-pager-confirm`) schützt sowohl manuelle Ergänzen-Auswahl (`selectionManual`) als auch jede aktive Entfernen-Markierung (`removeIds.size > 0`). Die ruhige Statuszeile (`#tags-batch-counters`) zeigt nur Zähler `> 0` (inkl. `tags-batch-count-hidden-already` und `tags-batch-count-hidden-missing`, plus `tags-batch-count-removed` nach Apply). Ehrliche Leertexte bei `items.length === 0`: bei `hidden_missing > 0` *„Kein Titel in diesem Bereich trägt dieses Tag.“*, bei `hidden_already_present > 0` *„Alle N Titel besitzen dieses Tag bereits.“*.
- [ ] **E2-AK3 (Dynamischer Apply-Button, Inline-Bestätigung beim Entfernen & Ergebnisbericht):** Es prüft, dass:
  1. `#btn-tags-batch-apply` dynamisch exakt die geplante Bilanz zeigt (`"N Titel jetzt taggen"` / `"Tag bei M Titeln entfernen"` / `"Änderungen anwenden (+N / −M)"`, bei Mehrblock-Ansicht inkl. `"aus Block B"`, bei `0` Änderungen disabled `"Änderungen anwenden"`).
  2. Bei `removeIds.size > 0` ein Klick auf `#btn-tags-batch-apply` **nicht** sofort sendet, sondern eine ruhige Inline-Bestätigung `#tags-batch-remove-confirm` (`role="status" aria-live="polite"`) einblendet (*„Tag ‚…‘ bei M Titel(n) wirklich entfernen? Fremde Tags bleiben unberührt.“* — bei gemischtem Lauf inkl. `+N ergänzen` — mit `#btn-tags-batch-remove-confirm-no` *„Abbrechen“* und `#btn-tags-batch-remove-confirm-yes` *„Ja, jetzt ausführen“*, kein `window.confirm`). Erst *„Ja, jetzt ausführen“* sendet `POST /api/nas/tags-batch/apply` mit `remove_emby_ids` (und ggf. `emby_ids`); bei reinem Ergänzen (`removeIds.size === 0`) läuft der Klick wie bisher direkt durch. `#tags-batch-remove-confirm` schließt sich sauber bei `inv()`, `close()`, Filter-/Auswahländerungen oder Abbruch.
  3. Nach erfolgreichem Apply ruft `tags_batch_ui.js` `invalidateEmbyTagsCache()` auf (und aktualisiert `embyLoaded = false`), rendert in `renderTagsBatchApplyReport()` sauber ergänzt, entfernt, NFO-Hinweise, bereits/nicht vorhanden & Fehler und listet `removed` / `removed_nfo_warning` in `renderTagsBatchPreview()` korrekt (inkl. `Entfernt: …`).
- [ ] **E2-AK4 (5-Theme WCAG-AA CSS, `?v=166`-Sync, Projekt-Invarianten & Tests):** Es prüft, dass:
  1. `gui/static/style.css` (neue Regeln sauber am Dateiende unter `/* ROADMAP #128 Tag im Mittelpunkt & Entfernen ... */` angehängt; alle bestehenden Sektionskommentare unverändert!) sämtliche neuen Elemente (3-Wege-Filter, Emby-Tag-Disclosure/Chips, Zeilen-Entfernen-Button `is-will-remove`, `#tags-batch-remove-confirm`) ausschließlich über bestehende Theme-Tokens (`--tag-status-err-*`, `--tag-status-ok-*`, `--tag-status-warn-*`, `--tag-chip-*`, `--bg-input`, `--border-light`, `--text-main`, `--text-muted`) gestaltet — kein `in oklch`, kein `color-mix(`, kein `color: var(--accent)`, mit `:focus-visible`, `@media (max-width: 640px)` und `@media (forced-colors: active)`.
  2. Synchrones Cache-Busting `?v=165` → `?v=166` über alle Static-Dateien und gepinnten Frontend-Tests. Alle harten Projekt-Invarianten bleiben grün (`app.js` = 12 Imports, `film_wizard.js` = 3 Imports, `nfo_editor.js` `<= 1073` Zeilen & 32 Exports, `tags_settings_ui.js` = 0 lokale Imports, 7-Dateien-Summe `<= 7105`, XSS-Schutz via `textContent`, `ROADMAP.md` `## 128.` auf `[x] erledigt` aktualisiert).
  3. Neue Frontend-Testsuite `tests/frontend/roadmap_128_tags_centered_ui.test.js` deckt `E2-AK1..E2-AK4` ab; bestehende Tests mit explizit begründeten Anpassungen (`?v=166`, neuer Default `all_categories`/`present` bzw. 3-Wege-Filter statt einzelner `#tags-batch-only-missing`-Checkbox) bleiben vollständig grün (`npm run test:frontend`).

---

## Etappen

### E1 — Backend: Emby `Tags/Delete` + Read-back, NFO `tags_remove`, Scope `all_categories`, `presence_filter`, Apply-Entfernen, `API.md` & `ROADMAP.md`
- **Ziel:** Vollständige, abwärtskompatible Backend-Unterstützung für gezieltes Tag-Entfernen (Emby + `tvshow.nfo`), bibliotheksweiten Scope `all_categories` und Pre-Slice-Filter `presence_filter` unter strenger Einhaltung des `7105`-Zeilen-Budgets in `emby_connector.py` und aller Pfad-/Confinement-/Validierungsschranken.
- **Akzeptanzkriterien:** `E1-AK1`, `E1-AK2`, `E1-AK3`, `E1-AK4`, `E1-AK5`
- **Erlaubte Dateien:**
  - `gui/core/emby_connector.py`
  - `gui/core/nfo_mutation.py`
  - `gui/core/tags_batch.py`
  - `API.md`
  - `ROADMAP.md`
  - `tests/test_*.py`
- **Diff-Schätzung:** ~25–35 KB.
- **Worker-Profil:** `standard` (Emby-Delete + Read-back, byte-genaues XML-Entfernen, Pfad-Confinement & 7105-Zeilen-Budget).
- **Abbruchkriterium:** Stopp, falls `gui/core/emby_connector.py` `> 1546` Zeilen wächst (7105-Budget), fremde Tags in Emby oder NFO verändert werden, `movie.nfo` gepatcht wird, Entfernen bei `2+` Tags oder `profile_gap` erlaubt wird oder bestehende Backend-Tests fehlschlagen.

### E2 — Frontend: „Tag im Mittelpunkt“-Dialog, sichtbare Emby-Tags, 3-Wege-Filter, sichere `+`/`−`-Aktionen, Inline-Bestätigung, CSS & `?v=166`
- **Ziel:** Stapel-Dialog auf „Tag im Mittelpunkt“ umstellen (Tag zuerst inkl. sichtbarer Emby-Tags, danach Bereich inkl. `Alle Kategorien` + 3-Wege-Filter), sichere `+`/`−`-Zeilenaktionen mit kontextabhängigem Auswahlstart & Inline-Entfernen-Bestätigung, 5-Theme-WCAG-AA-CSS, synchrones `?v=166`, `ROADMAP.md` `#128` als erledigt markieren und Frontend-Tests grün ziehen.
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
  - `ROADMAP.md`
  - `tests/frontend/*.test.js`
- **Diff-Schätzung:** ~35–50 KB.
- **Worker-Profil:** `standard` (Umstellung der Dialog-Struktur, kombinierte `+`/`−`-Zustandsmaschine, Inline-Bestätigung, 5-Theme-CSS & Test-Nachzug).
- **Abbruchkriterium:** Stopp, falls eine Projekt-Invariante (`12` Imports in `app.js`, `3` in `film_wizard.js`, `<= 1073` Zeilen in `nfo_editor.js`, `0` Imports in `tags_settings_ui.js`, `<= 7105` 7-Dateien-Summe, `?v=166`-Sync), `forced-colors`/WCAG-AA oder XSS-Schutz verletzt wird, oder Bestands-Tests außerhalb der explizit begründeten fachlichen Änderungen (neuer Default `all_categories`/`present`, 3-Wege-Filter statt einzelner `#tags-batch-only-missing`-Checkbox, Schritt-Reihenfolge, `?v=166`) abgeschwächt werden.

### E3 — UX- & Verständlichkeits-Nachbesserung aus dem internen Review (Filter-Sicherheit, Ergebnisbericht, Alltagssprache, Kontrast/Aufklapp-Pfeil & Fokus/Tastatur)
- **Ziel:** Alle 5 Befunde (`[kritisch]` + `[wichtig]`) sowie die benannten Kosmetikpunkte aus dem internen Bedienbarkeits- & Code-Review vollständig beheben, ohne neue Features einzuführen.
- **Akzeptanzkriterien:**
  - **E3-AK1 (Filter-Sicherheit für Entfernen-Markierungen — `[kritisch]`):** In `gui/static/js/tags_batch_ui.js` zeigt `#tags-batch-hidden-selected-warn` bei ausgefilterten Markierungen klar die Folge (dass ausgeblendete Titel beim Anwenden trotzdem bearbeitet/entfernt werden, grammatisch sauber im Singular/Plural). `#btn-tags-batch-keep-visible` (*„Nur sichtbare behalten“*) ist bei **jeder** aktiven Ausfilter-Warnung sichtbar (auch bei reinem Entfernen!) und beschränkt beim Klick sowohl `selIds` auf sichtbare `selIdsOf(vis)` **als auch** `removeIds` auf sichtbare `remIdsOf(vis)` (während `#btn-tags-batch-select-only-visible` in den Ergänzen-Aktionen weiterhin nur `selIds` betrifft). In `#tags-batch-remove-confirm` wird bei `hidR > 0` zusätzlich explizit gewarnt (`davon X aktuell durch Filter ausgeblendet`). `#btn-tags-batch-mark-remove-visible` wird deaktiviert (`disabled`), wenn `visRemSet.size === 0`.
  - **E3-AK2 (Wahrheitsgetreuer Ergebnisbericht & Statuszeile bei NFO-Hinweisen — `[wichtig]`):** In `renderTagsBatchApplyReport()` zählen `addedTotal = (s.applied || 0) + (s.applied_nfo_warning || 0)` und `removedTotal = (s.removed || 0) + (s.removed_nfo_warning || 0)`; bei reinem Entfernen mit `removed_nfo_warning > 0` erscheint **nicht** fälschlich `0 ergänzt`, sondern klar z. B. `1 in Emby entfernt (1 mit NFO-Hinweis), 0 Fehler.` In `setCounts()` werden `applied_nfo_warning` / `removed_nfo_warning` als eigener Warn-Zähler (`tags-batch-count-nfo-warning` *„NFO-Hinweise: N“*) statt als `Fehler` ausgewiesen, während `Ergänzt` / `Entfernt` die in Emby erfolgreichen Titel umfassen.
  - **E3-AK3 (Alltagssprache ohne Entwickler-Jargon — `[wichtig]`):**
    - `gui/static/index.html`: Auf der Karte `mit Vorschau` statt `per Trockenlauf`, `Familien-Check (fehlende Freigaben)` statt `Familien-Check (Profil-Lücke)`, `Kategorie (optional)` statt `Kategorie (opt.)`, `Genres (1× nur diese, 2× ausblenden, 3× zurücksetzen)` statt `Genres (1× ein, 2× aus, 3× reset)`; in `#tags-batch-asymmetry-note` ohne Jargon (`additiv`, `NFO-Saver`) klar formulieren (weiterhin mit `movie.nfo`, `tvshow.nfo`, Sicherungskopie `.bak`, fremde Tags unberührt).
    - `gui/core/tags_batch.py`: `NFO_ASYMMETRY_NOTE` für Ergänzen & Entfernen aktualisieren (ohne `additiv`), `('profile_gap')` aus Fehlermeldung entfernen, Serien-Hinweis verständlich (`Serie: Tag gilt für die ganze Serie; Altersfreigaben einzelner Folgen bleiben unverändert.`), `Read-back fehlgeschlagen.` → `Änderung konnte in Emby nicht bestätigt werden.`, `Emby OK, tvshow.nfo …` → `In Emby gespeichert, aber tvshow.nfo …`, `log_message` alltagssprachlich statt `ok/vorh./Err.`.
    - `gui/static/js/tags_batch_ui.js`: Status-Badges symmetrisch (`Ergänzt` statt `Bestätigt`, `In Emby gespeichert · NFO-Hinweis` / `In Emby entfernt · NFO-Hinweis`), klare Fehlermeldungen (`Ein Tag darf höchstens 60 Zeichen lang sein.`, `Vorschau konnte nicht geladen werden: …`, `Änderungen konnten nicht angewendet werden: …`), Auswahlzeile verständlich (ohne rohes `(Manuell)`/`(Auto)`, stattdessen klare Angabe z. B. `Geplant: …` / `… zum Ergänzen gewählt`, inkl. `im Block` auch im Entfernen-/Misch-Zähler).
  - **E3-AK4 (Keine Widersprüche im „Alle“-Modus, klarer Kontrast & Aufklapp-Pfeil — `[wichtig]`):**
    - In `renderTagsBatchPreview()`: Subzeile `Neu: +Tag` nur rendern, wenn die Checkbox tatsächlich angehakt ist (`!cbEl || cbEl.checked`); in der Vorschau-Statuszeile `Ohne Tag: N` statt `Werden ergänzt: N`, wenn noch keine Titel automatisch zum Ergänzen vorgewählt sind (oder allgemein in der Vorschau `Ohne Tag: N` — konsistent zu den unangehakten Zeilen in `Alle`).
    - In `gui/static/style.css` (am Dateiende unter `/* ROADMAP #128 UX-Feinschliff E3 ... */`, bestehende Sektionskommentare unverändert): `.mw-tb-info-toggle::before` mit sichtbarem Pfeil (`▸` geschlossen, `▾` offen); `#btn-tags-batch-mark-remove-visible` im Ruhezustand leicht rötlich umrandet (`border-color: var(--tag-status-err-border)`); `#btn-tags-batch-apply.is-remove-only` mit klarer Entfernen-Optik; `.mw-tb-remove-confirm-yes` mit eigenständigem, kontraststarkem Rot (`#b91c1c` / `#ffffff`, Hover `#991b1b`, `forced-colors: active` respektiert) statt gleicher Hintergrundfarbe wie das Warnbanner; Confirm-Button-Text dynamisch (`Ja, Tag entfernen` bei reinem Entfernen, `Ja, Änderungen anwenden` im Mischbetrieb); Mobile (`<= 640px`) Tippflächen `min-height: 36px` für `.mw-tb-rem-btn` & `.mw-tb-emby-tag-chip`.
  - **E3-AK5 (Tastatur, Fokus, ARIA & Alltags-Feinschliff — `[wichtig]` + `[kosmetisch]`):**
    - `open()`: bei `scope === 'profile_gap'` gezielt `gapProfSel` fokussieren (nicht das versteckte `freeIn`).
    - `onKey()`: `Escape` schließt bei offenem `#tags-batch-pager-confirm` zuerst nur die Blockwechsel-Warnung (Fokus zurück auf Pager-Button), analog bei `#tags-batch-remove-confirm` (Fokus zurück auf `appBtn`, auch bei Klick auf `Abbrechen`). Beim Öffnen von `#tags-batch-pager-confirm` Fokus auf `btnPagerConfirmNo`.
    - `aria-describedby="tags-batch-remove-confirm-text"` auf beiden Remove-Confirm-Buttons und `aria-describedby="tags-batch-pager-confirm-text"` auf beiden Pager-Confirm-Buttons.
    - Leertext-Wegweiser (`Kein Titel in diesem Bereich trägt dieses Tag. Zum Hinzufügen oben auf „Nur ohne dieses Tag“ oder „Alle“ umschalten und die Vorschau neu berechnen.` bzw. umgekehrt bei `Alle N Titel besitzen dieses Tag bereits.`), Plural auf 3-Wege-Filter ab `>= 2` Tags (`Mit gewählten Tags` / `Ohne alle gewählten Tags`), eindeutiger Button `Alle Entfernen-Markierungen aufheben`, `aria-label="Tag X aus der Auswahl entfernen"` am Schritt-1-Chip, keine 200× wiederholte identische `emby_error`-Alert-Box pro Zeile, sofortiges `ensureEmby(true)` nach Apply bei offenem `embyDetails`.
- **Erlaubte Dateien:**
  - `gui/static/js/tags_batch_ui.js`
  - `gui/static/style.css`
  - `gui/static/index.html`
  - `gui/core/tags_batch.py`
  - `tests/test_roadmap_12*.py`
  - `tests/frontend/*.test.js`
- **Diff-Schätzung:** ~15–25 KB.
- **Worker-Profil:** `light` (eng begrenzte, vollständig benannte UX-, Kontrast-, Text- und Fokus-Korrekturen).
- **Abbruchkriterium:** Stopp, falls Sicherheitsgrenzen, 7105-Zeilen-Budget, `?v=166`-Sync, `forced-colors`/WCAG-AA oder bestehende Kern-Tests verletzt werden.

### E4 — Logikfehler-Abschlussrunde aus dem Gesamt-Review (Emby-Read-back-Härtung, Confirm-Desync, NFO-Remove-Meldung & Feinschliffe)
- **Ziel:** Alle 3 `[wichtig]`-Logikbefunde aus dem Gesamt-Logik-Review sowie die benannten Kosmetikpunkte aus beiden Abschluss-Reviews sauber, minimal und zeilenneutral (`emby_connector.py <= 1546` / `7105`-Budget) beheben.
- **Akzeptanzkriterien:**
  - **E4-AK1 (Strikte Read-back-Verifikation bei `remove_item_tags()` — zeilenneutral `<= 1546` Zeilen):** In `gui/core/emby_connector.py` (`_mutate_item_tags()`) lehnt der Read-back bei `remove=True` jedes leere/unvollständige Dict-DTO ab, wenn `str(dto.get("Id") or "").strip() != clean_id` oder `not isinstance(dto.get("TagItems"), list)` (`ok=False, verified=False, remaining=clean_tags, error=...`), sodass keine False-Positive-Bestätigung und keine ungewollte `tvshow.nfo`-Mutation auftritt. `gui/core/emby_connector.py` bleibt strikt `<= 1546` Zeilen (`7105`-Budget). Regressionstests in `tests/test_roadmap_128_tags_remove_and_centered.py` prüfen `{}`, `{"Id": "42"}`, `{"Id": "42", "TagItems": None}` und abweichende `Id` (`{"Id": "99", "TagItems": []}`).
  - **E4-AK2 (Wechselseitige Schließung von `#tags-batch-remove-confirm` & `#tags-batch-pager-confirm`):** In `gui/static/js/tags_batch_ui.js` ruft `runApply()` beim Öffnen von `#tags-batch-remove-confirm` stets `clearPagerConfirm()` auf; der Pager-Click-Handler ruft `clearRemoveConfirm()` auf; Auswahl-, Entfernen-, Filter- und `btnClearRem`-Aktionen schließen auch `#tags-batch-pager-confirm` (`clearPagerConfirm()`), sodass niemals zwei Bestätigungs-Banner gleichzeitig offen stehen oder veraltete Blockwechsel-Warnungen zurückbleiben. Nach `#modal-tags-manage`-Save stößt `onSaved` bei geöffnetem `embyDetails` ebenfalls `ensureEmby(true)` an.
  - **E4-AK3 (Korrekte Entfernen-Meldungen, exakte Emby-Schreibweise & Kosmetik):**
    - `gui/core/tags_batch.py`: `_mirror_tvshow_nfo(..., remove=True)` nutzt `verb = "entfernt" if remove else "gespeichert"` (`"In Emby entfernt, aber tvshow.nfo …"`); `tags_to_remove` verwendet die exakte Emby-`TagItems`-Schreibweise aus `cur` (case-insensitiv gematcht).
    - `gui/static/js/tags_batch_ui.js`: `renderTagsBatchApplyReport()` gibt bei `addedTotal === 0 && removedTotal === 0 && notPres > 0` `"0 entfernt"` statt `"0 ergänzt"` aus; Warn-/Confirm-Wortlaut präzisiert (*„Tag … wird beim Anwenden trotzdem entfernt“*, `hidPart` direkt nach `remPart`); Leertext-Wegweiser bei `>= 2` Tags nutzt die Plural-Buttonnamen (ohne Entfernen-Hinweis) und layoutneutrales *„unter ‚Welche Titel anzeigen?‘“* (`Noch nicht alle gewählten Tags`).
    - `gui/static/style.css` & `gui/static/index.html`: `margin-right: 4px;` an `.mw-tb-info-toggle::before`, `:not(:disabled)` an `#modal-tags-batch-preview #btn-tags-batch-apply.is-remove-only`, Status-Filter-Option `will_add` → `Ohne Tag`.
- **Erlaubte Dateien:**
  - `gui/core/emby_connector.py`
  - `gui/core/tags_batch.py`
  - `gui/static/js/tags_batch_ui.js`
  - `gui/static/style.css`
  - `gui/static/index.html`
  - `tests/test_roadmap_12*.py`
  - `tests/frontend/*.test.js`
- **Diff-Schätzung:** ~6–12 KB.
- **Worker-Profil:** `light` (3 punktgenaue Logik-Fixes + 5 Kleinst-Feinschliffe + Regressionstests).
- **Abbruchkriterium:** Stopp, falls `gui/core/emby_connector.py > 1546` Zeilen wächst (`7105`-Budget) oder ein Backend-/Frontend-Test fehlschlägt.

---

## 4. Explizit begründete Bestands-Test-Anpassungen in `E2` & `E3`

- **`E3` Bestands-Test-Nachzüge (ausschließlich für die in `E3-AK1..E3-AK5` beschlossene Alltagssprache & UX-Korrekturen):**
  - `tests/frontend/roadmap_127_e1_tags_ux.test.js:68` & `tests/frontend/roadmap_127_ux_polish.test.js:134`: `#tags-batch-asymmetry-note` ersetzt den Fachbegriff `additiv` durch Alltagssprache (behält `Emby`, `movie.nfo`, `tvshow.nfo` strikt geprüft).
  - `tests/frontend/roadmap_126_e3_tags_batch_ui.test.js`, `tests/frontend/roadmap_127_e2_filter_and_gap.test.js`, `tests/frontend/roadmap_127_ux_feinschliff_e2.test.js`, `tests/frontend/roadmap_128_tags_centered_ui.test.js`: Nachzug der geänderten Labels (`Ohne Tag: N` / `Ergänzt` / klare Auswahlzeile ohne `(Auto)`/`(Manuell)` / neue Warnungs- & Report-Texte / `keepOnlyVisible` kürzt auch `removeIds`).
  - `tests/test_roadmap_126_e3_tags_batch.py`, `tests/test_roadmap_127_e2_filter_and_gap.py`, `tests/test_roadmap_128_tags_remove_and_centered.py`: Nachzug nur falls ein Test auf den alten Jargon-Wortlaut (`Read-back`, `('profile_gap')`, `Emby OK`, `(tvshow)`) prüfte.

- **`?v=165` → `?v=166`** in allen gepinnten Frontend-Tests (reine Versionsnummern-Synchronisation, ohne sonstige Assertions abzuschwächen).
- **`tests/frontend/roadmap_126_e3_tags_batch_ui.test.js`:** Da beim normalen Öffnen nun `all_categories` + `present` Standard ist, setzt der bestehende Test vor der Add-Vorschau gezielt `presence = 'missing'` (bzw. `scope = 'collection'`), um den unveränderten Add-Flow samt Partial-Failure-Report weiterhin strikt zu prüfen.
- **`tests/frontend/roadmap_127_e2_filter_and_gap.test.js` & `tests/frontend/roadmap_127_ux_polish.test.js`:** Setzen für die bestehende Auto-Auswahl-Prüfung auf `collection` gezielt `presence = 'missing'` (da `present`/`all` bewusst bei `0` Vorauswahl starten); `profile_gap` bleibt direkt auto-vorausgewählt.
- **`tests/frontend/roadmap_127_ux_feinschliff_e2.test.js`:** Aktualisiert die Assertions von der alten einzelnen Checkbox `#tags-batch-only-missing` & Schritt-2-Überschrift auf das neue „Tag im Mittelpunkt“-Layout (`#tags-batch-step1-title`, `#tags-batch-presence-filter` mit `missing`/`present`/`all`), während sämtliche Invarianten (Karten-Hierarchie, Disabled-CSS, `forced-colors`, Favoriten-Tags, geschützte Titelsuche, Pager-Schutz 1A, ruhige Statuszeile) unverändert strikt geprüft bleiben.
