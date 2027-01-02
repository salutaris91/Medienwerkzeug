from gui.core.helpers import get_folder_size_bytes
import copy, os, sys, json, time, shutil, subprocess, urllib, threading
from flask import Blueprint, request, jsonify, Response, send_from_directory
from gui.core.utils import (
    load_settings,
    save_settings,
    clean_show_name,
    load_show_profile,
    save_show_profile,
    load_konv_history,
    get_runtime_capabilities,
    MW_APP_VERSION,
    _is_forbidden_allowed_root,
    _find_forbidden_settings_path,
    classify_storage_target,
    merge_storage_targets,
    normalize_settings_model,
    discover_docker_media_roots,
    _inspect_media_root_dir,
)
from gui.core.helpers import *
from gui.core.helpers import log_queue
from gui.core.transfers import *
from gui.workers.processor import *
import gui.core.media as media
import gui.mw_metadata as mw_metadata

system_api = Blueprint('system_api', __name__)
NAS_CONNECT_COOLDOWN_SECONDS = 5
EMBY_RATE_LIMIT_MAX = 5
EMBY_RATE_LIMIT_WINDOW_SECONDS = 60.0
EMBY_TAGS_RATE_LIMIT_MAX = 20
EMBY_TAGS_RATE_LIMIT_WINDOW_SECONDS = 60.0
MAX_EMBY_TAGS = 1000
MAX_EMBY_TAG_LENGTH = 60
SUGGEST_ITEMS_RATE_LIMIT_MAX, KEYWORD_SEARCH_RATE_LIMIT_MAX, KEYWORD_PREVIEW_RATE_LIMIT_MAX = 10, 30, 15
failed_attempts = {}
failed_attempts_lock = threading.Lock()
_emby_rate_limit_hits = {}
_emby_rate_limit_lock = threading.Lock()
_emby_tags_rate_limit_hits, _emby_tags_rate_limit_lock = {}, threading.Lock()
_suggest_items_rate_limit_hits, _suggest_items_rate_limit_lock = {}, threading.Lock()
_keyword_search_rate_limit_hits, _keyword_search_rate_limit_lock = {}, threading.Lock()
_keyword_preview_rate_limit_hits, _keyword_preview_rate_limit_lock = {}, threading.Lock()


def _check_sliding_window_limit(bucket: dict, lock: threading.Lock, max_calls: int, window_s: float = 60.0) -> bool:
    ip, now = request.remote_addr or "127.0.0.1", time.monotonic()
    with lock:
        ts = [t for t in bucket.get(ip, []) if t > now - window_s]
        if len(ts) >= max_calls:
            bucket[ip] = ts; return False
        bucket[ip] = ts + [now]; return True


def _check_emby_rate_limit() -> bool:
    return _check_sliding_window_limit(_emby_rate_limit_hits, _emby_rate_limit_lock, EMBY_RATE_LIMIT_MAX, EMBY_RATE_LIMIT_WINDOW_SECONDS)

# Global variables imported from processor
from gui.workers.processor import SYSTEM_STATUS



@system_api.route('/system/quality-info', methods=['GET'])
def handle_api_quality_info():
    """Liefert die Zuordnung von Qualitätswert zu Encoder-Parameter."""
    quality = request.args.get("quality", "60")
    try:
        from gui.core.media import get_quality_mapping_info
        info = get_quality_mapping_info(quality)
        return jsonify(info)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@system_api.route('/system/capabilities', methods=['GET'])
def handle_api_capabilities():
    caps = get_runtime_capabilities()

    import glob
    import os
    import time
    import subprocess

    # Cache hardware diagnostics for 60 seconds
    if not hasattr(handle_api_capabilities, "last_hw_diag") or time.time() - getattr(handle_api_capabilities, "last_hw_check", 0) > 60:
        devices = glob.glob('/dev/dri/renderD*')
        dri_exists = len(devices) > 0
        device_path = None
        dri_writable = False
        vaapi_probe_success = False

        for dev in sorted(devices):
            if os.access(dev, os.R_OK | os.W_OK):
                dri_writable = True
                device_path = dev
                break

        if dri_writable and device_path:
            # Short FFmpeg probe (software decode of black frame -> VAAPI encode)
            try:
                cmd = ["ffmpeg", "-nostdin", "-vaapi_device", device_path, "-f", "lavfi", "-i", "color=c=black:s=128x128:r=1:d=0.1", "-vf", "format=nv12,hwupload", "-c:v", "hevc_vaapi", "-f", "null", "-"]
                res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
                vaapi_probe_success = (res.returncode == 0)
            except Exception as e:
                log_message(f"⚠️ VAAPI-Probe-Encoding fehlgeschlagen ({device_path}): {e}")

        handle_api_capabilities.last_hw_diag = {
            "dri_exists": dri_exists,
            "dri_writable": dri_writable,
            "device_path": device_path,
            "vaapi_probe_success": vaapi_probe_success
        }
        handle_api_capabilities.last_hw_check = time.time()

    caps["hardware_encoding_diagnostics"] = handle_api_capabilities.last_hw_diag
    return jsonify(caps)

@system_api.route('/system/mounted-roots', methods=['GET'])
def handle_api_mounted_roots():
    """Return discovered Docker media mounts plus existing configured non-cloud roots."""
    runtime = get_runtime_capabilities().get("runtime", "desktop")
    roots = []
    seen_real = set()

    if runtime == "docker":
        for entry in discover_docker_media_roots(runtime="docker"):
            raw_path = entry.get("path")
            if not raw_path:
                continue
            try:
                real_path = os.path.realpath(raw_path)
            except (OSError, ValueError):
                continue
            if real_path in seen_real:
                continue
            seen_real.add(real_path)
            root_item = dict(entry)
            root_item["source"] = "docker_mount"
            roots.append(root_item)

    settings = load_settings()
    configured_candidates = []
    for key in ("inbox_dir", "outbox_dir", "nas_root"):
        val = settings.get(key)
        if isinstance(val, str) and val.strip():
            configured_candidates.append(val.strip())

    for target in settings.get("storage_targets", []):
        if not isinstance(target, dict):
            continue
        if classify_storage_target(target) == "cloud":
            continue
        val = target.get("root_path") or target.get("path")
        if isinstance(val, str) and val.strip():
            configured_candidates.append(val.strip())

    for list_key in ("import_sources", "local_download_folders"):
        for item in settings.get(list_key, []):
            val = item if isinstance(item, str) else (item.get("path") if isinstance(item, dict) else None)
            if isinstance(val, str) and val.strip():
                configured_candidates.append(val.strip())

    for raw_candidate in configured_candidates:
        if _is_forbidden_allowed_root(raw_candidate):
            continue
        try:
            expanded = os.path.expanduser(raw_candidate)
            real_path = os.path.realpath(expanded)
        except (OSError, ValueError):
            continue
        if _is_forbidden_allowed_root(real_path):
            continue
        if real_path in seen_real:
            continue
        try:
            if not os.path.isdir(real_path):
                continue
        except OSError:
            continue
        seen_real.add(real_path)
        root_item = _inspect_media_root_dir(real_path)
        root_item["source"] = "configured"
        roots.append(root_item)

    return jsonify({"runtime": runtime, "roots": roots})


@system_api.route('/healthz', methods=['GET'])
def handle_api_healthz():
    return jsonify({"ok": True})


