---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-28
approval_quote: "ok lets go"
alex_option_choice: "Option 1 (eigener Vorgemerkt-Schalter + exakte FSK-Stufen + fremde Einstufungen + dauerhafter Übersprungen-Merker)"
alex_option_date: 2026-12-27
---

# Feature Briefing: Stapel-Tagging Feinschliff — Vorgemerkt-Schalter, exakte FSK / fremde Einstufungen & dauerhafter Übersprungen-Merker (`ROADMAP #129`)

## 1. Problemstellung & Ziel

Aus Alex' Live-Handtest zu `v166` (`PR #224`, `ROADMAP #128`) und der gemeinsamen Rücksprache zu den FSK-Filtern ergeben sich drei eng verzahnte Verbesserungen am Stapel-Tagging (`#modal-tags-batch-preview`, `gui/core/tags_batch.py`, `gui/static/js/tags_batch_ui.js`):

1. **„Vorgemerkt (über FSK-Grenze)“ als eigener 1-Klick-Schalter (unabhängig vom FSK-Dropdown, inkl. Pre-Slice vor dem 200er-Schnitt):**
   - Bislang zählt `summary.prebooked` nur den aktuell geladenen 200er-Block, und der Statuszeilen-Zähler *„Vorgemerkt: N“* ist nicht anklickbar. Bei großen Bibliotheken (`> 200` Titel) fallen versehentlich getaggte FSK-16/18-Titel auf Block 2+ gar nicht auf.
   - Neu zählt `summary.prebooked_total` über den gesamten gewählten Bereich (vor dem 200er-Schnitt). `#tags-batch-count-prebooked` wird ein nativer `<button type="button">` (und in der Filterleiste erscheint bei `prebooked_total > 0` derselbe Zustand als 1-Klick-Toggle `#btn-tags-batch-prebooked-filter` *„Nur Vorgemerkte (N)“*), komplett **unabhängig** vom FSK-Dropdown — sodass Alex **„Nur Vorgemerkte“ + „Nur FSK 16/18“** gleichzeitig kombinieren kann (bewusst vorgemerkte FSK-12-Titel bleiben in Ruhe, versehentliche FSK-16/18-Titel sind sofort herausgefiltert und entfernbar). Bei abgeschnittenen Bibliotheken (`> 200`) lädt der Schalter serverseitig vor dem 200er-Schnitt (`only_prebooked: true`) alle vorgemerkten Titel direkt in Block 1 nach.
2. **Exakte FSK-Stufen (`Nur FSK 6/12/16/18`) & klare Trennung fremder Einstufungen (z. B. `PG-13`, `TV-14`, `R`) inkl. Pre-Slice-Option:**
   - Bislang kennt `#tags-batch-filter-fsk` nur `≤ FSK 6/12/16/18` und wirft fremde Einstufungen (`raw_rating = "PG-13"`) unsichtbar in `Ohne FSK` (im UI steht nur die Pill `Ohne FSK`, obwohl `raw_rating` vom Backend bereits mitgeliefert wird).
   - Neu unterscheidet das Backend nach Steuerzeichen-Bereinigung `other_rating: bool` (`fsk is None and bool(clean_raw_rating)`) sowie `summary.other_rating` / `summary.other_rating_total` / `summary.missing_fsk_total`, rendert im UI eine klare Pill `Andere: <raw_rating>` (gekürzt auf max. 24 Zeichen + `…`, XSS-sicher via `textContent`) samt treffendem Hinweis (*„Keine deutsche FSK („…“) — in Emby/NFO prüfen.“*) und gliedert `#tags-batch-filter-fsk` per `<optgroup>` in:
     - `Alle` (`all`) — direktes `<option>`-Kind für `minDom`-Kompatibilität
     - **Genau diese Stufe:** `FSK 0` (`0`), `Nur FSK 6` (`eq:6`), `Nur FSK 12` (`eq:12`), `Nur FSK 16` (`eq:16`), `Nur FSK 18` (`eq:18`)
     - **Bis maximal (≤):** `≤ FSK 6` (`6`), `≤ FSK 12` (`12`), `≤ FSK 16` (`16`), `≤ FSK 18` (`18`)
     - **Ohne deutsche FSK:** `Ohne Einstufung (leer)` (`unrated`), `Andere Einstufung (z. B. PG-13)` (`other`), `Alle ohne deutsche FSK` (`missing`)
   - Der FSK-Dropdown filtert im geladenen Block weiterhin **sofort synchron** (kein Verlust markierter Titel, volle Abwärtskompatibilität). Bei mehrblockigen Ergebnissen (`> 200`) oder aktivem Server-Filter bietet ein ruhiger 1-Klick-Knopf `#btn-tags-batch-fsk-server-search` (*„In gesamter Bibliothek danach suchen“* bzw. *„FSK-Gesamtsuche aufheben“*) die serverseitige Vorfilterung `fsk_filter` **vor** dem 200er-Schnitt.
3. **Dauerhafter lokaler Merker „Beim letzten Mal übersprungen“ pro Tag:**
   - Im Ergänzen-Modus (*„Nur ohne dieses Tag“* oder *Familien-Check*, bei genau 1 gewähltem Tag) werden beim Anwenden bewusst abgewählte, **aktuell sichtbare** Titel auf Wunsch atomar + `.bak` in `data/tags_batch_skipped.json` pro Tag gemerkt — **niemals** Titel, die nur durch Genre-/FSK-/Typ-/Titelsuche ausgeblendet waren, und ohne Emby oder NFOs anzufassen.
   - Ein transparenter Haken `#tags-batch-remember-skipped` in der Auswahlleiste macht die genaue Zahl vor dem Klick sichtbar: beim einzelnen Abhaken per Checkbox (solange noch mindestens 1 Titel zum Taggen angehakt bleibt und kein pauschales *„Sichtbare abwählen“* genutzt wurde) automatisch aktiv (`true`, 0 Extraklicks); nach einem pauschalen *„Sichtbare abwählen“* oder sobald `0` Titel angehakt bleiben, standardmäßig `false`, damit weder „alle 200 abwählen, um 2 herauszupicken“ versehentlich 198 ungesehene Titel ausblendet noch das Abhaken des letzten Titels ungewollt den Apply-Button scharf schaltet. Durch bewusstes manuelles Anhaken von `#tags-batch-remember-skipped` lässt sich aber jederzeit auch ein reiner Merker-Lauf (`0` zu taggen, `N` als übersprungen merken) ausführen.
   - In Folgedurchläufen (`presence_filter == "missing"` oder `scope == "profile_gap"`, bei genau 1 Tag) nimmt der Server gemerkte Titel **vor** dem 200er-Schnitt aus der Kandidatenliste (`summary.hidden_skipped`), sodass neue ungetaggte Titel nachrücken. Eine aufklappbare Ansicht *„Beim letzten Mal übersprungen (N)“* (`#tags-batch-skipped-details`) zeigt alle gemerkten Titel für das Tag und erlaubt jederzeit einzelnes oder gesammeltes Zurückholen über `POST /api/nas/tags-batch/skipped/restore`. Wird ein gemerkter Titel später getaggt, räumt `apply_tags_batch()` ihn automatisch aus dem Merker.

## 2. Zielnutzer & Scope-Abgrenzung

