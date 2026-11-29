> **Archiv — ungekürzter Rohoutput** · Rolle: `grafiker` · Session: 2026-11-29-inbox-rundum · Modus: `beratung` · Task-ID: ses_dd9a0af84ffeccrdo1fDVzjun4
> Inhalt unterhalb dieser Trennlinie wird wörtlich übernommen.

---

# grafiker — Rohoutput (2026-11-29, Modus beratung)

> **Hinweis zur Designgrundlage:** `docs/designsprache.md` existiert im Arbeitsverzeichnis **nicht** (geprüft via `glob`). Verbindliche Referenz sind daher `gui/static/style.css` (`:root`-Variablen, Theme-Blöcke, Komponentenklassen) und `docs/frontend-trust-redesign-audit.md`. Alle Vorschläge sind gegen dieses bestehende System verankert — keine erfundenen Farbwerte, keine neuen Abhängigkeiten.

---

## 1. Kernthesen (5)

1. **Die Smart Inbox ist ein Arbeitswerkzeug, kein Dashboard.** Sie muss sich wie eine scanbare Dateiliste verhalten (Linear Issues, GitHub Files), nicht wie eine Card-Show. Heute konkurrieren 2 Buttons + Checkbox + Typ-Badge + Reason-Chips + Dateinamen-Subtitle + Staffel-Buttons + Typ-Override-Link um dieselbe Zeile — das ist visuelles Rauschen, keine Hierarchie.

2. **Transparenz ist ein Zweiphasenproblem, kein Spinner-Problem.** Struktur (Ordnername, Dateianzahl, Datum) ist sofort da — das Backend kann sie aus dem Dateisystem lesen. Codec/ffprobe-Tiefe ist teuer und darf *nachreichend* geladen werden. Das UI muss diese zwei Phasen ehrlich trennen: „Struktur geladen" vs. „Medienanalyse läuft" — sonst wartet der Nutzer auf einen einzelnen Spinner, der alles blockiert.

3. **Die doppelte Inbox-Darstellung (Sidebar ↔ Smart-Inbox-Karte) ist der größte IA-Bruch.** Beide zeigen dieselben Daten aus `/api/status`, aber mit unterschiedlicher Anreicherung und unterschiedlicher Aktualität (30-s-Blind-Cache). Die Sidebar wird zur reinen Navigation degradiert oder die Smart Inbox absorbiert sie — dazwischen gibt es keinen sinnvollen Dauerzustand.

4. **Fehler- und Leerzustände sind komplett unsichtbar.** `/api/inbox/analyze` schlägt still im `console.error` fehl (app.js Z. 12793–12795). Die Liste bleibt leer. Der Nutzer sieht keinen Unterschied zwischen „Inbox ist wirklich leer", „Analyse läuft noch" und „Analyse ist fehlgeschlagen". Das verletzt Leitprinzip 1 des Trust-Audits („Boring trust vor wow UI").

5. **BEREINIGEN ist ein Anti-Pattern.** Roter Danger-Button (`btn-danger btn-xs`) für eine Wartungsaktion, die keine Dateioperation ist. Copy „BEREINIGEN" in Großbuchstaben + Trash-Icon suggeriert „etwas wird gelöscht", obwohl es Pfad-Zuordnungen aufräumt. Risk-Action-Policy des Trust-Audits fordert: niedrige Risikoaktion ≠ Danger-Stil.

---

## 2. Befund zur heutigen IA (Überladenheit/Doppelung)

### 2.1 Drei Orte für Import-Themen

| Ort | Inhalt | Problem |
|---|---|---|
| Sidebar `#section-project-folders` (index.html Z. 320–333) | Ordnerliste aus `/api/status`, Klick → alter Film-Wizard | Zeigt *dieselben* Inbox-Ordner wie die Smart Inbox, aber ohne Anreicherung |
| Smart Inbox `#card-smart-inbox` (index.html Z. 427–482) | Dieselben Ordner, angereichert mit Badges/Buttons/Checkboxen | Doppelt gemoppelt mit Sidebar; eigene IA |
| Hero-Bereich + `#card-hero-abos` + StreamFab-Indikator | YouTube-Downloads, Importquellen | Import-Themen über drei Card-Ebenen verteilt |

**Ergebnis:** Der Nutzer muss drei Stellen checken, um zu wissen „was ist neu in meiner Inbox?".