@system_api.route('/settings', methods=['GET', 'POST'])
def handle_api_settings():
    from gui.core.persistence import (
        SecondarySettingsValidationError,
        update_settings,
        save_env_keys,
        load_env_keys,
        mask_credential,
        is_masked,
        normalize_tag_profiles,
        normalize_quick_tags,
        validate_secondary_upload_settings_patch,
    )
    import gui.mw_metadata as mw_metadata

    if request.method == 'POST':
        try:
            params = request.get_json() or {}
        except Exception:
            params = {}
        if not isinstance(params, dict):
            params = {}

        current_settings = load_settings()

        # Validate key fields: reject masked values and whitespace-only values
        key_fields = ["tmdb_api_key", "tvdb_api_key", "emby_api_key", "telegram_token", "telegram_chat_id", "whatsapp_apikey", "whatsapp_phone"]
        field_feedback = {}
        for k in key_fields:
            if k in params:
                val = params[k]
                if isinstance(val, str):
                    if val != "" and val.strip() == "":
                        return jsonify({"error": f"Ungültiger Wert für '{k}': Enthält nur Leerzeichen.", "field": k}), 400
                    if is_masked(val) or "****" in val:
                        return jsonify({"error": f"Maskierter Wert für '{k}' erkannt. Bitte das Feld vollständig leeren und den Key neu eingeben.", "field": k}), 400
                    if k == "emby_api_key":
                        from gui.core.emby_client import EmbyValidationError, validate_emby_api_key
                        try:
                            params[k] = validate_emby_api_key(val, allow_empty=True)
                        except EmbyValidationError as exc:
                            return jsonify({"error": str(exc), "field": k}), 400
                    else:
                        params[k] = val.strip()
                field_feedback[k] = {"status": "saved"}

        # Validate Emby base URL (LAN/Tailscale whitelist + bounded DNS check, W2 skip for unchanged canonical hostname)
        if "emby_url" in params:
            raw_emby_url = params.get("emby_url")
            if raw_emby_url is None or (isinstance(raw_emby_url, str) and not raw_emby_url.strip()):
                params["emby_url"] = ""
            else:
                from gui.core.emby_client import (
                    DEFAULT_DNS_TIMEOUT,
                    EmbyConnectionError,
                    EmbyValidationError,
                    resolve_and_validate_ips,
                    validate_emby_url,
                )
                try:
                    url_info = validate_emby_url(raw_emby_url)
                    skip_dns = False
                    if not url_info["is_ip_literal"]:
                        saved_url = current_settings.get("emby_url")
                        if isinstance(saved_url, str) and saved_url.strip():
                            try:
                                saved_info = validate_emby_url(saved_url)
                                skip_dns = (saved_info["normalized_url"] == url_info["normalized_url"])
                            except EmbyValidationError:
                                skip_dns = False
                    if not skip_dns:
                        resolve_and_validate_ips(
                            url_info["host"],
                            url_info["port"],
                            is_ip_literal=url_info["is_ip_literal"],
                            dns_timeout=DEFAULT_DNS_TIMEOUT,
                        )
                    params["emby_url"] = url_info["normalized_url"]
                except (EmbyValidationError, EmbyConnectionError) as exc:
                    return jsonify({"error": str(exc), "field": "emby_url"}), 400

        # Strict boolean type validation MUST run before any http:// TLS reset
        for bool_key in ("emby_enabled", "emby_allow_self_signed", "emby_auto_sync"):
            if bool_key in params:
                if not isinstance(params[bool_key], bool):
                    return jsonify({
                        "error": f"Ungültiger Wert für '{bool_key}': Boolean (true/false) erwartet.",
                        "field": bool_key,
                    }), 400

        # Force emby_allow_self_signed=False whenever the effective emby_url is empty or non-HTTPS
        effective_emby_url = (
            params["emby_url"]
            if "emby_url" in params
            else str(current_settings.get("emby_url") or "").strip()
        )
        if not effective_emby_url or not effective_emby_url.lower().startswith("https://"):
            params["emby_allow_self_signed"] = False

        # Strict validation of tag_profiles & quick_tags when present (partial POSTs preserve existing values)
        if "tag_profiles" in params:
            try:
                params["tag_profiles"] = normalize_tag_profiles(params["tag_profiles"], strict=True)
            except ValueError as exc:
                return jsonify({"error": str(exc), "field": "tag_profiles"}), 400
        if "quick_tags" in params:
            try:
                params["quick_tags"] = normalize_quick_tags(params["quick_tags"], strict=True)
            except ValueError as exc:
                return jsonify({"error": str(exc), "field": "quick_tags"}), 400

        # Strict validation of secondary_upload_* fields (partial POSTs preserve existing values)
        try:
            sec_patch = validate_secondary_upload_settings_patch(params, current_settings)
            params.update(sec_patch)
        except SecondarySettingsValidationError as exc:
            return jsonify({"error": exc.message, "field": exc.field}), 400

        # Reject forbidden system/config/app/persistence roots before persisting .env or settings.json
        forbidden_hit = _find_forbidden_settings_path(params)
        if forbidden_hit is not None:
            bad_field, bad_path = forbidden_hit
            return jsonify({
                "error": f"Der Pfad '{bad_path}' ist als System-, App- oder Konfigurationsverzeichnis für '{bad_field}' nicht erlaubt.",
                "field": bad_field,
            }), 400

        # Extract env variables from params
        env_updates = {}
        if "tmdb_api_key" in params:
            val = params.pop("tmdb_api_key")
            env_updates["TMDB_API_KEY"] = val
        if "tvdb_api_key" in params:
            val = params.pop("tvdb_api_key")
            env_updates["TVDB_API_KEY"] = val
        if "emby_api_key" in params:
            val = params.pop("emby_api_key")
            env_updates["EMBY_API_KEY"] = val

        # Save env variables if changed (keep exact previous values for rollback, "" for previously unset keys)
        prev_env_values = {}
        if env_updates:
            prev_env = load_env_keys()
            prev_env_values = {k: prev_env.get(k, "") for k in env_updates}
            save_env_keys(env_updates)
            if "TMDB_API_KEY" in env_updates or "TVDB_API_KEY" in env_updates:
                mw_metadata.reload_metadata_keys()

        old_inbox_dir = current_settings.get("inbox_dir")

        has_storage_targets = "storage_targets" in params and isinstance(params.get("storage_targets"), list)
        if has_storage_targets:
            # storage_targets is the authoritative master over stale legacy keys
            params.pop("nas_root", None)
            params.pop("pcloud_dir", None)

        def mutate(data):
            if "storage_targets" not in data or not data.get("storage_targets"):
                normalize_settings_model(data)
            if has_storage_targets:
                existing_targets = data.get("storage_targets") or []
                incoming_ids = {
                    str(t.get("id") or "").strip().lower()
                    for t in params["storage_targets"]
                    if isinstance(t, dict) and str(t.get("id") or "").strip()
                }
                # Preserve built-in slots ("nas", "pcloud") if omitted from a partial payload
                # while still allowing explicit deletion of custom targets from the Settings UI.
                preserved_existing = [
                    t for t in existing_targets
                    if isinstance(t, dict) and (
                        str(t.get("id") or "").strip().lower() in incoming_ids
                        or str(t.get("id") or "").strip().lower() in ("nas", "pcloud")
                    )
                ]
                data["storage_targets"] = merge_storage_targets(
                    preserved_existing,
                    params["storage_targets"],
                    partial=True,
                )
            else:
                if "nas_root" in params:
                    nas_val = str(params["nas_root"] or "")
                    for target in data.get("storage_targets", []):
                        if isinstance(target, dict) and str(target.get("id") or "").strip().lower() == "nas":
                            target["root_path"] = nas_val
                if "pcloud_dir" in params:
                    pcloud_val = str(params["pcloud_dir"] or "")
                    for target in data.get("storage_targets", []):
                        if isinstance(target, dict) and str(target.get("id") or "").strip().lower() == "pcloud":
                            target["root_path"] = pcloud_val
            for k, v in params.items():
                if k == "storage_targets" and has_storage_targets:
                    continue
                data[k] = v

        def _rollback_env_keys():
            if not prev_env_values:
                return
            try:
                save_env_keys(prev_env_values)
            except Exception as rollback_exc:
                log_message(f"❌ .env-Rollback nach Einstellungsfehler fehlgeschlagen: {rollback_exc}")
            if "TMDB_API_KEY" in prev_env_values or "TVDB_API_KEY" in prev_env_values:
                try:
                    mw_metadata.reload_metadata_keys()
                except Exception as reload_exc:
                    log_message(f"⚠️ Metadaten-Key-Reload nach Rollback fehlgeschlagen: {reload_exc}")

        try:
            saved_ok = update_settings(mutate)
        except Exception as exc:
            log_message(f"❌ Fehler beim Speichern der Einstellungen: {exc}")
            _rollback_env_keys()
            return jsonify({"error": "Failed to save settings", "field_feedback": field_feedback}), 500

        if saved_ok:
            if "inbox_dir" in params and params.get("inbox_dir") != old_inbox_dir:
                from gui.api.project_api import invalidate_inbox_cache
                invalidate_inbox_cache(clear_codec_cache=True)
            try:
                from gui.core.cleanup import invalidate_cleanup_suggest_cache
                invalidate_cleanup_suggest_cache()
            except Exception as exc:
                log_message(f"⚠️ Cleanup-Vorschlags-Cache konnte nach Einstellungsänderung nicht invalidiert werden: {exc}")
            if params.get("secondary_upload_paused") is False:
                try:
                    from gui.core.notifications import clear_secondary_auth_warning_state
                    clear_secondary_auth_warning_state()
                except Exception as exc:
                    log_message(f"⚠️ Auth-Warnstatus konnte nach Einstellungsänderung nicht zurückgesetzt werden: {exc}")
            try:
                from gui.workers.processor import wake_secondary_worker
                wake_secondary_worker()
            except Exception as exc:
                log_message(f"⚠️ Worker für sekundäre Speicherziele konnte nach Einstellungsänderung nicht geweckt werden: {exc}")
            resp_payload = {"status": "success", "fields": field_feedback}
            if "tag_profiles" in params:
                resp_payload["tag_profiles"] = params["tag_profiles"]
            if "quick_tags" in params:
                resp_payload["quick_tags"] = params["quick_tags"]
            return jsonify(resp_payload)
        else:
            _rollback_env_keys()
            return jsonify({"error": "Failed to save settings", "field_feedback": field_feedback}), 500
    else:
        settings = load_settings()

        # Mask credentials instead of popping them blindly
        settings["telegram_token"] = mask_credential(settings.get("telegram_token", ""))
        settings["telegram_chat_id"] = mask_credential(settings.get("telegram_chat_id", ""))
        settings["whatsapp_apikey"] = mask_credential(settings.get("whatsapp_apikey", ""))
        settings["whatsapp_phone"] = mask_credential(settings.get("whatsapp_phone", ""))

        # Also append masked env keys
        env_keys = load_env_keys()
        settings["tmdb_api_key"] = mask_credential(env_keys.get("TMDB_API_KEY", ""))
        settings["tvdb_api_key"] = mask_credential(env_keys.get("TVDB_API_KEY", ""))
        settings["emby_api_key"] = mask_credential(env_keys.get("EMBY_API_KEY", ""))

        return jsonify(settings)



@system_api.route('/check-dependencies', methods=['GET', 'POST'])
def handle_api_check_dependencies():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    force = query.get("force", "false").lower() == "true"
    results = check_dependency_status(force_updates=force)
    return jsonify(results)



@system_api.route('/update-status', methods=['GET'])
def handle_api_update_status():
    from gui.core.persistence import load_env_keys
    env_keys = load_env_keys()
    repo = os.environ.get("MW_UPDATE_REPO") or env_keys.get("MW_UPDATE_REPO", "")

    if not repo:
        return jsonify({
            "update_check_available": False,
            "current_version": MW_APP_VERSION,
            "latest_version": None,
            "update_available": False,
            "runtime": get_runtime_capabilities().get("runtime", "desktop")
        })

    latest_version = fetch_latest_github_version(repo)
    if not latest_version:
        return jsonify({
            "update_check_available": True,
            "current_version": MW_APP_VERSION,
            "latest_version": None,
            "update_available": False,
            "error": "Fehler beim Abrufen der neuesten Version von GitHub",
            "runtime": get_runtime_capabilities().get("runtime", "desktop")
        })

    update_available = False
    try:
        from packaging import version
        update_available = version.parse(latest_version) > version.parse(MW_APP_VERSION)
    except Exception:
        try:
            import re
            l_parts = [int(x) for x in re.findall(r"\d+", MW_APP_VERSION)]
            r_parts = [int(x) for x in re.findall(r"\d+", latest_version)]
            update_available = r_parts > l_parts
        except Exception:
            update_available = (latest_version.strip() != MW_APP_VERSION.strip())

    runtime = get_runtime_capabilities().get("runtime", "desktop")
    recommended_command = ""
    if runtime == "docker":
        recommended_command = "docker compose pull && docker compose up -d"

    return jsonify({
        "update_check_available": True,
        "current_version": MW_APP_VERSION,
        "latest_version": latest_version,
        "update_available": update_available,
        "runtime": runtime,
        "recommended_command": recommended_command
    })





def _get_profile_logic():
    show_name = request.args.get("show_name", "").strip()
    if not show_name:
        try:
            params = request.get_json() or {}
        except Exception:
            params = {}
        show_name = params.get("show_name", "").strip()
    if not show_name:
        return jsonify({"error": "show_name parameter is missing"}), 400
    profile = load_show_profile(show_name)
    return jsonify(profile)

def _post_profile_logic():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    show_name = params.get("show_name")
    profile_data = params.get("profile")
    if not show_name or not profile_data:
        return jsonify({"error": "show_name or profile parameter is missing"}), 400
    success = save_show_profile(show_name, profile_data)
    if success:
        from gui.api.project_api import invalidate_inbox_cache
        invalidate_inbox_cache()
    return jsonify({"success": success})

