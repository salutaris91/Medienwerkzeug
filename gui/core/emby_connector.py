"""Emby media-server connector, NullConnector, factory, sync & import (ROADMAP #113)."""

from __future__ import annotations

import base64
import os
import xml.etree.ElementTree as ET

from gui.core.collection_artwork import (
    MAX_COLLECTION_ARTWORK_BYTES,
    process_and_save_artwork_bytes,
    read_collection_artwork_bytes,
    was_artwork_deleted,
)
from gui.core.collections import (
    CollectionNotFoundError,
    CollectionValidationError,
    TMDB_COLLECTION_ID_RE,
    _collections_lock,
    create_collection,
    get_collection,
    get_collection_with_state_revision,
    get_profile_operation_lock,
    list_collections,
    update_collection_sync_metadata,
)
from gui.core.emby_client import (
    EmbyAuthError,
    EmbyClient,
    EmbyConflictError,
    EmbyConnectionError,
    EmbyError,
    EmbyHttpError,
    EmbyNotFoundError,
    EmbyValidationError,
    sanitize_emby_text,
)
from gui.core.emby_pending import (
    PendingStoreError,
    clear_pending_and_mark_conflict,
    clear_pending_for_profile,
    enqueue_pending,
    enqueue_pending_and_set_state,
    get_pending_for_profile,
    list_pending_entries,
    pending_entry_key,
    reconcile_pending_and_sync_state,
    remove_pending_entry,
    remove_pending_keys,
    update_pending_attempt,
    update_pending_attempt_and_set_state,
)
from gui.core.helpers import log_message
from gui.core.persistence import load_env_keys, load_settings

_EMBY_DTO_LIST_FIELDS = ("Genres", "Tags", "TagItems", "LockedFields", "Studios", "People")
_UNSET = object()


def _norm_slash(path: str) -> str:
    clean = str(path or "").strip().replace("\\", "/")
    while "//" in clean:
        clean = clean.replace("//", "/")
    return clean.rstrip("/") if len(clean) > 1 else clean


def _path_stem(path: str) -> str:
    norm = _norm_slash(path)
    return os.path.splitext(os.path.basename(norm))[0].casefold() if norm else ""


def _profile_canonical_item_paths(profile: dict) -> set[str]:
    return {
        os.path.realpath(os.path.expanduser(it.get("nfo_path") or ""))
        for it in (profile.get("items") or [])
        if it.get("nfo_path")
    }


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
        nas_by_id = None
        nas_by_type = None
        for target in targets:
            if not isinstance(target, dict) or target.get("enabled") is False:
                continue
            raw_root = str(target.get("root_path") or target.get("path") or "").strip()
            if not raw_root:
                continue
            t_id = str(target.get("id") or "").strip()
            t_type = str(target.get("type") or "").strip().lower()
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
    empty_result = {
        "status": "no_match",
        "local_prefix": "",
        "remote_prefix": "",
        "examples": [],
        "candidates": [],
        "unmatched_categories": [],
    }
    if not isinstance(settings, dict) or not isinstance(emby_locations, list):
        return dict(empty_result)

    local_root, nas_target_id = _resolve_primary_nas_root(settings)
    if not local_root or local_root == "/":
        return dict(empty_result)

    clean_locs: list[str] = []
    seen_locs: set[str] = set()
    for raw_loc in emby_locations:
        if not isinstance(raw_loc, str):
            continue
        loc = _norm_slash(raw_loc)
        if not loc or loc == "/":
            continue
        loc_cf = loc.casefold()
        if loc_cf not in seen_locs:
            seen_locs.add(loc_cf)
            clean_locs.append(loc)
    if not clean_locs:
        return dict(empty_result)

    active_categories: list[tuple[str, str, list[str]]] = []
    for cat in settings.get("sync_categories") or []:
        if not isinstance(cat, dict) or cat.get("enabled") is False:
            continue
        cat_targets = cat.get("targets") if isinstance(cat.get("targets"), dict) else {}
        raw_sub = (
            cat_targets.get(nas_target_id)
            or cat_targets.get("nas")
            or cat.get("nas_sub")
            or ""
        )
        sub_norm = _norm_slash(str(raw_sub)).strip("/")
        if not sub_norm:
            continue
        sub_segs = [seg for seg in sub_norm.split("/") if seg and seg != "."]
        if not sub_segs or ".." in sub_segs:
            continue
        cat_name = str(cat.get("name") or sub_norm).strip() or sub_norm
        active_categories.append((cat_name, "/".join(sub_segs), sub_segs))
    if not active_categories:
        return dict(empty_result)

    by_remote_cf: dict[str, str] = {}
    examples_by_remote: dict[str, list[dict[str, str]]] = {}
    seen_examples_by_remote: dict[str, set[tuple[str, str]]] = {}

    for cat_name, _sub_norm, sub_segs in active_categories:
        sub_segs_cf = [seg.casefold() for seg in sub_segs]
        for loc in clean_locs:
            is_abs_posix = loc.startswith("/")
            loc_parts = [part for part in loc.split("/") if part]
            loc_parts_cf = [part.casefold() for part in loc_parts]
            for prefix_len in range(len(sub_segs), 0, -1):
                if len(loc_parts) <= prefix_len:
                    continue
                if loc_parts_cf[-prefix_len:] != sub_segs_cf[:prefix_len]:
                    continue
                rem_parts = loc_parts[:-prefix_len]
                rem_prefix = _norm_slash(("/" + "/".join(rem_parts)) if is_abs_posix else "/".join(rem_parts))
                if not rem_prefix or rem_prefix == "/":
                    continue
                rem_cf = rem_prefix.casefold()
                by_remote_cf.setdefault(rem_cf, rem_prefix)
                local_ex = f"{local_root}/{'/'.join(sub_segs[:prefix_len])}"
                ex_key = (local_ex.casefold(), loc.casefold())
                seen_ex = seen_examples_by_remote.setdefault(rem_cf, set())
                if ex_key not in seen_ex:
                    seen_ex.add(ex_key)
                    examples_by_remote.setdefault(rem_cf, []).append({
                        "category": cat_name,
                        "local_path": local_ex,
                        "emby_path": loc,
                    })
                break

    if not by_remote_cf:
        return dict(empty_result)

    if len(by_remote_cf) > 1:
        candidates = [
            {
                "local_prefix": local_root,
                "remote_prefix": rem_prefix,
                "examples": examples_by_remote.get(rem_cf, [])[:3],
            }
            for rem_cf, rem_prefix in by_remote_cf.items()
        ]
        return {
            "status": "ambiguous",
            "local_prefix": "",
            "remote_prefix": "",
            "examples": [],
            "candidates": candidates,
            "unmatched_categories": [],
        }

    rem_cf, remote_prefix = next(iter(by_remote_cf.items()))
    is_identical = local_root.casefold() == rem_cf
    mapped_base = local_root if is_identical else remote_prefix
    clean_locs_cf = [loc.casefold() for loc in clean_locs]

    unmatched_categories: list[str] = []
    seen_unmatched: set[str] = set()
    for cat_name, sub_norm, _sub_segs in active_categories:
        mapped_cat_cf = _norm_slash(f"{mapped_base}/{sub_norm}").casefold()
        covered = any(
            mapped_cat_cf == loc_cf or mapped_cat_cf.startswith(loc_cf + "/")
            for loc_cf in clean_locs_cf
        )
        if not covered and cat_name not in seen_unmatched:
            seen_unmatched.add(cat_name)
            unmatched_categories.append(cat_name)

    all_examples = examples_by_remote.get(rem_cf, [])
    picked_examples: list[dict[str, str]] = []
    seen_cats: set[str] = set()
    for ex in all_examples:
        if ex["category"] not in seen_cats:
            seen_cats.add(ex["category"])
            picked_examples.append(ex)
            if len(picked_examples) >= 3:
                break
    if len(picked_examples) < 3:
        for ex in all_examples:
            if ex not in picked_examples:
                picked_examples.append(ex)
                if len(picked_examples) >= 3:
                    break

    if is_identical:
        return {
            "status": "identical",
            "local_prefix": "",
            "remote_prefix": "",
            "examples": picked_examples,
            "candidates": [],
            "unmatched_categories": unmatched_categories,
        }
    return {
        "status": "detected",
        "local_prefix": local_root,
        "remote_prefix": remote_prefix,
        "examples": picked_examples,
        "candidates": [],
        "unmatched_categories": unmatched_categories,
    }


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


