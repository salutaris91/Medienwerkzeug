import os
import time
import threading
import signal
import sys
import shutil
import copy
from contextlib import contextmanager

from gui.core.persistence import (
    get_jobs_state_file_path,
    read_json_file,
    write_json_file,
    update_json_file,
    jobs_state_lock
)

ACTIVE_JOB_STATUSES = ("queued", "running", "pausing", "paused", "cancelling")
TERMINAL_JOB_STATUSES = ("done", "error", "cancelled")
SECONDARY_JOB_STATUSES = (
    "waiting_secondary",
    "uploading_secondary",
    "pausing_secondary",
    "paused_secondary",
    "auth_required",
)
OUTBOX_CLAIMED_JOB_STATUSES = ACTIVE_JOB_STATUSES + SECONDARY_JOB_STATUSES
PAUSE_PENDING_MESSAGE = "Pausiert nach aktuellem Schritt…"

_UNSET = object()


class JobCancelledError(Exception):
    """Raised when a queued, paused, or running job is cancelled by the user."""


class _JobControl:
    def __init__(self):
        self.cancel_event = threading.Event()
        self.resume_event = threading.Event()
        self.resume_event.set()
        self.procs = {}
        self.wait_events = []
        self.parked_in_checkpoint = False


class _JobRunContext:
    def __init__(self, task_id, ctrl=None):
        self.task_id = task_id
        self.ctrl = ctrl


# Global memory state for active jobs
# Strict lock hierarchy everywhere: job_queue.mutex -> active_jobs_lock -> _job_controls_lock
active_jobs = {}
active_jobs_lock = threading.Lock()
_job_controls = {}
_job_controls_lock = threading.Lock()
_job_thread_local = threading.local()

_load_jobs_lock = threading.Lock()
_jobs_loaded = False

# Throttle tracking
_last_saved_time = {}
_last_saved_progress = {}


def _get_or_create_control_locked(job_id):
    ctrl = _job_controls.get(job_id)
    if ctrl is None:
        ctrl = _JobControl()
        _job_controls[job_id] = ctrl
    return ctrl


def get_bound_job_control(explicit_task_id=None):
    job_id = resolve_job_id(explicit_task_id)
    if not job_id:
        return None
    run_ctx = getattr(_job_thread_local, "run_ctx", None)
    if run_ctx is not None and run_ctx.task_id == job_id and run_ctx.ctrl is not None:
        return run_ctx.ctrl
    return None


def get_job_control(job_id):
    bound = get_bound_job_control(job_id)
    if bound is not None:
        return bound
    with _job_controls_lock:
        return _get_or_create_control_locked(job_id)


def reset_job_control(job_id):
    if not job_id:
        return
    with _job_controls_lock:
        _job_controls[job_id] = _JobControl()


def cleanup_job_control(job_id, expected_ctrl=_UNSET):
    if not job_id:
        return
    if expected_ctrl is _UNSET:
        bound = get_bound_job_control(job_id)
        if bound is not None:
            expected_ctrl = bound
    with _job_controls_lock:
        if expected_ctrl is _UNSET:
            _job_controls.pop(job_id, None)
        elif expected_ctrl is not None and _job_controls.get(job_id) is expected_ctrl:
            _job_controls.pop(job_id, None)


@contextmanager
def bind_job_context(task_id, ctrl=None):
    clean_id = task_id if isinstance(task_id, str) and task_id else None
    prev_id = getattr(_job_thread_local, "task_id", None)
    prev_ctx = getattr(_job_thread_local, "run_ctx", None)
    resolved_ctrl = ctrl
    if resolved_ctrl is None and clean_id:
        if prev_ctx is not None and prev_ctx.task_id == clean_id and prev_ctx.ctrl is not None:
            resolved_ctrl = prev_ctx.ctrl
        else:
            with _job_controls_lock:
                resolved_ctrl = _job_controls.get(clean_id)
    run_ctx = _JobRunContext(clean_id, resolved_ctrl)
    _job_thread_local.task_id = clean_id
    _job_thread_local.run_ctx = run_ctx
    try:
        yield run_ctx
    finally:
        if prev_id is None:
            if hasattr(_job_thread_local, "task_id"):
                delattr(_job_thread_local, "task_id")
        else:
            _job_thread_local.task_id = prev_id
        if prev_ctx is None:
            if hasattr(_job_thread_local, "run_ctx"):
                delattr(_job_thread_local, "run_ctx")
        else:
            _job_thread_local.run_ctx = prev_ctx


def resolve_job_id(explicit_task_id=None):
    if isinstance(explicit_task_id, str) and explicit_task_id:
        return explicit_task_id
    tl_id = getattr(_job_thread_local, "task_id", None)
    if isinstance(tl_id, str) and tl_id:
        return tl_id
    from gui.core.helpers import get_current_task_id
    cur = get_current_task_id()
    if isinstance(cur, str) and cur and cur != "None":
        return cur
    return None


def _terminate_process_groups(procs, kill_after_sec=1.5):
    """Sends SIGTERM to process groups outside locks and reaps survivors with SIGKILL."""
    targets = []
    for proc in procs:
        if proc is None:
            continue
        pgid = None
        if os.name != "nt":
            try:
                pgid = os.getpgid(proc.pid)
            except (ProcessLookupError, PermissionError, OSError):
                pgid = proc.pid
            try:
                os.killpg(pgid, signal.SIGTERM)
                targets.append((proc, pgid))
            except (ProcessLookupError, PermissionError, OSError):
                pass
        else:
            try:
                if proc.poll() is None:
                    proc.terminate()
                    targets.append((proc, None))
            except OSError:
                pass

    if not targets:
        return

    def _reap_survivors():
        deadline = time.monotonic() + kill_after_sec
        while time.monotonic() < deadline:
            still_alive = False
            for proc, pgid in targets:
                if os.name != "nt" and pgid is not None:
                    try:
                        os.killpg(pgid, 0)
                        still_alive = True
                        break
                    except ProcessLookupError:
                        continue
                    except PermissionError:
                        still_alive = True
                        break
                else:
                    if proc.poll() is None:
                        still_alive = True
                        break
            if not still_alive:
                return
            time.sleep(0.05)

        for proc, pgid in targets:
            if os.name != "nt" and pgid is not None:
                try:
                    os.killpg(pgid, signal.SIGKILL)
                except (ProcessLookupError, PermissionError, OSError):
                    pass
            else:
                try:
                    if proc.poll() is None:
                        proc.kill()
                except OSError:
                    pass

    threading.Thread(target=_reap_survivors, name="job-proc-reaper", daemon=True).start()


def register_job_process(explicit_task_id, proc):
    job_id = resolve_job_id(explicit_task_id)
    if not job_id or proc is None:
        return
    bound = get_bound_job_control(job_id)
    with _job_controls_lock:
        ctrl = bound if bound is not None else _get_or_create_control_locked(job_id)
        already_cancelled = ctrl.cancel_event.is_set()
        ctrl.procs[proc.pid] = proc
    if already_cancelled:
        _terminate_process_groups([proc])


def unregister_job_process(explicit_task_id, proc):
    job_id = resolve_job_id(explicit_task_id)
    if not job_id or proc is None:
        return
    bound = get_bound_job_control(job_id)
    with _job_controls_lock:
        ctrl = bound if bound is not None else _job_controls.get(job_id)
        if ctrl is not None:
            ctrl.procs.pop(proc.pid, None)


def register_job_wait_event(explicit_task_id, ev):
    job_id = resolve_job_id(explicit_task_id)
    if not job_id or ev is None:
        return
    bound = get_bound_job_control(job_id)
    with _job_controls_lock:
        ctrl = bound if bound is not None else _get_or_create_control_locked(job_id)
        if ev not in ctrl.wait_events:
            ctrl.wait_events.append(ev)
        if ctrl.cancel_event.is_set():
            ev.set()


def is_job_cancelled(explicit_task_id=None):
    job_id = resolve_job_id(explicit_task_id)
    if not job_id:
        return False
    bound = get_bound_job_control(job_id)
    with active_jobs_lock:
        job = active_jobs.get(job_id)
        status = job.get("status") if job else None
        with _job_controls_lock:
            if bound is not None:
                if bound.cancel_event.is_set():
                    return True
                if _job_controls.get(job_id) is bound:
                    return status in ("cancelling", "cancelled")
                return False
            ctrl = _job_controls.get(job_id)
            if ctrl is not None and ctrl.cancel_event.is_set():
                return True
    return status in ("cancelling", "cancelled")


def check_cancelled(explicit_task_id=None):
    if is_job_cancelled(explicit_task_id):
        raise JobCancelledError("Vom Benutzer abgebrochen")


@contextmanager
def defer_pause_checkpoints():
    """Defer blocking pause waits (while still enforcing cancel!) when holding a shared global slot lock."""
    prev = getattr(_job_thread_local, "defer_pause_checkpoints", False)
    _job_thread_local.defer_pause_checkpoints = True
    try:
        yield
    finally:
        _job_thread_local.defer_pause_checkpoints = prev


def is_job_pause_pending(explicit_task_id=None) -> bool:
    """Return True if the job's control or status requests pausing/paused right now (without blocking)."""
    job_id = resolve_job_id(explicit_task_id)
    if not job_id:
        return False
    bound = get_bound_job_control(job_id)
    with active_jobs_lock:
        job = active_jobs.get(job_id)
        cur_st = job.get("status") if isinstance(job, dict) else None
        if cur_st in ("pausing", "paused", "pausing_secondary", "paused_secondary"):
            return True
        with _job_controls_lock:
            ctrl = bound if bound is not None else _job_controls.get(job_id)
            return bool(ctrl is not None and not ctrl.resume_event.is_set())


def is_secondary_job_pause_requested(explicit_task_id=None) -> str | None:
    """Return 'individual', 'global', or None if a secondary upload job should park before taking the transfer slot."""
    job_id = resolve_job_id(explicit_task_id)
    if not job_id:
        return None
    bound = get_bound_job_control(job_id)
    with active_jobs_lock:
        job = active_jobs.get(job_id)
        if not isinstance(job, dict):
            return None
        cur_st = job.get("status")
        sec = job.get("secondary_transfer") if isinstance(job.get("secondary_transfer"), dict) else {}
        with _job_controls_lock:
            ctrl = bound if bound is not None else _job_controls.get(job_id)
            if cur_st in ("pausing_secondary", "paused_secondary") or (
                ctrl is not None and not ctrl.resume_event.is_set()
            ):
                return "individual"
        if sec.get("global_pause_pending") and not job.get("force_immediate"):
            return "global"
    return None


def wait_if_paused_or_cancelled(explicit_task_id=None, _claim_if_queued=False):
    """Cooperative pause/cancel checkpoint with atomic lock synchronization (primary & secondary phase-aware)."""
    job_id = resolve_job_id(explicit_task_id)
    if not job_id:
        return
    bound = get_bound_job_control(job_id)
    defer_pause = bool(getattr(_job_thread_local, "defer_pause_checkpoints", False))
    while True:
        should_save = False
        resume_ev = None
        parked_ctrl = None
        with active_jobs_lock:
            job = active_jobs.get(job_id)
            cur_st = job.get("status") if job is not None else None
            is_secondary = bool(
                cur_st in SECONDARY_JOB_STATUSES
                or (job is not None and job.get("paused_from") in SECONDARY_JOB_STATUSES)
            )
            with _job_controls_lock:
                cur_ctrl = _job_controls.get(job_id)
                ctrl = bound if bound is not None else cur_ctrl
                is_current_run = bound is None or cur_ctrl is bound
                if (ctrl is not None and ctrl.cancel_event.is_set()) or (
                    is_current_run and cur_st in ("cancelling", "cancelled")
                ):
                    raise JobCancelledError("Vom Benutzer abgebrochen")
                if ctrl is None or ctrl.resume_event.is_set():
                    if is_current_run and job is not None:
                        if is_secondary:
                            if cur_st in ("pausing_secondary", "paused_secondary"):
                                job["status"] = "uploading_secondary"
                                job["paused_from"] = None
                                job["message"] = "Upload auf sekundäres Speicherziel wird fortgesetzt..."
                                should_save = True
                        elif (
                            job.get("paused_from") != "queued"
                            and (
                                cur_st in ("pausing", "paused")
                                or (_claim_if_queued and cur_st == "queued")
                            )
                        ):
                            job["status"] = "running"
                            job["paused_from"] = None
                            job["message"] = (
                                "Verarbeitung gestartet..." if _claim_if_queued else "Verarbeitung wird fortgesetzt..."
                            )
                            should_save = True
                elif defer_pause:
                    resume_ev = None
                else:
                    resume_ev = ctrl.resume_event
                    ctrl.parked_in_checkpoint = True
                    parked_ctrl = ctrl
                    if is_current_run and job is not None:
                        if is_secondary:
                            if cur_st != "paused_secondary":
                                if not job.get("paused_from"):
                                    job["paused_from"] = (
                                        "waiting_secondary" if cur_st == "waiting_secondary" else "uploading_secondary"
                                    )
                                job["status"] = "paused_secondary"
                                job["message"] = "Upload auf sekundäres Speicherziel pausiert"
                                should_save = True
                        elif cur_st != "paused":
                            job["status"] = "paused"
                            if not job.get("paused_from"):
                                job["paused_from"] = "running"
                            job["message"] = "Pausiert"
                            should_save = True
        if should_save:
            save_jobs_to_disk()
        if resume_ev is None:
            return
        try:
            resume_ev.wait()
        finally:
            if parked_ctrl is not None:
                with _job_controls_lock:
                    parked_ctrl.parked_in_checkpoint = False


