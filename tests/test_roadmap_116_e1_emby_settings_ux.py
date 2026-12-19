"""Unit tests for ROADMAP #116 E1 (DNS W2-fix, http TLS reset, path mapping, W5 pending count, root hardening)."""

import os
import socket
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, patch

import gui.api.system_api as system_api
import gui.core.collections as cs
import gui.core.emby_client as ec
import gui.core.emby_connector as ek
import gui.core.emby_pending as ep
import gui.core.persistence as ps
import gui.core.utils as utils


class _Base116TestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        d = self.temp_dir.name
        env_map = {
            "MW_SETTINGS_FILE": f"{d}/settings.json",
            "MW_JOBS_STATE_FILE": f"{d}/jobs_state.json",
            "MW_ENV_FILE": f"{d}/.env",
            "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/action_log.jsonl",
            "FLASK_SECRET_KEY": "test-secret-116",
        }
        self.orig_env = {k: os.environ.get(k) for k in (*env_map, "EMBY_API_KEY", "TMDB_API_KEY")}
        os.environ.update(env_map)
        os.environ.pop("EMBY_API_KEY", None)
        os.environ.pop("TMDB_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        utils._MOCK_SETTINGS = None
        self._clear_rl()

        self.inbox_dir = f"{d}/inbox"
        self.outbox_dir = f"{d}/outbox"
        self.nas_root = f"{d}/nas"
        for folder in (self.inbox_dir, self.outbox_dir, self.nas_root):
            os.makedirs(folder, exist_ok=True)
        ps.save_settings({
            "inbox_dir": self.inbox_dir,
            "outbox_dir": self.outbox_dir,
            "nas_root": self.nas_root,
            "media_server": "emby",
            "emby_enabled": False,
            "emby_url": "",
            "emby_allow_self_signed": False,
            "emby_local_path_prefix": "",
            "emby_remote_path_prefix": "",
            "onboarded": True,
            "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}],
            "sync_categories": [
                {"id": "1", "name": "Filme", "nas_sub": "Filme", "targets": {"nas": "Filme"}},
                {"id": "2", "name": "Serien", "nas_sub": "Serien", "targets": {"nas": "Serien"}},
            ],
        })
        from gui.main import app
        self.client = app.test_client()

    def tearDown(self):
        for k, v in self.orig_env.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        utils._MOCK_SETTINGS = None
        self._clear_rl()
        self.temp_dir.cleanup()

    def _clear_rl(self):
        with system_api._emby_rate_limit_lock:
            system_api._emby_rate_limit_hits.clear()


class TestW2DnsAndHttpTlsReset(_Base116TestCase):
    """E1-AK1 (W2 DNS timeout + unchanged canonical URL skip) & E1-AK2 (http:// TLS reset)."""

    def test_e1_ak1_dns_timeout_and_settings_skip(self):
        release = threading.Event()
        try:
            def _slow_dns(*_args, **_kwargs):
                release.wait(2.0)
                return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("100.64.0.10", 8096))]

            with patch("socket.getaddrinfo", side_effect=_slow_dns):
                with self.assertRaises(ec.EmbyConnectionError) as ctx:
                    ec.resolve_and_validate_ips("sleeping-nas.local", 8096, dns_timeout=0.05)
            self.assertIn("Zeitüberschreitung", str(ctx.exception))
            self.assertIn("sleeping-nas.local", str(ctx.exception))
        finally:
            release.set()

        # First-time hostname save runs DNS check (public IP rejected, private IP saved)
        with patch("socket.getaddrinfo", return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("8.8.8.8", 8096))]):
            self.assertEqual(self.client.post("/api/settings", json={"emby_url": "http://nas-ts:8096"}).status_code, 400)
        with patch("socket.getaddrinfo", return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("100.64.0.10", 8096))]) as m_dns:
            res = self.client.post("/api/settings", json={"emby_url": "http://nas-ts:8096"})
            self.assertEqual((res.status_code, m_dns.call_count), (200, 1))

        # Unchanged canonical URL (case + /emby/ suffix) skips DNS even if NAS is asleep
        with patch("socket.getaddrinfo", side_effect=OSError("DNS offline")) as m_skip:
            res_same = self.client.post(
                "/api/settings",
                json={"app_theme": "ocean", "emby_url": "http://NAS-TS:8096/emby/"},
            )
            self.assertEqual((res_same.status_code, m_skip.call_count), (200, 0))
            self.assertEqual(ps.load_settings()["app_theme"], "ocean")

        # Changed port/scheme/host triggers DNS lookup again
        with patch("socket.getaddrinfo", side_effect=OSError("DNS offline")) as m_changed:
            res_port = self.client.post("/api/settings", json={"emby_url": "http://nas-ts:8097"})
            self.assertEqual((res_port.status_code, m_changed.call_count), (400, 1))

        # Invalid saved URL on disk does NOT skip DNS
        cfg = ps.load_settings()
        cfg["emby_url"] = "http://8.8.8.8:8096"
        ps.save_settings(cfg)
        with patch("socket.getaddrinfo", return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("100.64.0.10", 8096))]) as m_bad_old:
            res_fix = self.client.post("/api/settings", json={"emby_url": "http://nas-ts:8096"})
            self.assertEqual((res_fix.status_code, m_bad_old.call_count), (200, 1))

        # Syntax / public IP literal validation always runs
        self.assertEqual(self.client.post("/api/settings", json={"emby_url": "http://8.8.8.8:8096"}).status_code, 400)

    def test_e1_ak2_http_tls_reset_after_strict_bool_check(self):
        # Non-boolean values MUST still return HTTP 400 regardless of empty or http:// URL
        for payload in (
            {"emby_url": "", "emby_allow_self_signed": "false"},
            {"emby_url": "http://100.64.0.10:8096", "emby_allow_self_signed": "false"},
            {"emby_url": "http://100.64.0.10:8096", "emby_allow_self_signed": 1},
            {"emby_url": "http://100.64.0.10:8096", "emby_enabled": "true"},
        ):
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post("/api/settings", json=payload).status_code, 400)

        # https:// allows saving emby_allow_self_signed=True and unrelated saves preserve it
        r_https = self.client.post(
            "/api/settings",
            json={"emby_url": "https://100.64.0.10:8920", "emby_allow_self_signed": True},
        )
        self.assertEqual((r_https.status_code, ps.load_settings()["emby_allow_self_signed"]), (200, True))
        r_theme = self.client.post("/api/settings", json={"app_theme": "superfood-light"})
        self.assertEqual((r_theme.status_code, ps.load_settings()["emby_allow_self_signed"]), (200, True))

        # Switching to http:// (without sending emby_allow_self_signed) resets stored True -> False
        r_http = self.client.post("/api/settings", json={"emby_url": "http://100.64.0.10:8096"})
        self.assertEqual((r_http.status_code, ps.load_settings()["emby_allow_self_signed"]), (200, False))

        # Explicitly posting True with http:// is forced to False
        r_force = self.client.post(
            "/api/settings",
            json={"emby_url": "http://100.64.0.10:8096", "emby_allow_self_signed": True},
        )
        self.assertEqual((r_force.status_code, ps.load_settings()["emby_allow_self_signed"]), (200, False))

        # Clearing emby_url from https:// resets True -> False
        self.client.post("/api/settings", json={"emby_url": "https://100.64.0.10:8920", "emby_allow_self_signed": True})
        self.assertTrue(ps.load_settings()["emby_allow_self_signed"])
        r_clear = self.client.post("/api/settings", json={"emby_url": ""})
        self.assertEqual((r_clear.status_code, ps.load_settings()["emby_allow_self_signed"]), (200, False))


