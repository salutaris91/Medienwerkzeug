"""Unit & API tests for ROADMAP #114 Etappe E1 (E1-AK1..E1-AK6)."""

from __future__ import annotations

import json, os, tempfile, threading, unittest
from pathlib import Path
from unittest.mock import MagicMock, patch
from flask import Flask

from gui import mw_metadata as mw
from gui.api import system_api as sys_mod
from gui.api.project_api import project_api
from gui.api.search_api import search_api
from gui.api.system_api import system_api
from gui.core import collection_matcher as cm, collections as cs
from gui.core.auth_middleware import auth_before_request
from gui.core.emby_connector import EmbyConnector
from gui.core.nfo_mutation import patch_nfo_fields

C, MF, CID = "/api/collections", "/api/metadata/fetch", "collection_id"
T1, T2, T3, T4 = "tier1_tag_matches", "tier2_text_matches", "tier3_core_tags", "tier4_other_tags"
MT, TM, MD, EG, RC, SM = "match_tags", "match_terms", "media_types", "exclude_genres", "rules_configured", "Sonntagsmärchen"


class TestRoadmap114E1(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.data, self.inbox, self.outbox, self.nas = (f"{self.td.name}/{d}" for d in ("data", "inbox", "outbox", "nas"))
        for d in (self.data, self.inbox, self.outbox, self.nas): os.makedirs(d, exist_ok=True)
        cfg = {"onboarded": True, "password_hash": "", "inbox_dir": self.inbox, "outbox_dir": self.outbox, "nas_root": self.nas, "sync_categories": []}
        app = Flask(__name__); app.secret_key = "t"; app.before_request(auth_before_request)
        for bp in (system_api, search_api, project_api): app.register_blueprint(bp, url_prefix="/api")
        self.c = app.test_client()
        mods = ("gui.core.persistence", "gui.core.auth_middleware", "gui.core.helpers", "gui.core.collections", "gui.api.project_api", "gui.api.system_api")
        self._p = [patch(t, return_value=v) for t, v in (("gui.core.persistence.get_data_dir_path", self.data), ("gui.core.collections.get_data_dir_path", self.data), *((f"{m}.load_settings", cfg) for m in mods))]
        for p in self._p: p.start()
        sys_mod._suggest_items_rate_limit_hits.clear(); sys_mod._keyword_search_rate_limit_hits.clear()

    def tearDown(self):
        for p in reversed(self._p): p.stop()
        self.td.cleanup()

    def _w(self, p: str, txt: str) -> str:
        Path(p).parent.mkdir(parents=True, exist_ok=True); Path(p).write_text(txt, "utf-8"); return p

    def test_ak1_rules_store_and_emby_silence(self):
        eq = self.assertEqual
        r = self.c.post(C, json={"name": "Weihnachten", MT: ["Christmas", "high\u2011stakes   mission", "christmas"], TM: ["Weihnacht*", "weihnacht*"], MD: ["MOVIE", "doku"], EG: ["Horror", "horror"]})
        col = r.get_json()["collection"]
        eq((r.status_code, col[MT], col[TM], col[MD], col[EG], col[RC]), (201, ["Christmas", "high-stakes mission"], ["Weihnacht*"], ["movie", "doku"], ["Horror"], True))
        plain = cs.create_collection({"name": "Klassiker"})[0]
        u = cs.update_collection(plain["id"], {"add_match_tag": " train\u2013robbery ", "add_match_term": "Eisenbahn*"})
        eq((plain[RC], u["collection"][MT], u["collection"][TM], u["collection"][RC], u["emby_meta_changed"]), (False, ["train-robbery"], ["Eisenbahn*"], True, False))
        for fk in (MT, TM, MD, EG, RC, "add_match_tag", "add_match_term"):
            eq((self.c.post(C, json={"name": f"N-{fk}", fk: None}).status_code, self.c.put(f"{C}/{plain['id']}", json={fk: None}).status_code), (400, 400))
        for bad in ({MT: "x"}, {MT: ["a\x00b"]}, {MT: ["a\nb"]}, {MT: ["a" * 81]}, {MT: [f"t{i}" for i in range(61)]}, {TM: [1]}, {MD: ["ep"]}, {EG: [f"g{i}" for i in range(21)]}, {RC: "yes"}, {MT: [], RC: "yes"}, {"add_match_tag": "  "}):
            eq(self.c.put(f"{C}/{plain['id']}", json=bad).status_code, 400)
        eq((cs.get_collection(plain["id"])[MT], cs.get_collection(plain["id"])[TM]), (["train-robbery"], ["Eisenbahn*"]))
        sv = self.c.post(C, json={"name": "Silvester", MT: [], TM: [], RC: False}).get_json()["collection"]
        eq((sv[RC], self.c.put(f"{C}/{sv['id']}", json={MT: [], TM: [], RC: False}).get_json()["collection"][RC]), (True, True))
        m_sv = cm.evaluate_collection_matches(title="Silvester", plot="Silvester 2026", keywords=["new year's eve"], collections=[cs.get_collection(sv["id"])])
        eq((m_sv[T1], m_sv[T2]), ([], []))
        pf = Path(f"{self.data}/collections/{plain['id']}.json")
        pf.write_text(json.dumps(json.loads(pf.read_text("utf-8")) | {MT: None, TM: ["x\x00y"], MD: None, EG: 9, RC: "yes"}), "utf-8")
        ld = cs.get_collection(plain["id"])
        eq((ld["name"], ld[MT], ld[TM], ld[MD], ld[EG], ld[RC], self.c.get(C).status_code), ("Klassiker", [], [], [], [], False, 200))

        c2 = cs.create_collection({"name": "Zugfilme", MT: ["train"], EG: ["Horror"]})[0]
        cs.update_collection_sync_metadata(c2["id"], emby_id="e42", sync_state="synced")
        fc = MagicMock(api_key="k", url_info={"host": "127.0.0.1"})
        def _fake_req(m, ep_, *, params=None, json_body=None):
            if ep_ == "/emby/Items" and (params or {}).get("Ids") == "e42":
                return {"Items": [{"Id": "e42", "Name": "Zugfilme", "Type": "BoxSet"}]}
            if ep_ == "/emby/Users":
                return [{"Id": "u1", "Policy": {"IsAdministrator": True}}]
            if ep_ == "/emby/Users/u1/Items/e42":
                return {"Id": "e42", "Name": "Zugfilme", "Type": "BoxSet"}
            return {"Items": []}
        fc.request_json.side_effect = _fake_req
        conn = EmbyConnector("http://127.0.0.1:8096", "embykey12345", client=fc)
        eq(conn.reconcile_collection(c2["id"])["state"], "synced")
        eq((cs.get_collection(c2["id"])[MT], cs.get_collection(c2["id"])[RC]), (["train"], True))
        with patch("gui.core.emby_connector.reconcile_profile_best_effort") as ms:
            rr = self.c.put(f"{C}/{c2['id']}", json={"add_match_tag": "locomotive"}).get_json()
            eq((rr["emby_meta_changed"], rr["collection"]["sync_state"]), (False, "synced")); ms.assert_not_called()
            rm = self.c.put(f"{C}/{c2['id']}", json={"description": "Neu"}).get_json()
            eq((rm["emby_meta_changed"], rm["collection"]["sync_state"]), (True, "pending")); ms.assert_called_once()

    def test_ak2_metadata_keywords_and_no_nfo_tags(self):
        eq, urls = self.assertEqual, []
        def _run(fn, a, pay):
            urls.clear()
            with patch.object(mw, "make_tmdb_request", side_effect=lambda u: (urls.append(u), u)[1]), patch.object(mw, "fetch_json_with_retry", side_effect=lambda f, **kw: (f(), pay)[1]):
                return fn(*a)
        rm = _run(mw.fetch_movie_nfo_data, ("tmdb", "99001"), {"title": "T", "original_title": "Pickpocket", "original_language": "en", "overview": "D", "release_date": "2026-03-01", "genres": [], "release_dates": {"results": []}, "keywords": {"keywords": [{"name": "pickpocket"}, {"name": "new york city"}]}, "translations": {"translations": [{"iso_639_1": "en", "iso_3166_1": "US", "data": {"overview": "A pickpocket in New York City."}}]}})
        eq((len(urls), rm["keywords"], rm["title_en"], "release_dates,keywords,translations" in urls[0]), (1, ["pickpocket", "new york city"], "Pickpocket", True))
        rtv = _run(mw.fetch_show_nfo_data, ("tmdb_tv", "70523"), {"name": "Dark", "original_name": "Dark", "original_language": "de", "overview": "W", "first_air_date": "2017-12-01", "genres": [], "content_ratings": {"results": []}, "keywords": {"results": [{"name": "time travel"}]}, "translations": {"translations": [{"iso_639_1": "en", "data": {"overview": "Time travel."}}]}})
        eq((len(urls), rtv["keywords"], "content_ratings,keywords,translations" in urls[0]), (1, ["time travel"], True))
        tvdb_c = []
        with patch.object(mw, "get_tvdb_token", return_value="t"), patch.object(mw, "fetch_json_with_retry", side_effect=lambda f, **kw: (tvdb_c.append(f()), {"data": {"name": "Andor", "overview": "R", "originalLanguage": "eng", "firstAired": "2022-09-21", "translations": {}, "genres": [], "tags": [{"name": "space"}, "espionage"]}})[1]):
            eq((mw.fetch_show_nfo_data("tvdb", "393189")["keywords"], len(tvdb_c)), (["space", "espionage"], 1))
        with patch.object(mw, "fetch_json_with_retry", return_value={"title": "X", "keywords": None, "translations": {"translations": None}, "genres": None, "release_dates": None}):
            eq(mw.fetch_movie_nfo_data("tmdb", "1")["keywords"], [])
        eq(mw.fetch_movie_nfo_data("manual", '{"title":"M"}')["keywords"], [])
        mid = mw.register_mediathek_url_item("https://www.kika.de/s/sterntaler", {"title": "Die Sterntaler", "showcase_prefix": SM})
        eq(mw.fetch_movie_nfo_data("mediathek", mid)["showcase_prefix"], SM)
        with patch.object(mw, "fetch_movie_nfo_data", return_value={"title": "P", "year": "2026", "plot": "D", "fsk": "12", "genres": ["Drama"], "keywords": ["d-day"], "plot_en": "EN", "title_en": "P"}):
            ent = mw.fetch_movie_comparison_data([{"provider": "tmdb", "movie_id": "555"}])["providers"]["tmdb"]
        eq((set(ent["fields"].keys()), ent["keywords"], ent["plot_en"]), ({"title", "year", "plot", "fsk", "genres"}, ["d-day"], "EN"))
        mdir, sdir = f"{self.nas}/Filme/P", f"{self.nas}/Serien/Andor"
        os.makedirs(mdir, exist_ok=True); os.makedirs(sdir, exist_ok=True)
        with patch.object(mw, "fetch_json_with_retry", return_value={"title": "P", "overview": "D", "release_date": "2026-06-06", "genres": [], "keywords": {"keywords": [{"name": "d-day"}]}, "release_dates": {"results": []}, "credits": {"cast": [], "crew": []}}):
            mw.generate_movie_nfo("555", mdir, "P", provider="tmdb")
        self.assertTrue(patch_nfo_fields(f"{mdir}/P.nfo", {"title": "P", "collections": ["Historie"]}, create_backup=False)[0])
        mw.generate_tvshow_nfo("tvmaze", "99", sdir, nfo_overrides={"title": "Andor", "collections": ["Weltall"]})
        self.assertNotIn("<tag>", Path(f"{mdir}/P.nfo").read_text("utf-8") + Path(f"{sdir}/tvshow.nfo").read_text("utf-8"))

    def test_ak3_four_tier_matcher_fixtures_and_boundaries(self):
        eq, ev, mk = self.assertEqual, cm.evaluate_collection_matches, lambda **kw: cs.create_collection(kw)[0]["id"]
        id_tr, id_w2 = mk(name="Zugfilme", match_tags=["train", "runaway train"]), mk(name="WW2", match_tags=["meteorologist", "d-day"])
        rp = ev(title="Pickpocket", title_en="The Only Living Pickpocket in New York", plot="Taschendieb.", plot_en="An aging pickpocket in New York City.", keywords=["pickpocket", "new york city", "independent film"], media_type="movie")
        t3 = {e["tag"]: e["de_hint"] for e in rp[T3]}
        eq((t3.get("pickpocket"), "new york city" in t3, [e["tag"] for e in rp[T4]]), ("Taschendieb", True, ["independent film"]))
        stop15 = "train,runaway train,railway,locomotive,action hero,hostage,chase,explosion,heroism,bridge,independent film,duringcreditsstinger,suspense,panic,conductor".split(",")
        rs = ev(title="Stop! That! Train!", title_en="Stop! That! Train!", plot="Zug.", plot_en="A conductor aboard a locomotive heading for a bridge.", keywords=stop15, media_type="movie")
        eq((rs[T1][0][CID], len(rs[T1][0]["matched_values"]) + len(rs[T3]) + len(rs[T4])), (id_tr, 15))
        rpr = ev(title="Pressure", title_en="Pressure", plot="Wettervorhersage.", plot_en="A chief meteorologist faces a high-stakes mission.", keywords=["high\u2011stakes mission", "metereologist", "weather forecast"], media_type="movie")
        eq((rpr[T1][0][CID], "high-stakes mission" in [e["tag"] for e in rpr[T3]]), (id_w2, True))
        eq([e["tag"] for e in ev(title="Bad Day", plot_en="Chaos.", keywords=["duringcreditsstinger"])[T4]], ["duringcreditsstinger"])

        id_eis, id_zug, id_xm, id_mf = mk(name="Eis", match_terms=["eis"]), mk(name="Bahn", match_terms=["zug"]), mk(name="Fest", match_terms=["weihnacht*"]), mk(name="Unterwelt", match_terms=["mafia*"])
        id_dk, id_em, id_sl, id_rx = mk(name="Doku - Afrika", match_tags=["africa"], media_types=["doku"], exclude_genres=["Horror"]), mk(name="Weihnachten", match_tags=[], match_terms=[], rules_configured=True), mk(name=SM), mk(name="LitRx", match_terms=["(a+)+$"])
        eq(ev(title="Reise nach Eisenhower", plot="Umzug.", genres=["Horror"], media_type="movie")[T2], [])
        by = {m[CID]: m["matched_value"] for m in ev(title="X", plot="Am Weihnachtsabend plant die Mafiafamilie. Ein Zug im Eis.", media_type="movie")[T2]}
        eq((by.get(id_xm), by.get(id_mf), by.get(id_eis), by.get(id_zug), id_em in by), ("Weihnachtsabend", "Mafiafamilie", "Eis", "Zug", False))
        eq((ev(title="S", keywords=["africa"], media_type="movie")[T1], ev(title="S", keywords=["africa"], media_type="doku", genres=["Horror"])[T1]), ([], []))
        eq((ev(title="S", keywords=["africa"], media_type="doku", genres=["Doku"])[T1][0][CID], ev(title="Die Sterntaler", showcase_prefix=SM)[T1][0][CID]), (id_dk, id_sl))
        self.assertNotIn(id_rx, [m[CID] for m in ev(title="T", plot="a" * 50 + "!")[T2]])
        for i, (term, txt, want) in enumerate((("straße", "Die große STRASSE führt.", "STRASSE"), ("STRASSE", "Eine lange Straße im Wald.", "Straße"), ("straße*", "Die STRASSENBAHN fährt.", "STRASSENBAHN"))):
            eq(ev(title="X", plot=txt, collections=[{"id": f"u{i}", "name": f"U{i}", TM: [term], RC: True}])[T2][0]["matched_value"], want)
        r_cf = ev(title="X", plot="Die STRASSE ist leer.", keywords=["straße"], collections=[])
        eq(([e["tag"] for e in r_cf[T3]], r_cf[T4]), (["straße"], []))

    def test_ak4_catalog_and_lock_free_items(self):
        self.assertGreaterEqual(len(cm.THEME_CATALOG), 35)
        for nm in ("Weihnachten", "Silvester", "Märchen", SM, "Doku - Afrika", "Weltall", "Katastrophenfilme", "Zweiter Weltkrieg / Historie", "Zug / Eisenbahn", "Krimi / Mafia", "Natur & Tiere", "Zeitreise", "Wahre Begebenheiten", "Dystopie"):
            s = cm.suggest_rules_for_collection(nm); self.assertTrue(s["suggested_tags"] and s["suggested_terms"], nm)
        da = cm.suggest_rules_for_collection("Doku - Afrika")
        self.assertEqual((da["cleaned_name"], da["suggested_media_types"]), ("Afrika", ["doku"]))
        col = cs.create_collection({"name": "Favoriten"})[0]
        out = self._w(f"{self.td.name}/out.nfo", "<movie><tmdbid>8888</tmdbid></movie>")
        sym = f"{self.nas}/Filme/Link.nfo"; os.makedirs(os.path.dirname(sym), exist_ok=True); os.symlink(out, sym)
        big = self._w(f"{self.nas}/Filme/Big.nfo", f"<movie><tmdbid>9999</tmdbid><plot>{'x' * (2 * 1024 * 1024 + 50)}</plot></movie>")
        bad = self._w(f"{self.nas}/Filme/Bad.nfo", "<movie><tmdbid>abc</tmdbid></movie>")
        items = [{"nfo_path": p, "media_type": "movie"} for p in (out, sym, big, bad)] + [{"nfo_path": self._w(f"{self.nas}/Filme/I{i}.nfo", f"<{'tvshow' if i==2 else 'movie'}><tmdbid>{1000+i}</tmdbid></{'tvshow' if i==2 else 'movie'}>"), "media_type": "tvshow" if i == 2 else "movie"} for i in range(1, 18)]
        cs.update_collection_sync_metadata(col["id"], items=items)
        calls, free = [], []
        def fake_kw(tid, media_type="movie"):
            got = []
            t = threading.Thread(target=lambda: got.append((ok := cs._collections_lock.acquire(blocking=False)) and (cs._collections_lock.release() or True))); t.start(); t.join(timeout=2)
            free.append(bool(got and got[0])); calls.append((media_type, tid))
            if tid == "1003": raise RuntimeError("err ?api_key=TOPSECRET999")
            return ["space", f"tag-{tid}"]
        with patch.object(mw, "fetch_tmdb_item_keywords", side_effect=fake_kw):
            res = cm.suggest_rules_for_collection(collection_id=col["id"], include_items=True)
        self.assertTrue(free and all(free) and len(calls) <= 15 and ("tvshow", "1002") in calls and not ({("movie", "8888"), ("movie", "9999")} & set(calls)))
        self.assertEqual((res["item_tags"][0]["tag"], res["item_tags"][0]["count"]), ("space", res["inspected_items"]))
        self.assertTrue(any("api_key=***" in w for w in res["warnings"]) and not any("TOPSECRET999" in w for w in res["warnings"]))

    def test_ak5_showcase_prefix_and_kika(self):
        cs.create_collection({"name": "Meine Märchen"})
        sq, dp = "suggested_query", "detected_collection_prefix"
        exp = {f"{SM} - Die Sterntaler.mp4": ("Die Sterntaler", SM), "Meine Märchen - Aschenputtel.mp4": ("Aschenputtel", "Meine Märchen"), "Queen - Live Aid.mkv": ("Queen Live Aid", None), "Spider-Man.mkv": ("Spider Man", None), "Terra_X_Doku_Faszination_Tiefsee_2025.mp4": ("Terra X Faszination Tiefsee", None), "Blade Runner 2049.mkv": ("Blade Runner 2049", None), "Some Movie - 2026.mkv": ("Some Movie 2026", None), "Dark - S01E01.mkv": ("Dark", None), "Serie - Staffel 1": ("Serie", None), "Serie - Folge 2": ("Serie", None), "The Fast and the Furious - fun2001": ("The Fast and the Furious", None)}
        for p in exp: self._w(f"{self.inbox}/{p}/{'fun2001' if 'fun2001' in p else 'e1'}.mkv" if "." not in p else f"{self.inbox}/{p}", "v")
        with patch("gui.api.project_api.media.get_video_codec", return_value="hevc"):
            for p, e in exp.items():
                d = self.c.get(f"/api/scan-project?project={p}").get_json()
                self.assertEqual((d[sq], d[dp]), e, p)
            by = {s["project"]: s for s in self.c.get("/api/inbox/analyze?phase=structure&force=1").get_json()["suggestions"]}
            for p in (f"{SM} - Die Sterntaler.mp4", "The Fast and the Furious - fun2001", "Terra_X_Doku_Faszination_Tiefsee_2025.mp4"):
                self.assertEqual((by[p][sq], by[p][dp]), exp[p])
        with patch.object(mw, "_fetch_mediathek_html_safe", return_value=f'<meta property="og:title" content="{SM}: Die Sterntaler - Jetzt streamen!">'):
            m = mw.resolve_mediathek_url_metadata("https://www.kika.de/sonntagsmaerchen/die-sterntaler-100")
        self.assertEqual((m["title"], m["showcase_prefix"]), ("Die Sterntaler", SM))

    def test_ak6_rest_api_rate_limits_405_and_cross_site(self):
        eq, col = self.assertEqual, cs.create_collection({"name": "Weihnachten", MT: ["christmas"]})[0]
        leg = {"title": "Blade Runner", "year": "1982", "plot": "Replikanten.", "fsk": "16", "genres": ["Sci-Fi"]}
        with patch.object(mw, "fetch_movie_nfo_data", return_value=leg):
            eq(self.c.get(f"{MF}?media_type=movie&provider=tmdb&movie_id=78").get_json(), leg)
            self.assertIn("collection_suggestions", self.c.get(f"{MF}?media_type=movie&provider=tmdb&movie_id=78&include_suggestions=1").get_json())
        with patch.object(mw, "fetch_movie_nfo_data", return_value={"title": "K", "year": "1990", "plot": "X", "fsk": "12", "genres": ["Komödie"], "keywords": ["christmas"], "plot_en": "H.", "title_en": "H"}):
            ent = self.c.post(MF, json={"media_type": "movie", "providers": [{"provider": "tmdb", "movie_id": "771"}]}).get_json()["providers"]["tmdb"]
        eq((set(ent["fields"].keys()), ent["collection_suggestions"][T1][0][CID]), ({"title", "year", "plot", "fsk", "genres"}, col["id"]))
        eq(self.c.post(f"{C}/match", json={"title": "T", "keywords": ["christmas"]}).get_json()[T1][0][CID], col["id"])
        for i in range(11): eq(self.c.post(f"{C}/suggest-rules", json={"name": "Doku - Afrika", CID: col["id"], "include_items": True}).status_code, 200 if i < 10 else 429)
        with patch.object(mw, "TMDB_API_KEY", "k"), patch.object(mw, "fetch_json_with_retry", return_value={"results": [{"name": "winter wonderland"}]}):
            self.assertTrue({"christmas", "winter wonderland"} <= set(self.c.get(f"{C}/keywords/search?q=Weihnachten").get_json()["keywords"]))
            for i in range(30): eq(self.c.get(f"{C}/keywords/search?q=Zug").status_code, 200 if i < 29 else 429)
        for ep in (f"{C}/match", f"{C}/suggest-rules", f"{C}/keywords/search", f"{C}/{col['id']}"): eq(self.c.patch(ep, json={}).status_code, 405)
        for m, p, b in (("POST", C, {"name": "E"}), ("PUT", f"{C}/{col['id']}", {"add_match_tag": "e"}), ("POST", f"{C}/match", {"title": "E"}), ("POST", f"{C}/suggest-rules", {"name": "W"}), ("DELETE", f"{C}/{col['id']}", None)):
            for h in ({"Sec-Fetch-Site": "cross-site"}, {"Origin": "https://evil.example"}): eq(self.c.open(p, method=m, json=b, headers=h).status_code, 403)


if __name__ == "__main__":
    unittest.main()
