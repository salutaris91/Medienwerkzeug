# Aufgabe Etappe E2 — Frontend: 5-Schritte-Serien-Assistent (`series_wizard.js` Schritte 1–3 & 5, Schnellweg & Einstiege, `ROADMAP #93` Stufe 2)

Setze **ausschließlich Etappe `E2`** (`E2-AK1`, `E2-AK2`, `E2-AK3`, `E2-AK4`) aus dem freigegebenen Briefing `docs/sessions/2026-12-21-serien-assistent-93/briefing.md` auf Basis des bereits eingespielten E1-Backends (`7aaffb9`) um.

## 1. Harte Bestands-Test-Invarianten (ZWINGEND einhalten — sonst brechen Bestands-Tests!)

1. **Synchrones Cache-Busting `?v=157` & exakte Import-Zähler (`tests/frontend/roadmap_121_e3_settings_folders.test.js:408–415`):**
   - Hebe `?v=156` synchron auf **`?v=157`** in `gui/static/index.html` (`style.css?v=157`, `app.js?v=157`), `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js`, `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js` sowie `tests/frontend/roadmap_117_118_e3_collections_split.test.js:8` (`collections_ui.js?v=157`).
   - `gui/static/app.js` MUSS **exakt `12`** relative `./js/*?v=157`-Importe behalten! Füge keinen 13. Import in `app.js` hinzu, sondern re-exportiere `createSeriesWizard`, `initSeriesWizard`, `openSeriesWizard` aus `gui/static/js/nfo_ui.js` (`export { createSeriesWizard, initSeriesWizard, openSeriesWizard } from './series_wizard.js?v=157';`) und erweitere Zeile 8 in `app.js` auf `import { updateMwDataPanel, prepareSeriesPayload, initSeriesWizard, openSeriesWizard } from './js/nfo_ui.js?v=157';`.
   - `gui/static/js/film_wizard.js` MUSS **exakt `3`** relative `./*?v=157`-Importe behalten!
2. **Harte `+8`-Zeilen-Decke & `26`-Export-Invariante auf `gui/static/js/nfo_editor.js` (`tests/frontend/roadmap_117_118_e3_collections_split.test.js:109–123`):**
   - `nfo_editor.js` hat aktuell `1.069` Zeilen, und die 7-Dateien-Gesamtsumme liegt bei `7.097` gegen ein hartes Limit von **`<= 7.105` Zeilen**!
   - Behalte **exakt die `26` bestehenden Exports** in `nfo_editor.js` und erweitere `formatProviderLabel` (`Z. 15–23`) kompakt in **maximal `+2` bis `+4` Zusatzzeilen** (`nfo_editor.js <= 1.073` Zeilen!) um `tvdb` → `"TVDB"`, `tmdb_tv` / `tmdb_tv_en` → `"TMDb"`, `tvmaze` → `"TVmaze"`, `fernsehserien` → `"fernsehserien.de"`.
3. **Eval-Harness-Kompatibilität für `tests/frontend/inbox_group_banner.test.js:676, 1124–1243` & Erhalt von `#context-series`:**
   - `inbox_group_banner.test.js` entfernt vor `eval(appJs)` alle `import`-Zeilen (`typeof openSeriesWizard === "undefined"`).
   - Lasse in `startSeriesGroupWorkflow(groupName, files)` (`app.js:13598–13810`) und beim Klick auf `#mode-series` (`app.js:2283–2295`) den gesamten bestehenden Legacy-Code hinter `if (typeof openSeriesWizard !== "function" || !document.getElementById("modal-series-wizard"))` **vollständig intakt** (inkl. `groupWorkflowRunning`, `triggerQualityHintUpdates()`, `#series-search-results`-Fehlerpfad)!
   - Lasse `#context-series`, `#context-movie` und `#preview-modal-overlay` in `gui/static/index.html` unangetastet (Rückbau folgt erst in Kette 2). Lasse auch den Settings-Renderer-Block in `app.js` (`<= 755` Zeilen, `roadmap_121_e3_settings_folders.test.js:398`) unangetastet.
