# advocatus — Rückkanal #101 (E1+E2)

> Archiv-Hinweis (Koordination): Ungekürzter Rohoutput des Subagenten `advocatus` aus der Rückkanal-Konsultation vom 2026-12-01. Der erste Lauf brach im Schrittlimit mit einem Zwischenstand ab (F1–F4 + AK-Checks + O1–O5 offen); dieser finale Durchgang (Nachzug O1–O5) ersetzt den Zwischenstand vollständig. Sandbox: ausschließlich Lesegriffe unterhalb `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101`.

## (a) Findings — nach Schwere sortiert

**Kein [kritisch]-Fund.** Die vier priorisierten Prüfschwerpunkte (XSS, Polling/Edge-Trigger, Regressionen, Theme/A11y) ergeben nach Selbstverifikation über Diff + Backend-Vertrag + gezielte Head-Stichproben keinen Merge-Blocker.

**[wichtig] F2 — `setNasInfoMessage` schreibt `innerHTML` mit SVG-Literal: heute nur statische Konstanten, aber als Muster ein latenter XSS-Vektor und eine Test-Deckungslücke.**
- **Beleg:** `app.js` `setNasInfoMessage` (Z. 10656–10666), `iconWrap.innerHTML = svgMarkup;`. Alle drei Aufrufstellen übergeben hartkodierte Lucide-Literale (`x-circle`, `alert-circle`); der verbundene Zustand (`details.status === "connected"`) setzt nur `nasInfoContainer.style.display = "none"`, kein `innerHTML`. `messageText` läuft strikt über `textSpan.textContent`.
- **Begründung:** Aktuell **keine** Dateneinschnürung in `svgMarkup` → nicht ausnutzbar. Aber: Es ist die einzige verbliebene `innerHTML`-Schreibstelle im Berührungsbereich und die einzige, die E1-AK2 **nicht** abdeckt (der Test fordert `innerHtmlWrites.length === 0` nur für `loadDashboard`, nicht für `updateHomepageData`). Jeder künftige Aufrufer, der dynamische Daten in `svgMarkup` schiebt, öffnet XSS erneut. Empfehlung: SVG per `createElementNS` aufbauen oder einen expliziten „nur statische Literale"-Kontrakt plus Test dokumentieren, der `updateHomepageData` auf `innerHTML`-Schreibzugriffe prüft.

