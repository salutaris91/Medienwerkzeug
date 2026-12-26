import os, sys, json, time, shutil, subprocess, urllib, threading, re, logging
from flask import Blueprint, request, jsonify, Response, send_from_directory
from gui.core.utils import load_settings, save_settings, clean_show_name, load_show_profile, save_show_profile, load_konv_history
from gui.core.helpers import *
from gui.core.helpers import log_queue
from gui.core.transfers import *
from gui.workers.processor import *
import gui.core.media as media
import gui.mw_metadata as mw_metadata

search_api = Blueprint('search_api', __name__)
_logger = logging.getLogger(__name__)

# Rate limiting & concurrency guard for CPU-intensive ffmpeg size estimation
ESTIMATE_RATE_LIMIT_MAX = 20
ESTIMATE_RATE_LIMIT_WINDOW_SECONDS = 60.0
_estimate_rate_limit_hits = {}
_estimate_rate_limit_lock = threading.Lock()
_estimate_concurrency_sem = threading.BoundedSemaphore(2)


def _check_estimate_rate_limit() -> bool:
    ip = request.remote_addr or "127.0.0.1"
    now = time.monotonic()
    with _estimate_rate_limit_lock:
        timestamps = [t for t in _estimate_rate_limit_hits.get(ip, []) if t > now - ESTIMATE_RATE_LIMIT_WINDOW_SECONDS]
        if len(timestamps) >= ESTIMATE_RATE_LIMIT_MAX:
            _estimate_rate_limit_hits[ip] = timestamps
            return False
        _estimate_rate_limit_hits[ip] = timestamps + [now]
        return True

# Global variables imported from processor
from gui.workers.processor import SYSTEM_STATUS



@search_api.route('/guess-season', methods=['GET', 'POST'])
def handle_api_guess_season():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    provider = params.get("provider")
    show_id = params.get("show_id")
    filenames = params.get("filenames", [])
    
    if not provider or not show_id:
        return jsonify({"error": "provider or show_id is missing"}), 400
        
    try:
        season = mw_metadata.guess_season(provider, show_id, filenames)
        return jsonify({"season": season})
    except Exception as e:
        print(f"Error guessing season: {e}")
        return jsonify({"season": None})



@search_api.route('/match-episodes', methods=['GET', 'POST'])
def handle_api_match_episodes():
    import re
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    provider = params.get("provider")
    show_id = params.get("show_id")
    season = params.get("season")
    filenames = params.get("filenames", [])
    
    if not provider or not show_id or not season:
        return jsonify({"error": "provider, show_id or season is missing"}), 400
        
    episodes = {}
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
    except mw_metadata.MetadataProviderUnavailable as e:
        print(f"Provider Error: {e}")
        return jsonify({"error": str(e), "status": "error"}), getattr(e, 'status_code', 503)
    except Exception as e:
        print(f"Error fetching episodes for matching: {e}")
        
    matches = {}
    def guess_ep_num(filename):
        clean_name = filename.lower()
        # 1. Parentheses/brackets check for absolute episode numbers first! E.g. (381) or [381]
        match = re.search(r'(?:\(|\[)(?:folge\s+)?(\d+)(?:\)|\])', clean_name)
        if match:
            return int(match.group(1))
            
        # s01e05
        match = re.search(r's\d+e(\d+)', clean_name)
        if match:
            return int(match.group(1))
        # 1x05
        match = re.search(r'\d+x(\d+)', clean_name)
        if match:
            return int(match.group(1))
        # ep 05 / episode 05
        match = re.search(r'ep(?:isode)?[.\s-]?(\d+)', clean_name)
        if match:
            return int(match.group(1))
        # isolated digits (excluding year range 1900-2100)
        without_ext = os.path.splitext(filename)[0]
        digit_matches = re.findall(r'\b\d+\b', without_ext)
        if digit_matches:
            for digit_str in digit_matches:
                val = int(digit_str)
                if 0 < val < 2000:
                    if 1950 <= val <= 2050:
                        continue
                    return val
        return None
        
    def get_words(text):
        words = set(re.findall(r'\w+', text.lower()))
        return {w for w in words if w not in ['der', 'die', 'das', 'in', 'im', 'teil', 'part', 'von', 'und', 'folge', 'episode']}
        
    def parse_season_episode(filename):
        clean_name = filename.lower()
        match = re.search(r's(\d+)e(\d+)', clean_name)
        if match:
            return int(match.group(1)), int(match.group(2))
        match = re.search(r'(?<!\d)(\d+)x(\d+)(?!\d)', clean_name)
        if match:
            return int(match.group(1)), int(match.group(2))
        norm_name = clean_name.replace('_', ' ')
        match = re.search(
            r'\b(?:staffel|season)[\s._-]*(\d{1,3})\b.{0,40}?\b(?:folge|episode|ep)[\s._-]*(\d{1,4})\b',
            norm_name,
            re.IGNORECASE,
        )
        if match:
            return int(match.group(1)), int(match.group(2))
        return None

    for file in filenames:
        basename = os.path.basename(file)
        clean_name = basename.lower()

        # R4a: Bracket numbers in 1900-2100 are years, not absolute episode numbers.
        # But bracket numbers outside 1900-2100 have priority over season/episode matching.
        has_bracket_abs_num = False
        for b_match in re.finditer(r'(?:\(|\[)(?:folge\s+)?(\d+)(?:\)|\])', clean_name):
            b_val = int(b_match.group(1))
            if b_val < 1900 or b_val > 2100:
                has_bracket_abs_num = True
                break

        if not has_bracket_abs_num:
            parsed_se = parse_season_episode(clean_name)
            if parsed_se is not None:
                file_s, file_e = parsed_se
                season_keys = []
                exact_key = None
                for k in episodes.keys():
                    m = re.match(r"^s(\d+)e(\d+)$", str(k), re.IGNORECASE)
                    if m:
                        k_s = int(m.group(1))
                        k_e = int(m.group(2))
                        if k_s == file_s:
                            season_keys.append(k)
                            if k_e == file_e and exact_key is None:
                                exact_key = k
                if exact_key is not None:
                    # R1: Exact match first
                    matches[file] = exact_key
                    continue
                elif season_keys:
                    # R2: Season exists in episodes, but episode is missing -> None
                    matches[file] = None
                    continue
                # R3: Season not present in episodes -> continue to existing behavior below
                # R3a: If season/episode was parsed, but season is not in episodes (e.g. single season list),
                # and str(episode) is in episodes, match it directly before falling through to legacy path.
                if str(file_e) in episodes:
                    matches[file] = str(file_e)
                    continue

        # 1. Hard match based on filename patterns
        ep_num = guess_ep_num(basename)
        if ep_num is not None:
            # Direct check (e.g. if key is "381" or "39")
            if str(ep_num) in episodes:
                matches[file] = str(ep_num)
                continue
                
            # Absolute number check (e.g. if keys are S01E01 style or year-based S2010E39 style, but contain absolute_number = 381)
            found_key = None
            for key, ep_data in episodes.items():
                if isinstance(ep_data, dict) and ep_data.get("absolute_number") is not None:
                    try:
                        if int(ep_data.get("absolute_number")) == int(ep_num):
                            found_key = key
                            break
                    except (ValueError, TypeError):
                        pass
            if found_key:
                matches[file] = found_key
                continue
                
            # Check if it matches the episode number suffix in key (e.g., ep_num=39, key="S2010E39")
            found_key = None
            for key in episodes.keys():
                match = re.match(r"^s\d+e(\d+)$", str(key), re.IGNORECASE)
                if match:
                    if int(match.group(1)) == int(ep_num):
                        found_key = key
                        break
            if found_key:
                matches[file] = found_key
                continue
            
        # 2. Fuzzy match based on text overlap with episode titles
        file_words = get_words(basename)
        if not file_words:
            matches[file] = None
            continue
            
        best_ep_num = None
        best_score = 0.0
        for ep_n, ep_data in episodes.items():
            title = ep_data.get('title', '') if isinstance(ep_data, dict) else str(ep_data)
            title_words = get_words(title)
            if not title_words:
                continue
            overlap = len(title_words.intersection(file_words))
            score = overlap / len(title_words)
            if score > best_score:
                best_score = score
                best_ep_num = ep_n
                
        if best_score > 0.35:
            matches[file] = best_ep_num
        else:
            matches[file] = None
            
    # Duplicate detection logic
    duplicates = {}
    nas_destination_id = params.get("nas_destination_id")
    nas_show_folder = params.get("nas_show_folder")
    show_name = params.get("show_name")
    
    settings = load_settings()
    nas_root = settings.get("nas_root", "")
    if not nas_root:
        return jsonify({"matches": matches, "duplicates": duplicates})
    
    show_dir = None
    if show_name or nas_show_folder:
        destination = None
        if nas_destination_id:
            sync_cats = settings.get("sync_categories", [])
            found_cat = None
            for cat in sync_cats:
                if cat.get("id") == str(nas_destination_id):
                    found_cat = cat
                    break
            if found_cat:
                destination = os.path.join(nas_root, found_cat.get("nas_sub", "").lstrip("/"))
        if not destination:
            destination = os.path.join(nas_root, "Serien")
            
        clean_show_name = clean_series_name_for_fs(nas_show_folder or show_name)
        if clean_show_name:
            show_dir = os.path.join(destination, clean_show_name)
            
    def check_duplicate(ep_season, ep_num):
        if not show_dir or not os.path.exists(show_dir) or ep_season is None or ep_num is None:
            return None
        pats = [
            f"s{ep_season:02d}e{ep_num:02d}",
            f"s{ep_season:02d}e{ep_num:03d}",
            f"s{ep_season}e{ep_num:02d}",
            f"s{ep_season:02d}e{ep_num}",
        ]
        for root, _, files in os.walk(show_dir):
            for f in files:
                if f.startswith('.'):
                    continue
                fl = f.lower()
                matched = False
                for pat in pats:
                    if pat in fl:
                        matched = True
                        break
                if not matched and ep_season == 1:
                    for suffix in [f" - {ep_num:02d} ", f" - {ep_num:02d}.", f" - {ep_num:03d} ", f" - {ep_num:03d}."]:
                        if suffix in fl:
                            matched = True
                            break
                if matched:
                    # Only count video files as duplicates
                    ext = os.path.splitext(f)[1].lower()
                    if ext not in ('.mp4', '.mkv', '.avi', '.webm', '.mov', '.ts', '.m2ts'):
                        continue
                    filepath = os.path.join(root, f)
                    details = {"filename": f, "path": filepath}
                    try:
                        size_bytes = os.path.getsize(filepath)
                        details["size_gb"] = size_bytes / (1024 * 1024 * 1024)
                        cmd = [
                            "ffprobe", "-v", "error", "-select_streams", "v:0",
                            "-show_entries", "stream=width,height", "-of", "csv=p=0",
                            filepath
                        ]
                        res = subprocess.run(cmd, capture_output=True, text=True, timeout=2.0)
                        if res.returncode == 0:
                            dimensions = res.stdout.strip().split(',')
                            if len(dimensions) == 2:
                                details["resolution"] = f"{dimensions[0]}x{dimensions[1]}"
                    except Exception:
                        pass
                    return details
        return None

    for file in filenames:
        matched_ep = matches.get(file)
        if matched_ep:
            match = re.match(r"^S(\d+)E(\d+)$", str(matched_ep), re.IGNORECASE)
            if match:
                ep_season = int(match.group(1))
                ep_num = int(match.group(2))
            else:
                try:
                    ep_num = int(matched_ep)
                    ep_season = int(season)
                except (ValueError, TypeError):
                    ep_num = None
                    ep_season = None
            
            dup_details = check_duplicate(ep_season, ep_num)
            if dup_details:
                duplicates[file] = dup_details
                
    return jsonify({"matches": matches, "duplicates": duplicates})



