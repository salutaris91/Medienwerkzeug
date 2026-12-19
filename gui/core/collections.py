"""Hardened local collection-profile store and canonical reverse index (ROADMAP #112/#118)."""

from __future__ import annotations

from datetime import datetime, timezone
import os
import re
import threading
from typing import Protocol, runtime_checkable
import unicodedata
import uuid
import xml.etree.ElementTree as ET

from gui.core.emby_client import sanitize_emby_text
from gui.core.helpers import is_path_allowed, log_message
from gui.core.nfo_mutation import (
    NfoConflictError,
    extract_nfo_collections,
    make_nfo_fingerprint,
    normalize_nfo_collections,
    patch_nfo_fields,
)
from gui.core.persistence import (
    get_data_dir_path,
    load_settings,
    read_json_file,
    write_json_file,
)


UUID_V4_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)
TMDB_COLLECTION_ID_RE = re.compile(r"^\d{1,12}$")
ARTWORK_ID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}_(cover|backdrop)$"
)
SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")
_NAME_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")
_DESC_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_HINT_SECRET_RE = re.compile(r"(?i)(?:api_key\s*=|x-emby-token|[?&]token\s*=)")
_RULE_HYPHEN_RE = re.compile(r"[\u2010-\u2015\u2212]")
_RULE_WS_RE = re.compile(r"\s+")

VALID_SYNC_STATES = {"local", "pending", "synced", "conflict"}
VALID_MEDIA_TYPES = {"movie", "doku", "tvshow"}
VALID_CONFLICT_KINDS = frozenset({
    "emby_removed_items",
    "emby_renamed",
    "name_drift",
    "unlinked_collision",
    "emby_members_missing",
    "emby_deleted",
})

MAX_NAME_LENGTH = 200
MAX_DESCRIPTION_LENGTH = 2000
MAX_CONNECTOR_HINT_LENGTH = 240
MAX_MATCH_TAGS, MAX_MATCH_TAG_LENGTH = 60, 80
MAX_MATCH_TERMS, MAX_MATCH_TERM_LENGTH = 60, 80
MAX_EXCLUDE_GENRES, MAX_EXCLUDE_GENRE_LENGTH = 20, 60
_RULE_PAYLOAD_KEYS = ("match_tags", "match_terms", "media_types", "exclude_genres", "add_match_tag", "add_match_term")

_UNSET = object()

# Fixed lock hierarchy: _reconcile_all_lock -> profile_op_lock(pid) -> _collections_lock -> _pending_lock.
_collections_lock = threading.RLock()
_profile_op_locks_guard = threading.Lock()
_profile_op_locks: dict[str, threading.RLock] = {}


def get_profile_operation_lock(profile_id: str) -> threading.RLock:
    """Return the per-profile operation RLock (acquired before ``_collections_lock``)."""
    key = str(profile_id or "").strip()
    with _profile_op_locks_guard:
        lock = _profile_op_locks.get(key)
        if lock is None:
            lock = threading.RLock()
            _profile_op_locks[key] = lock
        return lock


class CollectionValidationError(ValueError):
    """Raised when collection input or ID fails schema/security validation (HTTP 400)."""


class CollectionNotFoundError(KeyError):
    """Raised when a collection UUID does not exist (HTTP 404)."""


class CollectionConflictError(RuntimeError):
    """Raised when a collection name collides case-insensitively (HTTP 409)."""


@runtime_checkable
class MediaServerConnector(Protocol):
    """Interface hook for downstream media-server synchronization (ROADMAP #113)."""

    connector_id: str

    def sync_collection(self, collection: dict) -> dict:
        """Push or reconcile a local collection profile with the external media server."""
        ...

    def delete_collection(self, collection: dict) -> dict:
        """Delete or unlink a collection on the external media server."""
        ...

    def health_check(self) -> dict:
        """Report connectivity and configuration readiness."""
        ...


@runtime_checkable
class CollectionMediaServerConnector(MediaServerConnector, Protocol):
    """Extended media-server connector protocol for Emby operations (ROADMAP #113/#118)."""

    def push_artwork(self, collection: dict, artwork_type: str, jpeg_bytes: bytes) -> dict:
        """Push validated JPEG artwork (cover/backdrop) to the external media server."""
        ...

    def resolve_item(self, local_path: str) -> str | None:
        """Resolve a local NFO/media path to an external media-server item ID."""
        ...


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def get_collections_dir_path() -> str:
    """Return the hardened collections storage directory under ``data/collections``."""
    return os.path.join(get_data_dir_path(), "collections")


def _ensure_collections_dir() -> str:
    collections_dir = get_collections_dir_path()
    os.makedirs(collections_dir, mode=0o700, exist_ok=True)
    try:
        os.chmod(collections_dir, 0o700)
    except OSError:
        pass
    return collections_dir


def validate_collection_id(collection_id: str) -> str:
    """Validate that ``collection_id`` is a strict lowercase UUID-v4 string."""
    if not isinstance(collection_id, str) or not UUID_V4_RE.fullmatch(collection_id):
        raise CollectionValidationError("Ungültige Sammlungs-ID (UUID v4 erwartet).")
    return collection_id


