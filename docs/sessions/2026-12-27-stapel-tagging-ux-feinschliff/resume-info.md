# Nachlieferung zum Informationsbedarf (`--session ses_d49bae4f4ffenUurjBh643RDtw`)

Alle angeforderten Punkte aus `## A.` (verifizierte Code-Fakten + 4 synthetische, 100 % PII-freie UI-Screenshots) sowie Alex' verbindliche Antworten zu `## B.` liegen nun vollständig vor. Bitte konsolidiere die bereits vorliegenden Beiträge und konsultiere **gezielt die betroffenen Rollen (`produktberater`, `grafiker`, `advocatus`)** ein einziges Mal kurz nach, damit sie ihre Empfehlungen auf Basis dieser Fakten und Screenshots schärfen — und schreibe anschließend die finale Synthese nach:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/synthese.md`.

*(Hinweis: Rohoutputs werden wieder mechanisch via `--extract-raw-dir` mit `## Aufruf 1` / `## Aufruf 2` extrahiert — bitte nicht manuell abtippen. Kein `briefing.md`, keine Code-Änderungen.)*

---

## 1. Alex' verbindliche Antworten zu `## B.` (2026-12-27)

1. **Auswahl-Policy bestätigt:**
   - Alex stimmt der empfohlenen Regel ausdrücklich zu (*„Die Regel passt für mich so, finde ich auch sinnvoll.“*):
     - Solange noch kein Titel manuell an-/abgehakt (und keine Auswahlaktion geklickt) wurde (`auto`), folgt die Vorauswahl automatisch den echten Filtern (FSK, Genres, Kinder-Vorausschluss, Typ, Status, Reset) — ohne gelben Warnbalken.
     - Die **Titelsuche** verändert die Auswahl **nicht** (filtert nur die Anzeige).
     - Nach manuellem Haken oder Auswahlaktion (`manual`) bleibt die Auswahl bei weiteren Filterwechseln geschützt; ausgeblendete gewählte Titel werden klar gezählt + *„Nur sichtbare behalten“*.
   - **Wichtigstes Anliegen von Alex:** Es muss **jederzeit glasklar sichtbar sein, was genau angewendet wird** — inkl. sichtbarer vs. insgesamt ausgewählter Anzahl (z. B. *„X von Y im aktuellen 200er-Block ausgewählt (Z sichtbar)“* / klares Label am Anwenden-Button).
2. **Typische Stapel-Größe & realer 200er-Block-Schmerzpunkt (wichtig!):**
   - Alex trifft im Alltag regelmäßig auf **> 200 Titel** (ganze Kategorien mit 200er-Blöcken) — und das hat im Handtest konkret verwirrt:
     - **(a) 200er-Block verständlich erklären:** Es muss sofort klar sein, dass „Vorschau / Anwenden“ immer den **aktuell geladenen 200er-Block** betrifft und wie man zum nächsten Block weitergeht.
     - **(b) „Bereits vorhanden“ aus dem 200er-Block ausblenden können (neues reales Praxisbedürfnis):** Alex meldet: *„ich muss auch sozusagen die ausblenden können, die bereits schon drauf sind, sonst kommen die nämlich in dem 200er Block wieder und ich muss auf den nächsten gehen und so weiter.“*
       - **Verifizierter Code-Fakt dazu (`gui/core/tags_batch.py:299-302`):** In `profile_gap` (Familien-Check) filtert das Backend `already_present` bereits **vor** dem `items[offset : offset + 200]`-Schnitt heraus. In `category`, `folder` und `collection` landen dagegen `already_present`-Titel **mit** in den ersten 200 Einträgen — ein reiner Frontend-Statusfilter versteckt sie nur optisch innerhalb dieser 200, lässt aber untagged Titel von Platz 201+ nicht nachrücken!
       - **Auftrag an die Rollen:** Bitte bewertet konkret, ob wir für diesen Punkt eine **kleine, rein additive Backend-Option** (z. B. Schalter *„Bereits getaggte ausblenden“* / `only_missing: true`, Standard an oder optional wählbar) direkt mit in diesen UX-Feinschliff aufnehmen oder als klaren Folge-Quick-Win einordnen sollen (falls ihr ihn direkt empfehlt, bitte kurz Risiko/Aufwand benennen).
