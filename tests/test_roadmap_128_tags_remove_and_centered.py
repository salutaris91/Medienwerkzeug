"""Unit tests for ROADMAP #128 E1: Emby Tags/Delete, NFO tags_remove, all_categories, presence_filter & remove apply."""
from __future__ import annotations

import os
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import gui.api.nas_api as nas_api
import gui.core.emby_client as ec
import gui.core.emby_connector as ek
import gui.core.nfo_mutation as nm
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


def _em(eid: str, typ: str, name: str, path: str, rat: str = "", tags=(), genres=None) -> dict:
    item = {
        "Id": eid, "Type": typ, "Name": name, "Path": path,
        "OfficialRating": rat, "TagItems": [{"Name": t} for t in tags],
    }
    if genres is not None:
        item["Genres"] = list(genres)
    return item


class TestE1AK1EmbyRemoveTags(unittest.TestCase):
    def test_line_budget_remove_readback_errors_and_null_connector(self):
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(repo_root, "gui/core/emby_connector.py"), encoding="utf-8") as fh:
            line_count = sum(1 for _ in fh)
        self.assertLessEqual(line_count, 1546, f"emby_connector.py exceeded 1546-line budget: {line_count}")

        client = MagicMock(spec=ec.EmbyClient)
        client.api_key, client.url_info = "k-128", {"host": "127.0.0.1"}
        conn = ek.EmbyConnector("http://127.0.0.1:8096", "k-128", client=client)

        # Validation guards
        for bad_id in ("", "  ", "../1", "a/b", "1?x=1", "a\nb"):
            with self.assertRaises(ec.EmbyValidationError):
                conn.remove_item_tags(bad_id, ["kind-leon"])
        for bad_tags in ("kind-leon", [123], ["x" * 61]):
            with self.assertRaises(ec.EmbyValidationError):
                conn.remove_item_tags("42", bad_tags)

        # Empty list -> no API call, skipped + verified
        empty_res = conn.remove_item_tags("42", [])
        self.assertEqual(
            empty_res,
            {"ok": True, "skipped": True, "verified": True, "emby_id": "42", "removed": [], "remaining": [], "tags": []},
        )
        client.request_json.assert_not_called()

        # Successful Tags/Delete + TagItems read-back
        def ok_del(method, ep, *, params=None, json_body=None):
            if method == "POST" and ep == "/emby/Items/42/Tags/Delete":
                self.assertEqual(json_body, {"Tags": [{"Name": "kind-leon"}]})
                return None
            if ep == "/emby/Users":
                return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            if method == "GET" and ep == "/emby/Users/adm/Items/42":
                return {"Id": "42", "TagItems": [{"Name": "foreign"}]}
            raise AssertionError(f"Unexpected call {method} {ep}")

        client.request_json.side_effect = ok_del
        ok_res = conn.remove_item_tags("42", ["kind-leon", "KIND-LEON"])
        self.assertEqual(
            ok_res,
            {"ok": True, "verified": True, "emby_id": "42", "removed": ["kind-leon"], "remaining": [], "tags": ["foreign"]},
        )

        # Read-back failure: requested tag remains in TagItems (case-insensitive)
        client.request_json.side_effect = lambda m, ep, **kw: None if m == "POST" else {
            "Id": "42", "TagItems": [{"Name": "foreign"}, {"Name": "KIND-LEON"}],
        }
        rem_res = conn.remove_item_tags("42", ["kind-leon"])
        self.assertEqual(
            (rem_res["ok"], rem_res["verified"], rem_res["remaining"], rem_res["tags"]),
            (False, False, ["kind-leon"], ["foreign", "KIND-LEON"]),
        )
        self.assertIn("kind-leon", rem_res["error"])

        # Read-back failure: invalid non-dict DTO
        client.request_json.side_effect = lambda m, ep, **kw: None if m == "POST" else "bad-dto"
        bad_dto = conn.remove_item_tags("42", ["kind-leon"])
        self.assertEqual(
            (bad_dto["ok"], bad_dto["verified"], bad_dto["remaining"], bad_dto["tags"]),
            (False, False, ["kind-leon"], []),
        )

        # Error propagation & add_item_tags backwards compatibility
        for err in (ec.EmbyConnectionError("net"), ec.EmbyAuthError("401"), ec.EmbyNotFoundError("404"), ec.EmbyHttpError(500, "500")):
            client.request_json.side_effect = err
            with self.assertRaises(type(err)):
                conn.remove_item_tags("42", ["kind-leon"])

        client.request_json.side_effect = None
        client.request_json.reset_mock()
        self.assertEqual(
            conn.add_item_tags("42", []),
            {"ok": True, "skipped": True, "verified": True, "emby_id": "42", "added": [], "missing": [], "tags": []},
        )

        # NullMediaServerConnector no-op
        null_conn = ek.NullMediaServerConnector()
        null_res = null_conn.remove_item_tags("42", ["kind-leon"])
        self.assertEqual((null_res["ok"], null_res["skipped"], null_res["verified"]), (False, True, False))


