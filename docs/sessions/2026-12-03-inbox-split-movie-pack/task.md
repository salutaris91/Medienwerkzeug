# Task (`ROADMAP #104`): Mehrvideo-Sammelordner in `Deine Projekte` aufteilen & Unterordner-Fix für Filmreihen (Option A)

## Ziel & Freigabe

Setze `ROADMAP #104` (Option A) gemäß dem von Alex freigegebenen Briefing (`docs/sessions/2026-12-03-inbox-split-movie-pack/briefing.md`, Alex: „ja Option A“ / „Ja, gib es frei, aber lass vorher nochmal den internen Reviewer drüber gucken, insbesondere im Hinblick auf irgendwelche Code-Kollisionen.“) vollständig um.

## Strikt einzuhaltender Dateiscope (`--allowed-paths`)

Fasse **ausschließlich** diese Dateien an (keine anderen Dateien, kein `.env`, keine ungebetenen Refactorings, keine Trailing Whitespaces; bestehende Session-Dateien unter `docs/sessions/` im Workspace **nicht** verändern oder löschen!):
- `gui/api/project_api.py`
- `gui/static/app.js`
- `gui/static/style.css`
- `gui/static/index.html`
- `gui/static/js/film_wizard.js`
- `API.md`
- `ROADMAP.md`
- `tests/test_inbox_split_project.py` (neu anlegen, reines `unittest.TestCase`, kein `pytest`-Import!)
- `tests/frontend/inbox_split_project.test.js` (neu anlegen, `node:test` + `node:assert/strict`)

## Exakte Umsetzungsschritte

1. **Backend: `video_relpaths` & konsistenter `suggested_query`-Schutz in `gui/api/project_api.py`:**
   - In `get_inbox_suggestions()` (`Z. 1743–1748`): Ergänze auf `suggestion_entry` direkt neben `"video_filenames"` das Feld:
     `"video_relpaths": [os.path.relpath(v, full_path).replace("\\", "/") for v in sorted_non_sample_videos] if is_dir else []`
   - In `get_cleaner_suggested_query(folder_name, video_name_no_ext)` (`Z. 1366–1420`):
     - Wenn `folder_name` und `video_name_no_ext` gesetzt sind und `folder_name.lower().endswith(" - " + video_name_no_ext.lower())`: schneide dieses Suffix ab (`prefix = folder_name[:-(len(video_name_no_ext) + 3)].strip()`). Ergibt `clean_scene_tags(prefix)` mindestens 2 Zeichen, gib `clean_scene_tags(prefix)` direkt zurück.
     - Schütze Heuristik 4 (`if len(folder_name) > 40 and len(video_name_no_ext) < len(folder_name) - 10:`): wende sie **nicht** an, wenn `video_name_no_ext` weder ein Trennzeichen (`' '`, `'.'`, `'_'`, `'-'`) noch eine Jahreszahl `(19|20)\d{2}` enthält, `folder_name` aber mindestens ein Trennzeichen besitzt.
   - **Wichtig — Schutz vor nachträglicher Regex-Überschreibung in `get_inbox_suggestions()` (`Z. 1626–1641`):**
     - Wenn `is_dir and video_files` gilt und `item.lower().endswith(" - " + video_base_no_ext.lower())`, bestimme `query_source_item = item[:-(len(video_base_no_ext) + 3)].strip()` (sonst `query_source_item = item`).
     - Behalte `tv_pattern.search(item)`, `doku_pattern.search(item)` und `year_pattern.search(query_source_item if query_source_item != item else item)` für die Typbestimmung bei (Achtung: damit eine Zahl im kryptischen Suffix wie `fun2001` in `"Breaking Bad - s01e01"` TV erkennt, bei `"The Fast and the Furious - fun2001"` aber `year_pattern` nur auf `query_source_item` schneidet!), und führe die `suggested_query`-Schnitte in `Z. 1629, 1636, 1641` auf `query_source_item` aus — **überschreibe `suggested_query` dabei nur, wenn der geschnittene String `sliced = query_source_item[:m.start()].strip(' ._-')` nicht leer ist** (`if m: sliced = ...; if sliced: suggested_query = sliced`). So bleibt `"2001 A Space Odyssey - disc1"` → `"2001 A Space Odyssey"` und `"The Fast and the Furious - fun2001"` → `"The Fast and the Furious"` intakt!