### 2.2 Pro-Zeile-Überfrachtung (Smart Inbox Item)

Rekonstruiert aus `renderSmartInboxList` (app.js Z. 14270–14305):

```
[☑] [Titel] [Film/Serie-Badge] [3 Dateien · 2,4 GB · 12.11.] [Als Serie freigegeben]
    [Datei: xyz.mkv]
    [mkv] [h264] [1080p]        ← reason-Chips
    [🗑 Quarantäne]  [▶ Verarbeiten]
```

Das sind **7 visuelle Elemente** in einer einzigen Zeile/Gruppe. Zum Vergleich: Linear zeigt pro Issue-Zeile Title + Status-Pill + Assignee-Avatar + Label-Dots — fertig.

### 2.3 BEREINIGEN — Positionierung und Affordanz

- **Position:** rechts neben „Erkannte Projekte in der Inbox" (index.html Z. 457–460)
- **Stil:** `btn-danger btn-xs` — rot, Trash-Icon, „BEREINIGEN" in Caps
- **Problem:** Die Risk-Action-Policy des Trust-Audits (Z. 183–191) sagt: „niedriges Risiko = neutraler oder primärer Button mit Verb + Objekt". Pfadbereinigung ist keine Dateioperation, gehört also nicht in Danger-Stil.
- **Copy-Problem:** „BEREINIGEN" sagt nicht, *was* bereinigt wird. Trust-Audit Z. 296–301: Buttons sollen Verb + Objekt nennen.

### 2.4 Inkonsistente Ladezustände

| Bereich | Initial-Zustand | Quelle |
|---|---|---|
| Sidebar `#project-list-container` | `.loading-spinner` (index.html Z. 330) | ✓ vorhanden |
| Smart Inbox `#smart-inbox-list` | **komplett leer** (index.html Z. 471) | ✗ kein Skeleton, kein Spinner |
| Inbox-Pfad Größe | „Berechne…" als Text-Placeholder | ✗ kein visueller Lade-Indikator |
| Outbox-Pfad Größe | „Berechne…" als Text-Placeholder | ✗ dito |

### 2.5 Sequentielle Kaskade — Inbox kommt zuletzt

```
loadStatus() → updateHomepageData()
  → await fetchStats()
  → await fetchYoutubeSubscriptions()
  → await fetchSmartInboxSuggestions()   ← zuletzt
```

Die Inbox ist das *zentrale* Arbeitsmittel, wird aber als letztes geladen. Combined with 30-s-Blind-Cache und ffprobe-Kaltstart bedeutet das: Nutzer sieht eine halbfertige Seite, auf der das Wichtigste fehlt.

---

## 3. Zustandssystem Inbox

### 3.1 Ladezustand — Skeleton + zweistufiges Laden

**Prinzip:** Struktur sofort, Tiefe nachreichend. Skeleton-Pfade nutzen die bestehende `--bg-input` / `--bg-hover`-Palette für Shimmer-Effekte (kein neues Design-Token nötig).

```html
<!-- Skeleton-Zustand für #smart-inbox-list (sofort nach DOM-Ready) -->
<div id="smart-inbox-list" aria-busy="true" aria-label="Inbox wird geladen">
  <!-- 3 Skeleton-Zeilen als Platzhalter -->
  <div class="smart-inbox-skeleton" aria-hidden="true">
    <div class="skeleton-checkbox"></div>
    <div class="skeleton-body">
      <div class="skeleton-line skeleton-line--title"></div>
      <div class="skeleton-line skeleton-line--meta"></div>
    </div>
    <div class="skeleton-actions">
      <div class="skeleton-btn"></div>
      <div class="skeleton-btn skeleton-btn--primary"></div>
    </div>
  </div>
  <!-- ×3 wiederholt -->
</div>
```

