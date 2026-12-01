---
kind: plan
status: approved
roadmap_item: 101
session: 2026-11-30-startseite-101
fp1_approved_by: alex
fp1_approved_on: 2026-11-30
fp1_approval_quote: "Also Option A finde ich wirklich am besten. Das einzige, wo ich sage, der Bereich zwischen den Projekten und der Bibliothek könnte noch ein bisschen besser getrennt sein, optisch. [...] Ja, Variante A1 sieht am besten aus, aber aus System und Bestand können wir doch auch eine Kachel machen. Und vielleicht sollten wir das umbenennen in Medienbibliothek. Und ich finde, wir sollten die Überschrift irgendwie wieder mit reinnehmen, Medienwerkzeug, also dass irgendwie so dann drüber steht, Dein Medienwerkzeug. [...] Ich finde Variante K2 besser. Go für den Rest."
approved_by: alex
approved_on: 2026-12-01
approval_quote: "ja go"
---

# Briefing — Startseite überarbeiten & ent-KI-fizieren (ROADMAP #101)

**Session:** `docs/sessions/2026-11-30-startseite-101/` · **Modus:** `briefing` (ohne `plan-reviewer`) · **Datum:** 2026-11-30
**Rohoutputs dieser Ausarbeitung:** `produktberater-briefing.md`, `grafiker-briefing.md`, `advocatus-briefing.md`, `scout-briefing.md` (in diesem Ordner); Beratungsrunde: `synthese.md` + `<rolle>.md`; Marktdossier: `marktrecherche.md`.
**Bindender Rahmen:** Alex' FP1-Entscheidungen vom 2026-11-30 (Option A in Variante K2, „Go für den Rest"). Dieser Plan ändert daran nichts — er operationalisiert es.

---

## 1. Problemstellung

Die Startseite (`#view-empty`, `gui/static/index.html` Z. 378–666) wirkt wie eine „KI-Landingpage“ und ist an mehreren Stellen technisch unehrlich. Verifizierter Befund:

1. **Fünf Karten, kein Fokus:** `#card-smart-inbox` (Arbeitsfläche), `#card-media-library-stats` (vier `–`-Boxen mit erfundener „Gesamtgröße“ `#media-stat-size`, obwohl `health.py` nur Stückzahlen liefert), `#card-storage-import-sources` (140×140-Donut, unverdrahtete Cloud-Box `#backup-target-*`), `#card-conversion-stats` (2em-Zahlen, 15-Balken-Chart, 6-Spalten-Protokoll offen auf der Hauptseite), `#card-library-health-state`. Card-in-Card via Inline-`rgba(255,255,255,0.01)`.
2. **Tote Blöcke und Schreiber:** `#dashboard-queue-compact` (Z. 456–462) ist nie sichtbar verdrahtet; `updateHomepageData()` (app.js Z. 10469–10534) pollt alle 6 s `/api/stats` und schreibt in fünf nicht mehr existierende `#hero-*`-IDs; `renderDependencyStatus()` (Z. 6696–6703) schreibt verwaist `#hero-streamfab-badge`.
3. **Fehlalarm-Rot:** `outbox_bytes > 0` (normaler Betrieb) und `metrics_loading` (Ladezustand) lösen rote Darstellung bzw. rotes `#folder-size-warning`-Banner aus (Z. 10270–10299), obwohl die echte Schwelle `threshOutbox` (Default 50 GB) gar nicht überschritten ist.
4. **XSS-Restrisiko:** Vier unescapte `innerHTML`-Stellen in `loadDashboard()` — `data.nas.error` (Z. 6771), `item.codec`/`item.quality` in Bar-Tooltips (Z. 6822–6835) und Tabellenzeilen (Z. 6860–6867), `error.message` (Z. 6876); zwei weitere indirekte `innerHTML`-Stellen (Z. 6747, 6765).
5. **Kaputter Header:** Das öffnende `<div class="status-indicators">` fehlt (`</div>` Z. 308 ist vorhanden); unter Docker versteckt `style.css:2874` die NAS-Ampel komplett, obwohl `check_nas_connection_details()` (`gui/core/transfers.py:170–214`) den Volume-Status bereits korrekt liefert.
6. **Theme-Brüche:** `.app-header` hartcodiert Navy `rgba(15,23,42,0.8)` (Z. 242–254) → dunkler Bruch + unlesbares `.status-badge.neutral` in `superfood-light`; `apple-black`-`.btn-primary` über `--accent-gradient` weiß→`#0071e3` (Z. 144) = Weiß-auf-Weiß; globaler Pink-Violett-Hover `#f472b6→#a78bfa` auf `.btn-primary:hover` (Z. 609–612); 800-px-Maus-Spotlight (Z. 457–473) und `translateY(-2px)`-Schwebe (Z. 487–491) auf allen `.card`, also auch auf statischen Containern.

`ROADMAP #101` verlangt: ruhiges, lesbares Arbeits-Cockpit mit `Deine Projekte` im Zentrum, ehrlichen Daten und konsistentem Docker-/Theme-Verhalten.

## 2. Zielnutzer

Alex als Einzelnutzer, der die App täglich zum **Medien aufbereiten** öffnet. Nutzerjobs in Prioritätsreihenfolge ([produktberater]):

- **P0 — Projekte verarbeiten:** Inbox-/Smart-Inbox-Fluss ohne Störimpulse; Outbox-Größe als neutrale Info, Alarm nur bei echter Schwelle.
- **P1 — Bibliothekszustand prüfen:** auf einen Blick sehen: Was ist erfasst (Filme/Serien/Episoden), ist die Prüfung aktuell, gibt es Befunde — ohne neuen Scan auszulösen.
- **P2 — Speicher verstehen:** NAS-Belegung ehrlich und kompakt, Verbindungsstatus konsistent (Desktop wie Docker).
- **P3 — Konvertierungshistorie:** nachrangig; Summenzeile genügt, Details einklappbar.

