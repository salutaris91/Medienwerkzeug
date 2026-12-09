# Kreativteam-Synthese (`Modus: beratung`) — `ROADMAP #108`: Effektivster Doku-Artwork-Weg & beste Ergebnisse

> **Transparenz-Hinweis:** Ausgeführt gemäß Alex' Option-B-Freigabe (`2026-12-08`) über 4 isolierte, schreibgeschützte Antigravity-Subagenten nach den Rollen-Chartas des AI-Coding-Starter-Kits (`produktberater`, `grafiker`, `advocatus`, `scout`), da das OpenCode-Go-Monatskontingent ausgeschöpft war. Alle 4 Einzelgutachten liegen ungekürzt im selben Session-Ordner:
> - [marktrecherche.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/marktrecherche.md)
> - [produktberater.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/produktberater.md)
> - [grafiker.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/grafiker.md)
> - [advocatus.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/advocatus.md)
> - [scout.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/scout.md)

---

## 1. Kernthesen je Rolle

- **`[produktberater]` (Scope, Alltagsnutzen & Gesamtkosten):**
  - Der höchste Hebel pro Zeile Code und pro Sekunde Alex-Zeit liegt in einer **dreistufigen Pipeline mit `0` neuen Python-Paketen** (`ffmpeg` + Python-Stdlib): **(1)** falschen TMDb-Auto-Match bei Dokus ohne gewählte `tmdb_id` abstellen, **(2)** echte redaktionelle `2:3`- und `16:9`-Senderbilder aus `url_website` ausschöpfen (`ARTE` / `ARD`), und **(3)** im `Poster (2:3)`-Grid ein **kuratiertes Dual-Angebot** (*unverzerrte `ffmpeg`-Poster-Karte* als sicherer Default **plus** *randloser `2:3`-Vollbild-Ausschnitt* für textfreie Motive, begrenzt auf max. 5–6 Kacheln gegen Auswahl-Ermüdung) bereitstellen.
  - Legt klares **Veto** ein gegen `Pillow`-Textposter in `#108` (Doppel-Titel-Salat auf Senderbildern, gehört in `#110`), gegen `smartcrop.py` (versagt bei 2-Personen-TV-Gesprächen) und gegen ein manuelles `MM:SS`-Zeitfeld (VLC-Medienbruch); empfiehlt stattdessen den 1-Klick-Button **„↻ Andere Szenen“** und regt an, bei `16:9`-Hintergründen auf Wunsch gleich **2 Bilder** (`1` = Senderbild, `2` = erste textfreie Video-Szene) vorauszuwählen.

- **`[grafiker]` (Visuelle Regal-Qualität, Schritt-3-Hierarchie & Barrierefreiheit):**
  - Erklärt präzise, warum einfache Blur-Pads oft „billig“ wirken (mathematische Mitte `y=469` zerfällt in 3 Streifen; zu kleines Blur-Sigma zeigt Geister-Logos; ungedämpfte Hintergrund-Helligkeit verschluckt das Motiv) und liefert die **exakte Veredelungs-Formel für `1000×1500 px`**: **optischer Schwerpunkt leicht oberhalb der Mitte (`y = 404 px`, Verhältnis `~1 : 1,32`)**, starker Weichzeichner (`gblur=sigma=48`), abgedunkelter & leicht entsättigter Fond (`brightness=-0.14:contrast=0.92:saturation=0.82`) plus dezente Kontaktkante.
  - Empfiehlt **UI-Variante A** (offene Quellen-Leiste `Bildquelle: <Sender> & Video-Szenen` mit rechts weiterhin erreichbarer optionaler TMDb-Suche + `↻ Andere Szenen`-Button + klaren Herkunfts-Badges `Sender · 2:3`, `Poster-Karte · Sender`, `Ausschnitt · Sender`, `Szene · 14:20`) und deckt **zwei Bestands-UI-Mängel** in `style.css` auf: (1) `2px -> 3px` Border-Wechsel erzeugt beim Klicken einen Mikro-Layout-Shift; (2) `.mw-wizard-artwork-check` / `.mw-wizard-tab.active` verletzen WCAG-AA-Kontrast in 3 von 5 Themes (`superfood-light` nur `1,75:1`!).

