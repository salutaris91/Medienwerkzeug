# Aufgabe Etappe E2 — Ruhiges Cockpit: Seitenkopf & Kachel „Medienbibliothek“ in Variante K2 (`ROADMAP #101`)

Setze **Etappe E2** aus `docs/sessions/2026-11-30-startseite-101/briefing.md` (Freigabe Alex am `2026-12-01`: `"ja go"`, graue Frische-Anzeige ohne Veraltet-Färbung) aufbauend auf Etappe E1 vollständig, sauber und strikt innerhalb der `Erlaubte Dateien` von **E2** um (`E2-AK1` bis `E2-AK9`, `ADR-01`, `ADR-02`, `ADR-05`, `ADR-06`).

**Erlaubte Dateien in E2 (keine anderen Dateien anfassen!):**
`gui/static/index.html`, `gui/static/style.css`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `ROADMAP.md`, `tests/frontend/homepage_library_e2.test.js`

---

## Verbindliche Umsetzungsschritte (E2)

### 1. Seitenkopf & neue Kachel 2 `Medienbibliothek` (Variante K2) in `gui/static/index.html` (`E2-AK1`, `E2-AK2`, `E2-AK5`, `E2-AK6`)
- **Ruhiger Seitenkopf als erstes Kind von `#view-empty`:**
  - Direkt am Anfang von `#view-empty` (vor `#folder-size-warning` und `#card-smart-inbox`) ein schlichtes `<header class="home-page-header">` mit `<h2>Dein Medienwerkzeug</h2>` und einer ruhigen einzeiligen `<p class="home-page-subtitle">Neue Medien in der Inbox aufbereiten und den Zustand deiner Medienbibliothek im Blick behalten.</p>` einfügen — **ohne** `.card`, **ohne** Kasten, **ohne** Farbverlauf/Hero-Banner.
