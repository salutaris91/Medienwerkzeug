"""Emby media-server connector, single two-way reconciler & background sync (ROADMAP #113/#117/#118)."""

from __future__ import annotations

import base64, contextlib, os, re, threading
import xml.etree.ElementTree as ET

from gui.core.collection_artwork import MAX_COLLECTION_ARTWORK_BYTES, compute_collection_artwork_sha256, delete_collection_artwork_file, process_and_save_artwork_bytes, read_collection_artwork_bytes, sha256_bytes
from gui.core.collections import CollectionNotFoundError, CollectionValidationError, TMDB_COLLECTION_ID_RE, _collections_lock, _is_under_outbox, _utc_now_iso, create_collection, delete_collection, get_collection, get_profile_operation_lock, list_collections, patch_nfo_collection_membership, update_collection, update_collection_sync_metadata, validate_collection_id
from gui.core.emby_client import EmbyAuthError, EmbyClient, EmbyConflictError, EmbyConnectionError, EmbyError, EmbyNotFoundError, EmbyValidationError, sanitize_emby_text
from gui.core.emby_pending import PendingStoreError, add_delete_tombstone, clear_pending_for_profile, has_delete_tombstone, list_delete_tombstones, remove_delete_tombstone, update_delete_tombstone_attempt
from gui.core.helpers import log_message
from gui.core.persistence import load_env_keys, load_settings, normalize_quick_tags

_EMBY_DTO_LIST_FIELDS = ("Genres", "Tags", "TagItems", "LockedFields", "Studios", "People")
_EMBY_TAG_ITEM_FIELDS = "Path,ProviderIds,ProductionYear,Tags,TagItems,OfficialRating,Genres"
_EMBY_TAG_CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")
_UNSANITIZABLE_EMBY_ERROR = "Emby-Vorgang fehlgeschlagen (Details aus Sicherheitsgründen unterdrückt)."

# Fixed lock hierarchy: _reconcile_all_lock -> profile_op_lock(pid) -> _collections_lock -> _pending_lock.
_reconcile_all_lock = threading.Lock()
_bg_sync_lock = threading.Lock()
_bg_sync_timer: threading.Timer | None = None
_bg_sync_gen = 0
_BG_SYNC_MAX_RETRIES = 4


def _norm_slash(path: str) -> str:
    clean = str(path or "").strip().replace("\\", "/")
    while "//" in clean:
        clean = clean.replace("//", "/")
    return clean.rstrip("/") if len(clean) > 1 else clean


def _path_stem(path: str) -> str:
    norm = _norm_slash(path)
    return os.path.splitext(os.path.basename(norm))[0].casefold() if norm else ""


def _canonical_path(path: str) -> str:
    return os.path.realpath(os.path.expanduser(path)) if path else ""


def _nas_items(profile: dict) -> list[dict]:
    return [
        it for it in (profile.get("items") or [])
        if it.get("nfo_path") and not _is_under_outbox(it["nfo_path"])
    ]


def _canonical_nas_paths(profile: dict) -> list[str]:
    return sorted({_canonical_path(it["nfo_path"]) for it in _nas_items(profile)})


def map_path_prefix(path: str, source_prefix: str, target_prefix: str) -> str:
    """Translate ``path`` from ``source_prefix`` to ``target_prefix`` on clean segment boundaries."""
    norm, src, dst = _norm_slash(path), _norm_slash(source_prefix), _norm_slash(target_prefix)
    if not norm or not src or not dst:
        return norm
    if norm == src:
        return dst
    return (dst + norm[len(src):]) if norm.startswith(src + "/") else norm


def _resolve_primary_nas_root(settings: dict) -> tuple[str, str]:
    """Return ``(normalized_local_root, nas_target_id)`` from storage_targets or nas_root fallback."""
    targets = settings.get("storage_targets")
    if isinstance(targets, list):
        nas_by_id = nas_by_type = None
        for target in targets:
            if not isinstance(target, dict) or target.get("enabled") is False:
                continue
            raw_root = str(target.get("root_path") or target.get("path") or "").strip()
            if not raw_root:
                continue
            t_id, t_type = str(target.get("id") or "").strip(), str(target.get("type") or "").strip().lower()
            if t_id.lower() == "nas" and nas_by_id is None:
                nas_by_id = (_norm_slash(raw_root), t_id)
            elif t_type == "nas" and nas_by_type is None:
                nas_by_type = (_norm_slash(raw_root), t_id)
        if nas_by_id is not None:
            return nas_by_id
        if nas_by_type is not None:
            return nas_by_type
    return _norm_slash(settings.get("nas_root") or ""), "nas"


def detect_emby_path_mapping(settings: dict, emby_locations: list[str]) -> dict:
    """Deterministically detect local->Emby root prefix mapping via leading category sub-prefixes."""
    empty = {"status": "no_match", "local_prefix": "", "remote_prefix": "", "examples": [], "candidates": [], "unmatched_categories": []}
    if not isinstance(settings, dict) or not isinstance(emby_locations, list):
        return dict(empty)
    local_root, nas_target_id = _resolve_primary_nas_root(settings)
    if not local_root or local_root == "/":
        return dict(empty)

    clean_locs, seen_locs = [], set()
    for raw_loc in emby_locations:
        if not isinstance(raw_loc, str):
            continue
        loc = _norm_slash(raw_loc)
        if loc and loc != "/" and loc.casefold() not in seen_locs:
            seen_locs.add(loc.casefold())
            clean_locs.append(loc)
    if not clean_locs:
        return dict(empty)

    active_categories: list[tuple[str, str, list[str]]] = []
    for cat in settings.get("sync_categories") or []:
        if not isinstance(cat, dict) or cat.get("enabled") is False:
            continue
        cat_targets = cat.get("targets") if isinstance(cat.get("targets"), dict) else {}
        raw_sub = cat_targets.get(nas_target_id) or cat_targets.get("nas") or cat.get("nas_sub") or ""
        sub_norm = _norm_slash(str(raw_sub)).strip("/")
        sub_segs = [seg for seg in sub_norm.split("/") if seg and seg != "."]
        if not sub_segs or ".." in sub_segs:
            continue
        active_categories.append((str(cat.get("name") or sub_norm).strip() or sub_norm, "/".join(sub_segs), sub_segs))
    if not active_categories:
        return dict(empty)

    by_remote_cf: dict[str, str] = {}
    examples_by_remote: dict[str, list[dict[str, str]]] = {}
    seen_ex_by_remote: dict[str, set[tuple[str, str]]] = {}
    for cat_name, _sub_norm, sub_segs in active_categories:
        sub_segs_cf = [s.casefold() for s in sub_segs]
        for loc in clean_locs:
            is_abs_posix = loc.startswith("/")
            loc_parts = [p for p in loc.split("/") if p]
            loc_parts_cf = [p.casefold() for p in loc_parts]
            for prefix_len in range(len(sub_segs), 0, -1):
                if len(loc_parts) <= prefix_len or loc_parts_cf[-prefix_len:] != sub_segs_cf[:prefix_len]:
                    continue
                rem_parts = loc_parts[:-prefix_len]
                rem_prefix = _norm_slash(("/" + "/".join(rem_parts)) if is_abs_posix else "/".join(rem_parts))
                if not rem_prefix or rem_prefix == "/":
                    continue
                rem_cf = rem_prefix.casefold()
                by_remote_cf.setdefault(rem_cf, rem_prefix)
                local_ex = f"{local_root}/{'/'.join(sub_segs[:prefix_len])}"
                ex_key = (local_ex.casefold(), loc.casefold())
                if ex_key not in seen_ex_by_remote.setdefault(rem_cf, set()):
                    seen_ex_by_remote[rem_cf].add(ex_key)
                    examples_by_remote.setdefault(rem_cf, []).append({"category": cat_name, "local_path": local_ex, "emby_path": loc})
                break

    if not by_remote_cf:
        return dict(empty)
    if len(by_remote_cf) > 1:
        return {
            **empty,
            "status": "ambiguous",
            "candidates": [{"local_prefix": local_root, "remote_prefix": rp, "examples": examples_by_remote.get(rcf, [])[:3]} for rcf, rp in by_remote_cf.items()],
        }

    rem_cf, remote_prefix = next(iter(by_remote_cf.items()))
    is_identical = local_root.casefold() == rem_cf
    mapped_base = local_root if is_identical else remote_prefix
    clean_locs_cf = [loc.casefold() for loc in clean_locs]
    unmatched: list[str] = []
    for cat_name, sub_norm, _ in active_categories:
        mapped_cat_cf = _norm_slash(f"{mapped_base}/{sub_norm}").casefold()
        if not any(mapped_cat_cf == lcf or mapped_cat_cf.startswith(lcf + "/") for lcf in clean_locs_cf) and cat_name not in unmatched:
            unmatched.append(cat_name)

    all_examples = examples_by_remote.get(rem_cf, [])
    picked, seen_cats = [], set()
    for ex in all_examples:
        if ex["category"] not in seen_cats:
            seen_cats.add(ex["category"])
            picked.append(ex)
            if len(picked) >= 3:
                break
    for ex in all_examples:
        if len(picked) >= 3:
            break
        if ex not in picked:
            picked.append(ex)

    if is_identical:
        return {"status": "identical", "local_prefix": "", "remote_prefix": "", "examples": picked, "candidates": [], "unmatched_categories": unmatched}
    return {"status": "detected", "local_prefix": local_root, "remote_prefix": remote_prefix, "examples": picked, "candidates": [], "unmatched_categories": unmatched}


def _norm_pids(raw_pids) -> dict[str, str]:
    if not isinstance(raw_pids, dict):
        return {}
    out: dict[str, str] = {}
    for k, v in raw_pids.items():
        key, val = str(k or "").strip().lower(), str(v or "").strip()
        if key in ("tmdb", "tvdb", "imdb") and val:
            out[key] = val.lower() if key == "imdb" else val
    return out


def _extract_nfo_match_hints(nfo_path: str) -> dict:
    """Read root tag, title, year, and provider IDs (tmdb/tvdb/imdb) from a local NFO file."""
    hints = {"root_tag": "", "title": "", "year": "", "provider_ids": {}}
    if not nfo_path or os.path.islink(nfo_path) or not os.path.isfile(nfo_path):
        return hints
    try:
        root = ET.parse(nfo_path).getroot()
    except Exception:
        return hints
    hints["root_tag"] = str(root.tag or "").split("}")[-1].strip().lower()
    if (t := root.find("title")) is not None and t.text:
        hints["title"] = t.text.strip()
    if (y := root.find("year")) is not None and y.text:
        hints["year"] = y.text.strip()[:4]
    pids: dict[str, str] = {}
    for uid in root.findall("uniqueid"):
        ptype, val = str(uid.attrib.get("type") or "").strip().lower(), (uid.text or "").strip()
        if ptype in ("tmdb", "tvdb", "imdb") and val:
            pids[ptype] = val
    for tag, key in (("tmdbid", "tmdb"), ("tvdbid", "tvdb"), ("imdbid", "imdb")):
        el = root.find(tag)
        if el is not None and el.text and el.text.strip() and key not in pids:
            pids[key] = el.text.strip()
    if (el := root.find("id")) is not None and el.text and el.text.strip().lower().startswith("tt"):
        pids.setdefault("imdb", el.text.strip())
    hints["provider_ids"] = _norm_pids(pids)
    return hints


