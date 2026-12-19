# Scout-Rückkanal — Ganzheitliche Vereinfachung der Sammlungs-Logik

> Ungekürzter Rohoutput des Subagenten `scout` · Kreativteam-Modus `beratung` · Session 2026-12-19 · Archiviert durch den Host-Agenten.

## 1. Kernthese

**Die Pending-Queue ist ein Irrweg — das ganze System will kein „Queue & Dispatch", sondern ein „Read-Both-Sides → Diff-gegen-Baseline → Idempotent-Anwenden" (Terraform-/vdirsyncer-Paradigma).**

Ansatz B1 des Dossiers (Baseline-Snapshot) geht in die richtige Richtung, bleibt aber zu nah an der bestehenden Architektur: Es will die Pending-Queue „nur" um eine Baseline ergänzen. Mein Gegenvorschlag **B3** geht weiter: **Pending-Queue komplett streichen**, den Profil-Abgleich als einzigen, idempotenten Reconciler neu schreiben und alle 6+ Pfade darauf einzahlen. Die gesamte `emby_pending.py` wird für Sammlungen obsolet — nicht weil wir sie „refaktorisieren", sondern weil das Paradigma wechselt von *imperativ* (Operation enqueue → dispatch → hope) zu *deklarativ* (Zustand lesen → mit Baseline diffen → eindeutige Änderungen anwenden → Baseline atomar fortschreiben).

**Warum das kein „radikal um des Radikal-Seins willen"-Vorschlag ist:** Die 6 Operationstypen in `emby_pending.py` bilden exakt die Symptome einer Architektur ab, die versucht, Zwei-Wege-Sync über eine Ein-Weg-Queue zu modellieren. Jeder der 4–6 Schreibpfade (`sync_collection`, `_process_pending_entry`, `sync_media_item_with_emby_safe`, plus die vier `*_best_effort`) ist ein individueller Versuch, dieses strukturelle Defizit zu umgehen. Ein einziger Reconciler ersetzt sie alle — und ist dabei *einfacher zu testen, idempotent und absturzsicher*, weil es keinen „halb abgearbeiteten Queue-Zustand" mehr gibt.

---

## 2. Sync-Modell-Vergleich + B3-Gegenvorschlag

### Modell-Vergleich

| Aspekt | B1 (Baseline + Queue) | B2 (Additiv asymmetrisch) | **B3 (Reconciler-only, kein Queue)** |
|---|---|---|---|
| Persistente Queue | Ja (emby_pending bleibt, +Baseline) | Ja (append-only) | **Nein — weg** |
| Richtungserkennung | Baseline-Diff | Nur „hin" (Profil → Emby) | **Baseline-Diff beidseitig** |
| Konfliktmodell | Beide Seiten geändert → Konflikt | Existiert nicht (weil keine Rückrichtung) | **Beide Seiten geändert → Konflikt, explizit auflösen** |
| Idempotenz | Nur innerhalb eines Queue-Eintrags | Ja (append ist idempotent) | **Vollständig: 100× an = 100× gleiches Ergebnis** |
| Absturzverhalten | Halb-abgearbeitete Queue → Retry mit Doppel-Risiko | Verluste bei TV-Änderungen | **Baseline atomar *nach* Erfolg → kein Partial-State** |
| Code-Oberfläche | ~bestehende 6.500 Z. + Baseline-Schicht | ~bestehende 6.500 Z. − Import-Dialog | **~2.500–3.000 Z. netto (geschätzt)** |
| Emby-Pending-Modul | Bleibt (andere Typen?) | Bleibt | **Kann für Sammlungen komplett entfallen** |

### B3 im Detail — „Deklarativer Profil-Reconciler"

**Prinzip:** Ein Profil hat einen *gewünschten Zustand* (NFOs auf Disk + Profil-Metadaten) und einen *beobachteten Zustand* (Emby-BoxSet-API). Dazwischen liegt eine **Baseline** = Snapshot des letzten erfolgreichen Abgleichs. Der Reconciler liest beide Seiten, vergleicht jede mit der Baseline, und leitet daraus *eindeutige* Änderungen ab:

