import json
import os
import tempfile
import unittest

import gui.core.helpers as helpers
import gui.core.persistence as persistence
from gui.main import app

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class TestRemoveJokesAndQuotes(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.root = self.tmp_dir.name
        self.data_dir = os.path.join(self.root, "data")
        os.makedirs(self.data_dir, exist_ok=True)
        self.settings_file = os.path.join(self.data_dir, "settings.json")
        self.jobs_file = os.path.join(self.data_dir, "jobs_state.json")
        self.env_file = os.path.join(self.data_dir, ".env")

        self._orig_env = {
            k: os.environ.get(k)
            for k in ("MW_SETTINGS_FILE", "MW_JOBS_STATE_FILE", "MW_DATA_DIR", "MW_ENV_FILE")
        }
        os.environ["MW_SETTINGS_FILE"] = self.settings_file
        os.environ["MW_JOBS_STATE_FILE"] = self.jobs_file
        os.environ["MW_DATA_DIR"] = self.data_dir
        os.environ["MW_ENV_FILE"] = self.env_file

        persistence._cached_settings = None
        persistence._cached_settings_path = None
        persistence._MOCK_SETTINGS = None
        persistence.save_settings({"inbox_dir": self.root, "onboarded": True})
        persistence.set_password("test-password")

        self._has_orig_testing = "TESTING" in app.config
        self._orig_testing = app.config.get("TESTING")
        app.config["TESTING"] = True
        self.client = app.test_client()
        self.client.post("/api/auth/login", json={"password": "test-password"})
        cookie = self.client.get_cookie("mw_csrf_token")
        self.csrf_token = cookie.value if cookie else ""

    def tearDown(self):
        if self._has_orig_testing:
            app.config["TESTING"] = self._orig_testing
        else:
            app.config.pop("TESTING", None)
        for k, v in self._orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        persistence._cached_settings = None
        persistence._cached_settings_path = None
        persistence._MOCK_SETTINGS = None
        self.tmp_dir.cleanup()

    def test_ak1_joke_and_quote_routes_removed(self):
        """AK1: /api/joke and /api/quote are absent from url_map and return 404 for GET and POST."""
        rules = [rule.rule for rule in app.url_map.iter_rules()]
        self.assertNotIn("/api/joke", rules)
        self.assertNotIn("/api/quote", rules)

        headers = {"X-CSRF-Token": self.csrf_token} if self.csrf_token else {}
        for path in ("/api/joke", "/api/quote"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)
                self.assertEqual(self.client.post(path, json={}, headers=headers).status_code, 404)

        api_md_path = os.path.join(PROJECT_ROOT, "API.md")
        with open(api_md_path, "r", encoding="utf-8") as f:
            api_md = f.read()
        self.assertNotIn("/api/joke", api_md)
        self.assertNotIn("/api/quote", api_md)

    def test_ak2_joke_resources_helpers_and_startup_removed(self):
        """AK2: jokes.json deleted, helpers stripped, gui/main.py free of startup joke fetch."""
        self.assertFalse(os.path.exists(os.path.join(PROJECT_ROOT, "gui", "resources", "jokes.json")))
        self.assertFalse(hasattr(helpers, "fetch_online_jokes_async"))
        self.assertFalse(hasattr(helpers, "get_random_joke"))

        main_path = os.path.join(PROJECT_ROOT, "gui", "main.py")
        with open(main_path, "r", encoding="utf-8") as f:
            main_src = f.read()
        self.assertNotIn("fetch_online_jokes_async", main_src)

    def test_ak3_default_settings_and_legacy_settings_compatibility(self):
        """AK3: DEFAULT_SETTINGS omits show_jokes/show_quote; load_settings handles legacy keys cleanly."""
        self.assertNotIn("show_jokes", persistence.DEFAULT_SETTINGS)
        self.assertNotIn("show_quote", persistence.DEFAULT_SETTINGS)

        with open(self.settings_file, "w", encoding="utf-8") as f:
            json.dump({"show_jokes": True, "show_quote": True, "inbox_dir": "/tmp/in"}, f)
        persistence._cached_settings = None
        persistence._cached_settings_path = None

        loaded = persistence.load_settings()
        self.assertEqual(loaded.get("inbox_dir"), "/tmp/in")


if __name__ == "__main__":
    unittest.main()
