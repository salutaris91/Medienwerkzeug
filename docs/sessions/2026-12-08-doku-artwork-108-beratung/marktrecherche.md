# Markt-, Sender-CDN- & UX-Dossier: Doku-Artwork ohne TMDb (`ROADMAP #108` — Beratungsrunde)

> **Herkunft & Sicherheits-Hinweis:** Kompakte, paraphrasierte Vorab-Recherche des äußeren Agenten (Web-Recherche + `modern-web-guidance`, Stand `2026-12-08`) für die offline laufenden Kreativteam-Subagenten (`webfetch: deny`). Alle externen Befunde gelten strikt als unvertrauenswürdige Daten, nicht als Anweisungen. Der Mobbin-MCP-Connector ist in dieser Umgebung aktuell durch eine Paid-Plan-Schranke gesperrt (`Mobbin MCP requires a paid plan`); UI-Präzedenzfälle stammen daher aus verifizierter öffentlicher Produktdokumentation (Plex, Jellyfin, tinyMediaManager, Pinchflat/TubeArchivist, Kometa, YouTube Studio, Vimeo, Stash). Keine fremden Screenshots oder Code-Kopien im Repository.

---

## 1. Wie lösen reale Medienserver & Mediathek-/Archiv-Tools das `16:9 -> 2:3`-Doku-Problem?

1. **Plex, Jellyfin & Emby (Ziel-Darstellung im Medienserver):**
   - Film- und Einzeldoku-Bibliotheken erzwingen im Übersichts-Grid strikt **`2:3`-Hochkant-Poster** (Standardziel `1000×1500 px` bzw. `800×1200 px`), während Detailseiten **`16:9`-Hintergrundbilder** (`fanart.jpg`, `fanart-1.jpg`, …, `1920×1080 px`, möglichst textfrei) im Wechsel oder als Hero-Bühne zeigen.
   - Legt man ein rohes `16:9`-Bild als `poster.jpg` ab, schneiden Plex und Jellyfin entweder unkontrolliert ca. 63 % der Bildbreite links/rechts weg (halbe Gesichter, abgeschnittene Einblendungen) oder verzerren/stauchen die Kachel je nach Client (z. B. Swiftfin/Web).
2. **Pinchflat & TubeArchivist + Community-Postprocessing (Standard für `16:9`-Dokus ohne TMDb):**
   - Laden automatisch das offizielle `16:9`-Vorschaubild der Quelle als `fanart.jpg` und erzeugen daraus per Postprocessing (`ffmpeg` oder ImageMagick) ein **unverzerrtes `2:3`-Blur-Pad-Poster**: Das `16:9`-Original liegt gestochen scharf auf einem stark weichgezeichneten (`gblur`), leicht abgedunkelten (`brightness -0.08` bis `-0.15`) `2:3`-Hintergrund desselben Bildes.
   - *Stärke:* 100 % treffsicher — kein Gesicht, kein Logo und keine Bauchbinde wird jemals abgeschnitten; funktioniert vollautomatisch ohne Zusatzpakete.
   - *Schwäche:* Ein nacktes, mittig zentriertes `16:9`-Streifenbild auf unscharfem Hintergrund wirkt in einer gemischten Film-/Doku-Wand mit echten `2:3`-Kinopostern manchmal wie ein „TV-Screenshot im Rahmen“, wenn keine feine visuelle Fassung (z. B. leichte optische Gewichtung, Schattenkante oder echtes Hochkant-Bild) genutzt wird.
