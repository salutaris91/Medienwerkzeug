import os
import shutil
import tempfile
import threading
import unittest
from unittest.mock import patch

import gui.core.helpers as helpers
import gui.core.jobs as jobs
import gui.core.persistence as persistence
import gui.workers.processor as processor
from gui.main import app


class TestInboxHygiene81And68(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.inbox_dir = os.path.join(self.temp_dir.name, "inbox")
        self.outbox_dir = os.path.join(self.temp_dir.name, "outbox")
        self.nas_dir = os.path.join(self.temp_dir.name, "nas")
        self.trash_dir = os.path.join(self.temp_dir.name, "_trash")
        for d in (self.inbox_dir, self.outbox_dir, self.nas_dir, self.trash_dir):
            os.makedirs(d, exist_ok=True)

        self.settings_file = os.path.join(self.temp_dir.name, "settings.json")
        self.jobs_state_file = os.path.join(self.temp_dir.name, "jobs_state.json")
        self.env_file = os.path.join(self.temp_dir.name, ".env")

        os.environ["MW_SETTINGS_FILE"] = self.settings_file
        os.environ["MW_JOBS_STATE_FILE"] = self.jobs_state_file
        os.environ["MW_ENV_FILE"] = self.env_file
        os.environ["MW_DATA_DIR"] = self.temp_dir.name
        os.environ["FLASK_SECRET_KEY"] = "test-secret-key-hygiene"

        import gui.core.utils as utils
        utils.SETTINGS_FILE = self.settings_file
        utils.SETTINGS_DIR = self.temp_dir.name
        utils._cached_settings = None
        persistence.SETTINGS_FILE = self.settings_file
        persistence._cached_settings = None

        settings = persistence.load_settings()
        settings["inbox_dir"] = self.inbox_dir
        settings["outbox_dir"] = self.outbox_dir
        settings["nas_root"] = self.nas_dir
        for target in settings.get("storage_targets", []):
            if target.get("id") == "nas":
                target["root_path"] = self.nas_dir
        persistence.save_settings(settings)

        self._reset_job_state()
        self.trashed_items = []

        def _fake_send_to_trash(path, *args, **kwargs):
            if path and os.path.exists(path):
                norm_p = os.path.normpath(path)
                dest_path = os.path.join(self.trash_dir, f"{len(self.trashed_items) + 1}_{os.path.basename(norm_p)}")
                shutil.move(path, dest_path)
                self.trashed_items.append((path, dest_path))
                return True
            return False

        self.patcher_trash = patch("gui.core.trash.send_to_trash", side_effect=_fake_send_to_trash)
        self.patcher_trash.start()
        self.addCleanup(self.patcher_trash.stop)

        app.config["TESTING"] = True
        app.config["SECRET_KEY"] = "test-secret-key-hygiene"
        self.client = app.test_client()

    def _reset_job_state(self):
        with helpers.job_queue.mutex:
            helpers.job_queue.queue.clear()
            helpers.job_queue.unfinished_tasks = 0
        with jobs.active_jobs_lock:
            jobs.active_jobs.clear()
            with jobs._job_controls_lock:
                jobs._job_controls.clear()

    def tearDown(self):
        for k in ("MW_SETTINGS_FILE", "MW_JOBS_STATE_FILE", "MW_ENV_FILE", "MW_DATA_DIR", "FLASK_SECRET_KEY"):
            os.environ.pop(k, None)
        import gui.core.utils as utils
        utils._cached_settings = None
        persistence._cached_settings = None
        self._reset_job_state()
        self.temp_dir.cleanup()

    def _write_file(self, full_path, content_or_size=b"data"):
        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        with open(full_path, "wb") as f:
            if isinstance(content_or_size, int):
                f.truncate(content_or_size)
            else:
                f.write(content_or_size)
        return full_path

    # =========================================================================
    # E2-AK1: Episode Thumbnail Hygiene (#81 Teil 1)
    # =========================================================================
    def test_e2_ak1_fresh_episode_thumb_moved_to_outbox_and_manual_provider_ok(self):
        """E2-AK1: Freshly generated {clean_title}-thumb.jpg moves to episode outbox; provider='manual' without thumb succeeds."""
        self._write_file(os.path.join(self.inbox_dir, "Show.S01E01.mkv"), b"video_e1")
        self._write_file(os.path.join(self.inbox_dir, "Show.S01E02.mkv"), b"video_e2")

        def _gen_ep_nfo_with_thumb(provider, show_id, orig_season, orig_episode, target_folder, base_name, **kwargs):
            with open(os.path.join(target_folder, f"{base_name}.nfo"), "w", encoding="utf-8") as nf:
                nf.write("<episodedetails><title>Pilot</title></episodedetails>\n")
            with open(os.path.join(target_folder, f"{base_name}-thumb.jpg"), "wb") as tf:
                tf.write(b"fresh_thumb_bytes")
            return {"nfo": True, "thumb": True}

        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.fetch_tvdb", return_value={"1": {"title": "Pilot"}}), \
             patch("gui.mw_metadata.generate_episode_nfo", side_effect=_gen_ep_nfo_with_thumb):
            processor.process_worker({
                "media_type": "tv",
                "show_name": "ThumbShow",
                "season": 1,
                "provider": "tvdb",
                "show_id": "101",
                "copy_to_nas": False,
                "files": ["Show.S01E01.mkv"],
                "mappings": {"Show.S01E01.mkv": {"season": 1, "episode": 1, "title": "Pilot"}},
            })

        out_e1_dir = os.path.join(self.outbox_dir, "Serien", "ThumbShow", "Staffel 1", "ThumbShow - S01E01 - Pilot")
        out_thumb = os.path.join(out_e1_dir, "ThumbShow - S01E01 - Pilot-thumb.jpg")
        self.assertTrue(os.path.isfile(os.path.join(out_e1_dir, "ThumbShow - S01E01 - Pilot.mkv")))
        self.assertTrue(os.path.isfile(os.path.join(out_e1_dir, "ThumbShow - S01E01 - Pilot.nfo")))
        self.assertTrue(os.path.isfile(out_thumb))
        with open(out_thumb, "rb") as f:
            self.assertEqual(f.read(), b"fresh_thumb_bytes")
        self.assertFalse(os.path.exists(os.path.join(self.inbox_dir, "ThumbShow - S01E01 - Pilot-thumb.jpg")))

        # Manual provider without thumb generated runs cleanly
        processor.process_worker({
            "media_type": "tv",
            "show_name": "ThumbShow",
            "season": 1,
            "provider": "manual",
            "show_id": "manual",
            "copy_to_nas": False,
            "files": ["Show.S01E02.mkv"],
            "mappings": {"Show.S01E02.mkv": {"season": 1, "episode": 2, "title": "ManualEp"}},
        })
        out_e2_dir = os.path.join(self.outbox_dir, "Serien", "ThumbShow", "Staffel 1", "ThumbShow - S01E02 - ManualEp")
        self.assertTrue(os.path.isfile(os.path.join(out_e2_dir, "ThumbShow - S01E02 - ManualEp.mkv")))
        self.assertTrue(os.path.isfile(os.path.join(out_e2_dir, "ThumbShow - S01E02 - ManualEp.nfo")))
        self.assertFalse(os.path.exists(os.path.join(out_e2_dir, "ThumbShow - S01E02 - ManualEp-thumb.jpg")))

    def test_e2_ak1_preexisting_foreign_thumb_and_outbox_collision_protection(self):
        """E2-AK1: Pre-existing foreign thumb in inbox_root is never adopted; pre-existing outbox dst_thumb is preserved when not overwrite_nfo."""
        # 1. Pre-existing foreign thumb in inbox_root is never adopted
        self._write_file(os.path.join(self.inbox_dir, "Show.S01E01.mkv"), b"video_e1")
        foreign_inbox_thumb = self._write_file(
            os.path.join(self.inbox_dir, "GuardShow - S01E01 - Ep1-thumb.jpg"),
            b"FOREIGN_INBOX_THUMB_DO_NOT_ADOPT",
        )

        def _gen_nfo_only(provider, show_id, orig_season, orig_episode, target_folder, base_name, **kwargs):
            with open(os.path.join(target_folder, f"{base_name}.nfo"), "w", encoding="utf-8") as nf:
                nf.write("<episodedetails><title>Ep1</title></episodedetails>\n")
            return {"nfo": True, "thumb": True}

        base_params = {
            "media_type": "tv",
            "show_name": "GuardShow",
            "season": 1,
            "provider": "tvdb",
            "show_id": "202",
            "copy_to_nas": False,
        }
        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.fetch_tvdb", return_value={"1": {"title": "Ep1"}}), \
             patch("gui.mw_metadata.generate_episode_nfo", side_effect=_gen_nfo_only):
            processor.process_worker(dict(
                base_params,
                files=["Show.S01E01.mkv"],
                mappings={"Show.S01E01.mkv": {"season": 1, "episode": 1, "title": "Ep1"}},
            ))

        out_e1_dir = os.path.join(self.outbox_dir, "Serien", "GuardShow", "Staffel 1", "GuardShow - S01E01 - Ep1")
        with open(foreign_inbox_thumb, "rb") as f:
            self.assertEqual(f.read(), b"FOREIGN_INBOX_THUMB_DO_NOT_ADOPT")
        self.assertFalse(os.path.exists(os.path.join(out_e1_dir, "GuardShow - S01E01 - Ep1-thumb.jpg")))

        # 2. Outbox dst_thumb collision with overwrite_nfo=False: outbox thumb untouched, inbox duplicate removed + logged
        self._write_file(os.path.join(self.inbox_dir, "Show.S01E02.mkv"), b"video_e2")
        out_e2_dir = os.path.join(self.outbox_dir, "Serien", "GuardShow", "Staffel 1", "GuardShow - S01E02 - Ep2")
        dst_thumb_e2 = self._write_file(
            os.path.join(out_e2_dir, "GuardShow - S01E02 - Ep2-thumb.jpg"),
            b"EXISTING_OUTBOX_THUMB_KEEP_ME",
        )

        def _gen_nfo_and_new_thumb(provider, show_id, orig_season, orig_episode, target_folder, base_name, **kwargs):
            with open(os.path.join(target_folder, f"{base_name}.nfo"), "w", encoding="utf-8") as nf:
                nf.write("<episodedetails><title>Ep2</title></episodedetails>\n")
            with open(os.path.join(target_folder, f"{base_name}-thumb.jpg"), "wb") as tf:
                tf.write(b"NEW_DUPLICATE_THUMB")
            return {"nfo": True, "thumb": True}

        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.fetch_tvdb", return_value={"2": {"title": "Ep2"}}), \
             patch("gui.mw_metadata.generate_episode_nfo", side_effect=_gen_nfo_and_new_thumb), \
             patch("gui.workers.processor.log_message") as mock_log:
            processor.process_worker(dict(
                base_params,
                overwrite_nfo=False,
                files=["Show.S01E02.mkv"],
                mappings={"Show.S01E02.mkv": {"season": 1, "episode": 2, "title": "Ep2"}},
            ))

        with open(dst_thumb_e2, "rb") as f:
            self.assertEqual(f.read(), b"EXISTING_OUTBOX_THUMB_KEEP_ME")
        self.assertFalse(os.path.exists(os.path.join(self.inbox_dir, "GuardShow - S01E02 - Ep2-thumb.jpg")))
        logged = [c.args[0] for c in mock_log.call_args_list if c.args]
        self.assertTrue(any("GuardShow - S01E02 - Ep2-thumb.jpg" in m and "Duplikat" in m for m in logged))

        # 3. With overwrite_nfo=True, dst_thumb IS updated via move_with_fallback
        self._write_file(os.path.join(self.inbox_dir, "Show.S01E03.mkv"), b"video_e3")
        out_e3_dir = os.path.join(self.outbox_dir, "Serien", "GuardShow", "Staffel 1", "GuardShow - S01E03 - Ep3")
        dst_thumb_e3 = self._write_file(os.path.join(out_e3_dir, "GuardShow - S01E03 - Ep3-thumb.jpg"), b"OLD_THUMB")

        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.fetch_tvdb", return_value={"3": {"title": "Ep3"}}), \
             patch("gui.mw_metadata.generate_episode_nfo", side_effect=_gen_nfo_and_new_thumb):
            processor.process_worker(dict(
                base_params,
                overwrite_nfo=True,
                files=["Show.S01E03.mkv"],
                mappings={"Show.S01E03.mkv": {"season": 1, "episode": 3, "title": "Ep3"}},
            ))

        with open(dst_thumb_e3, "rb") as f:
            self.assertEqual(f.read(), b"NEW_DUPLICATE_THUMB")
        self.assertFalse(os.path.exists(os.path.join(self.inbox_dir, "GuardShow - S01E03 - Ep3-thumb.jpg")))

    # =========================================================================
    # E2-AK2: Root Single-File Guard for Foreign Empty Folders (#68)
    # =========================================================================
    def test_e2_ak2_root_single_file_jobs_keep_foreign_empty_dirs_while_project_folder_cleans_own(self):
        """E2-AK2: Single TV/Movie in inbox_root never trashes <inbox_root>/FremdesProjektLeer; dedicated project folder still cleans internal empty dirs."""
        foreign_empty = os.path.join(self.inbox_dir, "FremdesProjektLeer")
        os.makedirs(foreign_empty, exist_ok=True)

        self._write_file(os.path.join(self.inbox_dir, "SingleShow.S01E01.mkv"), b"tv_root")
        self._write_file(os.path.join(self.inbox_dir, "SingleMovie.2024.mkv"), b"movie_root")

        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.generate_episode_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.generate_movie_nfo", return_value={"nfo": True}):
            processor.process_worker({
                "media_type": "tv",
                "project_name": "SingleShow.S01E01.mkv",
                "show_name": "SingleShow",
                "season": 1,
                "copy_to_nas": False,
                "mappings": {"SingleShow.S01E01.mkv": 1},
                "explicit_renames": [{"old": "SingleShow.S01E01.mkv", "new": "SingleShow - S01E01.mkv"}],
            })
            processor.process_worker({
                "media_type": "movie",
                "project_name": "SingleMovie.2024.mkv",
                "movie_name": "SingleMovie (2024)",
                "copy_to_nas": False,
                "explicit_renames": [{"old": "SingleMovie.2024.mkv", "new": "SingleMovie (2024).mkv"}],
            })

        self.assertTrue(os.path.isdir(foreign_empty))
        self.assertEqual(len(self.trashed_items), 0)

        # Dedicated project folder (current_dir != inbox_root) still cleans its own internal empty subfolders
        dedicated_dir = os.path.join(self.inbox_dir, "DedicatedProj")
        internal_empty = os.path.join(dedicated_dir, "InternalEmptySub")
        os.makedirs(internal_empty, exist_ok=True)
        self._write_file(os.path.join(dedicated_dir, "Dedicated.S01E01.mkv"), b"dedicated_ep")

        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.generate_episode_nfo", return_value={"nfo": True}):
            processor.process_worker({
                "media_type": "tv",
                "project_name": "DedicatedProj",
                "show_name": "Dedicated",
                "season": 1,
                "copy_to_nas": False,
                "mappings": {"Dedicated.S01E01.mkv": 1},
            })

        self.assertFalse(os.path.exists(internal_empty))
        self.assertFalse(os.path.exists(dedicated_dir))
        self.assertTrue(os.path.isdir(foreign_empty))

    # =========================================================================
    # E2-AK3: Safe Source Folder Quarantine after files[] Jobs (#81 Teil 2)
    # =========================================================================
    def test_e2_ak3_quarantines_emptied_folder_with_sub_300mb_pre_identified_sample_and_beifang(self):
        """E2-AK3: _finalize_job moves emptied top-level folder including <300MB size-sample and release files to quarantine."""
        top_dir = os.path.join(self.inbox_dir, "Release.S01E01")
        self._write_file(os.path.join(top_dir, "Release.S01E01.mkv"), 350 * 1024 * 1024)
        self._write_file(os.path.join(top_dir, "bonus_clip.mkv"), 45 * 1024 * 1024)
        self._write_file(os.path.join(top_dir, "Sample", "preview.mkv"), 20 * 1024 * 1024)
        for name in ("rel.sfv", "rel.nfo", "info.txt", "tracker.URL"):
            self._write_file(os.path.join(top_dir, name), name.encode("utf-8"))

        task_id = "job-running-self-1"
        params = {
            "task_id": task_id,
            "media_type": "tv",
            "show_name": "ReleaseShow",
            "season": 1,
            "copy_to_nas": False,
            "files": ["Release.S01E01/Release.S01E01.mkv"],
            "mappings": {"Release.S01E01/Release.S01E01.mkv": {"season": 1, "episode": 1, "title": "Ep1"}},
        }
        jobs.create_job(task_id, "ReleaseShow", "tv", params, status="running")

        with patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": True}), \
             patch("gui.mw_metadata.generate_episode_nfo", return_value={"nfo": True}):
            processor.process_worker(params)

        self.assertFalse(os.path.exists(top_dir))
        trashed_dir = next(
            (dst for src, dst in self.trashed_items if os.path.normpath(src) == os.path.normpath(top_dir)),
            None,
        )
        self.assertIsNotNone(trashed_dir)
        for rel_check in ("bonus_clip.mkv", "Sample/preview.mkv", "rel.sfv", "rel.nfo", "info.txt", "tracker.URL"):
            self.assertTrue(os.path.isfile(os.path.join(trashed_dir, rel_check)))

    def test_e2_ak3_guards_remaining_video_and_active_job_claims(self):
        """E2-AK3 (a) & (b): Folder remains untouched when (a) another non-sample video exists or (b) another active job claims it."""
        # (a) Remaining non-sample video (.wmv from GROUP_VIDEO_EXTENSIONS)
        dir_a = os.path.join(self.inbox_dir, "FolderWithSecondVideo")
        self._write_file(os.path.join(dir_a, "Show.S01E01.mkv"), b"ep1")
        self._write_file(os.path.join(dir_a, "Show.S01E02.wmv"), b"ep2")

        processor.process_worker({
            "media_type": "tv",
            "show_name": "ShowA",
            "season": 1,
            "copy_to_nas": False,
            "files": ["FolderWithSecondVideo/Show.S01E01.mkv"],
            "mappings": {"FolderWithSecondVideo/Show.S01E01.mkv": 1},
        })
        self.assertTrue(os.path.isfile(os.path.join(dir_a, "Show.S01E02.wmv")))
        self.assertEqual(len(self.trashed_items), 0)

        # (b) Another active job claims the folder via project_name or files[] across all active statuses
        for idx, (other_status, claim_params) in enumerate([
            ("queued", {"project_name": "ClaimedFolder0"}),
            ("running", {"files": ["claimedfolder1/Other.mkv"]}),
            ("pausing", {"project_name": "ClaimedFolder2/Sub"}),
            ("paused", {"files": ["ClaimedFolder3/Ep.mkv"]}),
            ("cancelling", {"project_name": "ClaimedFolder4"}),
        ]):
            folder_name = f"ClaimedFolder{idx}"
            folder_path = os.path.join(self.inbox_dir, folder_name)
            rel_ep = f"{folder_name}/Show.S01E01.mkv"
            self._write_file(os.path.join(self.inbox_dir, rel_ep), b"ep_claimed")

            other_job_id, my_job_id = f"other-job-{idx}", f"my-job-{idx}"
            jobs.create_job(other_job_id, "OtherJob", "tv", claim_params, status=other_status)
            self.assertIn(folder_name.lower(), {c.lower() for c in jobs.get_claimed_inbox_top_folders(exclude_job_id=my_job_id)})

            my_params = {
                "task_id": my_job_id,
                "media_type": "tv",
                "show_name": "ClaimShow",
                "season": 1,
                "copy_to_nas": False,
                "files": [rel_ep],
                "mappings": {rel_ep: 1},
            }
            jobs.create_job(my_job_id, "MyJob", "tv", my_params, status="running")
            processor.process_worker(my_params)

            self.assertTrue(os.path.isdir(folder_path), f"Folder {folder_name} claimed by {other_status} job must remain")
            jobs.update_job(other_job_id, status="done")
            jobs.update_job(my_job_id, status="done")

        self.assertEqual(len(self.trashed_items), 0)

    def test_e2_ak3_guards_non_success_job_status_temp_files_symlinks_and_inbox_root(self):
        """E2-AK3 (c) & (d): Temp files (*_neu.mkv, *.mwtmp, *.part), non-done statuses, symlinks, and inbox_root block quarantine."""
        for idx, leftover_name in enumerate(["ep_neu.mkv", "ep.mwtmp", "ep.part"]):
            f_name = f"TempFolder{idx}"
            f_dir = os.path.join(self.inbox_dir, f_name)
            rel_v = f"{f_name}/Show.S01E01.mkv"
            self._write_file(os.path.join(self.inbox_dir, rel_v), b"vid")
            self._write_file(os.path.join(f_dir, leftover_name), b"partial")
            processor.process_worker({
                "media_type": "tv",
                "show_name": "TempShow",
                "season": 1,
                "copy_to_nas": False,
                "files": [rel_v],
                "mappings": {rel_v: 1},
            })
            self.assertTrue(os.path.isdir(f_dir))

        for idx, bad_status in enumerate(["error", "cancelled", "cancelling", "paused", "pausing"]):
            f_name = f"BadStatusFolder{idx}"
            f_dir = os.path.join(self.inbox_dir, f_name)
            os.makedirs(f_dir, exist_ok=True)
            tid = f"bad-status-{idx}"
            p = {"task_id": tid, "files": [f"{f_name}/Ep.mkv"]}
            jobs.create_job(tid, "BadStatus", "tv", p, status=bad_status)
            processor._finalize_job(p, 0.0, [], self.inbox_dir, self.inbox_dir, lambda m: None, touched_top_folders=[f_name])
            self.assertTrue(os.path.isdir(f_dir))

        outside_target = self._write_file(os.path.join(self.temp_dir.name, "outside_file.mkv"), b"outside")
        sym_inside_dir = os.path.join(self.inbox_dir, "FolderWithSymlink")
        rel_sym_ep = "FolderWithSymlink/Real.S01E01.mkv"
        self._write_file(os.path.join(self.inbox_dir, rel_sym_ep), b"real_ep")
        os.symlink(outside_target, os.path.join(sym_inside_dir, "linked.mkv"))
        processor.process_worker({
            "media_type": "tv",
            "show_name": "SymShow",
            "season": 1,
            "copy_to_nas": False,
            "files": [rel_sym_ep],
            "mappings": {rel_sym_ep: 1},
        })
        self.assertTrue(os.path.isdir(sym_inside_dir))

        self._write_file(os.path.join(self.inbox_dir, "LooseRoot.S01E01.mkv"), b"loose")
        processor.process_worker({
            "media_type": "tv",
            "show_name": "LooseShow",
            "season": 1,
            "copy_to_nas": False,
            "files": ["LooseRoot.S01E01.mkv"],
            "mappings": {"LooseRoot.S01E01.mkv": 1},
        })
        self.assertTrue(os.path.isdir(self.inbox_dir))
        self.assertEqual(len(self.trashed_items), 0)

    def test_e2_ak3_guards_hidden_videos_hidden_dirs_and_unreadable_subdirs(self):
        """E2-AK3: Hidden videos (.remaining.mkv), hidden dirs (.downloads/episode.part), and unreadable subdirs block quarantine."""
        # 1) Hidden video file (.remaining.mkv) and hidden dir with partial/video (.downloads/episode.part, .downloads/ep.mkv)
        for folder_name, rel_hidden in (
            ("HiddenVideoFolder", ".remaining.mkv"),
            ("HiddenDirPartFolder", os.path.join(".downloads", "episode.part")),
            ("HiddenDirVideoFolder", os.path.join(".downloads", "hidden_ep.mkv")),
        ):
            f_dir = os.path.join(self.inbox_dir, folder_name)
            rel_ep = f"{folder_name}/Show.S01E01.mkv"
            self._write_file(os.path.join(self.inbox_dir, rel_ep), 350 * 1024 * 1024)
            self._write_file(os.path.join(f_dir, rel_hidden), 10 * 1024 * 1024)

            processor.process_worker({
                "media_type": "tv",
                "show_name": "HiddenGuardShow",
                "season": 1,
                "copy_to_nas": False,
                "files": [rel_ep],
                "mappings": {rel_ep: 1},
            })
            self.assertTrue(os.path.isdir(f_dir), f"{folder_name} with {rel_hidden} must NOT be quarantined")
            self.assertTrue(os.path.isfile(os.path.join(f_dir, rel_hidden)))

        # 2) Unreadable subdirectory (os.walk onerror handler): both simulated scandir OSError and real chmod 000
        unreadable_parent = os.path.join(self.inbox_dir, "UnreadableSubFolder")
        unreadable_sub = os.path.join(unreadable_parent, "LockedSub")
        rel_ep_u = "UnreadableSubFolder/Show.S01E01.mkv"
        self._write_file(os.path.join(self.inbox_dir, rel_ep_u), b"main_ep")
        self._write_file(os.path.join(unreadable_sub, "HiddenInsideLocked.S01E02.mkv"), b"unchecked_ep")

        real_scandir = os.scandir

        def _failing_scandir(path_arg):
            if os.path.normpath(str(path_arg)) == os.path.normpath(unreadable_sub):
                raise PermissionError(f"Simulated SMB/permission error on {path_arg}")
            return real_scandir(path_arg)

        with patch("os.scandir", side_effect=_failing_scandir):
            processor.process_worker({
                "media_type": "tv",
                "show_name": "UnreadableShow",
                "season": 1,
                "copy_to_nas": False,
                "files": [rel_ep_u],
                "mappings": {rel_ep_u: 1},
            })
        self.assertTrue(os.path.isdir(unreadable_parent))
        self.assertTrue(os.path.isfile(os.path.join(unreadable_sub, "HiddenInsideLocked.S01E02.mkv")))

        if hasattr(os, "geteuid") and os.geteuid() != 0:
            chmod_parent = os.path.join(self.inbox_dir, "ChmodUnreadableFolder")
            chmod_sub = os.path.join(chmod_parent, "NoReadPermSub")
            self._write_file(os.path.join(chmod_sub, "Protected.mkv"), b"protected")
            try:
                os.chmod(chmod_sub, 0o000)
                processor._finalize_job(
                    {"files": ["ChmodUnreadableFolder/Show.S01E01.mkv"]},
                    0.0,
                    [],
                    self.inbox_dir,
                    self.inbox_dir,
                    lambda m: None,
                    touched_top_folders=["ChmodUnreadableFolder"],
                    pre_identified_samples={"ChmodUnreadableFolder": set()},
                )
                self.assertTrue(os.path.isdir(chmod_parent))
            finally:
                os.chmod(chmod_sub, 0o755)

        self.assertEqual(len(self.trashed_items), 0)

    def test_e2_ak3_concurrent_claim_or_cancel_during_scan_blocks_quarantine(self):
        """E2-AK3: Deterministic concurrency test — foreign claim, cancel, or pause occurring mid-scan prevents quarantine."""
        real_walk = os.walk

        # 1) Foreign job claims the folder WHILE os.walk is scanning candidate_dir
        claim_folder = "MidScanClaimFolder"
        claim_dir = os.path.join(self.inbox_dir, claim_folder)
        self._write_file(os.path.join(claim_dir, "release.nfo"), b"info")
        self_id_1 = "self-job-midscan-1"
        other_id_1 = "foreign-job-midscan-1"
        p1 = {"task_id": self_id_1, "files": [f"{claim_folder}/Show.S01E01.mkv"]}
        jobs.create_job(self_id_1, "SelfJob1", "tv", p1, status="running")

        def _walk_inject_claim(top, *args, **kwargs):
            for entry in real_walk(top, *args, **kwargs):
                if os.path.normpath(str(top)) == os.path.normpath(claim_dir):
                    jobs.create_job(
                        other_id_1,
                        "ConcurrentClaimer",
                        "tv",
                        {"files": [f"{claim_folder}/Show.S01E02.mkv"]},
                        status="queued",
                    )
                yield entry

        with patch("os.walk", side_effect=_walk_inject_claim):
            processor._finalize_job(
                p1, 0.0, [], self.inbox_dir, self.inbox_dir, lambda m: None,
                touched_top_folders=[claim_folder],
                pre_identified_samples={claim_folder: set()},
            )
        self.assertTrue(os.path.isdir(claim_dir), "Folder claimed during scan must not be quarantined")
        jobs.update_job(other_id_1, status="done")
        jobs.update_job(self_id_1, status="done")

        # 2) Current job is cancelled OR paused WHILE os.walk is scanning candidate_dir
        for action_name, mid_scan_action in (
            ("CancelMidScanFolder", lambda jid: jobs.cancel_job(jid)),
            ("PauseMidScanFolder", lambda jid: jobs.pause_job(jid)),
        ):
            target_dir = os.path.join(self.inbox_dir, action_name)
            self._write_file(os.path.join(target_dir, "release.sfv"), b"sfv")
            jid = f"job-{action_name}"
            p_act = {"task_id": jid, "files": [f"{action_name}/Show.S01E01.mkv"]}
            jobs.create_job(jid, action_name, "tv", p_act, status="running")

            def _walk_inject_status(top, *args, _td=target_dir, _jid=jid, _act=mid_scan_action, **kwargs):
                for entry in real_walk(top, *args, **kwargs):
                    if os.path.normpath(str(top)) == os.path.normpath(_td):
                        _act(_jid)
                    yield entry

            with patch("os.walk", side_effect=_walk_inject_status):
                processor._finalize_job(
                    p_act, 0.0, [], self.inbox_dir, self.inbox_dir, lambda m: None,
                    touched_top_folders=[action_name],
                    pre_identified_samples={action_name: set()},
                )
            self.assertTrue(os.path.isdir(target_dir), f"{action_name} must remain untouched after mid-scan stop")
            jobs.update_job(jid, status="cancelled")

        # 3) Multi-threaded lock-order coordination test
        mt_folder = "ThreadedRaceFolder"
        mt_dir = os.path.join(self.inbox_dir, mt_folder)
        self._write_file(os.path.join(mt_dir, "note.txt"), b"note")
        mt_job_id = "mt-worker-job"
        mt_other_id = "mt-claimer-job"
        p_mt = {"task_id": mt_job_id, "files": [f"{mt_folder}/Show.S01E01.mkv"]}
        jobs.create_job(mt_job_id, "MTWorker", "tv", p_mt, status="running")

        scan_entered = threading.Event()
        claim_registered = threading.Event()

        def _claimer_thread():
            scan_entered.wait(timeout=5)
            jobs.create_job(
                mt_other_id,
                "MTClaimer",
                "tv",
                {"project_name": mt_folder},
                status="queued",
            )
            claim_registered.set()

        def _walk_wait_for_thread(top, *args, **kwargs):
            for entry in real_walk(top, *args, **kwargs):
                if os.path.normpath(str(top)) == os.path.normpath(mt_dir):
                    scan_entered.set()
                    claim_registered.wait(timeout=5)
                yield entry

        t = threading.Thread(target=_claimer_thread, daemon=True)
        t.start()
        with patch("os.walk", side_effect=_walk_wait_for_thread):
            processor._finalize_job(
                p_mt, 0.0, [], self.inbox_dir, self.inbox_dir, lambda m: None,
                touched_top_folders=[mt_folder],
                pre_identified_samples={mt_folder: set()},
            )
        t.join(timeout=5)
        self.assertTrue(os.path.isdir(mt_dir))
        self.assertEqual(len(self.trashed_items), 0)

    # =========================================================================
    # E2-AK4: Extension & Sample Segment Consolidation (#90 R1/R5, #72.8)
    # =========================================================================
    def test_e2_ak4_sample_project_folder_and_group_video_extensions_consolidated(self):
        """E2-AK4: Top-level folder 'Sample' is not treated as sample (even in mixed lists with loose root files); 10 extensions work."""
        mixed_samples = helpers.find_sample_video_files([
            ("Loose.mkv", 400 * 1024 * 1024),
            ("Sample/Show.S01E01.mkv", 400 * 1024 * 1024),
            ("ShowS01E01/Sample/clip.mkv", 400 * 1024 * 1024),
            ("Sample/Show.S01E01-sample.mkv", 400 * 1024 * 1024),
            ("Loose-sample.mkv", 400 * 1024 * 1024),
        ])
        self.assertNotIn("Loose.mkv", mixed_samples)
        self.assertNotIn("Sample/Show.S01E01.mkv", mixed_samples)
        self.assertIn("ShowS01E01/Sample/clip.mkv", mixed_samples)
        self.assertIn("Sample/Show.S01E01-sample.mkv", mixed_samples)
        self.assertIn("Loose-sample.mkv", mixed_samples)

        proj_rel_samples = helpers.find_sample_video_files(
            [("Show.S01E01.mkv", 400 * 1024 * 1024), ("Sample/clip.mkv", 400 * 1024 * 1024)],
            relative_to_project=True,
        )
        self.assertNotIn("Show.S01E01.mkv", proj_rel_samples)
        self.assertIn("Sample/clip.mkv", proj_rel_samples)

        self._write_file(os.path.join(self.inbox_dir, "Loose.mkv"), 400 * 1024 * 1024)
        self._write_file(os.path.join(self.inbox_dir, "Sample", "Show.S01E01.flv"), 350 * 1024 * 1024)
        self._write_file(os.path.join(self.inbox_dir, "ShowS01E01", "Show.S01E01.wmv"), 350 * 1024 * 1024)
        self._write_file(os.path.join(self.inbox_dir, "ShowS01E01", "Sample", "clip.wmv"), 350 * 1024 * 1024)

        with patch("gui.core.media.get_video_codec", return_value="hevc"):
            res_analyze = self.client.get("/api/inbox/analyze")
            self.assertEqual(res_analyze.status_code, 200)
            sugs = {s["project"]: s for s in res_analyze.get_json()["suggestions"]}
            self.assertEqual(sugs["Sample"].get("single_video_relpath"), "Sample/Show.S01E01.flv")
            self.assertEqual(sugs["ShowS01E01"].get("single_video_relpath"), "ShowS01E01/Show.S01E01.wmv")

            res_scan = self.client.get("/api/scan-project?project=Sample")
            self.assertEqual(res_scan.status_code, 200)
            scan_data = res_scan.get_json()
            self.assertEqual(scan_data.get("video_count"), 1)
            self.assertEqual(scan_data.get("video_filenames"), ["Show.S01E01.flv"])

            res_rec = self.client.get("/api/scan-project?project=__inbox_recursive__")
            self.assertEqual(res_rec.status_code, 200)
            rec_data = res_rec.get_json()
            self.assertEqual(
                rec_data.get("video_filenames"),
                ["Loose.mkv", "Show.S01E01.flv", "Show.S01E01.wmv"],
            )

        res_prev = self.client.post("/api/preview-process", json={
            "media_type": "movie",
            "project_name": "Sample",
            "movie_name": "Sample Movie (2024)",
            "copy_to_nas": False,
        })
        self.assertEqual(res_prev.status_code, 200)
        prev_json = res_prev.get_json()
        self.assertEqual([r["old"] for r in prev_json.get("renames", [])], ["Show.S01E01.flv"])
        self.assertEqual(prev_json.get("junk", []), [])

        processor.process_worker({
            "media_type": "movie",
            "project_name": "Sample",
            "movie_name": "Sample Movie (2024)",
            "copy_to_nas": False,
        })
        self.assertTrue(
            os.path.isfile(os.path.join(self.outbox_dir, "Filme", "Sample Movie (2024)", "Sample Movie (2024).flv"))
        )


if __name__ == "__main__":
    unittest.main()
