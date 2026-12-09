"""Backend tests for ROADMAP #108 Etappe E1 (E1-AK1..E1-AK6, pure unittest, offline, no ffmpeg binary)."""

import io
import json
import os
import socket
import stat
import struct
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
from unittest.mock import MagicMock, patch

from flask import Flask

from gui import mw_metadata
from gui.api.search_api import search_api
from gui.core import media, utils

PUBLIC_ADDRINFO = [(2, 1, 6, "", ("93.184.216.34", 443))]


def _write_bytes(path, data):
    with open(path, "wb") as fh:
        fh.write(data)


def _make_jpeg(w, h, exif_thumb=None, pad=0):
    parts = [b"\xff\xd8"]
    if exif_thumb is not None:
        tw, th = exif_thumb
        app1 = b"Exif\x00\x00\xff\xc0" + struct.pack(">HBHHB", 8, 8, th, tw, 1) + b"\x00" * 8
        parts.append(b"\xff\xe1" + struct.pack(">H", len(app1) + 2) + app1)
    parts.append(b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 3) + b"\x01\x11\x00")
    parts.append(b"\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00" + (b"\x11" * pad) + b"\xff\xd9")
    return b"".join(parts)


def _make_png(w, h):
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0) + b"\x00" * 4


def _make_webp(kind, w, h):
    if kind == "VP8 ":
        pl = b"\x00\x00\x00\x9d\x01\x2a" + struct.pack("<HH", w & 0x3FFF, h & 0x3FFF) + b"\x00\x00"
    elif kind == "VP8L":
        bits = ((w - 1) & 0x3FFF) | (((h - 1) & 0x3FFF) << 14)
        pl = b"\x2f" + struct.pack("<I", bits) + b"\x00"
    else:
        pl = b"\x00\x00\x00\x00" + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")
    return b"RIFF" + struct.pack("<I", 12 + len(pl)) + b"WEBP" + kind.encode("ascii") + struct.pack("<I", len(pl)) + pl


class _StreamResp:
    def __init__(self, data, headers=None):
        self._buf, self.headers = io.BytesIO(data), headers or {}
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def read(self, amt=-1): return self._buf.read(amt)


