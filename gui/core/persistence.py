import os
import copy
from datetime import datetime, timezone
import json
import re
import threading
import time
import shutil
import sys

# APP_ROOT dynamic determination (two levels up from this file)
APP_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Global locks for file concurrency
settings_lock = threading.Lock()
jobs_state_lock = threading.Lock()
action_log_lock = threading.Lock()
sync_ledger_lock = threading.Lock()
profiles_lock = threading.RLock()
env_lock = threading.RLock()
tags_batch_skipped_lock = threading.RLock()

# Support mocking settings in legacy unit tests
_MOCK_SETTINGS = None

_migration_lock = threading.Lock()
_migration_done = False

def migrate_legacy_data():
    """
    Kopiert Altdaten aus gui/ in das neue data/ Verzeichnis (oder .env im Root),
    falls die neuen Dateien noch nicht existieren, die alten vorhanden sind
    und keine Umgebungsvariablen-Overrides gesetzt sind.
    """
    # 1. settings.json migration
    if "MW_SETTINGS_FILE" not in os.environ:
        old_settings = os.path.join(APP_ROOT, "gui", "settings.json")
        new_settings = os.path.join(APP_ROOT, "data", "settings.json")
        if os.path.exists(old_settings) and not os.path.exists(new_settings):
            try:
                os.makedirs(os.path.dirname(new_settings), exist_ok=True)
                shutil.copy2(old_settings, new_settings)
                print(f"[Migration] Copied legacy settings from {old_settings} to {new_settings}")
            except Exception as e:
                print(f"[Migration] Error copying settings: {e}", file=sys.stderr)

    # 2. jobs_state.json migration
    if "MW_JOBS_STATE_FILE" not in os.environ:
        old_jobs = os.path.join(APP_ROOT, "gui", "jobs_state.json")
        new_jobs = os.path.join(APP_ROOT, "data", "jobs_state.json")
        if os.path.exists(old_jobs) and not os.path.exists(new_jobs):
            try:
                os.makedirs(os.path.dirname(new_jobs), exist_ok=True)
                shutil.copy2(old_jobs, new_jobs)
                print(f"[Migration] Copied legacy jobs state from {old_jobs} to {new_jobs}")
            except Exception as e:
                print(f"[Migration] Error copying jobs state: {e}", file=sys.stderr)

    # 3. .env migration
    if "MW_ENV_FILE" not in os.environ:
        old_env = os.path.join(APP_ROOT, "gui", ".env")
        new_env = os.path.join(APP_ROOT, ".env")
        if os.path.exists(old_env) and not os.path.exists(new_env):
            try:
                shutil.copy2(old_env, new_env)
                print(f"[Migration] Copied legacy env from {old_env} to {new_env}")
            except Exception as e:
                print(f"[Migration] Error copying env file: {e}", file=sys.stderr)

    # 4. action_log.jsonl migration
    if "MW_ACTION_LOG_FILE" not in os.environ:
        old_log = os.path.join(APP_ROOT, "gui", "data", "action_log.jsonl")
        new_log = os.path.join(APP_ROOT, "data", "action_log.jsonl")
        if os.path.exists(old_log) and not os.path.exists(new_log):
            try:
                os.makedirs(os.path.dirname(new_log), exist_ok=True)
                shutil.copy2(old_log, new_log)
                print(f"[Migration] Copied legacy action log from {old_log} to {new_log}")
            except Exception as e:
                print(f"[Migration] Error copying action log: {e}", file=sys.stderr)

    # 5. data directory migration (profiles, quarantine, caches)
    if "MW_DATA_DIR" not in os.environ:
        old_data_dir = os.path.join(APP_ROOT, "gui", "data")
        new_data_dir = os.path.join(APP_ROOT, "data")
        
        if os.path.exists(old_data_dir):
            os.makedirs(new_data_dir, exist_ok=True)
            # Kopiere Profile-Ordner falls vorhanden
            old_profiles = os.path.join(old_data_dir, "profiles")
            new_profiles = os.path.join(new_data_dir, "profiles")
            if os.path.exists(old_profiles) and not os.path.exists(new_profiles):
                try:
                    shutil.copytree(old_profiles, new_profiles, symlinks=True)
                    print(f"[Migration] Copied profiles directory from {old_profiles} to {new_profiles}")
                except Exception as e:
                    print(f"[Migration] Error copying profiles: {e}", file=sys.stderr)
            
            # Kopiere Quarantäne-Ordner falls vorhanden
            old_quarantine = os.path.join(old_data_dir, "quarantine")
            new_quarantine = os.path.join(new_data_dir, "quarantine")
            if os.path.exists(old_quarantine) and not os.path.exists(new_quarantine):
                try:
                    shutil.copytree(old_quarantine, new_quarantine, symlinks=True)
                    print(f"[Migration] Copied quarantine directory from {old_quarantine} to {new_quarantine}")
                except Exception as e:
                    print(f"[Migration] Error copying quarantine: {e}", file=sys.stderr)
            
            # Kopiere json Cache-Dateien (ohne jokes.json)
            try:
                for item in os.listdir(old_data_dir):
                    if item.endswith(".json") and item != "jokes.json":
                        old_file = os.path.join(old_data_dir, item)
                        new_file = os.path.join(new_data_dir, item)
                        if os.path.isfile(old_file) and not os.path.exists(new_file):
                            shutil.copy2(old_file, new_file)
                            print(f"[Migration] Copied data file {item} to {new_file}")
            except Exception as e:
                print(f"[Migration] Error copying data files: {e}", file=sys.stderr)

def ensure_legacy_data_migrated():
    global _migration_done
    if _migration_done:
        return
    with _migration_lock:
        if not _migration_done:
            migrate_legacy_data()
            _migration_done = True

