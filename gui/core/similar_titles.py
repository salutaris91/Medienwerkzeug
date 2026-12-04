"""Ähnliche-Titel-Hinweis für Filme vor der finalen Verarbeitung.

Stufe 1 (`find_movie_folders_by_id`):
    Deterministischer TMDb-ID-Abgleich über vorhandene Film-NFOs in der
    Ziel-Kategorie (max. 2 Ebenen: `<Kategorie>/<Film>` und
    `<Kategorie>/<Genre>/<Film>`).

Stufe 2 (`find_similar_movie_folders_by_name`):
    Großzügige Namens-Heuristik rein über Ordnernamen (keine NFO-Lektüre)
    mit struktureller Wort- und Präfixregel sowie Allgemeinwort-Filter.
"""

import os
import re
import threading
import time
import unicodedata

from gui.core.film_normalize import VIDEO_EXTENSIONS
from gui.core.health import find_primary_nfo
from gui.core.helpers import log_message
from gui.core.nfo_helper import read_nfo_metadata

# Payload-seitige Provider-Whitelist für Stufe 1 (Fakten-Korrektur 2)
ALLOWED_MOVIE_ID_PROVIDERS = {"tmdb", "tmdb_movie"}

# NFO-seitige Provider-Label-Whitelist für Stufe 1 (Fakten-Korrektur 4 / AK19)
ALLOWED_NFO_PROVIDER_LABELS = {"tmdb", "tmdb_movie", "tmdb_tv"}

# Video-Extensions für primäre NFO-Auflösung (Parität zu gui/core/health.py:find_primary_nfo)
_PRIMARY_NFO_VIDEO_EXTENSIONS = {
    ".mkv",
    ".mp4",
    ".avi",
    ".m4v",
    ".ts",
    ".mov",
    ".wmv",
    ".webm",
    ".m2ts",
}

_SNAPSHOT_TTL_S = 2.0
_MAX_CACHE_ENTRIES = 20_000

_cache_lock = threading.Lock()
_index_generation = 0
_inflight_scans: dict[tuple[int, str], dict] = {}
_category_snapshots: dict[str, dict] = {}
_folder_entry_cache: dict[str, dict] = {}
_nfo_id_cache: dict[str, tuple[tuple[int, int, int], str | None, str | None, str]] = {}

# Leicht anpassbare Liste allgemeiner Wörter, die allein keinen Treffer begründen
GENERAL_WORDS = {
    "man",
    "men",
    "woman",
    "women",
    "love",
    "night",
    "day",
    "big",
    "little",
    "new",
    "world",
    "story",
    "part",
    "teil",
}

STOP_WORDS = {
    "der",
    "die",
    "das",
    "ein",
    "eine",
    "one",
    "the",
    "a",
    "an",
    "und",
    "and",
    "of",
    "&",
    "in",
    "on",
    "at",
    "to",
    "for",
    "with",
    "from",
    "by",
    "im",
    "auf",
    "mit",
    "von",
    "zu",
    "fuer",
}

_STRIP_UNICODE_CATEGORIES = {"Co", "Cc", "Cf", "Cs"}

RELEASE_TAG_TOKENS = {
    "480p",
    "720p",
    "1080p",
    "2160p",
    "x264",
    "x265",
    "bluray",
    "dvd",
    "remux",
    "proper",
    "repack",
    "extended",
    "uncut",
    "german",
    "multi",
    "dual",
}

# Einzelbuchstaben 'v' und 'x' sind bewusst NICHT enthalten, damit Titel wie
# "X-Men" ihr bedeutungstragendes Token 'x' behalten (AK12).
SEQUEL_NUMBER_TOKENS = {
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "ii",
    "iii",
    "iv",
    "vi",
    "vii",
    "viii",
    "ix",
}

_BRACKET_RE = re.compile(r"\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}")
_RESOLUTION_TOKEN_RE = re.compile(r"^\d{3,4}[pi]$")
_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")

# Obergrenze für verschachtelte Klammer-Durchläufe in _clean_title_and_tokens,
# um bei pathologischen Eingaben quadratische Laufzeit O(n²) zu verhindern.
_MAX_BRACKET_DEPTH = 10


