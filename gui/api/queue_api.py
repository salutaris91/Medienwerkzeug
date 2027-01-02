import os, sys, json, time, shutil, subprocess, urllib, threading, uuid
from flask import Blueprint, request, jsonify, Response, send_from_directory
from gui.core.utils import load_settings, save_settings, clean_show_name, load_show_profile, save_show_profile, load_konv_history
from gui.core.helpers import *
from gui.core.helpers import log_queue
from gui.core.transfers import *
from gui.workers.processor import *
import gui.core.media as media
import gui.mw_metadata as mw_metadata
from gui.core.similar_titles import find_movie_folders_by_id, find_similar_movie_folders_by_name

queue_api = Blueprint('queue_api', __name__)

# Global variables imported from processor
from gui.workers.processor import SYSTEM_STATUS



@queue_api.route('/preview-process', methods=['GET', 'POST'])
@queue_api.route('/preview_process', methods=['GET', 'POST'])
def handle_api_preview_process():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    media_type = params.get("media_type")
    project_name = params.get("project_name", "")
    show_id = params.get("show_id")
    movie_id = params.get("movie_id")
    provider = params.get("provider")
    season = params.get("season")
    mappings = params.get("mappings", {})
    destination = params.get("destination")
    nas_destination_id = params.get("nas_destination_id") or params.get("destination_id")
    pcloud_destination_id = params.get("pcloud_destination_id") or params.get("destination_id")
    nfo_overrides = params.get("nfo_overrides", {})

    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    outbox_root = settings.get("outbox_dir", "")
    nas_root = settings.get("nas_root", "")

    if not inbox_root or not outbox_root:
        return jsonify({"status": "error", "message": "Inbox- oder Output-Verzeichnis ist nicht konfiguriert."}), 400

    destination = params.get("destination")
    # Resolve NAS destination path
    if nas_destination_id:
        if not nas_root:
            return jsonify({"status": "error", "message": "NAS-Root ist nicht konfiguriert."}), 400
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
            destination = os.path.join(nas_root, found_cat.get('nas_sub', '').lstrip("/"))

    # Resolve pCloud destination remote base
    explicit_pcloud_base = None
    if pcloud_destination_id:
        from gui.core.transfers import resolve_category_target_path
        explicit_pcloud_base = resolve_category_target_path(pcloud_destination_id, "pcloud", media_type)

    files_param = params.get("files")
    validated_files = None
    if files_param is not None:
        if media_type != "tv":
            msg = "files[] wird nur für media_type 'tv' unterstützt."
            return jsonify({"status": "error", "error": msg, "message": msg}), 400
        from gui.core.helpers import validate_group_files, find_group_companion_files
        try:
            validated_files = validate_group_files(inbox_root, files_param)
        except ValueError as ve:
            return jsonify({"status": "error", "error": str(ve), "message": str(ve)}), 400

        if mappings:
            files_set = set(validated_files)
            for k in mappings.keys():
                if k not in files_set:
                    msg = f"Ungültiger Mapping-Schlüssel '{k}': Nicht in files[] enthalten."
                    return jsonify({"status": "error", "error": msg, "message": msg}), 400

        is_single_file = False
        current_dir = inbox_root
        companion_files = find_group_companion_files(inbox_root, validated_files)
        all_files = list(validated_files) + companion_files
    else:
        is_single_file = False
        if project_name:
            current_dir = os.path.join(inbox_root, project_name)
            if os.path.isfile(current_dir):
                is_single_file = True
        else:
            current_dir = inbox_root

        if not os.path.exists(current_dir):
            return jsonify({"error": "Ordner existiert nicht."})

        if is_single_file:
            all_files = [os.path.basename(current_dir)]
            current_dir = os.path.dirname(current_dir)
        else:
            all_files = sorted(find_files_recursively(current_dir))
    video_exts = GROUP_VIDEO_EXTENSIONS
    sub_exts = ('.srt', '.vtt', '.ass', '.ssa', '.sub', '.idx')
    from gui.core.artwork_validators import get_all_allowed_metadata_names
    good_meta = tuple(get_all_allowed_metadata_names())

    preview = {
        "renames": [],
        "subs": [],
        "junk": [],
        "destination": ""
    }

    if media_type == "movie":
        movie_name = params.get("movie_name", "Unbekannter Film")
        if movie_name:
            movie_overrides = nfo_overrides.get("movie") if nfo_overrides else None
            override_title = (
                str(movie_overrides.get("title") or "").strip()
                if isinstance(movie_overrides, dict)
                else ""
            )
            has_explicit_bracketed_override = bool(override_title and "[" in override_title)
            movie_name = re.sub(r"\s*\(Mediathek.*?\)", "", movie_name)
            movie_name = re.sub(r"\s*\(Freie Mediathek.*?\)", "", movie_name).strip()
            if not has_explicit_bracketed_override:
                movie_name = re.sub(r"\s*\[[^\[\]]+\](?=\s*(?:\(\d{4}\))?\s*$)", "", movie_name).strip()
            if movie_overrides and movie_overrides.get("year"):
                year = str(movie_overrides.get("year")).strip()
                if year.isdigit() and len(year) == 4:
                    movie_name = re.sub(r"\s*\(\d{4}\)$", "", movie_name).strip()
                    movie_name = f"{movie_name} ({year})"
        # Resolve NAS destination target base using resolve_target_destination
        rel_sub = ""
        if destination:
            if destination.startswith(nas_root):
                rel_sub = destination[len(nas_root):]
            else:
                rel_sub = os.path.basename(destination)
        if not rel_sub:
            rel_sub = "/Filme"

        nas_target = None
        for target in settings.get("storage_targets", []):
            if target.get("type") == "nas":
                nas_target = target
                break

        if nas_target:
            target_base = resolve_target_destination(nas_target, rel_sub, "movie")
        else:
            target_base = destination if destination else os.path.join(nas_root, rel_sub.lstrip("/"))

        clean_movie_name = limit_filename_length(sanitize_filename(movie_name))
        nas_path = os.path.join(target_base, clean_movie_name)
        pcloud_path = f"{explicit_pcloud_base}/{clean_movie_name}" if explicit_pcloud_base else None

        if params.get("copy_to_nas", True):
            dest_str = f"NAS: {nas_path}"
        else:
            dest_str = "NAS: (nicht aktiv)"

        if params.get("copy_to_pcloud", False):
            if pcloud_path:
                dest_str += f"\n☁️ pCloud: {pcloud_path}"
            else:
                dest_str += "\n☁️ pCloud: (Kein Mapping gefunden)"
        else:
            dest_str += "\n☁️ pCloud: (nicht aktiv)"
        preview["destination"] = dest_str

        # Collect video files to identify main film and samples
        video_files_in_proj = []
        rel_inbox_to_local = {}
        for f in all_files:
            ext = os.path.splitext(f)[1].lower()
            if ext in video_exts:
                full_p = os.path.join(current_dir, f)
                try:
                    sz = os.path.getsize(full_p) if os.path.exists(full_p) else 0
                except Exception:
                    sz = 0
                video_files_in_proj.append((f, sz))
                rel_inbox_f = os.path.relpath(full_p, inbox_root).replace('\\', '/')
                rel_inbox_to_local[rel_inbox_f] = f

        # Determine main video and samples
        video_files_in_proj.sort(key=lambda x: x[1], reverse=True)
        main_video = None
        samples = set()

        if video_files_in_proj:
            largest_file, largest_size = video_files_in_proj[0]
            inbox_rel_candidates = [
                (os.path.relpath(os.path.join(current_dir, f), inbox_root).replace('\\', '/'), sz)
                for f, sz in video_files_in_proj
            ]
            detected_sample_rels = find_sample_video_files(inbox_rel_candidates)
            samples = {rel_inbox_to_local[r] for r in detected_sample_rels if r in rel_inbox_to_local}

            # Hauptfilm ist die größte Datei, die kein Sample ist
            non_samples = [f for f, sz in video_files_in_proj if f not in samples]
            if non_samples:
                main_video = non_samples[0]
            else:
                main_video = largest_file
                if main_video in samples:
                    samples.remove(main_video)

            # Alle Videodateien außer dem Hauptfilm werden als Samples gewertet
            for f, sz in video_files_in_proj:
                if f != main_video:
                    samples.add(f)

        resolved_subs = {}
        used_resolved_basenames = set()
        for f in all_files:
            basename = os.path.basename(f)
            ext = os.path.splitext(f)[1].lower()
            rel_f_inbox = os.path.relpath(os.path.join(current_dir, f), inbox_root).replace('\\', '/')
            rel_f_segs = [seg for seg in rel_f_inbox.lower().split('/') if seg and seg != '.']
            rel_f_internal_segs = rel_f_segs[1:-1] if len(rel_f_segs) > 2 else []

            # Check if this file belongs to a sample
            belongs_to_sample = False
            if f == main_video:
                belongs_to_sample = False
            elif f in samples:
                belongs_to_sample = True
            elif samples and ("sample" in basename.lower() or "sample" in rel_f_internal_segs):
                belongs_to_sample = True
            else:
                # Prüfen, ob die Datei zu einem der Sample-Videos gehört (Name match)
                for s_video in samples:
                    s_base = os.path.splitext(os.path.basename(s_video))[0]
                    if basename.startswith(s_base) and f != s_video:
                        belongs_to_sample = True
                        break

            if belongs_to_sample:
                preview["junk"].append(f)
                continue

            if ext in video_exts:
                if f == main_video:
                    target_filename = f"{clean_movie_name}{ext}"
                    preview["renames"].append({"old": f, "new": target_filename})
                else:
                    preview["junk"].append(f)
            elif ext in sub_exts:
                rel_path_no_ext, _ = os.path.splitext(f)
                if rel_path_no_ext in resolved_subs:
                    target_basename = resolved_subs[rel_path_no_ext]
                else:
                    suffix = parse_subtitle_suffix(f)
                    base_candidate = f"{clean_movie_name}{suffix}"
                    candidate = base_candidate
                    counter = 1
                    while candidate in used_resolved_basenames:
                        counter += 1
                        candidate = f"{base_candidate}.{counter}"
                    target_basename = candidate
                    resolved_subs[rel_path_no_ext] = target_basename
                    used_resolved_basenames.add(target_basename)

                target_filename = f"{target_basename}{ext}"
                preview["subs"].append({"old": f, "new": target_filename})
            elif basename.lower() in good_meta:
                preview["subs"].append({"old": f, "new": basename})
            elif ext == '.nfo':
                preview["subs"].append({"old": f, "new": f"{clean_movie_name}.nfo"})
            elif ext in ('.jpg', '.png', '.webp') and 'poster' in basename.lower():
                preview["subs"].append({"old": f, "new": f"{clean_movie_name}-poster{ext}"})
            elif ext in ('.jpg', '.png', '.webp') and ('fanart' in basename.lower() or 'backdrop' in basename.lower()):
                new_sfx = "-fanart" if "fanart" in basename.lower() else "-backdrop"
                preview["subs"].append({"old": f, "new": f"{clean_movie_name}{new_sfx}{ext}"})
            else:
                preview["junk"].append(f)

        # Collide warning for existing movie on NAS (based on planned renames)
        if params.get("copy_to_nas", True) and os.path.exists(nas_path):
            # Check if any renamed file actually collides
            colliding_renames = []
            for r in preview["renames"]:
                target_file_path = os.path.join(nas_path, r["new"])
                if os.path.exists(target_file_path):
                    colliding_renames.append(r)

            if colliding_renames:
                # We have at least one colliding video file. We compare metadata!
                comparison_txt = ""
                for r in colliding_renames:
                    src_full = os.path.join(current_dir, r["old"])
                    dst_full = os.path.join(nas_path, r["new"])

                    src_info = media.get_media_info(src_full)
                    dst_info = media.get_media_info(dst_full)

                    # Helper functions for formatting
                    def fmt_size(sz):
                        if not sz: return "Unbekannt"
                        val = float(sz)
                        for unit in ['B', 'KB', 'MB', 'GB', 'TB']:
                            if val < 1024.0:
                                return f"{val:.2f} {unit}"
                            val /= 1024.0
                        return f"{val:.2f} PB"

                    def fmt_dur(d):
                        if not d: return "Unbekannt"
                        d = int(d)
                        h = d // 3600
                        m = (d % 3600) // 60
                        s = d % 60
                        if h > 0:
                            return f"{h}h {m}m {s}s"
                        return f"{m}m {s}s"

                    def fmt_bitrate(b):
                        if not b: return "Unbekannt"
                        mbps = b / 1_000_000.0
                        if mbps >= 1.0:
                            return f"{mbps:.1f} Mbps"
                        return f"{b / 1000.0:.0f} kbps"

                    def get_quality_desc(info):
                        if not info or not info.get("width") or not info.get("height"):
                            return "Unbekannt"
                        w = info["width"]
                        h = info["height"]
                        codec = info.get("codec", "unbekannt")
                        if w >= 3840 or h >= 2160:
                            res = "4K UHD"
                        elif w >= 1920 or h >= 1080:
                            res = "1080p Full HD"
                        elif w >= 1280 or h >= 720:
                            res = "720p HD"
                        else:
                            res = f"{w}x{h} SD"
                        return f"{res} ({str(codec).upper()})"

                    src_res = f"{src_info.get('width')}x{src_info.get('height')}" if src_info.get('width') else 'Unbekannt'
                    dst_res = f"{dst_info.get('width')}x{dst_info.get('height')}" if dst_info.get('width') else 'Unbekannt'

                    comparison_txt += (
                        f"ACHTUNG: Die Datei '{r['new']}' existiert bereits auf dem NAS im Ordner '{clean_movie_name}' und wird überschrieben!\n\n"
                        f"Vergleich der Videodateien:\n"
                        f"Eigenschaft           | Vorhandene Datei (NAS)              | Neue Datei (Vorschau)\n"
                        f"----------------------+-------------------------------------+-------------------------------------\n"
                        f"Dateiname             | {r['new'][:35]:<35} | {r['old'][:35]:<35}\n"
                        f"Dateigröße            | {fmt_size(dst_info.get('size')):<35} | {fmt_size(src_info.get('size')):<35}\n"
                        f"Auflösung             | {dst_res:<35} | {src_res:<35}\n"
                        f"Video-Codec           | {str(dst_info.get('codec') or 'Unbekannt').upper():<35} | {str(src_info.get('codec') or 'Unbekannt').upper():<35}\n"
                        f"Audio-Codec           | {str(dst_info.get('audio_codec') or 'Unbekannt').upper():<35} | {str(src_info.get('audio_codec') or 'Unbekannt').upper():<35}\n"
                        f"Bitrate               | {fmt_bitrate(dst_info.get('bit_rate')):<35} | {fmt_bitrate(src_info.get('bit_rate')):<35}\n"
                        f"Dauer                 | {fmt_dur(dst_info.get('duration')):<35} | {fmt_dur(src_info.get('duration')):<35}\n"
                        f"Qualitäts-Einschätzung | {get_quality_desc(dst_info):<35} | {get_quality_desc(src_info):<35}\n"
                    )
                preview["warning"] = comparison_txt
            else:
                existing_videos = []
                try:
                    for item in os.listdir(nas_path):
                        if os.path.splitext(item)[1].lower() in video_exts:
                            existing_videos.append(item)
                except Exception:
                    pass
                if existing_videos:
                    preview["warning"] = f"Achtung: Der Film existiert bereits auf dem NAS im Ordner '{clean_movie_name}' mit folgenden Videodateien: {', '.join(existing_videos)}. Diese Dateien werden nicht direkt von der geplanten Aktion überschrieben, könnten aber beeinträchtigt werden."
                else:
                    preview["warning"] = f"Achtung: Der Film-Ordner '{clean_movie_name}' existiert bereits auf dem NAS, enthält aber keine Videodateien. Vorhandene Metadaten könnten überschrieben werden."

        preview["similar_existing"] = {"exact": [], "similar": []}
        try:
            exact_matches = find_movie_folders_by_id(
                category_root=target_base,
                provider=provider,
                movie_id=movie_id,
                exclude_folder=clean_movie_name,
            )
            exclude_for_similar = {clean_movie_name} | {
                m["folder"] for m in exact_matches if isinstance(m, dict) and m.get("folder")
            }
            if len(exact_matches) > 5:
                log_message(
                    f"ℹ️ [Ähnliche Titel] {len(exact_matches)} exakte ID-Treffer gefunden, kappe auf 5."
                )
                exact_matches = exact_matches[:5]

            similar_matches = find_similar_movie_folders_by_name(
                category_root=target_base,
                movie_name=movie_name,
                exclude_folders=exclude_for_similar,
                limit=10,
            )
            preview["similar_existing"] = {
                "exact": exact_matches,
                "similar": similar_matches,
            }
        except Exception as e:
            log_message(f"⚠️ [Ähnliche Titel] Fehler bei der Ähnlichkeitsprüfung: {e}")
            preview["similar_existing"] = {"exact": [], "similar": []}

    elif media_type == "tv":
        total_videos_in_proj = sum(1 for vf in all_files if os.path.splitext(vf)[1].lower() in video_exts)

        def is_subtitle_matching_video(sdir, vid_dir):
            is_nested = False
            if sdir == vid_dir:
                is_nested = True
            elif vid_dir == "":
                is_nested = True
            elif sdir.startswith(vid_dir + os.sep):
                is_nested = True

            if not is_nested:
                return False

            curr = sdir
            while curr != vid_dir:
                videos_in_curr = [vf for vf in all_files if os.path.splitext(vf)[1].lower() in video_exts and os.path.dirname(vf) == curr]
                if videos_in_curr:
                    return False
                if curr == "":
                    break
                curr = os.path.dirname(curr)
            return True

        def is_companion_of_any_video(sf):
            sbasename = os.path.basename(sf)
            sext = os.path.splitext(sf)[1].lower()
            sdir = os.path.dirname(sf)

            for vf in all_files:
                if os.path.splitext(vf)[1].lower() not in video_exts:
                    continue
                if vf == sf:
                    continue
                vbasename = os.path.basename(vf)
                vbase_old = os.path.splitext(vbasename)[0]
                vdir = os.path.dirname(vf)

                # Check name prefix
                if sbasename.startswith(vbase_old):
                    return True

                # Folder-level subtitle heuristics
                if sext in sub_exts:
                    if total_videos_in_proj == 1:
                        return True
                    videos_in_same_dir_as_vf = [x for x in all_files if os.path.splitext(x)[1].lower() in video_exts and os.path.dirname(x) == vdir]
                    if len(videos_in_same_dir_as_vf) == 1:
                        if is_subtitle_matching_video(sdir, vdir):
                            return True
            return False

        show_name = params.get("show_name", "Unknown Show")
        nas_show_folder = params.get("nas_show_folder")
        nas_serien = destination if destination else f"{nas_root}/Serien"
        rel_dest = os.path.relpath(nas_serien, nas_root)
        outbox_serien = os.path.join(outbox_root, rel_dest)

        from gui.core.series_helper import resolve_series_folder_name
        try:
            clean_show_name = resolve_series_folder_name(nas_serien, outbox_serien, provider, show_id, show_name, nas_show_folder=nas_show_folder, log_reason=False)
        except ValueError as ve:
            return jsonify({"status": "error", "error": str(ve), "message": str(ve)}), 400

        nas_serien = destination if destination else f"{nas_root}/Serien"
        dest_show_dir = os.path.join(nas_serien, clean_show_name)

        pcloud_path = f"{explicit_pcloud_base}/{clean_show_name}" if explicit_pcloud_base else None

        episodes = {}
        if provider and show_id:
            try:
                if provider == "tvdb":
                    episodes = mw_metadata.fetch_tvdb(show_id, season, "deu")
                elif provider in ["tmdb_tv", "tmdb_tv_en"]:
                    lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
                    episodes = mw_metadata.fetch_tmdb_tv(show_id, season, lang)
                elif provider == "tvmaze":
                    episodes = mw_metadata.fetch_tvmaze(show_id, season)
                elif provider == "mediathek":
                    episodes = mw_metadata.fetch_mediathek_episodes(show_id)
                elif provider == "fernsehserien":
                    episodes = mw_metadata.get_fernsehserien_episodes(show_id, season)
            except ValueError as ve:
                return jsonify({"status": "error", "error": str(ve), "message": str(ve)}), 400
            except mw_metadata.MetadataProviderUnavailable as e:
                print(f"Provider Error: {e}")
                return jsonify({"error": str(e), "status": "error"}), getattr(e, 'status_code', 503)
            except Exception as e:
                print(f"Error fetching preview episodes: {e}")

        ui_season_val = params.get("ui_season", 1)
        try:
            ui_season_val = int(ui_season_val)
        except (ValueError, TypeError):
            ui_season_val = 1

        clean_titles = []
        for f in all_files:
            basename = os.path.basename(f)
            ext = os.path.splitext(f)[1].lower()

            if ext in video_exts:
                if files_param is not None:
                    ep_num = mappings.get(f)
                else:
                    rel_f = os.path.relpath(f, current_dir)
                    ep_num = mappings.get(rel_f) or mappings.get(f) or mappings.get(basename)
                if ep_num is not None and ep_num != "":
                    if isinstance(ep_num, dict):
                        curr_season = ep_num.get("season", season)
                        curr_ep_num = ep_num.get("episode", 1)
                        meta_ep = ep_num.get("metadata_ep_num")
                        if meta_ep:
                            ep_data = episodes.get(str(meta_ep), {})
                            ep_title = ep_data.get("title", "") if isinstance(ep_data, dict) else str(ep_data)

                            match = re.match(r"^S(\d+)E(\d+)$", str(meta_ep), re.IGNORECASE)
                            if match:
                                if curr_season == "all":
                                    curr_season = int(match.group(1))
                        else:
                            ep_title = ep_num.get("title", "")

                        if curr_season == "all":
                            curr_season = ui_season_val
                    else:
                        ep_data = episodes.get(str(ep_num), {})
                        ep_title = ep_data.get("title", "") if isinstance(ep_data, dict) else str(ep_data)

                        match = re.match(r"^S(\d+)E(\d+)$", str(ep_num), re.IGNORECASE)
                        if match:
                            curr_season = int(match.group(1))
                            curr_ep_num = int(match.group(2))
                        else:
                            curr_season = season
                            if curr_season == "all":
                                curr_season = ui_season_val
                            curr_ep_num = ep_num

                    force_abs = params.get("force_absolute_season_1", False)
                    if force_abs:
                        if isinstance(ep_num, dict):
                            ep_data = ep_num
                        else:
                            ep_data = episodes.get(str(ep_num), {})
                        abs_num = extract_absolute_episode_number(ep_num, ep_data, basename)
                        curr_season = 1
                        curr_ep_num = abs_num

                    ep_title = sanitize_filename(ep_title)
                    ep_title = clean_episode_title_for_filename(clean_show_name, ep_title)

                    try:
                        season_str = f"S{int(curr_season):02d}"
                    except (ValueError, TypeError):
                        season_str = f"S{curr_season}"
                    try:
                        ep_str = f"E{int(curr_ep_num):02d}"
                    except (ValueError, TypeError):
                        ep_str = f"E{curr_ep_num}"

                    clean_title = f"{clean_show_name} - {season_str}{ep_str}"
                    if ep_title: clean_title += f" - {ep_title}"
                    clean_title = limit_filename_length(clean_title)

                    clean_titles.append((curr_season, clean_title))

                    target_filename = f"{clean_title}{ext}"
                    preview["renames"].append({"old": f, "new": target_filename})

                    base_old = os.path.splitext(basename)[0]
                    vid_dir = os.path.dirname(f)

                    videos_in_same_dir = [vf for vf in all_files if os.path.splitext(vf)[1].lower() in video_exts and os.path.dirname(vf) == vid_dir]
                    total_videos_in_proj = sum(1 for vf in all_files if os.path.splitext(vf)[1].lower() in video_exts)

                    matching_subs = []
                    other_companion_files = []
                    for sf in all_files:
                        if sf == f: continue
                        sbasename = os.path.basename(sf)
                        sext = os.path.splitext(sf)[1].lower()
                        sdir = os.path.dirname(sf)

                        is_match = False
                        if sbasename.startswith(base_old):
                            is_match = True
                        elif sext in sub_exts:
                            if total_videos_in_proj == 1:
                                is_match = True
                            elif len(videos_in_same_dir) == 1:
                                if is_subtitle_matching_video(sdir, vid_dir):
                                    is_match = True

                        if is_match:
                            if sext in sub_exts:
                                matching_subs.append(sf)
                            elif sext in ('.nfo', '.jpg', '.png'):
                                if sbasename.startswith(base_old):
                                    other_companion_files.append((sf, sbasename, sext))

                    matching_subs.sort()
                    local_resolved_subs = {}
                    local_used = set()
                    for sf in matching_subs:
                        rel_path_no_ext, sext = os.path.splitext(sf)
                        sext = sext.lower()
                        if rel_path_no_ext in local_resolved_subs:
                            target_basename = local_resolved_subs[rel_path_no_ext]
                        else:
                            suffix = parse_subtitle_suffix(sf)
                            base_candidate = f"{clean_title}{suffix}"
                            candidate = base_candidate
                            counter = 1
                            while candidate in local_used:
                                counter += 1
                                candidate = f"{base_candidate}.{counter}"
                            target_basename = candidate
                            local_resolved_subs[rel_path_no_ext] = target_basename
                            local_used.add(target_basename)

                        preview["subs"].append({"old": sf, "new": f"{target_basename}{sext}"})

                    for sf, sbasename, sext in other_companion_files:
                        if sext == '.nfo':
                            preview["subs"].append({"old": sf, "new": f"{clean_title}.nfo"})
                        elif sext in ('.jpg', '.png'):
                            sbase_no_ext = os.path.splitext(sbasename)[0]
                            suffix_after_base = sbase_no_ext[len(base_old):]
                            if suffix_after_base:
                                preview["subs"].append({"old": sf, "new": f"{clean_title}{suffix_after_base}{sext}"})
                            else:
                                preview["subs"].append({"old": sf, "new": f"{clean_title}{sext}"})
                else:
                    pass
            elif ext in sub_exts:
                if not is_companion_of_any_video(f):
                    preview["junk"].append(f)
            elif basename.lower() in good_meta:
                # Show-level metadata files (tvshow.nfo, poster.jpg, fanart.jpg, season.nfo) — keep as-is
                preview["subs"].append({"old": f, "new": basename})
            elif ext in ('.nfo', '.jpg', '.png', '.webp') and ('poster' in basename.lower() or 'fanart' in basename.lower() or 'backdrop' in basename.lower() or 'banner' in basename.lower() or 'logo' in basename.lower() or 'clearlogo' in basename.lower() or 'thumb' in basename.lower() or 'landscape' in basename.lower()):
                # Standalone poster/fanart/backdrop not matching any video — keep as-is
                preview["subs"].append({"old": f, "new": basename})
            else:
                preview["junk"].append(f)

        sub_olds = [x["old"] for x in preview["subs"]]
        preview["junk"] = [j for j in preview["junk"] if j not in sub_olds and j not in [r["old"] for r in preview["renames"]]]

        if params.get("copy_to_nas", True):
            if clean_titles:
                unique_paths = []
                for s, t in clean_titles:
                    try:
                        s_num = int(s)
                        p = f"{dest_show_dir}/Staffel {s_num}/{t}"
                    except (ValueError, TypeError):
                        p = f"{dest_show_dir}/{s}/{t}"
                    if p not in unique_paths:
                        unique_paths.append(p)
                if len(unique_paths) == 1:
                    dest_str = f"NAS: {unique_paths[0]}"
                else:
                    dest_str = "NAS:\n" + "\n".join(f"• {p}" for p in unique_paths)
            else:
                try:
                    s_num = int(season)
                    dest_str = f"NAS: {dest_show_dir}/Staffel {s_num}/[Episoden-Unterordner]"
                except (ValueError, TypeError):
                    dest_str = f"NAS: {dest_show_dir}/[Staffeln]/[Episoden-Unterordner]"
        else:
            dest_str = "NAS: (nicht aktiv)"

        if params.get("copy_to_pcloud", False):
            if pcloud_path:
                if clean_titles:
                    unique_pcloud_paths = []
                    for s, t in clean_titles:
                        try:
                            s_num = int(s)
                            p = f"{pcloud_path}/Staffel {s_num}/{t}"
                        except (ValueError, TypeError):
                            p = f"{pcloud_path}/{s}/{t}"
                        if p not in unique_pcloud_paths:
                            unique_pcloud_paths.append(p)
                    if len(unique_pcloud_paths) == 1:
                        dest_str += f"\n☁️ pCloud: {unique_pcloud_paths[0]}"
                    else:
                        dest_str += "\n☁️ pCloud:\n" + "\n".join(f"  • {p}" for p in unique_pcloud_paths)
                else:
                    try:
                        s_num = int(season)
                        dest_str += f"\n☁️ pCloud: {pcloud_path}/Staffel {s_num}/[Episoden-Unterordner]"
                    except (ValueError, TypeError):
                        dest_str += f"\n☁️ pCloud: {pcloud_path}/[Staffeln]/[Episoden-Unterordner]"
            else:
                dest_str += "\n☁️ pCloud: (Kein Mapping gefunden)"
        else:
            dest_str += "\n☁️ pCloud: (nicht aktiv)"

        from gui.core.artwork_validators import get_validator
        val = get_validator(settings.get("media_server", "emby") or "emby")
        nas_ex = bool(params.get("copy_to_nas", True) and os.path.isdir(dest_show_dir))
        if nas_ex:
            check_names = ["tvshow.nfo"] + val.get_series_poster_names() + val.get_series_backdrop_names() + val.get_series_logo_names()
            existing_files = [f for f in dict.fromkeys(check_names) if os.path.exists(os.path.join(dest_show_dir, f))]
            if existing_files:
                dest_str += f"\n⚠️ Serie existiert bereits auf NAS mit vorhandenen Metadaten ({', '.join(existing_files)}). Diese Dateien werden nicht überschrieben."
        nfo_ex = bool(nas_ex and os.path.isfile(os.path.join(dest_show_dir, "tvshow.nfo")))
        show_ovr = nfo_overrides.get("show") if isinstance(nfo_overrides, dict) and isinstance(nfo_overrides.get("show"), dict) else {}
        dirty = set(show_ovr.get("dirty_fields") or []) if isinstance(show_ovr.get("dirty_fields"), (list, tuple, set)) else set()
        art_modes = mw_metadata._get_explicit_series_artwork_modes(params.get("artwork_overrides"))
        art_st, any_art = {}, False
        for role, exp in (("poster", val.get_series_poster_names()), ("backdrop", val.get_series_backdrop_names()), ("logo", val.get_series_logo_names())):
            rex = bool(nas_ex and val.has_artwork_file(dest_show_dir, exp))
            any_art = any_art or rex
            m = art_modes.get(role, "auto")
            art_st[role] = ("update" if m in ("url", "upload", "staged", "multi") else "keep") if rex else ("keep" if m in ("none", "keep") else "create")
        preview_mapped_seasons = set()
        if params.get("force_absolute_season_1", False):
            preview_mapped_seasons.add(1)
        else:
            if season and season != "all":
                try:
                    preview_mapped_seasons.add(int(season))
                except (ValueError, TypeError):
                    pass
            for m_val in mappings.values():
                if isinstance(m_val, dict):
                    s = m_val.get("season")
                    if s is not None:
                        try:
                            preview_mapped_seasons.add(int(s))
                        except (ValueError, TypeError):
                            pass
                elif isinstance(m_val, str):
                    match = re.match(r"^S(\d+)", m_val, re.IGNORECASE)
                    if match:
                        preview_mapped_seasons.add(int(match.group(1)))
                elif isinstance(m_val, (int, float)):
                    if season and season != "all":
                        try:
                            preview_mapped_seasons.add(int(season))
                        except (ValueError, TypeError):
                            pass
        if val.supports_season_posters:
            sp_modes = mw_metadata._get_explicit_season_poster_modes(params.get("artwork_overrides"))
            sp_seasons = sorted(set(preview_mapped_seasons) | set(sp_modes.keys()))
            sp_status = {}
            for s_num in sp_seasons:
                s_ex = bool(nas_ex and val.find_existing_artwork_relpath(dest_show_dir, val.get_season_poster_names(s_num)))
                any_art = any_art or s_ex
                m = sp_modes.get(s_num, "auto")
                sp_status[str(s_num)] = ("update" if m in ("url", "upload", "staged") else "keep") if s_ex else ("keep" if m in ("none", "keep") else "create")
            art_st["season_posters"] = sp_status
        preview["series_existing_status"] = {
            "exists_on_nas": bool(nas_ex and (nfo_ex or any_art)),
            "nfo_exists": nfo_ex,
            "fields": {f: ("create" if not nfo_ex else ("update" if f in dirty else "keep")) for f in ("title", "year", "plot", "fsk", "genres")},
            "artwork": art_st,
        }
        preview["destination"] = dest_str

    # Season year warning
    # NAS structure mismatch warning
    if media_type == "tv" and not params.get("force_absolute_season_1", False):
        existing_seasons = []
        show_dirs = []
        if os.path.exists(dest_show_dir):
            show_dirs.append(dest_show_dir)

        # Check outbox as well
        rel_dest = os.path.relpath(nas_serien, nas_root)
        outbox_show_dir = os.path.join(outbox_root, rel_dest, clean_show_name)
        if os.path.exists(outbox_show_dir):
            show_dirs.append(outbox_show_dir)

        for sd in show_dirs:
            try:
                for entry in os.listdir(sd):
                    if os.path.isdir(os.path.join(sd, entry)) and not entry.startswith('.'):
                        match = re.search(r'(?:staffel|season|s)\s*(\d+)', entry, re.IGNORECASE)
                        if match:
                            existing_seasons.append(int(match.group(1)))
                        else:
                            if entry.isdigit():
                                existing_seasons.append(int(entry))
            except Exception as e:
                log_message(f"⚠️ Staffelordner konnten nicht gelistet werden: {sd} ({e})")

        preview_mapped_seasons = set()
        if season and season != "all":
            try:
                preview_mapped_seasons.add(int(season))
            except (ValueError, TypeError):
                pass
        for val in mappings.values():
            if isinstance(val, dict):
                s = val.get("season")
                if s is not None:
                    try:
                        preview_mapped_seasons.add(int(s))
                    except (ValueError, TypeError):
                        pass
            elif isinstance(val, str):
                match = re.match(r"^S(\d+)", val, re.IGNORECASE)
                if match:
                    preview_mapped_seasons.add(int(match.group(1)))
            elif isinstance(val, (int, float)):
                if season and season != "all":
                    try:
                        preview_mapped_seasons.add(int(season))
                    except (ValueError, TypeError):
                        pass

        has_existing_year_seasons = any(s >= 1000 for s in existing_seasons)
        has_existing_standard_seasons = any(0 < s < 1000 for s in existing_seasons)

        has_preview_year_seasons = any(s >= 1000 for s in preview_mapped_seasons)
        has_preview_standard_seasons = any(0 < s < 1000 for s in preview_mapped_seasons)

        if has_existing_year_seasons and has_preview_standard_seasons:
            preview["warning"] = "Abweichung der Nummerierung: Auf dem NAS existieren Jahreszahl-Staffeln (z.B. Staffel 2026), aber die Vorschau ordnet die Episoden Standard-Staffeln (z.B. Staffel 1) zu! Bitte passe die Staffeln in den Episoden-Details an."
        elif has_existing_standard_seasons and has_preview_year_seasons:
            preview["warning"] = "Abweichung der Nummerierung: Auf dem NAS existieren Standard-Staffeln (z.B. Staffel 1), aber die Vorschau ordnet die Episoden Jahreszahl-Staffeln (z.B. Staffel 2026) zu! Bitte passe die Staffeln in den Episoden-Details an."
        # Check for show name mismatch with existing NAS folder (matching show ID)
        if show_id and provider:
            from gui.core.series_helper import find_existing_series_folder_by_id
            nas_match_folder = find_existing_series_folder_by_id(nas_serien, provider, show_id)

            # The default name based on metadata (without ID fallback and without fuzzy matching)
            from gui.core.helpers import clean_series_name_for_fs
            metadata_show_name = limit_filename_length(clean_series_name_for_fs(show_name))

            if nas_match_folder and nas_match_folder != metadata_show_name:
                suppress_mismatch = False
                if isinstance(nas_show_folder, str) and nas_show_folder.strip():
                    norm_override = limit_filename_length(clean_series_name_for_fs(nas_show_folder.strip()))
                    norm_nas_match = limit_filename_length(clean_series_name_for_fs(nas_match_folder.strip()))
                    if norm_override == norm_nas_match or norm_override == metadata_show_name:
                        suppress_mismatch = True

                if not suppress_mismatch:
                    preview["show_name_mismatch"] = {
                        "nas_name": nas_match_folder,
                        "metadata_name": metadata_show_name
                    }

    return jsonify(preview)



