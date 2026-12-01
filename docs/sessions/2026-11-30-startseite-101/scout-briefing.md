# Rohoutput scout — Startseite #101 (Briefing-Runde)

> Session `2026-11-30-startseite-101`, Modus `briefing`, 2026-11-30. Ungekürzter Rohoutput der Briefing-Ausarbeitung (getrennt von der Beratungsrunde in `scout.md`). Grundlage: Faktenpaket + FP1-Entscheidungen von Alex (Option A / Variante K2, 2 Etappen); keine Web-Recherche, kein Repo-Crawling.

---

# Scout-Briefing: Feinschliff E1/E2 (Option A / Variante K2)

## 1. Feinschliff-Hebel (6–10 billige Verbesserungen)

| # | Hebel | Nutzen | Aufwand | Etappe | Risiko |
|---|-------|--------|---------|--------|--------|
| 1 | **Relative Zeitformat-Helfer** (`vor 3 Min.` statt `14:23:47`) | Frische-Info „Zuletzt geprüft vor …" lesbarer, keine kryptischen Uhrzeiten | ~25 Zeilen (Intl.RelativeTimeFormat('de-DE')) | E2 | keines |
| 2 | **aria-live="polite" nur bei Zustandswechsel** (nicht bei jedem 6s-Poll) | Screenreader nicht mit Poll-Updates fluten, nur bei echten Badge-Wechseln (idle→running, running→done) | ~15 Zeilen (State-Vergleich) | E2 | keines |
| 3 | **title-Tooltips auf Zahlen** (z.B. `title="Zuletzt aktualisiert vor 3s"`) | Hover-Info ohne JS-Popup, native Browser-Tooltips | ~10 Zeilen (dynamische title-Attribute) | E1 | keines |
| 4 | **data-testid-Hooks für Tests** (z.B. `data-testid="nas-badge"`) | E2E-Tests (Playwright/Cypress) stabil gegen Text-Änderungen | ~20 Zeilen (Attribute verteilen) | E1 | keines |
| 5 | **"Seit App-Start aktualisiert"-Logik** (Session-Start merken, "vor 2 Min.首次 geladen") | Nutzer sieht, ob Daten frisch sind oder Cache, ohne Uhrzeit raten zu müssen | ~30 Zeilen (localStorage/sessionStorage) | E2 | niedrig (Privacy: nur Timestamp) |
| 6 | **Intl.NumberFormat('de-DE') für Zahlen** (1.234.567 statt 1234567) | Deutsche Zahlenformatierung konsistent, keine manuellen Tausendertrenner | ~15 Zeilen (einmalig formatieren) | E1 | keines |
| 7 | **content-visibility: auto für <details>-Bereiche** | Performance bei vielen Issues (nur sichtbare rendern) | ~5 Zeilen (CSS) | E2 | niedrig (ältere Browser ignorieren) |
| 8 | **prefers-reduced-motion für Chevron-Rotation** | Accessibility: keine Animation bei Nutzer-Präferenz | ~8 Zeilen (CSS-Media-Query) | E2 | keines |
| 9 | **Fokussichtbarkeit im <details>-Summary** (outline) | Keyboard-Navigation: Fokus sichtbar, nicht nur Hover | ~10 Zeilen (CSS :focus-visible) | E1 | keines |
| 10 | **Chevron-Rotation via details[open]** (CSS-only, transform: rotate) | Visueller Hinweis auf offen/geschlossen, ohne JS | ~12 Zeilen (CSS) | E1 | keines |

**Summe:** ~150 Zeilen, alle innerhalb E1/E2, keine neuen APIs, keine Scope-Creep.

---

## 2. Informationsverlust durch Entfernungen

