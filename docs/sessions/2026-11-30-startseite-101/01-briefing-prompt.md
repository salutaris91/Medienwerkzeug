# Kreativteam-Vollplanung (`Modus: briefing`, `ohne plan-reviewer`) — Startseite überarbeiten & ent-KI-fizieren (`ROADMAP #101`, 2026-11-30)

## 1. Modus, Rollen & strikte Arbeitsgrenzen

- **Modus:** `Modus: briefing` — **`ohne plan-reviewer`** (der äußere Chat-Agent prüft `briefing.md` vor Freigabepunkt 2 selbst gegen `AGENTS.md` und alle Rohoutputs) und **niemals `rechercheur`** oder `repo-operator` aufrufen!
- **Arbeitsverzeichnis (`--dir`, strikte Pfadgrenze):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101`
  *(Ausschließlich Pfade unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101` lesen oder schreiben — niemals Pfade außerhalb referenzieren oder öffnen!)*
- **Zu konsultierende Subagenten (`produktberater`, `grafiker`, `advocatus`, `scout`):**
  Gib jedem Subagenten im `task`-Aufruf das vollständige Fakten- und Entscheidungspaket aus Abschnitt 2 & 3 mit, damit niemand das Repository flächig crawlt (`advocatus` hat `glob: deny`, `steps: 8–10`).
  **Wichtig zur Archiv-Hygiene:** Da `produktberater.md`, `grafiker.md`, `advocatus.md` und `scout.md` bereits die Rohoutputs der Beratungsrunde enthalten, speichere die ungekürzten Rohoutputs dieser Briefing-Ausarbeitung unter:
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/produktberater-briefing.md`
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/grafiker-briefing.md`
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/advocatus-briefing.md`
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/scout-briefing.md`

---

## 2. Verbindliche Kickoff-/FP1-Entscheidungen von Alex (wörtlich belegt, NIEMALS überstimmen!)

Nach Vorlage der Beratungssynthese (`/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/synthese.md`) und interaktiver visueller Varianten hat Alex in drei Schritten am `2026-11-30` den exakten Ziel-Zuschnitt (Freigabepunkt 1) festgelegt:

1. **Alex (Nachricht 1, 2026-11-30):**
   > „Also Option A finde ich wirklich am besten. Das einzige, wo ich sage, der Bereich zwischen den Projekten und der Bibliothek könnte noch ein bisschen besser getrennt sein, optisch. Ansonsten gefällt mir das ganz gut, sieht auf jeden Fall aufgeräumter aus.“
2. **Alex (Nachricht 2, 2026-11-30):**
   > „Ja, Variante A1 sieht am besten aus, aber aus System und Bestand können wir doch auch eine Kachel machen. Und vielleicht sollten wir das umbenennen in Medienbibliothek. Und ich finde, wir sollten die Überschrift irgendwie wieder mit reinnehmen, Medienwerkzeug, also dass irgendwie so dann drunter steht, Dein Medienwerkzeug. Es kann ja auch ganz ruhig, ganz aufgeräumt sein und wir dann gucken, dass der Rest dann da drunter kommt, aber dass es auch dann da, wo jetzt System und Bestand ist, auch so eine ähnliche Kachel bekommt. Es kann ja durchaus auch, dass es halt so so so getrennt ist, aber dass man sieht, dass es auch dann eben so eine Art Kachel ist, auch mit Kontrast eben.“
3. **Alex (Nachricht 3 — finale FP1-Freigabe & Klasse-B-Go, 2026-11-30):**
   > „Ich finde Variante K2 besser. Go für den Rest.“

### Was durch Alex' FP1-Entscheidungen feststeht (verbindlicher Zielzustand):