def is_confirmed_manifest_entry(entry):
    return isinstance(entry, dict) and not entry.get("provisional")


def _strip_provisional_manifest(manifest):
    if not isinstance(manifest, dict):
        return manifest
    return {
        k: copy.deepcopy(v)
        for k, v in manifest.items()
        if is_confirmed_manifest_entry(v)
    }


def prepare_outbox_manifest_entry(job_id, key, entry):
    """Atomically verifies job is not cancelled and records provisional Outbox manifest before moving."""
    resolved_id = resolve_job_id(job_id)
    if not resolved_id or not key or not isinstance(entry, dict):
        return
    bound = get_bound_job_control(resolved_id)
    should_save = False
    with active_jobs_lock:
        job = active_jobs.get(resolved_id)
        with _job_controls_lock:
            cur_ctrl = _job_controls.get(resolved_id)
            ctrl = bound if bound is not None else cur_ctrl
            is_current_run = bound is None or cur_ctrl is bound
            if (ctrl is not None and ctrl.cancel_event.is_set()) or (
                is_current_run and job is not None and job.get("status") in ("cancelling", "cancelled")
            ):
                raise JobCancelledError("Vom Benutzer abgebrochen")
            if is_current_run and job is not None and job.get("status") not in TERMINAL_JOB_STATUSES:
                mf = job.get("manifest")
                if not isinstance(mf, dict):
                    mf = {}
                    job["manifest"] = mf
                if not is_confirmed_manifest_entry(mf.get(key)):
                    prov = copy.deepcopy(entry)
                    prov["provisional"] = True
                    mf[key] = prov
                    should_save = True
    if should_save:
        save_jobs_to_disk()


def commit_job_manifest(job_id, manifest):
    """Persists confirmed Outbox manifest entries even if status transitioned to 'cancelling' mid-move."""
    resolved_id = resolve_job_id(job_id)
    if not resolved_id or manifest is None:
        return False
    bound = get_bound_job_control(resolved_id)
    should_save = False
    with active_jobs_lock:
        job = active_jobs.get(resolved_id)
        with _job_controls_lock:
            cur_ctrl = _job_controls.get(resolved_id)
            is_current_run = bound is None or cur_ctrl is bound
        if job is not None and is_current_run and job.get("status") not in TERMINAL_JOB_STATUSES:
            job["manifest"] = _strip_provisional_manifest(manifest)
            should_save = True
    if should_save:
        save_jobs_to_disk()
    return should_save


def _merge_retry_state_dict(target_dict, patch_dict):
    for key, val in patch_dict.items():
        if isinstance(val, dict) and isinstance(target_dict.get(key), dict):
            _merge_retry_state_dict(target_dict[key], val)
        else:
            target_dict[key] = copy.deepcopy(val)


def commit_job_retry_state(job_id, retry_state=None, params_patch=None):
    """Persists per-job step-retry progress metadata and/or params patches even while status is 'cancelling'."""
    resolved_id = resolve_job_id(job_id)
    has_retry_state = isinstance(retry_state, dict)
    has_params_patch = isinstance(params_patch, dict)
    if not resolved_id or (not has_retry_state and not has_params_patch):
        return False
    bound = get_bound_job_control(resolved_id)
    should_save = False
    with active_jobs_lock:
        job = active_jobs.get(resolved_id)
        with _job_controls_lock:
            cur_ctrl = _job_controls.get(resolved_id)
            is_current_run = bound is None or cur_ctrl is bound
        if job is not None and is_current_run and job.get("status") not in TERMINAL_JOB_STATUSES:
            if has_retry_state:
                cur_rs = job.get("retry_state")
                if not isinstance(cur_rs, dict):
                    cur_rs = {}
                    job["retry_state"] = cur_rs
                _merge_retry_state_dict(cur_rs, retry_state)
                should_save = True
            if has_params_patch:
                cur_params = job.get("params")
                if not isinstance(cur_params, dict):
                    cur_params = {}
                    job["params"] = cur_params
                cur_params.update(copy.deepcopy(params_patch))
                should_save = True
    if should_save:
        save_jobs_to_disk()
    return should_save


def _remove_job_from_queue_locked(job_id):
    """Removes matching job entries from job_queue while job_queue.mutex is held."""
    from gui.core.helpers import job_queue
    kept = []
    removed_count = 0
    for item in job_queue.queue:
        if isinstance(item, dict) and item.get("id") == job_id:
            removed_count += 1
        else:
            kept.append(item)
    if removed_count > 0:
        job_queue.queue.clear()
        job_queue.queue.extend(kept)
        job_queue.unfinished_tasks = max(0, job_queue.unfinished_tasks - removed_count)
        if job_queue.unfinished_tasks == 0:
            job_queue.all_tasks_done.notify_all()
    return removed_count


def _mark_open_pipeline_steps_cancelled_locked(job):
    pipeline = job.get("pipeline")
    if isinstance(pipeline, dict):
        for step in pipeline.values():
            if isinstance(step, dict) and step.get("status") in ("pending", "running"):
                step["status"] = "cancelled"
                step["message"] = "Abgebrochen"


def _is_cancelling_secondary_job(item) -> bool:
    return isinstance(item, dict) and item.get("status") == "cancelling" and bool(item.get("secondary_transfer"))


def _wake_secondary_worker_safe():
    try:
        from gui.workers.processor import ensure_secondary_worker_started, wake_secondary_worker
        ensure_secondary_worker_started()
        wake_secondary_worker()
    except Exception as exc:
        print(f"[Jobs] Worker für sekundäre Speicherziele konnte nicht geweckt werden: {exc}", file=sys.stderr)


def pause_job(job_id):
    from gui.core.helpers import job_queue
    with job_queue.mutex:
        with active_jobs_lock:
            job = active_jobs.get(job_id)
            if job is None:
                return False, 404, "Job nicht gefunden"
            status = job.get("status")
            if status not in ("queued", "running", "waiting_secondary", "uploading_secondary"):
                return False, 400, f"Job im Status '{status}' kann nicht pausiert werden"
            with _job_controls_lock:
                ctrl = _get_or_create_control_locked(job_id)
                if status == "queued":
                    removed_count = _remove_job_from_queue_locked(job_id)
                    if removed_count > 0:
                        job["status"] = "paused"
                        job["paused_from"] = "queued"
                        job["message"] = "Pausiert (wartend)"
                        new_status = "paused"
                    else:
                        ctrl.resume_event.clear()
                        job["status"] = "pausing"
                        job["paused_from"] = "running"
                        job["message"] = PAUSE_PENDING_MESSAGE
                        new_status = "pausing"
                elif status == "running":
                    ctrl.resume_event.clear()
                    job["status"] = "pausing"
                    job["paused_from"] = "running"
                    job["message"] = PAUSE_PENDING_MESSAGE
                    new_status = "pausing"
                elif status == "waiting_secondary":
                    job["status"] = "paused_secondary"
                    job["paused_from"] = "waiting_secondary"
                    job["force_immediate"] = False
                    job["message"] = "Upload auf sekundäres Speicherziel pausiert (wartend)"
                    new_status = "paused_secondary"
                else:  # uploading_secondary
                    ctrl.resume_event.clear()
                    job["status"] = "pausing_secondary"
                    job["paused_from"] = "uploading_secondary"
                    job["force_immediate"] = False
                    job["message"] = PAUSE_PENDING_MESSAGE
                    new_status = "pausing_secondary"
    save_jobs_to_disk()
    return True, 200, new_status


def resume_job(job_id):
    from gui.core.helpers import job_queue
    should_wake_sec = False
    with job_queue.mutex:
        with active_jobs_lock:
            job = active_jobs.get(job_id)
            if job is None:
                return False, 404, "Job nicht gefunden"
            status = job.get("status")
            if status not in ("paused", "pausing", "paused_secondary", "pausing_secondary"):
                return False, 400, f"Job im Status '{status}' kann nicht fortgesetzt werden"
            with _job_controls_lock:
                ctrl = _get_or_create_control_locked(job_id)
                paused_from = job.get("paused_from")
                ctrl.resume_event.set()
                if status in ("paused_secondary", "pausing_secondary"):
                    if status == "pausing_secondary" or ctrl.parked_in_checkpoint:
                        job["paused_from"] = None
                        job["status"] = "uploading_secondary"
                        job["message"] = "Upload auf sekundäres Speicherziel wird fortgesetzt..."
                        new_status = "uploading_secondary"
                    else:
                        job["paused_from"] = None
                        job["status"] = "waiting_secondary"
                        job["message"] = "Wartet auf Upload auf sekundäres Speicherziel..."
                        new_status = "waiting_secondary"
                        should_wake_sec = True
                elif paused_from == "queued":
                    job["status"] = "queued"
                    job["paused_from"] = None
                    job["message"] = "Wartet in der Warteschlange..."
                    already_in_q = any(
                        isinstance(it, dict) and it.get("id") == job_id
                        for it in job_queue.queue
                    )
                    if not already_in_q:
                        job_queue.queue.appendleft(copy.deepcopy(job))
                        job_queue.unfinished_tasks += 1
                        job_queue.not_empty.notify()
                    new_status = "queued"
                else:
                    job["paused_from"] = None
                    job["status"] = "running"
                    job["message"] = "Verarbeitung wird fortgesetzt..."
                    new_status = "running"
    save_jobs_to_disk()
    if should_wake_sec:
        _wake_secondary_worker_safe()
    return True, 200, new_status


def cancel_job(job_id):
    from gui.core.helpers import job_queue
    procs_snapshot = []
    with job_queue.mutex:
        with active_jobs_lock:
            job = active_jobs.get(job_id)
            if job is None:
                return False, 404, "Job nicht gefunden"
            status = job.get("status")
            if status in TERMINAL_JOB_STATUSES:
                return False, 400, f"Job ist bereits abgeschlossen ({status})"
            with _job_controls_lock:
                ctrl = _get_or_create_control_locked(job_id)
                if status == "cancelling":
                    ctrl.cancel_event.set()
                    ctrl.resume_event.set()
                    for ev in ctrl.wait_events:
                        ev.set()
                    procs_snapshot = list(ctrl.procs.values())
                    new_status = "cancelling"
                else:
                    removed_count = _remove_job_from_queue_locked(job_id)
                    is_waiting_only = (
                        (status == "queued" and removed_count > 0)
                        or (status == "paused" and job.get("paused_from") == "queued")
                        or status in ("waiting_secondary", "auth_required")
                        or (status == "paused_secondary" and not ctrl.parked_in_checkpoint and not ctrl.procs)
                    )
                    ctrl.cancel_event.set()
                    ctrl.resume_event.set()
                    for ev in ctrl.wait_events:
                        ev.set()
                    job.pop("force_immediate", None)
                    if is_waiting_only:
                        job["status"] = "cancelled"
                        job["paused_from"] = None
                        job["message"] = "Vom Benutzer abgebrochen"
                        _mark_open_pipeline_steps_cancelled_locked(job)
                        _job_controls.pop(job_id, None)
                        new_status = "cancelled"
                    else:
                        job["status"] = "cancelling"
                        job["paused_from"] = None
                        job["message"] = "Wird abgebrochen..."
                        procs_snapshot = list(ctrl.procs.values())
                        new_status = "cancelling"
    if procs_snapshot:
        _terminate_process_groups(procs_snapshot)
    save_jobs_to_disk()
    return True, 200, new_status


