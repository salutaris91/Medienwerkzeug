import os
import re
import threading
import time

from gui.core import artwork_validators, jobs as _jobs_mod
from gui.core.helpers import (
    GROUP_VIDEO_EXTENSIONS,
    find_sample_video_files,
    get_category_media_type,
    is_season_folder_name,
    limit_filename_length,
    log_message,
    normalize_series_name,
    sanitize_filename,
)
from gui.core.jobs import get_claimed_cleanup_scopes, get_failed_cleanup_scopes
from gui.core.persistence import (
    classify_storage_target,
    get_sync_ledger_file_path,
    read_json_file,
    sync_ledger_lock,
    update_json_file,
)
from gui.core.transfers import check_nas_connection_details, resolve_target_destination
from gui.core.utils import get_runtime_capabilities, load_settings


class CleanupValidationError(Exception):
    """Raised on unsafe or invalid cleanup paths (HTTP 400)."""


class CleanupClaimConflictError(Exception):
    """Raised when an active job claims a cleanup target during execution (HTTP 409)."""


_IGNORABLE_OS_FILES = frozenset({".ds_store", "thumbs.db", "desktop.ini"})
_IGNORABLE_OS_DIRS = frozenset({"@eadir", ".@__thumb", ".medienwerkzeug-trash"})
_INBOX_LOOSE_JUNK_EXTS = (".txt", ".url", ".sfv", ".db", ".ds_store")
_IMG_EXTS = (".jpg", ".jpeg", ".png", ".webp")
_RSYNC_TEMP_RE = re.compile(r"^\.(?!_).+\.[A-Za-z0-9]{6}$")
_SERIES_META_PREFIXES = ("tvshow.nfo", "poster.", "fanart.", "fanart-", "folder.", "backdrop.", "backdrop-", "logo.", "clearlogo.", "banner.")
_NUMBERED_BACKDROP_RE = re.compile(r"^(?:fanart|backdrop)-([1-9]\d*)\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)
_NFO_BACKUP_RE = re.compile(r"^(.+\.nfo)\.bak(?:\.\d{8}_\d{6}(?:_\d+)?)?$", re.IGNORECASE)
_SEASON_POSTER_META_RE = re.compile(r"^season(?:(0\d?|[1-9]\d*)|(-specials))(?:-poster)?\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)
_INBOX_ALL_ART_SIDECAR_RE = re.compile(r"^(.+)-(thumb|poster|fanart|backdrop|logo|clearlogo|banner|landscape)\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)
_INBOX_MEDIA_MARKER_RE = re.compile(r"(?:\bS\d{1,4}\s*E\d{1,4}\b|\((?:19|20)\d{2}\))", re.IGNORECASE)
_SUBTITLE_SIDE_EXTS = (".srt", ".vtt", ".ass", ".ssa", ".sub", ".idx")
_MTIME_TOLERANCE_SECONDS = 2.0
_NAS_HEALTH_TTL_S = 3.0
_SUGGEST_TTL_S = 900.0
_MAX_OUTBOX_LEDGER_ENTRIES = 3000
_MAX_INBOX_LEDGER_ENTRIES = 1000
_DEFAULT_SYNC_LEDGER = {
    "version": 1,
    "outbox_transfers": {},
    "inbox_originals": {},
}
_nas_health_lock = threading.Lock()
_nas_health_cache: dict = {}
_suggest_cache_lock = threading.Lock()
_suggest_cache_snapshot: dict | None = None
_suggest_cache_time: float = 0.0
_suggest_cache_generation: int = 0
_suggest_inflight_event: threading.Event | None = None


def invalidate_cleanup_suggest_cache() -> None:
    global _suggest_cache_snapshot, _suggest_cache_time, _suggest_cache_generation
    with _suggest_cache_lock:
        _suggest_cache_generation += 1
        _suggest_cache_snapshot = None
        _suggest_cache_time = 0.0
    with _nas_health_lock:
        _nas_health_cache.clear()


def clear_cleanup_caches() -> None:
    invalidate_cleanup_suggest_cache()


def is_ignorable_os_file(filename: str) -> bool:
    return bool(filename) and (filename.lower() in _IGNORABLE_OS_FILES or filename.startswith("._"))


def is_ignorable_os_dir(dirname: str) -> bool:
    return bool(dirname) and dirname.lower() in _IGNORABLE_OS_DIRS


def is_temp_or_partial_file(filename: str) -> bool:
    if not filename or is_ignorable_os_file(filename):
        return False
    low = filename.lower()
    if low.endswith((".mwtmp", ".part", ".tmp", "_neu.mkv")) or ".mwtmp." in low:
        return True
    return bool(_RSYNC_TEMP_RE.match(filename))


def is_video_file(filename: str) -> bool:
    return bool(filename) and os.path.splitext(filename)[1].lower() in GROUP_VIDEO_EXTENSIONS


def _inspect_empty_or_os_only_dir(abs_dir: str) -> tuple[bool, int]:
    """Returns (True, total_os_bytes) if abs_dir is an empty tree or contains only ignorable OS metadata."""
    if not abs_dir or os.path.islink(abs_dir) or not os.path.isdir(abs_dir):
        return False, 0
    walk_err = False

    def _on_walk_error(_err):
        nonlocal walk_err
        walk_err = True

    total_os_bytes = 0
    try:
        for root, dirs, files in os.walk(abs_dir, followlinks=False, onerror=_on_walk_error):
            if walk_err:
                return False, 0
            kept_dirs = []
            for d in dirs:
                dp = os.path.join(root, d)
                if os.path.islink(dp):
                    return False, 0
                if not is_ignorable_os_dir(d):
                    kept_dirs.append(d)
            dirs[:] = kept_dirs
            for fn in files:
                fp = os.path.join(root, fn)
                if os.path.islink(fp) or not os.path.isfile(fp):
                    return False, 0
                if not is_ignorable_os_file(fn):
                    return False, 0
                try:
                    total_os_bytes += int(os.stat(fp).st_size)
                except OSError:
                    return False, 0
    except OSError:
        return False, 0
    if walk_err:
        return False, 0
    return True, total_os_bytes


def _make_empty_dir_file_entry(rel_path: str, size_bytes: int, preselected: bool) -> dict:
    return {
        "rel_path": rel_path,
        "display_name": "Leere Ordnerhülle",
        "size_bytes": int(size_bytes),
        "is_video": False,
        "is_dir": True,
        "preselected": bool(preselected),
    }


def _natural_sort_key(text: str):
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", text or "")]


def _prune_ledger_bucket(bucket: dict, max_entries: int) -> None:
    if not isinstance(bucket, dict) or len(bucket) <= max_entries:
        return
    ordered = sorted(
        bucket.keys(),
        key=lambda k: float((bucket.get(k) or {}).get("updated_at", 0.0)) if isinstance(bucket.get(k), dict) else 0.0,
    )
    for old_key in ordered[: len(bucket) - max_entries]:
        bucket.pop(old_key, None)


def load_sync_ledger() -> dict:
    try:
        raw = read_json_file(get_sync_ledger_file_path(), sync_ledger_lock, _DEFAULT_SYNC_LEDGER)
    except Exception as exc:
        log_message(f"⚠️ Sync-Ledger konnte nicht gelesen werden: {exc}")
        raw = {}
    if not isinstance(raw, dict):
        raw = {}
    outbox_map = raw.get("outbox_transfers") if isinstance(raw.get("outbox_transfers"), dict) else {}
    inbox_map = raw.get("inbox_originals") if isinstance(raw.get("inbox_originals"), dict) else {}
    return {
        "version": int(raw.get("version", 1) or 1),
        "outbox_transfers": outbox_map,
        "inbox_originals": inbox_map,
    }


def _is_target_enabled(settings: dict, target_id: str) -> bool:
    if not target_id or not isinstance(target_id, str):
        return False
    targets = settings.get("storage_targets")
    if not isinstance(targets, list):
        return False
    target = next((t for t in targets if isinstance(t, dict) and str(t.get("id") or "").strip() == target_id), None)
    return bool(target is not None and target.get("enabled", True) is not False)


def record_outbox_target_sync(
    outbox_subtree_path: str,
    target_id: str,
    settings: dict | None = None,
    *,
    root_files_only: bool = False,
) -> int:
    """Records verified target sync per relative video/root-meta path under outbox_dir."""
    eff_settings = settings if settings is not None else (load_settings() or {})
    if not _is_target_enabled(eff_settings, target_id):
        return 0
    outbox_dir = eff_settings.get("outbox_dir") or ""
    if not outbox_dir or not outbox_subtree_path or os.path.islink(outbox_subtree_path):
        return 0
    try:
        outbox_real = os.path.realpath(outbox_dir)
        sub_real = os.path.realpath(outbox_subtree_path)
        if not os.path.exists(sub_real) or os.path.commonpath([sub_real, outbox_real]) != outbox_real:
            return 0
    except (ValueError, OSError):
        return 0

    def _collect_direct_meta_in_dir(dir_real: str) -> None:
        try:
            dir_entries = sorted(os.listdir(dir_real))
        except OSError:
            dir_entries = []
        for fname in dir_entries:
            if (
                is_ignorable_os_file(fname)
                or is_temp_or_partial_file(fname)
                or is_video_file(fname)
                or _NFO_BACKUP_RE.match(fname)
                or ".bak" in fname.lower()
            ):
                continue
            fp = os.path.join(dir_real, fname)
            if os.path.islink(fp) or not os.path.isfile(fp):
                continue
            try:
                st = os.stat(fp)
                if st.st_size > 0:
                    rel_posix = os.path.relpath(os.path.realpath(fp), outbox_real).replace("\\", "/")
                    found_records.append((rel_posix, int(st.st_size)))
            except OSError:
                continue

    def _collect_direct_root_meta_files(dir_real: str, *, include_season_direct_meta: bool = False) -> None:
        _collect_direct_meta_in_dir(dir_real)
        if not include_season_direct_meta:
            return
        try:
            root_entries = sorted(os.listdir(dir_real))
        except OSError:
            root_entries = []
        for entry in root_entries:
            if is_ignorable_os_dir(entry) or not is_season_folder_name(entry):
                continue
            season_dir = os.path.join(dir_real, entry)
            if os.path.islink(season_dir) or not os.path.isdir(season_dir):
                continue
            _collect_direct_meta_in_dir(season_dir)

    found_records: list[tuple[str, int]] = []
    if os.path.isfile(sub_real):
        fname = os.path.basename(sub_real)
        if sub_real != outbox_real and is_video_file(fname) and not is_ignorable_os_file(fname) and not is_temp_or_partial_file(fname):
            try:
                sz = int(os.stat(sub_real).st_size)
                if sz > 0:
                    found_records.append((os.path.relpath(sub_real, outbox_real).replace("\\", "/"), sz))
            except OSError:
                pass
    elif os.path.isdir(sub_real):
        if root_files_only:
            if sub_real != outbox_real:
                _collect_direct_root_meta_files(sub_real, include_season_direct_meta=True)
        else:
            for root, dirs, files in os.walk(sub_real, followlinks=False):
                dirs[:] = [d for d in sorted(dirs) if not is_ignorable_os_dir(d) and not os.path.islink(os.path.join(root, d))]
                for fname in sorted(files):
                    if is_ignorable_os_file(fname) or is_temp_or_partial_file(fname) or not is_video_file(fname):
                        continue
                    fp = os.path.join(root, fname)
                    if os.path.islink(fp):
                        continue
                    try:
                        st = os.stat(fp)
                        if st.st_size > 0:
                            rel_posix = os.path.relpath(os.path.realpath(fp), outbox_real).replace("\\", "/")
                            found_records.append((rel_posix, int(st.st_size)))
                    except OSError:
                        continue

            if sub_real != outbox_real and not is_season_folder_name(os.path.basename(sub_real)):
                rel_sub_posix = os.path.relpath(sub_real, outbox_real).replace("\\", "/")
                cats = _build_category_entries(eff_settings)
                cat_entry = _match_category_for_rel(rel_sub_posix, cats)
                rel_segs = [s for s in rel_sub_posix.split("/") if s]
                is_series_root = _is_series_dir(sub_real, None) or bool(
                    cat_entry is not None
                    and cat_entry.get("media_type") == "series"
                    and len(rel_segs) == len(cat_entry["segments"]) + 1
                )
                if is_series_root:
                    _collect_direct_root_meta_files(sub_real)

    if not found_records:
        return 0

    now = time.time()

    def _mutate(data: dict) -> None:
        data.setdefault("version", 1)
        outbox_map = data.get("outbox_transfers")
        if not isinstance(outbox_map, dict):
            outbox_map = {}
            data["outbox_transfers"] = outbox_map
        if not isinstance(data.get("inbox_originals"), dict):
            data["inbox_originals"] = {}
        for rel_posix, sz in found_records:
            existing = outbox_map.get(rel_posix)
            if isinstance(existing, dict) and existing.get("size_bytes") == sz and isinstance(existing.get("targets"), dict):
                targets_map = dict(existing["targets"])
            else:
                targets_map = {}
            targets_map[target_id] = now
            outbox_map[rel_posix] = {
                "size_bytes": sz,
                "targets": targets_map,
                "updated_at": now,
            }
        _prune_ledger_bucket(outbox_map, _MAX_OUTBOX_LEDGER_ENTRIES)

    update_json_file(get_sync_ledger_file_path(), sync_ledger_lock, _mutate, _DEFAULT_SYNC_LEDGER)
    return len(found_records)


def record_retained_inbox_original(
    inbox_video_path: str,
    outbox_video_path: str,
    *,
    cat_sub: str = "",
    media_type: str = "movie",
    targets_completed: list[str] | None = None,
    nas_target_video_paths: dict[str, str] | None = None,
    settings: dict | None = None,
) -> bool:
    """Records a non-.mkv inbox original retained after conversion & full target sync."""
    eff_settings = settings if settings is not None else (load_settings() or {})
    inbox_dir = eff_settings.get("inbox_dir") or ""
    outbox_dir = eff_settings.get("outbox_dir") or ""
    cleaned_targets = list(dict.fromkeys(str(t).strip() for t in (targets_completed or []) if str(t).strip()))
    if not inbox_dir or not inbox_video_path or not cleaned_targets or os.path.islink(inbox_video_path):
        return False

    try:
        inbox_real = os.path.realpath(inbox_dir)
        in_vid_real = os.path.realpath(inbox_video_path)
        if not os.path.isfile(in_vid_real) or in_vid_real == inbox_real or os.path.commonpath([in_vid_real, inbox_real]) != inbox_real:
            return False
        st = os.stat(in_vid_real)
        if st.st_size <= 0:
            return False
        inbox_rel = os.path.relpath(in_vid_real, inbox_real).replace("\\", "/")
    except (ValueError, OSError):
        return False

    outbox_rel = ""
    if outbox_dir and outbox_video_path and not os.path.islink(outbox_video_path):
        try:
            outbox_real = os.path.realpath(outbox_dir)
            out_vid_real = os.path.realpath(outbox_video_path)
            if out_vid_real != outbox_real and os.path.commonpath([out_vid_real, outbox_real]) == outbox_real:
                outbox_rel = os.path.relpath(out_vid_real, outbox_real).replace("\\", "/")
        except (ValueError, OSError):
            outbox_rel = ""

    norm_cat_sub = str(cat_sub or "").replace("\\", "/").strip("/")
    norm_media_type = "series" if str(media_type or "").lower() in ("tv", "series") else "movie"
    nas_paths = dict(nas_target_video_paths or {})
    if not nas_paths and outbox_rel:
        active_nas, _ = _get_storage_targets_partition(eff_settings)
        cats = _build_category_entries(eff_settings)
        cat_entry = _match_category_for_rel(outbox_rel, cats) or (
            _match_category_for_rel(norm_cat_sub, cats) if norm_cat_sub else None
        )
        for target in active_nas:
            t_id = str(target.get("id") or "nas").strip() or "nas"
            nas_paths[t_id] = _resolve_nas_path(target, cat_entry, outbox_rel, norm_media_type)

    now = time.time()

    def _mutate(data: dict) -> None:
        data.setdefault("version", 1)
        if not isinstance(data.get("outbox_transfers"), dict):
            data["outbox_transfers"] = {}
        inbox_map = data.get("inbox_originals")
        if not isinstance(inbox_map, dict):
            inbox_map = {}
            data["inbox_originals"] = inbox_map
        inbox_map[inbox_rel] = {
            "source_size_bytes": int(st.st_size),
            "source_mtime_ns": int(st.st_mtime_ns),
            "outbox_rel_video_path": outbox_rel,
            "cat_sub": norm_cat_sub,
            "media_type": norm_media_type,
            "targets_completed": cleaned_targets,
            "nas_target_video_paths": nas_paths,
            "updated_at": now,
        }
        _prune_ledger_bucket(inbox_map, _MAX_INBOX_LEDGER_ENTRIES)

    update_json_file(get_sync_ledger_file_path(), sync_ledger_lock, _mutate, _DEFAULT_SYNC_LEDGER)
    return True


def prune_sync_ledger_paths(inbox_rel_paths=None, outbox_rel_paths=None) -> None:
    in_keys = {str(p).replace("\\", "/").strip("/") for p in (inbox_rel_paths or []) if p}
    out_keys = {str(p).replace("\\", "/").strip("/") for p in (outbox_rel_paths or []) if p}
    if not in_keys and not out_keys:
        return
    ledger_path = get_sync_ledger_file_path()
    if not os.path.exists(ledger_path):
        return

    def _mutate(data: dict) -> None:
        in_map = data.get("inbox_originals")
        if isinstance(in_map, dict):
            for key in in_keys:
                in_map.pop(key, None)
        out_map = data.get("outbox_transfers")
        if isinstance(out_map, dict):
            for key in out_keys:
                out_map.pop(key, None)

    update_json_file(ledger_path, sync_ledger_lock, _mutate, _DEFAULT_SYNC_LEDGER)


def _all_records_verified_in_cloud_ledger(records: list[dict], active_cloud: list[str], outbox_ledger: dict | None) -> bool:
    if not records or not active_cloud or not isinstance(outbox_ledger, dict):
        return False
    for rec in records:
        entry = outbox_ledger.get(rec["rel_path"])
        if not isinstance(entry, dict):
            return False
        if entry.get("size_bytes") != rec["size_bytes"]:
            return False
        targets = entry.get("targets")
        if not isinstance(targets, dict):
            return False
        for c_id in active_cloud:
            ts = targets.get(c_id)
            if not isinstance(ts, (int, float)) or ts <= 0:
                return False
    return True


_all_videos_verified_in_cloud_ledger = _all_records_verified_in_cloud_ledger


def _is_inbox_video_verified(
    rec: dict,
    inbox_ledger: dict | None,
    nas_state: str,
    active_nas: list[dict],
    active_cloud: list[str],
    cats: list[dict],
) -> bool:
    if not isinstance(inbox_ledger, dict):
        return False
    entry = inbox_ledger.get(rec["rel_path"])
    if not isinstance(entry, dict):
        return False
    if rec.get("size_bytes", 0) <= 0:
        return False
    if entry.get("source_size_bytes") != rec.get("size_bytes"):
        return False
    if entry.get("source_mtime_ns") != rec.get("mtime_ns"):
        return False

    active_target_ids = [str(t.get("id") or "nas").strip() or "nas" for t in active_nas] + list(active_cloud)
    if not active_target_ids:
        return False
    completed = set(entry.get("targets_completed") or [])
    if not all(t_id in completed for t_id in active_target_ids):
        return False

    if active_nas:
        if nas_state != "connected":
            return False
        outbox_rel = str(entry.get("outbox_rel_video_path") or "").replace("\\", "/").strip("/")
        cat_sub = str(entry.get("cat_sub") or "").replace("\\", "/").strip("/")
        mt = "series" if str(entry.get("media_type") or "").lower() in ("tv", "series") else "movie"
        cat_entry = _match_category_for_rel(outbox_rel, cats) if outbox_rel else None
        if cat_entry is None and cat_sub:
            cat_entry = _match_category_for_rel(cat_sub, cats)
        stored_paths = entry.get("nas_target_video_paths")
        for target in active_nas:
            t_id = str(target.get("id") or "nas").strip() or "nas"
            nas_fp = ""
            if outbox_rel:
                nas_fp = _resolve_nas_path(target, cat_entry, outbox_rel, mt)
            elif isinstance(stored_paths, dict):
                nas_fp = str(stored_paths.get(t_id) or "")
            elif isinstance(stored_paths, list) and stored_paths:
                nas_fp = str(stored_paths[0] or "")
            if not nas_fp or os.path.islink(nas_fp) or not os.path.isfile(nas_fp):
                return False
            try:
                if os.stat(nas_fp).st_size <= 0:
                    return False
            except OSError:
                return False
    return True


def _get_storage_targets_partition(settings: dict) -> tuple[list[dict], list[str]]:
    targets = settings.get("storage_targets")
    active_nas, active_cloud = [], []
    if isinstance(targets, list) and targets:
        for target in targets:
            if not isinstance(target, dict) or target.get("enabled", True) is False:
                continue
            t_id = str(target.get("id") or "").strip()
            t_type = str(target.get("type") or "").strip().lower()
            if classify_storage_target(target) == "cloud":
                active_cloud.append(t_id or t_type or "cloud")
            else:
                root_path = target.get("root_path") or (settings.get("nas_root", "") if t_id == "nas" else "")
                if root_path or t_id != "nas":
                    active_nas.append({**target, "root_path": root_path})
    elif settings.get("nas_root"):
        active_nas.append({"id": "nas", "type": "nas", "root_path": settings["nas_root"], "enabled": True})
    return active_nas, active_cloud


def _map_nas_health_details(details: dict) -> tuple[str, str]:
    if details.get("has_root") is False:
        return "unconfigured", str(details.get("error_message") or "Kein NAS-Pfad konfiguriert.")
    if details.get("status") == "connected":
        return "connected", ""
    return "offline", str(details.get("error_message") or "NAS ist derzeit nicht verbunden.")


def _check_nas_health(settings: dict, nas_health_fn=None, bypass_cache: bool = False) -> tuple[str, str]:
    if nas_health_fn is not None:
        return _map_nas_health_details(nas_health_fn(settings) or {})

    runtime = get_runtime_capabilities().get("runtime", "desktop")
    nas_t = next((t for t in (settings.get("storage_targets") or []) if isinstance(t, dict) and t.get("id") == "nas"), None)
    nas_root = (nas_t.get("root_path", "") if nas_t is not None else settings.get("nas_root", "")) or ""
    nas_enabled = (nas_t.get("enabled", True) is not False) if nas_t is not None else True
    cat_subs = tuple(sorted(
        (c.get("nas_sub") or "").replace("\\", "/").strip("/")
        for c in (settings.get("sync_categories") or [])
        if isinstance(c, dict) and c.get("nas_sub")
    ))
    cache_key = (runtime, nas_root, nas_enabled, cat_subs)
    now = time.monotonic()

    if not bypass_cache:
        with _nas_health_lock:
            cached = _nas_health_cache.get(cache_key)
            if cached and (now - cached[0]) < _NAS_HEALTH_TTL_S:
                return cached[1], cached[2]

    try:
        details = check_nas_connection_details() or {}
    except Exception as exc:
        log_message(f"⚠️ NAS-Gesundheitsprüfung im Cleanup fehlgeschlagen: {exc}")
        details = {"status": "offline", "has_root": bool(nas_root), "error_message": str(exc)}

    res = _map_nas_health_details(details)
    with _nas_health_lock:
        _nas_health_cache[cache_key] = (now, res[0], res[1])
    return res


def _build_category_entries(settings: dict) -> list[dict]:
    entries, seen = [], set()
    for cat in settings.get("sync_categories", []) or []:
        if not isinstance(cat, dict):
            continue
        raw_sub = str(cat.get("nas_sub") or "").replace("\\", "/").strip("/")
        segs = tuple(s.lower() for s in raw_sub.split("/") if s)
        if not segs or "/".join(segs) in seen:
            continue
        seen.add("/".join(segs))
        entries.append({
            "cat": cat, "nas_sub_raw": str(cat.get("nas_sub") or f"/{raw_sub}"), "cat_sub": raw_sub,
            "segments": segs, "display_name": str(cat.get("name") or raw_sub), "media_type": get_category_media_type(cat),
        })
    for default_sub, media_type in (("Filme", "movie"), ("Dokus", "movie"), ("Serien", "series"), ("Doku-Serien", "series"), ("Anime", "series")):
        key = default_sub.lower()
        if key not in seen:
            seen.add(key)
            entries.append({"cat": None, "nas_sub_raw": f"/{default_sub}", "cat_sub": default_sub, "segments": (key,), "display_name": default_sub, "media_type": media_type})
    entries.sort(key=lambda item: len(item["segments"]), reverse=True)
    return entries


def _match_category_for_rel(rel_posix: str, category_entries: list[dict]):
    segs = tuple(s.lower() for s in rel_posix.replace("\\", "/").strip("/").split("/") if s)
    for entry in category_entries:
        c_segs = entry["segments"]
        if len(segs) >= len(c_segs) and segs[: len(c_segs)] == c_segs:
            return entry
    return None


def _is_category_or_strict_prefix(rel_posix: str, category_entries: list[dict]) -> bool:
    segs = tuple(s.lower() for s in rel_posix.replace("\\", "/").strip("/").split("/") if s)
    return bool(segs) and any(len(segs) <= len(e["segments"]) and e["segments"][: len(segs)] == segs for e in category_entries)


def _extract_claimed_root_video_stems_lower(scopes: dict | None) -> set[str]:
    """Extracts lowercase video stems from claimed top-level inbox filenames (ignoring non-video folders)."""
    stems: set[str] = set()
    if not scopes:
        return stems
    for raw_name in scopes.get("inbox_top_names_lower", set()) or ():
        if not isinstance(raw_name, str) or not is_video_file(raw_name):
            continue
        stem = os.path.splitext(raw_name)[0].lower()
        if not stem:
            continue
        stems.add(stem)
        if stem.endswith("_neu") and len(stem) > 4:
            stems.add(stem[:-4])
    return stems


def _extract_root_sidecar_video_stems_lower(filename: str) -> set[str]:
    """Returns candidate lowercase video stems for a top-level inbox sidecar filename."""
    if not filename or not isinstance(filename, str):
        return set()
    low = filename.lower()
    if low.endswith("_neu.mkv") and len(low) > 8:
        return {low[:-8]}
    if low.endswith(".nfo") and len(low) > 4:
        return {low[:-4]}
    m_art = _INBOX_ALL_ART_SIDECAR_RE.match(filename)
    if m_art:
        stem = m_art.group(1).lower()
        return {stem} if stem else set()
    base, ext = os.path.splitext(low)
    if ext in _SUBTITLE_SIDE_EXTS and base:
        parts = base.split(".")
        return {".".join(parts[:i]) for i in range(1, len(parts) + 1) if ".".join(parts[:i])}
    return set()


def _match_orphanable_inbox_art_stem_lower(filename: str) -> str | None:
    """Returns lowercase video stem for a loose inbox artwork sidecar eligible for orphan-junk cleanup."""
    if not filename or not isinstance(filename, str):
        return None
    m_art = _INBOX_ALL_ART_SIDECAR_RE.match(filename)
    if not m_art:
        return None
    stem, role = m_art.group(1), m_art.group(2).lower()
    if not stem:
        return None
    if role in ("thumb", "fanart", "backdrop", "clearlogo"):
        return stem.lower()
    if role in ("poster", "logo", "banner", "landscape") and _INBOX_MEDIA_MARKER_RE.search(stem):
        return stem.lower()
    return None


def _is_direct_inbox_root_video_project(raw_project_name, inbox_dir: str, inbox_real: str) -> str | None:
    """Returns the basename if raw_project_name names a direct top-level video file in inbox_dir (never a subfolder)."""
    if not isinstance(raw_project_name, str):
        return None
    proj = raw_project_name.strip()
    if not proj or proj in (".", "..") or proj.endswith(("/", "\\")):
        return None
    if os.path.isabs(proj):
        if not inbox_real:
            return None
        base = os.path.basename(proj)
        if not is_video_file(base):
            return None
        try:
            parent_real = os.path.realpath(os.path.dirname(proj))
        except OSError:
            return None
        if parent_real != inbox_real:
            return None
        if os.path.isdir(proj):
            return None
        return base
    if "/" in proj or "\\" in proj:
        return None
    if not is_video_file(proj):
        return None
    if inbox_dir and os.path.isdir(os.path.join(inbox_dir, proj)):
        return None
    return proj


def _get_claimed_cleanup_scopes_for_cleanup(inbox_dir: str, outbox_dir: str, settings: dict | None = None) -> dict:
    """Extends get_claimed_cleanup_scopes with renamed root-video claims for active single-file inbox jobs."""
    base_scopes = get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)
    scopes = dict(base_scopes) if isinstance(base_scopes, dict) else {}
    inbox_top_lower = set(scopes.get("inbox_top_names_lower") or ())
    scopes["inbox_top_names_lower"] = inbox_top_lower

    try:
        snapshots = _jobs_mod._snapshot_jobs_for_claims(_jobs_mod.ACTIVE_JOB_STATUSES, include_queue=True)
    except Exception as exc:
        log_message(f"⚠️ Aktive Job-Snapshots für Cleanup-Claims konnten nicht gelesen werden: {exc}")
        return scopes

    inbox_real = os.path.realpath(inbox_dir) if inbox_dir else ""

    for snap in snapshots:
        if len(snap) >= 7 and snap[1] == "cancelling" and bool(snap[6]):
            continue
        if len(snap) >= 6:
            _jid, _st, _jt, params, manifest, retry_state = snap[:6]
        else:
            _jid, _st, _jt, params, manifest = snap[:5]
            retry_state = {}
        if not isinstance(params, dict):
            continue
        if params.get("files"):
            continue

        orig_video_name = _is_direct_inbox_root_video_project(params.get("project_name"), inbox_dir, inbox_real)
        if not orig_video_name:
            continue

        convert_enabled = bool(params.get("convert"))
        orig_ext = os.path.splitext(orig_video_name)[1].lower()

        def _add_root_video_cand(cand) -> None:
            if not isinstance(cand, str):
                return
            name = cand.strip()
            if not name or name in (".", "..") or "/" in name or "\\" in name:
                return
            if not is_video_file(name):
                return
            inbox_top_lower.add(name.lower())
            if convert_enabled:
                stem, _ = os.path.splitext(name)
                if stem:
                    inbox_top_lower.add(f"{stem}.mkv".lower())

        _add_root_video_cand(orig_video_name)

        if isinstance(retry_state, dict):
            for rs_key in ("tv_renamed", "movie_renamed"):
                renamed_map = retry_state.get(rs_key)
                if isinstance(renamed_map, dict):
                    for renamed_val in renamed_map.values():
                        _add_root_video_cand(renamed_val)

        explicit_renames = params.get("explicit_renames")
        if isinstance(explicit_renames, list):
            for item in explicit_renames:
                if isinstance(item, dict):
                    _add_root_video_cand(item.get("new"))
                    _add_root_video_cand(item.get("old"))
                elif isinstance(item, str):
                    _add_root_video_cand(item)
        elif isinstance(explicit_renames, dict):
            for old_k, new_v in explicit_renames.items():
                _add_root_video_cand(old_k)
                _add_root_video_cand(new_v)

        if isinstance(manifest, dict):
            for m_entry in manifest.values():
                if not isinstance(m_entry, dict):
                    continue
                _add_root_video_cand(m_entry.get("target_filename"))
                m_clean_title = m_entry.get("clean_title")
                if isinstance(m_clean_title, str) and m_clean_title.strip() and orig_ext:
                    _add_root_video_cand(f"{m_clean_title.strip()}{orig_ext}")
                m_clean_movie = m_entry.get("clean_movie_name")
                if isinstance(m_clean_movie, str) and m_clean_movie.strip() and orig_ext:
                    _add_root_video_cand(f"{m_clean_movie.strip()}{orig_ext}")

        if params.get("media_type") == "movie":
            raw_movie_name = params.get("movie_name")
            if isinstance(raw_movie_name, str) and raw_movie_name.strip():
                nfo_overrides = params.get("nfo_overrides")
                movie_overrides = nfo_overrides.get("movie") if isinstance(nfo_overrides, dict) else None
                override_title = (
                    str(movie_overrides.get("title") or "").strip()
                    if isinstance(movie_overrides, dict)
                    else ""
                )
                has_explicit_bracketed_override = bool(override_title and "[" in override_title)
                m_name = re.sub(r"\s*\(Mediathek.*?\)", "", raw_movie_name)
                m_name = re.sub(r"\s*\(Freie Mediathek.*?\)", "", m_name).strip()
                if not has_explicit_bracketed_override:
                    m_name = re.sub(r"\s*\[[^\[\]]+\](?=\s*(?:\(\d{4}\))?\s*$)", "", m_name).strip()
                movie_variants: set[str] = set()
                if m_name:
                    movie_variants.add(limit_filename_length(sanitize_filename(m_name)))
                if isinstance(movie_overrides, dict) and movie_overrides.get("year"):
                    year_str = str(movie_overrides.get("year")).strip()
                    if year_str.isdigit() and len(year_str) == 4 and m_name:
                        m_no_year = re.sub(r"\s*\(\d{4}\)$", "", m_name).strip()
                        if m_no_year:
                            movie_variants.add(limit_filename_length(sanitize_filename(f"{m_no_year} ({year_str})")))
                for clean_m in movie_variants:
                    if clean_m:
                        if orig_ext:
                            _add_root_video_cand(f"{clean_m}{orig_ext}")
                        _add_root_video_cand(f"{clean_m}.mkv")

    return scopes


def is_inbox_rel_claimed(rel_path: str, scopes: dict) -> bool:
    if not scopes:
        return False
    if scopes.get("inbox_lock_all"):
        return True
    norm = rel_path.replace("\\", "/").strip("/")
    if not norm:
        return False
    top_low = norm.split("/")[0].lower()
    if top_low in scopes.get("inbox_top_names_lower", set()):
        return True
    if "/" not in norm:
        claimed_video_stems = _extract_claimed_root_video_stems_lower(scopes)
        if claimed_video_stems:
            sidecar_stems = _extract_root_sidecar_video_stems_lower(norm)
            if sidecar_stems and not sidecar_stems.isdisjoint(claimed_video_stems):
                return True
    return False


def is_outbox_rel_claimed(rel_path: str, scopes: dict, category_entries=None, series_folder_name=None, match_descendants=True) -> bool:
    if not scopes:
        return False
    if scopes.get("outbox_lock_all"):
        return True
    norm = rel_path.replace("\\", "/").strip("/").lower()
    if not norm:
        return False
    for pref in scopes.get("outbox_rel_prefixes_lower", set()):
        if norm == pref or norm.startswith(pref + "/") or (match_descendants and pref.startswith(norm + "/")):
            return True
    claimed_series = scopes.get("claimed_series_norm_names", set())
    if claimed_series:
        if series_folder_name and normalize_series_name(series_folder_name) in claimed_series:
            return True
        segs = [s for s in rel_path.replace("\\", "/").strip("/").split("/") if s]
        for idx, seg in enumerate(segs):
            if is_season_folder_name(seg) and idx >= 1 and normalize_series_name(segs[idx - 1]) in claimed_series:
                return True
        if category_entries:
            cat = _match_category_for_rel(rel_path, category_entries)
            if cat and cat.get("media_type") == "series" and len(segs) > len(cat["segments"]):
                if normalize_series_name(segs[len(cat["segments"])]) in claimed_series:
                    return True
    return False


def _get_known_series_meta_lower(settings: dict) -> set[str]:
    try:
        from gui.workers.processor import _get_series_meta_files
        return {name.lower() for name in (_get_series_meta_files(settings) or [])}
    except Exception:
        return {"tvshow.nfo", "poster.jpg", "fanart.jpg", "folder.jpg", "backdrop.jpg"}


def _resolve_nas_path(target: dict, cat_entry: dict | None, rel_posix: str, media_type: str) -> str:
    root_path = target.get("root_path", "")
    if not root_path:
        return ""
    norm = rel_posix.replace("\\", "/").strip("/")
    if cat_entry is not None:
        sub = cat_entry["cat_sub"]
        rest = "" if norm.lower() == sub.lower() else (norm[len(sub) + 1:] if norm.lower().startswith(sub.lower() + "/") else norm)
        dest_cat = resolve_target_destination(target, cat_entry["nas_sub_raw"], "tv" if media_type == "series" else "movie")
        return os.path.join(dest_cat, *rest.split("/")) if rest else dest_cat
    return os.path.join(root_path, *norm.split("/")) if norm else root_path


def _dir_has_temp_files(dir_path: str) -> bool:
    if not dir_path or not os.path.isdir(dir_path) or os.path.islink(dir_path):
        return False
    try:
        return any(is_temp_or_partial_file(entry) for entry in os.listdir(dir_path))
    except OSError:
        return True


def _inspect_nas_dir(dir_path: str, *, recursive: bool) -> str:
    """Inspects a NAS directory for temp/partial files, 0-byte videos, or unreadable entries.

    Returns 'missing', 'ok', or 'incomplete'. Any OSError fails closed ('incomplete').
    """
    if not dir_path:
        return "missing"
    if os.path.islink(dir_path):
        return "incomplete"
    if not os.path.exists(dir_path):
        return "missing"
    if not os.path.isdir(dir_path):
        return "incomplete"
    stack = [dir_path]
    while stack:
        curr = stack.pop()
        try:
            entries = os.listdir(curr)
        except OSError:
            return "incomplete"
        for entry in entries:
            if is_ignorable_os_dir(entry) or is_ignorable_os_file(entry):
                continue
            if is_temp_or_partial_file(entry):
                return "incomplete"
            ep = os.path.join(curr, entry)
            if os.path.islink(ep):
                continue
            if os.path.isdir(ep):
                if recursive:
                    stack.append(ep)
            elif is_video_file(entry):
                try:
                    if os.stat(ep).st_size <= 0:
                        return "incomplete"
                except OSError:
                    return "incomplete"
    return "ok"


def _collect_subtree_files(base_dir: str, subtree_rel: str) -> tuple[list[dict], bool, bool]:
    subtree_abs = os.path.join(base_dir, *subtree_rel.split("/")) if subtree_rel else base_dir
    records, has_sym, has_tmp = [], os.path.islink(subtree_abs), False
    if has_sym or not os.path.isdir(subtree_abs):
        return records, has_sym, False

    def _on_walk_error(_err):
        nonlocal has_tmp
        has_tmp = True

    for root, dirs, files in os.walk(subtree_abs, followlinks=False, onerror=_on_walk_error):
        kept = []
        for d in sorted(dirs, key=_natural_sort_key):
            if is_ignorable_os_dir(d):
                continue
            if os.path.islink(os.path.join(root, d)):
                has_sym = True
                continue
            kept.append(d)
        dirs[:] = kept
        for fname in sorted(files, key=_natural_sort_key):
            fp = os.path.join(root, fname)
            if os.path.islink(fp):
                has_sym = True
                continue
            if is_ignorable_os_file(fname):
                continue
            if is_temp_or_partial_file(fname):
                has_tmp = True
                continue
            try:
                st = os.stat(fp)
            except OSError:
                has_tmp = True
                continue
            records.append({
                "rel_path": os.path.relpath(fp, base_dir).replace("\\", "/"),
                "display_name": os.path.relpath(fp, subtree_abs).replace("\\", "/"),
                "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "mtime_ns": int(st.st_mtime_ns), "is_video": is_video_file(fname),
            })
    return records, has_sym, has_tmp


def _has_ci_rel_regular_file(base_dir: str, rel_posix: str) -> bool:
    """Checks segment-by-segment case-insensitively that rel_posix resolves to a regular non-symlink file (>0B)."""
    parts = [p for p in rel_posix.replace("\\", "/").split("/") if p]
    if not parts:
        return False

    def _walk_parts(curr_dir: str, idx: int) -> bool:
        try:
            entries = os.listdir(curr_dir)
        except OSError:
            return False
        seg_low = parts[idx].lower()
        is_last = idx == len(parts) - 1
        for entry in entries:
            if entry.lower() != seg_low:
                continue
            nxt = os.path.join(curr_dir, entry)
            if os.path.islink(nxt):
                continue
            if is_last:
                if os.path.isfile(nxt):
                    try:
                        if os.stat(nxt).st_size > 0:
                            return True
                    except OSError:
                        continue
            else:
                if os.path.isdir(nxt) and _walk_parts(nxt, idx + 1):
                    return True
        return False

    return _walk_parts(base_dir, 0)


def _has_equivalent_nas_show_meta_artwork(nas_show_dir: str, fname: str, settings: dict | None = None) -> bool:
    """Checks validator-synchronized artwork role equivalence on NAS for a series root artwork file."""
    if not nas_show_dir or not fname or os.path.islink(nas_show_dir) or not os.path.isdir(nas_show_dir):
        return False
    val = artwork_validators.get_validator((settings or {}).get("media_server", "emby") or "emby")

    # Case A: numbered backdrop (exact same index only; never matches unnumbered fanart.jpg or another index)
    m_nb = _NUMBERED_BACKDROP_RE.match(fname)
    if m_nb:
        idx = m_nb.group(1)
        allowed = {f"fanart-{idx}{ext}" for ext in _IMG_EXTS} | {f"backdrop-{idx}{ext}" for ext in _IMG_EXTS}
        try:
            entries = os.listdir(nas_show_dir)
        except OSError:
            return False
        for entry in entries:
            if entry.lower() not in allowed:
                continue
            ep = os.path.join(nas_show_dir, entry)
            if os.path.islink(ep) or not os.path.isfile(ep):
                continue
            try:
                if os.stat(ep).st_size > 0:
                    return True
            except OSError:
                continue
        return False

    # Case B: unnumbered primary series roles (poster, backdrop, logo, banner)
    fname_low = fname.lower()
    role_lists: list[list[str]] = [
        val.get_series_poster_names(),
        val.get_series_backdrop_names(),
    ]
    if val.supports_logos:
        role_lists.append(val.get_series_logo_names())
    if val.supports_banners:
        role_lists.append(val.get_series_banner_names())
    for role_names in role_lists:
        role_set = {
            f"{os.path.splitext(name)[0].lower()}{ext}"
            for name in role_names
            for ext in _IMG_EXTS
            if "/" not in name
        }
        if fname_low in role_set:
            try:
                entries = os.listdir(nas_show_dir)
            except OSError:
                return False
            for entry in entries:
                if entry.lower() not in role_set:
                    continue
                ep = os.path.join(nas_show_dir, entry)
                if os.path.islink(ep) or not os.path.isfile(ep):
                    continue
                try:
                    if os.stat(ep).st_size > 0:
                        return True
                except OSError:
                    continue
            return False

    # Case C: season posters (only when validator supports season posters; exact path match without suffix regex)
    m_sp = _SEASON_POSTER_META_RE.match(fname)
    if m_sp and val.supports_season_posters:
        s_num = 0 if m_sp.group(2) else int(m_sp.group(1))
        raw_candidates = val.get_season_poster_names(s_num)
        expanded_candidates: list[str] = []
        seen_cand: set[str] = set()
        for raw_c in raw_candidates:
            stem_c, _ = os.path.splitext(raw_c)
            for ext in _IMG_EXTS:
                cand = f"{stem_c}{ext}"
                cand_low = cand.lower()
                if cand_low not in seen_cand:
                    seen_cand.add(cand_low)
                    expanded_candidates.append(cand)
        for cand in expanded_candidates:
            if _has_ci_rel_regular_file(nas_show_dir, cand):
                return True
        return False

    return False


def _verify_outbox_unit(unit_rel_dir, records, has_sym, has_tmp, cat_entry, media_type, nas_state,
                        active_nas, active_cloud, locked, failed, is_show_meta=False, known_meta=None,
                        is_loose_file=False, outbox_ledger=None, show_meta_cloud_ok=False,
                        settings=None) -> tuple[str, bool]:
    if locked:
        return "in_progress", False
    if failed or has_sym or has_tmp:
        return "incomplete", False
    if not records:
        return "local_only", False
    if any(r["is_video"] and r["size_bytes"] <= 0 for r in records):
        return "incomplete", False
    if nas_state != "connected" or not active_nas:
        return "unverified_offline", False

    any_found, any_missing, any_incomplete = False, False, False
    rel_dirs = ({unit_rel_dir} if unit_rel_dir else set()) | {
        os.path.dirname(r["rel_path"]).replace("\\", "/") for r in records if os.path.dirname(r["rel_path"])
    }
    recursive_nas_check = (not is_show_meta) and (not is_loose_file) and bool(unit_rel_dir)
    for target in active_nas:
        if recursive_nas_check:
            nas_dir_state = _inspect_nas_dir(_resolve_nas_path(target, cat_entry, unit_rel_dir, media_type), recursive=True)
            if nas_dir_state == "incomplete":
                any_incomplete = True
                break
            if nas_dir_state == "missing":
                any_missing = True
        else:
            dirs_to_check = rel_dirs or {""}
            for rel_d in dirs_to_check:
                nas_dir_state = _inspect_nas_dir(_resolve_nas_path(target, cat_entry, rel_d, media_type), recursive=False)
                if nas_dir_state == "incomplete":
                    any_incomplete = True
                    break
                if nas_dir_state == "missing":
                    any_missing = True
            if any_incomplete:
                break
        nas_show_dir = _resolve_nas_path(target, cat_entry, unit_rel_dir, media_type) if is_show_meta else ""
        for rec in records:
            nas_fp = _resolve_nas_path(target, cat_entry, rec["rel_path"], media_type)
            if os.path.islink(nas_fp) or not os.path.isfile(nas_fp):
                rec_base = os.path.basename(rec["rel_path"])
                m_bak = _NFO_BACKUP_RE.match(rec_base)
                if m_bak:
                    base_nfo = m_bak.group(1)
                    nas_parent_dir = os.path.dirname(nas_fp)
                    if nas_parent_dir and os.path.isdir(nas_parent_dir) and not os.path.islink(nas_parent_dir):
                        try:
                            parent_entries = os.listdir(nas_parent_dir)
                        except OSError:
                            any_incomplete = True
                            continue
                        if base_nfo in parent_entries:
                            sib_fp = os.path.join(nas_parent_dir, base_nfo)
                            try:
                                if os.path.islink(sib_fp) or not os.path.isfile(sib_fp) or os.stat(sib_fp).st_size <= 0:
                                    any_incomplete = True
                                else:
                                    any_found = True
                            except OSError:
                                any_incomplete = True
                            continue
                    any_missing = True
                    continue
                if is_show_meta and _has_equivalent_nas_show_meta_artwork(nas_show_dir, rec_base, settings):
                    any_found = True
                    continue
                any_missing = True
                continue
            try:
                nas_st = os.stat(nas_fp)
            except OSError:
                any_incomplete = True
                continue
            any_found = True
            if rec["is_video"]:
                if nas_st.st_size <= 0 or nas_st.st_size != rec["size_bytes"] or abs(float(nas_st.st_mtime) - rec["mtime"]) > _MTIME_TOLERANCE_SECONDS:
                    any_incomplete = True
            elif nas_st.st_size <= 0:
                fname_low = os.path.basename(rec["rel_path"]).lower()
                is_known = not is_show_meta or (known_meta and fname_low in known_meta) or bool(_NUMBERED_BACKDROP_RE.match(fname_low)) or any(fname_low.startswith(p) for p in _SERIES_META_PREFIXES)
                if is_known:
                    any_incomplete = True
                else:
                    any_missing = True

    if any_incomplete:
        return "incomplete", False
    if any_missing:
        return ("local_only" if (is_show_meta or not any_found) else "incomplete"), False
    if not active_cloud:
        return "synced", True
    if is_show_meta:
        return ("synced", True) if show_meta_cloud_ok else ("nas_only_cloud_unverified", False)
    video_recs = [r for r in records if r["is_video"]]
    if video_recs and _all_records_verified_in_cloud_ledger(video_recs, active_cloud, outbox_ledger):
        return "synced", True
    return "nas_only_cloud_unverified", False


def _ser_files(records: list[dict], preselected: bool) -> list[dict]:
    return [{"rel_path": r["rel_path"], "display_name": r["display_name"], "size_bytes": r["size_bytes"], "is_video": r["is_video"], "preselected": bool(preselected)} for r in records]


def _scan_flat_files(base_dir: str) -> list[dict]:
    out = []
    if not base_dir or not os.path.isdir(base_dir):
        return out
    for root, dirs, files in os.walk(base_dir, followlinks=False):
        dirs[:] = [d for d in sorted(dirs) if not d.startswith(".") and not is_ignorable_os_dir(d) and not os.path.islink(os.path.join(root, d))]
        for fname in sorted(files):
            if fname.startswith("."):
                continue
            fp = os.path.join(root, fname)
            if os.path.islink(fp):
                continue
            try:
                sz = int(os.path.getsize(fp))
            except OSError:
                sz = 0
            out.append({"rel_path": os.path.relpath(fp, base_dir).replace("\\", "/"), "size_bytes": sz})
    return out


def _is_series_dir(proj_abs: str, cat_entry: dict | None) -> bool:
    if cat_entry and cat_entry.get("media_type") == "series":
        return True
    try:
        for entry in os.listdir(proj_abs):
            ep = os.path.join(proj_abs, entry)
            if entry.lower() == "tvshow.nfo" and os.path.isfile(ep):
                return True
            if os.path.isdir(ep) and not os.path.islink(ep) and is_season_folder_name(entry):
                return True
    except OSError:
        pass
    return False


def _scan_outbox_projects(outbox_dir, settings, nas_state, active_nas, active_cloud, claimed, failed, cats, outbox_ledger=None) -> list[dict]:
    if not outbox_dir or not os.path.isdir(outbox_dir):
        return []
    known_meta = _get_known_series_meta_lower(settings)
    projects = []

    def _walk(rel_dir: str):
        abs_dir = os.path.join(outbox_dir, *rel_dir.split("/")) if rel_dir else outbox_dir
        if os.path.islink(abs_dir) or not os.path.isdir(abs_dir):
            return
        cur_cat = _match_category_for_rel(rel_dir, cats) if rel_dir else None
        try:
            entries = sorted(os.listdir(abs_dir), key=_natural_sort_key)
        except OSError:
            return
        for entry in entries:
            if is_ignorable_os_dir(entry) or is_ignorable_os_file(entry):
                continue
            e_abs = os.path.join(abs_dir, entry)
            e_rel = f"{rel_dir}/{entry}" if rel_dir else entry
            if os.path.islink(e_abs):
                continue
            if os.path.isdir(e_abs):
                if _is_category_or_strict_prefix(e_rel, cats):
                    _walk(e_rel)
                else:
                    proj = _build_project(e_rel, e_abs, entry, cur_cat)
                    if proj:
                        projects.append(proj)
            elif os.path.isfile(e_abs) and not is_temp_or_partial_file(entry):
                try:
                    st = os.stat(e_abs)
                except OSError:
                    continue
                rec = {"rel_path": e_rel, "display_name": entry, "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "mtime_ns": int(st.st_mtime_ns), "is_video": is_video_file(entry)}
                locked = is_outbox_rel_claimed(e_rel, claimed, category_entries=cats)
                err = is_outbox_rel_claimed(e_rel, failed, category_entries=cats)
                status, pre = _verify_outbox_unit(rel_dir, [rec], False, _dir_has_temp_files(abs_dir), cur_cat, (cur_cat.get("media_type") if cur_cat else None) or "movie", nas_state, active_nas, active_cloud, locked, err, is_loose_file=True, outbox_ledger=outbox_ledger)
                projects.append({"project_id": f"outbox:{e_rel}", "kind": "loose_file", "category": cur_cat["display_name"] if cur_cat else "", "title": entry, "rel_path": e_rel, "size_bytes": rec["size_bytes"], "status": status, "locked": locked, "preselected": pre, "files": _ser_files([rec], pre), "seasons": [], "show_metadata": None})

    def _build_project(proj_rel, proj_abs, title, cat_entry):
        cat_label = cat_entry["display_name"] if cat_entry else ""
        if not _is_series_dir(proj_abs, cat_entry):
            recs, sym, tmp = _collect_subtree_files(outbox_dir, proj_rel)
            if not recs and not tmp and not sym:
                is_empty_shell, os_bytes = _inspect_empty_or_os_only_dir(proj_abs)
                if not is_empty_shell:
                    return None
                locked = is_outbox_rel_claimed(proj_rel, claimed, category_entries=cats)
                status = "in_progress" if locked else "empty_dir"
                pre = not locked
                return {
                    "project_id": f"outbox:{proj_rel}",
                    "kind": "movie",
                    "category": cat_label,
                    "title": title,
                    "rel_path": proj_rel,
                    "size_bytes": os_bytes,
                    "status": status,
                    "locked": locked,
                    "preselected": pre,
                    "files": [_make_empty_dir_file_entry(proj_rel, os_bytes, pre)],
                    "seasons": [],
                    "show_metadata": None,
                }
            locked = is_outbox_rel_claimed(proj_rel, claimed, category_entries=cats)
            err = is_outbox_rel_claimed(proj_rel, failed, category_entries=cats)
            status, pre = _verify_outbox_unit(proj_rel, recs, sym, tmp, cat_entry, "movie", nas_state, active_nas, active_cloud, locked, err, outbox_ledger=outbox_ledger)
            return {"project_id": f"outbox:{proj_rel}", "kind": "movie", "category": cat_label, "title": title, "rel_path": proj_rel, "size_bytes": sum(r["size_bytes"] for r in recs), "status": status, "locked": locked, "preselected": pre, "files": _ser_files(recs, pre), "seasons": [], "show_metadata": None}

        s_whole_locked = is_outbox_rel_claimed(proj_rel, claimed, category_entries=cats, series_folder_name=title, match_descendants=False)
        s_whole_err = is_outbox_rel_claimed(proj_rel, failed, category_entries=cats, series_folder_name=title, match_descendants=False)
        seasons, meta_recs, meta_sym, meta_tmp = [], [], False, False
        try:
            children = sorted(os.listdir(proj_abs), key=_natural_sort_key)
        except OSError:
            children = []
            meta_tmp = True
        for child in children:
            if is_ignorable_os_dir(child):
                continue
            c_abs, c_rel = os.path.join(proj_abs, child), f"{proj_rel}/{child}"
            if os.path.islink(c_abs):
                meta_sym = True
                if is_season_folder_name(child):
                    seasons.append({"season_id": f"outbox:{c_rel}", "title": child, "rel_path": c_rel, "episode_count": 0, "size_bytes": 0, "status": "incomplete", "locked": False, "preselected": False, "files": []})
            elif os.path.isdir(c_abs):
                recs, sym, tmp = _collect_subtree_files(outbox_dir, c_rel)
                s_lck = s_whole_locked or is_outbox_rel_claimed(c_rel, claimed, category_entries=cats, series_folder_name=title)
                s_err = s_whole_err or is_outbox_rel_claimed(c_rel, failed, category_entries=cats, series_folder_name=title)
                if not recs and not sym and not tmp:
                    is_empty_shell, os_bytes = _inspect_empty_or_os_only_dir(c_abs)
                    if is_empty_shell:
                        s_st = "in_progress" if s_lck else "empty_dir"
                        s_pre = not s_lck
                        seasons.append({
                            "season_id": f"outbox:{c_rel}",
                            "title": child,
                            "rel_path": c_rel,
                            "episode_count": 0,
                            "size_bytes": os_bytes,
                            "status": s_st,
                            "locked": s_lck,
                            "preselected": s_pre,
                            "files": [_make_empty_dir_file_entry(c_rel, os_bytes, s_pre)],
                        })
                        continue
                s_st, s_pre = _verify_outbox_unit(c_rel, recs, sym, tmp, cat_entry, "series", nas_state, active_nas, active_cloud, s_lck, s_err, outbox_ledger=outbox_ledger)
                seasons.append({"season_id": f"outbox:{c_rel}", "title": child, "rel_path": c_rel, "episode_count": sum(1 for r in recs if r["is_video"]), "size_bytes": sum(r["size_bytes"] for r in recs), "status": s_st, "locked": s_lck, "preselected": s_pre, "files": _ser_files(recs, s_pre)})
            elif os.path.isfile(c_abs) and not is_ignorable_os_file(child):
                if is_temp_or_partial_file(child):
                    meta_tmp = True
                else:
                    try:
                        st = os.stat(c_abs)
                        meta_recs.append({"rel_path": c_rel, "display_name": child, "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "mtime_ns": int(st.st_mtime_ns), "is_video": is_video_file(child)})
                    except OSError:
                        meta_tmp = True

        if not seasons and not meta_recs and not meta_tmp and not meta_sym:
            is_empty_shell, os_bytes = _inspect_empty_or_os_only_dir(proj_abs)
            if not is_empty_shell:
                return None
            st = "in_progress" if s_whole_locked else "empty_dir"
            pre = not s_whole_locked
            return {
                "project_id": f"outbox:{proj_rel}",
                "kind": "series",
                "category": cat_label,
                "title": title,
                "rel_path": proj_rel,
                "size_bytes": os_bytes,
                "status": st,
                "locked": s_whole_locked,
                "preselected": pre,
                "files": [_make_empty_dir_file_entry(proj_rel, os_bytes, pre)],
                "seasons": [],
                "show_metadata": None,
            }
        locked_any = s_whole_locked or any(s["locked"] for s in seasons)
        show_meta = None
        if meta_recs or meta_tmp:
            non_bak_meta_recs = [r for r in meta_recs if not _NFO_BACKUP_RE.match(os.path.basename(r["rel_path"]))]
            all_seasons_synced = bool(seasons) and all(s["status"] == "synced" and not s["locked"] for s in seasons)
            own_meta_cloud_ok = (
                _all_records_verified_in_cloud_ledger(non_bak_meta_recs, active_cloud, outbox_ledger)
                if non_bak_meta_recs
                else bool(meta_recs)
            )
            show_meta_cloud_ok = all_seasons_synced or (not seasons and own_meta_cloud_ok)
            m_st, m_ok = _verify_outbox_unit(
                proj_rel,
                meta_recs,
                meta_sym,
                meta_tmp,
                cat_entry,
                "series",
                nas_state,
                active_nas,
                active_cloud,
                locked_any,
                s_whole_err,
                is_show_meta=True,
                known_meta=known_meta,
                outbox_ledger=outbox_ledger,
                show_meta_cloud_ok=show_meta_cloud_ok,
                settings=settings,
            )
            m_pre = bool(m_ok and m_st == "synced" and not locked_any and all(s["status"] == "synced" and not s["locked"] for s in seasons))
            show_meta = {"size_bytes": sum(r["size_bytes"] for r in meta_recs), "status": m_st, "locked": locked_any, "preselected": m_pre, "files": _ser_files(meta_recs, m_pre)}

        sts = [s["status"] for s in seasons] + ([show_meta["status"]] if show_meta else [])
        if s_whole_locked or any(x == "in_progress" for x in sts):
            series_st = "in_progress"
        elif sts and all(x == "empty_dir" for x in sts):
            series_st = "empty_dir"
        elif nas_state != "connected":
            series_st = "unverified_offline"
        elif sts and all(x in ("synced", "empty_dir") for x in sts):
            series_st = "synced"
        elif sts and all(x == "nas_only_cloud_unverified" for x in sts):
            series_st = "nas_only_cloud_unverified"
        elif any(x == "incomplete" for x in sts) or (any(x == "synced" for x in sts) and any(x not in ("synced", "empty_dir") for x in sts)):
            series_st = "incomplete"
        elif any(x == "nas_only_cloud_unverified" for x in sts):
            series_st = "nas_only_cloud_unverified"
        else:
            series_st = "local_only"

        pre_any = any(s["preselected"] for s in seasons) or bool(show_meta and show_meta["preselected"])
        total_sz = sum(s["size_bytes"] for s in seasons) + (show_meta["size_bytes"] if show_meta else 0)
        return {"project_id": f"outbox:{proj_rel}", "kind": "series", "category": cat_label, "title": title, "rel_path": proj_rel, "size_bytes": total_sz, "status": series_st, "locked": locked_any, "preselected": pre_any, "files": [], "seasons": seasons, "show_metadata": show_meta}

    _walk("")
    return projects


def _scan_inbox_projects(
    inbox_dir: str,
    claimed_scopes: dict,
    nas_state: str = "offline",
    active_nas: list[dict] | None = None,
    active_cloud: list[str] | None = None,
    cats: list[dict] | None = None,
    inbox_ledger: dict | None = None,
) -> list[dict]:
    if not inbox_dir or not os.path.isdir(inbox_dir):
        return []
    eff_nas = active_nas or []
    eff_cloud = active_cloud or []
    eff_cats = cats or []
    projects = []
    try:
        entries = sorted(os.listdir(inbox_dir), key=_natural_sort_key)
    except OSError:
        return []

    active_loose_video_stems_lower: set[str] = set(_extract_claimed_root_video_stems_lower(claimed_scopes))
    for entry in entries:
        if is_ignorable_os_dir(entry) or is_ignorable_os_file(entry):
            continue
        e_abs = os.path.join(inbox_dir, entry)
        if os.path.islink(e_abs) or not os.path.isfile(e_abs):
            continue
        if is_temp_or_partial_file(entry):
            low = entry.lower()
            if low.endswith("_neu.mkv") and len(low) > 8:
                active_loose_video_stems_lower.add(low[:-8])
            elif _RSYNC_TEMP_RE.match(entry):
                inner = entry[1:].rsplit(".", 1)[0]
                if is_video_file(inner):
                    inner_stem = os.path.splitext(inner)[0].lower()
                    if inner_stem:
                        active_loose_video_stems_lower.add(inner_stem)
            else:
                inner = ""
                if ".mwtmp." in low:
                    inner = entry[: low.index(".mwtmp.")]
                elif low.endswith(".mwtmp"):
                    inner = entry[:-6]
                elif low.endswith(".part"):
                    inner = entry[:-5]
                elif low.endswith(".tmp"):
                    inner = entry[:-4]
                if inner and is_video_file(inner):
                    inner_stem = os.path.splitext(inner)[0].lower()
                    if inner_stem:
                        active_loose_video_stems_lower.add(inner_stem)
            continue
        if is_video_file(entry):
            if "sample" in entry.lower():
                continue
            entry_stem = os.path.splitext(entry)[0].lower()
            if not entry_stem:
                continue
            try:
                st = os.stat(e_abs)
            except OSError:
                st = None
            if st is not None and not is_inbox_rel_claimed(entry, claimed_scopes):
                v_rec = {
                    "rel_path": entry,
                    "display_name": entry,
                    "size_bytes": int(st.st_size),
                    "mtime": float(st.st_mtime),
                    "mtime_ns": int(st.st_mtime_ns),
                    "is_video": True,
                }
                if _is_inbox_video_verified(v_rec, inbox_ledger, nas_state, eff_nas, eff_cloud, eff_cats):
                    continue
            active_loose_video_stems_lower.add(entry_stem)

    for entry in entries:
        if is_ignorable_os_dir(entry):
            continue
        e_abs = os.path.join(inbox_dir, entry)
        if os.path.islink(e_abs):
            continue
        locked = is_inbox_rel_claimed(entry, claimed_scopes)
        if os.path.isdir(e_abs):
            recs, sym, tmp = _collect_subtree_files(inbox_dir, entry)
            if not recs and not sym and not tmp:
                is_empty_shell, os_bytes = _inspect_empty_or_os_only_dir(e_abs)
                if is_empty_shell:
                    status = "in_progress" if locked else "empty_dir"
                    group = "in_progress" if locked else "junk"
                    pre = not locked
                    projects.append({
                        "project_id": f"inbox:{entry}",
                        "kind": "inbox_folder",
                        "group": group,
                        "title": entry,
                        "rel_path": entry,
                        "size_bytes": os_bytes,
                        "status": status,
                        "locked": locked,
                        "preselected": pre,
                        "files": [_make_empty_dir_file_entry(entry, os_bytes, pre)],
                    })
                continue
            if not recs:
                continue
            if locked:
                status, group, pre = "in_progress", "in_progress", False
            else:
                vids = [(r["display_name"], r["size_bytes"]) for r in recs if r["is_video"]]
                samples = find_sample_video_files(vids, relative_to_project=True)
                main_video_recs = [r for r in recs if r["is_video"] and r["display_name"] not in samples]
                if not main_video_recs and not sym and not tmp:
                    status, group, pre = "junk", "junk", True
                elif (
                    main_video_recs
                    and not sym
                    and not tmp
                    and all(_is_inbox_video_verified(r, inbox_ledger, nas_state, eff_nas, eff_cloud, eff_cats) for r in main_video_recs)
                ):
                    status, group, pre = "synced_inbox_original", "synced_original", True
                else:
                    status, group, pre = "unprocessed", "unprocessed", False
            projects.append({"project_id": f"inbox:{entry}", "kind": "inbox_folder", "group": group, "title": entry, "rel_path": entry, "size_bytes": sum(r["size_bytes"] for r in recs), "status": status, "locked": locked, "preselected": pre, "files": _ser_files(recs, pre)})
        elif os.path.isfile(e_abs):
            try:
                st = os.stat(e_abs)
            except OSError:
                continue
            is_vid = is_video_file(entry)
            rec = {"rel_path": entry, "display_name": entry, "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "mtime_ns": int(st.st_mtime_ns), "is_video": is_vid}
            if locked:
                status, group, pre = "in_progress", "in_progress", False
            elif is_temp_or_partial_file(entry):
                status, group, pre = "unprocessed", "unprocessed", False
            elif is_vid:
                if "sample" in entry.lower():
                    status, group, pre = "junk", "junk", True
                elif _is_inbox_video_verified(rec, inbox_ledger, nas_state, eff_nas, eff_cloud, eff_cats):
                    status, group, pre = "synced_inbox_original", "synced_original", True
                else:
                    status, group, pre = "unprocessed", "unprocessed", False
            elif entry.lower().endswith(_INBOX_LOOSE_JUNK_EXTS) or is_ignorable_os_file(entry):
                status, group, pre = "junk", "junk", True
            elif (
                (art_stem := _match_orphanable_inbox_art_stem_lower(entry)) is not None
                and art_stem not in active_loose_video_stems_lower
            ):
                status, group, pre = "junk", "junk", True
            else:
                status, group, pre = "unprocessed", "unprocessed", False
            projects.append({"project_id": f"inbox:{entry}", "kind": "loose_file", "group": group, "title": entry, "rel_path": entry, "size_bytes": rec["size_bytes"], "status": status, "locked": locked, "preselected": pre, "files": _ser_files([rec], pre)})
    return projects


def _compute_preview_summary(outbox_projects: list[dict], inbox_projects: list[dict]) -> dict:
    pre_files, pre_bytes = 0, 0
    out_pre = sum(1 for p in outbox_projects if p.get("preselected"))
    in_pre = sum(1 for p in inbox_projects if p.get("preselected"))
    for p in outbox_projects:
        if p.get("kind") == "series" and (p.get("seasons") or isinstance(p.get("show_metadata"), dict)):
            units = list(p.get("seasons") or []) + ([p["show_metadata"]] if isinstance(p.get("show_metadata"), dict) else [])
        else:
            units = [p]
        for u in units:
            for f in u.get("files", []):
                if f.get("preselected"):
                    pre_files += 1
                    pre_bytes += int(f.get("size_bytes", 0))
    for p in inbox_projects:
        for f in p.get("files", []):
            if f.get("preselected"):
                pre_files += 1
                pre_bytes += int(f.get("size_bytes", 0))
    return {"preselected_projects": out_pre + in_pre, "preselected_files": pre_files, "preselected_bytes": pre_bytes, "outbox_preselected_projects": out_pre, "inbox_preselected_projects": in_pre}


def build_cleanup_preview(settings=None, scan_inbox=True, scan_output=True, nas_health_fn=None, bypass_nas_cache=False) -> dict:
    settings = settings if settings is not None else (load_settings() or {})
    inbox_dir, outbox_dir = settings.get("inbox_dir") or "", settings.get("outbox_dir") or ""
    active_nas, active_cloud = _get_storage_targets_partition(settings)
    nas_state, nas_msg = _check_nas_health(settings, nas_health_fn=nas_health_fn, bypass_cache=bypass_nas_cache)
    claimed = _get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=settings)
    failed = get_failed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)
    cats = _build_category_entries(settings)
    ledger = load_sync_ledger()
    out_projs = _scan_outbox_projects(outbox_dir, settings, nas_state, active_nas, active_cloud, claimed, failed, cats, outbox_ledger=ledger["outbox_transfers"]) if scan_output else []
    in_projs = _scan_inbox_projects(inbox_dir, claimed, nas_state=nas_state, active_nas=active_nas, active_cloud=active_cloud, cats=cats, inbox_ledger=ledger["inbox_originals"]) if scan_inbox else []
    return {
        "nas_state": nas_state,
        "nas_message": nas_msg,
        "cloud_targets_active": active_cloud,
        "inbox_files": _scan_flat_files(inbox_dir) if (scan_inbox and inbox_dir and os.path.exists(inbox_dir)) else [],
        "output_files": _scan_flat_files(outbox_dir) if (scan_output and outbox_dir and os.path.exists(outbox_dir)) else [],
        "outbox_projects": out_projs,
        "inbox_projects": in_projs,
        "summary": _compute_preview_summary(out_projs, in_projs),
    }


preview_paths_clean = build_cleanup_preview


def _filter_suggest_snapshot_live(snapshot: dict, settings: dict) -> dict:
    inbox_dir, outbox_dir = settings.get("inbox_dir") or "", settings.get("outbox_dir") or ""
    claimed = _get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=settings)
    cats = _build_category_entries(settings)

    outbox_proj_count = 0
    inbox_proj_count = 0
    file_count = 0
    reclaimable_bytes = 0

    for proj in snapshot.get("outbox_projects") or []:
        rel = str(proj.get("rel_path") or "")
        if proj.get("kind") == "series" and (proj.get("seasons") or isinstance(proj.get("show_metadata"), dict)):
            title = proj.get("title")
            if is_outbox_rel_claimed(rel, claimed, category_entries=cats, series_folder_name=title, match_descendants=False):
                continue
            series_files = 0
            series_bytes = 0
            any_season_claimed = False
            for season in proj.get("seasons") or []:
                s_rel = str(season.get("rel_path") or "")
                if season.get("locked") or is_outbox_rel_claimed(s_rel, claimed, category_entries=cats, series_folder_name=title):
                    any_season_claimed = True
                    continue
                if season.get("preselected"):
                    for f in season.get("files") or []:
                        if f.get("preselected"):
                            series_files += 1
                            series_bytes += int(f.get("size_bytes", 0))
            meta = proj.get("show_metadata")
            if (
                isinstance(meta, dict)
                and not any_season_claimed
                and not meta.get("locked")
                and meta.get("preselected")
                and not is_outbox_rel_claimed(rel, claimed, category_entries=cats, series_folder_name=title)
            ):
                for f in meta.get("files") or []:
                    if f.get("preselected"):
                        series_files += 1
                        series_bytes += int(f.get("size_bytes", 0))
            if series_files > 0:
                outbox_proj_count += 1
                file_count += series_files
                reclaimable_bytes += series_bytes
        else:
            if proj.get("locked") or not proj.get("preselected"):
                continue
            series_name = proj.get("title") if proj.get("kind") == "series" else None
            if is_outbox_rel_claimed(rel, claimed, category_entries=cats, series_folder_name=series_name):
                continue
            p_files = 0
            p_bytes = 0
            for f in proj.get("files") or []:
                if f.get("preselected"):
                    p_files += 1
                    p_bytes += int(f.get("size_bytes", 0))
            if p_files > 0:
                outbox_proj_count += 1
                file_count += p_files
                reclaimable_bytes += p_bytes

    for proj in snapshot.get("inbox_projects") or []:
        rel = str(proj.get("rel_path") or "")
        if proj.get("locked") or not proj.get("preselected"):
            continue
        if is_inbox_rel_claimed(rel, claimed):
            continue
        p_files = 0
        p_bytes = 0
        for f in proj.get("files") or []:
            if f.get("preselected"):
                p_files += 1
                p_bytes += int(f.get("size_bytes", 0))
        if p_files > 0:
            inbox_proj_count += 1
            file_count += p_files
            reclaimable_bytes += p_bytes

    total_projects = outbox_proj_count + inbox_proj_count
    return {
        "suggest": total_projects >= 1,
        "project_count": total_projects,
        "file_count": file_count,
        "reclaimable_bytes": reclaimable_bytes,
        "outbox_project_count": outbox_proj_count,
        "inbox_project_count": inbox_proj_count,
        "nas_state": snapshot.get("nas_state", "offline"),
        "nas_message": snapshot.get("nas_message", ""),
        "cloud_targets_active": list(snapshot.get("cloud_targets_active") or []),
        "updated_at": snapshot.get("updated_at"),
    }


def get_cleanup_suggestion(settings=None, force: bool = False, nas_health_fn=None) -> dict:
    """Returns cached cleanup suggestion (15-min TTL, single-flight) with live RAM claim filtering."""
    global _suggest_cache_snapshot, _suggest_cache_time, _suggest_inflight_event

    force_scan = bool(force)
    snapshot = None
    eff_settings = settings

    while True:
        with _suggest_cache_lock:
            now = time.monotonic()
            if (
                not force_scan
                and _suggest_cache_snapshot is not None
                and (now - _suggest_cache_time) < _SUGGEST_TTL_S
            ):
                snapshot = _suggest_cache_snapshot
                break
            if _suggest_inflight_event is not None:
                wait_ev = _suggest_inflight_event
                is_leader = False
            else:
                wait_ev = threading.Event()
                _suggest_inflight_event = wait_ev
                start_gen = _suggest_cache_generation
                is_leader = True

        if not is_leader:
            wait_ev.wait(timeout=30.0)
            force_scan = False
            continue

        try:
            # Load fresh settings strictly after capturing start_gen so any concurrent
            # settings update + invalidation bumps generation past start_gen and blocks
            # publishing a stale-configuration snapshot.
            eff_settings = settings if settings is not None else (load_settings() or {})
            preview = build_cleanup_preview(
                settings=eff_settings,
                scan_inbox=True,
                scan_output=True,
                nas_health_fn=nas_health_fn,
                bypass_nas_cache=bool(force),
            )
            snapshot = {
                "nas_state": preview.get("nas_state", "offline"),
                "nas_message": preview.get("nas_message", ""),
                "cloud_targets_active": list(preview.get("cloud_targets_active") or []),
                "outbox_projects": preview.get("outbox_projects") or [],
                "inbox_projects": preview.get("inbox_projects") or [],
                "updated_at": time.time(),
            }
            done_mono = time.monotonic()
            with _suggest_cache_lock:
                if _suggest_cache_generation == start_gen:
                    _suggest_cache_snapshot = snapshot
                    _suggest_cache_time = done_mono
            break
        finally:
            with _suggest_cache_lock:
                if _suggest_inflight_event is wait_ev:
                    _suggest_inflight_event = None
            wait_ev.set()

    if eff_settings is None:
        eff_settings = load_settings() or {}
    return _filter_suggest_snapshot_live(snapshot, eff_settings)


def extract_verified_safe_rel_paths(preview: dict) -> tuple[set[str], set[str]]:
    safe = {"synced", "junk", "synced_inbox_original", "empty_dir"}
    ok_in, ok_out = set(), set()
    for p in preview.get("inbox_projects", []):
        if not p.get("locked") and p.get("status") in safe:
            ok_in.update(str(f.get("rel_path") or "").replace("\\", "/").strip("/") for f in p.get("files", []))
    for p in preview.get("outbox_projects", []):
        if p.get("kind") == "series":
            for s in p.get("seasons", []):
                if not s.get("locked") and s.get("status") in safe:
                    ok_out.update(str(f.get("rel_path") or "").replace("\\", "/").strip("/") for f in s.get("files", []))
            meta = p.get("show_metadata")
            if isinstance(meta, dict) and not meta.get("locked") and meta.get("status") in safe and meta.get("preselected") is True:
                ok_out.update(str(f.get("rel_path") or "").replace("\\", "/").strip("/") for f in meta.get("files", []))
            if not p.get("seasons") and not meta and not p.get("locked") and p.get("status") in safe:
                ok_out.update(str(f.get("rel_path") or "").replace("\\", "/").strip("/") for f in p.get("files", []))
        elif not p.get("locked") and p.get("status") in safe:
            ok_out.update(str(f.get("rel_path") or "").replace("\\", "/").strip("/") for f in p.get("files", []))
    return ok_in - {""}, ok_out - {""}


def validate_clean_rel_path(base_dir: str, rel_path, is_path_allowed_fn, abspath_fn=os.path.abspath) -> tuple[str, str]:
    if not isinstance(rel_path, str) or not rel_path.strip():
        raise CleanupValidationError("Ungültiger Dateipfad (muss ein nicht-leerer String sein).")
    if "\x00" in rel_path or os.path.isabs(rel_path) or rel_path.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", rel_path):
        raise CleanupValidationError(f"Ungültiger oder absoluter Pfad blockiert: {rel_path}")
    segs = re.split(r"[/\\]", rel_path)
    if any(s in ("", ".", "..") or s.lower() == ".medienwerkzeug-trash" for s in segs):
        raise CleanupValidationError(f"Ungültiges Pfadsegment in '{rel_path}'.")
    if not base_dir:
        raise CleanupValidationError("Basisverzeichnis ist nicht konfiguriert.")
    base_real = os.path.realpath(base_dir)
    curr = base_real
    for seg in segs:
        curr = os.path.join(curr, seg)
        if os.path.islink(curr):
            raise CleanupValidationError(f"Symlink im Bereinigungspfad blockiert: {rel_path}")
    cand = abspath_fn(os.path.join(base_dir, *segs))
    cand_real = os.path.realpath(cand)
    try:
        inside = (cand_real != base_real) and (os.path.commonpath([cand_real, base_real]) == base_real)
    except ValueError:
        inside = False
    if not inside or not is_path_allowed_fn(cand):
        raise CleanupValidationError(f"Pfad liegt außerhalb des erlaubten Verzeichnisses: {rel_path}")
    return "/".join(segs), cand


def cleanup_empty_dirs_safe(
    base_dir: str,
    is_dir_claimed_fn,
    send_to_trash_fn,
    *,
    is_dir_claimed_initial_fn=None,
    is_path_allowed_fn=None,
    is_protected_dir_fn=None,
    abspath_fn=os.path.abspath,
    cleaned_out: list[str] | None = None,
    prefix: str = "",
) -> list[str]:
    cleaned = cleaned_out if cleaned_out is not None else []
    if not base_dir or not os.path.isdir(base_dir) or os.path.islink(base_dir):
        return cleaned
    allow_fn = is_path_allowed_fn if is_path_allowed_fn is not None else (lambda _p: True)
    for root, dirs, _ in os.walk(base_dir, topdown=False, followlinks=False):
        if ".medienwerkzeug-trash" in [p.lower() for p in root.split(os.sep)]:
            continue
        for dirname in sorted(dirs):
            if is_ignorable_os_dir(dirname):
                continue
            dp = os.path.join(root, dirname)
            if os.path.islink(dp) or not os.path.isdir(dp):
                continue
            rel_d = os.path.relpath(dp, base_dir).replace("\\", "/")
            if is_protected_dir_fn is not None and is_protected_dir_fn(rel_d):
                continue
            try:
                entries = os.listdir(dp)
            except OSError:
                continue
            if not all(
                not os.path.islink(os.path.join(dp, e))
                and os.path.isfile(os.path.join(dp, e))
                and is_ignorable_os_file(e)
                for e in entries
            ):
                continue
            if is_dir_claimed_fn(rel_d):
                if is_dir_claimed_initial_fn is not None and is_dir_claimed_initial_fn(rel_d):
                    continue
                label = f"{prefix}/{rel_d}" if prefix else rel_d
                raise CleanupClaimConflictError(
                    f"Bereinigung abgebrochen: Ein neuer Job sperrt Ordner {label}."
                )
            _, safe_dp = validate_clean_rel_path(base_dir, rel_d, allow_fn, abspath_fn=abspath_fn)
            try:
                send_to_trash_fn(safe_dp, force=False)
                cleaned.append(f"{prefix}/{rel_d}" if prefix else rel_d)
            except Exception as exc:
                log_message(f"⚠️ Leerer Ordner konnte nicht in Quarantäne verschoben werden: {safe_dp} ({exc})")
    return cleaned


def execute_paths_clean_request(settings, inbox_files, output_files, require_synced, exists_fn, abspath_fn, is_path_allowed_fn, send_to_trash_fn) -> tuple[dict, int]:
    """Executes Phase A (pre-check), Phase B (TOCTOU-safe trash with force=False), Phase C (empty dirs)."""
    if not isinstance(inbox_files, list) or not isinstance(output_files, list):
        return {"error": "inbox_files und output_files müssen Listen sein."}, 400
    inbox_dir, outbox_dir = settings.get("inbox_dir") or "", settings.get("outbox_dir") or ""
    val_in, val_out = [], []
    try:
        for files, base_dir, bucket in ((inbox_files, inbox_dir, val_in), (output_files, outbox_dir, val_out)):
            if files and (not base_dir or not exists_fn(base_dir)):
                raise CleanupValidationError("Basisverzeichnis ist nicht konfiguriert oder existiert nicht.")
            for raw_f in files:
                bucket.append((raw_f, *validate_clean_rel_path(base_dir, raw_f, is_path_allowed_fn, abspath_fn=abspath_fn)))
    except CleanupValidationError as err:
        return {"error": str(err)}, 400

    cats = _build_category_entries(settings)
    for raw_f, posix_rel, _ in val_out:
        if _is_category_or_strict_prefix(posix_rel, cats):
            return {"error": f"Kategorie-Stammordner darf nicht bereinigt werden: output/{raw_f}"}, 400
    initial_scopes = _get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=settings)
    for raw_f, posix_rel, _ in val_in:
        if is_inbox_rel_claimed(posix_rel, initial_scopes):
            return {"error": f"Bereinigung blockiert: Pfad wird aktuell von einem aktiven Job verwendet (inbox/{raw_f})."}, 409
    for raw_f, posix_rel, _ in val_out:
        if is_outbox_rel_claimed(posix_rel, initial_scopes, category_entries=cats):
            return {"error": f"Bereinigung blockiert: Pfad wird aktuell von einem aktiven Job verwendet (output/{raw_f})."}, 409

    if require_synced and (val_in or val_out):
        fresh = build_cleanup_preview(settings=settings, scan_inbox=bool(val_in), scan_output=bool(val_out), bypass_nas_cache=True)
        ok_in, ok_out = extract_verified_safe_rel_paths(fresh)
        for prefix, items, allowed in (("inbox", val_in, ok_in), ("output", val_out, ok_out)):
            for raw_f, posix_rel, _ in items:
                if posix_rel not in allowed:
                    return {"error": f"Bereinigung blockiert: Datei ist nicht als synchronisiert oder Junk bestätigt ({prefix}/{raw_f})."}, 409

    deleted_files, deleted_dirs = [], []
    moved_in_rels, moved_out_rels = [], []
    try:
        for prefix, base_dir, items, is_claimed, moved_bucket in (
            ("inbox", inbox_dir, val_in, lambda r, s: is_inbox_rel_claimed(r, s), moved_in_rels),
            ("output", outbox_dir, val_out, lambda r, s: is_outbox_rel_claimed(r, s, category_entries=cats), moved_out_rels),
        ):
            for raw_f, posix_rel, _ in items:
                if is_claimed(posix_rel, _get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=settings)):
                    return {"error": f"Bereinigung abgebrochen: Ein neuer Job sperrt {prefix}/{raw_f}.", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 409
                try:
                    _, path_f = validate_clean_rel_path(base_dir, raw_f, is_path_allowed_fn, abspath_fn=abspath_fn)
                except CleanupValidationError as err:
                    return {"error": str(err), "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 400
                if exists_fn(path_f):
                    if os.path.isdir(path_f) and not os.path.islink(path_f):
                        ok_empty, _ = _inspect_empty_or_os_only_dir(path_f)
                        if not ok_empty:
                            return {
                                "error": f"Bereinigung abgebrochen: Ordner ist nicht mehr leer ({prefix}/{raw_f}).",
                                "deleted_files": deleted_files,
                                "deleted_dirs": deleted_dirs,
                            }, 409
                        try:
                            send_to_trash_fn(path_f, force=False)
                            deleted_dirs.append(f"{prefix}/{raw_f}")
                        except Exception as exc:
                            return {"error": f"Quarantäne-Fehler bei {prefix}/{raw_f}: {exc}", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 500
                    else:
                        try:
                            send_to_trash_fn(path_f, force=False)
                            deleted_files.append(f"{prefix}/{raw_f}")
                            moved_bucket.append(posix_rel)
                        except Exception as exc:
                            return {"error": f"Quarantäne-Fehler bei {prefix}/{raw_f}: {exc}", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 500
    finally:
        if moved_in_rels or moved_out_rels:
            try:
                prune_sync_ledger_paths(inbox_rel_paths=moved_in_rels, outbox_rel_paths=moved_out_rels)
            except Exception as exc:
                log_message(f"⚠️ Sync-Ledger konnte nach Bereinigung nicht bereinigt werden: {exc}")

    try:
        out_protected_fn = lambda d: _is_category_or_strict_prefix(d, cats)
        for prefix, base_dir, claim_fn, initial_claim_fn, prot_fn in (
            (
                "inbox",
                inbox_dir,
                lambda d: is_inbox_rel_claimed(d, _get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=settings)),
                lambda d: is_inbox_rel_claimed(d, initial_scopes),
                None,
            ),
            (
                "output",
                outbox_dir,
                lambda d: is_outbox_rel_claimed(d, _get_claimed_cleanup_scopes_for_cleanup(inbox_dir, outbox_dir, settings=settings), category_entries=cats),
                lambda d: is_outbox_rel_claimed(d, initial_scopes, category_entries=cats),
                out_protected_fn,
            ),
        ):
            if base_dir and exists_fn(base_dir):
                cleanup_empty_dirs_safe(
                    base_dir,
                    claim_fn,
                    send_to_trash_fn,
                    is_dir_claimed_initial_fn=initial_claim_fn,
                    is_path_allowed_fn=is_path_allowed_fn,
                    is_protected_dir_fn=prot_fn,
                    abspath_fn=abspath_fn,
                    cleaned_out=deleted_dirs,
                    prefix=prefix,
                )
    except CleanupClaimConflictError as err:
        return {"error": str(err), "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 409
    except CleanupValidationError as err:
        return {"error": str(err), "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 400

    return {"status": "ok", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 200