```
reconcile(profile):
    # 1. Beide Seiten lesen (rein, keine Seiteneffekte)
    local_state  = read_nfo_set_state(profile)      # {members: {nfo_path, ...}, name, description_hash}
    emby_state   = read_emby_boxset_state(profile)   # {member_emby_ids: {...}, name, description, artwork_hash}
    baseline     = profile.last_synced_snapshot       # {local_paths, emby_ids, name, description_hash, artwork_hash}

    # 2. Diff gegen Baseline (nicht local gegen emby!)
    local_added   = local_state.members  - baseline.local_paths
    local_removed = baseline.local_paths - local_state.members
    emby_added    = emby_state.members   - baseline.emby_ids
    emby_removed  = baseline.emby_ids    - emby_state.members

    # 3. Konflikt = beide Seiten haben dasselbe Element unterschiedlich verändert
    #    (ID-Mapping local↔emby vorausgesetzt — siehe Offene Fragen)
    conflicts = identify_conflicts(local_added, local_removed, emby_added, emby_removed)

    # 4. Eindeutige Änderungen anwenden (Reihenfolge egal, alles idempotent)
    for item in emby_added - conflicts:    write_set_tag_to_nfo(item)     # TV→NAS
    for item in local_added - conflicts:   add_to_emby_boxset(item)       # NAS→TV
    for item in emby_removed - conflicts:  remove_set_tag_from_nfo(item)  # TV-lösch→NAS
    for item in local_removed - conflicts: remove_from_emby_boxset(item)  # NAS-lösch→TV

    # 5. Metadaten (Name, Beschreibung, Artwork) — gleiches Prinzip, skalare Werte
    reconcile_scalar("name", local_state.name, emby_state.name, baseline.name, profile)
    reconcile_scalar("description", ...)   # via API, da Emby <overview> in <set> ignoriert
    reconcile_artwork(...)                  # via API

    # 6. Baseline atomar fortschreiben — erst NACH erfolgreichem Apply
    profile.last_synced_snapshot = current_state(local_state, emby_state)
    save_profile_atomic(profile)

    # 7. LockData IMMER setzen (nicht verhandelbar)
    ensure_lockdata(profile.emby_id)  # LockData=True + LockedFields=["Name","Overview"]
```