def _resolve_collection_path(collection_id: str, *, ensure_dir: bool = False) -> str:
    """Validate UUID-v4 and enforce ``realpath``/``commonpath`` confinement."""
    clean_id = validate_collection_id(collection_id)
    collections_dir = _ensure_collections_dir() if ensure_dir else get_collections_dir_path()
    base_real = os.path.realpath(collections_dir)
    raw_candidate = os.path.join(base_real, f"{clean_id}.json")
    if os.path.islink(raw_candidate):
        raise CollectionValidationError("Ungültiger Sammlungs-Pfad (Symlink nicht erlaubt).")
    candidate_real = os.path.realpath(raw_candidate)
    try:
        if (
            os.path.commonpath([base_real, candidate_real]) != base_real
            or os.path.dirname(candidate_real) != base_real
        ):
            raise CollectionValidationError("Sammlungs-Pfad liegt außerhalb des erlaubten Verzeichnisses.")
    except ValueError as error:
        raise CollectionValidationError("Sammlungs-Pfad liegt außerhalb des erlaubten Verzeichnisses.") from error
    return candidate_real


def _validate_name(raw_name) -> str:
    if not isinstance(raw_name, str):
        raise CollectionValidationError("Sammlungsname muss eine Zeichenkette sein.")
    cleaned = _NAME_CONTROL_RE.sub("", raw_name).strip()
    if not cleaned:
        raise CollectionValidationError("Sammlungsname darf nicht leer sein.")
    if len(cleaned) > MAX_NAME_LENGTH:
        raise CollectionValidationError(
            f"Sammlungsname darf maximal {MAX_NAME_LENGTH} Zeichen lang sein."
        )
    return cleaned


def _validate_description(raw_description) -> str:
    if raw_description is None:
        return ""
    if not isinstance(raw_description, str):
        raise CollectionValidationError("Beschreibung muss eine Zeichenkette sein.")
    normalized = raw_description.replace("\r\n", "\n").replace("\r", "\n")
    cleaned = _DESC_CONTROL_RE.sub("", normalized).strip()
    if len(cleaned) > MAX_DESCRIPTION_LENGTH:
        raise CollectionValidationError(
            f"Beschreibung darf maximal {MAX_DESCRIPTION_LENGTH} Zeichen lang sein."
        )
    return cleaned


def _validate_tmdb_collection_id(raw_value) -> str | None:
    if raw_value is None or raw_value == "":
        return None
    if isinstance(raw_value, bool) or not isinstance(raw_value, (str, int)):
        raise CollectionValidationError("Ungültige TMDb-Sammlungs-ID (1–12 Ziffern erwartet).")
    cleaned = str(raw_value).strip()
    if not cleaned:
        return None
    if not TMDB_COLLECTION_ID_RE.fullmatch(cleaned):
        raise CollectionValidationError("Ungültige TMDb-Sammlungs-ID (1–12 Ziffern erwartet).")
    return cleaned


def _normalize_optional_str(raw_value) -> str | None:
    if raw_value is None:
        return None
    cleaned = _NAME_CONTROL_RE.sub("", str(raw_value)).strip()
    return cleaned or None


def validate_connector_hint(raw_hint) -> str:
    """Validate single-line connector hint and reject URL/header token patterns."""
    if raw_hint is None:
        return ""
    if not isinstance(raw_hint, str):
        raise CollectionValidationError("connector_hint muss eine Zeichenkette sein.")
    cleaned = _NAME_CONTROL_RE.sub(" ", raw_hint).strip()
    if _HINT_SECRET_RE.search(cleaned):
        raise CollectionValidationError("connector_hint darf keine Token- oder API-Key-Muster enthalten.")
    if len(cleaned) > MAX_CONNECTOR_HINT_LENGTH:
        cleaned = cleaned[:MAX_CONNECTOR_HINT_LENGTH].rstrip()
    return cleaned


def validate_profile_artwork_id(raw_value, *, expected_type: str | None = None) -> str | None:
    """Strictly validate ``cover_artwork_id`` / ``backdrop_artwork_id`` (UUID-v4 + suffix)."""
    if raw_value is None or raw_value == "":
        return None
    if not isinstance(raw_value, str) or not ARTWORK_ID_RE.fullmatch(raw_value):
        raise CollectionValidationError("Ungültige Artwork-ID im Sammlungsprofil.")
    if expected_type and not raw_value.endswith(f"_{expected_type}"):
        raise CollectionValidationError(f"Artwork-ID passt nicht zum Typ '{expected_type}'.")
    return raw_value


def _validate_sha256(raw_value) -> str | None:
    if raw_value is None or raw_value == "":
        return None
    if not isinstance(raw_value, str) or not SHA256_HEX_RE.fullmatch(cleaned := raw_value.strip().lower()):
        raise CollectionValidationError("Ungültiger SHA-256-Hash.")
    return cleaned


def _sanitize_conflict_str(raw_value, *, max_len: int = MAX_NAME_LENGTH, multiline: bool = False) -> str:
    text = sanitize_emby_text(str(raw_value or ""))
    text = _DESC_CONTROL_RE.sub("", text.replace("\r\n", "\n").replace("\r", "\n")).strip() if multiline else _NAME_CONTROL_RE.sub(" ", text).strip()
    return text[:max_len].rstrip() if len(text) > max_len else text