2. **Backend: Unterordner-Fix, `split_all`, Benennung, Job-Sperre & Vorab-Sample-Quarantäne in `handle_api_split_project_file` (`gui/api/project_api.py:1100–1199`):**
   - Lies `project = (params.get("project") or "").strip()`, `file_name = params.get("file_name")`, `split_all = bool(params.get("split_all", False))`.
   - Prüfe `inbox_root` (`load_settings().get("inbox_dir", "")`), `inbox_real = os.path.realpath(inbox_root)`. Weise `project == "__inbox_recursive__"` mit HTTP `400` ab.
   - Wenn `project` gesetzt ist:
     - Weise Pfadtrenner/`..`/Dot-Präfix in `project` (`"/" in project or "\\" in project or project in (".", "..") or project.startswith(".")`) mit HTTP `400` ab.
     - `raw_source_dir = os.path.join(inbox_root, project)`; weise `os.path.islink(raw_source_dir)` mit HTTP `400` und `not os.path.isdir(raw_source_dir)` mit HTTP `404` ab.
     - `source_dir_abs = os.path.abspath(raw_source_dir)`; weise `os.path.realpath(source_dir_abs) == inbox_real` oder `os.path.commonpath([os.path.realpath(source_dir_abs), inbox_real]) != inbox_real` mit HTTP `400` ab.
     - **Job-Claim-Sperre (`HTTP 409`):** Prüfe `from gui.core.jobs import get_claimed_inbox_top_folders`; falls `project.lower() in {c.lower() for c in get_claimed_inbox_top_folders() if isinstance(c, str)}`, gib `jsonify({"status": "error", "error": "Projekt wird derzeit verarbeitet oder wartet in der Warteschlange."}), 409` zurück.
   - Wenn `project == ""`:
     - Bei `split_all == True`: weise mit HTTP `400` ab (`"Sammel-Aufteilung erfordert einen Projektordner."`).
     - Sonst `source_dir_abs = os.path.abspath(inbox_root)`.
   - **Vorab-Sample-Erfassung & Dateiliste bestimmen:**
     - Hilfsprüfung `_is_temp_media_name(name)`: wahr für `name.lower().endswith("_neu.mkv")`, `name.lower().endswith(".mwtmp")`, `".mwtmp." in name.lower()`, `name.lower().endswith(".part")`.
     - Wenn `project` gesetzt ist: sammle **vor** der ersten Dateibewegung einmalig alle regulären Nicht-Symlink-, Nicht-Dotfile-, Nicht-Temp-Videodateien (`GROUP_VIDEO_EXTENSIONS`) in `source_dir_abs` inkl. Dateigröße und bestimme über `find_sample_video_files([(os.path.relpath(vp, inbox_root).replace("\\", "/"), sz) ...])` die Menge `pre_move_sample_reals = {os.path.realpath(vp) for vp, (rel_vp, _) in ... if rel_vp in sample_relpaths}` (damit Kriterium-2-Samples `< 300 MB` nach dem Herausbewegen der `> 300 MB`-Hauptfilme beim Quarantäne-Walk weiterhin als Sample erkannt werden!).
     - Bei `split_all == True`:
       - Filtere aus den gesammelten Videodateien `pre_move_sample_reals` heraus und sortiere die verbleibenden Nicht-Sample-Videos nach `os.path.relpath(vp, inbox_root).replace("\\", "/").lower()`.
       - Sind es `< 2` Nicht-Sample-Videos, gib HTTP `400` zurück (`{"status": "error", "error": "Ordner enthält weniger als 2 Hauptvideos zum Aufteilen."}`).
     - Bei Einzel-Abspaltung (`not split_all`):
       - Fehlt `file_name` oder kein String: HTTP `400` (`{"status": "error", "error": "Kein Dateiname angegeben."}`).
       - Normiere `rel_norm = file_name.replace("\\", "/").strip()`. Weise leere Pfade, führende `/`, Windows-Laufwerkspräfixe (`:` im ersten Segment), leere Segmente (`""`), `"."`, `".."` oder Segmente mit `seg.startswith(".")` mit HTTP `400` (`"Ungültiger Dateiname."`) ab.
       - Prüfe für jedes Segment ab `source_dir_abs` bis einschließlich der Zieldatei `os.path.islink(cur)` → falls Symlink: HTTP `400`.
       - Prüfe Existenz (`not os.path.exists(source_file_path)` → `404`), `os.path.isfile(source_file_path)`, `os.path.commonpath([os.path.realpath(source_file_path), os.path.realpath(source_dir_abs)]) == os.path.realpath(source_dir_abs)`, Endung in `GROUP_VIDEO_EXTENSIONS` und `not _is_temp_media_name(os.path.basename(source_file_path))` (sonst `400`). Entferne `os.path.realpath(source_file_path)` ggf. aus `pre_move_sample_reals`.
   - **Kontext-erhaltende Zielordner-Benennung (`_derive_split_project_base_name(project, rel_file)`):**
     - Implementiere exakt ADR 3 aus `briefing.md` inkl. Ein-Wort-Titelschutz (`stands_alone = already_has_context or (len(video_words) >= 1 and (video_has_year or video_has_sxxexx)) or (len(video_words) >= 2 and has_sep)` mit `video_has_sxxexx = bool(re.search(r'(?i)(?<!\d)s\d{1,2}e\d{1,3}(?!\d)', video_stem))`), sodass `Inception.2010.German.1080p.mkv`, `Dark.S01E01.1080p.mkv` und `2.Fast.2.Furious.2003.1080p.mkv` ihren eigenen Stamm behalten, während `The.Fast.and.the.Furious.1-7.German.DL.../funxd1.mkv` → `"The Fast and the Furious - funxd1"` und `Pack/CD1/movie.mkv` → `"Pack - CD1 - movie"` wird.
     - Bereinige mit `limit_filename_length(sanitize_filename(candidate))` und löse Kollisionen im `inbox_root` **case-insensitiv** (`existing_lower = {e.lower() for e in os.listdir(inbox_root_abs)}`, bei jedem neuen Ordner aktualisieren) mit `_1`, `_2`, … auf.
   - **Verschieben, Cache-Invalidierungs-Garantie & Quellordner-Quarantäne:**
     - Kapsle die Verschiebeschleife so, dass `invalidate_inbox_cache()` in einem `finally`-Block garantiert aufgerufen wird, sobald `len(new_projects) >= 1` Ordner/Datei bewegt wurde.
     - Suche Begleitdateien in `file_parent_dir = os.path.dirname(source_file_path)`: exakt `safe_basename` plus reguläre Nicht-Symlink-, Nicht-Dotfile-Dateien im selben Ordner mit `entry.startswith(base_name + ".")` oder `entry.startswith(base_name + "-")`, sofern `os.path.splitext(entry)[1].lower() not in GROUP_VIDEO_EXTENSIONS` und `not _is_temp_media_name(entry)`.
     - Wenn `project` nicht leer ist (`os.path.realpath(source_dir_abs) != inbox_real`) und `os.path.isdir(source_dir_abs)`:
       - Prüfe rekursiv (`os.walk(source_dir_abs, followlinks=False)`, mit `onerror`-Guard): liegen keine Symlinks, keine Temp-Dateien (`_is_temp_media_name`), keine versteckten Videos und keine verbleibenden Nicht-Sample-Videos (`os.path.realpath(f_path) not in pre_move_sample_reals` und auch nicht durch Fallback-`find_sample_video_files` als Sample gedeckt) mehr vor, verschiebe `source_dir_abs` in einem eigenen `try/except`-Block über **`trash.send_to_trash(source_dir_abs, force=True)`** (zwingend über das Modul-Objekt `trash` in `gui/api/project_api.py`!) in die Quarantäne (`source_quarantined = True`; bei Fehler Warnung loggen und `source_quarantined = False` lassen).
   - Gib `jsonify({"status": "success", "new_project": new_projects[0], "new_projects": new_projects, "source_quarantined": source_quarantined})` zurück.

