"""Backend unit & API tests for ROADMAP #133: scope 'source_tag' (Ansatz 1A)."""
from __future__ import annotations

import os
import tempfile
import unittest
from unittest.mock import patch

import gui.api.nas_api as nas_api
import gui.core.emby_connector as ek
import gui.core.persistence as ps
import gui.core.tags_batch as tb


def _wb(path: str, data: bytes) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(data)
    return path


def _em(eid: str, typ: str, name: str, path: str, rat: str = "", tags=(), genres=None) -> dict:
    item = {
        "Id": eid,
        "Type": typ,
        "Name": name,
        "Path": path,
        "OfficialRating": rat,
        "TagItems": [{"Name": t} for t in tags],
    }
    if genres is not None:
        item["Genres"] = list(genres)
    return item


class TestRoadmap133SourceTagScope(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {
            "MW_SETTINGS_FILE": f"{d}/s.json",
            "MW_JOBS_STATE_FILE": f"{d}/j.json",
            "MW_ENV_FILE": f"{d}/.env",
            "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/l.jsonl",
            "FLASK_SECRET_KEY": "r133",
        }
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env)
        os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.root = d
        self.nas = f"{d}/nas"
        self.filme = f"{d}/nas/Filme"
        self.serien = f"{d}/nas/Serien"
        self.outside = f"{d}/outside"
        for p in (f"{d}/in", f"{d}/out", self.filme, self.serien, self.outside):
            os.makedirs(p, exist_ok=True)
        self.base_cfg = {
            "inbox_dir": f"{d}/in",
            "outbox_dir": f"{d}/out",
            "nas_root": self.nas,
            "media_server": "emby",
            "emby_enabled": True,
            "emby_url": "http://100.64.0.10:8096",
            "onboarded": True,
            "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}],
            "sync_categories": [
                {"id": "cat-filme", "name": "Filme", "nas_sub": "/Filme", "type": "movie", "enabled": True, "targets": {"nas": "/Filme"}},
                {"id": "cat-serien", "name": "Serien", "nas_sub": "/Serien", "type": "series", "enabled": True, "targets": {"nas": "/Serien"}},
            ],
            "tag_profiles": [
                {"id": "mattheo", "name": "Mattheo", "tag": "Mattheo", "max_fsk": 6},
                {"id": "emilia", "name": "Emilia", "tag": "Emilia_ab_11", "max_fsk": 12},
            ],
            "quick_tags": [],
        }
        ps.save_settings(self.base_cfg)
        ps.save_env_keys({"EMBY_API_KEY": "secret-133-token"})
        from gui.main import app
        self.client = app.test_client()
        self._rl()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None
        self._rl()
        self.td.cleanup()

    def _rl(self):
        with nas_api._tags_batch_rate_limit_lock:
            nas_api._tags_batch_preview_hits.clear()
            nas_api._tags_batch_apply_hits.clear()

    def _post(self, ep: str, payload: dict):
        self._rl()
        return self.client.post(f"/api/nas/tags-batch/{ep}", json=payload)

    def test_ak_b1_validation_foreign_params_offline_400_and_confinement(self):
        # 1) Invalid source_tag values & forbidden foreign scope params -> deterministic 400 (even with offline Emby)
        offline_cfg = {**self.base_cfg, "emby_enabled": False}
        ps.save_settings(offline_cfg)
        invalid_payloads = [
            {"scope": "source_tag", "tags": ["Mattheo"]},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": None},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": ""},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "   \x00\t\n  "},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "x" * 61},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": 123},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": True},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": ["Emilia_ab_11"]},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "Emilia_ab_11", "path": self.filme},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "Emilia_ab_11", "category_id": "cat-filme"},
            {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "Emilia_ab_11", "collection_id": "col-1"},
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags") as mock_fetch:
            for pl in invalid_payloads:
                for ep in ("preview", "apply"):
                    resp = self._post(ep, pl)
                    self.assertEqual(resp.status_code, 400, f"Expected 400 for {ep} {pl}, got {resp.status_code}")
                    self.assertFalse(resp.get_json()["ok"])
            mock_fetch.assert_not_called()

        # Exact 60-char source_tag is valid
        ps.save_settings(self.base_cfg)
        tag60 = "T" * 60
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            r60 = self._post("preview", {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": tag60})
        self.assertEqual(r60.status_code, 200)
        self.assertEqual(r60.get_json()["summary"]["source_tag"], tag60)

        # 2) Path confinement: outside paths & symlinked directories are strictly excluded
        os.makedirs(f"{self.outside}/SecretMovie", exist_ok=True)
        sym_dir = f"{self.filme}/SymlinkEscape"
        os.symlink(f"{self.outside}/SecretMovie", sym_dir)
        _wb(f"{self.outside}/SecretMovie/movie.nfo", b"<movie><title>Secret</title><mpaa>FSK 6</mpaa></movie>")
        lib = [
            _em("m-ok", "Movie", "Confined", f"{self.filme}/Confined/m.mkv", "DE-6", ["Emilia_ab_11"]),
            _em("m-out", "Movie", "Outside", f"{self.outside}/SecretMovie/m.mkv", "DE-6", ["Emilia_ab_11"]),
            _em("m-sym", "Movie", "SymMovie", f"{sym_dir}/m.mkv", "DE-6", ["Emilia_ab_11"]),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            res = self._post("preview", {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "Emilia_ab_11"}).get_json()
        self.assertEqual([i["emby_id"] for i in res["items"]], ["m-ok"])

        # All-symlink category -> 403 Forbidden
        sym_cat = f"{self.nas}/SymCat"
        os.symlink(self.outside, sym_cat)
        ps.save_settings({
            **self.base_cfg,
            "sync_categories": [{"id": "cat-sym", "name": "Sym", "nas_sub": "/SymCat", "type": "movie", "enabled": True, "targets": {"nas": "/SymCat"}}],
        })
        r403 = self._post("preview", {"scope": "source_tag", "tags": ["Mattheo"], "source_tag": "Emilia_ab_11"})
        self.assertEqual(r403.status_code, 403)

    def test_ak_b2_case_insensitive_filter_presence_preslice_summary_and_offline(self):
        _wb(f"{self.filme}/LocalOnly/movie.nfo", b"<movie><title>LocalOnly</title><mpaa>FSK 6</mpaa></movie>")
        lib = [
            _em("m-fsk12", "Movie", "Alpha12", f"{self.filme}/Alpha12/m.mkv", "DE-12", ["Emilia_ab_11", "Abenteuer"], ["Abenteuer"]),
            _em("s-fsk6", "Series", "BetaSerie6", f"{self.serien}/BetaSerie6", "DE-6", ["  emilia_ab_11\n", "Weihnachten"], ["Familie"]),
            _em("m-already", "Movie", "GammaAlready", f"{self.filme}/Gamma/m.mkv", "DE-6", ["Emilia_ab_11", "Mattheo"], ["Familie"]),
            _em("m-other-already", "Movie", "DeltaOther", f"{self.filme}/Delta/m.mkv", "DE-6", ["Mattheo"], ["Familie"]),
            _em("m-untagged", "Movie", "EpsilonOther", f"{self.filme}/Epsilon/m.mkv", "DE-6", ["Fremd"], ["Familie"]),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            res_miss = self._post("preview", {
                "scope": "source_tag",
                "source_tag": " EMILIA_AB_11\t",
                "tags": ["Mattheo"],
                "presence_filter": "missing",
            }).get_json()
            res_all_cat = self._post("preview", {
                "scope": "all_categories",
                "tags": ["Mattheo"],
                "presence_filter": "missing",
            }).get_json()
            res_combo = self._post("preview", {
                "scope": "source_tag",
                "source_tag": "Emilia_ab_11",
                "tags": ["Mattheo"],
                "presence_filter": "missing",
                "exclude_tags": ["Weihnachten"],
                "fsk_filter": "eq:12",
                "page_size": 50,
            }).get_json()

        self.assertTrue(res_miss["ok"])
        self.assertEqual(res_miss["scope"], "source_tag")
        self.assertEqual(res_miss["scope_label"], "Quell-Tag: EMILIA_AB_11")
        self.assertEqual(res_miss["summary"]["source_tag"], "EMILIA_AB_11")
        self.assertNotIn("source_tag", res_all_cat["summary"])

        # Only Emilia_ab_11 items without Mattheo; hidden_already_present counts ONLY inside Emilia_ab_11 (1, not 2!)
        self.assertEqual([i["emby_id"] for i in res_miss["items"]], ["m-fsk12", "s-fsk6"])
        self.assertEqual(res_miss["summary"]["hidden_already_present"], 1)
        self.assertEqual(res_miss["summary"]["prebooked_total"], 0)

        # #132 semantics: FSK 12 untagged for Mattheo (max_fsk 6) -> above_profile_fsk=True, prebooked=False + conjunctive hint
        m12 = res_miss["items"][0]
        self.assertEqual((m12["above_profile_fsk"], m12["prebooked"]), (True, False))
        self.assertIn("Über FSK-Grenze (Mattheo): FSK 12 > FSK 6 — wäre erst ab FSK 12 sichtbar.", m12["hints"])

        # Combinable with exclude_tags, fsk_filter, page_size
        self.assertEqual([i["emby_id"] for i in res_combo["items"]], ["m-fsk12"])
        self.assertEqual((res_combo["summary"]["page_size"], res_combo["summary"]["hidden_fsk"], res_combo["summary"]["hidden_excluded_tags"]), (50, 1, 0))

        # Offline Emby (EmbyError & NullMediaServerConnector) keeps error items visible instead of fake 0 hits
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", side_effect=ek.EmbyError("Emby down")):
            res_err = self._post("preview", {"scope": "source_tag", "source_tag": "Emilia_ab_11", "tags": ["Mattheo"], "presence_filter": "missing"}).get_json()
        self.assertEqual((res_err["emby_available"], res_err["summary"]["source_tag"]), (False, "Emilia_ab_11"))
        self.assertTrue(res_err["emby_error"])
        self.assertEqual(len(res_err["items"]), 1)
        self.assertEqual(res_err["items"][0]["status"], "error")

        res_null = tb.preview_tags_batch(
            {"scope": "source_tag", "source_tag": "Emilia_ab_11", "tags": ["Mattheo"], "presence_filter": "missing"},
            connector=ek.NullMediaServerConnector(),
        )
        self.assertEqual((res_null["emby_available"], len(res_null["items"]), res_null["items"][0]["status"]), (False, 1, "error"))

    def test_ak_b3_apply_scope_recheck_preserves_source_tag_and_mirrors_tvshow_nfo(self):
        tv_dir = f"{self.serien}/KinderSerie"
        tv_nfo = _wb(
            f"{tv_dir}/tvshow.nfo",
            b'<?xml version="1.0" encoding="utf-8"?>\n<tvshow><title>KinderSerie</title><mpaa>FSK 12</mpaa><tag>Emilia_ab_11</tag><tag>Familie</tag></tvshow>\n',
        )
        lib = [
            _em("m-src", "Movie", "CuratedFilm", f"{self.filme}/CuratedFilm/m.mkv", "DE-12", ["Emilia_ab_11", "FremdTag"]),
            _em("s-src", "Series", "KinderSerie", tv_dir, "DE-12", ["Emilia_ab_11", "Familie"]),
            _em("m-foreign", "Movie", "ForeignFilm", f"{self.filme}/ForeignFilm/m.mkv", "DE-6", ["AnderesTag"]),
            _em("m-outside", "Movie", "OutsideFilm", f"{self.outside}/OutsideFilm/m.mkv", "DE-6", ["Emilia_ab_11"]),
        ]
        added_calls = []

        def fake_add(eid, tags_to_add):
            added_calls.append((eid, list(tags_to_add)))
            return {"ok": True, "verified": True, "emby_id": eid, "added": list(tags_to_add), "missing": [], "tags": ["Emilia_ab_11", *tags_to_add]}

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib), \
             patch.object(ek.EmbyConnector, "add_item_tags", side_effect=fake_add):
            ap = self._post("apply", {
                "scope": "source_tag",
                "source_tag": "Emilia_ab_11",
                "tags": ["Mattheo"],
                "emby_ids": ["m-src", "s-src", "m-foreign", "m-outside"],
            }).get_json()

        self.assertTrue(ap["ok"])
        self.assertEqual(ap["scope"], "source_tag")
        self.assertNotIn("source_tag", ap["summary"])
        # Foreign & outside IDs strictly ignored by server-side scope re-check
        self.assertEqual(sorted(added_calls), [("m-src", ["Mattheo"]), ("s-src", ["Mattheo"])])
        self.assertEqual((ap["summary"]["applied"], ap["summary"]["nfo_synced"], ap["summary"]["error"]), (2, 1, 0))

        by_id = {it["emby_id"]: it for it in ap["items"]}
        self.assertEqual(by_id["m-src"]["nfo_status"], "emby_managed")
        self.assertEqual(by_id["s-src"]["nfo_status"], "synced")

        # tvshow.nfo keeps Emilia_ab_11 + Familie and adds Mattheo cleanly
        with open(tv_nfo, "r", encoding="utf-8") as fh:
            nfo_text = fh.read()
        self.assertIn("<tag>Emilia_ab_11</tag>", nfo_text)
        self.assertIn("<tag>Familie</tag>", nfo_text)
        self.assertIn("<tag>Mattheo</tag>", nfo_text)

        # Verify remove_emby_ids also respects source_tag scope re-check
        rem_calls = []
        lib_with_mattheo = [
            _em("m-src", "Movie", "CuratedFilm", f"{self.filme}/CuratedFilm/m.mkv", "DE-12", ["Emilia_ab_11", "Mattheo"]),
            _em("m-foreign", "Movie", "ForeignFilm", f"{self.filme}/ForeignFilm/m.mkv", "DE-6", ["Mattheo"]),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib_with_mattheo), \
             patch.object(ek.EmbyConnector, "remove_item_tags", side_effect=lambda eid, t: (rem_calls.append((eid, list(t))), {"ok": True, "verified": True, "emby_id": eid, "removed": list(t), "tags": ["Emilia_ab_11"]})[1]):
            ap_rem = self._post("apply", {
                "scope": "source_tag",
                "source_tag": "Emilia_ab_11",
                "tags": ["Mattheo"],
                "remove_emby_ids": ["m-src", "m-foreign"],
            }).get_json()
        self.assertEqual((ap_rem["ok"], rem_calls), (True, [("m-src", ["Mattheo"])]))


if __name__ == "__main__":
    unittest.main()