- **Zielnutzer:** Alex (Heimserver-/Emby-Nutzer), der große Bibliotheken (`> 200` Titel) zügig, fehlersicher und ohne Risiko für bestehende Emby-Tags oder NFO-Dateien pflegt.
- **Bewusst NICHT in diesem Briefing:**
  - Kein Schreiben nach Emby, `movie.nfo` oder `tvshow.nfo` für den Übersprungen-Merker oder beim Zurückholen (strikt lokal in `data/tags_batch_skipped.json`).
  - Kein Merken bei `>= 2` gleichzeitig gewählten Tags, im Modus `present` (*Nur mit diesem Tag*) oder im Modus `all` (*Alle*).
  - Kein Merken ausgefilterter (nicht sichtbarer) Titel.
  - Keine Änderung am Sicherheitsverhalten des Familien-Checks (`profile_gap`): Titel ohne deutsche FSK (inkl. fremder Einstufungen wie `PG-13`) bleiben im Familien-Check strikt ausgeschlossen (`gap_excluded_missing_fsk`), und `remove_emby_ids` bleibt auf `profile_gap` strikt verboten (`400`).
  - Kein Anfassen der 7 Dateien des `7105`-Zeilen-Budgets (`collections.py`, `emby_connector.py`, `emby_pending.py`, `collection_artwork.py`, `collection_matcher.py`, `nfo_editor.js`, `collections_ui.js` — Ausnahme: reiner 2-Zeilen-Import-Versionsbump `?v=166` → `?v=167` in `nfo_editor.js:8-9`, zeilenneutral!).
  - Keine neuen Drittanbieter-Abhängigkeiten.

## 3. Architektur-Entscheidungen (ADRs)

### ADR-1: Unabhängiger Pre-Slice-Filter `only_prebooked` + `fsk_filter` & Gesamtzähler in `preview_tags_batch()`
- **Entscheidung:** `POST /api/nas/tags-batch/preview` unterstützt zwei optionale, kombinierbare Pre-Slice-Parameter:
  - `only_prebooked`: strikt `bool | None` (fehlend/`None` → `False`; jeder andere Typ wie `int`/`str` → HTTP `400`). Auf `profile_gap` wirkungslos (`hidden_not_prebooked = 0`, `only_prebooked = False` in `summary`, konsistent zu `only_missing`).
  - `fsk_filter`: strikt `str | None` (fehlend/`None` → `"all"`; `int`, `bool` oder unbekannter String → HTTP `400`). Erlaubte Werte (nach `.strip().lower()`): `VALID_FSK_FILTERS = ("all", "0", "6", "12", "16", "18", "eq:0", "eq:6", "eq:12", "eq:16", "eq:18", "missing", "unrated", "other")`.
- **Berechnungsreihenfolge in `_resolve_scope(..., apply_skipped_filter: bool = False)` vor dem `MAX_BATCH_ITEMS = 200`-Schnitt:**
  1. Scope auflösen (`collection` / `category` / `folder` / `all_categories` / `profile_gap`).
  2. **`present_in_scope_ids` erfassen** (`emby_id` aller aufgelösten Scope-Kandidaten mit `status == "already_present"` — **vor** der `profile_gap`-Filterung über `cands` und **vor** `presence_filter`, damit bereits getaggte Titel in jedem Modus zuverlässig erkannt werden!).
  3. `profile_gap`-Filter bzw. `presence_filter` anwenden → `hidden_already_present` / `hidden_missing`.
  4. **Nur wenn `apply_skipped_filter is True`** (setzt ausschließlich `preview_tags_batch()`, `apply_tags_batch()` übergibt immer `False`, damit `apply` zuvor übersprungene Titel im Scope weiter auflösen und auto-bereinigen kann!) **und** `len(tags) == 1` **und** (`scope == "profile_gap"` oder `presence_filter == "missing"`): gemerkte `will_add`-Titel aus `items` herausnehmen → `hidden_skipped` (Emby-`error`-Items bleiben immer sichtbar!).
  5. **Gesamtzähler über diese Basis-Menge berechnen** (vor `only_prebooked` und `fsk_filter`!):
     - `prebooked_total = sum(1 for i in items if i.get("prebooked"))`
     - `missing_fsk_total = sum(1 for i in items if i.get("missing_fsk"))`
     - `other_rating_total = sum(1 for i in items if i.get("other_rating"))`
  6. `only_prebooked` (außer `profile_gap`) und `fsk_filter` anwenden → `hidden_not_prebooked`, `hidden_fsk` (bei beiden bleiben `status == "error"`-Items sichtbar, damit Emby-Offline-Fehler nie verschluckt werden).
  7. Deterministisch sortieren und `items[offset : offset + MAX_BATCH_ITEMS]` schneiden.
  8. Bestehende Seitenzähler `summary.prebooked`, `summary.missing_fsk` und neu `summary.other_rating` bleiben auf der aktuellen Seite (`res["items"]`) für 100 % Abwärtskompatibilität.
- **Alternativen:** Rein clientseitiges Filtern oder Überschreiben von `summary.prebooked` auf Gesamtmenge.
- **Begründung:** Bei `> 200` Titeln findet rein clientseitiges Filtern Titel auf Block 2+ nicht; getrennte `*_total`-Zähler lassen bestehende Paging-Tests unangetastet; `apply_skipped_filter=False` verhindert, dass `apply_tags_batch()` zuvor übersprungene Titel auf `profile_gap` verliert.
- **Konsequenzen:** `only_prebooked` und `fsk_filter` lassen sich server- wie clientseitig frei kombinieren (z. B. `only_prebooked=True` + `fsk_filter="eq:16"`).

### ADR-2: Trennung `unrated` vs. `other_rating` bei Beibehaltung von `missing_fsk`
- **Entscheidung:** Zuerst wird `raw_rating` steuerzeichen-bereinigt: `clean_raw = _CTRL_RE.sub("", str(erat or (ns or {}).get("raw_rating") or "")).strip() or None`. Erst danach gilt `other_rating: bool = (fsk is None and clean_raw is not None)`. `missing_fsk` bleibt unverändert `fsk is None` (umfasst sowohl leer als auch fremd, sodass alle Sicherheitsprüfungen und `profile_gap` unverändert sicher bleiben). Bei `other_rating == True` lautet der Hinweis `f"Keine deutsche FSK („{clean_raw[:40]}“) — in Emby/NFO prüfen."` (mit `…` falls `len(clean_raw) > 40`) statt `"Ohne FSK blockt Emby diesen Titel trotz Tag."` (letzterer bleibt für echt leere `clean_raw is None`).
- **Alternativen:** Fremde US-Ratings heuristisch auf FSK mappen (z. B. `PG-13` → `FSK 12`).
- **Begründung:** US-/UK-Altersfreigaben stimmen rechtlich und inhaltlich nicht mit der deutschen FSK überein; stilles Mapping wäre ein Sicherheitsrisiko für Kinderprofile. Steuerzeichen-Bereinigung vor `other_rating` verhindert leere `Andere: `-Chips.
- **Konsequenzen:** Keine Änderung an `parse_fsk_number()` oder `profile_gap`-Sicherheitsregeln; klare Anzeige im UI (`Andere: PG-13`).

### ADR-3: Streng read-only ladender, atomar + `.bak` schreibender lokaler Speicher `data/tags_batch_skipped.json`
- **Entscheidung:** Neuer Pfadhelfer `get_tags_batch_skipped_file_path()` (`os.path.join(get_data_dir_path(), "tags_batch_skipped.json")`) und eigener `tags_batch_skipped_lock = threading.RLock()` in `gui/core/persistence.py`.
- **Wichtig — NICHT `persistence.read_json_file()` / `write_json_file()` blind aufrufen** (denn `read_json_file()` kopiert bei Korruption per `shutil.copy2` auf Disk und fällt bei Nicht-Dict-JSON nicht auf `.bak` zurück; `write_json_file()` verschluckt `OSError` mit `return False`):
  - **Eigener Read-only-Loader (`_read_skipped_store_readonly(path)` unter `tags_batch_skipped_lock`):** liest `path` strikt lesend; akzeptiert nur `isinstance(raw, dict)`; fällt bei `OSError`/`json.JSONDecodeError`/Nicht-`dict` **strikt lesend** (ohne `shutil.copy2`!) auf `path + ".bak"` (ebenfalls nur `isinstance(..., dict)`) und sonst auf `{"version": 1, "by_tag": {}}` zurück und normalisiert das Schema defensiv. Damit bleibt `preview_tags_batch()` garantiert **100 % read-only** (erzeugt/ändert niemals Dateien auf Disk!).
  - **Eigener atomarer RMW-Schreiber (`_update_skipped_store(mutate_fn)` unter `tags_batch_skipped_lock`):** lädt über `_read_skipped_store_readonly(path)`, führt `mutate_fn(store)` aus; gibt `mutate_fn` `changed == False` zurück (No-op bei Restore mit `0` Treffern oder Auto-Cleanup ohne vorhandenen Eintrag), erfolgt **kein** Disk-Write. Bei `changed == True`: sichert eine bestehende Datei nach `path + ".bak"` **nur** wenn sie sich als gültiges JSON-`dict` parsen lässt (schützt intakte `.bak` vor Überschreiben durch Nicht-Dict-Müll!), schreibt in `path + ".tmp"` mit `flush()` + `os.fsync()` + `os.replace(tmp, path)` und propagiert `OSError` sichtbar als Fehler (kein stilles Scheitern!).