def _boxset_tmdb_id(boxset: dict) -> str | None:
    tid = _norm_pids(boxset.get("ProviderIds")).get("tmdb")
    return tid if tid and TMDB_COLLECTION_ID_RE.fullmatch(tid) else None


def _merge_disk_items(
    disk_items: list[dict], start_paths: set[str], emby_added: list[dict], *, removed_paths: set[str] | None = None
) -> tuple[list[dict], list[str]]:
    """Merge Emby additions with fresh disk items, preserving ``doku``, Outbox & concurrent additions."""
    rem = removed_paths or set()
    merged: list[dict] = []
    by_path: dict[str, dict] = {}
    concurrent_nas_added: list[str] = []
    for item in disk_items:
        canon = _canonical_path(item.get("nfo_path") or "")
        if not canon or canon in rem:
            continue
        if canon not in by_path:
            entry = dict(item, nfo_path=canon)
            by_path[canon] = entry
            merged.append(entry)
            if canon not in start_paths and not _is_under_outbox(canon):
                concurrent_nas_added.append(canon)
    for item in emby_added:
        canon = _canonical_path(item.get("nfo_path") or "")
        if not canon or canon in rem or canon in by_path:
            continue
        entry = {"nfo_path": canon, "media_type": item.get("media_type") or "movie", "title": item.get("title") or ""}
        by_path[canon] = entry
        merged.append(entry)
    return merged, concurrent_nas_added


def _validate_emby_item_id(emby_id, label: str = "Emby-Item-ID") -> str:
    clean = str(emby_id or "").strip()
    if not clean or _EMBY_TAG_CTRL_RE.search(clean) or any(ch in clean for ch in ("/", "\\", "?", "#", " ", "..")):
        raise EmbyValidationError(f"Ungültige {label}.")
    return clean

def _normalize_emby_tags_input(tags) -> list[str]:
    if not isinstance(tags, (list, tuple, set)):
        raise EmbyValidationError("Tags müssen als Liste übergeben werden.")
    try:
        return normalize_quick_tags(list(tags), strict=True)
    except ValueError as exc:
        raise EmbyValidationError(str(exc)) from exc

def _extract_emby_tag_items(dto: dict, *, include_tags_fallback: bool = False) -> list[str]:
    raw_items = dto.get("TagItems") if isinstance(dto, dict) else None
    candidates = [item.get("Name") for item in raw_items if isinstance(item, dict)] if isinstance(raw_items, list) else []
    if include_tags_fallback and isinstance(dto, dict) and isinstance(dto.get("Tags"), list):
        candidates.extend(dto["Tags"])
    return normalize_quick_tags([val for val in candidates if isinstance(val, str)], strict=False)


class NullMediaServerConnector:
    """No-op connector when Emby is disabled or another unimplemented server is selected."""

    def __init__(self, connector_id: str = "none", reason: str = "Emby-Anbindung ist deaktiviert."):
        self.connector_id, self.reason = connector_id, reason

    def health_check(self) -> dict: return {"ok": False, "connector_id": self.connector_id, "error": self.reason, "locations": []}
    def sync_collection(self, collection: dict) -> dict: return {"ok": False, "skipped": True, "reason": self.reason}
    def delete_collection(self, collection: dict) -> dict: return {"ok": False, "skipped": True, "reason": self.reason}
    def push_artwork(self, collection: dict, artwork_type: str, jpeg_bytes: bytes) -> dict: return {"ok": False, "skipped": True, "reason": self.reason}
    def resolve_item(self, local_path: str) -> str | None: return None
    def fetch_library_items_with_tags(self) -> list[dict]: return []
    def fetch_boxset_members_with_tags(self, boxset_id: str) -> list[dict]: return []
    def fetch_existing_tags(self) -> list[str]: return []
    def get_item_tags(self, emby_id: str) -> list[str]: return []
    def add_item_tags(self, emby_id: str, tags: list[str]) -> dict: return {"ok": False, "skipped": True, "verified": False, "reason": self.reason, "error": self.reason}
    def remove_item_tags(self, emby_id: str, tags: list[str]) -> dict: return self.add_item_tags(emby_id, tags)


