import gzip
import json
import unittest
import urllib.request
from unittest.mock import MagicMock, patch

import gui.mw_metadata as mw_metadata


class _FakeHTTPResponse:
    def __init__(self, payload: bytes, headers=None):
        self._payload = payload
        self.headers = headers

    def read(self, n=-1):
        if n is None or n < 0:
            return self._payload
        return self._payload[:n]

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class TestTmdbGzipResponse(unittest.TestCase):
    def setUp(self):
        self.original_key = mw_metadata.TMDB_API_KEY

    def tearDown(self):
        mw_metadata.TMDB_API_KEY = self.original_key

    def test_make_tmdb_request_sets_gzip_accept_encoding_by_default(self):
        for key in ("a" * 32, "eyJ.fake.payload.signature" + "a" * 50):
            mw_metadata.TMDB_API_KEY = key
            req = mw_metadata.make_tmdb_request("https://api.themoviedb.org/3/movie/57158?language=de-DE")
            self.assertEqual(req.get_header("Accept-encoding"), "gzip")
            self.assertEqual(req.get_header("User-agent"), "Mozilla/5.0")

    def test_make_tmdb_request_respects_caller_accept_encoding(self):
        mw_metadata.TMDB_API_KEY = "a" * 32
        req = mw_metadata.make_tmdb_request(
            "https://api.themoviedb.org/3/movie/57158",
            headers={"accept-encoding": "identity", "user-agent": "CustomUA"},
        )
        self.assertEqual(req.get_header("Accept-encoding"), "identity")
        self.assertEqual(req.get_header("User-agent"), "CustomUA")

    def test_fetch_json_with_retry_decompresses_gzip_and_x_gzip(self):
        expected = {"id": 57158, "title": "Der Hobbit - Smaugs Einöde"}
        compressed = gzip.compress(json.dumps(expected).encode("utf-8"))
        for enc_header in ({"Content-Encoding": "gzip"}, {"content-encoding": "x-gzip"}):
            with patch("urllib.request.urlopen", return_value=_FakeHTTPResponse(compressed, headers=enc_header)):
                result = mw_metadata.fetch_json_with_retry(
                    lambda: urllib.request.Request("https://api.themoviedb.org/3/movie/57158"),
                    attempts=1,
                    context="test-gzip",
                )
            self.assertEqual(result, expected)

    def test_open_with_retry_enforces_max_bytes_after_gzip_decompression(self):
        # 20 KiB of zeros compresses to < 100 bytes but exceeds max_bytes=1024 after decompression.
        compressed_bomb = gzip.compress(b"A" * 20480)
        self.assertLess(len(compressed_bomb), 1024)
        with patch("urllib.request.urlopen", return_value=_FakeHTTPResponse(compressed_bomb, headers={"Content-Encoding": "gzip"})):
            with self.assertRaises(ValueError) as ctx:
                mw_metadata._open_with_retry(
                    lambda: urllib.request.Request("https://api.themoviedb.org/3/movie/57158"),
                    attempts=1,
                    max_bytes=1024,
                    context="test-zip-bomb",
                )
        self.assertIn("Entpackte Antwort überschreitet Größenlimit", str(ctx.exception))

    def test_open_with_retry_retries_truncated_gzip_stream(self):
        expected = {"title": "OK nach Retry"}
        valid_gz = gzip.compress(json.dumps(expected).encode("utf-8"))
        truncated_gz = valid_gz[:-6]
        responses = [
            _FakeHTTPResponse(truncated_gz, headers={"Content-Encoding": "gzip"}),
            _FakeHTTPResponse(valid_gz, headers={"Content-Encoding": "gzip"}),
        ]
        with patch("urllib.request.urlopen", side_effect=responses) as mock_open, \
             patch.object(mw_metadata.time, "sleep"):
            result = mw_metadata.fetch_json_with_retry(
                lambda: urllib.request.Request("https://api.themoviedb.org/3/movie/57158"),
                attempts=2,
                context="test-truncated-gzip",
            )
        self.assertEqual(result, expected)
        self.assertEqual(mock_open.call_count, 2)

    def test_open_with_retry_keeps_plain_and_magicmock_responses_compatible(self):
        plain = b'{"ok": true}'
        for resp in (_FakeHTTPResponse(plain, headers=None), _FakeHTTPResponse(plain, headers={})):
            with patch("urllib.request.urlopen", return_value=resp):
                out = mw_metadata._open_with_retry(
                    lambda: urllib.request.Request("https://api.themoviedb.org/3/movie/1"),
                    attempts=1,
                    max_bytes=1024,
                )
            self.assertEqual(out, plain)

        mock_resp = MagicMock()
        mock_resp.__enter__.return_value = mock_resp
        mock_resp.__exit__.return_value = False
        mock_resp.read.return_value = plain
        with patch("urllib.request.urlopen", return_value=mock_resp):
            out = mw_metadata._open_with_retry(
                lambda: urllib.request.Request("https://api.themoviedb.org/3/movie/1"),
                attempts=1,
                max_bytes=1024,
            )
        self.assertEqual(out, plain)


if __name__ == "__main__":
    unittest.main()
