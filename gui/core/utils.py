import os
import sys
import re
import copy
import json
import time
import threading

# Ensure common Homebrew/user paths are in PATH on macOS (especially when started from Finder/.app)
if sys.platform == "darwin":
    _current_path = os.environ.get("PATH", "")
    _paths = _current_path.split(os.pathsep)
    _extra_paths = ["/opt/homebrew/bin", "/usr/local/bin"]
    # Remove existing instances to guarantee correct ordering and avoid duplicates
    _paths = [_p for _p in _paths if _p not in _extra_paths]
    _paths = _extra_paths + _paths
    os.environ["PATH"] = os.pathsep.join(_paths)

from gui.core.persistence import (
    load_settings,
    save_settings,
    get_data_dir_path,
    settings_lock,
    classify_storage_target,
    merge_storage_targets,
    normalize_settings_model,
)
DATA_DIR = get_data_dir_path()
PROFILES_DIR = os.path.join(DATA_DIR, "profiles")
HISTORY_FILE = os.path.join(DATA_DIR, "konv_history.json")
MW_APP_VERSION = os.environ.get("MW_APP_VERSION", "1.3.0")

def clean_show_name(show_name):
    if not show_name:
        return "default"
    # Keep alphanumeric, spaces, dots, dashes, underscores
    cleaned = re.sub(r"[^a-zA-Z0-9\s._-]", "", show_name)
    # Remove trailing/leading spaces or dots
    cleaned = cleaned.strip(" .")
    return cleaned or "default"

def parse_conf_file(filepath):
    data = {}
    if not os.path.exists(filepath):
        return data
    try:
        with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                if "=" in line:
                    k, v = line.split("=", 1)
                    k = k.strip()
                    v = v.strip().strip('"').strip("'")
                    data[k] = v
    except Exception as e:
        print(f"Error parsing legacy conf file {filepath}: {e}")
    return data

def resolve_confined_profile_path(profiles_dir: str, filename: str) -> str:
    """
    Validates a profile directory and JSON filename and returns the resolved real path
    confined strictly inside `profiles_dir` without following symlinks.
    """
    if not isinstance(profiles_dir, str) or not profiles_dir.strip():
        raise ValueError("Ungültiges Profilverzeichnis.")
    trimmed_dir = profiles_dir.rstrip("/\\")
    if trimmed_dir and os.path.islink(trimmed_dir):
        raise ValueError("Ungültiges Profilverzeichnis (Symlink nicht erlaubt).")

    if not isinstance(filename, str):
        raise ValueError("Ungültiger Profil-Dateiname.")
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in filename):
        raise ValueError("Ungültiger Profil-Dateiname (Steuerzeichen nicht erlaubt).")
    if "/" in filename or "\\" in filename or (os.altsep and os.altsep in filename):
        raise ValueError("Ungültiger Profil-Dateiname (Pfadtrenner nicht erlaubt).")
    if os.path.basename(filename) != filename or not filename.endswith(".json"):
        raise ValueError("Ungültiger Profil-Dateiname (nur .json-Dateinamen erlaubt).")

    stem = filename[:-5]
    if not stem or not stem.strip() or stem.strip() in {".", ".."}:
        raise ValueError("Ungültiger Profil-Dateiname.")

    raw_joined = os.path.join(profiles_dir, filename)
    if os.path.islink(raw_joined):
        raise ValueError("Ungültiger Profil-Pfad (Symlink nicht erlaubt).")

    base_real = os.path.realpath(profiles_dir)
    raw_candidate = os.path.join(base_real, filename)
    if os.path.islink(raw_candidate):
        raise ValueError("Ungültiger Profil-Pfad (Symlink nicht erlaubt).")

    candidate_real = os.path.realpath(raw_candidate)
    try:
        common = os.path.commonpath([base_real, candidate_real])
    except ValueError as exc:
        raise ValueError("Profil-Pfad liegt außerhalb des erlaubten Verzeichnisses.") from exc

    if common != base_real or os.path.dirname(candidate_real) != base_real:
        raise ValueError("Profil-Pfad liegt außerhalb des erlaubten Verzeichnisses.")

    return candidate_real

def get_profiles_dir():
    settings = load_settings()
    default_dir = os.path.join(DATA_DIR, "profiles")
    path = settings.get("profiles_path", default_dir)
    if not isinstance(path, str) or not path.strip():
        path = default_dir
    os.makedirs(path, exist_ok=True)
    return path