# Injectable path configurations via environment variables (with APP-Root fallback)
def get_settings_file_path():
    return os.environ.get("MW_SETTINGS_FILE", os.path.join(APP_ROOT, "data", "settings.json"))

def get_jobs_state_file_path():
    return os.environ.get("MW_JOBS_STATE_FILE", os.path.join(APP_ROOT, "data", "jobs_state.json"))

def get_action_log_file_path():
    return os.environ.get("MW_ACTION_LOG_FILE", os.path.join(APP_ROOT, "data", "action_log.jsonl"))

def get_data_dir_path():
    return os.environ.get("MW_DATA_DIR", os.path.join(APP_ROOT, "data"))

def get_sync_ledger_file_path():
    return os.path.join(get_data_dir_path(), "sync_ledger.json")

def get_tags_batch_skipped_file_path():
    return os.path.join(get_data_dir_path(), "tags_batch_skipped.json")

def get_env_file_path():
    return os.environ.get("MW_ENV_FILE", os.path.join(APP_ROOT, ".env"))

# Neutralized default settings (no private folders, IPs, or hostnames)
DEFAULT_SETTINGS = {
    "inbox_dir": "",
    "outbox_dir": "",
    "nas_root": "",
    "pcloud_dir": "",
    "import_sources": [],
    "trash_auto_empty": False,
    "trash_retention_days": 7,
    "check_dependency_updates": False,
    "open_outbox_finder": False,
    "open_nas_finder": False,
    "open_pcloud_finder": False,
    "notify_macos": False,
    "notify_telegram": False,
    "notify_whatsapp": False,
    "folder_monitor_enabled": True,
    "folder_monitor_inbox_threshold_gb": 50.0,
    "folder_monitor_outbox_threshold_gb": 50.0,
    "folder_monitor_notify_macos": True,
    "folder_monitor_notify_telegram": False,
    "folder_monitor_notify_whatsapp": False,
    "folder_monitor_interval_minutes": 30,
    "secondary_upload_mode": "immediate",
    "secondary_upload_window_start": "01:00",
    "secondary_upload_window_end": "07:00",
    "secondary_upload_paused": False,
    "telegram_token": "",
    "telegram_chat_id": "",
    "notify_whatsapp": False,
    "whatsapp_apikey": "",
    "whatsapp_phone": "",
    "notify_min_size": 10,
    "notify_min_size_macos": 10,
    "notify_min_size_telegram": 10,
    "notify_min_size_whatsapp": 10,
    "notify_only_end": True,
    "app_theme": "deep-space",
    "smart_conversion_default": True,
    "storage_targets": [
        {
            "id": "nas",
            "name": "Speicherziel 1 (NAS)",
            "type": "nas",
            "root_path": "",
            "rclone_remote": "",
            "nas_ip": "",
            "nas_ip_backup": "",
            "nas_hostname": "",
            "nas_share": "",
            "enabled": True
        },
        {
            "id": "pcloud",
            "name": "Sekundäres Speicherziel (Cloud)",
            "type": "pcloud",
            "root_path": "",
            "rclone_remote": "",
            "enabled": False
        }
    ],
    "sync_categories": [
        {"id": "1", "name": "Filme", "nas_sub": "", "pcloud_remote": "", "targets": {"nas": "", "pcloud": ""}},
        {"id": "2", "name": "Serien", "nas_sub": "", "pcloud_remote": "", "targets": {"nas": "", "pcloud": ""}},
        {"id": "3", "name": "Einzel-Dokus", "nas_sub": "", "pcloud_remote": "", "targets": {"nas": "", "pcloud": ""}},
        {"id": "4", "name": "Doku-Serien", "nas_sub": "", "pcloud_remote": "", "targets": {"nas": "", "pcloud": ""}},
        {"id": "5", "name": "Filme 3D", "nas_sub": "", "pcloud_remote": "", "targets": {"nas": "", "pcloud": ""}},
        {"id": "6", "name": "Sonstiges", "nas_sub": "", "pcloud_remote": "", "targets": {"nas": "", "pcloud": ""}}
    ],
    "media_server": "",
    "emby_enabled": False,
    "emby_auto_sync": True,
    "emby_url": "",
    "emby_allow_self_signed": False,
    "emby_local_path_prefix": "",
    "emby_remote_path_prefix": "",
    "tag_profiles": [],
    "quick_tags": [],
    "show_console": False,
    "password_hash": "",
    "onboarded": False,
    "onboarding_skipped_at": None,
    "onboarding_completed_at": None,
    "telemetry_enabled": False,
    "newsletter_registration_status": "none",
    "newsletter_registered_at": None,
    "dashboard_widgets": {
        "storage": True,
        "savings": True,
        "ratio": True,
        "chart": True,
        "history": True,
        "health": True,
        "duplicates": True,
        "normalize": True,
        "nas_renamer": False
    },
    "version": 1
}

def backup_if_valid(file_path, backup_path):
    """
    Creates a backup copy of a JSON file, but only if the file currently on disk
    is syntactically valid JSON. This prevents overwriting a good backup with corrupted data.
    """
    if not os.path.exists(file_path):
        return False
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            json.load(f) # Validate JSON format
        shutil.copy2(file_path, backup_path)
        return True
    except Exception as e:
        print(f"[Persistence] Skipping backup: {file_path} is invalid: {e}", file=sys.stderr)
        return False

