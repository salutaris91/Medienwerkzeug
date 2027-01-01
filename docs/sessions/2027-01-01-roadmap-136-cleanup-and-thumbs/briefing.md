---
kind: plan
status: approved
approved_by: alex
approved_on: 2027-01-01
approval_quote: "passt | ja go wie empfohlen"
source: roadmap#136
alex_option_choice: "Option C: Komplett-Fix in processor.py (NameError-Fixes, tv_thumb_override-Retry-Sicherheit, nicht-destruktive Endungsbereinigung, kein .nfo.bak in Inbox/Outbox) + cleanup.py (.nfo.bak-Sibling-Prüfung, Validator-synchrone Rollenäquivalenz, Serien-Hauptdateien-Cloud-Ledger, sichere Inbox-Orphan-Sidecar-Erkennung mit Job- & Download-Schutz) + späterer beaufsichtigter Einmal-Nachzug der 18 aktuellen Episoden-Thumbs auf NAS & pCloud"
alex_option_date: 2027-01-01
---

# Technisches Briefing: `ROADMAP #136` — Episoden-Vorschaubild-Mitnahme & Aufräum-Erkennung für `Serien-Hauptdateien` / verwaiste Inbox-Begleitbilder härten (Option C)

- **Datum:** 2027-01-01
- **Ausgangslage (Live-Befund `v175` auf `nas-ts`):**
  1. **`NameError` beim Episoden-Vorschaubild-Override & Video-Fallback (`gui/workers/processor.py:81, 106`):** `_apply_episode_thumb_or_fallback` speichert das Vorschaubild als `{clean_title}-thumb.<ext>` (z. B. `.webp`) nach `current_dir` und entfernt dabei das vorläufige `.jpg`, wirft jedoch unmittelbar danach bei gesetzter `task_id` `NameError: name 'commit_job_retry_state' is not defined` (da `commit_job_retry_state` nur lokal in `_process_worker_body` importiert wurde). Der `except Exception`-Block fängt den `NameError` ab und gibt `(ep_thumb_name, ep_thumb_path, False, False)` mit dem gelöschten `.jpg`-Pfad zurück. Dadurch bleibt jedes `*-thumb.webp` verwaist in `/media/Input` liegen und wird im Aufräum-Dialog als `"unprocessed"` (*„Unverarbeitet“*) gelistet. Zwei weitere schlafende `NameError`-Stellen existieren in `_patch_nfo_tags_safe` (Zeile `258`: `JobCancelledError`) und `job_queue_worker` (Zeile `4869`: `copy`).
  2. **Lokale `tvshow.nfo.bak.<ts>` & `Serien-Hauptdateien` im Aufräum-Dialog (`gui/workers/processor.py:2081, 2087, 2960..3065` + `gui/core/cleanup.py:186-258, 720-754, 904-941`):** Staging-Patches auf `tvshow.nfo` in der Outbox erzeugten `tvshow.nfo.bak.<YYYYMMDD_HHMMSS>`, die nicht aufs NAS kopiert wird, im 1:1-Check von `_verify_outbox_unit` jedoch `any_missing = True` → `"local_only"` (*„Noch nicht auf Ziel“*) auslöste. Zusätzlich scheitert `Serien-Hauptdateien` auf Bestandsserien bei abweichender Bild-Endung übersprungener `auto`/`keep`-Artworks sowie nach vorherigem Wegräumen aller Staffelordner (`seasons == []`) bei aktivem Cloud-Target (`pcloud`), weil `record_outbox_target_sync` bislang nur Videodateien im `sync_ledger.json` verbuchte.

---

## 1. Verbindlicher Datei-Scope

- **Geänderte Produktionsdateien (2 Backend-Dateien, 0 Frontend-Dateien — KEIN `?v=`-Cache-Buster-Bump!):**
  1. `gui/workers/processor.py`
  2. `gui/core/cleanup.py`
- **Dokumentation (2):**
  3. `API.md` (`GET /api/paths/preview_clean` / `POST /api/paths/preview_clean`: `.nfo.bak`-Sibling-Deckung, Rollenäquivalenz & Cloud-Ledger für `show_metadata` bei `seasons == []`, verwaiste lose Inbox-Begleitbilder als `junk` vs. Schutz aktiver/laufender Videos & Privatbilder)
  4. `ROADMAP.md` (neuer Eintrag `136` in Übersichtstabelle + Abschnitt `## 136.` als `[x] erledigt`)
- **Neue Tests (1 — KEINE bestehenden Alt-Testdateien ändern!):**
  5. `tests/test_roadmap_136_cleanup_and_thumbs.py` (`unittest.TestCase`, kompatibel mit `python3 -m unittest discover -s tests -p "test_*.py"`)

---

## 2. Backend-Spezifikation im Detail

### 2.1 `gui/workers/processor.py`

1. **`NameError`-Fallen beseitigen:**
   - Auf Modulebene `import copy` ergänzen (behebt `copy.deepcopy(job["params"])` in `job_queue_worker` Zeile `4869`).
   - Am Anfang von `_apply_episode_thumb_or_fallback` (`Zeile 68`): `from gui.core.jobs import JobCancelledError, commit_job_retry_state`.
   - Am Anfang von `_patch_nfo_tags_safe` (`Zeile 248`): `from gui.core.jobs import JobCancelledError`.