```css
/* Neue CSS-Klassen — ausschließlich bestehende Variablen */
.smart-inbox-skeleton {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 18px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.02);
}
.skeleton-line {
  height: 14px;
  border-radius: var(--radius-sm);
  background: linear-gradient(90deg,
    var(--bg-input) 0%,
    var(--bg-hover) 50%,
    var(--bg-input) 100%);
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.8s ease-in-out infinite;
}
.skeleton-line--title { width: 45%; height: 16px; }
.skeleton-line--meta  { width: 30%; height: 12px; margin-top: 8px; }
.skeleton-checkbox {
  width: 16px; height: 16px;
  border-radius: var(--radius-sm);
  background: var(--bg-input);
  flex-shrink: 0;
}
.skeleton-btn {
  width: 80px; height: 32px;
  border-radius: var(--radius-md);
  background: var(--bg-input);
}
.skeleton-btn--primary { background: var(--bg-hover); }

@keyframes skeleton-shimmer {
  0%   { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

**Zweistufiger Übergang:**
1. **Phase 1 (sofort):** Skeleton-Zeilen sichtbar → signalisiert „Liste wird strukturiert"
2. **Phase 2 (nach `/api/inbox/analyze`):** Skeleton wird durch echte Einträge ersetzt. Falls Codec-Daten noch fehlen, zeigt die Zeile einen dezenten „Medienanalyse läuft…"-Chip statt der Reason-Badges.

### 3.2 Fehlerzustand mit Retry

```html
<!-- Error-Zustand für #smart-inbox-list -->
<div class="smart-inbox-error" role="alert">
  <div class="smart-inbox-error-icon">
    <!-- Lucide alert-circle, inline-SVG, stroke: var(--danger) -->
  </div>
  <div class="smart-inbox-error-body">
    <strong>Inbox-Analyse fehlgeschlagen</strong>
    <p class="smart-inbox-error-detail">
      Die Projekte in der Inbox konnten nicht geladen werden.
      Möglicherweise ist der Inbox-Ordner nicht erreichbar.
    </p>
  </div>
  <button class="btn btn-secondary btn-sm" id="btn-inbox-retry">
    Erneut versuchen
  </button>
</div>
```

```css
.smart-inbox-error {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: var(--radius-md);
  background: rgba(239, 68, 68, 0.06);
  color: var(--text-main);
}
.smart-inbox-error strong { color: var(--danger); }
.smart-inbox-error-detail {
  margin: 4px 0 0;
  font-size: 0.85rem;
  color: var(--text-muted);
}
```

**JS-Anbindung (app.js Z. 12786–12795):** Der `catch`-Block ersetzt aktuell nur `console.error`. Erweiterung: Bei Error → Skeleton entfernen, Error-Block einsetzen, Retry-Button triggert `fetchSmartInboxSuggestions()` erneut.

### 3.3 Leerzustand ( Inbox ist analysiert, aber leer)

Heute schon vorhanden (app.js Z. 14409), aber verbesserungswürdig:

```html
<!-- Bestehender Leerzustand — straffere Formulierung -->
<div class="smart-inbox-empty">
  <p>Inbox ist leer — keine verarbeitbaren Projekte gefunden.</p>
  <p class="smart-inbox-empty-hint">
    Lege Film- oder Serien-Dateien in den Inbox-Ordner, um sie hier zu sehen.
  </p>
</div>
```

```css
.smart-inbox-empty {
  text-align: center;
  padding: 32px 20px;
  border: 1px dashed var(--border-light);
  border-radius: 8px;
  color: var(--text-muted);
  font-size: 0.9rem;
}
.smart-inbox-empty-hint {
  margin-top: 6px;
  font-size: 0.82rem;
  color: var(--text-dark);
}
```

### 3.4 Teilaktualisierung „Codecs werden geprüft…"

Wenn Phase 1 (Struktur) bereits gerendert ist, aber ffprobe-Daten nachreichen:

```html
<!-- Innerhalb einer Smart-Inbox-Zeile, an Stelle der Reason-Chips -->
<span class="smart-inbox-analysis-chip" aria-live="polite">
  <span class="loading-spinner" style="width:10px; height:10px; border-width:2px; margin:0; display:inline-block; vertical-align:middle;"></span>
  Medienanalyse läuft…