4. **CSS-Verbotszonen (`tests/frontend/roadmap_121_e3_settings_folders.test.js:428–429`):**
   - Verwende in `gui/static/style.css` **niemals** `color-mix(`, `in oklch` oder `color: var(--accent)`! Nutze bestehende Theme-Variablen (`var(--text-main)`, `var(--text-muted)`, `var(--bg-panel)`, `var(--bg-card)`, `var(--border)`, `var(--primary)`, etc.) mit sauberem Kontrast über alle 5 Themes.

## 2. Fachliche & technische Umsetzung (`E2-AK1` bis `E2-AK4`)

1. **`E2-AK1` (Modul `gui/static/js/series_wizard.js`, `.modal-overlay`-Layering & alle 4 Einstiege):**
   - Ergänze `<div id="modal-series-wizard" class="mw-modal-overlay mw-wizard-overlay hidden"></div>` neben `#modal-film-wizard` in `gui/static/index.html`.
   - Baue `#modal-series-wizard` analog `#modal-film-wizard` als `.mw-modal-overlay`-Container (`<div role="dialog" aria-modal="true" aria-labelledby="...">` mit Focus-Trap und Fokus-Transfer beim Schrittwechsel, **nicht** als Top-Layer-`<dialog>.showModal()`), damit das bestehende `<div>`-basierte Video-Duplikat-Vergleichsmodal per `z-index` sichtbar **darüber** öffnet (hebe bei Bedarf den `z-index` des Duplikat-Vergleichsmodals leicht über `#modal-series-wizard`, während native Sammlungs-`<dialog>`s im Top-Layer ohnehin darüber liegen).
   - Verdrahte `initSeriesWizard()` und `openSeriesWizard({...})` in `gui/static/app.js` für alle 4 Serien-Einstiege:
     1. Einzelordner-Projekt & lose Einzeldatei (`#mode-series` in `app.js:2283`),
     2. Gruppen-Workflow (`startSeriesGroupWorkflow(groupName, files)` in `app.js:13598`, übergibt `groupFiles: [...files]`, `groupName`, `projectName: ""`),
     3. Smart-Inbox-Klick (`handleSmartInboxClick` in `app.js:14731`: übergibt im Wizard-Pfad `isAnime: mediaType === "anime"`, `mediaSubtype: mediaType === "doku" ? "doku_series" : "series"` und `query: suggestionTitle` direkt an `openSeriesWizard` statt über das `50 ms`-`#series-is-anime`-Timeout),
     4. Moduswechsel `Film/Einzeldoku ↔ Serie/Doku-Serie` (`switchWizardProjectToSeries` in `app.js:12496` sowie Rückweg `Als Film/Einzeldoku fortfahren` aus dem Serien-Wizard zu `openFilmWizard`, bei Gruppen deaktiviert/ausgeblendet oder sauber Einzeleintrag-bewusst).
   - Kapsle jede Wizard-Session mit monotonem `sessionSeq` + `AbortController` je Request (Suche, Detect, Metadata-Fetch, Episoden-Fetch, Auto-Match, Duplikat-Check, Preview) und setze `activeSeriesGroupFiles` / `activeSeriesGroupName` beim Schließen oder Wechsel deterministisch zurück.