def is_eligible_for_secondary_only_retry(job, ref_pipeline=None) -> bool:
    """Return True if a job in ('error', 'cancelled', 'auth_required') can retry secondary transfers only."""
    if not isinstance(job, dict):
        return False
    if job.get("status") not in ("error", "cancelled", "auth_required"):
        return False
    sec = job.get("secondary_transfer")
    if not isinstance(sec, dict) or not sec:
        return False
    raw_units = sec.get("units")
    if not isinstance(raw_units, list) or not raw_units:
        return False
    active_units = [u for u in raw_units if isinstance(u, dict) and not u.get("superseded")]
    if not active_units:
        return False
    open_units = [u for u in active_units if u.get("status") not in ("done", "skipped")]
    if not open_units:
        return False
    for u in open_units:
        out_p = u.get("outbox_path")
        if not isinstance(out_p, str) or not out_p.strip() or not os.path.exists(out_p):
            return False

    sec_target_ids = set(sec.get("target_ids") or [])
    for u in active_units:
        if u.get("target_id"):
            sec_target_ids.add(u["target_id"])

    old_pipeline = job.get("pipeline") or {}
    check_keys = set(old_pipeline.keys()) | (set(ref_pipeline.keys()) if isinstance(ref_pipeline, dict) else set())
    for step_key in check_keys:
        if step_key in sec_target_ids:
            continue
        old_st = (old_pipeline.get(step_key) or {}).get("status")
        ref_st = ((ref_pipeline or {}).get(step_key) or {}).get("status")
        eff_st = old_st if old_st is not None else ref_st
        if eff_st not in ("done", "skipped"):
            return False
    return True


def retry_job(job_id, build_pipeline_fn):
    """
    Atomically validates retryable status, performs a Transfer-only secondary retry
    when eligible (open secondary_transfer + intact Outbox sources + done primary steps),
    or falls back to primary step-retry under job_queue.mutex -> active_jobs_lock -> _job_controls_lock.
    """
    from gui.core.helpers import job_queue

    snap = get_job(job_id)
    if not snap:
        return False, 404, "Job nicht gefunden"

    preview_params = copy.deepcopy(snap.get("params") or {})
    preview_type = preview_params.get("media_type") or snap.get("type")
    ref_pipeline = None
    non_retryable = (None, "", "unknown", "normalize", "youtube", "youtube_merge", "youtube_subscription_check")
    if preview_type not in non_retryable:
        preview_params.setdefault("media_type", preview_type)
        ref_pipeline = build_pipeline_fn(preview_params)

    preview_sec_eligible = is_eligible_for_secondary_only_retry(snap, ref_pipeline=ref_pipeline)
    woke_secondary = False

    with job_queue.mutex:
        with active_jobs_lock:
            job = active_jobs.get(job_id)
            if job is None:
                return False, 404, "Job nicht gefunden"

            cur_status = job.get("status")
            if cur_status not in TERMINAL_JOB_STATUSES and cur_status != "auth_required":
                return False, 400, "Job ist nicht fehlgeschlagen, abgebrochen oder beendet"

            job_params = copy.deepcopy(job.get("params") or {})
            effective_type = job_params.get("media_type") or job.get("type")
            if effective_type in non_retryable:
                return False, 400, "Dieser Aufgabentyp unterstützt keine Wiederholung."

            job_params.setdefault("media_type", effective_type)
            if ref_pipeline is None or job_params != preview_params:
                ref_pipeline = build_pipeline_fn(job_params)

            if preview_sec_eligible and is_eligible_for_secondary_only_retry(job, ref_pipeline=ref_pipeline):
                sec = job["secondary_transfer"]
                sec.pop("failed_targets", None)
                sec.pop("global_pause_pending", None)
                active_units = [u for u in sec.get("units", []) if isinstance(u, dict) and not u.get("superseded")]
                open_target_ids = set()
                done_count = 0
                for u in active_units:
                    if u.get("status") in ("done", "skipped"):
                        done_count += 1
                    else:
                        u["status"] = "pending"
                        u["error"] = None
                        if u.get("target_id"):
                            open_target_ids.add(u["target_id"])

                old_pipeline = job.get("pipeline") or {}
                new_pipeline = {}
                all_keys = list(dict.fromkeys(list(ref_pipeline.keys()) + list(old_pipeline.keys())))
                for step_key in all_keys:
                    old_step = old_pipeline.get(step_key) or {}
                    ref_val = ref_pipeline.get(step_key) or {}
                    if step_key in open_target_ids:
                        new_pipeline[step_key] = {"status": "pending", "progress": 0}
                    elif old_step.get("status") == "done":
                        new_pipeline[step_key] = {"status": "done", "progress": 100}
                    elif old_step.get("status") == "skipped" or ref_val.get("status") == "skipped":
                        new_pipeline[step_key] = {"status": "skipped", "progress": 0}
                    else:
                        new_pipeline[step_key] = {"status": "pending", "progress": 0}

                with _job_controls_lock:
                    _job_controls[job_id] = _JobControl()

                total_units = len(active_units)
                pct = int((done_count / total_units) * 100) if total_units > 0 else 0
                job["status"] = "waiting_secondary"
                job["progress"] = pct
                job["message"] = "Upload auf sekundäres Speicherziel erneut eingereiht..."
                job["pipeline"] = new_pipeline
                job["params"] = job_params
                job["paused_from"] = None
                job["force_immediate"] = (cur_status == "auth_required")
                _remove_job_from_queue_locked(job_id)
                result_status = "waiting_secondary"
                woke_secondary = True
            else:
                if cur_status == "auth_required":
                    if _job_has_missing_secondary_outbox_source(job):
                        return False, 400, "Quelle für sekundäres Speicherziel im Output-Ordner nicht mehr vorhanden"
                    return False, 400, "Upload auf sekundäres Speicherziel kann in diesem Zustand nicht wiederholt werden"
                old_pipeline = job.get("pipeline") or {}
                new_pipeline = {}
                for step_key, ref_val in ref_pipeline.items():
                    old_step = old_pipeline.get(step_key, {})
                    if old_step.get("status") == "done":
                        new_pipeline[step_key] = {"status": "done", "progress": 100}
                    elif old_step.get("status") == "skipped":
                        new_pipeline[step_key] = {"status": "skipped", "progress": 0}
                    elif ref_val.get("status") == "skipped":
                        new_pipeline[step_key] = {"status": "skipped", "progress": 0}
                    else:
                        new_pipeline[step_key] = {"status": "pending", "progress": 0}

                with _job_controls_lock:
                    _job_controls[job_id] = _JobControl()

                job.pop("secondary_transfer", None)
                job.pop("force_immediate", None)
                job["status"] = "queued"
                job["progress"] = 0
                job["message"] = "Wiederholung eingereiht..."
                job["pipeline"] = new_pipeline
                job["params"] = job_params
                job["paused_from"] = None
                if isinstance(job.get("manifest"), dict):
                    job["manifest"] = _strip_provisional_manifest(job["manifest"])

                _remove_job_from_queue_locked(job_id)
                job_queue.queue.append(copy.deepcopy(job))
                job_queue.unfinished_tasks += 1
                job_queue.not_empty.notify()
                result_status = "queued"

    save_jobs_to_disk()
    _last_saved_time[job_id] = time.time()
    _last_saved_progress[job_id] = 0
    if woke_secondary:
        _wake_secondary_worker_safe()
    return True, 200, result_status


def claim_or_skip_dequeued_job(task_id):
    """
    Atomically claims a job popped by job_queue_worker.
    Returns (claimed: bool, keep_control: bool).
    Raises JobCancelledError if job is already cancelling.
    """
    needs_pause_wait = False
    should_save = False
    run_ctx = getattr(_job_thread_local, "run_ctx", None)
    with active_jobs_lock:
        job = active_jobs.get(task_id)
        if job is None or job.get("status") in TERMINAL_JOB_STATUSES:
            if run_ctx is not None and run_ctx.task_id == task_id:
                run_ctx.ctrl = None
            return False, True
        status = job.get("status")
        if status == "paused" and job.get("paused_from") == "queued":
            if run_ctx is not None and run_ctx.task_id == task_id:
                run_ctx.ctrl = None
            return False, True
        with _job_controls_lock:
            ctrl = _get_or_create_control_locked(task_id)
            if run_ctx is not None and run_ctx.task_id == task_id:
                run_ctx.ctrl = ctrl
            if status == "cancelling" or ctrl.cancel_event.is_set():
                raise JobCancelledError("Vom Benutzer abgebrochen")
            if not ctrl.resume_event.is_set() or status in ("pausing", "paused"):
                needs_pause_wait = True
            else:
                job["status"] = "running"
                job["paused_from"] = None
                job["message"] = "Verarbeitung gestartet..."
                should_save = True
    if should_save:
        save_jobs_to_disk()
    if needs_pause_wait:
        wait_if_paused_or_cancelled(task_id, _claim_if_queued=True)
    return True, False


def finalize_cancelled_job(task_id, message="Vom Benutzer abgebrochen", expected_ctrl=_UNSET):
    exp_ctrl = get_bound_job_control(task_id) if expected_ctrl is _UNSET else expected_ctrl
    changed = False
    with active_jobs_lock:
        job = active_jobs.get(task_id)
        with _job_controls_lock:
            cur_ctrl = _job_controls.get(task_id)
            if exp_ctrl is not None and cur_ctrl is not exp_ctrl:
                return
            if job is not None and job.get("status") not in ("done", "cancelled"):
                job["status"] = "cancelled"
                job["paused_from"] = None
                job["message"] = message
                _mark_open_pipeline_steps_cancelled_locked(job)
                if exp_ctrl is None or cur_ctrl is exp_ctrl:
                    _job_controls.pop(task_id, None)
                changed = True
    if changed:
        save_jobs_to_disk()


def finalize_cancelling_job_if_needed(task_id, expected_ctrl=_UNSET):
    """End-of-run safety net so no job can ever remain stuck in 'cancelling'."""
    exp_ctrl = get_bound_job_control(task_id) if expected_ctrl is _UNSET else expected_ctrl
    changed = False
    with active_jobs_lock:
        job = active_jobs.get(task_id)
        with _job_controls_lock:
            cur_ctrl = _job_controls.get(task_id)
            if exp_ctrl is not None and cur_ctrl is not exp_ctrl:
                return
            ctrl = exp_ctrl if exp_ctrl is not None else cur_ctrl
            cancel_flag = bool(ctrl and ctrl.cancel_event.is_set())
            if job is not None and (
                job.get("status") == "cancelling"
                or (cancel_flag and job.get("status") not in TERMINAL_JOB_STATUSES)
            ):
                job["status"] = "cancelled"
                job["paused_from"] = None
                job["message"] = "Vom Benutzer abgebrochen"
                _mark_open_pipeline_steps_cancelled_locked(job)
                if exp_ctrl is None or cur_ctrl is exp_ctrl:
                    _job_controls.pop(task_id, None)
                changed = True
    if changed:
        save_jobs_to_disk()


def load_jobs_from_disk():
    """Initializes the memory state with jobs loaded from disk."""
    global active_jobs, _jobs_loaded
    file_path = get_jobs_state_file_path()
    disk_jobs = read_json_file(file_path, jobs_state_lock, {})
    with active_jobs_lock:
        active_jobs.clear()
        active_jobs.update(copy.deepcopy(disk_jobs))
        _jobs_loaded = True
    return disk_jobs


def save_jobs_to_disk():
    """Atomically writes the entire memory state of active jobs to disk."""
    global active_jobs
    file_path = get_jobs_state_file_path()
    with active_jobs_lock:
        data_to_write = copy.deepcopy(active_jobs)
    return write_json_file(file_path, jobs_state_lock, data_to_write)


def create_job(job_id, name, job_type, params, pipeline=None, status="queued"):
    """
    Creates a new job thread-safely in memory and persists it to disk immediately.
    """
    global active_jobs
    job = {
        "id": job_id,
        "name": name,
        "type": job_type,
        "status": status,
        "progress": 0,
        "message": "Wartet in der Warteschlange..." if status == "queued" else "Wird ausgeführt...",
        "timestamp": time.time(),
        "params": copy.deepcopy(params),
        "task_id": job_id
    }
    if pipeline:
        job["pipeline"] = copy.deepcopy(pipeline)

    with active_jobs_lock:
        active_jobs[job_id] = job
        with _job_controls_lock:
            if status in TERMINAL_JOB_STATUSES:
                _job_controls.pop(job_id, None)
            else:
                _job_controls[job_id] = _JobControl()

    # Persist immediately on creation
    save_jobs_to_disk()
    return job


