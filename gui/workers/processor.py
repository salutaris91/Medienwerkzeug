import os, time, threading, subprocess, traceback, shutil
from gui.core.helpers import *
from gui.core.transfers import *
from gui.core.notifications import *
import gui.mw_metadata as mw_metadata
import gui.core.media as media
from gui.core.utils import load_settings, save_settings, clean_show_name, get_runtime_capabilities
from gui.core import artwork_validators
import gui.core.trash as trash

def _get_series_meta_files(settings):
    """Returns 'tvshow.nfo' and all server-specific series artwork names."""
    server_type = settings.get("media_server", "emby") or "emby"
    validator = artwork_validators.get_validator(server_type)

    show_artworks = []
    show_artworks.extend(validator.get_series_poster_names())
    show_artworks.extend(validator.get_series_backdrop_names())
    if validator.supports_logos:
        show_artworks.extend(validator.get_series_logo_names())
    if validator.supports_banners:
        show_artworks.extend(validator.get_series_banner_names())
    unique_artworks = []
    for art in show_artworks:
        if art not in unique_artworks:
            unique_artworks.append(art)

    return ["tvshow.nfo"] + unique_artworks

def _update_transfer_progress(target_id, file_idx, percent, msg, target_progresses, target_speeds, progress_lock, N, task_id, update_global_job_progress):
    import re

    with progress_lock:
        try:
            target_progresses[target_id][file_idx] = percent
            is_list = True
        except TypeError:
            target_progresses[target_id] = percent
            is_list = False

        speed_match = re.search(r'\(([\d.]+\s*[kKMG]i?B/s)\)', msg)
        if not speed_match:
            speed_match = re.search(r'([\d.]+\s*[kKMG]i?B/s)', msg)

        speed_str = speed_match.group(1) if speed_match else None
        if speed_str:
            try:
                target_speeds[target_id][file_idx] = speed_str
            except TypeError:
                target_speeds[target_id] = speed_str

    update_global_job_progress()

    if task_id:
        from gui.core.jobs import update_job
        with progress_lock:
            step_prog = int(sum(target_progresses[target_id]) / N) if (is_list and N > 0) else percent
        update_job(
            task_id,
            pipeline_step=target_id,
            pipeline_status="running",
            pipeline_progress=step_prog,
            pipeline_message=msg,
        )

def _set_transfer_pipeline_step(task_id, target_id, status=None, progress=None, message=None, job_message=None):
    if not task_id:
        return

    from gui.core.jobs import update_job
    update_job(
        task_id,
        message=job_message,
        pipeline_step=target_id,
        pipeline_status=status,
        pipeline_progress=progress,
        pipeline_message=message
    )

def _handle_transfer_task(
    task,
    task_id,
    target_progresses,
    target_speeds,
    progress_lock,
    N,
    log_message,
    update_global_job_progress
):
    import os
    import shutil
    from gui.core.jobs import JobCancelledError, wait_if_paused_or_cancelled

    wait_if_paused_or_cancelled(task_id)

    task_type = task["type"]
    file_idx = task.get("file_idx")

    if task_type in ["nas_transfer", "movie_nas_transfer"]:
        target_id = task.get("target_id", "nas")
        final_filename = task["final_filename"]

        def nas_progress_cb(percent, msg):
            _update_transfer_progress(
                target_id, file_idx, percent, msg,
                target_progresses, target_speeds, progress_lock,
                N, task_id, update_global_job_progress
            )

        if task_type == "nas_transfer":
            dest_dir_outbox = task["dest_dir_outbox"]
            dest_dir_nas = task["dest_dir_nas"]
            clean_title = task["clean_title"]

            log_message(f"[Transfer Thread]: Starte NAS-Kopieren für {final_filename} auf {target_id}...")
            _set_transfer_pipeline_step(
                task_id,
                target_id,
                status="running",
                progress=0,
                message="Kopieren auf NAS gestartet...",
                job_message="Kopieren auf NAS gestartet..."
            )
            success = run_rsync_with_progress(
                os.path.join(dest_dir_outbox, final_filename),
                os.path.join(dest_dir_nas, final_filename),
                task_id=nas_progress_cb
            )
            if not success:
                log_message(f"⚠️ [Transfer Thread]: Fehler beim Kopieren von {final_filename} auf {target_id}.")
                _set_transfer_pipeline_step(task_id, target_id, status="error", message="Fehlgeschlagen")
            else:
                with progress_lock:
                    target_progresses[target_id][file_idx] = 100
                # Copy accompanying files
                os.makedirs(dest_dir_nas, exist_ok=True)
                for f in os.listdir(dest_dir_outbox):
                    if f.startswith(clean_title) and f != final_filename:
                        shutil.copy(os.path.join(dest_dir_outbox, f), os.path.join(dest_dir_nas, f))
                log_message(f"[Transfer Thread]: Kopieren auf {target_id} fertig für {final_filename}.")
                _set_transfer_pipeline_step(
                    task_id,
                    target_id,
                    status="done",
                    progress=100,
                    message="Auf NAS gespeichert"
                )

        else:  # movie_nas_transfer
            dest_movie_dir_outbox = task["dest_movie_dir_outbox"]
            dest_movie_dir_nas = task["dest_movie_dir_nas"]

            log_message(f"[Transfer Thread]: Starte NAS-Kopieren für {final_filename} auf {target_id}...")
            _set_transfer_pipeline_step(
                task_id,
                target_id,
                status="running",
                progress=0,
                message="Kopieren auf NAS gestartet...",
                job_message="Kopieren auf NAS gestartet..."
            )

            success = run_rsync_with_progress(
                dest_movie_dir_outbox,
                dest_movie_dir_nas,
                task_id=nas_progress_cb,
                protect_existing=True
            )
            if success:
                os.makedirs(dest_movie_dir_nas, exist_ok=True)
                log_message(f"[Transfer Thread]: Kopieren auf {target_id} fertig für {final_filename}.")
                with progress_lock:
                    target_progresses[target_id][file_idx] = 100
                _set_transfer_pipeline_step(
                    task_id,
                    target_id,
                    status="done",
                    progress=100,
                    message="Auf NAS gespeichert"
                )
            else:
                log_message(f"⚠️ [Transfer Thread]: Fehler beim Kopieren von {final_filename} auf {target_id}.")
                _set_transfer_pipeline_step(task_id, target_id, status="error")

        update_global_job_progress()

    elif task_type == "show_metadata_nas_transfer":
        dest_show_dir_outbox = task["dest_show_dir_outbox"]
        dest_show_dir_nas = task["dest_show_dir_nas"]
        provider = task.get("provider")
        show_id = task.get("show_id")
        source_url = task.get("source_url")
        resolved_topic = task.get("resolved_topic")

        log_message(f"[Transfer Thread]: Kopiere Serien-Metadaten auf {dest_show_dir_nas}...")
        os.makedirs(dest_show_dir_nas, exist_ok=True)
        settings = load_settings()
        meta_files = _get_series_meta_files(settings)
        for f in meta_files:
            p_src = os.path.join(dest_show_dir_outbox, f)
            if os.path.exists(p_src):
                p_dest = os.path.join(dest_show_dir_nas, f)
                if os.path.exists(p_dest):
                    log_message(f"[Transfer Thread]: {f} existiert bereits. Wird nicht überschrieben.")
                    if f == "tvshow.nfo" and provider and show_id:
                        try:
                            from gui.core.nfo_helper import update_nfo_mw_data, read_nfo_metadata
                            outbox_meta = read_nfo_metadata(p_src)
                            mw = outbox_meta.get("mw_data", {})
                            final_url = source_url or mw.get("source_url")
                            final_topic = resolved_topic or mw.get("resolved_topic")
                            update_nfo_mw_data(
                                p_dest,
                                provider=provider,
                                show_id=show_id,
                                source_url=final_url,
                                resolved_topic=final_topic
                            )
                            log_message(f"[Transfer Thread]: mw_data in {f} auf NAS aktualisiert.")
                        except JobCancelledError:
                            raise
                        except Exception as e:
                            log_message(f"⚠️ [Transfer Thread]: Fehler beim Aktualisieren von mw_data in {f} auf NAS: {e}")
                else:
                    shutil.copy(p_src, p_dest)
        log_message("[Transfer Thread]: Serien-Metadaten kopiert.")

    elif task_type in ["pcloud_transfer", "cloud_transfer", "movie_pcloud_transfer", "movie_cloud_transfer"]:
        target_id = task.get("target_id", "pcloud")
        explicit_remote_base = task.get("explicit_remote_base") or task.get("explicit_pcloud_base")

        settings = load_settings()
        target = next((t for t in settings.get("storage_targets", []) if t.get("id") == target_id), None)
        target_name = target.get("name", target_id) if target else target_id

        def cloud_progress_cb(percent, msg):
            _update_transfer_progress(
                target_id, file_idx, percent, msg,
                target_progresses, target_speeds, progress_lock,
                N, task_id, update_global_job_progress
            )

        start_message = f"Upload nach {target_name} gestartet..."
        _set_transfer_pipeline_step(
            task_id,
            target_id,
            status="running",
            progress=0,
            message=start_message,
            job_message=start_message
        )

        if task_type in ["pcloud_transfer", "cloud_transfer"]:
            dest_show_dir_outbox = task["dest_show_dir_outbox"]
            nas_serien = task["nas_serien"]

            log_message(f"[Transfer Thread]: Starte Upload für {target_name}...")
            success = copy_to_cloud_target(
                dest_show_dir_outbox,
                nas_serien,
                target_id=target_id,
                task_id=cloud_progress_cb,
                explicit_remote_base=explicit_remote_base
            )
            name_log = target_name
        else:  # movie_pcloud_transfer / movie_cloud_transfer
            dest_movie_dir_outbox = task["dest_movie_dir_outbox"]
            dest_movies = task["dest_movies"]
            clean_movie_name = task.get("clean_movie_name", "")

            log_message(f"[Transfer Thread]: Starte Upload nach {target_name} für {clean_movie_name}...")
            success = copy_to_cloud_target(
                dest_movie_dir_outbox,
                dest_movies,
                target_id=target_id,
                task_id=cloud_progress_cb,
                explicit_remote_base=explicit_remote_base
            )
            name_log = f"{target_name} für {clean_movie_name}"

        if success:
            with progress_lock:
                try:
                    target_progresses[target_id][file_idx] = 100
                except TypeError:
                    target_progresses[target_id] = 100
            log_message(f"[Transfer Thread]: Upload nach {name_log} fertig.")
            update_global_job_progress()
            _set_transfer_pipeline_step(
                task_id,
                target_id,
                status="done",
                progress=100,
                message=f"Upload nach {target_name} abgeschlossen",
            )
        else:
            log_message(f"[Transfer Thread]: ❌ Upload nach {name_log} fehlgeschlagen.")
            _set_transfer_pipeline_step(task_id, target_id, status="error", message="Fehlgeschlagen")


def _update_pipeline_metadata_progress(task_id, current_prog):
    if not task_id:
        return
    from gui.core.jobs import update_job
    capped = min(100, current_prog)
    update_job(
        task_id,
        pipeline_step="metadata",
        pipeline_status="done" if current_prog >= 100 else None,
        pipeline_progress=capped,
    )


def _mark_convert_step_done(task_id):
    if not task_id:
        return
    from gui.core.jobs import get_job, update_job
    job = get_job(task_id)
    if job and job.get("pipeline", {}).get("convert", {}).get("status") == "running":
        update_job(task_id, pipeline_step="convert", pipeline_status="done", pipeline_progress=100)


def _calculate_average_progress(progress_values, total_count):
    return int(sum(progress_values) / total_count) if total_count > 0 else 0


def _mark_remaining_steps_done(task_id):
    if not task_id:
        return
    from gui.core.jobs import get_job, update_job
    job = get_job(task_id)
    if job and "pipeline" in job:
        for step_key, step_info in job["pipeline"].items():
            if step_key not in ["metadata", "convert"] and step_info.get("status") == "running":
                update_job(task_id, pipeline_step=step_key, pipeline_status="done", pipeline_progress=100)


def _run_cancellable_subproc(cmd, task_id=None, capture_output=True, text=True):
    from gui.core.jobs import (
        JobCancelledError,
        is_job_cancelled,
        register_job_process,
        resolve_job_id,
        unregister_job_process,
        wait_if_paused_or_cancelled,
    )

    job_id = resolve_job_id(task_id)
    wait_if_paused_or_cancelled(job_id)
    stdout_pipe = subprocess.PIPE if capture_output else None
    stderr_pipe = subprocess.PIPE if capture_output else None
    proc = subprocess.Popen(
        cmd,
        stdout=stdout_pipe,
        stderr=stderr_pipe,
        text=text,
        start_new_session=(os.name != "nt"),
    )
    register_job_process(job_id, proc)
    try:
        out, err = proc.communicate()
    finally:
        unregister_job_process(job_id, proc)
    if is_job_cancelled(job_id):
        raise JobCancelledError("Vom Benutzer abgebrochen")
    return subprocess.CompletedProcess(cmd, proc.returncode, out, err)

def _finalize_job(
    params,
    job_size_gb,
    transfer_errors,
    current_dir,
    inbox_root,
    log_message,
    touched_top_folders=None,
    pre_identified_samples=None,
):
    import os
    import gui.core.trash as trash
    from gui.core.helpers import GROUP_VIDEO_EXTENSIONS, find_sample_video_files
    from gui.core.jobs import (
        get_claimed_inbox_top_folders,
        get_job,
        is_job_cancelled,
        resolve_job_id,
        run_quarantine_if_unclaimed_and_active,
    )

    try:
        trigger_job_notifications(params, job_size_gb, is_end_of_job=True)
        open_folders_post_processing(params)
    except Exception as e:
        log_message(f"Fehler bei Benachrichtigungen/Finder-Öffnung: {e}")

    if transfer_errors:
        raise transfer_errors[0]

    task_id = (params.get("task_id") if isinstance(params, dict) else None) or resolve_job_id()
    if is_job_cancelled(task_id):
        return
    if task_id:
        job_snap = get_job(task_id)
        if job_snap and job_snap.get("status") in ("error", "cancelled", "cancelling", "paused", "pausing"):
            return

    is_current_inbox_root = bool(
        inbox_root and current_dir and os.path.realpath(current_dir) == os.path.realpath(inbox_root)
    )
    files_param = params.get("files") if isinstance(params, dict) else None

    # Cleanup input folder if it was a project directory under inbox_root
    if not is_current_inbox_root and current_dir and os.path.exists(current_dir) and not os.path.islink(current_dir):
        try:
            video_exts = GROUP_VIDEO_EXTENSIONS
            remaining_videos = []
            for root, dirs, files in os.walk(current_dir, followlinks=False):
                for f in files:
                    if f.lower().endswith(video_exts) and not f.startswith("."):
                        remaining_videos.append(os.path.join(root, f))

            if not remaining_videos:
                trash.send_to_trash(current_dir)
                log_message(f"Projekt-Ordner im Input bereinigt (keine Videos mehr vorhanden): {os.path.basename(current_dir)}")
            else:
                non_dot_files = [f for f in os.listdir(current_dir) if not f.startswith(".")]
                if not non_dot_files:
                    trash.send_to_trash(current_dir)
                    log_message(f"Leeren Projekt-Ordner im Input bereinigt: {os.path.basename(current_dir)}")
        except Exception as e:
            log_message(f"Fehler beim Bereinigen des Projekt-Ordners: {e}")
    elif files_param is not None and inbox_root and os.path.isdir(inbox_root) and not os.path.islink(inbox_root):
        try:
            inbox_real = os.path.realpath(inbox_root)
            folders_to_check = list(touched_top_folders) if touched_top_folders is not None else []
            if touched_top_folders is None and isinstance(files_param, list):
                seen_tf = set()
                for rel_vf in files_param:
                    if not isinstance(rel_vf, str):
                        continue
                    norm_rel = os.path.normpath(rel_vf.strip()).replace("\\", "/").strip("/")
                    parts = [p for p in norm_rel.split("/") if p and p not in (".", "..")]
                    if len(parts) >= 2 and parts[0] not in seen_tf:
                        seen_tf.add(parts[0])
                        folders_to_check.append(parts[0])

            if not folders_to_check:
                return

            claimed_top = get_claimed_inbox_top_folders(exclude_job_id=task_id)
            claimed_lower = {c.lower() for c in claimed_top if isinstance(c, str)}

            for top_folder in folders_to_check:
                if not isinstance(top_folder, str) or not top_folder.strip() or top_folder.strip() in (".", ".."):
                    continue
                candidate_dir = os.path.join(inbox_root, top_folder)
                if not os.path.exists(candidate_dir):
                    continue
                if os.path.islink(candidate_dir) or not os.path.isdir(candidate_dir):
                    log_message(f"[Hygiene] Quellordner übersprungen (Symlink oder kein Ordner): {top_folder}")
                    continue

                try:
                    candidate_real = os.path.realpath(candidate_dir)
                    if (
                        candidate_real == inbox_real
                        or os.path.commonpath([candidate_real, inbox_real]) != inbox_real
                    ):
                        log_message(f"[Hygiene] Quellordner außerhalb von inbox_root übersprungen: {top_folder}")
                        continue
                except (ValueError, OSError):
                    continue

                if top_folder.lower() in claimed_lower:
                    log_message(
                        f"[Hygiene] Quellordner '{top_folder}' wird von einem anderen aktiven Auftrag beansprucht — bleibt erhalten."
                    )
                    continue

                known_samples = None
                if isinstance(pre_identified_samples, dict) and top_folder in pre_identified_samples:
                    known_samples = set(pre_identified_samples[top_folder] or set())

                has_blocking_content = False
                scan_error = None
                remaining_videos_for_fallback = []

                def _on_walk_error(walk_err):
                    nonlocal has_blocking_content, scan_error
                    has_blocking_content = True
                    scan_error = walk_err

                for root, dirs, files_in_dir in os.walk(
                    candidate_dir, followlinks=False, onerror=_on_walk_error
                ):
                    if has_blocking_content:
                        break
                    if is_job_cancelled(task_id):
                        return
                    try:
                        for d in list(dirs):
                            if os.path.islink(os.path.join(root, d)):
                                has_blocking_content = True
                                break
                        if has_blocking_content:
                            break

                        for f_name in files_in_dir:
                            f_path = os.path.join(root, f_name)
                            if os.path.islink(f_path):
                                has_blocking_content = True
                                break
                            f_lower = f_name.lower()
                            if (
                                f_lower.endswith("_neu.mkv")
                                or f_lower.endswith(".mwtmp")
                                or ".mwtmp." in f_lower
                                or f_lower.endswith(".part")
                            ):
                                has_blocking_content = True
                                break
                            ext = os.path.splitext(f_name)[1].lower()
                            if ext in GROUP_VIDEO_EXTENSIONS or f_lower.endswith(GROUP_VIDEO_EXTENSIONS):
                                rel_in_candidate = os.path.relpath(f_path, candidate_dir).replace("\\", "/")
                                if f_name.startswith(".") or any(
                                    seg.startswith(".")
                                    for seg in rel_in_candidate.split("/")
                                    if seg and seg != "."
                                ):
                                    has_blocking_content = True
                                    break
                                f_real = os.path.realpath(f_path)
                                if known_samples is not None:
                                    if f_real not in known_samples:
                                        has_blocking_content = True
                                        break
                                else:
                                    f_sz = os.path.getsize(f_path)
                                    rel_vp = os.path.relpath(f_path, inbox_root).replace("\\", "/")
                                    remaining_videos_for_fallback.append((rel_vp, f_sz))
                    except OSError as walk_io_err:
                        _on_walk_error(walk_io_err)
                    if has_blocking_content:
                        break

                if not has_blocking_content and known_samples is None and remaining_videos_for_fallback:
                    fallback_samples = find_sample_video_files(remaining_videos_for_fallback)
                    for rel_vp, _ in remaining_videos_for_fallback:
                        if rel_vp not in fallback_samples:
                            has_blocking_content = True
                            break

                if has_blocking_content:
                    if scan_error is not None:
                        log_message(
                            f"⚠️ [Hygiene] Quellordner '{top_folder}' konnte nicht vollständig geprüft werden ({scan_error}) — bleibt erhalten."
                        )
                    else:
                        log_message(
                            f"[Hygiene] Quellordner '{top_folder}' enthält noch aktive/geschützte Dateien — bleibt erhalten."
                        )
                    continue

                outcome, _ = run_quarantine_if_unclaimed_and_active(
                    task_id,
                    top_folder,
                    lambda target_dir=candidate_dir: trash.send_to_trash(target_dir),
                )
                if outcome == "stopped":
                    return
                if outcome == "claimed":
                    log_message(
                        f"[Hygiene] Quellordner '{top_folder}' wird von einem anderen aktiven Auftrag beansprucht — bleibt erhalten."
                    )
                    continue
                log_message(f"Quellordner nach Gruppen-Verarbeitung in Quarantäne verschoben: {top_folder}")
        except Exception as e:
            log_message(f"Fehler beim Bereinigen der Gruppen-Quellordner: {e}")

def _get_movie_artwork_lists(settings, video_filename):
    """Returns (poster_names, backdrop_names) for the configured media server and film."""
    server_type = settings.get("media_server", "emby") or "emby"
    validator = artwork_validators.get_validator(server_type)
    return (
        validator.get_movie_poster_names(video_filename),
        validator.get_movie_backdrop_names(video_filename)
    )

def path_endswith(full_path, suffix_path):
    """Checks if full_path ends with the components of suffix_path, respecting path boundaries."""
    full_parts = os.path.normpath(full_path).split(os.sep)
    suffix_parts = os.path.normpath(suffix_path).split(os.sep)
    # Filter out empty parts that might occur from trailing slashes or absolute paths
    full_parts = [p for p in full_parts if p]
    suffix_parts = [p for p in suffix_parts if p]
    if len(full_parts) < len(suffix_parts):
        return False
    return full_parts[-len(suffix_parts):] == suffix_parts

def move_with_fallback(src_path, dest_dir, fallback_basename, whitelist=None):
    """
    Moves a file at src_path to dest_dir.
    If the file is in the whitelist (mapping old to new), it uses the new name.
    Otherwise, it uses fallback_basename + extension (with collision counter if needed).
    """
    try:
        if not os.path.exists(src_path):
            log_message(f"⚠️ [Fallback-Verschiebung] Quelldatei existiert nicht: {src_path}")
            return

        os.makedirs(dest_dir, exist_ok=True)
        filename = os.path.basename(src_path)
        ext = os.path.splitext(filename)[1].lower()

        target_name = None
        if whitelist:
            for item in whitelist:
                if path_endswith(src_path, item["old"]) or os.path.basename(src_path) == item["new"]:
                    target_name = item["new"]
                    break

        if not target_name:
            lower_name = filename.lower()
            is_metadata = False
            if ext == '.nfo':
                is_metadata = True
            elif fallback_basename and filename.startswith(fallback_basename):
                target_name = filename
            else:
                metadata_keywords = ['poster', 'fanart', 'backdrop', 'folder', 'logo', 'banner', 'clearlogo', 'cover', 'background', 'art', 'default']
                for kw in metadata_keywords:
                    if kw in lower_name:
                        is_metadata = True
                        break
            if is_metadata:
                target_name = filename

        if target_name:
            dst_path = os.path.join(dest_dir, target_name)
            log_message(f"[Fallback-Verschiebung] Verwende Whitelist-Name: {target_name} für {src_path}")
        else:
            # Check for VobSub pairing (.sub / .idx) at the source
            is_vobsub_pair = False
            partner_src = None
            partner_ext = None
            if ext in ('.sub', '.idx'):
                partner_ext = '.idx' if ext == '.sub' else '.sub'
                partner_src = os.path.splitext(src_path)[0] + partner_ext
                if os.path.exists(partner_src):
                    is_vobsub_pair = True

            counter = 1
            while True:
                if counter == 1:
                    candidate = f"{fallback_basename}{ext}"
                else:
                    candidate = f"{fallback_basename}.{counter}{ext}"
                dst_path = os.path.join(dest_dir, candidate)

                if is_vobsub_pair:
                    if counter == 1:
                        partner_candidate = f"{fallback_basename}{partner_ext}"
                    else:
                        partner_candidate = f"{fallback_basename}.{counter}{partner_ext}"
                    partner_dst_path = os.path.join(dest_dir, partner_candidate)
                    if not os.path.exists(dst_path) and not os.path.exists(partner_dst_path):
                         break
                else:
                    if not os.path.exists(dst_path):
                        break
                counter += 1

            log_message(f"[Fallback-Verschiebung] Auffangregel: {src_path} -> {os.path.basename(dst_path)}")

            # If it's a VobSub pair, dynamically register the partner in the whitelist so it finds the same counter
            if is_vobsub_pair and whitelist is not None:
                whitelist.append({
                    "old": partner_src,
                    "new": os.path.basename(partner_dst_path)
                })

        os.makedirs(os.path.dirname(dst_path), exist_ok=True)
        if os.path.exists(dst_path):
            log_message(f"⚠️ [Fallback-Verschiebung] Ziel existiert bereits und wird überschrieben: {dst_path}")
            if os.path.isdir(dst_path):
                shutil.rmtree(dst_path)
            else:
                os.remove(dst_path)
        shutil.move(src_path, dst_path)
        log_message(f"✅ Datei verschoben: {os.path.basename(src_path)} -> {os.path.basename(dst_path)}")

    except Exception as e:
        log_message(f"❌ Fehler bei Fallback-Verschiebung von {src_path} nach {dest_dir}: {e}")

