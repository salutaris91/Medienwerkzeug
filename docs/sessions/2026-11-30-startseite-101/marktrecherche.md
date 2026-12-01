# Markt- & UX-Dossier — Startseite überarbeiten & ent-KI-fizieren (`ROADMAP #101`)

> **Hinweis zur Daten- & Quellenhygiene:** Alle externen Befunde wurden aus Web-Quellen und standardisierten `modern-web-guidance`-Richtlinien paraphrasiert und destilliert (als reine Struktur-/UX-Inspiration gemäß `docs/kreativteam.md` §1, niemals als Kopiervorlage). Keine Drittanbieter-Screenshots gespeichert; keine neuen Drittanbieter-Bibliotheken erforderlich.

---

## 1. Status des Mobbin-Connectors (transparent vermerkt)

- Ein Lesezugriff über das Mobbin-MCP-Werkzeug (`search_screens`) wurde geprüft, jedoch serverseitig mit `Mobbin MCP requires a paid plan` abgelehnt.
- Gemäß Mobbin-Best-Practices wurde sofort ohne Retry und ohne Ersatzbehauptungen gestoppt; es fließen **null** Mobbin-Screens in dieses Dossier ein. Alle unten aufgeführten Produkt-Patterns stammen aus verifizierter Web-Recherche realer Self-Hosted-/Desktop-Werkzeuge sowie `modern-web-guidance`.

---

## 2. Warum Dashboards „von KI gemacht“ wirken (destillierte Diagnose)

Aus der UX-/Frontend-Analyse generischer KI-Dashboards („Vibe-Coded SaaS Slop“) ergeben sich fünf typische Erkennungsmerkmale — die im aktuellen `#view-empty` von Medienwerkzeug nahezu vollständig vorliegen:

1. **Rekursive Card-in-Card-Verschachtelung („Card Soup“):** Außen große abgerundete `.card`-Container, darin weitere `.card`-Unterboxen (`rgba(255,255,255,0.01)`) mit identischem Rahmenradius statt klarer Listen, Teilerlinien (`1px` Border) oder kompakter Key-Value-Zeilen.
2. **Dekorative SaaS-Effekte auf Arbeitsflächen:** 800-px-Maus-Spotlights (`.card::before`), Schwebe-Animationen (`translateY(-2px)`) auf nicht-klickbaren Großcontainern und generische Pink-/Violett-Hover-Gradienten (`#f472b6 → #a78bfa` auf `.btn-primary:hover`).
3. **Unverdrahtete Platzhalter-Kacheln & Scheingenauigkeit:** Symmetrische 4er-Statistik-Grids mit `–` („Noch nicht erfasst“) oder dauerhaft inaktiven Statusboxen („Backup-Sync inaktiv“), die Platz verbrauchen, ohne echte Daten zu tragen.
4. **Überdimensionierte Vanity-Charts vor operativer Arbeit:** Große `2em`-Zahlen, ein 140×140-px-Donut-Ring im Leerraum, ein 15-Balken-Diagramm und eine 6-spaltige Historientabelle auf der Haupt-Startseite — obwohl der Nutzer die App öffnet, um **Dateien in der Inbox zu verarbeiten** oder **Bibliotheksbefunde zu prüfen**.
5. **Farbe als Dekoration oder Fehlalarm:** Rote Gefahrenfarbe (`var(--danger)`) für normale Betriebszustände (gefüllte Outbox `> 0 Byte` oder laufende Hintergrundberechnung), konkurrierende Primär-Buttons (`.btn-primary`) in nachrangigen Karten.

---

## 3. Reale Vergleichslösungen & Architektur-Patterns (Self-Hosted & Utility-Apps)

### A. Sonarr v4 / Radarr v4 (Medien-Pipeline & Manuelle Zuordnung)
- **Trennung von Arbeit und Systemstatus:** Arbeitslisten (*Activity / Queue / Manual Import*) nutzen die volle Breite für kompakte, scanbare Dateizeilen mit klaren Aktionen. *System > Status* hält Health-Warnungen (nur echte Befunde als ruhige Hinweiszeilen; bei 0 Fehlern kein Riesenblock) und Speicherplatz (*Disk Space* als schlichte Pfad-Zeile mit Balken + `Frei / Gesamt` in Monospace) streng sachlich.
- **Was übernehmen:** Flache, horizontale Speicherbalken je echtem Mount/Ziel statt großem Donut; Health-Zustand als kompakte Ampel-/Statuszeile mit Direkt-Sprung in die Pflegeansicht.
- **Was bewusst ignorieren:** Komplexe Indexer-/Kalender-Navigation (Medienwerkzeug ist ein lokales Aufbereitungs- und Pflege-Cockpit, kein automatischer Downloader).