Nicht adressiert (bewusst, siehe §4): Multi-User, Fernzugriff-Features, Backup-/Cloud-Management auf der Startseite.

## 3. Akzeptanzkriterien

Formuliert als ausführbare Frontend-/Konsistenztests (`npm run test:frontend`) plus Browser-Proben. Alle bestehenden Verträge (`inbox_comfort_e3.test.js` Z. 521–528: `#btn-paths-clean-trigger`-Regex, `.workspace-path-*`-Klassen, `#inbox/outbox-path/size-display`, `#btn-open-inbox/outbox`; `inbox_group*.test.js`, `inbox_sort.test.js`, `film_queue.test.js`, `roadmap_94_live_search.test.js`, `inbox_loading_state.test.js`: `#view-empty`, `#card-smart-inbox`, `#smart-inbox-*`) bleiben unverändert grün.

- [ ] **E1-AK1 (Polling):** Es prüft, dass nach dem Seitenladen kein wiederkehrender `/api/stats`-Fetch aus `updateHomepageData()` stattfindet: Mock-`fetch` + 3× Vorlauf des 6-s-`loadStatus`-Timers ⇒ `/api/stats` wurde höchstens 1× (initial) aufgerufen; `/api/status` weiterhin alle 6 s.
- [ ] **E1-AK2 (XSS):** Es prüft, dass bei gemockter `/api/stats`-Antwort mit `codec: '<img src=x onerror="alert(1)">'` sowie `nas.error`/`error.message` als Payload im resultierenden DOM **kein** `<img>`/`<script>`-Element existiert und die Zellen den Payload-String wörtlich als `textContent` enthalten (DOM-API statt `innerHTML`, inkl. defensiver `codec`/`ratio`/`size_in`/`size_out`-Zugriffe, Z. 6747/6765/6771/6822–6835/6860–6867/6876).
- [ ] **E1-AK3 (Tote Blöcke & Null-Guards):** Es prüft, dass `index.html` die IDs `dashboard-queue-compact`, `queue-compact-spinner`, `queue-compact-status-text`, `btn-queue-compact-open`, `backup-target-title`, `backup-target-status`, `backup-target-desc`, `backup-target-capacity-row`, `backup-target-progress`, `backup-target-usage-text`, `hero-nas-badge`, `hero-streamfab-badge` nicht mehr enthält, `#hero-nas-connection-info` samt `#hero-nas-info-message`, `#btn-hero-connect-nas`, `#btn-hero-refresh-nas` erhalten bleibt, `updateHomepageData()` beim Zugriff auf `heroConnectBtn`/`heroRefreshBtn` (Z. 10336–10451) vollständig null-sicher ist (kein TypeError selbst bei fehlenden Buttons), und `app.js` keine `getElementById`-Zugriffe mehr auf `hero-nas-progress`, `hero-nas-usage-text`, `hero-storage-label`, `hero-saved-space`, `hero-converted-files-text`, `hero-streamfab-badge` besitzt — bei unverändert grünen `#view-empty`-/`#card-smart-inbox`-Verträgen.
- [ ] **E1-AK4 (Fehlalarm):** Es prüft, dass `updateHomepageData()`/Warnlogik bei `outbox_bytes > 0` unterhalb `threshOutbox` `#outbox-size-display` neutral (`var(--text-muted)`, nicht `var(--danger)`) darstellt (Warnfarbe erst oberhalb `threshOutbox`), und dass `metrics_loading === true` das `#folder-size-warning`-Banner **nicht** einblendet (`hidden` bleibt gesetzt).
- [ ] **E1-AK5 (Header-Markup):** Es prüft per String-/DOM-Test, dass `index.html` genau ein öffnendes `<div class="status-indicators">` unmittelbar vor `#header-queue-btn` besitzt und die `<div>`-Elemente innerhalb von `<header class="app-header">` exakt ausbalanciert sind.
- [ ] **E1-AK6 (Docker-Ampel):** Es prüft, dass `style.css` im `body.runtime-docker`-Block `#nas-status-container` **nicht** mehr versteckt, `body.runtime-docker #btn-connect-nas` aber weiterhin versteckt bleibt (Z. 2872–2884).
- [ ] **E1-AK7 (Theme-/Hover-Hygiene):** Es prüft per CSS-String-Test: (a) `.app-header` enthält ein solides `background: var(--bg-surface);` **vor** `color-mix(in oklab, var(--bg-surface) 88%, transparent)` und kein `rgba(15, 23, 42, 0.8)`; (b) kein `in oklch` in neuen/geänderten Regeln; (c) `.btn-primary:hover` enthält weder `#f472b6` noch `#a78bfa`; (d) `body.theme-apple-black .btn-primary` nutzt `var(--accent)` mit weißer Schrift (kein Weiß-auf-Weiß-Gradient); (e) Spotlight (`::before`) und `translateY(-2px)` gelten nur noch für `.interactive-card`, nicht mehr global für statische `.card`; (f) `@media (prefers-reduced-motion: reduce)` bleibt wirksam. Browser-Probe über alle 5 Themes: `.status-badge.neutral` ≥ 4,5:1, `superfood-light`-Header ohne Navy-Bruch, `apple-black`-Buttons klar lesbar.
- [ ] **E1-AK8 (Cache-Busting):** Es prüft, dass `?v=132` **gleichzeitig** in `index.html` (`style.css` + `app.js`), allen 12 ES-Importen von `app.js` (Z. 1–12) und allen 3 ES-Importen von `gui/static/js/film_wizard.js` (Z. 1–6) steht; der erweiterte `cache_busting.test.js` prüft zusätzlich `film_wizard.js` und die Übereinstimmung der `style.css`-Version mit `app.js`.
- [ ] **E1-AK9 (Edge-Trigger):** Es prüft, dass der Queue-Abschluss-Hook in `renderQueue` **nur** beim Übergang `prevActive === true && hasActive === false` genau einmal `loadDashboard()` auslöst (Re-Entry-Guard; initiales `prevActive === undefined` zählt nicht als Abschluss; bei `idle → idle` oder `active → active` kein Aufruf; höchstens 1 `/api/stats`-Fetch pro Queue-Abschluss).
- [ ] **E2-AK1 (Seitenkopf):** Es prüft, dass `#view-empty` als erstes Kindelement einen ruhigen Seitenkopf (`<h2>Dein Medienwerkzeug</h2>` + einzeilige `<p>`-Unterzeile, ohne `.card`, ohne Farbverlauf/Hero-Box) enthält und `#folder-size-warning` direkt darunter weiterhin nur bei echter Schwellenüberschreitung sichtbar wird.
- [ ] **E2-AK2 (Kachel 2 existiert & ist eindeutig):** Es prüft, dass `#card-media-library` genau einmal als vollwertige `.card` im DOM existiert mit `<h3>Medienbibliothek</h3>`, Status-Badge, Frische-Knoten und `#btn-home-open-library` als Sekundär-Button (`btn-secondary`, kein `btn-primary`), dessen Klick genau einmal `openLibraryView()` auslöst; und dass die ersetzten Altkarten `#card-media-library-stats`, `#card-storage-import-sources`, `#card-conversion-stats`, `#card-library-health-state` entfernt sind, während `#dashboard-bar-chart`, `#dashboard-history-tbody`, `#stats-*` und `#hero-nas-connection-info` (inkl. `#btn-hero-connect-nas`, `#btn-hero-refresh-nas`) jeweils genau einmal vorkommen (keine Duplikat-IDs).
- [ ] **E2-AK3 (Bestand ehrlich & gecacht):** Es prüft mit gemocktem `GET /api/nas/health-status`: (a) `status: "done"` (bzw. gecachtes Ergebnis mit `finished_at`) + `media_structure` ⇒ Zeile 1 zeigt `movies.length` Filme · `series.length` Serien · Summe `seasons[].episodes.length` Episoden (defensiv gegen fehlende Arrays, ohne erfundene Gesamtgröße) sowie bei `ignored_count > 0` dezent `(+N ignoriert)`; (b) `status: "idle"` ohne `finished_at` ⇒ ehrlicher Einzeiler („Noch kein Scan durchgeführt…“), **keine** erfundenen `0`-/`–`-Kacheln; (c) beim Öffnen der Startseite wird **niemals** ein Scan-POST ausgelöst; (d) Status-Badge zeigt Text + Icon (nie Farbe allein) für `Alles in Ordnung` (`critical === 0 && warning === 0`), `N Befunde` (`critical + warning > 0` bzw. `issues.length > 0`), `Prüfung läuft…` (`status === "running"`), `Letzte Prüfung fehlgeschlagen/abgebrochen` (`status === "error" || status === "cancelled"`) und `Noch nicht geprüft` (`idle` ohne `finished_at`).
- [ ] **E2-AK4 (NAS-Speicherzeile):** Es prüft, dass Zeile 2 unabhängig vom Health-Scan-Zustand aus `/api/stats` (`data.nas`) das Ziel-Label (`data.nas.name || "NAS"`), den Monospace-Pfad (`text-overflow: ellipsis`), den Belegungstext (`X TB von Y TB belegt · Z TB frei · P %`, bzw. SMB-Fallback `Z TB frei` bei `usage_unreliable`) und einen schmalen horizontalen Fortschrittsbalken mit Schwellenfarbe (`< 75 %` Akzent, `>= 75 %` Warnung, `>= 90 %` Gefahr) rendert; und dass `#hero-nas-connection-info` nur bei `nas_status !== "connected"` eingeblendet wird (bei `"connected"` ausgeblendet).
- [ ] **E2-AK5 (Details-Fußzeile K2):** Es prüft, dass `<details id="conversion-details">` als dritter Haarlinien-Abschnitt unten innerhalb von `#card-media-library` standardmäßig geschlossen (ohne `open`-Attribut) gerendert wird, `<summary>` weder `<button>` noch `<a>` enthält, die einzeilige Zusammenfassung (`Ersparnis: X GB (-P %) · N Dateien · Ø R×` bzw. `Noch keine Konvertierungen` bei `total_files === 0`) zeigt und der Body `#dashboard-bar-chart` sowie die Protokolltabelle in einem scrollbaren Wrapper mit `tabindex="0"`, `role="region"`, `aria-labelledby` und sticky `thead` enthält (Test prüft `detailsEl.open` / `hasAttribute("open")`, kein Klick-Toggle im Mock-DOM).
- [ ] **E2-AK6 (Kachelruhe & Kontrast):** Es prüft per String-/CSS-Test auf `#view-empty`: kein `rgba(255,255,255,0.01)` mehr, keine verschachtelten `.card .card` innerhalb von `#view-empty`, klarer vertikaler Kachelabstand (`24–28 px`) zwischen `#card-smart-inbox` und `#card-media-library`, `font-variant-numeric: tabular-nums` auf Kachel-2-Kennzahlen sowie Innen-Gliederung von `#card-media-library` rein über `1px`-Haarlinien.
- [ ] **E2-AK7 (Bibliotheks-Summary-Abruf):** Es prüft, dass `loadHomeLibrarySummary()` (`GET /api/nas/health-status`, rein lesend) initial, bei `goHome()` und beim Queue-Abschluss-Edge-Trigger aufgerufen wird, aber **nicht** im 6-s-`loadStatus`-Intervall (Mock-Fetch über 3 Poll-Zyklen: ≤ 1 Aufruf ohne Navigation).
- [ ] **E2-AK8 (Browser-Probe 5 Themes):** Visuelle Verifikation über alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`): Beide Hauptkacheln (`#card-smart-inbox` und `#card-media-library`) stehen mit klarem `--bg-card`-Kontrast auf `--bg-base`, Badges erreichen ≥ 4,5:1 Kontrast, keine Spotlight-/Schwebe-Effekte auf statischen Kacheln, Tastaturfokus auf `<summary>` sichtbar.
- [ ] **E2-AK9 (Cache-Busting + Gesamt-Regression):** `?v=133` steht synchron in `index.html`, `app.js` und `gui/static/js/film_wizard.js`, `ROADMAP.md` dokumentiert `#101` (und die mitbehobenen `#99`-Theme-Randbefunde) als erledigt, und die gesamte Testsuite (`npm run test:frontend` + `pytest`) läuft grün, ohne bestehende Smart-Inbox-Testverträge zu lockern.