class EmbyConnector:
    """Emby REST connector implementing ``CollectionMediaServerConnector`` with a single two-way reconciler."""

    connector_id = "emby"

    def __init__(
        self, base_url: str, api_key: str, *, allow_self_signed: bool = False,
        local_path_prefix: str = "", remote_path_prefix: str = "", client: EmbyClient | None = None,
    ):
        self.client = client or EmbyClient(base_url, api_key, allow_self_signed=allow_self_signed)
        self.api_key = self.client.api_key
        self.local_path_prefix = str(local_path_prefix or "").strip()
        self.remote_path_prefix = str(remote_path_prefix or "").strip()
        self._admin_user_id: str | None = None

    def _safe(self, val) -> str:
        return sanitize_emby_text(str(val or ""), self.api_key).strip()

    def _default_hint(self) -> str:
        return f"Emby · {self.client.url_info['host']}"

    def map_local_to_emby_path(self, local_path: str) -> str:
        return map_path_prefix(local_path, self.local_path_prefix, self.remote_path_prefix)

    def map_emby_to_local_path(self, emby_path: str) -> str:
        return map_path_prefix(emby_path, self.remote_path_prefix, self.local_path_prefix)

    def _fetch_server_info(self) -> tuple[str, str, str, str]:
        info = self.client.request_json("GET", "/emby/System/Info")
        if not isinstance(info, dict):
            raise EmbyConnectionError("Ungültige Server-Info-Antwort vom Emby-Server.")
        server_name, version, server_id = self._safe(info.get("ServerName")), self._safe(info.get("Version")), self._safe(info.get("Id"))
        hint = " · ".join(p for p in (f"Emby {version}" if version else "Emby", server_name) if p)
        return server_name, version, server_id, hint

    def health_check(self) -> dict:
        server_name, version, server_id, hint = self._fetch_server_info()
        locations, seen, locations_error = [], set(), None
        try:
            vfolders = self.client.request_json("GET", "/emby/Library/VirtualFolders")
            if not isinstance(vfolders, list):
                locations_error = "Ungültige Antwort von /emby/Library/VirtualFolders (Liste erwartet)."
            else:
                for folder in vfolders:
                    for loc in (folder.get("Locations") or []) if isinstance(folder, dict) else []:
                        if (clean_loc := self._safe(loc)) and clean_loc not in seen:
                            seen.add(clean_loc)
                            locations.append(clean_loc)
        except EmbyError as exc:
            locations_error = self._safe(exc) or "Bibliothekspfade konnten nicht von Emby geladen werden."
        if locations_error is not None:
            return {"ok": False, "partial": True, "connector_id": "emby", "server_name": server_name, "version": version, "server_id": server_id, "locations": [], "locations_ok": False, "locations_error": locations_error, "error": locations_error, "message": locations_error, "hint": hint}
        return {"ok": True, "connector_id": "emby", "server_name": server_name, "version": version, "server_id": server_id, "locations": locations, "locations_ok": True, "locations_error": None, "hint": hint}

    def _get_admin_user_id(self) -> str:
        if self._admin_user_id:
            return self._admin_user_id
        users = self.client.request_json("GET", "/emby/Users") or []
        valid = [u for u in (users if isinstance(users, list) else []) if isinstance(u, dict) and u.get("Id")]
        chosen = next((u for u in valid if (u.get("Policy") or {}).get("IsAdministrator")), valid[0] if valid else None)
        if not chosen:
            raise EmbyConflictError("Kein gültiger Emby-Benutzer gefunden.")
        self._admin_user_id = str(chosen["Id"])
        return self._admin_user_id

    def notify_media_updated(self, local_paths: list[str], update_type: str = "Modified") -> bool:
        updates, seen = [], set()
        for raw_p in local_paths or []:
            if not raw_p:
                continue
            target = os.path.dirname(raw_p) if str(raw_p).lower().endswith(".nfo") else raw_p
            if (emby_p := self.map_local_to_emby_path(target)) and emby_p not in seen:
                seen.add(emby_p)
                updates.append({"Path": emby_p, "UpdateType": update_type})
        if not updates:
            return False
        self.client.request_json("POST", "/emby/Library/Media/Updated", json_body={"Updates": updates})
        return True

    def _fetch_items(self, **params) -> list[dict]:
        resp = self.client.request_json("GET", "/emby/Items", params=params)
        items = resp.get("Items") if isinstance(resp, dict) else []
        return [it for it in items if isinstance(it, dict)] if isinstance(items, list) else []

    def _fetch_library_media_items(self) -> list[dict]: return self._fetch_items(Recursive="true", IncludeItemTypes="Movie,Series", Fields="Path,ProviderIds,ProductionYear")
    def _fetch_boxset_members(self, boxset_id: str) -> list[dict]: return self._fetch_items(ParentId=str(boxset_id), Fields="Path,ProviderIds,ProductionYear")
    def fetch_library_items_with_tags(self) -> list[dict]:
        """Public N+1-free fetch of all Movies & Series including Tags, TagItems and OfficialRating."""
        return self._fetch_items(Recursive="true", IncludeItemTypes="Movie,Series", Fields=_EMBY_TAG_ITEM_FIELDS)
    def fetch_boxset_members_with_tags(self, boxset_id: str) -> list[dict]:
        """Public N+1-free fetch of BoxSet members including Tags, TagItems and OfficialRating."""
        return self._fetch_items(ParentId=_validate_emby_item_id(boxset_id, "Emby-BoxSet-ID"), Fields=_EMBY_TAG_ITEM_FIELDS)
    def fetch_existing_tags(self) -> list[str]:
        """Strictly read-only single-call fetch of raw Emby tag names via ``GET /emby/Tags``."""
        r = self.client.request_json("GET", "/emby/Tags")
        items = r.get("Items") if isinstance(r, dict) else (r if isinstance(r, list) else [])
        return [n for it in (items if isinstance(items, list) else []) if isinstance((n := it.get("Name") if isinstance(it, dict) else it), str)]

    def get_item_tags(self, emby_id: str) -> list[str]:
        """Read current tags of a single Emby item via the admin user view."""
        dto = self.client.request_json("GET", f"/emby/Users/{self._get_admin_user_id()}/Items/{_validate_emby_item_id(emby_id)}")
        if not isinstance(dto, dict):
            raise EmbyConnectionError("Ungültige Item-Antwort vom Emby-Server.")
        return _extract_emby_tag_items(dto, include_tags_fallback=True)

    def _mutate_item_tags(self, emby_id: str, tags: list[str], *, remove: bool = False) -> dict:
        """Add or remove item tags via ``Tags/Add`` or ``Tags/Delete`` with mandatory ``TagItems`` read-back."""
        clean_id, clean_tags = _validate_emby_item_id(emby_id), _normalize_emby_tags_input(tags)
        op_k, fail_k = ("removed", "remaining") if remove else ("added", "missing")
        if not clean_tags: return {"ok": True, "skipped": True, "verified": True, "emby_id": clean_id, op_k: [], fail_k: [], "tags": []}
        self.client.request_json("POST", f"/emby/Items/{clean_id}/Tags/{'Delete' if remove else 'Add'}", json_body={"Tags": [{"Name": t} for t in clean_tags]})
        dto = self.client.request_json("GET", f"/emby/Users/{self._get_admin_user_id()}/Items/{clean_id}")
        if not isinstance(dto, dict) or (remove and (str(dto.get("Id") or "").strip() != clean_id or not isinstance(dto.get("TagItems"), list))): return {"ok": False, "verified": False, "emby_id": clean_id, "requested": clean_tags, fail_k: clean_tags, "tags": [], "error": "Emby lieferte beim Read-back keine gültige Item-Antwort."}
        confirmed = _extract_emby_tag_items(dto); confirmed_cf = {x.casefold() for x in confirmed}
        failed = [t for t in clean_tags if (t.casefold() in confirmed_cf) == remove]
        if failed: return {"ok": False, "verified": False, "emby_id": clean_id, "requested": clean_tags, fail_k: failed, "tags": confirmed, "error": f"Emby hat im Read-back nicht alle Tags {'aus TagItems entfernt' if remove else 'in TagItems bestätigt'}: {', '.join(failed)}"}
        return {"ok": True, "verified": True, "emby_id": clean_id, op_k: clean_tags, fail_k: [], "tags": confirmed}
    def add_item_tags(self, emby_id: str, tags: list[str]) -> dict: return self._mutate_item_tags(emby_id, tags, remove=False)
    def remove_item_tags(self, emby_id: str, tags: list[str]) -> dict: return self._mutate_item_tags(emby_id, tags, remove=True)

    def resolve_item(self, local_path: str, *, media_type: str | None = None, title: str = "", cached_items: list[dict] | None = None) -> str | None:
        if not local_path:
            return None
        items = cached_items if cached_items is not None else self._fetch_library_media_items()
        if not items:
            return None
        is_series = media_type == "tvshow" or os.path.basename(local_path).lower() == "tvshow.nfo"
        candidates = [it for it in items if str(it.get("Type") or "") == ("Series" if is_series else "Movie")]
        if not candidates:
            return None

        emby_target = self.map_local_to_emby_path(local_path)
        if is_series:
            emby_dir = _norm_slash(os.path.dirname(emby_target)) if emby_target.lower().endswith(".nfo") else emby_target
            dir_hits = [it for it in candidates if _norm_slash(it.get("Path") or "") == emby_dir]
            if len(dir_hits) == 1:
                return str(dir_hits[0]["Id"])
        else:
            exact_hits = [it for it in candidates if _norm_slash(it.get("Path") or "") == emby_target]
            if len(exact_hits) == 1:
                return str(exact_hits[0]["Id"])
            emby_dir, target_stem = _norm_slash(os.path.dirname(emby_target)), _path_stem(emby_target)
            same_dir = [it for it in candidates if _norm_slash(os.path.dirname(_norm_slash(it.get("Path") or ""))) == emby_dir]
            if target_stem and target_stem != "movie":
                stem_hits = [it for it in same_dir if _path_stem(it.get("Path") or "") == target_stem]
                if len(stem_hits) == 1:
                    return str(stem_hits[0]["Id"])
            elif target_stem == "movie" and len(same_dir) == 1:
                return str(same_dir[0]["Id"])

        nfo_hints = _extract_nfo_match_hints(local_path)
        if local_pids := (nfo_hints.get("provider_ids") or {}):
            pid_hits = [it for it in candidates if any(_norm_pids(it.get("ProviderIds")).get(k) == v for k, v in local_pids.items())]
            if len(pid_hits) == 1:
                return str(pid_hits[0]["Id"])

        lookup_title = (nfo_hints.get("title") or title or "").strip().casefold()
        lookup_year = str(nfo_hints.get("year") or "").strip()
        if lookup_title:
            title_hits = [it for it in candidates if str(it.get("Name") or "").strip().casefold() == lookup_title and (not lookup_year or not str(it.get("ProductionYear") or "").strip() or str(it.get("ProductionYear") or "").strip() == lookup_year)]
            if len(title_hits) == 1:
                return str(title_hits[0]["Id"])
        return None

    def _get_item_by_id(self, emby_id: str) -> dict | None:
        try:
            resp = self.client.request_json("GET", "/emby/Items", params={"Ids": str(emby_id), "Fields": "Overview,ProviderIds,ImageTags,BackdropImageTags,ChildCount"})
        except EmbyNotFoundError:
            return None
        if isinstance(resp, dict) and isinstance(resp.get("Items"), list):
            return next((it for it in resp["Items"] if isinstance(it, dict) and str(it.get("Id") or "") == str(emby_id)), None)
        return resp if isinstance(resp, dict) and str(resp.get("Id") or "") == str(emby_id) else None

    def _list_boxsets(self) -> list[dict]:
        resp = self.client.request_json("GET", "/emby/Items", params={"Recursive": "true", "IncludeItemTypes": "BoxSet", "Fields": "Overview,ProviderIds,ImageTags,BackdropImageTags,ChildCount"})
        items = resp.get("Items") if isinstance(resp, dict) else []
        return [it for it in items if isinstance(it, dict)] if isinstance(items, list) else []

    def _update_boxset_metadata(self, boxset_id: str, collection: dict) -> bool:
        """Full GET -> Merge -> POST BaseItemDto update with ROADMAP #117 LockData & TMDb-ID protection."""
        dto = self.client.request_json("GET", f"/emby/Users/{self._get_admin_user_id()}/Items/{boxset_id}")
        if not isinstance(dto, dict) or dto.get("Type") != "BoxSet":
            raise EmbyConflictError(f"Emby-Ziel {boxset_id} ist kein gültiges BoxSet — Update abgebrochen.")
        dto["Name"] = collection["name"]
        dto["Overview"] = collection.get("description") or ""
        provider_ids = dict(dto.get("ProviderIds")) if isinstance(dto.get("ProviderIds"), dict) else {}
        locked_fields = [f for f in (dto.get("LockedFields") or []) if isinstance(f, str)] if isinstance(dto.get("LockedFields"), list) else []
        tmdb_id = str(collection.get("tmdb_collection_id") or "").strip()
        removed_foreign_tmdb = False

        if not tmdb_id:
            # Free theme collection: strip any foreign TMDb ID case-insensitively & lock Name/Overview
            for key in [k for k in list(provider_ids) if str(k).strip().lower() == "tmdb"]:
                if str(provider_ids.pop(key, "") or "").strip():
                    removed_foreign_tmdb = True
            dto["LockData"] = True
            existing_cf = {f.casefold() for f in locked_fields}
            for req in ("Name", "Overview"):
                if req.casefold() not in existing_cf:
                    locked_fields.append(req)
                    existing_cf.add(req.casefold())
            mw_locked = True
        else:
            # True TMDb collection: preserve TMDb ID and only unlock Name/Overview if previously MW-locked
            for key in [k for k in list(provider_ids) if str(k).strip().lower() == "tmdb"]:
                provider_ids.pop(key, None)
            provider_ids["Tmdb"] = tmdb_id
            if (collection.get("last_synced") or {}).get("mw_locked") is True:
                locked_fields = [f for f in locked_fields if f.casefold() not in ("name", "overview")]
                dto["LockData"] = bool(locked_fields)
            mw_locked = False

        dto["ProviderIds"] = provider_ids
        dto["LockedFields"] = locked_fields
        for field in _EMBY_DTO_LIST_FIELDS:
            if dto.get(field) is None:
                dto[field] = []
        self.client.request_json("POST", f"/emby/Items/{boxset_id}", json_body=dto)

        if removed_foreign_tmdb:
            for img_kind in ("Logo", "Thumb"):
                try:
                    self.client.request("DELETE", f"/emby/Items/{boxset_id}/Images/{img_kind}", accept="*/*")
                except EmbyNotFoundError:
                    pass
        return mw_locked

    def _mutate_items(self, method: str, boxset_id: str, item_ids: list[str]) -> None:
        clean_ids = [str(i).strip() for i in item_ids if str(i or "").strip()]
        if clean_ids:
            self.client.request_json(method, f"/emby/Collections/{boxset_id}/Items", params={"Ids": ",".join(clean_ids)})

    def assign_items(self, boxset_id: str, item_ids: list[str]) -> None:
        self._mutate_items("POST", boxset_id, item_ids)

    def remove_items(self, boxset_id: str, item_ids: list[str]) -> None:
        self._mutate_items("DELETE", boxset_id, item_ids)

    def _clear_backdrop_slots(self, emby_id: str, max_slots: int = 25) -> None:
        for _ in range(min(100, max(5, int(max_slots or 0)))):
            try:
                self.client.request("DELETE", f"/emby/Items/{emby_id}/Images/Backdrop/0", accept="*/*")
            except EmbyNotFoundError:
                break

    def push_artwork(self, collection: dict, artwork_type: str, jpeg_bytes: bytes, *, max_clear_slots: int = 25) -> dict:
        emby_id = str(collection.get("emby_id") or "").strip()
        if not emby_id:
            raise EmbyNotFoundError("Sammlung hat noch keine Emby-ID.")
        image_type = "Primary" if artwork_type == "cover" else "Backdrop"
        try:
            if artwork_type == "backdrop":
                self._clear_backdrop_slots(emby_id, max_clear_slots)
            self.client.request(
                "POST", f"/emby/Items/{emby_id}/Images/{image_type}",
                raw_body=base64.b64encode(jpeg_bytes), content_type="image/jpeg", accept="*/*",
            )
        except EmbyError:
            if artwork_type == "backdrop" and (pid := str(collection.get("id") or "").strip()):
                with contextlib.suppress(CollectionNotFoundError, CollectionValidationError), _collections_lock:
                    if isinstance(lb := get_collection(pid).get("last_synced"), dict) and lb.get("backdrop_sha256") is not None:
                        update_collection_sync_metadata(pid, last_synced=dict(lb, backdrop_sha256=None))
            raise
        return {"ok": True, "emby_id": emby_id, "image_type": image_type}

    def delete_artwork(self, collection: dict, artwork_type: str, *, max_clear_slots: int = 25) -> dict:
        emby_id = str(collection.get("emby_id") or "").strip()
        if not emby_id:
            return {"ok": True, "skipped": True}
        if artwork_type == "backdrop":
            self._clear_backdrop_slots(emby_id, max_clear_slots)
            return {"ok": True}
        try:
            self.client.request("DELETE", f"/emby/Items/{emby_id}/Images/Primary", accept="*/*")
        except EmbyNotFoundError:
            return {"ok": True, "already_deleted": True}
        return {"ok": True}

    def _fetch_emby_image_raw(self, emby_id: str, artwork_type: str, index: int = 0) -> bytes:
        ep = f"/emby/Items/{emby_id}/Images/Primary" if artwork_type == "cover" else f"/emby/Items/{emby_id}/Images/Backdrop/{index}"
        return self.client.request("GET", ep, accept="image/*", max_response_bytes=MAX_COLLECTION_ARTWORK_BYTES)[2]

    def _download_and_save_emby_image(self, emby_id: str, profile_id: str, artwork_type: str) -> str:
        return process_and_save_artwork_bytes(profile_id, artwork_type, self._fetch_emby_image_raw(emby_id, artwork_type))["artwork_id"]

    def _adopt_emby_artwork(
        self, emby_id: str, profile_id: str, col_name: str, artwork_type: str, *, remote_bd_count: int = 1, overwrite_local: bool = False
    ) -> tuple[dict | None, bytes | None, bool]:
        field = "cover_artwork_id" if artwork_type == "cover" else "backdrop_artwork_id"
        if not overwrite_local and get_collection(profile_id).get(field):
            return None, None, False
        try:
            raw0 = self._fetch_emby_image_raw(emby_id, artwork_type, 0)
            dedup_bd = artwork_type == "backdrop" and remote_bd_count > 1
            if dedup_bd:
                if remote_bd_count > 10:
                    log_message(f"⚠️ [Emby] Mehr als 10 Hintergrundbilder ({remote_bd_count}) in Emby für „{self._safe(col_name)}“ — Übernahme übersprungen (bitte Wunschbild auswählen).")
                    return None, None, True
                sha0 = sha256_bytes(raw0)
                for idx in range(1, remote_bd_count):
                    try:
                        raw_i = self._fetch_emby_image_raw(emby_id, "backdrop", idx)
                    except EmbyNotFoundError:
                        break
                    if sha256_bytes(raw_i) != sha0:
                        log_message(f"⚠️ [Emby] Mehrere unterschiedliche Hintergrundbilder in Emby für „{self._safe(col_name)}“ vorhanden — Übernahme übersprungen (bitte Wunschbild auswählen).")
                        return None, None, True
            if not overwrite_local and get_collection(profile_id).get(field):
                return None, None, False
            saved = process_and_save_artwork_bytes(profile_id, artwork_type, raw0)
            jpeg_b = (read_collection_artwork_bytes(profile_id, artwork_type) or (b"",))[0] if dedup_bd else None
            with _collections_lock:
                if not overwrite_local and get_collection(profile_id).get(field):
                    return None, None, False
                update_collection_sync_metadata(profile_id, **{field: saved["artwork_id"]})
            return saved, (jpeg_b or None), False
        except (EmbyAuthError, EmbyConflictError):
            raise
        except Exception as art_exc:
            log_message(f"⚠️ [Emby] Artwork-Übernahme ({artwork_type}) für „{self._safe(col_name)}“ übersprungen: {self._safe(art_exc)}")
            return None, None, False

    def _mark_conflict(self, profile_id: str, hint: str, *, pending_conflict: dict | None = None) -> None:
        if not profile_id:
            return
        try:
            update_collection_sync_metadata(
                profile_id, sync_state="conflict", connector_hint=self._safe(hint), pending_conflict=pending_conflict
            )
        except (CollectionNotFoundError, CollectionValidationError):
            pass

    def _mark_pending(self, profile_id: str, hint: str) -> bool:
        if not profile_id:
            return False
        try:
            update_collection_sync_metadata(profile_id, sync_state="pending", connector_hint=self._safe(hint))
            return True
        except (CollectionNotFoundError, CollectionValidationError):
            return False

    def delete_collection(self, collection: dict) -> dict:
        """Delete a BoxSet ONLY after mandatory GET verification that ``Type == 'BoxSet'``."""
        emby_id, profile_id = str(collection.get("emby_id") or "").strip(), str(collection.get("id") or "").strip()
        if not emby_id:
            return {"ok": True, "skipped": True, "deleted": False}
        item = self._get_item_by_id(emby_id)
        if item is None:
            hint = f"Sammlung (Emby-ID {emby_id}) in Emby nicht gefunden — Löschung nicht ausgeführt."
            self._mark_conflict(profile_id, hint)
            return {"ok": False, "not_found": True, "conflict": True, "deleted": False, "reason": hint}
        item_type, verified_id = str(item.get("Type") or ""), str(item.get("Id") or "")
        if item_type != "BoxSet" or verified_id != emby_id:
            hint = f"Emby-Ziel {emby_id} ist keine Sammlung (Type={item_type or 'unbekannt'}) — Löschung blockiert."
            self._mark_conflict(profile_id, hint)
            return {"ok": False, "conflict": True, "deleted": False, "reason": hint}
        try:
            self.client.request("DELETE", f"/emby/Items/{verified_id}", accept="*/*")
        except EmbyNotFoundError:
            return {"ok": True, "not_found": True, "deleted": False, "emby_id": verified_id}
        return {"ok": True, "deleted": True, "emby_id": verified_id}

    def _build_local_nfo_index(self) -> list[dict]:
        settings = load_settings()
        nas_root, nas_target_id = _resolve_primary_nas_root(settings)
        if not nas_root or os.path.islink(nas_root) or not os.path.isdir(nas_root):
            return []
        nas_real = os.path.realpath(nas_root)
        roots = []
        for cat in settings.get("sync_categories") or []:
            if not isinstance(cat, dict):
                continue
            cat_targets = cat.get("targets") if isinstance(cat.get("targets"), dict) else {}
            sub = str(cat_targets.get(nas_target_id) or cat_targets.get("nas") or cat.get("nas_sub") or "").strip().lstrip("/")
            cand = os.path.join(nas_root, sub) if sub else nas_root
            if os.path.islink(cand) or not os.path.isdir(cand):
                continue
            cand_real = os.path.realpath(cand)
            try:
                if os.path.commonpath([nas_real, cand_real]) != nas_real:
                    continue
            except ValueError:
                continue
            if cand_real not in roots:
                roots.append(cand_real)
        roots = roots or [nas_real]
        indexed, seen = [], set()
        for root_dir in roots:
            for walk_root, dirs, files in os.walk(root_dir, followlinks=False):
                dirs[:] = [d for d in dirs if not d.startswith(".") and not os.path.islink(os.path.join(walk_root, d))]
                if any(f.lower() == "tvshow.nfo" and not os.path.islink(os.path.join(walk_root, f)) for f in files):
                    dirs[:] = []
                for fname in files:
                    low_name = fname.lower()
                    if not low_name.endswith(".nfo") or fname.startswith(".") or low_name == "season.nfo":
                        continue
                    raw_p = os.path.join(walk_root, fname)
                    if os.path.islink(raw_p):
                        continue
                    full_p = os.path.realpath(raw_p)
                    try:
                        if os.path.commonpath([nas_real, full_p]) != nas_real:
                            continue
                    except ValueError:
                        continue
                    if full_p in seen or not os.path.isfile(full_p):
                        continue
                    hints = _extract_nfo_match_hints(full_p)
                    root_tag = hints["root_tag"]
                    if root_tag not in ("movie", "tvshow") or (low_name == "tvshow.nfo") != (root_tag == "tvshow"):
                        continue
                    seen.add(full_p)
                    indexed.append({
                        "nfo_path": full_p, "dir_path": _norm_slash(os.path.dirname(full_p)),
                        "stem": os.path.splitext(fname)[0].casefold(),
                        "media_type": "tvshow" if root_tag == "tvshow" else "movie",
                        "title": hints["title"] or os.path.basename(os.path.dirname(full_p)),
                        "year": hints["year"], "provider_ids": hints["provider_ids"],
                    })
        return indexed

    def _match_emby_member_to_local(self, member: dict, local_index: list[dict]) -> dict | None:
        is_series = str(member.get("Type") or "") == "Series"
        candidates = [e for e in local_index if (e["media_type"] == "tvshow") == is_series]
        if not candidates:
            return None
        m_path = self.map_emby_to_local_path(str(member.get("Path") or ""))
        if is_series:
            if (m_dir := _norm_slash(m_path)) and len(hits := [e for e in candidates if e["dir_path"] == m_dir]) == 1:
                return hits[0]
        else:
            m_dir = _norm_slash(os.path.dirname(m_path)) if m_path else ""
            m_stem = _path_stem(m_path) if m_path else ""
            if m_dir:
                same_dir = [e for e in candidates if e["dir_path"] == m_dir]
                if m_stem and len(hits := [e for e in same_dir if e.get("stem") == m_stem]) == 1:
                    return hits[0]
                if len(same_dir) == 1 and same_dir[0].get("stem") == "movie":
                    return same_dir[0]

        if m_pids := _norm_pids(member.get("ProviderIds")):
            if len(hits := [e for e in candidates if any(e["provider_ids"].get(k) == v for k, v in m_pids.items())]) == 1:
                return hits[0]
        m_name, m_year = str(member.get("Name") or "").strip().casefold(), str(member.get("ProductionYear") or "").strip()
        if m_name:
            hits = [e for e in candidates if e["title"].strip().casefold() == m_name and (not m_year or not e["year"] or e["year"] == m_year)]
            if len(hits) == 1:
                return hits[0]
        return None

    def _record_conflict(self, profile_id: str, kind: str, summary: str, *, resp_emby_id: str | None = None, **kw) -> dict:
        conflict = {
            "kind": kind, "summary": self._safe(summary), "emby_id": str(kw["emby_id"]).strip() if kw.get("emby_id") else None,
            "emby_name": self._safe(kw["emby_name"]) if kw.get("emby_name") is not None else None,
            "emby_description": self._safe(kw["emby_description"]) if kw.get("emby_description") is not None else None,
            "emby_tmdb_collection_id": kw.get("emby_tmdb_collection_id"), "removed_items": list(kw.get("removed_items") or []),
            "local_profile_emby_id": str(kw["local_profile_emby_id"]).strip() if kw.get("local_profile_emby_id") else None,
            "emby_child_count": kw.get("emby_child_count"), "detected_at": _utc_now_iso(),
        }
        self._mark_conflict(profile_id, conflict["summary"], pending_conflict=conflict)
        return {"ok": False, "state": "conflict", "conflict_kind": kind, **({"emby_id": resp_emby_id} if resp_emby_id else {})}

    def _record_unlinked_collision(self, profile_id: str, bs: dict, summary: str, *, local_emby_id: str | None = None, resp_emby_id: str | None = None) -> dict:
        return self._record_conflict(
            profile_id, "unlinked_collision", summary, resp_emby_id=resp_emby_id, emby_id=str(bs["Id"]),
            emby_name=str(bs.get("Name") or ""), emby_description=str(bs.get("Overview") or "").strip(),
            emby_tmdb_collection_id=_boxset_tmdb_id(bs), local_profile_emby_id=local_emby_id, emby_child_count=int(bs.get("ChildCount") or 0),
        )

    def _sync_artwork_pair(
        self, profile: dict, boxset_id: str, *, cover_data: bytes | None, backdrop_data: bytes | None,
        cover_sha: str | None, backdrop_sha: str | None, base_cover_sha: str | None = None, base_backdrop_sha: str | None = None,
        has_remote_cover: bool | None = None, remote_bd_count: int | None = None, force_push: bool = False,
        forced_types: set[str] | None = None, initial_mode: bool = False,
    ) -> tuple[str | None, str | None]:
        forced, target, bd_n = forced_types or set(), dict(profile, emby_id=boxset_id), int(remote_bd_count or 0)
        max_clear, out_shas = max(25, bd_n + 5), {"cover": cover_sha, "backdrop": backdrop_sha}
        for art_type, art_data, art_sha, base_sha, has_remote, missing_remote in (
            ("cover", cover_data, cover_sha, base_cover_sha, bool(has_remote_cover), has_remote_cover is False),
            ("backdrop", backdrop_data, backdrop_sha, base_backdrop_sha, bd_n > 0, remote_bd_count == 0),
        ):
            extra_bd = art_type == "backdrop" and bd_n > 1
            if art_data:
                if (force_push or not has_remote or extra_bd or art_type in forced) if initial_mode else (art_sha != base_sha or missing_remote or extra_bd or art_type in forced or force_push):
                    self.push_artwork(target, art_type, art_data, max_clear_slots=max_clear)
            elif ((art_type in forced or force_push) and has_remote) or (art_type in forced and not initial_mode) or (not initial_mode and base_sha is not None):
                self.delete_artwork(target, art_type, max_clear_slots=max_clear)
            elif not force_push and base_sha is None and art_type not in forced and has_remote:
                saved, dedup_b, _ = self._adopt_emby_artwork(boxset_id, profile["id"], profile["name"], art_type, remote_bd_count=bd_n)
                if saved:
                    out_shas[art_type] = saved["sha256"]
                if dedup_b:
                    self.push_artwork(target, "backdrop", dedup_b, max_clear_slots=max_clear)
                    out_shas["backdrop"] = sha256_bytes(dedup_b)
        return out_shas["cover"], out_shas["backdrop"]

    def _find_unlinked_collision(self, boxsets: list[dict], profile: dict) -> dict | None:
        other_emby_ids = {p["emby_id"] for p in list_collections() if p["id"] != profile["id"] and p.get("emby_id")}
        name_cf = profile["name"].casefold()
        tmdb_id = profile.get("tmdb_collection_id")
        for bs in boxsets:
            bs_id = str(bs.get("Id") or "").strip()
            if not bs_id or bs_id in other_emby_ids or bs_id == profile.get("emby_id"):
                continue
            bs_name = str(bs.get("Name") or "").strip()
            if bs_name.casefold() == name_cf or (tmdb_id and _boxset_tmdb_id(bs) == tmdb_id):
                return bs
        return None

    def _handle_vanished_boxset(self, profile: dict, emby_id: str, all_boxsets: list[dict]) -> dict:
        if (col_bs := self._find_unlinked_collision(all_boxsets, profile)) is not None:
            return self._record_unlinked_collision(profile["id"], col_bs, f"Verknüpfte Emby-Sammlung fehlt, aber „{col_bs.get('Name')}“ existiert unverknüpft in Emby.", local_emby_id=emby_id, resp_emby_id=emby_id)
        return self._record_conflict(profile["id"], "emby_deleted", f"Die Sammlung „{profile['name']}“ wurde in Emby entfernt.", resp_emby_id=emby_id, emby_id=emby_id, emby_name=profile["name"], local_profile_emby_id=emby_id)

    def _backfill_nfos(self, col_name: str, tmdb_id: str | None, items: list[dict]) -> None:
        for item in items:
            ok, msg = patch_nfo_collection_membership(
                item["nfo_path"], add_entry={"name": col_name, "tmdb_collection_id": tmdb_id}
            )
            if not ok:
                log_message(f"⚠️ [Emby] NFO-Rückschrieb fehlgeschlagen ({item['nfo_path']}): {self._safe(msg)}")

    def _resolve_local_nas_items(self, profile: dict, items_cache: list[dict]) -> tuple[dict[str, str], list[str]]:
        resolved: dict[str, str] = {}
        unresolved: list[str] = []
        for it in _nas_items(profile):
            canon = _canonical_path(it["nfo_path"])
            eid = self.resolve_item(canon, media_type=it.get("media_type"), title=it.get("title") or "", cached_items=items_cache)
            if eid:
                resolved[canon] = eid
            elif os.path.exists(canon):
                unresolved.append(canon)
        return resolved, unresolved

    def _build_last_synced(self, profile: dict, *, boxset_id: str, mw_locked: bool, cover_sha: str | None, backdrop_sha: str | None, item_paths: list[str]) -> dict:
        return {
            "emby_id": str(boxset_id), "name": profile["name"], "description": profile.get("description") or "",
            "tmdb_collection_id": profile.get("tmdb_collection_id"), "cover_sha256": cover_sha, "backdrop_sha256": backdrop_sha,
            "item_paths": sorted(set(item_paths)), "mw_locked": bool(mw_locked), "synced_at": _utc_now_iso(),
        }

    def _commit_reconciled_profile(
        self, profile_snapshot: dict, *, start_paths: set[str], boxset_id: str, emby_added: list[dict],
        synced_paths: set[str], unresolved_paths: list[str], mw_locked: bool,
        cover_sha: str | None, backdrop_sha: str | None, server_hint: str,
    ) -> dict:
        profile_id = profile_snapshot["id"]
        with _collections_lock:
            fresh = get_collection(profile_id)
            fresh_paths = {_canonical_path(it.get("nfo_path") or "") for it in (fresh.get("items") or []) if it.get("nfo_path")}
            concurrent_removed = any(not _is_under_outbox(p) for p in (start_paths - fresh_paths))
            merged_items, concurrent_nas = _merge_disk_items(fresh["items"], start_paths, emby_added)
            open_unresolved = list(unresolved_paths)
            for p in concurrent_nas:
                if p not in synced_paths and os.path.exists(p) and p not in open_unresolved:
                    open_unresolved.append(p)
            if open_unresolved:
                hint = f"Wartet auf Emby-Bibliotheksscan ({len(open_unresolved)} Titel offen)"
                upd_kw = dict(emby_id=boxset_id, items=merged_items, sync_state="pending", connector_hint=hint, pending_conflict=None)
                if isinstance(prev_base := fresh.get("last_synced"), dict):
                    upd_kw["last_synced"] = dict(prev_base, emby_id=str(boxset_id), cover_sha256=cover_sha, backdrop_sha256=backdrop_sha)
                update_collection_sync_metadata(profile_id, **upd_kw)
                return {"ok": True, "state": "pending", "emby_id": boxset_id, "unresolved": len(open_unresolved)}
            fresh_cover = compute_collection_artwork_sha256(profile_id, "cover") if fresh.get("cover_artwork_id") else None
            fresh_backdrop = compute_collection_artwork_sha256(profile_id, "backdrop") if fresh.get("backdrop_artwork_id") else None
            concurrent_changed = (
                concurrent_removed
                or bool(concurrent_nas)
                or fresh["name"] != profile_snapshot["name"]
                or (fresh.get("description") or "") != (profile_snapshot.get("description") or "")
                or fresh.get("tmdb_collection_id") != profile_snapshot.get("tmdb_collection_id")
                or fresh_cover != cover_sha
                or fresh_backdrop != backdrop_sha
            )
            pushed_candidates = (
                (start_paths | {_canonical_path(it["nfo_path"]) for it in emby_added})
                if concurrent_changed
                else {_canonical_path(it["nfo_path"]) for it in merged_items}
            )
            pushed_nas = sorted(p for p in pushed_candidates if p and not _is_under_outbox(p) and p in synced_paths)
            baseline = self._build_last_synced(
                profile_snapshot if concurrent_changed else fresh,
                boxset_id=boxset_id, mw_locked=mw_locked, cover_sha=cover_sha, backdrop_sha=backdrop_sha, item_paths=pushed_nas,
            )
            if concurrent_changed:
                update_collection_sync_metadata(
                    profile_id, emby_id=boxset_id, items=merged_items, sync_state="pending",
                    connector_hint="Lokale Änderungen ausstehend", last_synced=baseline, pending_conflict=None,
                )
                return {"ok": True, "state": "pending", "emby_id": boxset_id}
            update_collection_sync_metadata(
                profile_id, emby_id=boxset_id, items=merged_items, sync_state="synced",
                connector_hint=server_hint, last_synced=baseline, pending_conflict=None,
            )
            return {"ok": True, "state": "synced", "emby_id": boxset_id}

    def reconcile_collection(
        self, collection_or_id: dict | str, *, cached_items: list[dict] | None = None, boxsets: list[dict] | None = None,
        local_index: list[dict] | None = None, server_hint: str = "", force_push_local: bool = False, force_artwork_types: set[str] | None = None,
    ) -> dict:
        """Idempotently reconcile a single local profile with Emby (never acquires ``_reconcile_all_lock``)."""
        profile_id = collection_or_id["id"] if isinstance(collection_or_id, dict) else str(collection_or_id or "").strip()
        eff_hint = self._safe(server_hint or self._default_hint())
        forced_art = set(force_artwork_types or ())

        with get_profile_operation_lock(profile_id):
            with _collections_lock:
                try:
                    profile = get_collection(profile_id)
                except (CollectionNotFoundError, CollectionValidationError):
                    return {"ok": False, "skipped": True, "reason": "Sammlung wurde lokal gelöscht."}
                start_paths = {_canonical_path(it.get("nfo_path") or "") for it in (profile.get("items") or []) if it.get("nfo_path")}
                cov_art = read_collection_artwork_bytes(profile_id, "cover") if profile.get("cover_artwork_id") else None
                bd_art = read_collection_artwork_bytes(profile_id, "backdrop") if profile.get("backdrop_artwork_id") else None
            cover_data = cov_art[0] if cov_art else None
            backdrop_data = bd_art[0] if bd_art else None
            cover_sha, backdrop_sha = sha256_bytes(cover_data), sha256_bytes(backdrop_data)

            all_boxsets: list[dict] | None = boxsets
            try:
                items_cache = cached_items if cached_items is not None else self._fetch_library_media_items()
                all_boxsets = boxsets if boxsets is not None else self._list_boxsets()
                resolved_map, unresolved_paths = self._resolve_local_nas_items(profile, items_cache)

                # --- Step 2: New local profile without emby_id ---
                if not profile.get("emby_id"):
                    if not force_push_local and (col_bs := self._find_unlinked_collision(all_boxsets, profile)) is not None:
                        return self._record_unlinked_collision(
                            profile_id, col_bs, f"In Emby existiert bereits eine unverknüpfte Sammlung „{col_bs.get('Name')}“."
                        )

                    resolved_ids = list(dict.fromkeys(resolved_map.values()))
                    if not resolved_ids:
                        st, hint = ("pending", f"Wartet auf Emby-Bibliotheksscan ({len(unresolved_paths)} Titel offen)") if unresolved_paths else ("local", "Wartet auf NAS-Transfer für zugewiesene Titel." if profile.get("items") else "Wird in Emby angelegt, sobald der erste Titel zugewiesen ist.")
                        update_collection_sync_metadata(profile_id, sync_state=st, connector_hint=self._safe(hint), pending_conflict=None)
                        return {"ok": not unresolved_paths, "state": st, "deferred_empty": True, "reason": hint}
                    created = self.client.request_json("POST", "/emby/Collections", params={"Name": profile["name"], "Ids": ",".join(resolved_ids)}) or {}
                    boxset_id = str(created.get("Id") or "").strip()
                    if not boxset_id:
                        raise EmbyConnectionError("Emby gab beim Anlegen der Sammlung keine ID zurück.")
                    update_collection_sync_metadata(profile_id, emby_id=boxset_id)
                    mw_locked = self._update_boxset_metadata(boxset_id, profile)
                    if resolved_ids:
                        self.assign_items(boxset_id, resolved_ids)
                    cover_sha, backdrop_sha = self._sync_artwork_pair(
                        profile, boxset_id, cover_data=cover_data, backdrop_data=backdrop_data,
                        cover_sha=cover_sha, backdrop_sha=backdrop_sha, force_push=True, initial_mode=True,
                    )
                    return self._commit_reconciled_profile(
                        profile, start_paths=start_paths, boxset_id=boxset_id, emby_added=[],
                        synced_paths=set(resolved_map), unresolved_paths=unresolved_paths,
                        mw_locked=mw_locked, cover_sha=cover_sha, backdrop_sha=backdrop_sha, server_hint=eff_hint,
                    )

                # --- Step 5: Linked profile with emby_id ---
                emby_id = profile["emby_id"]
                boxset = self._get_item_by_id(emby_id)
                if boxset is not None and boxset.get("Type") != "BoxSet":
                    raise EmbyConflictError(f"Emby-ID {emby_id} gehört zu keinem BoxSet (Typ: {boxset.get('Type')}).")
                if boxset is None:
                    return self._handle_vanished_boxset(profile, emby_id, all_boxsets)

                emby_name, emby_desc, emby_tmdb = str(boxset.get("Name") or "").strip(), str(boxset.get("Overview") or "").strip(), _boxset_tmdb_id(boxset)
                rem_cov = bool(boxset["ImageTags"].get("Primary")) if isinstance(boxset.get("ImageTags"), dict) else None
                rem_bd_n = len(boxset["BackdropImageTags"]) if isinstance(boxset.get("BackdropImageTags"), list) else None
                emby_members = self._fetch_boxset_members(emby_id)
                local_idx = local_index if local_index is not None else self._build_local_nfo_index()

                local_nas_by_path = {_canonical_path(it["nfo_path"]): it for it in _nas_items(profile)}
                emby_member_ids = {str(m.get("Id") or "") for m in emby_members if m.get("Id")}
                emby_matched: dict[str, dict] = {
                    path: {**local_nas_by_path[path], "emby_item_id": eid}
                    for path, eid in resolved_map.items() if eid in emby_member_ids
                }
                for member in emby_members:
                    hit = self._match_emby_member_to_local(member, local_idx)
                    if hit and hit["nfo_path"] not in emby_matched:
                        emby_matched[hit["nfo_path"]] = {
                            "nfo_path": hit["nfo_path"], "media_type": hit["media_type"],
                            "title": hit["title"], "emby_item_id": str(member.get("Id") or ""),
                        }

                local_paths_set, emby_paths_set = set(local_nas_by_path), set(emby_matched)
                baseline = profile.get("last_synced")
                bs_meta_kw = dict(resp_emby_id=emby_id, emby_id=emby_id, emby_name=emby_name, emby_description=emby_desc, emby_tmdb_collection_id=emby_tmdb, local_profile_emby_id=emby_id, emby_child_count=len(emby_members))

                if baseline is None:
                    # Step 5b: Initial Baseline (last_synced is None) — additive union, never deletes Emby members
                    if not force_push_local and emby_name and emby_name.casefold() != profile["name"].casefold():
                        return self._record_conflict(profile_id, "name_drift", f"Sammlungsname weicht ab (Lokal: „{profile['name']}“, Emby: „{emby_name}“).", **bs_meta_kw)
                    mw_locked = self._update_boxset_metadata(emby_id, profile)
                    to_add_local = [emby_matched[p] for p in sorted(emby_paths_set - local_paths_set)]
                    to_add_emby = [resolved_map[p] for p in sorted(local_paths_set - emby_paths_set) if p in resolved_map]
                    to_rem_emby: list[str] = []
                    art_kw = dict(has_remote_cover=rem_cov, remote_bd_count=rem_bd_n, force_push=force_push_local, initial_mode=True)
                else:
                    # Step 5c: Regular Baseline Diff (force_push_local overrides conflicts non-destructively)
                    base_paths = set(baseline.get("item_paths") or [])
                    base_name, base_desc = baseline.get("name") or "", baseline.get("description") or ""
                    base_tmdb, base_mw_locked = baseline.get("tmdb_collection_id"), bool(baseline.get("mw_locked", False))

                    if not force_push_local:
                        if len(emby_members) == 0 and len(base_paths) >= 2 and len(local_paths_set) >= 2:
                            missing = [{"nfo_path": p, "title": local_nas_by_path[p].get("title") or "", "media_type": local_nas_by_path[p].get("media_type") or "movie"} for p in sorted(base_paths & local_paths_set)]
                            return self._record_conflict(profile_id, "emby_members_missing", f"Emby meldet 0 Titel für „{profile['name']}“ (erwartet: {len(base_paths)}).", resp_emby_id=emby_id, emby_id=emby_id, emby_name=emby_name, removed_items=missing, local_profile_emby_id=emby_id, emby_child_count=0)

                        local_name_changed, emby_name_changed = profile["name"] != base_name, bool(emby_name) and emby_name != base_name
                        if local_name_changed and emby_name_changed and profile["name"].casefold() != emby_name.casefold():
                            return self._record_conflict(profile_id, "name_drift", f"Beidseitige Umbenennung (Lokal: „{profile['name']}“, Emby: „{emby_name}“).", **bs_meta_kw)
                        if not local_name_changed and emby_name_changed:
                            return self._record_conflict(profile_id, "emby_renamed", f"Sammlung wurde in Emby umbenannt („{base_name}“ → „{emby_name}“).", **bs_meta_kw)

                        if emby_removed := (base_paths - emby_paths_set) & local_paths_set:
                            rem_items = [{"nfo_path": p, "title": local_nas_by_path[p].get("title") or "", "media_type": local_nas_by_path[p].get("media_type") or "movie"} for p in sorted(emby_removed)]
                            return self._record_conflict(profile_id, "emby_removed_items", f"{len(rem_items)} Titel wurden in Emby aus „{profile['name']}“ entfernt.", resp_emby_id=emby_id, emby_id=emby_id, emby_name=emby_name, removed_items=rem_items, local_profile_emby_id=emby_id, emby_child_count=len(emby_members))

                    meta_dirty = (
                        force_push_local
                        or profile["name"] != base_name or (profile.get("description") or "") != base_desc
                        or profile.get("tmdb_collection_id") != base_tmdb
                        or (not profile.get("tmdb_collection_id") and (not base_mw_locked or bool(emby_tmdb)))
                        or (bool(profile.get("tmdb_collection_id")) and base_mw_locked)
                    )
                    mw_locked = self._update_boxset_metadata(emby_id, profile) if meta_dirty else base_mw_locked
                    to_add_emby = [resolved_map[p] for p in sorted(local_paths_set - emby_paths_set) if p in resolved_map]
                    to_rem_emby = list(dict.fromkeys(
                        eid for p in sorted(base_paths - local_paths_set)
                        if (eid := (emby_matched.get(p) or {}).get("emby_item_id") or self.resolve_item(p, cached_items=items_cache)) and eid in emby_member_ids
                    ))
                    to_add_local = [emby_matched[p] for p in sorted(emby_paths_set - base_paths - local_paths_set)]
                    art_kw = dict(base_cover_sha=baseline.get("cover_sha256"), base_backdrop_sha=baseline.get("backdrop_sha256"), has_remote_cover=rem_cov, remote_bd_count=rem_bd_n, force_push=force_push_local, initial_mode=False)

                if to_add_emby:
                    self.assign_items(emby_id, to_add_emby)
                if to_rem_emby:
                    self.remove_items(emby_id, to_rem_emby)
                cover_sha, backdrop_sha = self._sync_artwork_pair(
                    profile, emby_id, cover_data=cover_data, backdrop_data=backdrop_data,
                    cover_sha=cover_sha, backdrop_sha=backdrop_sha, forced_types=forced_art, **art_kw,
                )
                if to_add_local:
                    self._backfill_nfos(profile["name"], profile.get("tmdb_collection_id"), to_add_local)
                return self._commit_reconciled_profile(
                    profile, start_paths=start_paths, boxset_id=emby_id, emby_added=to_add_local,
                    synced_paths=set(resolved_map) | emby_paths_set, unresolved_paths=unresolved_paths,
                    mw_locked=mw_locked, cover_sha=cover_sha, backdrop_sha=backdrop_sha, server_hint=eff_hint,
                )

            except EmbyNotFoundError as nf_err:
                if profile.get("emby_id"):
                    try:
                        if self._get_item_by_id(profile["emby_id"]) is None:
                            return self._handle_vanished_boxset(profile, profile["emby_id"], all_boxsets or [])
                    except EmbyError:
                        pass
                msg = self._safe(nf_err)
                self._mark_pending(profile_id, msg)
                return {"ok": False, "state": "pending", "error": msg}
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                msg = self._safe(perm_err)
                self._mark_conflict(profile_id, msg)
                return {"ok": False, "state": "conflict", "error": msg}
            except EmbyError as trans_err:
                msg = self._safe(trans_err)
                self._mark_pending(profile_id, msg)
                return {"ok": False, "state": "pending", "error": msg}

    sync_collection = reconcile_collection

    def _process_delete_tombstones(self, boxsets: list[dict], failed: list[dict]) -> set[str]:
        """Step 1: Execute open Emby BoxSet delete tombstones; 404 or missing name clears cleanly."""
        deleted_emby_ids: set[str] = set()
        for entry in list_delete_tombstones():
            pid, eid, fname = entry["profile_id"], entry.get("emby_id"), entry.get("folded_name") or ""
            with get_profile_operation_lock(pid):
                target_eid = eid
                if not target_eid and fname:
                    match = next((bs for bs in boxsets if str(bs.get("Name") or "").strip().casefold() == fname), None)
                    if match is None:
                        remove_delete_tombstone(profile_id=pid)
                        continue
                    target_eid = str(match.get("Id") or "").strip()
                try:
                    res = self.delete_collection({"id": pid, "emby_id": target_eid})
                    if res.get("ok") or res.get("not_found") or res.get("skipped"):
                        remove_delete_tombstone(profile_id=pid)
                        if target_eid:
                            deleted_emby_ids.add(target_eid)
                    elif res.get("conflict"):
                        remove_delete_tombstone(profile_id=pid)
                        failed.append({"profile_id": pid, "op": "delete_collection", "error": res.get("reason") or "Emby-Löschkonflikt"})
                except EmbyNotFoundError:
                    remove_delete_tombstone(profile_id=pid)
                    if target_eid:
                        deleted_emby_ids.add(target_eid)
                except (EmbyAuthError, EmbyConflictError) as perm_err:
                    msg = self._safe(perm_err)
                    remove_delete_tombstone(profile_id=pid)
                    failed.append({"profile_id": pid, "op": "delete_collection", "error": msg})
                except EmbyError as trans_err:
                    msg = self._safe(trans_err)
                    try:
                        update_delete_tombstone_attempt(pid, last_error=msg, token=self.api_key)
                    except PendingStoreError as store_err:
                        failed.append({"profile_id": pid, "op": "delete_collection", "error": self._safe(store_err)})
                    else:
                        failed.append({"profile_id": pid, "op": "delete_collection", "error": msg})
                except PendingStoreError as store_err:
                    failed.append({"profile_id": pid, "op": "delete_collection", "error": self._safe(store_err)})
        return deleted_emby_ids

    @staticmethod
    def _count_sync_states() -> dict[str, int]:
        counts = {"synced": 0, "pending": 0, "conflict": 0}
        for col in list_collections():
            if (st := col.get("sync_state")) in counts:
                counts[st] += 1
        return counts

    def reconcile_all(self, *, blocking: bool = True) -> dict:
        """Full idempotent two-way reconciliation (tombstones -> local profiles -> new Emby BoxSets)."""
        if not _reconcile_all_lock.acquire(blocking=blocking):
            return {"skipped": True, "busy": True, "synced": 0, "pending": 0, "conflict": 0, "imported": 0, "failed": []}
        try:
            failed: list[dict] = []
            try:
                _sn, _ver, _sid, hint = self._fetch_server_info()
                server_hint = hint or self._default_hint()
                cached_items = self._fetch_library_media_items()
                boxsets = self._list_boxsets()
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                msg = self._safe(perm_err)
                for col in list_collections():
                    if col.get("sync_state") == "pending" and not col.get("pending_conflict"):
                        with get_profile_operation_lock(col["id"]):
                            self._mark_conflict(col["id"], msg, pending_conflict=None)
                return {**self._count_sync_states(), "imported": 0, "failed": [{"profile_id": None, "error": msg}]}
            except EmbyError as conn_err:
                pending_n = len(list_delete_tombstones()) + sum(1 for c in list_collections() if c.get("sync_state") == "pending")
                return {"synced": 0, "pending": pending_n, "conflict": 0, "imported": 0, "failed": [{"profile_id": None, "error": self._safe(conn_err)}]}

            # Step 1: Process delete tombstones first
            deleted_ids = self._process_delete_tombstones(boxsets, failed)
            if deleted_ids:
                boxsets = [bs for bs in boxsets if str(bs.get("Id") or "").strip() not in deleted_ids]
            open_tombstones = list_delete_tombstones()
            local_index = self._build_local_nfo_index()

            # Step 2 & 5: Reconcile all existing local profiles
            for profile in list_collections():
                res = self.reconcile_collection(
                    profile["id"], cached_items=cached_items, boxsets=boxsets,
                    local_index=local_index, server_hint=server_hint,
                )
                if not res.get("ok") and res.get("error"):
                    failed.append({"profile_id": profile["id"], "name": profile["name"], "error": res["error"]})

            # Step 3 & 4: Discover unlinked Emby BoxSets (auto-import clearly new; flag collisions)
            fresh_profiles = list_collections()
            by_emby = {p["emby_id"]: p for p in fresh_profiles if p.get("emby_id")}
            by_name = {p["name"].casefold(): p for p in fresh_profiles}
            by_tmdb = {p["tmdb_collection_id"]: p for p in fresh_profiles if p.get("tmdb_collection_id")}
            imported = 0

            for bs in boxsets:
                bs_id, bs_name = str(bs.get("Id") or "").strip(), str(bs.get("Name") or "").strip()
                if not bs_id or not bs_name or bs_id in by_emby:
                    continue
                if has_delete_tombstone(emby_id=bs_id, name=bs_name, tombstones=open_tombstones):
                    continue
                bs_tmdb = _boxset_tmdb_id(bs)
                bs_desc = str(bs.get("Overview") or "").strip()
                colliding = by_name.get(bs_name.casefold()) or (by_tmdb.get(bs_tmdb) if bs_tmdb else None)
                if colliding is not None:
                    with get_profile_operation_lock(colliding["id"]):
                        self._record_unlinked_collision(
                            colliding["id"], bs,
                            f"In Emby existiert eine unverknüpfte Sammlung „{bs_name}“ mit demselben Namen oder derselben TMDb-ID.",
                            local_emby_id=colliding.get("emby_id"),
                        )
                    continue

                try:
                    members = self._fetch_boxset_members(bs_id)
                    matched_items: list[dict] = []
                    for member in members:
                        if (hit := self._match_emby_member_to_local(member, local_index)) is not None:
                            matched_items.append({"nfo_path": hit["nfo_path"], "media_type": hit["media_type"], "title": hit["title"]})
                    created, _ = create_collection({"name": bs_name, "description": bs_desc, "tmdb_collection_id": bs_tmdb})
                    cid = created["id"]
                    with get_profile_operation_lock(cid):
                        img_tags = bs.get("ImageTags") if isinstance(bs.get("ImageTags"), dict) else {}
                        bd_tags = bs.get("BackdropImageTags") if isinstance(bs.get("BackdropImageTags"), list) else []
                        c_sha = b_sha = None
                        imp_state, imp_hint = "synced", server_hint
                        if img_tags.get("Primary"):
                            sv_c, _, _ = self._adopt_emby_artwork(bs_id, cid, bs_name, "cover")
                            c_sha = sv_c["sha256"] if sv_c else None
                        if bd_tags:
                            sv_b, dedup_b, _ = self._adopt_emby_artwork(bs_id, cid, bs_name, "backdrop", remote_bd_count=len(bd_tags))
                            b_sha = sv_b["sha256"] if sv_b else None
                            if dedup_b:
                                try:
                                    self.push_artwork({"id": cid, "emby_id": bs_id}, "backdrop", dedup_b, max_clear_slots=max(25, len(bd_tags) + 5))
                                    b_sha = sha256_bytes(dedup_b)
                                except (EmbyAuthError, EmbyConflictError):
                                    raise
                                except EmbyError as push_exc:
                                    b_sha, imp_state, imp_hint = None, "pending", self._safe(push_exc)
                        if matched_items:
                            self._backfill_nfos(bs_name, bs_tmdb, matched_items)
                        mw_locked = self._update_boxset_metadata(bs_id, created) if not bs_tmdb else False
                        baseline = self._build_last_synced(
                            created, boxset_id=bs_id, mw_locked=mw_locked, cover_sha=c_sha, backdrop_sha=b_sha,
                            item_paths=[it["nfo_path"] for it in matched_items],
                        )
                        saved = update_collection_sync_metadata(
                            cid, emby_id=bs_id, sync_state=imp_state, connector_hint=imp_hint,
                            items=matched_items, last_synced=baseline, pending_conflict=None,
                        )
                    by_emby[bs_id] = saved
                    by_name[bs_name.casefold()] = saved
                    if bs_tmdb:
                        by_tmdb[bs_tmdb] = saved
                    imported += 1
                except Exception as exc:
                    failed.append({"emby_id": bs_id, "name": bs_name, "error": self._safe(exc)})

            return {**self._count_sync_states(), "imported": imported, "failed": failed}
        finally:
            _reconcile_all_lock.release()

    def resolve_conflict(self, collection_id: str, action: str) -> dict:
        """Resolve an open ``pending_conflict`` via 1-click ``accept_emby`` or ``keep_local``."""
        clean_id = validate_collection_id(collection_id)
        clean_action = str(action or "").strip().lower()
        if clean_action not in ("accept_emby", "keep_local"):
            raise EmbyValidationError("Ungültige Aktion (erwartet: 'accept_emby' oder 'keep_local').")

        with get_profile_operation_lock(clean_id):
            profile = get_collection(clean_id)
            conflict = profile.get("pending_conflict")
            if not isinstance(conflict, dict) or not conflict.get("kind"):
                raise EmbyValidationError("Für diese Sammlung liegt kein offener Konflikt vor.")
            kind = conflict["kind"]
            force_local = clean_action == "keep_local"

            if clean_action == "accept_emby":
                if kind == "emby_deleted":
                    return {"deleted_local": True, **delete_collection(clean_id, cleanup_nfos=True, delete_emby=False)}
                if kind in ("emby_renamed", "name_drift"):
                    new_name = str(conflict.get("emby_name") or "").strip()
                    if not new_name:
                        raise EmbyValidationError("Kein Emby-Sammlungsname im Konflikt vorhanden.")
                    update_collection(clean_id, {"name": new_name})
                    cur = get_collection(clean_id)
                    new_base = dict(cur["last_synced"], name=new_name) if cur.get("last_synced") else None
                    update_collection_sync_metadata(clean_id, pending_conflict=None, last_synced=new_base)
                elif kind in ("emby_removed_items", "emby_members_missing"):
                    rem_paths = {_canonical_path(it["nfo_path"]) for it in (conflict.get("removed_items") or []) if it.get("nfo_path")}
                    if kind == "emby_members_missing" and not rem_paths:
                        rem_paths = set(_canonical_nas_paths(profile))
                    for p in sorted(rem_paths):
                        if os.path.exists(p):
                            patch_nfo_collection_membership(p, remove_name=profile["name"])
                    kept_items = [it for it in profile["items"] if _canonical_path(it.get("nfo_path") or "") not in rem_paths]
                    new_base = (
                        dict(profile["last_synced"], item_paths=[p for p in profile["last_synced"]["item_paths"] if p not in rem_paths])
                        if profile.get("last_synced") else None
                    )
                    update_collection_sync_metadata(clean_id, items=kept_items, pending_conflict=None, last_synced=new_base)
                elif kind == "unlinked_collision":
                    target_eid = str(conflict.get("emby_id") or "").strip()
                    if not target_eid:
                        raise EmbyValidationError("Keine Emby-ID im Konflikt vorhanden.")
                    emby_name = str(conflict.get("emby_name") or "").strip()
                    upd_col = {**({"name": emby_name} if emby_name and emby_name.casefold() != profile["name"].casefold() else {}), **({"description": str(conflict["emby_description"]).strip()} if conflict.get("emby_description") else {})}
                    if upd_col:
                        update_collection(clean_id, upd_col)
                    if isinstance(t_bs := self._get_item_by_id(target_eid), dict) and t_bs.get("Type") == "BoxSet":
                        t_img = t_bs.get("ImageTags") if isinstance(t_bs.get("ImageTags"), dict) else {}
                        t_bds = t_bs.get("BackdropImageTags") if isinstance(t_bs.get("BackdropImageTags"), list) else []
                        for a_type, a_field, has_rem in (("cover", "cover_artwork_id", bool(t_img.get("Primary"))), ("backdrop", "backdrop_artwork_id", bool(t_bds))):
                            sv = self._adopt_emby_artwork(target_eid, clean_id, emby_name or profile["name"], a_type, remote_bd_count=len(t_bds), overwrite_local=True)[0] if has_rem else None
                            if sv is None and get_collection(clean_id).get(a_field):
                                delete_collection_artwork_file(clean_id, a_type)
                                update_collection_sync_metadata(clean_id, **{a_field: None})
                    update_collection_sync_metadata(clean_id, emby_id=target_eid, pending_conflict=None, last_synced=None)
            elif kind == "emby_deleted":
                update_collection_sync_metadata(clean_id, emby_id=None, last_synced=None, pending_conflict=None, sync_state="pending")
                force_local = False
            elif kind == "unlinked_collision":
                existing_eid = profile.get("emby_id")
                if existing_eid and conflict.get("local_profile_emby_id") and self._get_item_by_id(existing_eid) is not None:
                    update_collection_sync_metadata(clean_id, pending_conflict=None)
                else:
                    target_eid = str(conflict.get("emby_id") or "").strip() or None
                    update_collection_sync_metadata(clean_id, emby_id=target_eid, last_synced=None, pending_conflict=None)
            else:
                update_collection_sync_metadata(clean_id, pending_conflict=None)

            rec = self.reconcile_collection(clean_id, force_push_local=force_local)
            return {"deleted_local": False, "collection": get_collection(clean_id), "reconcile": rec}