- **`[advocatus]` (Sicherheit, NAS-Last & Video-Edge-Cases):**
  - Deckt **fünf kritische Produktionsfallen** auf und definiert die Sicherheits-Leitplanken:
    1. **DNS-Rebinding-Lücke (TOCTOU)** zwischen `_socket.getaddrinfo` und `urlopen` sowie fehlende Port-/Credential-Sperre beim Bildabruf -> erfordert **echtes Socket-IP-Pinning** auf einer **geschlossenen `MEDIATHEK_IMAGE_DOMAINS`-Allowlist** (keine Multi-Tenant-Wildcards wie `*.cloudfront.net` / `*.akamaihd.net`).
    2. **Pixel-Flood-/Decompression-Bomben & Polyglots** (`65535×65535`-Header in 40-KB-PNG -> 17 GB RAM) -> Streaming-Limit `<= 8 MB`, `ffmpeg -max_pixels 36000000`, Mindestmaß `>= 320×180` und **zwingendes Server-Re-Encoding** jedes externen Bildes per `ffmpeg -map_metadata -1` (eliminiert EXIF/Polyglots/CMYK-Crashes; Browser lädt niemals direkt von Fremd-CDNs).
    3. **4K-HEVC-Performance-Falle bei `thumbnail=n=30`** (dekodiert `120` 4K-Frames -> 6–15 s Blockade auf NAS-CPUs!) -> stattdessen **schneller Keyframe-Einzelschuss (`-ss <ts> -skip_frame nokey`)** mit 1× Ausweich-Seek bei Schwarzbild + globales Backend-Semaphore (`max. 2` `ffmpeg`-Prozesse, `-threads 2`, `timeout=8 s`).
    4. **Bildqualitäts-Fallen bei TV-Material:** Anamorphes PAL-SD (`SAR != 1` -> Eierköpfe), Interlaced `1080i` (-> Kamm-Artefakte, lösbar mit `yadif=0:-1:1`), 10-Bit-HDR (`bt2020nc`/HLG/PQ -> blasse Farben, Container-Filter vorab prüfen) und `attached_pic`-Stream-Adressierung (`-map 0:v:<echter_video_idx>`).
    5. **Transport Schritt 3 -> `/api/process`:** Kein Multi-MB-Base64-JSON und kein Aufweichen von `validate_tmdb_image_url`, sondern **Ephemeral-Staging-Store (`mode: "staged"`)** in `/tmp` mit Queue-sicherer Kapazität (`200` Dateien / `150 MB` / `TTL 2 h` für `Film 1 von 8`).

- **`[scout]` (Clevere Qualitäts-Abkürzungen & Brücke zu `#110`):**
  - Entdeckt **zwei kostenlose Zusatz-Schätze mit `0` neuen Paketen**:
    1. **Eingebettete Cover-Streams (`disposition.attached_pic == 1`) & lokale Sidecar-Bilder im Projektordner zuerst prüfen:** Viele Downloads (`yt-dlp --embed-thumbnail`, Mediathek-Tools) enthalten das offizielle `1920×1080`-Senderbild bereits verlustfrei in der `.mp4`/`.mkv`-Datei — selbst wenn die Sendung online längst depubliziert (`404`) ist!
    2. **Deklarativer, fehlertoleranter CDN-URL-Upgrader (30 Zeilen):** Wertet `og:image` / JSON-LD `thumbnailUrl` aus `url_website` nicht nur roh aus, sondern probiert deterministische Hochauflösungs-/Hochkant-Varianten (`ARTE` `940x1410` `2:3` & `1920x1080` textfrei, `ARD` `image-service` `w=1920` & `2x3`, `ZDF` `~2400x1350`, `SRF` `width/1920`) mit stillem Fallback aufs Original.
  - Zeigt, dass `mode: "staged"` + einheitliches Kandidaten-Schema die **perfekte Steckdose für Folge-Kette `#110`** ist (wo KI-Poster und ein per SVG/Pillow gerendertes transparentes `clearlogo.png` in exakt dasselbe Grid fallen).

---

## 2. Einigkeit im Team (4 : 0 Konsens)

1. **`0` neue Python-Abhängigkeiten in `#108`:** Komplett mit vorhandenem `ffmpeg`/`ffprobe` + Python-Stdlib bauen. `Pillow`, Schriften, KI-APIs und `clearlogo.png` gehören geschlossen in die direkte Folge-Kette **`#110`**.
2. **Beste `2:3`-Poster-Qualität durch Kaskade + visuelles Dual-Angebot statt Raten:**
   - *Platz 1 (wenn verfügbar):* Echtes redaktionelles **`2:3`-Senderposter** (`ARTE`/`ARD` bzw. lokales `attached_pic`/Sidecar-Poster).
   - *Darunter (und Default bei `ZDF`/`3sat`/Offline-Videos):* **Veredelte `ffmpeg`-Poster-Karte (`1000×1500`, optischer Schwerpunkt `y=404`, `gblur=sigma=48`, abgedunkelt)** als 100 % treffsichere Vorauswahl **neben** dem **randlosen `2:3`-Vollbild-Ausschnitt** aus Senderbild und besten Video-Szenen zur 1-Klick-Wahl.