3. **Bewusst zurückgestellte Anschluss-Idee (NICHT in dieser Runde bauen, nur als ROADMAP-Hinweis vermerken):**
   - Alex wünscht sich perspektivisch (explizit *„aber das kann man auch später machen“*), dass Titel, die er bewusst abgewählt / nicht getaggt hat (*„bewusst beim letzten Mal nicht ausgewählt“*), beim nächsten Mal nicht wieder ganz oben auftauchen oder nach unten sortiert werden können. Bitte nur als spätere ROADMAP-Idee einordnen, nicht in den aktuellen Feinschliff mischen.
4. **Klarstellung zu Punkt 7 („Favoriten-Tags“):**
   - *„Favoriten-Tags (1-Klick-Knöpfe)“* ist ausdrücklich der **neue, verständlichere Name für die bestehenden Schnell-Tags (`quick_tags`)** — kein zweites Konzept und **kein `localStorage`**: `quick_tags` werden bereits heute serverseitig in `data/settings.json` über `POST /api/settings` gespeichert und synchronisiert (`tags_settings_ui.js`, `tags_manage_ui.js`, `tags_modal_ui.js`, `tags_batch_ui.js`).

---

## 2. Verifizierte Code- & UI-Fakten zu `## A.`

1. **Synthetische, 100 % PII-freie UI-Screenshots (live aus dem Worktree in `theme-nordic-slate` bei `1360×900` gerendert):**
   - Leerzustand inkl. 4× `0`-Badges, langem NFO-Hinweis, „Vorschau berechnen“ im Footer und leuchtendem `:disabled` Apply-Button:
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/screenshots/01-idle-disabled.png`
   - Vorschau mit `> 200` Treffern (`total_found: 280`, sichtbarem Pager & ruhigem Limit-Banner, ungefiltert):
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/screenshots/02-preview-200block-unfiltered.png`
   - Gefilterte Vorschau (`FSK ≤ 6`) mit gelbem Warnbalken (`Achtung: 9 ausgewählte Titel ausgefiltert.` + *„Nur sichtbare behalten“*) und Pager:
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/screenshots/03-preview-filtered-hidden-warn.png`
   - Aktuelle Werkzeug-Karte (`#widget-tags-batch`) mit heutiger Button-Reihenfolge:
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/screenshots/04-tools-card.png`
2. **Familien-Check-Topologie (verifiziert in `index.html:1195,2686` & `tags_batch_ui.js:114,264-285`):**
   - Kein eigenes Modal! Der Button `#btn-open-tags-family-check` auf der Werkzeug-Karte ruft `open({ initialScope: 'profile_gap' })` auf und öffnet dasselbe `#modal-tags-batch-preview` mit vorausgewählter Option `profile_gap` im `<select id="tags-batch-scope-select">`.
   - `syncScope()` blendet dann `#tags-batch-target-profile-gap-wrap` (Auswahl *Kinder-Profil* + *Kategorie opt.*) ein und blendet `#tags-batch-tags-section` (die Tag-Auswahl) aus, weil das gewählte Kinder-Profil das Ziel-Tag eindeutig vorgibt.
3. **Pager- & Apply-Semantik (verifiziert in `gui/core/tags_batch.py:299-303,335-370` & `tags_batch_ui.js:238-262`):**
   - `POST /api/nas/tags-batch/preview` liefert max. `MAX_BATCH_ITEMS = 200` Einträge (`items[offset : offset + 200]`) samt `summary.total_found`, `offset`, `has_more`, `limit_warning`.
   - `POST /api/nas/tags-batch/apply` verarbeitet bei übergebenem `emby_ids` **ausschließlich** die konkret gesendeten `emby_ids` (gedeckelt auf max. `200`).
   - Im Frontend ist die Auswahl (`selIds`) **block-lokal** (ein Blockwechsel via `btn-tags-batch-next-page`/`prev-page` ruft `runPreview({ offset })` → `inv(off > 0)` → leert `selIds` und wählt die neuen `will_add`-Titel des nächsten Blocks vor).
   - Hinweis an `[produktberater]`: In `tags_batch_ui.js` werden Vorschau-Daten serverseitig bereits komplett für den Block geholt; lokales An-/Abhaken einzelner Checkboxen ändert **nicht** die Vorschau-Abfrage und muss **keinen** neuen Server-Preview erzwingen (das wäre bei jedem Einzelhaken kontraproduktiv — nur Scope/Tag-Änderungen invalidieren die Vorschau; lokales Anhaken aktualisiert sofort `selIds` und den Zähler am Apply-Button).
