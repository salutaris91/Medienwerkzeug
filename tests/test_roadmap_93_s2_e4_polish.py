import base64
import json
import os
import struct
import tempfile
import threading
import unittest
import zlib
from unittest.mock import patch

from gui import mw_metadata
from gui.api import project_api, queue_api, search_api
from gui.core import artwork_validators, media
from gui.main import app
from gui.workers import processor


def _make_png(w=400, h=600):
    def _chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    raw = b"\x00" + (b"\x00\x00\x00" * w)
    idat = zlib.compress(raw)
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")


PNG_BYTES = _make_png(400, 600)
PNG_DATA_URL = "data:image/png;base64," + base64.b64encode(PNG_BYTES).decode("ascii")
TMDB_BASE = "https://image.tmdb.org/t/p/original"


class TestRoadmap93S2E4Polish(unittest.TestCase):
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
            os.path.join(self.nas, "Dokus", "Doku-Serien"),
            os.path.join(self.outbox, "Serien"),
            os.path.join(self.outbox, "Dokus", "Doku-Serien"),
        ):
            os.makedirs(d, exist_ok=True)
        self.settings = {
            "inbox_dir": self.inbox,
            "outbox_dir": self.outbox,
            "nas_root": self.nas,
            "media_server": "emby",
            "sync_categories": [
                {"id": "1", "name": "Filme", "nas_sub": "/Filme"},
                {"id": "2", "name": "Serien", "nas_sub": "/Serien"},
                {"id": "3", "name": "Einzelne Dokus", "nas_sub": "/Dokus/Einzelne Dokus"},
                {"id": "4", "name": "Doku-Serien", "nas_sub": "/Dokus/Doku-Serien"},
            ],
            "storage_targets": [
                {"id": "nas", "type": "nas", "enabled": True, "path": self.nas},
            ],
        }
        self._patches = [
            patch("gui.api.search_api.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.api.queue_api.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.api.project_api.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.mw_metadata.load_settings", side_effect=lambda: dict(self.settings)),
            patch("gui.workers.processor.load_settings", side_effect=lambda: dict(self.settings)),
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

    def test_e4_ak1_doku_series_subfolder_detection_and_profile_mapping(self):
        self._mk("Expedition.Tiefsee.Doku/Staffel 1/Expedition.Tiefsee.S01E01.Das.Korallenriff.mkv", b"0" * 4096)
        self._mk("Meere.der.Welt.Doku/Teil1.mkv", b"0" * 4096)
        self._mk("Meere.der.Welt.Doku/Teil2.mkv", b"0" * 4096)
        self._mk("Einzel.Doku.Mit.Sample/Hauptfilm.Doku.mkv", b"0" * 40960)
        self._mk("Einzel.Doku.Mit.Sample/sample.mkv", b"0" * 1024)
        self._mk("Alpha.Reihe/Folge 02.mkv", b"0" * 4096)
        self._mk("Terra.X.Gespeichert/clip.mkv", b"0" * 4096)
        self._mk("Einzel.Doku.Gespeichert/clip.mkv", b"0" * 4096)
        self._mk("Schema.Doku.OhneDest/clip.mkv", b"0" * 4096)
        self._mk("Normale.Serie.Gespeichert/clip.mkv", b"0" * 4096)

        profiles_map = {
            "terra x gespeichert": {"show_id": "81189", "provider": "tvdb", "schema": "staffeln", "nas_destination_id": "4"},
            "einzel doku gespeichert": {"show_id": "999", "provider": "mediathek", "schema": "doku", "nas_destination_id": "3"},
            "schema doku ohnedest": {"show_id": "998", "provider": "mediathek", "schema": "doku"},
            "normale serie gespeichert": {"show_id": "70523", "provider": "tmdb_tv", "schema": "staffeln", "nas_destination_id": "2"},
        }
        with patch("gui.api.project_api.load_show_profile", side_effect=lambda q: profiles_map.get(q.lower())):
            res = project_api._scan_inbox_suggestions("structure", True, project_api._inbox_generation, 1700000000.0)

        by_proj = {it["project"]: it for it in res}
        exp = by_proj["Expedition.Tiefsee.Doku"]
        self.assertEqual((exp["media_type"], exp["is_doku"], exp["suggested_query"]), ("tv", True, "Expedition Tiefsee"))
        self.assertIn("Doku-Serie erkannt", exp["reasons"])

        multi = by_proj["Meere.der.Welt.Doku"]
        self.assertEqual((multi["media_type"], multi["is_doku"]), ("tv", True))
        self.assertIn("Doku-Serie erkannt", multi["reasons"])

        # Single documentary with a sample.mkv must remain single "doku", not "tv"
        single_with_sample = by_proj["Einzel.Doku.Mit.Sample"]
        self.assertEqual((single_with_sample["media_type"], single_with_sample["is_doku"]), ("doku", True))

        self.assertEqual(by_proj["Alpha.Reihe"]["media_type"], "tv")

        prof_doku_tv = by_proj["Terra.X.Gespeichert"]
        self.assertEqual((prof_doku_tv["media_type"], prof_doku_tv["is_doku"]), ("tv", True))
        self.assertIn("Doku-Serie erkannt", prof_doku_tv["reasons"])

        self.assertEqual(by_proj["Einzel.Doku.Gespeichert"]["media_type"], "doku")
        self.assertEqual((by_proj["Schema.Doku.OhneDest"]["media_type"], by_proj["Schema.Doku.OhneDest"]["is_doku"]), ("doku", True))
        self.assertEqual((by_proj["Normale.Serie.Gespeichert"]["media_type"], by_proj["Normale.Serie.Gespeichert"]["is_doku"]), ("tv", False))

    def test_e4_ak4_validators_emby_jellyfin_plex_and_none(self):
        emby = artwork_validators.get_validator("emby")
        jelly = artwork_validators.get_validator("jellyfin")
        plex = artwork_validators.get_validator("plex")
        none_v = artwork_validators.get_validator("none")
        empty_v = artwork_validators.get_validator("")

        self.assertTrue(issubclass(artwork_validators.NoneArtworkValidator, artwork_validators.ArtworkValidator))
        self.assertFalse(issubclass(artwork_validators.NoneArtworkValidator, artwork_validators.EmbyArtworkValidator))
        self.assertEqual(none_v.get_season_poster_names(1), [])
        self.assertEqual((emby.supports_season_posters, jelly.supports_season_posters, plex.supports_season_posters, none_v.supports_season_posters, empty_v.server_name), (True, True, True, False, "emby"))
        self.assertEqual((emby.get_preferred_season_poster_name(1), emby.get_preferred_season_poster_name(0)), ("season01.jpg", "season-specials.jpg"))
        self.assertEqual((jelly.get_preferred_season_poster_name(1), jelly.get_preferred_season_poster_name(0)), ("season01-poster.jpg", "season-specials-poster.jpg"))
        self.assertEqual((plex.get_preferred_season_poster_name(1), plex.get_preferred_season_poster_name(0)), ("Staffel 1/season01.jpg", "Staffel 0/season-specials-poster.jpg"))

        plex_show = os.path.join(self.nas, "Serien", "PlexShow")
        os.makedirs(os.path.join(plex_show, "Staffel 02"), exist_ok=True)
        os.makedirs(os.path.join(plex_show, "Specials"), exist_ok=True)
        self.assertEqual(plex.resolve_season_poster_relpath(plex_show, 2), "Staffel 02/season02.jpg")
        self.assertEqual(plex.resolve_season_poster_relpath(plex_show, 0), "Specials/season-specials-poster.jpg")
        self.assertEqual(plex.resolve_season_poster_relpath(plex_show, 3), "Staffel 3/season03.jpg")

        self._mk("Staffel 02/season02.webp", PNG_BYTES, plex_show)
        self.assertEqual(plex.find_existing_artwork_relpath(plex_show, plex.get_season_poster_names(2)), "Staffel 02/season02.webp")

    def test_e4_ak2_existing_artwork_endpoint_security_and_episode_thumb_url(self):
        show_dir = os.path.join(self.nas, "Serien", "Dark")
        self._mk("poster.png", PNG_BYTES, show_dir)
        self._mk("fanart.png", PNG_BYTES, show_dir)
        self._mk("logo.png", PNG_BYTES, show_dir)
        self._mk("season02.png", PNG_BYTES, show_dir)
        self._mk("Staffel 1/Dark - S01E01 - Geheimnisse/Dark - S01E01 - Geheimnisse-thumb.png", PNG_BYTES, show_dir)

        for params in (
            {"show_folder": "Dark", "role": "poster", "nas_destination_id": "2"},
            {"show_folder": "Dark", "role": "backdrop", "nas_destination_id": "2"},
            {"show_folder": "Dark", "role": "logo", "nas_destination_id": "2"},
            {"show_folder": "Dark", "role": "season_poster", "season": "2", "nas_destination_id": "2"},
            {"show_folder": "Dark", "role": "episode_thumb", "season": "1", "episode": "1", "clean_title": "Dark - S01E01 - Geheimnisse", "nas_destination_id": "2"},
        ):
            r = self.client.get("/api/series/existing-artwork", query_string=params)
            self.assertEqual(r.status_code, 200, params)
            self.assertEqual(r.headers.get("Content-Type"), "image/png")
            self.assertEqual(r.headers.get("Content-Security-Policy"), "default-src 'none'")
            self.assertEqual(r.headers.get("X-Content-Type-Options"), "nosniff")
            self.assertEqual(r.data, PNG_BYTES)

        # Traversal rejected with 400
        for bad in ("../etc", "Dark/Sub", "Dark\\Sub", "..", ""):
            r = self.client.get("/api/series/existing-artwork", query_string={"show_folder": bad, "role": "poster"})
            self.assertEqual(r.status_code, 400, bad)

        # Symlink file & symlink show dir rejected with 400/404
        outside = self._mk("outside.png", PNG_BYTES, self.root)
        sym_show = os.path.join(self.nas, "Serien", "SymShow")
        os.makedirs(sym_show, exist_ok=True)
        os.symlink(outside, os.path.join(sym_show, "poster.png"))
        r_sym_file = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "SymShow", "role": "poster"})
        self.assertIn(r_sym_file.status_code, (400, 404))

        os.symlink(show_dir, os.path.join(self.nas, "Serien", "SymDir"))
        r_sym_dir = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "SymDir", "role": "poster"})
        self.assertIn(r_sym_dir.status_code, (400, 404))

        # Non-image file rejected with 404
        fake_show = os.path.join(self.nas, "Serien", "FakeImg")
        self._mk("poster.jpg", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", fake_show)
        r_fake = self.client.get("/api/series/existing-artwork", query_string={"show_folder": "FakeImg", "role": "poster"})
        self.assertEqual(r_fake.status_code, 404)

        # /api/artwork/episode-thumbs returns nas_preview_url when nas_exists=True
        self._mk("DarkProj/S01E01.mkv", b"0" * 1024)
        self._mk("DarkProj/S01E02.mkv", b"0" * 1024)
        with patch.object(mw_metadata, "fetch_episode_online_stills", return_value={}), patch.object(media, "probe_video_streams_for_artwork", return_value=None):
            r_et = self.client.post("/api/artwork/episode-thumbs", json={
                "project": "DarkProj",
                "show_name": "Dark",
                "nas_destination_id": "2",
                "items": [
                    {"file": "S01E01.mkv", "season": 1, "episode": 1, "clean_title": "Dark - S01E01 - Geheimnisse"},
                    {"file": "S01E02.mkv", "season": 1, "episode": 2, "clean_title": "Dark - S01E02 - Luegen"},
                ],
            })
        self.assertEqual(r_et.status_code, 200)
        items = r_et.get_json()["items"]
        self.assertTrue(items[0]["nas_exists"])
        self.assertIn("/api/series/existing-artwork?", items[0]["nas_preview_url"])
        self.assertIn("role=episode_thumb", items[0]["nas_preview_url"])
        self.assertFalse(items[1]["nas_exists"])
        self.assertIsNone(items[1]["nas_preview_url"])

    def test_e4_ak4_detect_and_candidates_season_posters(self):
        show_nas = os.path.join(self.nas, "Serien", "Dark")
        self._mk("season01.png", PNG_BYTES, show_nas)
        self._mk("season02.png", PNG_BYTES, show_nas)
        # Non-season folder containing "s 5" must NOT be misparsed as season 5
        os.makedirs(os.path.join(show_nas, "Extras 5"), exist_ok=True)
        self._mk("Extras 5/folder.png", PNG_BYTES, show_nas)

        d_emby = self.client.get("/api/series/detect", query_string={"project_name": "Dark", "nas_destination_id": "2"}).get_json()
        self.assertEqual((d_emby["media_server"], d_emby["supports_season_posters"]), ("emby", True))
        self.assertEqual(d_emby["existing_artwork"]["season_posters"], {"1": "season01.png", "2": "season02.png"})

        # Candidates with season=2 merges TMDb season posters & TVDB type=7 seasonId match
        with patch.object(mw_metadata, "TMDB_API_KEY", "k" * 32), \
             patch.object(mw_metadata, "get_tvdb_token", return_value="tok"), \
             patch.object(mw_metadata, "fetch_json_with_retry", side_effect=[
                 {"posters": [], "backdrops": [], "logos": []},
                 {"posters": [{"file_path": "/s2_de.jpg", "iso_639_1": "de", "width": 680, "height": 1000}]},
                 {"data": {
                     "seasons": [{"id": 502, "number": 2}, {"id": 501, "number": 1}],
                     "artworks": [
                         {"type": 7, "seasonId": 502, "image": "/banners/s2_tvdb.jpg", "language": "deu", "score": 10},
                         {"type": 7, "seasonId": 501, "image": "/banners/s1_other.jpg", "language": "deu", "score": 99},
                     ],
                 }},
             ]):
            c_res = self.client.post("/api/artwork/candidates", json={
                "media_type": "tv", "provider": "tmdb_tv", "show_id": "70523", "tmdb_id": "70523", "tvdb_id": "81189", "season": 2,
            }).get_json()
        self.assertEqual((c_res["media_server"], c_res["supports_season_posters"]), ("emby", True))
        sp_urls = [c["url"] for c in c_res["season_posters"]]
        self.assertEqual(sp_urls, [f"{TMDB_BASE}/s2_de.jpg", "https://artworks.thetvdb.com/banners/s2_tvdb.jpg"])

    def test_e4_ak4_preview_process_season_posters_and_none_server(self):
        show_nas = os.path.join(self.nas, "Serien", "Dark")
        self._mk("season02.png", PNG_BYTES, show_nas)
        self._mk("DarkRun/e1.mkv", b"0" * 512)
        pv_body = {
            "media_type": "tv", "project_name": "DarkRun", "show_name": "Dark", "provider": "manual", "show_id": "manual",
            "season": "2", "mappings": {"e1.mkv": {"season": 2, "episode": 1, "title": "Start"}},
            "nas_destination_id": "2", "copy_to_nas": True,
            "artwork_overrides": {"season_posters": {"2": {"mode": "upload", "data_url": PNG_DATA_URL}}},
        }
        st_emby = self.client.post("/api/preview_process", json=pv_body).get_json()["series_existing_status"]
        self.assertEqual(st_emby["artwork"]["season_posters"], {"2": "update"})

        self.settings["media_server"] = "none"
        d_none = self.client.get("/api/series/detect", query_string={"project_name": "Dark", "nas_destination_id": "2"}).get_json()
        self.assertEqual((d_none["media_server"], d_none["supports_season_posters"]), ("none", False))
        st_none = self.client.post("/api/preview_process", json=pv_body).get_json()["series_existing_status"]
        self.assertNotIn("season_posters", st_none["artwork"])

    def test_e4_ak4_worker_season_posters_emby_jellyfin_plex_none_and_auto_protection(self):
        auto_png = _make_png(420, 630)

        def _fake_save(mode, payload, target_dir, base_stem, role="poster", label=""):
            if mode == "url":
                out_p = os.path.join(target_dir, f"{base_stem}.png")
                with open(out_p, "wb") as fh:
                    fh.write(auto_png)
                return out_p
            return orig_save(mode, payload, target_dir, base_stem, role=role, label=label)

        orig_save = mw_metadata._save_series_artwork_item
        for srv, expected_rel, setup_dir in (
            ("emby", "season02.png", None),
            ("jellyfin", "season02-poster.png", None),
            ("plex", "Staffel 02/season02.png", "Staffel 02"),
        ):
            self.settings["media_server"] = srv
            val = artwork_validators.get_validator(srv)
            ob_s = os.path.join(self.outbox, "Serien", f"Show_{srv}")
            ns_s = os.path.join(self.nas, "Serien", f"Show_{srv}")
            os.makedirs(ob_s, exist_ok=True)
            os.makedirs(ns_s, exist_ok=True)
            if setup_dir:
                os.makedirs(os.path.join(ob_s, setup_dir), exist_ok=True)
                os.makedirs(os.path.join(ns_s, setup_dir), exist_ok=True)

            # S1 pre-existing on NAS must stay protected in "auto" mode even when online candidate exists
            s1_rel = val.resolve_season_poster_relpath(ns_s, 1)
            self._mk(s1_rel, b"KEEP_S1_NAS", ns_s)
            # S3 pre-existing in Outbox must stay protected in "auto" mode even when online candidate exists
            s3_rel = val.resolve_season_poster_relpath(ob_s, 3)
            self._mk(s3_rel, b"KEEP_S3_OUTBOX", ob_s)
            # Competing old extension for S2 on NAS should be replaced on explicit upload
            old_s2_jpg = os.path.splitext(expected_rel)[0] + ".jpg"
            self._mk(old_s2_jpg, b"OLD_S2", ns_s)
            # Non-season folder "Extras 5" must NOT trigger season 5 transfer
            os.makedirs(os.path.join(ob_s, "Extras 5"), exist_ok=True)
            self._mk("Extras 5/folder.png", b"NOT_A_SEASON", ob_s)

            ovr = {"season_posters": {"1": "auto", "2": {"mode": "upload", "data_url": PNG_DATA_URL}, "3": "auto", "4": "auto"}}
            with patch.object(mw_metadata, "fetch_tmdb_season_poster_candidates", side_effect=lambda _sid, s, limit=1: [{"url": f"{TMDB_BASE}/s{s}.jpg"}]), \
                 patch.object(mw_metadata, "_save_series_artwork_item", side_effect=_fake_save):
                sp_res = mw_metadata.apply_season_poster_overrides(
                    ob_s, ovr, mapped_seasons={1, 2, 3, 4}, provider="tmdb_tv", show_id="70523",
                    existing_check_dir=ns_s, settings=self.settings,
                )
            self.assertEqual(sp_res["1"]["mode"], "keep", srv)
            self.assertEqual(sp_res["3"]["mode"], "keep", srv)
            self.assertEqual(sp_res["4"]["mode"], "auto_online", srv)
            self.assertTrue(os.path.isfile(os.path.join(ob_s, expected_rel)), srv)
            self.assertFalse(os.path.exists(os.path.join(ob_s, s1_rel)), srv)
            with open(os.path.join(ob_s, s3_rel), "rb") as fh:
                self.assertEqual(fh.read(), b"KEEP_S3_OUTBOX", srv)

            processor._handle_transfer_task(
                {"type": "show_metadata_nas_transfer", "dest_show_dir_outbox": ob_s, "dest_show_dir_nas": ns_s, "artwork_overrides": ovr, "mapped_seasons": [1, 2, 3, 4], "show_name": f"Show_{srv}"},
                None, {}, {}, threading.Lock(), 1, lambda _m: None, lambda: None,
            )
            with open(os.path.join(ns_s, expected_rel), "rb") as fh:
                self.assertEqual(fh.read(), PNG_BYTES, srv)
            self.assertFalse(os.path.exists(os.path.join(ns_s, old_s2_jpg)), srv)
            with open(os.path.join(ns_s, s1_rel), "rb") as fh:
                self.assertEqual(fh.read(), b"KEEP_S1_NAS", srv)
            s4_rel = os.path.splitext(val.resolve_season_poster_relpath(ns_s, 4))[0] + ".png"
            with open(os.path.join(ns_s, s4_rel), "rb") as fh:
                self.assertEqual(fh.read(), auto_png, srv)
            self.assertFalse(os.path.exists(os.path.join(ns_s, "Extras 5")), srv)

        # media_server="none" skips writing season posters completely
        self.settings["media_server"] = "none"
        ob_none = os.path.join(self.outbox, "Serien", "Show_none")
        res_none = mw_metadata.apply_season_poster_overrides(ob_none, {"season_posters": {"2": {"mode": "upload", "data_url": PNG_DATA_URL}}}, mapped_seasons={2}, settings=self.settings)
        self.assertEqual(res_none, {})
        self.assertFalse(os.path.exists(os.path.join(ob_none, "season02.png")))


if __name__ == "__main__":
    unittest.main()