@system_api.route('/profile', methods=['GET', 'POST'])
def handle_api_profile():
    if request.method == 'GET' or (request.method == 'POST' and not request.is_json):
        return _get_profile_logic()
    else:
        return _post_profile_logic()

@system_api.route('/get-profile', methods=['GET'])
def handle_api_get_profile():
    return _get_profile_logic()

@system_api.route('/post-profile', methods=['POST'])
def handle_api_post_profile():
    return _post_profile_logic()



@system_api.route('/system-restart', methods=['POST'])
@system_api.route('/system/restart', methods=['POST'])
def handle_api_system_restart():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    active_count = 0
    from gui.core.jobs import ACTIVE_JOB_STATUSES, get_all_jobs
    for job in get_all_jobs():
        if job.get("status") in ACTIVE_JOB_STATUSES or job.get("status") in ("uploading_secondary", "pausing_secondary"):
            active_count += 1

    if active_count > 0:
        return jsonify({
            "status": "busy",
            "message": "Der Server kann nicht neu gestartet werden, da aktuell noch Konvertierungen oder Dateiübertragungen laufen!"
        })

    # Run after sending the response. Docker owns the process lifecycle and
    # restarts the container; only the desktop runtime may spawn its successor.
    threading.Thread(target=_restart_server_process, daemon=True).start()
    return jsonify({"status": "restarting"})


def _restart_server_process():
    time.sleep(1.0)
    runtime = get_runtime_capabilities().get("runtime", "desktop")

    if runtime == "docker":
        print("Requesting container restart via Docker supervisor...", flush=True)
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(0)
        return

    print("Restarting desktop server process via subprocess...", flush=True)
    main_py = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), "main.py"))
    env = os.environ.copy()
    project_root = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(__file__)), ".."))

    existing_pythonpath = env.get("PYTHONPATH", "")
    pythonpath_parts = [project_root]
    if existing_pythonpath:
        pythonpath_parts.append(existing_pythonpath)
    env["PYTHONPATH"] = os.pathsep.join(pythonpath_parts)

    args = [sys.executable, main_py, "--restarted"]
    try:
        subprocess.Popen(args, env=env, close_fds=True, start_new_session=True)
        sys.stdout.flush()
        sys.stderr.flush()
        os._exit(0)
    except Exception as exc:
        print(f"Error spawning restart process: {exc}", file=sys.stderr, flush=True)



@system_api.route('/status', methods=['GET', 'POST'])
def handle_api_status():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    settings = load_settings()
    inbox = settings.get("inbox_dir")
    if not inbox:
        inbox = os.path.expanduser("~/Downloads/Medien Input")
    outbox = settings.get("outbox_dir")
    if not outbox:
        outbox = os.path.expanduser("~/Downloads/Medien Output")

    os.makedirs(inbox, exist_ok=True)
    os.makedirs(outbox, exist_ok=True)

    projects = []
    project_types = {}
    video_exts = ('.mp4', '.mkv', '.avi', '.webm', '.mov', '.ts', '.m2ts', '.flv', '.3gp', '.wmv')
    for d in os.listdir(inbox):
        if d.startswith("."):
            continue
        full_path = os.path.join(inbox, d)
        if os.path.isdir(full_path):
            projects.append(d)
            project_types[d] = True
        elif os.path.isfile(full_path) and os.path.splitext(d)[1].lower() in video_exts:
            projects.append(d)
            project_types[d] = False

    import time
    # Cache NAS status and details for 30 seconds to avoid P5 pinging constantly
    force_check = request.args.get("force_nas_check", "false").lower() == "true"
    if not hasattr(handle_api_status, "last_nas_details") or force_check or time.time() - getattr(handle_api_status, "last_nas_check", 0) > 30:
        handle_api_status.last_nas_details = check_nas_connection_details()
        handle_api_status.last_nas_status = handle_api_status.last_nas_details["status"]
        handle_api_status.last_nas_check = time.time()

    from gui.workers.processor import SYSTEM_METRICS, METRICS_LOCK
    with METRICS_LOCK:
        inbox_size_gb = SYSTEM_METRICS.get('inbox_size_gb')
        outbox_size_gb = SYSTEM_METRICS.get('outbox_size_gb')
        inbox_bytes = SYSTEM_METRICS.get('inbox_bytes')
        outbox_bytes = SYSTEM_METRICS.get('outbox_bytes')
        metrics_loading = (SYSTEM_METRICS.get('last_updated', 0) == 0)

    # Use 0.0 as fallback for UI if None
    inbox_val = inbox_size_gb if inbox_size_gb is not None else 0.0
    outbox_val = outbox_size_gb if outbox_size_gb is not None else 0.0

    status = {
        "nas_status": handle_api_status.last_nas_status,
        "nas_details": handle_api_status.last_nas_details,
        "inbox_path": inbox,
        "outbox_path": outbox,
        "streamfab_downloads": check_streamfab(),
        "projects": sorted(projects),
        "project_types": project_types,
        "inbox_size_gb": inbox_val,
        "outbox_size_gb": outbox_val,
        "inbox_bytes": inbox_bytes if inbox_bytes is not None else 0,
        "outbox_bytes": outbox_bytes if outbox_bytes is not None else 0,
        "metrics_loading": metrics_loading
    }

    return jsonify(status)