class TestRoadmap108E1Artwork(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.stage_dir = os.path.join(self.tmp.name, "stage")
        self._orig_stage_dir = mw_metadata.ARTWORK_STAGE_DIR
        mw_metadata.ARTWORK_STAGE_DIR = self.stage_dir
        self._reset_stores()
        self.app = Flask(__name__)
        self.app.register_blueprint(search_api, url_prefix="/api")
        self.client = self.app.test_client()

    def tearDown(self):
        self._reset_stores()
        mw_metadata.ARTWORK_STAGE_DIR = self._orig_stage_dir
        utils._MOCK_SETTINGS = None
        self.tmp.cleanup()

    def _reset_stores(self):
        with mw_metadata._STAGED_ARTWORK_LOCK:
            mw_metadata._STAGED_ARTWORK_REGISTRY.clear()
            mw_metadata._STAGED_ARTWORK_TOTAL_BYTES = 0
            mw_metadata._STAGED_ARTWORK_INITIALIZED_DIR = None
            mw_metadata._DOKU_ARTWORK_CACHE.clear()
            mw_metadata._DOKU_INFLIGHT_LOCKS.clear()
        with mw_metadata._MEDIATHEK_ITEM_CACHE_LOCK:
            mw_metadata._MEDIATHEK_ITEM_CACHE.clear()

    def test_e1_ak1_staging_store_endpoint_lru_ttl_and_overrides(self):
        os.makedirs(self.stage_dir, mode=0o755, exist_ok=True)
        stale = os.path.join(self.stage_dir, "stale.jpg")
        with open(stale, "wb") as fh:
            fh.write(_make_jpeg(640, 360))
        old_t = time.time() - (mw_metadata.STAGED_TTL_SECONDS + 120)
        os.utime(stale, (old_t, old_t))

        jpg, png = _make_jpeg(1920, 1080), _make_png(800, 300)
        e_jpg = mw_metadata.stage_artwork_bytes(jpg, ".jpg", 1920, 1080)
        e_png = mw_metadata.stage_artwork_bytes(png, ".png", 800, 300)
        self.assertFalse(os.path.exists(stale))
        self.assertEqual(stat.S_IMODE(os.stat(self.stage_dir).st_mode), 0o700)
        self.assertRegex(e_jpg["id"], r"^[a-f0-9]{32}$")

        r_jpg = self.client.get(f"/api/artwork/staged/{e_jpg['id']}")
        self.assertEqual((r_jpg.status_code, r_jpg.data, r_jpg.headers["Content-Type"]), (200, jpg, "image/jpeg"))
        self.assertEqual(r_jpg.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(r_jpg.headers["Content-Security-Policy"], "default-src 'none'")
        self.assertEqual(r_jpg.headers["Cache-Control"], "private, max-age=900")
        self.assertEqual(self.client.get(f"/api/artwork/staged/{e_png['id']}").headers["Content-Type"], "image/png")

        with patch.object(mw_metadata, "get_staged_artwork_entry") as m_get:
            for bad in ("../etc/passwd", "not-hex", "a" * 31, "A" * 32, "%2e%2e", "a/b"):
                self.assertEqual(self.client.get(f"/api/artwork/staged/{bad}").status_code, 404)
            m_get.assert_not_called()
        self.assertEqual(self.client.get(f"/api/artwork/staged/{'0' * 32}").status_code, 404)

        e_bd2 = mw_metadata.stage_artwork_bytes(_make_jpeg(1280, 720), ".jpg", 1280, 720)
        out_dir = os.path.join(self.tmp.name, "movie_out")
        os.makedirs(out_dir, exist_ok=True)
        with patch.object(mw_metadata, "log_message", lambda m: None):
            res = mw_metadata.apply_movie_artwork_overrides(
                out_dir, "Doku (2025)",
                {
                    "poster": {"mode": "staged", "artifact_id": e_jpg["id"]},
                    "backdrop": {"mode": "multi", "items": [{"mode": "staged", "id": e_jpg["id"]}, {"mode": "staged", "candidate_id": e_bd2["id"]}]},
                    "logo": {"mode": "staged", "id": e_png["id"]},
                },
                settings={"media_server": "emby"},
            )
        self.assertTrue(all(res[r]["ok"] for r in ("poster", "backdrop", "logo")))
        for fname in ("poster.jpg", "fanart.jpg", "fanart-1.jpg", "logo.png"):
            self.assertTrue(os.path.isfile(os.path.join(out_dir, fname)), fname)
        self.assertTrue(os.path.isfile(e_jpg["path"]))  # Kept for job retries
        self.assertEqual(mw_metadata._get_explicit_artwork_modes({"poster": {"mode": "staged", "id": e_jpg["id"]}}), {"poster": "staged"})

        # Expired ID -> 404 & override error
        with mw_metadata._STAGED_ARTWORK_LOCK:
            mw_metadata._STAGED_ARTWORK_REGISTRY[e_png["id"]]["created_at"] -= mw_metadata.STAGED_TTL_SECONDS + 5
        self.assertEqual(self.client.get(f"/api/artwork/staged/{e_png['id']}").status_code, 404)
        with patch.object(mw_metadata, "log_message", lambda m: None):
            err = mw_metadata.apply_movie_artwork_overrides(out_dir, "Doku", {"poster": {"mode": "staged", "id": e_png["id"]}}, settings={"media_server": "emby"})
        self.assertEqual((err["poster"]["ok"], err["poster"]["mode"]), (False, "error"))

        # LRU eviction at MAX_STAGED_FILES = 200
        self.assertEqual((mw_metadata.MAX_STAGED_FILES, mw_metadata.MAX_STAGED_BYTES, mw_metadata.STAGED_TTL_SECONDS), (200, 150 * 1024 * 1024, 86400))
        self._reset_stores()
        ids = [mw_metadata.stage_artwork_bytes(_make_jpeg(400, 300), ".jpg", 400, 300)["id"] for _ in range(202)]
        self.assertIsNone(mw_metadata.get_staged_artwork_entry(ids[0]))
        self.assertIsNone(mw_metadata.get_staged_artwork_entry(ids[1]))
        self.assertIsNotNone(mw_metadata.get_staged_artwork_entry(ids[2]))
        self.assertEqual(len(mw_metadata._STAGED_ARTWORK_REGISTRY), 200)

    def test_e1_ak2_ssrf_ip_pinning_redirects_retries_bomb_exif_and_reencode(self):
        for d in ("ard.de", "srgssr.ch", "apa.at"):
            self.assertIn(d, mw_metadata.MEDIATHEK_IMAGE_DOMAINS)
        for bad_url in (
            "https://d123.cloudfront.net/a.jpg", "https://cdn.akamaized.net/a.jpg", "https://cdn.akamaihd.net/a.jpg",
            "https://media.fastly.net/a.jpg", "http://api-cdn.arte.tv/a.jpg", "https://api-cdn.arte.tv:8443/a.jpg",
            "https://u:p@api-cdn.arte.tv/a.jpg", "https://api-cdn.arte.tv/a\r\nb", "https://api-cdn.arte.tv/" + "a" * 2100,
        ):
            with self.assertRaises(ValueError):
                mw_metadata._validate_pinned_url(bad_url, mw_metadata.MEDIATHEK_IMAGE_DOMAINS, ("https",))

        mixed_dns = [(2, 1, 6, "", ("93.184.216.34", 443)), (2, 1, 6, "", ("100.64.0.10", 443))]
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=mixed_dns):
            with self.assertRaises(ValueError):
                mw_metadata._validate_pinned_url("https://api-cdn.arte.tv/img/v2/image/a/1920x1080", mw_metadata.MEDIATHEK_IMAGE_DOMAINS, ("https",))

        # DNS-rebinding proof: connect() dials pinned_ip directly with server_hostname SNI (no 2nd DNS lookup)
        dns_n = 0
        def _rebind_dns(host, port):
            nonlocal dns_n
            dns_n += 1
            return PUBLIC_ADDRINFO if dns_n == 1 else [(2, 1, 6, "", ("127.0.0.1", 443))]

        raw_sock, tls_ctx = MagicMock(), MagicMock()
        with patch.object(mw_metadata._socket, "getaddrinfo", side_effect=_rebind_dns), \
             patch.object(mw_metadata._socket, "create_connection", return_value=raw_sock) as m_conn:
            _, _, host, port, pinned = mw_metadata._validate_pinned_url("https://api-cdn.arte.tv/img/v2/image/a/1920x1080", mw_metadata.MEDIATHEK_IMAGE_DOMAINS, ("https",))
            mw_metadata._PinnedHTTPSConnection(host, port=port, pinned_ip=pinned, server_hostname=host, context=tls_ctx, timeout=2.5).connect()
        self.assertEqual(dns_n, 1)
        m_conn.assert_called_once_with(("93.184.216.34", 443), 2.5, None)
        tls_ctx.wrap_socket.assert_called_once_with(raw_sock, server_hostname="api-cdn.arte.tv")

        # Redirect hops (301/302/303/307/308), max 2 hops, CDN/HTTP/mixed-DNS block
        rh = mw_metadata._PinnedRedirectHandler(mw_metadata.MEDIATHEK_IMAGE_DOMAINS, ("https",), max_redirects=2)
        rh.parent = MagicMock()
        rh.parent.open.return_value = _StreamResp(_make_jpeg(1920, 1080))
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO):
            for code in (301, 302, 303, 307, 308):
                req = mw_metadata.urllib.request.Request("https://www.zdf.de/assets/x")
                req._mw_deadline = time.monotonic() + 3.0
                getattr(rh, f"http_error_{code}")(req, MagicMock(), code, "R", {"Location": "https://api-cdn.arte.tv/img/v2/image/a/1920x1080"})
                fwd = rh.parent.open.call_args[0][0]
                self.assertEqual((fwd._mw_pinned_ip, fwd._mw_server_hostname, fwd._mw_redirect_count), ("93.184.216.34", "api-cdn.arte.tv", 1))
            req2 = mw_metadata.urllib.request.Request("https://www.zdf.de/assets/x")
            req2._mw_redirect_count, req2._mw_deadline = 2, time.monotonic() + 3.0
            with self.assertRaises(ValueError):
                rh.http_error_302(req2, MagicMock(), 302, "F", {"Location": "https://www.zdf.de/assets/hop3"})
            for bad_loc in ("https://d123.cloudfront.net/x.jpg", "http://www.zdf.de/assets/x.jpg"):
                with self.assertRaises(ValueError):
                    rh.http_error_302(mw_metadata.urllib.request.Request("https://www.zdf.de/assets/x"), MagicMock(), 302, "F", {"Location": bad_loc})
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=mixed_dns):
            with self.assertRaises(ValueError):
                rh.http_error_308(mw_metadata.urllib.request.Request("https://www.zdf.de/assets/x"), MagicMock(), 308, "P", {"Location": "https://api-cdn.arte.tv/img/v2/image/a/1920x1080"})

        # Retries: 0 on 404, 1 on 503; hard abort > 8 MiB
        url_ok = "https://www.zdf.de/assets/demo~1920x1080"
        fake_op, calls = MagicMock(), [0]
        def _err404(req, timeout=None):
            calls[0] += 1
            raise urllib.error.HTTPError(url_ok, 404, "NF", {}, None)
        fake_op.open.side_effect = _err404
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO), patch.object(mw_metadata, "_build_pinned_opener", return_value=fake_op):
            with self.assertRaises(urllib.error.HTTPError):
                mw_metadata._fetch_mediathek_image_bytes_safe(url_ok)
        self.assertEqual(calls[0], 1)

        calls[0] = 0
        def _err503_ok(req, timeout=None):
            calls[0] += 1
            if calls[0] == 1:
                raise urllib.error.HTTPError(url_ok, 503, "SU", {}, None)
            return _StreamResp(_make_jpeg(1920, 1080), {"Content-Type": "image/jpeg"})
        fake_op.open.side_effect = _err503_ok
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO), patch.object(mw_metadata, "_build_pinned_opener", return_value=fake_op), patch.object(mw_metadata.time, "sleep", lambda s: None):
            _, ext, w, h = mw_metadata._fetch_mediathek_image_bytes_safe(url_ok)
        self.assertEqual((calls[0], ext, w, h), (2, ".jpg", 1920, 1080))

        huge = _make_jpeg(1920, 1080) + b"X" * (mw_metadata.MAX_REMOTE_IMAGE_BYTES + 1024)
        fake_op.open.side_effect = lambda req, timeout=None: _StreamResp(huge)
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=PUBLIC_ADDRINFO), patch.object(mw_metadata, "_build_pinned_opener", return_value=fake_op):
            with self.assertRaises(ValueError):
                mw_metadata._fetch_mediathek_image_bytes_safe(url_ok)

        # Header parser: PNG, WebP (VP8/VP8L/VP8X), EXIF thumbnail SOF0 skip, 65535x65535 bomb, 1x1 pixel, SVG/HTML/GIF
        self.assertEqual(mw_metadata._parse_image_dimensions(_make_png(1280, 720)), (1280, 720))
        self.assertEqual(mw_metadata._parse_image_dimensions(_make_webp("VP8 ", 1920, 1080)), (1920, 1080))
        self.assertEqual(mw_metadata._parse_image_dimensions(_make_webp("VP8L", 940, 1410)), (940, 1410))
        self.assertEqual(mw_metadata._parse_image_dimensions(_make_webp("VP8X", 2400, 1350)), (2400, 1350))
        self.assertEqual(mw_metadata._parse_image_dimensions(_make_jpeg(1920, 1080, exif_thumb=(160, 120))), (1920, 1080))
        for bad_img in (
            _make_jpeg(65535, 65535, exif_thumb=(1280, 720)), _make_png(65535, 65535), _make_png(1, 1),
            _make_jpeg(200, 100), b"<svg xmlns='http://www.w3.org/2000/svg'/>", b"<!DOCTYPE html><html/>", b"GIF89a" + b"\x00" * 16,
        ):
            with self.assertRaises(ValueError):
                mw_metadata._validate_image_bytes_for_reencode(bad_img)

        # Mandatory ffmpeg re-encode flags
        in_p, out_p, cmds = os.path.join(self.tmp.name, "in.png"), os.path.join(self.tmp.name, "out.jpg"), []
        with open(in_p, "wb") as fh:
            fh.write(_make_png(1920, 1080))
        def _reenc(cmd, **kw):
            cmds.append((cmd, kw))
            with open(cmd[-1], "wb") as fh:
                fh.write(_make_jpeg(1920, 1080))
            return subprocess.CompletedProcess(cmd, 0, b"", b"")
        with patch.object(media.subprocess, "run", side_effect=_reenc):
            self.assertTrue(media.reencode_artwork_to_jpeg(in_p, out_p))
        self.assertFalse(cmds[0][1]["shell"])
        self.assertEqual((cmds[0][1]["stdin"], cmds[0][1]["timeout"]), (subprocess.DEVNULL, 8))
        for tok in ("-nostdin", "-y", "-threads", "2", "-max_pixels", "36000000", "-map_metadata", "-1", "-frames:v", "1", "-update", "1", "scale='min(2400,iw)':-2,setsar=1", "yuvj420p"):
            self.assertIn(tok, cmds[0][0])

    def test_e1_ak3_html_extraction_cdn_upgrader_and_both_mediathek_ids(self):
        html_doc = (
            '<html><head><meta property="og:title" content="Die Tiefsee - ARTE">'
            '<meta property="og:image" content="https://api-cdn.arte.tv/img/v2/image/XyZ123/16x9/940x530?type=TEXT">'
            '<meta name="twitter:image" content="https://www.zdf.de/assets/tiefsee-100~1280x720">'
            '<script type="application/ld+json">{"@type":"VideoObject","name":"Die Tiefsee",'
            '"thumbnailUrl":["https://api.ardmediathek.de/image-service/images/urn:ard:image:abc?w=800"],'
            '"image":{"@type":"ImageObject","contentUrl":"https://il.srgssr.ch/images/foo/width/640"}}</script>'
            '</head><body><img src="https://api.ardmediathek.de/image-service/images/urn:ard:image:portrait2x3?w=400"></body></html>'
        )
        urls = mw_metadata._extract_mediathek_image_urls_from_html(html_doc, "https://www.arte.tv/de/videos/1/")
        self.assertEqual(len(urls), 5)
        upgraded = [u for g in mw_metadata._upgrade_broadcaster_image_urls(urls) for u in g["urls"]]
        for expected in (
            "https://api-cdn.arte.tv/img/v2/image/XyZ123/940x1410", "https://api-cdn.arte.tv/img/v2/image/XyZ123/1920x1080",
            "https://www.zdf.de/assets/tiefsee-100~2400x1350", "https://www.zdf.de/assets/tiefsee-100~1920x1080",
            "https://api.ardmediathek.de/image-service/images/urn:ard:image:abc?w=1920", "https://il.srgssr.ch/images/foo/width/1920",
        ):
            self.assertIn(expected, upgraded)
        self.assertEqual(mw_metadata._upgrade_broadcaster_image_urls(["https://evil.cloudfront.net/x.jpg"]), [])

        arte_url = "https://www.arte.tv/de/videos/12345/die-tiefsee/"
        with patch.object(mw_metadata, "_fetch_mediathek_html_safe", return_value=html_doc):
            meta = mw_metadata.resolve_mediathek_url_metadata(arte_url)
        self.assertEqual((meta["title"], len(meta["image_urls"])), ("Die Tiefsee", 5))

        url_id = mw_metadata._encode_mediathek_url_id(arte_url)
        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=html_doc) as m_pg:
            u1, ch1 = mw_metadata._resolve_mediathek_artwork_source_urls(url_id)
            u2, _ = mw_metadata._resolve_mediathek_artwork_source_urls(url_id)
        self.assertEqual((ch1, len(u1), u1), ("ARTE", 5, u2))
        m_pg.assert_called_once()

        api_id = mw_metadata._encode_mediathek_api_id("ZDF", "Terra X", "Tiefsee", "2025-03-14")
        mw_metadata._cache_put_mediathek_item(api_id, {"id": api_id, "channel": "ZDF", "url_website": "https://www.zdf.de/doku/t-100.html"})
        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=html_doc) as m_api:
            au, ach = mw_metadata._resolve_mediathek_artwork_source_urls(api_id)
        self.assertEqual((ach, len(au)), ("ZDF", 5))
        m_api.assert_called_once()

        off_id = mw_metadata._encode_mediathek_api_id("ZDF", "Terra X", "Off", "2025-03-14")
        mw_metadata._cache_put_mediathek_item(off_id, {"id": off_id, "channel": "ZDF", "url_website": "https://www.zdf.de/doku/off.html"})
        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", side_effect=TimeoutError("t")), patch.object(mw_metadata, "log_message", lambda m: None):
            self.assertEqual(mw_metadata._resolve_mediathek_artwork_source_urls(off_id)[0], [])
        self.assertEqual((mw_metadata._classify_artwork_dimensions(940, 1410), mw_metadata._classify_artwork_dimensions(1920, 1080)), ("poster_2x3", "backdrop_16x9"))

    def test_e1_ak4_confinement_attached_pic_scenes_and_dual_posters(self):
        inbox, outside = os.path.join(self.tmp.name, "inbox"), os.path.join(self.tmp.name, "outside")
        os.makedirs(inbox); os.makedirs(outside)
        utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": "", "nas_root": ""}
        secret = os.path.join(outside, "secret.mkv")
        _write_bytes(secret, b"0" * 1024)
        os.symlink(secret, os.path.join(inbox, "escape.mkv"))
        self.assertIsNone(media.resolve_inbox_project_media(inbox, "escape.mkv"))
        self.assertIsNone(media.resolve_inbox_project_media(inbox, "../outside/secret.mkv"))

        proj = os.path.join(inbox, "Doku_Alpen")
        os.makedirs(proj)
        main_v, poster_sc = os.path.join(proj, "Alpen.mkv"), os.path.join(proj, "poster.jpg")
        _write_bytes(main_v, b"V" * 4096)
        _write_bytes(os.path.join(proj, "Alpen.sample.mkv"), b"S" * 512)
        _write_bytes(os.path.join(proj, "Alpen.mkv.part"), b"P" * 8192)
        _write_bytes(poster_sc, _make_jpeg(800, 1200))
        os.symlink(secret, os.path.join(proj, "cover.jpg"))
        os.mkfifo(os.path.join(proj, "fanart.jpg"))

        resolved = media.resolve_inbox_project_media(inbox, "Doku_Alpen")
        self.assertEqual((resolved["primary_video"], resolved["sidecar_files"]), (os.path.realpath(main_v), [os.path.realpath(poster_sc)]))

        probe_json = json.dumps({"format": {"duration": "3000.0"}, "streams": [
            {"index": 0, "codec_type": "video", "width": 1920, "height": 1080, "color_primaries": "bt2020", "disposition": {"attached_pic": 0}},
            {"index": 1, "codec_type": "video", "width": 800, "height": 1200, "disposition": {"attached_pic": 1}},
        ]}).encode()
        with patch.object(media.subprocess, "run", return_value=subprocess.CompletedProcess(["ffprobe"], 0, probe_json, b"")):
            pr = media.probe_video_streams_for_artwork(resolved["primary_video"])
        self.assertEqual((pr["video_stream_index"], pr["attached_pic_index"], pr["duration"], pr["is_bt2020"]), (0, 1, 3000.0, True))
        self.assertEqual(media.extract_video_scene_frames(resolved["primary_video"], None, 120.0, self.tmp.name), [])
        with patch.object(media.subprocess, "run", side_effect=FileNotFoundError), patch.object(mw_metadata, "log_message", lambda m: None):
            self.assertEqual(media.extract_video_scene_frames(resolved["primary_video"], 0, 100.0, self.tmp.name), [])

        self.assertEqual(media.compute_scene_timestamps(1000.0, 0), [160.0, 360.0, 580.0, 780.0])
        for off in range(5):
            self.assertTrue(all(100.0 <= t <= 860.0 for t in media.compute_scene_timestamps(1000.0, off)))
        self.assertEqual((media.compute_scene_timestamps(5.0, 0), media.compute_scene_timestamps(None, 0)), ([1.0], [10.0, 60.0, 180.0, 300.0]))

        sc_cmds, sc_dir = [], os.path.join(self.tmp.name, "sc")
        os.makedirs(sc_dir)
        def _fake_sc(cmd, **kw):
            sc_cmds.append(cmd)
            if "colorspace=" in cmd[cmd.index("-vf") + 1]:
                return subprocess.CompletedProcess(cmd, 1, b"", b"err")
            pad = 512 if cmd[-1].endswith("scene_0.jpg") else 20 * 1024
            _write_bytes(cmd[-1], _make_jpeg(1920, 1080, pad=pad))
            return subprocess.CompletedProcess(cmd, 0, b"", b"")
        with patch.object(media.subprocess, "run", side_effect=_fake_sc):
            frames = media.extract_video_scene_frames(resolved["primary_video"], 0, 1000.0, sc_dir, 0, True, 1920, 1080)
        self.assertEqual((len(frames), frames[0]["timestamp_sec"]), (4, 170.0))
        self.assertTrue(all(c.index("-ss") < c.index("-i") and c[c.index("-map") + 1] == "0:0" for c in sc_cmds))

        dual_cmds, src169 = [], os.path.join(self.tmp.name, "src169.jpg")
        _write_bytes(src169, _make_jpeg(1920, 1080))
        def _fake_dual(cmd, **kw):
            dual_cmds.append(cmd)
            _write_bytes(cmd[-1], _make_jpeg(1000, 1500))
            return subprocess.CompletedProcess(cmd, 0, b"", b"")
        with patch.object(media.subprocess, "run", side_effect=_fake_dual):
            self.assertEqual(media.generate_dual_2x3_posters(src169, os.path.join(self.tmp.name, "c.jpg"), os.path.join(self.tmp.name, "r.jpg")), (True, True))
        fc = dual_cmds[0][dual_cmds[0].index("-filter_complex") + 1]
        for frag in ("gblur=sigma=48", "brightness=-0.14:contrast=0.92:saturation=0.82", "overlay=0:404", "y=403:w=1000:h=1", "y=966:w=1000:h=1"):
            self.assertIn(frag, fc)
        self.assertEqual(dual_cmds[1][dual_cmds[1].index("-vf") + 1], media.POSTER_CROP_VF)

    def test_e1_ak5_ak6_routing_curated_order_cache_and_api_md(self):
        inbox = os.path.join(self.tmp.name, "inbox")
        proj = os.path.join(inbox, "ARTE_Ozeane")
        os.makedirs(proj)
        _write_bytes(os.path.join(proj, "ozeane.mkv"), b"M" * 4096)
        utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": "", "nas_root": ""}

        movie_id = mw_metadata._encode_mediathek_url_id("https://www.arte.tv/de/videos/99999/ozeane/")
        html_doc = '<meta property="og:image" content="https://api-cdn.arte.tv/img/v2/image/Ozean99/16x9/940x530?type=TEXT">'
        calls = []

        def _fake_img(url, **kw):
            return (_make_jpeg(940, 1410), ".jpg", 940, 1410) if "940x1410" in url else (_make_jpeg(1920, 1080), ".jpg", 1920, 1080)

        def _fake_proc(cmd, **kw):
            calls.append(cmd)
            if cmd[0] == "ffprobe":
                p = {"format": {"duration": "2400.0"}, "streams": [{"index": 0, "codec_type": "video", "width": 1920, "height": 1080, "disposition": {"attached_pic": 0}}]}
                return subprocess.CompletedProcess(cmd, 0, json.dumps(p).encode(), b"")
            out = cmd[-1]
            if "-filter_complex" in cmd or ("-vf" in cmd and "1000:1500" in cmd[cmd.index("-vf") + 1]):
                blob = _make_jpeg(1000, 1500, pad=20 * 1024)
            elif "bc_0_" in os.path.basename(out):
                blob = _make_jpeg(940, 1410, pad=20 * 1024)
            else:
                blob = _make_jpeg(1920, 1080, pad=20 * 1024)
            _write_bytes(out, blob)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch.object(mw_metadata, "TMDB_API_KEY", ""), \
             patch.object(mw_metadata, "search_tmdb_movie") as m_search, \
             patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=html_doc), \
             patch.object(mw_metadata, "_fetch_mediathek_image_bytes_safe", side_effect=_fake_img), \
             patch.object(media.subprocess, "run", side_effect=_fake_proc):
            r1 = self.client.post("/api/artwork/candidates", json={"source_mode": "doku", "media_type": "doku", "provider": "mediathek", "movie_id": movie_id, "project": "ARTE_Ozeane", "scene_offset": 0})
            self.assertEqual(r1.status_code, 200)
            m_search.assert_not_called()
            n1 = len(calls)
            self.assertEqual(self.client.post("/api/artwork/candidates", json={"media_type": "doku", "provider": "mediathek", "movie_id": movie_id, "project": "ARTE_Ozeane", "scene_offset": 0}).status_code, 200)
            self.assertEqual(len(calls), n1)  # Keyed cache hit
            r3 = self.client.post("/api/artwork/candidates", json={"media_type": "doku", "provider": "mediathek", "movie_id": movie_id, "project": "ARTE_Ozeane", "scene_offset": 1})
            self.assertGreater(len(calls), n1)
            self.assertEqual(r3.get_json()["scene_offset"], 1)

        d1 = r1.get_json()
        self.assertEqual((d1["source_mode"], d1["source_label"], d1["has_video_scenes"], d1["recommended_backdrop_count"]), ("doku", "ARTE Mediathek & Video-Szenen", True, 2))
        self.assertEqual([p["badge"] for p in d1["posters"][:3]], ["Sender · 2:3", "Poster-Karte · Sender", "Ausschnitt · Sender"])
        self.assertTrue(d1["posters"][3]["badge"].startswith("Poster-Karte · "))
        self.assertEqual(d1["backdrops"][0]["badge"], "Sender · 1920×1080")
        self.assertTrue(d1["backdrops"][1]["badge"].startswith("Szene · "))
        for c in d1["posters"] + d1["backdrops"]:
            self.assertEqual(c["override"], {"mode": "staged", "id": c["staged_id"]})
            self.assertEqual(c["url"], f"/api/artwork/staged/{c['staged_id']}")

        # Scenes-only -> recommended_backdrop_count == 1
        with patch.object(mw_metadata, "TMDB_API_KEY", ""), patch.object(media.subprocess, "run", side_effect=_fake_proc):
            d_loc = self.client.post("/api/artwork/candidates", json={"media_type": "doku", "provider": "local_info", "project": "ARTE_Ozeane"}).get_json()
        self.assertEqual((d_loc["source_label"], d_loc["recommended_backdrop_count"]), ("Lokale Video-Szenen", 1))
        self.assertTrue(d_loc["posters"][0]["badge"].startswith("Poster-Karte · "))

        # Numeric tmdb_id always wins over media_type=doku
        with patch.object(mw_metadata, "resolve_movie_artwork_candidates", return_value={"tmdb_id": "603", "posters": [], "backdrops": [], "logos": []}) as m_res:
            self.assertEqual(self.client.post("/api/artwork/candidates", json={"tmdb_id": "tmdb:603", "media_type": "doku", "source_mode": "doku"}).status_code, 200)
        m_res.assert_called_once_with(tmdb_id="603", query="", year="")

        # API.md coverage
        with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "API.md"), encoding="utf-8") as fh:
            api_md = fh.read()
        for tok in ("/api/artwork/staged/<candidate_id>", "source_mode", "scene_offset", "recommended_backdrop_count", '"mode": "staged"'):
            self.assertIn(tok, api_md)
        self.assertNotIn("sofern nicht explizit `source_mode=tmdb`", api_md)

    def test_e1_ak1_byte_limit_lru_order_and_restart_recovery(self):
        # True LRU order under MAX_STAGED_BYTES: touching A refreshes it so B (LRU) is evicted
        blob_1k = _make_jpeg(640, 360, pad=1100)
        with patch.object(mw_metadata, "MAX_STAGED_BYTES", len(blob_1k) * 2 + 100):
            e_a = mw_metadata.stage_artwork_bytes(blob_1k, ".jpg", 640, 360)
            e_b = mw_metadata.stage_artwork_bytes(blob_1k, ".jpg", 640, 360)
            self.assertIsNotNone(mw_metadata.get_staged_artwork_entry(e_a["id"]))  # A -> MRU
            e_c = mw_metadata.stage_artwork_bytes(blob_1k, ".jpg", 640, 360)
            self.assertIsNotNone(mw_metadata.get_staged_artwork_entry(e_a["id"]))
            self.assertIsNone(mw_metadata.get_staged_artwork_entry(e_b["id"]))
            self.assertFalse(os.path.exists(e_b["path"]))
            self.assertIsNotNone(mw_metadata.get_staged_artwork_entry(e_c["id"]))
            self.assertEqual(mw_metadata._STAGED_ARTWORK_TOTAL_BYTES, len(blob_1k) * 2)

        # Process restart with pre-filled stage dir: adopts surviving files, sweeps expired/stray, enforces limits
        self._reset_stores()
        for fname in os.listdir(self.stage_dir):
            os.remove(os.path.join(self.stage_dir, fname))
        with patch.object(mw_metadata, "MAX_STAGED_FILES", 4):
            pre_entries = [mw_metadata.stage_artwork_bytes(blob_1k, ".jpg", 640, 360) for _ in range(4)]
            now = time.time()
            for idx, ent in enumerate(pre_entries):
                os.utime(ent["path"], (now - 100 + idx, now - 100 + idx))
            stray_part = os.path.join(self.stage_dir, "leftover.jpg.part")
            expired_f = os.path.join(self.stage_dir, ("f" * 32) + ".jpg")
            _write_bytes(stray_part, blob_1k)
            _write_bytes(expired_f, blob_1k)
            old_t = now - (mw_metadata.STAGED_TTL_SECONDS + 60)
            os.utime(expired_f, (old_t, old_t))

            # Simulate restart (clear in-memory state, keep files on disk)
            self._reset_stores()
            survived = mw_metadata.get_staged_artwork_entry(pre_entries[2]["id"])
            self.assertIsNotNone(survived)
            self.assertFalse(os.path.exists(stray_part))
            self.assertFalse(os.path.exists(expired_f))
            self.assertEqual(len(mw_metadata._STAGED_ARTWORK_REGISTRY), 4)
            self.assertEqual(mw_metadata._STAGED_ARTWORK_TOTAL_BYTES, len(blob_1k) * 4)

            # Staging 2 new files after restart evicts 2 oldest surviving files from disk too
            new1 = mw_metadata.stage_artwork_bytes(blob_1k, ".jpg", 640, 360)
            new2 = mw_metadata.stage_artwork_bytes(blob_1k, ".jpg", 640, 360)
            self.assertEqual(len(mw_metadata._STAGED_ARTWORK_REGISTRY), 4)
            self.assertEqual(len(os.listdir(self.stage_dir)), 4)
            self.assertFalse(os.path.exists(pre_entries[0]["path"]))
            self.assertFalse(os.path.exists(pre_entries[1]["path"]))
            self.assertTrue(os.path.exists(new1["path"]) and os.path.exists(new2["path"]))

            # Restart with over-quota directory trims excess files on init
            extra1 = os.path.join(self.stage_dir, ("1" * 32) + ".jpg")
            extra2 = os.path.join(self.stage_dir, ("2" * 32) + ".jpg")
            _write_bytes(extra1, blob_1k)
            _write_bytes(extra2, blob_1k)
            os.utime(extra1, (now - 500, now - 500))
            os.utime(extra2, (now - 499, now - 499))
            self._reset_stores()
            self.assertIsNotNone(mw_metadata.get_staged_artwork_entry(new2["id"]))
            self.assertEqual(len(mw_metadata._STAGED_ARTWORK_REGISTRY), 4)
            self.assertEqual(len(os.listdir(self.stage_dir)), 4)
            self.assertFalse(os.path.exists(extra1) or os.path.exists(extra2))

    @staticmethod
    def _connect_loopback(port, timeout=None):
        """Connect directly to 127.0.0.1:<port> via AF_INET without invoking getaddrinfo."""
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        if timeout is not None:
            sock.settimeout(timeout)
        sock.connect(("127.0.0.1", port))
        return sock

    def _run_slow_tcp_server(self, handler_fn):
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind(("127.0.0.1", 0))
        srv.listen(2)
        port = srv.getsockname()[1]
        state = {"accepted": False, "request_received": b""}

        def _accept():
            try:
                srv.settimeout(2.0)
                conn, _ = srv.accept()
                state["accepted"] = True
                with conn:
                    conn.settimeout(1.0)
                    buf = b""
                    while b"\r\n\r\n" not in buf and len(buf) < 8192:
                        try:
                            part = conn.recv(4096)
                        except OSError:
                            break
                        if not part:
                            break
                        buf += part
                    state["request_received"] = buf
                    handler_fn(conn, state)
            except OSError:
                pass
            finally:
                srv.close()

        t = threading.Thread(target=_accept, daemon=True)
        t.start()
        return port, t, state

    def test_e1_ak2_hard_total_deadline_dns_tls_slow_headers_and_slow_body(self):
        # 1) Delayed DNS bounded by shared deadline
        def _slow_dns(host, port):
            time.sleep(1.5)
            return PUBLIC_ADDRINFO

        t0 = time.monotonic()
        with patch.object(mw_metadata._socket, "getaddrinfo", side_effect=_slow_dns):
            with self.assertRaises(TimeoutError):
                mw_metadata._fetch_pinned_bytes(
                    "https://api-cdn.arte.tv/img/v2/image/a/1920x1080",
                    mw_metadata.MEDIATHEK_IMAGE_DOMAINS, ("https",), total_timeout=0.15,
                )
        self.assertLess(time.monotonic() - t0, 0.7)

        # 2) TCP connect + TLS handshake share ONE remaining budget
        raw_sock, tls_ctx = MagicMock(), MagicMock()
        tls_ctx.wrap_socket.return_value = MagicMock()
        def _slow_tcp(addr, timeout=None, src=None):
            time.sleep(0.12)
            return raw_sock

        with patch.object(mw_metadata._socket, "create_connection", side_effect=_slow_tcp):
            dl = time.monotonic() + 0.28
            conn = mw_metadata._PinnedHTTPSConnection(
                "api-cdn.arte.tv", port=443, pinned_ip="93.184.216.34",
                server_hostname="api-cdn.arte.tv", context=tls_ctx, timeout=0.28, deadline=dl,
            )
            conn.connect()
        tls_set_timeout = raw_sock.settimeout.call_args_list[0][0][0]
        self.assertLess(tls_set_timeout, 0.20)
        self.assertGreater(tls_set_timeout, 0.0)

        # If TCP connect consumes entire budget, TLS wrap_socket is never started
        tls_ctx2 = MagicMock()
        with patch.object(mw_metadata._socket, "create_connection", side_effect=_slow_tcp):
            conn2 = mw_metadata._PinnedHTTPSConnection(
                "api-cdn.arte.tv", port=443, pinned_ip="93.184.216.34",
                server_hostname="api-cdn.arte.tv", context=tls_ctx2, timeout=0.08, deadline=time.monotonic() + 0.08,
            )
            with self.assertRaises(TimeoutError):
                conn2.connect()
        tls_ctx2.wrap_socket.assert_not_called()

        # 3) Slow HTTP headers over real local loopback TCP socket aborted at deadline (each drip < timeout)
        def _slow_headers(conn, st):
            st["header_lines_sent"] = 0
            conn.sendall(b"HTTP/1.1 200 OK\r\n")
            st["header_lines_sent"] += 1
            for _ in range(40):
                time.sleep(0.04)
                try:
                    conn.sendall(b"X-Drip: 1\r\n")
                    st["header_lines_sent"] += 1
                except OSError:
                    break

        port_h, th_h, st_h = self._run_slow_tcp_server(_slow_headers)
        pinned_h = []

        def _connect_h(addr, timeout=None, src=None):
            pinned_h.append(addr)
            return self._connect_loopback(port_h, timeout=timeout)

        t_h = time.monotonic()
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 80))]), \
             patch.object(mw_metadata._socket, "create_connection", side_effect=_connect_h), \
             patch.object(mw_metadata, "_read_stream_bounded", wraps=mw_metadata._read_stream_bounded) as spy_read_h:
            with self.assertRaises(TimeoutError):
                mw_metadata._fetch_mediathek_artwork_page_safe("http://www.zdf.de/slow-headers", timeout=0.22)
        elapsed_h = time.monotonic() - t_h
        th_h.join(timeout=1.5)
        self.assertEqual(pinned_h, [("93.184.216.34", 80)])
        self.assertTrue(st_h["accepted"])
        self.assertIn(b"GET /slow-headers HTTP/", st_h["request_received"])
        self.assertGreaterEqual(st_h.get("header_lines_sent", 0), 2)
        self.assertLess(st_h.get("header_lines_sent", 0), 40)
        spy_read_h.assert_not_called()
        self.assertLess(elapsed_h, 0.8)

        # 4) Slow HTTP body stream over real local loopback TCP socket aborted at deadline (bytes keep arriving)
        def _slow_body(conn, st):
            st["headers_sent"] = False
            st["body_chunks_sent"] = 0
            conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 40000\r\n\r\n")
            st["headers_sent"] = True
            for _ in range(40):
                time.sleep(0.04)
                try:
                    conn.sendall(b"<html>" * 8)
                    st["body_chunks_sent"] += 1
                except OSError:
                    break

        port_b, th_b, st_b = self._run_slow_tcp_server(_slow_body)
        pinned_b, received_body_chunks = [], []
        orig_read_stream = mw_metadata._read_stream_bounded

        def _connect_b(addr, timeout=None, src=None):
            pinned_b.append(addr)
            return self._connect_loopback(port_b, timeout=timeout)

        def _spy_read_stream(resp, *args, **kwargs):
            orig_read1 = resp.read1
            def _tracked_read1(n=-1):
                chunk = orig_read1(n)
                if chunk:
                    received_body_chunks.append(chunk)
                return chunk
            resp.read1 = _tracked_read1
            return orig_read_stream(resp, *args, **kwargs)

        t_b = time.monotonic()
        with patch.object(mw_metadata._socket, "getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 80))]), \
             patch.object(mw_metadata._socket, "create_connection", side_effect=_connect_b), \
             patch.object(mw_metadata, "_read_stream_bounded", side_effect=_spy_read_stream) as spy_read_b:
            with self.assertRaises(TimeoutError):
                mw_metadata._fetch_mediathek_artwork_page_safe("http://www.zdf.de/slow-body", timeout=0.22)
        elapsed_b = time.monotonic() - t_b
        th_b.join(timeout=1.5)
        self.assertEqual(pinned_b, [("93.184.216.34", 80)])
        self.assertTrue(st_b["accepted"])
        self.assertIn(b"GET /slow-body HTTP/", st_b["request_received"])
        self.assertTrue(st_b.get("headers_sent"))
        self.assertGreaterEqual(st_b.get("body_chunks_sent", 0), 2)
        self.assertLess(st_b.get("body_chunks_sent", 0), 40)
        spy_read_b.assert_called_once()
        self.assertIn(b"<html>", b"".join(received_body_chunks))
        self.assertLess(elapsed_b, 0.8)

    def test_e1_ak4_samples_excluded_and_attached_pic_extracted_with_map(self):
        inbox = os.path.join(self.tmp.name, "inbox_samples")
        sample_only_dir = os.path.join(inbox, "SampleOnly_Doku")
        sample_sub_dir = os.path.join(inbox, "SampleSub_Doku", "Sample")
        real_dir = os.path.join(inbox, "Real_AttachedPic")
        for d in (sample_only_dir, sample_sub_dir, real_dir):
            os.makedirs(d)
        _write_bytes(os.path.join(sample_only_dir, "doku.sample.mkv"), b"S" * 4096)
        _write_bytes(os.path.join(sample_sub_dir, "clip.mkv"), b"S" * 4096)
        _write_bytes(os.path.join(inbox, "Single.sample.mkv"), b"S" * 4096)
        main_v = os.path.join(real_dir, "doku.mp4")
        _write_bytes(main_v, b"V" * 4096)
        utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": "", "nas_root": ""}

        # Sample-only directories & directly requested sample files must have no primary_video / scenes
        self.assertIsNone(media.resolve_inbox_project_media(inbox, "SampleOnly_Doku")["primary_video"])
        self.assertIsNone(media.resolve_inbox_project_media(inbox, "SampleSub_Doku")["primary_video"])
        self.assertIsNone(media.resolve_inbox_project_media(inbox, "Single.sample.mkv"))
        self.assertIsNone(media.resolve_inbox_project_media(inbox, "SampleSub_Doku/Sample/clip.mkv"))

        with patch.object(media.subprocess, "run") as m_sub:
            for proj in ("SampleOnly_Doku", "SampleSub_Doku", "Single.sample.mkv"):
                res = mw_metadata.resolve_doku_artwork_candidates(project=proj, provider="local_info")
                self.assertFalse(res["has_video_scenes"])
                self.assertEqual(res["backdrops"], [])
            m_sub.assert_not_called()

        # Direct extract_attached_pic_to_jpeg uses exact -map 0:<idx> and safe subprocess flags
        apic_cmds = []
        def _fake_apic(cmd, **kw):
            apic_cmds.append((cmd, kw))
            _write_bytes(cmd[-1], _make_jpeg(800, 1200, pad=1024))
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        out_apic = os.path.join(self.tmp.name, "apic.jpg")
        with patch.object(media.subprocess, "run", side_effect=_fake_apic):
            self.assertTrue(media.extract_attached_pic_to_jpeg(os.path.realpath(main_v), 3, out_apic))
        self.assertEqual((apic_cmds[0][1]["shell"], apic_cmds[0][1]["stdin"], apic_cmds[0][1]["timeout"]), (False, subprocess.DEVNULL, 8))
        self.assertEqual(apic_cmds[0][0][apic_cmds[0][0].index("-map") + 1], "0:3")

        # Full pipeline invokes attached_pic (-map 0:2) AND scene extraction (-map 0:0) separately
        pipe_cmds = []
        def _fake_pipe(cmd, **kw):
            pipe_cmds.append(cmd)
            if cmd[0] == "ffprobe":
                payload = {"format": {"duration": "1200.0"}, "streams": [
                    {"index": 0, "codec_type": "video", "width": 1920, "height": 1080, "disposition": {"attached_pic": 0}},
                    {"index": 2, "codec_type": "video", "width": 800, "height": 1200, "disposition": {"attached_pic": 1}},
                ]}
                return subprocess.CompletedProcess(cmd, 0, json.dumps(payload).encode(), b"")
            out = cmd[-1]
            if "attached_pic" in os.path.basename(out):
                blob = _make_jpeg(800, 1200, pad=1024)
            elif "-filter_complex" in cmd or ("-vf" in cmd and "1000:1500" in cmd[cmd.index("-vf") + 1]):
                blob = _make_jpeg(1000, 1500, pad=1024)
            else:
                blob = _make_jpeg(1920, 1080, pad=20 * 1024)
            _write_bytes(out, blob)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch.object(media.subprocess, "run", side_effect=_fake_pipe):
            res_ap = mw_metadata.resolve_doku_artwork_candidates(project="Real_AttachedPic", provider="local_info")
        map_args = [c[c.index("-map") + 1] for c in pipe_cmds if "-map" in c]
        self.assertIn("0:2", map_args)
        self.assertIn("0:0", map_args)
        self.assertEqual(res_ap["posters"][0]["source"], "local_cover_2x3")
        self.assertTrue(res_ap["has_video_scenes"])

    def test_e1_ak5_strict_doku_routing_three_source_order_and_concurrent_cache_miss(self):
        inbox = os.path.join(self.tmp.name, "inbox_three")
        proj = os.path.join(inbox, "Three_Sources")
        os.makedirs(proj)
        _write_bytes(os.path.join(proj, "film.mkv"), b"M" * 4096)
        _write_bytes(os.path.join(proj, "fanart.jpg"), _make_jpeg(1280, 720, pad=1024))
        utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": "", "nas_root": ""}

        movie_id = mw_metadata._encode_mediathek_url_id("https://www.zdf.de/doku/tiefsee-100.html")
        html_doc = '<meta property="og:image" content="https://www.zdf.de/assets/tiefsee-100~1280x720">'

        # 1) Strict E1-AK5(b): no source_mode=tmdb bypass when doku attributes present without numeric tmdb_id
        with patch.object(mw_metadata, "TMDB_API_KEY", ""), \
             patch.object(mw_metadata, "search_tmdb_movie") as m_tmdb, \
             patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=""):
            for payload in (
                {"source_mode": "tmdb", "media_type": "doku", "query": "Tiefsee"},
                {"source_mode": "tmdb", "provider": "mediathek", "query": "Tiefsee"},
                {"source_mode": "tmdb", "movie_id": movie_id, "query": "Tiefsee"},
                {"source_mode": "local", "query": "Tiefsee"},
            ):
                resp = self.client.post("/api/artwork/candidates", json=payload)
                self.assertEqual(resp.status_code, 200, payload)
                self.assertEqual(resp.get_json()["source_mode"], "doku", payload)
            m_tmdb.assert_not_called()
        self._reset_stores()

        # 2) Three-source backdrop order: broadcaster 16:9 + local 16:9 sidecar + 4 video scenes
        def _fake_proc(cmd, **kw):
            if cmd[0] == "ffprobe":
                p = {"format": {"duration": "2400.0"}, "streams": [{"index": 0, "codec_type": "video", "width": 1920, "height": 1080, "disposition": {"attached_pic": 0}}]}
                return subprocess.CompletedProcess(cmd, 0, json.dumps(p).encode(), b"")
            out = cmd[-1]
            if "-filter_complex" in cmd or ("-vf" in cmd and "1000:1500" in cmd[cmd.index("-vf") + 1]):
                blob = _make_jpeg(1000, 1500, pad=20 * 1024)
            elif "sidecar_" in os.path.basename(out):
                blob = _make_jpeg(1280, 720, pad=20 * 1024)
            else:
                blob = _make_jpeg(1920, 1080, pad=20 * 1024)
            _write_bytes(out, blob)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=html_doc), \
             patch.object(mw_metadata, "_fetch_mediathek_image_bytes_safe", return_value=(_make_jpeg(1920, 1080), ".jpg", 1920, 1080)), \
             patch.object(media.subprocess, "run", side_effect=_fake_proc):
            d3 = mw_metadata.resolve_doku_artwork_candidates(movie_id=movie_id, project="Three_Sources", provider="mediathek")
        self.assertEqual(d3["recommended_backdrop_count"], 2)
        self.assertEqual(len(d3["backdrops"]), 6)
        self.assertEqual(d3["backdrops"][0]["source"], "broadcaster_backdrop_16x9")
        self.assertEqual(d3["backdrops"][1]["source"], "video_scene")
        self.assertEqual(d3["backdrops"][-1]["source"], "local_cover_16x9")

        # 3) Deterministic concurrent cache-miss coalescing: two simultaneous calls compute once
        self._reset_stores()
        started, release = threading.Event(), threading.Event()
        fetch_count, probe_count = [0], [0]

        def _blocking_img(url, **kw):
            fetch_count[0] += 1
            started.set()
            release.wait(timeout=3.0)
            return (_make_jpeg(1920, 1080), ".jpg", 1920, 1080)

        def _counting_proc(cmd, **kw):
            if cmd[0] == "ffprobe":
                probe_count[0] += 1
            return _fake_proc(cmd, **kw)

        results = [None, None]
        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=html_doc), \
             patch.object(mw_metadata, "_fetch_mediathek_image_bytes_safe", side_effect=_blocking_img), \
             patch.object(media.subprocess, "run", side_effect=_counting_proc):
            def _worker(slot_idx):
                results[slot_idx] = mw_metadata.resolve_doku_artwork_candidates(movie_id=movie_id, project="Three_Sources", provider="mediathek")

            t1 = threading.Thread(target=_worker, args=(0,))
            t2 = threading.Thread(target=_worker, args=(1,))
            t1.start()
            self.assertTrue(started.wait(timeout=2.0))
            t2.start()
            deadline = time.monotonic() + 2.0
            while time.monotonic() < deadline:
                with mw_metadata._STAGED_ARTWORK_LOCK:
                    if any(v["waiters"] >= 2 for v in mw_metadata._DOKU_INFLIGHT_LOCKS.values()):
                        break
                time.sleep(0.01)
            release.set()
            t1.join(timeout=3.0)
            t2.join(timeout=3.0)

        self.assertEqual((fetch_count[0], probe_count[0]), (1, 1))
        self.assertEqual([b["staged_id"] for b in results[0]["backdrops"]], [b["staged_id"] for b in results[1]["backdrops"]])
        self.assertEqual(len(mw_metadata._DOKU_INFLIGHT_LOCKS), 0)

    def test_rueckkanal_stable_base_staged_ids_across_scene_offsets_and_ard_portrait_after_six_backdrops(self):
        inbox = os.path.join(self.tmp.name, "inbox_rescan_stable")
        proj = os.path.join(inbox, "Stable_Rescan")
        os.makedirs(proj)
        _write_bytes(os.path.join(proj, "film.mkv"), b"M" * 4096)
        _write_bytes(os.path.join(proj, "fanart.jpg"), _make_jpeg(1280, 720, pad=1024))
        utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": "", "nas_root": ""}

        # ARD page with 7 distinct 16:9 image-service URLs BEFORE an inline 2x3 portrait URL at index 8
        ard_url = "https://www.ardmediathek.de/video/doku/test/ard/Y3JpZDovL2FyZC5kZS90ZXN0"
        movie_id = mw_metadata._encode_mediathek_url_id(ard_url)
        ld_imgs = [f"https://api.ardmediathek.de/image-service/images/urn:ard:image:bg{i}?w=960" for i in range(7)]
        portrait_url = "https://api.ardmediathek.de/image-service/images/urn:ard:image:poster_2x3_main?w=600"
        html_doc = (
            f'<script type="application/ld+json">{json.dumps({"image": ld_imgs})}</script>'
            f'<img src="{portrait_url}">'
        )

        img_fetches, probe_calls, dual_prim_calls = [], [0], [0]

        def _fake_img_fetch(url, **kw):
            img_fetches.append(url)
            if "2x3" in url:
                return (_make_jpeg(900, 1350), ".jpg", 900, 1350)
            return (_make_jpeg(1920, 1080), ".jpg", 1920, 1080)

        def _fake_proc(cmd, **kw):
            if cmd[0] == "ffprobe":
                probe_calls[0] += 1
                p = {"format": {"duration": "2000.0"}, "streams": [{"index": 0, "codec_type": "video", "width": 1920, "height": 1080, "disposition": {"attached_pic": 0}}]}
                return subprocess.CompletedProcess(cmd, 0, json.dumps(p).encode(), b"")
            out = cmd[-1]
            bname = os.path.basename(out)
            if "dual_prim_" in bname:
                dual_prim_calls[0] += 1
            if "bc_" in bname and len(img_fetches) > 0 and "2x3" in img_fetches[-1]:
                blob = _make_jpeg(900, 1350, pad=20 * 1024)
            elif "-filter_complex" in cmd or ("-vf" in cmd and "1000:1500" in cmd[cmd.index("-vf") + 1]):
                blob = _make_jpeg(1000, 1500, pad=20 * 1024)
            elif "sidecar_" in bname:
                blob = _make_jpeg(1280, 720, pad=20 * 1024)
            else:
                blob = _make_jpeg(1920, 1080, pad=20 * 1024)
            _write_bytes(out, blob)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=html_doc) as m_html, \
             patch.object(mw_metadata, "_fetch_mediathek_image_bytes_safe", side_effect=_fake_img_fetch), \
             patch.object(media.subprocess, "run", side_effect=_fake_proc):
            r0 = mw_metadata.resolve_doku_artwork_candidates(movie_id=movie_id, project="Stable_Rescan", provider="mediathek", scene_offset=0)
            fetches_after_r0 = len(img_fetches)
            r1 = mw_metadata.resolve_doku_artwork_candidates(movie_id=movie_id, project="Stable_Rescan", provider="mediathek", scene_offset=1)

        # 1) ARD 2x3 portrait at position 8 was reached and staged (only 2 actual HTTP image fetches: 1 backdrop + 1 poster)
        self.assertEqual(fetches_after_r0, 2)
        self.assertEqual(r0["posters"][0]["source"], "broadcaster_poster_2x3")
        self.assertEqual(r0["posters"][1]["source"], "poster_card_broadcaster")
        self.assertEqual(r0["posters"][2]["source"], "poster_crop_broadcaster")

        # 2) Rotating scene_offset 0 -> 1 performs 0 extra HTTP fetches, 0 extra ffprobes, 0 extra broadcaster/cover dual-poster blurs,
        #    and preserves IDENTICAL staged_ids for all broadcaster & cover posters/backdrops while rotating scene staged_ids!
        self.assertEqual(m_html.call_count, 1)
        self.assertEqual(len(img_fetches), fetches_after_r0)
        self.assertEqual(probe_calls[0], 1)
        self.assertEqual(dual_prim_calls[0], 4)  # 2 sources (broadcaster + local cover) * (card + crop) computed once
        self.assertEqual([p["staged_id"] for p in r0["posters"][:5]], [p["staged_id"] for p in r1["posters"][:5]])
        self.assertEqual(r0["backdrops"][0]["staged_id"], r1["backdrops"][0]["staged_id"])
        self.assertEqual(r0["backdrops"][-1]["staged_id"], r1["backdrops"][-1]["staged_id"])
        r0_scenes = [b["staged_id"] for b in r0["backdrops"] if b["source"] == "video_scene"]
        r1_scenes = [b["staged_id"] for b in r1["backdrops"] if b["source"] == "video_scene"]
        self.assertTrue(len(r0_scenes) >= 4 and len(r1_scenes) >= 4)
        self.assertTrue(set(r0_scenes).isdisjoint(set(r1_scenes)))

    def test_108b_arte_500x750_dual_posters_carousel_filter_300x450_min_dims_and_ard_img_proxy_unwrap(self):
        # 1) Orientation-aware minimum dimensions: 300x450 (2:3 portrait) passes, 299x179 / 200x300 fail
        ext_p, wp, hp = mw_metadata._validate_image_bytes_for_reencode(_make_webp("VP8X", 300, 450))
        self.assertEqual((ext_p, wp, hp, mw_metadata._classify_artwork_dimensions(wp, hp)), (".webp", 300, 450, "poster_2x3"))
        for too_small in (_make_jpeg(170, 450), _make_jpeg(200, 310)):
            with self.assertRaises(ValueError):
                mw_metadata._validate_image_bytes_for_reencode(too_small)

        # 2) ARTE HTML with primary program UUID + related-videos carousel UUIDs + __SIZE__ template
        arte_html = (
            '<html><head>'
            '<meta property="og:image" content="https://api-cdn.arte.tv/img/v2/image/hvmhS8tQVMk2gBzdrAQxn9/1920x1080?type=TEXT&amp;watermark=true">'
            '<meta name="twitter:image" content="https://api-cdn.arte.tv/img/v2/image/hvmhS8tQVMk2gBzdrAQxn9/940x940?type=TEXT&amp;watermark=true">'
            '</head><body>'
            '<script>{"mainImage":{"url":"https://api-cdn.arte.tv/img/v2/image/hvmhS8tQVMk2gBzdrAQxn9/__SIZE__"}}</script>'
            '<img src="https://api-cdn.arte.tv/img/v2/image/FbyWHvDm4GUA7qaRnUA3LJ/620x350?type=TEXT">'
            '<img src="https://api-cdn.arte.tv/img/v2/image/eCT2YC3wXejH3yvv5QvKUC/480x270?type=TEXT">'
            '</body></html>'
        )
        extracted_arte = mw_metadata._extract_mediathek_image_urls_from_html(
            arte_html, "https://www.arte.tv/de/videos/078125-000-A/die-rueckkehr-der-biber/"
        )
        self.assertTrue(all("hvmhS8tQVMk2gBzdrAQxn9" in u for u in extracted_arte))
        self.assertTrue(all("__SIZE__" not in u for u in extracted_arte))

        # 3) ARD /img?imwidth=1280&url=<encoded api.ardmediathek.de> proxy unwrap -> w=1920 Full-HD
        ard_proxy = (
            "https://www.ardmediathek.de/img?imwidth=1280&url="
            "https%3A%2F%2Fapi.ardmediathek.de%2Fimage-service%2Fimages%2Furn%3Aard%3Aimage%3A22ae071d952ae05f"
            "%3Fw%3D%7Bwidth%7D%26ch%3Da85049815e338e42"
        )
        ard_evil_proxy = "https://www.ardmediathek.de/img?imwidth=1280&url=https%3A%2F%2Fevil.cloudfront.net%2Fx.jpg"
        ard_groups = mw_metadata._upgrade_broadcaster_image_urls([ard_proxy, ard_evil_proxy])
        self.assertEqual(ard_groups[0]["hint"], "backdrop")
        self.assertEqual(
            ard_groups[0]["urls"][0],
            "https://api.ardmediathek.de/image-service/images/urn:ard:image:22ae071d952ae05f?ch=a85049815e338e42&w=1920",
        )
        self.assertIn(ard_proxy, ard_groups[0]["urls"])
        self.assertTrue(all("evil.cloudfront.net" not in u for g in ard_groups for u in g["urls"]))

        # 4) End-to-end ARTE Option A: both official 500x750 posters (with title + clean without text) when distinct,
        #    while 940x1410 is not required; plus automatic deduplication when ?type=TEXT and clean bytes are identical!
        inbox = os.path.join(self.tmp.name, "inbox_biber")
        proj = os.path.join(inbox, "ARTE_Biber")
        os.makedirs(proj)
        _write_bytes(os.path.join(proj, "biber.mp4"), b"M" * 4096)
        utils._MOCK_SETTINGS = {"inbox_dir": inbox, "outbox_dir": "", "nas_root": ""}
        biber_id = mw_metadata._encode_mediathek_url_id("https://www.arte.tv/de/videos/078125-000-A/die-rueckkehr-der-biber/")

        poster_text_webp = _make_webp("VP8X", 500, 750) + b"TITLE_OVERLAY"
        poster_clean_webp = _make_webp("VP8X", 500, 750) + b"CLEAN_PORTRAIT"
        backdrop_clean_webp = _make_webp("VP8X", 1920, 1080) + b"CLEAN_16X9"
        requested_urls = []

        def _arte_live_like_fetch(url, **kw):
            requested_urls.append(url)
            if "940x1410" in url:
                raise urllib.error.HTTPError(url, 400, "Bad Request", {}, None)
            if url.endswith("/500x750?type=TEXT"):
                return (poster_text_webp, ".webp", 500, 750)
            if url.endswith("/500x750"):
                return (poster_clean_webp, ".webp", 500, 750)
            if url.endswith("/1920x1080"):
                return (backdrop_clean_webp, ".webp", 1920, 1080)
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)

        def _fake_proc_biber(cmd, **kw):
            if cmd[0] == "ffprobe":
                p = {"format": {"duration": "2580.0"}, "streams": [{"index": 0, "codec_type": "video", "width": 1280, "height": 720, "disposition": {"attached_pic": 0}}]}
                return subprocess.CompletedProcess(cmd, 0, json.dumps(p).encode(), b"")
            in_arg = cmd[cmd.index("-i") + 1] if "-i" in cmd else ""
            out = cmd[-1]
            if "-filter_complex" in cmd or ("-vf" in cmd and "1000:1500" in cmd[cmd.index("-vf") + 1]):
                blob = _make_jpeg(1000, 1500, pad=1024)
            elif os.path.exists(in_arg):
                raw_in = open(in_arg, "rb").read()
                if b"TITLE_OVERLAY" in raw_in:
                    blob = _make_jpeg(500, 750, pad=500)
                elif b"CLEAN_PORTRAIT" in raw_in:
                    blob = _make_jpeg(500, 750, pad=700)
                else:
                    blob = _make_jpeg(1920, 1080, pad=1200)
            else:
                blob = _make_jpeg(1280, 720, pad=20 * 1024)
            _write_bytes(out, blob)
            return subprocess.CompletedProcess(cmd, 0, b"", b"")

        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=arte_html), \
             patch.object(mw_metadata, "_fetch_mediathek_image_bytes_safe", side_effect=_arte_live_like_fetch), \
             patch.object(media.subprocess, "run", side_effect=_fake_proc_biber):
            res_biber = mw_metadata.resolve_doku_artwork_candidates(movie_id=biber_id, project="ARTE_Biber", provider="mediathek")

        self.assertEqual(
            [p["badge"] for p in res_biber["posters"][:4]],
            ["Sender · 2:3", "Sender · 2:3 (ohne Text)", "Poster-Karte · Sender", "Ausschnitt · Sender"],
        )
        self.assertEqual([p["source"] for p in res_biber["posters"][:2]], ["broadcaster_poster_2x3", "broadcaster_poster_2x3"])
        self.assertNotEqual(res_biber["posters"][0]["staged_id"], res_biber["posters"][1]["staged_id"])
        self.assertEqual(res_biber["backdrops"][0]["badge"], "Sender · 1920×1080")
        self.assertTrue(all("FbyWHvDm4GUA7qaRnUA3LJ" not in u and "eCT2YC3wXejH3yvv5QvKUC" not in u for u in requested_urls))

        # 5) Deduplication when ARTE returns byte-identical image for ?type=TEXT and clean 500x750
        self._reset_stores()
        with patch.object(mw_metadata, "_fetch_mediathek_artwork_page_safe", return_value=arte_html), \
             patch.object(
                 mw_metadata,
                 "_fetch_mediathek_image_bytes_safe",
                 side_effect=lambda u, **kw: (poster_clean_webp, ".webp", 500, 750) if "500x750" in u else (backdrop_clean_webp, ".webp", 1920, 1080),
             ), \
             patch.object(media.subprocess, "run", side_effect=_fake_proc_biber):
            res_dedup = mw_metadata.resolve_doku_artwork_candidates(movie_id=biber_id, project="ARTE_Biber", provider="mediathek")
        self.assertEqual(
            [p["badge"] for p in res_dedup["posters"][:3]],
            ["Sender · 2:3", "Poster-Karte · Sender", "Ausschnitt · Sender"],
        )


if __name__ == "__main__":
    unittest.main()
