"""Atomic pending-operation store for deferred Emby synchronization (ROADMAP #113)."""

from __future__ import annotations

from datetime import datetime, timezone
import os
import re
import threading
import uuid

from gui.core.emby_client import sanitize_emby_text
from gui.core.helpers import log_message
from gui.core.persistence import get_data_dir_path, read_json_file, write_json_file

PENDING_SCHEMA_VERSION = 1
MAX_PENDING_ENTRIES = 500
VALID_PENDING_OPS = frozenset(
    {"assign_item", "remove_item", "sync_metadata", "push_artwork", "delete_artwork", "delete_collection"}
)
_OPPOSITE_OPS = {
    "assign_item": "remove_item",
    "remove_item": "assign_item",
    "push_artwork": "delete_artwork",
    "delete_artwork": "push_artwork",
}
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")

# Lock ordering rule: always acquire collections._collections_lock BEFORE _pending_lock, never reverse.
_pending_lock = threading.RLock()


class PendingStoreError(RuntimeError):
    """Raised when emby_pending.json cannot be persisted or violates store invariants."""


class PendingCapacityError(PendingStoreError):
    """Raised when pending capacity is exhausted exclusively by protected delete_collection entries."""


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def get_emby_pending_file_path() -> str:
    return os.path.join(get_data_dir_path(), "emby_pending.json")


def _clean_text(value: str | None, *, token: str | None = None, max_len: int = 240) -> str:
    cleaned = _CONTROL_RE.sub(" ", sanitize_emby_text(str(value or ""), token=token)).strip()
    return cleaned[:max_len].rstrip() if len(cleaned) > max_len else cleaned


def pending_entry_key(entry: dict) -> tuple[str, str, str]:
    """Deduplication key ``(profile_id, op, item_path|artwork_type)``."""
    return (
        str(entry.get("profile_id") or ""),
        str(entry.get("op") or ""),
        str(entry.get("item_path") or entry.get("artwork_type") or ""),
    )


def _normalize_entry(raw: dict) -> dict | None:
    if not isinstance(raw, dict):
        return None
    op, profile_id = str(raw.get("op") or "").strip(), str(raw.get("profile_id") or "").strip()
    if op not in VALID_PENDING_OPS or not profile_id:
        return None
    art_type = str(raw.get("artwork_type") or "").strip().lower() or None
    if art_type and art_type not in ("cover", "backdrop"):
        art_type = None
    try:
        attempts = max(0, int(raw.get("attempts") or 0))
    except (TypeError, ValueError):
        attempts = 0
    created_at = str(raw.get("created_at") or "").strip() or _utc_now_iso()
    revision = str(raw.get("revision") or "").strip() or f"legacy-{created_at}"
    return {
        "op": op,
        "profile_id": profile_id,
        "emby_id": str(raw.get("emby_id") or "").strip() or None,
        "item_path": str(raw.get("item_path") or "").strip() or None,
        "artwork_type": art_type,
        "reason": _clean_text(raw.get("reason")),
        "attempts": attempts,
        "created_at": created_at,
        "last_error": _clean_text(raw.get("last_error")),
        "revision": revision,
    }


def _load_entries_unlocked() -> list[dict]:
    data = read_json_file(
        get_emby_pending_file_path(), _pending_lock, default_data={"version": PENDING_SCHEMA_VERSION, "entries": []}
    )
    raw_entries = data.get("entries") if isinstance(data, dict) else []
    if not isinstance(raw_entries, list):
        return []
    result: list[dict] = []
    seen: dict[tuple[str, str, str], int] = {}
    for raw in raw_entries:
        entry = _normalize_entry(raw)
        if entry is None:
            continue
        key = pending_entry_key(entry)
        if key in seen:
            result[seen[key]] = entry
        else:
            seen[key] = len(result)
            result.append(entry)
    return result


def _save_entries_unlocked(entries: list[dict]) -> None:
    ok = write_json_file(
        get_emby_pending_file_path(), _pending_lock, {"version": PENDING_SCHEMA_VERSION, "entries": entries}
    )
    if not ok:
        raise PendingStoreError("Nachreich-Liste (emby_pending.json) konnte nicht gespeichert werden.")


def list_pending_entries() -> list[dict]:
    with _pending_lock:
        return _load_entries_unlocked()


def get_pending_for_profile(profile_id: str) -> list[dict]:
    with _pending_lock:
        return [e for e in _load_entries_unlocked() if e["profile_id"] == profile_id]