class TestE1AK2NfoTagsRemove(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.td.cleanup()

    def test_targeted_byte_accurate_remove_entities_encoding_guards_and_backups(self):
        raw = (
            b'<?xml version="1.0" encoding="ISO-8859-1"?>\r\n'
            b"<tvshow>\r\n"
            b"  <!-- <tag>kind-leon</tag> -->\r\n"
            b"  <title>Bluey</title>\r\n"
            b'  <set tmdbcolid="42">\r\n    <name>Familie</name>\r\n  </set>\r\n'
            b"  <tag>Alt</tag>\r\n"
            b"  <tag>Kids &amp; F\xfcr</tag>\r\n"
            b"  <tag>KIND-LEON</tag>\r\n"
            b"  <actor><tag>kind-leon</tag></actor>\r\n"
            b"</tvshow>\r\n"
        )
        tv_path = _wb(os.path.join(self.td.name, "Show", "tvshow.nfo"), raw)
        show_dir = os.path.dirname(tv_path)

        # Non-existent tag -> unchanged, no backup created
        ok_noop, msg_noop = nm.patch_nfo_fields(tv_path, {"tags_remove": ["nicht-da"]}, create_backup=True)
        self.assertEqual((ok_noop, msg_noop), (True, "NFO war bereits unverändert."))
        self.assertEqual(_rb(tv_path), raw)
        self.assertEqual([f for f in os.listdir(show_dir) if ".bak." in f], [])

        # Simultaneous add + remove of same tag (case-insensitive) -> rejected, untouched
        ok_both, msg_both = nm.patch_nfo_fields(
            tv_path, {"tags_add": ["Kind-Leon"], "tags_remove": ["kind-leon"]}, create_backup=True
        )
        self.assertFalse(ok_both)
        self.assertIn("gleichzeitig", msg_both)
        self.assertEqual(_rb(tv_path), raw)

        # Pre-seed 4 backups to verify MAX_NFO_BACKUPS pruning on actual write
        for idx in range(1, 5):
            _wb(f"{tv_path}.bak.20260101_00000{idx}", b"<tvshow/>")

        fp = nm.make_nfo_fingerprint(tv_path)
        ok_rem, _ = nm.patch_nfo_fields(
            tv_path,
            {"tags_remove": ["kids & f\u00fcr", "kind-leon"]},
            expected_fingerprint=fp,
            create_backup=True,
            allow_clear=False,
        )
        self.assertTrue(ok_rem)
        expected = (
            b'<?xml version="1.0" encoding="ISO-8859-1"?>\r\n'
            b"<tvshow>\r\n"
            b"  <!-- <tag>kind-leon</tag> -->\r\n"
            b"  <title>Bluey</title>\r\n"
            b'  <set tmdbcolid="42">\r\n    <name>Familie</name>\r\n  </set>\r\n'
            b"  <tag>Alt</tag>\r\n"
            b"  <actor><tag>kind-leon</tag></actor>\r\n"
            b"</tvshow>\r\n"
        )
        self.assertEqual(_rb(tv_path), expected)
        self.assertEqual(nm.extract_nfo_tags(tv_path), ["Alt"])
        self.assertLessEqual(
            len([f for f in os.listdir(show_dir) if f.startswith("tvshow.nfo.bak.")]),
            nm.MAX_NFO_BACKUPS,
        )

        # Stale fingerprint rejected with NfoConflictError
        with self.assertRaises(nm.NfoConflictError):
            nm.patch_nfo_fields(tv_path, {"tags_remove": ["Alt"]}, expected_fingerprint=fp)

        # Disjoint tags_add + tags_remove works cleanly
        ok_disj, _ = nm.patch_nfo_fields(
            tv_path, {"tags_add": ["neu"], "tags_remove": ["alt"]}, create_backup=False
        )
        self.assertTrue(ok_disj)
        self.assertEqual(nm.extract_nfo_tags(tv_path), ["neu"])

        # Root-tag guard blocks season & episodedetails
        for fn, root in (("season.nfo", "season"), ("ep.nfo", "episodedetails")):
            raw_ep = f'<?xml version="1.0" encoding="utf-8"?>\n<{root}><tag>k</tag></{root}>\n'.encode()
            ep_path = _wb(os.path.join(self.td.name, fn), raw_ep)
            ok_ep, msg_ep = nm.patch_nfo_fields(ep_path, {"tags_remove": ["k"]}, create_backup=False)
            self.assertFalse(ok_ep)
            self.assertIn(root, msg_ep)
            self.assertEqual(_rb(ep_path), raw_ep)


class _TagsBatch128Base(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.td.name)
        env = {
            "MW_SETTINGS_FILE": f"{d}/s.json", "MW_JOBS_STATE_FILE": f"{d}/j.json",
            "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/l.jsonl", "FLASK_SECRET_KEY": "r128",
        }
        self.orig = {k: os.environ.get(k) for k in (*env, "EMBY_API_KEY")}
        os.environ.update(env)
        os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self.root = d
        self.nas = f"{d}/nas"
        self.filme, self.kinder, self.serien, self.disabled_dir, self.outside = (
            f"{d}/nas/Filme", f"{d}/nas/Filme/Kinder", f"{d}/nas/Serien", f"{d}/nas/Off", f"{d}/outside"
        )
        for p in (f"{d}/in", f"{d}/out", self.filme, self.kinder, self.serien, self.disabled_dir, self.outside):
            os.makedirs(p, exist_ok=True)
        cat = lambda cid, name, sub, typ="movie", en=True: {
            "id": cid, "name": name, "nas_sub": sub, "type": typ, "enabled": en, "targets": {"nas": sub}
        }
        ps.save_settings({
            "inbox_dir": f"{d}/in", "outbox_dir": f"{d}/out", "nas_root": self.nas,
            "media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096",
            "onboarded": True, "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas, "enabled": True}],
            "sync_categories": [
                cat("cf", "Filme", "/Filme"),
                cat("ck", "Kinder", "/Filme/Kinder"),
                cat("cs", "Serien", "/Serien", "series"),
                cat("coff", "Aus", "/Off", en=False),
            ],
            "tag_profiles": [{"id": "leon", "name": "Leon", "tag": "kind-leon", "max_fsk": 6}],
            "quick_tags": ["gast-ok"],
        })
        ps.save_env_keys({"EMBY_API_KEY": "secret-128-token"})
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


class TestE1AK3ScopeAllCategoriesAndPresenceFilter(_TagsBatch128Base):
    def test_all_categories_dedup_confinement_and_validation(self):
        _wb(f"{self.kinder}/Pad/movie.nfo", b"<movie><title>Paddington</title><mpaa>FSK 0</mpaa></movie>")
        _wb(f"{self.serien}/Bluey/tvshow.nfo", b"<tvshow><title>Bluey</title><mpaa>FSK 0</mpaa></tvshow>")
        _wb(f"{self.disabled_dir}/Hidden/movie.nfo", b"<movie><title>HiddenOff</title></movie>")
        _wb(f"{self.filme}/LocalOnly/movie.nfo", b"<movie><title>LocalOnly</title></movie>")
        sym = f"{self.filme}/sym_out"
        os.symlink(self.outside, sym)
        lib = [
            _em("m1", "Movie", "Paddington", f"{self.kinder}/Pad/Pad.mkv", "DE-0", ["kind-leon"]),
            _em("s1", "Series", "Bluey", f"{self.serien}/Bluey", "DE-0", ["fremd"]),
            _em("m_off", "Movie", "HiddenOff", f"{self.disabled_dir}/Hidden/H.mkv", "DE-0", ["kind-leon"]),
            _em("m_sym", "Movie", "SymMovie", f"{sym}/S.mkv", "DE-0", ["kind-leon"]),
            _em("m_out", "Movie", "OutMovie", f"{self.outside}/O.mkv", "DE-0", ["kind-leon"]),
        ]

        # Rejects path & category_id on all_categories with 400
        for bad in (
            {"scope": "all_categories", "path": self.filme, "tags": ["kind-leon"]},
            {"scope": "all_categories", "category_id": "cf", "tags": ["kind-leon"]},
        ):
            self.assertEqual(self._post("preview", bad).status_code, 400)

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib):
            resp = self._post("preview", {"scope": "all_categories", "tags": ["kind-leon"]})
        self.assertEqual(resp.status_code, 200)
        data = resp.get_json()
        self.assertEqual(data["scope_label"], "Alle Kategorien (Bibliothek)")
        by_title = {i["title"]: i for i in data["items"]}
        self.assertEqual(sorted(by_title), ["Bluey", "LocalOnly", "Paddington"])
        self.assertEqual(by_title["Paddington"]["tags_to_remove"], ["kind-leon"])
        self.assertEqual(by_title["Bluey"]["tags_to_remove"], [])
        self.assertEqual(by_title["LocalOnly"]["tags_to_remove"], [])
        self.assertEqual(
            (data["summary"]["presence_filter"], data["summary"]["hidden_missing"], data["summary"]["removable"]),
            ("all", 0, 1),
        )

        # Only symlink category -> 403
        sym_cat = f"{self.nas}/SymCat"
        os.symlink(self.outside, sym_cat)
        cfg = ps.load_settings()
        cfg["sync_categories"] = [{"id": "csym", "name": "Sym", "nas_sub": "/SymCat", "targets": {"nas": "/SymCat"}}]
        ps.save_settings(cfg)
        self.assertEqual(self._post("preview", {"scope": "all_categories", "tags": ["kind-leon"]}).status_code, 403)

    def test_presence_filter_pre_slice_over_200_offline_and_validation(self):
        # 100 without tag ("A_...") + 105 with tag ("B_...") -> 205 total
        lib_205 = [
            _em(f"a{i:03d}", "Movie", f"A_{i:03d}", f"{self.filme}/A_{i:03d}/m.mkv", "DE-0", [])
            for i in range(100)
        ] + [
            _em(f"b{i:03d}", "Movie", f"B_{i:03d}", f"{self.filme}/B_{i:03d}/m.mkv", "DE-0", ["kind-leon"])
            for i in range(105)
        ]
        base = {"scope": "all_categories", "tags": ["kind-leon"]}

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib_205):
            # Validation: invalid presence_filter & contradictory combinations -> 400
            for bad in (
                {**base, "presence_filter": "invalid"},
                {**base, "presence_filter": ""},
                {**base, "presence_filter": True},
                {**base, "presence_filter": 1},
                {**base, "presence_filter": "all", "only_missing": True},
                {**base, "presence_filter": "present", "only_missing": True},
                {**base, "presence_filter": "missing", "only_missing": False},
            ):
                self.assertEqual(self._post("preview", bad).status_code, 400)

            # Consistent combinations accepted
            r_compat = self._post("preview", {**base, "presence_filter": "missing", "only_missing": True})
            self.assertEqual(r_compat.status_code, 200)
            dc = r_compat.get_json()
            self.assertEqual(
                (dc["summary"]["presence_filter"], dc["summary"]["total"], dc["summary"]["hidden_already_present"], dc["summary"]["hidden_missing"]),
                ("missing", 100, 105, 0),
            )

            # presence_filter="present" pre-slices before MAX_BATCH_ITEMS=200
            r_pres = self._post("preview", {**base, "presence_filter": "present"}).get_json()
            self.assertEqual(
                (
                    r_pres["summary"]["presence_filter"],
                    r_pres["summary"]["total"],
                    r_pres["summary"]["total_found"],
                    r_pres["summary"]["truncated"],
                    r_pres["summary"]["has_more"],
                    r_pres["summary"]["hidden_missing"],
                    r_pres["summary"]["hidden_already_present"],
                    r_pres["summary"]["removable"],
                    r_pres["limit_warning"],
                ),
                ("present", 105, 105, False, False, 100, 0, 105, None),
            )
            self.assertEqual((r_pres["items"][0]["title"], r_pres["items"][-1]["title"]), ("B_000", "B_104"))

            # profile_gap keeps hidden_missing == 0
            r_gap = self._post("preview", {"scope": "profile_gap", "profile_id": "leon", "presence_filter": "present"}).get_json()
            self.assertEqual((r_gap["summary"]["hidden_missing"], r_gap["summary"]["hidden_already_present"]), (0, 0))

        # Emby offline -> status="error" stays visible under presence_filter="present"
        _wb(f"{self.filme}/Off1/movie.nfo", b"<movie><title>Off1</title></movie>")
        off = tb.preview_tags_batch({**base, "presence_filter": "present"}, connector=ek.NullMediaServerConnector())
        self.assertEqual((off["summary"]["error"], off["summary"]["hidden_missing"], off["items"][0]["status"], off["items"][0]["tags_to_remove"]), (1, 0, "error", []))


