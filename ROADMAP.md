# After Release Roadmap

Zentrale Sammelstelle für geplante, noch **nicht umgesetzte** Erweiterungen des
Medienwerkzeugs. Jeder Abschnitt ist ein eigenständiger Plan und kann unabhängig
angegangen werden.

Der frühere Release- und Distributionsplan liegt nur noch als historisches
Archiv unter `docs/archive/ROAD_TO_GLORY.md`. Offene Punkte daraus sind hier in
die aktive After-Release-Roadmap übernommen.

| # | Thema | Status | Aufwand (grob) |
|---|-------|--------|----------------|
| 1 | Echtes Multi-Cloud (mehrere Cloud-Ziele gleichzeitig) | geplant | mittel |
| 2 | Distribution & Bündelung (rclone/ffmpeg mitliefern; yt-dlp in #100 entfernt) | geplant | mittel–groß |
| 3 | KI-Cover- & Logo-Generierung (Gemini/OpenRouter) | geplant | mittel |
| 4 | Selektiver Import für StreamFab-Downloads | erledigt | klein |
| 5 | Angleichung an Metadatendienst (NAS-Renaming-Tool) | erledigt | mittel |
| 9 | Eingebaute Authentifizierung (PIN/Passwort) | erledigt | mittel |
| 10 | Duplikat-Erkennung für Filme | geplant | mittel |
| 11 | Inkrementeller Cache für den Duplikat-Scan | geplant | mittel |
| 12 | Performance-Optimierung für sehr große Serienbibliotheken | geplant | mittel |
| 13 | Komfortablere Health-Quick-Fix-Oberfläche | erledigt | klein–mittel |
| 14 | Health-Status-Vertrag & Frontend-Testabdeckung | erledigt | klein–mittel |
| 15 | FAQ sprachlich und visuell überarbeiten | erledigt | klein |
| 16 | System Metrics Worker: Thread-Akkumulation verhindern | erledigt | klein |
| 17 | NAS-Diagnose-Checkliste auf der Startseite | geplant | klein–mittel |
| 18 | Docker-Image veröffentlichen (GHCR/Docker Hub) | geplant | mittel |
| 19 | Geführter rclone-Web-Flow | geplant | mittel |
| 20 | Web-Upload mit Drag & Drop | geplant | groß |
| 21 | Desktop-App Packaging (pywebview/PyInstaller) | geplant | groß |
| 22 | Update-Hinweise und Release Notes | geplant | klein–mittel |
| 23 | Lizenz- und Drittanbieterhinweise | geplant | klein |
| 24 | API-Key Maskierung UX (Fokus/Editierung-Verhalten) | erledigt | klein |
| 25 | TV-Pfad: Angleichung der Untertitel-Erkennung | erledigt | klein |
| 26 | FAQ/Dokumentation: Docker-Importquellen und Volume-Mapping beschreiben | geplant | klein |
| 27 | Web-Folder-Picker: Dynamische Titel je nach ausgewählter Kategorie | erledigt | klein |
| 28 | Web-Folder-Picker: Layout-Verbreiterung & responsive Anpassungen | erledigt | klein |
| 29 | Speicherziel Syncing: Separater Zielordner pro Speicherziel | geplant | klein–mittel |
| 30 | Cloud-Upload (rclone): Status- und Fortschritts-Feedback in der Warteschlange | erledigt (2026-11-23) | klein–mittel |
| 31 | NAS-Downloader-Integration (JDownloader/Download-Backend) | geplant | mittel |
| 32 | Automatische Papierkorb-Leerung unter Docker | erledigt | klein–mittel |
| 33 | Automatischer TVDB-Fallback für fehlende TMDB-Plots | geplant | klein |
| 34 | Altersfreigabe-Checks im UI deutlicher erklären | geplant | klein |
| 35 | Premium-Umbenennungsdialog für Health-Fixes mit Metadaten-Lookup | geplant | klein–mittel |
| 36 | Health-Dashboard: Gruppierung, Massen-Fixes (Batch) & Auto-Korrektur | erledigt | mittel |
| 37 | Docker-Schonmodus bei UI-Aktivität (Transfers drosseln) | geplant | klein–mittel |
| 38 | Intelligente Pipeline-Parallelisierung bei langen Uploads | erledigt (2027-01-01) | mittel |
| 39 | Frontend-Resilienz: Double-Check bei vereinzelten 401-Fehlern | geplant | klein |
| 40 | Mediathek-Episoden-Sync: Vorzeitiger Abbruch bei unauflösbaren URLs | erledigt | klein |
| 41 | Explizites Umbenennen bestehender NAS-Serienordner | geplant | mittel |
| 42 | Absolute Nummerierung: Episoden einschieben und nachfolgende Folgen verschieben | geplant | mittel |
| 43 | Film-Überschreibschutz auf dem NAS (Warnung & Quarantäne-Absicherung) | erledigt | klein–mittel |
| 44 | VAAPI-High-Quality-Modus bis QP 18 | erledigt | klein |
| 45 | Startseite: Inbox/Outbox aufräumen, Speicherbelegung & Quarantäne-Onboarding | geplant | klein–mittel |
| 46 | Profile-Dropdown: Frisch erstellte Serien-Profile sofort in der UI zur Verfügung stellen (ohne Page-Reload) | geplant | klein |
| 47 | Mediathek-URL-Auflösung: Untertitel / Trennstrich-Titel mit übernehmen | erledigt (2026-12-08) | klein |
| 48 | Health-Scan: Qualitäts-, Bitrate- & Audiospur-Prüfung definieren und markieren | geplant | mittel |
| 49 | Bibliotheks-Scan: Teilscan ohne Medienserver & dynamische Kategorieauswahl | erledigt | klein–mittel |
| 50 | NFO-Agent: Mapping- und Review-Editor extrahieren (Ansatz C) | geplant | mittel |
| 51 | NFO-Agent Vollständigkeit: FSK/Genre/Artwork | teilweise | klein–mittel |
| 52 | NFO-Agent: Mehrstufiger Wizard (Quelle wählen → Prüfen & Bearbeiten) | geplant | mittel |
| 53 | Health-Check: Schweregrade aus der Oberfläche entfernen | geplant | klein–mittel |
| 54 | Metadatendienste: Alle Abrufe auf den Retry-Helfer umstellen | erledigt (2026-11-11, E4) | mittel |
| 55 | NFO-Agent: Multi-Provider-Metadatenvergleich mit Feld-Badges | erledigt (2026-11-11, E4) | mittel–groß |
| 58 | Auth-Härtung: offener Default-Endpoint + fehlende Server-Whitelist | geplant | mittel |
| 59 | API-Key löschen: expliziter UI-Weg (statt nur Ersetzen) | erledigt (2026-09-14) | klein–mittel |
| 60 | Theme-Autosave: Fehler sichtbar statt nur in Browser-Konsole | erledigt | klein |
| 61 | Cache-Busting-Test erzwingt keine Erhöhung bei geänderter Datei | erledigt (2026-12-28) | klein–mittel |
| 62 | Theme-Autosave: kein Request-Guard bei schnellen Themenwechseln | erledigt (2026-09-10) | klein |
| 135 | Inbox-Gruppierung bei laufenden & eingereihten Serien-Gruppenaufträgen stabilisieren | erledigt (2026-12-30) | klein–mittel |
| 136 | Episoden-Vorschaubild-Mitnahme & Aufräum-Erkennung für `Serien-Hauptdateien` / verwaiste Inbox-Begleitbilder härten | erledigt (2027-01-01) | mittel |
| 137 | **Top-Prio:** „Werkzeuge“ & „Bibliothek pflegen“ komplett restrukturieren & glattziehen (inkl. Direktzugang „Sammlungen verwalten“) | geplant (Top-Prio) | mittel |
| 138 | Warteschlangen-UI entrümpeln & schärfen — Kompakte Status-Abzeichen, einklappbare Wartegruppe & 5-Theme-Kontrast | erledigt (2027-01-02) | klein |

---

## Empfohlene Reihenfolge & Abhängigkeiten (Review vom 07.06.2026)

> **Aktuelle Top-Priorität (Stand 2027-01-01):** **#137** (*„Werkzeuge“ & „Bibliothek pflegen“ komplett restrukturieren & glattziehen*) steht als nächstes Vorhaben ganz oben, um die historisch gewachsene Doppelstruktur aus Seitenleisten-Menüpunkt „Werkzeuge“ (`#view-tools`) und Unter-Tab „Bibliothek pflegen → Werkzeuge“ (`#library-tab-tools`), doppelt vorhandene Direktwerkzeuge und versteckte Pflege-Dialoge (wie „Sammlungen verwalten“) in eine klare, aufgabenorientierte Informationsarchitektur zu überführen.

Grundsatzentscheidungen, die die Reihenfolge prägen:
- **Distributionsweg:** Docker hat Priorität (ist bereits der primäre Kanal,
  siehe #18). Eigenständiges Bundle (#2) und Desktop-App (#21) sind nachgelagert.
- **Downloader-Backend für #31:** JDownloader (verbreitet, gut unterstützt) ist
  die bevorzugte Wahl für die Integration.

### Cluster mit Abhängigkeiten

**Cloud/Speicherziel-Cluster** — #1 zuerst, da es das generische Job- und
Settings-Modell für Speicherziele schafft:
1. **#1** (Echtes Multi-Cloud) — schafft das generische Modell.
2. **#29** (Separater Zielordner pro Speicherziel) überschneidet sich stark mit
   #1, Punkt 3 des Umsetzungsplans dort ("Zielordner-Dropdown pro Ziel",
   "Kategorie-Matrix mit Spalte pro Ziel"). Nach #1 erneut bewerten, ob #29
   noch eigenständige Restarbeit ist oder darin aufgeht — sonst droht doppelte
   Arbeit am selben Settings-Modell.
3. **#19** (Geführter rclone-Web-Flow) und **#30** (Cloud-Upload Status-/
   Fortschritts-Feedback) bauen auf demselben Transfer-Code auf, den #1 umbaut
   (`copy_to_cloud_target`). Beide erst nach #1 angehen, um den Code nicht
   zweimal anzufassen.

**Distributions-Cluster** — Docker zuerst (siehe Grundsatzentscheidung):
1. **#18** (Docker-Image veröffentlichen) — bereits Hauptkanal, moderater
   Aufwand und geringeres Risiko als ein eigenständiges Bundle.
2. **#2** (Distribution & Bündelung) — liefert u. a. den Tool-Pfad-Resolver.
3. **#21** (Desktop-App-Packaging) setzt den Tool-Pfad-Resolver aus #2 voraus
   ("Tool-Pfad-Resolver mit gebündelten oder systemweiten Binaries abstimmen")
   — frühestens nach #2 sinnvoll planbar.
4. **#23** (Lizenz-/Drittanbieterhinweise) hängt davon ab, was am Ende
   tatsächlich gebündelt wird (#2/#18/#21) — vorher recherchiert, droht doppelte
   Arbeit bei Strategiewechseln.
5. **#22** (Update-Hinweise & Release Notes) profitiert von den Versionstags
   und GitHub-Releases, die erst durch #18 entstehen.

**Health/Performance-Cluster** — Vertrag vor UI-Ausbau:
1. **#14** (Health-Status-Vertrag & Frontend-Testabdeckung) zuerst, damit #13
   nicht auf einem noch unstabilen/undokumentierten Status-Vertrag aufbaut und
   später nachgezogen werden muss.
2. **#13** (Komfortablere Health-Quick-Fix-Oberfläche) danach.
3. **#12** (Performance-Optimierung große Serienbibliotheken) — Analyse zuerst,
   wie im Abschnitt selbst beschrieben.
4. **#37** (Docker-Schonmodus bei UI-Aktivität) ergänzt die Performance-Arbeit,
   ist aber als eigenständiger Transfer-/Queue-Mechanismus planbar.
5. **#38** (Pipeline-Parallelisierung bei langen Uploads) sollte nach oder
   zusammen mit #37 betrachtet werden, damit zusätzliche Parallelität direkt mit
   Ressourcenbudgets und Drosselung gekoppelt wird.
6. **#16** (System Metrics Worker: Thread-Akkumulation) ist ein eigenständiger
   Bugfix mit kleinem Aufwand und kann unabhängig davon jederzeit, auch früher,
   eingeschoben werden.

**Duplikat-Cluster** — Reihenfolge in der Tabelle ist bereits korrekt:
1. **#10** (Duplikat-Erkennung für Filme) zuerst.
2. **#11** (Inkrementeller Cache für den Duplikat-Scan) danach, damit der Cache
   gleich Filme und Serien abdeckt und nicht nachträglich erweitert werden muss.

### Kleine, unabhängige Quick-Wins

Folgende Punkte sind klein, eigenständig und ohne Abhängigkeiten zu größeren
Vorhaben — sie lassen sich jederzeit zwischen den Clustern einschieben, um
früh sichtbaren Fortschritt zu erzielen:
- **#16** (Thread-Akkumulation, s. o.)
- **#24** (API-Key Maskierung UX)
- **#25** (TV-Pfad Untertitel-Erkennung)
- **#26** (FAQ/Doku Docker-Importquellen)
- **#27** und **#28** (Web-Folder-Picker: Titel + Layout) — betreffen dieselbe
  Komponente, sinnvollerweise zusammen umsetzen
- **#33** (TVDB-Fallback)

### Offene Klärungspunkte vor Start

- **#1/#29:** Soll #29 vollständig in #1 aufgehen, oder bleibt ein eigenständiger
  Rest übrig? Erst nach Abschluss von #1 final entscheidbar.
- **#3, #17, #20, #32, #37, #38:** größere, eigenständige Features ohne harte Abhängigkeiten
  zu anderen Punkten — Reihenfolge untereinander richtet sich nach Priorität/
  Nutzen, nicht nach technischen Voraussetzungen.

### Vollständigkeits-Hinweis

Punkt **#25** (TV-Pfad: Angleichung der Untertitel-Erkennung) fehlte bislang in
der Übersichtstabelle, obwohl der zugehörige Abschnitt existierte — wurde
ergänzt.

---

## 1. Echtes Multi-Cloud (Stufe 2)

Erweiterung von „ein NAS + ein Cloud-Ziel" auf **beliebig viele, unabhängig
schaltbare Speicherziele** (NAS, pCloud, Google Drive, OneDrive, Dropbox, S3 …).

### Ausgangslage (nach Stufe 1)
- Uploads laufen vollständig über **rclone** (`copy_to_cloud_target` in
  `gui/core/transfers.py`). Der Anbieter wird allein durch `rclone_remote` bestimmt
  — backend-neutral. rclone unterstützt ~70 Backends.
- `storage_targets` in `settings.json` ist bereits eine **Liste** beliebiger Ziele
  (id, name, type, root_path, rclone_remote, enabled).
- Die Speicher-Anzeige im Dashboard iteriert die Liste bereits generisch
  (Fallback-Kette, NAS via statvfs, Cloud via `rclone about`).
- Die Settings-UI hat bereits „➕ Neues Speicherziel hinzufügen" und ein
  Kategorie-Mapping, das sich an die aktiven Ziele anpasst.

### Die verbleibende Grenze
Das **Verarbeiten** kennt nur zwei feste Schalter: `copy_to_nas` und
`copy_to_pcloud`. Alle Nicht-NAS-Ziele teilen sich den `copy_to_pcloud`-Flag, und
einige Stellen prüfen fest auf die id `"pcloud"`. Dadurch lässt sich der Cloud-Slot
zwar frei auf einen anderen Anbieter umstellen, aber nicht **pCloud UND Google Drive
gleichzeitig** unabhängig schalten.

### Ziel
Pro Speicherziel ein eigener, unabhängiger Schalter und Zielordner — dynamisch aus
`storage_targets` erzeugt.

### Umzusetzende Änderungen
1. **Job-Parameter-Modell (Backend):** Statt `copy_to_nas`/`copy_to_pcloud` ein
   generisches Modell — pro Ziel `copy_to_<id>` oder eine Liste
   `copy_targets: ["nas","pcloud","gdrive"]`.
   - `gui/workers/processor.py`: Transfer-Schleifen iterieren bereits über
     `storage_targets`; die `t_id == "pcloud"`-Sonderfälle (`explicit_remote_base`,
     Defaults) verallgemeinern.
   - `gui/api/queue_api.py`: Job-Payloads umstellen (`youtube_api.py` entfällt seit #100).
   - `gui/core/transfers.py`: `copy_to_pcloud()`-Wrapper entfernen.
2. **Kategorie-Mapping:** durchgängig `cat["targets"][target_id]` nutzen;
   `nas_sub`/`pcloud_remote` nur noch als Migrations-Fallback.
3. **Frontend:** in den Verarbeitungs-Views (Film/Serie; YouTube-View in #100 entfernt) die zwei festen
   Checkboxen durch **dynamisch gerenderte** ersetzen — eine pro aktivem Ziel, plus
   Zielordner-Dropdown pro Ziel. Settings-Editor: `rclone_remote` editierbar,
   Kategorie-Matrix mit Spalte pro Ziel. Optional: `rclone listremotes`-Dropdown und
   „Verbindung testen" via `rclone about`.
4. **Settings-Migration:** bestehende Flags auf das generische Modell migrieren,
   `targets`-Dict für alle Ziele befüllen; vorher Backup von `settings.json`.
5. **Optionale Namens-Bereinigung:** interne pcloud-Etiketten generisch benennen.

### Risiken & Hinweise
- Regressionsrisiko im gut getesteten Einzel-Cloud-Pfad → schrittweise, Tests
  erweitern (Mock-Ziele im kanonischen Modul patchen, siehe REVIEW.md).
- Settings-Migration betrifft echte Nutzerdaten → Backup + idempotente Migration.
- `rclone about` wird nicht von allen Backends unterstützt — die Anzeige fängt das
  bereits ab (Ziel wird übersprungen).

### Empfohlene Reihenfolge
1. Generisches Job-Parameter-Modell (Backend) + Migration + Tests.
2. Frontend: dynamische Ziel-Checkboxen/Dropdowns.
3. Settings-UI: rclone-Remote-Auswahl + „Verbindung testen".
4. Optionale Namens-Bereinigung.

### Aufwand (grob)
Backend ~1–2 Tage, Frontend ~1–2 Tage, Tests/Migration ~1 Tag. Dank rclone-
Abstraktion kein anbieterspezifischer Code nötig.

---

## 2. Distribution & Bündelung (Tool an andere weitergeben)

Ziel: Das Tool so verteilbar machen, dass Empfänger möglichst wenig manuell
installieren müssen. Aktuell werden `ffmpeg`/`ffprobe` und `rclone` per
bloßem Namen aufgerufen (setzen Homebrew-Installation im `PATH` voraus; `yt-dlp` und `deno` wurden in #100 entfernt), und das
`.app` nutzt das System-Python mit nutzereigenen site-packages.

### Weg A: Binaries ins .app bündeln (selbstständig)
- Binaries nach `Medienwerkzeug.app/Contents/Resources/bin/` legen.
- **Code-Änderung:** ein Tool-Pfad-Resolver (`tool("rclone")` o. ä.) — erst die
  mitgelieferte Binary, sonst `PATH`. Betrifft ~60 subprocess-Aufrufstellen, daher
  über eine zentrale Helper-Funktion lösen.
- **Python selbst** mit **py2app** oder **PyInstaller** bündeln (Python + pip-Pakete).
- **Stolpersteine:**
  - **Code-Signing & Notarisierung** (Apple Developer ID, ~99 $/Jahr), sonst blockt
    Gatekeeper fremde, unsignierte Binaries.
  - **Größe:** ffmpeg ~70 MB, rclone ~50 MB (`yt-dlp`/`deno` entfallen seit #100).
  - **Architektur:** arm64/Intel (am besten Universal-Binaries).
  - **Lizenzen:** rclone (MIT) unkritisch; ffmpeg GPL/LGPL → Pflichten.

### Weg B: Beim ersten Start automatisch installieren
- Auf Basis des vorhandenen `/api/check-dependencies`-Endpunkts Fehlendes erkennen
  und via Homebrew installieren (`brew install rclone ffmpeg`) plus
  `pip install -r requirements.txt`.
- **Nachteil:** setzt Homebrew voraus (nicht überall vorhanden, nicht sauber still
  installierbar), braucht Netz + Zustimmung, fragiler.

### Wichtigster Haken (beide Wege)
Den rclone-**Dienst** (Binary) kann man mitliefern, die **Verbindungen** nicht: Die
Cloud-Anbindung beruht auf **OAuth-Tokens pro Nutzer** (nutzereigene `rclone.conf`).
Jeder Empfänger muss einmal `rclone config` für sein eigenes Konto durchlaufen —
Cloud-Zugänge dürfen nicht mitgegeben werden. Der `rclone config`-Flow ließe sich
später in die UI einbetten, die Anmeldung bleibt aber pro Person.

### Empfehlung
- **Saubere Weitergabe:** py2app + gebündelte Binaries + Developer-ID-Notarisierung +
  Tool-Pfad-Resolver. Eigenes, mittelgroßes Distributions-Projekt.
- **Pragmatischer Einstieg:** `check-dependencies` nutzen, um fehlende Tools beim
  Start klar zu melden und eine 1-Klick-Homebrew-Installation anzubieten — schnell
  lauffähig für technisch versierte Empfänger ohne Signing-Aufwand.

### Aufwand (grob)
Pragmatischer Einstieg (Weg B light): ~0,5–1 Tag. Volles signiertes Bundle (Weg A):
mehrere Tage inkl. Build-Pipeline, Tool-Resolver und Notarisierung.

---

## 3. KI-Cover- & Logo-Generierung (Bilderstellung)

Automatische Generierung von Postern, Fanart (Hintergründen) und transparenten Logos für Medien, zu denen es in den offiziellen Datenbanken (TMDb, TVDb) keine Einträge gibt (z. B. eigene Aufnahmen, seltene Dokumentationen oder YouTube-Downloadelemente).

### Brainstorming & API-Vergleich
Für die Bilderstellung stehen primär zwei flexible APIs zur Verfügung:

1. **Gemini API (Imagen 3)**:
   - **Vorteile**: Direkt über Googles Gemini-Infrastruktur nutzbar. Imagen 3 ist hervorragend darin, Text in Bildern korrekt zu rendern (essentiell für Filmtitel auf Postern). Sehr hohe Ästhetik und schnelle Reaktionszeit.
   - **Nachteile**: Keine native Generierung von transparenten PNGs (muss per Post-Processing gelöst werden).
2. **OpenRouter API (FLUX.1 / SD3)**:
   - **Vorteile**: Zugriff auf FLUX.1 (Schnell/Dev/Pro), das aktuell weltbeste Bildmodell für Typografie (Schriftzug-Rendering) und Realismus. Teilweise sehr günstige oder kostenfreie Test-Modelle verfügbar.
   - **Nachteile**: Zusätzlicher Account nötig; Latenz kann je nach Modell schwanken.

### Technische Umsetzung (Stufenplan)

#### 1. Backend-Modul (`gui/core/image_generator.py`)
- Kapselung der API-Aufrufe (Gemini API Key / OpenRouter Key in `.env` laden).
- **Poster (2:3)**: Standard-Auflösung 1000x1500 px. Prompt-Struktur: `Movie poster for [Title], [Genre], high quality, cinematic style, 2:3 aspect ratio`.
- **Fanart (16:9)**: Standard-Auflösung 1920x1080 px (ohne Text). Prompt-Struktur: `Atmospheric background scene for [Title], movie landscape, high resolution, no text, 16:9 aspect ratio`.
- **Clearlogo (Transparentes PNG)**:
  - Generierung des Titelschriftzugs: `The text "[Title]" in a stylized, modern/clean movie title font, centered on a solid pitch-black background, high contrast, isolated`.
  - **Post-Processing (Python/PIL)**: Ein kleines Skript konvertiert den schwarzen Hintergrund programmgesteuert in Transparenz (Alpha-Kanal Thresholding) und speichert das Ergebnis als transparentes `logo.png` (bzw. `clearlogo.png`).

#### 2. Frontend-Integration
- Wenn bei der Suche nach Filmen/Serien keine Ergebnisse gefunden werden (oder manuell gewählt), wird eine Option **🎨 Cover & Artworks generieren** eingeblendet.
- Der Nutzer kann den Standard-Prompt per Freitext verfeinern (z. B. "Stil: Anime" oder "Stil: 80er Jahre Retro").
- Nach Fertigstellung (ca. 5–15 Sek.) werden die Bilder in einer kleinen Vorschau-Galerie angezeigt und können per Haken für die Verarbeitung übernommen werden.

### Aufwand (grob)
Backend-Logik & Post-Processing ~1 Tag, Frontend-UI (Prompt-Eingabe, Galerie) ~1 Tag. Ein extrem lohnenswertes Feature für eine vollständig runde Medienbibliothek.

---

## 4. Selektiver Import für StreamFab-Downloads

Ermöglicht es dem Benutzer, beim Importieren von Downloads (z. B. aus StreamFab) gezielt auszuwählen, welche Ordner/Dateien in die Inbox übernommen werden sollen, anstatt blind alle importierten Elemente zu verschieben.

### Ziel
Verhinderung des Imports von unerwünschten Begleitdateien (wie Logos, Postern, Trailern oder NFOs) oder das Zurücklassen bestimmter Download-Projekte in der Importquelle.

### Technische Umsetzung (Stufenplan)
1. **Import-Preview API:**
   - Ein neuer API-Endpunkt `/api/streamfab/preview` scannt die konfigurierten `import_sources` und liefert eine Liste der gefundenen Projektordner und Einzeldateien zurück (analog zur Inbox-Struktur).
2. **Benutzeroberfläche:**
   - Beim Klick auf den Import-Button auf der Startseite (oder in der Navigationsleiste) öffnet sich ein Auswahldialog (Modal).
   - In diesem Dialog werden alle importfähigen Projekte mit Checkboxen aufgelistet (standardmäßig alle ausgewählt).
   - Der Benutzer kann einzelne Ordner oder unerwünschte Dateitypen (z. B. Bilder oder Begleitdateien) abwählen.
3. **Selektiver Import-Prozess:**
   - Der Post-Request `/api/streamfab-import` wird um einen Parameter `selected_items` erweitert.
   - Der Backend-Worker verschiebt nur die vom Benutzer ausgewählten Dateien/Ordner in das Medien-Input-Verzeichnis.

### Aufwand (grob)
Backend-Logik & API ~0,5 Tage, Auswahldialog-UI ~0,5 Tage. Sehr nützlich, um die Inbox direkt beim Import sauber zu halten.

---

## 5. Angleichung an Metadatendienst (NAS-Renaming-Tool)

Ermöglicht es dem Benutzer, einen bereits existierenden Serienordner auf dem NAS zu scannen, mit dem Metadatendienst (z.B. TMDB/TVDB) abzugleichen und alle darin enthaltenen Staffeln und Episodendateien automatisch nach dem einheitlichen Namensschema zu benennen und mit Status-Badges zu versehen.

### Ziel
Nachträgliches Aufräumen und Angleichen älterer Serien-Bibliotheken, bei denen sich die Benennung unterscheidet (z. B. durch einen Wechsel des Metadatendienstes, unterschiedliche historische Benennungskonventionen in verschiedenen Staffeln oder fehlerhafte Sonderzeichen).

### Optionen zur Umsetzung und Machbarkeit

| Option | Beschreibung | Vorteile | Nachteile | Aufwand (grob) |
|---|---|---|---|---|
| **Option A: In-Place Renaming direkt auf dem NAS (Empfohlen)** | Das Tool arbeitet direkt auf dem gemounteten NAS-Laufwerk. Es benennt die Dateien um und schreibt die lokalen `.nfo`-Dateien neu. | • Extrem schnell (nur `os.rename`-Aufrufe)<br>• Keine Netzwerk- oder lokale Plattenlast | • Potenziell destruktiv bei Fehlern<br>• Kritisch bei Verbindungsabbrüchen | ~4,5 Tage |
| **Option B: Über die Inbox (Import & Re-Process)** | Die Dateien werden virtuell in den Inbox-Verarbeitungsprozess kopiert, dort umbenannt und wieder zurückgeschrieben. | • Nutzt die bereits vollständig getestete Pipeline<br>• Sehr sicher (nicht-destruktiv) | • Extrem langsam (Kopieren von Gigabytes über WLAN/Netzwerk)<br>• Benötigt viel temporären Speicher | ~1 Tag |
| **Option C: Hybrid-Lösung (Skript-Generierung)** | Das Backend scannt die Dateien und generiert ein eigenständiges Python- oder Shell-Skript im Serienordner, das der Benutzer nach Kontrolle manuell starten kann. | • Maximale Transparenz für versierte Nutzer<br>• Ausführung außerhalb der Web-App | • Unbequem für normale Endnutzer (Terminal-Nutzung erforderlich) | ~2 Tage |

### Zwingende Sicherheitsmaßnahmen (für Option A)

Da In-Place-Operationen auf einem NAS ein Risiko für Datenverlust bergen, müssen folgende Mechanismen implementiert werden:

1. **Zwingender Dry-Run (Trockenlauf):**
   - Es wird vor jeder Änderung eine vollständige Liste aller geplanten Renames und Dateianpassungen im Frontend visualisiert.
   - Der Benutzer muss jede Änderung explizit bestätigen oder kann einzelne Dateien vom Prozess ausschließen.

2. **NFO-Backup-Strategie:**
   - Vor dem Ändern oder Überschreiben einer `.nfo`-Datei (z.B. `tvshow.nfo` oder `episode.nfo`) wird eine Kopie mit der Endung `.nfo.bak` im selben Verzeichnis angelegt.
   - Tritt beim Schreiben ein Fehler auf, wird das Backup sofort wiederhergestellt.

3. **Automatischer Rollback-Pfad (Transaktionsprotokoll):**
   - Das Backend schreibt vor der Ausführung eine JSON-Transaktionsdatei (z.B. `rename_transaction_[timestamp].json`) in ein internes Anwendungsdatenverzeichnis.
   - Diese Datei speichert ein Mapping: `{"alt/pfad/datei.mkv": "neu/pfad/datei.mkv"}`.
   - Sollte der Umbenennungsprozess fehlschlagen oder der Benutzer die Änderungen rückgängig machen wollen, kann über einen Button „Rückgängig machen“ diese Liste rückwärts abgearbeitet werden.

4. **Lock- und Berechtigungs-Prüfung:**
   - Vor dem Start des Prozesses wird auf Schreibberechtigungen im gesamten Serienordner geprüft.
   - Für jede Datei wird verifiziert, ob sie durch andere Prozesse blockiert oder geöffnet ist (z. B. durch Leseversuche oder Schreibzugriffe).

5. **In-Place Ordnerverschiebung & Restrukturierung:**
   - Erfordert die Angleichung eine Änderung des Serien-Hauptordnernamens (z. B. Verschiebung von `Show Alt` zu `Show Neu`), wird dies ebenfalls direkt in-place auf dem NAS via `os.rename` durchgeführt. Da dies auf demselben Volume geschieht, erfolgt die Verschiebung augenblicklich und erzeugt keine Netzwerklast.
   - Neue Staffel- oder Special-Unterordner werden automatisch angelegt.
   - Solche Pfad- und Ordneränderungen werden vollständig im Transaktionsprotokoll erfasst, damit das Rollback auch die Ordnerstruktur fehlerfrei wiederherstellen kann.

### Technische Umsetzung (Stufenplan für Option A)

1. **Bibliotheks-Scraper & ID-Lookup:**
   - Scannt einen ausgewählten Show-Ordner auf dem NAS nach Episodendateien (Videos, Untertitel, NFOs).
   - Liest die ID (z.B. TMDB-ID) aus der vorhandenen `tvshow.nfo` aus und lädt die aktuellen Metadaten des Anbieters.
   - Analysiert die vorhandenen Dateien und extrahiert Staffel- und Episodennummern.
2. **Preview & Abgleich-UI:**
   - Zeigt dem Benutzer eine Gegenüberstellung in einer Tabelle: *Aktueller Dateiname* vs. *Vorgeschlagener Metadaten-Name*.
   - Nutzt Badges zur Statusanzeige:
     - `Passt bereits` (Grün): Dateiname entspricht der Konvention.
     - `Abweichung` (Gelb): Der Episodentitel oder die Schreibweise weicht ab (z.B. Schreibfehler oder anderer Metadatendienst). Umbenennung empfohlen.
     - `Kein Treffer` (Rot): Episode kann nicht im Metadatendienst gefunden werden (Benutzer muss manuell zuordnen).
3. **Massen-Renamer & Rollback:**
   - Führt die Umbenennungen im Hintergrund aus und aktualisiert die lokalen `.nfo`-Dateien. Generiert bei Erfolg ein Transaktionsprotokoll und bietet in der UI die Option eines sofortigen Rollbacks an.

### Aufwand (grob)
- **Backend-Abgleich-Logik, NFO-Backups & Rollback-Engine**: ~2,5 Tage.
- **Frontend-UI (Vorschau-Tabelle, Badges, Fortschrittsbalken, Rollback-Button)**: ~1,5 Tage.
- **Sicherheits-Validierung & Tests**: ~0,5 Tage.
- **Gesamtaufwand**: ~4,5 Tage (Mittel).

---

## 9. Eingebaute Authentifizierung (PIN/Passwort)

Für Nutzer, die das Medienwerkzeug als Docker-Container betreiben, aber keinen Reverse-Proxy (wie Traefik oder Nginx) eingerichtet haben, ist das Web-Interface im gesamten LAN offen erreichbar. Dies stellt ein Sicherheitsrisiko für die hinterlegten API-Keys dar.

### Ziel
Eine simple, in Flask integrierte Authentifizierung, die den Nutzer beim ersten Aufruf der Web-UI zwingt, ein Zugangspasswort (oder eine PIN) festzulegen. Danach muss man sich anmelden und die Session wird als Cookie gespeichert.

### Umsetzung
- Speicherung des Passwort-Hashes sicher in der `settings.json`.
- Flask-Middleware (`@app.before_request`), die alle Routen (außer Login und Statics) schützt und bei unautorisierten Anfragen einen 401 Fehler oder Redirect wirft.
- Eine simple, schön gestaltete Login-Seite als Einstiegspunkt im Frontend.

### Aufwand (grob)
~1 Tag. Die Logik für Session-Cookies und Flask-Routen-Schutz ist standardisiert, erfordert aber Anpassungen am Frontend-Routing und API-Verhalten.

---

## 10. Duplikat-Erkennung für Filme

Die globale Duplikat-Erkennung gruppiert aktuell bewusst nur Serienepisoden anhand
von `SxxExx`. Für Filme fehlt eine verlässliche Identitätsregel.

### Ziel
Mehrfach vorhandene Filme erkennen, ohne verschiedene Filme mit ähnlich klingenden
Titeln irrtümlich als Duplikate zu behandeln.

### Umsetzung
- Primär Metadaten-IDs aus vorhandenen NFO-Dateien verwenden (z.B. TMDB-ID).
- Als Fallback normalisierten Titel plus Erscheinungsjahr nutzen.
- Vor Löschvorschlägen Codec, Auflösung, Laufzeit und Dateigröße vergleichen.
- Unsichere Treffer nur als prüfbedürftige Kollision anzeigen.

### Aufwand (grob)
~1–2 Tage inklusive Tests.

---

## 11. Inkrementeller Cache für den Duplikat-Scan

Der Duplikat-Scan läuft derzeit bei jedem Start erneut über alle Serienordner und
führt für Treffer zusätzliche Medienanalysen aus. Er nutzt den schnellen
Health-Cache nicht.

### Ziel
Unveränderte Bibliotheksbereiche überspringen und nur neue oder geänderte Dateien
erneut gruppieren und analysieren.

### Umsetzung
- Eigenen Cache für den Duplikat-Scan verwenden; keine enge Kopplung an den
  Health-Cache.
- Pro Serien- oder Filmordner ein kompaktes Manifest relevanter Videodateien
  speichern (Pfad, Größe, `mtime`).
- Bereits ermittelte Medieninformationen wie Codec, Auflösung und Laufzeit
  wiederverwenden.
- Cache-Treffer und Laufzeit sichtbar ausgeben.

### Aufwand (grob)
~1–2 Tage inklusive Migration und Tests.

---

## 12. Performance-Optimierung für sehr große Serienbibliotheken

Serien bleiben auch mit schnellem Health-Scan spürbar langsamer als Filme, weil
sie viele Staffel- und Episodendateien enthalten. Vor weiteren Optimierungen
sollen Messdaten gesammelt werden.

### Ziel
Die tatsächlichen Engpässe in großen Bibliotheken sichtbar machen und gezielt
optimieren, statt pauschal weitere Caches einzubauen.

### Umsetzung
- Laufzeit, Ordneranzahl, Cache-Treffer und erneute Vollprüfungen pro Kategorie
  protokollieren.
- Erst danach prüfen, ob Staffel-Manifeste, feinere Invalidierung oder eine
  begrenzte Parallelisierung auf dem NAS sinnvoll sind.
- Performance-Test mit repräsentativer großer Serienbibliothek dokumentieren.

### Aufwand (grob)
Analyse ~0,5 Tag; Umsetzung abhängig vom Messergebnis.

---

## 13. Komfortablere Health-Quick-Fix-Oberfläche

> **Erledigt (14.07.2026):** Die medienorientierte Ansicht bewahrt ihren Kontext
> über stabile Film- und Serienpfade, trennt ruhige Zusammenfassungen von exakten
> Detailaktionen und lädt den autoritativen Health-Status nach FSK-Änderungen
> unmittelbar neu. Gruppenaktionen ersetzen Einzelaktionen nur dann, wenn sie
> nachweislich dieselben NFO-Dateien abdecken. Der konkrete FSK-Zustand bleibt
> trotz der NFO-Metadaten-Gruppierung dauerhaft sichtbar; der NFO-Agent ordnet
> Haupt-NFO-Befund, Haupt-Metadaten und Episoden-NFOs in einer klaren Reihenfolge.

Für den Vor-Release reicht es, nach einem Quick-Fix Scrollposition, geöffnete
Gruppen und den sichtbaren Kontext stabil zu halten. Später kann die Bedienung
gezielter modernisiert werden.

### Ziel
Mehrere Bibliotheksprobleme nacheinander beheben, ohne dass die Ergebnisliste
vollständig neu aufgebaut wird oder der Nutzer seine Position verliert.

### Umsetzung
- Behobene Einträge lokal aus der Liste entfernen und Summen aktualisieren.
- Hintergrund-Revalidierung gezielt für den betroffenen Ordner ausführen.
- Optional Undo-Hinweis und Fortschrittsfeedback direkt am Eintrag anzeigen.

### Aufwand (grob)
~0,5–1 Tag.

---

## 14. Health-Status-Vertrag & Frontend-Testabdeckung

> [!NOTE]
> **Fortschritt (11.06.2026):** Eine minimale JS-Testinfrastruktur auf Basis des nativen Node.js Test-Runners `node:test` wurde aufgesetzt. Die beiden ESM-Module `utils.js` und `format.js` sind über Unit-Tests abgedeckt (Infrastruktur steht). Die eigentliche Vertragsschnittstelle und DOM-Tests des Health-Scans stehen noch aus.

Für den Vor-Release reicht eine pragmatische Health-UI-Limitierung mit Backend-
Regressionstest. Eine gründlichere Absicherung der Health-Status-Schnittstelle
und der Frontend-Reaktion kann nach dem Release separat umgesetzt werden.

### Ziel
Der Health-Scan-Status soll einen stabilen, dokumentierten Response-Vertrag
bekommen, damit Frontend und Backend auch bei großen Ergebnislisten, Abbrüchen,
Fehlern und Offline-Zuständen nicht auseinanderlaufen.

### Umsetzung
- JSON-Schema oder strukturierte Contract-Tests für `/api/nas/health-status`
  definieren.
- Health-Status-Zustände explizit abdecken: `idle`, `running`, `done`,
  `cancelled`, `error` und NAS-offline-nahe Fehlerfälle.
- Frontend-Tests für `renderHealthStatus()` ergänzen, insbesondere für das
  500-Befunde-Limit, Gesamtzähler, Cache-Statistik, Abbruchstatus und Fehlertexte.
- Testdaten mit sehr vielen Befunden als Fixture bereitstellen, ohne echte NAS-
  oder Browser-Abhängigkeit.

### Aufwand (grob)
~0,5–1 Tag inklusive Test-Fixtures.

---

## 15. FAQ sprachlich und visuell überarbeiten

Die FAQ-Texte sollen sprachlich sauber auf Deutsch überarbeitet werden. Aktuell
fehlen an mehreren Stellen Umlaute oder wurden durch Umschreibungen wie `Ae`,
`Oe` und `Ue` ersetzt. Zusätzlich wirkt das Fragezeichen-Icon über dem
FAQ-Bereich noch nicht stimmig.

### Ziel
- Deutsche FAQ-Texte vollständig prüfen und fehlende Umlaute korrekt einsetzen.
- Formulierungen überarbeiten, damit die Fragen und Antworten natürlich auf
  Deutsch klingen.
- Gestaltung, Größe und Position des Fragezeichen-Icons prüfen und optisch
  verbessern.

### Aufwand (grob)
Klein: Textkorrektur und eine gezielte visuelle Anpassung im Frontend.

---

## 16. System Metrics Worker: Thread-Akkumulation verhindern

Die Hintergrundberechnung der Speicherauslastung (NAS und Inbox/Outbox) nutzt aktuell einen simplen `threading.Thread`-Wrapper mit `join(timeout)`, um Stale Mounts abzufangen, ohne den gesamten Worker-Loop zu blockieren.

### Ziel
Verhindern, dass sich hängende Daemon-Threads ansammeln, wenn das NAS über viele Stunden offline oder "stale" (eingefroren) ist. Da in jedem 60s-Zyklus ein neuer Timeout-Thread gestartet wird, können diese sich andernfalls langsam akkumulieren.

### Umsetzung
- Umstellung des `get_folder_size_bytes` und `_read_target_storage` Aufrufs auf echte Prozesse via `multiprocessing.Process` oder die Ausführung über `subprocess`.
- Ein echter Prozess kann nach einem Timeout via SIGKILL hart beendet werden, während Python-Threads im Status "D" (Uninterruptible Sleep) systembedingt nicht hart getötet werden können.
- Ggf. Einführung eines Circuit Breakers: Nach 3 gescheiterten Timeouts wird die Speichermessung für X Minuten pausiert, um nicht sinnlos Prozesse/Threads zu starten.

### Aufwand (grob)
~0,5 Tage (Klein). Vor allem Architektur-Tests nötig, um sicherzustellen, dass die Multiprocessing-Aufrufe nicht auf die bestehende Job-Queue oder Gunicorn durchschlagen.

---

## 17. NAS-Diagnose-Checkliste auf der Startseite

Nach der kompakten NAS-Statusanzeige kann die Startseite um eine detaillierte,
aufklappbare Diagnose erweitert werden. Ziel ist mehr Transparenz bei
Netzwerk-, Tailscale-, Docker- und Mount-Problemen, ohne die normale
Startseitenansicht dauerhaft zu überladen.

### Ziel
Der Nutzer soll direkt erkennen können, an welchem Schritt die NAS-Verbindung
scheitert: Konfiguration, IP-Erreichbarkeit, Docker-/Desktop-Laufzeitmodus oder
lokaler Mount.

### Umsetzung
- Die Kachel "Systemverbindungen" erhält ein Info-Symbol oder einen kleinen
  "Details"-Schalter.
- Aufgeklappt erscheint eine Diagnose-Checkliste, zum Beispiel:
  - Einstellungen aktiviert.
  - Einhängepfad konfiguriert.
  - Haupt-IP auf Port 445 erreichbar.
  - Backup-/Tailscale-IP auf Port 445 erreichbar.
  - Netzlaufwerk lokal eingehängt.
- Im Desktop-Modus kann ein "Jetzt mounten"-Button angeboten werden, wenn das
  NAS erreichbar, aber noch nicht eingehängt ist.
- Im Docker-Modus bleiben Mount-Aktionen deaktiviert; die UI erklärt stattdessen,
  dass das NAS außerhalb des Containers als Volume bereitgestellt werden muss.
- Die API muss dafür strukturierte Diagnosedaten liefern, etwa `nas_enabled`,
  `nas_root_configured`, `checked_ips`, `reachable_ip`, `runtime_mode` und
  einen optionalen Fehler- oder Hinweistext.

### Aufwand (grob)
Klein–mittel: Backend-Diagnosevertrag, Frontend-Aufklappbereich und Tests für
Desktop-/Docker-Zustände.

---

## 18. Docker-Image veröffentlichen (GHCR/Docker Hub)

Das Docker-Profil ist der primäre Distributionskanal für NAS- und Server-Nutzer.
Nach dem lokalen Docker-Produktcheck soll das Image öffentlich und versioniert
bereitgestellt werden.

### Ziel
Nutzer können das Medienwerkzeug über ein fertiges Container-Image installieren
und später per `docker compose pull` aktualisieren.

### Umsetzung
- Image unter einem stabilen Namen in GitHub Container Registry oder Docker Hub
  veröffentlichen.
- Tags für Versionen (`v1.0`, `v1.1`, `latest`) definieren.
- `docker-compose.yml` mit klaren Volume-Beispielen und Portainer-/Synology-
  kompatibler Anleitung dokumentieren.
- Kompatibilität mit Portainer, Synology Docker-UI und Unraid testen.

### Aufwand (grob)
Mittel: Registry-Setup, Build-Pipeline, Release-Dokumentation und manuelle Tests
auf einer echten NAS-/Server-Umgebung.

---

## 19. Geführter rclone-Web-Flow

Cloud-Ziele funktionieren über `rclone`, aber der OAuth-Setup-Prozess ist aktuell
terminalnah. Für weniger technische Nutzer braucht es eine geführte Einrichtung
in der Weboberfläche.

### Ziel
Cloud-Remotes wie Google Drive oder pCloud können ohne direkten Terminalkontakt
eingerichtet, getestet und in den Einstellungen ausgewählt werden.

### Umsetzung
- Bestehende rclone-Remotes listen und in der Settings-UI auswählbar machen.
- Geführten Flow für `rclone config` bzw. OAuth-URL, Rückmeldung und
  Verbindungstest entwerfen.
- Fehlerfälle verständlich anzeigen: fehlendes rclone, abgebrochener Login,
  ungültiges Remote, Backend unterstützt `rclone about` nicht.
- Keine OAuth-Tokens im Code oder Repository speichern; Konfiguration bleibt
  nutzer- und installationsspezifisch.

### Aufwand (grob)
Mittel: UI-Flow, sichere Prozesssteuerung, Fehlerbehandlung und Tests mit
gemockten rclone-Antworten.

---

## 20. Web-Upload mit Drag & Drop

Für Nutzer, die keinen NAS-Share am Client eingebunden haben, kann ein Upload
direkt in die Weboberfläche sinnvoll sein. Für große Videodateien ist das ein
eigenständiges Feature.

### Ziel
Dateien und Ordner können über die Weboberfläche in die Inbox hochgeladen werden,
ohne dass der Nutzer vorher ein Netzlaufwerk verbinden muss.

### Umsetzung
- Upload-Dialog mit Drag & Drop, Fortschritt und Abbruchmöglichkeit.
- Chunked Uploads für große Dateien, idealerweise mit Resume nach Abbruch.
- Serverseitige Größenlimits, freie-Speicher-Prüfung und verständliche Fehler.
- Sichere Zielpfad-Auflösung innerhalb der erlaubten Inbox-Roots.
- Tests für unterbrochene Uploads, doppelte Dateinamen, unzulässige Pfade und
  sehr große Dateien.

### Aufwand (grob)
Groß: Frontend-Upload-UX, Backend-Streaming/Chunking, Speicherprüfung und
robuste Fehlerfälle.

---

## 21. Desktop-App Packaging (pywebview/PyInstaller)

Neben Docker soll später eine native Desktop-App möglich sein. Das ist getrennt
von der allgemeinen Tool-Bündelung zu betrachten, weil Fensterintegration,
Signierung und Plattformunterschiede eigene Risiken haben.

### Ziel
Das Medienwerkzeug lässt sich als macOS-/Windows-Desktop-App starten, ohne dass
Nutzer Python oder die Flask-App manuell bedienen müssen.

### Umsetzung
- `pywebview` as natives Fenster über dem bestehenden Flask-Backend prüfen.
- PyInstaller-/py2app-Builds für macOS und Windows aufsetzen.
- Tool-Pfad-Resolver mit gebündelten oder systemweiten Binaries abstimmen
  (`ffmpeg`, `rclone`; `yt-dlp` entfällt seit #100).
- Plattformhinweise dokumentieren: macOS Gatekeeper, Windows Defender False
  Positives, fehlende Notarisierung ohne Apple Developer Account.

### Aufwand (grob)
Groß: Build-Pipeline, Plattformtests, Signierungs-/Sicherheitsfragen und
Installationsdokumentation.

---

## 22. Update-Hinweise und Release Notes

Updates sollen für Docker- und spätere Desktop-Nutzer klar sichtbar und
nachvollziehbar sein.

### Ziel
Nutzer erkennen, welche Version sie verwenden, ob ein Update verfügbar ist und
was sich zwischen Versionen geändert hat.

### Umsetzung
- Version in UI und API anzeigen.
- Docker-Update-Hinweise dokumentieren (`docker compose pull` und
  `docker compose up -d`).
- Optional gegen GitHub Releases prüfen und "Update verfügbar" in der UI zeigen.
- Release Notes bzw. Changelog pro Version pflegen: neu, geändert, gefixt,
  bekannte Einschränkungen.

### Aufwand (grob)
Klein–mittel: Versionsquelle, UI-Hinweis, GitHub-Release-Abgleich und
Dokumentationsroutine.

---

## 23. Lizenz- und Drittanbieterhinweise

Bei gebündelten Tools oder veröffentlichten Docker-Images müssen Lizenzhinweise
für mitgelieferte Komponenten sauber dokumentiert werden.

### Ziel
Release-Artefakte enthalten nachvollziehbare Hinweise zu Drittanbieter-Tools und
deren Lizenzen.

### Umsetzung
- `LICENSES/` oder eine gebündelte Drittanbieter-Hinweisdatei anlegen.
- Lizenzlage für `ffmpeg` (GPL/LGPL abhängig vom Build), `rclone` (`yt-dlp`/`deno` entfallen seit #100) und
  relevante Python-/Frontend-Abhängigkeiten prüfen.
- Docker-Image und spätere Desktop-Bundles auf mitgelieferte Binaries abstimmen.
- README-/Release-Hinweise um die Lizenzinformationen ergänzen.

### Aufwand (grob)
Klein: Recherche, Dokumentation und Pflege bei neuen gebündelten Abhängigkeiten.

---

## 24. API-Key Maskierung UX (Fokus/Editierung-Verhalten) — erledigt (06.09.2026)

Wenn ein maskierter API-Key (z. B. `****1234`) im Input-Feld vom Benutzer teil-editiert wird (ohne ihn ganz zu löschen oder komplett zu ersetzen), ignoriert das Backend den Wert stillschweigend aufgrund der `is_masked()`-Prüfung. Dies kann zu Verwirrung führen, da der Benutzer denkt, er hätte den Key geändert, dieser aber unverändert bleibt.

**Umgesetzt** über den Gate-A2 Worker/Reviewer-Zyklus, Rückkanal-geprüft (scout/advocatus/produktberater). Zwei Nachbesserungsrunden (K1: Theme-Autosave-Regression, W1: Blur-Lücke) sowie eine Badge-Korrektur, alle durch die Kreativteam-Rollen verifiziert. Details und Rohoutputs unter `docs/sessions/2026-09-03-api-key-maskierung-ux/`, `docs/sessions/2026-09-05-abnahme-apikey-maskierung/`, `docs/sessions/2026-09-06-rueckblick-abnahme-apikey-maskierung/`. Bewusst zurückgestellt: Items #59 (expliziter Löschen-Button) und #60 (Theme-Fehler sichtbar). Branch: `a2/20260906T055637Z` (noch nicht gemergt).

### Ziel
Eine sauberere UX beim Editieren maskierter Werte.

### Umsetzung
- Im Frontend beim Fokussieren (`focus`-Event) oder bei der ersten Tastatureingabe (`input`-Event) den maskierten Wert automatisch verwerfen/leeren, um dem Benutzer eine saubere Neueingabe zu ermöglichen.
- Alternativ: Validierung im Frontend einbauen, die verhindert, dass teileditierte Werte, die mit `****` beginnen, abgesendet werden (mit entsprechendem Validierungshinweis).

### Aufwand (grob)
Klein: Reine Frontend-UX-Anpassung in `app.js`.

---

## 25. TV-Pfad: Angleichung der Untertitel-Erkennung

Aktuell unterscheidet sich die Erkennung von Untertiteln in der TV-Vorschau von der des Movie-Pfads.

### Ausgangslage
- Der TV-Pfad findet Untertitel in Unterordnern nur, wenn sie exakt mit dem Dateinamen der Episode beginnen (`sbasename.startswith(base_old)` in [`queue_api.py`](file:///Users/alex/Documents/Medienwerkzeug/gui/api/queue_api.py#L358-L376)).
- Fremd benannte Untertitel (z. B. `ger_forced.sub` in einem Unterordner neben `S01E01.mkv`) werden dadurch im TV-Pfad nicht als solche erkannt und zugeordnet. Sie landen am Ende zwar über die Auffangregel im Serienordner, verlieren aber ihre Sprach-/Forced-Tags.
- Im Movie-Pfad hingegen werden alle Untertitel über `sub_exts` global erfasst und whitelisted.

### Ziel
- Angleichung der TV-Untertitel-Erkennung, sodass auch im TV-Pfad unstrukturierte, aber klar zuzuordnende Untertiteldateien in Unterordnern (z. B. durch Nähe zur Episodendatei) als Untertitel erkannt und mitsamt ihren Suffixen whitelisted werden.

### Aufwand (grob)
Klein: Erweiterung des Suchmusters in der TV-Vorschau (`queue_api.py`).

---

## 26. FAQ/Dokumentation: Docker-Importquellen und Volume-Mapping beschreiben

Für Benutzer, die das Medienwerkzeug in Docker (z. B. auf einem Synology NAS) betreiben, ist die Anbindung von lokalen Import-Quellen (wie StreamFab auf dem Mac) oft eine Stolperfalle. Es soll eine detaillierte FAQ bzw. Anleitung hinzugefügt werden.

### Ziel
Verständliche Erklärung der Ordner-Pfade (Host vs. Container) und wie externe Download-Quellen (z. B. StreamFab auf dem Mac) so konfiguriert werden, dass sie über das NAS in den Docker-Container fließen.

### Umsetzung
- Ergänzung der FAQ in der Web-UI (`index.html`) um einen Eintrag zum Thema "Wie binde ich Import-Quellen in Docker ein?".
- Dokumentation der beiden Lösungswege (A: Download direkt auf das gemountete NAS, B: Zusätzliches Volume-Mapping in `docker-compose.yml`).

### Aufwand (grob)
Klein: Reine Textarbeit in `index.html` und Dokumentations-Update.

---

## 27. Web-Folder-Picker: Dynamische Titel je nach ausgewählter Kategorie

### Ziel
Beim Klick auf die Lupe zur Ordnerauswahl in den Einstellungen soll der Titel des Web-Folder-Picker-Modals kontextsensitiv angepasst werden. Statt des allgemeinen Titels "Ordner auswählen" soll z. B. angezeigt werden: "Ordner für Filme auswählen" oder "Ordner für Serien auswählen" (je nach Kategorie).

### Umsetzung
- Übergabe des Kategorie-Namens oder Typs an `openFolderPicker()`.
- Dynamische Anpassung der Überschrift im HTML-Modal via Javascript beim Öffnen.

### Aufwand (grob)
Klein: Minimale Änderung im Javascript und Modal-DOM.

---

## 28. Web-Folder-Picker: Layout-Verbreiterung & responsive Anpassungen

### Ziel
Das Modal für den Web-Folder-Picker soll auf Bildschirmen mit ausreichendem Platz breiter dargestellt werden, um tiefe Pfadstrukturen und lange Ordnernamen ohne Umbrüche lesbar anzuzeigen.

### Umsetzung
- Anpassung der CSS-Klassen bzw. Inline-Styles für das Modal (`#modal-folder-picker .mw-modal`) in `index.html`.
- Nutzung von flexiblen Breiten (z. B. `max-width: 700px` statt `500px`) und Media Queries für mobile Geräte.

### Aufwand (grob)
Klein: CSS-Stylesheets anpassen.

---

## 29. Speicherziel Syncing: Separater Zielordner pro Speicherziel

### Ziel
Beim Einrichten des Speicherziel-Syncings soll der Benutzer für jedes konfigurierte Speicherziel (z. B. NAS und pCloud) einen individuellen Zielordner festlegen können, anstatt dass ein globaler Ordner oder ein hartkodierter Standardpfad für alle genutzt wird.

### Umsetzung
- Erweiterung des Einstellungs-Modells, sodass Ordner-Pfade pro Speicherziel und Kategorie (Filme/Serien) separat abgespeichert und editiert werden können.
- Anpassung der UI in den Einstellungen, um für jede aktivierte Speicherziel-Spalte ein eigenes Pfad-Eingabefeld (mit Picker) zu rendern.

### Aufwand (grob)
Klein–mittel: UI-Raster-Anpassung und Einstellungs-Struktur-Erweiterung.

---

## 30. Cloud-Upload (rclone): Status- und Fortschritts-Feedback in der Warteschlange

- [x] **Status:** erledigt (2026-11-23 — `--stats-log-level NOTICE` + erweitertes Geschwindigkeits-Parsing inkl. `0 B/s` + Retry-Reset + Fehlerzeilen-Protokollierung + größenbasiertes Upload-Timeout in `gui/core/transfers.py`; Pipeline-Anzeige in `/api/queue` und `renderQueue` war bereits verdrahtet)

### Ziel
Während der rclone-Übertragung (z. B. zu pCloud) soll der Benutzer in der Warteschlange (Queue-UI) ein klares Feedback und idealerweise einen Fortschritt erhalten. Aktuell ist der Status in der Warteschlange während des Uploads nicht transparent genug oder zeigt den Fortschritt nicht an.

### Umsetzung
- Parsen des stdout von `rclone` (z. B. über `--use-json-log` oder Regex-Matching des normalen Fortschritts-Outputs von rclone).
- Übermittlung des aktuellen Upload-Zustands/Prozentsatzes über den Job-Status in den API-Antworten von `/api/queue`.
- Visuelle Darstellung des Ladefortschritts oder einer aktiven Upload-Animation in der Frontend-Warteschlange.

### Aufwand (grob)
Klein–mittel: Stream-Parsing von rclone und Übertragung an das Frontend.

---

## 31. NAS-Downloader-Integration (JDownloader/Download-Backend)

### Ziel
Für große Downloads soll der Datenweg optional direkt über den NAS-/Docker-Host
laufen, statt über einen am Mac gemounteten Tailscale-/SMB-Ordner:

```text
Internet -> Downloader auf dem NAS -> NAS-Download-Ordner -> Medienwerkzeug
```

Dadurch muss der Mac nicht als Durchleitungsstation dienen
(`Internet -> Mac -> Tailscale/SMB -> NAS`), und lange Downloads bleiben auch
dann stabiler, wenn der Mac schläft, getrennt wird oder die Verbindung schwankt.

### Grundsatz
Medienwerkzeug soll **nicht selbst zum vollwertigen Downloader werden**. Der
Download-Teil bleibt bei einem spezialisierten Dienst wie JDownloader, aria2,
qBittorrent oder SABnzbd. Medienwerkzeug übernimmt die Integration:

- Download-Jobs/Links an das konfigurierte Download-Backend übergeben.
- Status und Zielordner sichtbar machen.
- Fertige Downloads aus einem gemeinsamen NAS-Ordner importieren und in den
  bestehenden Verarbeitungsfluss übernehmen.

### Gewählter Ansatz: JDownloader als separater Docker-Service

JDownloader wurde als bevorzugtes Downloader-Backend festgelegt (verbreitet,
gut unterstützt). Die Schnittstelle bleibt trotzdem generisch genug, um später
weitere Backends zu ermöglichen.

- Optionalen JDownloader-Container in `docker-compose.yml` beschreiben, nicht in
  denselben Container wie Medienwerkzeug packen.
- Gemeinsames Volume definieren, z. B.
  `/volume1/Kino/Downloads:/downloads`.
- Medienwerkzeug-Einstellungen ergänzen:
  - Downloader aktiviert/deaktiviert.
  - Typ: JDownloader oder generisches Download-Backend.
  - Download-Ordner im Container.
  - Verbindungsdaten/API-Konfiguration, falls erforderlich.
- Fertige Downloads über eine Importquelle oder einen speziellen
  Downloader-Import in die Inbox bzw. Verarbeitung übernehmen.

### Risiken & Hinweise
- JDownloader/MyJDownloader-Authentifizierung und API-Zugriff müssen sauber
  behandelt werden; Zugangsdaten gehören in `.env` bzw. sichere Settings.
- Captchas, Hoster-Änderungen, Login-Cookies und Archive bleiben Aufgabe des
  Downloaders, nicht des Medienwerkzeugs.
- Der gemeinsame Download-Ordner muss als Docker-Volume korrekt gemappt sein,
  damit beide Container dieselben Dateien sehen.
- Für andere Backends sollte die Schnittstelle generisch genug bleiben, damit
  später aria2, qBittorrent oder SABnzbd möglich sind.

### Aufwand (grob)
Mittel: Docker-Compose-Erweiterung, Settings-UI, API-Anbindung an ein
Downloader-Backend, Import-/Statuslogik und Dokumentation.

---

## 32. Automatische Papierkorb-Leerung unter Docker

### Ziel
Der Docker-/NAS-Papierkorb (`.medienwerkzeug-trash`) soll optional automatisch
geleert werden, damit Dateien nicht dauerhaft nur in die Quarantäne verschoben
werden. Die Aufbewahrungszeit soll konfigurierbar sein, z. B. 2 Tage, 7 Tage
oder ein eigener Wert.

### Ausgangslage
- Aktuell werden unerwünschte Dateien und gelöschte Medien im Docker-Modus nicht
  endgültig entfernt, sondern in den sicheren Medienwerkzeug-Papierkorb auf dem
  gemappten Volume verschoben.
- Das schützt vor versehentlichem Datenverlust, führt aber dazu, dass alter Müll
  Speicherplatz belegt, bis der Papierkorb manuell geleert wird.

### Umsetzung
- Neue Einstellung für automatische Papierkorb-Leerung:
  - aktiviert/deaktiviert,
  - Aufbewahrungsdauer in Tagen,
  - optionaler Button "Papierkorb jetzt prüfen/leeren".
- Hintergrund-Job oder geplanter Cleanup beim Start, der nur Dateien löscht, die
  älter als die konfigurierte Aufbewahrungsdauer sind.
- Sicherheitsprüfung vor endgültigem Löschen:
  - Der Cleanup darf ausschließlich innerhalb des bekannten
    `.medienwerkzeug-trash`-Ordners arbeiten.
  - Pfade müssen per `realpath`/`commonpath` gegen Symlink- oder
    Pfad-Ausbrüche abgesichert werden.
  - Vor dem Aktivieren sollte ein Schreib- und Löschtest mit einer temporären
    Testdatei prüfen, ob der Container die Dateien wirklich löschen darf.
  - Wenn Rechte fehlen oder der Trash-Pfad nicht eindeutig bestimmbar ist, wird
    nicht gelöscht, sondern sichtbar geloggt/gewarnt.
- Transparenz:
  - Vor einem manuellen Leeren anzeigen, wie viele Dateien und wie viel Speicher
    betroffen wären.
  - Nach jedem Cleanup Anzahl der gelöschten Dateien und Fehler protokollieren.
  - Optional: Dry-Run-Endpunkt für Diagnose und UI-Vorschau.

### Risiken & Hinweise
- Endgültiges Löschen ist irreversibel. Deshalb nur nach explizit aktivierter
  Einstellung und nie außerhalb des Medienwerkzeug-Papierkorbs.
- Docker-PUID/PGID und NAS-Dateirechte können das Löschen verhindern. Das muss
  als eigener Diagnosefall behandelt werden, nicht als stilles Scheitern.
- Bei sehr großen Papierkörben sollte der Cleanup in Batches laufen, damit die
  Web-App nicht blockiert.

### Aufwand (grob)
Klein–mittel: Settings-Erweiterung, Cleanup-Worker, Rechte-/Pfadprüfung,
UI-Vorschau und Tests für Sicherheitsgrenzen.

---

## 33. Automatischer TVDB-Fallback für fehlende TMDB-Plots

### Ziel
Wenn für eine Serie (wie z. B. "H2O - Abenteuer Meerjungfrau") als Metadaten-Anbieter TMDB ausgewählt wird, kann es vorkommen, dass TMDB zwar Episodeninformationen wie Titel und Ausstrahlungsdatum liefert, aber keine Handlungsbeschreibungen (`overview`) gepflegt sind. In solchen Fällen soll das Backend automatisch versuchen, den fehlenden Plot über TVDB nachzuladen.

### Umsetzung
- Innerhalb der Funktionen in `mw_metadata.py` (insbesondere `fetch_episode_nfo_data`) prüfen, ob die von TMDB gelieferte Beschreibung leer ist.
- Ist sie leer, über die TMDB API (z. B. via `/tv/{id}/external_ids`) die verknüpfte `tvdb_id` abrufen.
- Einen Lookup bei TVDB für die entsprechende Serie bzw. Staffel und Episode durchführen.
- Den dort gefundenen Plot nahtlos in das Rückgabe-Ergebnis integrieren.

### Aufwand (grob)
Klein: Erweiterung in `mw_metadata.py` um eine kleine Abfrage der `external_ids` und Aufruf der bereits existierenden TVDB-Methoden als Fallback.

---

## 34. Altersfreigabe-Checks im UI deutlicher erklären

### Ziel
Wenn beim Bibliothekscheck abweichende Altersfreigaben (z. B. Schreibweisen wie `FSK-18` statt `FSK 18`) gemeldet werden, soll für den Benutzer in der UI deutlicher hervorgehoben werden, warum dies geschieht (Formatvereinheitlichung für Filter und Badges, auch wenn Medienserver wie Emby beide Formate lesen können).

### Umsetzung
- Im Frontend bei der Anzeige von `invalid_age_rating`-Hinweisen einen Tooltip oder Info-Text einblenden, der den Hintergrund (Formatvereinheitlichung) erklärt.
- Die Detail-Beschreibung in der Issue-Liste entsprechend verständlich formulieren.

### Aufwand (grob)
Klein: UI-Textänderungen.

---

## 35. Premium-Umbenennungsdialog für Health-Fixes mit Metadaten-Lookup

### Ziel
Der aktuelle Umbenennungs-Quick-Fix im Health-Dashboard nutzt ein einfaches Browser-Eingabefenster (`prompt()`). Dieses soll durch ein stilvolles Medienwerkzeug-eigenes Modal ersetzt werden, das Fehleingaben verhindert, Sicherheits-Bestätigungen verlangt und intelligente Metadaten-Suchen direkt integriert.

### Umsetzung
- **Echtes UI-Modal:** Das standardmäßige JavaScript-Prompt durch ein passendes HTML-Modal ersetzen, welches sich gestalterisch nahtlos in das Medienwerkzeug-Design (Glasmorphismus) einfügt.
- **Sicherheits-Bestätigungsdialog:** Vor dem physischen Umbenennen auf dem NAS wird dem Benutzer eine Vorschau angezeigt ("Sicher? Folgende Dateien werden umbenannt: ..."), um unbeabsichtigte Tippfehler abzufangen.
- **Bereinigter Namensvorschlag:** Vorbefüllung des Eingabefeldes mit einem bereinigten Namensvorschlag (z. B. Punkte durch Leerzeichen ersetzen, Jahr in Klammern setzen), analog zur Logik bei der normalen Metadatensuche.
- **Metadaten-Lookup:** Integration einer Live-Suchmaske für TMDb/TVDB im Modal. Findet der Benutzer den korrekten Titel online, kann er diesen mit einem Klick als Zielnamen für den Umbenennungs-Prozess übernehmen.

### Aufwand (grob)
Klein–mittel: UI-Modal entwerfen, API um eine Bestätigungsvorschau erweitern und Suche im Modal anbinden.

---

## 36. Health-Dashboard: Gruppierung, Massen-Fixes (Batch) & Auto-Korrektur [ERLEDIGT]

### Status: Erledigt (im Rahmen von Phase 2.5a & 2.5b / Wartungs-Cockpit-Refactoring)

### Ziel
Bei großen Medienbibliotheken können Hunderte von Health-Warnungen auftreten. Die manuelle Behebung jedes einzelnen Befunds ist extrem zeitaufwendig. Das Dashboard soll durch Gruppierungsfunktionen, Massen-Bearbeitung (Batch-Actions) und eine intelligente Auto-Korrektur erweitert werden, um das Beheben von Massen-Issues drastisch zu beschleunigen.

### Umsetzung
- **Fehler-Gruppierung im UI:** Optionale Umschaltung der Befund-Liste von der pfadbasierten Sortierung hin zu einer Gruppierung nach Fehlertyp (z. B. alle "Ungültige Altersfreigabe" zusammen anzeigen).
- **Massen-Aktionen (Batch-Fixes):** Einführung von Sammel-Aktionen über Checkboxen oder direkt für ganze Fehler-Gruppen (z. B. "Alle FSK-Schreibweisen der Gruppe auf einmal korrigieren").
- **Intelligente Auto-Korrektur (Heuristik):**
  - Automatisches Ersetzen offensichtlicher Schreibfehler (z. B. das Entfernen von Bindestrichen bei `FSK-18` -> `FSK 18` oder Angleichungen von Kleinschreibung).
  - Nur bei nicht eindeutig behebbaren Fehlern (z. B. völlig fehlenden Werten oder unbekannten Ratings) wird der Benutzer zur manuellen Auswahl/Bestätigung aufgefordert.
- **Hintergrund-Batch-Job:** Die Massenänderungen werden asynchron im Hintergrund durchgeführt, um Timeouts bei Hunderten von Dateiänderungen zu verhindern.

### Aufwand (grob)
Mittel: Anpassung der Health-UI (Gruppierungs-Logik, Checkboxen), Backend-Batch-API und Implementierung von Auto-Fix-Heuristiken.

---

## 37. Docker-Schonmodus bei UI-Aktivität (Transfers drosseln)

### Ziel
Wenn Medienwerkzeug auf einem NAS per Docker läuft, sollen lange Hintergrundjobs
die Bedienung der Weboberfläche nicht spürbar ausbremsen. Kopier-,
Verschiebe- und Upload-Vorgänge sollen automatisch gedrosselt werden, sobald der
Benutzer aktiv mit der App arbeitet, und danach wieder normal weiterlaufen.

### Ausgangslage
- Große Transfers über `rsync`, `rclone` oder den Python-Copy-Fallback belasten
  NAS-I/O, Netzwerk und CPU.
- Währenddessen können andere UI-Aktionen, Vorschauen oder Bibliotheksabfragen
  träge wirken, obwohl die App grundsätzlich weiterläuft.
- Docker-/Container-Limits wären möglich, sind aber nur grobe Systemgrenzen und
  reagieren nicht darauf, ob gerade jemand die Oberfläche nutzt.

### Umsetzung
1. **Aktivitäts-Signal erfassen:**
   - Frontend sendet bei relevanter Nutzung (Navigation, Vorschau, Settings,
     Bibliotheksabfragen) ein leichtgewichtiges Aktivitäts-Signal oder nutzt einen
     bestehenden Status-Endpunkt zur Aktualisierung eines `last_interaction_at`.
   - Backend hält daraus einen kurzen "interaktiven Zeitraum" (z. B. 30-60
     Sekunden) abgeleitet.
2. **Transfer-Drosselung:**
   - `run_rsync_with_progress()` nutzt bei aktiver UI einen reduzierten
     `--bwlimit`-Wert.
   - `copy_to_cloud_target()` nutzt bei aktiver UI einen reduzierten
     `rclone --bwlimit`-Wert.
   - `run_copy_fallback()` kopiert in Chunks und legt bei aktiver UI kleine
     Pausen ein, damit lokale NAS-I/O nicht dauerhaft saturiert.
3. **Settings:**
   - Konfigurierbare Werte für Idle- und Aktiv-Bandbreite, z. B.
     `background_transfer_limit_idle_mbps`,
     `background_transfer_limit_active_mbps` und
     `interactive_throttle_seconds`.
   - Gute Defaults: im Desktop-Modus aus oder sehr großzügig, im Docker-Modus
     aktivierbar mit moderatem Aktiv-Limit.
4. **Queue-/Statusanzeige:**
   - In der Warteschlange sichtbar machen, wenn ein Transfer gerade im
     Schonmodus läuft ("gedrosselt wegen UI-Aktivität").
   - Logs sollen klar zeigen, wann und mit welchem Limit gedrosselt wurde.

### Risiken & Hinweise
- Bandbreitenlimits helfen vor allem bei Netzwerk- und I/O-Druck; CPU-lastige
  `ffmpeg`-Konvertierungen brauchen ggf. separat begrenzte Threads oder
  Priorität.
- Ein laufender `rsync`/`rclone`-Prozess kann seine Parameter nicht ohne Weiteres
  nachträglich ändern. Für Version 1 reicht daher ein Limit pro Transferstart;
  dynamische Anpassung während eines laufenden Transfers wäre eine zweite Stufe
  oder müsste über eigene Copy-Schleifen erfolgen.
- Die Drosselung darf keine Timeouts verursachen und muss in Fortschritt/Logs
  transparent bleiben.

### Aufwand (grob)
Klein–mittel: Settings-Erweiterung, Aktivitätsstatus im Backend, `bwlimit` für
`rsync`/`rclone`, gedrosselter Python-Copy-Fallback, UI-/Queue-Hinweis und Tests
für die Limit-Auswahl.

---

## 38. Intelligente Pipeline-Parallelisierung bei langen Uploads

- [x] **Status:** erledigt (2027-01-01, ?v=177)
- **Umsetzung (E1 + E2 + Sprach-Nachzug):**
  - **Entkoppelte Upload-Spur für sekundäre Speicherziele (E1):** Persistente Sekundärphase pro Job (`SECONDARY_JOB_STATUSES` bei unverändertem `ACTIVE_JOB_STATUSES`), selbststartender Single-Flight-`secondary_transfer_worker` aus `outbox_dir`, Zeitfenster (`immediate` / `window` inkl. Mitternachts-Überlauf & Soft-Cutoff / `after_primary` mit Outbox-Schwellwert-Notbremse), Outbox-Aufräumschutz & Kollisionsschutz, Auth-Sofortstopp (`auth_required`), Transfer-only-Retry sowie `POST /api/queue/upload-now` und `POST /api/queue/secondary-pause`.
  - **Frontend & Steuerung (E2):** Sektion „Sekundäres Speicherziel (Cloud- & Backup-Uploads)“ in Tab 3 „Verarbeitung & Ansicht“ inkl. `savedSettingsSnapshot`-Isolation, Klartext-Modus, Badge „Sekundäres Speicherziel · Cloud via rclone“ & 1-Klick-Sprunglink auf Cloud-Zielkarten in Tab 1, kompakte `#queue-secondary-bar` und Ein-Karten-Darstellung in `#queue-panel`, gedämpftes Kopfzeilen-Badge `.mw-queue-badge-calm` bei ruhig geparkten Sekundärjobs sowie ruhige Modus-Hinweise im Film- und Serien-Assistenten (`gui/static/js/secondary_queue_ui.js`, synchroner Cache-Buster `?v=177`).

### Ziel
Lange pCloud-/rclone-Uploads sollen die komplette Verarbeitungskette nicht
blockieren. Wenn ein Projekt lokal fertig vorbereitet ist und nur noch in die
Cloud hochlädt, soll Medienwerkzeug bereits mit geeigneten Schritten des nächsten
Jobs beginnen können, ohne das NAS durch unkontrollierte Parallelität zu
überlasten.

### Ausgangslage
- Die aktuelle Verarbeitung ist stark job-orientiert: Ein Job durchläuft
  Metadaten, Konvertierung, NAS-Kopie und Cloud-Upload weitgehend als eine
  zusammenhängende Sequenz.
- Gerade Cloud-Uploads können im Vergleich zu lokaler Konvertierung oder NAS-Kopie
  sehr lange dauern.
- Während eines langen Uploads wären manche Schritte des nächsten Jobs sinnvoll
  möglich, z. B. Metadaten/Vorschau vorbereiten, eine einzelne Konvertierung
  starten oder lokal/NAS-seitig kopieren.

### Grundsatzentscheidung
Parallelisierung ist sinnvoll, aber nur **phasen- und ressourcenbewusst**:
- **Gut parallelisierbar:** Ein laufender Cloud-Upload plus Vorbereitung oder
  Konvertierung des nächsten Jobs.
- **Vorsichtig parallelisieren:** Cloud-Upload plus NAS-Kopie, da beide Netzwerk
  und Datenträger belasten können.
- **Eher vermeiden:** mehrere große `ffmpeg`-Konvertierungen gleichzeitig auf
  schwachen NAS-CPUs oder mehrere gleichzeitige große Uploads ohne Limit.

### Umsetzung
1. **Pipeline-Phasen trennen:**
   - Jobs intern in Phasen modellieren: `metadata`, `convert`, `local_move`,
     `nas_transfer`, `cloud_upload`, `cleanup`.
   - Eine Phase kann abgeschlossen sein, obwohl spätere Transfer-Phasen noch
     laufen.
2. **Ressourcenklassen einführen:**
   - CPU-lastig: `ffmpeg`, Medienscan mit `ffprobe`.
   - I/O-lastig: lokale Moves, Python-Copy-Fallback, NAS-Kopie.
   - Netzwerk-lastig: `rclone`/Cloud-Upload, ggf. `rsync` auf NAS.
   - Pro Klasse ein konfigurierbares Parallelitätslimit.
3. **Scheduler statt rein sequenzieller Queue:**
   - Die Queue startet die nächste zulässige Phase, wenn genug Ressourcenbudget
     frei ist.
   - Beispiel: Ein Cloud-Upload belegt `network_cloud=1`, blockiert aber nicht
     zwingend `cpu_convert=1`.
   - Standard unter Docker konservativ halten: ein CPU-Job, ein Cloud-Upload,
     maximal ein weiterer leichter Vorbereitungs-/NAS-Schritt.
4. **Status und Bedienbarkeit:**
   - Warteschlange zeigt Phasen separat an, z. B. "Job A lädt in pCloud hoch,
     Job B konvertiert bereits".
   - Abbrechen/Wiederholen muss phasenbewusst bleiben: Ein fehlgeschlagener
     Upload darf nicht den bereits erfolgreich vorbereiteten lokalen Jobzustand
     verlieren.
5. **Zusammenspiel mit #37:**
   - Wenn UI-Aktivität erkannt wird, werden laufende Transfer-Phasen gedrosselt.
   - Der Scheduler darf bei aktivem Schonmodus keine neuen schweren Transferphasen
     starten, sondern bevorzugt leichte Vorbereitung oder wartet.

### Risiken & Hinweise
- Mehr Parallelität kann die gefühlte Geschwindigkeit verbessern, aber bei
  schwacher NAS-Hardware auch das Gegenteil bewirken. Deshalb konservative
  Defaults und klare Settings.
- Fehlerbehandlung wird anspruchsvoller: Phasen müssen idempotent sein, damit ein
  Upload wiederholt werden kann, ohne lokale Dateien erneut falsch zu verschieben.
- Cleanup darf erst laufen, wenn alle benötigten Zielphasen abgeschlossen sind.
  Sonst könnten Quelldaten entfernt werden, während ein späterer Upload noch
  darauf angewiesen ist.
- Dieses Feature sollte nicht vor der bestehenden Queue-/Transfer-Stabilität
  umgesetzt werden; es greift tief in Job-Lifecycle und Statusanzeige ein.

### Aufwand (grob)
Mittel: Scheduler-/Queue-Erweiterung, Phasenmodell, Ressourcenlimits,
phasenbewusste Statusanzeige, Wiederaufnahme-/Fehlerlogik und Tests für
Parallelitätsgrenzen.

## 39. Frontend-Resilienz: Double-Check bei vereinzelten 401-Fehlern

**Einordnung / Priorität:** Defense-in-Depth, niedrige Priorität. Die ursprünglich beobachteten "Phantom-Logouts" hatten eine Backend-Ursache (`session.clear()` schickte auf cookielosen Requests einen `Set-Cookie`-Lösch-Header und löschte so das gültige Login-Cookie). Diese Ursache ist in `gui/core/auth_middleware.py` (siehe Kommentar zum Set-Cookie-Löschproblem) behoben. Dieser Eintrag adressiert nur noch die verbleibende Sprödigkeit im Frontend, nicht den eigentlichen Bug.

**Problem:**
Der globale `fetch`-Interceptor in `gui/static/app.js` (siehe `response.status === 401`) ruft bei *jedem* 401 hart `showLoginScreen()` auf — auch wenn das Session-Cookie intakt ist und nur eine einzelne Hintergrundanfrage (Statistiken, Logs) abgewiesen wurde. Mögliche Auslöser für ein vereinzeltes 401 ohne echten Sessionverlust: ein `fetch()` ohne `credentials`, `SameSite`-Konflikte, Safari ITP oder ein abgelaufenes Cookie. (Ein VPN gehört ausdrücklich *nicht* dazu — es arbeitet auf Netzwerkebene und verändert keine HTTP-Header.)

**Ziel:**
Ein einzelnes 401 soll nicht mehr sofort zum Login-Screen führen, solange die Session laut Server noch gültig ist.

**Lösungsskizze:**
1. Im Interceptor bei `401` (außer von `/api/auth/status` selbst) nicht mehr blind `showLoginScreen()` aufrufen.
2. Stattdessen die bestehende `checkAuthStatus()`-Logik wiederverwenden (nicht zweite Implementierung bauen) und als **Single-Flight** ausführen: bei mehreren parallelen 401 nur *eine* gemeinsame `/api/auth/status`-Abfrage laufen lassen, sonst droht ein Anfrage-Sturm und flackernder Login-Screen.
3. Meldet der Server `authenticated: false` → `showLoginScreen()`.
4. Meldet der Server `authenticated: true` → den **ursprünglichen Request einmal wiederholen**, statt den Fehler still zu schlucken. Schlägt auch der Retry fehl, einen sichtbaren transienten Hinweis zeigen (kein stilles Scheitern — Hausregel).
5. Offene Frage für die Umsetzung: `/api/auth/status` und der gescheiterte Originalrequest können legitim widersprechen (Session läuft dazwischen ab). Verhalten in diesem Grenzfall bewusst festlegen.

---

## 40. Mediathek-Episoden-Sync: Vorzeitiger Abbruch bei unauflösbaren URLs (erledigt)

**Einordnung / Priorität:** Klein, funktionale Absicherung.

**Problem:**
Falls `resolve_mediathek_url_topic()` in `fetch_mediathek_episodes()` für eine URL `None` zurückliefert (weil die URL unauflösbar ist), läuft der Funktionskörper von `fetch_mediathek_episodes()` derzeit weiter. Dadurch wird die rohe URL (da `resolved is None` das `topic` nicht überschreibt) als Suchbegriff an MediathekViewWeb gesendet. Dies führt zu einer überflüssigen Netzwerkanfrage und liefert am Ende immer `{}` zurück.

**Ziel:**
Unnötige Netzwerkanfragen an die MediathekViewWeb-API bei unauflösbaren URLs vermeiden und den Fehlschlag strukturiert abbrechen und loggen.

**Lösungsskizze:**
In `gui/mw_metadata.py` innerhalb von `fetch_mediathek_episodes(topic)`:
1. Wenn `topic` als URL erkannt wird:
2. Rufen wir `resolved = resolve_mediathek_url_topic(topic)` auf.
3. Ist `resolved is None` (Auflösung gescheitert), brechen wir die Funktion sofort ab (`return {}`) und geben eine entsprechende Warnmeldung im Log aus (`print(f"Skipping episode sync: URL {topic} could not be resolved to a topic", file=sys.stderr)`).

---

## 41. Explizites Umbenennen bestehender NAS-Serienordner

**Einordnung / Priorität:** Komfort- und Sicherheitsfeature. Nicht Teil der
aktuellen Serienverarbeitung: Das Feld "Serienname / Ordnername auf NAS
(anpassbar)" legt nur den Zielordnernamen für neue Dateien fest und benennt
keinen bestehenden NAS-Ordner um.

**Problem:**
Wenn ein bestehender Serienordner auf dem NAS einen langen oder falschen Namen
hat, kann Medienwerkzeug aktuell neue Dateien in einen neuen Zielordner schreiben,
aber den vorhandenen Hauptordner nicht bewusst umbenennen. Das kann zu parallelen
Ordnern führen, z. B. `Entdeckung der Welt (Natur und Tiere) - Serengeti` und
`Serengeti`.

**Ziel:**
Ein separater, expliziter Befehl zum Umbenennen eines bestehenden NAS-
Serienordners. Diese Aktion darf nicht automatisch über das anpassbare
Zielordner-Feld ausgelöst werden.

**Lösungsskizze:**
1. In der Serienansicht oder im NAS-Renaming-Bereich einen Button anbieten:
   `Bestehenden NAS-Ordner umbenennen`.
2. Vor Ausführung eine klare Vorschau anzeigen:
   `Alter Ordner -> Neuer Ordner`, inklusive vollständigem NAS-Pfad.
3. Sicherheitsbestätigung verlangen, weil es eine echte Dateisystem-Operation
   auf dem NAS ist.
4. Zielkonflikte prüfen: Wenn der neue Ordner bereits existiert, nicht blind
   überschreiben. Stattdessen Zusammenführen/Abbrechen als bewusste Entscheidung
   anbieten.
5. Operation mit Transaktionslog erfassen und, soweit möglich, Rollback anbieten.
6. `tvshow.nfo` und App-eigene `mw_data` erhalten; keine kuratierten NFO-Felder
   überschreiben.

**Risiken & Hinweise:**
- Ein `os.rename` auf demselben NAS-Volume ist schnell, bleibt aber riskant bei
  falschem Zielnamen oder konkurrierenden Zugriffen durch Emby/Jellyfin.
- Ordner-Merge ist deutlich gefährlicher als reines Umbenennen und sollte
  entweder separat bestätigt oder zunächst nicht implementiert werden.
- Die aktuelle UI sollte bis dahin klar kommunizieren, dass das anpassbare Feld
  nur ein Zielordnername für neue Dateien ist.

### Aufwand (grob)
Mittel: Backend-Endpunkt, Sicherheitsvorschau, Konfliktprüfung, Transaktionslog,
UI-Button, Tests mit temporärer NAS-Struktur.

---

## 42. Absolute Nummerierung: Episoden einschieben und nachfolgende Folgen verschieben

**Einordnung / Priorität:** Komfortfeature für Serien mit absoluter Nummerierung
oder flacher Mediathek-/YouTube-Nummerierung.

**Problem:**
Bei absolut nummerierten Serien kann später eine fehlende Episode auftauchen, die
zwischen bestehende Folgen gehört. Beispiel: Vorhanden sind `1, 2, 3, 4, 5`; eine
neue Episode soll als neue `2` eingefügt werden. Dann müssen die bisherigen
Folgen `2, 3, 4, 5` kontrolliert zu `3, 4, 5, 6` verschoben werden, ohne Dateien,
Untertitel oder NFOs zu verlieren.

**Ziel:**
Ein Werkzeug, das einen Einfügepunkt auswählt, alle betroffenen nachfolgenden
Episoden in der richtigen Reihenfolge umnummeriert und danach die neue Episode
an der freien Position einordnet.

**Lösungsskizze:**
1. Bestehende Episoden aus einem Serienordner scannen und absolute Nummern aus
   Dateinamen/NFOs erkennen.
2. UI-Dialog: `Neue Episode bei Nummer N einschieben`.
3. Vor Ausführung eine vollständige Umbenennungs-/Verschiebevorschau anzeigen,
   z. B. `2 -> 3`, `3 -> 4`, `4 -> 5`, `5 -> 6`.
4. Umbenennung in zwei Phasen durchführen:
   - zuerst alle betroffenen Dateien in temporäre, kollisionsfreie Namen
     verschieben,
   - danach in die finalen Zielnamen verschieben.
5. Zugehörige Sidecars mitbewegen: `.nfo`, Untertitel, Poster/Companion-Dateien,
   soweit sie dem Episoden-Basename folgen.
6. NFOs aktualisieren, aber kuratierte Inhalte erhalten.
7. Transaktionslog + Rollback anbieten.

**Risiken & Hinweise:**
- Direkte Umbenennung in aufsteigender Reihenfolge erzeugt Kollisionen; deshalb
  ist die temporäre Zwischenphase Pflicht.
- NFO-Updates müssen defensiv sein: Episodennummern ändern, manuelle Titel/Plots
  erhalten.
- Erst mit Vorschau und Tests für Lücken, doppelte Nummern und fehlende Sidecars
  umsetzen.

### Aufwand (grob)
Mittel: Scanner, Kollisionsstrategie, Transaktionslog, UI-Vorschau, NFO-
Teilupdate und Regressionstests.

---

## 43. Film-Überschreibschutz auf dem NAS (Warnung & Quarantäne-Absicherung)

**Einordnung / Priorität:** Datensicherheits- und UX-Feature zur Vermeidung von ungewolltem Datenverlust beim Kopieren auf das NAS.

**Problem:**
Zuvor gab es keine Warnfunktion oder automatische Papierkorb-Absicherung, wenn Filme auf dem NAS bereits existierten. Dies führte dazu, dass ältere/bessere Filmversionen durch minderwertige oder falsche Dateien unwiderruflich per `rsync --inplace` überschrieben wurden.

**Ziel:**
Eine detaillierte Warnung in der UI mit Medienvergleichstabelle sowie eine automatische Quarantäne (Verschieben der kollidierenden Dateien in `.medienwerkzeug-trash`) vor jedem Kopiervorgang.

**Umsetzung:**
1. API-Vorschau (/api/preview_process): Existenzprüfung der neuen Dateinamen auf dem NAS. Bei Kollision wird eine Plaintext-Vergleichstabelle (Größe, Auflösung, Video-/Audio-Codec, Bitrate, Dauer und Qualitätseinschätzung) generiert und in `preview["warning"]` abgelegt.
2. Zentraler Überschreibschutz in `transfers.py` mit Opt-in `protect_existing`: Verschiebt alle kollidierenden Dateien vorab in den Quarantäne-Papierkorb. Bei einem Quarantäne-Fehler bricht der gesamte Transfer hart ab, um Datenverlust zu verhindern.
3. Worker-Integration: Aktivierung von `protect_existing=True` im Worker ausschließlich bei NAS-Zielen für Filme.
4. UI-Verbesserungen: Einzeldateien werden typisiert mit dem Symbol `🎥` statt `📁` gelistet, und die Lösch-Bestätigungstexte passen sich an.
5. Unit-Tests: Vollständige Testabdeckung für Vorschau-Tabellen, Heuristiken, Einzeldateien-Importe und Quarantäne-Fehler-Abbrüche.

### Aufwand (grob)
Klein-Mittel: FFmpeg/ffprobe Metadaten-Extraktion, transfers.py Härtung, get_cleaner_suggested_query Heuristik, UI-Icons und Integrationstests.

---

## 44. VAAPI-High-Quality-Modus bis QP 18 (erledigt)

**Einordnung / Priorität:** Qualitätsverbesserung für Docker-/NAS-Installationen
mit VAAPI-Hardware-Encoding.

**Problem:**
Die aktuelle Qualitäts-Skala endet bei `100` und mapped VAAPI dort auf `QP 22`.
Das ist bereits sehr gut, bietet aber keinen Spielraum für besonders kritische
Archiv-Konvertierungen, bei denen Alex bewusst größere Dateien zugunsten maximaler
visueller Qualität akzeptiert.

**Ziel:**
Die höchste VAAPI-Qualität soll optional bis `QP 18` reichen. `QP 22` bleibt ein
sinnvoller Standard für sehr gute Qualität, während `QP 18` als bewusst
größerer High-Quality-/Archivbereich verfügbar wird.

**Umsetzung:**
1. VAAPI-Qualitätsmapping in `gui/core/media.py` so anpassen, dass der obere
   Bereich der Skala bis `QP 18` reicht.
2. UI-Text prüfen: klar erklären, dass kleinere QP-Werte bessere Qualität und
   größere Dateien bedeuten.
3. Größenprognose und Konvertierung müssen dasselbe Mapping verwenden.
4. Tests in `tests/test_docker_conversion.py` für die neuen Eckwerte ergänzen
   (`quality=100 -> QP 18`, sinnvolle Zwischenwerte).
5. Falls das bestehende `100`-Verhalten bewusst kompatibel bleiben soll:
   alternativ einen Expertenmodus oder Preset "Archivqualität" vorsehen, statt
   das Standard-Mapping still zu ändern.

### Risiken & Hinweise
- `QP 18` kann Dateien deutlich vergrößern, ohne bei jedem Material sichtbar
  besser auszusehen.
- VAAPI-QP ist nicht 1:1 mit libx265-CRF vergleichbar; die UI sollte keine
  Gleichsetzung mit `CRF 18` versprechen.
- Auf schwächerer NAS-Hardware kann sehr hohe Qualität längere Laufzeiten oder
  höhere Last verursachen.

### Aufwand (grob)
Klein: Mapping, UI-Hinweis, Regressionstests und kurze manuelle Probe mit einer
Testdatei.

---

## 45. Startseite: Inbox/Outbox aufräumen, Speicherbelegung & Quarantäne-Onboarding

**Einordnung / Priorität:** Bedien- und Betriebsverbesserung für den Alltag,
besonders bei Docker-/NAS-Nutzung mit begrenztem Speicherplatz.

**Problem:**
Inbox, Outbox und Quarantäne können Speicher belegen, ohne dass dies direkt auf
der Startseite sichtbar oder schnell bedienbar ist. Gerade nach mehreren Imports,
fehlgeschlagenen Verarbeitungen oder Quarantäne-Aktionen muss Alex aktuell an
mehreren Stellen prüfen, wo Speicher verbraucht wird und wie er wieder frei wird.

**Ziel:**
Die Startseite soll klar zeigen, wie viel Speicher Inbox und Outbox belegen, und
sichere Aufräumaktionen anbieten. Zusätzlich soll das Onboarding die Einstellung
für das Löschen bzw. automatische Leeren der Quarantäne sichtbar machen, damit
neue Installationen diese Entscheidung bewusst treffen.

**Umsetzung:**
1. **Dashboard-Speicherbelegung:** Belegung von Inbox und Outbox getrennt im
   Dashboard anzeigen, inklusive Lade-/Fehlerzustand und verständlicher
   Größenformatierung.
2. **Startseiten-Aktionen:** Buttons zum Löschen/Aufräumen von Inbox- und
   Outbox-Dateien auf der Startseite ergänzen.
3. **Sicherheitsdialog:** Vor dem Löschen klar anzeigen, welcher Ordner betroffen
   ist, wie viel Speicher frei würde und ob Dateien endgültig gelöscht oder in
   die Quarantäne verschoben werden.
4. **Onboarding:** Einstellung für Quarantäne-Löschung bzw. automatische
   Quarantänebereinigung im Onboarding aufnehmen, besonders für Docker/NAS-
   Setups.
5. **Backend:** Endpunkte eng begrenzen: nur konfigurierte Inbox/Outbox-Pfade
   erlauben, Symlink-/Pfad-Breakouts verhindern und laufende Jobs berücksichtigen.
6. **Tests:** Unit-Tests für Pfadgrenzen, leere Ordner, fehlende Ordner,
   blockierte Löschung bei laufenden Jobs und UI-/API-Fehlerzustände ergänzen.

### Risiken & Hinweise
- Löschaktionen auf der Startseite sind gefährlich, wenn sie zu leicht auslösbar
  sind. Deshalb sind Vorschau, Bestätigung und klare Bezeichnung Pflicht.
- Im Docker-Modus muss die Aktion mit der bestehenden Quarantäne-Logik
  harmonieren und darf keine Host-Pfade außerhalb der erlaubten Mounts anfassen.
- Die Speicherberechnung darf bei großen Ordnern die Oberfläche nicht blockieren;
  ggf. Cache oder Hintergrundberechnung nutzen.
- **Nachtrag 08.10.2026 (Rückkanal-Abnahme #64, `docs/sessions/2026-10-08-roadmap64-65-inbox/rueckkanal-64.md`):**
  - Seit #64 liefert `/api/inbox/analyze` je Eintrag `total_size`; eine Summenzeile „Inbox: N GB in M Projekten“ (K2), optional nach Medientyp aufgeschlüsselt (K3), ist damit als kleine Vorstufe zu Punkt 1 („#45 light“, ohne Löschaktionen) möglich.
  - Größen-Semantik vereinheitlichen (R1): `total_size` zählt nur Videodateien, die Kopf-Größe `inbox_size_gb` (`gui/core/helpers.py:514–530`) alle Dateien. Bei der Umsetzung von Punkt 1 eine einheitliche, beschriftete Größe festlegen.
- **Verwandter Ausbau (#107):** Sync-Status-Erkennung („bereits synchronisiert“), proaktiver Aufräum-Vorschlag beim Start/regelmäßig sowie projektbezogene Gruppierung im Aufräum-Dialog sind als eigenständiger Folgepunkt unter **#107** erfasst.

### Aufwand (grob)
Klein–mittel: Dashboard-Metriken, Startseitenbuttons, Bestätigungsdialog,
Onboarding-Feld, sichere Backend-Endpunkte und Regressionstests.

---

## 46. Profile-Dropdown: Frisch erstellte Serien-Profile sofort in der UI zur Verfügung stellen (ohne Page-Reload)

**Einordnung / Priorität:** UX-Verbesserung für die Sendezentrale (Serienimport).

**Problem:**
Wenn ein Benutzer ein neues Serien-Profil erstellt (durch Ausführen einer neuen Serie), wird dieses Profil auf dem Server gespeichert, aber die Liste der Profile im clientseitigen Dropdown (`series-local-profile-select`) wird nicht live aktualisiert. Möchte der Benutzer direkt danach eine weitere Staffel derselben Serie verarbeiten, taucht das neu erstellte Profil im Dropdown erst nach einem Neuladen der Seite auf.

**Ziel:**
Frisch angelegte oder aktualisierte Profile sollen sofort und ohne Neuladen der Seite im Dropdown "Lokales Profil wählen" (sowie der Profil-Suche) zur Verfügung stehen.

**Umsetzung:**
1. **Dropdown-Update nach Speichern:** Nach dem erfolgreichen POST auf `/api/profile` (in `btn-preview-execute`) soll die Funktion `populateLocalProfilesDropdown()` aufgerufen werden, um die Liste der Profile im Client im Hintergrund neu zu laden und das Dropdown zu aktualisieren.
2. **Synchronisation bei UI-Aktionen:** Auch bei anderen relevanten Aktionen (z.B. Erstellung oder Änderung von Profilen) sicherstellen, dass die lokale Liste `allLocalProfiles` und das Dropdown synchron bleiben.

### Risiken & Hinweise
- Keine nennenswerten Risiken. Es handelt sich um ein rein clientseitiges Update der Dropdown-Werte über bestehende API-Endpunkte.

### Aufwand (grob)
Klein: Aufruf der bestehenden Funktion `populateLocalProfilesDropdown()` nach dem Speichern des Profils integrieren und testen.

---

## 47. Mediathek-URL-Auflösung: Untertitel / Trennstrich-Titel mit übernehmen

- [x] **Status:** erledigt (2026-12-08, `docs/sessions/2026-12-08-doku-assistent-93/` — gehärteter Mediathek-HTML-Abruf `_fetch_mediathek_html_safe` mit 18-Sender-Whitelist, IP-/Tailscale-Prüfung je Redirect-Hop, max. 3 Redirects, 5-s-Timeout und 1,5-MiB-Limit sowie strukturierter Metadaten-Resolver `resolve_mediathek_url_metadata` mit JSON-LD/`og:title`/`og:description`-Auswertung unter Erhalt von Untertiteln und Bereinigung bekannter Sender-Suffixe; Integration in `/api/search` inkl. TMDb-/OFDb-Direkt-Links und Schritt 1 des Film-/Doku-Assistenten)

**Einordnung / Priorität:** UX/Metadaten-Verbesserung bei der URL-Einspeisung.

**Problem:**
Bei der URL-Auflösung von Mediathek-Links (z. B. ARD/ZDF) in `resolve_mediathek_url_topic` (in [mw_metadata.py](file:///Users/alex/Documents/Medienwerkzeug/gui/mw_metadata.py#L2497-L2500)) wird der Titel beim ersten Vorkommen von Trennzeichen (` - `, ` | `, ` • `) abgespalten und der Rest verworfen.
Dadurch wird z. B. aus `"Faszination Tiefsee - Expedition zum Grund der Meere"` nur `"Faszination Tiefsee"` extrahiert, wodurch der eigentliche Doku-Titel verloren geht.

**Ziel:**
Der vollständige Titel inklusive Untertitel (z. B. `"Faszination Tiefsee - Expedition zum Grund der Meere"`) soll erhalten bleiben bzw. intelligent zusammengeführt werden, anstatt nach dem ersten Trennzeichen abzuschneiden. Trennstriche für Sendernamen (z. B. `- ARD Mediathek`) müssen natürlich weiterhin bereinigt werden.

**Umsetzung:**
1. **Splitting-Logik anpassen:** In [mw_metadata.py](file:///Users/alex/Documents/Medienwerkzeug/gui/mw_metadata.py#L2497) die rigorose Trennung am ersten Separator überarbeiten. Zum Beispiel prüfen, ob der hintere Teil ein eigenständiger Episoden-/Doku-Titel ist, oder das Abschneiden ganz unterbinden bzw. konfigurierbar machen.
2. **Tests anpassen:** Die Testfälle in [test_mediathek_url_resolution.py](file:///Users/alex/Documents/Medienwerkzeug/tests/test_mediathek_url_resolution.py) erweitern, um sicherzustellen, dass Titel mit gewünschten Untertiteln (wie `"Faszination Tiefsee - Expedition zum Grund der Meere"`) korrekt aufgelöst werden und nicht fälschlicherweise beschnitten werden.

### Risiken & Hinweise
- Es muss aufgepasst werden, dass unerwünschte Suffixe (wie ` - ARD` oder ` - Sendung verpasst?`) weiterhin sauber entfernt werden.
- Die Heuristiken dürfen bei anderen Shows keine falschen Titel erzeugen.

### Aufwand (grob)
Klein: Anpassung der Regex- bzw. String-Splitting-Logik in `mw_metadata.py` und Anpassung der Unit-Tests.

---

## 48. Health-Scan: Qualitäts-, Bitrate- & Audiospur-Prüfung definieren und markieren

**Einordnung / Priorität:** Qualitätskontrolle und Bibliotheks-Hygiene.

**Problem:**
Bisher prüft der Bibliotheks-Scan (Health-Scan) vor allem das Namensschema und fehlende Dateien (wie NFOs oder Artworks). Es gibt jedoch keine Qualitätsprüfung der Videodateien selbst. Dateien mit einer unzureichend niedrigen Bitrate oder einer schlechten Codierung (z. B. veraltete Codecs bei gleichzeitig zu geringer Bitrate) werden nicht erfasst. Zudem fehlen in importierten Mediendateien oft wichtige Audiospuren (z. B. eine deutsche Audiospur, falls nur die Originalsprache vorhanden ist), was derzeit nicht automatisiert im Health-Scan gemeldet wird.

**Ziel:**
Der Bibliotheks-Scan soll Mediendateien erfassen, deren Qualität/Bitrate unter frei definierbaren Schwellenwerten (pro Codec, z. B. H.264, HEVC) liegt, oder in denen definierte Pflicht-Audiospuren (z. B. Deutsch/`deu`/`ger`) fehlen. Diese Dateien sollen im Health-Dashboard markiert (geflaggt) werden. Zudem soll es eine Option in der Benutzeroberfläche geben, diese Warnungen stummzuschalten (Mute/Ignore-Funktion), um die Liste übersichtlich zu halten.

**Umsetzung:**
1. **Konfiguration in Settings:** In den `settings.json` Schwellenwerte für "gute" Bitraten pro Codec/Auflösung (z. B. `min_bitrate_kbps` für `hevc_1080p`) sowie die Liste der gewünschten Pflicht-Audiosprachen (z. B. `["deu", "ger"]`) konfigurierbar machen.
2. **Erweiterung des Health-Scanners:**
   - Einbindung von `ffprobe` im Health-Scan, um Codec, Gesamtbitrate und alle Audio-Streams (inklusive deren Language-Tags) auszulesen.
   - Abgleich der Bitrate mit den Schwellenwerten und Prüfung der Audio-Streams auf Vorhandensein der Pflicht-Sprachen.
   - Einstufen von Dateien unter dem Schwellenwert oder mit fehlenden Spuren als "Low Quality / Low Bitrate" bzw. "Missing Audio Track".
3. **Frontend-Erweiterungen:**
   - Anzeige der Qualitäts- und Audiospurwarnungen im Health-Dashboard mit präzisen Details (z. B. gemessene Bitrate vs. Soll, gefundene vs. fehlende Audiosprachen).
   - Schaltfläche zum temporären oder dauerhaften Ausblenden ("Stummschalten") dieser Warnungen.
   - Filteroption im UI-Header ("Qualitäts- & Spurwarnungen anzeigen/ausblenden").

### Risiken & Hinweise
- Der Einsatz von `ffprobe` bei jedem Scan über eine sehr große Bibliothek hinweg kann Performance-Einbußen verursachen. Hier muss die Medien-Ermittlung gecached werden (z. B. im inkrementellen Cache aus #11) oder nur bei neuen Dateien durchgeführt werden.
- Fehlende Language-Tags in manchen MKV-Dateien (z. B. Spur als "und" für undefiniert markiert) könnten zu Falschmeldungen führen. Hier sollte ein Fallback oder eine Warnung "Undefinierte Audiospur" greifen, anstatt direkt von einer fehlenden Spur auszugehen.

### Aufwand (grob)
Mittel: Erfordert die Erweiterung des Settings-Modells, Integration von `ffprobe`-Parsing für Audio- und Video-Streams, Anpassung des Health-Analyzers im Backend und Ausbau der Filtermöglichkeiten im Frontend.

---

## 49. Bibliotheks-Scan: Teilscan ohne Medienserver & dynamische Kategorieauswahl (erledigt)

**Einordnung / Priorität:** Scan-UX, Settings-Verknüpfung und Fehlertoleranz.

**Problem:**
Der Bibliotheks-Scan bricht derzeit ab, wenn kein Medienserver ausgewählt oder konfiguriert ist. Das ist für medienserver-spezifische Prüfungen nachvollziehbar, blockiert aber auch Prüfungen, die unabhängig davon laufen könnten (z. B. Ordnerstruktur, fehlende NFOs, Artworks, Duplikate oder Normalisierungsbefunde). Außerdem ist die Fehlermeldung zu wenig handlungsleitend: Sie sagt nicht, in welchem Einstellungsbereich der Medienserver konfiguriert wird. Zusätzlich zeigt die Kategorieauswahl im Scan-UI offenbar weiterhin Standardkategorien an, obwohl in den Einstellungen nur bestimmte Kategorien aktiv bzw. konfiguriert sind.

**Ziel:**
Der Scan soll robust als Teilscan starten können. Prüfungen, die keinen Medienserver benötigen, laufen weiter. Medienserver-spezifische Checks werden übersprungen und klar als nicht ausgeführt markiert. Das UI erklärt direkt, wo die fehlende Konfiguration vorgenommen wird. Die Kategorien im Scan-UI spiegeln ausschließlich die aktuell gespeicherten und aktiven Sync-Kategorien wider.

**Umsetzung:**
1. **Scan-Orchestrierung entkoppeln:**
   - Vor dem Scan zwischen medienserver-unabhängigen und medienserver-spezifischen Prüfungen unterscheiden.
   - Wenn kein Medienserver konfiguriert ist, nur die betroffenen Prüfschritte überspringen, nicht den gesamten Scan abbrechen.
   - Im Ergebnis anzeigen: "Medienserver-Prüfungen übersprungen – bitte unter Einstellungen > Medienserver konfigurieren" (genauer Tab-Name beim Umsetzen anhand der aktuellen UI prüfen).
2. **Fehlermeldung handlungsleitend machen:**
   - Fehlermeldung und Warnbox mit direktem Verweis auf den richtigen Einstellungs-Tab versehen.
   - Falls technisch sinnvoll: Button "Medienserver einrichten" ergänzen, der den passenden Settings-Tab öffnet und dorthin scrollt.
3. **Dynamische Kategorieauswahl:**
   - Die Scan-Kategorien aus den gespeicherten `sync_categories` bzw. der aktuellen Settings-Struktur ableiten.
   - Nicht konfigurierte oder deaktivierte Kategorien nicht mehr im Scan-UI anzeigen.
   - Nach dem Speichern der Kategorien die Scan-UI ohne Page-Reload aktualisieren oder sichtbar einen Reload/Refresh der Kategorieauswahl auslösen.
4. **Tests:**
   - Backend-Test: Scan startet ohne Medienserver und liefert übersprungene Medienserver-Checks als Warnung.
   - Frontend-Test: Kategorieauswahl rendert nur konfigurierte Kategorien.
   - Frontend-Test: Fehlermeldung enthält den konkreten Settings-Ort bzw. den Button zur Konfiguration.

### Risiken & Hinweise
- Der genaue Umfang "medienserver-spezifischer Prüfungen" muss vor der Umsetzung im Code abgegrenzt werden, damit nicht versehentlich echte Bibliotheksfehler als übersprungen verschwinden.
- Falls die Kategorieauswahl aktuell aus Defaults und nicht aus den gespeicherten Settings kommt, muss geprüft werden, ob das nur ein UI-Render-Problem ist oder ob auch der Backend-Scan mit veralteten Kategorien läuft.
- Nach den Struktur-Fix-Nacharbeiten zusätzlich prüfen, dass der `Auflösen`-Button wirklich den neuen Direkt-Flow lädt (die aktuelle `app.js`-Version) und nicht durch Browser-/Desktop-Cache weiter die Vorschau öffnet.

### Aufwand (grob)
Klein–mittel: vor allem Scan-Orchestrierung, Settings-UI-Verknüpfung und Tests. Die Kategoriefrage kann größer werden, falls Frontend und Backend unterschiedliche Quellen für aktive Kategorien verwenden.

---

## 50. NFO-Agent: Mapping- und Review-Editor extrahieren (Ansatz C)

**Einordnung / Priorität:** Refactoring, Code-Qualität und Wiederverwendbarkeit.

**Problem:**
Für den NFO-Agenten haben wir in Phase A ein dediziertes Modal und einen separaten Job implementiert. Allerdings enthält dieses Modal viel doppelten Code, der dem des regulären Verarbeitungs- und Review-Dialogs (Inbox-Workflow) ähnelt (z. B. das Rendern von Episodenzeilen, das Einpflegen von Titel-/Plot-Overrides und das Verknüpfen von Dateinamen mit SxxExx-Mappings).

**Ziel:**
Die gemeinsamen Kernkomponenten der Metadaten-Editierung und des Episoden-Mappings sollen aus dem Inbox-Workflow und dem NFO-Agenten in eine einzige, wiederverwendbare Frontend-Komponente (z. B. `MetadataEditor` oder eine Reihe wiederverwendbarer Modul-Funktionen in `app.js` / einem separaten JS-Modul) extrahiert werden.

**Umsetzung:**
1. **Extraktion der Rendering-Logik:** Zusammenfassen der Funktionen, die die Tabelle der Mappings (Dateiname, Dropdown, Overrides) aufbauen, in eine wiederverwendbare Render-Funktion.
2. **Kombinierte Zustandshaltung:** Vereinheitlichen der Struktur für Overrides und Mappings-Payloads auf Client-Seite.
3. **Dokumentation:** Pflegen der API-Schnittstelle im JavaScript für zukünftige Metadaten-Werkzeuge (z. B. für das geplante NAS-Renaming-Tool mit Metadaten-Lookup aus #35).

### Aufwand (grob)
Mittel: UI-Refactoring und manuelle Regressionstests, ca. 1–2 Tage.

---

## 51. NFO-Agent Vollständigkeit: FSK/Genre/Artwork

**Einordnung / Priorität:** Funktionserweiterung, Metadaten-Vollständigkeit.

**Problem:**
Der NFO-Agent deckt aktuell nur Titel, Plot und das Erscheinungsjahr ab. Weitere Kernfelder wie FSK (Altersfreigabe), Genres, Studios, Regisseure, Darsteller sowie Artworks (Poster/Fanart) können über das Modal nicht kontrolliert, editiert oder generiert werden. Dadurch sind manuell generierte NFOs noch unvollständig und erfordern eine Nachpflege.

**Ziel:**
Erweiterung des NFO-Agenten um die Möglichkeit, auch FSK-Freigaben, Genres, Studios, Darsteller und Artworks zu laden, im Modal anzuzeigen und in die Haupt-NFO zu schreiben.

**Stand 14.07.2026:**
FSK und Genres sind für Film-, Serien- und Episoden-NFOs in den gemeinsamen
NFO-Agenten integriert. Vorhandene Dateien werden standardmäßig feldgenau
ergänzt; vollständiges Ersetzen ist eine ausdrückliche Option. Quellenhinweise,
Fingerprint-Konfliktschutz und ein nicht blockierender Hinweis auf fehlende
Kernangaben sind umgesetzt. Artwork-Auswahl sowie Studios, Regisseure und
Darsteller bleiben offen, daher ist das Roadmap-Item noch nicht vollständig
erledigt.

**Stand 11.11.2026 (Etappe E5 aus #92):**
Die Artwork-Auswahl für Filme (Poster, Hintergrundbild/Backdrop inkl. geordneter Mehrfachauswahl bis 10 Bilder als `fanart-1.*`/`backdrop-1.*`, Logo, explizite Abwahl, lokaler Bild-Upload mit Magic-Byte-Prüfung, provider-unabhängige TMDb-Bildsuche sowie Retry-/Integritätsschutz beim Download) ist im Film-Assistenten (`#modal-film-wizard`, Schritt 3) umgesetzt. Offen bleiben Artwork im separaten NFO-Agent-Modal (Health-Einstieg) sowie Studios, Regisseure und Darsteller.

**Umsetzung:**
1. **Frontend-Erweiterung:** Hinzufügen von Eingabefeldern/Dropdowns für FSK-Freigabe, Genres und Studios im NFO-Agent-Modal.
2. **Artwork-Vorschau:** Anzeigen von gefundenen Poster- und Fanart-URLs mit Option zum Auswählen/Abwählen des Downloads.
3. **Backend-Erweiterung:** Anpassung des `tool_nfo_agent`-Workers im Backend, um diese zusätzlichen Metadaten-Felder entgegenzunehmen und in die `tvshow.nfo` bzw. Film-NFO einzubetten.
4. **Tests:** Hinzufügen von Testfällen, die prüfen, dass diese zusätzlichen Felder im NFO-Agent-Workflow korrekt verarbeitet und geschrieben werden.

### Aufwand (grob)
Klein–mittel: UI-Erweiterung im Modal und Backend-Anpassung zur NFO-Erzeugung.

---

## 52. NFO-Agent: Mehrstufiger Wizard (Quelle wählen → Prüfen & Bearbeiten)

**Einordnung / Priorität:** UX-Umbau des NFO-Agenten, beschlossen am 16.07.2026 als separates Follow-up nach dem Merge von `fix/fsk-workflow-final`.

**Problem:**
Das NFO-Agent-Modal mischt Metadatensuche, Optionen und die eigentliche Bearbeitung in einer langen Scroll-Ansicht. Nutzer wissen nicht, in welcher Phase sie sich befinden; nach dem Laden einer Quelle bleibt der Suchblock sichtbar und lenkt ab.

**Ziel:**
Zwei klar getrennte Schritte wie beim Onboarding:
1. **Quelle wählen:** Suche (inkl. Hinweis auf Mediathek-Link), erweiterte Einstellungen (ID/Provider), Treffer-Auswahl. Ohne Treffer oder Eingabe führt ein Button „Weiter zur manuellen Eingabe" in Schritt 2.
2. **Prüfen & Bearbeiten:** Die heutige Editor-Ansicht (Haupt-NFO, Staffel-/Folgenfelder) mit der Modusleiste. Der FSK-Workflow nutzt dasselbe Modal und profitiert automatisch.

**Umsetzung (grob):**
1. Modal-Inhalt in zwei Schritt-Container mit Fortschrittskopf und „Weiter/Zurück" gliedern; bestehende IDs/Logik erhalten.
2. Suchtreffer-Auswahl schließt Schritt 1 ab und wechselt automatisch zu Schritt 2.
3. Einstieg aus der Health-Ansicht mit bereits bekannter Quelle (vorhandene NFO/Profil) darf Schritt 1 überspringen.
4. Frontend-Tests für Schrittwechsel, Direkteinstiege und manuelle Eingabe ohne Treffer.

### Aufwand (grob)
Mittel: reine Frontend-Umstrukturierung mit umfangreicher Testanpassung; keine Backend-Änderungen.

---

## 53. Health-Check: Schweregrade aus der Oberfläche entfernen

**Einordnung / Priorität:** UX-Vereinfachung, beschlossen am 16.07.2026 nach dem ersten Voll-Scan der echten Bibliothek.

**Problem:**
Der reale NAS-Scan meldet 288 „kritische" Befunde, 1.225 Warnungen und 382 Hinweise. Bei diesen Mengen verliert die Dreiteilung jede Orientierungswirkung. Zudem ist die Einstufung eine redaktionelle Meinung des Tools (z. B. „unvollständige NFO = kritisch"), die die tatsächliche Priorität des Nutzers nicht kennt. Die Registry-Gruppen (Metadaten/Artwork/Dateien/Struktur), die Fehlertyp-Ansicht und die hierarchische Medienansicht beantworten „was", „wovon wie viel" und „wo" bereits besser.

**Ziel:**
Alle Befunde werden in der Oberfläche neutral als „Hinweise" behandelt.

1. **Anzeigemodus „Schweregrad" entfernen;** „Fehlertyp" und „Medienorientiert" bleiben.
2. **Zähler-Chips** (kritisch/Warnung/Hinweis) durch eine Gesamtzahl plus Gruppenzähler ersetzen; Severity-Färbung entfällt.
3. **Datenmodell zunächst unverändert:** Das interne `severity`-Feld bleibt im ersten Schritt bestehen (API-Kompatibilität, Alt-Caches); die UI ignoriert es. Entfernung aus Scanner/API erst in einem zweiten Schritt, wenn kein Consumer mehr darauf zugreift.
4. **Objektiv defekte Zustände** (unlesbare NFO, leerer Ordner, Episodenlücke) brauchen keinen eigenen Schweregrad — Gruppe und Typ transportieren das; bei Bedarf später eine „Defektes zuerst"-Sortierung prüfen.

**Umsetzung (grob):**
1. Frontend: Schweregrad-Ansicht, Severity-Chips und -Farben entfernen; Summary auf Gesamt-/Gruppenzähler umstellen; Tests anpassen.
2. Backend (Schritt 2, optional): `severity` aus `_add_issue`, Summary und Cache-Schema entfernen; Cache-Version erhöhen.

### Aufwand (grob)
Klein (Schritt 1, Frontend); klein–mittel inkl. Schritt 2 (Backend-Bereinigung mit Cache-Bump).

---

## 54. Metadatendienste: Alle Abrufe auf den Retry-Helfer umstellen

**Einordnung / Priorität:** Robustheit, Folgearbeit zum gezielten Retry-Fix vom 16.07.2026.

**Problem:**
`fetch_json_with_retry` deckt bisher nur die interaktiven Pfade des NFO-Agenten ab (TMDb-Suche, Serien-/Film-/Episoden-Details, TVDB-Details). Rund 25 weitere Abrufe in `mw_metadata.py` (Episodenlisten, Artwork-Downloads, OFDB, TVDB-Suche/-Token, fernsehserien.de u. a.) bleiben Ein-Schuss-Versuche mit 10-s-Timeout und scheitern bei transienten Hängern — teils still.

**Ziel:**
Alle externen Metadaten-Abrufe nutzen denselben Retry-Helfer (bzw. eine Binär-Variante für Artwork), loggen Fehlversuche sichtbar und wiederholen echte HTTP-Fehler nicht.

**Umsetzung (grob):**
1. Bestandsaufnahme aller `urlopen`-Stellen in `mw_metadata.py` und Kategorisierung (JSON, HTML, Binär).
2. Helfer-Varianten für HTML-/Binär-Antworten ergänzen; Job-Pfade (Prozessor) einbeziehen.
3. Tests je Kategorie; Prüfung, dass Batch-Jobs bei endgültigem Scheitern sichtbar fehlschlagen.

### Aufwand (grob)
Mittel: mechanische Umstellung vieler Stellen mit sorgfältiger Prüfung der bestehenden Fehlerpfade.

**Stand (erledigt, 2026-11-11):**
- **Teil 1 (JSON-Abrufe) erledigt:** Alle direkten `urllib.request.urlopen`-Aufrufe in `gui/mw_metadata.py`, deren Antwort als JSON verarbeitet wird, wurden auf `fetch_json_with_retry` umgestellt (`timeout=10`, frische `build_request`-Callables). Testabdeckung in `tests/test_metadata_retry.py`.
- **Teil 2 (HTML- und Binär-Abrufe) [x] erledigt (2026-11-11, Etappe E4 von #92):** `get_fernsehserien_episodes`, `search_ofdb` und `resolve_mediathek_url_topic` nutzen `fetch_html_with_retry` (inkl. `opener`-Unterstützung für `SmartRedirectHandler`); Artwork-/Binär-Downloads laufen über `_download_with_retry` mit frischem Request/File-Handle je Versuch, 0-Byte- und `Content-Length`-/Teildownload-Prüfung (`IncompleteRead`) sowie Aufräumen fehlerhafter Zieldateien.

---

## 55. NFO-Agent: Multi-Provider-Metadatenvergleich mit Feld-Badges

**Status:** [x] erledigt (2026-11-11, Etappe E4 von #92, Branch `feat/film-wizard-e4`, Gate-A2 APPROVED nach 2 Runden; Handtest Alex offen: paralleler Multi-Provider-Abruf via `fetch_movie_comparison_data` und `/api/metadata/fetch`, klickbare Provider-Badges in `nfo_editor.js` mit automatischer Lücken-Auffüllung für Alternativ-Felder und kumulativer Genre-Vereinigung, 1-Klick-Paarung + Vergleichs-Checkboxen in Schritt 1 von `film_wizard.js`, Teil-Erfolg-Resilienz mit Hinweis-Banner).

**Einordnung / Priorität:** Funktionserweiterung, Idee von Alex am 18.07.2026; baut auf Wizard (Item 52) und Retry-Helfer auf. Reihenfolge: nach Item 52.

**Problem:**
Kein einzelner Metadatendienst ist für deutsche Medien vollständig: TMDB liefert oft Plot/Genres, aber keine FSK (real gesehen bei „Killing Faith"); OFDb liefert FSK und Genres, aber oft keinen Plot. Heute muss der Nutzer sich für eine Quelle entscheiden und Lücken manuell füllen.

**Ziel:**
Im Wizard mehrere Dienste gleichzeitig auswählen; Schritt 2 zeigt pro Feld, welcher Dienst was anbietet (Badges), und lässt die Quelle wählen:

- **Alternativ-Felder** (genau eine Quelle): Titel, Jahr, Plot, FSK — leere Angebote sichtbar („TMDB: keine FSK").
- **Kumulativ-Felder** (Vereinigung, einzeln abwählbar): Genres, perspektivisch Schauspieler.
- Manuelle Eingabe bleibt als weitere „Quelle" gleichberechtigt.

**Umsetzung (grob):**
1. Parallele Detail-Abrufe pro gewähltem Dienst (Retry-Helfer, Fehlerstatus je Dienst sichtbar).
2. API liefert Felder je Provider statt eines gemergten Ergebnisses; Frontend übernimmt den Vergleich.
3. Feldvergleichs-UI in Wizard-Schritt 2 (Badges + Auswahl); Schreiben unverändert über die bestehenden Feld-Overrides.
4. Tests: Vergleichslogik, leere Angebote, Fehler einzelner Dienste blockieren die übrigen nicht.

### Aufwand (grob)
Mittel–groß: neue Vergleichs-UI und API-Erweiterung; Schreibpfad bleibt unverändert.

---

## 56. SCAN_VERSION-Bump-Absicherung für Roadmap-Item 53 Schritt 2

**Einordnung / Priorität:** Testabdeckung, Regressionsschutz / Folgeabsicherung zu Item 53.

**Problem:**
Analog zum Cache-Busting-Problem (K1) besteht beim späteren Entfernen von `severity` aus dem Health-Cache (Schritt 2 von Item 53) das Risiko, dass sich das Cache-Schema ändert, ohne dass `SCAN_VERSION` in `health_cache.py` erhöht wird. Dies würde nach dem gleichen Muster wie bei K1 zu stillen Cache-Inkonsistenzen und Fehlern bei bestehenden Installationen mit Alt-Caches führen.

**Lösungsidee:**
Ein dedizierter Regressionstest (analog zu den Cache-Busting-Tests), der verifiziert, dass `SCAN_VERSION` in `gui/core/health_cache.py` korrekt gebumpt wird bzw. mit dem aktuellen Schema-Vertrag übereinstimmt, sobald schema-relevante Felder (wie `severity`) aus dem Cache entfernt oder modifiziert werden.

---

## 57. Zentrales Versions-Bump-Skript für Frontend-Assets

**Einordnung / Priorität:** Tooling, Wartbarkeit & Fehlervorbeugung (Folge aus K1).

**Problem:**
Aktuell muss die Cache-Busting-Versionsnummer bei Frontend-Änderungen an mehreren verstreuten Stellen manuell nachgezogen werden (`app.js` inklusive aller relativen Modul-Importe wie `utils.js` und `format.js` sowie `style.css` und `utilities.css` in HTML/Templates). Werden dabei einzelne Referenzen übersehen, laufen die Versionen auseinander (wie es vor dem K1-Fix der Fall war), was zu veralteten Teilmodulen im Browser-Cache führt.

**Lösungsidee:**
Ein zentrales Hilfsskript (z. B. `scripts/bump_version.sh` oder ähnlich), das die Cache-Busting-Versionsnummer für `app.js` (inkl. aller eigenen Modul-Importe), `style.css` und `utilities.css` automatisiert und konsistent an einer zentralen Stelle hochzählt, statt manuell mehrere Dateien einzeln bearbeiten zu müssen.

---

## 58. Auth-Härtung: offener Default-Endpoint + fehlende Server-Whitelist

**Einordnung / Priorität:** Sicherheit — als Schritt 0 vor Item #24 (API-Key-Maskierung UX) verbindlich angelegt, siehe `docs/sessions/2026-09-03-api-key-maskierung-ux/briefing.md`.

**Kontext / Herkunft:** Fund der `advocatus`-Rolle während der Kreativteam-Session zu Item #24 (03.09.2026), real gegen den Code verifiziert (nicht nur behauptet).

**Problem:**
- **A4 — Offener Default-Endpoint:** Ohne gesetztes Passwort sind `/api/settings` und `/api/keys` im gesamten LAN unauthentifiziert erreichbar, ohne CSRF-Schutz oder Rate-Limit, bei Bind an `0.0.0.0`. Wer Docker ohne Reverse-Proxy betreibt (der Hauptkanal, siehe Item #18), setzt damit Credential-Schreibzugriff frei zugänglich ins Netz.
- **B8 — Mass Assignment:** `gui/api/system_api.py:111-115` übernimmt beliebige, vom Client gesendete Settings-Keys ohne serverseitige Whitelist — ein Client kann Felder setzen, die die UI gar nicht vorsieht.

**Lösungsidee:**
- Auth-Middleware so härten, dass sicherheitsrelevante Endpunkte (`/api/settings`, `/api/keys`) auch im No-Passwort-Modus zumindest CSRF-geschützt und rate-limitiert sind, oder der No-Passwort-Modus zeigt beim Start/in der UI eine unübersehbare Warnung.
- `system_api.py`: Settings-Updates auf eine explizite Feld-Whitelist beschränken statt beliebige `params`-Keys durchzureichen.

**Aufwand (grob):** Mittel — Middleware-Anpassung + Tests für beide Fälle (kein Passwort gesetzt / Mass-Assignment-Versuch).

---

## 59. API-Key löschen: expliziter UI-Weg (statt nur Ersetzen)

**Status:** Erledigt (2026-09-14).

**Einordnung / Priorität:** Folge-Item aus der Rückkanal-Konsultation (06.09.2026) zum W1-Fix von Item #24 (API-Key-Maskierung UX), siehe `docs/sessions/2026-09-06-rueckblick-abnahme-apikey-maskierung/`.

**Kontext / Herkunft:** Der W1-Fix (Blur-Restore/Validierung gegen versehentliches Löschen durch einen einzelnen Tastendruck) hat als Nebenwirkung die zuvor im Briefing dokumentierte Semantik „leeres Feld speichern = Key löschen" vollständig deaktiviert. Alle drei Kreativteam-Rollen (advocatus, produktberater, scout) haben das unabhängig voneinander bestätigt. Bewusstes Löschen eines Keys ist über die Web-UI aktuell nicht mehr möglich, nur noch durch direktes Editieren der `.env`-Datei.

**Entscheidung (Alex, 2026-09-06):** Für den Abschluss von Item #24 wird die Limitation dokumentiert und der dadurch tot gewordene Badge-Zweig „Wird entfernt" entfernt (Option A) — bewusst nicht in Item #24 selbst gelöst, um den Branch nicht weiter aufzublähen. Dieses Item ist der separate Folge-Auftrag für die eigentliche Lösung (Option B).

**Lösungsidee:**
- Expliziter „×"-Löschen-Button pro Key-Feld mit kurzer Bestätigung, statt die Lösch-Absicht implizit aus einem leeren gespeicherten Feld abzuleiten (das genau der Mechanismus war, den W1 aus gutem Grund abgeschaltet hat).

**Umsetzung:**
- Zweistufiger Inline-Lösch-Button (`.masked-key-delete-btn`) neben dem Badge in allen 6 `.masked-key-field`-Blöcken in `gui/static/index.html`.
- Inline-Bestätigungsdialog (`.masked-key-confirm`) mit Bestätigen/Abbrechen direkt unter dem Feld, gesteuert über `gui/static/js/masked_input.js`.
- Bei Abbruch oder `Escape`: Ausgangszustand wird wiederhergestellt.
- Bei Bestätigung: Feld wird geleert, `dataset.deleted = "true"` gesetzt; `validateMaskedInput` liefert `{ valid: true, changed: true, value: "" }`, wodurch der leere Wert im bestehenden Save-Payload landet.
- W1-Schutzwirkung für normales Leeren/Editieren ohne Löschbestätigung bleibt vollständig erhalten (`changed: false`, Blur-Restore).
- Vollständige Frontend-Testsuite in `tests/frontend/masked_input.test.js` (AK1–AK7 + DOM-Struktur).

**Aufwand (grob):** Klein–mittel.

---

## 60. Theme-Autosave: Fehler sichtbar statt nur in Browser-Konsole

**Status:** Erledigt (2026-09-08).

**Einordnung / Priorität:** Folge-Item aus der Rückkanal-Konsultation (06.09.2026) zum K1-Fix von Item #24 (API-Key-Maskierung UX), siehe `docs/sessions/2026-09-06-rueckblick-abnahme-apikey-maskierung/`.

**Kontext / Herkunft:** Nach dem K1-Fix (Theme-Autosave schickt keine maskierten Key-Felder mehr mit) meldete ein fehlschlagender Theme-Save nur per `console.error` (`gui/static/app.js:512-514`), nicht sichtbar in der UI. Wurde bewusst nicht mit in den K1/W1-Fix genommen, um Scope Creep auf Item #24 zu vermeiden — der Theme-Save schlägt auf `localhost` praktisch nie fehl und stellt kein Datenverlust- oder Sicherheitsrisiko dar.

**Umsetzung:**
- Inline-Fehlerelement (`#settings-app-theme-error`) direkt unter dem Farbthema-Dropdown in `gui/static/index.html` eingefügt.
- Fehlerbehandlung in `gui/static/app.js` sowohl im `!response.ok`-Pfad als auch im `catch`-Pfad integriert (`console.error` bleibt erhalten).
- Vor jedem neuen Speicherversuch sowie bei Erfolg wird die Fehlermeldung zurückgesetzt.
- Vollständige Frontend-Testsuite in `tests/frontend/theme_autosave.test.js` (AK1–AK5).

**Aufwand (grob):** Klein.

---

## 61. Cache-Busting-Test erzwingt keine Erhöhung bei geänderter Datei

- [x] **Status:** erledigt (2026-12-28 — zentraler Cache-Busting-Guard in `tests/frontend/cache_busting.test.js` prüft alle relativen ES-Modul-Importe/-Re-Exports und Literal-`?v=`-Reste rekursiv unter `gui/static/`, erzwingt bei geänderten JS-/CSS-Dateien strikt steigende `?v=`-Version gegenüber `origin/main` bzw. `origin/${GITHUB_BASE_REF}` mit konkretem Selbstreparatur-Hinweis auf die nächste `?v=`-Nummer und überspringt sauber in isolierten Gate-A2-Containern ohne `origin`-Remote; `fetch-depth: 0` in `.github/workflows/tests.yml`; `17` Frontend-Testdateien über `tests/frontend/_cache_version.js` vom starren `?v=172`-Pinning entkoppelt)

**Einordnung / Priorität:** Aufgefallen beim Deployment von Item #60 (10.09.2026) — real durchgeschlüpft, nicht theoretisch.

**Kontext / Herkunft:** In PR [#137](https://github.com/salutaris91/Medienwerkzeug/pull/137) haben sich `gui/static/app.js` und `gui/static/style.css` geändert, ihre `?v=`-Query-Strings aber nicht. Alle Tests und beide CI-Checks waren grün. Der Server lieferte nach dem Deployment nachweislich den neuen Code aus — ein Browser mit gecachtem `app.js?v=91` hätte trotzdem die alte Datei behalten, und `.theme-autosave-error` wäre gar nicht geladen worden. Nachgezogen in PR [#138](https://github.com/salutaris91/Medienwerkzeug/pull/138) (`app.js` 91→92, `style.css` 45→46).

`tests/frontend/cache_busting.test.js` prüft heute nur die **Konsistenz**: dass die Version in `index.html` mit den ES-Modul-Importen in `app.js` übereinstimmt und dass `style.css`/`utilities.css` überhaupt ein `?v=` tragen. Ob bei einer geänderten Datei hochgezählt wurde, prüft niemand — genau diese Lücke hat #137 passieren lassen.

**Lösungsidee:**
- Ein Test bzw. CI-Schritt, der für jede im Diff geänderte Datei mit Cache-Buster (`app.js`, `style.css`, `utilities.css`) verlangt, dass deren `?v=`-Wert gegenüber dem Basis-Branch gestiegen ist.
- Alternativ den Zähler beim Build aus Commit-Hash oder Datei-Hash erzeugen, statt ihn von Hand zu pflegen — dann entfällt die Fehlerquelle ganz. Trade-off: berührt den Build-Weg und damit mehr als nur einen Test.

**Aufwand (grob):** Klein (Test) bis mittel (generierter Zähler).

---

## 62. Theme-Autosave: kein Request-Guard bei schnellen Themenwechseln

**Status:** Erledigt (2026-09-10)

**Einordnung / Priorität:** Befund des `advocatus` aus der Rückkanal-Abnahme zu Item #60 (08.09.2026), ausdrücklich als Nicht-Blocker eingestuft. Rohoutput: `docs/sessions/2026-09-08-theme-autosave-rueckblick/advocatus.md`.

**Kontext / Herkunft:** Der `change`-Handler des Farbthema-Dropdowns (`gui/static/app.js`) ist `async`, hat aber weder Request-Guard noch Debounce noch eine `finally`-Absicherung. Zwei schnelle Themenwechsel erzeugen zwei parallele `POST /api/settings`. Welche Antwort zuletzt eintrifft, ist nicht festgelegt — der zuletzt angezeigte Fehlerhinweis muss also nicht zum zuletzt gewählten Theme gehören, und ein erfolgreicher zweiter Request kann den Fehlerhinweis des ersten überschreiben oder umgekehrt.

Praktische Auswirkung heute gering (Theme-Save schlägt auf `localhost` praktisch nie fehl), und bewusst außerhalb des Scopes von Item #60 gehalten.

**Lösungsidee:**
- Laufende Anfrage merken und bei einem neuen Wechsel abbrechen (`AbortController`), oder das Dropdown bis zur Antwort sperren.
- Alternativ ein kurzer Debounce vor dem Speichern.

**Aufwand (grob):** Klein.

---

## 63. Rückkanal-Kandidaten zu Item #59: Save-Atomarität, E2E-Löschkette, hasKey-Konsistenz und Flag-Bereinigung

**Einordnung / Priorität:** Zurückgestellte Erwägungen aus der Rückkanal-Abnahme zu Item #59 (14.09.2026, advocatus/produktberater/scout). Bewusst außerhalb des Nachzugs gehalten (Briefing Abschnitt 4).

**Kontext / Herkunft:**
- **Nicht-atomarer Save (advocatus):** Telegram/WhatsApp werden über `/api/settings` gespeichert, TMDb/TVDb erst danach über `/api/keys`. Schlägt der zweite Request fehl, ist Telegram bereits gelöscht, TMDb nicht (partielle Löschung).
- **End-to-End-Verifikation Frontend → Backend (advocatus):** Frontend-Validierung liefert leeren Wert, Backend `persistence.py` löscht bei Leerstring. Die durchgehende Integration der Kette ist bisher nicht durch einen automatisierten Test abgesichert.
- **`dataset.hasKey`-Zustand nach Löschen (advocatus):** Nach Klick auf „Löschen" wird `dataset.deleted = "true"` gesetzt, `dataset.hasKey` verbleibt jedoch bis zum nächsten Reload auf `"true"`.
- **Doppelte Flags `deleted` und `pendingDelete` (scout/advocatus):** Beide Flags werden an allen Fundstellen gemeinsam gesetzt und abgefragt — Bereinigung auf ein einheitliches Flag empfohlen.
- **Undo nach dem Speichern (produktberater/scout):** Nach dem Speichern ist der Key weg; ein Undo-Fenster ("Key gelöscht – Rückgängig") wäre ein Komfortgewinn.

**Aufwand (grob):** Mittel (Save-Atomarität / E2E-Test) bis klein (Flags / hasKey).

---

## 64. Inbox: Sortierbare Liste

**Status:** Erledigt (2026-10-11, PR #148).

**Einordnung / Priorität:** UX-Verbesserung für die Startseite (Inbox). Bezug zu Item #45 (Inbox/Outbox aufräumen).

**Problem:**
Die Inbox-Liste wird in einer festen Reihenfolge angezeigt. Bei vielen Kandidaten ist nicht schnell erkennbar, welche Projekte zuerst anstehen (z. B. neueste zuerst, größte zuerst, alphabetisch).

**Ziel:**
Die Einträge der Inbox sollen per Klick sortierbar sein (mindestens Name, Datum, Größe; ascendierend/descendierend umschaltbar).

**Umsetzung:**
1. Sortier-Interaktion auf bestehenden Inbox-Daten im Frontend umsetzen (keine Server-Änderung nötig, sofern die Payload die Felder bereits liefert).
2. Sortier-Zustand pro Sitzung erhalten, damit erneutes Öffnen die Wahl nicht zurücksetzt.

### Risiken & Hinweise
- Sortierfelder hängen davon ab, welche Felder die Inbox-Payload liefert (bei #45-Aufräumen prüfen).

### Aufwand (grob)
Klein bis mittel (reine Frontend-Logik, DOM-Tests wie bei bestehenden Inbox-Tests).

---

## 65. „Als Serie gruppieren": SxxExx-Erkennung mit Vorschlag Serie → Staffeln

**Status:** Erledigt (2026-10-11, PR #149 Lauf A + PR #150 Lauf B).

**Einordnung / Priorität:** Komfort/KI-Assistenz für den Serienimport. Bezug zu Item #45 (Inbox) und Item #20 (Drag & Drop als Ausweichmechanik).

**Problem:**
Mehrere Inbox-Dateien, die nach SxxExx benannt sind, gehören oft zu einer Serie. Bisher muss der Nutzer sie einzeln verarbeiten; eine Gruppierung zu „Serie → Staffeln" fehlt.

**Ziel (von Alex bestätigt, 06.10.2026):**
Dateien mit SxxExx-Muster werden erkannt; das System schlägt vor, sie als Serie mit Staffeln zu gruppieren.

**Umsetzung:**
1. **Erkennung:** Muster `S(\d+)E(\d+)` (case-insensitive) über die Inbox-Dateinamen; Treffer gruppiert anzeigen.
2. **Vorschlag:** Karte/Hinweis „Als Serie gruppieren" mit vorgeschlagenem Seriennamen (aus gemeinsamem Namensanteil) und Staffelaufteilung.
3. **Ausweichwege (von Alex benannt):** manuelles Gruppieren durch Ziehen (Drag & Drop, Bezug #20) sowie über Auswahlkästchen (Checkboxen) — auch ohne automatische Erkennung bedienbar.

### Risiken & Hinweise
- Falsche Gruppierungen möglich (z. B. zwei verschiedene Serien mit gleichem Namenspräfix) — Vorschlag muss vor Ausführung bestätigbar bleiben.
- Kein Zwang zur Automatik: Ausweichwege müssen vollständig funktionsfähig bleiben.

### Aufwand (grob)
Mittel (Erkennung klein; Gruppierungs-UX und Übergabe in den Serien-Flow sind der Hauptteil).

---

## 66. Profile entkoppeln: Identität = Provider + Show-ID, freier Anzeigename (Ansatz B)

**Einordnung / Priorität:** Architektur-/Datenmodell-Klärung der Serien-Profile; behebt die Grundursache mehrerer Namensprobleme. Bezug zu Items #41 (Umbenennen NAS-Serienordner), #46 (Dropdown-Sync) und zur dokumentierten Herkunft der Namensverschmutzung „… 2010 US TMDB TV".

**Problem:**
Die Identität eines Profils hängt heute am (bereinigten) Seriennamen: Suchlabels tragen Metadaten-Anhängsel — `gui/mw_metadata.py:233` baut `f"{title} ({year}) [{country}]"`, `gui/mw_metadata.py:398` hängt `[{PROVIDER}]` an — und `clean_show_name` (`gui/core/utils.py:23`) entfernt nur die Klammern, lässt den Inhalt („2010 US TMDB TV") als Klartext im Profil-/Dateinamen. `clean_series_name_for_fs` (`gui/core/helpers.py:97`) stript beim Laden nur *trailing* `[...]`-Tags, nicht die Klartext-Reste. Folge: verschmutzte Anzeigenamen, Namenskonflikt-Schleifen in der Vorschau, Umbenennen nicht möglich, ohne das Profil zu verlieren.

**Ziel (Ansatz B, von Alex bestätigt, 06.10.2026):**
Profil-Identität und Anzeigename werden entkoppelt.

**Umsetzung:**
1. **Identität:** Provider + Show-ID als eindeutiger Schlüssel des Profils.
2. **Anzeigename:** freies, vom Nutzer änderbares Feld; keine Namens-Ableitung mehr als Schlüssel.
3. **Sanfte Migration:** bestehende Profile beim ersten Zugriff automatisch auf das neue Schema heben; alt bleibt lesbar, bis die Migration abgeschlossen ist.
4. **Sicherung vor Migration:** vor dem Migrationslauf eine Sicherungskopie der Profildateien (z. B. `data/profiles` → Zeitstempel-Backup).
5. **Nach der Entkopplung:** Bereinigung der Suchlabel-Anhängsel (Klammerinhalte) möglich, ohne Bestandsprofile zu brechen (eigentliche Behebung der „… 2010 US TMDB TV"-Herkunft).

### Risiken & Hinweise
- Datenmigration ist der kritische Pfad — ohne Sicherung nicht starten (Alex-Vorgabe).
- Übergangsphase mit zwei Schema-Generationen braucht klare Lesereihenfolge (neu → alt-Fallback).
- Externe Effekte (NFO, NAS-Ordnername) weiterhin namesbasiert — Entkopplung nur im Profilbereich, nicht global erzwingen.

### Aufwand (grob)
Mittel bis groß (Schema, Migration, Sicherung, UI-Anpassungen). Bewusst NICHT Teil des #46-PRs.

---

## 67. Vorschau-Namenskonflikt: Ordnernamen escaped rendern (XSS-Härtung)

**Einordnung / Priorität:** Sicherheits-Härtung (vorbestehender Befund, gefunden 06.10.2026 in der #46-Session durch die Risikoprüfung). Kleine, eigenständige Behebung.

**Problem:**
Der Namenskonflikt-Hinweis der Serien-Vorschau interpoliert `nas_name` und `metadata_name` unescaped in `innerHTML` (`gui/static/app.js:10283`). Ordnernamen auf dem NAS bzw. Metadaten-Namen sind extern beeinflussbar (NAS-Bestand, Metadatendienste). Ein Name mit HTML-Sonderzeichen (z. B. `<`, `"`, `<img onerror=…>`) würde im Browser als Markup interpretiert — gespeites Cross-Site-Scripting (XSS) im eigenen Dashboard. Im Einzelnutzer-Setup geringe Auswirkung, aber unnötiges Einfallstor.

**Ziel:**
Der Hinweis rendert beide Namen rein als Text; HTML-Sonderzeichen werden escaped.

**Umsetzung:**
1. In `app.js:10283` die Interpolation auf `escapeHTML(...)` umstellen (Helfer existiert im Projekt) oder die Box auf `textContent` mit vereinfachtem String umbauen.
2. Frontend-Regressionstest: ein Name mit `<b>`/`"` wird im Hinweis nicht als Markup interpretiert.

### Risiken & Hinweise
- Rein darstellungsseitig; keine API-/Datenänderung. Bestehende Hinweis-Tests unverändert grün halten.

### Aufwand (grob)
Klein (eine Zeile + ein Test).

---

## 68. Inbox-Aufräumen: leere Ordner fremder Projekte nicht in die Quarantäne verschieben

- [x] **Status:** erledigt (2026-11-29, Kette Smart-Inbox-Rundum Etappe E2 — `is_inbox_root_dir`-Schutz in `gui/workers/processor.py` für die Vorab-Bereinigung und `safe_move_recursive` bei Einzeldatei-/Root-Aufträgen für TV und Film inkl. `tests/test_inbox_hygiene_81_68.py` & `tests/test_inbox_group_files.py`; der unten mitnotierte Abbruch-/Wiederaufnahme-Fall N4 ist über #95 Step-Retry + Teil-Artefakt-Bereinigung sowie das Ausblenden von `*_neu.mkv` in E1 abgedeckt)

**Einordnung / Priorität:** Daten-Hygiene (vorbestehender Befund, gefunden 08.10.2026 in der #64/#65-Session, von Claude Code im Code verifiziert). Berührt sich mit #65 (Weg 2: Dateiliste an den Server); bei der #65-Umsetzung mitentscheiden.

**Problem:**
Verarbeitet ein Auftrag eine einzelne Videodatei direkt im Inbox-Ordner, ist sein Arbeitsordner die gesamte Inbox (`gui/workers/processor.py:846–856`: `is_single_file` → `current_dir = dirname(...)`). Nach den Vorschau-Zuweisungen räumt der Processor leere Unterordner auf (`processor.py:974–980`, `os.walk(current_dir)` → `trash.send_to_trash`). Dadurch landen auch leere Ordner **anderer** Inbox-Projekte in der Quarantäne. Die Quarantäne ist umkehrbar, gewollt ist das aber nicht.

**Ziel:**
Das Aufräumen leerer Ordner beschränkt sich auf Ordner, die der aktuelle Auftrag selbst geleert hat (bzw. auf den Projektordner des Auftrags).

**Umsetzung:**
1. Bei Einzeldatei-Aufträgen (Arbeitsordner = Inbox-Root) das Leere-Ordner-Aufräumen überspringen oder auf die vom Auftrag berührten Pfade begrenzen.
2. Regressionstest: Inbox mit Einzeldatei + fremdem leeren Ordner → nach dem Auftrag existiert der fremde Ordner noch.

### Risiken & Hinweise
- Mit #65 Weg 2 (`files[]`, Scope auf die Gruppe begrenzt) entsteht dieselbe Frage für Gruppen-Aufträge; gemeinsam lösen, nicht doppelt.
- **Nachtrag 11.10.2026 (#65 Lauf A, PR #149):** Für `files[]`-Aufträge ist das Aufräumen der Inbox-Wurzel bereits abgeschaltet; offen bleibt hier nur der Fall der Aufträge ohne `files[]`. Mitbedenken (Rückkanal #65, N4): Bricht ein Auftrag mittendrin laut ab, bleibt das Video halb umbenannt in der Inbox, ggf. mit einer verwaisten `{clean_title}_neu.mkv` aus einer abgebrochenen Konvertierung; ein Wiederholungslauf läuft dann in die neuen Kollisions-Abbrüche. Wiederaufnahme bzw. Aufräumen dieses Zustands gehört zu #68.

### Aufwand (grob)
Klein (Bedingung + ein Test).

---

## 69. Filmreihe am Stück verarbeiten (mehrere Filme auswählen, nacheinander als Filme einreihen)

- [x] **Status:** erledigt (2026-11-11, umgesetzt in #92 Etappe E6 — getrennte Film-Mehrfachauswahl `.smart-inbox-movie-cb` + Sammelaktion „Als Filme einreihen“ in `gui/static/app.js` bei unveränderter `#65`-Serien-Sperre auf `.smart-inbox-cb`, Vorab-Queue „Film X von N“ mit Optionen-Mitnahme, Abbruch-Sicherheit, „Film überspringen“ und sichtbarer Provider-Fehler-/Teil-Erfolg-Anzeige im Kopf von `gui/static/js/film_wizard.js`; Handtest offen)

**Einordnung / Priorität:** Komfort für den Filmimport. Aus der #65-Planung ausgegliedert (Alex, 08.10.2026: „1–4 ja, Regeln 1–3 ja“). Bezug zu #65 (Auswahlkästchen) und #20.

**Problem:**
Mehrere Filme einer Reihe (z. B. Teil 1–8) liegen als einzelne Einträge in der Inbox und müssen heute einzeln verarbeitet werden. „Als Serie gruppieren“ (#65) ist für Filme bewusst gesperrt (Filme sollen nie versehentlich durch den Serien-Ablauf laufen).

**Ziel:**
Mehrere Film-Einträge ankreuzen und in einem Schritt als **Film**-Aufträge nacheinander einreihen, jeweils mit eigener Metadaten-Zuordnung.

**Umsetzung:**
1. Mehrfachauswahl (Auswahlkästchen aus #65 wiederverwenden) mit Aktion „Als Filme einreihen“.
2. Je Film eigene Vorschau/Metadaten-Bestätigung oder ein kompakter Sammeldialog — Detail in eigener Planung.

### Risiken & Hinweise
- N Aufträge = N Metadaten-Abfragen; Rate-Limits beachten (Bezug #54).

### Aufwand (grob)
Mittel (UI-Sammeldialog ist der Hauptteil).

---

## 70. Inbox: Filter nach Medientyp (Film/Serie/Doku/Anime)

- [x] **Status:** erledigt (2026-11-29, Kette Smart-Inbox-Rundum Etappe E3 — `#smart-inbox-filter-bar` mit Live-Zählern für `Alle`, `Filme`, `Serien`, `Dokus`, `Anime`, `H.265 empfohlen` in `sessionStorage`, Schnellsuche `#smart-inbox-search` und 0-Treffer-Reset, kombinierbar mit `#64`-Sortierung inkl. `tests/frontend/inbox_comfort_e3.test.js`)

**Einordnung / Priorität:** Kleine UX-Ergänzung zu #64 (Rückkanal-Abnahme #64, Kandidat K1, 08.10.2026; Alex: „1–3 wie empfohlen“).

**Problem:**
Die Typ-Kennzeichen der Inbox-Einträge sind sichtbar, aber nicht bedienbar. Bei vielen Einträgen hilft Sortieren (#64) nicht bei der Frage „zeig mir nur Filme“.

**Ziel:**
Ein Klick auf ein Typ-Kennzeichen filtert die Liste auf diesen Typ, ein zweiter Klick hebt den Filter auf; kombinierbar mit der Sortierung aus #64.

**Umsetzung:**
1. Filter vor dem Rendern in `renderSmartInboxList` anwenden (`media_type` liegt bereits in der Payload, kein Backend-Change).
2. Filter-Zustand sichtbar machen und per `sessionStorage` wie die Sortierung erhalten.
3. Frontend-Tests nach dem Muster `tests/frontend/inbox_sort.test.js`.

### Risiken & Hinweise
- Zusammenspiel mit #65 (Gruppenzeilen) klären: Eine Seriengruppe gilt als Typ „Serie“.

### Aufwand (grob)
Klein (Click-Handler + Filter + Tests).

---

## 71. Inbox: Ordner aufklappen, Einzeldateien auswählen & leichte Ordnerfunktionen direkt in `Deine Projekte`

**Einordnung / Priorität:** Folge-Feature zu #65 & #99 (Rückkanal-Abnahme #65 Lauf A, 09.10.2026; **Erweiterung aus Handtest Smart-Inbox-Rundum am 30.11.2026, Alex: „einverstanden mnit deiner empfehlung“ / `1a`** — statt einer zweiten separaten Dateimanager-Ansicht in der Sidebar sollen Aufklappen, Abspalten und Zusammenfassen per Drag & Drop / Auswahl direkt in `#card-smart-inbox` stattfinden).

**Problem:**
Ordner-Einträge der Inbox lassen sich nur als Ganzes verarbeiten. Teil-Verarbeitung (z. B. nur Staffel 1 eines Serienordners), das Herauslösen einzelner Filme aus einem Sammelordner oder das Zusammenfassen loser Einzeldateien / getrennter Ordner per Drag & Drop direkt auf der Startseite fehlt heute (während die Backend-Bausteine `/api/split-project-file` und `/api/merge-projects` für Ordner bereits existieren).

**Ziel:**
1. **Ordner aufklappen & Teil-Auswahl:** Ein Ordner-Eintrag lässt sich direkt in `Deine Projekte` aufklappen; seine Videodateien (auch in Unterordnern) werden als auswählbare Kandidaten angezeigt, lassen sich einzeln als Serie/Film markieren (`files[]`-Weg) oder per Klick in ein eigenes Projekt abspalten (`/api/split-project-file`).
2. **Leichte Ordner- & Drag-&-Drop-Funktionen direkt in `Deine Projekte`:** Lose Einzeldateien und Projektordner lassen sich per Drag & Drop aufeinanderziehen (oder per Mehrfachauswahl → „In Ordner zusammenfassen“) zu einem gemeinsamen Projektordner bündeln (`/api/merge-projects` erweitert um lose Dateien) und direkt als Film oder Serie markieren — ohne einen separaten Datei-Explorer in der Sidebar pflegen zu müssen.

**Umsetzung:**
1. Backend: rekursive Auflistung der Videodateien eines Ordners mit Tiefenbegrenzung.
2. Frontend: Aufklapp-Chevron am Ordner-Eintrag, Auswahl wie #65 (Auswahlkästchen).
3. Tests für Rekursion, Tiefenbegrenzung und Scope.

### Risiken & Hinweise
- **Teil-Umsetzung in #104 (2026-12-03):** Das Aufklappen von Mehrvideo-Ordnern in `Deine Projekte` sowie das Abspalten einzelner Dateien (inkl. Unterordner) oder aller Hauptvideos eines Sammelordners in Einzelprojekte (`/api/split-project-file` mit `split_all`, Kontextbenennung, Quellordner-Quarantäne und Filmreihen-Vorauswahl) wurde mit **#104** umgesetzt; offen in `#71` bleiben die direkte `files[]`-Teilauswahl ohne Abspalten sowie Drag-&-Drop-/Zusammenfass-Funktionen für lose Dateien/Ordner.
- **Voraussetzung:** Die Scope-Lücken aus der Rückkanal-Abnahme #65 Lauf A (insbesondere R1: `files` bei Nicht-Serien-Aufträgen) müssen geschlossen sein; sonst wäre die Auswahl aus Unterordnern ein direkter Hebel auf ungesicherte Pfade.
- Automatischer Abgleich Inbox gegen Outbox („was fehlt noch?“) wurde vom Planungsteam bewusst verworfen (Komplexität vs. Nutzen).
- **Folgepunkt (Kette Ordner-Folgen, 12.10.2026; Alex: „F1 wie empfohlen nicht mitnehmen“):** Ordner mit genau einer Videodatei, deren *Ordnername* kein `SxxExx` enthält (z. B. `CD1/Show.S01E01.mkv`), bleiben „Film“; die Typ-Erkennung über den Dateinamen würde auch Einzelaufträge ohne `files[]` ändern und wurde deshalb zurückgestellt (`docs/sessions/2026-10-12-inbox-ordnerfolgen/00-kickoff.md`, F1).
- **Skalierung sehr großer Gruppen (Rückkanal Ordner-Folgen F3, Alex, 12.10.2026: „1–3 wie empfohlen, übernimm den Patch und bereite den Handtest vor“):** Eine Gruppe aus 173 Einzelvideo-Ordnern rendert in der Zuordnungstabelle 173 Zeilen × alle Folgen als `<option>` → mögliches Einfrieren der Oberfläche; ein Fehler im 173er-Auftrag ist all-or-nothing. Bis dahin staffelweise verarbeiten (siehe #74).

### Aufwand (grob)
Mittel (Rekursion mit Tiefenbegrenzung + Aufklapp-UI, 2–3 Gate-A2-Runden).

---

## 72. Härtung `files[]`-Pfad: Restpunkte aus #65

- [ ] **Status:** teilweise erledigt (2026-11-29, Kette Smart-Inbox-Rundum E1–E3: **Punkt 4 Teil 1** `GROUP_VIDEO_EXTENSIONS` in `queue_api.py`, **Punkt 8** einheitliche Video-Endungslisten Backend `GROUP_VIDEO_EXTENSIONS` / Frontend `INBOX_VIDEO_EXT_RE`, **Punkt 9** beidseitige Sperre Gruppen- ↔ Ordner-Aufträge inkl. `#95`-Status-Badges, **Punkt 10a** unescapter Zeilen-/Checkbox-Tooltip mit `&`/`<`/`"` erledigt; offen bleiben Punkte 1–3, 4 Teil 2 `get_group_scope_files`, 5–7 sowie 10b–10d)

**Einordnung / Priorität:** Nicht blockierende Restpunkte aus den Rückkanal-Abnahmen zu #65 Lauf A (`docs/sessions/2026-10-08-roadmap64-65-inbox/rueckkanal-65a-r3.md`, Abschnitt 3; Alex, 11.10.2026: „super ja, die beiden sachen jetzt angehen“). Kein Punkt ist über einen legitimen Client erreichbar oder führt zu stillem Datenverlust.

**Problem / Punkte:**
1. **Ziel in fremdem Unterordner:** `explicit_renames`/`explicit_subs` mit relativem `new` in einen existierenden Inbox-Unterordner (kein `..`, nicht absolut, Ziel existiert noch nicht) passiert die Prüfung; die Datei würde in einen fremden Ordner gelegt (nur mit manipulierten Parametern).
2. **Zeitfenster Prüfung → Schreiben:** Zwischen `os.path.exists(Ziel)` und `os.rename`/Konvertierungsstart kann lokal eine neue Datei entstehen (Restrisiko auf einem Einzelplatz-Server).
3. **Pfad-Normalisierung:** `scope_files` mischt Roh- und `normpath`-Einträge; Rohstrings konsequent normalisieren. Der Konfinement-Check lehnt Dateinamen wie `..foo.mkv` konservativ ab.
4. **Aufräumen:** Endungsliste doppelt (`gui/core/helpers.py` `GROUP_VIDEO_EXTENSIONS` ≡ Liste in `gui/api/queue_api.py`); toter Code `get_group_scope_files` in `helpers.py`.
5. **Test-Hygiene:** `test_n1_nfo_…` in `tests/test_inbox_group_files.py` schaltet den TVDb-Abruf nicht per Mock ab (potenziell flaky).
6. **Wiederholungsläufe:** Die Revalidierung bei Retry ist statisch geprüft, aber ohne Test.
7. **Oberfläche (#65 Lauf B, `rueckkanal-65b.md` / `rueckkanal-65b-r2.md`):** kein `isProcessing`-Schutz an Gruppen-Knopf und Banner gegen schnellen Doppelklick (der Server bricht laut ab); Anime-Einträge ohne Hinweis, warum sie nicht gruppierbar sind; `is_dir`-Prüfung an zwei Stellen unterschiedlich formuliert (`=== true` vs. `=== false`); Folgen-Regex im Client `\d{1,3}` vs. Server `\d{1,2}`.
8. **Endungslisten bündeln:** In `gui/static/app.js` steht die 10er-Liste dreimal, an vier weiteren Stellen noch die alte 5er-Liste (u. a. Sichtbarkeit des Qualitäts-/Konvertierungs-Panels, Badge-Farbe) → eine gemeinsame Konstante; Ordner nur mit `.ts`-Dateien sollen das Konvertierungs-Panel nicht ausblenden.
9. **Überlappung `files[]`-Aufträge ↔ Ordner-Aufträge (Rückkanal Ordner-Folgen R1/R2, Alex, 12.10.2026: „1–3 wie empfohlen, übernimm den Patch und bereite den Handtest vor“):** (a) Die Doppelstart-Sperre ist zwischen Gruppen- und Ordneraufträgen in beide Richtungen blind: Gruppen-Aufträge vergleichen nur `job.files` (`gui/static/app.js` `executeSeriesWorkflow`), Ordner-Aufträge nur `project_name`, und Gruppen-Aufträge haben `project_name: ""` (`renderQueue` übernimmt leere Namen nicht in `activeProjectsProcessing`). (b) Ein laufender Gruppen-Auftrag sperrt die Inbox-Zeile eines betroffenen Ordners nicht (`processingSet.has(item.project)`); Auswahlkästchen und Quarantäne bleiben aktiv, Quarantäne bricht den Auftrag ab. Kein Quell-Datenverlust (laute Abbrüche), aber seit den Einzelvideo-Ordnern über die Oberfläche erreichbar. Fix-Idee: Gruppen-Aufträge mit den Ordnernamen ihrer `files` in `activeProjectsProcessing` registrieren. Details: `docs/sessions/2026-10-12-inbox-ordnerfolgen/rueckkanal.md` Abschnitt 2.
10. **Oberfläche, Restpunkte Kette Ordner-Folgen (Rückkanal Handtest-Nachbesserung, `docs/sessions/2026-10-12-inbox-ordnerfolgen/rueckkanal-nachbesserung.md`; Alex, 13.10.2026: „wie empfohlen, Befund 1 in die ROADMAP und weitermachen“):** (a) Zeilen-Tooltip „Verarbeitet wird: …“ bei Einzelvideo-Ordnern wird doppelt maskiert (`escapeHTML` + Setzen per DOM-Eigenschaft in `renderSmartInboxList`): `Law & Order` erscheint als `Law &amp; Order`; Fix: Rohwert setzen, `setAttribute`-Doppelung entfernen, Test mit `&`. Eine Gate-A2-Nachbesserung dafür scheiterte am entfernten Worker-Modell (Kit-Befund). (b) Die Auswahlleiste `#smart-inbox-bulk-actions` klebt nur in Fenstern breiter als 1024 px; darunter behält `.master-detail-layout` `overflow: hidden`, `position: sticky` wirkt nicht. (c) Im manuellen Serienmodus wird die Titel-Vorbelegung unmaskiert in `value="${cleanTitle}"` geschrieben (vorbestehend, Klasse wie #67); ein `"` im Dateinamen bricht das Eingabefeld. (d) Im manuellen Modus übernimmt der Serienordner den Gruppennamen mit Punkten (`Xyz.Show`); mit TMDB-/TVDB-Auswahl nicht betroffen.

**Ziel:**
Die Punkte schließen, ohne das Verhalten der Aufträge ohne `files[]` zu ändern.

### Risiken & Hinweise
- Punkt 1 vor bzw. mit #71 (Ordner aufklappen) mitdenken, weil dort Pfade mit Unterordnern regulär auftreten.
- Halb umbenannter Zustand nach Abbruch: siehe #68.

### Aufwand (grob)
Klein bis mittel (Prüfungen schärfen, Duplikate zusammenführen, 2–3 Tests).

---

## 73. OrbStack-Testumgebung: native ARM64-Variante für Handtests

**Einordnung / Priorität:** Werkzeug für lokale Handtests, Befund aus dem Handtest #65 Lauf B (11.10.2026; Alex: „1–2 wie empfohlen“).

**Problem:**
Die Testumgebung läuft bewusst als `linux/amd64` (wie das NAS-Image) und wird auf Apple-Silicon-Macs emuliert. Im Handtest #65 hing der Server zweimal komplett (Vorschau „Wird berechnet…“, `/api/healthz` ohne Antwort, fast alle Threads in `rt_mutex_schedule`, CPU 0 %, Signale an PID 1 wirkungslos). Derselbe Stand lief in einem nativen ARM64-Container ohne Hänger. Das stützt die Annahme eines Emulationsproblems, ist aber kein abschließender Beweis.

**Ziel:**
Eine dokumentierte, wiederholbare native Variante (`linux/arm64`) für Funktions-Handtests, ohne die amd64-Variante als Plattform-Prüfung zu verlieren.

**Umsetzung:**
1. Override-Datei (z. B. `compose.orbstack-arm64.yml`) mit `platform: linux/arm64` und eigenem Image-Tag.
2. Build ohne die Intel-VAAPI-Pakete (`intel-media-va-driver`, `i965-va-driver` gibt es für ARM64 nicht), z. B. über ein Build-Argument im `Dockerfile`, damit keine Dockerfile-Kopie nötig ist.
3. `scripts/orbstack-test.sh` um einen Schalter für die native Variante erweitern; Runbook `docs/ORBSTACK_TESTING.md` ergänzen.

### Risiken & Hinweise
- Die native Variante prüft keine Hardware-Transkodierung und nicht die Produktionsplattform; die Abnahme der Plattform bleibt beim amd64-Test bzw. beim Live-Test auf dem NAS.
- Das Build-Argument darf das veröffentlichte NAS-Image nicht verändern (Standardwert = heutiges Verhalten).

### Aufwand (grob)
Klein (Override-Datei, Build-Argument, Skript-Schalter, Runbook).

---

## 74. Inbox-Gruppen: Staffel-Schnellauswahl

**Status:** Erledigt (2026-10-19, Feature-Kette (Pilot) #74 + #80-Rest + #83, Branch `feat/roadmap-74-staffel-schnellauswahl`, `docs/sessions/2026-10-18-roadmap74-staffel-kette/`; Etappe E1: Gruppenzeile mit ≥ 2 Staffeln zeigt je Staffel „Staffel N (k)“, Knopf „Auswählen“ heißt „Alle verarbeiten“, Banner gruppiert Mehrstaffel-Gruppen nur und zeigt einen Hinweis, gemeinsame Start-Sperre an allen vier Startstellen, Cache-Buster app.js v104. Gate-A2 APPROVED, Rückkanal ABNAHME: JA, Handtest Alex bestanden). Abweichend von Umsetzung Punkt 2 (Alex, Plan-Go 2026-10-18, S1 = A): Der Staffel-Knopf startet den Serien-Dialog direkt mit den Folgen der Staffel, ohne Umweg über `selectedInboxProjects`. K2 „Rest der Gruppe“ bleibt offen. Folgepunkte → #87, #88.

**Einordnung / Priorität:** Kandidat K1 aus der Rückkanal-Abnahme der Kette Ordner-Folgen (`docs/sessions/2026-10-12-inbox-ordnerfolgen/rueckkanal.md` Abschnitt 4; Alex, 12.10.2026: „1–3 wie empfohlen, übernimm den Patch und bereite den Handtest vor“). Nach dem NAS-Live-Test mit Staffel 11 bewerten.

**Problem:**
Eine Seriengruppe mit vielen Folgen (Live-Fall: 173 Ordner, 11 Staffeln) lässt sich nur als Ganzes oder per Einzelklick auf jedes Auswahlkästchen staffelweise verarbeiten (23 Klicks für eine Staffel). Nach „Als Serie gruppieren“ im Banner sind die Einzelkästchen weg.

**Ziel:**
Im Gruppenkopf ein Klick pro Staffel, der genau deren Folgen auswählt; Verarbeitung dann über den bestehenden Weg „Ausgewählte als Serie verarbeiten“.

**Umsetzung:**
1. Staffel-Liste aus den bereits ermittelten `_se.season` der Gruppenmitglieder.
2. Auswahl setzt `selectedInboxProjects` für die Mitglieder dieser Staffel; keine Server-Änderung.
3. Frontend-Tests (Auswahl je Staffel, Zusammenspiel mit Sortierung und Banner).

### Risiken & Hinweise
- Verwandt: K2 „Rest der Gruppe auswählen“ (erst nach Live-Test bewerten); #72 Punkt 9 (Doppelstart-Sperre).

### Aufwand (grob)
Klein (reine Oberfläche, ein Gate-A2-Lauf).

---

## 75. Inbox-Gruppen: alle Vorschläge sichtbar, „Ignorieren“ umkehrbar

**Status:** Erledigt (2026-10-17, Branch `feat/roadmap-75-inbox-gruppen`; Banner zeigt alle offenen Vorschläge mit aufklappbarer Liste „Weitere Vorschläge (n)“, „Ignorieren“ in `localStorage` mit Rückweg „Ausgeblendete Vorschläge (n) – wieder anzeigen“ einzeln und für alle, Banner-Fehlerfall aus #80 mit Rücknahme, Inline-Meldung und `console.error`, Doppelstart-Sperre, Cache-Buster app.js v103 / style.css v51. Volles Planungsteam, Gate-A2 Lauf 1 + Lauf 2 (Rückkanal-Auflage F-A, F-G, F-H) + Lauf 3 (Handtest: Aufklapp-Zustand über den 6-Sekunden-Takt) je APPROVED nach 1 Runde, Rückkanal ABNAHME: JA, Handtest Alex bestanden). Folgepunkte → #82–#84, #86.

**Einordnung / Priorität:** Wunsch von Alex aus dem Handtest der Kette Ordner-Folgen (13.10.2026, wörtlich: „perspektivisch sollten wir auch dafür sorgen, dass ähm, alle Zusammenziehvorschläge ähm, darstellbar sind. Und auch es bei selbst wenn man auf Ignorieren klickt, vielleicht weil ähm, noch nicht alle Folgen vorhanden sind, ähm, und man es trotzdem dann ähm, erstmal raushaben möchte, dass es dann sozusagen auch einen Weg zurück gibt.“). Zusammen mit #74 als kleine Kette „Gruppen-Bedienung“ nach dem NAS-Live-Test.

**Problem:**
1. Das Banner „Als Serie gruppieren“ zeigt immer nur einen Vorschlag; weitere erscheinen erst nach „Ignorieren“.
2. „Ignorieren“ wird nur im `sessionStorage` des Tabs gemerkt (`smart-inbox-ignore-group-<Schlüssel>`); in der Oberfläche gibt es keinen Weg zurück (nur neuer Tab oder Entwicklerwerkzeuge).

**Ziel:**
Alle erkannten Gruppenvorschläge sind sichtbar (z. B. aufklappbare Liste im Banner); ausgeblendete Vorschläge lassen sich über „Ausgeblendete Vorschläge (n) – wieder anzeigen“ zurückholen.

**Umsetzung:**
1. Banner: Liste aller nicht angewendeten Gruppen statt erster Treffer.
2. Ausgeblendet-Zähler mit „wieder anzeigen“ (einzeln und alle).
3. Frontend-Tests (mehrere Gruppen, Ignorieren und Zurückholen, Sortierung).

### Risiken & Hinweise
- Sehr viele Vorschläge: Liste begrenzen bzw. einklappen.
- Verwandt: #74 (Staffel-Schnellauswahl), #72 Punkt 10 (Tooltip/Leiste).

### Aufwand (grob)
Klein bis mittel (reine Oberfläche, ein Gate-A2-Lauf).

## 76. Bugfix: Folgenzuordnung ignoriert die Staffel bei „Alle Staffeln“

**Status:** Erledigt (2026-10-15, Branch `fix/roadmap-76-staffel-zuordnung`; Gate-A2 APPROVED nach 2 Runden, Rückkanal ABNAHME: JA, Handtest Alex im Anbieter-Modus TMDB mit „Alle Staffeln“ bestanden: S11E01/E02/E07/E14/E17 alle in Staffel 11).

**Einordnung / Priorität:** Hoch. Befund aus dem NAS-Live-Test der Kette Ordner-Folgen (13.10.2026, Staffel 11 „The Walking Dead“); vorbestehend, vor dem Ausführen erkannt. Alex: „1 wie empfohlen, pCloud war gewollt“.

**Problem:**
Im Serien-Ablauf mit Anbieter- oder Profilauswahl und aktivem „Alle Staffeln“ liefert die Server-Zuordnung (`gui/api/search_api.py`, `guess_ep_num` + Schlüsselsuche) für `S11E01` nur die Folgennummer 1 und wählt den ersten Schlüssel mit dieser Nummer (`S01E01`). Ergebnis im Live-Test: S11E01→S01E01, S11E07→S02E07, S11E14→S03E14, S11E17→S10E17. Die Server-Zuordnung hat Vorrang vor der korrekten Client-Erkennung (`guessSeasonAndEpisode`, `gui/static/app.js` `renderMatchingMatrix`). Würde ausgeführt, landen Folgen falsch benannt in fremden Staffelordnern (namensgleiche Bestandsfolgen gehen per Transfer-Schutz in die Quarantäne).

**Ziel (präzisiert, Alex 2026-10-15: „1–3 wie empfohlen, starte die Kette“):**
Trägt der Dateiname eine Staffel (`SxxEyy`, auch `xxXyy`), wird zuerst exakt der Schlüssel `S{xx}E{yy}` gesucht (unabhängig von führenden Nullen). Enthält die Folgenliste Schlüssel dieser Staffel, aber nicht den exakten, bleibt die Datei **ohne Zuordnung** (manuell zuordnen) — ein Schlüssel einer anderen Staffel wird dann nie gewählt, auch nicht über `absolute_number` oder die Folgennummer im Schlüssel. Enthält die Liste die Staffel der Datei gar nicht (andere Zählweise, z. B. Jahres-Schlüssel `S2010E39` bei Datei `S01E39`), gilt das bisherige Verhalten (Alex 2026-10-15: „ja, ADR 1 so verfeinern wie empfohlen“). Folgenlisten mit einfachen Nummern (Einzelstaffel) und Dateinamen ohne Staffel (absolute Nummern, `(381)`, `ep 05`) verhalten sich wie bisher.

**Umsetzung:**
1. `guess_ep_num` um die Staffel erweitern (oder eigener Pfad für `SxxEyy`/`xxXyy`): exakte Schlüsselsuche zuerst; bei Staffel-Schlüsseln ohne Treffer keine Zuordnung. Ursache sitzt an zwei Stellen: `absolute_number`-Prüfung und Suffix-Suche im Schlüssel greifen beide nur die Folgennummer.
2. Backend-Tests: Mehrstaffel-Folgenliste, `S11E01` → `S11E01`; Einzelstaffel-Liste unverändert; absolute Nummern unverändert.
3. Handtest im Anbieter-/Profilmodus mit „Alle Staffeln“ (nicht nur manueller Modus).

### Risiken & Hinweise
- Workaround bis zum Fix: staffelweise verarbeiten (Staffel einstellen statt „Alle Staffeln“) und die Zuordnungstabelle vor dem Ausführen prüfen.
- Umsetzung über Gate-A2 erst nach Reparatur des Worker-Modells (Kit).

### Aufwand (grob)
Klein (eine Funktion, 3–4 Tests, ein Gate-A2-Lauf).
## 77. Inbox: Auswahl nach Auftragsstart leeren bzw. auf sichtbare Einträge beschränken

**Status:** Erledigt (2026-10-16, Branch `fix/roadmap-77-inbox-auswahl`; Variante A: Auswahl bereinigt sich beim Neuzeichnen, Bulk-Weg sendet nie Einträge ohne aktuellen Inbox-Treffer, sichtbare Meldung bei übersprungenen Einträgen, Cache-Buster v102. Gate-A2 Lauf 1 + Nachbesserungslauf 2 (F1 unmaskierter Selektor bei `"` im Namen, F2 Test-Hintertür, F3) je APPROVED nach 1 Runde, Rückkanal ABNAHME: JA, Handtest Alex bestanden). Folgepunkte → #80, #81.

**Einordnung / Priorität:** Mittel bis hoch (Bedienung). Befund aus dem NAS-Betrieb nach dem Live-Test der Kette Ordner-Folgen (13.10.2026). Vorbestehend seit #65 (auch lose Dateien), durch die Einzelvideo-Ordner bei jeder Staffel sichtbar.

**Problem:**
`selectedInboxProjects` (`gui/static/app.js`) wird nur über „Auswahl aufheben“ oder Abhaken geleert, nicht nach dem Start eines Auftrags. Verarbeitete Einträge verschwinden aus der Liste (Ordner leer, `video_count == 0`), bleiben aber unsichtbar ausgewählt. Beim nächsten „Ausgewählte als Serie verarbeiten“ findet der Bulk-Weg für sie keinen Inbox-Eintrag und schickt den nackten Ordnernamen (`|| { project: proj }`) → Server lehnt mit „Ordner sind im files-Parameter nicht erlaubt: ThWaDeS11E01“ ab (laut, keine Dateibewegung). Workaround: Seite neu laden oder „Auswahl aufheben“.

**Ziel:**
Nach erfolgreichem Auftragsstart ist die Auswahl leer; beim Rendern der Inbox werden Auswahl-Einträge ohne aktuellen Listeneintrag entfernt; der Bulk-Weg schickt nie einen Eintrag ohne aktuellen Inbox-Treffer.

**Umsetzung:**
1. Auswahl nach erfolgreichem Einreihen leeren (Bulk-, Banner- und Gruppen-Weg).
2. In `renderSmartInboxList` die Auswahl auf aktuell gelieferte Einträge beschneiden; Zähler der Leiste entsprechend.
3. Bulk-Weg: Einträge ohne Treffer in `currentSmartInboxRawSuggestions` verwerfen und sichtbar melden statt Ordnernamen zu senden.
4. Frontend-Tests (Auswahl nach Job, verschwundene Einträge, Zähler).

### Risiken & Hinweise
- Verwandt: #72 Punkt 9 (Doppelstart-Sperre), #74 (Staffel-Schnellauswahl).

### Aufwand (grob)
Klein (reine Oberfläche, ein Gate-A2-Lauf).

## 78. Folgenzuordnung: Dateinamen „Staffel X Folge Y“ serverseitig erkennen

**Status:** Erledigt (2026-10-16, Branch `fix/roadmap-78-staffel-folge`; Regeln R6 + R3a, Gate-A2 APPROVED nach 1 Runde, Rückkanal ABNAHME: JA, Handtest Alex im Anbieter-Modus TMDB mit „Alle Staffeln“ bestanden: 7 Schreibweisen inkl. `twd_staffel_11_ep_7` und `Staffel 10 Folge 18` korrekt). Folgepunkte → #79.

**Einordnung / Priorität:** Mittel. Befund aus dem Rückkanal zu #76 (2026-10-15, `docs/sessions/2026-10-15-roadmap76-staffel/rueckkanal.md`, Befund 3).

**Problem:**
Die Server-Zuordnung (`gui/api/search_api.py`, `/match-episodes`) erkennt Staffel und Folge nur bei `SxxEyy` und `xxXyy`. Namen wie „Staffel 11 Folge 14“ fallen in den alten Pfad (isolierte Zahl → `absolute_number`/Suffix) und können bei „Alle Staffeln“ weiterhin einer fremden Staffel zugeordnet werden; der Client könnte das Muster (`gui/static/js/parse.js`), verliert aber gegen den Server-Wert.

**Ziel:**
Die Staffel-Regeln R1–R3 aus #76 auch für „Staffel X Folge Y“ (und ggf. „Season X Episode Y“) anwenden.

### Aufwand (grob)
Klein (Muster in `parse_season_episode` ergänzen, 2–3 Tests, ein Gate-A2-Lauf).

## 79. Folgenzuordnung: Restgrenzen nach #78

**Einordnung / Priorität:** Niedrig. Befunde aus dem Rückkanal zu #78 (2026-10-16, `docs/sessions/2026-10-16-roadmap78-staffel-folge/rueckkanal.md`, Befunde 3 und 4); Verhalten durch #78 nicht verschlechtert.

**Problem:**
1. Listen mit reinen Nummern-Schlüsseln und absoluter Zählung (Anime, Mediathek/yt-dlp `"1"…"N"`): `Staffel 11 Folge 30` wird über R3a `"30"` zugeordnet (vorher `"11"`); richtig wäre die absolute Nummer der Folge. Dafür fehlt der Zusammenhang Staffel → absolute Nummer.
2. Umgekehrte Reihenfolge (`Folge 14 Staffel 11`) wird nicht als Staffel/Folge erkannt (Server und Client).
3. `(\d+)x(\d+)` liest Auflösungen wie `1920x1080` als Staffel 1920 (seit #76, folgenlos, solange die Liste keine solche Staffel hat).

**Ziel:**
Je Punkt entscheiden, ob eine Regel nötig ist oder die Grenze dokumentiert bleibt.

### Aufwand (grob)
Klein bis mittel (Punkt 1 braucht Metadaten-Kontext).

## 80. Inbox: stille `catch`-Blöcke in Bulk-Weg, Gruppen-Banner und Gruppenzeile

**Status:** Erledigt — Banner-Stelle in #75 (2026-10-17); Bulk-Weg und Gruppenzeile (inkl. Staffel-Knöpfe) in Etappe E2 der Feature-Kette (Pilot) #74 + #80-Rest + #83, Branch `feat/roadmap-74-staffel-schnellauswahl`, `docs/sessions/2026-10-18-roadmap74-staffel-kette/` (2026-10-19): Inline-Meldung, die den 6-s-Neuaufbau übersteht, plus `console.error`.

**Einordnung / Priorität:** Mittel. Befund aus dem Rückkanal zu #77 (2026-10-16, `docs/sessions/2026-10-16-roadmap77-inbox-auswahl/rueckkanal.md`, Hinweis d); vorbestehend.

**Problem:**
Scheitert der Start des Serien-Workflows, geben die `catch`-Blöcke in `updateBulkActionsBarUI` (Bulk-Weg), im Gruppen-Banner und in der Gruppenzeile (`gui/static/app.js`) nur den Knopf wieder frei — ohne Meldung und ohne Log. Der Nutzer sieht „nichts passiert“ (Verstoß gegen „Fehler müssen sichtbar sein“). In #77 hat genau dieses Muster den Selektor-Fehler bei `"` im Namen verborgen.

**Ziel:**
Alle drei Stellen melden Fehler sichtbar (Meldung mit kurzer Beschreibung) und protokollieren sie (`console.error`).

### Aufwand (grob)
Klein (drei Stellen, Frontend-Tests, ein Gate-A2-Lauf).

## 81. Einzelvideo-Ordner: Reste in der Inbox nach der Verarbeitung

- [x] **Status:** erledigt (2026-11-29, Kette Smart-Inbox-Rundum Etappe E2 — vorbestandssichere Mitnahme frisch erzeugter `{clean_title}-thumb.jpg` ohne stilles Ziel-Überschreiben sowie atomar gegen Parallel-Job-Claims (`run_quarantine_if_unclaimed_and_active`), Abbruch/Pause, Symlinks, versteckte/unlesbare Dateien und `< 300 MB`-Samples abgesicherte Quellordner-Quarantäne in `gui/workers/processor.py` & `gui/core/jobs.py` inkl. `tests/test_inbox_hygiene_81_68.py`)

**Einordnung / Priorität:** Mittel, Ursache ungeklärt. Beobachtung im Handtest zu #77 (2026-10-16, lokale OrbStack-Testumgebung, Einzelvideo-Ordner `The.Walking.Dead.S11E01…04`, Serien-Ablauf über die Bulk-Leiste).

**Beobachtung:**
Nach erfolgreicher Verarbeitung (Videos und NFOs korrekt in `Output/Serien/The Walking Dead (2010)/Staffel 11/…`) bleiben in der Inbox die leeren Ordner `The.Walking.Dead.S11E01` … `S11E04` zurück, und die Folgen-Vorschaubilder (`The Walking Dead (2010) - S11E0x - …-thumb.jpg`) liegen lose im Inbox-Wurzelordner statt neben der Folge in der Ausgabe.

**Ziel:**
Klären, ob vorbestehend (seit #71 Einzelvideo-Ordner) und ob Vorschaubild-Ziel und Aufräumen leerer Quellordner bei `files[]` mit `single_video_relpath` fehlen. Verwandt: #68 (Inbox-Aufräumen fremder leerer Ordner).

### Aufwand (grob)
Erst Diagnose (Live-Prüfung auf dem NAS, Code `processor.py`), dann eigener Lauf.

---

## 82. Inbox-Gruppen: ignorierte Vorschläge bei neuen Folgen automatisch zurückholen

- [x] **Status:** erledigt (2026-11-29, Kette Smart-Inbox-Rundum Etappe E3 — `episodeCount` & `members` in `smart-inbox-ignore-group-<key>` mit automatischer Reaktivierung bei neuen Folgen und Abwärtskompatibilität für Alt-Einträge `{"ignored": true}` inkl. `tests/frontend/inbox_comfort_e3.test.js`)

**Einordnung / Priorität:** Niedrig bis mittel. Entscheidung von Alex in der Kette #75 (Freigabepunkt 1, 2026-10-17, wörtlich: „Q1 C, Q2 A, Q3 A, Q4 A – starte Akt 2.“): in #75 nur manuelles Wiederanzeigen, automatisches Zurückholen als eigener Punkt. Sinnvoll erst nach #74 und nach Live-Erfahrung mit #75.

**Ziel:**
Ein ignorierter Gruppenvorschlag erscheint wieder als offener Vorschlag, wenn seit dem Ignorieren neue Folgen dieser Gruppe in der Inbox liegen (Alex' Anlass: Serie „erstmal raushaben“, solange Folgen fehlen).

**Umsetzung (Skizze):**
1. Ignorier-Wert `{"ignored": true}` (#75, ADR-75-2) um z. B. `episodeCount` bzw. die Folgenliste beim Ignorieren erweitern; fehlendes Feld = altes Verhalten.
2. Beim Rendern vergleichen; bei Zuwachs Schlüssel entfernen und den Vorschlag als „neu“ markieren.
3. Frontend-Tests (Zuwachs, gleiche Anzahl, Folgen entfernt).

### Aufwand (grob)
Klein (reine Oberfläche, ein Gate-A2-Lauf).

---

## 83. Inbox-Gruppen: Apply-Sperre bei hängender Seriensuche

**Status:** Erledigt (2026-10-19, Etappe E3 der Feature-Kette (Pilot) #74 + #80-Rest + #83, Branch `feat/roadmap-74-staffel-schnellauswahl`, `docs/sessions/2026-10-18-roadmap74-staffel-kette/`): `searchSeries` bricht nach 30 s ab (`SERIES_SEARCH_TIMEOUT_MS`) und meldet „Suchfehler: Zeitüberschreitung nach 30 Sekunden. Bitte erneut versuchen.“; eine von einer neueren Suche abgelöste Suche bleibt still; die Sperre wird frei.

**Einordnung / Priorität:** Mittel. Befund F-B aus dem Rückkanal zu #75 (2026-10-17, `docs/sessions/2026-10-16-roadmap75-inbox-vorschlaege/rueckkanal.md`).

**Problem:**
Die Banner-Sperre `groupWorkflowRunning` (#75, ADR-75-4) wird erst zurückgesetzt, wenn `startSeriesGroupWorkflow` samt `searchSeries()` aufgelöst ist. `searchSeries` hat einen `AbortController`, aber keinen Timeout. Hängt `/api/search`, sind alle weiteren Starts aus dem Banner bis zum Neuladen gesperrt (Ignorieren/Wiederanzeigen bleiben nutzbar).

**Ziel:**
Timeout für die Seriensuche (mit sichtbarer Meldung im Suchbereich) oder Watchdog, der die Sperre nach einer Höchstdauer freigibt.

### Aufwand (grob)
Klein (Frontend, ein Gate-A2-Lauf).

---

## 84. Gruppenschlüssel: Sonderzeichen und Mehrfach-Leerzeichen aus Dateinamen

**Einordnung / Priorität:** Niedrig bis mittel, vorbestehend. Befund F-F aus dem Rückkanal zu #75 (2026-10-17) und der Browser-Probe von Claude Code.

**Problem:**
Der Gruppenschlüssel kommt aus `suggested_query`/`single_video_query`; das Backend bereinigt über `clean_show_name` (`gui/core/utils.py`, entfernt alles außer `[a-zA-Z0-9\s._-]`). Aus `Delta <&> Show.S01E01.mkv` wird „Delta  Show“ (Doppel-Leerzeichen), aus `Law & Order` wird „Law  Order“. Das beeinträchtigt Anzeige und Seriensuche legitimer Namen.

**Ziel:**
Legitime Zeichen (z. B. `&`, `'`) erhalten, Mehrfach-Leerzeichen zusammenfassen; Ignorier-Schlüssel aus #75 bleiben kompatibel oder werden bewusst migriert.

**Ergänzung (Rückkanal Kette #74, W-2, 2026-10-19):** Zwei verschiedene Titel können auf denselben bereinigten Schlüssel fallen. Der Schlüssel wird inzwischen auch für `groupRowStartErrors` (Fehlermeldung der Gruppenzeile) und `appliedInboxGroups` genutzt; im Kollisionsfall landet eine Meldung bei der falschen Gruppe. Beim Fix Kollisionen erkennen oder vermeiden.

### Aufwand (grob)
Klein bis mittel (Backend + Tests; Auswirkungen auf bestehende Profile/Zuordnung prüfen).

---

## 85. Inbox-Gruppen-Banner: Aufklapp-Zustand innerhalb der Sitzung halten

**Status:** [x] erledigt in der Kette #75 (Lauf 3, 2026-10-17) — Handtest Alex: Banner klappte durch den 6-Sekunden-Takt (`loadStatus` → `renderSmartInboxList`) von selbst zu.

**Einordnung / Priorität:** Niedrig. Befund F-E aus dem Rückkanal zu #75 (2026-10-17), Vorschlag des produktberater.

**Problem:**
Jede Aktion im Banner (Ignorieren, Wiederanzeigen) zeichnet es neu und klappt „Weitere Vorschläge“ und „Ausgeblendete Vorschläge“ wieder zu (in #75 bewusst so entschieden, Briefing Abschnitt 4). Wer mehrere Vorschläge nacheinander ignoriert, muss jedes Mal neu aufklappen.

**Ziel:**
Aufklapp-Zustand im Modulzustand merken, solange die Seite offen ist (nicht über Neuladen).

### Aufwand (grob)
Klein.

---

## 86. Inbox-Gruppen-Banner: Architektur-Notizen für künftige Umbauten

**Einordnung / Priorität:** Notiz, kein eigener Lauf. Befunde F-C und F-D aus dem Rückkanal zu #75 (2026-10-17).

- **F-C:** `updateGroupBannerUI` prüft „ignoriert“ vor „angewendet“. Heute unkritisch, weil `appliedInboxGroups` nur im Banner-Apply-Handler beschrieben wird. Kommt ein zweiter Schreiber hinzu (z. B. Rest von #80, #82), Reihenfolge prüfen bzw. Ignorier-Schlüssel beim Anwenden bereinigen.
- **F-D:** Klick-Handler werden per Index (`querySelectorAll(...)[i]` ↔ `openGroups[i]`/`ignoredGroups[i]`) gebunden. Korrekt, solange jede Zone pro Gruppe genau einen Knopf je Typ rendert. Beim nächsten Banner-Umbau (z. B. #74) Handler direkt beim Erzeugen des Knotens binden.

---

## 87. Inbox-Gruppen-Banner: Sofortstart übergibt Folgen unsortiert

- [x] **Status:** erledigt (2026-11-29, Kette Smart-Inbox-Rundum Etappe E3 — aufsteigende Sortierung nach `(season, episode, project)` vor `startSeriesGroupWorkflow` im Einzelstaffel-Banner-Sofortstart inkl. `tests/frontend/inbox_comfort_e3.test.js`)

**Einordnung / Priorität:** Niedrig bis mittel, vorbestehend. Befund W-1 aus dem Rückkanal der Kette #74 (2026-10-19, `docs/sessions/2026-10-18-roadmap74-staffel-kette/rueckkanal.md`) und der Browser-Probe von Claude Code.

**Problem:**
Der Banner-Sofortstart (seit #74 nur noch bei Gruppen mit genau einer Staffel) übergibt `members` in Erkennungsreihenfolge an `startSeriesGroupWorkflow` (Browser-Probe: Single Show E02, E03, E01). Die Gruppenzeile nutzt dagegen die nach Staffel/Folge sortierten `items`. Folge: Zuordnungstabelle in falscher Anzeige-Reihenfolge; die S/E-Zuordnung selbst ist dateinamenbasiert und nicht betroffen.

**Ziel:**
Beide Startwege übergeben die Folgen in derselben, sortierten Reihenfolge.

### Aufwand (grob)
Klein (eine Sortierung + ein Frontend-Test).

---

## 88. Inbox-Gruppen: Wartbarkeits-Restpunkte der Kette #74

**Einordnung / Priorität:** Niedrig, Notiz. Kosmetische Befunde aus Ampel-Prüfung und Rückkanal der Kette #74 (2026-10-19, K-1 bis K-5). Kein Punkt beeinträchtigt das Verhalten.

- **K-1/K-4:** Nach erfolgreichem Start bleibt ein Staffel-/Alle-Knopf bis zum nächsten 6-s-Neuaufbau auf „wird gestartet…“; der Knopf-Restore im Fehler-`catch` ist wirkungslos, weil der direkt folgende Neuaufbau den Knoten ersetzt. Aufräumen oder bewusst so lassen.
- **K-2:** Die Fristmeldung nennt fest „30 Sekunden“. Wird die Dauer je konfigurierbar, den Text aus `SERIES_SEARCH_TIMEOUT_MS` ableiten.
- **K-3:** Vier Frontend-Testdateien tragen denselben Timer-Stub (Fake-Timer-Queue ab 30 s). Gemeinsames Test-Harness extrahieren, wenn ohnehin ein Harness-Umbau ansteht.
- **K-5:** Die String-Guards in `searchSeries` greifen bei identischem Suchtext nicht; ein schmales, vorbestehendes Rennen ohne Korrektheitsfolge. Optional ebenfalls auf den Sequenzzähler umstellen.

---

## 89. Inbox-Gruppen: Ordner mit Folge plus Sample-Video werden nicht gruppiert

**Status:** Erledigt (2026-10-22, Branch `fix/roadmap-89-sample-ordner`; Einzelvideo-Erkennung zählt Samples nicht mehr mit — gemeinsame Regel `find_sample_video_files`, auch in der Vorschau; `.nfo`/`.sfv` sind keine Gruppen-Begleitdateien mehr, damit kein NFO-Kollisionsabbruch; Fehler bei der Größenabfrage werden protokolliert. Schlanke Kette ohne Kreativteam-Akte, plan-reviewer APPROVE in Runde 2, Gate-A2 Lauf 1 + Lauf 2 (Rückkanal-Befund B2) je APPROVED nach 1 Runde, Rückkanal ABNAHME: JA, Handtest Alex bestanden). Folgepunkte → #90, #81.

**Einordnung / Priorität:** Hoch (Live-Bestand blockiert). Befund von Alex (2026-10-22, Screenshot NAS-Inbox): die Ordner `LtnsvS01E01` … `LtnsvS01E08` („Lanterns“) erscheinen einzeln als „Serie erkannt“, ohne Gruppenvorschlag und ohne Auswahlkästchen.

**Ursache (Claude Code, lesend am NAS-Bestand und Code belegt):**
Jeder Ordner enthält einen Release-Unterordner `Lanterns.S01E0x.German.DL.1080p.WEB.h264-WvF/` mit der Folge (`….mkv`, ca. 2,7 GB), einem `Sample/…-sample.mkv` (ca. 68 MB), `….nfo` und `….sfv`, daneben einen Werbe-Ordner `!!!WENN IHR MICH UNTERSTÜTZEN WOLLT!!!/` (`.txt`, `.URL`). Die Einzelvideo-Erkennung aus #71 verlangt genau eine Videodatei (`gui/api/project_api.py`, `if is_dir and len(group_video_files) == 1`); das Sample zählt mit → 2 Videos → kein `single_video_relpath`/`single_video_query` → das Frontend schließt den Ordner von Gruppierung und Kästchen aus (`gui/static/app.js`, `detectInboxGroups`, `isTvSingle`). Die Vorschau kennt bereits eine Sample-Erkennung (`gui/api/queue_api.py`: „sample“ im Namen/Pfad oder < 300 MB neben einer > 300 MB großen Datei), die Inbox-Analyse nutzt sie nicht.

**Ziel:**
Ordner, die nach Abzug von Samples genau eine Videodatei enthalten, gelten als Einzelvideo-Ordner (Gruppierung + Kästchen wie bei #71). Das Sample bleibt liegen und wird nicht mitverarbeitet.

**Offen / zu prüfen:**
- Release-Begleitdateien neben der Folge (`<stem>.nfo`, `<stem>.sfv`) zählen heute als Begleitdateien (`find_group_companion_files`) und wandern mit; die Vorschau benennt die `.nfo` in `<Titel>.nfo` um. Klären, ob dadurch die erzeugte Episoden-NFO überschrieben oder verunreinigt wird.
- Folgepunkt #81 (leere Ordner/Reste nach der Verarbeitung) betrifft diesen Bestand ebenfalls.

### Aufwand (grob)
Klein (Backend-Erkennung + Tests, ein Gate-A2-Lauf); ggf. zweite Etappe für die Begleitdateien.

---

## 90. Sample-Erkennung und Einzelvideo-Ordner: Restpunkte aus #89

- [ ] **Status:** weitgehend erledigt (2026-11-29, Kette Smart-Inbox-Rundum E1–E3: **R1** Top-Level-Projektordner `Sample` via `relative_to_project=False` in `find_sample_video_files`, **R3** sichtbarer Hinweis `+N Sample(s) ignoriert` mit Tooltip `ignored_samples`, **R4** `rel_f_internal_segs`-Angleichung in `queue_api.py` und **R5** einheitliche 10er-Endungsliste `GROUP_VIDEO_EXTENSIONS` erledigt; offen bleibt lediglich der optionale Zusatztest **R6** für TV-Vorschau ohne `files[]` mit Sample-Unterordner)

**Einordnung / Priorität:** Niedrig bis mittel. Sammelpunkt aus dem Rückkanal zu #89 (2026-10-22, `docs/sessions/2026-10-22-roadmap89-sample-ordner/rueckkanal.md`, Befunde B1, B3, B5–B7). Alex, wörtlich: „Ja: B2 per Nachtrag und Gate-A2-Lauf 2 beheben, R1 und R3–R6 als ROADMAP-Sammelpunkt #90 eintragen; danach Handtest.“

- **R1 (B1):** Die Sample-Erkennung prüft das Pfadsegment „sample“ auf dem Pfad relativ zur Inbox. Ein Inbox-Ordner, der exakt `Sample` heißt, macht alle seine Videos zu Samples und ist nicht mehr gruppierbar (neu seit #89, Realismus sehr gering). Fix: Segmentprüfung relativ zum Projektordner (`gui/api/project_api.py`, `gui/core/helpers.py` `find_sample_video_files`).
- **R3 (B3):** Kriterium 2 (< 300 MB neben > 300 MB) wertet eine echte kurze Folge als Sample; der Ordner wird gruppierbar, die kleine Folge bleibt ohne Hinweis liegen. Fix: sichtbarer Hinweis, wenn bei der Gruppenverarbeitung ein als Sample gewertetes Video liegen bleibt, oder Kriterium schärfen; Risiko im #89-Briefing nachtragen.
- **R4 (B5):** `gui/api/queue_api.py` prüft „sample“ im Namen/Pfad für Begleitdateien noch inline (Zuordnung von Dateien zu Samples); auf eine gemeinsame Quelle umstellen, wo fachlich gleich.
- **R5 (B6):** `video_count` (6er-Liste) und Gruppen-/Sample-Erkennung (10er-Liste `GROUP_VIDEO_EXTENSIONS`) nutzen unterschiedliche Endungslisten (vgl. #72 Punkt 8).
- **R6 (B7):** Test für die TV-Vorschau ohne `files[]` mit Sample-Unterordner ergänzen.

### Aufwand (grob)
Klein je Punkt; sinnvoll gebündelt mit #81 (Inbox-Reste nach der Verarbeitung), das laut Rückkanal an Dringlichkeit gewonnen hat.

---

## 91. Ähnliche-Titel-Hinweis: Restpunkte aus #158/#159

**Einordnung / Priorität:** Niedrig bis mittel. Sammelpunkt aus dem Rückkanal zum Ähnliche-Titel-Hinweis (2026-11-05, `docs/sessions/2026-11-05-aehnliche-titel/rueckkanal.md`) und dem Handtest von Alex auf dem NAS (Folge-Fix #159). Das Feature selbst ist umgesetzt und live (#158 Feature, #159 Fix für Funktionswort-Rauschen, NAS-Sonderzeichen und Unterordner-Dubletten).

- **R1 – Scan nur einmal, Zeitlimit:** Der Ordner-Scan der Zielkategorie läuft pro Vorschau zweimal (Stufe 1 und Stufe 2) und blockiert synchron. Bei langsamem oder hängendem SMB/NAS kann die Vorschau spürbar verzögert werden. Fix: einmal scannen und beide Stufen auf dem Ergebnis rechnen; Zeitlimit oder Thread-Schutz gegen hängende Mounts.
- **R2 – Heuristik V2:** Keine Mehrzahl-/Stamm-Erkennung („Alien: Romulus“ findet „Aliens“ nicht), keine Kürzel („X2“ findet „X-Men“ nicht), kein Token-Präfix. Mehr Stoppwörter nur anhand echter Fehlalarme ergänzen.
- **R3 – Sammelordner mit loser Datei:** Ein Ordner mit direkt liegender `.nfo` oder Videodatei gilt seit #159 als Filmordner; Filme in seinen Unterordnern werden dann nicht gelistet (z. B. Sammlungsordner mit `collection.nfo`). Fix: Erkennung schärfen, z. B. nur Film-NFO oder Ordnername gegen Dateinamen prüfen.
- **R4 – Frontend-Render absichern:** Fällt die Anzeige der Treffer im Frontend aus, bricht die ganze Vorschau ab. Eigener `try`-Block um den Render, damit „Jetzt final verarbeiten“ immer erreichbar bleibt.
- **R5 – NFO-Label sauber trennen:** Die Whitelist der NFO-Provider enthält `tmdb_tv`, obwohl nur Filme geprüft werden. Korrekt beschriften und danach `tmdb_tv` aus der Whitelist nehmen.
- **R6 – Vier Ähnlichkeitssysteme zusammenführen:** Im Code existieren inzwischen vier getrennte Namens-Ähnlichkeitssysteme (u. a. `calculate_match_score`, Duplikat-Erkennung, dieser Hinweis). Konsolidierung prüfen, nur mit eigenem Plan.
- **R7 – Weitere Medienarten:** Der Hinweis gilt nur für Filme und nur für die NAS-Zielkategorie. Doku, Anime und YouTube sind bewusst ausgeschlossen (FP1-Entscheid) und bei Bedarf einzeln zu planen.
- **R8 – Unescapter `destination`-Wert (Bestand):** `gui/static/app.js` setzt `data.destination` ohne `escapeHTML` in `innerHTML` (ca. Zeile 10488). Vorbestehend, nicht Teil des Features; gleicher XSS-Typ wie der in #158 behobene Namenskonflikt-Fall.
- **R9 – Franchise über TMDb-Collections:** Echte Franchise-Zugehörigkeit (z. B. „Men in Black“ 1–3) wäre über TMDb-Collections möglich. Braucht vorher Prüfung der TMDb-Nutzungsbedingungen und ein Go von Alex.
- **R10 – Ungenutztes Attribut:** Das Attribut `data-overlap` an den Trefferzeilen wird vom Frontend nicht gelesen; entfernen oder nutzen.
- **R11 – Testdaten aus dem echten Bestand:** Der Handtest fand drei Fehler, die die Fixture-Tests nicht gefunden hatten (Funktionswort „in“, Private-Use-Zeichen vom NAS, Unterordner-Dubletten). Für künftige Namens- und Pfad-Features Handtest-Daten aus dem echten Bestand einplanen.
- **R12 – Hintergrund-Index der NAS-Filmkategorie (Idee von Alex, 2026-11-05):** Statt bei jeder Vorschau zu scannen, einmal einen Index (Ordnername, relativer Pfad, TMDb-ID aus der NFO) aufbauen und danach nur noch auf Änderungen nachführen (z. B. über Verzeichnis-Änderungszeiten, Neuaufbau nach eigener Verarbeitung). Löst R1 grundsätzlich und ist Grundlage für R2/R9. Vorher messen, wie lange der heutige Scan auf dem NAS tatsächlich dauert; Index nur, wenn das spürbar ist. Risiken: veralteter Index bei Änderungen außerhalb der App, Speicherort und Invalidierung.
- **R13 – Mehrere Zielordner und Serien/Doku in den Ähnlichkeitsscan (Entscheidung von Alex, 2026-11-05: vorerst so lassen):** Der Hinweis durchsucht heute nur den gewählten Zielordner der Vorschau (Standard `/Filme`, `queue_api.py` ~137–159) und nur für Filme; Serien haben keinen Ähnlichkeitsscan. Ausbau: weitere Kategorien (Doku, andere Film-Ordner, ggf. Serien) mitprüfen und den Treffer mit seinem Ordner kennzeichnen. Hängt an R1/R12, weil mehrere Ordner den Scan verlängern. Vorher klären, ob Filme tatsächlich über mehrere Ordner verteilt liegen.

### Aufwand (grob)
Klein je Punkt; R1 und R3 zuerst, R6 und R9 nur mit eigenem Plan und Alex-Go.

---

## 92. Geführter Film-Assistent (Oberpunkt): Filme Schritt für Schritt durch Metadaten, Vergleich und Bildauswahl führen

- [x] **Status:** erledigt (2026-11-12, alle Etappen E1–E6 inkl. E6b umgesetzt und im Handtest/NAS abgenommen, PR #174; vertagte Einzelnotizen siehe unten, Ausweitung auf Doku und Serien siehe #93)

**Einordnung / Priorität:** Mittel bis hoch, größtes geplantes Alltags-Feature. Idee und Entscheidung von Alex (2026-11-05): Der Nutzer soll durch die Verarbeitung (auch mehrerer Filme einer Reihe) geführt werden, statt in langen Scroll-Ansichten zu arbeiten; Metadaten eintragen und das Ergebnis sehen, Bilder auswählen, ähnlich wie bei Emby. Soll sich im Alltag nützlich anfühlen und gut aussehen. Wird zusammen mit dem Kreativteam direkt am Code geplant (eigene Planungskette, Alex-Go je Kette).

**Problem:**
Der heutige Ablauf (Vorschau, NFO-Agent, Inbox) ist eine lange Scroll-Ansicht. Metadaten-Quelle, Feldvergleich, Artwork und Ergebnisvorschau sind auf getrennte Stellen verteilt oder fehlen. Mehrere Filme einer Reihe müssen einzeln und jeweils von vorn durchlaufen werden.

**Ziel:**
Ein Assistent führt pro Film durch klar getrennte Schritte und zeigt am Ende das Ergebnis, bevor verarbeitet wird:
1. Quelle wählen (inkl. Ähnliche-Titel-Hinweis aus #91 im selben Schritt)
2. Metadaten vergleichen und wählen (Felder je Dienst als Badges)
3. Artwork wählen (Poster, Fanart; Auswahl und Abwahl)
4. Ergebnis ansehen und bestätigen
Bei mehreren Filmen läuft dieselbe Abfolge als Schleife „nächster Film“ mit Fortschrittsanzeige.

**Bestehende Bausteine (Querverweise):**
- #50 gemeinsame Editor-Komponente (Inbox und NFO-Agent) — Grundlage, sonst entsteht der Dialog ein drittes Mal
- #51 Artwork-Auswahl (FSK/Genre sind umgesetzt, Artwork offen)
- #52 mehrstufiger NFO-Wizard (Schrittmuster)
- #55 Multi-Provider-Vergleich mit Feld-Badges
- #69 Filmreihe am Stück (Schleife über mehrere Filme)
- #35 Umbenennungsdialog mit Metadaten-Lookup (verwandter Dialog)
- #91 Ähnliche-Titel-Hinweis (läuft pro Film im selben Dialog)

**Vorschlag für die Etappen (Reihenfolge in der Planung zu bestätigen):**
1. #50 Editor-Komponente extrahieren
2. #51 Artwork-Auswahl und #55 Vergleichs-UI
3. #69 Schleife über mehrere Filme als Hülle um den fertigen Dialog
Jede Etappe soll einzeln im Alltag nutzbar sein, auch für einen einzelnen Film.

**Offene Fragen für die Planung:**
- Bildquellen und Nutzungsbedingungen (TMDb, Fanart.tv) vor dem Einbau klären; ggf. Alex-Go.
- **Mehrere Artwork-Quellen unabhängig vom gewählten Metadaten-Dienst (Idee von Alex im E1-Handtest, 2026-11-09):** In Schritt 3 („Artwork“) sollen Poster/Fanarts/Logos auch dann geladen und auswählbar sein, wenn in Schritt 1 ein anderer Metadatendienst (z. B. OFDb) oder „Metadaten manuell eintragen“ gewählt wurde (z. B. durch automatische Hintergrund-Suche per `Titel + Jahr` bei TMDb sowie weiteren Artwork-Quellen wie Fanart.tv/TVDB, vorbehaltlich D2-Gate in E5).
- Gestaltung: kein langes Scrollen, klare Schritte, Fortschrittskopf; Orientierung an Emby, aber im bestehenden Design des Tools.
- Einzelner Film und Reihe: gleicher Dialog oder Sammelmodus?
- Zusammenspiel mit dem NFO-Agent (Health-Einstieg) und dem Inbox-Ablauf.
- **[x] erledigt — E3-Notiz Übergabe-Altpfad im Film-Assistenten (Review E2, 2026-11-10; entfernt in E3):** `triggerHandover()`, `getHandoverPayload()` und `onHandoverCallback` in `gui/static/js/film_wizard.js` sowie `wizardMovieOverrides` und `#btn-open-film-wizard` wurden beim Altcode-Rückbau in E3 entfernt.
- **Abgewählte Bestands-NFO im Film-Assistenten (vertagt, Alex 2026-11-09):** Seit E2 steht eine im Inbox-Ordner vorhandene `.nfo` in Schritt 4 unter „Junk-Dateien“ (wird in den Papierkorb verschoben, der Assistent schreibt eine neue NFO). Nimmt man den Haken heraus, verschiebt das Backend (`safe_move_recursive`, `prefix_filter=None`) die alte NFO mit altem Namen zusätzlich ins Ziel → zwei NFOs im Filmordner (Verhalten wie vor E2). Offen: Hinweistext ergänzen („Ohne Haken wird die alte NFO zusätzlich mit ins Ziel verschoben.“) oder Verhalten ändern (z. B. abgewählte NFO in der Inbox belassen). Alex: „den satz erstmal rauslassen; lass uns das Thema auf die roadmap mit nehmen und hier vertagen“.
- **Verarbeitungsoptionen doppelt (Entscheidung Alex 2026-11-09, E2 Variante A; bestätigt 2026-11-10 in E3 Option 3A: bewusst getrennt belassen):** Schritt 4 des Wizards hat eigene Options-Bedienelemente (`mw-wizard-`-IDs) im zweigeteilten Gruppen-Layout (Qualität/H.265/Original-löschen vs. Speicherort/Kopie), während der kompakte Optionen-Block in `#context-movie` (`movie-option-*`) dauerhaft ausschließlich vom Doku-Pfad genutzt wird. Bewusst keine künstliche gemeinsame Options-Komponente.
- **Outbox-Deduplizierung bei `.webp`-Artworks neben Alt-`.jpg`/`.png` (Review-Notiz E5, 2026-11-11):** `artwork_validators.py` (`EmbyArtworkValidator`/`JellyfinArtworkValidator`/`PlexArtworkValidator`) führt in `get_movie_poster_names()`/`get_movie_backdrop_names()` bisher nur `.jpg` und `.png` auf (`artwork_validators.py` lag außerhalb des E5-Dateiscopes). Im Normalfall bleibt ein hochgeladenes `poster.webp`/`fanart.webp` im Zielordner erhalten; liegt im selben Inbox-Ordner jedoch gleichzeitig ein nicht als Junk abgewähltes Alt-`folder.jpg`/`backdrop.jpg`, bevorzugt die nachgelagerte Outbox-Deduplizierung in `processor.py` die `.jpg`-Datei gegenüber `.webp`. Bei Gelegenheit `.webp` in `artwork_validators.py` ergänzen.

**Fortschritt Etappen (`docs/sessions/2026-11-06-film-assistent/`):**
- **Etappe E1:** [x] umgesetzt & Handtest Alex bestanden (2026-11-09, Branch `feat/film-wizard-e1`, PR #168, Gate-A2 APPROVED + Live-Fixes für numerische TMDb-IDs, OFDb-Slug-Encoding/`itemprop="description"`-Plot und Wizard-UX).
- **Etappe E2:** [x] umgesetzt & Handtest Alex bestanden (2026-11-10, Branch `feat/film-wizard-e2`, PR #170, Gate-A2 APPROVED + Live-Fixes für Zielordner-Reihenfolge, Zielpfad-Vorschau ohne Doppel-Ordner, Untertitel-Sprachkürzel und einklappbare Schritt-4-Gruppen).
- **Etappe E3:** [x] umgesetzt & Handtest Alex bestanden (2026-11-10, Branch `feat/film-wizard-e3`, NFO-Agent-Filmpfad an `nfo_editor.js` angedockt, Film-Altcode entfernt, symmetrisches 2-Spalten-Editor-Grid, einklappbare Episoden-Karten im Serien-NFO-Agenten und Theme-Variablen-Fix für Doku/Serien-Vorschau).
- **Etappe E4:** [x] umgesetzt & Handtest Alex bestanden (2026-11-11, Branch `feat/film-wizard-e4`, Gate-A2 APPROVED nach 2 Runden + 2 Handtest-Nachbesserungen — Provider-Vergleich mit Feld-Badges in `nfo_editor.js`, 1-Klick-Gegentreffer-Paarung & Vergleichs-Checkboxen in Schritt 1, automatische Lücken-Auffüllung & kumulative Genres inkl. `Kombinieren · Beide Quellen`-Badge sowie verstärktem `.selected`-Kontrast mit `✓`-Präfix in Schritt 2, Teil-Erfolg-Resilienz sowie HTML-/Binär-Retry #54 Teil 2).
- **Etappe E5:** [x] umgesetzt & Handtest Alex bestanden (2026-11-11, Branch `feat/film-wizard-e5`, PR #173 — Artwork-Auswahl in Schritt 3 mit 3 Rollen-Tabs `Poster (2:3)` / `Hintergrundbild (16:9)` / `Logo`, geordnete Mehrfachauswahl bis 10 Hintergrundbilder als `fanart-1.*`/`backdrop-1.*` bei 1-Klick-Einzelauswahl für Poster & Logo, `fetch_tmdb_image_candidates()` + `/api/artwork/candidates`, provider-unabhängige TMDb-Bildsuche für OFDb/Manuell, lokaler Datei-Upload bis 15 MB mit Magic-Byte-Prüfung, explizite Abwahl `"none"`, Retry + Content-Length-Integritätsprüfung via `_download_with_retry`, SSRF-Guard, überlappungsfreies Logo-Grid und sichtbare TMDb-Attribution).
- **Etappe E6:** [x] umgesetzt & Handtest Alex bestanden (2026-11-12, Branch `feat/film-wizard-e6`, PR #174, Gate-A2 `e6-task-run1` & `e6b-task-run1` APPROVED — Film-Mehrfachauswahl `.smart-inbox-movie-cb` + „Als Filmreihe verarbeiten“ in `gui/static/app.js`, Vorab-Queue `#mw-wizard-series-context` mit „Film X von N“, Optionen-Mitnahme, „Einreihen & nächster Film“, „Film überspringen“, Stale-Search-Guard `searchRequestSeq`, beidseitiges `Film ↔ Serie`-Überschreiben inkl. `scanProject`-NFO-Guard, sprungfreie Inline-Bulk-Leiste sowie ungekürzte Junk-/Vorschau-Dateinamen mit Dateityp-Badge).

### Aufwand (grob)
Groß; nur in Etappen. Planung zuerst (Kreativteam, direkt am Code), danach je Etappe eine Gate-A2-Kette.

---

## 93. Geführten Assistenten auf Doku und Serien ausweiten

- [ ] **Status:** teilweise erledigt (2026-12-08 Stufe 1 Doku-Assistent erledigt; 2026-12-22 **Stufe 2 Serien-Assistent (Serien & Doku-Serien) — Kette 1 erledigt**, `docs/sessions/2026-12-21-serien-assistent-93/`: E1 SSRF-/Traversal-Härtung, 7-Provider-Parität, Bestandsvertrag, Multi-Backdrop & `/api/artwork/episode-thumbs`; E2 5-Schritte-Serien-Assistent `#modal-series-wizard` / `series_wizard.js` mit `Serie | Doku-Serie`-Umschalter & Staffel-2+-Schnellweg; E3 4-Reiter-Artwork inkl. lazy `Folgen-Bilder (16:9)`-Staffel-Raster mit 1-Klick-`↻ Andere Szene`, `"keep"`-Schutz, Prefetch, 5-Theme-WCAG-AA & `?v=158`; **Kette 2** [Rückbau `#context-series`, `#context-movie`, `#preview-modal-overlay` + `#46` nach Live-Handtest] noch offen; Bestands-Folgenbilder siehe `#123`)

**Einordnung / Priorität:** Mittel. Während Filme seit #92 direkt im geführten 4-Schritte-Assistenten (`#modal-film-wizard`) verarbeitet werden, laufen **Doku** (`#context-movie` + `#preview-modal`) und **Serien** (`#context-series` + `#preview-modal`) weiterhin über die lange Scroll-Ansicht mit anschließendem Vorschau-Modal. Im E3-Handtest wurden die dringendsten Theme-/Kontrast-Altlasten an `.mode-card` und `#preview-modal` bereits über CSS-Variablen behoben; mittelfristig sollen auch Doku und Serie in das geführte Assistenten-Muster überführt werden, damit `#context-movie`, `#context-series` und `#preview-modal` vollständig entfallen können.

**Vorgeschlagene Aufteilung (nach Abschluss von #92 E6):**
1. **Stufe 1 — Doku-Assistent (Einzeldokus in den bestehenden Wizard integrieren):**
   - Einzeldokus nutzen im Backend und bei der Metadatensuche nahezu denselben Ablauf wie Filme (`media_type: "movie"`, abweichender Standard-Zielordner `/Dokus` bzw. Doku-Kategorie).
   - Klick auf „Doku verarbeiten“ (`#mode-movie` bei `isDoku`) öffnet direkt `#modal-film-wizard` im Doku-Modus (Titel „Doku-Assistent“, Doku-Zielordner vorausgewählt); danach kann `#context-movie` komplett abgebaut werden.
2. **Stufe 2 — Serien-Assistent (inkl. Staffel-/Episoden-Zuordnung):**
   - Eigener geführter Ablauf für Serien (Lokales Profil oder TMDB/TVDB-Suche → Serien-Metadaten & Staffel/Episoden-Mapping → Artwork → Vorschau & Verarbeitung mit Namenskonflikt-/Staffel-Warnungen).
   - Ablösung von `#context-series` und `#preview-modal-overlay`.

### Aufwand (grob)
Stufe 1 (Doku): klein bis mittel (~1 Gate-A2-Etappe). Stufe 2 (Serie): mittel bis groß (eigene Planung wegen Episoden-Mapping und Profil-Logik).

---

## 94. Dateinamen-Unterzeile & fehlertolerante Live-Suche im Film-Assistenten (und in der Smart Inbox)

- [x] **Status:** erledigt (2026-11-24 — sortierte Nicht-Sample-`video_filenames` in `get_inbox_suggestions()` und `/api/scan-project`, rennfreier Kontext-Abgleich in `gui/static/app.js` inkl. `scanProjectSeq`-Guard, Dateinamen-Unterzeile `#mw-wizard-project-subtitle` im Film-Assistenten für Einzel- und Filmreihen-Modus sowie `.smart-inbox-filename-sub` in der Smart Inbox bei abweichendem Ordnernamen; `380 ms`-Typeahead mit `AbortController` und IME-Schutz in `gui/static/js/film_wizard.js`, parallele TMDb/OFDb-Suche in `gui/api/search_api.py` sowie begrenzter 2-Call-Umgangssprachen-/Teilwort-/Jahres-Fallback in `search_tmdb_movie` (`gui/mw_metadata.py`) inkl. `tests/test_roadmap_94_live_search.py` & `tests/frontend/roadmap_94_live_search.test.js`; Gate-A2 `2026-11-24-roadmap-94-live-search` APPROVED nach 2 Runden)

**Einordnung / Priorität:** Mittel bis hoch — direkte Alltags-Erleichterung bei kryptisch abgekürzten Ordnernamen und umgangssprachlichen oder schwer zu erratenden Filmtiteln.

### Ausgangslage & konkretes Praxisbeispiel (`EMwimA2000`)
1. **Unsichtbarer Original-Dateiname bei Ordner-Projekten:**
   - Heißt ein Inbox-Ordner abgekürzt (z. B. `EMwimA2000`), zeigt die Smart Inbox aktuell nur den Ordnernamen (`EMwimA2000 · 1 Datei(en)`), obwohl `get_inbox_suggestions` (`gui/api/project_api.py`, `single_video_relpath`) den relativen Pfad der enthaltenen Videodatei bereits ermittelt.
   - Öffnet man den **Film-Assistenten** (`#modal-film-wizard`) für einen einzelnen Film, ist `#mw-wizard-series-context` ausgeblendet: Unter der Überschrift „Film-Assistent“ sieht man weder den Ordnernamen noch, wie die eigentliche Videodatei im Ordner benannt ist — wichtige Hinweise aus dem Dateinamen gehen beim Tippen im Suchfeld verloren.
2. **Kein Live-Feedback beim Tippen & strikte Wort-UND-Verknüpfung bei TMDb:**
   - Die Suche in Schritt 1 startet erst per Klick auf „Suchen“ oder `Enter`.
   - TMDbs `/3/search/movie`-Endpunkt (`search_tmdb_movie` in `gui/mw_metadata.py`) verlangt, dass **jedes** eingegebene Wort im Titel vorkommt. Da der deutsche Titel bei TMDb umgangssprachlich **„Ey Mann, wo is’ mein Auto?“** (`is’` statt `ist`) geschrieben ist, liefert die naheliegende Eingabe *„Wo ist mein Auto“* `0` Treffer, während ein kürzerer Teilbegriff wie *„mein Auto“* sofort trifft.

### Ziel & Bausteine
1. **Dateinamen-Unterzeile im Film-Assistenten (und optional in der Smart Inbox):**
   - Im Kopf von `#modal-film-wizard` (direkt unter dem Titel bzw. im Projektkontext, **auch bei Einzelfilmen**) klein und gedimmt den Projektordner **und** den tatsächlichen Dateinamen der enthaltenen Videodatei(en) anzeigen (z. B. `Ordner: EMwimA2000 · Datei: Ey.Mann.wo.is.mein.Auto.2000.mkv`).
   - Konsistent dazu in der Smart Inbox unter dem Projekttitel klein den Videodateinamen einblenden, sobald `is_dir === true` gilt und der Basisname der Videodatei vom Ordnernamen abweicht.
2. **Debounced Live-Suche (Typeahead) in Schritt 1 des Film-Assistenten:**
   - Ab `>= 2–3` Zeichen im Suchfeld automatisch mit **~350–400 ms Debounce** suchen; veraltete Requests über `AbortController` + `searchRequestSeq` abbrechen.
   - *Technischer Hinweis für die Planung:* TMDb erlaubt ~40–50 Requests/s problemlos; da `/api/search` im Film-Assistenten parallel auch OFDb (HTML-Scraping) abfragt, schützt das Debounce-Fenster (ggf. mit schnellem TMDb-First-Render oder leicht höherem Debounce für OFDb) zuverlässig vor unnötiger Scraping-Last.
3. **Fehlertoleranter Teilwort-/Umgangssprachen-Fallback in `search_tmdb_movie`:**
   - Liefert die exakte Wortkette bei TMDb `0` Treffer, automatisch einen zweiten Versuch mit bereinigten Kurz-/Funktionswörtern (z. B. `ist`/`is`, Satzzeichen, Artikel) bzw. den längsten Inhaltswörtern (z. B. `mein Auto`) sowie optional erkannter Jahreszahl (`2000` aus `EMwimA2000` als `year`-Hinweis) ausführen und Treffer dedupliziert zusammenführen.

### Aufwand (grob)
Klein bis mittel (1 kompakte Gate-A2-Etappe über `gui/mw_metadata.py`, `gui/api/project_api.py` / Scan-Kontext, `gui/static/js/film_wizard.js` und `gui/static/app.js`).

---

## 95. Jobs in der Warteschlange pausieren und abbrechen

- [x] **Status:** erledigt (2026-11-25 — kooperatives Phasen-/Dateigrenzen-Pausieren & Queue-Überholen (`paused_from`), Prozessgruppen-Abbruch (`SIGTERM` → `SIGKILL`) ohne Retries/Fallbacks/`delete_original`, inhaltssichere Teil-Artefakt- & Leerordner-Bereinigung in `transfers.py`/`processor.py`, Step-Retry für `cancelled`-Jobs inkl. herkunftsgesichertem Film-Outbox-Manifest, `commit_job_retry_state` für mehrteilige TV-Jobs & Wizard-NFO-Fingerprints sowie `#96`-NFO-Schutz, `clear_finished_jobs`-Schutz für aktive/wartende Jobs, REST-Endpunkte `/api/queue/{cancel,pause,resume}` sowie Queue-Panel-Steuerung in `gui/static/app.js` mit `app.js?v=127` / `style.css?v=71` inkl. `tests/test_roadmap_95_queue_control.py` & `tests/frontend/roadmap_95_queue_control.test.js`; interner Plan-Review APPROVE R3, Gate-A2 `r3` + Post-Gate-Delta `r5` APPROVED)

**Einordnung / Priorität:** Mittel bis hoch — heute lassen sich laufende oder wartende Jobs über die Oberfläche weder abbrechen noch pausieren (`/api/queue/clear` räumt nur beendete Jobs ab, `/api/queue/retry` startet fehlgeschlagene/beendete Jobs neu).

### Ausgangslage
- Wartende Jobs liegen in `job_queue` (`gui/core/helpers.py` / `gui/workers/processor.py`) und `active_jobs` (`gui/core/jobs.py`).
- Laufende Jobs spawnen externe Subprozesse (`ffmpeg`, `rsync`, `rclone`, `yt-dlp`) teils im Haupt-Worker-Thread, teils im parallelen Transfer-Thread (`job-<task_id>-transfer`).

### Ziel & Architektur-Hinweise für die Planung
1. **Job abbrechen (`cancel`):**
   - **Wartende Jobs (`queued`):** Sofort auf `cancelled` setzen und beim Dequeue in `job_queue_worker()` überspringen; Projekt-Sperre in `activeProjectsProcessing` freigeben.
   - **Laufende Jobs (`running`):** Pro `task_id` ein kooperatives `threading.Event` (`cancel_event`) plus Registrierung aktiver Kind-Prozessgruppen (`os.setsid` / `os.killpg(..., SIGTERM)`), damit laufende `rclone`-, `ffmpeg`-, `rsync`- oder `yt-dlp`-Prozesse sofort sauber beendet werden. Teil-Artefakte im Ziel (z. B. halbfertige Zieldatei oder `.part`) sauber kennzeichnen oder aufräumen, Quelle niemals löschen (`delete_original` strikt unterdrücken!).
2. **Job pausieren & fortsetzen (`pause` / `resume`):**
   - **Zwischen wartenden Jobs, Serienfolgen und Pipeline-Phasen (`Metadaten → Konvertierung → NAS → Cloud`):** Verlustfrei über ein `pause_event` je Job möglich (Worker wartet am nächsten Phasen-/Datei-Übergang).
   - **Mitten in einem einzelnen Subprozess (wichtige Grenze für die Planung):** Lokales `ffmpeg` ließe sich technisch per `SIGSTOP`/`SIGCONT` einfrieren, ein laufender HTTP-Einzeldatei-Upload nach pCloud via `rclone` verwirft jedoch die Verbindung nach ~5 Minuten Leerlauf serverseitig (kein Chunk-Resume bei pCloud). In der Planung klären, ob „Pausieren“ während eines laufenden Cloud-Uploads „nach aktueller Datei pausieren“ bedeutet oder ob ein Hinweis vor Verbindungsverlust warnt.
3. **UI in `#queue-panel` (`gui/static/app.js`):**
   - Buttons „Pausieren“ / „Fortsetzen“ und „Abbrechen“ (mit Bestätigung bei laufendem Transfer/Konvertierung) direkt an aktiven und wartenden Einträgen in `renderQueue`, inkl. Status-Badge `Abgebrochen` / `Pausiert`.

### Aufwand (grob)
Mittel (vorab Kreativteam-/ADR-Planung für Prozessgruppen-Registry, Teil-Artefakt-Verhalten und Pause-Semantik bei Cloud-Streams empfohlen).

---

## 96. Safe-Move überspringt frisch erzeugte Film-NFO bei namensgleicher Alt-NFO in `explicit_junk`

- [x] **Status:** erledigt (2026-11-24 — `safe_move_recursive(..., protected_paths=...)` in `gui/workers/processor.py` schützt frisch vom Worker erzeugte Film- und Episoden-NFOs vor `explicit_junk`; zusätzlich strukturierte Fehlerrückgabe `{"nfo": False, "error": ...}` + sichtbares `log_message` in `generate_ofdb_nfo` (`gui/mw_metadata.py`), verbindliche `res`-Fehlerprüfung im Wizard-Pfad und in `tool_nfo_agent` (`movie` & `tvshow`) sowie Eintritt in den Wizard-Zweig auch bei leerem `movie_overrides={}` inkl. `tests/test_nfo_reliability_96.py`; Gate-A2 `2026-11-24-nfo-reliability-96-r2` APPROVED in Runde 1)

**Einordnung / Priorität:** Mittel — betrifft Filme im Inbox-Workflow, bei denen im Quellordner bereits eine gleichnamige `.nfo` (z. B. `Die Odyssee (2026).nfo`) lag und in Schritt 4 unter „Junk-Dateien“ angehakt blieb.

### Symptom & Ursache (aus `job-97eaa6bc...log` vom 2026-11-22)
1. `apply_preview_decisions` verschiebt die alte `TOM-.../Die Odyssee (2026).nfo` in die Quarantäne und zieht `Die Odyssee (2026).mkv` eine Ebene hoch.
2. Kurz darauf erzeugt `generate_movie_nfo` im Projektordner die neue TMDb-Metadatendatei unter exakt demselben Dateinamen `Die Odyssee (2026).nfo`.
3. Beim anschließenden Verschieben der Begleitdateien in den Output-Ordner prüft `safe_move_recursive` (`gui/workers/processor.py`) gegen die ursprüngliche Junk-/Ausschlussliste und meldet:
   `[Safe Move] Überspringe Junk-Datei: .../Die Odyssee (2026).nfo`
   → Im Output-, NAS- und pCloud-Zielordner landen zwar `.mkv`, `poster.jpg`, `fanart.jpg` und `logo.png`, **aber keine `.nfo`-Datei**.

### Fix-Richtung
- Die vom Assistenten/Worker selbst frisch generierte `generated_nfo_path` (`<clean_movie_name>.nfo`) explizit von der `explicit_junk`-Filterung ausnehmen bzw. direkt gezielt wie die Hauptvideodatei in den Output-Ordner verschieben.

### Aufwand (grob)
Klein (1 Produktionsdatei `gui/workers/processor.py` + Regressionstest).

---

## 97. Speicherziel-Syncing: Freie Wurzel-Auswahl im Docker-Ordnerpicker & Rückbau verwaister Sync-/Tool-UI-Altlasten

- [x] **Status:** erledigt (2026-11-24 — Wurzel-Umschalter `#folder-picker-roots` im `#modal-folder-picker` inkl. Unterstützung verschachtelter Docker-Standard-Wurzeln, Generations-Guard gegen veraltete Antworten und segmentgenauem `isPathWithinRoot`-Check, dynamische Speicherziel-Shortcuts `#tool-modal-target-shortcuts` sowie Hauptordner-/Punktpfad-/Doppelslash-Sperre in `#btn-tool-modal-execute` im `#modal-tool-runner`, Capability- & NAS-Startpfad-Angleichung für `#btn-lib-tools-browse`, `currentProject`-Hygiene in `openLibraryView`/`#nav-tools-dashboard`, Rückbau von `#sync-modal-overlay` und totem `tool_nfo_agent`-Zweig, Cache-Busting `app.js?v=126` / `style.css?v=70`, `send_to_trash`-Isolierung in `TestInboxGroupFiles` sowie `tests/frontend/roadmap_97_folder_picker_sync.test.js`; interner Plan-Review APPROVE R3, Gate-A2 `2026-11-24-roadmap-97-folder-picker-sync` APPROVED nach 2 Runden; Ansatz C separat als #98 erfasst)

**Einordnung / Priorität:** Niedrig bis mittel — Bedienkomfort beim nachträglichen Synchronisieren bereits verarbeiteter Ordner unter Docker sowie Bereinigung von totem UI-/Test-Altcode.

### Befunde & Bausteine
1. **Docker-Ordnerpicker beim „Speicherziel-Syncing“ auf `inbox_dir` eingesperrt (`gui/static/app.js` um Zeilen 7888–7914 & 16598–16600):**
   - Öffnet man auf der Startseite „Speicherziel-Syncing“ (`#tool-btn-manual-sync`), belegt `openToolRunnerModal` das Pfadfeld standardmäßig mit `currentSettings.inbox_dir` (z. B. `/media/inbox`).
   - Ein Klick auf „Durchsuchen“ (`#btn-browse-tool-modal-path`) setzt im Docker-Modus `dockerRoot` auf den längsten passenden `allowedRoots`-Eintrag des aktuellen Feldwerts — also `/media/inbox`. Dadurch kann man im Web-Folder-Picker nicht nach oben zu einem fertigen Film-/Serienordner unter `/media/nas/...` oder `/media/outbox/...` wechseln, ohne vorher manuell den Textpfad zu ändern oder den Outbox-Shortcut zu kennen.
   - **Ziel:** Im Tool-Modal (insb. für `tool_manual_sync` und `tool_pcloud_sync`) Direkt-Shortcuts für **NAS / Outbox / Inbox** anbieten bzw. im Web-Folder-Picker einen Wurzel-Umschalter zwischen allen erlaubten Wurzeln (`inbox_dir`, `outbox_dir`, `storage_targets[].root_path`) ermöglichen.
2. **Tote UI-Altlasten im Tool-Runner & Sync-Modal (`gui/static/app.js`, `gui/static/index.html`):**
   - In `gui/static/app.js` (um Zeile 7993–8006) liegt in `#btn-tool-modal-execute` noch ein nicht mehr verdrahteter Alt-Zweig `else if (toolType === "tool_nfo_agent")`, der `{ media_type: "tool_nfo_agent", project_name: path }` ohne `nfo_type`/`provider`/IDs abschickt (alle echten Einstiege nutzen längst `openNfoAgentModal`).
   - In `gui/static/index.html` (um Zeile 2731–2766) liegt ein verwaistes zweites `#sync-modal-overlay` (`#btn-sync-execute`), das in `app.js` nirgends gebunden ist (das echte Sync-Tool nutzt `#modal-tool-runner`).
3. **Test-Hygiene-Notiz aus Gate A2 (`tests/test_inbox_group_files.py` Zeile 621–650):**
   - `test_d3_regression_tv_single_file_job_without_files_cleans_empty_dirs` ruft `processor.process_worker` ohne Mock auf `gui.core.trash.send_to_trash` auf: Auf macOS wirft jeder lokale `pytest`-Lauf `LeftoverEmptyDir` über `send2trash` in den echten System-Papierkorb; in Docker-Containern ohne separaten Mountpoint auf `/tmp` (`mount_point == "/"`) scheitert der Test an der Schutzregel in `gui/core/trash.py:118`. Fix: `gui.core.trash.send_to_trash` im Test auf ein temporäres Trash-Verzeichnis innerhalb von `self.temp_dir` mocken (analog zu `tests/test_nfo_reliability_96.py`).

### Aufwand (grob)
Klein bis mittel (Frontend `gui/static/app.js` + `gui/static/index.html` mit Cache-Busting + 1 Test-Fix in `tests/test_inbox_group_files.py`).

---

## 98. Web-Folder-Picker: Virtuelle Wurzel-Übersicht in `/api/list-subfolders` (Ansatz C aus #97)

- [ ] **Status:** Offen / zurückgestellt (Entscheidung Alex am 2026-11-24: „ansatz a und den C teil auf die Roadmap“; durch #97 Ansatz A im Alltag bereits über die Wurzel-Umschaltleiste `#folder-picker-roots` abgedeckt)

**Einordnung / Priorität:** Niedrig (optionale künftige Komfort-Alternative zu #97).

### Idee & Abgrenzung
- Statt (bzw. ergänzend zu) den direkten Wurzel-Buttons in `#folder-picker-roots` (#97 Ansatz A) könnte `/api/list-subfolders` bei Aufruf einer virtuellen Wurzel-Ebene alle aus `get_allowed_roots()` erlaubten Wurzeln als einheitliche Einstiegsübersicht zurückgeben, in die man auf oberster Wurzelebene per „Nach oben“ gelangt.
- **Vor einer Umsetzung zu beachten (aus dem Plan-Review zu #97):**
  1. Erlaubte Mounts besitzen nicht zwingend einen gemeinsamen Elternordner (z. B. `/mnt/nas`, `/data/inbox`, `/downloads`), weshalb ein strukturiertes Antwortprotokoll (`{ name, path }`) statt reiner Unterordnernamen nötig wäre.
  2. Auf der virtuellen Übersichtsebene muss `#folder-picker-select-btn` deaktiviert sein, damit keine virtuelle Kennung als Zielpfad übernommen wird.
  3. Einzel-Wurzel-Aufrufer wie `sync_categories` dürfen ihren `target.root_path` weiterhin nicht nach oben verlassen.

### Aufwand (grob)
Klein bis mittel (Backend `/api/list-subfolders` + Frontend `#modal-folder-picker` + Tests).

---

## 99. Smart Inbox Rundum-Verbesserung & Straffziehen (E1–E3) sowie globale Theme-Randbefunde

- [x] **Status:** erledigt (2026-11-30, Branch `feat/inbox-rundum`, `docs/sessions/2026-11-29-inbox-rundum/` — **E1** `950455a`: 2-Phasen-Analyse `?phase=structure|full` + `?force=1`, persistenter `(relpath, mtime_ns, size)`-Codec-Cache `inbox_codec_cache.json` mit Single-Flight-Lock, `_inbox_generation`-Invalidierung, HTTP-500-Fehlervertrag, Skeleton-Ladezustand, ehrliche `updated_at`-Frischeanzeige und paralleler Startseiten-Abruf; **E2** `7098c11`: `#81` Episoden-Thumbs + atomar abgesicherte Quellordner-Quarantäne, `#68` Schutz fremder leerer Ordner im `inbox_root`, `#90 R1/R5`; **E3 & Handtest-Nachzug E3b**: kompletter Wegfall des doppelten Sidebar-`INBOX`-Blocks (`1a`) und `initSidebarDragAndDrop` zugunsten von `Startseite -> Deine Projekte` (Ordner-/Drag-&-Drop-Ausbau in `#71`), kompakte Pfadzeilen, ruhige Sekundär-Buttons `Inbox & Outbox aufräumen…` / Icon-Quarantäne, klickbare `#95`-Status-Badges + `#72.9`-Gruppensperre inkl. 2-s-Checkbox-Sperren-Glättung, `#90 R3` Sample-Hinweis, `#70` Filter-/Suchleiste, `#82` Auto-Unignore, `#87` sortierter Banner-Start, `app.js?v=130` / `style.css?v=130`; Gate-A2 E1/E2/E3 APPROVED, Browser-Proben über alle 5 Themes grün, Rückkanal `ABNAHME: JA` / `VERDICT: APPROVE`, Handtest Alex bestanden)
- [x] **erledigt — 2-s-Optik-Refresh auf der wechselseitigen Film-/Serien-Checkbox-Sperre (`app.js` `updateProjectProcessingStatus`):** Im Handtest-Nachzug `E3b` behoben (`syncExclusiveCheckboxLocks()` am Ende von `updateProjectProcessingStatus()` + `isInboxProjectProcessing`-Prüfung).
- [~] **verworfen / gegenstandslos — Sidebar-Eintrag `Unsortierte Einzeldateien` (`project_name: ""`):** Durch Handtest-Entscheidung `1a` aus der Sidebar entfernt; leichte Ordner- und Drag-&-Drop-Funktionen wandern nach `#71`.
- [x] **erledigt — Globale Theme-Randbeobachtungen außerhalb des Inbox-Scopes (mitbehoben in #101, 2026-12-01):**
  1. **`apple-black` `.btn-primary`-Verlauf:** Auf solides `var(--accent)` mit weißer Schrift umgestellt (`#101` E1).
  2. **`superfood-light` Topbar-Chip `Import-Quellen: LEER`:** `.app-header` auf Token-Basis (`var(--bg-surface)` + `color-mix(in oklab, …)`) umgestellt und `.status-badge`-Kontraste über alle 5 Themes auf ≥ 4,5:1 angehoben (`#101` E1/E2).

---

## 100. Rückbau YouTube, Abos & integrierter Video-/Mediathek-Downloader (inkl. `yt-dlp` & `deno`)

- [x] **Status:** erledigt (2026-11-30, Branch `feat/remove-youtube-downloader`, `docs/sessions/2026-11-30-remove-youtube-downloader/` — **E1** `7f2bfaf`: vollständiges Entfernen von `gui/api/youtube_api.py`, `gui/workers/youtube_worker.py`, allen Stern-Imports, den Download-/Merge-/Abo-Zweigen in `processor.py`/`queue_api.py`/`transfers.py`/`jobs.py`/`persistence.py`, `yt-dlp` aus `requirements.txt`/`.github/workflows/tests.yml` sowie `deno` aus `Dockerfile` und `check_dependency_status()`; Umzug von `fetch_online_jokes_async`/`get_random_joke` nach `gui/core/helpers.py`; Domain-Whitelist für öffentlich-rechtliche Mediathek-URLs in `/api/search` bei vollem Erhalt von `provider == "mediathek"` für lokale Dateien sowie lokaler `"manual"`-Altbestandsschutz ohne TMDb-Fallthrough für bestehende `<mw_provider>ytdlp</mw_provider>`-/`youtube`-NFOs; **E2** `fe864fe`: Entfernen von `#nav-youtube-downloader`, `#view-youtube`, `#yt-losslesscut-modal`, `#yt-mapping-modal`, `#yt-merge-modal`, `#view-youtube-abos`, `#card-hero-abos` und `.homepage-hero`, neutrale Umbenennung von `local_download_folders` unter Erhalt von `#97`, NFO-Agent-`"manual"`-Fallback für Alt-Provider, Cache-Busting `?v=131`, Doku-/Wiki-Bereinigung sowie `tests/test_remove_youtube_e1.py` & `tests/frontend/remove_youtube_e2.test.js`; Interner Plan-Review `APPROVE` R2, Gate-A2 `E1` R1 + `E2` R2 jeweils `APPROVED`)

---

## 101. Startseite überarbeiten & ent-KI-fizieren (Lesbarkeit, Informationshierarchie & Referenz-Recherche)

- [x] **Status:** erledigt (2026-12-01, `docs/sessions/2026-11-30-startseite-101/` — **E1**: Entfernung toter Blöcke/6-s-`/api/stats`-Schreiber, vollständige `textContent`/DOM-API-Härtung in `loadDashboard()` gegen XSS, Behebung von Outbox-/Lade-Fehlalarmen, repariertes `.app-header`/`.status-indicators`-Markup, sichtbare Docker-NAS-Ampel, Theme-/Hover-Hygiene inkl. `#99`-Randbefunden, Queue-Abschluss-Edge-Trigger, erweitertes 3-Datei-Cache-Busting `?v=132` + `homepage_hygiene_e1.test.js`; **E2**: ruhiger Seitenkopf `Dein Medienwerkzeug`, unveränderte Kachel 1 `Deine Projekte`, konsolidierte Kachel 2 `#card-media-library` `Medienbibliothek` in Variante K2 mit drei 1px-Haarlinien-Abschnitten — gecachter Bestand & 5-Zustands-Badge via rein lesendem `GET /api/nas/health-status` + graue Frische-Angabe ohne Alterungsfärbung, flacher NAS-Speicherbalken mit Schwellenfarben `< 75 %` / `≥ 75 %` / `≥ 90 %` + konditionales `#hero-nas-connection-info`, standardmäßig geschlossenes `<details id="conversion-details">` mit einzeiliger Summary, 15-Balken-Chart und barrierefreier Protokolltabelle mit sticky `thead` — synchrones Cache-Busting `?v=133`, `homepage_library_e2.test.js` & 5-Theme-Browser-Probe in Chromium 150)

**5-Theme-Browser-Probe (Chromium 150 headless, 1440×960, 0 Konsolenfehler):**
- Kacheloberflächen (`#card-smart-inbox` & `#card-media-library`): identisches `--bg-card` auf `--bg-base`, 28 px Kachelabstand, `hover transform: none`, `::before` Spotlight `none` in allen 5 Themes.
- Badge-Kontraste (`online` / `warning` / `offline` / `neutral`, Ziel ≥ 4,5:1): `deep-space` 5,54 / 6,31 / 5,49 / 5,70; `nordic-slate` 5,10 / 5,91 / 5,18 / 5,26; `amber-warmth` 5,61 / 6,25 / 5,41 / 6,31; `apple-black` 5,88 / 6,71 / 5,80 / 6,04; `superfood-light` 4,90 / 6,37 / 5,53 / 7,09.
- Tastaturfokus & Details: Tab-Fokus auf `<summary id="conversion-summary-toggle">` aktiviert `:focus-visible` mit `2px solid` Fokusring in allen 5 Themes; `<details>` initial geschlossen, `thead th` `position: sticky; top: 0px`.

**Zurückgestellte Ausbauideen & Rückkanal-Nachrüstkandidaten (`rueckkanal.md` `ABNAHME: JA / VERDICT: APPROVE`, bewusst außerhalb #101):**
- Bibliotheks-Trend / Sparkline über Zeit (erfordert historische Backend-Zeitreihe).
- Optionale farbliche Veraltet-Schwelle für die Scan-Frische (Alex entschied am 2026-12-01 für dauerhaft ruhige graue Frische-Anzeige).
- [ ] **R1 (Sprach-Feinschliff Bestandszeile):** Singular/Plural-Weiche (`1 Film`/`Filme`, `1 Serie`/`Serien`, `1 Episode`/`Episoden`) in `loadHomeLibrarySummary()` + Testmatrix nachziehen.
- [ ] **R2 (`setNasInfoMessage` DOM-Härtung & Testabdeckung):** Statische Lucide-SVG-Icons in `setNasInfoMessage()` (`gui/static/app.js`) von `iconWrap.innerHTML` auf `createElementNS` umstellen bzw. `innerHtmlWrites.length === 0` auch für `updateHomepageData()` testen.
- [ ] **R3 (`apple-black` `.btn-primary:hover`-Kontrast):** Transienten Hover-Zustand (`#0077ed`, `4,32:1`; Ruhezustand `#0071e3` `4,70:1 >= 4,5:1`) bei Bedarf abdunkeln statt aufhellen, um auch im Hover formal ≥ 4,5:1 zu halten.
- [ ] **R4 (Metrik-Worker-Ausfallhinweis):** Optionaler Timeout-Hinweis falls der Hintergrund-Metrik-Thread nie anläuft (statt dauerhaft „Speicherplatz wird berechnet…“).

---

## 102. 1-Klick-FSK-Websuche an allen FSK-Auswahlfeldern (`FSK suchen ↗`)

- [x] **Status:** erledigt (2026-12-01, Branch `feat/fsk-suchlink-102` — zentraler URL-Helfer `buildFskLookupUrl()` + `syncFskLookupAnchor()` in `gui/static/js/nfo_editor.js` erzeugt live eine vorgefüllte Google-Suche `<Titel> <Jahr> FSK` auf einem barrierefreien `<a target="_blank" rel="noopener noreferrer">`-Link außerhalb von `<label>` für Film-Assistent Schritt 2, NFO-Agent Film & Serie sowie Einzel-Filme/-Serien im FSK-Dialog `#modal-fsk-batch-preview`; Mehrfachauswahl verschiedener Titel blendet den Link aus; `app.js?v=134` / `style.css?v=134` + `tests/frontend/fsk_lookup_link.test.js`)

---

## 103. Vollständiger Rückbau von „Witz des Tages“ & „Zitat des Tages“ (Ansatz B)

- [x] **Status:** erledigt (2026-12-01, Branch `feat/remove-jokes-and-quotes-103` — vollständige End-to-End-Entfernung der Endpunkte `/api/joke` und `/api/quote` in `gui/api/search_api.py`, der Helfer `fetch_online_jokes_async`/`get_random_joke` in `gui/core/helpers.py`, des Startup-Abrufs in `gui/main.py` und von `gui/resources/jokes.json`; Entfernung der Popups `showJokeModal`/`showQuoteModal`/`triggerLaunchJoke`/`triggerLaunchQuote`, der verwaisten Queue-Variablen `knownFinishedJobs`/`isFirstQueuePoll` und der Settings-Checkboxen `#settings-show-jokes`/`#settings-show-quote` in `gui/static/app.js` und `gui/static/index.html` inkl. Streichung von `show_jokes`/`show_quote` aus `DEFAULT_SETTINGS` bei voller Kompatibilität für Bestands-`settings.json` und Beibehaltung des `jokes.json`-Migrationsfilters in `gui/core/persistence.py`; synchrones Cache-Busting `?v=135`, bereinigte `API.md`/`README.md` sowie Regressionstests `tests/test_remove_jokes_and_quotes.py` und `tests/frontend/remove_jokes_and_quotes.test.js`)

---

## 104. Mehrvideo-Sammelordner in `Deine Projekte` aufteilen & Unterordner-Fix für Filmreihen (Option A)

- [x] **Status:** erledigt (2026-12-03, `docs/sessions/2026-12-03-inbox-split-movie-pack/` — **Backend (`gui/api/project_api.py`)**: `video_relpaths` in `GET /api/inbox/analyze`; gehärtetes `POST /api/split-project-file` mit sicheren Unterordner-Pfaden, `split_all`-Sammel-Aufteilung, `commonpath`/Symlink-/Temp-Guards, HTTP-`409`-Job-Claim-Sperre über `get_claimed_inbox_top_folders`, Begleitdatei-Abgrenzung ohne Verschlucken von Nachbar-Videos, kontext-erhaltender Ordnerbenennung (`_derive_split_project_base_name` inkl. Ein-Wort-Titelschutz und case-insensitiver `_1`/`_2`-Kollisionsauflösung), konsistentem `suggested_query`-Schutz in `get_cleaner_suggested_query` und `get_inbox_suggestions`, garantierter `invalidate_inbox_cache()`-Ausführung im `finally`-Block sowie vorab sample-gesicherter Quellordner-Quarantäne via `trash.send_to_trash` inkl. Kriterium-2-Sample-Schutz; **Frontend (`gui/static/app.js`, `style.css`, `index.html`, `js/film_wizard.js`)**: aufklappbares Trenn-Panel `.smart-inbox-split-panel` direkt in `Deine Projekte` (Mock-DOM-sicher, XSS-gehärtet, Refresh-persistent, `video_relpaths`-Live-Suche, In-Flight-/Job-Sperren in `updateProjectProcessingStatus`, `refreshSmartInbox({ force: false })`, automatischer Kategorie-Filter-Reset `"tv" -> "all"` und Vorab-Auswahl neu entstandener Film-Projekte für „Als Filmreihe verarbeiten“); synchrones Cache-Busting `?v=136`, aktualisierte `API.md` & `ROADMAP.md` (`#104` + Querverweis in `#71`) sowie Tests `tests/test_inbox_split_project.py` und `tests/frontend/inbox_split_project.test.js`)

---

## 105. AV1-/HEVC-/VP9-Vorauswahl für H.265-Konvertierung über alle Eingangswege reparieren (Option 1)

- [x] **Status:** erledigt (2026-12-03, `docs/sessions/2026-12-03-av1-smart-conversion-105/` — **Backend (`gui/core/media.py`, `gui/api/project_api.py`)**: `media.get_video_codec` nutzt `-select_streams V:0 -of default=noprint_wrappers=1:nokey=1` und `media.get_media_info` überspringt Cover-Streams (`disposition.attached_pic == 1`) sowie nachfolgende Video-Streams; `/api/scan-project` und `/api/inbox/analyze` schließen über `find_sample_video_files` erkannte Sample-Dateien bei Projektordnern von der Codec-Prüfung aus; `/api/scan-project` liefert `codec_checked` konsistent zurück; **Frontend (`gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`)**: `#movie-option-convert` trägt `checked`; sauberer Projekt-/Profil-Reset, `isApplyingSmartConversion`-geschütztes `saveConversionSettings()`, Guard in `updateSizeEstimation` gegen versteckte Legacy-Panels, sofortige Übernahme bekannter Inbox-Codec-Stände in `handleSmartInboxClick`/`resolveWizardProjectContext` sowie `userTouchedConvert`-geschützte Nachsynchronisation (`applySmartConversionResult` inkl. Schritt-4-`resetSizeEstimate()`); Filmreihe (`loadQueueItemAt`) setzt den Haken pro Film inkl. asynchronem `phase=structure`-Nachzug mit Stale-Guard und `E6-AK1`-Carry-Over-Kompatibilität; Serien-Gruppen (`startSeriesGroupWorkflow`) werten den Codec-Status aller Gruppenmitglieder aus; `selectShow` überschreibt nachweislich effiziente Staffeln nicht per `profile.auto_h265 === "j"`, und `#btn-preview-execute` speichert `auto_h265` zerstörungsfrei; synchrones Cache-Busting `?v=137`, dynamischer Sync-Check in `tests/frontend/inbox_split_project.test.js`, aktualisierte `API.md` & `ROADMAP.md` sowie Regressionstests `tests/test_av1_smart_conversion.py` und `tests/frontend/av1_smart_conversion.test.js`)

---

## 106. Beschleunigung & Vorladen von Zielpfad-Vorschau und Ähnliche-Titel-Suche im Film-Assistenten (Ansatz 3)

- [x] **Status:** erledigt (2026-12-03, `docs/sessions/2026-12-03-similar-titles-prefetch-106/` — **Backend (`gui/core/similar_titles.py`, `gui/workers/processor.py`, `gui/api/nas_api.py`, `gui/api/nas_renamer_api.py`)**: Ein-Pass-`os.scandir`-Strukturindex `_get_category_index()` mit zweistufigem Cache (kurzlebiger 2-s-Kategorie-Snapshot `_category_snapshots` + inkrementeller `(mtime_ns, ino)`-Ordner-Strukturcache `_folder_entry_cache`, FIFO-begrenzt auf `20.000` Einträge), Generation-gesichertem Single-Flight (`_inflight_scans`) und primärer NFO-Auflösung aus dem bereits gescannten Dateibestand (`_PRIMARY_NFO_VIDEO_EXTENSIONS` mit `.webm`/`.m2ts`-Parität zu `find_primary_nfo`, bei unveränderter `VIDEO_EXTENSIONS`-Blattordner-Erkennung); Lazy-NFO-Metadaten-Cache `_nfo_id_cache` mit `(mtime_ns, size, ino)`-Signatur (0 NFO-Reads bei `manual`/`ofdb`/Stufe 2, fehlertolerantes `os.stat` ohne Fehler-Caching, identische Outcome-Logs auf Miss und Hit); `invalidate_similar_titles_cache()` auf allen NAS-Schreibpfaden (`process_worker`, `job_queue_worker`, `nas_renamer_api`, `resolve-duplicate`, `resolve-duplicate-global`, `health-fix`, `fsk-batch/apply`, `structure-fix/apply` und im `finally:`-Block von `normalize-films/apply`) sowie `clear_similar_titles_cache()` für `pytest`-/`unittest`-Isolation; **Frontend (`gui/static/js/film_wizard.js`, `gui/static/app.js`, `gui/static/index.html`)**: schlanker Preview-Request-Body ohne `artwork_overrides`, stilles Ein-Slot-Vorladen (`prefetchStep4Preview`) beim Eintritt in Schritt 3 mit deterministischem Cache-Key, In-Flight-Joining inkl. Stale-Guard und `{}`-Stub-Fallback in `loadStep4Preview({ force })`, lückenlosem Reset bei Film-/Session-Wechsel sowie `force: true` bei Schritt-4-Optionswechseln und Retry unter vollem Erhalt von `artwork_overrides` in `/api/process`; synchrones Cache-Busting `?v=138`, zukunftssicherer Sync-Check in `tests/frontend/av1_smart_conversion.test.js` (`>= 137`) sowie neue Testsuiten `tests/test_similar_titles_cache.py` und `tests/frontend/film_wizard_prefetch.test.js`)


---

## 107. Automatischer Aufräum-Vorschlag für synchronisierte Inbox-/Outbox-Bestände & Projekt-Darstellung

- [x] **Status:** erledigt (2026-12-04 — Etappe E1: Symlink-/Confinement- & `force=False`-Härtung in `gui/core/trash.py` & `/api/paths/clean`, lock-freie Queue-Schnappschüsse & bidirektionale Inbox-/Outbox-Job-Sperren in `gui/core/jobs.py`, Live-NAS-Sync-Engine & echte Film-/Serien-/Staffel-Projektgruppierung inkl. F2/F4/F5 in `gui/core/cleanup.py` & `/api/paths/preview_clean`, natives `<dialog id="paths-clean-dialog">` mit `<details>`-Projektbaum, 5-Theme-`.btn-warning`-Kontrast und F4-Zweistufen-Schutz; Etappe E2: thread-sicheres, FIFO-gedeckeltes Video-Pfad-Sync-Ledger `data/sync_ledger.json` auf echten Transfer-Erfolgspfaden für Cloud-Ziele & in-place umbenannte Nicht-`.mkv`-Inbox-Originale inkl. Live-NAS-Prüfung, gecachter Vorschlags-Endpunkt `GET /api/cleanup/suggest` mit 15-Minuten-TTL, Single-Flight, zentraler Invalidierung & Live-Claim-Filter sowie ruhiges Startseiten-Banner `#cleanup-suggestion-banner` mit 24-h-Snooze und Badge `Synchronisiert (NAS & Cloud)`; Handtest-Nachzug `#107b`: leere bzw. nur OS-Metadateien enthaltende Projekt-/Staffel-Ordnerhüllen in Outbox/Inbox als `empty_dir` (`Leerer Ordner (Rest)`, `preselected: true`, über `Nur Junk` wählbar, TOCTOU-sicheres Phase-B-Trashing) & dauerhafter Schutz konfigurierter Outbox-Kategorie-Stammordner in `cleanup_empty_dirs_safe` und `/api/paths/clean`)

**Einordnung / Priorität:** Mittel — Alltags-Komfort und Speicher-Hygiene für NAS-/Docker-Setups.

**Problem:**
1. **Kein Abgleich auf Synchronisations-Status:** Der bestehende Dialog „Inbox & Outbox aufräumen…“ (`#paths-clean-modal`, `/api/paths/preview_clean`) listet pauschal alle Dateien in Inbox und Outbox auf und hakt sie standardmäßig an — unabhängig davon, ob ein Projekt bereits vollständig auf NAS/Cloud synchronisiert wurde oder noch ungesichert auf seine Übertragung wartet.
2. **Flache bzw. kategorieweite Darstellung statt echter Projekte:** In der Outbox gruppiert `runPathsCleanScan()` (`gui/static/app.js`) nur nach dem ersten Pfadsegment (`parts[0]`), sodass sämtliche Filme unter einem Sammelblock `Filme` und Serien unter `Serien` landen, statt pro Film (`Titel (Jahr)`) bzw. Serie/Staffel zusammengefasst und auf Projekt-Ebene auswählbar zu sein.
3. **Kein proaktiver Hinweis:** Bleiben nach Verarbeitungen ohne `delete_original` oder nach manuellem Sync größere bereits übertragene Bestände in Outbox oder Inbox liegen, fällt der belegte Speicher erst auf, wenn man manuell den Aufräum-Dialog öffnet.

**Ziel:**
1. **Sync-Status-Erkennung:** Für Projekte in Outbox und Inbox zuverlässig ermitteln, ob die zugehörigen Hauptmedien bereits auf den aktiven Speicherzielen (NAS-Bestand inkl. Größen-/Existenzprüfung bzw. Cloud-Transfer-Historie) vorhanden sind; laufende oder wartende Jobs (`active_jobs` / `get_claimed_inbox_top_folders`) strikt sperren.
2. **Automatischer Aufräum-Vorschlag (beim Start & regelmäßig):** Leichter Hintergrund-/Start-Check, der auf der Startseite (`Deine Projekte`) dezent und wegklickbar vorschlägt, bereits synchronisierte Projekte aufzuräumen (z. B. mit Anzahl Projekte und freigebbarem Speicher, optional ab Schwellenwert/Mindestalter) — ausschließlich als Vorschlag Richtung Quarantäne, niemals stilles Auto-Löschen.
3. **Projektbezogene Darstellung im Aufräum-Dialog:** Gruppierung nach echten Medienprojekten (Film-Ordner, Serie / Staffel, Inbox-Projektordner) mit Projekt-Checkbox, aufklappbarer Dateiliste, Größenangabe je Projekt, Filter-Schnellauswahl („Nur bereits synchronisierte“, „Nur Junk/Reste“) und klaren Status-Badges (`Synchronisiert`, `Noch nicht auf Ziel`, `Nur Begleit-/Junk-Reste`, `In Verarbeitung — gesperrt`).

**Risiken & Hinweise:**
- **Sicherheit vor Komfort:** Nur nachweislich vollständig übertragene Projekte dürfen als „Synchronisiert“ vorausgewählt werden (Dateigröße / Ziel-Existenz prüfen, nicht allein Ordnername; bei reinen Cloud-Zielen ohne schnellen Live-Check auf verifizierte Job-/Sync-Protokolle stützen oder konservativ als „Prüfen“ markieren).
- **Performance beim Start:** Der Start-/Hintergrund-Check darf weder den Seitenaufbau noch ein schlafendes NAS unnötig ausbremsen (gecachter/gedrosselter Check analog zu `#101`/`#106`).
- **Zusammenspiel mit #45:** Die Pfad-, Symlink- und Job-Sperr-Härtung aus #45 für `/api/paths/clean` direkt mit abdecken.

### Aufwand (grob)
Mittel (Backend-Projektgruppierung & Sync-Abgleich + Startseiten-Hinweis + Umbau `#paths-clean-modal` + Tests; vorab kurze Kreativteam-/ADR-Runde für die genaue Definition von „bereits synchronisiert“ bei NAS vs. Cloud sinnvoll).

---

## 108. Schritt-3-Artwork-Fallback: Lokale `ffmpeg`-Standbilder & Mediathek-Vorschaubild

- [x] **Status:** erledigt (2026-12-09 — **E1 Backend**: Ephemeral-Staging-Store `mode: "staged"` unter `/tmp/mw_artwork_stage/` mit `GET /api/artwork/staged/<id>`, IP-gepinnter HTTPS-Sender-Bildabruf (`MEDIATHEK_IMAGE_DOMAINS`) inkl. CDN-Upgrader (`ARTE`/`ARD`/`ZDF`/`SRF`), lokale Datei-Cover & `attached_pic`-Extraktion, NAS-schonende `ffmpeg`-Keyframe-Szenen (`BoundedSemaphore(2)`, Schwarzbild-Ausweich-Seek, `setsar=1`/`yadif`) sowie Dual-Poster-Grid (`Poster-Karte` `y=404` + randloser `2:3`-Vollbild-Ausschnitt) über `GET|POST /api/artwork/candidates` (`source_mode=doku`) und `apply_movie_artwork_overrides`; **E2 Frontend**: `mode: "staged"`-Integration inkl. gemischtem Multi-Backdrop-Payload in `gui/static/js/film_wizard.js`, automatische 2-Bilder-Hintergrund-Vorauswahl (`✓ 1` + `✓ 2`), kuratierte Quellen-Badges, 1-Klick-Buttons `↻ Andere Szenen` (`scene_offset 0..4`) & `↺ Sender & Video`, `AbortController`, kontextsensitive TMDb-Attribution, 1:1-DOM-Parität `index.html` ↔ `buildWizardDom()`, CLS-freier 2-px-Auswahlring & 5-Theme-WCAG-AA-Kontrast-Fix in `gui/static/style.css`, synchrones Cache-Busting `?v=144` sowie `tests/frontend/roadmap_108_doku_artwork.test.js`; **#108b Live-Handtest-Nachzug**: beide offiziellen ARTE-`2:3`-Hochkantposter `500×750?type=TEXT` + `500×750` mit Hash-Deduplizierung, ARTE-Empfehlungskarussell-Filter, ARD-`/img?url=`-Full-HD-Proxy-Entpacker & orientierungsbewusste Mindestmaße `320×180`; Folge-Kette KI & `clearlogo.png` in `#110`)

**Einordnung / Priorität:** Mittel — wertet den Doku-Assistenten für öffentlich-rechtliche Mediathek-Sendungen und Nischen-Dokus ohne TMDb-Eintrag in Schritt 3 gezielt auf.

**Problem:**
Bei Einzeldokus aus öffentlich-rechtlichen Mediatheken oder lokalen Aufnahmen existiert oft kein TMDb-Eintrag. In Schritt 3 („Artwork“) bleiben Poster und Hintergrundbild dann ohne automatischen Vorschlag, sofern nicht manuell ein eigener Bild-Upload oder eine alternative TMDb-Titelsuche genutzt wird.

**Ziel:**
1. **Lokale `ffmpeg`-Standbilder:** On-Demand-Extraktion von 3–4 repräsentativen Szenen-Standbildern (z. B. bei 15 %, 35 %, 60 %, 80 % der Laufzeit) als direkt auswählbare Hintergrundbild-/Poster-Kandidaten in Schritt 3 — mit strikter Pfad-/Symlink-Confinement-Prüfung, Timeout und Größenlimit.
2. **Serverseitig geladenes Mediathek-Vorschaubild (`og:image`):** Gehärteter Backend-Bildabruf (Whitelist + SSRF-/IP-Sperre je Redirect-Hop + Content-Type- und Byte-Limit), sodass das Vorschaubild einer Mediathek-Sendung ohne Dritt-CDN-Leaks im Browser als Artwork-Kandidat angeboten werden kann.

### Aufwand (grob)
Klein bis mittel (eigene schlanke Kette 2 im Anschluss an `#93` Stufe 1).

---

## 109. Weitere Online-Metadatenquellen: TheTVDB v4 `/movies` & Wikipedia/Wikidata (inkl. FSK `P1981`)

- [ ] **Status:** Offen (aufgenommen gemäß FP1/FP2-Entscheidung Alex vom 2026-12-08 als späterer Ausbau nach `#93` Stufe 1)

**Einordnung / Priorität:** Niedrig bis mittel — optionale Ergänzung für deutschsprachige Dokus, TV-Filme und historische Produktionen, die weder bei TMDb noch in aktuellen Mediatheken gelistet sind.

**Problem:**
Depublizierte öffentlich-rechtliche Dokumentationen, ältere Fernsehfilme und Nischenproduktionen fehlen häufig in TMDb, OFDb und der MediathekViewWeb-API, obwohl sie bei TheTVDB (`/v4/movies`) oder in der deutschsprachigen Wikipedia bzw. Wikidata (inkl. FSK-Eigenschaft `P1981`) vollständig dokumentiert sind.

**Ziel:**
1. **TheTVDB v4 `/movies`:** Einbindung als zusätzlicher Film-/Doku-Metadaten-Provider im Multi-Provider-Vergleich (`fetch_movie_comparison_data`), sofern ein TVDB-API-Key konfiguriert ist.
2. **Wikipedia (DE) / Wikidata (`P1981`):** Strukturierter Fallback-Abruf für Titel, Kurzbeschreibung, Erscheinungsjahr und FSK-Freigabe (`P1981`) mit klarem Quellen-Badge im Metadaten-Editor.

### Aufwand (grob)
Mittel (Provider-Anbindung inkl. Retry-/Timeout-Härtung, Mapping auf das bestehende Vergleichs-Schema und Frontend-Quellen-Badges).

---

## 110. Schritt-3-KI-Artwork-Knopf & Logo-Generator (`clearlogo.png`) für Medien ohne TMDb

- [ ] **Status:** Offen (direkte Folge-Kette zu `ROADMAP #108` gemäß Alex' Entscheidung vom 2026-12-08/09; Querverweis zu `#3`)

**Einordnung / Priorität:** Mittel — baut direkt auf dem Ephemeral-Staging-Store (`mode: "staged"`) aus `#108` auf, um Dokus, TV-Mitschnitte und Privatmedien ohne TMDb-Eintrag in Schritt 3 bei Bedarf per 1-Klick mit generiertem Poster, Hintergrundbild und transparentem Logo auszustatten.

**Problem:**
Mit `#108` stehen für Medien ohne TMDb-Eintrag Senderbilder, eingebettete Datei-Cover, veredelte `2:3`-Poster-Karten und schnelle `ffmpeg`-Video-Szenen sofort ohne zusätzliche Abhängigkeiten bereit. Für Produktionen ohne brauchbares Sender-/Cover-Motiv fehlt jedoch noch ein optionaler KI-Artwork-Knopf (Poster `2:3` / Hintergrundbild `16:9`), und ein transparentes Titel-Logo (`clearlogo.png`) lässt sich aus Videostandbildern allein nicht sauber gewinnen.

**Ziel & Umfang:**
1. **Optionaler 1-Klick-KI-Artwork-Knopf in Schritt 3:** On-Demand-Erzeugung von `2:3`-Poster und `16:9`-Hintergrundbild (z. B. über konfigurierte KI-Bild-APIs wie Gemini / OpenRouter, vgl. `#3`) mit Ablage über den bestehenden Ephemeral-Staging-Store (`mode: "staged"` aus `#108`) statt Multi-MB-Base64-Transport.
2. **Logo-Generator (`clearlogo.png`):** Typografisch scharfer Titelzug bzw. KI-gestützte Generierung eines transparenten `clearlogo.png` für Plex/Jellyfin/Emby direkt im Logo-Reiter von Schritt 3.
3. **Sicherheits-Nachzug aus `[advocatus]` `#108`:**
   - [ ] Dimensions-Obergrenze (<= 36 MP) & Test-Fixture-Migration für manuelle Base64-Uploads in decode_and_validate_uploaded_image (mode: "upload")

### Aufwand (grob)
Mittel (KI-Provider-Adapter + `clearlogo.png`-Erzeugung + Schritt-3-UI-Anbindung an `mode: "staged"` + Upload-Dimensions-Nachzug & Tests).

---

## 111. Serien-Suche bei Zielkategorie `Doku-Serien`: `type=tv` statt Einzeldoku-Suche (`type=doku`)

- [x] **Status:** erledigt (2026-12-17 — `searchSeries()` fragt durchgängig `type=tv` ab; Einzelfilm-/Einzeldoku-URL-Treffer öffnen via `openFilmWizard` statt `#context-movie`; `?v=148`)

**Einordnung / Priorität:** Mittel — verhindert leere oder falsche Einzel-Film-Treffer im Serien-Assistenten, wenn vor der Suche bereits `Doku-Serien` als Ziel gewählt wurde oder ein Projekt als Doku vorerkannt ist.

**Problem:**
In `gui/static/app.js` (`searchSeries()`) schaltet `const searchType = isDokuMode ? "doku" : "tv"` bei ausgewähltem Zielordner `Doku-Serien` (`ID 4`) oder `currentProjectIsDoku === true` auf `/api/search?type=doku` um. Seit `ROADMAP #93` durchsucht `type=doku` in `gui/api/search_api.py` jedoch ausschließlich Einzeldoku-/Film-Quellen (`search_tmdb_movie`, `search_ofdb`, `search_mediathek_items`) statt der Serien-Datenbanken (`search_all_db`: TheTVDB, TMDb TV, TVmaze, `fernsehserien.de`, Mediathek-Serie).

**Ziel:**
Im Serien-Assistenten (`searchSeries()`) durchgängig Serien-Quellen (`type=tv`) abfragen — unabhängig davon, ob als Zielordner `Serien` oder `Doku-Serien` eingestellt ist — und den Umschaltpfad auf den geführten `Doku-Assistenten` bei echten Einzeldokus sauber getrennt halten.

### Aufwand (grob)
Klein (Frontend `gui/static/app.js` + Regressionstest).

---

## 112. Sammlungen & Sammlungs-Profile (Stufe 1): Lokale Profile, NFO-`<set>` für Film, Einzeldoku & Serie sowie Chip-Multi-Select mit Live-Fuzzy-Suche

- [x] **Status:** erledigt (2026-12-10 — Stufe 1: **E1 Backend** mit gehärtetem Sammlungs-Profil-Store `data/collections/<uuid>.json` & CSRF-konformen `/api/collections`-Routen inkl. `MediaServerConnector`-Weiche und kanonischem Reverse-Index mit `Outbox → NAS`-Promotion, byte-schonendem Multi-Value-`<set>`-Handler inkl. `<set />`-Schutz & `.bak`-Retention `<= 3` in `nfo_mutation.py`, NFO-Writer für Film/Einzeldoku/OFDb/Serie inkl. Staffel-2+-Durchstich bis auf bestehende NAS-`tvshow.nfo`, TMDb-`tmdb_collection`-Vorschlagsdaten sowie `metadata_collections` in `/api/scan-project` & `/api/series/detect`; **E2 Frontend & Roadmap** mit 3-Stufen-Live-Fuzzy-Suche `fuzzyFilterCollections`, strikt lazy geladenem Chip-Multi-Select `renderCollectionsPicker` in allen 4 Einstiegen — Film- & Doku-Assistent Schritt 2, Serien-Ansicht `#context-series`, NFO-Agent Film & Serie — nativen `<dialog>`-Fenstern `#collections-new-dialog` & `#collections-manage-dialog` inkl. NFO-Dateilisten-Löschbestätigung ohne `window.confirm()`, TMDb-1-Klick-Vorschlagsbanner, Filmreihen-Carry-Over `Film 1 von N`, 5-Theme-WCAG-AA-Kontrasten inkl. `:focus-visible` `>= 3:1` & synchronem `?v=145`; Folgepunkte: Stufe 2 Emby-Connector & Artwork in `#113`, Dateinamen-Auto-Vorschlag in `#114`, Serien-Profil-Härtung in `#115`)

**Einordnung / Priorität:** Hoch — direkter Wunsch von Alex (2026-12-09/10), um zusammengehörige Filme, Einzeldokus und Serien / Doku-Serien direkt aus dem Medienwerkzeug heraus wiederverwendbar in Sammlungen (Emby-Collections) zu bündeln und neue Sammlungen per Live-Fuzzy-Suche zuzuweisen oder anzulegen.

**Ausgangslage & verifizierte Emby-Fakten (`MediaBrowser/NfoMetadata`, Stand 2026-12-05, Emby 4.8/4.9):**
1. Im Medienwerkzeug existieren bisher nur Serien-Profile (`data/profiles/*.json`, `/api/profiles`), aber noch keine Sammlungs-Verwaltung, kein `<set>`-Schreib-/Patchpfad in `gui/mw_metadata.py` / `gui/core/nfo_mutation.py` und keine Emby-REST-API-Anbindung.
2. Embys offizielles NFO-Plugin (`BaseNfoParser.cs` / `BaseNfoSaver.cs`) liest und schreibt `<set tmdbcolid="..."><name>…</name></set>` (auch mehrfach pro Item) über die gemeinsame Basisklasse für `Movie` und `Series` (`tvshow.nfo`), verwirft innerhalb von `<set>` jedoch `<overview>` (`ParseSetXml` Z. 1315–1321), legt Auto-Collections über NFO standardmäßig nur in Film-Bibliotheken ab `MinCollectionItems = 2` an und verwaltet BoxSet-Beschreibungen sowie Sammlungs-Artwork zentral über `metadata/collections/` bzw. die Emby-REST-API.

**Ziel & Umfang von Stufe 1 (`#112`, 4:0-Kreativteam-Konsens):**
1. **Gehärtete Sammlungs-Profile (`data/collections/<uuid>.json`, `/api/collections`):** Serververgebene UUID-v4, `realpath`-Confinement, `persistence.py`-Atomschreiber mit Lock & `.bak`, Reverse-Index `items[]` zum automatischen Nachziehen/Bereinigen von NFOs beim Umbenennen und Löschen sowie vorreservierte Datenmodell-Weichen (`emby_id`, `sync_state`, `cover_artwork_id`, `backdrop_artwork_id`, `MediaServerConnector`-Protocol) für `#113` und `#110`.
2. **NFO-`<set>` für Film, Einzeldoku & Serie / Doku-Serie:** Multi-Value-`<set>`-Schreiben in `generate_movie_nfo` & `generate_tvshow_nfo` sowie byte-schonendes Multi-Value-Patchen/Leeren in `patch_nfo_fields` (nur auf `movie`/`tvshow`, mit `.bak`-Retention `<= 3` und Staffel-2+-Nachpatch auf bestehender `tvshow.nfo`).
3. **Chip-Multi-Select mit Live-Fuzzy-Suche & native `<dialog>`-Verwaltung über alle 4 Einstiege:** Einheitlicher Picker (3-Stufen-Fuzzy-Ranking Wortanfang → Teilwort → Zeichenfolge + Umlaut-Toleranz) mit `+ Neue Sammlung…` in Film-Assistent Schritt 2, Doku-Assistent Schritt 2, Serien-Ansicht und NFO-Agent (Film & Serie), ergänzt um TMDb-`belongs_to_collection` als 1-Klick-Vorschlag (nie Auto-Import) und automatischen Filmreihen-Carry-Over (`Film 1 von N`).

### Aufwand (grob)
Mittel (2 Gate-A2-Etappen: `E1` Backend & NFO-Mutation, `E2` Frontend über 4 Einstiege & 5 Themes; `0` neue Abhängigkeiten).

---

## 113. Sammlungen (Stufe 2): Lokaler Emby-Connector, Sammlungs-Cover/-Hintergrund-Push & Ausstehend-Nachreichliste

- [x] **Status:** erledigt (2026-12-10 — Etappe E1 Backend + Etappe E2 Frontend/Styling umgesetzt: LAN-/Tailscale-only-`EmbyConnector` mit IP-Pinning, `EMBY_API_KEY` in `.env`, `data/emby_pending.json`, Bestands-Import mit Konfliktauflösung, dauerhaftes Cover-/Backdrop-Artwork, 4-stufige Sync-Badges, 5-Theme-WCAG-AA & `?v=146`)

**Einordnung / Priorität:** Mittel bis hoch — schließt die NFO-Systemgrenzen von Emby 4.8/4.9 (sofortige BoxSet-Anlage ab 1 Titel, Serien- & gemischte Film+Doku+Serien-Sammlungen, Sammlungs-Beschreibung sowie eigene Sammlungs-Cover `2:3` und Hintergrundbilder `16:9`).

**Vorab vor Start von `#113` zwingend mit Alex zu klärende Freigabepunkte (`sicherheits-frage` / `design-frage` aus `synthese.md` §5.2):**
- [x] **`sicherheits-frage` (Emby-Zugriff & Token):** Bestätigung von LAN/Tailscale-only als harter Default (inkl. DNS-Rebinding-Socket-IP-Pinning, kein blindes Redirect-Folgen mit `X-Emby-Token`) und Speicherung von `EMBY_API_KEY` ausschließlich in `.env` mit Maskierung in den Einstellungen.
- [x] **`design-frage` (NFO-Besitzregel & NAS-Bestand):** Kurzer Abgleich auf Alex' NAS (Emby-Version 4.8/4.9, ob Emby selbst NFOs via `BaseNfoSaver` zurückschreibt, und ob bereits manuell angelegte Emby-Sammlungen für einen optionalen „Aus Emby importieren“-Dialog mit Konfliktauflösung existieren).

**Ziel & Umfang:**
1. **Gehärteter `EmbyConnector` (`urllib.request` / `http.client`, `X-Emby-Token`):** `POST /emby/Collections`, `POST|DELETE /emby/Collections/{Id}/Items`, `GET + Merge + POST /emby/Items/{CollectionId}` für Sammlungs-`Overview`, `POST /emby/Library/Media/Updated` nach erfolgreichem NAS-Transfer.
2. **Nicht-blockierende Nachreich-Liste (`data/emby_pending.json`):** Eigener atomarer Pending-Store (getrennt von `sync_ledger.json`) gegen die Scan-Zeitlücke zwischen NAS-Transfer und Emby-Bibliotheksindexierung + ehrliche Sync-Status-Badges (`Lokal`, `Ausstehend`, `Synchronisiert`, `Konflikt`) und manueller „Jetzt mit Emby abgleichen“-Knopf.
3. **Sammlungs-Artwork (`Primary` `2:3` & `Backdrop` `16:9`):** Browser-Upload im Sammlungs-Verwaltungsdialog über den bestehenden `#108`-Staging-Store (`ffmpeg`-Re-Encode, Größen-/Dimensions-Schranke) + Base64-Push an `POST /emby/Items/{CollectionId}/Images/{Type}` sowie Vorbereitung für KI-generiertes Sammlungs-Artwork (`ROADMAP #110`).
4. **Profilbewusster Medienserver-Abgleich (`emby` / `jellyfin` / `plex`, analog `artwork_validators.py`):**
   - **Emby & Jellyfin:** Teilen sich die `/Collections`-REST-Grundstruktur (`POST /Collections`, `POST|DELETE /Collections/{Id}/Items`, Bild-Upload); Jellyfin zeigt bei `tvshow.nfo` jedoch eine engere NFO-`<set>`-Grenze für Serien-Sammlungen als Emby, sodass ein späterer Jellyfin-Adapter denselben `MediaServerConnector`-Vertrag mit profilspezifischen Serien-Fähigkeiten nutzen kann.
   - **Plex:** Seit Plex `1.43.1+` liest der *Plex NFO Agent* auch `<set>` inkl. `<overview>` direkt aus lokalen NFOs; für Live-Synchronisation & Artwork bliebe ein separater, bibliotheksgebundener `PlexConnector` via `X-Plex-Token` (Sammlungen pro Bibliothek statt global) als eigenständige Connector-Implementierung unter `MediaServerConnector`.
   - **Folgepunkte (bewusst ausgegliedert):** `#110`-Artwork-Andockung (`data/collections/artwork/`, inkl. offenem `[ ]` Herkunfts-Sidecar `<id>.meta.json` für Lizenz-/Modell-Nachweis vor `#110`), Jellyfin-Adapter, optionaler Backup-Export (ZIP), `LockData`- & Artwork-Reihenfolgeschutz für freie Themen-Sammlungen (`ROADMAP #117`) sowie offene `[ ]` Rückkanal-/Review-Nachzüge aus `docs/sessions/2026-12-10-sammlungen-113-briefing/rueckkanal.md` (`W2` DNS-Prüfung bei `POST /api/settings` nur bei geänderter `emby_url`/mit Timeout, damit Theme-/Settings-Auto-Save auch bei schlafendem NAS/MagicDNS nicht blockiert; `W3` Import-Apply ohne zweiten Preview-Scan; `W5` Pending-Mengenzähler im UI; `K1` Pending-Bereinigung + Hinweis bei `delete_emby` mit deaktiviertem Emby; `K2` ungenutzten Helfer `is_artwork_bytes_superseded` bereinigen; `fileIn.value = ""` Reset bei abgelehntem Bild-Upload; optionaler „In Emby öffnen“-Link).

### Aufwand (grob)
Mittel (Connector + Sicherheitsleitplanken + `emby_pending.json` + Artwork-Upload & Live-NAS-Abnahme).

---

## 114. Intelligenter Sammlungs-Vorschlag aus Projekt- und Dateinamen (Fuzzy-Auto-Match)

- [x] **Status (Heuristik-Stufe, 2026-12-17):** erledigt — Zuordnungs-Tags (`match_tags`) & Text-Begleitworte (`match_terms`) direkt am Sammlungs-Profil, 0-Zusatz-Request-Schlagwortabruf (TMDb `keywords,translations` + TVDB `tags`), unzensierte 4-Stufen-Relevanzsortierung mit eigenem Schlagwort-Fenster (`#collections-keywords-dialog`), Schnell-Chips in allen 4 Einstiegen, auswählbare Tag-/Begleitwort-Vorschläge im Sammlungs-Editor (inkl. Bestands-Extraktion) sowie Sendeplatz-Präfix-Erkennung (`Sonntagsmärchen`, `Märchenperlen`, `Sechs auf einen Streich` …) & KiKA-Titelbereinigung.
- [ ] **Status (KI-Kurator-Ausbaustufe, Punkte 4–7):** Offen (bewusst nachgelagert — baut auf `match_tags`/`match_terms` auf; vor Umsetzung der KI-Stufen Kreativteam-Planung & `sicherheits-frage` / `design-frage` zu KI-Provider & Datenschutz).

**Einordnung / Priorität:** Mittel bis hoch — verbindet kostenlose lokale Sendeplatz-/Reihen-Erkennung (Stufe 0, inkl. sauberer TMDb-/OFDb-Titelsuche für MediathekView-Downloads) mit einer optionalen KI-gestützten Bibliotheks-Kuratierung (Stufe 1–4) auf Basis der fertiggestellten Sammlungs-Infrastruktur (`#112` lokale Profile & NFO-`<set>`, `#113` Emby-Connector, Bestands-Import & Sammlungs-Cover).

**Idee, konkreter Praxisfall & erweitertes Zielbild (vor Umsetzung der KI-Stufen Kreativteam-Planung & `sicherheits-frage` / `design-frage` zu KI-Provider & Datenschutz):**
1. **Strenge Matching-Regeln für bestehende Sammlungen (lokale Stufe 0, kostenlos & ohne API-Call):** Prüfen, unter welchen strengen Regeln (normalisierte Wortgrenzen, Mindestlänge, Ausschluss generischer Stoppwörter, Abgleich mit Reihen-/Sender-Präfixen wie *„Terra X“*) das Medienwerkzeug anhand des Projekt-/Dateinamens bzw. erkannter Metadaten passende lokale Sammlungen als **unaufdringlichen 1-Klick-Vorschlag** (niemals stillschweigende Auto-Zuweisung) anbieten kann, ohne durch Fehl-Vorschläge im Alltag zu nerven.
2. **Praxisfall Sendeplatz-Schaufenster & Filmreihen-Dachmarken (z. B. KiKA *„Sonntagsmärchen“*, ARD *„Sechs auf einen Streich“*, ZDF *„Märchenperlen“*):**
   - *Hintergrund:* Formate wie KiKAs *„Sonntagsmärchen“* (`kika.de/sonntagsmaerchen`) sind keine echten Serien mit Staffeln/Episodennummern, sondern Sendeplatz-Dachmarken für wechselnde eigenständige Spielfilme (ARD *Sechs auf einen Streich* wie *Die Sterntaler* [2011, TMDb `816552`], *Die kleine Meerjungfrau* [2013], *Die Galoschen des Glücks* [2018, TMDb `559868`], *Die drei Königskinder* [2019, TMDb `646875`], ZDF *Märchenperlen*, DEFA- und tschechische Märchenfilme). Auf TMDb sind diese Werke als Einzel-Spielfilme gelistet, während MediathekView-Dateinamen das Sendeplatz-Präfix voranstellen (z. B. `Sonntagsmärchen - Die Sterntaler.mp4`).
   - *Doppelter Nutzen (Suchtitel-Bereinigung + Sammlungs-Vorschlag):* Aktuell schneidet `/api/scan-project` (`gui/api/project_api.py` Z. 477–479) Dateinamen mit ` - ` pauschal auf `parts[0]` (`"Sonntagsmärchen"`) statt auf den Werk-Titel `parts[1]` (`"Die Sterntaler"`). Erkennen `/api/scan-project`, `/api/inbox/analyze` (`_scan_inbox_suggestions` in `gui/api/project_api.py` Z. 1954–2004) und der Film-/Doku-Assistent (`initialQuery` in `gui/static/js/film_wizard.js`) künftig ein kuratiertes Sendeplatz-/Reihen-Präfix oder den exakten Namen einer vorhandenen lokalen Sammlung vor einem Trenner (` - `, ` – `, `: `), sollen sie im Film-/Doku-Pfad:
     1. für die **TMDb-/OFDb-Titelsuche** automatisch den bereinigten Werk-Titel hinter dem Sendeplatz-Präfix vorbelegen (`Die Sterntaler` statt `Sonntagsmärchen`), und
     2. gleichzeitig die erkannte Reihe (`Sonntagsmärchen`, `Märchenperlen`, `Sechs auf einen Streich` …) in Schritt 2 als **1-Klick-Sammlungs-Vorschlag** anbieten (Auswahl einer vorhandenen Sammlung bzw. 1-Klick-Neuanlage, falls noch kein lokales Profil existiert).
3. **Technischer Befund KiKA-Titelbereinigung (`gui/mw_metadata.py`):** Auf `kika.de` lautet `og:title` / `<title>` z. B. `"Sonntagsmärchen: Die Sterntaler - Jetzt streamen!"` (während JSON-LD `VideoObject.name` `"Die Sterntaler"` enthält). Da `resolve_mediathek_url_metadata()` (`gui/mw_metadata.py` Z. 3828–3832) `og_title` vor `jsonld_title` priorisiert, greift der ungeputzte `og:title` im regulären Hauptpfad: Bei Umsetzung `_MEDIATHEK_TRAILING_SUFFIX_RE` (`gui/mw_metadata.py` Z. 3645–3653) um `Jetzt\s+streamen!?` ergänzen und das Sendeplatz-Präfix `"Sonntagsmärchen: "` konsistent mit Punkt 2 abtrennen.
4. **Importierte & bestehende Sammlungen per KI gezielt weiterentwickeln (Bestands-Anreicherung):**
   - Nimmt bereits vorhandene lokale Profile sowie **aus Emby importierte Sammlungen** (aus `#113`, z. B. *Weihnachten*, *Doku - Entdeckung der Welt (ÖR)*, *Doku - Checker Tobi*, *Doku - Afrika*) als aktive Ausgangsbasis.
   - Schlägt für importierte Sammlungen ohne Beschreibung auf Wunsch eine präzise **Sammlungs-Beschreibung (= Kuratierungs-Spielregel)** vor, durchsucht den gesamten vorhandenen NAS-Bestand nach thematisch passenden, bisher noch nicht zugeordneten Filmen/Dokus/Serien und regt bei Bedarf sinnvolle Ergänzungen, Aufspaltungen oder Zusammenführungen bestehenden Sammlungs-Bestands an.
5. **Einmal- & Bedarfs-Kurator für den vorhandenen NAS-Bestand (Themen- & Stimmungs-Sammlungen entdecken):**
   - Analysiert auf Knopfdruck die vorhandenen lokalen NFO-Metadaten (nur datensparsame Felder: Titel, Jahr, Medienart, Genres, kurze Inhaltsangabe — **keine** NAS-Dateipfade, keine Videodateien, Ausschluss privater Ordner) mit einem schnellen, kostengünstigen Sprachmodell (z. B. Gemini Flash / GPT-mini im Batch für wenige Cent über hunderte Titel).
   - Schlägt kuratierte Sammlungen jenseits reiner Emby-Standardfilter vor — insbesondere **Stimmung & Filmabend-Anlass** (*Wohlfühlfilme*, *Mindfuck & clevere Twists*, *Wahre Begebenheiten*, *Kammerspiele*, *Familienkino*, *Filmabend mit Besuch*, *80er-/90er-Kult*), für die bereits mindestens `3–4` passende Titel im eigenen Bestand liegen — samt konkreter Trefferliste und 1-Satz-Begründung pro Titel.
   - **2-Schritt-Vorschau & Abhak-Dialog (strikter Vorschlag, niemals Autopilot):** Erst nach expliziter Auswahl durch Alex werden Profile angelegt/ergänzt, lokale NFO-`<set>`-Einträge gepatcht und die Änderungen direkt (bzw. über `data/emby_pending.json`) nach Emby synchronisiert.
6. **Optionaler KI-1-Klick-Vorschlag beim Verarbeiten neuer Medien:**
   - Nutzt in Schritt 2 von Film-/Doku-/Serien-Assistent sowie im NFO-Agenten (ergänzend zum lokalen Stufe-0-Vorfilter aus Punkt 1–2) die vorhandenen Sammlungs-Namen **und deren Beschreibungsfelder als explizites Regelwerk** des Nutzers (z. B. *„Spannende Filme mit überraschendem Twist am Ende, kein blutiger Horror“*) und bietet 1–3 passende Sammlungen als **unaufdringliche 1-Klick-Vorschlags-Chips** an (nie Auto-Zuweisung).
7. **Brückenschlag zu Sammlungs-Artwork (`ROADMAP #110`) & Sicherheits-/Kosten-Leitplanken:**
   - Gemeinsame, gehärtete KI-Provider-Anbindung mit `#110` (API-Key ausschließlich in `.env` `0o600`, Maskierung via `masked_input.js`, Token-Sanitizing in allen Logs/Fehlern, Rate-Limit und transparente Vorab-Anzeige der Titelanzahl vor Batch-Läufen); im selben Zug optionale 1-Klick-Generierung einheitlicher `2:3`-Sammlungs-Cover und `16:9`-Hintergründe inkl. Herkunfts-Sidecar (`<id>.meta.json`).

### Aufwand (grob)
Mittel bis gestuft (Stufe 0 Sendeplatz-Präfixe & KiKA-Titelbereinigung eigenständig klein; KI-Kurator in 2 Etappen empfohlen: `E1` datensparsamer NFO-Bestands-Scanner, KI-Kurator-Backend & Sicherheits-/Batch-Leitplanken; `E2` Bestands-/Weiterentwicklungs-Dialog + Schritt-2-Vorschlags-Chips über alle 5 Themes).

---

## 115. Sicherheits- & Persistenz-Härtung für bestehende Serien-Profile (`api_profiles`)

- [x] **Status:** erledigt (2026-12-17 — `profiles_lock` (`RLock`), `resolve_confined_profile_path` in `utils.py`, gehärtetes `api_profiles` in `system_api.py` mit HTTP-`400`-Traversal-/Symlink-/Payload-Abwehr & atomarer `.bak`-Wiederherstellung)

**Einordnung / Priorität:** Mittel — gezielte Härtung eines älteren Bestands-Endpunkts ohne Funktionsänderung nach außen.

**Problem (`gui/api/system_api.py` Zeile 843–903):**
- `POST /api/profiles` prüft `filename` bislang nur auf `filename.endswith(".json")` und verknüpft es direkt per `os.path.join(profiles_dir, filename)` ohne `os.path.basename`-/Confinement-Prüfung (`realpath`/`commonpath`), ohne Thread-Lock und mit direktem `open(..., "w")` statt atomarem Schreiben inkl. `.bak`-Backup aus `gui/core/persistence.py`.

**Ziel:**
- Strikte Dateinamen-/Pfad-Confinement-Validierung innerhalb von `profiles_dir` (Abwehr von `..`, Pfadtrennern und Symlink-Escapes mit HTTP `400`), Umstellung von Speichern/Lesen auf `read_json_file`/`write_json_file` unter einem dedizierten Profil-Lock bei 100 % Abwärtskompatibilität zu bestehenden `data/profiles/*.json`-Dateien + Regressionstests.

### Aufwand (grob)
Klein (1 Backend-Datei + `unittest`-Regressionstests).

---

## 116. Alltagssprache, Auto-Pfad-Erkennung & klare Richtungs-UX für Emby-Sammlungen und Einstellungsseite („Speicher & Sync“)

- [x] **Status:** Umgesetzt (2026-12-18)
  - **Backend (E1):** DNS-Timeout (`2,5 s`) & kanonischer URL-Skip beim Settings-Speichern (`W2`, verhindert Hänger bei schlafendem NAS / Theme-Auto-Save); deterministisches `http://`-TLS-Reset (`emby_allow_self_signed = False` nach strikter `bool`-Prüfung); deterministische Stamm-Pfad-Erkennung (`detect_emby_path_mapping` mit `detected`/`identical`/`ambiguous`/`no_match` inkl. In-Memory-Vorschau in `POST /api/collections/emby/test`); `emby_pending_count` (`W5`), `media_server` & `emby_enabled` in `GET /api/collections`; `local_profile_emby_id` & `local_profile_item_count` in `preview_import()`; Härtung von `get_allowed_roots()` & `POST /api/settings` gegen System-/App-Wurzeln (`_is_forbidden_allowed_root`).
  - **Frontend & CSS (E2):** 3-stufige Richtungs-UX in `#collections-manage-dialog` mit serverabhängigem Abruf (`Emby-/Plex-/Jellyfin-/Server-Sammlungen abrufen…`), Pending-Zähler (`An Emby senden (N)` vs. `✓ Vollständig synchronisiert`) und 1-Satz-Richtungserklärung; schlüssiges `Schließen` bei `0` gewählten Importen + `emby_id`-Umbiege-Warnung in `#collections-import-dialog`; geführter Emby-Block (`http://` blendet TLS-Checkbox aus & setzt sie zurück, Auto-Stammpfad-Erkennung ohne Überschreib-Risiko und ohne Mutation von `currentSettings`, `<details>`-Alltags-Wegweiser); umgebungs- & zieltypbewusste Labels auf „Speicher & Sync“ inkl. Web-Ordner-Browser in `.nas-guided-setup`, NAS-Karten, Import-Quellen & `bindBrowse()` statt `alert()`; 5-Theme-WCAG-AA-Kontrast & synchrones Cache-Busting (`?v=152`).

**Einordnung / Priorität:** Mittel bis hoch — senkt die Einstiegshürde für Nutzer ohne Docker-/Netzwerk-Vorwissen deutlich und räumt Fachjargon sowie historisch gewachsene Mac-Beschriftungen im NAS-/Container-Betrieb auf.

**Beobachtete Schmerzpunkte im Live-Betrieb:**
1. **Verwechselbare Aktionen in „Sammlungen verwalten“ (`#collections-manage-dialog`):** *„Jetzt mit Emby abgleichen“* und *„Aus Emby importieren…“* stehen gleichrangig nebeneinander und klingen ohne technisches Vorwissen fast identisch — die Datenrichtung (Medienwerkzeug → Emby vs. Emby → Medienwerkzeug) und wann man welchen Knopf braucht, wird nicht erklärt.
2. **Zu viel Netzwerk-, Docker- & Zertifikats-Jargon im Emby-Block (`#settings-emby-block`):**
   - Hinweise wie *„Nur LAN-/Tailscale-IPs (in Docker zeigt `localhost` auf den Container…)“*, *„In `.env` als `EMBY_API_KEY` gespeichert“* und die dauerhaft sichtbare Checkbox *„Selbstsigniertes Zertifikat im Heimnetz akzeptieren“* (obwohl bei `http://` überhaupt kein Zertifikat genutzt wird) setzen Infrastrukturwissen voraus.
   - Die Pfad-Zuordnung (`/media` ↔ `/kino/media`) musste trotz erfolgreichem Verbindungstest noch manuell erkannt und von `/kino/media/Filme` auf den Stamm `/kino/media` gekürzt werden.
3. **Irreführende Mac-/Docker-Altlasten auf der Seite „Einstellungen → Speicher & Sync“:**
   - Trotz aktivem Docker-Betrieb auf dem NAS (`MW_RUNTIME=docker`) sprechen Felder noch von *„Lokal-Pfad (Wurzelverzeichnis auf dem Mac)“* und *„z. B. /Volumes/Kino“*, zeigen lokale Mount-Ziele teils unter verwirrender Typ-Bezeichnung (*„Cloud-Speicher“*) und blenden abstrakte Warnungen (*„Import-Quellen müssen als Volumes im Docker-Container gemountet sein“*) ohne Alltagserklärung oder klickbaren Ordner-Wähler ein.

**Ziel & geplanter Umfang (vor Umsetzung kurze Kreativteam-UX-/Textrunde empfohlen):**
1. **Klare Richtungs-Sprache & Gruppierung im Sammlungs-Dialog:**
   - **Medienwerkzeug → Emby** als klare Hauptaktion mit Mengenangabe aus `emby_pending.json` (löst zugleich Rückkanal-Punkt `W5`), z. B. *„An Emby senden“* / *„Änderungen an Emby übertragen“* (*„Schickt lokale Sammlungen, Beschreibungen und Cover an Emby“*) bzw. ruhiger Status *„Mit Emby aktuell“*.
   - **Emby → Medienwerkzeug** visuell klar als gelegentliche Übernahme abgegrenzt, z. B. *„Bestehende Sammlungen aus Emby holen…“* mit 1-Satz-Erklärung (*„Nur nötig, wenn du direkt in Emby angelegte Sammlungen hierher übernehmen willst“*).
   - **Schlüssiges Schließen im Import-Dialog bei bewusstem „Überspringen“ (`#collections-import-dialog`, `nfo_editor.js:2275-2357`):** Stehen alle Zeilen auf *„Überspringen“* bzw. unmarkiert (`0` aktive Übernahmen), wirkt ein ausgegrauter/reaktionsloser *„Auswahl übernehmen“*-Button nach bewusster Konflikt-Prüfung wie ein Hänger (Live-Handtest 2026-12-18). Bei `0` gewählten Importen soll der primäre Footer-Button stattdessen klar als *„Schließen“* reagieren (oder einen klaren Statushinweis tragen), ohne den Nutzer zum Ausweichen auf `×` oder *„Abbrechen“* zu zwingen; zudem im Konflikt-Text bei bereits gesetzter `emby_id` klar vor dem versehentlichen Umbiegen einer großen Hauptsammlung auf ein kleineres NFO-Duplikat warnen.
2. **Geführte Emby-Einrichtung ohne Technik-Rätsel:**
   - **Automatische Stamm-Pfad-Erkennung beim Verbindungstest:** Gemeinsames Präfix aus `nas_root` + bekannten `sync_categories`-Unterordnern (`/Filme`, `/Serien`, `/Dokus/...`) und Embys `VirtualFolders` (`/kino/media/Filme`, …) automatisch bestimmen (`/media` ↔ `/kino/media`), vorbelegen und nur noch als ruhige Bestätigung anzeigen (*„Bibliotheks-Ordner automatisch erkannt — [Details / Anpassen]“*).
   - **Kontextabhängige Optionen & Alltags-Wegweiser:** Zertifikats-Checkbox bei `http://`-Adressen komplett ausblenden (erst ab `https://` mit Alltagserklärung zeigen); kurze Schritt-für-Schritt-Hilfe *„Wo finde ich Adresse & Schlüssel in Emby?“* statt `.env`-/Container-Theorie; gezielte Klartext-Fehlermeldung nur dann, wenn tatsächlich `localhost` im Container oder eine Internet-IP eingegeben wird.
3. **Entwirrung von „Speicher & Sync“ für NAS-/Docker-Nutzer:**
   - Umgebungsbewusste Beschriftungen (`MW_RUNTIME=docker` vs. lokaler Mac-Start), klare Unterscheidung zwischen lokal eingebundenem NAS-Ordner und echtem Cloud-Speicher (`rclone`), klickbarer Ordner-Browser für erreichbare Container-Pfade statt blindem Pfad-Abtippen sowie kurze `(?)`-Alltagserklärungen statt Roh-Docker-Jargon.

### Aufwand (grob)
Klein bis mittel (überwiegend Frontend-Texte, progressive Ein-/Ausblendung, Auto-Präfix-Matcher auf bereits vorhandenen `VirtualFolders`-Daten + Tests).

---

## 117. Emby-BoxSet-Metadaten-Schutz (`LockData`) für freie Themen-Sammlungen & reihenfolgesicherer Artwork-Ersatz

- [x] **Status:** erledigt (2026-12-19 — umgesetzt im Rahmen der ganzheitlichen Sammlungs-Vereinfachung: `LockData`/`LockedFields`- & `ProviderIds.Tmdb`-Schutz in `_update_boxset_metadata()`, `404`-tolerante Logo-/Thumb-Bereinigung bei entfernter TMDb-ID, deterministischer `Backdrop/0`-Slot-Ersatz in `push_artwork()` sowie `assign_items()` → `push_artwork()`-Reihenfolge im zentralen Reconciler)

**Einordnung / Priorität:** Mittel bis hoch — verhindert, dass Embys Hintergrund-BoxSet-Scraper freie Themen- und Stimmungs-Sammlungen (auch künftige Vorschläge aus `ROADMAP #114`) ungefragt mit zufällig namensähnlichen TMDb-Filmreihen-IDs, fremden `fanart.tv`-Logos, falschen Beschreibungen oder überschriebenen Covern verfälscht; ideal gemeinsam mit den `#113`-Connector-Nachzügen in `ROADMAP #116` umsetzbar.

**Beobachtete Ursachen im Live-Betrieb (`gui/core/emby_connector.py` gegen Emby `4.9.5.0`):**
1. **Ungefragte TMDb-Filmreihen-Zuordnung auf freien Themen-Sammlungen (`_update_boxset_metadata`, Z. 377–390):**
   - Legt das Medienwerkzeug ein Emby-BoxSet ohne `tmdb_collection_id` an, sucht Embys BoxSet-Metadaten-Provider im Hintergrund allein anhand des Sammlungsnamens nach gleichnamigen TMDb-Collections (live beobachtet am 2026-12-17: *„Halloween“* → `ProviderIds.Tmdb = "91361"` [Michael-Myers-Horrorreihe] samt fremdem `fanart.tv`-`Logo` & `Thumb`; *„Parodie“* → `ProviderIds.Tmdb = "108693"` [*National Lampoon's Vacation*] samt fremdem `Logo` & `Thumb`; *„Apokalypse“* → `ProviderIds.Tmdb = "783802"`).
   - Bisher übernimmt `_update_boxset_metadata()` (`gui/core/emby_connector.py` Z. 384–386) bestehende `dto["ProviderIds"]` unverändert, wenn `collection.get("tmdb_collection_id")` leer ist, und setzt weder `LockData` noch `LockedFields`.
2. **Überschreiben eigener Sammlungsbilder & Backdrop-Slot-Ersatz (`push_artwork` / `delete_artwork`, Z. 403–423, 500–522, 652–665, 1253–1255):**
   - Werden einem ungesperrten BoxSet nachträglich Mitglieder mit TMDb-Reihenbezug zugewiesen (live beobachtet bei *Terminator*-Titeln auf BoxSet `17339`), kann Emby ein zuvor gesetztes `Primary`-Cover durch ein externes TMDb-URL-Poster ersetzen.
   - Zudem ersetzt `POST /emby/Items/{emby_id}/Images/Backdrop` ohne vorheriges Abräumen von `Backdrop/0` (`DELETE .../Images/Backdrop/0`) nicht in jedem Fall deterministisch den bestehenden ersten Hintergrund-Slot bzw. lässt fremde Auto-Scraper-Bildtypen (`Logo`, `Thumb`) stehen.

**Ziel & geplante Umsetzung (`gui/core/emby_connector.py`, ggf. kleines Provenienz-Flag in `gui/core/collections.py`):**
1. **Profilabhängiger `LockData`- & `ProviderIds`-Schutz in `_update_boxset_metadata()` sowie sofort bei BoxSet-Erstanlage (`_ensure_boxset` / `_run_with_404_rebind`, Z. 363–375, 654, 1141, 1253):**
   - **Freie Themen-Sammlung (`tmdb_collection_id` ist `None`/leer):** Bereits unmittelbar nach `POST /emby/Collections` in `_ensure_boxset()` sowie in `_update_boxset_metadata()` gezielt nur einen unerwünschten `"Tmdb"`-Schlüssel (case-insensitiv) aus `dto["ProviderIds"]` entfernen (andere Provider-IDs erhalten), `dto["LockData"] = True` setzen und `"Name"` sowie `"Overview"` duplikatfrei in `dto["LockedFields"]` ergänzen (bestehende andere `LockedFields` wie `"Genres"`/`"Tags"` strikt erhalten). Fremde auto-gescrapte `Logo`-/`Thumb`-Bilder nur genau dann (`404`-tolerant) abräumen, wenn dabei tatsächlich eine unerwünschte `ProviderIds["Tmdb"]` bereinigt wurde — damit manuell in Emby gepflegte Logos und künftige `#110`-`clearlogo.png`-Uploads unangetastet bleiben.
   - **Echte TMDb-Filmreihe (`tmdb_collection_id` gesetzt):** `dto["ProviderIds"]["Tmdb"] = str(tmdb_collection_id)` pflegen; wird eine freie Sammlung nachträglich mit einer `tmdb_collection_id` verknüpft, nur vom Medienwerkzeug selbst gesetzte `"Name"`/`"Overview"`-Sperren (über ein leichtgewichtiges Sync-Provenienz-Flag im Profil bzw. nicht-destruktive `LockedFields`-Prüfung; `LockData` nie auf `False` setzen, solange noch andere `LockedFields` aktiv sind) wieder öffnen.
2. **Deterministischer Bild-Ersatz & Reihenfolge-Invariante:**
   - In `push_artwork()` vor dem Hochladen eines neuen `backdrop` vorhandene `Backdrop`-Slots anhand von `BackdropImageTags` (bzw. `Primary` beim Ersetzen externer URL-Bilder) `404`-tolerant abräumen, damit das lokale JPEG garantiert allein/führend auf Slot `0` landet.
   - Reihenfolge-Invariante `assign_items() -> push_artwork()` in `sync_collection()` (Z. 500–514) durch Tests absichern und beim Abarbeiten nachgereichter `assign_item`-Einträge (`_process_pending_entry`, Z. 652–665) zusammen mit dem sofortigen `LockData`-Schutz aus Punkt 1 sicherstellen, dass lokales Sammlungs-Artwork niemals durch nachrückende Mitglieder überschrieben wird.

### Aufwand (grob)
Klein (`gui/core/emby_connector.py`, optional 1 Feld in `gui/core/collections.py` + `unittest`-Regressionstests in `tests/test_roadmap_113_e1_emby_connector.py`).

---

## 118. Automatischer Hintergrund-Abgleich neuer Emby-Sammlungen beim Start

- [x] **Status:** erledigt (2026-12-19 — umgesetzt als Ein-Kern-Zwei-Wege-Reconciler mit `last_synced`-Baseline, Fingerprint-gesichertem `.nfo`/`tvshow.nfo`-Backfill, koaleszierendem Hintergrund-Nachlauf `emby_auto_sync`, 1-Klick-Konfliktkarten in `#collections-manage-dialog` unter Rückbau von `#collections-import-dialog` sowie Modul-Entflechtung `nfo_editor.js` → `collections_ui.js`)

**Einordnung / Priorität:** Mittel — Komfort-Abrundung für die Emby-Sammlungs-Anbindung (`#113`), damit direkt in Emby neu angelegte Sammlungen ohne manuellen Klick auf „Aus Emby importieren…“ im Medienwerkzeug zur Verfügung stehen.

**Problem:**
Aktuell müssen direkt in Emby angelegte Sammlungen (`BoxSet`) manuell über `#collections-import-dialog` („Aus Emby importieren…“) abgeholt werden. Legt man in Emby am Fernseher oder im Web-UI eine neue Sammlung an, fehlt sie beim nächsten Öffnen des Medienwerkzeugs noch in den lokalen Sammlungs-Profilen und Vorschlags-Chips.

**Ziel & Sicherheitsleitplanken:**
1. **Nicht-blockierender Hintergrund-Abgleich (mit Cooldown/TTL):** Beim App-Start (bzw. gedrosselt beim ersten Laden des Sammlungs-Pickers, sofern Emby aktiviert ist) im Hintergrund `preview_import()` abfragen, ohne den Seitenaufbau zu verzögern oder bei schlafendem/unerreichbarem Emby Fehlermeldungen aufzudrängen.
2. **Kein stilles Überschreiben lokaler Änderungen (Besitzregel):** Automatisch übernommen werden ausschließlich eindeutig **neue** Emby-Sammlungen (`status == "new"`), sofern für deren `emby_id` kein offener Löschauftrag (`delete_collection` in `data/emby_pending.json`) und kein lokales Lösch-Tombstone vorliegt. Lokale Profile mit `sync_state == "pending"`, lokale `match_tags`/`match_terms`-Zuordnungen sowie Namenskonflikte (`status == "conflict"`) bleiben unangetastet (Konflikte werden lediglich ruhig im Verwaltungs-Dialog markiert).
3. **Einstellungs-Schalter:** Optional in den Emby-Einstellungen (`#settings-emby-block`, vgl. `#116`) ein-/ausschaltbar (`emby_auto_import_on_start`, Default aktiv bei eingerichtetem Emby).
4. **Verzögerter Hintergrund-Nachlauf nach Dateitransfer & Vorab-Drain vor `preview_import()` (Vermeidung von Schein-Namenskonflikten, Live-Befund 2026-12-18):**
   - Unmittelbar nach dem NAS-Kopieren (`sync_media_item_with_emby_safe()`, `gui/core/emby_connector.py:1085-1134`) ist ein neuer Film in Emby oft noch im Bibliotheks-Scan (`resolve_item(...) -> None` → `emby_pending` mit *„Titel in Emby noch nicht indexiert“*, lokales Profil bleibt bei `emby_id: None`), während Emby wenige Sekunden später über `<set>` in der `.nfo` bereits eigenständig ein gleichnamiges BoxSet anlegt — was im Import-Preview (`emby_connector.py:891-895`) bisher rote Schein-`Namenskonflikte` erzeugte.
   - Offene `emby_pending`-Einträge daher einerseits nach kurzem Cooldown (~20–30 s nach Transfer-Ende, gedrosselt/nicht-blockierend) automatisch im Hintergrund abarbeiten und andererseits vor `preview_import()` best-effort nachreichen, sodass frisch angelegte lokale Sammlungen ihre `emby_id` sauber binden, bevor der Import-Vergleich läuft.
5. **Erkennung von direkt in Emby umbenannten verknüpften BoxSets (`emby_id`-Namensdrift, Live-Befund 2026-12-18 an BoxSet `17347`/`17486`):**
   - Wird ein bereits per `emby_id` verknüpftes BoxSet direkt in Emby umbenannt (inkl. Embys `LockedFields: ['Name', ...]`), schreibt das Medienwerkzeug bei folgenden Filmen ohne Rückmeldung noch den alten lokalen Namen in `<set>`, woraus Emby ein zweites Mini-BoxSet-Duplikat anlegt.
   - Beim Abgleich (`sync_all()` / `preview_import()`) daher prüfen, ob `boxset["Name"]` eines bereits per `emby_id` verknüpften Profils vom lokalen Profilnamen abweicht, und dem Nutzer eine klare 1-Klick-Auflösung anbieten (*„Name aus Emby übernehmen inkl. `.nfo`-Umschreibung“* vs. *„Lokalen Namen in Emby durchsetzen“*), statt still auseinanderzulaufen.

### Aufwand (grob)
Klein bis mittel (Hintergrund-Sync-Helfer mit TTL & Lösch-Tombstone-Schutz in `gui/core/emby_connector.py` + dezenter Statushinweis & Einstellungsschalter + Tests).

---

## 119. Selbsterklärender Sammlungs-Picker, 1-Klick-Film-Beispiele & erweiterte Schlagwort-Vorschlagsquellen

- [x] **Status (Picker-UX, Beispiel-Filme & lokale Nachbar-/Beschreibungs-Stufe — umgesetzt 2026-12-18):**
  - **Backend (E1):** Katalog-Trennung `dystopia` (`Dystopie`) vs. `apocalypse` (`Apokalypse`/`Endzeit`) sowie Ergänzung `disaster movie` (`Katastrophenfilm`) in `gui/core/collection_matcher.py` ohne JSON-Migration; beidseitige Bindestrich-/Leerzeichen-Faltung für Genres (`_fold_genre_key`); additive Regel-Vorschläge aus Beschreibung & bereits gewählten Schlagwörtern (`description`, `selected_tags`, `suggested_word_terms`) in `POST /api/collections/suggest-rules` (rein lokal, `0` TMDb-Calls); gehärteter On-Demand-Endpunkt `GET /api/collections/keywords/preview` (`discover/movie`, `language=de-DE`, exakter `casefold`-Match, `15/min`-Rate-Limit, Prozess-TTL-Cache `128`/`3600 s`, v3/v4-Secret-Maskierung).
  - **Frontend (E2):** Einzeilige Picker-Kopfzeile (`.mw-collections-header-actions`), persistente Feldhilfe (`aria-describedby`), Fokus-sicherer `▾`-Combobox-Toggle und bis zu `3` `Thema:`-Impuls-Chips (`.mw-collection-impulse-chip`, `0` `POST`s, `focusTag`-Fokus); On-Demand-Aufklappung `Beispiel-Filme ▾` im 4-Stufen-Dialog und in den Regel-Editor-Suchtreffern mit 4 Zuständen, Cache & `Escape`/`cancel`-Schutz; Alltagssprache-Labels, Englisch-/Komma-Tipp sowie geprüfte TMDb-/Google-Suchlinks; Bindestrich-tolerante Genre-Deduplizierung in `parseGenresInput`; 5-Theme-WCAG-AA-Kontrast (`>= 4,5:1` inkl. `:hover`), synchrones Cache-Busting (`?v=150`).
- [ ] **Status (Spätere Ausbaustufen — offen):**
  1. **Automatische Referenzfilm-Auflösung aus Beschreibungstexten:** Im Freitext genannte Beispieltitel (z. B. *„wie Crank oder Bullet Train“*) optional gegen TMDb auflösen und deren gemeinsame Kern-Schlagwörter als Vorschlag anbieten.
  2. **Kontextabhängige Serien-Beispiele (`discover/tv`, Richtungsentscheidung `A1`):** Neben dem aktuellen Film-only-Querschnitt (`discover/movie`) im Serien-Kontext optional populäre Serien-Beispiele zu einem TMDb-Schlagwort laden.
  3. **Unscharfe Duplikat-Namenswarnung beim Neuanlegen:** Ruhiger Hinweis im Neu-Dialog bei sehr ähnlichen bestehenden Sammlungsnamen (z. B. *„Zug“* vs. *„Züge“*), ohne freie Sonderzeichen-Namen einzuschränken.
  4. **Berücksichtigung des `Dystopie`/`Apokalypse`-Splits bei späteren Emby-Import-Heuristiken:** Bei künftiger automatischer Regel-Vorbelegung importierter Emby-Sammlungen die getrennten Themen `dystopia` und `apocalypse` gezielt respektieren.

---

## 120. Kleinere Technik- & Test-Hygiene-Nachzüge (Profil-Lock im Inbox-Fuzzy-Fallback & macOS-Temp-Symlink)

- [x] **Status:** erledigt (2026-12-20 — beide Hygiene-Nachzüge umgesetzt: Punkt 1 Profil-Lock & `resolve_confined_profile_path` im Inbox-Fuzzy-Fallback `_scan_inbox_suggestions` in `gui/api/project_api.py` in `#121 E1` nachgezogen; Punkt 2 `os.path.realpath` in `tests/test_roadmap_113_e1_emby_connector.py` am 2026-12-19 erledigt)

**Einordnung / Priorität:** Niedrig — zwei kleine, im Zuge von `#115`/`#116` beobachtete Hygiene-Nachzüge ohne akute Störung im Produktivbetrieb.

**Beobachtungen & geplante Nachzüge:**
1. [x] erledigt (2026-12-20) — **`gui/api/project_api.py` (`_scan_inbox_suggestions`, ab Z. 2022):** Direkter Profil-JSON-Read im älteren Inbox-Fuzzy-Fallback nutzt nun `profiles_lock` & `resolve_confined_profile_path` analog zur Härtung aus `ROADMAP #115`.
2. [x] erledigt (2026-12-19) — **`tests/test_roadmap_113_e1_emby_connector.py` (`_BaseEmbyTestCase.setUp`, Z. 61):** `os.path.realpath(self.temp_dir.name)` nutzen, damit Pfadvergleiche auf macOS auch ohne gesetztes `TMPDIR=/private/tmp` (`/var` → `/private/var`-Symlink) direkt grün laufen.

### Aufwand (grob)
Sehr klein (2 punktuelle Anpassungen + bestehende Tests verifizieren).

---

## 121. Struktur- & Datenmodell-Bereinigung für „Einstellungen → Speicher & Sync“, `storage_targets`-Konsolidierung & Onboarding-Altlasten

- [x] **Status:** erledigt (2026-12-20 — ganzheitliche Neugestaltung der Einstellungsseite & hürdenfreie Ordner-Auswahl in 3 Etappen: **E1 Backend** mit Cross-Site- & Pfad-Confinement-Härtung, deterministischer `classify_storage_target`-Normalisierung + Rollback-sicherer Alt-Feld-Spiegelung, `.dockerignore`-Hygiene & gefilterter Docker-Mount-Erkennung `GET /api/system/mounted-roots`; **E2 UX-Architektur** mit 4 Alltags-Reitern, `hidden="until-found"`-Tab-Router, Mac-/Docker-Entrümpelung, Geisterfeld-Entfernung & atomarem Zwei-Klassen-Speichern ohne `alert()`; **E3 Ordnerlandkarte & Abschluss** mit 3-Zonen-Ordnerlandkarte inkl. 1-Klick-Laufwerkskarten & Emby-`↔`-Pfadbrücke, aufgewertetem `#modal-folder-picker` (`z-index: 1000010`, Brotkrümeln & `<details>`-Manuelleingabe), Docker-Onboarding-Ordnerwählern & `type: "nas"`-Fix, deklarativer Entschlackung der Speicherziel-/Kategorien-Renderer um `>= 350` Zeilen, 5-Theme-WCAG-AA-Kontrastnachweis & synchronem `?v=156`)

**Einordnung / Priorität:** Mittel — bereinigt eine gewachsene Doppelhaltung im Einstellungs-Datenmodell und einen Klassifikationsfehler in `renderStorageTargets()`, durch den das Onboarding-Standardziel `id: "nas"` ohne explizites `type`-Feld als Cloud-/rclone-Karte statt als NAS-/Ordner-Ziel gerendert wurde.

**Beobachtungen & drei zu bereinigende Schichten:**
1. **Datenmodell & Onboarding-Selbstheilung (`gui/static/app.js:1064–1074`, `gui/core/persistence.py:145–207, 540–573`):** `btn-onboarding-next-4` speichert `storage_targets[0]` (`id: "nas"`, `name: "NAS Server"`, `root_path: "/media"`) bisher ohne `type: "nas"`; daneben existieren parallele Legacy-Felder (`nas_root`, `pcloud_dir` neben `storage_targets[*].root_path` sowie `nas_sub`, `pcloud_remote` neben `sync_categories[*].targets`). Beim Laden/Speichern deterministisch normalisieren (`id == "nas"` ohne expliziten Cloud-Typ → `type = "nas"`, `id == "pcloud"` → `type = "pcloud"`) und redundante Doppelhaltung abbauen.
2. **Einheitliche Ziel-Klassifikation über Frontend & Backend (`app.js`, `cleanup.py`, `transfers.py`, `emby_connector.py`, `onboarding_api.py`, `system_api.py`):** In `renderStorageTargets()` (`gui/static/app.js:8335, 8397, 8419, 8465, 8512`) führte reines `target.type === "nas"` bei fehlendem `type` dazu, dass die `NAS Server`-Karte (`id: "nas"`) fälschlich als *„Cloud via rclone“* mit gesperrter Lupe (`browseBtn.disabled = true`) und ohne `.nas-guided-setup` / *„NAS-Verbindung prüfen“* erschien — eine einzige zentrale Helfer-Regel für NAS-/Ordner-Ziel vs. Cloud-/rclone-Ziel durchziehen.
3. **Strukturelle Entschlackung von `renderStorageTargets()` (`gui/static/app.js:8196–8908`):** Den ~700-zeiligen imperativen Karten-Renderer aufräumen (keine Mac-/SMB-Mounting-Felder unter Docker oder auf Cloud-Karten mitschleppen, klare Trennung zwischen App-/Container-Ordner, Mac-SMB-Mount und `rclone`-Remote, Inline-Styles in Theme-CSS überführen).

### Aufwand (grob)
Mittel (2 Etappen: Backend-Normalisierung & Tests + Frontend-Karten-Renderer & Theme-CSS).

---

## 122. Onboarding-Assistent (Ersteinrichtung) sprachlich & nutzerorientiert glattziehen

- [ ] **Status:** Offen

**Einordnung / Priorität:** Mittel — während die technischen Docker-Ordnerwähler (`#btn-onboarding-browse-nas/-inbox/-outbox`, `z-index: 1000010`), das Ausblenden der Mac-SMB-Felder unter Docker und das saubere `type: "nas"`-Speichern ohne Überschreiben bestehender Ziele bereits in `ROADMAP #121` nachgezogen wurden, spricht der 7-stufige Ersteinrichtungs-Assistent (`#onboarding-wizard-overlay`, `gui/static/index.html:51–288` & `gui/static/app.js:1000–1553, 1649–1695`) noch die alte, techniklastige Sprache vor der Einstellungs-Neugestaltung.

**Beobachtungen & geplante Glättungen:**
1. **Alltagssprache & konsistentes 2-Zonen-Mentalmodell analog `#121` (`gui/static/index.html:72–266`, `gui/static/app.js:1359, 1674, 1681–1691`, `gui/api/onboarding_api.py:110–119`):**
   - Technische Begriffe wie *„Flask-Server im lokalen Netzwerk“* (Schritt 2), *„TMDB API-Key (v3 auth)“* (Schritt 3), *„Medien-Root im Container:“* / *„Medien-Root prüfen“*, der rohe Variablenname *„Bitte Einhängepfad (nasRoot) ausfüllen.“* (`app.js:1359`) und die *„Medien-Root“*-Prüftexte in `onboarding_api.py:110–119` (Schritt 4 im Docker-Modus) sowie *„Inbox- & Outbox-Pfade — wo fertig transkodierte Medien abgelegt werden“* (Schritt 5) auf dieselben klaren Alltagsbegriffe wie in den neuen Einstellungen umstellen (*1. Wo arbeitet das Medienwerkzeug?* vs. *2. Wo liegen deine fertigen Filme & Serien?*).
   - **Tooltip-Selektor-Bug beheben (`gui/static/app.js:1681`):** `document.querySelector(".tooltip-box")` trifft im Docker-Modus den ersten Tooltip im Dokument (Telemetrie-Hinweis in Schritt 1, `index.html:90`) statt des Einhängepfad-Tooltips in Schritt 4 (`index.html:186`).
2. **Umgebungsbewusste Platzhalter & 1-Klick-Laufwerksvorschläge (`gui/static/index.html:90, 218, 225`, `gui/static/app.js:1685–1695`):**
   - Mac-spezifische Texte und Platzhalter (*„Systemversion (Mac)“* in Schritt 1 sowie `z.B. /Users/username/Downloads/Medien Input` / `Medien Output` in Schritt 5) im Docker-/NAS-Betrieb umgebungsbewusst anpassen.
   - Die aus `GET /api/system/mounted-roots` geladenen Container-Laufwerke in Schritt 4 & 5 analog zur neuen Einstellungsseite als direkte 1-Klick-Vorschlagskarten anbieten, statt nur Vorbelegungstexte (`/media/Input`, `/media/Output`) einzutragen.
3. **Ruhige Inline-Rückmeldungen statt blockierender Browser-Popups & klarer Medienserver-Übergang (`gui/static/app.js:1070, 1113, 1117, 1150, 1154, 1232, 1236, 1252, 1272, 1276, 1309, 1313, 1316, 1324, 1336, 1340`):**
   - Blockierende `window.alert()`- und `window.confirm()`-Aufrufe über alle 7 Schritte durch ruhige Inline-Statusbanner (`role="alert"` / `aria-live="polite"`) bzw. ein natives `<dialog>` für *„Neu starten“* (`#btn-onboarding-reset`, Z. `1070`) und *„Überspringen für Experten“* (`#btn-onboarding-skip`, Z. `1324`) ersetzen (inkl. konsistenter Button-Beschriftung *„Onboarding abschließen“* im `finally`-Pfad bei Z. `1316`).
   - Schritt-Reihenfolge & Medienserver-Auswahl abrunden: Prüfen, ob Arbeitsordner vor dem Bibliotheksziel abgefragt werden sollten, und bei Auswahl von `Emby` in Schritt 5 transparent erklären (oder optional direkt anbieten), wo die Live-Verbindung unter *Einstellungen → Dienste & Verbindungen* eingerichtet wird.

### Aufwand (grob)
Klein bis mittel (Frontend-/Text- & UX-Polishing in `index.html`, `app.js`, CSS & Prüftexten in `onboarding_api.py` ohne Backend-Datenmodell-Änderung).

---

## 123. Staffel-Raster-Editor für Folgen-Bilder bereits archivierter NAS-/Emby-Serien (NFO-Agent / Bibliothek pflegen)

- [ ] **Status:** offen

**Einordnung / Priorität:** Mittel — Wiederverwendung des `16:9`-Staffel-Rasters aus `ROADMAP #93` Stufe 2 Kette 1 für **bereits auf dem NAS / in Emby liegende Serien** ohne erneuten Inbox-Import.

**Ziel & geplante Bausteine:**
1. **`16:9`-Staffel-Raster in „Bibliothek pflegen“ / NFO-Agent:** Vorhandene oder fehlende `<Folge>-thumb.jpg` je Staffel gesammelt anzeigen, mit 1-Klick-`↻ Andere Szene` (`scene_offset 0..4`), eigenem Bild-Upload (`<= 15 MB`), `↺ Standard` und Sammel-Wechsel `↻ Alle Video-Szenen wechseln` (max. 2 parallele Extraktionen).
2. **Sicheres Schreiben & Emby-Refresh:** Pfad-Confinement & Symlink-Abwehr unter den Bibliotheks-Wurzeln (`nas_root` / `storage_targets`), atomares Schreiben ohne Überschreiben unberührter Folgenbilder und gezielter Emby-Refresh.

### Aufwand (grob)
Klein bis mittel (1–2 Gate-A2-Etappen).

---

## 124. Serien-Assistent: Sichtbare Artwork-Vorauswahl, Bild-Fallback ohne Durchklicken & Vorschau aller vorhandenen NAS-Hintergrundbilder

- [x] **Status:** erledigt (2026-12-23 — Ansatz A umgesetzt: sichtbare Kandidaten-Vorauswahl inkl. Doku-Multi-Backdrop & `next-scene`-Sync + `#mw-sw-artwork-summary` in `gui/static/js/series_wizard.js`, `apply_series_auto_artwork_fallback()` in `gui/mw_metadata.py`/`gui/workers/processor.py` für Nicht-TMDb/TVDB-Serien & übersprungenen Schritt 4 unter Bestandsschutz sowie `existing_artwork.backdrops` & `/api/series/existing-artwork?role=backdrop&index=<0..N-1>` unter Symlink-/Confinement-Schranken in `gui/api/search_api.py`, `API.md` & `?v=160`)

**Einordnung / Priorität:** Mittel bis hoch — zwei direkte Handtest-/Alltags-Befunde von Alex nach dem Live-Gang des Serien-Assistenten (`2026-12-23`):
1. Öffnet man Schritt 4 (*Serien-Artwork*) bei einer neuen Serie oder neuen Staffel (ohne bestehendes NAS-Bild), ist in keinem der Reiter (*Serien-Poster*, *Staffel-Poster*, *Hintergrundbild*, *Logo*) ein Bild sichtbar vorausgewählt, und bei Nicht-TMDb/TVDB-Quellen landen ohne manuelles Durchklicken tatsächlich keine Haupt-Serienbilder im Zielordner.
2. Liegen bei einer Bestandsserie bereits mehrere Hintergrundbilder auf dem NAS (`fanart.jpg`, `fanart-1.jpg`, …), zeigt der Reiter *Hintergrundbild (16:9)* aktuell nur das erste Bild mit dem Textzusatz `(+1)` statt alle vorhandenen NAS-Hintergrundbilder sichtbar darzustellen.

**Beobachtete Ursachen im Ist-Code (`gui/static/js/series_wizard.js`, `gui/mw_metadata.py`, `gui/api/search_api.py`):**
1. **Keine sichtbare Vorauswahl im Artwork-Raster (`gui/static/js/series_wizard.js:312, 490–492, 720–727, 747–749, 836–878`):**
   - Im Gegensatz zum Film-/Doku-Assistenten (`gui/static/js/film_wizard.js:3651–3672`), der nach `/api/artwork/candidates` automatisch den ersten Kandidaten (`validItems[0]` bzw. bei Dokus mit `artworkRecommendedBackdropCount >= 2` die ersten `2` Hintergrundbilder) als sichtbare Vorauswahl (`✓` / blauer Auswahlrahmen) setzt, belässt `series_wizard.js` Rollen ohne NAS-Bestand auf `{ mode: "auto" }` (bzw. `{ mode: "auto", items: [] }` bei `backdrop`).
   - Dadurch ist im Raster keine Kachel markiert, beim Hintergrundbild steht *„Ausgewählt: 0 / 10“*, und für den Nutzer ist nicht erkennbar, ob überhaupt ein Bild übernommen wird oder welches.
2. **Echte Bild-Lücke ohne manuelles Durchklicken bei Nicht-TMDb/TVDB-Quellen & Stepper-Direktsprung (`gui/mw_metadata.py:1788–1793, 3432–3563`):**
   - Während `season_posters` (`apply_season_poster_overrides`, `gui/mw_metadata.py:2002–2165`, `auto`-Zweig `2074–2160`) sowie `episode_thumbs` (Online-Still-Download in `generate_episode_nfo`, `gui/mw_metadata.py:4074–4080, 4145–4152`, plus lokaler `ffmpeg`-Video-Szenen-Fallback in `_apply_episode_thumb_or_fallback`, `gui/workers/processor.py:68–117`) im Auto-Pfad bereits automatisch Bilder erzeugen, überspringt `apply_series_artwork_overrides` (`gui/mw_metadata.py:1788–1793`) `mode == "auto"` für `poster`, `backdrop` und `logo` vollständig.
   - `_generate_tvshow_nfo_core` (`gui/mw_metadata.py:3432–3563`) lädt Standard-Serienbilder jedoch ausschließlich für `tmdb_tv`, `tmdb_tv_en` und `tvdb` — bei den übrigen unterstützten Providern `mediathek`, `fernsehserien`, `tvmaze`, `manual` sowie im Alt-Pfad `ytdlp`/`youtube`/`ytdlp_movie` (typisch bei Doku-Serien) liefert es `{"poster": False, "fanart": False}` zurück. Obwohl `/api/artwork/candidates` dort bereits lokale Datei-Cover (`sidecar_files` / `attached_pic`, `gui/mw_metadata.py:6413–6433`) sowie `ffmpeg`-Video-Szenen und `2:3`-Dual-Poster (`gui/mw_metadata.py:6500–6545`) bereitstellt, landen ohne manuelles Anklicken jedes Reiters (oder beim direkten Stepper-Sprung von Schritt 3 zu Schritt 5) weder `poster.jpg` noch `fanart.jpg` im Serienordner. (Hinzu kommt: `findCounterpartHit` in `gui/static/js/series_wizard.js:138–151` paart bisher nur `tvdb` ↔ `tmdb_tv`/`tmdb_tv_en`, und `_resolve_mediathek_artwork_source_urls` / `resolve_doku_artwork_candidates` in `gui/mw_metadata.py:6181, 6361` lösen Senderbilder bisher nur für `mediathek_item:*` statt für Serien-`url_mediathek:*` auf.)
3. **Nur einzelnes NAS-Hintergrundbild statt aller vorhandenen Backdrops sichtbar (`gui/api/search_api.py:909–921, 949–955, 1374–1384`, `gui/static/js/series_wizard.js:567–577, 845–846, 871–872`):**
   - `GET /api/series/detect` (`gui/api/search_api.py:909–921, 949–955`) zählt zwar alle vorhandenen Hintergrundbilder im Serienordner (`backdrop_count: len(bd_seen)` über `val.get_series_backdrop_names()` und `mw_metadata._NUMBERED_BACKDROP_RE`, z. B. `fanart.jpg`, `fanart-1.jpg`, …), gibt unter `existing_artwork.backdrop` aber nur einen einzigen Dateinamen zurück (keine geordnete Dateiliste).
   - `GET /api/series/existing-artwork?role=backdrop` (`gui/api/search_api.py:1374–1384`) besitzt keinen `index`-Parameter und liefert daher stets nur das erste gefundene Hintergrundbild aus.
   - Im Reiter *Hintergrundbild (16:9)* (`gui/static/js/series_wizard.js:567–577, 845–846, 871–872`) erscheint deshalb nur eine einzige `✓ Aktuell auf NAS`-Kachel mit `(+1)`/`(+N)`-Hinweis, während zweite und weitere auf dem NAS liegende Hintergrundbilder nicht begutachtet werden können.

**Ziel & geplante Umsetzung:**
1. **Sichtbare Kandidaten-Vorauswahl in Schritt 4 analog zum Film-/Doku-Assistenten (`gui/static/js/series_wizard.js`):**
   - Sobald `/api/artwork/candidates` geladen wird und für eine Rolle noch kein NAS-Bestandsbild (`keep`) existiert und der Nutzer noch nicht bewusst *„Kein neues Bild laden“* (`none`) oder ein eigenes Bild gewählt hat (`!explicit`), automatisch den ersten verfügbaren Kandidaten (`cands[0]`; bei Doku-Serien-Hintergrundbildern mit `recommended_backdrop_count >= 2` optional die ersten `2` Szenen/Bilder) sichtbar vorauswählen — für *Serien-Poster*, *Hintergrundbild*, *Logo* und für aktiv zugeordnete Staffeln beim *Staffel-Poster* (reine Vergleichs-/Bestandsstaffeln aus dem Staffel-Wechsler bleiben wie bisher unangetastet auf `keep`/`none`).
   - Beim Wechsel über `↻ Andere Video-Szene` unberührte (`!explicit`) Video-Szenen-Vorauswahlen sauber auf den neuen Kandidaten nachführen; *„Kein neues Bild laden“* bleibt als explizite Abwahl jederzeit verfügbar.
   - In Schritt 5 (*Übersicht & Start*) analog zu `#mw-sw-ep-thumbs-summary` eine kurze, klarsprachliche Artwork-Zusammenfassung für Serien-/Staffel-Bilder ergänzen, damit vor dem Start sofort sichtbar ist, welche Bilder behalten, neu geladen oder weggelassen werden.
2. **Backend-Fallback für `mode == "auto"` bei allen unterstützten Serien-Providern & bei übersprungenem Schritt 4 (`gui/mw_metadata.py`, `gui/workers/processor.py`):**
   - Springt der Nutzer per Stepper von Schritt 3 direkt zu Schritt 5 (ohne dass `/api/artwork/candidates` im Browser geöffnet wurde) oder bleibt eine Rolle auf `mode == "auto"`, im Backend für neue Serien ohne vorhandenes `poster`/`fanart` auch bei `mediathek`, `fernsehserien`, `tvmaze`, `manual` sowie `ytdlp`/`youtube`/`ytdlp_movie` einen automatischen Fallback aus lokalen Datei-Covern bzw. `2:3`-/`16:9`-Video-Szene aus der ersten verarbeiteten Folge erzeugen (unter striktem Schutz bestehender NAS-Bilder; optional ergänzt um Senderbild-/TMDb-Quertreffer-Auflösung für Mediathek-/Doku-Serien).
3. **Vorschau aller vorhandenen NAS-Hintergrundbilder im Reiter „Hintergrundbild (16:9)“ (`gui/api/search_api.py`, `gui/static/js/series_wizard.js`):**
   - `GET /api/series/detect` liefert neben `backdrop` und `backdrop_count` abwärtskompatibel die natürlich sortierte Liste `existing_artwork.backdrops` (z. B. `["fanart.jpg", "fanart-1.jpg", ...]`), und `GET /api/series/existing-artwork?role=backdrop&index=<0..N-1>` liefert jedes dieser Bestandsbilder unter denselben Pfad-/Symlink-/Magic-Byte-/CSP-Schranken (`_resolve_confined_existing_artwork_bytes`) einzeln aus.
   - Im Reiter *Hintergrundbild (16:9)* werden sämtliche auf dem NAS vorhandenen Hintergrundbilder als eigene `✓ Aktuell auf NAS`-Vorschaukacheln (`fanart.jpg`, `fanart-1.jpg`, …) nebeneinander dargestellt (inkl. passender Mehrzahl-Beschriftung *„✓ Vorhandene Bilder auf NAS behalten (N)“* und Prüfung, ob einzelne Bestands-Backdrops direkt mit neuen Kandidaten bis `MAX_MULTI_BACKDROPS = 10` kombiniert werden können).

### Aufwand (grob)
Klein bis mittel (Vorauswahl-Logik, Multi-Backdrop-NAS-Kacheln + Schritt-5-Statuszeile in `gui/static/js/series_wizard.js`, `index`-Unterstützung in `gui/api/search_api.py` sowie `mode == "auto"`-Fallback für Nicht-TMDb/TVDB-Serien in `gui/mw_metadata.py`/`gui/workers/processor.py` + Frontend-/Backend-Regressionstests).

---

## 125. H.265-Konvertierung & Größenprognose: Mehrspur-Erhalt (alle Audio-/Untertitelspuren), mehrteilige Stichprobe & „Lohnt sich kaum“-Hinweis

- [x] **Status:** erledigt (2026-12-24 — Ansatz A inkl. frühem Schritt-1-Prefetch umgesetzt: `probe_conversion_streams()`, `attached_pic`-sicheres `.mkv`-Mehrspur-Mapping `-map 0:V:0`/`0:a?`/`0:s?`/`0:t?` samt `mov_text`→`srt`, `-map_metadata 0`/`-map_chapters 0` & `V:0`-Angleichung in `gui/workers/processor.py`; 3-Punkt-Stichprobe `20 % / 50 % / 80 %` mit `35 s`-Budget, VAAPI→`libx265`- & transparentem Verlaufs-Fallback via `estimate_conversion_details()`/`ConversionEstimateRatio` in `gui/core/media.py`; `realpath`/`commonpath`/Symlink-Confinement, Rate Limiting (`20/60 s`) & Parallelitäts-Semaphore (`2`) in `POST /api/estimate-conversion` samt `API.md`; `formatConversionEstimate()` in `gui/static/js/format.js`, früher Schritt-1-Prefetch bei `codecChecked && hasInefficientCodec` & Größenprognose in Schritt 4 (`film_wizard.js`) sowie Schritt 5 (`series_wizard.js`), 5-Theme-WCAG-AA-Kontraste + `forced-colors` in `style.css` und synchrones `?v=161`)

**Einordnung / Priorität:** Mittel bis hoch — Praxisbefund von Alex beim Verarbeiten eines zweisprachigen Blu-ray-Rips (`German.DTS.DL.1080p.BluRay.x264`, `9,16 GB`, Qualitätsstufe `70`, Prognose `9,16 GB → ~8,81 GB (-4 %)` am `2026-12-23`):
1. Bei mehrsprachigen Filmen und Serienfolgen (`DL` / *Dual Language* oder mehrere Untertitelspuren) lässt die aktuelle H.265-Konvertierung die zweite Tonspur sowie zusätzliche Untertitelspuren stillschweigend weg, weil `ffmpeg` ohne explizites Spur-Mapping aufgerufen wird.
2. Die Größenprognose basiert auf einem einzelnen 15-Sekunden-Ausschnitt exakt aus der Filmmitte (oder fällt nach 20 Sekunden still auf globale Historienwerte zurück) und gibt bei minimaler oder negativer Ersparnis noch keinen Hinweis, dass sich das stundenlange Umwandeln kaum lohnt.

**Beobachtete Ursachen im Ist-Code (`gui/core/media.py`, `gui/api/search_api.py`, `gui/workers/processor.py`, `gui/static/js/film_wizard.js`, `gui/static/js/series_wizard.js`):**
1. **Stiller Verlust zweiter Ton- & Untertitelspuren durch fehlendes Stream-Mapping (`gui/core/media.py:122–176, 637–714`, `gui/workers/processor.py:2631–2644, 3739–3752, 4134–4147`):**
   - `build_hevc_ffmpeg_cmd()` (`gui/core/media.py:122–176`) übergibt an `ffmpeg` lediglich `-c:v <encoder>` und `-c:a copy` (Z. `174`), aber weder `-map` noch `-c:s copy`. Obwohl alle drei Produktivpfade in `gui/workers/processor.py` (`2634`, `3742`, `4137`) in den mehrspurfähigen `.mkv`-Container schreiben, übernimmt FFmpeg per Default-Stream-Selection maximal **1 Video-, 1 Audio- und 1 Untertitel-Stream** — weitere Sprachspuren (`DL`), Kommentarspuren, Forced-/Voll-Untertitel und eingebettete Schriftarten gehen verloren.
   - Ein blindes `-map 0` würde allerdings eingebettete Cover-Bilder (`attached_pic`, `mjpeg`/`png` als Video-Stream) durch den HEVC-Encoder bzw. den VAAPI-Filter `-vf format=nv12,hwupload` (`gui/core/media.py:163`) schicken; analog zu `get_video_codec()` (`-select_streams V:0` in `gui/core/media.py:263`, während `gui/workers/processor.py:4121` im Batch-Pfad noch `v:0` nutzt) muss das Video-Mapping gezielt auf echte Videostreams (`0:V:0`) beschränkt werden.
2. **Einzel-Stichprobe aus der Filmmitte, unbemerkter Timeout-Fallback & Audio-Verzerrung (`gui/core/media.py:20–58, 178–240`, `gui/api/search_api.py:331–379`):**
   - `konvertierung_schaetzen()` (`gui/core/media.py:178–240`) testet nur einen einzigen `15.0`-Sekunden-Clip exakt aus der Mitte (`start_sec = max(0.0, duration / 2.0 - 7.5)`, Z. `194, 201`) und skaliert `(size_out / test_dur) * duration` linear auf die Gesamtlänge (Z. `223`). Liegt genau dort eine stark bewegte Action- oder Filmkorn-Szene (oder ein ruhiger Dialog), weicht die Hochrechnung deutlich vom Gesamtschnitt ab; zudem fließt bei `DL`-Dateien ohne Mehrspur-Mapping im 15s-Test nur eine statt aller kopierten Audiospuren ein.
   - Überschreitet der 15s-Testlauf auf langsameren NAS-CPUs (`libx265`) das harte `timeout=20` (Z. `205`), fällt die Funktion still auf `get_historical_ratio(quality, codec)` (Z. `20–58, 240`) zurück, ohne dies in der API-Antwort von `POST /api/estimate-conversion` (`gui/api/search_api.py:331–379`) kenntlich zu machen.
3. **Fehlender „Lohnt sich kaum“-Hinweis, Vorzeichen-Formatfehler bei Vergrößerung & fehlende Serien-Prognose (`gui/static/js/film_wizard.js:1951–2041`, `gui/static/app.js:3171–3179`, `gui/static/js/series_wizard.js:265–268`):**
   - Wird eine Datei durch Re-Encoding voraussichtlich größer (`sizeOut > sizeIn`, in `konvertierung_schaetzen` bis Ratio `1.5` zugelassen, Z. `227`), wird `pct` negativ und `(-${pct}%)` in `gui/static/js/film_wizard.js:1973, 1977` (ebenso `gui/static/app.js:3173, 3178`) rendert doppeltes Minus (`--5%`) in grüner Erfolgsfarbe statt einer Warnung (`+5% — Konvertierung vergrößert die Datei`).
   - Auch bei minimaler Ersparnis (z. B. `< 10 %` wie `-4 %`) bleibt die Anzeige grün, ohne dem Nutzer klar zu signalisieren, dass sich Rechenzeit und Generationsverlust kaum lohnen. Im neuen 5-Schritte-Serien-Assistenten (`gui/static/js/series_wizard.js:265–268`) fehlt in Schritt 5 zudem noch die Größenprognose neben `#mw-sw-quality-slider`.

**Ziel & geplante Umsetzung:**
1. **Verlustfreier Mehrspur-Erhalt in `.mkv` (`gui/core/media.py`, `gui/workers/processor.py`):**
   - `build_hevc_ffmpeg_cmd()` auf explizites, `attached_pic`-sicheres Mapping für Matroska-Ziele umstellen: Hauptvideo `-map 0:V:0` kodieren, sämtliche vorhandenen Tonspuren (`-map 0:a? -c:a copy`), Untertitelspuren (`-map 0:s? -c:s copy`), Schrift-Anhänge (`-map 0:t?`) sowie Kapitel/Sprach-/Forced-Dispositions erhalten (und den Codec-Check in `gui/workers/processor.py:4121` ebenfalls auf `V:0` bzw. `media.get_video_codec()` vereinheitlichen).
2. **Mehrteilige Stichprobe & getrennte Audio-/Video-Hochrechnung (`gui/core/media.py`, `gui/api/search_api.py`):**
   - Statt eines einzelnen Mittel-Clips `2–3` kurze Stichproben über die Laufzeit verteilt messen (z. B. bei `20 % / 50 % / 80 %` je `5 s`, gleiches `~15 s`-Gesamtbudget; bei kurzen Clips `< 60 s` Einzelprobe) oder die per `ffprobe` bekannte Audio-/Untertitel-Größe (`copy`) getrennt von der gemessenen Video-Bitrate hochrechnen — inklusive Flag in der API-Antwort, falls statt Live-Messung nur ein Historien-Fallback genutzt werden konnte.
3. **Ehrliche Vorzeichen-/Warn-Darstellung & Parität im Serien-Assistenten (`gui/static/js/film_wizard.js`, `gui/static/js/series_wizard.js`, `gui/static/style.css`):**
   - Vorzeichen bei `sizeOut >= sizeIn` korrekt als `+X %` formatieren und bei geringer oder negativer Ersparnis (z. B. `< 10 %` Ersparnis oder Vergrößerung) einen ruhigen, alltagssprachlichen Hinweis anzeigen (z. B. *„Kaum Platzersparnis — Original behalten spart Zeit und vermeidet Qualitätsverlust“*, ohne die bewusste Auswahl zu blockieren).
   - Analoge Größenprognose (auf Basis der ersten repräsentativen Folge, wie bereits in `/api/estimate-conversion` über `first_successful_ratio` vorgesehen) auch in Schritt 5 des Serien-Assistenten (`gui/static/js/series_wizard.js`) ergänzen.

### Aufwand (grob)
Klein bis mittel (Stream-Mapping + mehrteilige Schätzlogik in `gui/core/media.py` & `gui/workers/processor.py`, Vorzeichen-/Warnhinweis in `film_wizard.js` + Prognose-Anzeige in `series_wizard.js` inkl. Backend- und Frontend-Regressionstests).

---

## 126. Kinder-/Freigabe-Profile, gestraffter Wizard-Schritt 2 mit Tag-Modal & Emby-Bulk-Tagging

- [x] **Status:** erledigt (2026-12-26 — **E1** Profile `tag_profiles`/`quick_tags`, read-only Emby-Import mit Blacklist-Schutz, additives NFO-`<tag>` & Emby-Tag-Service mit Read-back; **E2** gestraffter Wizard-Schritt 2, Auswahl-Modal `#mw-tags-modal` mit FSK-Vorschlägen & Vormerken, Schritt-4/5-Zusammenfassung & Transfer-Pipeline; **E3** Trockenlauf-Bulk-Werkzeug unter *Bibliothek → Werkzeuge* mit `POST /api/nas/tags-batch/preview` & `/apply`, Pfad-Confinement, Rate-Limiting, `MAX_BATCH_ITEMS = 200`, Sammlungs-Mitglieder-Auflösung, idempotentem add-only Apply ohne `FullRefresh`, `movie.nfo`-Schonung & `tvshow.nfo`-Spiegelung, 5-Theme-WCAG-AA-UI)

**Spätere Ausbaustufen (bewusst nicht im MVP):**
1. **KI-Vorschläge im Auswahl-Modal:** Optionale, rein vorschlagsbasierte Tag-/Freigabe-Hinweise ohne Auto-Anhaken.
2. **Kategorie-/Sammlungs-Regelautomatik:** Regelbasierte Tag-Vergabe nach Kategorie/Sammlung erst nach Praxistest & Ownership-Modell.
3. **Entfernen mit Ownership-Register:** Persistentes Ownership-Register pro Medium/Tag, um fremde/manuelle Emby-Tags vor versehentlicher Löschung zu schützen.
4. **Read-only Sichtbarkeits-Check (*„Was sieht Kind X live in Emby?“*):** Rein lesende Prüf-Ansicht inkl. fehlender FSK und Episoden-FSK.

**Offener Folgepunkt (`scout.md`):**
- Bestehender Endpunkt `/api/nas/fsk-batch/*` schreibt Altersfreigaben bislang nur in lokale `.nfo`-Dateien ohne Emby-API-Abgleich (Emby `4.9.x` ignoriert reine NFO-Änderungen bei Bestandsmedien); eigene Nachrüstung auf Emby-API-Pfad vormerken.

---

## 127. Nachzug zu `#126` (Chancen-Rückkanal & Handtest): Verständlicher Emby-Import-Hinweis, UX-Brücke („Profile & Schnell-Tags verwalten…“), Bulk-Filtertrichter & „Familien-Check / Profil-Lücke“

- [x] **Status:** erledigt (2026-12-26 — E1: Klartext-Import, Additiv-Hinweis, `GET /api/emby/tags` + Autocomplete, Schnell-Tag-Merken & `#modal-tags-manage`; E2: Emby-`Genres` + NFO-Fallback, Emby-only-Confinement, `offset`-Paging, `emby_ids`-Bindung + Checkbox-Abwahl, Filtertrichter, Blockwechsel & `profile_gap` Familien-Check; Tests: `test_roadmap_127_e1_tags_ux.py`, `roadmap_127_e1_tags_ux.test.js`, `test_roadmap_127_e2_filter_and_gap.py`, `roadmap_127_e2_filter_and_gap.test.js`)

**Ausgangslage & Ziel:**
Nach dem Live-Rollout von `ROADMAP #126` (`v162`) bündelt dieses Folge-Item die direkten Alltagshilfen aus dem Handtest und dem Chancen-Rückkanal — insbesondere eine 1-Klick-Verwaltungsbrücke ohne Umweg über die Einstellungen sowie Alex' Wunsch, bestehende gemischte Bibliotheken ohne KI nach klaren, nachvollziehbaren Filtern gezielt zu taggen, ohne eine komplexe Regelsprache oder automatisches Entfernen (Radarr-Falle) einzuführen:

1. **Verständliche Alltags-Hinweise statt Technik-Jargon (Handtest-Fund):**
   - Im Emby-Profil-Import (`gui/api/system_api.py` / `gui/static/js/tags_settings_ui.js`) den technischen Zusatz `(IsTagBlockingModeInclusive=false)` durch klares Alltagsdeutsch ersetzen (z. B. *„Profil ‚…‘ steht in Emby noch nicht auf Whitelist-Modus (‚Erlaube nur Inhalte mit diesen Stichworten‘) und wurde sicherheitshalber übersprungen.“*).
   - Im Bulk-Dialog (`gui/static/js/tags_batch_ui.js`) einen kurzen 1-Satz-Hinweis ergänzen, dass gesetzte Tags nur additiv hinzugefügt werden und eine Rücknahme direkt in Emby erfolgt; außerdem den kosmetischen Restpunkt aus dem End-Review beheben (`runPreview()` soll Längenfehler aus `addFree()` nicht überschreiben).
2. **UX-Brücke „Profile & Schnell-Tags verwalten…“ direkt am Einsatzort (Option A — analog zu „Sammlungen verwalten…“):**
   - Die Emby-gebundene Ersteinrichtung (`#settings-tag-profiles-block` unter *Einstellungen → Dienste & Verbindungen*) bleibt als logischer Stammplatz neben der Emby-Konfiguration erhalten; das Bestands-Bulk-Werkzeug bleibt unter *Bibliothek → Werkzeuge* (`#widget-tags-batch`).
   - Sowohl im **Wizard-Tag-Modal** (`#mw-tags-modal`, `gui/static/js/tags_modal_ui.js`) als auch im **Stapel-Werkzeug** (`#widget-tags-batch` / `#modal-tags-batch-preview`, `gui/static/js/tags_batch_ui.js`) ergänzt ein direkter 1-Klick-Knopf **„Profile & Schnell-Tags verwalten…“** einen gemeinsamen Verwaltungs-Dialog (analog zu *„Sammlungen verwalten…“* / `#collections-manage-dialog`) — ohne doppelte Datenhaltung und ohne im Alltag erst in die Einstellungen wechseln zu müssen.
   - Optional direkt beim Hinzufügen eines freien Tags im Modal/Stapel-Dialog ein Häkchen/Button, um das neue Tag sofort als dauerhaftes Schnell-Tag zu merken.
3. **Bulk-Vorschau & Bestands-Filtertrichter schärfen (Quick Wins mit sofortigem Hebel, ohne KI):**
   - **Checkbox-Abwahl pro Titel + feste Vorschau-Bindung (`emby_ids`):** In der Bulk-Vorschau (`gui/static/js/tags_batch_ui.js`) einzelne Treffer abwählbar machen (`will_add` vorausgewählt, Zähler *„X von Y ausgewählt“*) und die gewählten `emby_ids` an `POST /api/nas/tags-batch/apply` übergeben (`apply_tags_batch()` in `gui/core/tags_batch.py` validiert `emby_ids` samt Scope-Re-Prüfung & `MAX_BATCH_ITEMS` serverseitig bereits; fehlend sind primär die Frontend-Auswahl/-Übergabe sowie UI-Tests für den gebundenen Fluss).
   - **Trichter-Filter & Status-Gruppierung:** Vorschau kombinierbar filtern nach Status (*Wird ergänzt / „Tag fehlt noch“ / Bereits vorhanden / Nicht in Emby / Fehler*), Medientyp (*Film / Serie*), FSK-Stufe (inkl. *„Ohne FSK“*), Titelsuche sowie (sobald `Genres` in `fetch_library_items_with_tags()` mitabgerufen werden) **Genre-Ein- und Ausschluss** (z. B. *nur `Animation`/`Familie`* oder *ohne `Horror`/`Thriller`*).
   - **Erklär-Zähler & ehrliche Obergrenze:** Eigene Zähler für *„Vorgemerkt (über FSK-Grenze)“* und *„Ohne FSK (Emby blockt trotz Tag)“*; bei `> 200` Treffern Gesamtzahl anzeigen (*„200 von N“*) und deterministische Sortierung/Paging bzw. Chunked-Apply prüfen, um Proxy-/Browser-Timeouts zu vermeiden.
4. **„Familien-Check / Profil-Lücke“ für Bestandsbibliotheken („Profil = Regel“):**
   - Statt eines allgemeinen AND/OR-Regel-Builders nutzt die erste Ausbaustufe direkt das Kinderprofil `{tag, max_fsk}` als Regel: Alle pfad-konfinierten Bestandstitel mit **FSK ≤ Profilgrenze, denen das Profil-Tag noch fehlt**, übersichtlich auflisten (nur für Profile mit gesetzter FSK-Grenze; Live-Prüfung vorab, was `OfficialRating` auf Serien-Ebene in Emby `4.9.5.0` liefert) und per 1 Klick in die bestätigte Bulk-Vorschau mit Checkbox-Abwahl übergeben.
   - **Spätere Ausbaustufen (erst nach Praxistest der Profil-Lücke):**
     - Optionaler lokaler Merker *„Für Profil X nicht mehr vorschlagen“* bzw. *„bewusst beim letzten Mal nicht ausgewählt“* (Ausblenden oder optional nach unten sortieren), damit bewusst abgewählte Titel in Folgedurchläufen nicht erneut oben stehen und die offene Liste sauber auf 0 schrumpft.
     - Optionale **KI-Vorschlagsrunde** nur für den unklaren Rest (Titel + Handlung + Genre → begründeter 1-Satz-Vorschlag als eigene Spalte, niemals Auto-Apply; Entscheidung lokal vs. Cloud liegt bei Alex).

### Aufwand (grob)
Klein bis mittel (Teil 1–3: UX-Texte, Verwaltungs-Dialog-Brücke analog *Sammlungen*, Checkbox-Abwahl + `emby_ids`-Bindung & Trichter-Filter inkl. `Genres`; Teil 4: gepagter Profil-Lücken-Scope inkl. Serien-`OfficialRating`-Prüfung).

---

## 128. Stapel-Tagging „Tag im Mittelpunkt“ & gezieltes Entfernen

- [x] **Status:** erledigt (2026-12-27 — **E1 Backend:** `EmbyConnector.remove_item_tags()` mit `POST /emby/Items/{id}/Tags/Delete` & verpflichtendem `TagItems`-Read-back über gemeinsamen `_mutate_item_tags()`-Helfer im `7105`-Zeilen-Budget + No-op in `NullMediaServerConnector`; gezieltes, byte-genaues `<tag>`-Entfernen `tags_remove` in `gui/core/nfo_mutation.py`; neuer Scope `all_categories`, Pre-Slice-Filter `presence_filter` (`all`/`missing`/`present`), `tags_to_remove`, `summary.hidden_missing`/`removable` sowie kombiniertes & reines Entfernen via `remove_emby_ids` mit 1-Tag-Schranke und `profile_gap`-Sperre in `gui/core/tags_batch.py`; `API.md` & `tests/test_roadmap_128_tags_remove_and_centered.py`; **E2 Frontend:** „Tag im Mittelpunkt“-Dialog mit sichtbaren Emby-Tags (`#tags-batch-emby-tags-details`), Standard-Scope `all_categories`, 3-Wege-Filter (`#tags-batch-presence-filter`), kontextabhängigem Auswahlstart ohne Lösch-Falle, getrennten `+`/`−`-Zeilen- und Sammel-Aktionen, dynamischem Apply-Button mit Inline-Entfernen-Bestätigung (`#tags-batch-remove-confirm`), 5-Theme-WCAG-AA-CSS, synchronem `?v=166` & `tests/frontend/roadmap_128_tags_centered_ui.test.js`)

**Ausgangslage & Ziel:**
Nach dem Live-Rollout von `v165` (`ROADMAP #127`) rückt das Stapel-Tagging das gewählte **Tag in den Mittelpunkt**:

1. **Sichtbare Emby-Tags & bibliotheksweiter Scope (`all_categories`):** Alle vorhandenen Emby-Tags auf einen Blick sichtbar und per 1 Klick wählbar; bibliotheksweiter Blick über sämtliche aktiven, konfinierten NAS-Kategorien statt nur einzelner Sammlungen/Kategorien/Ordner.
2. **Pre-Slice-Filter (`presence_filter`):** Vor dem `MAX_BATCH_ITEMS = 200`-Schnitt umschaltbar zwischen *Titel mit diesem Tag* (`present`), *Titel ohne dieses Tag* (`missing`) und *Alle Titel* (`all`), abwärtskompatibel zu `only_missing`.
3. **Sicheres gezieltes Ergänzen & Entfernen ohne Modus-Umschalter:** Gezieltes Entfernen per `remove_emby_ids` streng geschützt durch 1-Tag-Schranke (`len(tags) == 1`), Sperre im `profile_gap`-Familien-Check, verpflichtendes Emby-`TagItems`-Read-back, byte-genaues `tvshow.nfo`-Spiegeln mit `.bak`-Backup (`movie.nfo` unberührt) und (in E2) explizite `+`/`−`-Zeilenaktionen mit Inline-Bestätigung.

### Aufwand (grob)
Klein bis mittel (E1: Emby `Tags/Delete` + Read-back, byte-genaues NFO `tags_remove`, `all_categories`, `presence_filter` & kombiniertes Apply; E2: „Tag im Mittelpunkt“-Dialog, sichtbare Emby-Tags, 3-Wege-Filter, `+`/`−`-Zeilenaktionen & Inline-Bestätigung).

---

## 129. Stapel-Tagging Feinschliff — Vorgemerkt-Schalter, exakte FSK / fremde Einstufungen & dauerhafter Übersprungen-Merker

- [x] **Status:** erledigt (2026-12-28 — **E1 Backend:** Pre-Slice-Filter `only_prebooked` & `fsk_filter` inkl. exakter FSK-Stufen, `unrated` & `other`, Steuerzeichen-bereinigtes `other_rating` + Hinweis, Gesamtzähler `prebooked_total`/`missing_fsk_total`/`other_rating_total`, strikt read-only ladender & atomar + `.bak` schreibender lokaler Übersprungen-Merker `data/tags_batch_skipped.json` unter `tags_batch_skipped_lock` mit Eviction-Policy, `skipped_emby_ids` + Auto-Cleanup in `apply_tags_batch()`, `POST /api/nas/tags-batch/skipped/restore` mit Rate-Limit `15/60s`, `API.md` & `tests/test_roadmap_129_tags_polish_and_skipped.py`; **E2 Frontend:** nativer 1-Klick-Vorgemerkt-Schalter `#tags-batch-count-prebooked` + `#btn-tags-batch-prebooked-filter` mit Pre-Slice-Reload & Geschwister-Confirm-Banner `#tags-batch-pager-confirm`, gegliedertes `<optgroup>`-FSK-Dropdown (`eq:6/12/16/18`, `unrated`, `other`, `missing`), `Andere: …`-Pill & `#btn-tags-batch-fsk-server-search`, transparenter Übersprungen-Merker `#tags-batch-remember-skipped` mit 3-Flag-Schutz & Skip-only-Report, Aufklapp-Ansicht `#tags-batch-skipped-details` + `#tags-batch-skipped-status` mit Einzel-/Sammel-Zurückholen, 5-Theme-WCAG-AA-CSS, synchrones `?v=167` & `tests/frontend/roadmap_129_tags_polish_ui.test.js`)

**Ausgangslage & Ziel:**
Auf Basis des Live-Handtests zu `v166` (`ROADMAP #128`) verfeinert dieses Item drei Alltagsabläufe im Stapel-Tagging:

1. **Unabhängiger „Vorgemerkt“-Schalter inkl. Pre-Slice vor dem 200er-Schnitt:** Gesamtzähler `summary.prebooked_total` über den gesamten Bereich sowie serverseitiger Pre-Slice-Filter `only_prebooked`, frei kombinierbar mit `fsk_filter` (z. B. *Nur Vorgemerkte* + *Nur FSK 16/18*).
2. **Exakte FSK-Stufen & klare Trennung fremder Einstufungen (`PG-13`, `TV-14`, `R`):** Steuerzeichen-bereinigtes `other_rating: bool`, eigene Filterwerte (`eq:0/6/12/16/18`, `unrated`, `other`, `missing`) lokal wie serverseitig (`fsk_filter`), ohne das strikte Ausschlussverhalten im Familien-Check (`profile_gap`) aufzuweichen.
3. **Dauerhafter lokaler Übersprungen-Merker (`data/tags_batch_skipped.json`) & Zurückholen:** Bewusst abgewählte, sichtbare Titel im Ergänzen-Modus (1 Tag) lokal atomar + `.bak` merken (ohne Emby-/NFO-Zugriff), in Folgedurchläufen vor dem 200er-Schnitt ausblenden (`summary.hidden_skipped`), bei späterem Taggen automatisch bereinigen und jederzeit einzeln oder gesammelt über `POST /api/nas/tags-batch/skipped/restore` zurückholen.

### Aufwand (grob)
Klein bis mittel (E1: Backend-Pre-Slice-Filter, `other_rating`, atomare `.bak`-Persistenz, Skip-Apply/Auto-Cleanup & Restore-Endpunkt; E2: Vorgemerkt-Toggle, gegliedertes FSK-Dropdown + Gesamtsuche, sichtbarer Übersprungen-Merker & Aufklapp-Ansicht, 5-Theme-WCAG-AA-CSS & `?v=167`).

---

## 130. Stapel-Tagging Durcharbeits-Fluss — Auto-Weiterladen, Pre-Slice für Genres/Typ/FSK/Tag-Ausschluss & wählbare Blockgröße

- [x] **Status:** erledigt (2026-12-28 — **E1 Backend**: wählbare Blockgröße `page_size` (`50/100/200`), strikt validierte Pre-Slice-Filter `media_type`, `include_genres`, `exclude_genres` & `exclude_tags`, Basis-Listen `available_genres_all`/`available_tags_all` in `gui/core/tags_batch.py`, `API.md` & `tests/test_roadmap_130_tags_flow_filters.py`; **E2 Frontend**: Auto-Weiterladen nach fehlerfreiem Apply mit Filter-Snapshot & In-Try-Auto-Clamp + Geschwister-Weiter-Knopf `#btn-tags-batch-continue-next`, Blockgrößen-Auswahl `#tags-batch-page-size`, Tag-Ausschluss-Filter 1A, einheitlicher Vorfilter-Knopf 2A, 5-Theme-WCAG-AA-CSS, `?v=168` & `tests/frontend/roadmap_130_tags_flow_ui.test.js`)

**Ausgangslage & Ziel:**
Auf Basis des Live-Handtests zu `v167` (`ROADMAP #129`) bündelt dieses Item drei Verbesserungen für das unterbrechungsfreie Durcharbeiten großer Bibliotheken im Stapel-Tagging:

1. **Nahtloses Weiterarbeiten nach „Änderungen anwenden“ (Option A + Fehler-Weiter-Knopf):** Bei fehlerfreiem Apply bleibt das kompakte Ergebnis-Banner sichtbar und der nächste Block lädt automatisch unter Erhalt aller aktiven Filter nach; bei Teilfehlern/NFO-Hinweisen stoppt die Ansicht bewusst mit 1-Klick-Knopf *„Mit dem nächsten Block fortfahren“*.
2. **Pre-Slice-Filter auch für Medientyp, Genres & Tag-Ausschluss („Titel mit diesen Tags ausblenden“):** `media_type`, `include_genres`, `exclude_genres` und `exclude_tags` wirken frei kombinierbar vor dem Block-Schnitt; `available_genres_all` und `available_tags_all` speisen die Filterauswahl über die gesamte Basis-Menge.
3. **Wählbare Blockgröße (`50` / `100` / `200`, Standard `200`):** Flexible Blockgröße pro Durchgang bei unverändertem hartem Schreiblimit `MAX_BATCH_ITEMS = 200`.

### Aufwand (grob)
Klein bis mittel (E1: Backend-Validierung, Pre-Slice-Filter, `available_*_all`, `page_size`, `API.md` & Tests; E2: Auto-Reload-Zustandsmaschine, Geschwister-Weiter-Knopf, Tag-Ausschluss 1A, Vorfilter-Knopf 2A, Blockgrößen-Dropdown, 5-Theme-WCAG-AA-CSS & `?v=168`).

---

## 131. Stapel-Tagging Wizard-Einklappen (Ansatz A) & Blockgröße-Leerraum-Fix

- [x] **Status:** erledigt (2026-12-28 — **Reine Frontend-Änderung:** `#tags-batch-setup-bar` + `#tags-batch-setup-body` in `gui/static/index.html` mit Filterbereich `#tags-batch-filters` direkt darunter und Hinweisen darunter; Auto-Einklappen nach erfolgreicher Vorschau mit Treffern oder aktiven Server-Filtern, Klartext-Zusammenfassung `formatSetupSummary()`, `keepCollapsedWhileBusy`-Flackerschutz, Harte-Invariante gegen leere linke Spalte bei Fehlern/0-Treffern, `page_size`-Confirm-Bereinigung beim Einklappen und Real-Browser-sicherer Fokus-Fallback auf `#btn-tags-batch-setup-toggle` in `gui/static/js/tags_batch_ui.js`; Flex-Basis-Fix `#modal-tags-batch-preview .mw-tb-step > .mw-tb-fld{flex:0 0 auto}`, ID-gescopete `.hidden`-Regel, 5-Theme-WCAG-AA & striktes `forced-colors: active` in `gui/static/style.css`; synchrones `?v=169` & `tests/frontend/roadmap_131_tags_wizard_collapse_ui.test.js`)

**Ausgangslage & Ziel:**
Auf Basis des Live-Handtests zu `v168` (`ROADMAP #130`) behebt dieses Item zwei Usability-Probleme in der linken Spalte von `#modal-tags-batch-preview`:

1. **Sofort sichtbarer Filterbereich nach „Vorschau berechnen“ (Ansatz A):** Schritt 1, Schritt 2 und der Vorschau-Knopf klappen nach erfolgreicher Vorschau automatisch zu einer kompakten Auswahlzeile (`#tags-batch-setup-bar` mit „Ändern“-Knopf) ein; `#tags-batch-filters` rückt direkt darunter an die erste Stelle. Bei Fehlern oder 0-Treffern ohne Server-Filter bleibt das Setup offen.
2. **Blockgröße-Leerraum-Fix:** `#modal-tags-batch-preview .mw-tb-step > .mw-tb-fld{flex:0 0 auto}` verhindert, dass `flex-basis` (`210px` / `300px`) in vertikalen `.mw-tb-step`-Spalten als unnötige Mindesthöhe wirkt.

### Aufwand (grob)
Klein (reine Frontend-Änderung in `index.html`, `style.css`, `tags_batch_ui.js`, synchrones `?v=169` & `tests/frontend/roadmap_131_tags_wizard_collapse_ui.test.js`).

---

## 132. Echtes „Vorgemerkt“ (nur bereits getaggte Titel) & sichere FSK-Vorauswahl (Ansatz A)

- [x] **Status:** erledigt (2026-12-28 — **Backend:** Strikte Trennung `prebooked` [nur bei vorhandenem Profil-Tag in Emby `current_tags` + `fsk > max_fsk`] vs. neues Item-Feld `above_profile_fsk` mit Konjunktiv-Hinweis `Über FSK-Grenze (<Profil>): FSK <X> > FSK <Y> — wäre erst ab FSK <X> sichtbar.` in `gui/core/tags_batch.py`, `API.md` & `tests/test_roadmap_132_prebooked_semantics.py`; **Frontend:** neuer Helfer `autoSelIdsOf` für automatische Vorauswahl in `runPreview()`, `syncAutoSelection()` und `getVisibleDeselectedIds()` bei unverändertem `selIdsOf` für bewusste Aktionen wie *„Alle sichtbaren wählen“* / *„Nur sichtbare auswählen“* / Einzel-Checkbox, Tooltip-Präzisierung auf `#btn-tags-batch-prebooked-filter` in `gui/static/js/tags_batch_ui.js`, synchrones `?v=170` & `tests/frontend/roadmap_132_prebooked_selection_ui.test.js`)

**Ausgangslage & Ziel:**
Auf Basis des Live-Handtests zu `v169` (`ROADMAP #131`) korrigiert dieses Item die „Vorgemerkt“-Semantik und verhindert versehentliches automatisches Anhaken von Titeln über der Profil-FSK-Grenze:

1. **Echtes „Vorgemerkt“ nur für bereits getaggte Titel:** In `gui/core/tags_batch.py` gilt `prebooked: true` ausschließlich, wenn das Profil-Tag am Emby-Item bereits vorhanden ist und `fsk > max_fsk`. Noch nicht getaggte Titel über der Profil-FSK-Grenze erhalten stattdessen `above_profile_fsk: true` und den Konjunktiv-Hinweis *„Über FSK-Grenze (…) — wäre erst ab FSK … sichtbar.“*. Damit bleibt `prebooked_total` im Modus *„Nur ohne dieses Tag“* bei 1 Profil-Tag `0` und zeigt unter *„Nur mit diesem Tag“* / *„Alle“* exakt die wirklich vorgemerkten Titel.
2. **Sichere automatische Vorauswahl bei vollem manuellem Mitnehmen:** Im Modus *„Nur ohne dieses Tag“* hakt das Frontend automatisch nur FSK-passende Titel an (`autoSelIdsOf`); unberührte `above_profile_fsk`-Titel blähen auch den Übersprungen-Merker nicht auf. Bewusste Aktionen (*„Alle sichtbaren wählen“*, *„Nur sichtbare auswählen“*, Einzel-Checkbox) nutzen weiterhin `selIdsOf` und nehmen sichtbare Titel über FSK-Grenze gezielt mit.

### Aufwand (grob)
Klein (`gui/core/tags_batch.py`, `gui/static/js/tags_batch_ui.js`, `API.md`, `ROADMAP.md`, synchrones `?v=170` & Backend-/Frontend-Tests).

---

## 133. Stapel-Tagging Bereich „Titel eines vorhandenen Tags“ (Tag-Übernahme nach Ansatz 1A)

- [x] **Status:** erledigt (2026-12-28 — **Backend:** Neuer pfad-konfinierter Scope `source_tag` in `VALID_SCOPES`, strenger Validator `_parse_source_tag()` (`<= 60` Z., Steuerzeichen-bereinigt, deterministisches HTTP `400` auch bei Offline-Emby sowie Abweisung von `path`/`category_id`/`collection_id`), case-insensitive Quell-Tag-Filterung auf der `all_categories`-Basis vor `presence_filter`/Übersprungen-Merker/Pre-Slice/Block-Schnitt (bei Offline-Emby bleiben `error`-Items sichtbar), exklusives `summary.source_tag` im Preview und automatische Scope-Re-Prüfung in `apply_tags_batch()` in `gui/core/tags_batch.py`, `API.md` & `tests/test_roadmap_133_source_tag_scope.py`; **Frontend:** neue Bereichsoption `source_tag` *„Titel eines vorhandenen Tags (übernehmen)“* + Quell-Tag-Dropdown `#tags-batch-target-source-tag-wrap`/`#tags-batch-source-tag-select` in `gui/static/index.html`, `renderSourceTagSelect()` aus `getTagPool()` mit stabilem Auswahl-Erhalt & `minDom`-Schutz, smarter automatischer Wechsel von `present` → `missing` (*„Nur ohne dieses Tag“*) bei Wahl/Öffnen von `source_tag`, Wizard-Summary `Quell-Tag: …`, spezifischer Leertext hinter allen `hidden*`-Checks, `setBusy`-Schutz in `gui/static/js/tags_batch_ui.js`, synchrones `?v=171` & `tests/frontend/roadmap_133_source_tag_ui.test.js`)

**Ausgangslage & Ziel:**
Kuratierte Kinder-Tags (z. B. `Emilia_ab_11` mit ausgewählten FSK-12-Titeln) lassen sich jetzt direkt im Stapel-Tagging als Quelle in Schritt 2 auswählen, um sie komfortabel und gezielt auf ein anderes Kind (z. B. `Mattheo`) zu übernehmen — ohne bestehende Tags anzutasten und mit allen gewohnten Schutzfunktionen (Vorschau, Einzelabwahl, FSK-Hinweise aus `#132`, *„Alle sichtbaren wählen“*, Filtertrichter, `tvshow.nfo`-Spiegelung, 200er-Blocklimit):

1. **Neuer pfad-konfinierter Scope `source_tag`:** Filtert die konfigurierte NAS-Bibliothek (`all_categories`-Basis inkl. Symlink-/Confinement-Schutz) vor `presence_filter`, Übersprungen-Merker und Pre-Slice-Filtern case-insensitiv auf Titel mit dem gewählten `source_tag`; `apply_tags_batch()` prüft den Scope serverseitig erneut, ignoriert fremde `emby_ids` und erhält das Quell-Tag sowie fremde Tags vollständig.
2. **UI in Schritt 2 & smarter `missing`-Default (Ansatz 1A):** Beim Wechsel auf *„Titel eines vorhandenen Tags (übernehmen)“* erscheint das Quell-Tag-Dropdown aus Profilen, Favoriten und Emby-Tags und stellt bei aktivem `present`-Startzustand automatisch auf *„Nur ohne dieses Tag“* um (weiterhin jederzeit manuell umstellbar).

### Aufwand (grob)
Klein (`gui/core/tags_batch.py`, `gui/static/index.html`, `gui/static/js/tags_batch_ui.js`, `API.md`, `ROADMAP.md`, synchrones `?v=171` & Backend-/Frontend-Tests).

---

## 134. Film-Assistent Schritt 2 weiter straffen (Ansatz A: Kompakte Metadaten-Vorschaukarte)

- [x] **Status:** erledigt (2026-12-28, Nachzüge 2026-12-29 & 2027-01-02 — **Reine Frontend-Änderung:** `#mw-wizard-meta-compact-card` mit 1:1-DOM-Parität in `gui/static/index.html` & `gui/static/js/film_wizard.js`, Live-Vorschau `renderMetaCompactPreview()` via `.textContent` inkl. ruhiger Leertexte `Keine Genres` / `Keine Handlung hinterlegt`, Zustandsmaschine `hasMissingRequiredMetaField()` + `shouldAutoExpandMetaEditor()` + `syncMetaEditorDisclosure()`, klickbarem `FSK fehlt · ergänzen`-Knopf mit Fokus auf `#mw-wizard-nfo-fsk`, Hintergrund-Schutz gegen verzögerte `/api/scan-project`-/`setProjectContext()`-Updates und sauberem Reset bei Film-/Queue-Wechsel; **Nachzug (`?v=174`):** vereinte Schritt-2-Kopfzeile mit `.mw-wizard-meta-header.hidden` und `#mw-wizard-provider-badge` in `.mw-wizard-meta-compact-actions` (eingeklappt & aufgeklappt sichtbar, WCAG-AA-Kontrast in `superfood-light`) sowie schwebendes, undurchsichtiges Plot-Popover `#mw-wizard-meta-plot-popover` (`role="tooltip"`, `180 ms` Hover-Delay, Hoverable, Tastatur-Fokus, `Escape`-Dismiss, XSS-sicher via `.textContent`, nur bei abgeschnittenem 2-Zeilen-Plot inkl. Live-Re-Auswertung nach Sichtbarwerden von Schritt 2 via `goToStep(2)` + `requestAnimationFrame` + `mouseenter`/`focus`); **Nachzug (`?v=178`):** `selectedProviders.length > 1` entfernt — auch Mehr-Quellen-Treffer (`TMDb + OFDb` inkl. `findCounterpartInSearchResults()`-Auto-Pairing und Teil-Erfolg) bleiben eingeklappt, sobald alle Pflichtfelder vorhanden sind; automatisches Aufklappen nur bei manueller Eingabe, Gesamt-Abruffehler (`metaLoadFailed`) oder nach Ladeabschluss (`!isMetaLoading`) bei leerem Pflichtfeld via `hasMissingRequiredMetaField()` (`Film`: `title`, `year`, `plot`, `genres`, `fsk` inkl. `"0"`; `Doku`: `title`, `year`, `plot`, `genres`, fehlende FSK bleibt kompakt mit `#mw-wizard-meta-compact-fsk-missing`), `allowCollapse`-Schutz (`applyLocalMetadataToEditor()`, Verbleib in `goToStep(2)`) gegen Zuklapp-Sprung durch verspätetes `/api/scan-project` / `setProjectContext()` bei sauberem Retry-Einklappen sowie sofortiges Schritt-2-Nachziehen bei `setMediaType()` (`Doku <-> Film`); 5-Theme-WCAG-AA-CSS inkl. Mobile `<= 640px` (`align-self: flex-start`) & Single-Keyword-`forced-colors` in `gui/static/style.css`; `gui/static/js/nfo_editor.js` funktional unangetastet (`1070 <= 1073`, 7-Dateien-Budget `<= 7105`); synchrones `?v=174` / `?v=178` & `tests/frontend/roadmap_134_film_wizard_step2_compact.test.js`)

**Ausgangslage & Ziel:**
In Schritt 2 des Film-Assistenten stehen im Regelfall (Einzel- wie auch Mehr-Quellen-Treffer mit vollständigen Feldern) alle Metadaten bereits fest; Sammlungen und Tags sind oft das eigentliche Ziel. Die neue kompakte Metadaten-Vorschaukarte (`#mw-wizard-meta-compact-card`) zeigt Titel (Jahr), FSK, Genres, Quellen-Badge und einen 2-Zeilen-Handlungsauszug auf einen Blick und klappt die Eingabefelder (`#mw-wizard-nfo-editor-container`) erst per 1-Klick-Schalter (*„Metadaten bearbeiten ▾“*) oder bei echtem Handlungsbedarf automatisch auf:

1. **Ruhige Erstansicht, vereinte Kopfzeile & 1-Klick-Aufklappen:** `.mw-wizard-meta-header` ist ausgeblendet (kein doppelter Titel mehr), `#mw-wizard-provider-badge` sitzt direkt neben `#mw-wizard-meta-toggle-btn` in `.mw-wizard-meta-compact-actions` und bleibt eingeklappt wie aufgeklappt sichtbar. `#mw-wizard-nfo-editor-container` bleibt per `.hidden` eingeklappt, aber jederzeit live im DOM (null Eingabeverlust, volle Schritt-4-/`buildWizardMovieOverrides()`-Kompatibilität).
2. **Smartes Auto-Öffnen bei fehlenden Pflichtfeldern & `FSK fehlt · ergänzen` (`?v=178`):** Automatisch geöffnet wird nur bei manueller Eingabe, Gesamt-Abruffehler (`metaLoadFailed`) oder nach Ladeabschluss (`!isMetaLoading`) bei mindestens einem fehlenden Pflichtfeld (`Film`: `title`, `year`, `plot`, `genres`, `fsk`; `Doku`: `title`, `year`, `plot`, `genres`). Vollständige Einzel- und Mehr-Quellen-Treffer (`TMDb + OFDb`, inkl. Auto-Pairing und Teil-Erfolg) bleiben kompakt eingeklappt. Fehlt im `Doku`-Modus (oder nach manuellem Einklappen im `Film`-Modus) nur die FSK, bleibt die Ansicht kompakt mit klickbarem `FSK fehlt · ergänzen`-Knopf (klappt auf & fokussiert `#mw-wizard-nfo-fsk`).
3. **Schwebendes Plot-Popover bei abgeschnittenem 2-Zeilen-Auszug (`?v=174`):** Ist der 2-Zeilen-Plot abgeschnitten (`scrollHeight > clientHeight + 1`, inkl. frischer Auswertung nach Sichtbarwerden von Schritt 2 via `goToStep(2)` + `requestAnimationFrame` sowie live bei `mouseenter`/`focus`), zeigt `#mw-wizard-meta-plot-popover` nach `180 ms` Hover-Delay oder bei Tastatur-Fokus den vollständigen Plot im Theme-Design (hoverable, per `Escape` schließbar, kein natives `title`-Attribut, bei kurzen ungekürzten Plots kein Popover).

### Aufwand (grob)
Klein (`gui/static/index.html`, `gui/static/js/film_wizard.js`, `gui/static/style.css`, `ROADMAP.md`, synchrones `?v=174` → `?v=178` & `tests/frontend/roadmap_134_film_wizard_step2_compact.test.js`).

---

## 135. Inbox-Gruppierung bei laufenden & eingereihten Serien-Gruppenaufträgen stabilisieren (Ansatz A)

- [x] **Status:** erledigt (2026-12-30 — **Backend:** `try ... finally:`-Absicherung für `retry_state["tv_renamed"]` + `invalidate_inbox_cache()` nach Schritt-0- und Fallback-Rename bei `files[]`-Jobs in `gui/workers/processor.py`; autoritatives Root-Datei-Tracking `extract_group_job_renamed_root_files()` (inkl. `.mkv`-Konvertierungsziel bei `convert=True` und strenger Beschränkung auf `files[]`-Jobs) in `_collect_claimed_inbox_top_folders_locked()`, `_snapshot_jobs_for_claims()`/`_compute_cleanup_scopes_from_snapshots()` sowie lesender Snapshot-Helfer `get_claimed_group_source_top_folders_lower()` in `gui/core/jobs.py`; bedingtes Feld `renamed_files` in `GET /api/queue` (`gui/api/queue_api.py`); cache-giftningsfreier Live-Read-Filter `_filter_emptied_group_sample_folders()` außerhalb von `_inbox_state_lock` in `gui/api/project_api.py` unter vollem Erhalt unbeanspruchter Sample-Only-Ordner (`AK5`); **Frontend:** `renamed_files`-Registrierung in `renderQueue()` und `executeSeriesWorkflow()`, Job-gestützte Seriengruppen (`group_key: "job:<id>"`, `is_job_group: true`, bis hinunter zu `1 Folge`, null-safe für `_se === null`) mit Vorab-Abtrennung vor `detectInboxGroups()` und `updateGroupBannerUI()`, gezielte `renderQueue()`-Synchronisation (`renderSmartInboxList` bei Gruppen-Job-Änderungen & `refreshSmartInbox({ force: false })` bei Gruppen-Job-Abschluss), selektive `sessionStorage`-Persistenz (`smart-inbox-applied-groups`) für `appliedInboxGroups` ohne Schreibzugriffe im Render-/Ignorier-Pfad in `gui/static/app.js`; synchrones Cache-Busting `?v=175` über alle 9 statischen Produktionsdateien (`nfo_editor.js` `1070 <= 1073`, 7-Dateien-Budget `<= 7105`, `utilities.css?v=1` unverändert), `API.md`, `tests/test_roadmap_135_inbox_group_jobs.py` & `tests/frontend/roadmap_135_inbox_group_jobs.test.js`)

**Ausgangslage & Ziel:**
Bei laufenden und eingereihten Serien-Gruppenaufträgen (`params["files"]`, `len >= 2`) zerfiel die Smart-Inbox-Darstellung bisher in Einzeleinträge, verwaiste Sample-Restordner (~50 MB) und scheinbar ungesperrte hochgezogene Arbeitsdateien mit erneutem Gruppierungs-Banner:

1. **Entleerte Sample-Quellordner live ausblenden:** `_filter_emptied_group_sample_folders()` blendet Sample-Only-Quellordner aktiver bzw. bereits per Schritt-0-Rename entleerter `files[]`-Gruppen-Jobs erst beim Lesen außerhalb von `_inbox_state_lock` aus — ohne `_inbox_cache` über Statusübergänge (`queued → cancel`) zu vergiften und ohne unbeanspruchte Sample-Ordner zu verbergen.
2. **Autoritatives `renamed_files`-Tracking & Sperrschutz:** Schritt-0- und Fallback-Renames persistieren `retry_state["tv_renamed"]` atomar inkl. `invalidate_inbox_cache()`; `GET /api/queue`, Cleanup-Claims, `renderQueue()` und `executeSeriesWorkflow()` sperren die nach `inbox_root` hochgezogenen Arbeitsdateien zuverlässig gegen Doppelstarts und Löschung.
3. **Stabile Job-Gruppen & selektive `sessionStorage`-Spiegelung:** Aktive Mehrdatei-TV-Gruppen-Jobs werden vor `detectInboxGroups()` als eindeutige `Serie (Gruppe)`-Zeilen (`group_key: "job:<id>"`) zusammengehalten (auch nach `F5`, bei `queued → running`, mit `renamed_files`, ohne `SxxExx` und bis zur letzten Folge `1 Folge`) und lösen kein doppeltes Gruppierungs-Banner aus; manuell eingeklappte ungestartete Gruppen überleben `F5` selektiv über `sessionStorage`.

### Aufwand (grob)
Klein–mittel (`gui/workers/processor.py`, `gui/core/jobs.py`, `gui/api/queue_api.py`, `gui/api/project_api.py`, `gui/static/app.js`, synchrones `?v=175`, `API.md`, `ROADMAP.md` & Backend-/Frontend-Tests).

---

## 136. Episoden-Vorschaubild-Mitnahme & Aufräum-Erkennung für `Serien-Hauptdateien` / verwaiste Inbox-Begleitbilder härten (Option C)

- [x] **Status:** erledigt (2027-01-01 — **Backend (`gui/workers/processor.py`):** `NameError`-Fixes (`import copy`, lokale `JobCancelledError`/`commit_job_retry_state`-Imports in `_apply_episode_thumb_or_fallback` und `_patch_nfo_tags_safe`), `tv_thumb_override`-Retry-Persistenz & Wiederherstellung vor/nach Outbox-Move (inkl. Schutz gegen abgelaufene `_STAGED_ARTWORK_REGISTRY` und neu erzeugtes Standard-`.jpg`), Aufnahme von `ep_thumb_name` in `episode_allowed_files`, Auto-Duplikatprüfung über alle Bild-Endungen in Outbox & NAS (inkl. Bestandsschutz bei leerer Outbox sowie bei `mode in ("keep", "none")` über `_dir_has_episode_thumb()` in `generate_episode_nfo`, Outbox-Move und `nas_transfer`), sichere Konkurrenz-Bereinigung bei explizitem Override (Outbox per `os.remove`, NAS nicht-destruktiv via `trash.send_to_trash(..., force=False)`), `movie_renamed`-Persistenz im `retry_state` beim In-Place-Rename loser Einzel-Filme sowie `create_backup=False` auf allen Serien-Staging-NFO-Patches bei unverändertem `create_backup=True` auf echten NAS-Pfaden; **Cleanup (`gui/core/cleanup.py`):** echt case-sensitive `.nfo.bak*`-Sibling-Deckung in `_verify_outbox_unit`, validator-synchrone Rollenäquivalenz `_has_equivalent_nas_show_meta_artwork()` (nummerierte Backdrops exakt indexgleich, Primärrollen, Staffelposter ohne Präfix-Fehlmatch), Serien-Hauptdateien-Verbuchung in `record_outbox_target_sync()` & `show_meta_cloud_ok` für `seasons == []` unter Erhalt von F2/F5, verwaiste lose Inbox-Begleitbilder als `junk` inkl. mechanischem Job-Sidecar-Claim-Schutz in `is_inbox_rel_claimed()` und `_get_claimed_cleanup_scopes_for_cleanup()` für laufende/pausierte `files[]`-Gruppen- sowie Einzeldatei-Root-Jobs ohne `files[]` (auch nach Verlassen der Inbox, ohne Fehl-Sperre durch Unterordner-Jobs), Schutz aktiver/laufender Videos & Temp-Downloads sowie Schutz privater Bilder ohne Medien-Kennung; `API.md`, `ROADMAP.md` & `tests/test_roadmap_136_cleanup_and_thumbs.py`)

**Ausgangslage & Ziel:**
Auf Basis des Live-Befunds `v175` auf `nas-ts` behebt dieses Item zwei gekoppelte Störungen in der Serien-Verarbeitung und im Aufräum-Dialog:

1. **Episoden-Vorschaubilder zuverlässig mitnehmen & Retry-sicher machen:** Fehlende Imports (`commit_job_retry_state`, `JobCancelledError`, `copy`) in `gui/workers/processor.py` führten bei gesetzter `task_id` zu still abgefangenen `NameError`s, sodass per Override oder Video-Fallback erzeugte `*-thumb.*`-Dateien verwaist in der Inbox zurückblieben. Mit expliziten Imports, `tv_thumb_override` im `retry_state`, Aufnahme in `episode_allowed_files` und nicht-destruktiver Endungsbereinigung auf dem NAS (`trash.send_to_trash(..., force=False)`) werden Episoden-Thumbs vollständig bis ins Ziel übertragen und überleben Step-Retries.
2. **Saubere Aufräum-Erkennung ohne Fehlalarme:** Staging-Patches in Inbox/Outbox erzeugen keine lokalen `tvshow.nfo.bak.*`-Dateien mehr; bereits vorhandene `.nfo.bak*`-Reste werden gegen die echt case-sensitive NAS-Basis-NFO gedeckt. `Serien-Hauptdateien` (`show_metadata`) erkennen validator-synchron abweichende Bild-Endungen/Varianten auf Bestandsserien und nutzen das Cloud-Ledger (`sync_ledger.json`) auch bei bereits weggeräumten Staffelordnern (`seasons == []`). Verwaiste lose Begleitbilder in der Inbox werden als `junk` vorausgewählt, während aktive Jobs (`in_progress` / HTTP `409`), unverarbeitete Videos, laufende Downloads und private Bilder geschützt bleiben.

### Aufwand (grob)
Mittel (`gui/workers/processor.py`, `gui/core/cleanup.py`, `API.md`, `ROADMAP.md`, `tests/test_roadmap_136_cleanup_and_thumbs.py` — reine Backend-Änderung ohne Frontend-Cache-Buster-Bump).

---

## 137. „Werkzeuge“ & „Bibliothek pflegen“ komplett restrukturieren & glattziehen (Top-Priorität)

- [ ] **Status:** geplant (**Top-Priorität**, aufgenommen 2027-01-01)

**Ausgangslage & konkrete Reibungspunkte am aktuellen Stand (`gui/static/index.html`, `#view-tools` vs. `#view-library`):**
Über die letzten Ausbaustufen sind Pflege-, Kurations- und Einzelwerkzeuge an zwei konkurrierenden Stellen in der Oberfläche gewachsen, was im Alltag zu Suchaufwand, Dopplungen und versteckten Funktionen führt:

1. **Doppelte Navigation & doppelt gepflegte Werkzeug-Kacheln:** In der linken Seitenleiste existiert ein eigener Hauptpunkt **„Werkzeuge“** (`#nav-tools-dashboard` → `#view-tools`) **und** direkt darunter unter **„Bibliothek pflegen“** (`#nav-library` → `#view-library`) ein dritter Reiter, der ebenfalls **„Werkzeuge“** heißt (`#tab-btn-tools` → `#library-tab-tools`). Vier Werkzeuge (*NFO Agent*, *H.265 Batch-Konvertierung*, *Ordner bereinigen*, *Speicherziel-Syncing*) liegen dadurch doppelt mit unterschiedlicher Ordner-Abfrage-Logik vor (`#tool-btn-*` vs. `#lib-tool-btn-*` mit `#lib-tools-manual-path`).
2. **Versteckte Sammlungs-Verwaltung ohne Direktzugang:** Der zentrale Dialog **„Sammlungen verwalten“** (`#collections-manage-dialog`, inkl. Emby-Abgleich *„Jetzt abgleichen“*, Regeln/Keywords, Cover & Hintergrundbilder) besitzt aktuell **keinen** Einstieg unter „Werkzeuge“ oder „Bibliothek pflegen“, sondern ist nur über den kleinen Neben-Link *„Sammlungen verwalten…“* innerhalb eines geöffneten Film-/Serien-Assistenten oder NFO-Agenten erreichbar.
3. **Uneinheitlich verstreute Pflege- & Kurationsfunktionen + Namensdopplung „Profile verwalten“:**
   - *Kinder-Freigaben & Tags (Stapel)* (`#widget-tags-batch`, inkl. *„Profile verwalten…“* für Kinder-/Freigabe-Profile) und das *NAS-Renaming-Tool* (`#widget-nas-renamer`) stecken tief im dritten Unter-Tab `Bibliothek pflegen → Werkzeuge`.
   - *Serien-Profile verwalten* (`#tool-btn-profiles` — fast namensgleich zu Kinder-Profilen!), *Dateien hochziehen* (`#tool-btn-pull-files`) und *Globale Pfad-Bereinigung (Inbox & Output)* (`#tool-btn-paths-clean`) liegen hingegen nur unter `#view-tools` (bzw. teils auf der Startseite).
4. **Zersplitterter Prüf- & Aufräum-Fluss in „Bibliothek pflegen“ & Alt-Markup:** Unter `#view-library` sind Scan-Start (*Tab 1: Übersicht*) und Befund-Bearbeitung (*Tab 2: Aufräumen* mit Unter-Tabs *Struktur*, *Filme & Serien*, *Duplikate* — wobei *Duplikate* und *Filmstruktur aufräumen* wiederum eigene Zustände/Trigger haben) getrennt; zudem bestehen weite Teile von `#view-tools` und `#view-library` noch aus historischem Inline-Style-Markup (`style="..."`, `inline-style-*`).

### Ziele der Neustrukturierung (vor Umsetzung über 2–3 Architektur-Ansätze mit Alex abzustimmen, optional mit Kreativteam-Kurzberatung)

1. **Klare, überschneidungsfreie Informationsarchitektur (kein doppeltes „Werkzeuge“ mehr):** Eindeutige Aufgabentrennung (oder Zusammenführung in **einen** klar gegliederten Pflege- & Werkzeug-Bereich), z. B. entlang verständlicher Alltags-Aufgaben statt technischer Historie:
   - **Kuratieren & Freigaben (Sammlungen, Kinder-Freigaben & Tags, Serien-Profile):** Erstklassiger 1-Klick-Zugang zu **„Sammlungen verwalten“** (inkl. direktem Emby-Status/Abgleich), **„Kinder-Freigaben & Stapel-Tagging / Familien-Check“** und eindeutig benannten **„Serien-Profilen“** vs. **„Kinder-/Freigabe-Profilen“**.
   - **Bibliothek prüfen & bereinigen (NAS-Gesundheit, Struktur & Duplikate):** Ruhiger, zusammenhängender Ablauf von Prüfung zu Befund-Lösung ohne unnötige Tab-/Subtab-Sprünge.
   - **Gezielte Ordner- & Arbeitsbereich-Werkzeuge (einmal statt doppelt):** Einheitlicher Einstieg für *Inbox & Outbox aufräumen*, *NFO-Agent*, *NAS-Serien umbenennen*, *H.265-Konvertierung*, *Dateien hochziehen*, *Einzelordner bereinigen* und *Speicherziel-Sync* — jedes Werkzeug genau einmal mit konsistenter Ordnerwahl.
2. **Sprachlicher & visueller Feinschliff im 5-Theme-Designsystem:** Ablösung der historischen Inline-Styles in `#view-tools` / `#view-library` durch saubere Theme-Klassen (WCAG-AA-Kontrast in allen 5 Themes + `forced-colors`), selbsterklärende Alltagsbegriffe ohne Fachjargon und vollständiger Erhalt aller bestehenden Werkzeug-Funktionen & Tastatur-/Dialog-Flüsse.

### Aufwand (grob)
Mittel–groß (vorab Konzept-/Ansätze-Entscheidung mit Alex, ggf. Aufteilung in 2 saubere Etappen: E1 Informationsarchitektur, Zusammenführung & Direktzugänge inkl. „Sammlungen verwalten“; E2 Scan-/Aufräum-Fluss & Inline-Style-/5-Theme-Bereinigung).

---

## 138. Warteschlangen-UI entrümpeln & schärfen — Kompakte Status-Abzeichen, einklappbare Wartegruppe & 5-Theme-Kontrast

- [x] **Status:** erledigt (2027-01-02, ?v=179 — **Reine Frontend-Änderung (`gui/static/js/secondary_queue_ui.js`, `gui/static/js/nfo_ui.js`, `gui/static/app.js`, `gui/static/style.css`, `gui/static/index.html`):** einzeilige Flex-Kopfzeile `.mw-queue-card-head` mit Block-Titelelement `.mw-queue-card-title` (`…`-Ellipsis + voller Titel im `title`) und festem 5-Ton-Status-Abzeichen `.mw-queue-status-badge--{done,active,waiting,neutral,error}` mit eigenständiger Lucide-Symbolform je Statusklasse (`role="img"`, `aria-label`, `title`, unbekannte Statuswerte mit `console.warn` + `--neutral`-Fallback); deduplizierte ruhige Einzel-Unterzeile `.mw-queue-card-sub` (ohne doppelte „Hauptspur fertig“-Sätze, inkl. Fallback „Upload bereit — startet in Kürze“); strikte Allowlists für Fortschrittsbalken (`running`, `uploading_secondary`, `pausing_secondary`, `pausing`, `paused`, `cancelling` mit `var(--queue-track-bg)`) und 4-Kasten-Pipeline (`.mw-pipeline-container` / `.mw-pipeline-step--*` ohne hartcodierte Dunkel-Inline-Styles bei aktiven, pausierten, abbrechenden oder fehlerhaften/warnenden Jobs); Mini-DOM-sichere einklappbare Wartegruppe `.mw-queue-waiting-group` (`#mw-queue-waiting-group-toggle` / `#mw-queue-waiting-group-items`) exklusiv für `waiting_secondary` ab `>= 2` Jobs mit Zähler + dedupliziert aggregierten Wartegründen/Zeitfenstern und vollem Schwellen-Zyklus `0 → 1 → 2 → 1 → 0`; gemeinsamer Signatur-Rebuild-Guard vor `#queue-secondary-bar` + `#queue-list` sowie Fokus-Capture/-Restore über 2-Sekunden-Polls hinweg; 5-Theme-WCAG-AA-/`1.4.11`-Kontrasttokens `--queue-*` direkt in `:root` & allen 5 `body.theme-*`-Blöcken inkl. Light-Theme-Fix für `#btn-clear-queue`, `#btn-close-queue`, `.queue-action-btn` & `--queue-danger-fg`, kühlem Aktiv-Akzent in `amber-warmth`, Mobile `<= 640px` (`width: 100vw; max-width: 100vw;`, `36px` Tap-Targets), `prefers-reduced-motion` & Single-Keyword-`forced-colors`; synchrones `?v=179` über alle statischen Produktionsdateien, unveränderte Import-/Export-/Zeilenbudgets & `tests/frontend/roadmap_138_queue_ui_clarity.test.js`)

**Ausgangslage & Ziel:**
Im Live-Betrieb der zweispurigen Warteschlange (`ROADMAP #38`) führten lange Titel ohne Ellipsis, dreifache Status-Redundanz, irreführende Fortschrittsbalken und dauerhafte 4-Kasten-Pipelines auf ruhenden/fertigen Karten, lange Stapel wartender Nachtfenster-Uploads sowie fehlende Light-Theme-Button-/Pipeline-Tokens in *Superfood Light* zu Unruhe und Kontrastdefekten. Mit dem gewählten Paket „Ruhig & Ehrlich“ sind Titelzeile, Status-Abzeichen, Einzel-Unterzeile, Fortschritt/Pipeline, einklappbare Wartegruppe (`>= 2`) und alle 5 Themes klar strukturiert und lesbar.

**Bewusst zurückgestellte optionale Stufe-2-Kandidaten (kein Scope-Bloat in `?v=179`):**
- Separate einklappbare „Fertig“-Gruppe (bei Bedarf erst nach längerer Praxiserfahrung mit `#btn-clear-queue`).
- Dynamische Nachtfenster-Restzeit-/Countdown-ETA im Gruppenkopf.
- Externe DOM-Morphing- oder Sortier-Bibliotheken (`morphdom`/`SortableJS` — nicht erforderlich bei deterministischem Signatur-Guard & Fokus-Restore).

### Aufwand (grob)
Klein (`gui/static/js/secondary_queue_ui.js`, `gui/static/js/nfo_ui.js`, `gui/static/app.js`, `gui/static/style.css`, `gui/static/index.html`, synchrones `?v=179`, `ROADMAP.md` & `tests/frontend/roadmap_138_queue_ui_clarity.test.js`).
