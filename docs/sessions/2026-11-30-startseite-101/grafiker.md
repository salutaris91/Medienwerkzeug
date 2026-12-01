# Rohoutput grafiker — Startseite #101

> **Hinweis zur Design-Grounding:** `docs/designsprache.md` existiert im Arbeitsverzeichnis nicht. Ich melde das Fehlen explizit und arbeite ohne sie — ausschließlich gestützt auf das Faktenpaket, `docs/frontend-trust-redesign-audit.md`, `docs/sessions/2026-11-30-startseite-101/marktrecherche.md` sowie die referenzierten CSS-/HTML-Ausschnitte. Alle Präzedenz-Apps sind entweder aus der Marktrecherche verifiziert oder als reine Gedächtnis-Referenz gekennzeichnet.

---

## 1. Design-Diagnose

### 1.1 Was nach „KI-Landingpage" aussieht (und warum)

| Symptom | Stelle | Warum es falsch ist |
|---|---|---|
| **Card-in-Card-Suppe** | `#view-empty` → 5 Vollbreiten-`.card`s, darin je 2–4 Unter-`.card`s mit `background: rgba(255,255,255,0.01)` und `border: 1px solid var(--border-light)` | Verschachtelte Container ohne Informationsgewinn. Jede Unter-Card hat denselben Radius, dieselbe Padding-Tiefe, dieselbe Border — der Nutzer erkennt keine Hierarchie. |
| **800px-Spotlight + translateY(-2px)** | `style.css` Z. 457–511 (`.card::before`, `.card:hover`) | Schwebe-Effekt auf statischen, nicht-klickbaren Großcontainern (`#card-smart-inbox`, `#card-conversion-stats`). Affordanz-Bruch: Hover suggeriert „klickbar", aber es passiert nichts. In `theme-deep-space` bereits per `!important` deaktiviert — zeigt, dass der Effekt systemisch falsch ist, nicht nur theme-spezifisch. |
| **Pink-Violett-Hover global** | `style.css` Z. 610–612 (`.btn-primary:hover { background: linear-gradient(135deg, #f472b6, #a78bfa); }`) | Hartcodierter SaaS-Farbwert außerhalb jedes Theme-Tokens. Zerstört `apple-black` (weiß → Pink), `amber-warmth` (amber → Pink), `superfood-light` (navy → Pink). |
| **Fehlalarm-Rot** | `#folder-size-warning` mit `#ef4444`; Outbox >0 rot; `metrics_loading` als rotes Banner | Normale Betriebszustände (gefüllte Outbox, laufende Metrik-Berechnung) werden als Gefahr inszeniert. Farbe = Status, nicht Dekoration (Audit-Prinzip 2) — hier verletzt. |
| **Tote Kacheln** | `#card-media-library-stats` mit 4× `–`; `#dashboard-queue-compact` tot; `#backup-target-*` tot; `#home-library-health-container` nur Platzhalter | Symmetrische 4er-Grids mit „Noch nicht erfasst" sind das klassische KI-Dashboard-Symptom aus der Marktrecherche §2.3. |
| **Header-Dopplung** | `#nas-status-container` oben (Docker: `display:none`) ↔ `#hero-nas-badge` unten in Card | Docker-Modus versteckt den Header-Status, erzeugt aber unten eine zweite, visuell unabhängige Status-Karte. Markup-Bug: fehlendes `<div class="status-indicators">` nach `.header-logo` (Z. 283–309). |

### 1.2 Positive Anker (nicht anfassen)

- **`#card-smart-inbox`** mit `workspace-paths-compact`, `workspace-path-row`, `#btn-paths-clean-trigger`, Filter-Chips, Skeleton-Loadern — das ist der eigentliche Arbeitsbereich. Hier stimmt die Hierarchie im Großen und Ganzen.
- **`#smart-inbox-list`** mit Skeleton-Animation, ARIA-Attributen, Bulk-Actions — handwerklich solide.
- **`#btn-home-open-library`** als einziger Primär-CTA im Bibliotheksblock — klare Affordanz.
- **Bestehende Theme-Tokens** (`--bg-card`, `--border-glass`, `--text-muted`, `--accent`) sind gut strukturiert; das Problem ist nicht das Token-System, sondern die Inline-Styles und hartcodierten RGBA-Werte, die es umgehen.

---

## 2. Zielbild & Hierarchie

### 2.1 Leitbild: „Handwerklich gebautes Medien-Cockpit"

Die Startseite ist **kein Dashboard** im Sinne von „zeige alles gleichzeitig", sondern eine **Arbeits-Startseite mit kontextuellem Status**. Der Nutzer öffnet die App, um:
1. Dateien in der Inbox zu verarbeiten (Primärauftrag),
2. zu sehen, ob die Bibliothek gesund ist (sekundär),
3. gelegentlich Speicher- und Konvertierungsstatistik zu prüfen (tertiär).

Daraus folgt eine **klare Dreistufen-Hierarchie**:

| Stufe | Element | Visuelles Gewicht |
|---|---|---|
| **Dominante Arbeitsfläche** | `#card-smart-inbox` (Deine Projekte) | Volle Breite, größte Typo, Primär-CTAs, keine Konkurrenz |
| **Status-Streifen** | Bibliothekszustand + Speicher + Verbindungen | Kompakte Einzeiler/Haarlinien, keine eigenen Cards |
| **Historie (eingeklappt)** | Konvertierungs-Statistik + Protokoll | `<details>` geschlossen, nur Summe sichtbar |

