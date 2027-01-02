from contextlib import ExitStack, contextmanager
import datetime as dt
import os, shutil, subprocess, sys, tempfile, threading, time, unittest
from unittest.mock import DEFAULT, patch

import gui.core.cleanup as cleanup
from gui.core.helpers import _job_log_handles, close_job_log, job_queue, run_folder_size_monitor_check
import gui.core.jobs as jobs
import gui.core.notifications as notif
import gui.core.persistence as pers
import gui.core.transfers as trans
import gui.core.utils as utils
import gui.workers.processor as proc

UTC, p_obj, p_mul = dt.timezone.utc, patch.object, patch.multiple
K_MODE, K_START, K_THRESH = "secondary_upload_mode", "secondary_upload_window_start", "folder_monitor_outbox_threshold_gb"
K_END, K_PAUSED = "secondary_upload_window_end", "secondary_upload_paused"
W_SEC, UP_SEC, PG_SEC, PD_SEC, AUTH_REQ = "waiting_secondary", "uploading_secondary", "pausing_secondary", "paused_secondary", "auth_required"


def _utc(day, hour, minute): return dt.datetime(2027, 1, day, hour, minute, tzinfo=UTC)

def _write_bytes(path, payload=b"data"):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as handle: handle.write(payload)
    return path

def _copy_flat_dir(src_dir, dst_dir, *_args, **_kwargs):
    os.makedirs(dst_dir, exist_ok=True)
    for entry in (os.listdir(src_dir) if os.path.isdir(src_dir) else []):
        src_file = os.path.join(src_dir, entry)
        if os.path.isfile(src_file): shutil.copy2(src_file, os.path.join(dst_dir, entry))
    return True

def _pcloud_keys(transfers, needle):
    return [key for key, val in transfers.items() if needle in key and "pcloud" in val.get("targets", [])]

def _is_pid_gone(pid):
    try: os.kill(pid, 0); return False
    except ProcessLookupError: return True


