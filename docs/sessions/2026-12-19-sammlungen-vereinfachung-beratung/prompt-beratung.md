# Kreativteam-Beratungsauftrag (`Modus: beratung`) — Ganzheitliche Vereinfachung der Sammlungs-Logik (Handhabung & Codebasis, gebündelt mit `ROADMAP #117` & `#118`)

## 1. Modus, Rollen & strikte Leitplanken

- **Modus:** `Modus: beratung` (offene, ergebnisoffene Vorab-Beratung für Sync-Paradigma, Alltags-Handhabung/UX, Architektur-Vereinfachung und Domänen-/Sicherheitsrisiken vor dem technischen Bauplan).
- **Zu konsultierende Subagenten (exakt diese 4 — NIEMALS `rechercheur` und NIEMALS `repo-operator` aufrufen!):**
  1. `produktberater` (Nutzer-Mentalmodell ohne Technik-Jargon, Alltags-Tauglichkeit zwischen Medienwerkzeug und Wohnzimmer-TV/Emby, scharfe Trennung *Table Stakes vs. Bloat*)
  2. `scout` (Divergente Stimme für radikale Vereinfachung & Alternativen: Darf und soll den unten skizzierten Ansatz B frei hinterfragen und anhand der recherchierten Sync-Muster gerne ein noch einfacheres, robusteres oder unkonventionelles Modell vorschlagen!)
  3. `grafiker` (Radikale Entschlackung der Sammlungs-Oberfläche — Zusammenspiel/Zusammenlegung von `#collections-manage-dialog` und `#collections-import-dialog`, ruhige Sync-/Konflikt-Darstellung über alle 5 bestehenden Themes inkl. WCAG-AA-Kontrast-Invarianten)
  4. `advocatus` (Risiko- & Kantenfall-Prüfer für das „3-Wahrheiten-Problem“ zwischen JSON-Profil, NAS-`.nfo` inkl. `tvshow.nfo` und Emby-DB, Hinzufügen-vs.-Löschen-Mehrdeutigkeit, `LockData`-/Auto-Scraper-Schutz `ROADMAP #117`, Nebenläufigkeit mit Worker-Transfers, Offline-/Schlaf-Verhalten des NAS/Emby sowie Regressionsschutz beim Code-Rückbau)
- **Strikte Pfad- & Arbeitsgrenzen:**
  - Lies und schreibe **ausschließlich** unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify` (überall exakte absolute Pfade innerhalb dieses Worktrees nutzen; niemals Pfade außerhalb dieses Ordners und niemals `.env*` lesen oder referenzieren!).
  - Schreibe **keine** technische `briefing.md`, rate **keine** `Erlaubte Dateien`-Listen, ändere **keinen** Produktiv- oder Testcode und triff **keine** Entscheidungen stellvertretend für Alex.

---

## 2. Auftrag von Alex, verifizierte Code-Fakten & Markt-/Sync-Dossier

### Auftraggeber-Perspektive & ausdrücklicher Freiheitsgrad fürs Team
Alex steuert das Medienwerkzeug als Auftraggeber ohne vorausgesetztes Programmierwissen und nutzt es im Alltag als Docker-Container auf seinem NAS zusammen mit seinem Emby-Server (`4.9.5.0`, aktuell `38` kuratierte Sammlungen mit Filmen, Dokus und Serien).

Nach mehreren Ausbaustufen (`#112` lokale Profile + NFO-`<set>`, `#113` Emby-Connector + Pending-Queue + Import + Artwork, `#114`/`#119` Schlagwort-Vorschläge, `#116` Richtungs-Labels) möchte Alex **keine weiteren Einzel-Pflaster auf `#117` und `#118` kleben**, sondern die Sammlungs-Logik **sowohl in der täglichen Handhabung als auch in der Codebasis spürbar vereinfachen**.
Alex tendiert vorläufig zu einem **Ansatz B** (beidseitiger Ein-Knopf-/Hintergrund-Abgleich mit Rückfrage nur bei echten Widersprüchen + Zusammenführung der vier Sync-Pfade + Auslagerung des Sammlungs-UI-Codes aus `nfo_editor.js`), hält diese Wahl aber **bewusst offen**: Das Kreativteam soll anhand des Markt- & Sync-Dossiers frei prüfen, ob Ansatz B (z. B. mit kleinem Baseline-Snapshot wie `vdirsyncer`/`Unison`/`rclone bisync`), eine asymmetrische/schlankere Variante oder ein ganz anderer Zuschnitt im Alltag und im Code überlegen ist.

