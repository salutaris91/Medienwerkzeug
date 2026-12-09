# Technisches Potenzial- & Architektur-Gutachten (`scout`) — `ROADMAP #108` & Brücke zu `#110`

**Leitfrage von Alex:** *„Was ist denn der effektivste Weg, womit kann man die besten Ergebnisse machen?“*

**Kernbefund vorab:** Das Geheimnis einer herausragenden Lösung in `#108` liegt **nicht** darin, schwere Bildverarbeitungs-Stacks (`Pillow`, `smartcrop`, Fonts) nachzurüsten oder fragile interne GraphQL-APIs der Mediatheken nachzubauen. Die höchsten Qualitätshebel liegen in **drei unerwarteten Abkürzungen**, die mit den bereits installierten Bordmitteln (`ffmpeg`/`ffprobe` + Python-Stdlib) sofort ~90 % „echtes Streaming-Regal-Niveau“ erreichen — und gleichzeitig über ein einziges, sauberes **Staged-Artifact-Token-Muster** das Fundament legen, an das `#110` (KI-Poster & `clearlogo.png`) morgen ohne jeden Umbau andockt.

---

## 1. Clevere Qualitäts-Hebel für Sender- & Bestands-Artwork (Stufe A)

### (a) Sofort hoher Hebel für eine runde Erstumsetzung in `#108`

1. **Unerwartete Abkürzung #1 — „Zero-Network-Schätze“ im lokalen Ordner & Container zuerst heben (`attached_pic` + Downloader-Sidecars):**
   Bevor wir überhaupt ins Netz gehen oder Video-Frames raten, sollten wir prüfen, was Tools wie **MediathekView, `yt-dlp` (`--embed-thumbnail` / `--write-thumbnail`), JDownloader oder EyeTV** oft längst kostenlos mitgeliefert haben:
   - **Eingebettete Cover-Streams (`disposition.attached_pic == 1`) in MP4/MKV:** `yt-dlp` und Mediathek-Downloader betten das offizielle Sender-Vorschaubild (oft in voller `1920×1080`-Auflösung — und zwar **bevor** die Sendung Monate später in der Mediathek depubliziert wird!) als MJPEG/PNG-Stream direkt in die `.mp4`/`.mkv` ein. Ein einziger `ffprobe -v quiet -print_format json -show_streams`-Check (der für die Videodauer ohnehin läuft) erkennt `disposition.attached_pic == 1`. Extraktion dauert `< 50 ms` per Stream-Copy (`ffmpeg -i input.mp4 -map 0:v:1 -c copy`) ohne Neukodierung — selbst bei längst offline gegangenen `404`-Sendungen!
   - **Mitgelieferte Sidecar-Bilder im Quellordner:** Liegen neben `Sendung.mp4` bereits `Sendung.jpg`, `Sendung.webp`, `poster.jpg`, `folder.jpg` oder `thumb.jpg` im Eingangsordner, gehören diese automatisch ganz nach oben in die Kandidatenliste (`Quelle: Lokale Bilddatei · W×H`).

