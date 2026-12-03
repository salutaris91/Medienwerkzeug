---
kind: plan
status: approved
roadmap_item: "104"
session: 2026-12-03-inbox-split-movie-pack
fp1_approved_by: alex
fp1_approved_on: 2026-12-03
fp1_approval_quote: "ja Option A"
approved_by: alex
approved_on: 2026-12-03
approval_quote: "Ja, gib es frei, aber lass vorher nochmal den internen Reviewer drüber gucken, insbesondere im Hinblick auf irgendwelche Code-Kollisionen."
---

# Briefing & Approved ADR-Plan (`ROADMAP #104`): Mehrvideo-Sammelordner in `Deine Projekte` aufteilen & Unterordner-Fix für Filmreihen (Option A)

## Freigaben (Alex-Zitate)

- Ansatz-Entscheidung (2026-12-03): „ja Option A“
- Plan- & Gate-A2-Freigabe (2026-12-03): „Ja, gib es frei, aber lass vorher nochmal den internen Reviewer drüber gucken, insbesondere im Hinblick auf irgendwelche Code-Kollisionen.“
- Interner Plan-Review: Runde 1 `VERDICT: REVISE` (`plan-review-r1.md`, 6 Kollisions-Befunde eingearbeitet) → Runde 2 `VERDICT: APPROVE` (`plan-review-r2.md`, 0 offene Einwände).

## Ausgangslage & Ziel

Liegt in der Inbox ein Sammelordner mit mehreren Filmen einer Reihe — im realen NAS-Bestand `TeFstadthFros1GrmnDLA3180BuRyx65u/The.Fast.and.the.Furious.1-7.German.DL.AC3.1080p.BluRay.x265-FuN/funxd1.mkv`…`funxd7.mkv` (+ `.URL`-Dateien) — blockieren heute zwei Grenzen:
1. `Deine Projekte` (`#card-smart-inbox`) bietet keine Möglichkeit, Mehrvideo-Ordner direkt auf der Startseite in Einzelprojekte aufzuteilen.
2. `POST /api/split-project-file` (`gui/api/project_api.py:1100–1199`) lehnt jeden Unterordner-Pfad über `os.path.basename(file_name) != file_name` mit `Ungültiger Dateiname.` ab, hat einen `startswith(inbox_root_abs)`-Präfixfehler ohne Pfadtrenner, sucht Begleitdateien nur flach im Projekt-Stammverzeichnis, vergibt bei kryptischen Dateinamen (`funxd1.mkv`) kontextlose Zielordnernamen (`funxd1`) und lässt beim Leeren eines Release-Ordners Restdateien (`.URL`, `.sfv`, `Sample/`) stehen.

Ziel von **Option A (`ROADMAP #104`)** ist die End-to-End-Lösung für das sichere Aufteilen von Mehrvideo-Ordnern in Einzelprojekte direkt in `Deine Projekte` (einzeln oder alle auf einmal) inklusive Unterordner-Unterstützung, kontext-erhaltender Ordnerbenennung, Quarantäne-Bereinigung erschöpfter Quellordner und automatischer Vorab-Auswahl neu entstandener Film-Projekte für „Als Filmreihe verarbeiten“.

## Architekturentscheidungen (ADRs)

### ADR 1 — Erweiterung von `POST /api/split-project-file` & `video_relpaths` in `/api/inbox/analyze`
- **`get_inbox_suggestions()` (`gui/api/project_api.py:1743–1748`):**
  - Ergänzt auf jedem `suggestion_entry` das Feld `"video_relpaths"`: für `is_dir == True` die Liste der Pfade aus `sorted_non_sample_videos` relativ zu `full_path` (`os.path.relpath(v, full_path).replace("\\", "/")`), exakt in derselben Reihenfolge wie `"video_filenames"`; für `is_dir == False` eine leere Liste `[]`.
  - Bestehende Felder (`video_filenames`, `single_video_relpath`, `video_count`, `ignored_sample_count`, `ignored_samples`) bleiben unverändert.
