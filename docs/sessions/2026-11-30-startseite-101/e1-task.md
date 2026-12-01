# Aufgabe Etappe E1 — Reparieren, entschärfen & DOM-Sicherheit (`ROADMAP #101`)

Setze **Etappe E1** aus `docs/sessions/2026-11-30-startseite-101/briefing.md` (Freigabe Alex am `2026-12-01`: `"ja go"`) vollständig, präzise und strikt innerhalb der `Erlaubte Dateien` von **E1** um (`E1-AK1` bis `E1-AK9`, `ADR-03` bis `ADR-06`).

**Erlaubte Dateien in E1 (keine anderen Dateien anfassen!):**
`gui/static/index.html`, `gui/static/style.css`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `tests/frontend/homepage_hygiene_e1.test.js`, `tests/frontend/cache_busting.test.js`

---

## Verbindliche Umsetzungsschritte (E1)

### 1. Header-Markup & tote Startseiten-Blöcke in `gui/static/index.html` (`E1-AK3`, `E1-AK5`)
- **Header (`index.html` Z. 283–309):** Unmittelbar nach dem schließenden `</div>` von `.header-logo` (vor `<button ... id="header-queue-btn">`) das fehlende öffnende `<div class="status-indicators">` ergänzen, sodass es exakt mit dem bestehenden schließenden `</div>` vor `</header>` balanciert ist und `.app-header` genau zwei direkte Kinder (`.header-logo` und `.status-indicators`) besitzt.
- **Tote / doppelte Blöcke in `#view-empty` entfernen:**
  1. `#dashboard-queue-compact` (inkl. `#queue-compact-spinner`, `#queue-compact-status-text`, `#btn-queue-compact-open`, Z. 455–462) aus `#card-smart-inbox` ersatzlos entfernen. **ACHTUNG:** Den unmittelbar darüber liegenden `#card-smart-inbox`-Inhalt — insbesondere `#btn-paths-clean-trigger` (`class="btn btn-secondary btn-xs" id="btn-paths-clean-trigger"` mit Text `Inbox &amp; Outbox aufräumen…`), `.workspace-paths-compact`, `.workspace-path-row`, `.workspace-path-label`, `.workspace-path-value`, `.workspace-path-size`, `#inbox-path-display`, `#outbox-path-display`, `#inbox-size-display`, `#outbox-size-display`, `#btn-open-inbox`, `#btn-open-outbox`, `#smart-inbox-group-banner`, `#smart-inbox-filter-bar`, `#smart-inbox-sort-bar`, `#smart-inbox-bulk-actions`, `#smart-inbox-list` — **keinesfalls verändern oder umformatieren** (`tests/frontend/inbox_comfort_e3.test.js` Z. 521–528)!
  2. In `#card-storage-import-sources` (Z. 516–553):
     - Die unverdrahtete Cloud-Box `#backup-target-title`, `#backup-target-status`, `#backup-target-desc`, `#backup-target-capacity-row`, `#backup-target-progress`, `#backup-target-usage-text` (Z. 540–552) ersatzlos entfernen.
     - Die doppelten Verbindungs-Badges `#hero-nas-badge` und `#hero-streamfab-badge` (`.connection-status-row`, Z. 521–530) entfernen, **aber `#hero-nas-connection-info` samt `#hero-nas-info-message`, `#btn-hero-connect-nas` und `#btn-hero-refresh-nas` (Z. 531–537) mit identischen IDs im DOM behalten** (zieht erst in E2 in die neue Kachel `Medienbibliothek` um!).
- **Noch NICHT in E1 vorziehen:** Die Karten `#card-media-library-stats`, `#card-storage-import-sources`, `#card-conversion-stats`, `#card-library-health-state` und der neue Seitenkopf `Dein Medienwerkzeug` werden erst in **Etappe E2** zu `#card-media-library` umgebaut!

### 2. Docker-Ampel & Theme-/Hover-Ent-KI-fizierung in `gui/static/style.css` (`E1-AK6`, `E1-AK7`)
- **Docker-Header-Ampel (`style.css` Z. 2872–2885):** `body.runtime-docker #nas-status-container,` aus der `display: none !important;`-Selektorliste entfernen; `body.runtime-docker #btn-connect-nas,` bleibt zwingend in der Liste erhalten!
- **Theme-konsistenter `.app-header` (`style.css` Z. 242–254):** Das hartcodierte `background: rgba(15, 23, 42, 0.8);` ersetzen durch:
  ```css
  background: var(--bg-surface);
  background: color-mix(in oklab, var(--bg-surface) 88%, transparent);
  ```
  (Solider Fallback zwingend **vor** `color-mix`, und ausschließlich `in oklab`, **niemals** `in oklch`!)