---

## Etappen

### E1 — Reparieren, entschärfen & DOM-Sicherheit (roadmap#101)

- **Ziel:** Startseite und Header technisch ehrlich, XSS-sicher und theme-sauber machen: öffnendes `<div class="status-indicators">` im Header ergänzen, Docker-NAS-Ampel oben einblenden, Theme-/Hover-Ent-KI-fizierung über alle 5 Themes umsetzen, Fehlalarme (`outbox_bytes > 0`, `metrics_loading`) entschärfen, doppelten 6-s-`/api/stats`-Poll durch Initial-/goHome-/Queue-Edge-Trigger ersetzen, tote Blöcke/Schreiber (`#dashboard-queue-compact`, `#backup-target-*`, `#hero-nas-badge`, `#hero-streamfab-badge`, Alt-`#hero-*`-IDs) entfernen, `#hero-nas-connection-info`-Schreiber null-sicher machen, `loadDashboard()` vollständig auf `textContent`/DOM-API umstellen und Cache-Busting synchron auf `?v=132` heben.
- **Akzeptanzkriterien:** E1-AK1, E1-AK2, E1-AK3, E1-AK4, E1-AK5, E1-AK6, E1-AK7, E1-AK8, E1-AK9
- **Erlaubte Dateien:** `gui/static/index.html`, `gui/static/style.css`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `tests/frontend/homepage_hygiene_e1.test.js`, `tests/frontend/cache_busting.test.js`
- **Hinweise zu den erlaubten Dateien:**
  - `tests/frontend/homepage_hygiene_e1.test.js` ist neu.
  - `index.html`/`app.js`/`style.css`: nur die oben verifizierten Stellen anfassen (Header-Z. 283–309, `#view-empty`-Tote-Block-Z. 456–462/519–552, `renderDependencyStatus` Z. 6696–6703, `loadDashboard` Z. 6706–6879, Warnlogik & Null-Guards Z. 10270–10451, `updateHomepageData` Z. 10469–10534, CSS Z. 144/242–254/350–353/457–511/602–612/2872–2884). **Nicht anfassen:** alle `#99`-Smart-Inbox-IDs/Klassen und `#btn-paths-clean-trigger` (Regex-Vertrag in `inbox_comfort_e3.test.js` Z. 521–528), `#view-empty`-Existenz, Backend-Dateien.
  - `gui/static/js/film_wizard.js`: **nur** die 3 Import-`?v=`-Werte (Z. 1–6) — kein Funktionscode.
  - `tests/frontend/cache_busting.test.js`: Erweiterung auf `film_wizard.js`-Imports und Gleichstand der `style.css`-Version mit `app.js` (bestehende Assertions nicht lockern).
