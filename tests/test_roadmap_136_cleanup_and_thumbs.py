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
import gui.workers.processor as processor
from gui.api.project_api import project_api
from gui.core.cleanup import (
    build_cleanup_preview,
    clear_cleanup_caches,
    is_inbox_rel_claimed,
    load_sync_ledger,
    record_outbox_target_sync,
    record_retained_inbox_original,
)
from gui.core.helpers import close_job_log, job_queue
from gui.core.jobs import JobCancelledError
from gui.workers.processor import (
    _apply_episode_thumb_or_fallback,
    _handle_transfer_task,
    _patch_nfo_tags_safe,
    job_queue_worker,
    process_worker,
)


def _write_file(path: str, content: bytes, mtime: float | None = None) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(content)
    if mtime is not None:
        os.utime(path, (mtime, mtime))
    return path


class TestRoadmap136CleanupAndThumbs(unittest.TestCase):
    def setUp(self):
        clear_cleanup_caches()
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = os.path.realpath(self.temp_dir.name)
        self.data_dir = os.path.join(self.root, "data")
        self.inbox = os.path.join(self.root, "inbox")
        self.outbox = os.path.join(self.root, "outbox")
        self.nas = os.path.join(self.root, "nas")
        for sub in (
            self.data_dir,
            self.inbox,
            self.outbox,
            os.path.join(self.nas, "Filme"),
            os.path.join(self.nas, "Serien"),
        ):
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
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

        self._orig_active_jobs = dict(jobs.active_jobs)
        jobs.active_jobs.clear()
        with job_queue.mutex:
            self._orig_queue_items = list(job_queue.queue)
            job_queue.queue.clear()
        self._created_job_ids: list[str] = []
        self._set_mock_settings(self._base_settings())

    def tearDown(self):
        for tid in self._created_job_ids:
            close_job_log(tid)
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

    def _base_settings(self, *, cloud_enabled=False, media_server="emby", **overrides):
        targets = [
            {"id": "nas", "type": "nas", "name": "NAS", "root_path": self.nas, "enabled": True},
            {"id": "pcloud", "type": "pcloud", "name": "pCloud", "rclone_remote": "pcloud:", "enabled": cloud_enabled},
        ]
        cfg = {
            "data_dir": self.data_dir,
            "inbox_dir": self.inbox,
            "outbox_dir": self.outbox,
            "nas_root": self.nas,
            "media_server": media_server,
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

    def _register_job(self, tid: str, *, status="running", params=None, pipeline=None, manifest=None, retry_state=None):
        self._created_job_ids.append(tid)
        jobs.active_jobs[tid] = {
            "id": tid,
            "status": status,
            "params": params or {},
            "pipeline": pipeline or {},
            "manifest": manifest or {},
            "retry_state": retry_state or {},
        }
        return tid

    # ------------------------------------------------------------------
    # AK 1: NameError-Fixes, Episoden-Thumb-Mitnahme, Retry & Bereinigung
    # ------------------------------------------------------------------
    def test_ak1_nameerror_fixes_thumb_patch_and_queue_worker(self):
        # 1a. _apply_episode_thumb_or_fallback with task_id in override AND fallback mode
        tid = self._register_job("r136-thumb-unit", params={"media_type": "tv"})
        cur_dir = os.path.join(self.inbox, "unit_ep")
        out_dir = os.path.join(self.outbox, "Serien", "Scrubs (2026)", "Staffel 2", "Scrubs (2026) - S02E01 - Pilot")
        vid = _write_file(os.path.join(cur_dir, "Scrubs (2026) - S02E01 - Pilot.mkv"), b"vid")
        os.makedirs(out_dir, exist_ok=True)
        tv_thumb_map = {}
        tv_thumb_override_map = {}
        protected = set()
        logs = []

        def fake_save(mode, payload, folder, base, role, label=""):
            return _write_file(os.path.join(folder, f"{base}.webp"), b"RIFFwebp")

        with patch("gui.mw_metadata._save_series_artwork_item", side_effect=fake_save):
            bn, saved, gen, ovr = _apply_episode_thumb_or_fallback(
                "ep1.mkv",
                "Scrubs (2026) - S02E01 - Pilot.mkv",
                vid,
                cur_dir,
                out_dir,
                os.path.join(self.nas, "Serien"),
                "Scrubs (2026)",
                2,
                "Scrubs (2026) - S02E01 - Pilot",
                "Scrubs (2026) - S02E01 - Pilot-thumb.jpg",
                os.path.join(cur_dir, "Scrubs (2026) - S02E01 - Pilot-thumb.jpg"),
                {"ep1.mkv": {"mode": "url", "url": "https://example.invalid/thumb.webp"}},
                {},
                {},
                tv_thumb_map,
                protected,
                tid,
                logs.append,
                tv_thumb_override_map=tv_thumb_override_map,
            )

        self.assertEqual(bn, "Scrubs (2026) - S02E01 - Pilot-thumb.webp")
        self.assertTrue(gen)
        self.assertTrue(ovr)
        self.assertEqual(tv_thumb_map["ep1.mkv"], bn)
        self.assertEqual(tv_thumb_override_map["ep1.mkv"], bn)
        rs = jobs.active_jobs[tid]["retry_state"]
        self.assertEqual(rs["tv_thumb_generated"]["ep1.mkv"], bn)
        self.assertEqual(rs["tv_thumb_override"]["ep1.mkv"], bn)

        # Video scene fallback with task_id
        cur_fb = os.path.join(self.inbox, "unit_fb")
        vid_fb = _write_file(os.path.join(cur_fb, "Show - S01E02.mkv"), b"vid2")
        tv_thumb_map_fb = {}
        protected_fb = set()

        def fake_extract(_vsrc, _idx, _dur, td, **_kw):
            fp = _write_file(os.path.join(td, "scene.jpg"), b"\xff\xd8\xffscene")
            return [{"path": fp}]

        with (
            patch("gui.core.media.probe_video_streams_for_artwork", return_value={"video_stream_index": 0, "duration": 60}),
            patch("gui.core.media.extract_video_scene_frames", side_effect=fake_extract),
        ):
            bn2, saved2, gen2, ovr2 = _apply_episode_thumb_or_fallback(
                "ep2.mkv",
                "Show - S01E02.mkv",
                vid_fb,
                cur_fb,
                os.path.join(self.outbox, "Serien", "Show", "Staffel 1", "Show - S01E02"),
                os.path.join(self.nas, "Serien"),
                "Show",
                1,
                "Show - S01E02",
                "Show - S01E02-thumb.jpg",
                os.path.join(cur_fb, "Show - S01E02-thumb.jpg"),
                None,
                {},
                {},
                tv_thumb_map_fb,
                protected_fb,
                tid,
                logs.append,
            )

        self.assertEqual(bn2, "Show - S01E02-thumb.jpg")
        self.assertTrue(os.path.isfile(saved2))
        self.assertTrue(gen2)
        self.assertFalse(ovr2)
        self.assertEqual(jobs.active_jobs[tid]["retry_state"]["tv_thumb_generated"]["ep2.mkv"], bn2)

        # 1b. _patch_nfo_tags_safe catches/reraises JobCancelledError without NameError
        nfo_p = _write_file(os.path.join(self.root, "tagtest.nfo"), b"<tvshow><title>T</title></tvshow>")
        with patch("gui.core.nfo_mutation.patch_nfo_fields", side_effect=JobCancelledError("cancelled")):
            with self.assertRaises(JobCancelledError):
                _patch_nfo_tags_safe(nfo_p, fallback_tags=["Kids"], log_fn=logs.append)

        # 1c. job_queue_worker uses module-level copy.deepcopy when get_job returns None
        called_params = []
        job_queue.put({"id": "r136-copy-job", "params": {"nested": {"a": 1}}})
        job_queue.put(None)
        with (
            patch("gui.core.jobs.claim_or_skip_dequeued_job", return_value=(True, False)),
            patch("gui.core.jobs.get_job", return_value=None),
            patch("gui.core.jobs.is_job_cancelled", return_value=False),
            patch("gui.core.jobs.update_job"),
            patch("gui.workers.processor.process_worker", side_effect=lambda p: called_params.append(p)),
        ):
            job_queue_worker()
        self.assertEqual(len(called_params), 1)
        self.assertEqual(called_params[0]["task_id"], "r136-copy-job")
        self.assertEqual(called_params[0]["nested"], {"a": 1})

    def test_ak1_group_job_transfers_override_and_fallback_thumbs_and_cleans_competing(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)
        tid = self._register_job("r136-group-thumbs")

        # 3 loose episodes in inbox for a files[] TV group job
        ep1 = "Scrubs.S02E01.mkv"
        ep2 = "Scrubs.S02E02.mkv"
        ep3 = "Scrubs.S02E03.mkv"
        for ep in (ep1, ep2, ep3):
            _write_file(os.path.join(self.inbox, ep), f"video-{ep}".encode())

        t1 = "Scrubs (2026) - S02E01 - Ep1"
        t2 = "Scrubs (2026) - S02E02 - Ep2"
        t3 = "Scrubs (2026) - S02E03 - Ep3"

        # Pre-existing competing .jpg for Ep1 in Outbox AND NAS (must be cleaned on explicit override)
        out_ep1 = os.path.join(self.outbox, "Serien", "Scrubs (2026)", "Staffel 2", t1)
        nas_ep1 = os.path.join(self.nas, "Serien", "Scrubs (2026)", "Staffel 2", t1)
        old_out_ep1_jpg = _write_file(os.path.join(out_ep1, f"{t1}-thumb.jpg"), b"old-outbox-jpg")
        old_nas_ep1_jpg = _write_file(os.path.join(nas_ep1, f"{t1}-thumb.jpg"), b"old-nas-jpg")

        # Pre-existing .webp for Ep3 in Outbox AND NAS (must be PROTECTED in auto mode)
        out_ep3 = os.path.join(self.outbox, "Serien", "Scrubs (2026)", "Staffel 2", t3)
        nas_ep3 = os.path.join(self.nas, "Serien", "Scrubs (2026)", "Staffel 2", t3)
        kept_out_ep3_webp = _write_file(os.path.join(out_ep3, f"{t3}-thumb.webp"), b"existing-auto-webp")
        kept_nas_ep3_webp = _write_file(os.path.join(nas_ep3, f"{t3}-thumb.webp"), b"existing-auto-webp")

        trashed_paths = []

        def fake_trash(path, force=False):
            trashed_paths.append((os.path.realpath(path), force))
            if os.path.exists(path):
                os.remove(path)

        def fake_gen_ep_nfo(provider, show_id, s, e, folder, clean_title, **_kw):
            _write_file(os.path.join(folder, f"{clean_title}.nfo"), b"<episodedetails/>")
            if e in (1, 3):
                _write_file(os.path.join(folder, f"{clean_title}-thumb.jpg"), b"provider-jpg")
                return {"nfo": True, "thumb": True}
            return {"nfo": True, "thumb": False}

        def fake_save_art(mode, payload, folder, base, role, label=""):
            old_jpg = os.path.join(folder, f"{base}.jpg")
            if os.path.exists(old_jpg):
                os.remove(old_jpg)
            return _write_file(os.path.join(folder, f"{base}.webp"), b"override-webp-bytes")

        def fake_extract(_vsrc, _idx, _dur, td, **_kw):
            fp = _write_file(os.path.join(td, "scene.jpg"), b"scene-fallback-jpg")
            return [{"path": fp}]

        def fake_rsync(src, dst, **_kw):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(src, "rb") as rf:
                _write_file(dst, rf.read())
            return True

        with (
            patch("gui.mw_metadata.generate_tvshow_nfo", side_effect=lambda _p, _id, d, **_kw: _write_file(os.path.join(d, "tvshow.nfo"), b"<tvshow/>") and {"nfo": True}),
            patch("gui.mw_metadata.fetch_tmdb_tv", return_value={"1": {"title": "Ep1"}, "2": {"title": "Ep2"}, "3": {"title": "Ep3"}}),
            patch("gui.mw_metadata.generate_episode_nfo", side_effect=fake_gen_ep_nfo),
            patch("gui.mw_metadata._save_series_artwork_item", side_effect=fake_save_art),
            patch("gui.mw_metadata.apply_series_auto_artwork_fallback", return_value={}),
            patch("gui.mw_metadata.apply_season_poster_overrides", return_value={}),
            patch("gui.core.media.probe_video_streams_for_artwork", return_value={"video_stream_index": 0, "duration": 60}),
            patch("gui.core.media.extract_video_scene_frames", side_effect=fake_extract),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync),
            patch("gui.workers.processor.trash.send_to_trash", side_effect=fake_trash),
        ):
            process_worker({
                "task_id": tid,
                "media_type": "tv",
                "project_name": self.inbox,
                "files": [ep1, ep2, ep3],
                "show_name": "Scrubs (2026)",
                "provider": "tmdb_tv",
                "show_id": "999",
                "season": 2,
                "mappings": {
                    ep1: {"season": 2, "episode": 1, "title": "Ep1"},
                    ep2: {"season": 2, "episode": 2, "title": "Ep2"},
                    ep3: {"season": 2, "episode": 3, "title": "Ep3"},
                },
                "episode_artwork_overrides": {
                    ep1: {"mode": "url", "url": "https://example.invalid/ep1.webp"},
                },
                "convert": False,
                "copy_to_nas": True,
                "destination": os.path.join(self.nas, "Serien"),
            })

        # Zero *-thumb.* remnants in inbox
        leftover_thumbs = [f for f in os.listdir(self.inbox) if "-thumb." in f.lower()]
        self.assertEqual(leftover_thumbs, [])

        # Ep1: override .webp present in Outbox & NAS; old .jpg removed in Outbox & trashed on NAS with force=False
        self.assertTrue(os.path.isfile(os.path.join(out_ep1, f"{t1}-thumb.webp")))
        self.assertTrue(os.path.isfile(os.path.join(nas_ep1, f"{t1}-thumb.webp")))
        self.assertFalse(os.path.exists(old_out_ep1_jpg))
        self.assertFalse(os.path.exists(old_nas_ep1_jpg))
        self.assertIn((os.path.realpath(old_nas_ep1_jpg), False), trashed_paths)

        # Ep2: video fallback .jpg present in Outbox & NAS
        out_ep2 = os.path.join(self.outbox, "Serien", "Scrubs (2026)", "Staffel 2", t2)
        nas_ep2 = os.path.join(self.nas, "Serien", "Scrubs (2026)", "Staffel 2", t2)
        self.assertTrue(os.path.isfile(os.path.join(out_ep2, f"{t2}-thumb.jpg")))
        self.assertTrue(os.path.isfile(os.path.join(nas_ep2, f"{t2}-thumb.jpg")))

        # Ep3 (auto mode): existing .webp in Outbox & NAS preserved; no competing .jpg added
        self.assertTrue(os.path.isfile(kept_out_ep3_webp))
        self.assertTrue(os.path.isfile(kept_nas_ep3_webp))
        self.assertFalse(os.path.exists(os.path.join(out_ep3, f"{t3}-thumb.jpg")))
        self.assertFalse(os.path.exists(os.path.join(nas_ep3, f"{t3}-thumb.jpg")))

    def test_ak1_step_retry_before_and_after_outbox_move_preserves_override_thumb(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        t1 = "Scrubs (2026) - S02E01 - Ep1"
        ep1 = f"{t1}.mkv"
        out_ep1 = os.path.join(self.outbox, "Serien", "Scrubs (2026)", "Staffel 2", t1)
        nas_ep1 = os.path.join(self.nas, "Serien", "Scrubs (2026)", "Staffel 2", t1)

        # --- Case A: Step-Retry BEFORE Outbox move (override .webp already in inbox, staged entry expired) ---
        _write_file(os.path.join(self.inbox, ep1), b"video-ep1")
        _write_file(os.path.join(self.inbox, f"{t1}-thumb.webp"), b"persisted-override-webp")
        nas_old_jpg = _write_file(os.path.join(nas_ep1, f"{t1}-thumb.jpg"), b"stale-nas-jpg")
        tid_pre = self._register_job(
            "r136-retry-pre-move",
            retry_state={
                "tv_thumb_generated": {ep1: f"{t1}-thumb.webp"},
                "tv_thumb_override": {ep1: f"{t1}-thumb.webp"},
            },
        )
        trashed_pre = []

        def fake_trash_pre(p, force=False):
            trashed_pre.append((os.path.realpath(p), force))
            if os.path.exists(p):
                os.remove(p)

        def fake_gen_ep_nfo_creates_jpg(_p, _sid, _s, _e, folder, clean_title, **_kw):
            _write_file(os.path.join(folder, f"{clean_title}.nfo"), b"<episodedetails/>")
            _write_file(os.path.join(folder, f"{clean_title}-thumb.jpg"), b"unwanted-provider-jpg")
            return {"nfo": True, "thumb": True}

        def fake_rsync(src, dst, **_kw):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(src, "rb") as rf:
                _write_file(dst, rf.read())
            return True

        with (
            patch("gui.mw_metadata.generate_tvshow_nfo", side_effect=lambda _p, _id, d, **_kw: _write_file(os.path.join(d, "tvshow.nfo"), b"<tvshow/>") and {"nfo": True}),
            patch("gui.mw_metadata.fetch_tmdb_tv", return_value={"1": {"title": "Ep1"}}),
            patch("gui.mw_metadata.generate_episode_nfo", side_effect=fake_gen_ep_nfo_creates_jpg),
            patch("gui.mw_metadata._save_series_artwork_item", side_effect=AssertionError("Staged fehlt darf nicht ausgelöst werden")),
            patch("gui.mw_metadata.apply_series_auto_artwork_fallback", return_value={}),
            patch("gui.mw_metadata.apply_season_poster_overrides", return_value={}),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync),
            patch("gui.workers.processor.trash.send_to_trash", side_effect=fake_trash_pre),
        ):
            process_worker({
                "task_id": tid_pre,
                "media_type": "tv",
                "project_name": self.inbox,
                "files": [ep1],
                "show_name": "Scrubs (2026)",
                "provider": "tmdb_tv",
                "show_id": "999",
                "season": 2,
                "mappings": {ep1: {"season": 2, "episode": 1, "title": "Ep1"}},
                "episode_artwork_overrides": {ep1: {"mode": "staged", "token": "expired-token"}},
                "convert": False,
                "copy_to_nas": True,
                "destination": os.path.join(self.nas, "Serien"),
            })

        self.assertTrue(os.path.isfile(os.path.join(out_ep1, f"{t1}-thumb.webp")))
        self.assertFalse(os.path.exists(os.path.join(out_ep1, f"{t1}-thumb.jpg")))
        self.assertTrue(os.path.isfile(os.path.join(nas_ep1, f"{t1}-thumb.webp")))
        self.assertIn((os.path.realpath(nas_old_jpg), False), trashed_pre)
        self.assertEqual([f for f in os.listdir(self.inbox) if "-thumb." in f.lower()], [])

        # --- Case B: Step-Retry AFTER Outbox move (NAS step retry) ---
        retry_post_dir = os.path.join(self.inbox, "ScrubsRetryPost")
        os.makedirs(retry_post_dir, exist_ok=True)
        nas_old_jpg_2 = _write_file(os.path.join(nas_ep1, f"{t1}-thumb.jpg"), b"stale-nas-jpg-2")
        os.remove(os.path.join(nas_ep1, f"{t1}-thumb.webp"))
        tid_post = self._register_job(
            "r136-retry-post-move",
            pipeline={"metadata": {"status": "done"}, "convert": {"status": "done"}, "nas": {"status": "pending"}},
            manifest={ep1: {"target_filename": ep1, "dest_dir_outbox": out_ep1, "clean_title": t1, "season": 2, "episode": 1}},
            retry_state={
                "tv_thumb_generated": {ep1: f"{t1}-thumb.webp"},
                "tv_thumb_override": {ep1: f"{t1}-thumb.webp"},
            },
        )
        trashed_post = []

        def fake_trash_post(p, force=False):
            trashed_post.append((os.path.realpath(p), force))
            if os.path.exists(p):
                os.remove(p)

        with (
            patch("gui.mw_metadata.fetch_tmdb_tv", return_value={"1": {"title": "Ep1"}}),
            patch("gui.mw_metadata.apply_series_auto_artwork_fallback", return_value={}),
            patch("gui.mw_metadata.apply_season_poster_overrides", return_value={}),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync),
            patch("gui.workers.processor.trash.send_to_trash", side_effect=fake_trash_post),
        ):
            process_worker({
                "task_id": tid_post,
                "media_type": "tv",
                "project_name": "ScrubsRetryPost",
                "show_name": "Scrubs (2026)",
                "provider": "tmdb_tv",
                "show_id": "999",
                "season": 2,
                "mappings": {ep1: {"season": 2, "episode": 1, "title": "Ep1"}},
                "episode_artwork_overrides": {ep1: {"mode": "staged", "token": "expired-token"}},
                "convert": False,
                "copy_to_nas": True,
                "destination": os.path.join(self.nas, "Serien"),
            })

        self.assertTrue(os.path.isfile(os.path.join(nas_ep1, f"{t1}-thumb.webp")))
        self.assertFalse(os.path.exists(nas_old_jpg_2))
        self.assertIn((os.path.realpath(nas_old_jpg_2), False), trashed_post)

    # ------------------------------------------------------------------
    # AK 2: Keine Staging-.nfo.bak* + NAS-.nfo.bak* erhalten + Cleanup-Deckung
    # ------------------------------------------------------------------
    def test_ak2_staging_tvshow_patches_create_no_bak_while_nas_patches_keep_bak(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        # Pre-existing tvshow.nfo in Outbox AND NAS to trigger existing-NFO patch branches
        show_out = os.path.join(self.outbox, "Serien", "Dark (2017)")
        show_nas = os.path.join(self.nas, "Serien", "Dark (2017)")
        base_xml = b"<tvshow><title>Dark</title><plot>Old</plot></tvshow>"
        _write_file(os.path.join(show_out, "tvshow.nfo"), base_xml)
        _write_file(os.path.join(show_nas, "tvshow.nfo"), base_xml)

        # Run 1: files[] mode (use_outbox_for_show_meta=True)
        ep_a = "Dark.S01E01.mkv"
        _write_file(os.path.join(self.inbox, ep_a), b"vid-a")

        # Run 2: subfolder mode (use_outbox_for_show_meta=False)
        sub_b = os.path.join(self.inbox, "DarkSub")
        _write_file(os.path.join(sub_b, "Dark.S01E02.mkv"), b"vid-b")

        def fake_gen_tvshow(_p, _id, folder, **_kw):
            _write_file(os.path.join(folder, "tvshow.nfo"), base_xml)
            return {"nfo": True}

        def fake_rsync(src, dst, **_kw):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(src, "rb") as rf:
                _write_file(dst, rf.read())
            return True

        show_overrides = {
            "collections": ["Sci-Fi"],
            "tags": ["Favoriten"],
            "plot": "Updated Plot",
            "dirty_fields": ["plot"],
        }

        with (
            patch("gui.mw_metadata.generate_tvshow_nfo", side_effect=fake_gen_tvshow),
            patch("gui.mw_metadata.fetch_tmdb_tv", return_value={"1": {"title": "E1"}, "2": {"title": "E2"}}),
            patch("gui.mw_metadata.generate_episode_nfo", return_value={"nfo": False}),
            patch("gui.mw_metadata.apply_series_auto_artwork_fallback", return_value={}),
            patch("gui.mw_metadata.apply_season_poster_overrides", return_value={}),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync),
        ):
            process_worker({
                "media_type": "tv",
                "project_name": self.inbox,
                "files": [ep_a],
                "show_name": "Dark (2017)",
                "provider": "tmdb_tv",
                "show_id": "70523",
                "season": 1,
                "mappings": {ep_a: {"season": 1, "episode": 1}},
                "nfo_overrides": {"show": show_overrides},
                "tags": ["Abend"],
                "convert": False,
                "copy_to_nas": True,
                "destination": os.path.join(self.nas, "Serien"),
            })
            process_worker({
                "media_type": "tv",
                "project_name": "DarkSub",
                "show_name": "Dark (2017)",
                "provider": "tmdb_tv",
                "show_id": "70523",
                "season": 1,
                "mappings": {"Dark.S01E02.mkv": {"season": 1, "episode": 2}},
                "nfo_overrides": {"show": show_overrides},
                "tags": ["Abend"],
                "convert": False,
                "copy_to_nas": True,
                "destination": os.path.join(self.nas, "Serien"),
            })

        # Zero .nfo.bak* in Inbox or Outbox
        out_baks = [f for f in os.listdir(show_out) if ".nfo.bak" in f.lower()]
        in_baks = [
            f for _r, _d, fs in os.walk(self.inbox) for f in fs if ".nfo.bak" in f.lower()
        ]
        self.assertEqual(out_baks, [])
        self.assertEqual(in_baks, [])

        # NAS target MUST still create tvshow.nfo.bak.* backup on patch
        nas_baks = [f for f in os.listdir(show_nas) if f.startswith("tvshow.nfo.bak")]
        self.assertTrue(len(nas_baks) >= 1, f"Expected NAS backup in {os.listdir(show_nas)}")

    def test_ak2_cleanup_nfo_bak_sibling_coverage_case_sensitive_and_fail_closed(self):
        cfg = self._base_settings(cloud_enabled=False)
        ts = time.time() - 60

        # Series show_metadata with .nfo.bak variants
        s_out = os.path.join(self.outbox, "Serien", "BakShow")
        s_nas = os.path.join(self.nas, "Serien", "BakShow")
        _write_file(os.path.join(s_out, "tvshow.nfo"), b"<tvshow/>", ts)
        _write_file(os.path.join(s_out, "tvshow.nfo.bak"), b"<tvshow/>", ts)
        _write_file(os.path.join(s_out, "tvshow.nfo.bak.20270101_120000"), b"<tvshow/>", ts)
        _write_file(os.path.join(s_out, "tvshow.nfo.bak.20270101_120000_1"), b"<tvshow/>", ts)
        _write_file(os.path.join(s_nas, "tvshow.nfo"), b"<tvshow/>", ts)

        # Movie with .nfo.bak.<ts>
        m_out = os.path.join(self.outbox, "Filme", "Matrix (1999)")
        m_nas = os.path.join(self.nas, "Filme", "Matrix (1999)")
        _write_file(os.path.join(m_out, "Matrix (1999).mkv"), b"movie-vid", ts)
        _write_file(os.path.join(m_out, "Matrix (1999).nfo"), b"<movie/>", ts)
        _write_file(os.path.join(m_out, "Matrix (1999).nfo.bak.20270101_120000"), b"<movie/>", ts)
        _write_file(os.path.join(m_nas, "Matrix (1999).mkv"), b"movie-vid", ts)
        _write_file(os.path.join(m_nas, "Matrix (1999).nfo"), b"<movie/>", ts)

        # Preview: both Series show_metadata & Movie are synced, and .bak files remain listed
        p1 = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        by_id = {p["project_id"]: p for p in p1["outbox_projects"]}
        s_meta = by_id["outbox:Serien/BakShow"]["show_metadata"]
        self.assertEqual(s_meta["status"], "synced")
        self.assertTrue(s_meta["preselected"])
        self.assertIn("tvshow.nfo.bak.20270101_120000", [f["display_name"] for f in s_meta["files"]])
        m_proj = by_id["outbox:Filme/Matrix (1999)"]
        self.assertEqual(m_proj["status"], "synced")
        self.assertTrue(m_proj["preselected"])
        self.assertIn("Matrix (1999).nfo.bak.20270101_120000", [f["display_name"] for f in m_proj["files"]])

        # Fail-closed 1: wrong case on NAS (TVSHOW.NFO vs tvshow.nfo) -> local_only
        os.remove(os.path.join(s_nas, "tvshow.nfo"))
        _write_file(os.path.join(s_nas, "TVSHOW.NFO"), b"<tvshow/>", ts)
        # Keep only .bak in outbox so only sibling check decides
        os.remove(os.path.join(s_out, "tvshow.nfo"))
        p_case = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual(
            {p["project_id"]: p for p in p_case["outbox_projects"]}["outbox:Serien/BakShow"]["show_metadata"]["status"],
            "local_only",
        )
        os.remove(os.path.join(s_nas, "TVSHOW.NFO"))

        # Fail-closed 2: missing basis NFO -> local_only
        p_miss = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual(
            {p["project_id"]: p for p in p_miss["outbox_projects"]}["outbox:Serien/BakShow"]["show_metadata"]["status"],
            "local_only",
        )

        # Fail-closed 3: 0-byte basis NFO -> incomplete
        _write_file(os.path.join(s_nas, "tvshow.nfo"), b"", ts)
        p_zero = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual(
            {p["project_id"]: p for p in p_zero["outbox_projects"]}["outbox:Serien/BakShow"]["show_metadata"]["status"],
            "incomplete",
        )
        os.remove(os.path.join(s_nas, "tvshow.nfo"))

        # Fail-closed 4: symlink basis NFO -> incomplete
        sym_src = _write_file(os.path.join(self.root, "external.nfo"), b"<tvshow/>")
        os.symlink(sym_src, os.path.join(s_nas, "tvshow.nfo"))
        p_sym = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual(
            {p["project_id"]: p for p in p_sym["outbox_projects"]}["outbox:Serien/BakShow"]["show_metadata"]["status"],
            "incomplete",
        )
        os.unlink(os.path.join(s_nas, "tvshow.nfo"))

        # Fail-closed 5: unknown extra file custom_notes.pdf -> local_only
        _write_file(os.path.join(s_nas, "tvshow.nfo"), b"<tvshow/>", ts)
        _write_file(os.path.join(s_out, "custom_notes.pdf"), b"%PDF-1.4", ts)
        p_extra = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual(
            {p["project_id"]: p for p in p_extra["outbox_projects"]}["outbox:Serien/BakShow"]["show_metadata"]["status"],
            "local_only",
        )

    # ------------------------------------------------------------------
    # AK 3: Rollenäquivalenz + Serien-Hauptdateien Cloud-Ledger + F2/F5
    # ------------------------------------------------------------------
    def test_ak3_show_metadata_validator_role_equivalence_and_no_false_matches(self):
        # Emby equivalence: poster.webp vs folder.jpg, logo.webp vs clearlogo.png,
        # season02.webp vs season02-poster.jpg & Staffel 2/poster.jpg, fanart-2.webp vs backdrop-2.jpg
        cfg_emby = self._base_settings(cloud_enabled=False, media_server="emby")
        s_out = os.path.join(self.outbox, "Serien", "EmbyShow")
        s_nas = os.path.join(self.nas, "Serien", "EmbyShow")
        for fn in ("tvshow.nfo", "poster.webp", "logo.webp", "season02.webp", "season03.webp", "fanart-2.webp"):
            _write_file(os.path.join(s_out, fn), b"outbox-data")
        _write_file(os.path.join(s_nas, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(s_nas, "folder.jpg"), b"nas-folder")
        _write_file(os.path.join(s_nas, "clearlogo.png"), b"nas-logo")
        _write_file(os.path.join(s_nas, "season02-poster.jpg"), b"nas-s2")
        _write_file(os.path.join(s_nas, "Staffel 3", "poster.jpg"), b"nas-s3")
        _write_file(os.path.join(s_nas, "backdrop-2.jpg"), b"nas-bd2")

        p_emby = build_cleanup_preview(settings=cfg_emby, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        emby_meta = {p["project_id"]: p for p in p_emby["outbox_projects"]}["outbox:Serien/EmbyShow"]["show_metadata"]
        self.assertEqual(emby_meta["status"], "synced")
        self.assertTrue(emby_meta["preselected"])

        # Plex equivalence: poster.webp vs show.jpg, fanart.webp vs background.jpg
        cfg_plex = self._base_settings(cloud_enabled=False, media_server="plex")
        px_out = os.path.join(self.outbox, "Serien", "PlexShow")
        px_nas = os.path.join(self.nas, "Serien", "PlexShow")
        for fn in ("tvshow.nfo", "poster.webp", "fanart.webp"):
            _write_file(os.path.join(px_out, fn), b"plex-out")
        _write_file(os.path.join(px_nas, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(px_nas, "show.jpg"), b"plex-show")
        _write_file(os.path.join(px_nas, "background.jpg"), b"plex-bg")

        p_plex = build_cleanup_preview(settings=cfg_plex, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        plex_meta = {p["project_id"]: p for p in p_plex["outbox_projects"]}["outbox:Serien/PlexShow"]["show_metadata"]
        self.assertEqual(plex_meta["status"], "synced")

        # Negative 1: fanart-2.webp must NEVER match unnumbered fanart.jpg or fanart-1.jpg
        nb_out = os.path.join(self.outbox, "Serien", "NumMismatch")
        nb_nas = os.path.join(self.nas, "Serien", "NumMismatch")
        _write_file(os.path.join(nb_out, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(nb_out, "fanart-2.webp"), b"out-bd2")
        _write_file(os.path.join(nb_nas, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(nb_nas, "fanart.jpg"), b"nas-unnumbered")
        _write_file(os.path.join(nb_nas, "fanart-1.jpg"), b"nas-bd1")

        # Negative 2: season01.webp must NEVER match season10.jpg
        sp_out = os.path.join(self.outbox, "Serien", "SeasonMismatch")
        sp_nas = os.path.join(self.nas, "Serien", "SeasonMismatch")
        _write_file(os.path.join(sp_out, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(sp_out, "season01.webp"), b"out-s1")
        _write_file(os.path.join(sp_nas, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(sp_nas, "season10.jpg"), b"nas-s10")

        p_neg = build_cleanup_preview(settings=cfg_emby, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        by_neg = {p["project_id"]: p for p in p_neg["outbox_projects"]}
        self.assertEqual(by_neg["outbox:Serien/NumMismatch"]["show_metadata"]["status"], "local_only")
        self.assertEqual(by_neg["outbox:Serien/SeasonMismatch"]["show_metadata"]["status"], "local_only")

        # Negative 3: media_server="none" (supports_season_posters=False) rejects season02.webp equivalence
        cfg_none = self._base_settings(cloud_enabled=False, media_server="none")
        p_none = build_cleanup_preview(settings=cfg_none, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        self.assertEqual(
            {p["project_id"]: p for p in p_none["outbox_projects"]}["outbox:Serien/EmbyShow"]["show_metadata"]["status"],
            "local_only",
        )

    def test_ak3_record_outbox_target_sync_show_meta_cloud_ledger_f2_and_f5(self):
        cfg = self._base_settings(cloud_enabled=True)
        self._set_mock_settings(cfg)

        # Series root in Outbox with seasons == [] (already cleaned away), NAS synced, pCloud active
        show_out = os.path.join(self.outbox, "Serien", "Scrubs (2026)")
        show_nas = os.path.join(self.nas, "Serien", "Scrubs (2026)")
        _write_file(os.path.join(show_out, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(show_out, "poster.webp"), b"poster-webp")
        _write_file(os.path.join(show_out, "tvshow.nfo.bak.20270101_120000"), b"<tvshow/>")
        _write_file(os.path.join(show_nas, "tvshow.nfo"), b"<tvshow/>")
        _write_file(os.path.join(show_nas, "poster.jpg"), b"poster-jpg")

        # F2: without cloud ledger proof -> nas_only_cloud_unverified (preselected=False)
        p_f2 = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        meta_f2 = {p["project_id"]: p for p in p_f2["outbox_projects"]}["outbox:Serien/Scrubs (2026)"]["show_metadata"]
        self.assertEqual(meta_f2["status"], "nas_only_cloud_unverified")
        self.assertFalse(meta_f2["preselected"])

        # record_outbox_target_sync records root metadata files (excluding .nfo.bak*) even with 0 videos
        recorded = record_outbox_target_sync(show_out, "pcloud", settings=cfg)
        self.assertEqual(recorded, 2)
        out_ledger = load_sync_ledger()["outbox_transfers"]
        self.assertIn("Serien/Scrubs (2026)/tvshow.nfo", out_ledger)
        self.assertIn("Serien/Scrubs (2026)/poster.webp", out_ledger)
        self.assertNotIn("Serien/Scrubs (2026)/tvshow.nfo.bak.20270101_120000", out_ledger)

        # With cloud ledger proof and seasons == [] -> synced + preselected=True
        p_ok = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        meta_ok = {p["project_id"]: p for p in p_ok["outbox_projects"]}["outbox:Serien/Scrubs (2026)"]["show_metadata"]
        self.assertEqual(meta_ok["status"], "synced")
        self.assertTrue(meta_ok["preselected"])

        # F5: empty or unsynced sister season blocks show_metadata preselection
        empty_s = os.path.join(show_out, "Staffel 1")
        os.makedirs(empty_s, exist_ok=True)
        p_f5_empty = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        meta_f5_empty = {p["project_id"]: p for p in p_f5_empty["outbox_projects"]}["outbox:Serien/Scrubs (2026)"]["show_metadata"]
        self.assertFalse(meta_f5_empty["preselected"])

        _write_file(os.path.join(empty_s, "Scrubs - S01E01.mkv"), b"local-ep")
        p_f5_unsynced = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        meta_f5_unsynced = {p["project_id"]: p for p in p_f5_unsynced["outbox_projects"]}["outbox:Serien/Scrubs (2026)"]["show_metadata"]
        self.assertFalse(meta_f5_unsynced["preselected"])

    # ------------------------------------------------------------------
    # AK 4: Verwaiste Inbox-Begleitbilder vs. Video-/Temp-/Job-/Privatschutz
    # ------------------------------------------------------------------
    def test_ak4_inbox_orphan_art_sidecars_junk_and_clean_require_synced(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        orphan_names = [
            "Scrubs (2026) - S02E01 - Pilot-thumb.webp",
            "Movie-fanart.webp",
            "Film (2024)-logo.png",
            "Serie - S01E01-poster.jpg",
        ]
        for fn in orphan_names:
            _write_file(os.path.join(self.inbox, fn), b"art-bytes")

        # Orphan thumb beside a verified synced_inbox_original non-.mkv video must ALSO be junk
        orig_mp4 = _write_file(os.path.join(self.inbox, "DoneShow - S01E01.mp4"), b"orig-mp4")
        out_mkv = _write_file(os.path.join(self.outbox, "Serien", "DoneShow", "Staffel 1", "DoneShow - S01E01.mkv"), b"conv-mkv")
        _write_file(os.path.join(self.nas, "Serien", "DoneShow", "Staffel 1", "DoneShow - S01E01.mkv"), b"conv-mkv")
        record_retained_inbox_original(
            orig_mp4,
            out_mkv,
            cat_sub="Serien",
            media_type="series",
            targets_completed=["nas"],
            settings=cfg,
        )
        done_thumb = "DoneShow - S01E01-thumb.webp"
        _write_file(os.path.join(self.inbox, done_thumb), b"done-thumb")

        preview = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        in_by_title = {p["title"]: p for p in preview["inbox_projects"]}
        self.assertEqual(in_by_title["DoneShow - S01E01.mp4"]["status"], "synced_inbox_original")
        for fn in orphan_names + [done_thumb]:
            self.assertEqual(in_by_title[fn]["status"], "junk", f"Expected junk for {fn}")
            self.assertEqual(in_by_title[fn]["group"], "junk")
            self.assertTrue(in_by_title[fn]["preselected"])

        with (
            patch.dict(os.environ, {"MW_RUNTIME": "docker"}),
            patch("gui.core.trash._get_mount_point", return_value=self.root),
            patch("gui.core.cleanup.check_nas_connection_details", return_value={"status": "connected", "has_root": True}),
        ):
            resp = self.client.post(
                "/api/paths/clean",
                json={"inbox_files": orphan_names + [done_thumb], "output_files": [], "require_synced": True},
            )
        self.assertEqual(resp.status_code, 200, resp.get_json())
        for fn in orphan_names + [done_thumb]:
            self.assertFalse(os.path.exists(os.path.join(self.inbox, fn)))

    def test_ak4_inbox_protection_unprocessed_temp_active_jobs_and_private_images(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        # 1. Unprocessed video protects its sidecar
        _write_file(os.path.join(self.inbox, "Unproc - S01E01.mkv"), b"raw-video")
        _write_file(os.path.join(self.inbox, "Unproc - S01E01-thumb.webp"), b"thumb")

        # 2. Running temp/partial downloads protect their sidecars
        temp_pairs = [
            ("PartFilm (2024).mkv.part", "PartFilm (2024)-thumb.webp"),
            ("TmpFilm (2024).mkv.tmp", "TmpFilm (2024)-fanart.jpg"),
            ("MwTmpFilm (2024).mkv.mwtmp.42", "MwTmpFilm (2024)-poster.jpg"),
            ("NeuFilm (2024)_neu.mkv", "NeuFilm (2024)-thumb.webp"),
            (".RsyncFilm (2024).mkv.Ab12Cd", "RsyncFilm (2024)-backdrop.webp"),
        ]
        for temp_fn, art_fn in temp_pairs:
            _write_file(os.path.join(self.inbox, temp_fn), b"partial")
            _write_file(os.path.join(self.inbox, art_fn), b"art")

        # 3. Private images without media markers stay unprocessed
        private_imgs = ["vereins-logo.png", "urlaub-landscape.jpg"]
        for fn in private_imgs:
            _write_file(os.path.join(self.inbox, fn), b"private-img")

        # 4. Active files[] group job claiming renamed root video (even after video moved out of inbox)
        active_sidecars = [
            "ActiveShow (2026) - S01E01-thumb.webp",
            "ActiveShow (2026) - S01E01.nfo",
            "ActiveShow (2026) - S01E01.de.forced.srt",
            "ActiveShow (2026) - S01E01_neu.mkv",
        ]
        for fn in active_sidecars:
            _write_file(os.path.join(self.inbox, fn), b"sidecar")

        # 5. Claimed folder without video extension must NOT falsely lock a loose thumb with the same name
        os.makedirs(os.path.join(self.inbox, "SameNameFolder"), exist_ok=True)
        _write_file(os.path.join(self.inbox, "SameNameFolder", "inside.mkv"), b"vid")
        _write_file(os.path.join(self.inbox, "SameNameFolder-thumb.webp"), b"orphan-thumb")

        self._register_job(
            "r136-active-group",
            status="running",
            params={
                "media_type": "tv",
                "files": ["SrcDir/ep1.mkv", "SrcDir/ep2.mkv"],
            },
            retry_state={
                "tv_renamed": {
                    "SrcDir/ep1.mkv": "ActiveShow (2026) - S01E01.mkv",
                }
            },
        )
        self._register_job(
            "r136-active-folder",
            status="queued",
            params={"media_type": "movie", "project_name": "SameNameFolder"},
        )

        preview = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        in_by_title = {p["title"]: p for p in preview["inbox_projects"]}

        # Unprocessed & temp-protected & private images stay unprocessed
        protected_unprocessed = (
            ["Unproc - S01E01-thumb.webp"]
            + [art for _, art in temp_pairs]
            + private_imgs
        )
        for fn in protected_unprocessed:
            self.assertEqual(in_by_title[fn]["status"], "unprocessed", f"Expected unprocessed for {fn}")
            self.assertFalse(in_by_title[fn]["preselected"])

        # Active group job sidecars are mechanically locked as in_progress + HTTP 409
        for fn in active_sidecars:
            self.assertEqual(in_by_title[fn]["status"], "in_progress", f"Expected in_progress for {fn}")
            self.assertTrue(in_by_title[fn]["locked"])
            self.assertFalse(in_by_title[fn]["preselected"])
            r_409 = self.client.post("/api/paths/clean", json={"inbox_files": [fn], "output_files": []})
            self.assertEqual(r_409.status_code, 409, f"Expected 409 for active sidecar {fn}")

        # Same-named claimed folder does NOT lock loose thumb
        self.assertFalse(in_by_title["SameNameFolder-thumb.webp"]["locked"])
        self.assertEqual(in_by_title["SameNameFolder-thumb.webp"]["status"], "junk")
        self.assertTrue(in_by_title["SameNameFolder-thumb.webp"]["preselected"])

        # Private image rejected by require_synced=True (HTTP 409)
        with patch("gui.core.cleanup.check_nas_connection_details", return_value={"status": "connected", "has_root": True}):
            r_priv = self.client.post(
                "/api/paths/clean",
                json={"inbox_files": ["vereins-logo.png"], "output_files": [], "require_synced": True},
            )
        self.assertEqual(r_priv.status_code, 409)

        # Direct unit assertion on is_inbox_rel_claimed for folder vs video
        scopes = {"inbox_lock_all": False, "inbox_top_names_lower": {"samenamefolder", "ep.mkv"}}
        self.assertFalse(is_inbox_rel_claimed("SameNameFolder-thumb.webp", scopes))
        self.assertTrue(is_inbox_rel_claimed("ep-thumb.webp", scopes))

    # ------------------------------------------------------------------
    # AK 5: API.md & ROADMAP.md Dokumentation
    # ------------------------------------------------------------------
    def test_ak5_api_and_roadmap_documentation_updated(self):
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(repo_root, "API.md"), "r", encoding="utf-8") as fh:
            api_doc = fh.read()
        self.assertIn("ROADMAP #136", api_doc)
        self.assertIn(".nfo.bak", api_doc)
        self.assertIn("seasons == []", api_doc)
        self.assertIn("vereins-logo.png", api_doc)

        with open(os.path.join(repo_root, "ROADMAP.md"), "r", encoding="utf-8") as fh:
            roadmap_doc = fh.read()
        self.assertIn("| 136 |", roadmap_doc)
        self.assertIn("## 136.", roadmap_doc)
        section_136 = roadmap_doc.split("## 136.", 1)[1]
        self.assertIn("- [x] **Status:** erledigt", section_136)

    # ------------------------------------------------------------------
    # AK 6 (QZ 1): NAS-Bestandsschutz bei leerer Outbox & keep/none
    # ------------------------------------------------------------------
    def test_ak6_nas_only_episode_thumb_protected_with_empty_outbox_and_keep_none(self):
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        def fake_gen_ep_nfo(_p, _sid, _s, _e, folder, clean_title, **_kw):
            _write_file(os.path.join(folder, f"{clean_title}.nfo"), b"<episodedetails/>")
            _write_file(os.path.join(folder, f"{clean_title}-thumb.jpg"), b"unwanted-provider-jpg")
            return {"nfo": True, "thumb": True}

        def fake_rsync(src, dst, **_kw):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            with open(src, "rb") as rf:
                _write_file(dst, rf.read())
            return True

        cases = [
            (1, "auto", ".webp"),
            (2, "auto", ".jpg"),
            (3, "keep", ".webp"),
            (4, "keep", ".jpg"),
            (5, "none", ".webp"),
            (6, "none", ".jpg"),
        ]

        for ep_num, mode, nas_ext in cases:
            with self.subTest(mode=mode, nas_ext=nas_ext):
                ep_file = f"Scrubs.S02E0{ep_num}.mkv"
                clean_title = f"Scrubs (2026) - S02E0{ep_num} - Ep{ep_num}"
                _write_file(os.path.join(self.inbox, ep_file), f"vid-{ep_num}".encode())

                # Outbox episode folder must be completely absent (empty Outbox)
                out_ep_dir = os.path.join(self.outbox, "Serien", "Scrubs (2026)", "Staffel 2", clean_title)
                self.assertFalse(os.path.exists(out_ep_dir))

                # Pre-existing thumb ONLY on NAS
                nas_ep_dir = os.path.join(self.nas, "Serien", "Scrubs (2026)", "Staffel 2", clean_title)
                nas_orig_bytes = f"existing-nas-{mode}-{nas_ext}".encode()
                nas_orig_path = _write_file(os.path.join(nas_ep_dir, f"{clean_title}-thumb{nas_ext}"), nas_orig_bytes)

                overrides = {} if mode == "auto" else {ep_file: {"mode": mode}}
                tid = self._register_job(f"r136-ak6-{mode}-{ep_num}")
                with (
                    patch("gui.mw_metadata.generate_tvshow_nfo", side_effect=lambda _p, _id, d, **_kw: _write_file(os.path.join(d, "tvshow.nfo"), b"<tvshow/>") and {"nfo": True}),
                    patch("gui.mw_metadata.fetch_tmdb_tv", return_value={str(ep_num): {"title": f"Ep{ep_num}"}}),
                    patch("gui.mw_metadata.generate_episode_nfo", side_effect=fake_gen_ep_nfo),
                    patch("gui.mw_metadata.apply_series_auto_artwork_fallback", return_value={}),
                    patch("gui.mw_metadata.apply_season_poster_overrides", return_value={}),
                    patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
                    patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync),
                ):
                    process_worker({
                        "task_id": tid,
                        "media_type": "tv",
                        "project_name": self.inbox,
                        "files": [ep_file],
                        "show_name": "Scrubs (2026)",
                        "provider": "tmdb_tv",
                        "show_id": "999",
                        "season": 2,
                        "mappings": {ep_file: {"season": 2, "episode": ep_num, "title": f"Ep{ep_num}"}},
                        "episode_artwork_overrides": overrides,
                        "overwrite_nfo": False,
                        "convert": False,
                        "copy_to_nas": True,
                        "destination": os.path.join(self.nas, "Serien"),
                    })

                # No provider .jpg leftover in inbox or outbox
                self.assertEqual([f for f in os.listdir(self.inbox) if "-thumb." in f.lower()], [])
                self.assertEqual([f for f in os.listdir(out_ep_dir) if "-thumb." in f.lower()], [])

                # Original NAS thumb preserved verbatim and no duplicate .jpg added
                nas_thumbs = sorted(f for f in os.listdir(nas_ep_dir) if "-thumb." in f.lower())
                self.assertEqual(nas_thumbs, [f"{clean_title}-thumb{nas_ext}"])
                with open(nas_orig_path, "rb") as rf:
                    self.assertEqual(rf.read(), nas_orig_bytes)

        # Direct double-guard check on _handle_transfer_task (nas_transfer) when a stray Outbox thumb exists
        for mode_case, ovr_flag, ow_flag in (("auto", False, False), ("keep", False, True), ("none", False, True)):
            with self.subTest(transfer_guard_mode=mode_case):
                ct = f"GuardShow - S01E01 - {mode_case}"
                out_d = os.path.join(self.outbox, "Serien", "GuardShow", "Staffel 1", ct)
                nas_d = os.path.join(self.nas, "Serien", "GuardShow", "Staffel 1", ct)
                _write_file(os.path.join(out_d, f"{ct}.mkv"), b"mkv")
                _write_file(os.path.join(out_d, f"{ct}.nfo"), b"<episodedetails/>")
                _write_file(os.path.join(out_d, f"{ct}-thumb.jpg"), b"stray-outbox-jpg")
                nas_kept = _write_file(os.path.join(nas_d, f"{ct}-thumb.webp"), b"nas-original-webp")
                with patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync):
                    _handle_transfer_task(
                        {
                            "type": "nas_transfer",
                            "target_id": "nas",
                            "file_idx": 0,
                            "dest_dir_outbox": out_d,
                            "dest_dir_nas": nas_d,
                            "final_filename": f"{ct}.mkv",
                            "clean_title": ct,
                            "ep_thumb_override_applied": ovr_flag,
                            "ep_thumb_name": None,
                            "overwrite_nfo": ow_flag,
                            "ep_thumb_mode": mode_case,
                        },
                        None,
                        {"nas": [0]},
                        {"nas": [""]},
                        threading.Lock(),
                        1,
                        lambda _m: None,
                        lambda: None,
                    )
                self.assertEqual(sorted(f for f in os.listdir(nas_d) if "-thumb." in f.lower()), [f"{ct}-thumb.webp"])
                with open(nas_kept, "rb") as rf:
                    self.assertEqual(rf.read(), b"nas-original-webp")

    # ------------------------------------------------------------------
    # AK 7 (QZ 4): Einzeldatei-Root-Jobs sperren umbenanntes Video & Sidecars
    # ------------------------------------------------------------------
    def test_ak7_single_file_root_jobs_lock_renamed_video_and_sidecars_even_after_move(self):
        self.assertFalse(hasattr(cleanup, "_extract_root_sidecar_video_stem_lower"))
        cfg = self._base_settings(cloud_enabled=False)
        self._set_mock_settings(cfg)

        # 1. Verify movie single-file in-place rename persists retry_state['movie_renamed']
        movie_orig = "Matrix.1999.mp4"
        movie_renamed = "The Matrix (1999).mp4"
        _write_file(os.path.join(self.inbox, movie_orig), b"movie-bytes")
        tid_persist = self._register_job(
            "r136-ak7-movie-persist",
            status="running",
            params={"media_type": "movie", "project_name": movie_orig, "movie_name": "The Matrix (1999)"},
        )
        with patch("gui.mw_metadata.generate_movie_nfo", side_effect=JobCancelledError("pause-after-rename")):
            try:
                process_worker({
                    "task_id": tid_persist,
                    "media_type": "movie",
                    "project_name": movie_orig,
                    "movie_name": "The Matrix (1999)",
                    "provider": "tmdb_movie",
                    "movie_id": "603",
                    "convert": False,
                    "copy_to_nas": False,
                    "destination": os.path.join(self.nas, "Filme"),
                })
            except JobCancelledError:
                pass
        self.assertEqual(
            jobs.active_jobs[tid_persist]["retry_state"].get("movie_renamed"),
            {movie_orig: movie_renamed},
        )
        # Clean up finished test job before preview/clean assertions
        jobs.active_jobs.pop(tid_persist, None)

        # 2. Active single-episode TV job (running) & paused single-movie job (no params['files'])
        tv_orig = "Scrubs.S02E09.mkv"
        tv_renamed = "Scrubs (2026) - S02E09 - Pilot.mkv"
        tv_thumb = "Scrubs (2026) - S02E09 - Pilot-thumb.webp"
        tv_nfo = "Scrubs (2026) - S02E09 - Pilot.nfo"

        movie_thumb = "The Matrix (1999)-thumb.webp"
        movie_nfo = "The Matrix (1999).nfo"

        # Normal subfolder job must NEVER lock foreign root files
        os.makedirs(os.path.join(self.inbox, "SubFolder"), exist_ok=True)
        _write_file(os.path.join(self.inbox, "SubFolder", "sub_ep.mkv"), b"sub-vid")
        foreign_root_thumb = "ForeignShow (2026) - S01E01-thumb.webp"

        for fn in (tv_renamed, tv_thumb, tv_nfo, movie_thumb, movie_nfo, foreign_root_thumb):
            _write_file(os.path.join(self.inbox, fn), b"data")

        self._register_job(
            "r136-ak7-tv-single",
            status="running",
            params={"media_type": "tv", "project_name": tv_orig, "convert": False},
            retry_state={"tv_renamed": {tv_orig: tv_renamed}},
        )
        self._register_job(
            "r136-ak7-movie-single",
            status="paused",
            params={
                "media_type": "movie",
                "project_name": movie_orig,
                "movie_name": "The Matrix (1999)",
                "convert": True,
            },
            retry_state={"movie_renamed": {movie_orig: movie_renamed}},
        )
        self._register_job(
            "r136-ak7-subfolder",
            status="running",
            params={"media_type": "tv", "project_name": "SubFolder"},
            retry_state={"tv_renamed": {"sub_ep.mkv": "ForeignShow (2026) - S01E01.mkv"}},
        )

        # Phase A: renamed videos AND sidecars present in inbox_root
        locked_targets_phase_a = [tv_renamed, tv_thumb, tv_nfo, movie_renamed, movie_thumb, movie_nfo]
        p_a = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        in_a = {p["title"]: p for p in p_a["inbox_projects"]}
        for fn in locked_targets_phase_a:
            self.assertEqual(in_a[fn]["status"], "in_progress", f"Phase A expected in_progress for {fn}")
            self.assertTrue(in_a[fn]["locked"], f"Phase A expected locked=True for {fn}")
            self.assertFalse(in_a[fn]["preselected"], f"Phase A expected preselected=False for {fn}")
            resp = self.client.post("/api/paths/clean", json={"inbox_files": [fn], "output_files": []})
            self.assertEqual(resp.status_code, 409, f"Phase A expected HTTP 409 for {fn}")

        # Subfolder job must NOT lock foreign root thumb
        self.assertFalse(in_a[foreign_root_thumb]["locked"])
        self.assertEqual(in_a[foreign_root_thumb]["status"], "junk")
        self.assertTrue(in_a[foreign_root_thumb]["preselected"])

        # Phase B: renamed videos have ALREADY LEFT inbox_root (moved to Outbox); sidecars remain
        os.remove(os.path.join(self.inbox, tv_renamed))
        os.remove(os.path.join(self.inbox, movie_renamed))
        # Also test TV single-file job while paused + absolute project_name path
        jobs.active_jobs["r136-ak7-tv-single"]["status"] = "paused"
        jobs.active_jobs["r136-ak7-tv-single"]["params"]["project_name"] = os.path.join(self.inbox, tv_orig)

        p_b = build_cleanup_preview(settings=cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
        in_b = {p["title"]: p for p in p_b["inbox_projects"]}
        for fn in (tv_thumb, tv_nfo, movie_thumb, movie_nfo):
            self.assertEqual(in_b[fn]["status"], "in_progress", f"Phase B expected in_progress for {fn}")
            self.assertTrue(in_b[fn]["locked"], f"Phase B expected locked=True for {fn}")
            self.assertFalse(in_b[fn]["preselected"], f"Phase B expected preselected=False for {fn}")
            resp = self.client.post("/api/paths/clean", json={"inbox_files": [fn], "output_files": []})
            self.assertEqual(resp.status_code, 409, f"Phase B expected HTTP 409 for {fn}")

        # Foreign root thumb STILL unlocked and junk
        self.assertFalse(in_b[foreign_root_thumb]["locked"])
        self.assertEqual(in_b[foreign_root_thumb]["status"], "junk")
        self.assertTrue(in_b[foreign_root_thumb]["preselected"])


if __name__ == "__main__":
    unittest.main()
