import os
import shutil
import tempfile
import unittest
from unittest.mock import patch

import gui.api.project_api as project_api
import gui.core.jobs as jobs
import gui.core.persistence as persistence
from gui.core.helpers import job_queue
from gui.workers import processor


def _touch_sparse(path: str, size_bytes: int):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.truncate(size_bytes)


class TestRoadmap135InboxGroupJobs(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.inbox_dir = os.path.join(self.temp_dir.name, "inbox")
        self.outbox_dir = os.path.join(self.temp_dir.name, "outbox")
        self.nas_dir = os.path.join(self.temp_dir.name, "nas")
        self.trash_dir = os.path.join(self.temp_dir.name, "_trash")
        for d in (self.inbox_dir, self.outbox_dir, self.nas_dir, self.trash_dir):
            os.makedirs(d, exist_ok=True)

        self.settings_file = os.path.join(self.temp_dir.name, "settings.json")
        self.jobs_state_file = os.path.join(self.temp_dir.name, "jobs_state.json")
        self.env_file = os.path.join(self.temp_dir.name, ".env")
        self.action_log_file = os.path.join(self.temp_dir.name, "action_log.json")

        self._env_keys = (
            "MW_SETTINGS_FILE",
            "MW_JOBS_STATE_FILE",
            "MW_ENV_FILE",
            "MW_DATA_DIR",
            "MW_ACTION_LOG_FILE",
            "FLASK_SECRET_KEY",
        )
        self._orig_env = {k: os.environ.get(k) for k in self._env_keys}

        os.environ["MW_SETTINGS_FILE"] = self.settings_file
        os.environ["MW_JOBS_STATE_FILE"] = self.jobs_state_file
        os.environ["MW_ENV_FILE"] = self.env_file
        os.environ["MW_DATA_DIR"] = self.temp_dir.name
        os.environ["MW_ACTION_LOG_FILE"] = self.action_log_file
        os.environ["FLASK_SECRET_KEY"] = "test-secret-key-roadmap-135"

        persistence._cached_settings = None
        persistence._cached_settings_path = None
        persistence._MOCK_SETTINGS = None
        settings = persistence.load_settings()
        settings["inbox_dir"] = self.inbox_dir
        settings["outbox_dir"] = self.outbox_dir
        settings["nas_root"] = self.nas_dir
        for target in settings.get("storage_targets", []):
            if isinstance(target, dict) and target.get("id") == "nas":
                target["root_path"] = self.nas_dir
        persistence.save_settings(settings)

        self._trash_counter = 0

        def _fake_send_to_trash(path, force=False, *args, **kwargs):
            if os.path.exists(path):
                self._trash_counter += 1
                norm_p = os.path.normpath(path)
                dest = os.path.join(self.trash_dir, f"{self._trash_counter}_{os.path.basename(norm_p)}")
                shutil.move(path, dest)
                return True
            return False

        self._patcher_trash = patch("gui.core.trash.send_to_trash", side_effect=_fake_send_to_trash)
        self._patcher_trash.start()
        self.addCleanup(self._patcher_trash.stop)

        self._reset_state()

        from gui.main import app
        app.config["TESTING"] = True
        app.config["SECRET_KEY"] = "test-secret-key-roadmap-135"
        self.client = app.test_client()

    def _reset_state(self):
        with job_queue.mutex:
            job_queue.queue.clear()
            with jobs.active_jobs_lock:
                jobs.active_jobs.clear()
                jobs._jobs_loaded = True
        project_api.invalidate_inbox_cache(clear_codec_cache=True)

    def tearDown(self):
        self._reset_state()
        for key, orig_val in self._orig_env.items():
            if orig_val is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = orig_val
        persistence._cached_settings = None
        persistence._cached_settings_path = None
        persistence._MOCK_SETTINGS = None

    # ------------------------------------------------------------------
    # AK 1: Live-Read-Filter for emptied sample-only source folders
    # ------------------------------------------------------------------
    def test_ak1_live_filter_hides_claimed_sample_only_folders_without_cache_poisoning(self):
        # Emptied sample-only source folders from a running/queued group job
        _touch_sparse(os.path.join(self.inbox_dir, "SCRBS1080.S02E01", "scrbs-sample.mkv"), 50 * 1024 * 1024)
        _touch_sparse(os.path.join(self.inbox_dir, "SCRBS1080.S02E02", "Sample", "scrbs.s02e02.mkv"), 50 * 1024 * 1024)
        # Unclaimed sample-only folder (AK5 invariant: must ALWAYS remain visible)
        _touch_sparse(os.path.join(self.inbox_dir, "UnclaimedSample", "xyz-sample.mkv"), 50 * 1024 * 1024)
        # Folder still containing main video + sample (queued job before Step 0)
        _touch_sparse(os.path.join(self.inbox_dir, "Shogun.S01E01", "Shogun.S01E01.mkv"), 350 * 1024 * 1024)
        _touch_sparse(os.path.join(self.inbox_dir, "Shogun.S01E01", "sample.mkv"), 30 * 1024 * 1024)
        # Hoisted working file in inbox root
        _touch_sparse(os.path.join(self.inbox_dir, "Scrubs 2026 - S02E01 - Pilot.mkv"), 350 * 1024 * 1024)

        with patch("gui.core.media.get_video_codec", return_value="hevc"):
            # 1) Active statuses hide claimed sample-only folders, keep unclaimed & non-empty folders
            for status in ("queued", "running", "pausing", "paused", "cancelling"):
                with jobs.active_jobs_lock:
                    jobs.active_jobs.clear()
                    jobs.active_jobs["grp-1"] = {
                        "id": "grp-1",
                        "type": "tv",
                        "name": "Scrubs 2026",
                        "status": status,
                        "params": {
                            "files": [
                                "SCRBS1080.S02E01/SCRBS1080.S02E01.mkv",
                                "SCRBS1080.S02E02/SCRBS1080.S02E02.mkv",
                            ]
                        },
                        "retry_state": {},
                    }
                    jobs.active_jobs["grp-shogun"] = {
                        "id": "grp-shogun",
                        "type": "tv",
                        "name": "Shogun",
                        "status": "queued",
                        "params": {"files": ["Shogun.S01E01/Shogun.S01E01.mkv", "Shogun.S01E02/Shogun.S01E02.mkv"]},
                        "retry_state": {},
                    }

                res = self.client.get("/api/inbox/analyze")
                self.assertEqual(res.status_code, 200)
                names = {s["project"] for s in res.get_json()["suggestions"]}
                self.assertNotIn("SCRBS1080.S02E01", names, f"Hidden for status={status}")
                self.assertNotIn("SCRBS1080.S02E02", names, f"Hidden for status={status}")
                self.assertIn("UnclaimedSample", names, "AK5: unclaimed sample folder must stay visible")
                self.assertIn("Shogun.S01E01", names, "Folder with main video must stay visible")
                self.assertIn("Scrubs 2026 - S02E01 - Pilot.mkv", names)

            # 2) Transition queued -> cancelled WITHOUT invalidate_inbox_cache():
            #    Since tv_renamed is empty, cache must NOT be poisoned and folders reappear immediately!
            with jobs.active_jobs_lock:
                jobs.active_jobs["grp-1"]["status"] = "cancelled"
                jobs.active_jobs["grp-1"]["retry_state"] = {}

            res_after_cancel = self.client.get("/api/inbox/analyze")
            self.assertEqual(res_after_cancel.status_code, 200)
            names_after_cancel = {s["project"] for s in res_after_cancel.get_json()["suggestions"]}
            self.assertIn("SCRBS1080.S02E01", names_after_cancel, "No cache poisoning after queued->cancelled")
            self.assertIn("SCRBS1080.S02E02", names_after_cancel, "No cache poisoning after queued->cancelled")

            # 3) Failed / cancelled group job with already Step-0-moved tv_renamed keeps emptied source hidden
            for term_status in ("error", "cancelled"):
                with jobs.active_jobs_lock:
                    jobs.active_jobs["grp-1"]["status"] = term_status
                    jobs.active_jobs["grp-1"]["retry_state"] = {
                        "tv_renamed": {
                            "SCRBS1080.S02E01/SCRBS1080.S02E01.mkv": "Scrubs 2026 - S02E01 - Pilot.mkv",
                            "Scrubs 2026 - S02E01 - Pilot.mkv": "Scrubs 2026 - S02E01 - Pilot.mkv",
                        }
                    }

                res_term = self.client.get("/api/inbox/analyze")
                self.assertEqual(res_term.status_code, 200)
                names_term = {s["project"] for s in res_term.get_json()["suggestions"]}
                self.assertNotIn("SCRBS1080.S02E01", names_term, f"Emptied folder stays hidden for {term_status}")
                self.assertIn("SCRBS1080.S02E02", names_term, f"Unrenamed folder stays visible for {term_status}")
                self.assertIn("UnclaimedSample", names_term)

        # 4) Authoritative precedence: cancelled job in active_jobs wins over stale queued copy in job_queue,
        #    while a queue-only queued item without an active_jobs entry is still claimed
        with job_queue.mutex:
            job_queue.queue.clear()
            job_queue.queue.append({
                "id": "grp-cancelled-stale",
                "status": "queued",
                "params": {"files": ["STALE.S01E01/ep1.mkv", "STALE.S01E02/ep2.mkv"]},
            })
            job_queue.queue.append({
                "id": "grp-queue-only",
                "status": "queued",
                "params": {"files": ["QONLY.S01E01/ep1.mkv", "QONLY.S01E02/ep2.mkv"]},
            })
            with jobs.active_jobs_lock:
                jobs.active_jobs["grp-cancelled-stale"] = {
                    "id": "grp-cancelled-stale",
                    "type": "tv",
                    "name": "Stale",
                    "status": "cancelled",
                    "params": {"files": ["STALE.S01E01/ep1.mkv", "STALE.S01E02/ep2.mkv"]},
                    "retry_state": {},
                }

        # 5) Snapshot helper performs zero disk I/O under locks
        with patch("os.path.realpath", side_effect=AssertionError("realpath called under lock")), \
             patch("gui.core.utils.load_settings", side_effect=AssertionError("load_settings called under lock")):
            claimed = jobs.get_claimed_group_source_top_folders_lower()
        self.assertIn("scrbs1080.s02e01", claimed)
        self.assertNotIn("stale.s01e01", claimed, "Authoritative cancelled active_jobs state beats stale queue entry")
        self.assertIn("qonly.s01e01", claimed, "Queue-only entry without active_jobs record is still collected")
        self.assertFalse(job_queue.mutex.locked())
        self.assertFalse(jobs.active_jobs_lock.locked())

    # ------------------------------------------------------------------
    # AK 2a: Step 0 partial rename (try/finally) & fallback rename
    # ------------------------------------------------------------------
    def test_ak2_step0_partial_rename_persists_retry_state_and_invalidates_cache(self):
        ep1 = os.path.join(self.inbox_dir, "SCRBS.S02E01", "ep1.mkv")
        ep2 = os.path.join(self.inbox_dir, "SCRBS.S02E02", "ep2.mkv")
        collision_target = os.path.join(self.inbox_dir, "Scrubs - S02E02.mkv")
        _touch_sparse(ep1, 1024)
        _touch_sparse(ep2, 1024)

        task_id = "step0-partial-test"
        params = {
            "task_id": task_id,
            "media_type": "tv",
            "project_name": "",
            "show_name": "Scrubs",
            "destination": os.path.join(self.nas_dir, "Serien"),
            "files": ["SCRBS.S02E01/ep1.mkv", "SCRBS.S02E02/ep2.mkv"],
            "explicit_renames": [
                {"old": "SCRBS.S02E01/ep1.mkv", "new": "Scrubs - S02E01.mkv"},
                {"old": "SCRBS.S02E02/ep2.mkv", "new": "Scrubs - S02E02.mkv"},
            ],
            "convert": False,
            "copy_to_nas": False,
            "copy_to_pcloud": False,
            "copy_to_local": False,
        }
        jobs.create_job(task_id, "Scrubs", "tv", params, status="running")

        real_rename = os.rename

        def _rename_then_collide(src, dst):
            real_rename(src, dst)
            # Simulate TOCTOU collision appearing after the 1st file was hoisted
            if dst.endswith("Scrubs - S02E01.mkv"):
                _touch_sparse(collision_target, 512)

        with patch("gui.api.project_api.invalidate_inbox_cache") as mock_inv, \
             patch("gui.workers.processor.os.rename", side_effect=_rename_then_collide):
            with self.assertRaises(RuntimeError) as ctx:
                processor.process_worker(params)

        self.assertIn("Kollision", str(ctx.exception))
        job = jobs.get_job(task_id)
        tv_renamed = (job.get("retry_state") or {}).get("tv_renamed") or {}
        self.assertEqual(tv_renamed.get("SCRBS.S02E01/ep1.mkv"), "Scrubs - S02E01.mkv")
        self.assertTrue(os.path.isfile(os.path.join(self.inbox_dir, "Scrubs - S02E01.mkv")))
        self.assertGreaterEqual(mock_inv.call_count, 1)

    def test_ak2_step0_finally_commit_error_does_not_mask_original_exception(self):
        ep1 = os.path.join(self.inbox_dir, "MASK.S01E01", "ep1.mkv")
        ep2 = os.path.join(self.inbox_dir, "MASK.S01E02", "ep2.mkv")
        collision_target = os.path.join(self.inbox_dir, "Mask - S01E02.mkv")
        _touch_sparse(ep1, 1024)
        _touch_sparse(ep2, 1024)

        task_id = "step0-commit-fail-test"
        params = {
            "task_id": task_id,
            "media_type": "tv",
            "project_name": "",
            "show_name": "Mask",
            "destination": os.path.join(self.nas_dir, "Serien"),
            "files": ["MASK.S01E01/ep1.mkv", "MASK.S01E02/ep2.mkv"],
            "explicit_renames": [
                {"old": "MASK.S01E01/ep1.mkv", "new": "Mask - S01E01.mkv"},
                {"old": "MASK.S01E02/ep2.mkv", "new": "Mask - S01E02.mkv"},
            ],
            "convert": False,
            "copy_to_nas": False,
            "copy_to_pcloud": False,
            "copy_to_local": False,
        }
        jobs.create_job(task_id, "Mask", "tv", params, status="running")

        real_rename = os.rename

        def _rename_then_collide(src, dst):
            real_rename(src, dst)
            if dst.endswith("Mask - S01E01.mkv"):
                _touch_sparse(collision_target, 512)

        with patch("gui.api.project_api.invalidate_inbox_cache") as mock_inv, \
             patch("gui.workers.processor.os.rename", side_effect=_rename_then_collide), \
             patch("gui.core.jobs.commit_job_retry_state", side_effect=OSError("disk full")) as mock_commit:
            with self.assertRaises(RuntimeError) as ctx:
                processor.process_worker(params)

        self.assertIn("Kollision", str(ctx.exception))
        self.assertEqual(mock_commit.call_count, 1)
        self.assertGreaterEqual(mock_inv.call_count, 1)

    def test_ak2_fallback_rename_persists_retry_state_and_invalidates_cache(self):
        ep1 = os.path.join(self.inbox_dir, "Show.S01E01", "Show.S01E01.mkv")
        _touch_sparse(ep1, 1024)

        task_id = "fallback-rename-test"
        params = {
            "task_id": task_id,
            "media_type": "tv",
            "project_name": "",
            "show_name": "MyShow",
            "season": 1,
            "destination": os.path.join(self.nas_dir, "Serien"),
            "files": ["Show.S01E01/Show.S01E01.mkv"],
            "mappings": {"Show.S01E01/Show.S01E01.mkv": {"season": 1, "episode": 1, "title": "Pilot"}},
            "convert": False,
            "copy_to_nas": False,
            "copy_to_pcloud": False,
            "copy_to_local": False,
            "generate_nfo": False,
        }
        jobs.create_job(task_id, "MyShow", "tv", params, status="running")

        with patch("gui.api.project_api.invalidate_inbox_cache") as mock_inv, \
             patch("gui.workers.processor.os.rename", wraps=os.rename) as mock_rename:
            processor.process_worker(params)

        self.assertGreaterEqual(mock_rename.call_count, 1)
        self.assertGreaterEqual(mock_inv.call_count, 1)
        job = jobs.get_job(task_id)
        tv_renamed = (job.get("retry_state") or {}).get("tv_renamed") or {}
        self.assertIn("Show.S01E01/Show.S01E01.mkv", tv_renamed)
        self.assertEqual(tv_renamed["Show.S01E01/Show.S01E01.mkv"], "MyShow - S01E01 - Pilot.mkv")

    # ------------------------------------------------------------------
    # AK 2b: /api/queue renamed_files + claims + no non-files[] leak
    # ------------------------------------------------------------------
    def test_ak2_queue_renamed_files_and_claims_with_convert_and_no_folder_leak(self):
        with jobs.active_jobs_lock:
            jobs.active_jobs["grp-run"] = {
                "id": "grp-run",
                "type": "tv",
                "name": "Scrubs 2026",
                "status": "running",
                "timestamp": 100,
                "params": {
                    "project_name": "",
                    "files": ["SCRBS.S02E01/ep1.mp4", "SCRBS.S02E02/ep2.mkv"],
                    "convert": True,
                },
                "retry_state": {
                    "tv_renamed": {
                        "SCRBS.S02E01/ep1.mp4": "Scrubs 2026 - S02E01 - Pilot.mp4",
                        "Scrubs 2026 - S02E01 - Pilot.mp4": "Scrubs 2026 - S02E01 - Pilot.mp4",
                        "SCRBS.S02E02/ep2.mkv": "Scrubs 2026 - S02E02 - Two.mkv",
                    }
                },
            }
            jobs.active_jobs["folder-tv"] = {
                "id": "folder-tv",
                "type": "tv",
                "name": "FolderShow",
                "status": "running",
                "timestamp": 101,
                "params": {
                    "project_name": "FolderShow",
                    "convert": True,
                },
                "retry_state": {
                    "tv_renamed": {
                        "ep1.mkv": "FolderShow - S01E01.mkv",
                    }
                },
            }
            jobs.active_jobs["grp-err"] = {
                "id": "grp-err",
                "type": "tv",
                "name": "FailedShow",
                "status": "error",
                "timestamp": 102,
                "params": {
                    "project_name": "",
                    "files": ["FAIL.S01E01/ep1.avi", "FAIL.S01E02/ep2.avi"],
                    "convert": True,
                },
                "retry_state": {
                    "tv_renamed": {
                        "FAIL.S01E01/ep1.avi": "FailedShow - S01E01.avi",
                    }
                },
            }

        # 1) GET /api/queue exposes renamed_files ONLY for files[] jobs (with .mkv convert target)
        res = self.client.get("/api/queue")
        self.assertEqual(res.status_code, 200)
        by_id = {j["id"]: j for j in res.get_json()["jobs"]}

        self.assertEqual(
            by_id["grp-run"].get("renamed_files"),
            [
                "Scrubs 2026 - S02E01 - Pilot.mp4",
                "Scrubs 2026 - S02E01 - Pilot.mkv",
                "Scrubs 2026 - S02E02 - Two.mkv",
            ],
        )
        self.assertNotIn("renamed_files", by_id["folder-tv"], "Normal folder TV job must not leak renamed_files")
        self.assertEqual(
            by_id["grp-err"].get("renamed_files"),
            ["FailedShow - S01E01.avi", "FailedShow - S01E01.mkv"],
        )

        # 2) Direct helper check: non-files[] returns []
        self.assertEqual(
            jobs.extract_group_job_renamed_root_files(
                {"project_name": "FolderShow", "convert": True},
                {"tv_renamed": {"ep1.mkv": "FolderShow - S01E01.mkv"}},
            ),
            [],
        )

        # 3) get_claimed_inbox_top_folders protects renamed root files of active group job (no folder-tv leak)
        claimed_top = jobs.get_claimed_inbox_top_folders()
        self.assertIn("Scrubs 2026 - S02E01 - Pilot.mp4", claimed_top)
        self.assertIn("Scrubs 2026 - S02E01 - Pilot.mkv", claimed_top)
        self.assertIn("Scrubs 2026 - S02E02 - Two.mkv", claimed_top)
        self.assertNotIn("FolderShow - S01E01.mkv", claimed_top)

        # 4) get_claimed_cleanup_scopes & get_failed_cleanup_scopes protect renamed root files
        active_scopes = jobs.get_claimed_cleanup_scopes(self.inbox_dir, self.outbox_dir)
        self.assertIn("scrubs 2026 - s02e01 - pilot.mp4", active_scopes["inbox_top_names_lower"])
        self.assertIn("scrubs 2026 - s02e01 - pilot.mkv", active_scopes["inbox_top_names_lower"])
        self.assertIn("scrubs 2026 - s02e02 - two.mkv", active_scopes["inbox_top_names_lower"])
        self.assertNotIn("foldershow - s01e01.mkv", active_scopes["inbox_top_names_lower"])

        failed_scopes = jobs.get_failed_cleanup_scopes(self.inbox_dir, self.outbox_dir)
        self.assertIn("failedshow - s01e01.avi", failed_scopes["inbox_top_names_lower"])
        self.assertIn("failedshow - s01e01.mkv", failed_scopes["inbox_top_names_lower"])


if __name__ == "__main__":
    unittest.main()