- **`POST /api/split-project-file` (`gui/api/project_api.py:1100–1199`):**
  - Unterstützt zwei Modi im JSON-Body:
    1. **Einzel-Abspaltung (`file_name` angegeben, `split_all` nicht gesetzt/`False`):** Akzeptiert sichere relative Pfade innerhalb von `source_dir` (auch in Unterordnern wie `"Sub/funxd1.mkv"` sowie auf Root-Ebene `"Ep01.mkv"`). Funktioniert abwärtskompatibel auch dann, wenn im Projektordner nur 1 Video liegt (wichtig für `tests/test_inbox_analyze_cache.py:251`!).
    2. **Sammel-Aufteilung (`split_all: true`):** Erfordert einen nicht-leeren `project`-Ordner (`project != ""` und `project != "__inbox_recursive__"`), ermittelt alle Nicht-Sample-Videodateien im Projektordner über dieselbe Logik wie `get_inbox_suggestions()` (`GROUP_VIDEO_EXTENSIONS` + `find_sample_video_files`, ohne Symlinks, Dotfiles und Temp-Dateien `*_neu.mkv`/`*.mwtmp`/`*.part`), sortiert nach relativem Pfad (`p.lower()`). Enthält der Ordner `< 2` Nicht-Sample-Videos, antwortet der Endpunkt mit HTTP `400` (`{"status": "error", "error": "Ordner enthält weniger als 2 Hauptvideos zum Aufteilen."}`).
  - Erfolgs-JSON (HTTP `200`, abwärtskompatibel):
    `{"status": "success", "new_project": new_projects[0], "new_projects": new_projects, "source_quarantined": bool(source_quarantined)}`
  - `invalidate_inbox_cache()` wird in einem `finally`-Block garantiert immer genau einmal aufgerufen, sobald `len(new_projects) >= 1` Datei-/Ordnerbewegung stattgefunden hat (auch bei einem Teilfehler mitten in `split_all`).

### ADR 2 — Pfad-Confinement, Symlink-/Temp-Guards, Begleitdatei-Abgrenzung, Job-Claim-Sperre & Vorab-Sample-gesicherte Quellordner-Quarantäne
- **Pfad- & Symlink-Sicherheit:**
  - `inbox_real = os.path.realpath(inbox_root)`. `project == "__inbox_recursive__"` wird abgewiesen (`400`).
  - Bei gesetztem `project`: Prüfung gegen Pfadtrenner/`..`/Dot-Präfix auf Top-Level (`"/" in project or "\\" in project or project in (".", "..") or project.startswith(".")` → `400`); `source_dir = os.path.join(inbox_root, project)`; `os.path.islink(source_dir)` wird abgewiesen (`400`); fehlendes Verzeichnis `not os.path.isdir(source_dir)` liefert `404`; `source_real = os.path.realpath(source_dir)` muss `source_real != inbox_real` und `os.path.commonpath([source_real, inbox_real]) == inbox_real` erfüllen (`400`).
  - Bei `file_name`: Backslashes normieren, keine führenden `/` oder Laufwerksbuchstaben (`:` im ersten Segment), Segmente dürfen weder `""`, `"."`, `".."` noch Dotfiles (`seg.startswith(".")`) sein, und auf keinem Zwischensegment vom `source_dir` bis zur Zieldatei darf `os.path.islink(...)` wahr sein. `file_real = os.path.realpath(source_file_path)` muss `os.path.commonpath([file_real, source_real]) == source_real` erfüllen, reguläre Datei sein (`os.path.isfile`), eine Endung aus `GROUP_VIDEO_EXTENSIONS` besitzen und keine Temp-Datei (`*_neu.mkv`, `*.mwtmp`, `.mwtmp.` im Namen, `*.part`) sein.
