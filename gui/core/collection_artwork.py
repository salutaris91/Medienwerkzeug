"""Durable, hardened artwork storage for collection covers and backdrops (ROADMAP #113)."""

from __future__ import annotations

import os
import re
import tempfile
import threading
import uuid

from gui.core.collections import (
    CollectionValidationError,
    _collections_lock,
    bump_profile_state_revision,
    get_collections_dir_path,
    validate_collection_id,
)
from gui.core.helpers import log_message

MAX_COLLECTION_ARTWORK_BYTES = 15 * 1024 * 1024  # 15 MiB
VALID_ARTWORK_TYPES = ("cover", "backdrop")
ARTWORK_ID_RE = re.compile(
    r"^(?P<cid>[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})_(?P<kind>cover|backdrop)$"
)
_artwork_rev_lock = threading.Lock()
_artwork_last_action: dict[tuple[str, str], str] = {}


def _record_artwork_write(collection_id: str, artwork_type: str) -> None:
    key = (collection_id, artwork_type)
    with _artwork_rev_lock:
        _artwork_last_action[key] = "write"
    bump_profile_state_revision(collection_id)


def _record_artwork_delete(collection_id: str, artwork_type: str) -> None:
    key = (collection_id, artwork_type)
    with _artwork_rev_lock:
        _artwork_last_action[key] = "delete"
    bump_profile_state_revision(collection_id)


def was_artwork_deleted(collection_id: str, artwork_type: str) -> bool:
    """Return True if artwork for ``(collection_id, artwork_type)`` was explicitly deleted and not rewritten."""
    key = (str(collection_id or "").strip(), str(artwork_type or "").strip().lower())
    with _artwork_rev_lock:
        return _artwork_last_action.get(key) == "delete"


def is_artwork_bytes_superseded(collection_id: str, artwork_type: str, jpeg_bytes: bytes) -> bool:
    """Return True if ``jpeg_bytes`` disagrees with the authoritative local artwork state (disk file or deletion)."""
    if not jpeg_bytes:
        return False
    clean_id = str(collection_id or "").strip()
    clean_type = str(artwork_type or "").strip().lower()
    if not clean_id or clean_type not in VALID_ARTWORK_TYPES:
        return False
    with _collections_lock:
        try:
            disk_art = read_collection_artwork_bytes(clean_id, clean_type)
        except CollectionValidationError:
            return False
        if disk_art is not None:
            return disk_art[0] != jpeg_bytes
        return was_artwork_deleted(clean_id, clean_type)


def get_collection_artwork_dir() -> str:
    return os.path.join(get_collections_dir_path(), "artwork")


def _validate_and_resolve_artwork_dir(*, ensure_dir: bool = False) -> tuple[str, str]:
    """Validate collections/artwork directories (reject symlinks) and confine under collections_dir."""
    collections_dir = get_collections_dir_path()
    if os.path.islink(collections_dir):
        raise CollectionValidationError("Ungültiges Sammlungsverzeichnis (Symlink nicht erlaubt).")
    if ensure_dir:
        os.makedirs(collections_dir, mode=0o700, exist_ok=True)
        if os.path.islink(collections_dir) or not os.path.isdir(collections_dir):
            raise CollectionValidationError("Ungültiges Sammlungsverzeichnis (Symlink nicht erlaubt).")

    collections_real = os.path.realpath(collections_dir)
    artwork_dir = os.path.join(collections_dir, "artwork")
    if os.path.islink(artwork_dir):
        raise CollectionValidationError("Ungültiges Artwork-Verzeichnis (Symlink nicht erlaubt).")
    if os.path.exists(artwork_dir) and not os.path.isdir(artwork_dir):
        raise CollectionValidationError("Ungültiges Artwork-Verzeichnis.")

    if ensure_dir:
        os.makedirs(artwork_dir, mode=0o700, exist_ok=True)
        if os.path.islink(artwork_dir) or not os.path.isdir(artwork_dir):
            raise CollectionValidationError("Ungültiges Artwork-Verzeichnis (Symlink nicht erlaubt).")

    expected_artwork_real = os.path.join(collections_real, "artwork")
    artwork_real = os.path.realpath(artwork_dir)
    try:
        if os.path.commonpath([collections_real, artwork_real]) != collections_real or artwork_real != expected_artwork_real:
            raise CollectionValidationError("Artwork-Verzeichnis liegt außerhalb des erlaubten Sammlungsverzeichnisses.")
    except ValueError as exc:
        raise CollectionValidationError("Artwork-Verzeichnis liegt außerhalb des erlaubten Sammlungsverzeichnisses.") from exc

    if ensure_dir:
        try:
            os.chmod(artwork_real, 0o700)
        except OSError:
            pass
    return collections_real, artwork_real