**Was dieser Ansatz eliminiert:**
- `emby_pending.py` für Sammlungen (6 Operationstypen → 0)
- `sync_collection` (650–766) → weg
- `_process_pending_entry` (768–893) → weg
- `sync_media_item_with_emby_safe` (1253–1368) → weg
- `preview_import` + `apply_import` (1050–1169) → weg (werden zu einem „Konflikt-Report" im Reconciler)
- Alle vier `*_best_effort`-Funktionen (1371–1590) → weg (sind Teil des Reconcilers)
- `sync_state`-Machine (`synced`/`pending`/etc.) → weg (Baseline existiert oder nicht)

**Was bleibt:**
- `collections.py` (Profil-CRUD, Matcher) — weitgehend unverändert
- `nfo_mutation.py` (NFO-Patch mit Optimistic Concurrency) — unverändert, wird vom Reconciler aufgerufen
- `collection_matcher.py` — unverändert
- `collection_artwork.py` — schlanker (nur noch „push", kein „best effort" mehr)
- `emby_connector.py` — schrumpft auf ~400 Z.: read/write-Primitive für Emby-API + `ensure_lockdata` + der Reconciler als einziger Orchestrator

### Verworfene Varianten (Dissenspflicht)

**Verworfen: „Emby als einzige Wahrheit" (reine Projektion).**
Gedanke: NFOs nur als Export-Format, Emby-BoxSet ist Master. — *Verworfen*, weil: (a) Alex' NAS-Dateien sollen auch bei Server-Umzug/Neuaufsetzen korrekt sein (Dossier §1.2: „saubere, dauerhafte .nfo-Bestände"), (b) Serien-`tvshow.nfo` wird von Emby nicht beschrieben (Faktenpaket), also *muss* zumindest für Serien der NFO-Pfad beschreibbar bleiben, (c) reine Ein-Weg-Architektur würde Alex' Workflows (NFO-Editierung am Dateimanager) brechen.

**Verworfen: „Event-getriebener Sync statt Polling" als Kernmodell.**
Emby bietet Webhooks („Library changes"). Verlockend, aber: (a) Webhooks sind fire-and-forget — bei Ausfall des Medienwerkzeugs während des Webhooks ist die Info weg, (b) das löst das 3-Wahrheiten-Problem nicht, sondern verschiebt es nur, (c) Adds complexity without removing it. — *Als Ergänzung zum Reconciler sinnvoll* (Vision, siehe §6), aber nicht als Ersatz.

**Verworfen: „Reine Namens-/ID-Heilung ohne Queue" (kein Baseline, nur „fix up on read").**
Idee: Bei jedem Profil-Aufruf einfach Emby-Status lesen und „reparieren". — *Verworfen*, weil ohne Baseline die Hinzugefügt-vs.-Gelöscht-Ambiguität nicht auflösbar ist (Dossier §2). Führt zu Datenverlust oder stummem Übergehen von Änderungen.

---

## 3. Initial-Baseline für Bestands-Profile

Das Problem: 38 Profile mit `sync_state="synced"` und `emby_id` gesetzt, aber **kein Baseline-Snapshot**. Ein naiver „ab jetzt wird verglichen"-Anschnitt würde bei erstem Lauf massenhaft Phantom-Änderungen sehen (alles was in Emby ist, aber nicht in der — nicht vorhandenen — Baseline, sähe aus wie „in Emby hinzugefügt").

### B3-Vorschlag: „Adopt-First — Union-Baseline mit Diskrepanz-Report"

**Phase 0 (einmalig pro Profil, beim ersten Reconciler-Aufruf nach Migration):**

```
initial_baseline(profile):
    local_members  = read_nfo_set_state(profile).members
    emby_members   = read_emby_boxset_state(profile).member_emby_ids

    # Baseline = Vereinigungsmenge beider Seiten. Keine Löschung. Keine Änderung.
    baseline = {
        local_paths: local_members,
        emby_ids: emby_members,
        name: ..., description_hash: ..., artwork_hash: ...
    }

    # Diskrepanzen reporten (nicht löschen!)
    only_in_emby = emby_members - map_to_emby_ids(local_members)
    only_in_local = local_members - map_to_local_paths(emby_members)

    if only_in_emby or only_in_local:
        profile.pending_discrepancies = build_discrepancy_report(only_in_emby, only_in_local)
        # UI zeigt: „38 Sammlungen synchron — 2 mit historischer Abweichung. Einblenden?"

    profile.last_synced_snapshot = baseline
    save_profile_atomic(profile)
```

**Warum Union und nicht Schnittmenge?**
- Schnittmenge würde Elemente, die nur auf einer Seite existieren, beim nächsten Lauf als „auf der anderen Seite gelöscht" interpretieren → **Datenverlust**.
- Union bedeutet: „Wir akzeptieren den Ist-Zustand beider Seiten als Baseline." Beim nächsten Lauf wird dann *normal* gegen diese Baseline gedifft.

**Was der Nutzer davon sieht:**
- Im Normalfall: **nichts.** 36 von 38 Sammlungen sind vermutlich ohnehin konsistent. Der Adopt-First läuft still im Hintergrund.
- Bei den 2 Diskrepanzen: Ein einmaliger, nicht-blockierender Hinweis im Sync-Status: *„2 historische Abweichungen gefunden — [Einblenden]"*. Kein Modal, kein Import-Dialog. Klick → zwei Zeilen mit *„Film X ist in Emby, aber nicht in lokaler NFO"* + *„Film Y ist in lokaler NFO, aber nicht in Emby"* + je ein Button *„Übernehmen" / "Ignorieren"*. Nach Entscheidung → in Baseline aufgenommen, nie wieder gesehen.