- **Aktive Job-Sperre (`HTTP 409`):**
  - Bei nicht-leerem `project` wird vor jeder Änderung `from gui.core.jobs import get_claimed_inbox_top_folders` aufgerufen (hält intern die Lock-Hierarchie `job_queue.mutex -> active_jobs_lock` ein). Ist `project.lower()` in `{c.lower() for c in get_claimed_inbox_top_folders() if isinstance(c, str)}`, bricht der Request ohne Dateibewegung mit HTTP `409` und `{"status": "error", "error": "Projekt wird derzeit verarbeitet oder wartet in der Warteschlange."}` ab.
- **Vorab-Sample-Erfassung vor der ersten Dateibewegung (`pre_move_sample_reals`):**
  - **Wichtig (Kriterium-2-Sample-Schutz analog `#81` in `gui/workers/processor.py:480–482, 532–535`):** Bei nicht-leerem `project` werden **vor** dem ersten `shutil.move` einmalig alle Videodateien in `source_dir_abs` gesammelt und `find_sample_video_files([(rel_to_inbox, sz), ...])` ausgewertet (`pre_move_sample_reals = {os.path.realpath(os.path.join(inbox_root, r)) for r in sample_rels}`). Hintergrund: Ein Kriterium-2-Sample (`< 300 MB` neben `> 300 MB`, z. B. `trailer.mkv` ohne `"sample"` im Namen) würde nach dem Herausbewegen aller `> 300 MB`-Hauptfilme sonst nicht mehr als Sample erkannt, die Quarantäne blockieren und als falsches 1-Video-Filmprojekt wieder auftauchen.
  - Zusätzlich wird bei Einzel-Abspaltung verhindert, dass versehentlich ein Sample abgespalten wird? Nein: Im `Deine Projekte`-Panel werden über `video_relpaths` ohnehin ausschließlich Nicht-Sample-Videos angeboten, und falls jemand in `#view-folder` gezielt `file_name` übergibt, wird diese explizit angeforderte Datei aus `pre_move_sample_reals` entfernt (und regulär abgespalten), während alle übrigen `pre_move_sample_reals` im Quellordner beim Quarantäne-Check als Sample zählen.
- **Begleitdateien im konkreten Elternordner (`os.path.dirname(source_file_path)`):**
  - Für jedes abzuspaltenende Video (`safe_basename = os.path.basename(source_file_path)`, `base_name, _ = os.path.splitext(safe_basename)`) werden im selben Verzeichnis `file_parent_dir` neben `safe_basename` nur reguläre Nicht-Symlink-, Nicht-Dotfile-Dateien mitgenommen, deren Name `entry.startswith(base_name + ".")` oder `entry.startswith(base_name + "-")` erfüllt **und** die:
    - **keine** Videodatei (`os.path.splitext(entry)[1].lower() not in GROUP_VIDEO_EXTENSIONS`) sind (verhindert Verschlucken von Nachbar-Videos wie `funxd1-extended.mkv`),
    - **keine** Temp-Datei (`*_neu.mkv`, `*.mwtmp`, `.mwtmp.`, `*.part`) sind.
- **Erschöpften Quellordner in Quarantäne verschieben (`source_quarantined`):**
  - Nach Abschluss der Verschiebung(en) wird für nicht-leeres `project` (`source_real != inbox_real`) der gesamte `source_dir_abs` rekursiv (`os.walk(..., followlinks=False)`) geprüft:
    - Existieren keine Symlinks, keine Temp-Dateien (`*_neu.mkv`, `*.mwtmp`, `.mwtmp.`, `*.part`), keine versteckten Videos und **keine verbleibenden Nicht-Sample-Videodateien** (ein verbleibendes Video gilt als Sample, wenn `os.path.realpath(f_path) in pre_move_sample_reals` **oder** es im Fallback durch `find_sample_video_files` erkannt wird), wird `source_dir_abs` in einem eigenen `try/except`-Block über das Modul-Attribut **`trash.send_to_trash(source_dir_abs, force=True)`** (immer über `trash.send_to_trash` in `gui/api/project_api.py` aufrufen!) in die Quarantäne verschoben und `source_quarantined = True` gesetzt (schlägt `send_to_trash` fehl, wird eine Warnung geloggt und `source_quarantined = False` belassen, ohne bereits erfolgreiche `shutil.move`s mit einem HTTP-500 zu quittieren).