def update_job(job_id, status=None, progress=None, message=None,
               pipeline_step=None, pipeline_status=None, pipeline_progress=None,
               pipeline_message=None, pipeline=None, manifest=None, params=None,
               secondary_transfer=None, force_immediate=_UNSET,
               paused_from=_UNSET, _allow_retry_reset=False, _allow_resume=False):
    """
    Updates a job's status, progress, or message.
    Updates the RAM state immediately. Throttles disk-writes for progress updates
    (maximum once per 1.5 seconds) to reduce disk I/O, but writes status changes immediately.
    """
    global active_jobs
    bound = get_bound_job_control(job_id)
    with active_jobs_lock:
        if job_id not in active_jobs:
            return False

        job = active_jobs[job_id]
        cur_status = job.get("status")

        with _job_controls_lock:
            cur_ctrl = _job_controls.get(job_id)
            if bound is not None and not _allow_retry_reset and cur_ctrl is not bound:
                return True
            if _allow_retry_reset and status not in TERMINAL_JOB_STATUSES:
                if cur_ctrl is None:
                    _job_controls[job_id] = _JobControl()
            ctrl_for_resume = bound if bound is not None else cur_ctrl
            allow_resume_now = bool(
                _allow_resume and (ctrl_for_resume is None or ctrl_for_resume.resume_event.is_set())
            )

        # Strict terminal-state guard: never reactivate without explicit _allow_retry_reset=True
        if cur_status in TERMINAL_JOB_STATUSES and not _allow_retry_reset:
            return True

        # While cancelling, ignore all lagging updates except final transition to cancelled
        if cur_status == "cancelling" and status != "cancelled":
            return True

        # Protect pausing/paused against ordinary worker status="running" updates
        if cur_status in ("pausing", "paused") and not allow_resume_now:
            if status in ("running", "queued"):
                status = None
            if status is None:
                if cur_status == "pausing":
                    if message is not None and not message.startswith("Pausiert nach aktuellem Schritt"):
                        message = f"{PAUSE_PENDING_MESSAGE} ({message})"
                elif cur_status == "paused":
                    message = None

        # Protect pausing_secondary/paused_secondary/auth_required against lagging transfer ticks
        if cur_status in ("pausing_secondary", "paused_secondary", "auth_required") and not allow_resume_now:
            if status in ("running", "queued", "uploading_secondary"):
                status = None
            if status is None:
                if cur_status == "pausing_secondary":
                    if message is not None and not message.startswith("Pausiert nach aktuellem Schritt"):
                        message = f"{PAUSE_PENDING_MESSAGE} ({message})"
                elif cur_status in ("paused_secondary", "auth_required"):
                    message = None
                    progress = None
                    pipeline_progress = None
                    pipeline_message = None
                    if pipeline_status == "running":
                        pipeline_status = None

        status_changed = False
        if status is not None and job.get("status") != status:
            job["status"] = status
            status_changed = True
            if status in TERMINAL_JOB_STATUSES:
                with _job_controls_lock:
                    if bound is None or _job_controls.get(job_id) is bound:
                        _job_controls.pop(job_id, None)

        if paused_from is not _UNSET and job.get("paused_from") != paused_from:
            job["paused_from"] = paused_from
            status_changed = True

        if force_immediate is not _UNSET and job.get("force_immediate") != force_immediate:
            job["force_immediate"] = bool(force_immediate)
            status_changed = True

        if progress is not None:
            job["progress"] = progress

        if message is not None:
            job["message"] = message

        if params is not None:
            job["params"] = copy.deepcopy(params)
            status_changed = True

        if manifest is not None:
            job["manifest"] = copy.deepcopy(manifest)
            status_changed = True

        if secondary_transfer is not None:
            job["secondary_transfer"] = copy.deepcopy(secondary_transfer)
            status_changed = True

        if pipeline is not None:
            job["pipeline"] = copy.deepcopy(pipeline)
            status_changed = True

        # Update pipeline step values if provided
        if "pipeline" in job and pipeline_step is not None:
            step = job["pipeline"].get(pipeline_step)
            if step:
                if pipeline_status is not None:
                    if step.get("status") != pipeline_status:
                        step["status"] = pipeline_status
                        status_changed = True
                if pipeline_progress is not None:
                    step["progress"] = pipeline_progress
                if pipeline_message is not None:
                    step["message"] = pipeline_message

    # Determine whether we should write to disk immediately or throttle
    should_write = status_changed

    if not should_write and progress is not None:
        # Edge cases: 0% and 100% must always be written immediately
        if progress == 0 or progress == 100:
            should_write = True
        else:
            now = time.time()
            last_time = _last_saved_time.get(job_id, 0)
            last_progress = _last_saved_progress.get(job_id, -1)
            # Write if 1.5 seconds passed or progress leaped by 5%+
            if now - last_time >= 1.5 or abs(progress - last_progress) >= 5:
                should_write = True

    if should_write:
        save_jobs_to_disk()
        _last_saved_time[job_id] = time.time()
        if progress is not None:
            _last_saved_progress[job_id] = progress

    return True


def get_job(job_id):
    """Returns a copy of a job by ID from memory, fallback to disk."""
    global active_jobs
    with active_jobs_lock:
        if job_id in active_jobs:
            return copy.deepcopy(active_jobs[job_id])

    # Fallback to disk if cache missing
    file_path = get_jobs_state_file_path()
    disk_jobs = read_json_file(file_path, jobs_state_lock, {})
    job = disk_jobs.get(job_id)
    if job:
        with active_jobs_lock:
            active_jobs[job_id] = copy.deepcopy(job)
        return copy.deepcopy(job)
    return None


def get_all_jobs():
    """Returns a list of all jobs, sorted by timestamp."""
    global active_jobs, _jobs_loaded

    # 1. Fast-Path check
    with active_jobs_lock:
        needs_loading = not _jobs_loaded

    if needs_loading:
        # 2. Lock to prevent concurrent load operations
        with _load_jobs_lock:
            # Double-check under active_jobs_lock
            with active_jobs_lock:
                still_needs_loading = not _jobs_loaded
            if still_needs_loading:
                load_jobs_from_disk()

    # 3. Safely copy and sort
    with active_jobs_lock:
        jobs_list = list(active_jobs.values())

    jobs_copy = copy.deepcopy(jobs_list)
    jobs_copy.sort(key=lambda x: x.get("timestamp", 0))
    return jobs_copy


def extract_group_job_renamed_root_files(params, retry_state) -> list[str]:
    """
    Extracts authoritative inbox-root filenames produced by a files[] group job
    from retry_state['tv_renamed']. Returns [] for non-files[] folder jobs so
    in-folder TV renames never leak onto inbox_root.
    """
    if not isinstance(params, dict):
        return []
    files_list = params.get("files")
    if not isinstance(files_list, (list, tuple, set)) or len(files_list) < 1:
        return []
    if not isinstance(retry_state, dict):
        return []
    tv_renamed = retry_state.get("tv_renamed")
    if not isinstance(tv_renamed, dict) or not tv_renamed:
        return []

    is_convert = bool(params.get("convert"))
    result: list[str] = []
    seen_lower: set[str] = set()

    def _add_name(candidate: str):
        key = candidate.lower()
        if key not in seen_lower:
            seen_lower.add(key)
            result.append(candidate)

    for new_val in tv_renamed.values():
        if not isinstance(new_val, str):
            continue
        clean_new = new_val.strip()
        if not clean_new or clean_new in (".", "..") or "/" in clean_new or "\\" in clean_new:
            continue
        _add_name(clean_new)
        if is_convert:
            stem, ext = os.path.splitext(clean_new)
            if stem and ext.lower() != ".mkv":
                _add_name(f"{stem}.mkv")

    return result


def get_claimed_group_source_top_folders_lower() -> set[str]:
    """
    Read-only snapshot helper returning lowercased top-level source folder names
    for files[] group jobs:
      1) Active jobs (ACTIVE_JOB_STATUSES, including queued items in job_queue)
         via subfolder paths in params['files'].
      2) Failed/cancelled jobs in active_jobs ('error', 'cancelled') via
         subfolder old_key entries in retry_state['tv_renamed'] where old_key != new_val.
    Strictly preserves the lock hierarchy: job_queue.mutex -> active_jobs_lock
    with zero disk I/O under locks.
    """
    from gui.core.helpers import job_queue

    folders: set[str] = set()

    def _extract_top_folder_lower(raw_path):
        if not isinstance(raw_path, str) or not raw_path.strip():
            return None
        norm = os.path.normpath(raw_path.strip()).replace("\\", "/").strip("/")
        parts = [p for p in norm.split("/") if p and p not in (".", "..")]
        if len(parts) >= 2:
            return parts[0].lower()
        return None

    def _collect_from_job(item, fallback_id="", default_status=None, seen_ids=None):
        if not isinstance(item, dict):
            return
        eff_id = str(item.get("id") or item.get("task_id") or fallback_id)
        if seen_ids is not None:
            if eff_id and eff_id in seen_ids:
                return
            if eff_id:
                seen_ids.add(eff_id)
        params = item.get("params")
        if not isinstance(params, dict):
            return
        files_list = params.get("files")
        if not isinstance(files_list, (list, tuple, set)):
            return
        status = item.get("status", default_status)
        if status in ACTIVE_JOB_STATUSES and not _is_cancelling_secondary_job(item):
            for f_entry in files_list:
                top = _extract_top_folder_lower(f_entry)
                if top:
                    folders.add(top)
        elif status in ("error", "cancelled"):
            retry_state = item.get("retry_state")
            tv_renamed = retry_state.get("tv_renamed") if isinstance(retry_state, dict) else None
            if isinstance(tv_renamed, dict):
                for old_key, new_val in tv_renamed.items():
                    if (
                        isinstance(old_key, str)
                        and isinstance(new_val, str)
                        and old_key.strip() != new_val.strip()
                    ):
                        top = _extract_top_folder_lower(old_key)
                        if top:
                            folders.add(top)

    # active_jobs is the authoritative mutable job state (e.g. cancelled/paused
    # transitions); job_queue.queue may still hold an older queued copy of the
    # same job ID, so active_jobs is scanned first (matching _snapshot_jobs_for_claims).
    seen_ids: set[str] = set()
    with job_queue.mutex:
        with active_jobs_lock:
            for j_id, job in active_jobs.items():
                _collect_from_job(job, fallback_id=str(j_id), seen_ids=seen_ids)
            for q_item in job_queue.queue:
                _collect_from_job(q_item, default_status="queued", seen_ids=seen_ids)

    return folders


def _collect_claimed_inbox_top_folders_locked(exclude_job_id=None) -> set[str]:
    """
    Internal helper: collects all top-level inbox folder names and root file names
    claimed by any active job (status in ACTIVE_JOB_STATUSES) except exclude_job_id.
    Caller MUST hold job_queue.mutex and active_jobs_lock.
    """
    from gui.core.helpers import job_queue

    claimed: set[str] = set()
    exclude_id = str(exclude_job_id).strip() if exclude_job_id else None

    def _collect_from_params(params):
        if not isinstance(params, dict):
            return
        proj = params.get("project_name")
        if isinstance(proj, str) and proj.strip():
            raw_proj = proj.strip()
            if raw_proj != "__inbox_recursive__":
                if os.path.isabs(raw_proj):
                    base = os.path.basename(raw_proj.rstrip("/\\"))
                    if base and base not in (".", ".."):
                        claimed.add(base)
                else:
                    norm_proj = os.path.normpath(raw_proj).replace("\\", "/").strip("/")
                    parts = [p for p in norm_proj.split("/") if p and p not in (".", "..")]
                    if parts:
                        claimed.add(parts[0])

        files_list = params.get("files")
        if isinstance(files_list, (list, tuple, set)):
            for f_entry in files_list:
                if isinstance(f_entry, str) and f_entry.strip():
                    norm_f = os.path.normpath(f_entry.strip()).replace("\\", "/").strip("/")
                    parts = [p for p in norm_f.split("/") if p and p not in (".", "..")]
                    if parts:
                        claimed.add(parts[0])

    seen_ids = set()
    for j_id, job in active_jobs.items():
        if not isinstance(job, dict):
            continue
        eff_id = str(job.get("id") or job.get("task_id") or j_id)
        seen_ids.add(eff_id)
        if exclude_id and eff_id == exclude_id:
            continue
        if job.get("status") not in ACTIVE_JOB_STATUSES or _is_cancelling_secondary_job(job):
            continue
        _collect_from_params(job.get("params"))
        for rf in extract_group_job_renamed_root_files(job.get("params"), job.get("retry_state")):
            claimed.add(rf)

    for q_item in job_queue.queue:
        if not isinstance(q_item, dict):
            continue
        eff_id = str(q_item.get("id") or q_item.get("task_id") or "")
        if eff_id and eff_id in seen_ids:
            continue
        if exclude_id and eff_id == exclude_id:
            continue
        if q_item.get("status", "queued") not in ACTIVE_JOB_STATUSES:
            continue
        _collect_from_params(q_item.get("params"))
        for rf in extract_group_job_renamed_root_files(q_item.get("params"), q_item.get("retry_state")):
            claimed.add(rf)

    return claimed


