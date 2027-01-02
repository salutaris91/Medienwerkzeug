// Secondary Storage Upload Queue & Settings UI Helpers (ROADMAP #38 E2)
// Pure ES module (zero imports, zero window.alert/window.confirm).

export const SECONDARY_JOB_STATUSES = new Set([
    "waiting_secondary",
    "uploading_secondary",
    "pausing_secondary",
    "paused_secondary",
    "auth_required",
]);

export const QUEUE_PROGRESS_ALLOWLIST = new Set([
    "running",
    "uploading_secondary",
    "pausing_secondary",
    "pausing",
    "paused",
    "cancelling",
]);

export const QUEUE_PIPELINE_ALLOWLIST = new Set([
    "running",
    "pausing",
    "paused",
    "cancelling",
    "uploading_secondary",
    "pausing_secondary",
    "error",
    "failed",
    "warning",
    "conflict",
    "partial",
]);

export const WAITING_SECONDARY_FALLBACK_REASON = "Upload bereit — startet in Kürze";

const QUEUE_STATUS_META = Object.freeze({
    done: { tone: "done", iconName: "check", spin: false, label: "Abgeschlossen", barColor: "var(--queue-status-done-fg)" },
    running: { tone: "active", iconName: "refresh-cw", spin: true, label: "Läuft", barColor: "var(--queue-bar-active)" },
    uploading_secondary: { tone: "active", iconName: "upload-cloud", spin: false, label: "Hauptspur fertig · Upload läuft", barColor: "var(--queue-bar-active)" },
    waiting_secondary: { tone: "waiting", iconName: "cloud", spin: false, label: "Hauptspur fertig · Wartet auf sekundäres Speicherziel", barColor: "var(--queue-status-waiting-fg)" },
    paused_secondary: { tone: "waiting", iconName: "pause-circle", spin: false, label: "Hauptspur fertig · Pausiert", barColor: "var(--queue-status-waiting-fg)" },
    pausing_secondary: { tone: "waiting", iconName: "pause-circle", spin: false, label: "Hauptspur fertig · Pausiert nach aktuellem Schritt…", barColor: "var(--queue-status-waiting-fg)" },
    pausing: { tone: "waiting", iconName: "pause-circle", spin: false, label: "Pausiert nach Schritt", barColor: "var(--warning)" },
    paused: { tone: "waiting", iconName: "pause-circle", spin: false, label: "Pausiert", barColor: "var(--warning)" },
    warning: { tone: "waiting", iconName: "alert-triangle", spin: false, label: "Warnung", barColor: "var(--warning)" },
    conflict: { tone: "waiting", iconName: "alert-circle", spin: false, label: "Konflikt", barColor: "var(--warning)" },
    partial: { tone: "waiting", iconName: "alert-triangle", spin: false, label: "Teilweise", barColor: "var(--warning)" },
    queued: { tone: "neutral", iconName: "clock", spin: false, label: "Wartet", barColor: "var(--text-muted)" },
    cancelled: { tone: "neutral", iconName: "ban", spin: false, label: "Abgebrochen", barColor: "var(--text-muted)" },
    skipped: { tone: "neutral", iconName: "minus", spin: false, label: "Übersprungen", barColor: "var(--text-muted)" },
    cancelling: { tone: "error", iconName: "refresh-cw", spin: true, label: "Bricht ab…", barColor: "var(--danger)" },
    auth_required: { tone: "error", iconName: "key-round", spin: false, label: "Anmeldung erforderlich", barColor: "var(--danger)" },
    error: { tone: "error", iconName: "alert-circle", spin: false, label: "Fehlgeschlagen", barColor: "var(--danger)" },
    failed: { tone: "error", iconName: "alert-circle", spin: false, label: "Fehlgeschlagen", barColor: "var(--danger)" },
});

const QUEUE_BADGE_SVG_BODY = Object.freeze({
    check: '<polyline points="20 6 9 17 4 12"/>',
    "refresh-cw": '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    "upload-cloud": '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M12 12v9"/><path d="m16 16-4-4-4 4"/>',
    cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    "pause-circle": '<circle cx="12" cy="12" r="10"/><line x1="10" x2="10" y1="15" y2="9"/><line x1="14" x2="14" y1="15" y2="9"/>',
    "alert-triangle": '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/>',
    "alert-circle": '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    minus: '<line x1="5" x2="19" y1="12" y2="12"/>',
    "key-round": '<path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z"/><circle cx="16.5" cy="7.5" r=".5"/>',
});