### 2.2 Typografie-Skala (Vorschlag, alle Werte in `rem`)

| Rolle | Größe | Gewicht | Farbe |
|---|---|---|---|
| Seiten-H1 (view-Titel) | 1.25rem | 600 | `var(--text-main)` |
| Bereichs-H2 (z.B. „Deine Projekte") | 1.0rem | 600 | `var(--text-main)` |
| Unter-H3 (z.B. „Erkannte Projekte") | 0.875rem | 600 | `var(--text-main)` |
| Label (Pfad-Label, Spaltenkopf) | 0.8rem | 500 | `var(--text-muted)` |
| Kennzahl (Mono, tabular) | 1.0rem (niemals >1.2rem auf Startseite) | 600 | `var(--text-main)` oder `var(--accent)` |
| Metazeile (Freshness, „Letzte Aktualisierung") | 0.75rem | 400 | `var(--text-muted)` |

**Maximalgröße für Kennzahlen:** 1.2rem auf der Startseite. Die heutigen 2em/1.8em-Zahlen (`#stats-saved-space`, `#stats-average-ratio`) gehören in ein eingeklapptes `<details>` oder in den Bereich „Werkzeuge".

### 2.3 Abstands-Raster

- **Bereichs-Abstand** (zwischen Hauptblöcken): 24px (`margin-bottom`)
- **Gruppen-Abstand** (innerhalb eines Blocks): 12–16px
- **Zeilen-Abstand** (Key-Value-Paare): 8px
- **Haarlinie** als Trenner: `border-bottom: 1px solid var(--border-glass)` — keine Card-Border drumherum

### 2.4 Was hoverbar sein darf

| Element | Hover-Effekt | Begründung |
|---|---|---|
| `.btn`, `.btn-primary`, `.btn-secondary` | `background` + `border-color` hellen, kein `translateY` | Echte Klick-Targets |
| `.project-item` (Sidebar-Navigation) | `background: var(--bg-hover)` | Echte Navigation |
| `.smart-inbox-item` (Inbox-Zeile) | `background: var(--bg-hover)` | Echte Zeile mit Aktionen |
| `.nav-tab` | Farbe + Unterstrich | Echte Tab-Navigation |
| **Statische Cards** (`#card-smart-inbox`, `#card-conversion-stats`) | **Kein Hover** | Keine Affordanz für nicht-klickbare Container |
| `.card::before` Spotlight | **Entfernen** (oder nur auf `.interactive-card`) | Dekorativer Effekt ohne Funktion |

---

## 3. Layout-Optionen A/B/C mit HTML-Skizzen

### 3.1 Option A — Ein-Spalten-Cockpit (empfohlen für den Start)

**Prinzip:** Ein einziger Inhalts-Stream unter dem Header. Dominante Arbeitsfläche oben, Status-Streifen darunter, Historie eingeklappt am Ende. Kein zweiter Spalt-Druck seitens der `.master-sidebar`.

**Warum empfohlen:** Die `.master-sidebar` (350px, `grid-layout` Z. 438–443) frisst bereits horizontalen Platz. Eine einspaltige Detail-Area lässt `#card-smart-inbox` die volle verfügbare Breite (~900px auf 1440er Monitor) und erstickt lange Dateinamen nicht.

```html
<!-- index.html: #view-empty, semantische Blöcke -->
<div id="view-empty" class="view-panel active">

  <!-- 1. DOMINANTE ARBEITSFLÄCHE -->
  <section id="card-smart-inbox" class="workspace-primary" aria-labelledby="h-inbox">
    <header class="workspace-header">
      <h2 id="h-inbox">Deine Projekte</h2>
      <div class="workspace-meta">
        <span id="smart-inbox-freshness" class="freshness"></span>
        <button class="btn btn-secondary btn-xs" id="btn-inbox-refresh">Neu scannen</button>
      </div>
    </header>

    <!-- Arbeitsordner: kompakte Key-Value-Zeilen, keine Sub-Cards -->
    <div class="workspace-paths-compact">
      <div class="workspace-path-row">
        <span class="workspace-path-label">Inbox</span>
        <span class="workspace-path-value" id="inbox-path-display">–</span>
        <span class="workspace-path-size" id="inbox-size-display">–</span>
        <button class="btn btn-ghost btn-xs" id="btn-open-inbox">Öffnen</button>
      </div>
      <div class="workspace-path-row">
        <span class="workspace-path-label">Outbox</span>
        <span class="workspace-path-value" id="outbox-path-display">–</span>
        <span class="workspace-path-size" id="outbox-size-display">–</span>
        <button class="btn btn-ghost btn-xs" id="btn-open-outbox">Öffnen</button>
      </div>
    </div>

    <hr class="hairline">

    <!-- Inbox-Projekte -->
    <div class="inbox-list-section">
      <div class="inbox-list-header">
        <h3>Erkannte Projekte in der Inbox</h3>
        <button class="btn btn-secondary btn-xs" id="btn-paths-clean-trigger">Aufräumen…</button>
      </div>
      <div id="smart-inbox-filter-bar">…</div>
      <div id="smart-inbox-sort-bar">…</div>
      <div id="smart-inbox-list" aria-busy="true">…</div>
    </div>
  </section>

  <!-- 2. STATUS-STREIFEN: Bibliothek + Speicher + Verbindungen -->
  <section class="status-strip" aria-label="Systemstatus">
    <div class="status-strip-row">
      <span class="status-strip-label">Bibliothek</span>
      <span class="status-strip-value" id="library-health-summary">Noch nicht geprüft</span>
      <a href="#library" class="status-strip-link">Prüfen →</a>
    </div>
    <div class="status-strip-row">
      <span class="status-strip-label">NAS</span>
      <span class="status-strip-value" id="storage-summary">– / –</span>
      <span class="status-strip-bar"><progress id="nas-progress" max="100" value="0"></progress></span>
    </div>
    <div class="status-strip-row">
      <span class="status-strip-label">Importquellen</span>
      <span class="status-strip-value" id="import-sources-summary">Prüfe…</span>
    </div>
  </section>

  <!-- 3. HISTORIE (eingeklappt) -->
  <details class="history-details">
    <summary>Konvertierung &amp; Optimierung <span class="history-summary" id="conversion-summary">—</span></summary>
    <div class="history-body">
      <div class="savings-compact">
        <span>Ersparnis: <strong id="stats-saved-space">–</strong></span>
        <span>Dateien: <strong id="stats-total-files">–</strong></span>
        <span>Ø Ratio: <strong id="stats-average-ratio">–</strong></span>
      </div>
      <details class="chart-details">
        <summary>Letzte 15 Konvertierungen (Balken)</summary>
        <div id="dashboard-bar-chart">…</div>
      </details>
      <details class="table-details">
        <summary>Protokoll (6 Spalten)</summary>
        <div class="table-scroll" tabindex="0" role="region" aria-labelledby="h-history">
          <table class="files-table" id="dashboard-history-table">…</table>
        </div>
      </details>
    </div>
  </details>

</div>
```

**CSS-Skizze (Auszug):**

```css
.workspace-primary {
  background: var(--bg-card);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-md);
  padding: 20px 24px;
  margin-bottom: 24px;
}
.workspace-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 16px;
}
.workspace-header h2 { font-size: 1.25rem; font-weight: 600; }
.workspace-paths-compact { display: flex; flex-direction: column; gap: 8px; }
.workspace-path-row {
  display: grid;
  grid-template-columns: 70px 1fr auto auto;
  gap: 12px;
  align-items: baseline;
  padding: 6px 0;
}
.workspace-path-label { font-size: 0.8rem; color: var(--text-muted); font-weight: 500; }
.workspace-path-value {
  font-family: var(--font-mono);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.workspace-path-size {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.hairline { border: 0; border-top: 1px solid var(--border-glass); margin: 16px 0; }

.status-strip {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin-bottom: 24px;
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-md);
  background: var(--bg-card);
}
.status-strip-row {
  display: grid;
  grid-template-columns: 110px 1fr auto;
  gap: 12px;
  align-items: center;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-glass);
  font-size: 0.875rem;
}
.status-strip-row:last-child { border-bottom: 0; }
.status-strip-label { color: var(--text-muted); font-weight: 500; }
.status-strip-value { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.status-strip-bar { width: 120px; }
.status-strip-bar progress { width: 100%; height: 4px; }

.history-details > summary,
.chart-details > summary,
.table-details > summary {
  cursor: pointer;
  padding: 10px 16px;
  font-size: 0.875rem;
  font-weight: 500;
  list-style: none;
  display: flex;
  align-items: center;
  gap: 8px;
}
.history-details > summary::before { content: '▸'; transition: transform 0.2s; }
.history-details[open] > summary::before { transform: rotate(90deg); }
```

**Responsive Verhalten:**
- `≥ 1200px`: volle Breite der Detail-Area (~900px).
- `900–1200px`: `grid-template-columns` der Path-Row kollabiert zu `70px 1fr auto` (Größe rutscht unter den Pfad).
- `< 900px`: Sidebar wird zum Top-Bar oder Hamburger (existiert bereits als Master-Detail); Path-Row wird `grid-template-columns: 1fr` mit umbrechenden Zeilen.

---

### 3.2 Option B — Zweispaltiges Desktop-Cockpit

**Prinzip:** Links die dominante Arbeitsfläche (Inbox + Bibliothek), rechts ein schmaler Status-Rail (Speicher + Verbindungen + Konvertierungs-Summe). Nur ab `≥ 1400px` aktiv.

**Risiko:** Die `.master-sidebar` (350px) + die Detail-Area (1fr) + ein rechter Status-Rail (280px) erzeugen bei 1440px Monitoren nur ~650px für die Inbox. Lange Dateinamen ersticken.

**Gegenmaßnahmen (Pflicht, wenn B gewählt wird):**

1. **Container Queries auf `#card-smart-inbox`:**
   ```css
   #card-smart-inbox { container-type: inline-size; container-name: inbox; }
   @container inbox (max-width: 600px) {
     .workspace-path-row { grid-template-columns: 1fr; }
     .workspace-path-size { grid-row: 2; }
   }
   ```
2. **`minmax(0, 1fr)` auf der Wert-Spalte** + `text-overflow: ellipsis` + `title`-Attribut für den vollen Pfad.
3. **`line-clamp: 1`** auf `.workspace-path-value` als Fallback.
4. **Tabular Nums** (`font-variant-numeric: tabular-nums`) auf `.workspace-path-size`, damit Zahlen beim 6-Sekunden-Polling nicht springen.
5. **Scrollcontainer** für `#smart-inbox-list` mit `max-height: 60vh; overflow-y: auto` und `position: sticky; top: 0` auf dem Filter-Bar.
6. **Priorisierung:** Bei `< 600px` Inbox-Container-Breite wird der rechte Status-Rail **unter** die Inbox geschoben (via `grid-template-areas` oder `display: contents` + Reorder), nicht daneben.

```html
<!-- Skizze für Option B -->
<div class="detail-content detail-content--two-col">
  <div class="detail-primary">
    <section id="card-smart-inbox" class="workspace-primary">…</section>
    <section class="status-strip">… (Bibliothek + Verbindungen)</section>
  </div>
  <aside class="detail-rail" aria-label="Speicher & Konvertierung">
    <div class="rail-block" id="rail-storage">
      <h3>Speicher</h3>
      <div class="rail-kv"><span>NAS</span><span id="rail-nas-usage">–</span></div>
      <progress id="nas-progress" max="100" value="0"></progress>
    </div>
    <div class="rail-block" id="rail-conversion">
      <h3>Konvertierung</h3>
      <div class="rail-kv"><span>Ersparnis</span><span id="stats-saved-space">–</span></div>
      <div class="rail-kv"><span>Ratio</span><span id="stats-average-ratio">–</span></div>
      <a href="#tools">Details →</a>
    </div>
  </aside>
</div>
```

```css
.detail-content--two-col {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  gap: 24px;
  align-items: start;
}
@media (max-width: 1399px) {
  .detail-content--two-col { grid-template-columns: 1fr; }
  .detail-rail { order: 2; }
}
```

---

### 3.3 Option C — Radikal entschlackte Arbeits-Startseite (Statistik nach Werkzeuge)

**Prinzip:** Die Startseite zeigt **ausschließlich** `#card-smart-inbox` + einen kompakten Bibliotheks-Statusstreifen. Alles andere (Speicher, Konvertierung, Verbindungen) wandert in den Bereich „Werkzeuge" oder „Bibliothek pflegen".

**Vorteil:** Maximale Fokus-Ruhe. Kein visueller Wettbewerb mit der Inbox.
**Nachteil:** Verliert den „Cockpit-Charakter" — Nutzer müssen einen Tab-Wechsel machen, um Speicher zu prüfen.

```html
<!-- Skizze für Option C -->
<div id="view-empty" class="view-panel active">
  <section id="card-smart-inbox" class="workspace-primary">… (vollständig wie A)</section>

  <section class="status-strip status-strip--minimal">
    <div class="status-strip-row">
      <span class="status-strip-label">Bibliothek</span>
      <span class="status-strip-value" id="library-health-summary">–</span>
      <a href="#library">Prüfen →</a>
    </div>
  </section>

  <!-- Alles andere entfernt — wandert in #view-tools -->
</div>
```

**Mein Bewertung als grafiker:** Option C ist zu radikal. Speicher- und Verbindungsstatus sind **legitime** Startseiten-Infos (der Nutzer will auf einen Blick sehen, ob das NAS erreichbar ist), aber sie gehören nicht in den Wettbewerb mit der Inbox. Option A löst das besser.

---

## 4. Header-, Docker- & Statusarchitektur

### 4.1 Header-Reparatur (Pflicht, unabhängig von Layout-Option)

**Problem:** `index.html` Z. 283–309 zeigt ein fehlendes `<div class="status-indicators">` nach `.header-logo`. Die Status-Items (`#nas-status-container`, `#streamfab-status-container`) hängen direkt unter `<header>`, nicht in einem Wrapper.

**Fix-Skizze:**

```html
<header class="app-header">
  <div class="header-logo">…</div>
  <div class="status-indicators">  <!-- FEHLT HEUTE -->
    <button class="btn btn-accent-outline" id="header-queue-btn">…</button>
    <div class="status-item" id="nas-status-container">
      <span class="status-label">NAS</span>
      <span class="status-badge offline" id="nas-badge">Lade…</span>
    </div>
    <div class="status-item" id="streamfab-status-container">
      <span class="status-label">Import-Quellen</span>
      <span class="status-badge" id="streamfab-badge">Prüfe…</span>
    </div>
  </div>
</header>
```

### 4.2 Docker vs. Desktop: Eine Wahrheit, zwei Darstellungen

Heute: `body.runtime-docker #nas-status-container { display: none !important }` (Z. 2872–2885) versteckt den Header-NAS-Status unter Docker, aber `#hero-nas-badge` in der Card unten zeigt ihn erneut — Dopplung.

**Zielarchitektur:**

| Runtime | Header zeigt | Hauptbereich zeigt |
|---|---|---|
| **Desktop** | NAS-Status (SMB/Mount erreichbar?), Import-Quellen (Streamfab-Host) | Bibliothekszustand + Speicher (NAS-Volume) + Import-Quellen (lokal) |
| **Docker** | NAS-Status (Volume-Mount erreichbar?), Import-Quellen (Container-intern) | Bibliothekszustand + Speicher (Docker-Volume) + Import-Quellen (Container-intern) |

**Konkret:** Der Header-Status zeigt **immer** die Verbindungs-Ehrlichkeit („NAS: erreichbar" / „NAS: Volume nicht gemountet"). Die Status-Items im Hauptbereich zeigen **denselben** Zustand, aber mit kontextuellem Detail (Pfad, Belegung). Keine Dopplung — der Header ist der **einzige** Ort für die Verbindungs-Ampel, der Hauptbereich zeigt Speicher-Details.

**Fix:** `#hero-nas-badge` und `#hero-streamfab-badge` aus der Card `#card-storage-import-sources` entfernen. Stattdessen: Der Header-Badge bleibt die einzige Quelle. Die Card im Hauptbereich zeigt nur Speicher-Details (Belegung, Pfad).

### 4.3 Theme-Konsistenz des Headers

Heute: `.app-header { background: rgba(15, 23, 42, 0.8); }` (Z. 243) — hartcodiertes dunkles Navy, unabhängig vom Theme. In `superfood-light` (cremeweiß) ist der Header dunkelblau → Bruch.

**Fix via Tokens:**

```css
.app-header {
  background: color-mix(in oklab, var(--bg-surface) 85%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--border-glass);
  /* KEIN hartcodiertes rgba(15, 23, 42, 0.8) */
}
```

**Achtung:** `color-mix(in oklab)` verwenden, **niemals `in oklch`** (Chromium-Bug 565837690, siehe Marktrecherche §5.2).

### 4.4 `.status-badge.neutral` Kontrast

Heute: `.status-badge.neutral { color: var(--text-muted); }` — in `deep-space` ist `--text-muted: #94a3b8` auf `rgba(148, 163, 184, 0.12)` Background → OK. In `superfood-light` ist `--text-muted: #4a6b82` auf demselben Background → dunkel auf hell, OK. Aber: In `apple-black` ist `--text-muted: #86868b` auf `rgba(148, 163, 184, 0.12)` → Grau auf fast-transparent → Kontrast prüfen (möglicherweise < 4.5:1).

**Empfehlung:** `.status-badge.neutral` explizit pro Theme setzen:

```css
body.theme-apple-black .status-badge.neutral {
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-muted); /* #86868b — ggf. aufhellen auf #a1a1a6 */
}
```

---

## 5. Bibliotheks-, Speicher- und Konvertierungsblöcke

### 5.1 Bibliotheks-Block aus `/api/nas/health-status`

Heute: `#card-media-library-stats` mit 4 toten `–`-Kacheln + `#card-library-health-state` mit Platzhalter-Icon. Zwei Cards, ein Thema.

**Ziel: Ein einziger, ehrlicher Block.**

```html
<section class="library-block" aria-labelledby="h-library">
  <header class="library-block-header">
    <h2 id="h-library">Bibliothek</h2>
    <span class="library-freshness" id="library-freshness">Noch nie geprüft</span>
  </header>

  <!-- Zustand: Erststart / gescannt / Befunde / veraltet -->
  <div class="library-state" id="library-state" data-state="unknown">
    <!-- data-state: unknown | scanning | healthy | findings | stale -->
    <div class="library-state-row">
      <span class="library-state-icon" id="library-state-icon" aria-hidden="true">?</span>
      <div class="library-state-text">
        <strong id="library-state-title">Noch kein Zustand erfasst</strong>
        <span id="library-state-desc">Starte eine Prüfung im Bereich Bibliothek pflegen.</span>
      </div>
      <a href="#library" class="btn btn-ghost btn-xs" id="btn-library-open">Prüfen →</a>
    </div>
  </div>

  <!-- Bestandszahlen (nur sichtbar, wenn data-state != unknown) -->
  <div class="library-stats-compact" id="library-stats-compact" hidden>
    <span><span class="kv-label">Filme</span> <strong id="media-stat-movies">–</strong></span>
    <span><span class="kv-label">Serien</span> <strong id="media-stat-series">–</strong></span>
    <span><span class="kv-label">Episoden</span> <strong id="media-stat-episodes">–</strong></span>
    <span><span class="kv-label">Gesamt</span> <strong id="media-stat-size">–</strong></span>
  </div>
</section>
```

```css
.library-block {
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-md);
  background: var(--bg-card);
  padding: 16px 20px;
  margin-bottom: 24px;
}
.library-block-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 12px;
}
.library-state-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.library-state-icon {
  width: 28px; height: 28px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 50%;
  background: var(--bg-hover);
  color: var(--text-muted);
  font-size: 0.9rem;
  font-weight: 600;
}
.library-state[data-state="healthy"] .library-state-icon { background: rgba(16, 185, 129, 0.12); color: var(--success); }
.library-state[data-state="findings"] .library-state-icon { background: rgba(245, 158, 11, 0.12); color: var(--warning); }
.library-state[data-state="stale"] .library-state-icon { background: rgba(148, 163, 184, 0.12); color: var(--text-muted); }

.library-stats-compact {
  display: flex;
  gap: 20px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border-glass);
  font-size: 0.875rem;
}
.library-stats-compact .kv-label {
  color: var(--text-muted);
  font-size: 0.8rem;
  margin-right: 4px;
}
.library-stats-compact strong {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}
```

**Zustandslogik (JS-seitig, nur skizziert):**

| `data-state` | Icon | Titel | Beschreibung |
|---|---|---|---|
| `unknown` | `?` | Noch kein Zustand erfasst | Starte eine Prüfung im Bereich Bibliothek pflegen. |
| `scanning` | `…` (Spinner) | Prüfung läuft… | Je nach Scan-Fortschritt. |
| `healthy` | `✓` | Alles in Ordnung | N Befunde, zuletzt geprüft vor X Minuten. |
| `findings` | `!` | N Befunde | X Warnungen, Y Fehler. Details in Bibliothek pflegen. |
| `stale` | `⏱` | Letzte Prüfung vor X Stunden | Prüfung wiederholen empfohlen. |

### 5.2 Speicher: Donut vs. flache Balken

Heute: 140×140px Donut-Ring (`#widget-storage`) mit `stroke-dasharray`-Animation.

**Empfehlung:** Donut **entfernen**, durch flachen Horizontal-Balken ersetzen.

**Begründung:**
- Der Donut verbraucht 140×140px = 19.600px² für eine einzige Prozentzahl.
- Ein Horizontal-Balken (Höhe 6px, Breite 100%) zeigt denselben Wert auf 6×200 = 1.200px² — 16× effizienter.
- Referenz: Beszel, Cockpit, Sonarr — alle nutzen flache Balken für Speicher.

```html
<div class="storage-block">
  <div class="storage-row">
    <span class="storage-label">NAS</span>
    <progress id="nas-progress" max="100" value="0" class="storage-bar"></progress>
    <span class="storage-value" id="nas-usage-text">– / –</span>
  </div>
  <div class="storage-row" id="backup-row" hidden>
    <span class="storage-label">Backup</span>
    <progress id="backup-progress" max="100" value="0" class="storage-bar"></progress>
    <span class="storage-value" id="backup-usage-text">– / –</span>
  </div>
</div>
```

```css
.storage-row {
  display: grid;
  grid-template-columns: 70px 1fr auto;
  gap: 12px;
  align-items: center;
  padding: 8px 0;
}
.storage-bar {
  width: 100%;
  height: 6px;
  border-radius: 3px;
  appearance: none;
  -webkit-appearance: none;
}
.storage-bar::-webkit-progress-bar {
  background: var(--bg-hover);
  border-radius: 3px;
}
.storage-bar::-webkit-progress-value {
  background: var(--accent);
  border-radius: 3px;
  transition: width 0.5s ease;
}
.storage-value {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
```

**Warnschwelle (Farbe ist Status):**
- `< 75%`: `var(--accent)` (neutral)
- `75–90%`: `var(--warning)`
- `> 90%`: `var(--danger)` + `#folder-size-warning` Banner (nur dann, nicht permanent)

### 5.3 Konvertierung: `<details>` für Chart/Tabelle

Heute: 15-Balken-Chart + 6-Spalten-Tabelle offen über die ganze Seite.

**Ziel:** Startseite zeigt nur die Summe („Ersparnis: X GB bei N Dateien · Ø Ratio Y"). Details in `<details>`.

```html
<details class="history-details" id="conversion-details">
  <summary>
    Konvertierung &amp; Optimierung
    <span class="history-summary" id="conversion-summary">
      Ersparnis: <strong id="stats-saved-space">–</strong> ·
      <strong id="stats-total-files">–</strong> Dateien ·
      Ø Ratio <strong id="stats-average-ratio">–</strong>
    </span>
  </summary>
  <div class="history-body">
    <details class="chart-details">
      <summary>Letzte 15 Konvertierungen</summary>
      <div id="dashboard-bar-chart">…</div>
    </details>
    <details class="table-details">
      <summary>Protokoll</summary>
      <div class="table-scroll" tabindex="0" role="region" aria-labelledby="h-history">
        <table class="files-table">…</table>
      </div>
    </details>
  </div>
</details>
```

**Quarantäne-Mitnahmeeffekt (Read-only):** Falls der Quarantäne-Block aus `#99` visuell sinnvoll ist (d.h. es gibt tatsächlich Quarantäne-Dateien), zeigt die Startseite eine **einzige** Zeile:

```html
<div class="quarantine-compact" id="quarantine-compact" hidden>
  <span class="quarantine-label">Quarantäne</span>
  <span class="quarantine-value" id="quarantine-count">0</span>
  <a href="#tools" class="quarantine-link">Prüfen →</a>
</div>
```

Wenn `quarantine-count = 0`: Zeile verstecken. Kein visueller Lärm für leere Zustände.

---

## 6. Theme- & Interaktionshygiene

### 6.1 `.btn-primary:hover` — Pink-Violett-Gradient raus

**Heute (Z. 610–612):**
```css
.btn-primary:hover {
  background: linear-gradient(135deg, #f472b6, #a78bfa);
  box-shadow: 0 4px 20px rgba(236, 72, 153, 0.4);
}
```

**Fix:** Token-basiert, theme-konsistent.

```css
.btn-primary:hover {
  background: linear-gradient(135deg,
    color-mix(in oklab, var(--accent) 85%, white),
    color-mix(in oklab, var(--accent) 95%, black));
  box-shadow: 0 4px 20px var(--accent-glow);
}
```

**Spezialfall `apple-black`:** `--primary: #ffffff`, `--accent: #0071e3`. Der Gradient `linear-gradient(135deg, #ffffff 0%, #0071e3 100%)` (Z. 144) erzeugt weiße Schrift auf weißem Gradient → unsichtbar.

**Fix für `apple-black`:**

```css
body.theme-apple-black .btn-primary {
  background: var(--accent); /* #0071e3, nicht den White→Blue-Gradient */
  color: #ffffff;
}
body.theme-apple-black .btn-primary:hover {
  background: color-mix(in oklab, var(--accent) 85%, black);
}
```

### 6.2 `.card:hover` — Spotlight + translateY nur für interaktive Cards

**Heute (Z. 457–511):** Alle `.card`s bekommen Spotlight + translateY.

**Fix:** Effekt auf `.interactive-card` beschränken (existiert bereits als Selektor Z. 522–525).

```css
/* Global entfernen */
.card::before { display: none; }
.card:hover { transform: none; box-shadow: var(--shadow-glass); border-color: var(--border-glass); }

/* Nur für echte interaktive Cards */
.interactive-card:hover {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
```

**Was bleibt hoverbar:** Buttons, Sidebar-Navigation, Inbox-Zeilen, Tabs. Nicht: statische Container-Cards.

### 6.3 Fehlalarm-Rot raus

| Element | Heute | Ziel |
|---|---|---|
| `#folder-size-warning` | Immer sichtbar bei Outbox >0 | Nur bei `> threshOutbox` (z.B. 90% NAS-Füllung) |
| Outbox-Größe `#outbox-size-display` | Rot wenn >0 | Neutral (`var(--text-muted)`), Warnung erst ab Schwelle |
| `metrics_loading` Banner | Rot | Neutral (`var(--bg-hover)` + `var(--text-muted)`) |

### 6.4 Fokus-Ringe

Heute (Z. 207–216): `outline: 2px solid var(--accent); outline-offset: 3.5px;` — gut.

**Ergänzung für `superfood-light`:** `--accent: #f08aa0` (Pink) auf `--bg-base: #fcefe6` (Creme) → Kontrast prüfen. Ggf. `--accent` in `superfood-light` auf `#d94671` (dunkleres Pink) anpassen für 3:1 UI-Grenzen.

### 6.5 Inline-RGBA beseitigen

Alle `rgba(255,255,255,0.01)`, `rgba(255,255,255,0.05)` Inline-Styles in `index.html` durch CSS-Klassen ersetzen:

```css
.subtle-surface {
  background: var(--bg-hover);
  border: 1px solid var(--border-glass);
  border-radius: var(--radius-sm);
  padding: 12px;
}
```

**Betroffene Stellen (aus Faktenpaket):**
- `#card-media-library-stats` `.media-stat-item` (Z. 472–487)
- `#widget-storage`, `#widget-savings`, `#widget-ratio`, `#widget-chart`, `#widget-history` (Z. 503, 519, 541, 568, 583, 593, 614)
- `#home-library-health-container` (Z. 649)
- `#dashboard-queue-compact` (Z. 456)

---

## 7. Test-/Semantik-Grenzen

### 7.1 Testverträge (aus Faktenpaket, unverletzbar)

Folgende IDs und Klassen **müssen** erhalten bleiben:

| ID/Klasse | Stelle | Funktion |
|---|---|---|
| `#view-empty` | `index.html` Z. 378 | View-Container |
| `#card-smart-inbox` | Z. 391 | Haupt-Card |
| `#btn-paths-clean-trigger` | Z. 423 | Aufräumen-Button |
| `.workspace-paths-compact` | Z. 404 | Container für Inbox/Outbox |
| `.workspace-path-row` | Z. 405, 411 | Zeilen |
| `.workspace-path-label` | Z. 406, 412 | Labels |
| `.workspace-path-value` | Z. 407, 413 | Werte |
| `.workspace-path-size` | Z. 408, 414 | Größen |
| `#inbox-path-display` | Z. 407 | Inbox-Pfad |
| `#outbox-path-display` | Z. 413 | Outbox-Pfad |
| `#inbox-size-display` | Z. 408 | Inbox-Größe |
| `#outbox-size-display` | Z. 414 | Outbox-Größe |
| `#btn-open-inbox` | Z. 409 | Öffnen-Button |
| `#btn-open-outbox` | Z. 415 | Öffnen-Button |

### 7.2 Was umstrukturiert werden darf

- `#card-media-library-stats` → kann in `.library-block` umbenannt werden, wenn die IDs `#media-stat-movies`, `#media-stat-series`, `#media-stat-episodes`, `#media-stat-size` erhalten bleiben.
- `#card-storage-import-sources` → kann in `.storage-block` + `.status-strip` aufgeteilt werden, wenn `#nas-usage-circle`, `#nas-usage-percent-text`, `#nas-usage-detail-text`, `#nas-usage-path-text`, `#backup-target-*` IDs erhalten bleiben oder sauber migriert werden.
- `#card-conversion-stats` → kann in `<details class="history-details">` verpackt werden, wenn `#stats-saved-space`, `#stats-saved-percent`, `#stats-size-in`, `#stats-size-out`, `#stats-total-files`, `#stats-average-ratio`, `#stats-average-ratio-percent`, `#dashboard-bar-chart`, `#dashboard-history-tbody` erhalten bleiben.
- `#card-library-health-state` → kann in `.library-block` integriert werden, wenn `#home-library-health-icon`, `#home-library-health-title`, `#home-library-health-desc`, `#btn-home-open-library` erhalten bleiben.

### 7.3 ARIA-Pflichten

- `<details>`/`<summary>`: Keine `<button>` oder `<a>` in `<summary>` verschachteln (Marktrecherche §5.1).
- Scrollbare Tabellen: `tabindex="0"`, `role="region"`, `aria-labelledby` (Marktrecherche §5.4).
- `thead { position: sticky; inset-block-start: 0; }` für lange Protokoll-Tabellen.
- `aria-live="polite"` auf allen Status-Badges (bereits vorhanden, Z. 299, 305, 524, 528).

---

## 8. Empfehlung & offene Designfragen

### 8.1 Empfehlung

**Option A (Ein-Spalten-Cockpit)** als Default. Begründung:

1. **Platzkonflikt mit `.master-sidebar` minimiert:** Die Inbox bekommt die volle Breite der Detail-Area (~900px auf 1440er Monitor). Lange Dateinamen werden nicht erstickt.
2. **Klare Hierarchie:** Eine dominante Arbeitsfläche, ein Status-Streifen, eine eingeklappte Historie. Kein visueller Wettbewerb.
3. **Responsive einfach:** Keine Container-Query-Akrobatik nötig (im Gegensatz zu Option B).
4. **Testverträge leicht zu wahren:** Alle relevanten IDs/Klassen bleiben an Ort und Stelle, nur die umgebenden Container werden verschlankt.

**Option B** nur wenn Alex explizit einen „Cockpit-Look" mit rechtem Status-Rail will — dann aber mit den in §3.2 beschriebenen Gegenmaßnahmen (Container Queries, `minmax(0, 1fr)`, `text-overflow`, Tabular Nums, Scrollcontainer).

**Option C** zu radikal. Speicher- und Verbindungsstatus sind legitime Startseiten-Infos.

### 8.2 Offene Designfragen für Alex

1. **Layout-Option:** A, B oder C? (Empfehlung: A)
2. **Konvertierungs-Statistik:** Soll die Summe („Ersparnis: X GB") auf der Startseite sichtbar bleiben (in `<summary>`), oder komplett in „Werkzeuge" wandern?
3. **Bibliotheks-Block:** Sollen die 4 Bestandszahlen (Filme/Serien/Episoden/Gesamt) in der kompakten Zeile bleiben, oder nur der Zustand („N Befunde" / „Alles in Ordnung")?
4. **Quarantäne-Mitnahme:** Soll die Startseite eine Quarantäne-Zeile zeigen (nur wenn >0), oder komplett ohne?
5. **Header-Status unter Docker:** Soll der Header-NAS-Badge (`#nas-status-container`) unter Docker sichtbar gemacht werden (heute `display: none`), oder bleibt der Header schlank und der Docker-Nutzer sieht den Status nur im Hauptbereich?
6. **`superfood-light` `--accent`:** Soll `--accent: #f08aa0` auf ein dunkleres Pink (`#d94671`) angepasst werden für besseren Kontrast? (Aktuell möglicherweise < 3:1 für UI-Grenzen.)
7. **`apple-black` `.btn-primary`:** Soll der White→Blue-Gradient (`linear-gradient(135deg, #ffffff 0%, #0071e3 100%)`) durch ein flaches `background: var(--accent)` ersetzt werden? (Empfehlung: ja, weil weiße Schrift auf weißem Gradient unsichtbar ist.)
8. **Outbox-Warnschwelle:** Ab welchem Wert soll die Outbox-Größe von neutral auf Warnung (`var(--warning)`) wechseln? (`threshOutbox` ist im Backend definiert, aber der UI-Schwellwert ist heute hardcoded >0.)
9. **Donut-Entfernung:** Soll der 140×140-Donut (`#widget-storage`) komplett durch einen flachen Balken ersetzt werden, oder bleibt er als visuelles Anker-Element? (Empfehlung: entfernen, siehe §5.2.)
10. **`#dashboard-queue-compact`:** Tot laut Faktenpaket. Soll er entfernt werden, oder bleibt er als Platzhalter für ein zukünftiges Feature?

### 8.3 Design-Risiken

| Risiko | Schwere | Gegenmaßnahme |
|---|---|---|
| **Test-Regression:** JS selektiert IDs, die bei Umbau verloren gehen | Hoch | Vor Umsetzung: Alle IDs aus §7.1 in `app.js` grepren und unverändert lassen. |
| **Theme-Regression:** `color-mix(in oklab)` in älteren Browsern | Mittel | Fallback: `background: var(--bg-surface)` ohne `color-mix`. |
| **Docker-Regression:** `body.runtime-docker`-Selektoren (Z. 2872–2885) verstecken Elemente, die der neue Umbau anders platziert | Mittel | Vor Umsetzung: Alle `runtime-docker`-Selektoren prüfen und anpassen. |
| **`<details>`-Accessibility:** Screenreader lesen `<summary>` nicht immer vor | Niedrig | `aria-expanded` manuell setzen (JS), oder `<details>` nur für nicht-kritische Inhalte. |
| **Container Queries:** Browser-Support < 2023 | Niedrig | Fallback: Viewport-basierte `@media`-Queries. |

---

**Ende des Rohoutputs.** Bereit zur Archivierung unter `/Users/alex/Documents/Medienwerkzeug-wt-startseite-101/docs/sessions/2026-11-30-startseite-101/grafiker.md`.
