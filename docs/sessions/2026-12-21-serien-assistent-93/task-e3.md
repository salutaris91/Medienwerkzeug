# Aufgabe Etappe E3 — Frontend & Doku: Schritt 4 Serien-Artwork & `Folgen-Bilder (16:9)`-Staffel-Raster, 5-Theme-WCAG-AA & Roadmap (`ROADMAP #93` Stufe 2)

Setze **ausschließlich Etappe `E3`** (`E3-AK1`, `E3-AK2`, `E3-AK3`, `E3-AK4`) aus dem freigegebenen Briefing `docs/sessions/2026-12-21-serien-assistent-93/briefing.md` auf Basis von `E1` (`7aaffb9`) und `E2` (`b480d18`) um.

## 1. Harte Bestands-Test-Invarianten (ZWINGEND einhalten!)

1. **Synchrones Cache-Busting `?v=158` & Import-/Export-/Zeilen-Schranken:**
   - Hebe `?v=157` synchron auf **`?v=158`** in `gui/static/index.html` (`style.css?v=158`, `app.js?v=158`), `gui/static/app.js` (**exakt `12`** `./js/*?v=158`-Importe!), `gui/static/js/film_wizard.js` (**exakt `3`** `./*?v=158`-Importe!), `gui/static/js/nfo_editor.js` (**exakt `26`** Exporte und **`<= 1.073` Zeilen** wegen der `<= 7.105`-Zeilen-Summenschranke in `roadmap_117_118_e3_collections_split.test.js:121`!), `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js` sowie `tests/frontend/roadmap_117_118_e3_collections_split.test.js:8` (`collections_ui.js?v=158`).
   - Falls `tests/frontend/series_wizard_e2.test.js` auf `?v=157` prüft, aktualisiere die Versionsprüfung dort sauber auf `>= 157` bzw. `158`, ohne fachliche E2-Assertions abzuschwächen.
   - Bewahre `#context-series`, `#context-movie`, `#preview-modal-overlay` und den `typeof openSeriesWizard !== "function"`-Fallback in `gui/static/app.js`.
2. **CSS-Verbotszonen (`tests/frontend/roadmap_121_e3_settings_folders.test.js:428–429`):**
   - Verwende in `gui/static/style.css` **niemals** `color-mix(`, `in oklch` oder `color: var(--accent)`!

## 2. Fachliche & technische Umsetzung (`E3-AK1` bis `E3-AK4`)

1. **`E3-AK1` (Schritt 4 Serien-Artwork mit Bestandsserien-Schutz, Multi-Backdrop & Schritt-5-Prefetch):**
   - Baue `#mw-sw-artwork-shell` in `gui/static/js/series_wizard.js` zum vollständigen 4-Reiter-Artwork-Schritt (`role="tablist"` / `role="tab"` / `role="tabpanel"`) aus:
     1. `Poster (2:3)` (Einzelauswahl)
     2. `Hintergrundbild (16:9)` (geordnete Mehrfachauswahl **bis zu 10 Bilder** mit Nummerierungs-Badge `1..10` → `artwork_overrides.backdrop = { mode: "multi", items: [...] }` bzw. Einzelobjekt)
     3. `Logo` (Einzelauswahl)
     4. `Folgen-Bilder (16:9)` (Staffel-Raster — siehe `E3-AK2`)
   - Lade Serien-Kandidaten beim Eintritt in Schritt 4 über `POST /api/artwork/candidates` (`media_type: state.mediaSubtype === "doku_series" ? "doku_series" : "tv"`, `provider`, `show_id`, `project: state.groupFiles ? "" : state.projectName`, `files: state.groupFiles?.length ? [state.groupFiles[0]] : undefined`, `scene_offset`, `AbortController`-Kanal `"artwork"`). Unterstütze für lokale/gestagte `#108`-Videokandidaten auch den Szenen-Wechsel (`scene_offset 0..4`).
   - Biete pro Serien-Rolle (`poster`, `backdrop`, `logo`):
     - **Bestandsserien-Default `"keep"`:** Ist `state.existingArtwork?.[role]` gesetzt, wähle standardmäßig `"keep"` (*„Vorhandenes Bild auf NAS behalten“*) vor!
     - Lokalen Bild-Upload (`<= 15 MB`, `.jpg/.jpeg/.png/.webp` via `FileReader`, Inline-Fehlermeldung statt `window.alert()`) → `{ mode: "upload", data_url }`,
     - Abwahl `"none"` (*„Kein neues Bild laden“* — Hinweis: löscht niemals NAS-Bestand).
   - Übergib `artwork_overrides` in `buildSeriesPayload()` an `/api/preview_process` und `/api/process`.
   - **Stilles Schritt-5-Prefetching:** Starte beim Eintritt in Schritt 4 im Hintergrund still die Vorschau-Abfrage (`POST /api/preview_process`), invalidiere/aktualisiere den Cache bei Änderungen an `artwork_overrides` / `episode_artwork_overrides` / `mappings` und nutze das vorgeladene Ergebnis (bzw. das laufende In-Flight-Promise) beim Wechsel in Schritt 5 sofort ohne doppelten Request.
   - **Quellen-Attribution:** Blende kontextsensitiv den TMDb-Attributionshinweis ein, sobald TMDb-Kandidaten angezeigt werden, und den TheTVDB-Attributionshinweis, sobald TheTVDB-Kandidaten angezeigt werden.