def enqueue_pending(
    op: str,
    profile_id: str,
    *,
    emby_id: str | None = None,
    item_path: str | None = None,
    artwork_type: str | None = None,
    reason: str = "",
    last_error: str = "",
    token: str | None = None,
    max_entries: int = MAX_PENDING_ENTRIES,
) -> tuple[dict, list[str]]:
    """Atomically enqueue/deduplicate a pending Emby operation; evicts oldest non-delete over cap."""
    if op not in VALID_PENDING_OPS:
        raise ValueError(f"Unbekannte Pending-Operation: {op}")
    clean_pid = str(profile_id or "").strip()
    if not clean_pid:
        raise ValueError("profile_id darf nicht leer sein.")
    canonical_item = os.path.realpath(os.path.expanduser(item_path)) if item_path else None
    clean_art = str(artwork_type or "").strip().lower() or None
    if clean_art and clean_art not in ("cover", "backdrop"):
        raise ValueError(f"Ungültiger artwork_type: {artwork_type}")

    new_entry = {
        "op": op,
        "profile_id": clean_pid,
        "emby_id": str(emby_id).strip() if emby_id else None,
        "item_path": canonical_item,
        "artwork_type": clean_art,
        "reason": _clean_text(reason, token=token),
        "attempts": 0,
        "created_at": _utc_now_iso(),
        "last_error": _clean_text(last_error, token=token),
        "revision": uuid.uuid4().hex,
    }

    evicted_profiles: list[str] = []
    protected_overflow = False
    with _pending_lock:
        entries = _load_entries_unlocked()
        existing_del = next((e for e in entries if e["profile_id"] == clean_pid and e["op"] == "delete_collection"), None)
        if op == "delete_collection":
            entries = [e for e in entries if e["profile_id"] != clean_pid]
            if existing_del is not None:
                new_entry["created_at"], new_entry["attempts"] = existing_del["created_at"], existing_del["attempts"]
            entries.append(new_entry)
        elif existing_del is not None:
            return existing_del, []
        else:
            opposite_op = _OPPOSITE_OPS.get(op)
            if opposite_op:
                opp_key = (clean_pid, opposite_op, str(canonical_item or clean_art or ""))
                entries = [e for e in entries if pending_entry_key(e) != opp_key]
            key = pending_entry_key(new_entry)
            for idx, existing in enumerate(entries):
                if pending_entry_key(existing) == key:
                    new_entry["created_at"], new_entry["attempts"] = existing["created_at"], existing["attempts"]
                    new_entry["emby_id"] = new_entry["emby_id"] or existing.get("emby_id")
                    entries[idx] = new_entry
                    break
            else:
                entries.append(new_entry)

        limit = max(1, int(max_entries))
        while len(entries) > limit:
            evict_idx = next(
                (i for i, item in enumerate(entries) if item["op"] != "delete_collection" and item is not new_entry),
                None,
            )
            if evict_idx is None:
                protected_overflow = True
                break
            evicted = entries.pop(evict_idx)
            if evicted["profile_id"] not in evicted_profiles:
                evicted_profiles.append(evicted["profile_id"])
        if not protected_overflow:
            _save_entries_unlocked(entries)

    if protected_overflow:
        if op != "delete_collection":
            _mark_evicted_profiles_conflict(
                [clean_pid],
                hint="Nachreich-Liste voll (500 geschützte Löschaufträge): Eintrag konnte nicht gespeichert werden — bitte manuell abgleichen.",
            )
        raise PendingCapacityError(
            "Nachreich-Liste ist vollständig mit geschützten Löschaufträgen belegt (500 Einträge) — kein Löschauftrag wurde verworfen."
        )
    if evicted_profiles:
        _mark_evicted_profiles_conflict(evicted_profiles)
    return new_entry, evicted_profiles


def _mark_evicted_profiles_conflict(profile_ids: list[str], *, hint: str | None = None) -> None:
    try:
        from gui.core.collections import CollectionNotFoundError, CollectionValidationError, update_collection_sync_metadata
    except Exception:
        return
    effective_hint = hint or "Nachreich-Liste voll (500 Einträge): älterer Eintrag verworfen — bitte manuell abgleichen."
    for pid in profile_ids:
        try:
            update_collection_sync_metadata(pid, sync_state="conflict", connector_hint=effective_hint)
        except (CollectionNotFoundError, CollectionValidationError):
            pass
        except Exception as exc:
            log_message(f"⚠️ [Emby-Pending] Konfliktstatus konnte für {pid} nicht gesetzt werden: {exc}")