- **Schema, Grenzen & Überlauf-Policy:**
  ```json
  {
    "version": 1,
    "by_tag": {
      "<tag_casefold>": {
        "tag": "<Original-Schreibweise>",
        "items": {
          "<emby_id>": {
            "emby_id": "<emby_id>",
            "title": "<Titel, max 200 Z., ohne Steuerzeichen>",
            "media_type": "movie" | "tvshow",
            "fsk": 0 | 6 | 12 | 16 | 18 | null,
            "raw_rating": "<optional, max 40 Z.>" | null,
            "skipped_at": "2026-12-27T21:40:00Z"
          }
        }
      }
    }
  }
  ```
  - Obergrenzen: `MAX_SKIPPED_TAGS = 200`, `MAX_SKIPPED_PER_TAG = 5000`.
  - **Deterministische Überlauf-Policy:** Überschreitet ein Tag `MAX_SKIPPED_PER_TAG`, werden die ältesten Einträge nach `(skipped_at, emby_id)` verdrängt; wird für ein neues Tag `MAX_SKIPPED_TAGS` überschritten, wird das Tag mit dem ältesten jüngsten `skipped_at` (Tie-Breaker `tag_key`) verdrängt. Leere Tag-Buckets (`items == {}`) werden nach Restore oder Auto-Cleanup aus `by_tag` gelöscht.
  - **`skipped_items`-Antwortvertrag (`preview` & `restore`):** deterministisch sortiert nach `(title.casefold(), media_type, emby_id)`; jedes Element enthält `{emby_id, title, media_type, fsk, raw_rating, other_rating, skipped_at}` (mit `other_rating = fsk is None and bool(raw_rating)`). Invariante: `summary.skipped_total_for_tag == len(skipped_items)`. Bei Offline-Emby liefert `preview` die lokalen `skipped_items` weiterhin read-only mit `summary.hidden_skipped == 0`.
- **Alternativen:** Ablage in `data/settings.json` oder `localStorage`.
- **Begründung:** Trennt wachsende Titel-ID-Listen von `settings.json`, überlebt Browserwechsel & NAS-Updates im persistenten `data/`-Volume (in `.gitignore`/`.dockerignore` ausgeschlossen) und garantiert strikte Read-only-Previews.

### ADR-4: Sichere Erfassung abgewählter Titel (`skipped_emby_ids`) & saubere UI-Zustandsmaschine
- **Entscheidung — Backend (`apply_tags_batch()`):**
  - Optionales Feld `skipped_emby_ids`: nicht-leere String-Liste, dedupliziert `<= MAX_BATCH_ITEMS` (Roh-Längenlimit `<= MAX_BATCH_ITEMS * 4`), sonst HTTP `400`.
  - **Harte Schranken (`400`):**
    1. Nur bei genau 1 Tag (`len(tags) == 1`).
    2. Keine Überschneidung mit `emby_ids` oder `remove_emby_ids` (alle drei Mengen paarweise disjunkt).
    3. **Bestehende Emby-Obergrenze bleibt unverändert hart:** `len(add_ids) + len(rem_ids) <= MAX_BATCH_ITEMS` **und** `len(skip_ids) <= MAX_BATCH_ITEMS` (wahrt `test_roadmap_128_tags_remove_and_centered.py:394`).
    4. **Kein Legacy-All-Add-Bug bei Skip-only:** Sobald `remove_emby_ids` **oder** `skipped_emby_ids` gesetzt ist und `emby_ids` fehlt (`None`), setzt `_validate_apply_ids()` zwingend `add_ids = []` (niemals `None`!). Nur wenn weder `emby_ids`, `remove_emby_ids` noch `skipped_emby_ids` übergeben wurden, greift der Legacy-#126-Fallback (`add_ids = None`). Bei `emby_ids: []` ohne `remove_emby_ids` und ohne `skipped_emby_ids` bleibt HTTP `400`.
    5. `skipped_emby_ids` ist auch auf `scope == "profile_gap"` erlaubt (rein lokal; `remove_emby_ids` bleibt dort `400`).
  - **Scope-Prüfung & Auto-Cleanup:** Gespeichert werden ausschließlich `emby_id`s, die in `res["all_items"]` existieren und `status == "will_add"` haben (unbekannte/fremde/bereits getaggte IDs werden ignoriert; kein Emby-/NFO-Zugriff). Parallel entfernt `apply_tags_batch()` alle in diesem Lauf erfolgreich getaggten (`applied`, `applied_nfo_warning`) oder bereits vorhandenen (`already_present`) Titel automatisch für jedes betroffene Tag aus dem Merker (No-op ohne Disk-Write, wenn kein passender Eintrag existiert). Bei einem Schreibfehler der lokalen Merker-Datei wird der Fehler sichtbar propagiert (bei Skip-only HTTP `500`, bei Kombilauf expliziter Fehlerhinweis/`ok: false` statt stillem `ok: true`).
- **Entscheidung — Frontend (`tags_batch_ui.js`):**
  - Sichtbare abgewählte Kandidaten werden ausschließlich ermittelt, wenn `mode === 'preview'`, `lastRes?.emby_available`, `previewAutoSelect === true` (`scope === 'profile_gap'` oder `curPresence === 'missing'`) und `getSingleTargetTag()` genau 1 Tag liefert: `visDeselected = selIdsOf(vis).filter((id) => !selIds.has(id))`. Ausgefilterte Titel liegen nicht in `vis` und gelangen **niemals** in `skipped_emby_ids`.
  - **Exakte 3-Flag-Zustandsregel pro Vorschau** (alle 3 bei `inv()` und `runPreview()` auf `false` zurückgesetzt):
    - `rememberSkippedManual = false` (ob der Nutzer `#tags-batch-remember-skipped` selbst angeklickt hat)
    - `bulkDeselectUsed = false` (ob `#btn-tags-batch-deselect-visible` geklickt wurde oder `#btn-tags-batch-select-only-visible` sichtbare Titel abgewählt hat)
    - `hadManualDeselect = false` (ob nach Start ohne Bulk-Deselect mindestens eine Einzel-Checkbox per `onToggle(id, false)` abgewählt wurde)
    - `#btn-tags-batch-deselect-visible` setzt `bulkDeselectUsed = true`, `hadManualDeselect = false` (und bei `!rememberSkippedManual`: `rememberSkipped = false`).
    - `onToggle(id, false)` setzt nur bei `!bulkDeselectUsed` `hadManualDeselect = true`.
    - Solange `!rememberSkippedManual`, gilt effektiv: **`rememberSkipped = hadManualDeselect && selIds.size > 0`**.
    - **Ergebnis dieser Regel:**
      1. Normaler Alltag (einzelne Titel abhaken, Rest taggen): `rememberSkipped` ist automatisch `true` (0 Extraklicks).
      2. Letzten gewählten Titel abhaken (`selIds.size === 0`, inkl. `roadmap_127_ux_feinschliff_e2.test.js:140-143`): `rememberSkipped` fällt auf `false`, Checkbox bleibt sichtbar & unangehakt, Apply bleibt `disabled` (`'Änderungen anwenden'`).
      3. „Sichtbare abwählen“ → 3 Titel anhaken → 1 davon korrigieren: wegen `bulkDeselectUsed === true` bleibt `rememberSkipped` `false` — die anderen 198 Titel werden **nicht** versehentlich übersprungen!
      4. Bewusster Skip-only-Lauf (`selIds.size === 0`) oder bewusstes Merken nach „Sichtbare abwählen“: Nutzer setzt den Haken `#tags-batch-remember-skipped` manuell (`rememberSkippedManual = true`, `rememberSkipped = true`) → Apply wird sofort aktiv (*„N Titel als übersprungen merken“*).
