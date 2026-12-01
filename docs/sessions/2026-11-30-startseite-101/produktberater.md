# Rohoutput produktberater — Startseite #101

> **Rolle:** produktberater · **Modus:** beratung · **Session:** 2026-11-30-startseite-101
> **Grundlage:** Faktenpaket (verifizierter Ist-Stand A–E), Marktdossier (`docs/sessions/2026-11-30-startseite-101/marktrecherche.md`), ROADMAP #101/#45/#17, `gui/static/index.html` Z. 280–666. Keine eigene Web-Recherche, kein Repo-Crawling über das Faktenpaket hinaus.

---

## 1. Alltagsfluss & Nutzerjobs

**Primäre Nutzerjobs in der Reihenfolge, wie Alex die App tatsächlich öffnet:**

| Priorität | Nutzerjob | Heutige Abdeckung | Kommentar |
|-----------|-----------|-------------------|-----------|
| **P0** | Inbox-Projekte verarbeiten (Film/Serie erkennen, importieren) | ✅ `#card-smart-inbox` mit Filter, Suche, Bulk, Skeleton — funktioniert, Testverträge intakt | Kernarbeitsfläche, darf nicht angerührt werden |
| **P1** | Bibliothekszustand prüfen („Habe ich Lücken/Falschzuordnungen?") | ⚠️ `#card-library-health-state` existiert, zeigt aber dauerhaft „Noch kein Zustand erfasst" — `GET /api/nas/health-status` wird nie aufgerufen | Handlungserfordernde Information ist da, wird aber nicht angezeigt |
| **P2** | Speicher verstehen („Wie voll ist Inbox/Outbox/NAS? Muss ich aufräumen?") | ⚠️ Outbox-Größe wird rot gefärbt (Fehlalarm); NAS-Donut frisst 140×140 px für eine Zahl, die als Zeile reicht; `metrics_loading` triggert falsches Warnbanner | Information vorhanden, Präsentation verwirrt |
| **P3** | Konvertierungshistorie nachschlagen | ✅ `#card-conversion-stats` mit 2em-Zahlen, 15-Balken-Chart, 6-Spalten-Tabelle — voll ausgebaut | Aber: nachrangig. Alex öffnet die App nicht primär, um alte Transcodes anzuschauen |

**Schlussfolgerung:** Die Startseite ist heute nach *verfügbaren Daten* gebaut (alles zeigen, was ein Endpoint hergibt), nicht nach *Nutzerjobs*. Das erzeugt die „KI-SaaS-Landingpage"-Anmutung aus dem Marktdossier §2.

---

## 2. Ballast-/Bestandsanalyse

### Was bleibt (Table Stakes)

| Element | Begründung |
|---------|-----------|
| `#card-smart-inbox` („Deine Projekte") inkl. Filter, Suche, Sort, Bulk, Skeleton, Pfadzeilen | Kernarbeitsfläche, 94 Testverträge, #99-Funktionalität |
| `#header-queue-btn` + Badge | Live-Queue-Status, bereits in Projektzeilen integriert |
| NAS-Verbindungsstatus (ehrlich, auch unter Docker) | Table Stake laut Marktdossier §4 |
| Inbox/Outbox-Pfad + Größe (neutral, nicht rot) | Bereits in Pfadzeilen vorhanden, nur Farbfix nötig |

### Was verschmolzen/umgebaut wird

| Element | Empfehlung | Begründung |
|---------|-----------|-----------|
| `#card-media-library-stats` (4 × „–"-Kacheln) | **Verschmelzen** mit `#card-library-health-state` zu einem Block aus `/api/nas/health-status` | Liefert `media_structure.movies/series` + `status` + `issues` + `summary` + Scan-Zeit — also *alle* Daten, die beide Karten einzeln nicht haben. Zwei Karten für denselben Themenbereich sind eine zu viel. |
| `#card-library-health-state` (alleiniger „Noch kein Zustand erfasst"-Block) | **Verschmelzen** mit Medienbibliothek (siehe oben) | Button „Bibliothek pflegen öffnen" bleibt als Sekundäraktion erhalten |
| NAS-Donut (`#nas-usage-circle`, 140×140 px SVG) | **Ersetzen** durch kompakten horizontalen Balken + Zeile `„X GB von Y GB belegt (Z%)"` | Sonarr/Radarr, Beszel, Cockpit machen das alle als flache Zeile. Der Donut ist das Paradebeispiel für „dekorative SaaS-Effekte" (Marktdossier §2.4). |
| `#card-conversion-stats` (Ersparnis + Ratio + Chart + Tabelle) | **Aufteilen:** 1-Zeilen-Zusammenfassung („X GB erspart bei N Dateien, Ø Ratio R") bleibt sichtbar; Balken-Chart + 6-Spalten-Tabelle in `<details>` eingeklappt | Tdarr-Abgrenzung (Marktdossier §3.D): Transkodierung ist Mittel zum Zweck, kein Hauptzweck |

### Was entfernt/verschoben wird

| Element | Empfehlung | Begründung |
|---------|-----------|-----------|
| `#dashboard-queue-compact` (display:none) | **Entfernen** | Seit #99 ist Queue-Status in Projektzeilen + `#header-queue-btn` live verdrahtet. Tote IDs, kein JS-Referenz |
| `#backup-target-*` (Cloud-Backup-Kachel) | **Entfernen** von der Startseite | `/api/stats` liefert nur primäres NAS-Ziel; die Kachel zeigt dauerhaft „Keine Belegungsdaten erfasst / Backup-Sync inaktiv" — das ist eine nie aktivierte Platzhalter-Kachel (Marktdossier §2.3). Cloud-Backup-Status gehört in `Werkzeuge` → Sync-Modal |
| `#hero-nas-badge` (doppelte NAS-Anzeige unten) | **Prüfen:** entweder oben im Header ehrlich zeigen (auch Docker) oder unten lassen — aber nicht beide | Docker-Modus versteckt `#nas-status-container` per CSS, zeigt aber unten denselben Status. Eine ehrliche Stelle reicht |
| Card-in-Card `rgba(255,255,255,0.01)`-Wrapper in Bereich 3 + 4 | **Entfernen**, durch klare CSS-Klassen mit `border-top`/`border-bottom` ersetzen | 5 Verschachtelungsebenen in Bereich 4 (card > card > card) — Marktdossier §2.1 |

### Kritische Frage an Alex

> Die `#card-conversion-stats`-Ersparniszahl (`#stats-saved-space`) wird aktuell in `loadDashboard()` einmalig befüllt, aber im 6s-Poll von `updateHomepageData()` nicht aktualisiert. Soll die Zusammenfassung **live** pollen (ein zusätzlicher API-Call) oder reicht der einmalige Wert beim Seitenladen? Empfehlung: einmalig beim Laden + „Zuletzt berechnet: vor X Minuten" — spart den Poll-Call und ist ehrlicher.

---

## 3. Architektur-Optionen

### Option A — Fokussiertes Ein-Spalten-Cockpit

```
┌─────────────────────────────────────────────┐
│ Header (Logo + Queue + Status)              │
├─────────────────────────────────────────────┤
│ Deine Projekte (P0, volle Breite)           │
│ ├─ Pfadzeilen (Inbox/Outbox)               │
│ ├─ Filter + Suche + Projektliste            │
│ └─ Kompakte Statusleiste:                   │
│    NAS: ████░░ 62% | Bib: 342 Filme,       │
│    28 Serien | Zustand: 3 Befunde           │
├─────────────────────────────────────────────┤
│ Konvertierung (eingeklappt)                 │
│ └─ <details> „X GB erspart …" ▸            │
│    (Chart + Tabelle darin)                  │
└─────────────────────────────────────────────┘
```

**Vorteile:**
- Klarste Hierarchie: Arbeit oben, alles andere nachrangig
- Kein Layout-Umbau für `.master-sidebar`-Konflikt (volle Breite bleibt)
- Minimaler CSS-Change, maximale Ruhe
- Mobile-freundlich (kein 2-Spalten-Layout, das auf <768px kollabiert)

**Nachteile:**
- Bibliotheks-/Speicherstatus ist „unter dem Fold" — man muss scrollen, um ihn zu sehen
- Die kompakte Statusleiste unter „Deine Projekte" kann bei langen Dateinamen (die bereits in `.master-sidebar` vorkommen) mit der Projektliste konkurrieren

**Risiken:**
- Lange Projektnamen in der Inbox (z. B. `The.Lord.of.the.Rings.The.Return.of.the.King.2003.Extended.Edition.1080p.BluRay.x265-RARBG`) könnten die Statusleiste quetschen → `text-overflow: ellipsis` + `min-width` auf der Statusleiste Pflicht

---

### Option B — Zweispaltiges Desktop-Cockpit

```
┌──────────────────────────────┬──────────────┐
│ Header (Logo + Queue + Stat.)│              │
├──────────────────────────────┤  System-     │
│ Deine Projekte (65–70%)      │  spalte      │
│ ├─ Pfadzeilen                │  (30–35%)    │
│ ├─ Filter + Projektliste     │              │
│ └─ (volle Höhe)              │ ├ NAS: ███░░ │
│                              │ ├ Bib: 342F  │
│                              │ ├ Zustand: 3 │
│                              │ ├ Outbox: 12G│
│                              │ └ Konv: 45GB │
│                              │   erspart    │
├──────────────────────────────┴──────────────┤
│ Konvertierung <details> (volle Breite)      │
└─────────────────────────────────────────────┘
```

**Vorteile:**
- Systemstatus immer sichtbar, ohne zu scrollen (Sonarr/Radarr-Pattern: Arbeitsliste links, System rechts)
- Bibliothekszustand + Speicher + Konvertierungszusammenfassung in einer ruhigen Spalte gebündelt
- `.master-sidebar`-Konflikt entschärft: die rechte Systemspalte ist *innerhalb* von `.detail-content`, nicht links neben der Sidebar

**Nachteile:**
- Deutlich mehr CSS-Arbeit (Grid/Flex-Layout, Container Queries für <1024px Collapse zu Einspalte)
- Auf schmaleren Viewports (<1024px) muss die rechte Spalte unter die Projekte rutschen → zusätzliche Breakpoint-Logik
- Gefahr: Die Systemspalte wird zum „Klein-Karten-Friedhof", wenn man nicht diszipliniert hairline-separierte Zeilen statt Mini-Cards nutzt (Cockpit/Beszel-Pattern zwingend einhalten)

**Risiken:**
- Review-Aufwand höher: 5 Themes × 2 Breakpoints × Card-Hygiene = signifikanter manueller Abnahmelauf
- `.master-sidebar` ist bereits 280px breit; bei 1280px Viewport bleiben für die Projektspalte nur ~620px → lange Dateinamen brauchen `overflow: hidden; text-overflow: ellipsis` zwingend

---

### Option C — Radikal entschlackte Arbeits-Startseite

```
┌─────────────────────────────────────────────┐
│ Header (Logo + Queue + Status)              │
├─────────────────────────────────────────────┤
│ Deine Projekte (P0, volle Breite)           │
│ ├─ Pfadzeilen (Inbox/Outbox)               │
│ ├─ Filter + Suche + Projektliste            │
│ └─ (endet hier, keine Statusleiste)         │
└─────────────────────────────────────────────┘
```

*Alles andere* (NAS-Status, Bibliothek, Konvertierung, Speicher) zieht komplett in den Bereich `Werkzeuge`:
- NAS/Speicher → `Werkzeuge` → „Speicherziel-Syncing"-Modal (existiert bereits)
- Bibliothekszustand → `Werkzeuge` → „Bibliothek pflegen" (Navigationseintrag existiert)
- Konvertierungsstatistik → `Werkzeuge` → „Konvertierungsprotokoll" (eigener Button/Tab)

**Vorteile:**
- Radikal fokussiert: Startseite = ausschließlich Arbeit
- Kein einziger toter Block mehr, kein einziger Fehlalarm
- Minimaler Frontend-Code, maximale Wartbarkeit

**Nachteile:**
- Alex muss für „Wie voll ist das NAS?" und „Habe ich Bibliotheks-Befunde?" immer in die Werkzeuge navigieren — das sind aber *tägliche* Fragen, keine „einmal pro Woche"-Fragen
- Bibliothekszustand als handlungsrelevante Information (P1) auf der Startseite zu entfernen, widerspricht dem Nutzerjob-Primat
- Fühlt sich nach „Kapitel 1: Aufräumen" an, nicht nach einem Cockpit

---

### Empfehlung

**Option A** mit einer Modifikation: Die kompakte Status-/Bestandsleiste direkt unter der Projektliste (NAS-Balken + Bibliothekszahl + Zustand-Ampel in *einer* Zeile mit Hairline-Separator). Das ist der Sweet Spot zwischen „nur Arbeit" und „alles auf einen Blick", ohne die Komplexität von Option B.

Option B ist das *langfristige* Ziel, wenn die App mal auf größeren Monitoren (>1440px) ein echtes Dashboard-Recht braucht — aber nicht in dieser Kette.

Option C geht zu weit: Bibliothekszustand und NAS-Füllstand sind *tägliche* Fragen, die man nicht hinter drei Klicks verstecken sollte.

---

## 4. Umgang mit unverdrahteten Blöcken & Datenflüssen

### Die 4 unverdrahteten Blöcke

| Block | Entscheidung | Umsetzung |
|-------|-------------|-----------|
| `#dashboard-queue-compact` (display:none) | **Entfernen** (HTML + CSS + JS-Referenzen) | Seit #99 redundant; IDs `queue-compact-spinner`, `queue-compact-status-text`, `btn-queue-compact-open` ungenutzt |
| `#card-media-library-stats` (4 × „–") | **Verschmelzen** mit `#card-library-health-state` | `/api/nas/health-status` liefert `media_structure.movies`, `media_structure.series`, `status`, `issues`, `ignored_count`, `summary`, `scan_time` — also alle Daten für *beide* Karten. Ein Block statt zwei. |
| `#backup-target-*` (Cloud-Backup) | **Entfernen** von der Startseite | Kein Backend-Endpoint, kein JS-Update, dauerhaft „inaktiv". Gehört als Infozeile ins Sync-Modal unter `Werkzeuge` |
| `#home-library-health-container` | **Neu verdrahten** als Teil des verschmolzenen Bibliotheksblocks | `GET /api/nas/health-status` aufrufen, `status` als Ampel, `issues.length` als „N Befunde" oder „Alles in Ordnung", `media_structure` für Filme/Serien-Zahlen, `scan_time` für „Letzte Prüfung: vor X Minuten" |

### Doppel-Fetch `/api/stats`

**Ist-Zustand:** `updateHomepageData()` (alle 6s) ruft `fetchStats()` → `/api/stats` auf, schreibt aber in tote `#hero-*`-IDs. `loadDashboard()` ruft *zusätzlich* `/api/stats` auf und schreibt in die echten IDs (`#nas-usage-circle`, `#stats-saved-space`, `#dashboard-bar-chart`, `#dashboard-history-tbody`).

**Empfehlung:**
1. `updateHomepageData()` → `/api/stats`-Aufruf **entfernen** (schreibt nur in tote IDs). Die 6s-Pollung soll nur noch: Queue-Status, Projekt-Refresh, Frische-Anzeige.
2. `loadDashboard()` → `/api/stats`-Aufruf **beibehalten**, aber:
   - NAS-Donut durch Kompaktzeile ersetzen (weniger DOM, weniger SVG)
   - Outbox-Größe: Rot-Färbung entfernen, erst ab `threshOutbox` (Default 50 GB) Warnfarbe
   - `metrics_loading`: Warnbanner `#folder-size-warning` **nicht** während des Ladezustands einblenden — nur bei *echter* Schwellenüberschreitung nach erfolgreichem Load
3. `GET /api/system/trash/stats` — existiert, wird nicht genutzt. **Nicht** auf die Startseite holen (gehört in `Werkzeuge` → Quarantäne-Verwaltung, also #45).

### Bibliotheks-Block neu (Verschmelzung)

```
┌─────────────────────────────────────────────┐
│ 📋 Deine Medienbibliothek                    │
│                                              │
│ 342 Filme · 28 Serien · 4.210 Episoden      │
│ Gesamt: 1,8 TB                               │
│                                              │
│ Zustand: ● 3 Befunde  ·  12 ignoriert       │
│ Letzte Prüfung: vor 2 Stunden               │
│                                              │
│ [Bibliothek pflegen öffnen →]               │
└─────────────────────────────────────────────┘
```

- **Eine** API-Quelle: `/api/nas/health-status` (gecacht, kein Vollscan)
- Wenn noch nie gescannt: „Noch keine Prüfung durchgeführt. [Jetzt prüfen]" statt vier „–"-Kacheln
- `tabular-nums` für alle Zahlen (kein Springen beim Poll)

---

## 5. Scope-Abgrenzung #101 vs. #45/#17

### Zwingend in #101 (Muss)

| Thema | Umfang | Begründung |
|-------|--------|-----------|
| Header-Struktur reparieren (`<div class="status-indicators">` öffnen) | 1 Zeile HTML | Strukturfehler, 4 Kinder statt 2 |
| Theme-Fixes: `.app-header` dark Navy in `superfood-light`, `.status-badge.neutral` Kontrast, `apple-black` `.btn-primary` weißer Gradient, `.btn-primary:hover` Pink-Violett-Gradient entfernen | CSS | #99-Offen, blockiert alle Themes |
| Outbox-Größe: Rot-Färbung entfernen, erst ab `threshOutbox` Warnfarbe | ~5 Zeilen JS | Fehlalarm, Marktdossier §2.5 |
| `metrics_loading`: Warnbanner nicht bei Ladezustand einblenden | ~3 Zeilen JS | Falscher Alarm |
| Tote Blöcke entfernen (`#dashboard-queue-compact`, `#backup-target-*`) | HTML/CSS/JS-Cleanup | Reduziert Komplexität |
| Bibliotheks-Block verschmelzen + `/api/nas/health-status` anbinden | Neu-HTML + JS-Fetch | Ehrliche Daten statt „–" |
| NAS-Donut → Kompaktzeile | HTML/CSS/JS | Hauptursache für „SaaS-Landingpage"-Look |
| Konvertierung: Zusammenfassung + `<details>` für Chart/Tabelle | HTML-Refactor | Marktdossier §3.D, modern-web-guidance |
| Card-in-Card `rgba()`-Inline-Styles entfernen | CSS | Marktdossier §2.1, modern-web-guidance |
| Doppel-`/api/stats`-Fetch bereinigen | JS | Performance + Code-Hygiene |

### Maximal als Mitnahmeeffekt in #101 (Kann, wenn nahezu kostenlos)

| Thema | Bedingung |
|-------|-----------|
| Quarantäne-Größe read-only anzeigen | Nur wenn `/api/system/trash/stats` bereits im Poll-Pfad liegt und eine Zeile in der Pfadzeilen-Sektion reicht — **nicht** als eigene Karte |
| NAS-Diagnose-Info-Symbol (#17 light) | Nur wenn der bestehende `#hero-nas-connection-info`-Block (der schon in `index.html` liegt, Z. 531–537) aktiviert wird — **kein** neuer Backend-Vertrag |

### Bleibt in #45 (ausdrücklich nicht in #101)

- Lösch-Endpunkte für Inbox/Outbox
- Bestätigungsdialoge für Aufräumaktionen
- Quarantäne-Onboarding-Einstellung
- Pfadgrenzen-Sicherheit (Symlinks, Docker-Mounts)
- `GET /api/system/trash/stats` als interaktive Quarantäne-Verwaltung

### Bleibt in #17 (ausdrücklich nicht in #101)

- Neuer Backend-Diagnosevertrag (`nas_enabled`, `nas_root_configured`, `checked_ips`, `reachable_ip`, `runtime_mode`)
- Aufklappbare Diagnose-Checkliste
- „Jetzt mounten"-Button im Desktop-Modus

---

## 6. Etappenvorschlag

### Empfehlung: 2 Etappen

**Begründung:** Die Kette hat zwei klar trennbare Naturarten — (1) Hygiene/Fixes/Entschlackung und (2) Neuaufbau der Informationsarchitektur. Beides in einem Gate-A2-Lauf zu mischen, erzeugt einen undifferenzierten Review-Berg, bei dem Alex am Ende nicht mehr einzelne Entscheidungen abnicken kann, sondern das Gesamtergebnis als „passt schon oder passt nicht" bewerten muss. Das ist schlecht für den Engpass (Alex-Review, UI-Abnahme über 5 Themes).

#### Etappe E1 — „Entschlacken & Reparieren" (Gate-A2, `standard`)

**Scope:**
- Header-Struktur reparieren (öffnendes `<div class="status-indicators">`)
- Theme-Fixes (#99-Offene: `superfood-light` Header, `.status-badge.neutral`, `apple-black` `.btn-primary`, `.btn-primary:hover` Gradient)
- Outbox-Rot-Fix, `metrics_loading`-Fix
- Tote Blöcke entfernen (`#dashboard-queue-compact`, `#backup-target-*`)
- Doppel-`/api/stats`-Fetch bereinigen
- Card-in-Card `rgba()`-Inline-Styles in Bereich 3 + 4 durch CSS-Klassen ersetzen
- NAS-Donut → Kompaktzeile

**Review-Kriterien:** 5 Themes visuell abgenommen, keine toten IDs mehr im DOM, `fetchStats()` wird nur noch einmal pro Seitenload aufgerufen, Outbox < Schwelle = neutral.

**Alex-Review-Aufwand:** Mittel (hauptsächlich Theme-Durchklick + DOM-Inspektion auf tote IDs).

#### Etappe E2 — „Bibliotheksblock verschmelzen & Konvertierung einklappen" (Gate-A2, `standard`)

**Scope:**
- `#card-media-library-stats` + `#card-library-health-state` → ein verschmolzener Block aus `/api/nas/health-status`
- Konvertierung: 1-Zeilen-Zusammenfassung + `<details>` für Chart + Tabelle
- Layout-Entscheidung (Option A mit Statusleiste) umsetzen
- `tabular-nums` für alle Zahlen
- Cache-Busting `app.js?v=132` / `style.css?v=132`
- Frontend-Tests anpassen (IDs, die wegfallen; neue Bibliotheksblock-IDs)

**Review-Kriterien:** `/api/nas/health-status` wird aufgerufen und befüllt den Block; bei „noch nie gescannt" ehrliche Einladung statt „–"; `<details>` standardmäßig geschlossen; Browser-Proben alle 5 Themes.

**Alex-Review-Aufwand:** Mittel-hoch (neuer Block muss inhaltlich stimmen, Layout-Option A muss auf verschiedenen Viewport-Breiten passen).

### Warum nicht 1 Etappe?

- E1 allein liefert schon sichtbaren Wert (weniger Rauschen, keine Fehlalarme) — Alex kann nach E1 entscheiden, ob E2 noch in dieser Kette kommt oder erst nach einer Woche Alltagserfahrung
- E2 ohne E1 wäre riskant: Man baut neue Architektur auf einem kaputten Fundament (tote IDs, doppelte Fetches, Theme-Bugs)
- Review-Engpass: 5 Themes × (Hygiene + Neuaufbau) in einem Diff = ~800 Zeilen Änderung. Das ist ein Abend Review, nicht ein kurzer Check

### Warum nicht 3 Etappen?

- Theme-Fixes und Header-Reparatur sind zu klein für einen eigenen Gate-A2-Lauf (Review-Overhead > Arbeitsaufwand)
- Die Bibliotheks-Verschmelzung und Konvertierungs-Einklappung gehören zusammen — beide sind „Informationshierarchie neu ordnen"

---

## 7. Empfehlung & Entscheidungsfragen

### Produkt-Empfehlung

**Option A (Ein-Spalten-Cockpit mit kompakter Statusleiste)** in **2 Etappen** (E1 Entschlacken, E2 Neuaufbau Bibliothek/Konvertierung).

**Kurzbegründung:** Die Startseite hat heute fünf gleichberechtigte Kartenblöcke für drei Nutzerjobs. Das Marktdossier und die UX-Diagnose zeigen einstimmig: Ruhe entsteht durch Hierarchie, nicht durch Symmetrie. Option A gibt `Deine Projekte` die unangefochtene Hauptfläche, bettet NAS/Bibliothek/Zustand als *eine* kompakte Leiste darunter ein, und schiebt Konvertierungshistorie in ein natives `<details>`. Das ist mit nativem HTML/CSS/JS umsetzbar (0 neue Abhängigkeiten), respektiert alle 5 Themes, und lässt sich in zwei klar reviewbaren Etappen liefern.

**Trade-off/Risiko:** Option A verzichtet auf die „immer sichtbare" Systemspalte (Option B). Wenn Alex nach E1+E2 im Alltag merkt, dass er NAS-Füllstand und Bibliothekszustand häufiger sehen will als gedacht, ist der Umbau zu Option B ein späteres Projekt — aber kein Rewrite, sondern ein Layout-Refactor der in E2 geschaffenen Kompaktleiste.

### Offener Informationsbedarf

1. **`/api/nas/health-status` Response-Zeit im gecachten Zustand:** Wenn der Cache kalt ist (erster Aufruf nach Start), wie lange dauert die Antwort? Falls >2s, muss die Startseite einen Skeleton zeigen statt zu blocken. → *Kurzer Test mit `time curl` gegen den laufenden Container reicht.*

2. **Längster realistischer Projektname in der Inbox:** Für die `text-overflow`-Entscheidung in der Statusleiste (Option A) brauche ich ein Gefühl für die maximale Zeilenbreite. → *Alex: Typischer längster Ordnername in deiner Inbox?*

3. **`updateHomepageData()`-Poll: Was soll nach der Bereinigung noch alle 6s gepollt werden?** Heute: `fetchStats()` + `fetchSmartInboxData()` + Queue-Status. Nach E1 fällt `fetchStats()` weg. Bleibt: Inbox-Refresh + Queue. Reicht das, oder soll auch der Bibliotheksblock gepollt werden (dann bräuchte man einen separaten, langsameren Intervall für `/api/nas/health-status`, z. B. alle 60s)? → *Empfehlung: Bibliothekszustand nicht pollen, nur beim Seitenladen + manuellem „Neu scannen" in Bibliothek pflegen.*

4. **Testvertrag-Anpassung:** Die 94 Frontend-Tests prüfen spezifische IDs (`#inbox-path-display`, `#outbox-path-display`, etc.). Welche IDs fallen in E1/E2 weg, und welche Tests müssen angepasst werden? → *Klärt sich im Gate-A2-Briefing durch `rg` über die Testdateien.*

### Entscheidungsfragen an Alex

**E1 (Entschlacken):**
1. **Header-Struktur:** Das öffnende `<div class="status-indicators">` fehlt vor Z. 291, das schließende `</div>` steht in Z. 308. Soll der Wrapper um die drei Status-Elemente (Queue-Button, NAS-Container, Streamfab-Container) gezogen werden — oder sollen Queue-Button und Status-Elemente in *separate* Wrapper? → *Empfehlung: Ein Wrapper `status-indicators` um alle drei, damit `flex/space-between` wieder zwei Kinder (Logo + Indicators) hat.*

2. **Backup-Kachel:** Komplett entfernen, oder als dezente Textzeile „Cloud-Backup: nicht konfiguriert" im NAS-Kompaktbereich belassen? → *Empfehlung: Entfernen. Wer Cloud-Backup nutzt, sieht den Status im Sync-Modal.*

**E2 (Neuaufbau):**
3. **Layout-Option:** A (ein Spalte + Statusleiste), B (zwei Spalten), oder C (radikal nur Projekte)? → *Empfehlung: A.*

4. **Konvertierungs-`<details>`:** Standardmäßig geschlossen, oder offen wenn `stats-total-files > 0`? → *Empfehlung: Immer geschlossen. Wer die Historie will, klickt bewusst auf. Die Zusammenfassungszeile oben reicht für den Alltag.*

5. **Bibliotheksblock-Trigger:** „Jetzt prüfen"-Button auf der Startseite (triggert `/api/nas/health-status` mit `force=1`), oder nur Verweis „Starte eine Prüfung in Bibliothek pflegen"? → *Empfehlung: Nur Verweis. Ein Scan-Trigger auf der Startseite erzeugt die Erwartung sofortiger Ergebnisse und blockiert möglicherweise den Poll-Pfad.*

---

*Ende des Rohoutputs. Bereit zur Archivierung unter `docs/sessions/2026-11-30-startseite-101/produktberater.md`.*
