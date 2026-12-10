# Rohoutput: scout — ROADMAP #113 Sammlungen Stufe 2 (Briefing 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Briefing-Runde `2026-12-10-sammlungen-113-briefing` (Modus `briefing`, ohne plan-reviewer). **Klarstellungs-Vermerk des Aufrufers (nicht Teil des Rohoutputs):** Der scout hat die Etappen-Bezeichnungen der #112-Stufe-1-Synthese („E1 = lokal + NFO, keine HTTP-Requests an Emby") auf #113 übertragen. Für #113 gilt laut Alex' FP1-Entscheidung (Ansatz A, 2 Etappen): **E1 = Emby-Backend inkl. Connector/HTTP, E2 = Frontend.** Die Protokoll-/Schnittstellen-Empfehlungen des scouts (Weichen A–C, Selbstheilung, Over-Engineering-Warnungen) sind davon unberührt übernehmbar und wurden im `briefing.md` in das korrekte E1/E2-Raster übersetzt; die „Sackgasse S1" und „E1 muss lassen: keine HTTP-Requests an Emby" beziehen sich sinngemäß auf die bereits erledigte Stufe 1 bzw. auf verfrühten Connector-Code ohne Sicherheitsclient — als Dissens/Punktualisierung dokumentiert.

---

# Gutachten: `scout` — Kreativteam-Briefing `2026-12-10-sammlungen-113-briefing`