def read_json_file(file_path, lock, default_data=None):
    """
    Reads a JSON file thread-safely.
    Falls back to backup (.bak) if parsing fails, and then to default_data.
    """
    ensure_legacy_data_migrated()
    backup_path = file_path + ".bak"
    with lock:
        if os.path.exists(file_path):
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as e:
                print(f"[Persistence] Error reading {file_path}: {e}. Trying backup...", file=sys.stderr)
                if os.path.exists(backup_path):
                    try:
                        with open(backup_path, "r", encoding="utf-8") as f:
                            data = json.load(f)
                        try:
                            shutil.copy2(backup_path, file_path)
                            print(f"[Persistence] Restored {file_path} from backup.", file=sys.stderr)
                        except Exception as restore_err:
                            print(f"[Persistence] Failed to restore file from backup: {restore_err}", file=sys.stderr)
                        return data
                    except Exception as backup_err:
                        print(f"[Persistence] Error reading backup {backup_path}: {backup_err}", file=sys.stderr)
                else:
                    print(f"[Persistence] No backup file found for {file_path}", file=sys.stderr)
        import copy
        return copy.deepcopy(default_data) if default_data is not None else {}


def write_json_file(file_path, lock, data):
    """
    Writes data to a JSON file thread-safely and atomically.
    Validates data, copies current file to backup if valid, and does temp-write + replace + fsync.
    """
    ensure_legacy_data_migrated()
    backup_path = file_path + ".bak"
    temp_path = file_path + ".tmp"
    parent_dir = os.path.dirname(file_path)
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)
    with lock:
        if os.path.exists(file_path):
            backup_if_valid(file_path, backup_path)
        try:
            with open(temp_path, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4, ensure_ascii=False)
                f.flush()
                try:
                    os.fsync(f.fileno())
                except OSError:
                    pass
            os.replace(temp_path, file_path)
            return True
        except Exception as e:
            print(f"[Persistence] Failed to write atomically to {file_path}: {e}", file=sys.stderr)
            if os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except Exception:
                    pass
            return False

def update_json_file(file_path, lock, update_fn, default_data=None):
    """
    Performs a thread-safe and atomic Read-Modify-Write (RMW) operation.
    Locks the file for the entire duration of reading, modifying, and writing back.
    """
    ensure_legacy_data_migrated()
    backup_path = file_path + ".bak"
    temp_path = file_path + ".tmp"
    parent_dir = os.path.dirname(file_path)
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)
    with lock:
        data = None
        if os.path.exists(file_path):
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
            except Exception as e:
                print(f"[Persistence] RMW load error for {file_path}: {e}. Trying backup...", file=sys.stderr)
                if os.path.exists(backup_path):
                    try:
                        with open(backup_path, "r", encoding="utf-8") as f:
                            data = json.load(f)
                    except Exception as backup_err:
                        print(f"[Persistence] RMW backup load error: {backup_err}", file=sys.stderr)
        if data is None:
            import copy
            data = copy.deepcopy(default_data) if default_data is not None else {}
        try:
            update_fn(data)
        except Exception as e:
            print(f"[Persistence] Mutation callback failed during RMW on {file_path}: {e}", file=sys.stderr)
            raise e
        if os.path.exists(file_path):
            backup_if_valid(file_path, backup_path)
        try:
            with open(temp_path, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4, ensure_ascii=False)
                f.flush()
                try:
                    os.fsync(f.fileno())
                except OSError:
                    pass
            os.replace(temp_path, file_path)
            return True
        except Exception as e:
            print(f"[Persistence] RMW write error for {file_path}: {e}", file=sys.stderr)
            if os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except Exception:
                    pass
            return False

# ==========================================================================
# ENV FILE HANDLING
# ==========================================================================

def load_env_keys():
    ensure_legacy_data_migrated()
    with env_lock:
        env_path = get_env_file_path()
        keys = {}
        if os.path.exists(env_path):
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#"):
                        continue
                    if "=" in line:
                        k, v = line.split("=", 1)
                        k = k.strip()
                        v = v.strip()
                        if v.startswith('"') and v.endswith('"'):
                            v = v[1:-1]
                        elif v.startswith("'") and v.endswith("'"):
                            v = v[1:-1]
                        keys[k] = v
        return keys

def save_env_keys(updates):
    ensure_legacy_data_migrated()
    with env_lock:
        env_path = get_env_file_path()
        lines = []
        if os.path.exists(env_path):
            with open(env_path, "r", encoding="utf-8") as f:
                lines = f.readlines()

        updated_keys = set()
        new_lines = []
        for line in lines:
            stripped = line.strip()
            if not stripped or stripped.startswith("#") or "=" not in stripped:
                new_lines.append(line)
                continue

            k, v = stripped.split("=", 1)
            k = k.strip()
            if k in updates:
                updated_keys.add(k)
                val = updates[k]
                if val is None or val == "":
                    # Remove from environ explicitly
                    os.environ.pop(k, None)
                    continue # do not append to new_lines (remove from file)
                else:
                    new_lines.append(f'{k}="{val}"\n')
                    os.environ[k] = val
            else:
                new_lines.append(line)

        for k, val in updates.items():
            if k not in updated_keys:
                if val:
                    new_lines.append(f'{k}="{val}"\n')
                    os.environ[k] = val
                else:
                    os.environ.pop(k, None)

        parent_dir = os.path.dirname(env_path)
        if parent_dir:
            os.makedirs(parent_dir, exist_ok=True)

        temp_path = env_path + ".tmp"
        with open(temp_path, "w", encoding="utf-8") as f:
            f.writelines(new_lines)
            f.flush()
            try:
                os.fsync(f.fileno())
            except OSError:
                pass
        os.replace(temp_path, env_path)
        try:
            os.chmod(env_path, 0o600)
        except OSError:
            pass
        ensure_env_example()
        ensure_env_gitignore()