- **Diff-Schätzung:** ca. 45–65 KB (≤ 80 KB): `app.js`-Umbau (~250–350 Zeilen), `index.html` (~60–90 Zeilen Bereinigung), `style.css` (~60–100 Zeilen), `homepage_hygiene_e1.test.js` (~150–220 Zeilen).
- **Abbruchkriterium:** (a) `cache_busting`- oder `inbox_comfort_e3`-Regex bricht ohne behebbare Ursache; (b) der Queue-Abschluss-Hook feuert mehr als 1× `/api/stats` pro Abschluss/2-s-Zyklus (Level-Trigger-Fall); (c) der XSS-Regressionstest lässt sich nicht deterministisch grün bekommen, ohne `#99`-Testverträge anzufassen. In jedem Fall: Lauf abbrechen, Fund unverändert an Alex.

### E2 — Ruhiges Cockpit: Seitenkopf & Kachel „Medienbibliothek“ in Variante K2 (roadmap#101)

- **Ziel:** Neue Informationsarchitektur auf `#view-empty` umsetzen: ruhiger Seitenkopf `Dein Medienwerkzeug` (`<h2>` + einzeilige Unterzeile, kein Kasten/Verlauf/Hero) + Kachel 1 `Deine Projekte` unverändert + 24–28 px Abstand + vollwertige kontrastreiche Kachel 2 `#card-media-library` (`Medienbibliothek`) mit drei per 1px-Haarlinien getrennten Abschnitten: (1) Bestand & Prüfzustand aus gecachtem `GET /api/nas/health-status`, (2) flache NAS-Speicherzeile (ohne Donut) inkl. konditionalem `#hero-nas-connection-info` bei nicht verbundenem NAS, (3) geschlossene Fußzeile `<details id="conversion-details">` `Konvertierung & Optimierung` mit einzeiliger Summary, 15-Balken-Chart und barrierefreier Protokolltabelle; inkl. `loadHomeLibrarySummary()`, Cache-Busting `?v=133`, `ROADMAP.md`-Nachzug und E2-Frontend-Tests.
- **Akzeptanzkriterien:** E2-AK1, E2-AK2, E2-AK3, E2-AK4, E2-AK5, E2-AK6, E2-AK7, E2-AK8, E2-AK9
- **Erlaubte Dateien:** `gui/static/index.html`, `gui/static/style.css`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `ROADMAP.md`, `tests/frontend/homepage_library_e2.test.js`
- **Hinweise zu den erlaubten Dateien:**
  - `tests/frontend/homepage_library_e2.test.js` ist neu.
  - `index.html`: Umbau betrifft `#view-empty`: ruhiger Seitenkopf oben; `#card-smart-inbox` behält alle Verträge unverändert; Altkarten `#card-media-library-stats`, `#card-storage-import-sources`, `#card-conversion-stats`, `#card-library-health-state` gehen vollständig in Kachel 2 (`#card-media-library`) auf; `#hero-nas-connection-info` samt `#hero-nas-info-message`, `#btn-hero-connect-nas`, `#btn-hero-refresh-nas` ziehen **mit identischen IDs** in Zeile 2 von Kachel 2 um.
  - `app.js`: Kachel-2-Renderer (`textContent`/DOM-API), `loadHomeLibrarySummary()` (`GET /api/nas/health-status`), Anbindung an Init / `goHome()` / Queue-Edge-Trigger, Bereinigung des verwaisten `cardHeroLibrary`-Listeners bei Erhalt des einzelnen `#btn-home-open-library`-Listeners (`openLibraryView`).
  - `style.css`: volle Detail-Breite (keine `820px`-Verengung), `24–28 px` Kachelfuge, `1px`-Haarlinien, flacher Speicherbalken, `<details>`-Chevron + Fokusring, sticky `thead`, `tabular-nums`, kein `rgba(255,255,255,0.01)`, kein `in oklch`, solider Fallback vor `color-mix(in oklab, …)`.
  - `gui/static/js/film_wizard.js`: nur `?v=133`-Bump (Z. 1–6).
  - `ROADMAP.md`: `#101` und die offenen `#99`-Theme-Randbefunde auf erledigt setzen; zurückgestellte Ausbauideen (Bibliotheks-Trend, optionale Veraltet-Schwelle) sauber vermerken.