@search_api.route('/estimate-conversion', methods=['GET', 'POST'])
def handle_api_estimate_conversion():
    import stat as _stat

    if not _check_estimate_rate_limit():
        return jsonify({"error": "Zu viele Größenprognose-Anfragen. Bitte kurz warten."}), 429

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    if not isinstance(params, dict):
        return jsonify({"error": "Ungültige Anfrage."}), 400

    raw_project = params.get("project_name", "")
    if raw_project is None:
        raw_project = ""
    if not isinstance(raw_project, str):
        return jsonify({"error": "Ungültiger Projektpfad."}), 400
    project_name = raw_project.strip()

    filenames = params.get("filenames", [])
    if not isinstance(filenames, list):
        return jsonify({"error": "Ungültige Dateiliste."}), 400
    quality = params.get("quality", 60)

    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")

    estimates = {}
    if not inbox_root:
        return jsonify({"estimates": estimates})

    real_inbox = os.path.realpath(os.path.abspath(inbox_root))
    if not os.path.isdir(real_inbox) or not is_path_allowed(real_inbox):
        return jsonify({"error": "Ungültiger Projektpfad."}), 400

    def _validate_rel_parts(raw_value):
        if not raw_value or "\x00" in raw_value or raw_value.startswith(("/", "\\")) or re.match(r"^[a-zA-Z]:", raw_value):
            return None
        parts = raw_value.replace("\\", "/").split("/")
        if any(seg in ("", ".", "..") for seg in parts):
            return None
        return parts

    is_single_file_project = False
    if project_name:
        proj_parts = _validate_rel_parts(project_name)
        if not proj_parts:
            return jsonify({"error": "Ungültiger Projektpfad."}), 400
        cur_proj = real_inbox
        for seg in proj_parts:
            cur_proj = os.path.join(cur_proj, seg)
            if os.path.islink(cur_proj):
                return jsonify({"error": "Ungültiger Projektpfad."}), 400
        real_project = os.path.realpath(cur_proj)
        try:
            if os.path.commonpath([real_inbox, real_project]) != real_inbox or not is_path_allowed(real_project):
                return jsonify({"error": "Ungültiger Projektpfad."}), 400
        except ValueError:
            return jsonify({"error": "Ungültiger Projektpfad."}), 400
        if os.path.exists(real_project):
            try:
                st_proj = os.stat(real_project)
            except OSError:
                return jsonify({"error": "Ungültiger Projektpfad."}), 400
            if _stat.S_ISREG(st_proj.st_mode):
                proj_leaf = proj_parts[-1]
                if len(proj_parts) != 1 or proj_leaf.startswith(".") or os.path.splitext(proj_leaf)[1].lower() not in GROUP_VIDEO_EXTENSIONS:
                    return jsonify({"error": "Ungültiger Projektpfad."}), 400
                is_single_file_project = True
            elif not _stat.S_ISDIR(st_proj.st_mode):
                return jsonify({"error": "Ungültiger Projektpfad."}), 400
    else:
        real_project = real_inbox

    resolved_entries = []
    for f in filenames:
        if not isinstance(f, str):
            return jsonify({"error": "Ungültiger Dateipfad."}), 400
        raw_f = f.strip()
        f_parts = _validate_rel_parts(raw_f)
        if not f_parts:
            return jsonify({"error": "Ungültiger Dateipfad."}), 400
        leaf = f_parts[-1]
        if leaf.startswith(".") or os.path.splitext(leaf)[1].lower() not in GROUP_VIDEO_EXTENSIONS:
            return jsonify({"error": "Ungültiger Dateipfad."}), 400

        if is_single_file_project:
            if len(f_parts) != 1 or raw_f not in (project_name, os.path.basename(project_name)):
                return jsonify({"error": "Ungültiger Dateipfad."}), 400
            try:
                st_file = os.stat(real_project)
            except OSError:
                resolved_entries.append((f, None, None))
                continue
            if not _stat.S_ISREG(st_file.st_mode):
                return jsonify({"error": "Ungültiger Dateipfad."}), 400
            resolved_entries.append((f, real_project, st_file.st_size))
        else:
            cur_file = real_project
            for seg in f_parts:
                cur_file = os.path.join(cur_file, seg)
                if os.path.islink(cur_file):
                    return jsonify({"error": "Ungültiger Dateipfad."}), 400
            rp = os.path.realpath(cur_file)
            try:
                if (
                    os.path.commonpath([real_inbox, rp]) != real_inbox
                    or os.path.commonpath([real_project, rp]) != real_project
                    or not is_path_allowed(rp)
                ):
                    return jsonify({"error": "Ungültiger Dateipfad."}), 400
            except ValueError:
                return jsonify({"error": "Ungültiger Dateipfad."}), 400
            if os.path.exists(rp):
                try:
                    st_file = os.stat(rp)
                except OSError:
                    resolved_entries.append((f, None, None))
                    continue
                if not _stat.S_ISREG(st_file.st_mode):
                    return jsonify({"error": "Ungültiger Dateipfad."}), 400
                resolved_entries.append((f, rp, st_file.st_size))
            else:
                resolved_entries.append((f, None, None))

    first_details = None

    for f, filepath, size_in in resolved_entries:
        if filepath is None:
            estimates[f] = {"error": "File not found"}
            continue
        try:
            if first_details is None:
                if not _estimate_concurrency_sem.acquire(blocking=False):
                    return jsonify({"error": "Zu viele parallele Größenprognosen. Bitte kurz warten."}), 429
                try:
                    raw_est = media.konvertierung_schaetzen(filepath, quality)
                finally:
                    _estimate_concurrency_sem.release()
                est_details = getattr(raw_est, "details", None)
                if isinstance(est_details, dict):
                    first_details = est_details
                else:
                    first_details = {
                        "ratio": float(raw_est),
                        "method": "sample",
                        "is_fallback": False,
                        "samples_count": 1,
                        "audio_tracks": None,
                        "subtitle_tracks": None,
                    }

            ratio = float(first_details["ratio"])
            estimated_size = int(size_in * ratio)
            estimates[f] = {
                "ratio": ratio,
                "size_in": size_in,
                "size_out": estimated_size,
                "method": first_details.get("method", "sample"),
                "is_fallback": bool(first_details.get("is_fallback", False)),
                "samples_count": first_details.get("samples_count", 0),
                "audio_tracks": first_details.get("audio_tracks"),
                "subtitle_tracks": first_details.get("subtitle_tracks"),
            }
        except Exception as e:
            _logger.warning("Error estimating size for %s: %s", f, e)
            estimates[f] = {"error": "Größenprognose fehlgeschlagen"}

    return jsonify({"estimates": estimates})