### ADR 3 — Kontext-erhaltende Ordnerbenennung, Ein-Wort-Titelschutz & `suggested_query`-Schutz
- **Helfer `_derive_split_project_base_name(project: str, rel_file: str) -> str` in `gui/api/project_api.py`:**
  1. `video_stem = os.path.splitext(os.path.basename(rel_file))[0]`.
  2. Ordnerkandidaten von innen nach außen sammeln: alle relativen Unterordnersegmente von `rel_file` (umgekehrte Reihenfolge: innerster zuerst) gefolgt vom Top-Level-Ordnernamen `project` (falls `project` gesetzt).
  3. Ignoriert werden beim Suchen des Titel-Kontexts:
     - generische Unterordnernamen (`sample`, `subs`, `subtitles`, `untertitel`, `extras`, `bonus`, `neuer ordner`, `new folder`, `downloads`, `download`, `film`, `movie`, `video`, `unbenannt`, `untitled`) sowie reine Disc-/Teil-Ordner (`^(?:cd|dvd|disc|disk|part|teil)\s*\d+$`, case-insensitiv),
     - obfuskierte Einzel-Token-Ordner ohne Trennzeichen (`not any(sep in cand for sep in ('.', '_', '-', ' ')) and len(cand) >= 10`, z. B. `TeFstadthFros1GrmnDLA3180BuRyx65u`).
  4. Aus dem ersten verbleibenden lesbaren Ordnerkandidaten wird `context_title` bestimmt:
     - Vor `clean_scene_tags()` werden Zahlenbereiche wie `(?i)\b(?:teil|parts?|films?|movies?)?\s*\d{1,2}\s*(?:[-–]|bis|to)\s*\d{1,2}\b` aus einer Arbeitskopie entfernt, danach `clean_scene_tags()` angewendet und abschließende Sammlungsbegriffe `(?i)\s+\b(?:collection|trilogie|trilogy|tetralogie|quadrilogy|anthology|box\s*set|boxset|complete|pack|filmreihe|reihe|saga)\b$` gestrippt.
     - Für `The.Fast.and.the.Furious.1-7.German.DL.AC3.1080p.BluRay.x265-FuN` ergibt `context_title` exakt `"The Fast and the Furious"`.
  5. Entscheidung, ob `video_stem` eigenständig genug ist (inkl. Ein-Wort-Filmen/-Serien wie `Inception.2010` oder `Dark.S01E01`):
     - `video_clean = clean_scene_tags(video_stem)`
     - `video_words = [w for w in re.findall(r'[A-Za-zÄÖÜäöüß]{3,}', video_clean) if w.lower() not in {'teil', 'part', 'film', 'movie', 'video', 'disc', 'disk', 'dvd'}]`
     - `video_has_year = bool(re.search(r'(?<!\d)(19|20)\d{2}(?!\d)', video_stem))`
     - `video_has_sxxexx = bool(re.search(r'(?i)(?<!\d)s\d{1,2}e\d{1,3}(?!\d)', video_stem))`
     - `has_sep = any(sep in video_stem for sep in (' ', '.', '_', '-'))`
     - `already_has_context = bool(context_title and context_title.lower() in video_clean.lower())`
     - `stands_alone = already_has_context or (len(video_words) >= 1 and (video_has_year or video_has_sxxexx)) or (len(video_words) >= 2 and has_sep)`
     - Wenn `context_title` vorhanden und `not stands_alone`:
       - Liegt die Datei zusätzlich in einem unmittelbaren Disc-/Teil-Unterordner `disc_seg` (`^(?:cd|dvd|disc|disk|part|teil)\s*\d+$`) und `disc_seg.lower()` steckt noch nicht in `video_stem.lower()`, wird `f"{context_title} - {disc_seg} - {video_stem}"` gebildet, sonst `f"{context_title} - {video_stem}"`.
     - Sonst bleibt `video_stem` unverändert als Basisname erhalten.
  6. Bereinigung über `limit_filename_length(sanitize_filename(candidate))` (Fallback auf `sanitize_filename(video_stem) or "Projekt"`) und **case-insensitive** Kollisionsauflösung im `inbox_root` über `_1`, `_2`, … (`existing_lower = {e.lower() for e in os.listdir(inbox_root_abs)}`, laufend aktualisiert während `split_all`, damit auf macOS/APFS und SMB-NAS keine Groß-/Kleinschreibungs-Kollisionen entstehen).