1. **Ziel-Architektur `#view-empty` (Option A in Variante K2 — genau 1 ruhiger Seitenkopf + 2 kontrastreiche Hauptkacheln):**
   - **Seitenkopf oben in `#view-empty`:** Ein ruhiger, schlichter Ansichtskopf **`Dein Medienwerkzeug`** (`<h2>Dein Medienwerkzeug</h2>` + kurze, ruhige 1-Zeilen-Unterzeile wie *„Neue Medien in der Inbox aufbereiten und den Zustand deiner Medienbibliothek im Blick behalten.“* — **kein** Kasten, **kein** Farbverlauf, **kein** Hero-Banner). Darunter bleibt das konditionale `#folder-size-warning`-Banner (nur noch bei echter Schwellenüberschreitung sichtbar!).
   - **Kachel 1 — `Deine Projekte` (`#card-smart-inbox`):**
     - Kontrastreiche Kachel (`--bg-card` mit sauberem Rahmen auf `--bg-base`), volle Breite der Detail-Ansicht.
     - Alle bestehenden `#99`-Smart-Inbox-Funktionen und Testverträge bleiben **100 % unangetastet erhalten**.
     - `outbox_bytes > 0` wird **neutral** (`var(--text-muted)`) dargestellt statt pauschal rot (`var(--danger)`); Warnfarbe erst bei Überschreitung von `threshOutbox` (Default `50 GB`), und `metrics_loading === true` löst **kein** rotes `#folder-size-warning`-Banner mehr aus.
     - Das tote `#dashboard-queue-compact` (`#queue-compact-spinner`, `#queue-compact-status-text`, `#btn-queue-compact-open`) entfällt ersatzlos.
     - **Keine** Quarantäne-Zeile auf der Startseite (bleibt sauber bei `ROADMAP #45`).
   - **Klarer vertikaler Abstand (`24–28 px`) zwischen Kachel 1 und Kachel 2.**
   - **Kachel 2 — `Medienbibliothek` (`#card-media-library`, Variante K2 — vollwertige zweite Kachel mit identischem Kachel-Kontrast `--bg-card` auf `--bg-base`, innen flach durch `1px`-Haarlinien gegliedert, OHNE verschachtelte Unter-Cards):**
     - **Kachel-Kopf:** Titel **`Medienbibliothek`** (`<h3>`), Status-Badge (z. B. `✓ Alles in Ordnung` / `● N Befunde` / `Prüfung läuft…` / `Noch nicht geprüft`), dezente Frische-Angabe (`Zuletzt geprüft vor …` aus `finished_at`) und rechts der Sekundär-Button `#btn-home-open-library` (`Bibliothek pflegen öffnen →`, als `.btn-secondary` statt konkurrierendem `.btn-primary`, ruft weiterhin `openLibraryView()` auf).
     - **Zeile 1 (Haarlinie oben) — Erfasster Bestand:** Kompakte Zahlenzeile aus dem gecachten `GET /api/nas/health-status` (`media_structure.movies.length` Filme · `media_structure.series.length` Serien · Summe `seasons[].episodes.length` Episoden, optional `(+N ignoriert)` bei `ignored_count > 0`, alles `tabular-nums`, ohne neuen Scan beim Laden!). Falls noch nie gescannt wurde (`status === "idle"` und kein `finished_at` / leerer Cache) oder Scan läuft: ehrlicher Einzeiler statt toter `–`-Boxen. *(Wichtig: Keine erfundene „Gesamtgröße“ im Bestand, da `health.py` Stückzahlen speichert — die Speichergröße steht direkt in Zeile 2 darunter!)*
     - **Zeile 2 (Haarlinie oben) — Bibliotheksspeicher (NAS):** Flache Horizontalzeile statt 140×140-Donut: Label (dynamisch `data.nas.name || "NAS"`), Pfad in Monospace, Belegungs-Text (`X TB von Y TB belegt · Z TB frei · P %`, bzw. sauberer SMB-Fallback bei `usage_unreliable` = `Z TB frei`), schmaler Fortschrittsbalken (`<progress>` oder CSS-Custom-Property-Balken mit Schwellenfarben `< 75 %` Akzent, `>= 75 %` Warnung, `>= 90 %` Gefahr). Falls `nas_status !== "connected"`, erscheint direkt darunter dezent die bestehende Diagnose-/Aktionszeile (`#hero-nas-connection-info` mit `#hero-nas-info-message`, `#btn-hero-connect-nas` für Desktop-Mount/`Einrichten` und `#btn-hero-refresh-nas` `Verbindung prüfen`); im gesunden Zustand (`nas_status === "connected"`) bleibt dieser Zusatzhinweis ausgeblendet, damit kein Rauschen entsteht! Die unverdrahtete Cloud-Box (`#backup-target-*`) und die doppelten Badges (`#hero-nas-badge`, `#hero-streamfab-badge`) entfallen.
     - **Zeile 3 / Fußbereich in Kachel 2 (Haarlinie oben, Variante K2!) — `<details id="conversion-details">` `Konvertierung & Optimierung`:** Standardmäßig **geschlossen** (`!open`). `<summary>` zeigt links Chevron + `Konvertierung & Optimierung` und rechts kompakt die einzeilige Zusammenfassung (`Ersparnis: X GB (-P %) · N Dateien · Ø R×`, bzw. `Noch keine Konvertierungen` bei `total_files === 0` — **niemals** `<button>` oder `<a>` innerhalb von `<summary>`!). Aufgeklappt zeigt der Body den 15-Balken-Verlauf (`#dashboard-bar-chart`) und die scrollbare Protokolltabelle (`#dashboard-history-tbody` in einem Wrapper mit `tabindex="0"`, `role="region"`, `aria-labelledby` und sticky `thead`), komplett ohne `rgba(255,255,255,0.01)`-Subcards.