class TestE1AK4ApplyRemoveAndGuards(_TagsBatch128Base):
    def test_remove_hard_guards_400_and_scope_confinement(self):
        base = {"scope": "all_categories", "tags": ["kind-leon"]}
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            for bad in (
                {**base, "emby_ids": []},
                {**base, "remove_emby_ids": []},
                {**base, "remove_emby_ids": "e1"},
                {**base, "remove_emby_ids": [""]},
                {**base, "remove_emby_ids": [123]},
                {"scope": "profile_gap", "profile_id": "leon", "remove_emby_ids": ["e1"]},
                {"scope": "all_categories", "tags": ["kind-leon", "gast-ok"], "remove_emby_ids": ["e1"]},
                {**base, "emby_ids": ["e1"], "remove_emby_ids": ["e1"]},
            ):
                self.assertEqual(self._post("apply", bad).status_code, 400, f"Expected 400 for {bad}")

            with patch.object(tb, "MAX_BATCH_ITEMS", 2):
                over = self._post("apply", {**base, "emby_ids": ["a1", "a2"], "remove_emby_ids": ["r1"]})
                self.assertEqual(over.status_code, 400)

            # Out-of-scope remove_emby_ids never call remove_item_tags
            with patch.object(ek.EmbyConnector, "remove_item_tags") as m_rem:
                res = self._post("apply", {**base, "remove_emby_ids": ["foreign-outside-id"]})
            self.assertEqual(res.status_code, 200)
            m_rem.assert_not_called()
            self.assertEqual(res.get_json()["items"], [])

    def test_combined_and_pure_remove_durability_idempotency_and_failures(self):
        m_rem_nfo = _wb(f"{self.filme}/MRem/movie.nfo", b"<movie><title>MovieRem</title><tag>fremd</tag><tag>kind-leon</tag></movie>\n")
        m_add_nfo = _wb(f"{self.filme}/MAdd/movie.nfo", b"<movie><title>MovieAdd</title></movie>\n")
        tv_dir = f"{self.serien}/Bluey"
        tv_nfo = _wb(
            f"{tv_dir}/tvshow.nfo",
            b'<?xml version="1.0" encoding="utf-8"?>\n<tvshow><!-- keep --><title>Bluey</title>\n  <tag>fremd-s</tag>\n  <tag>kind-leon</tag>\n</tvshow>\n',
        )
        s_nfo = _wb(f"{tv_dir}/S1/season.nfo", b"<season><title>S1</title></season>\n")
        e_nfo = _wb(f"{tv_dir}/S1/E1.nfo", b"<episodedetails><title>E1</title></episodedetails>\n")
        m_rem_orig, s_orig, e_orig = _rb(m_rem_nfo), _rb(s_nfo), _rb(e_nfo)

        state = {"em-rem": ["fremd", "kind-leon"], "em-add": ["fremd"], "em-tv": ["fremd-s", "kind-leon"], "em-none": ["fremd"]}
        calls = []

        def fake_req(method, ep, **kw):
            calls.append((method, ep))
            if ep == "/emby/Users":
                return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            if ep == "/emby/Items":
                return {"Items": [
                    _em("em-rem", "Movie", "MovieRem", f"{self.filme}/MRem/MRem.mkv", "DE-0", state["em-rem"]),
                    _em("em-add", "Movie", "MovieAdd", f"{self.filme}/MAdd/MAdd.mkv", "DE-0", state["em-add"]),
                    _em("em-tv", "Series", "Bluey", tv_dir, "DE-0", state["em-tv"]),
                    _em("em-none", "Movie", "AlreadyGone", f"{self.filme}/Gone/G.mkv", "DE-0", state["em-none"]),
                ]}
            if method == "POST" and ep.endswith("/Tags/Add"):
                eid = ep.split("/")[3]
                for it in (kw.get("json_body") or {}).get("Tags", []):
                    if it["Name"].casefold() not in {t.casefold() for t in state[eid]}:
                        state[eid].append(it["Name"])
                return None
            if method == "POST" and ep.endswith("/Tags/Delete"):
                eid = ep.split("/")[3]
                drop = {it["Name"].casefold() for it in (kw.get("json_body") or {}).get("Tags", [])}
                state[eid] = [t for t in state[eid] if t.casefold() not in drop]
                return None
            if method == "GET" and ep.startswith("/emby/Users/adm/Items/"):
                eid = ep.rsplit("/", 1)[-1]
                return {"Id": eid, "TagItems": [{"Name": t} for t in state[eid]]}
            raise AssertionError(f"Unexpected {method} {ep}")

        real_patch, tries = nm.patch_nfo_fields, {"n": 0}

        def flaky_patch(*a, **kw):
            tries["n"] += 1
            if tries["n"] == 1:
                raise nm.NfoConflictError("stale")
            return real_patch(*a, **kw)

        # Combined add + remove + idempotent not_present on all_categories
        with patch.object(ec.EmbyClient, "request_json", side_effect=fake_req), patch.object(tb, "patch_nfo_fields", side_effect=flaky_patch):
            d1 = self._post("apply", {
                "scope": "all_categories", "tags": ["kind-leon"],
                "emby_ids": ["em-add"], "remove_emby_ids": ["em-rem", "em-tv", "em-none"],
            }).get_json()

        self.assertEqual(
            (
                d1["ok"], d1["partial"], d1["summary"]["applied"], d1["summary"]["removed"],
                d1["summary"]["removed_nfo_warning"], d1["summary"]["not_present"],
                d1["summary"]["emby_succeeded"], d1["summary"]["nfo_synced"], tries["n"],
            ),
            (True, False, 1, 2, 0, 1, 3, 1, 2),
        )
        by_id = {r["emby_id"]: r for r in d1["items"]}
        self.assertEqual((by_id["em-rem"]["status"], by_id["em-rem"]["nfo_status"], by_id["em-rem"]["removed_tags"]), ("removed", "emby_managed", ["kind-leon"]))
        self.assertEqual((by_id["em-tv"]["status"], by_id["em-tv"]["nfo_status"], by_id["em-tv"]["removed_tags"]), ("removed", "synced", ["kind-leon"]))
        self.assertEqual((by_id["em-none"]["status"], by_id["em-none"]["emby_ok"], by_id["em-none"]["removed_tags"]), ("not_present", True, []))
        self.assertEqual((state["em-rem"], state["em-add"], state["em-tv"]), (["fremd"], ["fremd", "kind-leon"], ["fremd-s"]))
        # movie.nfo, season.nfo, E1.nfo untouched; tvshow.nfo stripped only kind-leon & preserved comment + fremd-s
        self.assertEqual((_rb(m_rem_nfo), _rb(s_nfo), _rb(e_nfo)), (m_rem_orig, s_orig, e_orig))
        self.assertIn(b"<!-- keep -->", _rb(tv_nfo))
        self.assertEqual(nm.extract_nfo_tags(tv_nfo), ["fremd-s"])
        self.assertTrue(any(f.startswith("tvshow.nfo.bak.") for f in os.listdir(tv_dir)))

        # Pure remove with emby_ids=[] (idempotent re-run) & emby_ids omitted
        calls.clear()
        with patch.object(ec.EmbyClient, "request_json", side_effect=fake_req):
            d2 = self._post("apply", {"scope": "all_categories", "tags": ["kind-leon"], "emby_ids": [], "remove_emby_ids": ["em-rem"]}).get_json()
        self.assertEqual((d2["ok"], d2["summary"]["not_present"], d2["summary"]["removed"], any(e.endswith("/Tags/Delete") for _, e in calls)), (True, 1, 0, False))

        # Partial failures: missing tvshow.nfo -> removed_nfo_warning; read-back fail & exception (sanitized) -> error
        ro_nfo = _wb(f"{self.serien}/RO/tvshow.nfo", b"<tvshow><title>RO</title><tag>kind-leon</tag></tvshow>\n")
        ro_orig = _rb(ro_nfo)
        lib_fail = [
            _em("s-miss", "Series", "NoNfoShow", f"{self.serien}/NoNfo", "DE-0", ["kind-leon"]),
            _em("s-rb", "Series", "ReadbackFail", f"{self.serien}/RO", "DE-0", ["kind-leon"]),
            _em("m-exc", "Movie", "ExcFilm", f"{self.filme}/E/E.mkv", "DE-0", ["kind-leon"]),
        ]

        def fake_remove(eid, tags):
            if eid == "s-rb":
                return {"ok": False, "verified": False, "emby_id": eid, "remaining": tags, "tags": tags, "error": "still there"}
            if eid == "m-exc":
                raise ec.EmbyConnectionError("down token=secret-128-token")
            return {"ok": True, "verified": True, "emby_id": eid, "removed": tags, "remaining": [], "tags": []}

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib_fail), \
                patch.object(ek.EmbyConnector, "remove_item_tags", side_effect=fake_remove):
            resp_p = self._post("apply", {
                "scope": "all_categories", "tags": ["kind-leon"],
                "remove_emby_ids": ["s-miss", "s-rb", "m-exc"],
            })
        self.assertNotIn("secret-128-token", resp_p.get_data(as_text=True))
        dp = resp_p.get_json()
        self.assertEqual(
            (dp["ok"], dp["partial"], dp["summary"]["removed_nfo_warning"], dp["summary"]["error"], dp["summary"]["emby_succeeded"], len(dp["failed_items"])),
            (False, True, 1, 2, 1, 3),
        )
        # Read-back failure did NOT touch tvshow.nfo
        self.assertEqual(_rb(ro_nfo), ro_orig)


