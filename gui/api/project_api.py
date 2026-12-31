import os, sys, json, time, shutil, subprocess, urllib, threading, re
from flask import Blueprint, request, jsonify, Response, send_from_directory
from gui.core.utils import (
    load_settings,
    save_settings,
    clean_show_name,
    load_show_profile,
    save_show_profile,
    load_konv_history,
    get_runtime_capabilities,
    _is_forbidden_allowed_root,
    is_discovered_docker_root_or_subpath,
)
from gui.core.helpers import *
from gui.core.helpers import log_queue
from gui.core.transfers import *
from gui.workers.processor import *
import gui.core.media as media
import gui.mw_metadata as mw_metadata

project_api = Blueprint('project_api', __name__)

# Global variables imported from processor
from gui.workers.processor import SYSTEM_STATUS


EFFICIENT_VIDEO_CODECS = {
    'hevc',
    'h265',
    'hvc1',
    'x265',
    'vp9',
    'vp09',
    'av1',
    'av01',
}


def is_efficient_video_codec(codec):
    if not codec:
        return False
    normalized = str(codec).strip().lower()
    return normalized in EFFICIENT_VIDEO_CODECS


def get_clean_search_name(folder_name):
    if not folder_name:
        return ""
    cleaned = re.sub(r'\s*\[(tvdb|tmdb|tmdb_tv|tmdb_movie|ofdb|manual)\]', '', folder_name, flags=re.IGNORECASE)
    cleaned = re.sub(r'(?i)\s*(staffel|season|episodes?|folgen?)\s*\d+.*$', '', cleaned)
    cleaned = re.sub(r'(?i)\s*s\d+.*$', '', cleaned)
    cleaned = cleaned.strip(" -._")
    return cleaned


_DOKU_QUERY_PATTERN = re.compile(r'(?i)(doku|documentary|dokumentation)')
_DOKU_MARKER_WORD_RE = re.compile(
    r'(?i)\b(?:doku|dokumentation|documentary|dokureihe|dokumentarfilm)\b'
)
_DOKU_TRAILING_YEAR_RE = re.compile(r'(?:\(\s*(?:19|20)\d{2}\s*\)|\b(?:19|20)\d{2})\s*$')
_DOKU_LEADING_CHANNEL_RE = re.compile(
    r'(?i)^(?:arte|zdf|ard|daserste|3sat|phoenix|kika|swr|ndr|wdr|br|mdr|rbb|hr|sr|orf|srf)\b\s+'
)
_DOKU_VIDEO_EXTENSIONS = set(GROUP_VIDEO_EXTENSIONS) | {".m4v"}


def _has_min_alnum(text: str, minimum: int = 2) -> bool:
    return sum(1 for ch in text if ch.isalnum()) >= minimum


def _clean_doku_suggested_query(raw_query: str) -> str:
    """Bereinigt Doku-Dateinamen/-Ordner zu einem Suchbegriff ohne Abschneiden am Wort 'Doku'."""
    text = str(raw_query or "").strip()
    if not text:
        return ""
    stem, ext = os.path.splitext(text)
    if ext.lower() in _DOKU_VIDEO_EXTENSIONS and stem.strip():
        text = stem

    normalized = re.sub(r'[._-]+', ' ', text)
    normalized = re.sub(r'\s+', ' ', normalized).strip()
    if not normalized:
        return ""

    without_markers = _DOKU_MARKER_WORD_RE.sub(' ', normalized)
    without_markers = re.sub(r'\(\s*\)', ' ', without_markers)
    without_markers = re.sub(r'\[\s*\]', ' ', without_markers)
    without_markers = re.sub(r'\s+', ' ', without_markers).strip()
    if _has_min_alnum(without_markers, 2):
        normalized = without_markers

    without_year = _DOKU_TRAILING_YEAR_RE.sub('', normalized).strip()
    if without_year != normalized and _has_min_alnum(without_year, 2):
        normalized = without_year

    without_channel = _DOKU_LEADING_CHANNEL_RE.sub('', normalized).strip()
    if without_channel != normalized and _has_min_alnum(without_channel, 2):
        normalized = without_channel

    return normalized


def _resolve_project_media_type(settings, target_dir, all_files):
    """Resolve the NFO Agent media type from configured library ownership first.

    Folders outside configured NAS categories keep a structural fallback so the
    NFO Agent remains usable for inbox projects. The API always returns the
    frontend values ``movie`` or ``tvshow``.
    """
    real_target = os.path.realpath(target_dir)
    nas_root = os.path.realpath(settings.get("nas_root", ""))
    best_category = None
    best_category_length = -1

    if nas_root:
        for category in settings.get("sync_categories", []):
            nas_sub = category.get("nas_sub")
            if not nas_sub:
                continue
            category_path = os.path.realpath(os.path.join(nas_root, nas_sub.lstrip("/")))
            try:
                if os.path.commonpath([real_target, category_path]) != category_path:
                    continue
            except ValueError:
                continue
            if len(category_path) > best_category_length:
                best_category = category
                best_category_length = len(category_path)

    if best_category:
        category_type = get_category_media_type(best_category, real_target)
        if category_type == "movie":
            return "movie", "category"
        if category_type == "series":
            return "tvshow", "category"

    lowered_basenames = {os.path.basename(path).lower() for path in all_files}
    if "movie.nfo" in lowered_basenames:
        return "movie", "structure"
    if "tvshow.nfo" in lowered_basenames:
        return "tvshow", "structure"

    for relative_path in all_files:
        if not relative_path.lower().endswith(".nfo"):
            continue
        nfo_path = os.path.join(real_target, relative_path)
        try:
            import xml.etree.ElementTree as ET
            root_tag = ET.parse(nfo_path).getroot().tag.lower()
        except (OSError, ET.ParseError):
            continue
        if root_tag == "movie":
            return "movie", "structure"
        if root_tag in {"tvshow", "episodedetails"}:
            return "tvshow", "structure"

    for relative_path in all_files:
        basename = os.path.basename(relative_path)
        if re.search(r"S\d+E\d+", basename, re.IGNORECASE):
            return "tvshow", "structure"

    try:
        if any(
            os.path.isdir(os.path.join(real_target, entry)) and is_season_folder_name(entry)
            for entry in os.listdir(real_target)
        ):
            return "tvshow", "structure"
    except OSError:
        pass

    # Preserve the legacy inbox behavior when the folder is genuinely ambiguous.
    return "tvshow", "default"


def _build_main_nfo_status(nfo_path, nfo_type):
    from gui.core.nfo_mutation import make_nfo_fingerprint
    from gui.core.helpers import parse_fsk_status

    status = {
        "path": nfo_path,
        "filename": os.path.basename(nfo_path),
        "exists": False,
        "parseable": False,
        "complete": False,
        "missing_fields": [],
        "fsk_status": "nfo_missing",
        "needs_review": True,
        "fingerprint": None,
    }
    if not os.path.isfile(nfo_path):
        return status

    status["exists"] = True
    status["fingerprint"] = make_nfo_fingerprint(nfo_path)
    try:
        import xml.etree.ElementTree as ET
        root = ET.parse(nfo_path).getroot()
        expected_root = {"movie": "movie", "tvshow": "tvshow", "season": "season"}[nfo_type]
        if root.tag != expected_root:
            return status
        status["parseable"] = True
        from gui.core.health import inspect_nfo_completeness
        completeness = inspect_nfo_completeness(nfo_path, nfo_type)
        status["complete"] = not completeness["incomplete"]
        status["missing_fields"] = completeness["missing_fields"]
        fsk_status, current_fsk, raw_fsk, _ = parse_fsk_status(nfo_path)
        status["fsk_status"] = fsk_status
        status["current_fsk"] = current_fsk
        status["raw_fsk"] = raw_fsk
        status["needs_review"] = (
            completeness["incomplete"]
            or status["fsk_status"] in {"missing_fsk", "invalid_fsk", "nfo_missing"}
        )
    except (OSError, ET.ParseError) as error:
        log_message(f"Fehler beim Prüfen von {nfo_path}: {error}")
    return status



@project_api.route('/browse-folder', methods=['GET', 'POST'])
def handle_api_browse_folder():
    caps = get_runtime_capabilities()
    if not caps["capabilities"]["open_local_folder"]:
        return jsonify({"error": "Ordnerauswahl ist im Docker-Betrieb deaktiviert."}), 403

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    default_path = request.args.get("default_path", "")
    if default_path:
        default_path = os.path.abspath(os.path.expanduser(default_path))
        
    if default_path and os.path.exists(default_path) and os.path.isdir(default_path):
        pass
    else:
        default_path = ""
        
    script = '''
    on run argv
        set defaultPath to item 1 of argv
        -- Bring osascript dialog to front directly
        activate
        try
            if defaultPath is not "" then
                set f to choose folder with prompt "Wähle einen Ordner:" default location (POSIX file defaultPath)
            else
                set f to choose folder with prompt "Wähle einen Ordner:"
            end if
            return POSIX path of f
        on error errStr
            return "ERROR:" & errStr
        end try
    end run
    '''
    try:
        result = subprocess.run(["osascript", "-", default_path], input=script, capture_output=True, text=True)
        folder_path = result.stdout.strip()
        print(f"[DEBUG-BROWSE] osascript stdout: {repr(folder_path)}", flush=True)
        if result.stderr:
            print(f"[DEBUG-BROWSE] osascript stderr: {repr(result.stderr)}", flush=True)
            
        if folder_path.startswith("ERROR:"):
            return jsonify({"status": "error", "message": folder_path})
            
        return jsonify({"status": "ok", "path": folder_path})
    except Exception as e:
        print(f"[DEBUG-BROWSE] Exception: {e}", flush=True)
        return jsonify({"status": "error", "message": str(e)})



@project_api.route('/list-subfolders', methods=['GET', 'POST'])
def handle_api_list_subfolders():
    query = request.args
    path_str = query.get("path")
    if not path_str or not isinstance(path_str, str) or not path_str.strip():
        return jsonify({"error": "Pfad-Parameter fehlt."}), 400

    if "\x00" in path_str:
        return jsonify({"error": "Zugriff verweigert (Ordner liegt außerhalb der freigegebenen Bereiche)."}), 403

    try:
        folder_path = os.path.abspath(os.path.expanduser(path_str.strip()))
    except (OSError, ValueError):
        return jsonify({"error": "Zugriff verweigert (Ordner liegt außerhalb der freigegebenen Bereiche)."}), 403

    # Security check BEFORE os.path.exists / os.path.isdir to avoid a path-existence oracle
    if _is_forbidden_allowed_root(folder_path):
        return jsonify({"error": "Zugriff verweigert (Ordner liegt außerhalb der freigegebenen Bereiche)."}), 403

    runtime = get_runtime_capabilities().get("runtime", "desktop")
    allowed = is_path_allowed(folder_path)
    if not allowed and runtime == "docker":
        allowed = is_discovered_docker_root_or_subpath(folder_path)
    if not allowed:
        return jsonify({"error": "Zugriff verweigert (Ordner liegt außerhalb der freigegebenen Bereiche)."}), 403

    if not os.path.exists(folder_path) or not os.path.isdir(folder_path):
        return jsonify({"error": "Der angegebene Ordner ist nicht vorhanden oder kein Verzeichnis."}), 400

    try:
        subfolders = []
        for item in os.listdir(folder_path):
            if item.startswith('.'):
                continue
            item_path = os.path.join(folder_path, item)
            try:
                if os.path.islink(item_path):
                    continue
                if _is_forbidden_allowed_root(item_path):
                    continue
                if os.path.isdir(item_path):
                    subfolders.append(item)
            except OSError:
                continue
        subfolders.sort()
        return jsonify({"status": "ok", "subfolders": subfolders})
    except OSError:
        return jsonify({"error": "Der Ordner konnte nicht gelesen werden."}), 400



