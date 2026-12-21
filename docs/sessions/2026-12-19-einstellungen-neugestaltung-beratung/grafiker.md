# Rohoutput — grafiker (Kreativteam-Lauf `beratung`, 2026-12-19)

> **Metadaten (keine Rollenaussage):** Session `2026-12-19-einstellungen-neugestaltung-beratung`, Modus `beratung`, Rolle `grafiker`. Folgender Text ist die ungekürzte Original-Antwort des Subagenten (task `ses_d6feda10fffepsjRmhOkxJ85BQ`). Transparenz-Hinweis des Host-Agenten: Die Tool-Rückgabe wurde zweimal technisch mitten im Text abgeschnitten (zuerst in §5.3 Tabellenzeile „Batch-Speichern", dann in §7.3 Punkt 7); der Host-Agent hat die Nachlieferungen des Subagenten wortgetreu und überlappungsfrei zusammengesetzt — der Inhalt ist vollständig und unverändert.

---

# Rohoutput — grafiker (Design-Mitglied), Kreativteam-Modus *beratung*

> **Rolle:** Visuelle Hierarchie, UX-Flüsse, Informationsarchitektur auf Interface-Ebene, konkrete HTML-Struktur-Mockups. Keine Code-Änderungen, kein Bauplan.
> **Gelesene Dateien:** `docs/frontend-trust-redesign-audit.md` (vollständig, 406 Zeilen), `docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/marktrecherche.md` (vollständig, 41 Zeilen), `gui/static/index.html` Zeilen 1227–1626 (Settings-Tabs 1–4) sowie Zeilen 2416–2445 (Folder-Picker-Modal).
> **Designsprache verifiziert:** „Boring trust vor wow UI" — matte opake Flächen (`var(--bg-card)`, `var(--bg-surface)`), 1px-Haarlinien, Inline-Lucide-SVGs, Monospace-Pfade, Farbe nur für echten Status, 5-Theme-Kontrastpflicht ≥ 4,5:1 (focus-visible ≥ 3,0:1), 0 neue Abhängigkeiten. Bestätigt durch `frontend-trust-redesign-audit.md` Zeilen 42–65 und 159–177 (Statusmodell mit Textlabel-Pflicht, nie Farbe allein).

---

## 1. Tab-Zuschnitt & Navigationshierarchie

### 1.1 Bewertung des 4-Reiter-Vorschlags

Der vorgeschlagene Schnitt („Ordner & Bibliothek" / „Dienste & Konten" / „Verarbeitung & Ansicht" / „System & Sicherheit") ist **grundsätzlich richtig**, aber ich widerspreche in zwei Punkten:

**Dissens 1 — „Verarbeitung & Ansicht" ist ein semantischer Mischmasch.** Dieser Reiter würde Theme, Konvertierungs-Default, Entwickler-Konsole, Update-Checks und Server-Neustart bündeln — das sind drei verschiedene Mentalmodelle (Darstellung, Arbeitsverhalten, Systemwartung) in einem Reiter. Home Assistant trennt genau diese Mischung auf: *Einstellungen* (Darstellung/Notification) vs. *System* (Updates/Neustart/Diagnose). **Mein Gegenvorschlag:** 5 Reiter statt 4 — oder die jetzige Tab-5-Inhalte auf die anderen Reiter verteilen:

| Vorgeschlagen | Mein Vorschlag | Begründung |
|---|---|---|
| Ordner & Bibliothek | **Ordner & Bibliothek** | unverändert, klarster Reiter |
| Dienste & Konten | **Verbindungen & Dienste** | Emby/Mediaserver + Benachrichtigungen (Telegram/WhatsApp) + Metadaten-API-Keys gehören zusammen: alles „externe Dienste mit Credentials" |
| Verarbeitung & Ansicht | **Aufgabe: Verarbeitung** (Konvertierungs-Default, Import-Quellen, Sync-Kategorien, Ordner-Überwachung) + **Darstellung** (Theme) wandert in System | Progressive Disclosure: Verarbeitung ist ein eigener Arbeitsmodus, Theme ist ein einmaliger Switch |
| System & Sicherheit | **System** (Theme, Entwickler-Konsole, Update-Checks, Neustart, Papierkorb, Hardware-Diagnose, LAN-Passwort, Telemetry) | alles „einmal einstellen, selten anfassen" |

Das ergibt **5 Reiter** — auf Desktop tragbar, auf schmalen Viewports per horizontaler Scroll-Region mit `overflow-x: auto` + scrollbar-snap stabil (siehe 1.2).

**Dissens 2 — Keine Seitenleiste.** Ein linkes Seitenmenü (Settings-Navigation wie in macOS Systemeinstellungen) würde auf dem NAS-Deployment mit typischerweise 1280–1440px Viewport-Breite den horizontalen Raum für die eigentlichen Formularfelder fressen. Tabs sind für eine Single-Page-App mit Vanilla-JS die richtige Wahl — sie brauchen keinen Router, keine zusätzliche State-Ebene, und passen zur bestehenden `data-settings-tab`-Architektur.

### 1.2 Viewport-Stabilität der Tab-Leiste

**Konkreter CSS-/HTML-Vorschlag** (semantisches Gerüst, keine fertigen Styles):

```html
<nav class="settings-tabs-nav" role="tablist" aria-label="Einstellungs-Kategorien">
  <button class="settings-tab-btn active" role="tab"
          aria-selected="true" aria-controls="settings-panel-folders"
          id="tab-folders" data-settings-tab="tab-folders"
          type="button">
    <svg class="lucide lucide-folder-tree" aria-hidden="true">…</svg>
    <span>Ordner & Bibliothek</span>
  </button>
  <!-- … weitere 4 Tabs … -->
</nav>
```

**Stabilitätsregeln gegen Font-Sprung und Layout-Shift:**
- `::after`-Unterstreicher (3px `border-bottom`, `var(--accent)`) **nur auf dem aktiven Tab**, Padding/Margin/Schriftgewicht auf allen Tabs identisch (`font-weight: 500` durchgehend, kein `bold` für aktiv).
- Unterstreicher via `transform: scaleX()` + `transition` statt Height-Änderung — kein Re-Flow.
- Schmale Viewports (< 720px): `overflow-x: auto; scroll-snap-type: x mandatory;` auf dem `nav`, jeder Tab `scroll-snap-align: start`. Kein mehrzeiliger Umbruch (würde die Card-Höhe unvorhersehbar machen).
- `aria-selected`, `aria-controls` und `role="tabpanel"` auf den Panels. `hidden="until-found"` auf inaktiven Panels für `Cmd+F`-Auffindbarkeit (siehe Modern-Web-Guidance).

### 1.3 Migration der bestehenden `data-settings-tab="tab-sync"`-Sprungmarken

**Fakt:** 3 Stellen in `app.js` springen per `[data-settings-tab="tab-sync"]` und `#settings-sync-categories-section` in Tab 2. Die ID `tab-sync` ist damit eine **öffentliche Schnittstelle**.

**Lösung: ID-Alias + Redirect-Attribut.** Die bestehenden `data-settings-tab`-Werte bleiben als `data-legacy-tab` auf den neuen Buttons erhalten, oder — einfacher — die neuen Tab-Buttons bekommen mehrere Data-Attribute:

```html
<button class="settings-tab-btn" role="tab"
        data-settings-tab="tab-folders"
        data-legacy-alias="tab-paths tab-sync"
        …>
```

Die Sprungmarken-Logik in `app.js` wird einmalig angepasst: `document.querySelector('[data-settings-tab="tab-sync"], [data-legacy-alias~="tab-sync"]')`. Das ist ein **einmaliger, eng begrenzter JS-Change** (eine Query-Selektor-Erweiterung an 3 Stellen), kein Architekturbruch.

**Alternative (eleganter, aber aufwändiger):** Ein einziger `settingsTabMap = { 'tab-paths': 'tab-folders', 'tab-sync': 'tab-folders', … }` als Konstante, und eine zentrale `navigateToLegacyTab(legacyId)`-Funktion. Das wäre mein **empfohlener Ansatz** — er macht die Migration zukunftssicher und ist in 10–15 Zeilen JS umgesetzt.

### 1.4 Präzedenzfälle

1. **Home Assistant (Settings-Redesign):** Aufgaben-Säulen statt Backend-Schubladen. Übernommen: Gruppierung nach Nutzer-Absicht (Ordner = „wo arbeite ich", Dienste = „womit verbinde ich mich", System = „einmal einstellen"). Bewusst ignoriert: dessen 3-stufige Progressive Disclosure ist für HA mit hunderten Integrationen nötig — für 4–5 Reiter mit je 5–10 Feldern reicht eine zweistufige (Hauptfeld + `<details>`-Erweitert).
2. **Immich (Administration → Settings):** 6 Kategorien als vertikale Liste auf Desktop, horizontal scrollbare Tab-Leiste auf Mobile. Übernommen: horizontale Scroll-Region mit Snap. Ignoriert: Immich nutzt ein Seitenmenü — für unsere Single-Page-App ohne Router wäre das Over-Engineering.
3. **Jellyfin (Dashboard → Settings):** Linkes Seitenmenü mit 12+ Einträgen — bewusst ignoriert, weil Jellyfin ein vollwertiges Multi-Page-Dashboard ist. Für unsere Vanilla-JS-SPA sind Tabs das richtige Mittel.

---

## 2. „Ordner-Landkarte" im Reiter Ordner & Bibliothek

### 2.1 Mentalmodell-Zonen (Frage 2b) — zuerst, weil sie die Kartenstruktur bestimmen

Alex' Kernschmerz (*„wo sitzt das Medienwerkzeug, wo sitzen die Filme"*) verlangt eine **visuelle Trennung der drei Sphären** — nicht als Tabs, nicht als Accordion, sondern als **drei klar beschriftete Zonen innerhalb desselben Reiters**, getrennt durch 1px-Haarlinien (`var(--border-light)`) und je eine kurze Alltags-Überschrift:

```
┌─────────────────────────────────────────────────────────────┐
│  ⓵ Wo arbeitet das Medienwerkzeug?                          │
│  ┌──────────────────────┐  ┌──────────────────────┐        │
│  │ 📥 Eingang (Inbox)    │  │ 📤 Ablage (Outbox)   │        │
│  │ /media/inbox          │  │ /media/outbox         │        │
│  │ [Durchsuchen] [Finder]│  │ [Durchsuchen] [Finder]│        │
│  └──────────────────────┘  ┌──────────────────────┐        │
│  │ 📋 Profile (optional)   │                        │        │
│  │ /data/profiles          │                        │        │
│  └──────────────────────┘                            │        │
├─────────────────────────────────────────────────────────────┤
│  ⓶ Wo liegen deine Medien? (Ziel-Bibliothek)                │
│  ┌─ Speicherziel-Karten (siehe §3) ──────────────────┐     │
│  │ [NAS Medien] [Cloud Backup] [+ Neues Ziel]        │     │
│  └───────────────────────────────────────────────────┘     │
├─────────────────────────────────────────────────────────────┤
│  ⓷ Was sieht dein Medienserver? (Emby/Jellyfin/Plex-Sicht) │
│  ┌─ Pfad-Zuordnung (nur wenn Medienserver aktiv) ────┐     │
│  │ App-Pfad: /media  ←→  Emby-Pfad: /volume1/media   │     │
│  └───────────────────────────────────────────────────┘     │
└─────────────────────────────────────────────────────────────┘
```

**Warum drei Zonen statt einer flachen Liste:**
- Zone 1 = „lokale Arbeitsordner" — existenziell, immer sichtbar, 2–3 Felder.
- Zone 2 = „Speicherziele" — die Karten aus dem bisherigen Tab 2, hierher verschoben weil sie logisch zur „Ordner-Landkarte" gehören.
- Zone 3 = „Medienserver-Sicht" — **nur sichtbar wenn ein Medienserver konfiguriert ist** (Emby-Block). Die heutige Pfad-Zuordnung (`settings-emby-local-prefix` ↔ `settings-emby-remote-prefix`) bleibt, wird aber aus dem Emby-Unterblock herausgenommen und als **eigene Zone** mit Alltagsbezug dargestellt.

**Kritische Anmerkung zur Pfad-Zuordnung Emby ↔ App:** Das heutige Zwei-Felder-Grid (`mw-emby-paths-grid`) ist funktional richtig, aber visuell ohne Kontext. **Mein Vorschlag:** Statt zweier isolierter Input-Felder eine **visuelle Mapping-Zeile** mit Pfeil:

```html
<div class="mw-path-mapping" role="group" aria-label="Pfad-Zuordnung">
  <div class="mw-path-mapping-side">
    <label for="settings-emby-local-prefix">App liest unter</label>
    <code class="mw-path-value">/media</code>
  </div>
  <svg class="mw-path-arrow lucide lucide-arrow-right-left" aria-hidden="true">…</svg>
  <div class="mw-path-mapping-side">
    <label for="settings-emby-remote-prefix">Emby erwartet</label>
    <code class="mw-path-value">/volume1/media</code>
  </div>
</div>
```

Der Pfeil zwischen den Feldern visualisiert die Übersetzungslogik. Beide Felder bleiben editierbar, aber die Beziehung ist **auf einen Blick** klar. Das ist ein kleiner visueller Quick-Win mit großer Wirkung für Alex' Mentalmodell.

### 2.2 „Eingebundene Ordner"-Kartenliste (Frage 2a)

**HTML-Struktur-Mockup** für die erkannten Container-Mountpoints (inspiriert von Sonarr/Radarr Root-Folder-Karten):

```html
<section class="mw-mounted-roots" aria-label="Erkannte eingebundene Ordner">
  <h3 class="mw-zone-heading">Eingebundene Ordner</h3>
  <p class="mw-zone-desc">
    Diese Ordner sind im Container verfügbar. Klicke auf einen Ordner,
    um ihn als Bibliothek zu durchsuchen.
  </p>

  <ul class="mw-root-cards" role="list">
    <li class="mw-root-card" data-root-path="/media">
      <div class="mw-root-card-header">
        <svg class="lucide lucide-hard-drive" aria-hidden="true">…</svg>
        <span class="mw-root-name">NAS-Medien</span>
        <span class="mw-status-chip mw-status-ok" role="status">
          <span class="mw-status-dot" aria-hidden="true"></span>
          Beschreibbar
        </span>
      </div>
      <div class="mw-root-card-body">
        <code class="mw-root-path">/media</code>
        <span class="mw-root-meta">
          <span class="mw-root-free">4,2 TB frei</span>
          <span class="mw-root-separator" aria-hidden="true">·</span>
          <span class="mw-root-type">NAS-Mount</span>
        </span>
        <ul class="mw-root-subfolders" aria-label="Enthaltene Unterordner">
          <li class="mw-subfolder-chip">Filme</li>
          <li class="mw-subfolder-chip">Serien</li>
          <li class="mw-subfolder-chip">Dokus</li>
        </ul>
      </div>
      <div class="mw-root-card-actions">
        <button type="button" class="btn btn-secondary btn-sm"
                data-action="browse-root" data-path="/media">
          Durchsuchen
        </button>
        <button type="button" class="btn btn-secondary btn-sm"
                data-action="set-as-library" data-path="/media">
          Als Zielbibliothek wählen
        </button>
      </div>
    </li>
    <!-- weitere Root-Cards … -->
  </ul>
</section>
```

**Status-Chip-System** (an das bestehende Statusmodell aus `frontend-trust-redesign-audit.md` Zeilen 159–177 gekoppelt):

| Zustand | Chip-Klasse | Label | Farbe (semantisch) |
|---|---|---|---|
| Lesbar + schreibbar | `mw-status-ok` | „Beschreibbar" | `var(--status-success)` (Grün, nur als dezenter Hintergrund) |
| Nur lesbar | `mw-status-warning` | „Nur lesbar" | `var(--status-warning)` (Amber) |
| Nicht beschreibbar | `mw-status-error` | „Kein Schreibzugriff" | `var(--status-danger)` (Rot) |
| Nicht vorhanden | `mw-status-muted` | „Nicht eingebunden" | `var(--text-muted)` |
| Wird geprüft | `mw-status-loading` | „Prüfe…" | neutral, mit dezentem Spinner |

**Wichtig für die 5-Theme-Kontrastpflicht:** Jeder Chip hat **immer** Textlabel + Icon/Dot — Farbe ist nie das alleinige Signal (Audit Zeile 160: „Farbe darf nie der einzige Statusträger sein"). Die Chip-Hintergründe sind opake, matte Flächen (`rgba(var(--status-success-rgb), 0.12)`) statt Glow — das erfüllt die Trust-Sprache und bleibt auf allen 5 Themes kontraststabil.

**Präzedenzfall Sonarr/Radarr:** Deren Root-Folder-Karten zeigen „/media · 4.2 TB free · Writable · contains: Movies, TV" — exakt dieses Muster wird hier übernommen. **Bewusst ignoriert:** Sonarrs „Set as Default"-Toggle — bei uns ist die Zielbibliothek-Wahl ein expliziter Button-Aktion statt eines Toggles, weil die Konsequenz (Sync schreibt dorthin) höher ist und eine Bestätigung verdient.

### 2.3 Umbau des `#modal-folder-picker` (Frage 2c)

**Heutiges Problem (Henne-Ei-Sperre):** `#folder-picker-roots` bleibt leer, wenn < 2 gespeicherte Wurzeln existieren. Unter Docker kann ein Pfad erst durchsucht werden, nachdem er bereits in `settings.json` steht. Jellyfin/Plex lösen das, indem sie **alle Container-Mountpoints aus `/proc/self/mountinfo`** als Startwurzeln anzeigen — bevor irgendetwas gespeichert ist.

**HTML-Struktur-Mockup für den neuen Folder-Picker:**

```html
<dialog id="modal-folder-picker" class="mw-modal" aria-labelledby="folder-picker-title">
  <div class="mw-modal-content">
    <header class="mw-modal-header">
      <h3 id="folder-picker-title">
        <svg class="lucide lucide-folder-open" aria-hidden="true">…</svg>
        Ordner auswählen
      </h3>
      <button type="button" class="mw-modal-close" aria-label="Schließen">×</button>
    </header>

    <!-- Wurzel-Chips: immer sichtbar, aus /proc/self/mountinfo gefüllt -->
    <div class="mw-picker-roots" role="group" aria-label="Verfügbare Startordner">
      <span class="mw-picker-root-label">Start bei:</span>
      <button type="button" class="mw-root-chip active"
              data-root="/media" aria-pressed="true">
        /media
        <span class="mw-root-chip-meta">NAS</span>
      </button>
      <button type="button" class="mw-root-chip"
              data-root="/downloads" aria-pressed="false">
        /downloads
        <span class="mw-root-chip-meta">Downloads</span>
      </button>
      <button type="button" class="mw-root-chip"
              data-root="/data" aria-pressed="false">
        /data
        <span class="mw-root-chip-meta">App-Daten</span>
      </button>
    </div>

    <!-- Brotkrümelnavigation -->
    <nav class="mw-picker-breadcrumb" aria-label="Aktueller Pfad">
      <button type="button" class="mw-breadcrumb-segment" data-path="/media">
        /media
      </button>
      <span class="mw-breadcrumb-sep" aria-hidden="true">/</span>
      <button type="button" class="mw-breadcrumb-segment" data-path="/media/filme">
        filme
      </button>
      <span class="mw-breadcrumb-sep" aria-hidden="true">/</span>
      <span class="mw-breadcrumb-current" aria-current="location">Action</span>
    </nav>

    <!-- Ordnerliste -->
    <div class="mw-picker-list-wrapper">
      <ul id="folder-picker-list" class="mw-picker-list" role="listbox"
          aria-label="Ordner im aktuellen Verzeichnis">
        <li role="option" class="mw-picker-item mw-picker-item-folder"
            data-path="/media/filme/Action">
          <svg class="lucide lucide-folder" aria-hidden="true">…</svg>
          <span>Action</span>
          <span class="mw-picker-item-meta">12 Dateien</span>
        </li>
        <!-- … -->
      </ul>
    </div>

    <!-- Freie Pfad-Eingabe als Fallback (für Experten) -->
    <details class="mw-picker-manual">
      <summary>Pfad manuell eingeben</summary>
      <div class="mw-picker-manual-input">
        <label for="folder-picker-manual-path" class="sr-only">Pfad</label>
        <input type="text" id="folder-picker-manual-path"
               class="mw-monospace-input"
               placeholder="/media/neuer/ordner"
               autocomplete="off">
      </div>
    </details>

    <footer class="mw-modal-footer">
      <button type="button" class="btn btn-secondary" id="folder-picker-cancel">
        Abbrechen
      </button>
      <button type="button" class="btn btn-accent" id="folder-picker-select-btn">
        Auswählen
      </button>
    </footer>
  </div>
</dialog>
```

**Schlüsseländerungen gegenüber heute:**
1. **`<dialog>` statt Overlay-Div** (Modern-Web-Guidance: natives `<dialog>` für modale Kontexte, mit `::backdrop`-Styling).
2. **Wurzel-Chips immer gefüllt** — Backend liefert `/proc/self/mountinfo`-Mountpoints als API-Response, die Frontend-Seite rendert sie als klickbare Chips. Keine Henne-Ei-Sperre mehr.
3. **Brotkrümelnavigation** statt nur „Nach oben"-Button — jedes Segment ist klickbar, das letzte ist `aria-current="location"`.
4. **„Pfad manuell eingeben" in `<details>`** — Experten können tippen, Alltagsnutzer sehen nur die Klick-Fläche.
5. **`role="listbox"` / `role="option"`** auf der Ordnerliste für Screenreader-Navigation.

---

## 3. Speicherziel-Karten-Redesign

### 3.1 Heutige Probleme

Aus dem Faktenpaket und dem gelesenen HTML:
- **Interner Schlüssel sichtbar** („Eindeutige ID (Schlüssel): z.B. nas_dokus") — technisches Implementierungsdetail, das Nutzer verwirrt.
- **Doppelte Pfad-Eingabefelder** (`pathInput` + `guidedInput`) — unklar, welches Feld wofür ist.
- **Mac-SMB-Felder auch auf der Cloud-Karte und unter Docker** — umgebungsirrelevante Felder erzeugen Rauschen.
- **750 Zeilen imperativer Renderer** mit Inline-Styles in `app.js` — nicht direkt mein Thema, aber ein Indikator dafür, dass die Kartenstruktur zu komplex für deklaratives HTML geworden ist.

### 3.2 Kartentyp-Wahl als geführter Flow

**Statt „Neues Speicherziel hinzufügen" → alle Felder auf einmal** wird der Anlege-Flow zu einem **zweistufigen geführten Dialog**:

**Stufe 1: Kartentyp wählen** (3 große Klick-Kacheln):

```html
<div class="mw-storage-type-picker" role="radiogroup" aria-label="Speicherziel-Typ">
  <button type="button" class="mw-type-tile" data-type="nas" role="radio" aria-checked="false">
    <svg class="lucide lucide-hard-drive" aria-hidden="true">…</svg>
    <span class="mw-type-tile-title">NAS-Ordner</span>
    <span class="mw-type-tile-desc">Lokaler oder Netzwerk-Ordner, z. B. auf deinem NAS</span>
  </button>
  <button type="button" class="mw-type-tile" data-type="local" role="radio" aria-checked="false">
    <svg class="lucide lucide-folder" aria-hidden="true">…</svg>
    <span class="mw-type-tile-title">Lokale Bibliothek</span>
    <span class="mw-type-tile-desc">Ordner auf diesem Rechner oder im Container</span>
  </button>
  <button type="button" class="mw-type-tile" data-type="cloud" role="radio" aria-checked="false">
    <svg class="lucide lucide-cloud" aria-hidden="true">…</svg>
    <span class="mw-type-tile-title">Cloud (rclone)</span>
    <span class="mw-type-tile-desc">pCloud, Google Drive, OneDrive u. a. via rclone</span>
  </button>
</div>
```

**Stufe 2: Nur die zum Typ passenden Felder** — NAS zeigt nur `Pfad` + `Name`; Cloud zeigt nur `rclone-Remote` + `Remote-Pfad` + `Name`; Lokale Bibliothek zeigt nur `Pfad` + `Name`. Keine umgebungsfremden Felder.

### 3.3 Bestehende Karten: Was verschwindet, was wandert

| Feld | Ziel im Redesign |
|---|---|
| `Name` (Anzeigename) | **Hauptfeld**, sichtbar im Karten-Header |
| `Pfad` (App-interner Pfad) | **Primäres Feld**, Monospace, direkt unter dem Namen |
| `Eindeutige ID (Schlüssel)` | → `<details class="mw-card-advanced">` „Erweitert" — mit Erklärung: „Dieser interne Schlüssel wird für Sync-Kategorien und Konfigurationsdateien verwendet. Nur ändern, wenn du weißt, was du tust." |
| Mac-SMB-Felder (`smb_host`, `smb_share`, etc.) | → `<details>` „Erweitert" **und nur sichtbar wenn `isDocker === false`** (sonst komplett weg) |
| `guidedInput` (zweites Pfad-Feld) | **entfällt** — ein einziges Pfad-Feld + „Durchsuchen"-Button |
| `rclone_remote` | bleibt auf Cloud-Karten als **eigenes Kartenfeld** (nicht im Erweitert-Block), weil es für Cloud-Karten konstitutiv ist |

### 3.4 Konfigurationsstatus-Chip

**Kein Alarmismus** — der Status-Chip sitzt oben rechts im Karten-Header und nutzt das etablierte Chip-System:

```html
<span class="mw-status-chip mw-status-ok">
  <span class="mw-status-dot" aria-hidden="true"></span>
  Verbunden
</span>
```

| Zustand | Label | Chip-Klasse |
|---|---|---|
| Alles OK | „Verbunden" / „Beschreibbar" | `mw-status-ok` |
| Unvollständig konfiguriert | „Unvollständig" | `mw-status-warning` |
| Typ-Fehler (z. B. rclone-Remote existiert nicht) | „Prüfen nötig" | `mw-status-warning` |
| Verbindung fehlgeschlagen | „Nicht erreichbar" | `mw-status-error` |
| Noch nie getestet | „Ungetestet" | `mw-status-muted` |

**Wichtig:** „Prüfen nötig" statt „Fehler" — das Audit (Zeile 170) fordert handlungsorientierte Sprache. Der Chip-Text sagt dem Nutzer, was als nächstes kommt (Handlung), nicht was schiefgelaufen ist (Zustand).

### 3.5 Präzedenzfälle

1. **Immich (External Libraries):** Zeigt externe Bibliotheken als Karten mit Pfad, Typ-Icon und Status-Chip. Übernommen: Karten-Header mit Name + Status rechts. Ignoriert: Immichs „Rescan"-Button ist bei uns nicht nötig, weil wir den Verbindungstest als separaten Button haben.
2. **Synology DSM (Shared Folders):** Zeigt Ordner als Tabelle mit Name, Beschreibung, Größe, Status. Übernommen: die Kombination aus Pfad + Metadaten (Größe, Typ) in einer Zeile. Ignoriert: die Tabellenform — wir bleiben bei Karten, weil Speicherziele heterogene Felder haben (Cloud vs. NAS).
3. **Home Assistant (Integrations):** Jede Integration ist eine Karte mit Status-Chip und „Configure"-Button. Übernommen: der „Configure"-Ansatz statt „Edit" — bei uns „Einrichten" / „Prüfen" statt „Bearbeiten".

---

## 4. Sync-Kategorien & Import-Quellen

### 4.1 Heutiges Problem

Die Sync-Kategorien sind „rohe Flex-Zeilen mit editierbarem ID-Feld" — das ist eine Datenbank-Tabelle, die als UI-Element maskiert ist. Für Alltagsnutzer ist ein „ID-Feld" (z. B. `filme_hd`) nicht verständlich.

### 4.2 Design-Vorschlag: Kompakte Tabelle mit `<details>`-Erweiterung

```html
<section id="settings-sync-categories-section" class="mw-sync-categories">
  <h3 class="mw-section-heading">Sync-Kategorien</h3>
  <p class="mw-section-desc">
    Jede Kategorie bestimmt, in welchem Unterordner deine Medien
    auf den Speicherzielen abgelegt werden.
  </p>

  <table class="mw-sync-table" role="table">
    <thead>
      <tr>
        <th scope="col">Kategorie</th>
        <th scope="col">Unterordner</th>
        <th scope="col" class="mw-sync-target-col">NAS Medien</th>
        <!-- eine Spalte pro aktivem Speicherziel, dynamisch -->
        <th scope="col"><span class="sr-only">Aktionen</span></th>
      </tr>
    </thead>
    <tbody>
      <tr class="mw-sync-row" data-category-id="filme">
        <td class="mw-sync-cat-name">
          <span class="mw-category-chip">
            <svg class="lucide lucide-film" aria-hidden="true">…</svg>
            Filme
          </span>
        </td>
        <td>
          <code class="mw-path-value">filme</code>
        </td>
        <td class="mw-sync-target-cell">
          <code class="mw-path-value">/media/filme</code>
        </td>
        <td>
          <button type="button" class="btn-icon" aria-label="Kategorie bearbeiten">
            <svg class="lucide lucide-pencil" aria-hidden="true">…</svg>
          </button>
        </td>
      </tr>
      <!-- … -->
    </tbody>
  </table>

  <details class="mw-sync-advanced">
    <summary>Interne IDs anzeigen (für Experten)</summary>
    <!-- hier erscheinen die technischen IDs als Monospace-Tabelle -->
  </details>

  <div class="mw-sync-actions">
    <button type="button" id="btn-settings-add-category" class="btn btn-secondary btn-sm">
      Neue Kategorie
    </button>
    <button type="button" id="btn-settings-generate-default-categories"
            class="btn btn-secondary btn-sm">
      Standard-Kategorien
    </button>
  </div>
</section>
```

**Was sich ändert:**
- **ID-Feld verschwindet** aus der Hauptansicht → in ein `<details>` „Interne IDs anzeigen". Die Zuordnungslogik Ziel×Kategorie bleibt in der Tabelle erhalten (eine Spalte pro aktivem Speicherziel).
- **Kategorie-Namen als Chips** mit Lucide-Icon (Film für Filme, Tv für Serien, etc.) — visuelle Anker statt roher Text.
- **Pfade in Monospace** (`mw-path-value`) — einheitlich mit der restlichen Pfadsprache.
- **„Standard-Kategorien generieren" als Primäraktion** — der heutige grüne Sonderbutton (`background: rgba(0, 184, 148, 0.2)`) mit ✨-Emoji wird zum normalen Sekundärbutton. Emoji und Sonderfarbe verstoßen gegen die Trust-Sprache („Farbe ist Status, nicht Dekoration", Audit Zeile 48).

### 4.3 Import-Quellen

Die Import-Quellen sind heute schon relativ klar strukturiert (Liste von Pfaden mit „Ordner auswählen"-Button). Hier reicht ein **visuelles Upgrade**:

```html
<ul class="mw-import-sources" role="list">
  <li class="mw-import-source-row">
    <code class="mw-path-value">/downloads/incoming</code>
    <span class="mw-status-chip mw-status-ok">Verfügbar</span>
    <button type="button" class="btn-icon" aria-label="Quelle entfernen">×</button>
  </li>
</ul>
```

---

## 5. Fortschrittliches Speichern & Feedback

### 5.1 Sticky-Speicherleiste

**Aufbau:**

```html
<div class="mw-save-bar" role="status" aria-live="polite" hidden>
  <div class="mw-save-bar-content">
    <svg class="lucide lucide-alert-circle" aria-hidden="true">…</svg>
    <span class="mw-save-bar-text">
      Du hast ungespeicherte Änderungen in <strong>Ordner & Bibliothek</strong>.
    </span>
    <div class="mw-save-bar-actions">
      <button type="button" class="btn btn-secondary btn-sm"
              id="btn-discard-changes">Verwerfen</button>
      <button type="button" class="btn btn-accent btn-sm"
              id="btn-save-changes">Einstellungen speichern</button>
    </div>
  </div>
</div>
```

**Verhalten:**
- **Erscheint nur bei echten Änderungen** — nicht beim Laden der Seite. Die Leiste slidet von unten ein (`transform: translateY(100%)` → `translateY(0)`, `transition: transform 0.2s ease`).
- **Reiter-übergreifend:** Die Leiste ist **global** (außerhalb der Tab-Panels, am unteren Rand des `#view-settings`-Containers) und zeigt an, in welchem Reiter die Änderung stattfand.
- **Barrierefreiheit:** `role="status"` + `aria-live="polite"` — Screenreader lesen die Änderung vor, ohne den Fokus zu stehlen. Kein `alert()` (Modern-Web-Guidance, Audit-Zeile 30).
- **„Verwerfen" holt Bestätigung ein** nur wenn ≥ 3 Felder geändert wurden (sonst direkter Discard — kleine Änderungen sind reversibel).

### 5.2 Inline-Toast statt `alert()`

```html
<div class="mw-toast-container" aria-live="polite" aria-relevant="additions">
  <!-- wird dynamisch befüllt -->
</div>
```

```html
<!-- Einzelner Toast -->
<div class="mw-toast mw-toast-success" role="status">
  <svg class="lucide lucide-check-circle" aria-hidden="true">…</svg>
  <span>Einstellungen gespeichert.</span>
  <button type="button" class="mw-toast-close" aria-label="Schließen">×</button>
</div>
```

**Toast-Regeln:**
- Erfolgs-Toast: 4 Sekunden Auto-Dismiss, matte Fläche (`var(--bg-card)`), 1px left-border in `var(--status-success)`.
- Fehler-Toast: kein Auto-Dismiss, manuell schließbar, left-border in `var(--status-danger)`.
- Position: unten rechts (über der Speicherleiste), max. 3 Toasts gestapelt.
- **Kein `window.alert()`** mehr — Audit Zeile 30 und Modern-Web-Guidance sind hier eindeutig.

### 5.3 Theme-Auto-Save und Passwort-Sofortspeichern

**Dissens zur Vereinheitlichung:** Das Theme (Tab „Darstellung") und das LAN-Passwort (Tab „Sicherheit") haben heute **Sofort-Speichern-Buttons** — das ist ein anderes Paradigma als die globale Speicherleiste.

**Mein Vorschlag — zwei Klassen statt Vereinheitlichung:**

| Feld-Klasse | Verhalten | Visuell |
|---|---|---|
| **Sofort-Speichern** (Theme-Switch, LAN-Passwort) | Speichert bei Änderung sofort, kein „Ungespeicherte Änderungen"-Zustand | Inline-Status direkt am Feld: kleines `✓ Gespeichert`-Label, das 2 Sekunden nach dem Speichern wieder verblasst (`opacity: 1` → `opacity: 0`, `transition: opacity: 0.5s`). |
| **Batch-Speichern** (alle anderen Felder) | Ändert nur den Pufferzustand, globale Speicherleiste erscheint | Feld zeigt keinen Sofort-Status; Bestätigung kommt zentral über den Toast nach dem Klick auf „Einstellungen speichern". |

**Begründung der Zweiklassigkeit:** Theme und Passwort sind **sicherheits- bzw. sichtbareheitskritische Einzelfelder** — der Nutzer will sofort sehen, dass die Änderung aktiv ist (neues Theme sichtbar, Passwort gesetzt). Alle anderen Felder (Pfade, Sync-Kategorien, Benachrichtigungs-Schwellen) hängen logisch zusammen und sollten als konsistenter Snapshot gespeichert werden, damit keine Teil-Konfiguration entsteht („Inbox-Pfad ist neu, aber Outbox-Pfad noch alt").

**Visuelle Konsistenz zwischen beiden Klassen:**
- Sofort-Speichern: `✓`-Icon in `var(--status-success)` + „Gespeichert"-Text, 14px, rechts neben dem Feld, fade-out nach 2s.
- Batch-Speichern: kein Inline-Feedback am Feld, sondern die globale Speicherleiste + Toast.
- **Kein dritter Weg** — kein „Teil-Speichern"-Button innerhalb eines Tabs, kein „Änderungen verwerfen?"-Confirm-Dialog beim Tab-Wechsel (das würde die Zwei-Klassen-Logik untergraben).

---

## 6. Umgebungs-Intelligenz im visuellen Raster

### 6.1 Grundregel: Verschwinden statt Friedhof

**Prinzip:** Elemente, die unter Docker **funktionslos** sind, verschwinden **vollständig** aus dem Layout — kein leerer Raum, keine „deaktiviert"-Friedhöfe mit ausgegrauten Feldern, die nur Platz verbrauchen.

**Aber:** Es gibt eine wichtige Ausnahme — wenn ein Feature **auf dem Mac verfügbar ist und der Nutzer zwischen Docker und Mac wechselt** (z. B. Entwicklung auf dem Mac, Produktivbetrieb auf dem NAS), muss der Nutzer **erkennen können, dass das Feature existiert**, sonst hält er es fälschlich für entfernt.

### 6.2 Entscheidungsmatrix

| Element | Docker-Verhalten | Mac-Verhalten | Begründung |
|---|---|---|---|
| **Finder-Augen-Button** (Inbox/Outbox Sichtbarkeit umschalten) | **Verschwindet** | Bleibt | Finder-Integration ist macOS-spezifisch; unter Docker gibt es keinen Finder. Ein ausgegrauter Button mit „Nur auf macOS" wäre toter Raum. |
| **Auto-Finder-Checkboxes** (Output/NAS/Cloud im Finder öffnen) | **Verschwinden** | Bleiben | 同上 [sic — Rohoutput enthielt hier ein CJK-Glyphe für „dito"] — die Checkboxes steuern Finder-Verhalten, das unter Docker nicht existiert. |
| **Mac-SMB-Felder** auf Speicherziel-Karten | **Verschwinden** | Bleiben, aber in `<details>` „Erweitert" | SMB-Host/Share sind nur relevant, wenn der Mac direkt auf ein NAS zugreift. Unter Docker ist der Container-Mount-Pfad die einzige Wahrheit. |
| **Hardware-Encoding Diagnose** (VAAPI) | **Bleibt** | **Bleibt, aber als Info-Chip** „Nur unter Docker verfügbar" | VAAPI ist Docker-spezifisch, aber die Diagnose-Seite ist auch unter Mac nützlich, um zu zeigen, dass das Feature *existiert* (Transparenz des Funktionsumfangs). |
| **Papierkorb & Quarantäne** | **Bleibt** | **Bleibt** | Funktioniert in beiden Umgebungen, nur der Pfad zur Trash-Ordner ist unterschiedlich. |
| **Entwickler-Konsole** | **Bleibt** | **Bleibt** | Umgebungsunabhängig. |
| **Server-Neustart** | **Bleibt** | **Bleibt, aber Label ändert sich** zu „App neu starten" | Unter Docker ist es ein Container-Restart, unter Mac ein Prozess-Restart — die Aktion ist gleich, nur der Kontext unterscheidet sich. |

### 6.3 Wann Ausgrauen besser ist als Verschwinden

**Ausgrauen („nur auf macOS") ist besser, wenn:**
1. **Der Nutzer das Feature kennen muss**, auch wenn er es gerade nicht nutzen kann (z. B. VAAPI-Diagnose unter Mac — zeigt, dass Hardware-Encoding unter Docker verfügbar wäre).
2. **Das Feature Teil eines größeren Blocks ist**, dessen Entfernung den Block visuell zerreißen würde (z. B. wenn nur eines von drei Feldern in einer Zeile umgebungsspezifisch ist).
3. **Der Nutzer zwischen Umgebungen wechselt** (Entwicklung Mac → Produktiv Docker) und sonst denken würde, das Feature sei entfernt worden.

**Verschwinden ist besser, wenn:**
1. **Das Feature isoliert steht** und seine Entfernung keine Lücke reißt (z. B. Finder-Augen-Button neben einem Pfadfeld — das Feld bleibt, nur der Button verschwindet).
2. **Das Feature funktional sinnlos ist** (Auto-Finder-Checkboxes unter Docker — es gibt keinen Finder, den man ansprechen könnte).
3. **Das Feature technisch nicht einmal einen Disabled-Zustand hat** (Mac-SMB-Felder unter Docker — es gibt keinen SMB-Host, den man konfigurieren könnte).

### 6.4 Implementierungshinweis (kein Code, nur Struktur)

Die Umgebungserkennung läuft über ein globales `isDocker`-Flag (vermutlich schon vorhanden, wird in `app.js` an mehreren Stellen genutzt). Die CSS-Klasse `.mw-docker-only` blendet Elemente unter Docker aus (`display: none`), `.mw-mac-only` blendet Elemente unter Mac aus. **Wichtig:** Die Elemente werden nicht aus dem DOM entfernt, nur visuell versteckt — das vereinfacht die State-Verwaltung und verhindert, dass JS-Referenzen ins Leere laufen.

---

## 7. Konkrete Empfehlungen gegen die 5-Theme-Kontrastpflicht + offene Designfragen

### 7.1 Kontrast-Checkliste für die neuen Elemente

| Element | Geforderte Kontraststufe | Prüfhinweis |
|---|---|---|
| **Status-Chip Text** (`mw-status-ok`, `mw-status-warning`, etc.) | ≥ 4,5:1 auf allen 5 Themes | Die Chip-Hintergründe sind `rgba(var(--status-rgb), 0.12)` — das ergibt auf `deep-space` (dunkel) und `superfood-light` (hell) unterschiedliche Wahrnehmungen. **Prüfen:** Ob der Text auf `amber-warmth` (warm-amber Hintergrund) noch 4,5:1 erreicht. Ggf. Textfarbe auf `var(--text-main)` statt `var(--status-color)` setzen. |
| **Status-Chip Dot** (kleiner Kreis links vom Text) | ≥ 3,0:1 (als nicht-textuelles Element) | Der Dot ist rein dekorativ (Textlabel ist das semantische Signal) — 3,0:1 reicht. **Prüfen:** Ob der Dot auf `nordic-slate` (blaugrau) gegen den Chip-Hintergrund sichtbar bleibt. |
| **Monospace-Pfade** (`mw-path-value`) | ≥ 4,5:1 | Monospace-Font hat oft dünnere Strokes — **prüfen:** Ob `font-weight: 500` für Pfade nötig ist, um auf `deep-space` (dunkel) die Lesbarkeit zu halten. |
| **Wurzel-Chips im Folder-Picker** (`mw-root-chip`) | ≥ 4,5:1 für Text, ≥ 3,0:1 für Border | Aktiver Chip hat `var(--accent)` als Border — **prüfen:** Ob `var(--accent)` auf `apple-black` (fast-schwarz) noch 3,0:1 gegen den Chip-Hintergrund hat. |
| **Brotkrümelnavigation** (`mw-breadcrumb-segment`) | ≥ 4,5:1 | Inaktive Segmente sind klickbare Buttons — **prüfen:** Ob `var(--text-muted)` als Farbe für inaktive Segmente auf `superfood-light` (hell) noch 4,5:1 erreicht. Ggf. `var(--text-secondary)` statt `var(--text-muted)` verwenden. |
| **Sync-Kategorie-Chips** (`mw-category-chip`) | ≥ 4,5:1 | Chips mit Icon + Text — **prüfen:** Ob die Icon-Farbe (vermutlich `var(--accent)`) auf allen 5 Themes 3,0:1 gegen den Chip-Hintergrund hat. |
| **Speicherleiste** (`mw-save-bar`) | ≥ 4,5:1 für Text, ≥ 3,0:1 für Border | Die Leiste hat `var(--bg-card)` als Hintergrund und `var(--accent)` als Border — **prüfen:** Ob die Leiste auf `amber-warmth` (warm) nicht zu nah an der Hintergrundfarbe liegt und damit visuell verschwindet. |
| **Toast** (`mw-toast-success`, `mw-toast-error`) | ≥ 4,5:1 für Text, ≥ 3,0:1 für left-border | Toast-Hintergrund ist `var(--bg-card)` — **prüfen:** Ob die left-border in `var(--status-success)` / `var(--status-danger)` auf allen 5 Themes 3,0:1 gegen `var(--bg-card)` hat. |

### 7.2 Offene Designfragen an Alex

1. **Reiter-Anzahl: 4 oder 5?** Ich habe 5 Reiter vorgeschlagen („Ordner & Bibliothek" / „Verbindungen & Dienste" / „Aufgabe: Verarbeitung" / „Darstellung" / „System"), aber der ursprüngliche Vorschlag war 4. **Entscheidung:** Soll „Darstellung" (Theme) ein eigener Reiter sein, oder in „System" integriert? Ein eigener Reiter macht Theme-Wechsel schneller auffindbar; Integration in „System" reduziert die Reiter-Anzahl.
2. **Pfad-Zuordnung Emby ↔ App:** Ich habe eine visuelle Mapping-Zeile mit Pfeil vorgeschlagen (statt des heutigen Zwei-Felder-Grids). **Frage:** Ist die Beziehung zwischen App-Pfad und Emby-Pfad für dich intuitiv klar, oder brauchst du eine zusätzliche Erklärung („Wenn Medienwerkzeug `/media/filme/action/movie.mkv` schreibt, erwartet Emby `/volume1/media/filme/action/movie.mkv"`)?
3. **Sync-Kategorien: Tabelle oder Karten?** Ich habe eine Tabelle vorgeschlagen (kompakt, scanbar), aber die heutigen Flex-Zeilen sind kartenähnlich. **Frage:** Bevorzugst du eine tabellarische Darstellung (wie eine Excel-Tabelle) oder Karten (jede Kategorie als eigene Karte mit Unterordner-Feldern)?
4. **Sofort-Speichern vs. Batch-Speichern:** Ich habe zwei Klassen vorgeschlagen (Theme/Passwort sofort, alles andere batch). **Frage:** Gibt es weitere Felder, die du als „sofort-speichern-würdig" einschätzt (z. B. Medienserver-Wahl emby/jellyfin/plex)?
5. **Folder-Picker: Wurzel-Chips immer sichtbar?** Ich habe vorgeschlagen, dass der Folder-Picker **immer** alle Container-Mountpoints als Wurzel-Chips zeigt (auch wenn noch nichts in `settings.json` gespeichert ist). **Frage:** Ist das die richtige Lösung für die Henne-Ei-Sperre, oder soll der Nutzer zuerst einen Pfad manuell eingeben und speichern, bevor er durchsuchen kann?

### 7.3 Prüfhinweise für den Host-Agenten

1. **`/proc/self/mountinfo`-API:** Das Backend muss eine API-Route bereitstellen, die alle relevanten Mountpoints zurückgibt (gefiltert nach `/media`, `/downloads`, `/data` — nicht `/proc`, `/sys`, `/dev`). **Prüfen:** Ob `os.statvfs()` für jeden Mountpoint freien Speicherplatz und Schreibrechte zurückgibt.
2. **`data-settings-tab`-Migration:** Die 3 Stellen in `app.js`, die `[data-settings-tab="tab-sync"]` nutzen, müssen auf den neuen Alias-Mechanismus umgestellt werden. **Prüfen:** Ob ein zentraler `settingsTabMap` + `navigateToLegacyTab()` die sauberste Lösung ist, oder ob die 3 Stellen direkt auf die neuen Tab-IDs umgeschrieben werden sollen.
3. **`hidden="until-found"`-Support:** Das ist ein neues HTML-Attribut (Chrome 125+, Firefox 127+, Safari 18.4+). **Prüfen:** Ob die Zielgruppe (NAS-Nutzer, oft aktuelle Browser) das unterstützt. Falls nicht: Fallback auf `hidden` + JS-`beforematch`-Handler.
4. **`<dialog>`-Element:** Natives `<dialog>` hat `::backdrop`-Styling, aber **prüfen:** Ob das bestehende `#modal-folder-picker` als `<dialog>` umgebaut werden kann, ohne die bestehende Overlay-Logik zu brechen (z. B. `mw-modal-overlay`-Klasse, die auf `position: fixed` setzt).
5. **Theme-Kontrast automatisiert prüfen:** Es gibt kein automatisiertes Tool, das alle 5 Themes gegen alle neuen Elemente prüft. **Vorschlag:** Ein manuelles Checklist-Script, das für jedes neue Element die Hintergrund- und Vordergrundfarbe aus den CSS-Variablen extrahiert und den Kontrast berechnet (Formel: `(L1 + 0.05) / (L2 + 0.05)` wobei L = relative Luminanz).
6. **`isDocker`-Flag:** **Prüfen:** Ob das Flag zuverlässig erkennt, ob die App unter Docker läuft (z. B. `os.path.exists('/.dockerenv')` oder `os.environ.get('DOCKER_CONTAINER')`). Falsche Erkennung würde Elemente fälschlich ein-/ausblenden.
7. **Inline-Styles in `app.js`:** Der 750-zeilige imperative Renderer für Speicherziel-Karten (`app.js` Z. 8197–8954) erzeugt Karten-HTML per String-Konkatenation mit hartcodierten Inline-Styles. **Prüfen im Bauplan:** Ob dieser Renderer in eine deklarative Template-Struktur überführt werden kann (z. B. ein `renderStorageTargetCard(target)`-Helper, der sauberes DOM via `document.createElement` baut), damit die neuen Klassen (`mw-root-card`, `mw-status-chip`, `mw-card-advanced`) nicht gegen Inline-Styles arbeiten müssen. Inline-Styles haben höhere Spezifität als Klassen-Selektoren und würden sonst das 5-Theme-Theming aushebeln — das ist ein **Blocker** für die Kontrastpflicht.

8. **`settings-profiles-path`-Geisterfeld:** Im heutigen HTML (Zeile 1265–1272) existiert ein „Profile Ordner (Optional)"-Feld mit `id="settings-profiles-path"`, das laut Faktenpaket „nicht verdrahtet" ist. **Prüfen:** Ob dieses Feld im Redesign übernommen, entfernt oder als „deprecated" gekennzeichnet wird. Ein totes Feld im neuen Layout zu behalten, widerspricht der „Kein Friedhof"-Regel aus §6.

9. **Sprungmarken-Kompatibilität:** Externe Links wie `[data-settings-tab="tab-sync"]` und `#settings-sync-categories-section` (3 Stellen in `app.js`) müssen nach der Tab-Umbenennung weiterhin funktionieren. **Prüfen:** Ob der `settingsTabMap`-Alias-Mechanismus (§1.3) auch **Panel-IDs** abdeckt — `#settings-sync-categories-section` liegt innerhalb von `#settings-tab-sync`, das in `#settings-panel-folders` umbenannt wird. Der Anker-Sprung muss also entweder den neuen Panel-Namen kennen, oder das Section-Element muss eine stabile ID behalten.

---

## Resümee & Dissens-Zusammenfassung

**Zwei klare Dissense zum Faktenpaket:**

1. **5 Reiter statt 4.** Der vorgeschlagene Reiter „Verarbeitung & Ansicht" bündelt drei verschiedene Mentalmodelle (Arbeitsverhalten, Darstellung, Systemwartung) in einem Reiter — das reproduziert genau das Problem, das wir auflösen wollen. Home Assistant und Immich trennen diese Sphären. „Darstellung" (Theme) als eigenen Reiter oder in „System" zu integrieren, ist eine Alex-Entscheidung (§7.2 Frage 1).

2. **Keine Seitenleiste.** Ein linkes Settings-Menü (macOS-Systemeinstellungen-Stil) würde auf typischen NAS-Viewports (1280–1440px) den Formular-Raum fressen und ist für eine Vanilla-JS-SPA ohne Router Over-Engineering. Tabs mit horizontaler Scroll-Region + Snap sind das richtige Mittel.

**Die drei größten visuellen Quick-Wins** (geringer Aufwand, hohe Wirkung auf Alex' Kernschmerz):

- **Pfad-Zuordnung Emby ↔ App als Mapping-Zeile mit Pfeil** (§2.1) — visualisiert die Übersetzungslogik, die Alex heute nicht versteht.
- **Wurzel-Chips im Folder-Picker immer gefüllt** (§2.3) — löst die Henne-Ei-Sperre, die Alex als „ziemlich schwer" beschrieben hat.
- **Speicherziel-Karten: interner Schlüssel + Mac-SMB-Felder in `<details>` „Erweitert"** (§3.3) — entfernt das Rauschen, das Alex als „nicht sehr nutzerorientiert" wahrnimmt.

**Das größte Stolperrisiko im Handtest:** Die 5-Theme-Kontrastpflicht (§7.1) ist ohne automatisiertes Tool nur manuell prüfbar — insbesondere `amber-warmth` und `superfood-light` sind kontrastkritisch, weil sie helle Hintergründe mit warmen Akzenten kombinieren. **Empfehlung:** Vor dem Bauplan ein kurzes Kontrast-Script schreiben, das die CSS-Variablen aller 5 Themes gegen die neuen Chip-/Toast-/Border-Farben rechnet. Das spart im Handtest viele „sieht auf Theme X schlecht aus"-Runden.

**Offener Informationsbedarf, den der Bauplan klären muss:**

- Liegt `isDocker` als zuverlässiges Flag vor, oder muss es erst eingeführt werden?
- Gibt es neben den 3 bekannten `tab-sync`-Sprungmarken noch weitere harte Referenzen auf alte Tab-IDs (in Tests, Deep Links, Dokumentation)?
- Ist `<dialog>` + `hidden="until-found"` in der Zielbrowser-Matrix der NAS-Nutzer tragbar, oder brauchen wir Fallbacks?

Damit sind alle 7 Beratungsfragen beantwortet, alle Dissense benannt, alle Prüfhinweise für den Bauplan formuliert. Der Host-Agent hat damit eine vollständige Designberatung als Rohoutput.