2. **Header-, Docker-, Theme- & Sicherheits-Entscheidungen („Go für den Rest“):**
   - **Header-Reparatur & Docker-Konsistenz:** Fehlendes öffnendes `<div class="status-indicators">` in `gui/static/index.html` (vor `#header-queue-btn`, passend zum bestehenden `</div>` in Z. 308) wiederherstellen. `body.runtime-docker #nas-status-container` aus der `display: none !important`-Liste in `gui/static/style.css:2874` herausnehmen (`body.runtime-docker #btn-connect-nas` bleibt versteckt!), sodass Docker im Header dieselbe ehrliche NAS-Ampel (`#nas-badge`) zeigt wie Desktop (`check_nas_connection_details()` in `transfers.py:170–214` liefert den Docker-Volume-Status bereits fix und fertig!). In `renderDependencyStatus()` (`app.js:6696–6703`) den verwaisten Schreibzugriff auf `#hero-streamfab-badge` entfernen.
   - **Theme- & Hover-Ent-KI-fizierung:**
     - `.app-header` (`style.css:242–254`) von hartcodiertem `rgba(15, 23, 42, 0.8)` auf Theme-Tokens umstellen (mit solidem Fallback `background: var(--bg-surface);` vor `color-mix(in oklab, var(--bg-surface) 88%, transparent)` — niemals `in oklch` wegen Chromium-Bug 565837690!), sodass `superfood-light` keinen dunklen Navy-Bruch und keinen unlesbaren `.status-badge.neutral`-Chip mehr hat; Kontrast von `.status-badge.neutral` in allen 5 Themes ≥ 4.5:1 sichern.
     - `body.theme-apple-black .btn-primary` von unlesbarem Weiß-auf-Weiß-Gradient (`#ffffff -> #0071e3`) auf klaren Kontrast (`background: var(--accent)` `#0071e3` mit weißer Schrift) umstellen.
     - Globalen Pink-Violett-Hover auf `.btn-primary:hover` (`style.css:609–612`) durch theme-konsistenten Hover (`var(--accent-hover)` / `color-mix(in oklab, ...)`) ersetzen.
     - 800-px-Maus-Spotlight (`.card::before`) und Schwebe-Effekt (`transform: translateY(-2px)` auf `.card:hover`, `style.css:457–511`) auf statischen `.card`-Containern global abschalten (nur `.interactive-card` behält echten Klick-Hover) und `@media (prefers-reduced-motion: reduce)` wahren.
   - **XSS-/DOM-Sicherheit & Polling-Entwirrung:**
     - Alle 4 unescapten `innerHTML`-Stellen in `loadDashboard()` (`data.nas.error`, `item.codec`, `item.quality`, `error.message` sowie Bar-Chart-Tooltips und Tabellenzeilen in `app.js:6706–6879`) flächendeckend auf **`textContent` / explizite DOM-Erzeugung (`document.createElement`)** umstellen.
     - Doppelten `/api/stats`-Fetch bereinigen: In `updateHomepageData()` (`app.js:10469–10534`) den 6-s-`fetchStats()`-Aufruf und die toten `#hero-*`-Schreiber (`#hero-nas-progress`, `#hero-nas-usage-text`, `#hero-storage-label`, `#hero-saved-space`, `#hero-converted-files-text`) komplett entfernen; stattdessen `loadDashboard()` initial + bei `goHome()` + gezielt bei Abschluss eines Queue-Jobs (Übergang in `renderQueue`, wenn ein aktiver Job fertig wird) ausführen, sowie `loadHomeLibrarySummary()` (`GET /api/nas/health-status`, rein gecacht, kein Scan-Start!) initial + bei `goHome()` abrufen (nicht im 6-s-Poll!).
   - **Etappenschnitt:** **2 Etappen (`E1` und `E2`)**, jeweils klar innerhalb des ~80-KB-Diff-Budgets:
     - **E1:** Header-Markup & Docker-NAS-Ampel, Theme-/Hover-Ent-KI-fizierung über alle 5 Themes, Fehlalarm-Fixes (`outbox_bytes` & `metrics_loading`), Polling-Entwirrung, Entfernung von `#dashboard-queue-compact`, `#backup-target-*`, `#hero-nas-badge`, `#hero-streamfab-badge` & toten `#hero-*`-Schreibern, sowie `textContent`/DOM-API-Umbau in `loadDashboard()` + synchrones Cache-Busting (`?v=132` in `index.html`, `app.js` **und** `gui/static/js/film_wizard.js`!) + E1-Frontend-Tests.
     - **E2:** Ruhiger Seitenkopf `Dein Medienwerkzeug` + Umbau der unteren Startseiten-Bereiche zur einzelnen kontrastreichen Kachel 2 **`Medienbibliothek`** im **Variante-K2-Zuschnitt** (verschmolzener Bestand & Prüfzustand aus gecachtem `GET /api/nas/health-status`, flache NAS-Speicherzeile inkl. konditionalem `#hero-nas-connection-info` bei Offline/Unkonfiguriert statt 140×140-Donut, integrierte geschlossene `<details>`-Fußzeile `Konvertierung & Optimierung` mit `tabular-nums` und barrierefreier Tabelle) + synchrones Cache-Busting (`?v=133` in `index.html`, `app.js`, `film_wizard.js`) + Doku-Nachzug (`ROADMAP.md` `#101` & `#99`-Randbefunde) + E2-Frontend-Tests.

