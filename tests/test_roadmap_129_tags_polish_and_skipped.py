"""Backend unit & API tests for ROADMAP #129 E1: Pre-Slice filters, other_rating & skipped store."""
from __future__ import annotations

import json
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
        "Id": eid, "Type": typ, "Name": name, "Path": path,
        "OfficialRating": rat, "TagItems": [{"Name": t} for t in tags],
    }
    if genres is not None:
        item["Genres"] = list(genres)
    return item


class _TagsBatch129Base(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {
            "MW_SETTINGS_FILE": f"{d}/s.json", "MW_JOBS_STATE_FILE": f"{d}/j.json",
            "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/l.jsonl", "FLASK_SECRET_KEY": "r129",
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
            "tag_profiles": [{"id": "leon", "name": "Leon", "tag": "kind-leon", "max_fsk": 6}],
            "quick_tags": ["gast-ok"],
        })
        ps.save_env_keys({"EMBY_API_KEY": "secret-129-token"})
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

    def _post(self, ep: str, payload: dict, *, clear_rl: bool = True, headers: dict | None = None):
        if clear_rl:
            self._rl()
        return self.client.post(f"/api/nas/tags-batch/{ep}", json=payload, headers=headers or {})


class TestE1AK1PreSliceAndOtherRating(_TagsBatch129Base):
    def test_validation_other_rating_ctrl_cleanup_and_profile_gap_safety(self):
        base = {"scope": "all_categories", "tags": ["kind-leon"]}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            for bad in (
                {**base, "only_prebooked": "true"},
                {**base, "only_prebooked": 1},
                {**base, "only_prebooked": []},
                {**base, "fsk_filter": 6},
                {**base, "fsk_filter": True},
                {**base, "fsk_filter": ""},
                {**base, "fsk_filter": "eq:99"},
                {**base, "fsk_filter": "invalid"},
            ):
                self.assertEqual(self._post("preview", bad).status_code, 400, f"Expected 400 for {bad}")

        long_other = "US-CUSTOM-" + ("X" * 40)
        lib = [
            _em("m-pg", "Movie", "PGFilm", f"{self.filme}/PG/m.mkv", "PG-13\x00\n", []),
            _em("m-long", "Movie", "LongOther", f"{self.filme}/Long/m.mkv", long_other, []),
            _em("m-ctrl", "Movie", "CtrlOnly", f"{self.filme}/Ctrl/m.mkv", "\x00\x07\n ", []),
            _em("m-ok", "Movie", "KinderFilm", f"{self.filme}/Ok/m.mkv", "DE-6", []),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            prev = self._post("preview", base).get_json()
            gap = self._post("preview", {"scope": "profile_gap", "profile_id": "leon", "only_prebooked": True}).get_json()

        by_id = {it["emby_id"]: it for it in prev["items"]}
        self.assertEqual((by_id["m-pg"]["raw_rating"], by_id["m-pg"]["other_rating"], by_id["m-pg"]["missing_fsk"]), ("PG-13", True, True))
        self.assertEqual(by_id["m-pg"]["hints"][0], "Keine deutsche FSK („PG-13“) — in Emby/NFO prüfen.")
        self.assertEqual(by_id["m-long"]["hints"][0], f"Keine deutsche FSK („{long_other[:40]}…“) — in Emby/NFO prüfen.")
        self.assertEqual((by_id["m-ctrl"]["raw_rating"], by_id["m-ctrl"]["other_rating"], by_id["m-ctrl"]["missing_fsk"]), (None, False, True))
        self.assertEqual(by_id["m-ctrl"]["hints"][0], "Ohne FSK blockt Emby diesen Titel trotz Tag.")
        self.assertEqual((by_id["m-ok"]["other_rating"], by_id["m-ok"]["missing_fsk"]), (False, False))

        # profile_gap strictly excludes foreign ratings & ignores only_prebooked
        self.assertEqual([i["emby_id"] for i in gap["items"]], ["m-ok"])
        self.assertEqual(
            (gap["summary"]["gap_excluded_missing_fsk"], gap["summary"]["only_prebooked"], gap["summary"]["hidden_not_prebooked"]),
            (3, False, 0),
        )

    def test_pre_slice_over_200_totals_combined_filters_and_offline_errors(self):
        # 200 normal FSK-0 movies ("A_000".."A_199") fill Block 1; special titles sit at pos > 200 ("Z_...")
        lib = [
            _em(f"a{i:03d}", "Movie", f"A_{i:03d}", f"{self.filme}/A_{i:03d}/m.mkv", "DE-0", [])
            for i in range(200)
        ] + [
            _em("z-f6", "Movie", "Z_FSK6", f"{self.filme}/Z6/m.mkv", "DE-6", []),
            _em("z-f12", "Movie", "Z_FSK12", f"{self.filme}/Z12/m.mkv", "DE-12", ["kind-leon"]),
            _em("z-f16", "Movie", "Z_FSK16", f"{self.filme}/Z16/m.mkv", "DE-16", ["kind-leon"]),
            _em("z-f18", "Movie", "Z_FSK18", f"{self.filme}/Z18/m.mkv", "DE-18", ["kind-leon"]),
            _em("z-unr", "Movie", "Z_Unrated", f"{self.filme}/ZUnr/m.mkv", "", []),
            _em("z-oth", "Movie", "Z_Other", f"{self.filme}/ZOth/m.mkv", "TV-14", []),
        ]
        base = {"scope": "all_categories", "tags": ["kind-leon"]}

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            # Unfiltered Block 1: page counters are 0, total counters see all items beyond 200
            d_all = self._post("preview", base).get_json()
            s = d_all["summary"]
            self.assertEqual((s["total"], s["total_found"], s["prebooked"], s["missing_fsk"], s["other_rating"]), (200, 206, 0, 0, 0))
            self.assertEqual((s["prebooked_total"], s["missing_fsk_total"], s["other_rating_total"]), (3, 2, 1))

            # only_prebooked alone pulls Z_FSK12/16/18 (> max_fsk=6) into Block 1
            d_pre = self._post("preview", {**base, "only_prebooked": True}).get_json()
            self.assertEqual([i["emby_id"] for i in d_pre["items"]], ["z-f12", "z-f16", "z-f18"])
            self.assertEqual(
                (d_pre["summary"]["only_prebooked"], d_pre["summary"]["hidden_not_prebooked"], d_pre["summary"]["prebooked_total"]),
                (True, 203, 3),
            )

            # Combined only_prebooked + exact fsk_filter="eq:16"
            d_comb = self._post("preview", {**base, "only_prebooked": True, "fsk_filter": "eq:16"}).get_json()
            self.assertEqual([i["emby_id"] for i in d_comb["items"]], ["z-f16"])
            self.assertEqual(
                (d_comb["summary"]["only_prebooked"], d_comb["summary"]["fsk_filter"], d_comb["summary"]["hidden_not_prebooked"], d_comb["summary"]["hidden_fsk"], d_comb["summary"]["prebooked_total"]),
                (True, "eq:16", 203, 2, 3),
            )

            # Exact, max, unrated, other, missing FSK filters pre-slice before 200
            cases = [
                ("eq:6", ["z-f6"]),
                ("eq:18", ["z-f18"]),
                ("unrated", ["z-unr"]),
                ("other", ["z-oth"]),
                ("missing", ["z-oth", "z-unr"]),
                ("0", [f"a{i:03d}" for i in range(200)]),
            ]
            for flt, expected_ids in cases:
                d_flt = self._post("preview", {**base, "fsk_filter": flt}).get_json()
                self.assertEqual([i["emby_id"] for i in d_flt["items"]], expected_ids, f"fsk_filter={flt}")

            # profile_gap supports fsk_filter ("eq:6" picks only FSK 6 out of FSK 0 + FSK 6 gap)
            d_gap = self._post("preview", {"scope": "profile_gap", "profile_id": "leon", "fsk_filter": "eq:6"}).get_json()
            self.assertEqual([i["emby_id"] for i in d_gap["items"]], ["z-f6"])
            self.assertEqual((d_gap["summary"]["fsk_filter"], d_gap["summary"]["hidden_fsk"]), ("eq:6", 200))

        # Offline Emby keeps status="error" visible under only_prebooked + fsk_filter
        _wb(f"{self.filme}/Off1/movie.nfo", b"<movie><title>Off1</title></movie>")
        off = tb.preview_tags_batch({**base, "only_prebooked": True, "fsk_filter": "eq:16"}, connector=ek.NullMediaServerConnector())
        self.assertEqual(
            (off["summary"]["error"], off["summary"]["hidden_not_prebooked"], off["summary"]["hidden_fsk"], off["items"][0]["status"]),
            (1, 0, 0, "error"),
        )


class TestE1AK2SkippedStorePersistence(_TagsBatch129Base):
    def test_readonly_fallback_atomic_bak_protection_oserror_and_eviction(self):
        # Lock is re-entrant RLock & path uses MW_DATA_DIR
        store_path = ps.get_tags_batch_skipped_file_path()
        self.assertEqual(store_path, os.path.join(self.root, "tags_batch_skipped.json"))
        with ps.tags_batch_skipped_lock:
            with ps.tags_batch_skipped_lock:
                self.assertFalse(os.path.exists(store_path))

        # Missing file -> empty store, no disk write
        self.assertEqual(tb._read_skipped_store_readonly(store_path), {"version": 1, "by_tag": {}})
        self.assertFalse(os.path.exists(store_path))

        # No-op update does NOT touch disk
        res_noop = tb._update_skipped_store(lambda st: (False, "unchanged"), store_path)
        self.assertEqual(res_noop, "unchanged")
        self.assertFalse(os.path.exists(store_path))

        # Valid write + second write creates .bak and cleans .tmp
        def _seed(st):
            st["by_tag"]["kind-leon"] = {
                "tag": "Kind-Leon",
                "items": {
                    "e1": {"emby_id": "e1", "title": "A\x00" + ("T" * 250), "media_type": "movie", "fsk": 12, "raw_rating": "PG-13\x07" + ("R" * 50), "skipped_at": "2026-12-27T10:00:00Z"},
                },
            }
            return True, 1

        tb._update_skipped_store(_seed, store_path)
        self.assertTrue(os.path.isfile(store_path))
        self.assertFalse(os.path.exists(store_path + ".tmp"))
        self.assertFalse(os.path.exists(store_path + ".bak"))

        # Normalize sanitizes title <= 200, raw_rating <= 40, control chars stripped
        loaded = tb._read_skipped_store_readonly(store_path)
        it1 = loaded["by_tag"]["kind-leon"]["items"]["e1"]
        self.assertLessEqual(len(it1["title"]), 200)
        self.assertNotIn("\x00", it1["title"])
        self.assertLessEqual(len(it1["raw_rating"]), 40)
        self.assertNotIn("\x07", it1["raw_rating"])

        # Second write backs up valid dict to .bak
        def _add_e2(st):
            st["by_tag"]["kind-leon"]["items"]["e2"] = {
                "emby_id": "e2", "title": "Zwei", "media_type": "tvshow", "fsk": None, "raw_rating": "TV-14", "skipped_at": "2026-12-27T11:00:00Z"
            }
            return True, 1

        tb._update_skipped_store(_add_e2, store_path)
        self.assertTrue(os.path.isfile(store_path + ".bak"))
        bak_bytes = _rb(store_path + ".bak")

        # Corrupt primary JSON & non-dict JSON -> strict read-only fallback to .bak (NEVER overwrites primary or .bak!)
        for bad_payload in (b"{broken json", b"[]", b'"bad"', b"123"):
            with open(store_path, "wb") as fh:
                fh.write(bad_payload)
            with patch.object(tb.shutil, "copy2") as m_cp:
                fb = tb._read_skipped_store_readonly(store_path)
            m_cp.assert_not_called()
            self.assertIn("e1", fb["by_tag"]["kind-leon"]["items"])
            self.assertEqual(_rb(store_path), bad_payload)

        # Updating when primary is non-dict must NOT overwrite healthy .bak with garbage!
        with open(store_path, "wb") as fh:
            fh.write(b"[]")
        tb._update_skipped_store(lambda st: (True, None), store_path)
        self.assertEqual(_rb(store_path + ".bak"), bak_bytes)

        # OSError during atomic replace propagates visibly & cleans .tmp
        with patch("os.replace", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                tb._update_skipped_store(lambda st: (True, None), store_path)
        self.assertFalse(os.path.exists(store_path + ".tmp"))

        # Deterministic eviction for MAX_SKIPPED_PER_TAG and MAX_SKIPPED_TAGS
        with patch.object(tb, "MAX_SKIPPED_PER_TAG", 2), patch.object(tb, "MAX_SKIPPED_TAGS", 2):
            def _overflow(st):
                st["by_tag"] = {
                    "t_old": {"tag": "t_old", "items": {"o1": {"emby_id": "o1", "title": "O1", "media_type": "movie", "fsk": 0, "raw_rating": None, "skipped_at": "2026-01-01T00:00:00Z"}}},
                    "t_mid": {"tag": "t_mid", "items": {"m1": {"emby_id": "m1", "title": "M1", "media_type": "movie", "fsk": 0, "raw_rating": None, "skipped_at": "2026-06-01T00:00:00Z"}}},
                    "t_new": {
                        "tag": "t_new",
                        "items": {
                            "n1": {"emby_id": "n1", "title": "N1", "media_type": "movie", "fsk": 0, "raw_rating": None, "skipped_at": "2026-12-01T00:00:00Z"},
                            "n2": {"emby_id": "n2", "title": "N2", "media_type": "movie", "fsk": 0, "raw_rating": None, "skipped_at": "2026-12-02T00:00:00Z"},
                            "n3": {"emby_id": "n3", "title": "N3", "media_type": "movie", "fsk": 0, "raw_rating": None, "skipped_at": "2026-12-03T00:00:00Z"},
                        },
                    },
                }
                return True, None

            tb._update_skipped_store(_overflow, store_path)
            ev = tb._read_skipped_store_readonly(store_path)
            self.assertEqual(sorted(ev["by_tag"].keys()), ["t_mid", "t_new"])
            self.assertEqual(sorted(ev["by_tag"]["t_new"]["items"].keys()), ["n2", "n3"])


class TestE1AK3SkippedIntegrationPreviewAndApply(_TagsBatch129Base):
    def test_apply_skipped_validation_skip_only_no_all_add_profile_gap_and_auto_cleanup(self):
        m1_nfo = _wb(f"{self.filme}/M1/movie.nfo", b"<movie><title>Film 1</title><mpaa>FSK 6</mpaa></movie>\n")
        m2_nfo = _wb(f"{self.filme}/M2/movie.nfo", b"<movie><title>Film 2</title><mpaa>FSK 6</mpaa></movie>\n")
        m1_orig, m2_orig = _rb(m1_nfo), _rb(m2_nfo)
        lib = [
            _em("e1", "Movie", "Film 1", f"{self.filme}/M1/M1.mkv", "DE-6", []),
            _em("e2", "Movie", "Film 2", f"{self.filme}/M2/M2.mkv", "DE-6", []),
            _em("e3", "Movie", "Film 3", f"{self.filme}/M3/M3.mkv", "DE-6", ["kind-leon"]),
        ]
        base = {"scope": "all_categories", "tags": ["kind-leon"]}

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            # Validation 400 guards
            for bad in (
                {**base, "emby_ids": []},
                {**base, "skipped_emby_ids": []},
                {**base, "skipped_emby_ids": "e1"},
                {**base, "skipped_emby_ids": [""]},
                {**base, "skipped_emby_ids": [123]},
                {"scope": "all_categories", "tags": ["kind-leon", "gast-ok"], "skipped_emby_ids": ["e1"]},
                {**base, "emby_ids": ["e1"], "skipped_emby_ids": ["e1"]},
                {**base, "remove_emby_ids": ["e3"], "skipped_emby_ids": ["e3"]},
            ):
                self.assertEqual(self._post("apply", bad).status_code, 400, f"Expected 400 for {bad}")

            with patch.object(tb, "MAX_BATCH_ITEMS", 2):
                self.assertEqual(self._post("apply", {**base, "skipped_emby_ids": ["e1", "e2", "e3"]}).status_code, 400)
                self.assertEqual(self._post("apply", {**base, "skipped_emby_ids": ["e1"] * 9}).status_code, 400)
                self.assertEqual(self._post("apply", {**base, "emby_ids": ["e1", "e2"], "remove_emby_ids": ["e3"]}).status_code, 400)

            # Skip-only apply on profile_gap (NO emby_ids!): must NOT legacy-all-add, 0 Emby/NFO writes, ignores non-will_add/unknown IDs
            with patch.object(ek.EmbyConnector, "add_item_tags") as m_add, \
                    patch.object(ek.EmbyConnector, "remove_item_tags") as m_rem:
                resp = self._post("apply", {"scope": "profile_gap", "profile_id": "leon", "skipped_emby_ids": ["e2", "e3", "unknown-id"]})
            self.assertEqual(resp.status_code, 200)
            m_add.assert_not_called()
            m_rem.assert_not_called()
            d_skip = resp.get_json()
            self.assertEqual((d_skip["ok"], d_skip["items"], d_skip["summary"]["skipped_recorded"]), (True, [], 1))
            self.assertEqual((_rb(m1_nfo), _rb(m2_nfo)), (m1_orig, m2_orig))

            # Preview on profile_gap & missing hides e2; present & all keep hidden_skipped == 0; 2 tags hide skipped_items
            p_gap = self._post("preview", {"scope": "profile_gap", "profile_id": "leon"}).get_json()
            self.assertEqual([i["emby_id"] for i in p_gap["items"]], ["e1"])
            self.assertEqual((p_gap["summary"]["hidden_skipped"], p_gap["summary"]["skipped_total_for_tag"]), (1, 1))
            self.assertEqual([s["emby_id"] for s in p_gap["skipped_items"]], ["e2"])

            p_pres = self._post("preview", {**base, "presence_filter": "present"}).get_json()
            self.assertEqual((p_pres["summary"]["hidden_skipped"], p_pres["summary"]["skipped_total_for_tag"]), (0, 1))
            p_multi = self._post("preview", {"scope": "all_categories", "tags": ["kind-leon", "gast-ok"], "presence_filter": "missing"}).get_json()
            self.assertEqual((p_multi["skipped_items"], p_multi["summary"]["skipped_total_for_tag"], p_multi["summary"]["hidden_skipped"]), ([], 0, 0))

            # Apply on profile_gap with previously skipped e2 (apply_skipped_filter=False!) tags e2 & auto-cleans store!
            with patch.object(ek.EmbyConnector, "add_item_tags", return_value={"ok": True, "verified": True, "added": ["kind-leon"], "tags": ["kind-leon"]}):
                d_tag = self._post("apply", {"scope": "profile_gap", "profile_id": "leon", "emby_ids": ["e2"]}).get_json()
            self.assertEqual((d_tag["ok"], d_tag["summary"]["applied"], d_tag["summary"]["skipped_recorded"]), (True, 1, 0))
            self.assertEqual(tb._read_skipped_store_readonly()["by_tag"], {})

    def test_preview_readonly_over_200_shift_already_present_exclusion_and_oserror_propagation(self):
        # 202 ungetaggte Filme: A_000 & A_001 skipped -> A_200 & A_201 move into Block 1!
        lib = [
            _em(f"id{i:03d}", "Movie", f"A_{i:03d}", f"{self.filme}/A_{i:03d}/m.mkv", "DE-6", ["kind-leon"] if i == 202 else [])
            for i in range(203)
        ]
        # Pre-seed skipped store with id000, id001, and id202 (which is now already_present in Emby!)
        store_path = ps.get_tags_batch_skipped_file_path()
        seed_data = {
            "version": 1,
            "by_tag": {
                "kind-leon": {
                    "tag": "kind-leon",
                    "items": {
                        "id000": {"emby_id": "id000", "title": "A_000", "media_type": "movie", "fsk": 6, "raw_rating": "DE-6", "skipped_at": "2026-12-27T10:00:00Z"},
                        "id001": {"emby_id": "id001", "title": "A_001", "media_type": "movie", "fsk": 6, "raw_rating": "DE-6", "skipped_at": "2026-12-27T10:01:00Z"},
                        "id202": {"emby_id": "id202", "title": "A_202", "media_type": "movie", "fsk": 6, "raw_rating": "DE-6", "skipped_at": "2026-12-27T10:02:00Z"},
                    },
                }
            },
        }
        with open(store_path + ".bak", "w", encoding="utf-8") as fh:
            json.dump(seed_data, fh)
        with open(store_path, "wb") as fh:
            fh.write(b"NOT_JSON")

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            prev = self._post("preview", {"scope": "all_categories", "tags": ["kind-leon"], "presence_filter": "missing"}).get_json()
        # Primary corrupt file untouched by preview!
        self.assertEqual(_rb(store_path), b"NOT_JSON")
        self.assertEqual((prev["summary"]["total"], prev["summary"]["total_found"], prev["summary"]["hidden_skipped"]), (200, 200, 2))
        self.assertEqual((prev["items"][0]["emby_id"], prev["items"][-1]["emby_id"]), ("id002", "id201"))
        # id202 (already_present) excluded from skipped_items (both in missing and in profile_gap!)
        self.assertEqual([s["emby_id"] for s in prev["skipped_items"]], ["id000", "id001"])
        self.assertEqual(prev["summary"]["skipped_total_for_tag"], 2)
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            p_gap = self._post("preview", {"scope": "profile_gap", "profile_id": "leon"}).get_json()
        self.assertEqual([s["emby_id"] for s in p_gap["skipped_items"]], ["id000", "id001"])
        self.assertEqual((p_gap["summary"]["hidden_skipped"], p_gap["summary"]["skipped_total_for_tag"]), (2, 2))

        # Offline Emby preview still returns local skipped_items read-only with hidden_skipped == 0
        _wb(f"{self.filme}/Off1/movie.nfo", b"<movie><title>Off1</title></movie>")
        off = tb.preview_tags_batch({"scope": "all_categories", "tags": ["kind-leon"], "presence_filter": "missing"}, connector=ek.NullMediaServerConnector())
        self.assertEqual((off["summary"]["hidden_skipped"], off["summary"]["skipped_total_for_tag"], len(off["skipped_items"])), (0, 3, 3))

        # OSError propagation on apply: skip-only -> 500; combined add+skip -> ok=False + skipped_error
        small_lib = [
            _em("e1", "Movie", "Eins", f"{self.filme}/E1/m.mkv", "DE-6", []),
            _em("e2", "Movie", "Zwei", f"{self.filme}/E2/m.mkv", "DE-6", []),
        ]
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=small_lib), \
                patch.object(tb, "_update_skipped_store", side_effect=OSError("readonly fs")):
            r_only = self._post("apply", {"scope": "all_categories", "tags": ["kind-leon"], "skipped_emby_ids": ["e2"]})
            self.assertEqual(r_only.status_code, 500)
            self.assertFalse(r_only.get_json()["ok"])

            with patch.object(ek.EmbyConnector, "add_item_tags", return_value={"ok": True, "verified": True, "added": ["kind-leon"], "tags": ["kind-leon"]}):
                r_comb = self._post("apply", {"scope": "all_categories", "tags": ["kind-leon"], "emby_ids": ["e1"], "skipped_emby_ids": ["e2"]})
            self.assertEqual(r_comb.status_code, 200)
            dc = r_comb.get_json()
            self.assertEqual((dc["ok"], dc["partial"], dc["summary"]["applied"]), (False, True, 1))
            self.assertIn("Übersprungen-Merker", dc.get("skipped_error", ""))


class TestE1AK4RestoreEndpoint(_TagsBatch129Base):
    def test_restore_validation_atomic_noop_oserror_csrf_auth_and_rate_limit(self):
        store_path = ps.get_tags_batch_skipped_file_path()
        # Validation 400 cases
        for bad in (
            {},
            {"tag": ""},
            {"tag": "   "},
            {"tag": 123, "restore_all": True},
            {"tag": "bad\x00tag", "restore_all": True},
            {"tag": "kind-leon"},
            {"tag": "kind-leon", "restore_all": False},
            {"tag": "kind-leon", "restore_all": "yes"},
            {"tag": "kind-leon", "restore_all": True, "emby_ids": ["e1"]},
            {"tag": "kind-leon", "emby_ids": []},
            {"tag": "kind-leon", "emby_ids": "e1"},
            {"tag": "kind-leon", "emby_ids": [""]},
            {"tag": "kind-leon", "emby_ids": [123]},
            {"tag": "kind-leon", "emby_ids": [f"e{i}" for i in range(501)]},
            {"tag": "kind-leon", "emby_ids": ["e1"] * 2001},
        ):
            self.assertEqual(self._post("skipped/restore", bad).status_code, 400, f"Expected 400 for {bad}")

        # No-op restore when empty -> 200, restored=0, NO file created on disk
        r_noop = self._post("skipped/restore", {"tag": "kind-leon", "emby_ids": ["e1"]})
        self.assertEqual(r_noop.status_code, 200)
        self.assertEqual(r_noop.get_json(), {"ok": True, "tag": "kind-leon", "restored": 0, "remaining": 0, "skipped_items": []})
        self.assertFalse(os.path.exists(store_path))

        # Seed 3 entries for kind-leon
        def _seed(st):
            st["by_tag"]["kind-leon"] = {
                "tag": "kind-leon",
                "items": {
                    "e2": {"emby_id": "e2", "title": "Beta", "media_type": "movie", "fsk": 6, "raw_rating": "DE-6", "skipped_at": "2026-12-27T10:00:00Z"},
                    "e1": {"emby_id": "e1", "title": "Alpha", "media_type": "tvshow", "fsk": None, "raw_rating": "PG-13", "skipped_at": "2026-12-27T10:01:00Z"},
                    "e3": {"emby_id": "e3", "title": "Gamma", "media_type": "movie", "fsk": None, "raw_rating": None, "skipped_at": "2026-12-27T10:02:00Z"},
                },
            }
            return True, None

        tb._update_skipped_store(_seed, store_path)

        # Restore single item (with restore_all=False allowed) -> 2 remaining sorted deterministically, .bak created, 0 Emby calls
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags") as m_emby:
            r1 = self._post("skipped/restore", {"tag": "Kind-Leon", "restore_all": False, "emby_ids": ["e2", "missing"]})
        m_emby.assert_not_called()
        self.assertEqual(r1.status_code, 200)
        d1 = r1.get_json()
        self.assertEqual((d1["ok"], d1["restored"], d1["remaining"]), (True, 1, 2))
        self.assertEqual([i["emby_id"] for i in d1["skipped_items"]], ["e1", "e3"])
        self.assertEqual((d1["skipped_items"][0]["other_rating"], d1["skipped_items"][1]["other_rating"]), (True, False))
        self.assertTrue(os.path.isfile(store_path + ".bak"))

        # Restore all removes tag bucket cleanly
        r_all = self._post("skipped/restore", {"tag": "kind-leon", "restore_all": True})
        self.assertEqual(r_all.status_code, 200)
        self.assertEqual(r_all.get_json(), {"ok": True, "tag": "kind-leon", "restored": 2, "remaining": 0, "skipped_items": []})
        self.assertEqual(tb._read_skipped_store_readonly(store_path)["by_tag"], {})

        # OSError -> HTTP 500
        with patch.object(tb, "_update_skipped_store", side_effect=OSError("io fail")):
            self.assertEqual(self._post("skipped/restore", {"tag": "kind-leon", "restore_all": True}).status_code, 500)

        # Cross-Site CSRF check -> 403
        r_csrf = self._post("skipped/restore", {"tag": "kind-leon", "restore_all": True}, headers={"Sec-Fetch-Site": "cross-site"})
        self.assertEqual(r_csrf.status_code, 403)

        # Dedicated rate limit: 15/60s -> 16th returns 429
        self._rl()
        for _ in range(15):
            self.assertEqual(self._post("skipped/restore", {"tag": "kind-leon", "restore_all": True}, clear_rl=False).status_code, 200)
        self.assertEqual(self._post("skipped/restore", {"tag": "kind-leon", "restore_all": True}, clear_rl=False).status_code, 429)

        # Auth check when password_hash is set -> 401
        cfg = ps.load_settings()
        cfg["password_hash"] = "pbkdf2:sha256:600000$salt$hash"
        ps.save_settings(cfg)
        self.assertEqual(self._post("skipped/restore", {"tag": "kind-leon", "restore_all": True}).status_code, 401)


class TestE1AK5Docs(unittest.TestCase):
    def test_api_md_and_roadmap_md_updated(self):
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        api_md = _rt(os.path.join(repo_root, "API.md"))
        roadmap_md = _rt(os.path.join(repo_root, "ROADMAP.md"))
        for token in (
            "only_prebooked", "fsk_filter", "other_rating",
            "prebooked_total", "missing_fsk_total", "other_rating_total",
            "hidden_not_prebooked", "hidden_fsk", "hidden_skipped", "skipped_total_for_tag",
            "skipped_items", "skipped_emby_ids", "skipped_recorded",
            "POST /api/nas/tags-batch/skipped/restore", "restore_all",
        ):
            self.assertIn(token, api_md, f"Missing '{token}' in API.md")
        self.assertIn("## 129.", roadmap_md)
        sec129 = roadmap_md[roadmap_md.index("## 129."):]
        self.assertIn("E1 Backend", sec129)
        self.assertIn("- [x] **Status:** erledigt", sec129)


if __name__ == "__main__":
    unittest.main()
