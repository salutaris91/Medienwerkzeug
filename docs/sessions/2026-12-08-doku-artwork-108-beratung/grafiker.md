# UI/UX- & Visuelles-Design-Gutachten (`grafiker`) — `ROADMAP #108`: Doku-Artwork ohne TMDb

> **Pflicht-Hinweis zur Designsprache (`docs/designsprache.md`):** Im Arbeitsverzeichnis (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108`) existiert keine `docs/designsprache.md` (geprüft, ohne außerhalb des Worktrees zu suchen). Dieses Gutachten stützt sich daher verbindlich auf das bestehende Token-System und die fünf Projekt-Themes (`theme-deep-space`, `theme-nordic-slate`, `theme-amber-warmth`, `theme-apple-black`, `theme-superfood-light`) sowie die bestehenden Assistenten-Klassen `.mw-wizard-*` / `.mw-wizard-artwork-*` in `gui/static/style.css` (Z. 1–180, 4409–4445, 5158–5237) und `gui/static/js/film_wizard.js` (Z. 482–510, 2386–2715). Jede gezielte CSS-Abweichung vom Ist-Stand ist unten explizit begründet; die Interaktions- und Barrierefreiheits-Regeln berücksichtigen **Modern Web Guidance** (`card`, `tabs`, `forms`, `accessibility`).

---

## 1. Visuelle Qualität im Medienserver-Regal (`2:3`-Poster neben echten Filmplakaten)

### 1.1 Diagnose: Warum ein naives, geometrisch zentriertes Blur-Pad „billig“ wirkt

Wenn ein `16:9`-Vorschaubild in Plex, Jellyfin oder Emby unverzerrt auf eine `2:3`-Leinwand (`1000×1500 px`) gesetzt wird, scheitern einfache Postprocessing-Skripte visuell an drei wahrnehmungspsychologischen Fehlern:

1. **Geometrische Mitte statt optischer Schwerpunkt (Dreiteilungs-Falle):**
   Ein auf `1000×562 px` skaliertes `16:9`-Motiv lässt vertikal `938 px` Restfläche übrig. Zentriert man es mathematisch bei `y = 469 px`, entstehen oben (`469 px`) und unten (`469 px`) zwei exakt gleich große, tote Unschärfebalken. Das menschliche Auge liest die Kachel im `2:3`-Regal nicht mehr als vertikale Plakat-Einheit, sondern als drei horizontale Streifen (*Balken – TV-Screenshot – Balken*). Zudem liegt das optische Zentrum einer Hochkantfläche ~4–6 % oberhalb der mathematischen Mitte: Ein mittiges Motiv wirkt optisch „nach unten durchgesackt“ und kollidiert in Plex/Jellyfin visuell mit den Fortschrittsbalken und Overlays am unteren Kartenrand.
2. **Schwache Figur-Grund-Trennung (zu kleines Blur-Sigma & fehlende Luminanz-Dämpfung):**
   Bei kleinem Weichzeichner (`sigma < 25`) bleiben im oberen und unteren Hintergrundband hochfrequente Geisterkonturen von Köpfen, Senderlogos (`ZDF`, `ARTE`) oder Bauchbinden erkennbar. Diese konkurrieren mit dem scharfen Hauptmotiv um den Fokalpunkt (visuelles Flimmern). Behält der Hintergrund zudem `100 %` Helligkeit und Sättigung des Originals, verschmilzt das scharfe Mittelbild bei hellen Tag-/Schnee-/Studioszenen konturlos zu einer matschigen Fläche.
3. **Ungefasste Schnittkante:**
   Ohne feine Tonwerttrennung an der Ober- und Unterkante des `16:9`-Motivs entsteht entweder eine harte, technisch wirkende Pixelkante (bei dunklen Hintergründen) oder ein diffuses Ausbluten (bei gleich hellen Flächen) — beides signalisiert „automatischer Notbehelf“ statt „kuratierte Medienkarte“.

### 1.2 Exakte visuelle Parameter für eine hochwertige `ffmpeg`-Poster-Karte (`1000×1500 px`, `0` neue Pakete)

Mit den bereits im Container vorhandenen `ffmpeg`-Filtern (`scale`, `crop`, `gblur`, `eq`, `drawbox`, `overlay`) lässt sich ein `16:9`-Bild in eine ruhig proportionierte, regalwürdige `2:3`-Poster-Karte verwandeln:

| Parameter / Ebene | Exakter Zielwert | Visuelle & funktionale Begründung |
| :--- | :--- | :--- |
| **Zielauflösung** | `1000×1500 px` (`2:3`, JPEG `q:v 2` / ~92 %) | Natives Referenzmaß von Plex, Jellyfin, Emby und TMDb; verhindert clientseitiges Nachskalieren und Treppenartefakte. |
| **Ambient-Hintergrund (`bg`)** | `scale=1000:1500:force_original_aspect_ratio=increase,crop=1000:1500` | Zoomt formatfüllend ins Vollbild ein, sodass keinerlei schwarze Außenränder entstehen und die lokale Farbwelt des oberen/unteren Bildrands nahtlos fortgeführt wird. |
| **Weichzeichnung (`gblur`)** | `gblur=sigma=48` (mind. `42–52`) | Löst Gesichter, Senderlogos und Einblendungen vollständig in weiche, atmosphärische Farbverläufe auf (null Geistertext), bewahrt aber das charakteristische Farbschema der Doku als Wiedererkennungsanker im Regal. |
| **Tonwert- & Farbtrennung (`eq`)** | `eq=brightness=-0.14:contrast=0.92:saturation=0.82` | Senkt Luminanz und Chrominanz des Passepartouts gezielt ab. Der Hintergrund tritt räumlich zurück (Tiefenstaffelung), das ungedämpfte `16:9`-Motiv leuchtet als klarer Fokalpunkt nach vorn. |
| **Vordergrund-Skalierung (`fg`)** | `scale=1000:562:flags=lanczos` | Gerade Pixelhöhe (`562 px`) für sauberes YUV-Chroma-Subsampling; `lanczos` bewahrt Mikroschärfe in Gesichtern und feiner Sender-Typografie. |
| **Optischer Schwerpunkt (`y`-Offset)** | `overlay=0:404` (`-65 px` bzw. `4,3 %` über der Mitte `469 px`) | Teilt den vertikalen Weißraum im ruhigen Verhältnis **oben `404 px` : unten `534 px` (`~1 : 1,32`)**. Das Motiv rückt auf Augenhöhe benachbarter Kinoposter-Gesichter; der tiefere dunkle Sockel verleiht der Karte Standfestigkeit und hält die untere Overlay-Zone der Medienserver (Fortschrittsbalken, Badges) frei. |
| **Kantenfassung (ohne Kitsch-Rahmen)** | Weicher Kontaktschatten (`±12 px` vertikal, `black@0.38`, `gblur=sigma=10`) + `1 px` feine Lichtkante (`white@0.10` oben/unten via `drawbox`) | Vermeidet dicke weiße „Fotoalbum-Rahmen“, trennt Vorder- und Hintergrund aber sowohl bei Nachtaufnahmen (durch die `10 %`-Haarlinie) als auch bei hellen Studioszenen (durch den weichen Kontaktschatten) messerscharf. |

### 1.3 Direktvergleich im Regal: Echtes Sender-`2:3` vs. Poster-Karte vs. Vollbild-Ausschnitt vs. Typo-Karte

1. **Echtes redaktionelles Sender-`2:3` (`ARTE 940×1410`, `ARD image-service 2x3`):**
   **Visuelle Referenz (10/10).** Redaktionell komponiertes Hochkant-Motiv mit abgestimmter Typografie — im Medienserver-Regal von einem TMDb-Kinoposter nicht zu unterscheiden. Muss immer **Platz 1 (vorausgewählt)** einnehmen, sobald verfügbar.
2. **Veredelte `ffmpeg`-Poster-Karte (`16:9` unverzerrt mit `y=404`, `sigma=48`, `brightness=-0.14`):**
   **Verlässlichster Default ohne Sender-`2:3` (8/10).** `0 %` Informationsverlust: Kein Interviewpartner am Bildrand, kein eingebrannter Sendungstitel („Terra X“, „die story“) und keine Grafik wird jemals angeschnitten. Durch den gedämpften Ambient-Fond fügt sich die Karte ohne grelle Fremdfarben ins dunkle wie helle Medienserver-UI ein.
3. **Randloser `2:3`-Vollbild-Ausschnitt (`crop=ih*2/3:ih`):**
   **Hochrisiko-Kandidat mit Spitzenpotenzial (9/10 bei Natur/Einzelporträt, 2/10 bei TV-Titelkarte/Dialog).** Ein `2:3`-Crop aus `16:9` verwirft physikalisch **62,5 % der Bildbreite** (`1 - (9/16 × 2/3) = 10/16`). Bei zentrierten Landschafts-, Tier- oder Einzelporträt-Aufnahmen wirkt das randlose Vollbild deutlich filmischer als jede Poster-Karte. Sobald jedoch Text im `16:9`-Senderbild steht oder zwei Personen im Halbnah-Gespräch zu sehen sind, halbiert der Beschnitt Gesichter und Wörter. Auch `smartcrop.py` löst das nicht zuverlässig, weil reine Kanten-/Entropie-Heuristiken ohne Gesichtserkennung regelmäßig auf kontrastreiche Bücherregale oder das Senderlogo oben rechts fokussieren.
4. **Typografische Editorial-Karte (`Pillow` + SIL-OFL-Font, Kometa-Muster):**
   **Für `#108` klar abzulehnen -> gehört in Folge-Kette `#110`.** Neben dem Abhängigkeits- und Container-Aufwand besteht ein akutes **visuelles Doppelungs-Risiko**: Viele `16:9`-Senderbilder (`og:image` bei ZDF, ARD, 3sat, ARTE) enthalten bereits gestaltete Sendungstitel im Bild. Rendert ein Backend blind einen zweiten Titel darüber, entsteht unleserlicher Typo-Salat; zudem brechen lange deutsche Doku-Doppeltitel (`Reihe: Haupttitel – Untertitel`) ohne manuelle Kontrolle oft unästhetisch um.

### 1.4 Bewertung der Side-by-Side-1-Klick-Auswahl im `Poster (2:3)`-Grid

**Klare Empfehlung: Unbedingt umsetzen — das ist der größte Qualitäts- und UX-Hebel in `#108`.**
Statt im Backend heuristisch erraten zu wollen, ob ein `16:9`-Bild textfrei und mittig genug für einen randlosen `2:3`-Crop ist, delegieren wir diese rein ästhetische Entscheidung über **visuelles Erkennen statt Raten** ans Grid — mit einem 100 % bruchsicheren Default für den Zero-Click-Durchlauf:

- **Fall A — Sender liefert echtes `2:3` + `16:9` (z. B. ARTE, oft ARD):**
  `[1: Sender · 2:3 ✓ vorausgewählt]` · `[2: Poster-Karte · Sender]` · `[3: Ausschnitt · Sender]` · `[4–5: Poster-Karte · Video-Szene 1/2]`
- **Fall B — Sender liefert nur `16:9` (z. B. ZDF, 3sat):**
  `[1: Poster-Karte · Sender ✓ vorausgewählt]` (nie kaputtgeschnitten -> sicher für blindes „Weiter“) · `[2: Ausschnitt · Sender]` (sofort sichtbares 1-Klick-Upgrade, falls das Motiv mittig & textfrei ist!) · `[3–5: Poster-Karte & Ausschnitt aus besten Video-Szenen]`
- **Fall C — Rein lokale Videodatei ohne Mediathek-/TMDb-Quelle:**
  `[1: Poster-Karte · Szene 1 ✓ vorausgewählt]` · `[2: Ausschnitt · Szene 1]` · `[3–6: Weitere Video-Szenen als Poster-Karte / Ausschnitt]`

---

## 2. Schritt-3-Informationshierarchie & Interaktionsdesign

### 2.1 Referenz-Pflicht: Reale Präzedenzfälle aus dem Dossier (`marktrecherche.md`)

1. **Plex Poster Picker & Vimeo Thumbnail-Auswahl** *(übergebene Referenz aus `marktrecherche.md` §1.4)*:
   - **Übernommen:** Flaches, sofort vergleichbares Auswahl-Grid im echten Ziel-Seitenverhältnis (`2:3` bzw. `16:9`) mit gesetzter Vorauswahl auf Platz 1 (Zero-Click-Workflow) sowie einer leichtgewichtigen Nachzieh-Aktion für andere Video-Zeitpunkte, falls die 4 Erstvorschläge nicht gefallen.
   - **Bewusst ignoriert:** Eingebetteter Videoplayer, Timeline-Scrubber und Frame-Sprite-Sheets. Im `880 px` breiten Assistenten-Modal (`max-height: 90vh`, Grid `max-height: 290px`, `style.css:4344, 4420`) würde ein Video-Scrubber das Kachel-Grid verdrängen und die kognitive Last für eine 3-Sekunden-Entscheidung unnötig vervielfachen.
2. **Pinchflat / TubeArchivist + Jellyfin Bibliotheks-Darstellung** *(übergebene Referenz aus `marktrecherche.md` §1.1–1.2)*:
   - **Übernommen:** Konsequente Rollentrennung zwischen `2:3`-Regal-Poster und textfreien `16:9`-Detailseiten-Hintergründen (`fanart.jpg`, `fanart-1.jpg`, … über das bereits vorhandene Multi-Select-Nummerierungs-Pattern `✓ 1`, `✓ 2`) sowie das Ambient-Blur-Pad als verlustfreies Rückgrat.
   - **Bewusst ignoriert:** Starres Headless-Postprocessing ohne Wahlmöglichkeit und ohne optischen `y`-Offset; wir stellen Poster-Karte und Vollbild-Ausschnitt transparent nebeneinander.
3. **YouTube Studio & tinyMediaManager (tMM)** *(übergebene Referenz aus `marktrecherche.md` §1.4)*:
   - **Übernommen:** Das Dreigespann aus *Offiziellem Quellenbild + 4 automatisch aus dem sicheren Laufzeitkorridor (`~12 %–82 %`, mit `thumbnail`-Filter gegen Schwarzblenden/Idents) gezogenen Video-Szenen + Eigenem Datei-Upload* auf derselben Auswahlfläche.
   - **Bewusst ignoriert:** Die dichte tMM-Experten-Tabellenansicht mit Scraper-Checkboxen und Auflösungsfiltern; wir verdichten die Metadaten pro Kachel auf ein einziges ruhiges Badge.

### 2.2 Ruhige, barrierefreie Quellen-Kennzeichnung & notwendige Korrekturen am Bestands-CSS

Bei der Prüfung von `gui/static/style.css` (Z. 1–180, 4409–4436) gegen **Modern Web Guidance** (`card`, `tabs`, `accessibility`) zeigten sich **drei konkrete Ist-Schwachstellen**, die wir für gemischte Quellen über alle 5 Themes sauber beheben sollten:

1. **Vermeidung von Micro-Layout-Shift bei Kachel-Auswahl (Begründete Abweichung von `style.css:4423, 4430`):**
   - *Ist-Problem:* `.mw-wizard-artwork-tile` hat `border: 2px solid var(--border-light)`, wechselt bei `.selected` aber auf `border: 3px solid var(--accent)`. Trotz `box-sizing: border-box` schrumpft die Bild-Innenfläche beim Klicken um `2 px` in Breite und Höhe, wodurch `object-fit: cover` das Thumbnail minimal nachskaliert/verschiebt. Zudem fehlt `.mw-wizard-artwork-tile:focus-visible` aktuell komplett.
   - *Lösung:* Konstante `border: 2px solid var(--border-light)` in allen Zuständen. `.selected` ändert ausschließlich `border-color: var(--accent)` und zeichnet die Verstärkung über `box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.30), inset 0 0 0 1px var(--accent)`. Tastaturfokus erhält `outline: 2px solid var(--primary); outline-offset: 2px`.
2. **WCAG-AA-Kontrastfehler auf Auswahl-Häkchen & aktivem Tab in 3 von 5 Themes (Begründete Abweichung von `style.css:4411, 4433`):**
   - *Ist-Problem:* `.mw-wizard-artwork-check` und `.mw-wizard-tab.active` setzen `background: var(--accent); color: var(--bg-base);`.
     - In **`theme-superfood-light`** ergibt `#fcefe6` (Creme) auf `#f08aa0` (Pastellrosa) ein Kontrastverhältnis von **1,75 : 1** (nahezu unsichtbar!).
     - In **`theme-deep-space`** ergibt `#09090b` auf `#2563eb` nur **3,10 : 1** und in **`theme-apple-black`** `#000000` auf `#0071e3` nur **4,10 : 1** (beide unter WCAG AA `4,5 : 1` für `0.78rem`-Text).
   - *Lösung:* Einführung zweier semantischer Tokens für aktive Akzent-Flächen (analog zur bereits bewährten Regel für `.mw-wizard-type-btn.active` in `style.css:5203`):
     - `Deep Space` & `Apple Obsidian`: helle Schrift `#ffffff` auf `--accent` (**5,17 : 1** bzw. **4,66 : 1** — AA erfüllt).
     - `Nordic Slate` (`#10b981`) & `Amber Warmth` (`#d97706`): dunkle Schrift `var(--bg-base)` (**7,94 : 1** bzw. **6,62 : 1** — AA/AAA erfüllt).
     - `Superfood Light`: Hintergrund `var(--primary)` (`#1b3456`) mit Schrift `#ffffff` (**11,85 : 1** — AAA erfüllt).
3. **Scannbare, kontraststabile Kachel-Badges (`.mw-wizard-artwork-meta`, `style.css:4435`):**
   - *Ist-Problem:* `opacity: 0.9` auf dem gesamten Badge schwächt auch die Text-Deckkraft über hellen TV-Standbildern; außerdem liefert `film_wizard.js:2688` für sprachneutrale Bilder `"Neutral · 1000×1500"`, was Herkunft und Aufbereitung verschweigt.
   - *Lösung:* `opacity: 1` für den Text (`color: var(--text-main)`), halbdeckender Hintergrund nur auf der Fläche (`background: color-mix(in srgb, var(--bg-base) 88%, transparent)` mit Fallback `var(--bg-base)` + `backdrop-filter: blur(6px)`), `font-variant-numeric: tabular-nums` für Zeitstempel und eine klare, kurze Quellen-Taxonomie:
     - **Im Tab `Poster (2:3)`:** `Sender · 2:3` (mit kleinem Akzent-Punkt als Primärquelle) · `Poster-Karte · Sender` · `Ausschnitt · Sender` · `Poster-Karte · 14:20` · `Ausschnitt · 14:20` · `TMDb · DE` · `Eigenes Bild`
     - **Im Tab `Hintergrundbild (16:9)`:** `Sender · 1920×1080` · `Szene · 08:15` · `Szene · 21:40` · `TMDb · 1920×1080` · `Eigenes Bild`
   - *Screenreader-Affordanz:* Das `<button class="mw-wizard-artwork-tile">` bekommt ein sprechendes `aria-label` (z. B. `"Poster-Karte aus Senderbild, 1000×1500, ausgewählt"` statt nur `"Poster 1"`).

### 2.3 Einfügen der Quellen-Leiste (`#mw-wizard-artwork-source-bar`) im Doku-Modus ohne Verbauen der TMDb-Suche

Heute meldet `#mw-wizard-artwork-source-info` (`film_wizard.js:2412`) bei Nicht-TMDb-Dokus entmutigend: *"Kein passender TMDb-Eintrag für automatische Bildkandidaten gefunden."* — oder wählt schlimmer noch per Freitext-Query stillschweigend einen fremden Kinofilm vor.

**Saubere Informationshierarchie für `#108`:**
1. **Primärzustand bei Mediathek-/Lokal-Dokus ohne `tmdb_id`:**
   `#mw-wizard-artwork-source-bar` bleibt an exakt derselben Position ganz oben in Schritt 3, zeigt links aber positiv die aktive Lokal-/Sender-Pipeline:
   - `Bildquelle: ARTE Mediathek & Video-Szenen` *(bzw. `ZDF Mediathek & Video-Szenen` oder `Lokale Video-Szenen`)*.
2. **Manuelle TMDb-Suche bleibt unverstellt erreichbar:**
   Rechts in derselben Leiste bleibt das gewohnte Suchfeld mit präzisiertem Placeholder `"Optional auf TMDb suchen…"` + Button `"TMDb suchen"` erhalten. Sucht Alex aktiv nach einem Titel (weil z. B. ein ARTE-/Kino-Dokumentarfilm doch auf TMDb gepflegt ist), wechselt die Quelle auf den gewählten TMDb-Treffer — ergänzt um einen schlanken Text-Button `"↺ Sender & Video"` in der Leiste, um jederzeit mit 1 Klick zu den Mediathek-/Szenenbildern zurückzukehren.
3. **TMDb-Attribution (`#mw-wizard-tmdb-attribution`) kontextsensitiv schalten:**
   Wird nur eingeblendet (`hidden` entfernen), wenn tatsächlich TMDb-Kandidaten geladen sind. Im reinen Sender-/Video-Modus gewinnt das Scroll-Grid dadurch ~38 px ruhigen Weißraum.

---

## 3. Konkrete HTML/CSS-Mockup-Varianten für Schritt 3

### Gemeinsamer CSS-Ergänzungsblock (alle 5 Themes, CLS-frei, WCAG AA)

```css
/* Theme-sichere Akzent-Kontrast-Tokens für aktive Tabs & Auswahl-Badges */
:root,
body.theme-deep-space,
body.theme-apple-black {
    --artwork-active-bg: var(--accent);
    --artwork-active-fg: #ffffff;
}
body.theme-nordic-slate,
body.theme-amber-warmth {
    --artwork-active-bg: var(--accent);
    --artwork-active-fg: var(--bg-base);
}
body.theme-superfood-light {
    --artwork-active-bg: var(--primary);
    --artwork-active-fg: #ffffff;
}

/* Begründete Abweichung zu style.css:4411, 4423, 4430, 4433, 4435:
   1) Kein 2px->3px Border-Sprung (CLS = 0), 2) WCAG AA >= 4.5:1 in allen 5 Themes */
.mw-wizard-tab.active {
    background: var(--artwork-active-bg);
    color: var(--artwork-active-fg);
    border-color: var(--artwork-active-bg);
}
.mw-wizard-artwork-tile {
    border: 2px solid var(--border-light);
}
.mw-wizard-artwork-tile:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
}
.mw-wizard-artwork-tile.selected {
    border: 2px solid var(--artwork-active-bg);
    box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.30), inset 0 0 0 1px var(--artwork-active-bg);
}
.mw-wizard-artwork-check {
    background: var(--artwork-active-bg);
    color: var(--artwork-active-fg);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
}
.mw-wizard-artwork-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: calc(100% - 12px);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 1;
    background: var(--bg-base);
    background: color-mix(in srgb, var(--bg-base) 88%, transparent);
    backdrop-filter: blur(6px);
    color: var(--text-main);
    border: 1px solid var(--border-light);
    font-variant-numeric: tabular-nums;
}
.mw-wizard-artwork-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--artwork-active-bg);
    flex-shrink: 0;
}
.mw-wizard-artwork-toolbar-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
}
.mw-wizard-time-form {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}
.mw-wizard-time-input {
    width: 68px;
    height: 30px;
    padding: 2px 7px;
    font-family: var(--font-mono);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
}
```

---

### Variante A (Empfehlung): Einheitsleiste mit offener TMDb-Option & 1-Klick-Szenen-Rotation (`Poster 2:3` aktiv)

*Stärke:* Minimale Änderung am gelernten Schritt-3-Layout (`film_wizard.js:487–505`). Die TMDb-Suche bleibt ohne Zusatzklick offen erreichbar; im `Poster (2:3)`-Grid liegen *Sender 2:3 / Poster-Karte / Vollbild-Ausschnitt / Video-Poster-Karte* direkt vergleichbar nebeneinander, und `"↻ Andere Szenen"` zieht bei Bedarf in ~1 s neue Zeitpunkte nach.

```html
<section id="mw-wizard-step-3" class="mw-wizard-panel" data-step-panel="3">
  <!-- Quellen-Leiste: zeigt im Doku-Modus Sender + Video, lässt TMDb-Suche rechts offen -->
  <div id="mw-wizard-artwork-source-bar" class="mw-wizard-artwork-source-bar">
    <span id="mw-wizard-artwork-source-info" class="mw-wizard-artwork-source-info">
      Bildquelle: ZDF Mediathek &amp; Video-Szenen
    </span>
    <input id="mw-wizard-artwork-search-input" class="mw-wizard-input mw-wizard-artwork-search-input"
           type="search" placeholder="Optional auf TMDb suchen…" aria-label="Optional anderen Titel auf TMDb suchen">
    <button id="mw-wizard-artwork-search-btn" class="btn btn-secondary btn-sm" type="button">TMDb suchen</button>
  </div>

  <!-- Rollen-Tabs (Modern Web Guidance: type="button", aria-selected synchron, inaktive Panels hidden) -->
  <div class="mw-wizard-tabs" role="tablist" aria-label="Artwork-Rollen">
    <button id="mw-wizard-tab-poster" class="mw-wizard-tab active" type="button"
            role="tab" aria-selected="true" aria-controls="mw-wizard-artwork-poster">Poster (2:3)</button>
    <button id="mw-wizard-tab-fanart" class="mw-wizard-tab" type="button"
            role="tab" aria-selected="false" aria-controls="mw-wizard-artwork-fanart">Hintergrundbild (16:9)</button>
    <button id="mw-wizard-tab-logo" class="mw-wizard-tab" type="button"
            role="tab" aria-selected="false" aria-controls="mw-wizard-artwork-logo">Logo</button>
  </div>

  <!-- Schlanke Toolbar: Links Abwahl, rechts 1-Klick-Szenen-Nachschub + Datei-Upload -->
  <div id="mw-wizard-artwork-toolbar" class="mw-wizard-artwork-toolbar">
    <button id="mw-wizard-artwork-deselect-btn" class="btn btn-secondary btn-sm" type="button" aria-pressed="false">
      Kein Bild für diese Rolle
    </button>
    <div class="mw-wizard-artwork-toolbar-right">
      <button id="mw-wizard-artwork-rescan-btn" class="btn btn-secondary btn-sm" type="button"
              title="4 versetzte Zeitpunkte aus der Videodatei laden">
        ↻ Andere Szenen
      </button>
      <button id="mw-wizard-artwork-upload-btn" class="btn btn-secondary btn-sm" type="button">
        Eigenes Bild wählen…
      </button>
    </div>
  </div>

  <!-- Aktives Panel: Poster (2:3) — 1-Klick-Vergleich zwischen Poster-Karte & Vollbild-Ausschnitt -->
  <div id="mw-wizard-artwork-poster" class="mw-wizard-artwork-panel active" role="tabpanel" aria-labelledby="mw-wizard-tab-poster">
    <div class="mw-wizard-artwork-grid mw-wizard-artwork-grid-poster" data-artwork-role="poster">
      <!-- Kachel 1 (Sicherer Auto-Default bei 16:9-Sender): Poster-Karte mit optischem Offset y=404 -->
      <button class="mw-wizard-artwork-tile selected" type="button" aria-pressed="true"
              aria-label="Poster 1: Poster-Karte unverzerrt aus Senderbild, 1000×1500">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_p1_pad.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓</span>
        <span class="mw-wizard-artwork-meta"><span class="mw-wizard-artwork-dot" aria-hidden="true"></span>Poster-Karte · Sender</span>
      </button>

      <!-- Kachel 2: Randloser 2:3-Vollbild-Ausschnitt desselben Senderbilds zur 1-Klick-Wahl -->
      <button class="mw-wizard-artwork-tile" type="button" aria-pressed="false"
              aria-label="Poster 2: Vollbild-Ausschnitt 2:3 aus Senderbild, 1000×1500">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_p2_crop.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓</span>
        <span class="mw-wizard-artwork-meta">Ausschnitt · Sender</span>
      </button>

      <!-- Kachel 3 & 4: Poster-Karte & Ausschnitt aus bester lokaler Video-Szene -->
      <button class="mw-wizard-artwork-tile" type="button" aria-pressed="false"
              aria-label="Poster 3: Poster-Karte aus Video-Szene bei 14:20, 1000×1500">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_p3_scene_pad.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓</span>
        <span class="mw-wizard-artwork-meta">Poster-Karte · 14:20</span>
      </button>

      <button class="mw-wizard-artwork-tile" type="button" aria-pressed="false"
              aria-label="Poster 4: Vollbild-Ausschnitt 2:3 aus Video-Szene bei 14:20, 1000×1500">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_p4_scene_crop.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓</span>
        <span class="mw-wizard-artwork-meta">Ausschnitt · 14:20</span>
      </button>
    </div>
  </div>

  <div id="mw-wizard-artwork-fanart" class="mw-wizard-artwork-panel hidden" role="tabpanel" aria-labelledby="mw-wizard-tab-fanart" hidden></div>
  <div id="mw-wizard-artwork-logo" class="mw-wizard-artwork-panel hidden" role="tabpanel" aria-labelledby="mw-wizard-tab-logo" hidden></div>
</section>
```

---

### Variante B: Ruhige Fokus-Leiste (eingeklappte TMDb-Suche) + gezielter Zeitpunkt-Abruf `MM:SS` (`Hintergrundbild 16:9` aktiv)

*Stärke:* Reduziert die visuelle Dichte der Kopfzeile bei Dokus auf ein Minimum (TMDb-Suchfeld klappt erst auf Klick auf `"TMDb durchsuchen…"` aus) und erlaubt im `16:9`-Tab zusätzlich zu `"↻ Andere Szenen"` das punktgenaue Nachziehen eines bestimmten Video-Moments (`MM:SS`, z. B. `27:45`) ohne schweren Videoplayer — ideal kombiniert mit dem bestehenden Multi-Select (`✓ 1`, `✓ 2`).
*Trade-off:* Ein Klick mehr, falls man für eine Kino-Doku doch auf TMDb suchen möchte, plus ein zusätzliches kleines Formular-Element + Validierung (`00:00` bis Videolänge) in der Toolbar.

```html
<section id="mw-wizard-step-3" class="mw-wizard-panel" data-step-panel="3">
  <!-- Ruhige Quellen-Leiste: TMDb-Suche erst auf Abruf ausgeklappt -->
  <div id="mw-wizard-artwork-source-bar" class="mw-wizard-artwork-source-bar">
    <span id="mw-wizard-artwork-source-info" class="mw-wizard-artwork-source-info">
      Bildquelle: ARTE Mediathek &amp; 4 Video-Szenen (43:12 Min.)
    </span>
    <button id="mw-wizard-artwork-toggle-tmdb-btn" class="btn btn-secondary btn-sm" type="button"
            aria-expanded="false" aria-controls="mw-wizard-artwork-tmdb-drawer">
      Auf TMDb suchen…
    </button>
  </div>

  <div class="mw-wizard-tabs" role="tablist" aria-label="Artwork-Rollen">
    <button id="mw-wizard-tab-poster" class="mw-wizard-tab" type="button"
            role="tab" aria-selected="false" aria-controls="mw-wizard-artwork-poster">Poster (2:3)</button>
    <button id="mw-wizard-tab-fanart" class="mw-wizard-tab active" type="button"
            role="tab" aria-selected="true" aria-controls="mw-wizard-artwork-fanart">Hintergrundbild (16:9)</button>
    <button id="mw-wizard-tab-logo" class="mw-wizard-tab" type="button"
            role="tab" aria-selected="false" aria-controls="mw-wizard-artwork-logo">Logo</button>
  </div>

  <!-- Toolbar mit direkter Zeitpunkt-Extraktion (MM:SS) + Szenen-Rotation -->
  <div id="mw-wizard-artwork-toolbar" class="mw-wizard-artwork-toolbar">
    <button id="mw-wizard-artwork-deselect-btn" class="btn btn-secondary btn-sm" type="button" aria-pressed="false">
      Kein Bild für diese Rolle
    </button>
    <div class="mw-wizard-artwork-toolbar-right">
      <div class="mw-wizard-time-form" role="group" aria-label="Szene zu Zeitpunkt extrahieren">
        <input id="mw-wizard-artwork-time-input" class="mw-wizard-input mw-wizard-time-input"
               type="text" inputmode="numeric" placeholder="14:20" aria-label="Zeitpunkt MM:SS">
        <button id="mw-wizard-artwork-time-btn" class="btn btn-secondary btn-sm" type="button">+ Szene</button>
      </div>
      <button id="mw-wizard-artwork-rescan-btn" class="btn btn-secondary btn-sm" type="button">↻ Andere Szenen</button>
      <button id="mw-wizard-artwork-upload-btn" class="btn btn-secondary btn-sm" type="button">Eigenes Bild…</button>
    </div>
  </div>

  <div id="mw-wizard-artwork-poster" class="mw-wizard-artwork-panel hidden" role="tabpanel" aria-labelledby="mw-wizard-tab-poster" hidden></div>

  <!-- Aktives Panel: Hintergrundbild (16:9) mit bestehendem Multi-Select (✓ 1, ✓ 2) -->
  <div id="mw-wizard-artwork-fanart" class="mw-wizard-artwork-panel active" role="tabpanel" aria-labelledby="mw-wizard-tab-fanart">
    <div class="mw-wizard-artwork-grid mw-wizard-artwork-grid-backdrop" data-artwork-role="backdrop">
      <button class="mw-wizard-artwork-tile selected" type="button" aria-pressed="true"
              aria-label="Hintergrundbild 1 von 2 gewählt: Offizielles ARTE-Senderbild, 1920×1080">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_bg1_sender.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓ 1</span>
        <span class="mw-wizard-artwork-meta"><span class="mw-wizard-artwork-dot" aria-hidden="true"></span>Sender · 1920×1080</span>
      </button>

      <button class="mw-wizard-artwork-tile selected" type="button" aria-pressed="true"
              aria-label="Hintergrundbild 2 von 2 gewählt: Video-Szene bei 11:08, 1920×1080">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_bg2_s1.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓ 2</span>
        <span class="mw-wizard-artwork-meta">Szene · 11:08</span>
      </button>

      <button class="mw-wizard-artwork-tile" type="button" aria-pressed="false"
              aria-label="Hintergrundbild: Video-Szene bei 24:35, 1920×1080">
        <img class="mw-wizard-artwork-image" src="/api/artwork/candidate/cand_bg3_s2.jpg" alt="" loading="lazy">
        <span class="mw-wizard-artwork-check" aria-hidden="true">✓</span>
        <span class="mw-wizard-artwork-meta">Szene · 24:35</span>
      </button>
    </div>
  </div>

  <div id="mw-wizard-artwork-logo" class="mw-wizard-artwork-panel hidden" role="tabpanel" aria-labelledby="mw-wizard-tab-logo" hidden></div>
</section>
```

---

## 4. Design-Fazit & Empfehlung aus `grafiker`-Sicht

1. **Für das `2:3`-Regal:** Kaskade **Echtes Sender-`2:3` (falls vorhanden) -> veredelte `ffmpeg`-Poster-Karte (`1000×1500`, `y=404` optischer Schwerpunkt, `gblur=sigma=48`, `brightness=-0.14:saturation=0.82`, dezente Kontaktfassung) als sicherer Default**, flankiert vom **randlosen `2:3`-Vollbild-Ausschnitt als direkt anklickbarer Nachbarkachel** im selben Grid. Keine `Pillow`-Typografie-Experimente in `#108` (gehört wegen Titel-Doppelungsgefahr und Layout-Komplexität in `#110`).
2. **Für Schritt 3 UI:** **Variante A** als Basis übernehmen (minimale kognitive Reibung, offene TMDb-Rückfalloption, `"↻ Andere Szenen"` als 1-Klick-Hebel, CLS-freier 2-px-Auswahlring und WCAG-AA-sichere Akzent-Tokens für alle 5 Themes). Das optionale `MM:SS`-Feld aus **Variante B** nur dann dazunehmen, wenn Alex gezielt bestimmte Momente aus bekannten Aufnahmen ansteuern möchte.

## Offener Informationsbedarf

Für das visuelle Konzept und die Schritt-3-Interaktion bestehen **keine Blocker**. Lediglich eine feine Abstimmungsfrage mit `produktberater`/`scout` für die Umsetzung:
- Sollen im `Poster (2:3)`-Grid auch dann zusätzlich 2 Video-Szenen-Poster angeboten werden, wenn der Sender (z. B. ARTE) bereits ein echtes `2:3`-Original **und** ein `16:9`-Senderbild geliefert hat (ergäbe 5 statt 3 Kacheln), oder spart man den initialen `ffmpeg`-Lauf für den Poster-Tab erst auf, bis das `16:9`-Fanart-Grid ohnehin die 4 Video-Szenen extrahiert? Aus UX-Sicht: Da die 4 Video-Szenen für `Hintergrundbild (16:9)` ohnehin beim Betreten von Schritt 3 gezogen werden, kostet es fast keinen kognitiven Ballast, die beste Video-Szene im Poster-Tab auf Platz 4/5 mit anzubieten (max. 5–6 Kacheln = 1 sichtbare Grid-Zeile im `880 px`-Modal ohne Scrollzwang!).