class NullMediaServerConnector:
    """No-op connector when Emby is disabled or another unimplemented server is selected."""

    def __init__(self, connector_id: str = "none", reason: str = "Emby-Anbindung ist deaktiviert."):
        self.connector_id, self.reason = connector_id, reason

    def health_check(self) -> dict:
        return {"ok": False, "connector_id": self.connector_id, "error": self.reason, "locations": []}

    def sync_collection(self, collection: dict) -> dict:
        return {"ok": False, "skipped": True, "reason": self.reason}

    def delete_collection(self, collection: dict) -> dict:
        return {"ok": False, "skipped": True, "reason": self.reason}

    def import_collection(self, collection: dict) -> dict:
        return {"ok": False, "skipped": True, "reason": self.reason}

    def push_artwork(self, collection: dict, artwork_type: str, jpeg_bytes: bytes) -> dict:
        return {"ok": False, "skipped": True, "reason": self.reason}

    def resolve_item(self, local_path: str) -> str | None:
        return None


class EmbyConnector:
    """Emby REST connector implementing ``CollectionMediaServerConnector``."""

    connector_id = "emby"

    def __init__(
        self,
        base_url: str,
        api_key: str,
        *,
        allow_self_signed: bool = False,
        local_path_prefix: str = "",
        remote_path_prefix: str = "",
        client: EmbyClient | None = None,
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
        server_name = self._safe(info.get("ServerName"))
        version = self._safe(info.get("Version"))
        server_id = self._safe(info.get("Id"))
        hint = " · ".join(p for p in (f"Emby {version}" if version else "Emby", server_name) if p)
        return server_name, version, server_id, hint

    def health_check(self) -> dict:
        server_name, version, server_id, hint = self._fetch_server_info()
        locations, seen = [], set()
        locations_error: str | None = None
        try:
            vfolders = self.client.request_json("GET", "/emby/Library/VirtualFolders")
            if not isinstance(vfolders, list):
                locations_error = "Ungültige Antwort von /emby/Library/VirtualFolders (Liste erwartet)."
            else:
                for folder in vfolders:
                    for loc in (folder.get("Locations") or []) if isinstance(folder, dict) else []:
                        clean_loc = self._safe(loc)
                        if clean_loc and clean_loc not in seen:
                            seen.add(clean_loc)
                            locations.append(clean_loc)
        except EmbyError as exc:
            locations_error = self._safe(exc) or "Bibliothekspfade konnten nicht von Emby geladen werden."
        if locations_error is not None:
            return {
                "ok": False,
                "partial": True,
                "connector_id": "emby",
                "server_name": server_name,
                "version": version,
                "server_id": server_id,
                "locations": [],
                "locations_ok": False,
                "locations_error": locations_error,
                "error": locations_error,
                "message": locations_error,
                "hint": hint,
            }
        return {
            "ok": True,
            "connector_id": "emby",
            "server_name": server_name,
            "version": version,
            "server_id": server_id,
            "locations": locations,
            "locations_ok": True,
            "locations_error": None,
            "hint": hint,
        }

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
            emby_p = self.map_local_to_emby_path(target)
            if emby_p and emby_p not in seen:
                seen.add(emby_p)
                updates.append({"Path": emby_p, "UpdateType": update_type})
        if not updates:
            return False
        self.client.request_json("POST", "/emby/Library/Media/Updated", json_body={"Updates": updates})
        return True

    def _fetch_library_media_items(self) -> list[dict]:
        resp = self.client.request_json(
            "GET", "/emby/Items",
            params={"Recursive": "true", "IncludeItemTypes": "Movie,Series", "Fields": "Path,ProviderIds,ProductionYear"},
        )
        items = resp.get("Items") if isinstance(resp, dict) else []
        return [it for it in items if isinstance(it, dict)] if isinstance(items, list) else []

    def resolve_item(self, local_path: str, *, media_type: str | None = None, title: str = "", cached_items: list[dict] | None = None) -> str | None:
        if not local_path:
            return None
        items = cached_items if cached_items is not None else self._fetch_library_media_items()
        if not items:
            return None
        is_series = media_type == "tvshow" or os.path.basename(local_path).lower() == "tvshow.nfo"
        expected = "Series" if is_series else "Movie"
        candidates = [it for it in items if str(it.get("Type") or "") == expected]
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
            emby_dir = _norm_slash(os.path.dirname(emby_target))
            target_stem = _path_stem(emby_target)
            same_dir = [it for it in candidates if _norm_slash(os.path.dirname(_norm_slash(it.get("Path") or ""))) == emby_dir]
            if target_stem and target_stem != "movie":
                stem_hits = [it for it in same_dir if _path_stem(it.get("Path") or "") == target_stem]
                if len(stem_hits) == 1:
                    return str(stem_hits[0]["Id"])
            elif target_stem == "movie" and len(same_dir) == 1:
                return str(same_dir[0]["Id"])

        nfo_hints = _extract_nfo_match_hints(local_path)
        local_pids = nfo_hints.get("provider_ids") or {}
        if local_pids:
            pid_hits = [
                it for it in candidates
                if any(_norm_pids(it.get("ProviderIds")).get(k) == v for k, v in local_pids.items())
            ]
            if len(pid_hits) == 1:
                return str(pid_hits[0]["Id"])

        lookup_title = (nfo_hints.get("title") or title or "").strip().casefold()
        lookup_year = str(nfo_hints.get("year") or "").strip()
        if lookup_title:
            title_hits = [
                it for it in candidates
                if str(it.get("Name") or "").strip().casefold() == lookup_title
                and (not lookup_year or not str(it.get("ProductionYear") or "").strip() or str(it.get("ProductionYear") or "").strip() == lookup_year)
            ]
            if len(title_hits) == 1:
                return str(title_hits[0]["Id"])
        return None

    def _get_item_by_id(self, emby_id: str) -> dict | None:
        try:
            resp = self.client.request_json("GET", "/emby/Items", params={"Ids": str(emby_id), "Fields": "Overview,ProviderIds,ImageTags"})
        except EmbyNotFoundError:
            return None
        if isinstance(resp, dict) and isinstance(resp.get("Items"), list):
            return next((it for it in resp["Items"] if isinstance(it, dict) and str(it.get("Id") or "") == str(emby_id)), None)
        return resp if isinstance(resp, dict) and str(resp.get("Id") or "") == str(emby_id) else None

    def _list_boxsets(self) -> list[dict]:
        resp = self.client.request_json(
            "GET", "/emby/Items",
            params={"Recursive": "true", "IncludeItemTypes": "BoxSet", "Fields": "Overview,ProviderIds,ImageTags,ChildCount"},
        )
        items = resp.get("Items") if isinstance(resp, dict) else []
        return [it for it in items if isinstance(it, dict)] if isinstance(items, list) else []

    def _find_boxset(self, *, emby_id: str | None = None, name: str | None = None) -> tuple[dict | None, bool]:
        stale_id = False
        if emby_id:
            item = self._get_item_by_id(emby_id)
            if item is not None:
                if item.get("Type") != "BoxSet":
                    raise EmbyConflictError(f"Emby-ID {emby_id} gehört zu keinem BoxSet (Typ: {item.get('Type')}).")
                return item, False
            stale_id = True
        if name:
            target = name.casefold()
            for boxset in self._list_boxsets():
                if str(boxset.get("Name") or "").strip().casefold() == target:
                    return boxset, stale_id
        return None, stale_id

    def _ensure_boxset(self, collection: dict, initial_item_ids: list[str] | None = None) -> tuple[str, bool]:
        """Always GET-check before POST /emby/Collections to prevent duplicate BoxSets (E1-AK4)."""
        existing, stale_id = self._find_boxset(emby_id=collection.get("emby_id"), name=collection.get("name"))
        if existing is not None:
            return str(existing["Id"]), stale_id
        params = {"Name": collection["name"]}
        if initial_item_ids:
            params["Ids"] = ",".join(initial_item_ids)
        created = self.client.request_json("POST", "/emby/Collections", params=params) or {}
        new_id = str(created.get("Id") or "").strip()
        if not new_id:
            raise EmbyConnectionError("Emby gab beim Anlegen der Sammlung keine ID zurück.")
        return new_id, stale_id

    def _update_boxset_metadata(self, boxset_id: str, collection: dict) -> None:
        """Full GET -> Merge -> POST BaseItemDto update for BoxSet Name/Overview/ProviderIds."""
        dto = self.client.request_json("GET", f"/emby/Users/{self._get_admin_user_id()}/Items/{boxset_id}")
        if not isinstance(dto, dict) or dto.get("Type") != "BoxSet":
            raise EmbyConflictError(f"Emby-Ziel {boxset_id} ist kein gültiges BoxSet — Update abgebrochen.")
        dto["Name"] = collection["name"]
        dto["Overview"] = collection.get("description") or ""
        dto["ProviderIds"] = dict(dto.get("ProviderIds")) if isinstance(dto.get("ProviderIds"), dict) else {}
        if collection.get("tmdb_collection_id"):
            dto["ProviderIds"]["Tmdb"] = str(collection["tmdb_collection_id"])
        for field in _EMBY_DTO_LIST_FIELDS:
            if dto.get(field) is None:
                dto[field] = []
        self.client.request_json("POST", f"/emby/Items/{boxset_id}", json_body=dto)

    def _mutate_items(self, method: str, boxset_id: str, item_ids: list[str]) -> None:
        clean_ids = [str(i).strip() for i in item_ids if str(i or "").strip()]
        if clean_ids:
            self.client.request_json(method, f"/emby/Collections/{boxset_id}/Items", params={"Ids": ",".join(clean_ids)})

    def assign_items(self, boxset_id: str, item_ids: list[str]) -> None:
        self._mutate_items("POST", boxset_id, item_ids)

    def remove_items(self, boxset_id: str, item_ids: list[str]) -> None:
        self._mutate_items("DELETE", boxset_id, item_ids)

    def push_artwork(self, collection: dict, artwork_type: str, jpeg_bytes: bytes) -> dict:
        emby_id = str(collection.get("emby_id") or "").strip()
        if not emby_id:
            raise EmbyNotFoundError("Sammlung hat noch keine Emby-ID.")
        image_type = "Primary" if artwork_type == "cover" else "Backdrop"
        self.client.request(
            "POST", f"/emby/Items/{emby_id}/Images/{image_type}",
            raw_body=base64.b64encode(jpeg_bytes), content_type="image/jpeg", accept="*/*",
        )
        return {"ok": True, "emby_id": emby_id, "image_type": image_type}

    def delete_artwork(self, collection: dict, artwork_type: str) -> dict:
        emby_id = str(collection.get("emby_id") or "").strip()
        if not emby_id:
            return {"ok": True, "skipped": True}
        ep = f"/emby/Items/{emby_id}/Images/Primary" if artwork_type == "cover" else f"/emby/Items/{emby_id}/Images/Backdrop/0"
        try:
            self.client.request("DELETE", ep, accept="*/*")
        except EmbyNotFoundError:
            return {"ok": True, "already_deleted": True}
        return {"ok": True}

    def _mark_conflict(self, profile_id: str, hint: str) -> None:
        if not profile_id:
            return
        try:
            update_collection_sync_metadata(profile_id, sync_state="conflict", connector_hint=self._safe(hint))
        except (CollectionNotFoundError, CollectionValidationError):
            pass

    def delete_collection(self, collection: dict) -> dict:
        """Delete a BoxSet ONLY after mandatory GET verification that ``Type == 'BoxSet'`` (E1-AK5)."""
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
        self.client.request("DELETE", f"/emby/Items/{verified_id}", accept="*/*")
        return {"ok": True, "deleted": True, "emby_id": verified_id}

    def _run_with_404_rebind(self, profile: dict, fn, *, initial_item_ids: list[str] | None = None) -> str:
        """Run ``fn(boxset_id)``; on 404 invalidate cached ``emby_id``, re-resolve/recreate, and retry once."""
        boxset_id, stale = self._ensure_boxset(profile, initial_item_ids=initial_item_ids)
        if stale:
            update_collection_sync_metadata(profile["id"], emby_id=boxset_id)
        try:
            fn(boxset_id)
            return boxset_id
        except EmbyNotFoundError:
            update_collection_sync_metadata(profile["id"], emby_id=None)
            boxset_id, _ = self._ensure_boxset(dict(profile, emby_id=None), initial_item_ids=initial_item_ids)
            fn(boxset_id)
            return boxset_id

    def sync_collection(self, collection: dict, *, cached_items: list[dict] | None = None, server_hint: str = "") -> dict:
        """Push a local collection profile (metadata, items, artwork) to Emby."""
        profile_id = collection["id"]
        with get_profile_operation_lock(profile_id):
            try:
                with _collections_lock:
                    profile, state_rev_before = get_collection_with_state_revision(profile_id)
                    snap_revs = {pending_entry_key(e): e.get("revision") for e in get_pending_for_profile(profile_id)}
            except (CollectionNotFoundError, CollectionValidationError):
                return {"ok": False, "skipped": True, "reason": "Sammlung wurde lokal gelöscht."}
            metadata_synced = False
            synced_item_paths: set[str] = set()
            synced_artwork_types: set[str] = set()
            boxset_id: str | None = profile.get("emby_id")
            try:
                items_cache = cached_items if cached_items is not None else self._fetch_library_media_items()
                resolved_ids, resolved_paths, unresolved_paths = [], [], []
                for item in profile.get("items") or []:
                    nfo_path = item.get("nfo_path") or ""
                    eid = self.resolve_item(nfo_path, media_type=item.get("media_type"), title=item.get("title") or "", cached_items=items_cache)
                    if eid:
                        if eid not in resolved_ids:
                            resolved_ids.append(eid)
                        if nfo_path:
                            resolved_paths.append(os.path.realpath(os.path.expanduser(nfo_path)))
                    elif nfo_path:
                        unresolved_paths.append(nfo_path)

                boxset_id = self._run_with_404_rebind(
                    profile, lambda bid: self._update_boxset_metadata(bid, profile), initial_item_ids=resolved_ids
                )
                metadata_synced = True
                meta_key = (profile_id, "sync_metadata", "")
                if meta_key in snap_revs:
                    remove_pending_entry(meta_key, expected_revision=snap_revs[meta_key])
                if resolved_ids:
                    self.assign_items(boxset_id, resolved_ids)
                    synced_item_paths.update(resolved_paths)
                    keys_to_clear = []
                    for rpath in resolved_paths:
                        for op_name in ("assign_item", "remove_item"):
                            k = (profile_id, op_name, rpath)
                            if k in snap_revs:
                                keys_to_clear.append(k)
                    if keys_to_clear:
                        remove_pending_keys(keys_to_clear, expected_revisions=snap_revs)
                for art_type, field in (("cover", "cover_artwork_id"), ("backdrop", "backdrop_artwork_id")):
                    if profile.get(field) and (art := read_collection_artwork_bytes(profile_id, art_type)) is not None:
                        self.push_artwork(dict(profile, emby_id=boxset_id), art_type, art[0])
                        synced_artwork_types.add(art_type)
                        art_keys = [
                            (profile_id, op_name, art_type)
                            for op_name in ("push_artwork", "delete_artwork")
                            if (profile_id, op_name, art_type) in snap_revs
                        ]
                        if art_keys:
                            remove_pending_keys(art_keys, expected_revisions=snap_revs)

                with _collections_lock:
                    evicted_self = False
                    for missing_path in unresolved_paths:
                        _, evicted = enqueue_pending(
                            "assign_item", profile_id, emby_id=boxset_id, item_path=missing_path,
                            reason="Titel in Emby noch nicht indexiert", token=self.api_key,
                        )
                        if profile_id in evicted:
                            evicted_self = True
                    if evicted_self:
                        return {"ok": False, "state": "conflict", "emby_id": boxset_id}
                    _rem_any, remaining_count, final_state = reconcile_pending_and_sync_state(
                        profile_id,
                        emby_id=boxset_id,
                        synced_hint=self._safe(server_hint or self._default_hint()),
                        pending_hint_fn=lambda n: f"{n} Eintrag/Einträge ausstehend",
                        expected_state_revision=state_rev_before,
                    )
                if final_state == "pending" or remaining_count > 0:
                    return {"ok": True, "state": "pending", "emby_id": boxset_id, "pending": remaining_count}
                return {"ok": True, "state": "synced", "emby_id": boxset_id}

            except (EmbyAuthError, EmbyConflictError) as perm_err:
                msg = self._safe(perm_err)
                clear_pending_and_mark_conflict(profile_id, hint=msg, clear_all=True)
                return {"ok": False, "state": "conflict", "error": msg}
            except EmbyError as trans_err:
                msg = self._safe(trans_err)
                try:
                    with _collections_lock:
                        evicted_self = False
                        if not metadata_synced:
                            _, ev = enqueue_pending("sync_metadata", profile_id, emby_id=boxset_id, reason="Emby-Abgleich fehlgeschlagen", last_error=msg, token=self.api_key)
                            evicted_self = evicted_self or (profile_id in ev)
                        for item in profile.get("items") or []:
                            raw_nfo = item.get("nfo_path") or ""
                            if not raw_nfo:
                                continue
                            canon = os.path.realpath(os.path.expanduser(raw_nfo))
                            if canon not in synced_item_paths:
                                _, ev = enqueue_pending("assign_item", profile_id, emby_id=boxset_id, item_path=canon, reason="Emby-Abgleich fehlgeschlagen", last_error=msg, token=self.api_key)
                                evicted_self = evicted_self or (profile_id in ev)
                        for art_type, field in (("cover", "cover_artwork_id"), ("backdrop", "backdrop_artwork_id")):
                            if profile.get(field) and art_type not in synced_artwork_types:
                                _, ev = enqueue_pending("push_artwork", profile_id, emby_id=boxset_id, artwork_type=art_type, reason="Emby-Abgleich fehlgeschlagen", last_error=msg, token=self.api_key)
                                evicted_self = evicted_self or (profile_id in ev)
                        if not evicted_self:
                            update_collection_sync_metadata(profile_id, sync_state="pending", connector_hint=msg)
                except PendingStoreError as store_err:
                    store_msg = self._safe(store_err)
                    update_collection_sync_metadata(profile_id, sync_state="conflict", connector_hint=store_msg)
                    return {"ok": False, "state": "conflict", "queued": False, "error": f"{msg} ({store_msg})"}
                if evicted_self:
                    return {"ok": False, "state": "conflict", "queued": False, "error": msg}
                return {"ok": False, "state": "pending", "queued": True, "error": msg}
            except PendingStoreError as store_err:
                store_msg = self._safe(store_err)
                update_collection_sync_metadata(profile_id, sync_state="conflict", connector_hint=store_msg)
                return {"ok": False, "state": "conflict", "queued": False, "error": store_msg}

    def _process_pending_entry(
        self, entry: dict, *, cached_items: list[dict], server_hint: str, conflicted_profiles: set[str] | None = None
    ) -> tuple[str, str]:
        key, op, profile_id, rev = pending_entry_key(entry), entry["op"], entry["profile_id"], entry.get("revision")
        conflicted = conflicted_profiles if conflicted_profiles is not None else set()
        with get_profile_operation_lock(profile_id):
            if op == "delete_collection":
                try:
                    res = self.delete_collection({"id": profile_id, "emby_id": entry.get("emby_id")})
                    if res.get("ok") or res.get("not_found") or res.get("skipped"):
                        remove_pending_entry(key, expected_revision=rev)
                        return ("done", "")
                    if res.get("conflict"):
                        remove_pending_entry(key, expected_revision=rev)
                        return ("conflict", res.get("reason") or "Emby-Löschkonflikt")
                    return ("pending", res.get("reason") or "Löschung ausstehend")
                except (EmbyAuthError, EmbyConflictError) as perm_err:
                    msg = self._safe(perm_err)
                    try:
                        remove_pending_entry(key, expected_revision=rev)
                    except PendingStoreError:
                        pass
                    return ("conflict", msg)
                except EmbyError as trans_err:
                    msg = self._safe(trans_err)
                    try:
                        update_pending_attempt(key, last_error=msg, token=self.api_key, expected_revision=rev)
                    except PendingStoreError as store_err:
                        return ("conflict", f"{msg} ({self._safe(store_err)})")
                    return ("pending", msg)
                except PendingStoreError as store_err:
                    return ("conflict", self._safe(store_err))
            try:
                profile, state_rev_before = get_collection_with_state_revision(profile_id)
            except (CollectionNotFoundError, CollectionValidationError):
                try:
                    remove_pending_entry(key, expected_revision=rev)
                except PendingStoreError as store_err:
                    return ("conflict", self._safe(store_err))
                return ("done", "")
            updated_boxset_id = _UNSET
            try:
                if op == "sync_metadata":
                    updated_boxset_id = self._run_with_404_rebind(profile, lambda bid: self._update_boxset_metadata(bid, profile))
                elif op in ("assign_item", "remove_item"):
                    item_path = entry.get("item_path") or ""
                    canon_item = os.path.realpath(os.path.expanduser(item_path)) if item_path else ""
                    local_paths = _profile_canonical_item_paths(profile)
                    # Reconcile pending op against current local desired state
                    if (op == "assign_item" and canon_item not in local_paths) or (
                        op == "remove_item" and (canon_item in local_paths or not profile.get("emby_id"))
                    ):
                        reconcile_pending_and_sync_state(
                            profile_id,
                            remove_entry_key=key,
                            remove_entry_revision=rev,
                            synced_hint=self._safe(server_hint),
                            only_if_removed=True,
                            conflicted=(profile_id in conflicted),
                            expected_state_revision=state_rev_before,
                        )
                        return ("done", "")
                    item_id = self.resolve_item(item_path, cached_items=cached_items)
                    if not item_id:
                        update_pending_attempt_and_set_state(
                            key, profile_id, last_error="Titel in Emby noch nicht indexiert",
                            token=self.api_key, expected_revision=rev,
                        )
                        return ("pending", "Titel in Emby noch nicht indexiert")
                    mutate = (lambda bid: self.assign_items(bid, [item_id])) if op == "assign_item" else (lambda bid: self.remove_items(bid, [item_id]))
                    try:
                        updated_boxset_id = self._run_with_404_rebind(profile, mutate, initial_item_ids=[item_id] if op == "assign_item" else None)
                    except EmbyNotFoundError:
                        # Re-resolve item via fresh library scan (path/ProviderIds) if item ID itself was stale
                        fresh_item_id = self.resolve_item(item_path, cached_items=self._fetch_library_media_items())
                        if not fresh_item_id:
                            update_pending_attempt_and_set_state(
                                key, profile_id, last_error="Titel in Emby nicht mehr gefunden (404)",
                                clear_emby_id=True, token=self.api_key, expected_revision=rev,
                            )
                            return ("pending", "Titel in Emby nicht mehr gefunden (404)")
                        fresh_mutate = (lambda bid: self.assign_items(bid, [fresh_item_id])) if op == "assign_item" else (lambda bid: self.remove_items(bid, [fresh_item_id]))
                        updated_boxset_id = self._run_with_404_rebind(dict(profile, emby_id=None), fresh_mutate, initial_item_ids=[fresh_item_id] if op == "assign_item" else None)
                elif op == "push_artwork":
                    art_type = entry.get("artwork_type") or "cover"
                    art_field = "cover_artwork_id" if art_type == "cover" else "backdrop_artwork_id"
                    if profile.get(art_field) and (art := read_collection_artwork_bytes(profile_id, art_type)) is not None:
                        updated_boxset_id = self._run_with_404_rebind(profile, lambda bid: self.push_artwork(dict(profile, emby_id=bid), art_type, art[0]))
                elif op == "delete_artwork":
                    art_type = entry.get("artwork_type") or "cover"
                    art_field = "cover_artwork_id" if art_type == "cover" else "backdrop_artwork_id"
                    if not profile.get(art_field):
                        self.delete_artwork(profile, art_type)

                reconcile_kwargs: dict = {
                    "remove_entry_key": key,
                    "remove_entry_revision": rev,
                    "synced_hint": self._safe(server_hint),
                    "only_if_removed": True,
                    "conflicted": (profile_id in conflicted),
                    "expected_state_revision": state_rev_before,
                }
                if updated_boxset_id is not _UNSET:
                    reconcile_kwargs["emby_id"] = updated_boxset_id
                reconcile_pending_and_sync_state(profile_id, **reconcile_kwargs)
                return ("done", "")
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                msg = self._safe(perm_err)
                clear_pending_and_mark_conflict(profile_id, hint=msg, remove_entry_key=key, remove_entry_revision=rev)
                return ("conflict", msg)
            except EmbyError as trans_err:
                msg = self._safe(trans_err)
                try:
                    update_pending_attempt_and_set_state(
                        key, profile_id, last_error=msg, token=self.api_key, expected_revision=rev, hint=msg,
                    )
                except PendingStoreError as store_err:
                    store_msg = self._safe(store_err)
                    update_collection_sync_metadata(profile_id, sync_state="conflict", connector_hint=store_msg)
                    return ("conflict", f"{msg} ({store_msg})")
                return ("pending", msg)
            except PendingStoreError as store_err:
                msg = self._safe(store_err)
                update_collection_sync_metadata(profile_id, sync_state="conflict", connector_hint=msg)
                return ("conflict", msg)

    def sync_all(self) -> dict:
        """Process all pending operations in creation order and sync remaining profiles."""
        failed: list[dict] = []
        try:
            _sn, _ver, _sid, hint = self._fetch_server_info()
            server_hint = hint or self._default_hint()
            cached_items = self._fetch_library_media_items()
        except (EmbyAuthError, EmbyConflictError) as perm_err:
            msg = self._safe(perm_err)
            affected = sorted({e["profile_id"] for e in list_pending_entries()})
            for pid in affected:
                with get_profile_operation_lock(pid):
                    clear_pending_and_mark_conflict(pid, hint=msg, clear_all=True)
                failed.append({"profile_id": pid, "error": msg})
            return {"synced": 0, "pending": 0, "conflict": len(affected), "failed": failed}
        except EmbyError as conn_err:
            return {"synced": 0, "pending": len(list_pending_entries()), "conflict": 0, "failed": [{"profile_id": None, "error": self._safe(conn_err)}]}

        conflicted_profiles: set[str] = set()
        for entry in list_pending_entries():
            outcome, err = self._process_pending_entry(
                entry, cached_items=cached_items, server_hint=server_hint, conflicted_profiles=conflicted_profiles
            )
            if outcome == "conflict":
                conflicted_profiles.add(entry["profile_id"])
            if outcome != "done" and err:
                failed.append({"profile_id": entry["profile_id"], "op": entry["op"], "error": err})

        counts = {"synced": 0, "pending": 0, "conflict": 0}
        for profile in list_collections():
            pid = profile["id"]
            with get_profile_operation_lock(pid):
                try:
                    with _collections_lock:
                        fresh_profile = get_collection(pid)
                        has_pending = bool(get_pending_for_profile(pid))
                except (CollectionNotFoundError, CollectionValidationError):
                    continue
                if (fresh_profile.get("sync_state") in ("local", "pending", "conflict") or not fresh_profile.get("emby_id")) and not has_pending and pid not in conflicted_profiles:
                    res = self.sync_collection(fresh_profile, cached_items=cached_items, server_hint=server_hint)
                    if not res.get("ok") and res.get("error"):
                        failed.append({"profile_id": pid, "name": fresh_profile["name"], "error": res["error"]})
                try:
                    state = get_collection(pid).get("sync_state")
                except (CollectionNotFoundError, CollectionValidationError):
                    state = None
                if state in counts:
                    counts[state] += 1
        return {**counts, "failed": failed}

    def _build_local_nfo_index(self) -> list[dict]:
        settings = load_settings()
        nas_root = str(settings.get("nas_root") or "").strip()
        if not nas_root or os.path.islink(nas_root) or not os.path.isdir(nas_root):
            return []
        nas_real = os.path.realpath(nas_root)
        roots = []
        for cat in settings.get("sync_categories") or []:
            sub = str((cat.get("targets") or {}).get("nas") or cat.get("nas_sub") or "").strip().lstrip("/")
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
                has_tvshow_nfo = any(
                    f.lower() == "tvshow.nfo" and not os.path.islink(os.path.join(walk_root, f))
                    for f in files
                )
                if has_tvshow_nfo:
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
                    if root_tag not in ("movie", "tvshow"):
                        continue
                    if low_name == "tvshow.nfo" and root_tag != "tvshow":
                        continue
                    if low_name != "tvshow.nfo" and root_tag == "tvshow":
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
        candidates = [entry for entry in local_index if (entry["media_type"] == "tvshow") == is_series]
        if not candidates:
            return None
        m_path = self.map_emby_to_local_path(str(member.get("Path") or ""))
        if is_series:
            m_dir = _norm_slash(m_path)
            if m_dir:
                dir_hits = [entry for entry in candidates if entry["dir_path"] == m_dir]
                if len(dir_hits) == 1:
                    return dir_hits[0]
        else:
            m_dir = _norm_slash(os.path.dirname(m_path)) if m_path else ""
            m_stem = _path_stem(m_path) if m_path else ""
            if m_dir:
                same_dir = [entry for entry in candidates if entry["dir_path"] == m_dir]
                if m_stem:
                    stem_hits = [entry for entry in same_dir if entry.get("stem") == m_stem]
                    if len(stem_hits) == 1:
                        return stem_hits[0]
                if len(same_dir) == 1 and same_dir[0].get("stem") == "movie":
                    return same_dir[0]

        m_pids = _norm_pids(member.get("ProviderIds"))
        if m_pids:
            pid_hits = [
                entry for entry in candidates
                if any(entry["provider_ids"].get(k) == v for k, v in m_pids.items())
            ]
            if len(pid_hits) == 1:
                return pid_hits[0]
        m_name, m_year = str(member.get("Name") or "").strip().casefold(), str(member.get("ProductionYear") or "").strip()
        if m_name:
            title_hits = [
                entry for entry in candidates
                if entry["title"].strip().casefold() == m_name and (not m_year or not entry["year"] or entry["year"] == m_year)
            ]
            if len(title_hits) == 1:
                return title_hits[0]
        return None

    def preview_import(self) -> dict:
        """Read-only preview of Emby BoxSets classified as ``new``, ``linked``, or ``conflict``."""
        local_profiles, local_index = list_collections(), self._build_local_nfo_index()
        by_emby = {p["emby_id"]: p for p in local_profiles if p.get("emby_id")}
        by_name = {p["name"].casefold(): p for p in local_profiles}
        by_tmdb = {p["tmdb_collection_id"]: p for p in local_profiles if p.get("tmdb_collection_id")}
        rows, summary = [], {"total": 0, "new": 0, "linked": 0, "conflict": 0}

        for boxset in self._list_boxsets():
            emby_id, name = str(boxset.get("Id") or "").strip(), str(boxset.get("Name") or "").strip()
            if not emby_id or not name:
                continue
            tmdb_id = _norm_pids(boxset.get("ProviderIds")).get("tmdb")
            if tmdb_id and not TMDB_COLLECTION_ID_RE.fullmatch(tmdb_id):
                tmdb_id = None
            m_resp = self.client.request_json("GET", "/emby/Items", params={"ParentId": emby_id, "Fields": "Path,ProviderIds,ProductionYear"})
            matched, unmatched = [], []
            for member in (m_resp.get("Items") if isinstance(m_resp, dict) else []) or []:
                if not isinstance(member, dict):
                    continue
                hit = self._match_emby_member_to_local(member, local_index)
                if hit:
                    matched.append({"emby_id": str(member.get("Id") or ""), "name": str(member.get("Name") or ""), "nfo_path": hit["nfo_path"], "media_type": hit["media_type"], "title": hit["title"]})
                else:
                    unmatched.append({"emby_id": str(member.get("Id") or ""), "name": str(member.get("Name") or ""), "type": str(member.get("Type") or ""), "emby_path": str(member.get("Path") or ""), "reason": "Kein passender lokaler Titel/NFO-Pfad gefunden"})

            if emby_id in by_emby:
                status, local_match = "linked", by_emby[emby_id]
            elif name.casefold() in by_name:
                status, local_match = "conflict", by_name[name.casefold()]
            elif tmdb_id and tmdb_id in by_tmdb:
                status, local_match = "conflict", by_tmdb[tmdb_id]
            else:
                status, local_match = "new", None

            summary["total"] += 1
            summary[status] += 1
            img_tags = boxset.get("ImageTags") if isinstance(boxset.get("ImageTags"), dict) else {}
            bd_tags = boxset.get("BackdropImageTags") if isinstance(boxset.get("BackdropImageTags"), list) else []
            rows.append({
                "emby_id": emby_id, "name": name, "description": str(boxset.get("Overview") or "").strip(),
                "tmdb_collection_id": tmdb_id, "status": status,
                "local_profile_id": local_match["id"] if local_match else None,
                "local_profile_name": local_match["name"] if local_match else None,
                "local_profile_emby_id": (local_match.get("emby_id") or None) if local_match else None,
                "local_profile_item_count": len(local_match.get("items") or []) if local_match else 0,
                "child_count": int(boxset.get("ChildCount") or len(matched) + len(unmatched)),
                "matched_items": matched, "unmatched_items": unmatched,
                "has_primary_image": bool(img_tags.get("Primary")), "has_backdrop_image": bool(bd_tags),
            })
        return {"collections": rows, "summary": summary}

    def _download_and_save_emby_image(self, emby_id: str, profile_id: str, artwork_type: str) -> str:
        ep = f"/emby/Items/{emby_id}/Images/Primary" if artwork_type == "cover" else f"/emby/Items/{emby_id}/Images/Backdrop/0"
        _s, _h, raw = self.client.request("GET", ep, accept="image/*", max_response_bytes=MAX_COLLECTION_ARTWORK_BYTES)
        return process_and_save_artwork_bytes(profile_id, artwork_type, raw)["artwork_id"]

    def import_collection(self, collection: dict) -> dict:
        return self.apply_import([collection])

    def apply_import(self, selections: list[dict]) -> dict:
        """Import or link selected Emby BoxSets without silently overwriting local fields."""
        if not isinstance(selections, list):
            raise EmbyValidationError("selections muss eine Liste sein.")
        _sn, _ver, _sid, hint = self._fetch_server_info()
        server_hint = hint or self._default_hint()
        by_emby = {row["emby_id"]: row for row in self.preview_import()["collections"]}
        report = {"imported": 0, "linked": 0, "skipped": 0, "artwork_imported": 0, "errors": []}

        for sel in selections:
            if not isinstance(sel, dict):
                continue
            emby_id, action = str(sel.get("emby_id") or "").strip(), str(sel.get("action") or "import").strip().lower()
            if action == "skip" or not emby_id:
                report["skipped"] += 1
                continue
            row = by_emby.get(emby_id)
            if row is None:
                report["errors"].append({"emby_id": emby_id, "error": "Emby-Sammlung nicht mehr gefunden."})
                continue
            new_items = [{"nfo_path": it["nfo_path"], "media_type": it["media_type"], "title": it["title"]} for it in row["matched_items"]]
            try:
                if action == "link" or row["status"] in ("linked", "conflict"):
                    target_id = str(sel.get("local_profile_id") or row.get("local_profile_id") or "").strip()
                    if not target_id:
                        report["skipped"] += 1
                        continue
                    with get_profile_operation_lock(target_id):
                        local = get_collection(target_id)
                        profile = update_collection_sync_metadata(
                            target_id, emby_id=emby_id, sync_state="synced", connector_hint=server_hint,
                            description=local["description"] or row["description"],
                            tmdb_collection_id=local["tmdb_collection_id"] or row["tmdb_collection_id"],
                            items=list(local["items"]) + new_items,
                        )
                        report["linked"] += 1
                        for flag, art_type, field in (("import_cover", "cover", "cover_artwork_id"), ("import_backdrop", "backdrop", "backdrop_artwork_id")):
                            if sel.get(flag) is True:
                                try:
                                    art_id = self._download_and_save_emby_image(emby_id, profile["id"], art_type)
                                    update_collection_sync_metadata(profile["id"], **{field: art_id})
                                    report["artwork_imported"] += 1
                                except Exception as art_exc:
                                    report["errors"].append({"emby_id": emby_id, "artwork_type": art_type, "error": self._safe(art_exc)})
                else:
                    created, _ = create_collection({"name": row["name"], "description": row["description"], "tmdb_collection_id": row["tmdb_collection_id"]})
                    with get_profile_operation_lock(created["id"]):
                        profile = update_collection_sync_metadata(created["id"], emby_id=emby_id, sync_state="synced", connector_hint=server_hint, items=new_items)
                        report["imported"] += 1
                        for flag, art_type, field in (("import_cover", "cover", "cover_artwork_id"), ("import_backdrop", "backdrop", "backdrop_artwork_id")):
                            if sel.get(flag) is True:
                                try:
                                    art_id = self._download_and_save_emby_image(emby_id, profile["id"], art_type)
                                    update_collection_sync_metadata(profile["id"], **{field: art_id})
                                    report["artwork_imported"] += 1
                                except Exception as art_exc:
                                    report["errors"].append({"emby_id": emby_id, "artwork_type": art_type, "error": self._safe(art_exc)})
            except Exception as exc:
                report["errors"].append({"emby_id": emby_id, "error": self._safe(exc)})
        return report


def _resolve_emby_key(api_key: str | None = None) -> str:
    if api_key is not None:
        return str(api_key).strip()
    return str(load_env_keys().get("EMBY_API_KEY") or os.environ.get("EMBY_API_KEY", "")).strip()


def is_emby_connector_active(settings: dict | None = None, *, api_key: str | None = None) -> bool:
    cfg = settings if isinstance(settings, dict) else load_settings()
    return (
        str(cfg.get("media_server") or "").strip().lower() == "emby"
        and bool(cfg.get("emby_enabled"))
        and bool(str(cfg.get("emby_url") or "").strip())
        and bool(_resolve_emby_key(api_key))
    )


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
    return EmbyConnector(
        url, key, allow_self_signed=bool(cfg.get("emby_allow_self_signed", False)),
        local_path_prefix=str(cfg.get("emby_local_path_prefix") or ""),
        remote_path_prefix=str(cfg.get("emby_remote_path_prefix") or ""),
    )


_UNSANITIZABLE_EMBY_ERROR = "Emby-Vorgang fehlgeschlagen (Details aus Sicherheitsgründen unterdrückt)."


def sanitize_emby_error_safe(
    text, explicit_key: str | None = None, *, fallback: str = _UNSANITIZABLE_EMBY_ERROR
) -> str:
    """Sanitize Emby error text; return a fixed fallback without exception text if key lookup fails."""
    keys: list[str] = []
    if explicit_key is not None:
        clean_explicit = str(explicit_key).strip()
        if clean_explicit:
            keys.append(clean_explicit)
    else:
        try:
            env_key = str(load_env_keys().get("EMBY_API_KEY") or "").strip()
            if env_key:
                keys.append(env_key)
        except Exception:
            return fallback
        proc_key = str(os.environ.get("EMBY_API_KEY") or "").strip()
        if proc_key and proc_key not in keys:
            keys.append(proc_key)
    try:
        cleaned = sanitize_emby_text(str(text or ""), keys[0] if keys else None)
        for extra_key in keys[1:]:
            cleaned = sanitize_emby_text(cleaned, extra_key)
        return cleaned
    except Exception:
        return fallback


_safe_sanitize = sanitize_emby_error_safe


def snapshot_profile_ids_for_nfo(nfo_path: str, *, log_fn=None) -> set[str]:
    """Capture profile IDs currently containing ``nfo_path`` (fast, never raises into callers)."""
    try:
        if not nfo_path or not is_emby_connector_active():
            return set()
        canonical = os.path.realpath(os.path.expanduser(nfo_path))
        return {p["id"] for p in list_collections() if any(os.path.realpath(it.get("nfo_path") or "") == canonical for it in (p.get("items") or []))}
    except Exception as exc:
        effective_log = log_fn or log_message
        effective_log(f"⚠️ [Emby] Sammlungs-Snapshot fehlgeschlagen (übersprungen): {_safe_sanitize(exc)}")
        return set()


def sync_media_item_with_emby_safe(
    nfo_path: str, *, media_type: str = "movie", title: str = "", previous_profile_ids: set[str] | None = None, log_fn=None
) -> dict:
    """Best-effort hook after NAS transfer / NFO-Agent update. Never raises into worker jobs."""
    effective_log = log_fn or log_message
    try:
        if not nfo_path or not is_emby_connector_active():
            return {"skipped": True}
        connector = get_media_server_connector()
        if not isinstance(connector, EmbyConnector):
            return {"skipped": True}
        canonical = os.path.realpath(os.path.expanduser(nfo_path))
        by_id = {p["id"]: p for p in list_collections()}
        current_ids = {pid for pid, p in by_id.items() if any(os.path.realpath(it.get("nfo_path") or "") == canonical for it in (p.get("items") or []))}
        removed_ids = set(previous_profile_ids or ()) - current_ids
        if not current_ids and not removed_ids:
            return {"skipped": True}

        emby_item_id, notify_err = None, ""
        try:
            connector.notify_media_updated([canonical])
            emby_item_id = connector.resolve_item(canonical, media_type=media_type, title=title, cached_items=connector._fetch_library_media_items())
        except (EmbyAuthError, EmbyConflictError) as perm_err:
            msg = connector._safe(perm_err)
            for pid in sorted(current_ids | removed_ids):
                with get_profile_operation_lock(pid):
                    try:
                        update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=msg)
                    except (CollectionNotFoundError, CollectionValidationError):
                        pass
            effective_log(f"⚠️ [Emby] Sammlungs-Abgleich abgelehnt: {msg}")
            return {"ok": False, "conflict": True, "error": msg}
        except EmbyError as exc:
            notify_err = connector._safe(exc)

        synced, queued = 0, 0
        for op, target_ids in (("assign_item", sorted(current_ids)), ("remove_item", sorted(removed_ids))):
            for pid in target_ids:
                with get_profile_operation_lock(pid):
                    try:
                        with _collections_lock:
                            profile, state_rev_before = get_collection_with_state_revision(pid)
                            pid_snap_revs = {pending_entry_key(e): e.get("revision") for e in get_pending_for_profile(pid)}
                    except (CollectionNotFoundError, CollectionValidationError):
                        continue
                    local_paths = _profile_canonical_item_paths(profile)
                    # Skip stale hook if local desired state already flipped before we acquired the lock
                    if (op == "assign_item" and canonical not in local_paths) or (
                        op == "remove_item" and canonical in local_paths
                    ):
                        continue
                    if op == "remove_item" and not profile.get("emby_id"):
                        try:
                            remove_pending_keys(
                                [(pid, "assign_item", canonical), (pid, "remove_item", canonical)],
                                expected_revisions=pid_snap_revs,
                            )
                        except PendingStoreError as store_err:
                            effective_log(f"⚠️ [Emby] Pending-Bereinigung fehlgeschlagen: {connector._safe(store_err)}")
                        continue
                    if notify_err or not emby_item_id:
                        reason = notify_err or "Titel in Emby noch nicht indexiert"
                        try:
                            enqueue_pending_and_set_state(
                                op, pid, emby_id=profile.get("emby_id"), item_path=canonical,
                                reason=reason, last_error=notify_err, token=connector.api_key, hint=reason,
                            )
                            queued += 1
                        except PendingStoreError as store_err:
                            store_msg = connector._safe(store_err)
                            update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=store_msg)
                            effective_log(f"⚠️ [Emby] Nachreich-Eintrag konnte nicht gespeichert werden: {store_msg}")
                        continue
                    try:
                        if op == "assign_item":
                            boxset_id = connector._run_with_404_rebind(profile, lambda bid: connector.assign_items(bid, [emby_item_id]), initial_item_ids=[emby_item_id])
                        else:
                            boxset_id = profile["emby_id"]
                            connector.remove_items(boxset_id, [emby_item_id])
                        try:
                            reconcile_pending_and_sync_state(
                                pid,
                                remove_keys=[(pid, "assign_item", canonical), (pid, "remove_item", canonical)],
                                expected_revisions=pid_snap_revs,
                                emby_id=boxset_id,
                                synced_hint=connector._default_hint(),
                                expected_state_revision=state_rev_before,
                            )
                        except PendingStoreError as store_err:
                            store_msg = connector._safe(store_err)
                            update_collection_sync_metadata(pid, emby_id=boxset_id, sync_state="conflict", connector_hint=store_msg)
                            effective_log(f"⚠️ [Emby] Pending-Bereinigung nach {op} fehlgeschlagen: {store_msg}")
                            continue
                        synced += 1
                    except (EmbyAuthError, EmbyConflictError) as perm_err:
                        update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=connector._safe(perm_err))
                    except EmbyError as exc:
                        msg = connector._safe(exc)
                        try:
                            enqueue_pending_and_set_state(
                                op, pid,
                                emby_id=None if isinstance(exc, EmbyNotFoundError) else profile.get("emby_id"),
                                item_path=canonical, reason=f"Emby-{op} ausstehend", last_error=msg,
                                token=connector.api_key, hint=msg,
                                clear_profile_emby_id=isinstance(exc, EmbyNotFoundError),
                            )
                            queued += 1
                        except PendingStoreError as store_err:
                            store_msg = connector._safe(store_err)
                            update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=store_msg)
                            effective_log(f"⚠️ [Emby] Nachreich-Eintrag konnte nicht gespeichert werden: {store_msg}")
        return {"ok": True, "synced": synced, "queued": queued}
    except Exception as exc:
        safe = _safe_sanitize(exc)
        effective_log(f"⚠️ [Emby] Nicht-blockierender Sammlungs-Hook fehlgeschlagen: {safe}")
        return {"ok": False, "error": safe}


