import os
import shutil
import tempfile
import time
import unittest
from unittest.mock import patch

from flask import Flask

import gui.core.jobs as jobs
import gui.core.persistence as persistence
import gui.core.utils as utils
from gui.api.project_api import project_api
from gui.core.cleanup import build_cleanup_preview, clear_cleanup_caches
from gui.core.helpers import job_queue
from gui.core.jobs import get_claimed_cleanup_scopes
from gui.core.trash import TrashError, send_to_trash


def _write_file(path: str, content: bytes, mtime: float | None = None) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(content)
    if mtime is not None:
        os.utime(path, (mtime, mtime))
    return path


class TestCleanupProjectsE1(unittest.TestCase):
    def setUp(self):
        clear_cleanup_caches()
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = os.path.realpath(self.temp_dir.name)
        self.inbox = os.path.join(self.root, "inbox")
        self.outbox = os.path.join(self.root, "outbox")
        self.nas = os.path.join(self.root, "nas")
        os.makedirs(os.path.join(self.nas, "Filme"), exist_ok=True)
        os.makedirs(os.path.join(self.nas, "Serien"), exist_ok=True)
        os.makedirs(self.inbox, exist_ok=True)
        os.makedirs(self.outbox, exist_ok=True)

        self.app = Flask(__name__)
        self.app.register_blueprint(project_api, url_prefix="/api")
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

        self._orig_active_jobs = dict(jobs.active_jobs)
        jobs.active_jobs.clear()
        with job_queue.mutex:
            self._orig_queue_items = list(job_queue.queue)
            job_queue.queue.clear()
        self._set_mock_settings(self._base_settings())

    def tearDown(self):
        clear_cleanup_caches()
        jobs.active_jobs.clear()
        jobs.active_jobs.update(self._orig_active_jobs)
        with job_queue.mutex:
            job_queue.queue.clear()
            job_queue.queue.extend(self._orig_queue_items)
        persistence._MOCK_SETTINGS = None
        utils._MOCK_SETTINGS = None
        self.temp_dir.cleanup()

    def _base_settings(self, **overrides):
        cfg = {
            "inbox_dir": self.inbox,
            "outbox_dir": self.outbox,
            "nas_root": self.nas,
            "media_server": "emby",
            "storage_targets": [
                {"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}
            ],
            "sync_categories": [
                {"id": "movies", "name": "Filme", "nas_sub": "/Filme", "type": "movie"},
                {"id": "series", "name": "Serien", "nas_sub": "/Serien", "type": "series"},
            ],
        }
        cfg.update(overrides)
        return cfg

    def _set_mock_settings(self, cfg: dict):
        persistence._MOCK_SETTINGS = cfg
        utils._MOCK_SETTINGS = cfg

    # ------------------------------------------------------------------
    # E1-AK1: Symlink-, Confinement- & force=False-Haertung
    # ------------------------------------------------------------------
    def test_ak1_send_to_trash_blocks_intact_and_broken_symlinks(self):
        nas_file = _write_file(os.path.join(self.nas, "Filme", "real.mkv"), b"nas-video")
        intact_link = os.path.join(self.inbox, "link_to_nas.mkv")
        broken_link = os.path.join(self.inbox, "broken_offline.mkv")
        os.symlink(nas_file, intact_link)
        os.symlink(os.path.join(self.nas, "Filme", "offline_missing.mkv"), broken_link)

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root):
            with self.assertRaisesRegex(TrashError, "Symlink-Quarantäne"):
                send_to_trash(intact_link, force=False)
            with self.assertRaisesRegex(TrashError, "Symlink-Quarantäne"):
                send_to_trash(broken_link, force=False)

        self.assertTrue(os.path.exists(nas_file))
        self.assertTrue(os.path.islink(intact_link))
        self.assertTrue(os.path.islink(broken_link))

    def test_ak1_paths_clean_rejects_unsafe_paths_side_effect_free(self):
        legit = _write_file(os.path.join(self.inbox, "legit.txt"), b"keep-me")
        nas_file = _write_file(os.path.join(self.nas, "Filme", "secret.mkv"), b"nas")
        direct_link = os.path.join(self.inbox, "direct_link.mkv")
        os.symlink(nas_file, direct_link)
        link_dir = os.path.join(self.inbox, "link_dir")
        os.symlink(os.path.join(self.nas, "Filme"), link_dir)

        bad_paths = [
            "../nas/Filme/secret.mkv",
            "/etc/passwd",
            "bad\x00name.txt",
            ".medienwerkzeug-trash/old.mkv",
            "direct_link.mkv",
            "link_dir/secret.mkv",
        ]
        for bad in bad_paths:
            resp = self.client.post("/api/paths/clean", json={"inbox_files": ["legit.txt", bad], "output_files": []})
            self.assertEqual(resp.status_code, 400, f"Expected 400 for {bad!r}, got {resp.status_code}")
            self.assertTrue(os.path.exists(legit), f"Side-effect occurred on rejected batch with {bad!r}")
            self.assertTrue(os.path.exists(nas_file))

    def test_ak1_paths_clean_uses_force_false_and_cleans_os_dotfile_only_dirs(self):
        proj_dir = os.path.join(self.outbox, "Filme", "CleanMe (2024)")
        vid = _write_file(os.path.join(proj_dir, "CleanMe (2024).mkv"), b"video")
        _write_file(os.path.join(proj_dir, ".DS_Store"), b"ds")
        _write_file(os.path.join(proj_dir, "._CleanMe (2024).mkv"), b"ad")
        _write_file(os.path.join(proj_dir, "Thumbs.db"), b"th")
        # Symlink dir inside outbox must never be traversed or trashed
        sym_target = os.path.join(self.nas, "Filme", "KeepNasDir")
        os.makedirs(sym_target, exist_ok=True)
        sym_dir = os.path.join(self.outbox, "Filme", "LinkDir")
        os.symlink(sym_target, sym_dir)

        calls = []
        orig_send = send_to_trash

        def spy_send(p, force=False):
            calls.append((p, force))
            return orig_send(p, force=force)

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root), \
             patch("gui.api.project_api.trash.send_to_trash", side_effect=spy_send):
            resp = self.client.post("/api/paths/clean", json={
                "inbox_files": [],
                "output_files": ["Filme/CleanMe (2024)/CleanMe (2024).mkv"],
            })

        self.assertEqual(resp.status_code, 200, resp.get_json())
        self.assertTrue(all(force is False for _, force in calls), f"Expected force=False everywhere, got {calls}")
        self.assertFalse(os.path.exists(vid))
        self.assertFalse(os.path.exists(proj_dir), "OS-dotfile-only dir should be moved to quarantine")
        self.assertTrue(os.path.islink(sym_dir), "Symlink directory must not be touched")
        self.assertTrue(os.path.isdir(sym_target))

    # ------------------------------------------------------------------
    # E1-AK2: Lock-freie Queue-Schnappschuesse, Job-Sperren & TOCTOU/require_synced
    # ------------------------------------------------------------------
    def test_ak2_lock_free_snapshot_no_io_under_locks(self):
        from gui.core.helpers import job_queue

        jobs.active_jobs["j1"] = {
            "id": "j1",
            "status": "running",
            "params": {"project_name": "InboxProj", "show_name": "Dark"},
            "manifest": {},
        }
        with patch("gui.core.utils.load_settings", side_effect=AssertionError("load_settings called under lock")), \
             patch("os.path.realpath", side_effect=AssertionError("realpath called under lock")):
            snaps = jobs._snapshot_jobs_for_claims()
        self.assertEqual(len(snaps), 1)
        self.assertFalse(job_queue.mutex.locked())
        self.assertFalse(jobs.active_jobs_lock.locked())

    def test_ak2_bidirectional_job_locks_and_series_normalization(self):
        now = time.time() - 10
        # Outbox series "Dark (2017)" & movie "Dune (2021)" synced on NAS
        _write_file(os.path.join(self.outbox, "Serien", "Dark (2017)", "Staffel 1", "Ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(self.nas, "Serien", "Dark (2017)", "Staffel 1", "Ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(self.outbox, "Filme", "Dune (2021)", "Dune (2021).mkv"), b"dune", now)
        _write_file(os.path.join(self.nas, "Filme", "Dune (2021)", "Dune (2021).mkv"), b"dune", now)
        _write_file(os.path.join(self.inbox, "ActiveInbox", "sample.mkv"), b"s")
        _write_file(os.path.join(self.inbox, "ToolInbox", "a.txt"), b"x")

        jobs.active_jobs["tv_premanifest"] = {
            "id": "tv_premanifest",
            "status": "queued",
            "params": {"project_name": "ActiveInbox", "show_name": "Dark"},
            "manifest": {},
        }
        jobs.active_jobs["tool_outbox"] = {
            "id": "tool_outbox",
            "status": "paused",
            "params": {
                "media_type": "tool_manual_sync",
                "project_name": os.path.join(self.outbox, "Filme", "Dune (2021)"),
            },
            "manifest": {},
        }
        jobs.active_jobs["tool_inbox"] = {
            "id": "tool_inbox",
            "status": "pausing",
            "params": {"project_name": os.path.join(self.inbox, "ToolInbox")},
            "manifest": {},
        }

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            preview = build_cleanup_preview(settings=self._base_settings())

        by_out_title = {p["title"]: p for p in preview["outbox_projects"]}
        self.assertEqual(by_out_title["Dark (2017)"]["status"], "in_progress")
        self.assertTrue(by_out_title["Dark (2017)"]["locked"])
        self.assertFalse(by_out_title["Dark (2017)"]["preselected"])
        self.assertEqual(by_out_title["Dune (2021)"]["status"], "in_progress")
        self.assertTrue(by_out_title["Dune (2021)"]["locked"])

        by_in_title = {p["title"]: p for p in preview["inbox_projects"]}
        self.assertEqual(by_in_title["ActiveInbox"]["status"], "in_progress")
        self.assertEqual(by_in_title["ToolInbox"]["status"], "in_progress")

        # Pre-check 409 on locked Dark (2017) & ActiveInbox
        r1 = self.client.post("/api/paths/clean", json={"output_files": ["Serien/Dark (2017)/Staffel 1/Ep1.mkv"]})
        self.assertEqual(r1.status_code, 409)
        r2 = self.client.post("/api/paths/clean", json={"inbox_files": ["ActiveInbox/sample.mkv"]})
        self.assertEqual(r2.status_code, 409)

        # __inbox_recursive__ locks all inbox items; pre-manifest movie year & manifest entries lock outbox
        jobs.active_jobs["rec"] = {"id": "rec", "status": "cancelling", "params": {"project_name": "__inbox_recursive__"}}
        jobs.active_jobs["mv_year"] = {
            "id": "mv_year",
            "status": "queued",
            "params": {"movie_name": "Arrival (2016)", "nfo_overrides": {"movie": {"year": "2016"}}},
            "manifest": {},
        }
        jobs.active_jobs["mv_manifest"] = {
            "id": "mv_manifest",
            "status": "running",
            "params": {},
            "manifest": {"ep1.mkv": {"dest_dir_outbox": os.path.join(self.outbox, "Serien", "ManifestShow", "Staffel 2", "Ep1")}},
        }
        scopes = get_claimed_cleanup_scopes(self.inbox, self.outbox, settings=self._base_settings())
        self.assertTrue(scopes["inbox_lock_all"])
        self.assertIn("filme/arrival (2016)", scopes["outbox_rel_prefixes_lower"])
        self.assertNotIn("filme/arrival (2016) (2016)", scopes["outbox_rel_prefixes_lower"])
        self.assertIn("serien/manifestshow", scopes["outbox_rel_prefixes_lower"])

    def test_ak2_toctou_loop_recheck_and_require_synced(self):
        now = time.time() - 10
        f1 = _write_file(os.path.join(self.inbox, "JunkA", "a.txt"), b"a")
        f2 = _write_file(os.path.join(self.inbox, "JunkB", "b.txt"), b"b")
        unproc = _write_file(os.path.join(self.inbox, "Unproc", "movie.mkv"), b"raw-video")

        # require_synced=True blocks unprocessed file with 409
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            resp_req = self.client.post("/api/paths/clean", json={
                "inbox_files": ["Unproc/movie.mkv"],
                "output_files": [],
                "require_synced": True,
            })
        self.assertEqual(resp_req.status_code, 409)
        self.assertTrue(os.path.exists(unproc))

        # Mid-loop TOCTOU: job claims JunkB right after JunkA is trashed
        orig_send = send_to_trash

        def race_send(path_arg, force=False):
            res = orig_send(path_arg, force=force)
            if os.path.basename(path_arg) == "a.txt":
                jobs.active_jobs["race"] = {"id": "race", "status": "running", "params": {"project_name": "JunkB"}}
            return res

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root), \
             patch("gui.api.project_api.trash.send_to_trash", side_effect=race_send):
            resp = self.client.post("/api/paths/clean", json={
                "inbox_files": ["JunkA/a.txt", "JunkB/b.txt"],
                "output_files": [],
                "require_synced": True,
            })

        self.assertEqual(resp.status_code, 409)
        body = resp.get_json()
        self.assertEqual(body["deleted_files"], ["inbox/JunkA/a.txt"])
        self.assertFalse(os.path.exists(f1))
        self.assertTrue(os.path.exists(f2), "TOCTOU re-check must protect JunkB")

    # ------------------------------------------------------------------
    # E1-AK3: Live-NAS-Verifikation, Multi-Segment-Cat, Mount-Gate & Cloud F2
    # ------------------------------------------------------------------
    def test_ak3_live_nas_verification_edges_and_cloud_f2(self):
        now = time.time() - 20
        os.makedirs(os.path.join(self.nas, "CustomMovies"), exist_ok=True)

        cfg = self._base_settings(
            storage_targets=[
                {"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True},
            ],
            sync_categories=[
                {
                    "id": "deep_movies",
                    "name": "Medien Filme",
                    "nas_sub": "/Medien/Filme",
                    "type": "movie",
                    "targets": {"nas": "CustomMovies"},
                },
                {"id": "movies", "name": "Filme", "nas_sub": "/Filme", "type": "movie"},
            ],
        )
        self._set_mock_settings(cfg)
        os.makedirs(os.path.join(self.nas, "Medien", "Filme"), exist_ok=True)

        # 1. Synced movie via target-override + AppleDouble/DS_Store ignored + companion size > 0 differs
        _write_file(os.path.join(self.outbox, "Medien", "Filme", "Inception (2010)", "Inception.mkv"), b"12345678", now)
        _write_file(os.path.join(self.outbox, "Medien", "Filme", "Inception (2010)", "Inception.nfo"), b"<movie/>", now)
        _write_file(os.path.join(self.outbox, "Medien", "Filme", "Inception (2010)", "._Inception.mkv"), b"ad", now)
        _write_file(os.path.join(self.outbox, "Medien", "Filme", "Inception (2010)", ".DS_Store"), b"ds", now)
        _write_file(os.path.join(self.nas, "CustomMovies", "Inception (2010)", "Inception.mkv"), b"12345678", now + 1.5)
        _write_file(os.path.join(self.nas, "CustomMovies", "Inception (2010)", "Inception.nfo"), b"<movie>curated</movie>", now)

        # 2. Mtime mismatch > 2.0s -> incomplete
        _write_file(os.path.join(self.outbox, "Filme", "MtimeDiff (2020)", "m.mkv"), b"abcd", now)
        _write_file(os.path.join(self.nas, "Filme", "MtimeDiff (2020)", "m.mkv"), b"abcd", now + 10.0)

        # 3. Rsync temp file on NAS -> incomplete
        _write_file(os.path.join(self.outbox, "Filme", "RsyncTmp (2020)", "r.mkv"), b"abcd", now)
        _write_file(os.path.join(self.nas, "Filme", "RsyncTmp (2020)", "r.mkv"), b"abcd", now)
        _write_file(os.path.join(self.nas, "Filme", "RsyncTmp (2020)", ".r.mkv.Ab12Cd"), b"tmp", now)

        # 4. Error job in active_jobs -> incomplete
        _write_file(os.path.join(self.outbox, "Filme", "FailedJob (2020)", "f.mkv"), b"abcd", now)
        _write_file(os.path.join(self.nas, "Filme", "FailedJob (2020)", "f.mkv"), b"abcd", now)
        jobs.active_jobs["err1"] = {
            "id": "err1",
            "status": "error",
            "params": {"movie_name": "FailedJob (2020)"},
            "manifest": {},
        }

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            preview = build_cleanup_preview(settings=cfg)

        by_title = {p["title"]: p for p in preview["outbox_projects"]}
        self.assertEqual(preview["nas_state"], "connected")
        self.assertEqual(by_title["Inception (2010)"]["status"], "synced")
        self.assertTrue(by_title["Inception (2010)"]["preselected"])
        self.assertEqual(by_title["MtimeDiff (2020)"]["status"], "incomplete")
        self.assertFalse(by_title["MtimeDiff (2020)"]["preselected"])
        self.assertEqual(by_title["RsyncTmp (2020)"]["status"], "incomplete")
        self.assertEqual(by_title["FailedJob (2020)"]["status"], "incomplete")

        # Offline NAS gate -> nothing synced or preselected
        offline_preview = build_cleanup_preview(
            settings=cfg,
            nas_health_fn=lambda _s: {"status": "connected_but_no_library_paths", "has_root": True},
        )
        self.assertEqual(offline_preview["nas_state"], "offline")
        self.assertTrue(all(not p["preselected"] and p["status"] != "synced" for p in offline_preview["outbox_projects"]))

        # F2 Cloud active -> nas_only_cloud_unverified, preselected=False
        cfg_cloud = dict(cfg)
        cfg_cloud["storage_targets"] = [
            {"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True},
            {"id": "pcloud", "type": "cloud", "rclone_remote": "pcloud:Medien", "enabled": True},
        ]
        self._set_mock_settings(cfg_cloud)
        clear_cleanup_caches()
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            cloud_preview = build_cleanup_preview(settings=cfg_cloud)
        c_by_title = {p["title"]: p for p in cloud_preview["outbox_projects"]}
        self.assertEqual(cloud_preview["cloud_targets_active"], ["pcloud"])
        self.assertEqual(c_by_title["Inception (2010)"]["status"], "nas_only_cloud_unverified")
        self.assertFalse(c_by_title["Inception (2010)"]["preselected"])

    # ------------------------------------------------------------------
    # E1-AK4 & E1-AK5: Projekt-Gruppierung, F5 show_metadata, Inbox & API-Vertraege
    # ------------------------------------------------------------------
    def test_ak4_series_grouping_f5_show_metadata_and_inbox_classification(self):
        now = time.time() - 15
        os.makedirs(os.path.join(self.nas, "Doku-Serien"), exist_ok=True)
        cfg = self._base_settings(
            sync_categories=[
                {"id": "movies", "name": "Filme", "nas_sub": "/Filme", "type": "movie"},
                {"id": "doku_series", "name": "Doku-Serien", "nas_sub": "/Doku-Serien", "type": "series"},
            ]
        )
        self._set_mock_settings(cfg)

        # Series with Staffel 1 synced, Staffel 2 local_only -> F5: show_metadata NOT preselected!
        show_out = os.path.join(self.outbox, "Doku-Serien", "Planet Erde")
        show_nas = os.path.join(self.nas, "Doku-Serien", "Planet Erde")
        _write_file(os.path.join(show_out, "tvshow.nfo"), b"<tvshow/>", now)
        _write_file(os.path.join(show_nas, "tvshow.nfo"), b"<tvshow/>", now)
        _write_file(os.path.join(show_out, "Staffel 1", "Ep1", "Ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(show_nas, "Staffel 1", "Ep1", "Ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(show_out, "Staffel 2", "Ep2", "Ep2.mkv"), b"ep2", now)

        # Inbox: Junk folder (only sample + txt) vs Unprocessed folder (main video + nfo)
        _write_file(os.path.join(self.inbox, "SampleRest", "movie-sample.mkv"), b"smp")
        _write_file(os.path.join(self.inbox, "SampleRest", "readme.txt"), b"txt")
        _write_file(os.path.join(self.inbox, "FreshMovie", "FreshMovie.mkv"), b"main-video")
        _write_file(os.path.join(self.inbox, "FreshMovie", "FreshMovie.nfo"), b"<movie/>")

        # GET without inbox/output defaults to BOTH
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            resp = self.client.get("/api/paths/preview_clean")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertIn("inbox_files", data)
        self.assertIn("output_files", data)

        series = next(p for p in data["outbox_projects"] if p["title"] == "Planet Erde")
        self.assertEqual(series["kind"], "series")
        seasons_by_title = {s["title"]: s for s in series["seasons"]}
        self.assertEqual(seasons_by_title["Staffel 1"]["status"], "synced")
        self.assertTrue(seasons_by_title["Staffel 1"]["preselected"])
        self.assertEqual(seasons_by_title["Staffel 2"]["status"], "local_only")
        self.assertFalse(seasons_by_title["Staffel 2"]["preselected"])
        self.assertEqual(series["show_metadata"]["status"], "synced")
        self.assertFalse(series["show_metadata"]["preselected"], "F5: show_metadata must wait until all seasons synced")

        # Now sync Staffel 2 -> show_metadata becomes preselected!
        _write_file(os.path.join(show_nas, "Staffel 2", "Ep2", "Ep2.mkv"), b"ep2", now)
        clear_cleanup_caches()
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            data2 = self.client.post("/api/paths/preview_clean", json={}).get_json()
        series2 = next(p for p in data2["outbox_projects"] if p["title"] == "Planet Erde")
        self.assertTrue(series2["show_metadata"]["preselected"])

        # Add unknown extra file on show root not on NAS -> show_metadata becomes local_only
        _write_file(os.path.join(show_out, "custom_notes.pdf"), b"pdf", now)
        clear_cleanup_caches()
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            data3 = self.client.post("/api/paths/preview_clean", json={}).get_json()
        series3 = next(p for p in data3["outbox_projects"] if p["title"] == "Planet Erde")
        self.assertEqual(series3["show_metadata"]["status"], "local_only")
        self.assertFalse(series3["show_metadata"]["preselected"])

        # Inbox classification
        in_by_title = {p["title"]: p for p in data["inbox_projects"]}
        self.assertEqual(in_by_title["SampleRest"]["status"], "junk")
        self.assertTrue(in_by_title["SampleRest"]["preselected"])
        self.assertEqual(in_by_title["FreshMovie"]["status"], "unprocessed")
        self.assertFalse(in_by_title["FreshMovie"]["preselected"])

    def test_ak5_quarantine_error_prefix_and_partial_deleted_files(self):
        _write_file(os.path.join(self.inbox, "ok.txt"), b"1")
        _write_file(os.path.join(self.inbox, "fail.txt"), b"2")

        def partial_fail(path_arg, force=False):
            if os.path.basename(path_arg) == "fail.txt":
                raise RuntimeError("Disk full")
            return True

        with patch("gui.api.project_api.trash.send_to_trash", side_effect=partial_fail):
            resp = self.client.post("/api/paths-clean", json={"inbox_files": ["ok.txt", "fail.txt"], "output_files": []})
        self.assertEqual(resp.status_code, 500)
        body = resp.get_json()
        self.assertIn("Quarantäne-Fehler bei inbox/fail.txt: Disk full", body["error"])
        self.assertEqual(body["deleted_files"], ["inbox/ok.txt"])
        self.assertEqual(body["deleted_dirs"], [])

    # ------------------------------------------------------------------
    # Regressionen: TOCTOU Confinement (Phase B/C), Case-Sensitivity,
    # NAS 0-Byte/OSError, F5 Symlink-/Empty-Seasons, Phase-C Claims,
    # Queue-only, Multi-NAS & Health-Cache
    # ------------------------------------------------------------------
    def test_regression_toctou_parent_symlink_swap_phase_b_and_phase_c(self):
        # Phase B: intermediate directory swapped to NAS symlink after first file move
        _write_file(os.path.join(self.inbox, "DirA", "a.txt"), b"a")
        dir_b = os.path.join(self.inbox, "DirB")
        _write_file(os.path.join(dir_b, "b.txt"), b"b")
        nas_b = _write_file(os.path.join(self.nas, "Filme", "b.txt"), b"nas-secret")
        orig_send = send_to_trash

        def swap_parent_phase_b(path_arg, force=False):
            res = orig_send(path_arg, force=force)
            if os.path.basename(path_arg) == "a.txt":
                shutil.rmtree(dir_b)
                os.symlink(os.path.join(self.nas, "Filme"), dir_b)
            return res

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root), \
             patch("gui.api.project_api.trash.send_to_trash", side_effect=swap_parent_phase_b):
            resp = self.client.post("/api/paths/clean", json={"inbox_files": ["DirA/a.txt", "DirB/b.txt"], "output_files": []})

        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.get_json()["deleted_files"], ["inbox/DirA/a.txt"])
        self.assertTrue(os.path.exists(nas_b), "NAS file must never be trashed via mid-loop parent symlink swap")
        os.unlink(dir_b)

        # Phase C: parent directory of empty sibling subdirs swapped to NAS symlink mid-walk
        parent_dir = os.path.join(self.inbox, "Parent")
        _write_file(os.path.join(parent_dir, "SubA", "a.txt"), b"a")
        _write_file(os.path.join(parent_dir, "SubB", "b.txt"), b"b")
        nas_sub_b = os.path.join(self.nas, "Filme", "SubB")
        os.makedirs(nas_sub_b, exist_ok=True)

        def swap_parent_phase_c(path_arg, force=False):
            res = orig_send(path_arg, force=force)
            if os.path.basename(path_arg) == "SubA":
                shutil.rmtree(parent_dir)
                os.symlink(os.path.join(self.nas, "Filme"), parent_dir)
            return res

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root), \
             patch("gui.api.project_api.trash.send_to_trash", side_effect=swap_parent_phase_c):
            resp_c = self.client.post("/api/paths/clean", json={"inbox_files": ["Parent/SubA/a.txt", "Parent/SubB/b.txt"], "output_files": []})

        self.assertEqual(resp_c.status_code, 400)
        self.assertTrue(os.path.isdir(nas_sub_b), "NAS directory must never be trashed via Phase C parent symlink swap")

    def test_regression_require_synced_is_case_sensitive_on_linux(self):
        now = time.time() - 10
        _write_file(os.path.join(self.outbox, "Filme", "CaseFilm", "Movie.mkv"), b"vid", now)
        _write_file(os.path.join(self.nas, "Filme", "CaseFilm", "Movie.mkv"), b"vid", now)
        unsynced_out = _write_file(os.path.join(self.outbox, "Filme", "casefilm", "movie.mkv"), b"other", now)

        _write_file(os.path.join(self.inbox, "JunkCase", "a.txt"), b"junk")
        unproc_in = _write_file(os.path.join(self.inbox, "junkcase", "a.txt"), b"keep")
        _write_file(os.path.join(self.inbox, "junkcase", "main.mkv"), b"video")

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            r_out = self.client.post("/api/paths/clean", json={"output_files": ["Filme/casefilm/movie.mkv"], "require_synced": True})
            r_in = self.client.post("/api/paths/clean", json={"inbox_files": ["junkcase/a.txt"], "require_synced": True})

        self.assertEqual(r_out.status_code, 409)
        self.assertTrue(os.path.exists(unsynced_out))
        self.assertEqual(r_in.status_code, 409)
        self.assertTrue(os.path.exists(unproc_in))

    def test_regression_phase_c_claim_conflict_returns_409_and_skips_preexisting_claim(self):
        already = os.path.join(self.inbox, "AlreadyClaimed")
        os.makedirs(already, exist_ok=True)
        jobs.active_jobs["pre"] = {"id": "pre", "status": "running", "params": {"project_name": "AlreadyClaimed"}}

        _write_file(os.path.join(self.inbox, "DirA", "a.txt"), b"a")
        dir_b = os.path.join(self.inbox, "DirB")
        _write_file(os.path.join(dir_b, "b.txt"), b"b")
        orig_send = send_to_trash

        def claim_dir_b_in_phase_c(path_arg, force=False):
            res = orig_send(path_arg, force=force)
            if os.path.basename(path_arg) == "DirA":
                jobs.active_jobs["phase_c"] = {"id": "phase_c", "status": "queued", "params": {"project_name": "DirB"}}
            return res

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root), \
             patch("gui.api.project_api.trash.send_to_trash", side_effect=claim_dir_b_in_phase_c):
            resp = self.client.post("/api/paths/clean", json={"inbox_files": ["DirA/a.txt", "DirB/b.txt"], "output_files": []})

        self.assertEqual(resp.status_code, 409)
        body = resp.get_json()
        self.assertEqual(body["deleted_files"], ["inbox/DirA/a.txt", "inbox/DirB/b.txt"])
        self.assertEqual(body["deleted_dirs"], ["inbox/DirA"])
        self.assertTrue(os.path.isdir(dir_b), "Newly claimed DirB must stay intact")
        self.assertTrue(os.path.isdir(already), "Pre-existing claimed dir must stay intact")

        # Without a new Phase-C claim, pre-existing claimed empty dir is silently skipped -> HTTP 200
        jobs.active_jobs.pop("phase_c", None)
        _write_file(os.path.join(self.inbox, "DirC", "c.txt"), b"c")
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root):
            resp_ok = self.client.post("/api/paths/clean", json={"inbox_files": ["DirC/c.txt"], "output_files": []})
        self.assertEqual(resp_ok.status_code, 200)
        self.assertTrue(os.path.isdir(already))

    def test_regression_nas_extra_zero_byte_video_and_listdir_error(self):
        now = time.time() - 10
        # 1. Extra 0-byte video directly in NAS movie folder
        _write_file(os.path.join(self.outbox, "Filme", "ZeroDirect (2024)", "main.mkv"), b"ok-vid", now)
        _write_file(os.path.join(self.nas, "Filme", "ZeroDirect (2024)", "main.mkv"), b"ok-vid", now)
        _write_file(os.path.join(self.nas, "Filme", "ZeroDirect (2024)", "extra_corrupt.mkv"), b"", now)

        # 2. Extra 0-byte video in nested NAS subfolder
        _write_file(os.path.join(self.outbox, "Filme", "ZeroNested (2024)", "main.mkv"), b"ok-vid", now)
        _write_file(os.path.join(self.nas, "Filme", "ZeroNested (2024)", "main.mkv"), b"ok-vid", now)
        _write_file(os.path.join(self.nas, "Filme", "ZeroNested (2024)", "Extras", "broken.mp4"), b"", now)

        # 3. Unreadable NAS folder (os.listdir raises PermissionError)
        _write_file(os.path.join(self.outbox, "Filme", "ErrList (2024)", "main.mkv"), b"ok-vid", now)
        err_nas_dir = os.path.join(self.nas, "Filme", "ErrList (2024)")
        _write_file(os.path.join(err_nas_dir, "main.mkv"), b"ok-vid", now)

        real_listdir = os.listdir

        def failing_listdir(p):
            if os.path.realpath(p) == os.path.realpath(err_nas_dir):
                raise PermissionError("EACCES simulated")
            return real_listdir(p)

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.cleanup.os.listdir", side_effect=failing_listdir):
            preview = build_cleanup_preview(settings=self._base_settings())

        by_title = {p["title"]: p for p in preview["outbox_projects"]}
        for name in ("ZeroDirect (2024)", "ZeroNested (2024)", "ErrList (2024)"):
            self.assertEqual(by_title[name]["status"], "incomplete", f"{name} must be incomplete")
            self.assertFalse(by_title[name]["preselected"], f"{name} must not be preselected")

    def test_regression_f5_preserves_symlink_only_and_empty_seasons(self):
        now = time.time() - 10
        nas_dummy = _write_file(os.path.join(self.nas, "Filme", "dummy.mkv"), b"d", now)

        # Series 1: Staffel 1 synced, Staffel 2 contains ONLY a symlink
        s1_out = os.path.join(self.outbox, "Serien", "SymShow")
        s1_nas = os.path.join(self.nas, "Serien", "SymShow")
        _write_file(os.path.join(s1_out, "tvshow.nfo"), b"<tvshow/>", now)
        _write_file(os.path.join(s1_nas, "tvshow.nfo"), b"<tvshow/>", now)
        _write_file(os.path.join(s1_out, "Staffel 1", "ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(s1_nas, "Staffel 1", "ep1.mkv"), b"ep1", now)
        os.makedirs(os.path.join(s1_out, "Staffel 2"), exist_ok=True)
        os.symlink(nas_dummy, os.path.join(s1_out, "Staffel 2", "ep2.mkv"))

        # Series 2: Staffel 1 synced, Staffel 2 is empty (only .DS_Store)
        s2_out = os.path.join(self.outbox, "Serien", "EmptyShow")
        s2_nas = os.path.join(self.nas, "Serien", "EmptyShow")
        _write_file(os.path.join(s2_out, "tvshow.nfo"), b"<tvshow/>", now)
        _write_file(os.path.join(s2_nas, "tvshow.nfo"), b"<tvshow/>", now)
        _write_file(os.path.join(s2_out, "Staffel 1", "ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(s2_nas, "Staffel 1", "ep1.mkv"), b"ep1", now)
        _write_file(os.path.join(s2_out, "Staffel 2", ".DS_Store"), b"ds", now)

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            preview = build_cleanup_preview(settings=self._base_settings())

        by_title = {p["title"]: p for p in preview["outbox_projects"]}

        sym_seasons = {s["title"]: s for s in by_title["SymShow"]["seasons"]}
        self.assertIn("Staffel 2", sym_seasons)
        self.assertEqual(sym_seasons["Staffel 2"]["status"], "incomplete")
        self.assertFalse(sym_seasons["Staffel 2"]["preselected"])
        self.assertFalse(by_title["SymShow"]["show_metadata"]["preselected"])

        empty_seasons = {s["title"]: s for s in by_title["EmptyShow"]["seasons"]}
        self.assertIn("Staffel 2", empty_seasons)
        self.assertEqual(empty_seasons["Staffel 2"]["status"], "empty_dir")
        self.assertTrue(empty_seasons["Staffel 2"]["preselected"])
        self.assertEqual(len(empty_seasons["Staffel 2"]["files"]), 1)
        self.assertEqual(empty_seasons["Staffel 2"]["files"][0]["rel_path"], "Serien/EmptyShow/Staffel 2")
        self.assertFalse(by_title["EmptyShow"]["show_metadata"]["preselected"])

    def test_regression_queue_only_jobs_multi_nas_targets_and_health_cache(self):
        now = time.time() - 10
        # 1. Queue-only job (not in active_jobs) locks inbox & outbox series
        _write_file(os.path.join(self.inbox, "QueuedInbox", "note.txt"), b"x")
        _write_file(os.path.join(self.outbox, "Serien", "Dark (2017)", "Staffel 1", "ep1.mkv"), b"ep", now)
        _write_file(os.path.join(self.nas, "Serien", "Dark (2017)", "Staffel 1", "ep1.mkv"), b"ep", now)
        job_queue.put({"task_id": "q_only", "params": {"project_name": "QueuedInbox", "show_name": "Dark"}})

        scopes = get_claimed_cleanup_scopes(self.inbox, self.outbox, settings=self._base_settings())
        self.assertIn("queuedinbox", scopes["inbox_top_names_lower"])
        self.assertEqual(self.client.post("/api/paths/clean", json={"inbox_files": ["QueuedInbox/note.txt"]}).status_code, 409)
        self.assertEqual(self.client.post("/api/paths/clean", json={"output_files": ["Serien/Dark (2017)/Staffel 1/ep1.mkv"]}).status_code, 409)
        with job_queue.mutex:
            job_queue.queue.clear()

        # 2. Multi-NAS targets: synced on nas1 only -> incomplete; synced on both -> synced
        nas2 = os.path.join(self.root, "nas2")
        os.makedirs(os.path.join(nas2, "Filme"), exist_ok=True)
        cfg_multi = self._base_settings(storage_targets=[
            {"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True},
            {"id": "nas2", "type": "nas", "root_path": nas2, "enabled": True},
        ])
        _write_file(os.path.join(self.outbox, "Filme", "Multi (2024)", "m.mkv"), b"data", now)
        _write_file(os.path.join(self.nas, "Filme", "Multi (2024)", "m.mkv"), b"data", now)

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            p1 = build_cleanup_preview(settings=cfg_multi, scan_inbox=False)
        m1 = next(p for p in p1["outbox_projects"] if p["title"] == "Multi (2024)")
        self.assertEqual(m1["status"], "incomplete")
        self.assertFalse(m1["preselected"])

        _write_file(os.path.join(nas2, "Filme", "Multi (2024)", "m.mkv"), b"data", now)
        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            p2 = build_cleanup_preview(settings=cfg_multi, scan_inbox=False)
        m2 = next(p for p in p2["outbox_projects"] if p["title"] == "Multi (2024)")
        self.assertEqual(m2["status"], "synced")
        self.assertTrue(m2["preselected"])

        # 3. Config-keyed NAS health cache: same config hits cache; changed config & clear_cleanup_caches miss
        clear_cleanup_caches()
        with patch("gui.core.cleanup.check_nas_connection_details", return_value={"status": "connected", "has_root": True}) as mock_health:
            build_cleanup_preview(settings=self._base_settings(), scan_inbox=False, scan_output=False)
            build_cleanup_preview(settings=self._base_settings(), scan_inbox=False, scan_output=False)
            self.assertEqual(mock_health.call_count, 1)

            cfg_changed = self._base_settings(nas_root=nas2, storage_targets=[{"id": "nas", "type": "nas", "root_path": nas2, "enabled": True}])
            build_cleanup_preview(settings=cfg_changed, scan_inbox=False, scan_output=False)
            self.assertEqual(mock_health.call_count, 2)

            clear_cleanup_caches()
            build_cleanup_preview(settings=cfg_changed, scan_inbox=False, scan_output=False)
            self.assertEqual(mock_health.call_count, 3)

    # ------------------------------------------------------------------
    # #107b: Leere Ordnerhüllen (empty_dir) & Kategorie-Stammordner-Schutz
    # ------------------------------------------------------------------
    def test_107b_empty_dir_dragon_ball_and_category_root_protection(self):
        cfg = self._base_settings(
            sync_categories=[
                {"id": "movies", "name": "Filme", "nas_sub": "/Filme", "type": "movie"},
                {"id": "series", "name": "Serien", "nas_sub": "/Serien", "type": "series"},
                {"id": "dokus", "name": "Dokus", "nas_sub": "/Dokus", "type": "movie"},
                {"id": "dokus_single", "name": "Einzelne Dokus", "nas_sub": "/Dokus/Einzelne Dokus", "type": "movie"},
            ]
        )
        self._set_mock_settings(cfg)

        db_root = os.path.join(self.outbox, "Serien", "Dragon Ball (1986)")
        db_s1 = os.path.join(db_root, "Staffel 1")
        _write_file(os.path.join(db_s1, ".DS_Store"), b"ds1")
        _write_file(os.path.join(db_root, ".DS_Store"), b"ds0")
        _write_file(os.path.join(self.outbox, "Serien", "Leere Serie", ".DS_Store"), b"ds2")
        os.makedirs(os.path.join(self.outbox, "Filme", "Leerer Film (2024)"), exist_ok=True)
        filme_cat_ds = _write_file(os.path.join(self.outbox, "Filme", ".DS_Store"), b"dsf")
        dokus_sub_ds = _write_file(os.path.join(self.outbox, "Dokus", "Einzelne Dokus", ".DS_Store"), b"dsd")
        inbox_empty = os.path.join(self.inbox, "LeererOrdner")
        os.makedirs(inbox_empty, exist_ok=True)

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            preview = build_cleanup_preview(settings=cfg)

        out_titles = {p["title"]: p for p in preview["outbox_projects"]}
        for protected in ("Filme", "Dokus", "Einzelne Dokus", "Serien"):
            self.assertNotIn(protected, out_titles)

        db = out_titles["Dragon Ball (1986)"]
        self.assertEqual(db["status"], "empty_dir")
        self.assertTrue(db["preselected"])
        self.assertEqual(len(db["seasons"]), 1)
        s1 = db["seasons"][0]
        self.assertEqual(s1["status"], "empty_dir")
        self.assertTrue(s1["preselected"])
        self.assertEqual(s1["files"][0]["rel_path"], "Serien/Dragon Ball (1986)/Staffel 1")
        self.assertTrue(s1["files"][0]["is_dir"])

        empty_series = out_titles["Leere Serie"]
        self.assertEqual(empty_series["status"], "empty_dir")
        self.assertTrue(empty_series["preselected"])
        self.assertEqual(empty_series["files"][0]["rel_path"], "Serien/Leere Serie")

        empty_movie = out_titles["Leerer Film (2024)"]
        self.assertEqual(empty_movie["status"], "empty_dir")
        self.assertTrue(empty_movie["preselected"])
        self.assertEqual(empty_movie["files"][0]["rel_path"], "Filme/Leerer Film (2024)")

        in_titles = {p["title"]: p for p in preview["inbox_projects"]}
        self.assertEqual(in_titles["LeererOrdner"]["status"], "empty_dir")
        self.assertTrue(in_titles["LeererOrdner"]["preselected"])
        self.assertEqual(in_titles["LeererOrdner"]["files"][0]["rel_path"], "LeererOrdner")

        # Offline NAS still classifies empty_dir as empty_dir & preselected=True
        offline_preview = build_cleanup_preview(
            settings=cfg,
            nas_health_fn=lambda _s: {"status": "offline", "has_root": True},
        )
        off_out = {p["title"]: p for p in offline_preview["outbox_projects"]}
        self.assertEqual(off_out["Dragon Ball (1986)"]["status"], "empty_dir")
        self.assertTrue(off_out["Dragon Ball (1986)"]["preselected"])
        self.assertEqual(off_out["Leere Serie"]["status"], "empty_dir")
        self.assertEqual(off_out["Leerer Film (2024)"]["status"], "empty_dir")

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}), \
             patch("gui.core.trash._get_mount_point", return_value=self.root):
            resp = self.client.post("/api/paths/clean", json={
                "inbox_files": ["LeererOrdner"],
                "output_files": ["Serien/Dragon Ball (1986)/Staffel 1"],
                "require_synced": True,
            })

        self.assertEqual(resp.status_code, 200, resp.get_json())
        body = resp.get_json()
        self.assertEqual(body["deleted_files"], [])
        self.assertIn("inbox/LeererOrdner", body["deleted_dirs"])
        self.assertIn("output/Serien/Dragon Ball (1986)/Staffel 1", body["deleted_dirs"])
        self.assertIn("output/Serien/Dragon Ball (1986)", body["deleted_dirs"])
        self.assertFalse(os.path.exists(db_s1))
        self.assertFalse(os.path.exists(db_root))
        self.assertFalse(os.path.exists(inbox_empty))
        self.assertTrue(os.path.isdir(os.path.join(self.outbox, "Serien")))
        self.assertTrue(os.path.exists(filme_cat_ds))
        self.assertTrue(os.path.exists(dokus_sub_ds))

    def test_107b_category_root_rejected_400_and_toctou_nonempty_dir_blocked_409(self):
        cfg = self._base_settings(
            sync_categories=[
                {"id": "movies", "name": "Filme", "nas_sub": "/Filme", "type": "movie"},
                {"id": "series", "name": "Serien", "nas_sub": "/Serien", "type": "series"},
                {"id": "dokus", "name": "Dokus", "nas_sub": "/Dokus", "type": "movie"},
                {"id": "dokus_single", "name": "Einzelne Dokus", "nas_sub": "/Dokus/Einzelne Dokus", "type": "movie"},
            ]
        )
        self._set_mock_settings(cfg)
        os.makedirs(os.path.join(self.outbox, "Filme"), exist_ok=True)
        os.makedirs(os.path.join(self.outbox, "Dokus", "Einzelne Dokus"), exist_ok=True)

        for cat_rel in ("Filme", "Dokus", "Dokus/Einzelne Dokus"):
            resp_cat = self.client.post("/api/paths/clean", json={"output_files": [cat_rel], "require_synced": False})
            self.assertEqual(resp_cat.status_code, 400)
            self.assertIn("Kategorie-Stammordner", resp_cat.get_json()["error"])

        s1_dir = os.path.join(self.outbox, "Serien", "Dragon Ball (1986)", "Staffel 1")
        _write_file(os.path.join(s1_dir, ".DS_Store"), b"ds")
        new_vid = _write_file(os.path.join(s1_dir, "Ep01.mkv"), b"real-video")

        with patch.dict(os.environ, {"MW_RUNTIME": "docker"}):
            resp_409 = self.client.post("/api/paths/clean", json={
                "output_files": ["Serien/Dragon Ball (1986)/Staffel 1"],
                "require_synced": False,
            })
        self.assertEqual(resp_409.status_code, 409)
        self.assertIn("nicht mehr leer", resp_409.get_json()["error"])
        self.assertTrue(os.path.exists(new_vid))


if __name__ == "__main__":
    unittest.main()