def _is_job_stopped_or_paused_locked(task_id, bound_ctrl=None) -> bool:
    """
    Internal helper: returns True if task_id is in a non-runnable state
    ('error', 'cancelled', 'cancelling', 'paused', 'pausing') or its cancel/pause
    control events indicate cancellation/pause.
    Caller MUST hold active_jobs_lock and _job_controls_lock.
    """
    if not task_id:
        return False
    job = active_jobs.get(task_id)
    status = job.get("status") if isinstance(job, dict) else None
    if status in ("error", "cancelled", "cancelling", "paused", "pausing"):
        return True
    cur_ctrl = _job_controls.get(task_id)
    for ctrl in (bound_ctrl, cur_ctrl):
        if ctrl is not None:
            if ctrl.cancel_event.is_set() or not ctrl.resume_event.is_set():
                return True
    return False


def get_claimed_inbox_top_folders(exclude_job_id=None) -> set[str]:
    """
    Collects all top-level inbox folder names and root file names claimed by any
    active job (status in ACTIVE_JOB_STATUSES) except exclude_job_id.
    Strictly preserves the lock hierarchy: job_queue.mutex -> active_jobs_lock.
    """
    from gui.core.helpers import job_queue

    with job_queue.mutex:
        with active_jobs_lock:
            return _collect_claimed_inbox_top_folders_locked(exclude_job_id=exclude_job_id)


def _snapshot_jobs_for_claims(statuses=ACTIVE_JOB_STATUSES, exclude_job_id=None, include_queue=True) -> list:
    """Snapshots jobs matching statuses under queue/job locks with zero disk I/O or settings reads."""
    from gui.core.helpers import job_queue

    status_set = set(statuses)
    exclude_id = str(exclude_job_id).strip() if exclude_job_id else None
    snapshots, seen_ids = [], set()

    def _capture(item, fallback_id="", default_status=None):
        if not isinstance(item, dict):
            return
        eff_id = str(item.get("id") or item.get("task_id") or fallback_id)
        if eff_id and eff_id in seen_ids:
            return
        if eff_id:
            seen_ids.add(eff_id)
        if exclude_id and eff_id == exclude_id:
            return
        st = item.get("status", default_status)
        if st not in status_set:
            return
        params = copy.deepcopy(item.get("params")) if isinstance(item.get("params"), dict) else {}
        manifest = copy.deepcopy(item.get("manifest")) if isinstance(item.get("manifest"), dict) else {}
        retry_state = copy.deepcopy(item.get("retry_state")) if isinstance(item.get("retry_state"), dict) else {}
        sec_tr = copy.deepcopy(item.get("secondary_transfer")) if isinstance(item.get("secondary_transfer"), dict) else {}
        snapshots.append((eff_id, st, item.get("type") or "", params, manifest, retry_state, sec_tr))

    with job_queue.mutex:
        with active_jobs_lock:
            for j_id, job in active_jobs.items():
                _capture(job, fallback_id=str(j_id))
            if include_queue:
                for q_item in job_queue.queue:
                    _capture(q_item, default_status="queued")
    return snapshots


def _compute_cleanup_scopes_from_snapshots(snapshots, inbox_dir, outbox_dir, settings=None) -> dict:
    """Computes inbox/outbox cleanup claim scopes outside queue/job locks."""
    import re
    from gui.core.helpers import get_category_media_type, is_season_folder_name, normalize_series_name, sanitize_filename
    from gui.core.utils import clean_show_name, load_settings

    settings = settings if settings is not None else (load_settings() or {})
    inbox_real = os.path.realpath(inbox_dir) if inbox_dir else ""
    outbox_real = os.path.realpath(outbox_dir) if outbox_dir else ""
    nas_root = settings.get("nas_root", "") or ""
    nas_root_real = os.path.realpath(nas_root) if nas_root else ""

    inbox_lock_all, outbox_lock_all = False, False
    inbox_top_lower: set[str] = set()
    outbox_prefixes_lower: set[str] = set()
    claimed_series_norm: set[str] = set()

    def _rel_under(raw_path: str, base_real: str):
        if not raw_path or not base_real:
            return None
        try:
            cand = os.path.realpath(raw_path)
            if os.path.commonpath([cand, base_real]) != base_real:
                return None
            return "" if cand == base_real else os.path.relpath(cand, base_real).replace("\\", "/").strip("/")
        except (ValueError, OSError):
            return None

    def _add_outbox(rel_posix: str, with_series_root: bool = False, allow_lock_all: bool = True):
        nonlocal outbox_lock_all
        if rel_posix == "":
            if allow_lock_all:
                outbox_lock_all = True
            return
        norm = (rel_posix or "").strip("/")
        if not norm:
            return
        outbox_prefixes_lower.add(norm.lower())
        if with_series_root:
            segs = [s for s in norm.split("/") if s and s not in (".", "..")]
            for idx, seg in enumerate(segs):
                if is_season_folder_name(seg) and idx >= 1:
                    outbox_prefixes_lower.add("/".join(segs[:idx]).lower())
                    norm_show = normalize_series_name(segs[idx - 1])
                    if norm_show:
                        claimed_series_norm.add(norm_show)
                    break

    def _claim_path_token(raw_val: str, *, claim_inbox: bool = True, allow_outbox_lock_all: bool = True):
        nonlocal inbox_lock_all
        if not isinstance(raw_val, str) or not raw_val.strip():
            return
        val = raw_val.strip()
        if val == "__inbox_recursive__":
            if claim_inbox:
                inbox_lock_all = True
        elif os.path.isabs(val):
            if claim_inbox:
                rel_in = _rel_under(val, inbox_real)
                if rel_in == "":
                    inbox_lock_all = True
                elif rel_in:
                    inbox_top_lower.add(rel_in.split("/")[0].lower())
            rel_out = _rel_under(val, outbox_real)
            if rel_out is not None:
                _add_outbox(rel_out, allow_lock_all=allow_outbox_lock_all)
        elif claim_inbox:
            parts = [p for p in os.path.normpath(val).replace("\\", "/").strip("/").split("/") if p and p not in (".", "..")]
            if parts:
                inbox_top_lower.add(parts[0].lower())

    movie_subs, series_subs = {"Filme", "Dokus"}, {"Serien", "Doku-Serien", "Anime"}
    for cat in settings.get("sync_categories", []) or []:
        sub = (cat.get("nas_sub") or "").replace("\\", "/").strip("/") if isinstance(cat, dict) else ""
        if sub:
            (series_subs if get_category_media_type(cat) == "series" else movie_subs).add(sub)

    def _dest_sub(dest_val):
        if not isinstance(dest_val, str) or not dest_val.strip():
            return None
        raw = dest_val.strip()
        if nas_root and raw.startswith(nas_root):
            return raw[len(nas_root):].replace("\\", "/").strip("/") or None
        if nas_root_real and os.path.isabs(raw):
            return _rel_under(raw, nas_root_real) or None
        return (raw.replace("\\", "/").strip("/") if not os.path.isabs(raw) else os.path.basename(raw.rstrip("/\\"))) or None

    for snap in snapshots:
        sec_tr = {}
        if len(snap) >= 7:
            _jid, _st, _jt, params, manifest, retry_state, sec_tr = snap[:7]
        elif len(snap) >= 6:
            _jid, _st, _jt, params, manifest, retry_state = snap[:6]
        else:
            _jid, _st, _jt, params, manifest = snap[:5]
            retry_state = {}

        is_secondary_only = _st in SECONDARY_JOB_STATUSES or (_st == "cancelling" and bool(sec_tr))
        claim_inbox = not is_secondary_only
        allow_outbox_lock_all = not is_secondary_only

        _claim_path_token(params.get("project_name"), claim_inbox=claim_inbox, allow_outbox_lock_all=allow_outbox_lock_all)
        if claim_inbox:
            if isinstance(params.get("files"), (list, tuple, set)):
                for entry in params["files"]:
                    _claim_path_token(entry, claim_inbox=True, allow_outbox_lock_all=allow_outbox_lock_all)
            for rf in extract_group_job_renamed_root_files(params, retry_state):
                _claim_path_token(rf, claim_inbox=True, allow_outbox_lock_all=allow_outbox_lock_all)

        if isinstance(sec_tr, dict) and sec_tr:
            is_tv_sec = str(sec_tr.get("media_type") or "").lower() in ("tv", "series")
            for rel_root in sec_tr.get("outbox_roots") or []:
                if isinstance(rel_root, str) and rel_root.strip():
                    _add_outbox(rel_root.strip(), with_series_root=is_tv_sec, allow_lock_all=False)
            for u in sec_tr.get("units") or []:
                if not isinstance(u, dict) or u.get("superseded") or u.get("status") in ("done", "skipped"):
                    continue
                u_path = u.get("outbox_path")
                if isinstance(u_path, str) and u_path.strip():
                    rel_out = _rel_under(u_path.strip(), outbox_real)
                    if rel_out:
                        _add_outbox(
                            rel_out,
                            with_series_root=u.get("kind") in ("series_root_meta", "series_episode_dir"),
                            allow_lock_all=False,
                        )

        if isinstance(manifest, dict):
            for entry in manifest.values():
                if not isinstance(entry, dict):
                    continue
                for key, is_series in (("dest_movie_dir_outbox", False), ("dest_dir_outbox", True), ("dest_show_dir_outbox", True)):
                    m_path = entry.get(key)
                    if isinstance(m_path, str) and m_path.strip():
                        rel_out = _rel_under(m_path.strip(), outbox_real)
                        if rel_out is not None:
                            _add_outbox(rel_out, with_series_root=is_series, allow_lock_all=allow_outbox_lock_all)

        extra_sub = _dest_sub(params.get("destination"))
        raw_movie = params.get("movie_name")
        if isinstance(raw_movie, str) and raw_movie.strip():
            base = re.sub(r"\s*\((?:Freie )?Mediathek.*?\)", "", raw_movie).strip()
            variants = {sanitize_filename(base)} if base else set()
            movie_ov = (params.get("nfo_overrides") or {}).get("movie") if isinstance(params.get("nfo_overrides"), dict) else None
            year_str = str(movie_ov.get("year")).strip() if isinstance(movie_ov, dict) and movie_ov.get("year") else ""
            if year_str.isdigit() and len(year_str) == 4 and base:
                base_without_year = re.sub(r"\s*\(\d{4}\)$", "", base).strip()
                variants.add(sanitize_filename(f"{base_without_year} ({year_str})"))
            for var in variants:
                for sub in (movie_subs | ({extra_sub} if extra_sub else set())):
                    if var:
                        _add_outbox(f"{sub}/{var}", allow_lock_all=False)

        show_names = [params[k].strip() for k in ("nas_show_folder", "show_name") if isinstance(params.get(k), str) and params[k].strip()]
        if show_names:
            subs = series_subs | ({extra_sub} if extra_sub else set())
            for raw_show in show_names:
                norm_s = normalize_series_name(raw_show)
                if norm_s:
                    claimed_series_norm.add(norm_s)
                for var in {sanitize_filename(clean_show_name(raw_show)), sanitize_filename(raw_show)}:
                    for sub in subs:
                        if var:
                            _add_outbox(f"{sub}/{var}", allow_lock_all=False)

    return {
        "inbox_lock_all": inbox_lock_all,
        "inbox_top_names_lower": inbox_top_lower,
        "outbox_lock_all": outbox_lock_all,
        "outbox_rel_prefixes_lower": outbox_prefixes_lower,
        "claimed_series_norm_names": claimed_series_norm,
    }


def get_claimed_cleanup_scopes(inbox_dir: str, outbox_dir: str, settings: dict | None = None, exclude_job_id=None) -> dict:
    """Returns inbox/outbox cleanup scopes claimed by active primary & secondary jobs (no I/O under queue locks)."""
    return _compute_cleanup_scopes_from_snapshots(
        _snapshot_jobs_for_claims(OUTBOX_CLAIMED_JOB_STATUSES, exclude_job_id=exclude_job_id, include_queue=True),
        inbox_dir, outbox_dir, settings=settings,
    )


