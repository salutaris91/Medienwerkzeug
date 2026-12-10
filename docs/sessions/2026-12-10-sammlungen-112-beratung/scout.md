# Rohoutput: scout — ROADMAP #112 Sammlungen & Sammlungs-Profile (Beratung 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Beratungsrunde `Modus: beratung`.

---

# Gutachten: ROADMAP #112 — Sammlungen & Sammlungs-Profile (Divergente Stimme)

---

## Kernthesen / Vision

1. **V3-Hybrid ist die einzig zukunftsoffene Architektur — aber erst ab Etappe 2 relevant.** Etappe 1 muss NFO-`<set>` + lokale Sammlungs-Profile dateibasiert bauen, aber das Datenmodell so anlegen, dass jede Collection ein `emby_id`-Feld (nullable), ein `sync_state`-Enum (`local` / `pending` / `synced` / `conflict`) und einen `connector_hint` tragen kann. Wer jetzt „wir machen V1 und schauen dann" sagt, baut twice.

2. **Das Medienwerkzeug hat bereits 80 % der Infrastruktur für Sammlungen — es weiß es nur nicht.** `patch_nfo_fields` kann `<set>` ergänzen (ein neuer Handler wie `_replace_or_insert_genres`, nur für Multi-Instance-Tags), `artwork_validators.get_validator()` hat Emby/Jellyfin/Plex-Fabriken, `_STAGED_ARTWORK_REGISTRY` kann Sammlungs-Cover ohne neue Pipeline durchreichen, die Filmreihen-Queue carry-ovt Collection-Zugehörigkeit automatisch, und `belongs_to_collection` aus TMDb wird schon geholt (Z. 1845), aber im NFO-Output bisher ignoriert — das ist ein 1-Zeiler.

3. **Der Timing-Pfad (Transfer → Emby-Scan → Collection-Zuweisung) ist das einzige echte Architekturproblem — und es ist billig lösbar.** Die billigste Lösung ist kein Polling, kein Warten, sondern ein „Fire-and-Forget mit Pending-Liste": NFO-Agent schreibt `<set>`, Transfer-Pipeline feuert `POST /Library/Media/Updated` nach erfolgreichem Copy, und ein Mini-Connector merkt sich „Collection-Zuweisung ausstehend für Pfad X" im `sync_ledger.json`-Muster. Beim nächsten Health-Check oder NFO-Agenten-Lauf wird die Pending-Liste abgearbeitet. Kein Blockieren, kein Backoff-Polling.

4. **Jellyfin-Kompatibilität ist ein 15-Zeiler, kein Projekt.** Die Emby-REST-API für Collections (`/Collections`, `/Items/{Id}/Images/{Type}`) ist nahezu identisch in Jellyfin. Wer jetzt ein `MediaServerConnector`-Interface mit `create_collection()`, `add_items()`, `upload_image()`, `refresh_library()` zeichnet, bekommt Jellyfin zum Nulltarif — und die bestehende `artwork_validators`-Klassenstruktur zeigt, dass dieses Muster im Codebase etabliert ist.

5. **Sammlungen sind der natürliche Anker für #110 (KI-Artwork) — das muss man jetzt mitdenken, nicht erst später.** Ein `collection_profile.json` mit `cover_artwork_id` (verweist auf `_STAGED_ARTWORK_REGISTRY`) und `backdrop_artwork_id` erlaubt später einen Batch-Lauf „Alle Sammlungen ohne Cover → KI generieren" ohne neue Datenstruktur. Wer das Datenmodell ohne Artwork-Referenz baut, muss in Etappe 2 migrieren.

---

## Chancen-Landkarte