def _resolve_emby_key(api_key: str | None = None) -> str:
    if api_key is not None:
        return str(api_key).strip()
    return str(load_env_keys().get("EMBY_API_KEY") or os.environ.get("EMBY_API_KEY", "")).strip()


def is_emby_connector_active(settings: dict | None = None, *, api_key: str | None = None) -> bool:
    cfg = settings if isinstance(settings, dict) else load_settings()
    return str(cfg.get("media_server") or "").strip().lower() == "emby" and bool(cfg.get("emby_enabled")) and bool(str(cfg.get("emby_url") or "").strip()) and bool(_resolve_emby_key(api_key))


def get_media_server_connector(settings: dict | None = None, *, api_key: str | None = None):
    """Factory returning ``EmbyConnector`` when configured & enabled, else ``NullMediaServerConnector``."""
    cfg = settings if isinstance(settings, dict) else load_settings()
    ms = str(cfg.get("media_server") or "").strip().lower()
    if ms in ("jellyfin", "plex"):
        return NullMediaServerConnector(ms, f"Connector für {ms.title()} noch nicht implementiert — Sammlungen laufen lokal per NFO.")
    if ms != "emby" or not bool(cfg.get("emby_enabled")):
        return NullMediaServerConnector("none", "Emby-Anbindung ist deaktiviert.")
    url, key = str(cfg.get("emby_url") or "").strip(), _resolve_emby_key(api_key)
    if not url or not key:
        return NullMediaServerConnector("emby", "Emby-URL oder EMBY_API_KEY ist noch nicht konfiguriert.")
    return EmbyConnector(url, key, allow_self_signed=bool(cfg.get("emby_allow_self_signed", False)), local_path_prefix=str(cfg.get("emby_local_path_prefix") or ""), remote_path_prefix=str(cfg.get("emby_remote_path_prefix") or ""))


