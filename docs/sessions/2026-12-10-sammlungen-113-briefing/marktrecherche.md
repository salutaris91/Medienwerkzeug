# Verifiziertes Markt-, Emby-4.8/4.9-API- & UX-Dossier — `ROADMAP #113`: Sammlungen Stufe 2 (Emby-Anbindung, Bestands-Import & Sammlungs-Cover)

> **Hinweis zur Datenherkunft:** Alle externen Fakten wurden am `2026-12-10` aus Primärquellen (Emby Server 4.8/4.9 REST-API-Spezifikation `CollectionService`, `ItemsService`, `ItemUpdateService`, `ImageService`, `LibraryService`, `LibraryStructureService`, offizielles Emby-NFO-Plugin `MediaBrowser/NfoMetadata`, Vergleichslösungen sowie *Modern Web Guidance* `dialog`/`forms`) destilliert und paraphrasiert. Externe Inhalte gelten strikt als ungeprüfte Datenbasis (keine Roh-Dumps, keine Dritt-Screenshots im Repository).

---

## 1. Live-Befunde von Alex' NAS (`nas-ts`, verifiziert im `#112`-Handtest am 2026-12-10)

1. **Aktives NFO-Rückschreiben (`BaseNfoSaver`):** Alex' Emby schreibt NFO-Dateien aktiv zurück (inkl. `<dateadded>`, `<fileinfo>`) und **bewahrt dabei alle vom Medienwerkzeug geschriebenen `<set>`-Blöcke unverändert**. Manuell in Emby gepflegte Sammlungen stehen bereits als `<set><name>…</name></set>` in Bestands-NFOs.
2. **Realer Sammlungs-Bestand in Emby auf `nas-ts`:** Mindestens `Doku - Checker Tobi`, `Doku - Entdeckung der Welt (ÖR)`, `Doku - Es war einmal...` (Serie!), `Weihnachten` sowie aus dem `#112`-Handtest die neuen 1-Titel-NFO-Sets `Doku - Afrika` und `Doku - Tiere`.
3. **Verifizierte NFO-Grenze:** Neue 1-Titel-Sammlungen ohne `tmdbcolid` legt Emby per reinem NFO-Scan wegen `MinCollectionItems = 2` nicht als sichtbare BoxSet-Kachel an; Serien-Sammlungen, Sammlungs-Beschreibungen (`Overview`) und Sammlungs-Artwork (`Primary` 2:3 / `Backdrop` 16:9) erfordern zwingend die Emby-REST-API.
4. **Container- & Pfad-Realität auf `nas-ts`:** Das Medienwerkzeug läuft im eigenen Docker-Container (`MW_RUNTIME=docker`, Medien-Mount `/media`). Innerhalb des Containers zeigt `localhost`/`127.0.0.1` auf den Medienwerkzeug-Container selbst — Emby wird daher über die private LAN- oder Tailscale-Adresse des NAS angesprochen (z. B. `http://192.168.x.x:8096`). Da Emby die Medien intern unter einem abweichenden Host-Pfad sehen kann (z. B. `/volume1/media/...` statt `/media/...`), ist eine **optionale Pfad-Präfix-Übersetzung** (`lokaler Medienwerkzeug-Pfad ↔ Emby-Server-Pfad`) plus Anzeige der von Emby gemeldeten Bibliotheks-Wurzelpfade beim Verbindungstest erforderlich.

---

## 2. Verifizierte Emby 4.8 / 4.9 REST-API-Verträge

*(Hinweis: Emby akzeptiert Routen sowohl mit als auch ohne `/emby`-Präfix; Kanonischer Standard mit Reverse-Proxy-/Subpfad-Toleranz ist `<base_url>/emby/...` bzw. Normalisierung eines bereits auf `/emby` endenden Basis-Pfads.)*

1. **Authentifizierung:**
   - Ausschließlich Request-Header `X-Emby-Token: <EMBY_API_KEY>` (niemals Query-Parameter `?api_key=...`, damit kein Token in Fehlertexten, Browser-Historien oder Proxy-Logs auftaucht).