@system_api.route('/nas/test', methods=['POST'])
def handle_api_nas_test():
    """Prüft die NAS-Verbindung live anhand der gesendeten (ungespeicherten) Konfigurationsdaten."""
    try:
        data = request.json or {}
        nas_ip = data.get("nas_ip", "").strip()
        nas_ip_backup = data.get("nas_ip_backup", "").strip()
        nas_share = data.get("nas_share", "").strip()
        root_path = data.get("root_path", "").strip()

        # Test 3: Lokaler Pfad vorhanden und lesbar (getrennt ermittelt)
        local_path_exists = os.path.isdir(root_path) if root_path else False
        local_path_readable = False
        if local_path_exists:
            try:
                local_path_readable = os.access(root_path, os.R_OK)
            except Exception:
                pass

        # Test 1: Server erreichbar (Port 445 auf Primary oder Backup IP)
        server_reachable = False
        reachable_ip = None
        is_docker = get_runtime_capabilities()["runtime"] == "docker"
        if is_docker and local_path_exists and local_path_readable:
            server_reachable = True
            reachable_ip = "Container-Pfad erreichbar"
        elif not nas_ip and not nas_ip_backup and local_path_exists and local_path_readable:
            server_reachable = True
            reachable_ip = "Lokal gemountet (keine IP erforderlich)"
        else:
            for ip in [nas_ip, nas_ip_backup]:
                if not ip:
                    continue
                try:
                    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                    s.settimeout(0.3)
                    s.connect((ip, 445))
                    s.close()
                    server_reachable = True
                    reachable_ip = ip
                    break
                except Exception:
                    pass

        # Test 2: Freigabe angegeben (unter Docker oder bei rein lokal gemountetem Pfad nicht erforderlich)
        is_docker = get_runtime_capabilities()["runtime"] == "docker"
        local_or_docker = (not nas_ip and not nas_ip_backup and local_path_exists and local_path_readable) or (is_docker and local_path_exists and local_path_readable)

        if local_or_docker:
            share_specified = True
        else:
            share_specified = bool(nas_share)

        # Test 4: Bibliotheksordner vorhanden & fehlende Kategorien ermitteln
        categories_found = False
        missing_categories = []

        settings = load_settings()
        sync_cats = settings.get("sync_categories", [])

        if local_path_exists and local_path_readable and root_path and sync_cats:
            valid_cats = 0
            for cat in sync_cats:
                nas_sub = (cat.get("targets") or {}).get("nas") or cat.get("nas_sub", "")
                if not nas_sub:
                    continue
                cat_path = os.path.join(root_path, nas_sub.lstrip("/"))
                if os.path.isdir(cat_path) and os.access(cat_path, os.R_OK):
                    valid_cats += 1
                else:
                    missing_categories.append(nas_sub)
            if valid_cats > 0:
                categories_found = True

        # Prüfen, ob Medienordner vorhanden sind
        media_folders_found = False
        if categories_found:
            # Deep copy so loaded/cached storage_targets are never mutated in-place
            temp_settings = copy.deepcopy(settings)
            temp_settings["nas_root"] = root_path
            for target in temp_settings.get("storage_targets", []):
                if isinstance(target, dict) and classify_storage_target(target) == "nas":
                    target["root_path"] = root_path
                    target["nas_ip"] = nas_ip
                    target["nas_ip_backup"] = nas_ip_backup
                    target["nas_share"] = nas_share
            from gui.core.transfers import walk_nas_categories
            shows_gen = walk_nas_categories(temp_settings)
            try:
                next(shows_gen)
                media_folders_found = True
            except StopIteration:
                media_folders_found = False

        return jsonify({
            "server_reachable": server_reachable,
            "reachable_ip": reachable_ip,
            "share_specified": share_specified,
            "share_required": not local_or_docker,
            "local_path_exists": local_path_exists,
            "local_path_readable": local_path_readable,
            "categories_found": categories_found,
            "missing_categories": missing_categories,
            "media_folders_found": media_folders_found
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@system_api.route('/nas/connect', methods=['POST'])
def handle_api_nas_connect():
    """Try to mount the configured NAS immediately and refresh the cached status."""
    caps = get_runtime_capabilities()
    if not caps["capabilities"]["mount_nas"]:
        nas_details = check_nas_connection_details()
        return jsonify({
            "ok": False,
            "nas_status": nas_details["status"],
            "nas_details": nas_details,
            "message": "NAS muss im Docker-Betrieb als externes Volume gemountet sein."
        }), 403

    now = time.time()
    last_attempt = getattr(handle_api_nas_connect, "last_attempt", 0)
    if now - last_attempt < NAS_CONNECT_COOLDOWN_SECONDS:
        cached_details = getattr(handle_api_status, "last_nas_details", None)
        if not cached_details:
            cached_details = check_nas_connection_details()
        return jsonify({
            "ok": False,
            "nas_status": cached_details["status"],
            "nas_details": cached_details,
            "message": "Bitte warte kurz, bevor du erneut eine NAS-Verbindung startest."
        }), 429
    handle_api_nas_connect.last_attempt = now

    try:
        ensure_nas_mounted(allow_finder_fallback=True)
        nas_details = check_nas_connection_details()
        nas_status = nas_details["status"]
        handle_api_status.last_nas_details = nas_details
        handle_api_status.last_nas_status = nas_status
        handle_api_status.last_nas_check = now

        if nas_status == "connected":
            return jsonify({
                "ok": True,
                "nas_status": nas_status,
                "nas_details": nas_details,
                "message": "NAS wurde erfolgreich verbunden."
            })

        if nas_status == "connected_but_no_library_paths":
            return jsonify({
                "ok": True,
                "warning": True,
                "nas_status": nas_status,
                "nas_details": nas_details,
                "message": nas_details.get("error_message") or "NAS ist verbunden, aber es wurden keine Kategoriepfade gefunden."
            })

        if nas_status == "available_not_mounted":
            message = nas_details.get("error_message") or (
                "NAS ist erreichbar, konnte aber nicht eingebunden werden. "
                "Bitte prüfe die SMB-Zugangsdaten im macOS-Schlüsselbund."
            )
        else:
            message = nas_details.get("error_message") or (
                "NAS konnte nicht erreicht werden. Bitte prüfe Netzwerk, "
                "Tailscale und die SMB-Einstellungen."
            )

        return jsonify({"ok": False, "nas_status": nas_status, "nas_details": nas_details, "message": message}), 503
    except Exception as e:
        log_message(f"❌ Manueller NAS-Verbindungsversuch fehlgeschlagen: {e}")
        nas_details = check_nas_connection_details()
        if nas_details.get("error_message") is None:
            nas_details["error_message"] = f"Fehler beim Verbinden: {e}"
        handle_api_status.last_nas_details = nas_details
        handle_api_status.last_nas_status = nas_details["status"]
        handle_api_status.last_nas_check = now
        return jsonify({
            "ok": False,
            "nas_status": nas_details["status"],
            "nas_details": nas_details,
            "message": f"NAS-Verbindung fehlgeschlagen: {e}"
        }), 500



def resolve_folder_request_path(params):
    path = params.get("path")
    category_id = params.get("category_id")

    folder_path = None

    if path:
        if path and os.path.exists(path) and os.path.isfile(path):
            folder_path = os.path.dirname(path)
        else:
            folder_path = path
    elif category_id:
        folder_name = params.get("folder_name") or ""

        settings = load_settings()
        nas_root = ""
        for target in settings.get("storage_targets", []):
            if isinstance(target, dict) and classify_storage_target(target) == "nas" and target.get("enabled", True):
                if target.get("root_path"):
                    nas_root = target.get("root_path", "")
                    break
        if not nas_root:
            nas_root = settings.get("nas_root", "")

        if not nas_root:
            return None, "NAS-Root ist nicht konfiguriert."
        sync_categories = settings.get("sync_categories", [])

        category = None
        for cat in sync_categories:
            if str(cat.get("id")) == str(category_id):
                category = cat
                break

        if not category:
            return None, f"Kategorie mit ID {category_id} nicht gefunden."

        nas_sub = ((category.get("targets") or {}).get("nas") or category.get("nas_sub", "")).lstrip("/")
        cat_path = os.path.join(nas_root, nas_sub)

        if folder_name:
            specific_path = os.path.join(cat_path, folder_name)
            if os.path.exists(specific_path):
                folder_path = specific_path
            else:
                folder_path = cat_path
        else:
            folder_path = cat_path

    if not folder_path:
        return None, "Pfad oder Kategorie-Parameter fehlt."

    folder_path = os.path.realpath(folder_path)
    if not is_path_allowed(folder_path):
        return None, "Access Denied"

    if not os.path.exists(folder_path):
        return None, f"Pfad existiert nicht: {folder_path}. Ist das NAS gemountet?"

    if not os.path.isdir(folder_path):
        return None, f"Pfad ist kein Ordner: {folder_path}"

    return folder_path, None

@system_api.route('/system-open-folder', methods=['POST'])
def handle_api_system_open_folder():
    caps = get_runtime_capabilities()
    if not caps["capabilities"]["open_local_folder"]:
        return jsonify({"error": "Diese Funktion ist im Docker-Betrieb nicht verfügbar."}), 403

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}

    folder_path, error = resolve_folder_request_path(params)
    if error:
        return jsonify({"error": error})

    try:
        open_folder_in_finder(folder_path)
        return jsonify({"success": True, "msg": f"Ordner {folder_path} im Finder geöffnet."})
    except Exception as e:
        return jsonify({"error": f"Fehler beim Öffnen des Ordners: {str(e)}"})

@system_api.route('/system-folder-contents', methods=['POST'])
def handle_api_system_folder_contents():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}

    folder_path, error = resolve_folder_request_path(params)
    if error:
        status_code = 403 if "Access Denied" in error else 400
        return jsonify({"error": error}), status_code

    try:
        entries = []
        with os.scandir(folder_path) as it:
            for entry in it:
                if entry.name.startswith('.'):
                    continue
                try:
                    stat = entry.stat()
                    is_dir = entry.is_dir()
                    entries.append({
                        "name": entry.name,
                        "is_dir": is_dir,
                        "size_bytes": stat.st_size if not is_dir else None,
                        "modified_time": stat.st_mtime,
                        "is_error": False
                    })
                except OSError as e:
                    entries.append({
                        "name": entry.name,
                        "is_dir": False,
                        "size_bytes": None,
                        "modified_time": None,
                        "is_error": True,
                        "error": str(e)
                    })
                if len(entries) >= 1000:
                    break

        entries.sort(key=lambda x: (not x.get("is_dir", False), x.get("name", "").lower()))

        return jsonify({
            "success": True,
            "path": folder_path,
            "folder_name": os.path.basename(folder_path),
            "files": entries
        })
    except Exception as e:
        return jsonify({"error": f"Fehler beim Lesen des Ordners: {str(e)}"}), 500






@system_api.route('/stats', methods=['GET', 'POST'])
def handle_api_stats():
    try:
        params = request.get_json() or {}
    except Exception:
        params = {}
    query = request.args
    try:
        settings = load_settings()

        from gui.workers.processor import SYSTEM_METRICS, METRICS_LOCK
        with METRICS_LOCK:
            nas_info = SYSTEM_METRICS.get('nas_info')
            metrics_loading = (SYSTEM_METRICS.get('last_updated', 0) == 0)

        if nas_info is None:
            targets = [t for t in settings.get("storage_targets", []) if t.get("enabled", True)]
            nas_info = {
                "name": targets[0]["name"] if targets else "",
                "type": targets[0].get("type", "") if targets else "",
                "available": False,
                "total": None, "used": None, "free": None, "used_percent": None,
                "path": targets[0].get("root_path", "") if targets else "",
                "error": "Lade Speicherdaten...",
            }

        # Conversion savings calculations
        history = load_konv_history()

        total_files = len(history)
        size_in_total = 0
        size_out_total = 0
        ratios = []
        cleaned_history = []

        # Nur Einträge mit ECHTEN Größendaten fließen in die Ersparnis-/Ratio-Statistik
        # ein. Alt-Einträge ohne Größe würden sonst geschätzt werden müssen, was die
        # Zahlen verfälscht (frühere Schätzung erzeugte negative Ersparnis).
        for entry in history:
            size_in = entry.get("size_in")
            size_out = entry.get("size_out")
            ratio = entry.get("ratio")

            has_real_sizes = (
                isinstance(size_in, (int, float)) and isinstance(size_out, (int, float))
                and size_in > 1000
            )
            if not has_real_sizes:
                continue

            size_in_total += size_in
            size_out_total += size_out
            if isinstance(ratio, (int, float)) and ratio > 0:
                ratios.append(ratio)

            cleaned_history.append({
                "quality": entry.get("quality", "Unbekannt"),
                "codec": entry.get("codec", "hevc"),
                "ratio": ratio if isinstance(ratio, (int, float)) else (size_out / size_in),
                "size_in": size_in,
                "size_out": size_out,
                "timestamp": entry.get("timestamp", 0)
            })

        saved_bytes = max(0, size_in_total - size_out_total)
        # Durchschnittliche Rate über die tatsächlichen Gesamtgrößen (robust & konsistent
        # zur angezeigten Ersparnis).
        avg_ratio = (size_out_total / size_in_total) if size_in_total > 0 else 0.0

        # Sort history by timestamp descending
        cleaned_history.sort(key=lambda x: x["timestamp"], reverse=True)

        response = {
            "nas": nas_info,
            "stats": {
                "total_files": total_files,
                "size_in_total": size_in_total,
                "size_out_total": size_out_total,
                "saved_bytes": saved_bytes,
                "average_ratio": round(avg_ratio, 4),
                "ratio_percent": round((1 - avg_ratio) * 100, 2) if avg_ratio <= 1 else 0.0
            },
            "history": cleaned_history[:50]
        }
        return jsonify(response)
    except Exception as e:
        return jsonify({"error": f"Error generating stats: {e}"}), 500



@system_api.route('/logs', methods=['GET', 'POST'])
def handle_api_logs():
    def generate():
        yield "data: Konsole verbunden. Log-Streaming aktiv...\n\n"
        while True:
            try:
                line = log_queue.get(timeout=2.0)
                yield f"data: {line.strip()}\n\n"
            except queue.Empty:
                yield ": keep-alive\n\n"

    return Response(generate(), mimetype='text/event-stream', headers={
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no'
    })


@system_api.route('/conversion/recommendations', methods=['GET'])
def api_conversion_recommendations():
    import gui.core.media as media
    return jsonify(media.get_conversion_recommendations())