2. **`E2-AK2` (Header-Umschalter `Serie | Doku-Serie`, Dirty-Guard, Schritt 1 & Schritt 2):**
   - Header mit Segment-Umschalter `Serie | Doku-Serie` (synchronisiert Zielkategorie `/Serien` vs. `/Dokus/Doku-Serien` und `setInboxMediaTypeOverride`) sowie Ausweg `Als Film/Einzeldoku fortfahren`. Bei `isDirty === true` schützen `Escape`, Schließen-Button und `Als Film/Einzeldoku fortfahren` über eine ruhige **Inline-Verwerfen-Bestätigung** (kein `window.alert()`, kein `window.confirm()`!).
   - **Schritt 1 (`1. Serie & Quelle`):**
     - Lokale Serien-Profile (`#mw-series-profile-select`, geladen aus `GET /api/profiles`) + automatische NAS-Erkennung (`GET /api/series/detect?project_name=...&nas_destination_id=all`: nutzt `matched_destination_id`, `existing_nfo`, `existing_artwork`, `mw_data`, `metadata_collections`). Schaltet `matched_destination_id` automatisch auf `Doku-Serie`, wenn die Bestandsserie unter `/Dokus/Doku-Serien` liegt!
     - `380 ms`-Debounced-Live-Suche (`GET /api/search?type=tv&q=...`, inkl. `is_doku=true` im Doku-Serien-Modus), direkte URL-Unterstützung (Mediathek, `themoviedb.org/tv/<id>`, `thetvdb.com/series/<slug>`, `fernsehserien.de/<slug>`), `TVDB ↔ TMDb`-Gegentreffer-Paarung für den Feldvergleich, 1-Klick-Google-Suche (`↗`) und expliziter Manuell-Modus.
   - **Schritt 2 (`2. Serien-Infos`):**
     - Lädt Stammdaten via `POST /api/metadata/fetch` (`media_type: "tv"`, mit `providers: [...]` bei TVDB+TMDb-Paarung für Feld-Badges `TVDB`/`TMDb` + `collection_suggestions`), bindet `renderNfoEditor` (inkl. `FSK suchen ↗`) und `renderCollectionsPicker` ein, bietet das Eingabefeld `NAS-Serienordner` (`nas_show_folder`) und berechnet `dirty_fields` (`subset` aus `["title", "year", "plot", "fsk", "genres"]`) präzise durch Vergleich der aktuellen Editor-Werte gegen `existing_nfo` (sodass unveränderte Bestandsfelder auf dem NAS `"keep"` bleiben!).

3. **`E2-AK3` (Staffel-2+-Schnellweg & kompakte, scannbare Folgen-Tabelle in Schritt 3):**
   - **Schnellweg:** Wird beim Öffnen über `/api/series/detect` (`found: true`) oder ein passendes lokales Profil eine bekannte Serie erkannt **und** lässt sich aus Dateinamen/Ordner eine Staffel ermitteln (`guessSeasonAndEpisode`), springt der Wizard direkt in **Schritt 3 (`3. Folgen zuordnen`)** und zeigt oben ein deutliches Inline-Banner (`role="status"`): `Serie erkannt: <Titel> · Staffel <N>` mit Button `[Ändern]` (führt zu Schritt 1; Schritte 1 und 2 in der Stepper-Leiste bleiben jederzeit anklickbar).
   - **Folgen-Tabelle:** Tastaturscrollbarer Container (`role="region"`, `tabindex="0"`, `overscroll-behavior: contain`) mit `position: sticky; top: 0` Kopfzeile, Staffel-Wahl + Episoden-Nachladen (`GET /api/fetch-episodes`) + Auto-Zuordnung (`POST /api/match-episodes`).
   - Pro Videodatei eine kompakte, scannbare Zeile mit:
     - vollem Original-Dateinamen im DOM (kein JS-String-Abschneiden; signifikantes Ende/Endung/`SxxExx` sichtbar, z. B. über sauberes CSS-Wrapping/Overflow + `title`),
     - durchsuchbarer/filterbarer Auswahl kanonischer Episoden (`SxxExx: Titel`) im DB-/Mediathek-Modus + klarem `Überspringen`-Schalter (im Manuell-Modus direkte Staffel-/Folgen-/Titel-Eingabe),
     - Status-/NAS-Duplikat-Chip immer mit **Icon + Text** (prüft Duplikate via `POST /api/check-duplicates` und öffnet bei Klick den bestehenden Video-Duplikat-Vergleich sichtbar oberhalb des Wizards),
     - aufklappbarem `<details>`-Folgen-Override (eigener Folgentitel / Staffel / Episode / Plot sowie **gehärteter Mediathek-Episoden-URL-Abruf via `GET /api/search?type=tv&q=<url>`** statt des entfernten `/api/yt/fetch` — komplett mit Inline-Fehlermeldung statt `window.alert()`!).
   - **Schritt 4 (`4. Serien-Artwork` — E2-Basis-Schale):** Saubere Platzhalter-Ansicht für Kette 1 E2 (zeigt an, ob auf dem NAS bereits `poster`/`backdrop`/`logo` vorhanden sind und standardmäßig geschützt behalten werden bzw. für neue Serien automatisch geladen werden; der volle 4-Reiter-Picker inkl. `Folgen-Bilder`-Staffel-Raster folgt in `E3`).