</span>
```

```css
.smart-inbox-analysis-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  color: var(--text-muted);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--border-light);
}
```

### 3.5 Verarbeitungsstatus je Projekt (ROADMAP #95)

Das bestehende `.status-badge`-System (style.css Z. 324–358) bietet bereits `.online`, `.warning`, `.offline`, `.neutral`, `.error`. Für die Queue-Status (`queued`, `running`, `done`, `warning`, `failed`, `conflict`, `skipped`, `partial`) aus dem Trust-Audit (Z. 159–177) werden zusätzliche Modifier benötigt — **alle innerhalb des bestehenden `.status-badge`-Patterns**:

```css
.status-badge.queued   { background: rgba(148,163,184,0.12); color: var(--text-muted); }
.status-badge.running  { background: rgba(59,130,246,0.15);  color: var(--primary); }
.status-badge.done     { background: rgba(16,185,129,0.15);  color: var(--success); }
.status-badge.failed   { background: rgba(239,68,68,0.2);    color: var(--danger); }
.status-badge.conflict { background: rgba(245,158,11,0.15);  color: var(--warning); }
.status-badge.skipped  { background: rgba(148,163,184,0.08); color: var(--text-dark); }
.status-badge.partial  { background: rgba(245,158,11,0.15);  color: var(--warning); }
```

**Position in der Smart-Inbox-Zeile:** Der Status-Chip ersetzt den „Verarbeiten"-Button, solange ein Projekt in der Queue ist. Kein zusätzlicher Button, kein separates Panel — der Chip sitzt an der Stelle, an der sonst der Primärbutton steht.

```html
<!-- Statt des Verarbeiten-Buttons, solange das Projekt verarbeitet wird -->
<span class="status-badge running" aria-label="Verarbeitung läuft">
  <span class="loading-spinner" style="width:10px; height:10px; border-width:2px; margin:0; display:inline-block; vertical-align:middle; margin-right:4px;"></span>
  Läuft
</span>
```

### 3.6 „Aktualisiert vor…"-Indikator

```html
<!-- Im Card-Header von #card-smart-inbox, rechts neben dem Titel -->
<span class="smart-inbox-freshness" aria-label="Zuletzt aktualisiert">
  Aktualisiert vor 12 s
</span>
```

```css
.smart-inbox-freshness {
  font-size: 0.75rem;
  color: var(--text-dark);
  font-weight: 400;
  margin-left: auto;
  white-space: nowrap;
}
```

**Logik:** Timestamp des letzten `/api/inbox/analyze`-Responses merken, per `setInterval` (10 s) als „vor X s" / „vor X min" formatieren. Bei Reload → „gerade aktualisiert". Wenn Cache-Alter > 30 s → Farbe wechselt zu `var(--text-muted)`, bei > 60 s → „Aktualisieren"-IconButton erscheint.

---

## 4. Straffziehungs-Vorschläge

### 4.1 Sidebar und Smart Inbox zusammenführen

**Problem:** Sidebar `#section-project-folders` und Smart Inbox `#card-smart-inbox` zeigen dieselben Daten. Die Sidebar bietet weniger Information und einen anderen Klick-Flow (alter Film-Wizard). Zwei Quellen der Wahrheit, die durch 30-s-Cache auseinanderdriften.

**Maßnahme:** Sidebar wird zur reinen **Navigation** (aufklappbare Ordnerstruktur, wie Apple Files Sidebar), Smart Inbox bleibt der **Arbeitsbereich**. Die Sidebar zeigt nur noch: Ordnername + Dateianzahl (kein Badge, kein Size, kein Datum). Klick → scrollt zur Smart-Inbox-Zeile + highlightet sie kurz.

**Skizze Sidebar neu:**
```html
<div class="sidebar-section" id="section-project-folders">
  <div class="section-header">
    <h2>Projektordner</h2>
    <span class="badge" id="project-folders-count">3</span>
  </div>
  <div class="section-content">
    <ul class="project-list-nav">
      <li class="project-nav-item" data-project="Law & Order S01E01">
        <span class="project-nav-name">Law & Order S01E01</span>
        <span class="project-nav-count">3</span>
      </li>
      <!-- keine Badges, kein Wizard-Trigger -->
    </ul>
  </div>
</div>
```

**Was ENTFÄLLT:**
- Sidebar-eigener Klick-Flow zum alten Film-Wizard (`selectProject(p)` → `#context-series`/`#context-movie`)
- Sidebar-interne Badges und Detail-Anreicherung
- Separate Datenquelle (Sidebar nutzt denselben `/api/inbox/analyze`-Cache wie die Smart Inbox)

### 4.2 BEREINIGEN — Umbenennen und zurückstufen

**Problem:** `btn-danger btn-xs` für eine Nicht-Dateioperation. Copy „BEREINIGEN" in Caps + Trash-Icon suggeriert irreversible Löschung.