- **Kachel 1 `#card-smart-inbox` bleibt 100 % unangetastet** (sämtliche IDs, Klassen und Texte für `inbox_comfort_e3.test.js` & Co. unverändert bewahren!).
- **Altkarten 2–5 (`#card-media-library-stats`, `#card-storage-import-sources`, `#card-conversion-stats`, `#card-library-health-state`) vollständig ersetzen durch genau EINE vollwertige, kontrastreiche Kachel 2 `<section class="card home-library-card" id="card-media-library" aria-labelledby="home-library-heading">`:**
  - **Keine verschachtelten `.card`-Unterelemente** und **keine `rgba(255,255,255,0.01)`/`0.05`-Inline-Styles**! Kachel 2 nutzt denselben `--bg-card`-Kontrast auf `--bg-base` wie Kachel 1, getrennt durch `24–28 px` vertikalen Abstand, und gliedert ihr Inneres rein über `1px`-Haarlinien (`border-top: 1px solid var(--border-glass)`):
  - **Kachel-Kopf (`.home-library-header`):**
    - Links: `<h3 id="home-library-heading">Medienbibliothek</h3>`, daneben das Status-Badge `<span class="status-badge neutral" id="home-library-health-badge" aria-live="polite">Noch nicht geprüft</span>` und die ruhige graue Frische-Angabe `<span class="home-library-freshness" id="home-library-freshness"></span>` (immer ruhig in `var(--text-muted)`, **keine** Gelb-/Rot-Alterungsfärbung!).
    - Rechts: `<button class="btn btn-secondary btn-sm" id="btn-home-open-library" type="button">Bibliothek pflegen öffnen →</button>` (Sekundär-Stil `btn-secondary`, **kein** `btn-primary`!).
  - **Zeile 1 — Erfasster Bestand (`.home-library-row`):**
    - Links Label `Erfasster Bestand`, rechts `#home-library-counts` (`tabular-nums`):
      - Wenn gecachte Scan-Daten vorliegen (`finished_at` vorhanden bzw. `status !== "idle"` mit Bestand): `<strong>N</strong> Filme · <strong>M</strong> Serien · <strong>K</strong> Episoden` (plus dezent `(X Befunde ignoriert)` falls `ignored_count > 0`) — **ohne** erfundene „Gesamtgröße“.
      - Wenn noch nie geprüft (`status === "idle"` und kein `finished_at`): ehrlicher Text `Noch kein Scan durchgeführt — starte eine erste Prüfung über „Bibliothek pflegen öffnen“.` (keine `0`- oder `–`-Platzhalter!).
  - **Zeile 2 — Bibliotheksspeicher / NAS (`.home-library-row`):**
    - Zeigt **unabhängig vom Health-Scan** die Speicherdaten aus `/api/stats` (`data.nas`):
      - Kopfzeile mit dynamischem Label (`#dashboard-storage-label`, z. B. `NAS-Speicher` / `${nas.name}`), Monospace-Pfad (`#nas-usage-path-text`, `text-overflow: ellipsis`) und Belegungstext (`#nas-usage-detail-text`, z. B. `8,20 TB von 12,00 TB belegt (3,80 TB frei · 68,3 %)` bzw. bei `usage_unreliable`: `3,80 TB frei` und bei Offline/Fehler der Fehlertext).
      - Darunter ein flacher horizontaler Fortschrittsbalken (`6–8 px` hoch, kein 140×140-Donut! z. B. `.home-storage-bar-track` mit `<div id="nas-usage-bar" class="home-storage-bar-fill" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-labelledby="dashboard-storage-label"></div>`, Breite über CSS-Variable `--fill-pct` und Schwellenklasse/-farbe: `< 75 %` `var(--accent)`, `>= 75 %` `var(--warning)`, `>= 90 %` `var(--danger)`).
      - Darunter das umgezogene `#hero-nas-connection-info` (mit identischen IDs `#hero-nas-info-message`, `#btn-hero-connect-nas`, `#btn-hero-refresh-nas`), das **nur** bei `nas_status !== "connected"` sichtbar ist und bei `"connected"` ausgeblendet bleibt!
  - **Zeile 3 / Fußbereich (Variante K2!) — `<details class="home-conversion-details" id="conversion-details">`:**
    - Standardmäßig **geschlossen** (kein `open`-Attribut!).
    - `<summary id="conversion-summary-toggle" class="home-conversion-summary">`: Links sichtbarer Richtungs-Chevron (`.home-conversion-chevron`, rotiert bei `details[open]` um `90deg`) + Titel `Konvertierung & Optimierung`; rechts kompakte Zusammenfassung (`#conversion-summary-metrics`: `Ersparnis: <strong id="stats-saved-space">–</strong> (<span id="stats-saved-percent">–</span>) · <strong id="stats-total-files">0</strong> Dateien · Ø <strong id="stats-average-ratio">–</strong>` bzw. bei `total_files === 0` ein ruhiges `Noch keine Konvertierungen erfasst`). **Wichtig (`modern-web-guidance`):** Niemals `<button>` oder `<a>` innerhalb von `<summary>` verschachteln!
    - Aufgeklappter Body (`.home-conversion-body`):
      - Kompakte Detailzeile `Eingang: <span id="stats-size-in">–</span> → Ausgang: <span id="stats-size-out">–</span> (Reduktion auf <span id="stats-average-ratio-percent">–</span>)`
      - 15-Balken-Verlauf `#dashboard-bar-chart` + Legende
      - Scrollbarer Tabellen-Wrapper `<div class="home-history-table-wrap" tabindex="0" role="region" aria-labelledby="conversion-history-caption">` mit `<table class="files-table"><caption id="conversion-history-caption" class="sr-only">Detailliertes Konvertierungsprotokoll</caption><thead>...</thead><tbody id="dashboard-history-tbody">...</tbody></table>` und `thead th { position: sticky; inset-block-start: 0; background: var(--bg-card); z-index: 1; }`.
      - Sicherstellen, dass keine ID doppelt im DOM vorkommt!

### 2. JS-Datenbindung in `gui/static/app.js` (`E2-AK3`, `E2-AK4`, `E2-AK7`)
- **`loadHomeLibrarySummary()` implementieren (`GET /api/nas/health-status`, rein lesend, niemals Scan starten!):**
  - Summiert defensiv aus `data.media_structure`: `moviesCount = Array.isArray(ms.movies) ? ms.movies.length : 0`, `seriesList = Array.isArray(ms.series) ? ms.series : []`, `seriesCount = seriesList.length`, `episodesCount = seriesList.reduce(...)` über `seasons[].episodes[]`.
  - Setzt Status-Badge (`#home-library-health-badge`) immer mit Symbol + Text (nie Farbe allein):
    - `status === "running"` → `◌ Prüfung läuft…` (`warning` / Akzent-Stil)
    - `status === "idle"` und `!data.finished_at` → `○ Noch nicht geprüft` (`neutral`)
    - `status === "error" || status === "cancelled"` (ohne Befunde bzw. als Hinweis) → `! Letzte Prüfung abgebrochen/fehlgeschlagen` (`warning`/`offline`) + falls `finished_at`/Bestand vorhanden, letzten Bestand anzeigen
    - Sonst (`done` bzw. Cache vorhanden): `totalFindings = (summary.critical || 0) + (summary.warning || 0) + (summary.info || 0)` (bzw. `Array.isArray(data.issues) ? data.issues.length : 0`):
      - `totalFindings === 0` → `✓ Alles in Ordnung` (`online`)
      - `totalFindings > 0` → `● ${totalFindings} ${totalFindings === 1 ? "Befund" : "Befunde"}` (`warning` bzw. `offline` bei `summary.critical > 0`)
  - Frische-Text (`#home-library-freshness`): Wenn `data.finished_at` (> 0) existiert, relativ formatieren (z. B. `Zuletzt geprüft vor 2 Std.` / `vor 12 Min.` / `vor 3 Tagen`, ruhig in `var(--text-muted)` ohne Warnfarbe; `aria-live` nicht im Sekundentakt fluten).
  - Alle DOM-Updates strikt über `textContent` / `document.createElement` (null `innerHTML`!).