def ensure_env_gitignore():
    env_path = get_env_file_path()
    try:
        rel_path = os.path.relpath(env_path, APP_ROOT)
        if rel_path.startswith("..") or os.path.isabs(rel_path):
            return
    except ValueError:
        return

    gitignore_path = os.path.join(APP_ROOT, ".gitignore")
    env_filename = rel_path.replace(os.sep, "/")

    lines = []
    if os.path.exists(gitignore_path):
        with open(gitignore_path, "r", encoding="utf-8") as f:
            lines = f.readlines()

    if not any(env_filename == line.strip() for line in lines):
        with open(gitignore_path, "a", encoding="utf-8") as f:
            if lines and not lines[-1].endswith("\n"):
                f.write("\n")
            f.write(f"{env_filename}\n")

def ensure_env_example():
    env_path = get_env_file_path()
    try:
        rel_path = os.path.relpath(env_path, APP_ROOT)
        if rel_path.startswith("..") or os.path.isabs(rel_path):
            return
    except ValueError:
        return

    example_path = os.path.join(APP_ROOT, ".env.example")
    keys_to_ensure = ["TMDB_API_KEY", "TVDB_API_KEY", "EMBY_API_KEY"]

    existing_lines = []
    if os.path.exists(example_path):
        with open(example_path, "r", encoding="utf-8") as f:
            existing_lines = f.readlines()

    existing_keys = set()
    for line in existing_lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        existing_keys.add(line.split("=")[0].strip())

    new_lines = []
    for key in keys_to_ensure:
        if key not in existing_keys:
            new_lines.append(f'{key}=""\n')

    if new_lines:
        with open(example_path, "a", encoding="utf-8") as f:
            f.writelines(new_lines)

def mask_credential(val):
    if not val:
        return ""
    if len(val) <= 8:
        return "****"
    return "****" + val[-4:]

def is_masked(val):
    return val.startswith("****") if val else False

# ==========================================================================
# TAG PROFILES & QUICK TAGS NORMALIZATION (ROADMAP #126)
# ==========================================================================

VALID_TAG_PROFILE_MAX_FSK = frozenset({0, 6, 12, 16, 18})
MAX_TAG_PROFILES, MAX_QUICK_TAGS, MAX_TAG_LENGTH, MAX_TAG_PROFILE_ID_LENGTH = 30, 60, 60, 64
_TAG_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_TAG_SLUG_NON_ALNUM_RE = re.compile(r"[^a-z0-9]+")


def _slugify_tag_profile_id(text: str, fallback_index: int) -> str:
    folded = str(text or "").strip().lower().translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}))
    slug = _TAG_SLUG_NON_ALNUM_RE.sub("-", folded).strip("-")[:48].strip("-")
    return slug or f"profile-{fallback_index}"


def _clean_tag_str(raw, label: str, max_len: int, *, strict: bool, allow_empty: bool = False) -> str | None:
    if not isinstance(raw, str):
        if strict:
            raise ValueError(f"{label} muss eine Zeichenkette sein.")
        return None
    if _TAG_CONTROL_CHARS_RE.search(raw):
        if strict:
            raise ValueError(f"{label} darf keine Steuerzeichen enthalten.")
        raw = _TAG_CONTROL_CHARS_RE.sub("", raw)
    clean = raw.strip()
    if not clean:
        if strict and not allow_empty:
            raise ValueError(f"{label} darf nicht leer sein.")
        return ""
    if len(clean) > max_len:
        if strict:
            raise ValueError(f"{label} ist zu lang (max. {max_len} Zeichen).")
        clean = clean[:max_len].strip()
    return clean


def normalize_tag_profiles(raw_profiles, *, strict: bool = False) -> list[dict]:
    """Normalize and validate child/release tag profiles ({id, name, tag, max_fsk})."""
    if not isinstance(raw_profiles, list):
        if strict:
            raise ValueError("Ungültiger Wert für 'tag_profiles': Liste erwartet.")
        return []
    if strict and len(raw_profiles) > MAX_TAG_PROFILES:
        raise ValueError(f"Maximal {MAX_TAG_PROFILES} Freigabe-Profile erlaubt.")

    normalized: list[dict] = []
    seen_tags, seen_ids = set(), set()
    for entry in (raw_profiles if strict else raw_profiles[:MAX_TAG_PROFILES]):
        if not isinstance(entry, dict):
            if strict:
                raise ValueError("Jedes Freigabe-Profil muss ein Objekt sein.")
            continue
        clean_name = _clean_tag_str(entry.get("name"), "Profilname", MAX_TAG_LENGTH, strict=strict)
        clean_tag = _clean_tag_str(entry.get("tag"), "Emby-Tag", MAX_TAG_LENGTH, strict=strict)
        if not clean_name or not clean_tag:
            continue

        raw_fsk = entry.get("max_fsk")
        if raw_fsk is None or (isinstance(raw_fsk, str) and not raw_fsk.strip()):
            clean_fsk = None
        elif isinstance(raw_fsk, bool):
            if strict:
                raise ValueError("Ungültige Altersgrenze (max_fsk): Erlaubt sind leer, 0, 6, 12, 16 oder 18.")
            clean_fsk = None
        elif isinstance(raw_fsk, int) and raw_fsk in VALID_TAG_PROFILE_MAX_FSK:
            clean_fsk = raw_fsk
        elif isinstance(raw_fsk, str) and raw_fsk.strip() in {"0", "6", "12", "16", "18"}:
            clean_fsk = int(raw_fsk.strip())
        else:
            if strict:
                raise ValueError("Ungültige Altersgrenze (max_fsk): Erlaubt sind leer, 0, 6, 12, 16 oder 18.")
            clean_fsk = None

        raw_id = entry.get("id")
        clean_id = (
            _clean_tag_str(raw_id, "Profil-ID", MAX_TAG_PROFILE_ID_LENGTH, strict=strict, allow_empty=True)
            if raw_id is not None else ""
        ) or _slugify_tag_profile_id(clean_name or clean_tag, len(normalized) + 1)

        tag_key = clean_tag.casefold()
        if tag_key in seen_tags:
            continue
        seen_tags.add(tag_key)

        base_id, suffix = clean_id, 2
        while clean_id.casefold() in seen_ids:
            sfx = f"-{suffix}"
            clean_id = f"{base_id[:MAX_TAG_PROFILE_ID_LENGTH - len(sfx)]}{sfx}"
            suffix += 1
        seen_ids.add(clean_id.casefold())
        normalized.append({"id": clean_id, "name": clean_name, "tag": clean_tag, "max_fsk": clean_fsk})

    return normalized