**Sicherheit:** Der Adopt-First führt **niemals** Löschungen durch. Selbst wenn Emby gerade offline ist, wird nur die lokale Seite als Baseline genommen — beim nächsten Lauf mit Emby wird dann normal abgeglichen.

---

## 4. Reconciler-Kern & Pfad-Zusammenlegung

### Wo die alten Pfade hingehören

| Alter Pfad | Neues Zuhause im Reconciler | Bemerkung |
|---|---|---|
| `sync_collection` (650–766) | `reconcile()` — Emby-Mitgliedschaft-Diff | War „push ohne Abzug" → jetzt bidirektional mit Baseline |
| `_process_pending_entry` (768–893) | **entfällt komplett** | Queue existiert nicht mehr; jeder Entry-Typ wird direkt im Reconciler behandelt |
| `sync_media_item_with_emby_safe` (1253–1368) | `reconcile()` — Einzelitem-Reconcile als Spezialfall | Wenn ein einzelner Film-Transfer ein Collection-Membership ändert → Reconciler des betroffenen Profils aufrufen |
| `preview_import` (1050–1100) | `reconcile()` — Konflikt-Report-Modus | `reconcile(profile, dry_run=True)` → liefert Konflikt-Liste ohne Seiteneffekte |
| `apply_import` (1110–1169) | `reconcile()` — Normalmodus | Kein separater Apply-Schritt nötig |
| `sync_profile_update_best_effort` (1371) | `reconcile()` — Metadaten-Zweig | Name/Description/Artwork sind skalare Reconciler-Operationen |
| `push_collection_artwork_best_effort` (1393) | `reconcile()` — Artwork-Zweig | Inkl. Backdrop/0-Aufräumen (Faktenpaket: aktueller Pfad räumt nicht ab) |
| `delete_collection_artwork_best_effort` (1478) | `reconcile()` — Artwork-Lösch-Zweig | Wenn Profil kein Artwork mehr hat, aber Emby welches zeigt → entfernen |
| `delete_collection_in_emby_best_effort` (1547) | `reconcile()` — BoxSet-Lösch-Zweig | Wenn Profil gelöscht wird → Reconciler mit `delete=True` |

### Der Reconciler als einzige Schreib-Schicht

```
emby_connector.py (neu, ~400 Z.):
├── read_emby_boxset_state(emby_id) → BoxsetState
├── write_emby_boxset_members(emby_id, add_ids, remove_ids) → bool
├── write_emby_boxset_metadata(emby_id, name, description, lockdata) → bool
├── write_emby_boxset_artwork(emby_id, artwork) → bool
├── clear_emby_boxset_artwork(emby_id) → bool
├── delete_emby_boxset(emby_id) → bool
├── ensure_lockdata(emby_id) → bool          # IMMER nach Schreibzugriff
├── reconcile(profile, *, dry_run=False, delete=False) → ReconcileResult
│   ├── _read_local_state(profile) → LocalState
│   ├── _diff(local, emby, baseline) → Changes + Conflicts
│   ├── _apply(changes) → [applied]
│   └── _update_baseline(profile, local, emby) → atomic save
└── reconcile_all(profiles) → [ReconcileResult]   # Batch, mit Cooldown
```

**Die vier `*_best_effort`-Funktionen** werden zu internen Helpern des Reconcilers — nicht mehr „best effort" (also: „wir versuchen es und hoffen, dass der nächste Lauf es repariert"), sondern **garantiert idempotent**: Wenn der API-Aufruf fehlschlägt, wird die Baseline *nicht* fortgeschrieben → nächster Lauf versucht es erneut. Kein „halber Sync-Zustand" mehr möglich.

### LockData als Invariante