def validate_last_synced(raw_value) -> dict | None:
    """Validate and canonicalize a ``last_synced`` baseline snapshot dict (or ``None``)."""
    if raw_value is None:
        return None
    if not isinstance(raw_value, dict):
        raise CollectionValidationError("last_synced muss ein Objekt oder null sein.")
    emby_id = _normalize_optional_str(raw_value.get("emby_id"))
    if not emby_id:
        raise CollectionValidationError("last_synced.emby_id darf nicht leer sein.")
    raw_paths = [] if raw_value.get("item_paths") is None else raw_value.get("item_paths")
    if not isinstance(raw_paths, list):
        raise CollectionValidationError("last_synced.item_paths muss eine Liste sein.")
    canon_paths = {
        real_p for p in raw_paths
        if isinstance(p, str) and p.strip()
        and not _is_under_outbox(real_p := os.path.realpath(os.path.expanduser(p.strip())))
    }
    mw_locked_raw = raw_value.get("mw_locked", False)
    if not isinstance(mw_locked_raw, bool):
        raise CollectionValidationError("last_synced.mw_locked muss ein Boolean sein.")
    return {
        "emby_id": emby_id,
        "name": _validate_name(raw_value.get("name", "")),
        "description": _validate_description(raw_value.get("description", "")),
        "tmdb_collection_id": _validate_tmdb_collection_id(raw_value.get("tmdb_collection_id")),
        "cover_sha256": _validate_sha256(raw_value.get("cover_sha256")),
        "backdrop_sha256": _validate_sha256(raw_value.get("backdrop_sha256")),
        "item_paths": sorted(canon_paths),
        "mw_locked": mw_locked_raw,
        "synced_at": _normalize_optional_str(raw_value.get("synced_at")) or _utc_now_iso(),
    }


def validate_pending_conflict(raw_value) -> dict | None:
    """Validate and token-sanitize a ``pending_conflict`` dict (or ``None``)."""
    if raw_value is None:
        return None
    if not isinstance(raw_value, dict):
        raise CollectionValidationError("pending_conflict muss ein Objekt oder null sein.")
    kind = str(raw_value.get("kind") or "").strip()
    if kind not in VALID_CONFLICT_KINDS:
        raise CollectionValidationError(f"Ungültiger Konflikt-Typ: {kind}")
    emby_name = _sanitize_conflict_str(raw_value["emby_name"], max_len=MAX_NAME_LENGTH) or None if raw_value.get("emby_name") is not None else None
    emby_desc = _sanitize_conflict_str(raw_value["emby_description"], max_len=MAX_DESCRIPTION_LENGTH, multiline=True) if raw_value.get("emby_description") is not None else None
    emby_tmdb = _safe_validate(lambda: _validate_tmdb_collection_id(raw_value.get("emby_tmdb_collection_id")), None)
    removed_items: list[dict] = []
    seen_removed: set[str] = set()
    for entry in (raw_value.get("removed_items") or [])[:500] if isinstance(raw_value.get("removed_items"), list) else []:
        if not isinstance(entry, dict) or not (raw_p := str(entry.get("nfo_path") or "").strip()):
            continue
        canon_p = os.path.realpath(os.path.expanduser(raw_p))
        if canon_p in seen_removed:
            continue
        seen_removed.add(canon_p)
        mt = str(entry.get("media_type") or "movie").strip().lower()
        removed_items.append({
            "nfo_path": canon_p,
            "title": _sanitize_conflict_str(entry.get("title"), max_len=MAX_NAME_LENGTH),
            "media_type": mt if mt in VALID_MEDIA_TYPES else "movie",
        })
    raw_cc = raw_value.get("emby_child_count")
    try:
        child_count = None if raw_cc is None or isinstance(raw_cc, bool) else max(0, int(raw_cc))
    except (TypeError, ValueError):
        child_count = None
    return {
        "kind": kind,
        "summary": _sanitize_conflict_str(raw_value.get("summary"), max_len=400),
        "emby_id": _normalize_optional_str(raw_value.get("emby_id")),
        "emby_name": emby_name,
        "emby_description": emby_desc,
        "emby_tmdb_collection_id": emby_tmdb,
        "removed_items": removed_items,
        "local_profile_emby_id": _normalize_optional_str(raw_value.get("local_profile_emby_id")),
        "emby_child_count": child_count,
        "detected_at": _normalize_optional_str(raw_value.get("detected_at")) or _utc_now_iso(),
    }


_RULE_SPEC = (("match_tags", MAX_MATCH_TAGS, MAX_MATCH_TAG_LENGTH), ("match_terms", MAX_MATCH_TERMS, MAX_MATCH_TERM_LENGTH), ("exclude_genres", MAX_EXCLUDE_GENRES, MAX_EXCLUDE_GENRE_LENGTH))


def _validate_rule_token(raw_value, *, field_name: str, max_length: int) -> str:
    if not isinstance(raw_value, str) or _NAME_CONTROL_RE.search(raw_value):
        raise CollectionValidationError(f"Ungültiger Wert in {field_name}.")
    cleaned = _RULE_WS_RE.sub(" ", _RULE_HYPHEN_RE.sub("-", unicodedata.normalize("NFKC", raw_value))).strip()
    if len(cleaned) > max_length:
        raise CollectionValidationError(f"Eintrag in {field_name} darf maximal {max_length} Zeichen lang sein.")
    return cleaned


def _validate_rule_list(raw_value, *, field_name: str, max_items: int, max_length: int) -> list[str]:
    if not isinstance(raw_value, list) or len(raw_value) > max_items:
        raise CollectionValidationError(f"{field_name} muss eine Liste mit max. {max_items} Einträgen sein.")
    out, seen = [], set()
    for entry in raw_value:
        if (cleaned := _validate_rule_token(entry, field_name=field_name, max_length=max_length)) and cleaned.casefold() not in seen:
            seen.add(cleaned.casefold()); out.append(cleaned)
    return out


def _validate_media_types(raw_value) -> list[str]:
    if not isinstance(raw_value, list):
        raise CollectionValidationError("media_types muss eine Liste sein.")
    out, seen = [], set()
    for entry in raw_value:
        if not isinstance(entry, str) or _NAME_CONTROL_RE.search(entry) or (cleaned := entry.strip().lower()) not in VALID_MEDIA_TYPES:
            raise CollectionValidationError("Ungültiger Medientyp in media_types (erlaubt: movie, doku, tvshow).")
        if cleaned not in seen:
            seen.add(cleaned); out.append(cleaned)
    return out