@project_api.route('/scan-project', methods=['GET', 'POST'])
def handle_api_scan_project():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    project = query.get("project", "")
    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    if not inbox_root:
        return jsonify({"error": "Inbox-Verzeichnis ist nicht konfiguriert."}), 400
        
    is_recursive_inbox = (project == "__inbox_recursive__")
    if project and os.path.isabs(project):
        target_dir = os.path.abspath(project)
    elif project and not is_recursive_inbox:
        if not inbox_root:
            return jsonify({"error": "Inbox-Verzeichnis ist nicht konfiguriert."}), 400
        target_dir = os.path.abspath(os.path.join(inbox_root, project))
    else:
        if not inbox_root:
            return jsonify({"error": "Inbox-Verzeichnis ist nicht konfiguriert."}), 400
        target_dir = os.path.abspath(inbox_root)
        
    if not is_path_allowed(target_dir):
        return jsonify({"error": "Access Denied"}), 403

    if not os.path.exists(target_dir):
        return jsonify({"error": "Directory not found"}), 404

    is_single_file = os.path.isfile(target_dir)
    target_parent = os.path.dirname(target_dir) if is_single_file else target_dir

    file_list = []
    ext_counts = {}
    
    # Scannen des Verzeichnisses (nur Hauptebene für die Inbox, rekursiv für Projektordner)
    if not project:
        all_files = [f for f in os.listdir(target_dir) if os.path.isfile(os.path.join(target_dir, f)) and not f.startswith('.')]
    else:
        if is_single_file:
            all_files = [os.path.basename(target_dir)]
        else:
            all_files = find_files_recursively(target_dir)
    for f in all_files:
        file_list.append(f)
        ext = os.path.splitext(f)[1].lower()[1:]
        if not ext:
            ext = "ohne_endung"
        ext_counts[ext] = ext_counts.get(ext, 0) + 1

    media_type, media_type_source = _resolve_project_media_type(settings, target_parent, all_files)
            
    # Count videos
    video_count = sum(ext_counts.get(ext.lstrip('.'), 0) for ext in GROUP_VIDEO_EXTENSIONS)
    
    # Check if project folder name contains doku or if any NFO file inside it contains doku keywords
    is_doku = False
    if project and ("doku" in project.lower() or "dokumentation" in project.lower()):
        is_doku = True
    
    if not is_doku:
        # Let's search for .nfo files in the target directory
        for f in all_files:
            if f.lower().endswith(".nfo"):
                nfo_path = os.path.join(target_dir, f)
                if os.path.exists(nfo_path):
                    try:
                        with open(nfo_path, 'r', encoding='utf-8', errors='ignore') as nfo_f:
                            content = nfo_f.read().lower()
                            if "doku" in content or "dokumentation" in content or "documentary" in content:
                                is_doku = True
                                break
                    except Exception as e:
                        log_message(f"Fehler beim Lesen der NFO-Datei {f}: {e}")
    
    # Get video files list
    video_extensions = set(GROUP_VIDEO_EXTENSIONS)
    video_files = [os.path.join(target_parent, f) for f in all_files if os.path.splitext(f)[1].lower() in video_extensions]

    non_sample_video_files = []
    if is_single_file:
        scan_video_filenames = [os.path.basename(target_dir)]
    else:
        group_candidates = []
        rel_to_local_map = {}
        inbox_real = os.path.realpath(inbox_root) if inbox_root and os.path.exists(inbox_root) else None
        for f in all_files:
            if os.path.splitext(f)[1].lower() in GROUP_VIDEO_EXTENSIONS:
                full_f = os.path.join(target_parent, f)
                try:
                    f_size = os.path.getsize(full_f)
                except OSError:
                    f_size = 0
                norm_local = f.replace("\\", "/")
                rel_for_sample = norm_local
                if inbox_real:
                    try:
                        f_real = os.path.realpath(full_f)
                        if os.path.commonpath([f_real, inbox_real]) == inbox_real and f_real != inbox_real:
                            rel_for_sample = os.path.relpath(f_real, inbox_real).replace("\\", "/")
                    except (ValueError, OSError):
                        rel_for_sample = norm_local
                group_candidates.append((rel_for_sample, f_size))
                rel_to_local_map[rel_for_sample] = norm_local
        sample_relpaths = find_sample_video_files(group_candidates) if group_candidates else set()
        sorted_non_sample_relpaths = sorted(
            [rel_to_local_map[rel_f] for rel_f, _ in group_candidates if rel_f not in sample_relpaths],
            key=lambda p: p.lower(),
        )
        non_sample_video_files = [os.path.join(target_parent, f) for f in sorted_non_sample_relpaths]
        scan_video_filenames = [os.path.basename(f) for f in sorted_non_sample_relpaths]

    has_inefficient_video = False
    candidate_videos = non_sample_video_files if (not is_single_file and non_sample_video_files) else video_files
    files_to_check = candidate_videos[:10]
    scan_codec_checked = True
    if files_to_check:
        # Check up to 10 non-sample video files to avoid huge scans
        from concurrent.futures import ThreadPoolExecutor

        try:
            with ThreadPoolExecutor(max_workers=min(len(files_to_check), 5)) as executor:
                codecs = list(executor.map(media.get_video_codec, files_to_check))

            for codec in codecs:
                if codec and not is_efficient_video_codec(codec):
                    has_inefficient_video = True
                    break
            scan_codec_checked = bool(has_inefficient_video or all(bool(c and str(c).strip()) for c in codecs))
        except Exception as e:
            log_message(f"Fehler bei der Codec-Erkennung: {e}")
            scan_codec_checked = False
    
    # Determine suggested search query
    folder_base = project if not is_single_file else os.path.splitext(project)[0]
    suggested_query = folder_base
    detected_collection_prefix = None
    is_obfuscated = False
    if folder_base:
        # Check if there are any separators
        separators = {'.', '_', '-', ' '}
        has_separator = any(c in folder_base for c in separators)
        if not has_separator and len(folder_base) >= 10:
            is_obfuscated = True

    video_base_no_ext = os.path.splitext(os.path.basename(video_files[0]))[0] if video_files else ""
    is_ctx_split = bool((not is_single_file) and folder_base and video_base_no_ext and folder_base.lower().endswith(" - " + video_base_no_ext.lower()))
    eff_folder, eff_video = folder_base, video_base_no_ext
    if len(video_files) <= 1:
        from gui.core.collection_matcher import split_showcase_for_project
        detected_collection_prefix, eff_folder, eff_video = split_showcase_for_project(folder_base, video_base_no_ext, is_context_split=is_ctx_split)
    suggested_query = get_cleaner_suggested_query(eff_folder, eff_video) if video_files else eff_folder

    # Clean up suggested_query from episode / season suffix patterns (or doku markers)
    if suggested_query:
        # Replace underscores and dots with spaces for robust matching, and normalize hyphens
        normalized = suggested_query.replace("_", " ").replace(".", " ")
        normalized = re.sub(r'\s*-\s*', ' - ', normalized)
        # Collapse multiple spaces
        normalized = re.sub(r'\s+', ' ', normalized).strip()

        is_doku_scan = bool(is_doku or (project and _DOKU_QUERY_PATTERN.search(project)))
        has_episode_pattern = bool(
            re.search(r'(?i)\bs\d+e\d+', normalized)
            or re.search(r'(?i)\b(?:folge|staffel|episode)\s+\d+', normalized)
        )
        if is_doku_scan and not has_episode_pattern:
            cleaned_doku = _clean_doku_suggested_query(suggested_query)
            if cleaned_doku:
                suggested_query = cleaned_doku
        else:
            # S01E01 etc.
            match = re.search(r'(?i)\s+s\d+e\d+', normalized)
            if match:
                suggested_query = normalized[:match.start()].strip()
            else:
                # " - " separators
                parts = re.split(r'\s+-\s+', normalized)
                if len(parts) > 1:
                    suggested_query = parts[0].strip()
                else:
                    # Episode in parentheses like (587)
                    match2 = re.search(r'\s+\(\d+\)', normalized)
                    if match2:
                        suggested_query = normalized[:match2.start()].strip()
                    else:
                        # "Folge 1" or "Staffel 1"
                        match3 = re.search(r'(?i)\s+(folge|staffel|episode)\s+\d+', normalized)
                        if match3:
                            suggested_query = normalized[:match3.start()].strip()
                        else:
                            suggested_query = normalized
    
    # Parse tvshow.nfo or movie NFO for existing metadata
    metadata_provider = None
    metadata_id = None
    metadata_name = None
    metadata_year = None
    metadata_plot = None
    metadata_fsk = None
    metadata_genres = []
    metadata_collections = []
    metadata_tags = []
    file_nfo_statuses = {}
    
    metadata_source = None

    # Main NFO status is media-type specific. Compatibility fields remain in
    # the response while ``main_nfo_status`` is the authoritative UI contract.
    show_nfo_status = None
    movie_nfo_status = None
    season_nfo_status = None
    main_nfo_status = None
    nfo_path = None
    movie_nfo_path = None

    if media_type == "tvshow":
        show_dir = resolve_series_root(target_parent)
        show_nfo_path = os.path.join(show_dir, "tvshow.nfo") if is_path_allowed(show_dir) else None
        if show_nfo_path:
            show_nfo_status = _build_main_nfo_status(show_nfo_path, "tvshow")
            main_nfo_status = show_nfo_status
            if show_nfo_status["exists"]:
                nfo_path = show_nfo_path
        if is_season_folder_name(os.path.basename(target_dir)):
            season_nfo_path = os.path.join(target_dir, "season.nfo")
            if os.path.isfile(season_nfo_path):
                season_nfo_status = _build_main_nfo_status(season_nfo_path, "season")
    else:
        from gui.core.health import find_primary_nfo
        movie_nfo_path = find_primary_nfo(target_parent, is_movie=True) or os.path.join(target_parent, "movie.nfo")
        movie_nfo_status = _build_main_nfo_status(movie_nfo_path, "movie")
        main_nfo_status = movie_nfo_status
        if movie_nfo_status["exists"]:
            nfo_path = movie_nfo_path

    if nfo_path:
        if os.path.exists(nfo_path):
            try:
                import xml.etree.ElementTree as ET
                tree = ET.parse(nfo_path)
                root = tree.getroot()
                
                provider_el = root.find("mw_provider")
                showid_el = root.find("mw_showid")
                title_el = root.find("title")
                
                if provider_el is not None and provider_el.text:
                    metadata_provider = provider_el.text.strip()
                else:
                    if root.find("tvdbid") is not None:
                        metadata_provider = "tvdb"
                    elif root.find("tmdbid") is not None:
                        metadata_provider = "tmdb_tv"
                
                if showid_el is not None and showid_el.text:
                    metadata_id = showid_el.text.strip()
                else:
                    if metadata_provider == "tvdb" and root.find("tvdbid") is not None:
                        metadata_id = root.find("tvdbid").text.strip()
                    elif metadata_provider == "tmdb_tv" and root.find("tmdbid") is not None:
                        metadata_id = root.find("tmdbid").text.strip()
                        
                if title_el is not None and title_el.text:
                    metadata_name = title_el.text.strip()

                year_el = root.find("year")
                if year_el is not None and year_el.text:
                    metadata_year = year_el.text.strip()
                plot_el = root.find("plot")
                if plot_el is not None and plot_el.text:
                    metadata_plot = plot_el.text.strip()
                mpaa_el = root.find("mpaa")
                if mpaa_el is not None and mpaa_el.text:
                    from gui.core.nfo_mutation import normalize_fsk
                    normalized_fsk = normalize_fsk(mpaa_el.text)
                    metadata_fsk = normalized_fsk.replace("FSK ", "") if normalized_fsk else None
                metadata_genres = [
                    element.text.strip()
                    for element in root.findall("genre")
                    if element.text and element.text.strip()
                ]
                from gui.core.nfo_mutation import extract_nfo_collections, extract_nfo_tags
                metadata_collections = extract_nfo_collections(root)
                metadata_tags = extract_nfo_tags(root)
                metadata_source = "nfo"
            except Exception as e:
                log_message(f"Fehler beim Parsen von tvshow.nfo: {e}")
                
    # Movie
    if media_type == "movie" and movie_nfo_path and os.path.isfile(movie_nfo_path) and not metadata_id:
        nfo_path = movie_nfo_path
        if os.path.exists(nfo_path):
            try:
                import xml.etree.ElementTree as ET
                tree = ET.parse(nfo_path)
                root = tree.getroot()
                if root.tag == "movie":
                    tmdb_el = root.find("tmdbid")
                    title_el = root.find("title")
                    provider_el = root.find("mw_provider")
                    
                    if provider_el is not None and provider_el.text:
                        metadata_provider = provider_el.text.strip()
                    else:
                        metadata_provider = "tmdb_movie"
                        
                    if tmdb_el is not None and tmdb_el.text:
                        metadata_id = tmdb_el.text.strip()
                    elif root.find("uniqueid") is not None:
                        metadata_id = root.find("uniqueid").text.strip()
                        
                    if title_el is not None and title_el.text:
                        metadata_name = title_el.text.strip()

                    year_el = root.find("year")
                    if year_el is not None and year_el.text:
                        metadata_year = year_el.text.strip()
                    plot_el = root.find("plot")
                    if plot_el is not None and plot_el.text:
                        metadata_plot = plot_el.text.strip()
                    mpaa_el = root.find("mpaa")
                    if mpaa_el is not None and mpaa_el.text:
                        from gui.core.nfo_mutation import normalize_fsk
                        normalized_fsk = normalize_fsk(mpaa_el.text)
                        metadata_fsk = normalized_fsk.replace("FSK ", "") if normalized_fsk else None
                    metadata_genres = [
                        element.text.strip()
                        for element in root.findall("genre")
                        if element.text and element.text.strip()
                    ]
                    from gui.core.nfo_mutation import extract_nfo_collections, extract_nfo_tags
                    metadata_collections = extract_nfo_collections(root)
                    metadata_tags = extract_nfo_tags(root)
                    metadata_source = "nfo"
            except Exception as e:
                log_message(f"Fehler beim Parsen von movie.nfo: {e}")
                
    # Profile Fallback for TV Shows if no NFO was found
    if media_type == "tvshow" and not metadata_id:
        target_basename = os.path.basename(target_dir)
        is_season_folder = bool(re.search(r'(staffel|season|^s\d+$)', target_basename, re.IGNORECASE))
        profile_name = os.path.basename(os.path.dirname(target_dir)) if is_season_folder else target_basename
        profile_name = get_clean_search_name(profile_name)
        if profile_name:
            profile = load_show_profile(profile_name)
            if profile and not profile.get("error") and profile.get("show_id"):
                metadata_provider = profile.get("provider")
                metadata_id = profile.get("show_id")
                metadata_name = profile.get("show_name")
                metadata_source = "profile"

    # Determine suggested search name
    suggested_search_name = None
    if metadata_name:
        suggested_search_name = metadata_name
        if metadata_year and metadata_year not in metadata_name:
            suggested_search_name = f"{metadata_name} ({metadata_year})"
    else:
        target_basename = os.path.basename(target_dir)
        is_season_folder = bool(re.search(r'(staffel|season|^s\d+$)', target_basename, re.IGNORECASE))
        if is_season_folder:
            parent_dir = os.path.dirname(target_dir)
            folder_name_to_clean = os.path.basename(parent_dir)
        else:
            folder_name_to_clean = target_basename
        suggested_search_name = get_clean_search_name(folder_name_to_clean)
        
    if suggested_search_name:
        suggested_search_name = suggested_search_name.strip()

    # Check each video file's NFO status
    from gui.core.nfo_mutation import make_nfo_fingerprint
    from gui.core.health import inspect_nfo_completeness
    from gui.core.helpers import parse_fsk_status
    for f in all_files:
        if os.path.splitext(f)[1].lower() in video_extensions:
            nfo_rel = os.path.splitext(f)[0] + ".nfo"
            nfo_path = os.path.join(target_dir, nfo_rel)
            exists = os.path.exists(nfo_path)
            complete = False
            episode_fsk = ""
            episode_title = ""
            episode_plot = ""
            missing_fields = []
            fsk_status = "nfo_missing"
            if exists:
                try:
                    import xml.etree.ElementTree as ET
                    tree = ET.parse(nfo_path)
                    root = tree.getroot()
                    title_el = root.find("title")
                    plot_el = root.find("plot")
                    title_missing = title_el is None or not title_el.text or not title_el.text.strip()
                    plot_missing = plot_el is None or not plot_el.text or not plot_el.text.strip()
                    episode_title = title_el.text.strip() if not title_missing else ""
                    episode_plot = plot_el.text.strip() if not plot_missing else ""
                    completeness = inspect_nfo_completeness(nfo_path, "episode")
                    complete = not completeness["incomplete"]
                    missing_fields = completeness["missing_fields"]
                    fsk_status = parse_fsk_status(nfo_path)[0]
                    mpaa_el = root.find("mpaa")
                    if mpaa_el is not None and mpaa_el.text:
                        from gui.core.nfo_mutation import normalize_fsk
                        normalized_fsk = normalize_fsk(mpaa_el.text)
                        episode_fsk = normalized_fsk.replace("FSK ", "") if normalized_fsk else ""
                except Exception:
                    complete = False
            file_nfo_statuses[f] = {
                "exists": exists,
                "complete": complete,
                "fsk": episode_fsk,
                "title": episode_title,
                "plot": episode_plot,
                "missing_fields": missing_fields,
                "fsk_status": fsk_status,
                "needs_review": (
                    not exists
                    or not complete
                    or fsk_status in {"missing_fsk", "invalid_fsk", "nfo_missing"}
                ),
                "fingerprint": make_nfo_fingerprint(nfo_path) if exists else None,
            }

    season_nfo_statuses = []
    if media_type == "tvshow":
        for relative_path in all_files:
            if os.path.basename(relative_path).lower() != "season.nfo":
                continue
            relative_parent = os.path.dirname(relative_path)
            season_dir = os.path.normpath(os.path.join(target_dir, relative_parent))
            if not is_season_folder_name(os.path.basename(season_dir)):
                continue
            status = _build_main_nfo_status(os.path.join(target_dir, relative_path), "season")
            status["relative_path"] = relative_path
            season_nfo_statuses.append(status)
            
    local_metadata = None
    file_duration_seconds = None
    if project and not is_recursive_inbox:
        try:
            local_info_res = media.extract_local_project_metadata(
                target_dir,
                is_single_file=is_single_file,
            )
            if isinstance(local_info_res, dict):
                local_metadata = local_info_res.get("local_metadata")
                file_duration_seconds = local_info_res.get("file_duration_seconds")
        except Exception as exc:
            log_message(f"⚠️ [Scan-Project] Lokale Datei-Metadaten nicht ermittelbar ({project}): {exc}")

    return jsonify({
        "current_dir": target_dir,
        "files": file_list,
        "video_filenames": scan_video_filenames,
        "video_count": video_count,
        "ext_counts": ext_counts,
        "is_doku": is_doku,
        "has_inefficient_video": has_inefficient_video,
        "codec_checked": scan_codec_checked,
        "suggested_query": suggested_query,
        "detected_collection_prefix": detected_collection_prefix,
        "is_single_file": is_single_file,
        "metadata_provider": metadata_provider,
        "metadata_id": metadata_id,
        "metadata_name": metadata_name,
        "metadata_year": metadata_year,
        "metadata_plot": metadata_plot,
        "metadata_fsk": metadata_fsk,
        "metadata_genres": metadata_genres,
        "metadata_collections": metadata_collections,
        "metadata_tags": metadata_tags,
        "metadata_source": metadata_source,
        "suggested_search_name": suggested_search_name,
        "file_nfo_statuses": file_nfo_statuses,
        "type": media_type,
        "type_source": media_type_source,
        "main_nfo_status": main_nfo_status,
        "show_nfo_status": show_nfo_status,
        "movie_nfo_status": movie_nfo_status,
        "season_nfo_status": season_nfo_status,
        "season_nfo_statuses": season_nfo_statuses,
        "local_metadata": local_metadata,
        "file_duration_seconds": file_duration_seconds,
    })