### B. Beszel & Cockpit (Red Hat Linux Web Console) — Ruhige Server-/Storage-Übersicht
- **Beszel:** Zeigt Server- und Container-Gesundheit sowie Partitionen über extrem ruhige, flache Zeilen mit schmalen Fortschrittsbalken, klaren Einheiten und zurückhaltender Typografie ohne verschachtelte Unterkarten.
- **Cockpit (`cockpit-storaged`):** Gruppiert zusammengehörige Systemfakten in **einer** ruhigen Sektion mit horizontalen Haarlinien (`border-bottom`) statt Einzel-Cards pro Kennzahl; Statusfarben erscheinen ausschließlich bei Warnung (`>= 75–85 %`) oder kritischem Füllstand (`>= 90–95 %`).
- **Was übernehmen:** Kompakte System-/Speicherleiste bzw. Seiten-/Fußstreifen ohne Card-in-Card; neutrale Darstellung normaler Füllstände (inkl. Outbox unterhalb der Warnschwelle).

### C. Immich (Self-Hosted Medienverwaltung — *Server Stats & Jobs*)
- **Klare Hierarchie:** Aktive Verarbeitung und Handlungsbedarf stehen im Fokus; Bestandszahlen (*Fotos / Videos / Speicher*) erscheinen als kompakte einzeilige Kennzahlenleiste (Inline-Stat-Strip), nicht als raumgreifende Einzelkarten.
- **Was übernehmen:** Bestandszahlen (`Filme · Serien · Episoden`) und Bibliothekszustand (`N Befunde` / `Alles in Ordnung`) aus dem vorhandenen Health-Cache (`GET /api/nas/health-status`) zu **einem** ehrlichen, kompakten Bibliotheks-Block verschmelzen — und wenn noch nie gescannt wurde, als dezente Ein-Zeilen-Einladung statt vier leerer `–`-Kacheln darstellen.

### D. Tdarr (Transcoding-Dashboard) — Negativ-/Abgrenzungsreferenz für Statistik-Gewichtung
- **Beobachtung:** Tdarr stellt große Transcode-Ersparnis-Zähler, Tortendiagramme und lange Protokolltabellen prominent ins Haupt-Dashboard, weil Tdarr ein vollautomatischer 24/7-Hintergrund-Transcoder ist.
- **Abgrenzung für Medienwerkzeug:** Im Medienwerkzeug ist Transkodierung ein **Mittel zum Zweck** innerhalb kuratierter Einzel-/Staffel-Aufträge. Eine kompakte Zusammenfassung („Gesamt erspart: X GB bei N Dateien · Ø Ratio“) reicht auf der Startseite völlig; Balkendiagramm und 6-Spalten-Einzelprotokoll gehören eingeklappt (`<details>`) oder in den Bereich `Werkzeuge` ausgelagert.

### E. Linear / Apple System Settings (Handwerkliche Ruhe & Hierarchie)
- **Patterns:** Genau **eine** dominante Arbeitsfläche pro View (`Deine Projekte`); ein einziger visueller Primär-CTA-Typ; ruhige Sekundärflächen ohne Hover-Hüpfen; Pfade und Größen konsequent mit `font-variant-numeric: tabular-nums` bzw. Monospace, damit Zahlen beim 6-Sekunden-Polling nicht springen.

---

## 4. Table Stakes vs. Bloat für `ROADMAP #101`

- **Table Stakes (ohne die das Cockpit unfertig oder kaputt wirkt):**
  1. **Konsistenter Header in Desktop & Docker:** Repariertes `.status-indicators`-Wrapper-DIV in `index.html`; ehrliche Verbindungsanzeige auch unter Docker (Volume-/Mount-Erreichbarkeit statt unsichtbarem `#nas-status-container` oben und doppelter Karte unten); Kontrast-Fixes für `superfood-light` (`.app-header` / `.status-badge.neutral`) und `apple-black` (`.btn-primary` + Entfernung des Pink-Violett-Hover-Gradienten).
  2. **`Deine Projekte` unangefochten auf Platz 1:** Alle bestehenden `#99`-Smart-Inbox-Funktionen und Test-Verträge bleiben unangetastet erhalten; darunter kein totes `#dashboard-queue-compact` mehr; Outbox-Größe neutral statt Fehlalarm-Rot (Warnfarbe erst ab echter Warnschwelle `threshOutbox`, und kein rotes Warnbanner während `metrics_loading`).
  3. **Null tote Mockup-Zellen:** Jede sichtbare Zahl auf der Startseite ist echt verdrahtet oder bei Nicht-Konfiguration/Erststart ehrlich zusammengeklappt (z. B. Bibliotheksbestand + Bibliothekszustand gemeinsam aus dem gecachten `/api/nas/health-status` gespeist; inaktives Cloud-Ziel nicht als leere Kachel aufblasen; verwaiste `#hero-*`-Selektoren in `updateHomepageData` bereinigt und Doppel-Fetch `/api/stats` zusammengeführt).
  4. **Handlungsrelevantes vor Historie:** Bibliothekszustand + Speicherstatus stehen **vor** (oder kompakt neben) der historischen Konvertierungsstatistik; Konvertierungsprotokoll/Balkenchart nicht mehr offen über die ganze Seite ausgebreitet.
  5. **Keine Card-in-Card-Suppe & keine hartcodierten `rgba(255,255,255,0.01)`-Inline-Styles:** Saubere CSS-Klassen auf Basis der bestehenden Theme-Variablen über alle 5 Themes.
