import copy
import json
import os
import tempfile
import threading
import unittest
from unittest.mock import patch

import gui.core.helpers as helpers
import gui.core.persistence as persistence
import gui.core.utils as utils
from gui.main import app


class _BaseE1TestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.base = self.temp_dir.name
        self.settings_file = os.path.join(self.base, "settings.json")
        self.jobs_state_file = os.path.join(self.base, "jobs_state.json")
        self.env_file = os.path.join(self.base, ".env")
        self.inbox_dir = os.path.join(self.base, "inbox")
        self.outbox_dir = os.path.join(self.base, "outbox")
        self.nas_root = os.path.join(self.base, "nas")
        for d in (self.inbox_dir, self.outbox_dir, self.nas_root):
            os.makedirs(d, exist_ok=True)

        self._saved_env = {
            k: os.environ.get(k)
            for k in (
                "MW_SETTINGS_FILE",
                "MW_JOBS_STATE_FILE",
                "MW_ENV_FILE",
                "MW_DATA_DIR",
                "MW_RUNTIME",
                "MW_ONBOARDING_TEST",
                "RCLONE_CONFIG",
                "TMDB_API_KEY",
                "TVDB_API_KEY",
                "EMBY_API_KEY",
                "FLASK_SECRET_KEY",
            )
        }
        os.environ["MW_SETTINGS_FILE"] = self.settings_file
        os.environ["MW_JOBS_STATE_FILE"] = self.jobs_state_file
        os.environ["MW_ENV_FILE"] = self.env_file
        os.environ["MW_DATA_DIR"] = self.base
        os.environ["MW_RUNTIME"] = "desktop"
        os.environ["FLASK_SECRET_KEY"] = "test-secret-121-e1"
        os.environ.pop("MW_ONBOARDING_TEST", None)
        os.environ.pop("RCLONE_CONFIG", None)
        os.environ.pop("TMDB_API_KEY", None)
        os.environ.pop("TVDB_API_KEY", None)
        os.environ.pop("EMBY_API_KEY", None)

        persistence._cached_settings = None
        persistence._cached_settings_path = None
        utils._MOCK_SETTINGS = None
        persistence._MOCK_SETTINGS = None
        utils.clear_mounted_roots_cache()

        app.config["TESTING"] = True
        app.config["SECRET_KEY"] = "test-secret-121-e1"
        self.client = app.test_client()

    def tearDown(self):
        for k, prev in self._saved_env.items():
            if prev is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = prev
        persistence._cached_settings = None
        persistence._cached_settings_path = None
        utils._MOCK_SETTINGS = None
        persistence._MOCK_SETTINGS = None
        utils.clear_mounted_roots_cache()
        self.temp_dir.cleanup()