@project_api.route('/preview-clean', methods=['GET', 'POST'])
@project_api.route('/preview_clean', methods=['GET', 'POST'])
def handle_api_preview_clean():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    project = params.get("project", "") or query.get("project", "")
    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    if not inbox_root:
        return jsonify({"error": "Inbox-Verzeichnis ist nicht konfiguriert."}), 400
        
    is_recursive_inbox = (project == "__inbox_recursive__")
    if project and not is_recursive_inbox:
        target_dir = os.path.abspath(os.path.join(inbox_root, project))
    else:
        target_dir = os.path.abspath(inbox_root)
        
    if not os.path.exists(target_dir):
        return jsonify({"error": "Verzeichnis nicht gefunden"})
        
    if not project:
        all_files = [f for f in os.listdir(target_dir) if os.path.isfile(os.path.join(target_dir, f)) and not f.startswith('.')]
    else:
        all_files = find_files_recursively(target_dir)
        
    video_extensions = set(GROUP_VIDEO_EXTENSIONS)
    groups = {}
    for f in all_files:
        ext = os.path.splitext(f)[1].lower()
        ext_clean = ext[1:] if ext.startswith('.') else ext
        if not ext_clean:
            ext_clean = "ohne_endung"
            
        full_path = os.path.join(target_dir, f)
        file_info = {
            "name": f,
            "size_bytes": 0,
            "codec": None,
            "resolution": None
        }
        try:
            file_info["size_bytes"] = os.path.getsize(full_path)
        except OSError:
            pass
            
        if ext in video_extensions:
            try:
                m_info = media.get_media_info(full_path)
                if m_info.get("codec"):
                    file_info["codec"] = m_info["codec"]
                if m_info.get("width") and m_info.get("height"):
                    file_info["resolution"] = f"{m_info['width']}x{m_info['height']}"
            except Exception:
                pass
                
        if ext_clean not in groups:
            groups[ext_clean] = []
        groups[ext_clean].append(file_info)
        
    return jsonify({"groups": groups})



def _parse_optional_bool(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str):
        return value.strip().lower() in ("1", "true", "yes", "on")
    return False