### Vorab recherchiertes Markt-, Sync- & UX-Dossier (bitte zuerst lesen!)
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/marktrecherche.md`

### Verifizierte Ist-Befunde in der echten Codebasis (~6.500 Zeilen Sammlungs-Logik)

1. **Das „3-Wahrheiten-Problem“ & vier getrennte Emby-Sync-Pfade in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/core/emby_connector.py` (`1.590` Zeilen):**
   - **Wahrheit 1:** Lokale Sammlungs-Profile `data/collections/<uuid>.json` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/core/collections.py`, `1.022` Zeilen; speichert `id`, `name`, `description`, `tmdb_collection_id`, `match_tags`, `match_terms`, `media_types`, `items[]` als Reverse-Index auf `nfo_path`, `cover_artwork_id`, `backdrop_artwork_id`, `emby_id`, `sync_state`, `connector_hint`).
   - **Wahrheit 2:** `<set><name>…</name></set>` in den Film- und Serien-`tvshow.nfo`-Dateien auf dem NAS (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/core/nfo_mutation.py`). Wichtig: Emby selbst schreibt bei Änderungen am TV `<set>` zwar in Film-`.nfo`s, aber **niemals** in Serien-`tvshow.nfo`s, und ignoriert `<overview>` in `<set>`.
   - **Wahrheit 3:** Emby-BoxSet-Datenbank (`POST /emby/Collections`, `/emby/Items/{id}`, `/emby/Collections/{id}/Items`, `/emby/Items/{id}/Images/...`).
   - **Vier getrennte Schreibpfade mit inkonsistentem Ergebnis:**
     - `sync_collection()` (`emby_connector.py` Z. 650–766): Schickt Metadaten (`_update_boxset_metadata`), `assign_items` und lokales Artwork, zieht aber entfernte Mitglieder bisher nicht per Differenz ab und setzt noch kein `LockData` (`#117`).
     - `_process_pending_entry()` (`emby_connector.py` Z. 768–893) & `sync_media_item_with_emby_safe()` (`emby_connector.py` Z. 1253–1368): Legen beim ersten Film-Transfer via `_run_with_404_rebind` ein neues BoxSet in Emby an und stempeln das Profil am Ende auf `sync_state = "synced"` (Z. 872 / Z. 1333), **ohne** `description` (`_update_boxset_metadata`), `LockData` oder lokales Cover/Backdrop mitzuschicken! Weil `sync_state` danach grün (`"synced"`) ist und `emby_id` gesetzt wurde, überspringt `sync_all()` (Z. 932) das halbleere BoxSet dauerhaft.
     - `sync_profile_update_best_effort()` (Z. 1371–1390) & `push_collection_artwork_best_effort()` (Z. 1393–1475): Weitere separate Sync-/Pending-Sonderpfade; daneben verwaltet `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/core/emby_pending.py` (`518` Zeilen) `5` feingranulare Einzel-Operationstypen (`sync_metadata`, `assign_item`, `remove_item`, `push_artwork`, `delete_artwork`, plus `delete_collection`) mit Revisions-Tracking.

2. **Einbahnstraße bei bestehenden Sammlungen, Serien-Lücke & Schein-Konflikte (`ROADMAP #118`):**
   - `preview_import()` (`emby_connector.py` Z. 1050–1100) markiert jedes BoxSet mit bekannter `emby_id` blind als `status == "linked"`, ohne zu prüfen, ob in Emby am TV neue Mitglieder (z. B. Serien!) hinzugekommen/entfernt wurden oder das BoxSet in Emby umbenannt wurde (`emby_id`-Namensdrift → erzeugt beim nächsten Film ein zweites Mini-BoxSet!).
   - `apply_import()` (`emby_connector.py` Z. 1110–1169) ruft `preview_import()` ein zweites Mal komplett auf (`W3`) und trägt `matched_items` zwar ins JSON-Profil ein, schreibt `<set>` aber **nicht** in die lokalen `.nfo`-Dateien zurück.
   - Direkt nach einem NAS-Transfer ist ein neuer Film in Emby oft noch im Scan (`emby_pending`: *„Titel in Emby noch nicht indexiert“*, `emby_id: None`), während Emby Sekunden später aus `<set>` schon ein gleichnamiges BoxSet erzeugt — ohne automatischen Hintergrund-Nachlauf & Vorab-Drain vor dem Abgleich entstehen rote Schein-Namenskonflikte.