export function shouldShowQueueProgress(status) {
    return QUEUE_PROGRESS_ALLOWLIST.has(String(status || ""));
}

export function shouldShowQueuePipeline(status) {
    return QUEUE_PIPELINE_ALLOWLIST.has(String(status || ""));
}

export function getQueueStatusBadgeMeta(status) {
    const key = String(status || "").trim();
    if (Object.prototype.hasOwnProperty.call(QUEUE_STATUS_META, key)) {
        return { ...QUEUE_STATUS_META[key], isUnknown: false };
    }
    if (typeof console !== "undefined" && typeof console.warn === "function") {
        console.warn("[Queue] Unbekannter Auftragsstatus:", key);
    }
    return {
        tone: "neutral",
        iconName: "clock",
        spin: false,
        label: key || "Unbekannter Status",
        barColor: "var(--text-muted)",
        isUnknown: true,
    };
}

export function renderQueueStatusBadgeSvg(iconName, spin = false) {
    const key = Object.prototype.hasOwnProperty.call(QUEUE_BADGE_SVG_BODY, iconName) ? iconName : "clock";
    const body = QUEUE_BADGE_SVG_BODY[key];
    const cls = `lucide lucide-${key}${spin ? " mw-queue-glyph-spin" : ""}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true" focusable="false">${body}</svg>`;
}

function stripPrimaryDonePrefix(text) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    return raw.replace(/^Hauptspur fertig(?:\s*[—–\-·:]\s*|\s*$)/i, "").trim();
}

function pushUniqueDetailPart(parts, candidate) {
    const text = String(candidate || "").trim();
    if (!text) return;
    const lower = text.toLowerCase();
    if (parts.some((existing) => {
        const exLow = existing.toLowerCase();
        return exLow === lower || exLow.includes(lower);
    })) {
        return;
    }
    parts.push(text);
}

function isPreClaimHandoffMessage(text) {
    return /^Upload auf sekundäres Speicherziel bereit\.?$/i.test(String(text || "").trim());
}

function isGenericWaitingSnapshot(text) {
    const t = String(text || "").trim();
    if (!t) return true;
    if (isPreClaimHandoffMessage(t)) return true;
    return /^(?:Wartet auf |Zeitfenster verpasst|Alle Uploads auf sekundäre Speicherziele pausiert)/i.test(t);
}

function shouldAppendNextWindowLabel(parts, nextWin) {
    const win = String(nextWin || "").trim();
    if (!win) return false;
    const existingText = parts.join(" ").toLowerCase();
    if (existingText.includes(win.toLowerCase())) return false;
    const times = win.match(/\b\d{1,2}:\d{2}\b/g) || [];
    if (times.length > 0 && times.some((t) => existingText.includes(t.toLowerCase()))) {
        return false;
    }
    return true;
}

function collectWaitingSecondaryReasonParts(job) {
    const sec = job && typeof job.secondary === "object" && job.secondary ? job.secondary : {};
    const waitReason = stripPrimaryDonePrefix(sec.wait_reason);
    const cleanedMsg = stripPrimaryDonePrefix(job?.message);
    const nextWin = String(sec.next_window_label || "").trim();
    const forceImmediate = Boolean(sec.force_immediate);
    const parts = [];

    if (waitReason) {
        pushUniqueDetailPart(parts, waitReason);
        if (!isGenericWaitingSnapshot(cleanedMsg)) {
            pushUniqueDetailPart(parts, cleanedMsg);
        }
    } else if (cleanedMsg && !isPreClaimHandoffMessage(cleanedMsg)) {
        pushUniqueDetailPart(parts, cleanedMsg);
    } else {
        parts.push(WAITING_SECONDARY_FALLBACK_REASON);
    }

    if (!forceImmediate && nextWin && shouldAppendNextWindowLabel(parts, nextWin)) {
        pushUniqueDetailPart(parts, nextWin);
    }
    return parts;
}