- **Begründung:** Löst alle drei Nutzer-Szenarien ohne Überraschungen und hält alle bestehenden Tests zu 100 % grün.

### ADR-5: Eigener Restore-Endpunkt `POST /api/nas/tags-batch/skipped/restore`
- **Entscheidung:** Neuer Endpunkt in `gui/api/nas_api.py`, automatisch durch globale `auth_before_request` (Auth + CSRF) geschützt, plus dediziertes Rate-Limit `TAGS_BATCH_SKIPPED_RATE_LIMIT_MAX = 15` pro `60s` (`_tags_batch_skipped_hits`).
- **Strikte Validierung (`400`):**
  - `tag`: muss `isinstance(raw_tag, str)` sein, nach `normalize_quick_tags([raw_tag], strict=True)` muss explizit `len(norm) == 1` gelten (wichtig: `normalize_quick_tags` hat `allow_empty=True` und liefert bei `"   "` sonst `[]` statt `ValueError`!).
  - Genau eine Option: entweder `restore_all: true` (`isinstance(raw_all, bool)` und `emby_ids` fehlt/`None`) **oder** `emby_ids`: Liste nicht-leerer Strings (Roh-Länge `<= 2000`, dedupliziert `1..500`, `restore_all` fehlt/`None`/`False`). Beides gleichzeitig, keines von beiden, `restore_all: false` ohne `emby_ids` oder falsche Typen → HTTP `400`.
  - Antwort `200`: `{"ok": true, "tag": "<tag>", "restored": <int>, "remaining": <int>, "skipped_items": [...]}` (nur lokal, kein Emby-/NFO-Zugriff; bei `restored == 0` kein unnötiger Disk-Write; bei `OSError` beim Schreiben HTTP `500` mit sanitisiertem Fehler).

### ADR-6: Synchrones Cache-Busting (`?v=166` → `?v=167`) & strikte CSS-/DOM-Invarianten
- **Entscheidung:** Synchroner Bump `?v=166` → `?v=167` in allen Static-Dateien und gepinnten Frontend-Tests. Neue CSS-Regeln in `gui/static/style.css` werden ausschließlich am Dateiende unter `/* ROADMAP #129 ... */` angehängt (keine bestehenden Sektionskommentare ändern; kein `in oklch`, kein `color-mix(`, kein `color: var(--accent)`).
- **Wichtig — Strenge `forced-colors`-Regex in `roadmap_119_collection_picker_ux.test.js:625-632`:** Innerhalb `@media (forced-colors: active)` dürfen `color:`, `background:` und `outline:` **ausschließlich ein einzelnes CSS-Systemfarb-Keyword** tragen (z. B. `background: ButtonFace; color: ButtonText; border: 1px solid CanvasText; forced-color-adjust: auto;` — niemals `background: transparent` und niemals Shorthand `outline: 2px solid Highlight`!).
- **DOM-Sicherheit für Bestätigungsbanner & Filterleiste:** `#tags-batch-pager-confirm` wird in `index.html` aus `#tags-batch-pager` heraus als direktes Geschwisterelement nach `#tags-batch-pager` in `.mw-tb-col-right` platziert (damit es auch bei `!isPaged` nach einem Server-Filter sichtbar bleibt!). `#tags-batch-skipped-status` liegt außerhalb von `<details id="tags-batch-skipped-details">` (damit die Meldung sichtbar bleibt, wenn der letzte Eintrag zurückgeholt wird).

---

## 4. Akzeptanzkriterien

### Etappe 1 (`E1` — Backend: `only_prebooked`, `fsk_filter`, `other_rating`, atomarer lokaler Übersprungen-Merker, Restore-Endpunkt, `API.md` & `ROADMAP.md`)

- [ ] **E1-AK1 (Pre-Slice-Filter `only_prebooked` & `fsk_filter` sowie `other_rating` in `gui/core/tags_batch.py`):**
  Es prüft, dass `preview_tags_batch()` (`POST /api/nas/tags-batch/preview`):
  1. `only_prebooked` strikt als `bool | None` (fehlend/`None` → `False`, Nicht-`bool` → HTTP `400`) und `fsk_filter` strikt als `str | None` gegen `VALID_FSK_FILTERS` (`"all"`, `"0"`, `"6"`, `"12"`, `"16"`, `"18"`, `"eq:0"`, `"eq:6"`, `"eq:12"`, `"eq:16"`, `"eq:18"`, `"missing"`, `"unrated"`, `"other"`; fehlend/`None` → `"all"`, `int`/`bool`/sonstiger Wert → HTTP `400`) validiert.
  2. `raw_rating` zuerst steuerzeichen-bereinigt (`_CTRL_RE`) und jedes Item abwärtskompatibel um `other_rating: bool` (`fsk is None and bool(clean_raw_rating)`) ergänzt; bei `other_rating == True` bleibt `missing_fsk == True`, der Hinweis lautet `Keine deutsche FSK („<clean_raw_rating[:40]>“) — in Emby/NFO prüfen.` (bei reinem Steuerzeichen-String `other_rating == False`, `raw_rating == None`, Standardhinweis `Ohne FSK blockt Emby diesen Titel trotz Tag.`). Im `profile_gap`-Familien-Check bleiben fremde Einstufungen strikt ausgeschlossen (`gap_excluded_missing_fsk`).
  3. **vor** `only_prebooked`, `fsk_filter` und dem `MAX_BATCH_ITEMS = 200`-Schnitt die Gesamtzähler `summary.prebooked_total`, `summary.missing_fsk_total` und `summary.other_rating_total` ermittelt (während `summary.prebooked`, `summary.missing_fsk` und neu `summary.other_rating` weiterhin den aktuellen Block zählen).
  4. `only_prebooked` (außer auf `profile_gap`, dort wirkungslos mit `hidden_not_prebooked = 0`, `only_prebooked = False`) und `fsk_filter` **vor** dem `200`-Schnitt anwendet und **kombinierbar** unterstützt (z. B. `only_prebooked=True` + `fsk_filter="eq:16"`): Titel aus Position `> 200` rücken in Block 1 nach, Emby-`error`-Items bleiben immer sichtbar, und `summary` liefert zusätzlich `only_prebooked`, `fsk_filter`, `hidden_not_prebooked`, `hidden_fsk`.
- [ ] **E1-AK2 (Strikt read-only ladender, atomar + `.bak` schreibender Merker `data/tags_batch_skipped.json` in `gui/core/persistence.py` & `gui/core/tags_batch.py`):**
  Es prüft, dass:
  1. `gui/core/persistence.py` `tags_batch_skipped_lock = threading.RLock()` und `get_tags_batch_skipped_file_path()` (`<MW_DATA_DIR>/tags_batch_skipped.json`) bereitstellt.
  2. `_read_skipped_store_readonly()` strikt lesend arbeitet (**kein** `shutil.copy2` auf Disk bei Korruption!), nur JSON-`dict` akzeptiert, bei `OSError`/defektem JSON/Nicht-`dict` (z. B. `[]`, `"bad"`, `123`) lesend auf `.bak` (ebenfalls nur `dict`) und sonst auf `{"version": 1, "by_tag": {}}` zurückfällt; `preview_tags_batch()` erzeugt oder verändert niemals Dateien auf Disk.
  3. `_update_skipped_store()` unter `tags_batch_skipped_lock` bei No-op (`changed == False`) nicht auf Disk schreibt, bei Änderung eine bestehende Datei nur dann nach `.bak` sichert, wenn sie ein gültiges JSON-`dict` ist, atomar via `.tmp` + `flush` + `fsync` + `os.replace` schreibt und Schreibfehler (`OSError`) sichtbar propagiert (kein stilles `ok: true`).
  4. Schlüssel unter `by_tag` case-insensitiv (`tag.casefold()`) geführt, Titel (`<= 200` Z.)/`raw_rating` (`<= 40` Z.) von Steuerzeichen bereinigt, leere Tag-Buckets aus `by_tag` gelöscht und Überläufe über `MAX_SKIPPED_PER_TAG = 5000` / `MAX_SKIPPED_TAGS = 200` deterministisch nach ältestem `skipped_at` verdrängt werden.
