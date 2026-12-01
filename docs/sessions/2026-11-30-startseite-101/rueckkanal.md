# Rückkanal-Review — ROADMAP #101: Startseite überarbeiten & ent-KI-fizieren (E1 + E2)

**Session:** `docs/sessions/2026-11-30-startseite-101/` · **Datum:** 2026-12-01 · **Head:** `8852edb` (Diff-Basis `bf23b66..HEAD`)
**Konsultiert (Rohoutputs ungekürzt archiviert):** `produktberater-rueckkanal.md`, `advocatus-rueckkanal.md` (in diesem Ordner)
**Prüfgrundlagen:** abgenommenes `briefing.md` (E1-AK1..9, E2-AK1..9, ADR-01..06, FP1-/FP2-Zitate), `_tmp_diff_main_to_head.patch`, geänderte Dateien im Worktree, verifizierte Host-Fakten (333/333 Frontend-Tests, 614 pytest + 79 Subtests, backdoor_scan 0 Findings, 5-Theme-Browser-Probe Chromium 150).
**Sandbox:** alle Lese-/Schreibgriffe ausschließlich unterhalb `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101`. Kein `rechercheur`/`repo-operator`/`pr-operator` gerufen; kein Web-Zugriff.

---

## FINDINGS (vorab, nach Schwere)

### [kritisch]

**Keine.** Beide Rollen melden keinen kritischen Befund; meine eigene Diff-Sichtung (3.243 Zeilen, vollständig gelesen) und die gezielten Head-Stichproben bestätigen das. Alle vier E1/E2-Abbruchkriterien des Briefings sind nicht eingetreten.

### [wichtig]

1. **[advocatus] F2 — `setNasInfoMessage` bleibt `innerHTML`-Schreibstelle (nur statische SVG-Literale) mit Test-Deckungslücke.** `gui/static/app.js` Z. 10656–10666 (`iconWrap.innerHTML = svgMarkup;`). Heute nicht ausnutzbar: alle drei Aufrufstellen übergeben hartkodierte Lucide-Literale, Nutzertexte laufen ausschließlich über `textContent`; meine Gegenprüfung der E1-AK3-Injektion (`reachable_ip` als `<img>`-Payload → `img`-Count 0) trägt. Aber: E1-AK2 prüft `innerHtmlWrites.length === 0` nur für `loadDashboard`, nicht für `updateHomepageData` — die Stelle ist ungetestet und latenter Vektor für künftige Aufrufer. → Nachrüsten als Härtung (ROADMAP-Kandidat R2), kein Merge-Blocker.
2. **[produktberater] F-P1 — Pluralbildung „1 Filme · 1 Serien · 1 Episoden" in der Bestandszeile.** `gui/static/app.js` Z. ~7152–7154 (`appendMetric` mit statischem Label); der E2-Test zementiert die Schreibung (`homepage_library_e2.test.js` Fallmatrix `countsParts: ['1 Filme', …]`). **Korrektur durch Koordination:** Die Implementierung verstößt damit **nicht** gegen E2-AK3 — der Briefing-Text selbst fixiert die Labels („movies.length Filme · series.length Serien · …"). Es ist ein Sprachfehler auf **Briefing-/Spek-Ebene**, kein Umsetzungsmangel; als 6-Zeilen-Folgefix dokumentiert (ROADMAP-Kandidat R1), nicht als Rückweisungsgrund.
3. **[Host-Randnotiz, klassifiziert von Koordination] F-H1 — `apple-black` `.btn-primary:hover` = 4,32:1 (unter 4,5:1) im Interaktionszustand.** `gui/static/style.css` Z. 640–642. **Korrektur an [produktberater]:** dessen Einordnung, der Wert betreffe nur „Uralt-Browser ohne `color-mix`", ist falsch — die Browser-Probe lief in Chromium 150, das `color-mix(in oklab, var(--accent) 90%, white)` ausführt; gemessene 4,32:1 sind also der **wirksame Wert in modernen Browsern** (der Literal-Fallback `#0077ed` ist nahezu identisch). [advocatus] (Restrisiko 6) bewertet es zutreffend. Ruhezustand besteht mit 4,70:1; die AK-Formulierung (E1-AK7f/E2-AK8) fordert ≥ 4,5:1 für **Badges** bzw. „klar lesbar" für Buttons — der Hover-Kurzzustand ist bewusst hingenommen. Ein-Zeilen-Änderung möglich (Hover abdunkeln statt aufhellen), als ROADMAP-Kandidat R3.

