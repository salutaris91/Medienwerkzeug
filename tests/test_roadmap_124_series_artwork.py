import base64
import os
import struct
import tempfile
import unittest
import zlib
from unittest.mock import patch

from gui import mw_metadata
from gui.core import media
from gui.main import app
from gui.workers import processor


def _make_png(w=400, h=600, rgb=(0, 0, 0)):
    def _chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    raw = b"\x00" + (bytes(rgb) * w)
    idat = zlib.compress(raw)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")


def _make_jpeg_bytes(w=1280, h=720, marker_byte=0x42):
    # Minimal valid JPEG SOF0 header recognized by _detect_image_magic and _parse_image_dimensions
    sof0 = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"
    comment = b"\xff\xfe" + struct.pack(">H", 4) + bytes([marker_byte, marker_byte])
    return b"\xff\xd8" + comment + sof0 + b"\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00\x00\xff\xd9"


POSTER_JPG = _make_jpeg_bytes(600, 900, 0x11)
BACKDROP_JPG_0 = _make_jpeg_bytes(1280, 720, 0x20)
BACKDROP_JPG_1 = _make_jpeg_bytes(1280, 720, 0x21)
BACKDROP_JPG_2 = _make_jpeg_bytes(1280, 720, 0x22)
BACKDROP_JPG_10 = _make_jpeg_bytes(1280, 720, 0x2A)
POSTER_PNG = _make_png(400, 600, (10, 20, 30))
PNG_DATA_URL = "data:image/png;base64," + base64.b64encode(POSTER_PNG).decode("ascii")


