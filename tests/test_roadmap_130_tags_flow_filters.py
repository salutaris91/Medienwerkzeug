"""Backend unit & API tests for ROADMAP #130 E1: page_size & Pre-Slice filters."""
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


def _rb(path: str) -> bytes:
    with open(path, "rb") as fh:
        return fh.read()


def _rt(path: str) -> str:
    with open(path, encoding="utf-8") as fh:
        return fh.read()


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


class _TagsBatch130Base(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {
            "MW_SETTINGS_FILE": f"{d}/s.json",
            "MW_JOBS_STATE_FILE": f"{d}/j.json",
            "MW_ENV_FILE": f"{d}/.env",
            "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/l.jsonl",
            "FLASK_SECRET_KEY": "r130",
        }
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env)
        os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.root = d
        self.nas = f"{d}/nas"
        self.filme, self.serien = f"{d}/nas/Filme", f"{d}/nas/Serien"
        for p in (f"{d}/in", f"{d}/out", self.filme, self.serien):
            os.makedirs(p, exist_ok=True)
        cat = lambda cid, name, sub, typ="movie": {
            "id": cid, "name": name, "nas_sub": sub, "type": typ, "enabled": True, "targets": {"nas": sub}
        }
        ps.save_settings({
            "inbox_dir": f"{d}/in", "outbox_dir": f"{d}/out", "nas_root": self.nas,
            "media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096",
            "onboarded": True, "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}],
            "sync_categories": [cat("cf", "Filme", "/Filme"), cat("cs", "Serien", "/Serien", "series")],
            "tag_profiles": [
                {"id": "emilia", "name": "Emilia", "tag": "emilia", "max_fsk": 6},
                {"id": "emilia11", "name": "Emilia ab 11", "tag": "emilia_ab_11", "max_fsk": 12},
            ],
            "quick_tags": ["gast-ok"],
        })
        ps.save_env_keys({"EMBY_API_KEY": "secret-130-token"})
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
            nas_api._tags_batch_skipped_hits.clear()

    def _post(self, ep: str, payload: dict):
        self._rl()
        return self.client.post(f"/api/nas/tags-batch/{ep}", json=payload)