class TestRoadmap38E1(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        root = self.temp_dir.name
        self.inbox, self.outbox, self.nas, self.usb, self.fuse = (os.path.join(root, name) for name in ("inbox", "outbox", "nas", "usb", "fuse"))
        for folder in (self.inbox, self.outbox, self.nas): os.makedirs(folder, exist_ok=True)
        env_keys = ("MW_SETTINGS_FILE", "MW_JOBS_STATE_FILE", "MW_SYNC_LEDGER_FILE", "MW_ENV_FILE", "MW_DATA_DIR", "FLASK_SECRET_KEY", "TZ")
        self._saved_env = {key: os.environ.get(key) for key in env_keys}
        s_file, j_file = os.path.join(root, "settings.json"), os.path.join(root, "jobs_state.json")
        os.environ.update({"MW_SETTINGS_FILE": s_file, "MW_JOBS_STATE_FILE": j_file, "TZ": "UTC", "MW_SYNC_LEDGER_FILE": os.path.join(root, "sync_ledger.json"), "MW_ENV_FILE": os.path.join(root, ".env"), "MW_DATA_DIR": root, "FLASK_SECRET_KEY": "sec-38"})
        if hasattr(time, "tzset"): time.tzset()
        utils.SETTINGS_FILE = pers.SETTINGS_FILE = s_file
        utils.SETTINGS_DIR, jobs.JOBS_STATE_FILE = root, j_file
        utils._cached_settings = pers._cached_settings = None
        notif.clear_secondary_auth_warning_state(); cleanup.invalidate_cleanup_suggest_cache()
        with proc.METRICS_LOCK: proc.SYSTEM_METRICS.update(outbox_size_gb=None, inbox_size_gb=None)
        self._reset_ram()
        cfg = pers.load_settings()
        cfg.update(data_dir=root, inbox_dir=self.inbox, outbox_dir=self.outbox, nas_root=self.nas, notify_native=False)
        cfg["storage_targets"][0].update(name="NAS", root_path=self.nas, enabled=True)
        cfg["storage_targets"][1].update(name="pCloud", rclone_remote="pcloud:", enabled=True)
        for idx, (mtype, sub) in enumerate((("movie", "Filme"), ("series", "Serien"))):
            cfg["sync_categories"][idx].update(type=mtype, nas_sub=f"/{sub}", pcloud_remote=f"pcloud:{sub}", targets={"nas": f"/{sub}", "pcloud": f"pcloud:{sub}"})
        pers.save_settings(cfg)
        from gui.main import app
        app.config.update(TESTING=True, SECRET_KEY="sec-38")
        self.client = app.test_client()
        pers.set_password("pw"); self.client.post("/api/auth/login", json={"password": "pw"})
        cookie = self.client.get_cookie("mw_csrf_token")
        self.csrf = cookie.value if cookie else ""

    def tearDown(self):
        sec_thread = proc._secondary_worker_thread
        if sec_thread is not None: self._wait_until(lambda: sec_thread.name == "secondary-transfer-worker", 1.0)
        self._reset_ram(); proc.wake_secondary_worker()
        for key, val in self._saved_env.items(): os.environ.pop(key, None) if val is None else os.environ.__setitem__(key, val)
        if hasattr(time, "tzset"): time.tzset()
        self.temp_dir.cleanup()

    def _out(self, *parts): return os.path.join(self.outbox, *parts)
    def _write_in(self, *parts): return _write_bytes(os.path.join(self.inbox, *parts), b"raw")
    def _write_out(self, *parts): return _write_bytes(os.path.join(self.outbox, *parts), b"out")
    def _write_nas(self, *parts): return _write_bytes(os.path.join(self.nas, *parts), b"nas")
    def _job(self, job_id): return jobs.get_job(job_id) or {}
    def _st(self, job_id): return self._job(job_id).get("status", "")
    def _unit_sts(self, job_id): return [unit.get("status", "") for unit in ((self._job(job_id).get("secondary_transfer") or {}).get("units") or [])]
    def _wake(self): proc.ensure_secondary_worker_started(); proc.wake_secondary_worker()
    def _in_led(self): return cleanup.load_sync_ledger()["inbox_originals"]
    def _out_led(self): return cleanup.load_sync_ledger()["outbox_transfers"]
    def _post(self, url, payload=None): return self.client.post(url, json=payload, headers={"X-CSRF-Token": self.csrf} if self.csrf else {})
    def _post_code(self, url, payload=None): return self._post(url, payload).status_code
    def _post_data(self, url, payload=None): return self._post(url, payload).get_json()
    def _q_code(self, sub, payload=None): return self._post_code(f"/api/queue/{sub}", payload)
    def _q_data(self, sub, payload=None): return self._post_data(f"/api/queue/{sub}", payload)
    def _wait_st(self, job_id, expected): self.assertTrue(self._wait_until(lambda: self._st(job_id) == expected))
    def _movie_params(self, proj, title, **extra): return {"media_type": "movie", "project_name": proj, "movie_name": title, "destination_id": "1", "copy_to_nas": True, "copy_to_pcloud": True, **extra}
    def _patch_cloud(self, **kw): return p_obj(proc, "copy_to_cloud_target", **({"return_value": True} if not kw else kw))
    def _save_cfg(self, **updates): cfg = pers.load_settings(); cfg.update(updates); pers.save_settings(cfg); return cfg
    def _sec_dict(self, mtype, sub, root_rel, units, retained=None): return {"media_type": mtype, "rel_sub": sub, "target_ids": ["pcloud"], "outbox_roots": [root_rel], "retained_inbox_originals": retained or [], "units": units}
    def _tv_sec(self, show, units, retained=None): return self._sec_dict("tv", "/Serien", f"Serien/{show}", units, retained)

    def _movie_files(self, title, in_proj="", with_nas=False):
        out_dir, out_mkv = self._out("Filme", title), self._write_out("Filme", title, f"{title}.mkv")
        if with_nas: self._write_nas("Filme", title, f"{title}.mkv")
        return out_dir, out_mkv, (self._write_in(in_proj, f"{title}.mp4") if in_proj else "")

    def _set_pcloud(self, root_path=None, enabled=None, **extra):
        if root_path: os.makedirs(root_path, exist_ok=True)
        cfg = pers.load_settings()
        if root_path is not None: cfg["storage_targets"][1]["root_path"] = root_path
        if enabled is not None: cfg["storage_targets"][1]["enabled"] = enabled
        return self._save_cfg(storage_targets=cfg["storage_targets"], **extra)

    def _reset_ram(self):
        with job_queue.mutex: job_queue.queue.clear(); job_queue.unfinished_tasks = 0
        with jobs.active_jobs_lock: jobs.active_jobs.clear()
        with jobs._job_controls_lock: jobs._job_controls.clear()
        jobs._last_saved_time.clear(); jobs._last_saved_progress.clear(); jobs._jobs_loaded = False
        for task_id in list(_job_log_handles.keys()): close_job_log(task_id)

    def _restart(self):
        with jobs.active_jobs_lock: jobs.active_jobs.clear()
        jobs._jobs_loaded = False; jobs.recover_interrupted_jobs()

    @contextmanager
    def _direct_session(self, cloud_fn=None):
        fn = cloud_fn or (lambda *_a, **_k: True)
        with patch("gui.core.trash.send_to_trash", return_value=True), p_mul(proc, ensure_nas_mounted=lambda *_a, **_k: True, run_rsync_with_progress=lambda *_a, **_k: True, copy_to_cloud_target=fn):
            yield

    @contextmanager
    def _queue_session(self, *extra_patches):
        with ExitStack() as stack:
            stack.enter_context(p_obj(proc, "ensure_nas_mounted", return_value=True))
            stack.enter_context(patch("gui.core.trash.send_to_trash", return_value=True))
            for active_patch in extra_patches: stack.enter_context(active_patch)
            worker = threading.Thread(target=proc.job_queue_worker, daemon=True); worker.start()
            try: yield job_queue
            finally: job_queue.put(None); worker.join(timeout=2.0)

    @contextmanager
    def _rclone_subproc(self, py_snippet, on_rclone=None, *extra_patches):
        real_popen = subprocess.Popen
        def _wrapped(cmd, *args, **kwargs):
            if isinstance(cmd, list) and cmd and cmd[0] == "rclone":
                if on_rclone: on_rclone()
                cmd = [sys.executable, "-c", py_snippet]
            return real_popen(cmd, *args, **kwargs)
        with ExitStack() as stack:
            stack.enter_context(p_obj(trans.shutil, "which", return_value="/usr/bin/rclone"))
            stack.enter_context(patch("gui.core.resilience.subprocess.Popen", side_effect=_wrapped))
            for active_patch in extra_patches: stack.enter_context(active_patch)
            yield

    def _wait_until(self, predicate, timeout=4.0):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if predicate(): return True
            time.sleep(0.02)
        return bool(predicate())

    def _movie_sec(self, out_path, retained=None):
        rel_root = os.path.relpath(out_path, self.outbox).replace(os.sep, "/")
        unit = {"id": "pcloud:movie:0", "kind": "movie_dir", "target_id": "pcloud", "target_name": "pCloud", "outbox_path": out_path, "target_base": os.path.join(self.nas, "Filme"), "status": "pending"}
        return self._sec_dict("movie", "/Filme", rel_root, [unit], retained)

    def _ep_unit(self, idx, show, ep_num, status="pending", write_files=False):
        ep_name = f"{show} - S01E0{ep_num}"
        path = self._out("Serien", show, "Staffel 1", ep_name)
        if write_files:
            _write_bytes(os.path.join(path, f"{ep_name}.mkv"))
            self._write_nas("Serien", show, "Staffel 1", ep_name, f"{ep_name}.mkv")
        return {"id": f"pcloud:ep:{idx}", "kind": "series_episode_dir", "target_id": "pcloud", "target_name": "pCloud", "outbox_path": path, "target_base": os.path.join(self.nas, "Serien"), "remote_rel_dir": f"{show}/Staffel 1/{ep_name}", "status": status}

    def _seed_job(self, job_id, status, sec_payload=None, jtype="movie", params=None):
        pc_st = {UP_SEC: "running", PG_SEC: "running", AUTH_REQ: "error", "done": "done"}.get(status, "pending")
        pipeline = {"metadata": {"status": "done", "progress": 100}, "convert": {"status": "skipped", "progress": 0}, "nas": {"status": "done", "progress": 100}, "pcloud": {"status": pc_st, "progress": 25 if pc_st == "running" else 0}}
        jobs.create_job(job_id, job_id, jtype, params or {"movie_name": job_id}, pipeline=pipeline, status=status)
        if sec_payload is not None: jobs.update_job(job_id, secondary_transfer=sec_payload, _allow_retry_reset=True)

    def _seed_movie(self, job_id, status, out_path, retained=None):
        self._seed_job(job_id, status, self._movie_sec(out_path, retained))

    def _enqueue(self, job_id, params, has_meta=False, conv=False):
        full = {**params, "task_id": job_id}
        return jobs.create_job(job_id, job_id, full["media_type"], full, pipeline=proc.build_job_pipeline(full, has_meta, conv))

    @staticmethod
    def _sec_cfg(cfg): return (cfg[K_MODE], cfg[K_START], cfg[K_END], cfg[K_PAUSED])

    def test_ak1_settings_window(self):
        eq = self.assertEqual
        eq(self._sec_cfg(pers.load_settings()), ("immediate", "01:00", "07:00", False))
        dirty = {K_MODE: "bad", K_START: "99:99", K_END: "01:00", K_PAUSED: "yes"}
        pers.normalize_settings_model(dirty); eq(self._sec_cfg(dirty), ("immediate", "01:00", "07:00", False))
        with p_obj(proc, "wake_secondary_worker") as mock_wake:
            eq((self._post_code("/api/settings", {K_MODE: "window", K_START: "22:30", K_END: "06:30", K_PAUSED: True}), mock_wake.called), (200, True))
        eq(self._post_code("/api/settings", {K_THRESH: 42}), 200)
        eq(self._sec_cfg(pers.load_settings()), ("window", "22:30", "06:30", True))
        for mode in ("after_primary", "window"): eq(self._post_code("/api/settings", {K_MODE: mode}), 200)
        for bad, field in (
            ({K_MODE: "cron"}, K_MODE), ({K_MODE: 123}, K_MODE), ({K_START: "1:00"}, K_START), ({K_START: "24:00"}, K_START),
            ({K_END: "06:60"}, K_END), ({K_PAUSED: "false"}, K_PAUSED), ({K_PAUSED: 1}, K_PAUSED),
            ({K_MODE: "window", K_START: "04:00", K_END: "04:00"}, K_END), ({K_END: "22:30"}, K_END),
        ):
            res = self._post("/api/settings", bad)
            eq((res.status_code, res.get_json().get("field")), (400, field), bad)
        in_win = pers.is_within_secondary_window
        for s_str, e_str, cases in (
            ("09:00", "17:00", (((8, 59), False), ((9, 0), True), ((16, 59), True), ((17, 0), False))),
            ("22:30", "06:30", (((22, 29), False), ((22, 30), True), ((0, 15), True), ((6, 29), True), ((6, 30), False))),
            ("01:00", "07:00", (((0, 59), False), ((3, 20), True), ((7, 0), False))),
        ):
            for (hr, mn), exp in cases: self.assertIs(in_win(_utc(2, hr, mn), s_str, e_str), exp)
        inst = dt.datetime(2027, 6, 1, 23, 30, tzinfo=UTC)
        eq((in_win(inst, "01:00", "07:00"), in_win(inst.astimezone(dt.timezone(dt.timedelta(hours=2))), "01:00", "07:00")), (False, True))
        os.environ["TZ"] = "Europe/Berlin"
        eq((in_win(inst, "01:00", "07:00"), pers.get_local_now().tzinfo is not None, isinstance(in_win(None, "00:00", "23:59"), bool)), (True, True, True))

    def test_ak2_recovery_clear_restart(self):
        eq, has = self.assertEqual, self.assertIn
        eq((jobs.ACTIVE_JOB_STATUSES, jobs.TERMINAL_JOB_STATUSES), (("queued", "running", "pausing", "paused", "cancelling"), ("done", "error", "cancelled")))
        eq((jobs.SECONDARY_JOB_STATUSES, jobs.OUTBOX_CLAIMED_JOB_STATUSES), ((W_SEC, UP_SEC, PG_SEC, PD_SEC, AUTH_REQ), jobs.ACTIVE_JOB_STATUSES + jobs.SECONDARY_JOB_STATUSES))
        valid_out, _, _ = self._movie_files("VF")
        valid_sec = self._movie_sec(valid_out)
        for job_id, status, sec_p in (("p-run", "running", None), ("s-wt", W_SEC, valid_sec), ("s-pd", PD_SEC, valid_sec), ("s-au", AUTH_REQ, valid_sec), ("s-up", UP_SEC, valid_sec), ("s-pg", PG_SEC, valid_sec), ("s-ms", UP_SEC, self._movie_sec(self._out("Filme", "DelF"))), ("t-dn", "done", None)):
            self._seed_job(job_id, status, sec_p)
        self._restart()
        exp_map = {"p-run": "error", "s-wt": W_SEC, "s-pd": PD_SEC, "s-au": AUTH_REQ, "s-up": W_SEC, "s-pg": PD_SEC, "s-ms": "error"}
        eq({jid: self._st(jid) for jid in exp_map}, exp_map)
        eq((self._job("s-up")["pipeline"]["pcloud"]["status"], self._job("s-pg")["pipeline"]["pcloud"]["status"]), ("pending", "pending"))
        has("Output-Ordner", self._job("s-ms")["message"])
        jobs.clear_finished_jobs()
        eq({job["id"] for job in jobs.get_all_jobs()}, {"s-wt", "s-pd", "s-au", "s-up", "s-pg"})
        with patch("gui.api.system_api.threading.Thread") as mock_thread:
            eq((self._post_data("/api/system/restart", {})["status"], mock_thread.called), ("restarting", True))
            for busy_st in (UP_SEC, PG_SEC):
                jobs.update_job("s-up", status=busy_st); eq(self._post_data("/api/system/restart", {})["status"], "busy")

    def test_ak3_lanes_claims_single_flight(self):
        eq, ok, has = self.assertEqual, self.assertTrue, self.assertIn
        os.makedirs(self.usb, exist_ok=True)
        cfg = pers.load_settings()
        cfg["storage_targets"].extend([
            {"id": "usb_local", "name": "USB", "type": "local", "enabled": True, "root_path": self.usb},
            {"id": "gdrive", "name": "GDrive", "type": "cloud", "enabled": True, "rclone_remote": "gdrive:Backup"},
        ])
        cfg["sync_categories"][0]["targets"].update({"usb_local": "/Filme", "gdrive": "gdrive:Backup/Filme"})
        pers.save_settings(cfg)
        self._write_in("DP", "raw.mp4"); clouds = []
        with self._direct_session(lambda _s, _n, target_id="pcloud", **_k: clouds.append(target_id) or True):
            proc.process_worker(self._movie_params("DP", "DM", copy_to_usb_local=True, copy_to_gdrive=True))
        eq(clouds, ["pcloud", "gdrive"])
        manual_src, _, _ = self._movie_files("MF")
        with p_mul(proc, copy_to_cloud_target=DEFAULT, copy_to_pcloud=DEFAULT) as mocks:
            mocks["copy_to_cloud_target"].return_value = mocks["copy_to_pcloud"].return_value = True
            proc.process_worker({"media_type": "tool_manual_sync", "project_name": manual_src, "category_id": "1", "copy_to_pcloud": True})
            proc.process_worker({"media_type": "tool_pcloud_sync", "project_name": manual_src, "destination": "pcloud:Filme"})
            eq((mocks["copy_to_cloud_target"].call_count, mocks["copy_to_pcloud"].call_count), (1, 1))
        self._write_in("M1P", "m1.mp4"); self._write_in("M2P", "m2.mp4")
        j1_ev, rel_ev, s_lock, cur_c, max_c = threading.Event(), threading.Event(), threading.Lock(), [0], [0]
        def gated_cp(src, _nas, target_id="pcloud", **_kw):
            with s_lock: cur_c[0], max_c[0] = cur_c[0] + 1, max(max_c[0], cur_c[0] + 1)
            try:
                if "M1" in src and target_id == "pcloud": j1_ev.set()
                rel_ev.wait(timeout=5.0); return True
            finally:
                with s_lock: cur_c[0] -= 1
        job1 = self._enqueue("j1", self._movie_params("M1P", "M1", copy_to_usb_local=True))
        job2 = self._enqueue("j2", self._movie_params("M2P", "M2"))
        with self._queue_session(p_mul(proc, run_rsync_with_progress=_copy_flat_dir, copy_to_cloud_target=gated_cp)) as jq:
            try:
                jq.put(job1); jq.put(job2); ok(j1_ev.wait(timeout=4.0)); self._wait_st("j2", W_SEC)
                snap, cur_cfg = self._job("j1"), pers.load_settings()
                eq((snap["status"], snap["pipeline"]["nas"]["status"], snap["pipeline"]["usb_local"]["status"]), (UP_SEC, "done", "done"))
                scopes = jobs.get_claimed_cleanup_scopes(self.inbox, self.outbox, cur_cfg)
                eq((jobs.get_claimed_inbox_top_folders(), jobs.get_claimed_group_source_top_folders_lower(), cleanup.is_inbox_rel_claimed("M1P/m1.mp4", scopes)), (set(), set(), False))
                has("filme/m1", scopes["outbox_rel_prefixes_lower"])
                prev = cleanup.preview_paths_clean(settings=cur_cfg, nas_health_fn=lambda _s: {"status": "connected", "has_root": True})
                proj = next(pr for pr in prev["outbox_projects"] if "M1" in pr["title"])
                eq((proj["locked"], proj["status"]), (True, "in_progress"))
                eq(cleanup.execute_paths_clean_request(cur_cfg, [], [proj["files"][0]["rel_path"]], False, os.path.exists, os.path.abspath, lambda _p: True, lambda *_a, **_k: True)[1], 409)
                rel_ev.set(); self._wait_st("j1", "done"); self._wait_st("j2", "done"); eq(max_c[0], 1)
            finally: rel_ev.set()

    def test_ak4_window_cutoff_after_primary(self):
        eq, ok, no, has = self.assertEqual, self.assertTrue, self.assertFalse, self.assertIn
        now_box = [_utc(2, 7, 30)]
        self._save_cfg(**{K_MODE: "window"})
        out_movie, _, _ = self._movie_files("NM")
        self._seed_movie("night-m", UP_SEC, out_movie)
        uploads = []
        with p_obj(pers, "get_local_now", side_effect=lambda: now_box[0]), self._patch_cloud(side_effect=lambda src, *_a, **kw: uploads.append((src, kw.get("remote_rel_dir"))) or True):
            self._restart(); self._wake(); time.sleep(0.15)
            snap_730 = self._job("night-m")
            eq((snap_730["status"], uploads), (W_SEC, [])); has("Zeitfenster verpasst", snap_730["message"])
            jobs.update_job("night-m", status=UP_SEC); jobs.save_jobs_to_disk()
            now_box[0] = _utc(3, 3, 20); self._restart(); proc.wake_secondary_worker()
            ok(self._wait_until(lambda: len(uploads) == 1)); self._wait_st("night-m", "done")
        self._reset_ram(); self._write_in("PP", "ep1.mp4"); self._write_in("PP", "ep2.mp4")
        now_box[0] = _utc(4, 6, 58)
        def fake_tvshow(_prov, _sid, target_dir, **_kw):
            for fname, data in (("tvshow.nfo", b"<tvshow/>"), ("poster.jpg", b"img"), ("tvshow.nfo.bak", b"bak")): _write_bytes(os.path.join(target_dir, fname), data)
            return {"nfo": True}
        cmds, led_root = [], {}
        def fake_rclone(cmd, **_kw):
            cmds.append(list(cmd))
            if any("S01E01" in arg for arg in cmd): led_root.update(self._out_led()); now_box[0] = _utc(4, 7, 2)
            return True
        tv_job = self._enqueue("tv-cut", {"media_type": "tv", "project_name": "PP", "show_name": "Planet", "show_id": "99", "provider": "tvdb", "season": 1, "destination_id": "2", "copy_to_nas": True, "copy_to_pcloud": True, "mappings": {"ep1.mp4": 1, "ep2.mp4": 2}}, has_meta=True)
        with self._queue_session(
            p_obj(pers, "get_local_now", side_effect=lambda: now_box[0]), p_obj(proc, "run_rsync_with_progress", return_value=True),
            p_mul(proc.mw_metadata, generate_tvshow_nfo=fake_tvshow, generate_episode_nfo=lambda *_a, **_k: {"nfo": True}, fetch_tvdb=lambda *_a, **_k: {"1": {"title": "Eis"}, "2": {"title": "Sand"}}),
            p_obj(trans.shutil, "which", return_value="/usr/bin/rclone"), p_obj(trans, "run_with_retries_and_timeout", side_effect=fake_rclone),
        ) as jq:
            jq.put(tv_job)
            ok(self._wait_until(lambda: self._st("tv-cut") == W_SEC and self._unit_sts("tv-cut") == ["done", "done", "pending"]))
            has("--files-from-raw", cmds[0]); has("Serien/Planet/tvshow.nfo", led_root)
            eq(_pcloud_keys(led_root, "Staffel 1"), []); has("pcloud:Serien/Planet/Staffel 1/Planet - S01E01 - Eis", cmds[1])
            led_mid = self._out_led()
            eq((len(_pcloud_keys(led_mid, "S01E01")), _pcloud_keys(led_mid, "S01E02")), (1, []))
            now_box[0] = _utc(5, 1, 10); proc.wake_secondary_worker(); self._wait_st("tv-cut", "done")
            ok(any("pcloud:Serien/Planet/Staffel 1/Planet - S01E02 - Sand" in cmd for cmd in cmds))
        self._set_pcloud(root_path=self.fuse)
        ep1_rel, fuse_dsts = "Planet/Staffel 1/Planet - S01E01 - Eis", []
        with p_obj(trans.subprocess, "run"), p_obj(trans, "run_rsync_with_progress", side_effect=lambda _s, dst, *_a, **_k: fuse_dsts.append(dst) or True):
            ok(proc.copy_to_cloud_target(self._out("Serien", *ep1_rel.split("/")), os.path.join(self.nas, "Serien"), "pcloud", remote_rel_dir=ep1_rel))
        ok(fuse_dsts[0].endswith(f"Serien/{ep1_rel}"))
        cfg_ap = self._set_pcloud(root_path="", **{K_MODE: "after_primary", K_THRESH: 10.0})
        self._reset_ram(); jobs.create_job("prim-busy", "Busy", "movie", {}, status="running")
        ap_sec = self._movie_sec(out_movie); ap_sec["units"].append({**ap_sec["units"][0], "id": "pcloud:movie:1"})
        self._seed_job("ap-sec", W_SEC, ap_sec)
        no(jobs.evaluate_secondary_gate(self._job("ap-sec"), settings=cfg_ap, primary_busy=True, outbox_size_gb=2.0)[0])
        ok(jobs.evaluate_secondary_gate({**self._job("ap-sec"), "force_immediate": True}, settings=cfg_ap, primary_busy=True, outbox_size_gb=2.0)[0])
        with proc.METRICS_LOCK: proc.SYSTEM_METRICS["outbox_size_gb"] = 15.0
        with self._patch_cloud() as mock_cp:
            _, _, warn = run_folder_size_monitor_check()
            has("sekundäre Speicherziele", warn); self._wait_st("ap-sec", "done"); eq(mock_cp.call_count, 2)

    def test_ak5_collision_auth_deferred_disabled(self):
        eq, ok, no, has = self.assertEqual, self.assertTrue, self.assertFalse, self.assertIn
        supersede = jobs.supersede_or_wait_outbox_secondary_claims
        coll_out, out_mkv, ret_in = self._movie_files("Avatar", in_proj="OldRet")
        for parked_st in (PD_SEC, AUTH_REQ):
            jid = f"old-{parked_st}"; self._seed_movie(jid, parked_st, coll_out, [[ret_in, out_mkv]])
            eq(supersede("new-j1", [coll_out]), [jid]); snap = self._job(jid)
            eq((snap["status"], snap["pipeline"]["pcloud"]["status"], self._in_led()), ("done", "skipped", {}))
            has("Ersetzt durch neuere Verarbeitung", snap["message"])
        self._seed_movie("old-wait", W_SEC, coll_out, [[ret_in, out_mkv]])
        self._write_in("NewAv", "av2.mp4")
        with self._direct_session(): proc.process_worker(self._movie_params("NewAv", "Avatar", copy_to_pcloud=False))
        eq((self._st("old-wait"), self._job("old-wait")["pipeline"]["pcloud"]["status"], self._in_led()), ("done", "skipped", {}))
        unit_a, unit_b = self._ep_unit(0, "LS", 1, "running", True), self._ep_unit(1, "LS", 2, "pending", True)
        ep_a, ep_b = unit_a["outbox_path"], unit_b["outbox_path"]
        retained = [[self._write_in("LIn", "e1.mp4"), os.path.join(ep_a, "LS - S01E01.mkv")], [self._write_in("LIn", "e2.mp4"), os.path.join(ep_b, "LS - S01E02.mkv")]]
        self._seed_job("active-up", UP_SEC, self._tv_sec("LS", [unit_a, unit_b], retained), jtype="tv")
        t_fast = time.monotonic(); supersede("new-ep2", [ep_b])
        self.assertLess(time.monotonic() - t_fast, 0.08); ok(self._job("active-up")["secondary_transfer"]["units"][1].get("superseded"))
        def _finish_active():
            time.sleep(0.1)
            with jobs.active_jobs_lock:
                jobs.active_jobs["active-up"]["secondary_transfer"]["units"][0]["status"] = "done"
                jobs.active_jobs["active-up"]["status"] = "done"
        threading.Thread(target=_finish_active, daemon=True).start()
        t_start = time.monotonic(); supersede("new-j2", [ep_a]); self.assertGreaterEqual(time.monotonic() - t_start, 0.08)
        self._seed_job("part-tv", W_SEC, self._tv_sec("LS", [self._ep_unit(0, "LS", 1), self._ep_unit(1, "LS", 2)], retained), jtype="tv")
        eq(supersede("new-ep1", [ep_a]), [])
        with self._patch_cloud(): self._wake(); self._wait_st("part-tv", "done")
        eq(("LIn/e2.mp4" in self._in_led(), "LIn/e1.mp4" in self._in_led()), (True, False))
        cleanup.prune_sync_ledger_paths(inbox_rel_paths=["LIn/e2.mp4"])
        for sig in ("ERROR : HTTP error 401 (401 Unauthorized)", "googleapi: Error 401: Invalid Credentials", "oauth2: invalid_grant", "ERROR : token expired", "couldn't fetch token", "didn't find section in config file", 'Failed to create file system for "pcloud:": invalid config', 'Failed to create file system for "pcloud:": unauthorized (i/o timeout)', 'Failed to create file system for "pcloud:": didn\'t find section in config file (no such host)'):
            ok(trans.is_rclone_auth_error(sig), sig)
        for non_auth in ("Transferred: 401 MiB / 1 GiB, 40%, 10 MiB/s", "ERROR : Serie - 401 - Titel.mkv: Failed to copy: connection reset", "ERROR : 401 - Pilot.mkv: Failed to copy: i/o timeout", 'Failed to create file system for "pcloud:": dial tcp: lookup eapi.pcloud.com: no such host', 'Failed to create file system for "pcloud:": lookup api.pcloud.com: temporary failure in name resolution', 'ERROR : pcloud: oauth2: Post "https://api.pcloud.com": dial tcp 1.2.3.4:443: connection refused', 'Failed to create file system for "pcloud:": connect: network is unreachable', 'ERROR : pcloud: oauth2: Post "https://api.pcloud.com": dial tcp 1.2.3.4:443: i/o timeout'):
            no(trans.is_rclone_auth_error(non_auth), non_auth)
        self._reset_ram(); self._save_cfg(notify_telegram=True, telegram_token="tok", telegram_chat_id="chat")
        for jid in ("auth-j1", "auth-j2"): self._seed_movie(jid, W_SEC, coll_out)
        tries, warns = [0], []
        with self._rclone_subproc("import sys; print('ERROR : pcloud: oauth2: invalid_grant'); sys.exit(1)", lambda: tries.__setitem__(0, tries[0] + 1), p_obj(notif, "send_telegram_notification", side_effect=lambda _t, _c, msg: warns.append(msg))):
            self._wake(); self._wait_st("auth-j1", AUTH_REQ); time.sleep(0.1)
        eq((tries[0], pers.load_settings()[K_PAUSED], self._st("auth-j2"), len(warns), notif.trigger_secondary_auth_warning_notification("pCloud")), (1, True, W_SEC, 1, False))
        with self._patch_cloud() as mock_auth_retry:
            eq(self._q_code("retry", {"task_id": "auth-j1"}), 200); self._wait_st("auth-j1", "done")
            eq((mock_auth_retry.call_count, self._st("auth-j2"), pers.load_settings()[K_PAUSED]), (1, W_SEC, True))
        self._reset_ram(); self._set_pcloud(root_path=self.fuse, **{K_PAUSED: True, "open_nas_finder": True, "open_pcloud_finder": True})
        self._write_in("DefP", "film.mp4"); end_notifs, opened = [], []
        defer_job = self._enqueue("defer-j", self._movie_params("DefP", "DefF", convert=True, delete_original=False), conv=True)
        fake_conv = lambda *_a, final_filepath="", **_k: (_write_bytes(final_filepath, b"mkv"), (True, os.path.basename(final_filepath)))[1]
        with self._queue_session(
            p_mul(notif, get_runtime_capabilities=lambda: {"capabilities": {"open_local_folder": True, "native_notifications": False}}, open_folder_in_finder=opened.append),
            p_mul(proc, run_rsync_with_progress=_copy_flat_dir, copy_to_cloud_target=lambda *_a, **_k: True, trigger_job_notifications=lambda params, _sz, is_end_of_job=False: end_notifs.append((params.get("task_id"), is_end_of_job))),
            patch("gui.core.media.execute_video_conversion", side_effect=fake_conv),
        ) as jq:
            jq.put(defer_job); self._wait_st("defer-j", W_SEC)
            eq((end_notifs, self._in_led()), ([], {}))
            ok(any(self.nas in path for path in opened) and not any(self.fuse in path for path in opened))
            self._q_code("secondary-pause", {"paused": False}); self._wait_st("defer-j", "done")
            eq(end_notifs, [("defer-j", True)]); ok(any(self.fuse in path for path in opened)); has("DefP/DefF.mp4", self._in_led())
        self._reset_ram()
        dis_out, dis_mkv, dis_in = self._movie_files("DisF", in_proj="DisIn", with_nas=True)
        self._set_pcloud(enabled=False, **{K_PAUSED: False, "open_nas_finder": False, "open_pcloud_finder": False})
        self._seed_movie("dis-j", W_SEC, dis_out, [[dis_in, dis_mkv]]); dis_notifs = []
        with p_obj(proc, "trigger_job_notifications", side_effect=lambda *_a, **_k: dis_notifs.append(True)):
            self._wake(); self._wait_st("dis-j", "error")
        dis_snap = self._job("dis-j")
        eq((dis_snap["pipeline"]["pcloud"]["status"], self._unit_sts("dis-j"), dis_notifs), ("error", ["pending"], []))
        has("deaktiviert", dis_snap["message"].lower()); self.assertNotIn("DisIn/DisF.mp4", self._in_led())
        self._set_pcloud(enabled=True)
        with self._patch_cloud(): eq(self._q_code("retry", {"task_id": "dis-j"}), 200); self._wait_st("dis-j", "done")
        has("DisIn/DisF.mp4", self._in_led())

    def test_ak6_queue_api_cancel_retry_lock(self):
        eq, ok, sub = self.assertEqual, self.assertTrue, self.assertLessEqual
        self._save_cfg(**{K_MODE: "window"})
        unit1, unit2 = self._ep_unit(0, "CS", 1, write_files=True), self._ep_unit(1, "CS", 2, write_files=True)
        ep1, ep2 = unit1["outbox_path"], unit2["outbox_path"]
        jobs.create_job("pure-p", "PureP", "movie", {"project_name": "P1"}, pipeline={"metadata": {"status": "skipped", "progress": 0}}, status="done")
        self._seed_job("sec-ctrl", W_SEC, self._tv_sec("CS", [unit1, unit2]), jtype="tv", params={"project_name": "S1", "show_name": "CS"})
        with p_obj(pers, "get_local_now", return_value=_utc(6, 12, 0)):
            q_json = self.client.get("/api/queue").get_json()
            sub({"mode", "window_start", "window_end", "paused", "within_window", "next_window_label", "waiting_count", "uploading_count", "auth_required_count"}, set(q_json["secondary_lane"]))
            by_id = {job["id"]: job for job in q_json["jobs"]}
            self.assertNotIn("secondary", by_id["pure-p"])
            meta = by_id["sec-ctrl"]["secondary"]
            sub({"phase", "wait_reason", "next_window_label", "can_upload_now", "targets_done", "targets_total", "units_done", "units_total"}, set(meta))
            eq((meta["units_done"], meta["units_total"], meta["targets_total"], meta["can_upload_now"]), (0, 2, 1, True))
            eq((self._q_code("upload-now", {}), self._q_code("upload-now", {"task_id": "missing"}), self._q_code("secondary-pause", {"paused": "yes"})), (400, 404, 400))
            eq((self._q_data("pause", {"task_id": "sec-ctrl"})["job_status"], self._q_data("resume", {"task_id": "sec-ctrl"})["job_status"]), (PD_SEC, W_SEC))
            ep1_ev, go_ev = threading.Event(), threading.Event()
            def ctrl_cp(src, *_a, **_kw):
                if src == ep1: ep1_ev.set(); go_ev.wait(timeout=4.0)
                return True
            with self._patch_cloud(side_effect=ctrl_cp):
                eq(self._q_code("upload-now", {"all_waiting": True}), 200)
                ok(ep1_ev.wait(timeout=3.0) and self._job("sec-ctrl")["force_immediate"])
                eq((self._q_code("secondary-pause", {"paused": True}), self._job("sec-ctrl")["force_immediate"]), (200, False))
                go_ev.set(); self._wait_st("sec-ctrl", W_SEC); eq(self._unit_sts("sec-ctrl"), ["done", "pending"])
        pid_f = os.path.join(self.temp_dir.name, "rc.pid")
        self._q_code("secondary-pause", {"paused": False})
        with self._rclone_subproc(f"import os,time,pathlib; pathlib.Path({pid_f!r}).write_text(str(os.getpid())); time.sleep(30)"):
            eq(self._q_code("upload-now", {"task_id": "sec-ctrl"}), 200)
            ok(self._wait_until(lambda: os.path.isfile(pid_f)))
            with open(pid_f, "r", encoding="utf-8") as pid_h: rc_pid = int(pid_h.read().strip())
            eq(self._q_code("cancel", {"task_id": "sec-ctrl"}), 200)
            self._wait_st("sec-ctrl", "cancelled"); ok(self._wait_until(lambda: _is_pid_gone(rc_pid)))
        self._save_cfg(**{K_MODE: "immediate", K_PAUSED: False})
        with p_obj(proc, "process_worker") as mock_pw, self._patch_cloud() as mock_rc:
            retry_res = self._post("/api/queue/retry", {"task_id": "sec-ctrl"})
            eq((retry_res.status_code, retry_res.get_json()), (200, {"status": "success"}))
            self._wait_st("sec-ctrl", "done"); mock_pw.assert_not_called(); eq(mock_rc.call_count, 1)
        self._reset_ram()
        self._seed_movie("lock-j1", W_SEC, ep1); self._seed_movie("lock-j2", W_SEC, ep2)
        proc._cloud_transfer_slot_lock.acquire()
        try:
            self._wake(); self._wait_st("lock-j1", UP_SEC)
            eq(self._q_data("pause", {"task_id": "lock-j1"})["job_status"], PG_SEC)
            self._wait_st("lock-j1", PD_SEC)
        finally: proc._cloud_transfer_slot_lock.release()
        with self._patch_cloud(): proc.wake_secondary_worker(); self._wait_st("lock-j2", "done")
        ok(proc._cloud_transfer_slot_lock.acquire(timeout=0.5)); proc._cloud_transfer_slot_lock.release()

    def _seed_two_cloud_movie(self, job_id, out_path):
        cfg = pers.load_settings()
        if not any(tgt.get("id") == "gdrive" for tgt in cfg["storage_targets"]):
            cfg["storage_targets"].append({"id": "gdrive", "name": "GDrive", "type": "cloud", "enabled": True, "rclone_remote": "gdrive:Backup"})
            cfg["sync_categories"][0]["targets"]["gdrive"] = "gdrive:Backup/Filme"
            pers.save_settings(cfg)
        rel_root = os.path.relpath(out_path, self.outbox).replace(os.sep, "/")
        nas_movies = os.path.join(self.nas, "Filme")
        units = [
            {"id": "pcloud:movie:0", "kind": "movie_dir", "target_id": "pcloud", "target_name": "pCloud", "outbox_path": out_path, "target_base": nas_movies, "status": "pending"},
            {"id": "gdrive:movie:0", "kind": "movie_dir", "target_id": "gdrive", "target_name": "GDrive", "outbox_path": out_path, "target_base": nas_movies, "status": "pending"},
        ]
        sec = {"media_type": "movie", "rel_sub": "/Filme", "target_ids": ["pcloud", "gdrive"], "outbox_roots": [rel_root], "retained_inbox_originals": [], "units": units}
        pipeline = {
            "metadata": {"status": "done", "progress": 100}, "convert": {"status": "skipped", "progress": 0},
            "nas": {"status": "done", "progress": 100}, "pcloud": {"status": "pending", "progress": 0}, "gdrive": {"status": "pending", "progress": 0},
        }
        jobs.create_job(job_id, job_id, "movie", {"movie_name": job_id, "copy_to_nas": True, "copy_to_pcloud": True, "copy_to_gdrive": True}, pipeline=pipeline, status=W_SEC)
        jobs.update_job(job_id, secondary_transfer=sec, _allow_retry_reset=True)

    def test_ak4_ak6_failed_target_pause_and_soft_cutoff(self):
        eq, ok = self.assertEqual, self.assertTrue
        dual1, _, _ = self._movie_files("Dual1")
        other1, _, _ = self._movie_files("Other1")
        self._seed_two_cloud_movie("dual-indiv", dual1)
        self._seed_movie("other-j", W_SEC, other1)
        a_started, release_a, calls = threading.Event(), threading.Event(), []
        def cp_indiv(src, _nas, target_id="pcloud", **_kw):
            calls.append((os.path.basename(src), target_id))
            if os.path.basename(src) == "Dual1" and target_id == "pcloud":
                a_started.set(); release_a.wait(timeout=4.0); return False
            return True
        with self._patch_cloud(side_effect=cp_indiv):
            self._wake(); ok(a_started.wait(timeout=3.0))
            eq(self._q_data("pause", {"task_id": "dual-indiv"})["job_status"], PG_SEC)
            release_a.set()
            self._wait_st("dual-indiv", PD_SEC); self._wait_st("other-j", "done")
            snap = self._job("dual-indiv")
            eq((snap["pipeline"]["pcloud"]["status"], snap["pipeline"]["gdrive"]["status"]), ("error", "pending"))
            self.assertNotIn(("Dual1", "gdrive"), calls)
            eq(self._q_data("resume", {"task_id": "dual-indiv"})["job_status"], W_SEC)
            self._wait_st("dual-indiv", "error")
            snap = self._job("dual-indiv")
            eq((snap["pipeline"]["pcloud"]["status"], snap["pipeline"]["gdrive"]["status"], self._unit_sts("dual-indiv")), ("error", "done", ["pending", "done"]))
            eq([c for c in calls if c[0] == "Dual1"], [("Dual1", "pcloud"), ("Dual1", "gdrive")])
        retry_calls = []
        with self._patch_cloud(side_effect=lambda _s, _n, target_id="pcloud", **_k: retry_calls.append(target_id) or True):
            eq(self._q_code("retry", {"task_id": "dual-indiv"}), 200); self._wait_st("dual-indiv", "done")
        eq(retry_calls, ["pcloud"])

        self._reset_ram(); dual2, _, _ = self._movie_files("Dual2")
        self._seed_two_cloud_movie("dual-glob", dual2)
        g_started, release_g, g_calls = threading.Event(), threading.Event(), []
        def cp_glob(_src, _nas, target_id="pcloud", **_kw):
            g_calls.append(target_id)
            if target_id == "pcloud":
                g_started.set(); release_g.wait(timeout=4.0); return False
            return True
        with self._patch_cloud(side_effect=cp_glob):
            self._wake(); ok(g_started.wait(timeout=3.0))
            eq(self._q_code("secondary-pause", {"paused": True}), 200)
            release_g.set()
            self._wait_st("dual-glob", W_SEC)
            ok(self._wait_until(lambda: proc._secondary_worker_thread.name == "secondary-transfer-worker"))
            eq((g_calls, self._job("dual-glob")["pipeline"]["pcloud"]["status"]), (["pcloud"], "error"))
            eq(self._q_code("secondary-pause", {"paused": False}), 200)
            self._wait_st("dual-glob", "error")
            eq((g_calls, self._job("dual-glob")["pipeline"]["gdrive"]["status"]), (["pcloud", "gdrive"], "done"))

        self._reset_ram(); dual3, _, _ = self._movie_files("Dual3")
        self._save_cfg(**{K_MODE: "window", K_START: "01:00", K_END: "07:00", K_PAUSED: False})
        self._seed_two_cloud_movie("dual-win", dual3)
        now_box, w_calls, w_done = [_utc(7, 6, 58)], [], threading.Event()
        def cp_win(_src, _nas, target_id="pcloud", **_kw):
            w_calls.append(target_id)
            if target_id == "pcloud":
                now_box[0] = _utc(7, 7, 2); w_done.set(); return False
            return True
        with p_obj(pers, "get_local_now", side_effect=lambda: now_box[0]), self._patch_cloud(side_effect=cp_win):
            self._wake(); ok(w_done.wait(timeout=3.0)); self._wait_st("dual-win", W_SEC)
            ok(self._wait_until(lambda: proc._secondary_worker_thread.name == "secondary-transfer-worker"))
            eq((w_calls, self._job("dual-win")["pipeline"]["pcloud"]["status"]), (["pcloud"], "error"))
            now_box[0] = _utc(8, 1, 10); proc.wake_secondary_worker()
            self._wait_st("dual-win", "error")
            eq((w_calls, self._job("dual-win")["pipeline"]["gdrive"]["status"]), (["pcloud", "gdrive"], "done"))

        self._reset_ram(); dual4, _, _ = self._movie_files("Dual4")
        self._save_cfg(**{K_MODE: "after_primary", K_THRESH: 50.0, K_PAUSED: False})
        with proc.METRICS_LOCK: proc.SYSTEM_METRICS["outbox_size_gb"] = 1.0
        self._seed_two_cloud_movie("dual-ap", dual4)
        ap_calls, ap_done = [], threading.Event()
        def cp_ap(_src, _nas, target_id="pcloud", **_kw):
            ap_calls.append(target_id)
            if target_id == "pcloud":
                jobs.create_job("prim-now", "PrimNow", "movie", {}, status="running")
                ap_done.set(); return False
            return True
        with self._patch_cloud(side_effect=cp_ap):
            self._wake(); ok(ap_done.wait(timeout=3.0)); self._wait_st("dual-ap", W_SEC)
            ok(self._wait_until(lambda: proc._secondary_worker_thread.name == "secondary-transfer-worker"))
            eq((ap_calls, self._job("dual-ap")["pipeline"]["pcloud"]["status"]), (["pcloud"], "error"))
            jobs.update_job("prim-now", status="done"); proc.wake_secondary_worker()
            self._wait_st("dual-ap", "error")
            eq((ap_calls, self._job("dual-ap")["pipeline"]["gdrive"]["status"]), (["pcloud", "gdrive"], "done"))

        self._reset_ram()
        self._seed_job("auth-empty", AUTH_REQ, {"media_type": "movie", "target_ids": ["pcloud"], "units": []})
        res_empty = self._post("/api/queue/retry", {"task_id": "auth-empty"})
        eq(res_empty.status_code, 400)
        self.assertIn("nicht wiederholt", res_empty.get_json().get("message", ""))

    def test_series_root_meta_includes_season_posters_without_episodes(self):
        eq, ok, no, has = self.assertEqual, self.assertTrue, self.assertFalse, self.assertIn
        show_dir = self._out("Serien", "PlexShow")
        self._write_out("Serien", "PlexShow", "Staffel 1", "season01.jpg")
        self._write_out("Serien", "PlexShow", "Staffel 1", "season.nfo")
        self._write_out("Serien", "PlexShow", "Staffel 1", "season.nfo.bak")
        self._write_out("Serien", "PlexShow", "Staffel 1", "loose.mkv")
        ep1_dir = self._out("Serien", "PlexShow", "Staffel 1", "Episode 1")
        self._write_out("Serien", "PlexShow", "Staffel 1", "Episode 1", "ep1.mkv")

        eq(trans.list_series_root_transferable_files(show_dir), ["Staffel 1/season.nfo", "Staffel 1/season01.jpg"])

        cfg = pers.load_settings()
        sec_payload = proc._build_tv_secondary_transfer_payload(
            params={"media_type": "tv", "copy_to_pcloud": True},
            settings=cfg,
            pipeline={"pcloud": {"status": "pending", "progress": 0}},
            rel_sub="/Serien",
            outbox_root=self.outbox,
            dest_show_dir_outbox=show_dir,
            clean_show_name="PlexShow",
            tv_episode_outbox_units=[(0, ep1_dir, 1, "Episode 1")],
            explicit_pcloud_base=None,
            retained_inbox_originals=[],
            job_size_gb=0.1,
        )
        eq([u["kind"] for u in sec_payload["units"]], ["series_root_meta", "series_episode_dir"])

        captured = {}
        def fake_rclone(cmd, **_kw):
            idx = cmd.index("--files-from-raw")
            fl_path = cmd[idx + 1]
            captured["filelist_path"] = fl_path
            with open(fl_path, "r", encoding="utf-8") as fh:
                captured["lines"] = [line.strip() for line in fh if line.strip()]
            return True

        with p_obj(trans.shutil, "which", return_value="/usr/bin/rclone"), p_obj(trans, "run_with_retries_and_timeout", side_effect=fake_rclone):
            ok(trans.copy_series_root_meta_to_cloud_target(show_dir, os.path.join(self.nas, "Serien"), "pcloud"))
        eq(captured.get("lines"), ["Staffel 1/season.nfo", "Staffel 1/season01.jpg"])
        no(os.path.exists(captured["filelist_path"]))

        recorded = cleanup.record_outbox_target_sync(show_dir, "pcloud", settings=cfg, root_files_only=True)
        eq(recorded, 2)
        led = self._out_led()
        has("Serien/PlexShow/Staffel 1/season01.jpg", led)
        has("Serien/PlexShow/Staffel 1/season.nfo", led)
        eq(_pcloud_keys(led, "ep1.mkv"), [])
        eq(_pcloud_keys(led, "loose.mkv"), [])

        # Local/FUSE path preserves season subdir and never copies episode video
        self._set_pcloud(root_path=self.fuse)
        with p_obj(trans.subprocess, "run"):
            ok(trans.copy_series_root_meta_to_cloud_target(show_dir, os.path.join(self.nas, "Serien"), "pcloud"))
        ok(os.path.isfile(os.path.join(self.fuse, "Serien", "PlexShow", "Staffel 1", "season01.jpg")))
        no(os.path.exists(os.path.join(self.fuse, "Serien", "PlexShow", "Staffel 1", "Episode 1", "ep1.mkv")))

    def test_terminology_secondary_storage_target_only(self):
        targets = pers.DEFAULT_SETTINGS["storage_targets"]
        self.assertEqual(targets[0]["name"], "Speicherziel 1 (NAS)")
        self.assertEqual(targets[1]["name"], "Sekundäres Speicherziel (Cloud)")
        gui_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "gui"))
        offenders = []
        for dirpath, _dirnames, filenames in os.walk(gui_root):
            for fname in filenames:
                if not fname.endswith((".py", ".html", ".js", ".css")):
                    continue
                fpath = os.path.join(dirpath, fname)
                with open(fpath, "r", encoding="utf-8", errors="ignore") as fh:
                    if "zweitspeicher" in fh.read().lower():
                        offenders.append(os.path.relpath(fpath, gui_root))
        self.assertEqual(offenders, [])


if __name__ == "__main__":
    unittest.main()