@project_api.route('/paths-preview-clean', methods=['GET', 'POST'])
@project_api.route('/paths/preview_clean', methods=['GET', 'POST'])
def handle_api_paths_preview_clean():
    from gui.core.cleanup import build_cleanup_preview

    params = request.get_json(silent=True) or {}
    if not isinstance(params, dict):
        params = {}
    query = request.args
    try:
        settings = load_settings()
        has_in, has_out = ("inbox" in params or "inbox" in query), ("output" in params or "output" in query)
        if not has_in and not has_out:
            scan_inbox, scan_output = True, True
        else:
            scan_inbox = _parse_optional_bool(params["inbox"] if "inbox" in params else query.get("inbox", False))
            scan_output = _parse_optional_bool(params["output"] if "output" in params else query.get("output", False))
        return jsonify(build_cleanup_preview(settings=settings, scan_inbox=scan_inbox, scan_output=scan_output))
    except Exception as e:
        log_message(f"❌ Fehler beim Scannen der Medienpfade: {e}")
        return jsonify({"error": f"Fehler beim Scannen der Medienpfade: {e}"}), 500


@project_api.route('/cleanup/suggest', methods=['GET'])
def handle_api_cleanup_suggest():
    from gui.core.cleanup import get_cleanup_suggestion

    force = _parse_optional_bool(request.args.get("force", False))
    try:
        return jsonify(get_cleanup_suggestion(force=force))
    except Exception as e:
        log_message(f"❌ Fehler beim Ermitteln des Aufräum-Vorschlags: {e}")
        return jsonify({"error": f"Fehler beim Ermitteln des Aufräum-Vorschlags: {e}"}), 500


@project_api.route('/paths-clean', methods=['POST'])
@project_api.route('/paths/clean', methods=['POST'])
def handle_api_paths_clean():
    from gui.core.cleanup import execute_paths_clean_request

    params = request.get_json(silent=True)
    if params is None:
        params = {}
    if not isinstance(params, dict):
        return jsonify({"error": "Ungültiger JSON-Body."}), 400
    try:
        payload, status_code = execute_paths_clean_request(
            settings=load_settings(),
            inbox_files=params.get("inbox_files", []),
            output_files=params.get("output_files", []),
            require_synced=_parse_optional_bool(params.get("require_synced", False)),
            exists_fn=os.path.exists,
            abspath_fn=os.path.abspath,
            is_path_allowed_fn=is_path_allowed,
            send_to_trash_fn=trash.send_to_trash,
        )
        if status_code == 200:
            invalidate_inbox_cache()
        return jsonify(payload), status_code
    except Exception as e:
        log_message(f"❌ Fehler beim Bereinigen der Medienpfade: {e}")
        return jsonify({"error": f"Fehler beim Bereinigen der Medienpfade: {e}"}), 500



@project_api.route('/clean-project', methods=['POST'])
def handle_api_clean_project():

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    project = params.get("project", "") or query.get("project", "")
    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    if not inbox_root:
        return jsonify({"error": "Inbox-Verzeichnis ist nicht konfiguriert."}), 400
        
    is_recursive_inbox = (project == "__inbox_recursive__")
    if project and not is_recursive_inbox:
        target_dir = os.path.abspath(os.path.join(inbox_root, project))
    else:
        target_dir = os.path.abspath(inbox_root)
        
    if not is_path_allowed(target_dir):
        return jsonify({"error": "Access Denied"})
    deleted_files = []
    deleted_dirs = []
    
    explicit_files = params.get("explicit_files")
    
    if explicit_files is not None:
        # Neuer interaktiver Modus: Lösche nur, was der Benutzer ausgewählt hat
        for f in explicit_files:
            path_f = os.path.join(target_dir, f)
            # Security: prevent path traversal
            path_f = os.path.abspath(path_f)
            if not path_f.startswith(os.path.abspath(target_dir) + os.sep) and path_f != os.path.abspath(target_dir):
                continue
            if os.path.exists(path_f):
                try:
                    trash.send_to_trash(path_f, force=True)
                    deleted_files.append(f)
                except Exception as e:
                    log_message(f"⚠️ Datei konnte nicht in Quarantäne verschoben werden: {path_f} ({e})")
                    
        # Leere Ordner aufräumen
        for root, dirs, files in os.walk(target_dir, topdown=False):
            if root == target_dir: continue
            if not os.listdir(root):
                try:
                    trash.send_to_trash(root, force=True)
                    deleted_dirs.append(os.path.relpath(root, target_dir))
                except Exception as e:
                    log_message(f"⚠️ Leerer Ordner konnte nicht in Quarantäne verschoben werden: {root} ({e})")
    else:
        # Alter Fallback (löscht pauschal txt/url)
        for root, dirs, files in os.walk(target_dir, topdown=False):
            for f in files:
                if f.startswith("."):
                    continue
                ext = os.path.splitext(f)[1].lower()
                if ext in ['.txt', '.url']:
                    path_f = os.path.join(root, f)
                    try:
                        trash.send_to_trash(path_f, force=True)
                        deleted_files.append(os.path.relpath(path_f, target_dir))
                    except Exception as e:
                        log_message(f"⚠️ Datei konnte nicht in Quarantäne verschoben werden: {path_f} ({e})")
            for d in dirs:
                path_d = os.path.join(root, d)
                if not os.listdir(path_d):
                    try:
                        trash.send_to_trash(path_d, force=True)
                        deleted_dirs.append(os.path.relpath(path_d, target_dir))
                    except Exception as e:
                        log_message(f"⚠️ Leerer Ordner konnte nicht in Quarantäne verschoben werden: {path_d} ({e})")

    invalidate_inbox_cache()
    return jsonify({
        "status": "ok",
        "deleted_files": deleted_files,
        "deleted_dirs": deleted_dirs
    })



@project_api.route('/delete-project', methods=['POST'])
def handle_api_delete_project():

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    project = params.get("project")
    if not project:
        return jsonify({"status": "error", "error": "Kein Ordnername angegeben."})
        
    if project == "__inbox_recursive__":
        return jsonify({"status": "error", "error": "System-Ordner kann nicht gelöscht werden."})
        
    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    if not inbox_root:
        return jsonify({"status": "error", "error": "Inbox-Verzeichnis ist nicht konfiguriert."})
    
    target_dir = os.path.join(inbox_root, project)
    inbox_root_abs = os.path.abspath(inbox_root)
    target_dir_abs = os.path.abspath(target_dir)
    
    # Security check: Ensure target is inside inbox_root and not the root itself
    if not target_dir_abs.startswith(inbox_root_abs + os.sep) or target_dir_abs == inbox_root_abs:
        return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Pfad."})
        
    if not os.path.exists(target_dir_abs):
        return jsonify({"status": "error", "error": "Ordner existiert nicht."})
        
    try:
        trash.send_to_trash(target_dir_abs, force=True)
        invalidate_inbox_cache()
        def log_message(m): print(m)
        log_message(f"🗑️ Ordner erfolgreich in Quarantäne verschoben: {project}")
        return jsonify({"status": "success"})
    except trash.TrashError as e:
        return jsonify({"status": "error", "error": str(e)})
    except Exception as e:
        def log_message(m): print(m)
        log_message(f"❌ Fehler beim Löschen des Ordners {project}: {e}")
        return jsonify({"status": "error", "error": str(e)})



@project_api.route('/merge-projects', methods=['POST'])
def handle_api_merge_projects():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
        
    source = params.get("source")
    target = params.get("target")
    
    if not source or not target:
        return jsonify({"status": "error", "error": "Quell- und Zielordner müssen angegeben werden."})
        
    if source == "__inbox_recursive__" or target == "__inbox_recursive__":
        return jsonify({"status": "error", "error": "System-Ordner können nicht zusammengeführt werden."})
        
    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    if not inbox_root:
        return jsonify({"status": "error", "error": "Inbox-Verzeichnis ist nicht konfiguriert."})
    inbox_root_abs = os.path.abspath(inbox_root)
    
    source_dir = os.path.join(inbox_root, source)
    source_dir_abs = os.path.abspath(source_dir)
    
    target_dir = os.path.join(inbox_root, target)
    target_dir_abs = os.path.abspath(target_dir)
    
    # Security check: Ensure both are inside inbox_root and not the root itself
    if not source_dir_abs.startswith(inbox_root_abs + os.sep) or source_dir_abs == inbox_root_abs:
        return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Pfad für den Quellordner."})
    if not target_dir_abs.startswith(inbox_root_abs + os.sep) or target_dir_abs == inbox_root_abs:
        return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Pfad für den Zielordner."})
        
    if not os.path.exists(source_dir_abs):
        return jsonify({"status": "error", "error": f"Quellordner '{source}' existiert nicht."})
    if not os.path.exists(target_dir_abs):
        return jsonify({"status": "error", "error": f"Zielordner '{target}' existiert nicht."})
        
    if source_dir_abs == target_dir_abs:
        return jsonify({"status": "error", "error": "Quell- und Zielordner müssen unterschiedlich sein."})
        
    try:
        import shutil
        # Move all contents from source_dir to target_dir
        for item in os.listdir(source_dir_abs):
            if item.startswith('.'):
                continue
            s_item = os.path.join(source_dir_abs, item)
            t_item = os.path.join(target_dir_abs, item)
            
            # If item already exists, handle collision safely by appending _1, _2...
            if os.path.exists(t_item):
                base, ext = os.path.splitext(item)
                counter = 1
                new_item = f"{base}_{counter}{ext}"
                new_t_item = os.path.join(target_dir_abs, new_item)
                while os.path.exists(new_t_item):
                    counter += 1
                    new_item = f"{base}_{counter}{ext}"
                    new_t_item = os.path.join(target_dir_abs, new_item)
                t_item = new_t_item
                
            shutil.move(s_item, t_item)
            
        # Remove source directory if empty or has only dotfiles
        remaining = [f for f in os.listdir(source_dir_abs) if not f.startswith('.')]
        if len(remaining) == 0:
            trash.send_to_trash(source_dir_abs, force=True)

        invalidate_inbox_cache()
        log_message(f"🔄 Ordner zusammengeführt: '{source}' -> '{target}'")
        return jsonify({"status": "success"})
    except Exception as e:
        log_message(f"❌ Fehler beim Zusammenführen von '{source}' in '{target}': {e}")
        return jsonify({"status": "error", "error": str(e)})



_GENERIC_SPLIT_DIR_NAMES = {
    "sample", "subs", "subtitles", "untertitel", "extras", "bonus",
    "neuer ordner", "new folder", "downloads", "download",
    "film", "movie", "video", "unbenannt", "untitled",
}
_DISC_DIR_RE = re.compile(r"^(?:cd|dvd|disc|disk|part|teil)\s*\d+$", re.IGNORECASE)
_SPLIT_RANGE_TAG_RE = re.compile(
    r"(?i)\b(?:teil|parts?|films?|movies?)?\s*\d{1,2}\s*(?:[-–]|bis|to)\s*\d{1,2}\b"
)
_SPLIT_COLLECTION_SUFFIX_RE = re.compile(
    r"(?i)\s+\b(?:collection|trilogie|trilogy|tetralogie|quadrilogy|anthology|box\s*set|boxset|complete|pack|filmreihe|reihe|saga)\b$"
)
_SPLIT_STOP_WORDS = {"teil", "part", "film", "movie", "video", "disc", "disk", "dvd"}


def _is_temp_media_name(name):
    lower = str(name or "").lower()
    return (
        lower.endswith("_neu.mkv")
        or lower.endswith(".mwtmp")
        or ".mwtmp." in lower
        or lower.endswith(".part")
    )


