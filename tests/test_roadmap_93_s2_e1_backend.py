"""Backend tests for ROADMAP #93 Stufe 2 — Etappe E1 (E1-AK1 .. E1-AK5)."""

import base64, os, socket, struct, sys, tempfile, threading, unittest, urllib.error, urllib.request
import xml.etree.ElementTree as ET
from unittest.mock import patch
from flask import Flask

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from gui import mw_metadata
from gui.api.queue_api import queue_api
from gui.api.search_api import search_api
from gui.core import artwork_validators, cleanup, media, nfo_helper, series_helper, utils
import gui.workers.processor as processor

_K, _T, _V = "0123456789abcdef0123456789abcdef", "https://image.tmdb.org/t/p/original", "https://artworks.thetvdb.com/banners"
_PNG = lambda w, h: b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0) + b"\x00" * 8 + b"IEND\xaeB`\x82"
_JPG = lambda w, h: (lambda s: b"\xff\xd8\xff\xc0" + struct.pack(">H", len(s) + 2) + s + b"\xff\xd9")(struct.pack(">BHHB", 8, h, w, 1) + b"\x01\x11\x00")
_DU = lambda raw: f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}"

def _rd(path, binary=False):
    with open(path, "rb" if binary else "r", encoding=None if binary else "utf-8") as fh: return fh.read()

def _wr(path, data):
    with open(path, "wb" if isinstance(data, (bytes, bytearray)) else "w", encoding=None if isinstance(data, (bytes, bytearray)) else "utf-8") as fh: fh.write(data)