def remove_pending_entry(key: tuple[str, str, str], *, expected_revision: str | None = None) -> bool:
    with _pending_lock:
        entries = _load_entries_unlocked()
        filtered: list[dict] = []
        removed = False
        for entry in entries:
            if pending_entry_key(entry) == key:
                if expected_revision is not None and entry.get("revision") != expected_revision:
                    filtered.append(entry)
                else:
                    removed = True
            else:
                filtered.append(entry)
        if not removed:
            return False
        _save_entries_unlocked(filtered)
        return True


def remove_pending_keys(
    keys: list[tuple[str, str, str]], *, expected_revisions: dict[tuple[str, str, str], str] | None = None
) -> int:
    key_set = set(keys or [])
    if not key_set:
        return 0
    with _pending_lock:
        entries = _load_entries_unlocked()
        filtered: list[dict] = []
        removed = 0
        for entry in entries:
            ekey = pending_entry_key(entry)
            if ekey in key_set:
                if expected_revisions is not None:
                    if ekey in expected_revisions and entry.get("revision") == expected_revisions[ekey]:
                        removed += 1
                    else:
                        filtered.append(entry)
                else:
                    removed += 1
            else:
                filtered.append(entry)
        if removed > 0:
            _save_entries_unlocked(filtered)
        return removed


def clear_pending_for_profile(profile_id: str) -> int:
    with _pending_lock:
        entries = _load_entries_unlocked()
        filtered = [e for e in entries if e["profile_id"] != profile_id]
        removed = len(entries) - len(filtered)
        if removed > 0:
            _save_entries_unlocked(filtered)
        return removed


def update_pending_attempt(
    key: tuple[str, str, str],
    *,
    last_error: str = "",
    emby_id: str | None = None,
    clear_emby_id: bool = False,
    token: str | None = None,
    expected_revision: str | None = None,
) -> bool:
    with _pending_lock:
        entries = _load_entries_unlocked()
        for entry in entries:
            if pending_entry_key(entry) == key:
                if expected_revision is not None and entry.get("revision") != expected_revision:
                    return False
                entry["attempts"] = int(entry.get("attempts") or 0) + 1
                entry["last_error"] = _clean_text(last_error, token=token)
                if clear_emby_id:
                    entry["emby_id"] = None
                elif emby_id is not None:
                    entry["emby_id"] = str(emby_id).strip() or None
                _save_entries_unlocked(entries)
                return True
        return False


_UNSET = object()


def reconcile_pending_and_sync_state(
    profile_id: str,
    *,
    remove_keys: list[tuple[str, str, str]] | None = None,
    expected_revisions: dict[tuple[str, str, str], str] | None = None,
    remove_entry_key: tuple[str, str, str] | None = None,
    remove_entry_revision: str | None = None,
    emby_id=_UNSET,
    synced_hint: str | None = None,
    pending_hint: str | None = None,
    pending_hint_fn=None,
    only_if_removed: bool = False,
    only_if_currently_pending: bool = False,
    conflicted: bool = False,
    expected_state_revision: int | None = None,
) -> tuple[bool, int, str]:
    """Atomically remove completed pending ops, check remaining queue, and update profile sync_state.

    Strictly follows lock order ``_collections_lock -> _pending_lock`` so no concurrent enqueue can
    slip between empty-queue check and writing ``sync_state='synced'``.
    """
    from gui.core.collections import (
        CollectionNotFoundError,
        CollectionValidationError,
        _collections_lock,
        get_collection,
        get_profile_state_revision,
        update_collection_sync_metadata,
    )

    with _collections_lock:
        with _pending_lock:
            removed_any = False
            if remove_entry_key is not None:
                removed_any = remove_pending_entry(remove_entry_key, expected_revision=remove_entry_revision)
            if remove_keys:
                removed_count = remove_pending_keys(remove_keys, expected_revisions=expected_revisions)
                removed_any = removed_any or (removed_count > 0)

            remaining = [e for e in _load_entries_unlocked() if e["profile_id"] == profile_id]
            remaining_count = len(remaining)
            stale_local = (
                expected_state_revision is not None
                and get_profile_state_revision(profile_id) != expected_state_revision
            )

            try:
                current_profile = get_collection(profile_id)
            except (CollectionNotFoundError, CollectionValidationError):
                return removed_any, remaining_count, "missing"

            update_kwargs: dict = {}
            if emby_id is not _UNSET:
                update_kwargs["emby_id"] = emby_id

            final_state = str(current_profile.get("sync_state") or "local")
            if stale_local:
                update_kwargs["sync_state"] = "pending"
                final_state = "pending"
            elif remaining_count > 0:
                if not only_if_currently_pending or current_profile.get("sync_state") != "conflict":
                    update_kwargs["sync_state"] = "pending"
                    final_state = "pending"
                if pending_hint_fn is not None:
                    update_kwargs["connector_hint"] = pending_hint_fn(remaining_count)
                elif pending_hint is not None:
                    update_kwargs["connector_hint"] = pending_hint
            elif not conflicted:
                if only_if_removed and not removed_any:
                    pass
                elif only_if_currently_pending and current_profile.get("sync_state") != "pending":
                    pass
                else:
                    update_kwargs["sync_state"] = "synced"
                    final_state = "synced"
                    if synced_hint is not None:
                        update_kwargs["connector_hint"] = synced_hint

            if update_kwargs:
                update_collection_sync_metadata(profile_id, **update_kwargs)
            return removed_any, remaining_count, final_state


