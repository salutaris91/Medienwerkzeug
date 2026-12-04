import os
import re
import threading
import time

from gui.core.helpers import (
    GROUP_VIDEO_EXTENSIONS,
    find_sample_video_files,
    get_category_media_type,
    is_season_folder_name,
    log_message,
    normalize_series_name,
)
from gui.core.jobs import get_claimed_cleanup_scopes, get_failed_cleanup_scopes
from gui.core.transfers import check_nas_connection_details, resolve_target_destination
from gui.core.utils import get_runtime_capabilities, load_settings


class CleanupValidationError(Exception):
    """Raised on unsafe or invalid cleanup paths (HTTP 400)."""


class CleanupClaimConflictError(Exception):
    """Raised when an active job claims a cleanup target during execution (HTTP 409)."""


_IGNORABLE_OS_FILES = frozenset({".ds_store", "thumbs.db", "desktop.ini"})
_IGNORABLE_OS_DIRS = frozenset({"@eadir", ".@__thumb", ".medienwerkzeug-trash"})
_INBOX_LOOSE_JUNK_EXTS = (".txt", ".url", ".sfv", ".db", ".ds_store")
_RSYNC_TEMP_RE = re.compile(r"^\.(?!_).+\.[A-Za-z0-9]{6}$")
_SERIES_META_PREFIXES = ("tvshow.nfo", "poster.", "fanart.", "folder.", "backdrop.", "logo.", "clearlogo.", "banner.")
_MTIME_TOLERANCE_SECONDS = 2.0
_NAS_HEALTH_TTL_S = 3.0
_nas_health_lock = threading.Lock()
_nas_health_cache: dict = {}


def clear_cleanup_caches() -> None:
    with _nas_health_lock:
        _nas_health_cache.clear()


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


def _natural_sort_key(text: str):
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r"(\d+)", text or "")]


def _get_storage_targets_partition(settings: dict) -> tuple[list[dict], list[str]]:
    targets = settings.get("storage_targets")
    active_nas, active_cloud = [], []
    if isinstance(targets, list) and targets:
        for target in targets:
            if not isinstance(target, dict) or target.get("enabled", True) is False:
                continue
            t_id = str(target.get("id") or "").strip()
            t_type = str(target.get("type") or "").strip().lower()
            if t_type == "nas" or t_id == "nas":
                root_path = target.get("root_path") or (settings.get("nas_root", "") if t_id == "nas" else "")
                if root_path:
                    active_nas.append({**target, "root_path": root_path})
            else:
                active_cloud.append(t_id or t_type or "cloud")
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


def is_inbox_rel_claimed(rel_path: str, scopes: dict) -> bool:
    if not scopes:
        return False
    if scopes.get("inbox_lock_all"):
        return True
    norm = rel_path.replace("\\", "/").strip("/")
    return bool(norm) and norm.split("/")[0].lower() in scopes.get("inbox_top_names_lower", set())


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
    norm = rel_posix.replace("\\", "/").strip("/")
    if cat_entry is not None:
        sub = cat_entry["cat_sub"]
        rest = "" if norm.lower() == sub.lower() else (norm[len(sub) + 1:] if norm.lower().startswith(sub.lower() + "/") else norm)
        dest_cat = resolve_target_destination(target, cat_entry["nas_sub_raw"], "tv" if media_type == "series" else "movie")
        return os.path.join(dest_cat, *rest.split("/")) if rest else dest_cat
    root_path = target.get("root_path", "")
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
                "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "is_video": is_video_file(fname),
            })
    return records, has_sym, has_tmp


def _verify_outbox_unit(unit_rel_dir, records, has_sym, has_tmp, cat_entry, media_type, nas_state,
                        active_nas, active_cloud, locked, failed, is_show_meta=False, known_meta=None,
                        is_loose_file=False) -> tuple[str, bool]:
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
        for rec in records:
            nas_fp = _resolve_nas_path(target, cat_entry, rec["rel_path"], media_type)
            if os.path.islink(nas_fp) or not os.path.isfile(nas_fp):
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
                is_known = not is_show_meta or (known_meta and fname_low in known_meta) or any(fname_low.startswith(p) for p in _SERIES_META_PREFIXES)
                if is_known:
                    any_incomplete = True
                else:
                    any_missing = True

    if any_incomplete:
        return "incomplete", False
    if any_missing:
        return ("local_only" if (is_show_meta or not any_found) else "incomplete"), False
    return ("nas_only_cloud_unverified", False) if active_cloud else ("synced", True)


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