def _strip_special_unicode(value: str) -> str:
    """Entfernt Unicode-Zeichen der Kategorien Co, Cc, Cf und Cs (z. B. SMB/NAS-Mapping)."""
    if not value or not isinstance(value, str):
        return ""
    return "".join(
        ch for ch in value if unicodedata.category(ch) not in _STRIP_UNICODE_CATEGORIES
    )


def _normalize_exclude_set(exclude) -> set[str]:
    """Normalisiert `exclude_folder` (str) bzw. `exclude_folders` (Iterable[str])."""
    if not exclude:
        return set()
    items = [exclude] if isinstance(exclude, str) else exclude
    result = set()
    for item in items:
        if not isinstance(item, str):
            continue
        raw_val = item.strip()
        if raw_val:
            result.add(raw_val)
        clean_val = _strip_special_unicode(raw_val).strip()
        if clean_val:
            result.add(clean_val)
    return result


def _is_excluded(
    folder_name: str,
    rel_path: str,
    full_path: str,
    category_root: str,
    exclude_set: set[str],
) -> bool:
    """Prüft `exclude_set` gegen bereinigte und rohe Ordner-/Pfadnamen."""
    if not exclude_set:
        return False
    if folder_name in exclude_set or rel_path in exclude_set:
        return True
    raw_folder = os.path.basename(full_path)
    if raw_folder in exclude_set:
        return True
    try:
        raw_rel_path = os.path.relpath(full_path, category_root).replace(os.sep, "/")
    except ValueError:
        raw_rel_path = raw_folder
    return raw_rel_path in exclude_set


def _put_bounded(cache_dict: dict, key, value) -> None:
    """Fügt `key -> value` mit FIFO-Kappung bei `_MAX_CACHE_ENTRIES` ein (Caller hält `_cache_lock`)."""
    if key not in cache_dict:
        while len(cache_dict) >= _MAX_CACHE_ENTRIES:
            oldest_key = next(iter(cache_dict))
            cache_dict.pop(oldest_key, None)
    cache_dict[key] = value


def invalidate_similar_titles_cache() -> None:
    """Invalidiert Kategorie-Snapshots; Ordner-/NFO-Caches prüfen weiterhin per `os.stat`."""
    global _index_generation
    with _cache_lock:
        _index_generation += 1
        _category_snapshots.clear()


def clear_similar_titles_cache() -> None:
    """Leert alle Snapshot-, Ordnerstruktur- und NFO-Metadaten-Caches vollständig."""
    global _index_generation
    with _cache_lock:
        _index_generation += 1
        _category_snapshots.clear()
        _folder_entry_cache.clear()
        _nfo_id_cache.clear()


def _resolve_movie_nfo_from_files(folder_path: str, visible_files: list[str]) -> str | None:
    """Ermittelt die primäre Film-NFO direkt aus bereits gescannten Dateinamen.

    Reihenfolge: `movie.nfo` -> `<raw_folder>.nfo` -> `<clean_folder>.nfo` ->
    Fallback analog `find_primary_nfo(..., is_movie=True)`.
    """
    raw_folder_name = os.path.basename(folder_path)
    clean_folder_name = _strip_special_unicode(raw_folder_name)
    file_set = set(visible_files)

    candidate_names = ["movie.nfo", f"{raw_folder_name}.nfo"]
    if clean_folder_name and clean_folder_name != raw_folder_name:
        candidate_names.append(f"{clean_folder_name}.nfo")
    for candidate_name in candidate_names:
        if candidate_name in file_set:
            return os.path.join(folder_path, candidate_name)

    nfos = [fn for fn in visible_files if fn.lower().endswith(".nfo")]
    if not nfos:
        return None

    videos = [
        fn
        for fn in visible_files
        if os.path.splitext(fn)[1].lower() in _PRIMARY_NFO_VIDEO_EXTENSIONS
    ]
    if len(videos) == 1:
        expected_nfo = f"{os.path.splitext(videos[0])[0]}.nfo"
        if expected_nfo in nfos:
            return os.path.join(folder_path, expected_nfo)

    for nfo in nfos:
        if nfo.lower() == "movie.nfo":
            return os.path.join(folder_path, nfo)

    return None


