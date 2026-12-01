# produktberater — Rückkanal #101 (E1+E2)

> Archiv-Hinweis (Koordination): Ungekürzter Rohoutput des Subagenten `produktberater` aus der Rückkanal-Konsultation vom 2026-12-01. Sandbox: ausschließlich Lesegriffe unterhalb `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101`.

## (a) Findings

### [wichtig] Pluralbildung „1 Filme" / „1 Serien" / „1 Episoden" — Grammatikfehler im Bestandszeile

**Datei:** `gui/static/app.js` Zeile 7152–7154
**Quelle:** `appendMetric(moviesCount, "Filme", false)` — das Label ist statisch, keine Singular-Plural-Weiche.

Der Nutzer sieht bei genau einem Film: **„1 Filme · 0 Serien · 0 Episoden"**. Das ist falsches Deutsch. Die Testdatei `homepage_library_e2.test.js` Zeile 271 zementiert den Fehler sogar (`countsParts: ['1 Filme', '0 Serien', '0 Episoden']`), d.h. kein Code-Review würde das je als Bug melden — der Test deckt das falsche Verhalten ab.

**Empfehlung:** Mini-Weiche pro Label (`value === 1 ? "Film" : "Filme"`, `"Serie"`/`"Serien"`, `"Episode"`/`"Episoden"`). Aufwand: ~6 Zeilen, Test-Adjust ~3 Zeilen. Kann als separater Kosmetik-Fix nach #101 laufen, ist aber ein sichtbarer Qualitätsmangel bei jedem Einzel-Bestand.

---

### [kosmetisch] Inline-`margin-bottom: 24px` an `#card-smart-inbox` ist totes Attribut

**Datei:** `gui/static/index.html` Zeile 397: `style="margin-bottom: 24px;"`
**Override:** `style.css` Zeile 4569–4571: `#view-empty #card-smart-inbox { margin-bottom: 0 !important; }`

Das Inline-Style wird immer von `!important` überstimmt. Der 28 px-Kachelabstand kommt ausschließlich über `#card-media-library { margin-top: 28px; }` (style.css Zeile 4574). Kein Funktionsverlust, aber verwirrend für zukünftige Leser. Kein Handlungsdruck.

---

### [kosmetisch] apple-black `.btn-primary:hover` Fallback `#0077ed` = 4,32:1

**Datei:** `gui/static/style.css` Zeile 641
**Quelle:** Host-Randnotiz (a), bestätigt im CSS.

Der Fallback `#0077ed` liegt unter 4,5:1. In allen modernen Chromium/Firefox/Safari greft der `color-mix(in oklab, …)`-Nachfolger (Zeile 642), der den Kontrast anhebt. Nur in Uralt-Browsern ohne `color-mix`-Support bliebe der schwächere Fallback sichtbar. Da die App lokal im Docker/Chrome läuft, ist das praktisch irrelevant — aber technisch inkonsistent zum AK „≥ 4,5:1 in allen 5 Themes". Kein Blocker, aber ROADMAP-Kandidat für „oklab-Fallback entfernen wenn Browser-Flotte es erlaubt".

---

### [kosmetisch] „Noch kein Scan durchgeführt — starte eine erste Prüfung über ‚Bibliothek pflegen öffnen'."

**Datei:** `gui/static/app.js` Zeile 7168
**Datei:** `gui/static/index.html` Zeile 477 (HTML-Default)

Der Text ist korrekt und ehrlich, aber die Anführungszeichen sind typografisch gerade (`"…"`) statt gekrümmt oder zumindest konsistent mit dem Button-Label. Kleiner Stilbruch, kein Funktionsproblem.

---

### [nicht verifizierbar] E2-AK8 — Superfood-Light `.status-badge.neutral` Direktkomposition

**Quelle:** Host-Randnotiz (b).

Der Badge `.status-badge.neutral` hat real 4,90:1 (auf `bg-card #ffffff` im `.status-item`-Container). Nur die theoretische Direktkomposition über dem halbtransparenten Header (`color-mix`) läge bei 4,10:1. Da der Badge nie direkt über dem Header schwebt (er sitzt immer in einem eigenen `.status-item`-Kasten), ist der reale Wert maßgeblich. **Kein Mangel**, aber die Randnotiz sollte in ROADMAP als „akzeptiertes Restrisiko bei Theme-Wechsel" dokumentiert bleiben.

---

## (b) AK-Check E1