2. **`E3-AK2` (4. Reiter `Folgen-Bilder (16:9)` — Lazy Staffel-Raster mit 1-Klick-`↻ Andere Szene` & Sammel-Wechsel):**
   - **Strikt lazy:** Solange der Reiter `Folgen-Bilder (16:9)` nicht aktiv geöffnet wurde, dürfen **`0` Requests** an `POST /api/artwork/episode-thumbs` gesendet werden!
   - Beim Öffnen des Reiters `Folgen-Bilder (16:9)`: Ermittle alle aktuell zugeordneten, nicht übersprungenen Folgen (`mappings`) inkl. berechnetem `clean_title` (`<Show> - SxxExx - <Titel>` bzw. `<Show> - SxxExx`) und lade die Vorschaubilder über `POST /api/artwork/episode-thumbs` mit **maximal 2 parallelen Requests** (z. B. 2er-Concurrency-Queue / Batches + `AbortController`-Kanal `"epThumbs"` + `sessionSeq`-Schutz).
   - Rendere ein übersichtliches `16:9`-Kartenraster aller zugeordneten Folgen mit:
     - Episoden-Kürzel + Folgentitel + klarem Quellen-Badge (Icon + Text: `TMDb` / `TVDB`, `Video-Szene`, `Bereits auf NAS`, `Eigener Upload`),
     - `16:9`-Vorschaubild (ist `nas_exists === true` und kein neuer Override gewählt, steht die Folge standardmäßig geschützt auf `"keep"` mit Badge `Bereits auf NAS` — falls zusätzlich ein Online-/Szenenbild geladen wird oder der Nutzer wechselt, wird es direkt im `16:9`-Rahmen gezeigt),
     - 1-Klick-Button **`↻ Andere Szene`** pro Karte (sendet `POST /api/artwork/episode-thumbs` für diese einzelne Datei mit `force_scene: true` und zyklischem `scene_offset` `0 → 1 → 2 → 3 → 4 → 0` und aktualisiert Bild + `episode_artwork_overrides[r.file] = { mode: "staged", id: item.staged_id }` sofort inline ohne Unterdialog!),
     - lokalem Bild-Upload pro Karte (`<= 15 MB` → `episode_artwork_overrides[r.file] = { mode: "upload", data_url }`, Badge `Eigener Upload`),
     - **`↺ Standard`**-Reset-Button pro Karte (setzt auf `"keep"` bei `nas_exists`, sonst auf Online-Still bzw. Standard-Szene `scene_offset: 0` zurück),
     - Sammel-Button oben über dem Raster: **`↻ Alle Video-Szenen wechseln`** (erhöht `scene_offset` gesammelt für alle Episoden ohne eigenen Upload / ohne festgehaltenen NAS-Bestand bzw. alle aktiven `Video-Szene`-Karten, gedrosselt auf max. 2 parallele Requests).
   - Übergib `episode_artwork_overrides` unter dem **Original-Relativpfad (`r.file`, identisch zu `mappings`)** in `buildSeriesPayload()` und zeige in Schritt 5 eine kompakte Zusammenfassung (*„Folgen-Bilder: X vorhanden/Online · Y Video-Szene · Z angepasst“*).