def enqueue_pending_and_set_state(
    op: str,
    profile_id: str,
    *,
    emby_id: str | None = None,
    item_path: str | None = None,
    artwork_type: str | None = None,
    reason: str = "",
    last_error: str = "",
    token: str | None = None,
    hint: str | None = None,
    clear_profile_emby_id: bool = False,
) -> tuple[dict, list[str]]:
    """Atomically enqueue a pending op and mark the profile ``pending`` under ``_collections_lock``."""
    from gui.core.collections import (
        CollectionNotFoundError,
        CollectionValidationError,
        _collections_lock,
        update_collection_sync_metadata,
    )

    with _collections_lock:
        entry, evicted = enqueue_pending(
            op,
            profile_id,
            emby_id=emby_id,
            item_path=item_path,
            artwork_type=artwork_type,
            reason=reason,
            last_error=last_error,
            token=token,
        )
        if profile_id not in evicted:
            kwargs: dict = {"sync_state": "pending"}
            if hint is not None:
                kwargs["connector_hint"] = hint
            if clear_profile_emby_id:
                kwargs["emby_id"] = None
            try:
                update_collection_sync_metadata(profile_id, **kwargs)
            except (CollectionNotFoundError, CollectionValidationError):
                pass
        return entry, evicted


def update_pending_attempt_and_set_state(
    key: tuple[str, str, str],
    profile_id: str,
    *,
    last_error: str = "",
    emby_id: str | None = None,
    clear_emby_id: bool = False,
    token: str | None = None,
    expected_revision: str | None = None,
    hint: str | None = None,
) -> bool:
    """Atomically record a pending retry attempt and mark profile ``pending`` under ``_collections_lock -> _pending_lock``."""
    from gui.core.collections import (
        CollectionNotFoundError,
        CollectionValidationError,
        _collections_lock,
        update_collection_sync_metadata,
    )

    with _collections_lock:
        with _pending_lock:
            updated = update_pending_attempt(
                key,
                last_error=last_error,
                emby_id=emby_id,
                clear_emby_id=clear_emby_id,
                token=token,
                expected_revision=expected_revision,
            )
            kwargs: dict = {"sync_state": "pending"}
            if hint is not None:
                kwargs["connector_hint"] = hint
            try:
                update_collection_sync_metadata(profile_id, **kwargs)
            except (CollectionNotFoundError, CollectionValidationError):
                pass
            return updated


def clear_pending_and_mark_conflict(
    profile_id: str,
    *,
    hint: str,
    remove_entry_key: tuple[str, str, str] | None = None,
    remove_entry_revision: str | None = None,
    clear_all: bool = False,
) -> None:
    """Atomically clear/remove pending entry(s) and set profile ``conflict`` under ``_collections_lock -> _pending_lock``."""
    from gui.core.collections import (
        CollectionNotFoundError,
        CollectionValidationError,
        _collections_lock,
        update_collection_sync_metadata,
    )

    with _collections_lock:
        with _pending_lock:
            try:
                if clear_all:
                    clear_pending_for_profile(profile_id)
                elif remove_entry_key is not None:
                    remove_pending_entry(remove_entry_key, expected_revision=remove_entry_revision)
            except PendingStoreError as store_err:
                log_message(f"⚠️ [Emby] Pending-Bereinigung nach Konflikt fehlgeschlagen: {store_err}")
            try:
                update_collection_sync_metadata(profile_id, sync_state="conflict", connector_hint=hint)
            except (CollectionNotFoundError, CollectionValidationError):
                pass