def _inspect_folder_cached(folder_path: str, need_subdirs: bool) -> dict | None:
    """Analysiert einen Ordner in einem `os.scandir`-Pass mit `(mtime_ns, ino)`-Cache."""
    try:
        folder_stat = os.stat(folder_path)
    except OSError as exc:
        log_message(f"⚠️ [Ähnliche Titel] Ordnerstatus nicht prüfbar: {folder_path} ({exc})")
        return None

    dir_sig = (folder_stat.st_mtime_ns, folder_stat.st_ino)
    with _cache_lock:
        cached = _folder_entry_cache.get(folder_path)
    if cached is not None and cached["dir_sig"] == dir_sig and (not need_subdirs or "subdirs" in cached):
        return cached

    try:
        with os.scandir(folder_path) as scan_iter:
            entries = sorted(list(scan_iter), key=lambda entry: entry.name)
    except OSError as exc:
        log_message(f"⚠️ [Ähnliche Titel] Unterordner nicht lesbar: {folder_path} ({exc})")
        clean_name = _strip_special_unicode(os.path.basename(folder_path))
        cleaned_title, meaningful_tokens = _clean_title_and_tokens(clean_name)
        fallback_info = {
            "dir_sig": dir_sig,
            "has_direct_media": True,
            "nfo_path": None,
            "nfo_resolved": False,
            "cleaned_title": cleaned_title,
            "meaningful_tokens": frozenset(meaningful_tokens),
        }
        if need_subdirs:
            fallback_info["subdirs"] = []
        return fallback_info

    visible_files: list[str] = []
    subdirs: list[str] = []
    for entry in entries:
        if entry.name.startswith("."):
            continue
        is_file = False
        try:
            is_file = entry.is_file()
        except OSError as exc:
            log_message(f"⚠️ [Ähnliche Titel] Dateistatus nicht prüfbar: {entry.path} ({exc})")
        if is_file:
            visible_files.append(entry.name)
            continue
        if need_subdirs:
            is_dir = False
            try:
                is_dir = entry.is_dir()
            except OSError as exc:
                log_message(f"⚠️ [Ähnliche Titel] Ordnerstatus nicht prüfbar: {entry.path} ({exc})")
            if is_dir:
                subdirs.append(entry.name)

    has_direct_media = any(
        os.path.splitext(fn)[1].lower() in VIDEO_EXTENSIONS
        or os.path.splitext(fn)[1].lower() == ".nfo"
        for fn in visible_files
    )
    nfo_path = _resolve_movie_nfo_from_files(folder_path, visible_files)
    clean_name = _strip_special_unicode(os.path.basename(folder_path))
    cleaned_title, meaningful_tokens = _clean_title_and_tokens(clean_name)

    info = {
        "dir_sig": dir_sig,
        "has_direct_media": has_direct_media,
        "nfo_path": nfo_path,
        "nfo_resolved": True,
        "cleaned_title": cleaned_title,
        "meaningful_tokens": frozenset(meaningful_tokens),
    }
    if need_subdirs:
        info["subdirs"] = [] if has_direct_media else subdirs

    with _cache_lock:
        _put_bounded(_folder_entry_cache, folder_path, info)
    return info


def _snapshot_genres_unchanged(snap: dict) -> bool:
    """Prüft, ob alle im Snapshot erfassten Genre-Ordner unverändert sind."""
    for genre_path, expected_sig in snap["genre_sigs"].items():
        try:
            genre_stat = os.stat(genre_path)
            if (genre_stat.st_mtime_ns, genre_stat.st_ino) != expected_sig:
                return False
        except OSError:
            return False
    return True