def _validate_and_sanitize_process_tags(params: dict, media_type: str) -> None:
    """Validate and deduplicate optional ``tags`` in top-level params and nfo_overrides."""
    from gui.core.persistence import normalize_quick_tags

    nfo_overrides = params.get("nfo_overrides")
    sub_key = "movie" if media_type == "movie" else ("show" if media_type == "tv" else None)
    sub_ovr = nfo_overrides.get(sub_key) if sub_key and isinstance(nfo_overrides, dict) and isinstance(nfo_overrides.get(sub_key), dict) else None

    has_top = "tags" in params and params.get("tags") is not None
    has_ovr = sub_ovr is not None and "tags" in sub_ovr and sub_ovr.get("tags") is not None
    if not has_top and not has_ovr:
        return

    merged: list[str] = []
    if has_top:
        merged.extend(normalize_quick_tags(params.get("tags"), strict=True))
    if has_ovr:
        merged.extend(normalize_quick_tags(sub_ovr.get("tags"), strict=True))
    clean_tags = normalize_quick_tags(merged, strict=True)
    params["tags"] = clean_tags
    if sub_ovr is not None:
        sub_ovr["tags"] = clean_tags


@queue_api.route('/process', methods=['POST'])
def handle_api_process():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args

    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")

    media_type = params.get("media_type", "unknown")
    if media_type in ("youtube", "youtube_merge", "youtube_subscription_check"):
        msg = f"Job-Typ '{media_type}' wird nicht mehr unterstützt (Video-Downloader/YouTube entfernt)."
        return jsonify({"status": "error", "error": msg, "message": msg}), 400

    try:
        _validate_and_sanitize_process_tags(params, media_type)
    except ValueError as ve:
        return jsonify({"status": "error", "error": str(ve), "message": str(ve), "field": "tags"}), 400

    if media_type == "tv" and "nas_show_folder" in params:
        from gui.core.series_helper import validate_nas_show_folder
        nr, dp, did = settings.get("nas_root", ""), params.get("destination"), str(params.get("nas_destination_id") or params.get("destination_id") or "")
        for cat in (settings.get("sync_categories", []) if did and nr else []):
            if cat.get("id") == did or (cat.get("nas_sub") and cat["nas_sub"] in did):
                dp = os.path.join(nr, cat.get("nas_sub", "").lstrip("/"))
                break
        try:
            validate_nas_show_folder(params.get("nas_show_folder"), category_root=dp or (os.path.join(nr, "Serien") if nr else None))
        except ValueError as ve:
            return jsonify({"status": "error", "error": str(ve), "message": str(ve)}), 400

    files_param = params.get("files")
    if files_param is not None:
        if media_type != "tv":
            msg = "files[] wird nur für media_type 'tv' unterstützt."
            return jsonify({"status": "error", "error": msg, "message": msg}), 400
        from gui.core.helpers import validate_group_files
        try:
            validated_files = validate_group_files(inbox_root, files_param)
        except ValueError as ve:
            return jsonify({"status": "error", "error": str(ve), "message": str(ve)}), 400

        mappings = params.get("mappings", {})
        if mappings:
            files_set = set(validated_files)
            for k in mappings.keys():
                if k not in files_set:
                    msg = f"Ungültiger Mapping-Schlüssel '{k}': Nicht in files[] enthalten."
                    return jsonify({"status": "error", "error": msg, "message": msg}), 400
        params["files"] = validated_files

    task_id = str(uuid.uuid4())
    params["task_id"] = task_id

    name = params.get("project_name", "Unbekannt")
    if name.endswith("/"): name = name[:-1]
    name = os.path.basename(name)
    if media_type == "movie" and params.get("movie_name"):
        name = params.get("movie_name")
    elif media_type == "tv" and params.get("show_name"):
        name = params.get("show_name")
    elif media_type == "tool_nfo_agent":
        name = f"NFO Agent: {name}"

    convert = params.get("convert", False)
    copy_to_nas = params.get("copy_to_nas", True)
    copy_to_pcloud = params.get("copy_to_pcloud", False)
    copy_to_local = params.get("copy_to_local", False)
    show_id = params.get("show_id")
    movie_id = params.get("movie_id")
    provider = params.get("provider")
    has_metadata = (show_id and provider) or (movie_id and provider)

    job_info = {
        "id": task_id,
        "type": media_type,
        "name": name,
        "status": "queued",
        "progress": 0,
        "message": "Wartet in der Schlange...",
        "timestamp": time.time(),
        "params": params,
        "pipeline": build_job_pipeline(params, has_metadata, convert)
    }

    from gui.core.jobs import create_job
    create_job(
        job_id=task_id,
        name=name,
        job_type=media_type,
        params=params,
        pipeline=job_info["pipeline"]
    )

    job_queue.put(job_info)

    return jsonify({"status": "started", "task_id": task_id})



