# Verifiziertes Markt-, Emby- & UX-Dossier — `ROADMAP #112`: Sammlungen & Sammlungs-Profile für Film, Einzeldoku und Serie

> **Hinweis zur Datenherkunft:** Alle externen Fakten wurden am `2026-12-10` aus Primärquellen (offizielles Emby-Repository `MediaBrowser/NfoMetadata` Stand `2026-12-05`, Emby-REST-API-Dokumentation für Emby 4.8/4.9, Vergleichsprodukte sowie *Modern Web Guidance*) destilliert und paraphrasiert. Keine ungeprüften Roh-Dumps, keine Dritt-Screenshots im Repository.

---

## 1. Verifizierte Emby-Architektur (Emby Server 4.8 / 4.9 & `MediaBrowser/NfoMetadata` v1.0.88+, Commit `2026-12-05`)

Die Vorab-Prüfung direkt am aktuellen C#-Quellcode von Embys offiziellem NFO-Plugin (`https://github.com/MediaBrowser/NfoMetadata`, Dateien `Parsers/BaseNfoParser.cs`, `Parsers/SeriesNfoParser.cs`, `Parsers/CollectionNfoParser.cs`, `Savers/BaseNfoSaver.cs`, `Savers/CollectionNfoSaver.cs`) zeigt ein differenzierteres Bild als pauschale Foren-Aussagen:

1. **Was die NFO-Ebene (`<set>`) in Emby wirklich tut — und wo sie hart endet:**
   - **Gemeinsamer Basis-Parser (`BaseNfoParser.cs` Z. 780–818):** `case "set":` sitzt in `BaseNfoParser<T>`, wovon sowohl `MovieNfoParser` als auch `SeriesNfoParser` (`SeriesNfoParser.cs` Z. 15, Z. 90 `base.FetchDataFromXmlNode`) erben. Emby liest dabei entweder einfachen Text (`<set>Name</set>`) oder verschachteltes XML (`<set tmdbcolid="..."><name>Name</name></set>`) und ruft `item.AddCollection(linkedItemInfo)` auf. Ebenso schreibt `BaseNfoSaver.cs` (Z. 805–833) für alle bekannten Sammlungen eines Items `<set [tmdbcolid="..."]><name>…</name></set>` in Film-NFOs **und** `tvshow.nfo` zurück (auch mehrere `<set>`-Blöcke pro Item sind möglich, d. h. Mehrfach-Sammlungszugehörigkeit wird unterstützt!).
   - **Harte Grenze A — `<overview>` im Item-`<set>` wird von Emby verworfen (`ParseSetXml`, `BaseNfoParser.cs` Z. 1287–1338):** In `ParseSetXml` liest `switch (reader.Name)` **ausschließlich** `case "name":` aus; jedes andere Kind-Element (wie `<overview>…</overview>`) wird per `await reader.SkipAsync()` still ignoriert! Eine Sammlungs-Beschreibung lässt sich in Emby **nicht** über `<movie>`- oder `<tvshow>`-NFOs setzen.
   - **Harte Grenze B — Bibliotheks-Optionen `ImportCollections` & `MinCollectionItems`:** Ob Emby aus geparsten `<set>`-Knoten beim Bibliotheksscan automatisch ein Sammlungs-Objekt (`BoxSet`) erzeugt, hängt an den Bibliotheks-Optionen `ImportCollections` (*„Sammlungsinformationen importieren“*) und `MinCollectionItems` (Standard: `2`). In der Emby-Oberfläche (4.8/4.9) sind diese Auto-Collection-Schalter nativ auf **Film-Bibliotheken** ausgelegt (nicht als Standard-UI-Option in TV-Serien-Bibliotheken), und bei `MinCollectionItems = 2` entsteht über NFO allein bei einer **neu angelegten Sammlung mit erst 1 Titel** noch gar keine sichtbare Sammlung in Emby.
   - **Harte Grenze C — Sammlungs-Metadaten & Sammlungs-Artwork liegen zentral im Emby-Server (`CollectionNfoSaver.cs` Z. 28–48):** Emby speichert das `BoxSet` selbst **nicht** in den Film-/Serien-Ordnern auf dem NAS, sondern intern im Emby-Metadatenpfad (`metadata/collections/<Collection>/collection.nfo` mit Root `<collection>` und `<displayorder>`, plus `poster.jpg` / `fanart.jpg` bzw. Datenbank).

