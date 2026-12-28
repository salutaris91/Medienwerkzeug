"""Unit tests for ROADMAP #126 E3: bulk-tag preview, confinement & idempotent add-only apply."""
from __future__ import annotations
import hashlib, os, tempfile, unittest
from unittest.mock import patch
import gui.api.nas_api as nas_api, gui.core.collections as cols, gui.core.emby_client as ec
import gui.core.emby_connector as ek, gui.core.nfo_mutation as nm, gui.core.persistence as ps, gui.core.tags_batch as tb


def _wb(p: str, b: bytes) -> str:
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f: f.write(b)
    return p
def _rb(p: str) -> bytes:
    with open(p, "rb") as f: return f.read()
def _col(name, eid, items):
    c, _ = cols.create_collection({"name": name}); cols.update_collection_sync_metadata(c["id"], emby_id=eid, items=items); return c["id"]
def _em(eid, typ, name, path, rat="", tags=()):
    return {"Id": eid, "Type": typ, "Name": name, "Path": path, "OfficialRating": rat, "TagItems": [{"Name": t} for t in tags]}


class TestE3TagsBatch(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(); d = os.path.realpath(self.td.name)
        env = {"MW_SETTINGS_FILE": f"{d}/s.json", "MW_JOBS_STATE_FILE": f"{d}/j.json", "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d, "MW_ACTION_LOG_FILE": f"{d}/l.jsonl", "FLASK_SECRET_KEY": "e3"}
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env); os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None; self._rl()
        self.root, self.nas, self.filme, self.serien, self.priv = d, f"{d}/nas", f"{d}/nas/Filme", f"{d}/nas/Serien", f"{d}/nas/Privat"
        for p in (f"{d}/in", f"{d}/out", self.filme, self.serien, self.priv): os.makedirs(p, exist_ok=True)
        ps.save_settings({"inbox_dir": f"{d}/in", "outbox_dir": f"{d}/out", "nas_root": self.nas, "media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096", "emby_allow_self_signed": False, "onboarded": True, "password_hash": "", "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}], "sync_categories": [{"id": "cat-filme", "name": "Filme", "nas_sub": "/Filme", "type": "movie", "targets": {"nas": "/Filme"}}, {"id": "cat-serien", "name": "Serien", "nas_sub": "/Serien", "type": "series", "targets": {"nas": "/Serien"}}], "tag_profiles": [{"id": "leon", "name": "Leon", "tag": "kind-leon", "max_fsk": 6}], "quick_tags": ["gast-ok"]})
        ps.save_env_keys({"EMBY_API_KEY": "secret-e3-token"})
        from gui.main import app; self.client = app.test_client()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig.items(): os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None; self._rl(); self.td.cleanup()

    def _rl(self):
        with nas_api._tags_batch_rate_limit_lock: nas_api._tags_batch_preview_hits.clear(); nas_api._tags_batch_apply_hits.clear()

    def _post(self, ep, pl, hdr=None): return self.client.post(f"/api/nas/tags-batch/{ep}", json=pl, headers=hdr or {})

    def test_ak1_security_and_scopes(self):
        t = ["kind-leon"]; b = {"scope": "category", "category_id": "cat-filme", "tags": t}
        self.assertEqual(self._post("preview", b, {"Origin": "https://evil.example"}).status_code, 403)
        cfg = ps.load_settings(); cfg["password_hash"] = "pw"; ps.save_settings(cfg)
        self.assertEqual(self._post("preview", b).status_code, 401)
        tok = "csrf-e3"
        with self.client.session_transaction() as s: s.update(authenticated=True, auth_version=hashlib.sha256(b"pw").hexdigest(), csrf_hash=hashlib.sha256(tok.encode()).hexdigest())
        self.assertEqual(self._post("preview", b).status_code, 400)
        h = {"X-CSRF-Token": tok}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            for ep, mx in (("preview", nas_api.TAGS_BATCH_PREVIEW_RATE_LIMIT_MAX), ("apply", nas_api.TAGS_BATCH_APPLY_RATE_LIMIT_MAX)):
                for _ in range(mx): self.assertEqual(self._post(ep, b, h).status_code, 200)
                self.assertEqual(self._post(ep, b, h).status_code, 429)
        od = f"{self.root}/out2"; os.makedirs(od, exist_ok=True); sym = f"{self.filme}/sym"; os.symlink(od, sym)
        for bad, codes in ((self.nas, (400,)), (self.priv, (400, 403)), (od, (403,)), (sym, (403,)), (f"{self.filme}/../../out2", (403,))):
            self._rl(); p = {"scope": "folder", "path": bad, "tags": t}
            self.assertIn(self._post("preview", p, h).status_code, codes); self.assertIn(self._post("apply", p, h).status_code, codes)
        self._rl()
        m1, m2, m3 = _wb(f"{self.filme}/P/movie.nfo", b"<movie><title>Paddington</title><mpaa>FSK 0</mpaa></movie>\n"), _wb(f"{self.filme}/A/movie.nfo", b"<movie><title>Abenteuer</title><mpaa>FSK 12</mpaa></movie>\n"), _wb(f"{self.filme}/N/movie.nfo", b"<movie><title>NeuFilm</title></movie>\n")
        s1 = _wb(f"{self.serien}/Bluey/tvshow.nfo", b"<tvshow><title>Bluey</title></tvshow>\n")
        _wb(f"{self.serien}/Bluey/S1/season.nfo", b"<season><title>S1</title></season>\n"); _wb(f"{self.serien}/Bluey/S1/E1.nfo", b"<episodedetails><title>E1</title></episodedetails>\n")
        cid = _col("Familie", "bs-99", [{"nfo_path": m1, "media_type": "movie", "title": "Paddington"}, {"nfo_path": m2, "media_type": "movie", "title": "Abenteuer"}, {"nfo_path": m3, "media_type": "movie", "title": "NeuFilm"}, {"nfo_path": s1, "media_type": "tvshow", "title": "Bluey"}])
        mems = [_em("bs-99", "BoxSet", "Familie", ""), _em("ep-1", "Episode", "Ep 1", ""), _em("e1", "Movie", "Paddington", f"{self.filme}/P/P.mkv", "DE-0", t), _em("e2", "Movie", "Abenteuer", f"{self.filme}/A/A.mkv", "DE-12", ["fremd"]), _em("e3", "Series", "Bluey", f"{self.serien}/Bluey")]
        with patch.object(ek.EmbyConnector, "fetch_boxset_members_with_tags", return_value=mems) as m_bs:
            d = self._post("preview", {"scope": "collection", "collection_id": cid, "tags": t}, h).get_json()
        m_bs.assert_called_once_with("bs-99"); bt = {i["title"]: i for i in d["items"]}
        self.assertEqual((d["summary"]["will_add"], d["summary"]["already_present"], d["summary"]["not_in_emby"], "Familie" in bt, "Ep 1" in bt), (2, 1, 1, False, False))
        self.assertEqual((bt["Paddington"]["status"], bt["Abenteuer"]["prebooked"], bt["Abenteuer"]["above_profile_fsk"], bt["NeuFilm"]["status"]), ("already_present", False, True, "not_in_emby"))
        self.assertTrue(any("Über FSK-Grenze" in x and "FSK 12" in x for x in bt["Abenteuer"]["hints"]) and bt["Bluey"]["missing_fsk"] and any("Ohne FSK" in x for x in bt["Bluey"]["hints"]) and any("ganze Serie" in x and "Altersfreigaben einzelner Folgen" in x for x in bt["Bluey"]["hints"]))
        cid_l, lib = _col("Lokal", None, [{"nfo_path": m2, "media_type": "movie", "title": "Abenteuer"}]), [m for m in mems if m["Type"] in ("Movie", "Series")]
        for pl, exp in (({"scope": "collection", "collection_id": cid_l, "tags": t}, ["Abenteuer"]), ({"scope": "category", "category_id": "cat-serien", "tags": t}, ["Bluey"]), ({"scope": "folder", "path": f"{self.filme}/A", "tags": t}, ["Abenteuer"])):
            with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib) as ml:
                r = self._post("preview", pl, h).get_json()
            ml.assert_called_once(); self.assertEqual([i["title"] for i in r["items"]], exp)
        with patch.object(tb, "MAX_BATCH_ITEMS", 2), patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            lim = self._post("preview", b, h).get_json()
        self.assertEqual((len(lim["items"]), lim["summary"]["truncated"], lim["summary"]["total_found"], bool(lim["limit_warning"])), (2, True, 3, True))

    def test_ak2_apply_durability_idempotent_and_failures(self):
        m_nfo = _wb(f"{self.filme}/W/movie.nfo", b'<?xml version="1.0" encoding="utf-8"?>\n<movie><title>Wall-E</title><tag>fremd-m</tag></movie>\n')
        tv_dir = f"{self.serien}/Bluey"
        tv_nfo = _wb(f"{tv_dir}/tvshow.nfo", b'<?xml version="1.0" encoding="utf-8"?>\n<tvshow><!-- keep --><title>Bluey</title><tag>fremd-s</tag></tvshow>\n')
        s_nfo, e_nfo = _wb(f"{tv_dir}/S1/season.nfo", b"<season><title>S1</title></season>\n"), _wb(f"{tv_dir}/S1/E1.nfo", b"<episodedetails><title>E1</title></episodedetails>\n")
        m_o, s_o, e_o = _rb(m_nfo), _rb(s_nfo), _rb(e_nfo)
        for i in range(1, 5): _wb(f"{tv_nfo}.bak.20260101_00000{i}", b"<tvshow/>")
        cid = _col("Mix", "bs-m", [{"nfo_path": m_nfo, "media_type": "movie", "title": "Wall-E"}, {"nfo_path": tv_nfo, "media_type": "tvshow", "title": "Bluey"}])
        st, calls = {"em-m": ["fremd-m"], "em-s": ["fremd-s"]}, []
        def req(m, ep, **kw):
            calls.append((m, ep))
            if ep == "/emby/Users": return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            if ep == "/emby/Items": return {"Items": [_em("em-m", "Movie", "Wall-E", f"{self.filme}/W/W.mkv", "DE-0", st["em-m"]), _em("em-s", "Series", "Bluey", tv_dir, "DE-0", st["em-s"])]}
            if m == "POST" and ep.endswith("/Tags/Add"):
                eid = ep.split("/")[3]
                for it in (kw.get("json_body") or {}).get("Tags", []):
                    if it["Name"].casefold() not in {t.casefold() for t in st[eid]}: st[eid].append(it["Name"])
                return None
            if m == "GET" and ep.startswith("/emby/Users/adm/Items/"):
                eid = ep.rsplit("/", 1)[-1]; return {"Id": eid, "TagItems": [{"Name": t} for t in st[eid]]}
            raise AssertionError(f"Unexpected {m} {ep}")
        real_p, tries = nm.patch_nfo_fields, {"n": 0}
        def flaky(*a, **kw):
            tries["n"] += 1
            if tries["n"] == 1: raise nm.NfoConflictError("conflict")
            return real_p(*a, **kw)
        pl = {"scope": "collection", "collection_id": cid, "tags": ["kind-leon"]}
        with patch.object(ec.EmbyClient, "request_json", side_effect=req), patch.object(tb, "patch_nfo_fields", side_effect=flaky):
            d1 = self._post("apply", pl).get_json()
        self.assertEqual((d1["ok"], d1["summary"]["applied"], d1["summary"]["nfo_synced"], tries["n"], any("Refresh" in e or m == "DELETE" for m, e in calls)), (True, 2, 1, 2, False))
        self.assertEqual((st["em-m"], st["em-s"], _rb(m_nfo), _rb(s_nfo), _rb(e_nfo), [f for f in os.listdir(os.path.dirname(m_nfo)) if ".bak." in f]), (["fremd-m", "kind-leon"], ["fremd-s", "kind-leon"], m_o, s_o, e_o, []))
        self.assertTrue(b"<!-- keep -->" in _rb(tv_nfo) and nm.extract_nfo_tags(tv_nfo) == ["fremd-s", "kind-leon"] and len([f for f in os.listdir(tv_dir) if f.startswith("tvshow.nfo.bak.")]) <= nm.MAX_NFO_BACKUPS)
        calls.clear()
        with patch.object(ec.EmbyClient, "request_json", side_effect=req), patch.object(tb, "patch_nfo_fields") as no_p:
            d2 = self._post("apply", pl).get_json()
        self.assertEqual((d2["summary"]["already_present"], d2["summary"]["applied"], any(e.endswith("/Tags/Add") for _, e in calls)), (2, 0, False))
        no_p.assert_not_called()
        ro, mf = _wb(f"{self.serien}/RO/tvshow.nfo", b"<tvshow><title>ROShow</title></tvshow>\n"), _wb(f"{self.filme}/F/movie.nfo", b"<movie><title>FailFilm</title></movie>\n")
        c2 = _col("Partial", "bs-p", [{"nfo_path": ro, "media_type": "tvshow", "title": "ROShow"}, {"nfo_path": mf, "media_type": "movie", "title": "FailFilm"}])
        mems = [_em("s-m", "Series", "NoNfoShow", f"{self.serien}/NoNfo"), _em("s-ro", "Series", "ROShow", f"{self.serien}/RO"), _em("m-f", "Movie", "FailFilm", f"{self.filme}/F/F.mkv")]
        def f_add(eid, tags):
            if eid == "m-f": raise ec.EmbyConnectionError("Timeout token=secret-e3-token")
            return {"ok": True, "verified": True, "emby_id": eid, "added": tags, "missing": [], "tags": tags}
        b2 = {"scope": "collection", "collection_id": c2, "tags": ["kind-leon"]}
        with patch.object(ek.EmbyConnector, "fetch_boxset_members_with_tags", return_value=mems), patch.object(ek.EmbyConnector, "add_item_tags", side_effect=f_add), patch.object(tb, "patch_nfo_fields", return_value=(False, "RO")):
            rp = self._post("apply", b2)
        self.assertNotIn("secret-e3-token", rp.get_data(as_text=True))
        dp = rp.get_json(); bn = {i["title"]: i for i in dp["items"]}
        self.assertEqual((dp["ok"], dp["partial"], dp["summary"]["applied_nfo_warning"], dp["summary"]["error"], len(dp["failed_items"]), bn["NoNfoShow"]["emby_ok"], bn["NoNfoShow"]["nfo_status"], bn["ROShow"]["nfo_status"], bn["FailFilm"]["status"]), (False, True, 2, 1, 3, True, "missing", "error", "error"))
        self._rl()
        with patch.object(ek.EmbyConnector, "fetch_boxset_members_with_tags", side_effect=ec.EmbyConnectionError("off token=secret-e3-token")):
            roff = self._post("apply", b2)
        self.assertNotIn("secret-e3-token", roff.get_data(as_text=True))
        doff = roff.get_json()
        self.assertEqual((doff["ok"], doff["emby_available"], doff["summary"]["error"], len(doff["failed_items"])), (False, False, 2, 2))


if __name__ == "__main__":
    unittest.main()