def _get_category_index(category_root: str) -> list[dict]:
    """Erstellt oder liefert den gecachten 2-Ebenen-Strukturindex für `category_root`.

    Öffnet keine `.nfo`-Dateien; parallele Scans derselben Generation teilen sich
    über `_inflight_scans` denselben Durchlauf (Single-Flight).
    """
    if not category_root or not os.path.isdir(category_root):
        return []

    norm_root = os.path.abspath(category_root)
    checked_snap = None

    while True:
        try:
            root_stat = os.stat(norm_root)
        except OSError as exc:
            log_message(f"⚠️ [Ähnliche Titel] Kategorie-Ordner nicht lesbar: {category_root} ({exc})")
            return []
        root_sig = (root_stat.st_mtime_ns, root_stat.st_ino)

        candidate_snap = None
        inflight = None
        is_leader = False
        with _cache_lock:
            start_gen = _index_generation
            # Stufe A: Kurzlebiger Kategorie-Snapshot (max. _SNAPSHOT_TTL_S).
            # Atomar unter demselben Lock vor der Leader-Registrierung prüfen,
            # damit ein inzwischen beendeter Scan keinen zweiten Durchlauf auslöst.
            snap = _category_snapshots.get(norm_root)
            if (
                snap is not None
                and snap is not checked_snap
                and snap["generation"] == start_gen
                and (time.monotonic() - snap["built_at"]) < _SNAPSHOT_TTL_S
                and snap["root_sig"] == root_sig
            ):
                candidate_snap = snap
            else:
                sf_key = (start_gen, norm_root)
                inflight = _inflight_scans.get(sf_key)
                if inflight is None:
                    inflight = {"event": threading.Event(), "result": None}
                    _inflight_scans[sf_key] = inflight
                    is_leader = True

        if candidate_snap is not None:
            if _snapshot_genres_unchanged(candidate_snap):
                with _cache_lock:
                    if _index_generation == candidate_snap["generation"]:
                        return candidate_snap["candidates"]
            checked_snap = candidate_snap
            continue

        if not is_leader:
            inflight["event"].wait()
            with _cache_lock:
                same_gen = _index_generation == start_gen
            if same_gen and inflight["result"] is not None:
                return inflight["result"]
            continue

        candidates: list[dict] = []
        genre_sigs: dict[str, tuple[int, int]] = {}
        try:
            try:
                root_stat = os.stat(norm_root)
                root_sig = (root_stat.st_mtime_ns, root_stat.st_ino)
            except OSError as exc:
                log_message(f"⚠️ [Ähnliche Titel] Kategorie-Ordner nicht lesbar: {category_root} ({exc})")
                inflight["result"] = []
                return []

            try:
                with os.scandir(norm_root) as scan_iter:
                    level1_entries = sorted(list(scan_iter), key=lambda entry: entry.name)
            except OSError as exc:
                log_message(f"⚠️ [Ähnliche Titel] Kategorie-Ordner nicht lesbar: {category_root} ({exc})")
                inflight["result"] = []
                return []

            for entry1 in level1_entries:
                if entry1.name.startswith("."):
                    continue
                path1 = entry1.path
                try:
                    if not entry1.is_dir():
                        continue
                except OSError as exc:
                    log_message(f"⚠️ [Ähnliche Titel] Ordnerstatus nicht prüfbar: {path1} ({exc})")
                    continue

                clean_entry1 = _strip_special_unicode(entry1.name)
                if not clean_entry1:
                    continue

                info1 = _inspect_folder_cached(path1, need_subdirs=True)
                if info1 is None:
                    continue

                candidates.append(
                    {
                        "folder_name": clean_entry1,
                        "rel_path": clean_entry1,
                        "full_path": path1,
                        "cleaned_title": info1["cleaned_title"],
                        "meaningful_tokens": info1["meaningful_tokens"],
                        "nfo_path": info1["nfo_path"],
                        "nfo_resolved": info1["nfo_resolved"],
                    }
                )

                if not info1["has_direct_media"]:
                    genre_sigs[path1] = info1["dir_sig"]
                    for entry2_name in info1.get("subdirs", []):
                        clean_entry2 = _strip_special_unicode(entry2_name)
                        if not clean_entry2:
                            continue
                        path2 = os.path.join(path1, entry2_name)
                        info2 = _inspect_folder_cached(path2, need_subdirs=False)
                        if info2 is None:
                            continue
                        candidates.append(
                            {
                                "folder_name": clean_entry2,
                                "rel_path": f"{clean_entry1}/{clean_entry2}",
                                "full_path": path2,
                                "cleaned_title": info2["cleaned_title"],
                                "meaningful_tokens": info2["meaningful_tokens"],
                                "nfo_path": info2["nfo_path"],
                                "nfo_resolved": info2["nfo_resolved"],
                            }
                        )

            inflight["result"] = candidates
            with _cache_lock:
                if _index_generation == start_gen:
                    _category_snapshots[norm_root] = {
                        "built_at": time.monotonic(),
                        "generation": start_gen,
                        "root_sig": root_sig,
                        "genre_sigs": genre_sigs,
                        "candidates": candidates,
                    }
                if _inflight_scans.get(sf_key) is inflight:
                    _inflight_scans.pop(sf_key, None)
            inflight["event"].set()
            return candidates
        finally:
            with _cache_lock:
                if _inflight_scans.get(sf_key) is inflight:
                    _inflight_scans.pop(sf_key, None)
            inflight["event"].set()