- **Diff-Schätzung:** ca. 55–75 KB (≤ 80 KB): `index.html` (~150–200 Zeilen Umbau), `app.js` (~220–320 Zeilen), `style.css` (~120–180 Zeilen), `homepage_library_e2.test.js` (~180–240 Zeilen), `ROADMAP.md` (~15 Zeilen).
- **Abbruchkriterium:** (a) ID-Umzug erzeugt TypeError in `updateHomepageData()` oder unterbricht den 6-s-Statuspfad; (b) Duplikat-IDs (`#dashboard-history-tbody` o. ä.) verbleiben im DOM; (c) bestehende Smart-Inbox-Tests brechen; (d) Browser-Probe zeigt unlesbaren Kontrast (< 4,5:1) in einem der 5 Themes.

---

## ADR-Blöcke

### ADR-01 — Zielarchitektur: Ein-Spalten-Cockpit mit Seitenkopf + genau 2 Hauptkacheln (Option A / Variante K2)
- **Entscheidung:** `#view-empty` = ruhiger Seitenkopf (`<h2>Dein Medienwerkzeug</h2>` + Unterzeile) + Kachel 1 `Deine Projekte` (volle Breite, unverändert) + 24–28 px Abstand + Kachel 2 `Medienbibliothek` mit drei Haarlinien-Zeilen (Bestand / NAS-Speicher / `<details>` Konvertierung), innen flach, ohne Unter-Cards.
- **Alternativen:** Option B (Zweispalten-Systemrail), Option C (nur Projekte, Statistik nach `Werkzeuge`), Variante K1 (Konvertierung als separate schmale 3. `<details>`-Kachel unter `Medienbibliothek`), flache Sekundärleiste ohne Kachel-Kontrast (Variante A1).
- **Begründung:** Alex entschieden (FP1, wörtlich zitiert im Frontmatter). Sachlich gestützt: [advocatus] kleinster Regressionsradius, [grafiker] kein Platzkonflikt mit `.master-sidebar`, [produktberater] beste Job-Abdeckung pro Review-Aufwand.
- **Konsequenzen:** Kein permanent sichtbarer Systemrail; alle Systeminfo bündelt sich in Kachel 2 + Header-Ampel; Altkarten 2–5 entfallen.