2. **Verbindungstest & Bibliotheks-Pfaderkennung (`health_check`):**
   - `GET /emby/System/Info` → liefert `{"ServerName": "...", "Version": "4.8...", "Id": "..."}` (erfordert gültigen `X-Emby-Token`; `401`/`403` = Token ungültig oder fehlende Admin-Berechtigung).
   - `GET /emby/Library/VirtualFolders` → liefert Liste der Bibliotheken inkl. `Name`, `CollectionType` (`movies`, `tvshows`, `boxsets`, …) und `Locations: ["/pfad/in/emby/Filme", ...]`. Damit kann der Verbindungstest in den Einstellungen Alex direkt die echten Emby-Bibliothekspfade anzeigen, sodass ein abweichendes Pfad-Präfix zu `/media` sofort erkennbar ist.
3. **Bestehende Sammlungen für den Bestands-Import abrufen:**
   - `GET /emby/Items?Recursive=true&IncludeItemTypes=BoxSet&Fields=Overview,ProviderIds,ImageTags,ChildCount` → liefert `{"Items": [{"Id": "...", "Name": "...", "Type": "BoxSet", "Overview": "...", "ProviderIds": {"Tmdb": "..."}, "ImageTags": {"Primary": "..."}, "BackdropImageTags": ["..."]}, ...]}`.
   - Mitglieder einer Sammlung abrufen: `GET /emby/Items?ParentId={CollectionId}&Fields=Path,ProviderIds` → liefert die zugeordneten `Movie`-/`Series`-Items inkl. Emby-`Path`, der über die umgekehrte Pfad-Präfix-Übersetzung (`Emby-Pfad → lokaler /media-Pfad`) auf die kanonische lokale Film-NFO bzw. `tvshow.nfo` abgebildet werden kann (sofern die NFO lokal erreichbar ist).
   - Vorhandenes Sammlungs-Bild aus Emby lesen (optional beim Bestands-Import): `GET /emby/Items/{CollectionId}/Images/Primary` bzw. `/Images/Backdrop/0` liefert die Bildbytes (`image/jpeg` / `image/png`), die durch dieselbe Größen-/Magic-Bytes-/`ffmpeg`-Re-Encode-Pipeline lokal als Profil-Vorschau übernommen werden können.
4. **Medien-Item in Emby auflösen (für Zuweisung): `emby_item_id` strikt flüchtig / per Pfad + ProviderIds:**
   - `GET /emby/Items?Recursive=true&IncludeItemTypes=Movie,Series&Fields=Path,ProviderIds` (gefiltert z. B. über `SearchTerm=<titel>` oder Pfad-/Bibliotheks-Abfrage, mit exaktem Abgleich des normalisierten Emby-Zielpfads: bei Filmen/Einzeldokus Videodatei- oder Filmordner-Pfad im selben Ordner wie `nfo_path`; bei Serien der Serienordner `os.path.dirname(tvshow_nfo_path)`).
   - **Scan-Trigger nach NAS-Transfer:** `POST /emby/Library/Media/Updated` mit JSON-Body `{"Updates": [{"Path": "<emby_pfad>", "UpdateType": "Created"}]}` (`204 No Content`) stößt Embys Echtzeit-Monitor gezielt für den neuen Ordner an, ohne einen teuren Vollscan aller Bibliotheken auszulösen. Kennt Emby das Item unmittelbar danach noch nicht, übernimmt `data/emby_pending.json` die Zuweisung verlustfrei für den späteren Abgleich.
5. **Sammlung anlegen (`MinCollectionItems=2`-Bypass ab 0 oder 1 Titel!) & Mitglieder pflegen:**
   - **Anlegen:** `POST /emby/Collections?Name=<url_encoded_name>` (optional `&Ids=<item_id1>,<item_id2>`) → liefert `CollectionCreationResult` `{"Id": "<collection_id>"}`. Funktioniert auch ab 1 Medium (oder leer vorab) und über Bibliothekstypen hinweg (Spielfilm + Einzeldoku + Serie gemeinsam in einem `BoxSet`).
   - **Mitglieder hinzufügen / entfernen:**
     - `POST /emby/Collections/{CollectionId}/Items?Ids={ItemId1},{ItemId2}` (`204 No Content`)
     - `DELETE /emby/Collections/{CollectionId}/Items?Ids={ItemId1},{ItemId2}` (`204 No Content`)