@search_api.route('/toggle-visibility', methods=['POST'])
def handle_api_toggle_visibility():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    target_path = params.get("path")
    hide = params.get("hide", True)
    if not target_path or not os.path.exists(target_path):
        return jsonify({"error": "Invalid path"}), 400
    # Security: only allow toggling visibility within known media directories
    abs_target = os.path.abspath(target_path)
    if not is_path_allowed(abs_target):
        return jsonify({"error": "Path not in allowed directories"}), 403
        
    try:
        flag = "hidden" if hide else "nohidden"
        subprocess.run(["chflags", flag, target_path], check=True)
        return jsonify({"status": "success"})
    except Exception as e:
        return jsonify({"error": str(e)})



MEDIATHEK_URL_DOMAINS = mw_metadata.MEDIATHEK_URL_DOMAINS


def _is_supported_mediathek_url(url: str) -> bool:
    return mw_metadata._is_supported_mediathek_url(url)


def _extract_tmdb_movie_id_from_url(url: str):
    """Extract numeric TMDb movie ID from a themoviedb.org/movie/<id>... URL purely via urllib.parse."""
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except Exception:
        return None
    if parsed.scheme.lower() not in ("http", "https"):
        return None
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not (hostname == "themoviedb.org" or hostname.endswith(".themoviedb.org")):
        return None
    match = re.match(r"^/(?:[a-z]{2}(?:-[a-z]{2})?/)?movie/(\d+)(?:[-/]|$)", parsed.path or "", re.IGNORECASE)
    return match.group(1) if match else None


def _extract_ofdb_movie_from_url(url: str):
    """Extract (film_id, slug) from an ofdb.de/film/<id>,... or view.php?page=film&fid=<id> URL."""
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except Exception:
        return None
    if parsed.scheme.lower() not in ("http", "https"):
        return None
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not (hostname == "ofdb.de" or hostname.endswith(".ofdb.de")):
        return None
    path = parsed.path or ""
    film_match = re.match(r"^/film/(\d+)(?:,([^/]*))?/?$", path, re.IGNORECASE)
    if film_match:
        film_id = film_match.group(1)
        raw_slug = film_match.group(2) or ""
        slug = urllib.parse.unquote(raw_slug).replace("-", " ").replace("_", " ").strip()
        return film_id, slug
    if path.rstrip("/").lower().endswith("/view.php") or path.lower() == "/view.php":
        qs = urllib.parse.parse_qs(parsed.query)
        pages = [p.lower() for p in qs.get("page", [])]
        fids = [f.strip() for f in qs.get("fid", []) if f.strip().isdigit()]
        if "film" in pages and fids:
            return fids[0], ""
    return None


@search_api.route('/search', methods=['GET', 'POST'])
def handle_api_search():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    q = query.get("q", "").strip()
    media_type = query.get("type", "tv")
    
    results = []
    errors = []
    is_url_query = q.startswith(("http://", "https://"))
    
    try:
        if is_url_query:
            try:
                direct_tv = mw_metadata.parse_direct_tv_url(q)
                tmdb_url_id = _extract_tmdb_movie_id_from_url(q)
                ofdb_url_info = _extract_ofdb_movie_from_url(q)
                if direct_tv:
                    results = [direct_tv]
                elif tmdb_url_id:
                    tmdb_res = mw_metadata.search_tmdb_movie(f"tmdb:{tmdb_url_id}")
                    for r in tmdb_res:
                        r["provider"] = "tmdb"
                        r["media_type"] = "movie"
                    results.extend(tmdb_res)
                elif ofdb_url_info:
                    ofdb_id, ofdb_slug = ofdb_url_info
                    display_name = f"{ofdb_slug} (OFDb URL)" if ofdb_slug else f"OFDb #{ofdb_id} (OFDb URL)"
                    results = [{
                        "id": f"ofdb_{ofdb_id}",
                        "name": display_name,
                        "provider": "ofdb",
                        "media_type": "movie",
                    }]
                elif _is_supported_mediathek_url(q):
                    if media_type in ("movie", "doku"):
                        meta = mw_metadata.resolve_mediathek_url_metadata(q)
                        if meta and meta.get("title"):
                            item_id = mw_metadata.register_mediathek_url_item(q, meta)
                            res_type = "doku" if media_type == "doku" else "movie"
                            name_suffix = "Einzeldoku aus URL" if res_type == "doku" else "Film aus URL"
                            results = [{
                                "id": item_id,
                                "name": f"{meta['title']} (Mediathek {name_suffix})",
                                "provider": "mediathek",
                                "media_type": res_type,
                                "channel": meta.get("channel", ""),
                                "release_date": meta.get("release_date", ""),
                                "year": meta.get("year", ""),
                                "duration_seconds": meta.get("duration_seconds"),
                            }]
                    else:
                        resolved = mw_metadata.resolve_mediathek_url_topic(q)
                        if resolved:
                            results = [{
                                "id": f"url_mediathek:{resolved}",
                                "name": f"{resolved} (Mediathek Serie aus URL)",
                                "provider": "mediathek",
                                "media_type": "tv"
                            }]
            except Exception as e:
                errors.append(e)
        elif media_type == "tv":
            try:
                tv_res = mw_metadata.search_all_db(q)
                for r in tv_res:
                    r["media_type"] = "tv"
                results.extend(tv_res)
            except Exception as e:
                errors.append(e)
            # Add free-search option for Mediathek
            results.append({
                "id": f"url_mediathek:{q}",
                "name": f"{q} (Freie Mediathek-Suche)",
                "provider": "mediathek",
                "media_type": "tv"
            })
        elif media_type == "movie":
            from concurrent.futures import ThreadPoolExecutor
            with ThreadPoolExecutor(max_workers=2) as pool:
                fut_tmdb = pool.submit(mw_metadata.search_tmdb_movie, q)
                fut_ofdb = pool.submit(mw_metadata.search_ofdb, q)
                try:
                    tmdb_res = fut_tmdb.result()
                    for r in tmdb_res:
                        r['provider'] = 'tmdb'
                        r["media_type"] = "movie"
                    results.extend(tmdb_res)
                except Exception as e:
                    errors.append(e)

                try:
                    ofdb_res = fut_ofdb.result()
                    for r in ofdb_res:
                        results.append({
                            "id": r["id"],
                            "name": f"{r['title']} ({r['year']})",
                            "provider": "ofdb",
                            "media_type": "movie"
                        })
                except Exception as e:
                    errors.append(e)
            if results:
                results.sort(key=lambda r: mw_metadata.calculate_match_score(q, r['name']), reverse=True)
        elif media_type == "doku":
            from concurrent.futures import ThreadPoolExecutor
            with ThreadPoolExecutor(max_workers=3) as pool:
                fut_tmdb = pool.submit(mw_metadata.search_tmdb_movie, q)
                fut_ofdb = pool.submit(mw_metadata.search_ofdb, q)
                fut_mediathek = pool.submit(mw_metadata.search_mediathek_items, q)

                try:
                    tmdb_res = fut_tmdb.result()
                    for r in tmdb_res:
                        r['provider'] = 'tmdb'
                        r["media_type"] = "movie"
                    results.extend(tmdb_res)
                except Exception as e:
                    errors.append(e)

                try:
                    ofdb_res = fut_ofdb.result()
                    for r in ofdb_res:
                        results.append({
                            "id": r["id"],
                            "name": f"{r['title']} ({r['year']})",
                            "provider": "ofdb",
                            "media_type": "movie"
                        })
                except Exception as e:
                    errors.append(e)

                try:
                    mediathek_res = fut_mediathek.result()
                    for r in mediathek_res:
                        item_copy = dict(r)
                        item_copy["provider"] = "mediathek"
                        item_copy["media_type"] = "doku"
                        results.append(item_copy)
                except Exception as e:
                    errors.append(e)

            if results:
                results.sort(key=lambda r: mw_metadata.calculate_match_score(q, r['name']), reverse=True)
    except Exception as e:
        errors.append(e)
        
    # Check if we have "real" results (i.e. not only the static Mediathek free-search fallback)
    has_real_results = False
    if results:
        if media_type == "tv" and not is_url_query:
            has_real_results = len(results) > 1 or (len(results) == 1 and not results[0]["id"].startswith("url_mediathek:"))
        else:
            has_real_results = len(results) > 0
            
    if not has_real_results and errors:
        first_error = None
        for err in errors:
            if isinstance(err, mw_metadata.MetadataProviderUnavailable):
                first_error = err
                break
        if not first_error:
            first_error = errors[0]
            
        if isinstance(first_error, mw_metadata.MetadataProviderUnavailable):
            print(f"Provider Error: {first_error}")
            return jsonify({"error": str(first_error), "status": "error"}), getattr(first_error, 'status_code', 503)
        else:
            print(f"Search error: {first_error}")
            return jsonify({"error": str(first_error), "status": "error"}), 500
            
    return jsonify(results)