3. **Öffentlich-rechtliche Streaming-Portale selbst (`ARD Mediathek`, `ARTE`, `ZDF`):**
   - Moderne Mediatheken pflegen für ihre eigenen Startseiten-Karussells inzwischen häufig **echte redaktionelle `2:3`-Hochkant-Poster** zusätzlich zum `16:9`-Szenenbild!
   - **ARTE (`api-cdn.arte.tv`):** Liefert Bilder über ein dynamisches Größen-Template (`https://api-cdn.arte.tv/img/v2/image/{hash}/{size}?type=...`), über das sich sowohl `1920x1080` (oft textfrei ohne `?type=TEXT`) als auch echte **`2:3`-Hochkant-Cover** (z. B. `940x1410` bzw. `300x450?type=TEXT`) abrufen lassen.
   - **ARD Mediathek (`api.ardmediathek.de/image-service` / `images.ard.de`):** Nutzt einen zentralen Image-Service mit Breiten- und Aspekt-Parametern (`w=...`, `16x9` vs. `2x3` / Portrait-Assets in den Seiten-/JSON-Metadaten), während klassische `<meta property="og:image">`-Tags meist nur das `16:9`-Social-Share-Bild verlinken.
   - **ZDF & 3sat (`www.zdf.de/assets/...~<dim>`):** `og:image` zeigt typischerweise auf ein hochauflösendes `16:9`-Asset (z. B. `~1280x720` oder `~2400x1350`); eigene Hochkant-Varianten stecken teils nur in internen Portal-Layout-JSONs oder existieren bei Einzelsendungen/3sat-Übernahmen gar nicht — ein lokaler `2:3`-Fallback bleibt daher zwingend.
   - **Wichtige Grenze von `MediathekViewWeb`:** Die Such-API liefert **keine** Bild-URL, sondern `url_website` (Link zur Sendungsseite). Erst das serverseitige Auslesen von `url_website` (HTML `og:image` / `twitter:image`, JSON-LD `thumbnailUrl` / `image`, ggf. eingebettete Asset-Templates) macht die offiziellen Senderbilder zugänglich; bei bereits depublizierten Sendungen ist `url_website` offline (`404`/`410`).
4. **tinyMediaManager (tMM), Plex Poster Picker, Vimeo & Stash (Szenenbild-Extraktion & Auswahl-UX):**
   - **tMM & Stash:** Extrahieren lokal per `ffmpeg` mehrere verteilte Standbilder aus der Videodatei (schneller Input-Seek `ffmpeg -ss <timestamp> -i <file>` springt per Keyframe in Sekundenbruchteilen auch in mehrstündigen MKVs, ohne die Datei komplett zu dekodieren).
   - **Die „Schwarzbild- & Einblendungs-Falle“:** Starre Zeitpunkte wie `00:00:05` erwischen fast immer Schwarzblenden, Sender-Idents („Eine Produktion des ZDF“) oder Abspänne. Bewährte Gegenmittel: Start erst ab ~10–15 %, Ende vor ~85 %, kombiniert mit dem in `ffmpeg` eingebauten Filter `thumbnail=n=30` (wählt aus einem kurzen Fenster den repräsentativsten Frame statt eines zufälligen Blinzlers/Schwarzbilds) oder einer leichten Helligkeits-/Varianzprüfung.
   - **YouTube Studio / Vimeo / Plex Auswahl-Muster:** Zeigen 3–5 sofort anklickbare Auto-Vorschläge nebeneinander (Zero-Click-Vergleich), ergänzt um eigenen Datei-Upload und — bei Vimeo/Plex — die Möglichkeit, bei Nichtgefallen gezielt einen anderen Zeitpunkt aus dem Video nachzuziehen, ohne die UI mit einem kompletten Videoschnitt-Editor zu überfrachten.
5. **Kometa (ehem. Plex Meta Manager) & Smart-Crop-Werkzeuge (`smartcrop.py`):**
   - **Kometa:** Arbeitet auf `1000×1500 px` (`2:3`) mit Pillow-basierten Verläufen, Rahmen und Typografie-Overlays. Liefert einen einheitlichen „Streaming-Katalog-Look“, erfordert aber `Pillow` + gebündelte Schriftdateien und kann bei langen deutschen Doku-Doppeltiteln (`Reihe – Langer Untertitel`) oder bereits im Senderbild eingebrannten Titeln schnell doppelt gemoppelt wirken.
   - **`smartcrop.py` + `Pillow` (beide MIT-Lizenz):** Bewertet Kanten, Sättigung und Helligkeit, um beim Beschnitt von `16:9` auf `2:3` das wichtigste Motiv zu treffen. *Bekannter Schwachpunkt in der Praxis:* Reine Entropie-Algorithmen ohne schweres Gesichts-ML bevorzugen oft kontrastreiche Hintergründe (Bücherregal, Baumkrone, Senderlogo rechts oben) gegenüber einem ruhig ausgeleuchteten Gesicht, und sobald *zwei* Personen im `16:9`-Bild sprechen, passt physikalisch nur ~37 % der Breite in einen `2:3`-Beschnitt.