2. **Unerwartete Abkürzung #2 — Deklarativer „CDN-URL-Upgrader“ statt spröder Portal-API-Scraper:**
   In `gui/mw_metadata.py` (`resolve_mediathek_url_metadata`, Z. 3720–3766) wird das HTML von `url_website` bereits SSRF-gesichert geladen, aber `og:image`, `twitter:image` und JSON-LD `thumbnailUrl` / `image` werden bisher verworfen.
   - **Das Problem roher `og:image`-URLs:** Für WhatsApp/Twitter liefern Sender oft heruntergerechnete `16:9`-Miniaturen (`640×360` oder `1280×720`, teils mit eingebranntem Play-Icon oder Social-Overlay).
   - **Der Hebel (30 Zeilen deklarative URL-Transformations-Regeln mit `HEAD`/`GET`-Fallback aufs Original):** Fast alle öffentlich-rechtlichen Bild-CDNs nutzen deterministische URL-Templates. Aus einer einzigen gefundenen `og:image`- oder JSON-LD-URL lassen sich ohne API-Keys sofort **Full-HD (`1920×1080`)** und bei ARTE/ARD sogar **echte redaktionelle `2:3`-Hochkant-Poster** ableiten:
     - **ARTE (`api-cdn.arte.tv/img/v2/image/{hash}/{WxH}`):**
       - *Upgrade 16:9 (textfrei für Fanart):* Größe auf `1920x1080` setzen und `?type=TEXT` weglassen → liefert meist das cleane Key-Art ohne Texteinblendung!
       - *Upgrade 2:3 (echtes Hochkant-Poster):* Größe auf `940x1410` (bzw. `600x900?type=TEXT` als offizielles ARTE-Hochkant-Cover MIT redaktioneller ARTE-Typografie!) umschreiben. Antwortet das CDN mit `200 OK` + echten `2:3`-Dimensionen, hat Alex ein perfektes Original-Poster.
     - **ARD & Dritte (`api.ardmediathek.de/image-service/images/{id}?w=...` / HTML-JSON-State):**
       - *Upgrade 16:9:* Breitenparameter `w=` von Social-Preview (`w=960` / `w=1280`) auf `w=1920` anheben.
       - *Upgrade 2:3:* Im ohnehin geladenen HTML der ARD-Sendungsseite liegt im eingebetteten JSON (`__NEXT_DATA__` / Apollo-State) oft direkt neben dem `16x9`-Key ein `2x3`- oder `portrait`-Image-Service-Link. Ein flacher, defensiver Regex-/JSON-Scan auf `image-service`-URLs mit Aspekt-Marker (`2x3`, `portrait`, `vertical`) fischt das echte ARD-Hochkant-Poster heraus, ohne von der tiefen GraphQL-Baumstruktur abzuhängen.
     - **ZDF & 3sat (`zdf.de/assets/...~{WxH}`):**
       - *Upgrade 16:9:* Suffix `~1280x720` oder `~768x432` auf `~2400x1350` bzw. `~1920x1080` probieren (bei `404` automatischer Fallback auf die exakte `og:image`-URL).
     - **ORF (`apasfiis.sf.apa.at` / `orf.at`) & SRF (`il.srgssr.ch/images/...`):**
       - Bei SRF/SRG skaliert `/width/{N}` deterministisch auf `width/1920`; JSON-LD `VideoObject.thumbnailUrl` liefert oft ein Array mehrerer Auflösungen, aus dem wir einfach die größte wählen.
   - **Wartungs-Garantie (Graceful Degradation):** Jede Upgrade-Regel ist rein opportunistisch. Ändert ein Sender morgen sein URL-Schema, fällt der Abruf geräuschlos auf das reguläre `og:image` / `thumbnailUrl` und danach auf `ffmpeg` zurück. Kein harter Bruch möglich.

3. **Harter Bugfix mit Riesen-Wirkung — TMDb-Auto-Fehlmatch in Schritt 3 abschalten:**
   In `resolve_movie_artwork_candidates` (`gui/mw_metadata.py`, Z. 1304–1336) greift ohne `tmdb_id` bisher blind `search_tmdb_movie(query)` -> `results[0]`. Für `provider in ("mediathek", "manual")` bzw. wenn keine `tmdb_id` explizit vom Nutzer gewählt wurde, darf Schritt 3 **keinen** zufälligen TMDb-Spielfilm vorauswählen, sondern zeigt primär die Kaskade `Lokales Cover / Sender-Original -> Lokale Poster-Karten & Szenenbilder`, während die TMDb-Suchleiste oben für echte Koproduktionen (z. B. *ARTE-Kinodoku mit TMDb-Eintrag*) manuell mit 1 Klick nutzbar bleibt.

### (b) Spätere Ausbaustufe (nach `#108` / Folge-Ketten)