- [ ] **E1-AK3 (Merker-Integration in `preview_tags_batch()` & `apply_tags_batch()`):**
  Es prüft, dass:
  1. `_resolve_scope(..., apply_skipped_filter: bool = False)` `present_in_scope_ids` (`status == "already_present"`) **vor** `profile_gap`-Filterung und **vor** `presence_filter` erfasst.
  2. `preview_tags_batch()` (`apply_skipped_filter=True`) bei genau 1 Tag (`len(tags) == 1`) die lokalen Einträge liest, alle in `present_in_scope_ids` enthaltenen (inzwischen getaggten) Einträge aus der Antwort-Liste `skipped_items` herausfiltert (deterministisch sortiert nach `(title.casefold(), media_type, emby_id)`, Schema `{emby_id, title, media_type, fsk, raw_rating, other_rating, skipped_at}`, `summary.skipped_total_for_tag == len(skipped_items)`), im Ergänzen-Modus (`scope == "profile_gap"` oder `presence_filter == "missing"`) gemerkte `will_add`-Titel **vor** dem `200`-Schnitt ausblendet (`summary.hidden_skipped`, Emby-`error`-Items bleiben sichtbar!) und bei Offline-Emby die lokalen `skipped_items` weiterhin read-only mit `summary.hidden_skipped == 0` liefert. Bei `presence_filter in ("present", "all")` ist `hidden_skipped == 0` (bei 1 Tag bleibt `skipped_items` sichtbar); bei `len(tags) >= 2` gilt `skipped_items == []`, `skipped_total_for_tag == 0`, `hidden_skipped == 0`.
  3. `apply_tags_batch()` (`apply_skipped_filter=False`, sodass zuvor übersprungene Titel auch auf `profile_gap` noch aufgelöst & getaggt werden können!) optional `skipped_emby_ids` akzeptiert:
     - Harte Validierung (`400`): nur bei `len(tags) == 1`; nicht-leere String-Liste `<= MAX_BATCH_ITEMS` (Roh-Länge `<= MAX_BATCH_ITEMS * 4`); paarweise disjunkt zu `emby_ids` und `remove_emby_ids`; `len(add_ids) + len(rem_ids) <= MAX_BATCH_ITEMS` **und** `len(skip_ids) <= MAX_BATCH_ITEMS`.
     - Ist `remove_emby_ids` **oder** `skipped_emby_ids` übergeben und `emby_ids` fehlt (`None`), setzt das Backend zwingend `add_ids = []` (niemals Legacy-All-Add!). Skip-only-Apply ohne `emby_ids` ist erlaubt (auch auf `profile_gap`!) und führt 0 Emby-/NFO-Schreibzugriffe aus. Bei `emby_ids: []` ohne `remove_emby_ids` und ohne `skipped_emby_ids` bleibt HTTP `400`.
     - Gespeichert werden ausschließlich `emby_id`s aus `res["all_items"]` mit `status == "will_add"`; Emby & NFOs werden für `skipped_emby_ids` nie angefasst.
     - Alle erfolgreich getaggten (`applied`, `applied_nfo_warning`) oder bereits vorhandenen (`already_present`) Titel werden automatisch für das/die betroffene(n) Tag(s) aus dem Merker entfernt (ohne Disk-Write, falls kein passender Eintrag im Store existiert).
     - `summary.skipped_recorded` meldet die Anzahl tatsächlich gespeicherter Merker-Einträge (`int >= 0`).
- [ ] **E1-AK4 (Restore-Endpunkt `POST /api/nas/tags-batch/skipped/restore` in `gui/api/nas_api.py` & `gui/core/tags_batch.py`):**
  Es prüft, dass `POST /api/nas/tags-batch/skipped/restore`:
  1. über `nas_api` automatisch unter `auth_before_request` (Auth + CSRF) läuft und ein eigenes Rate-Limit `15/60s` (`_tags_batch_skipped_hits` → HTTP `429`) besitzt.
  2. `tag` strikt (`isinstance(raw_tag, str)` + `normalize_quick_tags([raw_tag], strict=True)` mit `len == 1`, sonst `400`) und genau eine der beiden Optionen `emby_ids` (Roh-Länge `<= 2000`, `1..500` eindeutige nicht-leere Strings) **oder** `restore_all: true` (`isinstance(..., bool)`) validiert (beides gleichzeitig, keines von beiden, `restore_all: false` ohne `emby_ids`, Leerstring-Tag → `400`).
  3. die angeforderten Einträge (bzw. alle Einträge für dieses Tag) atomar mit `.bak` entfernt (bei `restored == 0` kein Disk-Write; leere Tag-Buckets werden gelöscht), weder Emby noch NFOs berührt, bei `OSError` HTTP `500` liefert und sonst `200 {"ok": true, "tag": ..., "restored": N, "remaining": M, "skipped_items": [...]}` zurückgibt.
- [ ] **E1-AK5 (`API.md`, `ROADMAP.md` & Backend-Tests):**
  Es prüft, dass `API.md` alle neuen Parameter, Antwortfelder und `POST /api/nas/tags-batch/skipped/restore` präzise dokumentiert, `ROADMAP.md` `## 129.` anlegt (Status in Arbeit / E1 umgesetzt) und `tests/test_roadmap_129_tags_polish_and_skipped.py` alle `E1-AK1..E1-AK5` abdeckt (inkl. `> 200` Pre-Slice-Nachrücken, Korruptions- & Nicht-Dict-Fallback `.bak` ohne Disk-Write bei Preview, `OSError`-Fehlerpropagation, Skip-only-Apply ohne versehentliches All-Add, `profile_gap` + Auto-Cleanup, `already_present`-Ausblendung in `skipped_items`, Überlauf-Eviction, Rate-Limit `429` & `400`-Fehlpfade). Alle bestehenden Backend-Tests bleiben 100 % grün.

### Etappe 2 (`E2` — Frontend: Vorgemerkt-Schalter, exakte FSK / fremde Einstufungen + Gesamtsuche, sichtbarer Übersprungen-Merker & Aufklapp-Ansicht, 5-Theme-WCAG-AA-CSS & `?v=167`)

- [ ] **E2-AK1 (Unabhängiger „Vorgemerkt“-Schalter, 1-Klick-Statuszeile & Geschwister-Confirm-Banner):**
  Es prüft, dass in `gui/static/index.html` und `gui/static/js/tags_batch_ui.js`:
  1. `#tags-batch-count-prebooked` ein nativer `<button type="button">` mit `aria-pressed="false|true"` ist (anzeigend `summary.prebooked_total ?? summary.prebooked`, im `apply`-Modus `disabled`, im `preview`-Modus interaktiv). Zusätzlich existiert in `#tags-batch-filters` ein Toggle-Button `#btn-tags-batch-prebooked-filter` (*„Nur Vorgemerkte (N)“*, `aria-pressed`), der genau dann sichtbar ist, wenn `prebookedCount > 0`. `#tags-batch-count-missing-fsk` zeigt konsistent `summary.missing_fsk_total ?? summary.missing_fsk`.
  2. Beide Schalter steuern denselben Zustand (`onlyPrebookedActive`), komplett **unabhängig** von `#tags-batch-filter-fsk` (`filterBatchPreviewItems(items, { onlyPrebooked: true, fsk: 'eq:16' })` kombinierbar).
  3. Bei Einzelblock-Ansicht (`!isPaged && !curServerOnlyPrebooked && prebookedTotal <= pagePrebooked`) filtert der Schalter sofort lokal; bei mehrblockiger Ansicht (`isPaged || prebookedTotal > pagePrebooked`) oder beim Ausschalten eines aktiven `curServerOnlyPrebooked` löst er `runPreview({ offset: 0, onlyPrebooked: nextVal, fskFilter: curServerFskFilter, keepFilters: true })` aus.
  4. `#tags-batch-pager-confirm` steht in `index.html` als **direktes Geschwisterelement nach `#tags-batch-pager`** in `.mw-tb-col-right` (so bleibt es auch sichtbar, wenn ein Server-Filter auf `< 200` Treffer schrumpft und `#tags-batch-pager` ausgeblendet ist!). `pendingPagerOffset` wird zu `pendingPreviewAction` verallgemeinert (schützt `selectionManual || removeIds.size > 0` sowohl bei Blockwechsel mit bestehenden Texten als auch bei Server-Filter-Wechsel mit passendem Text; `syncPager()` bei `!isPaged` verwirft keinen Nicht-Pager-Confirm; Paging-Buttons `btnPrevPg`/`btnNextPg`/`btnPagerConfirmYes` reichen `onlyPrebooked: curServerOnlyPrebooked`, `fskFilter: curServerFskFilter` und `keepFilters: true` weiter; `#btn-tags-batch-preview` setzt `curServerOnlyPrebooked = false`, `curServerFskFilter = 'all'` zurück).
