"""Unit tests for ROADMAP #126 E1: tag profiles, Emby import, additive NFO <tag>, Emby TagService."""

from __future__ import annotations

import json, os, tempfile, unittest
from unittest.mock import MagicMock, patch

import gui.api.system_api as system_api
import gui.core.emby_client as ec
import gui.core.emby_connector as ek
import gui.core.nfo_mutation as nm
import gui.core.persistence as ps


class _BaseE1Test(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.temp_dir.name)
        env = {"MW_SETTINGS_FILE": f"{d}/settings.json", "MW_JOBS_STATE_FILE": f"{d}/jobs.json", "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d, "MW_ACTION_LOG_FILE": f"{d}/log.jsonl", "FLASK_SECRET_KEY": "test-126"}
        self.orig_env = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env); os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        with system_api._emby_rate_limit_lock: system_api._emby_rate_limit_hits.clear()
        self.inbox, self.outbox, self.nas = f"{d}/in", f"{d}/out", f"{d}/nas"
        for p in (self.inbox, self.outbox, self.nas): os.makedirs(p, exist_ok=True)
        ps.save_settings({"inbox_dir": self.inbox, "outbox_dir": self.outbox, "nas_root": self.nas, "media_server": "emby", "emby_enabled": False, "emby_url": "", "emby_allow_self_signed": False, "onboarded": True, "password_hash": "", "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}], "sync_categories": [{"id": "1", "name": "Filme", "nas_sub": "/Filme", "targets": {"nas": "/Filme"}}]})
        from gui.main import app
        self.client = app.test_client()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig_env.items(): os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None
        with system_api._emby_rate_limit_lock: system_api._emby_rate_limit_hits.clear()
        self.temp_dir.cleanup()

    def _enable_emby(self, key="secret-emby-key-126"):
        ps.save_env_keys({"EMBY_API_KEY": key})
        cfg = ps.load_settings(); cfg.update({"media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096"}); ps.save_settings(cfg)


class TestE1AK1TagProfiles(_BaseE1Test):
    def test_defaults_validation_dedup_and_partial_post(self):
        init = self.client.get("/api/settings").get_json()
        self.assertEqual((init["tag_profiles"], init["quick_tags"]), ([], []))
        r = self.client.post("/api/settings", json={"tag_profiles": [{"name": " Leon ", "tag": " kind-leon ", "max_fsk": 6}, {"id": "maya", "name": "Maya", "tag": "kind-maya", "max_fsk": "12"}, {"name": "Dup", "tag": "KIND-LEON", "max_fsk": 0}, {"name": "Gast", "tag": "gast", "max_fsk": None}], "quick_tags": [" xmas ", "XMAS", "ard", "  "]})
        self.assertEqual(r.status_code, 200)
        s = self.client.get("/api/settings").get_json()
        self.assertEqual((len(s["tag_profiles"]), s["tag_profiles"][0]["max_fsk"], s["tag_profiles"][1], s["tag_profiles"][2]["max_fsk"], s["quick_tags"], s["inbox_dir"]), (3, 6, {"id": "maya", "name": "Maya", "tag": "kind-maya", "max_fsk": 12}, None, ["xmas", "ard"], self.inbox))
        # Partial POST preserves existing tag_profiles & quick_tags
        self.assertEqual(self.client.post("/api/settings", json={"app_theme": "nordic-slate"}).status_code, 200)
        s2 = self.client.get("/api/settings").get_json()
        self.assertEqual((s2["app_theme"], s2["tag_profiles"], s2["quick_tags"]), ("nordic-slate", s["tag_profiles"], ["xmas", "ard"]))

        for bad, fld in [({"tag_profiles": "x"}, "tag_profiles"), ({"tag_profiles": [1]}, "tag_profiles"), ({"tag_profiles": [{"name": "", "tag": "a"}]}, "tag_profiles"), ({"tag_profiles": [{"name": "A", "tag": ""}]}, "tag_profiles"), ({"tag_profiles": [{"name": "A\nB", "tag": "a"}]}, "tag_profiles"), ({"tag_profiles": [{"name": "A", "tag": "x" * 61}]}, "tag_profiles"), ({"tag_profiles": [{"name": "A", "tag": "a", "max_fsk": 7}]}, "tag_profiles"), ({"tag_profiles": [{"name": "A", "tag": "a", "max_fsk": True}]}, "tag_profiles"), ({"quick_tags": "x"}, "quick_tags"), ({"quick_tags": [4]}, "quick_tags"), ({"quick_tags": ["a\t"]}, "quick_tags"), ({"quick_tags": ["a" * 61]}, "quick_tags")]:
            resp = self.client.post("/api/settings", json=bad)
            self.assertEqual((resp.status_code, resp.get_json().get("field")), (400, fld))
        corrupt = {"tag_profiles": [{"name": "Ok", "tag": "t1", "max_fsk": 16}, "bad", {"name": "B", "tag": "t2", "max_fsk": 99}], "quick_tags": ["a", 9, "A"]}
        self.assertTrue(ps.normalize_settings_model(corrupt))
        self.assertEqual((len(corrupt["tag_profiles"]), corrupt["tag_profiles"][1]["max_fsk"], corrupt["quick_tags"]), (2, None, ["a"]))


class TestE1AK2EmbyImport(_BaseE1Test):
    def test_disabled_readonly_blacklist_rating_and_rate_limit(self):
        self.assertEqual(self.client.get("/api/emby/user-tag-profiles").status_code, 400)
        self._enable_emby("super-secret-xyz")
        calls = []
        def fake_req(m, ep, **kw):
            calls.append((m, ep))
            if ep == "/emby/Users":
                return [
                    {"Id": "adm", "Name": "Alex", "HasPassword": True, "Policy": {"IsAdministrator": True, "BlockedTags": ["adm"], "IsTagBlockingModeInclusive": True}},
                    {"Id": "k1", "Name": "Leon", "Policy": {"IsAdministrator": False, "MaxParentalRating": 6, "IsTagBlockingModeInclusive": True, "BlockedTags": ["kind-leon", "KIND-LEON"], "AllowTagOrRating": False, "BlockUnratedItems": ["Movie", "Series"]}},
                    {"Id": "k2", "Name": "BL", "Policy": {"IsAdministrator": False, "MaxParentalRating": 7, "IsTagBlockingModeInclusive": False, "BlockedTags": ["horror-verboten"], "AllowTagOrRating": True, "BlockUnratedItems": []}},
                    {"Id": "k3", "Name": "NoR", "Policy": {"IsAdministrator": False, "MaxParentalRating": None, "IsTagBlockingModeInclusive": True, "BlockedTags": ["gast"]}},
                ]
            return [{"Name": "DE-6", "Value": 6}, {"Name": "US-PG-13", "Value": 7}]

        with patch.object(ec.EmbyClient, "request_json", side_effect=fake_req):
            resp = self.client.get("/api/emby/user-tag-profiles")
        self.assertEqual((resp.status_code, calls), (200, [("GET", "/emby/Users"), ("GET", "/emby/Localization/ParentalRatings")]))
        raw = resp.get_data(as_text=True)
        self.assertNotIn("super-secret-xyz", raw); self.assertNotIn("HasPassword", raw)
        leon, bl, nr = resp.get_json()["profiles"]
        self.assertEqual((leon["max_fsk"], leon["raw_parental_rating"], leon["whitelist_mode"], leon["tags"], leon["allow_tag_or_rating"], leon["block_unrated_items"]), (6, "DE-6", True, ["kind-leon"], False, ["Movie", "Series"]))
        self.assertEqual((bl["whitelist_mode"], bl["tags"], bl["max_fsk"], bl["raw_parental_rating"], bl["allow_tag_or_rating"]), (False, [], None, "US-PG-13", True))
        self.assertNotIn("horror-verboten", json.dumps(bl)); self.assertTrue(bl["blacklist_warning"] and bl["rating_hint"])
        self.assertEqual((nr["max_fsk"], nr["raw_parental_rating"], nr["tags"]), (None, None, ["gast"]))

        with system_api._emby_rate_limit_lock: system_api._emby_rate_limit_hits.clear()
        with patch.object(ec.EmbyClient, "request_json", side_effect=ec.EmbyConnectionError("err token=super-secret-xyz")):
            for _ in range(system_api.EMBY_RATE_LIMIT_MAX):
                r_err = self.client.get("/api/emby/user-tag-profiles")
                self.assertEqual(r_err.status_code, 502); self.assertNotIn("super-secret-xyz", r_err.get_data(as_text=True))
            self.assertEqual(self.client.get("/api/emby/user-tag-profiles").status_code, 429)


class TestE1AK3NfoTags(unittest.TestCase):
    def setUp(self): self.td = tempfile.TemporaryDirectory()
    def tearDown(self): self.td.cleanup()
    def _w(self, n, b):
        p = os.path.join(self.td.name, n)
        with open(p, "wb") as f: f.write(b)
        return p
    def _r(self, p):
        with open(p, "rb") as f: return f.read()

    def test_additive_escaped_dedup_byte_stable_and_root_guards(self):
        mp = self._w("movie.nfo", b'<?xml version="1.0" encoding="ISO-8859-1"?>\r\n<movie>\r\n  <!-- c -->\r\n  <title>W</title>\r\n  <set tmdbcolid="42">\r\n    <name>Pixar</name>\r\n  </set>\r\n  <tag>Alt</tag>\r\n  <actor><tag>nest</tag></actor>\r\n</movie>\r\n')
        self.assertEqual(nm.extract_nfo_tags(mp), ["Alt"])
        self.assertTrue(nm.patch_nfo_fields(mp, {"tags_add": ["alt", "Kids & <6>", "F\u00fcr", "KIDS & <6>"]}, create_backup=False)[0])
        patched = self._r(mp)
        for sub in (b"<!-- c -->", b"  <tag>Alt</tag>\r\n", b"  <tag>Kids &amp; &lt;6&gt;</tag>\r\n", b"  <tag>F\xfcr</tag>\r\n", b'<set tmdbcolid="42">'):
            self.assertIn(sub, patched)
        self.assertEqual(nm.extract_nfo_tags(mp), ["Alt", "Kids & <6>", "F\u00fcr"])
        self.assertTrue(nm.patch_nfo_fields(mp, {"tags_add": ["ALT"]}, create_backup=False)[0])
        self.assertTrue(nm.patch_nfo_fields(mp, {"tags_add": []}, allow_clear=True, create_backup=False)[0])
        self.assertEqual(self._r(mp), patched)

        tp = self._w("tvshow.nfo", b'<?xml version="1.0" encoding="utf-8"?>\n<tvshow>\n  <title>Bluey</title>\n</tvshow>\n')
        self.assertTrue(nm.patch_nfo_fields(tp, {"tags_add": ["kind-leon"]}, create_backup=False)[0])
        self.assertEqual(nm.extract_nfo_tags(tp), ["kind-leon"])

        for fn, root in (("season.nfo", "season"), ("ep.nfo", "episodedetails")):
            raw = f'<?xml version="1.0" encoding="utf-8"?>\n<{root}><title>T</title></{root}>\n'.encode()
            ep = self._w(fn, raw)
            ok, msg = nm.patch_nfo_fields(ep, {"tags_add": ["k"]}, create_backup=False)
            self.assertFalse(ok); self.assertIn(root, msg); self.assertEqual(self._r(ep), raw)


class TestE1AK4EmbyTagService(unittest.TestCase):
    def test_add_readback_errors_read_helpers_and_null_stubs(self):
        client = MagicMock(spec=ec.EmbyClient); client.api_key, client.url_info = "k", {"host": "127.0.0.1"}
        conn = ek.EmbyConnector("http://127.0.0.1:8096", "k", client=client)
        def ok_seq(m, ep, *, params=None, json_body=None):
            if m == "POST" and ep == "/emby/Items/16743/Tags/Add":
                self.assertEqual(json_body, {"Tags": [{"Name": "kind-leon"}, {"Name": "gast"}]})
                return None
            if ep == "/emby/Users": return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            return {"Id": "16743", "TagItems": [{"Name": "foreign"}, {"Name": "kind-leon"}, {"Name": "gast"}]}
        client.request_json.side_effect = ok_seq
        res = conn.add_item_tags("16743", ["kind-leon", "gast", "KIND-LEON"])
        self.assertEqual((res["ok"], res["verified"], res["tags"]), (True, True, ["foreign", "kind-leon", "gast"]))

        client.request_json.side_effect = lambda m, ep, **kw: None if m == "POST" else {"Id": "16743", "Tags": ["kind-leon"], "TagItems": [{"Name": "foreign"}]}
        rf = conn.add_item_tags("16743", ["kind-leon"])
        self.assertEqual((rf["ok"], rf["verified"], rf["missing"]), (False, False, ["kind-leon"]))

        for err in (ec.EmbyConnectionError("t"), ec.EmbyAuthError("401"), ec.EmbyNotFoundError("404"), ec.EmbyHttpError(500, "500")):
            client.request_json.side_effect = err
            with self.assertRaises(type(err)): conn.add_item_tags("16743", ["k"])

        flds = "Path,ProviderIds,ProductionYear,Tags,TagItems,OfficialRating,Genres"
        def rd(m, ep, *, params=None, json_body=None):
            if ep == "/emby/Items":
                self.assertEqual(params["Fields"], flds)
                return {"Items": [{"Id": "1" if params.get("Recursive") else "2"}]}
            return {"Id": "42", "TagItems": [{"Name": "a"}], "Tags": ["a", "b"]}
        client.request_json.side_effect = rd
        self.assertEqual((len(conn.fetch_library_items_with_tags()), len(conn.fetch_boxset_members_with_tags("box-9")), conn.get_item_tags("42")), (1, 1, ["a", "b"]))

        nc = ek.NullMediaServerConnector()
        self.assertEqual((nc.fetch_library_items_with_tags(), nc.fetch_boxset_members_with_tags("b"), nc.get_item_tags("1"), nc.add_item_tags("1", ["x"])["ok"], nc.add_item_tags("1", ["x"])["skipped"]), ([], [], [], False, True))


if __name__ == "__main__":
    unittest.main()
