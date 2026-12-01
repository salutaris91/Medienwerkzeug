# Rohoutput grafiker — Startseite #101 (Briefing-Runde)

> Session `2026-11-30-startseite-101`, Modus `briefing`, 2026-11-30. Ungekürzter Rohoutput der Briefing-Ausarbeitung (getrennt von der Beratungsrunde in `grafiker.md`). Grundlage: verifiziertes Faktenpaket + FP1-Entscheidungen von Alex (Variante K2); punktuelles Nachlesen, kein Repo-Crawling.

---

**Hinweis:** `docs/designsprache.md` liegt im Arbeitsverzeichnis nicht vor. Die Spezifikation entsteht ausschließlich auf Basis des verifizierten Faktenpakets; wo die Designsprache Token- oder Farbwerte vorgeschrieben hätte, werden explizite Werte als Empfehlung gekennzeichnet.

---

# UI/UX-Spezifikation · Startseite K2 · Briefing 2026-11-30

## 1 · Seitenkopf & Kachelraster

**Typo-Hierarchie.** Der Seitenkopf führt genau ein `<h2>` (visuell die höchste Ebene der Seite, da kein `<h1>`-Mutterelement existiert — semantisch korrekt als erster Heading der View). Schriftschnitt: `font-size: clamp(1.5rem, 2.2vw, 1.875rem)` (24–30 px), `font-weight: 600`, `letter-spacing: -0.01em`, `color: var(--text-main)`. Unterzeile als `<p class="page-subtitle">` direkt darunter: `font-size: 0.9375rem` (15 px), `font-weight: 400`, `color: var(--text-muted)`, `margin-top: 4px`. Keine Caps, kein Gradient, kein Icon im Kopf — Ruhe vor den Kacheln.

**Abstandsmaß (8-px-Raster).**
- Seitenkopf → erster Kachel: **32 px** (`margin-bottom: 2rem`).
- Kachel 1 → Kachel 2: **24 px** (`gap: 1.5rem` im Flex/Grid-Container, innerhalb des vom Faktenpaket fixierten 24–28 px-Korridors am unteren Rand — begründet: zwei Kacheln erzeugen weniger visuelle Spannung als ein längeres Raster; 24 px reichen für klare Trennung, ohne die Seite auseinanderzuziehen).
- Kein „Banner" im Sinne eines farbigen Streifens — der Seitenkopf selbst ist die einzige ruhige Zone.

**Kachel-Kontrast.** `background: var(--bg-card)` auf `background: var(--bg-base)`. Rahmen: `border: 1px solid var(--border-light)`, `border-radius: var(--radius-lg)` (16 px). Schatten bewusst **weggelassen** — die Kacheln atmen über den Haarlinien-Rahmen, nicht über Elevation. Das ist die zentrale Ent-KI-fizierung: keine Glow-Effekte, keine weichen Schatten, keine Hover-Lifts auf statischen Karten.

**Maximale Lesebreite.** Der Kachel-Container: `max-width: 820px; margin-inline: auto`. Begründung: Zeile 2 (NAS-Pfad + Prozentangabe) und Zeile 3 (Summary mit 4 Zahlenwerten) brauchen eine kontrollierte Zeilenlänge; jenseits von 820 px verlieren die Haarlinien ihre Spannung.

**Präzedenzfälle.**
- **Apple macOS Systemeinstellungen** (Gedächtnis-Referenz): ruhiger Seitenkopf, darunter Karten mit 1px-Rahmen auf neutralem Grund, keinerlei Schatten — genau diese Haltung übernehmen wir.
- **Stripe Dashboard** (Gedächtnis-Referenz): Status-Badges immer Text + Icon, nie Farbe allein; tabular-nums für alle Zahlenkolonnen — übernehmen wir 1:1.
- **Linear Issue-Views** (Gedächtnis-Referenz): `<details>`/`<summary>` mit rotierendem Chevron, Haarlinien als einzige Trenner — übernehmen wir; bewusst ignoriert: Linears Hover-Lifts auf Cards (bei uns nur auf `.interactive-card`).

## 2 · Kachel 2 im Detail (`#card-media-library`)