- **TheTVDB v4 / Fernsehserien-Episoden-Matching für Doku-Reihen (*Terra X*, *arte Regards*, *NDR Nordstory*):** Viele deutsche Doku-Reihen sind nicht als Einzelfilm auf TMDb, wohl aber als Serien-Episoden mit Staffel-Postern auf TMDb (`tv`-Endpunkt) oder TheTVDB gepflegt. Ein optionaler Toggle *„Auf TMDb auch als TV-Sendung/Reihe suchen“* in der manuellen Schritt-3-Suche wäre ein schlanker späterer Ausbau.

---

## 2. Clevere Qualitäts-Hebel für `ffmpeg`-Standbilder & `2:3`-Poster-Karten (Stufe B)

### (a) Sofort hoher Hebel für eine runde Erstumsetzung in `#108`

1. **Unerwartete Abkürzung #3 — Single-Pass `ffmpeg -filter_complex` (`split`-Graph): Ein Seek erzeugt `16:9`-Szene + `2:3`-Poster in einem Rutsch:**
   Statt `ffmpeg` für Szenenbilder, Blur-Poster und Crop-Poster mehrfach auf derselben (ggf. auf dem NAS liegenden) großen MKV-Datei zu starten, dekodiert **ein einziger Keyframe-Seek** (`ffmpeg -ss <ts> -i <video> -frames:v 1`) den Frame über `thumbnail=n=24` und verzweigt ihn im Speicher per `split` in mehrere Outputs gleichzeitig:
   - **Schnelligkeit & Anti-Schwarzbild:** Input-Seek `-ss` **vor** `-i` springt über den Container-Index in `< 150 ms` direkt zum nächsten I-Frame. Statt starrer Sekunden nehmen wir **4 relative Ankerpunkte** im „goldenen Doku-Fenster“: **`16 %`, `36 %`, `58 %`, `78 %`** der Gesamtlaufzeit (überspringt zuverlässig Sender-Idents, Intro-Bauchbinden in Minute 1 und den Abspann ab 88 %).
   - **Schutz gegen Schwarzblenden & Zwischenschnitte ohne Zusatzbibliothek:** `thumbnail=n=24` analysiert ab dem Keyframe ein kurzes Cluster (~1 Sekunde, extrem schnell auf I/P-Frames) und pickt das statistisch repräsentativste Bild. Zusätzlich ein billiger 3-Zeilen-Nachcheck: Hat das erzeugte JPEG ungewöhnlich wenig Bytes (`< 18 KB` bei `1920×1080` = fast einfarbig/schwarz/Nebel), wird dieser Slot automatisch mit `+4 %` Zeitversatz einmalig neu gezogen. Bei sehr kurzen Clips (`< 20 s`) automatischer Fallback auf `50 %` ohne `thumbnail`-Cluster.
   - **Wie das `2:3`-Blur-Pad-Poster (`1000×1500`) mit reinem `ffmpeg` edel statt „billig“ aussieht:**
     Der Unterschied zwischen „billigem TV-Screenshot-Balken“ und „wertiger Streaming-Kachel“ entsteht durch **4 Filter-Parameter** im selben `filter_complex` (`0` neue Pakete!):
     1. **Starker Gauß-Weichzeichner + Sättigungs-Boost + Abdunklung im Hintergrund:** `scale=1000:1500:force_original_aspect_ratio=increase,crop=1000:1500,gblur=sigma=42,eq=brightness=-0.14:saturation=1.15` (gibt dem Hintergrund tiefe, kinoartige Farbatmosphäre statt grauem Matsch).
     2. **Feine dunkle Trennkante / Rahmen-Schatten ums Vordergrundbild:** Bevor das scharfe `16:9`-Bild (`1000×562`) aufgelegt wird, bekommt es per `pad=w=iw:h=ih+4:x=0:y=2:color=black@0.45` eine hauchdünne dunkle Fassung oben/unten — trennt Vorder- und Hintergrund optisch sauber.
     3. **Optische Vertikal-Position statt toter mathematischer Mitte:** Nicht stur bei `y=(H-h)/2` (`469 px`), sondern leicht oberhalb der Mitte im optischen Schwerpunkt (`y=410`, ca. `44 %` von oben) platzieren — das entspricht klassischer Buch-/Plakat-Proportion und wirkt im Emby/Jellyfin-Grid sofort harmonischer.