2. **Episoden-Thumb-Persistenz (`tv_thumb_override`), Retry-Wiederherstellung & nicht-destruktive Konkurrenz-Bereinigung:**
   - In `_apply_episode_thumb_or_fallback`:
     - Im Override-Zweig (`mode in ("staged", "upload", "url")`, Zeilen `76–83`) bei erfolgreichem Speichern zusätzlich `tv_thumb_override_map[filename] = bn` aktualisieren (Parameter `tv_thumb_override_map=None` optional ergänzen) und in `commit_job_retry_state(task_id, retry_state={"tv_thumb_generated": {filename: bn}, "tv_thumb_override": {filename: bn}})` persistieren.
   - In `_process_worker_body` (`Zeile 2013`):
     - `tv_thumb_override_map = dict(retry_state.get("tv_thumb_override", {})) if isinstance(retry_state.get("tv_thumb_override"), dict) else {}` einlesen.
   - In der Episoden-Schleife **direkt vor** `if show_id and provider:` (`Zeile 2566`):
     - Standard bleibt `ep_thumb_name = f"{clean_title}-thumb.jpg"`, `ep_thumb_path = os.path.join(current_dir, ep_thumb_name)`, `ep_thumb_generated_this_run = False`, `ep_thumb_override_applied = False`.
     - Prüfe `remembered_thumb = tv_thumb_map.get(filename)`:
       Ist `isinstance(remembered_thumb, str)` und `os.path.basename(remembered_thumb) == remembered_thumb` und `remembered_thumb.lower().startswith(f"{clean_title.lower()}-thumb.")` und `os.path.splitext(remembered_thumb)[1].lower() in (".jpg", ".jpeg", ".png", ".webp")`:
       - Setze `ep_thumb_name = remembered_thumb` und `ep_thumb_path = os.path.join(current_dir, ep_thumb_name)`.
       - Ist `not file_already_in_outbox` und `os.path.isfile(ep_thumb_path)` und `not os.path.islink(ep_thumb_path)`:
         setze **sofort hier** `ep_thumb_generated_this_run = True` und `protected_episode_paths.add(ep_thumb_path)`.
         Falls zusätzlich `tv_thumb_override_map.get(filename) == remembered_thumb`, setze `ep_thumb_override_applied = True` (bereits materialisiertes Override-Thumb aus Vorversuch liegt fertig auf Platte!).
       - Ist `file_already_in_outbox` wahr und `tv_thumb_override_map.get(filename) == remembered_thumb`:
         prüfe `outbox_remembered_p = os.path.join(dest_dir_outbox, remembered_thumb)`: falls `os.path.isfile(outbox_remembered_p)` und `not os.path.islink(outbox_remembered_p)`, setze `ep_thumb_override_applied = True` (damit ein NAS-Step-Retry nach bereits erfolgtem Outbox-Move die Konkurrenz-Bereinigung auf dem NAS weiterhin ausführt!).
   - Im Block `if show_id and provider:` (`Zeilen 2569–2631`):
     - Im `else:`-Zweig (`generate_episode_nfo`): `generate_episode_nfo` schreibt ggf. `default_jpg_thumb = os.path.join(current_dir, f"{clean_title}-thumb.jpg")`.
       - Falls `ep_thumb_override_applied` bereits aus dem Vorversuch wahr ist und `os.path.isfile(ep_thumb_path)` (`ep_thumb_name.lower() != f"{clean_title.lower()}-thumb.jpg"`): falls `generate_episode_nfo` daneben `default_jpg_thumb` neu erzeugt hat (`not existed_default_jpg_before` und `os.path.isfile(default_jpg_thumb)` und `not os.path.islink(default_jpg_thumb)` und `not os.path.samefile(default_jpg_thumb, ep_thumb_path)`), entferne `default_jpg_thumb`, damit das wiederhergestellte Override-`.webp`/`.png` allein erhalten bleibt!
       - Andernfalls (regulärer Erstlauf ohne vorab wiederhergestelltes Override): prüfe `default_jpg_name = f"{clean_title}-thumb.jpg"` und `default_jpg_path = os.path.join(current_dir, default_jpg_name)` wie bisher auf Neuanlage und setze `ep_thumb_name = default_jpg_name`, `ep_thumb_path = default_jpg_path`, `ep_thumb_generated_this_run = True`, `protected_episode_paths.add(default_jpg_path)`, `tv_thumb_map[filename] = default_jpg_name`.
   - Beim Aufruf von `_apply_episode_thumb_or_fallback` (`Zeile 2633`):
     - Nur aufrufen, wenn `not file_already_in_outbox` **und nicht** (`ep_thumb_override_applied` und `os.path.isfile(ep_thumb_path)` und `not os.path.islink(ep_thumb_path)`) — so wird bei einem Retry nach Ablauf der In-Memory-`_STAGED_ARTWORK_REGISTRY` kein `ValueError("Staged fehlt")` ausgelöst, sondern das bereits fertig in `current_dir` liegende Override-Bild sicher wiederverwendet!
   - In `episode_allowed_files` (`files_param is not None`, `Zeilen 2778–2805`):
     - `episode_allowed_files.add(ep_thumb_name)` aufnehmen.
   - Beim Verschieben nach `dest_dir_outbox` (`Zeilen 2806–2839`):
     - Im `auto`-Zweig (`not ep_thumb_override_applied and not overwrite_nfo`): Prüfe, ob in `dest_dir_outbox` bereits irgendeine reguläre Nicht-Symlink-Datei `{clean_title}-thumb{ext}` für `ext in (".jpg", ".jpeg", ".png", ".webp")` (case-insensitiv per `os.listdir(dest_dir_outbox)`) existiert; falls ja, `ep_thumb_path` als Duplikat entfernen statt ein zweites Vorschaubild anderer Endung daneben zu legen.
     - Bei `ep_thumb_override_applied == True`: `dst_thumb = os.path.join(dest_dir_outbox, ep_thumb_name)` kopieren/verschieben; **nach** `safe_move_recursive` (`nach Zeile 2838`) prüfen, dass `os.path.isfile(dst_thumb) and not os.path.islink(dst_thumb)` gilt, und erst dann in `dest_dir_outbox` alle konkurrierenden regulären Nicht-Symlink-Dateien `entry` mit `entry.lower() in {f"{clean_title.lower()}-thumb{e}" for e in (".jpg", ".jpeg", ".png", ".webp")}`, `entry.lower() != ep_thumb_name.lower()` und `not os.path.samefile(os.path.join(dest_dir_outbox, entry), dst_thumb)` per `os.remove` bereinigen.
   - Im `nas_transfer`-Task-Dict (`Zeile 2902`) `"ep_thumb_override_applied": bool(ep_thumb_override_applied)` und `"ep_thumb_name": ep_thumb_name if ep_thumb_override_applied else None` übergeben.
   - In `_handle_transfer_task` (`task_type == "nas_transfer"`, `Zeilen 410–415`):
     - Nach dem Kopieren der Begleitdateien: Wenn `task.get("ep_thumb_override_applied")` wahr ist und `ovr_thumb_name = task.get("ep_thumb_name")` gesetzt ist, prüfe `kept_nas_thumb = os.path.join(dest_dir_nas, ovr_thumb_name)`. Nur wenn `os.path.isfile(kept_nas_thumb) and not os.path.islink(kept_nas_thumb)` und `os.path.getsize(kept_nas_thumb) > 0`, durchlaufe `os.listdir(dest_dir_nas)` und verschiebe jede konkurrierende reguläre Nicht-Symlink-Datei `entry` mit `entry.lower() in {f"{clean_title.lower()}-thumb{e}" for e in (".jpg", ".jpeg", ".png", ".webp")}`, `entry.lower() != ovr_thumb_name.lower()` und `not os.path.samefile(os.path.join(dest_dir_nas, entry), kept_nas_thumb)` **nicht-destruktiv** via `trash.send_to_trash(cand_nas_path, force=False)` in die Quarantäne (mit `try/except Exception` + Warn-Log, niemals den abgeschlossenen NAS-Transfer scheitern lassen).