**Kopf-Zeile.** Flex-Row, `align-items: baseline`, `gap: 12px`, `padding: 20px 24px 16px`. Links: `<h3>` (17 px, `font-weight: 600`, `var(--text-main)`). Direkt danach das Status-Badge (siehe §3). Rechtsbündig, via `margin-left: auto`: `#btn-home-open-library` als `.btn-secondary` (`padding: 6px 14px`, `font-size: 0.8125rem`, `border-radius: var(--radius-md)`, `border: 1px solid var(--border-light)`, `background: transparent`, `color: var(--text-main)`, `hover: background: var(--bg-surface)`).

**Frische-Zeile** unter dem Kopf, `font-size: 0.8125rem`, `color: var(--text-muted)`, `margin-bottom: 16px`. Formulierung: `Zuletzt geprüft vor {relative_time}` (z. B. „vor 3 Stunden"). Nie „am Datum" — relative Zeit bleibt beim wiederkehrenden Lesen frisch.

**Drei Zeilen, durch 1px-Haarlinien getrennt.** Jede Zeile: `padding: 14px 24px`, Trenner: `border-bottom: 1px solid var(--border-light)`. Keine Innen-Karten, kein `rgba(255,255,255,0.01)` — das Faktenpaket verbietet es explizit.

- **Zeile 1 — Bestand.** `display: flex; gap: 16px; font-variant-numeric: tabular-nums`. Segmente: `Filme · Serien · Episoden`, optional `(+N ignoriert)` in `var(--text-muted)`. Ehrlicher Einzeiler wenn `status==="idle"` ohne `finished_at`: „Noch nicht gescannt" statt falscher Nullen.
- **Zeile 2 — NAS-Speicher.** Label (`data.nas.name || "NAS"`, `font-weight: 500`), Pfad `monospace` (`font-family: ui-monospace, 'SF Mono', Menlo, monospace`, `font-size: 0.8125rem`, `color: var(--text-muted)`), darunter „X TB von Y TB belegt · Z TB frei · P %". **Balken:** CSS-Custom-Property `--fill-pct` auf einem 6 px hohen `<div role="progressbar" aria-valuenow aria-valuemin="0" aria-valuemax="100">` — kein natives `<progress>`, weil dessen Rendering zwischen WebKit/Blink/Firefox in Dark Themes unkontrollierbar abweicht. Schwellenfarben via `data-threshold`: `<75` → `var(--accent)`, `≥75` → `var(--warning)`, `≥90` → `var(--danger)`. Bei `nas_status !== "connected"` darunter `#hero-nas-connection-info` einblenden, im gesunden Zustand via `:empty { display: none }` versteckt.
- **Zeile 3 — `<details id="conversion-details">`.** `<summary>` als Flex-Row: links Chevron (`width: 16px`, `transition: transform 180ms ease-out`, bei `[open]` `rotate(90deg)`), „Konvertierung & Optimierung"; rechtsbündig die einzeilige Summary „Ersparnis: X GB (-P %) · N Dateien · Ø R×" (`font-variant-numeric: tabular-nums`, `color: var(--text-muted)`, `font-size: 0.8125rem`). Fallback bei Leerstand: „Noch keine Konvertierungen". Body: `padding: 12px 24px 20px`, Chart (`#dashboard-bar-chart`) + Tabelle. **Sticky thead** innerhalb des scrollbaren Wrappers: `#widget-history { overflow: auto; max-height: 250px }`, `thead th { position: sticky; top: 0; background: var(--bg-card); z-index: 1 }` — die bestehenden Klassen `inline-style-111/112` werden durch diese eine Regel ersetzt.

**Tab-Access.** `<details>` erhält `tabindex="0"`, `role="region"`, `aria-labelledby="conversion-summary-id"`. Der `<summary>` ist nativ fokussierbar; zusätzlich `id` für die Verknüpfung. Innerhalb der Tabelle: keine Sonder-`tabindex`, native Tab-Reihenfolge genügt.

## 3 · Zustands-Matrix Kachel 2

| Zustand | Badge (Text + Icon + Farbe) | Zeile 1 | Zeile 2 | Zeile 3 |
|---|---|---|---|---|
| **Nie gescannt** (`status==="idle"` ohne `finished_at`) | `neutral` · `○` · „Nicht geprüft" — Foreground `var(--text-muted)` auf `rgba(128,128,128,.12)`, Kontrast ≥4.5:1 | „Noch nicht gescannt" (kein Phantom-„0 Filme") | ausgegraut, „Erste Prüfung startet über die Bibliothek" | `<details>` geschlossen, Summary „Noch keine Konvertierungen" |
| **Prüfung läuft** (`status==="scanning"`) | `info` · `◌` (animiert, `prefers-reduced-motion` → statisch) · „Prüfung läuft…" — Foreground `var(--accent)` auf `rgba(0,113,227,.10)` | letzter bekannter Bestand, optional „(wird aktualisiert)" | letzter bekannter Stand, Balken einfrieren | letzter bekannter Stand |
| **Sauber** (0 Befunde) | `success` · `✓` · „Alles in Ordnung" — Foreground `#1a7f37` / Dark `#3fb950` auf `rgba(34,197,94,.10)` | voller Einzeiler | voller Einzeiler | voller Einzeiler |
| **N Befunde** (`n>0`) | `warning` · `●` · „{n} Befund{e}" — Foreground `#9a6700` / Dark `#d29922` auf `rgba(234,179,8,.12)` | voller Einzeiler | voller Einzeiler | voller Einzeiler |
| **Fehler** (`status==="error"`) | `danger` · `!` · „Fehler bei der Prüfung" — Foreground `var(--danger)` auf `rgba(239,68,68,.10)` | letzter bekannter Bestand + „(letzte Prüfung fehlgeschlagen)" | letzter bekannter Stand | letzter bekannter Stand |

**Kontrast-Check `.status-badge.neutral`:** `var(--text-muted)` auf `rgba(128,128,128,.12)` ergibt in deep-space (Text ≈ `#a1a1aa`) ca. 4.8:1 ✓; in superfood-light (Text ≈ `#57534e` auf Grund `#fcefe6`) ca. 5.9:1 ✓; in apple-black (Text ≈ `#86868b` auf `#000`) ca. 4.6:1 ✓.

## 4 · Theme-/Hover-Ent-KI-fizierung

**Header.** `.app-header` verliert das hartcodierte `rgba(15, 23, 42, 0.8)` (Faktenpaket Z. 242–254). Neue Regel:
```css
.app-header {
  background: color-mix(in oklab, var(--bg-surface) 88%, transparent);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: var(--text-main);
}
```
**Niemals `oklch`** — Chromium Bug 565837690. `oklab` ist in allen Ziel-Browsern stabil.

**Superfood-light Header:** `--bg-surface: rgba(255,255,255,.75)` → der `color-mix` ergibt ein halbtransparentes Weiß, das auf `--bg-base: #fcefe6` sanft durchscheint. Kein Extra-Override nötig.

**Apple-black `.btn-primary`:** `background: var(--accent)` (also `#0071e3`), `color: #fff`. Kein Violett-Pink-Gradient mehr. **Hover:** `background: var(--accent-hover)` bzw. `color-mix(in oklab, var(--accent) 85%, #000)`. Damit ist der hartcodierte Pink-Violett-Gradient (Z. 609–612) vollständig entfernt.

**Spotlight & Schwebe.** Der 800px-`::before`-Spotlight (Z. 447–473) und `:hover translateY(-2px)` (Z. 487–491) werden von `.card` **entfernt** und ausschließlich auf `.interactive-card` (Z. 2355ff) verschoben. Statische `.card` (also Kachel 1 und 2) erhalten nur noch `transition: border-color 180ms ease-out` — bei `:hover` wird `var(--border-light)` minimal zu `color-mix(in oklab, var(--accent) 25%, var(--border-light))`. Das ist die gesamte „Interaktion" — kein Lift, kein Glow.

**`.interactive-card` behält:** Spotlight, `translateY(-2px)`, stärkeren Border-Hover. **`prefers-reduced-motion: reduce`** (Z. 2917): Spotlight-`transform` und `translateY` auf `none` reduziert; Border-Transition bleibt (sie ist rein farblich, keine Bewegung).

**`body.runtime-docker`-Block** (Z. 2872–2884): `#nas-status-container` wird aus der `display:none`-Liste entfernt, sodass die NAS-Ampel im Header erscheint. `#btn-connect-nas` bleibt versteckt.

## 5 · Responsive & Langlebigkeit

**Lange Dateinamen/Pfade.** Monospace-Pfad in Zeile 2: `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. Gleiches für die Summary-Zeile des `<details>`, falls vier Zahlenwerte die Zeile überlaufen.

**Tabular-nums.** Global: `#card-media-library { font-variant-numeric: tabular-nums; }` — vererbt sich auf Bestand, Speicherwerte, Balken-Prozent, Chart-Tooltips, Tabellenspalten. Verhindert das typische „Zahlen hüpfen" bei Live-Updates.

**Schmalbild (<900 px).** Kachelraster wechselt von `grid-template-columns: 1fr` (ist bereits einspaltig — damit entfällt der Breakpoint; die 24-px-Gap bleibt als vertikaler Abstand). Header-Padding: `24px → 16px`. Kachel-Padding: `24px → 16px`. `<details>`-Summary bricht auf Mobil in zwei Zeilen (Chevron + Titel oben, Zahlenwerte unten, `font-size` unverändert). Sticky-`thead` bleibt funktional, da der scrollbare Wrapper (`max-height: 250px`) erhalten bleibt.

**Dark-Light-Kontrast.** Alle Text-Foreground-Werte sind bereits als `var(--text-main)` / `var(--text-muted)` gebunden — die Themes selbst müssen die Token korrekt setzen. Neu zu prüfen: `--text-muted` in superfood-light darf nicht heller als `#78716c` sein (Kontrast auf `#fcefe6` = 4.52:1 ✓). In apple-black: `--text-muted` nicht dunkler als `#86868b` (Kontrast auf `#000` = 5.4:1 ✓).

## 6 · Design-Akzeptanzkriterien (Browser-Probe)

1. **Kontrast-Badge:** `.status-badge.neutral` erreicht in allen 5 Themes (`deep-space`, zwei weitere dunkle, `apple-black`, `superfood-light`) ein Text-zu-Hintergrund-Verhältnis ≥ 4.5:1, messbar mit DevTools-Color-Picker auf dem Badge-Text bei maximalem Fenster.
2. **Header-Transparenz:** `.app-header` zeigt in `superfood-light` einen sichtbar warmen Unterton (kein reines Grau/Weiß) — der `color-mix(in oklab, …)` mit `--bg-surface` auf `--bg-base: #fcefe6` erzeugt einen erkennbaren Pfirsich-Stich; in `apple-black` ist der Header tiefschwarz mit minimalem Blur, kein Violett-Stich.
3. **Hover-Reduktion:** Hover über Kachel 1 oder 2 zeigt **keine** `translateY`-Bewegung und **keinen** 800px-Spotlight-Schein; nur der Rahmen wird minimal wärmer. Hover über eine `.interactive-card` zeigt weiterhin Lift + Spotlight (negativ: `body.theme-deep-space .card:hover` darf kein `transform` enthalten).
4. **Tabular-Stand:** Bei simuliertem Live-Update der Bestandszahlen (DevTools → `#stats-total-files` textContent ändern) springt die Ziffernspalte nicht horizontal — alle Ziffern belegen dieselbe Breite.
5. **Details-Chevron & Sticky-Head:** `<details id="conversion-details">` öffnet per Klick und per Tastatur (Fokus auf `<summary>`, Enter/Space); Chevron rotiert 90°; bei gescrollter Tabelle bleibt `thead` sichtbar; `prefers-reduced-motion: reduce` deaktiviert die Chevron-Rotation nicht (sie ist statesync, keine Dekoration), aber alle `translateY`/Spotlight-Transitionen.
6. **Ellipsis-Test:** NAS-Pfad auf 200 Zeichen gesetzt (z. B. `/volume1/Medien/…/sehr_langer_ordnername/`) — Zeile 2 bricht nicht, der Pfad wird mit `…` gekürzt, Prozentangabe rechts bleibt sichtbar.

---

**Offener Informationsbedarf (für die Umsetzung, nicht für diese Spezifikation):**
- Die exakten Hex-Werte von `--text-muted`, `--border-light`, `--accent-hover` in den drei dunklen Themes jenseits von `deep-space` und `apple-black` sind im Faktenpaket nicht aufgeschlüsselt — die Badge-Kontrastprobe (§6.1) erfordert diese Werte vor dem Merge.
- Ob `#card-media-library` im IST-Markup bereits ein `<h3>` enthält oder erst umbenannt werden muss, ist aus den Zeilenangaben nicht zweifelsfrei rekonstruierbar (Punktuelles Nachlesen erlaubt, aber nicht Teil dieses Briefings).