def sanitize_emby_error_safe(text, explicit_key: str | None = None, *, fallback: str = _UNSANITIZABLE_EMBY_ERROR) -> str:
    """Sanitize Emby error text; return a fixed fallback without exception text if key lookup fails."""
    keys: list[str] = []
    if explicit_key is not None:
        if clean_explicit := str(explicit_key).strip():
            keys.append(clean_explicit)
    else:
        try:
            if env_key := str(load_env_keys().get("EMBY_API_KEY") or "").strip():
                keys.append(env_key)
        except Exception:
            return fallback
        if (proc_key := str(os.environ.get("EMBY_API_KEY") or "").strip()) and proc_key not in keys:
            keys.append(proc_key)
    try:
        cleaned = sanitize_emby_text(str(text or ""), keys[0] if keys else None)
        for extra_key in keys[1:]:
            cleaned = sanitize_emby_text(cleaned, extra_key)
        return cleaned
    except Exception:
        return fallback


def cancel_emby_background_sync() -> None:
    """Cancel any scheduled coalescing Emby background-sync timer (e.g. for clean test tearDown)."""
    global _bg_sync_timer, _bg_sync_gen
    with _bg_sync_lock:
        _bg_sync_gen += 1
        if _bg_sync_timer is not None:
            _bg_sync_timer.cancel()
            _bg_sync_timer = None