def load_show_profile(show_name):
    clean_name = clean_show_name(show_name)
    sentinel = {"__mw_invalid_profile__": True}
    profile = None

    try:
        local_path = resolve_confined_profile_path(get_profiles_dir(), f"{clean_name}.json")
    except ValueError as e:
        print(f"Ungültiger Profilpfad für '{show_name}': {e}")
        local_path = None

    if local_path:
        bak_path = local_path + ".bak"
        tmp_path = local_path + ".tmp"
        with persistence.profiles_lock:
            if os.path.islink(local_path) or os.path.islink(bak_path) or os.path.islink(tmp_path):
                print(f"Ungültiger Profilpfad (Symlink nicht erlaubt) für '{show_name}'.")
            elif not os.path.exists(local_path) and os.path.exists(bak_path):
                bak_data = persistence.read_json_file(bak_path, persistence.profiles_lock, default_data=sentinel)
                if isinstance(bak_data, dict) and "__mw_invalid_profile__" not in bak_data:
                    persistence.write_json_file(local_path, persistence.profiles_lock, bak_data)
                    profile = bak_data
            elif os.path.exists(local_path) or os.path.exists(bak_path):
                data = persistence.read_json_file(local_path, persistence.profiles_lock, default_data=sentinel)
                if isinstance(data, dict) and "__mw_invalid_profile__" not in data:
                    profile = data
                else:
                    print(f"Profil {local_path} hat unerwartetes Format oder ist ungültig, wird ignoriert.")

    # Fallback to legacy config
    if not profile:
        legacy_dirs = [
            os.path.expanduser("~/.config/mediawerkzeug/profiles"),
            os.path.expanduser("~/.config/mediawerkzeug")
        ]
        
        # Try different naming variants in legacy dir
        variants = [
            show_name,
            clean_name,
            re.sub(r"\s+\[.*\]", "", show_name).strip() # strip provider suffix like [TMDB_TV]
        ]
        
        legacy_data = None
        for ldir in legacy_dirs:
            if not os.path.exists(ldir):
                continue
            for var in variants:
                if not var:
                    continue
                conf_path = os.path.join(ldir, f"{var}.conf")
                if os.path.exists(conf_path):
                    legacy_data = parse_conf_file(conf_path)
                    break
            if legacy_data:
                break
                
        if legacy_data:
            # Migrate keys
            profile = {
                "pcloud_sonstiges": legacy_data.get("PROFIL_PCLOUD_SONSTIGES", "n"),
                "auto_h265": legacy_data.get("PROFIL_AUTO_H265", "n"),
                "schema": legacy_data.get("PROFIL_SCHEMA", "staffeln"),
                "provider": legacy_data.get("PROFIL_PROVIDER", "")
            }
            # Save migrated profile locally
            save_show_profile(show_name, profile)

    if not profile:
        # Default profile
        profile = {
            "pcloud_sonstiges": "n",
            "auto_h265": "n",
            "schema": "staffeln",
            "provider": "",
            "force_absolute_season_1": False,
            "is_custom": False
        }
    else:
        profile["is_custom"] = True
        
    # Ensure all required default values are set
    if "force_absolute_season_1" not in profile:
        profile["force_absolute_season_1"] = False
        
    return profile

def save_show_profile(show_name, profile_data):
    if not isinstance(profile_data, dict):
        return False
    clean_name = clean_show_name(show_name)
    try:
        local_path = resolve_confined_profile_path(get_profiles_dir(), f"{clean_name}.json")
    except ValueError as e:
        print(f"Error saving show profile for '{show_name}': {e}")
        return False
    with persistence.profiles_lock:
        if os.path.islink(local_path) or os.path.islink(local_path + ".bak") or os.path.islink(local_path + ".tmp"):
            print(f"Error saving show profile for '{show_name}': Symlink nicht erlaubt.")
            return False
        return persistence.write_json_file(local_path, persistence.profiles_lock, profile_data)

