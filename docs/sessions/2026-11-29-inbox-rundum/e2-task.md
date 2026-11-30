# Aufgabe Etappe E2 — Worker- & Datei-Hygiene: Vorschaubilder, Root-Schutz & Quellordner-Quarantäne

Setze **Etappe E2** aus `docs/sessions/2026-11-29-inbox-rundum/briefing.md` (Freigabe Alex: `"ja Freigabe; läuzft npch ein anderer Gate A 2 Lauf, gerne danach#"`) vollständig, sauber und strikt innerhalb der `Erlaubte Dateien` von **E2** um (`E2-AK1` bis `E2-AK4`, `ADR-02`).

## Kernpunkte für die Umsetzung (E2)

1. **Episoden-Vorschaubild `{clean_title}-thumb.jpg` vorbestandssicher mitnehmen (`E2-AK1`, `gui/workers/processor.py`):**
   - Vor `mw_metadata.generate_episode_nfo(...)` (`processor.py` um Z. 1790) `ep_thumb_path = os.path.join(current_dir, f"{clean_title}-thumb.jpg")` und `existed_ep_thumb_before = os.path.exists(ep_thumb_path)` festhalten.
   - Nur wenn `os.path.isfile(ep_thumb_path)` gilt **und** das Thumb im aktuellen Lauf erzeugt wurde (`(isinstance(res, dict) and bool(res.get("thumb")))` oder `not existed_ep_thumb_before` — niemals eine bereits vorab fremd im `inbox_root` liegende `{clean_title}-thumb.jpg` adoptieren!):
     - Vor `safe_move_recursive` explizit gegen `dst_thumb = os.path.join(dest_dir_outbox, f"{clean_title}-thumb.jpg")` prüfen: Existiert `dst_thumb` bereits und gilt `not overwrite_nfo`, wird `dst_thumb` **nicht** überschrieben (nicht blind durch `move_with_fallback` schicken!), sondern das frisch im `current_dir` erzeugte Duplikat `ep_thumb_path` mit Log-Hinweis entfernt; andernfalls wird `ep_thumb_path` sauber nach `dest_dir_outbox` verschoben (`move_with_fallback`).
     - Läufe ohne erzeugtes Thumb (`provider="manual"`) laufen ohne Fehler durch.

2. **Schutz fremder leerer Ordner bei Einzeldatei-/Root-Aufträgen (`E2-AK2`, `#68`, `gui/workers/processor.py`):**
   - Sobald `os.path.realpath(dir_path) == os.path.realpath(inbox_root)` gilt, ist jede rekursive Leerordner-Bereinigung tabu:
     - Sowohl in der Vorab-Bereinigung nach `explicit_renames`/`explicit_subs` (`processor.py` um Z. 1210: überspringen wenn `files_param is not None` **oder** `os.path.realpath(current_dir) == os.path.realpath(inbox_root)`)
     - als auch in `safe_move_recursive(...)` (`processor.py` um Z. 610, inkl. explizitem Schutz gegen `inbox_root` bzw. `cleanup_empty_dirs=False` bei Root-Aufträgen für TV und Film).
   - Leere Unterordner *innerhalb* eines dedizierten Projektordners (`os.path.realpath(current_dir) != os.path.realpath(inbox_root)`) werden wie bisher bereinigt.