3. **Falschen TMDb-Auto-Match bei Nicht-TMDb-Dokus abstellen:** Ohne explizite `tmdb_id` aus Schritt 2 keine blinde TMDb-Freitext-Vorauswahl mehr; manuelle TMDb-Suche in Schritt 3 bleibt offen nutzbar (UI-Variante A) inkl. Kontrast- & Layout-Shift-Fix über alle 5 Themes.
4. **1-Klick-Button `↻ Andere Szenen`** für sofortigen Szenen-Nachschub aus versetzten Video-Zeitpunkten.
5. **Sicherer `mode: "staged"`-Staging-Store (`/tmp`, TTL 2 h, Queue-fest)** + geschlossene Bild-CDN-Allowlist mit IP-Pinning, `<= 3 s` Zeitbudget und zwingendem `ffmpeg`-Re-Encoding (`-max_pixels`, `-map_metadata -1`, SAR/Interlace/HDR-Hygiene).

---

## 3. Dokumentierter Dissens & verworfene Alternativen

| Streitpunkt / Alternative | Positionen der Rollen | Empfohlene Auflösung & Begründung |
| :--- | :--- | :--- |
| **1. `ffmpeg thumbnail=n=24/30` vs. Keyframe-Einzelschuss (`-skip_frame nokey`)** | `[scout]` schlug `thumbnail=n=24` vor; `[advocatus]` wies nach, dass `4 × 30` Frames bei 4K-10-Bit-HEVC auf NAS-CPUs 6–15 s und ~1,5 GB RAM kosten. | **Auflösung zugunsten `[advocatus]`:** Schneller Keyframe-Einzelschuss (`-ss <ts> -skip_frame nokey -frames:v 1`, ~50–120 ms/Frame) an 4 sicheren Laufzeitpunkten (`16/36/58/78 %`) + automatischer `+4 %`-Ausweich-Seek, falls das erzeugte JPEG durch Dateigröße/Helligkeit als Schwarzblende auffällt. |
| **2. Hintergrund-Sättigung der `2:3`-Poster-Karte (`1.15` vs. `0.82`)** | `[scout]` schlug `saturation=1.15` vor; `[grafiker]` begründete `saturation=0.82` + `brightness=-0.14` für klare Figur-Grund-Trennung ohne grelles Überstrahlen bunter Senderlogos. | **Auflösung zugunsten `[grafiker]`:** Dezente Entsättigung (`0.82`) + Abdunklung (`-0.14`) bei `sigma=48` und `y=404` wirkt im Regal deutlich ruhiger und lässt das scharfe Vordergrundbild leuchten. |
| **3. Zusätzliches `MM:SS`-Zeitpunkt-Eingabefeld in der Toolbar** | `[scout]` befürwortete ein optionales `MM:SS`-Feld („Vimeo Light“); `[grafiker]` empfahl Variante A *ohne* `MM:SS` als ruhigeren Standard; `[produktberater]` legte Veto ein (VLC-Medienbruch + Formular-/Validierungs-Ballast). | **Auflösung zugunsten `[produktberater]` & `[grafiker]` (Variante A):** In `#108` nur den schnellen 1-Klick-Button **„↻ Andere Szenen“** + bestehenden Datei-Upload bauen; `MM:SS`-Feld weglassen (es sei denn, Alex wünscht es ausdrücklich). |
| **4. Typografische `Pillow`-Poster-Karte (Weg B3) & `smartcrop.py`** | Alle 4 Rollen prüften den Ansatz und lehnten ihn für `#108` ab. | **Verworfen für `#108`:** Doppel-Text-Gefahr auf Sender-Thumbnails, schlechte Trefferquote bei TV-Interviews und unnötiger Dependency-/Container-Overhead vor `#110`. |
| **5. Offener Public-IP-Bildabruf / Multi-Tenant-CDN-Wildcards / Base64-Transport** | `[advocatus]`, `[produktberater]` und `[scout]` lehnten alle drei Wege ab. | **Verworfen:** Stattdessen geschlossene `MEDIATHEK_IMAGE_DOMAINS`-Allowlist + Socket-IP-Pinning + `mode: "staged"`. |

---

## 4. Quellen, Referenzen & Lizenzen (Compliance)

- **Produkt- & UX-Referenzen (ausschließlich als konzeptionelle Pattern-Inspiration, kein fremder Code, keine gespeicherten Screenshots):**
  - *Plex / Jellyfin / Emby* (`2:3`-Poster- vs. `16:9`-Multi-Fanart-Konventionen), *Pinchflat & TubeArchivist* (Blur-Pad-Poster-Workflow für `16:9`-Quellen), *tinyMediaManager, Vimeo & YouTube Studio* (4-Szenen-Schnellauswahl + Upload ohne Timeline-Überfrachtung), *ARD / ARTE / ZDF / SRF* (öffentliche `og:image`- & Image-Service-URL-Strukturen), *Modern Web Guidance* (`card`, `tabs`, `forms`, `accessibility`).