**Maßnahme:**
- **Copy:** „BEREINIGEN" → „Pfade prüfen" (neutral, beschreibt was passiert)
- **Stil:** `btn-secondary btn-xs` statt `btn-danger btn-xs`
- **Icon:** `lucide-search-check` statt `lucide-trash-2`
- **Position:** Aus der Kopfzeile „Erkannte Projekte" herausnehmen, in einen „Wartung"-Abschnitt unterhalb der Projektliste verschieben (oder als dezenter Textlink unter der Pfad-Anzeige)

**Skizze:**
```html
<!-- Statt dem roten Button in der Kopfzeile -->
<h4>Erkannte Projekte in der Inbox</h4>
<!-- BEREINIGEN-Button hier weg -->

<!-- Stattdessen unterhalb der Pfad-Anzeige: -->
<div class="workspace-maintenance">
  <button class="btn btn-secondary btn-xs" id="btn-paths-clean-trigger">
    Pfade prüfen
  </button>
</div>
```

**Was ENTFÄLLT:**
- `btn-danger`-Stil auf dieser Aktion
- Trash-Icon-Assoziation mit einer Nicht-Lösch-Aktion
- Visuelle Dominanz in der Card-Kopfzeile

### 4.3 Reason-Chips und Badge-Leiste entschlacken

**Problem:** Pro Zeile bis zu 3 Reason-Chips (`[mkv] [h264] [1080p]`) + Typ-Badge + Meta-Segment + Filename-Subtitle + Type-Override-Link. Das sind zu viele Informationsebenen auf derselben Zeile.

**Maßnahme:** Reason-Chips werden in die Meta-Zeile integriert (ein Segment statt separate Chips), Typ-Badge bleibt als einziger farbiger Anker. Filename-Subtitle und Type-Override-Link werden in einen **aufklappbaren Detailbereich** verschoben (Chevron-Toggle, wie bei den Serien-Gruppen bereits umgesetzt).

**Skizze kompakte Zeile:**
```
[☑] [Film] Law & Order S01E01     3 Dateien · 2,4 GB · 12.11.    [▶ Verarbeiten]
        mkv · h264 · 1080p · Datei: law.order.s01e01.mkv
```

Die zweite Zeile (Meta-Details) ist standardmäßig sichtbar, aber in `var(--text-muted)` und `font-size: 0.78rem)` — klar als Sub-Information erkennbar. Reason-Chips werden zu einem einzigen Meta-Segment zusammengefasst: `mkv · h264 · 1080p` statt drei separater Badges.

**Was ENTFÄLLT:**
- Separate Reason-Chip-Row (`<div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px">`, app.js Z. 14290–14292)
- Visuelle Trennung zwischen Meta und Reason — alles fließt in eine Zeile

### 4.4 Inbox/Outbox-Pfad und „Berechne…"-Größen

**Problem:** Die Pfad-Anzeige (index.html Z. 436–453) nimmt viel vertikalen Raum ein (2-spaltiges Grid mit Label + Pfad + Öffnen-Button + Größe). Die „Berechne…"-Größe ist ein reiner Text-Placeholder ohne Lade-Indikator.

**Maßnahme:**
- Pfad-Anzeige in eine **kompakte einzeilige Darstellung** überführen: `Inbox: /pfad/zur/inbox (2,4 GB) · Öffnen` — ein `Öffnen`-Link statt zweier Buttons
- „Berechne…" wird durch einen Mini-Skeleton-Balken ersetzt (gleiche Shimmer-Animation wie die Inbox-Skeletons)
- Wenn Größe geladen: Skeleton wird durch Text ersetzt

**Skizze:**
```html
<div class="workspace-paths-compact">
  <div class="workspace-path-row">
    <span class="workspace-path-label">Inbox</span>
    <code class="workspace-path-value">/volume1/inbox</code>
    <span class="workspace-path-size" id="inbox-size-display">
      <span class="skeleton-line" style="width:50px; height:12px; display:inline-block;"></span>
    </span>
    <button class="btn-text-link" id="btn-open-inbox">Öffnen</button>
  </div>
  <div class="workspace-path-row">
    <span class="workspace-path-label">Outbox</span>
    <code class="workspace-path-value">/volume1/outbox</code>
    <span class="workspace-path-size" id="outbox-size-display">
      <span class="skeleton-line" style="width:50px; height:12px; display:inline-block;"></span>
    </span>
    <button class="btn-text-link" id="btn-open-outbox">Öffnen</button>
  </div>
</div>
```