3. **Frontend: Aufklappbares Trenn-Panel in `Deine Projekte` (`gui/static/app.js`, `gui/static/style.css`, `gui/static/index.html`, `gui/static/js/film_wizard.js`):**
   - Lege in `gui/static/app.js` `const expandedInboxSplitProjects = new Set();`, `const splittingInboxProjects = new Set();` und `getInboxItemVideoRelpaths(item)` an; erweitere `matchesInboxSearchQuery` (`Z. 11950–11954`) zusätzlich um `item.video_relpaths`.
   - **Strikte Mock-DOM-Regel (`renderSmartInboxList`, `gui/static/app.js:12360–12630`):**
     - Verwende **niemals** `insertBefore`, `parentNode`, `parentElement`, `classList.toggle`, `document.createElementNS`, `closest`, `remove()` oder `replaceChildren()`!
     - Bereinige zu Beginn von `renderSmartInboxList` `expandedInboxSplitProjects` um Projekte, die in `rawSuggestions` nicht mehr mit `getInboxItemVideoRelpaths(s).length >= 2` existieren.
     - Gib `itemDiv.style.cssText` `flex-wrap: wrap;` mit (bei unverändertem `display: flex;`).
     - Gib `.btn-toggle-split-panel` bei `canSplit === true` (`item.is_dir === true && videoRelpaths.length >= 2`) **direkt im `itemDiv.innerHTML`-String** in der rechten Button-Gruppe unmittelbar vor `.btn-delete-smart` (`Z. 12497–12507`) aus (`type="button"`, Klasse `btn btn-secondary btn-xs btn-toggle-split-panel`, `data-project="${escapeHTML(item.project)}"`, `aria-expanded="${isSplitExpanded ? 'true' : 'false'}"`, `disabled` bei `isProcessing || isSplitting`, Text `Dateien ausblenden (${videoRelpaths.length})` bzw. `Dateien trennen (${videoRelpaths.length})`) und binde ihn danach mit `const splitToggleBtn = itemDiv.querySelector(".btn-toggle-split-panel"); if (splitToggleBtn) { ... }`.
     - **Nur wenn `canSplit && expandedInboxSplitProjects.has(item.project)` wahr ist:** Erzeuge `.smart-inbox-split-panel` per `document.createElement` + `appendChild` + `textContent` und hänge es per `itemDiv.appendChild(panelDiv)` an `itemDiv` an (Kopf `.smart-inbox-split-header` mit `${videoRelpaths.length} Hauptvideos im Sammelordner` + `.btn-split-all-inbox` `Alle ${videoRelpaths.length} in Einzelprojekte aufteilen`, darunter `.smart-inbox-split-list` mit `.smart-inbox-split-row` -> `span.smart-inbox-split-path` via `textContent` + `.btn-split-single-inbox` `Einzeln abspalten`).
   - **`splitInboxProjectAll(project, count)` & `splitInboxProjectSingle(project, relPath)`:**
     - **Kein** Aufruf von `loadDashboard()` und **kein** paralleler unawaiteter `loadStatus()`-Aufruf!
     - Nutze nach `data.status === "success"` `await refreshSmartInbox({ force: false })`.
     - Wenn `getInboxFilterState() !== "all"` und mindestens ein Projekt aus `data.new_projects` (bzw. `[data.new_project]`) in `currentSmartInboxRawSuggestions` existiert, aber durch `matchesInboxCategoryFilter(item, getInboxFilterState())` ausgeblendet würde, setze den Filter automatisch per `setInboxFilterState("all")` auf `"all"` zurück.
     - Bei `split_all`: wenn `selectedInboxProjects.size === 0` und `Array.isArray(data.new_projects)` nicht leer ist, füge alle Einträge aus `currentSmartInboxRawSuggestions`, deren `item.project` in `data.new_projects` liegt und `isInboxProjectEligibleForMovieQueue(item)` erfüllt, zu `selectedInboxMovieProjects` hinzu und führe `renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set())` aus, damit Haken, Filter-Reset und Bulk-Leiste `Als Filmreihe verarbeiten (N)` sofort synchron sichtbar sind.
   - **`updateProjectProcessingStatus(activeProjects)` (`gui/static/app.js:2540–2601`):**
     - Berücksichtige `const isSplitting = splittingInboxProjects.has(p); const isBusy = Boolean(isProcessing || isSplitting);`.
     - Für `.btn-select-smart`: rufe `configureSmartInboxButton(btn, p, isProcessing, jobStatus)` wie bisher mit `isProcessing` auf; ist `!isProcessing && isSplitting`, setze danach `btn.disabled = true; btn.style.opacity = "0.5"; btn.style.cursor = "not-allowed";` (damit kein falsches Warteschlangen-Badge erscheint, der Button aber während des Splits gesperrt bleibt).
     - Sperre `.btn-delete-smart`, `.btn-toggle-split-panel`, `.btn-split-all-inbox` und `.btn-split-single-inbox` bei `isBusy` (`disabled = true`, `opacity = "0.5"`, `cursor = "not-allowed"`) und gib sie bei `!isBusy` wieder frei.
   - Exportiere `getInboxItemVideoRelpaths`, `expandedInboxSplitProjects`, `splittingInboxProjects`, `splitInboxProjectAll` und `splitInboxProjectSingle` im `globalThis`-Block (`gui/static/app.js:12632–12677`).
   - Ergänze in `gui/static/style.css` die Styles für `.smart-inbox-split-panel` (`flex-basis: 100%; width: 100%;` + Theme-Variablen).
   - **Cache-Busting synchron auf `?v=136`:** `gui/static/index.html` (`style.css?v=136`, `app.js?v=136`, `utilities.css?v=1` in `Z. 13` bleibt `1`!), alle 12 `./js/...`-Imports in `gui/static/app.js` und alle 3 `./...`-Imports in `gui/static/js/film_wizard.js`.