---

## 3. Verifizierte technische Leitplanken & Testverträge (unbedingt ins Briefing übernehmen!)

1. **Unantastbare Smart-Inbox-Verträge (`tests/frontend/inbox_comfort_e3.test.js` Z. 521–528, `inbox_group*.test.js`, `inbox_sort.test.js`, `film_queue.test.js`, `roadmap_94_live_search.test.js`, `inbox_loading_state.test.js`):**
   - Folgende IDs und Klassen müssen exakt erhalten bleiben: `#view-empty`, `#card-smart-inbox`, `#btn-paths-clean-trigger` (`class="btn btn-secondary btn-xs"` mit Text `Inbox &amp; Outbox aufräumen…`), `.workspace-paths-compact`, `.workspace-path-row`, `.workspace-path-label`, `.workspace-path-value`, `.workspace-path-size`, `#inbox-path-display`, `#outbox-path-display`, `#inbox-size-display`, `#outbox-size-display`, `#btn-open-inbox`, `#btn-open-outbox`, `#smart-inbox-filter-bar`, `#smart-inbox-sort-bar`, `#smart-inbox-bulk-actions`, `#smart-inbox-list`.
2. **Synchroner 3-Datei-Cache-Busting-Vertrag (`tests/frontend/cache_busting.test.js`, `roadmap_94_live_search.test.js`, `roadmap_95_queue_control.test.js`, `roadmap_97_folder_picker_sync.test.js`, `remove_youtube_e2.test.js`):**
   - Jede Erhöhung von `?v=` muss **gleichzeitig** in `gui/static/index.html` (`style.css?v=…` Z. 9 & `app.js?v=…` Z. 2354), `gui/static/app.js` (alle 12 ES-Modul-Imports Z. 1–12) **und** `gui/static/js/film_wizard.js` (alle 3 ES-Modul-Imports Z. 1–6) erfolgen! Deshalb muss `gui/static/js/film_wizard.js` in **beiden** Etappen (`E1` und `E2`) in `Erlaubte Dateien` stehen.
3. **Verifiziertes Antwortschema von `GET /api/nas/health-status` (`gui/api/nas_api.py:595`, `gui/core/health.py:55–68, 753–829, 1026–1037, 1264–1295`):**
   - Liefert ohne neuen Scan sofort den gecachten Zustand:
     - `status`: `"idle"` | `"running"` | `"done"` | `"error"` | `"cancelled"` (wenn `_read_cache()` Treffer hat, kommt der gespeicherte Status z. B. `"done"`/`"cancelled"` zurück; ohne Cache `"idle"` mit `finished_at: null`).
     - `progress`: `0..100`, `message`: `str`, `finished_at`: Unix-Sekunden (`float` oder `null`), `error`: `str | null`.
     - `summary`: `{"critical": int, "warning": int, "info": int}`, `issues`: `list`, `ignored_count`: `int`.
     - `media_structure`: `{"movies": [...], "series": [{"seasons": [{"episodes": [...]}]}]}` → Filme = `movies.length`, Serien = `series.length`, Episoden = Summe aller `ep` über `series[].seasons[].episodes[]` (defensiv gegen fehlende Arrays absichern!).
