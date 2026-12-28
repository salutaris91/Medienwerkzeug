"""Tests for ROADMAP #127 E2: Genres, offset paging, strict emby_ids, confinement & profile_gap."""
from __future__ import annotations
import os, tempfile, unittest
from unittest.mock import patch
import gui.api.nas_api as nas_api, gui.core.emby_client as ec, gui.core.emby_connector as ek
import gui.core.nfo_mutation as nm, gui.core.persistence as ps, gui.core.tags_batch as tb

def _wb(p, b):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f: f.write(b)
    return p
def _rb(p):
    with open(p, "rb") as f: return f.read()
def _em(i, t, n, p, r="", tg=(), g=None):
    return {"Id": i, "Type": t, "Name": n, "Path": p, "OfficialRating": r, "TagItems": [{"Name": x} for x in tg], **({} if g is None else {"Genres": list(g)})}

class TestRoadmap127E2(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(); d = os.path.realpath(self.td.name)
        env = {"MW_SETTINGS_FILE": f"{d}/s.json", "MW_JOBS_STATE_FILE": f"{d}/j.json", "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d, "MW_ACTION_LOG_FILE": f"{d}/l.jsonl", "FLASK_SECRET_KEY": "e2"}
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}; os.environ.update(env); os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.nas, self.f, self.k, self.s, self.o = f"{d}/nas", f"{d}/nas/F", f"{d}/nas/F/K", f"{d}/nas/S", f"{d}/out2"
        for p in (f"{d}/in", f"{d}/out", self.f, self.k, self.s, self.o): os.makedirs(p, exist_ok=True)
        cat = lambda i, n, s, t="movie": {"id": i, "name": n, "nas_sub": s, "type": t, "targets": {"nas": s}}
        ps.save_settings({"inbox_dir": f"{d}/in", "outbox_dir": f"{d}/out", "nas_root": self.nas, "media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096", "onboarded": True, "password_hash": "", "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}], "sync_categories": [cat("cf", "Filme", "/F"), cat("ck", "Kinder", "/F/K"), cat("cs", "Serien", "/S", "series")], "tag_profiles": [{"id": "leon", "name": "Leon", "tag": "kind-leon", "max_fsk": 6}, {"id": "gast", "name": "Gast", "tag": "gast-ok", "max_fsk": None}], "quick_tags": []})
        ps.save_env_keys({"EMBY_API_KEY": "secret-e2-token"})
        from gui.main import app; self.client = app.test_client()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig.items(): os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None; self._rl(); self.td.cleanup()

    def _rl(self):
        with nas_api._tags_batch_rate_limit_lock: nas_api._tags_batch_preview_hits.clear(); nas_api._tags_batch_apply_hits.clear()
    def _p(self, ep, pl): self._rl(); return self.client.post(f"/api/nas/tags-batch/{ep}", json=pl)

    def test_e2_ak1_and_ak2(self):
        self.assertEqual(ek._EMBY_TAG_ITEM_FIELDS, "Path,ProviderIds,ProductionYear,Tags,TagItems,OfficialRating,Genres")
        _wb(f"{self.f}/1/movie.nfo", b"<movie><title>Alpha</title><mpaa>FSK 12</mpaa><genre>Action</genre></movie>")
        _wb(f"{self.f}/2/movie.nfo", b"<movie><title>Beta</title><genre>Kom\xc3\xb6die</genre><genre>kom\xc3\xb6die</genre></movie>")
        sym = f"{self.f}/sym"; os.symlink(self.o, sym)
        _wb(f"{self.s}/Show/tvshow.nfo", b"<tvshow><title>Show</title><mpaa>FSK 6</mpaa><genre>Animation</genre><genre>Familie</genre></tvshow>")
        lib = [_em("e1", "Movie", "Alpha", f"{self.f}/1/1.mkv", "DE-12", [], ["Animation", "animation", "Familie\n"]), _em("e2", "Movie", "Beta", f"{self.f}/2/2.mkv"), _em("es", "Movie", "Sym", f"{sym}/x.mkv", "DE-0"), _em("eo", "Movie", "Out", f"{self.o}/x.mkv", "DE-0"), _em("e3", "Movie", "Gamma", f"{self.f}/3/3.mkv", "DE-0", [], ["Drama"]), _em("e4", "Movie", "Delta", f"{self.f}/4/4.mkv", "DE-0", [], ["Sci-Fi"]), _em("e5", "Movie", "Epsilon", f"{self.f}/5/5.mkv", "DE-0", [], ["Abenteuer"]), _em("s1", "Series", "Show", f"{self.s}/Show")]
        base = {"scope": "category", "category_id": "cf", "tags": ["kind-leon"]}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            d = self._p("preview", base).get_json(); bt = {i["title"]: i for i in d["items"]}
            self.assertEqual(("Sym" in bt, "Out" in bt, bt["Alpha"]["genres"], bt["Beta"]["genres"], bt["Alpha"]["above_profile_fsk"], d["summary"]["prebooked"], d["summary"]["missing_fsk"], d["summary"]["offset"], d["summary"]["has_more"], d["summary"]["available_genres"]), (False, False, ["Animation", "Familie"], ["Komödie"], True, 0, 1, 0, False, ["Abenteuer", "Animation", "Drama", "Familie", "Komödie", "Sci-Fi"]))
            with patch.object(tb, "_scan_nfos", return_value=[]): sh = self._p("preview", {"scope": "category", "category_id": "cs", "tags": ["kind-leon"]}).get_json()["items"][0]
            self.assertEqual((sh["fsk"], sh["genres"], sh["prebooked"], any("FSK aus lokaler tvshow.nfo gelesen — in Emby ggf. prüfen" in h for h in sh["hints"])), (6, ["Animation", "Familie"], False, True))
            for o in (-1, True, False, "0", 1.5, {}): self.assertEqual(self._p("preview", {**base, "offset": o}).status_code, 400)
            with patch.object(tb, "MAX_BATCH_ITEMS", 2): p0, p2, p4 = [self._p("preview", {**base, "offset": o}).get_json() for o in (0, 2, 4)]
            self.assertEqual(([i["title"] for i in p0["items"]], p0["summary"]["has_more"], "Zeige 1–2 von 5" in p0["limit_warning"], [i["title"] for i in p2["items"]], "Zeige 3–4 von 5" in p2["limit_warning"], [i["title"] for i in p4["items"]], p4["summary"]["has_more"], "Zeige 5–5 von 5" in p4["limit_warning"]), (["Alpha", "Beta"], True, True, ["Delta", "Epsilon"], True, ["Gamma"], False, True))
            for ids in ([], [""], [" "], [123], [{}], "e1", ["e1", "e2", "e3"]):
                with patch.object(tb, "MAX_BATCH_ITEMS", 2): self.assertEqual(self._p("apply", {**base, "emby_ids": ids}).status_code, 400)
            wr = []
            with patch.object(tb, "MAX_BATCH_ITEMS", 2), patch.object(ek.EmbyConnector, "add_item_tags", side_effect=lambda eid, t: (wr.append(eid), {"ok": True, "verified": True, "emby_id": eid, "added": t, "missing": [], "tags": t})[1]):
                ra = self._p("apply", {**base, "emby_ids": ["e3", "e3", "e5"]}).get_json()
            self.assertEqual((ra["ok"], ra["summary"]["applied"], wr), (True, 2, ["e5", "e3"]))

        gp = lambda **k: {"scope": "profile_gap", **k}
        for bad in (gp(), gp(profile_id="x"), gp(profile_id="gast"), gp(profile_id="leon", tags=["fremd"]), gp(profile_id="leon", tags=["kind-leon", "x"]), gp(profile_id="leon", tags=[]), gp(profile_id="leon", profile_ids=["gast"]), gp(profile_id="leon", profile_ids=["leon", "gast"]), gp(profile_id="leon", path=self.f)):
            self.assertEqual(self._p("preview", bad).status_code, 400)
        sym2 = f"{self.nas}/SymC"; os.symlink(self.o, sym2)
        cfg = ps.load_settings(); cfg["sync_categories"].append({"id": "csym", "name": "Sym", "nas_sub": "/SymC", "type": "movie", "targets": {"nas": "/SymC"}}); ps.save_settings(cfg)
        self.assertEqual(self._p("preview", gp(profile_id="leon", category_id="csym")).status_code, 403)
        mp = _wb(f"{self.k}/P/movie.nfo", b"<movie><title>Pad</title><mpaa>FSK 0</mpaa><genre>Fam</genre><tag>km</tag></movie>")
        for r, b in (("A", b"<movie><title>A12</title><mpaa>FSK 12</mpaa></movie>"), ("N", b"<movie><title>Unr</title></movie>"), ("D", b"<movie><title>Done</title><mpaa>FSK 0</mpaa></movie>"), ("L", b"<movie><title>Loc</title><mpaa>FSK 0</mpaa></movie>")): _wb(f"{self.f}/{r}/movie.nfo", b)
        td = f"{self.s}/Bluey"
        tn, sn, en = _wb(f"{td}/tvshow.nfo", b"<tvshow><title>Bluey</title><mpaa>FSK 6</mpaa><genre>Ani</genre><tag>ks</tag></tvshow>"), _wb(f"{td}/S1/season.nfo", b"<season/>"), _wb(f"{td}/S1/E1.nfo", b"<episodedetails/>")
        mo, so, eo = _rb(mp), _rb(sn), _rb(en)
        l2 = [_em("mp", "Movie", "Pad", f"{self.k}/P/P.mkv", "DE-0", ["km"], ["Fam"]), _em("m12", "Movie", "A12", f"{self.f}/A/A.mkv", "DE-12"), _em("mn", "Movie", "Unr", f"{self.f}/N/N.mkv"), _em("md", "Movie", "Done", f"{self.f}/D/D.mkv", "DE-0", ["kind-leon"]), _em("mk", "Movie", "EK", f"{self.f}/E/E.mkv", "DE-6", [], ["Ani"]), _em("ms", "Movie", "SB", f"{sym2}/x.mkv", "DE-0"), _em("sb", "Series", "Bluey", td, "", ["ks"])]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=l2):
            with patch.object(tb, "MAX_BATCH_ITEMS", 2): g0, g2 = [self._p("preview", gp(profile_id="leon", offset=o)).get_json() for o in (0, 2)]
            self.assertEqual((g0["ok"], g0["target_tags"], g0["summary"]["total_found"], g0["summary"]["has_more"], g0["summary"]["gap_excluded_missing_fsk"], g0["summary"]["gap_excluded_above_fsk"], g0["summary"]["gap_already_tagged"], [i["title"] for i in g0["items"] + g2["items"]]), (True, ["kind-leon"], 3, True, 1, 1, 1, ["Bluey", "EK", "Pad"]))
            self.assertTrue(any("FSK aus lokaler tvshow.nfo gelesen — in Emby ggf. prüfen" in h for h in g0["items"][0]["hints"]))
            self.assertEqual([i["title"] for i in self._p("preview", gp(profile_id="leon", category_id="cs")).get_json()["items"]], ["Bluey"])
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", side_effect=ec.EmbyConnectionError("down token=secret-e2-token")): roff = self._p("preview", gp(profile_id="leon"))
        doff = roff.get_json(); self.assertNotIn("secret-e2-token", roff.get_data(as_text=True))
        self.assertEqual((doff["items"], doff["emby_available"], bool(doff["emby_error"])), ([], False, True))
        st, calls = {"mp": ["km"], "sb": ["ks"], "m12": []}, []
        def req(m, ep, **kw):
            calls.append((m, ep))
            if ep == "/emby/Users": return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            if ep == "/emby/Items": return {"Items": l2}
            if m == "POST" and ep.endswith("/Tags/Add"):
                eid = ep.split("/")[3]
                for it in (kw.get("json_body") or {}).get("Tags", []):
                    if it["Name"].casefold() not in {x.casefold() for x in st[eid]}: st[eid].append(it["Name"])
                return None
            return {"Id": (eid := ep.rsplit("/", 1)[-1]), "TagItems": [{"Name": t} for t in st[eid]]}
        with patch.object(ec.EmbyClient, "request_json", side_effect=req): ra = self._p("apply", gp(profile_id="leon", emby_ids=["mp", "sb", "m12"])).get_json()
        self.assertEqual((ra["ok"], ra["summary"]["applied"], ra["summary"]["nfo_synced"], any("Refresh" in e or m == "DELETE" for m, e in calls), st["mp"], st["sb"], st["m12"], _rb(mp), _rb(sn), _rb(en), nm.extract_nfo_tags(tn)), (True, 2, 1, False, ["km", "kind-leon"], ["ks", "kind-leon"], [], mo, so, eo, ["ks", "kind-leon"]))

if __name__ == "__main__": unittest.main()
