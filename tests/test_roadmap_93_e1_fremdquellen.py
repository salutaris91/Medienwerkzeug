"""Backend tests for ROADMAP #93 Stufe 1 + #47, Etappe E1 (E1-AK1..E1-AK6, pure unittest)."""

import io
import json
import os
import tempfile
import unittest
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from unittest.mock import MagicMock, patch

from flask import Flask

from gui import mw_metadata
from gui.api import project_api as project_api_mod
from gui.api.project_api import project_api
from gui.api.queue_api import queue_api
from gui.api.search_api import search_api
from gui.core import media, utils
from gui.workers import processor

PUBLIC_ADDRINFO = [(2, 1, 6, "", ("93.184.216.34", 443))]


class _BytesResponse:
    def __init__(self, data: bytes):
        self._buf = io.BytesIO(data)
        self.read_calls = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, amt=None):
        self.read_calls.append(amt)
        return self._buf.read() if amt is None else self._buf.read(amt)


class _LegacyNoArgResponse:
    def __init__(self, data: bytes):
        self._data = data

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return self._data


class TestRoadmap93E1Fremdquellen(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.register_blueprint(search_api, url_prefix="/api")
        self.app.register_blueprint(project_api, url_prefix="/api")
        self.app.register_blueprint(queue_api, url_prefix="/api")
        self.client = self.app.test_client()
        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()

    def tearDown(self):
        utils._MOCK_SETTINGS = None
        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()

    # --- E1-AK1: SSRF, IP, Redirect & Size Guard ---

    def test_e1_ak1_ip_validation_ssrf_redirects_and_size_limit(self):
        for ip in ("93.184.216.34", "1.1.1.1", "2606:2800:220:1:248:1893:25c8:1946"):
            self.assertTrue(mw_metadata._is_public_global_ip(ip), ip)
        for bad_ip in (
            "127.0.0.1", "::1", "10.0.0.1", "172.16.0.1", "192.168.1.42", "fc00::1",
            "169.254.169.254", "fe80::1", "fe80::1%eth0", "100.64.0.1", "100.127.255.254",
            "64:ff9b::1", "64:ff9b:1::1", "224.0.0.1", "ff02::1", "0.0.0.0", "::",
            "::ffff:93.184.216.34", "::ffff:127.0.0.1", "2002:5db8:d822::1",
            "2001:0000:4136:e378:8000:63bf:3fff:fdd2", "", "invalid",
        ):
            self.assertFalse(mw_metadata._is_public_global_ip(bad_ip), bad_ip)

        # Non-whitelisted domain / bad scheme / private DNS never opens network; topic falls back to path heuristic
        with patch.object(urllib.request, "build_opener") as mock_build:
            for bad_url in ("https://evil.example/v", "file:///etc/passwd", "ftp://www.zdf.de/x"):
                with self.assertRaises(ValueError):
                    mw_metadata._fetch_mediathek_html_safe(bad_url)
            self.assertEqual(mw_metadata.resolve_mediathek_url_topic("https://example.com/shows/my-docu"), "My Docu")
            mock_build.assert_not_called()

        for bad_ip in ("100.64.0.42", "127.0.0.1", "64:ff9b::1"):
            with patch.object(mw_metadata._socket, "getaddrinfo", return_value=[(2, 1, 6, "", (bad_ip, 443))]), \
                 patch.object(urllib.request, "build_opener") as mock_build:
                with self.assertRaises(ValueError):
                    mw_metadata._fetch_mediathek_html_safe("https://www.zdf.de/doku/test")
                self.assertEqual(mw_metadata.resolve_mediathek_url_topic("https://www.zdf.de/doku/terra-x-104"), "Terra X")
                mock_build.assert_not_called()

        # Mixed public + private/Tailscale DNS response must still be blocked on initial request & redirect hop
        mixed_dns = [(2, 1, 6, "", ("93.184.216.34", 443)), (2, 1, 6, "", ("100.64.0.1", 443))]
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=mixed_dns), \
             patch.object(urllib.request, "build_opener") as mock_build:
            with self.assertRaises(ValueError):
                mw_metadata._fetch_mediathek_html_safe("https://www.zdf.de/doku/mixed")
            mock_build.assert_not_called()

        # Redirect handler checks 301/302/303/307/308, hop limit (max 3), whitelist, and DNS IP on each hop
        handler = mw_metadata.SafeMediathekRedirectHandler(max_redirects=3)
        handler.parent = MagicMock()
        handler.parent.open.return_value = _BytesResponse(b"<html></html>")
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO):
            for code in (301, 302, 303, 307, 308):
                req = urllib.request.Request("https://www.zdf.de/start")
                getattr(handler, f"http_error_{code}")(req, MagicMock(), code, "Redir", {"Location": "https://www.arte.tv/de/v/1/"})
                self.assertEqual(handler.parent.open.call_args[0][0]._mw_redirect_count, 1)
            req3 = urllib.request.Request("https://www.zdf.de/hop3")
            req3._mw_redirect_count = 3
            with self.assertRaises(ValueError):
                handler.http_error_302(req3, MagicMock(), 302, "Found", {"Location": "https://www.zdf.de/hop4"})
            with self.assertRaises(ValueError):
                handler.http_error_302(urllib.request.Request("https://www.zdf.de/s"), MagicMock(), 302, "Found", {"Location": "https://evil.example/x"})

        for bad_redir_dns in ([(2, 1, 6, "", ("100.64.1.9", 443))], mixed_dns):
            with patch.object(mw_metadata._socket, "getaddrinfo", return_value=bad_redir_dns):
                with self.assertRaises(ValueError):
                    handler.http_error_308(urllib.request.Request("https://www.zdf.de/s"), MagicMock(), 308, "Perm", {"Location": "https://www.arte.tv/secret"})

        # Single bounded read(max_bytes + 1), TypeError fallback, MagicMock safety, immediate error on overflow
        resp_ok = _BytesResponse(b"x" * 100)
        with patch.object(urllib.request, "urlopen", return_value=resp_ok):
            self.assertEqual(len(mw_metadata._open_with_retry(lambda: urllib.request.Request("https://www.zdf.de/ok"), max_bytes=100)), 100)
        self.assertEqual(resp_ok.read_calls, [101])

        calls = 0
        def _big(req, timeout=None):
            nonlocal calls
            calls += 1
            return _BytesResponse(b"x" * 101)
        with patch.object(urllib.request, "urlopen", side_effect=_big):
            with self.assertRaises(ValueError):
                mw_metadata._open_with_retry(lambda: urllib.request.Request("https://www.zdf.de/big"), max_bytes=100)
        self.assertEqual(calls, 1)

        # Default wrapper limits: HTML 1.5 MiB (1_572_864) & JSON 5 MiB (5_242_880)
        html_ok_resp = _BytesResponse(b"a" * mw_metadata.MAX_HTML_RESPONSE_BYTES)
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO), \
             patch.object(urllib.request, "build_opener") as mock_build:
            mock_opener = MagicMock()
            mock_opener.open.return_value = html_ok_resp
            mock_build.return_value = mock_opener
            self.assertEqual(len(mw_metadata._fetch_mediathek_html_safe("https://www.zdf.de/doku/exact")), mw_metadata.MAX_HTML_RESPONSE_BYTES)
        self.assertEqual(html_ok_resp.read_calls, [mw_metadata.MAX_HTML_RESPONSE_BYTES + 1])

        html_over_calls = 0
        def _html_over(req, timeout=None):
            nonlocal html_over_calls
            html_over_calls += 1
            return _BytesResponse(b"a" * (mw_metadata.MAX_HTML_RESPONSE_BYTES + 1))
        with patch.object(urllib.request, "urlopen", side_effect=_html_over):
            with self.assertRaises(ValueError):
                mw_metadata.fetch_html_with_retry(lambda: urllib.request.Request("https://www.zdf.de/doku/huge"))
        self.assertEqual(html_over_calls, 1)

        json_pad = mw_metadata.MAX_JSON_RESPONSE_BYTES - len('{"v":""}')
        json_ok_resp = _BytesResponse(('{"v":"' + ("b" * json_pad) + '"}').encode("ascii"))
        with patch.object(urllib.request, "urlopen", return_value=json_ok_resp):
            self.assertEqual(len(mw_metadata.fetch_json_with_retry(lambda: urllib.request.Request("https://api.example/ok"))["v"]), json_pad)
        self.assertEqual(json_ok_resp.read_calls, [mw_metadata.MAX_JSON_RESPONSE_BYTES + 1])

        json_over_calls = 0
        def _json_over(req, timeout=None):
            nonlocal json_over_calls
            json_over_calls += 1
            return _BytesResponse(b"{" + b" " * mw_metadata.MAX_JSON_RESPONSE_BYTES + b"}")
        with patch.object(urllib.request, "urlopen", side_effect=_json_over):
            with self.assertRaises(ValueError):
                mw_metadata.fetch_json_with_retry(lambda: urllib.request.Request("https://api.example/huge"))
        self.assertEqual(json_over_calls, 1)

        with patch.object(urllib.request, "urlopen", return_value=_LegacyNoArgResponse(b"ok")):
            self.assertEqual(mw_metadata._open_with_retry(lambda: urllib.request.Request("https://www.zdf.de/l"), max_bytes=10), b"ok")
        with patch.object(urllib.request, "urlopen", return_value=_LegacyNoArgResponse(b"x" * 11)):
            with self.assertRaises(ValueError):
                mw_metadata._open_with_retry(lambda: urllib.request.Request("https://www.zdf.de/lb"), max_bytes=10)

        mock_resp = MagicMock()
        mock_resp.read.return_value = b"<html>ok</html>"
        with patch.object(urllib.request, "urlopen") as mock_open:
            mock_open.return_value.__enter__.return_value = mock_resp
            self.assertEqual(mw_metadata._open_with_retry(lambda: urllib.request.Request("https://www.zdf.de/m"), max_bytes=512), b"<html>ok</html>")
        mock_resp.read.assert_called_once_with(513)

    # --- E1-AK2: Smart URL resolver (TMDb, OFDb, Mediathek + subtitle #47) ---

    def test_e1_ak2_smart_url_resolver_and_subtitle_preservation(self):
        # TMDb movie URL via pure urllib.parse (no scraping)
        with patch.object(mw_metadata, "search_tmdb_movie", return_value=[{"id": 550, "name": "Fight Club (1999)"}]) as mock_tmdb, \
             patch.object(urllib.request, "urlopen") as mock_urlopen:
            resp = self.client.get("/api/search?q=https://www.themoviedb.org/de/movie/550-fight-club?language=de&type=doku")
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual((data[0]["id"], data[0]["provider"], data[0]["media_type"]), (550, "tmdb", "movie"))
        mock_tmdb.assert_called_once_with("tmdb:550")
        mock_urlopen.assert_not_called()

        # OFDb film URLs -> ofdb_<id>
        for ofdb_url in ("https://www.ofdb.de/film/154,Die-Matrix", "https://www.ofdb.de/view.php?page=film&fid=154"):
            resp = self.client.get(f"/api/search?q={urllib.parse.quote(ofdb_url, safe='')}&type=movie")
            item = resp.get_json()[0]
            self.assertEqual((item["id"], item["provider"], item["media_type"]), ("ofdb_154", "ofdb", "movie"))
        self.assertEqual(mw_metadata._ofdb_film_url("ofdb_154"), "https://www.ofdb.de/film/154,/")

        # Mediathek URL metadata with broken JSON-LD + valid @graph VideoObject + multiline <title> + subtitle #47
        zdf_url = "https://www.zdf.de/dokumentation/terra-x/faszination-tiefsee-100.html"
        html_doc = (
            '<html><head><title>\nFaszination Tiefsee - Expedition zum Grund der Meere - ZDFmediathek\n</title>'
            '<meta content="Faszination Tiefsee - Expedition zum Grund der Meere - Sendung verpasst? - ZDFmediathek" property="og:title">'
            '<meta property="og:description" content="Kurz">'
            '<script type="application/ld+json">{broken json</script>'
            '<script type="application/ld+json">{"@graph":[{"@type":["CreativeWork","VideoObject"],'
            '"name":"Faszination Tiefsee - Expedition zum Grund der Meere | ZDF","description":"Ausführliche Tiefseedoku.",'
            '"uploadDate":"2025-03-14T19:30:00Z","duration":"PT43M20S","publisher":{"name":"ZDF"},"genre":["Dokumentation"]}]}</script>'
            '</head></html>'
        )
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO), \
             patch.object(urllib.request, "build_opener") as mock_build:
            mock_opener = MagicMock()
            mock_opener.open.side_effect = lambda req, timeout=None: _BytesResponse(html_doc.encode("utf-8"))
            mock_build.return_value = mock_opener

            meta = mw_metadata.resolve_mediathek_url_metadata(zdf_url)
            self.assertEqual(meta["title"], "Faszination Tiefsee - Expedition zum Grund der Meere")
            self.assertEqual((meta["plot"], meta["release_date"], meta["year"], meta["channel"], meta["duration_seconds"]),
                             ("Ausführliche Tiefseedoku.", "2025-03-14", "2025", "ZDF", 2600))

            for mtype, expected_suffix in (("doku", "Mediathek Einzeldoku aus URL"), ("movie", "Mediathek Film aus URL")):
                res = self.client.get(f"/api/search?q={urllib.parse.quote(zdf_url, safe='')}&type={mtype}").get_json()
                self.assertEqual(len(res), 1)
                self.assertTrue(res[0]["id"].startswith("mediathek_item:url:"))
                self.assertEqual(res[0]["media_type"], mtype)
                self.assertEqual(res[0]["name"], f"Faszination Tiefsee - Expedition zum Grund der Meere ({expected_suffix})")

        # JSON-LD depth limit (> 6)
        nested = {"@type": "VideoObject", "name": "Too Deep"}
        for _ in range(10):
            nested = {"child": nested}
        self.assertEqual(mw_metadata._extract_jsonld_video_info(f'<script type="application/ld+json">{json.dumps(nested)}</script>', max_depth=6), {})

    # --- E1-AK3: Mediathek single-item search, LRU cache, re-lookup, doku search & fetch ---

    def test_e1_ak3_mediathek_items_cache_relookup_and_doku_endpoints(self):
        api_payload = {"result": {"results": [
            {"channel": "ZDF", "topic": "Terra X", "title": "Faszination Tiefsee", "description": "Kurz", "timestamp": 1741910400, "duration": 2610},
            {"channel": "ZDF", "topic": "Terra X", "title": "Faszination Tiefsee", "description": "Ausführliche Beschreibung.", "timestamp": 1741910400, "duration": 2610},
            {"channel": "ARTE", "topic": "Der große Bruch", "title": "Der große Bruch", "description": "Europa.", "timestamp": 1704067200, "duration": 3120},
        ]}}
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=api_payload):
            items = mw_metadata.search_mediathek_items("Terra X")
        self.assertEqual(len(items), 2)
        self.assertTrue(items[0]["id"].startswith("mediathek_item:api:"))
        self.assertEqual(items[0]["name"], "Terra X – Faszination Tiefsee [ZDF]")
        self.assertEqual((items[0]["channel"], items[0]["release_date"], items[0]["year"], items[0]["duration_seconds"]), ("ZDF", "2025-03-14", "2025", 2610))
        self.assertEqual(items[1]["name"], "Der große Bruch [ARTE]")

        # /api/metadata/fetch supports media_type=doku (single & comparison)
        fetched = self.client.get(f"/api/metadata/fetch?media_type=doku&provider=mediathek&movie_id={urllib.parse.quote(items[0]['id'], safe='')}").get_json()
        self.assertEqual((fetched["title"], fetched["plot"], fetched["genres"], fetched["channel"], fetched["duration_seconds"]),
                         ("Terra X – Faszination Tiefsee", "Ausführliche Beschreibung.", ["Dokumentarfilm"], "ZDF", 2610))
        cmp_data = self.client.post("/api/metadata/fetch", json={"media_type": "doku", "providers": [{"provider": "mediathek", "movie_id": items[0]["id"]}]}).get_json()
        self.assertEqual(cmp_data["providers"]["mediathek"]["status"], "ok")
        self.assertEqual(
            (cmp_data["providers"]["mediathek"]["channel"], cmp_data["providers"]["mediathek"]["release_date"], cmp_data["providers"]["mediathek"]["duration_seconds"]),
            ("ZDF", "2025-03-14", 2610),
        )

        # GET /api/search?type=doku queries TMDb + OFDb + search_mediathek_items in parallel
        with patch.object(mw_metadata, "search_tmdb_movie", return_value=[{"id": 101, "name": "Terra X (2025)"}]) as m_tmdb, \
             patch.object(mw_metadata, "search_ofdb", return_value=[{"id": "ofdb_77_Terra-X", "title": "Terra X", "year": "2025"}]) as m_ofdb, \
             patch.object(mw_metadata, "search_mediathek_items", return_value=items) as m_mt, \
             patch.object(mw_metadata, "search_all_db") as m_tv:
            res = self.client.get("/api/search?type=doku&q=Terra+X").get_json()
        self.assertEqual({r["provider"] for r in res}, {"tmdb", "ofdb", "mediathek"})
        self.assertTrue(all(r["media_type"] == "doku" for r in res if r["provider"] == "mediathek"))
        m_tmdb.assert_called_once(); m_ofdb.assert_called_once(); m_mt.assert_called_once(); m_tv.assert_not_called()

        # Cache-miss deterministic re-lookup (URL + API) & API outage without eps["1"] or TMDb
        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()
        arte_url = "https://www.arte.tv/de/videos/12345/ozeane/"
        url_id = mw_metadata._encode_mediathek_url_id(arte_url)
        with patch.object(mw_metadata, "resolve_mediathek_url_metadata", return_value={"url": arte_url, "title": "Ozeane", "plot": "P", "year": "2025", "release_date": "2025-02-01", "channel": "ARTE", "duration_seconds": 2700, "genres": ["Dokumentarfilm"]}) as m_re_url, \
             patch.object(mw_metadata, "fetch_mediathek_episodes") as m_eps:
            self.assertEqual(mw_metadata.fetch_movie_nfo_data("mediathek", url_id)["title"], "Ozeane")
        m_re_url.assert_called_once_with(arte_url); m_eps.assert_not_called()

        api_id = items[0]["id"]
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=api_payload), \
             patch.object(mw_metadata, "fetch_mediathek_episodes") as m_eps:
            self.assertEqual(mw_metadata.fetch_movie_nfo_data("mediathek", api_id)["channel"], "ZDF")
        m_eps.assert_not_called()

        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()
        with patch.object(mw_metadata, "fetch_json_with_retry", side_effect=OSError("offline")), \
             patch.object(mw_metadata, "make_tmdb_request") as m_tmdb_req:
            err_res = mw_metadata.fetch_movie_nfo_data("mediathek", api_id)
        self.assertIn("error", err_res)
        m_tmdb_req.assert_not_called()

        # Cache-miss with ONLY non-matching candidates (depublished / repeat / wrong title) must NOT cache or return wrong broadcast
        mismatched_payload = {"result": {"results": [
            {"channel": "ARD", "topic": "Ganz anders", "title": "Unverwandte Sendung", "description": "Falsch 0", "timestamp": 1700000000, "duration": 1800},
            {"channel": "ZDF", "topic": "Terra X", "title": "Faszination Tiefsee", "description": "Wiederholung anderes Datum", "timestamp": 1742083200, "duration": 2610},
            {"channel": "ZDF", "topic": "Terra X", "title": "Faszination Tiefsee (Teil 2)", "description": "Anderer Titel", "timestamp": 1741910400, "duration": 2610},
        ]}}
        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=mismatched_payload):
            miss_res = mw_metadata.fetch_movie_nfo_data("mediathek", api_id)
        self.assertIn("error", miss_res)
        self.assertEqual((miss_res["title"], miss_res["plot"]), ("", ""))
        self.assertIsNone(mw_metadata._cache_get_mediathek_item(api_id))

        # Long titles (> 160 chars) sharing an identical prefix & date must get distinct IDs, never collide in cache, and re-lookup deterministically
        long_prefix = "A" * 175
        long_payload = {"result": {"results": [
            {"channel": "ZDF", "topic": "Terra X Spezial " + ("B" * 120), "title": f"{long_prefix} - Teil 1", "description": "Plot Teil 1", "timestamp": 1741910400, "duration": 2500},
            {"channel": "ZDF", "topic": "Terra X Spezial " + ("B" * 120), "title": f"{long_prefix} - Teil 2", "description": "Plot Teil 2", "timestamp": 1741910400, "duration": 2600},
        ]}}
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=long_payload):
            long_items = mw_metadata.search_mediathek_items(long_prefix)
        self.assertEqual(len(long_items), 2)
        self.assertNotEqual(long_items[0]["id"], long_items[1]["id"])
        self.assertEqual(mw_metadata.fetch_movie_nfo_data("mediathek", long_items[0]["id"])["plot"], "Plot Teil 1")
        self.assertEqual(mw_metadata.fetch_movie_nfo_data("mediathek", long_items[1]["id"])["plot"], "Plot Teil 2")
        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=long_payload):
            self.assertEqual(mw_metadata.fetch_movie_nfo_data("mediathek", long_items[0]["id"])["plot"], "Plot Teil 1")
            self.assertEqual(mw_metadata.fetch_movie_nfo_data("mediathek", long_items[1]["id"])["plot"], "Plot Teil 2")

        # LRU eviction (> 300) and TTL (1800s)
        for i in range(305):
            mw_metadata._cache_put_mediathek_item(f"mediathek_item:api:k{i}", {"title": f"T{i}"})
        self.assertIsNone(mw_metadata._cache_get_mediathek_item("mediathek_item:api:k0"))
        self.assertIsNotNone(mw_metadata._cache_get_mediathek_item("mediathek_item:api:k304"))
        with patch.object(mw_metadata.time, "monotonic", return_value=1000.0):
            mw_metadata._cache_put_mediathek_item("mediathek_item:api:ttl", {"title": "TTL"})
        with patch.object(mw_metadata.time, "monotonic", return_value=2801.0):
            self.assertIsNone(mw_metadata._cache_get_mediathek_item("mediathek_item:api:ttl"))

    # --- E1-AK4: generate_movie_nfo, processor provider forwarding & [Sender] cleanup ---

    def test_e1_ak4_nfo_generation_escaping_overrides_and_sender_cleanup(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            item_id = mw_metadata.register_mediathek_url_item("https://www.arte.tv/de/videos/999/t/", {
                "title": 'Tiefsee & Co <"Extreme">', "plot": "Plot <tag> & 'q'", "year": "2025",
                "release_date": "2025-04-02", "channel": "ARTE & ZDF", "genres": ["Dokumentarfilm"],
            })
            # Generate NFO with artwork_overrides (local PNG upload) & verify poster written
            tiny_png_data_url = (
                "data:image/png;base64,"
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
            )
            art_dir = os.path.join(tmp_dir, "art_nfo")
            os.makedirs(art_dir)
            with patch.object(mw_metadata, "make_tmdb_request") as m_tmdb:
                res = mw_metadata.generate_movie_nfo(item_id, tmp_dir, "Tiefsee (2025)", overwrite=True, provider="mediathek")
                res_clear = mw_metadata.generate_movie_nfo(item_id, tmp_dir, "Cleared", nfo_overrides={"plot": "", "genres": []}, overwrite=True, provider="mediathek")
                res_plain = mw_metadata.generate_movie_nfo("Terra X", tmp_dir, "Plain", overwrite=True, provider="mediathek")
                res_local = mw_metadata.generate_movie_nfo("local_info", tmp_dir, "Local", nfo_overrides={"title": "Lokal <1&2>"}, overwrite=True, provider="local_info")
                res_art = mw_metadata.generate_movie_nfo(
                    item_id, art_dir, "TiefseeArt", overwrite=True, provider="mediathek",
                    artwork_overrides={"poster": {"mode": "upload", "data_url": tiny_png_data_url}},
                )
            m_tmdb.assert_not_called()
            self.assertTrue(all(r["nfo"] for r in (res, res_clear, res_plain, res_local, res_art)))
            self.assertTrue(res_art["poster"])
            self.assertTrue(os.path.isfile(os.path.join(art_dir, "poster.png")))

            root = ET.parse(os.path.join(tmp_dir, "Tiefsee (2025).nfo")).getroot()
            self.assertEqual((root.findtext("lockdata"), root.findtext("title"), root.findtext("plot"),
                              root.findtext("year"), root.findtext("premiered"), root.findtext("studio"),
                              root.findtext("mw_provider")),
                             ("true", 'Tiefsee & Co <"Extreme">', "Plot <tag> & 'q'", "2025", "2025-04-02", "ARTE & ZDF", "mediathek"))
            self.assertEqual([g.text for g in root.findall("genre")], ["Dokumentarfilm"])
            self.assertEqual((root.find("uniqueid").attrib.get("type"), root.find("uniqueid").text), ("mediathek", item_id))

            root_clear = ET.parse(os.path.join(tmp_dir, "Cleared.nfo")).getroot()
            self.assertIsNone(root_clear.find("plot"))
            self.assertEqual(root_clear.findall("genre"), [])
            self.assertEqual(ET.parse(os.path.join(tmp_dir, "Local.nfo")).getroot().findtext("mw_provider"), "local_info")

            # queue_api /api/preview-process & processor.process_worker (all 3 generate_movie_nfo call sites)
            inbox, outbox, nas = os.path.join(tmp_dir, "in"), os.path.join(tmp_dir, "out"), os.path.join(tmp_dir, "nas")
            proj = os.path.join(inbox, "TerraX_Doku")
            os.makedirs(proj); os.makedirs(outbox); os.makedirs(os.path.join(nas, "Dokus", "Einzelne Dokus"))
            with open(os.path.join(proj, "video.mkv"), "wb") as fh:
                fh.write(b"0" * 512)
            utils._MOCK_SETTINGS = {
                "inbox_dir": inbox, "outbox_dir": outbox, "nas_root": nas, "media_server": "emby",
                "storage_targets": [{"type": "nas", "path": nas}],
                "sync_categories": [{"id": "doku_single", "name": "Einzelne Dokus", "nas_sub": "/Dokus/Einzelne Dokus", "type": "movie"}],
            }
            dest_dir = os.path.join(nas, "Dokus", "Einzelne Dokus")
            p1 = self.client.post("/api/preview-process", json={"media_type": "movie", "project_name": "TerraX_Doku", "movie_name": "Terra X – Tiefsee [ZDF]", "destination": dest_dir}).get_json()
            self.assertIn("Terra X - Tiefsee", p1["destination"])
            self.assertNotIn("[ZDF]", p1["destination"])
            p2 = self.client.post("/api/preview-process", json={"media_type": "movie", "project_name": "TerraX_Doku", "movie_name": "Tiefsee (Mediathek Einzeldoku aus URL)", "destination": dest_dir}).get_json()
            self.assertNotIn("Mediathek Einzeldoku", p2["destination"])
            p3 = self.client.post("/api/preview-process", json={"media_type": "movie", "project_name": "TerraX_Doku", "movie_name": "Film [Director's Cut]", "nfo_overrides": {"movie": {"title": "Film [Director's Cut]"}}, "destination": dest_dir}).get_json()
            self.assertIn("[Director's Cut]", p3["destination"])

            # Call site 1: wizard_overrides=True -> patch_nfo_fields + artwork_overrides + provider forwarding
            from gui.core import nfo_mutation
            with patch.object(mw_metadata, "make_tmdb_request") as m_tmdb, \
                 patch.object(nfo_mutation, "patch_nfo_fields", wraps=nfo_mutation.patch_nfo_fields) as spy_patch:
                processor.process_worker({
                    "media_type": "movie", "project_name": "TerraX_Doku", "movie_name": "Terra X – Tiefsee [ZDF]",
                    "movie_id": item_id, "provider": "mediathek", "nas_destination_id": "doku_single",
                    "nfo": True, "wizard_overrides": True,
                    "nfo_overrides": {"movie": {"title": "Terra X – Tiefsee", "year": "2025", "plot": "", "fsk": "6", "genres": []}},
                    "artwork_overrides": {"poster": {"mode": "upload", "data_url": tiny_png_data_url}},
                    "convert": False, "copy_to_nas": False, "copy_to_pcloud": False, "delete_original": False,
                })
            m_tmdb.assert_not_called()
            spy_patch.assert_called_once()
            out_folder = os.path.join(outbox, "Dokus", "Einzelne Dokus", "Terra X - Tiefsee (2025)")
            out_nfo = os.path.join(out_folder, "Terra X - Tiefsee (2025).nfo")
            self.assertTrue(os.path.isfile(out_nfo))
            self.assertTrue(os.path.isfile(os.path.join(out_folder, "poster.png")))
            wiz_root = ET.parse(out_nfo).getroot()
            self.assertEqual((wiz_root.findtext("studio"), wiz_root.findtext("mpaa")), ("ARTE & ZDF", "FSK 6"))
            self.assertIsNone(wiz_root.find("plot"))
            self.assertEqual(wiz_root.findall("genre"), [])

            # Call site 2: wizard_overrides=False -> provider passed for non-TMDb, omitted for TMDb
            proj_nowiz = os.path.join(inbox, "NoWiz_Doku")
            os.makedirs(proj_nowiz)
            with open(os.path.join(proj_nowiz, "clip.mkv"), "wb") as fh:
                fh.write(b"0" * 512)
            with patch.object(mw_metadata, "make_tmdb_request") as m_tmdb, \
                 patch.object(mw_metadata, "generate_movie_nfo", wraps=mw_metadata.generate_movie_nfo) as spy_gen:
                processor.process_worker({
                    "media_type": "movie", "project_name": "NoWiz_Doku", "movie_name": "Ohne Wizard [ARTE]",
                    "movie_id": item_id, "provider": "mediathek", "nas_destination_id": "doku_single",
                    "nfo": True, "wizard_overrides": False,
                    "convert": False, "copy_to_nas": False, "copy_to_pcloud": False, "delete_original": False,
                })
            m_tmdb.assert_not_called()
            self.assertEqual(spy_gen.call_args.kwargs.get("provider"), "mediathek")
            out_nowiz_nfo = os.path.join(outbox, "Dokus", "Einzelne Dokus", "Ohne Wizard", "Ohne Wizard.nfo")
            self.assertTrue(os.path.isfile(out_nowiz_nfo))
            self.assertEqual(ET.parse(out_nowiz_nfo).getroot().findtext("mw_provider"), "mediathek")

            proj_tmdb_nowiz = os.path.join(inbox, "Tmdb_NoWiz")
            os.makedirs(proj_tmdb_nowiz)
            with open(os.path.join(proj_tmdb_nowiz, "film.mkv"), "wb") as fh:
                fh.write(b"0" * 512)
            def _legacy_tmdb_double(mid, folder, fname, nfo_overrides=None, overwrite=False):
                with open(os.path.join(folder, f"{fname}.nfo"), "w", encoding="utf-8") as fh:
                    fh.write("<movie><title>TMDb</title></movie>\n")
                return {"nfo": True}
            with patch.object(mw_metadata, "generate_movie_nfo", side_effect=_legacy_tmdb_double) as spy_tmdb_gen:
                processor.process_worker({
                    "media_type": "movie", "project_name": "Tmdb_NoWiz", "movie_name": "Tmdb Film",
                    "movie_id": "550", "provider": "tmdb", "nas_destination_id": "doku_single",
                    "nfo": True, "wizard_overrides": False,
                    "convert": False, "copy_to_nas": False, "copy_to_pcloud": False, "delete_original": False,
                })
            self.assertNotIn("provider", spy_tmdb_gen.call_args.kwargs)

            # Call site 3: tool_nfo_agent (movie) -> provider passed for mediathek, omitted for tmdb
            agent_mt_dir = os.path.join(nas, "Dokus", "Einzelne Dokus", "Agent_Mediathek")
            os.makedirs(agent_mt_dir)
            with open(os.path.join(agent_mt_dir, "Agent_Mediathek.mkv"), "wb") as fh:
                fh.write(b"0" * 512)
            with patch.object(mw_metadata, "make_tmdb_request") as m_tmdb, \
                 patch.object(mw_metadata, "generate_movie_nfo", wraps=mw_metadata.generate_movie_nfo) as spy_agent_gen:
                processor.process_worker({
                    "media_type": "tool_nfo_agent", "nfo_type": "movie", "project_name": agent_mt_dir,
                    "provider": "mediathek", "movie_id": item_id, "nfo_write_mode": "create",
                    "nfo_overrides": {"movie": {"title": "Agent Doku"}},
                })
            m_tmdb.assert_not_called()
            self.assertEqual(spy_agent_gen.call_args.kwargs.get("provider"), "mediathek")
            agent_nfo = os.path.join(agent_mt_dir, "Agent_Mediathek.nfo")
            self.assertTrue(os.path.isfile(agent_nfo))
            agent_root = ET.parse(agent_nfo).getroot()
            self.assertEqual((agent_root.findtext("mw_provider"), agent_root.findtext("title")), ("mediathek", "Agent Doku"))

            agent_tmdb_dir = os.path.join(nas, "Dokus", "Einzelne Dokus", "Agent_Tmdb")
            os.makedirs(agent_tmdb_dir)
            with open(os.path.join(agent_tmdb_dir, "Agent_Tmdb.mkv"), "wb") as fh:
                fh.write(b"0" * 512)
            with patch.object(mw_metadata, "generate_movie_nfo", side_effect=_legacy_tmdb_double) as spy_agent_tmdb:
                processor.process_worker({
                    "media_type": "tool_nfo_agent", "nfo_type": "movie", "project_name": agent_tmdb_dir,
                    "provider": "tmdb", "movie_id": "550", "nfo_write_mode": "create",
                })
            self.assertNotIn("provider", spy_agent_tmdb.call_args.kwargs)

    # --- E1-AK5: Local ffprobe tags + MediathekView .txt + path confinement ---

    def test_e1_ak5_local_metadata_extraction_confinement_and_scan_project(self):
        with tempfile.TemporaryDirectory() as tmp_dir:
            inbox, outside = os.path.join(tmp_dir, "inbox"), os.path.join(tmp_dir, "outside")
            proj = os.path.join(inbox, "Terra_X_Tiefsee")
            os.makedirs(proj); os.makedirs(outside)
            with open(os.path.join(proj, "Terra_X_Tiefsee.mp4"), "wb") as fh: fh.write(b"v" * 2048)
            with open(os.path.join(proj, "sample_preview.mp4"), "wb") as fh: fh.write(b"s" * 128)
            with open(os.path.join(proj, "Terra_X_Tiefsee.txt"), "w", encoding="utf-8") as fh:
                fh.write("Sender: ZDF\nThema: Terra X\nTitel: Tiefsee <HD & 4K>\nDatum: 14.03.2025\nDauer: 00:43:20\nBeschreibung: Blick in die Tiefsee.\n")

            utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": os.path.join(tmp_dir, "out"), "nas_root": os.path.join(tmp_dir, "nas")}
            probed = []
            def _probe(cmd, text=True, timeout=None):
                probed.append(cmd[-1])
                if "-show_format" in cmd:
                    return json.dumps({"format": {"duration": "2601.4", "tags": {"title": "Tiefsee <HD & 4K>", "date": "2025-03-14", "network": "ZDF"}}})
                return "hevc\n"

            with patch.object(media.subprocess, "check_output", side_effect=_probe):
                res = media.extract_local_project_metadata(proj, is_single_file=False)
                self.assertEqual(res["file_duration_seconds"], 2601)
                lm = res["local_metadata"]
                self.assertEqual((lm["title"], lm["plot"], lm["year"], lm["release_date"], lm["channel"], lm["sources"]),
                                 ("Tiefsee <HD & 4K>", "Blick in die Tiefsee.", "2025", "2025-03-14", "ZDF", ["ffprobe", "mediathekview_txt"]))
                self.assertTrue(all("sample" not in os.path.basename(p).lower() for p in probed))

                scan = self.client.get("/api/scan-project?project=Terra_X_Tiefsee").get_json()
                self.assertEqual(scan["file_duration_seconds"], 2601)
                self.assertEqual(scan["local_metadata"]["channel"], "ZDF")
                self.assertIn("suggested_query", scan)

            # Release README (< 2 MediathekView headers) & symlink outside project folder are ignored
            readme_proj = os.path.join(inbox, "Release_Movie")
            os.makedirs(readme_proj)
            with open(os.path.join(readme_proj, "m.mkv"), "wb") as fh: fh.write(b"m" * 512)
            with open(os.path.join(readme_proj, "README.txt"), "w", encoding="utf-8") as fh:
                fh.write("Release Group XYZ\nTitel: Only One Header\nNotes: Great encode!\n")
            with patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "5400"}})):
                res_readme = media.extract_local_project_metadata(readme_proj)
            self.assertEqual((res_readme["file_duration_seconds"], res_readme["local_metadata"]), (5400, None))

            secret_txt = os.path.join(outside, "secret.txt")
            with open(secret_txt, "w", encoding="utf-8") as fh:
                fh.write("Sender: ZDF\nThema: Secret\nTitel: Leak\nDatum: 01.01.2025\n")
            sym_proj = os.path.join(inbox, "SymProj")
            os.makedirs(sym_proj)
            with open(os.path.join(sym_proj, "clip.mp4"), "wb") as fh: fh.write(b"c" * 512)
            os.symlink(secret_txt, os.path.join(sym_proj, "clip.txt"))
            with patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "600"}})):
                self.assertIsNone(media.extract_local_project_metadata(sym_proj)["local_metadata"])

            with patch.object(media.subprocess, "check_output") as m_probe:
                self.assertEqual(media.extract_local_project_metadata(outside), {"local_metadata": None, "file_duration_seconds": None})
            m_probe.assert_not_called()

            # ffprobe failure / missing duration must keep file_duration_seconds=None (never copy .txt Dauer!)
            ffprobe_fail_proj = os.path.join(inbox, "Broken_Probe")
            os.makedirs(ffprobe_fail_proj)
            with open(os.path.join(ffprobe_fail_proj, "doku.mp4"), "wb") as fh: fh.write(b"v" * 512)
            with open(os.path.join(ffprobe_fail_proj, "doku.txt"), "w", encoding="utf-8") as fh:
                fh.write("Sender: ARTE\nThema: Wissenschaft\nTitel: Quantenwelt\nDatum: 10.05.2025\nDauer: 00:52:00\nBeschreibung: Doku.\n")
            with patch.object(media.subprocess, "check_output", side_effect=OSError("ffprobe failed")):
                res_fail = media.extract_local_project_metadata(ffprobe_fail_proj)
            self.assertIsNone(res_fail["file_duration_seconds"])
            self.assertEqual(res_fail["local_metadata"]["title"], "Wissenschaft – Quantenwelt")
            self.assertEqual(res_fail["local_metadata"]["duration_seconds"], 3120)

            # Single-file mode (is_single_file=True): unique non-matching info.txt IS used when sole video in folder
            single_dir = os.path.join(inbox, "SingleUnique")
            os.makedirs(single_dir)
            single_vid = os.path.join(single_dir, "einzel_doku.mp4")
            with open(single_vid, "wb") as fh: fh.write(b"v" * 512)
            with open(os.path.join(single_dir, "info.txt"), "w", encoding="utf-8") as fh:
                fh.write("Sender: 3sat\nThema: Wissen\nTitel: Eiszeit\nDatum: 01.02.2025\nBeschreibung: Gletscher.\n")
            with patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "2400"}})):
                res_single = media.extract_local_project_metadata(single_vid, is_single_file=True)
            self.assertEqual(res_single["file_duration_seconds"], 2400)
            self.assertEqual((res_single["local_metadata"]["title"], res_single["local_metadata"]["channel"], res_single["local_metadata"]["sources"]),
                             ("Wissen – Eiszeit", "3sat", ["mediathekview_txt"]))

            # Single-file mode: if a second video exists in the same folder, non-matching info.txt is NOT attributed
            second_vid = os.path.join(single_dir, "anderes_video.mp4")
            with open(second_vid, "wb") as fh: fh.write(b"v" * 512)
            with patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "1800"}})):
                res_multi = media.extract_local_project_metadata(second_vid, is_single_file=True)
            self.assertEqual((res_multi["file_duration_seconds"], res_multi["local_metadata"]), (1800, None))

            # Single-file mode: two valid MediathekView .txt files -> ambiguous, neither attributed
            ambig_dir = os.path.join(inbox, "SingleAmbig")
            os.makedirs(ambig_dir)
            ambig_vid = os.path.join(ambig_dir, "solo.mp4")
            with open(ambig_vid, "wb") as fh: fh.write(b"v" * 512)
            for name in ("a.txt", "b.txt"):
                with open(os.path.join(ambig_dir, name), "w", encoding="utf-8") as fh:
                    fh.write(f"Sender: ZDF\nThema: T\nTitel: {name}\nDatum: 01.02.2025\n")
            with patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "900"}})):
                self.assertIsNone(media.extract_local_project_metadata(ambig_vid, is_single_file=True)["local_metadata"])

            # Oversized MediathekView .txt (> 64 KiB) must be ignored
            big_txt_proj = os.path.join(inbox, "OversizedTxt")
            os.makedirs(big_txt_proj)
            with open(os.path.join(big_txt_proj, "clip.mp4"), "wb") as fh: fh.write(b"v" * 512)
            with open(os.path.join(big_txt_proj, "clip.txt"), "w", encoding="utf-8") as fh:
                fh.write("Sender: ZDF\nThema: Big\nTitel: Huge\nDatum: 01.02.2025\nBeschreibung: " + ("x" * 70_000))
            with patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "1200"}})):
                res_big = media.extract_local_project_metadata(big_txt_proj)
            self.assertEqual((res_big["file_duration_seconds"], res_big["local_metadata"]), (1200, None))

    # --- E3-AK1: Doku-Suchbegriff-Bereinigung ohne Titel-Abschnitt ---

    def test_e3_ak1_doku_suggested_query_cleanup_and_endpoints(self):
        cases = [
            ("ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4", "Geheimnis der Ozeane"),
            ("Arte-Doku-Geheimnisse-der-Ozeane-2024.mkv", "Geheimnisse der Ozeane"),
            ("Terra_X_Doku_Faszination_Tiefsee_2025.mp4", "Terra X Faszination Tiefsee"),
            ("Geheimnis_der_Ozeane_Doku_2024.mp4", "Geheimnis der Ozeane"),
            ("3sat_Dokumentarfilm_Die_Alpen_(2022).mkv", "Die Alpen"),
            ("Doku.mp4", "Doku"),
            ("ARTE_2024.mp4", "ARTE"),
            ("", ""),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(project_api_mod._clean_doku_suggested_query(raw), expected)

        with tempfile.TemporaryDirectory() as tmp_dir:
            inbox = os.path.join(tmp_dir, "inbox")
            os.makedirs(inbox)
            files = [
                "ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4",
                "Arte-Doku-Geheimnisse-der-Ozeane-2024.mkv",
                "Doku_Reihe_S01E01_Tiefsee.mp4",
            ]
            for name in files:
                with open(os.path.join(inbox, name), "wb") as fh:
                    fh.write(b"v" * 256)

            utils._MOCK_SETTINGS = {
                "inbox_dir": inbox,
                "outbox_dir": os.path.join(tmp_dir, "out"),
                "nas_root": os.path.join(tmp_dir, "nas"),
            }
            with patch.object(media, "get_video_codec", return_value="hevc"), \
                 patch.object(media.subprocess, "check_output", return_value=json.dumps({"format": {"duration": "2600"}})):
                inbox_res = self.client.get("/api/inbox/analyze?force=1").get_json()
                by_project = {s["project"]: s for s in inbox_res.get("suggestions", [])}
                self.assertEqual(by_project["ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4"]["media_type"], "doku")
                self.assertEqual(by_project["ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4"]["suggested_query"], "Geheimnis der Ozeane")
                self.assertEqual(by_project["Arte-Doku-Geheimnisse-der-Ozeane-2024.mkv"]["suggested_query"], "Geheimnisse der Ozeane")

                scan_arte = self.client.get("/api/scan-project?project=ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4").get_json()
                self.assertEqual(scan_arte["suggested_query"], "Geheimnis der Ozeane")
                scan_arte_dash = self.client.get("/api/scan-project?project=Arte-Doku-Geheimnisse-der-Ozeane-2024.mkv").get_json()
                self.assertEqual(scan_arte_dash["suggested_query"], "Geheimnisse der Ozeane")
                scan_ep = self.client.get("/api/scan-project?project=Doku_Reihe_S01E01_Tiefsee.mp4").get_json()
                self.assertEqual(scan_ep["suggested_query"], "Doku Reihe")


if __name__ == "__main__":
    unittest.main()
