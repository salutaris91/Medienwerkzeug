"""Tests for ROADMAP #127 UX-Polish E1: strict only_missing pre-slice filter, docs."""
from __future__ import annotations
import os, tempfile, unittest
from unittest.mock import patch
import gui.api.nas_api as nas_api, gui.core.collections as cols, gui.core.emby_connector as ek
import gui.core.persistence as ps, gui.core.tags_batch as tb


def _wb(p: str, b: bytes) -> str:
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(b)
    return p


def _em(eid: str, typ: str, name: str, path: str, rat: str = "", tags=()):
    return {
        "Id": eid, "Type": typ, "Name": name, "Path": path,
        "OfficialRating": rat, "TagItems": [{"Name": t} for t in tags],
    }


class TestRoadmap127OnlyMissing(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {
            "MW_SETTINGS_FILE": f"{d}/s.json", "MW_JOBS_STATE_FILE": f"{d}/j.json",
            "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/l.jsonl", "FLASK_SECRET_KEY": "e1-om",
        }
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env)
        os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.nas, self.f, self.sub = f"{d}/nas", f"{d}/nas/F", f"{d}/nas/F/Sub"
        for p in (f"{d}/in", f"{d}/out", self.f, self.sub):
            os.makedirs(p, exist_ok=True)
        ps.save_settings({
            "inbox_dir": f"{d}/in", "outbox_dir": f"{d}/out", "nas_root": self.nas,
            "media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096",
            "onboarded": True, "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}],
            "sync_categories": [{"id": "cf", "name": "Filme", "nas_sub": "/F", "type": "movie", "targets": {"nas": "/F"}}],
            "tag_profiles": [{"id": "leon", "name": "Leon", "tag": "kind-leon", "max_fsk": 6}],
            "quick_tags": [],
        })
        ps.save_env_keys({"EMBY_API_KEY": "secret-e1-token"})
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

    def _post_preview(self, payload: dict):
        self._rl()
        return self.client.post("/api/nas/tags-batch/preview", json=payload)

    def test_only_missing_validation_and_defaults(self):
        base = {"scope": "category", "category_id": "cf", "tags": ["kind-leon"]}
        lib = [
            _em("e1", "Movie", "Alpha", f"{self.f}/A/A.mkv", "DE-0", ["kind-leon"]),
            _em("e2", "Movie", "Beta", f"{self.f}/B/B.mkv", "DE-0", []),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            for extra in ({}, {"only_missing": None}, {"only_missing": False}):
                res = self._post_preview({**base, **extra})
                self.assertEqual(res.status_code, 200)
                data = res.get_json()
                self.assertEqual(data["summary"]["hidden_already_present"], 0)
                self.assertEqual(data["summary"]["already_present"], 1)
                self.assertEqual([i["title"] for i in data["items"]], ["Alpha", "Beta"])

            for bad in ("true", "false", 0, 1, [], {}, 1.0):
                with self.assertRaises(tb.TagsBatchValidationError):
                    tb.preview_tags_batch({**base, "only_missing": bad})
                resp = self._post_preview({**base, "only_missing": bad})
                self.assertEqual(resp.status_code, 400)
                self.assertFalse(resp.get_json()["ok"])

    def test_pre_slice_over_200_category_folder_and_collection(self):
        # > 200 items: 100 already_present ("A_...") + 105 will_add ("B_...") -> items 201..205 move into Block 1
        lib_205 = [
            _em(f"a{i:03d}", "Movie", f"A_{i:03d}", f"{self.f}/A_{i:03d}/m.mkv", "DE-0", ["kind-leon"])
            for i in range(100)
        ] + [
            _em(f"b{i:03d}", "Movie", f"B_{i:03d}", f"{self.f}/B_{i:03d}/m.mkv", "DE-0", [])
            for i in range(105)
        ]
        base_cat = {"scope": "category", "category_id": "cf", "tags": ["kind-leon"]}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib_205):
            r_off = self._post_preview({**base_cat, "only_missing": False}).get_json()
            self.assertEqual(
                (r_off["summary"]["total"], r_off["summary"]["total_found"], r_off["summary"]["truncated"],
                 r_off["summary"]["has_more"], r_off["summary"]["already_present"], r_off["summary"]["hidden_already_present"]),
                (200, 205, True, True, 100, 0),
            )
            r_on = self._post_preview({**base_cat, "only_missing": True}).get_json()
            self.assertEqual(
                (r_on["summary"]["total"], r_on["summary"]["total_found"], r_on["summary"]["truncated"],
                 r_on["summary"]["has_more"], r_on["summary"]["already_present"], r_on["summary"]["hidden_already_present"],
                 r_on["limit_warning"]),
                (105, 105, False, False, 0, 100, None),
            )
            self.assertEqual(r_on["items"][0]["title"], "B_000")
            self.assertEqual(r_on["items"][-1]["title"], "B_104")

        # Folder scope with patched MAX_BATCH_ITEMS=2: not_in_emby & error kept, already_present hidden
        _wb(f"{self.sub}/L1/movie.nfo", b"<movie><title>D_LocalOnly</title></movie>")
        lib_folder = [
            _em("f1", "Movie", "A_Done1", f"{self.sub}/1/1.mkv", "DE-0", ["kind-leon"]),
            _em("f2", "Movie", "B_Done2", f"{self.sub}/2/2.mkv", "DE-0", ["kind-leon"]),
            _em("f3", "Movie", "C_Add1", f"{self.sub}/3/3.mkv", "DE-0", []),
            _em("f4", "Movie", "E_Add2", f"{self.sub}/4/4.mkv", "DE-0", []),
        ]
        base_dir = {"scope": "folder", "path": self.sub, "tags": ["kind-leon"]}
        with patch.object(tb, "MAX_BATCH_ITEMS", 2):
            with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib_folder):
                p0 = self._post_preview({**base_dir, "only_missing": True, "offset": 0}).get_json()
                p2 = self._post_preview({**base_dir, "only_missing": True, "offset": 2}).get_json()
                self.assertEqual(
                    ([i["title"] for i in p0["items"]], p0["summary"]["total_found"], p0["summary"]["truncated"],
                     p0["summary"]["has_more"], p0["summary"]["already_present"], p0["summary"]["hidden_already_present"]),
                    (["C_Add1", "D_LocalOnly"], 3, True, True, 0, 2),
                )
                self.assertIn("Zeige 1–2 von 3", p0["limit_warning"])
                self.assertEqual(
                    ([i["title"] for i in p2["items"]], p2["summary"]["has_more"], p2["items"][0]["status"]),
                    (["E_Add2"], False, "will_add"),
                )
                self.assertEqual(p0["items"][1]["status"], "not_in_emby")

            # Emby offline -> status "error" is preserved when only_missing=True
            off_res = tb.preview_tags_batch({**base_dir, "only_missing": True}, connector=object())
            self.assertEqual((off_res["summary"]["hidden_already_present"], off_res["summary"]["error"]), (0, 1))
            self.assertEqual(off_res["items"][0]["status"], "error")

            # Collection scope (boxset members + local not_in_emby)
            m_loc = _wb(f"{self.f}/C_Loc/movie.nfo", b"<movie><title>Z_MissingLoc</title></movie>")
            col, _ = cols.create_collection({"name": "TestCol"})
            cols.update_collection_sync_metadata(col["id"], emby_id="bs-1", items=[
                {"nfo_path": m_loc, "media_type": "movie", "title": "Z_MissingLoc"},
            ])
            mems = [
                _em("m1", "Movie", "A_TagDone", f"{self.f}/M1/M1.mkv", "DE-0", ["kind-leon"]),
                _em("m2", "Movie", "B_TagDone", f"{self.f}/M2/M2.mkv", "DE-0", ["kind-leon"]),
                _em("m3", "Movie", "C_Open", f"{self.f}/M3/M3.mkv", "DE-0", []),
            ]
            with patch.object(ek.EmbyConnector, "fetch_boxset_members_with_tags", return_value=mems):
                rc = self._post_preview({
                    "scope": "collection", "collection_id": col["id"],
                    "tags": ["kind-leon"], "only_missing": True,
                }).get_json()
            self.assertEqual(
                ([i["title"] for i in rc["items"]], rc["summary"]["total_found"], rc["summary"]["truncated"],
                 rc["summary"]["already_present"], rc["summary"]["hidden_already_present"]),
                (["C_Open", "Z_MissingLoc"], 2, False, 0, 2),
            )

        # Edge case: all items already_present -> empty page, limit_warning=None
        all_done_dir = f"{self.f}/AllDone"
        os.makedirs(all_done_dir, exist_ok=True)
        only_done = [_em("d1", "Movie", "OnlyDone", f"{all_done_dir}/D1/D1.mkv", "DE-0", ["kind-leon"])]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=only_done):
            ra = self._post_preview({"scope": "folder", "path": all_done_dir, "tags": ["kind-leon"], "only_missing": True}).get_json()
        self.assertEqual(
            (ra["items"], ra["summary"]["total"], ra["summary"]["total_found"], ra["summary"]["already_present"],
             ra["summary"]["hidden_already_present"], ra["summary"]["truncated"], ra["limit_warning"]),
            ([], 0, 0, 0, 1, False, None),
        )

    def test_profile_gap_accepts_only_missing_without_double_counting(self):
        lib = [
            _em("g1", "Movie", "Done", f"{self.f}/D/D.mkv", "DE-0", ["kind-leon"]),
            _em("g2", "Movie", "Open", f"{self.f}/O/O.mkv", "DE-6", []),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            resp = self._post_preview({"scope": "profile_gap", "profile_id": "leon", "only_missing": True})
        self.assertEqual(resp.status_code, 200)
        d = resp.get_json()
        self.assertEqual(
            (d["summary"]["hidden_already_present"], d["summary"]["gap_already_tagged"],
             d["summary"]["will_add"], [i["title"] for i in d["items"]]),
            (0, 1, 1, ["Open"]),
        )

    def test_docs_api_and_roadmap_updated(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "API.md"), encoding="utf-8") as fh:
            api = fh.read()
        with open(os.path.join(root, "ROADMAP.md"), encoding="utf-8") as fh:
            rm = fh.read()
        for tok in ("only_missing", "summary.hidden_already_present", "POST /api/nas/tags-batch/preview", "400"):
            self.assertIn(tok, api)
        sec127 = rm[rm.index("## 127."):]
        self.assertIn("- [x] **Status:** erledigt", sec127)
        self.assertIn("bewusst beim letzten Mal nicht ausgewählt", sec127)


if __name__ == "__main__":
    unittest.main()