3. **Keine lokalen `.nfo.bak.*`-Dateien in Staging-Ordnern (Inbox/Outbox):**
   - Setze `create_backup=False` bei allen Staging-Patches auf Serien-NFOs in `processor.py`:
     - Zeile `2081`: `patch_nfo_fields(show_nfo_target_path, col_fields_show, create_backup=False)`
     - Zeile `2087`: `_patch_nfo_tags_safe(show_nfo_target_path, show_overrides, params.get("tags"), extra_tags=pre_show_tags, create_backup=False, label="tvshow.nfo")`
     - Zeilen `2960`, `2968`, `3006`, `3013`, `3065`: jeweils `create_backup=False` in `patch_nfo_fields(...)` ergänzen (`_patch_nfo_tags_safe` hat ohnehin Default `create_backup=False`).
   - **Unverändert `create_backup=True` lassen** auf allen echten NAS-Zielpfaden (`Zeilen 467, 611, 629, 697, 703` sowie im `tool_nfo_agent` `Zeilen 4364–4617`)!

---

### 2.2 `gui/core/cleanup.py`

1. **Konstanten & Regex-Definitionen:**
   - `_NUMBERED_BACKDROP_RE = re.compile(r"^(?:fanart|backdrop)-([1-9]\d*)\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)` (unterstützt auch mehrstellige Indizes wie `fanart-10.webp`).
   - `_NFO_BACKUP_RE = re.compile(r"^(.+\.nfo)\.bak(?:\.\d{8}_\d{6}(?:_\d+)?)?$", re.IGNORECASE)`.
   - `_SEASON_POSTER_META_RE = re.compile(r"^season(?:(0|[1-9]\d?)|(-specials))(?:-poster)?\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)`.
   - `_INBOX_ALL_ART_SIDECAR_RE = re.compile(r"^(.+)-(thumb|poster|fanart|backdrop|logo|clearlogo|banner|landscape)\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)`.
   - `_INBOX_MEDIA_MARKER_RE = re.compile(r"(?:\bS\d{1,4}\s*E\d{1,4}\b|\((?:19|20)\d{2}\))", re.IGNORECASE)`.
   - `_SUBTITLE_SIDE_EXTS = (".srt", ".vtt", ".ass", ".ssa", ".sub", ".idx")`.