- **Konsistenter `suggested_query`-Schutz in `get_cleaner_suggested_query` UND `get_inbox_suggestions` (`gui/api/project_api.py:1366–1420, 1611–1645`):**
  - In `get_cleaner_suggested_query(folder_name, video_name_no_ext)`: Endet `folder_name` case-insensitiv auf `f" - {video_name_no_ext}"`, wird dieses Suffix vorab abgeschnitten (`prefix = folder_name[:-(len(video_name_no_ext) + 3)].strip()`) und — sofern `len(clean_scene_tags(prefix)) >= 2` — direkt `clean_scene_tags(prefix)` zurückgegeben. Außerdem greift Heuristik 4 (`len(folder_name) > 40`) nicht, wenn `video_name_no_ext` weder Trennzeichen (` `, `.`, `_`, `-`) noch Jahreszahl `(19|20)\d{2}` enthält, `folder_name` aber Trennzeichen besitzt.
  - **Schutz vor nachträglicher Regex-Überschreibung in `get_inbox_suggestions()` (`Z. 1626–1641`):** Wenn `is_dir and video_files` gilt und `item.lower().endswith(" - " + video_base_no_ext.lower())`, arbeiten die `suggested_query`-Schnitte für `tv_pattern`, `doku_pattern` und `year_pattern` in `Z. 1626–1641` auf `query_source_item = item[:-(len(video_base_no_ext) + 3)].strip()` (statt auf dem vollen `item`, während `tv_pattern.search(item)` für die `media_type`-Erkennung z. B. bei `"Breaking Bad - s01e01"` weiterhin den vollen Namen erkennt!) und überschreiben `suggested_query` nur dann, wenn der geschnittene String `sliced = query_source_item[:match.start()].strip(' ._-')` **nicht leer** ist (`if sliced: suggested_query = sliced`). Dadurch bleiben sowohl `"The Fast and the Furious - fun2001"` (`suggested_query == "The Fast and the Furious"`) als auch `"2001 A Space Odyssey - disc1"` (`suggested_query == "2001 A Space Odyssey"`) unbeschädigt.

### ADR 4 — Startseiten-UI in `Deine Projekte`, Mock-DOM-Sicherheit, Filter-/Refresh-Schutz & Cache-Busting `?v=136`
- **Zustands-Sets & Helfer in `gui/static/app.js`:**
  - `const expandedInboxSplitProjects = new Set();` (überlebt den 6-s-Refresh; beim Rendern werden Projekte entfernt, die nicht mehr in `rawSuggestions` mit `>= 2` Videos existieren).
  - `const splittingInboxProjects = new Set();` (Doppelklick-/In-Flight-Schutz während eines laufenden Split-Requests).
  - `getInboxItemVideoRelpaths(item)`: gibt für `item && item.is_dir === true` vorrangig `item.video_relpaths` (bereinigte Strings ohne leere Einträge) zurück; ist `item.video_relpaths === undefined`, fällt er für ältere Test-Fixtures auf `getInboxItemVideoFilenames(item)` zurück; für `is_dir !== true` immer `[]`.
  - In `matchesInboxSearchQuery(item, rawQuery)` (`gui/static/app.js:11941–11954`): prüft zusätzlich `Array.isArray(item.video_relpaths) && item.video_relpaths.some(...)`, damit obfuskierte Sammelordner wie `TeFstadthFros1GrmnDLA3180BuRyx65u` in der Live-Suche schon eingeklappt über den Unterordnernamen `"Fast"` gefunden werden.