def safe_move_recursive(
    src_dir,
    dest_dir,
    prefix_filter=None,
    fallback_basename=None,
    whitelist=None,
    junk_list=None,
    allowed_files=None,
    cleanup_empty_dirs=True,
    protected_paths=None,
):
    """
    Recursively walks src_dir and moves files to dest_dir.
    If prefix_filter is provided, only files whose name starts with prefix_filter
    (or are whitelisted to a name starting with prefix_filter) are moved.
    If allowed_files is provided, only files in allowed_files are moved.
    If protected_paths is provided, matching real paths bypass junk_list filtering.
    """
    video_exts = GROUP_VIDEO_EXTENSIONS
    if not os.path.exists(src_dir):
        return

    # Gather files
    files_to_process = []
    for root, dirs, files in os.walk(src_dir):
        dirs[:] = [d for d in dirs if not d.startswith('.')]
        for f in files:
            if f.startswith('.'):
                continue
            f_path = os.path.join(root, f)
            files_to_process.append(f_path)

    # Normalize allowed_files set
    allowed_set = None
    if allowed_files is not None:
        allowed_set = set()
        for af in allowed_files:
            if os.path.isabs(af):
                allowed_set.add(os.path.realpath(af))
            else:
                allowed_set.add(os.path.realpath(os.path.join(src_dir, af)))

    # Normalize protected_paths set (e.g. freshly generated NFOs that share a name with a trashed junk entry)
    protected_set = set()
    if protected_paths:
        for pp in protected_paths:
            if not pp:
                continue
            if os.path.isabs(pp):
                protected_set.add(os.path.realpath(pp))
            else:
                protected_set.add(os.path.realpath(os.path.join(src_dir, pp)))

    # Process files
    for f_path in files_to_process:
        filename = os.path.basename(f_path)
        if filename.lower().endswith(video_exts):
            continue

        f_real = os.path.realpath(f_path)
        if allowed_set is not None:
            if f_real not in allowed_set:
                continue

        # Check junk list
        is_junk = False
        if junk_list and f_real not in protected_set:
            for j in junk_list:
                if path_endswith(f_path, j):
                    is_junk = True
                    break
        if is_junk:
            log_message(f"[Safe Move] Überspringe Junk-Datei: {f_path}")
            continue

        belongs = False
        if prefix_filter is None:
            belongs = True
        else:
            if filename.startswith(prefix_filter):
                belongs = True
            elif whitelist:
                for item in whitelist:
                    if path_endswith(f_path, item["old"]) or os.path.basename(f_path) == item["new"]:
                        if item["new"].startswith(prefix_filter):
                            belongs = True
                            break

        if belongs:
            fb = prefix_filter if prefix_filter else fallback_basename
            move_with_fallback(f_path, dest_dir, fb, whitelist=whitelist)

    # Cleanup empty subdirectories (never under inbox_root, #68)
    if cleanup_empty_dirs:
        try:
            cur_inbox_root = load_settings().get("inbox_dir", "")
            is_src_inbox_root = bool(
                cur_inbox_root
                and os.path.exists(cur_inbox_root)
                and os.path.realpath(src_dir) == os.path.realpath(cur_inbox_root)
            )
        except Exception:
            is_src_inbox_root = False
        if not is_src_inbox_root:
            for root, dirs, files in os.walk(src_dir, topdown=False, followlinks=False):
                if os.path.realpath(root) == os.path.realpath(src_dir):
                    continue
                try:
                    non_dot_files = [f for f in os.listdir(root) if not f.startswith('.')]
                    if not non_dot_files:
                        trash.send_to_trash(root)
                        log_message(f"[Safe Move] Leeren Unterordner entfernt: {os.path.basename(root)}")
                except Exception as e:
                    log_message(f"[Safe Move] Fehler beim Entfernen des Ordners {root}: {e}")

JOB_QUEUE = []
SYSTEM_STATUS = {'running': True}
STATUS_LOCK = threading.Lock()
SYSTEM_METRICS = {
    'inbox_size_gb': None,
    'outbox_size_gb': None,
    'inbox_bytes': None,
    'outbox_bytes': None,
    'nas_info': None,
    'last_updated': 0
}
METRICS_LOCK = threading.Lock()

# Active YouTube tasks tracking
active_yt_tasks = {}
active_yt_tasks_lock = threading.Lock()

from gui.core.jobs import active_jobs, active_jobs_lock
def build_job_pipeline(params, has_metadata, convert):
    if params.get("media_type") == "tool_nfo_agent":
        return {
            "metadata": {"status": "pending", "progress": 0}
        }
    pipeline = {
        "metadata": {"status": "pending" if has_metadata else "skipped", "progress": 0},
        "convert": {"status": "pending" if convert else "skipped", "progress": 0}
    }
    settings = load_settings()
    for target in settings.get("storage_targets", []):
        t_id = target.get("id")
        t_type = target.get("type")

        should_copy = False
        if params.get(f"copy_to_{t_id}") is not None:
            should_copy = params.get(f"copy_to_{t_id}")
        elif t_type == "nas" and params.get("copy_to_nas") is not None:
            should_copy = params.get("copy_to_nas")
        elif t_type != "nas" and params.get("copy_to_pcloud") is not None:
            should_copy = params.get("copy_to_pcloud")

        pipeline[t_id] = {"status": "pending" if (should_copy and target.get("enabled", True)) else "skipped", "progress": 0}

    if params.get("copy_to_local"):
        pipeline["local"] = {"status": "pending", "progress": 0}
    return pipeline

def check_streamfab():
    settings = load_settings()
    sources = settings.get("import_sources", [])
    videos = []
    for sf_dir in sources:
        if not os.path.exists(sf_dir):
            continue
        for root, _, files in os.walk(sf_dir):
            for f in files:
                if f.lower().endswith(GROUP_VIDEO_EXTENSIONS):
                    videos.append(f)
    return videos

import re

def _extract_show_name(filename):
    """
    Extract the show name by removing SxxExx and everything after.
    Also handles Sxx and other common patterns.
    Fallback to base name if no pattern matches.
    """
    base_name, _ = os.path.splitext(filename)
    match = re.search(r'(?i)(.*?)[.\s-]*S\d+E\d+', base_name)
    if match:
        show = match.group(1).replace('.', ' ').strip()
        if show: return show
    return base_name.replace('.', ' ').strip()

def preview_streamfab_import():
    settings = load_settings()
    sources = settings.get("import_sources", [])

    all_files_to_import = []
    for sf_dir in sources:
        if not os.path.exists(sf_dir):
            continue
        for root, dirs, files in os.walk(sf_dir):
            for f in files:
                if f.startswith('.'): continue
                if f.lower().endswith(GROUP_VIDEO_EXTENSIONS + ('.srt', '.nfo', '.vtt', '.jpg', '.png', '.ass', '.ssa', '.sub', '.idx')):
                    src = os.path.join(root, f)
                    all_files_to_import.append((src, f))

    groups = {}
    for src, f in all_files_to_import:
        show_name = _extract_show_name(f)
        key = show_name.lower()
        if key not in groups:
            groups[key] = {
                "project_name": show_name,
                "safe_folder_name": limit_filename_length(sanitize_filename(show_name)),
                "files": []
            }
        size = 0
        try:
            size = os.path.getsize(src)
        except Exception:
            pass
        groups[key]["files"].append({
            "path": src,
            "filename": f,
            "size": size,
            "is_video": f.lower().endswith(GROUP_VIDEO_EXTENSIONS)
        })

    return list(groups.values())

def execute_streamfab_import(import_items, delete_items):
    settings = load_settings()
    sources = settings.get("import_sources", [])
    inbox = settings.get("inbox_dir", os.path.expanduser("~/Downloads/Medien Input"))

    os.makedirs(inbox, exist_ok=True)
    count = 0

    # import_items: dict {"safe_folder_name": ["/path/to/file1", ...]}
    for safe_folder, file_paths in import_items.items():
        project_dir = os.path.join(inbox, safe_folder)
        os.makedirs(project_dir, exist_ok=True)
        for src in file_paths:
            if not os.path.exists(src): continue
            f = os.path.basename(src)
            dst = os.path.join(project_dir, f)
            try:
                shutil.move(src, dst)
                count += 1
            except Exception as e:
                print(f"Error moving {f} to project dir {safe_folder}: {e}")

    for src in delete_items:
        if os.path.exists(src):
            try:
                trash.send_to_trash(src)
            except Exception as e:
                raise Exception(f"Quarantäne-Fehler bei {os.path.basename(src)}: {e}")

    for sf_dir in sources:
        if not os.path.exists(sf_dir):
            continue
        for root, dirs, files in os.walk(sf_dir, topdown=False):
            for d in dirs:
                dir_path = os.path.join(root, d)
                if not os.listdir(dir_path):
                    try:
                        trash.send_to_trash(dir_path)
                    except Exception as e:
                        log_message(f"⚠️ Leerer Ordner konnte nicht in Quarantäne verschoben werden: {dir_path} ({e})")
    try:
        from gui.api.project_api import invalidate_inbox_cache
        invalidate_inbox_cache()
    except Exception as e:
        log_message(f"⚠️ Inbox-Cache konnte nach StreamFab-Import nicht invalidiert werden: {e}")
    return count

def find_files_recursively(directory, extensions=None):
    found = []
    for root, dirs, files in os.walk(directory):
        dirs[:] = [d for d in dirs if not d.startswith('.')]
        for f in files:
            if f.startswith('.'): continue
            if extensions is None or f.lower().endswith(extensions):
                # Return path relative to the base directory
                found.append(os.path.relpath(os.path.join(root, f), directory))
    return found

def run_subscription_check_job(task_id):
    from gui.core.jobs import JobCancelledError, update_job, wait_if_paused_or_cancelled
    try:
        settings = load_settings()
        subs = settings.get("youtube_subscriptions", [])
        active_subs = [s for s in subs if s.get("enabled")]
        if not active_subs:
            log_message("[YouTube Abo-Überwachung]: Keine aktiven Abonnements zum Überprüfen gefunden.")
            update_job(task_id, progress=100, message="Keine aktiven Abonnements", status="done")
            return

        total = len(active_subs)
        log_message(f"[YouTube Abo-Überwachung]: Starte manuell getriggerten Check für {total} Abos (via Warteschlange)...")

        for idx, sub in enumerate(active_subs):
            wait_if_paused_or_cancelled(task_id)
            current_progress = int((idx / total) * 100)
            sub_name = sub.get("name", "Unbekannt")

            update_job(task_id, progress=current_progress, message=f"Prüfe '{sub_name}' ({idx + 1}/{total})...")

            log_message(f"[YouTube Abo-Überwachung] Überprüfe '{sub_name}' ({idx + 1}/{total})...")
            try:
                check_single_subscription(sub)
            except JobCancelledError:
                raise
            except Exception as sub_err:
                log_message(f"[YouTube Abo-Überwachung] Fehler bei '{sub_name}': {sub_err}")

        wait_if_paused_or_cancelled(task_id)
        update_job(task_id, progress=100, message=f"{total} Abonnements erfolgreich überprüft.", status="done")
    except JobCancelledError:
        raise
    except Exception as e:
        log_message(f"[YouTube Abo-Überwachung] Fehler bei der manuellen Überprüfung: {e}")
        raise e


def process_worker(params):
    from gui.core.jobs import bind_job_context
    explicit_tid = params.get("task_id") if isinstance(params, dict) else None
    with bind_job_context(explicit_tid):
        return _process_worker_body(params)


