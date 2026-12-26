"""Unit tests for ROADMAP #127 E1: plain-German Emby import hint, GET /api/emby/tags, POST /api/settings normalized response."""
from __future__ import annotations
import os, tempfile, unittest
from unittest.mock import MagicMock, patch
import gui.api.system_api as system_api, gui.core.emby_client as ec, gui.core.emby_connector as ek, gui.core.persistence as ps


class TestRoadmap127E1Backend(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {"MW_SETTINGS_FILE": f"{d}/settings.json", "MW_JOBS_STATE_FILE": f"{d}/jobs.json", "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d, "MW_ACTION_LOG_FILE": f"{d}/log.jsonl", "FLASK_SECRET_KEY": "t127"}
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env); os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        for lk, b in ((system_api._emby_rate_limit_lock, system_api._emby_rate_limit_hits), (system_api._emby_tags_rate_limit_lock, system_api._emby_tags_rate_limit_hits)):
            with lk: b.clear()
        self.inbox, self.outbox, self.nas = f"{d}/in", f"{d}/out", f"{d}/nas"
        for p in (self.inbox, self.outbox, self.nas): os.makedirs(p, exist_ok=True)
        ps.save_settings({"inbox_dir": self.inbox, "outbox_dir": self.outbox, "nas_root": self.nas, "media_server": "emby", "emby_enabled": False, "emby_url": "", "emby_allow_self_signed": False, "onboarded": True, "password_hash": "", "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}], "sync_categories": [{"id": "1", "name": "Filme", "nas_sub": "/Filme", "targets": {"nas": "/Filme"}}]})
        from gui.main import app
        self.client = app.test_client()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig.items(): os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None
        for lk, b in ((system_api._emby_rate_limit_lock, system_api._emby_rate_limit_hits), (system_api._emby_tags_rate_limit_lock, system_api._emby_tags_rate_limit_hits)):
            with lk: b.clear()
        self.td.cleanup()

    def _enable_emby(self, key="secret-emby-key-127"):
        ps.save_env_keys({"EMBY_API_KEY": key})
        cfg = ps.load_settings(); cfg.update({"media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096"}); ps.save_settings(cfg)

    def test_e1_ak1_plain_german_non_whitelist_hint(self):
        self._enable_emby()
        users = [
            {"Id": "u1", "Name": "Emilia", "Policy": {"IsAdministrator": False, "IsTagBlockingModeInclusive": False, "BlockedTags": []}},
            {"Id": "u2", "Name": "BL", "Policy": {"IsAdministrator": False, "IsTagBlockingModeInclusive": False, "BlockedTags": ["horror"]}},
        ]
        with patch.object(ec.EmbyClient, "request_json", side_effect=lambda _m, ep, **_kw: users if ep == "/emby/Users" else []):
            resp = self.client.get("/api/emby/user-tag-profiles")
        self.assertEqual(resp.status_code, 200)
        self.assertNotIn("IsTagBlockingModeInclusive", resp.get_data(as_text=True))
        emilia, bl = resp.get_json()["profiles"]
        self.assertEqual(emilia["blacklist_warning"], "Profil „Emilia“ steht in Emby noch nicht auf Whitelist-Modus („Erlaube nur Inhalte mit diesen Stichworten“) und wurde sicherheitshalber übersprungen.")
        self.assertEqual((emilia["tags"], bl["tags"]), ([], []))
        self.assertIn("Blacklist-Modus", bl["blacklist_warning"])

    def test_e1_ak2_emby_tags_connector_endpoint_normalization_and_rate_limit(self):
        self.assertEqual(ek.NullMediaServerConnector().fetch_existing_tags(), [])
        cli = MagicMock(spec=ec.EmbyClient); cli.api_key, cli.url_info = "secret-127", {"host": "127.0.0.1"}
        conn = ek.EmbyConnector("http://127.0.0.1:8096", "secret-127", client=cli)
        cli.request_json.return_value = {"Items": [{"Name": "kind-leon"}, {"Name": "gast-ok"}, {"Id": "x"}]}
        self.assertEqual(conn.fetch_existing_tags(), ["kind-leon", "gast-ok"])
        cli.request_json.assert_called_once_with("GET", "/emby/Tags")
        cli.request_json.return_value = [{"Name": "alpha"}, "beta", 9]
        self.assertEqual(conn.fetch_existing_tags(), ["alpha", "beta"])

        r_off = self.client.get("/api/emby/tags")
        j_off = r_off.get_json()
        self.assertEqual((r_off.status_code, j_off["ok"], j_off["emby_available"], j_off["tags"], bool(j_off.get("reason"))), (200, True, False, [], True))

        self._enable_emby("super-secret-tag-key")
        many = [{"Name": f"Tag-{i:04d}"} for i in range(1050)] + [{"Name": " tag-0001 "}, {"Name": "a\x07b"}, {"Name": "  "}, {"Name": "x" * 61}, {"Name": "000-first"}]
        calls = []
        with patch.object(ec.EmbyClient, "request_json", side_effect=lambda m, ep, **_kw: (calls.append((m, ep)), {"Items": many})[1]):
            r_on = self.client.get("/api/emby/tags")
        j_on = r_on.get_json()
        self.assertEqual((r_on.status_code, calls, j_on["ok"], j_on["emby_available"], len(j_on["tags"])), (200, [("GET", "/emby/Tags")], True, True, system_api.MAX_EMBY_TAGS))
        self.assertEqual((j_on["tags"][0], j_on["tags"][1], "x" * 61 in j_on["tags"], len({t.casefold() for t in j_on["tags"]})), ("000-first", "ab", False, system_api.MAX_EMBY_TAGS))

        with patch.object(ec.EmbyClient, "request_json", side_effect=ec.EmbyConnectionError("down api_key=super-secret-tag-key")):
            r_err = self.client.get("/api/emby/tags")
        self.assertEqual((r_err.status_code, r_err.get_json()["ok"], r_err.get_json()["tags"]), (502, False, []))
        self.assertNotIn("super-secret-tag-key", r_err.get_data(as_text=True))

        with system_api._emby_tags_rate_limit_lock: system_api._emby_tags_rate_limit_hits.clear()
        with patch.object(ec.EmbyClient, "request_json", return_value={"Items": [{"Name": "ok"}]}):
            for _ in range(system_api.EMBY_TAGS_RATE_LIMIT_MAX): self.assertEqual(self.client.get("/api/emby/tags").status_code, 200)
            self.assertEqual(self.client.get("/api/emby/tags").status_code, 429)

    def test_e1_ak4_post_settings_returns_normalized_tag_fields(self):
        r = self.client.post("/api/settings", json={"tag_profiles": [{"id": "", "name": " Emilia ", "tag": " kind-emilia ", "max_fsk": "12"}, {"name": "Dup", "tag": "KIND-EMILIA", "max_fsk": 6}], "quick_tags": [" emilia-ab-14 ", "EMILIA-AB-14", "gast-ok"]})
        b = r.get_json()
        self.assertEqual((r.status_code, b["status"], len(b["tag_profiles"]), b["tag_profiles"][0]["name"], b["tag_profiles"][0]["tag"], b["tag_profiles"][0]["max_fsk"], bool(b["tag_profiles"][0]["id"]), b["quick_tags"]), (200, "success", 1, "Emilia", "kind-emilia", 12, True, ["emilia-ab-14", "gast-ok"]))
        r2 = self.client.post("/api/settings", json={"app_theme": "nordic-slate"})
        b2 = r2.get_json()
        self.assertEqual((r2.status_code, "tag_profiles" in b2, "quick_tags" in b2), (200, False, False))
        p = self.client.get("/api/settings").get_json()
        self.assertEqual((p["tag_profiles"], p["quick_tags"]), (b["tag_profiles"], ["emilia-ab-14", "gast-ok"]))


if __name__ == "__main__":
    unittest.main()