3. **Emby-Auto-Scraper verfälscht freie Themen-Sammlungen (`ROADMAP #117`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/ROADMAP.md` Z. 2873–2896):**
   - `_update_boxset_metadata()` (`emby_connector.py` Z. 562–576) setzt bei freien Themen-Sammlungen (`tmdb_collection_id` leer) weder `LockData = True` / `LockedFields = ["Name", "Overview"]` noch entfernt es fälschlich auto-gescrapte `ProviderIds["Tmdb"]` (live erlebt bei *„Halloween“*, *„Parodie“*, *„Apokalypse“*), und `push_artwork()` (Z. 588–598) räumt alte `Backdrop/0`-Slots nicht deterministisch vorab ab.

4. **Oberflächen- & Dateiumfang (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/static/js/nfo_editor.js`, `3.906` Zeilen):**
   - Zeilen `1141–3906` (`2.765` Zeilen!) in `nfo_editor.js` sind reiner Sammlungs-Code (Cache, Fuzzy-Filter, Regel-Editor, `#collections-new-dialog`, `#collections-manage-dialog`, `#collections-import-dialog`, `#collections-keywords-dialog`, `renderCollectionsPicker`).
   - Im Verwaltungs-Dialog `#collections-manage-dialog` muss der Nutzer heute zwischen *„An Emby senden“* (`#btn-collections-emby-sync`) und *„Emby-Sammlungen abrufen…“* (`#btn-collections-emby-import` → öffnet ein zweites großes Modal `#collections-import-dialog` mit allen 38 Sammlungen, obwohl 38/38 bereits verknüpft sind) wählen.
   - Weitere Module: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/core/collection_matcher.py` (`369` Zeilen), `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/core/collection_artwork.py` (`250` Zeilen), `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/gui/api/system_api.py` (Zeilen `1272–1640`, `/api/collections*`-Routen).
   - Bestehende Frontend-Tests & Kontrast-Vertrag: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/tests/frontend/roadmap_112_collections.test.js` & `roadmap_113_emby_collections.test.js` importieren aktuell Sammlungs-Exporte aus `nfo_editor.js` (Re-Exports bei Modul-Auslagerung wahren 100 % Abwärtskompatibilität!).

---

## 3. Konkrete Beratungsfragen an die 4 Rollen

Bitte ermutigt alle 4 Rollen ausdrücklich, kritisch zu widersprechen, Alternativen gegeneinanderzustellen und offene Fragen / Code-Prüfaufträge ungeschönt auszusprechen:

1. **Welches Sync- & Wahrheits-Modell ist das einfachste, das im echten Wohnzimmer- + NAS-Alltag trägt? (`produktberater` + `scout` + `advocatus`)**
   - Vergleicht ergebnisoffen:
     - **Modell B1 (Stateful 2-Wege-Reconciliation mit kleinem `last_synced`-Baseline-Snapshot direkt im Profil-JSON, Vorbild `vdirsyncer`/`Unison`/`rclone bisync`):** Ein einziger Abgleich-Motor erkennt über die Baseline sicher, ob ein Mitglied / Name / Beschreibung in Emby neu kam, entfernt oder geändert wurde — einseitige Änderungen (inkl. Serien am TV → `tvshow.nfo`!) laufen vollautomatisch in beide Richtungen; echte beidseitige Widersprüche erzeugen einen klaren 1-Klick-Konflikt.
     - **Modell B2 (Asymmetrisch / „Additiv aus Emby, Löschen nur im Medienwerkzeug“, Vorbild Kometa `append` + NFO-Backfill):** Spart Baseline-Tracking für Emby-seitige Löschungen, hat aber den Effekt, dass am TV in Emby entfernte Sammlungs-Mitglieder beim nächsten Sync wieder auftauchen würden.
     - **Modell B3 / Freier Gegenvorschlag (`scout`):** Gibt es einen noch radikaleren, schlankeren Schnitt (z. B. bei `emby_pending.json` — Reduktion der 5 Einzel-Operationen auf ein simples profilweises `needs_sync` + separate Lösch-Tombstones `pending_deletes`, oder Vereinfachung von `items[]`)?
   - Wie behandeln wir Bestands-Profile beim ersten Lauf nach dem Update, die `sync_state == "synced"` + `emby_id` haben, aber noch **keinen** Baseline-Snapshot besitzen (sichere Initial-Baseline ohne ungewollte Löschungen)?