- **Strikte Mock-DOM-Kompatibilität (`tests/frontend/inbox_*.test.js`, `roadmap_94_live_search.test.js`):**
  - `itemDiv` bleibt das einzige Top-Level-Kind pro Projekt in `#smart-inbox-list` und erhält `flex-wrap: wrap;` in `itemDiv.style.cssText`.
  - **Wichtig (Vermeidung von `insertBefore`/`parentNode`-Fehlern im Mock-DOM):** Der Toggle-Button `.btn-toggle-split-panel` wird bei `canSplit === true` (`item.is_dir === true && videoRelpaths.length >= 2`) **direkt im `itemDiv.innerHTML`-Template** in der rechten Button-Gruppe unmittelbar vor `.btn-delete-smart` (`gui/static/app.js:12497–12507`) ausgegeben und danach per `const splitToggleBtn = itemDiv.querySelector(".btn-toggle-split-panel"); if (splitToggleBtn) { ... }` gebunden!
  - Nur das aufgeklappte Panel `.smart-inbox-split-panel` wird (ausschließlich wenn `canSplit && expandedInboxSplitProjects.has(item.project)` wahr ist) über `document.createElement` + `appendChild` + `textContent` erzeugt und per `itemDiv.appendChild(panelDiv)` als letztes Kind an `itemDiv` gehängt.
  - **Explizite Verbotsliste für DOM-Methoden** (nicht in allen `createMockElement`-Harnesses vorhanden): `insertBefore`, `parentNode`, `parentElement`, `classList.toggle`, `document.createElementNS`, `el.closest`, `el.remove()`, `el.replaceChildren()`.
- **Ablauf bei `split_all` (`splitInboxProjectAll`) & Einzel-Abspaltung (`splitInboxProjectSingle`):**
  - Kein Aufruf von `loadDashboard()` (würde unnötig `/api/stats` feuern und `#dashboard-history-tbody` zurücksetzen) und kein paralleler unawaiteter `loadStatus()`-Call (würde `smartInboxFetchSeq` erhöhen und den laufenden Refresh abbrechen).
  - Stattdessen wird nach `data.status === "success"` gezielt `await refreshSmartInbox({ force: false })` aufgerufen: Da das Backend bereits `invalidate_inbox_cache()` ausgeführt hat, liest `force: false` die neue Ordnerstruktur sofort frisch ein und nutzt `inbox_codec_cache.json` für alle unberührten Projekte weiter (kein langsamer Komplett-`ffprobe` über die gesamte Inbox).
  - **Kategorie-Filter-Schutz (`"tv"` → `"movie"`):** Ist nach erfolgreichem Split `getInboxFilterState() !== "all"` und würde mindestens eines der neuen Projekte aus `data.new_projects` durch `matchesInboxCategoryFilter(item, getInboxFilterState())` ausgeblendet (typischer Fall: der 7er-Sammelordner war vorher `"tv"` unter aktivem Filter-Chip `Serien`, die 7 Einzelprojekte sind nun `"movie"`), wird der Kategorie-Filter automatisch über `setInboxFilterState("all")` auf `"all"` zurückgesetzt.
  - **Filmreihen-Vorauswahl nach `split_all`:** Wenn `selectedInboxProjects.size === 0` und `Array.isArray(data.new_projects)` nicht leer ist, werden alle Einträge aus `currentSmartInboxRawSuggestions`, deren `item.project` in `data.new_projects` liegt und `isInboxProjectEligibleForMovieQueue(item)` erfüllt, in `selectedInboxMovieProjects` eingetragen; anschließend wird `renderSmartInboxList(currentSmartInboxRawSuggestions, activeProjectsProcessing)` (inkl. `updateBulkActionsBarUI()`) ausgeführt, sodass Haken und Bulk-Leiste `Als Filmreihe verarbeiten (N)` sofort sichtbar sind.