@system_api.route('/profiles', methods=['GET', 'POST'])
def api_profiles():
    import os
    from flask import request, jsonify
    from gui.core.utils import load_settings, resolve_confined_profile_path
    import gui.core.persistence as persistence
    from gui.core.persistence import get_data_dir_path, profiles_lock
    from gui.api.project_api import invalidate_inbox_cache

    settings = load_settings()
    default_profiles_dir = os.path.join(get_data_dir_path(), 'profiles')
    profiles_dir = settings.get("profiles_path", default_profiles_dir)

    if not isinstance(profiles_dir, str) or not profiles_dir.strip():
        profiles_dir = default_profiles_dir
    elif profiles_dir.rstrip("/\\") and os.path.islink(profiles_dir.rstrip("/\\")):
        log_message(f"⚠️ Profilordner '{profiles_dir}' ist ein Symlink (nicht erlaubt), nutze Standardpfad '{default_profiles_dir}'.")
        profiles_dir = default_profiles_dir

    # If the configured path doesn't exist, we fallback to default to avoid errors
    if not os.path.exists(profiles_dir):
        try:
            os.makedirs(profiles_dir, exist_ok=True)
        except OSError as e:
            log_message(f"⚠️ Profilordner '{profiles_dir}' nicht erstellbar ({e}), nutze Standardpfad '{default_profiles_dir}'.")
            profiles_dir = default_profiles_dir
            os.makedirs(profiles_dir, exist_ok=True)

    if profiles_dir.rstrip("/\\") and os.path.islink(profiles_dir.rstrip("/\\")):
        log_message(f"⚠️ Standard-Profilordner '{profiles_dir}' ist ein Symlink (nicht erlaubt).")
        if request.method == 'POST':
            return jsonify({"status": "error", "message": "Ungültiges Profilverzeichnis (Symlink nicht erlaubt)."}), 400
        return jsonify({"profiles": []})

    if request.method == 'GET':
        profiles = []
        sentinel = {"__mw_invalid_profile__": True}
        with profiles_lock:
            entries = sorted(os.listdir(profiles_dir))
            for f in entries:
                if not f.endswith('.json'):
                    continue
                try:
                    candidate_real = resolve_confined_profile_path(profiles_dir, f)
                except ValueError as e:
                    log_message(f"⚠️ Überspringe ungültigen Profil-Eintrag: {f} ({e})")
                    continue
                if not os.path.isfile(candidate_real) or os.path.islink(candidate_real):
                    continue
                if os.path.islink(candidate_real + ".bak") or os.path.islink(candidate_real + ".tmp"):
                    log_message(f"⚠️ Überspringe Profil-Eintrag mit Symlink-Begleitdatei: {f}")
                    continue
                data = persistence.read_json_file(candidate_real, profiles_lock, default_data=sentinel)
                if not isinstance(data, dict) or "__mw_invalid_profile__" in data:
                    log_message(f"⚠️ Profil-Datei konnte nicht geladen werden: {f}")
                    continue
                profiles.append({"filename": f, "data": data})
        return jsonify({"profiles": profiles})

    elif request.method == 'POST':
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify({"status": "error", "message": "Ungültige JSON-Anfrage."}), 400

        action = payload.get("action")
        filename = payload.get("filename")
        try:
            candidate_real = resolve_confined_profile_path(profiles_dir, filename)
        except ValueError:
            return jsonify({"status": "error", "message": "Ungültiger Dateiname."}), 400

        if action == "delete":
            deleted_any = False
            delete_error = None
            with profiles_lock:
                raw_joined = os.path.join(profiles_dir, filename)
                if os.path.islink(raw_joined) or os.path.islink(candidate_real):
                    return jsonify({"status": "error", "message": "Ungültiger Profil-Pfad (Symlink nicht erlaubt)."}), 400
                companions = (candidate_real + ".bak", candidate_real + ".tmp")
                for companion in companions:
                    if os.path.islink(companion):
                        return jsonify({"status": "error", "message": "Ungültiger Profil-Pfad (Symlink nicht erlaubt)."}), 400
                for target in (candidate_real, *companions):
                    if os.path.isfile(target) and not os.path.islink(target):
                        try:
                            os.remove(target)
                            deleted_any = True
                        except OSError as e:
                            log_message(f"❌ Fehler beim Löschen der Profildatei '{os.path.basename(target)}': {e}")
                            delete_error = e
                            break
            if deleted_any or delete_error is None:
                invalidate_inbox_cache()
            if delete_error is not None:
                return jsonify({"status": "error", "message": f"Profil konnte nicht vollständig gelöscht werden: {delete_error}"}), 500
            return jsonify({"status": "success"})

        elif action == "save":
            data = payload.get("data")
            if not isinstance(data, dict) or not data:
                return jsonify({"status": "error", "message": "Keine gültigen Profildaten übergeben."}), 400
            with profiles_lock:
                raw_joined = os.path.join(profiles_dir, filename)
                if (
                    os.path.islink(raw_joined)
                    or os.path.islink(candidate_real)
                    or os.path.islink(candidate_real + ".bak")
                    or os.path.islink(candidate_real + ".tmp")
                ):
                    return jsonify({"status": "error", "message": "Ungültiger Profil-Pfad (Symlink nicht erlaubt)."}), 400
                ok = persistence.write_json_file(candidate_real, profiles_lock, data)
            if not ok:
                return jsonify({"status": "error", "message": "Profil konnte nicht gespeichert werden."}), 500
            invalidate_inbox_cache()
            return jsonify({"status": "success"})

        return jsonify({"status": "error", "message": "Unbekannte Aktion."}), 400

@system_api.route('/auth/login', methods=['POST'])
def handle_api_auth_login():
    from flask import request, jsonify, session, make_response
    import secrets
    import hashlib
    import time
    from gui.core.persistence import check_password, load_settings

    # Get client IP strictly from remote_addr to prevent spoofing
    client_ip = request.remote_addr or '127.0.0.1'
    now = time.time()

    # Check rate limit lockout (5 failed attempts in last 60s)
    with failed_attempts_lock:
        if client_ip in failed_attempts:
            attempts, lockout_time = failed_attempts[client_ip]
            if attempts >= 5 and now - lockout_time < 60:
                return jsonify({"status": "error", "message": "Zu viele Fehlversuche. Bitte warte eine Minute."}), 429

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}

    password = params.get("password", "")

    if check_password(password):
        # Reset counter on successful login
        with failed_attempts_lock:
            failed_attempts.pop(client_ip, None)

        session['authenticated'] = True

        # Generate auth_version based on password hash to support session invalidation on rotation
        settings = load_settings()
        pw_hash = settings.get("password_hash", "")
        session['auth_version'] = hashlib.sha256(pw_hash.encode('utf-8')).hexdigest()

        # Generate CSRF token
        csrf_token = secrets.token_hex(32)
        session['csrf_hash'] = hashlib.sha256(csrf_token.encode('utf-8')).hexdigest()

        resp = make_response(jsonify({"status": "success"}))
        resp.set_cookie('mw_csrf_token', csrf_token, samesite='Lax', secure=False)
        return resp
    else:
        with failed_attempts_lock:
            attempts, lockout_time = failed_attempts.get(client_ip, (0, 0))
            attempts += 1
            lockout_time = now if attempts >= 5 else 0
            failed_attempts[client_ip] = (attempts, lockout_time)

        # Progressive delay capped strictly at 2.0s
        delay = min(2.0, 0.5 * (2 ** (attempts - 1)))
        time.sleep(delay)

        return jsonify({"status": "error", "message": "Ungültiges Passwort."}), 401

@system_api.route('/auth/logout', methods=['POST'])
def handle_api_auth_logout():
    from flask import session, make_response, jsonify
    session.clear()
    resp = make_response(jsonify({"status": "success"}))
    resp.delete_cookie('mw_csrf_token')
    return resp

@system_api.route('/auth/status', methods=['GET'])
def handle_api_auth_status():
    from flask import jsonify, session
    from gui.core.persistence import load_settings
    import hashlib
    settings = load_settings()
    password_hash = settings.get("password_hash", "")
    has_password = bool(password_hash)

    authenticated = False
    if not has_password:
        authenticated = True
    else:
        if session.get('authenticated', False):
            current_version = hashlib.sha256(password_hash.encode('utf-8')).hexdigest()
            if session.get('auth_version') == current_version:
                authenticated = True
            else:
                session.clear()

    return jsonify({
        "auth_required": has_password,
        "authenticated": authenticated
    })

@system_api.route('/settings/password', methods=['POST'])
def handle_api_settings_password():
    from flask import request, jsonify
    from gui.core.persistence import load_settings, set_password, clear_password, check_password

    settings = load_settings()
    has_password = bool(settings.get("password_hash", ""))

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}

    current_password = params.get("current_password", "")
    new_password = params.get("new_password", "")

    # If password configured, old confirmation required
    if has_password:
        if not check_password(current_password):
            return jsonify({"status": "error", "message": "Aktuelles Passwort ist ungültig."}), 403

    if new_password:
        set_password(new_password)
        # Update current session auth_version so the current user remains logged in
        from flask import session
        import hashlib
        settings = load_settings()
        pw_hash = settings.get("password_hash", "")
        session['auth_version'] = hashlib.sha256(pw_hash.encode('utf-8')).hexdigest()
        return jsonify({"status": "success", "message": "Passwort erfolgreich aktualisiert."})
    else:
        clear_password()
        from flask import session
        session.pop('auth_version', None)
        return jsonify({"status": "success", "message": "Passwort erfolgreich entfernt."})

@system_api.route('/system/trash/stats', methods=['GET'])
def handle_api_trash_stats():
    from flask import request
    from gui.core.trash import get_trash_stats, TrashError
    force = request.args.get("force_refresh", "false").lower() == "true"
    try:
        stats = get_trash_stats(force_refresh=force)
        return jsonify(stats)
    except TrashError as e:
        return jsonify({"error": str(e)}), 500
    except Exception as e:
        return jsonify({"error": f"Unerwarteter Fehler beim Abrufen der Quarantäne-Statistik: {e}"}), 500

@system_api.route('/system/trash/cleanup-status', methods=['GET'])
def handle_api_trash_cleanup_status():
    from gui.core.trash import TRASH_CLEANUP_STATUS
    return jsonify(TRASH_CLEANUP_STATUS)

@system_api.route('/system/trash/cleanup', methods=['POST'])
def handle_api_trash_cleanup():
    from flask import request
    from gui.core.trash import empty_trash_async, TRASH_CLEANUP_STATUS, TrashError

    # Concurrency check
    if TRASH_CLEANUP_STATUS["running"]:
        return jsonify({"status": "already_running", "message": "Ein Bereinigungslauf ist bereits aktiv."}), 409

    try:
        params = request.get_json() or {}
    except Exception:
        params = {}

    dry_run = params.get("dry_run", False)
    retention = params.get("retention_days")
    if retention is not None:
        try:
            retention = int(retention)
        except ValueError:
            return jsonify({"error": "retention_days muss ein Integer sein"}), 400

    try:
        result = empty_trash_async(retention_days=retention, dry_run=dry_run)
        return jsonify(result)
    except TrashError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Fehler bei der Bereinigung: {e}"}), 500


@system_api.route('/collections', methods=['GET', 'POST'])
def handle_api_collections():
    from gui.core.collections import (
        CollectionConflictError,
        CollectionValidationError,
        create_collection,
        list_collections,
    )

    if request.method == 'GET':
        try:
            from gui.core.emby_pending import list_delete_tombstones
            settings = load_settings()
            media_server = str(settings.get("media_server") or "").strip().lower()
            emby_enabled = bool(media_server == "emby" and settings.get("emby_enabled"))
            emby_auto_sync = bool(settings.get("emby_auto_sync", True))
            cols = list_collections()
            pending_count = len(list_delete_tombstones()) + sum(
                1 for col in cols if col.get("sync_state") == "pending"
            )
            return jsonify({
                "collections": cols,
                "emby_pending_count": pending_count,
                "media_server": media_server,
                "emby_enabled": emby_enabled,
                "emby_auto_sync": emby_auto_sync,
            }), 200
        except Exception as exc:
            log_message(f"⚠️ [Sammlungen] Auflisten fehlgeschlagen: {exc}")
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 500

    raw_payload = request.get_json(silent=True)
    if not isinstance(raw_payload, dict):
        msg = "Ungültiger JSON-Body: JSON-Objekt erwartet."
        return jsonify({"status": "error", "error": msg, "message": msg}), 400

    try:
        collection, created = create_collection(raw_payload)
        return jsonify({"status": "success", "collection": collection}), (201 if created else 200)
    except CollectionValidationError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
    except CollectionConflictError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 409
    except Exception as exc:
        log_message(f"⚠️ [Sammlungen] Anlegen fehlgeschlagen: {exc}")
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 500


