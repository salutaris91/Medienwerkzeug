# Gutachten `produktberater` — `ROADMAP #108`: Effektivster Doku-Artwork-Weg (im Zusammenspiel mit `#110`)

## Leitmaxime für `#108` + `#110`: Wo liegt der wahre Hebel — und wo der Engpass?

Der Engpass liegt nicht beim Schreiben von Python- oder JS-Code, sondern bei **Alex' Architektur-, Review- und Handtest-Zeit** sowie der langfristigen **Wartungsstabilität** gegen Änderungen externer Mediatheken. Gleichzeitig muss das Ergebnis in **Plex, Jellyfin und Emby** neben echten Kinofilmen bestehen, ohne wie ein verzerrter oder halb abgeschnittener TV-Mitschnitt zu wirken.

Die produktstrategische Kernantwort auf Alex' Frage (*„Was ist der effektivste Weg, womit kann man die besten Ergebnisse machen?“*) lautet:
- **Qualitäts-Maximum ohne neue Abhängigkeiten in `#108`:** Die Kombination aus **(A) echten redaktionellen `2:3`-Senderpostern** (wo über öffentliche Seiten-/CDN-Metadaten stabil erreichbar, v. a. `ARTE` & `ARD`) und **(B) einem kuratierten Dual-Angebot im `2:3`-Grid** (*unverzerrte `ffmpeg`-Blur-Pad-Poster-Karte* **plus** *randloser `ffmpeg`-`2:3`-Vollbild-Ausschnitt*) liefert im Alltag bessere Ergebnisse als jede komplexe Crop- oder Text-Automatik — bei **0 neuen Paketen** in [requirements.txt](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/requirements.txt) und ohne Rebuild des Gate-A2-Worker-Images.
- **Saubere Aufgabenteilung mit `#110`:** Jegliche Typografie-Generierung (Schriften, Titel-Layout, `Pillow`) gehört **nicht** als Notbehelf auf `#108`-Poster, sondern gebündelt in die direkt folgende KI- & `clearlogo.png`-Kette `#110`.

---

## 1. Poster-Strategie (`2:3`): Bewertung der Prioritäten-Kaskade & Gesamtkosten über `#108` + `#110`

### Direkter Vergleich der Stufen

