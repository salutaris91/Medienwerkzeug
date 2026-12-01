# Rohoutput advocatus — Startseite #101 (Briefing-Runde)

> Session `2026-11-30-startseite-101`, Modus `briefing`, 2026-11-30. Ungekürzter Rohoutput der Briefing-Ausarbeitung (getrennt von der Beratungsrunde in `advocatus.md`). Grundlage: verifiziertes Faktenpaket + FP1-Entscheidungen von Alex; nur gezieltes punktuelles Nachlesen, kein Repo-Crawling.

---

# Advocatus-Briefing-Prüfung — Startseite #101 (E1/E2)

Vorbemerkung: FP1 (Option A/Variante K2, 2 Etappen) ist bindend und wird nicht diskutiert. Geprüft werden nur Bruchstellen der Umsetzung. Gezielt nachgelesen: `app.js` 6700–6889, 10240–10389, 5370–5449, 640–659, 9190–9219; `renderQueue`-Aufrufer per grep.

## 1. Bruchstellen-Ranking (still brechend)

1. **`heroConnectBtn.style.display` ohne Null-Guard (kritisch).** Der Writer-Block 10336–10348 prüft `nasInfoContainer && nasInfoMsg`, nicht aber `heroConnectBtn`/`heroRefreshBtn` — 10345/10346/10357/10358 greifen direkt auf `.style`/`.textContent` zu. Wird in E2 `#btn-hero-connect-nas`/`#btn-hero-refresh-nas` entfernt oder umbenannt, wirft `updateHomepageData` einen TypeError → `loadStatus` bricht komplett ab → der 6s-Status-Refresh stirbt. Das ist der schärfste Bruchpunkt der ganzen Kette.
2. **`cardHeroLibrary`-Listener (2009) vs. ID-Rename in E2.** Wird die Kachel-ID zu `#card-media-library` umbenannt, aber der Listener/`openLibraryView()` (1982–2011) fragt weiter `cardHeroLibrary` ab, klickt die Kachel still ins Leere — kein Fehler, nur tote UI. Doppel-Binding droht, wenn beide IDs im DOM landen.
3. **`renderQueue`-Hook = Level- statt Edge-Trigger.** `renderQueue` läuft bei jedem 2s-`pollQueue` (9201) und ist zudem `globalThis`-exportiert (12599). Ein naiver „bei Queue-Abschluss `loadDashboard()`"-Hook feuert potenziell alle 2 s → `/api/stats`-Thundering-Herd. Muss Übergang `active→idle` erkennen (nächster Abschnitt 3).
4. **Regex-Tests gegen Rohstring.** `inbox_comfort_e3.test.js` erzwingt exakt `class="btn btn-secondary btn-xs" id="btn-paths-clean-trigger"` + `Inbox &amp; Outbox aufräumen…`. E1 entfernt `#dashboard-queue-compact` (456–462) in unmittelbarer Nähe; jede versehentliche Umformatierung/Klassenänderung am Clean-Trigger bricht den Regex-Match, obwohl das Element gar nicht Ziel der Änderung ist.
5. **`?v=`-Asynchronität über 3 Dateien.** `cache_busting.test.js` prüft nur `index.html` gegen die **12** `app.js`-Importe (+ `utilities.css` nichtleer). `film_wizard.js` (3 Imports `?v=131`) und `style.css` (Z.9) sind **nicht** durch den Test abgedeckt → vergessener Bump = still veralteter Cache in film_wizard/style.
6. **Mock-DOM vs. `<details>`/`sticky`.** Mock-DOM simuliert kein `<details>`-Toggle (kein Klick → `open`). E2 darf nur Inhalt/Präsenz asserten, keine Interaktion. `sticky thead` und Flex-Header-Layout lassen sich in Mock-DOM gar nicht verifizieren → manueller Browser-Probe zwingend.
7. **Doppel-Anzeige/Duplikat-IDs.** `loadDashboard` schreibt `#dashboard-history-tbody` (6707). Zieht E2 die Tabelle in Kachel 2, darf dieselbe ID nicht zusätzlich in `#card-conversion-stats` (618) verbleiben.

## 2. XSS-Umbau (4 + 2 Stellen)

**Zwingend textContent/DOM-API:**
1. 6771 `data.nas.error` (`detailText.innerHTML`) — direkt backend-gesteuert.
2. 6822–6835 Bar-Tooltip `item.codec`/`item.quality` (`col.innerHTML`).
3. 6860–6867 Tabellenzeile `item.codec.toUpperCase()`/`item.quality` (`tr.innerHTML`).
4. 6876 `error.message` (catch).