2. **Wie radikal lässt sich die Alltags-Oberfläche vereinfachen? (`produktberater` + `grafiker`)**
   - Können wir die zwei Richtungs-Knöpfe in `#collections-manage-dialog` durch **einen einzigen, verständlichen Status- & Abgleich-Bereich** ersetzen (automatischer gedrosselter Hintergrund-Abgleich beim Öffnen/nach Transfers + 1 Knopf *„Jetzt abgleichen“*)?
   - Braucht es `#collections-import-dialog` überhaupt noch als dauerhaften 38-Zeilen-Tabellen-Dialog, oder wird Konflikt-Auflösung viel ruhiger (z. B. Inline-Konfliktkarte direkt an der betroffenen Sammlung in `#collections-manage-dialog` oder ein schlanker Konflikt-Filter/Dialog, der **nur** auftaucht, wenn wirklich ein Widerspruch vorliegt)? Welche bestehenden DOM-IDs/Flows sollten für Abwärtskompatibilität oder Erst-Einrichtung erhalten/vereinfacht werden?

3. **Wie schrumpfen wir Komplexität & Fehlerquellen in der Codebasis nachhaltig (inkl. `#117` & `#118`)? (`advocatus` + `scout`)**
   - **Ein einziger Profil-Sync-Kern statt 4 Pfaden:** Wenn jede Änderung (Transfer-Hook, Profil-Edit, Artwork-Upload, Hintergrund-Nachlauf, manueller Klick) denselben idempotenten Profil-Abgleich nutzt, welche Race-Conditions (z. B. Worker verschiebt gerade Film `A`, während Hintergrund-Sync läuft; `emby_pending` bei noch nicht von Emby indexiertem frischem Transfer; Lösch-Tombstones gegen Wieder-Import aus `#118`) muss `advocatus` hart absichern?
   - **`ROADMAP #117` (`LockData` & Bild-Slots):** Wie fügt sich der `LockData`-/TMDb-ID-Schutz für freie Themen-Sammlungen vs. echte TMDb-Reihen nahtlos und ohne Sonderpfade in diesen einen Abgleich-Kern ein?
   - **Code-Aufteilung ohne Regressions-Risiko:** Welcher Modul-Schnitt (z. B. `collections_ui.js` mit Re-Exports in `nfo_editor.js`, Entschlackung von `emby_pending.py` + `emby_connector.py`) bringt den größten Wartbarkeits-Gewinn bei minimalem Risiko — und welcher Etappen-Zuschnitt (wie viele Etappen, was gehört zusammen) hält die Reviews für Alex überschaubar?

---

## 4. Erwartete Artefakte & Ausgabeformat

1. **Ungekürzte Rohoutputs aller 4 Subagenten speichern unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/scout.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/advocatus.md`
2. **Synthese speichern unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/synthese.md`
   - Pflichtbestandteile von `synthese.md`:
     - Kernaussagen je Rolle (`produktberater`, `scout`, `grafiker`, `advocatus`) mit klarer Rollen-Zuordnung
     - Ergebnisoffener Vergleich der Sync- & UI-Modelle (inkl. kreativer Gegenvorschläge) + empfohlene Ziel-Architektur & Alltags-UX
     - Transparente Dissens-Dokumentation (Abweichungen, verworfene Varianten und Risiken niemals glattbügeln!)
     - `## Offene Fragen & Prüfhinweise für den Bauplan` strikt getrennt in:
       - `(a)` echte Richtungs- & Produktentscheidungen für Alex (bitte klar benennen, falls es zwischen zwei alltagsrelevanten Varianten eine echte Geschmacks-/Scope-Entscheidung für Alex gibt!)
       - `(b)` konkrete Code-Verifikationsaufträge für den Host-Agenten am echten Repository
     - Lizenz- & Referenzhinweis (`0` neue Abhängigkeiten; genutzte Architektur-Inspirationen benennen)
     - Executive Recommendation (1. Empfehlung, 2. Kurzbegründung, 3. Trade-off/Risiko, 4. Alex-Entscheidung)
3. *(Nur bei fundamentalem Blindflug — hier nicht zu erwarten, da Code-Fakten & Dossier vollständig vorliegen: ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-simplify/docs/sessions/2026-12-19-sammlungen-vereinfachung-beratung/informationsbedarf.md` mit `## A.` / `## B.` schreiben und stoppen.)*
