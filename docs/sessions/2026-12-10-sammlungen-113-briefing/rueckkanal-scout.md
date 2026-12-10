# Rohoutput scout — Rückkanal ROADMAP #113 (2026-12-10)

> **Archivierungsvermerk des Planers:** Ungekürzte Endfassung des scout-Laufs. Einzige Anmerkung: Im Abschnitt
> S1 ist ein einzelnes nicht-deutschsprachiges Wort („消费iert") mitgerutscht — sinngemäß „verbraucht/
> konsumiert"; Inhalt unverändert gelassen.

## Kernthesen

Das gebaute Fundament ist überraschend tragfähig für drei Klassen von Erweiterungen: (1) **KI-Artwork-Pipeline** (#110) hat eine echte, code-seitig vorbereitete Andockstelle — aber es fehlt ein Metadata-Layer pro Artwork und ein Batch-Trigger, ohne die #110 in einer Sackgasse landet. (2) **Jellyfin-Adapter** ist realistischer als das Briefing suggeriert — die Emby- und Jellyfin-APIs sind zu ~85 % identisch, und der `/emby/`-Prefix ist die einzige systematische Hürde. (3) **Sync-Audit** lässt sich als dünner Ring-Buffer ohne neue Infrastruktur aufspannen — die Daten sind im Pending-Store und den State-Revisionen bereits vorhanden, nur die Persistenz nach Abschluss fehlt.

Die Sub-Protocol/Factory/NullConnector-Architektur ist **nicht tot**, aber sie wird es, wenn nicht bald ein zweiter Connector (Jellyfin) sie validiert. Die `CollectionMediaServerConnector`-Protocol-Erweiterung mit `import_collection`/`push_artwork`/`resolve_item` ist exakt die richtige Schnittstelle — sie muss nur konsumiert werden.

---

## Chancenliste

### 1. Artwork-Metadaten-Layer für #110 [MVP-tauglich]

**Nutzen:** Hoch — ohne diese Weiche kann #110 zwar Bytes nach `data/collections/artwork/<uuid>_cover.jpg` schreiben, aber weder Herkunft (KI-Prompt, Modell, Seed), Lizenzstatus noch Erstellungszeitpunkt nachvollziehen. Die `push_collection_artwork_best_effort()`-Funktion prüft bereits via `is_artwork_bytes_superseded()` und `was_artwork_deleted()` korrekt auf Staleness — aber sie kennt nur „Datei existiert" oder „wurde gelöscht", nicht „wurde von KI generiert am X mit Prompt Y".

**Aufwand:** Gering — ein optionales `data/collections/artwork/<uuid>_<typ>.meta.json` (Sidecar-Datei, nicht im Profil!), befüllt von `process_and_save_artwork_bytes()` mit `{source: "ki"|"upload"|"emby_import", prompt, model, seed, created_at}`. Kein Schema-Zwang im Profil, kein Migrationsschritt, kein neues Feld in `collections.json`.

**Konkrete Umsetzung:** `collection_artwork.py` um drei Parameter in `process_and_save_artwork_bytes()` erweitern (`source`, `metadata: dict | None`), die beim Speichern die Sidecar-Datei atomar mitwrite. `save_uploaded_collection_artwork()` setzt `source="upload"`, der Emby-Import-Pfad setzt `source="emby_import"`, und #110 setzt `source="ki"` mit Prompt/Modell/Seed. Frontend kann die Metadaten optional als Badge anzeigen („KI · DALL-E · 2026-12-15").

**Was fehlt ohne diesen Layer:** #110 funktioniert technisch, aber Alex kann später nicht mehr nachvollziehen, welches Cover KI-generiert vs. manuell hochgeladen vs. aus Emby importiert wurde — und bei Regeneration keine Entscheidung auf Basis von Prompt/Versuchsnummer treffen.

### 2. Batch-Trigger „Alle ohne Cover" [MVP-tauglich]

**Nutzen:** Mittel bis hoch — sobald #110 existiert, ist der naheliegende Anwendungsfall: „Zeige mir alle Sammlungen ohne Cover und generiere für alle eins." Die Einzel-Andockung via `push_collection_artwork_best_effort()` pro Profil ist bereits da, aber es gibt keinen Endpoint, der eine Liste von Profil-IDs entgegennimmt und sequenziell abarbeitet.

**Aufwand:** Gering — ein `POST /api/collections/artwork/batch-generate` mit `{profile_ids: [...], source: "ki"}` als dünner Wrapper über die bestehende `push_collection_artwork_best_effort()`-Logik. Kein neuer Lock, kein neues Datenmodell, nur ein API-Endpoint + Frontend-Button im Sammlungs-Panel (Filter „ohne Cover" + „Für alle generieren").

**Alternative für später:** Ein `GET /api/collections?filter=no_cover` als read-only Vorstufe — das ist noch einfacher und könnte schon jetzt gebaut werden, ohne #110 abzuwarten.

### 3. Jellyfin-Adapter durch Prefix-Konfiguration [MVP-tauglich]

**Nutzen:** Mittel — Alex nutzt aktuell Emby, aber die `media_server`-Einstellung lässt bereits `"jellyfin"` zu (Factory `emby_connector.py:973`), und das Projekt hat in `artwork_validators.py` bereits Jellyfin-Erkennung. Wenn Alex jemals zu Jellyfin wechselt (Open-Source-Fork von Emby, sehr verbreitet im Selbsthoster-Umfeld), wäre ein Adapter sofort nutzbar.

**Aufwand:** Überraschend gering — konkrete Analyse der Hardcoded-Stellen:

| Stelle | Emby | Jellyfin | Änderung |
|---|---|---|---|
| `emby_client.py:340` | `X-Emby-Token` Header | `X-Emby-Token` (identisch!) | keine |
| `emby_connector.py:188` | `/emby/System/Info` | `/System/Info` | Prefix weg |
| `emby_connector.py:202` | `/emby/Library/VirtualFolders` | `/Library/VirtualFolders` | Prefix weg |
| `emby_connector.py:244` | `/emby/Users` | `/Users` | Prefix weg |
| `emby_connector.py:264` | `/emby/Library/Media/Updated` | `/Library/Media/Updated` | Prefix weg |
| `emby_connector.py:269` | `/emby/Items` | `/Items` | Prefix weg |
| `emby_connector.py:370` | `/emby/Collections` | `/Collections` | Prefix weg |
| `emby_connector.py:389` | `/emby/Items/{id}` (POST) | `/Items/{id}` (POST) | Prefix weg |

**Erkenntnis:** Jellyfin hat dieselbe REST-API wie Emby, nur **ohne** den `/emby`-Prefix. Der `EmbyClient` baut die Ziel-URL als `base_path + "/" + endpoint` — wenn man den `/emby`-Prefix aus den Connector-Endpunkten in ein konfigurierbares Attribut `self._api_prefix` extrahiert (`"/emby"` für Emby, `""` für Jellyfin), ist der gesamte Connector wiederverwendbar.

**Konkrete Umsetzung:** (a) `EmbyConnector.__init__()` bekommt einen `api_prefix="/emby"` Parameter. (b) Alle `f"/emby/..."`-Strings werden zu `f"{self._api_prefix}/..."`. (c) `get_media_server_connector()` instanziiert für `media_server == "jellyfin"` einen `EmbyConnector` mit `api_prefix=""` (oder eine `JellyfinConnector(EmbyConnector)` Subklasse mit `connector_id = "jellyfin"` und `api_prefix = ""`). (d) `is_emby_connector_active()` wird zu `is_media_server_connector_active()`.

**Zusätzliche Jellyfin-Abweichungen (klein):** `Users`-Endpunkt liefert in Jellyfin kein `Policy.IsAdministrator` — stattdessen muss der erste Benutzer genommen werden. `_get_admin_user_id()` braucht eine Jellyfin-weiche Fallunterscheidung. Das war's dann aber auch.

**Realistischer Aufwand:** 1–2 Tage (Refactoring des Prefix + 2–3 Tests + Factory-Anpassung). Kein neues Modul nötig.

### 4. Sync-Audit als Ring-Buffer [MVP-tauglich]

**Nutzen:** Mittel — Alex will wissen, was beim letzten „Jetzt mit Emby abgleichen" passiert ist. Aktuell liefert `sync_all()` einen Report `{synced, pending, conflict, failed[]}`, aber der ist flüchtig (nur im HTTP-Response). Eine „Letzte 20 Aktionen"-Ansicht gibt Transparenz ohne neuen Daemon.

**Aufwand:** Gering — die Daten sind vorhanden:

- **Pending-Store** hat `created_at`, `attempts`, `last_error`, `revision` pro Eintrag
- **Profil-State** hat `sync_state`, `connector_hint`, `updated_at`
- **`sync_all()`** iteriert bereits alle Profile und kennt Outcome pro Eintrag

**Konkrete Umsetzung:** Eine neue Funktion `record_sync_audit(report: dict)` in `emby_pending.py` (oder einem neuen `emby_audit.py`), die nach jedem `sync_all()`-Lauf einen Eintrag in `data/emby_audit.json` hängt: `{timestamp, synced, pending, conflict, failed_count, failed_profiles: [...], duration_seconds}`. Ring-Buffer auf 50 Einträge begrenzt (atomar unter `_pending_lock`). Ein `GET /api/collections/emby/audit` liefert die letzten N Einträge. Frontend: ausklappbares Panel unter dem Sync-Button.

**Was NICHT nötig ist:** Keine neue Datenbank, kein neues Modul-Konzept, keine Events/Streams. Einfaches JSON-Append mit Cap.

**Erweiterung später:** Pro-Profil-Audit (`sync_state`-Übergänge mit Zeitstempel) — dafür reicht der bestehende `updated_at`-Zeitstempel im Profil + eine separate `state_history: [{state, at, hint}]`-Liste (max. 10 Einträge) im Profil-JSON.

### 5. Bestands-Import: Dubletten-Erkennung & freier Index [spinnig — aber mit Substanz]

**Nutzen:** Gering bis mittel — der `preview_import()` klassifiziert bereits BoxSets als `new/linked/conflict`. Zwei Erweiterungen liegen nahe:

**(a) Doppelte BoxSets erkennen:** Wenn Emby zwei BoxSets mit gleichem Namen hat (passiert bei versehentlichem Doppel-Import), zeigt `preview_import()` beide als `new` oder `linked` an — ohne Hinweis auf die Dublette. Ein einfacher `name.casefold()`-Dedup-Check im Preview-Report (z. B. `duplicate_names: ["Star Trek Collection"]`) wäre ein 10-Zeiler und spart Alex Verwirrung.

**(b) Freier Medien-Index (Filme ohne Sammlung):** `_fetch_library_media_items()` holt bereits alle Filme/Serien. Eine `GET /api/collections/emby/orphans` könnte Filme zeigen, die in Emby existieren, aber in keinem lokalen Profil verlinkt sind — nützlich für „Was hat Emby, das ich nicht kuratiere?" Das ist allerdings eher ein „nice to have" und hat keinen klaren Aktions-Output (was soll Alex mit der Information machen?).

**Aufwand:** (a) trivial (30 min), (b) mittel (2–3 h für Endpoint + Frontend-Filter + sinnvolle Darstellung).

**Empfehlung:** (a) als kostenlosen Mitnahme-Patch beim nächsten Jellyfin- oder Import-Refactoring. (b) erst, wenn Alex konkret nach „Was ist in Emby aber nicht in einer Sammlung?" fragt.

### 6. Protocol-Weichen aktiv halten [MVP-tauglich, aber niedrigprior]

**Nutzen:** Die `CollectionMediaServerConnector`-Protocol-Erweiterung und der `NullMediaServerConnector` sind korrekt gebaut, aber ungetestet im Ernstfall. Der NullConnector wird nur instanziiert, wenn Emby deaktiviert ist — dann liefert er `{ok: false, skipped: true}` und das war's.

**Konkrete Mini-Maßnahme:** Ein einziger Test, der `get_media_server_connector()` mit `media_server="jellyfin"` aufruft und `isinstance(result, NullMediaServerConnector)` + `result.connector_id == "jellyfin"` prüft. Das validiert, dass die Factory-Weiche funktioniert und der NullConnector die richtige `connector_id` trägt. 10 Zeilen Testcode, verhindert Regression.

**Was NICHT nötig ist:** Kein abstraktes Connector-Registry-Framework, kein Plugin-System. Die Factory-Funktion reicht völlig.

---

## Verworrenes / Sackgassen

### S1. Plex NFO Agent / X-Plex-Token [Sackgasse]

**Warum abzuraten:** (a) Alex nutzt Emby, kein Plex — der Briefing hat Plex explizit auf die „Nie"-Liste gesetzt. (b) Plex hat eine fundamental andere API (XML-basiert, `X-Plex-Token` Header, eigene Collection-Semantik mit `Playlist`-Typ statt `BoxSet`, kein direktes Äquivalent zu `POST /emby/Collections`). (c) Der Aufwand für einen Plex-Connector wäre 3–4× höher als Jellyfin (neues HTTP-Client-Paradigma, XML-Parsing, andere Auth). (d) Die Protocol-Weichen in `collections.py` sind bereit, aber das heißt nicht, dass sie消费iert werden müssen.

**Empfehlung:** In der ROADMAP als „verworfen" markieren, nicht als „offen". Wenn Alex jemals zu Plex wechselt, ist das ein eigenes Großprojekt — kein Nebenbei-Adapter.

### S2. Voll-bidirektionale Sync [Sackgasse]

**Warum abzuraten:** Das Briefing hat das explizit auf die „Nie"-Liste gesetzt, und die Begründung ist stichhaltig: Emby-seitige Änderungen (Manual-Edits, Auto-Collections, Plugin-generierte Metadaten) würden ein lokales Desired-State-Modell untergraben. Der Pending-Store ist ein **Push-Queue** (lokal → Emby), kein Bidirectional-Sync-Protokoll. Jeder Versuch, Embys Zustand als Quelle zu nutzen, kollidiert mit der „lokale Profile führend"-Invariante.

### S3. Auto-Retry-Daemon [Sackgasse]

**Warum abzuraten:** Ebenfalls „Nie"-Liste. Der manuelle „Jetzt mit Emby abgleichen"-Button + Pending-Store ist das bewusste Design für einen Solo-Kurator. Ein Daemon würde Komplexität (Cron, Health-Check, Abbruch-Semantik) hinzufügen, die Alex nicht braucht.

### S4. Artwork-Registry-Datenbank [Sackgasse]

**Warum abzuraten:** Die Sidecar-`.meta.json`-Datei (Chance #1) ist einfacher und robuster als eine zentrale Registry. Dateien sind die Quelle — dieser #113-Grundsatz sollte nicht durch eine zweite Persistenzschicht verwässert werden.

---

## Top-3-Empfehlung für die ROADMAP

**Priorisiert nach Nutzen/Aufwand und logischer Bauordnung:**

### Platz 1: Artwork-Metadaten-Layer (Chance #1) — JETZT als Teil von #110

**Begründung:** Das ist die einzige Weiche, die **vor** #110 gebaut sein muss, damit #110 sauber andocken kann. Ohne Sidecar-Metadaten kann #110 zwar Cover generieren, aber Alex verliert sofort die Herkunftsinformation. Aufwand: < 1 Tag. Die `process_and_save_artwork_bytes()`-Signatur muss nur um optionale Parameter erweitert werden — kein Breaking Change, keine Migration.

**Empfehlung:** Als ersten PR von #110 einplanen, bevor die KI-Generierung gebaut wird.

### Platz 2: Jellyfin-Adapter durch Prefix-Refactoring (Chance #3) — Nächster eigener ROADMAP-Punkt

**Begründung:** Überraschend niedriger Aufwand (1–2 Tage), validiert die Protocol-Weichen, die sonst zu toter Architektur verkommen, und öffnet die Tür für die wachsende Jellyfin-Community im Selbsthoster-Umfeld. Das Prefix-Refactoring verbessert auch die Emby-Code-Qualität (weniger Hardcoding).

**Empfehlung:** Als eigener ROADMAP-Punkt nach #110 (z. B. #116 oder #117). Nicht mit #110 vermischen.

### Platz 3: Sync-Audit Ring-Buffer (Chance #4) — Leichter Nachzügler zu #113

**Begründung:** Kann als kleiner Follow-up-PR zu #113 gebaut werden, solange die Logik noch frisch im Kopf ist. 50-Zeilen-Funktion + 20-Zeilen-Endpoint + einfaches Frontend-Panel. Gibt Alex sofort Transparenz über das Sync-Verhalten, ohne neue Infrastruktur.

**Empfehlung:** Als „#113b Nachzug" oder direkt als Teil des #113-Merge, wenn noch Zeit im Gate-Lauf ist. Alternativ: Eigener kleiner ROADMAP-Punkt.

---

## Offener Informationsbedarf

1. **Embys Base64-Body-Limit für Bilder:** Das Briefing nennt es als „Live-NAS-Testpunkt" — ist das bereits verifiziert? Falls Emby bei > ~15 MB Base64-Body ablehnt, muss die `reencode_artwork_to_jpeg()`-Quality-Schraube (`-q:v`) dokumentiert werden.
2. **Jellyfin-API-Identität im Detail:** Die `/emby/`-Prefix-Analyse oben basiert auf der bekannten API-Kompatibilität. Ob Embys `Policy.IsAdministrator`-Feld in Jellyfin wirklich fehlt oder nur anders heißt, müsste gegen eine Jellyfin-Instanz verifiziert werden (nicht gegen Emby-Code lesbar).
3. **Alex' Wechselwahrscheinlichkeit zu Jellyfin:** Lohnt der Adapter-Aufwand nur, wenn Alex konkret plant? Sonst wäre es Speculative Building — nicht falsch, aber priorisierbar.