def sync_profile_update_best_effort(collection: dict) -> dict:
    try:
        pid = str((collection or {}).get("id") or "").strip()
        if not pid:
            return {"skipped": True}
        with get_profile_operation_lock(pid):
            if not is_emby_connector_active():
                return {"skipped": True}
            try:
                current_profile = get_collection(pid)
            except (CollectionNotFoundError, CollectionValidationError):
                return {"skipped": True}
            if not current_profile.get("emby_id"):
                return {"skipped": True}
            connector = get_media_server_connector()
            return connector.sync_collection(current_profile) if isinstance(connector, EmbyConnector) else {"skipped": True}
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Best-Effort-Profil-Sync fehlgeschlagen: {safe}")
        return {"ok": False, "queued": False, "error": safe}


def push_collection_artwork_best_effort(
    collection: dict, artwork_type: str, jpeg_bytes: bytes, *, expected_state_revision: int | None = None
) -> dict:
    try:
        pid = str((collection or {}).get("id") or "").strip()
        if not pid:
            return {"skipped": True}
        with get_profile_operation_lock(pid):
            if not is_emby_connector_active():
                return {"skipped": True}
            connector = get_media_server_connector()
            if not isinstance(connector, EmbyConnector):
                return {"skipped": True}
            try:
                with _collections_lock:
                    current_profile, state_rev_before = get_collection_with_state_revision(pid)
                    pending_for_pid = get_pending_for_profile(pid)
                    snap_revs = {pending_entry_key(e): e.get("revision") for e in pending_for_pid}
                    disk_art = read_collection_artwork_bytes(pid, artwork_type)
                    art_deleted = was_artwork_deleted(pid, artwork_type)
            except (CollectionNotFoundError, CollectionValidationError):
                return {"ok": False, "skipped": True, "reason": "Sammlung wurde lokal gelöscht."}

            art_field = "cover_artwork_id" if artwork_type == "cover" else "backdrop_artwork_id"
            has_profile_art = bool(current_profile.get(art_field))
            rev_stale = expected_state_revision is not None and expected_state_revision != state_rev_before

            if not has_profile_art:
                if bool(collection.get(art_field)) or art_deleted or rev_stale:
                    return {"ok": True, "skipped": True, "stale": True}
                if disk_art is not None:
                    if jpeg_bytes != disk_art[0] and current_profile.get("sync_state") == "synced" and not pending_for_pid:
                        return {"ok": True, "skipped": True, "stale": True, "emby_id": current_profile.get("emby_id")}
                    effective_bytes = disk_art[0]
                else:
                    effective_bytes = jpeg_bytes
            elif disk_art is not None:
                disk_bytes = disk_art[0]
                if (jpeg_bytes != disk_bytes or rev_stale) and current_profile.get("sync_state") == "synced" and not pending_for_pid:
                    return {"ok": True, "skipped": True, "stale": True, "emby_id": current_profile.get("emby_id")}
                # Always push the authoritative current local disk artwork — never stale caller bytes.
                effective_bytes = disk_bytes
            else:
                if rev_stale or art_deleted:
                    return {"ok": True, "skipped": True, "stale": True}
                effective_bytes = jpeg_bytes
            try:
                boxset_id = connector._run_with_404_rebind(
                    current_profile, lambda bid: connector.push_artwork(dict(current_profile, emby_id=bid), artwork_type, effective_bytes)
                )
                reconcile_pending_and_sync_state(
                    pid,
                    remove_keys=[(pid, "push_artwork", artwork_type), (pid, "delete_artwork", artwork_type)],
                    expected_revisions=snap_revs,
                    emby_id=boxset_id,
                    synced_hint=connector._default_hint(),
                    expected_state_revision=state_rev_before,
                )
                return {"ok": True, "emby_id": boxset_id}
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                msg = connector._safe(perm_err)
                update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=msg)
                return {"ok": False, "conflict": True, "queued": False, "error": msg}
            except EmbyError as trans_err:
                msg = connector._safe(trans_err)
                try:
                    enqueue_pending_and_set_state(
                        "push_artwork", pid, emby_id=current_profile.get("emby_id"), artwork_type=artwork_type,
                        reason="Artwork-Push ausstehend", last_error=msg, token=connector.api_key, hint=msg,
                    )
                except PendingStoreError as store_err:
                    store_msg = connector._safe(store_err)
                    update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=store_msg)
                    return {"ok": False, "conflict": True, "queued": False, "error": f"{msg} ({store_msg})"}
                return {"ok": False, "queued": True, "error": msg}
            except PendingStoreError as store_err:
                store_msg = connector._safe(store_err)
                update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=store_msg)
                return {"ok": False, "conflict": True, "queued": False, "error": store_msg}
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Best-Effort-Artwork-Push fehlgeschlagen: {safe}")
        return {"ok": False, "queued": False, "error": safe}