def _process_worker_body(params):
    from gui.core.jobs import (
        JobCancelledError,
        bind_job_context,
        check_cancelled,
        commit_job_manifest,
        commit_job_retry_state,
        get_bound_job_control,
        get_job,
        is_confirmed_manifest_entry,
        is_job_cancelled,
        prepare_outbox_manifest_entry,
        register_job_wait_event,
        update_job,
        wait_if_paused_or_cancelled,
    )
    wait_if_paused_or_cancelled(params.get("task_id") if isinstance(params, dict) else None)
    media_type = params.get("media_type")

    # Map content_type for Feature 2
    content_type = "live_action"
    if media_type == "movie":
        content_type = "movie"
    elif media_type == "tv":
        # Destination ID: 2 (Serien), 3 (Dokus), 4 (Doku-Serien)
        dest_id = str(params.get("destination_id", ""))
        is_anime = params.get("is_anime", False)
        if dest_id == "3" or dest_id == "4":
            content_type = "doku"
        elif dest_id == "2" and is_anime:
            content_type = "anime"
    if media_type == "youtube_subscription_check":
        from gui.workers.youtube_worker import _do_subscription_check
        _do_subscription_check()
        return

    if media_type == "youtube_subscription_check":
        task_id = params.get("task_id")
        run_subscription_check_job(task_id)
        return
    project_name = params.get("project_name", "")
    show_id = params.get("show_id")
    movie_id = params.get("movie_id")
    provider = params.get("provider")
    season = params.get("season")
    ui_season_val = params.get("ui_season", 1)
    try:
        ui_season_val = int(ui_season_val)
    except (ValueError, TypeError):
        ui_season_val = 1
    mappings = params.get("mappings", {})
    convert = params.get("convert", False)
    quality = params.get("quality", 60)
    delete_original = params.get("delete_original", False)
    copy_to_nas = params.get("copy_to_nas", True)
    nas_destination_id = params.get("nas_destination_id") or params.get("destination_id")
    pcloud_destination_id = params.get("pcloud_destination_id") or params.get("destination_id")
    task_id = params.get("task_id")
    nfo_overrides = params.get("nfo_overrides", {})
    overwrite_nfo = params.get("overwrite_nfo", False)

    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    nas_root = settings.get("nas_root", "")
    outbox_root = settings.get("outbox_dir", "")

    if not inbox_root or not outbox_root:
        raise RuntimeError("Inbox- oder Output-Verzeichnis ist nicht konfiguriert.")

    destination = None
    # Resolve NAS destination path
    if nas_destination_id:
        sync_cats = settings.get("sync_categories", [])
        found_cat = None
        for cat in sync_cats:
            if cat.get("id") == str(nas_destination_id):
                found_cat = cat
                break
        if not found_cat:
            for cat in sync_cats:
                nas_sub = cat.get("nas_sub", "")
                if nas_sub and (nas_sub in str(nas_destination_id)):
                    found_cat = cat
                    break
        if found_cat:
            destination = f"{nas_root}{found_cat.get('nas_sub')}"

    # Resolve pCloud destination remote base
    explicit_pcloud_base = None
    if pcloud_destination_id:
        from gui.core.transfers import resolve_category_target_path
        explicit_pcloud_base = resolve_category_target_path(pcloud_destination_id, "pcloud", media_type)

    # Resolve local destination path
    local_destination_id = params.get("local_destination_id")
    local_destination_path = None
    if local_destination_id:
        if local_destination_id == "__inbox__":
            local_destination_path = inbox_root
        elif local_destination_id == "__outbox__":
            local_destination_path = outbox_root
        elif local_destination_id.startswith("__cat_"):
            cat_id = local_destination_id[6:]  # strip "__cat_"
            sync_cats = settings.get("sync_categories", [])
            for cat in sync_cats:
                if cat.get("id") == str(cat_id):
                    nas_sub = cat.get("nas_sub", "")
                    local_destination_path = os.path.join(outbox_root, nas_sub.lstrip("/"))
                    break
        elif local_destination_id.startswith("__custom_"):
            try:
                idx = int(local_destination_id[9:])  # strip "__custom_"
                custom_folders = settings.get("local_download_folders", [])
                if 0 <= idx < len(custom_folders):
                    local_destination_path = custom_folders[idx].get("path", "")
            except (ValueError, IndexError):
                pass

    files_param = params.get("files")
    validated_files = None
    companion_files = None
    scope_files = None
    touched_top_folders = []
    pre_identified_samples = {}

    if files_param is not None:
        if media_type != "tv":
            raise RuntimeError(f"files[] wird nur für media_type 'tv' unterstützt, erhalten: '{media_type}'.")
        if not isinstance(files_param, list) or len(files_param) == 0:
            raise RuntimeError("files-Parameter muss eine nicht-leere Liste sein.")
        current_dir = inbox_root
        is_single_file = False
        from gui.core.helpers import (
            find_group_companion_files,
            find_sample_video_files,
            validate_group_files,
        )
        try:
            validated_files = validate_group_files(inbox_root, files_param)
        except ValueError as ve:
            raise RuntimeError(f"Validierungsfehler in files: {ve}")

        companion_files = find_group_companion_files(inbox_root, validated_files)
        scope_files = set(validated_files) | set(companion_files)

        inbox_real = os.path.realpath(inbox_root)
        seen_top = set()
        for rel_vf in validated_files:
            norm_rel = os.path.normpath(rel_vf).replace("\\", "/").strip("/")
            parts = [p for p in norm_rel.split("/") if p and p not in (".", "..")]
            if len(parts) >= 2 and parts[0] not in seen_top:
                seen_top.add(parts[0])
                touched_top_folders.append(parts[0])

        for top_folder in touched_top_folders:
            top_dir_path = os.path.join(inbox_root, top_folder)
            sample_realpaths = set()
            if os.path.isdir(top_dir_path) and not os.path.islink(top_dir_path):
                try:
                    top_real = os.path.realpath(top_dir_path)
                    if os.path.commonpath([top_real, inbox_real]) == inbox_real and top_real != inbox_real:
                        folder_videos_with_sizes = []
                        rel_to_realpath = {}
                        for root, dirs, files_in_dir in os.walk(top_dir_path, followlinks=False):
                            dirs[:] = [
                                d for d in dirs
                                if not d.startswith(".") and not os.path.islink(os.path.join(root, d))
                            ]
                            for f_name in files_in_dir:
                                if f_name.startswith(".") or f_name.lower().endswith("_neu.mkv"):
                                    continue
                                full_vp = os.path.join(root, f_name)
                                if os.path.islink(full_vp):
                                    continue
                                if os.path.splitext(f_name)[1].lower() in GROUP_VIDEO_EXTENSIONS:
                                    try:
                                        v_sz = os.path.getsize(full_vp)
                                    except OSError:
                                        continue
                                    rel_vp = os.path.relpath(full_vp, inbox_root).replace("\\", "/")
                                    folder_videos_with_sizes.append((rel_vp, v_sz))
                                    rel_to_realpath[rel_vp] = os.path.realpath(full_vp)
                        if folder_videos_with_sizes:
                            detected_rel_samples = find_sample_video_files(folder_videos_with_sizes)
                            for s_rel in detected_rel_samples:
                                if s_rel in rel_to_realpath:
                                    sample_realpaths.add(rel_to_realpath[s_rel])
                except Exception as e:
                    log_message(f"⚠️ Vorab-Sample-Erkennung für '{top_folder}' fehlgeschlagen: {e}")
            pre_identified_samples[top_folder] = sample_realpaths
    else:
        is_single_file = False
        if project_name:
            if os.path.isabs(project_name):
                current_dir = os.path.abspath(project_name)
            else:
                current_dir = os.path.join(inbox_root, project_name)
            if os.path.isfile(current_dir) or (
                not os.path.exists(current_dir)
                and os.path.splitext(project_name)[1].lower()
                in GROUP_VIDEO_EXTENSIONS
            ):
                is_single_file = True
                current_dir = os.path.dirname(current_dir)
        else:
            current_dir = inbox_root

    is_inbox_root_dir = bool(
        inbox_root and current_dir and os.path.realpath(current_dir) == os.path.realpath(inbox_root)
    )

    job_size_gb = 0.0
    try:
        if files_param is not None:
            total_bytes = 0
            for f in validated_files:
                fp = os.path.join(current_dir, f)
                if os.path.exists(fp):
                    total_bytes += os.path.getsize(fp)
            job_size_gb = total_bytes / (1024 * 1024 * 1024)
        elif project_name:
            if is_single_file:
                single_fp = os.path.join(current_dir, os.path.basename(project_name))
                if os.path.exists(single_fp):
                    job_size_gb = os.path.getsize(single_fp) / (1024 * 1024 * 1024)
            else:
                job_size_gb = get_dir_size_gb(current_dir)
        else:
            if media_type == "tv" and mappings:
                total_bytes = 0
                for f in mappings.keys():
                    fp = os.path.join(current_dir, f)
                    if os.path.exists(fp):
                        total_bytes += os.path.getsize(fp)
                job_size_gb = total_bytes / (1024 * 1024 * 1024)
            elif media_type == "movie":
                total_bytes = 0
                explicit_renames_check = params.get("explicit_renames")
                if explicit_renames_check is not None:
                    v_files = [r["old"] for r in explicit_renames_check]
                else:
                    if is_single_file:
                        v_files = [os.path.basename(project_name)]
                    elif os.path.isdir(current_dir):
                        v_files = [f for f in os.listdir(current_dir) if f.lower().endswith(GROUP_VIDEO_EXTENSIONS) and not f.startswith(".")]
                    else:
                        v_files = []
                for f in v_files:
                    fp = os.path.join(current_dir, f)
                    if os.path.exists(fp):
                        total_bytes += os.path.getsize(fp)
                job_size_gb = total_bytes / (1024 * 1024 * 1024)
            else:
                job_size_gb = get_dir_size_gb(current_dir)
    except Exception as e:
        print(f"Fehler bei der Berechnung der Jobgröße: {e}")

    log_message(f"=== STARTE VERARBEITUNG IN: {current_dir} (Groesse: {job_size_gb:.2f} GB) ===")

    explicit_renames = params.get("explicit_renames")
    explicit_subs = params.get("explicit_subs")
    explicit_junk = params.get("explicit_junk")

    # Scope validation for explicit_* (AK6(d)) and TOCTOU check for files_param (AK7)
    if files_param is not None:
        for f in validated_files:
            fp = os.path.join(current_dir, f)
            if not os.path.exists(fp):
                raise RuntimeError(f"Datei nicht gefunden (TOCTOU): '{f}' existiert nicht mehr.")

        if explicit_junk:
            for j in explicit_junk:
                if os.path.isabs(j):
                    raise RuntimeError(f"Sicherheitsabbruch: Junk-Datei '{j}' ist ein absoluter Pfad.")
                norm_j = os.path.normpath(j)
                if norm_j == ".." or norm_j.startswith(".." + os.sep) or norm_j not in scope_files:
                    raise RuntimeError(f"Sicherheitsabbruch: Junk-Datei '{j}' liegt außerhalb des Job-Scopes.")
        if explicit_subs:
            for s in explicit_subs:
                old_s = s.get("old") if isinstance(s, dict) else s
                new_s = s.get("new") if isinstance(s, dict) else None
                if os.path.isabs(old_s):
                    raise RuntimeError(f"Sicherheitsabbruch: Untertitel-Datei '{old_s}' ist ein absoluter Pfad.")
                norm_s = os.path.normpath(old_s)
                if norm_s == ".." or norm_s.startswith(".." + os.sep) or norm_s not in scope_files:
                    raise RuntimeError(f"Sicherheitsabbruch: Untertitel-Datei '{old_s}' liegt außerhalb des Job-Scopes.")
                if new_s:
                    if os.path.isabs(new_s):
                        raise RuntimeError(f"Sicherheitsabbruch: Untertitel-Ziel '{new_s}' ist ein absoluter Pfad.")
                    norm_new_s = os.path.normpath(new_s)
                    if norm_new_s == ".." or norm_new_s.startswith(".." + os.sep) or os.path.relpath(os.path.join(current_dir, norm_new_s), current_dir).startswith(".."):
                        raise RuntimeError(f"Sicherheitsabbruch: Untertitel-Ziel '{new_s}' liegt außerhalb des Verzeichnisses.")
                    old_path = os.path.join(current_dir, norm_s)
                    new_path = os.path.join(current_dir, norm_new_s)
                    if os.path.exists(new_path) and os.path.abspath(old_path) != os.path.abspath(new_path):
                        raise RuntimeError(f"Kollision beim Umbenennen von Untertitel: Ziel '{new_s}' existiert bereits.")
                    if "/" in new_s or "\\" in new_s:
                        raise RuntimeError(f"Sicherheitsabbruch: Untertitel-Ziel '{new_s}' darf keine Pfadtrennzeichen enthalten.")
                elif new_s is not None and new_s == "":
                    raise RuntimeError(f"Sicherheitsabbruch: Untertitel-Ziel '{new_s}' darf nicht leer sein.")
        if explicit_renames:
            for r in explicit_renames:
                old_r = r.get("old") if isinstance(r, dict) else r
                new_r = r.get("new") if isinstance(r, dict) else None
                if os.path.isabs(old_r):
                    raise RuntimeError(f"Sicherheitsabbruch: Rename-Datei '{old_r}' ist ein absoluter Pfad.")
                norm_r = os.path.normpath(old_r)
                if norm_r == ".." or norm_r.startswith(".." + os.sep) or norm_r not in scope_files:
                    raise RuntimeError(f"Sicherheitsabbruch: Rename-Datei '{old_r}' liegt außerhalb des Job-Scopes.")
                if new_r:
                    if os.path.isabs(new_r):
                        raise RuntimeError(f"Sicherheitsabbruch: Rename-Ziel '{new_r}' ist ein absoluter Pfad.")
                    norm_new_r = os.path.normpath(new_r)
                    if norm_new_r == ".." or norm_new_r.startswith(".." + os.sep) or os.path.relpath(os.path.join(current_dir, norm_new_r), current_dir).startswith(".."):
                        raise RuntimeError(f"Sicherheitsabbruch: Rename-Ziel '{new_r}' liegt außerhalb des Verzeichnisses.")
                    old_path = os.path.join(current_dir, norm_r)
                    new_path = os.path.join(current_dir, norm_new_r)
                    if os.path.exists(new_path) and os.path.abspath(old_path) != os.path.abspath(new_path):
                        raise RuntimeError(f"Kollision beim Umbenennen von Video: Ziel '{new_r}' existiert bereits.")
                    if "/" in new_r or "\\" in new_r:
                        raise RuntimeError(f"Sicherheitsabbruch: Rename-Ziel '{new_r}' darf keine Pfadtrennzeichen enthalten.")
                elif new_r is not None and new_r == "":
                    raise RuntimeError(f"Sicherheitsabbruch: Rename-Ziel '{new_r}' darf nicht leer sein.")

    wait_if_paused_or_cancelled(task_id)
    _job_snap_step0 = get_job(task_id) if task_id else None
    _step0_retry_state = (
        _job_snap_step0.get("retry_state", {})
        if _job_snap_step0 and isinstance(_job_snap_step0.get("retry_state"), dict)
        else {}
    )
    _step0_meta_done = bool(
        (_job_snap_step0 and _job_snap_step0.get("pipeline", {}).get("metadata", {}).get("status") == "done")
        or _step0_retry_state.get("step0_done")
    )

    # 0. Apply explicit user choices from preview if provided
    _step0_renamed = {}
    if explicit_renames is not None:
        log_message("Wende exakte Benutzer-Zuweisungen aus Vorschau an...")
        if explicit_junk and not _step0_meta_done:
            for j in explicit_junk:
                jp = os.path.join(current_dir, j)
                if os.path.exists(jp):
                    try:
                        trash.send_to_trash(jp)
                        log_message(f"In Quarantäne (Junk): {j}")
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"Fehler beim Löschen von Junk {j}: {e}")
            if task_id:
                commit_job_retry_state(task_id, retry_state={"step0_done": True})
            _step0_meta_done = True

        if explicit_renames:
            # Check for duplicate target names (collisions)
            new_to_olds = {}
            for r in explicit_renames:
                new_f = r["new"]
                if new_f not in new_to_olds:
                    new_to_olds[new_f] = []
                new_to_olds[new_f].append(r["old"])

            filtered_renames = []
            for new_f, old_files in new_to_olds.items():
                if len(old_files) > 1:
                    # Determine sizes of colliding files
                    file_sizes = []
                    for old_f in old_files:
                        fp = os.path.join(current_dir, old_f)
                        try:
                            sz = os.path.getsize(fp) if os.path.exists(fp) else 0
                        except Exception:
                            sz = 0
                        file_sizes.append((old_f, sz))

                    # Sort absteigend nach Dateigröße
                    file_sizes.sort(key=lambda x: x[1], reverse=True)
                    largest_old = file_sizes[0][0]

                    # Verify that all other colliding files are marked as junk
                    junk_set = set(explicit_junk or [])
                    smaller_files_in_junk = True
                    for old_f, sz in file_sizes[1:]:
                        if old_f not in junk_set:
                            smaller_files_in_junk = False
                            break

                    if not smaller_files_in_junk:
                        raise RuntimeError(
                            f"Kollision im Namensschema erkannt: Mehrere Dateien verweisen auf dasselbe Ziel '{new_f}' "
                            f"({', '.join(old_files)}), aber die Duplikate sind nicht explizit als Junk markiert. "
                            f"Abbruch zur Vermeidung von Datenverlust."
                        )

                    # Only process the largest one, the others are sent to trash in the junk block
                    filtered_renames.append({"old": largest_old, "new": new_f})
                else:
                    filtered_renames.append({"old": old_files[0], "new": new_f})

            for r in filtered_renames:
                old_path = os.path.join(current_dir, r["old"])
                new_path = os.path.join(current_dir, r["new"])
                if not os.path.exists(old_path) and old_path != new_path:
                    if files_param is not None:
                        raise RuntimeError(f"Datei nicht gefunden (TOCTOU): '{r['old']}' existiert nicht mehr.")
                if os.path.exists(old_path) and old_path != new_path:
                    if files_param is not None and os.path.exists(new_path) and os.path.abspath(old_path) != os.path.abspath(new_path):
                        raise RuntimeError(f"Kollision beim Umbenennen von Video: Ziel '{r['new']}' existiert bereits.")
                    os.rename(old_path, new_path)
                    _step0_renamed[r["old"]] = r["new"]
                    _step0_renamed[r["new"]] = r["new"]
                    log_message(f"Umbenannt/Hochgezogen: {r['old']} -> {r['new']}")
                elif old_path == new_path and os.path.isfile(old_path):
                    _step0_renamed[r["old"]] = r["new"]
            if _step0_renamed and task_id:
                commit_job_retry_state(task_id, retry_state={"tv_renamed": _step0_renamed})

        if explicit_subs:
            for s in explicit_subs:
                old_path = os.path.join(current_dir, s["old"])
                new_path = os.path.join(current_dir, s["new"])
                if not os.path.exists(old_path) and old_path != new_path:
                    if files_param is not None:
                        raise RuntimeError(f"Datei nicht gefunden (TOCTOU): '{s['old']}' existiert nicht mehr.")
                if os.path.exists(old_path) and old_path != new_path:
                    if files_param is not None and os.path.exists(new_path) and os.path.abspath(old_path) != os.path.abspath(new_path):
                        raise RuntimeError(f"Kollision beim Umbenennen von Untertitel: Ziel '{s['new']}' existiert bereits.")
                    os.rename(old_path, new_path)
                    log_message(f"Umbenannt/Hochgezogen (Extra): {s['old']} -> {s['new']}")

        # Cleanup empty subdirectories (skip for files-Jobs and inbox_root, #68)
        if files_param is None and not is_inbox_root_dir and os.path.isdir(current_dir):
            for root, dirs, files in os.walk(current_dir, topdown=False, followlinks=False):
                if os.path.realpath(root) == os.path.realpath(current_dir): continue
                if not os.listdir(root):
                    try:
                        trash.send_to_trash(root)
                        log_message(f"Leeren Unterordner entfernt: {os.path.basename(root)}")
                    except JobCancelledError:
                        raise
                    except Exception as e: print(f"Warning: Ignored exception {e}")
        if not _step0_meta_done and task_id:
            commit_job_retry_state(task_id, retry_state={"step0_done": True})
            _step0_meta_done = True

    if media_type == "tv":
        from gui.core.jobs import get_job, update_job
        job = get_job(task_id) if task_id else None
        pipeline = job.get("pipeline", {}) if job else {}
        manifest = job.get("manifest", {}) if job else {}
        retry_state = job.get("retry_state", {}) if (job and isinstance(job.get("retry_state"), dict)) else {}
        tv_renamed_map = dict(_step0_renamed)
        if isinstance(retry_state.get("tv_renamed"), dict):
            tv_renamed_map.update(retry_state["tv_renamed"])
        tv_nfo_map = dict(retry_state.get("tv_nfo_generated", {})) if isinstance(retry_state.get("tv_nfo_generated"), dict) else {}
        tv_thumb_map = dict(retry_state.get("tv_thumb_generated", {})) if isinstance(retry_state.get("tv_thumb_generated"), dict) else {}

        is_metadata_done = pipeline.get("metadata", {}).get("status") == "done"
        is_convert_done = pipeline.get("convert", {}).get("status") == "done"

        rel_sub = ""
        if destination:
            if destination.startswith(nas_root):
                rel_sub = destination[len(nas_root):]
            else:
                rel_sub = os.path.basename(destination)
        else:
            rel_sub = "/Serien"

        show_name = params.get("show_name", "Unknown Show")
        nas_show_folder = params.get("nas_show_folder")

        nas_serien = destination if destination else f"{nas_root}/Serien"
        rel_dest = os.path.relpath(nas_serien, nas_root)
        outbox_serien = os.path.join(outbox_root, rel_dest)

        from gui.core.series_helper import resolve_series_folder_name
        clean_show_name = resolve_series_folder_name(
            destination=nas_serien,
            outbox_root=outbox_serien,
            provider=provider,
            show_id=show_id,
            show_name=show_name,
            nas_show_folder=nas_show_folder,
            log_reason=True
        )

        log_message(f"Typ: Serie | Name: {show_name} (Bereinigt: {clean_show_name}) | Staffel: {season}")

        # 1. Generate tvshow.nfo and download show artwork (poster.jpg, fanart.jpg)
        dest_show_dir_outbox = os.path.join(outbox_serien, clean_show_name)
        show_target_dir = dest_show_dir_outbox if files_param is not None else current_dir
        if files_param is not None:
            os.makedirs(dest_show_dir_outbox, exist_ok=True)

        if not is_metadata_done:
            wait_if_paused_or_cancelled(task_id)
            update_job(task_id, pipeline_step="metadata", pipeline_status="running", pipeline_progress=50)
            if show_id and provider:
                log_message("Generiere tvshow.nfo und lade Poster/Fanart...")
                try:
                    show_overrides = nfo_overrides.get("show")
                    from gui.core.health import should_overwrite_nfo
                    should_overwrite_show = should_overwrite_nfo(
                        overwrite_nfo,
                        show_overrides,
                        os.path.join(show_target_dir, "tvshow.nfo"),
                        "tvshow"
                    )
                                
                    res = mw_metadata.generate_tvshow_nfo(provider, show_id, show_target_dir, nfo_overrides=show_overrides, overwrite=should_overwrite_show)
                    log_message(f"tvshow.nfo Status: {res}")
                except JobCancelledError:
                    raise
                except Exception as e:
                    log_message(f"Fehler bei tvshow.nfo: {e}")
        else:
            log_message("Metadaten-Schritt ('metadata') ist bereits erledigt. Überspringe tvshow.nfo Generierung.")

        # 2. Fetch episodes metadata
        wait_if_paused_or_cancelled(task_id)
        log_message("Rufe Episoden-Metadaten ab...")
        try:
            episodes = {}
            if provider == "tvdb":
                episodes = mw_metadata.fetch_tvdb(show_id, season, "deu")
            elif provider in ["tmdb_tv", "tmdb_tv_en"]:
                lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
                episodes = mw_metadata.fetch_tmdb_tv(show_id, season, lang)
            elif provider == "tvmaze":
                episodes = mw_metadata.fetch_tvmaze(show_id, season)
            elif provider == "mediathek":
                episodes = mw_metadata.fetch_mediathek_episodes(show_id)
            elif provider == "ytdlp":
                entries = mw_metadata.fetch_ytdlp_url_metadata(show_id)
                episodes = {}
                if not isinstance(entries, dict):
                    for idx, ent in enumerate(entries):
                        ep_idx = ent.get("playlist_index") or ent.get("playlist_autonumber") or (idx + 1)
                        title = ent.get("title", "")
                        alt_title = ent.get("alt_title", "")
                        show_name = ent.get("playlist_title") or ent.get("playlist", "")
                        ep_title = title
                        if alt_title and mw_metadata.normalize_title(title) == mw_metadata.normalize_title(show_name):
                            ep_title = alt_title
                        elif alt_title and not title:
                            ep_title = alt_title
                        episodes[str(ep_idx)] = {"title": ep_title, "plot": ent.get("description", "")}
            elif provider == "fernsehserien":
                episodes = mw_metadata.get_fernsehserien_episodes(show_id, season)
        except JobCancelledError:
            raise
        except Exception as e:
            log_message(f"Fehler beim Laden der Episoden: {e}")
            episodes = {}

        # 3. Setup parallel transmission thread and queue
        mapping_items = list(mappings.items())
        N = len(mapping_items)
        if N == 0:
            log_message("Keine Mappings zur Verarbeitung vorhanden.")
            return

        conv_pct = [0] * N
        file_titles = [""] * N

        # Determine active targets
        settings = load_settings()
        storage_targets = settings.get("storage_targets", [])

        active_nas_targets = []
        active_cloud_targets = []
        for target in storage_targets:
            t_id = target.get("id")
            t_type = target.get("type")

            should_copy = False
            if params.get(f"copy_to_{t_id}") is not None:
                should_copy = params.get(f"copy_to_{t_id}")
            elif t_type == "nas" and params.get("copy_to_nas") is not None:
                should_copy = params.get("copy_to_nas")
            elif t_type != "nas" and params.get("copy_to_pcloud") is not None:
                should_copy = params.get("copy_to_pcloud")

            if should_copy and target.get("enabled", True):
                if t_type == "nas" or t_id == "nas":
                    active_nas_targets.append(t_id)
                else:
                    active_cloud_targets.append(t_id)

        has_conv = convert
        w_conv = 0.5 if has_conv else 0

        target_weights = {}
        if active_nas_targets:
            nas_weight = 0.3 / len(active_nas_targets)
            for t_id in active_nas_targets:
                target_weights[t_id] = nas_weight
        if active_cloud_targets:
            cloud_weight = 0.2 / len(active_cloud_targets)
            for t_id in active_cloud_targets:
                target_weights[t_id] = cloud_weight

        # Normalize weights
        total_w = w_conv + sum(target_weights.values())
        if total_w > 0:
            w_conv = w_conv / total_w
            for t_id in target_weights:
                target_weights[t_id] = target_weights[t_id] / total_w
        else:
            w_conv = 0.5
            target_weights = {}

        progress_lock = threading.RLock()

        # Track progresses for each target
        target_progresses = {}
        target_speeds = {}
        for target in storage_targets:
            t_id = target.get("id")
            target_progresses[t_id] = [0] * N if (target.get("type") == "nas" or t_id == "nas") else 0
            target_speeds[t_id] = [""] * N if (target.get("type") == "nas" or t_id == "nas") else ""

        def update_global_job_progress():
            with progress_lock:
                total_file_progress = 0
                for i in range(N):
                    nas_prog = sum(target_progresses[t_id][i] * target_weights.get(t_id, 0) for t_id in target_weights if isinstance(target_progresses[t_id], list))
                    total_file_progress += (conv_pct[i] * w_conv) + nas_prog

                avg_files = total_file_progress / N if N > 0 else 0
                cloud_prog = sum(target_progresses[t_id] * target_weights.get(t_id, 0) for t_id in target_weights if not isinstance(target_progresses[t_id], list))
                total_val = avg_files + cloud_prog
                percent = min(100, max(0, int(total_val)))

                active_conv = []
                active_trans = []
                for i in range(N):
                    if conv_pct[i] > 0 and conv_pct[i] < 100:
                        active_conv.append(f"{file_titles[i]} ({conv_pct[i]}%)")
                    for target in storage_targets:
                        t_id = target.get("id")
                        t_name = target.get("name", t_id)
                        t_pct = target_progresses[t_id]
                        t_speeds = target_speeds[t_id]
                        if t_id in target_weights and isinstance(t_pct, list) and t_pct[i] > 0 and t_pct[i] < 100:
                            speed_info = f" bei {t_speeds[i]}" if t_speeds[i] else ""
                            active_trans.append(f"{file_titles[i]} ({t_name} {t_pct[i]}%{speed_info})")

                status_parts = []
                if active_conv:
                    status_parts.append(f"Konvertierung: {', '.join(active_conv)}")
                elif has_conv and sum(conv_pct) < N * 100:
                    status_parts.append("Konvertierung wartet...")

                if active_trans:
                    status_parts.append(f"Kopieren: {', '.join(active_trans)}")

                # Check active cloud uploads
                for target in storage_targets:
                    t_id = target.get("id")
                    t_name = target.get("name", t_id)
                    t_pct = target_progresses[t_id]
                    t_speed = target_speeds[t_id]
                    if t_id in target_weights and not isinstance(t_pct, list) and t_pct > 0 and t_pct < 100:
                        speed_info = f" ({t_speed})" if t_speed else ""
                        status_parts.append(f"{t_name} Upload: {t_pct}%{speed_info}")

                if not status_parts:
                    status_parts.append("Verarbeitung läuft...")

                message = " | ".join(status_parts)

                if task_id:
                    from gui.core.jobs import update_job
                    update_job(task_id, progress=percent, message=message)

        transfer_queue = queue.Queue()
        transfer_errors = []
        _tv_bound_ctrl = get_bound_job_control(task_id)

        def transfer_worker():
            with bind_job_context(task_id, ctrl=_tv_bound_ctrl):
                while True:
                    task = transfer_queue.get()
                    if task is None:
                        transfer_queue.task_done()
                        break
                    t_id = task.get("target_id", "nas" if task.get("type") == "show_metadata_nas_transfer" else None)
                    if any(isinstance(err, JobCancelledError) for err in transfer_errors) or is_job_cancelled(task_id):
                        if t_id:
                            snap = get_job(task_id)
                            if snap and snap.get("pipeline", {}).get(t_id, {}).get("status") in ("running", "pending"):
                                _set_transfer_pipeline_step(task_id, t_id, status="cancelled", message="Abgebrochen")
                        if not any(isinstance(err, JobCancelledError) for err in transfer_errors):
                            transfer_errors.append(JobCancelledError("Vom Benutzer abgebrochen"))
                        transfer_queue.task_done()
                        continue
                    try:
                        _handle_transfer_task(
                            task,
                            task_id,
                            target_progresses,
                            target_speeds,
                            progress_lock,
                            N,
                            log_message,
                            update_global_job_progress
                        )
                    except JobCancelledError as ce:
                        if t_id:
                            _set_transfer_pipeline_step(task_id, t_id, status="cancelled", message="Abgebrochen")
                        transfer_errors.append(ce)
                    except Exception as e:
                        log_message(f"❌ [Transfer Thread] Fehler: {e}")
                        transfer_errors.append(e)
                    finally:
                        transfer_queue.task_done()

        # Start the Transfer Thread
        transfer_thread = threading.Thread(
            target=transfer_worker,
            name=f"job-{task_id}-transfer" if task_id else "worker-transfer",
            daemon=True,
        )
        transfer_thread.start()

        try:
            # 4. Process mappings sequentially
            for file_idx, (filename, ep_num_val) in enumerate(mapping_items):
                wait_if_paused_or_cancelled(task_id)
                protected_episode_paths = set()
                # If explicit_renames was used, the file is ALREADY renamed to the target_filename
                # We just need to generate the NFO!

                # Get episode title and original season/episode values
                if isinstance(ep_num_val, dict):
                    ep_num = ep_num_val.get("episode", 1)
                    ep_season = ep_num_val.get("season", season)
                    ep_title = ep_num_val.get("title", "")
                    meta_ep = ep_num_val.get("metadata_ep_num")
                    if meta_ep:
                        ep_data = episodes.get(str(meta_ep), {})
                        if not ep_data and provider == "ytdlp" and len(episodes) == 1:
                            ep_data = list(episodes.values())[0]
                        if isinstance(ep_data, dict):
                            ep_title = ep_data.get("title", ep_title)
                        else:
                            ep_title = str(ep_data) or ep_title

                        match = re.match(r"^S(\d+)E(\d+)$", str(meta_ep), re.IGNORECASE)
                        if match:
                            orig_season = int(match.group(1))
                            orig_episode = int(match.group(2))
                            if ep_season == "all":
                                ep_season = orig_season
                        else:
                            orig_season = season
                            if orig_season == "all":
                                orig_season = ui_season_val
                            try:
                                orig_episode = int(meta_ep)
                            except (ValueError, TypeError):
                                orig_episode = meta_ep
                    else:
                        orig_season = ep_season
                        if orig_season == "all":
                            orig_season = ui_season_val
                        orig_episode = ep_num

                    if ep_season == "all":
                        ep_season = ui_season_val
                else:
                    ep_data = episodes.get(str(ep_num_val), {})
                    if not ep_data and provider == "ytdlp" and len(episodes) == 1:
                        ep_data = list(episodes.values())[0]
                    ep_title = ""
                    if isinstance(ep_data, dict):
                        ep_title = ep_data.get("title", "")
                    else:
                        ep_title = str(ep_data)

                    match = re.match(r"^S(\d+)E(\d+)$", str(ep_num_val), re.IGNORECASE)
                    if match:
                        ep_season = int(match.group(1))
                        ep_num = int(match.group(2))
                    else:
                        ep_num = ep_num_val
                        ep_season = season
                        if ep_season == "all":
                            ep_season = ui_season_val
                    orig_season = ep_season
                    orig_episode = ep_num

                force_abs = params.get("force_absolute_season_1", False)
                if force_abs:
                    if isinstance(ep_num_val, dict):
                        ep_data = ep_num_val
                    else:
                        ep_data = episodes.get(str(ep_num_val), {})
                        if not ep_data and provider == "ytdlp" and len(episodes) == 1:
                            ep_data = list(episodes.values())[0]
                    abs_num = extract_absolute_episode_number(ep_num_val, ep_data, filename)
                    ep_season = 1
                    ep_num = abs_num

                ep_title = sanitize_filename(ep_title)
                ep_title = clean_episode_title_for_filename(clean_show_name, ep_title)

                # Format: Show Name - SxxExx - Title.ext
                ext = os.path.splitext(filename)[1].lower()
                try:
                    season_str = f"S{int(ep_season):02d}"
                except (ValueError, TypeError):
                    season_str = f"S{ep_season}"
                try:
                    ep_str = f"E{int(ep_num):02d}"
                except (ValueError, TypeError):
                    ep_str = f"E{ep_num}"

                # Save file title for display
                file_titles[file_idx] = f"{season_str}{ep_str}"

                clean_title = f"{clean_show_name} - {season_str}{ep_str}"
                if ep_title:
                    clean_title += f" - {ep_title}"
                clean_title = limit_filename_length(clean_title)

                target_filename = f"{clean_title}{ext}"
                target_filepath = os.path.join(current_dir, target_filename)

                # Precompute Outbox path to check if file already processed
                nas_serien = destination if destination else f"{nas_root}/Serien"
                rel_dest = os.path.relpath(nas_serien, nas_root)
                outbox_serien = os.path.join(outbox_root, rel_dest)
                dest_dir_outbox = os.path.join(outbox_serien, clean_show_name, f"Staffel {int(ep_season)}", clean_title)

                outbox_target = os.path.join(dest_dir_outbox, target_filename)
                outbox_conv = os.path.join(dest_dir_outbox, f"{clean_title}.mkv")
                manifest_entry = manifest.get(filename) if isinstance(manifest, dict) else None
                manifest_file_exists = False
                if is_confirmed_manifest_entry(manifest_entry):
                    manifest_target_filename = manifest_entry.get("target_filename")
                    manifest_dest_dir = manifest_entry.get("dest_dir_outbox")
                    if manifest_target_filename and manifest_dest_dir:
                        manifest_target_path = os.path.join(manifest_dest_dir, manifest_target_filename)
                        manifest_conv_path = os.path.join(manifest_dest_dir, os.path.splitext(manifest_target_filename)[0] + ".mkv")
                        if os.path.isfile(manifest_target_path):
                            manifest_file_exists = True
                            dest_dir_outbox = manifest_dest_dir
                            target_filename = manifest_target_filename
                            clean_title = manifest_entry.get("clean_title", clean_title)
                        elif os.path.isfile(manifest_conv_path):
                            manifest_file_exists = True
                            dest_dir_outbox = manifest_dest_dir
                            target_filename = os.path.splitext(manifest_target_filename)[0] + ".mkv"
                            clean_title = manifest_entry.get("clean_title", clean_title)

                file_already_in_outbox = manifest_file_exists
                already_converted_in_inbox = False
                ep_was_renamed = is_metadata_done or (tv_renamed_map.get(filename) == target_filename)

                if explicit_renames is None:
                    # Old backwards compatible fallback
                    filepath = os.path.join(current_dir, filename)
                    inbox_conv_tv = os.path.join(current_dir, f"{clean_title}.mkv")
                    if not os.path.exists(filepath):
                        if file_already_in_outbox:
                            log_message(f"Originaldatei {filename} ist nicht mehr in Inbox, aber bereits verarbeitet in Outbox. Überspringe Umbenennung.")
                        elif ep_was_renamed and os.path.isfile(target_filepath):
                            log_message(f"Originaldatei {filename} wurde im Input-Ordner bereits zu {target_filename} umbenannt.")
                        elif ep_was_renamed and convert and os.path.isfile(inbox_conv_tv):
                            log_message(f"Originaldatei {filename} wurde im Input-Ordner bereits zu {clean_title}.mkv konvertiert.")
                            target_filename = f"{clean_title}.mkv"
                            target_filepath = inbox_conv_tv
                            already_converted_in_inbox = True
                        else:
                            if files_param is not None:
                                raise RuntimeError(f"Datei nicht gefunden (TOCTOU): '{filename}' existiert nicht mehr.")
                            continue
                    else:
                        if file_already_in_outbox:
                            log_message(f"Episode {filename} ist bereits verarbeitet. Überspringe Umbenennung.")
                        else:
                            if files_param is not None and os.path.exists(target_filepath) and os.path.abspath(filepath) != os.path.abspath(target_filepath):
                                raise RuntimeError(
                                    f"Kollision beim Umbenennen von Video: Ziel '{target_filename}' existiert bereits."
                                )
                            log_message(f"Benenne um: {filename} -> {target_filename}")
                            try:
                                os.rename(filepath, target_filepath)
                                tv_renamed_map[filename] = target_filename
                                if task_id:
                                    commit_job_retry_state(
                                        task_id,
                                        retry_state={"tv_renamed": {filename: target_filename}},
                                    )
                            except JobCancelledError:
                                raise
                            except Exception as e:
                                if files_param is not None:
                                    raise
                                log_message(f"Fehler beim Umbenennen: {e}")
                                continue

                    # Rename subtitles
                    if files_param is not None:
                        filename_dir = os.path.dirname(filename)
                        vstem = os.path.splitext(os.path.basename(filename))[0]
                        vprefix = vstem + "."
                        seen_sub_targets = set()
                        if companion_files:
                            for comp in companion_files:
                                comp_dir = os.path.dirname(comp)
                                comp_name = os.path.basename(comp)
                                if os.path.normpath(comp_dir) == os.path.normpath(filename_dir):
                                    if comp_name.startswith(vprefix) or os.path.splitext(comp_name)[0] == vstem:
                                        sub_ext = os.path.splitext(comp_name)[1].lower()
                                        if sub_ext in ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.idx']:
                                            comp_base_no_ext = os.path.splitext(comp_name)[0]
                                            suffix_after_stem = comp_base_no_ext[len(vstem):]
                                            sub_new_name = f"{clean_title}{suffix_after_stem}{sub_ext}"
                                            if sub_new_name in seen_sub_targets:
                                                raise RuntimeError(
                                                    f"Kollision beim Umbenennen von Untertitel: Mehrere Dateien ergeben '{sub_new_name}'."
                                                )
                                            seen_sub_targets.add(sub_new_name)
                                            sub_old_path = os.path.join(current_dir, comp)
                                            sub_new_path = os.path.join(current_dir, sub_new_name)
                                            if not os.path.exists(sub_old_path):
                                                if (ep_was_renamed or file_already_in_outbox) and (
                                                    os.path.exists(sub_new_path)
                                                    or os.path.exists(os.path.join(dest_dir_outbox, sub_new_name))
                                                ):
                                                    continue
                                                raise RuntimeError(f"Datei nicht gefunden (TOCTOU): '{comp}' existiert nicht mehr.")
                                            if os.path.exists(sub_old_path):
                                                if os.path.exists(sub_new_path) and os.path.abspath(sub_old_path) != os.path.abspath(sub_new_path):
                                                    raise RuntimeError(
                                                        f"Kollision beim Umbenennen von Untertitel: Ziel '{sub_new_name}' existiert bereits."
                                                    )
                                                log_message(f"Benenne Untertitel um: {comp} -> {sub_new_name}")
                                                try:
                                                    os.rename(sub_old_path, sub_new_path)
                                                except JobCancelledError:
                                                    raise
                                                except Exception as e:
                                                    if files_param is not None:
                                                        raise
                                                    log_message(f"Fehler: {e}")
                    else:
                        base_old = os.path.splitext(filename)[0]
                        for f in os.listdir(current_dir):
                            if f.startswith(base_old) and f != filename:
                                sub_ext = os.path.splitext(f)[1].lower()
                                if sub_ext in ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.idx']:
                                    sub_old_path = os.path.join(current_dir, f)
                                    sub_new_path = os.path.join(current_dir, f"{clean_title}{sub_ext}")
                                    log_message(f"Benenne Untertitel um: {f} -> {clean_title}{sub_ext}")
                                    try:
                                        os.rename(sub_old_path, sub_new_path)
                                    except JobCancelledError:
                                        raise
                                    except Exception as e:
                                        log_message(f"Fehler: {e}")
                else:
                    filepath = os.path.join(current_dir, filename)
                    inbox_conv_tv = os.path.join(current_dir, f"{clean_title}.mkv")
                    if not file_already_in_outbox and os.path.isfile(filepath) and os.path.isfile(target_filepath):
                        if not ep_was_renamed:
                            ep_was_renamed = True
                            tv_renamed_map[filename] = target_filename
                            if task_id:
                                commit_job_retry_state(
                                    task_id,
                                    retry_state={"tv_renamed": {filename: target_filename}},
                                )
                    if (
                        not file_already_in_outbox
                        and not os.path.exists(target_filepath)
                        and convert
                        and ep_was_renamed
                        and os.path.isfile(inbox_conv_tv)
                    ):
                        log_message(f"Originaldatei {filename} wurde im Input-Ordner bereits zu {clean_title}.mkv konvertiert.")
                        target_filename = f"{clean_title}.mkv"
                        target_filepath = inbox_conv_tv
                        already_converted_in_inbox = True
                    elif not file_already_in_outbox and (
                        not os.path.exists(target_filepath)
                        or (not os.path.exists(filepath) and not ep_was_renamed)
                    ):
                        if files_param is not None:
                            raise RuntimeError(f"Datei nicht gefunden (TOCTOU): '{filename}' existiert nicht mehr.")
                        continue

                # Generate Episode NFO
                ep_thumb_name = f"{clean_title}-thumb.jpg"
                ep_thumb_path = os.path.join(current_dir, ep_thumb_name)
                ep_thumb_generated_this_run = False
                if show_id and provider:
                    ep_nfo_path = os.path.join(current_dir, f"{clean_title}.nfo")
                    ep_nfo_was_generated = is_metadata_done or (tv_nfo_map.get(filename) == os.path.basename(ep_nfo_path))
                    if file_already_in_outbox:
                        log_message(f"Episode NFO für {ep_str} existiert bereits. Überspringe Generierung.")
                    elif ep_nfo_was_generated and os.path.isfile(ep_nfo_path):
                        log_message(f"Episode NFO für {ep_str} wurde bereits erstellt. Überspringe Generierung.")
                        protected_episode_paths.add(ep_nfo_path)
                        if tv_thumb_map.get(filename) == ep_thumb_name and os.path.isfile(ep_thumb_path):
                            ep_thumb_generated_this_run = True
                            protected_episode_paths.add(ep_thumb_path)
                    else:
                        log_message(f"Generiere Episoden-NFO für {ep_str}...")
                        if files_param is not None:
                            if os.path.exists(ep_nfo_path):
                                raise RuntimeError(
                                    f"Kollision beim Generieren von NFO: Ziel '{clean_title}.nfo' existiert bereits."
                                )
                        existed_ep_nfo_before = os.path.isfile(ep_nfo_path)
                        existed_ep_thumb_before = os.path.exists(ep_thumb_path)
                        res = None
                        try:
                            ep_overrides = None
                            if "episodes" in nfo_overrides:
                                ep_overrides = nfo_overrides["episodes"].get(filename) or nfo_overrides["episodes"].get(os.path.join(current_dir, filename))
                            res = mw_metadata.generate_episode_nfo(
                                provider, show_id, orig_season, orig_episode, current_dir, clean_title,
                                force_season=ep_season, force_episode=ep_num, nfo_overrides=ep_overrides,
                                overwrite=overwrite_nfo
                            )
                            log_message(f"Episode NFO Status: {res}")
                        except JobCancelledError:
                            raise
                        except Exception as e:
                            if files_param is not None:
                                raise
                            log_message(f"Fehler bei Episode NFO: {e}")
                        finally:
                            if os.path.isfile(ep_nfo_path) and (
                                (isinstance(res, dict) and res.get("nfo"))
                                or not existed_ep_nfo_before
                                or overwrite_nfo
                            ):
                                protected_episode_paths.add(ep_nfo_path)
                                tv_nfo_map[filename] = os.path.basename(ep_nfo_path)
                                if task_id:
                                    commit_job_retry_state(
                                        task_id,
                                        retry_state={"tv_nfo_generated": {filename: os.path.basename(ep_nfo_path)}},
                                    )
                            if (
                                os.path.isfile(ep_thumb_path)
                                and not existed_ep_thumb_before
                                and ((isinstance(res, dict) and bool(res.get("thumb"))) or not existed_ep_thumb_before)
                            ):
                                ep_thumb_generated_this_run = True
                                protected_episode_paths.add(ep_thumb_path)
                                tv_thumb_map[filename] = ep_thumb_name
                                if task_id:
                                    commit_job_retry_state(
                                        task_id,
                                        retry_state={"tv_thumb_generated": {filename: ep_thumb_name}},
                                    )
                current_prog = 50 + int(50 * (file_idx + 1) / N)
                _update_pipeline_metadata_progress(task_id, current_prog)

                # H.265 Conversion
                wait_if_paused_or_cancelled(task_id)
                final_filename = target_filename
                final_filepath = target_filepath

                if file_already_in_outbox:
                    resolved_conv = os.path.join(dest_dir_outbox, f"{clean_title}.mkv")
                    resolved_target = os.path.join(dest_dir_outbox, target_filename)
                    if os.path.exists(resolved_conv):
                        final_filename = f"{clean_title}.mkv"
                    elif os.path.exists(resolved_target):
                        final_filename = target_filename
                    else:
                        final_filename = target_filename
                    final_filepath = os.path.join(dest_dir_outbox, final_filename)

                if convert:
                    has_conv_file = os.path.exists(os.path.join(dest_dir_outbox, f"{clean_title}.mkv")) if file_already_in_outbox else os.path.exists(outbox_conv)
                    if already_converted_in_inbox or (file_already_in_outbox and (is_convert_done or has_conv_file)):
                        log_message(f"Konvertierung für {final_filename} ist bereits erledigt. Überspringe.")
                        conv_pct[file_idx] = 100
                        if task_id and not is_convert_done:
                            if file_idx == N - 1:
                                update_job(task_id, pipeline_step="convert", pipeline_status="done", pipeline_progress=100)
                            else:
                                update_job(
                                    task_id,
                                    pipeline_step="convert",
                                    pipeline_status="running",
                                    pipeline_progress=_calculate_average_progress(conv_pct, N),
                                )
                    else:
                        temp_output = os.path.join(current_dir, f"{clean_title}_neu.mkv")
                        final_conv_output = os.path.join(current_dir, f"{clean_title}.mkv")
                        if files_param is not None:
                            if os.path.exists(temp_output) and os.path.abspath(temp_output) != os.path.abspath(target_filepath):
                                raise RuntimeError(
                                    f"Kollision bei Konvertierung: Temp-Ziel '{clean_title}_neu.mkv' existiert bereits."
                                )
                            if os.path.exists(final_conv_output) and os.path.abspath(final_conv_output) != os.path.abspath(target_filepath):
                                raise RuntimeError(
                                    f"Kollision bei Konvertierung: Ziel '{clean_title}.mkv' existiert bereits."
                                )
                        convert_message = f"Konvertierung gestartet: {final_filename}"
                        current_convert_progress = _calculate_average_progress(conv_pct, N)
                        if task_id:
                            update_job(
                                task_id,
                                message=convert_message,
                                pipeline_step="convert",
                                pipeline_status="running",
                                pipeline_progress=current_convert_progress,
                                pipeline_message=convert_message
                            )
                        def ffmpeg_progress_cb(percent, msg):
                            conv_pct[file_idx] = percent
                            update_global_job_progress()
                            if task_id:
                                avg_conv = int(sum(conv_pct) / N) if N > 0 else percent
                                update_job(
                                    task_id,
                                    message=msg,
                                    pipeline_step="convert",
                                    pipeline_status="running",
                                    pipeline_progress=avg_conv,
                                    pipeline_message=msg,
                                )

                        conv_success, conv_file = media.execute_video_conversion(
                            target_filepath=target_filepath,
                            temp_output=temp_output,
                            final_filepath=os.path.join(current_dir, f"{clean_title}.mkv"),
                            quality=quality,
                            content_type=content_type,
                            original_filename=os.path.basename(filepath if 'filepath' in locals() else target_filepath),
                            delete_original=delete_original,
                            progress_callback=ffmpeg_progress_cb,
                            log_message_fn=log_message,
                            run_ffmpeg_fn=run_ffmpeg_with_progress,
                            send_to_trash_fn=trash.send_to_trash,
                            log_queue=log_queue
                        )
                        if conv_success:
                            final_filepath = os.path.join(current_dir, conv_file)
                            final_filename = conv_file
                        conv_pct[file_idx] = 100
                else:
                    conv_pct[file_idx] = 100
                update_global_job_progress()

                # Move to local Output folder
                wait_if_paused_or_cancelled(task_id)
                outbox_tv_video_path = os.path.join(dest_dir_outbox, final_filename)
                confirmed_tv_entry = {
                    "target_filename": final_filename,
                    "dest_dir_outbox": dest_dir_outbox,
                    "clean_title": clean_title,
                    "season": ep_season,
                    "episode": ep_num,
                }
                if file_already_in_outbox:
                    log_message(f"Datei liegt bereits in Output-Ordner: {final_filename}. Überspringe Verschieben.")
                    if os.path.isfile(outbox_tv_video_path):
                        manifest[filename] = dict(confirmed_tv_entry)
                        if task_id:
                            commit_job_manifest(task_id, manifest)
                else:
                    video_moved = False
                    if task_id:
                        prepare_outbox_manifest_entry(task_id, filename, confirmed_tv_entry)
                    log_message(f"Verschiebe in Output-Pfad: {dest_dir_outbox}")
                    try:
                        os.makedirs(dest_dir_outbox, exist_ok=True)

                        # Move video file
                        shutil.move(final_filepath, outbox_tv_video_path)
                        video_moved = True
                        if os.path.isfile(outbox_tv_video_path):
                            manifest[filename] = dict(confirmed_tv_entry)
                            if task_id:
                                commit_job_manifest(task_id, manifest)
                        log_message(f"Erfolgreich in Output-Ordner verschoben: {final_filename}")

                        # Move accompanying files safely (excluding original video files, handling subfolders recursively)
                        whitelist_tv = []
                        if explicit_renames:
                            whitelist_tv.extend(explicit_renames)
                        if explicit_subs:
                            whitelist_tv.extend(explicit_subs)

                        episode_allowed_files = None
                        if files_param is not None:
                            episode_allowed_files = set()
                            episode_allowed_files.add(filename)
                            episode_allowed_files.add(os.path.basename(filename))
                            episode_allowed_files.add(target_filename)
                            episode_allowed_files.add(f"{clean_title}.nfo")
                            filename_dir = os.path.dirname(filename)
                            vstem = os.path.splitext(os.path.basename(filename))[0]
                            vprefix = vstem + "."
                            if companion_files:
                                for comp in companion_files:
                                    comp_dir = os.path.dirname(comp)
                                    comp_name = os.path.basename(comp)
                                    if os.path.normpath(comp_dir) == os.path.normpath(filename_dir):
                                        if comp_name.startswith(vprefix) or os.path.splitext(comp_name)[0] == vstem:
                                            episode_allowed_files.add(comp)
                                            episode_allowed_files.add(comp_name)
                                            comp_base_no_ext = os.path.splitext(comp_name)[0]
                                            suffix_after_stem = comp_base_no_ext[len(vstem):]
                                            comp_ext = os.path.splitext(comp_name)[1]
                                            episode_allowed_files.add(f"{clean_title}{suffix_after_stem}{comp_ext}")
                                            episode_allowed_files.add(f"{clean_title}{comp_ext}")
                            if whitelist_tv:
                                for item in whitelist_tv:
                                    if item.get("new", "").startswith(clean_title) or path_endswith(filename, item.get("old", "")):
                                        episode_allowed_files.add(item["old"])
                                        episode_allowed_files.add(os.path.basename(item["old"]))
                                        episode_allowed_files.add(item["new"])

                        if ep_thumb_generated_this_run and os.path.isfile(ep_thumb_path):
                            dst_thumb = os.path.join(dest_dir_outbox, ep_thumb_name)
                            if os.path.exists(dst_thumb) and not overwrite_nfo:
                                try:
                                    os.remove(ep_thumb_path)
                                    log_message(
                                        f"Episoden-Vorschaubild '{ep_thumb_name}' existiert bereits im Zielordner "
                                        f"und wird nicht überschrieben (Duplikat entfernt)."
                                    )
                                except OSError as rm_err:
                                    log_message(
                                        f"⚠️ Frisch erzeugtes Episoden-Thumb-Duplikat konnte nicht entfernt werden ({ep_thumb_path}): {rm_err}"
                                    )
                            else:
                                move_with_fallback(ep_thumb_path, dest_dir_outbox, clean_title, whitelist=whitelist_tv)

                        safe_move_recursive(
                            current_dir,
                            dest_dir_outbox,
                            prefix_filter=clean_title,
                            fallback_basename=None,
                            whitelist=whitelist_tv,
                            junk_list=explicit_junk,
                            allowed_files=episode_allowed_files,
                            cleanup_empty_dirs=(files_param is None and not is_inbox_root_dir),
                            protected_paths=protected_episode_paths,
                        )
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"Fehler beim Verschieben in Output-Ordner: {e}")
                        if not video_moved:
                            raise
                    finally:
                        if video_moved and os.path.isfile(outbox_tv_video_path):
                            manifest[filename] = dict(confirmed_tv_entry)
                        else:
                            manifest.pop(filename, None)
                        if task_id:
                            commit_job_manifest(task_id, manifest)

                wait_if_paused_or_cancelled(task_id)

                # Queue NAS transfer task
                settings = load_settings()
                storage_targets = settings.get("storage_targets", [])
                for target in storage_targets:
                    t_id = target.get("id")
                    t_type = target.get("type")
                    if t_type != "nas" and t_id != "nas":
                        continue

                    if pipeline.get(t_id, {}).get("status") == "done":
                        if t_id in target_progresses:
                            target_progresses[t_id][file_idx] = 100
                        continue

                    should_copy = False
                    if params.get(f"copy_to_{t_id}") is not None:
                        should_copy = params.get(f"copy_to_{t_id}")
                    elif params.get("copy_to_nas") is not None:
                        should_copy = params.get("copy_to_nas")

                    if should_copy and target.get("enabled", True):
                        if t_id == "nas":
                            if not ensure_nas_mounted():
                                raise RuntimeError("NAS konnte nicht gemountet werden. Kopiervorgang abgebrochen.")

                        target_base = resolve_target_destination(target, rel_sub, "tv")
                        dest_dir_target = os.path.join(target_base, clean_show_name, f"Staffel {int(ep_season)}", clean_title)
                        transfer_queue.put({
                            "type": "nas_transfer",
                            "target_id": t_id,
                            "file_idx": file_idx,
                            "dest_dir_outbox": dest_dir_outbox,
                            "dest_dir_nas": dest_dir_target,
                            "final_filename": final_filename,
                            "clean_title": clean_title
                        })
                    else:
                        if t_id in target_progresses:
                            target_progresses[t_id][file_idx] = 100

                update_global_job_progress()

            _mark_convert_step_done(task_id)

            # Move show-level files to local Output (only for non-files_param jobs, as files_param writes directly to dest_show_dir_outbox)
            wait_if_paused_or_cancelled(task_id)
            if files_param is None:
                nas_serien = destination if destination else f"{nas_root}/Serien"
                rel_dest = os.path.relpath(nas_serien, nas_root)
                outbox_serien = os.path.join(outbox_root, rel_dest)
                dest_show_dir_outbox = os.path.join(outbox_serien, clean_show_name)
                try:
                    os.makedirs(dest_show_dir_outbox, exist_ok=True)
                    meta_files = _get_series_meta_files(settings)
                    for f in meta_files:
                        p_src = os.path.join(current_dir, f)
                        if os.path.exists(p_src):
                            p_dest = os.path.join(dest_show_dir_outbox, f)
                            if os.path.exists(p_dest):
                                log_message(f"Serien-Metadatei existiert bereits im Output-Ordner und wird nicht überschrieben: {f}")
                            else:
                                shutil.move(p_src, p_dest)
                                log_message(f"Serien-Metadatei in Output-Ordner verschoben: {f}")
                    # Open local destination in Finder
                    if settings.get("open_outbox_finder"):
                        open_folder_in_finder(dest_show_dir_outbox)
                except JobCancelledError:
                    raise
                except Exception as e:
                    log_message(f"Fehler beim Verschieben der Serien-Metadaten in Output-Ordner: {e}")

                # Auffangregel: Move any remaining non-video, non-dot files to the show folder
                try:
                    whitelist_show = []
                    if explicit_renames:
                        whitelist_show.extend(explicit_renames)
                    if explicit_subs:
                        whitelist_show.extend(explicit_subs)
                    safe_move_recursive(
                        current_dir,
                        dest_show_dir_outbox,
                        prefix_filter=None,
                        fallback_basename=clean_show_name,
                        whitelist=whitelist_show,
                        junk_list=explicit_junk,
                        cleanup_empty_dirs=(not is_inbox_root_dir),
                    )
                except JobCancelledError:
                    raise
                except Exception as e:
                    log_message(f"Fehler bei finaler Safe-Move-Bereinigung: {e}")
            else:
                if settings.get("open_outbox_finder"):
                    open_folder_in_finder(dest_show_dir_outbox)

            # Copy show-level files to NAS targets if requested
            for target in settings.get("storage_targets", []):
                t_id = target.get("id")
                t_type = target.get("type")
                if t_type != "nas" and t_id != "nas":
                    continue

                if pipeline.get(t_id, {}).get("status") == "done":
                    continue

                should_copy = False
                if params.get(f"copy_to_{t_id}") is not None:
                    should_copy = params.get(f"copy_to_{t_id}")
                elif params.get("copy_to_nas") is not None:
                    should_copy = params.get("copy_to_nas")

                if should_copy and target.get("enabled", True):
                    target_base = resolve_target_destination(target, rel_sub, "tv")
                    dest_show_dir_target = os.path.join(target_base, clean_show_name)
                    transfer_queue.put({
                        "type": "show_metadata_nas_transfer",
                        "dest_show_dir_outbox": dest_show_dir_outbox,
                        "dest_show_dir_nas": dest_show_dir_target,
                        "provider": provider,
                        "show_id": show_id,
                        "source_url": params.get("source_url"),
                        "resolved_topic": params.get("resolved_topic")
                    })

            # Queue all Cloud/third-party targets copies
            for target in settings.get("storage_targets", []):
                t_id = target.get("id")
                t_type = target.get("type")
                if t_type == "nas" or t_id == "nas":
                    continue

                if pipeline.get(t_id, {}).get("status") == "done":
                    with progress_lock:
                        if t_id in target_progresses:
                            target_progresses[t_id] = 100
                    update_global_job_progress()
                    continue

                should_copy = False
                if params.get(f"copy_to_{t_id}") is not None:
                    should_copy = params.get(f"copy_to_{t_id}")
                elif params.get("copy_to_pcloud") is not None:
                    should_copy = params.get("copy_to_pcloud")

                if should_copy and target.get("enabled", True):
                    target_base = resolve_target_destination(target, rel_sub, "tv")
                    transfer_queue.put({
                        "type": "cloud_transfer",
                        "target_id": t_id,
                        "dest_show_dir_outbox": dest_show_dir_outbox,
                        "nas_serien": target_base,
                        "explicit_remote_base": explicit_pcloud_base if t_id == "pcloud" else None
                    })
                else:
                    with progress_lock:
                        if t_id in target_progresses:
                            target_progresses[t_id] = 100
                    update_global_job_progress()
        finally:
            # Send Sentinel and join
            transfer_queue.put(None)
            transfer_thread.join()

        for err in transfer_errors:
            if isinstance(err, JobCancelledError):
                raise err
        check_cancelled(task_id)

        _mark_remaining_steps_done(task_id)

        _finalize_job(
            params,
            job_size_gb,
            transfer_errors,
            current_dir,
            inbox_root,
            log_message,
            touched_top_folders=touched_top_folders,
            pre_identified_samples=pre_identified_samples,
        )

    elif media_type == "movie":
        rel_sub = ""
        if destination:
            if destination.startswith(nas_root):
                rel_sub = destination[len(nas_root):]
            else:
                rel_sub = os.path.basename(destination)
        else:
            rel_sub = "/Filme"

        movie_name = params.get("movie_name")
        if movie_name:
            movie_name = re.sub(r"\s*\(Mediathek.*?\)", "", movie_name)
            movie_name = re.sub(r"\s*\(Freie Mediathek.*?\)", "", movie_name).strip()
            movie_overrides = nfo_overrides.get("movie") if nfo_overrides else None
            if movie_overrides and movie_overrides.get("year"):
                year = str(movie_overrides.get("year")).strip()
                if year.isdigit() and len(year) == 4:
                    movie_name = re.sub(r"\s*\(\d{4}\)$", "", movie_name).strip()
                    movie_name = f"{movie_name} ({year})"
        movie_id = params.get("movie_id")
        provider = params.get("provider")
        dest_movies = destination if destination else f"{nas_root}/Filme"

        log_message(f"Typ: Film | Name: {movie_name} | Ziel: {dest_movies}")

        job = get_job(task_id) if task_id else None
        pipeline = job.get("pipeline", {}) if job else {}
        manifest = job.get("manifest", {}) if job else {}
        retry_state = job.get("retry_state", {}) if (job and isinstance(job.get("retry_state"), dict)) else {}
        if (
            job
            and isinstance(job.get("params"), dict)
            and "main_nfo_fingerprint" in job["params"]
            and params.get("main_nfo_fingerprint") is None
            and job["params"].get("main_nfo_fingerprint") is not None
        ):
            params["main_nfo_fingerprint"] = job["params"]["main_nfo_fingerprint"]
        is_metadata_done = pipeline.get("metadata", {}).get("status") == "done"
        is_convert_done = pipeline.get("convert", {}).get("status") in ("done", "skipped")

        # Scan video files
        if explicit_renames is not None:
            video_files = [r["new"] for r in explicit_renames]
        else:
            if is_single_file:
                video_files = [os.path.basename(project_name)]
            elif os.path.isdir(current_dir):
                video_files = [f for f in os.listdir(current_dir) if f.lower().endswith(GROUP_VIDEO_EXTENSIONS) and not f.startswith(".")]
            else:
                video_files = []
        if isinstance(manifest, dict) and manifest:
            represented = set(video_files)
            extra_from_manifest = [
                k for k, v in manifest.items()
                if is_confirmed_manifest_entry(v)
                and k not in represented
                and v.get("target_filename") not in represented
            ]
            if extra_from_manifest:
                video_files = extra_from_manifest + video_files
        if not video_files:
            log_message("Keine Video-Dateien im Ordner gefunden.")
            return

        clean_movie_name = limit_filename_length(sanitize_filename(movie_name))
        if task_id and not is_metadata_done:
            update_job(task_id, pipeline_step="metadata", pipeline_status="running", pipeline_progress=50)

        # Setup progress tracking
        N = len(video_files)
        conv_pct = [0] * N
        file_titles = [clean_movie_name] * N

        # Determine active targets
        settings = load_settings()
        storage_targets = settings.get("storage_targets", [])

        active_nas_targets = []
        active_cloud_targets = []
        for target in storage_targets:
            t_id = target.get("id")
            t_type = target.get("type")

            should_copy = False
            if params.get(f"copy_to_{t_id}") is not None:
                should_copy = params.get(f"copy_to_{t_id}")
            elif t_type == "nas" and params.get("copy_to_nas") is not None:
                should_copy = params.get("copy_to_nas")
            elif t_type != "nas" and params.get("copy_to_pcloud") is not None:
                should_copy = params.get("copy_to_pcloud")

            if should_copy and target.get("enabled", True):
                if t_type == "nas" or t_id == "nas":
                    active_nas_targets.append(t_id)
                else:
                    active_cloud_targets.append(t_id)

        has_conv = convert
        w_conv = 0.5 if has_conv else 0

        target_weights = {}
        if active_nas_targets:
            nas_weight = 0.3 / len(active_nas_targets)
            for t_id in active_nas_targets:
                target_weights[t_id] = nas_weight
        if active_cloud_targets:
            cloud_weight = 0.2 / len(active_cloud_targets)
            for t_id in active_cloud_targets:
                target_weights[t_id] = cloud_weight

        # Normalize weights
        total_w = w_conv + sum(target_weights.values())
        if total_w > 0:
            w_conv = w_conv / total_w
            for t_id in target_weights:
                target_weights[t_id] = target_weights[t_id] / total_w
        else:
            w_conv = 0.5
            target_weights = {}

        progress_lock = threading.Lock()

        target_progresses = {}
        target_speeds = {}
        for target in storage_targets:
            t_id = target.get("id")
            target_progresses[t_id] = [0] * N
            target_speeds[t_id] = [""] * N

        def update_global_job_progress():
            with progress_lock:
                total_file_progress = 0
                for i in range(N):
                    target_prog = sum(target_progresses[t_id][i] * target_weights.get(t_id, 0) for t_id in target_weights)
                    total_file_progress += (conv_pct[i] * w_conv) + target_prog

                avg_files = total_file_progress / N if N > 0 else 0
                percent = min(100, max(0, int(avg_files)))

                active_conv = []
                active_trans = []
                for i in range(N):
                    if conv_pct[i] > 0 and conv_pct[i] < 100:
                        active_conv.append(f"{file_titles[i]} ({conv_pct[i]}%)")
                    for target in storage_targets:
                        t_id = target.get("id")
                        t_name = target.get("name", t_id)
                        t_pct = target_progresses[t_id]
                        t_speeds = target_speeds[t_id]
                        if t_id in target_weights and t_pct[i] > 0 and t_pct[i] < 100:
                            speed_info = f" bei {t_speeds[i]}" if t_speeds[i] else ""
                            active_trans.append(f"{t_name} ({t_pct[i]}%{speed_info})")

                status_parts = []
                if active_conv:
                    status_parts.append(f"Konvertierung: {', '.join(active_conv)}")
                elif has_conv and sum(conv_pct) < N * 100:
                    status_parts.append("Konvertierung wartet...")

                if active_trans:
                    status_parts.append(f"Übertragung: {', '.join(active_trans)}")

                if not status_parts:
                    status_parts.append("Verarbeitung läuft...")

                message = " | ".join(status_parts)

                if task_id:
                    update_job(task_id, progress=percent, message=message)

        # Initialize Transfer Queue
        transfer_queue = queue.Queue()
        transfer_errors = []
        _movie_bound_ctrl = get_bound_job_control(task_id)

        def transfer_worker():
            with bind_job_context(task_id, ctrl=_movie_bound_ctrl):
                while True:
                    task = transfer_queue.get()
                    if task is None:
                        transfer_queue.task_done()
                        break
                    t_id = task.get("target_id")
                    if any(isinstance(err, JobCancelledError) for err in transfer_errors) or is_job_cancelled(task_id):
                        if t_id:
                            snap = get_job(task_id)
                            if snap and snap.get("pipeline", {}).get(t_id, {}).get("status") in ("running", "pending"):
                                _set_transfer_pipeline_step(task_id, t_id, status="cancelled", message="Abgebrochen")
                        if not any(isinstance(err, JobCancelledError) for err in transfer_errors):
                            transfer_errors.append(JobCancelledError("Vom Benutzer abgebrochen"))
                        transfer_queue.task_done()
                        continue
                    try:
                        _handle_transfer_task(
                            task,
                            task_id,
                            target_progresses,
                            target_speeds,
                            progress_lock,
                            N,
                            log_message,
                            update_global_job_progress
                        )
                    except JobCancelledError as ce:
                        if t_id:
                            _set_transfer_pipeline_step(task_id, t_id, status="cancelled", message="Abgebrochen")
                        transfer_errors.append(ce)
                    except Exception as e:
                        log_message(f"❌ [Transfer Thread] Fehler: {e}")
                        transfer_errors.append(e)
                    finally:
                        transfer_queue.task_done()

        def _queue_movie_targets_for_file(file_idx_arg, dest_movie_dir_outbox_arg, final_filename_arg, clean_movie_name_arg):
            cur_settings = load_settings()
            for target in cur_settings.get("storage_targets", []):
                t_id = target.get("id")
                t_type = target.get("type")

                if pipeline.get(t_id, {}).get("status") == "done":
                    if t_id in target_progresses:
                        target_progresses[t_id][file_idx_arg] = 100
                    continue

                should_copy = False
                if params.get(f"copy_to_{t_id}") is not None:
                    should_copy = params.get(f"copy_to_{t_id}")
                elif t_type == "nas" and params.get("copy_to_nas") is not None:
                    should_copy = params.get("copy_to_nas")
                elif t_type != "nas" and params.get("copy_to_pcloud") is not None:
                    should_copy = params.get("copy_to_pcloud")

                if should_copy and target.get("enabled", True):
                    if t_type == "nas" or t_id == "nas":
                        if t_id == "nas":
                            if not ensure_nas_mounted():
                                raise RuntimeError("NAS konnte nicht gemountet werden. Kopiervorgang abgebrochen.")

                        target_base = resolve_target_destination(target, rel_sub, "movie")
                        dest_movie_dir_target = os.path.join(target_base, clean_movie_name_arg)

                        transfer_queue.put({
                            "type": "movie_nas_transfer",
                            "target_id": t_id,
                            "file_idx": file_idx_arg,
                            "dest_movie_dir_outbox": dest_movie_dir_outbox_arg,
                            "dest_movie_dir_nas": dest_movie_dir_target,
                            "final_filename": final_filename_arg
                        })
                    else:
                        target_base = resolve_target_destination(target, rel_sub, "movie")
                        transfer_queue.put({
                            "type": "movie_cloud_transfer",
                            "target_id": t_id,
                            "file_idx": file_idx_arg,
                            "dest_movie_dir_outbox": dest_movie_dir_outbox_arg,
                            "dest_movies": target_base,
                            "explicit_remote_base": explicit_pcloud_base if t_id == "pcloud" else None,
                            "clean_movie_name": clean_movie_name_arg
                        })
                else:
                    if t_id in target_progresses:
                        target_progresses[t_id][file_idx_arg] = 100

        # Start the Transfer Thread
        transfer_thread = threading.Thread(
            target=transfer_worker,
            name=f"job-{task_id}-transfer" if task_id else "worker-transfer",
            daemon=True,
        )
        transfer_thread.start()

        try:
            # Process video files sequentially
            for file_idx, video_file in enumerate(video_files):
                wait_if_paused_or_cancelled(task_id)
                protected_movie_paths = set()
                ext = os.path.splitext(video_file)[1].lower()
                target_filename = f"{clean_movie_name}{ext}"
                filepath = os.path.join(current_dir, video_file)
                target_filepath = os.path.join(current_dir, target_filename)

                dest_movies = destination if destination else f"{nas_root}/Filme"
                rel_dest = os.path.relpath(dest_movies, nas_root)
                outbox_movies = os.path.join(outbox_root, rel_dest)
                dest_movie_dir_outbox = os.path.join(outbox_movies, clean_movie_name)

                # Outbox resume strictly via THIS job's confirmed manifest entry + physical file presence
                file_already_in_outbox = False
                final_filename = target_filename
                manifest_entry = manifest.get(video_file) if isinstance(manifest, dict) else None
                if is_confirmed_manifest_entry(manifest_entry):
                    m_dir = manifest_entry.get("dest_movie_dir_outbox") or dest_movie_dir_outbox
                    m_target = manifest_entry.get("target_filename") or target_filename
                    m_clean = manifest_entry.get("clean_movie_name") or clean_movie_name
                    cand_target = os.path.join(m_dir, m_target)
                    cand_mkv = os.path.join(m_dir, f"{m_clean}.mkv")
                    if os.path.isfile(cand_target):
                        file_already_in_outbox = True
                        dest_movie_dir_outbox = m_dir
                        final_filename = m_target
                        clean_movie_name = m_clean
                    elif os.path.isfile(cand_mkv):
                        file_already_in_outbox = True
                        dest_movie_dir_outbox = m_dir
                        final_filename = f"{m_clean}.mkv"
                        clean_movie_name = m_clean

                if file_already_in_outbox:
                    log_message(f"Datei liegt bereits in Output-Ordner: {final_filename}. Überspringe Vorverarbeitung.")
                    if not is_single_file and project_name and os.path.isdir(current_dir):
                        resume_nfo = os.path.join(current_dir, f"{clean_movie_name}.nfo")
                        if (
                            is_metadata_done
                            or retry_state.get("movie_nfo_generated") == os.path.basename(resume_nfo)
                        ) and os.path.isfile(resume_nfo):
                            protected_movie_paths.add(resume_nfo)
                        whitelist_resume = []
                        if explicit_renames:
                            whitelist_resume.extend(explicit_renames)
                        if explicit_subs:
                            whitelist_resume.extend(explicit_subs)
                        safe_move_recursive(
                            current_dir,
                            dest_movie_dir_outbox,
                            prefix_filter=None,
                            fallback_basename=clean_movie_name,
                            whitelist=whitelist_resume,
                            junk_list=explicit_junk,
                            cleanup_empty_dirs=(not is_inbox_root_dir),
                            protected_paths=protected_movie_paths,
                        )
                    conv_pct[file_idx] = 100
                    _queue_movie_targets_for_file(file_idx, dest_movie_dir_outbox, final_filename, clean_movie_name)
                    update_global_job_progress()
                    continue

                already_converted_movie_in_inbox = False
                inbox_conv_movie = os.path.join(current_dir, f"{clean_movie_name}.mkv")
                if not os.path.exists(filepath) and not os.path.exists(target_filepath):
                    if is_metadata_done and convert and os.path.isfile(inbox_conv_movie):
                        target_filename = f"{clean_movie_name}.mkv"
                        target_filepath = inbox_conv_movie
                        already_converted_movie_in_inbox = True
                    else:
                        log_message(f"⚠️ Datei '{video_file}' existiert nicht (mehr). Überspringe.")
                        continue

                if video_file != target_filename and os.path.exists(filepath):
                    log_message(f"Benenne um: {video_file} -> {target_filename}")
                    try:
                        os.rename(filepath, target_filepath)
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"Fehler beim Umbenennen: {e}")
                        continue

                # Generate movie NFO
                if movie_id and provider:
                    generated_nfo_path = os.path.join(current_dir, f"{clean_movie_name}.nfo")
                    if retry_state.get("movie_nfo_generated") == os.path.basename(generated_nfo_path) and os.path.isfile(generated_nfo_path):
                        protected_movie_paths.add(generated_nfo_path)
                    if is_metadata_done and os.path.isfile(generated_nfo_path):
                        log_message(f"Film-NFO '{os.path.basename(generated_nfo_path)}' wurde bereits erstellt. Überspringe Generierung.")
                        protected_movie_paths.add(generated_nfo_path)
                    else:
                        log_message("Generiere NFO und lade Poster/Fanart...")
                        movie_overrides = nfo_overrides.get("movie") if isinstance(nfo_overrides, dict) else None
                        is_wizard_overrides = bool(
                            params.get("wizard_overrides")
                            or (isinstance(nfo_overrides, dict) and nfo_overrides.get("wizard"))
                        )
                        artwork_overrides = (
                            params.get("artwork_overrides")
                            if isinstance(params.get("artwork_overrides"), dict)
                            else None
                        )

                        if is_wizard_overrides:
                            try:
                                from gui.core.nfo_mutation import (
                                    assert_nfo_fingerprint,
                                    make_nfo_fingerprint,
                                    patch_nfo_fields,
                                )
                                if "main_nfo_fingerprint" in params:
                                    assert_nfo_fingerprint(generated_nfo_path, params.get("main_nfo_fingerprint"))

                                try:
                                    if provider == "ofdb":
                                        res = mw_metadata.generate_ofdb_nfo(movie_id, current_dir, clean_movie_name)
                                    else:
                                        nfo_kwargs = {
                                            "nfo_overrides": movie_overrides,
                                            "overwrite": True,
                                        }
                                        if artwork_overrides is not None:
                                            nfo_kwargs["artwork_overrides"] = artwork_overrides
                                        res = mw_metadata.generate_movie_nfo(
                                            movie_id,
                                            current_dir,
                                            clean_movie_name,
                                            **nfo_kwargs,
                                        )
                                    log_message(f"Movie NFO Status: {res}")

                                    # Fail loudly on provider errors before artwork downloads or patching a stale NFO
                                    if not isinstance(res, dict) or res.get("error") or not res.get("nfo"):
                                        gen_err = (
                                            res.get("error")
                                            if isinstance(res, dict) and res.get("error")
                                            else "Film-NFO wurde vom Provider nicht neu erzeugt."
                                        )
                                        raise RuntimeError(gen_err)

                                    if provider == "ofdb" and artwork_overrides:
                                        mw_metadata.apply_movie_artwork_overrides(
                                            current_dir,
                                            clean_movie_name,
                                            artwork_overrides,
                                            settings=settings,
                                        )

                                    generated_fp = make_nfo_fingerprint(generated_nfo_path)
                                    patch_ok, patch_message = patch_nfo_fields(
                                        generated_nfo_path,
                                        movie_overrides or {},
                                        expected_fingerprint=generated_fp if generated_fp is not None else ...,
                                        create_backup=False,
                                        allow_clear=True,
                                    )
                                    if not patch_ok:
                                        raise RuntimeError(patch_message)
                                    log_message(f"Movie NFO Feld-Patch: {patch_message}")
                                finally:
                                    if os.path.isfile(generated_nfo_path):
                                        protected_movie_paths.add(generated_nfo_path)
                                        latest_fp = make_nfo_fingerprint(generated_nfo_path)
                                        params["main_nfo_fingerprint"] = latest_fp
                                        retry_state["movie_nfo_generated"] = os.path.basename(generated_nfo_path)
                                        if task_id:
                                            commit_job_retry_state(
                                                task_id,
                                                retry_state={"movie_nfo_generated": os.path.basename(generated_nfo_path)},
                                                params_patch={"main_nfo_fingerprint": latest_fp},
                                            )
                            except JobCancelledError:
                                raise
                            except Exception as patch_err:
                                err_msg = f"Fehler beim Schreiben der NFO-Overrides: {patch_err}"
                                log_message(f"❌ {err_msg}")
                                if task_id:
                                    update_job(
                                        task_id,
                                        status="error",
                                        message=err_msg,
                                        pipeline_step="metadata",
                                        pipeline_status="failed",
                                        pipeline_progress=100,
                                        pipeline_message=err_msg,
                                    )
                                raise RuntimeError(err_msg) from patch_err
                        else:
                            try:
                                from gui.core.health import should_overwrite_nfo, find_primary_nfo
                                nfo_path = find_primary_nfo(current_dir, is_movie=True)
                                should_overwrite_movie = should_overwrite_nfo(
                                    overwrite_nfo,
                                    movie_overrides,
                                    nfo_path or generated_nfo_path,
                                    "movie"
                                )

                                if provider == "ofdb":
                                    res = mw_metadata.generate_ofdb_nfo(movie_id, current_dir, clean_movie_name)
                                    if artwork_overrides:
                                        mw_metadata.apply_movie_artwork_overrides(
                                            current_dir,
                                            clean_movie_name,
                                            artwork_overrides,
                                            settings=settings,
                                        )
                                else:
                                    nfo_kwargs = {
                                        "nfo_overrides": movie_overrides,
                                        "overwrite": should_overwrite_movie,
                                    }
                                    if artwork_overrides is not None:
                                        nfo_kwargs["artwork_overrides"] = artwork_overrides
                                    res = mw_metadata.generate_movie_nfo(
                                        movie_id,
                                        current_dir,
                                        clean_movie_name,
                                        **nfo_kwargs,
                                    )
                                log_message(f"Movie NFO Status: {res}")
                                if isinstance(res, dict) and res.get("nfo") and os.path.isfile(generated_nfo_path):
                                    protected_movie_paths.add(generated_nfo_path)
                                    retry_state["movie_nfo_generated"] = os.path.basename(generated_nfo_path)
                                    if task_id:
                                        commit_job_retry_state(
                                            task_id,
                                            retry_state={"movie_nfo_generated": os.path.basename(generated_nfo_path)},
                                        )
                            except JobCancelledError:
                                raise
                            except Exception as e:
                                log_message(f"Fehler bei NFO-Erstellung: {e}")
                current_prog = 50 + int(50 * (file_idx + 1) / N)
                _update_pipeline_metadata_progress(task_id, current_prog)

                # H.265 Conversion
                wait_if_paused_or_cancelled(task_id)
                final_filename = target_filename
                final_filepath = target_filepath
                if convert and not already_converted_movie_in_inbox:
                    temp_output = os.path.join(current_dir, f"{clean_movie_name}_neu.mkv")
                    convert_message = f"Konvertierung gestartet: {target_filename}"
                    current_convert_progress = _calculate_average_progress(conv_pct, N)
                    if task_id:
                        update_job(
                            task_id,
                            message=convert_message,
                            pipeline_step="convert",
                            pipeline_status="running",
                            pipeline_progress=current_convert_progress,
                            pipeline_message=convert_message
                        )
                    def ffmpeg_progress_cb(percent, msg):
                        conv_pct[file_idx] = percent
                        update_global_job_progress()
                        if task_id:
                            avg_conv = int(sum(conv_pct) / N) if N > 0 else percent
                            update_job(
                                task_id,
                                message=msg,
                                pipeline_step="convert",
                                pipeline_status="running",
                                pipeline_progress=avg_conv,
                                pipeline_message=msg,
                            )

                    conv_success, conv_file = media.execute_video_conversion(
                        target_filepath=target_filepath,
                        temp_output=temp_output,
                        final_filepath=os.path.join(current_dir, f"{clean_movie_name}.mkv"),
                        quality=quality,
                        content_type=content_type,
                        original_filename=os.path.basename(filepath if 'filepath' in locals() else target_filepath),
                        delete_original=delete_original,
                        progress_callback=ffmpeg_progress_cb,
                        log_message_fn=log_message,
                        run_ffmpeg_fn=run_ffmpeg_with_progress,
                        send_to_trash_fn=trash.send_to_trash,
                        log_queue=log_queue
                    )
                    if conv_success:
                        final_filepath = os.path.join(current_dir, conv_file)
                        final_filename = conv_file
                    conv_pct[file_idx] = 100
                else:
                    conv_pct[file_idx] = 100
                    if convert and already_converted_movie_in_inbox and task_id and not is_convert_done:
                        update_job(task_id, pipeline_step="convert", pipeline_status="done", pipeline_progress=100)
                update_global_job_progress()

                # Move to local Output folder
                wait_if_paused_or_cancelled(task_id)
                dest_movies = destination if destination else f"{nas_root}/Filme"
                rel_dest = os.path.relpath(dest_movies, nas_root)
                outbox_movies = os.path.join(outbox_root, rel_dest)
                dest_movie_dir_outbox = os.path.join(outbox_movies, clean_movie_name)
                outbox_movie_video_path = os.path.join(dest_movie_dir_outbox, final_filename)
                confirmed_movie_entry = {
                    "target_filename": final_filename,
                    "dest_movie_dir_outbox": dest_movie_dir_outbox,
                    "clean_movie_name": clean_movie_name,
                }
                video_moved = False
                if task_id:
                    prepare_outbox_manifest_entry(task_id, video_file, confirmed_movie_entry)

                log_message(f"Verschiebe in Output-Pfad: {dest_movie_dir_outbox}")
                try:
                    os.makedirs(dest_movie_dir_outbox, exist_ok=True)

                    # Move movie video file
                    shutil.move(final_filepath, outbox_movie_video_path)
                    video_moved = True
                    if os.path.isfile(outbox_movie_video_path):
                        manifest[video_file] = dict(confirmed_movie_entry)
                        if task_id:
                            commit_job_manifest(task_id, manifest)
                    log_message(f"Erfolgreich in Output-Ordner verschoben: {final_filename}")

                    # Move accompanying files safely (excluding original video files, handling subfolders recursively)
                    whitelist_movie = []
                    if explicit_renames:
                        whitelist_movie.extend(explicit_renames)
                    if explicit_subs:
                        whitelist_movie.extend(explicit_subs)
                    safe_move_recursive(
                        current_dir,
                        dest_movie_dir_outbox,
                        prefix_filter=None,
                        fallback_basename=clean_movie_name,
                        whitelist=whitelist_movie,
                        junk_list=explicit_junk,
                        cleanup_empty_dirs=(not is_inbox_root_dir),
                        protected_paths=protected_movie_paths,
                    )

                    # Ensure only server-specific core poster/backdrop variants exist
                    server_type = settings.get("media_server", "emby") or "emby"
                    all_outbox_files = os.listdir(dest_movie_dir_outbox)
                    base_movie, _ = os.path.splitext(final_filename)

                    # --- 1. Find all poster candidates ---
                    poster_candidates = [
                        "poster.jpg", "poster.png", "poster.webp",
                        "folder.jpg", "folder.png", "folder.webp",
                        "cover.jpg", "cover.png", "cover.webp",
                        "default.jpg", "default.png", "default.webp",
                    ]
                    found_posters = []
                    for f in all_outbox_files:
                        f_lower = f.lower()
                        if f_lower in poster_candidates or f_lower.startswith(base_movie.lower() + "-poster") or f_lower.startswith(base_movie.lower() + "-cover"):
                            found_posters.append(f)

                    # Find the single best master poster
                    master_poster = None
                    poster_prio = [
                        "poster.jpg", "poster.png", "poster.webp",
                        "folder.jpg", "folder.png", "folder.webp",
                        "cover.jpg", "cover.png", "cover.webp",
                        "default.jpg", "default.png", "default.webp",
                    ]
                    for p_name in poster_prio:
                        for f in found_posters:
                            if f.lower() == p_name:
                                master_poster = f
                                break
                        if master_poster:
                            break
                    if not master_poster and found_posters:
                        master_poster = found_posters[0]

                    # Determine allowed and preferred poster names for this server
                    from gui.core import artwork_validators
                    validator = artwork_validators.get_validator(server_type)
                    valid_poster_names = validator.get_movie_poster_names(final_filename)
                    
                    # We only consider non-title-specific files in poster_candidates as existing core files.
                    existing_core_posters = [f for f in found_posters if f.lower() in poster_candidates and f in valid_poster_names]
                    if existing_core_posters:
                        # Sort existing core posters by their order in valid_poster_names to ensure server preference
                        existing_core_posters.sort(key=lambda x: valid_poster_names.index(x) if x in valid_poster_names else 999)
                        master_poster = existing_core_posters[0]
                        core_poster_names = [master_poster]
                    else:
                        # No valid core poster exists yet. We create the preferred one.
                        if master_poster:
                            pref_name = validator.get_preferred_movie_poster_name(final_filename)
                            _, ext = os.path.splitext(master_poster)
                            pref_base, _ = os.path.splitext(pref_name)
                            core_name = f"{pref_base}{ext.lower()}"
                            core_poster_names = [core_name]

                            master_path = os.path.join(dest_movie_dir_outbox, master_poster)
                            core_path = os.path.join(dest_movie_dir_outbox, core_name)
                            if not os.path.exists(core_path):
                                shutil.copy(master_path, core_path)
                                log_message(f"Erstellt (Filmplakat-Kompatibilität): {core_name}")
                        else:
                            core_poster_names = []

                    # Remove all other poster files (candidates) that are not the allowed core names
                    for f in found_posters:
                        if f not in core_poster_names:
                            try:
                                os.remove(os.path.join(dest_movie_dir_outbox, f))
                                log_message(f"Bereinigt (Poster-Duplikat entfernt): {f}")
                            except Exception as e:
                                log_message(f"⚠️ Poster-Duplikat konnte nicht entfernt werden: {f} ({e})")

                    # --- 2. Find all backdrop candidates ---
                    backdrop_candidates = [
                        "fanart.jpg", "fanart.png", "fanart.webp",
                        "backdrop.jpg", "backdrop.png", "backdrop.webp",
                        "background.jpg", "background.png", "background.webp",
                        "backgrounds.jpg", "backgrounds.png", "backgrounds.webp",
                        "art.jpg", "art.png", "art.webp",
                    ]
                    found_backdrops = []
                    for f in all_outbox_files:
                        f_lower = f.lower()
                        if f_lower in backdrop_candidates or f_lower.startswith(base_movie.lower() + "-fanart") or f_lower.startswith(base_movie.lower() + "-backdrop"):
                            found_backdrops.append(f)

                    # Find the single best master backdrop
                    master_backdrop = None
                    backdrop_prio = [
                        "fanart.jpg", "fanart.png", "fanart.webp",
                        "backdrop.jpg", "backdrop.png", "backdrop.webp",
                        "background.jpg", "background.png", "background.webp",
                        "backgrounds.jpg", "backgrounds.png", "backgrounds.webp",
                        "art.jpg", "art.png", "art.webp",
                    ]
                    for b_name in backdrop_prio:
                        for f in found_backdrops:
                            if f.lower() == b_name:
                                master_backdrop = f
                                break
                        if master_backdrop:
                            break
                    if not master_backdrop and found_backdrops:
                        master_backdrop = found_backdrops[0]

                    # Determine allowed and preferred backdrop names for this server
                    from gui.core import artwork_validators
                    validator = artwork_validators.get_validator(server_type)
                    valid_backdrop_names = validator.get_movie_backdrop_names(final_filename)
                    
                    # We only consider non-title-specific files in backdrop_candidates as existing core files.
                    existing_core_backdrops = [f for f in found_backdrops if f.lower() in backdrop_candidates and f in valid_backdrop_names]
                    if existing_core_backdrops:
                        # Sort existing core backdrops by their order in valid_backdrop_names to ensure server preference
                        existing_core_backdrops.sort(key=lambda x: valid_backdrop_names.index(x) if x in valid_backdrop_names else 999)
                        master_backdrop = existing_core_backdrops[0]
                        core_backdrop_names = [master_backdrop]
                    else:
                        # No valid core backdrop exists yet. We create the preferred one.
                        if master_backdrop:
                            pref_name = validator.get_preferred_movie_backdrop_name(final_filename)
                            _, ext = os.path.splitext(master_backdrop)
                            pref_base, _ = os.path.splitext(pref_name)
                            core_name = f"{pref_base}{ext.lower()}"
                            core_backdrop_names = [core_name]

                            master_path = os.path.join(dest_movie_dir_outbox, master_backdrop)
                            core_path = os.path.join(dest_movie_dir_outbox, core_name)
                            if not os.path.exists(core_path):
                                shutil.copy(master_path, core_path)
                                log_message(f"Erstellt (Hintergrundbild-Kompatibilität): {core_name}")
                        else:
                            core_backdrop_names = []

                    # Remove all other backdrop files (candidates) that are not the allowed core names
                    for f in found_backdrops:
                        if f not in core_backdrop_names:
                            try:
                                os.remove(os.path.join(dest_movie_dir_outbox, f))
                                log_message(f"Bereinigt (Hintergrund-Duplikat entfernt): {f}")
                            except Exception as e:
                                log_message(f"⚠️ Hintergrund-Duplikat konnte nicht entfernt werden: {f} ({e})")

                    # --- 3. Clean up logo and banner title-specific duplicates ---
                    all_outbox_files_now = os.listdir(dest_movie_dir_outbox)
                    for f in all_outbox_files_now:
                        f_lower = f.lower()
                        if f_lower.startswith(base_movie.lower() + "-logo") or f_lower.startswith(base_movie.lower() + "-clearlogo"):
                            _, ext = os.path.splitext(f)
                            logo_target = f"logo{ext.lower()}"
                            if not os.path.exists(os.path.join(dest_movie_dir_outbox, logo_target)):
                                shutil.copy(os.path.join(dest_movie_dir_outbox, f), os.path.join(dest_movie_dir_outbox, logo_target))
                            try:
                                os.remove(os.path.join(dest_movie_dir_outbox, f))
                            except Exception as e:
                                log_message(f"⚠️ Logo-Duplikat konnte nicht entfernt werden: {f} ({e})")
                        elif f_lower.startswith(base_movie.lower() + "-banner"):
                            _, ext = os.path.splitext(f)
                            banner_target = f"banner{ext.lower()}"
                            if not os.path.exists(os.path.join(dest_movie_dir_outbox, banner_target)):
                                shutil.copy(os.path.join(dest_movie_dir_outbox, f), os.path.join(dest_movie_dir_outbox, banner_target))
                            try:
                                os.remove(os.path.join(dest_movie_dir_outbox, f))
                            except Exception as e:
                                log_message(f"⚠️ Banner-Duplikat konnte nicht entfernt werden: {f} ({e})")

                    # Open output directory in Finder
                    if settings.get("open_outbox_finder") and not is_job_cancelled(task_id):
                        open_folder_in_finder(dest_movie_dir_outbox)
                except JobCancelledError:
                    raise
                except Exception as e:
                    log_message(f"Fehler beim Verschieben in Output-Ordner: {e}")
                    if not video_moved:
                        raise
                finally:
                    if video_moved and os.path.isfile(outbox_movie_video_path):
                        manifest[video_file] = dict(confirmed_movie_entry)
                    else:
                        manifest.pop(video_file, None)
                    if task_id:
                        commit_job_manifest(task_id, manifest)

                wait_if_paused_or_cancelled(task_id)

                # Queue copies for each enabled target
                _queue_movie_targets_for_file(file_idx, dest_movie_dir_outbox, final_filename, clean_movie_name)

                update_global_job_progress()

            _mark_convert_step_done(task_id)
        finally:
            # Send Sentinel and join
            transfer_queue.put(None)
            transfer_thread.join()

        for err in transfer_errors:
            if isinstance(err, JobCancelledError):
                raise err
        check_cancelled(task_id)

        _mark_remaining_steps_done(task_id)

        _finalize_job(params, job_size_gb, transfer_errors, current_dir, inbox_root, log_message)

    elif media_type in ["youtube", "youtube_merge"]:
        task_id = params.get("task_id")
        url = params.get("yt_url")
        format_opt = params.get("yt_format", "best")
        embed_thumb = params.get("yt_embed_thumbnail", False)
        subs = params.get("yt_subtitles", [])

        split_chapters = params.get("split_chapters", False)
        open_losslesscut = params.get("open_losslesscut", False)
        trim_start = params.get("trim_start", "")
        trim_end = params.get("trim_end", "")

        metadata_mode = params.get("metadata_mode", "youtube")
        movie_id = params.get("movie_id")
        movie_name = params.get("movie_name")
        show_id = params.get("show_id")
        show_name = params.get("show_name") if params.get("show_name") else ""
        season = params.get("season")
        provider = params.get("provider")

        nas_show_folder = params.get("nas_show_folder")
        nas_serien = destination if destination else f"{nas_root}/Serien"
        rel_dest = os.path.relpath(nas_serien, nas_root)
        outbox_serien = os.path.join(outbox_root, rel_dest)

        from gui.core.series_helper import resolve_series_folder_name
        clean_show_name = resolve_series_folder_name(
            destination=nas_serien,
            outbox_root=outbox_serien,
            provider=provider,
            show_id=show_id,
            show_name=show_name,
            nas_show_folder=nas_show_folder,
            log_reason=True
        ) if show_name else ""

        copy_to_nas = params.get("copy_to_nas", False)

        settings = load_settings()
        inbox_root = settings.get("inbox_dir", "")
        nas_root = settings.get("nas_root", "")
        if not inbox_root:
            raise RuntimeError("Inbox-Verzeichnis ist nicht konfiguriert.")

        # Temp dir inside Downloads/Medien Input/.temp_yt_<task_id>
        temp_dir = os.path.join(inbox_root, f".temp_yt_{task_id}")
        os.makedirs(temp_dir, exist_ok=True)

        # Setup task state
        task_info = {
            "state": "downloading",
            "temp_dir": temp_dir,
            "params": params,
            "event": threading.Event(),
            "mapping_event": threading.Event(),
            "mapping": None
        }
        register_job_wait_event(task_id, task_info["event"])
        register_job_wait_event(task_id, task_info["mapping_event"])
        with active_yt_tasks_lock:
            active_yt_tasks[task_id] = task_info

        from gui.core.jobs import get_job, update_job
        job = get_job(task_id) if task_id else None
        pipeline = job.get("pipeline", {}) if job else {}
        manifest = job.get("manifest", {}) if job else {}

        is_metadata_done = pipeline.get("metadata", {}).get("status") == "done"
        convert_status = pipeline.get("convert", {}).get("status")
        mapping = {}
        should_bypass = False
        if is_metadata_done and manifest and convert_status in ("done", "skipped"):
            # Verify that all files described in the manifest actually exist in the outbox
            manifest_files_ok = True
            for filename, entry in manifest.items():
                if not is_confirmed_manifest_entry(entry):
                    manifest_files_ok = False
                    break
                target_filename = entry.get("target_filename")
                dest_dir_outbox = entry.get("dest_dir_outbox")
                if not target_filename or not dest_dir_outbox:
                    manifest_files_ok = False
                    break
                target_path = os.path.join(dest_dir_outbox, target_filename)
                conv_path = os.path.join(dest_dir_outbox, os.path.splitext(target_filename)[0] + ".mkv")
                if not os.path.exists(target_path) and not os.path.exists(conv_path):
                    manifest_files_ok = False
                    break
            if manifest_files_ok:
                should_bypass = True

        if not should_bypass:
            update_task_pipeline_status(task_id, "metadata", "running", 0)

        log_message(f"=== STARTE YOUTUBE DOWNLOAD PIPELINE FUER TASK {task_id} ===")
        log_message(f"Ziel-Temp-Ordner: {temp_dir}")

        try:
            if should_bypass:
                log_message("Pragmatischer Step-Retry: Download und Postprocessing bereits erledigt. Rekonstruiere aus Manifest.")
                downloaded_files = sorted(list(manifest.keys()))
            elif media_type == "youtube":
                # Build yt-dlp command
                cmd = ["yt-dlp", "--newline", "-P", temp_dir]

                # Format selection
                if format_opt == "audio":
                    cmd.extend(["-f", "ba", "-x", "--audio-format", "mp3"])
                elif format_opt == "best":
                    cmd.extend(["-f", "bv*+ba/b"])
                elif "_h264" in format_opt:
                    h_val = format_opt.split("p_")[0]
                    cmd.extend(["-f", f"bestvideo[height<={h_val}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<={h_val}]+bestaudio/best"])
                elif "_vp9" in format_opt:
                    h_val = format_opt.split("p_")[0]
                    cmd.extend(["-f", f"bestvideo[height<={h_val}][vcodec^=vp09]+bestaudio/bestvideo[height<={h_val}][vcodec^=vp9]+bestaudio/bestvideo[height<={h_val}]+bestaudio/best"])
                elif "_av1" in format_opt:
                    h_val = format_opt.split("p_")[0]
                    cmd.extend(["-f", f"bestvideo[height<={h_val}][vcodec^=av01]+bestaudio/bestvideo[height<={h_val}]+bestaudio/best"])
                elif format_opt.endswith("p"):
                    h_val = format_opt[:-1]
                    cmd.extend(["-f", f"bestvideo[height<={h_val}]+bestaudio/best"])
                else:
                    cmd.extend(["-f", "bv*+ba/b"])

                # Thumbnail embedding (native yt-dlp, if not splitting chapters or doing LosslessCut where it might strip metadata)
                if embed_thumb and not (split_chapters or open_losslesscut):
                    cmd.append("--embed-thumbnail")

                # Subtitles
                if subs:
                    cmd.extend(["--write-subs", "--embed-subs"])
                    lang_str = ",".join(subs)
                    cmd.extend(["--sub-langs", lang_str])

                # Trimming / Chapter splitting
                if split_chapters:
                    cmd.extend(["--split-chapters", "--force-keyframes-at-cuts"])
                elif trim_start or trim_end:
                    t_start = trim_start if trim_start else "00:00:00"
                    t_end = trim_end if trim_end else "*inf"
                    cmd.extend(["--download-sections", f"*{t_start}-{t_end}"])

                if get_runtime_capabilities().get("runtime") != "docker":
                    cmd.extend(["--cookies-from-browser", "chrome"])
                cmd.append(url)

                log_message(f"Fuehre aus: {' '.join(cmd)}")
                success = run_ytdlp_with_progress(cmd, task_id=task_id, log_queue=log_queue)

                # If fail, retry without cookies
                if not success:
                    log_message("Download mit Cookies fehlgeschlagen. Versuche ohne Cookies...")
                    cmd_fallback = [x for x in cmd if x != "chrome" and x != "--cookies-from-browser"]
                    success = run_ytdlp_with_progress(cmd_fallback, task_id=task_id, log_queue=log_queue)

                if not success:
                    raise RuntimeError("Download vollständig fehlgeschlagen.")

                log_message("Download erfolgreich beendet.")
                downloaded_files = [f for f in os.listdir(temp_dir) if f.lower().endswith(('.mp4', '.mkv', '.avi', '.webm', '.mov', '.mp3', '.m4a')) and not f.startswith(".")]

                update_task_pipeline_status(task_id, "metadata", "done", 100)

                # Mark convert as skipped if we don't do any post-processing split/cut
                if not (split_chapters or trim_start or trim_end or open_losslesscut):
                    update_task_pipeline_status(task_id, "convert", "skipped")

            else: # youtube_merge
                urls = params.get("yt_urls", [])
                final_title = params.get("title", "Merged Video")
                subscription_id = params.get("subscription_id")
                video_ids_to_remove = params.get("video_ids_to_remove", [])
                num_urls = len(urls)

                log_message(f"=== STARTE YOUTUBE MERGE PIPELINE FUER TASK {task_id} ===")

                # Download parts sequentially
                for idx, part_url in enumerate(urls, 1):
                    wait_if_paused_or_cancelled(task_id)
                    if task_id:
                        update_job(
                            task_id,
                            progress=int(((idx - 1) / num_urls) * 90),
                            message=f"Lade Teil {idx} von {num_urls}...",
                        )

                    format_opt = params.get("yt_format", "best")
                    part_output = f"part_{idx:02d}.%(ext)s"
                    cmd = ["yt-dlp", "-P", temp_dir, "--output", part_output, "--merge-output-format", "mkv", "--remux-video", "mkv"]

                    if format_opt == "audio":
                        cmd.extend(["-f", "ba", "-x", "--audio-format", "mp3"])
                    elif format_opt == "best":
                        cmd.extend(["-f", "bv*+ba/b"])
                    elif "_h264" in format_opt:
                        h_val = format_opt.split("p_")[0]
                        cmd.extend(["-f", f"bestvideo[height<={h_val}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<={h_val}]+bestaudio/best"])
                    elif "_vp9" in format_opt:
                        h_val = format_opt.split("p_")[0]
                        cmd.extend(["-f", f"bestvideo[height<={h_val}][vcodec^=vp09]+bestaudio/bestvideo[height<={h_val}][vcodec^=vp9]+bestaudio/bestvideo[height<={h_val}]+bestaudio/best"])
                    elif "_av1" in format_opt:
                        h_val = format_opt.split("p_")[0]
                        cmd.extend(["-f", f"bestvideo[height<={h_val}][vcodec^=av01]+bestaudio/bestvideo[height<={h_val}]+bestaudio/best"])
                    elif format_opt.endswith("p"):
                        h_val = format_opt[:-1]
                        cmd.extend(["-f", f"bestvideo[height<={h_val}]+bestaudio/best"])
                    else:
                        cmd.extend(["-f", "bv*+ba/b"])

                    if get_runtime_capabilities().get("runtime") != "docker":
                        cmd.extend(["--cookies-from-browser", "chrome", part_url])
                    else:
                        cmd.extend([part_url])

                    log_message(f"Lade Teil {idx}/{num_urls}: {' '.join(cmd)}")
                    success = run_ytdlp_with_progress(cmd, task_id=None, log_queue=log_queue)
                    if not success:
                        cmd_fallback = [x for x in cmd if x != "chrome" and x != "--cookies-from-browser"]
                        success = run_ytdlp_with_progress(cmd_fallback, task_id=None, log_queue=log_queue)
                    if not success:
                        raise RuntimeError(f"Download von Teil {idx} ({part_url}) fehlgeschlagen.")

                files = sorted([f for f in os.listdir(temp_dir) if f.startswith("part_") and f.lower().endswith(".mkv")])
                if not files:
                    raise RuntimeError("Keine heruntergeladenen Teile gefunden.")

                final_name = f"{sanitize_filename(final_title)}.mkv"
                final_path = os.path.join(temp_dir, final_name)

                if len(files) < 2:
                    log_message("Nur ein Teil heruntergeladen. Überspringe FFmpeg-Concat.")
                    os.rename(os.path.join(temp_dir, files[0]), final_path)
                else:
                    wait_if_paused_or_cancelled(task_id)
                    if task_id:
                        update_job(task_id, progress=90, message="Füge Teile zusammen (FFmpeg)...")

                    update_task_pipeline_status(task_id, "metadata", "done", 100)
                    update_task_pipeline_status(task_id, "convert", "running", 0)

                    inputs_txt_path = os.path.join(temp_dir, "inputs.txt")
                    with open(inputs_txt_path, "w", encoding="utf-8") as f_inputs:
                        for f in files:
                            f_inputs.write(f"file '{f}'\n")

                    ffmpeg_cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", inputs_txt_path, "-c", "copy", final_path]
                    log_message(f"Führe FFmpeg aus: {' '.join(ffmpeg_cmd)}")
                    ffmpeg_res = _run_cancellable_subproc(ffmpeg_cmd, task_id=task_id, capture_output=True, text=True)
                    if ffmpeg_res.returncode != 0:
                        raise RuntimeError(f"FFmpeg-Zusammenfügen fehlgeschlagen: {ffmpeg_res.stderr}")

                    log_message("FFmpeg-Zusammenfügen erfolgreich.")
                    update_task_pipeline_status(task_id, "convert", "done", 100)

                    # Cleanup downloaded parts
                    for f in files:
                        try:
                            os.remove(os.path.join(temp_dir, f))
                        except Exception as e:
                            log_message(f"  ❌ Fehler beim Löschen von Teil {f}: {e}")
                    try:
                        os.remove(inputs_txt_path)
                    except Exception as e:
                        log_message(f"  ❌ Fehler beim Löschen von inputs.txt: {e}")

                downloaded_files = [final_name]

            if not should_bypass:
                # If LosslessCut is checked and we have video files
                if open_losslesscut and downloaded_files:
                    primary_file = downloaded_files[0]
                    primary_filepath = os.path.join(temp_dir, primary_file)

                    lossless_path = "/Applications/LosslessCut.app"
                    if os.path.exists(lossless_path):
                        log_message(f"🎬 Oeffne {primary_file} in LosslessCut...")
                        update_task_pipeline_status(task_id, "convert", "running", 50)
                        subprocess.run(["open", "-a", "LosslessCut", primary_filepath])

                        # Update state and wait for GUI event
                        task_info["state"] = "waiting_for_cut"
                        log_message("⏳ Warte darauf, dass der Nutzer den Schnitt in LosslessCut fertigstellt...")
                        task_info["event"].wait()
                        wait_if_paused_or_cancelled(task_id)

                        log_message("Schnitt als abgeschlossen markiert. Scanne nach exportierten Dateien...")
                        time.sleep(1)

                        all_videos = [f for f in os.listdir(temp_dir) if f.lower().endswith(('.mp4', '.mkv', '.avi', '.webm', '.mov')) and not f.startswith(".")]
                        cut_files = [f for f in all_videos if f != primary_file]

                        if cut_files:
                            log_message(f"Schnittdateien gefunden: {', '.join(cut_files)}")
                            try:
                                trash.send_to_trash(primary_filepath)
                                log_message("Ungeschnittene Originaldatei in Quarantäne verschoben.")
                            except JobCancelledError:
                                raise
                            except Exception as e:
                                log_message(f"Fehler beim In-Quarantäne-Verschieben des Originals: {e}")
                            downloaded_files = cut_files
                        else:
                            log_message("Keine Schnittdateien gefunden. Verwende Originaldatei.")
                            downloaded_files = [primary_file]
                        update_task_pipeline_status(task_id, "convert", "done", 100)
                    else:
                        log_message("⚠️ LosslessCut.app nicht unter /Applications gefunden. Ueberspringe...")

                # Refresh downloaded files list
                downloaded_files = sorted([f for f in os.listdir(temp_dir) if f.lower().endswith(('.mp4', '.mkv', '.avi', '.webm', '.mov', '.mp3', '.m4a')) and not f.startswith(".")])

                if not downloaded_files:
                    raise RuntimeError("Keine verarbeitbaren Videodateien gefunden.")

                # TMDB/TVDB Season/Episodes Mapping for Series Mode
                mapping = {}
                if metadata_mode == "tv" and show_id and len(downloaded_files) > 1:
                    task_info["state"] = "waiting_for_mapping"
                    log_message("⏳ Warte auf Zuweisung der Video-Kapitel/Segmente im Web-Interface...")
                    update_task_pipeline_status(task_id, "metadata", "running", 90)
                    task_info["mapping_event"].wait()
                    wait_if_paused_or_cancelled(task_id)

                    mapping = task_info.get("mapping", {})
                    log_message(f"Zuweisungen erhalten: {mapping}")

                # If embed_thumbnail was requested and we had splits/cuts, embed thumbnail now
                if embed_thumb:
                    wait_if_paused_or_cancelled(task_id)
                    log_message("🖼️ Thumbnail wird heruntergeladen und eingebettet...")
                    thumb_tmp = os.path.join(temp_dir, ".thumbnail_tmp")
                    thumb_jpg = os.path.join(temp_dir, ".thumbnail_tmp.jpg")
                    if os.path.exists(thumb_jpg):
                        os.remove(thumb_jpg)

                    thumb_dl_cmd = ["yt-dlp", "--write-thumbnail", "--skip-download", "--convert-thumbnails", "jpg", "-o", thumb_tmp, url]
                    _run_cancellable_subproc(thumb_dl_cmd, task_id=task_id, capture_output=True)

                    if os.path.exists(thumb_jpg):
                        for f in downloaded_files:
                            if f.lower().endswith(('.mp4', '.mkv')):
                                filepath = os.path.join(temp_dir, f)
                                temp_thumb_file = os.path.join(temp_dir, f"thumb_{f}")
                                ff_thumb_cmd = [
                                    "ffmpeg", "-y", "-i", filepath, "-i", thumb_jpg,
                                    "-map", "0", "-map", "1", "-c", "copy",
                                    "-disposition:v:1", "attached_pic", temp_thumb_file
                                ]
                                try:
                                    ff_proc = _run_cancellable_subproc(ff_thumb_cmd, task_id=task_id, capture_output=True)
                                except JobCancelledError:
                                    if os.path.exists(temp_thumb_file):
                                        try:
                                            os.remove(temp_thumb_file)
                                        except OSError:
                                            pass
                                    raise
                                if ff_proc.returncode == 0 and os.path.exists(temp_thumb_file):
                                    os.replace(temp_thumb_file, filepath)
                                    log_message(f"  ✅ Thumbnail in {f} eingebettet.")
                                else:
                                    if os.path.exists(temp_thumb_file):
                                        os.remove(temp_thumb_file)
                                    log_message(f"  ❌ Einbetten in {f} fehlgeschlagen.")
                        os.remove(thumb_jpg)
                    else:
                        log_message("  ❌ Thumbnail konnte nicht geladen werden.")

                # NFO & Renaming
                # Generate tvshow.nfo in Series mode
                if metadata_mode == "tv" and show_id and provider:
                    try:
                        mw_metadata.generate_tvshow_nfo(provider, show_id, temp_dir)
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"Fehler bei tvshow.nfo: {e}")

            # Determine local outbox equivalent
            if destination:
                if destination.startswith(nas_root):
                    rel_dest = os.path.relpath(destination, nas_root)
                    outbox_dest = os.path.join(outbox_root, rel_dest)
                else:
                    outbox_dest = os.path.join(outbox_root, os.path.basename(destination))
            else:
                outbox_dest = outbox_root

            all_transfers_successful = True
            for idx, filename in enumerate(downloaded_files):
                wait_if_paused_or_cancelled(task_id)
                entry = manifest.get(filename, {})
                target_filename = entry.get("target_filename", filename)
                dest_dir_outbox = entry.get("dest_dir_outbox")
                clean_base = entry.get("clean_title", os.path.splitext(filename)[0])

                transfer_successful = False
                if should_bypass and dest_dir_outbox:
                    target_path = os.path.join(dest_dir_outbox, target_filename)
                    conv_path = os.path.join(dest_dir_outbox, os.path.splitext(target_filename)[0] + ".mkv")
                    if os.path.exists(target_path):
                        log_message(f"Bypassing processing for {target_filename} as it already exists in outbox.")
                        transfer_successful = True
                    elif os.path.exists(conv_path):
                        target_filename = os.path.splitext(target_filename)[0] + ".mkv"
                        log_message(f"Bypassing processing for {target_filename} (converted version) as it already exists in outbox.")
                        transfer_successful = True

                if transfer_successful:
                    # Do nothing
                    pass
                else:
                    filepath = os.path.join(temp_dir, filename)
                    ext = os.path.splitext(filename)[1].lower()
                    target_filename = filename
                    clean_base = os.path.splitext(filename)[0]

                    if metadata_mode == "movie" and movie_id:
                        clean_movie_name = limit_filename_length(sanitize_filename(movie_name))
                        target_filename = f"{clean_movie_name}{ext}"
                        os.rename(filepath, os.path.join(temp_dir, target_filename))
                        filepath = os.path.join(temp_dir, target_filename)
                        clean_base = clean_movie_name

                        log_message(f"Generiere Film-NFO für {target_filename}...")
                        if provider == "ofdb":
                            mw_metadata.generate_ofdb_nfo(movie_id, temp_dir, clean_base)
                        else:
                            mw_metadata.generate_movie_nfo(movie_id, temp_dir, clean_base)

                    elif metadata_mode == "tv" and show_id:
                        ep_num = mapping.get(filename)
                        if not ep_num and len(downloaded_files) == 1:
                            ep_num = params.get("episode")

                        if ep_num:
                            ep_title = ""
                            try:
                                if provider == "tvdb":
                                    eps = mw_metadata.fetch_tvdb(show_id, season, "deu")
                                else:
                                    lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
                                    eps = mw_metadata.fetch_tmdb_tv(show_id, season, lang)
                                ep_data = eps.get(str(ep_num), {})
                                if isinstance(ep_data, dict):
                                    ep_title = ep_data.get("title", "")
                                else:
                                    ep_title = str(ep_data)
                            except JobCancelledError:
                                raise
                            except Exception as e:
                                log_message(f"⚠️ Episodentitel für S{season}E{ep_num} konnte nicht abgerufen werden: {e}")

                            ep_title = sanitize_filename(ep_title)
                            season_str = f"S{int(season):02d}"
                            ep_str = f"E{int(ep_num):02d}"

                            clean_show_title = f"{clean_show_name} - {season_str}{ep_str}"
                            if ep_title:
                                clean_show_title += f" - {ep_title}"
                            clean_show_title = limit_filename_length(clean_show_title)

                            target_filename = f"{clean_show_title}{ext}"
                            os.rename(filepath, os.path.join(temp_dir, target_filename))
                            filepath = os.path.join(temp_dir, target_filename)
                            clean_base = clean_show_title

                            log_message(f"Generiere Episoden-NFO für {ep_str} ({target_filename})...")
                            mw_metadata.generate_episode_nfo(provider, show_id, season, ep_num, temp_dir, clean_base)

                    else:
                        # YouTube Mode (Allgemein)
                        log_message(f"Generiere standardmäßige YouTube-NFO für {filename}...")
                        nfo_path = os.path.join(temp_dir, f"{clean_base}.nfo")
                        yt_title = params.get("yt_title", clean_base)
                        yt_uploader = params.get("yt_uploader", "YouTube")
                        yt_description = params.get("yt_description", "")

                        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                        xml += '<movie>\n  <lockdata>true</lockdata>\n'
                        xml += f"  <title>{yt_title.replace('&', '&amp;')}</title>\n"
                        xml += f"  <plot>{yt_description.replace('&', '&amp;').replace('<', '&lt;')}</plot>\n"
                        xml += f"  <studio>{yt_uploader.replace('&', '&amp;')}</studio>\n"
                        xml += '</movie>\n'

                        try:
                            with open(nfo_path, "w", encoding="utf-8") as nf:
                                nf.write(xml)
                            log_message(f"  ✅ NFO erstellt: {clean_base}.nfo")
                        except JobCancelledError:
                            raise
                        except Exception as e:
                            log_message(f"  ❌ Fehler bei NFO-Erstellung: {e}")

                        # Download YouTube thumbnail as poster.jpg and fanart.jpg
                        yt_thumb_url = params.get("yt_thumbnail")
                        if yt_thumb_url:
                            log_message("🖼️ Lade YouTube-Thumbnail als Poster/Fanart herunter...")
                            try:
                                import urllib.request
                                req = urllib.request.Request(yt_thumb_url, headers={'User-Agent': 'Mozilla/5.0'})
                                with urllib.request.urlopen(req) as response:
                                    thumb_data = response.read()

                                poster_names, backdrop_names = _get_movie_artwork_lists(settings, target_filename)
                                pref_poster = poster_names[0] if poster_names else "poster.jpg"
                                pref_backdrop = backdrop_names[0] if backdrop_names else "fanart.jpg"

                                for filename_artwork in [pref_poster, pref_backdrop]:
                                    art_path = os.path.join(temp_dir, filename_artwork)
                                    with open(art_path, "wb") as f_art:
                                        f_art.write(thumb_data)
                                log_message("  ✅ Poster und Fanart heruntergeladen.")
                            except JobCancelledError:
                                raise
                            except Exception as e:
                                log_message(f"  ❌ Fehler beim Herunterladen des YouTube-Thumbnails: {e}")

                    dest_dir_outbox = outbox_dest
                    if metadata_mode == "tv" and show_id:
                        dest_dir_outbox = os.path.join(outbox_dest, clean_show_name, f"Staffel {int(season)}", clean_base)
                    elif metadata_mode == "movie" and movie_id:
                        dest_dir_outbox = os.path.join(outbox_dest, clean_base)

                    wait_if_paused_or_cancelled(task_id)
                    log_message(f"Verschiebe {target_filename} nach {dest_dir_outbox}...")
                    transfer_successful = False
                    try:
                        os.makedirs(dest_dir_outbox, exist_ok=True)

                        # Move file
                        shutil.move(filepath, os.path.join(dest_dir_outbox, target_filename))
                        # Move accompanying files
                        for f in os.listdir(temp_dir):
                            if f.startswith(clean_base) and f != target_filename:
                                shutil.move(os.path.join(temp_dir, f), os.path.join(dest_dir_outbox, f))

                        # Copy the existing poster/backdrop only to the preferred server-specific name in outbox
                        poster_names, backdrop_names = _get_movie_artwork_lists(settings, target_filename)

                        existing_poster_src = None
                        for p_name in poster_names:
                            p_path = os.path.join(temp_dir, p_name)
                            if os.path.exists(p_path):
                                existing_poster_src = p_path
                                break
                        if existing_poster_src and poster_names:
                            pref_poster_name = poster_names[0]
                            _, src_ext = os.path.splitext(existing_poster_src)
                            pref_base, _ = os.path.splitext(pref_poster_name)
                            target_name = f"{pref_base}{src_ext.lower()}"
                            shutil.copy(existing_poster_src, os.path.join(dest_dir_outbox, target_name))
                            log_message(f"  ✅ Filmplakat kopiert: {target_name}")

                        existing_backdrop_src = None
                        for b_name in backdrop_names:
                            b_path = os.path.join(temp_dir, b_name)
                            if os.path.exists(b_path):
                                existing_backdrop_src = b_path
                                break
                        if existing_backdrop_src and backdrop_names:
                            pref_backdrop_name = backdrop_names[0]
                            _, src_ext = os.path.splitext(existing_backdrop_src)
                            pref_base, _ = os.path.splitext(pref_backdrop_name)
                            target_name = f"{pref_base}{src_ext.lower()}"
                            shutil.copy(existing_backdrop_src, os.path.join(dest_dir_outbox, target_name))
                            log_message(f"  ✅ Hintergrundbild kopiert: {target_name}")

                        log_message(f"  ✅ Erfolgreich in Output-Ordner übertragen: {target_filename}")
                        transfer_successful = True

                        if settings.get("open_outbox_finder"):
                            open_folder_in_finder(dest_dir_outbox)

                        # Persist manifest entry
                        manifest[filename] = {
                            "target_filename": target_filename,
                            "dest_dir_outbox": dest_dir_outbox,
                            "clean_title": clean_base,
                            "season": season if metadata_mode == "tv" else None,
                            "episode": ep_num if (metadata_mode == "tv" and 'ep_num' in locals()) else None
                        }
                        update_job(task_id, manifest=manifest)
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"  ❌ Fehler bei Übertragung in Output-Ordner: {e}")
                        all_transfers_successful = False

                # Copy to targets dynamically
                if destination and transfer_successful:
                    settings = load_settings()
                    nas_target = next((t for t in settings.get("storage_targets", []) if t.get("id") == "nas"), None)
                    nas_root = nas_target.get("root_path", "") if nas_target else settings.get("nas_root", "")

                    rel_sub = ""
                    if nas_root and destination.startswith(nas_root):
                        rel_sub = destination[len(nas_root):]
                    else:
                        rel_sub = os.path.basename(destination)

                    for target in settings.get("storage_targets", []):
                        wait_if_paused_or_cancelled(task_id)
                        t_id = target.get("id")
                        t_type = target.get("type")

                        if pipeline.get(t_id, {}).get("status") == "done":
                            log_message(f"Ziel {target.get('name', t_id)} ist bereits fertig. Überspringe Kopieren.")
                            continue

                        should_copy = False
                        if params.get(f"copy_to_{t_id}") is not None:
                            should_copy = params.get(f"copy_to_{t_id}")
                        elif t_type == "nas" and params.get("copy_to_nas") is not None:
                            should_copy = params.get("copy_to_nas")
                        elif t_type != "nas" and params.get("copy_to_pcloud") is not None:
                            should_copy = params.get("copy_to_pcloud")

                        if should_copy and target.get("enabled", True):
                            if t_type == "nas" or t_id == "nas":
                                # NAS copy
                                update_task_pipeline_status(task_id, t_id, "running", 0)
                                if t_id == "nas":
                                    if not ensure_nas_mounted():
                                        update_task_pipeline_status(task_id, t_id, "error", 0)
                                        raise RuntimeError("NAS konnte nicht gemountet werden. Kopiervorgang abgebrochen.")

                                target_base = resolve_target_destination(target, rel_sub, metadata_mode)
                                dest_dir_target = target_base
                                if metadata_mode == "tv" and show_id:
                                    dest_dir_target = os.path.join(target_base, clean_show_name, f"Staffel {int(season)}", clean_base)
                                elif metadata_mode == "movie" and movie_id:
                                    dest_dir_target = os.path.join(target_base, clean_base)

                                log_message(f"Kopiere von Output auf {target.get('name', t_id)}: {dest_dir_target}...")
                                try:
                                    success = run_rsync_with_progress(os.path.join(dest_dir_outbox, target_filename), os.path.join(dest_dir_target, target_filename), task_id)
                                    if not success:
                                        raise RuntimeError(f"Kopieren auf {target.get('name', t_id)} fehlgeschlagen.")
                                    os.makedirs(dest_dir_target, exist_ok=True)
                                    for f in os.listdir(dest_dir_outbox):
                                        if f.startswith(clean_base) and f != target_filename:
                                            shutil.copy(os.path.join(dest_dir_outbox, f), os.path.join(dest_dir_target, f))
                                    # Copy all server-specific movie artwork variants to target
                                    poster_names, backdrop_names = _get_movie_artwork_lists(settings, target_filename)
                                    for p_name in poster_names:
                                        p_src = os.path.join(dest_dir_outbox, p_name)
                                        if os.path.exists(p_src):
                                            shutil.copy(p_src, os.path.join(dest_dir_target, p_name))
                                    for b_name in backdrop_names:
                                        b_src = os.path.join(dest_dir_outbox, b_name)
                                        if os.path.exists(b_src):
                                            shutil.copy(b_src, os.path.join(dest_dir_target, b_name))
                                    log_message(f"  ✅ Erfolgreich auf {target.get('name', t_id)} kopiert.")
                                    update_task_pipeline_status(task_id, t_id, "done", 100)
                                    if t_id == "nas" and settings.get("open_nas_finder"):
                                        open_folder_in_finder(dest_dir_target)
                                except JobCancelledError:
                                    raise
                                except Exception as e:
                                    log_message(f"  ❌ Fehler bei {target.get('name', t_id)}-Kopie: {e}")
                                    update_task_pipeline_status(task_id, t_id, "error", 0)
                                    all_transfers_successful = False
                            else:
                                # Cloud copy
                                update_task_pipeline_status(task_id, t_id, "running", 0)
                                dest_dir_cloud_outbox = dest_dir_outbox
                                if metadata_mode == "tv" and show_id:
                                    dest_dir_cloud_outbox = os.path.join(outbox_dest, clean_show_name)
                                elif metadata_mode == "movie" and movie_id:
                                    dest_dir_cloud_outbox = os.path.join(outbox_dest, clean_base)

                                target_base = resolve_target_destination(target, rel_sub, metadata_mode)
                                cloud_success = copy_to_cloud_target(
                                    dest_dir_cloud_outbox,
                                    target_base,
                                    target_id=t_id,
                                    task_id=task_id,
                                    explicit_remote_base=explicit_pcloud_base if t_id == "pcloud" else None
                                )
                                if not cloud_success:
                                    update_task_pipeline_status(task_id, t_id, "error", 0)
                                    all_transfers_successful = False
                                else:
                                    update_task_pipeline_status(task_id, t_id, "done", 100)

            # Move show-level files in series mode to outbox
            dest_show_dir_outbox = None
            if metadata_mode == "tv" and show_id and destination:
                dest_show_dir_outbox = os.path.join(outbox_dest, clean_show_name)
                if not should_bypass:
                    try:
                        os.makedirs(dest_show_dir_outbox, exist_ok=True)
                        meta_files = _get_series_meta_files(settings)
                        for f in meta_files:
                            p_src = os.path.join(temp_dir, f)
                            if os.path.exists(p_src):
                                p_dest = os.path.join(dest_show_dir_outbox, f)
                                if os.path.exists(p_dest):
                                    log_message(f"Serien-Metadatei existiert bereits in Output und wird nicht überschrieben: {f}")
                                else:
                                    shutil.move(p_src, p_dest)
                                    log_message(f"Serien-Metadatei verschoben: {f}")
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"Fehler beim Verschieben der Serien-Metadaten in Output: {e}")
                        all_transfers_successful = False

                # Copy show-level files to NAS targets if requested
                settings = load_settings()
                for target in settings.get("storage_targets", []):
                    t_id = target.get("id")
                    t_type = target.get("type")
                    if t_type != "nas" and t_id != "nas":
                        continue

                    if pipeline.get(t_id, {}).get("status") == "done":
                        continue

                    should_copy = False
                    if params.get(f"copy_to_{t_id}") is not None:
                        should_copy = params.get(f"copy_to_{t_id}")
                    elif params.get("copy_to_nas") is not None:
                        should_copy = params.get("copy_to_nas")

                    if should_copy and target.get("enabled", True):
                        target_base = resolve_target_destination(target, rel_sub, "tv")
                        dest_show_dir_target = os.path.join(target_base, clean_show_name)
                        try:
                            os.makedirs(dest_show_dir_target, exist_ok=True)
                            meta_files = _get_series_meta_files(settings)
                            for f in meta_files:
                                p_src = os.path.join(dest_show_dir_outbox, f) if dest_show_dir_outbox else os.path.join(temp_dir, f)
                                if os.path.exists(p_src):
                                    p_dest = os.path.join(dest_show_dir_target, f)
                                    if os.path.exists(p_dest):
                                        log_message(f"Serien-Metadatei existiert bereits auf {target.get('name', t_id)} und wird nicht überschrieben: {f}")
                                        if f == "tvshow.nfo" and provider and show_id:
                                            try:
                                                from gui.core.nfo_helper import update_nfo_mw_data, read_nfo_metadata
                                                outbox_meta = read_nfo_metadata(p_src)
                                                mw = outbox_meta.get("mw_data", {})
                                                final_url = params.get("source_url") or mw.get("source_url")
                                                final_topic = params.get("resolved_topic") or mw.get("resolved_topic")
                                                update_nfo_mw_data(
                                                    p_dest,
                                                    provider=provider,
                                                    show_id=show_id,
                                                    source_url=final_url,
                                                    resolved_topic=final_topic
                                                )
                                                log_message(f"mw_data in {f} auf {target.get('name', t_id)} aktualisiert.")
                                            except JobCancelledError:
                                                raise
                                            except Exception as e:
                                                log_message(f"⚠️ Fehler beim Aktualisieren von mw_data in {f} auf {target.get('name', t_id)}: {e}")
                                    else:
                                        shutil.copy(p_src, p_dest)
                                        log_message(f"Serien-Metadatei auf {target.get('name', t_id)} kopiert: {f}")
                        except JobCancelledError:
                            raise
                        except Exception as e:
                            log_message(f"Fehler beim Kopieren der Serien-Metadaten auf {target.get('name', t_id)}: {e}")
                            all_transfers_successful = False
            # Copy to local folder if requested
            copy_to_local = params.get("copy_to_local", False)
            if copy_to_local and local_destination_path:
                if pipeline.get("local", {}).get("status") == "done":
                    log_message("Kopieren in lokalen Ordner ('local') ist bereits erledigt. Überspringe.")
                else:
                    wait_if_paused_or_cancelled(task_id)
                    update_task_pipeline_status(task_id, "local", "running", 0)
                    try:
                        # Build structured destination path
                        local_dest_dir = local_destination_path
                        if metadata_mode == "tv" and show_id:
                            local_dest_dir = os.path.join(local_destination_path, clean_show_name, f"Staffel {int(season)}", clean_base)
                        elif metadata_mode == "movie" and movie_id:
                            local_dest_dir = os.path.join(local_destination_path, clean_base)
                        else:
                            # General YouTube: use video title as folder name
                            yt_title = sanitize_filename(params.get("yt_title", "YouTube Download"))
                            local_dest_dir = os.path.join(local_destination_path, limit_filename_length(yt_title))

                        log_message(f"Kopiere in lokalen Ordner: {local_dest_dir}...")

                        # Copy video file cooperatively via run_copy_fallback
                        src_video = os.path.join(dest_dir_outbox, target_filename) if transfer_successful else filepath
                        if not run_copy_fallback(src_video, os.path.join(local_dest_dir, target_filename), task_id):
                            raise RuntimeError("Lokales Kopieren der Videodatei fehlgeschlagen.")

                        os.makedirs(local_dest_dir, exist_ok=True)
                        # Copy accompanying files (NFOs, subtitles)
                        source_dir = dest_dir_outbox if transfer_successful else temp_dir
                        for f in os.listdir(source_dir):
                            f_path = os.path.join(source_dir, f)
                            if os.path.isfile(f_path) and f != target_filename:
                                poster_names, backdrop_names = _get_movie_artwork_lists(settings, target_filename)
                                if f.startswith(clean_base) or f in poster_names or f in backdrop_names:
                                    shutil.copy2(f_path, os.path.join(local_dest_dir, f))

                        # Copy show-level files for series
                        if metadata_mode == "tv" and show_id and dest_show_dir_outbox and os.path.isdir(dest_show_dir_outbox):
                            local_show_dir = os.path.join(local_destination_path, clean_show_name)
                            os.makedirs(local_show_dir, exist_ok=True)
                            meta_files = _get_series_meta_files(settings)
                            for f in meta_files:
                                src = os.path.join(dest_show_dir_outbox, f)
                                if os.path.exists(src):
                                    dest_f = os.path.join(local_show_dir, f)
                                    if os.path.exists(dest_f):
                                        log_message(f"Serien-Metadatei existiert bereits im lokalen Zielordner und wird nicht überschrieben: {f}")
                                    else:
                                        shutil.copy2(src, dest_f)

                        log_message(f"  ✅ Erfolgreich in lokalen Ordner kopiert: {local_dest_dir}")
                        update_task_pipeline_status(task_id, "local", "done", 100)

                        # Open local folder if setting is enabled
                        if settings.get("open_outbox_finder"):
                            open_folder_in_finder(local_dest_dir)
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"  ❌ Fehler beim Kopieren in lokalen Ordner: {e}")
                        update_task_pipeline_status(task_id, "local", "error", 0)
                        all_transfers_successful = False

            check_cancelled(task_id)

            # Clean up temp folder OR open it on failure
            if not copy_to_nas or all_transfers_successful:
                try:
                    shutil.rmtree(temp_dir)
                    log_message("Temporärer Ordner bereinigt.")
                except Exception as e:
                    log_message(f"  ❌ Fehler beim Bereinigen des temporären Ordners: {e}")
            else:
                log_message(f"⚠️  Übertragung fehlgeschlagen. Der temporäre Ordner '{temp_dir}' wurde NICHT gelöscht.")
                # Open temp folder in Finder so the user can access files manually
                open_folder_in_finder(temp_dir)

            if not all_transfers_successful:
                update_job(task_id, status="error", message="Übertragung unvollständig oder fehlgeschlagen")
            else:
                if media_type == "youtube_merge":
                    sub_id = params.get("subscription_id")
                    vids_to_remove = params.get("video_ids_to_remove", [])
                    if sub_id and vids_to_remove:
                        try:
                            settings_save = load_settings()
                            for s in settings_save.get("youtube_subscriptions", []):
                                if s.get("id") == sub_id:
                                    pending = s.get("pending_videos", [])
                                    s["pending_videos"] = [v for v in pending if v.get("id") not in vids_to_remove]
                                    downloaded_ids = s.get("downloaded_ids", [])
                                    for vid in vids_to_remove:
                                        if vid not in downloaded_ids:
                                            downloaded_ids.append(vid)
                                    s["downloaded_ids"] = downloaded_ids
                                    save_settings(settings_save)
                                    break
                        except Exception as sub_clean_err:
                            log_message(f"Fehler beim Bereinigen der Freigabeliste nach Merge: {sub_clean_err}")
                update_job(task_id, status="done", progress=100, message="Erfolgreich beendet")

        except JobCancelledError:
            if not should_bypass and os.path.exists(temp_dir):
                shutil.rmtree(temp_dir, ignore_errors=True)
            raise
        except Exception as e:
            log_message(f"❌ Fehler in YouTube-Pipeline: {e}")
            log_message(traceback.format_exc())
            update_job(task_id, status="error", message=f"Fehler: {str(e)}")
        finally:
            with active_yt_tasks_lock:
                active_yt_tasks.pop(task_id, None)
            log_message("=== YOUTUBE PIPELINE BEENDET ===")

    elif media_type == "tool_pull_files":
        log_message(f"=== STARTE DATEIEN HOCHZIEHEN IN: {current_dir} ===")
        moved_count = 0
        for root, dirs, files in os.walk(current_dir):
            if root == current_dir:
                continue
            for f in files:
                wait_if_paused_or_cancelled(task_id)
                src = os.path.join(root, f)
                dst = os.path.join(current_dir, f)
                if not os.path.exists(dst):
                    try:
                        shutil.move(src, dst)
                        log_message(f"Hochgezogen: {f}")
                        moved_count += 1
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        log_message(f"Fehler bei {f}: {e}")
                else:
                    log_message(f"Übersprungen (existiert bereits im Hauptordner): {f}")

        deleted_dirs = 0
        for root, dirs, files in os.walk(current_dir, topdown=False):
            if root == current_dir:
                continue
            if not os.listdir(root):
                try:
                    os.rmdir(root)
                    deleted_dirs += 1
                except Exception as e:
                    log_message(f"⚠️ Leerer Ordner konnte nicht gelöscht werden: {root} ({e})")
        log_message(f"✅ {moved_count} Datei(en) hochgezogen. {deleted_dirs} leere(n) Ordner gelöscht.")

    elif media_type == "tool_batch_convert":
        force_reconvert = params.get("force_reconvert", False)
        log_message(f"=== STARTE BATCH H.265 KONVERTIERUNG IN: {current_dir} ===")
        video_files = [f for f in os.listdir(current_dir) if f.lower().endswith(GROUP_VIDEO_EXTENSIONS) and not f.startswith(".")]
        if not video_files:
            log_message("Keine Videodateien im Ordner gefunden.")
        else:
            for f in video_files:
                wait_if_paused_or_cancelled(task_id)
                filepath = os.path.join(current_dir, f)
                is_hevc = False
                try:
                    probe_cmd = ["ffprobe", "-v", "quiet", "-show_entries", "stream=codec_name", "-select_streams", "v:0", "-of", "csv=p=0", filepath]
                    codec = subprocess.check_output(probe_cmd, text=True).strip()
                    if not force_reconvert and codec in ["hevc", "h265", "vp9", "av1"]:
                        log_message(f"{f} ist bereits {codec.upper()}. Überspringe.")
                        is_hevc = True
                except JobCancelledError:
                    raise
                except Exception as e:
                    log_message(f"⚠️ Codec-Prüfung (ffprobe) fehlgeschlagen für {f}: {e}")

                if not is_hevc:
                    base = os.path.splitext(f)[0]
                    temp_output = os.path.join(current_dir, f"{base}_neu.mkv")
                    conv_success, conv_file = media.execute_video_conversion(
                        target_filepath=filepath,
                        temp_output=temp_output,
                        final_filepath=os.path.join(current_dir, f"{base}.mkv"),
                        quality=quality,
                        content_type=content_type,
                        original_filename=f,
                        delete_original=True,
                        progress_callback=task_id,
                        log_message_fn=log_message,
                        run_ffmpeg_fn=run_ffmpeg_with_progress,
                        send_to_trash_fn=trash.send_to_trash,
                        log_queue=log_queue
                    )
                    if conv_success:
                        log_message(f"Erfolgreich konvertiert: {f}")

    elif media_type == "tool_nfo_agent":
        log_message(f"=== STARTE NFO AGENT IN: {current_dir} ===")

        # 1. Pfad-Gate check für current_dir und das resolved show_dir
        from gui.core.helpers import resolve_series_root, is_path_allowed
        show_dir = resolve_series_root(current_dir)

        if not is_path_allowed(current_dir) or not is_path_allowed(show_dir):
            log_message("❌ [NFO Agent] Access Denied: Pfad ist nicht erlaubt.")
            raise RuntimeError("Access Denied: Pfad ist nicht erlaubt.")

        try:
            nfo_type = params.get("nfo_type", "tvshow")
            provider = params.get("provider")
            overwrite_nfo = params.get("overwrite_nfo", False)
            write_show_nfo = params.get("write_show_nfo", True)
            nfo_overrides = params.get("nfo_overrides") or {}
            nfo_write_mode = params.get("nfo_write_mode", "patch")
            expected_main_fingerprint = params.get("main_nfo_fingerprint")
            has_expected_main_fingerprint = "main_nfo_fingerprint" in params

            if nfo_write_mode not in {"create", "patch", "replace"}:
                raise RuntimeError(f"Ungültiger NFO-Schreibmodus: {nfo_write_mode}")
            from gui.core.nfo_mutation import assert_nfo_fingerprint, patch_nfo_fields

            # Start job status
            from gui.core.jobs import update_job
            update_job(task_id, pipeline_step="metadata", pipeline_status="running", pipeline_progress=10)

            # (path, kind) of every successfully written NFO for the health refresh below
            written_nfo_paths = []

            if nfo_type == "tvshow":
                show_id = params.get("show_id")
                season = params.get("season", 1)
                mappings = params.get("mappings") or {}
                episode_fingerprints = params.get("episode_fingerprints") or {}
                season_nfo_overrides = params.get("season_nfo_overrides") or {}

                # A. Generate show NFO (only if write_show_nfo is True)
                if show_id and provider and write_show_nfo:
                    show_overrides = nfo_overrides.get("show") or {}
                    show_nfo_path = os.path.join(show_dir, "tvshow.nfo")
                    if has_expected_main_fingerprint:
                        assert_nfo_fingerprint(show_nfo_path, expected_main_fingerprint)
                    should_overwrite_show = nfo_write_mode == "replace"
                    existed_show_before = os.path.isfile(show_nfo_path)
                    requires_provider_show = (
                        should_overwrite_show or nfo_write_mode == "create" or not existed_show_before
                    )
                    log_message(f"Prüfe tvshow.nfo in {show_dir} (overwrite: {should_overwrite_show})...")
                    res_show = mw_metadata.generate_tvshow_nfo(
                        provider, show_id, show_dir,
                        nfo_overrides=show_overrides,
                        overwrite=should_overwrite_show
                    )
                    log_message(f"tvshow.nfo Generierungs-Ergebnis: {res_show}")
                    if requires_provider_show:
                        if not isinstance(res_show, dict) or res_show.get("error") or not res_show.get("nfo"):
                            err_detail = (
                                res_show.get("error")
                                if isinstance(res_show, dict) and res_show.get("error")
                                else "tvshow.nfo wurde vom Provider nicht neu erzeugt."
                            )
                            raise RuntimeError(f"tvshow.nfo Fehler: {err_detail}")
                    elif isinstance(res_show, dict) and res_show.get("error"):
                        log_message(
                            f"⚠️ [NFO Agent] Provider-Abruf beim Patch fehlgeschlagen (lokaler Patch läuft weiter): {res_show['error']}"
                        )
                    if not os.path.isfile(show_nfo_path):
                        raise RuntimeError("tvshow.nfo wurde nicht erzeugt.")
                    patch_expected = (
                        expected_main_fingerprint
                        if has_expected_main_fingerprint and nfo_write_mode == "patch"
                        else ...
                    )
                    patch_ok, patch_message = patch_nfo_fields(
                        show_nfo_path,
                        show_overrides,
                        expected_fingerprint=patch_expected,
                    )
                    if not patch_ok:
                        raise RuntimeError(patch_message)
                    log_message(f"tvshow.nfo Feld-Patch: {patch_message}")
                    written_nfo_paths.append((show_nfo_path, "tvshow"))

                update_job(task_id, pipeline_step="metadata", pipeline_status="running", pipeline_progress=30)

                # Existing season.nfo files are optional. When explicitly edited,
                # patch only the selected fields and never create a missing file.
                from gui.core.helpers import is_season_folder_name
                current_real = os.path.realpath(current_dir)
                for relative_path, season_change in season_nfo_overrides.items():
                    normalized_relative = os.path.normpath(str(relative_path or ""))
                    season_nfo_path = os.path.realpath(os.path.join(current_real, normalized_relative))
                    if (
                        os.path.isabs(normalized_relative)
                        or os.path.commonpath([current_real, season_nfo_path]) != current_real
                        or os.path.basename(season_nfo_path).lower() != "season.nfo"
                        or not is_season_folder_name(os.path.basename(os.path.dirname(season_nfo_path)))
                        or not os.path.isfile(season_nfo_path)
                        or not is_path_allowed(season_nfo_path)
                    ):
                        raise RuntimeError(f"Ungültiger season.nfo-Pfad: {relative_path}")
                    expected_fingerprint = season_change.get("fingerprint")
                    assert_nfo_fingerprint(season_nfo_path, expected_fingerprint)
                    patch_ok, patch_message = patch_nfo_fields(
                        season_nfo_path,
                        season_change.get("fields") or {},
                        expected_fingerprint=expected_fingerprint,
                    )
                    if not patch_ok:
                        raise RuntimeError(patch_message)
                    log_message(f"season.nfo Feld-Patch: {patch_message}")
                    written_nfo_paths.append((season_nfo_path, "season"))

                # B. Fetch episodes list from metadata service
                log_message("Rufe Episoden-Metadaten für Mappings ab...")
                episodes = {}
                try:
                    if provider == "tvdb":
                        episodes = mw_metadata.fetch_tvdb(show_id, season, "deu")
                    elif provider == "tmdb_tv":
                        episodes = mw_metadata.fetch_tmdb_tv(show_id, season, "de")
                except Exception as e:
                    log_message(f"⚠️ Fehler beim Abrufen der Episoden-Metadaten: {e}")
                    
                # C. Generate episode NFOs
                mapping_items = list(mappings.items())
                N = len(mapping_items)
                episode_errors = []
                log_message(f"Verarbeite {N} Episoden-Mappings...")
                
                for idx, (filename, ep_num_val) in enumerate(mapping_items):
                    wait_if_paused_or_cancelled(task_id)
                    if not ep_num_val or ep_num_val == "skip":
                        log_message(f"Skip-Auswahl für '{filename}'. NFO wird nicht generiert.")
                        continue
                        
                    ep_title = ""
                    ep_num = 1
                    try:
                        ep_season = int(season)
                    except (ValueError, TypeError):
                        ep_season = 1
                    
                    if isinstance(ep_num_val, dict):
                        try:
                            ep_num = int(ep_num_val.get("episode", 1))
                        except (ValueError, TypeError):
                            ep_num = 1
                        try:
                            ep_season = int(ep_num_val.get("season", season))
                        except (ValueError, TypeError):
                            pass
                        ep_title = ep_num_val.get("title", "")
                        meta_ep = ep_num_val.get("metadata_ep_num")
                        if meta_ep:
                            ep_data = episodes.get(str(meta_ep), {})
                            if isinstance(ep_data, dict):
                                ep_title = ep_data.get("title", ep_title)
                            else:
                                ep_title = str(ep_data) or ep_title
                                
                            match = re.match(r"^S(\d+)E(\d+)$", str(meta_ep), re.IGNORECASE)
                            if match:
                                ep_season = int(match.group(1))
                                ep_num = int(match.group(2))
                    else:
                        ep_data = episodes.get(str(ep_num_val), {})
                        if isinstance(ep_data, dict):
                            ep_title = ep_data.get("title", "")
                        else:
                            ep_title = str(ep_data)
                            
                        match = re.match(r"^S(\d+)E(\d+)$", str(ep_num_val), re.IGNORECASE)
                        if match:
                            ep_season = int(match.group(1))
                            ep_num = int(match.group(2))
                        else:
                            try:
                                ep_num = int(ep_num_val)
                            except (ValueError, TypeError):
                                ep_num = 1
                            
                    ep_title = sanitize_filename(ep_title)
                    filename_base = os.path.splitext(filename)[0]
                    episode_nfo_path = os.path.join(current_dir, f"{filename_base}.nfo")
                    
                    # Generate episode NFO
                    log_message(f"Generiere NFO für '{filename}' (S{ep_season:02d}E{ep_num:02d}: {ep_title})...")
                    try:
                        ep_overrides = nfo_overrides.get("episodes", {}).get(filename, {})
                        if filename in episode_fingerprints:
                            assert_nfo_fingerprint(episode_nfo_path, episode_fingerprints[filename])
                        res_ep = mw_metadata.generate_episode_nfo(
                            provider=provider,
                            show_id=show_id,
                            season=ep_season,
                            episode=ep_num,
                            target_folder=current_dir,
                            filename_base=filename_base,
                            nfo_overrides=ep_overrides,
                            overwrite=overwrite_nfo
                        )
                        log_message(f"Ergebnis für '{filename}': {res_ep}")
                        if not os.path.isfile(episode_nfo_path):
                            raise RuntimeError(f"Episoden-NFO für '{filename}' wurde nicht erzeugt.")
                        episode_patch_expected = (
                            episode_fingerprints[filename]
                            if filename in episode_fingerprints and episode_fingerprints[filename] is not None
                            else ...
                        )
                        patch_ok, patch_message = patch_nfo_fields(
                            episode_nfo_path,
                            ep_overrides,
                            expected_fingerprint=episode_patch_expected,
                        )
                        if not patch_ok:
                            raise RuntimeError(patch_message)
                        log_message(f"Episoden-NFO Feld-Patch für '{filename}': {patch_message}")
                        written_nfo_paths.append((episode_nfo_path, "episode"))
                    except JobCancelledError:
                        raise
                    except Exception as e:
                        episode_error = f"{filename}: {e}"
                        episode_errors.append(episode_error)
                        log_message(f"❌ Fehler bei Episode '{episode_error}'")
                        
                    progress = 30 + int(70 * (idx + 1) / max(1, N))
                    update_job(task_id, pipeline_step="metadata", pipeline_status="running", pipeline_progress=progress)

                if episode_errors:
                    raise RuntimeError(
                        f"{len(episode_errors)} Episoden-NFO(s) konnten nicht sicher aktualisiert werden: "
                        + "; ".join(episode_errors)
                    )
                    
            elif nfo_type == "movie":
                movie_id = params.get("movie_id")
                movie_overrides = nfo_overrides.get("movie") or {}
                
                if movie_id and provider:
                    from gui.core.health import find_primary_nfo
                    nfo_path = find_primary_nfo(current_dir, is_movie=True)
                    target_nfo_path = nfo_path or os.path.join(current_dir, f"{os.path.basename(current_dir)}.nfo")
                    if has_expected_main_fingerprint:
                        assert_nfo_fingerprint(target_nfo_path, expected_main_fingerprint)
                    should_overwrite_movie = nfo_write_mode == "replace"
                    existed_before = os.path.isfile(target_nfo_path)
                    requires_provider_nfo = (
                        should_overwrite_movie or nfo_write_mode == "create" or not existed_before
                    )
                    log_message(f"Prüfe movie NFO (overwrite: {should_overwrite_movie})...")
                    
                    if provider == "ofdb":
                        if nfo_write_mode == "patch" and os.path.isfile(target_nfo_path):
                            res_movie = {"nfo": False, "msg": "Bestehende Film-NFO wird gezielt ergänzt"}
                        else:
                            res_movie = mw_metadata.generate_ofdb_nfo(
                                movie_id,
                                current_dir,
                                os.path.splitext(os.path.basename(target_nfo_path))[0],
                            )
                    else:
                        res_movie = mw_metadata.generate_movie_nfo(
                            movie_id, current_dir, os.path.splitext(os.path.basename(target_nfo_path))[0],
                            nfo_overrides=movie_overrides,
                            overwrite=should_overwrite_movie
                        )
                    log_message(f"Movie NFO Generierungs-Ergebnis: {res_movie}")
                    if requires_provider_nfo:
                        if not isinstance(res_movie, dict) or res_movie.get("error") or not res_movie.get("nfo"):
                            err_detail = (
                                res_movie.get("error")
                                if isinstance(res_movie, dict) and res_movie.get("error")
                                else "Film-NFO wurde vom Provider nicht neu erzeugt."
                            )
                            raise RuntimeError(f"Film-NFO Fehler: {err_detail}")
                    elif isinstance(res_movie, dict) and res_movie.get("error"):
                        log_message(
                            f"⚠️ [NFO Agent] Provider-Abruf beim Patch fehlgeschlagen (lokaler Patch läuft weiter): {res_movie['error']}"
                        )
                    if not os.path.isfile(target_nfo_path):
                        raise RuntimeError("Film-NFO wurde nicht erzeugt.")
                    patch_expected = (
                        expected_main_fingerprint
                        if has_expected_main_fingerprint and nfo_write_mode == "patch"
                        else ...
                    )
                    patch_ok, patch_message = patch_nfo_fields(
                        target_nfo_path,
                        movie_overrides,
                        expected_fingerprint=patch_expected,
                    )
                    if not patch_ok:
                        raise RuntimeError(patch_message)
                    log_message(f"Film-NFO Feld-Patch: {patch_message}")
                    written_nfo_paths.append((target_nfo_path, "movie"))
                else:
                    # A silent no-op would report success without writing anything.
                    raise RuntimeError(
                        "Film-NFO nicht verarbeitet: weder Metadaten-ID noch manuelle Angaben übergeben."
                    )

                update_job(task_id, pipeline_step="metadata", pipeline_status="done", pipeline_progress=100)
                
            # Invalidate the health-scan cache so repaired NFOs drop out of the health check
            # on the next scan. Season findings are cached at the show (parent) level, so we
            # invalidate both the folder itself and its parent.
            try:
                from gui.core.health_cache import HealthCacheManager
                _hc = HealthCacheManager()
                _hc.invalidate_entry(current_dir)
                _hc.invalidate_entry(os.path.dirname(current_dir))
            except Exception as cache_err:
                log_message(f"[NFO Agent] Cache-Invalidierung übersprungen: {cache_err}")

            # Drop resolved findings from the live scan result so the dashboard
            # reflects the repair immediately (same mechanism as the FSK quick fix).
            try:
                from gui.core.health import refresh_issues_after_nfo_write
                for written_path, written_kind in written_nfo_paths:
                    refresh_issues_after_nfo_write(written_path, written_kind)
            except Exception as refresh_err:
                log_message(f"[NFO Agent] Health-Aktualisierung übersprungen: {refresh_err}")

            log_message("✅ NFO Agent erfolgreich abgeschlossen.")
            update_job(task_id, pipeline_step="metadata", pipeline_status="done", pipeline_progress=100)

        except JobCancelledError:
            raise
        except Exception as e:
            log_message(f"❌ NFO Agent Fehler: {e}")
            update_job(task_id, pipeline_step="metadata", pipeline_status="failed", pipeline_progress=100)
            raise e


    elif media_type == "tool_manual_sync":
        cat_id = params.get("category_id")
        open_after = params.get("open_after", False)
        delete_original = params.get("delete_original", False)
        task_id = params.get("task_id")

        settings = load_settings()
        category = next((c for c in settings.get("sync_categories", []) if str(c.get("id")) == str(cat_id)), None)
        if not category:
            raise RuntimeError("Keine gültige Kategorie ausgewählt oder gefunden.")

        log_message(f"=== STARTE MANUELLES SYNC FÜR KATEGORIE: {category.get('name')} ===")
        all_success = True
        any_attempted = False

        for target in settings.get("storage_targets", []):
            wait_if_paused_or_cancelled(task_id)
            t_id = target.get("id")
            if target.get("enabled") is False:
                continue
            if not params.get(f"copy_to_{t_id}", False):
                continue

            any_attempted = True
            log_message(f"Bereite Sync für Ziel '{target.get('name')}' vor...")

            if target.get("type") == "nas" or t_id == "nas":
                if not ensure_nas_mounted():
                    log_message(f"❌ NAS konnte nicht gemountet werden. Kopiervorgang für {target.get('name')} abgebrochen.")
                    all_success = False
                    continue

                # Resolve NAS path
                rel_sub = category.get("targets", {}).get(t_id)
                if not rel_sub and t_id == "nas":
                    rel_sub = category.get("nas_sub", "")

                if not rel_sub:
                    log_message(f"❌ Kein Zielpfad-Mapping konfiguriert für Ziel {target.get('name')}.")
                    all_success = False
                    continue

                root_path = target.get("root_path", "")
                dest = os.path.join(root_path, rel_sub.lstrip('/')) if root_path and not rel_sub.startswith(root_path) else rel_sub

                folder_name = os.path.basename(current_dir.rstrip('/'))
                nas_target = os.path.join(dest, folder_name)

                log_message(f"Kopiere Ordner auf NAS: {nas_target}")
                try:
                    success = run_rsync_with_progress(current_dir, nas_target, task_id)
                    if success:
                        log_message(f"✅ Erfolgreich auf {target.get('name')} synchronisiert.")
                        if open_after:
                            open_folder_in_finder(nas_target)
                    else:
                        log_message(f"❌ Fehler bei Sync für {target.get('name')}.")
                        all_success = False
                except JobCancelledError:
                    raise
                except Exception as e:
                    log_message(f"❌ Ausnahme bei Sync für {target.get('name')}: {e}")
                    all_success = False
            else:
                # Cloud target
                t_sub = category.get("targets", {}).get(t_id)
                if not t_sub and t_id == "pcloud":
                    t_sub = category.get("pcloud_remote", "")

                if not t_sub:
                    log_message(f"❌ Kein Remote-Zielpfad-Mapping konfiguriert für Cloud-Ziel {target.get('name')}.")
                    all_success = False
                    continue

                success = copy_to_cloud_target(
                    current_dir,
                    "",
                    t_id,
                    task_id,
                    explicit_remote_base=t_sub
                )
                if not success:
                    all_success = False

        check_cancelled(task_id)

        if not any_attempted:
            raise RuntimeError("Keine Speicherziele ausgewählt oder Mapping ungültig.")

        if not all_success:
            raise RuntimeError("Fehler bei mindestens einem Synchronisations-Ziel.")

        if delete_original and all_success:
            log_message(f"🗑️ Lösche Originalordner nach erfolgreichem Transfer: {current_dir}")
            try:
                trash.send_to_trash(current_dir)
            except Exception as e:
                log_message(f"⚠️ Konnte Originalordner nicht in Quarantäne verschieben: {e}")

    elif media_type == "tool_pcloud_sync":
        dest = params.get("destination", "")
        if not dest:
            raise RuntimeError("Sync-Ziel (destination) ist nicht konfiguriert.")
        open_after = params.get("open_after", False)
        delete_original = params.get("delete_original", False)
        task_id = params.get("task_id")

        wait_if_paused_or_cancelled(task_id)
        log_message(f"=== STARTE REINEN PCLOUD SYNC FÜR: {dest} ===")
        success = copy_to_pcloud(current_dir, dest, task_id)
        check_cancelled(task_id)

        if success and delete_original:
            log_message(f"🗑️ Lösche Originalordner nach erfolgreichem Transfer: {current_dir}")
            try:
                trash.send_to_trash(current_dir)
            except Exception as e:
                log_message(f"⚠️ Konnte Originalordner nicht in Quarantäne verschieben: {e}")

        if success and open_after:
            pass

    log_message("=== VORGANG BEENDET ===")


