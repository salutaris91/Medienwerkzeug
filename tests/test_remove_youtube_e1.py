import json
import os
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import gui.core.health as health
import gui.core.helpers as helpers
import gui.core.jobs as jobs
import gui.core.nfo_helper as nfo_helper
import gui.core.persistence as persistence
import gui.core.transfers as transfers
import gui.mw_metadata as mw_metadata
import gui.server as server
import gui.workers.processor as processor
from gui.core import artwork_validators
from gui.main import app

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class TestRemoveYoutubeE1(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.root = self.tmp_dir.name
        self.inbox_dir = os.path.join(self.root, "inbox")
        self.outbox_dir = os.path.join(self.root, "outbox")
        self.nas_dir = os.path.join(self.root, "nas")
        self.data_dir = os.path.join(self.root, "data")
        for d in (self.inbox_dir, self.outbox_dir, self.nas_dir, self.data_dir):
            os.makedirs(d, exist_ok=True)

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
        persistence.save_settings(
            {
                "inbox_dir": self.inbox_dir,
                "outbox_dir": self.outbox_dir,
                "nas_root": self.nas_dir,
                "onboarded": True,
                "media_server": "emby",
            }
        )

        with jobs.active_jobs_lock:
            jobs.active_jobs.clear()
        while not helpers.job_queue.empty():
            try:
                helpers.job_queue.get_nowait()
                helpers.job_queue.task_done()
            except Exception:
                break

        app.config["TESTING"] = True
        self.client = app.test_client()

    def tearDown(self):
        with jobs.active_jobs_lock:
            jobs.active_jobs.clear()
        for k, v in self._orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        persistence._cached_settings = None
        persistence._cached_settings_path = None
        persistence._MOCK_SETTINGS = None
        self.tmp_dir.cleanup()

    def test_e1_ak1_removed_modules_routes_and_imports(self):
        """E1-AK1: youtube_api & youtube_worker deleted, routes 404, star-imports gone."""
        self.assertFalse(os.path.exists(os.path.join(PROJECT_ROOT, "gui", "api", "youtube_api.py")))
        self.assertFalse(os.path.exists(os.path.join(PROJECT_ROOT, "gui", "workers", "youtube_worker.py")))

        registered_rules = [rule.rule for rule in app.url_map.iter_rules()]
        self.assertFalse(any(r.startswith(("/api/youtube", "/api/yt")) for r in registered_rules))

        removed_paths = [
            "/api/youtube/subscriptions",
            "/api/youtube/subscriptions/check",
            "/api/youtube/subscriptions/approve",
            "/api/youtube/subscriptions/ignore",
            "/api/youtube/search-parts?title=test",
            "/api/youtube/merge",
            "/api/yt/fetch",
            "/api/yt/segments?taskId=1",
            "/api/yt/cut-done",
            "/api/yt/finalize",
        ]
        for path in removed_paths:
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)
                self.assertIn(self.client.post(path, json={}).status_code, (404, 405))

        checked_modules = [
            "gui/api/nas_api.py",
            "gui/api/project_api.py",
            "gui/api/queue_api.py",
            "gui/api/search_api.py",
            "gui/api/system_api.py",
            "gui/server.py",
            "gui/main.py",
        ]
        for rel_path in checked_modules:
            with open(os.path.join(PROJECT_ROOT, rel_path), "r", encoding="utf-8") as f:
                content = f.read()
            self.assertNotIn("youtube_worker", content)
            self.assertNotIn("youtube_api", content)

        for removed_proxy in (
            "handle_api_subscriptions_approve",
            "handle_api_subscriptions_ignore",
            "handle_api_check_subscriptions",
        ):
            self.assertFalse(hasattr(server.GUIRequestHandler, removed_proxy))

    def test_e1_ak2_removed_job_types_rejected_and_legacy_state_safe(self):
        """E1-AK2: /api/process, retry_job & worker reject removed types; legacy state & settings stay crash-free."""
        removed_types = ("youtube", "youtube_merge", "youtube_subscription_check")

        # (a) POST /api/process rejects with 400 before creating a job
        for mtype in removed_types:
            with self.subTest(process_type=mtype):
                resp = self.client.post("/api/process", json={"media_type": mtype, "project_name": "Test"})
                self.assertEqual(resp.status_code, 400)
                body = resp.get_json()
                self.assertEqual(body.get("status"), "error")
                self.assertIn(mtype, body.get("message", ""))
        self.assertEqual(jobs.get_all_jobs(), [])

        # (b) retry_job() and POST /api/queue/retry reject historical jobs with 400
        for mtype in removed_types:
            jid = f"legacy-{mtype}"
            jobs.create_job(jid, f"Legacy {mtype}", mtype, {"media_type": mtype}, status="error")
            ok, code, msg = jobs.retry_job(jid, lambda p: {})
            self.assertFalse(ok)
            self.assertEqual(code, 400)
            resp_retry = self.client.post("/api/queue/retry", json={"task_id": jid})
            self.assertEqual(resp_retry.status_code, 400)
            self.assertEqual(jobs.get_job(jid)["status"], "error")

        # (c) _process_worker_body raises ValueError; symbols removed from processor & transfers
        for mtype in removed_types:
            with self.assertRaises(ValueError):
                processor._process_worker_body({"media_type": mtype})
            with self.assertRaises(ValueError):
                processor.process_worker({"media_type": mtype})

        self.assertFalse(hasattr(transfers, "run_ytdlp_with_progress"))
        self.assertFalse(hasattr(processor, "active_yt_tasks"))
        self.assertFalse(hasattr(processor, "active_yt_tasks_lock"))
        self.assertFalse(hasattr(processor, "run_subscription_check_job"))

        # (d) recover_interrupted_jobs(), /api/queue, /api/queue/clear & legacy settings.json crash-safety
        jobs.create_job("running-yt", "Running YT", "youtube", {"media_type": "youtube"}, status="running")
        jobs.recover_interrupted_jobs()
        self.assertEqual(jobs.get_job("running-yt")["status"], "error")

        resp_q = self.client.get("/api/queue")
        self.assertEqual(resp_q.status_code, 200)
        q_ids = {j["id"] for j in resp_q.get_json()["jobs"]}
        self.assertIn("running-yt", q_ids)

        resp_clear = self.client.post("/api/queue/clear", json={})
        self.assertEqual(resp_clear.status_code, 200)
        self.assertEqual(jobs.get_all_jobs(), [])

        self.assertNotIn("youtube_subscriptions", persistence.DEFAULT_SETTINGS)
        with open(self.settings_file, "w", encoding="utf-8") as f:
            json.dump({"inbox_dir": self.inbox_dir, "youtube_subscriptions": [{"id": "old-sub"}]}, f)
        persistence._cached_settings = None
        loaded = persistence.load_settings()
        self.assertEqual(loaded["inbox_dir"], self.inbox_dir)

    def test_e1_ak3_dependencies_and_static_infrastructure_clean(self):
        """E1-AK3: check_dependency_status only returns ffmpeg & rclone; infra files free of yt-dlp & deno."""
        with patch("gui.core.helpers.get_local_version", return_value="1.0.0"), \
             patch("gui.core.helpers.load_settings", return_value={"check_dependency_updates": False}):
            status = helpers.check_dependency_status(force_updates=False)
        self.assertEqual(set(status.keys()), {"ffmpeg", "rclone"})

        for rel_path in ("requirements.txt", "Dockerfile", ".github/workflows/tests.yml"):
            with open(os.path.join(PROJECT_ROOT, rel_path), "r", encoding="utf-8") as f:
                text = f.read().lower()
            self.assertNotIn("yt-dlp", text, f"yt-dlp found in {rel_path}")
            self.assertNotIn("deno", text, f"deno found in {rel_path}")

    def test_e1_ak4_mediathek_domain_whitelist_and_no_ytdlp_in_metadata(self):
        """E1-AK4: yt-dlp metadata functions removed; /api/search enforces Mediathek domain whitelist."""
        for removed_attr in ("fetch_ytdlp_url_metadata", "YTDLP_CACHE", "generate_youtube_nfo"):
            self.assertFalse(hasattr(mw_metadata, removed_attr))

        for rel_path in (
            "gui/mw_metadata.py",
            "gui/api/search_api.py",
            "gui/api/queue_api.py",
            "gui/workers/processor.py",
        ):
            with open(os.path.join(PROJECT_ROOT, rel_path), "r", encoding="utf-8") as f:
                content = f.read()
            self.assertNotIn("fetch_ytdlp_url_metadata", content)
            self.assertNotIn("generate_youtube_nfo", content)
            self.assertNotIn("yt-dlp", content)

        # Supported Mediathek URL -> tv uses resolve_mediathek_url_topic, movie/doku use resolve_mediathek_url_metadata
        arte_url = "https://www.arte.tv/de/videos/123/serengeti/"
        with patch.object(mw_metadata, "resolve_mediathek_url_topic", return_value="Serengeti") as mock_resolve, \
             patch.object(
                 mw_metadata,
                 "resolve_mediathek_url_metadata",
                 return_value={
                     "url": arte_url,
                     "title": "Serengeti",
                     "plot": "Naturdoku",
                     "year": "2024",
                     "release_date": "2024-05-01",
                     "channel": "ARTE",
                     "duration_seconds": 2600,
                     "genres": ["Dokumentarfilm"],
                 },
             ) as mock_resolve_meta:
            resp_tv = self.client.get(f"/api/search?q={arte_url}&type=tv")
            self.assertEqual(resp_tv.status_code, 200)
            data_tv = resp_tv.get_json()
            self.assertEqual(len(data_tv), 1)
            self.assertEqual(data_tv[0]["id"], "url_mediathek:Serengeti")
            self.assertEqual(data_tv[0]["provider"], "mediathek")
            self.assertIn("Serie aus URL", data_tv[0]["name"])
            mock_resolve.assert_called_once_with(arte_url)

            for mtype, expected_suffix in (("movie", "Film aus URL"), ("doku", "Einzeldoku aus URL")):
                resp = self.client.get(f"/api/search?q={arte_url}&type={mtype}")
                self.assertEqual(resp.status_code, 200)
                data = resp.get_json()
                self.assertEqual(len(data), 1)
                self.assertTrue(data[0]["id"].startswith("mediathek_item:url:"))
                self.assertEqual(data[0]["provider"], "mediathek")
                self.assertEqual(data[0]["media_type"], mtype)
                self.assertIn(expected_suffix, data[0]["name"])
            self.assertEqual(mock_resolve_meta.call_count, 2)

        # Unresolvable Mediathek homepage -> returns HTTP 200 with [] (no 500 error)
        with patch.object(mw_metadata, "resolve_mediathek_url_topic", return_value=None) as mock_resolve_none:
            resp_home = self.client.get("/api/search?q=https://www.zdf.de&type=tv")
            self.assertEqual(resp_home.status_code, 200)
            self.assertEqual(resp_home.get_json(), [])
            mock_resolve_none.assert_called_once_with("https://www.zdf.de")

        # Non-whitelisted URLs (youtube.com, youtu.be) -> NO resolve_mediathek_url_topic call, HTTP 200 with []
        with patch.object(mw_metadata, "resolve_mediathek_url_topic") as mock_resolve_yt, \
             patch("urllib.request.urlopen") as mock_urlopen:
            for yt_url in (
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "https://youtu.be/dQw4w9WgXcQ",
                "https://youtube.com/playlist?list=PL123",
            ):
                resp_yt = self.client.get(f"/api/search?q={yt_url}&type=tv")
                self.assertEqual(resp_yt.status_code, 200)
                self.assertEqual(resp_yt.get_json(), [])
            mock_resolve_yt.assert_not_called()
            mock_urlopen.assert_not_called()

    def test_e1_ak5_legacy_nfo_compatibility_without_tmdb_fallthrough(self):
        """E1-AK5: health.py & mw_metadata.py handle legacy ytdlp/youtube NFOs locally without TMDb calls."""
        # (a) health.py _get_provider_from_nfo & artwork tolerance for ytdlp and youtube
        show_ytdlp = os.path.join(self.nas_dir, "Show_YTDLP")
        show_youtube = os.path.join(self.nas_dir, "Show_YouTube_MwData")
        os.makedirs(show_ytdlp, exist_ok=True)
        os.makedirs(show_youtube, exist_ok=True)

        nfo_1 = os.path.join(show_ytdlp, "tvshow.nfo")
        with open(nfo_1, "w", encoding="utf-8") as f:
            f.write("<tvshow><title>A</title><plot>P</plot><year>2021</year><mpaa>FSK 12</mpaa><mw_provider>ytdlp</mw_provider></tvshow>")
        nfo_2 = os.path.join(show_youtube, "tvshow.nfo")
        with open(nfo_2, "w", encoding="utf-8") as f:
            f.write("<tvshow><title>B</title><plot>P</plot><year>2021</year><mpaa>FSK 12</mpaa><mw_data><provider>youtube</provider></mw_data></tvshow>")

        self.assertEqual(health._get_provider_from_nfo(nfo_1), "ytdlp")
        self.assertEqual(health._get_provider_from_nfo(nfo_2), "youtube")

        validator = artwork_validators.get_validator("emby")
        for folder, expected_prov in ((show_ytdlp, "ytdlp"), (show_youtube, "youtube")):
            issues = []
            health._check_series_show(issues, "Serien", folder, validator)
            logo_issues = [i for i in issues if i["type"] == "missing_logo"]
            banner_issues = [i for i in issues if i["type"] == "missing_banner"]
            self.assertTrue(any(f"Metadatendienst '{expected_prov}'" in i["message"] for i in logo_issues))
            self.assertTrue(any(f"Metadatendienst '{expected_prov}'" in i["message"] for i in banner_issues))

        # (b) mw_metadata fetch_* and generate_* catch ytdlp, youtube, ytdlp_movie & http(s) locally without TMDb
        with patch.object(mw_metadata, "make_tmdb_request", side_effect=AssertionError("TMDb must not be called")), \
             patch.object(mw_metadata, "fetch_json_with_retry", side_effect=AssertionError("Network must not be called")):
            for prov in ("ytdlp", "youtube", "ytdlp_movie"):
                self.assertEqual(mw_metadata.fetch_show_nfo_data(prov, "https://youtube.com/playlist?list=1")["title"], "")
                self.assertEqual(mw_metadata.fetch_movie_nfo_data(prov, "12345")["title"], "")
                self.assertEqual(mw_metadata.fetch_episode_nfo_data(prov, "show1", 1, 2)["title"], "Folge 2")

            self.assertEqual(mw_metadata.fetch_movie_nfo_data("tmdb", "https://youtube.com/watch?v=1")["title"], "")

            # Existing NFOs with overwrite=False must return {"nfo": False, ...} and keep file untouched
            res_show_skip = mw_metadata.generate_tvshow_nfo("ytdlp", "id1", show_ytdlp, overwrite=False)
            self.assertFalse(res_show_skip["nfo"])

            movie_dir = os.path.join(self.nas_dir, "LegacyMovie (2020)")
            os.makedirs(movie_dir, exist_ok=True)
            movie_nfo = os.path.join(movie_dir, "LegacyMovie (2020).nfo")
            with open(movie_nfo, "w", encoding="utf-8") as f:
                f.write("<movie><title>Original</title><plot>Keep me</plot><mw_provider>youtube</mw_provider></movie>")

            res_movie_skip = mw_metadata.generate_movie_nfo(
                "https://youtube.com/watch?v=1", movie_dir, "LegacyMovie (2020)", overwrite=False
            )
            self.assertFalse(res_movie_skip["nfo"])
            self.assertEqual(nfo_helper.read_nfo_metadata(movie_nfo)["plot"], "Keep me")

            res_ep_create = mw_metadata.generate_episode_nfo(
                "youtube", "id1", 1, 3, movie_dir, "Ep3", nfo_overrides={"title": "Lokal 3"}
            )
            self.assertTrue(res_ep_create["nfo"])
            ep_nfo_path = os.path.join(movie_dir, "Ep3.nfo")
            with open(ep_nfo_path, "r", encoding="utf-8") as f:
                ep_xml = f.read()
            self.assertIn("<title>Lokal 3</title>", ep_xml)
            self.assertNotIn("Automatischer Fallback", ep_xml)

            res_ep_skip = mw_metadata.generate_episode_nfo("youtube", "id1", 1, 3, movie_dir, "Ep3", overwrite=False)
            self.assertFalse(res_ep_skip["nfo"])


if __name__ == "__main__":
    unittest.main()