**Was ENTFÄLLT:**
- 2-spaltiges Grid-Layout für Pfad-Anzeige
- Separate „Öffnen"-Buttons mit Icon (`btn-secondary btn-sm` mit Folder-Open-SVG) → werden zu dezenten Textlinks
- „Berechne…"-Text als sichtbarer Placeholder

### 4.5 Gruppenbanner und Sort-Bar leiser stellen

**Problem:** `#smart-inbox-group-banner` (style.css Z. 4093–4211) nutzt Violett (`rgba(139, 92, 246, ...)`) als dominante Farbe — das ist ein eigenes Farbsignal neben den Typ-Badges. Die Sort-Bar (`#smart-inbox-sort-bar`) ist `position: sticky` und nimmt permanente Breite ein.

**Maßnahme:**
- Gruppenbanner: Violett-Fläche auf `rgba(139, 92, 246, 0.04)` reduzieren (ist bereits teilweise so bei `.smart-inbox-group-row`), Border auf `var(--border-light)` statt Violett. Das Banner wird zur Information, nicht zum Eye-Catcher.
- Sort-Bar: „Sortieren:"-Label entfernen (die Buttons sind selbsterklärend), Sort-Bar nur einblenden wenn > 3 Projekte vorhanden.

**Was ENTFÄLLT:**
- Violett als eigenes Farbsignal im Gruppenbanner → nutzt `var(--border-light)` und `var(--bg-surface)`
- „Sortieren:"-Textlabel in der Sort-Bar (app.js Z. 4464)
- Sort-Bar bei ≤ 3 Projekten (dann ist Sortierung trivial)

### 4.6 Quarantäne-Button zurückstufen