2. **`.nfo.bak*`-Sibling-Deckung in `_verify_outbox_unit` (Outbox Serien & Filme):**
   - `.nfo.bak*`-Dateien verbleiben regulär in `records` (werden im Dialog angezeigt und beim Bereinigen mit in die Quarantäne verschoben).
   - Fehlt für ein `rec` der exakte Pfad `nas_fp` auf `target`, prüfe `m_bak = _NFO_BACKUP_RE.match(os.path.basename(rec["rel_path"]))`:
     - Falls `m_bak`: `base_nfo = m_bak.group(1)` und `nas_parent_dir = os.path.dirname(nas_fp)`.
     - Prüfe plattformübergreifend echt case-sensitiv per `os.listdir(nas_parent_dir)` (falls `os.path.isdir(nas_parent_dir)` und `not os.path.islink(nas_parent_dir)`):
       - Ist `base_nfo` exakt in `entries` enthalten: prüfe `sib_fp = os.path.join(nas_parent_dir, base_nfo)`. Ist `os.path.islink(sib_fp)` oder `not os.path.isfile(sib_fp)` oder `os.stat(sib_fp).st_size <= 0` (oder wirft `OSError`), setze `any_incomplete = True`; andernfalls gilt der `.nfo.bak*`-Begleitrest als durch das NAS-NFO abgedeckt (`any_found = True`, kein `any_missing`).
       - Fehlt `nas_parent_dir` oder ist `base_nfo` nicht in `entries`: `any_missing = True` (fail-closed!).

3. **Validator-synchrone Rollenäquivalenz für `is_show_meta=True` in `_verify_outbox_unit`:**
   - Übergib `settings=None` optional an `_verify_outbox_unit` (aus `_scan_outbox_projects` durchgereicht).
   - Fehlt bei `is_show_meta=True` der exakte Pfad `nas_fp` (und es ist kein `.nfo.bak*`), prüfe `_has_equivalent_nas_show_meta_artwork(nas_show_dir, os.path.basename(rec["rel_path"]), settings)` mit `nas_show_dir = _resolve_nas_path(target, cat_entry, unit_rel_dir, media_type)`:
     - Voraussetzung: `nas_show_dir` existiert, `os.path.isdir(nas_show_dir)` und `not os.path.islink(nas_show_dir)`.
     - Lade `val = artwork_validators.get_validator((settings or {}).get("media_server", "emby") or "emby")`.
     - **Fall A — Nummerierter Backdrop (`m_nb = _NUMBERED_BACKDROP_RE.match(fname)`):**
       `idx = m_nb.group(1)`. Erlaubt sind ausschließlich exakt gleich indizierte Dateinamen `{f"fanart-{idx}{e}" for e in _IMG_EXTS} | {f"backdrop-{idx}{e}" for e in _IMG_EXTS}` (case-insensitiv in `os.listdir(nas_show_dir)`, reguläre Nicht-Symlink-Datei mit `st_size > 0`). Matcht **niemals** unnummeriertes `fanart.jpg` oder einen anderen Index!
     - **Fall B — Unnummerierte Primär-Rollen (`poster`, `backdrop`, `logo`, `banner`):**
       Bilde je aktiver Rolle (`logo` nur bei `val.supports_logos`, `banner` nur bei `val.supports_banners`) die Menge aller unnummerierten Dateinamen `{f"{os.path.splitext(n)[0].lower()}{e}" for n in role_names for e in (".jpg", ".jpeg", ".png", ".webp") if "/" not in n}` aus `val.get_series_<role>_names()`. Gehört `fname.lower()` zu einer dieser Rollenmengen, gilt sie auf dem NAS als vorhanden, wenn in `nas_show_dir` mindestens eine reguläre Nicht-Symlink-Datei (`st_size > 0`) aus **derselben** unnummerierten Rollenmenge existiert.
     - **Fall C — Staffel-Poster (`m_sp = _SEASON_POSTER_META_RE.match(fname)`):**
       Nur wenn `val.supports_season_posters` wahr ist! Bestimme `s_num = 0 if m_sp.group(2) else int(m_sp.group(1))`. Erweitere `val.get_season_poster_names(s_num)` um `.jpeg`-Varianten und prüfe jeden relativen Kandidatenpfad Segment für Segment case-insensitiv via `os.listdir` unter `nas_show_dir` (jedes Zwischenverzeichnis kein Symlink, Zieldatei reguläre Nicht-Symlink-Datei mit `st_size > 0`, **ohne** `matches_artwork_name`-Nummernsuffix-Regex, sodass `season01` niemals `season010` matcht!).
     - Trifft Fall A, B oder C zu → `any_found = True` (kein `any_missing`). Alle übrigen Dateien (`tvshow.nfo`, unbekannte Extras wie `custom_notes.pdf`) liefern `False` → `any_missing = True` → `"local_only"`.

