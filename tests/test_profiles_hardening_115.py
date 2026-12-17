import json, os, sys, tempfile, unittest
from unittest.mock import patch
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import gui.core.persistence as persistence
import gui.core.utils as utils

class TestProfilesHardening115(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.env_backup = {k: os.environ.get(k) for k in ("MW_SETTINGS_FILE", "MW_JOBS_STATE_FILE", "MW_ENV_FILE", "MW_DATA_DIR", "FLASK_SECRET_KEY")}
        os.environ.update({
            "MW_SETTINGS_FILE": os.path.join(self.temp_dir.name, "settings.json"),
            "MW_JOBS_STATE_FILE": os.path.join(self.temp_dir.name, "jobs_state.json"),
            "MW_ENV_FILE": os.path.join(self.temp_dir.name, ".env"),
            "MW_DATA_DIR": self.temp_dir.name,
            "FLASK_SECRET_KEY": "test-secret-115",
        })
        persistence._cached_settings = persistence._MOCK_SETTINGS = utils._MOCK_SETTINGS = None
        self.orig_utils_data_dir, utils.DATA_DIR = utils.DATA_DIR, self.temp_dir.name
        self.profiles_dir = os.path.join(self.temp_dir.name, "profiles")
        os.makedirs(self.profiles_dir, exist_ok=True)
        from gui.main import app
        app.config.update(TESTING=True, SECRET_KEY="test-secret-115")
        self.client = app.test_client()
        s = persistence.load_settings(); s["profiles_path"] = self.profiles_dir; persistence.save_settings(s)
        persistence.set_password("pw")
        self.assertEqual(self.client.post("/api/auth/login", json={"password": "pw"}).status_code, 200)
        c = self.client.get_cookie("mw_csrf_token")
        self.headers = {"X-CSRF-Token": c.value} if c else {}

    def tearDown(self):
        persistence._cached_settings = persistence._MOCK_SETTINGS = utils._MOCK_SETTINGS = None
        utils.DATA_DIR = self.orig_utils_data_dir
        for k, v in self.env_backup.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        self.temp_dir.cleanup()

    def _post(self, payload):
        return self.client.post("/api/profiles", json=payload, headers=self.headers)

    def test_ak3_confinement_rejects_traversal_special_names_and_symlinks(self):
        outside = os.path.join(self.temp_dir.name, "outside_secret.json")
        with open(outside, "w", encoding="utf-8") as f: json.dump({"secret": "untouched"}, f)
        for bad in ("../settings.json", "../../evil.json", "sub/Show.json", "sub\\Show.json", ".json", "   .json", "..json", "...json", ".", "..", "Show.txt", "Show.JSON", "Show.json.bak", "Show.json.tmp", "Show\x00.json", "Show\n.json", "Show\x7f.json", "", None, 123, ["Show.json"]):
            with self.assertRaises(ValueError): utils.resolve_confined_profile_path(self.profiles_dir, bad)
            self.assertEqual(self._post({"action": "save", "filename": bad, "data": {"a": 1}}).status_code, 400)
            self.assertEqual(self._post({"action": "delete", "filename": bad}).status_code, 400)

        os.symlink(outside, os.path.join(self.profiles_dir, "Escape.json"))
        with self.assertRaises(ValueError): utils.resolve_confined_profile_path(self.profiles_dir, "Escape.json")
        self.assertEqual(self._post({"action": "save", "filename": "Escape.json", "data": {"a": 1}}).status_code, 400)
        self.assertEqual(self._post({"action": "delete", "filename": "Escape.json"}).status_code, 400)
        self.assertEqual(self.client.get("/api/profiles").json["profiles"], [])
        with open(outside, "r", encoding="utf-8") as f: self.assertEqual(json.load(f), {"secret": "untouched"})

        evil_main = os.path.join(self.profiles_dir, "EvilBak.json")
        with open(evil_main, "w", encoding="utf-8") as f: f.write("{corrupt")
        os.symlink(outside, evil_main + ".bak")
        self.assertEqual(self.client.get("/api/profiles").json["profiles"], [])
        with open(evil_main, "r", encoding="utf-8") as f: self.assertEqual(f.read(), "{corrupt")
        with open(outside, "r", encoding="utf-8") as f: self.assertEqual(json.load(f), {"secret": "untouched"})
        os.remove(evil_main + ".bak")
        os.remove(evil_main)

        ext_dir = os.path.join(self.temp_dir.name, "external_profiles")
        os.makedirs(ext_dir, exist_ok=True)
        with open(os.path.join(ext_dir, "ExternalShow.json"), "w", encoding="utf-8") as f:
            json.dump({"schema": "absolut"}, f)
        sym_dir = os.path.join(self.temp_dir.name, "symlink_profiles_dir")
        os.symlink(ext_dir, sym_dir)
        s = persistence.load_settings(); s["profiles_path"] = sym_dir; persistence.save_settings(s)
        res = self.client.get("/api/profiles")
        self.assertEqual((res.status_code, res.json["profiles"]), (200, []))
        self.assertEqual(self._post({"action": "save", "filename": "SafeFallback.json", "data": {"schema": "staffeln"}}).status_code, 200)
        self.assertTrue(os.path.isfile(os.path.join(self.profiles_dir, "SafeFallback.json")))
        self.assertFalse(os.path.exists(os.path.join(ext_dir, "SafeFallback.json")))

    def test_ak4_atomic_persistence_bak_recovery_and_legitimate_filenames(self):
        cases = [("Breaking Bad.json", {"schema": "staffeln", "auto_h265": "n", "provider": "tvdb"}), ("Terra X - Faszination Erde (Doku).json", {"schema": "absolut", "auto_h265": "j", "provider": "tmdb_tv"}), ("Mr. Robot.json", {"schema": "staffeln", "pcloud_sonstiges": "j"})]
        for fname, data in cases:
            self.assertEqual(self._post({"action": "save", "filename": fname, "data": data}).status_code, 200)
        self.assertEqual({p["filename"]: p["data"] for p in self.client.get("/api/profiles").json["profiles"]}, dict(cases))

        self.assertEqual(self._post({"action": "save", "filename": "Breaking Bad.json", "data": {"schema": "absolut"}}).status_code, 200)
        bb = os.path.join(self.profiles_dir, "Breaking Bad.json")
        self.assertTrue(os.path.isfile(bb + ".bak"))
        names = [p["filename"] for p in self.client.get("/api/profiles").json["profiles"]]
        self.assertNotIn("Breaking Bad.json.bak", names)
        self.assertEqual(len(names), 3)

        for path, txt in ((bb, "{corrupt"), (os.path.join(self.profiles_dir, "Broken Only.json"), "{corrupt"), (os.path.join(self.profiles_dir, "Array Only.json"), '["x"]')):
            with open(path, "w", encoding="utf-8") as f: f.write(txt)
        rec = {p["filename"]: p["data"] for p in self.client.get("/api/profiles").json["profiles"]}
        self.assertEqual(rec["Breaking Bad.json"], cases[0][1])
        self.assertNotIn("Broken Only.json", rec)
        self.assertNotIn("Array Only.json", rec)

        with open(bb + ".tmp", "w", encoding="utf-8") as f: f.write("tmp")
        self.assertEqual(self._post({"action": "delete", "filename": "Breaking Bad.json"}).status_code, 200)
        for p in (bb, bb + ".bak", bb + ".tmp"): self.assertFalse(os.path.exists(p))

        with patch("gui.core.persistence.write_json_file", return_value=False):
            res_fail = self._post({"action": "save", "filename": "WriteFail.json", "data": {"schema": "staffeln"}})
            self.assertEqual((res_fail.status_code, res_fail.json["status"]), (500, "error"))

        for schema in ("staffeln", "absolut"):
            self.assertEqual(self._post({"action": "save", "filename": "PartialDel.json", "data": {"schema": schema}}).status_code, 200)
        pd_main = os.path.join(self.profiles_dir, "PartialDel.json")
        real_remove = os.remove
        def remove_fail_bak(p):
            if p.endswith(".bak"): raise PermissionError("denied")
            return real_remove(p)
        with patch("os.remove", side_effect=remove_fail_bak), patch("gui.api.project_api.invalidate_inbox_cache") as mock_inv:
            res_del = self._post({"action": "delete", "filename": "PartialDel.json"})
            self.assertEqual((res_del.status_code, res_del.json["status"]), (500, "error"))
            mock_inv.assert_called_once()
        self.assertFalse(os.path.exists(pd_main))
        self.assertTrue(os.path.isfile(pd_main + ".bak"))

    def test_ak5_shared_lock_payload_validation_and_utils_backup_recovery(self):
        self.assertEqual(self.client.post("/api/profiles", data="{bad", content_type="application/json", headers=self.headers).status_code, 400)
        for bad in (["list"], {"action": "save", "filename": "A.json", "data": {}}, {"action": "save", "filename": "A.json", "data": ["x"]}, {"action": "unknown", "filename": "A.json"}):
            self.assertEqual(self._post(bad).status_code, 400)
        self.assertFalse(utils.save_show_profile("Bad", ["not-a-dict"]))
        with patch("gui.core.persistence.write_json_file", wraps=persistence.write_json_file) as w_spy, patch("gui.core.persistence.read_json_file", wraps=persistence.read_json_file) as r_spy:
            self.assertEqual(self._post({"action": "save", "filename": "LockCheck.json", "data": {"schema": "staffeln"}}).status_code, 200)
            self.assertEqual(self.client.get("/api/profiles").status_code, 200)
            self.assertTrue(utils.save_show_profile("Alpha Centauri", {"schema": "absolut", "provider": "mediathek"}))
            self.assertTrue(utils.save_show_profile("Alpha Centauri", {"schema": "staffeln", "provider": "tmdb_tv"}))
            self.assertTrue(utils.load_show_profile("Alpha Centauri")["is_custom"])
            for spy in (w_spy, r_spy):
                self.assertGreater(spy.call_count, 0)
                for call in spy.call_args_list: self.assertIs(call.args[1], persistence.profiles_lock)

        ac = os.path.join(self.profiles_dir, "Alpha Centauri.json")
        self.assertTrue(os.path.isfile(ac + ".bak"))
        with open(ac, "w", encoding="utf-8") as f: f.write("bad-json")
        rec = utils.load_show_profile("Alpha Centauri")
        self.assertTrue(rec["is_custom"])
        self.assertEqual((rec["schema"], rec["provider"], rec["force_absolute_season_1"]), ("absolut", "mediathek", False))

        os.remove(ac)
        self.assertFalse(os.path.exists(ac))
        rec_missing = utils.load_show_profile("Alpha Centauri")
        self.assertTrue(rec_missing["is_custom"])
        self.assertEqual((rec_missing["schema"], rec_missing["provider"]), ("absolut", "mediathek"))
        self.assertTrue(os.path.isfile(ac))

        outside = os.path.join(self.temp_dir.name, "outside_bak.json")
        with open(outside, "w", encoding="utf-8") as f: f.write("{}")
        os.symlink(outside, os.path.join(self.profiles_dir, "SymBak.json.bak"))
        self.assertFalse(utils.save_show_profile("SymBak", {"schema": "staffeln"}))

        with open(os.path.join(self.profiles_dir, "CorruptNoBak.json"), "w", encoding="utf-8") as f: f.write("{bad")
        self.assertFalse(utils.load_show_profile("CorruptNoBak")["is_custom"])

if __name__ == "__main__":
    unittest.main()
