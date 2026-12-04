import os
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from flask import Flask

import gui.core.cleanup as cleanup
import gui.core.jobs as jobs
import gui.core.persistence as persistence
import gui.core.utils as utils
from gui.api.project_api import invalidate_inbox_cache, project_api
from gui.api.system_api import system_api
from gui.core.cleanup import (
    build_cleanup_preview,
    clear_cleanup_caches,
    get_cleanup_suggestion,
    load_sync_ledger,
    record_outbox_target_sync,
    record_retained_inbox_original,
)
from gui.core.helpers import close_job_log, job_queue
from gui.workers.processor import _handle_transfer_task, process_worker


def _write_file(path: str, content: bytes, mtime: float | None = None) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(content)
    if mtime is not None:
        os.utime(path, (mtime, mtime))
    return path


class TestCleanupSuggestLedgerE2(unittest.TestCase):
    def setUp(self):
        clear_cleanup_caches()
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = os.path.realpath(self.temp_dir.name)
        self.data_dir = os.path.join(self.root, "data")
        self.inbox = os.path.join(self.root, "inbox")
        self.outbox = os.path.join(self.root, "outbox")
        self.nas = os.path.join(self.root, "nas")
        for sub in (self.data_dir, self.inbox, self.outbox, os.path.join(self.nas, "Filme"), os.path.join(self.nas, "Serien")):
            os.makedirs(sub, exist_ok=True)

        self._env_patch = patch.dict(
            os.environ,
            {
                "MW_DATA_DIR": self.data_dir,
                "MW_SETTINGS_FILE": os.path.join(self.data_dir, "settings.json"),
                "MW_JOBS_STATE_FILE": os.path.join(self.data_dir, "jobs_state.json"),
            },
        )
        self._env_patch.start()

        self.app = Flask(__name__)
        self.app.register_blueprint(project_api, url_prefix="/api")
        self.app.register_blueprint(system_api, url_prefix="/api")
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

        self._orig_active_jobs = dict(jobs.active_jobs)
        jobs.active_jobs.clear()
        with job_queue.mutex:
            self._orig_queue_items = list(job_queue.queue)
            job_queue.queue.clear()
        self._set_mock_settings(self._base_settings())

    def tearDown(self):
        close_job_log("tv-retry-job-1")
        clear_cleanup_caches()
        jobs.active_jobs.clear()
        jobs.active_jobs.update(self._orig_active_jobs)
        with job_queue.mutex:
            job_queue.queue.clear()
            job_queue.queue.extend(self._orig_queue_items)
        persistence._MOCK_SETTINGS = None
        utils._MOCK_SETTINGS = None
        persistence._cached_settings = None
        persistence._cached_settings_path = None
        self._env_patch.stop()
        self.temp_dir.cleanup()

    def _base_settings(self, *, cloud_enabled=False, extra_cloud=False, **overrides):
        targets = [
            {"id": "nas", "type": "nas", "name": "NAS", "root_path": self.nas, "enabled": True},
            {"id": "pcloud", "type": "pcloud", "name": "pCloud", "rclone_remote": "pcloud:", "enabled": cloud_enabled},
        ]
        if extra_cloud:
            targets.append({"id": "gdrive", "type": "rclone", "name": "GDrive", "rclone_remote": "gdrive:", "enabled": True})
        cfg = {
            "data_dir": self.data_dir,
            "inbox_dir": self.inbox,
            "outbox_dir": self.outbox,
            "nas_root": self.nas,
            "media_server": "emby",
            "storage_targets": targets,
            "sync_categories": [
                {"id": "1", "name": "Filme", "nas_sub": "/Filme", "type": "movie", "targets": {"nas": "/Filme", "pcloud": "pcloud:Filme"}},
                {"id": "2", "name": "Serien", "nas_sub": "/Serien", "type": "series", "targets": {"nas": "/Serien", "pcloud": "pcloud:Serien"}},
            ],
        }
        cfg.update(overrides)
        return cfg

    def _set_mock_settings(self, cfg: dict):
        persistence._MOCK_SETTINGS = cfg
        utils._MOCK_SETTINGS = cfg

    # ------------------------------------------------------------------
    # E2-AK1: Kollisionsfreies Video-Pfad-Ledger auf echten Erfolgspfaden
    # ------------------------------------------------------------------
    def test_ak1_outbox_ledger_additive_disabled_guard_fifo_and_survives_clear_jobs(self):
        cfg = self._base_settings(cloud_enabled=True)
        self._set_mock_settings(cfg)
        movie_dir = os.path.join(self.outbox, "Filme", "Matrix (1999)")
        vid = _write_file(os.path.join(movie_dir, "Matrix (1999).mkv"), b"v1-bytes")

        # 1. Additive recording across targets + survives clear_finished_jobs()
        self.assertEqual(record_outbox_target_sync(movie_dir, "nas", settings=cfg), 1)
        self.assertEqual(record_outbox_target_sync(movie_dir, "pcloud", settings=cfg), 1)
        jobs.active_jobs["done-job"] = {"id": "done-job", "status": "done"}
        jobs.clear_finished_jobs()
        self.assertNotIn("done-job", jobs.active_jobs)

        ledger = load_sync_ledger()
        rel = "Filme/Matrix (1999)/Matrix (1999).mkv"
        self.assertIn(rel, ledger["outbox_transfers"])
        self.assertEqual(ledger["outbox_transfers"][rel]["size_bytes"], len(b"v1-bytes"))
        self.assertIn("nas", ledger["outbox_transfers"][rel]["targets"])
        self.assertIn("pcloud", ledger["outbox_transfers"][rel]["targets"])

        # 2. Size change resets previous target confirmations
        _write_file(vid, b"v2-different-length-bytes")
        record_outbox_target_sync(movie_dir, "nas", settings=cfg)
        entry_after = load_sync_ledger()["outbox_transfers"][rel]
        self.assertEqual(set(entry_after["targets"].keys()), {"nas"})

        # 3. Disabled target is NEVER written even when copy_to_cloud_target returns True
        cfg_disabled = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg_disabled)
        self.assertEqual(record_outbox_target_sync(movie_dir, "pcloud", settings=cfg_disabled), 0)
        with patch("gui.workers.processor.copy_to_cloud_target", return_value=True):
            _handle_transfer_task(
                {
                    "type": "movie_cloud_transfer",
                    "target_id": "pcloud",
                    "file_idx": 0,
                    "dest_movie_dir_outbox": movie_dir,
                    "dest_movies": os.path.join(self.nas, "Filme"),
                    "clean_movie_name": "Matrix (1999)",
                },
                task_id=None,
                target_progresses={"pcloud": [0]},
                target_speeds={"pcloud": [""]},
                progress_lock=threading.Lock(),
                N=1,
                log_message=lambda _m: None,
                update_global_job_progress=lambda: None,
            )
        self.assertNotIn("pcloud", load_sync_ledger()["outbox_transfers"][rel]["targets"])

        # 3b. Missing or empty storage_targets NEVER writes even when nas_root is set
        untracked_dir = os.path.join(self.outbox, "Filme", "NoTargetFilm (2024)")
        _write_file(os.path.join(untracked_dir, "NoTargetFilm (2024).mkv"), b"no-target-bytes")
        cfg_empty_targets = self._base_settings(storage_targets=[])
        cfg_missing_targets = {k: v for k, v in self._base_settings().items() if k != "storage_targets"}
        self.assertEqual(record_outbox_target_sync(untracked_dir, "nas", settings=cfg_empty_targets), 0)
        self.assertEqual(record_outbox_target_sync(untracked_dir, "nas", settings=cfg_missing_targets), 0)
        self.assertEqual(record_outbox_target_sync(untracked_dir, "unknown_target", settings=cfg), 0)
        self.assertNotIn("Filme/NoTargetFilm (2024)/NoTargetFilm (2024).mkv", load_sync_ledger()["outbox_transfers"])

        # 4. Failed transfer (success=False) NEVER writes to ledger
        self._set_mock_settings(cfg)
        with patch("gui.workers.processor.copy_to_cloud_target", return_value=False):
            _handle_transfer_task(
                {
                    "type": "movie_cloud_transfer",
                    "target_id": "pcloud",
                    "file_idx": 0,
                    "dest_movie_dir_outbox": movie_dir,
                    "dest_movies": os.path.join(self.nas, "Filme"),
                    "clean_movie_name": "Matrix (1999)",
                },
                task_id=None,
                target_progresses={"pcloud": [0]},
                target_speeds={"pcloud": [""]},
                progress_lock=threading.Lock(),
                N=1,
                log_message=lambda _m: None,
                update_global_job_progress=lambda: None,
            )
        self.assertNotIn("pcloud", load_sync_ledger()["outbox_transfers"][rel]["targets"])

        # 5. FIFO capping trims oldest entries
        with patch.object(cleanup, "_MAX_OUTBOX_LEDGER_ENTRIES", 2):
            for idx in range(3):
                d = os.path.join(self.outbox, "Filme", f"CapFilm{idx}")
                _write_file(os.path.join(d, f"CapFilm{idx}.mkv"), b"data")
                record_outbox_target_sync(d, "nas", settings=cfg)
        self.assertEqual(len(load_sync_ledger()["outbox_transfers"]), 2)

    def test_ak1_manual_and_pcloud_sync_tools_record_only_outbox_when_retained(self):
        cfg = self._base_settings(cloud_enabled=True)
        self._set_mock_settings(cfg)
        out_dir = os.path.join(self.outbox, "Filme", "ManualFilm (2024)")
        _write_file(os.path.join(out_dir, "ManualFilm (2024).mkv"), b"movie-data")
        in_dir = os.path.join(self.inbox, "InboxOnlyFilm")
        _write_file(os.path.join(in_dir, "InboxOnlyFilm.mkv"), b"inbox-data")

        # tool_manual_sync under outbox_dir with delete_original=False records nas + pcloud
        with (
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", return_value=True),
            patch("gui.workers.processor.copy_to_cloud_target", return_value=True),
        ):
            process_worker({
                "media_type": "tool_manual_sync",
                "project_name": out_dir,
                "category_id": "1",
                "copy_to_nas": True,
                "copy_to_pcloud": True,
                "delete_original": False,
            })
        rel = "Filme/ManualFilm (2024)/ManualFilm (2024).mkv"
        self.assertEqual(set(load_sync_ledger()["outbox_transfers"][rel]["targets"].keys()), {"nas", "pcloud"})

        # tool_pcloud_sync under outbox_dir with delete_original=False records pcloud; inbox_dir is ignored
        out_dir2 = os.path.join(self.outbox, "Filme", "PureCloud (2024)")
        _write_file(os.path.join(out_dir2, "PureCloud (2024).mkv"), b"cloud-data")
        with patch("gui.workers.processor.copy_to_pcloud", return_value=True):
            process_worker({"media_type": "tool_pcloud_sync", "project_name": out_dir2, "destination": "pcloud:Filme", "delete_original": False})
            process_worker({"media_type": "tool_pcloud_sync", "project_name": in_dir, "destination": "pcloud:Filme", "delete_original": False})
        ledger_out = load_sync_ledger()["outbox_transfers"]
        self.assertIn("pcloud", ledger_out["Filme/PureCloud (2024)/PureCloud (2024).mkv"]["targets"])
        self.assertFalse(any("InboxOnlyFilm" in k for k in ledger_out))

    # ------------------------------------------------------------------
    # E2-AK2: Kombinierter NAS-Live- + Cloud-Ledger-Beweis pro Einheit
    # ------------------------------------------------------------------
    def test_ak2_combined_nas_live_and_cloud_ledger_per_season_without_collision(self):
        cfg = self._base_settings(cloud_enabled=True)
        self._set_mock_settings(cfg)
        ts = time.time() - 60

        # Movie synced on NAS + Cloud
        m_rel = "Filme/Inception (2010)/Inception (2010).mkv"
        _write_file(os.path.join(self.outbox, m_rel), b"inception-vid", mtime=ts)
        _write_file(os.path.join(self.nas, m_rel), b"inception-vid", mtime=ts)

        # Series: Season 1 synced on NAS + Cloud; Season 2 synced on NAS only
        s1_rel = "Serien/Dark (2017)/Staffel 1/Dark - S01E01/Dark - S01E01.mkv"
        s2_rel = "Serien/Dark (2017)/Staffel 2/Dark - S02E01/Dark - S02E01.mkv"
        meta_rel = "Serien/Dark (2017)/tvshow.nfo"
        for rel, payload in ((s1_rel, b"ep-s1e1"), (s2_rel, b"ep-s2e1"), (meta_rel, b"<tvshow/>")):
            _write_file(os.path.join(self.outbox, rel), payload, mtime=ts)
            _write_file(os.path.join(self.nas, rel), payload, mtime=ts)

        # Record Cloud sync for Movie and Season 1 ONLY (Season 2 NOT in cloud ledger)
        record_outbox_target_sync(os.path.join(self.outbox, "Filme", "Inception (2010)"), "pcloud", settings=cfg)
        record_outbox_target_sync(os.path.join(self.outbox, "Serien", "Dark (2017)", "Staffel 1"), "pcloud", settings=cfg)

        preview = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        by_id = {p["project_id"]: p for p in preview["outbox_projects"]}

        movie = by_id["outbox:Filme/Inception (2010)"]
        self.assertEqual(movie["status"], "synced")
        self.assertTrue(movie["preselected"])

        series = by_id["outbox:Serien/Dark (2017)"]
        seasons = {s["title"]: s for s in series["seasons"]}
        self.assertEqual(seasons["Staffel 1"]["status"], "synced")
        self.assertTrue(seasons["Staffel 1"]["preselected"])
        self.assertEqual(seasons["Staffel 2"]["status"], "nas_only_cloud_unverified")
        self.assertFalse(seasons["Staffel 2"]["preselected"])
        self.assertFalse(series["show_metadata"]["preselected"])

        # Adding a 2nd enabled cloud target without ledger entry immediately demotes Movie & Season 1
        cfg_two_clouds = self._base_settings(cloud_enabled=True, extra_cloud=True)
        preview2 = build_cleanup_preview(settings=cfg_two_clouds, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        by_id2 = {p["project_id"]: p for p in preview2["outbox_projects"]}
        self.assertEqual(by_id2["outbox:Filme/Inception (2010)"]["status"], "nas_only_cloud_unverified")
        self.assertFalse(by_id2["outbox:Filme/Inception (2010)"]["preselected"])

        # Once Season 2 is also uploaded to pcloud (single cloud target), both seasons AND show_metadata become synced
        record_outbox_target_sync(os.path.join(self.outbox, "Serien", "Dark (2017)", "Staffel 2"), "pcloud", settings=cfg)
        preview3 = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        series3 = {p["project_id"]: p for p in preview3["outbox_projects"]}["outbox:Serien/Dark (2017)"]
        self.assertEqual(series3["status"], "synced")
        self.assertTrue(series3["show_metadata"]["preselected"])

    # ------------------------------------------------------------------
    # E2-AK3: In-place umbenannte Nicht-.mkv-Inbox-Originale & lose Dateien
    # ------------------------------------------------------------------
    def test_ak3_process_worker_records_renamed_mp4_subfolder_and_loose_root_originals(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        # Case A: Subfolder non-.mkv movie (in-place renamed raw.mp4 -> Arrival (2016).mp4, converted to .mkv)
        sub_dir = os.path.join(self.inbox, "ArrivalRaw")
        _write_file(os.path.join(sub_dir, "raw.mp4"), b"orig-mp4-content-sub")

        # Case B: Loose root non-.mkv movie (is_single_file == True)
        _write_file(os.path.join(self.inbox, "loose_raw.avi"), b"orig-avi-content-root")

        def fake_convert(target_filepath, temp_output, final_filepath, **_kwargs):
            # Real execute_video_conversion keeps non-.mkv target_filepath when delete_original=False
            _write_file(final_filepath, b"converted-hevc-mkv")
            return True, os.path.basename(final_filepath)

        def fake_rsync(src, dst, **_kwargs):
            os.makedirs(dst, exist_ok=True)
            for fn in os.listdir(src):
                sp = os.path.join(src, fn)
                if os.path.isfile(sp):
                    with open(sp, "rb") as src_fh:
                        _write_file(os.path.join(dst, fn), src_fh.read(), mtime=os.stat(sp).st_mtime)
            return True

        with (
            patch("gui.core.media.execute_video_conversion", side_effect=fake_convert),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync),
        ):
            process_worker({
                "media_type": "movie",
                "project_name": "ArrivalRaw",
                "movie_name": "Arrival (2016)",
                "convert": True,
                "delete_original": False,
                "copy_to_nas": True,
                "nas_destination_id": "1",
            })
            process_worker({
                "media_type": "movie",
                "project_name": "loose_raw.avi",
                "movie_name": "Dune (2021)",
                "convert": True,
                "delete_original": False,
                "copy_to_nas": True,
                "nas_destination_id": "1",
            })

        ledger_in = load_sync_ledger()["inbox_originals"]
        self.assertIn("ArrivalRaw/Arrival (2016).mp4", ledger_in)
        self.assertIn("Dune (2021).avi", ledger_in)
        self.assertIn("nas", ledger_in["ArrivalRaw/Arrival (2016).mp4"]["nas_target_video_paths"])

        preview = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        in_by_id = {p["project_id"]: p for p in preview["inbox_projects"]}
        self.assertEqual(in_by_id["inbox:ArrivalRaw"]["status"], "synced_inbox_original")
        self.assertEqual(in_by_id["inbox:ArrivalRaw"]["group"], "synced_original")
        self.assertTrue(in_by_id["inbox:ArrivalRaw"]["preselected"])
        self.assertEqual(in_by_id["inbox:Dune (2021).avi"]["status"], "synced_inbox_original")
        self.assertTrue(in_by_id["inbox:Dune (2021).avi"]["preselected"])

        # Guard 1: Adding an unregistered main video in the same folder demotes folder to unprocessed
        extra_vid = _write_file(os.path.join(sub_dir, "extra_unprocessed.mkv"), b"unprocessed-main-video")
        p_extra = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual({p["project_id"]: p for p in p_extra["inbox_projects"]}["inbox:ArrivalRaw"]["status"], "unprocessed")
        os.remove(extra_vid)

        # Guard 2: Enabling Cloud target not in targets_completed demotes back to unprocessed
        cfg_cloud = self._base_settings(cloud_enabled=True)
        p_cloud = build_cleanup_preview(settings=cfg_cloud, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual({p["project_id"]: p for p in p_cloud["inbox_projects"]}["inbox:Dune (2021).avi"]["status"], "unprocessed")

        # Guard 3: Deleting NAS target video demotes back to unprocessed
        nas_dune = os.path.join(self.nas, "Filme", "Dune (2021)", "Dune (2021).mkv")
        os.remove(nas_dune)
        p_missing_nas = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual({p["project_id"]: p for p in p_missing_nas["inbox_projects"]}["inbox:Dune (2021).avi"]["status"], "unprocessed")
        _write_file(nas_dune, b"converted-hevc-mkv")

        # Guard 3b: Modifying size/mtime_ns of inbox original demotes back to unprocessed
        orig_dune = os.path.join(self.inbox, "Dune (2021).avi")
        st_orig = os.stat(orig_dune)
        os.utime(orig_dune, ns=(st_orig.st_atime_ns, st_orig.st_mtime_ns + 5_000_000_000))
        p_mtime = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual({p["project_id"]: p for p in p_mtime["inbox_projects"]}["inbox:Dune (2021).avi"]["status"], "unprocessed")
        os.utime(orig_dune, ns=(st_orig.st_atime_ns, st_orig.st_mtime_ns))

        # Guard 4: POST /api/paths/clean with require_synced=True accepts synced_inbox_original & prunes ledger
        with (
            patch.dict(os.environ, {"MW_RUNTIME": "docker"}),
            patch("gui.core.trash._get_mount_point", return_value=self.root),
            patch("gui.core.cleanup.check_nas_connection_details", return_value={"status": "connected", "has_root": True}),
        ):
            resp = self.client.post(
                "/api/paths/clean",
                json={"inbox_files": ["Dune (2021).avi"], "output_files": [], "require_synced": True},
            )
            self.assertEqual(resp.status_code, 200, resp.get_json())
            self.assertNotIn("Dune (2021).avi", load_sync_ledger()["inbox_originals"])

    def test_ak3_tv_step_retry_records_inbox_original_only_after_all_active_targets_done(self):
        cfg = self._base_settings(cloud_enabled=True)
        self._set_mock_settings(cfg)
        tv_dir = os.path.join(self.inbox, "DarkS01")
        _write_file(os.path.join(tv_dir, "Dark.S01E01.mp4"), b"orig-tv-mp4")

        tid = "tv-retry-job-1"
        jobs.active_jobs[tid] = {
            "id": tid,
            "status": "running",
            "params": {"media_type": "tv", "project_name": "DarkS01"},
            "pipeline": {
                "metadata": {"status": "pending", "progress": 0},
                "convert": {"status": "pending", "progress": 0},
                "nas": {"status": "pending", "progress": 0},
                "pcloud": {"status": "pending", "progress": 0},
            },
            "manifest": {},
            "retry_state": {},
        }

        def fake_convert(target_filepath, temp_output, final_filepath, **_kwargs):
            _write_file(final_filepath, b"converted-tv-mkv")
            return True, os.path.basename(final_filepath)

        def fake_rsync_file(src, dst, **_kwargs):
            with open(src, "rb") as src_fh:
                _write_file(dst, src_fh.read(), mtime=os.stat(src).st_mtime)
            return True

        params = {
            "task_id": tid,
            "media_type": "tv",
            "project_name": "DarkS01",
            "show_name": "Dark (2017)",
            "season": 1,
            "mappings": {"Dark.S01E01.mp4": {"season": 1, "episode": 1}},
            "convert": True,
            "delete_original": False,
            "copy_to_nas": True,
            "copy_to_pcloud": True,
            "nas_destination_id": "2",
        }

        # Run 1: NAS succeeds, Cloud fails -> inbox_originals must NOT be recorded yet
        with (
            patch("gui.core.media.execute_video_conversion", side_effect=fake_convert),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync_file),
            patch("gui.workers.processor.copy_to_cloud_target", return_value=False),
        ):
            process_worker(params)
        self.assertEqual(load_sync_ledger()["inbox_originals"], {})

        # Run 2 (Step-Retry): NAS already done, Cloud now succeeds -> inbox_originals IS recorded
        with (
            patch("gui.core.media.execute_video_conversion", side_effect=fake_convert),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync_file),
            patch("gui.workers.processor.copy_to_cloud_target", return_value=True),
        ):
            process_worker(params)

        jobs.active_jobs.clear()
        ledger_in = load_sync_ledger()["inbox_originals"]
        self.assertIn("DarkS01/Dark (2017) - S01E01.mp4", ledger_in)
        self.assertEqual(set(ledger_in["DarkS01/Dark (2017) - S01E01.mp4"]["targets_completed"]), {"nas", "pcloud"})
        preview = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual({p["project_id"]: p for p in preview["inbox_projects"]}["inbox:DarkS01"]["status"], "synced_inbox_original")

    # ------------------------------------------------------------------
    # E2-AK4: GET /api/cleanup/suggest Cache, Invalidierung & Live-Claims
    # ------------------------------------------------------------------
    def test_ak4_suggest_cache_single_flight_invalidation_and_live_claim_filter(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)
        ts = time.time() - 30
        rel = "Filme/Interstellar (2014)/Interstellar (2014).mkv"
        _write_file(os.path.join(self.outbox, rel), b"interstellar-bytes", mtime=ts)
        _write_file(os.path.join(self.nas, rel), b"interstellar-bytes", mtime=ts)

        scan_calls = 0
        orig_build = cleanup.build_cleanup_preview

        def counting_build(*args, **kwargs):
            nonlocal scan_calls
            scan_calls += 1
            return orig_build(*args, **kwargs)

        with (
            patch("gui.core.cleanup.build_cleanup_preview", side_effect=counting_build),
            patch("gui.core.cleanup.check_nas_connection_details", return_value={"status": "connected", "has_root": True}),
        ):
            # 1. First request populates 15-min cache; second reuses snapshot
            r1 = self.client.get("/api/cleanup/suggest")
            self.assertEqual(r1.status_code, 200)
            d1 = r1.get_json()
            self.assertTrue(d1["suggest"])
            self.assertEqual(d1["project_count"], 1)
            self.assertEqual(d1["reclaimable_bytes"], len(b"interstellar-bytes"))
            self.assertEqual(scan_calls, 1)

            r2 = self.client.get("/api/cleanup/suggest")
            self.assertEqual(r2.get_json()["project_count"], 1)
            self.assertEqual(scan_calls, 1)

            # 2. Live RAM claim filter drops newly started job WITHOUT rescanning disk!
            jobs.active_jobs["live-claim-1"] = {
                "id": "live-claim-1",
                "status": "running",
                "params": {"media_type": "movie", "movie_name": "Interstellar (2014)"},
                "manifest": {
                    "Interstellar.mkv": {
                        "dest_movie_dir_outbox": os.path.join(self.outbox, "Filme", "Interstellar (2014)")
                    }
                },
            }
            r_claimed = self.client.get("/api/cleanup/suggest")
            self.assertEqual(r_claimed.status_code, 200)
            self.assertFalse(r_claimed.get_json()["suggest"])
            self.assertEqual(r_claimed.get_json()["project_count"], 0)
            self.assertEqual(scan_calls, 1, "Live claim filter must operate on cached snapshot in RAM")
            jobs.active_jobs.clear()

            # 3. ?force=1 forces rescan
            r_force = self.client.get("/api/cleanup/suggest?force=1")
            self.assertEqual(r_force.get_json()["project_count"], 1)
            self.assertEqual(scan_calls, 2)

            # 4. invalidate_inbox_cache() centrally invalidates suggest cache
            invalidate_inbox_cache()
            self.client.get("/api/cleanup/suggest")
            self.assertEqual(scan_calls, 3)

            # 5. POST /api/settings invalidates suggest cache
            with patch("gui.core.persistence.update_settings", return_value=True):
                s_resp = self.client.post("/api/settings", json={"show_console": False})
                self.assertEqual(s_resp.status_code, 200)
            self.client.get("/api/cleanup/suggest")
            self.assertEqual(scan_calls, 4)

    def test_ak4_suggest_single_flight_coalesces_concurrent_requests(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)
        entered = threading.Event()
        release = threading.Event()
        calls = 0

        def slow_preview(*_args, **_kwargs):
            nonlocal calls
            calls += 1
            entered.set()
            release.wait(timeout=3.0)
            return {
                "nas_state": "connected",
                "nas_message": "",
                "cloud_targets_active": [],
                "outbox_projects": [],
                "inbox_projects": [],
            }

        results = []

        def worker():
            results.append(get_cleanup_suggestion(settings=cfg))

        with patch("gui.core.cleanup.build_cleanup_preview", side_effect=slow_preview):
            t1 = threading.Thread(target=worker)
            t2 = threading.Thread(target=worker)
            t1.start()
            self.assertTrue(entered.wait(timeout=2.0))
            t2.start()
            time.sleep(0.05)
            release.set()
            t1.join(timeout=3.0)
            t2.join(timeout=3.0)

        self.assertEqual(calls, 1)
        self.assertEqual(len(results), 2)

    def test_ak4_suggest_waiting_request_reloads_settings_after_invalidation(self):
        cfg_old = self._base_settings(cloud_enabled=False)
        cfg_new = self._base_settings(cloud_enabled=True)
        self._set_mock_settings(cfg_old)

        a_entered = threading.Event()
        release_a = threading.Event()
        b_waiting = threading.Event()
        seen_cloud_flags = []

        def fake_preview(*_args, settings=None, **_kwargs):
            active_cloud = [
                t["id"]
                for t in (settings or {}).get("storage_targets", [])
                if t.get("id") != "nas" and t.get("enabled", True) is not False
            ]
            seen_cloud_flags.append(list(active_cloud))
            if len(seen_cloud_flags) == 1:
                a_entered.set()
                release_a.wait(timeout=3.0)
            return {
                "nas_state": "connected",
                "nas_message": "",
                "cloud_targets_active": active_cloud,
                "outbox_projects": [],
                "inbox_projects": [],
            }

        results = {}

        def run_req(name):
            results[name] = get_cleanup_suggestion()

        with patch("gui.core.cleanup.build_cleanup_preview", side_effect=fake_preview):
            t_a = threading.Thread(target=run_req, args=("a",))
            t_a.start()
            self.assertTrue(a_entered.wait(timeout=2.0))

            # Deterministically detect when request B enters the single-flight wait
            inflight_ev = cleanup._suggest_inflight_event
            self.assertIsNotNone(inflight_ev)
            orig_wait = inflight_ev.wait

            def tracked_wait(*args, **kwargs):
                b_waiting.set()
                return orig_wait(*args, **kwargs)

            inflight_ev.wait = tracked_wait
            t_b = threading.Thread(target=run_req, args=("b",))
            t_b.start()
            self.assertTrue(b_waiting.wait(timeout=2.0))

            # Settings change + cache invalidation while A is scanning and B is waiting
            self._set_mock_settings(cfg_new)
            cleanup.invalidate_cleanup_suggest_cache()
            release_a.set()

            t_a.join(timeout=3.0)
            t_b.join(timeout=3.0)

            # Subsequent request must reuse B's fresh cfg_new snapshot, not rescan or see cfg_old
            res_c = get_cleanup_suggestion()

        self.assertEqual(seen_cloud_flags, [[], ["pcloud"]])
        self.assertEqual(results["b"]["cloud_targets_active"], ["pcloud"])
        self.assertEqual(res_c["cloud_targets_active"], ["pcloud"])


if __name__ == "__main__":
    unittest.main()