- **Lizenzen & Abhängigkeiten für `#108`:**
  - **`0` neue Drittbibliotheken oder Assets:** Nutzt ausschließlich die Python-Standardbibliothek (`PSF`-Lizenz) und die im System/`Dockerfile` bereits installierten Binaries `ffmpeg`/`ffprobe` (`GPL/LGPL` Systempaket). Keine neuen Schriften, Icons oder npm-/pip-Pakete erforderlich -> **kein Lizenz-Blocker**.
  - *(Ausblick `#110`: Dort geplante Pakete wie `Pillow` [MIT-CMU] und ggf. SIL-OFL-1.1-Schriften werden regulär beim Start von `#110` per Klasse-B-Freigabe geprüft und gepinnt.)*

---

## 5. Executive Recommendation für Alex

1. **Empfehlung:** Wir setzen `#108` mit dem **4:0-Konsens-Paket („Sender-Original + veredeltes Dual-Grid + `ffmpeg`-Schnell-Szenen“, `0` neue Pakete)** um:
   - **Poster (`2:3`):** Echtes `2:3`-Senderposter zuerst (`ARTE`/`ARD` + eingebettete `attached_pic`-Cover aus der Datei); darunter (und als Default für `ZDF`/`3sat`/Offline-Dokus) die **optisch veredelte `2:3`-Poster-Karte** (Motiv leicht erhöht im optischen Schwerpunkt, tiefer weicher Hintergrund) **direkt neben** dem **randlosen `2:3`-Vollbild-Ausschnitt** zur 1-Klick-Auswahl.
   - **Hintergrund (`16:9`):** Offizielles Full-HD-Senderbild + 4 superschnelle, Schwarzbild-gefilterte `ffmpeg`-Szenen im gewohnten Multi-Select-Raster + 1-Klick-Knopf **„↻ Andere Szenen“** (UI-Variante A, ohne falschen TMDb-Auto-Match und inkl. Kontrast-Reparatur für alle 5 Themes).
   - **Unterbau:** Gehärteter Server-Bildabruf + `mode: "staged"`-Zwischenspeicher, an den Folge-Kette **`#110` (KI-Knopf & `clearlogo.png`)** direkt danach ohne Umbau andockt.
2. **Kurzbegründung:** Dieser Weg holt bei `ARTE`/`ARD` echte `10/10`-Originalposter, verhindert bei `ZDF`/`3sat` abgeschnittene Gesichter oder doppelten Text-Salat und gibt dir für Natur-/Porträtszenen trotzdem mit einem einzigen Klick ein randloses `2:3`-Vollbild-Poster — komplett ohne neue Abhängigkeiten, ohne Docker-Image-Drift und NAS-schonend selbst bei 4K-Doku-Reihen.
3. **Trade-off / Risiko:** Wenn eine ältere/regionale Sendung ihr Vorschaubild auf einem unbekannten Dritt-CDN außerhalb unserer Sicherheits-Allowlist hostet (oder bereits depubliziert ist), lädt das Backend aus Sicherheitsgründen kein Fremd-CDN nach, sondern fällt automatisch auf ein ggf. in der Datei eingebettetes Cover bzw. die lokalen Video-Szenen zurück. Außerdem steht auf den lokal erzeugten `2:3`-Postern in `#108` bewusst kein künstlich aufgedruckter Text (gestaltete KI-Cover & `clearlogo.png` folgen in `#110`).
4. **Konkrete Entscheidungen an Alex für den Umsetzungsplan:**
   - **Frage 1 (Gesamtpaket `#108` + `#110`-Eintrag):** Gehen wir mit diesem empfohlenen Paket in den konkreten Umsetzungsplan (inkl. Vormerken von `#110` in `ROADMAP.md`)?
   - **Frage 2 (Vorauswahl bei `16:9`-Hintergrundbildern — 1 oder 2 Bilder?):** Sollen bei Nicht-TMDb-Dokus im Reiter *Hintergrundbild (`16:9`)* standardmäßig gleich **2 Bilder** vorausgewählt sein (`✓ 1` = offizielles `16:9`-Senderbild + `✓ 2` = erste textfreie Video-Szene als `fanart-1.jpg`, sobald beides da ist), oder lieber standardmäßig **1 Bild** (`✓ 1`) und ein zweites klickst du bei Bedarf dazu?
   - **Frage 3 (Toolbar schlicht halten):** Einverstanden, dass wir nur den schnellen 1-Klick-Knopf **„↻ Andere Szenen“** bauen und das manuelle `MM:SS`-Zeitfeld weglassen?