def _col_err(msg: str, code: int):
    return jsonify({"status": "error", "error": msg, "message": msg}), code


@system_api.route('/collections/match', methods=['POST'])
def handle_api_collections_match():
    from gui.core.collection_matcher import evaluate_collection_matches
    p = request.get_json(silent=True)
    if not isinstance(p, dict) or (p.get("keywords") is not None and not isinstance(p.get("keywords"), list)) or (p.get("genres") is not None and not isinstance(p.get("genres"), list)):
        return _col_err("Ungültiger JSON-Body für Sammlungs-Matching.", 400)
    try:
        return jsonify({"status": "success", **evaluate_collection_matches(
            **{k: str(p.get(k) or "") for k in ("title", "plot", "media_type", "title_en", "plot_en", "showcase_prefix")},
            keywords=p.get("keywords") or [], genres=p.get("genres") or [], filename=str(p.get("filename") or p.get("project_name") or ""),
        )}), 200
    except Exception as exc:
        log_message(f"⚠️ [Sammlungen] Matching fehlgeschlagen: {exc}")
        return _col_err(str(exc), 500)


@system_api.route('/collections/suggest-rules', methods=['POST'])
def handle_api_collections_suggest_rules():
    from gui.core.collection_matcher import sanitize_secret_text, suggest_rules_for_collection
    from gui.core.collections import CollectionNotFoundError, CollectionValidationError, _DESC_CONTROL_RE, _NAME_CONTROL_RE
    p = request.get_json(silent=True)
    if not isinstance(p, dict) or not isinstance(inc := p.get("include_items", False), bool):
        return _col_err("Ungültiger JSON-Body oder 'include_items' (Boolean erwartet).", 400)
    rn, cid = p.get("name", ""), p.get("collection_id")
    if (rn is not None and not isinstance(rn, str)) or (cid is not None and not isinstance(cid, str)):
        return _col_err("Ungültige Feldtypen für 'name' oder 'collection_id'.", 400)
    rdesc = p.get("description", "")
    if rdesc is None:
        rdesc = ""
    if not isinstance(rdesc, str) or len(rdesc) > 2000 or _DESC_CONTROL_RE.search(rdesc):
        return _col_err("Ungültige 'description' (Text ohne Steuerzeichen, max. 2000 Zeichen erwartet).", 400)
    rsel = p.get("selected_tags")
    if rsel is None:
        rsel = []
    if (
        not isinstance(rsel, list)
        or len(rsel) > 60
        or any(not isinstance(t, str) or _NAME_CONTROL_RE.search(t) or len(t.strip()) > 80 for t in rsel)
    ):
        return _col_err("Ungültige 'selected_tags' (Liste aus max. 60 Texten à max. 80 Zeichen ohne Steuerzeichen erwartet).", 400)
    if inc and not _check_sliding_window_limit(_suggest_items_rate_limit_hits, _suggest_items_rate_limit_lock, SUGGEST_ITEMS_RATE_LIMIT_MAX):
        return _col_err("Zu viele Titel-Analysen (max. 10 pro Minute).", 429)
    try:
        return jsonify({"status": "success", **suggest_rules_for_collection(
            name=rn or "",
            description=rdesc,
            selected_tags=rsel,
            collection_id=(cid.strip() or None if cid else None),
            include_items=inc,
        )}), 200
    except (CollectionValidationError, CollectionNotFoundError) as exc:
        return _col_err(str(exc), 400 if isinstance(exc, CollectionValidationError) else 404)
    except Exception as exc:
        safe = sanitize_secret_text(str(exc)); log_message(f"⚠️ [Sammlungen] Regel-Vorschlag fehlgeschlagen: {safe}")
        return _col_err(safe, 500)


@system_api.route('/collections/keywords/search', methods=['GET'])
def handle_api_collections_keywords_search():
    from gui.core.collection_matcher import get_de_hint_for_tag, sanitize_secret_text
    from gui.core.collections import _NAME_CONTROL_RE
    if not _check_sliding_window_limit(_keyword_search_rate_limit_hits, _keyword_search_rate_limit_lock, KEYWORD_SEARCH_RATE_LIMIT_MAX):
        return _col_err("Zu viele Schlagwort-Suchen (max. 30 pro Minute).", 429)
    rq = request.args.get("q", "")
    if _NAME_CONTROL_RE.search(rq) or len(cq := rq.strip()) > 80:
        return _col_err("Ungültiger Suchbegriff (keine Steuerzeichen, max. 80 Zeichen).", 400)
    if not cq:
        return jsonify({"status": "success", "query": "", "keywords": [], "results": []}), 200
    try:
        limit = max(1, min(int(request.args.get("limit", "15")), 30))
    except (ValueError, TypeError):
        limit = 15
    try:
        tags = mw_metadata.search_tmdb_keywords(cq, limit=limit)
        return jsonify({"status": "success", "query": cq, "keywords": tags, "results": [{"tag": t, "de_hint": get_de_hint_for_tag(t)} for t in tags]}), 200
    except Exception as exc:
        safe = sanitize_secret_text(str(exc)); log_message(f"⚠️ [Sammlungen] Keyword-Suche fehlgeschlagen: {safe}")
        return _col_err(safe, 500)


@system_api.route('/collections/keywords/preview', methods=['GET'])
def handle_api_collections_keywords_preview():
    from gui.core.collection_matcher import sanitize_secret_text
    from gui.core.collections import _NAME_CONTROL_RE
    rq = request.args.get("tag", "")
    if _NAME_CONTROL_RE.search(rq) or len(cq := rq.strip()) > 80:
        return _col_err("Ungültiges Schlagwort (keine Steuerzeichen, max. 80 Zeichen).", 400)
    if not cq:
        return jsonify({"status": "success", "tag": "", "keyword_id": None, "found": False, "reason": "empty", "movies": []}), 200
    raw_limit = request.args.get("limit", "")
    try:
        limit = 6 if raw_limit == "" else max(1, min(int(raw_limit), 8))
    except (ValueError, TypeError):
        limit = 6
    if not _check_sliding_window_limit(_keyword_preview_rate_limit_hits, _keyword_preview_rate_limit_lock, KEYWORD_PREVIEW_RATE_LIMIT_MAX):
        return _col_err("Zu viele Beispiel-Film-Abfragen (max. 15 pro Minute).", 429)
    try:
        payload = mw_metadata.fetch_tmdb_keyword_preview_movies(cq, limit=limit)
        return jsonify({"status": "success", **payload}), 200
    except Exception as exc:
        safe = sanitize_secret_text(str(exc))
        log_message(f"⚠️ [Sammlungen] Keyword-Preview fehlgeschlagen: {safe}")
        return jsonify({"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."}), 503


@system_api.route('/collections/<path:collection_id>', methods=['GET', 'PUT', 'POST', 'DELETE'])
def handle_api_collection_item(collection_id):
    if collection_id == "keywords/preview":
        resp, code = _col_err("Methode nicht erlaubt (nur GET).", 405)
        resp.headers["Allow"] = "GET, HEAD, OPTIONS"
        return resp, code
    if collection_id.endswith("/resolve"):
        resp, code = _col_err("Methode nicht erlaubt (nur POST).", 405)
        resp.headers["Allow"] = "POST, OPTIONS"
        return resp, code
    from gui.core.collections import (
        CollectionConflictError,
        CollectionNotFoundError,
        CollectionValidationError,
        delete_collection,
        get_collection,
        get_profile_operation_lock,
        update_collection,
        validate_collection_id,
    )

    if request.method == 'GET':
        try:
            collection = get_collection(collection_id)
            return jsonify({"status": "success", "collection": collection}), 200
        except CollectionValidationError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
        except CollectionNotFoundError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 404
        except Exception as exc:
            log_message(f"⚠️ [Sammlungen] Laden fehlgeschlagen ({collection_id}): {exc}")
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 500

    if request.method in ('PUT', 'POST'):
        raw_payload = request.get_json(silent=True)
        if not isinstance(raw_payload, dict):
            msg = "Ungültiger JSON-Body: JSON-Objekt erwartet."
            return jsonify({"status": "error", "error": msg, "message": msg}), 400
        try:
            clean_id = validate_collection_id(collection_id)
            with get_profile_operation_lock(clean_id):
                result = update_collection(clean_id, raw_payload)
                if not result.get("emby_meta_changed"):
                    return jsonify({"status": "success", **result}), 200
                try:
                    from gui.core.emby_connector import reconcile_profile_best_effort
                    reconcile_profile_best_effort(clean_id, only_if_linked=True)
                    result["collection"] = get_collection(clean_id)
                except Exception as sync_exc:
                    try:
                        from gui.core.emby_connector import sanitize_emby_error_safe
                        safe_msg = sanitize_emby_error_safe(sync_exc)
                    except Exception:
                        safe_msg = "Details aus Sicherheitsgründen unterdrückt."
                    log_message(f"⚠️ [Sammlungen] Best-Effort-Emby-Sync nach Update übersprungen: {safe_msg}")
            return jsonify({"status": "success", **result}), 200
        except CollectionValidationError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
        except CollectionNotFoundError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 404
        except CollectionConflictError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 409
        except Exception as exc:
            log_message(f"⚠️ [Sammlungen] Aktualisieren fehlgeschlagen ({collection_id}): {exc}")
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 500

    # DELETE
    raw_payload = request.get_json(silent=True)
    cleanup_nfos = True
    if isinstance(raw_payload, dict) and "cleanup_nfos" in raw_payload:
        cleanup_nfos = raw_payload.get("cleanup_nfos") is not False
    elif "cleanup_nfos" in request.args:
        raw_flag = str(request.args.get("cleanup_nfos", "true")).strip().lower()
        cleanup_nfos = raw_flag not in ("false", "0", "no")

    delete_emby = False
    if isinstance(raw_payload, dict) and "delete_emby" in raw_payload:
        delete_emby = raw_payload.get("delete_emby") is True
    elif "delete_emby" in request.args:
        raw_emby_flag = str(request.args.get("delete_emby", "false")).strip().lower()
        delete_emby = raw_emby_flag in ("true", "1", "yes")

    try:
        clean_id = validate_collection_id(collection_id)
        with get_profile_operation_lock(clean_id):
            result = delete_collection(clean_id, cleanup_nfos=cleanup_nfos, delete_emby=delete_emby)
        return jsonify({"status": "success", **result}), 200
    except CollectionValidationError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
    except CollectionNotFoundError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 404
    except Exception as exc:
        log_message(f"⚠️ [Sammlungen] Löschen fehlgeschlagen ({collection_id}): {exc}")
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 500


