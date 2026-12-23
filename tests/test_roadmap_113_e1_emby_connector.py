"""Unit tests for ROADMAP #113 E1 (Emby Client, Connector, Pending, Artwork, REST, Hooks)."""

import base64
import hashlib
import os
import shutil
import socket
import ssl
import stat
import struct
import tempfile
import threading
import unittest
import uuid
import zlib
from unittest.mock import MagicMock, patch

import gui.api.system_api as system_api
import gui.core.collection_artwork as ca
import gui.core.collections as cs
import gui.core.emby_client as ec
import gui.core.emby_connector as ek
import gui.core.emby_pending as ep
import gui.core.persistence as ps
import gui.mw_metadata as mw_metadata
import gui.workers.processor as processor


def _png(w: int = 400, h: int = 600) -> bytes:
    ihdr_d = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    ihdr = struct.pack(">I", len(ihdr_d)) + b"IHDR" + ihdr_d + struct.pack(">I", zlib.crc32(b"IHDR" + ihdr_d) & 0xFFFFFFFF)
    idat_d = zlib.compress(b"\x00\x00\x00\x00")
    idat = struct.pack(">I", len(idat_d)) + b"IDAT" + idat_d + struct.pack(">I", zlib.crc32(b"IDAT" + idat_d) & 0xFFFFFFFF)
    iend = struct.pack(">I", 0) + b"IEND" + struct.pack(">I", zlib.crc32(b"IEND") & 0xFFFFFFFF)
    return b"\x89PNG\r\n\x1a\n" + ihdr + idat + iend


def _png_url(w: int = 400, h: int = 600) -> str:
    return "data:image/png;base64," + base64.b64encode(_png(w, h)).decode("ascii")


def _fake_reencode(_in_p: str, out_p: str, timeout=8) -> bool:
    with open(out_p, "wb") as fh:
        fh.write(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9")
    return True


class _FakeHttpResp:
    def __init__(self, status: int, body: bytes = b"{}", headers=None):
        self.status, self._body, self._headers = status, body, headers or [("Content-Type", "application/json")]

    def getheaders(self):
        return list(self._headers)

    def read(self, amt=None):
        return self._body if amt is None else self._body[:amt]


class _BaseEmbyTestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        d = os.path.realpath(self.temp_dir.name)
        env_map = {"MW_SETTINGS_FILE": f"{d}/settings.json", "MW_JOBS_STATE_FILE": f"{d}/jobs_state.json", "MW_ENV_FILE": f"{d}/.env", "MW_DATA_DIR": d, "MW_ACTION_LOG_FILE": f"{d}/action_log.jsonl", "FLASK_SECRET_KEY": "test-secret-113"}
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
            "media_server": "emby", "emby_enabled": False, "emby_url": "", "emby_allow_self_signed": False,
            "emby_local_path_prefix": "", "emby_remote_path_prefix": "", "onboarded": True, "password_hash": "",
            "storage_targets": [{"id": "nas", "type": "nas", "root_path": self.nas_root, "enabled": True}],
            "sync_categories": [{"id": "1", "name": "Filme", "nas_sub": "/Filme", "targets": {"nas": "/Filme"}}, {"id": "2", "name": "Serien", "nas_sub": "/Serien", "targets": {"nas": "/Serien"}}],
        })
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

    def _enable_emby(self, url="http://100.64.0.10:8096", key="super-secret-emby-key-9876", lp="", rp=""):
        ps.save_env_keys({"EMBY_API_KEY": key})
        cfg = ps.load_settings()
        cfg.update({"media_server": "emby", "emby_enabled": True, "emby_url": url, "emby_local_path_prefix": lp, "emby_remote_path_prefix": rp})
        ps.save_settings(cfg)

    def _col(self, name: str, **kw) -> dict:
        return cs.create_collection({"name": name, **kw})[0]

    def _get(self, cid: str) -> dict:
        return cs.get_collection(cid)

    def _upd(self, cid: str, **kw) -> dict:
        return cs.update_collection_sync_metadata(cid, **kw)

    def _mk_conn(self, req_json=None, req=None, host="100.64.0.10", lp="", rp=""):
        mc = MagicMock(api_key="tok", url_info={"host": host})
        if req_json is not None:
            if callable(req_json) or isinstance(req_json, BaseException):
                mc.request_json.side_effect = req_json
            else:
                mc.request_json.return_value = req_json
        if req is not None:
            if callable(req):
                mc.request.side_effect = req
            else:
                mc.request.return_value = req
        return ek.EmbyConnector("http://100.64.0.10:8096", "tok", local_path_prefix=lp, remote_path_prefix=rp, client=mc), mc

    def _wf(self, path: str, content: str) -> str:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(content)
        return path

    def _rt(self, path: str) -> str:
        with open(path, "r", encoding="utf-8") as fh:
            return fh.read()

    def _p(self, *parts: str) -> str:
        return os.path.join(self.nas_root, *parts)

    def _emby_stub(self, bs_id: str, bs_name: str, items: list[dict], calls: list | None = None):
        members: list[str] = []
        by_id = {str(it.get("Id") or ""): it for it in items if it.get("Id")}
        def _fn(m, ep_, *, params=None, json_body=None):
            if calls is not None:
                calls.append((m, ep_))
            if ep_ == "/emby/System/Info":
                return {"ServerName": "nas-ts", "Version": "4.8"}
            if ep_ == f"/emby/Collections/{bs_id}/Items":
                ids = [x for x in str((params or {}).get("Ids") or "").split(",") if x]
                if m == "POST":
                    for i in ids:
                        if i not in members:
                            members.append(i)
                elif m == "DELETE":
                    for i in ids:
                        if i in members:
                            members.remove(i)
                return None
            if ep_ == "/emby/Items":
                p = params or {}
                if p.get("Ids") == bs_id:
                    return {"Items": [{"Id": bs_id, "Name": bs_name, "Type": "BoxSet"}]}
                if p.get("ParentId") == bs_id:
                    return {"Items": [by_id[i] for i in members if i in by_id]}
                if p.get("IncludeItemTypes") == "BoxSet":
                    return {"Items": [{"Id": bs_id, "Name": bs_name, "Type": "BoxSet"}]}
                return {"Items": items}
            if ep_ == "/emby/Users":
                return [{"Id": "u1", "Policy": {"IsAdministrator": True}}]
            if ep_ == f"/emby/Users/u1/Items/{bs_id}":
                return {"Id": bs_id, "Name": bs_name, "Type": "BoxSet"}
            return None
        return _fn