class TestRoadmap124SeriesArtwork(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name
        self.inbox = os.path.join(self.root, "in")
        self.outbox = os.path.join(self.root, "out")
        self.nas = os.path.join(self.root, "nas")
        self.profiles = os.path.join(self.root, "profiles")
        for d in (
            self.inbox,
            self.outbox,
            self.nas,
            self.profiles,
            os.path.join(self.nas, "Serien"),
            os.path.join(self.outbox, "Serien"),
        ):
            os.makedirs(d, exist_ok=True)
        self.settings = {
            "inbox_dir": self.inbox,
            "outbox_dir": self.outbox,
            "nas_root": self.nas,
            "media_server": "emby",
            "sync_categories": [
                {"id": "2", "name": "Serien", "nas_sub": "/Serien"},
                {"id": "4", "name": "Doku-Serien", "nas_sub": "/Dokus/Doku-Serien"},
            ],
            "storage_targets": [
                {"id": "nas", "type": "nas", "enabled": True, "root_path": self.nas},
            ],
        }
        self._patches = [
            patch("gui.api.search_api.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.mw_metadata.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.workers.processor.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.core.transfers.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.core.helpers.is_path_allowed", return_value=True),
            patch("gui.api.search_api.ensure_nas_mounted", return_value=True),
            patch("gui.workers.processor.ensure_nas_mounted", return_value=True),
            patch("gui.core.utils.get_profiles_dir", return_value=self.profiles),
        ]
        for p in self._patches:
            p.start()
        app.testing = True
        self.client = app.test_client()

    def tearDown(self):
        for p in reversed(self._patches):
            p.stop()
        self.tmp.cleanup()

    def _mk(self, rel, data=b"x", base=None):
        path = os.path.join(base or self.inbox, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as fh:
            fh.write(data)
        return path

    def test_ak1_detect_natural_backdrops_and_existing_artwork_index_security(self):
        show_dir = os.path.join(self.nas, "Serien", "Dark")
        self._mk("poster.png", POSTER_PNG, show_dir)
        self._mk("fanart.jpg", BACKDROP_JPG_0, show_dir)
        self._mk("fanart-10.jpg", BACKDROP_JPG_10, show_dir)
        self._mk("fanart-2.jpg", BACKDROP_JPG_2, show_dir)
        self._mk("fanart-1.jpg", BACKDROP_JPG_1, show_dir)
        outside = self._mk("outside.jpg", BACKDROP_JPG_0, self.root)
        os.symlink(outside, os.path.join(show_dir, "fanart-3.jpg"))
        os.symlink(outside, os.path.join(show_dir, "logo.png"))

        det = self.client.get("/api/series/detect", query_string={"project_name": "Dark", "nas_destination_id": "2"}).get_json()
        ex = det["existing_artwork"]
        self.assertEqual(ex["backdrops"], ["fanart.jpg", "fanart-1.jpg", "fanart-2.jpg", "fanart-10.jpg"])
        self.assertEqual(ex["backdrop"], "fanart.jpg")
        self.assertEqual(ex["backdrop_count"], 4)
        self.assertIsNone(ex["logo"])

        # Default (no index) equals index=0
        r_def = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "Dark", "role": "backdrop", "nas_destination_id": "2"})
        self.assertEqual(r_def.status_code, 200)
        self.assertEqual(r_def.data, BACKDROP_JPG_0)

        # Fetch indices 0, 1, 2 (note: index 3 is the symlink fanart-3.jpg -> 400, index 4 is fanart-10.jpg)
        for idx, expected_bytes in ((0, BACKDROP_JPG_0), (1, BACKDROP_JPG_1), (2, BACKDROP_JPG_2), (4, BACKDROP_JPG_10)):
            r = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "Dark", "role": "backdrop", "index": str(idx), "nas_destination_id": "2"})
            self.assertEqual(r.status_code, 200, idx)
            self.assertEqual(r.data, expected_bytes, idx)
            self.assertEqual(r.headers.get("Content-Type"), "image/jpeg")
            self.assertEqual(r.headers.get("Content-Security-Policy"), "default-src 'none'")
            self.assertEqual(r.headers.get("X-Content-Type-Options"), "nosniff")

        # Symlink at backdrop slot -> HTTP 400
        r_sym = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "Dark", "role": "backdrop", "index": "3", "nas_destination_id": "2"})
        self.assertEqual(r_sym.status_code, 400)

        # Out-of-range index -> HTTP 404
        r_oob = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "Dark", "role": "backdrop", "index": "9", "nas_destination_id": "2"})
        self.assertEqual(r_oob.status_code, 404)

        # Invalid index values -> HTTP 400
        for params in (
            {"show_folder": "Dark", "role": "backdrop", "index": "-1"},
            {"show_folder": "Dark", "role": "backdrop", "index": "abc"},
            {"show_folder": "Dark", "role": "poster", "index": "1"},
        ):
            r_bad = self.client.get("/api/series/existing-artwork", query_string=params)
            self.assertEqual(r_bad.status_code, 400, params)

        # Emby fanart1 / fanart_2 and Jellyfin backdrop-before-fanart natural order
        show_jf = os.path.join(self.nas, "Serien", "OrderTest")
        self._mk("fanart.jpg", BACKDROP_JPG_1, show_jf)
        self._mk("backdrop.jpg", BACKDROP_JPG_0, show_jf)
        self._mk("fanart10.jpg", BACKDROP_JPG_10, show_jf)
        self._mk("fanart_2.jpg", BACKDROP_JPG_2, show_jf)
        self.settings["media_server"] = "jellyfin"
        det_jf = self.client.get("/api/series/detect", query_string={"project_name": "OrderTest", "nas_destination_id": "2"}).get_json()
        self.assertEqual(det_jf["existing_artwork"]["backdrops"], ["backdrop.jpg", "fanart.jpg", "fanart_2.jpg", "fanart10.jpg"])

    def test_ak2_auto_artwork_fallback_providers_sources_and_protection(self):
        # 1. Video-scene fallback across non-TMDb/TVDB providers
        for prov in ("mediathek", "fernsehserien", "tvmaze", "manual", "ytdlp"):
            show_out = os.path.join(self.outbox, "Serien", f"Show_{prov}")
            os.makedirs(show_out, exist_ok=True)
            vid = self._mk(f"ep_{prov}.mkv", b"VIDEO", self.inbox)

            def _fake_extract_scenes(_v, _si, _dur, wd, **_kw):
                sc = os.path.join(wd, "scene_0.jpg")
                with open(sc, "wb") as fh:
                    fh.write(BACKDROP_JPG_0)
                return [{"path": sc, "timestamp_sec": 30}]

            def _fake_dual(_src, card_p, crop_p):
                with open(card_p, "wb") as fh:
                    fh.write(POSTER_JPG)
                return True, False

            with patch.object(media, "probe_video_streams_for_artwork", return_value={"video_stream_index": 0, "attached_pic_index": None, "duration": 600, "width": 1280, "height": 720, "is_bt2020": False}), \
                 patch.object(media, "extract_video_scene_frames", side_effect=_fake_extract_scenes), \
                 patch.object(media, "generate_dual_2x3_posters", side_effect=_fake_dual):
                res = mw_metadata.apply_series_auto_artwork_fallback(
                    show_out, artwork_overrides={"poster": {"mode": "auto"}, "backdrop": {"mode": "auto"}},
                    provider=prov, fallback_video_path=vid, sidecar_search_dirs=[show_out], settings=self.settings,
                )
            self.assertEqual((res["poster"]["ok"], res["poster"]["mode"]), (True, "auto_video"), prov)
            self.assertEqual((res["backdrop"]["ok"], res["backdrop"]["mode"]), (True, "auto_video"), prov)
            self.assertTrue(os.path.isfile(os.path.join(show_out, "poster.jpg")), prov)
            self.assertTrue(os.path.isfile(os.path.join(show_out, "fanart.jpg")), prov)
            self.assertFalse(os.path.exists(os.path.join(show_out, "logo.png")), prov)

        # 2. Local sidecar priority (with excluded files ignored) & attached_pic fallback
        sc_dir = os.path.join(self.inbox, "SidecarProj")
        show_sc = os.path.join(self.outbox, "Serien", "SidecarShow")
        os.makedirs(sc_dir, exist_ok=True)
        os.makedirs(show_sc, exist_ok=True)
        self._mk("ep1-thumb.jpg", BACKDROP_JPG_2, sc_dir)
        self._mk("logo.png", POSTER_PNG, sc_dir)
        self._mk("banner.jpg", BACKDROP_JPG_2, sc_dir)
        self._mk("season01.jpg", POSTER_JPG, sc_dir)
        self._mk("cover.jpg", BACKDROP_JPG_1, sc_dir)
        self._mk("poster_local.jpg", POSTER_JPG, sc_dir)

        def _fake_reencode(src, dst):
            with open(src, "rb") as rf, open(dst, "wb") as wf:
                wf.write(rf.read())
            return True

        with patch.object(media, "reencode_artwork_to_jpeg", side_effect=_fake_reencode), \
             patch.object(media, "probe_video_streams_for_artwork") as m_probe:
            res_sc = mw_metadata.apply_series_auto_artwork_fallback(
                show_sc, artwork_overrides=None, provider="mediathek",
                fallback_video_path=self._mk("dummy.mkv", b"V", sc_dir),
                sidecar_search_dirs=[show_sc, sc_dir], settings=self.settings,
            )
        m_probe.assert_not_called()
        self.assertEqual((res_sc["poster"]["mode"], res_sc["backdrop"]["mode"]), ("auto_local", "auto_local"))
        with open(os.path.join(show_sc, "fanart.jpg"), "rb") as fh:
            self.assertEqual(fh.read(), BACKDROP_JPG_1)

        # 2b. Embedded attached_pic priority before video scene extraction
        show_apic = os.path.join(self.outbox, "Serien", "AttachedPicShow")
        os.makedirs(show_apic, exist_ok=True)
        vid_apic = self._mk("apic.mkv", b"VIDEO", self.inbox)

        def _fake_apic(_v, _idx, dst):
            with open(dst, "wb") as fh:
                fh.write(BACKDROP_JPG_2)
            return True

        def _fake_dual_apic(_src, card_p, _crop_p):
            with open(card_p, "wb") as fh:
                fh.write(POSTER_JPG)
            return True, False

        with patch.object(media, "probe_video_streams_for_artwork", return_value={"video_stream_index": 0, "attached_pic_index": 1, "duration": 600, "width": 1280, "height": 720, "is_bt2020": False}), \
             patch.object(media, "extract_attached_pic_to_jpeg", side_effect=_fake_apic), \
             patch.object(media, "extract_video_scene_frames") as m_scenes_apic, \
             patch.object(media, "generate_dual_2x3_posters", side_effect=_fake_dual_apic):
            res_apic = mw_metadata.apply_series_auto_artwork_fallback(
                show_apic, artwork_overrides={"poster": "auto", "backdrop": "auto"},
                provider="fernsehserien", fallback_video_path=vid_apic,
                sidecar_search_dirs=[show_apic], settings=self.settings,
            )
        m_scenes_apic.assert_not_called()
        self.assertEqual((res_apic["poster"]["mode"], res_apic["backdrop"]["mode"]), ("auto_local", "auto_local"))
        with open(os.path.join(show_apic, "fanart.jpg"), "rb") as fh:
            self.assertEqual(fh.read(), BACKDROP_JPG_2)

        # 3. Existing artwork in outbox or existing_check_dir (including numbered backdrops) & explicit modes protected
        show_prot = os.path.join(self.outbox, "Serien", "ProtectedShow")
        nas_prot = os.path.join(self.nas, "Serien", "ProtectedShow")
        self._mk("poster.jpg", b"KEEP_OUTBOX_POSTER", show_prot)
        self._mk("fanart-1.jpg", b"KEEP_NAS_BD", nas_prot)
        with patch.object(media, "probe_video_streams_for_artwork") as m_probe2:
            res_prot = mw_metadata.apply_series_auto_artwork_fallback(
                show_prot, artwork_overrides={"poster": "auto", "backdrop": "auto"},
                provider="mediathek", fallback_video_path=self._mk("v2.mkv", b"V", self.inbox),
                existing_check_dir=nas_prot, settings=self.settings,
            )
        m_probe2.assert_not_called()
        self.assertEqual((res_prot["poster"]["mode"], res_prot["backdrop"]["mode"]), ("keep", "keep"))
        with open(os.path.join(show_prot, "poster.jpg"), "rb") as fh:
            self.assertEqual(fh.read(), b"KEEP_OUTBOX_POSTER")
        self.assertFalse(os.path.exists(os.path.join(show_prot, "fanart.jpg")))

        # Explicit modes never overwritten
        show_exp = os.path.join(self.outbox, "Serien", "ExplicitModes")
        os.makedirs(show_exp, exist_ok=True)
        for p_spec, b_spec, p_m, b_m in (
            ({"mode": "none"}, {"mode": "keep"}, "none", "keep"),
            ({"mode": "url", "url": "https://image.tmdb.org/t/p/original/p.jpg"}, {"mode": "upload", "data_url": PNG_DATA_URL}, "url", "upload"),
            ({"mode": "staged", "id": "a" * 32}, {"mode": "multi", "items": [{"mode": "url", "url": "https://image.tmdb.org/t/p/original/b1.jpg"}, {"mode": "url", "url": "https://image.tmdb.org/t/p/original/b2.jpg"}]}, "staged", "multi"),
        ):
            res_exp = mw_metadata.apply_series_auto_artwork_fallback(
                show_exp, artwork_overrides={"poster": p_spec, "backdrop": b_spec},
                provider="mediathek", fallback_video_path=self._mk("v3.mkv", b"V", self.inbox), settings=self.settings,
            )
            self.assertEqual((res_exp["poster"]["mode"], res_exp["backdrop"]["mode"]), (p_m, b_m))
        self.assertFalse(os.path.exists(os.path.join(show_exp, "poster.jpg")))
        self.assertFalse(os.path.exists(os.path.join(show_exp, "fanart.jpg")))

    def test_ak2_processor_calls_auto_fallback_before_nas_transfer_and_excludes_inbox_root(self):
        # Single-file/group job in inbox root with unrelated image sitting in inbox root
        self._mk("unrelated_other_project.jpg", BACKDROP_JPG_2, self.inbox)
        self._mk("TerraX.S01E01.mkv", b"0" * 2048, self.inbox)

        captured_calls = []
        orig_fb = mw_metadata.apply_series_auto_artwork_fallback

        def _spy_fb(show_folder_path, **kwargs):
            captured_calls.append({"show_folder_path": show_folder_path, **kwargs})
            return orig_fb(show_folder_path, **kwargs)

        def _fake_extract_scenes(_v, _si, _dur, wd, **_kw):
            sc = os.path.join(wd, "sc0.jpg")
            with open(sc, "wb") as fh:
                fh.write(BACKDROP_JPG_0)
            return [{"path": sc, "timestamp_sec": 15}]

        def _fake_dual(_src, card_p, crop_p):
            with open(card_p, "wb") as fh:
                fh.write(POSTER_JPG)
            return True, False

        with patch.object(mw_metadata, "apply_series_auto_artwork_fallback", side_effect=_spy_fb), \
             patch.object(mw_metadata, "apply_season_poster_overrides", return_value={}), \
             patch.object(media, "probe_video_streams_for_artwork", return_value={"video_stream_index": 0, "attached_pic_index": None, "duration": 600, "width": 1280, "height": 720, "is_bt2020": False}), \
             patch.object(media, "extract_video_scene_frames", side_effect=_fake_extract_scenes), \
             patch.object(media, "generate_dual_2x3_posters", side_effect=_fake_dual):
            processor.process_worker({
                "media_type": "tv",
                "project_name": "",
                "files": ["TerraX.S01E01.mkv"],
                "show_name": "Terra X Test",
                "show_id": "manual",
                "provider": "manual",
                "season": 1,
                "mappings": {"TerraX.S01E01.mkv": {"season": 1, "episode": 1, "title": "Start", "plot": ""}},
                "artwork_overrides": {"poster": {"mode": "auto"}, "backdrop": {"mode": "auto"}},
                "convert": False,
                "copy_to_nas": True,
                "copy_to_pcloud": False,
                "delete_original": False,
                "nas_destination_id": "2",
            })

        self.assertEqual(len(captured_calls), 1)
        call_info = captured_calls[0]
        # Inbox root MUST NOT be passed in sidecar_search_dirs for is_inbox_root_dir=True
        norm_dirs = [os.path.normpath(d) for d in (call_info["sidecar_search_dirs"] or [])]
        self.assertNotIn(os.path.normpath(self.inbox), norm_dirs)
        self.assertTrue(call_info["fallback_video_path"] and os.path.isfile(call_info["fallback_video_path"]))

        # Generated poster.jpg & fanart.jpg must have been transferred to empty NAS show dir
        nas_show = os.path.join(self.nas, "Serien", "Terra X Test")
        self.assertTrue(os.path.isfile(os.path.join(nas_show, "poster.jpg")))
        self.assertTrue(os.path.isfile(os.path.join(nas_show, "fanart.jpg")))
        with open(os.path.join(nas_show, "fanart.jpg"), "rb") as fh:
            self.assertEqual(fh.read(), BACKDROP_JPG_0)


if __name__ == "__main__":
    unittest.main()