def get_failed_cleanup_scopes(inbox_dir: str, outbox_dir: str, settings: dict | None = None) -> dict:
    """Returns outbox/inbox scopes referenced by jobs currently in status 'error' in active_jobs."""
    return _compute_cleanup_scopes_from_snapshots(
        _snapshot_jobs_for_claims(("error",), include_queue=False),
        inbox_dir, outbox_dir, settings=settings,
    )


def run_quarantine_if_unclaimed_and_active(task_id, top_folder, quarantine_fn):
    """
    Atomically verifies that task_id is neither cancelled/paused/errored nor is
    top_folder claimed by another active job, and executes quarantine_fn() while
    holding job_queue.mutex -> active_jobs_lock -> _job_controls_lock.
    Returns ('trashed' | 'claimed' | 'stopped', result_or_None).
    """
    from gui.core.helpers import job_queue

    eff_id = resolve_job_id(task_id)
    bound = get_bound_job_control(eff_id) if eff_id else None
    folder_key = top_folder.lower() if isinstance(top_folder, str) else ""

    with job_queue.mutex:
        with active_jobs_lock:
            with _job_controls_lock:
                if _is_job_stopped_or_paused_locked(eff_id, bound_ctrl=bound):
                    return "stopped", None
                claimed_now = _collect_claimed_inbox_top_folders_locked(exclude_job_id=eff_id)
                claimed_lower = {c.lower() for c in claimed_now if isinstance(c, str)}
                if folder_key and folder_key in claimed_lower:
                    return "claimed", None
                res = quarantine_fn()
                return "trashed", res


def clear_finished_jobs():
    """Removes only terminal jobs ('done', 'error', 'cancelled'); leaves active/queued jobs intact."""
    global active_jobs
    with active_jobs_lock:
        with _job_controls_lock:
            active_ids = list(active_jobs.keys())
            for j_id in active_ids:
                job = active_jobs[j_id]
                if job.get("status") in TERMINAL_JOB_STATUSES:
                    active_jobs.pop(j_id, None)
                    _last_saved_time.pop(j_id, None)
                    _last_saved_progress.pop(j_id, None)
                    _job_controls.pop(j_id, None)

    return save_jobs_to_disk()


def _job_has_missing_secondary_outbox_source(job: dict, outbox_dir: str = "") -> bool:
    """Return True if any still-open secondary unit/root of job points to a missing Outbox path."""
    sec = job.get("secondary_transfer")
    checked_paths: list[str] = []
    if isinstance(sec, dict) and sec:
        units = sec.get("units")
        if isinstance(units, list) and units:
            for u in units:
                if not isinstance(u, dict) or u.get("superseded") or u.get("status") in ("done", "skipped"):
                    continue
                p = u.get("outbox_path")
                checked_paths.append(p.strip() if isinstance(p, str) else "")
        else:
            for p in sec.get("outbox_abs_roots") or []:
                checked_paths.append(p.strip() if isinstance(p, str) else "")
            if not checked_paths and outbox_dir:
                for rel_r in sec.get("outbox_roots") or []:
                    if isinstance(rel_r, str) and rel_r.strip():
                        checked_paths.append(os.path.join(outbox_dir, *rel_r.strip("/").split("/")))
    elif isinstance(job.get("manifest"), dict) and job["manifest"]:
        for entry in job["manifest"].values():
            if not isinstance(entry, dict):
                continue
            for k in ("dest_movie_dir_outbox", "dest_dir_outbox", "dest_show_dir_outbox"):
                if isinstance(entry.get(k), str) and entry[k].strip():
                    checked_paths.append(entry[k].strip())
    if not checked_paths:
        return False
    return any(not p or not os.path.exists(p) for p in checked_paths)


def recover_interrupted_jobs():
    """
    Invoked during startup. Checks jobs_state.json on disk.
    Any jobs in ACTIVE_JOB_STATUSES ('running', 'queued', 'pausing', 'paused', 'cancelling')
    are set to 'error' while 'done' and 'cancelled' remain untouched.
    Secondary jobs preserve parked statuses ('waiting_secondary', 'paused_secondary', 'auth_required')
    and roll back interrupted 'uploading_secondary'/'pausing_secondary' jobs safely when Outbox sources exist.
    """
    from gui.core.persistence import get_local_now, is_within_secondary_window, load_settings

    file_path = get_jobs_state_file_path()
    try:
        settings = load_settings() or {}
    except Exception:
        settings = {}
    outbox_dir = settings.get("outbox_dir") or ""
    sec_mode = settings.get("secondary_upload_mode", "immediate")
    w_start = settings.get("secondary_upload_window_start", "01:00")
    w_end = settings.get("secondary_upload_window_end", "07:00")
    try:
        outside_window_now = sec_mode == "window" and not is_within_secondary_window(get_local_now(), w_start, w_end)
    except Exception:
        outside_window_now = False

    def mutate(disk_jobs):
        recovered = False
        for job_id, job in disk_jobs.items():
            if not isinstance(job, dict):
                continue
            st = job.get("status")
            if st in ACTIVE_JOB_STATUSES:
                job["status"] = "error"
                job["paused_from"] = None
                job["message"] = "Prozess durch unerwarteten App-Neustart abgebrochen."
                if isinstance(job.get("manifest"), dict):
                    job["manifest"] = _strip_provisional_manifest(job["manifest"])
                if "pipeline" in job and isinstance(job["pipeline"], dict):
                    for step in job["pipeline"].values():
                        if isinstance(step, dict) and step.get("status") in ("running", "pending"):
                            step["status"] = "error"
                            step["message"] = "Abgebrochen"
                recovered = True
                print(f"[Jobs] Recovered interrupted job {job_id} -> error", file=sys.stderr)
            elif st in SECONDARY_JOB_STATUSES:
                if _job_has_missing_secondary_outbox_source(job, outbox_dir=outbox_dir):
                    job["status"] = "error"
                    job["paused_from"] = None
                    job["force_immediate"] = False
                    job["message"] = "Quelle für sekundäres Speicherziel im Output-Ordner nicht mehr vorhanden"
                    if isinstance(job.get("pipeline"), dict):
                        for step in job["pipeline"].values():
                            if isinstance(step, dict) and step.get("status") in ("running", "pending"):
                                step["status"] = "error"
                                step["message"] = "Quelle im Output-Ordner fehlt"
                    recovered = True
                    print(f"[Jobs] Secondary job {job_id} missing outbox source -> error", file=sys.stderr)
                elif st in ("uploading_secondary", "pausing_secondary"):
                    was_pausing = st == "pausing_secondary" or bool(job.get("paused_from"))
                    sec = job.get("secondary_transfer")
                    if isinstance(sec, dict):
                        for u in sec.get("units") or []:
                            if isinstance(u, dict) and u.get("status") == "running":
                                u["status"] = "pending"
                    if isinstance(job.get("pipeline"), dict):
                        for step in job["pipeline"].values():
                            if isinstance(step, dict) and step.get("status") == "running":
                                step["status"] = "pending"
                                step["message"] = "Wartet auf Fortsetzung"
                    if was_pausing:
                        job["status"] = "paused_secondary"
                        job["paused_from"] = "waiting_secondary"
                        job["force_immediate"] = False
                        job["message"] = "Upload auf sekundäres Speicherziel pausiert (nach Neustart)"
                    else:
                        job["status"] = "waiting_secondary"
                        job["paused_from"] = None
                        if outside_window_now:
                            if isinstance(sec, dict):
                                sec["missed_window_note"] = True
                            job["message"] = (
                                f"Zeitfenster verpasst/beendet — wartet auf nächstes Fenster ({w_start}–{w_end} Uhr)"
                            )
                        else:
                            job["message"] = "Wartet auf Fortsetzung nach Neustart"
                    recovered = True
                    print(f"[Jobs] Recovered secondary job {job_id} -> {job['status']}", file=sys.stderr)
                elif st == "waiting_secondary" and outside_window_now:
                    sec = job.get("secondary_transfer")
                    if isinstance(sec, dict) and not sec.get("missed_window_note"):
                        sec["missed_window_note"] = True
                        job["message"] = (
                            f"Zeitfenster verpasst — wartet auf nächstes Fenster ({w_start}–{w_end} Uhr)"
                        )
                        recovered = True
        return recovered

    # We use update_json_file to run the mutation transactionally
    update_json_file(file_path, jobs_state_lock, mutate, {})

    # Reload into memory after recovery
    load_jobs_from_disk()


def clean_orphaned_temp_files():
    """
    Finds temporary files with suffix .mwtmp or .mwtmp.mkv in inbox and outbox
    that are older than 12 hours, and moves them to the quarantine folder.
    """
    from gui.core.persistence import load_settings, get_data_dir_path
    settings = load_settings()
    data_dir = get_data_dir_path()
    quarantine_dir = os.path.join(data_dir, "quarantine")
    os.makedirs(quarantine_dir, exist_ok=True)

    inbox = settings.get("inbox_dir")
    outbox = settings.get("outbox_dir")

    now = time.time()
    max_age_seconds = 12 * 3600

    moved_count = 0
    for folder in [inbox, outbox]:
        if not folder or not os.path.exists(folder):
            continue
        for root, _, files in os.walk(folder):
            for f in files:
                if f.endswith(".mwtmp") or f.endswith(".mwtmp.mkv") or ".mwtmp." in f:
                    path = os.path.join(root, f)
                    try:
                        mtime = os.path.getmtime(path)
                        if now - mtime > max_age_seconds:
                            dest = os.path.join(quarantine_dir, f)
                            if os.path.exists(dest):
                                base, ext = os.path.splitext(f)
                                dest = os.path.join(quarantine_dir, f"{base}_{int(time.time())}{ext}")
                            shutil.move(path, dest)
                            print(f"[Jobs] Quarantined orphaned file: {path} -> {dest}", file=sys.stderr)
                            moved_count += 1
                    except Exception as e:
                        print(f"[Jobs] Failed to quarantine {path}: {e}", file=sys.stderr)
    return moved_count


def has_waiting_secondary_jobs_in_ram() -> bool:
    """Fast pure-RAM check with zero disk I/O so idle background thread never touches settings/disk."""
    with active_jobs_lock:
        return any(
            isinstance(j, dict) and j.get("status") == "waiting_secondary"
            for j in active_jobs.values()
        )


def has_active_primary_jobs() -> bool:
    """Return True if any primary job is in ACTIVE_JOB_STATUSES or waiting in job_queue."""
    from gui.core.helpers import job_queue

    with job_queue.mutex:
        with active_jobs_lock:
            if len(job_queue.queue) > 0:
                return True
            return any(
                isinstance(j, dict) and j.get("status") in ACTIVE_JOB_STATUSES and not _is_cancelling_secondary_job(j)
                for j in active_jobs.values()
            )


def get_effective_outbox_size_gb(settings: dict | None = None) -> float:
    """Return current outbox size in GB from SYSTEM_METRICS, falling back to live folder walk if unset."""
    try:
        from gui.workers.processor import METRICS_LOCK, SYSTEM_METRICS
        with METRICS_LOCK:
            cached_gb = SYSTEM_METRICS.get("outbox_size_gb")
        if cached_gb is not None:
            return float(cached_gb)
    except Exception as exc:
        print(f"[Jobs] Outbox-Größe aus SYSTEM_METRICS nicht lesbar: {exc}", file=sys.stderr)
    eff_settings = settings or {}
    outbox_dir = eff_settings.get("outbox_dir")
    if isinstance(outbox_dir, str) and outbox_dir.strip() and os.path.isdir(outbox_dir):
        try:
            from gui.core.helpers import get_folder_size_bytes
            return get_folder_size_bytes(outbox_dir) / float(1024 ** 3)
        except Exception as exc:
            print(f"[Jobs] Outbox-Ordnergröße konnte nicht ermittelt werden: {exc}", file=sys.stderr)
            return 0.0
    return 0.0