### ADR-02 — Datenquelle Kachel 2: gecachtes `GET /api/nas/health-status` + vorhandenes `/api/stats`, kein Scan-Trigger
- **Entscheidung:** Bestand/Befunde/Frische ausschließlich aus dem gecachten Health-Status (Schema verifiziert: `nas_api.py:595`, `health.py:55–68`); Speicher aus `/api/stats` `data.nas`; Episoden = Summe `series[].seasons[].episodes.length` (defensiv). „Noch nicht geprüft“/„Prüfung läuft…“/„N Befunde“/„✓ Alles in Ordnung“ direkt aus `status` + `summary`.
- **Alternativen:** Live-Scan beim Seitenaufruf (verworfen: langsamer NAS-/rclone-Pfad im Request, [advocatus]); neuer kombinierter Backend-Endpunkt (verworfen: Scope + Diff); `/api/stats` um Stückzahlen erweitern (verworfen: Health-Cache ist die authentifizierte Quelle).
- **Begründung:** Startseite darf nie Scans auslösen (`marktrecherche.md` Leitplanke); Alex: nur Verweis `Bibliothek pflegen öffnen →`, kein „Jetzt prüfen“-Button.
- **Konsequenzen:** Zahlen können stale sein → Frische-Angabe aus `finished_at` ist Pflicht; keine Issue-Details auf der Startseite ( bleibt #17); autoritative Quelle für Verbindungs-Ampel = `nas_status` (Header + Zeile 2), Health-Cache nur für Bestand/Befunde — widerspruchsfrei dokumentiert.

### ADR-03 — Render-Sicherheit: flächendeckend `textContent`/DOM-API statt `innerHTML` in `loadDashboard()`
- **Entscheidung:** Alle 4 kritischen + 2 indirekten `innerHTML`-Stellen werden auf `textContent`/`document.createElement` umgestellt; defensive Zugriffe (`(item.codec||'').toUpperCase()`, `NaN`-Guard für `ratio/size_in/size_out`), damit ein kaputter History-Datensatz nicht die ganze Tabelle tilgt ([advocatus] Restrisiko).
- **Alternativen:** zentrale Escaping-Helferfunktion (verworfen: bleibt `innerHTML`-Anfälligkeit bei jedem neuen Aufrufer); nur neu berührte Stellen fixen (verworfen: dokumentierte Restlast, [advocatus] Blocker-Auflösung nur bei Grundsatzentscheidung).
- **Begründung:** [advocatus] `sicherheits-frage` aus der Beratung; Alex mit „Go für den Rest“ auf die empfohlene Variante entschieden.
- **Konsequenzen:** Etwas mehr Zeilen im Renderer; XSS-Regressionstest (E1-AK2) wird Pflicht; Escaping-Regel gilt auch für alle neuen Kachel-2-Schreiber in E2.

### ADR-04 — Polling-Architektur: 6 s nur für flüchtigen Status; Statistik/Bibliothek ereignisgesteuert
- **Entscheidung:** `loadStatus` (6 s, `/api/status`) bleibt; der tote 6-s-`/api/stats`-Zweig in `updateHomepageData()` entfällt; `loadDashboard()` läuft initial + `goHome()` + **Edge-Trigger** beim Queue-Abschluss (`prevActive===true && hasActive===false`, Re-Entry-Guard, kein Initialfeuer); `loadHomeLibrarySummary()` (E2) initial + `goHome()` + derselbe Edge-Trigger, nie im 6-s-Poll.
- **Alternativen:** Status quo (Doppelfetch in tote IDs — verworfen); alles ereignisgesteuert ohne 6-s-Poll (verworfen: Ordner-/Queue-Frische braucht den Poll); Level-Trigger pro `renderQueue`-Aufruf (verworfen: Thundering Herd alle 2 s, [advocatus]).
- **Begründung:** [advocatus]/[produktberater] flüchtige Status ≤6 s, schwere/gecachte Daten eventbasiert; beobachtbare Verlangsamung der Dashboard-Zahlen ist kein Rückschritt, weil die 6-s-Schreiber tot waren.
- **Konsequenzen:** Outbox-Größen bleiben ≤6 s frisch (`updateHomepageData`-Pfad wird nicht abgeklemmt); Edge-Trigger-Logik ist eigener Testfall (E1-AK9).

### ADR-05 — Theme-/Interaktionshygiene: Token statt Hartcodierung, `color-mix(in oklab)` mit Fallback, Effekte nur auf `.interactive-card`
- **Entscheidung:** `.app-header` → `background: var(--bg-surface);` + `background: color-mix(in oklab, var(--bg-surface) 88%, transparent);`; `.btn-primary:hover` → `var(--accent-hover)`/oklab-Mix; apple-black `.btn-primary` → `var(--accent)` mit weißer Schrift; Spotlight (`::before`) und `translateY(-2px)` von statischen `.card` entfernt, nur `.interactive-card` behält sie; `prefers-reduced-motion` bleibt wirksam.
- **Alternativen:** je Theme hardcodierte Overrides (verworfen: 5× Wartung, genau die KI-Optik); Effekte global behalten (verworfen: Ziel „ent-KI-fizieren“).
- **Begründung:** [grafiker] Header-Bruch in `superfood-light` und Weiß-auf-Weiß in `apple-black` sind verifizierte Befunde; `in oklch` verboten wegen Chromium-Bug 565837690 (`modern-web-guidance`); Fallback-Reihenfolge wegen älterer Browser ([advocatus]).
- **Konsequenzen:** Browser-Probe über 5 Themes (E1-AK7/E2-AK8); `backdrop-filter` bleibt, aber auf solider Token-Basis.

### ADR-06 — Synchrones 3-Datei-Cache-Busting + Testlücke schließen
- **Entscheidung:** Jeder `?v`-Bump erfolgt in **einem** Commit synchron über `index.html` (2 Stellen), `app.js` (12 Imports) und `film_wizard.js` (3 Imports): E1 → `132`, E2 → `133`. `cache_busting.test.js` wird in E1 um `film_wizard.js`- und `style.css`-Abgleich erweitert.
- **Alternativen:** nur die bisher testabgedeckten Dateien bumpen (verworfen: [advocatus] film_wizard/style.css sind ungeschützt → still veralteter Cache); Query-lose Importe (verworfen: bricht Vertrag).
- **Begründung:** Bestehende Verträge (`cache_busting.test.js`, `roadmap_94/95/97`, `remove_youtube_e2`) erzwingen Gleichstand für `app.js`; die Erweiterung macht die bisherige Lücke dauerhaft dicht.
- **Konsequenzen:** `film_wizard.js` steht in beiden Etappen in den erlaubten Dateien (nur `?v=`-Zeilen); Test-Erweiterung ist die einzige erlaubte Änderung an einem bestehenden Test.

---

## 4. Bewusst verworfen (Scope-Eingrenzung)

| Verworfen | Begründung / Quelle |
|---|---|
| **ROADMAP #45** (Inbox-/Outbox-Löschaktionen, Aufräumen, Quarantäne-Onboarding, Quarantäne-Zeile auf der Startseite) | #101 ändert keine destruktiven Pfade; [produktberater] Quarantäne gehört funktional zu #45; Alex hat die Mitnahmeoption in FP1 nicht gezogen. |
| **ROADMAP #17** (NAS-Diagnose-Checkliste, neuer Diagnose-Backendvertrag, „Jetzt mounten“) | Kachel 2 zeigt nur die bestehende konditionale `#hero-nas-connection-info`-Zeile; keine neuen Diagnose-Endpunkte. |
| **ROADMAP #71** (Inbox-Ordner aufklappen, Einzeldateien auswählen) | `#card-smart-inbox` bleibt in #101 unverändert (100 % Verträge); keine Interaktions-Erweiterung. |
| **Option B** (Zweispalten-Cockpit) | Platzdruck mit `.master-sidebar`, höherer CSS-/Responsive-/Review-Aufwand ([grafiker]/[advocatus]); FP1 entschied A. |
| **Option C** (nur Projekte, Statistik nach `Werkzeuge`) | Tägliche P1/P2-Informationen würden verschwinden; größter Regressionsradius ([produktberater]/[advocatus]). |
| **Variante K1 & flache A1-Leiste** (Konvertierung als eigene 3. Kachel bzw. Systembereich ohne vollen Kachel-Kontrast) | Alex entschied sich in FP1 ausdrücklich für eine kontrastreiche Kachel `Medienbibliothek` und für Variante K2 (Konvertierung unten in Kachel 2 integriert). |
| **Scan-Trigger „Jetzt prüfen“ auf der Startseite** | FP1/Antwort 5 der Synthese: nur Verweis via `Bibliothek pflegen öffnen →`; NAS-Scan im Request-Pfad verboten ([advocatus], `marktrecherche.md`). |
| **Gamification/animierte Ringe/Farb-Kacheln/Heatmap/Parallax/Sparkline-Trend** | [scout] selbst als „zu aufwendig/außerhalb #101“ klassifiziert; Trend bräuchte Backend-Zeitreihe. |
| **Rettung von `#backup-target-*`, `#hero-streamfab-badge`, `#hero-nas-badge`** | [scout] kompensationslos ok: Backup-Ziele in Settings, Importquellen im Header (`#streamfab-badge` bleibt), NAS-Ampel Header + Kachel 2 Zeile 2. |
| **`data-testid`-Hooks, localStorage-Sitzungslogik, `content-visibility`** | [scout]-Ideen #4/#5/#7 — nicht übernommen: kein direkter Nutzen im bestehenden Test-/Browser-Setup, unnötige Komplexität (Minimalismus-Regel). |
| **Issue-Detail-Liste in Kachel 2** | Nur Summary-Zähler + Sprung in die Pflegeansicht; Details sind #17-Terrain ([produktberater] Warnung vor Ballast). |

## Dissens- und Bedenkendokumentation (Pflicht)

### Aus der Beratungsrunde (via `synthese.md`, durch FP1 aufgelöst)
1. **Quarantäne-Mitnahme** — [scout] wollte read-only Zeile aus `/api/system/trash/stats`; [produktberater]/[advocatus] dagegen (Scope #45). **Auflösung:** nicht in #101 (Alex FP1: „Go für den Rest“ ohne Quarantäne-Option; dokumentiert unter §4).
2. **`<details>` vs. Button-Pattern** — [grafiker]/[scout] für natives `<details>`; [advocatus] warnte vor jsdom-Limits. **Auflösung:** natives `<details>`; Tests asserten nur Präsenz/Zustand via `open`/`hasAttribute("open")`, nie Klick-Toggle (E2-AK5; Mock-DOM-Grenze als offenes Risiko übernommen).
3. **Layout A/B/C** — Rollen praefierten A; [advocatus] sah C als größten Regressionsradius. **Auflösung:** Alex entschied A/K2 (bindend).
4. **Header/Docker-Dopplung** — [grafiker] klare Zuständigkeit, [scout] Docker-Hinweis im Hauptbereich, [advocatus] Warnung vor Dopplung/Lücke. **Auflösung:** Header = Ampel (auch Docker, `#nas-status-container` sichtbar, `#btn-connect-nas` versteckt), Kachel 2 = Detail + `#hero-nas-connection-info`; `#hero-nas-badge` entfällt. [advocatus] Resteinwand „Offline-Badge ohne Connect-Button“ bewusst hingenommen: Mount-Aktion ist in Docker per Design nicht bedienbar; Hilfe bleibt über die Info-Zeile und Settings erreichbar.
5. **XSS als Blocker vs. Mitnahme** — [advocatus] verlangte Grundsatzentscheidung vor Umsetzung. **Auflösung:** Alex mit „Go für den Rest“ → flächendeckend `textContent`/DOM-API (ADR-03).

### Aus der Briefing-Runde (2026-11-30)
6. **advocatus `VERDICT: REVISE`** gegen den ersten Briefing-Entwurf — zwei harte Umsetzungspunkte: (1) fehlende Null-Guards im `updateHomepageData`-NAS-Block (Z. 10336–10358) würden beim Kachel-2-Umzug den 6-s-`loadStatus`-Pad killen; (2) `renderQueue`-Hook muss Edge- statt Level-Trigger sein (sonst `/api/stats`-Herd alle 2 s). **Auflösung:** beide als Pflicht in E1-AK9, E2-AK4, ADR-04 und E1/E2-Abbruchkriterien übernommen — damit ist der Review-Punkt abgearbeitet, nicht zurückgewiesen.
7. **820-px-Lesebreite vs. volle Kachelbreite** — [grafiker] schlug `max-width: 820px` vor; FP1 sagt „volle Breite der Detail-Ansicht“. **Auflösung:** FP1 gewinnt (keine künstliche Max-Breite); [grafiker] Typo-/Abstands-/Haarlinien-Spezifikation (clamp-Größen, 8-px-Raster, 24-px-Kachelfuge, `tabular-nums` global in Kachel 2) wird übernommen.
8. **Balken: natives `<progress>` vs. CSS-Custom-Property** — [grafiker] riet wegen Cross-Browser-Dark-Theme-Rendering vom `<progress>` ab. **Auflösung:** CSS-Balken (`--fill-pct` + `role="progressbar"` mit `aria-valuenow/-min/-max`) als Entscheidung, natives `<progress>` bleibt zulässige Alternative des Workers (Auftrag ließ beide offen); Schwellenfarben 75/90 identisch.
9. **Frische-Bewertung (Schwellwert „veraltet“)** — [produktberater] wollte vorab eine Alex-Entscheidung (>7 d gelb / >30 d rot), sonst baue der Worker willkürlich. **Auflösung im Plan:** #101 zeigt **nur** die relative Zeit („Zuletzt geprüft vor …“) ohne Veraltet-Färbung — das ist die minimale, ehrliche Variante im FP1-Rahmen; die Schwellwert-Frage bleibt als **offene Entscheidung** in `ALEX_ZUSAMMENFASSUNG.md` (Default: keine Färbung, späterer Ausbau → ROADMAP). Ebenso normiert: [grafiker] schrieb `status==="scanning"` — das verifizierte Schema kennt nur `"running"`; der Plan nutzt durchgängig `"running"`.
10. **`ignored_count`** — [produktberater] „rauslassen“, Auftrag/FP1-Text sagt „optional (+N ignoriert) bei `ignored_count > 0`“. **Auflösung:** übernommen als dezenter Mute-Text in Zeile 1 (E2-AK3), kein eigener Block.
11. **Scout-Feinschliff** — [scout] 10 Hebel; übernommen: relativer Zeit-Helfer `Intl.RelativeTimeFormat('de-DE')`, aria-live nur bei Zustandswechsel, `:focus-visible` am Summary, CSS-Chevron-Rotation via `details[open]`, `tabular-nums` + feste Zahlenbreiten, optionale Balken-Segmentierung genutzt/genutzt. Nicht übernommen (Begründung §4): `data-testid`, localStorage-Logik, `content-visibility`, Titel-Tooltips mit Poll-Altersangabe (würde neue Frische-Rate-Logik erzwingen, die ADR-04 widerspricht).
12. **Offene Risiken (bleiben nach Umsetzung bestehen, dokumentiert):** Health-Cache kann stale sein (mild durch Frische-Zeit, E2-AK3); Header-Ampel (`nas_status`) und Kachel-2-Zeile stammen aus verschiedenen Quellen → bei Lauflängen-Fall möglichem Kurz-Widerspruch ist `nas_status` autoritativ (ADR-02); Layout-/Kontrast-Effekte von Header-Fix und `color-mix` sind in Mock-DOM nicht prüfbar → Browser-Probe E1-AK7/E2-AK8 zwingend; exakte `--text-muted`/`--border-light`-Werte der beiden weiteren dunklen Themes sind vor Merge visuell zu bestätigen ([grafiker] Hinweis); [advocatus] CORS/Rate-Limiting bewusst nicht angefasst (lokale Ein-User-App, keine neuen Endpunkte).

## 5. Quellen, Referenzen & Lizenzen

- **Referenz-Apps (nur Inspiration/Pattern, keine Kopiervorlage; Details in `marktrecherche.md`):** Sonarr v4/Radarr v4 (flache Speicherzeilen, Health-Kompaktheit), Beszel + Cockpit (Haarlinien-Sektionen statt Card-Soup, Schwellenfarben), Immich (Inline-Stat-Strip statt Kartenroster), Tdarr (Negativreferenz: dominante Transcoding-Charts), Linear/Apple System Settings (eine Arbeitsfläche, ein Primär-CTA, tabular-nums). Keine Assets/Screenshots übernommen; Mobbin war nicht nutzbar (Paid-Plan) → null Mobbin-Screens.
- **`modern-web-guidance`:** natives `<details>` (kein Button/Link im Summary, Chevron bei `list-style:none`, Test via `open`-Attribut), `color-mix` nur `in oklab` + Fallback-Deklaration davor (Chromium-Bug 565837690), scrollbare Tabellen-Wrapper mit `tabindex="0"`/`role="region"`/`aria-labelledby` + sticky `thead`, „Farbe ist Status nicht Dekoration“ (WCAG 1.4.1/1.4.3/1.4.11).
- **Interne Grundlagen:** `docs/frontend-trust-redesign-audit.md`, `ROADMAP.md` (#101, #45, #17, #71, #99-Verträge), `docs/sessions/2026-11-30-startseite-101/` (Beratung + Briefing-Rohoutputs), verifizierter Code-Stand (index.html Z. 283–666/2354, style.css Z. 242–2884, app.js Z. 1–12/6696–6879/10252–10534, film_wizard.js Z. 1–6, nas_api.py Z. 595, health.py Z. 55–68, transfers.py Z. 170–214).
- **Third-Party-Code/Assets:** **0 neue Abhängigkeiten**, keine neuen Frameworks/Pakete/Icons/Fonts/Screenshots. Bestehende Inline-Lucide-SVGs (ISC-Lizenz) bleiben unverändert im Einsatz. Keine unklaren Lizenzen im Scope; keine Auth-/Krypto-/Secret-/Deserialisierungs-Neuzugänge.