def _ensure_artwork_dir() -> str:
    return _validate_and_resolve_artwork_dir(ensure_dir=True)[1]


def validate_artwork_type(artwork_type: str) -> str:
    clean = str(artwork_type or "").strip().lower()
    if clean not in VALID_ARTWORK_TYPES:
        raise CollectionValidationError("Ungültiger Artwork-Typ (erwartet: cover oder backdrop).")
    return clean


def validate_artwork_id(artwork_id: str | None, *, expected_type: str | None = None) -> str | None:
    """Strictly validate ``<uuid-v4>_(cover|backdrop)`` to prevent path traversal."""
    if artwork_id is None or artwork_id == "":
        return None
    if not isinstance(artwork_id, str):
        raise CollectionValidationError("Ungültige Artwork-ID.")
    match = ARTWORK_ID_RE.fullmatch(artwork_id)
    if not match:
        raise CollectionValidationError("Ungültige Artwork-ID (UUID v4 + Suffix erwartet).")
    if expected_type is not None and match.group("kind") != validate_artwork_type(expected_type):
        raise CollectionValidationError(f"Artwork-ID passt nicht zum Typ '{expected_type}'.")
    return artwork_id


def resolve_artwork_path(collection_id: str, artwork_type: str, *, ensure_dir: bool = False) -> str:
    """Resolve and confine ``<collections_dir>/artwork/<uuid>_<type>.jpg``."""
    clean_id = validate_collection_id(collection_id)
    clean_type = validate_artwork_type(artwork_type)
    collections_real, base_real = _validate_and_resolve_artwork_dir(ensure_dir=ensure_dir)
    raw_candidate = os.path.join(base_real, f"{clean_id}_{clean_type}.jpg")
    if os.path.islink(raw_candidate):
        raise CollectionValidationError("Ungültiger Artwork-Pfad (Symlink nicht erlaubt).")
    candidate_real = os.path.realpath(raw_candidate)
    try:
        if (
            os.path.commonpath([collections_real, candidate_real]) != collections_real
            or os.path.commonpath([base_real, candidate_real]) != base_real
            or os.path.dirname(candidate_real) != base_real
        ):
            raise CollectionValidationError("Artwork-Pfad liegt außerhalb des erlaubten Verzeichnisses.")
    except ValueError as exc:
        raise CollectionValidationError("Artwork-Pfad liegt außerhalb des erlaubten Verzeichnisses.") from exc
    return candidate_real


def resolve_artwork_path_by_id(artwork_id: str, *, ensure_dir: bool = False) -> str:
    valid_id = validate_artwork_id(artwork_id)
    if not valid_id:
        raise CollectionValidationError("Ungültige Artwork-ID.")
    match = ARTWORK_ID_RE.fullmatch(valid_id)
    return resolve_artwork_path(match.group("cid"), match.group("kind"), ensure_dir=ensure_dir)