@search_api.route('/fetch-show-info', methods=['GET', 'POST'])
def handle_api_fetch_show_info():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    provider = query.get("provider", "tmdb_tv")
    show_id = query.get("show_id", "")
    
    info = "Keine Info gefunden"
    try:
        info = mw_metadata.get_show_info(provider, show_id)
    except Exception as e:
        info = f"Fehler: {e}"
        
    return jsonify({"info": info})



@search_api.route('/fetch-episodes', methods=['GET', 'POST'])
def handle_api_fetch_episodes():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    provider = query.get("provider", "tmdb_tv")
    show_id = query.get("show_id", "")
    season = query.get("season", "1")
    
    episodes = {}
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
    except mw_metadata.MetadataProviderUnavailable as e:
        print(f"Provider Error: {e}")
        return jsonify({"error": str(e), "status": "error"}), getattr(e, 'status_code', 503)
    except ValueError as e:
        return jsonify({"error": str(e), "status": "error"}), 400
    except Exception as e:
        print(f"Error fetching episodes: {e}")
        return jsonify({"error": f"Fehler beim Laden der Episoden: {str(e)}", "status": "error"}), 500
        
    return jsonify(episodes)


from gui.core.series_helper import find_existing_series_folder_by_id, resolve_series_folder_name


@search_api.route('/series/find-folder-by-id', methods=['GET'])
def handle_api_find_folder_by_id():
    query = request.args
    provider = query.get("provider")
    show_id = query.get("show_id")
    destination_id = query.get("destination_id")
    
    if not provider or not show_id:
        return jsonify({"folder": None}), 400
        
    settings = load_settings()
    nas_root = settings.get("nas_root", "")
    if not nas_root:
        return jsonify({"folder": None})
    
    destination = None
    if destination_id:
        sync_cats = settings.get("sync_categories", [])
        for cat in sync_cats:
            if cat.get("id") == str(destination_id):
                destination = os.path.join(nas_root, cat.get("nas_sub", "").lstrip("/"))
                break
    if not destination:
        destination = os.path.join(nas_root, "Serien")
        
    folder = find_existing_series_folder_by_id(destination, provider, show_id)
    return jsonify({"folder": folder})


@search_api.route('/series-detect', methods=['GET', 'POST'])
@search_api.route('/series/detect', methods=['GET', 'POST'])
def handle_api_series_detect():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    project_name = ""
    if "project_name" in query and len(query["project_name"]) > 0:
        project_name = query.get("project_name", "")
        
    nas_destination_id = ""
    if "nas_destination_id" in query and len(query["nas_destination_id"]) > 0:
        nas_destination_id = query.get("nas_destination_id", "")
    elif "destination_id" in query and len(query["destination_id"]) > 0:
        nas_destination_id = query.get("destination_id", "")
        
    settings = load_settings()
    from gui.core.artwork_validators import get_validator
    val = get_validator(settings.get("media_server", "emby") or "emby")
    server_info = {
        "media_server": val.server_name,
        "supports_season_posters": bool(val.supports_season_posters),
    }

    if not project_name:
        return jsonify({"found": False, **server_info})

    nas_root = settings.get("nas_root", "")
    outbox_root = settings.get("outbox_dir", "")
    if not nas_root or not outbox_root:
        return jsonify({"found": False, **server_info})
    
    # Resolve destination paths to search in
    destinations = []
    sync_cats = settings.get("sync_categories", [])
    
    if nas_destination_id == "all":
        for cat in sync_cats:
            nas_sub = cat.get("nas_sub", "")
            if nas_sub:
                destinations.append(f"{nas_root}{nas_sub}")
    else:
        found_cat = None
        if nas_destination_id:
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
            destinations.append(f"{nas_root}{found_cat.get('nas_sub')}")
        else:
            destinations.append(f"{nas_root}/Serien")
        
    connected = ensure_nas_mounted()
    
    # Find all folders and map them to their parent destination directory
    folders = set()
    folder_to_dest = {}
    
    for destination in destinations:
        if connected and os.path.exists(destination):
            try:
                for entry in os.listdir(destination):
                    if os.path.isdir(os.path.join(destination, entry)) and not entry.startswith('.'):
                        folders.add(entry)
                        folder_to_dest[entry] = destination
            except Exception as e:
                log_message(f"⚠️ Zielordner konnte nicht gelistet werden: {destination} ({e})")
                
        rel_dest = os.path.relpath(destination, nas_root)
        outbox_dest = os.path.join(outbox_root, rel_dest)
        if os.path.exists(outbox_dest):
            try:
                for entry in os.listdir(outbox_dest):
                    if os.path.isdir(os.path.join(outbox_dest, entry)) and not entry.startswith('.'):
                        folders.add(entry)
                        if entry not in folder_to_dest:
                            folder_to_dest[entry] = destination
            except Exception as e:
                log_message(f"⚠️ Outbox-Ordner konnte nicht gelistet werden: {outbox_dest} ({e})")
                
    from gui.core.helpers import clean_series_name_for_fs, limit_filename_length
    cleaned_proj = limit_filename_length(clean_series_name_for_fs(project_name))
    # Helper to find best match in list
    best_match = None
    
    # 1. Exact case-insensitive match
    for f in folders:
        if f.lower().strip() == cleaned_proj.lower().strip():
            best_match = f
            break
            
    # 2. Normalized match
    if not best_match:
        import re
        norm_proj = re.sub(r'[^a-zA-Z0-9]', '', cleaned_proj.lower())
        if norm_proj:
            for f in folders:
                norm_f = re.sub(r'[^a-zA-Z0-9]', '', f.lower())
                if norm_f == norm_proj:
                    best_match = f
                    break
                    
    # 3. Substring match
    if not best_match:
        norm_proj = re.sub(r'[^a-zA-Z0-9]', '', cleaned_proj.lower())
        if len(norm_proj) >= 4:
            for f in folders:
                norm_f = re.sub(r'[^a-zA-Z0-9]', '', f.lower())
                if norm_proj in norm_f or norm_f in norm_proj:
                    best_match = f
                    break
                    
    if best_match:
        existing_seasons = []
        folder_found = False
        matched_dest = folder_to_dest.get(best_match)
        if matched_dest:
            folder_found = True
            series_dirs = []
            if connected and os.path.exists(matched_dest):
                series_dirs.append(os.path.join(matched_dest, best_match))
            
            rel_dest = os.path.relpath(matched_dest, nas_root)
            outbox_series_dir = os.path.join(outbox_root, rel_dest, best_match)
            series_dirs.append(outbox_series_dir)
            
            for sd in series_dirs:
                if os.path.exists(sd) and os.path.isdir(sd):
                    try:
                        for entry in os.listdir(sd):
                            entry_path = os.path.join(sd, entry)
                            if os.path.isdir(entry_path) and not entry.startswith('.'):
                                if entry not in existing_seasons:
                                    existing_seasons.append(entry)
                    except Exception as e:
                        log_message(f"⚠️ Staffelordner konnten nicht gelistet werden: {sd} ({e})")
        existing_seasons.sort(key=lambda s: s.lower())

        # Check if tvshow.nfo exists
        # We must check both NAS and Outbox paths
        nfo_paths = []
        if matched_dest:
            if connected and os.path.exists(matched_dest):
                nfo_paths.append(os.path.join(matched_dest, best_match, "tvshow.nfo"))
            
            rel_dest = os.path.relpath(matched_dest, nas_root)
            outbox_dest = os.path.join(outbox_root, rel_dest)
            nfo_paths.append(os.path.join(outbox_dest, best_match, "tvshow.nfo"))
            
        show_id = None
        provider = None
        nfo_meta = {}
        metadata_collections = []
        metadata_tags = []
        
        nfo_found = False
        for np in nfo_paths:
            if os.path.exists(np):
                try:
                    from gui.core.nfo_helper import read_nfo_metadata
                    from gui.core.nfo_mutation import extract_nfo_collections, extract_nfo_tags
                    np_collections = extract_nfo_collections(np)
                    np_tags = extract_nfo_tags(np)
                    if np_collections and not metadata_collections:
                        metadata_collections = np_collections
                    if np_tags and not metadata_tags:
                        metadata_tags = np_tags
                    cur_meta = read_nfo_metadata(np)
                    if not nfo_found:
                        nfo_meta, nfo_found = cur_meta, True
                    if cur_meta.get("mw_provider") and cur_meta.get("mw_showid"):
                        nfo_meta = cur_meta
                        provider = cur_meta["mw_provider"]
                        show_id = cur_meta["mw_showid"]
                        metadata_collections = np_collections
                        metadata_tags = np_tags
                        break
                except Exception as e:
                    log_message(f"⚠️ NFO-Datei konnte nicht gelesen werden: {np} ({e})")

        matched_dest_id = next((str(c.get("id") or "") for c in sync_cats if matched_dest and c.get("nas_sub") and os.path.normpath(f"{nas_root}{c['nas_sub']}") == os.path.normpath(matched_dest)), None)
        existing_nfo = {"title": nfo_meta.get("title") or "", "year": nfo_meta.get("year") or "", "plot": nfo_meta.get("plot") or "", "fsk": nfo_meta.get("fsk") or "", "genres": list(nfo_meta.get("genres") or [])} if nfo_found else None
        art_p, art_l, art_backdrops = None, None, []
        for sd in (series_dirs if matched_dest else []):
            if not os.path.isdir(sd) or os.path.islink(sd):
                continue
            try:
                entries = sorted(os.listdir(sd))
            except OSError:
                continue
            for en in entries:
                ep = os.path.join(sd, en)
                if os.path.islink(ep) or not os.path.isfile(ep):
                    continue
                if art_p is None and any(val.matches_artwork_name(en, x) for x in val.get_series_poster_names()):
                    art_p = en
                if art_l is None and any(val.matches_artwork_name(en, x) for x in val.get_series_logo_names()):
                    art_l = en
            art_backdrops = _collect_existing_series_backdrops(sd, val)
            if art_p or art_backdrops or art_l:
                break
        art_sp = {}
        if val.supports_season_posters and matched_dest:
            import re as _re_sp
            cand_seasons = set(range(0, 26))
            for es_name in existing_seasons:
                es_clean = str(es_name or "").strip()
                m_sn = _re_sp.match(r"^(?:staffel|season)\s*(\d+)$", es_clean, _re_sp.IGNORECASE)
                if m_sn:
                    cand_seasons.add(int(m_sn.group(1)))
                elif es_clean.isdigit():
                    cand_seasons.add(int(es_clean))
                elif es_clean.lower() == "specials":
                    cand_seasons.add(0)
            for sd in series_dirs:
                if not os.path.isdir(sd) or os.path.islink(sd):
                    continue
                for s_num in sorted(cand_seasons):
                    s_key = str(s_num)
                    if s_key in art_sp:
                        continue
                    rel_sp = val.find_existing_artwork_relpath(sd, val.get_season_poster_names(s_num))
                    if rel_sp:
                        art_sp[s_key] = rel_sp
        extra_detect = {
            **server_info,
            "matched_destination_id": matched_dest_id,
            "existing_nfo": existing_nfo,
            "existing_artwork": {
                "poster": art_p,
                "backdrop": art_backdrops[0] if art_backdrops else None,
                "backdrops": art_backdrops,
                "backdrop_count": len(art_backdrops),
                "logo": art_l,
                "season_posters": art_sp,
            },
        }
                    
        if show_id and provider:
            return jsonify({
                "found": True,
                "show_id": show_id,
                "provider": provider,
                "show_name": best_match,
                "folder_found": folder_found,
                "existing_seasons": existing_seasons,
                "title": nfo_meta.get("title"),
                "year": nfo_meta.get("year"),
                "plot": nfo_meta.get("plot"),
                "mw_data": nfo_meta.get("mw_data"),
                "metadata_collections": metadata_collections,
                "metadata_tags": metadata_tags,
                **extra_detect,
            })
        else:
            return jsonify({
                "found": False,
                "show_name": best_match,
                "folder_found": folder_found,
                "existing_seasons": existing_seasons,
                "metadata_collections": metadata_collections,
                "metadata_tags": metadata_tags,
                **extra_detect,
            })
            
    return jsonify({"found": False, "metadata_tags": [], **server_info})