class TestEmbyClientSecurity(_BaseEmbyTestCase):
    """E1-AK1..E1-AK4: URL/IP/TLS hardening, DNS pinning, token protection, no blind retry/redirects."""

    def test_e1_ak1_url_ip_port_and_tls(self):
        for u in (
            "http://8.8.8.8:8096", "http://1.1.1.1", "http://169.254.169.254:8096", "http://0.0.0.0:8096",
            "http://2130706433:8096", "http://0177.0.0.1:8096", "http://127.1:8096", "http://0x7f000001:8096",
            "http://user:pass@127.0.0.1:8096", "http://[fe80::1%25eth0]:8096", "http://[fe80::1%eth0]:8096",
            "http://[::ffff:8.8.8.8]:8096", "http://[::ffff:169.254.169.254]:8096", "http://[2001:4860:4860::8888]:8096",
            "http://[::]:8096", "ftp://127.0.0.1:8096", "http://127.0.0.1:0", "http://127.0.0.1:70000",
            "http://127.0.0.1:8096?api_key=abc", "http://[fe80::1:8096",
        ):
            with self.subTest(url=u), self.assertRaises(ec.EmbyValidationError):
                ec.validate_emby_url(u)
        for u, port in (
            ("http://127.0.0.1:8096", 8096), ("http://10.0.0.5:18096", 18096), ("http://172.16.4.2:9000", 9000),
            ("http://192.168.1.50:8096", 8096), ("http://100.64.0.42:8096", 8096), ("https://[::1]:8920", 8920),
            ("http://[fc00::1]:8096", 8096), ("http://[fe80::1]:8096", 8096), ("http://[::ffff:127.0.0.1]:8096", 8096),
            ("https://nas-ts:8443/emby", 8443),
        ):
            info = ec.validate_emby_url(u)
            self.assertEqual((info["port"], info["base_path"].endswith("/emby")), (port, False))
        c_s = ec.EmbyClient("https://100.64.0.10:8920", "tok123", allow_self_signed=False)._build_ssl_context("100.64.0.10")
        c_p = ec.EmbyClient("https://100.64.0.10:8920", "tok123", allow_self_signed=True)
        ctx_p = c_p._build_ssl_context("100.64.0.10")
        self.assertEqual((c_s.verify_mode, c_s.check_hostname, ctx_p.verify_mode, ctx_p.check_hostname, c_p._build_ssl_context("8.8.8.8").verify_mode), (ssl.CERT_REQUIRED, True, ssl.CERT_NONE, False, ssl.CERT_REQUIRED))

    def test_e1_ak2_dns_rebinding_pinning(self):
        mixed = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 8920)) for ip in ("8.8.8.8", "169.254.169.254", "100.64.0.22")]
        rebind = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 8920))]
        cap, raw_sock, fake_ctx = {"addr": None, "sni": None, "headers": {}, "target": ""}, MagicMock(), MagicMock()
        raw_sock.connect.side_effect = lambda a: cap.__setitem__("addr", a)
        fake_ctx.wrap_socket.side_effect = lambda s, server_hostname=None: (cap.__setitem__("sni", server_hostname) or MagicMock())

        def _fake_req(conn_self, m, target, body=None, headers=None):
            conn_self.connect()
            cap["target"], cap["headers"] = target, dict(headers or {})

        with patch("socket.getaddrinfo", side_effect=[mixed, rebind]) as m_dns, patch("socket.socket", return_value=raw_sock), \
             patch.object(ec.EmbyClient, "_build_ssl_context", return_value=fake_ctx), \
             patch.object(ec._PinnedHTTPSConnection, "request", _fake_req), \
             patch.object(ec._PinnedHTTPSConnection, "getresponse", return_value=_FakeHttpResp(200, b'{"ServerName":"nas-ts"}')):
            data = ec.EmbyClient("https://nas-ts:8920", "secret-token-xyz").request_json("GET", "/emby/System/Info")
        self.assertEqual((data["ServerName"], m_dns.call_count, cap["addr"], cap["sni"], cap["headers"]["Host"], cap["headers"]["X-Emby-Token"]), ("nas-ts", 1, ("100.64.0.22", 8920), "nas-ts", "nas-ts:8920", "secret-token-xyz"))
        self.assertNotIn("api_key", cap["target"])
        with patch("socket.getaddrinfo", return_value=rebind), self.assertRaises(ec.EmbyValidationError):
            ec.resolve_and_validate_ips("evil.example", 8096)

    def test_e1_ak3_token_env_dns_and_bools(self):
        ex_path = os.path.join(ps.APP_ROOT, ".env.example")
        ex_before, secret = self._rt(ex_path), "tok-ultra-secret-4242"
        self.assertIn("EMBY_API_KEY", ex_before)
        r = self.client.post("/api/settings", json={"media_server": "emby", "emby_enabled": True, "emby_url": "http://100.64.0.10:8096", "emby_api_key": secret})
        self.assertEqual((r.status_code, stat.S_IMODE(os.stat(ps.get_env_file_path()).st_mode), self._rt(ex_path)), (200, 0o600, ex_before))
        self.assertIn(secret, self._rt(ps.get_env_file_path()))
        self.assertNotIn(secret, self._rt(ps.get_settings_file_path()))
        r_get = self.client.get("/api/settings")
        self.assertEqual(r_get.get_json()["emby_api_key"], "****4242")
        self.assertNotIn(secret, r_get.get_data(as_text=True))
        for bad in ({"emby_api_key": "****4242"}, {"emby_api_key": "   "}, {"emby_api_key": 'a"b'}, {"emby_api_key": "a\nX=1"}, {"emby_url": "http://8.8.8.8:8096"}, {"emby_url": "http://[fe80::1:8096"}, {"emby_allow_self_signed": "false"}, {"emby_enabled": "false"}, {"emby_allow_self_signed": 1}):
            self.assertEqual(self.client.post("/api/settings", json=bad).status_code, 400)
        for ip, code in (("93.184.216.34", 400), ("100.64.0.10", 200)):
            with patch("socket.getaddrinfo", return_value=[(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 8096))]):
                self.assertEqual(self.client.post("/api/settings", json={"emby_url": "http://nas-ts:8096"}).status_code, code)
        self.assertEqual(self.client.post("/api/collections/emby/test", json={"emby_url": "https://100.64.0.10:8920", "emby_api_key": "k", "emby_allow_self_signed": "false"}).status_code, 400)
        with patch.object(ec._PinnedHTTPConnection, "request", side_effect=OSError(f"err {secret} api_key={secret}")):
            with self.assertRaises(ec.EmbyConnectionError) as ctx:
                ec.EmbyClient("http://127.0.0.1:8096", secret).request("GET", "/emby/System/Info")
        self.assertNotIn(secret, str(ctx.exception))

    def test_e1_ak4_no_blind_retry_and_redirect(self):
        with patch.object(ec._PinnedHTTPConnection, "request", return_value=None), patch.object(ec._PinnedHTTPConnection, "getresponse", return_value=_FakeHttpResp(302, b"", [("Location", "http://8.8.8.8/")])):
            with self.assertRaises(ec.EmbyRedirectError):
                ec.EmbyClient("http://127.0.0.1:8096", "tok123").request("GET", "/emby/System/Info")
        col, calls, server_bs = self._col("Doku - Afrika", description="Kontinent"), [], []
        nfo_af = self._wf(self._p("Filme", "Serengeti", "Serengeti.nfo"), "<movie><title>Serengeti</title></movie>")
        self._upd(col["id"], items=[{"nfo_path": nfo_af, "media_type": "doku", "title": "Serengeti"}])

        def fake_json(m, ep_, *, params=None, json_body=None):
            calls.append((m, ep_))
            if m == "GET" and ep_ == "/emby/Items":
                p = params or {}
                if p.get("Ids") == "bs-77":
                    return {"Items": list(server_bs)}
                if p.get("ParentId") == "bs-77":
                    return {"Items": []}
                return (
                    {"Items": list(server_bs)}
                    if p.get("IncludeItemTypes") == "BoxSet"
                    else {"Items": [{"Id": "mv-af", "Type": "Movie", "Path": self._p("Filme", "Serengeti", "Serengeti.mkv"), "Name": "Serengeti"}]}
                )
            if m == "POST" and ep_ == "/emby/Collections":
                server_bs.append({"Id": "bs-77", "Name": "Doku - Afrika", "Type": "BoxSet"})
                raise ec.EmbyConnectionError("Read timed out")
            if ep_ == "/emby/Users":
                return [{"Id": "u1", "Policy": {"IsAdministrator": True}}]
            if ep_ == "/emby/Users/u1/Items/bs-77":
                return {"Id": "bs-77", "Name": "Doku - Afrika", "Type": "BoxSet", "ProviderIds": None, "Genres": None}
            return None

        conn, _ = self._mk_conn(req_json=fake_json)
        self.assertEqual(conn.sync_collection(col)["state"], "pending")
        # Second reconcile detects existing BoxSet as unlinked_collision without duplicate POST
        res2 = conn.sync_collection(self._get(col["id"]))
        self.assertEqual((res2["state"], res2["conflict_kind"], calls.count(("POST", "/emby/Collections"))), ("conflict", "unlinked_collision", 1))
        res3 = conn.resolve_conflict(col["id"], "keep_local")
        self.assertEqual((res3["collection"]["sync_state"], res3["collection"]["emby_id"], calls.count(("POST", "/emby/Collections"))), ("synced", "bs-77", 1))


