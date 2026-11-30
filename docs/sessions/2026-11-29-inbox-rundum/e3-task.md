# Aufgabe Etappe E3 — Oberfläche straffziehen, Live-Job-Status & Smart-Inbox-Komfort

Setze **Etappe E3** aus `docs/sessions/2026-11-29-inbox-rundum/briefing.md` (Freigabe Alex: `"ja Freigabe; läuzft npch ein anderer Gate A 2 Lauf, gerne danach#"`) vollständig, sauber und strikt innerhalb der `Erlaubte Dateien` von **E3** um (`E3-AK1` bis `E3-AK3`, `ADR-03`, `ADR-04`).

## Kernpunkte für die Umsetzung (E3)

1. **Sample-Transparenz im Backend (`E3-AK1c`, `gui/api/project_api.py`, `API.md`, `tests/test_inbox_analyze_cache.py`):**
   - `get_inbox_suggestions()` ergänzt in jedem `suggestion_entry` `ignored_sample_count` (`int`) und `ignored_samples` (sortierte Liste kurzer Pfadnamen relativ zum Projektordner, max. 5 Einträge) direkt aus dem ermittelten `sample_relpaths`-Set (`0` / `[]` bei keinen Samples). `API.md` dokumentiert beide Felder.

2. **Symmetrische Gruppen-Sperre `#72 Pkt. 9` & `#95`-Status-Spiegelung (`E3-AK1a/b`, `gui/static/app.js`, `gui/static/style.css`):**
   - In `renderQueue(jobs)`: Aktive Jobs (`isQueueJobActive(j.status)` → `queued`, `running`, `pausing`, `paused`, `cancelling`) registrieren neben `j.project_name` auch aus `j.files` sowohl den exakten Eintrag (für lose Dateien) als auch das Top-Level-Ordnersegment (`entry.split(/[\\/]/)[0]`) in `activeProjectsProcessing` sowie in einer Status-Map `activeProjectJobStates` mit fester Priorität: `running` > `pausing` > `cancelling` > `paused` > `queued`.
   - `executeSeriesWorkflow` (auch im `isGroupWorkflow`-Zweig!), `.smart-inbox-group-row` (`.btn-select-group`, Staffel-Schnellauswahl-Buttons und `updateProjectProcessingStatus`) sowie `.btn-banner-apply-group` prüfen symmetrisch gegen `activeProjectsProcessing` (verhindert beidseitig Doppelstarts zwischen Ordner- und Gruppen-Aufträgen!).
   - In `renderSmartInboxList` und `updateProjectProcessingStatus`: Ist ein Projekt aktiv in der Queue, erscheint anstelle des Primärbuttons ein klickbares `.status-badge` (`Eingereiht`, `Läuft`, `Wird pausiert…`, `Pausiert`, `Wird abgebrochen…` — Klick öffnet das Queue-Panel), während Checkbox und `.btn-delete-smart` deaktiviert sind.

3. **Sidebar, Kartenkopf, Zeilen, Escaping & Endungskonstante straffziehen (`E3-AK2`, `gui/static/index.html`, `gui/static/style.css`, `gui/static/app.js`):**
   - **Sidebar (`F2 = 2a`):** Den versteckten Einzelprojekt-Doppelrenderer (`renderProjectList`-Projektschleife mit zweitem Quarantäne-Button + `initSidebarDragAndDrop`) ablösen durch einen sichtbaren, schlanken Sidebar-Abschnitt mit genau:
     1. Sprung-Anker `Inbox-Projekte` + Zähler-Badge `#project-folders-count` (wechselt zur Startseite und scrollt zu `#card-smart-inbox`),
     2. `Unsortierte Einzeldateien` (`data-project=""` → `selectProject("")`),
     3. `Alle Dateien (inkl. Unterordner)` (`data-project="__inbox_recursive__"` → `selectProject("__inbox_recursive__")`).
     `updateProjectProcessingStatus(activeProjectsProcessing)` bleibt aus `renderQueue` verdrahtet.
   - **Kartenkopf & Zeilen (`F3 = Ja`):**
     - `#btn-paths-clean-trigger` im Sekundär-Stil (`btn-secondary btn-xs`) mit Text `Inbox & Outbox aufräumen…` (`openPathsCleanModal(true, true)` bleibt gebunden); kompakte Darstellung der `Inbox`/`Outbox`-Pfadzeilen unter Erhalt aller bestehenden Element-IDs (`#inbox-path-display`, `#outbox-path-display`, `#inbox-size-display`, `#outbox-size-display`, `#btn-open-inbox`, `#btn-open-outbox`).
     - Ruhige Zeilen-Hierarchie in `renderSmartInboxList`: kompakte Meta-/Hinweisdarstellung inkl. `+N Sample(s) ignoriert` (mit Dateinamen im Tooltip, falls `ignored_sample_count > 0`); `.btn-delete-smart` als kompakter Icon-Sekundärbutton (`aria-label="In Quarantäne verschieben"`, `title="In Quarantäne verschieben"`) mit vollständig erhaltenem `confirm()`-Dialog.
   - **Escaping & Endungskonstante (`#72 Pkt. 10a`, `advocatus R15`, `#72 Pkt. 8 Frontend`):**
     - `itemDiv.title` und Checkbox-`title` per DOM-Property mit unescaptem Klartext setzen (keine `&amp;`-Doppelmaskierung bei `Law & Order` oder `"` im Namen!); alle neuen DOM-Ausgaben strikt per `textContent`/`escapeHTML` und direkte Element-Listener statt unescapter Attribut-Selektoren.
     - Die veralteten 5er-Endungslisten in `app.js` (um Z. 2778, 3132, 7280, 13860) auf die gemeinsame 11er-Konstante `INBOX_VIDEO_EXT_RE` (inkl. `.m4v`) umstellen, ohne `.m4v` zu entfernen.