def _extract_numeric_tmdb_id(raw_value):
    cleaned = str(raw_value or "").strip()
    if cleaned.lower().startswith("tmdb:"):
        cleaned = cleaned[5:].strip()
    return cleaned if cleaned.isdigit() else ""


@search_api.route('/artwork/staged/<path:candidate_id>', methods=['GET'])
def handle_api_artwork_staged(candidate_id):
    if not isinstance(candidate_id, str) or not mw_metadata._STAGED_ID_RE.fullmatch(candidate_id):
        return jsonify({"error": "Staged-Artwork nicht gefunden."}), 404
    entry = mw_metadata.get_staged_artwork_entry(candidate_id)
    if not entry:
        return jsonify({"error": "Staged-Artwork nicht gefunden oder abgelaufen."}), 404
    try:
        with open(entry["path"], "rb") as fh:
            data = fh.read()
    except OSError:
        return jsonify({"error": "Staged-Artwork nicht mehr verfügbar."}), 404
    resp = Response(data, status=200, mimetype=entry["content_type"])
    resp.headers["Content-Type"] = entry["content_type"]
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Content-Security-Policy"] = "default-src 'none'"
    resp.headers["Cache-Control"] = "private, max-age=900"
    return resp


@search_api.route('/artwork/candidates', methods=['GET', 'POST'])
def handle_api_artwork_candidates():
    try:
        raw_params = request.get_json(silent=True)
        if raw_params is not None and not isinstance(raw_params, dict):
            return jsonify({"error": "Ungültiger JSON-Body: JSON-Objekt erwartet."}), 400
        params = raw_params or {}
        query_args = request.args

        raw_tmdb_id = str(query_args.get("tmdb_id") or params.get("tmdb_id") or "").strip()
        raw_movie_id = str(query_args.get("movie_id") or params.get("movie_id") or "").strip()
        query = str(
            query_args.get("query")
            or query_args.get("title")
            or params.get("query")
            or params.get("title")
            or ""
        ).strip()
        year = str(query_args.get("year") or params.get("year") or "").strip()
        source_mode = str(query_args.get("source_mode") or params.get("source_mode") or "").strip().lower()
        media_type = str(query_args.get("media_type") or params.get("media_type") or "").strip().lower()
        provider = str(query_args.get("provider") or params.get("provider") or "").strip().lower()
        project = str(query_args.get("project") or params.get("project") or "").strip()
        raw_scene_offset = query_args.get("scene_offset") if "scene_offset" in query_args else params.get("scene_offset", 0)
        try:
            scene_offset = int(raw_scene_offset or 0) % 5
        except (ValueError, TypeError):
            scene_offset = 0

        if media_type in ("tv", "series", "doku_series"):
            files_param = params.get("files")
            if files_param is None and query_args.get("files"):
                try:
                    files_param = json.loads(query_args.get("files"))
                except Exception:
                    return jsonify({"error": "Ungültiger files-Parameter."}), 400
            raw_season = query_args.get("season") if "season" in query_args else params.get("season")
            season_int = None
            if raw_season is not None and str(raw_season).strip() != "":
                try:
                    season_int = int(raw_season)
                except (ValueError, TypeError):
                    return jsonify({"error": "Ungültiger season-Parameter."}), 400
                if season_int < 0:
                    return jsonify({"error": "Ungültiger season-Parameter."}), 400
            result = mw_metadata.resolve_series_artwork_candidates(
                provider=provider,
                show_id=str(query_args.get("show_id") or params.get("show_id") or "").strip(),
                tmdb_id=raw_tmdb_id,
                tvdb_id=str(query_args.get("tvdb_id") or params.get("tvdb_id") or "").strip(),
                query=query, year=year, project=project, files=files_param, source_mode=source_mode, scene_offset=scene_offset,
                season=season_int,
            )
            return jsonify(result), 200

        clean_tmdb_id = _extract_numeric_tmdb_id(raw_tmdb_id) or _extract_numeric_tmdb_id(raw_movie_id)
        if clean_tmdb_id:
            result = mw_metadata.resolve_movie_artwork_candidates(
                tmdb_id=clean_tmdb_id,
                query=query,
                year=year,
            )
            return jsonify(result), 200

        effective_id = raw_movie_id or raw_tmdb_id
        is_doku_mode = (
            source_mode in ("doku", "local")
            or media_type == "doku"
            or provider in ("mediathek", "local_info")
            or effective_id.startswith(("mediathek_item:", "url_mediathek:"))
        )
        if is_doku_mode:
            result = mw_metadata.resolve_doku_artwork_candidates(
                movie_id=effective_id,
                project=project,
                provider=provider,
                query=query,
                year=year,
                scene_offset=scene_offset,
            )
            return jsonify(result), 200

        result = mw_metadata.resolve_movie_artwork_candidates(
            tmdb_id=str(raw_tmdb_id or raw_movie_id),
            query=query,
            year=year,
        )
        return jsonify(result), 200
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except mw_metadata.MetadataKeyMissing as e:
        return jsonify({"error": str(e)}), getattr(e, "status_code", 503)
    except mw_metadata.MetadataProviderUnavailable as e:
        return jsonify({"error": str(e)}), getattr(e, "status_code", 503)
    except Exception as e:
        return jsonify({"error": str(e)}), 502