| AK | Status | Begründung |
|----|--------|------------|
| **E1-AK1** (Polling) | ✅ erfüllt | Test `homepage_hygiene_e1.test.js:180–218` verifiziert: 1× `/api/stats` initial, 4× `/api/status` über 3 Timer-Ticks. `updateHomepageData()` (app.js:10571ff) hat keinen eigenen Poll-Loop mehr. |
| **E1-AK2** (XSS) | ✅ erfüllt | Test :220–267: 0 `<img>`/`<script>`, 0 `innerHTML`-Writes, Payloads als `textContent` sichtbar. `loadDashboard()` (app.js:6705–7039) nutzt durchgängig `document.createElement`/`textContent`. Auch der Catch-Pfad (app.js:7033–7038) ist sauber. |
| **E1-AK3** (Tote Blöcke) | ✅ erfüllt | Test :269–312: 12 entfernte HTML-IDs, 7 entfernte JS-`getElementById`-Zugriffe, 7 erhaltene IDs, Null-Sicherheit über 6 NAS-Zustände verifiziert. |
| **E1-AK4** (Fehlalarm) | ✅ erfüllt | Test :314–338: `outbox_bytes > 0` unter Schwelle → `var(--text-muted)`, `metrics_loading: true` → Banner bleibt `hidden`. Code app.js:10588–10645 bestätigt. |
| **E1-AK5** (Header-Markup) | ✅ erfüllt | Test :340–356: Exakt 1× `<div class="status-indicators">`, unmittelbar vor `#header-queue-btn`, Div-Tiefe balanciert. `index.html:292` zeigt das öffnende Tag. |
| **E1-AK6** (Docker-Ampel) | ✅ erfüllt | Test :358–363: `style.css:2901–2918` — `#nas-status-container` fehlt im Docker-Block, `#btn-connect-nas` wird versteckt. |
| **E1-AK7** (Theme-Hygiene) | ✅ erfüllt | Test :365–393: `.app-header` hat `var(--bg-surface)` vor `color-mix(in oklab, …)`, kein `rgba(15,23,42,0.8)`, kein `in oklch`, kein Pink-Violett-Hover, apple-black `var(--accent)` + `#ffffff`, Spotlight nur auf `.interactive-card`, `prefers-reduced-motion` aktiv. Alle 5 CSS-Belege bestätigt. |
| **E1-AK8** (Cache-Busting E1) | ✅ erfüllt | Test :395–410: `?v>=132` synchron über `index.html`, 12 app.js-Imports, 3 film_wizard.js-Imports. `cache_busting.test.js` erweitert um `film_wizard.js` und `style.css`-Abgleich. |
| **E1-AK9** (Edge-Trigger) | ✅ erfüllt | Test :412–475: `undefined→idle` kein Feuer, `idle→idle` kein Feuer, `active→active` kein Feuer, `active→idle` genau 1× `/api/stats`, Re-Entry-Guard blockt overlapping, nach Settlement neues Feuer. Code app.js:9576–9604 bestätigt. |

---

## (c) AK-Check E2