2. **Emby REST API für Sammlungen & Sammlungs-Artwork (Emby 4.8 / 4.9):**
   - **Authentifizierung:** Header `X-Emby-Token: <API_KEY>` (bevorzugt gegenüber Query-Parameter `?api_key=...`, damit der Key nicht in URL-/Reverse-Proxy-Logs landet). Ein globaler API-Key wird im Emby-Dashboard unter *Erweitert → API-Schlüssel* erzeugt.
   - **Bestehende Sammlungen abfragen:** `GET /emby/Items?Recursive=true&IncludeItemTypes=BoxSet&Fields=Overview,ProviderIds,ImageTags` liefert alle vorhandenen Emby-Sammlungen inkl. `Id`, `Name`, `Overview` und Bild-Status.
   - **Medien-Item in Emby finden (für Zuweisung nach NAS-Transfer):** `GET /emby/Items?Recursive=true&IncludeItemTypes=Movie,Series&Fields=Path,ProviderIds` (oder gezielte Suche über `SearchTerm` / `AnyProviderIdEquals` + exakter Pfad-/Ordnerabgleich). *Wichtige Timing-Realität:* Direkt nach dem Kopieren eines neuen Films/einer neuen Serie aufs NAS kennt Emby das Item erst, nachdem Embys Echtzeit-Ordnerüberwachung (`inotify`) oder ein gezielter Scan-Trigger (`POST /emby/Library/Refresh` bzw. pfadbezogenes `POST /emby/Library/Media/Updated` mit `{"Updates": [{"Path": "...", "UpdateType": "Created"}]}`) durchgelaufen ist! Eine Sammlung selbst kann per `POST /emby/Collections?Name=...` (auch mit noch leerer oder später ergänzter `Ids`-Liste bzw. ab dem ersten gefundenen Item) angelegt werden.
   - **Items zu Sammlung hinzufügen / entfernen:** `POST /emby/Collections/{CollectionId}/Items?Ids={ItemId1},{ItemId2}` und `DELETE /emby/Collections/{CollectionId}/Items?Ids={ItemId}`. Unterstützt **gemischte Sammlungen** (Spielfilm + Einzeldoku + TV-/Doku-Serie gemeinsam in einem `BoxSet`), da Emby-Collections serverweit über Bibliothekstypen hinweg funktionieren.
   - **Sammlungs-Beschreibung (`Overview`) & Sortierung (`DisplayOrder`) setzen:** Über Item-Update `POST /emby/Items/{CollectionId}` (nach vorherigem `GET /emby/Users/{AdminUserId}/Items/{CollectionId}` bzw. Item-DTO-Merge, da Embys `POST /Items/{Id}` ein vollständiges `BaseItemDto` erwartet — wichtiges Emby-API-Detail gegen versehentliches Überschreiben leerer Felder!).
   - **Sammlungs-Bilder hochladen (`Primary` `2:3`, `Backdrop` `16:9`, `Logo`):** `POST /emby/Items/{CollectionId}/Images/{Type}` mit Header `Content-Type: image/jpeg` (oder `image/png`) und **Base64-kodiertem ASCII-Body** der Bildbytes (bekannte Emby-/Jellyfin-Eigenheit: Emby erwartet im Request-Body den Base64-String, nicht rohe Binärbytes; Antwort `204 No Content`).

---

## 2. Vergleichbare Praxislösungen (*Table Stakes* vs. unnötiger Ballast)

1. **tinyMediaManager v5 (*Movie Sets* Modul):**
   - *Stärke:* Lokale Vorab-Kuratierung von Filmreihen (Name, Beschreibung, eigenes Set-Artwork, TMDb-Set-Lookup) + Schreiben von `<set><name>…</name></set>` in Film-NFOs.
   - *Grenze:* Strikt auf Filme beschränkt — kann **keine Serien/Doku-Serien** und **keine gemischten Sammlungen** (Film + Doku + Serie) verwalten.
2. **Kometa (ehemals Plex Meta Manager, mit Emby/Jellyfin-Support):**
   - *Stärke:* Serverweite gemischte Sammlungen über Film- und Serien-Bibliotheken hinweg + Push von eigenem Sammlungs-Poster/-Hintergrund über die Server-API.
   - *Grenze:* Mächtige, fehleranfällige YAML-Konfigurationsdateien und Cron-Läufe — für den täglichen 1-Klick-Workflow beim Verarbeiten einzelner Medien kompletter Overkill.