def _confine_no_symlink(real_inbox, real_base, rel_path, require_video=True):
    import stat as _stat
    from gui.core.helpers import GROUP_VIDEO_EXTENSIONS, is_path_allowed
    if not isinstance(rel_path, str): raise ValueError("Ungültiger Pfad.")
    raw = rel_path.strip(); parts = raw.replace("\\", "/").split("/")
    if not raw or "\x00" in raw or raw.startswith(("/", "\\")) or any(p in ("", ".", "..") for p in parts): raise ValueError(f"Ungültiger Pfad: {rel_path}")
    if require_video and (parts[-1].startswith(".") or os.path.splitext(parts[-1])[1].lower() not in GROUP_VIDEO_EXTENSIONS): raise ValueError(f"Keine Videodatei: {rel_path}")
    cur = real_base
    for seg in parts:
        cur = os.path.join(cur, seg)
        if os.path.islink(cur): raise ValueError(f"Symlink verboten: {rel_path}")
    rp = os.path.realpath(cur)
    if os.path.commonpath([real_inbox, rp]) != real_inbox or os.path.commonpath([real_base, rp]) != real_base or not is_path_allowed(rp): raise ValueError(f"Außerhalb Inbox: {rel_path}")
    if not require_video: return rp, 0
    try: st = os.stat(rp)
    except OSError as exc: raise ValueError(f"Nicht lesbar: {rel_path}") from exc
    if not _stat.S_ISREG(st.st_mode) or st.st_size <= 0: raise ValueError(f"Keine reguläre Datei: {rel_path}")
    return rp, st.st_size


def _find_episode_thumb_on_nas(nas_show_dir, season, episode, clean_title=""):
    import re as _re
    if not nas_show_dir or season is None or os.path.islink(nas_show_dir) or not os.path.isdir(nas_show_dir):
        return None
    try:
        season_num = int(season)
        if season_num < 0:
            return None
        real_show = os.path.realpath(nas_show_dir)
        s_str = str(season_num).zfill(2)
        cand_folders = [f"Staffel {season_num}", f"Staffel {s_str}", f"Season {s_str}", f"Season {season_num}"]
        if season_num == 0:
            cand_folders.insert(1, "Specials")
        season_dirs = []
        seen_sd = set()
        for cf in cand_folders:
            if cf.lower() in seen_sd:
                continue
            seen_sd.add(cf.lower())
            sd = os.path.join(nas_show_dir, cf)
            if os.path.isdir(sd) and not os.path.islink(sd):
                season_dirs.append(sd)
        if not season_dirs:
            return None
        exts = tuple(e.lower() for e in mw_metadata._IMG_EXTS)

        def _is_thumb_name(name):
            low = str(name or "").lower()
            return any(low.endswith(f"-thumb{e}") for e in exts)

        def _safe_file(candidate_path):
            if os.path.islink(candidate_path) or not os.path.isfile(candidate_path):
                return None
            rp = os.path.realpath(candidate_path)
            if os.path.commonpath([real_show, rp]) != real_show:
                return None
            return rp

        nas_folder = os.path.basename(os.path.normpath(nas_show_dir))
        stems = []
        ct = str(clean_title or "").strip()
        if ct and "/" not in ct and "\\" not in ct and ct not in (".", ".."):
            stems.append(ct)
            m = _re.search(r"\s+-\s+(S\d+E\d+.*)$", ct, _re.IGNORECASE)
            if m and nas_folder:
                alt = f"{nas_folder} - {m.group(1)}"
                if alt not in stems:
                    stems.append(alt)

        for season_dir in season_dirs:
            for stem in stems:
                nd = os.path.join(season_dir, stem)
                if os.path.isdir(nd) and not os.path.islink(nd):
                    for e in mw_metadata._IMG_EXTS:
                        hit = _safe_file(os.path.join(nd, f"{stem}-thumb{e}"))
                        if hit:
                            return hit
            if episode is not None and str(episode).isdigit():
                ep_num = int(episode)
                ep_re = _re.compile(rf"(?:^|[^A-Za-z0-9])S0*{season_num}E0*{ep_num}(?:$|[^0-9])", _re.IGNORECASE)
                for entry in sorted(os.listdir(season_dir)):
                    if not ep_re.search(entry):
                        continue
                    ep_path = os.path.join(season_dir, entry)
                    if os.path.islink(ep_path):
                        continue
                    if os.path.isdir(ep_path):
                        for fn in sorted(os.listdir(ep_path)):
                            if _is_thumb_name(fn):
                                hit = _safe_file(os.path.join(ep_path, fn))
                                if hit:
                                    return hit
                    else:
                        if _is_thumb_name(entry):
                            hit = _safe_file(ep_path)
                            if hit:
                                return hit
    except (ValueError, TypeError, OSError):
        return None
    return None


def _episode_thumb_exists_on_nas(nas_show_dir, season, episode, clean_title=""):
    return _find_episode_thumb_on_nas(nas_show_dir, season, episode, clean_title) is not None


def _resolve_confined_existing_artwork_bytes(allowed_root, rel_segments):
    """Confine path strictly under allowed_root with segment-wise symlink rejection, <= 15 MiB & magic-byte check."""
    import stat as _stat
    from gui.core.helpers import is_path_allowed
    if not allowed_root or os.path.islink(allowed_root) or not os.path.isdir(allowed_root):
        return None, "missing"
    real_root = os.path.realpath(allowed_root)
    if not is_path_allowed(real_root):
        return None, "denied"
    cur = real_root
    for seg in rel_segments:
        if not isinstance(seg, str) or not seg or seg in (".", "..") or "/" in seg or "\\" in seg or "\x00" in seg:
            return None, "bad_path"
        cur = os.path.join(cur, seg)
        if os.path.islink(cur):
            return None, "symlink"
    try:
        st = os.lstat(cur)
    except OSError:
        return None, "missing"
    if _stat.S_ISLNK(st.st_mode):
        return None, "symlink"
    if not _stat.S_ISREG(st.st_mode):
        return None, "not_regular"
    max_bytes = 15 * 1024 * 1024
    if st.st_size <= 0 or st.st_size > max_bytes:
        return None, "bad_size"
    real_file = os.path.realpath(cur)
    if os.path.commonpath([real_root, real_file]) != real_root or not is_path_allowed(real_file):
        return None, "escaped"
    try:
        with open(real_file, "rb") as fh:
            data = fh.read(max_bytes + 1)
    except OSError:
        return None, "unreadable"
    if not data or len(data) > max_bytes:
        return None, "bad_size"
    fmt, _, _ = mw_metadata._detect_image_format_and_dimensions(data)
    mime = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}.get(fmt)
    if not mime:
        return None, "invalid_image"
    return (data, mime), "ok"


def _collect_existing_series_backdrops(directory, val, *, include_symlinks=False):
    """Collect existing series backdrops in deterministic natural order.

    Unnumbered main backdrops come first (following val.get_series_backdrop_names() priority),
    followed by numbered backdrops sorted numerically ascending (1, 2, ..., 10).
    Case-insensitively deduplicated while preserving original filename casing.
    When include_symlinks=False (default), symlinks are excluded.
    When include_symlinks=True, returns (filename, is_symlink) tuples so callers
    can detect symlinks at a requested backdrop slot.
    """
    if not directory or os.path.islink(directory) or not os.path.isdir(directory):
        return []
    try:
        entries = sorted(os.listdir(directory), key=lambda name: name.lower())
    except OSError:
        return []

    expected_names = list(val.get_series_backdrop_names() or [])
    exp_lower_prio = {name.lower(): idx for idx, name in enumerate(expected_names)}
    stem_prio = {}
    for name in expected_names:
        stem = os.path.splitext(name.lower())[0]
        if stem not in stem_prio:
            stem_prio[stem] = len(stem_prio)
    for fallback_stem in ("fanart", "backdrop"):
        if fallback_stem not in stem_prio:
            stem_prio[fallback_stem] = len(stem_prio)

    collected = []
    seen_lower = set()
    for entry in entries:
        entry_lower = entry.lower()
        if entry_lower in seen_lower:
            continue
        entry_path = os.path.join(directory, entry)
        is_sym = os.path.islink(entry_path)
        if is_sym and not include_symlinks:
            continue
        if not is_sym and not os.path.isfile(entry_path):
            continue
        num_match = mw_metadata._NUMBERED_BACKDROP_RE.match(entry)
        matched_exp = any(val.matches_artwork_name(entry, exp) for exp in expected_names)
        if not matched_exp and not num_match:
            continue

        seen_lower.add(entry_lower)
        base_stem, _ = os.path.splitext(entry_lower)
        if base_stem in stem_prio:
            sort_key = (
                0,
                exp_lower_prio.get(entry_lower, len(expected_names) + stem_prio[base_stem]),
                stem_prio[base_stem],
                entry_lower,
            )
        elif num_match:
            sort_key = (
                1,
                int(num_match.group(2)),
                stem_prio.get(num_match.group(1).lower(), len(stem_prio)),
                entry_lower,
            )
        else:
            num_val = None
            matched_st = base_stem
            for st in stem_prio:
                m_st = re.match(rf"^{re.escape(st)}(?:[-_](\d+)|(\d+))$", base_stem)
                if m_st:
                    matched_st = st
                    num_val = int(m_st.group(1) or m_st.group(2))
                    break
            if num_val is not None:
                sort_key = (1, num_val, stem_prio.get(matched_st, len(stem_prio)), entry_lower)
            else:
                sort_key = (2, 0, len(stem_prio), entry_lower)
        collected.append((sort_key, entry, is_sym))

    collected.sort(key=lambda item: item[0])
    if include_symlinks:
        return [(entry, is_sym) for _, entry, is_sym in collected]
    return [entry for _, entry, _ in collected]