export function buildQueueSubtitleText(job) {
    const st = String(job?.status || "").trim();
    const rawMessage = String(job?.message || "").trim();
    const sec = job && typeof job.secondary === "object" && job.secondary ? job.secondary : {};

    if (isSecondaryJobStatus(st)) {
        const parts = [];
        const cleanedMsg = stripPrimaryDonePrefix(rawMessage);
        const waitReason = stripPrimaryDonePrefix(sec.wait_reason);

        if (st === "waiting_secondary") {
            for (const part of collectWaitingSecondaryReasonParts(job)) {
                pushUniqueDetailPart(parts, part);
            }
        } else {
            pushUniqueDetailPart(parts, cleanedMsg);
            pushUniqueDetailPart(parts, waitReason);
        }

        const unitsTotal = Number(sec.units_total || 0);
        const unitsDone = Number(sec.units_done || 0);
        if (unitsTotal > 1) {
            pushUniqueDetailPart(parts, `Sekundäres Speicherziel: ${unitsDone}/${unitsTotal} Einheiten`);
        } else if (Number(sec.targets_total || 0) > 1) {
            pushUniqueDetailPart(parts, `Sekundäre Speicherziele: ${Number(sec.targets_done || 0)}/${Number(sec.targets_total || 0)}`);
        }

        if (parts.length === 0) {
            if (st === "auth_required") return "Anmeldung für sekundäres Speicherziel erforderlich";
            if (st === "paused_secondary") return "Upload pausiert";
            if (st === "pausing_secondary") return "Pausiert nach aktuellem Schritt…";
            if (st === "uploading_secondary") return "Upload läuft";
            return WAITING_SECONDARY_FALLBACK_REASON;
        }
        return parts.join(" · ");
    }

    if (rawMessage) return rawMessage;
    return Object.prototype.hasOwnProperty.call(QUEUE_STATUS_META, st) ? QUEUE_STATUS_META[st].label : "";
}

export function buildWaitingSecondaryGroupSummary(waitingJobs) {
    const list = Array.isArray(waitingJobs) ? waitingJobs.filter((j) => j && j.status === "waiting_secondary") : [];
    const count = list.length;
    const title = `${count} warten auf Upload (sekundäres Speicherziel)`;
    const reasonParts = [];

    for (const job of list) {
        const jobParts = collectWaitingSecondaryReasonParts(job);
        const jobReason = jobParts.length > 0 ? jobParts.join(" · ") : WAITING_SECONDARY_FALLBACK_REASON;
        pushUniqueDetailPart(reasonParts, jobReason);
    }

    return {
        count,
        title,
        reasonSummary: reasonParts.length > 0 ? reasonParts.join(" · ") : WAITING_SECONDARY_FALLBACK_REASON,
    };
}

export function buildQueueRenderSignature({
    jobs = [],
    secondaryLane = null,
    pendingActions = null,
    secondaryBarBusy = "",
    secondaryBarError = "",
    waitingGroupExpanded = false,
    storageTargets = null,
} = {}) {
    try {
        const pendingEntries = [];
        if (pendingActions && typeof pendingActions.entries === "function") {
            for (const [k, v] of pendingActions.entries()) {
                pendingEntries.push([String(k), String(v)]);
            }
            pendingEntries.sort((a, b) => a[0].localeCompare(b[0]));
        } else if (pendingActions && typeof pendingActions === "object") {
            for (const k of Object.keys(pendingActions).sort()) {
                pendingEntries.push([String(k), String(pendingActions[k])]);
            }
        }
        const jobSlice = (Array.isArray(jobs) ? jobs : []).map((j) => {
            if (!j || typeof j !== "object") return null;
            return {
                id: j.id ?? "",
                name: j.name ?? "",
                type: j.type ?? "",
                status: j.status ?? "",
                progress: j.progress ?? 0,
                message: j.message ?? "",
                paused_from: j.paused_from ?? "",
                secondary: j.secondary ?? null,
                pipeline: j.pipeline ?? null,
            };
        });
        const targetLabels = Array.isArray(storageTargets)
            ? storageTargets.map((t) => [String(t?.id || ""), String(t?.name || "")])
            : null;
        return JSON.stringify({
            jobs: jobSlice,
            secondaryLane: secondaryLane || null,
            pendingActions: pendingEntries,
            secondaryBarBusy: String(secondaryBarBusy || ""),
            secondaryBarError: String(secondaryBarError || ""),
            waitingGroupExpanded: Boolean(waitingGroupExpanded),
            targetLabels,
        });
    } catch (_) {
        return "";
    }
}

