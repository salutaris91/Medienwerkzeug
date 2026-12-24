import json
import os
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import gui.api.search_api as search_api_mod
import gui.core.media as media
import gui.core.utils as utils
from gui.main import app


class TestRoadmap125H265MultitrackEstimate(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="mw_r125_")
        self.inbox_dir = os.path.join(self.tmp.name, "inbox")
        self.outside_dir = os.path.join(self.tmp.name, "outside")
        os.makedirs(self.inbox_dir, exist_ok=True)
        os.makedirs(self.outside_dir, exist_ok=True)
        self.client = app.test_client()
        self._orig_mock_settings = getattr(utils, "_MOCK_SETTINGS", None)
        with search_api_mod._estimate_rate_limit_lock:
            search_api_mod._estimate_rate_limit_hits.clear()

    def tearDown(self):
        with search_api_mod._estimate_rate_limit_lock:
            search_api_mod._estimate_rate_limit_hits.clear()
        utils._MOCK_SETTINGS = self._orig_mock_settings
        self.tmp.cleanup()

    def _assert_multitrack_flags(self, cmd):
        pairs = list(zip(cmd, cmd[1:]))
        for flag, val in (
            ("-map", "0:V:0"),
            ("-map", "0:a?"),
            ("-map", "0:s?"),
            ("-map", "0:t?"),
            ("-map_metadata", "0"),
            ("-map_chapters", "0"),
            ("-c:a", "copy"),
            ("-c:s", "copy"),
        ):
            self.assertIn((flag, val), pairs, f"Expected {flag} {val} in {cmd}")

    def test_build_hevc_ffmpeg_cmd_multitrack_and_mov_text_across_encoders(self):
        stream_info = {
            "audio_count": 2,
            "subtitle_codecs": ["mov_text", "ass", "MOV_TEXT"],
            "subtitle_count": 3,
            "has_attached_pic": True,
        }
        cases = [
            ("darwin", "desktop", [], False, "hevc_videotoolbox"),
            ("linux", "docker", ["/dev/dri/renderD128"], True, "hevc_vaapi"),
            ("linux", "docker", [], False, "libx265"),
        ]
        for platform, runtime, dri_list, dri_access, expected_enc in cases:
            with patch("sys.platform", platform), \
                 patch.dict(os.environ, {"MW_RUNTIME": runtime}), \
                 patch("glob.glob", return_value=dri_list), \
                 patch("os.access", return_value=dri_access):
                cmd = media.build_hevc_ffmpeg_cmd(
                    "/nonexistent/movie.mp4", "/nonexistent/movie.mkv", 60, stream_info=stream_info
                )
                self._assert_multitrack_flags(cmd)
                self.assertEqual(cmd[cmd.index("-c:v") + 1], expected_enc)
                pairs = list(zip(cmd, cmd[1:]))
                self.assertNotIn(("-map", "0:v:0"), pairs)
                self.assertNotIn(("-map", "0:v"), pairs)
                self.assertIn(("-c:s:0", "srt"), pairs)
                self.assertIn(("-c:s:2", "srt"), pairs)
                self.assertNotIn("-c:s:1", cmd)

        # Sample clips omit -map 0:t? by default so embedded fonts don't distort extrapolation
        with patch("sys.platform", "linux"), patch.dict(os.environ, {"MW_RUNTIME": "docker"}), patch("glob.glob", return_value=[]):
            sample_cmd = media.build_hevc_ffmpeg_cmd(
                "/nonexistent/movie.mkv", "/nonexistent/sample.mkv", 60,
                start_sec=30.0, duration=5.0, stream_info=stream_info,
            )
            sample_pairs = list(zip(sample_cmd, sample_cmd[1:]))
            self.assertIn(("-map", "0:V:0"), sample_pairs)
            self.assertIn(("-map", "0:a?"), sample_pairs)
            self.assertIn(("-map", "0:s?"), sample_pairs)
            self.assertNotIn(("-map", "0:t?"), sample_pairs)
            forced_cmd = media.build_hevc_ffmpeg_cmd(
                "/nonexistent/movie.mkv", "/nonexistent/sample.mkv", 60,
                start_sec=30.0, duration=5.0, stream_info=stream_info, include_attachments=True,
            )
            self.assertIn(("-map", "0:t?"), list(zip(forced_cmd, forced_cmd[1:])))

    def test_probe_conversion_streams_parses_and_handles_missing(self):
        self.assertIsNone(media.probe_conversion_streams("/does/not/exist.mkv"))
        dummy = os.path.join(self.inbox_dir, "sample.mp4")
        with open(dummy, "wb") as fh:
            fh.write(b"0" * 128)
        ffprobe_json = json.dumps({
            "streams": [
                {"codec_type": "video", "codec_name": "h264", "disposition": {"attached_pic": 0}},
                {"codec_type": "video", "codec_name": "mjpeg", "disposition": {"attached_pic": 1}},
                {"codec_type": "audio", "codec_name": "aac"},
                {"codec_type": "audio", "codec_name": "ac3"},
                {"codec_type": "subtitle", "codec_name": "mov_text"},
                {"codec_type": "subtitle", "codec_name": "subrip"},
            ]
        })
        with patch("subprocess.check_output", return_value=ffprobe_json):
            info = media.probe_conversion_streams(dummy)
        self.assertEqual(info, {
            "audio_count": 2,
            "subtitle_codecs": ["mov_text", "subrip"],
            "subtitle_count": 2,
            "has_attached_pic": True,
        })
        with patch("subprocess.check_output", side_effect=OSError("ffprobe missing")):
            self.assertIsNone(media.probe_conversion_streams(dummy))

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "ffmpeg/ffprobe not installed")
    def test_ffmpeg_multitrack_integration_preserves_tracks_without_attached_pic(self):
        src_mp4 = os.path.join(self.tmp.name, "multi.mp4")
        cover_jpg = os.path.join(self.tmp.name, "cover.jpg")
        sub_srt = os.path.join(self.tmp.name, "sub.srt")
        out_mkv = os.path.join(self.tmp.name, "multi_out.mkv")
        with open(sub_srt, "w", encoding="utf-8") as fh:
            fh.write("1\n00:00:00,000 --> 00:00:01,000\nHallo Welt\n")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "lavfi", "-i", "color=c=blue:s=64x64:d=0.1", "-frames:v", "1", cover_jpg],
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        subprocess.run(
            [
                "ffmpeg", "-y",
                "-f", "lavfi", "-i", "testsrc=duration=1:size=64x64:rate=10",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
                "-f", "lavfi", "-i", "sine=frequency=880:duration=1",
                "-i", sub_srt,
                "-i", cover_jpg,
                "-map", "0:v:0", "-map", "1:a:0", "-map", "2:a:0", "-map", "3:s:0", "-map", "4:v:0",
                "-c:v:0", "libx264", "-c:a", "aac", "-c:s", "mov_text",
                "-c:v:1", "mjpeg", "-disposition:v:1", "attached_pic",
                src_mp4,
            ],
            check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        cmd = media.build_hevc_ffmpeg_cmd(src_mp4, out_mkv, 60, force_software=True)
        subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        probe = json.loads(subprocess.check_output(
            ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_streams", out_mkv],
            text=True,
        ))
        streams = probe.get("streams", [])
        videos = [s for s in streams if s.get("codec_type") == "video"]
        audios = [s for s in streams if s.get("codec_type") == "audio"]
        subs = [s for s in streams if s.get("codec_type") == "subtitle"]
        self.assertEqual(len(videos), 1)
        self.assertEqual(videos[0].get("codec_name"), "hevc")
        self.assertEqual(len(audios), 2)
        self.assertEqual(len(subs), 1)
        self.assertEqual(subs[0].get("codec_name"), "subrip")

    def test_tool_batch_convert_uses_cover_safe_get_video_codec(self):
        import gui.workers.processor as processor

        work_dir = os.path.join(self.inbox_dir, "BatchProj")
        os.makedirs(work_dir, exist_ok=True)
        hevc_file = os.path.join(work_dir, "already_hevc.mkv")
        h264_file = os.path.join(work_dir, "needs_conv.mkv")
        for path in (hevc_file, h264_file):
            with open(path, "wb") as fh:
                fh.write(b"video")

        outbox_dir = os.path.join(self.tmp.name, "outbox")
        os.makedirs(outbox_dir, exist_ok=True)
        utils._MOCK_SETTINGS = {"inbox_dir": self.inbox_dir, "outbox_dir": outbox_dir}
        codec_calls = []
        converted = []

        def fake_get_codec(fp):
            codec_calls.append(os.path.basename(fp))
            return "hevc" if fp.endswith("already_hevc.mkv") else "h264"

        def fake_exec(**kwargs):
            converted.append(os.path.basename(kwargs["target_filepath"]))
            return True, kwargs["original_filename"]

        with patch.object(processor.media, "get_video_codec", side_effect=fake_get_codec), \
             patch.object(processor.media, "execute_video_conversion", side_effect=fake_exec), \
             patch.object(processor, "is_path_allowed", return_value=True):
            processor.process_worker({
                "media_type": "tool_batch_convert",
                "project_name": "BatchProj",
                "quality": 60,
                "force_reconvert": False,
            })

        self.assertEqual(sorted(codec_calls), ["already_hevc.mkv", "needs_conv.mkv"])
        self.assertEqual(converted, ["needs_conv.mkv"])

    def test_estimate_conversion_details_3point_short_vaapi_and_fallback(self):
        vid = os.path.join(self.inbox_dir, "movie.mkv")
        with open(vid, "wb") as fh:
            fh.write(b"x" * 100_000)

        stream_info = {"audio_count": 2, "subtitle_codecs": ["subrip"], "subtitle_count": 1, "has_attached_pic": False}
        recorded_starts = []
        recorded_durs = []

        def fake_run_ok(cmd, **kwargs):
            recorded_starts.append(float(cmd[cmd.index("-ss") + 1]))
            recorded_durs.append(float(cmd[cmd.index("-t") + 1]))
            with open(cmd[-1], "wb") as out_fh:
                out_fh.write(b"y" * 1000)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        # 1) >= 60s -> 3 samples at 20% / 50% / 80%, each 5s; probe called once
        with patch.object(media, "probe_conversion_streams", return_value=stream_info) as mock_probe, \
             patch.object(media, "get_video_duration", return_value=300.0), \
             patch.object(media, "resolve_encoder_and_quality", return_value={"encoder": "libx265", "param_name": "CRF", "param_value": 26, "vaapi_device": None}), \
             patch("subprocess.run", side_effect=fake_run_ok):
            details = media.estimate_conversion_details(vid, 60)
            self.assertEqual(mock_probe.call_count, 1)

        self.assertEqual(recorded_starts, [57.5, 147.5, 237.5])
        self.assertEqual(recorded_durs, [5.0, 5.0, 5.0])
        self.assertEqual(details["method"], "sample")
        self.assertFalse(details["is_fallback"])
        self.assertEqual(details["samples_count"], 3)
        self.assertEqual(details["audio_tracks"], 2)
        self.assertEqual(details["subtitle_tracks"], 1)
        # (3000 bytes / 15s) * 300s / 100000 = 0.6
        self.assertAlmostEqual(details["ratio"], 0.6, places=4)

        # konvertierung_schaetzen stays backwards-compatible float
        with patch.object(media, "estimate_conversion_details", return_value=details):
            legacy = media.konvertierung_schaetzen(vid, 60)
        self.assertIsInstance(legacy, float)
        self.assertAlmostEqual(legacy, 0.6, places=4)

        # 2) < 60s -> 1 sample
        recorded_starts.clear()
        recorded_durs.clear()
        with patch.object(media, "probe_conversion_streams", return_value=stream_info), \
             patch.object(media, "get_video_duration", return_value=25.0), \
             patch.object(media, "resolve_encoder_and_quality", return_value={"encoder": "libx265", "param_name": "CRF", "param_value": 26, "vaapi_device": None}), \
             patch("subprocess.run", side_effect=fake_run_ok):
            short_details = media.estimate_conversion_details(vid, 60)
        self.assertEqual(recorded_starts, [5.0])
        self.assertEqual(recorded_durs, [15.0])
        self.assertEqual(short_details["samples_count"], 1)
        self.assertFalse(short_details["is_fallback"])

        # 3) VAAPI failure on sample 1 switches permanently to libx265 for remaining samples
        vaapi_cmds = []

        def fake_vaapi_then_soft(cmd, **kwargs):
            vaapi_cmds.append(list(cmd))
            if "-vaapi_device" in cmd:
                return subprocess.CompletedProcess(cmd, 1, b"", b"vaapi error")
            with open(cmd[-1], "wb") as out_fh:
                out_fh.write(b"z" * 800)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        def fake_resolve(q, force_software=False):
            if force_software:
                return {"encoder": "libx265", "param_name": "CRF", "param_value": 26, "vaapi_device": None}
            return {"encoder": "hevc_vaapi", "param_name": "QP", "param_value": 28, "vaapi_device": "/dev/dri/renderD128"}

        with patch.object(media, "probe_conversion_streams", return_value=stream_info), \
             patch.object(media, "get_video_duration", return_value=300.0), \
             patch.object(media, "resolve_encoder_and_quality", side_effect=fake_resolve), \
             patch("subprocess.run", side_effect=fake_vaapi_then_soft):
            fb_vaapi = media.estimate_conversion_details(vid, 60)

        self.assertEqual(fb_vaapi["samples_count"], 3)
        self.assertFalse(fb_vaapi["is_fallback"])
        # Only 1 VAAPI attempt + 3 libx265 runs (samples 2 & 3 stay on software)
        self.assertEqual(sum(1 for c in vaapi_cmds if "-vaapi_device" in c), 1)
        self.assertEqual(sum(1 for c in vaapi_cmds if "-vaapi_device" not in c), 3)

        # 4) Timeout/failure -> transparent history_fallback
        with patch.object(media, "probe_conversion_streams", return_value=stream_info), \
             patch.object(media, "get_video_duration", return_value=300.0), \
             patch.object(media, "resolve_encoder_and_quality", return_value={"encoder": "libx265", "param_name": "CRF", "param_value": 26, "vaapi_device": None}), \
             patch("subprocess.run", side_effect=subprocess.TimeoutExpired(cmd=["ffmpeg"], timeout=15)), \
             patch.object(media, "get_historical_ratio", return_value=0.55):
            hist = media.estimate_conversion_details(vid, 60)

        self.assertEqual(hist["method"], "history_fallback")
        self.assertTrue(hist["is_fallback"])
        self.assertEqual(hist["samples_count"], 0)
        self.assertAlmostEqual(hist["ratio"], 0.55, places=4)
        self.assertEqual(hist["audio_tracks"], 2)
        self.assertEqual(hist["subtitle_tracks"], 1)

    def test_api_estimate_conversion_confinement_and_modes(self):
        utils._MOCK_SETTINGS = {"inbox_dir": self.inbox_dir}

        # Create folder project (including nested video), single-file project, and outside secret file
        proj_dir = os.path.join(self.inbox_dir, "ShowA")
        sub_dir = os.path.join(proj_dir, "S01")
        os.makedirs(sub_dir, exist_ok=True)
        ep1 = os.path.join(sub_dir, "ep1.mkv")
        ep2 = os.path.join(sub_dir, "ep2.mkv")
        solo = os.path.join(self.inbox_dir, "SoloFilm.mkv")
        outside_vid = os.path.join(self.outside_dir, "secret.mkv")
        for p, sz in ((ep1, 2000), (ep2, 4000), (solo, 5000), (outside_vid, 9000)):
            with open(p, "wb") as fh:
                fh.write(b"a" * sz)

        # Symlink attack inside inbox
        sym_file = os.path.join(proj_dir, "link_secret.mkv")
        os.symlink(outside_vid, sym_file)
        sym_dir = os.path.join(self.inbox_dir, "LinkProj")
        os.symlink(self.outside_dir, sym_dir)

        # 1) Path traversal / symlink / absolute / non-video -> HTTP 400, no host path leak
        bad_payloads = [
            {"project_name": "../outside", "filenames": ["secret.mkv"], "quality": 60},
            {"project_name": "LinkProj", "filenames": ["secret.mkv"], "quality": 60},
            {"project_name": "ShowA", "filenames": ["../outside/secret.mkv"], "quality": 60},
            {"project_name": "ShowA", "filenames": ["link_secret.mkv"], "quality": 60},
            {"project_name": "ShowA", "filenames": [outside_vid], "quality": 60},
            {"project_name": "ShowA", "filenames": ["notes.txt"], "quality": 60},
            {"project_name": "ShowA", "filenames": [".hidden.mkv"], "quality": 60},
            {"project_name": "SoloFilm.mkv", "filenames": ["OtherFilm.mkv"], "quality": 60},
        ]
        for payload in bad_payloads:
            resp = self.client.post("/api/estimate-conversion", json=payload)
            self.assertEqual(resp.status_code, 400, f"Expected 400 for {payload}, got {resp.status_code}: {resp.get_data(as_text=True)}")
            body = resp.get_json()
            self.assertIn("error", body)
            self.assertNotIn(self.tmp.name, body["error"])

        fake_details = {
            "ratio": 0.62,
            "method": "sample",
            "is_fallback": False,
            "samples_count": 3,
            "audio_tracks": 2,
            "subtitle_tracks": 4,
        }

        # 2) Folder project with nested videos + 1 missing valid video file
        with patch.object(media, "estimate_conversion_details", return_value=fake_details) as mock_est:
            resp = self.client.post("/api/estimate-conversion", json={
                "project_name": "ShowA",
                "filenames": ["S01/ep1.mkv", "S01/ep2.mkv", "S01/missing.mkv"],
                "quality": 60,
            })
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(mock_est.call_count, 1)
            est = resp.get_json()["estimates"]
            self.assertEqual(est["S01/ep1.mkv"]["size_in"], 2000)
            self.assertEqual(est["S01/ep1.mkv"]["size_out"], 1240)
            self.assertEqual(est["S01/ep1.mkv"]["method"], "sample")
            self.assertFalse(est["S01/ep1.mkv"]["is_fallback"])
            self.assertEqual(est["S01/ep1.mkv"]["samples_count"], 3)
            self.assertEqual(est["S01/ep1.mkv"]["audio_tracks"], 2)
            self.assertEqual(est["S01/ep1.mkv"]["subtitle_tracks"], 4)
            self.assertEqual(est["S01/ep2.mkv"]["size_out"], 2480)
            self.assertEqual(est["S01/missing.mkv"], {"error": "File not found"})

        # 3) Single-file project
        with patch.object(media, "estimate_conversion_details", return_value=fake_details) as mock_est:
            resp = self.client.post("/api/estimate-conversion", json={
                "project_name": "SoloFilm.mkv",
                "filenames": ["SoloFilm.mkv"],
                "quality": 60,
            })
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(mock_est.call_count, 1)
            self.assertEqual(resp.get_json()["estimates"]["SoloFilm.mkv"]["size_in"], 5000)

        # 4) Group project (project_name == "")
        with patch.object(media, "estimate_conversion_details", return_value=fake_details) as mock_est:
            resp = self.client.post("/api/estimate-conversion", json={
                "project_name": "",
                "filenames": ["SoloFilm.mkv", "ShowA/S01/ep1.mkv"],
                "quality": 60,
            })
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(mock_est.call_count, 1)
            est = resp.get_json()["estimates"]
            self.assertEqual(est["SoloFilm.mkv"]["size_in"], 5000)
            self.assertEqual(est["ShowA/S01/ep1.mkv"]["size_in"], 2000)

    def test_estimate_budget_vaapi_no_retry_codec_null_history_and_rate_limit(self):
        vid = os.path.join(self.inbox_dir, "budget.mkv")
        with open(vid, "wb") as fh:
            fh.write(b"x" * 100_000)

        stream_info = {"audio_count": 1, "subtitle_codecs": [], "subtitle_count": 0, "has_attached_pic": False}

        # 1) 35 s time budget stops after sample 1 and returns partial result
        clock = [100.0]

        def fake_monotonic():
            return clock[0]

        def fake_slow_sample(cmd, **kwargs):
            with open(cmd[-1], "wb") as out_fh:
                out_fh.write(b"y" * 1000)
            clock[0] += 34.5  # leaves 0.5 s <= 1.0 s budget for sample 2
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch.object(media, "probe_conversion_streams", return_value=stream_info), \
             patch.object(media, "get_video_duration", return_value=300.0), \
             patch.object(media, "resolve_encoder_and_quality", return_value={"encoder": "libx265", "param_name": "CRF", "param_value": 26, "vaapi_device": None}), \
             patch.object(media.time, "monotonic", side_effect=fake_monotonic), \
             patch("subprocess.run", side_effect=fake_slow_sample) as mock_run:
            partial = media.estimate_conversion_details(vid, 60)
        self.assertEqual(mock_run.call_count, 1)
        self.assertEqual(partial["samples_count"], 1)
        self.assertFalse(partial["is_fallback"])

        # 2) VAAPI failure when retry_remaining <= 1.0 skips libx265 retry and preserves hevc_vaapi for history fallback
        clock[0] = 200.0
        history_codecs = []

        def fake_vaapi_exhaust(cmd, **kwargs):
            clock[0] += 34.5
            return subprocess.CompletedProcess(cmd, 1, b"", b"vaapi failed")

        def fake_history(q, c="hevc_libx265"):
            history_codecs.append(c)
            return None  # also verify None from get_historical_ratio does not raise

        with patch.object(media, "probe_conversion_streams", return_value=stream_info), \
             patch.object(media, "get_video_duration", return_value=300.0), \
             patch.object(media, "resolve_encoder_and_quality", return_value={"encoder": "hevc_vaapi", "param_name": "QP", "param_value": 28, "vaapi_device": "/dev/dri/renderD128"}), \
             patch.object(media.time, "monotonic", side_effect=fake_monotonic), \
             patch("subprocess.run", side_effect=fake_vaapi_exhaust) as mock_run, \
             patch.object(media, "get_historical_ratio", side_effect=fake_history):
            fb = media.estimate_conversion_details(vid, None)
        self.assertEqual(mock_run.call_count, 1)
        self.assertEqual(history_codecs, ["hevc_vaapi"])
        self.assertTrue(fb["is_fallback"])
        self.assertEqual(fb["ratio"], 0.5)
        self.assertEqual(media.get_historical_ratio(None, "hevc_libx265"), 0.5)

        # 3) Rate limit & concurrency guard on /api/estimate-conversion -> HTTP 429
        utils._MOCK_SETTINGS = {"inbox_dir": self.inbox_dir}
        fake_details = {"ratio": 0.5, "method": "sample", "is_fallback": False, "samples_count": 1, "audio_tracks": 1, "subtitle_tracks": 0}
        with patch.object(media, "estimate_conversion_details", return_value=fake_details), \
             patch.object(search_api_mod, "ESTIMATE_RATE_LIMIT_MAX", 2):
            self.assertEqual(self.client.post("/api/estimate-conversion", json={"project_name": "", "filenames": ["budget.mkv"], "quality": 60}).status_code, 200)
            self.assertEqual(self.client.post("/api/estimate-conversion", json={"project_name": "", "filenames": ["budget.mkv"], "quality": 60}).status_code, 200)
            resp_429 = self.client.post("/api/estimate-conversion", json={"project_name": "", "filenames": ["budget.mkv"], "quality": 60})
            self.assertEqual(resp_429.status_code, 429)

        with search_api_mod._estimate_rate_limit_lock:
            search_api_mod._estimate_rate_limit_hits.clear()
        # Saturate both semaphore slots to verify non-blocking concurrency 429
        self.assertTrue(search_api_mod._estimate_concurrency_sem.acquire(blocking=False))
        self.assertTrue(search_api_mod._estimate_concurrency_sem.acquire(blocking=False))
        try:
            resp_busy = self.client.post("/api/estimate-conversion", json={"project_name": "", "filenames": ["budget.mkv"], "quality": 60})
            self.assertEqual(resp_busy.status_code, 429)
        finally:
            search_api_mod._estimate_concurrency_sem.release()
            search_api_mod._estimate_concurrency_sem.release()


if __name__ == "__main__":
    unittest.main()