4. **Cloud-Ledger-Verbuchung für Serien-Hauptdateien (`record_outbox_target_sync` & `_scan_outbox_projects`):**
   - In `record_outbox_target_sync(outbox_subtree_path, target_id, settings=None)`:
     - Sammle wie bisher alle Videodateien rekursiv unter `sub_real` in `found_records: list[tuple[str, int]]`.
     - Prüfe zusätzlich, ob `os.path.isdir(sub_real)` ein **Serien-Stammordner** ist:
       `rel_sub_posix = os.path.relpath(sub_real, outbox_real).replace("\\", "/") if sub_real != outbox_real else ""`
       Ein Ordner `sub_real != outbox_real` gilt als Serien-Stammordner, wenn `not is_season_folder_name(os.path.basename(sub_real))` **und** (`_is_series_dir(sub_real, None)` wahr ist **oder** `_match_category_for_rel(rel_sub_posix, cats)` ein `cat_entry` mit `cat_entry.get("media_type") == "series"` liefert und die Pfadsegment-Anzahl von `rel_sub_posix` exakt `len(cat_entry["segments"]) + 1` beträgt).
     - Ist `sub_real` ein Serien-Stammordner, nimm zusätzlich alle direkten Root-Dateien in `os.listdir(sub_real)` auf, die reguläre Nicht-Symlink-Dateien (`st_size > 0`), keine OS-/Temp-Dateien, keine Videos (bereits erfasst) und keine `_NFO_BACKUP_RE`-Dateien sind.
     - Ersetze `if not found_videos: return 0` durch `if not found_records: return 0` und schreibe alle `(rel_posix, sz)` aus `found_records` identisch in `outbox_transfers`.
   - Benenne/ergänze `_all_records_verified_in_cloud_ledger(records, active_cloud, outbox_ledger)` (identische Logik wie `_all_videos_verified_in_cloud_ledger`; `_all_videos_verified_in_cloud_ledger` bleibt als Alias erhalten, falls externe Tests es importieren!).
   - In `_scan_outbox_projects` (`Zeilen 936–941`):
     - `non_bak_meta_recs = [r for r in meta_recs if not _NFO_BACKUP_RE.match(os.path.basename(r["rel_path"]))]`
     - `all_seasons_synced = bool(seasons) and all(s["status"] == "synced" and not s["locked"] for s in seasons)`
     - `own_meta_cloud_ok = _all_records_verified_in_cloud_ledger(non_bak_meta_recs, active_cloud, outbox_ledger) if non_bak_meta_recs else bool(meta_recs)`
     - `show_meta_cloud_ok = all_seasons_synced or (not seasons and own_meta_cloud_ok)`
     - `m_st, m_ok = _verify_outbox_unit(..., settings=settings, show_meta_cloud_ok=show_meta_cloud_ok)`
     - `m_pre = bool(m_ok and m_st == "synced" and not locked_any and all(s["status"] == "synced" and not s["locked"] for s in seasons))`

5. **Verwaiste lose Inbox-Begleitbilder vs. Schutz aktiver Jobs, laufender Downloads & privater Bilder:**
   - **Helfer `_extract_claimed_root_video_stems_lower(scopes: dict) -> set[str]`:**
     Extrahiert aus `scopes.get("inbox_top_names_lower", set())` ausschließlich Einträge `c`, für die `is_video_file(c)` wahr ist: nimmt `os.path.splitext(c)[0].lower()` (und falls dieser Stamm auf `_neu` endet, zusätzlich `stem[:-4]`) auf. *(Reine Ordnernamen ohne Video-Endung werden ignoriert!)*
   - **Helfer `_extract_root_sidecar_video_stem_lower(filename: str) -> str | None` (für Claim-Sperre aktiver Jobs):**
     Liefert für einen Top-Level-Dateinamen `fn` den zugehörigen kleingeschriebenen Videostamm, falls `fn` auf `_neu.mkv` endet (`fn[:-8].lower()`), auf `.nfo` endet (`fn[:-4].lower()`), `_INBOX_ALL_ART_SIDECAR_RE` matcht (`m.group(1).lower()`) oder eine Untertitel-Endung aus `_SUBTITLE_SIDE_EXTS` trägt (für `foo.srt` und `foo.de.srt` / `foo.de.forced.srt`: prüfe alle Punkt-Präfixe bzw. liefere Menge möglicher Stämme `{parts_before_dots}`!).
   - **`is_inbox_rel_claimed(rel_path: str, scopes: dict) -> bool` erweitern:**
     - Wie bisher: `inbox_lock_all` oder `top_low in claimed_set` → `True`.
     - Zusätzlich für Top-Level-Dateien (`"/" not in norm`): Wenn `claimed_video_stems = _extract_claimed_root_video_stems_lower(scopes)` nicht leer ist und irgendein möglicher Sidecar-Videostamm von `top_low` in `claimed_video_stems` liegt → `True`! *(Sperrt `Show - S01E01-thumb.webp`, `.nfo`, `.de.srt`, `_neu.mkv` mechanisch als `"in_progress"` + HTTP `409` in `execute_paths_clean_request`, selbst wenn das Quellvideo die Inbox schon verlassen hat und der Gruppen-Job noch konvertiert/pausiert!)*
   - **Helfer `_match_orphanable_inbox_art_stem_lower(filename: str) -> str | None` (für `junk`-Vorauswahl):**
     - Matcht `m = _INBOX_ALL_ART_SIDECAR_RE.match(filename)`:
       - Nicht gematcht → `None`.
       - `stem, role = m.group(1), m.group(2).lower()`.
       - Ist `role in ("thumb", "fanart", "backdrop", "clearlogo")` → `return stem.lower()`.
       - Ist `role in ("poster", "logo", "banner", "landscape")` → `return stem.lower()` **nur dann**, wenn `_INBOX_MEDIA_MARKER_RE.search(stem)` zutrifft (schützt private Dateien wie `vereins-logo.png` oder `urlaub-landscape.jpg` vor automatischer Junk-Vorauswahl!).
   - **Vorab-Pass `active_loose_video_stems_lower` in `_scan_inbox_projects`:**
     - Sammle zunächst alle kleingeschriebenen Stämme aus `_extract_claimed_root_video_stems_lower(claimed_scopes)`.
     - Durchlaufe vorab alle Top-Level-Dateien `entry` in `entries`:
       - Überspringe Symlinks (`os.path.islink(e_abs)`) und Verzeichnisse (`not os.path.isfile(e_abs)`).
       - **Temp-/Partial-Video-Downloads:** Ist `is_temp_or_partial_file(entry)` wahr:
         - Falls `entry.lower().endswith("_neu.mkv")`: füge `entry[:-8].lower()` hinzu.
         - Falls Rsync-Temp `_RSYNC_TEMP_RE.match(entry)` (`.Name.mkv.Ab12Cd`): entferne führenden `.` und letzten `.XXXXXX`-Suffix → falls `is_video_file(inner)`: füge `os.path.splitext(inner)[0].lower()` hinzu.
         - Falls `.part` / `.tmp` / `.mwtmp` (inkl. `.mwtmp.<rest>`): schneide ab `.part`/`.tmp`/`.mwtmp` ab → falls `is_video_file(inner)`: füge `os.path.splitext(inner)[0].lower()` hinzu.
       - **Reguläre lose Videos (`is_video_file(entry)`):**
         - Falls `"sample" in entry.lower()`: kein aktives Hauptvideo (ignorieren).
         - Falls `not is_inbox_rel_claimed(entry, claimed_scopes)` und `_is_inbox_video_verified(rec, inbox_ledger, nas_state, eff_nas, eff_cloud, eff_cats)` wahr ist (`synced_inbox_original`): Video ist bereits fertig verarbeitet & synchronisiert → blockiert verwaistes Begleitbild **nicht**.
         - Sonst (unverarbeitetes oder gesperrtes loses Hauptvideo): füge `os.path.splitext(entry)[0].lower()` zu `active_loose_video_stems_lower` hinzu!
     - Im Haupt-Pass für lose Nicht-Video-Dateien (`cleanup.py:1053–1056`):
       - Nach `elif entry.lower().endswith(_INBOX_LOOSE_JUNK_EXTS) or is_ignorable_os_file(entry):` ergänze:
         `elif (art_stem := _match_orphanable_inbox_art_stem_lower(entry)) is not None and art_stem not in active_loose_video_stems_lower:` → `status, group, pre = "junk", "junk", True`.
       - Liegt `art_stem` in `active_loose_video_stems_lower` (oder ist es ein privates Bild wie `vereins-logo.png`), bleibt `status, group, pre = "unprocessed", "unprocessed", False`!