2. **Radikal einfache Antwort auf „Blur-Pad vs. 2:3-Vollbild-Crop“ — Visuelle Wahl statt Algorithmus-Wette:**
   `smartcrop.py` + `Pillow` kostet neue Dependencies, Container-Rebuilds und versagt bei TV-Dokus trotzdem regelmäßig an Senderlogos rechts oben oder zwei Gesprächspartnern am Tisch.
   - **Der bessere Hebel in `#108`:** Wenn nur ein `16:9`-Senderbild (z. B. ZDF/3sat) existiert, erzeugt `ffmpeg` daraus in `< 120 ms` **beide** `2:3`-Varianten als wählbare Kacheln nebeneinander im `Poster (2:3)`-Tab:
     - *Kachel 1 (Vorauswahl, 100 % sicher):* **Poster-Karte (`2:3` Blur-Pad)** des Senderbilds — schneidet garantiert keinen Titel und kein Gesicht ab.
     - *Kachel 2 (1-Klick-Alternative):* **Vollbild-Ausschnitt (`2:3` Center-Crop)** des Senderbilds — für Landschafts-, Natur- und Architektur-Dokus (*Terra X*, Tierfilme), bei denen randloses Hochkant fantastisch aussieht.
     - *Kacheln 3–6:* **Poster-Karten aus den besten Video-Szenen**.
   Damit schlägt das menschliche Auge von Alex in **0,5 Sekunden** jede Heuristik.

3. **Zwei winzige UI-Abkürzungen mit riesigem Alltags-Hebel (ohne Videoplayer-Bloat):**
   - **Action-Mini-Kontrolle `↻ Andere Szenen` + optionales `MM:SS`-Feld (Vimeo-Light-Pattern):** Ein Klick auf `↻ Andere Szenen` inkrementiert einen `seed`/`offset_pct` (z. B. `+7 %` Jitter auf die 4 Zeitanker) und liefert in ~1 Sekunde 4 frische Szenen. Wer beim Reinschauen eine Traum-Einstellung bei `14:22` gesehen hat, tippt optional `14:22` (oder `01:14:22`) ein → Backend zieht exakt diesen Frame als zusätzlichen Kandidaten dazu. Kein `<video>`-Player, kein Codec-Problem im Browser (HEVC/AC3/MKV läuft in Browsern ohnehin oft nicht nativ!), minimaler Code.
   - **Shortcut „Aus gewählter Szene / eigenem Zeitpunkt auch 2:3-Poster ableiten“:** Zieht Alex per `MM:SS` ein tolles `16:9`-Bild nach (oder wählt ein Szenenbild), legt derselbe Backend-Aufruf die passende `2:3`-Poster-Variante direkt in den `Poster`-Tab dazu. Ein Handgriff, beide Formate stimmig aus einem Guss!

### (b) Spätere Ausbaustufe (Brücke zu `#110` & optionalen Design-Karten)

- **Typografische Editorial-Poster-Karten (Weg B3) bewusst NICHT in `#108`, sondern nach `#110` schieben:**
  Jetzt `Pillow` + gebündelte SIL-OFL-Fonts + deutschen Mehrzeilen-Umbruch + Kontrast-Analyse (steht schon Text im Senderbild?) in `#108` einzubauen, verdoppelt die Angriffs- und Testfläche für ein Ergebnis, das durch Folge-Kette `#110` (echte KI-Poster + sauberes `clearlogo.png`) sofort in den Schatten gestellt oder überholt würde.

---

## 3. Saubere Architektur-Brücke zu `#110` (KI-Knopf + `clearlogo.png`)

Damit `#110` direkt nach `#108` **ohne Umbau von Datenfluss, UI-Grid oder Speicherlogik** andockt, sollten wir heute in `#108` drei kleine, zukunftssichere Schnitte setzen:

### 1. Das „Staged-Artifact-Token“-Muster (`mode: "staged"`) statt Base64-JSON-Bomben oder offener URL-Proxies

Heute kennt `_parse_artwork_override_spec` (`gui/mw_metadata.py`, Z. 1404–1450) nur:
- `mode: "url"` (streng limitiert auf `https://image.tmdb.org/...` via `validate_tmdb_image_url`)
- `mode: "upload"` (Base64-Data-URL im JSON-Request, bis 15 MB pro Bild)

**Warum weder `url` noch `upload` für `#108` + `#110` skalieren:**
- Würden wir `mode: "url"` für beliebige Sender-CDNs in `/api/process` öffnen, müsste der finale Worker-Lauf erneut ins Internet (Race-Condition/SSRF-Fläche), und lokal erzeugte `ffmpeg`-Frames oder spätere `#110`-KI-Bilder haben gar keine externe URL.
- Würden wir 6 Poster-Kandidaten + 5 Full-HD-Backdrops als Base64-Data-URLs an den Browser schicken und beim Job-Start wieder per `POST /api/process` hochladen, schieben wir 15–30 MB Base64 durch DOM und Flask-Request.

**Die saubere Architektur-Abkürzung für `#108` UND `#110`:**
1. Ein kleiner serverseitiger **Staging-Store im Temp-Verzeichnis** (z. B. `/tmp/mw_artwork_stage/<uuid4>.(jpg|png)` mit TTL-Cleanup z. B. > 6 Stunden / LRU-Cap z. B. 200 Dateien).
2. Egal woher ein Nicht-TMDb-Kandidat stammt — **Sender-CDN-Download** (`#108`), **eingebettetes `attached_pic`** (`#108`), **`ffmpeg`-Szene / `2:3`-Blur-Pad / `2:3`-Crop** (`#108`), **Gemini/OpenRouter-KI-Poster** (`#110`) oder **generiertes `clearlogo.png`** (`#110`) — er wird bereits bei der Kandidaten-Erzeugung einmalig durch `ffmpeg` / Magic-Byte-Check validiert, re-encodiert (strippt automatisch fremde EXIF-/XMP-/Polyglot-Payloads aus Sender-CDNs!) und als saubere Staging-Datei abgelegt:
   - Auslieferung an Schritt 3 per leichtgewichtigem Lese-Endpunkt `GET /api/artwork/staged/<artifact_id>` (Browser lädt normale `<img>`-Thumbnails mit `loading="lazy"`, 0 Bytes Base64 im JS-State!).
   - Persistenz in `_parse_artwork_override_spec` & `_save_single_artwork_item`: Wir ergänzen **einen einzigen neuen Modus** `mode: "staged"` (`{"mode": "staged", "artifact_id": "<uuid4>"}`), der auch innerhalb von `mode: "multi"` (`backdrop.items`) erlaubt ist. Beim Speichern kopiert/ersetzt `_save_single_artwork_item` die bereits validierte lokale Staging-Datei atomar nach `poster.jpg`, `fanart.jpg`, `fanart-1.jpg` oder `logo.png`.

### 2. Einheitliches Kandidaten-Objektschema zwischen Backend & Schritt-3-Grid

Wenn jeder Kandidat in `posters`, `backdrops` und `logos` bereits in `#108` ein einheitliches Metadaten-Schema trägt:
```json
{
  "id": "stg_9f8a...",
  "override": { "mode": "staged", "artifact_id": "9f8a..." },
  "preview_url": "/api/artwork/staged/9f8a...",
  "source": "broadcaster_native | broadcaster_pad | broadcaster_crop | embedded_cover | local_sidecar | ffmpeg_scene | ffmpeg_pad | tmdb | ai_generated",
  "badge": "ARTE · Original 2:3",
  "width": 940,
  "height": 1410,
  "timestamp_sec": null
}
```
…dann ist `#110` morgen im Frontend buchstäblich nur noch ein Button *„✨ Mit KI erstellen“* pro Tab (`Poster`, `Hintergrund`, `Logo`), dessen API-Antwort `1–3` neue Kandidaten-Objekte mit `source: "ai_generated"` und `mode: "staged"` in genau dasselbe Grid pusht und auswählt!

