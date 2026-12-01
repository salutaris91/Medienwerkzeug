# Synthese — Kreativteam-Beratung: Startseite überarbeiten & ent-KI-fizieren (`ROADMAP #101`)

**Session:** `docs/sessions/2026-11-30-startseite-101/`
**Modus:** `beratung`
**Datum:** 2026-11-30
**Konsultierte Rollen:** `produktberater`, `grafiker`, `advocatus`, `scout`
**Rohoutputs:**
- `docs/sessions/2026-11-30-startseite-101/produktberater.md`
- `docs/sessions/2026-11-30-startseite-101/grafiker.md`
- `docs/sessions/2026-11-30-startseite-101/advocatus.md`
- `docs/sessions/2026-11-30-startseite-101/scout.md`

**Grundlage:** Verifiziertes Faktenpaket aus dem Auftrag, `docs/sessions/2026-11-30-startseite-101/marktrecherche.md`, `docs/frontend-trust-redesign-audit.md`, `ROADMAP.md` (#101, #45, #17). Kein `briefing.md`, keine `ALEX_ZUSAMMENFASSUNG.md`, kein `plan-reviewer`, keine Änderungen an Produktiv- oder Testcode.

---

## 1. Kernthesen je Rolle

### [produktberater]

- Die Startseite ist heute nach verfügbaren Daten gebaut, nicht nach Alex' täglichem Arbeitsfluss.
- Die primären Nutzerjobs sind:
  1. **P0:** Inbox-/Projekte verarbeiten.
  2. **P1:** Bibliothekszustand prüfen.
  3. **P2:** Speicher-/Outbox-Situation verstehen.
  4. **P3:** Konvertierungshistorie nur nachrangig einsehen.
- `#card-smart-inbox` ist die unangefochtene Hauptfläche; alle toten oder dekorativen Blöcke müssen weg, verschmolzen oder eingeklappt werden.
- `#card-media-library-stats` und `#card-library-health-state` sollten zu **einem** ehrlichen Bibliotheksblock aus `GET /api/nas/health-status` verschmolzen werden.
- `#dashboard-queue-compact` und `#backup-target-*` gehören entfernt.
- Der doppelte `/api/stats`-Fetch sollte bereinigt werden: `updateHomepageData()` pollt heute `/api/stats`, schreibt aber in tote Alt-Hero-IDs; `loadDashboard()` pollt zusätzlich einmalig.
- Produktpräferenz: **Option A — fokussiertes Ein-Spalten-Cockpit** mit kompakter Status-/Bestandsleiste unter `Deine Projekte` und eingeklappter Historie.
- Empfohlener Etappenschnitt: **2 Etappen**, erst Hygiene/Reparatur, dann Bibliotheks-/Konvertierungsarchitektur.

### [grafiker]

- Die aktuelle Startseite wirkt wie „KI-Landingpage“, weil Card-in-Card, 800px-Hover-Spotlight, Pink-Violett-Hover, tote `–`-Kacheln, großer Donut und dominante Historientabelle zusammenkommen.
- Zielbild ist ein ruhiges Medien-Arbeits-Cockpit:
  - eine dominante Arbeitsfläche,
  - ein Status-Streifen,
  - eine eingeklappte Historie.
- `Deine Projekte` braucht volle Breite, weil links bereits `.master-sidebar` sitzt und lange Dateinamen/Pfade sonst ersticken.
- Der Header muss strukturell repariert werden: fehlendes `<div class="status-indicators">` wiederherstellen; Docker-/Desktop-Status nicht doppelt anzeigen.
- Bibliotheksblock sollte aus `/api/nas/health-status` gespeist werden und Zustände wie `unknown`, `scanning`, `healthy`, `findings`, `stale` ehrlich darstellen.
- Speicheranzeige: 140×140-Donut durch flache Horizontal-Balken/Zeilen ersetzen.
- Konvertierung: Summenzeile sichtbar, Chart und Protokoll in `<details>`.
- Theme-Hygiene: Pink-Violett-Hover, `apple-black` Button-Kontrast, `superfood-light` Header-Kontrast und Inline-`rgba`-Styles sind Teil der Ent-KI-fizierung.
- Designpräferenz: **Option A**, weil risikoarm, responsive einfacher und testvertragsfreundlich.

### [advocatus]

- Die Startseite ist nicht nur optisch, sondern funktional riskant: tote JS-Schreiber, doppelter `/api/stats`-Fetch, unescaped `innerHTML`-Stellen, Docker-/Desktop-Dopplungen und Frontend-Testverträge.
- **Kritischer Blocker / `sicherheits-frage`:** `loadDashboard()` rendert potenziell datenbank-/dateinamensnahe Werte wie `data.nas.error`, `item.codec`, `item.quality`, `error.message` über `innerHTML` ohne Escaping. Das muss vor Umsetzung als Grundsatzentscheidung geklärt werden: flächendeckend `textContent`/DOM-API oder zentrale Escaping-Helfer.
- **Blocker / `design-frage`:** Layout-Option A/B/C, Header-/Docker-Status und Umfang der Löschung toter Blöcke müssen von Alex entschieden werden.
- Testverträge sind harte Grenze: `#view-empty`, `#card-smart-inbox`, `#btn-paths-clean-trigger`, `.workspace-paths-compact`, `.workspace-path-row`, `.workspace-path-label`, `.workspace-path-value`, `.workspace-path-size`, `#inbox-path-display`, `#outbox-path-display`, `#inbox-size-display`, `#outbox-size-display`, `#btn-open-inbox`, `#btn-open-outbox` dürfen nicht still brechen.
- Cache-Busting (`style.css?v=131`, `app.js?v=131`) muss bewusst mit erhöht werden.
- Polling: `/api/stats` nicht alle 6s aus `updateHomepageData()` in tote IDs; flüchtige Status dürfen 6s, Speicher/Statistik/Bibliothek eher initial oder eventbasiert.
- `GET /api/nas/health-status` ist gecacht und darf genutzt werden, aber nicht als neuer 6s-Poll ohne Nutzen.
- Keine langsamen NAS-/rclone-Scans im Seitenaufruf, keine destruktiven Aktionen, keine neuen Backend-Endpunkte ohne Cache.
- Risiko-Einordnung: Option A klein, Option B mittel, Option C groß.

### [scout]

- Mit vorhandenen APIs lassen sich viele kleine, ehrliche Cockpit-Hebel umsetzen, ohne neue Abhängigkeiten:
  - Bibliotheksleiste aus `/api/nas/health-status`.
  - „Zuletzt gescannt“-Zeitstempel.
  - Befund-Ampel.
  - Outbox neutral mit echter Schwellenlogik.
  - Kompakte Speicherzeile statt Donut.
  - „Heute/Woche“-Zusammenfassung statt offenem 15-Balken-Chart.
  - `<details>` für Protokoll/Chart.
  - `tabular-nums` und `prefers-reduced-motion`.
  - Docker-Mount-Hinweis statt doppelte Statusanzeigen.
- Quarantäne-Read-only aus `GET /api/system/trash/stats` wäre ein möglicher Sofort-Hebel, aber nur als dezente Zeile und ohne Aktionen.
- Spätere Ausbaustufen: Bibliotheks-Trend, Speicher-Prognose, Kategorie-Details, „Nächster Schritt“ mit Auto-Aktion.
- Verwerfen: animierte Ringe, farbcodierte Medientyp-Kacheln, Gamification, Heatmap, Parallax.

---

## 2. Vergleich der Architektur-Optionen

### Option A — Fokussiertes Ein-Spalten-Cockpit

**Informationshierarchie:**

1. Header: Logo, Queue, ehrlicher Verbindungsstatus.
2. `Deine Projekte` / `#card-smart-inbox`: volle Breite, Hauptarbeitsfläche.
3. Kompakter Status-Streifen darunter:
   - Bibliothek: Filme/Serien/Episoden, Befunde, letzte Prüfung.
   - Speicher: NAS-Balken/Zeile, Outbox neutral.
   - Import-Quellen/Verbindung, wenn sinnvoll.
4. Konvertierung: Summenzeile sichtbar, Chart/Protokoll in `<details>`.

**Skizze:**

```text
┌─────────────────────────────────────────────┐
│ Header: Logo · Queue · NAS/Import-Status    │
├─────────────────────────────────────────────┤
│ Deine Projekte (P0, volle Breite)           │
│ ├─ Inbox-/Outbox-Pfadzeilen                 │
│ ├─ Filter, Suche, Projektliste              │
│ └─ Aktionen                                 │
├─────────────────────────────────────────────┤
│ Bibliothek: 342 Filme · 28 Serien · 3 Bef. │
│ Speicher:   NAS █████░░ 68% · 3.8 TB frei  │
│ Import:     2 Dateien bereit                │
├─────────────────────────────────────────────┤
│ Konvertierung: 45 GB erspart · 120 Dateien │
│ ▸ Details (Chart + Protokoll in <details>) │
└─────────────────────────────────────────────┘
```

**Vorteile:**
- [produktberater] Klarste Hierarchie und bestes Verhältnis aus Alltagswert und Review-Aufwand.
- [grafiker] Minimale Konflikte mit `.master-sidebar`; `Deine Projekte` behält volle Breite.
- [advocatus] Geringster Regressionsradius; Testverträge bleiben leichter stabil.
- [scout] Erlaubt sofortige Hebel: Bibliotheksleiste, Speicherzeile, `<details>`, Tabular Nums.

**Nachteile:**
- Systemstatus ist nicht permanent seitlich sichtbar.
- Bei sehr langen Projektlisten muss der Status-Streifen trotzdem unterhalb oder kompakt bleiben.
- Weniger „Cockpit-Look“ als Option B.

**Risiken:**
- Lange Dateinamen/Pfade brauchen `min-width: 0`, `text-overflow: ellipsis`, `tabular-nums`.
- Statusleiste darf nicht als neue Mini-Card-Suppe umgesetzt werden.

---

### Option B — Zweispaltiges Desktop-Cockpit

**Informationshierarchie:**

1. Links: `Deine Projekte` als dominante Arbeitsfläche.
2. Rechts: schmale System-/Speicher-/Bibliotheks-/Konvertierungs-Spalte.
3. Historie optional darunter oder in `<details>`.

**Skizze:**

```text
┌──────────────────────────────┬──────────────┐
│ Header: Logo · Queue · Status│              │
├──────────────────────────────┤ Systemspalte │
│ Deine Projekte               │ Bibliothek   │
│ ├─ Pfadzeilen                │ Speicher     │
│ ├─ Filter + Liste            │ Import       │
│ └─ Aktionen                  │ Konvertierung│
├──────────────────────────────┴──────────────┤
│ Konvertierung <details> (optional volle Br.)│
└─────────────────────────────────────────────┘
```

**Vorteile:**
- Systemstatus bleibt auf großen Monitoren sichtbar.
- Ähnelt Sonarr/Radarr: Arbeit links, System rechts.
- Kann auf sehr breiten Viewports ruhig wirken, wenn als Hairline-Zeilen statt Mini-Cards gestaltet.

**Nachteile:**
- [grafiker] `.master-sidebar` + Projektspalte + rechte Rail erzeugen Platzdruck; lange Dateinamen/Pfade ersticken leichter.
- [advocatus] Höherer CSS-/Responsive-/Review-Aufwand; mehr Layout-Thrashing und Breakpoint-Fälle.
- [produktberater] Nicht nötig für den Kernnutzen; späterer Ausbau, nicht erste Kette.

**Risiken:**
- Container Queries oder Media Queries nötig.
- Rechte Spalte darf nicht in „kleine Karten“ zerfallen.
- 5 Themes × mehrere Breakpoints erhöhen Alex' Abnahmelast.

---

### Option C — Radikal entschlackte Arbeits-Startseite

**Informationshierarchie:**

1. Nur `Deine Projekte`.
2. Minimaler Bibliotheks-/Verbindungshinweis, wenn überhaupt.
3. Konvertierungsstatistik, Speicherdetails, Protokoll ziehen nach `Werkzeuge`.

**Skizze:**

```text
┌─────────────────────────────────────────────┐
│ Header: Logo · Queue · Status               │
├─────────────────────────────────────────────┤
│ Deine Projekte (P0, volle Breite)           │
│ ├─ Pfadzeilen                               │
│ ├─ Filter + Projektliste                    │
│ └─ Aktionen                                 │
├─────────────────────────────────────────────┤
│ Bibliothek: 3 Befunde · zuletzt vor 2 h     │
└─────────────────────────────────────────────┘
```

**Vorteile:**
- Maximale Ruhe.
- Entfernt Vanity-Metriken konsequent.
- Geringster visueller Wettbewerb.

**Nachteile:**
- [produktberater] Bibliothekszustand und NAS-Füllstand sind tägliche Fragen; vollständige Auslagerung ist zu radikal.
- [grafiker] Verliert Cockpit-Charakter.
- [advocatus] Größter Regressionsradius, weil viele `#dashboard-*`/`#stats-*`/History-Selektoren, Navigation und Tests betroffen sind.

**Risiken:**
- Navigations-/Verlagerungsentscheidung wird Teil von #101.
- Größerer Diff und mehr still brechende Verträge.
- Späterer Rückbau möglich, wenn Alex doch Startseiten-Status will.

---

## 3. Einigkeit der Rollen

Alle vier Rollen sind sich im Kern einig:

1. **`Deine Projekte` muss dominant bleiben.**
   - `#card-smart-inbox` und bestehende Inbox-/Outbox-Testverträge dürfen nicht kaputtgehen.

2. **Tote Blöcke müssen raus oder neu verdrahtet werden.**
   - `#dashboard-queue-compact`: entfernen.
   - `#backup-target-*`: von Startseite entfernen.
   - `#card-media-library-stats` + `#card-library-health-state`: verschmelzen und an `GET /api/nas/health-status` anbinden.

3. **Der doppelte `/api/stats`-Fetch ist falsch.**
   - `updateHomepageData()` pollt `/api/stats`, schreibt aber in tote Alt-Hero-IDs.
   - `loadDashboard()` nutzt dieselbe API für echte Elemente.
   - Empfehlung: Polling entwirren; Statistik nicht alle 6s blind nachladen.

4. **Fehlalarm-Rot muss weg.**
   - Outbox > 0 ist normal.
   - `metrics_loading` ist ein Ladezustand, keine Warnung.
   - Farbe erst bei echter Schwelle oder echtem Fehler.

5. **Card-Soup und dekorative Effekte sind Teil des Problems.**
   - Inline-`rgba(255,255,255,0.01)` entfernen.
   - 800px-Hover-Spotlight und `translateY(-2px)` auf statischen Großkarten abschalten.
   - Pink-Violett-Hover auf `.btn-primary` entfernen.

6. **Header/Docker muss konsistent werden.**
   - `.status-indicators`-Wrapper reparieren.
   - Docker-/Desktop-Status nicht doppelt oder gar nicht anzeigen.
   - `#hero-nas-badge` und Header-NAS-Status müssen eine klare Zuständigkeitsregel bekommen.

7. **Konvertierungshistorie ist nachrangig.**
   - Summenzeile reicht.
   - Chart und 6-Spalten-Protokoll gehören eingeklappt oder später in `Werkzeuge`.

---

## 4. Explizite Dissens-Dokumentation

### Dissens 1 — Quarantäne-Read-only auf der Startseite

**Positionen:**
- [scout] sieht `GET /api/system/trash/stats` als sofortigen Hebel: eine dezente Zeile „Quarantäne: N Dateien / X GB — Ansehen“ mache die Startseite ehrlicher und nutze eine vorhandene API.
- [produktberater] warnt, dass Quarantäne-Aufräumen/Onboarding zu `ROADMAP #45` gehört und auf der Startseite nur als eigene Karte fehl am Platz ist.
- [advocatus] akzeptiert Read-only grundsätzlich, wenn keine destruktiven Aktionen entstehen und keine unnötigen Polls ausgelöst werden.

**Auflösung in der Synthese:**
- **Standard: nicht in #101 aufnehmen.**
- **Optional nur als winziger Mitnahmeeffekt**, wenn Alex ausdrücklich will:
  - eine einzige read-only Zeile,
  - nur initial laden, nicht im 6s-Poll,
  - verstecken bei `0`,
  - kein Löschen, kein Leeren, keine Onboarding-Aktion.
- Wenn nicht klar entschieden wird, bleibt die Idee in #45.

**Verworfene Alternative:**
- Eigene Quarantäne-Karte auf der Startseite. Begründung: erzeugt neuen Block, konkurriert mit Bibliothek/Speicher und gehört funktional zu #45.

---

### Dissens 2 — `<details>` vs. Button-Pattern für einklappbare Bereiche

**Positionen:**
- [grafiker] und [scout] empfehlen natives `<details>`/`<summary>`, weil barrierefrei, ohne JS und per Browser-Volltextsuche nutzbar.
- [advocatus] warnt, dass `<details>` in Tests/jsdom eingeschränkt sein kann, und schlägt alternativ `<button aria-expanded aria-controls>` vor, wenn Tests den Zustand zuverlässig prüfen müssen.

**Auflösung in der Synthese:**
- **Bevorzugt: natives `<details>`.**
- Pflicht:
  - keine Buttons/Links im `<summary>` verschachteln,
  - Chevron/Pfeil sichtbar lassen,
  - Test nicht auf Klick-Ereignis, sondern auf `open`-Attribut oder `data-state`/`aria-expanded`-Zustand prüfen.
- Falls die Frontend-Testinfrastruktur `<details>` nicht sauber abdecken kann, wird auf Button-Pattern umgeschaltet.

**Verworfene Alternative:**
- Komplett offenes Chart/Protokoll auf der Startseite. Begründung: dominiert die Seite und widerspricht dem Ziel „Handlungsrelevantes vor Historie“.

---

### Dissens 3 — Layout-Option A vs. B vs. C

**Positionen:**
- [produktberater] bevorzugt A, B später, C zu radikal.
- [grafiker] bevorzugt A wegen `.master-sidebar`-Platzkonflikt und Testverträgen.
- [advocatus] bewertet A als risikoärmste Option, C als größten Regressionsradius.
- [scout] bringt divergente Ideen, die in A gut passen, aber B/C nicht erzwingen.

**Auflösung in der Synthese:**
- **Empfehlung als Präferenz: Option A.**
- Aber: Layout ist eine `design-frage` und muss von Alex entschieden werden, bevor Gate-A2 oder Umsetzung startet.

**Verworfene Alternativen:**
- Option B als Standard: verworfen wegen höherem CSS-/Responsive-/Review-Aufwand und Platzdruck für lange Dateinamen.
- Option C als Standard: verworfen, weil tägliche Bibliotheks-/Speicherinformationen nicht vollständig verschwinden sollen und der Test-/Navigationsumbau zu groß wäre.

---

### Dissens 4 — Header-NAS-Status unter Docker

**Positionen:**
- [grafiker] möchte eine klare Zuständigkeit: Header als einzige Verbindungsampel, Hauptbereich für Speicherdetails.
- [scout] möchte Docker-Mount-Hinweis ehrlich und kompakt im Hauptbereich.
- [advocatus] warnt vor zwei Extremen: Header wieder anzeigen + `#hero-nas-badge` behalten = Dopplung; Header verstecken + `#hero-nas-badge` entfernen = keine Anzeige.

**Auflösung in der Synthese:**
- Es braucht eine bewusste Regel:
  1. **Header zeigt Verbindung/Ampel**, wenn der Runtime-Status dort sinnvoll ist.
  2. **Hauptbereich zeigt Detail**, z. B. Pfad, Volume, Belegung.
  3. `#hero-nas-badge` darf nicht dieselbe Ampel doppelt zeigen.
- Welche Variante für Docker最终 gilt, ist eine Alex-Entscheidung.

**Verworfene Alternative:**
- Docker weiterhin Header-NAS komplett verstecken und unten separate NAS-Karte zeigen. Begründung: erzeugt genau die schiefe, unvertraute KI-Optik, die #101 beseitigen will.

---

### Dissens 5 — XSS/`innerHTML` als Blocker vs. Mitnahme im UI-Umbau

**Positionen:**
- [advocatus] stuft unescaped `innerHTML` in `loadDashboard()` als kritische `sicherheits-frage` ein und will die Entscheidung vor Umsetzung klären.
- [produktberater]/[grafiker]/[scout] sehen UI-Bereinigung als Hauptziel, aber nicht primär als Sicherheitsarbeit.

**Auflösung in der Synthese:**
- [advocatus] hat recht: Jede Änderung an `loadDashboard()`/Render-Schicht sollte nicht „nebenbei“ passieren.
- Vor Briefing muss Alex entscheiden:
  - flächendeckend `textContent`/DOM-API,
  - oder zentrale Escaping-Helfer,
  - oder nur neu berührte Stellen mit dokumentierter Restlast.
- Diese Entscheidung ist ein Blocker für die Umsetzung.

**Verworfene Alternative:**
- XSS-Stellen im UI-Umbau still mitnehmen, ohne Grundsatzentscheidung. Begründung: verletzt Scope-Treue und macht Review unklar.

---

## 5. Empfohlener Scope- & Etappenschnitt

### Zwingend in #101

1. **Header-Markup reparieren**
   - Fehlendes `<div class="status-indicators">` wiederherstellen.
   - Queue, NAS-Status, Import-/StreamFab-Status sauber gruppieren.
   - Docker-/Desktop-Anzeige ohne Dopplung regeln.

2. **Theme-/Interaktionshygiene**
   - `.app-header` nicht hart auf dunkles Navy fixieren, wenn Theme hell ist.
   - `.status-badge.neutral` Kontrast in allen Themes prüfen.
   - `apple-black` `.btn-primary` lesbar machen.
   - `.btn-primary:hover` Pink-Violett-KI-Gradient entfernen.
   - 800px-Hover-Spotlight und `translateY(-2px)` auf statischen Großkarten entfernen.
   - `prefers-reduced-motion` respektieren.

3. **Fehlalarme entfernen**
   - Outbox > 0 nicht rot färben.
   - Warnfarbe nur bei echter Schwelle (`threshOutbox`).
   - `metrics_loading` nicht als rotes Warnbanner anzeigen.

4. **Tote Blöcke bereinigen**
   - `#dashboard-queue-compact` entfernen.
   - `#backup-target-*` von Startseite entfernen.
   - Tote `#hero-*`-JS-Schreiber in `updateHomepageData()` bereinigen.
   - Doppelten `/api/stats`-Fetch entwirren.

5. **Bibliotheksblock verschmelzen**
   - `#card-media-library-stats` + `#card-library-health-state` zu einem Block machen.
   - Daten aus `GET /api/nas/health-status`:
     - Filme, Serien, Episoden,
     - Befunde/Status,
     - `ignored_count`,
     - letzte Scan-Zeit.
   - Erststart ehrlich als Einladung, nicht als vier `–`-Kacheln.
   - Kein Scan-Trigger auf der Startseite, außer Alex will das explizit.

6. **Speicher ruhig darstellen**
   - 140×140-Donut entfernen oder durch flache Horizontalzeile ersetzen.
   - NAS-/Volume-Belegung als kompakte Zeile mit Tabular Nums.
   - Outbox/Inbox/Pfade ohne Inline-`rgba`-Subcards.

7. **Konvertierung nachrangig machen**
   - Kurze Summenzeile: ersparte GB, Dateien, Ø Ratio.
   - 15-Balken-Chart und 6-Spalten-Protokoll in `<details>` oder später `Werkzeuge`.
   - Keine große offene Tabelle als Hauptseite.

8. **Testverträge und Cache-Busting**
   - Bestehende Inbox-/Outbox-IDs/Klassen erhalten.
   - Cache-Busting bewusst erhöhen, z. B. `style.css?v=132` / `app.js?v=132`.
   - Frontend-Tests ergänzen um:
     - tote Blöcke nicht mehr im DOM,
     - Outbox neutral unterhalb Schwelle,
     - `metrics_loading` nicht rot,
     - Bibliotheksblock gefüllt aus health-status,
     - Escaping/XSS-Regression.

### Maximal als winziger Mitnahmeeffekt in #101

1. **Quarantäne read-only**
   - Nur eine Zeile, nur initial, versteckt bei 0, keine Aktionen.
   - Standard: eher nicht, damit #45 sauber bleibt.

2. **Docker-Mount-Hinweis**
   - Nur als kurze, ehrliche Zeile, wenn die Daten bereits vorhanden sind.
   - Kein neuer Diagnose-Backendvertrag.

### Strikt außerhalb von #101 → #45

- Neue Lösch-/Aufräum-Endpunkte.
- Bestätigungsdialoge für Inbox-/Outbox-Löschung.
- Quarantäne-Onboarding.
- Interaktive Quarantäne-Verwaltung.
- Sichere Pfadgrenzen für destruktive Aktionen.

### Strikt außerhalb von #101 → #17

- NAS-Diagnose-Checkliste.
- Neuer Backend-Diagnosevertrag mit `nas_enabled`, `nas_root_configured`, `checked_ips`, `reachable_ip`, `runtime_mode`.
- „Jetzt mounten“-Button.
- Detaillierte Netzwerk-/Tailscale-/Port-445-Diagnose.

---

## 6. Etappenschnitt-Empfehlung

### Empfohlen: 2 Etappen nach Alex-Entscheidung

#### Etappe E1 — „Reparieren, entschärfen, XSS/Datenbindung klären“

**Ziel:** Die Startseite wird technisch ehrlich und optisch beruhigt, ohne die neue Informationsarchitektur sofort groß umzubauen.

**Enthält:**
- Header-Markup-Fix.
- Theme-/Hover-Fixes.
- Outbox-Rot-Fix.
- `metrics_loading`-Banner-Fix.
- Tote `#hero-*`-JS-Schreiber entfernen.
- Doppelten `/api/stats`-Fetch bereinigen.
- `#dashboard-queue-compact` und `#backup-target-*` entfernen.
- XSS-/`innerHTML`-Entscheidung umsetzen.
- Testverträge prüfen und Cache-Busting erhöhen.

**Review-Engpass:**
- 5 Themes visuell prüfen.
- Docker vs. Desktop prüfen.
- Frontend-Tests laufen lassen.
- DOM auf tote Selektoren prüfen.

#### Etappe E2 — „Ruhiges Cockpit: Bibliothek, Speicher, Konvertierung“

**Ziel:** Die eigentliche neue Informationshierarchie wird gebaut.

**Enthält:**
- Bibliotheksblock verschmelzen und aus `/api/nas/health-status` befüllen.
- Speicher als kompakte Horizontalzeile/Balken statt Donut.
- Konvertierungssumme sichtbar, Chart/Protokoll in `<details>`.
- `tabular-nums`, Empty-State, Frische-Anzeige.
- Optional: eine read-only Quarantäne-Zeile, nur wenn Alex das will.
- Tests für neuen Bibliotheksblock und `<details>`-Zustände.

**Review-Engpass:**
- Inhaltliche Richtigkeit des Bibliotheksblocks.
- Verhalten bei „noch nie gescannt“, „Scan läuft“, „Befunde vorhanden“.
- Responsive Prüfung bei langen Dateinamen.
- Screenshots je Theme.

### Warum nicht eine Etappe?

- [advocatus] warnt vor still brechenden Testverträgen und XSS/Datenbindungsrisiken.
- [produktberater] warnt vor einem undifferenzierten Review-Berg.
- Ein einziger Lauf mit Hygiene, Sicherheit, Layout, Bibliotheksblock und Konvertierungsumbau wäre für Alex als Reviewer zu groß.

### Warum nicht drei Etappen?

- Header-/Theme-/Outbox-Fixes sind zu klein für einen eigenen Gate-Lauf.
- Bibliotheksblock und Konvertierungshierarchie gehören zusammen, weil beide dieselbe Informationsarchitektur betreffen.

---

## 7. Quellen, Referenzen & Lizenzen

### Genutzte interne Referenzen

- `docs/sessions/2026-11-30-startseite-101/marktrecherche.md`
  - Sonarr/Radarr v4: Trennung von Arbeit und Systemstatus; flache Speicherzeilen; Health-Befunde kompakt.
  - Beszel: ruhige Server-/Storage-Zeilen mit schmalen Balken.
  - Cockpit: Systemfakten in einer Sektion mit Haarlinien statt Card-Soup.
  - Immich: Bestandszahlen als Inline-Stat-Strip statt raumgreifender Karten.
  - Tdarr: Negativreferenz für dominante Transcoding-Charts/Protokolle auf der Hauptseite.
  - Linear/Apple System Settings: eine dominante Arbeitsfläche, ein Primär-CTA, tabulare Zahlen, ruhige Sekundärflächen.
  - `modern-web-guidance`: natives `<details>`, Farb-/Kontrastregeln, flache Card-Struktur, keine Inline-Styles für statisches Design, scrollbare Tabellen mit ARIA.

- `docs/frontend-trust-redesign-audit.md`
  - „Boring trust vor wow UI“.
  - „Farbe ist Status, nicht Dekoration“.
  - matte/ruhige Flächen, 1px-Linien statt Card-Soup.

- `ROADMAP.md`
  - #101: Startseite überarbeiten & ent-KI-fizieren.
  - #45: Inbox/Outbox aufräumen, Speicherbelegung & Quarantäne-Onboarding.
  - #17: NAS-Diagnose-Checkliste auf der Startseite.

### Drittanbieter-Code, Assets, Bibliotheken

- **Neue Drittanbieter-Abhängigkeiten:** keine.
- **Neue Frameworks/Pakete:** keine.
- **Neue Icons/Fonts/Screenshots:** keine.
- **Mobbin:** nicht nutzbar (laut `marktrecherche.md` bezahlter Plan erforderlich); null Mobbin-Screens verwendet.
- **Bestehende Icons:** Inline-Lucide-SVGs im Projekt (ISC-Lizenz) bleiben unberührt.
- **Referenz-Apps:** dienen nur als Muster/Inspiration, nicht als Kopiervorlage.

### Lizenz-/Compliance-Bewertung

- Die vorgeschlagenen Muster sind nativ HTML/CSS/JS und erfordern keine neuen Lizenzentscheidungen.
- Keine unklaren Lizenzen im Scope von #101.
- Keine neuen Secrets, Auth, Krypto, Berechtigungen, Netzwerk- oder Deserialisierungsrisiken durch Bibliotheken.
- Bestehende XSS-/DOM-Risiken sind jedoch ein Sicherheitsblocker und müssen vor Umsetzung geklärt werden.

---

## 8. Executive Recommendation

**Empfehlung: Blocker zuerst mit Alex klären.**
[advocatus] hat zwei Freigabe-/Eskalationspunkte eindeutig identifiziert:

1. **`sicherheits-frage`:** Unescaped `innerHTML` in `loadDashboard()` (`data.nas.error`, `item.codec`, `item.quality`, `error.message`).
   Es muss vor Umsetzung entschieden werden, ob die Render-Schicht flächendeckend auf `textContent`/DOM-API umgestellt wird oder eine zentrale Escaping-Helferfunktion eingeführt wird.

2. **`design-frage`:** Ziel-Layout und Header-/Docker-Status.
   Die Rollen präferieren Option A, aber die Entscheidung liegt bei Alex, weil sie Informationshierarchie, Platz für lange Dateinamen, Testverträge und Review-Aufwand beeinflusst.

**Wenn Alex diese Blocker klärt, ist die empfohlene Richtung:**
- **Option A — fokussiertes Ein-Spalten-Cockpit**,
- in **zwei Etappen**:
  1. E1: Header-/Theme-/Polling-/XSS-/Fehlalarm-Hygiene,
  2. E2: Bibliotheksblock, Speicherzeile, Konvertierung in `<details>`.

**Kurzbegründung:**
Option A erhält `Deine Projekte` als dominante Arbeitsfläche, entfernt tote KI-Mockups und Fehlalarme, macht Bibliotheks-/Speicherstatus ehrlich und hält den CSS-/Test-Umbau klein. Option B ist attraktiver, aber riskanter; Option C ist zu radikal, weil tägliche Bibliotheks-/Speicherinformationen nicht vollständig verschwinden sollen.

**Wichtigster Trade-off / Risiko:**
Option A verzichtet auf eine permanent sichtbare Systemspalte. Wenn Alex im Alltag häufiger NAS-/Bibliothekszustand auf einen Blick sehen will, kann Option B später sinnvoll sein. Das größte unmittelbare Risiko sind still brechende Frontend-Testverträge und die ungeklärte XSS-/`innerHTML`-Strategie.

**Kein `informationsbedarf.md` nötig:**
Die vorliegenden Grundlagen reichen für diese Beratung. Offene Punkte sind keine blinden Informationslücken, sondern echte Alex-Entscheidungen.

---

## 9. Konkrete Entscheidungsfragen an Alex für den Übergang ins Briefing

1. **Layout-Blocker:** Soll #101 als Option A (Ein-Spalten-Cockpit), Option B (Zweispalten) oder Option C (radikal nur Projekte, Statistik nach `Werkzeuge`) geplant werden?
   *Empfehlung nach Rollen: A, aber Entscheidung liegt bei Alex.*

2. **XSS-/Render-Blocker:** Sollen `innerHTML`-Stellen in `loadDashboard()` flächendeckend auf `textContent`/DOM-API umgestellt werden, oder willst du eine zentrale Escaping-Helferfunktion?
   *Empfehlung nach [advocatus]: flächendeckend `textContent`/DOM-API, weil Review-ärmer und sicherer.*

3. **Header-/Docker-Regel:** Soll im Docker-Betrieb der NAS-/Volume-Status im Header sichtbar bleiben, oder soll der Header schlank bleiben und die Startseite den Status im Hauptbereich zeigen?
   *Empfehlung: Header zeigt Ampel, Hauptbereich zeigt Detail; keine Dopplung mit `#hero-nas-badge`.*

4. **Bibliotheksblock:** Sollen Filme/Serien/Episoden und Bibliotheksbefunde zu einem Block aus `GET /api/nas/health-status` verschmolzen werden?
   *Empfehlung: ja.*

5. **Bibliotheks-Trigger:** Darf die Startseite einen „Jetzt prüfen“-Button haben, oder nur auf `Bibliothek pflegen` verweisen?
   *Empfehlung: nur Verweis in #101, kein Scan-Trigger.*

6. **Konvertierung:** Soll die Konvertierungssumme sichtbar bleiben und Chart/Protokoll in `<details>` wandern, oder soll die gesamte Konvertierungsstatistik nach `Werkzeuge` verschoben werden?
   *Empfehlung: Summe sichtbar, Details in `<details>`.*

7. **Quarantäne:** Soll `GET /api/system/trash/stats` in #101 als eine read-only Zeile mitgenommen werden, oder bleibt Quarantäne strikt bei #45?
   *Empfehlung: strikt bei #45, außer du möchtest explizit die kleine read-only Zeile.*

8. **Etappenschnitt:** Willst du zwei Gate-A2-Etappen (E1 Hygiene/XSS/Header, E2 Bibliothek/Speicher/Konvertierung) oder einen einzigen Lauf riskieren?
   *Empfehlung: zwei Etappen wegen Review-Engpass.*