---

## Akzeptanzkriterien

- [ ] AK 1: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass `_apply_episode_thumb_or_fallback`, `_patch_nfo_tags_safe` und `job_queue_worker` bei gesetzter `task_id` ohne `NameError` durchlaufen, ein per Override (`url`/`staged`/`upload`) oder Video-Szenen-Fallback erzeugtes Episoden-Thumb (`.webp`, `.png`, `.jpg`) im Serien-Gruppenauftrag (`files[]`) vollständig aus `inbox_dir` nach `dest_dir_outbox` und `dest_dir_nas` übertragen wird (null `*-thumb.*`-Reste in `inbox_dir`), bei Step-Retry vor und nach dem Outbox-Move (`tv_thumb_override` in `retry_state`, auch nach gelöschtem Staged-Eintrag) erhalten bleibt und bei explizitem Override ein konkurrierendes älteres `<clean_title>-thumb.jpg` in Outbox entfernt bzw. auf dem NAS via `trash.send_to_trash(..., force=False)` nicht-destruktiv in die Quarantäne verschoben wird (während im `auto`-Modus vorhandene Thumbs anderer Endung geschützt bleiben).
- [ ] AK 2: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass Serien-Verarbeitungsläufe in Inbox/Outbox keine `tvshow.nfo.bak.*`-Dateien mehr anlegen (während NAS-seitige NFO-Patches weiterhin `.nfo.bak.*` auf dem NAS erzeugen) und dass bereits vorhandene `*.nfo.bak` / `*.nfo.bak.<YYYYMMDD_HHMMSS>[_<n>]`-Dateien in Outbox (Serie & Film) im Aufräum-Preview keinen `"local_only"`-Status mehr auslösen, sobald die zugehörige Basis-NFO echt case-sensitiv als reguläre Nicht-Symlink-Datei (`> 0` Bytes) auf dem NAS liegt (und bei fehlender/0-Byte/Symlink-Basis-NFO oder unbekannten Dateien wie `custom_notes.pdf` streng fail-closed bleiben).
- [ ] AK 3: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass `Serien-Hauptdateien` (`show_metadata`) auf Bestandsserien bei abweichender Bild-Endung/Variante (`poster.webp` vs. `poster.jpg`/`folder.jpg`, Plex `show.jpg`/`background.jpg`, `logo.webp` vs. `clearlogo.png`, `season02.webp` vs. `season02-poster.jpg` oder `Staffel 2/poster.jpg`) als auf dem NAS vorhanden erkannt werden — ohne Fehl-Matches zwischen `fanart-2.webp` und `fanart.jpg` oder `season01.webp` und `season10.jpg` — und dass `record_outbox_target_sync` auf Serien-Stammordnern (auch ohne verbleibende Videos) die Serien-Hauptdateien im `sync_ledger.json` verbucht, sodass `show_metadata` nach dem Wegräumen der Staffelordner (`seasons == []`) bei aktivem Cloud-Target (`pcloud`) `"synced"` (`preselected=True`) erreicht, während F2 (fehlender Cloud-Beweis → `"nas_only_cloud_unverified"`) und F5 (unfertige/leere Schwester-Staffel vorhanden → `preselected=False`) unangetastet bleiben.
- [ ] AK 4: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass verwaiste lose Begleitbilder (`Scrubs (2026) - S02E01 - ...-thumb.webp`, `Movie-fanart.webp`, `Film (2024)-logo.png`, `Serie - S01E01-poster.jpg`, inkl. neben einem bereits als `synced_inbox_original` bestätigten Nicht-`.mkv`-Original) in `inbox_dir` als `status="junk"` (`preselected=True`) eingestuft und per `POST /api/paths/clean` (`require_synced=True`) akzeptiert werden — während Begleitbilder neben einem unverarbeiteten Video, neben einem laufenden Temp-Download (`Film.mkv.part` / `.tmp` / `.mwtmp` / `_neu.mkv` / Rsync-Temp), während eines aktiven `files[]`-Gruppen-Jobs (`in_progress`, HTTP `409`, ohne Fehl-Sperre durch gleichnamige Ordner) sowie private Bilder ohne Medien-Kennung (`vereins-logo.png`, `urlaub-landscape.jpg`) strikt geschützt bleiben.
- [ ] AK 5: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass `API.md` und `ROADMAP.md` (`## 136.` erledigt) aktualisiert sind und alle bestehenden Backend- und Frontend-Tests unverändert grün laufen.