def _extract_rule_fields(payload: dict, base: dict | None = None) -> dict:
    b = base or {}
    res = {fn: (_validate_rule_list(payload[fn], field_name=fn, max_items=mn, max_length=ml) if fn in payload else list(b.get(fn) or [])) for fn, mn, ml in _RULE_SPEC}
    res["media_types"] = _validate_media_types(payload["media_types"]) if "media_types" in payload else list(b.get("media_types") or [])
    for k, fn, mn, ml in (("add_match_tag", "match_tags", MAX_MATCH_TAGS, MAX_MATCH_TAG_LENGTH), ("add_match_term", "match_terms", MAX_MATCH_TERMS, MAX_MATCH_TERM_LENGTH)):
        if k in payload:
            if not (tok := _validate_rule_token(payload[k], field_name=fn, max_length=ml)):
                raise CollectionValidationError(f"{fn} darf nicht leer sein.")
            if all(it.casefold() != tok.casefold() for it in res[fn]):
                if len(res[fn]) >= mn: raise CollectionValidationError(f"{fn} darf maximal {mn} Einträge enthalten.")
                res[fn].append(tok)
    if "rules_configured" in payload and not isinstance(payload["rules_configured"], bool):
        raise CollectionValidationError("rules_configured muss ein Boolean sein.")
    res["rules_configured"] = True if any(k in payload for k in _RULE_PAYLOAD_KEYS) else (payload["rules_configured"] if "rules_configured" in payload else bool(b.get("rules_configured", False)))
    return res


def _normalize_items(raw_items) -> list[dict]:
    """Normalize and deduplicate canonical reverse-index entries by ``realpath(nfo_path)``."""
    if not isinstance(raw_items, list):
        return []
    deduped: list[dict] = []
    seen_index: dict[str, int] = {}
    for entry in raw_items:
        if not isinstance(entry, dict):
            continue
        raw_path = str(entry.get("nfo_path") or "").strip()
        if not raw_path:
            continue
        canonical_path = os.path.realpath(os.path.expanduser(raw_path))
        media_type = str(entry.get("media_type") or "movie").strip().lower()
        normalized_entry = {
            "nfo_path": canonical_path,
            "media_type": media_type if media_type in VALID_MEDIA_TYPES else "movie",
            "title": _NAME_CONTROL_RE.sub("", str(entry.get("title") or "")).strip(),
            "updated_at": str(entry.get("updated_at") or "").strip() or _utc_now_iso(),
        }
        if canonical_path in seen_index:
            deduped[seen_index[canonical_path]] = normalized_entry
        else:
            seen_index[canonical_path] = len(deduped)
            deduped.append(normalized_entry)
    return deduped


def _safe_validate(fn, default):
    try:
        return fn()
    except CollectionValidationError:
        return default


def _normalize_stored_profile(raw: dict, fallback_id: str) -> dict | None:
    """Validate and normalize a profile dict loaded from disk."""
    if not isinstance(raw, dict):
        return None
    profile_id = raw.get("id") or fallback_id
    if not isinstance(profile_id, str) or not UUID_V4_RE.fullmatch(profile_id):
        return None
    try:
        name = _validate_name(raw.get("name", ""))
        description = _validate_description(raw.get("description", ""))
        tmdb_col_id = _validate_tmdb_collection_id(raw.get("tmdb_collection_id"))
    except CollectionValidationError:
        return None

    created_at = str(raw.get("created_at") or "").strip() or _utc_now_iso()
    updated_at = str(raw.get("updated_at") or "").strip() or created_at
    sync_state = str(raw.get("sync_state") or "local").strip().lower()
    if sync_state not in VALID_SYNC_STATES:
        sync_state = "local"

    raw_hint = _NAME_CONTROL_RE.sub(" ", str(raw.get("connector_hint") or "")).strip()
    if _HINT_SECRET_RE.search(raw_hint):
        raw_hint = ""
    elif len(raw_hint) > MAX_CONNECTOR_HINT_LENGTH:
        raw_hint = raw_hint[:MAX_CONNECTOR_HINT_LENGTH].rstrip()

    return {
        "id": profile_id,
        "name": name,
        "description": description,
        "tmdb_collection_id": tmdb_col_id,
        "created_at": created_at,
        "updated_at": updated_at,
        "emby_id": _normalize_optional_str(raw.get("emby_id")),
        "sync_state": sync_state,
        "connector_hint": raw_hint,
        "cover_artwork_id": _safe_validate(lambda: validate_profile_artwork_id(raw.get("cover_artwork_id"), expected_type="cover"), None),
        "backdrop_artwork_id": _safe_validate(lambda: validate_profile_artwork_id(raw.get("backdrop_artwork_id"), expected_type="backdrop"), None),
        "last_synced": _safe_validate(lambda: validate_last_synced(raw.get("last_synced")), None),
        "pending_conflict": _safe_validate(lambda: validate_pending_conflict(raw.get("pending_conflict")), None),
        **{fn: _safe_validate(lambda f=fn, n=mn, l=ml: _validate_rule_list(raw.get(f), field_name=f, max_items=n, max_length=l), []) for fn, mn, ml in _RULE_SPEC},
        "media_types": _safe_validate(lambda: _validate_media_types(raw.get("media_types")), []),
        "rules_configured": raw["rules_configured"] if isinstance(raw.get("rules_configured"), bool) else False,
        "items": _normalize_items(raw.get("items")),
    }