def normalize_quick_tags(raw_tags, *, strict: bool = False) -> list[str]:
    """Normalize and case-insensitively deduplicate optional general quick tags."""
    if not isinstance(raw_tags, list):
        if strict:
            raise ValueError("Ungültiger Wert für 'quick_tags': Liste erwartet.")
        return []
    if strict and len(raw_tags) > MAX_QUICK_TAGS:
        raise ValueError(f"Maximal {MAX_QUICK_TAGS} Schnell-Tags erlaubt.")

    normalized: list[str] = []
    seen: set[str] = set()
    for entry in (raw_tags if strict else raw_tags[:MAX_QUICK_TAGS]):
        clean = _clean_tag_str(entry, "Schnell-Tag", MAX_TAG_LENGTH, strict=strict, allow_empty=True)
        if not clean:
            continue
        key = clean.casefold()
        if key not in seen:
            seen.add(key)
            normalized.append(clean)
    return normalized


# ==========================================================================
# STORAGE TARGET CLASSIFICATION & SETTINGS MODEL NORMALIZATION
# ==========================================================================

def classify_storage_target(target: dict) -> str:
    """Classify a storage target deterministically as 'cloud' or 'nas' (never by target['name'])."""
    if not isinstance(target, dict):
        return "nas"
    t_type = str(target.get("type") or "").strip().lower()
    t_id = str(target.get("id") or "").strip().lower()
    if t_type in ("pcloud", "cloud"):
        return "cloud"
    if t_type in ("nas", "local"):
        return "nas"
    has_rclone = bool(str(target.get("rclone_remote") or "").strip())
    has_root = bool(str(target.get("root_path") or target.get("path") or "").strip())
    if t_id == "pcloud" or (t_id != "nas" and has_rclone and not has_root):
        return "cloud"
    return "nas"


def _normalize_storage_target_inplace(target: dict) -> bool:
    """Normalize a single storage target dict in-place. Returns True if modified."""
    changed = False
    if "id" in target and isinstance(target.get("id"), str):
        stripped_id = target["id"].strip()
        if stripped_id != target["id"]:
            target["id"] = stripped_id
            changed = True
    if "active" in target:
        active_val = target.pop("active")
        if "enabled" not in target:
            target["enabled"] = bool(active_val)
        changed = True
    if "path" in target:
        legacy_path = target.pop("path")
        if "root_path" not in target:
            target["root_path"] = str(legacy_path or "")
        changed = True
    raw_type = target.get("type")
    norm_type = str(raw_type or "").strip().lower()
    t_id = str(target.get("id") or "").strip().lower()
    kind = classify_storage_target(target)
    if kind == "nas":
        desired_type = "nas"
    else:
        if norm_type in ("pcloud", "cloud"):
            desired_type = "pcloud" if t_id == "pcloud" else norm_type
        else:
            desired_type = "pcloud" if t_id == "pcloud" else "cloud"
    if raw_type != desired_type:
        target["type"] = desired_type
        changed = True
    return changed


def _has_explicit_target_type(raw_entry: dict) -> bool:
    return str(raw_entry.get("type") or "").strip().lower() in ("nas", "local", "pcloud", "cloud")


def _merge_colliding_targets(base: dict, dup: dict, base_has_type: bool, dup_has_type: bool) -> tuple[dict, bool]:
    """Losslessly deduplicate two entries with the same ID inside one list, preferring non-empty paths."""
    merged = copy.deepcopy(base)
    _normalize_storage_target_inplace(merged)
    inc = copy.deepcopy(dup)
    _normalize_storage_target_inplace(inc)

    for key, val in inc.items():
        if key in ("root_path", "rclone_remote"):
            inc_str = str(val or "").strip() if isinstance(val, str) else ""
            base_str = str(merged.get(key) or "").strip() if isinstance(merged.get(key), str) else ""
            if inc_str:
                merged[key] = val
            elif not base_str and key not in merged:
                merged[key] = val
        elif key == "type":
            if dup_has_type:
                merged[key] = val
        elif key == "name":
            if isinstance(val, str) and val.strip():
                merged[key] = val
            elif key not in merged:
                merged[key] = val
        elif val is not None:
            merged[key] = copy.deepcopy(val)

    _normalize_storage_target_inplace(merged)
    return merged, (base_has_type or dup_has_type)


def _overlay_target(base: dict, incoming: dict, incoming_has_type: bool) -> dict:
    """Apply an incoming target update onto an existing target without resurrecting explicitly cleared paths."""
    merged = copy.deepcopy(base)
    _normalize_storage_target_inplace(merged)
    inc = copy.deepcopy(incoming)
    _normalize_storage_target_inplace(inc)

    for key, val in inc.items():
        if key == "type":
            if incoming_has_type:
                merged[key] = val
        elif key == "name":
            if isinstance(val, str) and val.strip():
                merged[key] = val
            elif key not in merged:
                merged[key] = val
        elif val is not None:
            merged[key] = copy.deepcopy(val)

    _normalize_storage_target_inplace(merged)
    return merged