class TestE1AK1PageSizeAndApplyLimit(_TagsBatch130Base):
    def test_page_size_validation_slicing_warning_and_apply_limit(self):
        self.assertEqual(tb.VALID_PAGE_SIZES, (50, 100, 200))
        self.assertEqual(tb.VALID_MEDIA_TYPE_FILTERS, ("all", "movie", "tvshow"))
        base = {"scope": "all_categories", "tags": ["emilia_ab_11"]}

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            for bad_ps in (0, -1, 25, 201, 500, True, False, "50", 50.0, [], {}):
                resp = self._post("preview", {**base, "page_size": bad_ps})
                self.assertEqual(resp.status_code, 400, f"Expected 400 for page_size={bad_ps!r}")

        lib = [
            _em(f"m{i:03d}", "Movie", f"Film_{i:03d}", f"{self.filme}/F_{i:03d}/m.mkv", "DE-6", ["emilia"], ["Drama"])
            for i in range(120)
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            # Default / None uses MAX_BATCH_ITEMS (and respects patched MAX_BATCH_ITEMS)
            d_def = self._post("preview", base).get_json()
            self.assertEqual((d_def["summary"]["total"], d_def["summary"]["page_size"], d_def["summary"]["max_batch_items"], d_def["summary"]["truncated"]), (120, 200, 200, False))
            d_none = self._post("preview", {**base, "page_size": None}).get_json()
            self.assertEqual((d_none["summary"]["total"], d_none["summary"]["page_size"]), (120, 200))

            with patch.object(tb, "MAX_BATCH_ITEMS", 2):
                d_pat = self._post("preview", base).get_json()
                self.assertEqual((d_pat["summary"]["total"], d_pat["summary"]["page_size"], d_pat["summary"]["max_batch_items"], d_pat["summary"]["has_more"]), (2, 2, 2, True))
                d_pat50 = self._post("preview", {**base, "page_size": 50}).get_json()
                self.assertEqual((d_pat50["summary"]["total"], d_pat50["summary"]["page_size"], d_pat50["summary"]["max_batch_items"]), (2, 2, 2))

            # page_size = 50 paging across 120 items
            p0 = self._post("preview", {**base, "page_size": 50, "offset": 0}).get_json()
            p1 = self._post("preview", {**base, "page_size": 50, "offset": 50}).get_json()
            p2 = self._post("preview", {**base, "page_size": 50, "offset": 100}).get_json()
            p3 = self._post("preview", {**base, "page_size": 50, "offset": 150}).get_json()
            self.assertEqual((len(p0["items"]), p0["summary"]["page_size"], p0["summary"]["max_batch_items"], p0["summary"]["has_more"], p0["summary"]["truncated"]), (50, 50, 200, True, True))
            self.assertEqual(p0["limit_warning"], "Zeige 1–50 von 120 Titeln (Limit: 50 pro Block).")
            self.assertEqual((len(p1["items"]), p1["summary"]["has_more"], p1["limit_warning"]), (50, True, "Zeige 51–100 von 120 Titeln (Limit: 50 pro Block)."))
            self.assertEqual((len(p2["items"]), p2["summary"]["has_more"], p2["summary"]["truncated"], p2["limit_warning"]), (20, False, True, "Zeige 101–120 von 120 Titeln (Limit: 50 pro Block)."))
            self.assertEqual((len(p3["items"]), p3["summary"]["has_more"], p3["limit_warning"]), (0, False, "Zeige 0 von 120 Titeln (Limit: 50 pro Block)."))

            # page_size = 100
            p100 = self._post("preview", {**base, "page_size": 100}).get_json()
            self.assertEqual((len(p100["items"]), p100["summary"]["page_size"], p100["summary"]["max_batch_items"], p100["summary"]["has_more"]), (100, 100, 200, True))
            self.assertEqual(p100["limit_warning"], "Zeige 1–100 von 120 Titeln (Limit: 100 pro Block).")

            # apply_tags_batch ignores preview filter params & enforces hard MAX_BATCH_ITEMS = 200
            over_ids = [f"m{i:03d}" for i in range(201)]
            self.assertEqual(self._post("apply", {**base, "emby_ids": over_ids, "page_size": 50}).status_code, 400)

            written: list[str] = []
            with patch.object(
                ek.EmbyConnector,
                "add_item_tags",
                side_effect=lambda eid, t: (written.append(eid), {"ok": True, "verified": True, "emby_id": eid, "added": t, "missing": [], "tags": t})[1],
            ):
                ra = self._post("apply", {
                    **base,
                    "emby_ids": ["m090", "m119"],
                    "page_size": 50,
                    "media_type": "tvshow",
                    "include_genres": ["Animation"],
                    "exclude_genres": ["Drama"],
                    "exclude_tags": ["emilia"],
                }).get_json()
            self.assertEqual((ra["ok"], ra["summary"]["applied"], ra["summary"]["max_batch_items"], sorted(written)), (True, 2, 200, ["m090", "m119"]))


class TestE1AK2PreSliceFiltersAndAvailableAll(_TagsBatch130Base):
    def test_validation_400_for_media_type_and_list_filters(self):
        base = {"scope": "all_categories", "tags": ["emilia_ab_11"]}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            for bad_mt in ("", "  ", "series", "doku", 1, True, [], {}):
                self.assertEqual(self._post("preview", {**base, "media_type": bad_mt}).status_code, 400, f"media_type={bad_mt!r}")

            for field in ("include_genres", "exclude_genres", "exclude_tags"):
                bad_values = (
                    "Action", 123, True, {},
                    [""], ["   "], ["\x00\n\t "],
                    [123], [None], [True],
                    ["A" * 61],
                    ["Action"] * 201,
                    [f"Term_{i}" for i in range(61)],
                )
                for bad in bad_values:
                    self.assertEqual(self._post("preview", {**base, field: bad}).status_code, 400, f"{field}={bad!r}")

            # Valid boundary: 60 unique terms + duplicates up to raw length 200, 60-char term, ctrl-char cleanup & dedup
            sixty = [f"T{i:02d}" for i in range(59)] + ["B" * 60]
            with_dups = sixty + ["t00\n", " T01 "] * 50
            ok_resp = self._post("preview", {
                **base,
                "media_type": " Movie ",
                "include_genres": with_dups,
                "exclude_genres": ["Horror\x00", "horror"],
                "exclude_tags": [],
            })
            self.assertEqual(ok_resp.status_code, 200)
            s = ok_resp.get_json()["summary"]
            self.assertEqual((s["media_type_filter"], len(s["include_genres"]), s["exclude_genres"], s["exclude_tags"]), ("movie", 60, ["Horror"], []))

    def test_pre_slice_over_200_available_all_combinations_profile_gap_offline_and_readonly(self):
        # 200 filler movies ("A_000".."A_199") with FSK 0, Drama, tag "emilia" fill Block 1
        lib = [
            _em(f"a{i:03d}", "Movie", f"A_{i:03d}", f"{self.filme}/A_{i:03d}/m.mkv", "DE-0", ["emilia"], ["Drama"])
            for i in range(200)
        ] + [
            _em("z-m-anim", "Movie", "Z_AnimFilm", f"{self.filme}/ZAnim/m.mkv", "DE-12", ["gast-ok"], ["Animation", "Familie"]),
            _em("z-m-both", "Movie", "Z_AnimHorror", f"{self.filme}/ZBoth/m.mkv", "DE-12", ["gast-ok"], ["Animation", "Horror"]),
            _em("z-m-pre", "Movie", "Z_Prebooked", f"{self.filme}/ZPre/m.mkv", "DE-16", ["alt-tag", "emilia_ab_11"], ["Sci-Fi"]),
            _em("z-m-done", "Movie", "Z_AlreadyTagged", f"{self.filme}/ZDone/m.mkv", "DE-6", ["emilia_ab_11", "extra-done"], ["Dokumentation"]),
            _em("z-s-kid", "Series", "Z_KinderSerie", f"{self.serien}/ZKid", "DE-6", ["serien-tag"], ["Animation", "Kinder"]),
            _em("z-s-hor", "Series", "Z_HorrorSerie", f"{self.serien}/ZHor", "DE-16", ["emilia", "emilia_ab_11"], ["Horror"]),
        ]
        base = {"scope": "all_categories", "tags": ["emilia_ab_11"]}

        # Pre-seed a skipped item for emilia_ab_11 to verify combined skipped + Pre-Slice filters
        skipped_path = ps.get_tags_batch_skipped_file_path()
        self.assertFalse(os.path.exists(skipped_path))

        nfo_path = _wb(f"{self.filme}/OffMovie/movie.nfo", b"<movie><title>OffMovie</title><mpaa>FSK 6</mpaa><genre>Action</genre></movie>")
        nfo_before = _rb(nfo_path)

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            # 1) Unfiltered Block 1: available_genres_all & available_tags_all see items beyond pos 200; available_genres stays page-scoped
            d_all = self._post("preview", base).get_json()
            s_all = d_all["summary"]
            self.assertEqual((s_all["total"], s_all["total_found"], s_all["page_size"]), (200, 207, 200))
            self.assertEqual(s_all["available_genres"], ["Drama"])
            self.assertEqual(
                s_all["available_genres_all"],
                ["Action", "Animation", "Dokumentation", "Drama", "Familie", "Horror", "Kinder", "Sci-Fi"],
            )
            self.assertEqual(
                s_all["available_tags_all"],
                ["alt-tag", "emilia", "emilia_ab_11", "extra-done", "gast-ok", "serien-tag"],
            )

            # 2) media_type="tvshow" pulls series from pos > 200 into Block 1 while keeping available_*_all intact
            d_tv = self._post("preview", {**base, "media_type": "tvshow"}).get_json()
            self.assertEqual([i["emby_id"] for i in d_tv["items"]], ["z-s-hor", "z-s-kid"])
            self.assertEqual(
                (d_tv["summary"]["media_type_filter"], d_tv["summary"]["hidden_media_type"], d_tv["summary"]["available_genres"]),
                ("tvshow", 205, ["Animation", "Horror", "Kinder"]),
            )
            self.assertIn("Drama", d_tv["summary"]["available_genres_all"])
            self.assertIn("alt-tag", d_tv["summary"]["available_tags_all"])

            # 3) include_genres + exclude_genres (case-insensitive; exclude beats include!) pulls from pos > 200
            d_gen = self._post("preview", {
                **base,
                "include_genres": ["animation", "HORROR"],
                "exclude_genres": ["horror"],
            }).get_json()
            self.assertEqual([i["emby_id"] for i in d_gen["items"]], ["z-m-anim", "z-s-kid"])
            self.assertEqual((d_gen["summary"]["hidden_genres"], d_gen["summary"]["include_genres"], d_gen["summary"]["exclude_genres"]), (205, ["animation", "HORROR"], ["horror"]))
            self.assertIn("Horror", d_gen["summary"]["available_genres_all"])

            # 4) exclude_tags (case-insensitive) hides all 200 "emilia" movies + horror series, pulling remaining items into Block 1
            d_ext = self._post("preview", {**base, "exclude_tags": ["EMILIA"]}).get_json()
            self.assertEqual([i["emby_id"] for i in d_ext["items"]], [None, "z-m-done", "z-m-anim", "z-m-both", "z-s-kid", "z-m-pre"])
            self.assertEqual((d_ext["summary"]["hidden_excluded_tags"], d_ext["summary"]["exclude_tags"]), (201, ["EMILIA"]))
            self.assertIn("emilia", d_ext["summary"]["available_tags_all"])

            # 5) Full combination: presence_filter="missing" + fsk_filter="eq:12" + media_type="movie" + include/exclude genres + exclude_tags + page_size=50
            d_comb = self._post("preview", {
                **base,
                "presence_filter": "missing",
                "fsk_filter": "eq:12",
                "media_type": "movie",
                "include_genres": ["Animation"],
                "exclude_genres": ["Horror"],
                "exclude_tags": ["emilia"],
                "page_size": 50,
            }).get_json()
            self.assertEqual([i["emby_id"] for i in d_comb["items"]], ["z-m-anim"])
            sc = d_comb["summary"]
            self.assertEqual(
                (sc["page_size"], sc["hidden_already_present"], sc["hidden_fsk"], sc["hidden_media_type"], sc["hidden_genres"], sc["hidden_excluded_tags"]),
                (50, 3, 202, 0, 1, 0),
            )

            # 6) Combined with only_prebooked + exclude_tags + media_type
            d_pb = self._post("preview", {
                **base,
                "only_prebooked": True,
                "exclude_tags": ["emilia"],
            }).get_json()
            self.assertEqual([i["emby_id"] for i in d_pb["items"]], ["z-m-pre"])
            self.assertEqual((d_pb["summary"]["only_prebooked"], d_pb["summary"]["hidden_not_prebooked"], d_pb["summary"]["hidden_excluded_tags"]), (True, 205, 1))

            # 7) profile_gap with exclude_genres + exclude_tags + media_type preserves strict FSK gap rules
            d_gap = self._post("preview", {
                "scope": "profile_gap",
                "profile_id": "emilia11",
                "exclude_genres": ["Horror"],
                "exclude_tags": ["emilia"],
                "page_size": 50,
            }).get_json()
            self.assertEqual([i["emby_id"] for i in d_gap["items"]], ["z-m-anim", "z-s-kid"])
            sg = d_gap["summary"]
            self.assertEqual(
                (sg["page_size"], sg["gap_already_tagged"], sg["gap_excluded_above_fsk"], sg["hidden_genres"], sg["hidden_excluded_tags"]),
                (50, 3, 0, 1, 200),
            )
            self.assertIn("emilia", sg["available_tags_all"])
            self.assertIn("Horror", sg["available_genres_all"])

        # Preview remained strictly read-only: no skipped store file created, NFO untouched
        self.assertFalse(os.path.exists(skipped_path))
        self.assertEqual(_rb(nfo_path), nfo_before)

        # Combined with local skipped marker (seed skipped item then verify read-only preview combines skipped + exclude_tags)
        tb._update_skipped_store(
            lambda st: (
                st["by_tag"].setdefault("emilia_ab_11", {"tag": "emilia_ab_11", "items": {}})["items"].__setitem__(
                    "z-m-anim",
                    {"emby_id": "z-m-anim", "title": "Z_AnimFilm", "media_type": "movie", "fsk": 12, "raw_rating": "DE-12", "skipped_at": "2026-12-28T08:00:00Z"},
                ) or True,
                1,
            ),
            skipped_path,
        )
        mtime_before = os.path.getmtime(skipped_path)
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            d_skip = self._post("preview", {
                **base,
                "presence_filter": "missing",
                "include_genres": ["Animation"],
                "exclude_genres": ["Horror"],
                "exclude_tags": ["emilia"],
            }).get_json()
        self.assertEqual([i["emby_id"] for i in d_skip["items"]], ["z-s-kid"])
        self.assertEqual(d_skip["summary"]["hidden_skipped"], 1)
        self.assertEqual(os.path.getmtime(skipped_path), mtime_before)

        # Offline Emby keeps status=="error" items visible under ALL Pre-Slice filters
        off = tb.preview_tags_batch(
            {
                **base,
                "only_prebooked": True,
                "fsk_filter": "eq:12",
                "media_type": "tvshow",
                "include_genres": ["Animation"],
                "exclude_genres": ["Action"],
                "exclude_tags": ["emilia"],
                "page_size": 50,
            },
            connector=ek.NullMediaServerConnector(),
        )
        self.assertEqual(
            (
                off["summary"]["error"],
                off["summary"]["hidden_not_prebooked"],
                off["summary"]["hidden_fsk"],
                off["summary"]["hidden_media_type"],
                off["summary"]["hidden_genres"],
                off["summary"]["hidden_excluded_tags"],
                off["items"][0]["status"],
            ),
            (1, 0, 0, 0, 0, 0, "error"),
        )

    def test_e3_ak1_exclude_tags_cleans_control_chars_like_avail_tags(self):
        lib = [
            _em("m-ctrl", "Movie", "CtrlTagFilm", f"{self.filme}/Ctrl/m.mkv", "DE-6", ["emilia\x00\n", "  \x07 "], ["Familie"]),
            _em("m-clean", "Movie", "CleanFilm", f"{self.filme}/Clean/m.mkv", "DE-6", ["gast-ok"], ["Familie"]),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            resp = self._post("preview", {"scope": "all_categories", "tags": ["emilia_ab_11"], "exclude_tags": ["EMILIA"]})
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual([i["emby_id"] for i in data["items"]], ["m-clean"])
        self.assertEqual(data["summary"]["hidden_excluded_tags"], 1)
        self.assertEqual(data["summary"]["available_tags_all"], ["emilia", "gast-ok"])


class TestE1AK3Docs(unittest.TestCase):
    def test_api_md_and_roadmap_md_updated(self):
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        api_md = _rt(os.path.join(repo_root, "API.md"))
        roadmap_md = _rt(os.path.join(repo_root, "ROADMAP.md"))
        for token in (
            "page_size",
            "VALID_PAGE_SIZES",
            "media_type",
            "media_type_filter",
            "include_genres",
            "exclude_genres",
            "exclude_tags",
            "hidden_media_type",
            "hidden_genres",
            "hidden_excluded_tags",
            "available_genres_all",
            "available_tags_all",
        ):
            self.assertIn(token, api_md, f"Missing '{token}' in API.md")
        self.assertIn("## 130.", roadmap_md)
        sec130 = roadmap_md[roadmap_md.index("## 130."):]
        self.assertIn("E1 Backend", sec130)


if __name__ == "__main__":
    unittest.main()