@system_api.route('/collections/emby/test', methods=['POST'])
def handle_api_collections_emby_test():
    """Live connection test against Emby (accepts optional unsaved URL/Key/TLS overrides)."""
    if not _check_emby_rate_limit():
        msg = "Zu viele Emby-Anfragen. Bitte kurz warten (max. 5 pro Minute)."
        return jsonify({"status": "error", "ok": False, "error": msg, "message": msg}), 429

    from gui.core.emby_client import EmbyError, EmbyValidationError, sanitize_emby_text, validate_emby_api_key, validate_emby_url
    from gui.core.emby_connector import EmbyConnector, detect_emby_path_mapping
    from gui.core.persistence import is_masked, load_env_keys

    params = request.get_json(silent=True) or {}
    if not isinstance(params, dict):
        params = {}
    settings = load_settings()
    env_keys = load_env_keys()

    effective_settings = dict(settings)
    has_nas_root_override = "nas_root" in params and isinstance(params.get("nas_root"), str)
    has_targets_override = "storage_targets" in params and isinstance(params.get("storage_targets"), list)
    if has_nas_root_override:
        effective_settings["nas_root"] = params["nas_root"]
    if has_targets_override:
        effective_settings["storage_targets"] = [t for t in params["storage_targets"] if isinstance(t, dict)]
    elif has_nas_root_override and isinstance(settings.get("storage_targets"), list):
        copied_targets = []
        for target in settings["storage_targets"]:
            if not isinstance(target, dict):
                continue
            target_copy = dict(target)
            t_id = str(target_copy.get("id") or "").strip().lower()
            t_type = str(target_copy.get("type") or "").strip().lower()
            if (t_id == "nas" or t_type == "nas") and target_copy.get("enabled") is not False:
                target_copy["root_path"] = params["nas_root"]
            copied_targets.append(target_copy)
        effective_settings["storage_targets"] = copied_targets
    if "sync_categories" in params and isinstance(params.get("sync_categories"), list):
        effective_settings["sync_categories"] = [c for c in params["sync_categories"] if isinstance(c, dict)]

    raw_url = params.get("emby_url") if "emby_url" in params else settings.get("emby_url", "")
    if isinstance(raw_url, str):
        raw_url = raw_url.strip()
    raw_key = params.get("emby_api_key")
    if raw_key is None or (isinstance(raw_key, str) and (not raw_key.strip() or is_masked(raw_key) or "****" in raw_key)):
        raw_key = env_keys.get("EMBY_API_KEY") or os.environ.get("EMBY_API_KEY", "")
    if "emby_allow_self_signed" in params:
        if not isinstance(params["emby_allow_self_signed"], bool):
            msg = "Ungültiger Wert für 'emby_allow_self_signed': Boolean (true/false) erwartet."
            return jsonify({"status": "error", "ok": False, "error": msg, "message": msg, "field": "emby_allow_self_signed"}), 400
        allow_self_signed = params["emby_allow_self_signed"]
    else:
        allow_self_signed = bool(settings.get("emby_allow_self_signed", False))

    try:
        url_info = validate_emby_url(raw_url)
        validated_url = url_info["normalized_url"]
        effective_allow_self_signed = allow_self_signed if url_info["scheme"] == "https" else False
        validated_key = validate_emby_api_key(str(raw_key or ""), allow_empty=False)
        connector = EmbyConnector(validated_url, validated_key, allow_self_signed=effective_allow_self_signed)
        info = connector.health_check()
        if not info.get("ok"):
            return jsonify({"status": "error", **info}), 502
        path_mapping = detect_emby_path_mapping(effective_settings, info.get("locations") or [])
        return jsonify({"status": "success", **info, "path_mapping": path_mapping}), 200
    except EmbyValidationError as exc:
        msg = sanitize_emby_text(str(exc), str(raw_key or ""))
        return jsonify({"status": "error", "ok": False, "error": msg, "message": msg}), 400
    except EmbyError as exc:
        msg = sanitize_emby_text(str(exc), str(raw_key or ""))
        return jsonify({"status": "error", "ok": False, "error": msg, "message": msg}), 502
    except Exception as exc:
        msg = sanitize_emby_text(str(exc), str(raw_key or ""))
        log_message(f"⚠️ [Emby] Verbindungstest fehlgeschlagen: {msg}")
        return jsonify({"status": "error", "ok": False, "error": msg, "message": msg}), 502


@system_api.route('/collections/emby/sync', methods=['POST'])
def handle_api_collections_emby_sync():
    """Run the two-way Emby collection reconciler (tombstones, local profiles & new Emby BoxSets)."""
    if not _check_emby_rate_limit():
        msg = "Zu viele Emby-Anfragen. Bitte kurz warten (max. 5 pro Minute)."
        return jsonify({"status": "error", "error": msg, "message": msg}), 429

    from gui.core.emby_client import EmbyError, EmbyValidationError
    from gui.core.emby_connector import EmbyConnector, get_media_server_connector, sanitize_emby_error_safe

    try:
        connector = get_media_server_connector()
        if not isinstance(connector, EmbyConnector):
            return jsonify({"status": "error", "error": connector.reason, "message": connector.reason}), 400
        report = connector.reconcile_all()
        return jsonify({"status": "success", **report}), 200
    except EmbyValidationError as exc:
        msg = sanitize_emby_error_safe(exc)
        return jsonify({"status": "error", "error": msg, "message": msg}), 400
    except EmbyError as exc:
        msg = sanitize_emby_error_safe(exc)
        return jsonify({"status": "error", "error": msg, "message": msg}), 502
    except Exception as exc:
        msg = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Sync fehlgeschlagen: {msg}")
        return jsonify({"status": "error", "error": msg, "message": msg}), 500


def _resolve_emby_max_fsk(max_parental_rating, ratings_table) -> tuple[int | None, str | None, str | None]:
    """Deterministically resolve Emby ``MaxParentalRating`` via ``ParentalRatings`` to FSK."""
    import re
    if max_parental_rating is None:
        return None, None, "Keine Altersgrenze (MaxParentalRating) in Emby gesetzt."
    if isinstance(max_parental_rating, bool):
        return None, str(max_parental_rating), "Emby-Altersfreigabe nicht auf FSK zuordbar — bitte manuell wählen."
    if isinstance(max_parental_rating, int):
        rating_val = max_parental_rating
    elif isinstance(max_parental_rating, str) and re.fullmatch(r"-?\d+", max_parental_rating.strip()):
        rating_val = int(max_parental_rating.strip())
    else:
        return None, str(max_parental_rating).strip() or None, "Emby-Altersfreigabe nicht auf FSK zuordbar — bitte manuell wählen."

    ctrl_re, de_re = re.compile(r"[\x00-\x1f\x7f]"), re.compile(r"^(?:DE|FSK)[\s\-_]*(0|6|12|16|18)\+?$", re.IGNORECASE)
    matched, de_hits = [], []
    for entry in (ratings_table if isinstance(ratings_table, list) else []):
        if not isinstance(entry, dict) or isinstance(val := entry.get("Value"), bool) or val is None:
            continue
        ev = val if isinstance(val, int) else (int(val.strip()) if isinstance(val, str) and re.fullmatch(r"-?\d+", val.strip()) else None)
        if ev != rating_val or not (name := ctrl_re.sub("", str(entry.get("Name") or "")).strip()):
            continue
        if name not in matched:
            matched.append(name)
        if (match := de_re.fullmatch(name)):
            de_hits.append((int(match.group(1)), name))
    if de_hits:
        uniq = {fsk for fsk, _ in de_hits}
        if len(uniq) == 1:
            return next(iter(uniq)), next((label for _, label in de_hits if label.upper().startswith("DE")), de_hits[0][1]), None
        labels = ", ".join(label for _, label in de_hits[:3])
        return None, labels, f"Emby-Altersfreigabe ({labels}) mehrdeutig — bitte FSK manuell wählen."
    if matched:
        return None, matched[0], f"Emby-Altersfreigabe „{matched[0]}“ (Wert {rating_val}) ohne eindeutige FSK — bitte manuell wählen."
    return None, str(rating_val), f"Emby-Altersfreigabe (Wert {rating_val}) nicht zuordbar — bitte manuell wählen."


def _fetch_emby_user_tag_profiles(connector) -> list[dict]:
    """Strictly read-only fetch of non-admin Emby profiles with parental rating & blacklist protection."""
    from gui.core.emby_client import EmbyConnectionError, EmbyNotFoundError
    from gui.core.persistence import normalize_quick_tags

    users = connector.client.request_json("GET", "/emby/Users")
    if not isinstance(users, list):
        raise EmbyConnectionError("Ungültige Benutzerliste vom Emby-Server.")
    try:
        ratings = connector.client.request_json("GET", "/emby/Localization/ParentalRatings")
        ratings = ratings if isinstance(ratings, list) else []
    except EmbyNotFoundError:
        ratings = []

    profiles = []
    for user in users:
        if not isinstance(user, dict):
            continue
        policy = user.get("Policy") if isinstance(user.get("Policy"), dict) else {}
        if bool(policy.get("IsAdministrator", False)):
            continue
        uid, name = connector._safe(user.get("Id") or ""), connector._safe(user.get("Name") or "")
        if not name and not uid:
            continue
        whitelist_mode = bool(policy.get("IsTagBlockingModeInclusive", False))
        raw_unrated = policy.get("BlockUnratedItems")
        block_unrated = [connector._safe(item) for item in raw_unrated if isinstance(item, str) and connector._safe(item)] if isinstance(raw_unrated, list) else []
        raw_tags = policy.get("BlockedTags")
        clean_tags = normalize_quick_tags([connector._safe(tag) for tag in raw_tags if isinstance(tag, str)], strict=False) if isinstance(raw_tags, list) else []
        bl_warn = None if whitelist_mode else (
            f"Profil „{name or uid}“ nutzt Blacklist-Modus — Stichwörter nicht als Whitelist übernommen."
            if clean_tags else f"Profil „{name or uid}“ steht in Emby noch nicht auf Whitelist-Modus („Erlaube nur Inhalte mit diesen Stichworten“) und wurde sicherheitshalber übersprungen."
        )
        max_fsk, raw_rating, rating_hint = _resolve_emby_max_fsk(policy.get("MaxParentalRating"), ratings)
        profiles.append({
            "emby_user_id": uid, "name": name, "max_fsk": max_fsk,
            "raw_parental_rating": connector._safe(raw_rating) if raw_rating is not None else None,
            "rating_hint": rating_hint, "whitelist_mode": whitelist_mode, "tags": clean_tags if whitelist_mode else [],
            "blacklist_warning": bl_warn, "allow_tag_or_rating": bool(policy.get("AllowTagOrRating", False)),
            "block_unrated_items": block_unrated, "hints": [hint for hint in (bl_warn, rating_hint) if hint],
        })
    return profiles