- **Potenzieller Bloat (kritisch hinterfragen / abgrenzen):**
  - Neue komplexe Backend-Scans beim bloßen Öffnen der Startseite (Startseite darf **niemals** ungefragt einen langsamen NAS-Vollscan oder `rclone about`-Timeout im Request-Pfad auslösen — nur vorhandene schnelle/gecachte Endpunkte nutzen!).
  - Voller Ausbau von `ROADMAP #45` (neue destruktive Lösch-Endpunkte + Onboarding-Umbau) oder `ROADMAP #17` (neuer Backend-Diagnosevertrag) mitten in einer UI-/Hierarchie-Kette — außer ein minimaler Read-Only-Baustein (wie Quarantäne-Größe oder aufklappbare vorhandene `nas_details`) fügt sich nahezu kostenlos ein.

---

## 5. Verbindliche Leitplanken aus `modern-web-guidance` (abgerufene Guides)

Folgende Regeln wurden über `modern-web-guidance` (`content-first-noise-reduction`, `search-hidden-content`, `color`, `card`, `progress`, `responsive-table`, `html`) abgerufen und gelten für Entwurf & Umsetzung:

1. **Sekundäre Inhalte per nativem `<details>`/`<summary>` zurücknehmen (`content-first-noise-reduction`, `html`, `search-hidden-content`):**
   - Selten benötigte Detaildaten (wie die 6-spaltige Konvertierungs-Historientabelle oder das 15-Balken-Chart) in ein geschlossenes `<details>`-Element legen: ohne JS tastatur- und screenreader-zugänglich sowie per Browser-Volltextsuche (*Find in page*) durchsuchbar (Baseline Widely Available seit 2020).
   - **Gotcha:** Niemals interaktive Elemente (`<button>`, `<a>`) in `<summary>` verschachteln; wird `list-style: none` genutzt, muss ein eigener Richtungsindikator (`::before`/`::after`-Chevron) sichtbar bleiben.
2. **Farbe & Kontrast (`color`):**
   - Status niemals **allein** über Farbe ausdrücken (immer mit klarem Text/Icon kombinieren, WCAG 1.4.1) und Gefahrenfarbe nicht für Normalzustände missbrauchen.
   - Mindestkontrast `4.5:1` für normalen Text und `3:1` für große Schrift/UI-Grenzen (WCAG 1.4.3 / 1.4.11) in allen 5 Themes wahren.
   - Falls `color-mix()` für Theme-Tints genutzt wird: `in oklab` verwenden, **niemals `in oklch` beim Mischen mit Neutralfarben** (Chromium-Bug `565837690` erzeugt sonst bei niedriger Chroma einen rötlich-pinken Farbstich).
3. **Flache Card-Struktur & Container Queries (`card`):**
   - Keine überflüssigen `.card > .card`-Wrapper; Regionen als direkte Kinder strukturieren und Layout-Anpassungen bei mehrspaltigen Kacheln über `container-type: inline-size` + `@container` statt fragiler Viewport-Annahmen steuern.
4. **Fortschrittsbalken & Tabellen (`progress`, `responsive-table`, `html`):**
   - Keine Inline-Styles für statisches Design (`colors`, `padding`, `margins`); dynamische Werte wie Balkenbreiten sauber über CSS Custom Properties (`style="--fill-pct: 72%"`) oder natives `<progress>` übergeben.
   - Scrollbare Tabellen-Wrapper erhalten `tabindex="0"`, `role="region"` und `aria-labelledby`, sowie `thead { position: sticky; inset-block-start: 0; }`.

---

## 6. Abhängigkeiten & Lizenzen

- **Neue Bibliotheken / Pakete:** **Keine (`0` neue Abhängigkeiten).** Alle vorgeschlagenen UI-, Layout-, Disclosure-, Balken- und Tabellen-Muster lassen sich vollständig mit nativem HTML5, CSS Custom Properties / Grid / Container Queries und bestehendem Vanilla-JS umsetzen.
- **Bestehende Icons:** Inline-Lucide-SVGs (ISC-Lizenz, bereits im Projekt im Einsatz).