class TestEmbyConnectorPendingAndArtwork(_BaseEmbyTestCase):
    """E1-AK5..E1-AK8 + Round-1 critical/important regressions."""

    def test_e1_ak5_delete_invariant_requires_verified_boxset(self):
        cid = self._col("Sichere Sammlung")["id"]
        self._upd(cid, emby_id="item-99", sync_state="synced")
        conn, mc = self._mk_conn()

        for payload in ({"Items": [{"Id": "item-99", "Type": "Movie"}]}, {"Items": []}):
            self._upd(cid, sync_state="synced", connector_hint="")
            mc.request_json.return_value = payload
            self.assertFalse(conn.delete_collection(self._get(cid))["deleted"])
            mc.request.assert_not_called()
            self.assertEqual(self._get(cid)["sync_state"], "conflict")

        mc.request_json.return_value = {"Items": [{"Id": "item-99", "Type": "BoxSet"}]}
        self.assertTrue(conn.delete_collection(self._get(cid))["deleted"])
        mc.request.assert_called_once_with("DELETE", "/emby/Items/item-99", accept="*/*")

        self._enable_emby()
        c_keep, c_emby = self._col("LokalOnly")["id"], self._col("AuchInEmby")["id"]
        self._upd(c_keep, emby_id="bs-keep")
        self._upd(c_emby, emby_id="bs-del-off")
        with patch("gui.core.emby_connector.delete_collection_in_emby_best_effort") as m_del:
            self.assertEqual(self.client.delete(f"/api/collections/{c_keep}").status_code, 200)
            m_del.assert_not_called()
        with patch.object(ec.EmbyClient, "request_json", side_effect=ec.EmbyConnectionError("offline")):
            r_del = self.client.delete(f"/api/collections/{c_emby}?delete_emby=1")
        self.assertEqual((r_del.get_json()["emby_delete"]["queued"], [e["op"] for e in ep.list_delete_tombstones() if e["profile_id"] == c_emby]), (True, ["delete_collection"]))

    def test_e1_ak6_tombstone_store_dedup_capacity_and_vanished_404_conflict(self):
        p1 = self._col("Alpha")["id"]
        ep.add_delete_tombstone(p1, emby_id="bs-1", name="Alpha", reason="r1", token="secret-tok")
        ep.add_delete_tombstone(p1, emby_id="bs-1", name="Alpha", reason="r2 secret-tok", token="secret-tok")
        self.assertEqual(len(ep.list_delete_tombstones()), 1)
        self.assertNotIn("secret-tok", self._rt(ep.get_emby_pending_file_path()))

        # Legacy non-delete entries in emby_pending.json are dropped cleanly on load
        legacy_payload = {
            "version": 1,
            "entries": [
                {"op": "assign_item", "profile_id": p1, "item_path": "/tmp/a.nfo"},
                {"op": "delete_collection", "profile_id": p1, "emby_id": "bs-1", "folded_name": "alpha"},
            ],
        }
        ps.write_json_file(ep.get_emby_pending_file_path(), ep._pending_lock, legacy_payload)
        self.assertEqual([e["op"] for e in ep.list_delete_tombstones()], ["delete_collection"])

        del_500 = [{"op": "delete_collection", "profile_id": str(uuid.uuid4()), "emby_id": f"d{i}", "folded_name": f"n{i}", "reason": "d", "attempts": 0, "created_at": "2026-01-01T00:00:00Z", "updated_at": "2026-01-01T00:00:00Z", "last_error": ""} for i in range(500)]
        ps.write_json_file(ep.get_emby_pending_file_path(), ep._pending_lock, {"version": 2, "entries": del_500})
        with self.assertRaises(ep.PendingCapacityError):
            ep.add_delete_tombstone(str(uuid.uuid4()), emby_id="d501", name="Over", reason="full")
        self.assertEqual([e["emby_id"] for e in ep.list_delete_tombstones()][:2], ["d0", "d1"])

        # Vanished linked BoxSet (404) never silently recreates -> sets unlinked_collision or emby_deleted (b16)
        ep._save_tombstones_unlocked([])
        c3 = self._col("RebindTest")["id"]
        nfo = self._wf(self._p("Filme", "FilmA", "FilmA.nfo"), "<movie><title>FilmA</title><uniqueid type='tmdb'>555</uniqueid></movie>")
        self._upd(c3, emby_id="stale-404", sync_state="pending", items=[{"nfo_path": nfo, "media_type": "movie", "title": "FilmA"}])
        base_stub = self._emby_stub("fresh-bs", "RebindTest", [{"Id": "m-555", "Type": "Movie", "Path": "/other/FilmA.mkv", "ProviderIds": {"Tmdb": "555"}}])

        def fake_404(m, ep_, *, params=None, json_body=None):
            if ep_ == "/emby/Items" and (params or {}).get("Ids") == "stale-404":
                return {"Items": []}
            return base_stub(m, ep_, params=params, json_body=json_body)

        conn, _ = self._mk_conn(req_json=fake_404)
        conn.reconcile_all()
        self.assertEqual((self._get(c3)["sync_state"], self._get(c3)["pending_conflict"]["kind"], self._get(c3)["pending_conflict"]["emby_id"]), ("conflict", "unlinked_collision", "fresh-bs"))
        conn.resolve_conflict(c3, "accept_emby")
        self.assertEqual((self._get(c3)["emby_id"], self._get(c3)["sync_state"]), ("fresh-bs", "synced"))

    def test_e1_ak7_sync_state_transitions_write_failures_and_full_recovery(self):
        cid = self._col("StateTest")["id"]
        self.assertEqual(self._get(cid)["sync_state"], "local")
        for bad_hint in ("err api_key=abc123", "X-Emby-Token: secret", "http://x?token=xyz"):
            with self.assertRaises(cs.CollectionValidationError):
                cs.validate_connector_hint(bad_hint)

        self._upd(cid, emby_id="bs-10")
        cs.update_collection(cid, {"description": "V1"})
        self.assertEqual(self._get(cid)["sync_state"], "pending")

        conn, mc = self._mk_conn(req_json=self._emby_stub("bs-10", "StateTest", []), host="nas-ts")
        self.assertEqual(conn.reconcile_collection(self._get(cid), server_hint="Emby 4.8 · nas-ts")["state"], "synced")
        self.assertEqual(self._get(cid)["connector_hint"], "Emby 4.8 · nas-ts")
        cs.update_collection(cid, {"description": "V2"})
        self.assertEqual(self._get(cid)["sync_state"], "pending")
        mc.request_json.side_effect = ec.EmbyAuthError("HTTP 401")
        self.assertEqual((conn.reconcile_collection(self._get(cid))["state"], self._get(cid)["sync_state"]), ("conflict", "conflict"))

        # write_json_file=False must raise PendingStoreError and never claim queued=True
        self._enable_emby()
        c_wf = self._col("WriteFail")["id"]
        self._upd(c_wf, emby_id="bs-wf")
        with patch("gui.core.emby_pending.write_json_file", return_value=False):
            with self.assertRaises(ep.PendingStoreError):
                ep.add_delete_tombstone(c_wf, emby_id="bs-wf", name="WriteFail", reason="fail")
            with patch.object(ec.EmbyClient, "request_json", side_effect=ec.EmbyConnectionError("off")):
                r_d = ek.delete_collection_in_emby_best_effort(self._get(c_wf))
        self.assertFalse(bool(r_d.get("queued")))

        # reconcile_collection failure preserves pending state until Emby returns, then pushes metadata+items+artwork in one pass
        c_full = self._col("FullSync")["id"]
        nfo_f = self._wf(self._p("Filme", "Full", "Full.nfo"), "<movie><title>Full</title></movie>")
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode):
            art_id = ca.process_and_save_artwork_bytes(c_full, "cover", _png())["artwork_id"]
        self._upd(c_full, items=[{"nfo_path": nfo_f, "media_type": "movie", "title": "Full"}], cover_artwork_id=art_id)
        conn2, mc2 = self._mk_conn(req_json=ec.EmbyConnectionError("offline"))
        self.assertEqual(conn2.reconcile_collection(self._get(c_full))["state"], "pending")

        seen = []
        def _full_stub(m, ep_, *, params=None, json_body=None):
            seen.append((m, ep_))
            if ep_ == "/emby/System/Info":
                return {"ServerName": "nas-ts", "Version": "4.8"}
            if m == "POST" and ep_ == "/emby/Collections":
                return {"Id": "bs-full"}
            if ep_ == "/emby/Items":
                p = params or {}
                if p.get("IncludeItemTypes") == "BoxSet":
                    return {"Items": []}
                if p.get("Ids") == "bs-full":
                    return {"Items": [{"Id": "bs-full", "Name": "FullSync", "Type": "BoxSet"}]}
                return {"Items": [{"Id": "mv-full", "Type": "Movie", "Path": self._p("Filme", "Full", "Full.mkv")}]}
            if ep_ == "/emby/Users":
                return [{"Id": "u1", "Policy": {"IsAdministrator": True}}]
            if ep_ == "/emby/Users/u1/Items/bs-full":
                return {"Id": "bs-full", "Name": "FullSync", "Type": "BoxSet"}
            return None

        mc2.request_json.side_effect = _full_stub
        mc2.request.side_effect = lambda m, ep_, **kw: (seen.append((m, ep_)) or (204, {}, b""))
        conn2.reconcile_all()
        for exp in (("POST", "/emby/Items/bs-full"), ("POST", "/emby/Collections/bs-full/Items"), ("POST", "/emby/Items/bs-full/Images/Primary")):
            self.assertIn(exp, seen)
        self.assertEqual(self._get(c_full)["sync_state"], "synced")

    def test_e1_ak8_artwork_symlink_confinement_auto_import_and_shared_dir_mapping(self):
        cid = self._col("ArtTest")["id"]
        art_u = f"/api/collections/{cid}/artwork/cover"
        for bad_id in ("../../settings", f"{cid}_evil", "not-uuid_cover"):
            with self.assertRaises(cs.CollectionValidationError):
                ca.resolve_artwork_path_by_id(bad_id)

        ext_dir = os.path.join(self.temp_dir.name, "ext_art")
        os.makedirs(ext_dir, mode=0o755, exist_ok=True)
        os.chmod(ext_dir, 0o755)
        victim = self._wf(os.path.join(ext_dir, f"{cid}_cover.jpg"), "keep")
        art_link = ca.get_collection_artwork_dir()
        os.symlink(ext_dir, art_link)
        try:
            for fn in (lambda: ca.read_collection_artwork_bytes(cid, "cover"), lambda: ca.process_and_save_artwork_bytes(cid, "cover", _png()), lambda: ca.delete_collection_artwork_file(cid, "cover")):
                with self.assertRaises(cs.CollectionValidationError):
                    fn()
            self.assertEqual((stat.S_IMODE(os.stat(ext_dir).st_mode), os.path.isfile(victim)), (0o755, True))
        finally:
            os.unlink(art_link)

        for bad_url in ("data:image/png;base64," + base64.b64encode(b"nope").decode("ascii"), _png_url(100, 100), _png_url(7000, 7000)):
            self.assertEqual(self.client.post(art_u, json={"data_url": bad_url}).status_code, 400)

        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode) as m_re, \
             patch("gui.mw_metadata._validate_image_bytes_for_reencode", wraps=mw_metadata._validate_image_bytes_for_reencode) as m_v:
            r_up = self.client.post(art_u, json={"data_url": _png_url(400, 600)})
        self.assertEqual((r_up.status_code, m_re.call_count, m_v.call_args.kwargs.get("max_bytes"), stat.S_IMODE(os.stat(ca.get_collection_artwork_dir()).st_mode)), (200, 1, 15 * 1024 * 1024, 0o700))

        r_g = self.client.get(art_u)
        self.assertEqual((r_g.status_code, r_g.mimetype, r_g.headers.get("X-Content-Type-Options"), r_g.headers.get("Content-Security-Policy")), (200, "image/jpeg", "nosniff", "default-src 'none'"))
        self.assertEqual((self.client.delete(art_u).status_code, self._get(cid)["cover_artwork_id"], self.client.get(art_u).status_code), (200, None, 404))

        nfo_alpen = self._wf(self._p("Filme", "Alpen", "Alpen.nfo"), "<movie><title>Alpen</title><year>2022</year><uniqueid type='tmdb'>999</uniqueid></movie>")
        nfo_a, nfo_b, nfo_c = (self._wf(self._p("Filme", "Shared", f"{x}.nfo"), f"<movie><title>Film {x}</title></movie>") for x in ("A", "B", "C"))
        local_conf = self._col("Weihnachten", description="Eigene Beschreibung")
        self._enable_emby(lp=self.nas_root, rp="/emby_media")

        def fake_imp(m, ep_, *, params=None, json_body=None):
            if ep_ == "/emby/System/Info":
                return {"ServerName": "nas-ts", "Version": "4.8"}
            if ep_ == "/emby/Users":
                return [{"Id": "u1", "Policy": {"IsAdministrator": True}}]
            if ep_.startswith("/emby/Users/u1/Items/"):
                bid = ep_.rsplit("/", 1)[-1]
                return {"Id": bid, "Name": "Doku - Checker Tobi" if bid == "bs-new" else "Weihnachten", "Type": "BoxSet"}
            if m == "POST" and ep_ == "/emby/Collections":
                return {"Id": "bs-art"}
            p = params or {}
            if ep_ == "/emby/Items" and p.get("Ids") == "bs-conf":
                return {"Items": [{"Id": "bs-conf", "Name": "Weihnachten", "Type": "BoxSet", "Overview": "Fremdtext", "ProviderIds": {"Tmdb": "123"}}]}
            if ep_ == "/emby/Items" and p.get("IncludeItemTypes") == "BoxSet":
                return {"Items": [
                    {"Id": "bs-new", "Name": "Doku - Checker Tobi", "Overview": "Emby Text", "ProviderIds": {}, "ImageTags": {"Primary": "t1"}, "ChildCount": 2},
                    {"Id": "bs-conf", "Name": "Weihnachten", "Overview": "Fremdtext", "ProviderIds": {"Tmdb": "123"}, "ImageTags": {}, "ChildCount": 0},
                ]}
            if ep_ == "/emby/Items" and p.get("ParentId") == "bs-new":
                return {"Items": [
                    {"Id": "i1", "Name": "Alpen", "Type": "Movie", "Path": "/emby_media/Filme/Alpen/Alpen.mkv", "ProviderIds": {"Tmdb": "999"}},
                    {"Id": "i2", "Name": "Fehlt", "Type": "Movie", "Path": "/emby_media/Filme/Fehlt/Fehlt.mkv", "ProviderIds": {}},
                ]}
            return {"Items": []}

        conn, _ = self._mk_conn(req_json=fake_imp, req=(200, {"content-type": "image/png"}, _png(500, 750)), lp=self.nas_root, rp="/emby_media")
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode) as m_re:
            rep = conn.reconcile_all()
        self.assertEqual((rep["imported"], m_re.call_count), (1, 1))
        imported_col = next(c for c in cs.list_collections() if c["emby_id"] == "bs-new")
        self.assertEqual(imported_col["items"][0]["nfo_path"], os.path.realpath(nfo_alpen))
        self.assertIn("Doku - Checker Tobi", self._rt(nfo_alpen))
        conf_col = self._get(local_conf["id"])
        self.assertEqual((conf_col["sync_state"], conf_col["pending_conflict"]["kind"], conf_col["description"]), ("conflict", "unlinked_collision", "Eigene Beschreibung"))

        shared = [
            {"Id": "id-b", "Type": "Movie", "Path": "/emby_media/Filme/Shared/B.mkv", "Name": "Film B"},
            {"Id": "id-a", "Type": "Movie", "Path": "/emby_media/Filme/Shared/A.mkv", "Name": "Film A"},
            {"Id": "id-s", "Type": "Series", "Path": "/emby_media/Filme/Shared", "Name": "Shared Series"},
        ]
        self.assertEqual((conn.resolve_item(nfo_a, cached_items=shared), conn.resolve_item(nfo_c, cached_items=shared)), ("id-a", None))
        idx = conn._build_local_nfo_index()
        self.assertEqual(conn._match_emby_member_to_local(shared[0], idx)["nfo_path"], os.path.realpath(nfo_b))
        self.assertIsNone(conn._match_emby_member_to_local({"Id": "id-d", "Type": "Movie", "Path": "/emby_media/Filme/Shared/D.mkv", "Name": "Film D"}, idx))
        self.assertIsNone(conn._match_emby_member_to_local(shared[2], idx))

    def test_e1_opposite_ops_cancellation_and_barrier_reenqueue_race(self):
        self._enable_emby()
        cid = self._col("OpCancel")["id"]
        nfo_op = self._wf(self._p("Filme", "Solo", "Solo.nfo"), "<movie><title>Solo</title></movie>")
        self._upd(cid, emby_id="bs-op", sync_state="synced", items=[{"nfo_path": nfo_op, "media_type": "movie", "title": "Solo"}])
        # Assign while offline/pending then remove locally before sync -> reconcile must NOT POST .../Items
        self._upd(cid, items=[], sync_state="pending")
        calls = []
        stub = self._emby_stub("bs-op", "OpCancel", [{"Id": "mv-solo", "Type": "Movie", "Path": self._p("Filme", "Solo", "Solo.mkv")}], calls)

        with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)):
            ek.sync_media_item_with_emby_safe(nfo_op, previous_profile_ids={cid})
        self.assertNotIn(("POST", "/emby/Collections/bs-op/Items"), calls)

        # Delete cover then upload new cover before sync -> reconcile pushes cover and does NOT DELETE Primary
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_fake_reencode):
            art_id = ca.process_and_save_artwork_bytes(cid, "cover", _png())["artwork_id"]
        self._upd(cid, cover_artwork_id=art_id, sync_state="pending")
        with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)), \
             patch.object(ec.EmbyClient, "request", lambda _s, m, ep_, **kw: (calls.append((m, ep_)) or (204, {}, b""))):
            ek.reconcile_profile_best_effort(cid, force_artwork_types={"cover"})
            ek.get_media_server_connector().reconcile_all()
        self.assertNotIn(("DELETE", "/emby/Items/bs-op/Images/Primary"), calls)

        # Barrier race: while cover v1 push is in flight, v2 is written to disk -> stays pending, next sync pushes v2
        cover_path = ca.resolve_artwork_path(cid, "cover")
        def _write_cover(raw: bytes) -> None:
            with open(cover_path, "wb") as cfh:
                cfh.write(raw)

        v1, v2 = b"\xff\xd8\xff\x11", b"\xff\xd8\xff\x22"
        _write_cover(v1)
        self._upd(cid, cover_artwork_id=art_id, sync_state="pending")
        b_enter, b_done, first = threading.Barrier(2), threading.Barrier(2), {"on": True}
        pushed_bodies: list[bytes] = []

        def barrier_req(m, ep_, **kw):
            if m == "POST" and ep_.endswith("/Images/Primary"):
                pushed_bodies.append(kw.get("raw_body"))
                if first["on"]:
                    first["on"] = False
                    b_enter.wait(timeout=5)
                    b_done.wait(timeout=5)
            return (204, {}, b"")

        conn, _ = self._mk_conn(req_json=stub, req=barrier_req)
        t = threading.Thread(target=lambda: (b_enter.wait(timeout=5), _write_cover(v2), b_done.wait(timeout=5)))
        t.start()
        conn.reconcile_all()
        t.join(timeout=5)
        self.assertEqual((self._get(cid)["sync_state"], self._get(cid)["last_synced"]["cover_sha256"]), ("pending", hashlib.sha256(v1).hexdigest()))
        conn.reconcile_all()
        self.assertEqual((self._get(cid)["sync_state"], self._get(cid)["last_synced"]["cover_sha256"]), ("synced", hashlib.sha256(v2).hexdigest()))
        self.assertEqual(pushed_bodies, [base64.b64encode(v1), base64.b64encode(v2)])

        # Immediate hook barrier races: Cover-Push A vs failed Upload B, Delete A vs failed Upload B, Assign A vs failed Remove B
        def _raise(exc):
            raise exc

        def _barrier_race(trigger_fn, side_fn, req_json_fn=None, req_fn=None):
            b1, hit, side_errors = threading.Barrier(2), [False], []
            def _pause():
                if not hit[0]:
                    hit[0] = True
                    b1.wait(timeout=5)
            def _run_side():
                try:
                    b1.wait(timeout=5)
                    side_fn()
                except Exception as exc:
                    side_errors.append(exc)
            pj = (lambda _s, m, ep_, **kw: req_json_fn(_pause, m, ep_, **kw)) if req_json_fn else (lambda _s, m, ep_, **kw: stub(m, ep_, **kw))
            pr = (lambda _s, m, ep_, **kw: req_fn(_pause, m, ep_, **kw)) if req_fn else (lambda _s, m, ep_, **kw: (204, {}, b""))
            with patch.object(ec.EmbyClient, "request_json", pj), patch.object(ec.EmbyClient, "request", pr):
                th = threading.Thread(target=_run_side)
                th.start()
                trigger_fn()
                th.join(timeout=5)
            self.assertEqual(side_errors, [])

        b_a = base64.b64encode(b"\xff\xd8\xff\x01")
        _write_cover(b"\xff\xd8\xff\x01")
        _barrier_race(
            lambda: ek.reconcile_profile_best_effort(cid, force_artwork_types={"cover"}),
            lambda: (_write_cover(b"\xff\xd8\xff\x02"), ek.reconcile_profile_best_effort(cid, force_artwork_types={"cover"})),
            req_fn=lambda p, m, ep_, **kw: (p() or (204, {}, b"")) if kw.get("raw_body") == b_a else _raise(ec.EmbyConnectionError("b-off")),
        )
        self.assertEqual(self._get(cid)["sync_state"], "pending")

        ca.delete_collection_artwork_file(cid, "cover")
        self._upd(cid, cover_artwork_id=None, sync_state="pending")
        _barrier_race(
            lambda: ek.reconcile_profile_best_effort(cid, force_artwork_types={"cover"}),
            lambda: (_write_cover(b"\xff\xd8\xff\x03"), self._upd(cid, cover_artwork_id=art_id, sync_state="pending"), ek.reconcile_profile_best_effort(cid, force_artwork_types={"cover"})),
            req_fn=lambda p, m, ep_, **kw: (p() or (204, {}, b"")) if m == "DELETE" else _raise(ec.EmbyConnectionError("up-off")),
        )
        self.assertEqual(self._get(cid)["sync_state"], "pending")

        self._upd(cid, cover_artwork_id=None, items=[{"nfo_path": nfo_op, "media_type": "movie", "title": "Solo"}], sync_state="pending")
        ca.delete_collection_artwork_file(cid, "cover")
        _barrier_race(
            lambda: ek.sync_media_item_with_emby_safe(nfo_op),
            lambda: (cs.sync_media_collections(nfo_op, []), ek.sync_media_item_with_emby_safe(nfo_op, previous_profile_ids={cid})),
            req_json_fn=lambda p, m, ep_, **kw: (p(), stub(m, ep_, **kw))[1] if (m == "POST" and ep_ == "/emby/Collections/bs-op/Items") else (_raise(ec.EmbyConnectionError("rem-off")) if (m == "DELETE" and ep_ == "/emby/Collections/bs-op/Items") else stub(m, ep_, **kw)),
        )
        self.assertEqual(self._get(cid)["sync_state"], "pending")

    def test_e1_ak7_concurrent_successful_uploads_and_stale_push_protection(self):
        from gui.main import app

        self._enable_emby()
        cid = self._col("ConcCover")["id"]
        self._upd(cid, emby_id="bs-conc", sync_state="synced")
        art_url = f"/api/collections/{cid}/artwork/cover"
        jpeg_a = b"\xff\xd8\xff\xe0\x00\x10JFIF_COVER_A\xff\xd9"
        jpeg_b = b"\xff\xd8\xff\xe0\x00\x10JFIF_COVER_B\xff\xd9"
        png_a, png_b = _png(400, 600), _png(420, 620)
        url_a = "data:image/png;base64," + base64.b64encode(png_a).decode("ascii")
        url_b = "data:image/png;base64," + base64.b64encode(png_b).decode("ascii")

        def _reencode_ab(in_p: str, out_p: str, timeout=8) -> bool:
            with open(in_p, "rb") as rf:
                raw = rf.read()
            with open(out_p, "wb") as wf:
                wf.write(jpeg_a if raw == png_a else jpeg_b)
            return True

        pushed: list[bytes] = []
        a_before_remote = threading.Event()
        b_at_lock = threading.Event()
        b_acquired_ev = threading.Event()
        b_tid: list[int] = []
        a_wait_ok, b_wait_ok, b_acquired_while_a_paused = [False], [False], [False]
        b_status, b_errors = [], []
        real_get_op_lock = cs.get_profile_operation_lock
        real_cid_lock = real_get_op_lock(cid)
        stub = self._emby_stub("bs-conc", "ConcCover", [])

        class _TrackingProfileLock:
            def __enter__(self):
                if b_tid and threading.get_ident() == b_tid[0]:
                    b_at_lock.set()
                    real_cid_lock.acquire()
                    b_acquired_ev.set()
                    return self
                real_cid_lock.acquire()
                return self

            def __exit__(self, *args):
                real_cid_lock.release()
                return False

        def _tracked_get_op_lock(profile_id: str):
            return _TrackingProfileLock() if profile_id == cid else real_get_op_lock(profile_id)

        def _req(_s, m, ep_, **kw):
            if m == "POST" and ep_.endswith("/Images/Primary"):
                body = kw.get("raw_body")
                if body == base64.b64encode(jpeg_a) and not a_before_remote.is_set():
                    a_before_remote.set()
                    a_wait_ok[0] = b_at_lock.wait(timeout=5)
                    b_acquired_while_a_paused[0] = b_acquired_ev.wait(timeout=0.05)
                pushed.append(body)
            return (204, {}, b"")

        def _upload_b():
            try:
                b_tid.append(threading.get_ident())
                b_wait_ok[0] = a_before_remote.wait(timeout=5)
                with app.test_client() as client_b:
                    b_status.append(client_b.post(art_url, json={"data_url": url_b}).status_code)
            except Exception as exc:
                b_errors.append(exc)

        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_reencode_ab), \
             patch.object(cs, "get_profile_operation_lock", side_effect=_tracked_get_op_lock), \
             patch.object(ek, "get_profile_operation_lock", side_effect=_tracked_get_op_lock), \
             patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)), \
             patch.object(ec.EmbyClient, "request", _req):
            th_b = threading.Thread(target=_upload_b)
            th_b.start()
            with app.test_client() as client_a:
                r_a = client_a.post(art_url, json={"data_url": url_a})
            th_b.join(timeout=5)

        self.assertFalse(th_b.is_alive())
        self.assertEqual((a_wait_ok[0], b_wait_ok[0], b_acquired_while_a_paused[0]), (True, True, False))
        self.assertEqual((b_errors, r_a.status_code, b_status), ([], 200, [200]))
        self.assertEqual(pushed, [base64.b64encode(jpeg_a), base64.b64encode(jpeg_b)])
        after = self._get(cid)
        self.assertEqual((ca.read_collection_artwork_bytes(cid, "cover")[0], after["sync_state"], after["last_synced"]["cover_sha256"]), (jpeg_b, "synced", hashlib.sha256(jpeg_b).hexdigest()))

        # Stale profile snapshot A after newer B is already persisted & synced must NEVER overwrite Emby with A
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_reencode_ab):
            ca.process_and_save_artwork_bytes(cid, "cover", png_a)
            prof_a = self._get(cid)
            ca.process_and_save_artwork_bytes(cid, "cover", png_b)
            self._upd(
                cid, cover_artwork_id=f"{cid}_cover", sync_state="synced",
                last_synced=dict(after["last_synced"], cover_sha256=hashlib.sha256(jpeg_b).hexdigest()),
            )

        pushed_stale: list[bytes] = []
        with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)), \
             patch.object(ec.EmbyClient, "request", lambda _s, m, ep_, **kw: (pushed_stale.append(kw.get("raw_body")) or (204, {}, b""))):
            res_s1 = ek.reconcile_profile_best_effort(prof_a)
        self.assertEqual((res_s1.get("state"), pushed_stale, self._get(cid)["sync_state"]), ("synced", [], "synced"))

        # Stale snapshot after 20 distinct newer images pushes ONLY latest_jpeg when pending, never jpeg_a, and never resurrects after delete
        with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_reencode_ab):
            ca.process_and_save_artwork_bytes(cid, "cover", png_a)
            self._upd(cid, cover_artwork_id=f"{cid}_cover")
            prof_many_a = self._get(cid)
        latest_jpeg = b""
        for idx in range(1, 21):
            latest_jpeg = f"\xff\xd8\xff\xe0\x00\x10JFIF_COVER_{idx:02d}\xff\xd9".encode("latin1")
            def _reencode_n(_in_p: str, out_p: str, timeout=8, payload=latest_jpeg) -> bool:
                with open(out_p, "wb") as wf:
                    wf.write(payload)
                return True
            with patch("gui.core.media.reencode_artwork_to_jpeg", side_effect=_reencode_n):
                ca.process_and_save_artwork_bytes(cid, "cover", png_b)
        self._upd(
            cid, cover_artwork_id=f"{cid}_cover", sync_state="synced",
            last_synced=dict(after["last_synced"], cover_sha256=hashlib.sha256(latest_jpeg).hexdigest()),
        )

        pushed_many: list[bytes] = []
        with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)), \
             patch.object(ec.EmbyClient, "request", lambda _s, m, ep_, **kw: (pushed_many.append(kw.get("raw_body")) if m == "POST" else None) or (204, {}, b"")):
            res_many_synced = ek.reconcile_profile_best_effort(prof_many_a)
            self._upd(
                cid, sync_state="pending",
                last_synced=dict(after["last_synced"], cover_sha256=hashlib.sha256(jpeg_a).hexdigest()),
            )
            res_many_pending = ek.reconcile_profile_best_effort(prof_many_a)
            ca.delete_collection_artwork_file(cid, "cover")
            self._upd(cid, cover_artwork_id=None, sync_state="pending")
            res_many_deleted = ek.reconcile_profile_best_effort(prof_many_a)
        self.assertEqual(
            (res_many_synced.get("state"), res_many_pending.get("state"), pushed_many, res_many_deleted.get("state"), self._get(cid)["last_synced"]["cover_sha256"]),
            ("synced", "synced", [base64.b64encode(latest_jpeg)], "synced", None),
        )

    def test_e1_ak7_atomic_snapshot_and_revision_interleaving(self):
        self._enable_emby()
        cid = self._col("SnapRev")["id"]
        nfo_1 = self._wf(self._p("Filme", "Snap1", "Snap1.nfo"), "<movie><title>Snap1</title></movie>")
        nfo_2 = self._wf(self._p("Filme", "Snap2", "Snap2.nfo"), "<movie><title>Snap2</title></movie>")
        nfo_3 = self._wf(self._p("Filme", "Snap3", "Snap3.nfo"), "<movie><title>Snap3</title></movie>")
        nfo_4 = self._wf(self._p("Filme", "Snap4", "Snap4.nfo"), "<movie><title>Snap4</title></movie>")
        self._upd(cid, emby_id="bs-snap", sync_state="pending", items=[{"nfo_path": nfo_1, "media_type": "movie", "title": "Snap1"}])
        emby_items = [{"Id": f"mv-{idx}", "Type": "Movie", "Path": self._p("Filme", f"Snap{idx}", f"Snap{idx}.mkv")} for idx in range(1, 5)]
        shared_stub = self._emby_stub("bs-snap", "SnapRev", emby_items)

        def _run_op_lock_interleaving(extra_nfo: str, extra_title: str, trigger_fn):
            t2_done = threading.Event()
            t2_completed_during_http = [False]
            t2_errors: list[Exception] = []
            triggered = [False]
            t2_holder: list[threading.Thread] = []

            def _mutate_members():
                try:
                    cs.sync_media_collections(extra_nfo, [{"id": cid}], media_type="movie", title=extra_title)
                except Exception as exc:
                    t2_errors.append(exc)
                finally:
                    t2_done.set()

            def _http_stub(m, ep_, **kw):
                if not triggered[0] and ep_ == "/emby/Items" and (kw.get("params") or {}).get("Ids") == "bs-snap":
                    triggered[0] = True
                    th = threading.Thread(target=_mutate_members)
                    t2_holder.append(th)
                    th.start()
                    t2_completed_during_http[0] = t2_done.wait(timeout=0.05)
                return shared_stub(m, ep_, **kw)

            with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: _http_stub(m, ep_, **kw)):
                res = trigger_fn(_http_stub)
            self.assertEqual(len(t2_holder), 1)
            t2_holder[0].join(timeout=5)
            self.assertEqual((t2_errors, t2_completed_during_http[0]), ([], False))
            self.assertEqual(self._get(cid)["sync_state"], "pending")
            self.assertIn(os.path.realpath(extra_nfo), [it["nfo_path"] for it in self._get(cid)["items"]])
            return res

        # 1. reconcile_collection() serializes concurrent sync_media_collections via profile_op_lock
        _run_op_lock_interleaving(nfo_2, "Snap2", lambda st: self._mk_conn(req_json=st)[0].reconcile_collection(cid))
        # 2. sync_media_item_with_emby_safe() serializes concurrent sync_media_collections via profile_op_lock
        _run_op_lock_interleaving(nfo_3, "Snap3", lambda _st: ek.sync_media_item_with_emby_safe(nfo_1, media_type="movie", title="Snap1"))

        # 3. Defense-in-depth: direct disk mutation during HTTP (bypassing op_lock) is caught in _commit_reconciled_profile
        mutated = [False]
        def _mid_http_stub(m, ep_, **kw):
            if not mutated[0] and m == "POST" and ep_ == "/emby/Collections/bs-snap/Items":
                mutated[0] = True
                cur = self._get(cid)
                self._upd(cid, items=[*cur["items"], {"nfo_path": nfo_4, "media_type": "movie", "title": "Snap4"}])
            return shared_stub(m, ep_, **kw)
        res_mid = self._mk_conn(req_json=_mid_http_stub)[0].reconcile_collection(cid)
        self.assertEqual((res_mid["state"], self._get(cid)["sync_state"]), ("pending", "pending"))
        self.assertIn(os.path.realpath(nfo_4), [it["nfo_path"] for it in self._get(cid)["items"]])

    def test_e1_ak7_atomic_pending_check_and_sync_state_interleaving(self):
        self._enable_emby()
        cid = self._col("AtomState")["id"]
        self._upd(cid, emby_id="bs-atom", sync_state="pending")
        stub = self._emby_stub("bs-atom", "AtomState", [])

        # Case A: Concurrent disk metadata mutation right after HTTP completes, before _commit_reconciled_profile
        real_commit = ek.EmbyConnector._commit_reconciled_profile
        b_enter, b_done, hit = threading.Barrier(2), threading.Barrier(2), [False]

        def _hook_commit(self_conn, *args, **kwargs):
            if not hit[0]:
                hit[0] = True
                b_enter.wait(timeout=5)
                b_done.wait(timeout=5)
            return real_commit(self_conn, *args, **kwargs)

        t_mut = threading.Thread(
            target=lambda: (
                b_enter.wait(timeout=5),
                self._upd(cid, description="ChangedAfterHttp", sync_state="pending"),
                b_done.wait(timeout=5),
            )
        )
        with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)), \
             patch.object(ec.EmbyClient, "request", return_value=(204, {}, b"")), \
             patch.object(ek.EmbyConnector, "_commit_reconciled_profile", _hook_commit):
            t_mut.start()
            ek.reconcile_profile_best_effort(cid)
            t_mut.join(timeout=5)
        self.assertEqual((self._get(cid)["description"], self._get(cid)["sync_state"]), ("ChangedAfterHttp", "pending"))

        # Case B: Concurrent mutation contending inside _commit_reconciled_profile under _collections_lock
        self._upd(cid, sync_state="pending")
        real_upd = cs.update_collection_sync_metadata
        b_done_ev = threading.Event()
        b_completed_during_write = [False]
        t_in_lock: list[threading.Thread] = []

        def _hook_upd(col_id, **kwargs):
            if col_id == cid and kwargs.get("sync_state") == "synced" and not t_in_lock:
                th = threading.Thread(
                    target=lambda: (
                        real_upd(cid, description="InLockMutation", sync_state="pending"),
                        b_done_ev.set(),
                    )
                )
                t_in_lock.append(th)
                th.start()
                b_completed_during_write[0] = b_done_ev.wait(timeout=0.05)
            return real_upd(col_id, **kwargs)

        with patch.object(ec.EmbyClient, "request_json", lambda _s, m, ep_, **kw: stub(m, ep_, **kw)), \
             patch.object(ec.EmbyClient, "request", return_value=(204, {}, b"")), \
             patch.object(ek, "update_collection_sync_metadata", side_effect=_hook_upd):
            ek.reconcile_profile_best_effort(cid)
        for th in t_in_lock:
            th.join(timeout=5)
        self.assertEqual(
            (b_completed_during_write[0], self._get(cid)["description"], self._get(cid)["sync_state"]),
            (False, "InLockMutation", "pending"),
        )

    def test_e1_ak3_delete_and_best_effort_token_free_on_key_load_error(self):
        secret = "super-secret-emby-key-9876"
        raw_marker = "RAW_KEYLOAD_BOOM_XYZ"
        self._enable_emby(key=secret)

        c_q = self._col("DelQueryLeak")["id"]
        c_j = self._col("DelJsonLeak")["id"]
        c_o = self._col("DelOuterLeak")["id"]
        c_be = self._col("BestEffortLeak")["id"]
        for cid, eid in ((c_q, "bs-q"), (c_j, "bs-j"), (c_o, "bs-o"), (c_be, "bs-be")):
            self._upd(cid, emby_id=eid, sync_state="synced")

        cap_logs: list[str] = []
        boom = RuntimeError(f"{raw_marker} {secret}")
        with patch("gui.core.emby_connector.log_message", side_effect=cap_logs.append), \
             patch("gui.core.collections.log_message", side_effect=cap_logs.append), \
             patch.object(ek, "load_env_keys", side_effect=boom):
            r_q = self.client.delete(f"/api/collections/{c_q}?delete_emby=1")
            r_j = self.client.delete(f"/api/collections/{c_j}", json={"delete_emby": True})
            prof_be = self._get(c_be)
            be_results = [
                ek.reconcile_profile_best_effort(prof_be),
                ek.delete_collection_in_emby_best_effort(prof_be),
            ]
            with patch.object(ek, "delete_collection_in_emby_best_effort", side_effect=boom):
                r_o = self.client.delete(f"/api/collections/{c_o}?delete_emby=1")

        for resp in (r_q, r_j, r_o):
            self.assertEqual(resp.status_code, 200)
            body = resp.get_json()
            self.assertEqual((body["emby_delete"]["ok"], body["emby_delete"]["queued"]), (False, False))
            self.assertTrue(body["emby_delete"]["error"])
            raw_text = resp.get_data(as_text=True)
            self.assertNotIn(secret, raw_text)
            self.assertNotIn(raw_marker, raw_text)
        for res in be_results:
            self.assertFalse(res.get("ok"))
            self.assertNotIn(secret, str(res))
            self.assertNotIn(raw_marker, str(res))
        self.assertTrue(cap_logs)
        self.assertFalse(any(secret in line or raw_marker in line for line in cap_logs))