def _scan_outbox_projects(outbox_dir, settings, nas_state, active_nas, active_cloud, claimed, failed, cats) -> list[dict]:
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
                rec = {"rel_path": e_rel, "display_name": entry, "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "is_video": is_video_file(entry)}
                locked = is_outbox_rel_claimed(e_rel, claimed, category_entries=cats)
                err = is_outbox_rel_claimed(e_rel, failed, category_entries=cats)
                status, pre = _verify_outbox_unit(rel_dir, [rec], False, _dir_has_temp_files(abs_dir), cur_cat, (cur_cat.get("media_type") if cur_cat else None) or "movie", nas_state, active_nas, active_cloud, locked, err, is_loose_file=True)
                projects.append({"project_id": f"outbox:{e_rel}", "kind": "loose_file", "category": cur_cat["display_name"] if cur_cat else "", "title": entry, "rel_path": e_rel, "size_bytes": rec["size_bytes"], "status": status, "locked": locked, "preselected": pre, "files": _ser_files([rec], pre), "seasons": [], "show_metadata": None})

    def _build_project(proj_rel, proj_abs, title, cat_entry):
        cat_label = cat_entry["display_name"] if cat_entry else ""
        if not _is_series_dir(proj_abs, cat_entry):
            recs, sym, tmp = _collect_subtree_files(outbox_dir, proj_rel)
            if not recs and not tmp and not sym:
                return None
            locked = is_outbox_rel_claimed(proj_rel, claimed, category_entries=cats)
            err = is_outbox_rel_claimed(proj_rel, failed, category_entries=cats)
            status, pre = _verify_outbox_unit(proj_rel, recs, sym, tmp, cat_entry, "movie", nas_state, active_nas, active_cloud, locked, err)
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
                s_st, s_pre = _verify_outbox_unit(c_rel, recs, sym, tmp, cat_entry, "series", nas_state, active_nas, active_cloud, s_lck, s_err)
                seasons.append({"season_id": f"outbox:{c_rel}", "title": child, "rel_path": c_rel, "episode_count": sum(1 for r in recs if r["is_video"]), "size_bytes": sum(r["size_bytes"] for r in recs), "status": s_st, "locked": s_lck, "preselected": s_pre, "files": _ser_files(recs, s_pre)})
            elif os.path.isfile(c_abs) and not is_ignorable_os_file(child):
                if is_temp_or_partial_file(child):
                    meta_tmp = True
                else:
                    try:
                        st = os.stat(c_abs)
                        meta_recs.append({"rel_path": c_rel, "display_name": child, "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "is_video": is_video_file(child)})
                    except OSError:
                        meta_tmp = True

        if not seasons and not meta_recs and not meta_tmp and not meta_sym:
            return None
        locked_any = s_whole_locked or any(s["locked"] for s in seasons)
        show_meta = None
        if meta_recs or meta_tmp:
            m_st, m_ok = _verify_outbox_unit(proj_rel, meta_recs, meta_sym, meta_tmp, cat_entry, "series", nas_state, active_nas, active_cloud, locked_any, s_whole_err, is_show_meta=True, known_meta=known_meta)
            m_pre = bool(m_ok and m_st == "synced" and not locked_any and all(s["status"] == "synced" and not s["locked"] for s in seasons))
            show_meta = {"size_bytes": sum(r["size_bytes"] for r in meta_recs), "status": m_st, "locked": locked_any, "preselected": m_pre, "files": _ser_files(meta_recs, m_pre)}

        sts = [s["status"] for s in seasons] + ([show_meta["status"]] if show_meta else [])
        if s_whole_locked or any(x == "in_progress" for x in sts):
            series_st = "in_progress"
        elif nas_state != "connected":
            series_st = "unverified_offline"
        elif sts and all(x == "synced" for x in sts):
            series_st = "synced"
        elif sts and all(x == "nas_only_cloud_unverified" for x in sts):
            series_st = "nas_only_cloud_unverified"
        elif any(x == "incomplete" for x in sts) or (any(x == "synced" for x in sts) and any(x != "synced" for x in sts)):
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


def _scan_inbox_projects(inbox_dir: str, claimed_scopes: dict) -> list[dict]:
    if not inbox_dir or not os.path.isdir(inbox_dir):
        return []
    projects = []
    try:
        entries = sorted(os.listdir(inbox_dir), key=_natural_sort_key)
    except OSError:
        return []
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
                # Folder containing solely ignorable OS files (e.g. .DS_Store)
                for root, dirs, files in os.walk(e_abs, followlinks=False):
                    dirs[:] = [d for d in dirs if not is_ignorable_os_dir(d) and not os.path.islink(os.path.join(root, d))]
                    for fn in sorted(files):
                        fp = os.path.join(root, fn)
                        if os.path.islink(fp):
                            sym = True
                        elif is_ignorable_os_file(fn):
                            try:
                                st = os.stat(fp)
                                recs.append({"rel_path": os.path.relpath(fp, inbox_dir).replace("\\", "/"), "display_name": os.path.relpath(fp, e_abs).replace("\\", "/"), "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "is_video": False})
                            except OSError:
                                pass
            if not recs:
                continue
            if locked:
                status, pre = "in_progress", False
            else:
                vids = [(r["display_name"], r["size_bytes"]) for r in recs if r["is_video"]]
                samples = find_sample_video_files(vids, relative_to_project=True)
                has_main = any(p not in samples for p, _ in vids)
                status, pre = ("junk", True) if (not has_main and not sym and not tmp) else ("unprocessed", False)
            projects.append({"project_id": f"inbox:{entry}", "kind": "inbox_folder", "group": status, "title": entry, "rel_path": entry, "size_bytes": sum(r["size_bytes"] for r in recs), "status": status, "locked": locked, "preselected": pre, "files": _ser_files(recs, pre)})
        elif os.path.isfile(e_abs):
            try:
                st = os.stat(e_abs)
            except OSError:
                continue
            is_vid = is_video_file(entry)
            rec = {"rel_path": entry, "display_name": entry, "size_bytes": int(st.st_size), "mtime": float(st.st_mtime), "is_video": is_vid}
            if locked:
                status, pre = "in_progress", False
            elif is_temp_or_partial_file(entry):
                status, pre = "unprocessed", False
            elif is_vid:
                status, pre = ("junk", True) if "sample" in entry.lower() else ("unprocessed", False)
            elif entry.lower().endswith(_INBOX_LOOSE_JUNK_EXTS) or is_ignorable_os_file(entry):
                status, pre = "junk", True
            else:
                status, pre = "unprocessed", False
            projects.append({"project_id": f"inbox:{entry}", "kind": "loose_file", "group": status, "title": entry, "rel_path": entry, "size_bytes": rec["size_bytes"], "status": status, "locked": locked, "preselected": pre, "files": _ser_files([rec], pre)})
    return projects


def _compute_preview_summary(outbox_projects: list[dict], inbox_projects: list[dict]) -> dict:
    pre_files, pre_bytes = 0, 0
    out_pre = sum(1 for p in outbox_projects if p.get("preselected"))
    in_pre = sum(1 for p in inbox_projects if p.get("preselected"))
    for p in outbox_projects:
        units = (p.get("seasons", []) + ([p["show_metadata"]] if isinstance(p.get("show_metadata"), dict) else [])) if p.get("kind") == "series" else [p]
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
    claimed = get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)
    failed = get_failed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)
    cats = _build_category_entries(settings)
    out_projs = _scan_outbox_projects(outbox_dir, settings, nas_state, active_nas, active_cloud, claimed, failed, cats) if scan_output else []
    in_projs = _scan_inbox_projects(inbox_dir, claimed) if scan_inbox else []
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


def extract_verified_safe_rel_paths(preview: dict) -> tuple[set[str], set[str]]:
    safe = {"synced", "junk", "synced_inbox_original"}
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
    initial_scopes = get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)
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
    for prefix, base_dir, items, is_claimed in (
        ("inbox", inbox_dir, val_in, lambda r, s: is_inbox_rel_claimed(r, s)),
        ("output", outbox_dir, val_out, lambda r, s: is_outbox_rel_claimed(r, s, category_entries=cats)),
    ):
        for raw_f, posix_rel, _ in items:
            if is_claimed(posix_rel, get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)):
                return {"error": f"Bereinigung abgebrochen: Ein neuer Job sperrt {prefix}/{raw_f}.", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 409
            try:
                _, path_f = validate_clean_rel_path(base_dir, raw_f, is_path_allowed_fn, abspath_fn=abspath_fn)
            except CleanupValidationError as err:
                return {"error": str(err), "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 400
            if exists_fn(path_f):
                try:
                    send_to_trash_fn(path_f, force=False)
                    deleted_files.append(f"{prefix}/{raw_f}")
                except Exception as exc:
                    return {"error": f"Quarantäne-Fehler bei {prefix}/{raw_f}: {exc}", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 500

    try:
        for prefix, base_dir, claim_fn, initial_claim_fn in (
            (
                "inbox",
                inbox_dir,
                lambda d: is_inbox_rel_claimed(d, get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings)),
                lambda d: is_inbox_rel_claimed(d, initial_scopes),
            ),
            (
                "output",
                outbox_dir,
                lambda d: is_outbox_rel_claimed(d, get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=settings), category_entries=cats),
                lambda d: is_outbox_rel_claimed(d, initial_scopes, category_entries=cats),
            ),
        ):
            if base_dir and exists_fn(base_dir):
                cleanup_empty_dirs_safe(
                    base_dir,
                    claim_fn,
                    send_to_trash_fn,
                    is_dir_claimed_initial_fn=initial_claim_fn,
                    is_path_allowed_fn=is_path_allowed_fn,
                    abspath_fn=abspath_fn,
                    cleaned_out=deleted_dirs,
                    prefix=prefix,
                )
    except CleanupClaimConflictError as err:
        return {"error": str(err), "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 409
    except CleanupValidationError as err:
        return {"error": str(err), "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 400

    return {"status": "ok", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}, 200
