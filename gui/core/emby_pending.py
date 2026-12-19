"""Atomic delete-tombstone store for deferred Emby BoxSet deletions (ROADMAP #113/#118)."""

from __future__ import annotations

from datetime import datetime, timezone
import os
import re
import threading

from gui.core.emby_client import sanitize_emby_text
from gui.core.persistence import get_data_dir_path, read_json_file, write_json_file

PENDING_SCHEMA_VERSION = 2
MAX_PENDING_ENTRIES = 500
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")

# Fixed lock order: _reconcile_all_lock -> profile_op_lock(pid) -> _collections_lock -> _pending_lock.
_pending_lock = threading.RLock()


class PendingStoreError(RuntimeError):
    """Raised when emby_pending.json cannot be persisted or violates store invariants."""

class PendingCapacityError(PendingStoreError):
    """Raised when tombstone capacity (MAX_PENDING_ENTRIES) is exhausted."""

def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")

def get_emby_pending_file_path() -> str:
    return os.path.join(get_data_dir_path(), "emby_pending.json")

def _clean_text(value: str | None, *, token: str | None = None, max_len: int = 240) -> str:
    cleaned = _CONTROL_RE.sub(" ", sanitize_emby_text(str(value or ""), token=token)).strip()
    return cleaned[:max_len].rstrip() if len(cleaned) > max_len else cleaned


def _build_entry(
    profile_id: str, emby_id: str | None, folded_name: str, *,
    reason: str = "", last_error: str = "", attempts: int = 0,
    created_at: str | None = None, updated_at: str | None = None, token: str | None = None,
) -> dict:
    now = created_at or _utc_now_iso()
    return {
        "op": "delete_collection", "profile_id": profile_id, "emby_id": emby_id, "folded_name": folded_name,
        "reason": _clean_text(reason, token=token), "last_error": _clean_text(last_error, token=token),
        "attempts": attempts, "created_at": now, "updated_at": updated_at or now,
    }


def _normalize_tombstone(raw: dict) -> dict | None:
    if not isinstance(raw, dict) or str(raw.get("op") or "").strip() != "delete_collection":
        return None
    profile_id = str(raw.get("profile_id") or "").strip()
    emby_id = str(raw.get("emby_id") or "").strip() or None
    folded_name = _clean_text(raw.get("folded_name") or raw.get("name"), max_len=200).casefold()
    if not profile_id or (not emby_id and not folded_name):
        return None
    try:
        attempts = max(0, int(raw.get("attempts") or 0))
    except (TypeError, ValueError):
        attempts = 0
    return _build_entry(
        profile_id, emby_id, folded_name, reason=raw.get("reason"), last_error=raw.get("last_error"),
        attempts=attempts, created_at=str(raw.get("created_at") or "").strip() or None,
        updated_at=str(raw.get("updated_at") or "").strip() or None,
    )


def _load_tombstones_unlocked() -> list[dict]:
    data = read_json_file(get_emby_pending_file_path(), _pending_lock, default_data={"version": PENDING_SCHEMA_VERSION, "entries": []})
    raw_entries = data.get("entries") if isinstance(data, dict) else []
    deduped = {e["profile_id"]: e for raw in (raw_entries if isinstance(raw_entries, list) else []) if (e := _normalize_tombstone(raw)) is not None}
    return list(deduped.values())


def _save_tombstones_unlocked(entries: list[dict]) -> None:
    path = get_emby_pending_file_path()
    if not write_json_file(path, _pending_lock, {"version": PENDING_SCHEMA_VERSION, "entries": entries}):
        raise PendingStoreError("Lösch-Vormerkliste (emby_pending.json) konnte nicht gespeichert werden.")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def list_delete_tombstones() -> list[dict]:
    with _pending_lock:
        return _load_tombstones_unlocked()

def has_delete_tombstone(*, emby_id: str | None = None, name: str | None = None, tombstones: list[dict] | None = None) -> bool:
    clean_eid = str(emby_id or "").strip()
    folded = _clean_text(name, max_len=200).casefold() if name else ""
    entries = tombstones if tombstones is not None else list_delete_tombstones()
    return any((clean_eid and e.get("emby_id") == clean_eid) or (folded and e.get("folded_name") == folded) for e in entries)

def add_delete_tombstone(
    profile_id: str, *, emby_id: str | None = None, name: str = "",
    reason: str = "", last_error: str = "", token: str | None = None, max_entries: int = MAX_PENDING_ENTRIES,
) -> dict:
    clean_pid = str(profile_id or "").strip()
    clean_eid = str(emby_id or "").strip() or None
    folded = _clean_text(name, token=token, max_len=200).casefold()
    if not clean_pid or (not clean_eid and not folded):
        raise ValueError("profile_id sowie emby_id oder name müssen gesetzt sein.")
    limit = max(1, int(max_entries))
    with _pending_lock:
        entries = _load_tombstones_unlocked()
        for idx, existing in enumerate(entries):
            if existing["profile_id"] == clean_pid:
                updated = _build_entry(
                    clean_pid, clean_eid or existing.get("emby_id"), folded or existing.get("folded_name") or "",
                    reason=reason, last_error=last_error, attempts=existing["attempts"],
                    created_at=existing["created_at"], updated_at=_utc_now_iso(), token=token,
                )
                entries[idx] = updated
                _save_tombstones_unlocked(entries)
                return updated
        if len(entries) >= limit:
            raise PendingCapacityError(f"Lösch-Vormerkliste ist voll ({limit} Einträge) — kein Löschauftrag wurde verworfen.")
        entry = _build_entry(clean_pid, clean_eid, folded, reason=reason, last_error=last_error, token=token)
        entries.append(entry)
        _save_tombstones_unlocked(entries)
        return entry


def remove_delete_tombstone(*, profile_id: str | None = None, emby_id: str | None = None, folded_name: str | None = None) -> int:
    clean_pid = str(profile_id or "").strip()
    clean_eid = str(emby_id or "").strip()
    clean_name = _clean_text(folded_name, max_len=200).casefold() if folded_name else ""
    if not clean_pid and not clean_eid and not clean_name:
        return 0
    with _pending_lock:
        entries = _load_tombstones_unlocked()
        filtered = [e for e in entries if not ((clean_pid and e["profile_id"] == clean_pid) or (clean_eid and e.get("emby_id") == clean_eid) or (clean_name and e.get("folded_name") == clean_name))]
        removed = len(entries) - len(filtered)
        if removed > 0:
            _save_tombstones_unlocked(filtered)
        return removed


def update_delete_tombstone_attempt(profile_id: str, *, last_error: str = "", token: str | None = None) -> bool:
    clean_pid = str(profile_id or "").strip()
    if not clean_pid:
        return False
    with _pending_lock:
        entries = _load_tombstones_unlocked()
        for entry in entries:
            if entry["profile_id"] == clean_pid:
                entry["attempts"] = int(entry.get("attempts") or 0) + 1
                entry["last_error"] = _clean_text(last_error, token=token)
                entry["updated_at"] = _utc_now_iso()
                _save_tombstones_unlocked(entries)
                return True
        return False


def clear_pending_for_profile(profile_id: str) -> int:
    return remove_delete_tombstone(profile_id=profile_id)