class TestRestGuardsHooksAndDocs(_BaseEmbyTestCase):
    """E1-AK9..E1-AK11: CSRF/Origin/Rate-Limit, health_check partial errors, processor hooks, API.md."""

    def test_e1_ak9_guards_rate_limit_and_health(self):
        cid, t_url, s_url, a_url = self._col("GuardTest")["id"], "/api/collections/emby/test", "/api/collections/emby/sync", ""
        a_url = f"/api/collections/{cid}/artwork/cover"
        for p in (t_url, s_url, a_url):
            self.assertEqual(self.client.patch(p, json={}).status_code, 405)
        for h in ({"Sec-Fetch-Site": "cross-site"}, {"Origin": "https://evil.example"}):
            self.assertEqual((self.client.post(t_url, json={}, headers=h).status_code, self.client.post(a_url, json={"data_url": "x"}, headers=h).status_code, self.client.delete(f"/api/collections/{cid}", headers=h).status_code), (403, 403, 403))

        bad_p = {"emby_url": "http://8.8.8.8:8096", "emby_api_key": "k"}
        for _ in range(5):
            self.assertEqual(self.client.post(t_url, json=bad_p).status_code, 400)
        self.assertEqual(self.client.post(t_url, json=bad_p).status_code, 429)

        self._clear_rl()
        ok_p = {"emby_url": "http://100.64.0.10:8096", "emby_api_key": "k"}
        with patch.object(ec.EmbyClient, "request_json", side_effect=[{"ServerName": "nas", "Version": "4.8", "Id": "1"}, []]):
            r_e = self.client.post(t_url, json=ok_p)
        self.assertEqual((r_e.status_code, r_e.get_json()["ok"], r_e.get_json()["locations_ok"]), (200, True, True))
        with patch.object(ec.EmbyClient, "request_json", side_effect=[{"ServerName": "nas", "Version": "4.8", "Id": "1"}, ec.EmbyAuthError("HTTP 403")]):
            r_f = self.client.post(t_url, json=ok_p)
        self.assertEqual((r_f.status_code, r_f.get_json()["ok"], r_f.get_json()["locations_ok"], bool(r_f.get_json()["locations_error"])), (502, False, False, True))

        self._clear_rl()
        ps.set_password("secret-pw")
        self.assertEqual((self.client.post(s_url).status_code, self.client.post("/api/auth/login", json={"password": "secret-pw"}).status_code), (401, 200))
        r_nc = self.client.post(s_url)
        self.assertEqual(r_nc.status_code, 400)
        self.assertIn("CSRF", r_nc.get_data(as_text=True))
        with self.client.session_transaction() as sess:
            sess["csrf_hash"] = hashlib.sha256(b"good-csrf-tok").hexdigest()
        r_ok = self.client.post(s_url, headers={"X-CSRF-Token": "good-csrf-tok"})
        self.assertEqual(r_ok.status_code, 400)
        self.assertIn("deaktiviert", r_ok.get_json()["error"])

    def test_e1_ak10_processor_hooks_non_blocking_add_remove_and_error_isolation(self):
        self._enable_emby()
        c_film, c_tv = self._col("Doku - Natur")["id"], self._col("Serien-Reihe")["id"]
        self._upd(c_tv, emby_id="bs-tv", sync_state="synced")

        out_m, nas_m = os.path.join(self.outbox_dir, "Filme", "Alpen (2022)"), os.path.join(self.nas_root, "Filme", "Alpen (2022)")
        out_nfo = self._wf(os.path.join(out_m, "Alpen (2022).nfo"), "<movie><title>Alpen</title><set><name>Doku - Natur</name></set></movie>")
        self._wf(os.path.join(out_m, "Alpen (2022).mkv"), "vid")

        def fake_rsync(src, dst, task_id=None, protect_existing=True):
            os.makedirs(dst, exist_ok=True)
            for name in os.listdir(src):
                shutil.copy2(os.path.join(src, name), os.path.join(dst, name))
            return True

        task = {
            "type": "movie_nas_transfer", "target_id": "nas", "file_idx": 0, "final_filename": "Alpen (2022).mkv",
            "dest_movie_dir_outbox": out_m, "dest_movie_dir_nas": nas_m, "outbox_nfo_path": out_nfo,
            "movie_overrides": {"collections": [{"name": "Doku - Natur"}]}, "media_type": "doku", "title": "Alpen",
        }
        done = set()
        with patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync), \
             patch.object(ec.EmbyClient, "request_json", side_effect=ec.EmbyConnectionError("offline")):
            processor._handle_transfer_task(task, "j1", {"nas": [0]}, {"nas": [0]}, processor.threading.Lock(), 1, lambda m: None, lambda: None, completed_targets_run=done)
        self.assertIn("nas", done)
        self.assertEqual(self._get(c_film)["sync_state"], "pending")
        self.assertGreaterEqual(self.client.get("/api/collections").get_json()["emby_pending_count"], 1)

        out_s, nas_s = os.path.join(self.outbox_dir, "Serien", "Dark"), self._p("Serien", "Dark")
        self._wf(os.path.join(out_s, "tvshow.nfo"), "<tvshow><title>Dark</title><set><name>Serien-Reihe</name></set></tvshow>")
        calls = []
        tv_stub = self._emby_stub("bs-tv", "Serien-Reihe", [{"Id": "series-7", "Type": "Series", "Path": os.path.realpath(nas_s)}], calls)
        fake_emby = lambda _s, m, ep_, **kw: tv_stub(m, ep_, **kw)

        show_task = {"type": "show_metadata_nas_transfer", "file_idx": 0, "dest_show_dir_outbox": out_s, "dest_show_dir_nas": nas_s, "show_name": "Dark", "show_overrides": {"collections": [{"name": "Serien-Reihe"}]}}
        with patch.object(ec.EmbyClient, "request_json", fake_emby):
            processor._handle_transfer_task(show_task, "j2", {}, {}, processor.threading.Lock(), 1, lambda m: None, lambda: None)
        self.assertIn(("POST", "/emby/Library/Media/Updated"), calls)
        self.assertIn(("POST", "/emby/Collections/bs-tv/Items"), calls)

        calls.clear()
        with patch.object(ec.EmbyClient, "request_json", fake_emby), patch("gui.mw_metadata.generate_tvshow_nfo", return_value={"nfo": False, "msg": "existiert"}), patch("gui.core.jobs.update_job"):
            processor.process_worker({"project_name": nas_s, "media_type": "tool_nfo_agent", "nfo_type": "tvshow", "provider": "tvdb", "show_id": "123", "write_show_nfo": True, "nfo_write_mode": "patch", "nfo_overrides": {"show": {"collections": [], "collections_explicit": True}}})
        self.assertIn(("DELETE", "/emby/Collections/bs-tv/Items"), calls)

        nas_f = self._p("Filme", "Erde (2020)")
        self._wf(os.path.join(nas_f, "Erde (2020).nfo"), "<movie><title>Erde</title></movie>")
        nfo_p = lambda d, t, ov, mid="456": {"project_name": d, "media_type": "tool_nfo_agent", "nfo_type": t, "provider": "tmdb" if t == "movie" else "tvdb", ("movie_id" if t == "movie" else "show_id"): mid, "nfo_write_mode": "patch", "nfo_overrides": ov, **({"write_show_nfo": True} if t == "tvshow" else {})}
        with patch.object(ec.EmbyClient, "request_json", side_effect=ec.EmbyConnectionError("down")), patch("gui.mw_metadata.generate_movie_nfo", return_value={"nfo": False, "msg": "existiert"}), patch("gui.core.jobs.update_job"):
            processor.process_worker(nfo_p(nas_f, "movie", {"movie": {"collections": [{"name": "Doku - Natur"}]}}))
        self.assertEqual(self._get(c_film)["sync_state"], "pending")

        c_iso, nas_iso = self._col("Isoliert")["id"], self._p("Filme", "Iso (2024)")
        iso_nfo = self._wf(os.path.join(nas_iso, "Iso (2024).nfo"), "<movie><title>Iso</title></movie>")
        secret_key = "super-secret-emby-key-9876"
        cap_logs: list[str] = []
        with patch("gui.workers.processor.log_message", side_effect=cap_logs.append), \
             patch("gui.core.emby_connector.log_message", side_effect=cap_logs.append), \
             patch.object(ek, "is_emby_connector_active", side_effect=RuntimeError(f"precheck {secret_key}")), \
             patch.object(ek, "load_env_keys", side_effect=RuntimeError(f"env boom {secret_key}")), \
             patch("gui.mw_metadata.generate_movie_nfo", return_value={"nfo": False, "msg": "existiert"}), \
             patch("gui.core.jobs.update_job"):
            processor.process_worker(nfo_p(nas_iso, "movie", {"movie": {"collections": [{"name": "Isoliert"}]}}, "789"))
        self.assertTrue(any(it["nfo_path"] == os.path.realpath(iso_nfo) for it in self._get(c_iso)["items"]))
        self.assertTrue(cap_logs)
        self.assertFalse(any(secret_key in line for line in cap_logs))

        # Outer processor hook handlers (transfer + NFO-Agent) must never log raw exceptions containing the Emby key
        outer_logs: list[str] = []
        with patch("gui.workers.processor.log_message", side_effect=outer_logs.append), \
             patch("gui.workers.processor.run_rsync_with_progress", side_effect=fake_rsync), \
             patch.object(ek, "snapshot_profile_ids_for_nfo", side_effect=RuntimeError(f"snap {secret_key}")), \
             patch.object(ek, "sync_media_item_with_emby_safe", side_effect=RuntimeError(f"sync {secret_key}")), \
             patch("gui.mw_metadata.generate_movie_nfo", return_value={"nfo": False, "msg": "existiert"}), \
             patch("gui.core.jobs.update_job"):
            processor._handle_transfer_task(task, "j3", {"nas": [0]}, {"nas": [0]}, processor.threading.Lock(), 1, outer_logs.append, lambda: None)
            processor.process_worker(nfo_p(nas_iso, "movie", {"movie": {"collections": [{"name": "Isoliert"}]}}, "789"))
        self.assertTrue(any("Emby-Snapshot" in line for line in outer_logs))
        self.assertTrue(any("Emby-Sammlungs-Hook" in line for line in outer_logs))
        self.assertFalse(any(secret_key in line for line in outer_logs))

        # Direct sanitize_emby_error_safe: redacts when key loads, returns fixed fallback when key load fails
        self.assertEqual(ek.sanitize_emby_error_safe(RuntimeError(f"err {secret_key}")), "err [REDACTED]")
        with patch.object(ek, "load_env_keys", side_effect=OSError(f"io {secret_key}")):
            fb = ek.sanitize_emby_error_safe(RuntimeError(f"raw {secret_key}"))
        self.assertNotIn(secret_key, fb)
        self.assertNotIn("raw", fb)

        self._clear_rl()
        with patch.object(ec.EmbyClient, "request_json", side_effect=[{"ServerName": "nas-ts", "Version": "4.8.11", "Id": "s1"}, [{"Locations": ["/media/Filme"]}]]):
            r_t = self.client.post("/api/collections/emby/test", json={"emby_url": "http://100.64.0.10:8096", "emby_api_key": "****9876"})
        self.assertEqual((r_t.status_code, r_t.get_json()["locations"]), (200, ["/media/Filme"]))
        self.assertNotIn("super-secret-emby-key-9876", r_t.get_data(as_text=True))

        null_jf = ek.get_media_server_connector({"media_server": "jellyfin", "emby_enabled": True})
        self.assertIsInstance(null_jf, ek.NullMediaServerConnector)
        self.assertIn("Jellyfin", null_jf.reason)

    def test_e1_ak11_api_md(self):
        content = self._rt(os.path.join(ps.APP_ROOT, "API.md"))
        for exp in ("/api/collections/emby/test", "/api/collections/emby/sync", "/api/collections/<collection_id>/resolve", "/api/collections/<collection_id>/artwork/<cover|backdrop>", "delete_emby", "EMBY_API_KEY", "curl -sS"):
            self.assertIn(exp, content)
        self.assertNotIn("/api/collections/emby/import/preview", content)
        self.assertNotIn("/api/collections/emby/import/apply", content)

    def test_e1_import_nfo_confinement_episode_filter_and_conflict_recovery(self):
        outside_nfo = self._wf(os.path.join(self.temp_dir.name, "outside_secret.nfo"), "<movie><title>Outside</title><year>2024</year></movie>")
        sym_in_nas = self._p("Filme", "Escape", "Outside.nfo")
        os.makedirs(os.path.dirname(sym_in_nas), exist_ok=True)
        os.symlink(outside_nfo, sym_in_nas)
        self._wf(self._p("Serien", "Dark", "tvshow.nfo"), "<tvshow><title>Dark</title><year>2017</year></tvshow>")
        self._wf(self._p("Serien", "Dark", "season.nfo"), "<season><seasonnumber>1</seasonnumber></season>")
        ep_in_show = self._wf(self._p("Serien", "Dark", "Staffel 1", "Dark - S01E01.nfo"), "<episodedetails><title>Geheimnisse</title></episodedetails>")
        ep_loose = self._wf(self._p("Serien", "Lose", "Folge1.nfo"), "<episodedetails><title>Geheimnisse</title></episodedetails>")
        real_movie = self._wf(self._p("Filme", "Geheimnisse (2023)", "movie.nfo"), "<movie><title>Geheimnisse</title><year>2023</year></movie>")

        conn, _ = self._mk_conn()
        idx = conn._build_local_nfo_index()
        idx_paths = {e["nfo_path"] for e in idx}
        self.assertNotIn(os.path.realpath(outside_nfo), idx_paths)
        self.assertNotIn(os.path.realpath(ep_in_show), idx_paths)
        self.assertNotIn(os.path.realpath(ep_loose), idx_paths)
        self.assertIn(os.path.realpath(real_movie), idx_paths)
        hit = conn._match_emby_member_to_local({"Id": "m1", "Type": "Movie", "Path": "/unmapped/Geheimnisse.mkv", "Name": "Geheimnisse", "ProductionYear": 2023}, idx)
        self.assertEqual(hit["nfo_path"], os.path.realpath(real_movie))
        os.remove(real_movie)
        idx_no_movie = conn._build_local_nfo_index()
        self.assertIsNone(conn._match_emby_member_to_local({"Id": "m1", "Type": "Movie", "Path": "/unmapped/Geheimnisse.mkv", "Name": "Geheimnisse", "ProductionYear": 2023}, idx_no_movie))

        # Manual reconcile_all() must retry and heal a profile in sync_state == "conflict" once auth/cause is fixed
        self._enable_emby()
        col = self._col("Heilbar")
        self._upd(col["id"], emby_id="bs-heal", sync_state="conflict", connector_hint="Emby lehnte den API-Key ab (HTTP 401)")
        calls = []
        stub = self._emby_stub("bs-heal", "Heilbar", [], calls)
        conn_heal, _ = self._mk_conn(req_json=stub)
        res = conn_heal.reconcile_all()
        self.assertEqual((res["synced"], res["conflict"], self._get(col["id"])["sync_state"]), (1, 0, "synced"))
        self.assertIn(("POST", "/emby/Items/bs-heal"), calls)


if __name__ == "__main__":
    unittest.main()
