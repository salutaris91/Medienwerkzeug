import os, sys, json, time, shutil, subprocess, urllib, threading
from flask import Blueprint, request, jsonify, Response, send_from_directory
from gui.core.utils import load_settings, save_settings, clean_show_name, load_show_profile, save_show_profile, load_konv_history
from gui.core.helpers import *
from gui.core.helpers import log_queue
from gui.core.transfers import *
from gui.workers.processor import *
import gui.core.media as media
import gui.mw_metadata as mw_metadata

search_api = Blueprint('search_api', __name__)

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
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    project_name = params.get("project_name", "")
    filenames = params.get("filenames", [])
    quality = params.get("quality", 60)
    
    settings = load_settings()
    inbox_root = settings.get("inbox_dir", "")
    
    estimates = {}
    if not inbox_root:
        return jsonify({"estimates": estimates})
        
    if project_name:
        target_dir = os.path.join(inbox_root, project_name)
    else:
        target_dir = inbox_root
        
    estimates = {}
    first_successful_ratio = None
    for f in filenames:
        filepath = os.path.join(target_dir, f)
        if os.path.exists(filepath):
            try:
                size_in = os.path.getsize(filepath)
                if first_successful_ratio is not None:
                    ratio = first_successful_ratio
                else:
                    ratio = media.konvertierung_schaetzen(filepath, quality)
                    first_successful_ratio = ratio
                
                estimated_size = int(size_in * ratio)
                estimates[f] = {
                    "ratio": ratio,
                    "size_in": size_in,
                    "size_out": estimated_size
                }
            except Exception as e:
                print(f"Error estimating size for {f}: {e}")
                estimates[f] = {"error": str(e)}
        else:
            estimates[f] = {"error": "File not found"}
            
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
                tmdb_url_id = _extract_tmdb_movie_id_from_url(q)
                ofdb_url_info = _extract_ofdb_movie_from_url(q)
                if "fernsehserien.de" in q:
                    slug = q.rstrip("/").split("/")[-1]
                    results = [{
                        "id": q,
                        "name": f"{slug.replace('-', ' ').title()} (fernsehserien.de URL)",
                        "provider": "fernsehserien",
                        "media_type": "tv"
                    }]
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
        
    if not project_name:
        return jsonify({"found": False})
        
    settings = load_settings()
    nas_root = settings.get("nas_root", "")
    outbox_root = settings.get("outbox_dir", "")
    if not nas_root or not outbox_root:
        return jsonify({"found": False})
    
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
        
        for np in nfo_paths:
            if os.path.exists(np):
                try:
                    from gui.core.nfo_helper import read_nfo_metadata
                    from gui.core.nfo_mutation import extract_nfo_collections
                    np_collections = extract_nfo_collections(np)
                    if np_collections and not metadata_collections:
                        metadata_collections = np_collections
                    nfo_meta = read_nfo_metadata(np)
                    if nfo_meta.get("mw_provider") and nfo_meta.get("mw_showid"):
                        provider = nfo_meta["mw_provider"]
                        show_id = nfo_meta["mw_showid"]
                        metadata_collections = np_collections
                        break
                except Exception as e:
                    log_message(f"⚠️ NFO-Datei konnte nicht gelesen werden: {np} ({e})")
                    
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
            })
        else:
            return jsonify({
                "found": False,
                "show_name": best_match,
                "folder_found": folder_found,
                "existing_seasons": existing_seasons,
                "metadata_collections": metadata_collections,
            })
            
    return jsonify({"found": False})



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
    except mw_metadata.MetadataKeyMissing as e:
        return jsonify({"error": str(e)}), getattr(e, "status_code", 503)
    except mw_metadata.MetadataProviderUnavailable as e:
        return jsonify({"error": str(e)}), getattr(e, "status_code", 503)
    except Exception as e:
        return jsonify({"error": str(e)}), 502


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
        if providers and isinstance(providers, (list, tuple, dict)) and (not media_type or media_type in ("movie", "doku")):
            result = mw_metadata.fetch_movie_comparison_data(providers)
            if isinstance(result, dict) and isinstance(result.get("providers"), dict):
                try:
                    from gui.core.collections import list_collections
                    cols = list_collections()
                    for e in result["providers"].values():
                        if isinstance(e, dict) and e.get("status") == "ok":
                            e["collection_suggestions"] = _match_for_entry(e.get("fields") or {}, media_type=media_type or "movie", filename=fn, showcase_prefix=sp, extra=e, collections=cols)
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