def _dedup_target_list(raw_targets: list) -> list[tuple[dict, bool]]:
    """Normalize a single list of targets, dropping entries without a non-empty ID and merging duplicates."""
    deduped: list[tuple[dict, bool]] = []
    index_by_id: dict[str, int] = {}
    if not isinstance(raw_targets, list):
        return deduped

    for raw_entry in raw_targets:
        if not isinstance(raw_entry, dict):
            continue
        raw_id = str(raw_entry.get("id") or "").strip()
        if not raw_id:
            continue
        explicit_type = _has_explicit_target_type(raw_entry)
        entry = copy.deepcopy(raw_entry)
        entry["id"] = raw_id
        _normalize_storage_target_inplace(entry)
        t_id = raw_id.lower()
        if t_id in index_by_id:
            idx = index_by_id[t_id]
            prev_entry, prev_has_type = deduped[idx]
            deduped[idx] = _merge_colliding_targets(prev_entry, entry, prev_has_type, explicit_type)
        else:
            index_by_id[t_id] = len(deduped)
            deduped.append((entry, explicit_type))

    return deduped


def merge_storage_targets(existing_targets: list, incoming_targets: list, *, partial: bool = False) -> list:
    """
    Normalize storage targets, drop entries without an ID, deduplicate colliding IDs losslessly
    (preferring non-empty root_path/rclone_remote within a list), and when partial=True preserve
    existing slots (e.g. id == 'pcloud') that were omitted from incoming_targets while honoring
    explicitly cleared paths (e.g. root_path == '') on updated targets.
    """
    deduped_incoming = _dedup_target_list(incoming_targets)
    if not partial:
        return [entry for entry, _ in deduped_incoming]

    deduped_existing = _dedup_target_list(existing_targets)
    result: list[dict] = [entry for entry, _ in deduped_existing]
    index_by_id: dict[str, int] = {
        str(entry.get("id") or "").strip().lower(): idx
        for idx, entry in enumerate(result)
    }

    for inc_entry, inc_has_type in deduped_incoming:
        t_id = str(inc_entry.get("id") or "").strip().lower()
        if t_id in index_by_id:
            idx = index_by_id[t_id]
            result[idx] = _overlay_target(result[idx], inc_entry, inc_has_type)
        else:
            index_by_id[t_id] = len(result)
            result.append(inc_entry)

    return result


def normalize_settings_model(settings: dict) -> bool:
    """
    Normalize storage_targets and sync_categories in-place and authoritatively mirror
    master fields into legacy keys (nas_root, pcloud_dir, nas_sub, pcloud_remote) without
    resurrecting deliberately cleared master paths.
    Returns True if any migration or normalization changed settings.
    """
    if not isinstance(settings, dict):
        return False

    migrated = False

    # 1. storage_targets: backfill legacy keys ONLY when storage_targets is missing or has no valid entries
    raw_targets = settings.get("storage_targets")
    normalized_targets = (
        merge_storage_targets([], raw_targets, partial=False)
        if isinstance(raw_targets, list) and len(raw_targets) > 0
        else []
    )
    if not normalized_targets:
        settings["storage_targets"] = copy.deepcopy(DEFAULT_SETTINGS["storage_targets"])
        for target in settings["storage_targets"]:
            t_id = str(target.get("id") or "").strip().lower()
            if t_id == "nas" and "nas_root" in settings:
                target["root_path"] = str(settings.get("nas_root") or "")
            elif t_id == "pcloud" and "pcloud_dir" in settings:
                target["root_path"] = str(settings.get("pcloud_dir") or "")
        migrated = True
    elif normalized_targets != raw_targets:
        settings["storage_targets"] = normalized_targets
        migrated = True

    # 2. sync_categories: backfill legacy nas_sub/pcloud_remote ONLY when targets or target key is missing
    raw_cats = settings.get("sync_categories")
    if not isinstance(raw_cats, list) or len(raw_cats) == 0:
        settings["sync_categories"] = copy.deepcopy(DEFAULT_SETTINGS["sync_categories"])
        migrated = True

    for cat in settings.get("sync_categories", []):
        if not isinstance(cat, dict):
            continue
        if "targets" not in cat or not isinstance(cat.get("targets"), dict):
            cat["targets"] = {}
            migrated = True
        if "nas" not in cat["targets"] and "nas_sub" in cat:
            cat["targets"]["nas"] = str(cat.get("nas_sub") or "")
            migrated = True
        if "pcloud" not in cat["targets"] and "pcloud_remote" in cat:
            cat["targets"]["pcloud"] = str(cat.get("pcloud_remote") or "")
            migrated = True

        # Authoritative mirror: master cat["targets"] -> legacy cat["nas_sub"] / cat["pcloud_remote"]
        if "nas" in cat["targets"]:
            mirrored_nas_sub = str(cat["targets"].get("nas") or "")
            if cat.get("nas_sub") != mirrored_nas_sub or "nas_sub" not in cat:
                cat["nas_sub"] = mirrored_nas_sub
                migrated = True
        if "pcloud" in cat["targets"]:
            mirrored_pcloud_remote = str(cat["targets"].get("pcloud") or "")
            if cat.get("pcloud_remote") != mirrored_pcloud_remote or "pcloud_remote" not in cat:
                cat["pcloud_remote"] = mirrored_pcloud_remote
                migrated = True

    # 3. Authoritative mirror: master storage_targets -> legacy nas_root / pcloud_dir
    for target in settings.get("storage_targets", []):
        if not isinstance(target, dict):
            continue
        t_id = str(target.get("id") or "").strip().lower()
        if t_id == "nas":
            mirrored_nas_root = str(target.get("root_path") or "")
            if settings.get("nas_root") != mirrored_nas_root or "nas_root" not in settings:
                settings["nas_root"] = mirrored_nas_root
                migrated = True
        elif t_id == "pcloud":
            mirrored_pcloud_dir = str(target.get("root_path") or "")
            if settings.get("pcloud_dir") != mirrored_pcloud_dir or "pcloud_dir" not in settings:
                settings["pcloud_dir"] = mirrored_pcloud_dir
                migrated = True

    # 4. Tag profiles & quick tags normalization (non-destructive on disk load)
    norm_profiles = normalize_tag_profiles(settings.get("tag_profiles"), strict=False)
    if "tag_profiles" not in settings or settings.get("tag_profiles") != norm_profiles:
        settings["tag_profiles"] = norm_profiles
        migrated = True
    norm_quick = normalize_quick_tags(settings.get("quick_tags"), strict=False)
    if "quick_tags" not in settings or settings.get("quick_tags") != norm_quick:
        settings["quick_tags"] = norm_quick
        migrated = True

    # 5. Secondary upload lane settings normalization (non-destructive on disk load)
    if _normalize_secondary_upload_settings_inplace(settings):
        migrated = True

    return migrated