### 3. Vorab-Check für `logo.png` vs. `clearlogo.png` an der `#108`/`#110`-Schnittstelle

Kleiner, wichtiger Code-Befund aus `gui/mw_metadata.py` (Z. 1550–1554): Aktuell ist `role_bases["logo"] = "logo"` fest verdrahtet (schreibt `logo.png`), während `backdrop` bereits `validator.get_preferred_movie_backdrop_name(...)` nutzt. Für `#110` (wo Alex explizit `clearlogo.png` / Logo für den Medienserver im Blick hat): Emby, Jellyfin und Kodi erkennen `clearlogo.png` (und oft `logo.png` als Alias, Plex ignoriert lokale Logo-Dateien teils zugunsten interner Agents). In `#108` bleibt der Logo-Tab wie vereinbart unangetastet, aber `mode: "staged"` mit transparentem `.png`-Support in `_save_single_artwork_item` funktioniert sofort verlustfrei mit Alpha-Kanal für `#110` (und `#110` sollte dann `validator.get_preferred_movie_logo_name` analog zu `backdrop` ziehen).

### 4. Bibliotheks-Ausblick für Folge-Kette `#110` (Alternative zum Eigenbau)

Für `#110` (KI-Poster & automatische `clearlogo.png`-Erstellung) sollten wir keinen fragilen Eigenbau betreiben, sondern auf etablierte, lizenzsaubere Bausteine setzen:

| Aufgabe in `#110` | Empfohlene Bibliothek / Schnittstelle statt Eigenbau | Lizenz | Warum hoher Hebel für `#110`? |
| :--- | :--- | :--- | :--- |
| **Saubere `clearlogo.png` (Freigestellter Schriftzug mit echtem Alpha-Kanal `800×310 PNG`)** | **Weg 1 (Deterministisch & gestochen scharf, Top-Empfehlung als Basis):** **`Pillow`** (`ImageFont`, `ImageDraw`, `ImageFilter`) + 2–3 kuratierte **SIL Open Font License 1.1**-Schriften (z. B. *Plus Jakarta Sans* / *Cinzel* / *Oswald*) **oder** **`resvg-py` / `cairosvg`** (rendert ein vom LLM erzeugtes, typografisch gesetztes SVG-Titel-Logo mit Schatten/Kontur verlustfrei in ein gestochen scharfes transparentes `800×310` `clearlogo.png` — ohne ausgefranste KI-Buchstaben!). | `Pillow`: MIT-CMU; Fonts: SIL OFL 1.1; `cairosvg`: LGPLv3 / `resvg`: MPL-2.0 | Diffusions-Bildmodelle erzeugen oft keine echte PNG-Transparenz (malen Schachbrett-Muster!) und verschreiben sich bei deutschen Umlauten/langen Doku-Titeln. Ein **LLM-gesteuertes SVG -> PNG-Rendering** (LLM wählt Zeilenumbruch, Akzentfarbe passend zum Poster, Subtitel-Hierarchie) liefert 100 % Rechtschreibung + perfekten Alpha-Kanal in `< 1 s`! |
| **KI-Bild-Freistellung (falls KI-Raster-Logo per Bildmodell generiert wird)** | **`Pillow`** (Chroma-/Luminanz-Alpha-Matting auf rein schwarzem/weißem Prompt-Hintergrund) oder optional **`rembg`** (`onnxruntime` + `u2netp`, MIT-Lizenz — Achtung: ~150 MB Image-Gewicht, daher nur falls wirklich bildhafte Emblem-Logos gewünscht sind). | MIT | Spart schwere ML-Modelle im NAS-Container, wenn man entweder SVG->PNG nutzt oder das Bildmodell auf definiertem Kontrasthintergrund rendern lässt. |
| **KI-Poster (`2:3`) & KI-Backdrops (`16:9`) via API** | Direkter HTTPS-REST-Call (`urllib` / `httpx`, BSD-3) gegen **Google Gemini (`imagen-3` / `gemini-2.5-flash-image` mit nativem `aspectRatio: "2:3"` / `"16:9"`)** bzw. **OpenRouter**, Speicherung direkt in denselben `mode: "staged"`-Store aus `#108` + Re-Encode/Validierung über `Pillow` oder `ffmpeg`. | PSF / BSD-3 | Keine proprietären Mega-SDKs nötig (`google-genai` optional Apache-2.0, aber schlanker REST-Adapter hält `requirements.txt` winzig und erlaubt beide Provider hinter einer Schnittstelle). |