def _arm_bg_timer_unlocked(delay: float, gen: int, attempt: int, base_delay: float) -> None:
    global _bg_sync_timer
    if _bg_sync_timer is not None:
        _bg_sync_timer.cancel()
    timer = threading.Timer(delay, _run_emby_background_sync, args=(gen, attempt, base_delay))
    timer.daemon = True
    timer.start()
    _bg_sync_timer = timer

def _run_emby_background_sync(gen: int = 0, attempt: int = 0, base_delay: float = 25.0) -> None:
    global _bg_sync_timer
    with _bg_sync_lock:
        if gen != _bg_sync_gen:
            return
        _bg_sync_timer = None
    try:
        cfg = load_settings()
        if not is_emby_connector_active(cfg) or not bool(cfg.get("emby_auto_sync", True)):
            return
        connector = get_media_server_connector(cfg)
        if not isinstance(connector, EmbyConnector):
            return
        report = connector.reconcile_all(blocking=False) or {}
        still_open = bool(report.get("busy")) or int(report.get("pending") or 0) > 0
        if still_open and attempt < _BG_SYNC_MAX_RETRIES:
            next_delay = min(300.0, max(0.0, base_delay) * (2 ** (attempt + 1)))
            with _bg_sync_lock:
                if gen == _bg_sync_gen:
                    _arm_bg_timer_unlocked(next_delay, gen, attempt + 1, base_delay)
        elif int(report.get("pending") or 0) > 0:
            log_message(f"⚠️ [Emby] {int(report.get('pending') or 0)} Sammlung(en) auch nach automatischem Nachlauf noch ausstehend — Emby-Bibliotheksscan oder Pfad-Mapping prüfen.")
    except Exception as exc:
        log_message(f"⚠️ [Emby] Hintergrund-Abgleich fehlgeschlagen: {sanitize_emby_error_safe(exc)}")