3. **`E3-AK3` (Mathematischer 5-Theme-WCAG-AA-Kontrast, `< 640px`-Stapel-Layout & CSS-Hygiene):**
   - Prüfe **alle** `.mw-sw-*`-Text- und Fokus-Selektoren in `gui/static/style.css` (sowohl die aus `E2` als auch die neuen aus `E3` — achte besonders auf `.mw-sw-inline-error`, `.mw-sw-inline-ok`, `.mw-sw-chip*`, Badges und Buttons auf `--bg-surface`/`--bg-card` in hellen wie dunklen Themes!) gegen alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`):
     - Textkontrast überall **`>= 4,5:1`** (nutze bei Statusmeldungen z. B. `color: var(--text-main)` mit farbigem Rahmen/Akzentstreifen statt reinem `color: var(--success)`/`var(--danger)` auf hellem Grund, falls eines der 5 Themes sonst unter `4,5:1` läge!),
     - `:focus-visible`-Kontrast überall **`>= 3,0:1`**.
   - Ergänze `@media (max-width: 640px)` für ein sauber lesbares mobiles Stapel-Layout der Episodentabelle, Header-Aktionen und des Artwork-/Folgen-Rasters.

4. **`E3-AK4` (`ROADMAP.md` & `docs/graphify-community-labels.labels`):**
   - `ROADMAP.md`:
     1. Aktualisiere den Status unter `## 93. Geführten Assistenten auf Doku und Serien ausweiten` (`Z. 2450`) auf `- [ ] **Status:** teilweise erledigt (2026-12-08 Stufe 1 Doku-Assistent erledigt; 2026-12-22 **Stufe 2 Serien- & Doku-Serien-Assistent — Kette 1 erledigt**, \`docs/sessions/2026-12-21-serien-assistent-93/\`: ...; **Kette 2** [Rückbau \`#context-series\`, \`#context-movie\`, \`#preview-modal-overlay\` + \`#46\` nach Live-Handtest] noch offen)`.
     2. Füge am Ende von `ROADMAP.md` (hinter `## 122.`) als neuen offenen Punkt **`## 123. Staffel-Raster-Editor für Folgen-Bilder bereits archivierter NAS-/Emby-Serien (NFO-Agent / Bibliothek pflegen)`** (`- [ ] **Status:** offen`) ein (Wiederverwendung des `16:9`-Staffel-Rasters mit 1-Klick-`↻ Andere Szene`, eigenem Upload, Sammel-Wechsel und gezieltem Emby-Refresh für bereits auf dem NAS liegende Serien ohne erneuten Inbox-Import).
   - `docs/graphify-community-labels.labels` (`Z. 27–29`): Ändere `"Frontend Workflow Modals"` von `["static_app_executeseriesworkflow"]` auf `["gui_static_js_series_wizard_js"]`.

## 3. Tests & Diff-Budget (`<= 80 KB`)

- Schreibe `tests/frontend/series_wizard_artwork_e3.test.js` (`node:test`) mit Tests für `E3-AK1` (3 Serien-Reiter, `"keep"`-Default, Multi-Backdrop bis 10, Upload, `"none"`, Schritt-5-Prefetch, TMDb/TVDB-Attribution), `E3-AK2` (`0` Requests vor Klick auf `Folgen-Bilder`, max. 2 parallele Requests, 1-Klick-`↻ Andere Szene`, Upload, `↺ Standard`, `↻ Alle Video-Szenen wechseln`, `episode_artwork_overrides` mit `r.file`-Keys & Schritt-5-Zusammenfassung), `E3-AK3` (echte mathematische WCAG-AA-Kontrastberechnung `>= 4,5:1` / `>= 3,0:1` über alle 5 Themes + `< 640px`-Regel + CSS-Verbotszonen + `?v=158`-Sync) und `E3-AK4` (`ROADMAP.md` `## 93.` + `## 123.` & `docs/graphify-community-labels.labels`).
- Halte Code und Tests kompakt und faktorisiert (Ziel: Diff unter `<= 80 KB`).