| Stufe / Ansatz | Visueller Alltags-Wert im Medienserver | Treffsicherheit bei TV-Dokus | Gesamtkosten (`#108` + `#110`, inkl. Alex-Review & Wartung) | Urteil `produktberater` |
| :--- | :--- | :--- | :--- | :--- |
| **Stufe A: Echte `2:3`-Senderposter** (`ARTE` `940×1410`, `ARD` `2x3` / JSON-LD) | **10/10** — Echtes Editorial-Hochkant-Cover vom Sender-Grafiker, auf Augenhöhe mit TMDb-Kinopostern. | **Hoch bei `ARTE`/`ARD`**, selten/fehlend bei `ZDF`/`3sat` & unmöglich bei Offline-Dateien. | **Niedrig**, *solange* wir uns strikt auf das bereits geladene HTML/JSON-LD von `url_website` ([mw_metadata.py](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/mw_metadata.py#L3720-L3766)) + fehlertolerante CDN-Größenmuster mit Dimensions-Check beschränken. | **Pflicht-Stufe 1 (Top-Priorität & Default-Vorauswahl, wenn verfügbar).** |
| **Stufe B1: `ffmpeg`-Blur-Pad-Poster-Karte (`1000×1500`)** ohne eigenen Text | **7,5/10** — Mit guter optischer Fassung sauber und ruhig; wirkt bei sehr bunten Bildern etwas nach „TV-Karte“, rettet aber jedes eingebrannte Sender-Logo. | **100 %** — Schneidet niemals Gesichter, Gesprächspartner, Bauchbinden oder im `16:9`-Senderbild eingebrannte Sendungstitel („terra X“, „die story“) ab. | **Minimal** — `ffmpeg` inkl. `scale`, `crop`, `gblur`, `eq`, `overlay` ist im [Dockerfile](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/Dockerfile#L4-L15) verifiziert installiert. Keine neue Dependency. | **Pflicht-Fallback (sicherer Default, sobald Stufe A fehlt).** |
| **Stufe B2: Randloser `2:3`-Vollbild-Crop** (`ffmpeg` Center-Crop vs. `smartcrop.py`) | **9/10 bei textfreien Motiven** (Natur, Porträt, Architektur aus Video-Szene); **2/10 bei Text-Thumbnails** (schneidet ~63 % der Breite und damit jeden Titel links/rechts ab). | **Motivabhängig (~50/50)** — Als blinder Allein-Automatismus unbrauchbar, als **wählbare Zusatz-Kachel neben B1** dagegen extrem stark. | **`ffmpeg`-Center-Crop: Minimal** (1 weiterer Filter-Aufruf). **`smartcrop.py` + `Pillow`: Hoch** bei schwachem TV-Nutzen (Entropie-Fokus springt oft auf Senderlogos oder Bücherregale statt Gesichter, siehe [marktrecherche.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/marktrecherche.md#L28)). | **JA als Dual-Angebot per `ffmpeg` neben B1; VETO gegen `smartcrop.py`.** |
| **Stufe B3: Typografische `Pillow`-Karte** (Titel + Sender-Badge analog Kometa) | **6/10 bis 8/10** — Nur auf garantiert textfreien Rohbildern hübsch; auf `ARD`/`ZDF`-Thumbnails mit bereits eingebranntem Titel entsteht **Doppel-Text-Salat**. | **Fehleranfällig** bei deutschen Überlängen (*„Reihe: Langer Titel – Untertitel (Teil 2/3)“*) und Bildern mit vorhandenem Sender-Schriftzug. | **Hoch** — Neues Paket `Pillow` + gebündelte OFL-Schriftdatei + Docker-/Gate-A2-Worker-Image-Update + hohes Review-/Handtest-Gewicht für Typo-Edge-Cases. | **VETO für `#108` (unnötige Komplexität & Redundanz zu `#110`).** |

### Warum das Dual-Angebot (B1 + B2 nebeneinander im Grid) jede Crop-Heuristik schlägt
Statt viel Entwicklungs- und Review-Zeit in fehleranfällige Bildanalyse zu stecken, nutzen wir die Tatsache, dass Alex Schritt 3 ohnehin im Assistenten durchläuft:
- Ein Mensch erkennt in **0,3 Sekunden**: *„Im ZDF-Senderbild steht groß ‚terra X‘ über die ganze Breite → vorausgewählte Poster-Karte (B1) behalten“* vs. *„Szene 2 zeigt einen Eisbären im Hochformat-Zentrum ohne Text → 1 Klick auf den randlosen `2:3`-Vollbild-Ausschnitt (B2)“*.
- **Wichtige Kuratierungs-Grenze gegen Auswahl-Ermüdung:** Nicht aus allen 5 `16:9`-Quellen stur je 2 Poster (= 10 fast gleiche Kacheln) rendern, sondern das `Poster (2:3)`-Grid auf **ca. 5–6 hochwertige Kandidaten** begrenzen:
  1. Natives `2:3`-Senderposter (falls Stufe A erfolgreich — **Default `✓`**).
  2. `2:3`-Poster-Karte (Blur-Pad) aus dem `16:9`-Senderbild (**Default `✓`**, falls Stufe A fehlt — weil garantiert kein Sendertext abgeschnitten wird).
  3. Randloser `2:3`-Vollbild-Ausschnitt aus dem `16:9`-Senderbild.
  4. Randlose `2:3`-Vollbild-Ausschnitte (plus optional 1 Blur-Pad-Karte bei reinen Offline-Videos ohne Senderbild) aus den **besten 2–3 Video-Szenen** — denn Video-Szenen sind im Gegensatz zu Sender-Thumbnails meist textfrei und wirken als randloser `2:3`-Beschnitt oft wie echte Foto-Cover!

### Gesamtkosten-Rechnung `Pillow` vs. `ffmpeg`-only über `#108` + `#110` hinweg
Gemäß unserer Hausregel bewerten wir Bibliotheken nach Gesamtkosten über beide geplanten Ketten:
- **Wann lohnt `Pillow` wirklich?** Spätestens in **`#110`**, *falls* wir dort ein deterministisches Fallback-`clearlogo.png` (saubere Typografie auf echtem Alpha-Kanal `800×310`) oder exaktes Alpha-Bounding-Box-Trimming (`Image.getbbox()`) für KI-generierte Logos bauen. Dort ist `Pillow` (MIT-CMU-Lizenz) einem fragilen `ffmpeg drawtext`-Eigenbau haushoch überlegen.
- **Warum ist `ffmpeg`-only in `#108` trotzdem klar überlegen?**
  1. Das Argument gegen `Pillow` in `#108` ist nicht `pip install Pillow`, sondern die **fachliche Fehlanpassung von Text-Overlays auf TV-Vorschaubildern**: Ohne OCR weiß das Backend nicht, ob das ZDF/ARD-Bild bereits einen riesigen Titel trägt.
  2. Plex, Jellyfin und Emby zeigen den Titel ohnehin unter jeder Poster-Kachel und auf der Detailseite über `clearlogo.png` (`#110`).
  3. Bleibt `#108` komplett auf `ffmpeg` + Python-Stdlib, entfällt in `#108` jedes Dependency-/Docker-/Worker-Image-Risiko (kein Klasse-B-Paket-Overhead, schlanker Gate-A2-Lauf), und wir ziehen `Pillow` in `#110` genau dann herein, wenn das Logo-Konzept feststeht.

---

## 2. Hintergrundbilder (`16:9`) & Schritt-3-UX: *Table Stakes* vs. Ballast

### Zwingende *Table Stakes* für `#108` (ohne diese wirkt die Lösung im Alltag halbfertig)

1. **Ende des falschen TMDb-Auto-Matches bei Nicht-TMDb-Dokus (Kritischer Alltags-Bugfix!):**
   - Heute fällt `resolve_movie_artwork_candidates()` ([mw_metadata.py](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/mw_metadata.py#L1265-L1336)) ohne `tmdb_id` auf eine TMDb-Freitextsuche zurück und wählt `results[0]` vor — was bei Dokus mit generischen Titeln (*„Aufbruch“*, *„Die Flut“*) fremde Spielfilm-Poster unterschiebt oder ohne `TMDB_API_KEY` leerläuft.
   - **Pflicht in `#108`:** Liegt aus Schritt 2 **keine explizit gewählte `tmdb_id`** vor (Mediathek-Treffer, manueller Modus, lokale Aufnahme), wird **keine** automatische TMDb-Freitext-Vorauswahl mehr ausgeführt. Stattdessen lädt Schritt 3 direkt Sender-Artwork + lokale `ffmpeg`-Szenen. Die manuelle TMDb-Suchleiste oben in Schritt 3 ([film_wizard.js](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/static/js/film_wizard.js#L2650-L3155)) bleibt unverändert nutzbar, falls Alex für eine große Kino-Koproduktion doch gezielt TMDb abfragen möchte.
2. **Offizielles `16:9`-Senderbild (Platz 1) + 4 Schwarzbild-gefilterte `ffmpeg`-Szenen im bestehenden Multi-Select:**
   - Die Persistenz für mehrere geordnete Hintergrundbilder (`mode == "multi"`, `fanart.jpg`, `fanart-1.jpg`, … bis 10 Stück) existiert in `apply_movie_artwork_overrides()` ([mw_metadata.py](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/mw_metadata.py#L1535-L1616)) bereits komplett.
   - **Warum beides zusammen unverzichtbar ist:** Das Senderbild liefert das offizielle Key-Visual, trägt aber oft Text; die 4 `ffmpeg`-Szenen liefern **textfreie `16:9`-Szenenbilder**, die sich auf der Detailseite von Jellyfin/Emby/Plex hervorragend als ruhiger Hero-Hintergrund abwechseln.
   - **Qualitäts-Mindeststandard der Extraktion:** Schneller Keyframe-Seek (`-ss` vor `-i`, Ziel `< 1,5 s` gesamt) an 4 verteilten Punkten im sicheren Hauptteil (**ca. 15 %, 35 %, 55 %, 75 %** der Laufzeit — umschifft Sender-Idents am Anfang und Abspänne am Ende), abgesichert durch `thumbnail`-Filter / Helligkeits-Check gegen Schwarzblenden sowie Fallback für sehr kurze Clips.
3. **Klare, ruhige Quellen- & Format-Labels an jeder Kachel:**
   - Da Sender-Originale, lokal erzeugte Poster-Karten, `2:3`-Crops und Video-Szenen in einem Grid zusammenkommen, braucht jede Kachel ein kompaktes Metadaten-Label (z. B. `Sender · 2:3`, `Poster-Karte · 2:3`, `Ausschnitt · 2:3`, `Sender · 1920×1080`, `Video-Szene · 18:40`), plus Layout-stabile Auswahlrahmen gemäß [marktrecherche.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/marktrecherche.md#L46-L49).
4. **1-Klick-Button „Andere Szenen laden“ (Offset-Shift ohne Formular-Ballast):**
   - **Empfehlung: Als leichter Table Stake aufnehmen!** Bei Dokus zeigen 4 feste Zeitpunkte mit Pech viermal denselben Interview-Sessel oder eine Bauchbinde. Ein einziger Button *„Andere Szenen laden“* verschiebt die Stichproben-Prozente (z. B. `+7 %` Offset -> 22/42/62/82 %) und liefert in ~1 Sekunde 4 frische Einstellungen — null Formular-Validierung, null Medienbruch, riesiger Alltags-Nutzen.

### Explizite Vetos gegen unnötigen Ballast in `#108`

1. **VETO gegen ein manuelles `MM:SS`-Zeitpunkt-Eingabefeld (sowie Videoplayer / Timeline-Scrubber / Sprite-Sheets):**
   - *Produktbegründung:* Um `24:15` in ein Textfeld einzutippen, müsste Alex die Videodatei erst außerhalb des Medienwerkzeugs in VLC öffnen, durchspulen, die Zeit ablesen und abtippen — und im Code bräuchten wir Zeit-Parsing, Laufzeit-Grenzprüfung, Fehler-UI und Sonderlogik, damit manuell gezogene Einzelbilder beim Nachladen nicht überschrieben werden. Der 1-Klick-Button *„Andere Szenen laden“* löst 95 % aller *„ungünstiger Frame“*-Fälle direkt im Browser in 1 Sekunde; für die restlichen 5 % existiert der Datei-/Clipboard-Upload bereits heute.
2. **VETO gegen das Anzapfen undokumentierter interner Sender-GraphQL-/Portal-APIs:**
   - Nur das ohnehin geladene HTML/JSON-LD von `url_website` plus fehlertolerante URL-Größenmuster auf bereits gefundenen `ARTE`/`ARD`-Bild-URLs (mit stummem Fallback auf Stufe B, falls ein CDN `404` oder kein Hochkant-Format liefert). Keine sender-spezifischen API-Clients, die bei Portal-Relaunches brechen.
3. **VETO gegen Base64-Transport ganzer Kandidaten-Sets durch Browser-State und JSON-Requests:**
   - 6 Poster + 5 Full-HD-Szenen als Base64-Data-URLs würden Schritt 3 und `POST /api/process` mit zweistelligen Megabyte-Payloads belasten. Serverseitige, kurzlebige Kandidaten-Referenzen im Backend halten das UI sofort reaktionsschnell und nutzen bestehende Upload-Pfade nur für echte Nutzer-Uploads.

---

## 3. Minimale Use-Cases (3 reale Alltagsszenarien)

### Szenario (a): Aktuelle `ARTE`- oder `ARD`-Doku (mit aktivem `url_website` & `2:3`-Sender-Asset)
1. **Ausgangslage:** Alex wählt in Schritt 2 eine aktuelle `ARTE`-Doku aus der Mediathek-Suche (`url_website` vorhanden, keine `tmdb_id`).
2. **Systemverhalten beim Wechsel auf Schritt 3:** Kein falscher TMDb-Treffer. Das Backend liest `url_website`, gewinnt das echte `2:3`-Hochkant-Cover (`940×1410`) sowie das `16:9`-Senderbild (`1920×1080`) und extrahiert parallel in ~1 s 4 scharfe, nicht-schwarze `16:9`-Video-Szenen.
3. **Ergebnis & Klickaufwand:**
   - Reiter **Poster (`2:3`):** Echtes `ARTE`-Hochkant-Poster liegt vorausgewählt (`✓`) auf Platz 1 (daneben Alternativen aus Senderbild/Video).
   - Reiter **Hintergrund (`16:9`):** Offizielles `16:9`-Senderbild + 4 textfreie Video-Szenen stehen im Multi-Select bereit.
   - **Aufwand für Alex:** **0 bis 1 Klick** -> Katalog-Qualität wie bei einem Streaming-Dienst.

### Szenario (b): `ZDF`- oder `3sat`-Doku (aktives `url_website`, aber nur `16:9`-Senderbild)
1. **Ausgangslage:** Eine `ZDF`/`3sat`-Doku liefert über `og:image` ein hochauflösendes `16:9`-Vorschaubild mit eingebranntem Sendungstitel, aber kein natives `2:3`-Poster.
2. **Systemverhalten beim Wechsel auf Schritt 3:** Stufe A findet kein Hochkant-Original und fällt automatisch auf Stufe B zurück.
3. **Ergebnis & Klickaufwand:**
   - Reiter **Poster (`2:3`):** Auf Platz 1 liegt vorausgewählt (`✓`) die **`2:3`-Poster-Karte (Blur-Pad)** des ZDF-Bilds (Titel vollständig lesbar!), direkt daneben der **randlose `2:3`-Vollbild-Ausschnitt** des Senderbilds sowie `2:3`-Kandidaten aus den besten Video-Szenen.
   - Reiter **Hintergrund (`16:9`):** ZDF-`16:9`-Bild + 4 Video-Szenen im Multi-Select.
   - **Aufwand für Alex:** **0 Klicks**, wenn die Poster-Karte passt — oder **1 Klick** auf einen randlosen `2:3`-Szenen-Ausschnitt, falls er ein textfreies Vollbild-Motiv bevorzugt (bzw. 1 Klick auf *„Andere Szenen laden“*, falls gerade nur Studio-Köpfe zu sehen sind).

### Szenario (c): Depublizierte Mediathek-Sendung (`404`/`410`) oder lokale TV-/SAT-Aufnahme ohne Online-Bild
1. **Ausgangslage:** Ältere NAS-Aufnahme ohne `tmdb_id`; `url_website` fehlt oder liefert `404`.
2. **Systemverhalten beim Wechsel auf Schritt 3:** Kein Fehler-Banner wegen fehlendem Online-Bild; das System nutzt geräuschlos die lokale `ffmpeg`-Extraktion.
3. **Ergebnis & Klickaufwand:**
   - Reiter **Poster (`2:3`):** Zeigt aus den Video-Szenen erzeugte `2:3`-Poster-Karten und randlose `2:3`-Vollbild-Ausschnitte (erster Kandidat vorausgewählt `✓`).
   - Reiter **Hintergrund (`16:9`):** Zeigt 4 verteilte, Schwarzbild-gefilterte `16:9`-Szenen aus dem Video (Szene 1 vorausgewählt `1`, Szene 2 mit 1 Klick als `2` zubuchbar) + Button *„Andere Szenen laden“*.
   - **Aufwand für Alex:** **0 bis 2 Klicks** statt manuellem Screenshot-Export in VLC — und ab `#110` dockt genau hier optional der KI-Poster-/Logo-Generator an.

---

## 4. Klare Produktempfehlung & kritische Entscheidungsfragen für Alex

### Produktempfehlung in 4 Sätzen
Setze `#108` komplett **ohne neue Python-Pakete (`ffmpeg` + Python-Stdlib)** als dreistufige Qualitäts-Pipeline um: **(1)** falschen TMDb-Auto-Match ohne `tmdb_id` abschalten, **(2)** echte `2:3`- und `16:9`-Senderbilder aus `url_website` (inkl. `ARTE`/`ARD`-CDN-Hochkant) ausschöpfen, und **(3)** lokal per `ffmpeg` sowohl **4 Schwarzbild-gefilterte `16:9`-Szenen** (inkl. *„Andere Szenen laden“*-Button) als auch ein **kuratiertes Dual-Angebot im `2:3`-Poster-Grid** (*Blur-Pad-Poster-Karte* + *randloser `2:3`-Vollbild-Ausschnitt*) bereitstellen. Verzichte in `#108` bewusst auf `Pillow`-Textposter, `smartcrop.py` und `MM:SS`-Zeitformulare: Das hält den Gate-A2-Lauf und dein Review schlank, verhindert doppelte Titel auf Senderbildern und überlässt Typografie/KI sauber der Folge-Kette `#110`.

### Kritische Entscheidungsfragen an Alex (vor Planungs-/Umsetzungsstart)
1. **Poster-Grid (`2:3`): Dual-Angebot ohne Text-Overlay bestätigen?**
   Gehst du mit dem empfohlenen Weg mit — echte `2:3`-Senderposter zuerst, und darunter als lokaler Fallback **beide `ffmpeg`-Varianten zur Auswahl** (*unverzerrte `2:3`-Poster-Karte* als sicherer Default + *randloser `2:3`-Vollbild-Ausschnitt* für textfreie Motive), während Text-/Logo-Generierung komplett in `#110` bleibt?
2. **Default-Vorauswahl bei `16:9`-Hintergrundbildern (1 oder 2 Bilder)?**
   Soll bei Nicht-TMDb-Dokus im Reiter *Hintergrund (`16:9`)* standardmäßig **nur 1 Bild** vorausgewählt sein (Platz `1`: Senderbild bzw. erste Szene, weitere per Klick), oder sollen — passend zu deinem Wunsch *„Hintergrundbild ein oder zwei“* — gleich **2 Bilder** vorausgewählt werden (`1` = offizielles `16:9`-Senderbild + `2` = erste textfreie Video-Szene als `fanart-1.jpg`), sobald beides vorliegt? *(Empfehlung `produktberater`: **2 vorauswählen**, wenn Senderbild + Video-Szene vorhanden sind; bei reinen Offline-Dateien 1 Szene vorauswählen.)*
3. **Szenen-Nachschub: Reicht der 1-Klick-Button „Andere Szenen laden“?**
   Folgt die Umsetzung der Empfehlung, statt eines manuellen `MM:SS`-Zeitfelds (VLC-Medienbruch) nur einen schnellen 1-Klick-Button **„Andere Szenen laden“** (versetzte Video-Zeitpunkte in ~1 s) einzubauen?

### Offener Informationsbedarf
- **Code-, Markt- & Machbarkeits-Fakten:** **Kein offener Informationsbedarf.** Alle für die Produkt- und Scope-Bewertung nötigen Fakten zu Systempaketen ([Dockerfile](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/Dockerfile)), Python-Dependencies ([requirements.txt](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/requirements.txt)), Multi-Backdrop-Persistenz & Mediathek-SSRF-Schutz ([mw_metadata.py](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/mw_metadata.py)), Schritt-3-Aufruf ([film_wizard.js](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/static/js/film_wizard.js), [search_api.py](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/api/search_api.py)) und Markt-Referenzen ([marktrecherche.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/marktrecherche.md)) sind verifiziert vorhanden.
- **Schnittstellen zu den Nachbarrollen dieser Runde:**
  - An `grafiker`: Feintuning der `ffmpeg`-Blur-Pad-Karte (`1000×1500`), damit sie hochwertig statt nach „Screenshot-Balken“ wirkt (optische Vertikal-Position, Blur-Stärke, Abdunklung, feine Trennkante).
  - An `advocatus`: Exakte CDN-Domain-Allowlist für den Bildabruf außerhalb von `MEDIATHEK_URL_DOMAINS` (`api-cdn.arte.tv`, `api.ardmediathek.de`, `images.ard.de`, …) sowie Temp-Token-Lebenszyklus zwischen Schritt 3 und `POST /api/process`.