6. **Sammlungs-Name, `Overview` & `ProviderIds.Tmdb` aktualisieren (`BaseItemDto`-Falle vermeiden!):**
   - Embys `ItemUpdateService` (`POST /emby/Items/{CollectionId}`) erwartet ein **vollständiges `BaseItemDto`**. Ein Teil-JSON löscht fehlende Felder oder wirft in `.NET` `ArgumentNullException` auf `null`-Listen/Dicts.
   - **Sicheres Muster (`GET + Merge + POST`):**
     1. Admin-User-ID ermitteln (`GET /emby/Users` → erster User mit `Policy.IsAdministrator == True`, gecacht im Connector) und volles DTO laden via `GET /emby/Users/{UserId}/Items/{CollectionId}` (Fallback `GET /emby/Items?Ids={CollectionId}&Fields=Overview,ProviderIds,Genres,Tags,TagItems,LockedFields,Studios,People`).
     2. Prüfen, dass `dto.get("Type") == "BoxSet"` (Schutz gegen veraltete/vertauschte `emby_id`!).
     3. Nur `dto["Name"] = profile["name"]`, `dto["Overview"] = profile["description"]` und (falls gesetzt) `dto.setdefault("ProviderIds", {})["Tmdb"] = profile["tmdb_collection_id"]` mergen; Pflicht-Container (`ProviderIds`, `Genres`, `Tags`, `TagItems`, `LockedFields`, `Studios`, `People`) als `{}` bzw. `[]` absichern, falls `None`.
     4. `POST /emby/Items/{CollectionId}` mit `Content-Type: application/json` (`204 No Content`).
7. **Sammlungs-Löschung in Emby (Sicherheits-Invariante gegen versehentliches Medien-Löschen!):**
   - `DELETE /emby/Items/{Id}` löscht in Emby ein Item. Für ein `BoxSet` wird nur der Sammlungs-Container entfernt (Mitglieds-Filme/-Serien bleiben erhalten), **aber** falls `emby_id` durch einen DB-Reindex jemals auf ein `Movie` oder eine `Series` zeigen sollte, wäre ein blindes `DELETE /emby/Items/{Id}` katastrophal!
   - **Harte Sicherheitsregel:** Vor jedem `DELETE /emby/Items/{CollectionId}` **zwingend** per `GET` verifizieren, dass das Ziel-Item existiert und `Type == "BoxSet"` besitzt; andernfalls `DELETE` hart verweigern (`409`/Konflikt-Log) und niemals Medien-Items löschen. Zudem im Lösch-Dialog klare Wahlmöglichkeit bzw. sauberes Verhalten definieren (ob das BoxSet in Emby mitgelöscht oder nur lokal entkoppelt wird).
8. **Sammlungs-Cover (`Primary` 2:3) & Hintergrund (`Backdrop` 16:9) hochladen / löschen:**
   - **Upload:** `POST /emby/Items/{CollectionId}/Images/Primary` bzw. `POST /emby/Items/{CollectionId}/Images/Backdrop` mit Header `Content-Type: image/jpeg` und **rohem Base64-ASCII-String der JPEG-Bytes als Request-Body** (`base64.b64encode(jpeg_bytes)` — **ohne** `data:image/jpeg;base64,`-Präfix und **ohne** JSON-Wrapper!), Antwort `204 No Content`.
   - **Löschen:** `DELETE /emby/Items/{CollectionId}/Images/Primary` bzw. `DELETE /emby/Items/{CollectionId}/Images/Backdrop/0` (`204 No Content`).

---

## 3. Vergleichslösungen & UX-Leitplanken (*Table Stakes* vs. *Bloat*)