**[kosmetisch] F1 — Warmup-Nachzug ist korrekt gekoppelt; keine Dauer-Stuck-Falle im Normalbetrieb (Backend-Atomizität verifiziert). Restrisiko nur bei Metrik-Worker-Ausfall (kein Rückschritt).**
- **Beleg:** `processor.py` Z. 4035–4039 (inbox/outbox unter `METRICS_LOCK`) und Z. 4060–4062 (`nas_info` + `last_updated` **atomar im selben Lock**; `nas_info` wird bei Timeout/fehlendem Ziel auf `{"available": False, "error": "Kein Speicherziel verbunden."}` gesetzt, nie wieder auf `None`). `system_api.py` Z. 371/739 (`metrics_loading = last_updated == 0`), Z. 741–750 (`nas_info is None → "Lade Speicherdaten..."`). Frontend: Flags Z. 6701–6703, Reset-Pfade Z. 6789f/6797f/6817, Warmup-Trigger Z. 10801–10811.
- **Begründung:** Da `last_updated` und `nas_info` unter einem Lock stehen, gilt `metrics_loading == false ⟺ nas_info ≠ None`. Der in Prüfschwerpunkt 2 skizzierte Fall „Warmup-Refresh liefert erneut `Lade Speicherdaten…` und `dashboardWarmupRefreshDone` bleibt `true`" kann **nicht** eintreten: Nach dem ersten Worker-Tick ist `nas_info` dauerhaft nicht-`None`. Einziger offener Pfad: Worker-Thread startet nie (Exception vor Z. 4060) → `last_updated` bleibt 0 → `metrics_loading` bleibt `true` → Kachel zeigt dauerhaft „Speicherplatz wird berechnet…". Das ist **kein Rückschritt** (Alt-Code zeigte bei `metrics_loading` ebenso dauerhaft „…im Hintergrund berechnet…"), aber ein fehlender Selbstheilungs-/Retry-Pfad → dokumentiert als Restrisiko, nicht als Blocker.

**[kosmetisch] F3 — `available_not_mounted`: `escapeHTML`-Entfall ist korrekt; Restschönheitsfehler nur bei `reachable_ip`-Typvergleich.**
- **Beleg:** `app.js` Z. ~10738: `setNasInfoMessage(..., \`NAS erreichbar via ${ipType} (${details.reachable_ip || "unbekannt"}), aber nicht eingehängt.\`)`; der String landet über `textSpan.textContent` → **XSS-sicher**, kein `innerHTML`. E1-AK3 injiziert `<img src=x onerror=alert(1)>` als `reachable_ip` und prüft `img`-Count 0 — bestanden.
- **Begründung:** Kein XSS. Einziger Schönheitsfehler: `details.ip_details.find(info => info.address === details.reachable_ip)` (Z. ~10740) vergleicht ohne `String()`-Normalisierung; bei numerischer `address` vs. String-`reachable_ip` griffe der „Backup-/Tailscale-IP"-Zweig still nicht. Außerhalb Scope, nur notiert.

**[kosmetisch] F4 — `title`-Attr-Injektion via `nas.path → pathText.title` und `labelStr → labelDiv.title` unkritisch (DOM-Property, kein HTML-Parsing).**
- **Beleg:** `app.js` `pathText.title = nas.path ? String(nas.path) : "";` und `labelDiv.title = labelStr;` (`labelStr` aus `toLocaleDateString` über numerischen `timestamp`). Beide setzen die DOM-Property `title`, kein `setAttribute`/`innerHTML` → kein Injektionsvektor. Prüfschwerpunkt 1 explizit beantwortet: unbedenklich.

**[kosmetisch] F5 — `fetchStats` ist nach dem Polling-Umbau ein toter Import in `app.js`.**
- **Beleg:** `grep fetchStats` über `gui/static/` ergibt nur 2 Treffer: `app.js` Z. 6 (Import) und `welcome.js` Z. 6 (Export). `loadDashboard` nutzt direkt `fetch("/api/stats")`; der alte `fetchStats()`-Aufruf in `updateHomepageData` ist entfernt → `fetchStats` wird nirgends mehr aufgerufen.
- **Begründung:** Kein Laufzeitfehler (kein Linter konfiguriert, Tests grün). Das Briefing erlaubt „behalten oder sauber nutzen". Toter Import = minimale Unschärfe, kein Blocker. Hinweis fürs nächste Aufräumen.

## (b) AK-Check E1

- **E1-AK1 (Polling):** erfüllt — Diff entfernt `fetchStats`/`statsFetchPromise`-Block; Test prüft `setInterval(loadStatus, 6000)` + `≤1 /api/stats` über 3 Zyklen, `4× /api/status`.
- **E1-AK2 (XSS):** erfüllt — `loadDashboard` vollständig auf `textContent`/`createElement` (Nas-Fehler, Tooltip-Codec/Quality, Tabellenzeilen, `error.message`); Test prüft `img`/`script`-Count 0 + `innerHtmlWrites.length === 0` für `loadDashboard`. **Deckungslücke:** `setNasInfoMessage` nicht abgedeckt (F2).
- **E1-AK3 (Tote Blöcke & Null-Guards):** erfüllt — alle entfernten IDs in `index.html`/`app.js` negativ geprüft; `heroConnectBtn`/`heroRefreshBtn` null-sicher via `if (heroConnectBtn)`-Guards; Grep bestätigt **keine** Orphan-Referenzen in Produktivcode (Matches nur in Diff/Docs/neuen Tests).
- **E1-AK4 (Fehlalarm):** erfüllt — Outbox unterhalb `threshOutbox` → `var(--text-muted)`, oberhalb → `var(--warning)` + Banner; `metrics_loading` hält Banner `hidden`.
- **E1-AK5 (Header-Markup):** erfüllt — realer Head-Stand Z. 292–309 bestätigt: genau ein `<div class="status-indicators">` vor `#header-queue-btn`, `header-logo` (284–290) und `status-indicators` (292–309) sauber geschlossen, `</header>` Z. 310.
- **E1-AK6 (Docker-Ampel):** erfüllt — `body.runtime-docker #nas-status-container` aus der `display:none`-Liste entfernt, `#btn-connect-nas` bleibt; `#nas-status-container`/`#nas-badge` real vorhanden (index.html Z. 298–301).
- **E1-AK7 (Theme-/Hover-Hygiene):** erfüllt — Token-Header mit Fallback, `in oklch` negativ, Hover ohne Pink/Violett, `apple-black .btn-primary` lesbar, Spotlight/Lift nur `.interactive-card`; Host-Browser-Probe grün.
- **E1-AK8 (Cache-Busting):** erfüllt — synchroner Bump `?v=132`→`?v=133`, `cache_busting.test.js` um `film_wizard.js` + `style.css`-Gleichstand erweitert.
- **E1-AK9 (Edge-Trigger):** erfüllt — `renderQueue` feuert nur bei `prevActive===true && hasActive===false` mit Re-Entry-Guard `queueCompletionRefreshInFlight`; Test deckt alle Übergänge inkl. „in-flight kein zweiter Fetch".

## (c) AK-Check E2

- **E2-AK1 (Seitenkopf):** erfüllt — `<header class="home-page-header">` mit `<h2>Dein Medienwerkzeug</h2>` + `<p class="home-page-subtitle">` als erstes Kind von `#view-empty`, ohne `.card`.
- **E2-AK2 (Kachel 2 & IDs):** erfüllt — genau ein `#card-media-library`, `#btn-home-open-library` (`btn-secondary`, kein `btn-primary`), Altkarten entfernt, Schlüssel-IDs genau einmal (Duplikat-Check).
- **E2-AK3 (Bestand ehrlich & gecacht):** erfüllt — 11-Fall-Matrix (done/idle/running/error/cancelled × cached/uncached), kein POST-Scan, Badge „Symbol + Text", Frische via `formatLibraryFreshness`.
- **E2-AK4 (NAS-Speicherzeile):** erfüllt — flacher Balken `--fill-pct`, Schwellen `<75/≥75/≥90`, SMB-Fallback `Z TB frei`, `#hero-nas-connection-info` nur bei `nas_status !== "connected"`.
- **E2-AK5 (Details-Fußzeile K2):** erfüllt — `<details>` ohne `open`, `<summary>` ohne button/a, scrollbarer Wrapper `tabindex=0 role=region aria-labelledby` + sticky `thead`.
- **E2-AK6 (Kachelruhe & Kontrast):** erfüllt — kein `rgba(255,255,255,0.01)`, kein `.card .card` in Kachel 2, 28 px Fuge, `tabular-nums`, 1px-Haarlinien.
- **E2-AK7 (Bibliotheks-Summary-Abruf):** erfüllt — init/goHome/Edge, nie im 6s-Poll (Test: ≤1 Health-Fetch über 3 Zyklen).
- **E2-AK8 (Browser-Probe):** **nicht verifizierbar** per Auto-Test — laut Briefing explizit so vorgesehen; Host meldet grüne 5-Theme-Probe (0 Fehler, Badges ≥4,90:1). Bleibt manuell.
- **E2-AK9 (Cache-Busting + Regression):** erfüllt — `?v=133` synchron in 3 Dateien, `ROADMAP.md` `#101` + `#99`-Häkchen gesetzt; Host: 333/333 Frontend, 614 pytest, backdoor_scan 0.

## (d) Wechselwirkungen E1↔E2

- **O1 geklärt — kein Init-Doppelfetch.** `initViews()` wird ausschließlich aus dem `DOMContentLoaded`-Block (`loadCapabilities().then`, app.js Z. 556) aufgerufen; `loadDashboard()` + `loadHomeLibrarySummary()` feuern genau einmal in `loadSettings().then` (Z. 562–569). `goHome` ist in `initViews()` nur **definiert** und an `window.goHome`/`#master-btn-home` gebunden (Z. 1847/1851); die drei tatsächlichen `goHome()`-Aufrufstellen (Z. 1927 `onClosed`, Z. 2967, Z. 11815) sind alle ereignisgesteuert (View-Wechsel/Modal-Close), **keine** beim Start. ⇒ Kein doppelter `/api/stats`- oder `/api/nas/health-status`-Abruf beim Laden; konsistent mit E1-AK1/E2-AK7-Zählung.
- **Benigne Ordnungs-Race:** `loadDashboard` (async, nach `loadSettings`) und der erste `loadStatus`-Poll (via `initQueue`) laufen unabhängig. Läuft der erste Poll vor dem Setzen von `dashboardNasPendingMetrics`, löst der nächste 6s-Poll den Warmup nach — maximal +6 s Verzögerung, kein Stuck.
- **Edge-Trigger ↔ Warmup-Flags:** getrennte Module-`let`-Variablen (`queueCompletionRefreshInFlight` vs. `dashboardMetricsRefreshInFlight`); kein Shared-State-Konflikt. Ein Queue-Abschluss ruft beide Renderer parallel; `loadDashboard` kann `dashboardNasPendingMetrics` neu setzen, ist aber durch die Warmup-Logik gegen Endlos-Refresh geschützt (F1).
- **E1-Fehlalarm ↔ E2-Speicherzeile:** `updateHomepageData`-Schwellwert (E1) und `loadDashboard`-Balken (E2) lesen getrennt (`threshOutbox` vs. `used_percent`); keine gegenseitige Überschreibung. Zwei Datenquellen (Health-Cache vs. `/api/stats`) bleiben — `nas_status` ist autoritativ (ADR-02, dokumentiert).

## (e) Restrisiko-Liste (bleibt nach Merge offen)

1. **Worker-Ausfall → dauerhaft „Speicherplatz wird berechnet…"** (F1): kein Frontend-Timeout/Retry; kein Rückschritt, aber Selbstheilung fehlt.
2. **`setNasInfoMessage`-`innerHTML`-Muster** (F2): latenter XSS-Vektor für künftige Aufrufer + Test-Deckungslücke in `updateHomepageData`.
3. **Docker-Header/Kachel-2-Dopplung bzw. -Lücke** (`#nas-status-container` vs. `#hero-nas-connection-info`): nur visuell (Browser-Probe), kein Auto-Test für das Docker-DOM.
4. **E2-AK8** bleibt manuelle Probe; keine automatische Kontrast-/Overflow-Regression.
5. **Zwei Datenquellen für Speicher/Bestand**: kurzzeitiger Widerspruch bei NAS-Lauflängen-Übergang möglich; `nas_status` autoritativ (ADR-02).
6. **Host-Randnotiz:** `apple-black .btn-primary:hover #0077ed = 4,32:1` (< 4,5:1) im Hover-Zustand; Ruhezustand 4,70:1. Bewusst akzeptiert, aber grenzwertig für WCAG-AA im Interaktionszustand.
7. **Toter Import `fetchStats`** (F5): unschädlich, aber unnötige Kopplung an `welcome.js`.

## (f) Empfehlung

**EMPFEHLUNG: APPROVE** — Kein [kritisch]-Fund; Sicherheitshärtung (textContent/DOM-API) ist im `loadDashboard` vollständig, der einzige verbliebene `innerHTML`-Punkt (F2) ist heute nur-statisch und kein Blocker; Regressionen ausgeschlossen (Grep ohne Orphan-Referenzen, Vertragstest `inbox_comfort_e3.test.js` Z. 521–528 unverändert vorhanden); Warmup-Edge-Case (F1) per Backend-Atomizität als Nicht-Falle verifiziert.

## (g) Nicht abgeschlossen / Restprüfung des Hosts

- **O5 — VERLAUF/ROADMAP bytegenau:** Ich habe nur den Diff-Hunk gelesen (VERLAUF-Kopf: Eintrag `#100`/PR #182 an korrekter chronologischer Stelle über `#68/#70/…`, **kein** `#101`-Eintrag = Huckepack-regelkonform; ROADMAP: `#101` + `#99`-Theme-Randbefunde auf `[x] erledigt`). Der Byteabgleich gegen PR-/Merge-Referenzen (und die STAND.md-Anhang-Prüfung) bleibt **Host-Aufgabe** — STAND.md steht mir laut Sandbox nicht zur Verfügung.
- **O4 (Rest)** — bestehende Vertragstests wurden nur stichprobenartig (`inbox_comfort_e3.test.js` Z. 521–528) gelesen; die Grünheit der übrigen Suiten stützt sich auf die Host-Fakten (333/333 Frontend, 614 pytest), nicht auf eigene Ausführung (kein Bash).