def _iter_candidate_folders(category_root: str) -> list[tuple[str, str, str]]:
    """Liefert Kandidatenordner bis max. 2 Ebenen unterhalb von `category_root`."""
    return [
        (cand["folder_name"], cand["rel_path"], cand["full_path"])
        for cand in _get_category_index(category_root)
    ]


def _resolve_movie_nfo(folder_path: str) -> str | None:
    """Ermittelt die Film-NFO nach Fakten-Korrektur 3.

    Reihenfolge: `movie.nfo` -> `<ordnername>.nfo` -> `find_primary_nfo(..., is_movie=True)`.
    """
    folder_name = os.path.basename(folder_path)
    clean_folder_name = _strip_special_unicode(folder_name)
    candidate_names = ["movie.nfo", f"{folder_name}.nfo"]
    if clean_folder_name and clean_folder_name != folder_name:
        candidate_names.append(f"{clean_folder_name}.nfo")
    for candidate_name in candidate_names:
        candidate_path = os.path.join(folder_path, candidate_name)
        if os.path.isfile(candidate_path):
            return candidate_path

    primary = find_primary_nfo(folder_path, is_movie=True)
    if primary and os.path.isfile(primary):
        return primary
    return None


def _load_cached_nfo_id(nfo_path: str) -> tuple[str | None, str | None, str]:
    """Liest Provider und ID einer Film-NFO lazy mit `(mtime_ns, size, ino)`-Cache."""
    try:
        nfo_stat = os.stat(nfo_path)
    except OSError:
        with _cache_lock:
            _nfo_id_cache.pop(nfo_path, None)
        return None, None, "empty"

    nfo_sig = (nfo_stat.st_mtime_ns, nfo_stat.st_size, nfo_stat.st_ino)
    with _cache_lock:
        cached = _nfo_id_cache.get(nfo_path)
    if cached is not None and cached[0] == nfo_sig:
        return cached[1], cached[2], cached[3]

    meta = read_nfo_metadata(nfo_path)
    if not meta:
        meta_provider, meta_id, outcome = None, None, "empty"
    else:
        meta_provider = str(meta.get("mw_provider") or "").strip().lower()
        meta_id = str(meta.get("mw_showid") or "").strip()
        if not meta_provider or not meta_id:
            outcome = "missing_id"
        elif meta_provider not in ALLOWED_NFO_PROVIDER_LABELS:
            outcome = "non_whitelisted"
        else:
            outcome = "ok"

    with _cache_lock:
        _put_bounded(_nfo_id_cache, nfo_path, (nfo_sig, meta_provider, meta_id, outcome))
    return meta_provider, meta_id, outcome


def _clean_title_and_tokens(raw_title: str) -> tuple[str, set[str]]:
    """Bereinigt einen Filmtitel/Ordnernamen für Stufe 2.

    Gibt `(cleaned_title, meaningful_tokens)` zurück, wobei `meaningful_tokens`
    alle bereinigten Tokens enthält, die nicht in `GENERAL_WORDS` stehen.
    """
    cleaned_raw = _strip_special_unicode(raw_title)
    if not cleaned_raw:
        return "", set()

    text = unicodedata.normalize("NFC", cleaned_raw).lower()
    text = (
        text.replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
        .replace("ß", "ss")
    )

    # Klammerinhalte (…), […], {…} iterativ von innen nach außen entfernen.
    # Die Schleife ist auf _MAX_BRACKET_DEPTH Durchläufe begrenzt, damit auch
    # tief verschachtelte oder pathologische Eingaben strikt in O(n) laufen;
    # evtl. übrig bleibende Einzelklammern entfernt anschließend _NON_ALNUM_RE.
    for _ in range(_MAX_BRACKET_DEPTH):
        updated = _BRACKET_RE.sub(" ", text)
        if updated == text:
            break
        text = updated

    text = _NON_ALNUM_RE.sub(" ", text)
    raw_tokens = text.split()

    cleaned_tokens: list[str] = []
    for token in raw_tokens:
        if token in RELEASE_TAG_TOKENS or _RESOLUTION_TOKEN_RE.match(token):
            continue
        if token in STOP_WORDS:
            continue
        if token in SEQUEL_NUMBER_TOKENS:
            continue
        cleaned_tokens.append(token)

    cleaned_title = " ".join(cleaned_tokens)
    meaningful_tokens = {tok for tok in cleaned_tokens if tok not in GENERAL_WORDS}
    return cleaned_title, meaningful_tokens