@queue_api.route('/queue', methods=['GET', 'POST'])
def handle_api_queue():
    from gui.core.jobs import (
        build_secondary_queue_metadata,
        extract_group_job_renamed_root_files,
        get_all_jobs,
    )
    all_jobs = get_all_jobs()
    secondary_lane, per_job_secondary = build_secondary_queue_metadata(all_jobs)
    jobs_list = []
    for j in all_jobs:
        jid = j.get("id", "")
        params = j.get("params") or {}
        job_item = {
            "id": jid,
            "type": j.get("type", "unknown"),
            "name": j.get("name", ""),
            "status": j.get("status", "unknown"),
            "progress": j.get("progress", 0),
            "message": j.get("message", ""),
            "timestamp": j.get("timestamp", 0),
            "pipeline": j.get("pipeline"),
            "project_name": params.get("project_name", "")
        }
        if params.get("files") is not None:
            job_item["files"] = params.get("files")
            renamed_files = extract_group_job_renamed_root_files(params, j.get("retry_state"))
            if renamed_files:
                job_item["renamed_files"] = renamed_files
        if j.get("paused_from") is not None:
            job_item["paused_from"] = j.get("paused_from")
        if jid in per_job_secondary:
            job_item["secondary"] = per_job_secondary[jid]
        jobs_list.append(job_item)
    jobs_list.sort(key=lambda x: x.get("timestamp", 0))
    return jsonify({"jobs": jobs_list, "secondary_lane": secondary_lane})