1. **Radarr / Sonarr (*Media Management / Download Client Connection Test*):**
   - Bewährtes Einstellungs-Pattern: URL + maskierter API-Key + optionales Remote-Path-Mapping + expliziter Button **„Verbindung testen“**, der sofort Servername, Version und erkannte Server-Bibliothekspfade anzeigt, noch bevor der Nutzer speichert.
2. **tinyMediaManager v5 & Kometa:**
   - *Übernehmen (Table Stakes):* Lokale Persistenz von Sammlungs-Poster (`2:3`) und Sammlungs-Backdrop (`16:9`) direkt beim Sammlungs-Profil (unter `data/collections/artwork/`), damit Cover auch dann erhalten und als Vorschau sichtbar bleiben, wenn Emby gerade offline/ausstehend ist — plus 1-Klick-Push an Emby.
   - *Verwerfen (Bloat):* YAML-Regelwerke, Poster-Overlay-Balken, automatischer Zwei-Wege-Hintergrund-Daemon, eigener Bild-Cropper im Browser (Emby skaliert/zentriert `Primary`/`Backdrop` selbst; `ffmpeg`-Re-Encode auf sauberes JPEG genügt).
3. **Import-Konfliktdialog (*Advocatus*-Leitplanke aus `#112`):**
   - Beim Klick auf **„Aus Emby importieren…“** im Verwaltungs-Dialog (`#collections-manage-dialog`) lädt das Backend zunächst eine **schreibfreie Vorschau** aller Emby-`BoxSet`s und klassifiziert jeden Eintrag gegen die lokalen Profile:
     - `new` (*Neu* — existiert lokal noch nicht → standardmäßig zum Import angehakt),
     - `linked` (*Bereits verknüpft* — `emby_id` stimmt bereits überein → optional Metadaten/Mitglieder aktualisieren oder überspringen),
     - `conflict` (*Namenskonflikt* — lokales Profil mit gleichem Namen `casefold` oder gleicher `tmdb_collection_id` ohne `emby_id`, z. B. wenn Alex lokal schon `Weihnachten` angelegt hat → bewusste Auswahl: *„Mit lokalem Profil verknüpfen (lokale Felder behalten, Emby-ID & fehlende Beschreibung/Cover ergänzen)“* vs. *„Überspringen“*, niemals stilles Überschreiben).
4. **Modern Web Guidance (`dialog` & `forms`) & 5-Theme-Designsystem:**
   - Ausschließlich natives `<dialog aria-labelledby="...">` + `.showModal()`, **kein** redundantes `role="dialog"` / `aria-modal`, Scroll-Containment über `dialog:modal { overscroll-behavior: contain; }` (bereits in `gui/static/style.css` etabliert), **kein** `window.confirm()` / `window.alert()`.
   - Datei-Upload für Cover (`2:3`) & Hintergrund (`16:9`) mit klarem `<label>`, Dateigrößen-/Format-Hinweis (`JPEG, PNG oder WebP bis 15 MB`), sofortiger Vorschau, Entfernen-Button und ehrlichen Status-Badges (`Lokal · NFO`, `Ausstehend`, `Synchronisiert`, `Konflikt`) mit WCAG-AA-Kontrast (`>= 4,5:1` Text, `>= 3:1` `:focus-visible`) über alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`).

---

## 4. Bibliotheken & Lizenzen

- **0 neue Drittbibliotheken erforderlich:**
  - Netzwerk & DNS-Rebinding-sicheres Socket-Pinning: Python-Standardbibliothek (`http.client`, `socket`, `ssl`, `ipaddress`, `urllib.parse`, `base64` — `PSF`-Lizenz).
  - Bildprüfung & Re-Encoding: bestehende Helfer `decode_and_validate_uploaded_image` / `_validate_image_bytes_for_reencode` (`gui/mw_metadata.py`) + `reencode_artwork_to_jpeg` via `ffmpeg` (`gui/core/media.py`).
  - Atomare JSON-Persistenz: `read_json_file` / `write_json_file` / `save_env_keys` / `mask_credential` (`gui/core/persistence.py`).
  - Icons: bestehende inline-`lucide`-SVGs (ISC-Lizenz, bereits im Projekt).