VALID_SECONDARY_UPLOAD_MODES = ("immediate", "window", "after_primary")
_SECONDARY_WINDOW_HHMM_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
_last_synced_tz = object()


class SecondarySettingsValidationError(ValueError):
    """Raised when secondary_upload_* settings fail strict POST /api/settings validation."""

    def __init__(self, field: str, message: str):
        super().__init__(message)
        self.field = field
        self.message = message


def _sync_tz_if_needed() -> None:
    global _last_synced_tz
    cur_tz = os.environ.get("TZ")
    if cur_tz != _last_synced_tz:
        _last_synced_tz = cur_tz
        if hasattr(time, "tzset"):
            try:
                time.tzset()
            except Exception as exc:
                print(f"[Persistence] time.tzset() fehlgeschlagen: {exc}", file=sys.stderr)


def get_local_now() -> datetime:
    """Return timezone-aware local datetime honoring runtime TZ updates."""
    _sync_tz_if_needed()
    return datetime.now().astimezone()


def is_valid_secondary_window_hhmm(value) -> bool:
    return isinstance(value, str) and bool(_SECONDARY_WINDOW_HHMM_RE.fullmatch(value.strip()))


def parse_secondary_window_minutes(hhmm: str) -> int:
    clean = str(hhmm or "").strip()
    if not _SECONDARY_WINDOW_HHMM_RE.fullmatch(clean):
        raise ValueError(f"Ungültiges Uhrzeitformat '{hhmm}' (erwartet HH:MM von 00:00 bis 23:59).")
    h_str, m_str = clean.split(":", 1)
    return int(h_str) * 60 + int(m_str)


def is_within_secondary_window(now_dt=None, start_hhmm: str = "01:00", end_hhmm: str = "07:00") -> bool:
    """Evaluate minute-precisely whether now_dt falls into [start_hhmm, end_hhmm) incl. midnight wrap."""
    start_min = parse_secondary_window_minutes(start_hhmm)
    end_min = parse_secondary_window_minutes(end_hhmm)
    if start_min == end_min:
        return False

    if now_dt is None:
        dt = get_local_now()
    elif not isinstance(now_dt, datetime):
        raise TypeError("now_dt muss ein datetime-Objekt oder None sein.")
    elif now_dt.tzinfo is None:
        dt = now_dt
    elif now_dt.tzinfo is timezone.utc:
        _sync_tz_if_needed()
        dt = now_dt.astimezone()
    else:
        dt = now_dt

    cur_min = dt.hour * 60 + dt.minute
    if start_min < end_min:
        return start_min <= cur_min < end_min
    return cur_min >= start_min or cur_min < end_min


def _normalize_secondary_upload_settings_inplace(settings: dict) -> bool:
    changed = False
    raw_mode = settings.get("secondary_upload_mode")
    norm_mode = raw_mode.strip() if isinstance(raw_mode, str) and raw_mode.strip() in VALID_SECONDARY_UPLOAD_MODES else "immediate"
    if settings.get("secondary_upload_mode") != norm_mode or "secondary_upload_mode" not in settings:
        settings["secondary_upload_mode"] = norm_mode
        changed = True

    raw_start = settings.get("secondary_upload_window_start")
    norm_start = raw_start.strip() if is_valid_secondary_window_hhmm(raw_start) else "01:00"
    raw_end = settings.get("secondary_upload_window_end")
    norm_end = raw_end.strip() if is_valid_secondary_window_hhmm(raw_end) else "07:00"
    if norm_start == norm_end:
        norm_start, norm_end = "01:00", "07:00"
    if settings.get("secondary_upload_window_start") != norm_start or "secondary_upload_window_start" not in settings:
        settings["secondary_upload_window_start"] = norm_start
        changed = True
    if settings.get("secondary_upload_window_end") != norm_end or "secondary_upload_window_end" not in settings:
        settings["secondary_upload_window_end"] = norm_end
        changed = True

    raw_paused = settings.get("secondary_upload_paused")
    norm_paused = raw_paused if isinstance(raw_paused, bool) else False
    if settings.get("secondary_upload_paused") is not norm_paused or "secondary_upload_paused" not in settings:
        settings["secondary_upload_paused"] = norm_paused
        changed = True

    return changed