const VALID_MODES = new Set(["immediate", "window", "after_primary"]);
const HHMM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function escapeText(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

export function isSecondaryJobStatus(status) {
    return SECONDARY_JOB_STATUSES.has(String(status || ""));
}

export function isActiveSecondaryUploadStatus(status) {
    return status === "uploading_secondary" || status === "pausing_secondary";
}

export function isCalmSecondaryStatus(status) {
    return status === "waiting_secondary" || status === "paused_secondary";
}

export function normalizeSecondaryUploadSettings(settingsObj) {
    const src = settingsObj && typeof settingsObj === "object" ? settingsObj : {};
    const rawMode = String(src.secondary_upload_mode ?? src.mode ?? "immediate").trim();
    const mode = VALID_MODES.has(rawMode) ? rawMode : "immediate";
    const rawStart = String(src.secondary_upload_window_start ?? src.windowStart ?? src.window_start ?? "01:00").trim();
    const rawEnd = String(src.secondary_upload_window_end ?? src.windowEnd ?? src.window_end ?? "07:00").trim();
    const windowStart = HHMM_RE.test(rawStart) ? rawStart : "01:00";
    const windowEnd = HHMM_RE.test(rawEnd) ? rawEnd : "07:00";
    const paused = Boolean(src.secondary_upload_paused ?? src.paused ?? false);
    return { mode, windowStart, windowEnd, paused };
}

export function formatSecondaryUploadModeSummary(settingsObj) {
    const cfg = normalizeSecondaryUploadSettings(settingsObj);
    let base = "Sofort im Hintergrund";
    if (cfg.mode === "window") {
        base = `Im Zeitfenster (${cfg.windowStart}–${cfg.windowEnd} Uhr)`;
    } else if (cfg.mode === "after_primary") {
        base = "Nach Hauptwarteschlange";
    }
    return cfg.paused ? `${base} · pausiert` : base;
}

export function formatSecondaryUploadWizardHint(settingsObj) {
    const cfg = normalizeSecondaryUploadSettings(settingsObj);
    if (cfg.paused) {
        return "Uploads auf sekundäre Speicherziele sind aktuell pausiert — Start jederzeit in der Warteschlange möglich.";
    }
    if (cfg.mode === "window") {
        return `Sekundäres Speicherziel: Im Zeitfenster ${cfg.windowStart}–${cfg.windowEnd} Uhr (läuft getrennt nach der Hauptspur).`;
    }
    if (cfg.mode === "after_primary") {
        return "Sekundäres Speicherziel: Nach Abschluss der Hauptwarteschlange (läuft getrennt nach der Hauptspur).";
    }
    return "Sekundäres Speicherziel: Sofort im Hintergrund nach der Hauptspur.";
}

export function syncSecondarySettingsWindowVisibility(doc) {
    if (!doc) return false;
    const modeEl = doc.getElementById("settings-secondary-upload-mode");
    const rowEl = doc.getElementById("settings-secondary-window-row");
    const isWindow = String(modeEl?.value || "immediate") === "window";
    if (rowEl && rowEl.classList) {
        if (isWindow) rowEl.classList.remove("hidden");
        else rowEl.classList.add("hidden");
    }
    return isWindow;
}

export function applySecondarySettingsToForm(doc, settingsObj) {
    if (!doc) return;
    const cfg = normalizeSecondaryUploadSettings(settingsObj);
    const modeEl = doc.getElementById("settings-secondary-upload-mode");
    const startEl = doc.getElementById("settings-secondary-window-start");
    const endEl = doc.getElementById("settings-secondary-window-end");
    if (modeEl) modeEl.value = cfg.mode;
    if (startEl) startEl.value = cfg.windowStart;
    if (endEl) endEl.value = cfg.windowEnd;
    syncSecondarySettingsWindowVisibility(doc);
}

export function collectSecondarySettingsPayload(doc, fallbackSettings) {
    const fb = normalizeSecondaryUploadSettings(fallbackSettings);
    const modeVal = doc?.getElementById("settings-secondary-upload-mode")?.value;
    const startVal = doc?.getElementById("settings-secondary-window-start")?.value;
    const endVal = doc?.getElementById("settings-secondary-window-end")?.value;
    return {
        secondary_upload_mode: modeVal !== undefined && String(modeVal).trim() !== "" ? String(modeVal).trim() : fb.mode,
        secondary_upload_window_start: startVal !== undefined && String(startVal).trim() !== "" ? String(startVal).trim() : fb.windowStart,
        secondary_upload_window_end: endVal !== undefined && String(endVal).trim() !== "" ? String(endVal).trim() : fb.windowEnd,
    };
}

export function createStorageTargetSecondaryHint(doc, settingsObj, onJumpToSettings) {
    const box = doc.createElement("div");
    box.className = "mw-storage-secondary-hint";

    const textEl = doc.createElement("span");
    textEl.className = "mw-storage-secondary-hint-text";
    textEl.textContent = `Sekundäres Speicherziel: ${formatSecondaryUploadModeSummary(settingsObj)}`;
    box.appendChild(textEl);

    const btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "mw-storage-secondary-jump";
    btn.setAttribute("data-jump-secondary-settings", "1");
    btn.textContent = "Übertragungsmodus anpassen";
    btn.addEventListener("click", (evt) => {
        if (evt && typeof evt.preventDefault === "function") evt.preventDefault();
        if (typeof onJumpToSettings === "function") onJumpToSettings();
    });
    box.appendChild(btn);
    return box;
}

export function computeQueueBadgeState(jobs, isPrimaryActiveFn) {
    const list = Array.isArray(jobs) ? jobs : [];
    const checkPrimary = typeof isPrimaryActiveFn === "function"
        ? isPrimaryActiveFn
        : (st) => st === "queued" || st === "running" || st === "pausing" || st === "paused" || st === "cancelling";

    let primaryActiveCount = 0;
    let uploadingSecondaryCount = 0;
    let calmSecondaryCount = 0;
    let authRequiredCount = 0;
    let errorCount = 0;

    for (const job of list) {
        if (!job || typeof job !== "object") continue;
        const st = String(job.status || "");
        if (checkPrimary(st)) {
            primaryActiveCount += 1;
        } else if (isActiveSecondaryUploadStatus(st)) {
            uploadingSecondaryCount += 1;
        } else if (isCalmSecondaryStatus(st)) {
            calmSecondaryCount += 1;
        } else if (st === "auth_required") {
            authRequiredCount += 1;
        } else if (st === "error" || st === "failed") {
            errorCount += 1;
        }
    }

    const openCount = primaryActiveCount + uploadingSecondaryCount + calmSecondaryCount + authRequiredCount;
    if (openCount === 0 && errorCount === 0) {
        return {
            visible: false,
            count: 0,
            isCalm: false,
            isAlert: false,
            tone: "hidden",
            ariaLabel: "Keine offenen Aufgaben in der Warteschlange",
        };
    }

    const hasAlert = authRequiredCount > 0 || errorCount > 0;
    const hasActive = primaryActiveCount > 0 || uploadingSecondaryCount > 0;
    const isCalm = calmSecondaryCount > 0 && !hasActive && !hasAlert;
    const count = openCount > 0 ? openCount : errorCount;
    const tone = hasAlert ? "alert" : (isCalm ? "calm" : "active");

    let ariaLabel = `${count} offene Aufgaben in der Warteschlange`;
    if (isCalm) {
        ariaLabel = `${count} Upload(s) auf sekundäres Speicherziel ruhig geparkt`;
    } else if (authRequiredCount > 0) {
        ariaLabel = `${count} Aufgaben — Anmeldung für sekundäres Speicherziel erforderlich`;
    } else if (errorCount > 0 && openCount === 0) {
        ariaLabel = `${count} fehlgeschlagene Aufgabe(n) in der Warteschlange`;
    }

    return {
        visible: true,
        count,
        isCalm,
        isAlert: hasAlert,
        tone,
        ariaLabel,
    };
}

export function applyQueueBadgeState(badgeEl, headerBadgeEl, state) {
    const targets = [badgeEl, headerBadgeEl].filter(Boolean);
    for (const el of targets) {
        if (!state || !state.visible) {
            el.classList?.add?.("hidden");
            el.classList?.remove?.("mw-queue-badge-calm");
            el.classList?.remove?.("mw-queue-badge-alert");
            continue;
        }
        el.textContent = String(state.count);
        el.classList?.remove?.("hidden");
        if (state.isCalm) el.classList?.add?.("mw-queue-badge-calm");
        else el.classList?.remove?.("mw-queue-badge-calm");
        if (state.isAlert) el.classList?.add?.("mw-queue-badge-alert");
        else el.classList?.remove?.("mw-queue-badge-alert");
        if (typeof el.setAttribute === "function" && state.ariaLabel) {
            el.setAttribute("title", state.ariaLabel);
        }
    }
}

export function buildSecondaryQueueCardPresentation(job, { pendingAction = "", escapeHtml = escapeText } = {}) {
    const st = String(job?.status || "");
    const sec = job && typeof job.secondary === "object" && job.secondary ? job.secondary : {};
    const safeTaskId = escapeHtml(job?.id || "");
    const disabledAttr = pendingAction ? " disabled" : "";

    const badgeMeta = getQueueStatusBadgeMeta(st);
    const tone = badgeMeta.tone;
    const badgeLabel = badgeMeta.label;
    const badgeSvg = renderQueueStatusBadgeSvg(badgeMeta.iconName, badgeMeta.spin);
    const statusColor = badgeMeta.barColor;
    const statusLabel = badgeLabel;
    const icon = badgeSvg;
    const showProgress = shouldShowQueueProgress(st);
    const animateProgress = st === "uploading_secondary";
    const subtitleText = buildQueueSubtitleText(job);
    const metaHtml = "";

    const btns = [];
    const canUploadNow = sec.can_upload_now !== undefined
        ? Boolean(sec.can_upload_now)
        : ((st === "waiting_secondary" && !sec.force_immediate) || st === "paused_secondary");

    if (st === "waiting_secondary") {
        if (canUploadNow) {
            btns.push(`<button type="button" class="queue-upload-now-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "upload_now" ? "Starte…" : "Jetzt hochladen"}</button>`);
        }
        btns.push(`<button type="button" class="queue-pause-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "pause" ? "Pausiere…" : "Pausieren"}</button>`);
        btns.push(`<button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>`);
    } else if (st === "uploading_secondary") {
        btns.push(`<button type="button" class="queue-pause-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "pause" ? "Pausiere…" : "Pausieren"}</button>`);
        btns.push(`<button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>`);
    } else if (st === "pausing_secondary") {
        btns.push(`<button type="button" class="queue-resume-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "resume" ? "Setze fort…" : "Fortsetzen"}</button>`);
        btns.push(`<button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>`);
    } else if (st === "paused_secondary") {
        if (canUploadNow) {
            btns.push(`<button type="button" class="queue-upload-now-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "upload_now" ? "Starte…" : "Jetzt hochladen"}</button>`);
        }
        btns.push(`<button type="button" class="queue-resume-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "resume" ? "Setze fort…" : "Fortsetzen"}</button>`);
        btns.push(`<button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>`);
    } else if (st === "auth_required") {
        btns.push(`<button type="button" class="queue-retry-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "retry" ? "Einreihen…" : "Upload wiederholen"}</button>`);
        btns.push(`<button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>`);
    }

    const actionsHtml = btns.length > 0 ? `<div class="queue-card-actions">${btns.join("")}</div>` : "";
    return {
        tone,
        badgeLabel,
        badgeSvg,
        subtitleText,
        statusColor,
        statusLabel,
        icon,
        showProgress,
        animateProgress,
        metaHtml,
        actionsHtml,
    };
}

export function renderQueueSecondaryBar(containerEl, secondaryLane, jobs, {
    busyAction = "",
    errorText = "",
    onTogglePause,
    onUploadAll,
    onOpenSettings,
    escapeHtml = escapeText,
} = {}) {
    if (!containerEl) return;
    const list = Array.isArray(jobs) ? jobs : [];
    const hasSecondaryJobs = list.some((j) => j && isSecondaryJobStatus(j.status));
    if (!secondaryLane && !hasSecondaryJobs) {
        containerEl.classList?.add?.("hidden");
        containerEl.innerHTML = "";
        return;
    }

    const lane = secondaryLane && typeof secondaryLane === "object" ? secondaryLane : {};
    const cfg = normalizeSecondaryUploadSettings(lane);
    const waitingCount = lane.waiting_count !== undefined
        ? Number(lane.waiting_count)
        : list.filter((j) => j && j.status === "waiting_secondary").length;
    const uploadingCount = lane.uploading_count !== undefined
        ? Number(lane.uploading_count)
        : list.filter((j) => j && isActiveSecondaryUploadStatus(j.status)).length;
    const authRequiredCount = lane.auth_required_count !== undefined
        ? Number(lane.auth_required_count)
        : list.filter((j) => j && j.status === "auth_required").length;
    const canUploadAny = Array.isArray(jobs) && jobs.length > 0
        ? list.some((j) => j && j.status === "waiting_secondary" && !(j.secondary && j.secondary.force_immediate) && (!j.secondary || j.secondary.can_upload_now !== false))
        : waitingCount > 0;

    const nextWinLabel = String(lane.next_window_label || "").trim();
    const modeLabel = formatSecondaryUploadModeSummary({ ...cfg, paused: false });
    const countParts = [];
    countParts.push(`${waitingCount} wartend`);
    if (uploadingCount > 0) countParts.push(`${uploadingCount} aktiv`);
    if (authRequiredCount > 0) countParts.push(`${authRequiredCount} Anmeldung nötig`);

    const pauseBtnLabel = busyAction === "pause"
        ? (cfg.paused ? "Setze fort…" : "Pausiere…")
        : (cfg.paused ? "Uploads fortsetzen" : "Uploads pausieren");
    const uploadAllLabel = busyAction === "upload_all" ? "Starte…" : "Alle jetzt starten";
    const pauseDisabled = busyAction ? " disabled" : "";
    const uploadAllDisabled = (busyAction || !canUploadAny) ? " disabled" : "";

    const pausedChip = cfg.paused ? `<span class="mw-queue-sec-chip mw-queue-sec-chip-paused">Pausiert</span>` : "";
    const authChip = authRequiredCount > 0
        ? `<span class="mw-queue-sec-chip mw-queue-sec-chip-alert">Anmeldung erforderlich</span>`
        : "";
    const windowNote = (cfg.mode === "window" && nextWinLabel)
        ? `<span class="mw-queue-sec-window">${escapeHtml(nextWinLabel)}</span>`
        : "";
    const errHtml = errorText
        ? `<div id="queue-secondary-bar-error" class="mw-queue-sec-error" role="alert">${escapeHtml(errorText)}</div>`
        : `<div id="queue-secondary-bar-error" class="mw-queue-sec-error hidden" role="alert"></div>`;

    containerEl.classList?.remove?.("hidden");
    containerEl.innerHTML = `
        <div class="mw-queue-sec-top">
            <div class="mw-queue-sec-summary">
                <span class="mw-queue-sec-title">Sekundäres Speicherziel: ${escapeHtml(modeLabel)}</span>
                ${pausedChip}${authChip}
            </div>
            <div class="mw-queue-sec-meta">
                <span>${escapeHtml(countParts.join(" · "))}</span>
                ${windowNote}
            </div>
        </div>
        <div class="mw-queue-sec-actions">
            <button type="button" id="btn-queue-secondary-toggle-pause" class="btn btn-secondary btn-xs mw-queue-sec-btn"${pauseDisabled}>${escapeHtml(pauseBtnLabel)}</button>
            <button type="button" id="btn-queue-secondary-upload-all" class="btn btn-secondary btn-xs mw-queue-sec-btn"${uploadAllDisabled}>${escapeHtml(uploadAllLabel)}</button>
            <button type="button" id="btn-queue-secondary-settings" class="mw-queue-sec-link" data-jump-secondary-settings="1">Einstellungen</button>
        </div>
        ${errHtml}
    `;

    const pauseBtn = containerEl.querySelector?.("#btn-queue-secondary-toggle-pause");
    if (pauseBtn && typeof onTogglePause === "function") {
        pauseBtn.addEventListener("click", () => onTogglePause(!cfg.paused));
    }
    const uploadAllBtn = containerEl.querySelector?.("#btn-queue-secondary-upload-all");
    if (uploadAllBtn && typeof onUploadAll === "function") {
        uploadAllBtn.addEventListener("click", () => onUploadAll());
    }
    const settingsBtn = containerEl.querySelector?.("#btn-queue-secondary-settings");
    if (settingsBtn && typeof onOpenSettings === "function") {
        settingsBtn.addEventListener("click", () => onOpenSettings());
    }
}