def _load_all_unlocked() -> list[dict]:
    collections_dir = get_collections_dir_path()
    if not os.path.isdir(collections_dir):
        return []
    base_real = os.path.realpath(collections_dir)
    loaded: list[dict] = []
    try:
        entries = os.listdir(base_real)
    except OSError as error:
        log_message(f"⚠️ [Sammlungen] Ordner konnte nicht gelesen werden: {error}")
        return []

    for filename in entries:
        if not filename.endswith(".json"):
            continue
        stem = filename[:-5]
        if not UUID_V4_RE.fullmatch(stem):
            continue
        file_path = os.path.join(base_real, filename)
        if os.path.islink(file_path) or not os.path.isfile(file_path):
            continue
        real_path = os.path.realpath(file_path)
        try:
            if os.path.commonpath([base_real, real_path]) != base_real:
                continue
        except ValueError:
            continue
        raw_data = read_json_file(real_path, _collections_lock, default_data=None)
        profile = _normalize_stored_profile(raw_data, stem)
        if profile is not None:
            loaded.append(profile)

    loaded.sort(key=lambda item: item["name"].casefold())
    loaded.sort(key=lambda item: item["updated_at"], reverse=True)
    return loaded


def _save_profile_unlocked(profile: dict) -> bool:
    file_path = _resolve_collection_path(profile["id"], ensure_dir=True)
    return write_json_file(file_path, _collections_lock, profile)


def _is_under_outbox(nfo_path: str) -> bool:
    """Return True if ``nfo_path`` resolves inside the configured ``outbox_dir``."""
    try:
        settings = load_settings()
    except Exception:
        return False
    outbox_dir = str(settings.get("outbox_dir") or "").strip()
    if not outbox_dir:
        return False
    try:
        outbox_real = os.path.realpath(os.path.expanduser(outbox_dir))
        target_real = os.path.realpath(os.path.expanduser(nfo_path))
        return os.path.commonpath([outbox_real, target_real]) == outbox_real
    except ValueError:
        return False


def _is_regular_allowed_nfo(nfo_path: str) -> bool:
    if not nfo_path or os.path.islink(nfo_path) or not os.path.isfile(nfo_path):
        return False
    return is_path_allowed(nfo_path)


def patch_nfo_collection_membership(
    nfo_path: str,
    *,
    add_entry: dict | None = None,
    remove_name: str | None = None,
    rename_from: str | None = None,
) -> tuple[bool, str]:
    """Fingerprint-guarded ``<set>`` NFO writer with 1 automatic retry on ``NfoConflictError``."""
    for attempt in range(2):
        if not _is_regular_allowed_nfo(nfo_path):
            return False, "NFO-Pfad nicht erlaubt oder kein reguläres File."
        try:
            fp = make_nfo_fingerprint(nfo_path)
            existing_sets = extract_nfo_collections(nfo_path, strict=True)
        except (OSError, ET.ParseError, ValueError) as read_err:
            return False, str(read_err)

        updated_sets: list[dict] = []
        changed = False
        if rename_from is not None:
            old_cf = rename_from.casefold()
            new_name = str((add_entry or {}).get("name") or "").strip()
            new_tmdb = (add_entry or {}).get("tmdb_collection_id")
            if not new_name:
                return False, "Zielname für Umbenennung fehlt."
            seen: set[str] = set()
            for entry in existing_sets:
                if entry["name"].casefold() == old_cf:
                    cand = {"name": new_name, "tmdb_collection_id": new_tmdb or entry.get("tmdb_collection_id")}
                    changed = True
                else:
                    cand = entry
                if cand["name"].casefold() not in seen:
                    seen.add(cand["name"].casefold())
                    updated_sets.append(cand)
        elif remove_name is not None:
            target_cf = remove_name.casefold()
            updated_sets = [e for e in existing_sets if e["name"].casefold() != target_cf]
            changed = len(updated_sets) != len(existing_sets)
        elif add_entry is not None:
            add_name = str(add_entry.get("name") or "").strip()
            add_tmdb = add_entry.get("tmdb_collection_id")
            if not add_name:
                return False, "Sammlungsname für Eintrag fehlt."
            add_cf = add_name.casefold()
            found = False
            for entry in existing_sets:
                if entry["name"].casefold() == add_cf:
                    found = True
                    if add_tmdb and not entry.get("tmdb_collection_id"):
                        updated_sets.append({"name": entry["name"], "tmdb_collection_id": add_tmdb})
                        changed = True
                    else:
                        updated_sets.append(entry)
                else:
                    updated_sets.append(entry)
            if not found:
                updated_sets.append({"name": add_name, "tmdb_collection_id": add_tmdb})
                changed = True
        else:
            return True, "unchanged"

        if not changed:
            return True, "unchanged"
        try:
            return patch_nfo_fields(
                nfo_path,
                {"collections": updated_sets, "collections_explicit": True},
                expected_fingerprint=fp,
                create_backup=True,
            )
        except NfoConflictError as conflict_err:
            if attempt == 0:
                continue
            return False, str(conflict_err)
    return False, "NFO-Konflikt nach Wiederholung."


def list_collections() -> list[dict]:
    """Return all saved collection profiles sorted by ``updated_at`` desc, ``name`` asc."""
    with _collections_lock:
        return _load_all_unlocked()


def get_collection(collection_id: str) -> dict:
    """Load a single collection profile by UUID-v4."""
    with _collections_lock:
        file_path = _resolve_collection_path(collection_id, ensure_dir=False)
        if not os.path.isfile(file_path):
            raise CollectionNotFoundError(f"Sammlung '{collection_id}' nicht gefunden.")
        raw_data = read_json_file(file_path, _collections_lock, default_data=None)
        profile = _normalize_stored_profile(raw_data, collection_id)
        if profile is None:
            raise CollectionNotFoundError(f"Sammlung '{collection_id}' nicht gefunden.")
        return profile