@search_api.route('/series/existing-artwork', methods=['GET'])
def handle_api_series_existing_artwork():
    from gui.core.artwork_validators import get_validator
    from gui.core.helpers import is_path_allowed

    q = request.args
    show_folder = str(q.get("show_folder") or q.get("show_name") or q.get("project_name") or "").strip()
    role = str(q.get("role") or "").strip().lower()
    nas_destination_id = str(q.get("nas_destination_id") or q.get("destination_id") or "").strip()
    clean_title = str(q.get("clean_title") or "").strip()

    if role not in ("poster", "backdrop", "logo", "season_poster", "episode_thumb"):
        return jsonify({"error": "Ungültige Artwork-Rolle."}), 400
    if (
        not show_folder
        or show_folder in (".", "..")
        or ".." in show_folder
        or "/" in show_folder
        or "\\" in show_folder
        or any(ord(c) < 32 or ord(c) == 127 for c in show_folder)
    ):
        return jsonify({"error": "Ungültiger Serienordner."}), 400
    if clean_title and ("/" in clean_title or "\\" in clean_title or "\x00" in clean_title or ".." in clean_title):
        return jsonify({"error": "Ungültiger clean_title."}), 400

    season_num = None
    episode_num = None
    if role in ("season_poster", "episode_thumb"):
        raw_s = q.get("season")
        if raw_s is None or str(raw_s).strip() == "":
            return jsonify({"error": "Parameter 'season' erforderlich."}), 400
        try:
            season_num = int(raw_s)
        except (ValueError, TypeError):
            return jsonify({"error": "Ungültige Staffelnummer."}), 400
        if season_num < 0:
            return jsonify({"error": "Ungültige Staffelnummer."}), 400
    if role == "episode_thumb":
        raw_e = q.get("episode")
        if raw_e is not None and str(raw_e).strip() != "":
            try:
                episode_num = int(raw_e)
            except (ValueError, TypeError):
                return jsonify({"error": "Ungültige Episodennummer."}), 400
            if episode_num < 0:
                return jsonify({"error": "Ungültige Episodennummer."}), 400

    backdrop_index = 0
    raw_index = q.get("index")
    if raw_index is not None and str(raw_index).strip() != "":
        try:
            backdrop_index = int(str(raw_index).strip())
        except (ValueError, TypeError):
            return jsonify({"error": "Ungültiger index-Parameter."}), 400
        if backdrop_index < 0:
            return jsonify({"error": "Ungültiger index-Parameter."}), 400
        if role != "backdrop" and backdrop_index != 0:
            return jsonify({"error": "Parameter 'index' wird nur für role=backdrop unterstützt."}), 400

    settings = load_settings()
    val = get_validator(settings.get("media_server", "emby") or "emby")
    if role == "season_poster" and not val.supports_season_posters:
        return jsonify({"error": "Staffel-Poster werden für diesen Medienserver nicht unterstützt."}), 404

    nas_root = str(settings.get("nas_root") or "").strip()
    outbox_root = str(settings.get("outbox_dir") or "").strip()
    sync_cats = settings.get("sync_categories", []) if isinstance(settings.get("sync_categories"), list) else []

    subs = []
    if not nas_destination_id or nas_destination_id == "all":
        for preferred_sub in ("/Serien", "/Dokus/Doku-Serien"):
            if preferred_sub not in subs:
                subs.append(preferred_sub)
        for cat in sync_cats:
            ns = str(cat.get("nas_sub") or "").strip()
            if ns and ns not in subs:
                subs.append(ns)
    else:
        matched_sub = None
        for cat in sync_cats:
            if str(cat.get("id") or "") == nas_destination_id:
                matched_sub = str(cat.get("nas_sub") or "").strip()
                break
        if not matched_sub:
            for cat in sync_cats:
                ns = str(cat.get("nas_sub") or "").strip()
                if ns and ns in nas_destination_id:
                    matched_sub = ns
                    break
        subs.append(matched_sub or "/Serien")

    nas_roots = []
    outbox_roots = []
    for ns in subs:
        rel_ns = ns.lstrip("/\\")
        if nas_root:
            nas_roots.append(os.path.join(nas_root, rel_ns))
        if outbox_root:
            outbox_roots.append(os.path.join(outbox_root, rel_ns))
    candidate_roots = nas_roots + outbox_roots

    seen_roots = set()
    symlink_blocked = False
    for root in candidate_roots:
        if not root or os.path.islink(root) or not os.path.isdir(root):
            continue
        real_root = os.path.realpath(root)
        if real_root in seen_roots or not is_path_allowed(real_root):
            continue
        seen_roots.add(real_root)

        show_dir = os.path.join(real_root, show_folder)
        if os.path.islink(show_dir):
            symlink_blocked = True
            continue
        if not os.path.isdir(show_dir):
            continue
        real_show = os.path.realpath(show_dir)
        if os.path.commonpath([real_root, real_show]) != real_root or not is_path_allowed(real_show):
            continue

        rel_target = None
        if role == "poster":
            rel_target = val.find_existing_artwork_relpath(real_show, val.get_series_poster_names())
        elif role == "backdrop":
            bd_slots = _collect_existing_series_backdrops(real_show, val, include_symlinks=True)
            if backdrop_index < len(bd_slots):
                cand_name, is_sym = bd_slots[backdrop_index]
                if is_sym:
                    symlink_blocked = True
                    continue
                rel_target = cand_name
        elif role == "logo":
            rel_target = val.find_existing_artwork_relpath(real_show, val.get_series_logo_names())
        elif role == "season_poster":
            rel_target = val.find_existing_artwork_relpath(real_show, val.get_season_poster_names(season_num))
        elif role == "episode_thumb":
            found_ep = _find_episode_thumb_on_nas(real_show, season_num, episode_num, clean_title)
            if found_ep:
                rel_target = os.path.relpath(found_ep, real_show).replace("\\", "/")

        if not rel_target:
            continue

        rel_segs = [show_folder] + [s for s in rel_target.replace("\\", "/").split("/") if s]
        payload, status_code = _resolve_confined_existing_artwork_bytes(real_root, rel_segs)
        if status_code == "symlink":
            symlink_blocked = True
            continue
        if status_code == "ok" and payload:
            data, mime = payload
            resp = Response(data, status=200, mimetype=mime)
            resp.headers["Content-Type"] = mime
            resp.headers["Content-Security-Policy"] = "default-src 'none'"
            resp.headers["X-Content-Type-Options"] = "nosniff"
            resp.headers["Cache-Control"] = "private, no-cache"
            return resp

    if symlink_blocked:
        return jsonify({"error": "Symlink-Pfad blockiert."}), 400
    return jsonify({"error": "Vorhandenes Artwork nicht gefunden."}), 404


