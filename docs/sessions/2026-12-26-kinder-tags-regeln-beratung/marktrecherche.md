# Markt-, Emby- & UX-Dossier: Regelbasierte Kinder-/Freigabe-Tags & Bulk-Tagging

*Erstellt: 2026-12-26 · Destillierte Fakten für das Offline-Kreativteam (alle externen Fundstellen zusammengefasst; keine neuen Drittanbieter-Abhängigkeiten nötig).*

---

## 1. Verifizierte Emby-4.8/4.9-Fakten (Kindersicherung, Tags, NFO & API)

1. **Whitelist-Logik & FSK-Wechselwirkung:**
   - Emby kennt unter *Benutzer → Kindersicherung → Tag-Beschränkungen* zwei Modi: *„Elemente mit diesen Tags blockieren“* (Blacklist) und *„Nur Inhalte mit diesen Tags erlauben“* (Whitelist).
   - **Kritische Regel:** FSK-Obergrenze und Whitelist-Tags werden per **UND** verknüpft. Ein Whitelist-Tag hebelt eine niedrigere FSK-Obergrenze **nicht** aus. Für eine reine Tag-Whitelist muss die FSK-Obergrenze im Kinderprofil offen bleiben (oder mind. so hoch wie der höchste erlaubte Film).
2. **Kollektionen (BoxSets) — von Alex live bestätigt:**
   - Ein Tag nur auf der Kollektion (`BoxSet`) **reicht nicht** aus, damit die darin liegenden Filme bei aktiver Whitelist sichtbar werden. Die einzelnen Filme/Serien müssen das Tag direkt tragen.
   - Emby filtert den Inhalt einer Kollektion anhand der Berechtigungen der enthaltenen Elemente. *(Prüfhinweis: Ob ein BoxSet-Container selbst in Emby 4.9.5.0 zusätzlich das Tag benötigt oder automatisch sichtbar wird, sobald ≥ 1 Film darin erlaubt ist, sollte als kleiner Live-Prüfpunkt mitgedacht werden.)*