---

## 3. Prüfstand-Nachzug (`QZ 1` NAS-Bestandsschutz bei leerer Outbox & `QZ 4` Einzeldatei-Root-Job-Sperre)

Auf Basis des isolierten 5-Ziele-Prüfstands auf `fe1e057` (`Alex: „ja go wie empfohlen“`) sind zusätzlich diese beiden Lücken verbindlich zu schließen:

### 3.1 `QZ 1` — Schutz vorhandener NAS-Episodenbilder bei leerer Outbox sowie bei `mode in ("keep", "none")` (`gui/workers/processor.py`)
1. **Effektiven Override-Modus vorab bestimmen:**
   - Ermittle pro Episode vor `generate_episode_nfo` über denselben Key-Lookup wie `_apply_episode_thumb_or_fallback` den effektiven Episoden-Thumb-Modus `ep_ovr_mode` (`"auto"`, `"keep"`, `"none"`, `"url"`, `"staged"`, `"upload"` bzw. `"invalid"` bei Parse-Fehler).
   - Bestimme `nas_ep_dir_check = os.path.join(nas_serien, clean_show_name, f"Staffel {int(ep_season)}", clean_title)` (mit `try/except (ValueError, TypeError)`).
   - Helfer `_dir_has_episode_thumb(dir_path, clean_title) -> bool`: liefert `True`, wenn `dir_path` ein existierendes Nicht-Symlink-Verzeichnis ist und mindestens eine reguläre Nicht-Symlink-Datei (`st_size > 0`) mit `entry.lower() in {f"{clean_title.lower()}-thumb{e}" for e in (".jpg", ".jpeg", ".png", ".webp")}` enthält.
2. **Kein ungewolltes Provider-`.jpg` bei `keep`/`none` oder vorhandenem NAS-/Outbox-Thumb ohne Überschreib-Wunsch:**
   - `suppress_provider_ep_thumb = (ep_ovr_mode in ("keep", "none")) or (not ep_thumb_override_applied and ep_ovr_mode not in ("url", "staged", "upload") and not overwrite_nfo and (_dir_has_episode_thumb(dest_dir_outbox, clean_title) or _dir_has_episode_thumb(nas_ep_dir_check, clean_title)))`.
   - Im `finally:`-Block von `generate_episode_nfo`: Wenn `suppress_provider_ep_thumb` wahr ist, darf `default_jpg_thumb` **nicht** als `ep_thumb_generated_this_run = True` / `tv_thumb_map` registriert werden; wurde `default_jpg_thumb` gerade neu angelegt (`not existed_default_jpg_before` und `os.path.isfile(default_jpg_thumb)` und `not os.path.islink(default_jpg_thumb)`), ist es sofort per `os.remove(default_jpg_thumb)` zu entfernen!
3. **Outbox-Move & `nas_transfer` doppelt absichern:**
   - Vor dem Outbox-Move: Falls `ep_ovr_mode in ("keep", "none")` oder (`not overwrite_nfo` und `not ep_thumb_override_applied` und (`_dir_has_episode_thumb(dest_dir_outbox, clean_title)` oder `_dir_has_episode_thumb(nas_ep_dir_check, clean_title)`)), wird ein evtl. lokal erzeugtes `ep_thumb_path` verworfen (`os.remove`) statt nach `dest_dir_outbox` verschoben.
   - Übergib `"overwrite_nfo": bool(overwrite_nfo)` und `"ep_thumb_mode": ep_ovr_mode` im `nas_transfer`-Task-Dict; in `_handle_transfer_task` (`nas_transfer`) wird beim Kopieren von Begleitdateien jede `{clean_title}-thumb.*`-Datei übersprungen, wenn `task.get("ep_thumb_mode") in ("keep", "none")` gilt oder wenn `not task.get("ep_thumb_override_applied") and not task.get("overwrite_nfo") and _dir_has_episode_thumb(dest_dir_nas, clean_title)` zutrifft.