def schedule_emby_background_sync(delay_seconds: float = 25.0) -> bool:
    """Schedule a coalescing daemon timer with bounded backoff to reconcile pending transfers."""
    global _bg_sync_gen
    cfg = load_settings()
    if not is_emby_connector_active(cfg) or not bool(cfg.get("emby_auto_sync", True)):
        return False
    delay = max(0.0, float(delay_seconds))
    with _bg_sync_lock:
        _bg_sync_gen += 1
        _arm_bg_timer_unlocked(delay, _bg_sync_gen, 0, delay)
    return True


def snapshot_profile_ids_for_nfo(nfo_path: str, *, log_fn=None) -> set[str]:
    """Capture profile IDs currently containing ``nfo_path`` (fast, never raises into callers)."""
    try:
        if not nfo_path or not is_emby_connector_active():
            return set()
        canonical = _canonical_path(nfo_path)
        return {p["id"] for p in list_collections() if any(_canonical_path(it.get("nfo_path") or "") == canonical for it in (p.get("items") or []))}
    except Exception as exc:
        (log_fn or log_message)(f"⚠️ [Emby] Sammlungs-Snapshot fehlgeschlagen (übersprungen): {sanitize_emby_error_safe(exc)}")
        return set()


def sync_media_item_with_emby_safe(nfo_path: str, *, media_type: str = "movie", title: str = "", previous_profile_ids: set[str] | None = None, log_fn=None) -> dict:
    """Best-effort hook after NAS transfer / NFO-Agent update using the single reconciler core."""
    effective_log = log_fn or log_message
    try:
        if not nfo_path or not is_emby_connector_active():
            return {"skipped": True}
        connector = get_media_server_connector()
        if not isinstance(connector, EmbyConnector):
            return {"skipped": True}
        canonical = _canonical_path(nfo_path)
        current_ids = {p["id"] for p in list_collections() if any(_canonical_path(it.get("nfo_path") or "") == canonical for it in (p.get("items") or []))}
        affected_ids = sorted(current_ids | set(previous_profile_ids or ()))
        if not affected_ids:
            return {"skipped": True}

        cached_items = boxsets = None
        notify_err = ""
        try:
            connector.notify_media_updated([canonical])
            cached_items = connector._fetch_library_media_items()
            boxsets = connector._list_boxsets()
        except (EmbyAuthError, EmbyConflictError) as perm_err:
            msg = connector._safe(perm_err)
            for pid in affected_ids:
                with get_profile_operation_lock(pid):
                    connector._mark_conflict(pid, msg)
            effective_log(f"⚠️ [Emby] Sammlungs-Abgleich abgelehnt: {msg}")
            return {"ok": False, "conflict": True, "error": msg}
        except EmbyError as exc:
            notify_err = connector._safe(exc)

        synced = pending = 0
        for pid in affected_ids:
            if notify_err:
                with get_profile_operation_lock(pid):
                    if connector._mark_pending(pid, notify_err):
                        pending += 1
                continue
            res = connector.reconcile_collection(pid, cached_items=cached_items, boxsets=boxsets)
            if res.get("state") == "synced":
                synced += 1
            elif res.get("state") == "pending":
                pending += 1

        if pending > 0:
            schedule_emby_background_sync()
        return {"ok": True, "synced": synced, "queued": pending}
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        effective_log(f"⚠️ [Emby] Nicht-blockierender Sammlungs-Hook fehlgeschlagen: {safe}")
        return {"ok": False, "error": safe}