@search_api.route('/artwork/episode-thumbs', methods=['POST'])
def handle_api_artwork_episode_thumbs():
    import tempfile as _tempfile
    from gui.core import media as _media
    from gui.core.helpers import find_sample_video_files, is_path_allowed
    from gui.core.series_helper import resolve_series_folder_name
    try:
        raw_params = request.get_json(silent=True)
        if raw_params is not None and not isinstance(raw_params, dict): return jsonify({"error": "JSON-Objekt erwartet."}), 400
        params, settings = raw_params or {}, load_settings()
        inbox_dir = str(settings.get("inbox_dir") or "").strip()
        real_inbox = os.path.realpath(os.path.abspath(inbox_dir)) if inbox_dir else ""
        if not real_inbox or not os.path.isdir(real_inbox) or not is_path_allowed(real_inbox): return jsonify({"error": "Inbox nicht verfügbar."}), 400
        project, real_base, single_file = str(params.get("project") or "").strip(), real_inbox, None
        if project:
            real_proj, _ = _confine_no_symlink(real_inbox, real_inbox, project, require_video=False)
            if real_proj == real_inbox or not os.path.exists(real_proj): return jsonify({"error": "Projekt nicht gefunden."}), 404
            if os.path.isfile(real_proj): single_file = project
            else: real_base = real_proj
        def _po(val, fb=0):
            try: num = int(val if val is not None else fb)
            except (ValueError, TypeError): raise ValueError("Ungültiger scene_offset.")
            if not (0 <= num <= 4): raise ValueError("scene_offset außerhalb 0..4.")
            return num
        def_off = _po(params.get("scene_offset", 0))
        raw_items, raw_files = params.get("items"), params.get("files")
        if raw_items is not None:
            if not isinstance(raw_items, list) or any(not isinstance(it, dict) or not it.get("file") for it in raw_items): raise ValueError("Ungültige 'items'-Liste.")
            reqs = [dict(it) for it in raw_items]
        elif raw_files is not None:
            if not isinstance(raw_files, list): raise ValueError("'files' muss Liste sein.")
            reqs = [{"file": fn} for fn in raw_files]
        elif single_file: reqs = [{"file": single_file}]
        else: raise ValueError("Keine Dateien übergeben.")
        if len(reqs) > 30: raise ValueError("Maximal 30 Dateien erlaubt.")
        resolved, cands = [], []
        for ent in reqs:
            rp, sz = _confine_no_symlink(real_inbox, real_base, ent["file"], require_video=True)
            rb = os.path.relpath(rp, real_base).replace("\\", "/")
            cands.append((rb, sz)); resolved.append((ent, rp, rb))
        samples = find_sample_video_files(cands, relative_to_project=True)
        for ent, _, rb in resolved:
            if rb in samples: raise ValueError(f"Sample verboten: {ent['file']}")
        prov, sid, fsc = str(params.get("provider") or "").strip().lower(), str(params.get("show_id") or "").strip(), bool(params.get("force_scene", False))
        stills = mw_metadata.fetch_episode_online_stills(prov, sid, seasons={e.get("season") for e, _, _ in resolved if e.get("season") is not None}) if (prov and sid) else {}
        nas_show_dir, nr, ob = None, str(settings.get("nas_root") or "").strip(), str(settings.get("outbox_dir") or "").strip()
        sn, nf = str(params.get("show_name") or "").strip(), params.get("nas_show_folder")
        did = str(params.get("nas_destination_id") or params.get("destination_id") or "").strip()
        if nr and (sn or (isinstance(nf, str) and nf.strip())):
            dc = next((os.path.join(nr, str(c.get("nas_sub") or "").lstrip("/")) for c in settings.get("sync_categories", []) if did and (str(c.get("id") or "") == did or (c.get("nas_sub") and c["nas_sub"] in did))), os.path.join(nr, "Serien"))
            nas_show_dir = os.path.join(dc, resolve_series_folder_name(dc, os.path.join(ob, os.path.relpath(dc, nr)) if ob else "", prov, sid, sn or "Show", nf, log_reason=False))
        from urllib.parse import urlencode as _urlencode
        out = []
        for ent, rp, _ in resolved:
            es, en, ct, off = ent.get("season"), ent.get("episode"), str(ent.get("clean_title") or "").strip(), _po(ent.get("scene_offset", def_off), def_off)
            nas_thumb_path = _find_episode_thumb_on_nas(nas_show_dir, es, en, ct) if (nas_show_dir and es is not None) else None
            nex = bool(nas_thumb_path)
            nas_preview_url = None
            if nex and nas_show_dir:
                q_ep = {
                    "show_folder": os.path.basename(os.path.normpath(nas_show_dir)),
                    "role": "episode_thumb",
                    "season": str(es),
                    "nas_destination_id": did or "/Serien",
                }
                if en is not None:
                    q_ep["episode"] = str(en)
                if ct:
                    q_ep["clean_title"] = ct
                nas_preview_url = f"/api/series/existing-artwork?{_urlencode(q_ep)}"
            st_i = stills.get((int(es), int(en))) if (str(es or "").isdigit() and str(en or "").isdigit()) else None
            ou = st_i["url"] if st_i else None
            ir = {"file": ent["file"], "season": es, "episode": en, "source": "none", "online_url": ou, "url": None, "thumb_url": None, "staged_id": None, "override": None, "timestamp_sec": None, "scene_offset": off, "width": 0, "height": 0, "nas_exists": nex, "nas_preview_url": nas_preview_url}
            if st_i and not bool(ent.get("force_scene", fsc)):
                ir.update({"source": "online", "url": ou, "thumb_url": st_i["thumb_url"], "override": {"mode": "url", "url": ou}})
            else:
                pr = _media.probe_video_streams_for_artwork(rp)
                if pr and pr.get("video_stream_index") is not None:
                    with _tempfile.TemporaryDirectory(prefix="mw_ep_thumb_api_") as wd:
                        frs = _media.extract_video_scene_frames(rp, pr["video_stream_index"], pr.get("duration"), wd, scene_offset=off, is_bt2020=bool(pr.get("is_bt2020")), video_width=pr.get("width", 0), video_height=pr.get("height", 0))
                        if frs:
                            dm = mw_metadata._read_image_file_dimensions(frs[0]["path"]) or (0, 0)
                            st = mw_metadata.stage_artwork_file(frs[0]["path"], ext=".jpg", width=dm[0], height=dm[1])
                            su = f"/api/artwork/staged/{st['id']}"
                            ir.update({"source": "video_scene", "url": su, "thumb_url": su, "staged_id": st["id"], "override": {"mode": "staged", "id": st["id"]}, "timestamp_sec": frs[0].get("timestamp_sec"), "width": int(dm[0] or 0), "height": int(dm[1] or 0)})
            out.append(ir)
        return jsonify({"status": "ok", "items": out, "scene_offset": def_off}), 200
    except ValueError as e: return jsonify({"error": str(e)}), 400
    except Exception as e: return jsonify({"error": str(e)}), 500


def _match_for_entry(fields_or_res, *, media_type, filename, showcase_prefix, extra=None, collections=None):
    from gui.core.collection_matcher import evaluate_collection_matches
    s = extra if extra is not None else fields_or_res
    return evaluate_collection_matches(
        title=fields_or_res.get("title", ""), plot=fields_or_res.get("plot", ""), keywords=s.get("keywords") or [],
        genres=fields_or_res.get("genres") or [], media_type=media_type or "movie", title_en=s.get("title_en", ""),
        plot_en=s.get("plot_en", ""), filename=filename, showcase_prefix=showcase_prefix or s.get("showcase_prefix", ""), collections=collections,
    )


@search_api.route('/metadata/fetch', methods=['GET', 'POST'])
def handle_api_metadata_fetch():
    try:
        params = request.get_json(silent=True) or {}
    except Exception:
        params = {}
    if not isinstance(params, dict): params = {}
    query = request.args
    media_type = query.get("media_type") or params.get("media_type") or ""
    provider = query.get("provider") or params.get("provider") or ""
    providers = params.get("providers")
    if providers is None and query.get("providers"):
        try:
            providers = json.loads(query.get("providers"))
        except Exception:
            providers = None
    fn = str(query.get("filename") or query.get("project_name") or params.get("filename") or params.get("project_name") or "").strip()
    sp = str(query.get("showcase_prefix") or params.get("showcase_prefix") or "").strip()
    ri = params.get("include_suggestions") if "include_suggestions" in params else query.get("include_suggestions")
    opt_in = bool(fn or sp or ri is True or (isinstance(ri, str) and ri.strip().lower() in ("1", "true", "yes")))

    result = {}
    try:
        if providers and isinstance(providers, (list, tuple, dict)) and (not media_type or media_type in ("movie", "doku", "tv", "series", "doku_series")):
            is_tv_cmp = media_type in ("tv", "series", "doku_series")
            result = mw_metadata.fetch_tv_comparison_data(providers) if is_tv_cmp else mw_metadata.fetch_movie_comparison_data(providers)
            if isinstance(result, dict) and isinstance(result.get("providers"), dict):
                try:
                    from gui.core.collections import list_collections
                    cols = list_collections()
                    for e in result["providers"].values():
                        if isinstance(e, dict) and e.get("status") == "ok":
                            e["collection_suggestions"] = _match_for_entry(e.get("fields") or {}, media_type="tvshow" if is_tv_cmp else (media_type or "movie"), filename=fn, showcase_prefix=sp, extra=e, collections=cols)
                except Exception as exc:
                    log_message(f"⚠️ [Sammlungen] Matching übersprungen: {exc}")
        elif media_type == "tv":
            show_id = query.get("show_id", "") or str(params.get("show_id", "") or "")
            result = mw_metadata.fetch_show_nfo_data(provider, show_id)
        elif media_type in ("movie", "doku"):
            movie_id = query.get("movie_id", "") or str(params.get("movie_id", "") or "")
            result = mw_metadata.fetch_movie_nfo_data(provider, movie_id)
        elif media_type == "episode":
            show_id = query.get("show_id", "") or str(params.get("show_id", "") or "")
            season = query.get("season", "") or str(params.get("season", "") or "")
            episode = query.get("episode", "") or str(params.get("episode", "") or "")
            result = mw_metadata.fetch_episode_nfo_data(provider, show_id, season, episode)
        if not providers and media_type in ("movie", "doku", "tv") and isinstance(result, dict) and not result.get("error") and ("keywords" in result or opt_in):
            try:
                result = {**result, "collection_suggestions": _match_for_entry(result, media_type=media_type, filename=fn, showcase_prefix=sp)}
            except Exception as exc:
                log_message(f"⚠️ [Sammlungen] Matching übersprungen: {exc}")
    except Exception as e:
        result = {"error": str(e)}

    return jsonify(result)