def create_collection(payload: dict) -> tuple[dict, bool]:
    """Create a new collection profile or return an existing one when ``if_exists='return'``.

    Returns ``(profile, created)`` where ``created`` is ``True`` for HTTP 201 and
    ``False`` for idempotent HTTP 200 reuse.
    """
    if not isinstance(payload, dict):
        raise CollectionValidationError("Ungültiger JSON-Body: Objekt erwartet.")

    name = _validate_name(payload.get("name"))
    description = _validate_description(payload.get("description", ""))
    tmdb_col_id = _validate_tmdb_collection_id(payload.get("tmdb_collection_id"))
    rule_fields = _extract_rule_fields(payload)
    if_exists = str(payload.get("if_exists") or "").strip().lower()

    with _collections_lock:
        existing_profiles = _load_all_unlocked()
        matched = None
        if if_exists == "return" and tmdb_col_id:
            for profile in existing_profiles:
                if profile.get("tmdb_collection_id") == tmdb_col_id:
                    matched = profile
                    break
        if matched is None:
            name_folded = name.casefold()
            for profile in existing_profiles:
                if profile["name"].casefold() == name_folded:
                    matched = profile
                    break

        if matched is not None:
            if if_exists == "return":
                if tmdb_col_id and not matched.get("tmdb_collection_id"):
                    matched["tmdb_collection_id"] = tmdb_col_id
                    matched["updated_at"] = _utc_now_iso()
                    if not _save_profile_unlocked(matched):
                        raise OSError("Sammlungs-Profil konnte nicht gespeichert werden.")
                return matched, False
            raise CollectionConflictError(
                f"Eine Sammlung mit dem Namen „{matched['name']}“ existiert bereits."
            )

        now = _utc_now_iso()
        new_profile = {
            "id": str(uuid.uuid4()),
            "name": name,
            "description": description,
            "tmdb_collection_id": tmdb_col_id,
            "created_at": now,
            "updated_at": now,
            "emby_id": None,
            "sync_state": "local",
            "connector_hint": "",
            "cover_artwork_id": None,
            "backdrop_artwork_id": None,
            "last_synced": None,
            "pending_conflict": None,
            **rule_fields,
            "items": [],
        }
        if not _save_profile_unlocked(new_profile):
            raise OSError("Sammlungs-Profil konnte nicht gespeichert werden.")
        return new_profile, True


def update_collection(collection_id: str, payload: dict) -> dict:
    """Update a collection profile and propagate renames across indexed NFO files."""
    if not isinstance(payload, dict):
        raise CollectionValidationError("Ungültiger JSON-Body: Objekt erwartet.")

    clean_id = validate_collection_id(collection_id)
    with get_profile_operation_lock(clean_id):
        with _collections_lock:
            profile = get_collection(clean_id)
            old_name = profile["name"]
            new_name = _validate_name(payload["name"]) if "name" in payload else old_name
            new_description = _validate_description(payload["description"]) if "description" in payload else profile["description"]
            new_tmdb_col_id = _validate_tmdb_collection_id(payload["tmdb_collection_id"]) if "tmdb_collection_id" in payload else profile["tmdb_collection_id"]
            new_rule_fields = _extract_rule_fields(payload, base=profile)

            new_name_folded = new_name.casefold()
            for other in _load_all_unlocked():
                if other["id"] != profile["id"] and other["name"].casefold() == new_name_folded:
                    raise CollectionConflictError(f"Eine Sammlung mit dem Namen „{other['name']}“ existiert bereits.")

            meta_changed = (
                old_name != new_name
                or profile["description"] != new_description
                or profile["tmdb_collection_id"] != new_tmdb_col_id
            )
            profile["name"] = new_name
            profile["description"] = new_description
            profile["tmdb_collection_id"] = new_tmdb_col_id
            profile.update(new_rule_fields)
            profile["updated_at"] = _utc_now_iso()
            if meta_changed and profile.get("emby_id") and profile.get("sync_state") in ("local", "synced"):
                profile["sync_state"] = "pending"
            if not _save_profile_unlocked(profile):
                raise OSError("Sammlungs-Profil konnte nicht gespeichert werden.")
            items_snapshot = list(profile["items"])

        # Run NFO I/O outside global _collections_lock while profile_op_lock serializes this profile.
        patched_nfo_count = 0
        unpatched_paths: list[str] = []
        if old_name != new_name:
            cleaned_items: list[dict] = []
            for item in items_snapshot:
                nfo_path = item["nfo_path"]
                if not os.path.exists(nfo_path):
                    if _is_under_outbox(nfo_path):
                        continue
                    cleaned_items.append(item)
                    unpatched_paths.append(nfo_path)
                    continue
                cleaned_items.append(item)
                ok, msg = patch_nfo_collection_membership(
                    nfo_path,
                    rename_from=old_name,
                    add_entry={"name": new_name, "tmdb_collection_id": new_tmdb_col_id},
                )
                if ok:
                    if msg != "unchanged":
                        patched_nfo_count += 1
                else:
                    log_message(f"⚠️ [Sammlungen] NFO-Umbenennung fehlgeschlagen ({nfo_path}): {msg}")
                    unpatched_paths.append(nfo_path)
            if len(cleaned_items) != len(items_snapshot):
                with _collections_lock:
                    profile = get_collection(clean_id)
                    profile["items"] = cleaned_items
                    if not _save_profile_unlocked(profile):
                        raise OSError("Sammlungs-Profil konnte nicht gespeichert werden.")

        return {
            "collection": profile,
            "patched_nfo_count": patched_nfo_count,
            "unpatched_paths": unpatched_paths,
            "emby_meta_changed": meta_changed,
        }


