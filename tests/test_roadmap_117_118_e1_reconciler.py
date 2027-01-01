"""Comprehensive unit & API tests for ROADMAP #117/#118/#120 Etappe E1 (E1-AK1..E1-AK5)."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import stat
import struct
import tempfile
import threading
import time
import unittest
import zlib
from unittest.mock import MagicMock, patch

import gui.api.system_api as system_api
import gui.core.collection_artwork as ca
import gui.core.collections as cs
import gui.core.emby_client as ec
import gui.core.emby_connector as ek
import gui.core.emby_pending as ep
import gui.core.nfo_mutation as nm
import gui.core.persistence as ps


def _png(w: int = 400, h: int = 600) -> bytes:
    ihdr_d = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_d)) + b"IHDR" + ihdr_d + struct.pack(">I", zlib.crc32(b"IHDR" + ihdr_d) & 0xFFFFFFFF)
    idat_d = zlib.compress(b"\x00\x00\x00\x00")
    idat = struct.pack(">I", len(idat_d)) + b"IDAT" + idat_d + struct.pack(">I", zlib.crc32(b"IDAT" + idat_d) & 0xFFFFFFFF)
    iend = struct.pack(">I", 0) + b"IEND" + struct.pack(">I", zlib.crc32(b"IEND") & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + ihdr + idat + iend


def _fake_reencode(payload: bytes = b"\xff\xd8\xff\xe0JFIF_TEST\xff\xd9"):
    def _fn(_in_p: str, out_p: str, timeout=8) -> bool:
        with open(out_p, "wb") as fh:
            fh.write(payload)
        return True
    return _fn


class _FakeEmbyServer:
    """In-memory Emby server simulator for deterministic two-way reconciler tests."""

    def __init__(self, *, boxsets=None, library_items=None, members=None, images=None):
        self.boxsets: dict[str, dict] = {b["Id"]: dict(b) for b in (boxsets or [])}
        self.library_items: list[dict] = [dict(i) for i in (library_items or [])]
        self.members: dict[str, list[str]] = {k: list(v) for k, v in (members or {}).items()}
        self.images: dict[tuple[str, str], list[bytes]] = dict(images or {})
        self.calls: list[tuple[str, str, dict | None, dict | None]] = []
        self.req_calls: list[tuple[str, str]] = []
        self._next_id = 100

    def request_json(self, method: str, endpoint: str, *, params=None, json_body=None):
        self.calls.append((method, endpoint, dict(params) if params else None, dict(json_body) if isinstance(json_body, dict) else None))
        p = params or {}
        if endpoint == "/emby/System/Info":
            return {"ServerName": "AlexNas91", "Version": "4.9.5.0", "Id": "srv-1"}
        if endpoint == "/emby/Users":
            return [{"Id": "admin-1", "Policy": {"IsAdministrator": True}}]
        if endpoint == "/emby/Library/Media/Updated":
            return None
        if method == "POST" and endpoint == "/emby/Collections":
            ids = [x for x in str(p.get("Ids") or "").split(",") if x]
            if not ids:
                raise ec.EmbyHttpError(500, "Object reference not set to an instance of an object.")
            self._next_id += 1
            bid = f"bs-{self._next_id}"
            self.boxsets[bid] = {
                "Id": bid, "Name": p.get("Name") or "", "Overview": "", "Type": "BoxSet",
                "ProviderIds": {}, "LockedFields": [], "LockData": False, "ImageTags": {}, "BackdropImageTags": [],
            }
            self.members[bid] = ids
            return {"Id": bid}
        if endpoint.startswith("/emby/Users/admin-1/Items/"):
            bid = endpoint.rsplit("/", 1)[-1]
            if bid not in self.boxsets:
                raise ec.EmbyNotFoundError("404")
            return dict(self.boxsets[bid])
        if method == "POST" and endpoint.startswith("/emby/Items/"):
            bid = endpoint.rsplit("/", 1)[-1]
            if bid not in self.boxsets:
                raise ec.EmbyNotFoundError("404")
            self.boxsets[bid] = dict(json_body)
            return None
        if endpoint.startswith("/emby/Collections/") and endpoint.endswith("/Items"):
            bid = endpoint.split("/")[3]
            if bid not in self.boxsets:
                raise ec.EmbyNotFoundError("404")
            ids = [x for x in str(p.get("Ids") or "").split(",") if x]
            cur = self.members.setdefault(bid, [])
            if method == "POST":
                for i in ids:
                    if i not in cur:
                        cur.append(i)
            elif method == "DELETE":
                self.members[bid] = [x for x in cur if x not in ids]
            return None
        if endpoint == "/emby/Items":
            if p.get("Ids"):
                bid = str(p["Ids"])
                bs = self.boxsets.get(bid)
                return {"Items": [dict(bs, ChildCount=len(self.members.get(bid, [])))]} if bs else {"Items": []}
            if p.get("ParentId"):
                bid = str(p["ParentId"])
                by_id = {str(it["Id"]): it for it in self.library_items}
                return {"Items": [by_id[i] for i in self.members.get(bid, []) if i in by_id]}
            if p.get("IncludeItemTypes") == "BoxSet":
                return {"Items": [dict(bs, ChildCount=len(self.members.get(bid, []))) for bid, bs in self.boxsets.items()]}
            return {"Items": list(self.library_items)}
        return None

    def request(self, method: str, endpoint: str, **kw):
        self.req_calls.append((method, endpoint))
        if method == "DELETE" and endpoint.startswith("/emby/Items/") and "/Images/" not in endpoint:
            bid = endpoint.rsplit("/", 1)[-1]
            if bid not in self.boxsets:
                raise ec.EmbyNotFoundError("404")
            del self.boxsets[bid]
            self.members.pop(bid, None)
            return (204, {}, b"")
        if "/Images/" in endpoint:
            parts = endpoint.split("/")
            bid, kind = parts[3], parts[5]
            if method == "GET":
                imgs = self.images.get((bid, kind)) or []
                idx = int(parts[6]) if len(parts) > 6 and parts[6].isdigit() else 0
                if idx >= len(imgs):
                    raise ec.EmbyNotFoundError("404")
                return (200, {"content-type": "image/png"}, imgs[idx])
            if method == "POST":
                raw = base64.b64decode(kw.get("raw_body") or b"")
                if kind == "Primary":
                    self.images[(bid, kind)] = [raw]
                else:
                    self.images.setdefault((bid, kind), []).append(raw)
                if bid in self.boxsets:
                    if kind == "Primary":
                        self.boxsets[bid].setdefault("ImageTags", {})["Primary"] = "t1"
                    elif kind == "Backdrop":
                        self.boxsets[bid].setdefault("BackdropImageTags", []).append("b1")
                return (204, {}, b"")
            if method == "DELETE":
                imgs = self.images.get((bid, kind)) or []
                if not imgs:
                    raise ec.EmbyNotFoundError("404")
                imgs.pop(0)
                if bid in self.boxsets:
                    if kind == "Primary" and not imgs:
                        self.boxsets[bid].setdefault("ImageTags", {}).pop("Primary", None)
                    elif kind == "Backdrop" and self.boxsets[bid].get("BackdropImageTags"):
                        self.boxsets[bid]["BackdropImageTags"].pop(0)
                return (204, {}, b"")
        return (204, {}, b"")


class TestRoadmap117118E1Reconciler(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.temp_dir.name)
        env_map = {
            "MW_SETTINGS_FILE": f"{d}/settings.json",
            "MW_JOBS_STATE_FILE": f"{d}/jobs_state.json",
            "MW_ENV_FILE": f"{d}/.env",
            "MW_DATA_DIR": d,
            "MW_ACTION_LOG_FILE": f"{d}/action_log.jsonl",
            "FLASK_SECRET_KEY": "test-secret-117-118",
        }
        self.orig_env = {k: os.environ.get(k) for k in (*env_map, "EMBY_API_KEY")}
        os.environ.update(env_map)
        os.environ.pop("EMBY_API_KEY", None)
        ps._cached_settings = ps._cached_settings_path = ps._MOCK_SETTINGS = None
        self._clear_rl()

        self.inbox_dir, self.outbox_dir, self.nas_root = f"{d}/inbox", f"{d}/outbox", f"{d}/nas"
        for folder in (self.inbox_dir, self.outbox_dir, self.nas_root):
            os.makedirs(folder, exist_ok=True)
        ps.save_settings({
            "inbox_dir": self.inbox_dir, "outbox_dir": self.outbox_dir, "nas_root": self.nas_root,
            "media_server": "emby", "emby_enabled": True, "emby_auto_sync": True,
            "emby_url": "http://100.64.0.10:8096", "emby_allow_self_signed": False,
            "emby_local_path_prefix": "", "emby_remote_path_prefix": "", "onboarded": True, "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}],
            "sync_categories": [
                {"id": "1", "name": "Filme", "nas_sub": "Filme", "targets": {"nas": "Filme"}},
                {"id": "2", "name": "Serien", "nas_sub": "Serien", "targets": {"nas": "Serien"}},
                {"id": "3", "name": "Dokus", "nas_sub": "Dokus", "targets": {"nas": "Dokus"}},
            ],
        })
        ps.save_env_keys({"EMBY_API_KEY": "secret-token-117-118"})
        from gui.main import app
        self.client = app.test_client()

    def tearDown(self):
        ek.cancel_emby_background_sync()
        for k, v in self.orig_env.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        ps._cached_settings = ps._cached_settings_path = None
        self._clear_rl()
        self.temp_dir.cleanup()

    def _clear_rl(self):
        with system_api._emby_rate_limit_lock:
            system_api._emby_rate_limit_hits.clear()

    def _wf(self, path: str, text: str) -> str:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return os.path.realpath(path)

    def _rt(self, path: str) -> str:
        with open(path, "r", encoding="utf-8") as fh:
            return fh.read()

    def _conn(self, server: _FakeEmbyServer) -> ek.EmbyConnector:
        mc = MagicMock(api_key="secret-token-117-118", url_info={"host": "100.64.0.10"})
        mc.request_json.side_effect = server.request_json
        mc.request.side_effect = server.request
        return ek.EmbyConnector("http://100.64.0.10:8096", "secret-token-117-118", client=mc)

    def test_e1_ak1_baseline_conflict_schema_nfo_retry_lock_serialization_and_cleanup(self):
        # Obsolete in-memory revision & import_collection constructs removed
        for attr in ("_profile_state_revisions", "get_profile_state_revision", "bump_profile_state_revision"):
            self.assertFalse(hasattr(cs, attr))
        for attr in ("_artwork_last_action", "was_artwork_deleted", "is_artwork_bytes_superseded"):
            self.assertFalse(hasattr(ca, attr))
        self.assertFalse(hasattr(ek.NullMediaServerConnector, "import_collection"))
        self.assertNotIn("import_collection", dir(cs.CollectionMediaServerConnector))

        col = cs.create_collection({"name": "Halloween"})[0]
        self.assertIsNone(col["last_synced"])
        self.assertIsNone(col["pending_conflict"])

        # last_synced canonicalizes item_paths and excludes outbox_dir
        out_nfo = self._wf(os.path.join(self.outbox_dir, "Filme", "Tmp", "Tmp.nfo"), "<movie><title>Tmp</title></movie>")
        nas_b = self._wf(os.path.join(self.nas_root, "Filme", "B", "B.nfo"), "<movie><title>B</title></movie>")
        nas_a = self._wf(os.path.join(self.nas_root, "Filme", "A", "A.nfo"), "<movie><title>A</title></movie>")
        sha = hashlib.sha256(b"cover").hexdigest()
        upd = cs.update_collection_sync_metadata(
            col["id"],
            last_synced={
                "emby_id": "bs-1", "name": "Halloween", "description": "Grusel",
                "tmdb_collection_id": None, "cover_sha256": sha, "backdrop_sha256": None,
                "item_paths": [nas_b, out_nfo, nas_a, nas_a], "mw_locked": True, "synced_at": "2026-12-19T12:00:00Z",
            },
            pending_conflict={
                "kind": "emby_renamed",
                "summary": "Umbenannt api_key=LEAK123",
                "emby_id": "bs-1", "emby_name": "Gruselfilme", "emby_child_count": 3,
            },
        )
        self.assertEqual(upd["last_synced"]["item_paths"], sorted([nas_a, nas_b]))
        self.assertNotIn("LEAK123", upd["pending_conflict"]["summary"])
        self.assertEqual(upd["pending_conflict"]["kind"], "emby_renamed")

        with self.assertRaises(cs.CollectionValidationError):
            cs.update_collection_sync_metadata(col["id"], pending_conflict={"kind": "invalid_kind"})

        # patch_nfo_collection_membership: symlink rejected, 1 automatic retry on NfoConflictError
        sym = os.path.join(self.nas_root, "Filme", "A", "sym.nfo")
        os.symlink(nas_a, sym)
        self.assertFalse(cs.patch_nfo_collection_membership(sym, add_entry={"name": "Halloween"})[0])

        calls = {"n": 0}
        real_patch = nm.patch_nfo_fields
        def _flaky_patch(*args, **kwargs):
            calls["n"] += 1
            if calls["n"] == 1:
                raise nm.NfoConflictError("changed")
            return real_patch(*args, **kwargs)
        with patch.object(cs, "patch_nfo_fields", side_effect=_flaky_patch):
            ok, _ = cs.patch_nfo_collection_membership(nas_a, add_entry={"name": "Halloween"})
        self.assertEqual((ok, calls["n"]), (True, 2))
        self.assertIn("<name>Halloween</name>", self._rt(nas_a))

        # 2 consecutive NfoConflictErrors fail cleanly (max 1 retry)
        with patch.object(cs, "patch_nfo_fields", side_effect=nm.NfoConflictError("still changed")):
            ok2, _ = cs.patch_nfo_collection_membership(nas_a, remove_name="Halloween")
        self.assertFalse(ok2)

        # Concurrency serialization: sync_media_collections & promote_collection_item_path wait on profile_op_lock
        lock = cs.get_profile_operation_lock(col["id"])
        lock.acquire()
        done_ev = threading.Event()
        t = threading.Thread(target=lambda: (cs.sync_media_collections(out_nfo, [{"id": col["id"]}], media_type="doku", title="Tmp"), done_ev.set()))
        t.start()
        self.assertFalse(done_ev.wait(timeout=0.05))
        lock.release()
        self.assertTrue(done_ev.wait(timeout=2.0))
        t.join(timeout=2.0)

        lock.acquire()
        prom_ev = threading.Event()
        t2 = threading.Thread(target=lambda: (cs.promote_collection_item_path(out_nfo, nas_a), prom_ev.set()))
        t2.start()
        self.assertFalse(prom_ev.wait(timeout=0.05))
        lock.release()
        self.assertTrue(prom_ev.wait(timeout=2.0))
        t2.join(timeout=2.0)
        self.assertEqual(cs.get_collection(col["id"])["items"][0]["media_type"], "doku")

    def test_e1_ak2_tombstone_lifecycle_k1_404_and_readonly_get(self):
        # K1: Deleting with delete_emby=True while Emby is disabled writes tombstone (0o600)
        cfg = ps.load_settings()
        cfg["emby_enabled"] = False
        ps.save_settings(cfg)
        col = cs.create_collection({"name": "WegDamit"})[0]
        cs.update_collection_sync_metadata(col["id"], emby_id="bs-del-k1", sync_state="synced")

        res = cs.delete_collection(col["id"], cleanup_nfos=False, delete_emby=True)
        self.assertEqual((res["emby_delete"]["ok"], res["emby_delete"]["queued"]), (False, True))
        self.assertEqual(stat.S_IMODE(os.stat(ep.get_emby_pending_file_path()).st_mode), 0o600)
        self.assertTrue(ep.has_delete_tombstone(emby_id="bs-del-k1", name="WegDamit"))

        # GET /api/collections is strictly read-only and reports emby_auto_sync + tombstone count
        g = self.client.get("/api/collections").get_json()
        self.assertEqual((g["emby_pending_count"], g["emby_auto_sync"], g["emby_enabled"]), (1, True, False))

        # Re-enabling Emby & running reconcile_all deletes BoxSet and never re-imports it
        srv = _FakeEmbyServer(boxsets=[{"Id": "bs-del-k1", "Name": "WegDamit", "Type": "BoxSet"}])
        conn = self._conn(srv)
        conn.reconcile_all()
        self.assertEqual(ep.list_delete_tombstones(), [])
        self.assertNotIn("bs-del-k1", srv.boxsets)
        self.assertEqual(cs.list_collections(), [])

        # 404 on emby_id and name-only tombstone without remote BoxSet both clear cleanly
        ep.add_delete_tombstone("00000000-0000-4000-8000-000000000001", emby_id="bs-gone-404", name="Gone")
        ep.add_delete_tombstone("00000000-0000-4000-8000-000000000002", emby_id=None, name="NameOnlyGone")
        rep = conn.reconcile_all()
        self.assertEqual((ep.list_delete_tombstones(), rep["failed"]), ([], []))

    def test_e1_ak3_117_lockdata_tmdb_strip_logo_cleanup_and_backdrop_slot0(self):
        # Free theme collection with foreign Tmdb ID -> strips Tmdb (case-insensitive), keeps Imdb/Genres, locks Name+Overview, cleans Logo/Thumb
        srv = _FakeEmbyServer(
            boxsets=[{
                "Id": "bs-free", "Name": "Halloween", "Overview": "", "Type": "BoxSet",
                "ProviderIds": {"tmdb": "91361", "Imdb": "tt12345"},
                "LockedFields": ["Genres"], "LockData": False,
                "ImageTags": {}, "BackdropImageTags": ["b0", "b1"],
            }],
            library_items=[{"Id": "mv-1", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "H1", "H1.mkv"), "Name": "H1"}],
            images={
                ("bs-free", "Logo"): [b"logo"],
                ("bs-free", "Thumb"): [b"thumb"],
                ("bs-free", "Backdrop"): [b"old-b0", b"old-b1"],
            },
        )
        conn = self._conn(srv)
        col = cs.create_collection({"name": "Halloween", "description": "Gruselabend"})[0]
        nfo = self._wf(os.path.join(self.nas_root, "Filme", "H1", "H1.nfo"), "<movie><title>H1</title></movie>")
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode(b"\xff\xd8\xff\xe0BD\xff\xd9")):
            bd_id = ca.process_and_save_artwork_bytes(col["id"], "backdrop", _png(640, 360))["artwork_id"]
        cs.update_collection_sync_metadata(col["id"], emby_id="bs-free", backdrop_artwork_id=bd_id, items=[{"nfo_path": nfo, "media_type": "movie", "title": "H1"}])

        res = conn.reconcile_collection(col["id"], force_artwork_types={"backdrop"})
        self.assertEqual(res["state"], "synced")
        dto = srv.boxsets["bs-free"]
        self.assertNotIn("tmdb", {k.lower() for k in dto["ProviderIds"]})
        self.assertEqual(dto["ProviderIds"].get("Imdb"), "tt12345")
        self.assertEqual((dto["LockData"], set(dto["LockedFields"])), (True, {"Genres", "Name", "Overview"}))
        self.assertIn(("DELETE", "/emby/Items/bs-free/Images/Logo"), srv.req_calls)
        self.assertIn(("DELETE", "/emby/Items/bs-free/Images/Thumb"), srv.req_calls)
        # Old Backdrop/0 slots cleared BEFORE POST Backdrop; push_artwork ran AFTER assign_items
        self.assertEqual(srv.images[("bs-free", "Backdrop")], [b"\xff\xd8\xff\xe0BD\xff\xd9"])
        del_bd_idx = srv.req_calls.index(("DELETE", "/emby/Items/bs-free/Images/Backdrop/0"))
        post_bd_idx = srv.req_calls.index(("POST", "/emby/Items/bs-free/Images/Backdrop"))
        self.assertLess(del_bd_idx, post_bd_idx)

        # Without foreign Tmdb ID, existing manual Logo/Thumb stay untouched
        srv.images[("bs-free", "Logo")] = [b"manual-logo"]
        srv.req_calls.clear()
        cs.update_collection(col["id"], {"description": "Noch gruseliger"})
        conn.reconcile_collection(col["id"])
        self.assertNotIn(("DELETE", "/emby/Items/bs-free/Images/Logo"), srv.req_calls)

        # Converting free (mw_locked=True) -> TMDb series unlocks ONLY Name/Overview and keeps LockData=True while Genres remains
        cs.update_collection(col["id"], {"tmdb_collection_id": "91361"})
        conn.reconcile_collection(col["id"])
        dto2 = srv.boxsets["bs-free"]
        self.assertEqual((dto2["ProviderIds"]["Tmdb"], dto2["LockedFields"], dto2["LockData"]), ("91361", ["Genres"], True))
        self.assertFalse(cs.get_collection(col["id"])["last_synced"]["mw_locked"])

    def test_e1_ak4_reconciler_bidirectional_series_backfill_conflicts_and_resolve_api(self):
        # _build_local_nfo_index works with empty nas_root when storage_targets has type=="nas"
        cfg = ps.load_settings()
        cfg["nas_root"] = ""
        ps.save_settings(cfg)
        nfo_m1 = self._wf(os.path.join(self.nas_root, "Filme", "Film1", "Film1.nfo"), "<movie><title>Film1</title></movie>")
        nfo_m2 = self._wf(os.path.join(self.nas_root, "Filme", "Film2", "Film2.nfo"), "<movie><title>Film2</title></movie>")
        nfo_tv = self._wf(os.path.join(self.nas_root, "Serien", "Dark", "tvshow.nfo"), "<tvshow><title>Dark</title></tvshow>")
        nfo_doku = self._wf(os.path.join(self.nas_root, "Dokus", "Alpen", "Alpen.nfo"), "<movie><title>Alpen</title></movie>")
        out_nfo = self._wf(os.path.join(self.outbox_dir, "Filme", "Pending", "Pending.nfo"), "<movie><title>Pending</title></movie>")

        srv = _FakeEmbyServer(
            boxsets=[{"Id": "bs-tv-new", "Name": "Lieblingsserien", "Overview": "Top", "Type": "BoxSet", "ProviderIds": {}, "ImageTags": {}, "BackdropImageTags": []}],
            library_items=[
                {"Id": "em-m1", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "Film1", "Film1.mkv"), "Name": "Film1"},
                {"Id": "em-tv", "Type": "Series", "Path": os.path.join(self.nas_root, "Serien", "Dark"), "Name": "Dark"},
                {"Id": "em-doku", "Type": "Movie", "Path": os.path.join(self.nas_root, "Dokus", "Alpen", "Alpen.mkv"), "Name": "Alpen"},
            ],
            members={"bs-tv-new": ["em-tv"]},
        )
        conn = self._conn(srv)

        # Unresolved local NAS item keeps sync_state=="pending" (never stamps synced prematurely)
        c_new = cs.create_collection({"name": "Abendprogramm", "description": "Mix"})[0]
        cs.update_collection_sync_metadata(c_new["id"], items=[
            {"nfo_path": nfo_doku, "media_type": "doku", "title": "Alpen"},
            {"nfo_path": nfo_m2, "media_type": "movie", "title": "Film2"},  # not yet in Emby!
            {"nfo_path": out_nfo, "media_type": "movie", "title": "Pending"},
        ])
        rep = conn.reconcile_all()
        c_new_after = cs.get_collection(c_new["id"])
        self.assertEqual(c_new_after["sync_state"], "pending")
        self.assertIn("1 Titel offen", c_new_after["connector_hint"])
        self.assertIsNone(c_new_after["last_synced"])
        # Outbox item and media_type=="doku" preserved!
        by_p = {it["nfo_path"]: it for it in c_new_after["items"]}
        self.assertEqual((by_p[nfo_doku]["media_type"], out_nfo in by_p), ("doku", True))

        # Step 3 auto-imported "Lieblingsserien" AND backfilled <set> into tvshow.nfo!
        self.assertEqual(rep["imported"], 1)
        self.assertIn("<name>Lieblingsserien</name>", self._rt(nfo_tv))

        # Now Emby indexes Film2 -> reconcile completes and seals last_synced
        srv.library_items.append({"Id": "em-m2", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "Film2", "Film2.mkv"), "Name": "Film2"})
        conn.reconcile_collection(c_new["id"])
        c_synced = cs.get_collection(c_new["id"])
        self.assertEqual(c_synced["sync_state"], "synced")
        self.assertEqual(c_synced["last_synced"]["item_paths"], sorted([nfo_doku, nfo_m2]))
        bid = c_synced["emby_id"]

        # Mass-deletion brake: Emby reports 0 members when baseline & local >= 2 -> emby_members_missing
        srv.members[bid] = []
        r_brake = conn.reconcile_collection(c_new["id"])
        self.assertEqual((r_brake["state"], r_brake["conflict_kind"]), ("conflict", "emby_members_missing"))
        self.assertEqual(len(cs.get_collection(c_new["id"])["items"]), 3)  # nothing deleted!

        # Resolve keep_local restores members in Emby
        conn.resolve_conflict(c_new["id"], "keep_local")
        self.assertEqual(set(srv.members[bid]), {"em-doku", "em-m2"})

        # Emby removes 1 item -> emby_removed_items conflict; resolve accept_emby cleans profile + NFO
        cs.patch_nfo_collection_membership(nfo_m2, add_entry={"name": "Abendprogramm"})
        srv.members[bid] = ["em-doku"]
        r_rem = conn.reconcile_collection(c_new["id"])
        self.assertEqual((r_rem["state"], r_rem["conflict_kind"]), ("conflict", "emby_removed_items"))
        conn.resolve_conflict(c_new["id"], "accept_emby")
        self.assertNotIn("<name>Abendprogramm</name>", self._rt(nfo_m2))
        self.assertNotIn(nfo_m2, [it["nfo_path"] for it in cs.get_collection(c_new["id"])["items"]])

        # Emby renames BoxSet -> emby_renamed; resolve accept_emby -> 409 if collides with 3rd profile
        cs.create_collection({"name": "Kollision3"})
        srv.boxsets[bid]["Name"] = "Kollision3"
        r_ren = conn.reconcile_collection(c_new["id"])
        self.assertEqual((r_ren["state"], r_ren["conflict_kind"]), ("conflict", "emby_renamed"))
        with patch("gui.core.emby_connector.get_media_server_connector", return_value=conn):
            self.assertEqual(self.client.get(f"/api/collections/{c_new['id']}/resolve").status_code, 405)
            self.assertEqual(self.client.post(f"/api/collections/{c_new['id']}/resolve", json={"action": "accept_emby"}).status_code, 409)
            # Rename to unique name succeeds via REST /resolve
            srv.boxsets[bid]["Name"] = "Abend-Spezial"
            conn.reconcile_collection(c_new["id"])
            r_ok = self.client.post(f"/api/collections/{c_new['id']}/resolve", json={"action": "accept_emby"})
            self.assertEqual((r_ok.status_code, r_ok.get_json()["collection"]["name"]), (200, "Abend-Spezial"))

        # Vanished BoxSet -> emby_deleted; accept_emby deletes local profile + cleans NFOs
        del srv.boxsets[bid]
        r_del = conn.reconcile_collection(c_new["id"])
        self.assertEqual((r_del["state"], r_del["conflict_kind"]), ("conflict", "emby_deleted"))
        with patch("gui.core.emby_connector.get_media_server_connector", return_value=conn):
            r_acc = self.client.post(f"/api/collections/{c_new['id']}/resolve", json={"action": "accept_emby"})
        self.assertEqual((r_acc.status_code, r_acc.get_json()["deleted_local"]), (200, True))
        with self.assertRaises(cs.CollectionNotFoundError):
            cs.get_collection(c_new["id"])

        # Transient EmbyHttpError sets pending (NEVER conflict)
        c_tr = cs.create_collection({"name": "TransientTest"})[0]
        mc_http = MagicMock(api_key="tok", url_info={"host": "100.64.0.10"})
        mc_http.request_json.side_effect = ec.EmbyHttpError(503, "Busy")
        conn_http = ek.EmbyConnector("http://100.64.0.10:8096", "tok", client=mc_http)
        self.assertEqual(conn_http.reconcile_collection(c_tr["id"])["state"], "pending")
        self.assertEqual(cs.get_collection(c_tr["id"])["sync_state"], "pending")

        # Obsolete /emby/import/* endpoints removed from Flask url_map
        from gui.main import app
        self.assertFalse(hasattr(ek.EmbyConnector, "preview_import"))
        self.assertFalse(hasattr(ek.EmbyConnector, "apply_import"))
        rules = [r.rule for r in app.url_map.iter_rules()]
        self.assertFalse(any("/collections/emby/import/" in rule for rule in rules))
        self.assertIn(self.client.get("/api/collections/emby/import/preview").status_code, (400, 404, 405))
        self.assertIn(self.client.post("/api/collections/emby/import/apply", json={}).status_code, (400, 404, 405))

    def test_e1_ak5_auto_sync_setting_lock_hierarchy_and_bounded_timer(self):
        # emby_auto_sync default True + strict bool validation in POST /api/settings
        self.assertTrue(ps.DEFAULT_SETTINGS["emby_auto_sync"])
        self.assertEqual(self.client.post("/api/settings", json={"emby_auto_sync": "false"}).status_code, 400)
        self.assertEqual(self.client.post("/api/settings", json={"emby_auto_sync": 0}).status_code, 400)
        self.assertEqual(self.client.post("/api/settings", json={"emby_auto_sync": False}).status_code, 200)
        self.assertFalse(self.client.get("/api/collections").get_json()["emby_auto_sync"])
        self.assertFalse(ek.schedule_emby_background_sync(0.05))  # disabled when emby_auto_sync=False

        # Re-enable emby_auto_sync -> coalescing timer runs reconcile_all(blocking=False)
        self.assertEqual(self.client.post("/api/settings", json={"emby_auto_sync": True}).status_code, 200)
        ran = threading.Event()
        with patch.object(ek.EmbyConnector, "reconcile_all", side_effect=lambda blocking=True: (ran.set(), {"synced": 0})[1]) as m_rec:
            self.assertTrue(ek.schedule_emby_background_sync(0.05))
            self.assertTrue(ek.schedule_emby_background_sync(0.05))  # coalesces previous timer
            self.assertTrue(ran.wait(timeout=2.0))
            self.assertEqual(m_rec.call_count, 1)
            self.assertEqual(m_rec.call_args.kwargs.get("blocking"), False)

        # Timer automatically retries while pending > 0 and stops once synced (bounded backoff)
        runs = {"n": 0}
        done_retry = threading.Event()
        def _retry_rec(blocking=True):
            runs["n"] += 1
            if runs["n"] >= 2:
                done_retry.set()
                return {"synced": 1, "pending": 0}
            return {"synced": 0, "pending": 1}
        with patch.object(ek.EmbyConnector, "reconcile_all", side_effect=_retry_rec):
            self.assertTrue(ek.schedule_emby_background_sync(0.02))
            self.assertTrue(done_retry.wait(timeout=2.0))
            self.assertEqual(runs["n"], 2)

        # Deadlock safety: reconcile_collection never acquires _reconcile_all_lock; reconcile_all(blocking=False) skips when busy
        nfo_lf = self._wf(os.path.join(self.nas_root, "Filme", "LF", "LF.nfo"), "<movie><title>LF</title></movie>")
        srv = _FakeEmbyServer(library_items=[{"Id": "em-lf", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "LF", "LF.mkv"), "Name": "LF"}])
        conn = self._conn(srv)
        col = cs.create_collection({"name": "LockFree"})[0]
        cs.sync_media_collections(nfo_lf, [{"id": col["id"]}], media_type="movie", title="LF")
        with ek._reconcile_all_lock:
            self.assertTrue(conn.reconcile_all(blocking=False).get("busy"))
            self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")

    def test_e1_ak4_resolve_keep_local_branches_artwork_delete_and_transfer_timer(self):
        nfo_1 = self._wf(os.path.join(self.nas_root, "Filme", "F1", "F1.nfo"), "<movie><title>F1</title></movie>")
        nfo_2 = self._wf(os.path.join(self.nas_root, "Filme", "F2", "F2.nfo"), "<movie><title>F2</title></movie>")
        srv = _FakeEmbyServer(
            boxsets=[
                {"Id": "bs-a", "Name": "Reihe", "Overview": "", "Type": "BoxSet", "ProviderIds": {}, "ImageTags": {}, "BackdropImageTags": []},
                {"Id": "bs-dup", "Name": "Reihe", "Overview": "", "Type": "BoxSet", "ProviderIds": {}, "ImageTags": {}, "BackdropImageTags": []},
            ],
            library_items=[{"Id": "em-1", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "F1", "F1.mkv"), "Name": "F1"}],
            members={"bs-a": ["em-1"], "bs-dup": []},
        )
        conn = self._conn(srv)

        # Initial baseline with matching name merges silently; unlinked duplicate triggers unlinked_collision with local_profile_emby_id
        col = cs.create_collection({"name": "Reihe", "description": "Meine"})[0]
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode(b"\xff\xd8\xff\xe0COV\xff\xd9")):
            cov_id = ca.process_and_save_artwork_bytes(col["id"], "cover", _png())["artwork_id"]
        cs.update_collection_sync_metadata(col["id"], emby_id="bs-a", cover_artwork_id=cov_id)
        conn.reconcile_all()
        c_hit = cs.get_collection(col["id"])
        self.assertEqual((c_hit["sync_state"], c_hit["pending_conflict"]["kind"], c_hit["pending_conflict"]["local_profile_emby_id"]), ("conflict", "unlinked_collision", "bs-a"))
        self.assertIn("<name>Reihe</name>", self._rt(nfo_1))

        # keep_local on unlinked_collision with alive existing emby_id keeps bs-a
        conn.resolve_conflict(col["id"], "keep_local")
        self.assertEqual((cs.get_collection(col["id"])["emby_id"], cs.get_collection(col["id"])["sync_state"]), ("bs-a", "synced"))

        # Local cover deletion (hash -> None) deletes Primary image in Emby during regular diff
        ca.delete_collection_artwork_file(col["id"], "cover")
        cs.update_collection_sync_metadata(col["id"], cover_artwork_id=None)
        conn.reconcile_collection(col["id"])
        self.assertIn(("DELETE", "/emby/Items/bs-a/Images/Primary"), srv.req_calls)
        self.assertIsNone(cs.get_collection(col["id"])["last_synced"]["cover_sha256"])

        # Both-sides rename -> name_drift
        cs.update_collection(col["id"], {"name": "Reihe Lokal"})
        srv.boxsets["bs-a"]["Name"] = "Reihe Emby"
        self.assertEqual(conn.reconcile_collection(col["id"])["conflict_kind"], "name_drift")
        conn.resolve_conflict(col["id"], "keep_local")
        self.assertEqual(srv.boxsets["bs-a"]["Name"], "Reihe Lokal")

        # keep_local on emby_deleted recreates BoxSet cleanly with metadata, LockData & members
        del srv.boxsets["bs-a"]
        del srv.boxsets["bs-dup"]
        self.assertEqual(conn.reconcile_collection(col["id"])["conflict_kind"], "emby_deleted")
        conn.resolve_conflict(col["id"], "keep_local")
        reborn = cs.get_collection(col["id"])
        self.assertEqual(reborn["sync_state"], "synced")
        self.assertNotEqual(reborn["emby_id"], "bs-a")
        self.assertTrue(srv.boxsets[reborn["emby_id"]]["LockData"])
        self.assertEqual(srv.members[reborn["emby_id"]], ["em-1"])

        # /resolve HTTP guards: 405 Allow header, 403 cross-site, 429 rate-limit
        r_405 = self.client.get(f"/api/collections/{col['id']}/resolve")
        self.assertEqual((r_405.status_code, r_405.headers.get("Allow")), (405, "POST, OPTIONS"))
        self.assertEqual(self.client.post(f"/api/collections/{col['id']}/resolve", json={"action": "keep_local"}, headers={"Sec-Fetch-Site": "cross-site"}).status_code, 403)
        self._clear_rl()
        for _ in range(5):
            self.assertEqual(self.client.post(f"/api/collections/{col['id']}/resolve", json={"action": "keep_local"}).status_code, 400)
        self.assertEqual(self.client.post(f"/api/collections/{col['id']}/resolve", json={"action": "keep_local"}).status_code, 429)

        # sync_media_item_with_emby_safe schedules background sync ONLY when pending
        cs.sync_media_collections(nfo_2, [{"id": col["id"]}], media_type="movie", title="F2")
        with patch.object(ek, "get_media_server_connector", return_value=conn), \
             patch.object(ek, "schedule_emby_background_sync") as m_sched:
            r_hook = ek.sync_media_item_with_emby_safe(nfo_2, media_type="movie", title="F2")
            self.assertEqual(r_hook["queued"], 1)
            m_sched.assert_called_once()
            # Once Emby indexes F2, hook syncs immediately and does NOT schedule timer
            m_sched.reset_mock()
            srv.library_items.append({"Id": "em-2", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "F2", "F2.mkv"), "Name": "F2"})
            r_hook2 = ek.sync_media_item_with_emby_safe(nfo_2, media_type="movie", title="F2")
            self.assertEqual((r_hook2["synced"], r_hook2["queued"]), (1, 0))
            m_sched.assert_not_called()

    def test_e1_non_destructive_keep_local_auth_scope_mid_404_deleted_file_and_nfo_lock(self):
        nfo_1 = self._wf(os.path.join(self.nas_root, "Filme", "K1", "K1.nfo"), "<movie><title>K1</title></movie>")
        nfo_2 = self._wf(os.path.join(self.nas_root, "Filme", "K2", "K2.nfo"), "<movie><title>K2</title></movie>")
        nfo_3 = self._wf(os.path.join(self.nas_root, "Filme", "K3", "K3.nfo"), "<movie><title>K3</title></movie>")
        srv = _FakeEmbyServer(
            boxsets=[{"Id": "bs-unlinked", "Name": "Schatz", "Overview": "Remote", "Type": "BoxSet", "ProviderIds": {}, "ImageTags": {}, "BackdropImageTags": []}],
            library_items=[
                {"Id": "em-1", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "K1", "K1.mkv"), "Name": "K1"},
                {"Id": "em-2", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "K2", "K2.mkv"), "Name": "K2"},
                {"Id": "em-3", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "K3", "K3.mkv"), "Name": "K3"},
            ],
            members={"bs-unlinked": ["em-2"]},
        )
        conn = self._conn(srv)

        # 1. keep_local on unlinked_collision (emby_id=None) preserves existing Emby members non-destructively
        col = cs.create_collection({"name": "Schatz", "description": "Lokal"})[0]
        cs.update_collection_sync_metadata(col["id"], items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "K1"}])
        self.assertEqual(conn.reconcile_collection(col["id"])["conflict_kind"], "unlinked_collision")
        conn.resolve_conflict(col["id"], "keep_local")
        self.assertEqual(set(srv.members["bs-unlinked"]), {"em-1", "em-2"})
        self.assertEqual(srv.boxsets["bs-unlinked"]["Overview"], "Lokal")
        self.assertIn("<name>Schatz</name>", self._rt(nfo_2))

        # 2. keep_local on emby_removed_items restores removed local item AND preserves newly added Emby item
        srv.members["bs-unlinked"] = ["em-2", "em-3"]  # em-1 removed in Emby, em-3 added in Emby
        self.assertEqual(conn.reconcile_collection(col["id"])["conflict_kind"], "emby_removed_items")
        conn.resolve_conflict(col["id"], "keep_local")
        self.assertEqual(set(srv.members["bs-unlinked"]), {"em-1", "em-2", "em-3"})
        self.assertIn("<name>Schatz</name>", self._rt(nfo_3))

        # 3. Deleted local file never pollutes last_synced and causes no false emby_removed_items
        nfo_gone = os.path.join(self.nas_root, "Filme", "Gone", "Gone.nfo")
        cs.update_collection_sync_metadata(col["id"], items=[*cs.get_collection(col["id"])["items"], {"nfo_path": nfo_gone, "media_type": "movie", "title": "Gone"}])
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")
        self.assertNotIn(os.path.realpath(nfo_gone), cs.get_collection(col["id"])["last_synced"]["item_paths"])
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")

        # 4. Mid-reconcile 404 (EmbyNotFoundError during assign_items after BoxSet vanished) -> emby_deleted conflict
        nfo_4 = self._wf(os.path.join(self.nas_root, "Filme", "K4", "K4.nfo"), "<movie><title>K4</title></movie>")
        srv.library_items.append({"Id": "em-4", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "K4", "K4.mkv"), "Name": "K4"})
        cs.sync_media_collections(nfo_4, [{"id": col["id"]}], media_type="movie", title="K4")
        real_req_json = srv.request_json
        def _vanish_on_assign(m, ep_, *, params=None, json_body=None):
            if m == "POST" and ep_ == "/emby/Collections/bs-unlinked/Items":
                srv.boxsets.pop("bs-unlinked", None)
                raise ec.EmbyNotFoundError("404 vanished")
            return real_req_json(m, ep_, params=params, json_body=json_body)
        conn.client.request_json.side_effect = _vanish_on_assign
        r_mid404 = conn.reconcile_collection(col["id"])
        self.assertEqual((r_mid404["state"], r_mid404["conflict_kind"]), ("conflict", "emby_deleted"))

        # 5. Global EmbyAuthError in reconcile_all does not clobber synced or existing pending_conflict profiles;
        #    _mark_conflict(pid, hint, pending_conflict=None) clears stale pending_conflict
        c_sync = cs.create_collection({"name": "AlreadySynced"})[0]
        cs.update_collection_sync_metadata(c_sync["id"], emby_id="bs-ok", sync_state="synced")
        c_pend = cs.create_collection({"name": "WasPending"})[0]
        cs.update_collection_sync_metadata(c_pend["id"], emby_id="bs-p", sync_state="pending")
        mc_auth = MagicMock(api_key="tok", url_info={"host": "100.64.0.10"})
        mc_auth.request_json.side_effect = ec.EmbyAuthError("HTTP 401")
        conn_auth = ek.EmbyConnector("http://100.64.0.10:8096", "tok", client=mc_auth)
        rep_auth = conn_auth.reconcile_all()
        self.assertEqual(cs.get_collection(c_sync["id"])["sync_state"], "synced")
        self.assertEqual(cs.get_collection(col["id"])["pending_conflict"]["kind"], "emby_deleted")
        self.assertEqual((cs.get_collection(c_pend["id"])["sync_state"], cs.get_collection(c_pend["id"])["pending_conflict"]), ("conflict", None))
        self.assertTrue(rep_auth["failed"])
        conn_auth._mark_conflict(col["id"], "HTTP 401", pending_conflict=None)
        self.assertIsNone(cs.get_collection(col["id"])["pending_conflict"])

        # 6. update_collection rename releases _collections_lock while patching NFOs
        entered, release = threading.Event(), threading.Event()
        list_ok = [False]
        real_patch_mem = cs.patch_nfo_collection_membership
        def _slow_patch(*args, **kwargs):
            entered.set()
            release.wait(timeout=3.0)
            return real_patch_mem(*args, **kwargs)
        with patch.object(cs, "patch_nfo_collection_membership", side_effect=_slow_patch):
            th = threading.Thread(target=lambda: cs.update_collection(col["id"], {"name": "Schatz Neu"}))
            th.start()
            self.assertTrue(entered.wait(timeout=2.0))
            list_ok[0] = bool(cs.list_collections())
            release.set()
            th.join(timeout=3.0)
        self.assertTrue(list_ok[0])

    def test_empty_unlinked_collection_defers_emby_post_until_first_item(self):
        """Emby 4.9.5.0 rejects POST /emby/Collections without Ids (HTTP 500): keep local/pending cleanly until >=1 item resolves."""
        srv = _FakeEmbyServer()
        conn = self._conn(srv)

        # 1. Empty profile (0 items) stays sync_state == 'local' (no pending spam, no POST /emby/Collections)
        c_empty = cs.create_collection({"name": "Zeitreise", "description": "Epochen"})[0]
        res_empty = conn.reconcile_collection(c_empty["id"])
        self.assertEqual((res_empty["ok"], res_empty["state"], res_empty.get("deferred_empty")), (True, "local", True))
        self.assertNotIn(("POST", "/emby/Collections"), [(c[0], c[1]) for c in srv.calls])
        c_after = cs.get_collection(c_empty["id"])
        self.assertEqual((c_after["sync_state"], c_after["emby_id"], c_after["pending_conflict"]), ("local", None, None))
        self.assertIn("sobald der erste Titel zugewiesen ist", c_after["connector_hint"])

        # reconcile_all counts 0 pending and 0 failed[] for empty profiles on stock
        rep_all = conn.reconcile_all()
        self.assertEqual((rep_all["pending"], rep_all["failed"]), (0, []))

        # 2. Outbox-only item (before NAS transfer) also stays sync_state == 'local' with NAS-transfer hint
        out_nfo = self._wf(os.path.join(self.outbox_dir, "Filme", "Out1", "Out1.nfo"), "<movie><title>Out1</title></movie>")
        cs.update_collection_sync_metadata(c_empty["id"], items=[{"nfo_path": out_nfo, "media_type": "movie", "title": "Out1"}])
        res_out = conn.reconcile_collection(c_empty["id"])
        self.assertEqual((res_out["ok"], res_out["state"]), (True, "local"))
        self.assertEqual(cs.get_collection(c_empty["id"])["connector_hint"], "Wartet auf NAS-Transfer für zugewiesene Titel.")

        # 3. Unlinked collision sets pending_conflict; when colliding Emby BoxSet vanishes, next reconcile clears pending_conflict
        c_coll = cs.create_collection({"name": "KollisionLeer"})[0]
        srv.boxsets["bs-existing"] = {
            "Id": "bs-existing", "Name": "KollisionLeer", "Overview": "", "Type": "BoxSet",
            "ProviderIds": {}, "ImageTags": {}, "BackdropImageTags": [],
        }
        res_coll = conn.reconcile_collection(c_coll["id"])
        self.assertEqual((res_coll["state"], res_coll["conflict_kind"]), ("conflict", "unlinked_collision"))
        del srv.boxsets["bs-existing"]
        res_cleared = conn.reconcile_collection(c_coll["id"])
        c_coll_after = cs.get_collection(c_coll["id"])
        self.assertEqual((res_cleared["state"], c_coll_after["sync_state"], c_coll_after["pending_conflict"]), ("local", "local", None))

        # 4. emby_deleted + keep_local with 0 items clears emby_id & pending_conflict and falls back to 'local' without HTTP 500
        c_del0 = cs.create_collection({"name": "GeloeschtLeer"})[0]
        cs.update_collection_sync_metadata(c_del0["id"], emby_id="bs-gone", sync_state="synced")
        self.assertEqual(conn.reconcile_collection(c_del0["id"])["conflict_kind"], "emby_deleted")
        r_keep0 = conn.resolve_conflict(c_del0["id"], "keep_local")
        self.assertEqual(
            (r_keep0["collection"]["sync_state"], r_keep0["collection"]["emby_id"], r_keep0["collection"]["pending_conflict"]),
            ("local", None, None),
        )

        # 5. Real NAS item assigned before Emby finishes indexing -> sync_state == 'pending' for background retry
        nfo_tt = self._wf(os.path.join(self.nas_root, "Filme", "MIB3", "MIB3.nfo"), "<movie><title>MIB3</title></movie>")
        cs.sync_media_collections(nfo_tt, [{"id": c_empty["id"]}], media_type="movie", title="MIB3")
        res_unres = conn.reconcile_collection(c_empty["id"])
        self.assertEqual((res_unres["ok"], res_unres["state"], res_unres.get("deferred_empty")), (False, "pending", True))
        self.assertIn("1 Titel offen", cs.get_collection(c_empty["id"])["connector_hint"])

        # 6. Once Emby indexes the first item, reconcile creates the BoxSet with Ids, LockData, and seals baseline
        srv.library_items.append({"Id": "em-mib3", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "MIB3", "MIB3.mkv"), "Name": "MIB3"})
        res_ok = conn.reconcile_collection(c_empty["id"])
        self.assertEqual(res_ok["state"], "synced")
        c_final = cs.get_collection(c_empty["id"])
        self.assertTrue(bool(c_final["emby_id"]))
        self.assertEqual(c_final["last_synced"]["item_paths"], [nfo_tt])
        self.assertTrue(c_final["last_synced"]["mw_locked"])

    def test_backdrop_6slot_self_heal_mid_push_recovery_remote_adopt_and_open_unresolved(self):
        """Self-heal 6+ duplicate backdrops, recover mid-push errors, adopt remote first images safely, and avoid redundant open_unresolved pushes."""
        nfo_1 = self._wf(os.path.join(self.nas_root, "Filme", "W1", "W1.nfo"), "<movie><title>W1</title></movie>")
        nfo_2 = self._wf(os.path.join(self.nas_root, "Filme", "W2", "W2.nfo"), "<movie><title>W2</title></movie>")
        bd_jpeg = b"\xff\xd8\xff\xe0BD_LOCAL\xff\xd9"
        cov_jpeg = b"\xff\xd8\xff\xe0COV_REMOTE\xff\xd9"
        bd_rem_jpeg = b"\xff\xd8\xff\xe0BD_REMOTE\xff\xd9"

        # 1. Self-heal 6 existing duplicate Backdrop slots (> old limit 5) on an already synced profile + idempotent 2nd pass
        col = cs.create_collection({"name": "Weihnachten"})[0]
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode(bd_jpeg)):
            bd_info = ca.process_and_save_artwork_bytes(col["id"], "backdrop", _png(1280, 720))
        cs.update_collection_sync_metadata(
            col["id"], emby_id="bs-6", backdrop_artwork_id=bd_info["artwork_id"], sync_state="synced",
            items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "W1"}],
            last_synced={
                "emby_id": "bs-6", "name": "Weihnachten", "description": "", "tmdb_collection_id": None,
                "cover_sha256": None, "backdrop_sha256": bd_info["sha256"], "item_paths": [nfo_1],
                "mw_locked": True, "synced_at": "2026-12-20T10:00:00Z",
            },
        )
        srv = _FakeEmbyServer(
            boxsets=[{
                "Id": "bs-6", "Name": "Weihnachten", "Overview": "", "Type": "BoxSet",
                "ProviderIds": {}, "LockedFields": ["Name", "Overview"], "LockData": True,
                "ImageTags": {}, "BackdropImageTags": [f"b{i}" for i in range(6)],
            }],
            library_items=[{"Id": "em-w1", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "W1", "W1.mkv"), "Name": "W1"}],
            members={"bs-6": ["em-w1"]},
            images={("bs-6", "Backdrop"): [bd_jpeg] * 6},
        )
        conn = self._conn(srv)
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")
        self.assertEqual(srv.images[("bs-6", "Backdrop")], [bd_jpeg])
        self.assertEqual(len(srv.boxsets["bs-6"]["BackdropImageTags"]), 1)
        srv.req_calls.clear()
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")
        self.assertEqual([c for c in srv.req_calls if "/Images/" in c[1]], [])

        # Isolated backdrop removal clears 7+ backdrop slots without touching Primary cover; missing remote artwork restores on next sync
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode(cov_jpeg)):
            cov_info = ca.process_and_save_artwork_bytes(col["id"], "cover", _png(400, 600))
        cs.update_collection_sync_metadata(col["id"], cover_artwork_id=cov_info["artwork_id"])
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")
        self.assertEqual(srv.images[("bs-6", "Primary")], [cov_jpeg])
        srv.images[("bs-6", "Backdrop")] = [bd_jpeg] * 7
        srv.boxsets["bs-6"]["BackdropImageTags"] = [f"b{i}" for i in range(7)]
        conn.delete_artwork({"id": col["id"], "emby_id": "bs-6"}, "backdrop")
        self.assertEqual((srv.images[("bs-6", "Backdrop")], srv.images[("bs-6", "Primary")]), ([], [cov_jpeg]))
        # Missing remote backdrop (0 slots in Emby while local backdrop is set) is automatically restored on regular reconcile
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")
        self.assertEqual(srv.images[("bs-6", "Backdrop")], [bd_jpeg])

        # 2. Mid-push EmbyConnectionError AFTER _clear_backdrop_slots clears last_synced.backdrop_sha256 -> retry restores Slot 0
        srv.images[("bs-6", "Backdrop")] = [bd_jpeg] * 6
        srv.boxsets["bs-6"]["BackdropImageTags"] = [f"b{i}" for i in range(6)]
        fail_post = {"on": True}
        real_srv_req = srv.request

        def _flaky_post(m, ep_, **kw):
            if fail_post["on"] and m == "POST" and ep_.endswith("/Images/Backdrop"):
                fail_post["on"] = False
                raise ec.EmbyConnectionError("dropped after slot clear")
            return real_srv_req(m, ep_, **kw)

        conn.client.request.side_effect = _flaky_post
        r_drop = conn.reconcile_collection(col["id"])
        self.assertEqual(r_drop["state"], "pending")
        self.assertEqual(srv.images[("bs-6", "Backdrop")], [])
        self.assertIsNone(cs.get_collection(col["id"])["last_synced"]["backdrop_sha256"])
        r_recover = conn.reconcile_collection(col["id"])
        self.assertEqual(r_recover["state"], "synced")
        self.assertEqual(srv.images[("bs-6", "Backdrop")], [bd_jpeg])
        self.assertEqual(cs.get_collection(col["id"])["last_synced"]["backdrop_sha256"], bd_info["sha256"])

        # 3. Remote first-image adoption on linked, locally empty collection (1 slot, identical multi-slot, ambiguous multi-slot & corrupt image)
        c_adopt = cs.create_collection({"name": "Klassiker 2010er"})[0]
        cs.update_collection_sync_metadata(
            c_adopt["id"], emby_id="bs-adopt", sync_state="synced",
            items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "W1"}],
            last_synced={
                "emby_id": "bs-adopt", "name": "Klassiker 2010er", "description": "", "tmdb_collection_id": None,
                "cover_sha256": None, "backdrop_sha256": None, "item_paths": [nfo_1],
                "mw_locked": True, "synced_at": "2027-01-01T10:00:00Z",
            },
        )
        png_cov, png_bd_a, png_bd_b = _png(400, 600), _png(640, 360), _png(800, 450)
        srv.boxsets["bs-adopt"] = {
            "Id": "bs-adopt", "Name": "Klassiker 2010er", "Overview": "", "Type": "BoxSet",
            "ProviderIds": {}, "LockedFields": ["Name", "Overview"], "LockData": True,
            "ImageTags": {"Primary": "p1"}, "BackdropImageTags": ["d0", "d1"],
        }
        srv.members["bs-adopt"] = ["em-w1"]
        # Ambiguous remote backdrops (2 distinct images) -> cover adopted, backdrops untouched in Emby & local backdrop stays None
        srv.images[("bs-adopt", "Primary")] = [png_cov]
        srv.images[("bs-adopt", "Backdrop")] = [png_bd_a, png_bd_b]

        def _reenc_by_size(in_p: str, out_p: str, timeout=8) -> bool:
            with open(in_p, "rb") as rfh:
                raw = rfh.read()
            with open(out_p, "wb") as fh:
                fh.write(cov_jpeg if raw == png_cov else bd_rem_jpeg)
            return True

        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_reenc_by_size):
            self.assertEqual(conn.reconcile_collection(c_adopt["id"])["state"], "synced")
            adopted_1 = cs.get_collection(c_adopt["id"])
            self.assertIsNotNone(adopted_1["cover_artwork_id"])
            self.assertIsNone(adopted_1["backdrop_artwork_id"])
            self.assertEqual(len(srv.images[("bs-adopt", "Backdrop")]), 2)

            # Safety brake for >10 remote backdrops on locally empty profile -> skips without deleting Slot 10+
            srv.images[("bs-adopt", "Backdrop")] = [png_bd_a] * 10 + [png_bd_b]
            srv.boxsets["bs-adopt"]["BackdropImageTags"] = [f"d{i}" for i in range(11)]
            self.assertEqual(conn.reconcile_collection(c_adopt["id"])["state"], "synced")
            self.assertIsNone(cs.get_collection(c_adopt["id"])["backdrop_artwork_id"])
            self.assertEqual(len(srv.images[("bs-adopt", "Backdrop")]), 11)

            # Identical duplicate backdrops in Emby -> adopted locally AND deduplicated to 1 slot in Emby in 1 pass
            srv.images[("bs-adopt", "Backdrop")] = [png_bd_a, png_bd_a, png_bd_a]
            srv.boxsets["bs-adopt"]["BackdropImageTags"] = ["d0", "d1", "d2"]
            self.assertEqual(conn.reconcile_collection(c_adopt["id"])["state"], "synced")
            adopted_2 = cs.get_collection(c_adopt["id"])
            self.assertIsNotNone(adopted_2["backdrop_artwork_id"])
            self.assertEqual(srv.images[("bs-adopt", "Backdrop")], [bd_rem_jpeg])
            self.assertEqual(adopted_2["last_synced"]["backdrop_sha256"], hashlib.sha256(bd_rem_jpeg).hexdigest())

            # Step 3 discovery auto-import in reconcile_all deduplicates identical multi-slot backdrops in 1 pass
            srv.boxsets["bs-disc-dup"] = {
                "Id": "bs-disc-dup", "Name": "NeuEntdecktDup", "Overview": "", "Type": "BoxSet",
                "ProviderIds": {}, "LockedFields": [], "LockData": False,
                "ImageTags": {}, "BackdropImageTags": ["x0", "x1", "x2"],
            }
            srv.members["bs-disc-dup"] = ["em-w1"]
            srv.images[("bs-disc-dup", "Backdrop")] = [png_bd_a, png_bd_a, png_bd_a]
            self.assertEqual(conn.reconcile_all()["imported"], 1)
            self.assertEqual(srv.images[("bs-disc-dup", "Backdrop")], [bd_rem_jpeg])

            # unlinked_collision + accept_emby adopts Emby artwork AND clears stale local artwork when Emby slot is empty or ambiguous/corrupt
            c_coll = cs.create_collection({"name": "Kollisionsbild"})[0]
            ca.process_and_save_artwork_bytes(c_coll["id"], "cover", _png(400, 600))
            ca.process_and_save_artwork_bytes(c_coll["id"], "backdrop", _png(1280, 720))
            cs.update_collection_sync_metadata(
                c_coll["id"], cover_artwork_id=f"{c_coll['id']}_cover", backdrop_artwork_id=f"{c_coll['id']}_backdrop",
                items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "W1"}],
            )
            srv.boxsets["bs-coll-emby"] = {
                "Id": "bs-coll-emby", "Name": "Kollisionsbild", "Overview": "Aus Emby", "Type": "BoxSet",
                "ProviderIds": {}, "LockedFields": [], "LockData": False,
                "ImageTags": {}, "BackdropImageTags": ["bc0", "bc1"],
            }
            srv.members["bs-coll-emby"] = ["em-w1"]
            srv.images[("bs-coll-emby", "Backdrop")] = [b"corrupt-bytes", png_bd_b]
            self.assertEqual(conn.reconcile_collection(c_coll["id"])["conflict_kind"], "unlinked_collision")
            conn.resolve_conflict(c_coll["id"], "accept_emby")
            c_coll_done = cs.get_collection(c_coll["id"])
            self.assertEqual((c_coll_done["description"], c_coll_done["cover_artwork_id"], c_coll_done["backdrop_artwork_id"]), ("Aus Emby", None, None))
            self.assertEqual(srv.images.get(("bs-coll-emby", "Primary"), []), [])
            self.assertEqual(srv.images[("bs-coll-emby", "Backdrop")], [b"corrupt-bytes", png_bd_b])

            # Positive accept_emby case: valid Emby Primary + identical multi-slot Backdrop overwrite local & deduplicate Emby
            c_coll_ok = cs.create_collection({"name": "KollisionGueltig"})[0]
            cs.update_collection_sync_metadata(c_coll_ok["id"], items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "W1"}])
            srv.boxsets["bs-coll-ok"] = {
                "Id": "bs-coll-ok", "Name": "KollisionGueltig", "Overview": "", "Type": "BoxSet",
                "ProviderIds": {}, "LockedFields": [], "LockData": False,
                "ImageTags": {"Primary": "pok"}, "BackdropImageTags": ["b0", "b1"],
            }
            srv.members["bs-coll-ok"] = ["em-w1"]
            srv.images[("bs-coll-ok", "Primary")] = [png_cov]
            srv.images[("bs-coll-ok", "Backdrop")] = [png_bd_a, png_bd_a]
            self.assertEqual(conn.reconcile_collection(c_coll_ok["id"])["conflict_kind"], "unlinked_collision")
            conn.resolve_conflict(c_coll_ok["id"], "accept_emby")
            c_ok_done = cs.get_collection(c_coll_ok["id"])
            self.assertTrue(bool(c_ok_done["cover_artwork_id"]) and bool(c_ok_done["backdrop_artwork_id"]))
            self.assertEqual(srv.images[("bs-coll-ok", "Backdrop")], [bd_rem_jpeg])

            # unlinked_collision + keep_local on locally empty profile clears foreign Emby image and stays None on subsequent reconcile
            c_keep = cs.create_collection({"name": "LokalLeerBehalten"})[0]
            cs.update_collection_sync_metadata(c_keep["id"], items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "W1"}])
            srv.boxsets["bs-keep-emby"] = {
                "Id": "bs-keep-emby", "Name": "LokalLeerBehalten", "Overview": "Fremd", "Type": "BoxSet",
                "ProviderIds": {}, "LockedFields": [], "LockData": False,
                "ImageTags": {"Primary": "pk"}, "BackdropImageTags": [],
            }
            srv.members["bs-keep-emby"] = ["em-w1"]
            srv.images[("bs-keep-emby", "Primary")] = [png_cov]
            self.assertEqual(conn.reconcile_collection(c_keep["id"])["conflict_kind"], "unlinked_collision")
            conn.resolve_conflict(c_keep["id"], "keep_local")
            self.assertIsNone(cs.get_collection(c_keep["id"])["cover_artwork_id"])
            self.assertEqual(srv.images.get(("bs-keep-emby", "Primary"), []), [])
            self.assertEqual(conn.reconcile_collection(c_keep["id"])["state"], "synced")
            self.assertIsNone(cs.get_collection(c_keep["id"])["cover_artwork_id"])

        # Corrupt remote image bytes do not fail reconcile or delete Emby image
        c_corrupt = cs.create_collection({"name": "KorruptTest"})[0]
        cs.update_collection_sync_metadata(c_corrupt["id"], emby_id="bs-bad", items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "W1"}])
        srv.boxsets["bs-bad"] = {
            "Id": "bs-bad", "Name": "KorruptTest", "Overview": "", "Type": "BoxSet",
            "ProviderIds": {}, "LockedFields": [], "LockData": False, "ImageTags": {"Primary": "bad"}, "BackdropImageTags": [],
        }
        srv.members["bs-bad"] = ["em-w1"]
        srv.images[("bs-bad", "Primary")] = [b"not-an-image"]
        self.assertEqual(conn.reconcile_collection(c_corrupt["id"])["state"], "synced")
        self.assertEqual(srv.images[("bs-bad", "Primary")], [b"not-an-image"])

        # 4. open_unresolved updates pushed artwork hashes on existing baseline -> 0 redundant re-uploads during retries
        bd_v2 = b"\xff\xd8\xff\xe0BD_V2\xff\xd9"
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode(bd_v2)):
            ca.process_and_save_artwork_bytes(col["id"], "backdrop", _png(1280, 720))
        cs.sync_media_collections(nfo_2, [{"id": col["id"]}], media_type="movie", title="W2")
        srv.req_calls.clear()
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "pending")
        self.assertEqual(srv.req_calls.count(("POST", "/emby/Items/bs-6/Images/Backdrop")), 1)
        self.assertEqual(cs.get_collection(col["id"])["last_synced"]["backdrop_sha256"], hashlib.sha256(bd_v2).hexdigest())

        # Background retry while W2 is still unindexed + final run once W2 is indexed -> 0 additional backdrop POSTs
        srv.req_calls.clear()
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "pending")
        # Also verify artwork deletion during open_unresolved updates baseline to None and does not re-DELETE on final sync
        ca.delete_collection_artwork_file(col["id"], "backdrop")
        cs.update_collection_sync_metadata(col["id"], backdrop_artwork_id=None)
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "pending")
        self.assertIsNone(cs.get_collection(col["id"])["last_synced"]["backdrop_sha256"])
        srv.req_calls.clear()
        srv.library_items.append({"Id": "em-w2", "Type": "Movie", "Path": os.path.join(self.nas_root, "Filme", "W2", "W2.mkv"), "Name": "W2"})
        self.assertEqual(conn.reconcile_collection(col["id"])["state"], "synced")
        self.assertEqual([c for c in srv.req_calls if "/Images/" in c[1]], [])


if __name__ == "__main__":
    unittest.main()
