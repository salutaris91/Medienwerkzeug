# Kreativteam-Beratung — Startseite überarbeiten & ent-KI-fizieren (`ROADMAP #101`, 2026-11-30)

## 1. Modus, Rollen & strikte Arbeitsgrenzen

- **Modus:** `Modus: beratung` (offene Produkt-, Informationsarchitektur-, Design- und Risiko-Beratungsrunde **ohne** `briefing.md`, **ohne** `ALEX_ZUSAMMENFASSUNG.md`, **`ohne plan-reviewer`** und **niemals `rechercheur`** oder `repo-operator`).
- **Arbeitsverzeichnis (`--dir`, strikte Pfadgrenze):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101`
  *(Wichtig: Ausschließlich Dateien unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101` lesen oder schreiben — niemals Pfade außerhalb referenzieren oder öffnen, sonst bricht der Headless-Wächter mit `AUTO_REJECT` ab!)*
- **Zu konsultierende Subagenten (alle vier einbeziehen; kompaktes Faktenpaket + Pfad zu `marktrecherche.md` direkt im `task`-Aufruf übergeben, damit kein Subagent das Repo flächig crawlt):**
  1. `produktberater` — kritischer Scope-Wächter: Was braucht Alex auf der Startseite im täglichen Arbeitsfluss wirklich, welche heutigen Kacheln/Diagramme sind Ballast oder gehören eingeklappt/verschmolzen/verschoben, wie grenzen wir `#101` sauber gegen `#45` und `#17` ab, und welche 2–3 klaren Architektur-Optionen (oder Etappen) bieten das beste Verhältnis aus Alltagswert und Review-Aufwand?
  2. `grafiker` — Informationsarchitektur, visuelle Hierarchie, Typografie, Ent-KI-fizierung, Theme-Konsistenz über alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`). *Wichtiger Hinweis für `grafiker`:* Eine separate `docs/designsprache.md` existiert im Projekt noch nicht; verbindliche Grundlagen sind `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/frontend-trust-redesign-audit.md` (*„Boring trust vor wow UI“*, *„Farbe ist Status, nicht Dekoration“*, matte/ruhige Flächen, 1px-Linien statt Card-Soup) und das CSS-Token-System in `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/style.css` (Z. 1–620). Bitte 2–3 existierende Referenz-Apps aus `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/marktrecherche.md` einbeziehen und konkrete strukturelle HTML-/Layout-Skizzen für die vorgeschlagenen Varianten liefern!
  3. `advocatus` — kalte Risiko-, Regressions-, Performance- und Sicherheitsanalyse (6s-Polling-Last, keine langsamen NAS-/rclone-Scans beim Seitenaufruf, bestehende Frontend-Test-Verträge, XSS/DOM-Escaping in `loadDashboard`/`updateHomepageData`, Docker- vs. Desktop-Runtime-Unterschiede, Theme-Kontrastfallen).
  4. `scout` — divergente Perspektive („nach rechts und links denken“): Welche kleinen, cleveren Cockpit-Ideen aus vorhandenen APIs (`/api/status`, `/api/stats`, `/api/nas/health-status`, `/api/system/trash/stats`) machen die Startseite mit minimalem Code sofort lebendig, ehrlich und handwerklich rund — scharf getrennt in *(a) sofort hoher Hebel für `#101`* vs. *(b) spätere Ausbaustufe*?

---

## 2. Ziel & Alex' Auftrag