3. **Serien-Hierarchie (`tvshow.nfo`, `season.nfo`, `episode.nfo`):**
   - **Emby-Vererbung:** Grundsätzlich wertet Emby Whitelist-Tags von der Serie nach unten (Staffeln/Folgen) aus. In der Praxis berichten Nutzer jedoch immer wieder von Kantenfällen (z. B. nach frischem Scan, in Spezial-Ansichten oder bei gemischten Metadaten), weshalb Alex erwägt, zur Sicherheit Serie, Staffel **und** Folge zu taggen.
   - **NFO-Unterstützung in Emby:**
     - `movie.nfo` (`<movie>`) und `tvshow.nfo` (`<tvshow>`): `<tag>…</tag>` (mehrfach erlaubt) wird voll unterstützt.
     - `episode.nfo` (`<episodedetails>`): `<tag>…</tag>` wird von Emby unterstützt (Achtung: Multi-Episoden-NFOs mit mehreren `<episodedetails>`-Blöcken parst Emby nicht sauber).
     - `season.nfo` (`<season>`): Emby liest `<tag>` aus `season.nfo`, **aber** (a) im Medienwerkzeug existieren `season.nfo`-Dateien häufig gar nicht auf dem NAS (sie sind laut `processor.py` optional), und (b) im Emby-Forum wird ein Caching-Kantenfall beschrieben, bei dem das vollständige Entfernen aller Tags aus einer `season.nfo` beim Refresh nicht immer sofort aus Embys DB verschwindet.
   - **NFO vs. Emby-API:**
     - NFO-Tags überleben jeden Server-Neuaufbau und funktionieren serverübergreifend (Emby, Jellyfin, Kodi), greifen in Emby aber erst nach einem Bibliotheks-Scan/Refresh (und nur, wenn NFO-Lesen aktiv ist).
     - Emby 4.8/4.9 bietet per REST-API sowohl die gezielten Endpunkte **`POST /Items/{Id}/Tags/Add`** und **`POST /Items/{Id}/Tags/Delete`** (`TagService`, JSON-Body `{"Tags": [{"Name": "...", "Id": "..."}]}`) als auch das vollständige Update **`POST /Items/{Id}`** (`Tags: ["..."]` als String-Array, optional `LockData` / `LockedFields: ["Tags"]`). Damit lassen sich gezielt verwaltete Tags hinzufügen/entfernen, ohne fremde manuelle Tags zu überschreiben *(genaues Payload-Verhalten auf Alex' Emby 4.9.5.0 vor Produktiv-Sync verifizieren)*.

---

## 2. Vergleich realer Referenz-Programme (Muster, Stärken & Fallen)

| Produkt | Ansatz | Starke Muster (übernehmenswert) | Typische UX-/Betriebs-Fallen (vermeiden!) |
| :--- | :--- | :--- | :--- |
| **Paperless-ngx** | Matching-Regeln + Workflows + Bulk-Edit | Klare Trennung zwischen **Intake-Automation** (Vorschlag/Anwendung beim Hinzufügen) und **manuellen Workflows / Bulk-Läufen** auf dem Bestand (asynchron im Hintergrund). Multi-Value-Felder wie Tags werden additiv zusammengeführt. | Zu viele Matching-Algorithmen (Regex, Fuzzy, Neural Net) überfordern im Privatbetrieb; für Medien reichen deterministische, lesbare Bedingungen. |
| **Radarr / Sonarr** | Auto-Tagging-Regeln nach Pfad, Genre, Profil | Sehr bequem („einmal einstellen, jeder Import bekommt den Tag“). Klare Wenn-Dann-Struktur nach Zielpfad/Kategorie. | **Berüchtigte Falle („Manual Override Lockout“):** Wenn eine Regel „Tag entfernen, wenn Bedingung nicht zutrifft“ erzwingt, überschreibt sie **manuelle Ausnahmen** des Nutzers! Gerade bei Kindersicherung fatal (z. B. ein Film außerhalb des Kinderordners, der manuell für `KindA` freigeschaltet wurde). |
| **tinyMediaManager (tMM)** | Desktop-Massen-Editor für lokale `.nfo`-Dateien | Klare Trennung im Bulk-Dialog zwischen **Hinzufügen / Ersetzen / Entfernen**; sicheres Schreiben in lokale `.nfo`-Dateien als dauerhafte Wahrheit auf der Platte. | Kein direkter Emby-Push (wartet auf Scan); Tabellen-Komplexität mit Experten-Makros zu schwer für schnelle Alltags-Pflege. |
| **Emby „Bulky“-Plugin & Jellytags** | Direkter Bulk-Tag-Editor über Server-API | Löst Embys größte Lücke (Emby kann nativ keine Mehrfachauswahl für Tags). Schnelle Filterung nach Bibliothek/Ordner/Genre und Batch-Tagging. | Ohne `.nfo`-Spiegelung gehen Tags bei DB-Rebuild verloren; externes Plugin/Tool zerreißt den Workflow außerhalb der eigentlichen Medien-Zentrale. |
| **Plex Smart Collections / Kometa** | Deklarative Regeln auf Sammlungen & Labels | Goldstandard beim Mentalmodell: Man denkt in Gruppen (*„Sammlung X gehört zu Kind A“*), nicht in 500 Einzeldateien. | Kometa unterstützt **kein** Emby und verlangt handgeschriebene YAML-Konfiguration (für Nicht-Programmierer ungeeignet). |

---

## 3. Destillierte Produkt-Leitlinien (*Table Stakes vs. Bloat*)

- **Table Stakes (ohne das wirkt es halbfertig):**
  1. **Klare Herkunft & Schutz manueller Ausnahmen:** Unterscheidung zwischen *„Regel-Vorschlag / automatisch vergeben“* und *„manuell gesetzt/entfernt“*, damit ein Bulk-Regellauf niemals manuelle Einzelfreigaben zerstört (und fremde Tags wie eigene Themen-Tags unangetastet bleiben).
  2. **Trockenlauf-Vorschau vor jedem Bulk-Lauf:** Wie beim bestehenden FSK-Stapeländerungs-Dialog (`#modal-fsk-batch-preview`) sieht der Nutzer vorab exakt: *wie viele Filme/Serien betroffen sind, welche Tags hinzukommen/entfernt werden, was übersprungen wird* — erst nach Bestätigung wird geschrieben.
  3. **Sichtbare Vorbelegung im Wizard:** Wenn eine Regel greift (z. B. Ziel-Kategorie „Kinder“ oder gewählte Sammlung), sieht Alex im Wizard sofort, welche Tags automatisch aktiv sind, und kann vor dem Start noch ein Kind weg- oder dazuklicken.
  4. **Doppelte Absicherung (NFO + optional Emby-Sync):** Dauerhaft in `.nfo` (überlebt Neuaufbau) + auf Wunsch sofort über den bestehenden Emby-Connector wirksam.
- **Typischer Ballast (bewusst weglassen):**
  - Kein komplexer Regex-/Boolean-Baum-Editor (AND/OR/NOT-Verschachtelungen).
  - Keine automatische KI-/OCR-Klassifizierung, die Kinderfreigaben rät (bei Kindersicherung ist 100 % Vorhersagbarkeit Pflicht).
  - Kein eigenes Emby-Benutzer-Management im Medienwerkzeug (Kinderprofile und deren Whitelist-Einstellung bleiben einmalig in Emby; das Medienwerkzeug liefert sauber die Tags).

---

## 4. Bibliotheken & Lizenzen

- **Neue Abhängigkeiten:** `0` erforderlich. XML-NFO-Mutation (`xml.etree.ElementTree`, bytegenaue Patch-Logik in `gui/core/nfo_mutation.py`), HTTP-Client (`gui/core/emby_client.py`), Persistenz (`gui/core/persistence.py`) und Vanilla-JS-UI bestehen bereits vollständig aus Python-Standardbibliothek / bestehendem Stack.