| AK | Status | Begründung |
|----|--------|------------|
| **E2-AK1** (Seitenkopf) | ✅ erfüllt | Test `homepage_library_e2.test.js:171–180`: `<header class="home-page-header">` als erstes Kind, `<h2>Dein Medienwerkzeug</h2>`, `<p>`-Unterzeile, kein `.card`, kein Verlauf. `index.html:380–383` bestätigt. `#folder-size-warning` direkt darunter. |
| **E2-AK2** (Kachel 2) | ✅ erfüllt | Test :182–234: Exakt 1× `#card-media-library` als `<section class="card">`, `<h3>Medienbibliothek</h3>`, Badge, Frische, `btn-secondary` (nicht `btn-primary`), 5 entfernte Altkarten-IDs, 13 Unique-IDs geprüft, kein `card-hero-library`-Listener, 1× `openLibraryView` pro Klick. |
| **E2-AK3** (Bestand ehrlich) | ✅ erfüllt (mit kosmetischer Anmerkung) | Test :236–403: 11 Zustandsfälle (done/idle/running/error/cancelled × mit/ohne Cache), 0 POST-Requests, 0 innerHTML. Badge-Texte, Frische, Bestandszeile alle korrekt. **Anmerkung:** „1 Filme" statt „1 Film" ist Grammatikfehler (siehe Finding [wichtig] oben). Keine erfundenen Gesamtgrößen, keine Phantom-Nullen bei `idle` ohne `finished_at`. |
| **E2-AK4** (NAS-Speicherzeile) | ✅ erfüllt | Test :405–462: 3 Schwellenfälle (42.5% → neutral, 75.0% → warning, 92.3% → danger), SMB-Fallback (`usage_unreliable` → nur „X TB frei"), `#hero-nas-connection-info` bei `connected` versteckt, bei `offline` sichtbar. Code app.js:6758–6831 bestätigt. |
| **E2-AK5** (Details-Fußzeile K2) | ✅ erfüllt | Test :464–537: `<details>` ohne `open`-Attribut, `<summary>` ohne `<button>`/`<a>`, scrollbarer Wrapper mit `tabindex="0"`/`role="region"`/`aria-labelledby`, sticky `thead`, 0-Dateien-Summary vs. Daten-Summary, Legacy-Fall „110 Dateien konvertiert (ohne Größendaten)", Kaltstart-Warmup-Refresh genau 1×. |
| **E2-AK6** (Kachelruhe) | ✅ erfüllt | Test :539–556: Kein `rgba(255,255,255,0.01)`, kein Card-in-Card, `margin-top: 28px`, `tabular-nums`, `1px solid var(--border-glass)` Haarlinien, `:focus-visible` auf Summary, kein `in oklch`, superfood-light Badge-Overrides vorhanden. |
| **E2-AK7** (Summary-Abruf) | ✅ erfüllt | Test :558–591: Init + goHome + Queue-Edge-Trigger rufen `loadHomeLibrarySummary()` auf, 3× 6s-`loadStatus`-Poll → weiterhin nur 1× `/api/nas/health-status`. |
| **E2-AK8** (Browser-Probe) | ✅ erfüllt (via Host) | Nicht per Unit-Test prüfbar. Host verifizierte: Chromium 150 headless, 1440×960 + 960×800, 0 JS-/Netzwerkfehler, alle Badges ≥ 4,90:1, 28 px Kachelabstand, `:focus-visible` auf Summary, 0 px horizontaler Overflow. |
| **E2-AK9** (Cache-Busting + Regression) | ✅ erfüllt | Test :593–606: `?v=133` synchron in `index.html`, 12 app.js-Imports, 3 film_wizard.js-Imports. ROADMAP `#101` und `#99` als erledigt markiert (ROADMAP.md:2583–2597). 333/333 Frontend-Tests + 614+79 Backend-Tests grün. |

---

## (d) Nutzerwert-Urteil

**Gesamturteil: Die neue Startseite löst alle vier Nutzerjobs besser ein als der Vorzustand.**

- **P0 (Projekte verarbeiten):** `#card-smart-inbox` bleibt 100 % vertragstreu. Der 6s-Doppelfetch in tote IDs ist entfernt — kein verschwendeter Request, kein verwirrendes Fehlverhalten. Outbox-Größe wird ehrlich dargestellt (neutral unter Schwelle, Warnung erst darüber).
- **P1 (Bibliothekszustand prüfen):** Kachel 2 liefert alle relevanten Informationen auf einen Blick: Bestand (Filme/Serien/Episoden), Prüfzustand (5-Zustands-Badge mit Text + Icon), Frische (graue Zeitangabe ohne Alterungsfärbung). Kein Scan-Trigger, kein Fehlalarm. Der Sprung in die Pflegeansicht erfolgt über einen klaren Sekundär-Button.
- **P2 (Speicher verstehen):** Flacher horizontaler Balken mit Schwellenfarben (75/90 %), SMB-Fallback, konditionale Verbindungsinfo. Ehrliche Daten aus `/api/stats`, keine erfundene Gesamtgröße.
- **P3 (Konvertierungshistorie):** Standardmäßig geschlossenes `<details>` mit einzeiliger Summary — präsente aber nicht dominante Information. Chart und Tabelle sind bei Bedarf einen Klick entfernt, barrierefrei (sticky `thead`, `tabindex="0"`, `role="region"`).

**Informationshierarchie:** Seitenkopf → Kachel 1 (Arbeitsfläche) → Kachel 2 (Systeminfo). Klarer als vorher (5 Karten ohne Fokus). Die Kachel-2-interne Gliederung über 1px-Haarlinien funktioniert.

**Ehrlichkeit der Daten:** Keine erfundenen `0`/`–`-Kacheln vor dem ersten Scan. `metrics_loading` löst kein Fehlalarm-Banner aus. Legacy-Daten ohne Größeninformationen werden korrekt als „ohne Größendaten" gekennzeichnet statt mit bogus „-100.0 %".

**Lesbarkeit:** `tabular-nums` auf allen Kennzahlen, `text-overflow: ellipsis` auf dem NAS-Pfad, ruhige graue Frische, klare Typografie-Hierarchie (1.5rem Seitenkopf, 1.05rem Kachel-Heading, 0.92rem Bestandszeile).

---

## (e) Chancen / Folgepunkte

### Bewusst verworfen (gut dokumentiert, ROADMAP-konform)
- Quarantäne-Onboarding (#45-Terrain)
- NAS-Diagnose-Checkliste (#17)
- Scan-Trigger auf der Startseite
- Bibliotheks-Trend / Sparkline (Backend-Zeitreihe fehlt)
- Veraltet-Schwelle für Frische (Alex entschied für dauerhaft grau)

### ROADMAP-Kandidaten aus dieser Umsetzung
1. **Plural-Weiche Bestandszeile** (siehe Finding [wichtig]): „1 Film" statt „1 Filme". Kleiner Fix, eigener Commit.
2. **Inline-Style `margin-bottom: 24px` an `#card-smart-inbox` aufräumen** (totes Attribut).
3. **apple-black `.btn-primary:hover` Fallback evaluieren**, wenn Browser-Flotte `color-mix` flächendeckend unterstützt.

### Produkt-Beobachtungen für spätere Runden
- Die Frische-Angabe („Zuletzt geprüft vor N Tagen") ist ehrlich und ruhig. Falls Alex später doch eine Schwelle will (gelb/rot), ist die Weiche in `formatLibraryFreshness()` leicht erweiterbar — aber bewusst nicht in #101.
- Die `#hero-nas-connection-info`-Zeile in Kachel 2 ist konditional sichtbar. Im Docker-Modus ohne Mount-Möglichkeit bleibt der Connect-Button versteckt (app.js:10746–10748). Die Info-Zeile zeigt dann den Docker-Hinweis. Das ist die korrekte Umsetzung des ADR-02/Dissens-Punkts 4.