def update_collection_sync_metadata(
    collection_id: str,
    *,
    emby_id=_UNSET,
    sync_state=_UNSET,
    connector_hint=_UNSET,
    cover_artwork_id=_UNSET,
    backdrop_artwork_id=_UNSET,
    items=_UNSET,
    description=_UNSET,
    tmdb_collection_id=_UNSET,
    last_synced=_UNSET,
    pending_conflict=_UNSET,
) -> dict:
    """Atomically update connector/artwork/baseline metadata on an existing collection profile."""
    with _collections_lock:
        profile = get_collection(collection_id)
        if emby_id is not _UNSET:
            profile["emby_id"] = _normalize_optional_str(emby_id)
        if sync_state is not _UNSET:
            clean_state = str(sync_state or "").strip().lower()
            if clean_state not in VALID_SYNC_STATES:
                raise CollectionValidationError(f"Ungültiger sync_state: {sync_state}")
            profile["sync_state"] = clean_state
        if connector_hint is not _UNSET:
            profile["connector_hint"] = validate_connector_hint(connector_hint)
        if cover_artwork_id is not _UNSET:
            profile["cover_artwork_id"] = validate_profile_artwork_id(cover_artwork_id, expected_type="cover")
        if backdrop_artwork_id is not _UNSET:
            profile["backdrop_artwork_id"] = validate_profile_artwork_id(backdrop_artwork_id, expected_type="backdrop")
        if items is not _UNSET:
            profile["items"] = _normalize_items(items)
        if description is not _UNSET:
            profile["description"] = _validate_description(description)
        if tmdb_collection_id is not _UNSET:
            profile["tmdb_collection_id"] = _validate_tmdb_collection_id(tmdb_collection_id)
        if last_synced is not _UNSET:
            profile["last_synced"] = validate_last_synced(last_synced)
        if pending_conflict is not _UNSET:
            profile["pending_conflict"] = validate_pending_conflict(pending_conflict)

        profile["updated_at"] = _utc_now_iso()
        if not _save_profile_unlocked(profile):
            raise OSError("Sammlungs-Profil konnte nicht gespeichert werden.")
        return profile


def delete_collection(
    collection_id: str,
    *,
    cleanup_nfos: bool = True,
    delete_emby: bool = False,
) -> dict:
    """Delete a collection profile (and its ``.bak``/artwork) after optionally cleaning indexed NFOs."""
    clean_id = validate_collection_id(collection_id)
    with get_profile_operation_lock(clean_id):
        with _collections_lock:
            file_path = _resolve_collection_path(clean_id, ensure_dir=False)
            profile = get_collection(clean_id)

        cleaned_nfo_count = 0
        unpatched_paths: list[str] = []
        if cleanup_nfos is not False:
            for item in profile["items"]:
                nfo_path = item["nfo_path"]
                if not os.path.exists(nfo_path):
                    if _is_under_outbox(nfo_path):
                        continue
                    unpatched_paths.append(nfo_path)
                    continue
                ok, msg = patch_nfo_collection_membership(nfo_path, remove_name=profile["name"])
                if ok:
                    if msg != "unchanged":
                        cleaned_nfo_count += 1
                else:
                    log_message(f"⚠️ [Sammlungen] NFO-Bereinigung fehlgeschlagen ({nfo_path}): {msg}")
                    unpatched_paths.append(nfo_path)

        with _collections_lock:
            for candidate in (file_path, file_path + ".bak"):
                if os.path.exists(candidate) and not os.path.islink(candidate):
                    try:
                        os.unlink(candidate)
                    except OSError as error:
                        log_message(f"⚠️ [Sammlungen] Datei konnte nicht gelöscht werden ({candidate}): {error}")
                        if candidate == file_path:
                            raise

            try:
                from gui.core.collection_artwork import delete_all_artwork_for_collection
                delete_all_artwork_for_collection(clean_id)
            except Exception as art_err:
                log_message(f"⚠️ [Sammlungen] Lokales Artwork konnte nicht bereinigt werden: {art_err}")

            if not delete_emby:
                try:
                    from gui.core.emby_pending import clear_pending_for_profile
                    clear_pending_for_profile(clean_id)
                except Exception:
                    pass

        result = {"cleaned_nfo_count": cleaned_nfo_count, "unpatched_paths": unpatched_paths}
        if delete_emby:
            try:
                from gui.core.emby_connector import delete_collection_in_emby_best_effort
                result["emby_delete"] = delete_collection_in_emby_best_effort(profile)
            except Exception as emby_err:
                try:
                    from gui.core.emby_connector import sanitize_emby_error_safe
                    safe_msg = sanitize_emby_error_safe(emby_err)
                except Exception:
                    safe_msg = "Emby-Löschung fehlgeschlagen (Details aus Sicherheitsgründen unterdrückt)."
                log_message(f"⚠️ [Sammlungen] Emby-Löschung fehlgeschlagen: {safe_msg}")
                result["emby_delete"] = {"ok": False, "queued": False, "error": safe_msg}
        return result