class TestPathMappingAndTestEndpoint(_Base116TestCase):
    """E1-AK3: detect_emby_path_mapping & read-only in-memory preview in POST /api/collections/emby/test."""

    def test_e1_ak3_detect_emby_path_mapping_all_states(self):
        base_cfg = {
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": "/media/", "enabled": True}],
            "sync_categories": [
                {"name": "Filme", "targets": {"nas": "Filme"}},
                {"name": "Serien", "targets": {"nas": "Serien"}},
                {"name": "Einzel-Dokus", "targets": {"nas": "Dokus/Einzelne Dokus"}},
                {"name": "Doku-Serien", "targets": {"nas": "Dokus/Doku-Serien"}},
                {"name": "Filme 3D", "targets": {"nas": "Filme 3D"}},
                {"name": "Sonstiges", "targets": {"nas": ""}},
            ],
        }
        # 1. detected (both deep m=2 and bundled m=1 + unmatched_categories + max 3 examples)
        res_det = ek.detect_emby_path_mapping(
            base_cfg,
            ["/kino/media/filme", "/kino/media/Serien/", "/kino/media/Dokus"],
        )
        self.assertEqual(res_det["status"], "detected")
        self.assertEqual((res_det["local_prefix"], res_det["remote_prefix"]), ("/media", "/kino/media"))
        self.assertEqual(len(res_det["examples"]), 3)
        self.assertEqual(res_det["unmatched_categories"], ["Filme 3D"])

        # Deep sub-prefix m=2 preferred over shorter m=1
        res_deep = ek.detect_emby_path_mapping(
            {"nas_root": "/media", "sync_categories": [{"name": "Dokus", "nas_sub": "Dokus/Einzelne Dokus"}]},
            ["/kino/media/Dokus/Einzelne Dokus"],
        )
        self.assertEqual((res_deep["status"], res_deep["local_prefix"], res_deep["remote_prefix"]), ("detected", "/media", "/kino/media"))

        # Must NEVER falsely match trailing non-leading segment "Serien" of "Dokus/Serien"
        res_no_tail = ek.detect_emby_path_mapping(
            {"nas_root": "/media", "sync_categories": [{"name": "Doku-Serien", "nas_sub": "Dokus/Serien"}]},
            ["/kino/media/Serien"],
        )
        self.assertEqual(res_no_tail["status"], "no_match")

        # 2. identical (case-insensitive match -> empty recommended prefixes + unmatched_categories)
        res_id = ek.detect_emby_path_mapping(base_cfg, ["/Media/Filme", "/media/Serien", "/media/Dokus"])
        self.assertEqual((res_id["status"], res_id["local_prefix"], res_id["remote_prefix"]), ("identical", "", ""))
        self.assertGreaterEqual(len(res_id["examples"]), 1)
        self.assertEqual(res_id["unmatched_categories"], ["Filme 3D"])

        # 3. ambiguous (multi-volume contradiction -> no guessing)
        res_amb = ek.detect_emby_path_mapping(base_cfg, ["/volume1/video/Filme", "/volume2/tv/Serien"])
        self.assertEqual((res_amb["status"], res_amb["local_prefix"], res_amb["remote_prefix"]), ("ambiguous", "", ""))
        self.assertEqual({c["remote_prefix"] for c in res_amb["candidates"]}, {"/volume1/video", "/volume2/tv"})

        # 4. no_match edge cases (root "/", missing local_root, empty locations, root-only location "/Filme")
        for cfg, locs in (
            ({"nas_root": "/"}, ["/kino/media/Filme"]),
            ({"nas_root": ""}, ["/kino/media/Filme"]),
            (base_cfg, []),
            (base_cfg, ["/Filme"]),
        ):
            with self.subTest(cfg=cfg, locs=locs):
                r = ek.detect_emby_path_mapping(cfg, locs)
                self.assertEqual((r["status"], r["local_prefix"], r["remote_prefix"]), ("no_match", "", ""))

    def test_e1_ak3_emby_test_in_memory_preview_without_persisting(self):
        before = ps.load_settings()
        fake_health = {
            "ok": True,
            "connector_id": "emby",
            "server_name": "nas-ts",
            "version": "4.9.1",
            "server_id": "srv1",
            "locations": ["/kino/media/Filme", "/kino/media/Serien"],
            "locations_ok": True,
            "locations_error": None,
            "hint": "Emby 4.9.1 · nas-ts",
        }
        with patch.object(ek.EmbyConnector, "health_check", return_value=fake_health):
            resp = self.client.post(
                "/api/collections/emby/test",
                json={
                    "emby_url": "http://100.64.0.10:8096",
                    "emby_api_key": "valid-emby-key-123",
                    "nas_root": "/media",
                    "sync_categories": [{"name": "Filme", "targets": {"nas": "Filme"}}],
                },
            )
        self.assertEqual(resp.status_code, 200)
        body = resp.get_json()
        self.assertEqual(body["path_mapping"]["status"], "detected")
        self.assertEqual((body["path_mapping"]["local_prefix"], body["path_mapping"]["remote_prefix"]), ("/media", "/kino/media"))

        # Must NOT persist unsaved preview fields into settings.json
        after = ps.load_settings()
        self.assertEqual(after["nas_root"], before["nas_root"])
        self.assertEqual(after["sync_categories"], before["sync_categories"])