- **In-Flight- & Job-Sperren in `updateProjectProcessingStatus(activeProjects)` (`gui/static/app.js:2540–2601`):**
  - Ist `isSplitting = splittingInboxProjects.has(p)` wahr (bei `isProcessing === false`), bleibt `.btn-select-smart` ein normaler Button (kein falsches `"Läuft – Warteschlange öffnen"`-Badge!), wird aber wie `.btn-delete-smart`, `.btn-toggle-split-panel`, `.btn-split-all-inbox` und `.btn-split-single-inbox` mit `disabled = true`, `opacity = "0.5"`, `cursor = "not-allowed"` gegen den 2-s-`pollQueue`-Tick gesperrt. Ist `isProcessing === true`, greift für `.btn-select-smart` unverändert `configureSmartInboxButton(..., true)` und alle übrigen Buttons inkl. Split-Buttons sind deaktiviert.
- **Styling & Synchrones Cache-Busting (`?v=136`):**
  - Theme-Token-basiertes Styling in `gui/static/style.css` für `.smart-inbox-split-panel` (`flex-basis: 100%; width: 100%;`), `.smart-inbox-split-header`, `.smart-inbox-split-list`, `.smart-inbox-split-row`, `.smart-inbox-split-path`.
  - Synchrones Anheben auf `?v=136` in `gui/static/index.html` (`style.css?v=136`, `app.js?v=136`; `utilities.css?v=1` in `Z. 13` bleibt unverändert auf `1`), allen 12 relativen Imports in `gui/static/app.js` und allen 3 relativen Imports in `gui/static/js/film_wizard.js`.
  - Export von `getInboxItemVideoRelpaths`, `expandedInboxSplitProjects`, `splittingInboxProjects`, `splitInboxProjectAll`, `splitInboxProjectSingle` auf `globalThis`.

## Erlaubte Dateien (`--allowed-paths`)

- `gui/api/project_api.py`
- `gui/static/app.js`
- `gui/static/style.css`
- `gui/static/index.html`
- `gui/static/js/film_wizard.js`
- `API.md`
- `ROADMAP.md`
- `tests/test_inbox_split_project.py`
- `tests/frontend/inbox_split_project.test.js`

## Akzeptanzkriterien