| Entferntes Element | Verlorene Info | Heute sonst sichtbar? | Empfehlung |
|--------------------|----------------|----------------------|------------|
| `#backup-target-*` (Cloud-Ziel) | Backup-Ziel-Name (z.B. "Backblaze B2") | **Settings** (Backup-Konfiguration) | **kompensationslos ok** — Info gehört in Settings, nicht auf Startseite |
| `#hero-streamfab-badge` (Importquellen) | Aktive Importquellen (z.B. "StreamFab aktiv") | **Header `#streamfab-badge`** (bleibt erhalten) | **kompensationslos ok** — Info bleibt im Header sichtbar |
| `#hero-nas-badge` (NAS-Status) | NAS-Verbindungsstatus (✓/●/Prüfung…) | **Kachel 2 "Medienbibliothek"** (E2, ersetzt Hero-Badge) | **kompensationslos ok** — Info wandert in Kachel 2, ist dort kontextueller |

**Fazit:** Alle drei Entfernungen sind kompensationslos ok, weil die Info an anderer Stelle (Settings, Header, Kachel 2) sichtbar bleibt. Keine Mini-Mitnahme nötig.

---

## 3. ROADMAP-Nachfolge-Ideen ("nicht jetzt, aber notiert")

1. **Trend-Indikator NAS-Auslastung** (E1→E2): Mini-Sparkline oder Pfeil (↑/↓) neben "X TB frei" zeigt Tendenz der letzten 7 Tage. **Nicht jetzt**, weil `/api/stats` nur Snapshot liefert, keine Historie — bräuchte Backend-Erweiterung (Zeitreihe in DB).

2. **Auto-Aktion bei kritischen Befunden** (E2→#45): Wenn NAS-Diagnose "Quarantäne empfohlen" meldet, direkt Button "Jetzt quarantänen" anbieten. **Nicht jetzt**, weil #45-Quarantäne noch nicht auf Startseite integriert ist — erst #45 abschließen, dann Verknüpfung.

3. **#17-Diagnose auf Startseite einbetten** (E2→#17): NAS-Diagnose-Ergebnis direkt in Kachel 2 anzeigen (statt nur Badge). **Nicht jetzt**, weil E2 nur Badge + Frische-Info liefert — volle Diagnose-Details gehören in eigene Ansicht (Settings oder Diagnose-Tab).

---

## 4. Zwei "mutige, aber risikofreie" Detail-Ideen für K2-Kachel

### Idee A: **Balken-Segmentierung frei/genutzt** (visuell)

**Was:** NAS-Auslastungsbalken nicht einfarbig, sondern zweigeteilt: **grün (frei)** + **orange (genutzt)**. Beispiel: 60% genutzt → Balken 40% grün links, 60% orange rechts.

**Warum handwerklich:** Nutzer sieht auf einen Blick, wie viel Platz noch ist — nicht nur Prozentzahl. Visuell klarer als monochromer Balken.

**Aufwand:** ~20 Zeilen (CSS linear-gradient oder zwei <div>-Segment), keine API-Änderung (nutzt bestehende `used_percent`).

**Risiko:** keines (rein visuell, fallback: einfarbig wie heute).

---

### Idee B: **Tabular-nums + feste Spaltenbreiten** (Zahlensprünge verhindern)

**Was:** Alle Zahlen (TB, %, Dateien) mit `font-variant-numeric: tabular-nums` + feste Spaltenbreiten (z.B. `min-width: 4em` für Zahlen).

**Warum handwerklich:** Bei Poll-Updates (alle 6s) springen Zahlen nicht horizontal — Layout bleibt stabil. Wirkt ruhiger, professionell.

**Aufwand:** ~10 Zeilen (CSS-Klasse `.tabular-nums` + `min-width` auf Zahlen-Container).

**Risiko:** keines (rein visuell, ältere Browser ignorieren tabular-nums, Layout bleibt stabil).

---

**Summe Ideen A+B:** ~30 Zeilen, sofort in E2 umsetzbar, keine neuen APIs, keine Layout-Alternativen — nur handwerkliche Verfeinerung bestehender Elemente.
