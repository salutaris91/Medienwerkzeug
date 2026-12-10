import json
import os
import shutil
import stat
import tempfile
import unittest
import uuid
import xml.etree.ElementTree as ET
from unittest.mock import patch

import gui.core.collections as collections_store
import gui.core.persistence as persistence
import gui.mw_metadata as mw_metadata
import gui.workers.processor as processor
from gui.core.nfo_mutation import (
    MAX_NFO_BACKUPS,
    extract_nfo_collections,
    patch_nfo_fields,
)


class _BaseCollectionsTestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.orig_env = {
            k: os.environ.get(k)
            for k in (
                "MW_SETTINGS_FILE",
                "MW_JOBS_STATE_FILE",
                "MW_ENV_FILE",
                "MW_DATA_DIR",
                "MW_ACTION_LOG_FILE",
                "FLASK_SECRET_KEY",
            )
        }
        os.environ["MW_SETTINGS_FILE"] = os.path.join(self.temp_dir.name, "settings.json")
        os.environ["MW_JOBS_STATE_FILE"] = os.path.join(self.temp_dir.name, "jobs_state.json")
        os.environ["MW_ENV_FILE"] = os.path.join(self.temp_dir.name, ".env")
        os.environ["MW_DATA_DIR"] = self.temp_dir.name
        os.environ["MW_ACTION_LOG_FILE"] = os.path.join(self.temp_dir.name, "action_log.jsonl")
        os.environ["FLASK_SECRET_KEY"] = "test-secret-112"

        persistence._cached_settings = None
        persistence._cached_settings_path = None
        persistence._MOCK_SETTINGS = None

        self.inbox_dir = os.path.join(self.temp_dir.name, "inbox")
        self.outbox_dir = os.path.join(self.temp_dir.name, "outbox")
        self.nas_root = os.path.join(self.temp_dir.name, "nas")
        self.trash_dir = os.path.join(self.temp_dir.name, "_trash")
        for d in (self.inbox_dir, self.outbox_dir, self.nas_root, self.trash_dir):
            os.makedirs(d, exist_ok=True)

        persistence.save_settings(
            {
                "inbox_dir": self.inbox_dir,
                "outbox_dir": self.outbox_dir,
                "nas_root": self.nas_root,
                "media_server": "emby",
                "onboarded": True,
                "password_hash": "",
                "storage_targets": [
                    {"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}
                ],
                "sync_categories": [
                    {"id": "1", "name": "Filme", "nas_sub": "/Filme", "targets": {"nas": "/Filme"}},
                    {"id": "2", "name": "Serien", "nas_sub": "/Serien", "targets": {"nas": "/Serien"}},
                    {"id": "3", "name": "Einzel-Dokus", "nas_sub": "/Dokus", "targets": {"nas": "/Dokus"}},
                ],
            }
        )
        from gui.main import app

        self.client = app.test_client()

    def tearDown(self):
        for k, v in self.orig_env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        persistence._cached_settings = None
        persistence._cached_settings_path = None
        self.temp_dir.cleanup()

    def _write_file(self, path: str, content: str) -> str:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(content)
        return path


class TestCollectionsStoreAndApi(_BaseCollectionsTestCase):
    """E1-AK1: Hardened store, schema/Protocol, CSRF-safe REST API, rename/delete & promotion."""

    def test_crud_schema_validation_protocol_and_sorting(self):
        # MediaServerConnector protocol runtime check
        class _DummyConnector:
            connector_id = "emby"

            def sync_collection(self, collection):
                return {"ok": True}

            def delete_collection(self, collection):
                return {"ok": True}

            def health_check(self):
                return {"ok": True}

        self.assertIsInstance(_DummyConnector(), collections_store.MediaServerConnector)

        r1 = self.client.post(
            "/api/collections",
            json={"name": "  James Bond-Reihe\x00  ", "description": "Alle 007-Filme", "tmdb_collection_id": "645"},
        )
        self.assertEqual(r1.status_code, 201)
        c1 = r1.get_json()["collection"]
        self.assertRegex(c1["id"], collections_store.UUID_V4_RE)
        self.assertEqual(c1["name"], "James Bond-Reihe")
        self.assertEqual(c1["description"], "Alle 007-Filme")
        self.assertEqual(c1["tmdb_collection_id"], "645")
        self.assertIsNone(c1["emby_id"])
        self.assertEqual(c1["sync_state"], "local")
        self.assertEqual(c1["connector_hint"], "")
        self.assertIsNone(c1["cover_artwork_id"])
        self.assertIsNone(c1["backdrop_artwork_id"])
        self.assertEqual(c1["items"], [])

        # Directory permission 0o700
        col_dir = collections_store.get_collections_dir_path()
        self.assertEqual(stat.S_IMODE(os.stat(col_dir).st_mode), 0o700)

        # Case-insensitive collision -> 409
        r_dup = self.client.post("/api/collections", json={"name": "james bond-reihe"})
        self.assertEqual(r_dup.status_code, 409)

        # Idempotent if_exists="return" by tmdb_collection_id & by name with backfill
        r_idem = self.client.post(
            "/api/collections",
            json={"name": "007 Alternativ", "tmdb_collection_id": "645", "if_exists": "return"},
        )
        self.assertEqual(r_idem.status_code, 200)
        self.assertEqual(r_idem.get_json()["collection"]["id"], c1["id"])

        r2 = self.client.post("/api/collections", json={"name": "Sci-Fi Klassiker"})
        self.assertEqual(r2.status_code, 201)
        c2 = r2.get_json()["collection"]
        r2_backfill = self.client.post(
            "/api/collections",
            json={"name": "sci-fi klassiker", "tmdb_collection_id": "9988", "if_exists": "return"},
        )
        self.assertEqual(r2_backfill.status_code, 200)
        self.assertEqual(r2_backfill.get_json()["collection"]["id"], c2["id"])
        self.assertEqual(r2_backfill.get_json()["collection"]["tmdb_collection_id"], "9988")

        # GET /api/collections sorted by updated_at desc
        r_list = self.client.get("/api/collections")
        self.assertEqual(r_list.status_code, 200)
        names = [c["name"] for c in r_list.get_json()["collections"]]
        self.assertEqual(names, ["Sci-Fi Klassiker", "James Bond-Reihe"])

        # Validation errors -> 400
        for bad_payload in (
            {"name": "   "},
            {"name": "x" * 201},
            {"name": "Ok", "description": "d" * 2001},
            {"name": "Ok", "tmdb_collection_id": "abc123"},
        ):
            self.assertEqual(self.client.post("/api/collections", json=bad_payload).status_code, 400)

    def test_uuid_confinement_path_traversal_patch_405_and_bak_recovery(self):
        # Invalid UUID / traversal attempts -> 400 without touching filesystem
        for bad_id in (
            "../../settings",
            "..%2F..%2Fsettings",
            "not-a-uuid",
            str(uuid.uuid4()).upper(),
            "00000000-0000-1000-8000-000000000000",  # UUID v1, not v4
        ):
            self.assertEqual(self.client.put(f"/api/collections/{bad_id}", json={"name": "X"}).status_code, 400)
            self.assertEqual(self.client.delete(f"/api/collections/{bad_id}").status_code, 400)

        # Unknown valid UUID -> 404
        missing_uuid = str(uuid.uuid4())
        self.assertEqual(self.client.put(f"/api/collections/{missing_uuid}", json={"name": "X"}).status_code, 404)
        self.assertEqual(self.client.delete(f"/api/collections/{missing_uuid}").status_code, 404)

        # PATCH must be rejected with 405 (CSRF whitelist only covers POST/PUT/DELETE)
        created = self.client.post("/api/collections", json={"name": "Bond"}).get_json()["collection"]
        cid = created["id"]
        self.assertEqual(self.client.patch("/api/collections", json={"name": "X"}).status_code, 405)
        self.assertEqual(self.client.patch(f"/api/collections/{cid}", json={"name": "X"}).status_code, 405)

        # Atomic write creates .bak on update and recovers if primary .json is corrupted
        r_upd = self.client.put(f"/api/collections/{cid}", json={"description": "V2"})
        self.assertEqual(r_upd.status_code, 200)
        json_path = os.path.join(collections_store.get_collections_dir_path(), f"{cid}.json")
        bak_path = json_path + ".bak"
        self.assertTrue(os.path.isfile(bak_path))

        # Corrupt primary file -> read falls back to .bak
        with open(json_path, "w", encoding="utf-8") as fh:
            fh.write("{corrupt-json")
        recovered = collections_store.get_collection(cid)
        self.assertEqual(recovered["name"], "Bond")

    def test_rename_delete_reverse_index_promotion_and_outbox_cleanup(self):
        c_bond = self.client.post("/api/collections", json={"name": "James Bond", "tmdb_collection_id": "645"}).get_json()["collection"]
        c_fav = self.client.post("/api/collections", json={"name": "Favoriten"}).get_json()["collection"]

        outbox_nfo = self._write_file(
            os.path.join(self.outbox_dir, "Filme", "Skyfall (2012)", "Skyfall (2012).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Skyfall</title>\n'
            '  <set tmdbcolid="645">\n    <name>James Bond</name>\n  </set>\n'
            '  <set>\n    <name>Favoriten</name>\n  </set>\n</movie>\n',
        )
        nas_nfo = self._write_file(
            os.path.join(self.nas_root, "Filme", "Skyfall (2012)", "Skyfall (2012).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Skyfall</title>\n'
            '  <set tmdbcolid="645">\n    <name>James Bond</name>\n  </set>\n'
            '  <set>\n    <name>Favoriten</name>\n  </set>\n</movie>\n',
        )
        # Stale outbox-only entry (already cleaned by #107) and vanished NAS entry (offline disk)
        stale_outbox_nfo = os.path.join(self.outbox_dir, "Filme", "DeletedOutbox", "DeletedOutbox.nfo")
        offline_nas_nfo = os.path.join(self.nas_root, "Filme", "OfflineNAS", "OfflineNAS.nfo")

        # 1. Index outbox path, then promote to NAS -> single canonical item, no double counting
        collections_store.sync_media_collections(
            outbox_nfo,
            [{"name": "James Bond", "tmdb_collection_id": "645"}, {"name": "Favoriten"}],
            media_type="movie",
            title="Skyfall",
        )
        collections_store.sync_media_collections(
            stale_outbox_nfo,
            [{"name": "James Bond"}],
            media_type="movie",
            title="DeletedOutbox",
        )
        collections_store.sync_media_collections(
            offline_nas_nfo,
            [{"name": "James Bond"}],
            media_type="movie",
            title="OfflineNAS",
        )
        promoted = collections_store.promote_collection_item_path(outbox_nfo, nas_nfo, media_type="movie", title="Skyfall")
        self.assertEqual(promoted, 2)

        # Simulate #107 outbox cleanup removing outbox_nfo
        os.unlink(outbox_nfo)

        # Verify no double counting: Skyfall is listed once (NAS path), not twice
        bond_after_promote = collections_store.get_collection(c_bond["id"])
        item_paths = [it["nfo_path"] for it in bond_after_promote["items"]]
        self.assertIn(os.path.realpath(nas_nfo), item_paths)
        self.assertNotIn(os.path.realpath(outbox_nfo), item_paths)

        # 2. Rename via POST /api/collections/<id>: updates NAS NFO (keeping Favoriten),
        # silently removes stale_outbox_nfo without false alarm, reports offline_nas_nfo
        r_rename = self.client.post(f"/api/collections/{c_bond['id']}", json={"name": "007-Reihe"})
        self.assertEqual(r_rename.status_code, 200)
        rename_data = r_rename.get_json()
        self.assertEqual(rename_data["patched_nfo_count"], 1)
        self.assertEqual(rename_data["unpatched_paths"], [os.path.realpath(offline_nas_nfo)])
        remaining_item_paths = [it["nfo_path"] for it in rename_data["collection"]["items"]]
        self.assertNotIn(os.path.realpath(stale_outbox_nfo), remaining_item_paths)

        sets_after_rename = extract_nfo_collections(nas_nfo)
        self.assertEqual(
            sets_after_rename,
            [
                {"name": "007-Reihe", "tmdb_collection_id": "645"},
                {"name": "Favoriten", "tmdb_collection_id": None},
            ],
        )

        # 3. Delete via DELETE /api/collections/<id>: removes ONLY 007-Reihe, preserves Favoriten,
        # deletes .json and .bak
        r_del = self.client.delete(f"/api/collections/{c_bond['id']}")
        self.assertEqual(r_del.status_code, 200)
        del_data = r_del.get_json()
        self.assertEqual(del_data["cleaned_nfo_count"], 1)
        self.assertEqual(del_data["unpatched_paths"], [os.path.realpath(offline_nas_nfo)])
        self.assertEqual(
            extract_nfo_collections(nas_nfo),
            [{"name": "Favoriten", "tmdb_collection_id": None}],
        )
        json_path = os.path.join(collections_store.get_collections_dir_path(), f"{c_bond['id']}.json")
        self.assertFalse(os.path.exists(json_path))
        self.assertFalse(os.path.exists(json_path + ".bak"))

        # Favoriten profile still intact
        self.assertEqual(collections_store.get_collection(c_fav["id"])["name"], "Favoriten")

    def test_rename_and_delete_report_corrupt_or_unreadable_nfos_in_unpatched_paths(self):
        col = self.client.post("/api/collections", json={"name": "DefektTest"}).get_json()["collection"]
        corrupt_nfo = self._write_file(
            os.path.join(self.nas_root, "Filme", "Kaputt", "Kaputt.nfo"),
            "<movie><title>Unvollständig",
        )
        unreadable_nfo = self._write_file(
            os.path.join(self.nas_root, "Filme", "Gesperrt", "Gesperrt.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <set><name>DefektTest</name></set>\n</movie>\n',
        )
        for path, title in ((corrupt_nfo, "Kaputt"), (unreadable_nfo, "Gesperrt")):
            collections_store.sync_media_collections(path, [{"name": "DefektTest"}], media_type="movie", title=title)

        # strict=True distinguishes parse errors from empty collections
        self.assertEqual(extract_nfo_collections(corrupt_nfo), [])
        with self.assertRaises(ET.ParseError):
            extract_nfo_collections(corrupt_nfo, strict=True)

        real_extract = collections_store.extract_nfo_collections

        def _extract_with_unreadable(source, *, strict=False):
            if isinstance(source, str) and os.path.realpath(source) == os.path.realpath(unreadable_nfo):
                if strict:
                    raise PermissionError("Zugriff verweigert")
                return []
            return real_extract(source, strict=strict)

        with patch.object(collections_store, "extract_nfo_collections", side_effect=_extract_with_unreadable):
            r_rename = self.client.put(f"/api/collections/{col['id']}", json={"name": "DefektNeu"})
            self.assertEqual(r_rename.status_code, 200)
            rename_data = r_rename.get_json()
            self.assertEqual(rename_data["patched_nfo_count"], 0)
            self.assertEqual(
                set(rename_data["unpatched_paths"]),
                {os.path.realpath(corrupt_nfo), os.path.realpath(unreadable_nfo)},
            )

            r_del = self.client.delete(f"/api/collections/{col['id']}")
            self.assertEqual(r_del.status_code, 200)
            del_data = r_del.get_json()
            self.assertEqual(del_data["cleaned_nfo_count"], 0)
            self.assertEqual(
                set(del_data["unpatched_paths"]),
                {os.path.realpath(corrupt_nfo), os.path.realpath(unreadable_nfo)},
            )

    def test_persistence_failure_raises_in_sync_and_promote_and_warns_in_worker(self):
        col = self.client.post("/api/collections", json={"name": "PersistenzTest"}).get_json()["collection"]
        outbox_nfo = self._write_file(
            os.path.join(self.outbox_dir, "Filme", "Persist", "Persist.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <set><name>PersistenzTest</name></set>\n</movie>\n',
        )
        nas_nfo = self._write_file(
            os.path.join(self.nas_root, "Filme", "Persist", "Persist.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <set><name>PersistenzTest</name></set>\n</movie>\n',
        )

        with patch.object(collections_store, "write_json_file", return_value=False):
            with self.assertRaises(OSError):
                collections_store.sync_media_collections(
                    outbox_nfo, [{"name": "PersistenzTest"}], media_type="movie", title="Persist"
                )

            logs = []
            ok = processor._sync_collections_index_safe(
                outbox_nfo,
                {"collections": [{"name": "PersistenzTest"}]},
                media_type="movie",
                title="Persist",
                log_fn=logs.append,
            )
            self.assertFalse(ok)
            self.assertTrue(any("Reverse-Index" in entry and "⚠️" in entry for entry in logs))

        # Populate outbox item normally, then fail write_json_file during promotion
        self.assertEqual(
            collections_store.sync_media_collections(
                outbox_nfo, [{"name": "PersistenzTest"}], media_type="movie", title="Persist"
            ),
            1,
        )
        with patch.object(collections_store, "write_json_file", return_value=False):
            with self.assertRaises(OSError):
                collections_store.promote_collection_item_path(outbox_nfo, nas_nfo, media_type="movie", title="Persist")

        # Unchanged profile still points to outbox_nfo because write failed
        self.assertEqual(
            [it["nfo_path"] for it in collections_store.get_collection(col["id"])["items"]],
            [os.path.realpath(outbox_nfo)],
        )

    def test_csrf_enforced_on_post_put_delete_when_password_active(self):
        persistence.set_password("geheim123")
        login_res = self.client.post("/api/auth/login", json={"password": "geheim123"})
        self.assertEqual(login_res.status_code, 200)
        set_cookie = login_res.headers.get("Set-Cookie", "")
        csrf_token = ""
        for part in login_res.headers.getlist("Set-Cookie"):
            if part.startswith("mw_csrf_token="):
                csrf_token = part.split("=", 1)[1].split(";", 1)[0]
        self.assertTrue(csrf_token)

        # POST without CSRF token -> 400
        self.assertEqual(self.client.post("/api/collections", json={"name": "OhneCsrf"}).status_code, 400)
        # POST with valid CSRF token -> 201
        r_ok = self.client.post(
            "/api/collections",
            json={"name": "MitCsrf"},
            headers={"X-CSRF-Token": csrf_token},
        )
        self.assertEqual(r_ok.status_code, 201)
        cid = r_ok.get_json()["collection"]["id"]

        # PUT and DELETE without CSRF token -> 400
        self.assertEqual(self.client.put(f"/api/collections/{cid}", json={"name": "Neu"}).status_code, 400)
        self.assertEqual(self.client.delete(f"/api/collections/{cid}").status_code, 400)
        # PUT and DELETE with valid CSRF token -> 200
        self.assertEqual(
            self.client.put(
                f"/api/collections/{cid}",
                json={"name": "MitCsrfNeu"},
                headers={"X-CSRF-Token": csrf_token},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/collections/{cid}",
                headers={"X-CSRF-Token": csrf_token},
            ).status_code,
            200,
        )


class TestNfoSetMutation(_BaseCollectionsTestCase):
    """E1-AK2: Multi-value <set> parser, byte-safe patcher, self-closing guard, root guard & .bak retention."""

    def test_extract_structured_flat_dedup_and_ignored_roots(self):
        xml_str = (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<movie>\n'
            '  <set />\n'
            '  <set><name>   </name></set>\n'
            '  <set tmdbcolid="125572"><name>James Bond-Reihe</name><overview>Ignoriert</overview></set>\n'
            '  <set>Klassiker</set>\n'
            '  <set tmdbcolid="999"><name>klassiker</name></set>\n'
            '  <set><name>james bond-reihe</name></set>\n'
            '</movie>\n'
        )
        parsed = extract_nfo_collections(xml_str)
        self.assertEqual(
            parsed,
            [
                {"name": "James Bond-Reihe", "tmdb_collection_id": "125572"},
                {"name": "Klassiker", "tmdb_collection_id": "999"},
            ],
        )
        self.assertEqual(extract_nfo_collections(ET.fromstring(xml_str)), parsed)
        self.assertEqual(extract_nfo_collections(xml_str.encode("utf-8")), parsed)

        # Season / episode roots return []
        self.assertEqual(extract_nfo_collections("<season><set><name>X</name></set></season>"), [])
        self.assertEqual(extract_nfo_collections("<episodedetails><set><name>X</name></set></episodedetails>"), [])

    def test_self_closing_set_never_swallows_intermediate_tags_and_xml_escaping(self):
        nfo_path = self._write_file(
            os.path.join(self.nas_root, "Filme", "Edge", "Edge.nfo"),
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<movie>\n'
            '  <!-- Kommentar behalten -->\n'
            '  <lockdata>true</lockdata>\n'
            '  <set />\n'
            '  <title>Behalten</title>\n'
            '  <set><name>Alt</name></set>\n'
            '</movie>\n',
        )

        # Omitting "collections" leaves existing <set> untouched
        ok, _ = patch_nfo_fields(nfo_path, {"fsk": "12"}, create_backup=False)
        self.assertTrue(ok)
        with open(nfo_path, "r", encoding="utf-8") as fh:
            after_fsk = fh.read()
        self.assertIn("<set><name>Alt</name></set>", after_fsk)
        self.assertIn("<title>Behalten</title>", after_fsk)

        # Replace with multi-value + XML special chars (& < > " ')
        special_name = """Tom & Jerry <"Classic"> 'Edition'"""
        ok, _ = patch_nfo_fields(
            nfo_path,
            {
                "collections": [
                    {"name": special_name, "tmdb_collection_id": "42"},
                    {"name": "Zweite Reihe"},
                ]
            },
            create_backup=False,
        )
        self.assertTrue(ok)
        with open(nfo_path, "r", encoding="utf-8") as fh:
            content = fh.read()
        self.assertIn("<!-- Kommentar behalten -->", content)
        self.assertIn("<lockdata>true</lockdata>", content)
        self.assertIn("<title>Behalten</title>", content)
        self.assertNotIn("<overview>", content)
        self.assertIn('&amp;', content)
        self.assertIn('&quot;', content)
        self.assertIn('&apos;', content)
        self.assertEqual(
            extract_nfo_collections(nfo_path),
            [
                {"name": special_name, "tmdb_collection_id": "42"},
                {"name": "Zweite Reihe", "tmdb_collection_id": None},
            ],
        )

        # Empty collections without allow_clear/collections_explicit leaves <set> intact
        ok, _ = patch_nfo_fields(nfo_path, {"collections": []}, create_backup=False)
        self.assertTrue(ok)
        self.assertEqual(len(extract_nfo_collections(nfo_path)), 2)

        # Empty collections WITH collections_explicit=True clears all <set> blocks cleanly
        ok, _ = patch_nfo_fields(
            nfo_path,
            {"collections": [], "collections_explicit": True},
            create_backup=False,
        )
        self.assertTrue(ok)
        self.assertEqual(extract_nfo_collections(nfo_path), [])
        with open(nfo_path, "r", encoding="utf-8") as fh:
            cleared_content = fh.read()
        self.assertIn("<title>Behalten</title>", cleared_content)
        self.assertNotIn("<set", cleared_content)

    def test_comments_cdata_and_nested_set_tags_are_never_mutated(self):
        # Exact regression case: comment containing <set> before real <set>
        comment_nfo = self._write_file(
            os.path.join(self.nas_root, "Filme", "Kommentar", "Kommentar.nfo"),
            "<movie><!-- <set>Beispiel</set> --><title>X</title><set>Alt</set></movie>",
        )
        ok, _ = patch_nfo_fields(comment_nfo, {"collections": ["Neu"]}, create_backup=False)
        self.assertTrue(ok)
        with open(comment_nfo, "r", encoding="utf-8") as fh:
            after_patch = fh.read()
        self.assertIn("<!-- <set>Beispiel</set> -->", after_patch)
        self.assertIn("<title>X</title>", after_patch)
        self.assertEqual(extract_nfo_collections(comment_nfo), [{"name": "Neu", "tmdb_collection_id": None}])

        ok_clear, _ = patch_nfo_fields(
            comment_nfo, {"collections": [], "collections_explicit": True}, create_backup=False
        )
        self.assertTrue(ok_clear)
        with open(comment_nfo, "r", encoding="utf-8") as fh:
            after_clear = fh.read()
        self.assertIn("<!-- <set>Beispiel</set> -->", after_clear)
        self.assertIn("<title>X</title>", after_clear)
        self.assertEqual(extract_nfo_collections(comment_nfo), [])

        # CDATA, nested <set>, and </movie> inside CDATA / post-root comment
        cdata_nfo = self._write_file(
            os.path.join(self.nas_root, "Filme", "CdataCase", "CdataCase.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<movie>\n'
            '  <title>CDATA-Test</title>\n'
            '  <plot><![CDATA[<set>In CDATA</set> und </movie>]]></plot>\n'
            '  <extra><set>Verschachtelt</set></extra>\n'
            '  <set>Alt</set>\n'
            '</movie>\n'
            '<!-- </movie> -->\n',
        )
        ok_cd, _ = patch_nfo_fields(cdata_nfo, {"collections": ["NeuCdata"]}, create_backup=False)
        self.assertTrue(ok_cd)
        with open(cdata_nfo, "r", encoding="utf-8") as fh:
            cd_content = fh.read()
        self.assertIn("<![CDATA[<set>In CDATA</set> und </movie>]]>", cd_content)
        self.assertIn("<extra><set>Verschachtelt</set></extra>", cd_content)
        self.assertIn("<!-- </movie> -->", cd_content)
        self.assertEqual(extract_nfo_collections(cdata_nfo), [{"name": "NeuCdata", "tmdb_collection_id": None}])

        # Clear then re-insert: inserts before the REAL </movie>, leaving CDATA/nested/post-root untouched
        ok_cd_clear, _ = patch_nfo_fields(cdata_nfo, {"collections": []}, allow_clear=True, create_backup=False)
        self.assertTrue(ok_cd_clear)
        self.assertEqual(extract_nfo_collections(cdata_nfo), [])
        ok_cd_readd, _ = patch_nfo_fields(cdata_nfo, {"collections": ["WiederDa"]}, create_backup=False)
        self.assertTrue(ok_cd_readd)
        with open(cdata_nfo, "r", encoding="utf-8") as fh:
            cd_final = fh.read()
        self.assertIn("<![CDATA[<set>In CDATA</set> und </movie>]]>", cd_final)
        self.assertIn("<extra><set>Verschachtelt</set></extra>", cd_final)
        self.assertIn("<!-- </movie> -->", cd_final)
        self.assertEqual(extract_nfo_collections(cdata_nfo), [{"name": "WiederDa", "tmdb_collection_id": None}])

    def test_season_and_episode_root_guard(self):
        season_nfo = self._write_file(
            os.path.join(self.nas_root, "Serien", "Show", "Staffel 1", "season.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<season>\n  <title>Staffel 1</title>\n</season>\n',
        )
        ep_nfo = self._write_file(
            os.path.join(self.nas_root, "Serien", "Show", "Staffel 1", "ep1.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<episodedetails>\n  <title>Pilot</title>\n</episodedetails>\n',
        )

        for path in (season_nfo, ep_nfo):
            ok, msg = patch_nfo_fields(path, {"collections": ["Verboten"]}, create_backup=False)
            self.assertFalse(ok)
            self.assertIn("movie/tvshow", msg)
            with open(path, "r", encoding="utf-8") as fh:
                self.assertNotIn("<set", fh.read())

            # Empty list is cleanly ignored without failing
            ok_empty, _ = patch_nfo_fields(path, {"collections": []}, create_backup=False)
            self.assertTrue(ok_empty)

    def test_backup_retention_keeps_at_most_3_newest(self):
        nfo_path = self._write_file(
            os.path.join(self.nas_root, "Filme", "Retain", "Retain.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Start</title>\n</movie>\n',
        )
        for idx in range(1, 6):
            ok, _ = patch_nfo_fields(
                nfo_path,
                {"collections": [f"Sammlung {idx}"]},
                create_backup=True,
            )
            self.assertTrue(ok)

        parent = os.path.dirname(nfo_path)
        backups = [f for f in os.listdir(parent) if f.startswith("Retain.nfo.bak.")]
        self.assertEqual(len(backups), MAX_NFO_BACKUPS)
        self.assertEqual(MAX_NFO_BACKUPS, 3)


class TestMetadataAndEndpoints(_BaseCollectionsTestCase):
    """E1-AK3(a-c): NFO generators (no TMDb auto-set), tmdb_collection, /api/scan-project & /api/series/detect."""

    def test_tmdb_movie_no_auto_set_and_explicit_override_across_generators(self):
        tmdb_folder = os.path.join(self.temp_dir.name, "tmdb_movie")
        os.makedirs(tmdb_folder, exist_ok=True)
        fake_tmdb_resp = {
            "title": "Casino Royale",
            "original_title": "Casino Royale",
            "overview": "Agent 007",
            "release_date": "2006-11-14",
            "vote_average": 7.6,
            "genres": [{"name": "Action"}],
            "belongs_to_collection": {"id": 645, "name": "James Bond Filmreihe"},
            "release_dates": {"results": [{"iso_3166_1": "DE", "release_dates": [{"certification": "12"}]}]},
            "credits": {"cast": []},
        }
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=fake_tmdb_resp), \
             patch.object(mw_metadata, "fetch_tmdb_images", return_value={}):
            # Without collections override -> belongs_to_collection MUST NOT be auto-written
            res = mw_metadata.generate_movie_nfo("36557", tmdb_folder, "Casino Royale (2006)")
            self.assertTrue(res["nfo"])
            nfo_file = os.path.join(tmdb_folder, "Casino Royale (2006).nfo")
            self.assertEqual(extract_nfo_collections(nfo_file), [])

            # With explicit collections override -> written cleanly
            res2 = mw_metadata.generate_movie_nfo(
                "36557",
                tmdb_folder,
                "Casino Royale (2006)",
                nfo_overrides={"collections": [{"name": "James Bond Filmreihe", "tmdb_collection_id": "645"}]},
                overwrite=True,
            )
            self.assertTrue(res2["nfo"])
            self.assertEqual(
                extract_nfo_collections(nfo_file),
                [{"name": "James Bond Filmreihe", "tmdb_collection_id": "645"}],
            )

        # Manual / Doku movie branch
        doku_folder = os.path.join(self.temp_dir.name, "doku_movie")
        os.makedirs(doku_folder, exist_ok=True)
        mw_metadata.generate_movie_nfo(
            "manual",
            doku_folder,
            "Alpen",
            provider="manual",
            nfo_overrides={"title": "Alpen", "collections": ["Naturdokus"]},
            overwrite=True,
        )
        self.assertEqual(
            extract_nfo_collections(os.path.join(doku_folder, "Alpen.nfo")),
            [{"name": "Naturdokus", "tmdb_collection_id": None}],
        )

        # OFDb generator with nfo_overrides
        ofdb_folder = os.path.join(self.temp_dir.name, "ofdb_movie")
        os.makedirs(ofdb_folder, exist_ok=True)
        with patch.object(mw_metadata, "fetch_html_with_retry", return_value="<html><h1>Testfilm</h1></html>"):
            mw_metadata.generate_ofdb_nfo(
                "ofdb_12345",
                ofdb_folder,
                "Testfilm",
                nfo_overrides={"collections": ["OFDb Klassiker"]},
            )
        self.assertEqual(
            extract_nfo_collections(os.path.join(ofdb_folder, "Testfilm.nfo")),
            [{"name": "OFDb Klassiker", "tmdb_collection_id": None}],
        )

        # TVmaze first-import with collections creates minimal tvshow.nfo; without collections skips
        tvmaze_empty = os.path.join(self.temp_dir.name, "tvmaze_empty")
        os.makedirs(tvmaze_empty, exist_ok=True)
        res_skip = mw_metadata.generate_tvshow_nfo("tvmaze", "99", tvmaze_empty)
        self.assertFalse(res_skip["nfo"])
        self.assertFalse(os.path.exists(os.path.join(tvmaze_empty, "tvshow.nfo")))

        tvmaze_col = os.path.join(self.temp_dir.name, "tvmaze_col")
        os.makedirs(tvmaze_col, exist_ok=True)
        res_min = mw_metadata.generate_tvshow_nfo(
            "tvmaze",
            "99",
            tvmaze_col,
            nfo_overrides={"title": "Meine Serie", "collections": ["Krimi-Serien"]},
        )
        self.assertTrue(res_min["nfo"])
        tvmaze_nfo = os.path.join(tvmaze_col, "tvshow.nfo")
        with open(tvmaze_nfo, "r", encoding="utf-8") as fh:
            tvmaze_xml = fh.read()
        self.assertIn("<lockdata>true</lockdata>", tvmaze_xml)
        self.assertIn("<mw_provider>tvmaze</mw_provider>", tvmaze_xml)
        self.assertEqual(extract_nfo_collections(tvmaze_nfo), [{"name": "Krimi-Serien", "tmdb_collection_id": None}])

    def test_metadata_fetch_returns_tmdb_collection_without_altering_5_field_contract(self):
        fake_tmdb_resp = {
            "title": "Skyfall",
            "overview": "007 kehrt zurück.",
            "release_date": "2012-11-01",
            "genres": [{"name": "Action"}],
            "belongs_to_collection": {"id": 645, "name": "James Bond Filmreihe"},
            "release_dates": {"results": [{"iso_3166_1": "DE", "release_dates": [{"certification": "12"}]}]},
        }
        with patch.object(mw_metadata, "fetch_json_with_retry", return_value=fake_tmdb_resp):
            r_single = self.client.get("/api/metadata/fetch?media_type=movie&provider=tmdb&movie_id=37724")
            self.assertEqual(r_single.status_code, 200)
            single_data = r_single.get_json()
            self.assertEqual(single_data["tmdb_collection"], {"id": "645", "name": "James Bond Filmreihe"})

            r_cmp = self.client.post(
                "/api/metadata/fetch",
                json={"media_type": "movie", "providers": [{"provider": "tmdb", "movie_id": "37724"}]},
            )
            self.assertEqual(r_cmp.status_code, 200)
            tmdb_entry = r_cmp.get_json()["providers"]["tmdb"]
            self.assertEqual(set(tmdb_entry["fields"].keys()), {"title", "year", "plot", "fsk", "genres"})
            self.assertEqual(tmdb_entry["tmdb_collection"], {"id": "645", "name": "James Bond Filmreihe"})

    def test_scan_project_and_series_detect_return_metadata_collections(self):
        # 1. /api/scan-project for movie NFO (with tmdbid already set!)
        movie_proj = os.path.join(self.inbox_dir, "BondFilm")
        os.makedirs(movie_proj, exist_ok=True)
        self._write_file(os.path.join(movie_proj, "BondFilm.mkv"), "vid")
        self._write_file(
            os.path.join(movie_proj, "BondFilm.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n'
            '  <title>Skyfall</title>\n  <tmdbid>37724</tmdbid>\n  <mw_showid>37724</mw_showid>\n'
            '  <set tmdbcolid="645"><name>James Bond-Reihe</name></set>\n'
            '</movie>\n',
        )
        r_scan_movie = self.client.get("/api/scan-project?project=BondFilm")
        self.assertEqual(r_scan_movie.status_code, 200)
        self.assertEqual(
            r_scan_movie.get_json()["metadata_collections"],
            [{"name": "James Bond-Reihe", "tmdb_collection_id": "645"}],
        )

        # 2. /api/scan-project for tvshow.nfo
        tv_proj = os.path.join(self.nas_root, "Serien", "Dark")
        os.makedirs(tv_proj, exist_ok=True)
        self._write_file(os.path.join(tv_proj, "Dark - S01E01.mkv"), "vid")
        self._write_file(
            os.path.join(tv_proj, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n'
            '  <title>Dark</title>\n  <mw_provider>tmdb_tv</mw_provider>\n  <mw_showid>70523</mw_showid>\n'
            '  <set><name>Mystery-Serien</name></set>\n'
            '</tvshow>\n',
        )
        r_scan_tv = self.client.get(f"/api/scan-project?project={tv_proj}")
        self.assertEqual(r_scan_tv.status_code, 200)
        self.assertEqual(
            r_scan_tv.get_json()["metadata_collections"],
            [{"name": "Mystery-Serien", "tmdb_collection_id": None}],
        )

        # 3. /api/series/detect reads metadata_collections from existing NAS tvshow.nfo
        with patch("gui.api.search_api.ensure_nas_mounted", return_value=True):
            r_detect = self.client.get("/api/series/detect?project_name=Dark&destination_id=2")
        self.assertEqual(r_detect.status_code, 200)
        detect_data = r_detect.get_json()
        self.assertTrue(detect_data["found"])
        self.assertEqual(
            detect_data["metadata_collections"],
            [{"name": "Mystery-Serien", "tmdb_collection_id": None}],
        )


class TestProcessorAndNfoAgentIntegration(_BaseCollectionsTestCase):
    """E1-AK3(d): Movie (OFDb/non-wizard/NAS promotion), TV Season 2+ (Outbox+NAS), NFO-Agent."""

    def setUp(self):
        super().setUp()
        self._trash_counter = 0

        def _fake_trash(path, *args, **kwargs):
            if path and os.path.exists(path):
                self._trash_counter += 1
                shutil.move(path, os.path.join(self.trash_dir, f"{self._trash_counter}_{os.path.basename(path)}"))
                return True
            return False

        def _fake_rsync(src, dst, *args, **kwargs):
            if os.path.isdir(src):
                os.makedirs(dst, exist_ok=True)
                for name in os.listdir(src):
                    s = os.path.join(src, name)
                    d = os.path.join(dst, name)
                    if os.path.isfile(s) and not os.path.exists(d):
                        shutil.copy2(s, d)
                return True
            if os.path.isfile(src):
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copy2(src, dst)
                return True
            return True

        self.p_trash = patch("gui.core.trash.send_to_trash", side_effect=_fake_trash)
        self.p_nas = patch("gui.workers.processor.ensure_nas_mounted", return_value=True)
        self.p_rsync = patch("gui.workers.processor.run_rsync_with_progress", side_effect=_fake_rsync)
        self.p_trash.start()
        self.p_nas.start()
        self.p_rsync.start()

    def tearDown(self):
        self.p_trash.stop()
        self.p_nas.stop()
        self.p_rsync.stop()
        super().tearDown()

    def test_movie_non_wizard_ofdb_and_nas_promotion_without_double_counting(self):
        col = self.client.post("/api/collections", json={"name": "Kultfilme"}).get_json()["collection"]
        proj_dir = os.path.join(self.inbox_dir, "Kultfilm (1999)")
        os.makedirs(proj_dir, exist_ok=True)
        self._write_file(os.path.join(proj_dir, "Kultfilm.mkv"), "movie-bytes")
        # Pre-existing NFO + overwrite_nfo=False exercises non-wizard patch + protected_movie_paths
        self._write_file(
            os.path.join(proj_dir, "Kultfilm (1999).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Kultfilm</title>\n</movie>\n',
        )

        with patch.object(mw_metadata, "fetch_html_with_retry", return_value="<html><h1>Kultfilm</h1></html>"):
            processor.process_worker(
                {
                    "project_name": "Kultfilm (1999)",
                    "media_type": "movie",
                    "provider": "ofdb",
                    "movie_id": "ofdb_42",
                    "movie_name": "Kultfilm (1999)",
                    "destination": os.path.join(self.nas_root, "Filme"),
                    "convert": False,
                    "copy_to_nas": True,
                    "overwrite_nfo": False,
                    "nfo_overrides": {"movie": {"collections": [{"name": "Kultfilme"}]}},
                    "mappings": {"Kultfilm.mkv": "Kultfilm (1999)"},
                }
            )

        outbox_nfo = os.path.join(self.outbox_dir, "Filme", "Kultfilm (1999)", "Kultfilm (1999).nfo")
        nas_nfo = os.path.join(self.nas_root, "Filme", "Kultfilm (1999)", "Kultfilm (1999).nfo")
        self.assertTrue(os.path.isfile(outbox_nfo))
        self.assertTrue(os.path.isfile(nas_nfo))
        self.assertEqual(extract_nfo_collections(nas_nfo), [{"name": "Kultfilme", "tmdb_collection_id": None}])

        # Canonical reverse-index promoted from Outbox -> NAS (exactly 1 item!)
        stored = collections_store.get_collection(col["id"])
        self.assertEqual(len(stored["items"]), 1)
        self.assertEqual(stored["items"][0]["nfo_path"], os.path.realpath(nas_nfo))

    def test_movie_non_wizard_overwrite_false_patches_existing_nfo_and_protects_it(self):
        col = self.client.post("/api/collections", json={"name": "Bestehend"}).get_json()["collection"]
        proj_dir = os.path.join(self.inbox_dir, "AltFilm (2001)")
        os.makedirs(proj_dir, exist_ok=True)
        self._write_file(os.path.join(proj_dir, "AltFilm (2001).mkv"), "movie-bytes")
        self._write_file(
            os.path.join(proj_dir, "AltFilm (2001).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>AltFilm</title>\n</movie>\n',
        )

        # Simulate generate_movie_nfo skipping overwrite because NFO already exists
        with patch.object(mw_metadata, "generate_movie_nfo", return_value={"nfo": False, "msg": "existiert"}):
            processor.process_worker(
                {
                    "project_name": "AltFilm (2001)",
                    "media_type": "movie",
                    "provider": "tmdb",
                    "movie_id": "1234",
                    "movie_name": "AltFilm (2001)",
                    "destination": os.path.join(self.nas_root, "Filme"),
                    "convert": False,
                    "copy_to_nas": False,
                    "overwrite_nfo": False,
                    "explicit_junk": ["AltFilm (2001).nfo"],
                    "nfo_overrides": {"movie": {"collections": [{"name": "Bestehend"}]}},
                    "mappings": {"AltFilm (2001).mkv": "AltFilm (2001)"},
                }
            )

        outbox_nfo = os.path.join(self.outbox_dir, "Filme", "AltFilm (2001)", "AltFilm (2001).nfo")
        self.assertTrue(os.path.isfile(outbox_nfo))
        self.assertEqual(extract_nfo_collections(outbox_nfo), [{"name": "Bestehend", "tmdb_collection_id": None}])
        self.assertEqual(len(collections_store.get_collection(col["id"])["items"]), 1)

    def test_nfo_agent_movie_add_and_clear_collection(self):
        col = self.client.post("/api/collections", json={"name": "Doku-Sammlung"}).get_json()["collection"]
        movie_dir = os.path.join(self.nas_root, "Filme", "Erde (2020)")
        movie_nfo = self._write_file(
            os.path.join(movie_dir, "Erde (2020).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Erde</title>\n</movie>\n',
        )

        with patch.object(mw_metadata, "generate_movie_nfo", return_value={"nfo": False, "msg": "existiert"}):
            processor.process_worker(
                {
                    "project_name": movie_dir,
                    "media_type": "tool_nfo_agent",
                    "nfo_type": "movie",
                    "nfo_write_mode": "patch",
                    "provider": "tmdb",
                    "movie_id": "999",
                    "nfo_overrides": {"movie": {"collections": [{"name": "Doku-Sammlung"}], "collections_explicit": True}},
                }
            )
            self.assertEqual(extract_nfo_collections(movie_nfo), [{"name": "Doku-Sammlung", "tmdb_collection_id": None}])
            self.assertEqual(len(collections_store.get_collection(col["id"])["items"]), 1)

            processor.process_worker(
                {
                    "project_name": movie_dir,
                    "media_type": "tool_nfo_agent",
                    "nfo_type": "movie",
                    "nfo_write_mode": "patch",
                    "provider": "tmdb",
                    "movie_id": "999",
                    "nfo_overrides": {"movie": {"collections": [], "collections_explicit": True}},
                }
            )
            self.assertEqual(extract_nfo_collections(movie_nfo), [])
            self.assertEqual(collections_store.get_collection(col["id"])["items"], [])

    def test_tv_season_2_patches_existing_outbox_and_nas_tvshow_nfo(self):
        col = self.client.post("/api/collections", json={"name": "Sci-Fi Serien"}).get_json()["collection"]

        # Existing Season 1 tvshow.nfo on BOTH Outbox and NAS (without collection yet)
        outbox_show_dir = os.path.join(self.outbox_dir, "Serien", "Expanse")
        nas_show_dir = os.path.join(self.nas_root, "Serien", "Expanse")
        outbox_tvshow = self._write_file(
            os.path.join(outbox_show_dir, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>Expanse</title>\n  <mw_provider>tmdb_tv</mw_provider>\n  <mw_showid>63639</mw_showid>\n</tvshow>\n',
        )
        nas_tvshow = self._write_file(
            os.path.join(nas_show_dir, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>Expanse</title>\n  <mw_provider>tmdb_tv</mw_provider>\n  <mw_showid>63639</mw_showid>\n</tvshow>\n',
        )

        # Inbox Season 2 import
        inbox_s2 = os.path.join(self.inbox_dir, "Expanse_S02")
        os.makedirs(inbox_s2, exist_ok=True)
        self._write_file(os.path.join(inbox_s2, "Expanse.S02E01.mkv"), "ep-bytes")

        def _fake_gen_tvshow(provider, show_id, target_folder, nfo_overrides=None, overwrite=False, **kw):
            p = os.path.join(target_folder, "tvshow.nfo")
            if overwrite or not os.path.exists(p):
                with open(p, "w", encoding="utf-8") as fh:
                    fh.write('<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>Expanse</title>\n</tvshow>\n')
                return {"nfo": True}
            return {"nfo": False}

        def _fake_gen_ep(provider, show_id, season, episode, target_folder, filename_base, **kw):
            with open(os.path.join(target_folder, f"{filename_base}.nfo"), "w", encoding="utf-8") as fh:
                fh.write('<?xml version="1.0" encoding="UTF-8"?>\n<episodedetails><title>Safe</title></episodedetails>\n')
            return {"nfo": True}

        with patch.object(mw_metadata, "generate_tvshow_nfo", side_effect=_fake_gen_tvshow), \
             patch.object(mw_metadata, "generate_episode_nfo", side_effect=_fake_gen_ep), \
             patch.object(mw_metadata, "fetch_tmdb_tv", return_value={"1": {"title": "Safe"}}):
            processor.process_worker(
                {
                    "project_name": "Expanse_S02",
                    "media_type": "tv",
                    "provider": "tmdb_tv",
                    "show_id": "63639",
                    "show_name": "Expanse",
                    "season": "2",
                    "destination": os.path.join(self.nas_root, "Serien"),
                    "convert": False,
                    "copy_to_nas": True,
                    "overwrite_nfo": False,
                    "nfo_overrides": {"show": {"collections": [{"name": "Sci-Fi Serien"}]}},
                    "mappings": {"Expanse.S02E01.mkv": "1"},
                }
            )

        # BOTH existing Outbox tvshow.nfo AND existing NAS tvshow.nfo were patched!
        self.assertEqual(extract_nfo_collections(outbox_tvshow), [{"name": "Sci-Fi Serien", "tmdb_collection_id": None}])
        self.assertEqual(extract_nfo_collections(nas_tvshow), [{"name": "Sci-Fi Serien", "tmdb_collection_id": None}])
        # Temporary inbox tvshow.nfo was cleaned up without stray Expanse.<ts> backup artifacts
        outbox_entries = os.listdir(outbox_show_dir)
        self.assertFalse(any(name.startswith("Expanse.20") for name in outbox_entries))

        # Canonical reverse-index holds NAS tvshow.nfo once (no outbox duplicate)
        stored = collections_store.get_collection(col["id"])
        self.assertEqual(len(stored["items"]), 1)
        self.assertEqual(stored["items"][0]["nfo_path"], os.path.realpath(nas_tvshow))
        self.assertEqual(stored["items"][0]["media_type"], "tvshow")

    def test_nfo_agent_tvshow_skips_episode_network_call_and_clears_last_collection(self):
        col = self.client.post("/api/collections", json={"name": "Lieblingsserien"}).get_json()["collection"]
        show_dir = os.path.join(self.nas_root, "Serien", "Breaking Bad")
        tvshow_nfo = self._write_file(
            os.path.join(show_dir, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>Breaking Bad</title>\n</tvshow>\n',
        )

        # Add collection via NFO-Agent with empty mappings -> NO fetch_tmdb_tv / fetch_tvdb network call!
        with patch.object(mw_metadata, "generate_tvshow_nfo", return_value={"nfo": False, "msg": "existiert"}), \
             patch.object(mw_metadata, "fetch_tmdb_tv", side_effect=AssertionError("fetch_tmdb_tv darf nicht aufgerufen werden")) as mock_tmdb, \
             patch.object(mw_metadata, "fetch_tvdb", side_effect=AssertionError("fetch_tvdb darf nicht aufgerufen werden")) as mock_tvdb:
            processor.process_worker(
                {
                    "project_name": show_dir,
                    "media_type": "tool_nfo_agent",
                    "nfo_type": "tvshow",
                    "nfo_write_mode": "patch",
                    "provider": "tmdb_tv",
                    "show_id": "1396",
                    "write_show_nfo": True,
                    "mappings": {},
                    "nfo_overrides": {"show": {"collections": [{"name": "Lieblingsserien"}], "collections_explicit": True}},
                }
            )
            mock_tmdb.assert_not_called()
            mock_tvdb.assert_not_called()

        self.assertEqual(extract_nfo_collections(tvshow_nfo), [{"name": "Lieblingsserien", "tmdb_collection_id": None}])
        self.assertEqual(len(collections_store.get_collection(col["id"])["items"]), 1)

        # Remove last collection via collections_explicit=True -> <set> removed & reverse-index cleared
        with patch.object(mw_metadata, "generate_tvshow_nfo", return_value={"nfo": False, "msg": "existiert"}), \
             patch.object(mw_metadata, "fetch_tmdb_tv", side_effect=AssertionError("darf nicht aufgerufen werden")):
            processor.process_worker(
                {
                    "project_name": show_dir,
                    "media_type": "tool_nfo_agent",
                    "nfo_type": "tvshow",
                    "nfo_write_mode": "patch",
                    "provider": "tmdb_tv",
                    "show_id": "1396",
                    "write_show_nfo": True,
                    "mappings": {},
                    "nfo_overrides": {"show": {"collections": [], "collections_explicit": True}},
                }
            )
        self.assertEqual(extract_nfo_collections(tvshow_nfo), [])
        self.assertEqual(collections_store.get_collection(col["id"])["items"], [])

    def test_failed_collection_patch_blocks_promotion_and_preserves_reverse_index(self):
        import threading

        col_movie = self.client.post("/api/collections", json={"name": "FilmBleibt"}).get_json()["collection"]
        col_show = self.client.post("/api/collections", json={"name": "SerieBleibt"}).get_json()["collection"]

        # 1. Movie NAS transfer: explicit clear fails on NAS NFO -> index MUST keep NAS NFO
        outbox_movie_dir = os.path.join(self.outbox_dir, "Filme", "Bleibt (2020)")
        nas_movie_dir = os.path.join(self.nas_root, "Filme", "Bleibt (2020)")
        outbox_movie_nfo = self._write_file(
            os.path.join(outbox_movie_dir, "Bleibt (2020).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Bleibt</title>\n</movie>\n',
        )
        nas_movie_nfo = self._write_file(
            os.path.join(nas_movie_dir, "Bleibt (2020).nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>Bleibt</title>\n  <set><name>FilmBleibt</name></set>\n</movie>\n',
        )
        collections_store.sync_media_collections(
            nas_movie_nfo, [{"name": "FilmBleibt"}], media_type="movie", title="Bleibt"
        )

        movie_logs = []
        with patch("gui.core.nfo_mutation.patch_nfo_fields", return_value=(False, "Schreibschutz")):
            processor._handle_transfer_task(
                task={
                    "type": "movie_nas_transfer",
                    "target_id": "nas",
                    "file_idx": 0,
                    "dest_movie_dir_outbox": outbox_movie_dir,
                    "dest_movie_dir_nas": nas_movie_dir,
                    "final_filename": "Bleibt (2020).mkv",
                    "clean_movie_name": "Bleibt (2020)",
                    "outbox_nfo_path": outbox_movie_nfo,
                    "movie_overrides": {"collections": [], "collections_explicit": True},
                    "media_type": "movie",
                    "title": "Bleibt",
                    "allow_clear": True,
                },
                task_id=None,
                target_progresses={"nas": [0]},
                target_speeds={"nas": [""]},
                progress_lock=threading.Lock(),
                N=1,
                log_message=movie_logs.append,
                update_global_job_progress=lambda: None,
            )

        self.assertEqual(extract_nfo_collections(nas_movie_nfo), [{"name": "FilmBleibt", "tmdb_collection_id": None}])
        self.assertEqual(
            [it["nfo_path"] for it in collections_store.get_collection(col_movie["id"])["items"]],
            [os.path.realpath(nas_movie_nfo)],
        )
        self.assertTrue(any("Überspringe Sammlungs-Promotion/Index-Sync für Film" in line for line in movie_logs))

        # 2. Series NAS transfer: explicit clear fails on NAS tvshow.nfo -> index MUST keep NAS tvshow.nfo
        outbox_show_dir = os.path.join(self.outbox_dir, "Serien", "SerienBleibt")
        nas_show_dir = os.path.join(self.nas_root, "Serien", "SerienBleibt")
        self._write_file(
            os.path.join(outbox_show_dir, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>SerienBleibt</title>\n</tvshow>\n',
        )
        nas_show_nfo = self._write_file(
            os.path.join(nas_show_dir, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>SerienBleibt</title>\n  <set><name>SerieBleibt</name></set>\n</tvshow>\n',
        )
        collections_store.sync_media_collections(
            nas_show_nfo, [{"name": "SerieBleibt"}], media_type="tvshow", title="SerienBleibt"
        )

        show_logs = []
        with patch("gui.core.nfo_mutation.patch_nfo_fields", return_value=(False, "Schreibschutz")):
            processor._handle_transfer_task(
                task={
                    "type": "show_metadata_nas_transfer",
                    "dest_show_dir_outbox": outbox_show_dir,
                    "dest_show_dir_nas": nas_show_dir,
                    "show_overrides": {"collections": [], "collections_explicit": True},
                    "show_name": "SerienBleibt",
                },
                task_id=None,
                target_progresses={},
                target_speeds={},
                progress_lock=threading.Lock(),
                N=1,
                log_message=show_logs.append,
                update_global_job_progress=lambda: None,
            )

        self.assertEqual(extract_nfo_collections(nas_show_nfo), [{"name": "SerieBleibt", "tmdb_collection_id": None}])
        self.assertEqual(
            [it["nfo_path"] for it in collections_store.get_collection(col_show["id"])["items"]],
            [os.path.realpath(nas_show_nfo)],
        )
        self.assertTrue(any("Überspringe Sammlungs-Promotion/Index-Sync für Serie" in line for line in show_logs))

        # 3. Once the NAS patch succeeds for explicit clear, NAS tvshow.nfo IS removed from index
        show_ok_logs = []
        processor._handle_transfer_task(
            task={
                "type": "show_metadata_nas_transfer",
                "dest_show_dir_outbox": outbox_show_dir,
                "dest_show_dir_nas": nas_show_dir,
                "show_overrides": {"collections": [], "collections_explicit": True},
                "show_name": "SerienBleibt",
            },
            task_id=None,
            target_progresses={},
            target_speeds={},
            progress_lock=threading.Lock(),
            N=1,
            log_message=show_ok_logs.append,
            update_global_job_progress=lambda: None,
        )
        self.assertEqual(extract_nfo_collections(nas_show_nfo), [])
        self.assertEqual(collections_store.get_collection(col_show["id"])["items"], [])

        # 4. Persistence failure (write_json_file=False) during NAS promotion logs warning visibly
        collections_store.sync_media_collections(
            outbox_movie_nfo, [{"name": "FilmBleibt"}], media_type="movie", title="Bleibt"
        )
        persist_logs = []
        with patch.object(collections_store, "write_json_file", return_value=False):
            processor._handle_transfer_task(
                task={
                    "type": "movie_nas_transfer",
                    "target_id": "nas",
                    "file_idx": 0,
                    "dest_movie_dir_outbox": outbox_movie_dir,
                    "dest_movie_dir_nas": nas_movie_dir,
                    "final_filename": "Bleibt (2020).mkv",
                    "clean_movie_name": "Bleibt (2020)",
                    "outbox_nfo_path": outbox_movie_nfo,
                    "movie_overrides": {"collections": [{"name": "FilmBleibt"}]},
                    "media_type": "movie",
                    "title": "Bleibt",
                    "allow_clear": False,
                },
                task_id=None,
                target_progresses={"nas": [0]},
                target_speeds={"nas": [""]},
                progress_lock=threading.Lock(),
                N=1,
                log_message=persist_logs.append,
                update_global_job_progress=lambda: None,
            )
        self.assertTrue(any("Sammlungs-Promotion für Film fehlgeschlagen" in line for line in persist_logs))

        # 5. TV Outbox (files_param is None): failed outbox tvshow.nfo clear keeps outbox_tvshow in index
        col_outbox = self.client.post("/api/collections", json={"name": "OutboxBleibt"}).get_json()["collection"]
        outbox_s2_dir = os.path.join(self.outbox_dir, "Serien", "OutboxFailShow")
        outbox_s2_nfo = self._write_file(
            os.path.join(outbox_s2_dir, "tvshow.nfo"),
            '<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>OutboxFailShow</title>\n  <set><name>OutboxBleibt</name></set>\n</tvshow>\n',
        )
        collections_store.sync_media_collections(
            outbox_s2_nfo, [{"name": "OutboxBleibt"}], media_type="tvshow", title="OutboxFailShow"
        )
        inbox_s2_fail = os.path.join(self.inbox_dir, "OutboxFailShow_S02")
        os.makedirs(inbox_s2_fail, exist_ok=True)
        self._write_file(os.path.join(inbox_s2_fail, "OutboxFailShow.S02E01.mkv"), "ep-bytes")

        with patch.object(mw_metadata, "generate_tvshow_nfo", return_value={"nfo": False}), \
             patch.object(mw_metadata, "generate_episode_nfo", return_value={"nfo": True}), \
             patch.object(mw_metadata, "fetch_tmdb_tv", return_value={"1": {"title": "Ep1"}}), \
             patch("gui.core.nfo_mutation.patch_nfo_fields", return_value=(False, "Outbox schreibgeschützt")):
            processor.process_worker(
                {
                    "project_name": "OutboxFailShow_S02",
                    "media_type": "tv",
                    "provider": "tmdb_tv",
                    "show_id": "5555",
                    "show_name": "OutboxFailShow",
                    "season": "2",
                    "destination": os.path.join(self.nas_root, "Serien"),
                    "convert": False,
                    "copy_to_nas": False,
                    "overwrite_nfo": False,
                    "nfo_overrides": {"show": {"collections": [], "collections_explicit": True}},
                    "mappings": {"OutboxFailShow.S02E01.mkv": "1"},
                }
            )
        self.assertEqual(
            extract_nfo_collections(outbox_s2_nfo),
            [{"name": "OutboxBleibt", "tmdb_collection_id": None}],
        )
        self.assertEqual(
            [it["nfo_path"] for it in collections_store.get_collection(col_outbox["id"])["items"]],
            [os.path.realpath(outbox_s2_nfo)],
        )


class TestApiDocumentationCoverage(unittest.TestCase):
    """E1-AK4: Verify API.md documents all E1 endpoints and fields."""

    def test_api_md_documents_collections_and_fields(self):
        api_md_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "API.md")
        with open(api_md_path, "r", encoding="utf-8") as fh:
            content = fh.read()
        for token in (
            "/api/collections",
            "/api/collections/<collection_id>",
            "kein `PATCH`",
            "tmdb_collection",
            "metadata_collections",
            "/api/series/detect",
            "nfo_overrides.movie.collections",
            "nfo_overrides.show.collections",
        ):
            self.assertIn(token, content)


if __name__ == "__main__":
    unittest.main()