4. **Aktuelle Button-Texte, Footer & ARIA (verifiziert in `index.html:2686` & `style.css:6530`):**
   - Apply-Button `#btn-tags-batch-apply`: statischer Text `Tags jetzt anwenden`, initial `disabled`.
   - Footer `.mw-tb-ft`: `display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;` (keine feste Höhe, bricht sauber um).
   - `#tags-batch-selection-count` und `#tags-batch-hidden-selected-warn` haben `role="status"`, aber noch **kein** `aria-live="polite"`.
   - Tag-Eingabe im Stapel-Dialog (`#tags-batch-free-input`) ist bereits eine zugängliche Combobox mit `role="listbox"` (`attachTagAutocomplete()`), kein `<select>`.
5. **Vollständige 5-Theme-Farbtoken-Tabelle (`gui/static/style.css:57-188`):**
   - **`body.theme-deep-space` (Dark Default):** `--bg-surface: #18181b`, `--bg-input: #27272a`, `--border-light: rgba(255,255,255,0.16)`, `--primary: #3b82f6`, `--accent: #2563eb`, `--text-main: #f8fafc`, `--text-muted: #94a3b8`, `--text-on-primary: #ffffff`
   - **`body.theme-nordic-slate` (Dark Blue/Teal):** `--bg-surface: #151d30`, `--bg-input: rgba(0,0,0,0.25)`, `--border-light: rgba(255,255,255,0.16)`, `--primary: #0ea5e9`, `--accent: #10b981`, `--accent-gradient: linear-gradient(135deg,#0ea5e9,#10b981)`, `--text-main: #f1f5f9`, `--text-muted: #94a3b8`
   - **`body.theme-amber-warmth` (Dark Warm):** `--bg-surface: #1f1410`, `--bg-input: rgba(0,0,0,0.25)`, `--border-light: rgba(255,255,255,0.16)`, `--primary: #f59e0b`, `--accent: #d97706`, `--text-main: #fef3c7`, `--text-muted: #c8a47a`
   - **`body.theme-apple-black` (OLED Black):** `--bg-surface: #111112`, `--bg-input: rgba(255,255,255,0.04)`, `--border-light: rgba(255,255,255,0.18)`, `--primary: #ffffff`, `--accent: #0071e3`, `--text-main: #f5f5f7`, `--text-muted: #86868b`
   - **`body.theme-superfood-light` (Light):** `--bg-surface: #f4e6da`, `--bg-card: #ffffff`, `--bg-input: #ffffff`, `--border-light: rgba(27,52,86,0.24)`, `--primary: #1b3456`, `--accent: #f08aa0`, `--text-main: #1b3456`, `--text-muted: #4a6b82`
   - *(Hinweis für `[grafiker]`: Reine System-Farben wie `ButtonFace`/`GrayText` funktionieren in `@media (forced-colors: active)` perfekt, sehen aber auf Dark-Themes im normalen Modus oft wie helles Browser-Grau aus — daher im Normalmodus Theme-Tokens `--bg-input` / `--text-muted` / `--border-light` ohne Gradient/Glow nutzen und erst in `@media (forced-colors: active)` auf `ButtonFace`/`GrayText`/`ButtonBorder` mappen!)*

Bitte schließt die Beratung nun sauber ab und schreibt `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat/tags-batch-ux-polish/docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/synthese.md`.