- **Aufruf-Orte für `loadHomeLibrarySummary()`:**
  1. Beim initialen App-Start neben `loadDashboard()` (`app.js` um Z. 564),
  2. In `goHome()` neben `loadDashboard()` (`app.js` um Z. 1834),
  3. Im Queue-Abschluss-Edge-Trigger in `renderQueue` neben `loadDashboard()` (`prevQueueHadActiveJobs === true && hasActive === false`),
  - **NIEMALS** im 6-s-`loadStatus()`/`updateHomepageData()`-Intervall!
- **`loadDashboard()` auf den flachen NAS-Speicherbalken (`#nas-usage-bar`) & die K2-Konvertierungs-Summary abstimmen:**
  - Statt `#nas-usage-circle` (`strokeDashoffset`) nun `#nas-usage-bar` (`style.setProperty("--fill-pct", ...)` + `aria-valuenow` + Schwellenklasse `< 75` / `>= 75` / `>= 90`) und `#nas-usage-detail-text` / `#nas-usage-path-text` befüllen.
  - Bei `stats.total_files === 0` in der `<summary>`-Metrikzeile ehrlich `Noch keine Konvertierungen erfasst` anzeigen; bei `total_files > 0` die kompakte Zusammenfassung `Ersparnis: X (-P%) · N Dateien · Ø Rx`.
- **Event-Listener-Hygiene (`app.js` um Z. 2008–2011):** Den toten `cardHeroLibrary`-Lookup entfernen; `#btn-home-open-library` bleibt genau einmal an `openLibraryView` gebunden.

### 3. Styling (`gui/static/style.css`), Cache-Busting (`?v=133`), `ROADMAP.md` & E2-Tests (`E2-AK6`, `E2-AK8`, `E2-AK9`)
- **`style.css`:**
  - `.home-page-header` / `.home-page-subtitle` ruhig gestalten (volle Detail-Breite wie `#card-smart-inbox`, **keine** `max-width: 820px`-Verengung!).
  - `24–28 px` vertikaler Abstand zwischen `#card-smart-inbox` und `#card-media-library`.
  - `#card-media-library` nutzt dieselbe kontrastreiche Kachel-Oberfläche (`var(--bg-card)`, `1px solid var(--border-glass)`, `border-radius: var(--radius-lg)`) wie `#card-smart-inbox`, innen flach durch `1px`-Haarlinien getrennt, `font-variant-numeric: tabular-nums`, Ellipsis auf langen Pfaden, sichtbarer `:focus-visible`-Ring auf `<summary>`, sticky `thead` in `.home-history-table-wrap` und `.sr-only`-Hilfsklasse falls noch nicht vorhanden.
- **Synchrones Cache-Busting auf `?v=133`** in `gui/static/index.html`, `gui/static/app.js` (12 Imports) und `gui/static/js/film_wizard.js` (3 Imports).
- **`ROADMAP.md`:** Abschnitt `## 101.` auf `- [x] **Status:** erledigt (2026-12-01, ...)` aktualisieren und unter `## 99.` die beiden mitbehobenen globalen Theme-Randbefunde (`apple-black` `.btn-primary` & `superfood-light` Topbar-Chip) als erledigt markieren; zurückgestellte Ideen (Bibliotheks-Trend, optionale Veraltet-Schwelle) kurz als Notiz festhalten.
- **`tests/frontend/homepage_library_e2.test.js`:** Kompakte, aussagekräftige Tests für `E2-AK1` bis `E2-AK9` (Seitenkopf, Kachel-2-Struktur ohne Card-in-Card und ohne `rgba(255,255,255,0.01)`, alle 5 Health-Zustände inkl. Erststart ohne Phantom-Nullen und ohne Scan-POST, unabhängige NAS-Speicherzeile + Schwellenfarben + konditionales `#hero-nas-connection-info`, geschlossenes `<details id="conversion-details">` ohne verschachtelte Buttons/Links + barrierefreier Tabellen-Wrapper, kein Health-Fetch im 6-s-Poll, alle bestehenden Tests grün).