4. **`E2-AK4` (Schritt 5 Übersicht „Behalten vs. Aktualisiert“, Profil-Speicherung, Warnungen & Job-Start):**
   - Ruft `POST /api/preview_process` auf (`media_type: "tv"`, `project_name` bzw. `files` bei Gruppe, `provider`, `show_id`, `show_name`, `season`, `nas_destination_id`, `pcloud_destination_id`, `nas_show_folder`, `mappings`, `nfo_overrides: { show: { ...nfoValues, collections, dirty_fields }, episodes: episodeOverrides }`, Optionen).
   - Rendert `renderPreviewData` (`collectPreviewSelection` für `selected_files` / `selected_subtitles` / `selected_junk_files`), zeigt Jahresstaffel-Warnung (`season_year_warning`) und `show_name_mismatch` (mit 1-Klick-Buttons zur Übernahme von NAS-Bestandsordner vs. Metadaten-Titel in `nas_show_folder` + Live-Preview-Refresh), sowie bei `preview.series_existing_status?.exists_on_nas` die kompakte Gegenüberstellung **„Unverändert behalten“ vs. „Wird aktualisiert“** für Stammfelder und Serien-Bilder.
   - Bietet alle Serien-Optionen: H.265-Konvertierung (inkl. `#105` Smart-Codec-Hinweis), Qualität, `Original löschen` (gemäß gespeicherter Präferenz, **Kaltstart-Fallback `false`** ohne gespeicherte Präferenz), Speicherziele (NAS / pCloud + Kategorie-Auswahl), `Absolutes Nummerieren`, `Anime`, `Profil nicht speichern`.
   - Beim Klick auf Start: Speichert (sofern `Profil nicht speichern` **nicht** aktiv ist) vor/beim Start das Serien-Profil via `POST /api/profile` (inkl. `#105`-`auto_h265`-Schutz und `populateLocalProfilesDropdown()`-Refresh), sendet `POST /api/process` (inkl. `explicit_renames`, Selektionen, `mw_data` via `prepareSeriesPayload`), aktualisiert Optionen-Persistenz und schließt den Wizard sauber.

## 3. Tests & Diff-Budget (`<= 80 KB`)

- Schreibe eine kompakte, aussagekräftige Testdatei `tests/frontend/series_wizard_e2.test.js` (`node:test`), die `E2-AK1`, `E2-AK2`, `E2-AK3` und `E2-AK4` (inkl. 12/3/26/`<= 7105`-Zeilen-Invarianten, `inbox_group_banner`-Kompatibilität, Staffel-2+-Schnellweg, Dirty-Guard ohne `alert`/`confirm`, Mediathek-URL-Override ohne `/api/yt/fetch`, `Behalten vs. Aktualisiert`-Anzeige, `POST /api/profile` + `POST /api/process`) abdeckt.
- Halte `series_wizard.js`, `style.css` und `series_wizard_e2.test.js` sauber faktorisiert und kompakt, damit der gesamte `git diff` möglichst unter `<= 80 KB` bleibt.