def job_queue_worker():
    from gui.core.jobs import (
        JobCancelledError,
        bind_job_context,
        claim_or_skip_dequeued_job,
        cleanup_job_control,
        finalize_cancelled_job,
        finalize_cancelling_job_if_needed,
        get_job,
        is_job_cancelled,
        update_job,
    )
    from gui.core.helpers import close_job_log

    while True:
        job = job_queue.get()
        if job is None:
            job_queue.task_done()
            break
        task_id = job["id"]
        curr_thread = threading.current_thread()
        old_name = curr_thread.name
        curr_thread.name = f"job-{task_id}"
        keep_control = False

        with bind_job_context(task_id) as run_ctx:
            try:
                claimed, keep_control = claim_or_skip_dequeued_job(task_id)
                if not claimed:
                    continue

                latest_job = get_job(task_id)
                params = (
                    latest_job["params"]
                    if latest_job and isinstance(latest_job.get("params"), dict)
                    else copy.deepcopy(job["params"])
                )
                params["task_id"] = task_id
                process_worker(params)

                if is_job_cancelled(task_id):
                    raise JobCancelledError("Vom Benutzer abgebrochen")

                job_state = get_job(task_id)
                if job_state and job_state.get("status") not in ("error", "cancelled", "cancelling"):
                    update_job(task_id, status="done", progress=100, message="Erfolgreich beendet")
            except JobCancelledError:
                log_message(f"⏹️ Job {task_id} wurde vom Benutzer abgebrochen.")
                finalize_cancelled_job(task_id, expected_ctrl=run_ctx.ctrl)
            except Exception as e:
                if is_job_cancelled(task_id):
                    log_message(f"⏹️ Job {task_id} wurde vom Benutzer abgebrochen.")
                    finalize_cancelled_job(task_id, expected_ctrl=run_ctx.ctrl)
                else:
                    log_message(traceback.format_exc())
                    job_state = get_job(task_id)
                    pipeline = None
                    if job_state and "pipeline" in job_state:
                        pipeline = job_state["pipeline"]
                        for step_key, step_info in pipeline.items():
                            if step_info.get("status") in ["running", "pending"]:
                                step_info["status"] = "error"
                                step_info["message"] = "Fehlgeschlagen"
                    update_job(task_id, status="error", message=f"Fehler: {str(e)}", pipeline=pipeline)
                    print(f"Job {task_id} failed: {e}")
                    print(traceback.format_exc())
            finally:
                finalize_cancelling_job_if_needed(task_id, expected_ctrl=run_ctx.ctrl)
                if not keep_control:
                    cleanup_job_control(task_id, expected_ctrl=run_ctx.ctrl)
                curr_thread.name = old_name
                close_job_log(task_id)
                try:
                    from gui.api.project_api import invalidate_inbox_cache
                    invalidate_inbox_cache()
                except Exception as e:
                    log_message(f"⚠️ Inbox-Cache konnte nach Job-Abschluss ({task_id}) nicht invalidiert werden: {e}")
                job_queue.task_done()