- **AK1 (Praxis-Fall Filmreihe im Unterordner + `split_all`):** `POST /api/split-project-file` mit `{"project": "TeFstadthFros1GrmnDLA3180BuRyx65u", "split_all": true}` teilt `The.Fast.and.the.Furious.1-7.German.DL.AC3.1080p.BluRay.x265-FuN/funxd1.mkv`…`funxd7.mkv` (+ `.URL`-Dateien) in `The Fast and the Furious - funxd1`…`7` auf, verschiebt den erschöpften Quellordner samt `.URL`-Dateien via `trash.send_to_trash` in die Quarantäne (`source_quarantined: true`), und `get_inbox_suggestions()` liefert danach 7 `movie`-Einträge mit `suggested_query == "The Fast and the Furious"`, `video_filenames == ["funxdX.mkv"]` und `video_relpaths == ["funxdX.mkv"]`.
- **AK2 (Einzel-Abspaltung, Begleitdateien, Kriterium-2-Samples & Abwärtskompatibilität):** `file_name` mit Unterordner (`"Sub/funxd1.mkv"`) verschiebt passende Untertitel (`funxd1.de.srt`, `funxd1-forced.srt`) aus `Sub/` mit, lässt gleichpräfixige Nachbar-Videos (`funxd1-extended.mkv`) unangetastet im Quellordner (`source_quarantined: false`) und verschiebt beim Abspalten aller Nicht-Sample-Videos den Restordner auch dann in die Quarantäne (`source_quarantined: true`), wenn darin ein Kriterium-2-Sample (`< 300 MB` ohne `"sample"` im Namen neben vorherigen `> 300 MB`-Hauptfilmen) oder `Sample/preview.mkv` zurückbleibt. Ein Projekt mit nur 1 Video (`{"project": "SplitProj", "file_name": "Ep01.mkv"}`) bleibt bei Einzel-Abspaltung HTTP `200` und invalidiert den Inbox-Cache.
- **AK3 (Benennung, Ein-Wort-Titel, `suggested_query`-Schutz & Kollisionsschutz):** Mehrwort- und Ein-Wort-Titel mit Jahr oder `SxxExx` (`Fast Pack/2.Fast.2.Furious.2003.German.1080p.mkv`, `Nolan Collection/Inception.2010.German.1080p.mkv`, `Serien Pack/Dark.S01E01.1080p.mkv`) behalten ihren eigenen Stamm ohne redundantes Präfix; abgespaltene Ordner wie `"The Fast and the Furious - fun2001"` und `"2001 A Space Odyssey - disc1"` behalten ihr sauberes `suggested_query` ohne Zerstörung durch `year_pattern`; existierende Zielordner im `inbox_root` werden case-insensitiv per `_1`, `_2` aufgelöst.
- **AK4 (Sicherheits- & Job-Claim-Guards):** Pfad-Traversal (`../outside.mkv`, `Sub/../../x.mkv`), absolute Pfade, Dotfiles, Symlinks (Projektordner, Zwischenordner oder Datei), Temp-Dateien (`*_neu.mkv`, `*.mwtmp`, `*.part`), Nicht-Video-Dateien, `< 2` Nicht-Sample-Videos bei `split_all: true` sowie ein durch aktive/wartende/pausierte Jobs beanspruchter Projektordner (`HTTP 409`) werden ohne Dateibewegung abgewiesen.
- **AK5 (Smart-Inbox-UI, Mock-DOM, Filter-Reset & Filmreihen-Vorauswahl):** `renderSmartInboxList` gibt `.btn-toggle-split-panel` im `itemDiv.innerHTML`-Template für Ordner mit `>= 2` Nicht-Sample-Videos aus, hängt `.smart-inbox-split-panel` nur aufgeklappt via `itemDiv.appendChild` an, hält den offenen Zustand über Hintergrund-Refreshes, rendert Pfade XSS-sicher via `textContent`, findet Sammelordner über `video_relpaths` in `matchesInboxSearchQuery`, sperrt Buttons während laufender Jobs und In-Flight-Splits (`updateProjectProcessingStatus`), ruft nach `split_all` `refreshSmartInbox({ force: false })` (ohne `/api/stats`) auf, setzt einen ausblendenden Kategorie-Filter (z. B. `"tv"`) automatisch auf `"all"` zurück und selektiert neu entstandene `movie`-Projekte in `selectedInboxMovieProjects` vor (`Als Filmreihe verarbeiten (N)` sichtbar), während TV-Folgen nicht als Filme angehakt werden.
- **AK6 (Cache-Busting & Doku):** `?v=136` ist über `index.html`, alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports synchron (`utilities.css?v=1` unverändert); `API.md` und `ROADMAP.md` (`#104` + Querverweis in `#71`) sind aktualisiert; sämtliche bestehenden Backend- und Frontend-Tests (inkl. `tests/test_movie_processing_fixes.py`) bleiben grün.