- **`.status-badge.neutral`-Kontrast (`style.css` Z. 350–353) & `.status-item` (`Z. 309–317`):** Statt hartcodiertem dunklem `background: rgba(0, 0, 0, 0.2);` auf `.status-item` eine theme-taugliche Fläche (z. B. `background: var(--bg-card);` bzw. in `superfood-light` helle Fläche) nutzen und sicherstellen, dass `.status-badge.neutral` in allen 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`) klaren Textkontrast (≥ 4,5:1) erreicht (in `apple-black` z. B. `#a1a1a6` statt zu dunklem Grau, falls nötig).
- **`apple-black` `.btn-primary` & globaler `.btn-primary:hover` (`style.css` Z. 144, Z. 602–612):**
  - In `body.theme-apple-black` darf `.btn-primary` keinen Weiß-auf-Weiß-Verlauf (`#ffffff -> #0071e3`) unter weißer Schrift zeigen → `body.theme-apple-black .btn-primary` nutzt `background: var(--accent); color: #ffffff;` (bzw. sauber lesbaren Blauton).
  - In `.btn-primary:hover` (Z. 609–612) den hartcodierten Pink-Violett-KI-Gradienten (`#f472b6`, `#a78bfa` und `rgba(236, 72, 153, 0.4)`) vollständig entfernen und durch theme-konsistentes Hover-Styling (`background: var(--accent-hover, var(--accent));` + optional `color-mix(in oklab, var(--accent) 88%, black)` und `box-shadow: 0 4px 16px var(--accent-glow);`) ersetzen.
- **Kein 800-px-Spotlight & kein Hüpfen auf statischen `.card`-Containern (`style.css` Z. 457–525, Z. 2917):**
  - `.card::before` und `.card:hover` (`transform: translateY(-2px)`, große Hover-Shadows) dürfen **nicht** mehr global für alle statischen `.card`-Container gelten (auch die themespezifischen `.card::before`/`.card:hover`-Overrides für `apple-black` und `superfood-light` in Z. 475–511 neutralisieren bzw. ausschließlich auf `.interactive-card` begrenzen). Statische `.card`-Elemente bleiben beim Überfahren ruhig an Ort und Stelle (`transform: none`).
  - Unter `@media (prefers-reduced-motion: reduce)` sicherstellen, dass auch `.interactive-card` / `.btn` keine `transform`-Bewegung ausführen.

### 3. Fehlalarm-Fixes, Null-Guards, Polling-Entwirrung & XSS-DOM-Umbau in `gui/static/app.js` (`E1-AK1` bis `E1-AK4`, `E1-AK9`)
- **Outbox-Fehlalarm & `metrics_loading`-Warnbanner (`updateHomepageData`, `app.js` Z. 10266–10309):**
  - Bei `rawOutboxBytes > 0`: Nicht mehr pauschal `var(--danger)` setzen! Vergleiche `rawOutboxBytes` (bzw. `statusData.outbox_size_gb || (rawOutboxBytes / (1024 ** 3))`) gegen `threshOutbox` (`parseFloat(document.getElementById("set-monitor-outbox-gb")?.value) || 50.0`): Unterhalb oder gleich `threshOutbox` bekommt `outboxSizeDisplay` `var(--text-muted)` und neutralen Text `Größe: ${formatBytes(rawOutboxBytes)}` (bei `0`: `Größe: ${formatBytes(0)} (leer)`); erst **oberhalb** von `threshOutbox` Warnfarbe (`var(--warning)` oder `var(--danger)`).
  - Wenn `statusData.metrics_loading === true`: `#folder-size-warning` **versteckt lassen** (`warningBanner.classList.add("hidden")`, `warningText.textContent = ""` — kein rotes Warnbanner für reinen Hintergrund-Ladezustand!). Auch bei echten `warnings.length > 0` die Zeilen sicher per DOM (`createElement("div")` / `textContent`) statt `innerHTML` rendern.
- **Null-Guards & Bereinigung toter Schreiber (`app.js` Z. 6696–6703 & Z. 10313–10538):**
  - `heroNasBadge` (`#hero-nas-badge`, Z. 10314–10333) und `sfBadge` (`#hero-streamfab-badge`, Z. 10454–10463) sowie in `renderDependencyStatus()` den `heroSfBadge`-Block (Z. 6696–6703) entfernen.
  - Im `#hero-nas-connection-info`-Block (`Z. 10336–10451`) sämtliche Zugriffe auf `heroConnectBtn` und `heroRefreshBtn` strikt mit Null-Guards (`if (heroConnectBtn) ...`, `if (heroRefreshBtn) ...`) absichern und `nasInfoMsg` für dynamische Werte (`details.reachable_ip` etc.) ohne unescapte `innerHTML`-Interpolation befüllen (statisches SVG + `span.textContent` ist sauber). Zudem: Wenn `details.status === "connected"`, `nasInfoContainer.style.display = "none"` setzen (oder ruhig halten), sodass im gesunden Zustand kein unnötiger Doppelblock stört; bei allen Nicht-`connected`-Zuständen (`!details.enabled`, `!details.has_root`, `connected_but_no_library_paths`, `available_not_mounted`, `offline`) `nasInfoContainer.style.display = "block"` wie bisher!
  - In `updateHomepageData()` (Z. 10469–10534) den kompletten wiederkehrenden `statsFetchPromise` / `fetchStats()`-Block und alle Zugriffe auf `#hero-nas-progress`, `#hero-nas-usage-text`, `#hero-storage-label`, `#hero-saved-space`, `#hero-converted-files-text` entfernen! `updateHomepageData()` ruft nur noch `initSmartInboxRefreshControls()` und `await refreshSmartInbox({ force: false })` auf. *(Hinweis: Den Import `fetchStats` in Z. 6 darfst du behalten oder sauber nutzen, falls `loadDashboard` ihn nutzt — prüfe, dass kein Lint/Test bricht.)*
