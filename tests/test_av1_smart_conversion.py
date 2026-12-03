import json
import os
import tempfile
import unittest
from unittest.mock import patch

import gui.api.project_api as project_api
import gui.core.media as media


class TestMediaCodecDetection(unittest.TestCase):
    def test_get_video_codec_uses_non_attached_pic_selector_and_parses_output(self):
        cases = [
            ("av1\n", "av1"),
            ("  AV1,\n", "av1"),
            ("\nHEVC\npng\n", "hevc"),
            ("   \n  ", None),
        ]
        for raw_out, expected in cases:
            with self.subTest(raw_out=raw_out):
                with patch("gui.core.media.subprocess.check_output", return_value=raw_out) as mock_cmd:
                    result = media.get_video_codec("/tmp/movie.mkv")
                self.assertEqual(result, expected)
                cmd = mock_cmd.call_args.args[0]
                self.assertEqual(
                    cmd,
                    [
                        "ffprobe", "-v", "quiet",
                        "-show_entries", "stream=codec_name",
                        "-select_streams", "V:0",
                        "-of", "default=noprint_wrappers=1:nokey=1",
                        "/tmp/movie.mkv",
                    ],
                )

    def test_get_video_codec_returns_none_on_error(self):
        with patch("gui.core.media.subprocess.check_output", side_effect=OSError("ffprobe missing")):
            self.assertIsNone(media.get_video_codec("/tmp/movie.mkv"))

    def test_get_media_info_skips_attached_pic_and_keeps_first_video_stream(self):
        ffprobe_payload = {
            "streams": [
                {"codec_type": "video", "codec_name": "mjpeg", "width": 600, "height": 900, "disposition": {"attached_pic": 1}},
                {"codec_type": "video", "codec_name": "av1", "width": 1920, "height": 1080, "disposition": {"attached_pic": 0}},
                {"codec_type": "video", "codec_name": "png", "width": 300, "height": 450, "disposition": {"attached_pic": 1}},
                {"codec_type": "video", "codec_name": "h264", "width": 640, "height": 360, "disposition": {}},
                {"codec_type": "audio", "codec_name": "opus"},
            ],
            "format": {"duration": "3600.5", "bit_rate": "4200000"},
        }
        with patch("gui.core.media.subprocess.check_output", return_value=json.dumps(ffprobe_payload)):
            info = media.get_media_info("/tmp/nonexistent_av1.mkv")
        self.assertEqual(info["codec"], "av1")
        self.assertEqual(info["width"], 1920)
        self.assertEqual(info["height"], 1080)
        self.assertEqual(info["audio_codec"], "opus")
        self.assertEqual(info["duration"], 3600.5)
        self.assertEqual(info["bit_rate"], 4200000)