_rclone_about_cache = {}
_RCLONE_ABOUT_TTL = 300

_STORAGE_PROBE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "storage_probe.py")
_STORAGE_PROBE_TIMEOUT_SEC = 20
_METRICS_BREAKER_THRESHOLD = 3
_METRICS_BREAKER_PAUSE_SEC = 600


def _run_storage_probe(mode, path, timeout_sec=_STORAGE_PROBE_TIMEOUT_SEC):
    """Runs a storage measurement in a separate, hard-killable process.

    Returns (result_dict_or_None, timed_out). A process — unlike a thread —
    can be SIGKILLed when a stale mount blocks it (Roadmap #16).
    """
    import sys, subprocess, json
    cmd = [sys.executable, _STORAGE_PROBE_PATH, mode, path]
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    except Exception as e:
        log_message(f"⚠️ Speicher-Probe konnte nicht gestartet werden ({mode} für {path}): {e}")
        return None, False
    try:
        out, err = proc.communicate(timeout=timeout_sec)
    except subprocess.TimeoutExpired:
        proc.kill()
        try:
            proc.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            # Probe stuck in uninterruptible sleep (stale mount); SIGKILL takes
            # effect once the blocked syscall returns — do not wait for it.
            pass
        log_message(f"⚠️ Speicher-Probe Timeout nach {timeout_sec}s ({mode} für {path}), Prozess beendet.")
        return None, True
    if proc.returncode != 0:
        detail = (err or "").strip() or f"Exit-Code {proc.returncode}"
        log_message(f"⚠️ Speicher-Probe fehlgeschlagen ({mode} für {path}): {detail}")
        return None, False
    try:
        return json.loads(out), False
    except ValueError as e:
        log_message(f"⚠️ Speicher-Probe lieferte ungültige Ausgabe ({mode} für {path}): {e}")
        return None, False