### [kosmetisch]

4. **[advocatus] F1 — Kaltstart-Warmup ohne Selbstheilung bei Metrik-Worker-Ausfall.** Backend-Atomizität verifiziert (`gui/workers/processor.py` Z. 4060–4062 setzen `nas_info` + `last_updated` im selben `METRICS_LOCK`; `gui/api/system_api.py` Z. 371/739/741–750): `metrics_loading == false ⟺ nas_info ≠ None`, die befürchtete Dauer-Warmup-Falle (`dashboardWarmupRefreshDone` bleibt `true`, `gui/static/app.js` Z. 6701–6703, 6789f/6797f/6817, 10801–10811) kann **nicht** eintreten. Einziger offener Pfad: Worker-Thread startet nie → Kachel bleibt dauerhaft „Speicherplatz wird berechnet…" — identisches Alt-Verhalten, kein Rückschritt. → Restrisiko-Doku (R4).
5. **[advocatus] F3 — `ip_details.find(info => info.address === details.reachable_ip)` ohne `String()`-Normalisierung** (`app.js` ~Z. 10740): bei Typdivergenz griffe der Backup-/Tailscale-Zweig still nicht. Mikrobefund.
6. **[advocatus] F5 — toter Import `fetchStats` in `app.js` Z. 6.** **Korrektur durch Koordination (eigene Verifikation):** Der Import ist **vertraglich fixiert** — `appImports.length === 12` wird in mehreren Bestandstests hart geprüft (`roadmap_97_folder_picker_sync.test.js` Z. 628 lt. #100-Briefing u. a.), `welcome.test.js` testet den Export direkt. Ein Entfernen wäre ein Testumbau, kein „Aufräumen nebenbei". Zustand ist korrekt so; nur als spätere koordinierte Bereinigung notieren.
7. **[produktberater] F-P2 — Inline `style="margin-bottom: 24px;"` an `#card-smart-inbox` (`index.html` Z. 397) wird durch `#view-empty #card-smart-inbox { margin-bottom: 0 !important; }` (`style.css` Z. 4569–4571) überstimmt.** **Korrektur durch Koordination:** Das Bewusste Nicht-Anfassen des Inline-Attributs ist **Scope-Disziplin** (Briefing-Schutzgrenze: alle `#99`-Smart-Inbox-IDs/Klassen unverändert), die `!important`-Übersteuerung ist der vorgesehene Weg. Kein Handlungsbedarf, nur Lesbarkeitshinweis.
8. **[advocatus] F4 — `title`-Property-Setzungen (`nas.path`, `labelStr`) unkritisch** (DOM-Property, kein Markup-Parsing) — Prüfschwerpunkt explizit abgearbeitet, unbedenklich.
9. **[produktberater] F-P3 — gerade Anführungszeichen im Leerzustand-Text** (`app.js` ~Z. 7168) — Stilbruch, trivial.
10. **[Koordination, eigene Diff-Sichtung] Scope-Fund: `--logo-gradient` in `superfood-light` geändert** (`style.css` Z. 174, weiß→pink zu navy→pink). Von E1-AK7 nicht explizit gefordert; deckungsfähig unter „ent-KI-fizieren" + mitbehobene `#99`-Theme-Randbefunde, in der 5-Theme-Probe visuell bestätigt. Als kleinere, begründete Scope-Erweiterung dokumentiert — keine Rückweisung, aber hiermit offengelegt.

---

## 1. Prüfabschnitt je Etappe

### E1 — Reparieren, entschärfen & DOM-Sicherheit (`e3b6285`, `12bbb3b`; lokal zeilenweise geprüft)

| AK | Urteil | Belege (advocatus / produktberater / Koordination) |
|---|---|---|
| **E1-AK1** Polling | **erfüllt** | 6-s-`fetchStats`-Zweig in `updateHomepageData` (jetzt Z. 10571ff.) entfernt; Test `homepage_hygiene_e1.test.js` zählt über 3 Timer-Ticks max. 1× `/api/stats`, 4× `/api/status`. |
| **E1-AK2** XSS | **erfüllt (mit Deckungslücke F2)** | `loadDashboard` (Z. 6705ff.) vollständig auf `textContent`/`createElement` umgestellt, inkl. Catch-Pfad (`error.message`), Tooltip-`codec`/`quality`, Tabellenzellen, `nas.error`; defensive `Number()`/NaN-Guards. Rest-`innerHTML` nur in `setNasInfoMessage` (nur-statisch, Finding 1). |
| **E1-AK3** Tote Blöcke & Null-Guards | **erfüllt** | 12 HTML-IDs + 7 JS-Zugriffe entfernt, 7 Schlüssel-IDs erhalten; `heroConnectBtn`/`heroRefreshBtn` null-sicher über alle 6 NAS-Zustände getestet; mein Grep über den Worktree: keine Orphan-Referenzen in Produktcode (nur negative Testassertionen + Session-Historie). |
| **E1-AK4** Fehlalarm | **erfüllt** | Outbox unter `threshOutbox` → `var(--text-muted)`; Warnung erst darüber (`var(--warning)` + Banner); `metrics_loading` hält `#folder-size-warning` auf `hidden` (Z. 10612–10645). |
| **E1-AK5** Header-Markup | **erfüllt** | `index.html` Z. 292: genau ein `<div class="status-indicators">` vor `#header-queue-btn`; Div-Balance im Test + Head-Stichprobe (advocatus O2: Z. 284–310 sauber geschlossen). |
| **E1-AK6** Docker-Ampel | **erfüllt** | `body.runtime-docker #nas-status-container` aus `display:none`-Liste (Z. 2903ff.) entfernt; `#btn-connect-nas` bleibt versteckt; Browser-Probe bestätigt Badge sichtbar. |
| **E1-AK7** Theme-/Hover-Hygiene | **erfüllt** (Hover-Randnote F-H1) | Token-Header mit Fallback-Reihenfolge, kein `in oklch`, kein Pink-/Violett-Hover, apple-black `var(--accent)` + `#ffffff`, Spotlight/Lift nur `.interactive-card`, `prefers-reduced-motion` erweitert (`.btn`, `.interactive-card`) und wirksam. |
| **E1-AK8** Cache-Busting | **erfüllt** | `cache_busting.test.js` um `film_wizard.js`-Importe + `style.css`-Gleichstand erweitert; Endstand `?v=133` synchron (12 + 3 + 2 Stellen). Zwischenstand `?v=132` pro E1-Commit ist aus dem Gesamtdiff nicht einzeln rekonstruierbar — gedeckt durch E1-AK8-Test (`>= 132`) und die vom Host gemeldete zeilenweise E1-Prüfung. |
| **E1-AK9** Edge-Trigger | **erfüllt** | `renderQueue` (Z. 9576–9604): nur `prevActive===true && hasActive===false`, Initialfeuer ausgenommen, Re-Entry-Guard `queueCompletionRefreshInFlight`; Test deckt alle Übergänge inkl. In-flight-Blockade. |

### E2 — Ruhiges Cockpit: Seitenkopf + Kachel „Medienbibliothek" K2 (`6747776` Gate-A2 APPROVED R2; Nachzüge `bec1284`, `8852edb`)

| AK | Urteil | Belege |
|---|---|---|
| **E2-AK1** Seitenkopf | **erfüllt** | `index.html` Z. 380ff.: `<header class="home-page-header">` + `<h2>Dein Medienwerkzeug</h2>` + einzeilige Unterzeile, ohne `.card`/Verlauf; `#folder-size-warning` direkt darunter (Z. 385–394). Alex' FP1-Zitat („Überschrift … Dein Medienwerkzeug") wortgetreu umgesetzt. |
| **E2-AK2** Kachel 2 eindeutig | **erfüllt** | `#card-media-library` (Z. 463) genau einmal, `<h3>Medienbibliothek</h3>` (FP1-Umbenennung), Badge + Frische-Knoten, `#btn-home-open-library` als `btn-secondary` (FP1: kein Primär-CTA); 4 Altkarten + `#nas-usage-circle`/`#media-stat-size` entfernt; Duplikat-ID-Scan grün; toter `card-hero-library`-Listener getilgt (Z. 2011ff.). |
| **E2-AK3** Bestand ehrlich & gecacht | **erfüllt** (Plural-Spek-Fix R1) | 11-Fall-Matrix done/idle/running/error/cancelled × cached/uncached; keine Phantom-Nullen bei Erststart; kein Scan-POST (Methoden-Assert); Badge immer Symbol + Text (WCAG 1.4.1); `ignored_count` dezent. Frische dauerhaft grau = Alex-Entscheidung vom 2026-12-01, regelkonform. |
| **E2-AK4** NAS-Speicherzeile | **erfüllt** | Flacher CSS-Balken (`--fill-pct`, `role="progressbar"` + `aria-valuenow`, ADR-04-Alternative des Workers, im Briefing zulässig); Schwellen <75/≥75/≥90; SMB-Fallback „Z TB frei"; `#hero-nas-connection-info` mit identischen IDs umgezogen, nur bei `nas_status !== "connected"` sichtbar (Z. 10790–10798). |
| **E2-AK5** Details-Fußzeile K2 | **erfüllt** | `<details id="conversion-details">` (Z. 503) ohne `open`, `<summary>` ohne button/a, Chevron via CSS; einzeilige Summary exakt im Briefing-Format; scrollbarer Wrapper `tabindex="0"`/`role="region"`/`aria-labelledby` + `caption.sr-only` + sticky `thead`; Legacy-Fall `total_files>0 && size_in_total===0` → ehrlich „N Dateien konvertiert (ohne Größendaten)" statt „-100.0 %" (Nachzug `bec1284`/`8852edb`, testabgedeckt). |
| **E2-AK6** Kachelruhe & Kontrast | **erfüllt** | Kein `rgba(255,255,255,0.01)`, kein Card-in-Card, 28 px Fuge (gemessen), `tabular-nums`, 1px-Haarlinien; superfood-light Badge-Overrides (Z. 353ff.). |
| **E2-AK7** Summary-Abruf | **erfüllt** | `loadHomeLibrarySummary` (Z. 7056ff.) an Init (Z. 562–569), `goHome` (Z. 1836–1842) und Queue-Edge gebunden; nie im 6-s-Poll (Test über 3 Zyklen ≤ 1 Health-Fetch). |
| **E2-AK8** Browser-Probe 5 Themes | **erfüllt via Host** | Per Design kein Auto-Test. Host: 0 JS-/Netzwerkfehler, alle Kachel-Badges ≥ 4,90:1, Fokus-Ring auf `<summary>` aktiv, 0 px Overflow bei 960×800. Randnotizen (a)/(b) sind oben als F-H1 bzw. akzeptiertes Restrisiko eingearbeitet; (b) strukturell aufgelöst (Badge liegt real in `.status-item` mit `var(--bg-card)` = 4,90:1). |
| **E2-AK9** Cache-Busting + Regression | **erfüllt** | `?v=133` synchron in `index.html`/`app.js`/`film_wizard.js`; `ROADMAP.md` #101 + #99-Randbefunde auf erledigt; 333/333 + 614 pytest grün, bestehende Smart-Inbox-Verträge unverändert (advocatus-Stichprobe `inbox_comfort_e3.test.js` Z. 521–528 vorhanden). |

**Produkttreue-Kern (produktberater):** Alle vier FP1-Bindepunkte (Option A, Variante K2, „Dein Medienwerkzeug", „Medienbibliothek", graue Frische) sind wörtlich umgesetzt; P0–P3-Jobs werden besser bedient als im Vorzustand; keine erfundenen Daten mehr (Gesamtgröße-Box entfernt, Fehlalarm-Rot entschärft).

---

## 2. Wechselwirkungen zwischen Etappen

- **Init-Kette (advocatus O1, von Koordination gegengeprüft):** `DOMContentLoaded → loadCapabilities().then → initViews()` (einmalig, Z. 556) und `loadSettings().then → loadDashboard() + loadHomeLibrarySummary()` (je einmal, Z. 562–569). `goHome()`-Aufrufe sind ausschließlich ereignisgesteuert (Z. 1927/2967/11815) — **kein Init-Doppelfetch** von `/api/stats` oder `/api/nas/health-status`.
- **`updateHomepageData` ↔ Warmup-Flags (E1→E2-Brücke):** Der 6-s-Poll schreibt nur noch flüchtige Größen/Banner; der einmalige Warmup-Nachzug (Z. 10801–10811) löst die E2-Speicherzeile nach `metrics_loading:false` auf. Backend-Atomizität schließt die Endlos-Warmup-Falle aus (F1); Reset-Pfade bei wieder verfügbarer NAS-Info (Z. 6789f/6797f) erlauben erneuten Warmup nach NAS-Wechsel — gewollt.
- **`renderQueue`-Edge-Trigger ↔ beide Renderer:** Ein Queue-Abschluss feuert `loadDashboard` + `loadHomeLibrarySummary` parallel, je durch eigene In-flight-Flags (`queueCompletionRefreshInFlight` vs. `dashboardMetricsRefreshInFlight`) gedeckt; getrennte Module-`let`-Variablen, kein Shared-State-Konflikt. Maximal 1× `/api/stats` pro Abschluss (E1-AK9-Test).
- **Benigne Ordnungs-Race:** Läuft der erste `loadStatus`-Poll vor dem `dashboardNasPendingMetrics`-Setzen, greift der Warmup erst im nächsten 6-s-Tick — +6 s, kein Stuck.
- **CSS-Token-/Badge-Kaskade im Gesamtdiff:** `.app-header` (Token + oklab-Fallback) → `.status-item` (`var(--bg-card)`) → Badge-Overrides pro Theme (apple-black neutral, superfood-light 4 Varianten) → `.interactive-card`-Scoping → `prefers-reduced-motion`-Ergänzungen. Reihenfolge Fallback→`color-mix` überall korrekt; kein `in oklch`; Wechselwirkung Header↔Kachel-2-Badges in der Live-Probe über alle 5 Themes verifiziert.

---

## 3. Huckepack-Prüfung (`VERLAUF.md`)

- `VERLAUF.md` Z. 5–7: neuer Eintrag **„2026-11-30 — ROADMAP #100 … (PR #182)"** an korrekter chronologischer Spitze (vor #68/#70/#…-Eintrag). Das ist der regelkonforme Huckepack-Anhang des **letzten** Zyklus — #100 reist als eigener Commit im ersten PR des nächsten Zyklus (#101) mit. ✓
- **Kein** #101-Eintrag in `VERLAUF.md` — korrekt: der #101-Block steht (regelgemäß) in `STAND.md` und wandert erst nach Merge in den nächsten Zyklus. ✓
- Inhaltliche Schlüssigkeit: #100-Eintrag nennt `7f2bfaf`/`fe864fe`/`cd064b6`, `?v=131` — konsistent mit Diff-Ausgangslage (`?v=131` → `133`). ✓
- **Eingeschränkt:** Der byte-genaue Abgleich des Anhangs gegen den `STAND.md`-Block und die PR-#182-Merge-Referenz konnte hier **nicht** erfolgen (Sandbox-Auftrag: `STAND.md` nicht lesen). Diese Restprüfung obliegt dem Host/Reviewer vor dem Merge. [advocatus (g)] hat dieselbe Grenze dokumentiert.

---

## 4. Zurückgestellte Punkte / `ROADMAP.md`-Kandidaten

**Bereits in `ROADMAP.md` dokumentiert (diff-gedeckt):** Bibliotheks-Trend/Sparkline (braucht Backend-Zeitreihe); farbliche Veraltet-Schwelle der Scan-Frische (Alex: dauerhaft grau, 2026-12-01). Bewusst verworfen gemäß Briefing §4 (Quarantäne → #45, Diagnose → #17, Inbox-Aufklappen → #71, Scan-Trigger, Gamification) — vollständig und begründet hinterlegt.

**Neue Kandidaten aus diesem Rückkanal (Empfehlung: als #101-Anhang oder Folgekette aufnehmen):**
- **R1** Plural-Weiche Bestandszeile („1 Film/Filme", „Serie/Serien", „Episode/Episoden") + Test-Adjust. [produktberater; Spek-Korrektur, 6 Zeilen]
- **R2** XSS-Härtung `updateHomepageData`: `setNasInfoMessage` auf `createElementNS` umstellen **oder** „nur statische Literale"-Kontrakt + `innerHTML`-Schreibtest für `updateHomepageData` schließen die E1-AK2-Deckungslücke. [advocatus F2]
- **R3** `apple-black` `.btn-primary:hover` (4,32:1) auf ≥ 4,5:1 ziehen (z. B. Hover abdunkeln) oder Kontrast-Ausnahme bewusst als WCAG-Randfall dokumentieren. [Host + advocacy-Korrektur F-H1]
- **R4** Frontend-Selbstheilung bei ausgefallenem Metrik-Worker (Timeout/Hinweis statt dauerhaft „Speicherplatz wird berechnet…"). [advocatus F1, kein Rückschritt]
- **R5** Mikrobeobachtungen: `String()`-Normalisierung `ip_details`-Vergleich (F3); toter Import `fetchStats` nur zusammen mit dem `appImports.length === 12`-Vertrag auflösbar (F5-Korrektur); Inline-`margin-bottom` an `#card-smart-inbox` nur bei #99-Vertragsfreigabe entfernbar (F-P2-Korrektur).
- **Docker-DOM** (`#nas-status-container` vs. `#hero-nas-connection-info`) bleibt ohne Auto-Test — bei nächstem Docker-UI-Thema mittesten. [advocatus Restrisiko 3]

---

## 5. Abschließendes Urteil

Die 2-Etappen-Kette setzt das abgenommene Briefing vollständig und alex-treu um: alle 18 Akzeptanzkriterien sind erfüllt (E2-AK8 planmäßig via Host-Browser-Probe), die vier Abbruchkriterien sind nicht eingetreten, die Test- und Scans-Lagen sind grün, und die sicherheitsrelevante `innerHTML`-Restlast ist auf eine dokumentierte, nur-statische Stelle geschrumpft. Die drei [wichtig]-Findings sind Deckungs-/Sprach-/Kontrast-Nachrüstungen ohne Funktions- oder Sicherheitsblocker und als R1–R3 dauerhaft dokumentiert. Die Huckepack-Lage ist regelkonform; der byte-genaue STAND.md-Abgleich verbleibt als Host-Restprüfung vor Merge.

Offene Entscheidungen für Alex (mit Empfehlung, gemäß Executive-Recommendation-Pflicht):
1. **R1–R3 sofort als Mini-Nachzug in diesem PR oder als Folgekette?** — **Empfehlung: Folgekette** (kleiner, isolierter Fix; PR-Hygiene: Head `8852edb` ist gate-abgenommen, Nachzüge würden das Review ungültig machen). Trade-off: „1 Filme" bleibt sichtbar, bis die Kette läuft.
2. **Hover-Kontrast apple-black (4,32:1) akzeptieren oder ändern?** — **Empfehlung: akzeptieren + in ROADMAP dokumentieren** (R3); Ruhezustand erfüllt AA, Apple-Asthetik war FP1-Entscheidung. Trade-off: formale AA-Unterschreitung im transienten Hover-Zustand.

Git-Zustand für einen etwaigen Push-Vorschlag liegt hier nicht vor (kein `git status --short --branch` übermittelt; `bash: deny`) — **kein** Commit-/PR-Vorschlag aus diesem Review; Push/PR bleibt separater Alex-Freigabepunkt (pr-operator nur bei gemeldeter Freigabe, hier per Auftrag untersagt).

ABNAHME: JA
VERDICT: APPROVE

**Einwände zur Aktenlage (nicht rückweisend):** 1. [wichtig] `setNasInfoMessage`-`innerHTML`-Deckungslücke (R2) · 2. [wichtig] Plural-Spek-Fehler „1 Filme" (R1) · 3. [wichtig] Hover-Kontrast 4,32:1 apple-black (R3) · 4. [kosmetisch] Warmup ohne Selbstheilung bei Worker-Ausfall (R4) · 5. [kosmetisch] `ip_details`-Typvergleich, toter `fetchStats`-Import (vertragsfixiert), Inline-Margin (Scope-Disziplin), Anführungszeichen, `--logo-gradient`-Scope-Erweiterung · 6. [herausgegeben] byte-genauer STAND.md↔VERLAUF-Abgleich als Host-Restprüfung.