def _extract_task_id_from_request():
    raw = request.get_json(silent=True)
    if raw is None:
        return None, (jsonify({"status": "error", "message": "Missing task_id"}), 400)
    if not isinstance(raw, dict):
        return None, (jsonify({"status": "error", "message": "Invalid JSON body (object expected)"}), 400)
    task_id = raw.get("task_id")
    if not isinstance(task_id, str) or not task_id.strip():
        return None, (jsonify({"status": "error", "message": "Missing task_id"}), 400)
    return task_id, None


@queue_api.route('/queue-clear', methods=['POST'])
@queue_api.route('/queue/clear', methods=['POST'])
def handle_api_queue_clear():
    request.get_json(silent=True)
    from gui.core.jobs import clear_finished_jobs
    clear_finished_jobs()
    return jsonify({"status": "success"})


@queue_api.route('/queue/cancel', methods=['POST'])
@queue_api.route('/queue-cancel', methods=['POST'])
def handle_api_queue_cancel():
    task_id, err_resp = _extract_task_id_from_request()
    if err_resp is not None:
        return err_resp
    from gui.core.jobs import cancel_job
    ok, code, info = cancel_job(task_id)
    if not ok:
        return jsonify({"status": "error", "message": info}), code
    return jsonify({"status": "success", "job_status": info})