def delete_collection_artwork_best_effort(
    collection: dict, artwork_type: str, *, expected_state_revision: int | None = None
) -> dict:
    try:
        pid = str((collection or {}).get("id") or "").strip()
        if not pid:
            return {"skipped": True}
        with get_profile_operation_lock(pid):
            try:
                with _collections_lock:
                    current_profile, state_rev_before = get_collection_with_state_revision(pid)
                    snap_revs = {pending_entry_key(e): e.get("revision") for e in get_pending_for_profile(pid)}
            except (CollectionNotFoundError, CollectionValidationError):
                return {"skipped": True}
            art_field = "cover_artwork_id" if artwork_type == "cover" else "backdrop_artwork_id"
            if (
                (expected_state_revision is not None and expected_state_revision != state_rev_before)
                or (collection.get(art_field) is None and current_profile.get(art_field) is not None)
            ):
                return {"ok": True, "skipped": True, "stale": True}
            if not is_emby_connector_active() or not current_profile.get("emby_id"):
                try:
                    remove_pending_keys(
                        [(pid, "push_artwork", artwork_type), (pid, "delete_artwork", artwork_type)],
                        expected_revisions=snap_revs,
                    )
                except PendingStoreError as store_err:
                    log_message(f"⚠️ [Emby] Pending-Artwork-Bereinigung fehlgeschlagen: {_safe_sanitize(store_err)}")
                return {"skipped": True}
            connector = get_media_server_connector()
            if not isinstance(connector, EmbyConnector):
                return {"skipped": True}
            try:
                connector.delete_artwork(current_profile, artwork_type)
                reconcile_pending_and_sync_state(
                    pid,
                    remove_keys=[(pid, "delete_artwork", artwork_type), (pid, "push_artwork", artwork_type)],
                    expected_revisions=snap_revs,
                    synced_hint=connector._default_hint(),
                    only_if_currently_pending=True,
                    expected_state_revision=state_rev_before,
                )
                return {"ok": True}
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                msg = connector._safe(perm_err)
                update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=msg)
                return {"ok": False, "conflict": True, "queued": False, "error": msg}
            except EmbyError as trans_err:
                msg = connector._safe(trans_err)
                try:
                    enqueue_pending_and_set_state(
                        "delete_artwork", pid, emby_id=current_profile.get("emby_id"), artwork_type=artwork_type,
                        reason="Artwork-Löschung ausstehend", last_error=msg, token=connector.api_key, hint=msg,
                    )
                except PendingStoreError as store_err:
                    store_msg = connector._safe(store_err)
                    update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=store_msg)
                    return {"ok": False, "conflict": True, "queued": False, "error": f"{msg} ({store_msg})"}
                return {"ok": False, "queued": True, "error": msg}
            except PendingStoreError as store_err:
                store_msg = connector._safe(store_err)
                update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=store_msg)
                return {"ok": False, "conflict": True, "queued": False, "error": store_msg}
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Best-Effort-Artwork-Löschung fehlgeschlagen: {safe}")
        return {"ok": False, "queued": False, "error": safe}