4. **`modern-web-guidance`-Pflichten (aus `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/marktrecherche.md`):**
   - Natives `<details>`/`<summary>`: Niemals `<button>` oder `<a>` in `<summary>` verschachteln; bei `list-style: none` sichtbaren Richtungs-Chevron (`::before` / Inline-Span) bereitstellen; in Node-/Mock-DOM-Tests Zustand über `detailsEl.open` bzw. `hasAttribute("open")` prüfen.
   - Scrollbarer Protokolltabellen-Container: `tabindex="0"`, `role="region"`, `aria-labelledby="<id>"`, `thead { position: sticky; inset-block-start: 0; }`.
   - `color-mix()`: Immer `in oklab` (niemals `in oklch` mit Neutralfarben, Chromium-Bug `565837690`) plus vorhergehende Fallback-Eigenschaft (`background: var(--bg-surface);`) für ältere Browser.

---

## 4. Pflicht-Zielartefakte & Formatvorgaben

Erstelle jetzt ohne Vorab-Stopp (alle Fakten und FP1-Entscheidungen von Alex liegen vollständig vor!) die beiden Zielartefakte unter folgenden exakten Pfaden:

1. **Technisches Briefing:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/briefing.md`
   - Exakt nach `FEATURE_BRIEFING.template.md`:
     - YAML-Frontmatter oben:
       ```yaml
       ---
       kind: plan
       status: draft
       roadmap_item: 101
       session: 2026-11-30-startseite-101
       fp1_approved_by: alex
       fp1_approved_on: 2026-11-30
       fp1_approval_quote: "Also Option A finde ich wirklich am besten. Das einzige, wo ich sage, der Bereich zwischen den Projekten und der Bibliothek könnte noch ein bisschen besser getrennt sein, optisch. [...] Ja, Variante A1 sieht am besten aus, aber aus System und Bestand können wir doch auch eine Kachel machen. Und vielleicht sollten wir das umbenennen in Medienbibliothek. Und ich finde, wir sollten die Überschrift irgendwie wieder mit reinnehmen, Medienwerkzeug, also dass irgendwie so dann drüber steht, Dein Medienwerkzeug. [...] Ich finde Variante K2 besser. Go für den Rest."
       approved_by: alex
       approved_on: YYYY-MM-DD
       approval_quote: "<Alex' Freigabe wörtlich nach Freigabepunkt 2>"
       ---
       ```
     - `## 1. Problemstellung`
     - `## 2. Zielnutzer`
     - `## 3. Akzeptanzkriterien` (präzise, als ausführbare Frontend-/Konsistenztests formulierte Kriterien `E1-AK1`… und `E2-AK1`… inkl. Browser-Probe über alle 5 Themes)
     - `## Etappen` (`E1` und `E2`, jeweils mit `Ziel`, `Akzeptanzkriterien`, exakter flacher Pfadliste unter `Erlaubte Dateien`, separaten `Hinweise zu den erlaubten Dateien`, `Diff-Schätzung` ≤ 80 KB und `Abbruchkriterium`)
     - `## ADR-Blöcke` (4–6 prägnante ADRs mit `Entscheidung` / `Alternativen` / `Begründung` / `Konsequenzen`)
     - `## 4. Bewusst verworfen (Scope-Eingrenzung)` (inkl. Abgrenzung zu `ROADMAP #45`, `#17`, `#71`, Option B, Option C, Variante K1, Quarantäne-Zeile, Gamification/Ringe)
     - `## Dissens- und Bedenkendokumentation (Pflicht)` (alle Debattenpunkte aus Beratungs- & Briefing-Runde mit Rollen-Zuordnung `[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]` und deren Auflösung)
     - `## 5. Quellen, Referenzen & Lizenzen` (alle Referenz-Apps aus `marktrecherche.md` als reine Inspiration + `modern-web-guidance` + `0` neue Drittanbieter-Abhängigkeiten + bestehende Lucide-SVGs)
2. **Zusammenfassung für Alex (Freigabepunkt 2):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101/docs/sessions/2026-11-30-startseite-101/ALEX_ZUSAMMENFASSUNG.md`
   - Exakt nach `ALEX_ZUSAMMENFASSUNG.template.md`: maximal eine Bildschirmseite, klare Alltagssprache ohne unerklärten Fachjargon (`## Was wird gemacht?`, `## Warum?`, `## Risiken in Klartext`, `## Offene Fragen an dich`, `## Deine Entscheidung` mit offenen Checkboxen `[ ]` — niemals stellvertretend für Alex abhaken!).
3. **Strikte Leitplanken:**
   - **Keine** Änderungen an Produktiv- oder Testcode.
   - `status: draft` im Briefing belassen (Freigabepunkt 2 gehört ausschließlich Alex!).
   - Ausschließlich unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/startseite-101` lesen/schreiben.