---

## 4. Zusammenfassendes Ranking für `#108`: Maximaler Effekt pro Zeile Code

1. **Platz 1 (Sofort bauen in `#108`, `0` neue Python-Pakete):**
   - **TMDb-Auto-Fehlmatch stoppen** bei Dokus ohne explizite `tmdb_id`.
   - **Lokale Schätze zuerst** (`ffprobe` `attached_pic` + Sidecar-Bilder im Ordner).
   - **SSRF-gehärteter Sender-Bildabruf + deklarativer CDN-URL-Upgrader** (ARTE/ARD echte `2:3`-Hochkant-Poster + Full-HD-`16:9` aus `url_website`).
   - **Single-Pass `ffmpeg`-Extraktion** (`16/36/58/78 %` + `thumbnail=n=24` + Dateigrößen-Schwarzbild-Schutz) inkl. **edlem `2:3`-Blur-Pad-Poster UND `2:3`-Vollbild-Crop als 1-Klick-Auswahl nebeneinander** sowie `↻ Andere Szenen` + `MM:SS`-Direktwahl.
   - **`mode: "staged"` Temp-Artifact-Store** als speicherschonendes Rückgrat für `#108` und nahtlose Steckdose für `#110`.
2. **Bewusst zurückstellen auf `#110`:**
   - `Pillow`, gebündelte Schriften, typografische Titel-Overlays, KI-Bildgenerierung und automatische `clearlogo.png`-Synthese (dort dann idealerweise mit dem SVG->PNG-Trick für 100 % saubere deutsche Typografie und echten Alpha-Kanal).

---

## 5. Offener Informationsbedarf (nicht blockierend für die Beratung, aber wertvoll vor der Detail-Implementierung)

Für die jetzige Richtungs- und Architekturentscheidung fehlt **nichts Blockierendes**. Vor dem Schreiben der konkreten CDN-Allowlist & URL-Upgrader-Tests im Implementierungsschritt lohnen sich zwei kurze, gezielte Live-Verifikationen durch den äußeren Agenten (mit Webzugriff):
1. **Exakte CDN-Hostnamen für die Bild-Allowlist (`BROADCASTER_IMAGE_CDN_DOMAINS`):** Kurze Live-Stichprobe je 1 aktuellen Sendungs-URL von `ARD`, `ZDF`, `ARTE`, `3sat`, `ORF`, `SRF` (welche exakten Bild-Hosts in `og:image` / JSON-LD erscheinen, z. B. `api-cdn.arte.tv`, `api.ardmediathek.de`, `images.ard.de`, `www.zdf.de`, `apasfiis.sf.apa.at`, `il.srgssr.ch`), damit die strikte Domain-Allowlist alle 6 Sender beim ersten Schuss abdeckt, ohne Wildcards öffnen zu müssen.
2. **Logo-Dateinamen-Konvention in `artwork_validators.py` (für die `#110`-Brücke):** Kurz gegenprüfen, ob `artwork_validators` für Emby/Jellyfin/Plex bereits eine `get_preferred_movie_logo_name`-Methode besitzt (`logo.png` vs. `clearlogo.png`), damit `#110` später exakt denselben Validator-Pfad nutzt.
