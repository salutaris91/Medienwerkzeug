"""Backend unit & API tests for ROADMAP #132: strict prebooked semantics & above_profile_fsk."""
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


class TestRoadmap132PrebookedSemantics(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {
            "MW_SETTINGS_FILE": f"{d}/s.json",
            "MW_JOBS_STATE_FILE": f"{d}/j.json",
            "MW_ENV_FILE": f"{d}/.env",
            "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/l.jsonl",
            "FLASK_SECRET_KEY": "r132",
        }
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env)
        os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.root = d
        self.nas = f"{d}/nas"
        self.filme = f"{d}/nas/Filme"
        for p in (f"{d}/in", f"{d}/out", self.filme):
            os.makedirs(p, exist_ok=True)
        ps.save_settings({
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
            ],
            "tag_profiles": [
                {"id": "mattheo", "name": "Mattheo", "tag": "Mattheo", "max_fsk": 6},
                {"id": "emilia", "name": "Emilia", "tag": "Emilia", "max_fsk": 12},
            ],
            "quick_tags": [],
        })
        ps.save_env_keys({"EMBY_API_KEY": "secret-132-token"})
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

    def test_ak_b1_untagged_vs_tagged_above_profile_fsk(self):
        lib = [
            _em("m-untagged", "Movie", "A_Untagged12", f"{self.filme}/A/m.mkv", "DE-12", []),
            _em("m-tagged", "Movie", "B_Tagged12", f"{self.filme}/B/m.mkv", "DE-12", ["mattheo"]),
            _em("m-fit", "Movie", "C_Fit6", f"{self.filme}/C/m.mkv", "DE-6", []),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            res = self._post("preview", {"scope": "all_categories", "tags": ["Mattheo"]}).get_json()
        by_id = {it["emby_id"]: it for it in res["items"]}

        untagged = by_id["m-untagged"]
        self.assertEqual((untagged["prebooked"], untagged["above_profile_fsk"]), (False, True))
        self.assertIn(
            "Über FSK-Grenze (Mattheo): FSK 12 > FSK 6 — wäre erst ab FSK 12 sichtbar.",
            untagged["hints"],
        )
        self.assertFalse(any("Vorgemerkt" in h for h in untagged["hints"]))

        tagged = by_id["m-tagged"]
        self.assertEqual((tagged["prebooked"], tagged["above_profile_fsk"]), (True, False))
        self.assertIn(
            "Vorgemerkt (Mattheo): FSK 12 > FSK 6 — erst ab FSK 12 sichtbar.",
            tagged["hints"],
        )
        self.assertFalse(any("Über FSK-Grenze" in h for h in tagged["hints"]))

        fit = by_id["m-fit"]
        self.assertEqual((fit["prebooked"], fit["above_profile_fsk"], fit["hints"]), (False, False, []))

    def test_ak_b2_presence_filter_and_only_prebooked_counts(self):
        lib = [
            _em("m-u12", "Movie", "U12", f"{self.filme}/U12/m.mkv", "DE-12", []),
            _em("m-u16", "Movie", "U16", f"{self.filme}/U16/m.mkv", "DE-16", []),
            _em("m-u18", "Movie", "U18", f"{self.filme}/U18/m.mkv", "DE-18", []),
            _em("m-p12", "Movie", "P12", f"{self.filme}/P12/m.mkv", "DE-12", ["Mattheo"]),
            _em("m-p6", "Movie", "P6", f"{self.filme}/P6/m.mkv", "DE-6", ["Mattheo"]),
        ]
        base = {"scope": "all_categories", "tags": ["Mattheo"]}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            d_miss = self._post("preview", {**base, "presence_filter": "missing"}).get_json()
            d_pres = self._post("preview", {**base, "presence_filter": "present"}).get_json()
            d_pres_pb = self._post("preview", {**base, "presence_filter": "present", "only_prebooked": True}).get_json()
            d_all_pb = self._post("preview", {**base, "presence_filter": "all", "only_prebooked": True}).get_json()

        self.assertEqual((d_miss["summary"]["prebooked_total"], d_miss["summary"]["prebooked"]), (0, 0))
        self.assertEqual([i["emby_id"] for i in d_miss["items"]], ["m-u12", "m-u16", "m-u18"])
        self.assertTrue(all(i["above_profile_fsk"] and not i["prebooked"] for i in d_miss["items"]))

        self.assertEqual((d_pres["summary"]["prebooked_total"], d_pres["summary"]["prebooked"]), (1, 1))
        self.assertEqual([i["emby_id"] for i in d_pres_pb["items"]], ["m-p12"])
        self.assertEqual(d_pres_pb["items"][0]["tags_to_remove"], ["Mattheo"])
        self.assertEqual([i["emby_id"] for i in d_all_pb["items"]], ["m-p12"])
        self.assertEqual(d_all_pb["summary"]["prebooked_total"], 1)

    def test_ak_b3_multi_tag_missing_other_offline_apply_and_profile_gap(self):
        # Local NFO for not_in_emby & offline tests
        _wb(f"{self.filme}/Local12/movie.nfo", b"<movie><title>Local12</title><mpaa>FSK 12</mpaa></movie>")
        lib = [
            _em("m-multi", "Movie", "Multi16", f"{self.filme}/Multi/m.mkv", "DE-16", ["Mattheo"]),
            _em("m-unr", "Movie", "Unrated", f"{self.filme}/Unr/m.mkv", "", ["Mattheo"]),
            _em("m-pg", "Movie", "ForeignPG", f"{self.filme}/PG/m.mkv", "PG-13", ["Mattheo"]),
            _em("m-above", "Movie", "Above12", f"{self.filme}/Above/m.mkv", "DE-12", []),
            _em("m-fit", "Movie", "Fit0", f"{self.filme}/Fit/m.mkv", "DE-0", []),
        ]

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            # (a) Multi-tag: Mattheo present, Emilia missing on FSK 16 -> both flags & both hints
            d_multi = self._post("preview", {"scope": "all_categories", "tags": ["Mattheo", "Emilia"]}).get_json()
            by_title = {i["title"]: i for i in d_multi["items"]}
            mm = by_title["Multi16"]
            self.assertEqual((mm["prebooked"], mm["above_profile_fsk"]), (True, True))
            self.assertIn("Vorgemerkt (Mattheo): FSK 16 > FSK 6 — erst ab FSK 16 sichtbar.", mm["hints"])
            self.assertIn("Über FSK-Grenze (Emilia): FSK 16 > FSK 12 — wäre erst ab FSK 16 sichtbar.", mm["hints"])

            # (b) missing_fsk & other_rating -> both flags False
            for title in ("Unrated", "ForeignPG"):
                self.assertEqual((by_title[title]["prebooked"], by_title[title]["above_profile_fsk"]), (False, False))

            # (c1) not_in_emby with local FSK 12 NFO -> prebooked=False, above_profile_fsk=True + conjunctive hint
            loc = by_title["Local12"]
            self.assertEqual((loc["status"], loc["prebooked"], loc["above_profile_fsk"]), ("not_in_emby", False, True))
            self.assertIn("Über FSK-Grenze (Mattheo): FSK 12 > FSK 6 — wäre erst ab FSK 12 sichtbar.", loc["hints"])

            # (d1) apply_tags_batch still tags consciously selected above_profile_fsk items
            added_calls = []
            with patch.object(
                ek.EmbyConnector,
                "add_item_tags",
                side_effect=lambda eid, t: (added_calls.append((eid, t)), {"ok": True, "verified": True, "emby_id": eid, "added": t, "missing": [], "tags": t})[1],
            ):
                ap = self._post("apply", {"scope": "all_categories", "tags": ["Mattheo"], "emby_ids": ["m-above"]}).get_json()
            self.assertEqual((ap["ok"], ap["summary"]["applied"], added_calls), (True, 1, [("m-above", ["Mattheo"])]))

            # (d2) profile_gap still excludes untagged above-FSK items via gap_excluded_above_fsk
            gap = self._post("preview", {"scope": "profile_gap", "profile_id": "mattheo"}).get_json()
            self.assertEqual([i["emby_id"] for i in gap["items"]], ["m-fit"])
            self.assertEqual(gap["summary"]["gap_excluded_above_fsk"], 1)

        # (c2) Offline Emby: prebooked=False, above_profile_fsk=True from NFO, error-item stays visible under only_prebooked
        off = tb.preview_tags_batch(
            {"scope": "all_categories", "tags": ["Mattheo"], "only_prebooked": True},
            connector=ek.NullMediaServerConnector(),
        )
        self.assertEqual(len(off["items"]), 1)
        off_it = off["items"][0]
        self.assertEqual((off_it["status"], off_it["prebooked"], off_it["above_profile_fsk"]), ("error", False, True))
        self.assertEqual((off["summary"]["prebooked_total"], off["summary"]["hidden_not_prebooked"]), (0, 0))
        self.assertIn("Über FSK-Grenze (Mattheo): FSK 12 > FSK 6 — wäre erst ab FSK 12 sichtbar.", off_it["hints"])


if __name__ == "__main__":
    unittest.main()