- **Queue-Abschluss-Edge-Trigger in `renderQueue` (`app.js` um Z. 9278–9345, `E1-AK9`):**
  - Halte eine Modul-Statusvariable `let prevQueueHadActiveJobs = undefined;` (und ein Re-Entry-/In-Flight-Flag `let queueCompletionRefreshInFlight = false;`).
  - Berechne in `renderQueue(jobs)` `const hasActive = currentQueueJobs.some(j => j && isQueueJobActive(j.status));`.
  - Nur beim echten Übergang `prevQueueHadActiveJobs === true && hasActive === false` (niemals beim allerersten Aufruf mit `prevQueueHadActiveJobs === undefined`, niemals bei `false -> false` oder `true -> true`!) genau einmal asynchron `loadDashboard()` auslösen (mit `typeof loadDashboard === "function"`-Guard und `.finally(() => { queueCompletionRefreshInFlight = false; })`, Fehler still abgefangen, damit bestehende Queue-Tests mit Minimal-Mocks niemals brechen). Danach `prevQueueHadActiveJobs = hasActive;` aktualisieren.
- **Vollständiger Umbau von `loadDashboard()` auf `textContent` / DOM-API (`app.js` Z. 6706–6879, `E1-AK2`):**
  - Defensiver Früh-Ausstieg falls `!data || typeof data !== "object"`. Defensiver Zugriff auf `const nas = data.nas || {};`, `const stats = data.stats || {};`, `const history = Array.isArray(data.history) ? data.history : [];`.
  - **Null `innerHTML` mit dynamischen Daten in ganz `loadDashboard()`!** Alle 6 bisherigen `innerHTML`-Stellen (Ladezeile Z. 6709, SMB-Zweig Z. 6747, Normal-Zweig Z. 6765, NAS-Fehler Z. 6771 `nas.error`, leerer Chart Z. 6804, Bar-Spalte + Tooltip Z. 6822–6835 mit `item.codec` / `item.quality`, leere Tabelle Z. 6846, Tabellenzeile Z. 6860–6867 mit `item.codec` / `item.quality`, Catch-Zeile Z. 6876 mit `error.message`) komplett durch `document.createElement(...)` + `.textContent` ersetzen!
  - Einzelne History-Einträge defensiv lesen: `const codecStr = String(item?.codec || "hevc");`, `const qualityStr = String(item?.quality ?? "Unbekannt");`, `const sizeIn = Number(item?.size_in) || 0;`, `const sizeOut = Number(item?.size_out) || 0;`, `const ratioVal = Number.isFinite(Number(item?.ratio)) ? Number(item.ratio) : (sizeIn > 0 ? sizeOut / sizeIn : 0);`, damit ein unvollständiger History-Eintrag niemals die gesamte Tabelle per TypeError löscht.

### 4. Synchrones 3-Datei-Cache-Busting (`?v=132`) & Tests (`E1-AK8`)
- Erhöhe `?v=131` synchron auf **`?v=132`** in:
  1. `gui/static/index.html` (`style.css?v=132` Z. 9 und `app.js?v=132` Z. 2354),
  2. `gui/static/app.js` (alle 12 `./js/...?v=132`-Imports in Z. 1–12),
  3. `gui/static/js/film_wizard.js` (alle 3 `./...?v=132`-Imports in Z. 1–6 — sonst nichts an `film_wizard.js` ändern!).
- Erweitere `tests/frontend/cache_busting.test.js` (ohne bestehende Tests zu schwächen), sodass zusätzlich geprüft wird:
  - Alle `./...`-Imports in `gui/static/js/film_wizard.js` tragen denselben `?v=`-Wert wie `app.js` in `index.html`.
  - `style.css?v=` in `index.html` stimmt mit `app.js?v=` überein.
- Erstelle `tests/frontend/homepage_hygiene_e1.test.js` (kompakt, parametrisiert, `node:test`), das **alle Kriterien `E1-AK1` bis `E1-AK9`** abdeckt (inkl. XSS-Payload `<img src=x onerror="alert(1)">` in `codec`, `quality`, `nas.error` und Netzwerkfehler `error.message`; 6-s-Polling ohne `/api/stats`; Outbox-Neutralität unterhalb Schwelle & verstecktes `#folder-size-warning` bei `metrics_loading: true`; Null-Safety bei fehlendem `btn-hero-connect-nas`; Edge-Trigger `active -> idle` feuert exakt 1× und `undefined -> idle` feuert 0×; Header-`div`-Balance & Docker-CSS-Regel & Theme-/Hover-CSS-Prüfungen).