class TestE1AK1SecurityHardening(_BaseE1TestCase):
    def test_forbidden_roots_exact_config_files_and_is_path_allowed(self):
        custom_rclone = os.path.join(self.nas_root, "rclone.conf")
        with open(custom_rclone, "w", encoding="utf-8") as fh:
            fh.write("[pcloud]\n")
        os.environ["RCLONE_CONFIG"] = custom_rclone

        sym_settings = os.path.join(self.nas_root, "link_settings")
        os.symlink(self.settings_file, sym_settings)
        sym_rclone = os.path.join(self.nas_root, "link_rclone")
        os.symlink(custom_rclone, sym_rclone)

        for bad in (
            "/run",
            "/run/docker.sock",
            "/host_mnt",
            "/host_mnt/c",
            "/grpcfuse",
            "/grpcfs",
            self.settings_file,
            self.env_file,
            custom_rclone,
            sym_settings,
            sym_rclone,
        ):
            with self.subTest(bad=bad):
                self.assertTrue(utils._is_forbidden_allowed_root(bad))

        # Parent dirs and sibling media folders next to settings.json/.env/rclone.conf remain allowed
        for allowed in (self.inbox_dir, self.outbox_dir, self.nas_root, os.path.join(self.nas_root, "Filme")):
            with self.subTest(allowed=allowed):
                self.assertFalse(utils._is_forbidden_allowed_root(allowed))

        # is_path_allowed rejects forbidden subdirs & exact config files even under an allowed root
        cfg = persistence.load_settings()
        cfg["inbox_dir"] = self.inbox_dir
        cfg["storage_targets"] = [{"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}]
        persistence.save_settings(cfg)

        self.assertTrue(helpers.is_path_allowed(os.path.join(self.nas_root, "Filme")))
        self.assertFalse(helpers.is_path_allowed(custom_rclone))
        self.assertFalse(helpers.is_path_allowed(sym_rclone))
        self.assertFalse(helpers.is_path_allowed(os.path.join(self.base, "profiles")))

    def test_global_cross_site_guard_without_password(self):
        cfg = persistence.load_settings()
        cfg["onboarded"] = True
        cfg["password_hash"] = ""
        persistence.save_settings(cfg)

        cross_headers_list = [
            {"Sec-Fetch-Site": "cross-site"},
            {"Origin": "https://evil.example"},
            {"Origin": "null"},
        ]
        routes = [
            ("POST", "/api/settings/password", {"new_password": "pwned"}),
            ("POST", "/api/settings", {"media_server": "emby"}),
            ("POST", "/api/keys", {"TMDB_API_KEY": "abc123456"}),
            ("POST", "/api/profiles", {"action": "save", "filename": "x.json", "data": {"a": 1}}),
            ("POST", "/api/system/restart", {}),
        ]
        for method, path, body in routes:
            for hdrs in cross_headers_list:
                with self.subTest(path=path, hdrs=hdrs):
                    res = self.client.open(path, method=method, json=body, headers=hdrs)
                    self.assertEqual(res.status_code, 403)

        # Same-origin & header-free calls succeed
        res_same = self.client.post(
            "/api/settings",
            json={"media_server": "emby"},
            headers={"Sec-Fetch-Site": "same-origin", "Origin": "http://localhost"},
        )
        self.assertEqual(res_same.status_code, 200)

        res_plain = self.client.post("/api/settings", json={"media_server": "plex"})
        self.assertEqual(res_plain.status_code, 200)

        # Pre-onboarding cross-site POST to /api/onboarding/setup-settings is also blocked
        cfg["onboarded"] = False
        persistence.save_settings(cfg)
        res_ob = self.client.post(
            "/api/onboarding/setup-settings",
            json={"inbox_dir": self.inbox_dir},
            headers={"Origin": "https://attacker.invalid"},
        )
        self.assertEqual(res_ob.status_code, 403)

    def test_onboarding_setup_settings_rejects_forbidden_paths(self):
        os.environ["MW_ONBOARDING_TEST"] = "1"
        persistence._cached_settings = None
        for expected_field, payload in (
            ("inbox_dir", {"inbox_dir": "/etc"}),
            ("outbox_dir", {"outbox_dir": "/run"}),
            ("inbox_dir", {"inbox_dir": self.base}),
            ("storage_targets", {"storage_targets": [{"id": "nas", "root_path": "/config"}]}),
        ):
            with self.subTest(field=expected_field, payload=payload):
                res = self.client.post("/api/onboarding/setup-settings", json=payload)
                self.assertEqual(res.status_code, 400)
                body = res.get_json()
                self.assertEqual(body.get("field"), expected_field)
                self.assertTrue(body.get("error"))

        # Null/missing root_path on test-nas-connection returns clean 400 (no 500 AttributeError)
        res_null = self.client.post("/api/onboarding/test-nas-connection", json={"root_path": None})
        self.assertEqual(res_null.status_code, 400)
        self.assertFalse(res_null.get_json().get("ok"))

    def test_list_subfolders_hardening_no_oracle_symlink_filter_and_docker_scope(self):
        cfg = persistence.load_settings()
        cfg["onboarded"] = True
        cfg["inbox_dir"] = self.inbox_dir
        cfg["storage_targets"] = [{"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}]
        persistence.save_settings(cfg)

        os.makedirs(os.path.join(self.nas_root, "Filme"), exist_ok=True)
        os.makedirs(os.path.join(self.nas_root, "Serien"), exist_ok=True)
        os.makedirs(os.path.join(self.nas_root, ".hidden"), exist_ok=True)
        os.symlink("/etc", os.path.join(self.nas_root, "link_etc"))
        os.symlink(self.inbox_dir, os.path.join(self.nas_root, "link_inbox"))
        single_file = os.path.join(self.nas_root, "readme.txt")
        with open(single_file, "w", encoding="utf-8") as fh:
            fh.write("x")

        # Missing path -> JSON 400
        r_missing = self.client.get("/api/list-subfolders")
        self.assertEqual(r_missing.status_code, 400)
        self.assertIn("error", r_missing.get_json())

        # No path-existence oracle: existing /etc and nonexistent outside path return identical 403 JSON without path echo
        r_etc = self.client.get("/api/list-subfolders?path=/etc")
        r_nope = self.client.get("/api/list-subfolders?path=/does-not-exist-anywhere-xyz")
        self.assertEqual(r_etc.status_code, 403)
        self.assertEqual(r_nope.status_code, 403)
        self.assertEqual(r_etc.get_json(), r_nope.get_json())
        self.assertNotIn("/etc", r_etc.get_json()["error"])
        self.assertNotIn("does-not-exist", r_nope.get_json()["error"])

        # Missing dir or file INSIDE allowed root -> JSON 400 without path echo
        missing_inside = os.path.join(self.nas_root, "NoSuchSubdir")
        r_inside_missing = self.client.get(f"/api/list-subfolders?path={missing_inside}")
        self.assertEqual(r_inside_missing.status_code, 400)
        self.assertNotIn(missing_inside, r_inside_missing.get_json()["error"])

        r_inside_file = self.client.get(f"/api/list-subfolders?path={single_file}")
        self.assertEqual(r_inside_file.status_code, 400)
        self.assertNotIn(single_file, r_inside_file.get_json()["error"])

        # Valid allowed dir skips dotfiles & symlinks
        r_ok = self.client.get(f"/api/list-subfolders?path={self.nas_root}")
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(r_ok.get_json()["subfolders"], ["Filme", "Serien"])

        # Docker mode allows discovered unconfigured mount ONLY on /api/list-subfolders, not in get_allowed_roots
        docker_media = os.path.join(self.base, "unconfigured_mount")
        os.makedirs(os.path.join(docker_media, "Dokus"), exist_ok=True)
        escape_link = os.path.join(docker_media, "escape_etc")
        os.symlink("/etc", escape_link)
        os.environ["MW_RUNTIME"] = "docker"
        with patch("gui.core.utils.discover_docker_media_roots", return_value=[{"path": docker_media, "label": "unconfigured_mount"}]):
            self.assertFalse(helpers.is_path_allowed(docker_media))
            self.assertNotIn(os.path.realpath(docker_media), utils.get_allowed_roots(check_exists=False))
            self.assertTrue(utils.is_discovered_docker_root_or_subpath(os.path.join(docker_media, "Dokus")))
            self.assertFalse(utils.is_discovered_docker_root_or_subpath(escape_link))
            r_docker = self.client.get(f"/api/list-subfolders?path={docker_media}")
            self.assertEqual(r_docker.status_code, 200)
            self.assertEqual(r_docker.get_json()["subfolders"], ["Dokus"])
            self.assertEqual(self.client.get(f"/api/list-subfolders?path={escape_link}").status_code, 403)

        # Desktop mode rejects the same unconfigured folder
        os.environ["MW_RUNTIME"] = "desktop"
        with patch("gui.core.utils.discover_docker_media_roots", return_value=[{"path": docker_media, "label": "unconfigured_mount"}]):
            self.assertFalse(utils.is_discovered_docker_root_or_subpath(docker_media))
        r_desktop = self.client.get(f"/api/list-subfolders?path={docker_media}")
        self.assertEqual(r_desktop.status_code, 403)

    def test_inbox_fuzzy_profile_fallback_skips_symlinks_and_corrupt_json(self):
        profiles_dir = os.path.join(self.base, "profiles")
        os.makedirs(profiles_dir, exist_ok=True)
        cfg = persistence.load_settings()
        cfg["inbox_dir"] = self.inbox_dir
        cfg["profiles_path"] = profiles_dir
        persistence.save_settings(cfg)

        # Create inbox project whose query fuzzy-matches profiles
        proj_dir = os.path.join(self.inbox_dir, "DarkMatter.S01E01")
        os.makedirs(proj_dir, exist_ok=True)
        with open(os.path.join(proj_dir, "DarkMatter.S01E01.mkv"), "wb") as fh:
            fh.write(b"\x00" * 16)

        # 1. Symlinked profile pointing outside
        outside_json = os.path.join(self.base, "outside.json")
        with open(outside_json, "w", encoding="utf-8") as fh:
            json.dump({"show_id": "evil", "schema": "anime"}, fh)
        os.symlink(outside_json, os.path.join(profiles_dir, "01_darkmatter_sym.json"))

        # 2. Profile with symlinked .bak companion
        bak_prof = os.path.join(profiles_dir, "02_darkmatter_bak.json")
        with open(bak_prof, "w", encoding="utf-8") as fh:
            json.dump({"show_id": "evil_bak", "schema": "anime"}, fh)
        os.symlink(outside_json, bak_prof + ".bak")

        # 3. Corrupted JSON profile
        with open(os.path.join(profiles_dir, "03_darkmatter_bad.json"), "w", encoding="utf-8") as fh:
            fh.write("{corrupt")

        # 4. Valid profile (sorted last -> proves 1..3 were skipped cleanly)
        with open(os.path.join(profiles_dir, "04_darkmatter_valid.json"), "w", encoding="utf-8") as fh:
            json.dump({"show_id": "4242", "schema": "staffeln"}, fh)

        res = self.client.get("/api/inbox/analyze?phase=structure&force=1")
        self.assertEqual(res.status_code, 200)
        suggestions = res.get_json()["suggestions"]
        self.assertEqual(len(suggestions), 1)
        self.assertTrue(suggestions[0]["profile_match"])
        self.assertEqual(suggestions[0]["profile"]["show_id"], "4242")

    def test_dockerignore_excludes_sensitive_and_temp_dirs(self):
        dockerignore_path = os.path.join(persistence.APP_ROOT, ".dockerignore")
        with open(dockerignore_path, "r", encoding="utf-8") as fh:
            lines = {line.strip() for line in fh if line.strip() and not line.strip().startswith("#")}
        for expected in ("data/", "rclone.conf", ".worktrees/", ".runtime-test/"):
            self.assertIn(expected, lines)


class TestE1AK2StorageTargetsAndSettingsModel(_BaseE1TestCase):
    def test_classify_storage_target_deterministic_never_uses_name(self):
        cases = [
            ({"id": "nas", "type": "nas", "name": "pCloud"}, "nas"),
            ({"id": "x", "type": "local", "name": "Cloud"}, "nas"),
            ({"id": "x", "type": "pcloud", "name": "NAS"}, "cloud"),
            ({"id": "x", "type": "cloud", "name": "NAS"}, "cloud"),
            ({"id": "nas", "name": "pCloud Drive", "rclone_remote": "pcloud:"}, "nas"),
            ({"id": "pcloud", "name": "NAS Server", "root_path": "/media"}, "cloud"),
            ({"id": "gdrive", "name": "NAS Backup", "rclone_remote": "gdrive:media", "root_path": ""}, "cloud"),
            ({"id": "archive", "name": "Cloud Mirror", "rclone_remote": "s3:", "root_path": "/mnt/archive"}, "nas"),
            ({"id": "custom", "name": "pCloud"}, "nas"),
        ]
        for target, expected in cases:
            with self.subTest(target=target):
                self.assertEqual(utils.classify_storage_target(target), expected)

    def test_normalize_migration_deepcopy_and_no_resurrection(self):
        default_snapshot = copy.deepcopy(persistence.DEFAULT_SETTINGS)

        # Legacy file without storage_targets migrates nas_root & pcloud_dir before DEFAULT_SETTINGS fill
        with open(self.settings_file, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "nas_root": self.nas_root,
                    "pcloud_dir": "/legacy/pcloud",
                    "sync_categories": [{"id": "1", "name": "Filme", "nas_sub": "Movies", "pcloud_remote": "pc:Movies"}],
                },
                fh,
            )
        persistence._cached_settings = None
        loaded = persistence.load_settings()
        nas_t = next(t for t in loaded["storage_targets"] if t["id"] == "nas")
        pc_t = next(t for t in loaded["storage_targets"] if t["id"] == "pcloud")
        self.assertEqual(nas_t["type"], "nas")
        self.assertEqual(nas_t["root_path"], self.nas_root)
        self.assertEqual(pc_t["type"], "pcloud")
        self.assertEqual(pc_t["root_path"], "/legacy/pcloud")
        self.assertEqual(loaded["sync_categories"][0]["targets"], {"nas": "Movies", "pcloud": "pc:Movies"})

        # Mutating returned settings never mutates DEFAULT_SETTINGS
        loaded["dashboard_widgets"]["storage"] = False
        loaded["sync_categories"][0]["name"] = "Mutated"
        self.assertEqual(persistence.DEFAULT_SETTINGS, default_snapshot)

        # Anti-resurrection: deliberate empty master root_path & category target overwrite legacy fields to ""
        with open(self.settings_file, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "nas_root": "/stale/nas",
                    "pcloud_dir": "/keep/untouched",
                    "storage_targets": [
                        {"id": "nas", "name": "NAS", "type": "local", "root_path": "", "active": True},
                    ],
                    "sync_categories": [
                        {"id": "1", "name": "Filme", "nas_sub": "StaleSub", "targets": {"nas": ""}},
                    ],
                },
                fh,
            )
        persistence._cached_settings = None
        healed = persistence.load_settings()
        self.assertEqual(healed["storage_targets"][0]["type"], "nas")
        self.assertEqual(healed["storage_targets"][0]["enabled"], True)
        self.assertNotIn("active", healed["storage_targets"][0])
        self.assertEqual(healed["storage_targets"][0]["root_path"], "")
        self.assertIn("nas_root", healed)
        self.assertEqual(healed["nas_root"], "")
        # Missing pcloud in storage_targets leaves pcloud_dir untouched
        self.assertEqual(healed["pcloud_dir"], "/keep/untouched")
        self.assertEqual(healed["sync_categories"][0]["nas_sub"], "")
        self.assertEqual(healed["sync_categories"][0]["targets"]["nas"], "")

    def test_merge_storage_targets_dedup_and_onboarding_partial_merge(self):
        deduped = utils.merge_storage_targets(
            [],
            [
                {"name": "NamelessWithoutId", "root_path": "/ignored"},
                {"id": "   ", "name": "WhitespaceId", "root_path": "/ignored2"},
                {"id": "nas", "root_path": "/media/nas"},
                {"id": "nas", "root_path": "", "nas_ip": "10.0.0.5"},
                {"id": "pcloud", "rclone_remote": "pcloud:media"},
                {"id": "pcloud", "rclone_remote": "", "enabled": True},
            ],
            partial=False,
        )
        self.assertEqual(len(deduped), 2)
        self.assertEqual(deduped[0]["type"], "nas")
        self.assertEqual(deduped[0]["root_path"], "/media/nas")
        self.assertEqual(deduped[0]["nas_ip"], "10.0.0.5")
        self.assertEqual(deduped[1]["type"], "pcloud")
        self.assertEqual(deduped[1]["rclone_remote"], "pcloud:media")
        self.assertTrue(deduped[1]["enabled"])

        # Partial merge honors explicitly cleared root_path ("") without resurrecting old path,
        # while omitting root_path preserves existing value.
        cleared = utils.merge_storage_targets(
            [{"id": "nas", "type": "nas", "root_path": "/old/nas", "nas_ip": "10.0.0.1"}],
            [{"id": "nas", "root_path": ""}],
            partial=True,
        )
        self.assertEqual(cleared[0]["root_path"], "")
        self.assertEqual(cleared[0]["nas_ip"], "10.0.0.1")

        omitted = utils.merge_storage_targets(
            [{"id": "nas", "type": "nas", "root_path": "/old/nas", "enabled": True}],
            [{"id": "nas", "enabled": False}],
            partial=True,
        )
        self.assertEqual(omitted[0]["root_path"], "/old/nas")
        self.assertFalse(omitted[0]["enabled"])

        # S1: Onboarding sending only [{id: "nas", ...}] without type preserves pcloud slot and heals type: "nas"
        os.environ["MW_ONBOARDING_TEST"] = "1"
        persistence._cached_settings = None
        init_cfg = persistence.load_settings()
        init_cfg["onboarded"] = False
        for t in init_cfg["storage_targets"]:
            if t["id"] == "pcloud":
                t["root_path"] = "/existing/pcloud"
        persistence.save_settings(init_cfg)

        res = self.client.post(
            "/api/onboarding/setup-settings",
            json={"storage_targets": [{"id": "nas", "name": "NAS Server", "root_path": self.nas_root, "enabled": True}]},
        )
        self.assertEqual(res.status_code, 200)
        after = persistence.load_settings()
        ids = [t["id"] for t in after["storage_targets"]]
        self.assertEqual(ids, ["nas", "pcloud"])
        nas_t = next(t for t in after["storage_targets"] if t["id"] == "nas")
        pc_t = next(t for t in after["storage_targets"] if t["id"] == "pcloud")
        self.assertEqual(nas_t["type"], "nas")
        self.assertEqual(nas_t["root_path"], self.nas_root)
        self.assertEqual(pc_t["root_path"], "/existing/pcloud")
        self.assertEqual(after["nas_root"], self.nas_root)
        self.assertEqual(after["pcloud_dir"], "/existing/pcloud")

        # Onboarding deliberately clearing NAS root_path to "" does not resurrect previous path
        res_clear = self.client.post(
            "/api/onboarding/setup-settings",
            json={"storage_targets": [{"id": "nas", "root_path": ""}]},
        )
        self.assertEqual(res_clear.status_code, 200)
        after_clear = persistence.load_settings()
        self.assertEqual(next(t for t in after_clear["storage_targets"] if t["id"] == "nas")["root_path"], "")
        self.assertEqual(after_clear["nas_root"], "")
        self.assertEqual(after_clear["pcloud_dir"], "/existing/pcloud")

    def test_settings_post_master_priority_env_rollback_and_env_lock(self):
        self.assertIsInstance(persistence.env_lock, type(threading.RLock()))

        # Seed pcloud + custom target so we verify partial POST /api/settings preserves built-in pcloud
        # while full POST /api/settings still allows deleting custom targets.
        cfg = persistence.load_settings()
        for t in cfg["storage_targets"]:
            if t["id"] == "pcloud":
                t["root_path"] = "/existing/pcloud"
                t["rclone_remote"] = "pcloud:media"
                t["enabled"] = True
        cfg["storage_targets"].append({"id": "gdrive", "type": "cloud", "rclone_remote": "gdrive:media", "enabled": True})
        persistence.save_settings(cfg)

        # Partial storage_targets (only nas) wins over simultaneous stale nas_root AND preserves pcloud slot
        res = self.client.post(
            "/api/settings",
            json={
                "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}],
                "nas_root": "",
            },
        )
        self.assertEqual(res.status_code, 200)
        after_partial = persistence.load_settings()
        self.assertEqual(after_partial["nas_root"], self.nas_root)
        self.assertEqual(after_partial["pcloud_dir"], "/existing/pcloud")
        pc_after = next((t for t in after_partial["storage_targets"] if t["id"] == "pcloud"), None)
        self.assertIsNotNone(pc_after)
        self.assertEqual(pc_after["rclone_remote"], "pcloud:media")
        # Omitted custom target (gdrive) was removed
        self.assertNotIn("gdrive", [t["id"] for t in after_partial["storage_targets"]])

        # Legacy nas_root without storage_targets updates nas target
        alt_nas = os.path.join(self.base, "nas_alt")
        os.makedirs(alt_nas, exist_ok=True)
        res2 = self.client.post("/api/settings", json={"nas_root": alt_nas})
        self.assertEqual(res2.status_code, 200)
        loaded = persistence.load_settings()
        self.assertEqual(loaded["nas_root"], alt_nas)
        self.assertEqual(next(t for t in loaded["storage_targets"] if t["id"] == "nas")["root_path"], alt_nas)

        # Forbidden path alongside API key is rejected BEFORE writing .env
        res_bad = self.client.post(
            "/api/settings",
            json={"inbox_dir": "/etc", "tmdb_api_key": "should-never-be-saved"},
        )
        self.assertEqual(res_bad.status_code, 400)
        self.assertNotIn("TMDB_API_KEY", persistence.load_env_keys())
        self.assertNotIn("TMDB_API_KEY", os.environ)

        # .env rollback on update_settings failure (both False and Exception):
        # previously unset key removed, previously set key restored, reload_metadata_keys invoked
        persistence.save_env_keys({"TVDB_API_KEY": "old-tvdb-key"})
        before_media_server = persistence.load_settings().get("media_server", "")
        for mode, patch_kwargs in (
            ("false", {"return_value": False}),
            ("exception", {"side_effect": OSError("disk full")}),
        ):
            with self.subTest(mode=mode):
                with (
                    patch("gui.core.persistence.update_settings", **patch_kwargs) as mock_update,
                    patch("gui.mw_metadata.reload_metadata_keys") as mock_reload,
                ):
                    res_fail = self.client.post(
                        "/api/settings",
                        json={"tmdb_api_key": "brand-new-tmdb", "tvdb_api_key": "new-tvdb-key", "media_server": "plex"},
                    )
                self.assertEqual(res_fail.status_code, 500)
                mock_update.assert_called_once()
                body = res_fail.get_json()
                self.assertIn("field_feedback", body)
                self.assertGreaterEqual(mock_reload.call_count, 2)
                self.assertEqual(persistence.load_settings().get("media_server", ""), before_media_server)
                keys_after = persistence.load_env_keys()
                self.assertNotIn("TMDB_API_KEY", keys_after)
                self.assertNotIn("TMDB_API_KEY", os.environ)
                self.assertEqual(keys_after.get("TVDB_API_KEY"), "old-tvdb-key")
                self.assertEqual(os.environ.get("TVDB_API_KEY"), "old-tvdb-key")

    def test_nas_test_deepcopy_and_category_targets_fallback(self):
        filme_dir = os.path.join(self.nas_root, "Filme_Target")
        os.makedirs(os.path.join(filme_dir, "Matrix (1999)"), exist_ok=True)

        cfg = persistence.load_settings()
        cfg["storage_targets"] = [{"id": "nas", "type": "nas", "root_path": "/orig/nas", "enabled": True}]
        cfg["sync_categories"] = [
            {"id": "1", "name": "Filme", "nas_sub": "", "targets": {"nas": "Filme_Target"}},
        ]
        persistence.save_settings(cfg)
        before_cached = copy.deepcopy(persistence._cached_settings)

        res = self.client.post("/api/nas/test", json={"root_path": self.nas_root})
        self.assertEqual(res.status_code, 200)
        body = res.get_json()
        self.assertTrue(body["categories_found"])
        self.assertTrue(body["media_folders_found"])
        # Cached settings must not be mutated in-place
        self.assertEqual(persistence._cached_settings, before_cached)

        # resolve_folder_request_path also reads targets["nas"]
        cfg["storage_targets"][0]["root_path"] = self.nas_root
        persistence.save_settings(cfg)
        from gui.api.system_api import resolve_folder_request_path

        resolved, err = resolve_folder_request_path({"category_id": "1"})
        self.assertIsNone(err)
        self.assertEqual(resolved, os.path.realpath(filme_dir))


class TestE1AK3DockerMountDiscovery(_BaseE1TestCase):
    def test_discover_docker_media_roots_filtering_escaping_and_caching(self):
        # Under desktop, always returns []
        self.assertEqual(utils.discover_docker_media_roots(runtime="desktop", bypass_cache=True), [])

        # Build virtual mount directories inside temp_dir and map virtual /media paths via mocks
        media_real = os.path.join(self.base, "virt_media")
        space_real = os.path.join(self.base, "virt_my media")
        ro_real = os.path.join(self.base, "virt_ro")
        file_real = os.path.join(self.base, "single_file.conf")
        sym_real = os.path.join(self.base, "sym_mount")
        for d in (media_real, space_real, ro_real):
            os.makedirs(d, exist_ok=True)
        for name in ("Zeta", "Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Omega", ".hidden"):
            os.makedirs(os.path.join(media_real, name), exist_ok=True)
        os.symlink("/etc", os.path.join(media_real, "A_symlink"))
        with open(file_real, "w", encoding="utf-8") as fh:
            fh.write("x")
        os.symlink(media_real, sym_real)

        mountinfo = os.path.join(self.base, "mountinfo")
        mountinfo_lines = [
            "1 0 0:1 / / rw - overlay overlay rw",
            "2 1 0:2 / /proc rw - proc proc rw",
            "3 1 0:3 / /tmp rw - tmpfs tmpfs rw",
            "4 1 0:4 / /etc/hosts rw - ext4 /dev/sda1 rw",
            "5 1 0:5 / /run/secrets rw - ext4 /dev/sda1 rw",
            "6 1 0:6 / /host_mnt/c rw - virtiofs host rw",
            "7 1 0:7 / /grpcfuse/media rw - fuse.grpcfuse host rw",
            "8 1 0:8 / /config rw - ext4 /dev/sda1 rw",
            "9 1 0:9 / /media rw - nfs4 192.168.1.10:/media rw",
            "10 1 0:10 / /mnt/my\\040media rw - cifs //nas/share rw",
            "11 1 0:11 / /readonly_lib ro - ext4 /dev/sdb1 ro",
            "12 1 0:12 / /single_file.conf rw - ext4 /dev/sda1 rw",
            "13 1 0:13 / /sym_mount rw - ext4 /dev/sda1 rw",
            "14 1 0:14 / /media_dup rw - nfs4 192.168.1.10:/media rw",
            "15 1 0:15 / /snap/app ro - squashfs /dev/loop0 ro",
        ]
        with open(mountinfo, "w", encoding="utf-8") as fh:
            fh.write("\n".join(mountinfo_lines) + "\n")

        # Virtual path mapping so production _DOCKER_IGNORED_MOUNT_TREES (/tmp) stays 100% real and untouched
        virtual_map = {
            "/media": media_real,
            "/media_dup": media_real,
            "/mnt/my media": space_real,
            "/readonly_lib": ro_real,
            "/single_file.conf": file_real,
            "/sym_mount": sym_real,
        }
        orig_realpath = os.path.realpath
        orig_islink = os.path.islink
        orig_isdir = os.path.isdir
        orig_listdir = os.listdir
        orig_statvfs = os.statvfs
        orig_access = os.access

        def fake_realpath(p):
            if p == "/media_dup":
                return "/media"
            if p in virtual_map:
                return p
            return orig_realpath(p)

        def fake_islink(p):
            if p == "/sym_mount":
                return True
            if p in virtual_map:
                return False
            for vp, rp in virtual_map.items():
                if p.startswith(vp + "/"):
                    return orig_islink(os.path.join(rp, p[len(vp) + 1 :]))
            return orig_islink(p)

        def fake_isdir(p):
            if p in virtual_map:
                return orig_isdir(virtual_map[p])
            for vp, rp in virtual_map.items():
                if p.startswith(vp + "/"):
                    return orig_isdir(os.path.join(rp, p[len(vp) + 1 :]))
            return orig_isdir(p)

        def fake_listdir(p):
            if p in virtual_map:
                return orig_listdir(virtual_map[p])
            return orig_listdir(p)

        def fake_statvfs(p):
            if p in virtual_map:
                return orig_statvfs(virtual_map[p])
            return orig_statvfs(p)

        def fake_access(p, mode):
            if p == "/readonly_lib":
                return (mode & os.W_OK) == 0
            if p in virtual_map:
                return orig_access(virtual_map[p], mode)
            return orig_access(p, mode)

        with (
            patch("os.path.realpath", side_effect=fake_realpath),
            patch("os.path.islink", side_effect=fake_islink),
            patch("os.path.isdir", side_effect=fake_isdir),
            patch("os.listdir", side_effect=fake_listdir),
            patch("os.statvfs", side_effect=fake_statvfs),
            patch("os.access", side_effect=fake_access),
        ):
            roots = utils.discover_docker_media_roots(mountinfo_path=mountinfo, runtime="docker", bypass_cache=True)

        paths = [r["path"] for r in roots]
        self.assertEqual(paths, ["/media", "/mnt/my media", "/readonly_lib"])

        by_path = {r["path"]: r for r in roots}
        self.assertEqual(by_path["/media"]["label"], "media")
        self.assertEqual(by_path["/media"]["access_state"], "writable")
        self.assertTrue(by_path["/media"]["writable"])
        self.assertIsInstance(by_path["/media"]["free_bytes"], int)
        self.assertIsInstance(by_path["/media"]["total_bytes"], int)
        # Max 6 sorted direct subfolders, no dotfiles, no symlinks
        self.assertEqual(
            by_path["/media"]["sample_subfolders"],
            ["Alpha", "Beta", "Delta", "Epsilon", "Gamma", "Omega"],
        )

        self.assertEqual(by_path["/mnt/my media"]["label"], "my media")
        self.assertEqual(by_path["/readonly_lib"]["access_state"], "readonly")
        self.assertFalse(by_path["/readonly_lib"]["writable"])

        # Escaping helper handles backslash + space properly
        self.assertEqual(utils._unescape_mountinfo_path("/mnt/a\\134040b\\040c\\011d"), "/mnt/a\\040b c\td")

        # TTL cache returns cached result even after mountinfo disappears, until cleared
        os.remove(mountinfo)
        cached_roots = utils.discover_docker_media_roots(mountinfo_path=mountinfo, runtime="docker", bypass_cache=False)
        self.assertEqual([r["path"] for r in cached_roots], ["/media", "/mnt/my media", "/readonly_lib"])
        utils.clear_mounted_roots_cache()
        self.assertEqual(utils.discover_docker_media_roots(mountinfo_path=mountinfo, runtime="docker"), [])

    def test_mounted_roots_endpoint_auth_onboarding_and_dedup(self):
        # Pre-onboarding: GET /api/system/mounted-roots & GET /api/list-subfolders allowed, POST /api/list-subfolders blocked
        os.environ["MW_ONBOARDING_TEST"] = "1"
        persistence._cached_settings = None
        cfg = persistence.load_settings()
        cfg["onboarded"] = False
        cfg["inbox_dir"] = self.inbox_dir
        cfg["storage_targets"] = [
            {"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True},
            {"id": "pcloud", "type": "pcloud", "root_path": self.outbox_dir, "enabled": True},
        ]
        persistence.save_settings(cfg)

        os.environ["MW_RUNTIME"] = "docker"
        fake_docker_roots = [
            {
                "path": os.path.realpath(self.nas_root),
                "label": "nas",
                "free_bytes": 100,
                "total_bytes": 200,
                "access_state": "writable",
                "writable": True,
                "sample_subfolders": [],
            }
        ]
        with patch("gui.api.system_api.discover_docker_media_roots", return_value=fake_docker_roots):
            r_get = self.client.get("/api/system/mounted-roots")
        self.assertEqual(r_get.status_code, 200)
        body = r_get.get_json()
        self.assertEqual(body["runtime"], "docker")
        # nas_root deduplicated as docker_mount, inbox_dir as configured, pcloud target excluded
        by_path = {r["path"]: r for r in body["roots"]}
        self.assertEqual(by_path[os.path.realpath(self.nas_root)]["source"], "docker_mount")
        self.assertEqual(by_path[os.path.realpath(self.inbox_dir)]["source"], "configured")
        self.assertNotIn(os.path.realpath(self.outbox_dir), by_path)

        # GET /api/list-subfolders passes pre-onboarding; POST /api/list-subfolders is blocked (403)
        self.assertEqual(self.client.get(f"/api/list-subfolders?path={self.nas_root}").status_code, 200)
        self.assertEqual(self.client.post(f"/api/list-subfolders?path={self.nas_root}").status_code, 403)

        # With password set, both routes require session auth (401, never bypassed!)
        persistence.set_password("secret-pass")
        self.assertEqual(self.client.get("/api/system/mounted-roots").status_code, 401)
        self.assertEqual(self.client.get(f"/api/list-subfolders?path={self.nas_root}").status_code, 401)


if __name__ == "__main__":
    unittest.main()