class TestSmartConversionEndpoints(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.inbox_dir = os.path.join(self.temp_dir.name, "inbox")
        os.makedirs(self.inbox_dir, exist_ok=True)

        self.settings_file = os.path.join(self.temp_dir.name, "settings.json")
        self.jobs_state_file = os.path.join(self.temp_dir.name, "jobs_state.json")
        self.env_file = os.path.join(self.temp_dir.name, ".env")

        self.env_patcher = patch.dict(
            os.environ,
            {
                "MW_SETTINGS_FILE": self.settings_file,
                "MW_JOBS_STATE_FILE": self.jobs_state_file,
                "MW_ENV_FILE": self.env_file,
                "MW_DATA_DIR": self.temp_dir.name,
                "FLASK_SECRET_KEY": "test-secret-key-12345",
            },
        )
        self.env_patcher.start()

        import gui.core.persistence as persistence
        self.persistence = persistence
        self.persistence._cached_settings = None

        settings = self.persistence.load_settings()
        settings["inbox_dir"] = self.inbox_dir
        self.persistence.save_settings(settings)

        project_api.invalidate_inbox_cache()

        from gui.main import app
        app.config["TESTING"] = True
        app.config["SECRET_KEY"] = "test-secret-key-12345"
        self.client = app.test_client()

    def tearDown(self):
        self.env_patcher.stop()
        self.persistence._cached_settings = None
        project_api.invalidate_inbox_cache()
        self.temp_dir.cleanup()

    def _create_file(self, relpath, size_bytes=1024):
        full = os.path.join(self.inbox_dir, relpath)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as handle:
            handle.truncate(size_bytes)
        return full

    def test_scan_project_and_inbox_analyze_exclude_h264_samples(self):
        main_av1 = self._create_file("Dune.2021.AV1/Dune.2021.mkv", size_bytes=400 * 1024 * 1024)
        sample_h264 = self._create_file("Dune.2021.AV1/Sample/dune-sample.mkv", size_bytes=15 * 1024 * 1024)
        h264_main = self._create_file("Legacy.2010.H264/Legacy.2010.mkv", size_bytes=400 * 1024 * 1024)
        standalone_vp9 = self._create_file("Nature.2024.VP9.mkv", size_bytes=1024)

        codec_map = {
            main_av1: "av1",
            sample_h264: "h264",
            h264_main: "h264",
            standalone_vp9: "vp9",
        }
        probed_paths = []

        def fake_get_codec(filepath):
            probed_paths.append(filepath)
            return codec_map.get(filepath)

        with patch("gui.core.media.get_video_codec", side_effect=fake_get_codec):
            scan_av1 = self.client.get("/api/scan-project?project=Dune.2021.AV1").get_json()
            self.assertFalse(scan_av1["has_inefficient_video"])
            self.assertTrue(scan_av1["codec_checked"])
            self.assertNotIn(sample_h264, probed_paths)

            scan_h264 = self.client.get("/api/scan-project?project=Legacy.2010.H264").get_json()
            self.assertTrue(scan_h264["has_inefficient_video"])
            self.assertTrue(scan_h264["codec_checked"])

            probed_paths.clear()
            inbox_res = self.client.get("/api/inbox/analyze?phase=full&force=1").get_json()
            suggestions = {s["project"]: s for s in inbox_res["suggestions"]}

            self.assertFalse(suggestions["Dune.2021.AV1"]["has_inefficient_codec"])
            self.assertTrue(suggestions["Dune.2021.AV1"]["codec_checked"])
            self.assertEqual(suggestions["Dune.2021.AV1"]["ignored_sample_count"], 1)
            self.assertNotIn("Codec ineffizient (H.265 empfohlen)", suggestions["Dune.2021.AV1"]["reasons"])
            self.assertNotIn(sample_h264, probed_paths)

            self.assertTrue(suggestions["Legacy.2010.H264"]["has_inefficient_codec"])
            self.assertTrue(suggestions["Legacy.2010.H264"]["codec_checked"])
            self.assertIn("Codec ineffizient (H.265 empfohlen)", suggestions["Legacy.2010.H264"]["reasons"])

            self.assertFalse(suggestions["Nature.2024.VP9.mkv"]["has_inefficient_codec"])
            self.assertTrue(suggestions["Nature.2024.VP9.mkv"]["codec_checked"])

    def test_scan_project_codec_checked_reflects_probe_failures(self):
        ep1 = self._create_file("ProbeTest/ep1.mkv", size_bytes=400 * 1024 * 1024)
        ep2 = self._create_file("ProbeTest/ep2.mkv", size_bytes=400 * 1024 * 1024)

        # Probe fails on one file while other is efficient -> codec_checked must be False
        with patch("gui.core.media.get_video_codec", side_effect=lambda p: "av1" if p == ep1 else None):
            data = self.client.get("/api/scan-project?project=ProbeTest").get_json()
            self.assertFalse(data["has_inefficient_video"])
            self.assertFalse(data["codec_checked"])

        # Probe finds h264 on one file and fails on other -> still definitively inefficient
        with patch("gui.core.media.get_video_codec", side_effect=lambda p: "h264" if p == ep1 else None):
            data = self.client.get("/api/scan-project?project=ProbeTest").get_json()
            self.assertTrue(data["has_inefficient_video"])
            self.assertTrue(data["codec_checked"])


if __name__ == "__main__":
    unittest.main()