def _normalize_emby_existing_tags(raw_tags, *, max_tags: int = MAX_EMBY_TAGS) -> list[str]:
    """Normalize read-only Emby tag names (strip ctrl chars, <=60 chars, case-insensitive dedup, casefold sort, 1000 cap)."""
    import re
    ctrl, seen, out = re.compile(r"[\x00-\x1f\x7f]"), set(), []
    for raw in (raw_tags if isinstance(raw_tags, (list, tuple)) else []):
        if isinstance(raw, str) and (t := ctrl.sub("", raw).strip()) and len(t) <= MAX_EMBY_TAG_LENGTH and (k := t.casefold()) not in seen:
            seen.add(k); out.append(t)
    out.sort(key=str.casefold)
    return out[:max_tags]


@system_api.route('/emby/tags', methods=['GET'])
def handle_api_emby_tags():
    """Strictly read-only list of existing Emby tags for autocomplete (degrades cleanly when Emby is off)."""
    if not _check_sliding_window_limit(_emby_tags_rate_limit_hits, _emby_tags_rate_limit_lock, EMBY_TAGS_RATE_LIMIT_MAX, EMBY_TAGS_RATE_LIMIT_WINDOW_SECONDS):
        msg = "Zu viele Emby-Tag-Abfragen. Bitte kurz warten (max. 20 pro Minute)."
        return jsonify({"ok": False, "status": "error", "emby_available": False, "tags": [], "error": msg, "message": msg}), 429
    from gui.core.emby_client import EmbyError
    from gui.core.emby_connector import EmbyConnector, get_media_server_connector, sanitize_emby_error_safe
    try:
        connector = get_media_server_connector()
        if not isinstance(connector, EmbyConnector):
            return jsonify({"ok": True, "emby_available": False, "tags": [], "reason": connector.reason}), 200
        tags = _normalize_emby_existing_tags([connector._safe(t) for t in connector.fetch_existing_tags() if isinstance(t, str)])
        return jsonify({"ok": True, "emby_available": True, "tags": tags}), 200
    except Exception as exc:
        msg = sanitize_emby_error_safe(exc)
        if not isinstance(exc, EmbyError):
            log_message(f"⚠️ [Emby] Tag-Abruf fehlgeschlagen: {msg}")
        return jsonify({"ok": False, "status": "error", "emby_available": False, "tags": [], "error": msg, "message": msg}), 502


@system_api.route('/emby/user-tag-profiles', methods=['GET'])
def handle_api_emby_user_tag_profiles():
    """Strictly read-only import of non-admin Emby user tag profiles with rate limit & blacklist protection."""
    if not _check_emby_rate_limit():
        msg = "Zu viele Emby-Anfragen. Bitte kurz warten (max. 5 pro Minute)."
        return jsonify({"status": "error", "error": msg, "message": msg, "profiles": []}), 429

    from gui.core.emby_client import EmbyError, EmbyValidationError
    from gui.core.emby_connector import EmbyConnector, get_media_server_connector, sanitize_emby_error_safe

    try:
        connector = get_media_server_connector()
        if not isinstance(connector, EmbyConnector):
            return jsonify({"status": "error", "error": connector.reason, "message": connector.reason, "profiles": []}), 400
        profiles = _fetch_emby_user_tag_profiles(connector)
        return jsonify({"status": "success", "profiles": profiles}), 200
    except EmbyValidationError as exc:
        msg = sanitize_emby_error_safe(exc)
        return jsonify({"status": "error", "error": msg, "message": msg, "profiles": []}), 400
    except EmbyError as exc:
        msg = sanitize_emby_error_safe(exc)
        return jsonify({"status": "error", "error": msg, "message": msg, "profiles": []}), 502
    except Exception as exc:
        msg = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Profil-Import fehlgeschlagen: {msg}")
        return jsonify({"status": "error", "error": msg, "message": msg, "profiles": []}), 502


@system_api.route('/collections/<string:collection_id>/resolve', methods=['POST'])
def handle_api_collection_resolve(collection_id):
    """Resolve an open collection sync conflict via 1-click ``accept_emby`` or ``keep_local``."""
    if not _check_emby_rate_limit():
        msg = "Zu viele Emby-Anfragen. Bitte kurz warten (max. 5 pro Minute)."
        return jsonify({"status": "error", "error": msg, "message": msg}), 429

    from gui.core.collections import (
        CollectionConflictError,
        CollectionNotFoundError,
        CollectionValidationError,
    )
    from gui.core.emby_client import EmbyError, EmbyValidationError
    from gui.core.emby_connector import EmbyConnector, get_media_server_connector, sanitize_emby_error_safe

    raw_payload = request.get_json(silent=True)
    if not isinstance(raw_payload, dict) or not isinstance(raw_payload.get("action"), str):
        return _col_err("Ungültiger JSON-Body: Feld 'action' ('accept_emby' oder 'keep_local') erwartet.", 400)

    try:
        connector = get_media_server_connector()
        if not isinstance(connector, EmbyConnector):
            return _col_err(connector.reason, 400)
        result = connector.resolve_conflict(collection_id, raw_payload["action"])
        return jsonify({"status": "success", **result}), 200
    except (CollectionValidationError, EmbyValidationError) as exc:
        return _col_err(sanitize_emby_error_safe(exc), 400)
    except CollectionNotFoundError as exc:
        return _col_err(str(exc), 404)
    except CollectionConflictError as exc:
        return _col_err(str(exc), 409)
    except EmbyError as exc:
        return _col_err(sanitize_emby_error_safe(exc), 502)
    except Exception as exc:
        msg = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Konfliktauflösung fehlgeschlagen ({collection_id}): {msg}")
        return _col_err(msg, 500)


@system_api.route('/collections/<string:collection_id>/artwork/<string:artwork_type>', methods=['GET', 'POST', 'DELETE'])
def handle_api_collection_artwork(collection_id, artwork_type):
    """Serve, upload (validate+re-encode), or delete durable collection cover/backdrop artwork."""
    from gui.core.collection_artwork import (
        delete_collection_artwork_file,
        read_collection_artwork_bytes,
        save_uploaded_collection_artwork,
        validate_artwork_type,
    )
    from gui.core.collections import (
        CollectionNotFoundError,
        CollectionValidationError,
        get_collection,
        get_profile_operation_lock,
        update_collection_sync_metadata,
        validate_collection_id,
    )
    from gui.core.emby_connector import reconcile_profile_best_effort, sanitize_emby_error_safe

    try:
        clean_id = validate_collection_id(collection_id)
        clean_type = validate_artwork_type(artwork_type)
        get_collection(clean_id)
    except CollectionValidationError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
    except CollectionNotFoundError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 404

    field_name = "cover_artwork_id" if clean_type == "cover" else "backdrop_artwork_id"

    if request.method == 'GET':
        art = read_collection_artwork_bytes(clean_id, clean_type)
        if art is None:
            msg = f"Kein {clean_type}-Artwork für diese Sammlung vorhanden."
            return jsonify({"status": "error", "error": msg, "message": msg}), 404
        return Response(
            art[0],
            mimetype="image/jpeg",
            headers={
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'none'",
                "Cache-Control": "private, max-age=300",
            },
        )

    if request.method == 'POST':
        raw_payload = request.get_json(silent=True)
        if not isinstance(raw_payload, dict) or not raw_payload.get("data_url"):
            msg = "Ungültiger JSON-Body: Feld 'data_url' erwartet."
            return jsonify({"status": "error", "error": msg, "message": msg}), 400
        try:
            with get_profile_operation_lock(clean_id):
                cur = get_collection(clean_id)
                saved = save_uploaded_collection_artwork(clean_id, clean_type, raw_payload["data_url"])
                upd_kw = {field_name: saved["artwork_id"]}
                if cur.get("emby_id") and cur.get("sync_state") in ("local", "synced"):
                    upd_kw["sync_state"] = "pending"
                update_collection_sync_metadata(clean_id, **upd_kw)
                emby_sync = reconcile_profile_best_effort(clean_id, force_artwork_types={clean_type})
                refreshed = get_collection(clean_id)
            return jsonify({
                "status": "success",
                "artwork_id": saved["artwork_id"],
                "size_bytes": saved["size_bytes"],
                "width": saved["width"],
                "height": saved["height"],
                "collection": refreshed,
                "emby_sync": emby_sync,
            }), 200
        except CollectionValidationError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
        except CollectionNotFoundError as exc:
            return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 404
        except Exception as exc:
            msg = sanitize_emby_error_safe(exc)
            log_message(f"⚠️ [Sammlungen] Artwork-Upload fehlgeschlagen ({clean_id}/{clean_type}): {msg}")
            return jsonify({"status": "error", "error": msg, "message": msg}), 500

    # DELETE
    try:
        with get_profile_operation_lock(clean_id):
            cur = get_collection(clean_id)
            deleted = delete_collection_artwork_file(clean_id, clean_type)
            upd_kw = {field_name: None}
            if cur.get("emby_id") and cur.get("sync_state") in ("local", "synced"):
                upd_kw["sync_state"] = "pending"
            update_collection_sync_metadata(clean_id, **upd_kw)
            emby_sync = reconcile_profile_best_effort(clean_id, only_if_linked=True, force_artwork_types={clean_type})
            refreshed = get_collection(clean_id)
        return jsonify({
            "status": "success",
            "deleted": deleted,
            "collection": refreshed,
            "emby_sync": emby_sync,
        }), 200
    except CollectionValidationError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 400
    except CollectionNotFoundError as exc:
        return jsonify({"status": "error", "error": str(exc), "message": str(exc)}), 404
    except Exception as exc:
        msg = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Sammlungen] Artwork-Löschung fehlgeschlagen ({clean_id}/{clean_type}): {msg}")
        return jsonify({"status": "error", "error": msg, "message": msg}), 500