class TestPendingCountAndImportConflictMeta(_Base116TestCase):
    """E1-AK4: GET /api/collections W5 pending count & media_server + reconciler unlinked_collision metadata."""

    def test_e1_ak4_collections_pending_count_and_media_server(self):
        p1 = cs.create_collection({"name": "Sci-Fi"})[0]["id"]
        res0 = self.client.get("/api/collections")
        self.assertEqual(res0.status_code, 200)
        d0 = res0.get_json()
        self.assertEqual((len(d0["collections"]), d0["emby_pending_count"], d0["media_server"], d0["emby_enabled"], d0["emby_auto_sync"]), (1, 0, "emby", False, True))

        # Duplicate delete tombstones for the same profile deduplicate to 1
        ep.add_delete_tombstone(p1, emby_id="bs-del-1", name="Alt", reason="offline")
        ep.add_delete_tombstone(p1, emby_id="bs-del-1", name="Alt", reason="dup")
        self.assertEqual(self.client.get("/api/collections").get_json()["emby_pending_count"], 1)

        # Marking a profile pending adds to tombstone count -> 2
        cs.update_collection_sync_metadata(p1, sync_state="pending")
        cfg = ps.load_settings()
        cfg.update({"media_server": "emby", "emby_enabled": True})
        ps.save_settings(cfg)
        d1 = self.client.get("/api/collections").get_json()
        self.assertEqual((d1["emby_pending_count"], d1["media_server"], d1["emby_enabled"]), (2, "emby", True))

        # Non-Emby media server reports emby_enabled=False even if flag is True
        cfg["media_server"] = "Plex"
        ps.save_settings(cfg)
        d2 = self.client.get("/api/collections").get_json()
        self.assertEqual((d2["media_server"], d2["emby_enabled"]), ("plex", False))

    def test_e1_ak4_reconcile_exposes_local_profile_emby_id_and_child_count_on_collision(self):
        bound = cs.create_collection({"name": "James Bond"})[0]
        cs.update_collection_sync_metadata(
            bound["id"],
            emby_id="bs-main-1",
            sync_state="synced",
            items=[
                {"nfo_path": f"{self.nas_root}/Filme/Bond1/Bond1.nfo", "media_type": "movie", "title": "Bond 1"},
                {"nfo_path": f"{self.nas_root}/Filme/Bond2/Bond2.nfo", "media_type": "movie", "title": "Bond 2"},
            ],
        )
        unbound = cs.create_collection({"name": "Dokus Afrika"})[0]
        cs.update_collection_sync_metadata(
            unbound["id"],
            items=[{"nfo_path": f"{self.nas_root}/Dokus/A/A.nfo", "media_type": "movie", "title": "Afrika"}],
        )

        boxsets = [
            {"Id": "bs-main-1", "Name": "James Bond", "Type": "BoxSet", "ChildCount": 2},
            {"Id": "bs-dup-2", "Name": "James Bond", "Type": "BoxSet", "ChildCount": 1},
            {"Id": "bs-afr-3", "Name": "Dokus Afrika", "Type": "BoxSet", "ChildCount": 1},
            {"Id": "bs-new-4", "Name": "Komplett Neu", "Type": "BoxSet", "ChildCount": 0},
        ]

        def _fake_json(_m, _ep, *, params=None, json_body=None):
            p = params or {}
            if _ep == "/emby/System/Info":
                return {"ServerName": "nas", "Version": "4.9.5.0", "Id": "s1"}
            if _ep == "/emby/Users":
                return [{"Id": "u1", "Policy": {"IsAdministrator": True}}]
            if _ep.startswith("/emby/Users/u1/Items/"):
                bid = _ep.rsplit("/", 1)[-1]
                hit = next((b for b in boxsets if b["Id"] == bid), None)
                return dict(hit) if hit else None
            if p.get("Ids"):
                hit = next((b for b in boxsets if b["Id"] == p["Ids"]), None)
                return {"Items": [hit] if hit else []}
            if p.get("IncludeItemTypes") == "BoxSet":
                return {"Items": boxsets}
            return {"Items": []}

        mc = MagicMock(api_key="tok", url_info={"host": "100.64.0.10"})
        mc.request_json.side_effect = _fake_json
        conn = ek.EmbyConnector("http://100.64.0.10:8096", "tok", client=mc)
        rep = conn.reconcile_all()

        self.assertEqual(rep["imported"], 1)
        b_after = cs.get_collection(bound["id"])
        u_after = cs.get_collection(unbound["id"])
        self.assertEqual(b_after["sync_state"], "conflict")
        self.assertEqual(
            (b_after["pending_conflict"]["kind"], b_after["pending_conflict"]["emby_id"], b_after["pending_conflict"]["local_profile_emby_id"], b_after["pending_conflict"]["emby_child_count"]),
            ("unlinked_collision", "bs-dup-2", "bs-main-1", 1),
        )
        self.assertEqual(u_after["sync_state"], "conflict")
        self.assertEqual(
            (u_after["pending_conflict"]["kind"], u_after["pending_conflict"]["emby_id"], u_after["pending_conflict"]["local_profile_emby_id"], u_after["pending_conflict"]["emby_child_count"]),
            ("unlinked_collision", "bs-afr-3", None, 1),
        )
        self.assertTrue(any(c["name"] == "Komplett Neu" and c["emby_id"] == "bs-new-4" for c in cs.list_collections()))


