"""Unit & API tests for ROADMAP #119 Etappe E1 (E1-AK1..E1-AK3)."""

from __future__ import annotations

import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch
from flask import Flask

from gui import mw_metadata as mw
from gui.api import system_api as sys_mod
from gui.api.system_api import system_api
from gui.core import collection_matcher as cm, collections as cs
from gui.core.auth_middleware import auth_before_request

C = "/api/collections"


class TestRoadmap119E1(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.data, self.inbox, self.outbox, self.nas = (
            f"{self.td.name}/{d}" for d in ("data", "inbox", "outbox", "nas")
        )
        for d in (self.data, self.inbox, self.outbox, self.nas):
            os.makedirs(d, exist_ok=True)
        cfg = {
            "onboarded": True,
            "password_hash": "",
            "inbox_dir": self.inbox,
            "outbox_dir": self.outbox,
            "nas_root": self.nas,
            "sync_categories": [],
        }
        app = Flask(__name__)
        app.secret_key = "t119"
        app.before_request(auth_before_request)
        app.register_blueprint(system_api, url_prefix="/api")
        self.c = app.test_client()
        mods = (
            "gui.core.persistence",
            "gui.core.auth_middleware",
            "gui.core.helpers",
            "gui.core.collections",
            "gui.api.system_api",
        )
        self._p = [
            patch(t, return_value=v)
            for t, v in (
                ("gui.core.persistence.get_data_dir_path", self.data),
                ("gui.core.collections.get_data_dir_path", self.data),
                *((f"{m}.load_settings", cfg) for m in mods),
            )
        ]
        for p in self._p:
            p.start()
        sys_mod._suggest_items_rate_limit_hits.clear()
        sys_mod._keyword_search_rate_limit_hits.clear()
        sys_mod._keyword_preview_rate_limit_hits.clear()
        mw._clear_keyword_preview_cache()

    def tearDown(self):
        mw._clear_keyword_preview_cache()
        for p in reversed(self._p):
            p.stop()
        self.td.cleanup()

    def test_e1_ak1_catalog_split_disaster_movie_and_genre_folding(self):
        self.assertGreaterEqual(len(cm.THEME_CATALOG), 37)
        by_key = {th["key"]: th for th in cm.THEME_CATALOG}
        self.assertIn("disaster movie", by_key["disaster"]["tags"])
        self.assertEqual(
            by_key["dystopia"]["tags"],
            ("dystopia", "surveillance state", "totalitarianism", "police state"),
        )
        self.assertEqual(
            by_key["dystopia"]["terms"],
            ("dystop*", "überwachungsstaat*"),
        )
        self.assertEqual(
            by_key["apocalypse"]["tags"],
            ("apocalypse", "post-apocalyptic", "post-apocalyptic future", "end of the world", "doomsday"),
        )
        self.assertEqual(
            by_key["apocalypse"]["terms"],
            ("apokalyps*", "endzeit*", "weltuntergang*"),
        )

        expected_hints = {
            "disaster movie": "Katastrophenfilm",
            "apocalypse": "Apokalypse",
            "post-apocalyptic": "Postapokalypse",
            "post-apocalyptic future": "Postapokalyptische Zukunft",
            "end of the world": "Weltuntergang",
            "surveillance state": "Überwachungsstaat",
            "pandemic": "Pandemie",
            "campy": "Überzeichnet / Camp",
        }
        for tag, want in expected_hints.items():
            self.assertEqual(cm.TAG_DE_HINTS.get(tag), want, tag)
            self.assertEqual(cm.get_de_hint_for_tag(tag), want, tag)

        col_dys = cs.create_collection({"name": "Dystopie"})[0]
        col_apo = cs.create_collection({"name": "Apokalypse"})[0]
        col_dis = cs.create_collection({"name": "Katastrophenfilme"})[0]
        col_cfg = cs.create_collection(
            {"name": "Apokalypse Alt", "match_tags": ["dystopia", "apocalypse"], "rules_configured": True}
        )[0]

        mr = cm.evaluate_collection_matches(
            title="Minority Report",
            keywords=["dystopia", "surveillance state"],
            media_type="movie",
            collections=[col_dys, col_apo],
        )
        self.assertEqual([m["collection_id"] for m in mr["tier1_tag_matches"]], [col_dys["id"]])

        wwz = cm.evaluate_collection_matches(
            title="World War Z",
            keywords=["apocalypse", "zombie"],
            media_type="movie",
            collections=[col_dys, col_apo],
        )
        self.assertEqual([m["collection_id"] for m in wwz["tier1_tag_matches"]], [col_apo["id"]])

        mr_cfg = cm.evaluate_collection_matches(
            title="Minority Report",
            keywords=["dystopia"],
            collections=[col_cfg],
        )
        self.assertEqual([m["collection_id"] for m in mr_cfg["tier1_tag_matches"]], [col_cfg["id"]])

        dis_res = cm.evaluate_collection_matches(
            title="Stop! That! Train!",
            keywords=["disaster movie"],
            collections=[col_dis],
        )
        self.assertEqual([m["collection_id"] for m in dis_res["tier1_tag_matches"]], [col_dis["id"]])

        # Bidirectional hyphen/whitespace genre folding
        p_hyphen = {"id": "g1", "name": "Test1", "match_tags": ["space"], "exclude_genres": ["Science-Fiction"], "rules_configured": True}
        p_space = {"id": "g2", "name": "Test2", "match_tags": ["space"], "exclude_genres": ["Science Fiction"], "rules_configured": True}
        self.assertEqual(cm._fold_genre_key("Science\u2011Fiction"), "science fiction")
        self.assertEqual(cm._fold_genre_key("Science — Fiction"), "science fiction")
        self.assertEqual(
            cm.evaluate_collection_matches(title="X", keywords=["space"], genres=["Science Fiction"], collections=[p_hyphen])["tier1_tag_matches"],
            [],
        )
        self.assertEqual(
            cm.evaluate_collection_matches(title="X", keywords=["space"], genres=["Science-Fiction"], collections=[p_space])["tier1_tag_matches"],
            [],
        )
        self.assertFalse(cm._passes_guardrails(p_space, "movie", {"science-fiction"}))
        self.assertFalse(cm._passes_guardrails(p_hyphen, "movie", {"science\u2011fiction"}))

    def test_e1_ak2_suggest_rules_siblings_description_words_and_validation(self):
        with patch.object(mw, "fetch_json_with_retry", side_effect=AssertionError("no TMDb call allowed")), \
             patch.object(mw, "search_tmdb_keywords", side_effect=AssertionError("no TMDb call allowed")):
            # Sibling tags from selected_tags, canonical filtering
            r_sib = self.c.post(f"{C}/suggest-rules", json={"name": "", "selected_tags": ["parody"]})
            self.assertEqual(r_sib.status_code, 200)
            d_sib = r_sib.get_json()
            self.assertEqual(d_sib["suggested_tags"], ["spoof", "satire", "slapstick"])

            r_alias = cm.suggest_rules_for_collection(name="", selected_tags=["post apocalyptic"])
            self.assertIn("apocalypse", r_alias["suggested_tags"])
            self.assertNotIn("post-apocalyptic", r_alias["suggested_tags"])

            # Description matches theme locally but NEVER leaks media_types or cleaned_name
            r_desc = self.c.post(
                f"{C}/suggest-rules",
                json={
                    "name": "Sci-Fi Thriller",
                    "description": "Geheime Forschung im Labor und ein spannendes Weltall-Abenteuer.",
                },
            )
            self.assertEqual(r_desc.status_code, 200)
            d_desc = r_desc.get_json()
            self.assertEqual(d_desc["cleaned_name"], "Sci-Fi Thriller")
            self.assertEqual(d_desc["suggested_media_types"], [])
            self.assertIn("discovery", d_desc["matched_themes"])
            self.assertIn("space", d_desc["matched_themes"])
            self.assertIn("science", d_desc["suggested_tags"])

            # Name with prefix still sets suggested_media_types from name only
            d_doku = cm.suggest_rules_for_collection("Doku - Afrika", description="Weihnachten im Winter")
            self.assertEqual((d_doku["cleaned_name"], d_doku["suggested_media_types"]), ("Afrika", ["doku"]))
            self.assertEqual(d_doku["matched_themes"], ["christmas", "africa"])

            # Multi-word / separator names are NOT placed verbatim into suggested_terms; word terms extracted cleanly
            r_aw = self.c.post(
                f"{C}/suggest-rules",
                json={
                    "name": "Adrenalin & Wahnsinn",
                    "description": "Völlig überdrehte Filme für alle mit Tempo, Chaos, Explosion, Wahnsinn, Jagd, Nervenkitzel, Risiko, Extremsport, Bonus",
                },
            )
            self.assertEqual(r_aw.status_code, 200)
            d_aw = r_aw.get_json()
            self.assertNotIn("Adrenalin & Wahnsinn", d_aw["suggested_terms"])
            self.assertEqual(d_aw["suggested_word_terms"][:2], ["Adrenalin", "Wahnsinn"])
            self.assertLessEqual(len(d_aw["suggested_word_terms"]), 8)
            for stop in ("Völlig", "Filme", "alle", "mit"):
                self.assertNotIn(stop, d_aw["suggested_word_terms"])

            # Clean single-word name stays in suggested_terms
            d_xmas = cm.suggest_rules_for_collection("Weihnachten")
            self.assertEqual(d_xmas["suggested_terms"][0], "Weihnachten")

            # Tabs & newlines allowed in description; None allowed for optional fields
            self.assertEqual(
                self.c.post(f"{C}/suggest-rules", json={"name": "Test", "description": "Zeile 1\nZeile 2\tTab\r\n", "selected_tags": None}).status_code,
                200,
            )
            self.assertEqual(
                self.c.post(f"{C}/suggest-rules", json={"name": "Test", "description": None, "selected_tags": None}).status_code,
                200,
            )

            # Invalid payloads rejected with HTTP 400
            for bad in (
                {"name": "T", "description": 123},
                {"name": "T", "description": "a" * 2001},
                {"name": "T", "description": "bad\x00ctrl"},
                {"name": "T", "description": "bad\x07bell"},
                {"name": "T", "description": "bad\x7fdel"},
                {"name": "T", "selected_tags": "parody"},
                {"name": "T", "selected_tags": [42]},
                {"name": "T", "selected_tags": ["ok\nbad"]},
                {"name": "T", "selected_tags": ["ok\x00bad"]},
                {"name": "T", "selected_tags": ["x" * 81]},
                {"name": "T", "selected_tags": [f"tag-{i}" for i in range(61)]},
            ):
                self.assertEqual(self.c.post(f"{C}/suggest-rules", json=bad).status_code, 400, bad)

    def test_e1_ak3_secret_sanitizing_and_method_validation(self):
        raw = "fail ?api_key=V3SECRET123&x=1 Authorization: Bearer eyJhbGciOi.payload.sig_99, x-emby-token: EMBYSEC token=TOK1"
        cleaned = cm.sanitize_secret_text(raw)
        for secret in ("V3SECRET123", "eyJhbGciOi.payload.sig_99", "EMBYSEC", "TOK1"):
            self.assertNotIn(secret, cleaned)
        self.assertIn("api_key=***", cleaned)
        self.assertIn("Bearer ***", cleaned)
        self.assertIn("x-emby-token: ***", cleaned)
        self.assertIn("token=***", cleaned)

        # Regression: commas & semicolons inside api_key/x-emby-token/token values must still be masked completely,
        # while Bearer keeps its comma/semicolon delimiter boundary.
        self.assertEqual(cm.sanitize_secret_text("token=abc;def"), "token=***")
        self.assertEqual(cm.sanitize_secret_text("token=abc,def"), "token=***")
        self.assertEqual(cm.sanitize_secret_text("?api_key=a,b;c&lang=de"), "?api_key=***&lang=de")
        self.assertEqual(cm.sanitize_secret_text("x-emby-token: em,by;sec tail"), "x-emby-token: *** tail")
        self.assertEqual(cm.sanitize_secret_text("Authorization: Bearer eyJ.sig, next;ok"), "Authorization: Bearer ***, next;ok")

        for method in ("POST", "PUT", "PATCH", "DELETE"):
            resp = self.c.open(f"{C}/keywords/preview?tag=pandemic", method=method)
            self.assertEqual(resp.status_code, 405, method)

        # Validation & empty tags must NOT consume the 15/min rate limit
        for _ in range(18):
            self.assertEqual(self.c.get(f"{C}/keywords/preview?tag={'a' * 81}").status_code, 400)
            self.assertEqual(self.c.get(f"{C}/keywords/preview?tag=bad%00tag").status_code, 400)
            r_emp = self.c.get(f"{C}/keywords/preview?tag=%20%20")
            self.assertEqual(r_emp.status_code, 200)
            self.assertEqual(
                r_emp.get_json(),
                {"status": "success", "tag": "", "keyword_id": None, "found": False, "reason": "empty", "movies": []},
            )
        self.assertEqual(sys_mod._keyword_preview_rate_limit_hits, {})

    def test_e1_ak3_exact_match_discover_hygiene_cache_and_rate_limit(self):
        calls, lock_free = [], []

        def fake_fetch(req_fn, **kwargs):
            got = []
            t = threading.Thread(
                target=lambda: got.append(
                    (ok := mw._keyword_preview_cache_lock.acquire(blocking=False))
                    and (mw._keyword_preview_cache_lock.release() or True)
                )
            )
            t.start()
            t.join(timeout=2)
            lock_free.append(bool(got and got[0]))
            url = req_fn()
            calls.append(url)
            if "/search/keyword?" in url:
                if "query=pandem&" in url or url.endswith("query=pandem"):
                    return {"results": [{"id": 188, "name": "pandemic"}]}
                if url.endswith("query=train"):
                    return {"results": [{"id": 10, "name": "training"}, {"id": 20, "name": "train station"}]}
                if url.endswith("query=emptykw"):
                    return {"results": [{"id": 77, "name": "emptykw"}]}
                return {
                    "results": [
                        {"id": 12, "name": "pandemic movie"},
                        {"id": 999, "name": "Pandemic"},
                        {"id": 188, "name": "pandemic"},
                        {"id": True, "name": "pandemic"},
                    ]
                }
            if "with_keywords=77&" in url:
                return {"results": []}
            return {
                "results": [
                    {"id": 1, "title": "Contagion", "release_date": "2011-09-08"},
                    {"id": 2, "title": "", "original_title": "Songbird", "release_date": "2020-12-11"},
                    {"id": 3, "title": "Bad\x00Title", "release_date": "2021-01-01"},
                    {"id": 4, "title": "Pearl", "release_date": "invalid-date"},
                    *[{"id": 10 + i, "title": f"Film {i}", "release_date": f"202{i}-05-01"} for i in range(1, 9)],
                ]
            }

        with patch.object(mw, "TMDB_API_KEY", "a" * 32), \
             patch.object(mw, "make_tmdb_request", side_effect=lambda u: u), \
             patch.object(mw, "fetch_json_with_retry", side_effect=fake_fetch):
            # Substring trap: "pandem" must NOT match "pandemic"; "train" must NOT match "training"
            r_sub1 = self.c.get(f"{C}/keywords/preview?tag=pandem")
            self.assertEqual(
                (r_sub1.status_code, r_sub1.get_json()),
                (200, {"status": "success", "tag": "pandem", "keyword_id": None, "found": False, "reason": "no_exact_match", "movies": []}),
            )
            r_sub2 = self.c.get(f"{C}/keywords/preview?tag=train")
            self.assertEqual(r_sub2.get_json()["reason"], "no_exact_match")
            self.assertEqual(len(calls), 2)

            # Exact match picks min positive id (188, ignoring True and 999) + movie hygiene + default limit 6
            r_ok = self.c.get(f"{C}/keywords/preview?tag=Pandemic")
            self.assertEqual(r_ok.status_code, 200)
            d_ok = r_ok.get_json()
            self.assertEqual((d_ok["keyword_id"], d_ok["found"], d_ok["reason"]), (188, True, "ok"))
            self.assertEqual(len(d_ok["movies"]), 6)
            self.assertEqual(d_ok["movies"][0], {"id": 1, "title": "Contagion", "year": "2011"})
            self.assertEqual(d_ok["movies"][1], {"id": 2, "title": "Songbird", "year": "2020"})
            self.assertEqual(d_ok["movies"][2], {"id": 4, "title": "Pearl", "year": ""})
            self.assertTrue(any("/3/discover/movie?" in u and "with_keywords=188" in u and "language=de-DE" in u and "include_adult=false" in u for u in calls))
            self.assertTrue(lock_free and all(lock_free))

            # Cache hit: 0 additional TMDb calls, slices cached 8-movie list to requested limit (clamped 1..8)
            before = len(calls)
            r_hit3 = self.c.get(f"{C}/keywords/preview?tag=pandemic&limit=3")
            r_hit99 = self.c.get(f"{C}/keywords/preview?tag=pandemic&limit=99")
            r_hit0 = self.c.get(f"{C}/keywords/preview?tag=pandemic&limit=0")
            r_hitbad = self.c.get(f"{C}/keywords/preview?tag=pandemic&limit=abc")
            self.assertEqual(len(calls), before)
            self.assertEqual(
                (len(r_hit3.get_json()["movies"]), len(r_hit99.get_json()["movies"]), len(r_hit0.get_json()["movies"]), len(r_hitbad.get_json()["movies"])),
                (3, 8, 1, 6),
            )

            # Valid keyword with 0 discover movies -> reason="no_movies", found=False
            r_nomov = self.c.get(f"{C}/keywords/preview?tag=emptykw")
            self.assertEqual(
                r_nomov.get_json(),
                {"status": "success", "tag": "emptykw", "keyword_id": 77, "found": False, "reason": "no_movies", "movies": []},
            )

            # Rate limit: 15/min max (8 already made above + 7 more -> 15th succeeds, 16th -> 429)
            sys_mod._keyword_preview_rate_limit_hits.clear()
            for i in range(16):
                st = self.c.get(f"{C}/keywords/preview?tag=pandemic&limit=2").status_code
                self.assertEqual(st, 200 if i < 15 else 429, f"request #{i + 1}")

            # TTL expiry triggers fresh TMDb lookup; LRU cap stays <= 128
            before_exp = len(calls)
            with patch.object(mw.time, "monotonic", return_value=mw.time.monotonic() + mw.KEYWORD_PREVIEW_CACHE_TTL_S + 5.0):
                res_exp = mw.fetch_tmdb_keyword_preview_movies("pandemic", limit=2)
            self.assertEqual(len(res_exp["movies"]), 2)
            self.assertGreater(len(calls), before_exp)

        mw._clear_keyword_preview_cache()
        for i in range(mw.KEYWORD_PREVIEW_CACHE_MAX + 10):
            mw._keyword_preview_cache_put(f"kw-{i}", {"tag": f"kw-{i}", "keyword_id": i + 1, "found": False, "reason": "no_movies", "movies": []})
        self.assertEqual(len(mw._keyword_preview_cache), mw.KEYWORD_PREVIEW_CACHE_MAX)

    def test_e1_ak3_error_503_no_cache_and_log_sanitizing(self):
        # Missing TMDB_API_KEY -> 503 with constant body, nothing cached
        with patch.object(mw, "TMDB_API_KEY", ""), patch.object(sys_mod, "log_message") as mlog:
            r_miss = self.c.get(f"{C}/keywords/preview?tag=pandemic")
        self.assertEqual(r_miss.status_code, 503)
        self.assertEqual(r_miss.get_json(), {"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."})
        self.assertEqual(len(mw._keyword_preview_cache), 0)
        self.assertTrue(mlog.called)

        # Upstream error containing v3 api_key and v4 Bearer token -> sanitized in logs, constant 503 body, not cached
        boom = RuntimeError("HTTP 500 for ?api_key=TOPSECRET_V3 with Authorization: Bearer eyJ_SECRET_V4.payload.sig")
        with patch.object(mw, "TMDB_API_KEY", "a" * 32), \
             patch.object(mw, "fetch_json_with_retry", side_effect=boom), \
             patch.object(sys_mod, "log_message") as mlog:
            r_err = self.c.get(f"{C}/keywords/preview?tag=pandemic")
        self.assertEqual(r_err.status_code, 503)
        self.assertEqual(r_err.get_json(), {"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."})
        self.assertEqual(len(mw._keyword_preview_cache), 0)
        logged = " ".join(str(a[0]) for a, _ in mlog.call_args_list)
        self.assertNotIn("TOPSECRET_V3", logged)
        self.assertNotIn("eyJ_SECRET_V4", logged)
        self.assertIn("api_key=***", logged)
        self.assertIn("Bearer ***", logged)

        # Malformed upstream responses (missing/non-list 'results') on BOTH lookup and discover stages -> 503, not cached
        for bad_payload in ({}, {"results": None}, {"results": {}}, []):
            sys_mod._keyword_preview_rate_limit_hits.clear()
            mw._clear_keyword_preview_cache()
            with patch.object(mw, "TMDB_API_KEY", "a" * 32), \
                 patch.object(mw, "fetch_json_with_retry", return_value=bad_payload), \
                 patch.object(sys_mod, "log_message"):
                r_bad_search = self.c.get(f"{C}/keywords/preview?tag=pandemic")
            self.assertEqual(r_bad_search.status_code, 503, f"search stage: {bad_payload!r}")
            self.assertEqual(r_bad_search.get_json(), {"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."})
            self.assertEqual(len(mw._keyword_preview_cache), 0)

            sys_mod._keyword_preview_rate_limit_hits.clear()
            mw._clear_keyword_preview_cache()
            seq = iter([{"results": [{"id": 188957, "name": "pandemic"}]}, bad_payload])
            with patch.object(mw, "TMDB_API_KEY", "a" * 32), \
                 patch.object(mw, "fetch_json_with_retry", side_effect=lambda *_a, **_kw: next(seq)), \
                 patch.object(sys_mod, "log_message"):
                r_bad_disc = self.c.get(f"{C}/keywords/preview?tag=pandemic")
            self.assertEqual(r_bad_disc.status_code, 503, f"discover stage: {bad_payload!r}")
            self.assertEqual(r_bad_disc.get_json(), {"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."})
            self.assertEqual(len(mw._keyword_preview_cache), 0)

        # Real make_tmdb_request + fetch_json_with_retry/_open_with_retry path with simulated transport errors
        # for both v3 (api_key in URL) and v4 (Authorization: Bearer header) must sanitize retry & route logs
        v3_key = "deadbeef" * 4
        v4_jwt = "eyJhbGciOiJIUzI1NiJ9." + ("a" * 40) + ".sig99"
        for key, expected_marker in ((v3_key, "api_key=***"), (v4_jwt, "Bearer ***")):
            sys_mod._keyword_preview_rate_limit_hits.clear()
            mw._clear_keyword_preview_cache()
            mw_logs, api_logs = [], []

            def fake_urlopen(req, timeout=None):
                auth_hdr = req.get_header("Authorization") or ""
                raise urllib.error.URLError(f"connect failed for {req.full_url} Authorization: {auth_hdr}")

            with patch.object(mw, "TMDB_API_KEY", key), \
                 patch.object(urllib.request, "urlopen", side_effect=fake_urlopen), \
                 patch.object(mw.time, "sleep", lambda _s: None), \
                 patch.object(mw, "log_message", mw_logs.append), \
                 patch.object(sys_mod, "log_message", api_logs.append):
                r_retry = self.c.get(f"{C}/keywords/preview?tag=pandemic")
            self.assertEqual(r_retry.status_code, 503)
            self.assertEqual(r_retry.get_json(), {"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."})
            self.assertEqual(len(mw._keyword_preview_cache), 0)
            self.assertEqual(len(mw_logs), 3)
            self.assertEqual(len(api_logs), 1)
            for line in mw_logs + api_logs:
                self.assertNotIn(key, line)
                self.assertIn(expected_marker, line)

    def test_martial_arts_theme_and_ring_bridge(self):
        self.assertGreaterEqual(len(cm.THEME_CATALOG), 38)
        by_key = {th["key"]: th for th in cm.THEME_CATALOG}
        self.assertIn("martial_arts", by_key)

        for col_name in ("Kampfkunst & Kampfsport", "Kampfkunst", "Martial Arts", "Martial-Arts"):
            sug = cm.suggest_rules_for_collection(col_name)
            self.assertIn("martial_arts", sug["matched_themes"], col_name)
            for expected_tag in ("martial arts", "kung fu", "karate", "samurai", "mixed martial arts", "boxing"):
                self.assertIn(expected_tag, sug["suggested_tags"], (col_name, expected_tag))
            self.assertNotIn("robot", sug["suggested_tags"], col_name)

        for raw_tag, expected_de in (
            ("martial arts", "Kampfkunst"),
            ("martial-arts", "Kampfkunst"),
            ("kung-fu", "Kung-Fu"),
            ("mma", "MMA / Kampfsport"),
            ("swordplay", "Schwertkampf"),
            ("boxing", "Boxen"),
        ):
            self.assertEqual(cm.get_de_hint_for_tag(raw_tag), expected_de, raw_tag)

        col_ma = cs.create_collection({"name": "Kampfkunst & Kampfsport"})[0]
        col_sports = cs.create_collection({"name": "Sportfilme"})[0]

        # Classic martial arts matches Kampfkunst & Kampfsport, not Sportfilme
        m_ip = cm.evaluate_collection_matches(
            title="Ip Man",
            keywords=["martial-arts", "kung-fu"],
            media_type="movie",
            collections=[col_ma, col_sports],
        )
        self.assertEqual([m["collection_id"] for m in m_ip["tier1_tag_matches"]], [col_ma["id"]])

        # Real Steel (boxing + robot) matches Kampfkunst & Kampfsport via boxing (and Sportfilme),
        # whereas pure robot sci-fi (Terminator) does NOT match Kampfkunst & Kampfsport
        m_rs = cm.evaluate_collection_matches(
            title="Real Steel",
            keywords=["boxing", "robot", "future"],
            media_type="movie",
            collections=[col_ma],
        )
        self.assertEqual([m["collection_id"] for m in m_rs["tier1_tag_matches"]], [col_ma["id"]])
        self.assertEqual(m_rs["tier1_tag_matches"][0]["matched_value"], "boxing")

        m_term = cm.evaluate_collection_matches(
            title="Terminator 2",
            keywords=["robot", "cyborg", "artificial intelligence"],
            media_type="movie",
            collections=[col_ma],
        )
        self.assertEqual((m_term["tier1_tag_matches"], m_term["tier2_text_matches"]), ([], []))


if __name__ == "__main__":
    unittest.main()