class TestE1AK5Docs(unittest.TestCase):
    def test_api_md_and_roadmap_md_updated(self):
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(repo_root, "API.md"), encoding="utf-8") as fh:
            api_md = fh.read()
        with open(os.path.join(repo_root, "ROADMAP.md"), encoding="utf-8") as fh:
            roadmap_md = fh.read()
        for token in (
            "all_categories", "presence_filter", "tags_to_remove",
            "summary.hidden_missing", "removable", "remove_emby_ids",
            "removed", "removed_nfo_warning", "not_present", "1-Tag-Schranke",
        ):
            self.assertIn(token, api_md, f"Missing '{token}' in API.md")
        self.assertIn("## 128.", roadmap_md)
        sec128 = roadmap_md[roadmap_md.index("## 128."):]
        self.assertIn("- [x] **Status:** erledigt", sec128)
        self.assertIn("E1 Backend", sec128)


class TestE3AK3BackendEverydayLanguage(_TagsBatch128Base):
    def test_everyday_wording_notes_errors_and_logs(self):
        self.assertNotIn("additiv", tb.NFO_ASYMMETRY_NOTE.lower())
        self.assertIn("movie.nfo", tb.NFO_ASYMMETRY_NOTE)
        self.assertIn("tvshow.nfo", tb.NFO_ASYMMETRY_NOTE)

        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=[]):
            gap_err = self._post("apply", {"scope": "profile_gap", "profile_id": "leon", "remove_emby_ids": ["e1"]})
        self.assertEqual(gap_err.status_code, 400)
        self.assertNotIn("profile_gap", gap_err.get_json()["error"])

        _wb(f"{self.serien}/Bluey/tvshow.nfo", b"<tvshow><title>Bluey</title><tag>kind-leon</tag></tvshow>")
        lib = [
            _em("s-miss", "Series", "NoNfoShow", f"{self.serien}/NoNfo", "DE-0", ["kind-leon"]),
            _em("s-rb", "Series", "ReadbackFail", f"{self.serien}/Bluey", "DE-0", ["kind-leon"]),
        ]
        logs = []
        with patch.object(ek.EmbyConnector, "fetch_library_items_with_tags", return_value=lib), \
                patch.object(ek.EmbyConnector, "remove_item_tags", side_effect=lambda eid, tags: (
                    {"ok": False, "verified": False} if eid == "s-rb" else {"ok": True, "verified": True, "emby_id": eid, "removed": tags, "remaining": [], "tags": []}
                )), \
                patch.object(tb, "log_message", side_effect=logs.append):
            res = self._post("apply", {"scope": "all_categories", "tags": ["kind-leon"], "remove_emby_ids": ["s-miss", "s-rb"]}).get_json()
        by_id = {r["emby_id"]: r for r in res["items"]}
        self.assertEqual(by_id["s-miss"]["nfo_error"], "In Emby entfernt, aber tvshow.nfo fehlt.")
        self.assertEqual(by_id["s-rb"]["error"], "Änderung konnte in Emby nicht bestätigt werden.")
        self.assertTrue(any(m.startswith("🏷️ [Stapel-Tagging]") and "entfernt" in m and "Fehler" in m for m in logs))