**Problem:** Quarantäne ist eine riskante Dateioperation (Trust-Audit: „hoch bis kritisch"), aber sitzt als `btn-danger btn-sm` direkt neben dem Primärbutton. Pro Zeile zwei gleichgewichtete Buttons.

**Maßnahme:** Quarantäne wird zum **Sekundär-Action** — Icon-only `btn-secondary btn-xs` ohne Textlabel, nur mit `title="In Quarantäne verschieben"`. Der Primärbutton („Verarbeiten") bleibt der einzige Text-Button pro Zeile.

**Skizze:**
```
[☑] [Film] Law & Order S01E01     3 Dateien · 2,4 GB · 12.11.    [▶ Verarbeiten]  [🗑]
```

Der Quarantäne-Button wird visuell zum „Overflow"-Action — gleichrangig mit einem „Mehr"-Menü, das man später draus machen könnte.

**Was ENTFÄLLT:**
- `btn-danger`-Stil auf dem Quarantäne-Button
- Textlabel „Quarantäne" → nur noch Icon + `title`-Attribut
- Visuelle Gleichrangigkeit mit dem Primärbutton

---

## 5. Referenz-Apps/Patterns

### 5.1 Linear — Issue-Liste als Primärpattern

**Quelle:** Linear (linear.app) — Issue-Liste, Pattern-Referenz aus gesichertem Wissen über deren UI.

**Was übernommen wird:**
- **Scanbare Zeilenhierarchie:** Titel (stark) + Meta (muted, eine Zeile) + Status-Pill (rechts). Keine Card-Container pro Item, keine Shadow-Elevation.
- **Status als Chip, nicht als Farbe allein:** Linear nutzt Text-Label + Farbe + Form (Kreis/Icon) — exakt das `.status-badge`-Pattern aus dem Trust-Audit.
- **Filter/Sort als dezente Toolbar:** Linear zeigt Sort-Buttons nur als kleine Segmented-Control ohne „Sortieren:"-Label.

**Was bewusst ignoriert wird:**
- Linears Keyboard-First-Navigation (Cmd+K) — für ein NAS-Werkzeug mit Touch/NAS-Use-Case nicht prioritär.
- Linears Command-Palette — zu viel JS-Infrastruktur für Vanilla-JS-Frontend.

### 5.2 Apple Files / Finder — Sidebar-Navigation + Detail-View-Trennung

**Quelle:** macOS Finder (Sidebar + List View), Pattern-Referenz aus gesichertem Wissen.

**Was übernommen wird:**
- **Sidebar als reine Navigation:** Finder-Sidebar zeigt Ordnerstruktur ohne Content-Details. Klick → Hauptbereich zeigt Inhalt. Genau das Verhältnis, das ich für Sidebar ↔ Smart Inbox vorschlage (Vorschlag 4.1).
- **Status-Bar unten:** Finder zeigt „X Objekte, Y GB verfügbar" als dezenten Footer. Das „Aktualisiert vor…"-Pattern (3.6) folgt diesem Ansatz.

**Was bewusst ignoriert wird:**
- Finder's Icon-Größen und Vorschau-Thumbnails — für Medien-Dateien relevant, aber erst in Phase 2 sinnvoll (Poster/Thumbnails brauchen eigenes Backend).
- Column View — zu viel Layout-Infrastruktur für den aktuellen Scope.

### 5.3 GitHub Files-Ansicht — Skeleton-Loading + Fehlerzustände

**Quelle:** GitHub Repository File List (github.com), Pattern-Referenz aus gesichertem Wissen.

**Was übernommen wird:**
- **Skeleton-Rows während des Ladens:** GitHub zeigt Skeleton-Zeilen in exakt der Höhe der späteren Content-Zeilen — kein Spinner, kein „Lädt…"-Text. Das ist das direkte Vorbild für die Skeleton-Zeilen in 3.1.
- **Fehlerzustand mit Retry:** GitHub zeigt bei Fetch-Fehler eine Inline-Message mit „Retry"-Button — nicht als Modal, nicht als Toast. Genau das Error-Pattern in 3.2.

**Was bewusst ignoriert wird:**
- GitHub's Breadcrumb-Navigation — die Inbox hat keine verschachtelte Ordner-Navigation (das wäre Phase 2 mit aufklappbaren Mehrdatei-Ordnern, ROADMAP #71).
- GitHub's Batch-Selection mit Shift-Click — zu viel JS-Interaktion für den aktuellen Scope; Checkbox-en-basierte Auswahl (bereits vorhanden) reicht.

---

## 6. Quellen, Referenzen & Lizenzen

| Referenz | Typ | Lizenz/Hinweis |
|---|---|---|
| `gui/static/style.css` (`:root`, Theme-Blöcke, `.status-badge`, `.loading-spinner`, `.btn-*`, `.smart-inbox-*`) | Projekt-eigenes CSS | Kein externe Abhängigkeit; alle vorgeschlagenen CSS-Klassen nutzen ausschließlich bestehende Custom Properties (`--text-main`, `--text-muted`, `--text-dark`, `--bg-surface`, `--bg-input`, `--bg-hover`, `--border-light`, `--border-glass`, `--primary`, `--accent`, `--accent-rgb`, `--success`, `--warning`, `--danger`, `--radius-sm`, `--radius-md`, `--radius-lg`) |
| `docs/frontend-trust-redesign-audit.md` | Projekt-eigene Doku | Leitprinzipien, Statusmodell, Risk-Action-Policy, Copy-Regeln als verbindliche Referenz |
| Linear (Issue-Liste) | Pattern-Referenz (Inspiration) | Keine Code-Übernahme; nur Hierarchie- und Status-Chip-Pattern als Konzept-Referenz |
| macOS Finder (Sidebar + List View) | Pattern-Referenz (Inspiration) | Keine Code-Übernahme; nur IA-Trennung Navigation ↔ Arbeitsbereich als Konzept-Referenz |
| GitHub (File List Skeleton + Error) | Pattern-Referenz (Inspiration) | Keine Code-Übernahme; nur Skeleton-Loading und Error-Retry als Konzept-Referenz |
| Lucide Icons (inline SVGs) | Bereits im Projekt verwendet | Keine neue Abhängigkeit — alle vorgeschlagenen Icons (`alert-circle`, `search-check`, `chevron-right`) sind im bestehenden Lucide-Set vorhanden und werden bereits als inline-SVGs eingebunden (siehe index.html) |

**Keine neuen Drittanbieter-Abhängigkeiten.** Alle Vorschläge arbeiten mit dem bestehenden CSS-Variablen-System, dem bestehenden `.status-badge`-Pattern, dem bestehenden `.btn`-Hierarchy-System und dem bestehenden inline-SVG-Ansatz (Lucide-Stil).

---

*Ende des Rohoutputs. Keine Entscheidungen getroffen — alle Vorschläge sind Diskussionsgrundlage.*