> **Rolle:** scout (divergente Vision, Machbarkeits-Anker)
> **Modus:** briefing (ROADMAP #113, Medienwerkzeug)
> **Status:** ungekürztes Gutachten, Archivierung bestimmt. Keine Codeänderungen, keine Repository-Flächenrecherche über das Faktenpaket hinaus.

---

## 0. Ausgangslage in einem Satz

Das Medienwerkzeug hat für Sammlungen ein Fundament, das zu ~80 % already carries the shape of the final product — die Frage ist nicht „bauen wir das?", sondern „welche 6–8 Zeilen in E1 entscheiden darüber, ob E2/E3/#110 umbauen oder nur anbauen?"

---

## 1. Kernthesen

### These 1: Die drei Weichen, die JETZT fallen müssen (sonst wird es teuer)

**Weiche A — `MediaServerConnector`-Protokoll-Signaturen.** Das heutige Protocol (`sync_collection`, `delete_collection`, `health_check`) ist notwendig, aber nicht hinreichend. Drei Methodensignaturen fehlen, die in E2/E3 sonst nachträglich eingeführt werden müssen — und dann jeden bestehenden Connector brechen:

| Methode | Zweck | Preis jetzt | Preis später (ohne) |
|---|---|---|---|
| `import_collection(collection_id: str) -> dict` | Emby→lokal (Bestandsimport, #113 E2) | 1 Signatur im Protocol + 1 Stubs in EmbyConnector | Jeder Connector muss Import-Logik nachrüsten; kein gemeinsames Vertrag |
| `push_artwork(collection: dict, artwork_type: str, image_bytes: bytes) -> dict` | Cover/Backdrop an Server | 1 Signatur, `artwork_type ∈ {"primary", "backdrop"}` | Wenn Jellyfin/Plex andere Upload-Semantik haben, wird die Abstraktion nachträglich unsauber |
| `resolve_item(local_path: str) -> dict \| None` | Lokalen Pfad → Server-Item-ID auflösen (für Pending-Auflösung, #113) | 1 Signatur | Pending-Logik wird connector-spezifisch statt generisch |

**Empfehlung:** Alle drei jetzt als `...` (Ellipsis) im Protocol definieren, in E1 nicht implementieren. Das ist ein 12-Zeilen-Diff, der E2/E3/#110/Jellyfin/Plex kostenlos mitnimmt.

**Weiche B — Artwork-ID-Schema.** Die Frage ist `<uuid>_cover.jpg` (dateibasiert) vs. Artwork-ID-Registry (metadata-basiert). Hier die klare Empfehlung:

- **Dateibasiert als Primary:** `data/collections/artwork/<profile_uuid>_cover.jpg` / `_backdrop.jpg`. Einfach, grep-bar, `ls`-debugbar, keine Registry-Korruption möglich.
- **ID-Referenz im Profil:** `cover_artwork_id` / `backdrop_artwork_id` im Profil-JSON enthalten den UUID-String (identisch zum Dateinamen-Präfix). Das ist die „Weiche" — nicht eine separate Registry-Tabelle.
- **Warum keine separate Registry?** `_STAGED_ARTWORK_REGISTRY` (mw_metadata.py:4401–4485) hat gezeigt: flüchtige Registry + /tmp = Race-Verluste bei Crash. Eine zweite, dauerhafte Registry verdoppelt die Fehlerfläche. Die Datei **ist** die Quelle. `cover_artwork_id` im Profil ist nur der Zeiger.
- **Konsequenz für #110:** KI-Cover-Generator schreibt direkt nach `data/collections/artwork/<uuid>_cover.jpg`, setzt `cover_artwork_id`, fertig. Keine Registry-Migration.

**Weiche C — Pending-Operationen-Taxonomie.** `data/emby_pending.json` braucht ein offenes Operationsschema, das nicht nur „sync_collection" kennt:

```python
# Empfohlene Taxonomie (in E1 als Typ-Kommentar dokumentieren, in E2 implementieren):
PENDING_OPS = {
    "sync_collection":   {"profile_id": "...", "reason": "created|updated|artwork_changed"},
    "delete_collection": {"profile_id": "...", "emby_id": "..."},
    "push_artwork":      {"profile_id": "...", "artwork_type": "primary|backdrop"},
    "resolve_item":      {"profile_id": "...", "item_path": "..."},  # für Post-Transfer-Auflösung
}
```

Der Preis: ein Dict-von-Dicts statt einer flachen Liste. Der Gewinn: E2 kann beliebige Operationen queue-en, ohne das Schema zu brechen. #110 (KI-Batch) kann später `push_artwork`-Pending-Entries erzeugen, ohne eine neue Datei zu erfinden.

---

### These 2: Selbstheilung & Komfort — Kosten-Nutzen-Ranking

Sortiert nach „billigster Einsatz, größter Effekt":

| # | Idee | Aufwand | Nutzen | Empfehlung |
|---|---|---|---|---|
| **1** | `POST /Library/Media/Updated` **gebündelt** statt pro Item | 0 extra (E2 macht ohnehin einen Sync-Pass) | Vermeidet N Emby-Scans bei Batch-Transfer; Emby scannt nur einmal | **Pflicht in E2** — kein Aufwand, aber ohne wird Alex' NAS bei 10 Film-Transfers 10× scannen |
| **2** | `emby_id`-Staleness-Check im `health_check` | ~20 Zeilen (GET /Items/{emby_id}, Type==BoxSet prüfen) | Erkennt veraltete IDs bevor `sync_collection` ins Leere läuft | **Pflicht in E2** — advocatus' Sicherheitsregel (§2 K5) verlangt das ohnehin |
| **3** | Sync-Report im Queue-Ergebnis | ~15 Zeilen (Dict mit `synced`/`pending`/`failed` counts) | Alex sieht sofort, was durchging und was hängenblieb | **Pflicht in E2** — ohne ist „Jetzt mit Emby abgleichen" ein Black-Box-Button |
| **4** | Verwaiste pending-Einträge hinweisen | ~10 Zeilen (pending-Einträge deren `profile_id` nicht mehr in `data/collections/` existiert) | Verhindert Geister-Queue bei gelöschten Profilen | **Optional E2** — billig, aber kein Blocker |
| **5** | Import Emby→lokal als once-only-Tool | ~80 Zeilen (GET BoxSets + Konfliktklassifikation) | Alex' bestehende Emby-Sammlungen gehen nicht verloren | **E2, aber als eigener Endpoint** (`POST /api/collections/import-preview`, `POST /api/collections/import-apply`) — im Faktenpaket bereits skizziert |
| **6** | `connector_hint` als Ein-Satz-Klartext | 1 Zeile im Profil + 1 Template-String | Alex sieht „Verbunden mit Emby auf nas-ts:8096" statt kryptischem `connector_hint: "emby"` | **Optional E2** — UX-Gewinn für 3 Zeilen |

**Was ich explizit NICHT empfehle:** Automatische Retry-Queue mit Backoff. Alex' Modell ist „ein Durchlauf, Token sparen" — ein Retry-System wäre Over-Engineering (siehe These 3). Pending-Einträge bleiben bis zum nächsten manuellen Sync-Versuch liegen. Das ist das billigste, ehrlichste Modell.

---

### These 3: Over-Engineering-Warnungen (Wo E1 schlanker sein muss als es denkt)

**Warnung 1 — Kein abstraktes Connector-Factory-Registry-Pattern in E1.**
Die `artwork_validators.get_validator()`-Factory ist ein schönes Muster, aber E1 braucht **keinen** Emby-Connector. E1 ist lokal + NFO. Die Versuchung, jetzt schon eine `MediaServerConnectorRegistry` mit `register_connector()` / `get_connector()` zu bauen, ist real — und falsch. E1 soll das Protocol definieren (These 1, Weiche A), aber die Factory kommt erst in E2, wenn es den ersten konkreten Connector gibt. YAGNI.

**Warnung 2 — Kein `sync_state`-State-Machine-Engine.**
`sync_state` (`local`/`pending`/`synced`/`conflict`) als simples String-Feld im Profil-JSON ist korrekt. Was **nicht** nötig ist: ein formaler State-Transition-Graph mit Guard-Clauses. Die Übergänge sind trivial und wenige:
- `local` → `pending` (bei Änderung mit vorhandenem `emby_id`)
- `pending` → `synced` (nach erfolgreichem Sync)
- `synced` → `pending` (bei erneuter Änderung)
- `*` → `conflict` (bei Emby-Antwort „nicht gefunden" oder „falscher Typ")

Das sind 4 `if`-Zweige, keine State-Machine-Bibliothek.

**Warnung 3 — Kein Artwork-Cache-Layer.**
Die Versuchung, hochgeladene Cover in einer Thumbnail-Registry zu cachen (für Vorschau-Performance), ist unnötig. `data/collections/artwork/<uuid>_cover.jpg` ist bereits die Datei. Der Browser lädt sie per `<img src="/api/collections/{id}/artwork/cover?v={updated_at}">` — der `?v=`-Cache-Buster (im Faktenpaket erwähnt) reicht. Keine separate Thumbnail-Pipeline.

---

## 2. Konkrete Ja/Nein-Empfehlungen je Frage

### Frage 1: Weichen für #110 / Jellyfin / Plex / Multi-Server

| Weiche | Jetzt in E1? | Preis | Was passiert ohne |
|---|---|---|---|
| Protocol +3 Methoden (`import_collection`, `push_artwork`, `resolve_item`) | **Ja** | 12 Zeilen, 0 Runtime-Kosten | E2 muss Protocol erweitern → jeder Connector braucht Update |
| `data/collections/artwork/`-Verzeichnis + `cover_artwork_id`/`backdrop_artwork_id` im Profil-JSON | **Ja** | ~20 Zeilen (Verzeichnis anlegen, Schema-Felder, Validator) | #110 braucht Migration; E2 muss Artwork-Pfad-Logik erfinden |
| Pending-Ops-Taxonomie (Dict-of-Dicts) | **Ja** (als Dokumentations-Kommentar + Schema-Skizze) | 0 Zeilen Runtime (E2 implementiert) | E2 erfindet ad-hoc-Format, #110 kann nicht andocken |
| Jellyfin/Plex-Connector-Stubs | **Nein** | — | E3 baut sie; Protocol ist stabil genug |
| Multi-Server-Unterstützung | **Nein** (Nie-Liste) | — | Bleibt verworfen; `connector_id` im Profil reicht als Weiche |

### Frage 2: Selbstheilung / Komfort

| Idee | Empfehlung | Bedingung |
|---|---|---|
| Gebündelter Scan-Trigger | **Ja, Pflicht E2** | Nur wenn ≥1 Item im Sync-Batch |
| `emby_id`-Staleness-Check | **Ja, Pflicht E2** | In `health_check` oder als Pre-Sync-Validation |
| Sync-Report im Ergebnis | **Ja, Pflicht E2** | Return-Dict mit `synced`/`pending`/`failed` |
| Verwaiste pending-Hinweise | **Optional E2** | Wenn Zeit bleibt; nicht blockierend |
| Import Emby→lokal | **E2, eigener Endpoint** | Bereits im Faktenpaket skizziert |
| `connector_hint`-Klartext | **Optional E2** | 3 Zeilen, kein Muss |

### Frage 3: Over-Engineering

| Gefahr | Empfehlung |
|---|---|
| Connector-Factory-Registry in E1 | **Nein** — Protocol definieren, Factory in E2 |
| State-Machine für `sync_state` | **Nein** — 4 `if`-Zweige reichen |
| Artwork-Thumbnail-Cache | **Nein** — Datei + Cache-Buster reicht |
| Retry-Queue mit Backoff | **Nein** — Pending bleibt bis zum nächsten manuellen Sync |
| Separate Artwork-Registry (neben Datei) | **Nein** — Datei ist Source of Truth, `cover_artwork_id` ist nur Zeiger |

### Frage 4: Divergente Ideen (optional/visionär, nicht im Pflichtumfang)

**Idee D1 — Sammlungs-Export als Backup (JSON-Snapshot).**
Ein `GET /api/collections/{id}/export` der das Profil + alle Artwork-Dateien als ZIP zurückgibt. Preis: ~30 Zeilen. Nutzen: Alex kann Sammlungen sichern, bevor er experimentiert. **Aber:** Auf der Nie-Liste steht „CSV/YAML-Import-Export" — das war als *Regelwerk-Import* verworfen, nicht als *Backup-Snapshot*. Empfehlung: **als ROADMAP-Notiz** (#113-Anhang), nicht in E1/E2. Wenn Alex es vermisst, ist es in 30 Minuten nachrüstbar.

**Idee D2 — Emby-Sammlungs-Vorschau-Link.**
Im Verwaltungs-Dialog ein kleiner Link-Button „In Emby öffnen" → `http://{emby_url}/web/index.html#!/item?id={emby_id}`. Preis: ~5 Zeilen (URL-Template + `target="_blank"`). Nutzen: Alex sieht sofort, wie die Sammlung in Emby aussieht, ohne selbst zu navigieren. **Aber:** Nur sinnvoll wenn `emby_id` gesetzt ist (also nach erstem Sync). Empfehlung: **Optional E2**, wenn der Verwaltungs-Dialog ohnehin die Sync-Badges zeigt — dann ist der Link ein natürlicher Begleiter.

**Idee D3 — #110-KI-Cover andocken über dieselbe Artwork-Schnittstelle.**
Das ist keine echte divergente Idee, sondern eine Bestätigung: Wenn E1 `data/collections/artwork/<uuid>_cover.jpg` als Pfad-Schema etabliert und `cover_artwork_id` im Profil setzt, dann kann #110 später **ohne jede Änderung am Sammlungs-Code** KI-generierte Cover in dasselbe Verzeichnis schreiben. Der einzige „Trick": #110 muss die gleiche Datei-Konvention respektieren. Empfehlung: **Als Weiche in E1 Pflicht** (siehe These 1, Weiche B), aber #110-Implementierung selbst bleibt VISION.

---

## 3. Reserviere jetzt / Verschiebe in ROADMAP

### Jetzt reservieren (E1, ≤50 Zeilen total):

1. **Protocol-Erweiterung** um `import_collection`, `push_artwork`, `resolve_item` (alle `...` Ellipsis).
2. **`data/collections/artwork/`** als Verzeichnis anlegen (`.gitkeep`), Schema-Felder `cover_artwork_id` / `backdrop_artwork_id` im Profil-JSON.
3. **Pending-Ops-Taxonomie** als Typ-Kommentar / Konstante in `collections.py` dokumentieren.
4. **`connector_hint`** als nullable String-Feld im Profil-JSON vorreservieren (nullable).
5. **Artwork-Validator:** Bild-Upload-Pipeline (`decode_and_validate_uploaded_image` → `reencode_artwork_to_jpeg`) auf `data/collections/artwork/<uuid>_cover.jpg` / `_backdrop.jpg` erweitern. Das ist **E1-Artwork-Backend** ohne Emby — reine lokale Persistenz.

### Verschiebe in ROADMAP (explizit notieren, nicht stillschweigend vergessen):

- **#110 KI-Cover-Batch** — „alle Sammlungen ohne Cover generieren" — andockt an `cover_artwork_id` + Artwork-Verzeichnis.
- **Jellyfin-Connector** — Protocol ist vorbereitet, konkreter Connector ist E3.
- **Plex-Connector** — dito.
- **Multi-Server** — bleibt auf der Nie-Liste; `connector_id` im Profil ist die einzige Weiche.
- **Sammlungs-Export als Backup-ZIP** — 30 Zeilen, wenn Alex es vermisst.
- **`api_profiles`-Härtung** — Tech-Schuld dokumentieren (D10 aus Synthese), nicht in #113 anfassen.

---

## 4. Warnungen vor Sackgassen

**Sackgasse S1 — „Wir bauen jetzt einen Emby-Client."**
E1 ist lokal + NFO. Jeder Zeilen Code, der heute HTTP-Requests an Emby schickt, ist verfrüht und blockiert die Sicherheitsdebatte (D2/D3). Die Protocol-Signaturen als Ellipsis zu definieren ist kostenlos; sie zu implementieren ist es nicht. *(Anm. s. Archiv-Vermerk oben: auf #113 bezogen gilt das Gegenteil für E1 — der Connector IST #113-E1; die Warnung bleibt sinngemäß richtig gegen Connector-Code ohne Sicherheitsclient und gegen Implementierung vor Alex' FP2-Freigabe.)*

**Sackgasse S2 — „Die Artwork-Registry braucht Transaktionen."**
Nein, tut sie nicht. Die Datei ist atomar (schreiben → rename), das Profil-JSON ist atomar (`write_json_file` aus `persistence.py`). Eine separate Registry mit Lock-Mechanismus wäre eine zweite Fehlerquelle. Die Datei **ist** die Persistenz.

**Sackgasse S3 — „Wir müssen `sync_state` in E1 testen."**
`sync_state` wird in E1 als Feld vorreserviert, aber der Wert ist immer `"local"` — es gibt keinen Emby-Connector, der es ändern könnte. Tests für State-Transitions gehören in E2. In E1 nur testen: Feld ist da, default ist `"local"`, wird beim Speichern nicht verloren.

**Sackgasse S4 — „Pending-Store braucht ein Schema-Migration-System."**
`data/emby_pending.json` ist eine neue Datei — es gibt kein Alt-Datenmodell, das migriert werden müsste. Ein einfaches `{version: 1, entries: [...]}` reicht. Wenn sich das Schema ändert (was bei einer neuen Datei unwahrscheinlich ist), wird die Datei neu geschrieben.

---

## 5. Bezug zu #110 / #114 / #115 und zur „Nie"-Liste

### #110 (KI-Cover-Batch)
Die einzige Weiche, die #110 braucht, ist: `data/collections/artwork/<uuid>_cover.jpg` existiert als Konvention, `cover_artwork_id` im Profil zeigt darauf. Beides ist in E1 für ≤20 Zeilen zu haben. #110 selbst bleibt VISION — aber die Tür ist offen.

### #114 (Namens-Auto-Vorschlag)
#114 ist orthogonal zu #113. Namensvorschläge brauchen das Sammlungsprofil als Ziel — das Profil-Schema ist in E1 festgelegt. #114 muss nur `name` + `tmdb_collection_id` lesen können. Keine Weichen nötig.

### #115 (api_profiles-Härtung)
#115 ist Tech-Schuld, nicht Feature. Die einzigen Berührungspunkte: (a) neue Sammlungs-Profile dürfen das `api_profiles`-Muster **nicht** erben (sie nutzen `read_json_file`/`write_json_file` aus `persistence.py`), (b) #115 sollte nach #113 kommen, weil #113 zeigt, wie das gehärtete Muster aussieht.

### „Nie"-Liste (Bestätigung)
Alle in These 3 identifizierten Over-Engineering-Gefahren sind Teil der Nie-Liste aus der Synthese (§2.4): Smart Collections, bidirektionaler Sync, Multi-Server, eigener Crop-Dialog, Staffeln-Vererbung. Meine Empfehlungen sind vollständig konform. Neu hinzugenommen habe ich nur: keine Retry-Queue mit Backoff, keine Artwork-Thumbnail-Pipeline, keine State-Machine-Engine.

---

## 6. Zusammenfassung: Die 5 Dinge, die E1 tun muss (und die 5, die es lassen muss)

### E1 muss tun:
1. Protocol um 3 Methoden erweitern (`import_collection`, `push_artwork`, `resolve_item`) — Ellipsis, keine Implementierung.
2. `data/collections/artwork/`-Verzeichnis + `cover_artwork_id`/`backdrop_artwork_id` im Profil-Schema.
3. Pending-Ops-Taxonomie als dokumentierte Konstante.
4. `connector_hint` als nullable String-Feld im Profil.
5. Artwork-Upload-Pipeline auf das neue Verzeichnis erweitern (lokal, ohne Emby).

### E1 muss lassen:
1. Keine HTTP-Requests an Emby (kein Connector-Code, kein Factory-Pattern).
2. Keine State-Machine für `sync_state`.
3. Keine Artwork-Registry neben der Datei.
4. Keine Retry-Queue.
5. Keine Jellyfin/Plex-Stubs (nur Protocol-Weichen).

---

*Ende des scout-Gutachtens. Alle Empfehlungen sind mit dem Faktenpaket (marktrecherche.md, synthese.md) und dem IST-Anker (collections.py:56–72) abgeglichen. Keine neuen Drittbibliotheken. Keine Repository-Flächenrecherche durchgeführt.*