def load_konv_history():
    if os.path.exists(HISTORY_FILE):
        try:
            with open(HISTORY_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"Error loading conversion history from {HISTORY_FILE}: {e}")

    # Fallback to legacy history
    legacy_path = os.path.expanduser("~/.mw_konv_history")
    history = []
    if os.path.exists(legacy_path):
        try:
            with open(legacy_path, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    parts = line.split("|")
                    if len(parts) == 3:
                        try:
                            quality = int(parts[0])
                        except ValueError:
                            quality = parts[0]
                        codec = parts[1]
                        try:
                            ratio = float(parts[2])
                        except ValueError:
                            ratio = 0.5 # default fallback
                        history.append({
                            "quality": quality,
                            "codec": codec,
                            "ratio": ratio
                        })
            # Save migrated history locally
            save_konv_history(history)
            return history
        except Exception as e:
            print(f"Error migrating legacy history from {legacy_path}: {e}")
            
    return history

def save_konv_history(history_data):
    try:
        with open(HISTORY_FILE, "w", encoding="utf-8") as f:
            json.dump(history_data, f, indent=4, ensure_ascii=False)
        return True
    except Exception as e:
        print(f"Error saving conversion history to {HISTORY_FILE}: {e}")
        return False

# settings management is now delegated to gui.core.persistence
import gui.core.persistence as persistence

_MOCK_SETTINGS = None

def load_settings():
    if _MOCK_SETTINGS is not None:
        return _MOCK_SETTINGS
    if persistence._MOCK_SETTINGS is not None:
        return persistence._MOCK_SETTINGS
    return persistence.load_settings()

def save_settings(settings):
    # Sync mock settings if it's set
    global _MOCK_SETTINGS
    if _MOCK_SETTINGS is not None:
        _MOCK_SETTINGS = settings
        return True
    return persistence.save_settings(settings)

def get_runtime_capabilities():
    runtime = os.environ.get("MW_RUNTIME", "desktop").lower()
    if runtime not in ("desktop", "docker"):
        runtime = "desktop"
    
    is_docker = (runtime == "docker")

    dev_val = os.environ.get("MW_DEV_MODE", "false").strip().lower()
    dev_mode = dev_val in ("true", "1", "yes", "on")
    
    return {
        "runtime": runtime,
        "dev_mode": dev_mode,
        "capabilities": {
            "open_local_folder": not is_docker,
            "mount_nas": not is_docker,
            "native_notifications": not is_docker,
            "import_sources": True,
            "browser_upload": False,
            "safe_delete": True
        }
    }

_FORBIDDEN_ROOTS = (
    "/config",
    "/etc",
    "/private/etc",
    "/proc",
    "/sys",
    "/dev",
    "/run",
    "/bin",
    "/sbin",
    "/usr",
    "/boot",
    "/root",
    "/host_mnt",
    "/grpcfuse",
    "/grpcfs",
)

_FORBIDDEN_DATA_SUBDIRS = (
    "collections",
    "profiles",
    "backups",
    "logs",
    "quarantine",
    "rclone",
)


def _is_same_or_subpath(candidate: str, base: str) -> bool:
    if not candidate or not base or base == "/":
        return False
    try:
        return os.path.commonpath([candidate, base]) == base
    except ValueError:
        return False


def _is_forbidden_allowed_root(raw_or_resolved_path: str) -> bool:
    """Return True if ``raw_or_resolved_path`` targets ``/``, system trees, ``APP_ROOT``, or internal persistence paths."""
    if not isinstance(raw_or_resolved_path, str):
        return False
    stripped = raw_or_resolved_path.strip()
    if not stripped:
        return False
    if "\x00" in stripped:
        return True

    try:
        expanded = os.path.expanduser(stripped)
        norm_raw = os.path.normpath(expanded)
        resolved = os.path.realpath(expanded)
    except (OSError, ValueError):
        return True

    candidates: list[str] = []
    for cand in (norm_raw, resolved):
        if cand and os.path.isabs(cand) and cand not in candidates:
            candidates.append(cand)
    if not candidates:
        return False

    forbidden_trees: list[str] = []
    for root in _FORBIDDEN_ROOTS:
        if root not in forbidden_trees:
            forbidden_trees.append(root)
        try:
            real_root = os.path.realpath(root)
        except (OSError, ValueError):
            real_root = ""
        if real_root and real_root != "/" and real_root not in forbidden_trees:
            forbidden_trees.append(real_root)

    raw_app_root = getattr(persistence, "APP_ROOT", "")
    if raw_app_root:
        for app_cand in (os.path.normpath(raw_app_root), os.path.realpath(raw_app_root)):
            if app_cand and app_cand != "/" and os.path.isabs(app_cand) and app_cand not in forbidden_trees:
                forbidden_trees.append(app_cand)

    data_roots: list[str] = []
    raw_data_dir = persistence.get_data_dir_path()
    if raw_data_dir:
        expanded_data = os.path.expanduser(raw_data_dir)
        for data_cand in (os.path.normpath(expanded_data), os.path.realpath(expanded_data)):
            if data_cand and data_cand != "/" and os.path.isabs(data_cand) and data_cand not in data_roots:
                data_roots.append(data_cand)

    # Exact config file paths (never their dirname/parent so sibling media dirs in temp_dir stay allowed)
    forbidden_files: list[str] = []
    for raw_file in (
        persistence.get_settings_file_path(),
        persistence.get_env_file_path(),
        os.environ.get("RCLONE_CONFIG") or "/config/rclone/rclone.conf",
    ):
        if not isinstance(raw_file, str) or not raw_file.strip():
            continue
        try:
            expanded_file = os.path.expanduser(raw_file.strip())
            for file_cand in (os.path.normpath(expanded_file), os.path.realpath(expanded_file)):
                if file_cand and file_cand != "/" and os.path.isabs(file_cand) and file_cand not in forbidden_files:
                    forbidden_files.append(file_cand)
        except (OSError, ValueError):
            continue

    for cand in candidates:
        if cand == "/":
            return True
        for tree in forbidden_trees:
            if _is_same_or_subpath(cand, tree):
                return True
        for f_path in forbidden_files:
            if _is_same_or_subpath(cand, f_path):
                return True
        for data_root in data_roots:
            if cand == data_root:
                return True
            for subdir in _FORBIDDEN_DATA_SUBDIRS:
                sub_path = os.path.join(data_root, subdir)
                if _is_same_or_subpath(cand, sub_path):
                    return True
                try:
                    real_sub = os.path.realpath(sub_path)
                except (OSError, ValueError):
                    real_sub = ""
                if real_sub and real_sub != "/" and _is_same_or_subpath(cand, real_sub):
                    return True
    return False


def _find_forbidden_settings_path(params: dict) -> tuple[str, str] | None:
    """Return ``(field_name, raw_path)`` if any non-empty settings path targets a forbidden root."""
    if not isinstance(params, dict):
        return None
    for field_name in ("inbox_dir", "outbox_dir", "nas_root", "pcloud_dir"):
        if field_name in params:
            val = params.get(field_name)
            if isinstance(val, str) and val.strip() and _is_forbidden_allowed_root(val):
                return field_name, val.strip()

    if isinstance(params.get("storage_targets"), list):
        for target in params["storage_targets"]:
            if not isinstance(target, dict):
                continue
            for path_key in ("root_path", "path"):
                val = target.get(path_key)
                if isinstance(val, str) and val.strip() and _is_forbidden_allowed_root(val):
                    return "storage_targets", val.strip()

    for list_field in ("import_sources", "local_download_folders"):
        entries = params.get(list_field)
        if not isinstance(entries, list):
            continue
        for entry in entries:
            val = entry if isinstance(entry, str) else (entry.get("path") if isinstance(entry, dict) else None)
            if isinstance(val, str) and val.strip() and _is_forbidden_allowed_root(val):
                return list_field, val.strip()
    return None


def get_allowed_roots(check_exists=True):
    settings = load_settings()
    roots = []
    
    def add_root(p):
        if p and isinstance(p, str):
            p = p.strip()
            if p:
                try:
                    if not _is_forbidden_allowed_root(p):
                        resolved = os.path.realpath(os.path.expanduser(p))
                        if not _is_forbidden_allowed_root(resolved):
                            roots.append(resolved)
                except Exception:
                    pass

    add_root(settings.get("inbox_dir"))
    add_root(settings.get("outbox_dir"))
    add_root(settings.get("nas_root"))
    
    for t in settings.get("storage_targets", []):
        if isinstance(t, dict):
            add_root(t.get("root_path") or t.get("path"))
            
    for s in settings.get("import_sources", []):
        if isinstance(s, str):
            add_root(s)
        elif isinstance(s, dict):
            add_root(s.get("path"))
            
    for f in settings.get("local_download_folders", []):
        if isinstance(f, str):
            add_root(f)
        elif isinstance(f, dict):
            add_root(f.get("path"))
            
    # Remove duplicates and return directories
    unique_roots = []
    for r in roots:
        if r not in unique_roots:
            if not check_exists:
                unique_roots.append(r)
            else:
                try:
                    if os.path.exists(r):
                        unique_roots.append(r)
                except Exception:
                    pass
    return unique_roots


_DOCKER_IGNORED_FSTYPES = frozenset({
    "proc",
    "sysfs",
    "devtmpfs",
    "devpts",
    "tmpfs",
    "cgroup",
    "cgroup2",
    "pstore",
    "bpf",
    "mqueue",
    "hugetlbfs",
    "securityfs",
    "debugfs",
    "tracefs",
    "configfs",
    "fusectl",
    "autofs",
    "nsfs",
    "rpc_pipefs",
    "squashfs",
    "erofs",
})

_DOCKER_IGNORED_MOUNT_TREES = (
    "/proc",
    "/sys",
    "/dev",
    "/etc",
    "/run",
    "/var",
    "/tmp",
    "/usr",
    "/bin",
    "/sbin",
    "/lib",
    "/lib64",
    "/boot",
    "/root",
    "/opt",
    "/config",
    "/host_mnt",
    "/grpcfuse",
    "/grpcfs",
)

_MOUNTINFO_ESCAPE_MAP = {
    "040": " ",
    "011": "\t",
    "012": "\n",
    "134": "\\",
}
_MOUNTINFO_ESCAPE_RE = re.compile(r"\\(040|011|012|134)")

_MOUNTED_ROOTS_CACHE_TTL_SECONDS = 5.0
_mounted_roots_cache_lock = threading.Lock()
_mounted_roots_cache: dict[tuple[str, str], tuple[float, list[dict]]] = {}


def clear_mounted_roots_cache() -> None:
    """Clear the process-local TTL cache for discovered Docker media roots."""
    with _mounted_roots_cache_lock:
        _mounted_roots_cache.clear()


def _unescape_mountinfo_path(raw: str) -> str:
    """Decode Linux mountinfo octal escape sequences in a single pass."""
    return _MOUNTINFO_ESCAPE_RE.sub(lambda match: _MOUNTINFO_ESCAPE_MAP[match.group(1)], raw)


def _is_ignored_docker_mount_tree(path_cand: str, ignored_trees: list[str]) -> bool:
    if not path_cand or path_cand == "/":
        return True
    for tree in ignored_trees:
        if _is_same_or_subpath(path_cand, tree):
            return True
    return False


def _inspect_media_root_dir(real_mp: str) -> dict:
    """Collect capacity, access state, and up to 6 safe direct subfolder names for a directory."""
    label = os.path.basename(real_mp.rstrip("/")) or real_mp
    free_bytes = None
    total_bytes = None
    try:
        stat_vfs = os.statvfs(real_mp)
        free_bytes = int(stat_vfs.f_bavail * stat_vfs.f_frsize)
        total_bytes = int(stat_vfs.f_blocks * stat_vfs.f_frsize)
    except OSError:
        pass

    readable = False
    writable = False
    try:
        readable = bool(os.access(real_mp, os.R_OK | os.X_OK))
        writable = bool(readable and os.access(real_mp, os.W_OK))
    except OSError:
        readable = False
        writable = False

    sample_subfolders: list[str] = []
    if readable:
        try:
            raw_entries = os.listdir(real_mp)
        except OSError:
            readable = False
            writable = False
            raw_entries = []
        for entry in sorted(raw_entries):
            if entry.startswith("."):
                continue
            sub_path = os.path.join(real_mp, entry)
            try:
                if os.path.islink(sub_path):
                    continue
                if _is_forbidden_allowed_root(sub_path):
                    continue
                if os.path.isdir(sub_path):
                    sample_subfolders.append(entry)
                    if len(sample_subfolders) >= 6:
                        break
            except OSError:
                continue

    if not readable:
        access_state = "unreadable"
        writable = False
    elif writable:
        access_state = "writable"
    else:
        access_state = "readonly"

    return {
        "path": real_mp,
        "label": label,
        "free_bytes": free_bytes,
        "total_bytes": total_bytes,
        "access_state": access_state,
        "writable": writable,
        "sample_subfolders": sample_subfolders,
    }


def discover_docker_media_roots(
    *,
    mountinfo_path: str = "/proc/self/mountinfo",
    runtime: str | None = None,
    bypass_cache: bool = False,
) -> list[dict]:
    """
    Discover non-system mounted directories inside Docker containers from Linux mountinfo.
    Always returns ``[]`` outside ``docker`` runtime.
    """
    effective_runtime = (
        get_runtime_capabilities().get("runtime", "desktop")
        if runtime is None
        else str(runtime).strip().lower()
    )
    if effective_runtime != "docker":
        return []

    cache_key = (mountinfo_path, effective_runtime)
    now = time.monotonic()
    if not bypass_cache:
        with _mounted_roots_cache_lock:
            cached = _mounted_roots_cache.get(cache_key)
            if cached is not None and (now - cached[0]) < _MOUNTED_ROOTS_CACHE_TTL_SECONDS:
                return copy.deepcopy(cached[1])

    ignored_trees: list[str] = []
    for tree in _DOCKER_IGNORED_MOUNT_TREES:
        if tree not in ignored_trees:
            ignored_trees.append(tree)
        try:
            real_tree = os.path.realpath(tree)
        except (OSError, ValueError):
            real_tree = ""
        if real_tree and real_tree != "/" and real_tree not in ignored_trees:
            ignored_trees.append(real_tree)

    try:
        with open(mountinfo_path, "r", encoding="utf-8", errors="replace") as handle:
            lines = handle.readlines()
    except OSError as exc:
        print(f"[DockerMounts] Failed to read {mountinfo_path}: {exc}", file=sys.stderr)
        return []

    roots: list[dict] = []
    seen_real: set[str] = set()

    for line in lines:
        stripped = line.rstrip("\r\n")
        if " - " not in stripped:
            continue
        left, right = stripped.split(" - ", 1)
        left_parts = left.split(" ")
        right_parts = right.split(" ")
        if len(left_parts) < 5 or not right_parts:
            continue

        fstype = right_parts[0].strip().lower()
        if not fstype or fstype in _DOCKER_IGNORED_FSTYPES:
            continue

        raw_mp = _unescape_mountinfo_path(left_parts[4])
        if not raw_mp or "\x00" in raw_mp or not os.path.isabs(raw_mp):
            continue

        raw_mp_no_trailing = raw_mp.rstrip("/") if raw_mp != "/" else "/"
        norm_raw = os.path.normpath(raw_mp_no_trailing)
        if _is_ignored_docker_mount_tree(norm_raw, ignored_trees):
            continue
        if _is_forbidden_allowed_root(norm_raw):
            continue

        try:
            if os.path.islink(raw_mp_no_trailing):
                continue
            real_mp = os.path.realpath(raw_mp_no_trailing)
        except (OSError, ValueError):
            continue

        if _is_ignored_docker_mount_tree(real_mp, ignored_trees):
            continue
        if _is_forbidden_allowed_root(real_mp):
            continue

        try:
            if not os.path.isdir(real_mp):
                continue
        except OSError:
            continue

        if real_mp in seen_real:
            continue
        seen_real.add(real_mp)

        roots.append(_inspect_media_root_dir(real_mp))

    roots.sort(key=lambda item: item["path"])

    with _mounted_roots_cache_lock:
        _mounted_roots_cache[cache_key] = (time.monotonic(), copy.deepcopy(roots))

    return roots


def is_discovered_docker_root_or_subpath(target_path: str) -> bool:
    """Return True in Docker runtime if target_path lies inside a discovered media mount."""
    if not isinstance(target_path, str) or not target_path.strip():
        return False
    if get_runtime_capabilities().get("runtime", "desktop") != "docker":
        return False
    if _is_forbidden_allowed_root(target_path):
        return False
    try:
        target_real = os.path.realpath(os.path.expanduser(target_path.strip()))
    except (OSError, ValueError):
        return False
    if _is_forbidden_allowed_root(target_real):
        return False

    for entry in discover_docker_media_roots(runtime="docker"):
        root_path = entry.get("path")
        if not root_path:
            continue
        try:
            root_real = os.path.realpath(root_path)
            if os.path.commonpath([target_real, root_real]) == root_real:
                return True
        except (OSError, ValueError):
            continue
    return False