class _MetricsCircuitBreaker:
    """Pauses a single measurement after repeated timeouts.

    While a target hangs (stale mount), spawning a fresh probe process every
    60s cycle is pointless — after `threshold` consecutive timeouts the
    measurement is skipped for `pause_sec` seconds.
    """

    def __init__(self, threshold=_METRICS_BREAKER_THRESHOLD, pause_sec=_METRICS_BREAKER_PAUSE_SEC):
        self.threshold = threshold
        self.pause_sec = pause_sec
        self._timeout_counts = {}
        self._paused_until = {}

    def allows(self, key):
        import time
        paused_until = self._paused_until.get(key)
        if paused_until is None:
            return True
        if time.time() < paused_until:
            return False
        del self._paused_until[key]
        log_message(f"ℹ️ Speichermessung für '{key}' wird nach Pause wieder versucht.")
        return True

    def record_timeout(self, key):
        import time
        count = self._timeout_counts.get(key, 0) + 1
        self._timeout_counts[key] = count
        if count >= self.threshold:
            self._timeout_counts[key] = 0
            self._paused_until[key] = time.time() + self.pause_sec
            log_message(
                f"⚠️ Speichermessung für '{key}' nach {self.threshold} Timeouts "
                f"für {self.pause_sec // 60} Minuten pausiert."
            )

    def record_result(self, key):
        self._timeout_counts.pop(key, None)