- [ ] **E2-AK2 (Exakte FSK-Stufen, fremde Einstufungen `Andere: …`, Pre-Slice-Gesamtsuche & offene Filterleiste bei 0 Treffern):**
  Es prüft, dass:
  1. `#tags-batch-filter-fsk` mit direktem `<option value="all">Alle</option>` beginnt und per `<optgroup>` die drei Gruppen anbietet:
     - *Genau diese Stufe:* `0` (`FSK 0`), `eq:6` (`Nur FSK 6`), `eq:12` (`Nur FSK 12`), `eq:16` (`Nur FSK 16`), `eq:18` (`Nur FSK 18`)
     - *Bis maximal:* `6` (`≤ FSK 6`), `12` (`≤ FSK 12`), `16` (`≤ FSK 16`), `18` (`≤ FSK 18`)
     - *Ohne deutsche FSK:* `unrated` (`Ohne Einstufung (leer)`), `other` (`Andere Einstufung (z. B. PG-13)`), `missing` (`Alle ohne deutsche FSK`)
  2. `filterBatchPreviewItems()` sämtliche Werte (`all`, `0`, `eq:0/6/12/16/18`, `6/12/16/18`, `unrated`, `other`, `missing`) sowie `onlyPrebooked: true` exakt filtert und alle bestehenden Filter-Tests unverändert bestehen.
  3. `renderTagsBatchPreview()` für Titel mit `it.fsk == null && (it.other_rating || it.raw_rating)` eine Pill `Andere: <gekürzt max 24 Z.>` (XSS-sicher via `textContent`) statt `Ohne FSK` rendert; `#tags-batch-counters` zeigt bei `other_rating_total ?? other_rating > 0` den Zähler `#tags-batch-count-other-rating` (*„Andere Einstufung: N“*).
  4. `#tags-batch-filter-fsk` auf `change` den geladenen Block weiterhin **sofort synchron** filtert. `#tags-batch-filters` bleibt sichtbar, sobald `all.length > 0 || curServerOnlyPrebooked || curServerFskFilter !== 'all'` (keine 0-Treffer-Sackgasse!). `#btn-tags-batch-fsk-server-search` deckt alle 3 Zustände sauber ab:
     - sichtbar bei `(isPaged && flt.fsk !== 'all') || curServerFskFilter !== 'all'`;
     - wenn `flt.fsk !== 'all' && flt.fsk !== curServerFskFilter`: Text *„In gesamter Bibliothek danach suchen“* → lädt `fskFilter: flt.fsk`;
     - wenn `curServerFskFilter !== 'all' && (flt.fsk === curServerFskFilter || flt.fsk === 'all')`: Text *„FSK-Gesamtsuche aufheben“* → setzt `flt.fsk = 'all'` und lädt `fskFilter: 'all'`.
     `runPreview({ keepFilters: true })` nutzt `inv(off > 0 || keepFilters)` und überschreibt bei `profile_gap` (`if (scope === 'profile_gap' && off === 0 && !keepFilters)`) keine manuell angepassten Genres. `#btn-tags-batch-filter-reset` setzt lokale Filter zurück und lädt bei aktivem Server-Filter (`curServerOnlyPrebooked || curServerFskFilter !== 'all'`) ungefiltert nach (mit `pendingPreviewAction`-Schutz). `emptyText` unterscheidet ehrlich `hidden_fsk > 0`, `hidden_not_prebooked > 0` und `hidden_skipped > 0`.
- [ ] **E2-AK3 (Sichtbarer Übersprungen-Merker beim Anwenden mit 3-Flag-Schutz & Skip-only-Report):**
  Es prüft, dass in `gui/static/js/tags_batch_ui.js` und `gui/static/index.html`:
  1. Ein Helfer `getSingleTargetTag()` bei `scope === 'profile_gap'` sauber `lastRes?.target_tags?.[0]` (bzw. das aktive Profil-Tag aus `gapProfSel`) nutzt und sonst `lastRes?.target_tags` / `sel` (genau 1 Tag).
  2. `#tags-batch-remember-skipped-wrap` (Checkbox `#tags-batch-remember-skipped` + Label `#tags-batch-remember-skipped-label`) in `#tags-batch-selection-bar` genau dann sichtbar ist, wenn `mode === 'preview'`, `lastRes?.emby_available`, `previewAutoSelect === true` (`profile_gap` oder `curPresence === 'missing'`), `getSingleTargetTag()` gesetzt ist und `visDeselected.length > 0` (`selIdsOf(vis).filter((id) => !selIds.has(id))`). Ausgefilterte Titel werden **niemals** gezählt und **niemals** in `skipped_emby_ids` gesendet. Im Modus `present`, `all` oder bei `>= 2` Tags bleibt die Zeile verborgen und `skipped_emby_ids` wird nie gesendet.
  3. Die 3-Flag-Regel aus ADR-4 gilt exakt (`rememberSkippedManual`, `bulkDeselectUsed`, `hadManualDeselect`):
     - Einzel-Abwahl per Checkbox (`onToggle(id, false)`) aktiviert Auto-Merken nur bei `!bulkDeselectUsed && selIds.size > 0` (fällt bei `selIds.size === 0` zurück auf `false` → `roadmap_127_ux_feinschliff_e2.test.js:140-143` bleibt grün!).
     - `#btn-tags-batch-deselect-visible` setzt `bulkDeselectUsed = true`, `hadManualDeselect = false` (nachfolgendes An- und wieder Abhaken reaktiviert kein Auto-Merken für die restlichen abgewählten Titel!).
     - Manuelles Anhaken von `#tags-batch-remember-skipped` setzt `rememberSkippedManual = true`, `rememberSkipped = true` und aktiviert `#btn-tags-batch-apply` auch bei `selIds.size === 0` (*„N Titel als übersprungen merken“* bzw. im Kombifall *„N Titel jetzt taggen (+M übersprungen merken)“*).
  4. `renderTagsBatchApplyReport()` weist `summary.skipped_recorded > 0` klar im Ergebnis aus (bei reinem Merker-Lauf ohne `0 ergänzt`, z. B. *„Ergebnis: 3 als übersprungen gemerkt (Emby & NFOs unverändert), 0 Fehler.“*), und beim Skip-only-Apply (`items: []`) erhält `renderTagsBatchPreview(listBox, j, d, { emptyText: ... })` einen passenden Text statt *„Keine Filme oder Serien gefunden.“*.