4. **Tests & Dokumentation:**
   - `tests/test_inbox_split_project.py` (neu, `unittest.TestCase`, `tempfile.TemporaryDirectory()`, gemocktes `gui.core.trash.send_to_trash`, kein `pytest`-Import): prüft AK1–AK4 inkl. Kriterium-2-Sample (`trailer.mkv` < 300 MB neben > 300 MB-Hauptfilmen), Ein-Wort-Titeln (`Inception.2010`, `Dark.S01E01`), `suggested_query`-Schutz (`"The Fast and the Furious - fun2001"`, `"2001 A Space Odyssey - disc1"`), case-insensitiver `_1`-Kollision, Symlink-/Traversal-/Temp-Guards und `HTTP 409` bei Job-Claim.
   - `tests/frontend/inbox_split_project.test.js` (neu, `node:test` + `node:assert/strict`): prüft AK5–AK6 inkl. Mock-DOM-Sicherheit, 6-s-Refresh-Persistenz, XSS-Escaping, Live-Suche via `video_relpaths`, automatischem Filter-Reset `"tv" -> "all"` nach `split_all`, `selectedInboxMovieProjects`-Vorauswahl + Bulk-Leiste `Als Filmreihe verarbeiten (N)`, TV-Nichtvorauswahl sowie Job-/In-Flight-Sperre in `updateProjectProcessingStatus`.
   - `API.md` & `ROADMAP.md` (`#104` + Querverweis in `#71`) aktualisieren.