def _derive_split_project_base_name(project: str, rel_file: str) -> str:
    """Derive a context-preserving target folder name when splitting a video out of a pack."""
    rel_norm = str(rel_file or "").replace("\\", "/").strip("/")
    segments = [seg for seg in rel_norm.split("/") if seg]
    file_basename = segments[-1] if segments else str(rel_file or "")
    video_stem = os.path.splitext(file_basename)[0] or file_basename
    sub_dirs = segments[:-1]

    folder_candidates = list(reversed(sub_dirs))
    if project:
        folder_candidates.append(project)

    context_title = ""
    for cand in folder_candidates:
        cand_stripped = str(cand or "").strip()
        if not cand_stripped:
            continue
        if cand_stripped.lower() in _GENERIC_SPLIT_DIR_NAMES:
            continue
        if _DISC_DIR_RE.match(cand_stripped):
            continue
        # Ignore obfuscated single-token folder names without separators
        if not any(sep in cand_stripped for sep in (".", "_", "-", " ")) and len(cand_stripped) >= 10:
            continue

        work = _SPLIT_RANGE_TAG_RE.sub("", cand_stripped)
        cleaned = clean_scene_tags(clean_scene_tags(work))
        while True:
            stripped = _SPLIT_COLLECTION_SUFFIX_RE.sub("", cleaned).strip(" ._-")
            if stripped == cleaned or len(stripped) < 2:
                break
            cleaned = stripped
        if len(cleaned) >= 2:
            context_title = cleaned
            break

    video_clean = clean_scene_tags(video_stem)
    video_words = [
        word for word in re.findall(r"[A-Za-zÄÖÜäöüß]{3,}", video_clean)
        if word.lower() not in _SPLIT_STOP_WORDS
    ]
    video_has_year = bool(re.search(r"(?<![A-Za-z0-9])(19|20)\d{2}(?![A-Za-z0-9])", video_stem))
    video_has_sxxexx = bool(re.search(r"(?i)(?<!\d)s\d{1,2}e\d{1,3}(?!\d)", video_stem))
    has_sep = any(sep in video_stem for sep in (" ", ".", "_", "-"))
    already_has_context = bool(context_title and context_title.lower() in video_clean.lower())
    stands_alone = (
        already_has_context
        or (len(video_words) >= 1 and (video_has_year or video_has_sxxexx))
        or (len(video_words) >= 2 and has_sep)
    )

    candidate = video_stem
    if context_title and not stands_alone:
        disc_seg = sub_dirs[-1] if sub_dirs and _DISC_DIR_RE.match(sub_dirs[-1]) else ""
        if disc_seg and disc_seg.lower() not in video_stem.lower():
            candidate = f"{context_title} - {disc_seg} - {video_stem}"
        else:
            candidate = f"{context_title} - {video_stem}"

    cleaned_candidate = limit_filename_length(sanitize_filename(candidate)).strip(" .")
    if not cleaned_candidate:
        cleaned_candidate = limit_filename_length(sanitize_filename(video_stem)).strip(" .") or "Projekt"
    return cleaned_candidate


def _collect_project_videos_for_split(source_dir_abs, inbox_root_abs):
    """Collect regular non-symlink, non-dotfile, non-temp video files inside source_dir_abs."""
    collected = []

    def _on_walk_error(err):
        log_message(f"❌ Quellordner konnte beim Aufteilen nicht vollständig gelesen werden ({source_dir_abs}): {err}")
        raise err

    for root, dirs, files in os.walk(source_dir_abs, followlinks=False, onerror=_on_walk_error):
        dirs[:] = [
            dname for dname in dirs
            if not dname.startswith(".") and not os.path.islink(os.path.join(root, dname))
        ]
        for fname in files:
            if fname.startswith(".") or _is_temp_media_name(fname):
                continue
            fpath = os.path.join(root, fname)
            if os.path.islink(fpath) or not os.path.isfile(fpath):
                continue
            if os.path.splitext(fname)[1].lower() not in GROUP_VIDEO_EXTENSIONS:
                continue
            try:
                fsize = os.path.getsize(fpath)
            except OSError as exc:
                rel_to_source = os.path.relpath(fpath, source_dir_abs).replace("\\", "/")
                log_message(f"❌ Videogröße konnte beim Aufteilen nicht ermittelt werden ({fpath}): {exc}")
                raise OSError(f"Dateigröße von {rel_to_source} konnte nicht ermittelt werden: {exc}") from exc
            rel_to_inbox = os.path.relpath(fpath, inbox_root_abs).replace("\\", "/")
            collected.append((fpath, rel_to_inbox, fsize))
    return collected


def _is_source_dir_exhausted_for_quarantine(source_dir_abs, inbox_root_abs, pre_move_sample_reals):
    """Return True iff source_dir_abs has no remaining non-sample videos, symlinks, temp files, or hidden videos."""
    walk_failed = False
    remaining_videos = []

    def _on_walk_error(err):
        nonlocal walk_failed
        walk_failed = True
        log_message(f"⚠️ Fehler beim Prüfen des Quellordners {source_dir_abs}: {err}")

    for root, dirs, files in os.walk(source_dir_abs, followlinks=False, onerror=_on_walk_error):
        if walk_failed:
            return False
        rel_root = os.path.relpath(root, source_dir_abs).replace("\\", "/")
        in_hidden_dir = rel_root != "." and any(seg.startswith(".") for seg in rel_root.split("/") if seg)
        for dname in dirs:
            if os.path.islink(os.path.join(root, dname)):
                return False
        for fname in files:
            fpath = os.path.join(root, fname)
            if os.path.islink(fpath):
                return False
            if _is_temp_media_name(fname):
                return False
            if os.path.splitext(fname)[1].lower() in GROUP_VIDEO_EXTENSIONS:
                if fname.startswith(".") or in_hidden_dir:
                    return False
                try:
                    fsize = os.path.getsize(fpath)
                except OSError:
                    return False
                rel_to_inbox = os.path.relpath(fpath, inbox_root_abs).replace("\\", "/")
                remaining_videos.append((fpath, rel_to_inbox, fsize))

    if walk_failed:
        return False
    if not remaining_videos:
        return True

    fallback_samples = find_sample_video_files([(rel_v, sz) for _, rel_v, sz in remaining_videos])
    for fpath, rel_v, _ in remaining_videos:
        if os.path.realpath(fpath) not in pre_move_sample_reals and rel_v not in fallback_samples:
            return False
    return True


@project_api.route('/split-project-file', methods=['POST'])
def handle_api_split_project_file():
    try:
        params = request.get_json(silent=True) or {}
    except Exception:
        params = {}
    if not isinstance(params, dict):
        params = {}

    project = str(params.get("project") or "").strip()
    file_name = params.get("file_name")
    split_all = bool(params.get("split_all", False))

    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    if not inbox_root or not os.path.isdir(inbox_root):
        return jsonify({"status": "error", "error": "Inbox-Verzeichnis ist nicht konfiguriert."}), 400

    inbox_root_abs = os.path.abspath(inbox_root)
    inbox_real = os.path.realpath(inbox_root_abs)

    if project == "__inbox_recursive__":
        return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Quell-Pfad."}), 400

    if project:
        if "/" in project or "\\" in project or project in (".", "..") or project.startswith("."):
            return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Quell-Pfad."}), 400
        raw_source_dir = os.path.join(inbox_root_abs, project)
        if os.path.islink(raw_source_dir):
            return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Quell-Pfad."}), 400
        if not os.path.isdir(raw_source_dir):
            return jsonify({"status": "error", "error": f"Projektordner {project} existiert nicht."}), 404
        source_dir_abs = os.path.abspath(raw_source_dir)
        source_real = os.path.realpath(source_dir_abs)
        try:
            in_inbox = os.path.commonpath([source_real, inbox_real]) == inbox_real and source_real != inbox_real
        except ValueError:
            in_inbox = False
        if not in_inbox:
            return jsonify({"status": "error", "error": "Ungültiger oder unzulässiger Quell-Pfad."}), 400

        from gui.core.jobs import get_claimed_inbox_top_folders
        claimed_folders = {c.lower() for c in get_claimed_inbox_top_folders() if isinstance(c, str)}
        if project.lower() in claimed_folders:
            return jsonify({
                "status": "error",
                "error": "Projekt wird derzeit verarbeitet oder wartet in der Warteschlange.",
            }), 409
    else:
        if split_all:
            return jsonify({"status": "error", "error": "Sammel-Aufteilung erfordert einen Projektordner."}), 400
        source_dir_abs = inbox_root_abs
        source_real = inbox_real

    # Pre-move sample detection (preserves Criterion-2 sample classification across moves)
    collected_videos = []
    pre_move_sample_reals = set()
    if project:
        try:
            collected_videos = _collect_project_videos_for_split(source_dir_abs, inbox_root_abs)
        except OSError as exc:
            return jsonify({
                "status": "error",
                "error": f"Projektordner konnte vor dem Aufteilen nicht vollständig gelesen werden: {exc}",
            }), 500
        sample_relpaths = find_sample_video_files([(rel_v, sz) for _, rel_v, sz in collected_videos])
        pre_move_sample_reals = {
            os.path.realpath(fpath)
            for fpath, rel_v, _ in collected_videos
            if rel_v in sample_relpaths
        }

    target_video_paths = []
    if split_all:
        non_sample_paths = [
            fpath for fpath, _, _ in collected_videos
            if os.path.realpath(fpath) not in pre_move_sample_reals
        ]
        non_sample_paths.sort(key=lambda p: os.path.relpath(p, inbox_root_abs).replace("\\", "/").lower())
        if len(non_sample_paths) < 2:
            return jsonify({
                "status": "error",
                "error": "Ordner enthält weniger als 2 Hauptvideos zum Aufteilen.",
            }), 400
        target_video_paths = [
            (fpath, os.path.relpath(fpath, source_dir_abs).replace("\\", "/"))
            for fpath in non_sample_paths
        ]
    else:
        if not file_name or not isinstance(file_name, str):
            return jsonify({"status": "error", "error": "Kein Dateiname angegeben."}), 400

        rel_norm = file_name.replace("\\", "/").strip()
        if not rel_norm or rel_norm.startswith("/"):
            return jsonify({"status": "error", "error": "Ungültiger Dateiname."}), 400
        segments = rel_norm.split("/")
        if ":" in segments[0] or any(seg in ("", ".", "..") or seg.startswith(".") for seg in segments):
            return jsonify({"status": "error", "error": "Ungültiger Dateiname."}), 400

        cur_path = source_dir_abs
        for seg in segments:
            cur_path = os.path.join(cur_path, seg)
            if os.path.islink(cur_path):
                return jsonify({"status": "error", "error": "Ungültiger Dateiname."}), 400

        source_file_path = os.path.abspath(cur_path)
        if not os.path.exists(source_file_path):
            return jsonify({"status": "error", "error": f"Datei {rel_norm} existiert nicht im Projekt."}), 404
        if not os.path.isfile(source_file_path):
            return jsonify({"status": "error", "error": "Ungültiger Dateiname."}), 400

        file_real = os.path.realpath(source_file_path)
        try:
            in_source = os.path.commonpath([file_real, source_real]) == source_real and file_real != source_real
        except ValueError:
            in_source = False
        if not in_source:
            return jsonify({"status": "error", "error": "Ungültiger Dateiname."}), 400

        base_fname = os.path.basename(source_file_path)
        if os.path.splitext(base_fname)[1].lower() not in GROUP_VIDEO_EXTENSIONS or _is_temp_media_name(base_fname):
            return jsonify({"status": "error", "error": "Ungültige oder nicht unterstützte Videodatei."}), 400

        pre_move_sample_reals.discard(file_real)
        target_video_paths = [(source_file_path, "/".join(segments))]

    new_projects = []
    source_quarantined = False
    filesystem_changed = False

    try:
        existing_lower = {entry.lower() for entry in os.listdir(inbox_root_abs)}

        for source_file_path, rel_to_source in target_video_paths:
            safe_basename = os.path.basename(source_file_path)
            file_parent_dir = os.path.dirname(source_file_path)
            base_name, _ = os.path.splitext(safe_basename)
            if not base_name:
                base_name = safe_basename

            files_to_move = []
            for entry in sorted(os.listdir(file_parent_dir)):
                if entry.startswith("."):
                    continue
                entry_path = os.path.join(file_parent_dir, entry)
                if os.path.islink(entry_path) or not os.path.isfile(entry_path):
                    continue
                if entry == safe_basename:
                    files_to_move.append(entry)
                elif entry.startswith(base_name + ".") or entry.startswith(base_name + "-"):
                    entry_ext = os.path.splitext(entry)[1].lower()
                    if entry_ext not in GROUP_VIDEO_EXTENSIONS and not _is_temp_media_name(entry):
                        files_to_move.append(entry)

            if safe_basename not in files_to_move:
                return jsonify({"status": "error", "error": "Keine Dateien zum Verschieben gefunden."}), 404

            target_base = _derive_split_project_base_name(project, rel_to_source)
            new_project_name = target_base
            counter = 1
            while (
                new_project_name.lower() in existing_lower
                or os.path.exists(os.path.join(inbox_root_abs, new_project_name))
            ):
                new_project_name = f"{target_base}_{counter}"
                counter += 1

            new_project_dir = os.path.join(inbox_root_abs, new_project_name)
            os.makedirs(new_project_dir, exist_ok=True)
            filesystem_changed = True
            existing_lower.add(new_project_name.lower())

            for fname in files_to_move:
                src = os.path.join(file_parent_dir, fname)
                dst = os.path.join(new_project_dir, fname)
                shutil.move(src, dst)
                filesystem_changed = True
                log_message(f"Moved {src} to {dst}")

            new_projects.append(new_project_name)
            log_message(
                f"✂️ Datei {rel_to_source} erfolgreich in das Projekt {new_project_name} abgespalten "
                f"(insgesamt {len(files_to_move)} Dateien)."
            )

        if project and source_real != inbox_real and os.path.isdir(source_dir_abs):
            if _is_source_dir_exhausted_for_quarantine(source_dir_abs, inbox_root_abs, pre_move_sample_reals):
                try:
                    trash.send_to_trash(source_dir_abs, force=True)
                    source_quarantined = True
                    log_message(f"🗑️ Quellordner in Quarantäne verschoben, da keine Hauptvideos mehr enthalten: {project}")
                except Exception as trash_err:
                    log_message(f"⚠️ Fehler beim Verschieben des erschöpften Quellordners {project} in Quarantäne: {trash_err}")

        return jsonify({
            "status": "success",
            "new_project": new_projects[0],
            "new_projects": new_projects,
            "source_quarantined": bool(source_quarantined),
        })
    except Exception as e:
        log_message(f"❌ Fehler bei handle_api_split_project_file: {e}")
        return jsonify({"status": "error", "error": str(e)}), 500
    finally:
        if filesystem_changed or len(new_projects) >= 1:
            invalidate_inbox_cache()