3. **Abgesicherte Quellordner-Quarantäne nach erfolgreichen `files[]`-Serienaufträgen (`E2-AK3`, `#81` Teil 2, `gui/core/jobs.py`, `gui/workers/processor.py`):**
   - In `gui/core/jobs.py` unter strikter Einhaltung der bestehenden Lock-Reihenfolge (`job_queue.mutex` → `active_jobs_lock`) eine Hilfsfunktion `get_claimed_inbox_top_folders(exclude_job_id=None) -> set[str]` bereitstellen, die über alle Jobs mit aktivem Status (`"queued"`, `"running"`, `"pausing"`, `"paused"`, `"cancelling"`) außer `exclude_job_id` sämtliche Top-Level-Ordnernamen bzw. Dateinamen aus `params.get("project_name")` und `params.get("files")` sammelt.
   - In `process_worker` (`processor.py`): **Vor** dem Umbenennen/Verschieben der `validated_files` für jeden berührten Top-Level-Unterordner `<inbox_root>/<top_folder>` (nur wenn `relpath` mindestens ein Unterverzeichnis hat, also Datei in `<top_folder>/...` liegt!) die darin liegenden `GROUP_VIDEO_EXTENSIONS`-Dateien (`followlinks=False`, ohne Symlinks) scannen und über `find_sample_video_files(...)` das Set der vorab erkannten Sample-Pfade (`pre_identified_samples[top_folder]`) sichern (damit `< 300 MB`-Samples auch nach dem Wegschieben der `> 300 MB`-Hauptdatei zuverlässig als Sample bekannt bleiben!).
   - In `_finalize_job(...)` (läuft am Ende von `process_worker` vor `status="done"` in `job_queue_worker`!): Nur für `files_param is not None`, sofern `not transfer_errors`, `not is_job_cancelled(task_id)` und (falls `get_job(task_id)` existiert) `job.status not in ("error", "cancelled", "cancelling", "paused", "pausing")`:
     - Für jeden berührten `<top_folder>` prüfen:
       1. Existiert als Verzeichnis, ist **kein** Symlink (`not os.path.islink`), `os.path.realpath(candidate_dir)` liegt strikt unter `os.path.realpath(inbox_root)` (`commonpath == inbox_real` und `candidate_real != inbox_real`).
       2. Nicht in `get_claimed_inbox_top_folders(exclude_job_id=task_id)` enthalten (case-insensitiv verglichen für SMB-Sicherheit).
       3. Im gesamten `<top_folder>` (`os.walk(..., followlinks=False)`) liegt weder ein Symlink auf ein Video noch eine Temp-/Abbruchdatei (`*_neu.mkv`, `*.mwtmp`, `*.part`) noch irgendeine reguläre Videodatei aus `GROUP_VIDEO_EXTENSIONS`, deren Realpath nicht in `pre_identified_samples[top_folder]` enthalten ist.
     - Nur wenn alle 3 Prüfungen grün sind: `trash.send_to_trash(candidate_dir)` ausführen und protokollieren.

4. **Endungslisten & `Sample`-Projektordnername konsolidieren (`E2-AK4`, `#90 R1/R5`, `gui/core/helpers.py`, `gui/workers/processor.py`, `gui/api/project_api.py`, `gui/api/queue_api.py`):**
   - `GROUP_VIDEO_EXTENSIONS` aus `gui.core.helpers` durchgängig in `processor.py` (`safe_move_recursive`, `_finalize_job`, `is_single_file`, TV-Dateiliste) und `queue_api.py` nutzen.
   - `find_sample_video_files()` / seine Aufrufer (`project_api.py`, `queue_api.py`, `processor.py`): Ein Top-Level-Projektordner direkt unter `inbox_root`, der exakt `Sample` heißt (`Sample/Show.S01E01.mkv`), darf sein Hauptvideo **nicht** wegen des Projektordnernamens als Sample werten (`#90 R1`), während ein Unterordner `ShowS01E01/Sample/clip.mkv` sowie `*sample*.mkv` im Dateinamen weiterhin als Sample erkannt werden.

5. **Tests (`tests/test_inbox_group_files.py`, `tests/test_inbox_hygiene_81_68.py`):**
   - In `tests/test_inbox_group_files.py` gezielt die drei Vor-#68/#81-Tests `test_d3_regression_tv_single_file_job_without_files_cleans_empty_dirs`, `test_ak6_single_video_folder_job_execution` und `test_ak8_lanterns_group_job_no_nfo_collision_end_to_end` auf das neue Sollverhalten umstellen (Fremdordner bleibt im Root erhalten; leergezogene Gruppen-Quellordner inkl. Sample/Beifang liegen unversehrt in `self.trashed_items` ohne NFO-Überschreibung).
   - Neue Tests für alle Kriterien `E2-AK1` bis `E2-AK4` in `tests/test_inbox_hygiene_81_68.py` (alle Test-Artefakte in `tempfile`). Keine Dateien außerhalb von E2 `Erlaubte Dateien` berühren!