- [ ] **E2-AK4 (Aufklapp-Ansicht „Beim letzten Mal übersprungen (N)“ & Zurückholen):**
  Es prüft, dass:
  1. `#tags-batch-counters` den Zähler `#tags-batch-count-hidden-skipped` (*„Übersprungen ausgeblendet: N“*) zeigt, sobald `summary.hidden_skipped > 0`.
  2. Im rechten Vorschaubereich ein natives `<details id="tags-batch-skipped-details" class="mw-tb-info-disclosure mw-tb-skipped-details hidden">` mit `<summary id="tags-batch-skipped-summary" class="mw-tb-info-toggle">Beim letzten Mal übersprungen (N)</summary>` genau dann sichtbar ist, wenn `lastRes.skipped_items?.length > 0` (bei genau 1 Tag); direkt darunter als **Geschwisterelement außerhalb** von `<details>` liegt `#tags-batch-skipped-status` (`role="status" aria-live="polite"`, initial `hidden`, bei `inv()`/`runPreview()` geleert).
  3. Der Inhalt 1 kurzen Alltagssatz (*„Lokal für ‚tag‘ gemerkt — Emby und NFOs bleiben unberührt.“*), `#btn-tags-batch-restore-all-skipped` (*„Alle zurückholen“*) sowie `<ul id="tags-batch-skipped-list">` mit XSS-sicher (`textContent`) gerenderten Einträgen (Film/Serie-Pill, Titel, FSK-/Andere-Pill, Einzel-Button `data-restore-skipped-id` *„Zurückholen“*) enthält.
  4. Klick auf *„Zurückholen“* bzw. *„Alle zurückholen“* respektiert `busy`, sendet `POST /api/nas/tags-batch/skipped/restore`, gibt `busy` im `finally` vor einem ggf. folgenden `runPreview()` wieder frei und meldet Fehler sauber via `setErr(...)`. Bei Erfolg ohne aktive ungespeicherte Markierungen (`!selectionManual && removeIds.size === 0 && !rememberSkippedManual`) wird die Vorschau sofort neu geladen (`runPreview({ offset: curOff, onlyPrebooked: curServerOnlyPrebooked, fskFilter: curServerFskFilter, keepFilters: true })`); bei aktiven manuellen Markierungen bleiben diese erhalten, die Aufklapp-Ansicht aktualisiert sich direkt aus `j.skipped_items`, und `#tags-batch-skipped-status` (außerhalb `<details>`, also auch beim Zurückholen des letzten Titels sichtbar!) informiert ruhig über die Wiederaufnahme bei der nächsten Vorschau.
- [ ] **E2-AK5 (5-Theme WCAG-AA CSS, `?v=167`-Sync, Projekt-Invarianten, `ROADMAP.md` & Frontend-Tests):**
  Es prüft, dass:
  1. `gui/static/style.css` neue Regeln ausschließlich am Dateiende unter `/* ROADMAP #129 Stapel-Tagging Feinschliff (5-Theme WCAG-AA) */` ergänzt (alle bestehenden Sektionskommentare unverändert; kein `in oklch`, kein `color-mix(`, kein `color: var(--accent)`). `<button id="tags-batch-count-prebooked">` erhält `font: inherit; cursor: pointer;` und einen klar erkennbaren interaktiven Zustand (Hover/Aktiv-Hervorhebung, `:focus-visible`, `min-height: 36px` bei `<= 640px`, im `:disabled`-Zustand ruhig ohne Pointer). In `@media (forced-colors: active)` nutzen `color`, `background` und `outline` strikt einzelne CSS-Systemfarb-Keywords (niemals `transparent`, niemals Shorthand `outline: 2px solid ...` — Kompatibilität zu `roadmap_119_collection_picker_ux.test.js:625-632`).
  2. Cache-Busting synchron von `?v=166` auf `?v=167` über alle Static-Dateien und gepinnten Frontend-Tests angehoben ist; sämtliche harten Projekt-Invarianten grün bleiben (`app.js` = 12 Imports, `film_wizard.js` = 3 Imports, `nfo_editor.js` `<= 1073` Zeilen & 32 Exports, `tags_settings_ui.js` = 0 lokale Imports, 7-Dateien-Summe `<= 7105`, `ROADMAP.md` `## 129.` auf `[x] erledigt`).
  3. Neue Testsuite `tests/frontend/roadmap_129_tags_polish_ui.test.js` alle `E2-AK1..E2-AK5` abdeckt und `npm run test:frontend` vollständig grün durchläuft.

---

## 5. Etappen

### E1 — Backend: Pre-Slice `only_prebooked` & `fsk_filter`, `other_rating`, atomarer lokaler Übersprungen-Merker, Restore-Endpunkt, `API.md` & `ROADMAP.md`
- **Ziel:** Vollständige, abwärtskompatible Backend-Unterstützung für `only_prebooked`, `fsk_filter` (inkl. exakter FSK-Stufen, `unrated` & `other`), `other_rating`, streng read-only ladenden / atomar + `.bak` schreibenden lokalen Übersprungen-Merker (`data/tags_batch_skipped.json`), `skipped_emby_ids` in `apply_tags_batch()` samt Auto-Bereinigung sowie `POST /api/nas/tags-batch/skipped/restore` (Auth/CSRF + Rate-Limit).
- **Akzeptanzkriterien:** `E1-AK1`, `E1-AK2`, `E1-AK3`, `E1-AK4`, `E1-AK5`
- **Erlaubte Dateien:**
  - `gui/core/persistence.py`
  - `gui/core/tags_batch.py`
  - `gui/api/nas_api.py`
  - `API.md`
  - `ROADMAP.md`
  - `tests/test_*.py`
- **Diff-Schätzung:** ~22–35 KB.
- **Worker-Profil:** `standard` (neue atomare `.bak`-Persistenz mit Read-only-Loader, neuer API-Endpunkt mit Rate-Limit, kombinierte Pre-Slice-Filterung vor dem 200er-Schnitt & strikte Validierung).
- **Abbruchkriterium:** Stopp, falls `preview_tags_batch()` auf Disk schreibt (auch bei korrupter Datei!), Emby oder NFOs für `skipped_emby_ids`/Restore angefasst werden, Skip-only ohne `emby_ids` versehentlich Titel taggt, `len(add_ids) + len(rem_ids) > MAX_BATCH_ITEMS` erlaubt wird, `profile_gap` fremde Einstufungen (`PG-13`) fälschlich als Kinder-FSK durchlässt, das `7105`-Zeilen-Budget berührt wird oder bestehende Backend-Tests fehlschlagen.

### E2 — Frontend: Unabhängiger Vorgemerkt-Schalter, exakte FSK-Stufen & fremde Einstufungen, sichtbarer Übersprungen-Merker, Aufklapp-Ansicht, CSS & `?v=167`
- **Ziel:** Komplette Frontend-Umsetzung für den 1-Klick-Vorgemerkt-Schalter (Statuszeile + Filter-Toggle, kombinierbar mit FSK-Filter, Pre-Slice bei > 200, Geschwister-Confirm-Banner), gegliedertes FSK-Dropdown mit exakten Stufen & fremden Einstufungen (`Andere: …`) inkl. Pre-Slice-Gesamtsuche & offener Filterleiste bei 0 Treffern, transparenten Übersprungen-Merker-Haken mit 3-Flag-Schutz, Aufklapp-Ansicht *„Beim letzten Mal übersprungen (N)“* mit Einzel-/Sammel-Zurückholen, 5-Theme-WCAG-AA-CSS, `?v=167`-Sync, `ROADMAP.md` `#129` als erledigt und grüne Frontend-Tests.
- **Akzeptanzkriterien:** `E2-AK1`, `E2-AK2`, `E2-AK3`, `E2-AK4`, `E2-AK5`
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
- **Diff-Schätzung:** ~32–48 KB.
- **Worker-Profil:** `standard` (kombiniertes Pre-Slice-/Lokal-Filter-State-Management, 3-Flag-Abwahl-Erkennung mit Pager-Confirm-Schutz, Restore-Flow, 5-Theme-CSS & `?v=167`-Nachzug).
- **Abbruchkriterium:** Stopp, falls eine Projekt-Invariante (`12` Imports in `app.js`, `3` in `film_wizard.js`, `<= 1073` Zeilen in `nfo_editor.js`, `0` Imports in `tags_settings_ui.js`, `<= 7105` 7-Dateien-Summe, `?v=167`-Sync), `forced-colors` (Single-Keyword-Systemfarben!) / WCAG-AA oder XSS-Schutz verletzt wird, ausgefilterte Titel als übersprungen gesendet werden oder bestehende Frontend-Tests außerhalb des `?v=166` → `?v=167`-Bumps abgeschwächt werden.