3. **Radarr / Sonarr & Jellyfin/Emby Web-UI (*Add to Collection*):**
   - *Wichtigste Alltags-Lehre zu TMDb-Auto-Collections:* In Radarr/Emby führt blindes automatisches Übernehmen von TMDb `belongs_to_collection` häufig zu „Sammlungs-Müll“ (Dutzende ungewollte 1- oder 2-Film-Sammlungen für lose Fortsetzungen). Bewährt hat sich: TMDb-Sammlung (`belongs_to_collection`) höchstens als **unaufdringlichen 1-Klick-Vorschlag / Chip** anzeigen, niemals ungefragt aktivieren.
   - *Emby Web-UI Flow:* Rechtsklick / `…` → *Zur Sammlung hinzufügen* → Dropdown bestehender Sammlungen **oder** Inline-Button *„+ Neue Sammlung“* (Name eingeben, sofort zugewiesen).
4. **Abgrenzung *Table Stakes* vs. *Bloat* für das Medienwerkzeug:**
   - **Table Stakes (hoher Alltagsnutzen):**
     - Wiederverwendbare Sammlungs-Auswahl (0, 1 oder mehrere? → vom Team zu bewerten!) mit schnellem **„+ Neue Sammlung anlegen“** direkt im Verarbeitungsfluss (Film-Assistent, Doku-Assistent, Serien-Ansicht) **und** nachträglich im NFO-Agenten.
     - Zentrale Übersicht/Verwaltung der Sammlungs-Profile (umbenennen, Beschreibung, optional Cover `2:3` & Hintergrund `16:9` hinterlegen, löschen; ggf. bestehende Sammlungen vom Emby-Server importieren/synchronisieren).
     - Konsistente `<set><name>…</name></set>`-Persistenz in lokalen NFOs (damit Sammlungs-Wissen auch direkt bei den Dateien auf dem NAS liegt) **ohne** bestehende fremde NFO-Felder zu beschädigen (`patch_nfo_fields` in `gui/core/nfo_mutation.py`).
     - Wenn TMDb bei Filmen `belongs_to_collection` mitliefert: nur als optionaler Vorschlag, kein Zwang.
   - **Bloat (vermeiden):**
     - Komplexe Regel-Engines / Smart-Collections nach Genre/Jahr/Schauspieler (dafür hat Emby eigene Filter/Tags).
     - Automatische Poster-Overlay-Banner à la Kometa („4K HDR“-Balken auf Covern).

---

## 3. UI- & Web-Plattform-Leitplanken (*Modern Web Guidance* & Projekt-Designsprache)

*(Hinweis: Der Mobbin-MCP-Connector ist in dieser Umgebung mangels Bezahlplan nicht aktiv; stattdessen wurden die Projekt-UI-Konventionen aus `#101`/`#107`/`#108` und die aktuellen Guides `forms` & `dialog` aus **Modern Web Guidance** ausgewertet.)*

- **Natives `<dialog>` für neue Modals (`dialog`-Guide):** Neue Dialoge im Medienwerkzeug (wie zuletzt `<dialog id="paths-clean-dialog">` in `#107`) nutzen natives `<dialog aria-labelledby="...">` + `.showModal()` (ohne redundantes `role="dialog"` / `aria-modal`, mit `overscroll-behavior: contain`, ohne `overflow: hidden` auf `body`).
- **Auswahl-Steuerelement (`forms`-Guide):** Explizites `<label for="...">` über dem Control; für `6+` Sammlungen entweder ein klares `<select>` / durchsuchbares Auswahlfeld oder Chip-/Multi-Select-Muster plus expliziter `<button type="button">+ Neue Sammlung…</button>` (niemals Auto-Submit beim bloßen Ändern eines Dropdowns; Validierung erst bei `blur`/`submit`, Fehler beim Tippen auf `input` zurücksetzen; `textContent`/DOM-APIs statt `innerHTML` gegen XSS).
- **5-Theme-Kontrastpflicht im Medienwerkzeug:** Alle UI-Elemente und Badges müssen in allen 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`) WCAG-AA (`>= 4,5:1`) einhalten und ausschließlich semantische CSS-Tokens (`var(--bg-surface)`, `var(--bg-card)`, `var(--accent)`, etc.) nutzen.

---

## 4. Bibliotheken & Lizenzen

- **0 neue Drittbibliotheken erforderlich:**
  - HTTP-Kommunikation mit einem lokalen Emby-Server (`urllib.request` / `http.client` aus der Python-Standardbibliothek, `PSF`-Lizenz), XML-Lesen/Patchen (`xml.etree.ElementTree` + byte-schonendes `gui/core/nfo_mutation.py`, `PSF`), Bild-Validierung/Re-Encoding (`ffmpeg` + Ephemeral-Staging-Store aus `#108`) und JSON-Persistenz (`gui/core/persistence.py` mit `.bak`-Sicherung und Thread-Lock) sind komplett im Bestand vorhanden.
  - Keine unklaren Lizenzen, kein Docker-Image-Neubau für externe Python-/npm-Pakete nötig.