def find_movie_folders_by_id(
    category_root: str,
    provider: str | None,
    movie_id: str | int | None,
    exclude_folder: str | None = None,
) -> list[dict]:
    """Sucht Filmordner mit derselben TMDb-Film-ID in `category_root` (Stufe 1)."""
    norm_provider = str(provider or "").strip().lower()
    norm_movie_id = str(movie_id or "").strip()

    if norm_provider not in ALLOWED_MOVIE_ID_PROVIDERS or not norm_movie_id:
        log_message(
            f"ℹ️ [Ähnliche Titel] Stufe-1-ID-Abgleich übersprungen "
            f"(provider={provider!r}, movie_id={movie_id!r})."
        )
        return []

    if not category_root or not os.path.isdir(category_root):
        return []

    exclude_set = _normalize_exclude_set(exclude_folder)
    matches: list[dict] = []

    for cand in _get_category_index(category_root):
        folder_name = cand["folder_name"]
        rel_path = cand["rel_path"]
        full_path = cand["full_path"]
        if _is_excluded(folder_name, rel_path, full_path, category_root, exclude_set):
            continue

        try:
            nfo_path = cand["nfo_path"]
            if not cand["nfo_resolved"]:
                nfo_path = _resolve_movie_nfo(full_path)
            if not nfo_path:
                continue

            meta_provider, meta_id, outcome = _load_cached_nfo_id(nfo_path)
            if outcome == "empty":
                log_message(f"⚠️ [Ähnliche Titel] NFO leer oder nicht lesbar: {nfo_path}")
                continue
            if outcome == "missing_id":
                log_message(f"⚠️ [Ähnliche Titel] Keine gültige ID in NFO gefunden: {nfo_path}")
                continue
            if outcome == "non_whitelisted":
                log_message(
                    f"ℹ️ [Ähnliche Titel] NFO-Provider '{meta_provider}' in '{rel_path}' "
                    f"nicht in TMDb-Whitelist, überspringe Ordner."
                )
                continue

            if meta_id == norm_movie_id:
                matches.append({"folder": folder_name, "relative_path": rel_path})
        except Exception as exc:
            log_message(f"⚠️ [Ähnliche Titel] Fehler beim Lesen der NFO in '{rel_path}': {exc}")

    matches.sort(key=lambda item: (item["folder"].lower(), item["relative_path"].lower()))
    return matches


def find_similar_movie_folders_by_name(
    category_root: str,
    movie_name: str | None,
    exclude_folders=None,
    limit: int = 10,
) -> list[dict]:
    """Sucht ähnliche Filmordner anhand der Ordnernamen-Heuristik (Stufe 2)."""
    if not category_root or not os.path.isdir(category_root) or not movie_name:
        return []

    source_clean, source_meaningful = _clean_title_and_tokens(movie_name)
    # Leer-Guard (gilt verbindlich für Wort- und Präfixregel, AK13 / plan-review B1)
    if not source_meaningful or not source_clean:
        return []

    exclude_set = _normalize_exclude_set(exclude_folders)
    matches: list[dict] = []

    for cand in _get_category_index(category_root):
        folder_name = cand["folder_name"]
        rel_path = cand["rel_path"]
        full_path = cand["full_path"]
        if _is_excluded(folder_name, rel_path, full_path, category_root, exclude_set):
            continue

        cand_clean = cand["cleaned_title"]
        cand_meaningful = cand["meaningful_tokens"]
        if not cand_meaningful or not cand_clean:
            continue

        shared_count = len(source_meaningful & cand_meaningful)
        is_prefix = source_clean.startswith(cand_clean) or cand_clean.startswith(source_clean)
        overlap = max(shared_count, 2 if is_prefix else 0)

        if overlap > 0:
            matches.append(
                {
                    "folder": folder_name,
                    "relative_path": rel_path,
                    "overlap": overlap,
                }
            )

    matches.sort(
        key=lambda item: (-item["overlap"], item["folder"].lower(), item["relative_path"].lower())
    )
    if limit is not None and limit >= 0:
        return matches[:limit]
    return matches
