import json, os, tempfile, threading, time, unittest
from unittest.mock import patch
import gui.api.project_api as project_api
import gui.core.persistence as persistence
import gui.workers.processor as processor
from gui.main import app


class TestInboxAnalyzeCache(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.inbox_dir = os.path.join(self.temp_dir.name, "inbox")
        self.outbox_dir = os.path.join(self.temp_dir.name, "outbox")
        os.makedirs(self.inbox_dir, exist_ok=True)
        os.makedirs(self.outbox_dir, exist_ok=True)
        self._env_keys = ("MW_SETTINGS_FILE", "MW_JOBS_STATE_FILE", "MW_ENV_FILE", "MW_DATA_DIR", "FLASK_SECRET_KEY")
        self._orig_env = {k: os.environ.get(k) for k in self._env_keys}
        for key, name in (("MW_SETTINGS_FILE", "settings.json"), ("MW_JOBS_STATE_FILE", "jobs_state.json"), ("MW_ENV_FILE", ".env")):
            os.environ[key] = os.path.join(self.temp_dir.name, name)
        os.environ["MW_DATA_DIR"] = self.temp_dir.name
        os.environ["FLASK_SECRET_KEY"] = "test-secret-key-12345"

        persistence._cached_settings = None
        settings = persistence.load_settings()
        settings["inbox_dir"], settings["outbox_dir"] = self.inbox_dir, self.outbox_dir
        persistence.save_settings(settings)
        project_api.invalidate_inbox_cache(clear_codec_cache=True)

        app.config["TESTING"] = True
        app.config["SECRET_KEY"] = "test-secret-key-12345"
        self.client = app.test_client()

    def tearDown(self):
        project_api.invalidate_inbox_cache(clear_codec_cache=True)
        for k, val in self._orig_env.items():
            if val is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = val
        persistence._cached_settings = None
        self.temp_dir.cleanup()

    def _write_video(self, relpath, content=b"video", mtime=1700000100):
        full = os.path.join(self.inbox_dir, relpath)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(content)
        os.utime(full, (mtime, mtime))
        return full

    def _assert_invalidates(self, action_fn):
        project_api._inbox_cache = [{"project": "Warm", "codec_checked": True}]
        project_api._inbox_cache_time = time.time()
        gen_before = project_api._inbox_generation
        action_fn()
        self.assertGreater(project_api._inbox_generation, gen_before)
        self.assertEqual(project_api._inbox_cache_time, 0)

    def test_e1_ak1_two_phase_contract_disk_cache_pruning_force_and_error_500(self):
        self._write_video("ShowA.S01/ShowA.S01E01.mkv", b"a" * 512, mtime=1700000100)
        f_b = self._write_video("MovieB.2024.mp4", b"b" * 1024, mtime=1700000200)

        project_api._inbox_cache = {"corrupted": True}
        project_api._inbox_cache_time = time.time()
        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc") as mock_probe:
            self.assertIsInstance(project_api.get_inbox_suggestions(phase="structure"), list)
            self.assertEqual(mock_probe.call_count, 0)

        project_api.invalidate_inbox_cache(clear_codec_cache=True)

        with patch("gui.api.project_api.media.get_video_codec") as mock_probe:
            b_struct = self.client.get("/api/inbox/analyze?phase=structure").get_json()
            self.assertEqual(mock_probe.call_count, 0)
            self.assertFalse(b_struct["codecs_complete"])
            self.assertGreater(b_struct["updated_at"], 0)
            self.assertTrue(all(not s["codec_checked"] for s in b_struct["suggestions"]))

        with patch("gui.api.project_api.media.get_video_codec", side_effect=lambda p: "h264" if "ShowA" in p else "hevc") as mock_probe:
            b_full = self.client.get("/api/inbox/analyze?phase=full").get_json()
            self.assertEqual(mock_probe.call_count, 2)
            self.assertTrue(b_full["codecs_complete"])
            by_p = {s["project"]: s for s in b_full["suggestions"]}
            self.assertTrue(by_p["ShowA.S01"]["codec_checked"] and by_p["ShowA.S01"]["has_inefficient_codec"])
            self.assertIn("Codec ineffizient (H.265 empfohlen)", by_p["ShowA.S01"]["reasons"])
            self.assertFalse(by_p["MovieB.2024.mp4"]["has_inefficient_codec"])

        cache_file = os.path.join(persistence.get_data_dir_path(), "inbox_codec_cache.json")
        self.assertEqual(os.path.dirname(cache_file), self.temp_dir.name)
        with open(cache_file, "r", encoding="utf-8") as cf:
            disk_data = json.load(cf)
        self.assertEqual(disk_data["ShowA.S01/ShowA.S01E01.mkv"]["size"], 512)
        self.assertEqual(disk_data["ShowA.S01/ShowA.S01E01.mkv"]["codec"], "h264")

        project_api.invalidate_inbox_cache(clear_codec_cache=False)
        with patch("gui.api.project_api.media.get_video_codec") as mock_probe:
            self.assertTrue(self.client.get("/api/inbox/analyze?phase=structure").get_json()["codecs_complete"])
            project_api.invalidate_inbox_cache(clear_codec_cache=False)
            self.assertTrue(self.client.get("/api/inbox/analyze").get_json()["codecs_complete"])
            self.assertEqual(mock_probe.call_count, 0)

        os.remove(f_b)
        self._write_video("MovieC.2025.mkv", b"c" * 2048, mtime=1700000300)
        self._write_video("ShowA.S01/ShowA.S01E02.mkv", b"a2" * 256, mtime=1700000305)
        project_api.invalidate_inbox_cache(clear_codec_cache=False)

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc") as mock_probe:
            b_part = self.client.get("/api/inbox/analyze?phase=structure").get_json()
            self.assertFalse(b_part["codecs_complete"])
            by_p = {s["project"]: s for s in b_part["suggestions"]}
            self.assertFalse(by_p["ShowA.S01"]["codec_checked"])
            self.assertTrue(by_p["ShowA.S01"]["has_inefficient_codec"])
            self.assertIn("Codec ineffizient (H.265 empfohlen)", by_p["ShowA.S01"]["reasons"])
            self.assertFalse(by_p["MovieC.2025.mkv"]["codec_checked"])
            self.client.get("/api/inbox/analyze?phase=full")
            self.assertEqual(mock_probe.call_count, 2)

        with open(cache_file, "r", encoding="utf-8") as cf:
            pruned = json.load(cf)
        self.assertIn("MovieC.2025.mkv", pruned)
        self.assertIn("ShowA.S01/ShowA.S01E02.mkv", pruned)
        self.assertNotIn("MovieB.2024.mp4", pruned)

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc") as mock_probe:
            bf_struct = self.client.get("/api/inbox/analyze?phase=structure&force=1").get_json()
            self.assertEqual(mock_probe.call_count, 0)
            self.assertFalse(bf_struct["codecs_complete"])
            self.assertTrue(all(not s["codec_checked"] for s in bf_struct["suggestions"]))
            bf_full = self.client.get("/api/inbox/analyze?phase=full&force=1").get_json()
            self.assertEqual(mock_probe.call_count, 3)
            self.assertTrue(bf_full["codecs_complete"])

        with open(cache_file, "r", encoding="utf-8") as cf:
            self.assertEqual(json.load(cf)["ShowA.S01/ShowA.S01E01.mkv"]["codec"], "hevc")

        for idx in range(1, 12):
            self._write_video(f"Season11.S01/Ep{idx:02d}.mkv", f"ep{idx}".encode(), mtime=1700000400 + idx)
        project_api.invalidate_inbox_cache(clear_codec_cache=False)

        with patch("gui.api.project_api.media.get_video_codec", side_effect=RuntimeError("ffprobe missing")):
            b_fail = self.client.get("/api/inbox/analyze?phase=full").get_json()
            self.assertFalse(b_fail["codecs_complete"])
            self.assertFalse({s["project"]: s for s in b_fail["suggestions"]}["Season11.S01"]["codec_checked"])

        with open(cache_file, "r", encoding="utf-8") as cf:
            self.assertFalse(any(k.startswith("Season11.S01/") for k in json.load(cf)))

        with patch("gui.api.project_api.media.get_video_codec", side_effect=lambda p: "h264" if p.endswith("Ep11.mkv") else "hevc") as mock_probe:
            b_retry = self.client.get("/api/inbox/analyze?phase=full").get_json()
            self.assertEqual(mock_probe.call_count, 11)
            self.assertTrue(b_retry["codecs_complete"])
            s11 = {s["project"]: s for s in b_retry["suggestions"]}["Season11.S01"]
            self.assertTrue(s11["codec_checked"] and s11["has_inefficient_codec"])
            self.assertIn("Codec ineffizient (H.265 empfohlen)", s11["reasons"])

        with patch("gui.api.project_api.get_inbox_suggestions", side_effect=RuntimeError("Disk I/O Failure")):
            res_err = self.client.get("/api/inbox/analyze")
            self.assertEqual(res_err.status_code, 500)
            self.assertEqual(res_err.get_json()["suggestions"], [])
            self.assertIn("Disk I/O Failure", res_err.get_json()["error"])

    def test_e1_ak2a_parallel_cold_start_single_flight_deduplicates_ffprobe(self):
        self._write_video("ParallelShow.S01/Ep01.mkv", b"p" * 1000, mtime=1700000500)
        self._write_video("ParallelShow.S01/Ep02.mkv", b"q" * 1000, mtime=1700000501)
        probe_calls, probe_lock, barrier = [], threading.Lock(), threading.Barrier(2)
        orig_listdir = os.listdir

        def synced_listdir(path):
            if os.path.abspath(path) == os.path.abspath(self.inbox_dir):
                try:
                    barrier.wait(timeout=2.0)
                except threading.BrokenBarrierError:
                    pass
            return orig_listdir(path)

        def slow_probe(filepath):
            with probe_lock:
                probe_calls.append(filepath)
            time.sleep(0.05)
            return "h264"

        results = [None, None]
        with patch("gui.api.project_api.os.listdir", side_effect=synced_listdir), patch(
            "gui.api.project_api.media.get_video_codec", side_effect=slow_probe
        ):
            threads = [threading.Thread(target=lambda idx=i: results.__setitem__(idx, project_api.get_inbox_analyze_envelope(phase="full"))) for i in (0, 1)]
            for t in threads:
                t.start()
            for t in threads:
                t.join(timeout=5)

        self.assertTrue(results[0]["codecs_complete"] and results[1]["codecs_complete"])
        self.assertEqual(len(probe_calls), 2)

    def test_e1_ak2b_generation_counter_discards_stale_inflight_scan_and_hooks_invalidate(self):
        f1 = self._write_video("StaleMovie.2024.mkv", b"s" * 500)

        def invalidating_probe(_filepath):
            if os.path.exists(f1):
                os.remove(f1)
            project_api.invalidate_inbox_cache()
            return "h264"

        with patch("gui.api.project_api.media.get_video_codec", side_effect=invalidating_probe):
            project_api.get_inbox_suggestions(phase="full")

        self.assertEqual(project_api._inbox_cache_time, 0)
        self.assertEqual(project_api._inbox_cache, [])
        self.assertEqual(project_api.get_inbox_suggestions(phase="full"), [])
        project_api.invalidate_inbox_cache(clear_codec_cache=True)

        f2 = self._write_video("RaceMovie.2024.mkv", b"r" * 600)
        orig_save = project_api._save_inbox_codec_cache
        entering_save, inv_started = threading.Event(), threading.Event()

        def hooked_save(cache_dict):
            if cache_dict:
                entering_save.set()
                inv_started.wait(timeout=1.0)
                time.sleep(0.02)
            return orig_save(cache_dict)

        def concurrent_invalidator():
            entering_save.wait(timeout=2.0)
            inv_started.set()
            project_api.invalidate_inbox_cache(clear_codec_cache=True)

        inv_thread = threading.Thread(target=concurrent_invalidator)
        inv_thread.start()
        with patch("gui.api.project_api.media.get_video_codec", return_value="h264"), patch(
            "gui.api.project_api._save_inbox_codec_cache", side_effect=hooked_save
        ):
            project_api.get_inbox_suggestions(phase="full")
        inv_thread.join(timeout=2.0)
        os.remove(f2)

        self.assertEqual(project_api._inbox_cache, [])
        self.assertEqual(project_api._inbox_cache_time, 0)
        self.assertEqual(project_api._load_inbox_codec_cache(), {})

        for d in ("ToDelete", "ToClean", "MergeSrc", "MergeDst", "SplitProj"):
            os.makedirs(os.path.join(self.inbox_dir, d), exist_ok=True)
        with open(os.path.join(self.inbox_dir, "SplitProj", "Ep01.mkv"), "wb") as f:
            f.write(b"x")

        with patch("gui.api.project_api.trash.send_to_trash"):
            for url, payload in (
                ("/api/delete-project", {"project": "ToDelete"}),
                ("/api/clean-project", {"project": "ToClean", "explicit_files": []}),
                ("/api/paths/clean", {"inbox_files": [], "output_files": []}),
                ("/api/merge-projects", {"source": "MergeSrc", "target": "MergeDst"}),
                ("/api/split-project-file", {"project": "SplitProj", "file_name": "Ep01.mkv"}),
            ):
                self._assert_invalidates(lambda u=url, p=payload: self.client.post(u, json=p))

        self._assert_invalidates(lambda: processor.execute_streamfab_import({}, []))

        with patch("gui.workers.processor.process_worker"), patch(
            "gui.core.jobs.claim_or_skip_dequeued_job", return_value=(True, False)
        ), patch("gui.core.jobs.get_job", return_value={"id": "j1", "status": "running", "params": {}}), patch("gui.core.jobs.update_job"):
            processor.job_queue.put({"id": "j1", "params": {}})
            processor.job_queue.put(None)
            self._assert_invalidates(processor.job_queue_worker)

        for url, payload in (
            ("/api/profile", {"show_name": "TestShow", "profile": {"show_id": "123"}}),
            ("/api/profiles", {"action": "save", "filename": "TestShow.json", "data": {"show_id": "123"}}),
            ("/api/profiles", {"action": "delete", "filename": "TestShow.json"}),
        ):
            self._assert_invalidates(lambda u=url, p=payload: self.client.post(u, json=p))

        project_api._save_inbox_codec_cache({"old.mkv": {"mtime_ns": 1, "size": 1, "codec": "h264"}})
        new_inbox = os.path.join(self.temp_dir.name, "inbox_v2")
        os.makedirs(new_inbox, exist_ok=True)
        self._assert_invalidates(lambda: self.client.post("/api/settings", json={"inbox_dir": new_inbox}))
        self.assertEqual(project_api._load_inbox_codec_cache(), {})

    def test_e1_ak2c_ignores_temp_neu_mkv_and_symlinks(self):
        for rel, data in (("TempRoot_neu.mkv", b"t"), ("ValidFolder/Episode.S01E01.mkv", b"r"), ("ValidFolder/Episode.S01E01_NEU.MKV", b"u"), ("OnlyTempFolder/Converting_neu.mkv", b"o")):
            self._write_video(rel, data)
        ext_dir = os.path.join(self.temp_dir.name, "external")
        os.makedirs(ext_dir, exist_ok=True)
        ext_video = os.path.join(ext_dir, "External.mkv")
        with open(ext_video, "wb") as f:
            f.write(b"ext")

        os.symlink(ext_video, os.path.join(self.inbox_dir, "SymlinkRoot.mkv"))
        os.symlink(ext_dir, os.path.join(self.inbox_dir, "SymlinkDir"))
        os.symlink(ext_video, os.path.join(self.inbox_dir, "ValidFolder", "SymlinkInside.mkv"))

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc"):
            by_proj = {s["project"]: s for s in project_api.get_inbox_suggestions(phase="full")}

        self.assertEqual(set(by_proj.keys()), {"ValidFolder"})
        self.assertEqual(by_proj["ValidFolder"]["video_count"], 1)
        self.assertEqual(by_proj["ValidFolder"]["video_filenames"], ["Episode.S01E01.mkv"])
        self.assertEqual(by_proj["ValidFolder"]["ignored_sample_count"], 0)
        self.assertEqual(by_proj["ValidFolder"]["ignored_samples"], [])

    def test_e3_ak1c_ignored_sample_count_and_samples_list(self):
        self._write_video("RootMovie.2024.mkv", b"m" * 100)
        self._write_video("ShowSample.S01E01/Show.S01E01.mkv", b"v" * 1000)
        for idx in (6, 2, 4, 1, 5, 3):
            sub = "Sample/" if idx % 2 == 0 else ""
            self._write_video(f"ShowSample.S01E01/{sub}clip_{idx:02d}_sample.mkv", b"s" * 10)

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc"):
            by_proj = {s["project"]: s for s in project_api.get_inbox_suggestions(phase="full")}

        self.assertEqual(by_proj["RootMovie.2024.mkv"]["ignored_sample_count"], 0)
        self.assertEqual(by_proj["RootMovie.2024.mkv"]["ignored_samples"], [])
        self.assertEqual(by_proj["ShowSample.S01E01"]["ignored_sample_count"], 6)
        self.assertEqual(
            by_proj["ShowSample.S01E01"]["ignored_samples"],
            [
                "clip_01_sample.mkv",
                "clip_03_sample.mkv",
                "clip_05_sample.mkv",
                "Sample/clip_02_sample.mkv",
                "Sample/clip_04_sample.mkv",
            ],
        )
        self.assertEqual(by_proj["ShowSample.S01E01"]["single_video_relpath"], "ShowSample.S01E01/Show.S01E01.mkv")



if __name__ == "__main__":
    unittest.main()