def _measure_folder_size_bytes(path, breaker, key):
    """Folder size via probe process; returns bytes or None (timeout/paused/error)."""
    if not breaker.allows(key):
        return None
    result, timed_out = _run_storage_probe("folder_size", path)
    if timed_out:
        breaker.record_timeout(key)
        return None
    breaker.record_result(key)
    return result.get("bytes") if result else None

def _rclone_about(remote):
    import subprocess, json, time
    now = time.time()
    cached = _rclone_about_cache.get(remote)
    if cached and now - cached[0] < _RCLONE_ABOUT_TTL:
        return cached[1]
    data = None
    try:
        out = subprocess.check_output(["rclone", "about", remote, "--json"], text=True, timeout=20)
        parsed = json.loads(out)
        if parsed.get("total"):
            data = {"total": parsed.get("total"), "used": parsed.get("used"), "free": parsed.get("free")}
    except Exception as e:
        log_message(f"⚠️ rclone about für Remote '{remote}' fehlgeschlagen: {e}")
        data = None
    _rclone_about_cache[remote] = (now, data)
    return data

def _read_target_storage(target, breaker=None):
    info = {
        "name": target.get("name", ""),
        "type": target.get("type", ""),
        "available": False,
        "total": None, "used": None, "free": None, "used_percent": None,
        "path": target.get("root_path", ""),
    }
    remote = (target.get("rclone_remote") or "").strip()
    if remote:
        about = _rclone_about(remote)
        if about and about.get("total"):
            info["available"] = True
            info["path"] = remote
            info["total"] = about["total"]
            info["used"] = about.get("used")
            info["free"] = about.get("free")
            if about["total"] > 0 and about.get("used") is not None:
                info["used_percent"] = round((about["used"] / about["total"]) * 100, 2)
        return info

    root_path = target.get("root_path")
    if root_path:
        # os.path.exists/shutil.disk_usage hang on stale mounts, therefore
        # both run inside the killable probe process (Roadmap #16).
        breaker_key = f"target:{root_path}"
        if breaker is not None and not breaker.allows(breaker_key):
            info["error"] = "Speichermessung pausiert (wiederholte Timeouts)."
            return info
        usage, timed_out = _run_storage_probe("disk_usage", root_path)
        if breaker is not None:
            if timed_out:
                breaker.record_timeout(breaker_key)
            else:
                breaker.record_result(breaker_key)
        if timed_out:
            info["error"] = "Speichermessung Timeout (Mount reagiert nicht)."
        elif usage and usage.get("exists"):
            info["available"] = True
            info["total"] = usage["total"]
            info["free"] = usage["free"]
            if usage["free"] > usage["total"] or usage["used"] < 0:
                info["usage_unreliable"] = True
            else:
                info["used"] = usage["used"]
                info["used_percent"] = round((usage["used"] / usage["total"]) * 100, 2) if usage["total"] > 0 else 0.0
    return info