**Indirekt/innerHTML mit Formatierung:**
5. 6747 SMB-Zweig, 6. 6765 Normal-Zweig — statische Strings + `formatBytes`, niedriges Risiko, aber innerHTML; beim Umbau gleich mitnehmen.

**Regressionstest-Idee:** `/api/stats`-Fetch stubben mit einem History-Item `codec: '<img src=x onerror="alert(1)">'`, `loadDashboard()` aufrufen, dann asserten, dass **kein** `<img>`-Element existiert und die Zelle `textContent === '<img src=x onerror…>'` literal enthält. Das erzwingt DOM-API.

**Restrisiko:** `item.codec.toUpperCase()` (6862) wirft bei `undefined` → TypeError, wird vom äußeren `try/catch` (6873) gefangen und ersetzt die **gesamte** Tabelle durch eine Fehlerzeile. Ein einziger kaputter History-Datensatz löscht also Chart + Tabelle. Beim Umbau defensiv zugreifen (`(item.codec||'').toUpperCase()`, `item.ratio`/`item.size_in`/`item.size_out` auf `NaN`/`0` absichern).

## 3. Polling-Entwirrung

**Beobachtbare Verhaltensänderung:** Dashboard-Zahlen (NAS-Belegung, Savings, History) waren faktisch schon tot (6s-`fetchStats` schrieb auf tote Knoten). Sie wurden nur bei init (565) und `goHome` (1835) aktualisiert. Nach E1 kommen sie zusätzlich bei Queue-Abschluss. „Zahlen bleiben länger stehen" ist **kein** Rückschritt — die Frische-Anzeige (Badges, Ordner-Größen) bleibt via `loadStatus`/`updateHomepageData` (6 s) unverändert frisch.

**Regressionsloch:** `outbox_bytes`/`outbox_size_gb` (10270/10287) werden von `updateHomepageData` getrieben, nicht von `loadDashboard`. Der Queue-Abschluss darf diese Pfade nicht abklemmen; der 6s-`loadStatus` zieht Outbox-Größen ohnehin ≤6 s nach.

**Exakter Trigger:** Vorzustand `prevActive` halten; in `renderQueue` (nicht pro `pollQueue`-Aufruf) `hasActive = jobs.some(isQueueJobActive)` berechnen; nur bei `prevActive===true && hasActive===false` genau **einmal** `loadDashboard()` + `loadHomeLibrarySummary()` aufrufen, per Re-Entry-Guard/Flag. Initial (`prevActive` undefined) **nicht** als Abschluss werten. `loadDashboard` bleibt ereignisgesteuert — kein Rückfall auf 6s-Intervall, sonst Doppelfetch mit dem entfernten `fetchStats`.

## 4. Docker-Ampel & Header

- **Z.2874-Entfernung:** In Docker wird `#nas-status-container` sichtbar → Badge zeigt dann z. B. „Offline"/„Verbunden" aus `nas_status`, während `#btn-connect-nas` (2875) weiter versteckt bleibt. Das ist inkonsistent: Ein „Offline"-Badge ohne Connect-Button signalisiert Handlungsbedarf, der im Docker-Runtime nicht bedienbar ist. Auch `#hero-nas-connection-info` zeigt in Docker „Mount nicht erlaubt" — drei Stellen, drei Aussagen.
- **Markup-Fix (fehlendes Opening `status-indicators`):** Flex-Container-Reparatur kann Reflow im Header auslösen (Gap/Alignment). Mock-DOM testet kein Layout.
- **Doppel-Anzeige:** Header-Badge + E2-Kachel-2-NAS-Zeile zeigen dieselbe Info, aber aus unterschiedlichen Quellen (`nas_status` vs. `health-status`-Summary, letztere **gecacht**) → potenziell widersprüchliche Zustände. Muss definiert werden, welche Quelle autoritativ ist.
- **Browser-Probe-Test:** muss mindestens leisten: (a) mit `runtime-docker`-Klasse ist `#nas-status-container` **nicht** `display:none`, (b) `#btn-connect-nas` bleibt versteckt, (c) Header-Zeile bricht nicht um/überläuft nicht (manuell, kein Unit-Test möglich).

## 5. Theme-Fixes