def reconcile_profile_best_effort(collection_or_id: dict | str, *, only_if_linked: bool = False, force_artwork_types: set[str] | None = None) -> dict:
    """Single best-effort entry point for API profile/artwork updates (delegates to ``reconcile_collection``)."""
    try:
        pid = collection_or_id["id"] if isinstance(collection_or_id, dict) else str(collection_or_id or "").strip()
        if not pid:
            return {"skipped": True}
        with get_profile_operation_lock(pid):
            if not is_emby_connector_active():
                return {"skipped": True}
            try:
                current = get_collection(pid)
            except (CollectionNotFoundError, CollectionValidationError):
                return {"skipped": True}
            if only_if_linked and not current.get("emby_id"):
                return {"skipped": True}
            connector = get_media_server_connector()
            if not isinstance(connector, EmbyConnector):
                return {"skipped": True}
            return connector.reconcile_collection(pid, force_artwork_types=force_artwork_types)
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Best-Effort-Reconcile fehlgeschlagen: {safe}")
        return {"ok": False, "queued": False, "error": safe}


def delete_collection_in_emby_best_effort(profile: dict) -> dict:
    """Delete BoxSet in Emby or persist a delete tombstone (also when Emby is temporarily disabled, K1)."""
    try:
        if not isinstance(profile, dict) or not profile.get("emby_id"):
            return {"ok": True, "skipped": True}
        pid = str(profile.get("id") or "").strip()
        with (get_profile_operation_lock(pid) if pid else contextlib.nullcontext()):
            if not is_emby_connector_active():
                try:
                    add_delete_tombstone(pid, emby_id=profile.get("emby_id"), name=profile.get("name") or "", reason="Emby bei Löschung deaktiviert")
                    return {"ok": False, "queued": True, "reason": "Emby deaktiviert — Löschung vorgemerkt."}
                except PendingStoreError as store_err:
                    return {"ok": False, "queued": False, "error": sanitize_emby_error_safe(store_err)}
            connector = get_media_server_connector()
            if not isinstance(connector, EmbyConnector):
                return {"ok": False, "skipped": True, "reason": connector.reason}
            try:
                res = connector.delete_collection(profile)
                if res.get("ok") or res.get("not_found") or res.get("conflict"):
                    try:
                        clear_pending_for_profile(pid)
                    except PendingStoreError as store_err:
                        log_message(f"⚠️ [Emby] Tombstone-Bereinigung nach Löschung fehlgeschlagen: {connector._safe(store_err)}")
                return res
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                with contextlib.suppress(PendingStoreError):
                    clear_pending_for_profile(pid)
                return {"ok": False, "conflict": True, "queued": False, "error": connector._safe(perm_err)}
            except EmbyError as trans_err:
                msg = connector._safe(trans_err)
                try:
                    add_delete_tombstone(pid, emby_id=profile.get("emby_id"), name=profile.get("name") or "", reason="Emby-Löschung ausstehend", last_error=msg, token=connector.api_key)
                except PendingStoreError as store_err:
                    return {"ok": False, "queued": False, "error": f"{msg} ({connector._safe(store_err)})"}
                return {"ok": False, "queued": True, "error": msg}
            except PendingStoreError as store_err:
                return {"ok": False, "queued": False, "error": connector._safe(store_err)}
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Best-Effort-Sammlungs-Löschung fehlgeschlagen: {safe}")
        return {"ok": False, "queued": False, "error": safe}