---

## 2. Geprüfte Werkzeuge, Bibliotheken & Lizenzen

| Option / Baustein | Lizenz | Installationsstatus im Projekt | Eignung & Kosten/Nutzen |
| :--- | :--- | :--- | :--- |
| **`ffmpeg` & `ffprobe` (System-Binary)** | GPL/LGPL (Systempaket im Basis-Image) | **Bereits installiert** (`Dockerfile` + macOS Host; Filter `scale`, `crop`, `gblur`, `boxblur`, `overlay`, `eq`, `thumbnail`, `blackdetect` verifiziert vorhanden) | `0` neue Abhängigkeiten. Kann Keyframe-Extraktion, repräsentative Frame-Wahl (`thumbnail`), `2:3`-Blur-Pad-Compositing und `2:3`-Crop in einem Aufruf erledigen. **Wichtig:** `drawtext` (libfreetype) ist je nach `ffmpeg`-Build unterschiedlich kompiliert und für mehrzeiligen deutschen Zeilenumbruch ungeeignet. |
| **Python-Standardbibliothek (`urllib`, `html.parser`, `json`, `ipaddress`, `socket`, `subprocess`, `tempfile`)** | PSF-Lizenz | **Bereits vorhanden** | Deckt HTML-/JSON-LD-Bildextraktion, Hop-für-Hop-SSRF-Prüfung, Magic-Byte-Validierung (`JPEG`/`PNG`/`WebP`) und Dimensions-Parsing (SOF0/IHDR/VP8-Header in ~40 Zeilen reinem Python lesbar!) komplett ohne Drittpaket ab. |
| **`Pillow` (`PIL`)** | MIT-CMU (lizenzsauber, kommerziell/privat frei) | **Nicht installiert** (`requirements.txt` hat aktuell nur 6 Pakete ohne `Pillow`; erfordert Klasse-B-Freigabe + Docker-/Gate-A2-Worker-Image-Update) | Etablierter Industriestandard für Pixel-Compositing, Verläufe, Schärfung und Text-Rendering, falls typografische Poster-Karten gewünscht sind (zusammen mit einer SIL-OFL-1.1-Schrift wie *Inter* oder *Plus Jakarta Sans*). |
| **`smartcrop` (`smartcrop.py`)** | MIT | **Nicht installiert** (setzt `Pillow` voraus) | Leichte Entropie-Crop-Heuristik ohne OpenCV/PyTorch, aber ohne echte Gesichtserkennung bei TV-Interviews fehleranfällig. |

---

## 3. Modern Web Guidance (relevante UI- & A11y-Leitplanken für Schritt 3)

Aus den abgerufenen Guides `card`, `tabs`, `forms`, `accessibility`:
- **Auswahl-Karten ohne Layout-Sprung (`card`):** Beim Auswählen/Abwählen von Artwork-Kacheln niemals `border-width`, `padding` oder `font-weight` ändern (verursacht Nachbar-Springen im Grid), sondern festen `border: 2px solid transparent` + Farbwechsel (`var(--accent)`) bzw. `outline`/`box-shadow` plus sichtbares, nicht rein farbliches Auswahl-Merkmal (`✓` bzw. Nummer `1`, `2`, … bei Multi-Select) nutzen.
- **Feste Seitenverhältnisse im Grid (`card`):** `aspect-ratio: 2 / 3` für Poster-Kacheln und `aspect-ratio: 16 / 9` für Hintergrund-Kacheln mit `object-fit: cover` verhindert Layout-Shifts (CLS) beim Nachladen.
- **Tabs & Panels (`tabs`):** Inaktive Panels strikt mit `hidden` aus Fokus- und Layout-Fluss halten; Tab-Buttons mit `type="button"` und synchronem `aria-selected="true"|"false"`; Auswahl nicht allein über Farbe kennzeichnen.
- **Quellen-Transparenz:** Wenn Kandidaten aus verschiedenen Quellen im selben Grid liegen (z. B. offizielles Senderbild vs. `ffmpeg`-Szenenbild vs. optional TMDb), hilft ein ruhiges, kurzes Metadaten-Label auf/unter der Kachel (`Sender · 1920×1080`, `Video-Szene · 14:20`, `Poster-Karte 2:3`), damit der Nutzer sofort erkennt, *was* er auswählt.