### E3 — Code-, CI- & Bedienbarkeits-Feinschliff aus den parallelen internen Reviews
- **Ziel:** Alle Befunde (`1` kritisch, `7` wichtig, `2` kosmetisch) aus dem unabhängigen End-to-End-Code-Review und dem Bedienbarkeits-/Barrierefreiheits-Review auf Commit `6635598` minimal, sauber und rückwärtskompatibel schließen, ohne neue Features hinzuzufügen.
- **Akzeptanzkriterien:**
  - **E3-AK1 (Backend-CI-Fix & Erhalt lokaler Vorgemerkt-Auswahl):**
    1. `tests/test_roadmap_129_tags_polish_and_skipped.py:521` prüft nach dem E2-Statuswechsel in `ROADMAP.md` robust auf `"E1 Backend"` und `"- [x] **Status:** erledigt"` (statt dem entfernten Zwischenstand `"E1 Backend umgesetzt"`).
    2. `gui/static/js/tags_batch_ui.js`: `btnFskServerSearch` (Start & Aufheben) sowie Pager (`btnPrevPg`/`btnNextPg`) übergeben `onlyPrebooked: isOnlyPrebookedActive()` (statt nur `curServerOnlyPrebooked`), sodass ein lokal aktivierter „Nur Vorgemerkte“-Filter beim Wechsel/Aufheben der FSK-Gesamtsuche oder beim Blockwechsel niemals still verloren geht.
  - **E3-AK2 (Statuszeile ohne Doppelzählung & bereichstreue FSK-Gesamtsuche):**
    1. In `setCounts()` zeigt `#tags-batch-count-missing-fsk` ausschließlich wirklich einstellungslose Titel (`Math.max(0, missingFskCnt - otherRatingCnt)` → keine Doppelzählung neben `Andere Einstufung: N`); weicht `prebooked_total` vom aktuellen Block ab (`prebooked_total > pagePrebooked`), zeigt `#tags-batch-count-prebooked` klar `Vorgemerkt: N gesamt` (sonst `Vorgemerkt: N`).
    2. `#btn-tags-batch-fsk-server-search` wählt sein Label bereichstreu (`In gesamter Bibliothek danach suchen` bei `scope === 'all_categories'`, sonst `Im gesamten Bereich danach suchen`) und setzt kein widersprüchliches `aria-pressed="true"` auf dem Aktions-Text `FSK-Gesamtsuche aufheben` (`removeAttribute('aria-pressed')`).
    3. Wechselt der Nutzer `#tags-batch-filter-fsk` auf `'all'`, während eine FSK-Gesamtsuche aktiv ist (`curServerFskFilter !== 'all'`), stößt der Change-Handler direkt `requestPreviewReload({ type: 'server_filter', offset: 0, onlyPrebooked: isOnlyPrebookedActive(), fskFilter: 'all', keepFilters: true, nextLocalFsk: 'all', triggerBtn: fltFsk })` an (bei Abbruch im Confirm-Banner wird `flt.fsk` + `fltFsk.value` sauber auf den vorherigen Wert zurückgestellt!).
    4. Bei `all.length > 0 && vis.length === 0 && isPaged && flt.fsk !== 'all' && curServerFskFilter === 'all'` weist `emptyText` explizit auf den 200er-Block-Ausschnitt und den Such-Button links hin.
  - **E3-AK3 (Alltagssprache, Grammatik, Erkennbarkeit, Fokus, Mobile & `superfood-light` / `forced-colors`):**
    1. Reload-Confirm-Texte nutzen Alltagssprache (`beim Neuladen der Liste` statt `beim serverseitigen Neuladen`); `#btn-tags-batch-pager-confirm-no` zeigt bei Server-Filter-Reload `Auswahl behalten` (bei Pager bleibt `Bleiben`). Beim Öffnen von `#tags-batch-pager-confirm` (und `#tags-batch-remove-confirm`) wird `scrollIntoView?.({ block: 'nearest' })` ausgeführt.
    2. Plural-Verb-Korrektur in `restoreSkipped()` (`restoredN === 1 ? 'erscheint' : 'erscheinen'`); nach erfolgreichem Restore ohne Reload wandert der Fokus gezielt zum nächsten `.mw-tb-restore-btn`, sonst `#tags-batch-skipped-summary`, sonst (wenn `<details>` hidden) `#tags-batch-skipped-status` (`tabindex="-1"`) bzw. `prevBtn`.
    3. `#tags-batch-count-prebooked` erhält `font-weight: 600` (nach `font: inherit; cursor: pointer;`), erklärendes `title` + `aria-label` (Filterfunktion klar benannt) sowie in `body.theme-superfood-light` beim Hover einen sichtbar abgesetzten gelben Ton (`background:#fef3c7;border-color:#d97706;filter:none` statt Aufhellung auf Weiß); `#btn-tags-batch-prebooked-filter` erhält ein erklärendes `title`.
    4. `selCnt` meldet bei reinem Übersprungen-Merken klar `Geplant: … lokal als übersprungen merken`; in `#tags-batch-skipped-details` erscheint bei `curPresence === 'all'` ein kurzer Zusatzhinweis, dass automatisches Ausblenden in „Nur ohne dieses Tag“ und im Familien-Check greift.
    5. In `gui/static/style.css` (`#129`-Block): `@media (max-width: 640px)` ergänzt `#btn-tags-batch-restore-all-skipped` und `.mw-tb-remember-skipped` auf `min-height: 36px`; `@media (forced-colors: active)` trennt nicht-interaktive Elemente (`.mw-tb-pill-other`, `.mw-tb-skipped-details`) auf `background:Canvas;color:CanvasText;border:1px solid CanvasText;forced-color-adjust:auto` und nimmt `#btn-tags-batch-restore-all-skipped` in die `ButtonFace`/`ButtonText`-Regel auf (strikt einzelne Systemfarb-Keywords!).
    6. Regressionstests in `tests/frontend/roadmap_129_tags_polish_ui.test.js` & `tests/test_roadmap_129_tags_polish_and_skipped.py` komplett grün (`python3 -m unittest tests/test_roadmap_129_tags_polish_and_skipped.py && npm run test:frontend`).
- **Erlaubte Dateien:**
  - `gui/static/js/tags_batch_ui.js`
  - `gui/static/style.css`
  - `gui/static/index.html`
  - `tests/test_roadmap_129_tags_polish_and_skipped.py`
  - `tests/frontend/roadmap_129_tags_polish_ui.test.js`
- **Diff-Schätzung:** ~10–18 KB.
- **Worker-Profil:** `light` (eng begrenzte, vollständig benannte CI-, Logik-, UX-, Kontrast- und Fokus-Nachbesserungen).
- **Abbruchkriterium:** Stopp, falls `?v=167`-Sync, `7105`-Zeilen-Budget, `forced-colors` (Single-Keyword-Systemfarben) oder irgendein bestehender Backend-/Frontend-Test verletzt wird.

---

## 6. Explizit begründete Bestands-Test-Anpassungen

- **`?v=166` → `?v=167`** in allen gepinnten Frontend-Tests (reine Versionsnummern-Synchronisation, ohne sonstige Assertions abzuschwächen).
- **Keine weiteren Bestands-Test-Abschwächungen zulässig:** Alle bestehenden Backend- und Frontend-Assertions (insbesondere `test_roadmap_128_tags_remove_and_centered.py:394`, `roadmap_119_collection_picker_ux.test.js:625-632`, `roadmap_126_e3_tags_batch_ui.test.js`, `roadmap_127_e2_filter_and_gap.test.js`, `roadmap_127_ux_feinschliff_e2.test.js:140-143`, `roadmap_128_tags_centered_ui.test.js`) bleiben **unverändert** grün.