class TestRoadmap93S2E1Backend(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.root = self.tmp.name
        self.inbox, self.outbox, self.nas = (f"{self.root}/{n}" for n in ("in", "out", "nas"))
        for d in (self.inbox, self.outbox, f"{self.nas}/Serien", f"{self.nas}/Dokus/Doku-Serien"): os.makedirs(d, exist_ok=True)
        utils._MOCK_SETTINGS = {
            "inbox_dir": self.inbox, "outbox_dir": self.outbox, "nas_root": self.nas, "media_server": "emby",
            "sync_categories": [{"id": "cat_tv", "name": "Serien", "nas_sub": "/Serien", "pcloud_remote": ""}, {"id": "cat_doku_tv", "name": "Doku-Serien", "nas_sub": "/Dokus/Doku-Serien", "pcloud_remote": ""}],
            "storage_targets": [{"id": "nas", "type": "nas", "enabled": True, "root_path": self.nas}],
        }
        app = Flask(__name__); app.register_blueprint(search_api, url_prefix="/api"); app.register_blueprint(queue_api, url_prefix="/api")
        self.c = app.test_client()

    def tearDown(self):
        utils._MOCK_SETTINGS = None; self.tmp.cleanup()

    def _mk(self, rel, data=b"v" * 64, base=None):
        p = os.path.join(base or self.inbox, rel); os.makedirs(os.path.dirname(p), exist_ok=True); _wr(p, data); return p

    def _p(self, url, pl): return self.c.post(url, json=pl)
    def _g(self, url, **q): return self.c.get(url, query_string=q)
    def _tv(self, proj, **kw): return {"media_type": "tv", "project_name": proj, "show_name": kw.pop("show_name", proj), "season": kw.pop("season", "1"), "mappings": kw.pop("mappings", {"e1.mkv": "1"}), **kw}

    def test_e1_ak1_direct_tv_urls_ssrf_and_nas_show_folder(self):
        eq, ok, no, ra = self.assertEqual, self.assertTrue, self.assertFalse, self.assertRaises
        fail = lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("No net"))
        with patch.object(socket, "getaddrinfo", side_effect=fail), patch.object(urllib.request, "urlopen", side_effect=fail), patch.object(mw_metadata, "_fetch_pinned_bytes", side_effect=fail):
            for u, pv, eid in (("https://www.fernsehserien.de/dark/episodenguide/staffel-1", "fernsehserien", "dark"), ("https://www.themoviedb.org/tv/70523-dark?language=de-DE", "tmdb_tv", "70523"), ("https://thetvdb.com/series/game-of-thrones", "tvdb", "game-of-thrones"), ("https://www.thetvdb.com/series/121361/seasons/official/1", "tvdb", "121361")):
                r = self._g("/api/search", type="tv", q=u); d = r.get_json()
                eq((r.status_code, len(d), d[0]["provider"], d[0]["id"], d[0]["media_type"]), (200, 1, pv, eid, "tv"), u)
            for b in ("http://127.0.0.1:8080/?fernsehserien.de", "https://evil-fernsehserien.de/x", "https://sub.fernsehserien.de/x", "https://100.64.0.1/fernsehserien.de", "https://u@www.fernsehserien.de/dark", "https://www.fernsehserien.de/../../etc/passwd"):
                eq(self._g("/api/search", type="tv", q=b).get_json(), [], b)

        for b in ("http://127.0.0.1:8080/?fernsehserien.de", "https://evil-fernsehserien.de/x", "../x", "a/b"):
            with ra(ValueError): mw_metadata.get_fernsehserien_episodes(b, 1)
            eq(self._g("/api/fetch-episodes", provider="fernsehserien", show_id=b, season="1").status_code, 400)

        h = b'<td class="episodenliste-episodennummer">1</td><span itemprop="name">Geheimnisse</span>'
        with patch.object(mw_metadata, "_fetch_pinned_bytes", side_effect=[urllib.error.URLError("stall"), (h, {})]) as mp, patch.object(mw_metadata.time, "sleep", lambda _s: None):
            eq(mw_metadata.get_fernsehserien_episodes("https://fernsehserien.de/dark/episodenguide/staffel-2", 1), {"1": "Geheimnisse"})
        eq((mp.call_count, mp.call_args[0][:2]), (2, ("https://www.fernsehserien.de/dark/episodenguide/staffel-1", mw_metadata.FERNSEHSERIEN_ALLOWED_HOSTS)))
        with patch.object(mw_metadata, "_fetch_pinned_bytes", side_effect=urllib.error.HTTPError("u", 404, "NF", None, None)) as m404:
            eq(mw_metadata.get_fernsehserien_episodes("dark", 1), {})
        eq(m404.call_count, 1)
        ok(isinstance(mw_metadata.FERNSEHSERIEN_ALLOWED_HOSTS, frozenset))
        no(mw_metadata._is_hostname_in_domains("evil.fernsehserien.de", mw_metadata.FERNSEHSERIEN_ALLOWED_HOSTS))
        no(mw_metadata._is_hostname_in_domains("x.artworks.thetvdb.com", mw_metadata.SERIES_ARTWORK_ALLOWED_HOSTS))
        with patch.object(mw_metadata, "_resolve_addrinfo_with_deadline", return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))]):
            with ra(ValueError): mw_metadata.get_fernsehserien_episodes("dark", 1)

        self._mk("S/e1.mkv"); ntv = f"{self.nas}/Serien"
        for bv in (None, "", "  ", "\t\n", 123, ["a"], {"a": 1}):
            self.assertIsNone(series_helper.validate_nas_show_folder(bv, category_root=ntv))
            eq(self._p("/api/preview_process", self._tv("S", nas_show_folder=bv)).status_code, 200)
        eq(series_helper.validate_nas_show_folder("Yu_Gi_Oh! [TMDB_TV]  ", category_root=ntv), "Yu Gi Oh!")
        os.makedirs(f"{self.root}/esc", exist_ok=True); os.symlink(f"{self.root}/esc", f"{ntv}/escape_link")
        for bf in ("../Filme", "a/b", "a\\b", "..", ".", "a\nb", "a\x00b", "escape_link"):
            with ra(ValueError): series_helper.validate_nas_show_folder(bf, category_root=ntv)
            pl = self._tv("S", nas_show_folder=bf)
            eq((self._p("/api/preview_process", pl).status_code, self._p("/api/process", pl).status_code), (400, 400), bf)

    def test_e1_ak2_7_providers_nfo_read_no_tmdb_fallthrough_and_inbox_root(self):
        eq, ok, no = self.assertEqual, self.assertTrue, self.assertFalse
        for lp in ("tvmaze", "fernsehserien"):
            d = f"{self.root}/leg_{lp}"; os.makedirs(d, exist_ok=True)
            no(mw_metadata.generate_tvshow_nfo(lp, "9", d)["nfo"]); no(os.path.exists(f"{d}/tvshow.nfo"))
        tvdb = {"data": {"name": "V", "overview": "O", "firstAired": "2020-01-01", "genres": [{"name": "Drama"}], "artworks": []}}
        tmdb = {"name": "M", "overview": "O", "first_air_date": "2021-05-01", "genres": [{"name": "Sci-Fi"}], "content_ratings": {"results": [{"iso_3166_1": "DE", "rating": "12"}]}}
        with patch.object(mw_metadata, "TMDB_API_KEY", _K), patch.object(mw_metadata, "get_tvdb_token", return_value="t"), patch.object(mw_metadata, "fetch_json_with_retry", side_effect=lambda rf, **_k: tvdb if "thetvdb" in rf().full_url else tmdb), patch.object(mw_metadata, "fetch_tmdb_images", return_value={}):
            for pv, sid in (("tvdb", "1"), ("tmdb_tv", "2"), ("tmdb_tv_en", "3"), ("mediathek", "TX"), ("tvmaze", "4"), ("fernsehserien", "dark"), ("manual", '{"title":"M"}'), ("ytdlp", "y1")):
                od = f"{self.root}/p_{pv}"; os.makedirs(od, exist_ok=True)
                ok(mw_metadata.generate_tvshow_nfo(pv, sid, od, nfo_overrides={"title": f"T-{pv}", "plot": "", "year": "2024", "fsk": "12", "genres": ["Doku", "Wissen"]})["nfo"], pv)
                m = nfo_helper.read_nfo_metadata(f"{od}/tvshow.nfo")
                eq((m["title"], m["year"], m["fsk"], m["genres"]), (f"T-{pv}", "2024", "12", ["Doku", "Wissen"]), pv)
                self.assertIn(m["plot"], ("", None), pv)

        bm = nfo_helper.read_nfo_metadata(self._mk("bad.nfo", b"<tvshow><title>A & B</title><mpaa>FSK 16</mpaa><genre>Krimi</genre></tvshow>", self.root))
        eq((bm["fsk"], bm["genres"]), ("16", ["Krimi"]))

        ed = f"{self.root}/ep_nt"; os.makedirs(ed, exist_ok=True)
        with patch.object(mw_metadata, "make_tmdb_request", side_effect=AssertionError("No TMDb")), patch.object(mw_metadata, "fetch_tvmaze", return_value={"1": {"title": "TVm", "date": "2022-01-01"}}), patch.object(mw_metadata, "get_fernsehserien_episodes", return_value={"1": "FS"}):
            eq(mw_metadata.generate_episode_nfo("tvmaze", "4", 1, 1, ed, "e1"), {"nfo": True, "thumb": False})
            eq(mw_metadata.generate_episode_nfo("fernsehserien", "dark", 1, 1, ed, "e2"), {"nfo": True, "thumb": False})
        eq((ET.parse(f"{ed}/e1.nfo").find("title").text, ET.parse(f"{ed}/e2.nfo").find("title").text), ("TVm", "FS"))

        self._mk("DP/e1.mkv")
        with patch.object(mw_metadata, "get_fernsehserien_episodes", return_value={"1": "Geheimnisse"}):
            eq(self._p("/api/preview_process", self._tv("DP", show_name="Dark", provider="fernsehserien", show_id="dark")).get_json()["renames"][0]["new"], "Dark - S01E01 - Geheimnisse.mkv")

        with patch.object(mw_metadata, "fetch_show_nfo_data", side_effect=lambda p, s: {"title": f"S-{p}", "plot": "P", "year": "2020", "fsk": "12", "genres": ["Drama"], "keywords": ["sci-fi"], "plot_en": "", "title_en": ""}), patch("gui.core.collections.list_collections", return_value=[]):
            cr = self._p("/api/metadata/fetch", {"media_type": "tv", "providers": [{"provider": "tvdb", "show_id": "1"}, {"provider": "tmdb_tv", "show_id": "2"}]}).get_json()
        eq(cr["provider_order"], ["tvdb", "tmdb_tv"]); self.assertIn("collection_suggestions", cr["providers"]["tmdb_tv"])

        self._mk("L.S01E01.mkv")
        with patch.object(processor, "ensure_nas_mounted", return_value=True), patch.object(processor, "run_rsync_with_progress", return_value=True), patch.object(media, "probe_video_streams_for_artwork", return_value={"video_stream_index": None}):
            processor.process_worker(self._tv("L.S01E01.mkv", show_name="Loose", provider="manual", show_id='{"title":"Loose"}', mappings={"L.S01E01.mkv": {"season": 1, "episode": 1, "title": "Start"}}, copy_to_nas=False, copy_to_pcloud=False, convert=False))
        no(os.path.exists(f"{self.inbox}/tvshow.nfo")); ok(os.path.isfile(f"{self.outbox}/Serien/Loose/tvshow.nfo"))

    def test_e1_ak3_candidates_webp_multi_backdrop_and_pinned_overrides(self):
        eq, ok, no, ra = self.assertEqual, self.assertTrue, self.assertFalse, self.assertRaises
        for srv in ("emby", "jellyfin", "plex"):
            v = artwork_validators.get_validator(srv)
            ok(any(n.endswith(".webp") for n in v.get_series_poster_names()) and any(n.endswith(".webp") for n in v.get_movie_backdrop_names("a.mkv")))
        ok(cleanup._NUMBERED_BACKDROP_RE.match("fanart-2.webp"))

        va = {"data": {"artworks": [{"type": 2, "image": "/banners/en.jpg", "language": "eng", "score": 5}, {"type": 2, "image": "/banners/de.jpg", "language": "deu", "score": 1}, {"type": 2, "image": f"{_V}/0.jpg", "language": None, "score": 9}, {"type": 3, "image": "/banners/bg.jpg", "language": "", "score": 8}, {"type": 23, "image": "/banners/lg.png", "language": "deu", "score": 4}]}}
        ma = {"posters": [{"file_path": "/tp.jpg", "iso_639_1": "de"}], "backdrops": [], "logos": []}
        with patch.object(mw_metadata, "TMDB_API_KEY", _K), patch.object(mw_metadata, "get_tvdb_token", return_value="t"), patch.object(mw_metadata, "fetch_json_with_retry", side_effect=lambda rf, **_k: va if "thetvdb" in rf().full_url else ma):
            dt = self._p("/api/artwork/candidates", {"media_type": "tv", "provider": "tvdb", "show_id": "7"}).get_json()
            eq(([p["url"] for p in dt["posters"]], dt["logos"][0]["url"]), ([f"{_V}/de.jpg", f"{_V}/0.jpg", f"{_V}/en.jpg"], f"{_V}/lg.png"))
            eq(self._p("/api/artwork/candidates", {"media_type": "tv", "provider": "tmdb_tv", "show_id": "8"}).get_json()["posters"][0]["url"], f"{_T}/tp.jpg")

        self._mk("G1.mkv")
        with patch.object(mw_metadata, "resolve_doku_artwork_candidates", return_value={"posters": [{"staged_id": "a" * 32, "url": f"/api/artwork/staged/{'a'*32}"}], "backdrops": [], "source_mode": "doku"}) as md:
            rg = self._p("/api/artwork/candidates", {"media_type": "tv", "provider": "mediathek", "project": "", "files": ["G1.mkv"]})
        eq((rg.status_code, md.call_args.kwargs["project"]), (200, "G1.mkv"))
        eq(self._p("/api/artwork/candidates", {"media_type": "tv", "provider": "mediathek", "files": ["../bad.mkv"]}).status_code, 400)

        with ra(ValueError): mw_metadata.decode_and_validate_series_uploaded_image(_DU(_PNG(100, 50)), role="poster")
        eq(mw_metadata.decode_and_validate_series_uploaded_image(_DU(_PNG(400, 155)), role="logo")[1], ".png")
        with ra(ValueError): mw_metadata.validate_series_artwork_image_url("https://evil.example.com/a.jpg")
        eq(mw_metadata.validate_series_artwork_image_url(f"{_V}/a.webp"), ".webp")

        od = f"{self.root}/ao"; os.makedirs(od, exist_ok=True)
        with patch.object(mw_metadata, "_fetch_pinned_bytes", return_value=(_JPG(1280, 720), {"Content-Type": "image/jpeg"})) as mp, patch.object(mw_metadata, "_download_with_timeout", side_effect=AssertionError("No auto dl")):
            res = mw_metadata.generate_tvshow_nfo("manual", '{"title":"A"}', od, artwork_overrides={"poster": {"mode": "upload", "data_url": _DU(_PNG(600, 900))}, "logo": {"mode": "upload", "data_url": _DU(_PNG(400, 155))}, "backdrop": {"mode": "multi", "items": [{"mode": "url", "url": f"{_V}/b1.jpg"}, {"mode": "url", "url": f"{_T}/b2.jpg"}]}})
        ok(res["poster"] and res["fanart"] and res["logo"] and mp.call_count == 2 and all(os.path.isfile(f"{od}/{fn}") for fn in ("poster.png", "logo.png", "fanart.jpg", "fanart-1.jpg")))
        no(any(fn.endswith(".part") for fn in os.listdir(od)))

    def test_e1_ak4_thumb_written_worker_rename_fallback_and_episode_thumbs_api(self):
        eq, ok = self.assertEqual, self.assertTrue
        d = f"{self.root}/tf"; os.makedirs(d, exist_ok=True)
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value={"name": "E1", "overview": "", "still_path": None}):
            eq(mw_metadata.generate_episode_nfo("tmdb_tv", "10", 1, 1, d, "E1"), {"nfo": True, "thumb": False})
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value={"name": "E2", "overview": "", "still_path": "/s.jpg"}), patch.object(mw_metadata, "_download_with_timeout", side_effect=OSError("fail")):
            eq(mw_metadata.generate_episode_nfo("tmdb_tv", "10", 1, 2, d, "E2"), {"nfo": True, "thumb": False})
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value={"name": "E3", "overview": "", "still_path": "/s3.jpg"}), patch.object(mw_metadata, "_download_with_timeout", side_effect=lambda _u, p: _wr(p, _JPG(640, 360))):
            eq(mw_metadata.generate_episode_nfo("tmdb_tv", "10", 1, 3, d, "E3"), {"nfo": True, "thumb": True})

        self._mk("DS/r1.mkv"); self._mk("DS/r2.mkv")
        st = mw_metadata.stage_artwork_bytes(_JPG(1280, 720), ext=".jpg", width=1280, height=720)
        order, pr_ok = [], {"video_stream_index": 0, "duration": 600.0, "width": 1280, "height": 720, "is_bt2020": False}
        def _ext(_v, _i, _d, td, scene_offset=0, **_k):
            order.append("ext"); p = f"{td}/s0.jpg"; _wr(p, _JPG(1280, 720)); return [{"path": p, "timestamp_sec": 30.0 + scene_offset * 10, "size": 30000}]
        def _conv(**kw):
            stem = os.path.splitext(kw["target_filepath"])[0]; order.append(("conv", os.path.basename(stem))); ok(os.path.isfile(f"{stem}-thumb.jpg")); return False, None
        with patch.object(processor, "ensure_nas_mounted", return_value=True), patch.object(processor, "run_rsync_with_progress", return_value=True), patch.object(media, "probe_video_streams_for_artwork", return_value=pr_ok), patch.object(media, "extract_video_scene_frames", side_effect=_ext), patch.object(media, "execute_video_conversion", side_effect=_conv):
            processor.process_worker(self._tv("DS", show_name="Doku", provider="manual", show_id='{"title":"Doku"}', explicit_renames=[{"old": "r1.mkv", "new": "Doku - S01E01 - Eins.mkv"}, {"old": "r2.mkv", "new": "Doku - S01E02 - Zwei.mkv"}], mappings={"r1.mkv": {"season": 1, "episode": 1, "title": "Eins"}, "r2.mkv": {"season": 1, "episode": 2, "title": "Zwei"}}, episode_artwork_overrides={"r1.mkv": {"mode": "staged", "id": st["id"]}}, convert=True, delete_original=True, copy_to_nas=False, copy_to_pcloud=False))
        ok(os.path.isfile(f"{self.outbox}/Serien/Doku/Staffel 1/Doku - S01E01 - Eins/Doku - S01E01 - Eins-thumb.jpg"))
        ok(os.path.isfile(f"{self.outbox}/Serien/Doku/Staffel 1/Doku - S01E02 - Zwei/Doku - S01E02 - Zwei-thumb.jpg"))
        self.assertLess(order.index("ext"), order.index(("conv", "Doku - S01E02 - Zwei")))

        self._mk("G/e1.mkv", b"v" * 2048); self._mk("G/e2.mkv", b"v" * 2048); self._mk("G/sample.mkv", b"v" * 64)
        os.symlink(self._mk("ext.mkv", base=self.root), f"{self.inbox}/G/link.mkv")
        for bp in ({"project": "G", "files": ["../ext.mkv"]}, {"project": "G", "files": ["link.mkv"]}, {"project": "G", "files": ["sample.mkv"]}, {"project": "G", "files": ["e1.mkv"] * 31}, {"project": "G", "files": ["e1.mkv"], "scene_offset": 9}):
            eq(self._p("/api/artwork/episode-thumbs", bp).status_code, 400)
        self._mk("Serien/G/Staffel 1/G - S01E01 - E1/G - S01E01 - E1-thumb.jpg", _JPG(640, 360), self.nas)
        with patch.object(mw_metadata, "fetch_episode_online_stills", return_value={(1, 1): {"url": f"{_T}/s1.jpg", "thumb_url": f"{_T}/s1.jpg"}}), patch.object(media, "probe_video_streams_for_artwork", return_value=pr_ok), patch.object(media, "extract_video_scene_frames", side_effect=_ext):
            resp = self._p("/api/artwork/episode-thumbs", {"project": "G", "provider": "tmdb_tv", "show_id": "55", "show_name": "G", "scene_offset": 2, "items": [{"file": "e1.mkv", "season": 1, "episode": 1, "clean_title": "G - S01E01 - E1"}, {"file": "e2.mkv", "season": 1, "episode": 2, "clean_title": "G - S01E02 - E2"}]})
        its = resp.get_json()["items"]
        eq((resp.status_code, its[0]["source"], its[0]["nas_exists"], its[1]["source"], its[1]["nas_exists"], its[1]["scene_offset"]), (200, "online", True, "video_scene", False, 2))
        ok(its[1]["staged_id"])

    def test_e1_ak5_detect_preview_status_and_selective_nas_transfer(self):
        eq, ok, no = self.assertEqual, self.assertTrue, self.assertFalse
        ns = f"{self.nas}/Dokus/Doku-Serien/Terra X"; os.makedirs(ns, exist_ok=True)
        nn = self._mk("tvshow.nfo", b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<tvshow><title>Terra X</title><year>2008</year><plot>Alt</plot><mpaa>FSK 6</mpaa><genre>Doku</genre><tvdbid>81189</tvdbid><actor><name>Dirk</name></actor><set><name>ZDF</name></set><mw_provider>tvdb</mw_provider><mw_showid>81189</mw_showid></tvshow>\n', ns)
        for fn, data in (("poster.jpg", b"OP"), ("fanart.jpg", b"OB0"), ("fanart-1.webp", b"OB1"), ("logo.png", b"OL")): self._mk(fn, data, ns)
        with patch("gui.api.search_api.ensure_nas_mounted", return_value=True):
            dd = self._g("/api/series/detect", project_name="Terra X", nas_destination_id="all").get_json()
        eq((dd["matched_destination_id"], dd["existing_nfo"], dd["existing_artwork"]), ("cat_doku_tv", {"title": "Terra X", "year": "2008", "plot": "Alt", "fsk": "6", "genres": ["Doku"]}, {"poster": "poster.jpg", "backdrop": "fanart.jpg", "backdrops": ["fanart.jpg", "fanart-1.webp"], "backdrop_count": 2, "logo": "logo.png", "season_posters": {}}))

        self._mk("TX2/e1.mkv")
        st = self._p("/api/preview_process", self._tv("TX2", show_name="Terra X", nas_destination_id="cat_doku_tv", season="2", nfo_overrides={"show": {"plot": "Neu", "dirty_fields": ["plot"]}}, artwork_overrides={"poster": "keep", "backdrop": {"mode": "url", "url": f"{_T}/n.jpg"}, "logo": "none"})).get_json()["series_existing_status"]
        eq((st["fields"], st["artwork"]), ({"title": "keep", "year": "keep", "plot": "update", "fsk": "keep", "genres": "keep"}, {"poster": "keep", "backdrop": "update", "logo": "keep", "season_posters": {"2": "create"}}))

        ob, lk = f"{self.outbox}/Dokus/Doku-Serien/Terra X", threading.Lock()
        self._mk("tvshow.nfo", b"<tvshow><title>WRONG</title></tvshow>", ob); self._mk("poster.jpg", b"NP", ob); self._mk("fanart.jpg", b"NB", ob)
        processor._handle_transfer_task({"type": "show_metadata_nas_transfer", "dest_show_dir_outbox": ob, "dest_show_dir_nas": ns, "provider": "tvdb", "show_id": "81189", "show_name": "Terra X", "show_overrides": {"title": "IGN", "plot": "Neu Plot", "dirty_fields": ["plot"]}, "artwork_overrides": {"poster": "keep", "logo": "none", "backdrop": {"mode": "url", "url": f"{_T}/n.jpg"}}}, None, {}, {}, lk, 1, lambda _m: None, lambda: None)
        xml = _rd(nn)
        for exp in ("<title>Terra X</title>", "<plot>Neu Plot</plot>", "<name>Dirk</name>", "<tvdbid>81189</tvdbid>", "<name>ZDF</name>"): self.assertIn(exp, xml)
        self.assertNotIn("WRONG", xml)
        eq((_rd(f"{ns}/poster.jpg", True), _rd(f"{ns}/logo.png", True), _rd(f"{ns}/fanart.jpg", True)), (b"OP", b"OL", b"NB"))
        no(os.path.exists(f"{ns}/fanart-1.webp"))
        processor._handle_transfer_task({"type": "show_metadata_nas_transfer", "dest_show_dir_outbox": ob, "dest_show_dir_nas": ns, "artwork_overrides": {"backdrop": "none"}, "show_name": "Terra X"}, None, {}, {}, lk, 1, lambda _m: None, lambda: None)
        ok(os.path.isfile(f"{ns}/fanart.jpg"))

    def test_r1_f4_folder_project_cleans_stale_outbox_artwork_and_patches_outbox_nfo(self):
        eq, ok, no = self.assertEqual, self.assertTrue, self.assertFalse
        self._mk("ShowOrd/e1.mkv")
        ob = f"{self.outbox}/Serien/ShowOrd"
        ns = f"{self.nas}/Serien/ShowOrd"
        os.makedirs(ob, exist_ok=True); os.makedirs(ns, exist_ok=True)
        for fn, data in (("fanart.jpg", b"OLD_BD0"), ("fanart-1.jpg", b"OLD_BD1"), ("fanart-2.jpg", b"OLD_BD2"), ("poster.png", b"OLD_PNG"), ("logo.png", b"OLD_LOGO")):
            self._mk(fn, data, ob)
        ob_nfo = self._mk("tvshow.nfo", b'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<tvshow><title>ShowOrd</title><plot>Alt Outbox</plot><actor><name>Alice</name></actor></tvshow>\n', ob)
        for fn, data in (("fanart.jpg", b"NAS_BD0"), ("fanart-1.jpg", b"NAS_BD1"), ("poster.png", b"NAS_PNG"), ("logo.png", b"NAS_LOGO")):
            self._mk(fn, data, ns)
        new_bd = _JPG(1280, 720)
        new_poster_du = f"data:image/jpeg;base64,{base64.b64encode(_JPG(600, 900)).decode('ascii')}"
        art_ovr = {"backdrop": {"mode": "url", "url": f"{_T}/fresh_bd.jpg"}, "poster": {"mode": "upload", "data_url": new_poster_du}, "logo": {"mode": "none"}}
        show_ovr = {"title": "ShowOrd", "plot": "Neu Outbox", "dirty_fields": ["plot"]}
        with patch.object(mw_metadata, "_fetch_pinned_bytes", return_value=(new_bd, {"Content-Type": "image/jpeg"})), \
             patch.object(processor, "ensure_nas_mounted", return_value=True), \
             patch.object(processor, "run_rsync_with_progress", return_value=True), \
             patch.object(media, "probe_video_streams_for_artwork", return_value={"video_stream_index": None}):
            processor.process_worker(self._tv(
                "ShowOrd", show_name="ShowOrd", provider="manual", show_id='{"title":"ShowOrd"}',
                mappings={"e1.mkv": {"season": 1, "episode": 1, "title": "Start"}},
                nfo_overrides={"show": show_ovr, "episodes": {}},
                artwork_overrides=art_ovr,
                copy_to_nas=False, copy_to_pcloud=False, convert=False,
            ))
        ok(os.path.isfile(f"{ob}/fanart.jpg")); eq(_rd(f"{ob}/fanart.jpg", True), new_bd)
        no(os.path.exists(f"{ob}/fanart-1.jpg")); no(os.path.exists(f"{ob}/fanart-2.jpg"))
        ok(os.path.isfile(f"{ob}/poster.jpg")); no(os.path.exists(f"{ob}/poster.png"))
        no(os.path.exists(f"{ob}/logo.png"))
        ob_xml = _rd(ob_nfo)
        self.assertIn("<plot>Neu Outbox</plot>", ob_xml); self.assertIn("<name>Alice</name>", ob_xml)
        no(os.path.exists(f"{self.inbox}/ShowOrd/tvshow.nfo"))

        lk = threading.Lock()
        processor._handle_transfer_task({"type": "show_metadata_nas_transfer", "dest_show_dir_outbox": ob, "dest_show_dir_nas": ns, "show_name": "ShowOrd", "artwork_overrides": art_ovr}, None, {}, {}, lk, 1, lambda _m: None, lambda: None)
        ok(os.path.isfile(f"{ns}/fanart.jpg")); no(os.path.exists(f"{ns}/fanart-1.jpg"))
        ok(os.path.isfile(f"{ns}/poster.jpg")); no(os.path.exists(f"{ns}/poster.png"))
        ok(os.path.isfile(f"{ns}/logo.png")); eq(_rd(f"{ns}/logo.png", True), b"NAS_LOGO")

    def test_r1_f5_episode_thumbs_nas_exists_with_year_suffix_folder(self):
        eq = self.assertEqual
        for fn in ("e1.mkv", "e2.mkv", "e3.mkv"):
            self._mk(f"Dark/{fn}", b"v" * 2048)
        self._mk("Serien/Dark (2017)/Staffel 1/Dark (2017) - S01E01 - Geheimnisse/Dark (2017) - S01E01 - Geheimnisse-thumb.jpg", _JPG(640, 360), self.nas)
        self._mk("Serien/Dark (2017)/Staffel 1/Dark (2017) - S01E02 - Luegen/Dark (2017) - S01E02 - Luegen-thumb.webp", _JPG(640, 360), self.nas)
        self._mk("Serien/Dark (2017)/Staffel 1/Dark (2017) - S01E10 - Alpha/Dark (2017) - S01E10 - Alpha-thumb.jpg", _JPG(640, 360), self.nas)
        stills = {(1, 1): {"url": f"{_T}/s1.jpg", "thumb_url": f"{_T}/s1.jpg"}, (1, 2): {"url": f"{_T}/s2.jpg", "thumb_url": f"{_T}/s2.jpg"}, (1, 3): {"url": f"{_T}/s3.jpg", "thumb_url": f"{_T}/s3.jpg"}}
        with patch.object(mw_metadata, "fetch_episode_online_stills", return_value=stills):
            resp = self._p("/api/artwork/episode-thumbs", {
                "project": "Dark", "provider": "tmdb_tv", "show_id": "70523",
                "show_name": "Dark", "nas_show_folder": "Dark (2017)",
                "items": [
                    {"file": "e1.mkv", "season": 1, "episode": 1, "clean_title": "Dark - S01E01 - Geheimnisse"},
                    {"file": "e2.mkv", "season": 1, "episode": 2, "clean_title": "Dark - S01E02 - Abweichender Titel"},
                    {"file": "e3.mkv", "season": 1, "episode": 3, "clean_title": "Dark - S01E03 - Gestern"},
                ],
            })
        its = resp.get_json()["items"]
        eq((resp.status_code, [it["nas_exists"] for it in its]), (200, [True, True, False]))


if __name__ == "__main__":
    unittest.main()