class TestForbiddenAllowedRoots(_Base116TestCase):
    """E1-AK5: _is_forbidden_allowed_root hardening in get_allowed_roots() & POST /api/settings."""

    def test_e1_ak5_forbidden_helper_and_get_allowed_roots(self):
        d = self.temp_dir.name
        sym_etc = os.path.join(d, "sneaky_etc")
        os.symlink("/etc", sym_etc)
        sym_col = os.path.join(d, "sneaky_col")
        os.makedirs(os.path.join(d, "collections"), exist_ok=True)
        os.symlink(os.path.join(d, "collections"), sym_col)

        for bad in (
            "/", "///", "/config", "/config/sub", "/etc", "/etc/hosts", "/private/etc",
            "/proc", "/sys", "/dev", "/bin", "/sbin", "/usr", "/boot", "/root",
            ps.APP_ROOT, os.path.join(ps.APP_ROOT, "gui"),
            d, os.path.join(d, "collections"), os.path.join(d, "collections", "artwork"),
            os.path.join(d, "profiles"), os.path.join(d, "backups"),
            os.path.join(d, "logs"), os.path.join(d, "quarantine"), os.path.join(d, "rclone"),
            sym_etc, sym_col,
        ):
            with self.subTest(bad=bad):
                self.assertTrue(utils._is_forbidden_allowed_root(bad))

        for ok_path in ("/media", "/downloads", "/Volumes/Kino", self.inbox_dir, self.outbox_dir, self.nas_root, os.path.join(d, "collections_media")):
            with self.subTest(ok_path=ok_path):
                self.assertFalse(utils._is_forbidden_allowed_root(ok_path))

        # get_allowed_roots filters out forbidden paths even if present in settings
        cfg = ps.load_settings()
        cfg.update({
            "inbox_dir": self.inbox_dir,
            "outbox_dir": "/",
            "nas_root": "/etc",
            "storage_targets": [
                {"id": "nas", "root_path": self.nas_root},
                {"id": "bad", "root_path": "/config"},
                {"id": "bad_data", "root_path": os.path.join(d, "rclone")},
            ],
            "import_sources": ["/usr", {"path": ps.APP_ROOT}, {"path": sym_etc}],
            "local_download_folders": [d, {"path": os.path.join(d, "quarantine")}],
        })
        ps.save_settings(cfg)
        roots = utils.get_allowed_roots(check_exists=False)
        self.assertEqual(roots, [os.path.realpath(self.inbox_dir), os.path.realpath(self.nas_root)])

    def test_e1_ak5_settings_post_rejects_forbidden_roots_before_env_save(self):
        d = self.temp_dir.name
        sym_etc = os.path.join(d, "link_to_etc")
        os.symlink("/etc", sym_etc)

        cases = [
            ("inbox_dir", {"inbox_dir": "/"}),
            ("outbox_dir", {"outbox_dir": "/etc"}),
            ("nas_root", {"nas_root": "/config"}),
            ("pcloud_dir", {"pcloud_dir": os.path.join(d, "rclone")}),
            ("storage_targets", {"storage_targets": [{"id": "nas", "root_path": ps.APP_ROOT}]}),
            ("storage_targets", {"storage_targets": [{"id": "legacy", "path": sym_etc}]}),
            ("import_sources", {"import_sources": [d]}),
            ("import_sources", {"import_sources": [{"path": os.path.join(d, "collections")}]}),
            ("local_download_folders", {"local_download_folders": ["/proc"]}),
            ("local_download_folders", {"local_download_folders": [{"path": os.path.join(d, "profiles")}]}),
        ]
        for expected_field, payload in cases:
            with self.subTest(field=expected_field, payload=payload):
                res = self.client.post(
                    "/api/settings",
                    json={**payload, "tmdb_api_key": "must-not-be-saved"},
                )
                self.assertEqual(res.status_code, 400)
                body = res.get_json()
                self.assertEqual(body.get("field"), expected_field)
                self.assertTrue(body.get("error"))
                # Must abort BEFORE save_env_keys()
                self.assertFalse(os.path.exists(ps.get_env_file_path()))

        # Valid sibling paths and empty values remain accepted
        ok_res = self.client.post(
            "/api/settings",
            json={"inbox_dir": self.inbox_dir, "nas_root": self.nas_root, "pcloud_dir": ""},
        )
        self.assertEqual(ok_res.status_code, 200)


if __name__ == "__main__":
    unittest.main()
