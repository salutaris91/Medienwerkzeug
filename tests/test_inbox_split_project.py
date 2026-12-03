import os
import shutil
import tempfile
import unittest
from unittest.mock import patch

from gui.api import project_api
from gui.main import app


class TestInboxSplitProject(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.inbox_dir = os.path.join(self.temp_dir.name, "inbox")
        self.data_dir = os.path.join(self.temp_dir.name, "data")
        os.makedirs(self.inbox_dir, exist_ok=True)
        os.makedirs(self.data_dir, exist_ok=True)
        self.client = app.test_client()

        self.settings_patch = patch(
            "gui.api.project_api.load_settings",
            return_value={"inbox_dir": self.inbox_dir, "output_dir": self.temp_dir.name},
        )
        self.helpers_settings_patch = patch(
            "gui.core.helpers.load_settings",
            return_value={"inbox_dir": self.inbox_dir, "output_dir": self.temp_dir.name},
        )
        self.data_dir_patch = patch(
            "gui.api.project_api._get_inbox_codec_cache_path",
            return_value=os.path.join(self.data_dir, "inbox_codec_cache.json"),
        )
        self.claimed_patch = patch(
            "gui.core.jobs.get_claimed_inbox_top_folders",
            return_value=set(),
        )
        self.settings_patch.start()
        self.helpers_settings_patch.start()
        self.data_dir_patch.start()
        self.claimed_patch.start()
        project_api.invalidate_inbox_cache()

    def tearDown(self):
        project_api.invalidate_inbox_cache()
        self.claimed_patch.stop()
        self.data_dir_patch.stop()
        self.helpers_settings_patch.stop()
        self.settings_patch.stop()
        self.temp_dir.cleanup()

    def _write_file(self, rel_path, data=b"x", sparse_size=None):
        full_path = os.path.join(self.inbox_dir, rel_path)
        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        with open(full_path, "wb") as fh:
            if sparse_size is not None:
                fh.truncate(sparse_size)
            else:
                fh.write(data)
        return full_path

    def test_ak1_split_all_fast_furious_pack_quarantines_source_and_yields_movie_suggestions(self):
        pack_top = "TeFstadthFros1GrmnDLA3180BuRyx65u"
        release_sub = "The.Fast.and.the.Furious.1-7.German.DL.AC3.1080p.BluRay.x265-FuN"
        for idx in range(1, 8):
            self._write_file(f"{pack_top}/{release_sub}/funxd{idx}.mkv", b"video")
        self._write_file(f"{pack_top}/promo.URL", b"[InternetShortcut]\nURL=https://example.invalid\n")
        self._write_file(f"{pack_top}/{release_sub}/info.URL", b"[InternetShortcut]\n")

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc"):
            before = {s["project"]: s for s in project_api.get_inbox_suggestions(phase="full")}

        self.assertIn(pack_top, before)
        self.assertEqual(
            before[pack_top]["video_relpaths"],
            [f"{release_sub}/funxd{i}.mkv" for i in range(1, 8)],
        )
        self.assertEqual(
            before[pack_top]["video_filenames"],
            [f"funxd{i}.mkv" for i in range(1, 8)],
        )

        trashed = []

        def fake_trash(path, force=False):
            trashed.append((path, force))
            shutil.rmtree(path)

        with patch("gui.api.project_api.trash.send_to_trash", side_effect=fake_trash):
            resp = self.client.post(
                "/api/split-project-file",
                json={"project": pack_top, "split_all": True},
            )

        self.assertEqual(resp.status_code, 200)
        body = resp.get_json()
        expected_projects = [f"The Fast and the Furious - funxd{i}" for i in range(1, 8)]
        self.assertEqual(body["status"], "success")
        self.assertEqual(body["new_project"], expected_projects[0])
        self.assertEqual(body["new_projects"], expected_projects)
        self.assertTrue(body["source_quarantined"])
        self.assertEqual(len(trashed), 1)
        self.assertEqual(os.path.realpath(trashed[0][0]), os.path.realpath(os.path.join(self.inbox_dir, pack_top)))
        self.assertTrue(trashed[0][1])

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc"):
            after = {s["project"]: s for s in project_api.get_inbox_suggestions(phase="full")}

        self.assertEqual(set(after.keys()), set(expected_projects))
        for idx, proj in enumerate(expected_projects, start=1):
            entry = after[proj]
            self.assertEqual(entry["media_type"], "movie")
            self.assertEqual(entry["suggested_query"], "The Fast and the Furious")
            self.assertEqual(entry["video_filenames"], [f"funxd{idx}.mkv"])
            self.assertEqual(entry["video_relpaths"], [f"funxd{idx}.mkv"])

    def test_ak2_single_split_subfolder_companions_leaves_neighbor_video_and_quarantines_samples(self):
        proj = "Matrix.Trilogie.1080p"
        self._write_file(f"{proj}/Sub/funxd1.mkv", b"m1")
        self._write_file(f"{proj}/Sub/funxd1.de.srt", b"sub1")
        self._write_file(f"{proj}/Sub/funxd1-forced.srt", b"sub2")
        self._write_file(f"{proj}/Sub/funxd1-extended.mkv", b"m2")

        with patch("gui.api.project_api.trash.send_to_trash") as mock_trash:
            resp = self.client.post(
                "/api/split-project-file",
                json={"project": proj, "file_name": "Sub/funxd1.mkv"},
            )

        self.assertEqual(resp.status_code, 200)
        body = resp.get_json()
        self.assertEqual(body["status"], "success")
        self.assertFalse(body["source_quarantined"])
        mock_trash.assert_not_called()

        created_dir = os.path.join(self.inbox_dir, body["new_project"])
        self.assertEqual(
            sorted(os.listdir(created_dir)),
            ["funxd1-forced.srt", "funxd1.de.srt", "funxd1.mkv"],
        )
        self.assertTrue(os.path.isfile(os.path.join(self.inbox_dir, proj, "Sub", "funxd1-extended.mkv")))

        # Criterion-2 sample (< 300 MB without "sample" in name) + Sample/ subdir must still allow quarantine
        sample_proj = "Movie.Pack.1-2.1080p"
        self._write_file(f"{sample_proj}/part1.mkv", sparse_size=350 * 1024 * 1024)
        self._write_file(f"{sample_proj}/part2.mkv", sparse_size=360 * 1024 * 1024)
        self._write_file(f"{sample_proj}/trailer.mkv", sparse_size=40 * 1024 * 1024)
        self._write_file(f"{sample_proj}/Sample/preview.mkv", sparse_size=10 * 1024 * 1024)

        with patch("gui.api.project_api.trash.send_to_trash") as mock_trash:
            resp2 = self.client.post(
                "/api/split-project-file",
                json={"project": sample_proj, "split_all": True},
            )

        self.assertEqual(resp2.status_code, 200)
        body2 = resp2.get_json()
        self.assertEqual(len(body2["new_projects"]), 2)
        self.assertTrue(body2["source_quarantined"])
        mock_trash.assert_called_once()

    def test_ak2_single_video_project_backwards_compat_and_partial_failure_invalidates_cache(self):
        self._write_file("SplitProj/Ep01.mkv", b"ep1")
        project_api._inbox_cache_time = 9999999999.0

        with patch("gui.api.project_api.trash.send_to_trash") as mock_trash:
            resp = self.client.post(
                "/api/split-project-file",
                json={"project": "SplitProj", "file_name": "Ep01.mkv"},
            )
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.get_json()["source_quarantined"])
        self.assertEqual(project_api._inbox_cache_time, 0)
        mock_trash.assert_called_once()

        # Partial failure during split_all still invalidates cache after 1st move
        self._write_file("PartialPack/a.mkv", b"1")
        self._write_file("PartialPack/b.mkv", b"2")
        project_api._inbox_cache_time = 9999999999.0
        real_move = shutil.move
        call_count = {"n": 0}

        def flaky_move(src, dst):
            call_count["n"] += 1
            if call_count["n"] == 2:
                raise OSError("Simulated disk error")
            return real_move(src, dst)

        with patch("gui.api.project_api.shutil.move", side_effect=flaky_move):
            resp_fail = self.client.post(
                "/api/split-project-file",
                json={"project": "PartialPack", "split_all": True},
            )
        self.assertEqual(resp_fail.status_code, 500)
        self.assertEqual(project_api._inbox_cache_time, 0)

        # Partial failure INSIDE the first project (companion moved, main video fails) still invalidates cache
        self._write_file("FirstFailPack/a.de.srt", b"sub")
        self._write_file("FirstFailPack/a.mkv", b"vid1")
        self._write_file("FirstFailPack/b.mkv", b"vid2")
        project_api._inbox_cache_time = 9999999999.0
        moved_sources = []

        def fail_on_first_video(src, dst):
            if os.path.basename(src) == "a.mkv":
                raise OSError("Simulated failure on main video after companion move")
            moved_sources.append((src, dst))
            return real_move(src, dst)

        with patch("gui.api.project_api.shutil.move", side_effect=fail_on_first_video):
            resp_first_fail = self.client.post(
                "/api/split-project-file",
                json={"project": "FirstFailPack", "split_all": True},
            )
        self.assertEqual(resp_first_fail.status_code, 500)
        self.assertEqual(project_api._inbox_cache_time, 0)
        self.assertEqual([os.path.basename(s) for s, _ in moved_sources], ["a.de.srt"])
        self.assertTrue(os.path.isfile(moved_sources[0][1]))
        self.assertTrue(os.path.isfile(os.path.join(self.inbox_dir, "FirstFailPack", "a.mkv")))

    def test_ak2_getsize_failure_next_to_large_videos_aborts_without_sample_misclassification_or_quarantine(self):
        proj = "UnreadableSizePack"
        self._write_file(f"{proj}/part1.mkv", sparse_size=350 * 1024 * 1024)
        self._write_file(f"{proj}/part2.mkv", sparse_size=360 * 1024 * 1024)
        unreadable_video = self._write_file(f"{proj}/part3.mkv", sparse_size=370 * 1024 * 1024)
        real_getsize = os.path.getsize

        def flaky_getsize(path):
            if os.path.realpath(path) == os.path.realpath(unreadable_video):
                raise OSError("Simulated I/O error reading size")
            return real_getsize(path)

        with (
            patch("gui.api.project_api.os.path.getsize", side_effect=flaky_getsize),
            patch("gui.api.project_api.trash.send_to_trash") as mock_trash,
        ):
            resp = self.client.post(
                "/api/split-project-file",
                json={"project": proj, "split_all": True},
            )

        self.assertEqual(resp.status_code, 500)
        body = resp.get_json()
        self.assertEqual(body["status"], "error")
        self.assertIn("part3.mkv", body["error"])
        mock_trash.assert_not_called()
        for fname in ("part1.mkv", "part2.mkv", "part3.mkv"):
            self.assertTrue(os.path.isfile(os.path.join(self.inbox_dir, proj, fname)))

    def test_ak3_naming_one_word_titles_disc_subdir_suggested_query_and_case_collision(self):
        cases = [
            ("Fast Pack", "2.Fast.2.Furious.2003.German.1080p.mkv", "2.Fast.2.Furious.2003.German.1080p"),
            ("Nolan Collection", "Inception.2010.German.1080p.mkv", "Inception.2010.German.1080p"),
            ("Serien Pack", "Dark.S01E01.1080p.mkv", "Dark.S01E01.1080p"),
            ("Pack", "CD1/movie.mkv", "Pack - CD1 - movie"),
            (
                "TeFstadthFros1GrmnDLA3180BuRyx65u",
                "The.Fast.and.the.Furious.1-7.German.DL.AC3.1080p.BluRay.x265-FuN/fun2001.mkv",
                "The Fast and the Furious - fun2001",
            ),
        ]
        for project, rel_file, expected in cases:
            with self.subTest(project=project, rel_file=rel_file):
                self.assertEqual(
                    project_api._derive_split_project_base_name(project, rel_file),
                    expected,
                )

        # suggested_query protection in get_inbox_suggestions
        self._write_file("The Fast and the Furious - fun2001/fun2001.mkv", b"v1")
        self._write_file("2001 A Space Odyssey - disc1/disc1.mkv", b"v2")
        self._write_file("Breaking Bad - s01e01/s01e01.mkv", b"v3")
        long_folder = "The Chronicles of Narnia The Lion the Witch and the Wardrobe"
        self._write_file(f"{long_folder}/funxd1.mkv", b"v4")
        self._write_file("LooseMovie.2024.mkv", b"v5")

        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc"):
            by_proj = {s["project"]: s for s in project_api.get_inbox_suggestions(phase="full")}

        self.assertEqual(by_proj["The Fast and the Furious - fun2001"]["suggested_query"], "The Fast and the Furious")
        self.assertEqual(by_proj["The Fast and the Furious - fun2001"]["media_type"], "movie")
        self.assertEqual(by_proj["2001 A Space Odyssey - disc1"]["suggested_query"], "2001 A Space Odyssey")
        self.assertEqual(by_proj["2001 A Space Odyssey - disc1"]["media_type"], "movie")
        self.assertEqual(by_proj["Breaking Bad - s01e01"]["suggested_query"], "Breaking Bad")
        self.assertEqual(by_proj["Breaking Bad - s01e01"]["media_type"], "tv")
        self.assertEqual(by_proj[long_folder]["suggested_query"], long_folder)
        self.assertEqual(by_proj["LooseMovie.2024.mkv"]["video_relpaths"], [])

        # Case-insensitive collision resolution
        os.makedirs(os.path.join(self.inbox_dir, "the fast and the furious - funxd1"), exist_ok=True)
        self._write_file("The.Fast.and.the.Furious.1-2.1080p/funxd1.mkv", b"a")
        self._write_file("The.Fast.and.the.Furious.1-2.1080p/funxd2.mkv", b"b")
        with patch("gui.api.project_api.trash.send_to_trash"):
            resp = self.client.post(
                "/api/split-project-file",
                json={"project": "The.Fast.and.the.Furious.1-2.1080p", "split_all": True},
            )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            resp.get_json()["new_projects"],
            ["The Fast and the Furious - funxd1_1", "The Fast and the Furious - funxd2"],
        )

    def test_ak4_security_guards_temp_files_symlinks_and_job_claim_409(self):
        self._write_file("GuardPack/a.mkv", b"a")
        self._write_file("GuardPack/a_neu.mkv", b"tmp")
        self._write_file("GuardPack/a.mwtmp", b"tmp")
        self._write_file("GuardPack/a.part", b"tmp")
        self._write_file("GuardPack/notes.txt", b"txt")
        self._write_file("GuardPack/.hidden.mkv", b"hid")

        ext_dir = os.path.join(self.temp_dir.name, "outside")
        os.makedirs(ext_dir, exist_ok=True)
        ext_video = os.path.join(ext_dir, "outside.mkv")
        with open(ext_video, "wb") as fh:
            fh.write(b"ext")

        os.symlink(ext_dir, os.path.join(self.inbox_dir, "SymlinkProj"))
        os.symlink(ext_dir, os.path.join(self.inbox_dir, "GuardPack", "LinkSub"))
        os.symlink(ext_video, os.path.join(self.inbox_dir, "GuardPack", "link.mkv"))

        bad_requests = [
            {"project": "__inbox_recursive__", "file_name": "a.mkv"},
            {"project": "../outside", "file_name": "outside.mkv"},
            {"project": ".hidden", "file_name": "a.mkv"},
            {"project": "SymlinkProj", "file_name": "outside.mkv"},
            {"project": "", "split_all": True},
            {"project": "GuardPack", "split_all": True},  # only 1 valid non-sample video
            {"project": "GuardPack", "file_name": "../outside.mkv"},
            {"project": "GuardPack", "file_name": "Sub/../../outside.mkv"},
            {"project": "GuardPack", "file_name": "/etc/passwd"},
            {"project": "GuardPack", "file_name": "C:/video.mkv"},
            {"project": "GuardPack", "file_name": ".hidden.mkv"},
            {"project": "GuardPack", "file_name": "LinkSub/outside.mkv"},
            {"project": "GuardPack", "file_name": "link.mkv"},
            {"project": "GuardPack", "file_name": "a_neu.mkv"},
            {"project": "GuardPack", "file_name": "a.mwtmp"},
            {"project": "GuardPack", "file_name": "a.part"},
            {"project": "GuardPack", "file_name": "notes.txt"},
        ]
        for payload in bad_requests:
            with self.subTest(payload=payload):
                resp = self.client.post("/api/split-project-file", json=payload)
                self.assertEqual(resp.status_code, 400)
                self.assertEqual(resp.get_json()["status"], "error")

        # Original file still untouched
        self.assertTrue(os.path.isfile(os.path.join(self.inbox_dir, "GuardPack", "a.mkv")))

        # 404 on missing project / file
        self.assertEqual(
            self.client.post("/api/split-project-file", json={"project": "NoSuchProj", "split_all": True}).status_code,
            404,
        )
        self.assertEqual(
            self.client.post("/api/split-project-file", json={"project": "GuardPack", "file_name": "missing.mkv"}).status_code,
            404,
        )

        # 409 when claimed by active/queued/paused job (case-insensitive)
        self._write_file("BusyPack/m1.mkv", b"1")
        self._write_file("BusyPack/m2.mkv", b"2")
        with patch("gui.core.jobs.get_claimed_inbox_top_folders", return_value={"busypack"}):
            resp_409 = self.client.post(
                "/api/split-project-file",
                json={"project": "BusyPack", "split_all": True},
            )
        self.assertEqual(resp_409.status_code, 409)
        self.assertIn("Warteschlange", resp_409.get_json()["error"])
        self.assertTrue(os.path.isfile(os.path.join(self.inbox_dir, "BusyPack", "m1.mkv")))

        # Trash failure does not return HTTP 500 when moves already succeeded
        self._write_file("TrashErrPack/m1.mkv", b"1")
        self._write_file("TrashErrPack/m2.mkv", b"2")
        with patch("gui.api.project_api.trash.send_to_trash", side_effect=OSError("Permission denied")):
            resp_trash_err = self.client.post(
                "/api/split-project-file",
                json={"project": "TrashErrPack", "split_all": True},
            )
        self.assertEqual(resp_trash_err.status_code, 200)
        self.assertFalse(resp_trash_err.get_json()["source_quarantined"])


if __name__ == "__main__":
    unittest.main()