class TestE4AK1AndAK3BackendFixes(_TagsBatch128Base):
    def test_strict_remove_readback_rejects_incomplete_dtos_and_protects_tvshow_nfo(self):
        client = MagicMock(spec=ec.EmbyClient)
        client.api_key, client.url_info = "k-128", {"host": "127.0.0.1"}
        conn = ek.EmbyConnector("http://127.0.0.1:8096", "k-128", client=client)

        for bad_dto in ({}, {"Id": "42"}, {"Id": "42", "TagItems": None}, {"Id": "99", "TagItems": []}):
            def _req(method, ep, *, params=None, json_body=None, _dto=bad_dto):
                if method == "POST":
                    return None
                if ep == "/emby/Users":
                    return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
                return _dto

            client.request_json.side_effect = _req
            res = conn.remove_item_tags("42", ["kind-leon"])
            self.assertEqual(
                (res["ok"], res["verified"], res["remaining"], res["tags"]),
                (False, False, ["kind-leon"], []),
                f"Expected rejection for DTO {bad_dto}",
            )
            self.assertTrue(res["error"])

        # End-to-end via apply_tags_batch: incomplete read-back DTO must NOT mutate tvshow.nfo
        tv_dir = f"{self.serien}/Bluey"
        raw_nfo = b"<tvshow><title>Bluey</title><tag>kind-leon</tag></tvshow>\n"
        tv_nfo = _wb(f"{tv_dir}/tvshow.nfo", raw_nfo)

        def fake_req(method, ep, **kw):
            if ep == "/emby/Users":
                return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            if ep == "/emby/Items":
                return {"Items": [_em("s1", "Series", "Bluey", tv_dir, "DE-0", ["kind-leon"])]}
            if method == "POST" and ep.endswith("/Tags/Delete"):
                return None
            if method == "GET" and ep == "/emby/Users/adm/Items/s1":
                return {"Id": "s1"}  # missing TagItems!
            raise AssertionError(f"Unexpected {method} {ep}")

        with patch.object(ec.EmbyClient, "request_json", side_effect=fake_req):
            resp = self._post("apply", {"scope": "all_categories", "tags": ["kind-leon"], "remove_emby_ids": ["s1"]})
        data = resp.get_json()
        self.assertEqual((data["ok"], data["summary"]["error"]), (False, 1))
        self.assertEqual(_rb(tv_nfo), raw_nfo)
        self.assertEqual([f for f in os.listdir(tv_dir) if ".bak." in f], [])

    def test_exact_emby_tag_casing_and_mirror_tvshow_nfo_remove_messages(self):
        tv_dir = f"{self.serien}/Peppa"
        tv_nfo = _wb(f"{tv_dir}/tvshow.nfo", b"<tvshow><title>Peppa</title><tag>Kind-Leon</tag></tvshow>\n")
        deleted_bodies = []

        def fake_req(method, ep, **kw):
            if ep == "/emby/Users":
                return [{"Id": "adm", "Policy": {"IsAdministrator": True}}]
            if ep == "/emby/Items":
                return {"Items": [_em("s1", "Series", "Peppa", tv_dir, "DE-0", ["Kind-Leon"])]}
            if method == "POST" and ep.endswith("/Tags/Delete"):
                deleted_bodies.append(kw.get("json_body"))
                return None
            if method == "GET" and ep == "/emby/Users/adm/Items/s1":
                return {"Id": "s1", "TagItems": []}
            raise AssertionError(f"Unexpected {method} {ep}")

        with patch.object(ec.EmbyClient, "request_json", side_effect=fake_req):
            prev = self._post("preview", {"scope": "all_categories", "tags": ["kind-leon"]}).get_json()
            self.assertEqual(prev["items"][0]["tags_to_remove"], ["Kind-Leon"])
            app = self._post("apply", {"scope": "all_categories", "tags": ["kind-leon"], "remove_emby_ids": ["s1"]}).get_json()

        self.assertEqual(deleted_bodies, [{"Tags": [{"Name": "Kind-Leon"}]}])
        self.assertEqual((app["ok"], app["items"][0]["removed_tags"], nm.extract_nfo_tags(tv_nfo)), (True, ["Kind-Leon"], []))

        # _mirror_tvshow_nfo wording for remove=True vs remove=False
        miss_rem = tb._mirror_tvshow_nfo(f"{self.serien}/Missing/tvshow.nfo", ["kind-leon"], nreal=self.nas, remove=True)
        miss_add = tb._mirror_tvshow_nfo(f"{self.serien}/Missing/tvshow.nfo", ["kind-leon"], nreal=self.nas, remove=False)
        self.assertTrue(miss_rem["nfo_error"].startswith("In Emby entfernt, aber tvshow.nfo"))
        self.assertTrue(miss_add["nfo_error"].startswith("In Emby gespeichert, aber tvshow.nfo"))
        with patch.object(tb, "patch_nfo_fields", side_effect=nm.NfoConflictError("busy")):
            conf_rem = tb._mirror_tvshow_nfo(tv_nfo, ["kind-leon"], nreal=self.nas, remove=True)
        self.assertIn("In Emby entfernt, aber tvshow.nfo-Konflikt", conf_rem["nfo_error"])
        with patch.object(tb, "patch_nfo_fields", side_effect=OSError("ro")):
            os_rem = tb._mirror_tvshow_nfo(tv_nfo, ["kind-leon"], nreal=self.nas, remove=True)
        self.assertIn("In Emby entfernt, aber tvshow.nfo:", os_rem["nfo_error"])


if __name__ == "__main__":
    unittest.main()