**Jeder** Emby-BoxSet-Schreibzugriff des Reconcilers endet mit `ensure_lockdata(emby_id)`. Das ist keine Option, keine „best effort"-Nachlässigkeit, sondern eine **Invariante** — so wie ein Database-Commit eine Transaktion abschließt. Damit wird das Auto-Scraper-Problem (Faktenpaket: „falsche TMDb-IDs auf ungesperrte BoxSets") an der Wurzel eliminiert, nicht durch nachträgliches Reparieren.

*Bitte am echten Code prüfen, ob:*
- `ensure_lockdata` schon existiert oder neu geschrieben werden muss
- `_update_boxset_metadata` (562–576) bereits `LockedFields` setzt (Faktenpaket sagt: nein, aber prüfen)
- Es Stellen gibt, die BoxSets anlegen *ohne* den Reconciler aufzurufen (z. B. Direct-API-Calls in Routen)

---

## 5. Frontend-/Datenmodell-Schlankheitsideen

### Frontend: `collections_ui.js` — natürliche Grenzen

Die 2.765 Zeilen Sammlungs-Code in `nfo_editor.js` (Z. 1141–3906) zerfallen in **vier natürliche Module**:

| Modul | Geschätzte Größe | Inhalt | Verbleib |
|---|---|---|---|
| `collections_picker.js` | ~400 Z. | `renderCollectionsPicker`, NFO-Set-Auswahl im Editor | **Bleibt** (Kern-Feature, unverändert) |
| `collections_manager.js` | ~800 Z. | CRUD-Dialoge, Regel-Editor, Keyword-Dialog, Fuzzy-Filter, Cache | **Bleibt**, aber Import-Dialog schrumpft |
| `collections_sync.js` | ~300 Z. | Sync-Status-Chip, „Jetzt abgleichen"-Button, Konflikt-Inline-UI | **Neu**, ersetzt Import-Dialog + Sync-Button-Paar |
| `collections_legacy.js` | ~50 Z. | Re-Exports für Abwärtskompatibilität (Frontend-Tests) | **Temporär**, bis Tests migriert |

**Was komplett entfällt:**
- `#collections-import-dialog` (2274ff.) → schrumpft zur Inline-Konfliktliste in `collections_sync.js` (2–3 Zeilen pro Diskrepanz statt 200-Zeilen-Modal)
- `#btn-collections-emby-import` + `#btn-collections-emby-sync` (2047/2048) → **ein Button**: *„Mit Emby abgleichen"*
- Der Fuzzy-Filter-Cache (~200 Z.) → bitte prüfen, ob bei 38 Sammlungen überhaupt relevant; ggf. durch `Array.filter` ersetzen

**Re-Export-Strategie:** `nfo_editor.js` exportiert weiterhin die gleichen Symbole (via `export { ... } from './collections_ui/collections_manager.js'`), damit `roadmap_112_collections.test.js` und `roadmap_113_emby_collections.test.js` ohne Änderung weiterlaufen. Die Legacy-Re-Exports können später migriert werden, wenn die Tests auf die neuen Pfade umgestellt sind.

### Datenmodell: `items[]` — Reverse-Index vereinfachen

Aktuell: `items[]` enthält Objekte mit `nfo_path` + Reverse-Index-Feldern. Vorschlag:

**Beibehalten als `member_paths: ["/pfad/zur/film.nfo", ...]`** — eine einfache Pfadliste. Der Reverse-Index („welche Sammlung gehört zu dieser NFO?") wird bei Bedarf on-the-fly aus allen Profilen berechnet (38 Profile × ~50 Pfade = ~1.900 Einträge, trivial im Speicher). Damit:
- Kein doppelt geführter Index (Profil-JSON enthält Pfade, nicht Emby-IDs)
- Emby-IDs leben **nur** in der Baseline (flüchtig, vom Reconciler verwaltet)
- `connector_hint` und `sync_state` im Profil-JSON → **entfallen** (Baseline ersetzt beides)

### Profil-JSON: Schlankeres Schema

```
Vorher: { id, name, description, tmdb_collection_id, match_tags, match_terms,
          media_types, items[], cover_artwork_id, backdrop_artwork_id,
          emby_id, sync_state, connector_hint }

Nachher: { id, name, description, tmdb_collection_id, match_tags, match_terms,
           media_types, member_paths[], cover_artwork_id, backdrop_artwork_id,
           emby_id, last_synced_snapshot: { local_paths, emby_ids, name,
                                            description_hash, artwork_hash,
                                            snapshot_at } }
```

`sync_state` und `connector_hint` weg — die Baseline *ist* der Zustand. Keine Baseline = „noch nie abgeglichen" (Adopt-First steht an). Baseline vorhanden = „synchron" (solange der nächste Reconciler keine Konflikte findet).

*Bitte am echten Code prüfen, ob:* `sync_state` an anderen Stellen gelesen wird (z. B. UI-Statuschip, API-Responses) — diese müssen auf Baseline-Existenz + Konflikte-Check umgestellt werden.

---

## 6. Etappen-Zuschnitt (konzeptionell) + Vision-Chancen

### Etappen (nur Zuschnitt, keine Dateigrößen)

**Etappe 1 — „Reconciler-Kern + Baseline" (früher Alltagswert, reviewbar)**
- Reconciler-Funktion schreiben (read both sides → diff → apply → baseline update)
- `last_synced_snapshot` ins Profil-JSON aufnehmen
- Adopt-First für Bestandsprofile implementieren
- `sync_state`/`connector_hint` als deprecated markieren (nicht sofort löschen)
- Ein neuer API-Endpunkt `/api/collections/<id>/reconcile` (ersetzt vorerst nicht die alten, läuft parallel)
- **Test:** Profil anlegen → manuell in Emby Film hinzufügen → Reconciler aufrufen → Film erscheint in NFO. Und umgekehrt.

*Warum reviewbar:* Eine neue Funktion + ein neues JSON-Feld. Die alte Welt bleibt intakt. Alex kann den Reconciler im API-Test aufrufen, ohne die UI anzurühren.

**Etappe 2 — „UI-Vereinfachung: Ein Knopf + Konflikt-Inline"**
- Sync-Status-Chip auf Baseline-Existenz umstellen
- Zwei Sync-Buttons → ein Button „Mit Emby abgleichen"
- Import-Dialog → Inline-Konfliktliste (nur bei >0 Konflikten sichtbar)
- `collections_ui.js`-Aufteilung in 3 Module + Legacy-Re-Exports

**Etappe 3 — „Alte Pfade abbauen"**
- `sync_collection`, `_process_pending_entry`, `sync_media_item_with_emby_safe` → Aufrufer auf Reconciler umstellen, dann entfernen
- Vier `*_best_effort`-Funktionen → Aufrufer identifizieren, auf Reconciler umstellen, dann entfernen
- `preview_import` + `apply_import` → entfernen (durch `reconcile(dry_run=True)` ersetzt)
- `emby_pending.py` für Sammlungs-Operationstypen → aufräumen (bitte prüfen: nicht-sammlungsbezogene Einträge?)
- `sync_state`/`connector_hint` aus Profil-JSON entfernen (Migration: einmaliger Lese-Schritt)

**Etappe 4 — „Abrundung"**
- `ensure_lockdata` als Invariante verankern
- Backdrop/0-Aufräumen im Artwork-Reconciler (Faktenpaket: aktueller Pfad räumt nicht ab)
- `items[]` → `member_paths[]` umbenennen (API-break → Frontend-Tests anpassen)

### Vision-Chancen (jenseits des Auftrags, als Ideen gekennzeichnet)

**Vision A: „Emby-Webhook als Trigger statt Polling"**
Emby kann bei Bibliotheksänderungen Webhooks feuern. Statt „gedrosselter Hintergrund-Abgleich" (Dossier §3) reagiert das Medienwerkzeug *sofort* auf Emby-Änderungen. Der Reconciler bleibt gleich — er wird nur durch Events getriggert statt durch Timer. *Bonus:* Der Sync-Status-Chip wird echtzeitfähig. *Risiko:* Webhook-Zuverlässigkeit; Lösung: Webhook als *Trigger*, Reconciler als *Idempotente Garanti* — wenn Webhook ausfällt, fällt der Timer-Fallback ein.
*Bibliotheks-Alternative:* Flask hat eingebaute Routing-Endpunkte für Webhook-Empfang; kein externes Paket nötig. Für Task-Queues falls später nötig: **`subprocess` + `threading`** (Standardbibliothek) reicht für lokale Webhook-Verarbeitung; bei Bedarf **`huey`** (leichtgewichtig, BSD, Redis-optional) statt Celery.

**Vision B: „TMDb-Kollektions-Auto-Fill als optionaler Startpunkt"**
Wenn `tmdb_collection_id` gesetzt ist: TMDb-API aufrufen → Film-Liste der Kollektion holen → als *Vorschlag* für `member_paths` nutzen (nicht automatisch anwenden). Alex bestätigt oder entfernt. *Nutzen:* Bei Neu-Anlage einer Sammlung („Alle Harry-Potter-Filme") spart das manuelles Zusammenklicken. *Risiko:* TMDb-Listen sind nicht immer kuratiert (Director's Cut vs. Theatrical) — deshalb nur als Vorschlag.
*Bibliotheks-Alternative:* **`tmdbsimple`** (Python, MIT, ~200 KB) — bewährter TMDb-API-Wrapper. Alternativ: 50 Zeilen Eigenbau mit `requests` + `urllib` (TMDb-API ist simpel genug).

**Vision C: „Deklarative Sammlungs-Templates"**
JSON-Templates für wiederkehrende Muster („Kinder-Filme ab 0", „Weihnachtsfilme", „Horror ab 18") mit vordefinierten `match_tags`/`match_terms`. Nutzer wählt Template → Regeln werden vorbelegt → nur noch feinjustieren. *Jenseits von Scope*, aber natural extension des Regel-Editors.
*Bibliotheks-Alternative:* Keine externe nötig — reine JSON-Dateien + UI-Template-Auswahl.

---

## 7. Offene Fragen / Unsicherheiten / Prüfhinweise

### Am echten Code zu prüfen

1. **Emby-ID ↔ NFO-Pfad-Mapping:** Wie genau wird ein `emby_item_id` einem `nfo_path` zugeordnet? Das Faktenpaket sagt, `items[]` enthält `nfo_path`, aber wie wird die Brücke zur Emby-API geschlagen? *(Bitte `emby_connector.py` nach `emby_item_id`/`item_id`-Zuordnung durchsuchen — vermutlich in `sync_collection` oder einer Lookup-Funktion.)* Ohne dieses Mapping funktioniert der Baseline-Diff nicht.

2. **`emby_pending.py` — nicht-sammlungsbezogene Einträge?** Die 6 Operationstypen klingen alle sammlungsbezogen, aber: Gibt es Aufrufer außerhalb der Sammlungs-Logik? *(Bitte `grep` über `gui/` nach `emby_pending`-Imports außerhalb von `emby_connector.py` und `collections.py`.)* Wenn ja: Modul nicht komplett entfernen, nur Sammlungs-Operationstypen streichen.

3. **`sync_state`-Leser außerhalb des Connectors:** Wird `sync_state` in der UI, in API-Responses oder an anderer Stelle gelesen? *(Bitte `grep` nach `sync_state` in `gui/api/` und `gui/static/js/`.)* Wenn ja: Diese Stellen müssen auf Baseline-Existenz umgestellt werden, bevor `sync_state` entfernt werden kann.

4. **`*_best_effort`-Aufrufer:** Die vier Best-Effort-Funktionen werden möglicherweise aus Routen oder anderen Kontexten aufgerufen, nicht nur aus dem Sync-Pfad. *(Bitte Aufrufer jeder der vier Funktionen identifizieren.)* Wenn sie aus nicht-Sync-Kontexten kommen, müssen diese Aufrufer auf den Reconciler umgestellt werden.

5. **Serien-`tvshow.nfo`-Lücke:** Emby schreibt `<set>` nicht in `tvshow.nfo` zurück (Faktenpaket). Bedeutet: Für Serien kann der Reconciler die lokale Mitgliedschaft **nicht** aus der `tvshow.nfo` ablesen. Wie wird aktuell die Serien-Mitgliedschaft im Profil gehalten? *(Bitte prüfen: Enthält `items[]` auch Serien-Pfade? Wenn ja: Wie wird deren `<set>`-Status ermittelt — nur via Emby-API?)* Falls ja: Der Reconciler muss für Serien den Emby-Status als *einzige* Quelle lokaler Mitgliedschaft behandeln — das ist kein Bug, sondern Emby-Realität.

6. **Optimistic Concurrency (nfo_mutation.py) im Reconciler:** Der Reconciler schreibt NFOs via `patch_nfo_fields`. Wenn gleichzeitig ein Nutzer die NFO manuell editiert, fängt `NfoConflictError` das ab. *Aber:* Soll der Reconciler bei `NfoConflictError` die Baseline trotzdem fortschreiben (Emby-Seite ist korrekt) oder den ganzen Profil-Reconciler als fehlgeschlagen markieren? Empfehlung: NFO-Konflikt → diesen einen Eintrag überspringen, Rest fortsetzen, Konflikt im ReconcileResult reporten.

7. **Frontend-Test-Migration:** `roadmap_112_collections.test.js` und `roadmap_113_emby_collections.test.js` importieren aus `nfo_editor.js`. *(Bitte prüfen: Welche Symbole genau? Wie viele Tests?)* Davon hängt ab, wie aufwendig die Legacy-Re-Exports sind und ob die Aufteilung der Module testneutral möglich ist.

### Unsicherheiten (eigene Einschätzung, unsichere Annahmen)

- **Code-Mengen-Schätzung:** „~2.500–3.000 Z. netto" für den neuen Connector ist eine Schätzung basierend auf dem Faktenpaket. Könnte um ±30% abweichen, je nachdem wie viel der Emby-API-Helper-Code unverändert bleibt.
- **Adopt-First-Runtime:** Bei 38 Sammlungen × ~50 Filmen = ~1.900 NFO-Lesevorgänge + 38 Emby-API-Calls für den ersten Baseline-Lauf. Sollte unter 30 Sekunden laufen, aber bei langsamer NAS-Platte oder Emby-Überlast könnte es länger dauern. → UI sollte „Adoptiere Bestandsdaten…" als Status zeigen, nicht „Synchronisiere…".
- **Konfliktwahrscheinlichkeit:** Ich gehe von „<5% der Abgleich-Läufe haben echte Konflikte" aus (basierend auf 38 Sammlungen, einzeln Nutzer). Falls Alex häufiger am TV ändert als angenommen, braucht die Konflikt-UI mehr Polish.

### Offener Informationsbedarf

- **Emby-API-Dokumentation für BoxSet-Artwork:** Das Faktenpaket erwähnt, dass `push_artwork` (588–598) Backdrop/0 nicht aufräumt. Die genaue Emby-API zum *Löschen* von Backdrop-Artwork (nicht nur Setzen) ist mir nicht bekannt — bitte am echten Code oder an der Emby-API-Doku prüfen, ob es einen `DELETE /Items/{id}/Images/Backdrop/0` oder ähnlichen Endpunkt gibt.
- **`data/emby_pending.json` — aktuelle Größe/Inhalt:** Enthält die Datei zum Zeitpunkt der Beratung tatsächlich Einträge, oder ist sie faktisch leer (weil die `*_best_effort`-Pfade sie nie befüllen)? Falls leer: Einfacher zu entfernen. Falls befüllt: Migrationspfad nötig (Einträge in Baseline überführen).