@queue_api.route('/queue/pause', methods=['POST'])
@queue_api.route('/queue-pause', methods=['POST'])
def handle_api_queue_pause():
    task_id, err_resp = _extract_task_id_from_request()
    if err_resp is not None:
        return err_resp
    from gui.core.jobs import pause_job
    ok, code, info = pause_job(task_id)
    if not ok:
        return jsonify({"status": "error", "message": info}), code
    return jsonify({"status": "success", "job_status": info})


@queue_api.route('/queue/resume', methods=['POST'])
@queue_api.route('/queue-resume', methods=['POST'])
def handle_api_queue_resume():
    task_id, err_resp = _extract_task_id_from_request()
    if err_resp is not None:
        return err_resp
    from gui.core.jobs import resume_job
    ok, code, info = resume_job(task_id)
    if not ok:
        return jsonify({"status": "error", "message": info}), code
    return jsonify({"status": "success", "job_status": info})


@queue_api.route('/queue/retry', methods=['POST'])
@queue_api.route('/queue-retry', methods=['POST'])
def handle_api_queue_retry():
    task_id, err_resp = _extract_task_id_from_request()
    if err_resp is not None:
        return err_resp

    from gui.core.jobs import retry_job

    def _build_ref_pipeline(job_params):
        convert = job_params.get("convert", False)
        show_id = job_params.get("show_id")
        movie_id = job_params.get("movie_id")
        provider = job_params.get("provider")
        has_metadata = (show_id and provider) or (movie_id and provider)
        return build_job_pipeline(job_params, has_metadata, convert)

    ok, code, info = retry_job(task_id, _build_ref_pipeline)
    if not ok:
        return jsonify({"status": "error", "message": info}), code

    return jsonify({"status": "success"})