def sync_media_collections(
    nfo_path: str,
    collections,
    *,
    media_type: str = "movie",
    title: str = "",
) -> int:
    """Synchronize canonical reverse-index ``items[]`` for ``nfo_path`` across profiles (serialized per profile)."""
    if not nfo_path:
        return 0
    canonical_nfo = os.path.realpath(os.path.expanduser(nfo_path))
    clean_media_type = str(media_type or "movie").strip().lower()
    if clean_media_type not in VALID_MEDIA_TYPES:
        clean_media_type = "movie"
    clean_title = _NAME_CONTROL_RE.sub("", str(title or "")).strip()

    assigned_ids, assigned_names, assigned_tmdb_ids = set(), set(), set()
    if isinstance(collections, (list, tuple)):
        for raw_entry in collections:
            if isinstance(raw_entry, dict):
                if isinstance(raw_id := raw_entry.get("id"), str) and UUID_V4_RE.fullmatch(raw_id):
                    assigned_ids.add(raw_id)
                raw_tmdb = raw_entry.get("tmdb_collection_id") or raw_entry.get("tmdbcolid")
                if raw_tmdb is not None and not isinstance(raw_tmdb, bool) and TMDB_COLLECTION_ID_RE.fullmatch(tid := str(raw_tmdb).strip()):
                    assigned_tmdb_ids.add(tid)
                if raw_name := raw_entry.get("name"):
                    assigned_names.add(_NAME_CONTROL_RE.sub("", str(raw_name)).strip().casefold())
            elif isinstance(raw_entry, str) and (cleaned := _NAME_CONTROL_RE.sub("", raw_entry).strip()):
                assigned_names.add(cleaned.casefold())
    else:
        for entry in normalize_nfo_collections(collections):
            assigned_names.add(entry["name"].casefold())
            if entry.get("tmdb_collection_id"):
                assigned_tmdb_ids.add(entry["tmdb_collection_id"])

    with _collections_lock:
        candidate_ids = [p["id"] for p in _load_all_unlocked()]

    now = _utc_now_iso()
    updated_count = 0
    failed_profiles: list[str] = []
    for pid in candidate_ids:
        with get_profile_operation_lock(pid):
            with _collections_lock:
                try:
                    profile = get_collection(pid)
                except (CollectionNotFoundError, CollectionValidationError):
                    continue
                is_assigned = (
                    profile["id"] in assigned_ids
                    or profile["name"].casefold() in assigned_names
                    or (profile.get("tmdb_collection_id") is not None and profile["tmdb_collection_id"] in assigned_tmdb_ids)
                )
                existing_items = profile["items"]
                existing_idx = next((idx for idx, it in enumerate(existing_items) if os.path.realpath(it["nfo_path"]) == canonical_nfo), None)

                changed = False
                if is_assigned:
                    new_item = {
                        "nfo_path": canonical_nfo,
                        "media_type": clean_media_type,
                        "title": clean_title or (existing_items[existing_idx]["title"] if existing_idx is not None else ""),
                        "updated_at": now,
                    }
                    if existing_idx is not None:
                        existing_items[existing_idx] = new_item
                    else:
                        existing_items.append(new_item)
                    changed = True
                elif existing_idx is not None:
                    del existing_items[existing_idx]
                    changed = True

                if changed:
                    profile["items"] = _normalize_items(existing_items)
                    if profile.get("emby_id") and profile.get("sync_state") in ("local", "synced"):
                        profile["sync_state"] = "pending"
                    profile["updated_at"] = now
                    if _save_profile_unlocked(profile):
                        updated_count += 1
                    else:
                        failed_profiles.append(profile["name"])

    if failed_profiles:
        msg = "Sammlungs-Index konnte für folgende Profile nicht gespeichert werden: " + ", ".join(failed_profiles)
        log_message(f"⚠️ [Sammlungen] {msg}")
        raise OSError(msg)
    return updated_count


def promote_collection_item_path(
    old_outbox_nfo_path: str,
    new_nas_nfo_path: str,
    *,
    media_type: str | None = None,
    title: str | None = None,
) -> int:
    """Promote a temporary Outbox NFO path in-place to its canonical NAS NFO path (serialized per profile)."""
    if not old_outbox_nfo_path or not new_nas_nfo_path:
        return 0
    old_real = os.path.realpath(os.path.expanduser(old_outbox_nfo_path))
    new_real = os.path.realpath(os.path.expanduser(new_nas_nfo_path))
    if old_real == new_real:
        return 0

    clean_media_type = None
    if media_type is not None and (cand := str(media_type).strip().lower()) in VALID_MEDIA_TYPES:
        clean_media_type = cand
    clean_title = _NAME_CONTROL_RE.sub("", str(title)).strip() if title is not None else None

    with _collections_lock:
        candidate_ids = [p["id"] for p in _load_all_unlocked()]

    now = _utc_now_iso()
    promoted_count = 0
    failed_profiles: list[str] = []
    for pid in candidate_ids:
        with get_profile_operation_lock(pid):
            with _collections_lock:
                try:
                    profile = get_collection(pid)
                except (CollectionNotFoundError, CollectionValidationError):
                    continue
                items = profile["items"]
                old_idx = new_idx = None
                for idx, item in enumerate(items):
                    item_real = os.path.realpath(item["nfo_path"])
                    if item_real == old_real:
                        old_idx = idx
                    elif item_real == new_real:
                        new_idx = idx
                if old_idx is None:
                    continue

                old_item = items[old_idx]
                promoted_item = {
                    "nfo_path": new_real,
                    "media_type": clean_media_type or old_item.get("media_type") or "movie",
                    "title": clean_title if clean_title else (old_item.get("title") or ""),
                    "updated_at": now,
                }
                if new_idx is not None:
                    items[new_idx] = promoted_item
                    del items[old_idx]
                else:
                    items[old_idx] = promoted_item

                profile["items"] = _normalize_items(items)
                profile["updated_at"] = now
                if _save_profile_unlocked(profile):
                    promoted_count += 1
                else:
                    failed_profiles.append(profile["name"])

    if failed_profiles:
        msg = "Sammlungs-Promotion konnte für folgende Profile nicht gespeichert werden: " + ", ".join(failed_profiles)
        log_message(f"⚠️ [Sammlungen] {msg}")
        raise OSError(msg)
    return promoted_count