| Idee | Nutzen | Anker in Codebasis / Emby-Fakt | Aufwand | Timing |
|------|--------|-------------------------------|---------|--------|
| **TMDb `belongs_to_collection` als 1-Klick-Chip im Film-Wizard** | Verhindert „Sammlungs-Müll" (Radarr-Lehre), aber bietet bequemen Einstieg | `data.get('belongs_to_collection')` wird bei TMDb-Abruf Z. 1845 mitgeliefert, aber nirgendwo verarbeitet. `film_wizard.js` hat die Similar-Existing-Box (Z. 523) als UI-Anker | **S** | **Jetzt** (Etappe 1) |
| **`patch_nfo_fields` um `<set>`-Handler erweitern** | NFO-Agent kann Sammlungen in Bestands-NFOs patchen — ohne Neueinträge zu beschädigen | `_replace_or_insert_genres` ist das exakte Kopiermuster (Multi-Instance-Tag, Insert vor `</root>`, Clear-Modus). Nur: `<set>` erlaubt `tmdbcolid`-Attribut + verschachteltes `<name>` | **S** | **Jetzt** (Etappe 1) |
| **Sammlungs-Profile als JSON in `data/collections/`** (analog `data/profiles/`) | Wiederverwendbare Auswahl, zentrale Verwaltung, Offline-First | `api_profiles` (Z. 843–903) ist das exakte CRUD-Muster: GET listet JSON-Dateien, POST save/delete. `#modal-profiles` (app.js Z. 16338) ist das UI-Muster | **M** | **Jetzt** (Etappe 1) |
| **Filmreihen-Queue → Sammlungs-Carry-Over** | „Film 2 von 5" erbt automatisch die Sammlung von Film 1 — kein erneutes Auswählen | `film_wizard.js` Z. 540–563 (`mw-wizard-series-context`) hält Queue-Status; Collection-Name als zusätzliches Queue-Attribut | **S** | **Jetzt** (Etappe 1) |
| **`POST /Library/Media/Updated` nach Transfer** | Emby kennt neues Item sofort, ohne auf inotify zu warten | Transfer-Pipeline Z. 185–207 (`run_rsync_with_progress` → success-Branch) → 1 HTTP-Call einfügen. `sync_ledger.json`-Muster aus `cleanup.py` Z. 185 für Pending-Liste | **S** | **Jetzt** (Etappe 1, Weichenstellung) |
| **Sammlungs-Cover 2:3 + Backdrop 16:9 via `_STAGED_ARTWORK_REGISTRY`** | Kein neuer Image-Pipeline-Code; Staging-Store mit TTL, Size-Limits, Content-Type-Detection ist fertig | `_STAGED_ARTWORK_REGISTRY` (Z. 4243) + `ARTWORK_STAGE_DIR` + ffmpeg-Sanitisierung. Collection-Artwork braucht nur eigene `content_type`-Kategorie im Registry | **M** | **Etappe 1–2** |
| **`MediaServerConnector`-Interface** (`create_collection`, `add_items`, `upload_image`, `refresh_library`) | Emby- UND Jellyfin-REST-API mit einer Implementierung; Plex später optional | `artwork_validators.get_validator()` (artwork_validators.py Z. 375) ist das etablierte Factory-Muster. Emby-Endpoints aus marktrecherche.md §1.2 | **M** | **Etappe 2** |
| **Import bestehender Emby-Sammlungen** (`GET /Items?IncludeItemTypes=BoxSet`) | Alex hat evtl. schon manuell in Emby kuratiert — nicht bei Null anfangen | Emby-API: `GET /emby/Items?Recursive=true&IncludeItemTypes=BoxSet&Fields=Overview,ProviderIds,ImageTags`. Import = JSON-Profil anlegen + `emby_id` setzen | **M** | **Etappe 2** |
| **Bidirektionaler Sync-Status** („in Emby / ausstehend / Konflikt") | Transparenz, Vertrauen in das System | `sync_state`-Enum im Collection-Profil + Health-Check-Integration (`gui/core/health.py` nutzt bereits `artwork_validators`) | **M** | **Etappe 2** |
| **#110-KI-Artwork-Batch: „Alle Sammlungen ohne Cover generieren"** | Sammlungs-Profile als natürlicher Anker für KI-Batch-Lauf | `collection_profile.json` mit `cover_artwork_id`/`backdrop_artwork_id` → Query „alle Profile ohne Artwork" trivial | **M** | **Etappe 3** |
| **Plex-Connector** | Plex-Nutzer als zweite Zielgruppe | Plex API nutzt andere Endpoints (`/library/sections`), aber `ArtworkValidator`-Klasse existiert bereits (Z. 291). Aufwand höher als Jellyfin | **L** | **Etappe 3 (optional)** |
| **Smart Collections (Genre/Jahr-Regeln)** | Automatische Sammlungen nach Kriterien | Emby hat eigene Filter/Tags — Kometa-Lehre: Overkill für Privat-NAS | **L** | **Nie** |
| **Emby-Plugin schreiben** | Native Emby-Integration | C#-Plugin-Entwicklung, Deployment-Komplexität, kein Mehrwert gegenüber REST | **L** | **Nie** |

---

## Timing-Lösungen (billigste zuerst)

### Option A: „Fire-and-Forget + Pending-Liste" ⭐ **Billigste**
**Funktionsweise:** NFO-Agent schreibt `<set>` in die NFO (lokal, sofort). Transfer-Pipeline feuert nach erfolgreichem NAS-Copy einen asynchronen `POST /Library/Media/Updated` an Emby (1 HTTP-Call, ~50 ms). Die Collection-Zuweisung selbst (Emby-REST-API) kommt auf eine Pending-Liste im `sync_ledger.json`-Muster (`cleanup.py` Z. 158–172). Beim nächsten Health-Check, NFO-Agenten-Lauf oder manuellen „Mit Emby abgleichen"-Button wird die Pending-Liste abgearbeitet.

**Warum das passt:**
- `sync_ledger.json` hat bereits das exakte Muster: JSON-Datei mit Lock, Einträge nach Pfad, Versionierung.
- Die Transfer-Pipeline (`processor.py` Z. 185–207) hat einen klaren success-Branch — da gehört der `Media/Updated`-Call rein.
- Kein Blockieren, kein Polling, kein Backoff. Wenn Emby gerade nicht erreichbar ist: Eintrag bleibt pending, nächster Lauf probiert erneut.
- **Aufwand: S** (Pending-Struktur im Ledger + 1 HTTP-Call + Mini-Connector).

### Option B: „NFO-Agent als Selbstheilung"
**Funktionsweise:** Der NFO-Agent prüft beim Lauf: „Steht in dieser NFO ein `<set>`, das Emby noch nicht kennt?" → Emby-API abfragen, Collection anlegen/zuweisen. Funktioniert nur für Bestands-Kuration, nicht für den frischen Transfer-Flow.

**Warum das allein nicht reicht:** Der NFO-Agent läuft nicht automatisch nach jedem Transfer. Er ist ein manuelles Werkzeug. Als Ergänzung zu Option A aber wertvoll: „Wenn ich schon mal da bin, repariere ich auch alte Pending-Einträge."
**Aufwand: S** (als Ergänzung zu A).

### Option C: „Sync-Report im Queue-Ergebnis"
**Funktionsweise:** Nach Transfer+Pipeline zeigt das Queue-Ergebnis einen Abschnitt „Sammlungs-Status": ✅ „Star Wars — in Emby zugewiesen" oder ⏳ „Star Wars — NFO geschrieben, Emby-Zuweisung ausstehend". Kein Blockieren, aber Transparenz.

**Warum das wertvoll ist:** Alex sieht sofort, was erledigt ist und was noch läuft. Verhindert das „habe ich das schon zugewiesen?"-Gefühl.

**Aufwand: S** (1 UI-Panel im Queue-Ergebnis, Pending-Liste aus Option A als Datenquelle).

### Option D: „Backoff-Polling nach Transfer"
**Funktionsweise:** Nach Transfer: 3× mit exponentiellem Backoff (2s, 5s, 12s) `GET /Items?Path=...` pollen bis Emby das Item kennt, dann Collection zuweisen.

**Warum das nicht die erste Wahl ist:** Blockiert den Transfer-Thread. Wenn Emby gerade einen vollen Scan läuft, wartet man vergeblich. Und es ignoriert die Realität: Emby's inotify braucht bei großen Bibliotheken manchmal 30+ Sekunden.

**Aufwand: M** (und löst das Problem schlechter als A).

**Empfehlung:** Option A als Fundament, Option B als NFO-Agent-Ergänzung, Option C als UI-Transparenz. Option D nicht bauen.

---

## Übersahene Bestands-Synergien

### 1. `belongs_to_collection` ist ein Gratis-Geschenk (S)
TMDb liefert bei `GET /movie/{id}?append_to_response=credits,release_dates` das Feld `belongs_to_collection` mit (`data`-Variable Z. 1843–1853 in `mw_metadata.py`). Es wird bisher **komplett ignoriert** — kein einziger `grep`-Treffer im gesamten Codebase. Das ist der billigste Mehrwert überhaupt:

- Im Film-Wizard: Wenn `data['belongs_to_collection']` existiert → zeige einen dezenten Chip/Vorschlag: *„TMDb schlägt Sammlung ‚X-Men' vor — [Übernehmen] [Ignorieren]"*.
- Niemals automatisch übernehmen (Radarr-Lehre aus marktrecherche.md §2.3).
- **Aufwand: S** — 10 Zeilen Backend, 15 Zeilen Frontend-Chip.

### 2. `_STAGED_ARTWORK_REGISTRY` → Sammlungs-Cover ohne neue Pipeline (M)
Das Staging-System aus #108 (Z. 4240–4305) hat alles: Ephemeral Storage, TTL, Size-Limits, Content-Type-Detection, Thread-Safety, Sweep-Mechanismus. Sammlungs-Cover/Backdrops können als zusätzliche „Kategorie" im Registry laufen — gleicher `ARTWORK_STAGE_DIR`, gleicher `register_staged_artwork()`-Flow, nur ein anderer Präfix im Fingerprint oder ein zusätzliches Feld `artwork_category: "collection_poster"`.

**Der Clou:** Wenn später #110 (KI-Artwork) Collection-Cover generiert, landen die im selben Staging-Store und können von dort direkt an Emby hochgeladen werden (Base64-POST). Keine neue Image-Pipeline nötig.

### 3. `patch_nfo_fields` → NFO-Agent bekommt Sammlungs-Patching geschenkt (S)
`_replace_or_insert_genres` (nfo_mutation.py Z. 147–180) ist **exakt** das Muster für `<set>`:
- Multi-Instance-Tag (mehrere `<set>` pro Item möglich, Emby-Fakt aus marktrecherche.md §1.1).
- Insert vor `</root>` wenn nicht vorhanden.
- Clear-Modus (alle `<set>` entfernen wenn `allow_clear=True`).

Der einzige Unterschied: `<set>` kann ein `tmdbcolid`-Attribut haben und enthält ein verschachteltes `<name>`. Das ist ein neuer Handler `_replace_or_insert_sets()` nach dem Genre-Muster — ~40 Zeilen.

**Bonus:** `SUPPORTED_ROOTS` (Z. 16) enthält bereits `movie` und `tvshow` — beides wird für Sammlungen gebraucht.

### 4. Filmreihen-Queue → Sammlungs-Carry-Over (S)
`film_wizard.js` Z. 540–563 zeigt die Queue-Struktur: „Film 1 von N" mit Skip-Button. Wenn Film 1 einer Sammlung zugewiesen wird, kann Film 2–N diese Zuordnung automatisch übernehmen — als Default, überschreibbar pro Film. Das ist ein zusätzliches Attribut im Queue-State, kein neues UI-Element.

### 5. `#modal-profiles` → Kopiermuster für Sammlungs-Verwaltung (S)
`app.js` Z. 16337–16429 zeigt das komplette Modal-Muster: Öffnen, JSON-Profile laden, Karte pro Eintrag mit Name/Metadaten, Laden/Löschen-Buttons. Ein `#modal-collections` ist eine Kopie mit `fetch("/api/collections")` statt `fetch("/api/profiles")` + Artwork-Vorschau (Thumbnail) pro Karte.

### 6. `media_server`-Setting + `artwork_validators`-Factory → Connector-Factory ist vorgezeichnet (M)
`artwork_validators.py` hat `EmbyArtworkValidator` (Z. 147), `JellyfinArtworkValidator` (Z. 220), `PlexArtworkValidator` (Z. 291) + `get_validator()`-Factory (Z. 375). Das exakte gleiche Pattern für einen `MediaServerConnector`-Stack: `EmbyConnector`, `JellyfinConnector`, `get_connector(settings)` — und die bestehende `media_server`-Einstellung (`persistence.py` Z. 207) steuert beide.

---

## Verführerische Sackgassen

| Idee | Warum verführerisch | Warum nicht jetzt / nie |
|------|---------------------|------------------------|
| **Voll bidirektionale Emby-Sync** (Änderungen in Emby → zurück ins Medienwerkzeug) | Klingt nach „echter Integration" | **Nie** (für ein Privat-NAS-Tool). Emby hat keine Webhooks für Collection-Änderungen. Man müsste pollen — permanent, für ein Feature das niemand braucht. Die Source of Truth liegt bei dir (Medienwerkzeug), Emby ist ein Consumer. Wenn du in Emby etwas änderst, überschreibst du es beim nächsten Sync ohnehin. |
| **Emby-Plugin schreiben** (native Integration) | „Direkt in Emby eingebaut" | **Nie**. C#-Plugin-Entwicklung, Deployment über Emby-Katalog, Abhängigkeit von Emby-Versionen. Die REST-API kann alles. Ein Plugin wäre nur ein anderer HTTP-Client mit mehr Komplexität. |
| **Smart Collections** (Genre/Jahr/Auto-Regeln) | Mächtig, wie Kometa | **Nie** für dieses Tool. Emby hat eigene Filter/Tags/Smart-Collections. Radarr/Sonarr haben Regeln. Das Medienwerkzeug ist ein *Kuratiertools*, kein *Automationstool*. Die marktrecherche.md §2.4 sagt explizit: Bloat. |
| **Multi-Server-Mehrzahl** (2+ Emby-Instanzen gleichzeitig) | „Für Freunde mitbenutzen" | **Nie**. Das Tool läuft auf einem NAS für einen Haushalt. Multi-Server bedeutet: Konfliktlösung, welche Instanz hat Recht, Sync-State pro Server verdoppelt. Kein Nutzen für den beschriebenen Anwendungsfall. |
| **Sammlungs-Vererbung über Staffeln** (Staffel erbt Collection von Serie) | Klingt logisch | **Nicht jetzt**. Emby's `<set>` in `tvshow.nfo` gilt für die gesamte Serie — Staffeln haben keine eigenen NFO-Sets. Das ist ein Emby-Limit, kein Design-Limit. Würde bedeuten: pro Staffel eine fiktive Sub-Collection erfinden, die Emby nicht nativ versteht. |
| **WebDAV/Cloud-Sync von Sammlungs-Profilen** | „Überall an meinem NAS arbeiten" | **Nicht jetzt**. Collection-Profile sind JSON-Dateien auf dem Medienwerkzeug-Server. Wenn Alex von einem anderen Rechner arbeiten will, ist das ein „Medienwerkzeug auf einem anderen Rechner"-Problem, kein Collection-Problem. pCloud-Sync der `data/`-Ordner wäre der richtige Hebel — nicht ein spezieller Collection-Sync. |
| **Collection-Deckblatt als eigenes NFO-Format** (`collection.nfo` lokal) | „Alles liegt bei den Dateien" | **Nicht jetzt** (aber interessante Vision für Etappe 3). Emby liest `collection.nfo` nur aus seinem eigenen `metadata/collections/`-Pfad (marktrecherche.md §1.1 Grenze C), nicht aus Film-/Serien-Ordnern. Eine lokale `collection.nfo` wäre also nur für das Medienwerkzeug selbst relevant — nützlich als Offline-Archive, aber kein Emby-Feature. |

---

## Ein unkonventioneller Vorschlag

### „Sammlung abschließen" — Review-Schritt vor dem Emby-Push

**Die Idee:** Statt Sammlungen sofort an Emby zu syncen, bekommt jede Sammlung einen Status `draft` → `review` → `published`.

- **Draft:** Filme/Serien werden zugewiesen, NFO geschrieben, lokales Profil angelegt. Emby sieht noch nichts.
- **Review:** Ein „Sammlung abschließen"-Button öffnet eine Vorschau: Zeigt alle zugewiesenen Items, das Collection-Cover (oder Platzhalter), die Beschreibung. Alex sieht: „3 Filme in ‚X-Men'", Cover ist gesetzt, Beschreibung ist leer → optional ausfüllen.
- **Published:** Erst jetzt geht die Collection an Emby (REST-API oder beim nächsten Scan via `<set>` in NFOs).

**Warum das genial günstig ist:**
1. **Löst das Timing-Problem elegant:** Draft = keine Eile. Published = gezieltes Syncing mit Retry. Kein automatischer Fire-and-Forget, der „einfach mal" syncen muss.
2. **Passt zum Kuratier-Workflow:** Alex will *bewusst* entscheiden, was in eine Sammlung kommt. Ein Review-Schritt fühlt sich richtig an, nicht wie ein zusätzliches Hindernis.
3. **Offline-First ist natürlich:** Draft/Review funktioniert komplett ohne Emby. Published = „jetzt soll Emby es wissen".
4. **KI-Artwork (#110) passt perfekt:** Im Review-Schritt sieht Alex: „Cover fehlt" → „KI generieren" → Cover landet im Staging → Review aktualisiert → Published mit Cover.
5. **Implementierung:** 1 Statusfeld im Collection-Profil (`status: "draft" | "review" | "published"`), 1 zusätzlicher Button im Collection-Modal, 1 Vorschau-Panel. **Aufwand: M** (und löst 3 Probleme gleichzeitig).

**Warum unkonventionell:** Die meisten Tools syncen sofort. Aber die meisten Tools haben auch nicht das Problem, dass der Emby-Scan 30 Sekunden braucht und die Collection erst ab 2 Items sichtbar wird. Der Review-Schritt macht aus einem technischen Limit (Timing) ein UX-Feature (bewusste Freigabe).

---

## Etappen-Perspektive + Pflicht-Weichen in Etappe 1

### Etappe 1 — MVP (dateibasiert, NFO-`<set>` + lokale Profile)

**Was gebaut wird:**
- Sammlungs-Profile als JSON in `data/collections/` (analog `data/profiles/`).
- API-Endpunkt `/api/collections` (GET/POST/DELETE nach `api_profiles`-Muster).
- Collection-Auswahl im Film-Wizard, Doku-Assistent, Serien-Ansicht + NFO-Agent.
- `patch_nfo_fields` um `<set>`-Handler erweitern (`_replace_or_insert_sets`).
- `generate_movie_nfo` und `generate_tvshow_nfo` schreiben `<set>` beim Erstellen.
- TMDb `belongs_to_collection` als 1-Klick-Chip (nicht auto).
- Filmreihen-Queue: Collection-Carry-Over.
- Sammlungs-Cover/Backdrop im Profil speichern (Pfad auf NAS oder Staging-Referenz).
- `#modal-collections` nach `#modal-profiles`-Muster.

**Pflicht-Weichen (damit Etappe 2/3 nicht umbauen muss):**

| Weiche | Warum jetzt |
|--------|-------------|
| **`emby_id: null`** im Collection-Profil | Etappe 2 braucht dieses Feld. Jetzt `null`, später befüllt. Kein Migrationsschritt. |
| **`sync_state: "local"`** Enum (`local` / `pending` / `synced` / `conflict`) | Etappe 2 braucht den Sync-State. Jetzt immer `local`. |
| **`connector_hint: "emby"`** (oder `""` wenn kein Media-Server konfiguriert) | Etappe 2/3 braucht die Connector-Zuordnung. |
| **`cover_artwork_id` / `backdrop_artwork_id`** (nullable, verweist auf Staging oder NAS-Pfad) | #110 KI-Artwork braucht diese Referenz. Jetzt nullable, später befüllt. |
| **`MediaServerConnector`-Interface als leere Protokoll-Klasse** (Python `Protocol` oder ABC) | Etappe 2 implementiert es. Wenn das Interface jetzt schon definiert ist, muss Etappe 2 nichts umbenennen. |
| **`collection_status: "draft"`** (draft/review/published) | Der unkonventionelle Review-Schritt. Jetzt immer `draft`, Etappe 2 aktiviert `published` mit Emby-Sync. |
| **`items: []`** Array mit `{path, media_type, tmdb_id, nfo_fingerprint}` | Strukturierte Item-Liste statt einfacher Namensliste. NFO-Fingerprint für Konflikt-Erkennung in Etappe 2. |

### Etappe 2 — Emby-API-Sync + Artwork

**Was gebaut wird:**
- `EmbyConnector` implementiert `MediaServerConnector`.
- `POST /Library/Media/Updated` nach Transfer (Option A aus Timing-Lösungen).
- Pending-Liste im `sync_ledger.json`-Muster.
- Collection anlegen via `POST /emby/Collections`, Items zuweisen, Overview setzen.
- Cover/Backdrop hochladen via `POST /emby/Items/{Id}/Images/{Type}` (Base64-Body).
- Sync-Status-Anzeige („in Emby / ausstehend / Konflikt").
- „Sammlung abschließen" → `published` → Emby-Push.
- NFO-Agent: Selbstheilung für alte Pending-Einträge (Option B).
- Sync-Report im Queue-Ergebnis (Option C).

### Etappe 3 — Vision (#110 / Jellyfin / Import)

**Was gebaut wird:**
- `JellyfinConnector` (dünner Adapter, fast identisch zu Emby).
- Import bestehender Emby-Sammlungen (`GET /Items?IncludeItemTypes=BoxSet`).
- #110-KI-Artwork-Batch: „Alle Sammlungen ohne Cover generieren".
- Collection-Deckblatt als optionale lokale `collection.nfo` (Offline-Archiv).
- Plex-Connector (nur wenn Nutzerbedarf).

---

## Offene Fragen an Alex

### Frage 1: Mehrfach-Sammlungen pro Item — ja oder nein?

**Empfehlung:** Ja, aber UI-seitig auf „1 primäre Sammlung + optional weitere" beschränken.

**Begründung:** Emby unterstützt mehrere `<set>`-Blöcke pro Item (verifiziert in `BaseNfoParser.cs` Z. 780–818 und `BaseNfoSaver.cs` Z. 805–833). Die technische Seite ist also frei. In der Praxis gehört ein Film aber meistens in genau eine Sammlung („Star Wars" — nicht gleichzeitig in „Star Wars" und „Disney Science Fiction"). Mehrfachzugehörigkeit ist ein Edge Case für Sonderfälle (Doku-Reihe + Themen-Sammlung).

**Trade-off:** Nur 1 Sammlung = einfacheres UI, weniger Entscheidungen pro Film. Mehrere möglich = flexibler, aber die UI muss Multi-Select erklären. Die Empfehlung ist: UI zeigt einen Single-Select-Dropdown mit „+ Weitere Sammlung…" als optionalem Zweit-Aktion.

**Entscheidungsfrage:** Soll ein Film/Serie/Doku standardmäßig in genau eine Sammlung gehören, oder sollen von Anfang an mehrere gleichberechtigt möglich sein?

### Frage 2: `MinCollectionItems=2`-Problem — wie damit umgehen?

**Empfehlung:** Vorschau-Panel zeigt transparent: „Sammlung hat 1 Element — in Emby erst ab 2 sichtbar. Eintrag wird trotzdem geschrieben."

**Begründung:** Emby's `MinCollectionItems=2` (Standard) bedeutet: Eine Sammlung mit nur 1 Film erzeugt *keinen* sichtbaren BoxSet in Emby. Das ist kein Bug, sondern ein Emby-Filter. Man könnte (a) `MinCollectionItems` auf 1 setzen (Emby-Admin-Setting, nicht per API änderbar), (b) den User informieren und Emby selbst entscheiden lassen, oder (c) in Etappe 2 per REST-API eine Collection *erzwingen* (die ist dann auch mit 1 Item sichtbar, weil sie explizit angelegt wurde — nicht via NFO-Scan).

**Trade-off:** Option (c) umgeht das Problem komplett, braucht aber Etappe 2. Option (b) ist die ehrlichste für Etappe 1 — der User weiß Bescheid und entscheidet selbst.

**Entscheidungsfrage:** Sollen wir in Etappe 1 transparent darauf hinweisen (Empfehlung), oder sollen wir versuchen, das Problem per API-Workaround zu umgehen?

### Frage 3: Sammlungs-Cover — Upload im Browser oder Pfad auf NAS?

**Empfehlung:** Beides, aber gestaffelt. Etappe 1: Browser-Upload (→ `_STAGED_ARTWORK_REGISTRY` → NAS-Pfad). Etappe 2: KI-Generierung (#110) als zusätzliche Quelle.

**Begründung:** Der Browser-Upload ist das Einfachste: `<input type="file" accept="image/jpeg,image/png">`, Bild in den Staging-Store, Referenz im Collection-Profil. Bei „Sammlung abschließen" (Etappe 2) wird das Bild an Emby hochgeladen (Base64-POST). Ein direkter NAS-Pfad wäre auch möglich, aber der Upload-Flow passt besser zum bestehenden Artwork-Staging (#108).

**Trade-off:** Upload = 1 zusätzlicher Dialog. NAS-Pfad = User muss Bilder manuell ablegen. Upload ist nutzerfreundlicher, aber: Bilder liegen dann im Staging-Store (ephemeral, TTL-bereinigt). Für dauerhafte Speicherung muss das Bild entweder auf dem NAS (neben den Film-Ordnern) oder in `data/collections/<name>/poster.jpg` landen.

**Entscheidungsfrage:** Sollen Sammlungs-Cover als Upload im Browser kommen (Empfehlung), oder soll Alex die Bilder in einen bestimmten Ordner auf dem NAS legen?

### Frage 4: Unkonventioneller Vorschlag — „Review-Schritt" ja oder nein?

**Empfehlung:** Ja, aber leichtgewichtig. Kein eigener Screen, nur ein „Abschließen"-Button im Collection-Modal mit Mini-Vorschau (Items + Cover + Beschreibung).

**Begründung:** Der Review-Schritt löst das Timing-Problem (kein automatischer Sync-Druck), passt zum Kuratier-Workflow (bewusste Freigabe), und ermöglicht #110-KI-Artwork natürlich (Review sieht „Cover fehlt" → generieren). Die Alternative — sofort syncen — erzeugt Pending-State-Komplexität ohne Mehrwert.

**Trade-off:** 1 zusätzlicher Klick pro Sammlung. Für Alex als Allein-Kuratierer ist das kein Hindernis, sondern eine Bestätigung. Wenn es sich als lästig herausstellt, kann man später „Auto-Publish" als Option einbauen.

**Entscheidungsfrage:** Soll der „Sammlung abschließen"-Review-Schritt eingebaut werden (Empfehlung), oder sollen Sammlungen sofort aktiv sein?