4. **Filterleiste `#smart-inbox-filter-bar` (`#70`), Auto-Unignore (`#82`), sortierter Banner-Start (`#87`) & Cache-Buster (`E3-AK3`):**
   - **WICHTIGER Bestandstest-Vertrag (`film_queue.test.js` Z. 942–980 & `inbox_group.test.js` Z. 2241–2256):** `#smart-inbox-sort-bar` MUSS `#smart-inbox-bulk-actions` als direktes Kind sowie `position: sticky; top: 0;` und `flex-wrap: nowrap` behalten! Lege deshalb `<div id="smart-inbox-filter-bar" role="toolbar">` als eigene Geschwister-Zeile **direkt oberhalb** von `#smart-inbox-sort-bar` im selben Eltern-Container an (beide sichtbar bei `suggestions.length > 0`, auch wenn ein Filter 0 Treffer liefert!).
   - Filter-Chips mit Live-Zählern (`Alle`, `Filme`, `Serien`, `Dokus`, `Anime`, `H.265 empfohlen`; Zustand in `sessionStorage`, Seriengruppen zählen als `Serien`) + kompaktes Suchfeld `#smart-inbox-search` (filtert nach Projektname, `video_filenames`, `suggested_query`), kombinierbar mit der `#64`-Sortierung. Bei 0 Filtertreffern (während `suggestions.length > 0`) einen Filter-Leerhinweis mit `Filter zurücksetzen`-Button anzeigen; der globale Leertext bei `suggestions.length === 0` behält den Teilstring `Keine verarbeitbaren` (`inbox_sort.test.js:379`).
   - **`#82`:** Beim Ignorieren einer Seriengruppe im Banner speichert `localStorage` (`smart-inbox-ignore-group-<key>`) neben `ignored: true` auch die damaligen Folgen-Kennungen/Anzahl (`episodeCount` / `members`); kommt mindestens eine neue Folge hinzu, wird die Ignorier-Markierung automatisch entfernt und die Gruppe wieder im offenen Banner gezeigt (Alt-Einträge `{"ignored": true}` bleiben kompatibel).
   - **`#87`:** Der Sofortstart einer Einzelstaffel-Gruppe aus `#smart-inbox-group-banner` sortiert die Folgen vor `startSeriesGroupWorkflow` aufsteigend nach `(_se.season, _se.episode, project)`.
   - Synchroner `?v=`-Cache-Buster-Bump über `gui/static/index.html`, `gui/static/app.js` **und** `gui/static/js/film_wizard.js` (sowie `style.css?v=...`).

5. **Tests (`tests/frontend/inbox_comfort_e3.test.js` + ggf. DOM-Stub-Nachzug in den 4 erlaubten Bestandstests):**
   - Kompakte, parametrisierte Tests (Richtwert ≤ 25 KB, Diff-Budget ≤ 80 KB beachten!) für `E3-AK1` bis `E3-AK3`; `npm run test:frontend` komplett grün!