import os
import re
import time
from flask import Blueprint, request, jsonify
from gui.core.utils import load_settings, load_show_profile, clean_show_name
import gui.core.media as media
import gui.core.trash as trash

_INBOX_CACHE_TTL = 60
_inbox_cache = {}
_inbox_cache_time = 0
_inbox_cache_codecs_complete = True
_inbox_generation = 0
_last_inbox_updated_at = 0
_inbox_state_lock = threading.Lock()
_inbox_inflight_probes = {}
_active_scans_count = 0


def _get_inbox_codec_cache_path():
    from gui.core.persistence import get_data_dir_path
    return os.path.join(get_data_dir_path(), "inbox_codec_cache.json")


def _load_inbox_codec_cache():
    cache_path = _get_inbox_codec_cache_path()
    if not os.path.exists(cache_path):
        return {}
    try:
        with open(cache_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception as e:
        log_message(f"⚠️ Codec-Cache konnte nicht geladen werden ({cache_path}): {e}")
        return {}


def _save_inbox_codec_cache(cache_dict):
    cache_path = _get_inbox_codec_cache_path()
    os.makedirs(os.path.dirname(cache_path) or ".", exist_ok=True)
    tmp_path = f"{cache_path}.{os.getpid()}.{threading.get_ident()}.tmp"
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(cache_dict, f, indent=2, sort_keys=True)
        os.replace(tmp_path, cache_path)
    except Exception as e:
        log_message(f"⚠️ Codec-Cache konnte nicht gespeichert werden ({cache_path}): {e}")
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def _valid_cached_codec(entry, mtime_ns, fsize):
    c = entry.get("codec") if isinstance(entry, dict) else None
    if isinstance(entry, dict) and mtime_ns is not None and entry.get("mtime_ns") == mtime_ns and entry.get("size") == fsize and isinstance(c, str) and c.strip():
        return c.strip().lower()
    return None


def invalidate_inbox_cache(clear_codec_cache=False):
    global _inbox_cache, _inbox_cache_time, _inbox_cache_codecs_complete, _inbox_generation
    with _inbox_state_lock:
        _inbox_generation += 1
        _inbox_cache = []
        _inbox_cache_time = 0
        _inbox_cache_codecs_complete = True
        _inbox_inflight_probes.clear()
        if clear_codec_cache and os.path.exists(_get_inbox_codec_cache_path()):
            _save_inbox_codec_cache({})
    try:
        from gui.core.cleanup import invalidate_cleanup_suggest_cache
        invalidate_cleanup_suggest_cache()
    except Exception as exc:
        log_message(f"⚠️ Cleanup-Vorschlags-Cache konnte nicht invalidiert werden: {exc}")


def _probe_file_single_flight(start_gen, vf, rel_vf, mtime_ns, fsize):
    probe_key = (start_gen, rel_vf, mtime_ns, fsize)
    with _inbox_state_lock:
        entry = _inbox_inflight_probes.get(probe_key)
        is_leader = entry is None
        if is_leader:
            entry = {"event": threading.Event(), "result": None}
            _inbox_inflight_probes[probe_key] = entry
    if is_leader:
        try:
            raw_codec = media.get_video_codec(vf)
            entry["result"] = raw_codec.strip().lower() if isinstance(raw_codec, str) and raw_codec.strip() else None
        except Exception as e:
            log_message(f"⚠️ Fehler bei der Codec-Prüfung ({vf}): {e}")
            entry["result"] = None
        finally:
            if entry["result"] is None:
                with _inbox_state_lock:
                    if _inbox_inflight_probes.get(probe_key) is entry:
                        del _inbox_inflight_probes[probe_key]
            entry["event"].set()
    else:
        entry["event"].wait()
    return entry["result"]

def clean_scene_tags(name):
    if not name:
        return ""

    unambiguous_keywords = {
        '1080p', '720p', '2160p', '4k', 'x264', 'x265', 'hevc', 'h264', 'bluray',
        'web-dl', 'webdl', 'hdtv', 'bdrip', 'webrip', 'brrip', 'repack', 'proper',
        'blurayrip', 'uhd', 'truehd', 'hdr', '10bit', 'fhd'
    }

    contextual_keywords = {
        'german', 'deutsch', 'french', 'english', 'eng', 'dubbed', 'subbed',
        'multi', 'dl', 'dual', 'atmos', 'dts', 'ac3', 'aac', 'dd51', 'dd5',
        'custom', 'untouched', 'patched', 'retail', 'web', 'hdtvrip', 'hq'
    }

    all_keywords = unambiguous_keywords.union(contextual_keywords)

    def is_year(w):
        w_clean = w.lower().strip("()[]{}")
        return bool(re.match(r'^(19\d\d|20\d\d)$', w_clean))

    def is_keyword(w):
        w_clean = w.lower().strip("()[]{}")
        return w_clean in all_keywords or is_year(w)

    normalized = name.replace(".", " ").replace("_", " ").replace("-", " ")
    words = normalized.split()
    cut_index = len(words)

    for i, w in enumerate(words):
        w_clean = w.lower().strip("()[]{}")

        # 1. Jahr gefunden -> Schnitt direkt nach dem Jahr, wenn alle Folgewörter ab i+1 Keywords/Jahre sind
        if is_year(w):
            all_following_are_keywords = True
            for w_next in words[i+1:]:
                if not is_keyword(w_next):
                    all_following_are_keywords = False
                    break
            if all_following_are_keywords:
                cut_index = i + 1
                break

        # 2. Eindeutiges Keyword gefunden -> Schnitt direkt hier
        if w_clean in unambiguous_keywords:
            cut_index = i
            break

        # 3. Kontextuelles Keyword gefunden -> Schnitt nur, wenn ab hier alles Keywords/Jahre sind
        if w_clean in contextual_keywords:
            all_following_are_keywords = True
            for w_next in words[i:]:
                if not is_keyword(w_next):
                    all_following_are_keywords = False
                    break
            if all_following_are_keywords:
                cut_index = i
                break

    cleaned_words = words[:cut_index]
    cleaned_name = " ".join(cleaned_words).strip()
    if len(cleaned_name) < 2:
        return name.replace(".", " ").replace("_", " ").replace("-", " ").strip()
    return cleaned_name

def get_cleaner_suggested_query(folder_name, video_name_no_ext):
    """
    Entscheidet, ob der Videodateiname (ohne Extension) ein besserer Suchbegriff ist als der Ordnername.
    Liefert den bevorzugten Namen zurück.
    """
    if not video_name_no_ext:
        return clean_scene_tags(folder_name)

    # Abgespaltene Ordner nach dem Muster "<Kontexttitel> - <Dateistamm>" behalten ihren Kontexttitel
    if folder_name and folder_name.lower().endswith(" - " + video_name_no_ext.lower()):
        prefix = folder_name[:-(len(video_name_no_ext) + 3)].strip()
        cleaned_prefix = clean_scene_tags(prefix)
        if len(cleaned_prefix) >= 2:
            return cleaned_prefix

    # Heuristik 0: Generische Ordnernamen immer durch Videonamen ersetzen
    generic_names = {
        'neuer ordner', 'new folder', 'downloads', 'download',
        'film', 'movie', 'video', 'unbenannt', 'untitled'
    }
    # Bereinige Ordnernamen für die Prüfung (Zahlen, Klammern und Striche entfernen)
    folder_clean = re.sub(r'[\d\(\)\[\]\{\}\-\_]', '', folder_name).lower().strip()
    if folder_clean in generic_names or not folder_clean:
        return clean_scene_tags(video_name_no_ext)

    scene_keywords = {
        '1080p', '720p', '2160p', '4k', 'x264', 'x265', 'hevc', 'h264', 'bluray',
        'web-dl', 'webdl', 'dts', 'dd5.1', 'hdtv', 'aac', 'ac3', 'bdrip', 'webrip',
        'brrip', 'multi', 'dl', 'dual', 'atmos'
    }

    # Bereinigen und in Lowercase umwandeln
    fn_lower = folder_name.lower()
    vn_lower = video_name_no_ext.lower()

    # Zähle Scene-Keywords
    fn_kw_count = sum(1 for kw in scene_keywords if kw in fn_lower)
    vn_kw_count = sum(1 for kw in scene_keywords if kw in vn_lower)

    # Prüfen, ob eine Jahreszahl (19xx oder 20xx) vorhanden ist
    year_pattern = re.compile(r'\b(19|20)\d{2}\b')
    fn_has_year = bool(year_pattern.search(folder_name))
    vn_has_year = bool(year_pattern.search(video_name_no_ext))

    # Heuristik 1: Wenn der Ordnername Scene-Keywords enthält, der Videodateiname aber keine (oder weniger)
    if fn_kw_count > vn_kw_count:
        return clean_scene_tags(video_name_no_ext)

    # Heuristik 2: Wenn der Videodateiname ein Jahr enthält, der Ordnername aber nicht
    if vn_has_year and not fn_has_year:
        return clean_scene_tags(video_name_no_ext)

    # Heuristik 3: Wenn der Videodateiname ein Jahr in Klammern wie " (2000)" enthält (sehr typisch für saubere Namen)
    if re.search(r'\(\d{4}\)', video_name_no_ext):
        return clean_scene_tags(video_name_no_ext)

    # Heuristik 4: Wenn der Ordnername extrem lang und unleserlich ist (aber keinen kryptischen Ein-Token-Dateinamen bevorzugen)
    fn_has_sep = any(sep in folder_name for sep in (' ', '.', '_', '-'))
    vn_has_sep = any(sep in video_name_no_ext for sep in (' ', '.', '_', '-'))
    if (
        len(folder_name) > 40
        and len(video_name_no_ext) < len(folder_name) - 10
        and not (fn_has_sep and not vn_has_sep and not vn_has_year)
    ):
        return clean_scene_tags(video_name_no_ext)

    # Fallback
    return clean_scene_tags(folder_name)

def _filter_emptied_group_sample_folders(suggestions: list) -> list:
    """
    Live-read filter (executed outside _inbox_state_lock) hiding sample-only source
    subfolders whose main video belongs to an active or already-step0-renamed
    files[] group job, without poisoning _inbox_cache or hiding unclaimed sample folders.
    """
    if not suggestions:
        return []
    from gui.core.jobs import get_claimed_group_source_top_folders_lower
    claimed_folders = get_claimed_group_source_top_folders_lower()
    if not claimed_folders:
        return list(suggestions)
    filtered = []
    for suggestion in suggestions:
        if (
            isinstance(suggestion, dict)
            and suggestion.get("is_dir") is True
            and int(suggestion.get("video_count") or 0) > 0
            and len(suggestion.get("video_filenames") or []) == 0
            and str(suggestion.get("project") or "").strip().lower() in claimed_folders
        ):
            continue
        filtered.append(suggestion)
    return filtered


def get_inbox_suggestions(phase="full", force=False):
    global _inbox_cache, _inbox_cache_time, _inbox_cache_codecs_complete, _last_inbox_updated_at, _active_scans_count
    normalized_phase = "structure" if str(phase or "full").strip().lower() == "structure" else "full"
    force = bool(force)
    now = time.time()

    cached_result = None
    start_gen = 0
    with _inbox_state_lock:
        if not force and _inbox_cache_time > 0 and isinstance(_inbox_cache, list) and (now - _inbox_cache_time < _INBOX_CACHE_TTL):
            if normalized_phase == "structure" or _inbox_cache_codecs_complete:
                _last_inbox_updated_at = _inbox_cache_time
                cached_result = list(_inbox_cache)
        if cached_result is None:
            if force:
                for k in list(_inbox_inflight_probes.keys()):
                    if _inbox_inflight_probes[k]["event"].is_set():
                        del _inbox_inflight_probes[k]
            start_gen = _inbox_generation
            _active_scans_count += 1

    if cached_result is not None:
        return _filter_emptied_group_sample_folders(cached_result)

    try:
        scanned = _scan_inbox_suggestions(normalized_phase, force, start_gen, now)
    finally:
        with _inbox_state_lock:
            _active_scans_count -= 1
            if _active_scans_count <= 0:
                _active_scans_count = 0
                _inbox_inflight_probes.clear()
    return _filter_emptied_group_sample_folders(scanned)


def _scan_inbox_suggestions(normalized_phase, force, start_gen, now):
    global _inbox_cache, _inbox_cache_time, _inbox_cache_codecs_complete, _last_inbox_updated_at
    from concurrent.futures import ThreadPoolExecutor

    settings = load_settings()
    inbox_dir = settings.get("inbox_dir")
    
    if not inbox_dir or not os.path.exists(inbox_dir):
        with _inbox_state_lock:
            _last_inbox_updated_at = now
            if _inbox_generation == start_gen and not (normalized_phase == "structure" and force):
                _inbox_cache = []
                _inbox_cache_time = now
                _inbox_cache_codecs_complete = True
        return []
        
    disk_codec_cache = {} if force else _load_inbox_codec_cache()
    updated_codec_cache = {}
    all_vf_stats = {}
    seen_video_relpaths = set()
    codec_cache_dirty = False
    suggestions = []
    video_exts = GROUP_VIDEO_EXTENSIONS
    from gui.core.collection_matcher import split_showcase_for_project
    from gui.core.collections import list_collections
    local_collection_names = [str(c.get("name") or "").strip() for c in list_collections() if isinstance(c, dict) and str(c.get("name") or "").strip()]

    for item in os.listdir(inbox_dir):
        if item.startswith('.') or item.lower().endswith('_neu.mkv'):
            continue

        full_path = os.path.join(inbox_dir, item)
        if os.path.islink(full_path):
            continue
        is_dir = os.path.isdir(full_path)

        if not is_dir:
            ext = os.path.splitext(item)[1].lower()
            if ext not in video_exts:
                continue

        # Count and collect all videos
        video_files = []
        nfo_files = []
        group_video_files = []

        if is_dir:
            for root, dirs, files in os.walk(full_path, followlinks=False):
                dirs[:] = [
                    d for d in dirs
                    if not d.startswith('.') and not os.path.islink(os.path.join(root, d))
                ]
                for f in files:
                    if not f.startswith('.') and not f.lower().endswith('_neu.mkv'):
                        fpath = os.path.join(root, f)
                        if os.path.islink(fpath):
                            continue
                        f_ext = os.path.splitext(f)[1].lower()
                        if f_ext in video_exts:
                            video_files.append(fpath)
                            group_video_files.append(fpath)
                        elif f_ext == '.nfo':
                            nfo_files.append(fpath)
        else:
            video_files.append(full_path)

        video_count = len(video_files)
        if video_count == 0:
            continue

        # Compute total_size and modified_at via os.stat over video_files
        total_size = 0
        mtimes = []
        vf_stats = {}
        for vf in video_files:
            rel_vf = os.path.relpath(vf, inbox_dir).replace('\\', '/')
            seen_video_relpaths.add(rel_vf)
            try:
                st = os.stat(vf)
                total_size += st.st_size
                mtimes.append(st.st_mtime)
                mtime_ns = getattr(st, "st_mtime_ns", int(st.st_mtime * 1_000_000_000))
                vf_stats[vf] = (rel_vf, int(mtime_ns), int(st.st_size))
            except OSError as e:
                log_message(f"⚠️ Datei konnte für Größen-/Datums-Berechnung nicht gelesen werden ({vf}): {e}")
                vf_stats[vf] = (rel_vf, None, None)

        modified_at = int(max(mtimes)) if mtimes else None

        non_sample_group_videos = []
        sample_relpaths = set()
        if is_dir and group_video_files:
            group_videos_with_sizes = []
            for gvf in group_video_files:
                try:
                    gvf_size = os.path.getsize(gvf)
                except OSError as e:
                    log_message(f"⚠️ Datei konnte für Einzelvideo-Erkennung nicht gelesen werden ({gvf}): {e}")
                    gvf_size = 0
                rel_gvf = os.path.relpath(gvf, inbox_dir).replace('\\', '/')
                group_videos_with_sizes.append((rel_gvf, gvf_size))
            sample_relpaths = find_sample_video_files(group_videos_with_sizes)
            non_sample_group_videos = [
                gvf for gvf, (rel_gvf, _) in zip(group_video_files, group_videos_with_sizes)
                if rel_gvf not in sample_relpaths
            ]

        # Check codecs for non-sample video files using persistent (relpath, mtime_ns, size) cache
        has_inefficient = False
        codec_checked = True
        files_to_check = non_sample_group_videos if (is_dir and non_sample_group_videos) else video_files
        cached_codecs = []
        files_needing_probe = []

        for vf in files_to_check:
            rel_vf, mtime_ns, fsize = vf_stats.get(vf, (os.path.relpath(vf, inbox_dir).replace('\\', '/'), None, None))
            all_vf_stats[rel_vf] = (mtime_ns, fsize)
            norm_cached = None if force else _valid_cached_codec(disk_codec_cache.get(rel_vf), mtime_ns, fsize)
            if norm_cached is not None:
                cached_codecs.append(norm_cached)
                updated_codec_cache[rel_vf] = {"mtime_ns": mtime_ns, "size": fsize, "codec": norm_cached}
            else:
                files_needing_probe.append(vf)

        if not files_needing_probe:
            codec_checked = True
            has_inefficient = any(c and not is_efficient_video_codec(c) for c in cached_codecs)
        elif normalized_phase == "structure":
            codec_checked = False
            has_inefficient = any(c and not is_efficient_video_codec(c) for c in cached_codecs)
        else:
            try:
                def _probe_one(target_vf):
                    r_vf, m_ns, f_sz = vf_stats.get(target_vf, (os.path.relpath(target_vf, inbox_dir).replace('\\', '/'), None, None))
                    return _probe_file_single_flight(start_gen, target_vf, r_vf, m_ns, f_sz)

                with ThreadPoolExecutor(max_workers=4) as executor:
                    probed_codecs = list(executor.map(_probe_one, files_needing_probe))
            except Exception as e:
                log_message(f"⚠️ Fehler bei der Codec-Prüfung in der Inbox-Analyse: {e}")
                probed_codecs = [None] * len(files_needing_probe)

            valid_probed_codecs = []
            for vf, probed_codec in zip(files_needing_probe, probed_codecs):
                norm_probed = probed_codec.strip().lower() if isinstance(probed_codec, str) and probed_codec.strip() else None
                if norm_probed is not None:
                    valid_probed_codecs.append(norm_probed)
                    rel_vf, mtime_ns, fsize = vf_stats.get(vf, (None, None, None))
                    if rel_vf and mtime_ns is not None and fsize is not None:
                        updated_codec_cache[rel_vf] = {"mtime_ns": mtime_ns, "size": fsize, "codec": norm_probed}
                        codec_cache_dirty = True

            codec_checked = len(valid_probed_codecs) == len(files_needing_probe)
            has_inefficient = any(c and not is_efficient_video_codec(c) for c in (cached_codecs + valid_probed_codecs))
            
        # Check NFO files for Doku keywords
        is_doku = False
        if "doku" in item.lower() or "dokumentation" in item.lower() or "documentary" in item.lower():
            is_doku = True
            
        if not is_doku:
            for nfo_p in nfo_files:
                if os.path.exists(nfo_p):
                    try:
                        with open(nfo_p, 'r', encoding='utf-8', errors='ignore') as nfo_f:
                            content = nfo_f.read().lower()
                            if "doku" in content or "dokumentation" in content or "documentary" in content:
                                is_doku = True
                                break
                    except Exception as e:
                        log_message(f"⚠️ NFO-Datei für Doku-Erkennung nicht lesbar: {e}")
                        
        # Determine suggested search query & check obfuscation
        folder_base = item if is_dir else os.path.splitext(item)[0]
        suggested_query = folder_base
        is_obfuscated = False
        
        separators = {'.', '_', '-', ' '}
        has_separator = any(c in folder_base for c in separators)
        if not has_separator and len(folder_base) >= 10:
            is_obfuscated = True
            
        query_source_item = item
        detected_collection_prefix = None
        video_base_no_ext = os.path.splitext(os.path.basename(video_files[0]))[0] if video_files else ""
        is_ctx_split = bool(is_dir and video_base_no_ext and item.lower().endswith(" - " + video_base_no_ext.lower()))
        eff_folder, eff_video = folder_base, video_base_no_ext
        if video_count <= 1:
            detected_collection_prefix, eff_folder, eff_video = split_showcase_for_project(folder_base, video_base_no_ext, is_context_split=is_ctx_split, local_names=local_collection_names)
            if detected_collection_prefix:
                suggested_query = query_source_item = eff_folder
        if video_files:
            suggested_query = get_cleaner_suggested_query(eff_folder, eff_video)
            if is_ctx_split:
                prefix_candidate = item[:-(len(video_base_no_ext) + 3)].strip()
                if prefix_candidate:
                    query_source_item = prefix_candidate

        media_type = "movie"
        confidence = "low"
        profile_match = False
        profile = None

        # Determine media type via regex
        tv_pattern = re.compile(r'(?i)(s\d{1,2}e\d{1,2}|\b\d{1,2}x\d{2}\b|season\s*\d+|staffel\s*\d+|\bfolge\s*\d+|\bepisode\s*\d+)')
        doku_pattern = re.compile(r'(?i)(doku|documentary|dokumentation)')
        year_pattern = re.compile(r'(19|20)\d{2}')

        item_matches_tv = bool(tv_pattern.search(item))
        file_matches_tv = False
        for vf in files_to_check:
            rel_to_item = os.path.relpath(vf, full_path).replace('\\', '/') if is_dir else os.path.basename(vf)
            if tv_pattern.search(rel_to_item) or tv_pattern.search(os.path.basename(vf)):
                file_matches_tv = True
                break
        has_multi_videos = len(files_to_check) > 1

        if item_matches_tv or file_matches_tv or has_multi_videos:
            media_type = "tv"
            confidence = "medium" if (item_matches_tv or file_matches_tv) else "low"
            if item_matches_tv:
                match = tv_pattern.search(query_source_item)
                if match:
                    sliced = query_source_item[:match.start()].strip(' ._-')
                    if sliced:
                        suggested_query = sliced
            else:
                base_q = folder_base if (is_dir and not is_obfuscated and folder_base) else suggested_query
                match = tv_pattern.search(base_q)
                if match:
                    sliced = base_q[:match.start()].strip(' ._-')
                    if sliced:
                        base_q = sliced
                if base_q:
                    suggested_query = base_q
            if is_doku or doku_pattern.search(item):
                cleaned_doku = _clean_doku_suggested_query(suggested_query)
                if cleaned_doku:
                    suggested_query = cleaned_doku
        elif doku_pattern.search(item) or is_doku:
            media_type = "doku"
            confidence = "medium"
            cleaned_doku = _clean_doku_suggested_query(suggested_query)
            if cleaned_doku:
                suggested_query = cleaned_doku
        elif year_pattern.search(query_source_item):
            media_type = "movie"
            confidence = "medium"
            match = year_pattern.search(query_source_item)
            if match:
                sliced = query_source_item[:match.start()].strip(' ._-')
                if sliced:
                    suggested_query = sliced
            
        # Clean up query
        clean_query = clean_show_name(suggested_query)
        if clean_query:
            suggested_query = clean_query
            
        # Profile match (try exact first)
        prof = load_show_profile(suggested_query)
        
        # Fallback to simple fuzzy match if no exact match found
        if not prof or not prof.get("show_id"):
            from gui.core.utils import get_profiles_dir, resolve_confined_profile_path
            import gui.core.persistence as persistence
            pdir = get_profiles_dir()
            sq_lower = suggested_query.lower().replace("_", " ")
            sentinel = {"__mw_invalid_profile__": True}
            try:
                if pdir.rstrip("/\\") and os.path.islink(pdir.rstrip("/\\")):
                    log_message(f"⚠️ Profilordner '{pdir}' ist ein Symlink (nicht erlaubt), Fuzzy-Fallback übersprungen.")
                elif len(sq_lower) >= 4:
                    with persistence.profiles_lock:
                        for pf in sorted(os.listdir(pdir)):
                            if not pf.endswith(".json"):
                                continue
                            pf_name = pf[:-5].lower()
                            if not (sq_lower in pf_name or pf_name in sq_lower):
                                continue
                            try:
                                candidate_real = resolve_confined_profile_path(pdir, pf)
                            except ValueError:
                                continue
                            if not os.path.isfile(candidate_real) or os.path.islink(candidate_real):
                                continue
                            if os.path.islink(candidate_real + ".bak") or os.path.islink(candidate_real + ".tmp"):
                                continue
                            candidate_data = persistence.read_json_file(
                                candidate_real,
                                persistence.profiles_lock,
                                default_data=sentinel,
                            )
                            if not isinstance(candidate_data, dict) or "__mw_invalid_profile__" in candidate_data:
                                continue
                            prof = candidate_data
                            break
            except Exception as e:
                log_message(f"⚠️ Profil-Verzeichnis konnte nicht durchsucht werden: {e}")
                
        if prof and prof.get("show_id"):
            profile_match = True
            confidence = "high"
            profile = prof
            schema = str(prof.get("schema", "")).lower().strip()
            nas_dest = str(prof.get("nas_destination_id") or prof.get("destination_id") or "").strip()
            is_single_doku_schema = schema in ("doku", "doku-film", "doku_film", "einzeldoku")
            if nas_dest == "4":
                media_type = "tv"
                is_doku = True
            elif nas_dest == "3" or (is_single_doku_schema and nas_dest != "2"):
                media_type = "doku"
                is_doku = True
            elif schema == "anime":
                media_type = "anime"
            else:
                media_type = "tv"

        is_doku_flag = bool(
            is_doku
            or doku_pattern.search(item)
            or (profile_match and str((profile or {}).get("nas_destination_id") or (profile or {}).get("destination_id") or "") == "4")
        )

        # Build human-readable reasons for the suggestion (shown as badges in UI)
        reasons = []
        if profile_match:
            reasons.append("Profil gefunden")
        type_labels = {
            "tv": "Doku-Serie erkannt" if is_doku_flag else "Serie erkannt",
            "movie": "Film erkannt",
            "doku": "Doku erkannt",
            "anime": "Anime erkannt",
        }
        if media_type in type_labels:
            reasons.append(type_labels[media_type])
        if has_inefficient:
            reasons.append("Codec ineffizient (H.265 empfohlen)")

        suggestion_entry = {
            "project": item,
            "media_type": media_type,
            "is_doku": is_doku_flag,
            "confidence": confidence,
            "profile_match": profile_match,
            "profile": profile,
            "suggested_query": suggested_query,
            "detected_collection_prefix": detected_collection_prefix,
            "video_count": video_count,
            "has_inefficient_codec": has_inefficient,
            "codec_checked": codec_checked,
            "reasons": reasons,
            "modified_at": modified_at,
            "total_size": total_size,
            "is_dir": is_dir
        }

        sorted_sample_rel_to_proj = sorted(
            (
                os.path.relpath(os.path.join(inbox_dir, s_rel), full_path).replace("\\", "/")
                for s_rel in sample_relpaths
            ),
            key=lambda p: (p.lower(), p),
        )
        suggestion_entry["ignored_sample_count"] = len(sample_relpaths)
        suggestion_entry["ignored_samples"] = sorted_sample_rel_to_proj[:5]

        sorted_non_sample_videos = sorted(
            non_sample_group_videos,
            key=lambda p: os.path.relpath(p, inbox_dir).replace("\\", "/").lower(),
        )
        suggestion_entry["video_filenames"] = [os.path.basename(v) for v in sorted_non_sample_videos]
        suggestion_entry["video_relpaths"] = (
            [os.path.relpath(v, full_path).replace("\\", "/") for v in sorted_non_sample_videos]
            if is_dir else []
        )

        if is_dir and len(non_sample_group_videos) == 1:
            single_file = non_sample_group_videos[0]
            single_relpath = os.path.relpath(single_file, inbox_dir).replace('\\', '/')
            single_filename = os.path.basename(single_file)
            m = tv_pattern.search(single_filename)
            if m:
                raw_q = single_filename[:m.start()].strip(' ._-')
                clean_q = clean_show_name(raw_q)
                single_query = clean_q if clean_q else raw_q
            else:
                single_query = suggested_query

            suggestion_entry["single_video_relpath"] = single_relpath
            suggestion_entry["single_video_query"] = single_query

        suggestions.append(suggestion_entry)

    if any(rel_vf not in updated_codec_cache for rel_vf in disk_codec_cache):
        codec_cache_dirty = True

    codecs_complete = (
        False
        if (normalized_phase == "structure" and force)
        else all(bool(s.get("codec_checked", True)) for s in suggestions)
    )
    finished_ts = time.time()
    with _inbox_state_lock:
        if _inbox_generation == start_gen:
            _last_inbox_updated_at = finished_ts
            if normalized_phase == "full" and (codec_cache_dirty or force):
                merged_cache = {}
                if not force:
                    current_disk = _load_inbox_codec_cache()
                    for rel_vf, (m_ns, f_sz) in all_vf_stats.items():
                        c_norm = _valid_cached_codec(current_disk.get(rel_vf), m_ns, f_sz)
                        if c_norm is not None:
                            merged_cache[rel_vf] = {"mtime_ns": m_ns, "size": f_sz, "codec": c_norm}
                for rel_vf, entry in updated_codec_cache.items():
                    if rel_vf in seen_video_relpaths:
                        merged_cache[rel_vf] = entry
                _save_inbox_codec_cache(merged_cache)

            if not (normalized_phase == "structure" and force):
                if normalized_phase == "full" or not (
                    _inbox_cache_time > 0
                    and isinstance(_inbox_cache, list)
                    and _inbox_cache_codecs_complete
                    and not codecs_complete
                ):
                    _inbox_cache = suggestions
                    _inbox_cache_time = finished_ts
                    _inbox_cache_codecs_complete = codecs_complete

    return suggestions


def get_inbox_analyze_envelope(phase="full", force=False):
    normalized_phase = "structure" if str(phase or "full").strip().lower() == "structure" else "full"
    force = bool(force)
    suggestions = get_inbox_suggestions(phase=normalized_phase, force=force)
    if normalized_phase == "structure" and force:
        codecs_complete = False
    else:
        codecs_complete = all(bool(item.get("codec_checked", True)) for item in suggestions)
    updated_at = _inbox_cache_time if (_inbox_cache_time > 0 and not (normalized_phase == "structure" and force)) else (_last_inbox_updated_at or time.time())
    return {
        "suggestions": suggestions,
        "updated_at": updated_at,
        "codecs_complete": codecs_complete,
    }


@project_api.route('/inbox/analyze', methods=['GET'])
def api_inbox_analyze():
    try:
        phase_arg = (request.args.get("phase") or "full").strip().lower()
        phase = "structure" if phase_arg == "structure" else "full"
        force_arg = (request.args.get("force") or "").strip().lower()
        force = force_arg in ("1", "true", "yes")
        return jsonify(get_inbox_analyze_envelope(phase=phase, force=force))
    except Exception as e:
        import traceback
        err_trace = traceback.format_exc()
        log_message(f"❌ Fehler in /api/inbox/analyze: {e}\n{err_trace}")
        return jsonify({"error": str(e), "suggestions": []}), 500