def evaluate_secondary_gate(
    job: dict | None,
    *,
    settings: dict | None = None,
    now_dt=None,
    primary_busy: bool | None = None,
    outbox_size_gb: float | None = None,
) -> tuple[bool, str, str]:
    """
    Evaluate whether a waiting_secondary job can start now.
    Returns (can_start, wait_reason, next_window_label).
    """
    from gui.core.persistence import get_local_now, is_within_secondary_window, load_settings

    cfg = settings if isinstance(settings, dict) else (load_settings() or {})
    mode = cfg.get("secondary_upload_mode", "immediate")
    w_start = cfg.get("secondary_upload_window_start", "01:00")
    w_end = cfg.get("secondary_upload_window_end", "07:00")
    global_paused = bool(cfg.get("secondary_upload_paused", False))
    eff_now = now_dt if now_dt is not None else get_local_now()

    try:
        within_win = is_within_secondary_window(eff_now, w_start, w_end)
    except Exception:
        within_win = False

    if mode == "window":
        next_window_label = (
            f"Aktiv bis {w_end} Uhr ({w_start}–{w_end})"
            if within_win
            else f"Ab {w_start} Uhr ({w_start}–{w_end})"
        )
    else:
        next_window_label = ""

    is_forced = bool(isinstance(job, dict) and job.get("force_immediate"))
    if is_forced:
        return True, "", next_window_label

    if global_paused:
        return False, "Alle Uploads auf sekundäre Speicherziele pausiert", next_window_label

    if mode == "immediate":
        return True, "", next_window_label

    if mode == "window":
        if within_win:
            return True, "", next_window_label
        sec = (job.get("secondary_transfer") if isinstance(job, dict) else None) or {}
        if isinstance(sec, dict) and sec.get("missed_window_note"):
            return False, f"Zeitfenster verpasst — wartet bis {w_start} Uhr ({w_start}–{w_end})", next_window_label
        return False, f"Wartet auf Zeitfenster ({w_start}–{w_end} Uhr)", next_window_label

    if mode == "after_primary":
        eff_busy = has_active_primary_jobs() if primary_busy is None else bool(primary_busy)
        eff_out_gb = get_effective_outbox_size_gb(cfg) if outbox_size_gb is None else float(outbox_size_gb)
        try:
            thresh_gb = float(cfg.get("folder_monitor_outbox_threshold_gb", 50.0))
        except (ValueError, TypeError):
            thresh_gb = 50.0
        if not eff_busy or eff_out_gb >= thresh_gb:
            return True, "", next_window_label
        return False, "Wartet auf Abschluss der Hauptwarteschlange", next_window_label

    return True, "", next_window_label


def handoff_job_to_secondary(task_id: str, secondary_transfer: dict, expected_ctrl=_UNSET) -> bool:
    """Atomically hands off a primary job to the secondary lane and releases all Inbox claims."""
    if not task_id or not isinstance(secondary_transfer, dict):
        return False
    from gui.core.helpers import job_queue
    from gui.core.persistence import get_local_now, load_settings

    try:
        cfg = load_settings() or {}
        now_dt = get_local_now()
    except Exception:
        cfg = {}
        now_dt = None

    eff_out_gb = (
        get_effective_outbox_size_gb(cfg)
        if isinstance(cfg, dict) and cfg.get("secondary_upload_mode") == "after_primary"
        else 0.0
    )
    exp_ctrl = get_bound_job_control(task_id) if expected_ctrl is _UNSET else expected_ctrl
    units = [u for u in (secondary_transfer.get("units") or []) if isinstance(u, dict) and not u.get("superseded")]
    done_units = sum(1 for u in units if u.get("status") in ("done", "skipped"))
    pct = int((done_units / len(units)) * 100) if units else 0

    with job_queue.mutex:
        with active_jobs_lock:
            job = active_jobs.get(task_id)
            if job is None:
                return False
            other_primary_busy = len(job_queue.queue) > 0 or any(
                oid != task_id
                and isinstance(oj, dict)
                and oj.get("status") in ACTIVE_JOB_STATUSES
                and not _is_cancelling_secondary_job(oj)
                for oid, oj in active_jobs.items()
            )
            with _job_controls_lock:
                cur_ctrl = _job_controls.get(task_id)
                if exp_ctrl is not None and cur_ctrl is not exp_ctrl:
                    return False
                if (cur_ctrl is not None and cur_ctrl.cancel_event.is_set()) or job.get("status") in (
                    "cancelling",
                    "cancelled",
                ):
                    raise JobCancelledError("Vom Benutzer abgebrochen")
                if job.get("status") in TERMINAL_JOB_STATUSES:
                    return False

                was_pausing = job.get("status") in ("pausing", "paused") or (
                    cur_ctrl is not None and not cur_ctrl.resume_event.is_set()
                )
                _job_controls[task_id] = _JobControl()
                job["secondary_transfer"] = copy.deepcopy(secondary_transfer)
                job["progress"] = pct
                if was_pausing:
                    job["status"] = "paused_secondary"
                    job["paused_from"] = "waiting_secondary"
                    job["force_immediate"] = False
                    job["message"] = "Hauptspur fertig — Upload auf sekundäres Speicherziel pausiert"
                else:
                    job["status"] = "waiting_secondary"
                    job["paused_from"] = None
                    can_start, wait_reason, _ = evaluate_secondary_gate(
                        job,
                        settings=cfg,
                        now_dt=now_dt,
                        primary_busy=other_primary_busy,
                        outbox_size_gb=eff_out_gb,
                    )
                    job["message"] = (
                        "Hauptspur fertig — Upload auf sekundäres Speicherziel bereit"
                        if can_start
                        else f"Hauptspur fertig — {wait_reason}"
                    )

    save_jobs_to_disk()
    _wake_secondary_worker_safe()
    return True


def claim_next_secondary_job(settings: dict, *, now_dt=None, outbox_size_gb: float | None = None):
    """
    Atomically selects and claims at most 1 eligible waiting_secondary job into uploading_secondary.
    Strictly preserves job_queue.mutex -> active_jobs_lock -> _job_controls_lock with zero I/O under locks.
    """
    from gui.core.helpers import job_queue

    eff_outbox_gb = (
        get_effective_outbox_size_gb(settings)
        if outbox_size_gb is None and isinstance(settings, dict) and settings.get("secondary_upload_mode") == "after_primary"
        else (0.0 if outbox_size_gb is None else float(outbox_size_gb))
    )
    claimed_id = None
    claimed_ctrl = None
    should_save = False

    with job_queue.mutex:
        with active_jobs_lock:
            if any(
                isinstance(j, dict) and j.get("status") in ("uploading_secondary", "pausing_secondary")
                for j in active_jobs.values()
            ):
                return None, None

            primary_busy = len(job_queue.queue) > 0 or any(
                isinstance(j, dict) and j.get("status") in ACTIVE_JOB_STATUSES and not _is_cancelling_secondary_job(j)
                for j in active_jobs.values()
            )

            candidates = [
                (jid, j)
                for jid, j in active_jobs.items()
                if isinstance(j, dict) and j.get("status") == "waiting_secondary"
            ]
            candidates.sort(key=lambda pair: (not bool(pair[1].get("force_immediate")), pair[1].get("timestamp", 0)))

            with _job_controls_lock:
                for jid, job in candidates:
                    can_start, wait_reason, _ = evaluate_secondary_gate(
                        job,
                        settings=settings,
                        now_dt=now_dt,
                        primary_busy=primary_busy,
                        outbox_size_gb=eff_outbox_gb,
                    )
                    if can_start and claimed_id is None:
                        ctrl = _get_or_create_control_locked(jid)
                        if ctrl.cancel_event.is_set():
                            continue
                        ctrl.resume_event.set()
                        sec = job.get("secondary_transfer")
                        if isinstance(sec, dict):
                            sec.pop("missed_window_note", None)
                            sec.pop("global_pause_pending", None)
                            failed_tids = (
                                set(sec["failed_targets"].keys())
                                if isinstance(sec.get("failed_targets"), dict)
                                else set()
                            )
                            first_open = next(
                                (
                                    unit for unit in (sec.get("units") or [])
                                    if isinstance(unit, dict)
                                    and not unit.get("superseded")
                                    and unit.get("status") not in ("done", "skipped")
                                    and str(unit.get("target_id") or "pcloud") not in failed_tids
                                ),
                                None,
                            )
                            if first_open is not None:
                                first_open["status"] = "running"
                        job["status"] = "uploading_secondary"
                        job["paused_from"] = None
                        job["message"] = "Upload auf sekundäres Speicherziel startet..."
                        claimed_id = jid
                        claimed_ctrl = ctrl
                        should_save = True
                        break
                    elif not can_start and wait_reason:
                        desired_msg = f"Hauptspur fertig — {wait_reason}"
                        if job.get("message") != desired_msg and not str(job.get("message") or "").startswith("Zeitfenster"):
                            job["message"] = desired_msg
                            should_save = True

    if should_save:
        save_jobs_to_disk()
    return claimed_id, claimed_ctrl


def _outbox_paths_collide(cand_real: str, unit_real: str, unit_kind: str, exact_dir_only: bool) -> bool:
    if not cand_real or not unit_real:
        return False
    if exact_dir_only:
        return cand_real == unit_real
    if unit_kind == "series_root_meta":
        try:
            return cand_real == unit_real or os.path.commonpath([cand_real, unit_real]) == cand_real
        except ValueError:
            return False
    try:
        common = os.path.commonpath([cand_real, unit_real])
        return common == cand_real or common == unit_real
    except ValueError:
        return False


def supersede_or_wait_outbox_secondary_claims(
    current_task_id: str | None,
    target_outbox_paths,
    *,
    exact_dir_only: bool = False,
) -> list[str]:
    """
    Pre-write Outbox collision guard:
      - Cooperatively waits if another job is currently in uploading_secondary/pausing_secondary
        on a colliding Outbox path.
      - Cleanly supersedes colliding open units on parked secondary jobs
        (waiting_secondary / paused_secondary / auth_required) -> marks job 'done' with
        'Ersetzt durch neuere Verarbeitung' and secondary step 'skipped' once no open units remain.
    """
    eff_task_id = resolve_job_id(current_task_id)
    cand_reals = []
    for raw_p in target_outbox_paths or []:
        if isinstance(raw_p, str) and raw_p.strip():
            try:
                cand_reals.append(os.path.realpath(raw_p.strip()))
            except OSError:
                continue
    if not cand_reals:
        return []

    superseded_ids: list[str] = []
    while True:
        wait_if_paused_or_cancelled(eff_task_id)
        need_wait = False
        changed = False

        with active_jobs_lock:
            with _job_controls_lock:
                for jid, job in list(active_jobs.items()):
                    if not isinstance(job, dict):
                        continue
                    if eff_task_id and str(jid) == str(eff_task_id):
                        continue
                    st = job.get("status")
                    if st not in SECONDARY_JOB_STATUSES:
                        continue
                    sec = job.get("secondary_transfer")
                    if not isinstance(sec, dict):
                        continue
                    units = sec.get("units") or []
                    colliding_open = []
                    for u in units:
                        if not isinstance(u, dict) or u.get("superseded") or u.get("status") in ("done", "skipped"):
                            continue
                        u_path = u.get("outbox_path")
                        if not isinstance(u_path, str) or not u_path.strip():
                            continue
                        try:
                            u_real = os.path.realpath(u_path.strip())
                        except OSError:
                            continue
                        u_kind = str(u.get("kind") or "")
                        if any(_outbox_paths_collide(cr, u_real, u_kind, exact_dir_only) for cr in cand_reals):
                            colliding_open.append(u)

                    if not colliding_open:
                        continue

                    if st in ("uploading_secondary", "pausing_secondary"):
                        has_explicit_running = any(
                            isinstance(unit, dict) and not unit.get("superseded") and unit.get("status") == "running"
                            for unit in units
                        )
                        fallback_running = (
                            None
                            if has_explicit_running
                            else next(
                                (
                                    unit for unit in units
                                    if isinstance(unit, dict)
                                    and not unit.get("superseded")
                                    and unit.get("status") not in ("done", "skipped")
                                ),
                                None,
                            )
                        )
                        running_colliding = [
                            unit for unit in colliding_open
                            if unit.get("status") == "running" or (fallback_running is not None and unit is fallback_running)
                        ]
                        pending_colliding = [unit for unit in colliding_open if unit not in running_colliding]
                        if pending_colliding:
                            for unit in pending_colliding:
                                unit["superseded"] = True
                                unit["status"] = "skipped"
                            changed = True
                            rem_open_act = [
                                unit for unit in units
                                if isinstance(unit, dict)
                                and not unit.get("superseded")
                                and unit.get("status") not in ("done", "skipped")
                            ]
                            pipeline_act = job.get("pipeline") if isinstance(job.get("pipeline"), dict) else {}
                            for t_id in sec.get("target_ids") or []:
                                t_open = [unit for unit in rem_open_act if unit.get("target_id") == t_id]
                                if not t_open:
                                    t_done = [
                                        unit for unit in units
                                        if isinstance(unit, dict)
                                        and not unit.get("superseded")
                                        and unit.get("target_id") == t_id
                                        and unit.get("status") == "done"
                                    ]
                                    if (
                                        not t_done
                                        and isinstance(pipeline_act.get(t_id), dict)
                                        and pipeline_act[t_id].get("status") != "done"
                                    ):
                                        pipeline_act[t_id] = {
                                            "status": "skipped",
                                            "progress": 0,
                                            "message": "Ersetzt durch neuere Verarbeitung",
                                        }
                        if running_colliding:
                            need_wait = True
                        continue

                    # Parked secondary job: supersede colliding open units
                    for u in colliding_open:
                        u["superseded"] = True
                        u["status"] = "skipped"
                    changed = True

                    remaining_open = [
                        u for u in units
                        if isinstance(u, dict) and not u.get("superseded") and u.get("status") not in ("done", "skipped")
                    ]
                    pipeline = job.get("pipeline") if isinstance(job.get("pipeline"), dict) else {}
                    for t_id in sec.get("target_ids") or []:
                        t_open = [u for u in remaining_open if u.get("target_id") == t_id]
                        if not t_open:
                            t_done = [
                                u for u in units
                                if isinstance(u, dict) and not u.get("superseded") and u.get("target_id") == t_id and u.get("status") == "done"
                            ]
                            if not t_done and isinstance(pipeline.get(t_id), dict) and pipeline[t_id].get("status") != "done":
                                pipeline[t_id] = {
                                    "status": "skipped",
                                    "progress": 0,
                                    "message": "Ersetzt durch neuere Verarbeitung",
                                }

                    if not remaining_open:
                        for t_id in sec.get("target_ids") or []:
                            if isinstance(pipeline.get(t_id), dict) and pipeline[t_id].get("status") not in ("done", "skipped"):
                                pipeline[t_id] = {
                                    "status": "skipped",
                                    "progress": 0,
                                    "message": "Ersetzt durch neuere Verarbeitung",
                                }
                        job["status"] = "done"
                        job["progress"] = 100
                        job["paused_from"] = None
                        job["force_immediate"] = False
                        job["message"] = "Ersetzt durch neuere Verarbeitung"
                        _job_controls.pop(jid, None)
                        if jid not in superseded_ids:
                            superseded_ids.append(jid)

        if changed:
            save_jobs_to_disk()
        if not need_wait:
            return superseded_ids
        time.sleep(0.05)