def system_metrics_worker():
    import time
    from gui.core.utils import load_settings

    # Messungen laufen in killbaren Probe-Prozessen statt Daemon-Threads,
    # damit stale Mounts keine Threads akkumulieren (Roadmap #16).
    breaker = _MetricsCircuitBreaker()

    while SYSTEM_STATUS.get('running', True):
        try:
            settings = load_settings()
            inbox = settings.get("inbox_dir", os.path.expanduser("~/Downloads/Medien Input"))
            outbox = settings.get("outbox_dir", os.path.expanduser("~/Downloads/Medien Output"))

            # 1. Berechne Ordnergrößen (mit 20s Timeout)
            inbox_bytes = _measure_folder_size_bytes(inbox, breaker, "inbox") if inbox else 0
            outbox_bytes = _measure_folder_size_bytes(outbox, breaker, "outbox") if outbox else 0
            with METRICS_LOCK:
                SYSTEM_METRICS['inbox_size_gb'] = round(inbox_bytes / (1024**3), 2) if inbox_bytes is not None else None
                SYSTEM_METRICS['outbox_size_gb'] = round(outbox_bytes / (1024**3), 2) if outbox_bytes is not None else None
                SYSTEM_METRICS['inbox_bytes'] = inbox_bytes
                SYSTEM_METRICS['outbox_bytes'] = outbox_bytes

            # 2. Berechne Speicherplatz (NAS/Cloud) mit 20s Timeout
            targets = [t for t in settings.get("storage_targets", []) if t.get("enabled", True)]
            nas_info = None
            for target in targets:
                candidate = _read_target_storage(target, breaker=breaker)
                if candidate and candidate.get("available"):
                    nas_info = candidate
                    break

            if nas_info is None:
                nas_info = {
                    "name": targets[0]["name"] if targets else "",
                    "type": targets[0].get("type", "") if targets else "",
                    "available": False,
                    "total": None, "used": None, "free": None, "used_percent": None,
                    "path": targets[0].get("root_path", "") if targets else "",
                    "error": "Kein Speicherziel verbunden.",
                }

            with METRICS_LOCK:
                SYSTEM_METRICS['nas_info'] = nas_info
                SYSTEM_METRICS['last_updated'] = time.time()

        except Exception as e:
            print(f"[System Metrics Worker] Fehler: {e}")

        time.sleep(60)