- **Kontrast:** Outbox-„neutral" (`.status-badge.neutral` 350) — jede Farbänderung muss gegen light/dark/apple-black separat geprüft werden; Danger-Rot auf dunklem Hintergrund ist der übliche Kipppunkt.
- **`color-mix`-Fallback:** Reihenfolge muss sein: **zuerst** plain-Color-Deklaration, **dann** `color-mix(...)` — sonst rendert älteres Safari ohne `color-mix` gar nichts (unsichtbarer Badge-Text).
- **`backdrop-filter`-Glass:** `.card::before`-Spotlight (457–473) + hover-TranslateY (487–491, Override 493–511). Wird das Theme auf transluzente Karten + `backdrop-filter` umgestellt, ohne solide Hintergrund-Fallback-Deklaration **vor** dem Filter, wird Text auf transparentem Grund unlesbar (Firefox ohne Flag, alte Safari).

## 6. Abbruch- & Akzeptanzkriterien

**E1 — Abbruch:** (a) `cache_busting`- oder `inbox_comfort_e3`-Regex bricht ohne behebbare Ursache; (b) Queue-Abschluss-Trigger verursacht ≥2 `/api/stats`-Fetches pro 2s-Zyklus (Herd); (c) XSS-Test lässt sich nicht deterministisch grün bekommen (Datenpfad nicht sauber abtrennbar).
**E1 — Akzeptanz:** (a) 4+2 innerHTML-Stellen → DOM-API, XSS-Payload rendert als Literaltext; (b) `?v=132` synchron in index.html (1) + app.js (12) + film_wizard.js (3) + style.css; (c) toter `fetchStats`/`/api/stats`-Block entfernt, `loadDashboard` nur init/goHome/Queue-Abschluss; (d) `#dashboard-queue-compact`/`#backup-target-*`/tote `#hero-*`-Schreiber entfernt, ohne `#view-empty`/`#card-smart-inbox`-IDs anzutasten; (e) kein Regressionstest referenziert entfernte IDs.

**E2 — Abbruch:** (a) ID-Rename bricht `cardHeroLibrary`/`btnHomeOpenLibrary`-Listener unauflösbar; (b) `#btn-hero-connect-nas`-Umzug erzeugt TypeError in `updateHomepageData`; (c) Doppel-IDs für `#dashboard-history-tbody`.
**E2 — Akzeptanz:** (a) health-status-Bestandszahlen mit erkennbarer Frische (gecacht → Stale-Hinweis); (b) flache NAS-Zeile konsistent mit Header-Badge (keine widersprüchlichen Zustände); (c) `.btn-secondary` auf `#btn-home-open-library`, alter `.btn-primary` entfernt; (d) `<details>`-Inhalt im Mock-DOM assertbar (Präsenz, nicht Toggle); (e) `?v=133` synchron.

## 7. Offene Risiken (fürs Briefing dokumentieren)

- **`#hero-nas-connection-info`-Umzug bricht nichts, solange IDs erhalten bleiben:** Die Writer (10336–10339) und Listener (5385/5431) fragen per `getElementById`, also **nur Mount-Point-Verschiebung**. Bruch entsteht **nur**, wenn `#btn-hero-connect-nas`/`#btn-hero-refresh-nas` entfernt/umbenannt werden → dann wirft 10345/10346 (ungeguardt) und killt `loadStatus`. Briefing muss explizit festschreiben: IDs bleiben, Buttons ziehen mit, oder Writer-Block wird auf Null-Safety umgestellt.
- **`renderDependencyStatus()` 6696–6703** verwaister `#hero-streamfab-badge`-Schreiber: Entfernung unkritisch, sofern kein Test referenziert (verifiziert: keiner).
- **health-status-Caching:** Kachel-2-Zahlen (movies/series/episodes) können stale sein — Frische-/Zeitstempel-Anzeige einplanen.
- **Duplikat-IDs bei Chart/Tabelle** zwischen `#card-conversion-stats` und Kachel 2.
- **`openLibraryView()`-Doppel-Binding** bei ID-Rename (`cardHeroLibrary` 2009).
- **Testabdeckungslücke `film_wizard.js`/`style.css`** im `cache_busting`-Test (nur app.js geprüft) — beim `?v`-Bump nicht auf den Test verlassen.

**VERDICT: REVISE** — nicht wegen der FP1-Entscheidung, sondern wegen zwei konkreter Umsetzungs-Härten, die vor dem Go im Briefing fixiert werden müssen: (1) Null-Guard-Pflicht im `updateHomepageData`-NAS-Block vor jedem ID-Umzug (Abschnitt 1.1/7), (2) exakter Edge-Trigger statt Level-Trigger am `renderQueue`-Hook (Abschnitt 3).