def process_and_save_artwork_bytes(collection_id: str, artwork_type: str, raw_bytes: bytes) -> dict:
    """Validate raw bytes (<= 15 MiB, magic, >= 320x180, <= 36 MP), re-encode via ffmpeg, persist atomically."""
    import gui.core.media as media
    import gui.mw_metadata as mw_metadata

    clean_id, clean_type = validate_collection_id(collection_id), validate_artwork_type(artwork_type)
    dest_path = resolve_artwork_path(clean_id, clean_type, ensure_dir=True)
    try:
        ext, width, height = mw_metadata._validate_image_bytes_for_reencode(
            raw_bytes, max_bytes=MAX_COLLECTION_ARTWORK_BYTES
        )
    except ValueError as exc:
        raise CollectionValidationError(str(exc)) from exc

    tmp_out = os.path.join(os.path.dirname(dest_path), f".{clean_id}_{clean_type}_{uuid.uuid4().hex}.tmp.jpg")
    try:
        with tempfile.TemporaryDirectory(prefix="mw_col_art_") as stage_dir:
            in_path = os.path.join(stage_dir, f"upload{ext}")
            with open(in_path, "wb") as in_fh:
                in_fh.write(raw_bytes)
            ok = media.reencode_artwork_to_jpeg(in_path, tmp_out)
        if not ok or not os.path.isfile(tmp_out) or os.path.getsize(tmp_out) <= 0:
            raise CollectionValidationError("Bild konnte nicht sicher als JPEG verarbeitet werden.")
        try:
            os.chmod(tmp_out, 0o600)
        except OSError:
            pass
        with open(tmp_out, "rb") as out_fh:
            written_bytes = out_fh.read()
        with _collections_lock:
            os.replace(tmp_out, dest_path)
            size_bytes = len(written_bytes)
            _record_artwork_write(clean_id, clean_type)
    except Exception as exc:
        if os.path.exists(tmp_out):
            try:
                os.unlink(tmp_out)
            except OSError:
                pass
        if isinstance(exc, CollectionValidationError):
            raise
        raise CollectionValidationError(f"Artwork konnte nicht gespeichert werden: {exc}") from exc

    return {"artwork_id": f"{clean_id}_{clean_type}", "path": dest_path, "size_bytes": size_bytes, "width": width, "height": height}


def save_uploaded_collection_artwork(collection_id: str, artwork_type: str, data_url: str) -> dict:
    """Decode uploaded data URL (<= 15 MiB), validate dimensions/pixel cap, re-encode and save."""
    import gui.mw_metadata as mw_metadata

    try:
        raw_bytes, _ext = mw_metadata.decode_and_validate_uploaded_image(data_url, max_bytes=MAX_COLLECTION_ARTWORK_BYTES)
    except ValueError as exc:
        raise CollectionValidationError(str(exc)) from exc
    return process_and_save_artwork_bytes(collection_id, artwork_type, raw_bytes)


def read_collection_artwork_bytes(collection_id: str, artwork_type: str) -> tuple[bytes, str] | None:
    dest_path = resolve_artwork_path(collection_id, artwork_type, ensure_dir=False)
    if os.path.islink(dest_path) or not os.path.isfile(dest_path):
        return None
    with open(dest_path, "rb") as fh:
        data = fh.read()
    return (data, dest_path) if data else None


def delete_collection_artwork_file(collection_id: str, artwork_type: str) -> bool:
    clean_id = validate_collection_id(collection_id)
    clean_type = validate_artwork_type(artwork_type)
    dest_path = resolve_artwork_path(clean_id, clean_type, ensure_dir=False)
    with _collections_lock:
        if os.path.islink(dest_path) or not os.path.isfile(dest_path):
            return False
        os.unlink(dest_path)
        _record_artwork_delete(clean_id, clean_type)
        return True


def delete_all_artwork_for_collection(collection_id: str) -> int:
    removed = 0
    for kind in VALID_ARTWORK_TYPES:
        try:
            if delete_collection_artwork_file(collection_id, kind):
                removed += 1
        except Exception as exc:
            log_message(f"⚠️ [Sammlungen] Artwork-Bereinigung ({kind}) fehlgeschlagen: {exc}")
    return removed