def delete_collection_in_emby_best_effort(profile: dict) -> dict:
    try:
        if not isinstance(profile, dict) or not profile.get("emby_id"):
            return {"ok": True, "skipped": True}
        pid = str(profile.get("id") or "").strip()
        lock = get_profile_operation_lock(pid) if pid else None
        if lock is not None:
            lock.acquire()
        try:
            if not is_emby_connector_active():
                return {"ok": False, "skipped": True}
            connector = get_media_server_connector()
            if not isinstance(connector, EmbyConnector):
                return {"ok": False, "skipped": True, "reason": connector.reason}
            try:
                res = connector.delete_collection(profile)
                if res.get("ok") or res.get("not_found") or res.get("conflict"):
                    try:
                        clear_pending_for_profile(profile["id"])
                    except PendingStoreError as store_err:
                        log_message(f"⚠️ [Emby] Pending-Bereinigung nach Löschung fehlgeschlagen: {connector._safe(store_err)}")
                return res
            except (EmbyAuthError, EmbyConflictError) as perm_err:
                try:
                    clear_pending_for_profile(profile["id"])
                except PendingStoreError:
                    pass
                return {"ok": False, "conflict": True, "queued": False, "error": connector._safe(perm_err)}
            except EmbyError as trans_err:
                msg = connector._safe(trans_err)
                try:
                    enqueue_pending("delete_collection", profile["id"], emby_id=profile.get("emby_id"), reason="Emby-Löschung ausstehend", last_error=msg, token=connector.api_key)
                except PendingStoreError as store_err:
                    return {"ok": False, "queued": False, "error": f"{msg} ({connector._safe(store_err)})"}
                return {"ok": False, "queued": True, "error": msg}
            except PendingStoreError as store_err:
                return {"ok": False, "queued": False, "error": connector._safe(store_err)}
        finally:
            if lock is not None:
                lock.release()
    except Exception as exc:
        safe = sanitize_emby_error_safe(exc)
        log_message(f"⚠️ [Emby] Best-Effort-Sammlungs-Löschung fehlgeschlagen: {safe}")
        return {"ok": False, "queued": False, "error": safe}
