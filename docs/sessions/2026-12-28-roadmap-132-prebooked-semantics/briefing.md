---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-28
approval_quote: "ja Go"
alex_option_choice: "Ansatz A: Vorgemerkt strikt nur für bereits getaggte Titel + Konjunktiv-Hinweis + kein automatisches Vor-Anhaken über Profil-FSK (Alle sichtbaren wählen nimmt sie weiterhin mit)"
alex_option_date: 2026-12-28
---

# Briefing — `ROADMAP #132`: Echtes „Vorgemerkt“ (nur bereits getaggte Titel) & sichere FSK-Vorauswahl (Ansatz A, `?v=170`)

- **status:** `approved` (Plan-Review R2 `VERDICT: APPROVE`; Alex' Klasse-B-Freigabe `2026-12-28`)
- **approval_quote:** `Alex: „ja Go“`
- **decision_quote:** `Alex: „Der Ansatz A ist auch am besten. Mir ist dann wichtig, wenn ich sage 'Alle sichtbaren anwählen', dass dann aber auch die mitgenommen werden, die vorgemerkt werden. Und eben mit dem Hinweis, der ist auch super und das passt dann ganz gut.“`
- **scope:** `gui/core/tags_batch.py`, `gui/static/js/tags_batch_ui.js`, synchrones `?v=169` → `?v=170` Cache-Busting (9 Produktionsdateien, `nfo_editor.js` zeilenneutral `<= 1073`, 7-Dateien-Budget `<= 7105`), `API.md`, `ROADMAP.md`, kausale Anpassung von 4 Backend-Tests (`test_roadmap_126_e3`, `127_e2`, `129`, `130`), `?v=170`-Pins in 15 Frontend-Tests sowie 2 neue Testdateien (`tests/test_roadmap_132_prebooked_semantics.py`, `tests/frontend/roadmap_132_prebooked_selection_ui.test.js`). **Keine** Änderungen an Emby-/NFO-Schreibpfaden, Auth/CSRF, Rate-Limiting oder `persistence.py`.

## Problem (Live-Handtest `v169`)

1. In `gui/core/tags_batch.py:596-597` setzt `_item()` pauschal `prebooked = True` und den Hinweis `Vorgemerkt ({p['name']}): FSK {fsk} > FSK {p['max_fsk']} — erst ab FSK {fsk} sichtbar.` für **jeden** Titel mit `fsk > p["max_fsk"]` — unabhängig davon, ob das Profil-Tag überhaupt schon in Emby gesetzt ist (`current_tags`).
2. Im Modus *„Nur ohne dieses Tag“* (`presence_filter == "missing"`) erscheinen dadurch alle untaggten FSK-12/16/18-Titel der Bibliothek unter **`Vorgemerkt: 287 gesamt`** / **`Nur Vorgemerkte (287)`** mit dem Text *„Vorgemerkt (Mattheo)“* — obwohl sie das Tag gar nicht tragen (und deshalb unter *„Nur mit diesem Tag“* auch nicht auffindbar/entfernbar sind).
3. Gleichzeitig hakt das Frontend im Modus `previewAutoSelect` (`presence === 'missing'`) automatisch alle `will_add`-Titel inkl. untaggter FSK-12/16/18-Titel vorab an (`selIdsOf`), wodurch bei einem unbedachten Klick versehentlich FSK-12/16/18-Titel für ein FSK-6-Profil getaggt werden können.

## Architekturentscheidungen (ADR)

### ADR-1: Strikte Trennung `prebooked` vs. `above_profile_fsk` in `gui/core/tags_batch.py`
- **Entscheidung:** In `_item()` (`gui/core/tags_batch.py:589-600`) wird für jedes Profil `p` in `profs` mit `p.get("max_fsk") is not None` und `fsk is not None and fsk > p["max_fsk"]` geprüft, ob das Profil-Tag im Emby-Item **bereits vorhanden** ist:
  ```python
  tag_present = bool(eid and not err and str(p.get("tag") or "").strip().casefold() in cur_map)
  ```
  - **Wenn `tag_present` wahr ist (wirklich vorgemerkt):**
    - Hinweis: `f"Vorgemerkt ({p['name']}): FSK {fsk} > FSK {p['max_fsk']} — erst ab FSK {fsk} sichtbar."`
    - `pre = True` (`prebooked: True`)
  - **Wenn `tag_present` falsch ist (noch nicht getaggt, aber über Profil-FSK-Grenze):**
    - Hinweis: `f"Über FSK-Grenze ({p['name']}): FSK {fsk} > FSK {p['max_fsk']} — wäre erst ab FSK {fsk} sichtbar."`
    - `above_fsk = True` (`above_profile_fsk: True`)
  - Das zurückgegebene Item-Dict ergänzt additiv `"above_profile_fsk": above_fsk` (bei `fsk is None` sind sowohl `prebooked` als auch `above_profile_fsk` `False`).
  - `prebooked_total`, `prebooked` und `only_prebooked` in `_resolve_scope()` / `preview_tags_batch()` filtern und zählen unverändert über `i.get("prebooked")` (und halten Emby-`error`-Items weiterhin sichtbar). Damit zählen sie nun exakt und ausschließlich **wirklich bereits getaggte** Titel über der Profil-FSK-Grenze.
- **Alternativen:** (a) Nur den Hinweistext ändern und `prebooked` für untaggte Titel beibehalten; (b) Zwei separate Zähler/Filter-Buttons (*„Bereits vorgemerkt“* + *„Über FSK-Grenze“*).
- **Begründung:** Ein Titel, der ein Profil-Tag noch gar nicht trägt, ist faktisch nicht „vorgemerkt“. Durch die strikte Bindung an `tag_present` erscheinen vorgemerkte Titel genau in *„Nur mit diesem Tag“* und *„Alle“* (wo sie geprüft und entfernt werden können), und bei Multi-Tag-Kombinationen (1 Profil-Tag vorhanden, 1 anderes fehlt) liefert jedes Profil exakt den zutreffenden Hinweis sowie beide Flags unabhängig.
- **Konsequenzen:** Im Modus `presence_filter == "missing"` mit 1 Profil-Tag ist `prebooked_total == 0` (kein irreführender `Vorgemerkt`-Zähler mehr); `apply_tags_batch()` bleibt vollständig unverändert (bewusst ausgewählte `above_profile_fsk`-Titel lassen sich weiterhin problemlos taggen/vormerken).

### ADR-2: Sichere automatische Vorauswahl (`autoSelIdsOf`) bei vollem manuellem Mitnehmen (`selIdsOf`) im Frontend
- **Entscheidung:** In `gui/static/js/tags_batch_ui.js`:
  - Neuer Helfer neben `selIdsOf`:
    ```js
    const autoSelIdsOf = (a) => (Array.isArray(a) ? a : [])
      .filter((i) => i?.status === 'will_add' && i?.emby_id && !i?.above_profile_fsk)
      .map((i) => String(i.emby_id));
    ```
  - **`autoSelIdsOf` wird ausschließlich genutzt für:**
    1. Initiale automatische Vorauswahl in `runPreview()` (Zeile `1288`): `selIds = new Set(j.emby_available && previewAutoSelect ? autoSelIdsOf(filterBatchPreviewItems(j.items || [], { ...flt, query: '' })) : []);`
    2. Automatische Nachführung bei Filterwechsel in `syncAutoSelection()` (Zeile `649`): `selIds = new Set(lastRes.emby_available ? autoSelIdsOf(filterBatchPreviewItems(lastRes.items || [], { ...flt, query: '' })) : []);`
    3. Übersprungen-Merker in `getVisibleDeselectedIds()` (Zeile `309`): `return autoSelIdsOf(v).filter((id) => !selIds.has(id));` — damit lösen nie vorausgewählte `above_profile_fsk`-Titel keinen falschen Massen-„Abgewählte Titel ausblenden“-Merker aus, wenn ein einzelner FSK-passender Titel abgewählt wird.
  - **`selIdsOf` (inkl. `above_profile_fsk: true`!) bleibt unverändert für alle bewussten Nutzeraktionen:**
    - **„Alle sichtbaren wählen“** (`btn-tags-batch-select-visible`, Zeile `1977` — nimmt explizit alle sichtbaren `will_add`-Titel inkl. `above_profile_fsk: true` mit!)
    - **„Nur sichtbare auswählen“** (`btn-tags-batch-select-only-visible`, Zeile `1977` — nimmt ebenfalls alle sichtbaren `will_add`-Titel inkl. `above_profile_fsk: true` mit!)
    - **„Sichtbare abwählen“** (`btn-tags-batch-deselect-visible`, Zeile `1977`)
    - **`keepOnlyVisible()`** (Zeile `1964`), Einzel-Checkbox-Klicks (`onToggle`) und Auswahl-Leisten-Sichtbarkeit (`allS`).
  - **Kleiner Text-Feinschliff:** Tooltip auf `#btn-tags-batch-prebooked-filter` (Zeilen `334-336`) präzisieren auf `'Nur Titel anzeigen, die trotz höherer FSK dieses Tag bereits vorgemerkt haben'`.
- **Alternativen:** Auch `selIdsOf` für `above_profile_fsk` sperren oder Checkboxen deaktivieren.
- **Begründung:** Entspricht exakt Alex' Anforderung: Kein versehentliches automatisches Anhaken von FSK-12/16/18-Titeln, aber bei bewusstem Klick auf *„Alle sichtbaren wählen“* (oder Einzel-Checkbox) werden sichtbare Titel über FSK-Grenze vollständig mitgenommen, sodass gezieltes Vormerken jederzeit flüssig bleibt.
- **Konsequenzen:** Keine neuen UI-Elemente oder CSS-Änderungen nötig; `renderTagsBatchPreview` zeigt die neuen Konjunktiv-Hinweise automatisch unter jedem betroffenen Titel an.

### ADR-3: Doku (`API.md`, `ROADMAP.md`), Synchrones `?v=170`, 7-Dateien-Budget & Kausale Test-Updates
- **Entscheidung:**
  - `API.md`: Abschnitt `/api/nas/tags-batch/*` um `ROADMAP #132` ergänzen (`prebooked` nur bei vorhandenem Profil-Tag in `current_tags` + `fsk > max_fsk`; neues Item-Feld `above_profile_fsk: bool` und Konjunktiv-Hinweis `Über FSK-Grenze (<Profil>): FSK <X> > FSK <Y> — wäre erst ab FSK <X> sichtbar.`).
  - `ROADMAP.md`: Eintrag `## 132.` anlegen und nach Umsetzung als `[x] erledigt` markieren.
  - Synchrones Cache-Busting `?v=169` → `?v=170` in allen 9 Produktionsdateien (`gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js` [zeilenneutral `1070 <= 1073`], `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js`, `gui/static/js/tags_batch_ui.js`, `gui/static/js/tags_manage_ui.js`, `gui/static/js/tags_modal_ui.js`) und allen 15 bestehenden Frontend-Testdateien (`7105/7105` Budget gewahrt).
  - Kausale Anpassung der 4 bestehenden Backend-Tests, deren Fixtures noch untaggte Titel als `prebooked: True` erwarteten:
    1. `tests/test_roadmap_126_e3_tags_batch.py:71-72`: `Abenteuer` (`tags=["fremd"]`, FSK 12) ist untaggt → `prebooked == False`, `above_profile_fsk == True`, Hinweis enthält `"Über FSK-Grenze"` & `"FSK 12"`.
    2. `tests/test_roadmap_127_e2_filter_and_gap.py:49`: `Alpha` (`tags=[]`, FSK 12) ist untaggt → `summary["prebooked"] == 0` (und `bt["Alpha"]["above_profile_fsk"] is True`).
    3. `tests/test_roadmap_129_tags_polish_and_skipped.py:147-149`: `z-f12`, `z-f16`, `z-f18` erhalten `["kind-leon"]` in der Emby-Fixture (echte bereits vorgemerkte Titel!), sodass alle `only_prebooked`-, `prebooked_total`- und `eq:16`-Pre-Slice-Assertions weiterhin das echte Verhalten prüfen.
    4. `tests/test_roadmap_130_tags_flow_filters.py:213, 216, 282-284, 305-308`: `z-m-pre` erhält `["alt-tag", "emilia_ab_11"]` und `z-s-hor` erhält `["emilia", "emilia_ab_11"]` (echte bereits vorgemerkte Titel über `max_fsk=12`!); in Schritt 5 (`presence_filter="missing"`) werden die erwarteten Zähler auf `hidden_already_present: 3`, `hidden_fsk: 202` und in Schritt 7 (`profile_gap`, Zeilen `305-308`) auf `gap_already_tagged: 3`, `gap_excluded_above_fsk: 0` (da `status == "already_present"` vor `fsk > max_fsk` greift) angepasst.
  - Neue dedizierte Testdateien:
    - `tests/test_roadmap_132_prebooked_semantics.py` (Backend)
    - `tests/frontend/roadmap_132_prebooked_selection_ui.test.js` (Frontend)
- **Begründung:** Volle Konsistenz zwischen Spezifikation, Backend, Frontend, Doku und allen Legacy-/Neu-Tests.

## Umsetzungs-Etappe (1 Gate-A2-Lauf `E1`, `--worker-model standard`)

### Erlaubte Produktions- & Doku-Dateien
- `gui/core/tags_batch.py`
- `gui/static/js/tags_batch_ui.js`
- `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js`, `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js`, `gui/static/js/tags_manage_ui.js`, `gui/static/js/tags_modal_ui.js`
- `API.md`, `ROADMAP.md`
- Tests: `tests/test_roadmap_*.py`, `tests/frontend/*.test.js`

## Akzeptanzkriterien (als ausführbare Tests)

### Backend (`tests/test_roadmap_132_prebooked_semantics.py`)
1. **AK-B1 (Untaggter vs. bereits getaggter Titel über Profil-FSK):** Es prüft, dass ein untaggter FSK-12-Titel für Profil `Mattheo` (`max_fsk=6`) `prebooked == False`, `above_profile_fsk == True` und den Konjunktiv-Hinweis `Über FSK-Grenze (Mattheo): FSK 12 > FSK 6 — wäre erst ab FSK 12 sichtbar.` liefert, während derselbe Titel **mit** vorhandenem Tag `Mattheo` in Emby `prebooked == True`, `above_profile_fsk == False` und `Vorgemerkt (Mattheo): FSK 12 > FSK 6 — erst ab FSK 12 sichtbar.` liefert.
2. **AK-B2 (`presence_filter` & `only_prebooked`):** Es prüft, dass im Modus `presence_filter="missing"` für ein einzelnes Profil-Tag `prebooked_total == 0` und `prebooked == 0` gilt (auch bei 100 % FSK-12/16/18-Titeln), während im Modus `presence_filter="present"` und `"all"` `prebooked_total` und `only_prebooked=True` exakt die tatsächlich bereits getaggten Titel über der FSK-Grenze liefern (inkl. `tags_to_remove` zum direkten Entfernen).
3. **AK-B3 (Multi-Tag, `missing_fsk`, `other_rating` & Offline-Emby):** Es prüft, dass (a) bei 2 Profilen (1 Profil-Tag vorhanden, 1 fehlt, FSK 16 > beide Grenzen) beide Flags (`prebooked=True`, `above_profile_fsk=True`) und beide getrennten Hinweise erscheinen, (b) bei fehlender/fremder FSK beide Flags `False` sind, (c) bei Offline-Emby/`not_in_emby` `prebooked=False` bleibt (bei lokaler NFO mit `fsk > max_fsk` darf `above_profile_fsk=True` samt Konjunktiv-Hinweis erscheinen) und `error`-Items unter `only_prebooked=True` weiter sichtbar bleiben, und (d) `apply_tags_batch()` bewusst gewählte `above_profile_fsk`-Titel weiterhin sauber taggt (sowie `profile_gap` untaggte Titel über `max_fsk` unverändert über `gap_excluded_above_fsk` ausschließt).

### Frontend (`tests/frontend/roadmap_132_prebooked_selection_ui.test.js`)
4. **AK-F1 (Kein automatisches Vor-Anhaken über Profil-FSK, aber Anzeige des Hinweises):** Es prüft, dass beim Laden einer `presence="missing"`-Vorschau mit gemischten Titeln (FSK 0/6 + FSK 12/16 `above_profile_fsk: true`) automatisch **nur** die FSK-passenden Titel angehakt sind (`selIds`), die `above_profile_fsk`-Titel abgewählt bleiben und ihren `Über FSK-Grenze`-Hinweis rendern, und dass auch bei Filterwechsel (`syncAutoSelection`) keine `above_profile_fsk`-Titel automatisch angehakt werden.
5. **AK-F2 („Alle sichtbaren wählen“ & „Nur sichtbare auswählen“ nehmen `above_profile_fsk` mit):** Es prüft, dass ein Klick auf `#btn-tags-batch-select-visible` (*„Alle sichtbaren wählen“*) sowie `#btn-tags-batch-select-only-visible` (*„Nur sichtbare auswählen“*) und ein Einzel-Checkbox-Klick die sichtbaren `above_profile_fsk: true`-Titel vollständig in `selIds` aufnehmen und beim Anwenden als `emby_ids` mitsenden.
6. **AK-F3 (Übersprungen-Merker sauber, `Vorgemerkt`-Controls bei `missing` ausgeblendet, `?v=170`-Sync & Budget):** Es prüft, dass (a) unberührte `above_profile_fsk`-Titel den Übersprungen-Merker (`#tags-batch-remember-skipped-wrap`) nicht aufblähen (Abwahl von 1 FSK-6-Titel zeigt exakt `1 abgewählten Titel`, nicht die unberührten FSK-12/18-Titel!), (b) bei `prebooked_total === 0` `#tags-batch-count-prebooked` und `#btn-tags-batch-prebooked-filter` versteckt bleiben, (c) keine `?v=169`-Reste in `gui/static/` verbleiben und das 7-Dateien-Budget (`<= 7105`) eingehalten ist.