@queue_api.route('/queue/upload-now', methods=['POST'])
@queue_api.route('/queue-upload-now', methods=['POST'])
def handle_api_queue_upload_now():
    raw = request.get_json(silent=True)
    if raw is None or not isinstance(raw, dict):
        return jsonify({"status": "error", "message": "Invalid JSON body (object expected)"}), 400

    all_waiting = raw.get("all_waiting", False)
    if not isinstance(all_waiting, bool):
        return jsonify({"status": "error", "message": "Boolean 'all_waiting' expected"}), 400

    from gui.core.jobs import trigger_secondary_upload_now

    if all_waiting:
        ok, code, info = trigger_secondary_upload_now(all_waiting=True)
    else:
        task_id = raw.get("task_id")
        if not isinstance(task_id, str) or not task_id.strip():
            return jsonify({"status": "error", "message": "Missing task_id"}), 400
        ok, code, info = trigger_secondary_upload_now(task_id.strip(), all_waiting=False)

    if not ok:
        return jsonify({"status": "error", "message": info}), code
    return jsonify({"status": "success", **(info if isinstance(info, dict) else {})})


@queue_api.route('/queue/secondary-pause', methods=['POST'])
@queue_api.route('/queue-secondary-pause', methods=['POST'])
def handle_api_queue_secondary_pause():
    raw = request.get_json(silent=True)
    if raw is None or not isinstance(raw, dict):
        return jsonify({"status": "error", "message": "Invalid JSON body (object expected)"}), 400
    if "paused" not in raw or not isinstance(raw.get("paused"), bool):
        return jsonify({"status": "error", "message": "Boolean 'paused' required"}), 400

    from gui.core.jobs import set_global_secondary_pause
    ok, code, info = set_global_secondary_pause(raw["paused"])
    if not ok:
        return jsonify({"status": "error", "message": info}), code
    return jsonify({"status": "success", **(info if isinstance(info, dict) else {})})