Nach dem kompletten Rückbau des YouTube-/Video-Downloaders (`ROADMAP #100`, PR #182) startet direkt Kette 2 (`ROADMAP #101` — *Startseite überarbeiten & ent-KI-fizieren*):

- **Kernanliegen von Alex:** Die Startseite (`#view-empty`) hinsichtlich **Lesbarkeit, Übersicht, Informationshierarchie und ruhiger handwerklicher Gestaltung** überarbeiten — sie *„sieht zu sehr von KI gemacht aus“* (5 gestapelte Großkarten mit verschachtelten Unterkarten, unverdrahtete `–`-Platzhalter, Fehlalarm-Rot, überdimensioniertes Konvertierungs-Chart + 6-Spalten-Protokolltabelle vor dem eigentlichen Bibliothekszustand, schiefe Docker-Kopfzeile).
- **Vorab-Marktdossier (bereits verifiziert & abgelegt):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/marktrecherche.md`
  *(Enthält Vergleichsmuster zu Sonarr/Radarr v4, Beszel, Cockpit, Immich, Tdarr-Abgrenzung, Linear/Apple-Utility-Prinzipien, Mobbin-Status sowie die abgerufenen `modern-web-guidance`-Regeln.)*

---

## 3. Verifizierter Ist-Stand im Code (Faktenpaket — nicht neu crawlen!)

Alle folgenden Befunde wurden vorab direkt am aktuellen Stand (`feat/startseite-101` = `bf23b66`) verifiziert:

### A. HTML-Bug & Docker-Schieflage im globalen App-Header
- **Dateien:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/index.html` (Z. 283–309) und `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/style.css` (Z. 242–365, Z. 2872–2885).
- **Verifizierter Markup-Bug:** In `index.html` fehlt nach `.header-logo` (Z. 290) das öffnende `<div class="status-indicators">`, obwohl in Z. 308 das schließende `</div>` noch steht und `.status-indicators` in `style.css:303–307` definiert ist! Dadurch hat `<header class="app-header">` (`display: flex; justify-content: space-between`) aktuell vier statt zwei direkte Kinder (`.header-logo`, `#header-queue-btn`, `#nas-status-container`, `#streamfab-status-container`).
- **Docker-Folge:** `body.runtime-docker #nas-status-container { display: none !important; }` (`style.css:2874`) versteckt im Docker-Betrieb den NAS-Status im Header komplett. Dadurch schwebt `#header-queue-btn` („Warteschlange“) verloren in der Bildschirmmitte, während der Nutzer oben keinerlei NAS-/Volume-Status sieht, unten in Bereich 3 (`#hero-nas-badge`) aber plötzlich doch ein NAS-Badge auftaucht!
- **Offene Theme-Randbefunde aus `ROADMAP #99` (`style.css:131–180, 243, 350–353, 602–612`):**
  1. `.app-header` erzwingt `background: rgba(15, 23, 42, 0.8)` (dunkles Navy auch im hellen Theme `superfood-light`), während `.status-badge.neutral` (`Import-Quellen: LEER`) `color: var(--text-muted)` (`#4a6b82`) nutzt → dunkle Schrift auf dunklem Grund.
  2. `body.theme-apple-black` definiert `--accent-gradient: linear-gradient(135deg, #ffffff 0%, #0071e3 100%)` auf `.btn-primary` mit weißer Schrift (`--text-on-primary: #ffffff`) → unlesbarer linker Buttonrand.
  3. `.btn-primary:hover` (`style.css:609–612`) überschreibt **alle** Themes hart mit einem Pink-Violett-KI-Gradienten (`linear-gradient(135deg, #f472b6, #a78bfa)` + rosa Glow `rgba(236, 72, 153, 0.4)`).

### B. Vier komplett unverdrahtete „KI-Mockup“-Leichen in `#view-empty` & verwaiste JS-Selektoren
In `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/gui/static/index.html` (Z. 378–666) stehen nach Entfernung von `.homepage-hero` noch 5 gestapelte Vollbreiten-Cards. Eine Volltext-Prüfung über `gui/` und `tests/` zeigt, dass **vier Blöcke davon gar nicht verdrahtet sind**:
1. **`#dashboard-queue-compact` (`index.html:456–462` in `#card-smart-inbox`):** Steht hart auf `display: none`; weder `#queue-compact-status-text` noch `#btn-queue-compact-open` werden irgendwo im Code angesprochen (seit `#99` zeigen die Projektzeilen in `#smart-inbox-list` bereits klickbare Live-Status-Badges `Läuft` / `Pausiert` / `Eingereiht`, plus `#header-queue-btn` oben).
2. **`#card-media-library-stats` („Deine Medienbibliothek“, `index.html:466–492`):** Die 4 Kacheln `#media-stat-movies`, `#media-stat-series`, `#media-stat-episodes`, `#media-stat-size` und `#media-stats-updated` haben **null** Referenzen in JS oder Python — sie zeigen für immer `–` und `Noch nicht erfasst`!
3. **`#backup-target-*` („Backup Speicherziel (Cloud)“, `index.html:541–552` in `#card-storage-import-sources`):** `#backup-target-title`, `#backup-target-desc`, `#backup-target-capacity-row`, `#backup-target-progress`, `#backup-target-usage-text` haben **null** Referenzen in JS oder Python — steht dauerhaft auf `Keine Belegungsdaten erfasst / Backup-Sync inaktiv`. (`GET /api/stats` in `gui/api/system_api.py:736–810` liefert unter `nas` aktuell nur `SYSTEM_METRICS['nas_info']`, also das primäre Ziel.)
4. **`#home-library-health-container` (`index.html:649–664` in `#card-library-health-state`):** Nur `#btn-home-open-library` (`app.js:2010`) öffnet per Klick `openLibraryView()`. `#home-library-health-title` (`Noch kein Zustand erfasst`), `#home-library-health-desc` und `#home-library-health-icon` werden **niemals** aktualisiert — obwohl `GET /api/nas/health-status` (`gui/api/nas_api.py:595`, `gui/core/health.py:1285`) das gecachte Scan-Ergebnis (`status`, `media_structure.movies`, `media_structure.series` mit `seasons[].episodes`, `summary`, `issues`, `ignored_count`, Scan-Zeitpunkt) sofort ohne neuen Scan aus dem Cache liefert!
5. **Umgekehrt tote JS-Zuweisungen & Doppel-Fetch in `app.js`:**
   - `updateHomepageData(statusData)` (`gui/static/app.js:10252–10538`, aufgerufen alle 6 s aus `loadStatus()` in `app.js:2307`) ruft jedes Mal `fetchStats()` (`/api/stats`, Z. 10470) auf, schreibt das Ergebnis aber in **nicht mehr existierende Alt-Hero-IDs** (`#hero-nas-progress`, `#hero-nas-usage-text`, `#hero-storage-label`, `#hero-saved-space`, `#hero-converted-files-text`, Z. 10483–10530)!
   - Die tatsächlich im DOM vorhandenen Elemente `#nas-usage-circle`, `#stats-saved-space`, `#dashboard-bar-chart` und `#dashboard-history-tbody` werden nur einmalig beim App-Start durch `loadDashboard()` (`app.js:564, 6706–6879`) über einen zweiten `/api/stats`-Aufruf befüllt (und dort an mehreren Stellen via unescaptem `innerHTML` gerendert: `data.nas.error` Z. 6771, `item.codec`/`item.quality` Z. 6829 & 6862!).

### C. Fehlalarm-Rot & Speicher-Anzeige in `Deine Projekte` (`gui/static/app.js:10256–10309`)
- `updateHomepageData` färbt in Z. 10271–10273 jedes `rawOutboxBytes > 0` hart mit `outboxSizeDisplay.style.color = "var(--danger)"` rot ein (`Größe: 49.00 GB (nicht leer)`), obwohl eine gefüllte Outbox kein Fehler ist und die echte Schwellen-Warnung (`threshOutbox`, Default `50 GB`) separat über `#folder-size-warning` (Z. 10282–10309) läuft.
- Zusätzlich blendet `updateHomepageData` während `statusData.metrics_loading === true` (Z. 10291–10294) kurzzeitig `#folder-size-warning` mit rotem Warndreieck und roter Überschrift `Speicherplatz-Warnung` ein, nur um mitzuteilen: `Speichergrößen werden im Hintergrund berechnet...`!
- Vorhandener Quarantäne-Endpunkt: `GET /api/system/trash/stats` (`gui/api/system_api.py:1026`) existiert bereits im Backend, wird auf der Startseite aber noch nicht genutzt (siehe Abgrenzung zu `ROADMAP #45`).

### D. Card-Soup, Hover-Spotlights & falsche Gewichtung
- Verschachtelte `.card`-in-`.card`-Struktur mit hartcodierten Inline-Styles `background: rgba(255,255,255,0.01)` / `rgba(255,255,255,0.05)` (`index.html:472–650`) und `border-top: 1px solid rgba(255,255,255,0.05)` (`index.html:531`).
- `.card:hover` (`style.css:457–511`) aktiviert in 4 von 5 Themes einen 800-px-Radial-Spotlight-Effekt + `translateY(-2px)` selbst auf riesigen statischen Container-Cards wie `#card-smart-inbox` oder `#card-conversion-stats`.
- Bereich 4 (`Konvertierung & Optimierung`, `index.html:558–640`) dominiert mit `2em`/`1.8em`-Zahlen, 15-Balken-Chart und 6-spaltiger Tabelle (bis zu 50 Zeilen) die untere Seitenhälfte und drückt den operativen `Bibliothekszustand` (dessen `.btn-primary` `#btn-home-open-library` wiederum mit den Inbox-Aktionen konkurriert) ans Seitenende.

### E. Bestehende Frontend-Test-Verträge (zwingend beachten!)
- `tests/frontend/inbox_comfort_e3.test.js` (Z. 521–528) sowie `inbox_group*.test.js`, `inbox_sort.test.js`, `inbox_selection.test.js`, `inbox_loading_state.test.js`, `film_queue.test.js` und `roadmap_94_live_search.test.js` prüfen auf `#view-empty`, `#card-smart-inbox`, `#btn-paths-clean-trigger` (`Inbox &amp; Outbox aufräumen…`), `.workspace-paths-compact`, `.workspace-path-row`, `.workspace-path-label`, `.workspace-path-value`, `.workspace-path-size` sowie die IDs `#inbox-path-display`, `#outbox-path-display`, `#inbox-size-display`, `#outbox-size-display`, `#btn-open-inbox`, `#btn-open-outbox`.
- `gui/static/index.html` steht aktuell auf Cache-Busting `style.css?v=131` / `app.js?v=131`.

---

## 4. Konkrete Beratungsfragen an das Kreativteam

1. **Zielbild & Layout-Architektur der Startseite (2–3 echte Optionen für Alex):**
   - Wie soll `#view-empty` unterhalb (bzw. neben) `Deine Projekte` konkret aufgebaut sein, damit es wie ein ruhiges, handwerklich gebautes Medien-Arbeits-Cockpit statt einer KI-Landingpage wirkt?
   - Bitte arbeitet **2–3 klar unterscheidbare Architektur-Optionen** heraus (z. B. *Option A: Fokussiertes Ein-Spalten-Cockpit mit kompakter Status-/Bestandsleiste unter `Deine Projekte` und eingeklappter Historie* vs. *Option B: Zweispaltiges Desktop-Cockpit ab breitem Viewport (`Deine Projekte` ~65–70 % links, schlanke System-/Speicher-/Bibliotheks-Spalte ~30–35 % rechts)* vs. *Option C: Radikal entschlackte reine Arbeits-Startseite, bei der Konvertierungs-Statistik/Protokoll komplett nach `Werkzeuge` umzieht*). Was sind jeweils die echten Vor- und Nachteile (z. B. Platz für lange Dateinamen in `Deine Projekte` bei 2 Spalten, da links bereits `.master-sidebar` sitzt!)?
2. **Umgang mit den 4 unverdrahteten Blöcken & den Datenflüssen:**
   - Sollen `#card-media-library-stats` (Filme/Serien/Episoden) und `#card-library-health-state` (Befunde/Zustand) zu **einem** kompakten, ehrlich an den gecachten `GET /api/nas/health-status` angebundenen Bibliotheks-Block verschmolzen werden (inkl. sauberem Erststart-Zustand ohne vier tote `–`-Boxen)?
   - Was passiert mit dem unverdrahteten Cloud-Backup-Kasten (`#backup-target-*`), dem toten `#dashboard-queue-compact`, dem 140×140-Donut (`#nas-usage-circle`), dem 15-Balken-Chart und der 6-Spalten-Protokolltabelle (`#widget-history`)? (Einklappen per nativem `<details>`, verschlanken auf flache Balken/Kennzahlenzeile, oder nach `Werkzeuge` verschieben?)
   - Wie bereinigen wir den doppelten `/api/stats`-Abruf zwischen `loadDashboard()` und dem 6-Sekunden-`updateHomepageData()`-Polling ressourcenschonend?
3. **Header-, Docker- & Theme-Konsistenz (inkl. `#99`-Randbefunde):**
   - Wie lösen wir das Zusammenspiel aus Top-Header (`.status-indicators`-Fix, `#nas-status-container` unter Docker vs. Desktop, `Import-Quellen`) und der Verbindungsanzeige im Hauptbereich ohne unnötige Dopplung?
   - Gehören die drei kleinen globalen Theme-/Hover-Fixes (`.app-header` / `.status-badge.neutral` in `superfood-light`, `.btn-primary` in `apple-black`, Entfernen des Pink-Violett-Hover-Gradienten auf `.btn-primary:hover` sowie Abschalten des 800-px-Hover-Spotlights auf statischen Großkarten) direkt als Teil der „Ent-KI-fizierung“ in `#101`?
4. **Saubere Scope-Abgrenzung zu `ROADMAP #45` & `#17` sowie Etappenschnitt:**
   - Was gehört zwingend in `#101` (z. B. Outbox-Rot-Fix, `metrics_loading`-Warnbanner-Fix), wo lohnt sich maximal ein winziger Read-Only-Mitnahmeeffekt, und was bleibt strikt in `#45` (neue Lösch-Endpunkte/Onboarding) bzw. `#17` (Diagnose-Checkliste) zurückgestellt?
   - Reicht für `#101` eine saubere einzelne Gate-A2-Etappe (reines Frontend/CSS/HTML + ggf. minimaler Read-Only-Payload) oder empfiehlt ihr einen 2-Etappen-Schnitt?

---

## 5. Pflicht-Artefakte, Info-Request-Regel & Grenzen

1. **Rohoutputs jedes konsultierten Subagenten ungekürzt ablegen unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/scout.md`
2. **Synthese schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/synthese.md`
   - Pflichtinhalte von `synthese.md`:
     - Kernthesen je Rolle mit expliziter Zuordnung (`[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]`)
     - Vergleich der 2–3 konkreten Architektur-Optionen für Alex (inkl. Layout-Skizze / Informationshierarchie)
     - Einigkeit & **explizite Dissens-Dokumentation** (Wo widersprechen sich Rollen, welche Vorschläge wurden aus welchen Gründen relativiert oder verworfen?)
     - Empfohlener Scope- & Etappenschnitt (inkl. Abgrenzung zu `#45` und `#17`)
     - Abschnitt **„Quellen, Referenzen & Lizenzen“** (genutzte Referenz-Apps/Patterns aus `marktrecherche.md` als reine Inspiration + Feststellung zu Drittanbieter-Abhängigkeiten)
     - **Executive Recommendation** (Empfehlung, Kurzbegründung in 1–3 Sätzen, wichtigster Trade-off/Risiko, konkrete Entscheidungsfragen an Alex für den Übergang ins Briefing)
3. **Falls entscheidende Bewertungsgrundlagen fehlen:** Nicht raten, sondern ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/informationsbedarf.md` mit `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` schreiben und stoppen.
4. **Strikte Grenzen:** Kein `briefing.md`, kein `ALEX_ZUSAMMENFASSUNG.md`, kein `plan-reviewer`, niemals `rechercheur` oder `repo-operator`, keine Änderungen an Produktiv- oder Testcode, keine Entscheidungen stellvertretend für Alex treffen, und ausschließlich unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101` lesen/schreiben.