def trigger_secondary_upload_now(task_id: str | None = None, *, all_waiting: bool = False):
    """Set force_immediate=True on a single secondary job or all waiting secondary jobs and wake worker."""
    changed = False
    updated_count = 0
    result_status = None

    with active_jobs_lock:
        with _job_controls_lock:
            if all_waiting:
                for jid, job in active_jobs.items():
                    if not isinstance(job, dict):
                        continue
                    st = job.get("status")
                    if st == "waiting_secondary":
                        ctrl = _get_or_create_control_locked(jid)
                        ctrl.resume_event.set()
                        job["paused_from"] = None
                        job["force_immediate"] = True
                        job["message"] = "Sofort-Upload angefordert..."
                        sec = job.get("secondary_transfer")
                        if isinstance(sec, dict):
                            sec.pop("global_pause_pending", None)
                        updated_count += 1
                        changed = True
            else:
                if not task_id or task_id not in active_jobs:
                    return False, 404, "Job nicht gefunden"
                job = active_jobs[task_id]
                st = job.get("status")
                if st not in ("waiting_secondary", "paused_secondary", "pausing_secondary"):
                    return False, 400, f"Job im Status '{st}' kann nicht sofort gestartet werden"
                ctrl = _get_or_create_control_locked(task_id)
                ctrl.resume_event.set()
                if st == "pausing_secondary" or (st == "paused_secondary" and ctrl.parked_in_checkpoint):
                    job["status"] = "uploading_secondary"
                else:
                    job["status"] = "waiting_secondary"
                job["paused_from"] = None
                job["force_immediate"] = True
                job["message"] = "Sofort-Upload angefordert..."
                sec = job.get("secondary_transfer")
                if isinstance(sec, dict):
                    sec.pop("global_pause_pending", None)
                result_status = job["status"]
                updated_count = 1
                changed = True

    if changed:
        save_jobs_to_disk()
    _wake_secondary_worker_safe()
    if all_waiting:
        return True, 200, {"updated_count": updated_count}
    return True, 200, {"job_status": result_status, "updated_count": updated_count}


def set_global_secondary_pause(paused: bool):
    """
    Persist global secondary_upload_paused flag.
    When paused=True, resets force_immediate=False on all SECONDARY_JOB_STATUSES jobs and signals
    currently running secondary uploads to stop cooperatively after the current file/episode.
    """
    from gui.core.persistence import get_local_now, load_settings, update_settings

    if not isinstance(paused, bool):
        return False, 400, "Boolean 'paused' erwartet"

    saved_ok = update_settings(lambda d: d.__setitem__("secondary_upload_paused", paused))
    if not saved_ok:
        return False, 500, "Einstellung konnte nicht gespeichert werden"

    cfg = {}
    now_dt = None
    primary_busy = False
    eff_out_gb = 0.0
    if not paused:
        try:
            from gui.core.notifications import clear_secondary_auth_warning_state
            clear_secondary_auth_warning_state()
        except Exception as exc:
            print(f"[Jobs] Auth-Warnstatus konnte nicht zurückgesetzt werden: {exc}", file=sys.stderr)
        try:
            cfg = load_settings() or {}
            now_dt = get_local_now()
            if cfg.get("secondary_upload_mode") == "after_primary":
                primary_busy = has_active_primary_jobs()
                eff_out_gb = get_effective_outbox_size_gb(cfg)
        except Exception as exc:
            print(f"[Jobs] Einstellungen für Fortsetzung sekundärer Speicherziele konnten nicht gelesen werden: {exc}", file=sys.stderr)
            cfg = {}

    jobs_changed = False
    with active_jobs_lock:
        with _job_controls_lock:
            for job in active_jobs.values():
                if not isinstance(job, dict) or job.get("status") not in SECONDARY_JOB_STATUSES:
                    continue
                sec = job.get("secondary_transfer")
                if paused:
                    if job.get("force_immediate"):
                        job["force_immediate"] = False
                        jobs_changed = True
                    if job.get("status") == "uploading_secondary":
                        if isinstance(sec, dict):
                            sec["global_pause_pending"] = True
                        if not str(job.get("message") or "").startswith("Pausiert nach aktuellem Schritt"):
                            job["message"] = PAUSE_PENDING_MESSAGE
                        jobs_changed = True
                    elif job.get("status") == "waiting_secondary":
                        job["message"] = "Hauptspur fertig — Alle Uploads auf sekundäre Speicherziele pausiert"
                        jobs_changed = True
                else:
                    if isinstance(sec, dict) and sec.pop("global_pause_pending", None):
                        if job.get("status") == "uploading_secondary" and job.get("message") == PAUSE_PENDING_MESSAGE:
                            job["message"] = "Upload auf sekundäres Speicherziel läuft..."
                        jobs_changed = True
                    if job.get("status") == "waiting_secondary":
                        can_start, wait_reason, _ = evaluate_secondary_gate(
                            job,
                            settings=cfg,
                            now_dt=now_dt,
                            primary_busy=primary_busy,
                            outbox_size_gb=eff_out_gb,
                        )
                        desired_msg = (
                            "Hauptspur fertig — Upload auf sekundäres Speicherziel bereit"
                            if can_start
                            else f"Hauptspur fertig — {wait_reason}"
                        )
                        if job.get("message") != desired_msg:
                            job["message"] = desired_msg
                            jobs_changed = True

    if jobs_changed:
        save_jobs_to_disk()
    _wake_secondary_worker_safe()
    return True, 200, {"paused": paused}


def build_secondary_queue_metadata(
    all_jobs: list[dict],
    *,
    settings: dict | None = None,
    now_dt=None,
    outbox_size_gb: float | None = None,
) -> tuple[dict, dict[str, dict]]:
    """Build top-level 'secondary_lane' summary and per-job 'secondary' metadata blocks for GET /api/queue."""
    from gui.core.persistence import get_local_now, is_within_secondary_window, load_settings

    cfg = settings if isinstance(settings, dict) else (load_settings() or {})
    mode = cfg.get("secondary_upload_mode", "immediate")
    w_start = cfg.get("secondary_upload_window_start", "01:00")
    w_end = cfg.get("secondary_upload_window_end", "07:00")
    global_paused = bool(cfg.get("secondary_upload_paused", False))
    eff_now = now_dt if now_dt is not None else get_local_now()

    try:
        within_win = is_within_secondary_window(eff_now, w_start, w_end)
    except Exception:
        within_win = False

    if mode == "window":
        lane_next_window = (
            f"Aktiv bis {w_end} Uhr ({w_start}–{w_end})"
            if within_win
            else f"Ab {w_start} Uhr ({w_start}–{w_end})"
        )
    else:
        lane_next_window = ""

    primary_busy = has_active_primary_jobs()
    eff_out_gb = get_effective_outbox_size_gb(cfg) if outbox_size_gb is None else float(outbox_size_gb)

    waiting_count = 0
    uploading_count = 0
    auth_required_count = 0
    any_uploading = any(
        isinstance(j, dict) and j.get("status") in ("uploading_secondary", "pausing_secondary")
        for j in all_jobs
    )
    per_job: dict[str, dict] = {}

    for j in all_jobs:
        if not isinstance(j, dict):
            continue
        jid = str(j.get("id") or "")
        st = str(j.get("status") or "unknown")
        sec = j.get("secondary_transfer")

        if st == "waiting_secondary":
            waiting_count += 1
        elif st in ("uploading_secondary", "pausing_secondary"):
            uploading_count += 1
        elif st == "auth_required":
            auth_required_count += 1

        if not isinstance(sec, dict) or not sec:
            if st not in SECONDARY_JOB_STATUSES:
                continue
            sec = {}

        active_units = [u for u in (sec.get("units") or []) if isinstance(u, dict) and not u.get("superseded")]
        units_total = len(active_units)
        units_done = sum(1 for u in active_units if u.get("status") in ("done", "skipped"))
        target_ids = list(sec.get("target_ids") or [])
        if not target_ids:
            target_ids = list(dict.fromkeys(u.get("target_id") for u in active_units if u.get("target_id")))
        targets_total = len(target_ids)
        pipeline = j.get("pipeline") if isinstance(j.get("pipeline"), dict) else {}
        targets_done = sum(
            1
            for tid in target_ids
            if isinstance(pipeline.get(tid), dict) and pipeline[tid].get("status") in ("done", "skipped")
        )

        can_start, gate_reason, next_win = evaluate_secondary_gate(
            j,
            settings=cfg,
            now_dt=eff_now,
            primary_busy=primary_busy,
            outbox_size_gb=eff_out_gb,
        )

        if st == "waiting_secondary":
            if can_start and any_uploading:
                wait_reason = "Wartet auf freien Upload-Slot (sekundäres Speicherziel)"
            else:
                wait_reason = gate_reason
        elif st == "paused_secondary":
            wait_reason = "Upload auf sekundäres Speicherziel pausiert"
        elif st == "pausing_secondary":
            wait_reason = PAUSE_PENDING_MESSAGE
        elif st == "uploading_secondary" and sec.get("global_pause_pending"):
            wait_reason = PAUSE_PENDING_MESSAGE
        elif st == "auth_required":
            wait_reason = str(j.get("message") or "Anmeldung erforderlich")
        else:
            wait_reason = ""

        has_open_units = units_done < units_total if units_total > 0 else (st in SECONDARY_JOB_STATUSES)
        can_upload_now = bool(
            has_open_units
            and (
                (st == "waiting_secondary" and not bool(j.get("force_immediate")))
                or st == "paused_secondary"
            )
        )

        per_job[jid] = {
            "phase": st if st in SECONDARY_JOB_STATUSES else ("primary" if st in ACTIVE_JOB_STATUSES else st),
            "wait_reason": wait_reason,
            "next_window_label": next_win,
            "force_immediate": bool(j.get("force_immediate", False)),
            "can_upload_now": can_upload_now,
            "can_retry_secondary_only": is_eligible_for_secondary_only_retry(j),
            "targets_done": targets_done,
            "targets_total": targets_total,
            "units_done": units_done,
            "units_total": units_total,
        }

    secondary_lane = {
        "mode": mode,
        "window_start": w_start,
        "window_end": w_end,
        "paused": global_paused,
        "within_window": within_win,
        "next_window_label": lane_next_window,
        "waiting_count": waiting_count,
        "uploading_count": uploading_count,
        "auth_required_count": auth_required_count,
    }
    return secondary_lane, per_job