def validate_secondary_upload_settings_patch(params: dict, current_settings: dict | None = None) -> dict:
    """Strictly validate secondary_upload_* fields in a partial POST /api/settings payload."""
    cur = current_settings if isinstance(current_settings, dict) else {}
    patch_out: dict = {}

    if "secondary_upload_mode" in params:
        raw_mode = params.get("secondary_upload_mode")
        if not isinstance(raw_mode, str) or raw_mode.strip() not in VALID_SECONDARY_UPLOAD_MODES:
            raise SecondarySettingsValidationError(
                "secondary_upload_mode",
                "Ungültiger Wert für 'secondary_upload_mode': Erlaubt sind 'immediate', 'window' oder 'after_primary'.",
            )
        patch_out["secondary_upload_mode"] = raw_mode.strip()

    for time_key in ("secondary_upload_window_start", "secondary_upload_window_end"):
        if time_key in params:
            raw_time = params.get(time_key)
            if not is_valid_secondary_window_hhmm(raw_time):
                raise SecondarySettingsValidationError(
                    time_key,
                    f"Ungültiger Wert für '{time_key}': Strenges Format HH:MM (00:00–23:59) erwartet.",
                )
            patch_out[time_key] = raw_time.strip()

    if "secondary_upload_paused" in params:
        raw_paused = params.get("secondary_upload_paused")
        if not isinstance(raw_paused, bool):
            raise SecondarySettingsValidationError(
                "secondary_upload_paused",
                "Ungültiger Wert für 'secondary_upload_paused': Boolean (true/false) erwartet.",
            )
        patch_out["secondary_upload_paused"] = raw_paused

    touches_window = any(
        k in patch_out
        for k in ("secondary_upload_mode", "secondary_upload_window_start", "secondary_upload_window_end")
    )
    if touches_window:
        eff_mode = patch_out.get("secondary_upload_mode", cur.get("secondary_upload_mode", "immediate"))
        eff_start = patch_out.get("secondary_upload_window_start", cur.get("secondary_upload_window_start", "01:00"))
        eff_end = patch_out.get("secondary_upload_window_end", cur.get("secondary_upload_window_end", "07:00"))
        if eff_mode == "window" and eff_start == eff_end:
            err_field = (
                "secondary_upload_window_end"
                if "secondary_upload_window_end" in patch_out
                else (
                    "secondary_upload_window_start"
                    if "secondary_upload_window_start" in patch_out
                    else "secondary_upload_window_end"
                )
            )
            raise SecondarySettingsValidationError(
                err_field,
                "Start- und Endzeit des Zeitfensters für sekundäre Speicherziele dürfen im Modus 'window' nicht identisch sein.",
            )

    return patch_out


# ==========================================================================
# SETTINGS PERSISTENCE WRAPPERS WITH MIGRATION
# ==========================================================================
_cached_settings = None
_cached_settings_path = None

def load_settings():
    global _cached_settings, _cached_settings_path
    if _MOCK_SETTINGS is not None:
        mock_data = copy.deepcopy(_MOCK_SETTINGS)
        if "onboarded" not in mock_data:
            mock_data["onboarded"] = True
        return mock_data
    ensure_legacy_data_migrated()
    settings_path = get_settings_file_path()
    if _cached_settings is not None and _cached_settings_path == settings_path:
        return copy.deepcopy(_cached_settings)
    file_existed = os.path.exists(settings_path)
    settings = read_json_file(settings_path, settings_lock, DEFAULT_SETTINGS)
    # Must run BEFORE DEFAULT_SETTINGS key backfill so legacy nas_root/pcloud_dir are not shadowed
    migrated = normalize_settings_model(settings)
    # Migration: Ensure min size notifications are set
    for target_key in ["notify_min_size_macos", "notify_min_size_telegram", "notify_min_size_whatsapp"]:
        if target_key not in settings:
            settings[target_key] = settings.get("notify_min_size", 10)
            migrated = True
    # Migration: Ensure version field exists
    if "version" not in settings:
        settings["version"] = 1
        migrated = True
    # Onboarding migration: Only auto-onboard if a settings file already existed and onboarded is missing, otherwise force wizard
    is_unittest = "unittest" in sys.modules and not os.environ.get("MW_ONBOARDING_TEST")
    if "onboarded" not in settings or (not file_existed and is_unittest):
        if file_existed:
            settings["onboarded"] = True
        elif is_unittest:
            settings["onboarded"] = True
        else:
            settings["onboarded"] = False
        migrated = True
    # Ensure all DEFAULT_SETTINGS keys are present (always deep-copied to keep DEFAULT_SETTINGS immutable)
    for k, v in DEFAULT_SETTINGS.items():
        if k not in settings:
            settings[k] = copy.deepcopy(v)
            migrated = True
    # Save back if migrations occurred
    if migrated:
        write_json_file(settings_path, settings_lock, settings)
    _cached_settings = copy.deepcopy(settings)
    _cached_settings_path = settings_path
    return copy.deepcopy(_cached_settings)

def save_settings(settings):
    global _cached_settings, _cached_settings_path
    normalize_settings_model(settings)
    settings_path = get_settings_file_path()
    success = write_json_file(settings_path, settings_lock, settings)
    if success:
        _cached_settings = copy.deepcopy(settings)
        _cached_settings_path = settings_path
    return success

def update_settings(update_fn):
    """
    Thread-safe and atomic settings mutation (RMW).
    Invalidates settings cache on successful write.
    """
    global _cached_settings, _cached_settings_path
    settings_path = get_settings_file_path()
    def rmw_callback(data):
        update_fn(data)
        normalize_settings_model(data)
    success = update_json_file(settings_path, settings_lock, rmw_callback, DEFAULT_SETTINGS)
    if success:
        _cached_settings = None
        _cached_settings_path = None
    return success

def set_password(password):
    from werkzeug.security import generate_password_hash
    pw_hash = generate_password_hash(password, method='pbkdf2:sha256')
    def mutate(data):
        data["password_hash"] = pw_hash
    return update_settings(mutate)

def check_password(password):
    from werkzeug.security import check_password_hash
    settings = load_settings()
    pw_hash = settings.get("password_hash", "")
    if not pw_hash:
        return False
    return check_password_hash(pw_hash, password)

def clear_password():
    def mutate(data):
        data["password_hash"] = ""
    return update_settings(mutate)