### 3.2 `QZ 4` — Sperrschutz für laufende/pausierte Einzel-Episoden- und Einzel-Film-Aufträge direkt in `inbox_root` (`gui/workers/processor.py` & `gui/core/cleanup.py`)
1. **In-Place-Rename loser Einzel-Filme persistieren (`gui/workers/processor.py`):**
   - Im Film-Zweig (`Zeile 3786`, `os.rename(filepath, target_filepath)`) bei gesetzter `task_id` analog zu `tv_renamed` sofort `commit_job_retry_state(task_id, retry_state={"movie_renamed": {video_file: target_filename}})` speichern.
2. **Claim-Scopes für Top-Level-Einzelvideo-Jobs ohne `params["files"]` ergänzen (`gui/core/cleanup.py`):**
   - Entferne den ungenutzten Wrapper `_extract_root_sidecar_video_stem_lower` in `gui/core/cleanup.py`.
   - Neuer Helfer `_get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=None) -> dict` (eingesetzt an allen 5 `get_claimed_cleanup_scopes`-Aufrufstellen in `gui/core/cleanup.py`):
     - Ruft `base_scopes = get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)` auf (kopiert `inbox_top_names_lower` in ein neues `set`, damit gemockte Rückgaben unangetastet bleiben).
     - Liest aktive Job-Snapshots über `jobs._snapshot_jobs_for_claims(jobs.ACTIVE_JOB_STATUSES, include_queue=True)` (null Disk-I/O unter Locks!).
     - Für jeden Snapshot ohne `params["files"]`, dessen `params.get("project_name")` eine **direkte Top-Level-Videodatei in `inbox_dir`** ist (relativer Einzelname ohne `/` oder `\` mit `is_video_file(name)` und `not os.path.isdir(os.path.join(inbox_dir, name))`, oder absoluter Pfad mit `realpath(dirname(p)) == realpath(inbox_dir)` und `is_video_file(basename(p))` und `not os.path.isdir(p)` — **niemals** ein Unterordner!):
       - Sammle alle einsegmentigen Root-Videonamen (`is_video_file(cand)`, kein `/` oder `\`; bei `bool(params.get("convert"))` zusätzlich `f"{splitext(cand)[0]}.mkv"`) aus `retry_state.get("tv_renamed", {}).values()`, `retry_state.get("movie_renamed", {}).values()`, `params.get("explicit_renames")`, `manifest.values()` (`target_filename` sowie `clean_title + orig_ext`) und — bei `media_type == "movie"` mit `params.get("movie_name")` — den analog zu `processor.py` bereinigten `clean_movie_name`-Varianten (`+ orig_ext` / `.mkv`).
       - Füge diese kleingeschriebenen Videonamen zu `inbox_top_names_lower` hinzu. Dadurch sperren `is_inbox_rel_claimed` und `active_loose_video_stems_lower` sowohl das umbenannte Einzelvideo als auch sein `*-thumb.*`/`.nfo`/`.srt`/`_neu.mkv` mechanisch als `"in_progress"` (`locked=True`, HTTP `409`) — auch nachdem das Video die Inbox bereits verlassen hat!

### Ergänzte Akzeptanzkriterien für den Nachzug
- [ ] AK 6: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass bei **leerer Outbox** und einem ausschließlich auf dem NAS vorhandenen Episodenbild (`<clean_title>-thumb.webp` sowie `<clean_title>-thumb.jpg`) ein Serien-Durchlauf ohne Überschreib-Wunsch (`mode="auto"`, `mode="keep"` und `mode="none"`, `overwrite_nfo=False`) weder ein Provider-`.jpg` in Inbox/Outbox zurücklässt noch das vorhandene NAS-Bild überschreibt oder durch ein zweites `.jpg` auf NAS dupliziert.
- [ ] AK 7: Es prüft (`tests/test_roadmap_136_cleanup_and_thumbs.py`), dass ein laufender oder pausierter Einzel-Episoden-Auftrag (`media_type="tv"`, `project_name="Scrubs.S02E09.mkv"`, ohne `params["files"]`) sowie ein Einzel-Film-Auftrag (`media_type="movie"`, `project_name="Matrix.1999.mp4"`, ohne `params["files"]`) nach dem In-Place-Rename in `inbox_root` sowohl das umbenannte Video als auch die zugehörigen Sidecars (`*-thumb.webp`, `.nfo`) im Aufräum-Preview als `status="in_progress"` (`locked=True`, `preselected=False`) und in `POST /api/paths/clean` mit HTTP `409` sperrt — **auch dann**, wenn das Video `inbox_root` bereits verlassen hat, während ein normaler Unterordner-Job (`project_name="SubFolder"`) weiterhin keine fremden Root-Dateien sperrt.
