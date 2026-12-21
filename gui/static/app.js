import { applyTheme } from './js/theme.js?v=156';
import { cleanSeriesName } from './js/utils.js?v=156';
import { formatBytes } from './js/format.js?v=156';
import { guessSeasonAndEpisode, guessEpisodeNumber, cleanFilenameForManualTitle } from './js/parse.js?v=156';
import { osBasename, formatFskLabel } from './js/fsk_batch.js?v=156';
import { fetchStats, fetchSmartInboxSuggestions } from './js/welcome.js?v=156';
import { loadConversionRecommendations, triggerQualityHintUpdates } from './js/intelligence.js?v=156';
import { updateMwDataPanel, prepareSeriesPayload } from './js/nfo_ui.js?v=156';
import { setupMaskedInput, setMaskedInputValue, validateAllMaskedFields } from './js/masked_input.js?v=156';
import { initFilmWizard, openFilmWizard } from './js/film_wizard.js?v=156';
import {
    renderNfoEditor,
    buildMovieNfoOverrides,
    buildWizardMovieOverrides,
    normalizeFsk,
    parseGenres,
    buildFskLookupUrl,
    syncFskLookupAnchor,
    renderCollectionsPicker,
    openCollectionsManageDialog,
    normalizeCollectionsSelection,
    collectionsListsEqual,
} from './js/nfo_editor.js?v=156';
import { renderPreviewData, collectPreviewSelection } from './js/preview_render.js?v=156';

// ==========================================================================
// AUTHENTICATION & CSRF WRAPPER
// ==========================================================================
const originalFetch = window.fetch;
window.fetch = async function (resource, options = {}) {
    options.headers = options.headers || {};

    const csrfToken = getCookie('mw_csrf_token');
    const method = (options.method || 'GET').toUpperCase();
    if (csrfToken && ['POST', 'PUT', 'DELETE'].includes(method)) {
        if (!(options.headers instanceof Headers)) {
            options.headers['X-CSRF-Token'] = csrfToken;
        } else {
            options.headers.set('X-CSRF-Token', csrfToken);
        }
    }

    const response = await originalFetch(resource, options);

    if (response.status === 401 && !resource.toString().includes('/api/auth/status')) {
        showLoginScreen();
    }

    return response;
};

function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
}

function showLoginScreen() {
    const screen = document.getElementById('login-screen');
    if (screen) {
        screen.classList.remove('hidden');
        const pwInput = document.getElementById('login-password');
        if (pwInput) pwInput.focus();
    }
}

function hideLoginScreen() {
    const screen = document.getElementById('login-screen');
    if (screen) {
        screen.classList.add('hidden');
    }
}

// ==========================================================================
// ROADMAP #112: Sammlungen (Serien-Ansicht & NFO-Agent, vm-Harness-sicher)
// ==========================================================================
let seriesCollectionsPicker = null;
let seriesOriginalCollections = [];
let seriesSelectedCollections = [];
let nfoAgentCollectionsPicker = null;
let nfoAgentOriginalCollections = [];
let nfoAgentSelectedCollections = [];

function normalizeCollectionsListSafe(rawList) {
    if (typeof normalizeCollectionsSelection === "function") {
        return normalizeCollectionsSelection(rawList);
    }
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of rawList) {
        const name = String(typeof entry === "string" ? entry : (entry?.name ?? "")).replace(/[\x00-\x1f\x7f]/g, "").trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const rawId = typeof entry === "object" && entry ? (entry.tmdb_collection_id ?? entry.tmdbcolid ?? null) : null;
        const tmdbId = rawId !== null && rawId !== undefined && /^\d{1,12}$/.test(String(rawId).trim()) ? String(rawId).trim() : null;
        out.push({ name, tmdb_collection_id: tmdbId });
    }
    return out;
}

function areCollectionsListsEqualSafe(a, b) {
    if (typeof collectionsListsEqual === "function") {
        return collectionsListsEqual(a, b);
    }
    const na = normalizeCollectionsListSafe(a);
    const nb = normalizeCollectionsListSafe(b);
    if (na.length !== nb.length) return false;
    return na.every((it, idx) => (
        it.name.toLowerCase() === nb[idx].name.toLowerCase()
        && (it.tmdb_collection_id || null) === (nb[idx].tmdb_collection_id || null)
    ));
}

function formatCollectionsForOverride(list) {
    return normalizeCollectionsListSafe(list).map((c) => (
        c.tmdb_collection_id
            ? { name: c.name, tmdb_collection_id: c.tmdb_collection_id }
            : { name: c.name }
    ));
}

function applyPickerMatchContextSafe(picker, meta, { mediaType = "movie", title = "", plot = "", filename = "", fallbackPrefix = "" } = {}) {
    if (!picker || typeof picker.setMatchContext !== "function") return;
    if (!meta) { picker.setMatchContext(null); return; }
    const sp = (typeof meta.showcase_prefix === "string" && meta.showcase_prefix.trim())
        ? meta.showcase_prefix.trim()
        : ((typeof meta.detected_collection_prefix === "string" && meta.detected_collection_prefix.trim())
            ? meta.detected_collection_prefix.trim()
            : (fallbackPrefix || ""));
    const kws = Array.isArray(meta.keywords) ? meta.keywords : [];
    if (!meta.collection_suggestions && kws.length === 0 && !sp) { picker.setMatchContext(null); return; }
    const genres = Array.isArray(meta.genres)
        ? meta.genres
        : (Array.isArray(meta.metadata_genres) ? meta.metadata_genres : []);
    picker.setMatchContext({
        suggestions: meta.collection_suggestions || null,
        title: title || meta.title || meta.name || "",
        plot: plot || meta.plot || "",
        title_en: meta.title_en || "",
        plot_en: meta.plot_en || "",
        media_type: mediaType,
        keywords: kws,
        genres,
        filename: filename || "",
        showcase_prefix: sp,
    });
}

function ensureSeriesCollectionsPicker() {
    if (typeof renderCollectionsPicker !== "function") return null;
    const container = document.getElementById("series-collections-container");
    if (!container) return null;
    if (seriesCollectionsPicker && seriesCollectionsPicker.container === container) {
        return seriesCollectionsPicker;
    }
    seriesCollectionsPicker = renderCollectionsPicker(container, {
        idPrefix: "series",
        initialCollections: seriesSelectedCollections,
        showManageButton: true,
        onManageClick: () => {
            if (typeof openCollectionsManageDialog === "function") {
                openCollectionsManageDialog({ document });
            }
        },
        onChange: (nextSelected) => {
            seriesSelectedCollections = normalizeCollectionsListSafe(nextSelected);
        },
    });
    return seriesCollectionsPicker;
}

function setSeriesCollectionsState(rawCollections, { asBaseline = true } = {}) {
    const normalized = normalizeCollectionsListSafe(rawCollections);
    seriesSelectedCollections = normalized.map((c) => ({ ...c }));
    if (asBaseline) {
        seriesOriginalCollections = normalized.map((c) => ({ ...c }));
    }
    const picker = ensureSeriesCollectionsPicker();
    if (picker && typeof picker.setSelected === "function") {
        picker.setSelected(normalized, { silent: true });
    }
    return seriesSelectedCollections;
}

function ensureNfoAgentCollectionsPicker() {
    if (typeof renderCollectionsPicker !== "function") return null;
    const container = document.getElementById("nfo-agent-collections-container");
    if (!container) return null;
    if (nfoAgentCollectionsPicker && nfoAgentCollectionsPicker.container === container) {
        return nfoAgentCollectionsPicker;
    }
    nfoAgentCollectionsPicker = renderCollectionsPicker(container, {
        idPrefix: "nfo-agent",
        initialCollections: nfoAgentSelectedCollections,
        showManageButton: true,
        onManageClick: () => {
            if (typeof openCollectionsManageDialog === "function") {
                openCollectionsManageDialog({ document });
            }
        },
        onChange: (nextSelected) => {
            nfoAgentSelectedCollections = normalizeCollectionsListSafe(nextSelected);
        },
    });
    return nfoAgentCollectionsPicker;
}

function setNfoAgentCollectionsState(rawCollections, { asBaseline = true } = {}) {
    const normalized = normalizeCollectionsListSafe(rawCollections);
    nfoAgentSelectedCollections = normalized.map((c) => ({ ...c }));
    if (asBaseline) {
        nfoAgentOriginalCollections = normalized.map((c) => ({ ...c }));
    }
    const picker = ensureNfoAgentCollectionsPicker();
    if (picker && typeof picker.setSelected === "function") {
        picker.setSelected(normalized, { silent: true });
    }
    return nfoAgentSelectedCollections;
}

function syncNfoAgentCollectionsVisibility() {
    const host = document.getElementById("nfo-agent-collections-container");
    if (!host) return;
    const mediaType = document.getElementById("nfo-agent-media-type")?.value;
    const mode = typeof nfoAgentEditContext !== "undefined" && nfoAgentEditContext ? nfoAgentEditContext.mode : "full";
    const show = mediaType === "movie" || mode === "series" || mode === "full";
    if (host.classList && typeof host.classList.toggle === "function") {
        host.classList.toggle("hidden", !show);
    }
    if (host.style) {
        host.style.display = show ? "" : "none";
    }
}

let appAuthRequired = null;

async function checkAuthStatus() {
    try {
        const response = await originalFetch('/api/auth/status');
        const data = await response.json();
        appAuthRequired = Boolean(data.auth_required);
        updateEmbyPasswordHint();

        const statusText = document.getElementById('settings-password-status-text');
        const currentPwGroup = document.getElementById('settings-current-password-group');
        const logoutArea = document.getElementById('settings-logout-area');
        const sidebarLogout = document.getElementById('btn-sidebar-logout');

        if (data.auth_required) {
            if (statusText) {
                statusText.textContent = "Geschützt (Passwort aktiv)";
                statusText.style.color = "#10b981";
            }
            if (currentPwGroup) {
                currentPwGroup.classList.remove('hidden');
            }
            if (logoutArea) {
                logoutArea.classList.remove('hidden');
            }
            if (sidebarLogout) {
                sidebarLogout.classList.remove('hidden');
            }

            if (!data.authenticated) {
                showLoginScreen();
                return false;
            }
        } else {
            if (statusText) {
                statusText.textContent = "Ungeschützt (Kein Passwort gesetzt)";
                statusText.style.color = "#ef4444";
            }
            if (currentPwGroup) {
                currentPwGroup.classList.add('hidden');
            }
            if (logoutArea) {
                logoutArea.classList.add('hidden');
            }
            if (sidebarLogout) {
                sidebarLogout.classList.add('hidden');
            }
        }
        hideLoginScreen();
        return true;
    } catch (e) {
        console.error("Error checking auth status:", e);
        return true;
    }
}

async function handleLoginSubmit(event) {
    event.preventDefault();
    const passwordInput = document.getElementById('login-password');
    const password = passwordInput.value;
    const errorMsg = document.getElementById('login-error-message');

    if (errorMsg) errorMsg.classList.add('hidden');

    try {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: password })
        });

        const data = await response.json();

        if (response.status === 200 && data.status === 'success') {
            hideLoginScreen();
            passwordInput.value = '';
            window.location.reload();
        } else {
            if (errorMsg) {
                errorMsg.textContent = data.message || "Ungültiges Passwort.";
                errorMsg.classList.remove('hidden');
            }
        }
    } catch (e) {
        console.error("Login error:", e);
        if (errorMsg) {
            errorMsg.textContent = "Netzwerkfehler beim Anmelden.";
            errorMsg.classList.remove('hidden');
        }
    }
}

async function handlePasswordUpdate() {
    const currentPasswordInput = document.getElementById('settings-current-password');
    const newPasswordInput = document.getElementById('settings-new-password');
    const errorMsg = document.getElementById('settings-password-error-message');
    const successMsg = document.getElementById('settings-password-success-message');

    if (errorMsg) errorMsg.classList.add('hidden');
    if (successMsg) successMsg.classList.add('hidden');

    const current_password = currentPasswordInput ? currentPasswordInput.value : '';
    const new_password = newPasswordInput ? newPasswordInput.value : '';

    try {
        const response = await fetch('/api/settings/password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                current_password: current_password,
                new_password: new_password
            })
        });

        const data = await response.json();

        if (response.status === 200) {
            if (successMsg) {
                successMsg.textContent = data.message || "Passwort erfolgreich aktualisiert.";
                successMsg.classList.remove('hidden');
            }
            if (currentPasswordInput) currentPasswordInput.value = '';
            if (newPasswordInput) newPasswordInput.value = '';

            checkAuthStatus();
        } else {
            if (errorMsg) {
                errorMsg.textContent = data.message || "Fehler beim Aktualisieren des Passworts.";
                errorMsg.classList.remove('hidden');
            }
        }
    } catch (e) {
        console.error("Password update error:", e);
        if (errorMsg) {
            errorMsg.textContent = "Netzwerkfehler.";
            errorMsg.classList.remove('hidden');
        }
    }
}

async function handleLogout() {
    try {
        const response = await fetch('/api/auth/logout', {
            method: 'POST'
        });
        if (response.ok) {
            window.location.reload();
        } else {
            alert("Fehler beim Abmelden.");
        }
    } catch (e) {
        console.error("Logout error:", e);
        alert("Netzwerkfehler beim Abmelden.");
    }
}

window.handleLogout = handleLogout;

window.handleLoginSubmit = handleLoginSubmit;
window.handlePasswordUpdate = handlePasswordUpdate;
window.checkAuthStatus = checkAuthStatus;

// ==========================================================================
// STATE MANAGEMENT
// ==========================================================================
let currentProject = "";
let projectFiles = [];
let currentProjectIsDoku = false;
let currentProjectSuggestedQuery = "";
let scanProjectSeq = 0;
let currentScannedProject = "";
let currentScannedIsSingleFile = false;
let currentScannedVideoFilenames = [];
let currentScannedHasInefficientVideo = false;
let currentScannedCodecKnown = false;
let currentScannedLocalMetadata = null;
let currentScannedFileDurationSeconds = null;
let currentScannedDetectedCollectionPrefix = null;
let currentProjectHasInefficientVideo = false;
let currentProjectCodecKnown = false;
let currentShowProfileAutoH265 = null;
let isApplyingSmartConversion = false;
const INBOX_VIDEO_EXT_RE = /\.(mp4|mkv|avi|webm|mov|m4v|3gp|ts|m2ts|flv|wmv)$/i;
let selectedShow = null;
let selectedMovie = null;
let episodesData = {}; // maps episode number (string) to title/info
let fetchedEpisodeMetadataCache = {}; // caches fetched episode metadata: provider_showid_season_episode -> {title, plot, aired}
let eventSource = null;
let isManualMovieMode = false;
let isManualSeriesMode = false;
let allLocalProfiles = [];
let selectShowRequestId = 0;
let detectExistingSeriesRequestId = 0;

function escapeHTML(str) {
    if (str === null || str === undefined) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function isOpenLocalFolderEnabled() {
    return Boolean(window.AppCapabilities && window.AppCapabilities.capabilities && window.AppCapabilities.capabilities.open_local_folder);
}

function normalizePickerPath(rawPath) {
    if (typeof rawPath !== "string") return "";
    const trimmed = rawPath.trim();
    if (!trimmed) return "";
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
        return trimmed.replace(/\/+$/, "");
    }
    return trimmed.replace(/\/+/g, "/").replace(/\/+$/, "") || "/";
}

function isPathWithinRoot(candidatePath, rootPath) {
    const normCandidate = normalizePickerPath(candidatePath);
    const normRoot = normalizePickerPath(rootPath);
    if (!normCandidate.startsWith("/") || !normRoot.startsWith("/")) return false;
    if (normRoot === "/") return true;
    return normCandidate === normRoot || normCandidate.startsWith(normRoot + "/");
}

function getParentPickerPath(normPath) {
    const p = normalizePickerPath(normPath);
    if (!p || p === "/") return "/";
    const idx = p.lastIndexOf("/");
    return idx <= 0 ? "/" : p.slice(0, idx);
}

function findLongestMatchingRoot(candidatePath, roots) {
    const normCandidate = normalizePickerPath(candidatePath);
    if (!normCandidate || !Array.isArray(roots)) return null;
    let best = null;
    for (const r of roots) {
        if (!r || !r.path) continue;
        const normRoot = normalizePickerPath(r.path);
        if (isPathWithinRoot(normCandidate, normRoot)) {
            if (!best || normRoot.length > normalizePickerPath(best.path).length) {
                best = r;
            }
        }
    }
    return best;
}

function classifyStorageTarget(target) {
    if (!target || typeof target !== "object") return "nas";
    const tType = String(target.type || "").trim().toLowerCase();
    const tId = String(target.id || "").trim().toLowerCase();
    if (tType === "pcloud" || tType === "cloud") return "cloud";
    if (tType === "nas" || tType === "local") return "nas";
    const hasRclone = Boolean(String(target.rclone_remote || "").trim());
    const hasRoot = Boolean(String(target.root_path || target.path || "").trim());
    if (tId === "pcloud" || (tId !== "nas" && hasRclone && !hasRoot)) return "cloud";
    return "nas";
}

function isBrowsableStorageTarget(t, openLocalEnabled = isOpenLocalFolderEnabled()) {
    if (!t || typeof t !== "object" || t.enabled === false) return false;
    const norm = normalizePickerPath(t.root_path || t.path || "");
    if (!norm.startsWith("/") || norm === "/") return false;
    const isCloud = classifyStorageTarget(t) === "cloud";
    if (!openLocalEnabled && isCloud) return false;
    return true;
}

function getPrimaryNasRoot(settings = currentSettings, openLocalEnabled = isOpenLocalFolderEnabled()) {
    const targets = Array.isArray(settings?.storage_targets) ? settings.storage_targets : [];
    const nasTarget = targets.find(t => isBrowsableStorageTarget(t, openLocalEnabled) && (t.id === "nas" || classifyStorageTarget(t) === "nas"))
        || targets.find(t => isBrowsableStorageTarget(t, openLocalEnabled));
    if (nasTarget) {
        return normalizePickerPath(nasTarget.root_path || nasTarget.path || "");
    }
    const fallback = normalizePickerPath(settings?.nas_root || "");
    return (fallback.startsWith("/") && fallback !== "/") ? fallback : "";
}

let cachedMountedRoots = [];
let mountedRootsLoaded = false;
let mountedRootsFetchPromise = null;

function mergePickerRoots(configuredRoots, mountedRoots) {
    const merged = [];
    const seen = new Map();
    const dockerMountPaths = new Set(
        (Array.isArray(mountedRoots) ? mountedRoots : [])
            .filter(r => r && r.source === "docker_mount" && r.path)
            .map(r => normalizePickerPath(r.path))
    );
    (Array.isArray(configuredRoots) ? configuredRoots : []).forEach((r) => {
        const norm = normalizePickerPath(r?.path);
        if (!norm.startsWith("/") || norm === "/" || seen.has(norm)) return;
        const entry = { ...r, path: norm, isDockerMount: dockerMountPaths.has(norm) };
        seen.set(norm, entry);
        merged.push(entry);
    });
    (Array.isArray(mountedRoots) ? mountedRoots : []).forEach((r, idx) => {
        const norm = normalizePickerPath(r?.path);
        if (!norm.startsWith("/") || norm === "/") return;
        if (seen.has(norm)) {
            if (r.source === "docker_mount") seen.get(norm).isDockerMount = true;
            return;
        }
        const label = String(r.label || norm.split("/").pop() || norm);
        const entry = {
            id: "mount-" + idx,
            label,
            path: norm,
            source: r.source || "docker_mount",
            isDockerMount: (r.source || "docker_mount") === "docker_mount",
        };
        seen.set(norm, entry);
        merged.push(entry);
    });
    return merged;
}

async function loadMountedRoots({ force = false } = {}) {
    if (isOpenLocalFolderEnabled()) {
        renderMountedRootsZone();
        return [];
    }
    if (!force && mountedRootsLoaded) {
        renderMountedRootsZone();
        return cachedMountedRoots;
    }
    if (!force && mountedRootsFetchPromise) {
        return mountedRootsFetchPromise;
    }
    mountedRootsFetchPromise = (async () => {
        try {
            const response = await fetch("/api/system/mounted-roots");
            if (response && response.ok) {
                const data = await response.json();
                const roots = Array.isArray(data?.roots) ? data.roots : [];
                cachedMountedRoots = roots
                    .filter(r => r && typeof r.path === "string" && normalizePickerPath(r.path).startsWith("/"))
                    .map(r => ({ ...r, path: normalizePickerPath(r.path) }));
                mountedRootsLoaded = true;
            }
        } catch (err) {
            console.warn("Konnte eingebundene App-Laufwerke nicht laden:", err);
        } finally {
            mountedRootsFetchPromise = null;
            renderMountedRootsZone();
        }
        return cachedMountedRoots;
    })();
    return mountedRootsFetchPromise;
}

function getConfiguredPickerRoots(settings = currentSettings, openLocalEnabled = isOpenLocalFolderEnabled()) {
    const roots = [];
    const seenPaths = new Set();
    const addRoot = (id, label, raw) => {
        const norm = normalizePickerPath(raw);
        if (!norm.startsWith("/") || norm === "/" || seenPaths.has(norm)) return;
        seenPaths.add(norm);
        roots.push({ id, label, path: norm });
    };
    if (!settings || typeof settings !== "object") return roots;

    addRoot("inbox", "Input-Ordner", settings.inbox_dir);
    addRoot("outbox", "Output-Ordner", settings.outbox_dir);

    if (Array.isArray(settings.storage_targets)) {
        settings.storage_targets.forEach((t, idx) => {
            if (!isBrowsableStorageTarget(t, openLocalEnabled)) return;
            const rawPath = t.root_path || t.path || "";
            const label = String(t.name || (t.id === "nas" ? "NAS" : (t.id || "Speicherziel")));
            addRoot("target-" + String(t.id || idx), label, rawPath);
        });
    }

    addRoot("nas-root", "NAS", settings.nas_root);

    if (Array.isArray(settings.import_sources)) {
        settings.import_sources.forEach((src, idx) => {
            const rawPath = typeof src === "string" ? src : src?.path;
            const norm = normalizePickerPath(rawPath);
            if (!norm.startsWith("/") || norm === "/") return;
            const base = norm.split("/").pop() || norm;
            addRoot("import-" + idx, "Import: " + base, norm);
        });
    }

    if (Array.isArray(settings.local_download_folders)) {
        settings.local_download_folders.forEach((f, idx) => {
            const obj = typeof f === "string" ? { path: f } : f;
            const norm = normalizePickerPath(obj?.path);
            if (!norm.startsWith("/") || norm === "/") return;
            const base = norm.split("/").pop() || norm;
            const label = String((obj && obj.name) || ("Download: " + base));
            addRoot("local-" + idx, label, norm);
        });
    }

    return roots;
}

function isSingleFileInboxProject(projName) {
    if (!projName || typeof projName !== "string") return false;
    const items = Array.from(document.querySelectorAll(".project-item") || []);
    const matchEl = items.find(el => el && el.dataset && el.dataset.project === projName);
    if (matchEl && matchEl.dataset.isDir !== undefined) {
        return matchEl.dataset.isDir === "false";
    }
    const rawHit = (Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [])
        .find(it => it && !it.is_group && it.project === projName);
    if (rawHit && rawHit.is_dir !== undefined) {
        return !Boolean(rawHit.is_dir);
    }
    return INBOX_VIDEO_EXT_RE.test(String(projName || ""));
}

function debounce(func, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

const qualityInfoCache = {};
const lastQualityRequestIds = {};
function updateQualityIndicator(quality, valElId) {
    const el = document.getElementById(valElId);
    if (!el) return;

    const qVal = parseInt(quality, 10);
    if (isNaN(qVal)) {
        el.textContent = quality;
        return;
    }

    // Immer sofort die Request-ID für dieses Element erhöhen, um ältere Inflight-Requests zu entwerten
    const requestId = (lastQualityRequestIds[valElId] || 0) + 1;
    lastQualityRequestIds[valElId] = requestId;

    if (qualityInfoCache[qVal]) {
        el.textContent = `${qVal} (${qualityInfoCache[qVal]})`;
        return;
    }

    el.textContent = qVal; // Sofortiger Fallback

    fetch(`/api/system/quality-info?quality=${qVal}`)
        .then(res => {
            if (!res.ok) throw new Error("API error");
            return res.json();
        })
        .then(data => {
            if (requestId !== lastQualityRequestIds[valElId]) return; // Veralteten Request verwerfen
            if (data && data.param_name && data.param_value !== undefined) {
                const text = `${data.param_name} ${data.param_value}`;
                qualityInfoCache[qVal] = text;
                el.textContent = `${qVal} (${text})`;
            }
        })
        .catch(err => {
            console.error("Fehler beim Laden des Qualitäts-Mappings:", err);
        });
}

function getCatIdBySub(sub, fallbackId) {
    const cats = (typeof currentSettings !== "undefined" && currentSettings.sync_categories) || [];
    const found = cats.find(c => c.nas_sub === sub);
    return found ? found.id : fallbackId;
}

// ==========================================================================
// NAS SEASONS INFO
// ==========================================================================
async function fetchNasSeasons(requestId = null) {
    const targetRequestId = requestId !== null ? requestId : selectShowRequestId;
    const folderInput = document.getElementById("series-nas-folder-override");
    const destSelect = document.getElementById("series-nas-destination");
    const infoContainer = document.getElementById("selected-show-nas-seasons-info");
    if (!infoContainer) return;

    const folderName = folderInput ? folderInput.value.trim() : "";
    if (!folderName) {
        infoContainer.innerHTML = "";
        return;
    }

    const destId = destSelect ? destSelect.value : "";
    infoContainer.innerHTML = '<span style="color:var(--text-muted); font-style:italic;">Lade Staffelinfo vom NAS...</span>';

    let url = `/api/nas-seasons?folder=${encodeURIComponent(folderName)}&destination_id=${encodeURIComponent(destId)}`;
    if (window.disableNasFuzzyMatch) {
        url += "&exact=1";
    }

    try {
        const res = await fetch(url);
        if (targetRequestId !== selectShowRequestId) return;
        if (!res.ok) throw new Error("Fehler beim Laden");
        const data = await res.json();
        if (targetRequestId !== selectShowRequestId) return;

        if (data.connected === false) {
            infoContainer.innerHTML = '<span style="color:var(--text-warning); font-size: 0.9em; display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="height:12px; width:12px; color:var(--text-warning);"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="12" y2="16"/><line x1="12" x2="12.01" y1="8" y2="8"/></svg>NAS offline (keine Staffelinfo verfügbar)</span>';
            return;
        }

        // 1. Check if the backend matched a different destination category
        if (data.matched_destination_id && destSelect && destSelect.value !== data.matched_destination_id) {
            window.isProgrammaticCategoryChange = true;
            try {
                destSelect.value = data.matched_destination_id;
                destSelect.dispatchEvent(new Event('change', { bubbles: true }));
                if (typeof appendConsoleLog === "function") {
                    appendConsoleLog(`[System]: Serie in anderer Kategorie gefunden. Kategorie auf '${destSelect.options[destSelect.selectedIndex].text}' geändert.`);
                }
            } finally {
                window.isProgrammaticCategoryChange = false;
            }
        }

        if (data.seasons && data.seasons.length > 0) {
            const badges = data.seasons.map(s => {
                const episodeText = s.episodes === 1 ? "1 Episode" : `${s.episodes} Episoden`;
                const sourceText = s.source ? ` [${s.source}]` : "";
                return `<span style="display:inline-block; padding:2px 8px; margin:2px 4px 2px 0; border-radius:var(--radius-sm); background:rgba(139,92,246,0.15); color:var(--accent); font-size:11px; font-weight:500;">${s.name} <span style='opacity:0.7'>(${episodeText})${sourceText}</span></span>`;
            }).join("");

            infoContainer.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; background: rgba(255, 179, 0, 0.05); padding: 8px; border-radius: 6px; border: 1px solid rgba(255, 179, 0, 0.2);">
                    <div>
                        <span style="font-size:11px; color:var(--text-muted);">Auf NAS vorhanden:</span><br>${badges}
                    </div>
                    <button class="btn btn-xs" style="background:var(--error); color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer; flex-shrink: 0;" onclick="clearNasOverride()" title="Falsche NAS-Zuordnung trennen und Serie als neu anlegen">✕ Falscher NAS-Ordner?</button>
                </div>
            `;

            // 2. Auto-check absolute numbering if only Staffel 1 exists
            if (data.seasons.length === 1 && !window.currentShowHasCustomProfile) {
                const sName = data.seasons[0].name.toLowerCase();
                if (sName === "staffel 1" || sName === "season 1") {
                    const absoluteCb = document.getElementById("series-option-absolute-numbering");
                    if (absoluteCb && !absoluteCb.checked) {
                        absoluteCb.checked = true;
                        absoluteCb.dispatchEvent(new Event('change', { bubbles: true }));
                        if (typeof appendConsoleLog === "function") {
                            appendConsoleLog("[System]: Nur Staffel 1 auf NAS gefunden. Absolute Nummerierung wurde automatisch aktiviert.");
                        }
                    }
                }
            }
        } else {
            infoContainer.innerHTML = '<span style="font-size:11px; color:var(--text-muted);"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--accent);"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/></svg>Keine Staffeln auf dem NAS gefunden.</span>';
        }
    } catch (e) {
        console.error("Error fetching NAS seasons:", e);
        infoContainer.innerHTML = "";
    }
}

// ==========================================================================
// INITIALIZATION
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
    // Check security authentication first
    checkAuthStatus();

    // Bind security settings button
    const btnUpdatePw = document.getElementById("btn-update-password");
    if (btnUpdatePw) {
        btnUpdatePw.addEventListener("click", handlePasswordUpdate);
    }

    // Bind logout buttons
    const btnLogout = document.getElementById("btn-logout");
    if (btnLogout) {
        btnLogout.addEventListener("click", handleLogout);
    }
    const btnSidebarLogout = document.getElementById("btn-sidebar-logout");
    if (btnSidebarLogout) {
        btnSidebarLogout.addEventListener("click", handleLogout);
    }

    // Apply theme from localStorage immediately to prevent flashes on load
    const savedTheme = localStorage.getItem("app_theme");
    if (savedTheme) {
        applyTheme(savedTheme);
    }

    loadCapabilities().then(() => {
        initViews();
        initConsole();
        initEventListeners();
        initQueue();

        // Load settings and status immediately
        loadSettings().then(() => {
            if (typeof loadDashboard === "function") {
                loadDashboard();
            }
            if (typeof loadHomeLibrarySummary === "function") {
                loadHomeLibrarySummary();
            }
            if (typeof refreshCleanupSuggestion === "function") {
                refreshCleanupSuggestion();
            }
        });
    });

    const themeSelect = document.getElementById("settings-app-theme");
    if (themeSelect) {
        let themeSaveController = null;
        let themeSavedTimer = null;
        themeSelect.addEventListener("change", async function() {
            const newTheme = this.value;
            applyTheme(newTheme);

            const themeError = document.getElementById("settings-app-theme-error");
            const themeSaved = document.getElementById("settings-app-theme-saved");
            if (themeError) {
                themeError.textContent = "";
                themeError.classList.add("hidden");
            }
            if (themeSaved) {
                themeSaved.classList.add("hidden");
            }

            // Auto-save setting to backend settings.json (snapshot-isolated against unsaved drafts)
            const baseSettings = (typeof savedSettingsSnapshot !== "undefined" && savedSettingsSnapshot) ? savedSettingsSnapshot : currentSettings;
            if (baseSettings) {
                if (themeSaveController) {
                    themeSaveController.abort();
                }
                themeSaveController = new AbortController();
                const signal = themeSaveController.signal;

                if (currentSettings) {
                    currentSettings.app_theme = newTheme;
                }
                try {
                    const keyFields = [
                        "tmdb_api_key",
                        "tvdb_api_key",
                        "emby_api_key",
                        "telegram_token",
                        "telegram_chat_id",
                        "whatsapp_apikey",
                        "whatsapp_phone"
                    ];
                    const payload = {
                        ...baseSettings,
                        app_theme: newTheme,
                        import_sources: (baseSettings.import_sources || []).filter(s => s.trim() !== ""),
                        sync_categories: (baseSettings.sync_categories || []).filter(c => c.id.trim() !== "" && c.name.trim() !== ""),
                        local_download_folders: (baseSettings.local_download_folders || []).filter(f => f.path && f.path.trim() !== "")
                    };
                    for (const k of keyFields) {
                        delete payload[k];
                    }
                    const response = await fetch("/api/settings", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify(payload),
                        signal: signal
                    });
                    if (!response.ok) {
                        console.error("Fehler beim automatischen Speichern des Themes:", response.status, response.statusText);
                        if (themeError) {
                            themeError.textContent = "Farbthema konnte nicht gespeichert werden.";
                            themeError.classList.remove("hidden");
                        }
                    } else {
                        if (typeof savedSettingsSnapshot !== "undefined" && savedSettingsSnapshot) {
                            savedSettingsSnapshot.app_theme = newTheme;
                        }
                        if (themeSaved) {
                            themeSaved.textContent = "✓ Gespeichert";
                            themeSaved.classList.remove("hidden");
                            if (themeSavedTimer) clearTimeout(themeSavedTimer);
                            themeSavedTimer = setTimeout(() => {
                                themeSaved.classList.add("hidden");
                            }, 1800);
                        }
                    }
                } catch (e) {
                    if (e && (e.name === "AbortError" || signal.aborted)) {
                        return;
                    }
                    console.error("Fehler beim automatischen Speichern des Themes:", e);
                    if (themeError) {
                        themeError.textContent = "Farbthema konnte nicht gespeichert werden.";
                        themeError.classList.remove("hidden");
                    }
                }
            }
        });
    }

    loadStatus();
    loadConversionRecommendations();
    initHealthDashboard();
    initDuplicateDashboard();
    initNormalizeTool();
    initNasRenamerTool();
    applyStorageTargetLabels();

    // Periodic status check (every 6 seconds)
    setInterval(loadStatus, 6000);

    setupNasFolderAutocomplete("series-nas-folder-override", "series-nas-folder-dropdown", "btn-load-nas-series", "series-nas-destination");

    // Register change listeners to update existing NAS seasons info
    const seriesNasDest = document.getElementById("series-nas-destination");
    if (seriesNasDest) {
        seriesNasDest.addEventListener("change", fetchNasSeasons);
    }
    const seriesOverrideInput = document.getElementById("series-nas-folder-override");
    if (seriesOverrideInput) {
        seriesOverrideInput.addEventListener("input", () => {
            window.nasFolderSelected = seriesOverrideInput.value;
        });
        seriesOverrideInput.addEventListener("change", () => {
            fetchNasSeasons();
            if (window.selectedShow) fetchEpisodes();
        });
    }

    // Automatically match pCloud destination with NAS destination
    if (seriesNasDest) {
        seriesNasDest.addEventListener("change", (e) => {
            if (window.isProgrammaticCategoryChange) return;
            const pcloudDest = document.getElementById("series-pcloud-destination");
            if (pcloudDest) {
                pcloudDest.value = e.target.value;
                pcloudDest.dispatchEvent(new Event('change', { bubbles: true }));
            }
        });
    }
    const movieNasDest = document.getElementById("movie-nas-destination");
    if (movieNasDest) {
        movieNasDest.addEventListener("change", (e) => {
            if (window.isProgrammaticCategoryChange) return;
            const pcloudDest = document.getElementById("movie-pcloud-destination");
            if (pcloudDest) {
                pcloudDest.value = e.target.value;
                pcloudDest.dispatchEvent(new Event('change', { bubbles: true }));
            }
        });
    }

    // Initialize Onboarding Wizard, FAQ navigation and Tooltips
    initOnboardingWizard();
    initTooltips();
});

// ==========================================================================
// ONBOARDING WIZARD & TOOLTIPS (PHASE 3)
// ==========================================================================
async function initOnboardingWizard() {
    const overlay = document.getElementById("onboarding-wizard-overlay");
    if (!overlay) return;

    try {
        const response = await fetch('/api/onboarding/status');
        if (response.ok) {
            const data = await response.json();
            if (data.onboarded) {
                overlay.classList.add("hidden");
                return;
            } else {
                overlay.classList.remove("hidden");
                loadOnboardingFields();
                if (!isOpenLocalFolderEnabled()) {
                    loadMountedRoots();
                }
            }
        }
    } catch (e) {
        console.error("Fehler beim Abrufen des Onboarding-Status:", e);
    }

    let currentStep = parseInt(localStorage.getItem('mw_onboarding_step') || '1');
    if (isNaN(currentStep) || currentStep < 1 || currentStep > 7) currentStep = 1;
    const totalSteps = 7;

    function showStep(stepNum) {
        document.querySelectorAll(".onboarding-step").forEach(step => {
            step.classList.add("hidden");
            step.classList.remove("active");
        });
        const targetStep = document.getElementById(`onboarding-step-${stepNum}`);
        if (targetStep) {
            targetStep.classList.remove("hidden");
            targetStep.classList.add("active");
        }

        document.querySelectorAll(".step-dot").forEach(dot => {
            const dStep = parseInt(dot.getAttribute("data-step"));
            dot.classList.remove("active", "completed");
            if (dStep === stepNum) {
                dot.classList.add("active");
            } else if (dStep < stepNum) {
                dot.classList.add("completed");
            }
        });

        currentStep = stepNum;
        localStorage.setItem('mw_onboarding_step', stepNum.toString());

        const resetBtn = document.getElementById("btn-onboarding-reset");
        if (resetBtn) {
            if (stepNum > 1) {
                resetBtn.classList.remove("hidden");
                resetBtn.style.display = "inline-block";
            } else {
                resetBtn.classList.add("hidden");
                resetBtn.style.display = "none";
            }
        }

        if (stepNum === 6) {
            checkOnboardingDependencies();
        }
    }

    const btnReset = document.getElementById("btn-onboarding-reset");
    if (btnReset) {
        btnReset.addEventListener("click", () => {
            if (confirm("Möchtest du das Onboarding wirklich von vorne beginnen? Bisherige Fortschritte werden zurückgesetzt.")) {
                localStorage.removeItem('mw_onboarding_step');
                showStep(1);
            }
        });
    }

    document.querySelectorAll(".btn-onboarding-prev").forEach(btn => {
        btn.addEventListener("click", () => {
            const target = parseInt(btn.getAttribute("data-target"));
            if (target >= 1 && target <= totalSteps) {
                showStep(target);
            }
        });
    });

    const btnNext1 = document.getElementById("btn-onboarding-next-1");
    if (btnNext1) {
        btnNext1.addEventListener("click", () => {
            showStep(2);
        });
    }

    const btnNext2 = document.getElementById("btn-onboarding-next-2");
    if (btnNext2) {
        btnNext2.addEventListener("click", async () => {
            const pwInput = document.getElementById("onboarding-password");
            const password = pwInput ? pwInput.value : "";

            if (password) {
                btnNext2.disabled = true;
                btnNext2.textContent = "Speichere...";
                try {
                    const res = await fetch('/api/onboarding/set-password', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ password: password })
                    });
                    const data = await res.json();
                    if (res.ok && data.status === 'success') {
                        document.cookie = `mw_csrf_token=${data.csrf_token}; path=/; SameSite=Strict`;
                        showStep(3);
                    } else {
                        alert("Fehler beim Speichern des Passworts: " + (data.error || "Unbekannter Fehler"));
                    }
                } catch (e) {
                    console.error("Error setting onboarding password:", e);
                    alert("Verbindungsfehler beim Passwort-Speichern.");
                } finally {
                    btnNext2.disabled = false;
                    btnNext2.textContent = "Weiter →";
                }
            } else {
                showStep(3);
            }
        });
    }

    const btnNext3 = document.getElementById("btn-onboarding-next-3");
    if (btnNext3) {
        btnNext3.addEventListener("click", async () => {
            const tmdbKey = document.getElementById("onboarding-tmdb-key")?.value.trim() || "";
            const tvdbKey = document.getElementById("onboarding-tvdb-key")?.value.trim() || "";
            if (tmdbKey || tvdbKey) {
                btnNext3.disabled = true;
                btnNext3.textContent = "Speichere...";
                try {
                    const keyPayload = {};
                    if (tmdbKey) keyPayload.TMDB_API_KEY = tmdbKey;
                    if (tvdbKey) keyPayload.TVDB_API_KEY = tvdbKey;

                    const res = await fetch('/api/keys', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(keyPayload)
                    });
                    if (res.ok) {
                        showStep(4);
                    } else {
                        const data = await res.json();
                        alert("Fehler beim Speichern des TMDB Keys: " + (data.error || "Unbekannter Fehler"));
                    }
                } catch (e) {
                    console.error("Error saving TMDB key:", e);
                    alert("Verbindungsfehler beim Speichern des Keys.");
                } finally {
                    btnNext3.disabled = false;
                    btnNext3.textContent = "Weiter →";
                }
            } else {
                showStep(4);
            }
        });
    }

    const bindOnboardingBrowse = (btnId, inputId, title) => {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        btn.addEventListener("click", async (e) => {
            e.preventDefault();
            const inputEl = document.getElementById(inputId);
            if (!isOpenLocalFolderEnabled()) {
                if (typeof window.openFolderPicker === "function") {
                    const startPath = (inputEl && inputEl.value.trim()) || "";
                    window.openFolderPicker(startPath, "", null, title, (selectedPath) => {
                        if (inputEl) {
                            inputEl.value = selectedPath;
                            inputEl.dispatchEvent(new Event("input", { bubbles: true }));
                        }
                    }, { multiRoot: true });
                }
                return;
            }
            try {
                const qs = inputEl && inputEl.value ? "?default_path=" + encodeURIComponent(inputEl.value) : "";
                const res = await fetch("/api/browse-folder" + qs);
                const data = await res.json();
                if (inputEl && (data.path || data.folder)) {
                    inputEl.value = data.path || data.folder;
                }
            } catch (err) {
                console.error("Onboarding browse error:", err);
            }
        });
    };
    bindOnboardingBrowse("btn-onboarding-browse-nas", "onboarding-nas-root", "Medien-Ordner im Container auswählen");
    bindOnboardingBrowse("btn-onboarding-browse-inbox", "onboarding-inbox-dir", "Inbox-Ordner auswählen");
    bindOnboardingBrowse("btn-onboarding-browse-outbox", "onboarding-outbox-dir", "Outbox-Ordner auswählen");

    const btnNext4 = document.getElementById("btn-onboarding-next-4");
    if (btnNext4) {
        btnNext4.addEventListener("click", async () => {
            const nasIp = document.getElementById("onboarding-nas-ip").value.trim();
            const nasShare = document.getElementById("onboarding-nas-share").value.trim();
            const nasRoot = document.getElementById("onboarding-nas-root").value.trim();
            const nasHostname = document.getElementById("onboarding-nas-hostname").value.trim();

            const storage_targets = [
                {
                    id: "nas",
                    type: "nas",
                    name: "NAS Server",
                    root_path: nasRoot,
                    nas_ip: nasIp,
                    nas_share: nasShare,
                    nas_hostname: nasHostname,
                    enabled: true
                }
            ];

            btnNext4.disabled = true;
            btnNext4.textContent = "Speichere...";
            try {
                const res = await fetch('/api/onboarding/setup-settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ storage_targets: storage_targets })
                });
                if (res.ok) {
                    showStep(5);
                } else {
                    const data = await res.json();
                    alert("Fehler beim Speichern der Speicherziele: " + (data.error || "Unbekannter Fehler"));
                }
            } catch (e) {
                console.error("Error saving storage targets:", e);
                alert("Verbindungsfehler.");
            } finally {
                btnNext4.disabled = false;
                btnNext4.textContent = "Weiter →";
            }
        });
    }

    const btnNext5 = document.getElementById("btn-onboarding-next-5");
    if (btnNext5) {
        btnNext5.addEventListener("click", async () => {
            const inboxDir = document.getElementById("onboarding-inbox-dir").value.trim();
            const outboxDir = document.getElementById("onboarding-outbox-dir").value.trim();
            const mediaServer = document.getElementById("onboarding-medienserver").value;

            if (!inboxDir || !outboxDir || !mediaServer) {
                alert("Bitte fülle alle Pflichtfelder aus (Inbox-Verzeichnis, Outbox-Verzeichnis, Medienserver).");
                return;
            }

            btnNext5.disabled = true;
            btnNext5.textContent = "Speichere...";
            try {
                const res = await fetch('/api/onboarding/setup-settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        inbox_dir: inboxDir,
                        outbox_dir: outboxDir,
                        media_server: mediaServer
                    })
                });
                if (res.ok) {
                    showStep(6);
                } else {
                    const data = await res.json();
                    alert("Fehler beim Speichern: " + (data.error || "Unbekannter Fehler"));
                }
            } catch (e) {
                console.error("Error saving paths:", e);
                alert("Verbindungsfehler.");
            } finally {
                btnNext5.disabled = false;
                btnNext5.textContent = "Weiter →";
            }
        });
    }

    const btnNext6 = document.getElementById("btn-onboarding-next-6");
    if (btnNext6) {
        btnNext6.addEventListener("click", () => {
            showStep(7);
        });
    }

    const btnFinish = document.getElementById("btn-onboarding-finish");
    if (btnFinish) {
        btnFinish.addEventListener("click", async () => {
            const telemetryChecked = document.getElementById("onboarding-telemetry").checked;
            btnFinish.disabled = true;
            btnFinish.textContent = "Schließe ab...";
            try {
                const res = await fetch('/api/onboarding/complete', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ telemetry_enabled: telemetryChecked })
                });
                if (res.ok) {
                    localStorage.removeItem('mw_onboarding_step');
                    overlay.classList.add("hidden");
                    window.location.reload();
                } else {
                    const data = await res.json();
                    alert("Fehler beim Abschließen des Setups: " + (data.error || "Unbekannter Fehler"));
                }
            } catch (e) {
                console.error("Error completing onboarding:", e);
                alert("Verbindungsfehler.");
            } finally {
                btnFinish.disabled = false;
                btnFinish.textContent = "Onboarding abschliessen";
            }
        });
    }

    const btnSkip = document.getElementById("btn-onboarding-skip");
    if (btnSkip) {
        btnSkip.addEventListener("click", async () => {
            if (!confirm("Bist du sicher, dass du das Onboarding überspringen möchtest? (Empfohlen nur für Experten)")) {
                return;
            }
            btnSkip.disabled = true;
            try {
                const res = await fetch('/api/onboarding/skip', { method: 'POST' });
                if (res.ok) {
                    localStorage.removeItem('mw_onboarding_step');
                    overlay.classList.add("hidden");
                    window.location.reload();
                } else {
                    const data = await res.json();
                    alert("Fehler beim Überspringen: " + (data.error || "Unbekannter Fehler"));
                }
            } catch (e) {
                console.error("Error skipping onboarding:", e);
                alert("Verbindungsfehler.");
            } finally {
                btnSkip.disabled = false;
            }
        });
    }

    const btnTestNas = document.getElementById("btn-onboarding-test-nas");
    if (btnTestNas) {
        btnTestNas.addEventListener("click", async () => {
            const nasIp = document.getElementById("onboarding-nas-ip").value.trim();
            const nasShare = document.getElementById("onboarding-nas-share").value.trim();
            const nasRoot = document.getElementById("onboarding-nas-root").value.trim();
            const nasHostname = document.getElementById("onboarding-nas-hostname").value.trim();
            const statusDiv = document.getElementById("onboarding-nas-test-status");

            if (window.AppCapabilities && window.AppCapabilities.runtime === "docker") {
                if (!nasRoot) {
                    if (statusDiv) {
                        statusDiv.textContent = "Bitte Einhängepfad (nasRoot) ausfüllen.";
                        statusDiv.style.color = "var(--danger)";
                    }
                    return;
                }
            } else {
                if (!nasIp || !nasShare || !nasRoot) {
                    if (statusDiv) {
                        statusDiv.textContent = "Bitte IP, Share und Einhängepfad ausfüllen.";
                        statusDiv.style.color = "var(--danger)";
                    }
                    return;
                }
            }

            if (statusDiv) {
                statusDiv.textContent = "Teste Verbindung...";
                statusDiv.style.color = "var(--text-muted)";
            }
            btnTestNas.disabled = true;

            try {
                const res = await fetch('/api/onboarding/test-nas-connection', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        nas_ip: nasIp,
                        nas_share: nasShare,
                        root_path: nasRoot,
                        nas_hostname: nasHostname
                    })
                });
                const data = await res.json();
                if (statusDiv) {
                    statusDiv.textContent = data.message;
                    statusDiv.style.color = data.ok ? "var(--success)" : "var(--danger)";
                }
            } catch (e) {
                console.error("Error testing NAS connection:", e);
                if (statusDiv) {
                    statusDiv.textContent = "Fehler bei der Verbindung zum Backend.";
                    statusDiv.style.color = "var(--danger)";
                }
            } finally {
                btnTestNas.disabled = false;
            }
        });
    }

    const newsletterToggle = document.getElementById("onboarding-newsletter-toggle");
    const newsletterContainer = document.getElementById("onboarding-newsletter-email-container");
    if (newsletterToggle && newsletterContainer) {
        newsletterToggle.addEventListener("change", () => {
            if (newsletterToggle.checked) {
                newsletterContainer.classList.remove("hidden");
            } else {
                newsletterContainer.classList.add("hidden");
            }
        });
    }

    const btnRegisterEmail = document.getElementById("btn-onboarding-register-email");
    if (btnRegisterEmail) {
        btnRegisterEmail.addEventListener("click", async () => {
            const emailInput = document.getElementById("onboarding-newsletter-email");
            const email = emailInput ? emailInput.value.trim() : "";
            const statusDiv = document.getElementById("onboarding-newsletter-status");

            if (!email) {
                if (statusDiv) {
                    statusDiv.textContent = "Bitte E-Mail-Adresse eingeben.";
                    statusDiv.style.color = "var(--danger)";
                }
                return;
            }

            if (statusDiv) {
                statusDiv.textContent = "Registriere...";
                statusDiv.style.color = "var(--text-muted)";
            }
            btnRegisterEmail.disabled = true;

            try {
                const res = await fetch('/api/onboarding/register-email', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: email })
                });
                const data = await res.json();
                if (res.ok) {
                    if (statusDiv) {
                        statusDiv.textContent = data.message || "Erfolgreich registriert!";
                        statusDiv.style.color = "var(--success)";
                    }
                    if (emailInput) emailInput.disabled = true;
                    btnRegisterEmail.disabled = true;
                } else {
                    if (statusDiv) {
                        statusDiv.textContent = data.error || "Fehler bei der Registrierung.";
                        statusDiv.style.color = "var(--danger)";
                    }
                    btnRegisterEmail.disabled = false;
                }
            } catch (e) {
                console.error("Error registering newsletter email:", e);
                if (statusDiv) {
                    statusDiv.textContent = "Verbindungsfehler.";
                    statusDiv.style.color = "var(--danger)";
                }
                btnRegisterEmail.disabled = false;
            }
        });
    }

    const btnCheckDeps = document.getElementById("btn-onboarding-check-deps");
    if (btnCheckDeps) {
        btnCheckDeps.addEventListener("click", checkOnboardingDependencies);
    }
}

async function loadOnboardingFields() {
    try {
        const keysRes = await fetch('/api/keys');
        if (keysRes.ok) {
            const keys = await keysRes.json();
            const tmdbInput = document.getElementById("onboarding-tmdb-key");
            if (tmdbInput && keys.TMDB_API_KEY && !keys.TMDB_API_KEY.includes("...")) {
                tmdbInput.value = keys.TMDB_API_KEY;
            }
            const tvdbInput = document.getElementById("onboarding-tvdb-key");
            if (tvdbInput && keys.TVDB_API_KEY && !keys.TVDB_API_KEY.includes("...")) {
                tvdbInput.value = keys.TVDB_API_KEY;
            }
        }
    } catch (e) {
        console.error("Error loading onboarding keys:", e);
    }
}

async function checkOnboardingDependencies() {
    const listContainer = document.getElementById("onboarding-dep-list");
    if (!listContainer) return;

    const renderOnboardingDepCard = (name, status) => {
        const statusLabels = {
            "missing": "Nicht installiert",
            "installed": "Bereit",
            "up_to_date": "Aktuell",
            "update_available": "Update verfügbar",
            "unknown": "Unbekannt"
        };
        const card = document.createElement("div");
        card.className = `dep-card status-${status}`;
        card.style.display = "flex";
        card.style.justifyContent = "space-between";
        card.style.alignItems = "center";
        card.style.padding = "10px 15px";
        card.style.background = "rgba(255,255,255,0.03)";
        card.style.border = "1px solid var(--border-light)";
        card.style.borderRadius = "var(--radius-sm)";
        card.style.marginBottom = "8px";

        const label = statusLabels[status] || status;
        const badgeColor = status === "missing" ? "var(--danger)" : "var(--success)";
        card.innerHTML = `
            <span style="font-weight: 600;">${name}</span>
            <span class="dep-badge" style="background: ${status === 'missing' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)'}; color: ${badgeColor}; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: 500;">${label}</span>
        `;
        listContainer.appendChild(card);
    };

    if (window.AppCapabilities && window.AppCapabilities.runtime === "docker") {
        listContainer.innerHTML = "";
        ["ffmpeg", "rclone"].forEach(name => renderOnboardingDepCard(name, "installed"));
        return;
    }

    listContainer.innerHTML = '<div style="text-align: center; padding: 20px; color: var(--text-muted);"><span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="animation: spin 1s linear infinite; height: 12px; width: 12px; margin-right: 8px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Abhängigkeiten werden geprüft...</span></div>';

    try {
        const response = await fetch('/api/check-dependencies?force=true');
        if (response.ok) {
            const data = await response.json();
            listContainer.innerHTML = "";
            for (const [name, info] of Object.entries(data)) {
                renderOnboardingDepCard(name, info.status);
            }
        } else {
            listContainer.innerHTML = `<div style="text-align: center; padding: 20px; color: var(--danger);">Fehler beim Abrufen des Status der Abhängigkeiten.</div>`;
        }
    } catch (e) {
        console.error("Error checking onboarding dependencies:", e);
        listContainer.innerHTML = `<div style="text-align: center; padding: 20px; color: var(--danger);">Verbindungsfehler: ${e.message}</div>`;
    }
}

// Tooltips Logic
function initTooltips() {
    const triggers = document.querySelectorAll(".tooltip-trigger");
    triggers.forEach(trigger => {
        const box = trigger.nextElementSibling;
        if (!box || !box.classList.contains("tooltip-box")) return;

        trigger.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggleTooltip(trigger, box);
            }
        });

        trigger.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleTooltip(trigger, box);
        });
    });

    document.addEventListener("click", () => {
        closeAllTooltips();
    });
}

function toggleTooltip(trigger, box) {
    const container = trigger.closest(".tooltip-container");
    const isActive = container.classList.contains("active");

    closeAllTooltips();

    if (!isActive) {
        container.classList.add("active");
        trigger.setAttribute("aria-expanded", "true");
    }
}

function closeAllTooltips() {
    document.querySelectorAll(".tooltip-container").forEach(container => {
        container.classList.remove("active");
        const trigger = container.querySelector(".tooltip-trigger");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
    });
}

// Central helper to create HSL gradient fallback artwork
function createFallbackPoster(title, isTv, width, height) {
    const fallback = document.createElement("div");
    fallback.className = "fallback-poster";

    let hash = 0;
    for (let i = 0; i < title.length; i++) {
        hash = title.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash % 360);
    fallback.style.background = `linear-gradient(135deg, hsl(${hue}, 45%, 16%) 0%, hsl(${(hue + 45) % 360}, 50%, 26%) 100%)`;

    const icon = document.createElement("div");
    icon.className = "fallback-poster-icon";
    icon.innerHTML = isTv
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-tv" style="height:28px; width:28px; color:var(--text-muted); opacity: 0.5;"><rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-film" style="height:28px; width:28px; color:var(--text-muted); opacity: 0.5;"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M17 3v18"/><path d="M3 7h4"/><path d="M3 17h4"/><path d="M17 17h4"/><path d="M17 7h4"/><path d="M7 12h10"/></svg>`;

    const titleEl = document.createElement("p");
    titleEl.className = "fallback-poster-title";
    titleEl.textContent = title;

    fallback.appendChild(icon);
    fallback.appendChild(titleEl);

    fallback.style.width = width || "100%";
    fallback.style.height = height || "auto";
    return fallback;
}

window.AppCapabilities = {
    runtime: "desktop",
    dev_mode: false,
    capabilities: {
        open_local_folder: true,
        mount_nas: true,
        native_notifications: true,
        import_sources: true,
        browser_upload: false,
        safe_delete: true
    }
};

function loadCapabilities() {
    return fetch('/api/system/capabilities')
        .then(res => res.json())
        .then(data => {
            if (data.capabilities) {
                window.AppCapabilities = data;
                if (data.runtime === 'docker') {
                    document.body.classList.add('runtime-docker');
                    loadMountedRoots();

                    // Buttontexte für Docker-Modus anpassen
                    const btnOpenInbox = document.getElementById("btn-open-inbox");
                    if (btnOpenInbox) {
                        btnOpenInbox.innerHTML = btnOpenInbox.innerHTML.replace("Öffnen", "Ansehen");
                    }
                    const btnOpenOutbox = document.getElementById("btn-open-outbox");
                    if (btnOpenOutbox) {
                        btnOpenOutbox.innerHTML = btnOpenOutbox.innerHTML.replace("Öffnen", "Ansehen");
                    }

                    const headerBadge = document.getElementById("header-version-badge");
                    if (headerBadge) headerBadge.textContent = "v1.0 Docker/Server Edition";

                    const nasIpGroup = document.getElementById("onboarding-nas-ip-group");
                    if (nasIpGroup) nasIpGroup.classList.add("hidden");
                    const nasShareGroup = document.getElementById("onboarding-nas-share-group");
                    if (nasShareGroup) nasShareGroup.classList.add("hidden");
                    const nasHostnameGroup = document.getElementById("onboarding-nas-hostname-group");
                    if (nasHostnameGroup) nasHostnameGroup.classList.add("hidden");

                    const nasRootLabel = document.getElementById("onboarding-nas-root-label");
                    if (nasRootLabel) nasRootLabel.textContent = "Medien-Root im Container:";

                    const depDesc = document.getElementById("onboarding-dep-desc");
                    if (depDesc) depDesc.classList.add("hidden");
                    const dockerDepNote = document.getElementById("onboarding-docker-dep-note");
                    if (dockerDepNote) dockerDepNote.classList.remove("hidden");

                    const tooltipBox = document.querySelector(".tooltip-box");
                    if (tooltipBox) {
                        tooltipBox.textContent = "Der Container-Pfad, unter dem dein Medienordner im Docker-Container gemountet ist (z.B. /media).";
                    }
                    const rootInput = document.getElementById("onboarding-nas-root");
                    if (rootInput) {
                        rootInput.placeholder = "z.B. /media";
                        if (!rootInput.value) rootInput.value = "/media";
                    }
                    const testNasBtn = document.getElementById("btn-onboarding-test-nas");
                    if (testNasBtn) testNasBtn.textContent = "Medien-Root prüfen";
                    const inInput = document.getElementById("onboarding-inbox-dir");
                    if (inInput && !inInput.value) inInput.value = "/media/Input";
                    const outInput = document.getElementById("onboarding-outbox-dir");
                    if (outInput && !outInput.value) outInput.value = "/media/Output";

                    const finderElements = [
                        "btn-open-nas-folder-series",
                        "btn-settings-toggle-inbox",
                        "btn-settings-toggle-outbox"
                    ];
                    finderElements.forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.style.display = 'none';
                    });

                    const outboxFinder = document.getElementById("settings-open-outbox-finder");
                    if (outboxFinder) {
                        const group = outboxFinder.closest('.form-group');
                        if (group) group.style.display = 'none';
                    }

                    const notifyMacos = document.getElementById("settings-notify-macos");
                    if (notifyMacos) {
                        const group = notifyMacos.closest('.inline-style-130');
                        if (group) group.style.display = 'none';
                    }

                    const monitorNotifyMacos = document.getElementById("set-monitor-notify-macos");
                    if (monitorNotifyMacos) {
                        const label = monitorNotifyMacos.closest('label');
                        if (label) label.style.display = 'none';
                    }
                }

                // Hardware Encoding Diagnostics
                if (data.hardware_encoding_diagnostics) {
                    const diag = data.hardware_encoding_diagnostics;
                    const diagList = document.getElementById("hardware-diagnostics-list");
                    if (diagList) {
                        let html = '';

                        if (diag.dri_exists) {
                            html += '<div style="display: flex; align-items: center; gap: 10px;"><span class="status-indicator active" style="background-color: var(--success);"></span><span>Render-Geräte (/dev/dri/renderD*) gefunden.</span></div>';
                        } else {
                            html += '<div style="display: flex; align-items: center; gap: 10px;"><span class="status-indicator error" style="background-color: var(--danger);"></span><span>Keine Render-Geräte (/dev/dri/renderD*) gefunden.</span></div>';
                        }

                        if (diag.dri_exists) {
                            if (diag.dri_writable && diag.device_path) {
                                html += '<div style="display: flex; align-items: center; gap: 10px;"><span class="status-indicator active" style="background-color: var(--success);"></span><span>Lese-/Schreibzugriff auf ' + diag.device_path + ' erfolgreich.</span></div>';
                            } else {
                                html += '<div style="display: flex; align-items: center; gap: 10px;"><span class="status-indicator error" style="background-color: var(--danger);"></span><span>Fehlende Rechte auf /dev/dri. Bitte "devices" und "group_add" im Docker-Compose prüfen!</span></div>';
                            }
                        }

                        if (diag.dri_writable) {
                            if (diag.vaapi_probe_success) {
                                html += '<div style="display: flex; align-items: center; gap: 10px;"><span class="status-indicator active" style="background-color: var(--success);"></span><span>VAAPI Hardware-Encoding Probe erfolgreich. HEVC-Beschleunigung ist einsatzbereit. <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-zap" style="display:inline-block; vertical-align:middle; margin-left: 4px; color: var(--success);"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span></div>';
                            } else {
                                html += '<div style="display: flex; align-items: center; gap: 10px;"><span class="status-indicator error" style="background-color: var(--danger);"></span><span>VAAPI Probe fehlgeschlagen. Möglicherweise falsche Treiber (i915 vs xe) oder nicht unterstützte Hardware.</span></div>';
                            }
                        }

                        diagList.innerHTML = html;
                    }

                    const hwWarning = document.getElementById("hero-hw-warning");
                    if (hwWarning && data.runtime === 'docker' && (!diag.dri_writable || !diag.vaapi_probe_success)) {
                        const updateHwWarning = () => {
                            const movieConv = document.getElementById("movie-option-convert");
                            const seriesConv = document.getElementById("series-option-convert");
                            if ((movieConv && movieConv.checked) || (seriesConv && seriesConv.checked)) {
                                hwWarning.style.display = 'block';
                            } else {
                                hwWarning.style.display = 'none';
                            }
                        };

                        const movieConv = document.getElementById("movie-option-convert");
                        const seriesConv = document.getElementById("series-option-convert");
                        if (movieConv) movieConv.addEventListener("change", updateHwWarning);
                        if (seriesConv) seriesConv.addEventListener("change", updateHwWarning);

                        // Initial check
                        updateHwWarning();
                    }
                }

                // Dev Mode / Console visibility logic
                const devModeActive = !!data.dev_mode;

                if (typeof currentSettings !== "undefined" && currentSettings) {
                    applyConsoleVisibility(currentSettings.show_console || false);
                } else {
                    applyConsoleVisibility(false);
                }

                const showConsoleCheckbox = document.getElementById("settings-show-console");
                if (showConsoleCheckbox) {
                    const group = showConsoleCheckbox.closest('.form-group');
                    if (group) {
                        group.style.display = devModeActive ? '' : 'none';
                    }
                }
            }
        })
        .catch(err => {
            console.error("Failed to load capabilities", err);
        });
}

// Global variables Error Handler for CSS fallbacks
window.addEventListener('error', function (e) {
    if (e.target.tagName && e.target.tagName.toLowerCase() === 'img') {
        const img = e.target;
        if (img.classList.contains("poster-img") || img.getAttribute("data-fallback") === "true") {
            const title = img.getAttribute("alt") || img.getAttribute("data-title") || "Medienwerkzeug";
            const isTv = img.getAttribute("data-media-type") === "tv" || img.classList.contains("type-tv");
            const width = img.style.width || "100%";
            const height = img.style.height || "auto";

            const fallback = createFallbackPoster(title, isTv, width, height);
            img.replaceWith(fallback);
        }
    }
}, true);


// ==========================================================================
// NAS RENAMER TOOL
// ==========================================================================
let renamerPreviewPlan = [];

function initNasRenamerTool() {
    setupNasFolderAutocomplete("renamer-nas-folder", "renamer-nas-folder-dropdown", "btn-load-renamer-series", "renamer-nas-destination");

    const btnPreview = document.getElementById("btn-renamer-preview");
    if (btnPreview) btnPreview.addEventListener("click", loadNasRenamerPreview);

    const btnApply = document.getElementById("btn-renamer-apply");
    if (btnApply) btnApply.addEventListener("click", applyNasRenamer);

    const btnSelectAll = document.getElementById("btn-renamer-select-all");
    if (btnSelectAll) btnSelectAll.addEventListener("click", () => setNasRenamerSelection(true));

    const btnDeselectAll = document.getElementById("btn-renamer-deselect-all");
    if (btnDeselectAll) btnDeselectAll.addEventListener("click", () => setNasRenamerSelection(false));

    const btnRollback = document.getElementById("btn-renamer-rollback");
    if (btnRollback) btnRollback.addEventListener("click", rollbackNasRenamer);

    // Automatically fill Destination Dropdown
    const destSelect = document.getElementById("renamer-nas-destination");
    if (destSelect && typeof currentSettings !== "undefined" && currentSettings.sync_categories) {
        destSelect.innerHTML = currentSettings.sync_categories.map(c =>
            `<option value="${c.id}">${c.name} (${c.nas_sub})</option>`
        ).join("");
    }
}

async function loadNasRenamerPreview() {
    const statusEl = document.getElementById("renamer-status");
    const container = document.getElementById("renamer-preview-container");
    const tbody = document.getElementById("renamer-preview-tbody");

    const destId = document.getElementById("renamer-nas-destination").value;
    const folderName = document.getElementById("renamer-nas-folder").value.trim();

    if (!folderName) {
        if (statusEl) statusEl.textContent = "Bitte einen Ordnernamen angeben.";
        return;
    }

    if (statusEl) statusEl.textContent = "Scanne Ordner und lade Metadaten...";
    if (container) container.classList.add("hidden");
    if (tbody) tbody.innerHTML = "";

    try {
        const res = await fetch("/api/nas-renamer/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ destination_id: destId, folder_name: folderName })
        });
        const data = await res.json();

        if (data.status === "error") {
            if (statusEl) statusEl.innerHTML = `<span style="color: var(--danger);">${escapeHTML(data.message)}</span>`;
            return;
        }

        renamerPreviewPlan = data.items || [];
        renderNasRenamerPreview();

        if (statusEl) {
            statusEl.textContent = `Provider: ${data.provider} | ID: ${data.show_id} | ${renamerPreviewPlan.length} Video-Dateien gefunden.`;
        }
        if (container) container.classList.remove("hidden");

    } catch (e) {
        console.error("Error generating preview", e);
        if (statusEl) statusEl.textContent = "Fehler bei der Vorschau.";
    }
}

function renderNasRenamerPreview() {
    const tbody = document.getElementById("renamer-preview-tbody");
    if (!tbody) return;

    let html = "";
    let currentSeason = -1;

    renamerPreviewPlan.forEach((item, index) => {
        // Render season group header if season changed
        if (item.season !== null && item.season !== currentSeason) {
            currentSeason = item.season;
            html += `
                <tr style="background: rgba(255,255,255,0.05);">
                    <td colspan="5" style="padding: 8px;">
                        <label style="display:flex; align-items:center; gap:8px; font-weight:bold; cursor:pointer;">
                            <input type="checkbox" class="renamer-season-toggle" data-season="${currentSeason}" checked>
                            Staffel ${currentSeason}
                        </label>
                    </td>
                </tr>
            `;
        }

        let statusBadge = "";
        let isChecked = false;
        let isRowDisabled = false;
        let ext = item.current_filename.substring(item.current_filename.lastIndexOf('.'));

        if (item.status === "passt_bereits") {
            statusBadge = '<span style="color: var(--success); font-size: 0.85em; display: inline-flex; align-items: center; gap: 4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" style="height: 12px; width: 12px;"><path d="M20 6 9 17l-5-5"/></svg>Passt</span>';
            isRowDisabled = true;
        } else if (item.status === "kein_treffer") {
            statusBadge = '<span style="color: var(--warning); font-size: 0.85em; display: inline-flex; align-items: center; gap: 4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="height: 12px; width: 12px;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>Kein Treffer</span>';
            // User requirement: Fallback input for manual assign
            // We'll replace the "Vorgeschlagener Pfad" with an input field
        } else {
            statusBadge = '<span style="color: var(--accent); font-size: 0.85em; display: inline-flex; align-items: center; gap: 4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw" style="height: 12px; width: 12px;"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>Anpassen</span>';
            isChecked = true;
        }

        let proposedHtml = "";
        if (item.status === "kein_treffer") {
            proposedHtml = `
                <div style="display: flex; gap: 5px; align-items: center;">
                    <input type="text" class="renamer-manual-input" data-idx="${index}" placeholder="z.B. S01E02 - Titel" style="width: 100%; padding: 4px; font-size: 0.85em; border-radius: 4px; border: 1px solid var(--border-light); background: var(--bg-surface);">
                    <span style="font-size: 0.85em; color: var(--text-muted);">${ext}</span>
                </div>
            `;
            // Uncheck by default if no match
            isChecked = false;
        } else {
            proposedHtml = `<span style="word-break: break-all;">${escapeHTML(item.proposed_rel_path)}</span>`;
        }

        const seBadge = (item.season !== null && item.episode !== null) ? `S${String(item.season).padStart(2,'0')}E${String(item.episode).padStart(2,'0')}` : "?";

        html += `
            <tr style="${isRowDisabled ? 'opacity: 0.6;' : ''}">
                <td style="text-align: center;">
                    <input type="checkbox" class="renamer-item-checkbox season-${currentSeason}" data-idx="${index}" ${isChecked ? 'checked' : ''} ${isRowDisabled ? 'disabled' : ''}>
                </td>
                <td>${statusBadge}</td>
                <td><span style="font-size: 0.8em; background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px;">${seBadge}</span></td>
                <td style="word-break: break-all; font-size: 0.9em;">${escapeHTML(item.rel_path)}</td>
                <td style="font-size: 0.9em;">${proposedHtml}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;

    // Attach listeners
    tbody.querySelectorAll(".renamer-item-checkbox").forEach(cb => cb.addEventListener("change", updateNasRenamerApplyCount));

    tbody.querySelectorAll(".renamer-season-toggle").forEach(toggle => {
        toggle.addEventListener("change", (e) => {
            const season = e.target.getAttribute("data-season");
            const isChecked = e.target.checked;
            tbody.querySelectorAll(`.renamer-item-checkbox.season-${season}:not([disabled])`).forEach(cb => {
                cb.checked = isChecked;
            });
            updateNasRenamerApplyCount();
        });
    });

    tbody.querySelectorAll(".renamer-manual-input").forEach(input => {
        input.addEventListener("input", (e) => {
            const idx = e.target.getAttribute("data-idx");
            const cb = tbody.querySelector(`.renamer-item-checkbox[data-idx="${idx}"]`);
            if (e.target.value.trim() !== "") {
                cb.checked = true;

                // Update the plan data
                let ext = renamerPreviewPlan[idx].current_filename.substring(renamerPreviewPlan[idx].current_filename.lastIndexOf('.'));
                let targetDir = renamerPreviewPlan[idx].rel_path.substring(0, renamerPreviewPlan[idx].rel_path.lastIndexOf('/'));
                if (targetDir === renamerPreviewPlan[idx].rel_path) targetDir = "";

                renamerPreviewPlan[idx].proposed_rel_path = (targetDir ? targetDir + '/' : '') + e.target.value.trim() + ext;
                renamerPreviewPlan[idx].status = "manuell"; // Mark as manually edited

            } else {
                cb.checked = false;
            }
            updateNasRenamerApplyCount();
        });
    });

    updateNasRenamerApplyCount();
}

function setNasRenamerSelection(checked) {
    const tbody = document.getElementById("renamer-preview-tbody");
    if (!tbody) return;

    tbody.querySelectorAll(".renamer-item-checkbox:not([disabled])").forEach(cb => {
        cb.checked = checked;
    });
    tbody.querySelectorAll(".renamer-season-toggle").forEach(cb => {
        cb.checked = checked;
    });
    updateNasRenamerApplyCount();
}

function updateNasRenamerApplyCount() {
    const tbody = document.getElementById("renamer-preview-tbody");
    const applyBtn = document.getElementById("btn-renamer-apply");
    const countEl = document.getElementById("renamer-selected-count");
    if (!tbody || !applyBtn || !countEl) return;

    const checkedBoxes = Array.from(tbody.querySelectorAll(".renamer-item-checkbox:checked"));
    countEl.textContent = `${checkedBoxes.length} Dateien ausgewählt`;
    applyBtn.disabled = checkedBoxes.length === 0;
}

async function applyNasRenamer() {
    const tbody = document.getElementById("renamer-preview-tbody");
    const applyBtn = document.getElementById("btn-renamer-apply");
    const statusEl = document.getElementById("renamer-status");

    const destId = document.getElementById("renamer-nas-destination").value;
    const folderName = document.getElementById("renamer-nas-folder").value.trim();

    const checkedBoxes = Array.from(tbody.querySelectorAll(".renamer-item-checkbox:checked"));
    const planToApply = checkedBoxes.map(cb => {
        const idx = parseInt(cb.getAttribute("data-idx"));
        return renamerPreviewPlan[idx];
    });

    if (planToApply.length === 0) return;

    if (!confirm(`Sollen ${planToApply.length} Dateien jetzt umbenannt werden?`)) return;

    applyBtn.disabled = true;
    if (statusEl) statusEl.textContent = "Wende Umbenennungen an...";

    try {
        const res = await fetch("/api/nas-renamer/apply", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                destination_id: destId,
                folder_name: folderName,
                rename_plan: planToApply
            })
        });
        const data = await res.json();

        if (data.status === "error") {
            if (statusEl) statusEl.innerHTML = `<span style="color: var(--danger);">Fehler: ${escapeHTML(data.message)}</span>`;
            applyBtn.disabled = false;
            return;
        }

        if (statusEl) {
            statusEl.innerHTML = `<span style="color: var(--success); display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check-circle" style="height:12px; width:12px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>${data.success_count} Dateien erfolgreich umbenannt.</span>`;
            if (data.errors && data.errors.length > 0) {
                statusEl.innerHTML += `<br><span style="color: var(--warning);">${data.errors.length} Fehler aufgetreten (siehe Konsole).</span>`;
                console.warn("Renamer Errors:", data.errors);
            }
        }

        // Show Rollback Container
        const rollbackContainer = document.getElementById("renamer-rollback-container");
        const rollbackInfo = document.getElementById("renamer-last-transaction-info");
        if (rollbackContainer && rollbackInfo && data.transaction_id) {
            rollbackContainer.setAttribute("data-transaction-id", data.transaction_id);
            rollbackInfo.textContent = `Transaktions-ID: ${data.transaction_id}`;
            rollbackContainer.style.display = "block";
        }

        // Refresh preview
        setTimeout(loadNasRenamerPreview, 1000);

    } catch (e) {
        console.error("Error applying renames", e);
        if (statusEl) statusEl.textContent = "Netzwerkfehler beim Anwenden.";
        applyBtn.disabled = false;
    }
}

async function rollbackNasRenamer() {
    const rollbackContainer = document.getElementById("renamer-rollback-container");
    const transactionId = rollbackContainer.getAttribute("data-transaction-id");
    const statusEl = document.getElementById("renamer-status");

    if (!transactionId) return;

    if (!confirm("Sollen die letzten Umbenennungen wirklich rückgängig gemacht werden?")) return;

    if (statusEl) statusEl.textContent = "Führe Rollback aus...";

    try {
        const res = await fetch("/api/nas-renamer/rollback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ transaction_id: transactionId })
        });
        const data = await res.json();

        if (data.status === "error") {
            if (statusEl) statusEl.innerHTML = `<span style="color: var(--danger);">Fehler beim Rollback: ${escapeHTML(data.message)}</span>`;
            return;
        }

        if (statusEl) {
            statusEl.innerHTML = `<span style="color: var(--success); display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check-circle" style="height:12px; width:12px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>Rollback erfolgreich (${data.success_count} Dateien wiederhergestellt).</span>`;
        }

        rollbackContainer.style.display = "none";
        rollbackContainer.removeAttribute("data-transaction-id");

        // Refresh preview
        setTimeout(loadNasRenamerPreview, 1000);

    } catch (e) {
        console.error("Error during rollback", e);
        if (statusEl) statusEl.textContent = "Netzwerkfehler beim Rollback.";
    }
}
// ==========================================================================
// UTILS / HELPERS
// ==========================================================================

function scrollToDetailTop() {
    // 1. Scroll main window / document root (used in responsive/zoomed layouts)
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

    // 2. Scroll the detail panel container (used in standard desktop layout)
    const detailContent = document.querySelector(".detail-content");
    if (detailContent) {
        detailContent.scrollTop = 0;
    }
}

// ==========================================================================
// VIEW ROUTING (MASTER-DETAIL)
// ==========================================================================
function initViews() {
    const goHome = () => {
        document.querySelectorAll(".project-item").forEach(item => item.classList.remove("active"));

        // Hide all views and show empty view (welcome homepage)
        document.querySelectorAll(".view-panel").forEach(p => {
            p.classList.add("hidden");
            p.classList.remove("active");
        });
        const emptyView = document.getElementById("view-empty");
        if (emptyView) {
            emptyView.classList.remove("hidden");
            emptyView.classList.add("active");
        }

        // Clear active project
        currentProject = "";
        currentProjectHasInefficientVideo = false;
        currentProjectCodecKnown = false;
        currentShowProfileAutoH265 = null;

        // Refresh homepage data immediately
        loadStatus();
        if (typeof loadDashboard === "function") {
            loadDashboard();
        }
        if (typeof loadHomeLibrarySummary === "function") {
            loadHomeLibrarySummary();
        }

        // Reset scroll position to top
        scrollToDetailTop();
    };
    window.goHome = goHome;

    const btnHome = document.getElementById("master-btn-home");
    if(btnHome) {
        btnHome.addEventListener("click", goHome);
    }

    const modes = ["movie", "series", "tools"];
    modes.forEach(mode => {
        const card = document.getElementById(`mode-${mode}`);
        if(card) {
            card.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    card.click();
                }
            });
            card.addEventListener("click", () => {
                // UI styling
                modes.forEach(m => {
                    const el = document.getElementById(`mode-${m}`);
                    if (el) {
                        el.classList.remove("active");
                        el.setAttribute("aria-checked", "false");
                    }
                });
                card.classList.add("active");
                card.setAttribute("aria-checked", "true");

                document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));

                // Reset/close collapsible details
                const movieDetails = document.getElementById("movie-nfo-details");
                if (movieDetails) movieDetails.removeAttribute("open");
                const seriesDetails = document.getElementById("series-nfo-details");
                if (seriesDetails) seriesDetails.removeAttribute("open");

                let ctxTarget = `context-${mode}`;
                const ctx = document.getElementById(ctxTarget);
                if(ctx) {
                    // Autofill logic based on current project
                    let cleanedQuery = currentProjectSuggestedQuery || currentProject;
                    if (cleanedQuery) {
                        cleanedQuery = cleanedQuery.replace(/[._\-]/g, " ").trim();
                        cleanedQuery = cleanedQuery.replace(/\([0-9]{4}\)/g, "").trim();
                    }

                    if (mode === "movie") {
                        const overrideType = currentProject ? inboxMediaTypeOverrides.get(currentProject) : "";
                        let isDoku;
                        if (overrideType === "doku") {
                            isDoku = true;
                        } else if (overrideType === "movie") {
                            isDoku = false;
                        } else {
                            isDoku = currentProjectIsDoku || Boolean(cleanedQuery && (cleanedQuery.toLowerCase().includes("doku") || cleanedQuery.toLowerCase().includes("dokumentation")));
                        }

                        ctx.classList.add("hidden");
                        const defaultDestId = isDoku
                            ? getCatIdBySub("/Dokus/Einzelne Dokus", "3")
                            : getCatIdBySub("/Filme", "1");
                        const nasDest = document.getElementById("movie-nas-destination");
                        if (nasDest) nasDest.value = defaultDestId;
                        const pcloudDest = document.getElementById("movie-pcloud-destination");
                        if (pcloudDest) pcloudDest.value = defaultDestId;
                        const searchQueryInput = document.getElementById("movie-search-query");
                        if (searchQueryInput) searchQueryInput.value = cleanedQuery;
                        if (typeof openFilmWizard === "function" && document.getElementById("modal-film-wizard")) {
                            const projCtx = resolveWizardProjectContext(currentProject);
                            openFilmWizard({
                                mediaType: isDoku ? "doku" : "movie",
                                query: cleanedQuery,
                                projectName: currentProject,
                                isDir: projCtx.isDir,
                                videoFilenames: projCtx.videoFilenames,
                                hasInefficientCodec: projCtx.hasInefficientCodec,
                                codecChecked: projCtx.codecChecked,
                                localMetadata: projCtx.localMetadata,
                                fileDurationSeconds: projCtx.fileDurationSeconds,
                                detectedCollectionPrefix: projCtx.detectedCollectionPrefix,
                                smartConversionDefault: isSmartConversionEnabled(),
                                resolveDefaultDestinationId: (mt) => (
                                    mt === "doku"
                                        ? getCatIdBySub("/Dokus/Einzelne Dokus", "3")
                                        : getCatIdBySub("/Filme", "1")
                                ),
                                onMediaTypeChange: handleWizardMediaTypeChange,
                                onSwitchToSeries: switchWizardProjectToSeries,
                                onProcessSuccess: () => connectLogStream(),
                                onPersistOptions: saveConversionSettings,
                                onClosed: () => { if (typeof window.goHome === "function") window.goHome(); },
                                onLog: appendConsoleLog
                            });
                        }
                    } else if (mode === "series") {
                        ctx.classList.remove("hidden");
                        document.getElementById("series-nas-destination").value = getCatIdBySub("/Serien", "2");
                        document.getElementById("series-pcloud-destination").value = getCatIdBySub("/Serien", "2");
                        document.getElementById("series-search-query").value = cleanedQuery;
                        ensureSeriesCollectionsPicker();
    if (seriesCollectionsPicker && typeof seriesCollectionsPicker.setMatchContext === "function") {
        seriesCollectionsPicker.setMatchContext(null);
    }
                        detectExistingSeries(currentProject);
                        updateSizeEstimation("series");
                        triggerQualityHintUpdates();
                    } else {
                        ctx.classList.remove("hidden");
                    }
                }
            });
        }
    });

    // Dashboard Nav
    const navDashboard = document.getElementById("nav-dashboard");

    // Tools Dashboard Nav
    const navTools = document.getElementById("nav-tools-dashboard");
    if(navTools) {
        navTools.addEventListener("click", () => {
            // Remove active from inbox items
            document.querySelectorAll(".project-item").forEach(item => item.classList.remove("active"));
            navTools.classList.add("active");
            if(navDashboard) navDashboard.classList.remove("active");

            // Show only tools view
            document.querySelectorAll(".view-panel").forEach(p => {
                p.classList.add("hidden");
                p.classList.remove("active");
            });
            const vt = document.getElementById("view-tools");
            if (vt) {
                vt.classList.remove("hidden");
                vt.classList.add("active");
            }
            scrollToDetailTop();

            // Auto-fill path if a project was selected
            const pathInput = document.getElementById("tools-target-path");
            if (pathInput && currentProject && currentProject !== "__inbox_recursive__" && !pathInput.value) {
                pathInput.value = currentProject;
            }
        });
    }

    // Click on top logo goes home
    const headerLogo = document.querySelector(".header-logo");
    if (headerLogo) {
        headerLogo.addEventListener("click", goHome);
    }

    // Bibliothek & Wartung Nav (NAS-Check + Duplikate)
    const navLibrary = document.getElementById("nav-library");
    function openLibraryView() {
        document.querySelectorAll(".project-item").forEach(item => item.classList.remove("active"));
        currentProject = "";
        if (navLibrary) navLibrary.classList.add("active");
        document.querySelectorAll(".view-panel").forEach(p => {
            p.classList.add("hidden");
            p.classList.remove("active");
        });
        const lib = document.getElementById("view-library");
        if (lib) { lib.classList.remove("hidden"); lib.classList.add("active"); }

        // Reset tabs to Overview and Subtab to Structure
        if (typeof window.switchLibraryTab === "function") {
            window.switchLibraryTab("overview");
        }
        if (typeof window.switchLibrarySubTab === "function") {
            window.switchLibrarySubTab("structure");
        }

        // Gecachte Scan-Ergebnisse beim Öffnen aktualisieren
        if (typeof pollHealthStatus === "function") pollHealthStatus(false);
        if (typeof pollDuplicateStatus === "function") pollDuplicateStatus(false);
        scrollToDetailTop();
    }
    window.openLibraryView = openLibraryView;
    if (navLibrary) navLibrary.addEventListener("click", openLibraryView);
    const btnHomeOpenLibrary = document.getElementById("btn-home-open-library");
    if (btnHomeOpenLibrary) btnHomeOpenLibrary.addEventListener("click", openLibraryView);

    // Settings Dashboard Nav
    const navSettings = document.getElementById("nav-settings-dashboard");
    if(navSettings) {
        navSettings.addEventListener("click", () => {
            document.querySelectorAll(".project-item").forEach(item => item.classList.remove("active"));
            navSettings.classList.add("active");
            if(navDashboard) navDashboard.classList.remove("active");
            if(navTools) navTools.classList.remove("active");
            if(navFaq) navFaq.classList.remove("active");

            document.querySelectorAll(".view-panel").forEach(p => {
                p.classList.add("hidden");
                p.classList.remove("active");
            });
            const vs = document.getElementById("view-settings");
            if (vs) {
                vs.classList.remove("hidden");
                vs.classList.add("active");
            }

            loadSettings();
            scrollToDetailTop();
        });
    }

    // Hilfe & FAQ Nav
    const navFaq = document.getElementById("nav-faq");
    if(navFaq) {
        navFaq.addEventListener("click", () => {
            document.querySelectorAll(".project-item").forEach(item => item.classList.remove("active"));
            navFaq.classList.add("active");
            if(navDashboard) navDashboard.classList.remove("active");
            if(navTools) navTools.classList.remove("active");
            if(navSettings) navSettings.classList.remove("active");

            document.querySelectorAll(".view-panel").forEach(p => {
                p.classList.add("hidden");
                p.classList.remove("active");
            });
            const faqView = document.getElementById("view-faq");
            if (faqView) {
                faqView.classList.remove("hidden");
                faqView.classList.add("active");
            }
            scrollToDetailTop();
            currentProject = "";
        });
    }

    // Set up collapsible sidebar sections
    setupCollapsibleSections();
}

function setupCollapsibleSections() {
    document.querySelectorAll(".collapsible-section").forEach(sec => {
        const header = sec.querySelector(".section-header");
        const content = sec.querySelector(".section-content");
        if (!header || !content) return;

        const secId = sec.id;

        // Restore expanded state from localStorage (default to false - collapsed by default)
        // For project folders, we always start collapsed on page load
        const isExpanded = secId === "section-project-folders" ? false : (localStorage.getItem(`expanded_${secId}`) === "true");
        if (isExpanded) {
            sec.classList.add("expanded");
            content.style.maxHeight = "none";
            content.style.opacity = "1";
        } else {
            sec.classList.remove("expanded");
            content.style.maxHeight = "0px";
            content.style.opacity = "0";
        }

        // Toggle function using dynamic heights for a perfectly smooth transition
        const toggleSection = (forceState) => {
            const willExpand = forceState !== undefined ? forceState : !sec.classList.contains("expanded");

            if (willExpand) {
                sec.classList.add("expanded");
                // Animate to scrollHeight
                content.style.maxHeight = content.scrollHeight + "px";
                content.style.opacity = "1";
                localStorage.setItem(`expanded_${secId}`, "true");

                // Allow overflow-y visible once transition completes so content layout works properly
                setTimeout(() => {
                    if (sec.classList.contains("expanded")) {
                        content.style.maxHeight = "none";
                    }
                }, 1200);
            } else {
                // Set explicit height to start transition
                content.style.maxHeight = content.scrollHeight + "px";
                // Force layout reflow
                content.offsetHeight;

                sec.classList.remove("expanded");
                content.style.maxHeight = "0px";
                content.style.opacity = "0";
                localStorage.setItem(`expanded_${secId}`, "false");
            }
        };

        header.addEventListener("click", () => toggleSection());

        // Expose toggle control for startpage interaction
        sec.toggleSection = toggleSection;
    });
}

// ==========================================================================
// CONSOLE / TERMINAL LOGS
// ==========================================================================
function initConsole() {
    const consoleHeader = document.getElementById("console-header-toggle");
    const appConsole = document.getElementById("app-console");
    const toggleIcon = document.getElementById("console-toggle-btn-icon");
    const clearBtn = document.getElementById("btn-clear-console");

    consoleHeader.addEventListener("click", (e) => {
        // Prevent toggle if clicking on clear button
        if (e.target === clearBtn) return;

        const devModeActive = window.AppCapabilities && window.AppCapabilities.dev_mode;
        if (!devModeActive) return;

        if (appConsole.classList.contains("collapsed")) {
            appConsole.classList.remove("collapsed");
            appConsole.classList.add("expanded");
            toggleIcon.textContent = "▼";
            document.documentElement.style.setProperty('--console-height', '320px');
        } else {
            appConsole.classList.remove("expanded");
            appConsole.classList.add("collapsed");
            toggleIcon.textContent = "▲";
            document.documentElement.style.setProperty('--console-height', '40px');
        }
    });

    clearBtn.addEventListener("click", () => {
        const consoleBody = document.getElementById("console-body-text");
        consoleBody.innerHTML = '<div class="console-line system-line">[System]: Konsole geleert.</div>';
    });

    const showConsoleCheckbox = document.getElementById("settings-show-console");
    if (showConsoleCheckbox) {
        showConsoleCheckbox.addEventListener("change", (e) => {
            applyConsoleVisibility(e.target.checked);
        });
    }
}

function applyConsoleVisibility(show) {
    const appConsole = document.getElementById("app-console");
    if (!appConsole) return;

    const devModeActive = window.AppCapabilities && window.AppCapabilities.dev_mode;

    if (show && devModeActive) {
        appConsole.classList.remove("hidden-console");
        if (appConsole.classList.contains("expanded")) {
            document.documentElement.style.setProperty('--console-height', '320px');
        } else {
            document.documentElement.style.setProperty('--console-height', '40px');
        }
    } else {
        appConsole.classList.add("hidden-console");
        document.documentElement.style.setProperty('--console-height', '0px');
    }
}

function expandConsole() {
    const devModeActive = window.AppCapabilities && window.AppCapabilities.dev_mode;
    if (!devModeActive) {
        return;
    }
    const showConsoleCheckbox = document.getElementById("settings-show-console");
    if (showConsoleCheckbox && !showConsoleCheckbox.checked) {
        return;
    }
    const appConsole = document.getElementById("app-console");
    const toggleIcon = document.getElementById("console-toggle-btn-icon");
    if (appConsole.classList.contains("collapsed")) {
        appConsole.classList.remove("collapsed");
        appConsole.classList.add("expanded");
        toggleIcon.textContent = "▼";
        document.documentElement.style.setProperty('--console-height', '320px');
    }
}

function appendConsoleLog(line) {
    const consoleBody = document.getElementById("console-body-text");
    const div = document.createElement("div");
    div.className = "console-line";

    // Styling special logs
    if (line.startsWith("[System]") || line.startsWith("===")) {
        div.classList.add("system-line");
    } else if (line.includes("❌") || line.toLowerCase().includes("error") || line.toLowerCase().includes("fehler")) {
        div.style.color = "var(--danger)";
    } else if (line.includes("✅") || line.includes("successful") || line.includes("erfolgreich")) {
        div.style.color = "var(--success)";
    } else if (line.includes("⏳") || line.includes("convert") || line.includes("konvertiere")) {
        div.style.color = "var(--warning)";
    }

    div.textContent = line;
    consoleBody.appendChild(div);
    consoleBody.scrollTop = consoleBody.scrollHeight;
}

function connectLogStream() {
    if (eventSource) {
        eventSource.close();
    }

    const pulse = document.getElementById("console-pulse");
    pulse.classList.remove("hidden");

    eventSource = new EventSource("/api/logs");
    eventSource.onmessage = function(event) {
        appendConsoleLog(event.data);

        if (event.data.includes("=== VORGANG BEENDET ===")) {
            pulse.classList.add("hidden");
            eventSource.close();
            // Refresh status
            setTimeout(loadStatus, 2000);
            if (currentProject) {
                setTimeout(() => scanProject(currentProject), 2000);
            }
        }
    };

    eventSource.onerror = function() {
        pulse.classList.add("hidden");
        if (eventSource) {
            eventSource.close();
        }
    };
}

// ==========================================================================
// STATUS & BADGES
// ==========================================================================
async function loadStatus(forceNasCheck = false) {
    if (document.hidden) return;
    if (document.visibilityState === "hidden") return;
    try {
        const url = forceNasCheck ? "/api/status?force_nas_check=true" : "/api/status";
        const response = await fetch(url);
        if (!response.ok) return;
        const data = await response.json();

        // Update NAS Badge
        const nasBadge = document.getElementById("nas-badge");
        const connectNasBtn = document.getElementById("btn-connect-nas");
        nasBadge.className = "status-badge";
        if (data.nas_status === "connected") {
            nasBadge.textContent = "Verbunden";
            nasBadge.classList.add("online");
            connectNasBtn?.classList.add("hidden");
        } else if (data.nas_status === "connected_but_no_library_paths") {
            nasBadge.textContent = "Unvollständig";
            nasBadge.classList.add("warning");
            connectNasBtn?.classList.add("hidden");
        } else if (data.nas_status === "available_not_mounted") {
            nasBadge.textContent = "Bereit (Nicht gemountet)";
            nasBadge.classList.add("warning");
            connectNasBtn?.classList.remove("hidden");
        } else {
            nasBadge.textContent = "Offline";
            nasBadge.classList.add("offline");
            connectNasBtn?.classList.remove("hidden");
        }

        // Update StreamFab Badge
        const sfBadge = document.getElementById("streamfab-badge");
        const sfBtn = document.getElementById("btn-streamfab-import");
        if (data.streamfab_downloads && data.streamfab_downloads.length > 0) {
            sfBadge.textContent = `${data.streamfab_downloads.length} Datei(en)`;
            sfBadge.className = "status-badge warning";
            sfBtn.classList.remove("hidden");
        } else {
            sfBadge.textContent = "Leer";
            sfBadge.className = "status-badge neutral";
            sfBtn.classList.add("hidden");
        }

        // Render project lists & welcome dashboard when valid /api/status payload is present
        if (Array.isArray(data.projects)) {
            renderProjectList(data.projects, data.project_types);
            if (typeof updateHomepageData === "function") {
                updateHomepageData(data);
            }
        }

    } catch (e) {
        console.error("Error fetching status:", e);
    }
}

let activeProjectsProcessing = new Set();
let activeProjectJobStates = new Map();
let currentQueueJobs = [];
const QUEUE_STATE_PRIORITY = { running: 5, pausing: 4, cancelling: 3, paused: 2, queued: 1 };
const INBOX_JOB_STATUS_META = {
    queued: { label: "Eingereiht", badgeClass: "queued neutral" },
    running: { label: "Läuft", badgeClass: "running" },
    pausing: { label: "Wird pausiert…", badgeClass: "pausing warning" },
    paused: { label: "Pausiert", badgeClass: "paused warning" },
    cancelling: { label: "Wird abgebrochen…", badgeClass: "cancelling offline" }
};
if (typeof globalThis !== 'undefined') {
    globalThis.currentQueueJobs = currentQueueJobs;
    globalThis.activeProjectJobStates = activeProjectJobStates;
}
let lastProjectListJson = "";
let lastActiveProject = "";

function bindSingleClickAction(el, handler) {
    if (!el) return;
    el.onclick = typeof handler === "function" ? handler : null;
}

function openQueuePanel() {
    if (typeof window !== "undefined" && typeof window.openQueue === "function") window.openQueue();
    const queuePanel = document.getElementById("queue-panel");
    const overlay = document.getElementById("queue-panel-overlay");
    if (overlay) {
        overlay.classList?.remove("hidden");
        overlay.style.opacity = "1";
        overlay.style.pointerEvents = "auto";
    }
    if (queuePanel) {
        queuePanel.classList?.remove("hidden");
        queuePanel.classList?.add("open");
        queuePanel.style.transform = "translateX(0)";
    }
}

function getInboxProjectJobStatus(projectName, relpath = "") {
    const keys = [];
    for (const raw of [projectName, relpath]) {
        if (!raw) continue;
        const s = String(raw);
        keys.push(s);
        const top = s.split(/[\\/]/)[0];
        if (top) keys.push(top);
    }
    let bestStatus = null, bestPrio = -1;
    for (const k of keys) {
        const st = activeProjectJobStates && typeof activeProjectJobStates.get === "function" ? activeProjectJobStates.get(k) : null;
        if (st && (QUEUE_STATE_PRIORITY[st] || 0) > bestPrio) {
            bestPrio = QUEUE_STATE_PRIORITY[st] || 0;
            bestStatus = st;
        }
    }
    return bestStatus;
}

function isInboxProjectProcessing(itemOrName, procSet = activeProjectsProcessing) {
    const setObj = (procSet && typeof procSet.has === "function") ? procSet : activeProjectsProcessing;
    if (!setObj || typeof setObj.has !== "function") return false;
    if (typeof itemOrName === "string") {
        if (!itemOrName) return setObj.has("");
        const top = itemOrName.split(/[\\/]/)[0];
        return setObj.has(itemOrName) || Boolean(top && setObj.has(top));
    }
    if (!itemOrName || typeof itemOrName !== "object") return false;
    for (const raw of [itemOrName.project, itemOrName.single_video_relpath]) {
        const s = String(raw || "");
        if (s && (setObj.has(s) || setObj.has(s.split(/[\\/]/)[0]))) return true;
    }
    return false;
}

function getInboxGroupJobStatus(members, procSet = activeProjectsProcessing) {
    if (!Array.isArray(members)) return null;
    let bestStatus = null, bestPrio = -1;
    for (const m of members) {
        if (!isInboxProjectProcessing(m, procSet)) continue;
        const st = getInboxProjectJobStatus(m.project, m.single_video_relpath) || "running";
        if ((QUEUE_STATE_PRIORITY[st] || 0) > bestPrio) {
            bestPrio = QUEUE_STATE_PRIORITY[st] || 0;
            bestStatus = st;
        }
    }
    return bestStatus;
}

function renderProjectList(projects, projectTypes) {
    const safeProjects = Array.isArray(projects) ? projects : [];
    const currentJson = JSON.stringify({ projects: safeProjects, projectTypes });
    if (currentJson === lastProjectListJson && currentProject === lastActiveProject) {
        return; // Skip update if data hasn't changed
    }
    lastProjectListJson = currentJson;
    lastActiveProject = currentProject;
    const countEl = document.getElementById("project-folders-count");
    if (countEl) {
        countEl.textContent = String(safeProjects.length);
    }
    updateSidebarProcessingStates(activeProjectsProcessing);
}

function updateSidebarProcessingStates(activeProjects) {
    if (!activeProjects) activeProjects = new Set();

    const items = document.querySelectorAll("#project-list-container .project-item");
    items.forEach(item => {
        if (!item.hasAttribute("data-project")) return;
        const p = item.getAttribute("data-project") || "";
        const iconEl = item.querySelector(".nav-icon");
        const deleteEl = item.querySelector(".project-item-delete");
        const isProcessing = activeProjects.has(p);

        if (isProcessing) {
            item.classList.add("processing");
            if (iconEl) {
                iconEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2 spinning-icon" style="height:14px; width:14px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;
                iconEl.classList.add("spinning-icon");
            }
            if (deleteEl) {
                deleteEl.style.display = "none";
            }
        } else {
            item.classList.remove("processing");
            if (iconEl) {
                const isDir = item.getAttribute("data-is-dir") !== "false";
                if (p === "") {
                    iconEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-inbox" style="height:14px; width:14px; color:var(--accent);"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`;
                } else if (p === "__inbox_recursive__") {
                    iconEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-open" style="height:14px; width:14px; color:var(--accent);"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/></svg>`;
                } else if (isDir) {
                    iconEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="height:14px; width:14px; color:var(--accent);"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`;
                } else {
                    iconEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-video" style="height:14px; width:14px; color:var(--accent);"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/></svg>`;
                }
                iconEl.classList.remove("spinning-icon");
            }
            if (deleteEl) {
                deleteEl.style.display = "";
            }
        }
    });

    updateProjectProcessingStatus(activeProjects);
}

function updateGroupRowProcessingUI(groupRow, activeProjects) {
    if (!groupRow) return;
    const members = Array.isArray(groupRow._groupMembers) ? groupRow._groupMembers : [];
    const isGroupProcessing = members.some(m => isInboxProjectProcessing(m, activeProjects));
    const groupStatus = isGroupProcessing ? (getInboxGroupJobStatus(members, activeProjects) || "running") : null;
    const selectGroupBtn = groupRow.querySelector(".btn-select-group");
    if (selectGroupBtn) {
        selectGroupBtn.disabled = isGroupProcessing;
        selectGroupBtn.style.opacity = isGroupProcessing ? "0.5" : "";
        selectGroupBtn.style.cursor = isGroupProcessing ? "not-allowed" : "";
    }
    const statusBadge = groupRow.querySelector(".smart-inbox-group-status-badge");
    if (statusBadge) {
        if (isGroupProcessing && groupStatus) {
            const meta = INBOX_JOB_STATUS_META[groupStatus] || INBOX_JOB_STATUS_META.running;
            statusBadge.className = `status-badge ${meta.badgeClass} smart-inbox-status-badge smart-inbox-group-status-badge`;
            statusBadge.setAttribute("data-job-status", groupStatus);
            statusBadge.textContent = meta.label;
            statusBadge.style.display = "inline-flex";
        } else {
            statusBadge.style.display = "none";
        }
    }
    groupRow.querySelectorAll(".smart-inbox-group-seasons button").forEach(seasonBtn => {
        const sMembers = Array.isArray(seasonBtn._seasonMembers) ? seasonBtn._seasonMembers : members;
        const isSeasonProc = isGroupProcessing || sMembers.some(m => isInboxProjectProcessing(m, activeProjects));
        seasonBtn.disabled = isSeasonProc;
        seasonBtn.style.opacity = isSeasonProc ? "0.5" : "";
        seasonBtn.style.cursor = isSeasonProc ? "not-allowed" : "";
    });
}

function updateProjectProcessingStatus(activeProjects) {
    if (!activeProjects) activeProjects = new Set();

    const isCurrentProcessing = isInboxProjectProcessing(currentProject || "", activeProjects);
    const warningEl = document.getElementById("project-processing-warning");
    const modeSelector = document.getElementById("folder-mode-selector");
    const cleanBtn = document.getElementById("btn-clean-project");

    if (warningEl) {
        if (isCurrentProcessing) {
            warningEl.classList.remove("hidden");
        } else {
            warningEl.classList.add("hidden");
        }
    }

    if (modeSelector) {
        if (isCurrentProcessing) {
            modeSelector.style.opacity = "0.5";
            modeSelector.style.pointerEvents = "none";
        } else {
            modeSelector.style.opacity = "1.0";
            modeSelector.style.pointerEvents = "auto";
        }
    }

    if (cleanBtn) {
        if (isCurrentProcessing) {
            cleanBtn.style.opacity = "0.5";
            cleanBtn.style.pointerEvents = "none";
        } else {
            cleanBtn.style.opacity = "1.0";
            cleanBtn.style.pointerEvents = "auto";
        }
    }

    // Update Smart Inbox items in DOM reactively
    const smartItems = document.querySelectorAll("#smart-inbox-list .smart-inbox-item");
    smartItems.forEach(item => {
        if (!item.hasAttribute("data-project") || item.classList.contains("smart-inbox-group-row")) return;
        const p = item.getAttribute("data-project") || "";
        const relpath = item.getAttribute("data-single-relpath") || "";
        const isProcessing = isInboxProjectProcessing({ project: p, single_video_relpath: relpath }, activeProjects);
        const isSplitting = splittingInboxProjects.has(p);
        const isBusy = Boolean(isProcessing || isSplitting);
        const jobStatus = isProcessing ? (getInboxProjectJobStatus(p, relpath) || "running") : null;
        const btn = item.querySelector(".btn-select-smart");
        const deleteBtn = item.querySelector(".btn-delete-smart");
        const cb = item.querySelector(".smart-inbox-cb");
        const movieCb = item.querySelector(".smart-inbox-movie-cb");

        if (cb) {
            cb.disabled = isProcessing;
            if (isProcessing) {
                cb.style.opacity = "0.5";
                cb.style.cursor = "not-allowed";
            } else {
                cb.style.opacity = "1";
                cb.style.cursor = "pointer";
            }
        }
        if (movieCb) {
            movieCb.disabled = isProcessing;
            movieCb.style.opacity = isProcessing ? "0.5" : "1";
            movieCb.style.cursor = isProcessing ? "not-allowed" : "pointer";
        }

        if (isProcessing) {
            item.style.border = "1px solid rgba(0, 229, 255, 0.3)";
            item.style.background = "rgba(0, 229, 255, 0.03)";
        } else {
            item.style.border = "1px solid var(--border-light)";
            item.style.background = "rgba(255,255,255,0.02)";
        }

        if (deleteBtn) {
            deleteBtn.disabled = isBusy;
            if (isBusy) {
                deleteBtn.style.opacity = "0.5";
                deleteBtn.style.cursor = "not-allowed";
                deleteBtn.onclick = null;
            } else {
                deleteBtn.style.opacity = "1";
                deleteBtn.style.cursor = "pointer";
                deleteBtn.onclick = () => {
                    if (confirm(`Möchtest du das gesamte Inbox-Projekt "${p}" wirklich in die Quarantäne verschieben?`)) {
                        deleteProject(p);
                    }
                };
            }
        }

        const singleSplitBtns = typeof item.querySelectorAll === "function"
            ? Array.from(item.querySelectorAll(".btn-split-single-inbox"))
            : [];
        const splitButtons = [
            item.querySelector(".btn-toggle-split-panel"),
            item.querySelector(".btn-split-all-inbox"),
            ...singleSplitBtns,
        ].filter(Boolean);
        splitButtons.forEach((sBtn) => {
            sBtn.disabled = isBusy;
            sBtn.style.opacity = isBusy ? "0.5" : "";
            sBtn.style.cursor = isBusy ? "not-allowed" : "";
        });

        configureSmartInboxButton(btn, p, isProcessing, jobStatus);
        if (btn && !isProcessing && isSplitting) {
            btn.disabled = true;
            btn.style.opacity = "0.5";
            btn.style.cursor = "not-allowed";
        }
    });

    document.querySelectorAll("#smart-inbox-list .smart-inbox-group-row").forEach(row => updateGroupRowProcessingUI(row, activeProjects));
    document.querySelectorAll("#smart-inbox-group-banner .btn-banner-apply-group").forEach(applyBtn => {
        const members = Array.isArray(applyBtn._groupMembers) ? applyBtn._groupMembers : [];
        const isGroupProc = members.some(m => isInboxProjectProcessing(m, activeProjects));
        applyBtn.disabled = isGroupProc;
        applyBtn.style.opacity = isGroupProc ? "0.5" : "";
        applyBtn.style.cursor = isGroupProc ? "not-allowed" : "";
    });
    syncExclusiveCheckboxLocks();
}

function configureSmartInboxButton(btn, projectName, isProcessing, jobStatus = null) {
    if (!btn) return;
    btn.setAttribute("type", "button");
    if (isProcessing) {
        const resolvedStatus = (jobStatus && INBOX_JOB_STATUS_META[jobStatus]) ? jobStatus : (getInboxProjectJobStatus(projectName) || "running");
        const meta = INBOX_JOB_STATUS_META[resolvedStatus] || INBOX_JOB_STATUS_META.running;
        btn.className = `status-badge ${meta.badgeClass} btn-select-smart smart-inbox-status-badge`;
        btn.setAttribute("data-job-status", resolvedStatus);
        btn.setAttribute("aria-label", `${meta.label} – Warteschlange öffnen`);
        btn.title = "Warteschlange öffnen";
        btn.setAttribute("title", "Warteschlange öffnen");
        btn.style.whiteSpace = "nowrap";
        btn.style.cursor = "pointer";
        btn.style.opacity = "1";
        btn.disabled = false;
        btn.textContent = meta.label;
        bindSingleClickAction(btn, (e) => {
            if (e && typeof e.stopPropagation === "function") e.stopPropagation();
            openQueuePanel();
        });
        return;
    }

    btn.className = `btn ${isProcessing ? "btn-secondary" : "btn-primary"} btn-sm btn-select-smart`;
    btn.removeAttribute("data-job-status");
    btn.removeAttribute("aria-label");
    btn.removeAttribute("title");
    btn.title = "";
    btn.style.whiteSpace = "nowrap";
    btn.style.cursor = isProcessing ? "not-allowed" : "";
    btn.style.opacity = isProcessing ? "0.7" : "";
    btn.disabled = isProcessing;
    btn.innerHTML = isProcessing
        ? `<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="animation: spin 1s linear infinite; height: 12px; width: 12px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>In Bearbeitung...</span>`
        : `<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-zap" style="height: 12px; width: 12px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>Auswählen</span>`;
    bindSingleClickAction(btn, () => handleSmartInboxClick(
        projectName,
        btn.getAttribute("data-media-type") || "",
        btn.getAttribute("data-suggested-query") || ""
    ));
}

async function deleteProject(project) {
    try {
        const response = await fetch("/api/delete-project", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ project })
        });
        const data = await response.json();
        if (data.status === "success") {
            appendConsoleLog(`Ordner "${project}" wurde erfolgreich in Quarantäne verschoben.`);
            alert(`Ordner "${project}" wurde erfolgreich in Quarantäne verschoben.`);
            if (currentProject === project) {
                selectProject("");
            }
            await loadStatus();
        } else {
            alert(`Fehler beim Verschieben des Ordners in Quarantäne: ${data.error}`);
        }
    } catch (e) {
        console.error("Error deleting project:", e);
        alert(`Netzwerkfehler beim Verschieben des Ordners in Quarantäne.`);
    }
}

async function splitProjectFile(project, fileName) {
    if (!confirm(`Möchtest du die Datei "${fileName}" und alle zugehörigen Begleitdateien in ein separates Projekt abspalten?`)) {
        return;
    }

    try {
        const response = await fetch("/api/split-project-file", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ project, file_name: fileName })
        });
        const data = await response.json();
        if (data.status === "success") {
            appendConsoleLog(`✂️ Datei "${fileName}" wurde in das Projekt "${data.new_project}" abgespalten.`);
            await loadStatus();
            if (data.new_project) {
                selectProject(data.new_project);
            } else {
                selectProject(currentProject);
            }
        } else {
            alert(`Fehler beim Trennen der Datei: ${data.error}`);
        }
    } catch (e) {
        console.error("Error splitting project file:", e);
        alert(`Netzwerkfehler beim Trennen der Datei.`);
    }
}

// ==========================================================================
// SIZE ESTIMATION FOR H.265 CONVERSION
// ==========================================================================


async function updateSizeEstimation(mediaType) {
    const panelId = mediaType === "movie" ? "movie-size-estimate-panel" : "series-size-estimate-panel";
    const textId = mediaType === "movie" ? "movie-size-estimate-text" : "series-size-estimate-text";
    const convertId = mediaType === "movie" ? "movie-option-convert" : "series-option-convert";

    const panel = document.getElementById(panelId);
    const textEl = document.getElementById(textId);
    const convertCb = document.getElementById(convertId);

    if (!panel || !textEl || !convertCb) return;

    const sliderContainerId = mediaType === "movie" ? "movie-quality-slider-container" : "series-quality-slider-container";
    const sliderContainer = document.getElementById(sliderContainerId);

    if (!convertCb.checked) {
        panel.classList.add("hidden");
        if (sliderContainer) sliderContainer.classList.add("hidden");
        return;
    }

    if (sliderContainer) sliderContainer.classList.remove("hidden");

    const ctxPanel = document.getElementById(mediaType === "movie" ? "context-movie" : "context-series");
    if (ctxPanel && ctxPanel.classList.contains("hidden")) {
        panel.classList.add("hidden");
        return;
    }

    // Check if we have video files
    const videoFiles = projectFiles.filter(f => {
        const isDir = f.endsWith("/");
        if (isDir) return false;
        return INBOX_VIDEO_EXT_RE.test(f);
    });

    if (videoFiles.length === 0) {
        panel.classList.add("hidden");
        return;
    }

    const sliderId = mediaType === "movie" ? "movie-quality-slider" : "series-quality-slider";
    const sliderInput = document.getElementById(sliderId);
    const qualityVal = sliderInput ? parseInt(sliderInput.value, 10) : 60;

    panel.classList.remove("hidden");
    if (mediaType === "movie") {
        textEl.textContent = "Dateigrößen-Prognose: Test-Konvertierung läuft für präzise Schätzung (ca. 15 Sek.)...";
    } else {
        textEl.textContent = "Dateigrößen-Prognose: Test-Konvertierung der ersten Folge läuft (ca. 15 Sek.)...";
    }

    try {
        const response = await fetch("/api/estimate-conversion", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                project_name: currentProject,
                filenames: videoFiles,
                quality: qualityVal
            })
        });

        if (!response.ok) {
            textEl.textContent = "Dateigrößen-Prognose: Fehler bei der Berechnung";
            return;
        }

        const data = await response.json();
        const estimates = data.estimates || {};

        let totalSizeIn = 0;
        let totalSizeOut = 0;
        let successCount = 0;

        for (const [file, est] of Object.entries(estimates)) {
            if (est.size_in !== undefined && est.size_out !== undefined) {
                totalSizeIn += est.size_in;
                totalSizeOut += est.size_out;
                successCount++;
            }
        }

        if (successCount > 0 && totalSizeIn > 0) {
            const savings = totalSizeIn - totalSizeOut;
            const pct = Math.round((savings / totalSizeIn) * 100);

            const inStr = formatBytes(totalSizeIn);
            const outStr = formatBytes(totalSizeOut);

            textEl.textContent = `Voraussichtliche Ersparnis: ${inStr} → ~${outStr} (-${pct}%)`;
        } else {
            textEl.textContent = "Dateigrößen-Prognose nicht verfügbar";
        }

    } catch (e) {
        console.error("Error updating size estimation:", e);
        textEl.textContent = "Dateigrößen-Prognose: Verbindungsfehler";
    }
}

// ==========================================================================
// INBOX FILES SCANNING
// ==========================================================================
function selectProject(projectName, isDir = true) {
    currentProject = projectName;
    projectFiles = [];
    currentProjectCodecKnown = false;
    currentProjectHasInefficientVideo = false;
    currentShowProfileAutoH265 = null;
    window.isNfoAgentMode = false;

    window.nasFolderSelected = null;
    window.ytNasFolderSelected = null;

    // Reset local profile search
    const profileSearchInput = document.getElementById("series-local-profile-search");
    if (profileSearchInput) {
        profileSearchInput.value = "";
    }
    if (typeof allLocalProfiles !== "undefined") {
        renderLocalProfilesDropdown(allLocalProfiles);
    }

    // Reset manual mode variables
    isManualMovieMode = false;
    isManualSeriesMode = false;

    const manualMovieContainer = document.getElementById("manual-movie-container");
    if (manualMovieContainer) manualMovieContainer.classList.add("hidden");
    const manualSeriesContainer = document.getElementById("manual-series-container");
    if (manualSeriesContainer) manualSeriesContainer.classList.add("hidden");

    const btnManualMovie = document.getElementById("btn-manual-movie");
    if (btnManualMovie) {
        btnManualMovie.classList.remove("active");
        btnManualMovie.textContent = "Manuell eintragen";
    }
    const btnManualSeries = document.getElementById("btn-manual-series");
    if (btnManualSeries) {
        btnManualSeries.classList.remove("active");
        btnManualSeries.textContent = "Manuell eintragen";
    }

    const mMovieTitle = document.getElementById("manual-movie-title");
    if (mMovieTitle) mMovieTitle.value = "";
    const mMovieYear = document.getElementById("manual-movie-year");
    if (mMovieYear) mMovieYear.value = "";
    const mMoviePlot = document.getElementById("manual-movie-plot");
    if (mMoviePlot) mMoviePlot.value = "";
    const mSeriesTitle = document.getElementById("manual-series-title");
    if (mSeriesTitle) mSeriesTitle.value = "";
    const mSeriesPlot = document.getElementById("manual-series-plot");
    if (mSeriesPlot) mSeriesPlot.value = "";

    selectedMovie = null;
    selectedShow = null;
    selectShowRequestId++;
    detectExistingSeriesRequestId++;
    setSeriesCollectionsState([], { asBaseline: true });
    const moviePanel = document.getElementById("selected-movie-panel");
    if (moviePanel) moviePanel.classList.add("hidden");
    const showPanel = document.getElementById("selected-show-panel");
    if (showPanel) showPanel.classList.add("hidden");
    const movieResults = document.getElementById("movie-search-results");
    if (movieResults) movieResults.innerHTML = "";
    const seriesResults = document.getElementById("series-search-results");
    if (seriesResults) seriesResults.innerHTML = "";
    const matchContainer = document.getElementById("matching-panel-container");
    if (matchContainer) matchContainer.innerHTML = "";
    const seriesExec = document.getElementById("series-execution-panel");
    if (seriesExec) seriesExec.classList.add("hidden");

    // Update active state in UI list
    document.querySelectorAll(".project-item").forEach(item => {
        if (item.hasAttribute("data-project") && item.getAttribute("data-project") === projectName) {
            item.classList.add("active");
        } else {
            item.classList.remove("active");
        }
    });
    // Also remove active from system navs
    const navTools = document.getElementById("nav-tools-dashboard");
    if(navTools) navTools.classList.remove("active");
    const navSettings = document.getElementById("nav-settings-dashboard");
    if(navSettings) navSettings.classList.remove("active");
    const navDashboard = document.getElementById("nav-dashboard");
    if(navDashboard) navDashboard.classList.remove("active");

    // Hide context panels and reset mode cards on new project selection
    document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));
    ["movie", "series", "doku", "tools"].forEach(m => {
        const el = document.getElementById(`mode-${m}`);
        if (el) {
            el.classList.remove("active");
            el.setAttribute("aria-checked", "false");
        }
    });

    // Close NFO details panels by default
    const movieDetails = document.getElementById("movie-nfo-details");
    if (movieDetails) movieDetails.removeAttribute("open");
    const seriesDetails = document.getElementById("series-nfo-details");
    if (seriesDetails) seriesDetails.removeAttribute("open");

    applySmartConversionDefault(false, { codecKnown: false });
    triggerQualityHintUpdates();
    scanProject(projectName);
}

function isSmartConversionEnabled() {
    try {
        return currentSettings ? (currentSettings.smart_conversion_default !== false) : true;
    } catch (_) {
        return true;
    }
}

function getStoredConvertFallback(kind) {
    try {
        if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") {
            const raw = localStorage.getItem("conversionSettings");
            if (raw) {
                const parsed = JSON.parse(raw);
                const val = kind === "movie" ? parsed?.movieOptionConvert : parsed?.seriesOptionConvert;
                if (val !== undefined) return Boolean(val);
            }
        }
    } catch (_) {}
    return isSmartConversionEnabled();
}

function dispatchSafeChangeEvent(el) {
    if (!el || typeof el.dispatchEvent !== "function") return;
    const evt = typeof Event === "function" ? new Event("change") : { type: "change" };
    const res = el.dispatchEvent(evt);
    if (res && typeof res.catch === "function") res.catch(() => {});
}

function resolveMovieConvertDefault({
    hasInefficientVideo = currentProjectHasInefficientVideo,
    codecKnown = currentProjectCodecKnown,
    smartDefault = isSmartConversionEnabled(),
} = {}) {
    if (codecKnown) {
        return Boolean(smartDefault && hasInefficientVideo);
    }
    return getStoredConvertFallback("movie");
}

function resolveSeriesConvertDefault({
    hasInefficientVideo = currentProjectHasInefficientVideo,
    codecKnown = currentProjectCodecKnown,
    profileAutoH265 = currentShowProfileAutoH265,
    smartDefault = isSmartConversionEnabled(),
} = {}) {
    if (codecKnown && !hasInefficientVideo) {
        return false;
    }
    if (profileAutoH265 === "j" || profileAutoH265 === "n") {
        return profileAutoH265 === "j";
    }
    if (codecKnown) {
        return Boolean(smartDefault && hasInefficientVideo);
    }
    return getStoredConvertFallback("series");
}

function applySmartConversionDefault(hasInefficientVideo, { codecKnown = true } = {}) {
    currentProjectHasInefficientVideo = Boolean(hasInefficientVideo);
    currentProjectCodecKnown = Boolean(codecKnown);
    const movieShouldConvert = resolveMovieConvertDefault();
    const seriesShouldConvert = resolveSeriesConvertDefault();

    const movieConvertCb = document.getElementById("movie-option-convert");
    const seriesConvertCb = document.getElementById("series-option-convert");

    isApplyingSmartConversion = true;
    try {
        if (movieConvertCb) {
            movieConvertCb.checked = movieShouldConvert;
            dispatchSafeChangeEvent(movieConvertCb);
        }
        if (seriesConvertCb) {
            seriesConvertCb.checked = seriesShouldConvert;
            dispatchSafeChangeEvent(seriesConvertCb);
        }
    } finally {
        isApplyingSmartConversion = false;
    }
}

async function scanProject(project) {
    const reqScanSeq = ++scanProjectSeq;
    const isStaleScan = () => reqScanSeq !== scanProjectSeq || Boolean(currentProject && currentProject !== project);
    if (project !== currentScannedProject) {
        currentScannedProject = "";
        currentScannedIsSingleFile = false;
        currentScannedVideoFilenames = [];
        currentScannedHasInefficientVideo = false;
        currentScannedCodecKnown = false;
        currentScannedLocalMetadata = null;
        currentScannedFileDurationSeconds = null;
        currentScannedDetectedCollectionPrefix = null;
    }
    updateProjectProcessingStatus(activeProjectsProcessing);
    const title = document.getElementById("current-project-title");
    const path = document.getElementById("current-project-path");
    const statsContainer = document.getElementById("project-stats-container");
    const statsBadges = document.getElementById("stats-badges-container");
    const tbody = document.getElementById("files-table-body");

    // UI View Switching
    document.querySelectorAll(".view-panel").forEach(p => {
        p.classList.add("hidden");
        p.classList.remove("active");
    });
    document.getElementById("view-folder").classList.remove("hidden");
    document.getElementById("view-folder").classList.add("active");
    scrollToDetailTop();


    title.textContent = project === "" ? "Unsortierte Einzeldateien verarbeiten" : (project === "__inbox_recursive__" ? "Alle Dateien (inkl. Unterordner) verarbeiten" : `Projekt: ${project}`);
    path.textContent = "Scanne Ordner...";
    tbody.innerHTML = '<tr><td colspan="3" class="text-center"><div class="loading-spinner"></div></td></tr>';
    statsContainer.style.display = "none";

    const modeSelector = document.getElementById("folder-mode-selector");
    const recursiveNotice = document.getElementById("recursive-mode-notice");
    if (project === "__inbox_recursive__") {
        if (modeSelector) modeSelector.classList.add("hidden");
        if (recursiveNotice) recursiveNotice.classList.remove("hidden");
    } else {
        if (modeSelector) modeSelector.classList.remove("hidden");
        if (recursiveNotice) recursiveNotice.classList.add("hidden");
    }

    try {
        const response = await fetch(`/api/scan-project?project=${encodeURIComponent(project)}`);
        if (isStaleScan()) return;
        if (!response.ok) {
            if (response.status === 404 && project !== "") {
                console.warn(`Project folder "${project}" not found, redirecting home.`);
                if (typeof window.goHome === "function") {
                    window.goHome();
                } else {
                    document.querySelectorAll(".project-item").forEach(item => item.classList.remove("active"));
                    document.querySelectorAll(".view-panel").forEach(p => {
                        p.classList.add("hidden");
                        p.classList.remove("active");
                    });
                    const emptyView = document.getElementById("view-empty");
                    if (emptyView) {
                        emptyView.classList.remove("hidden");
                        emptyView.classList.add("active");
                    }
                    currentProject = "";
                    loadStatus();
                    scrollToDetailTop();
                }
                return;
            }
            tbody.innerHTML = '<tr><td colspan="3" class="text-center text-danger">Fehler beim Laden des Projektinhalts.</td></tr>';
            return;
        }

        const data = await response.json();
        if (isStaleScan()) return;
        currentScannedProject = project;
        currentScannedIsSingleFile = Boolean(data.is_single_file);
        if (Array.isArray(data.video_filenames)) {
            currentScannedVideoFilenames = data.video_filenames.map(String).filter(Boolean);
        } else {
            currentScannedVideoFilenames = (data.files || [])
                .filter((f) => {
                    const rel = String(f || "").replace(/\\/g, "/");
                    if (!rel || rel.endsWith("/")) return false;
                    const segments = rel.split("/").filter(Boolean);
                    if (segments.some((seg) => /^sample$/i.test(seg))) return false;
                    const base = segments[segments.length - 1] || "";
                    if (!INBOX_VIDEO_EXT_RE.test(base) || /sample/i.test(base)) return false;
                    return true;
                })
                .map((f) => String(f).replace(/\\/g, "/").split("/").pop())
                .filter(Boolean);
        }
        const hasExplicitScanCodec = typeof data.has_inefficient_video === "boolean";
        const scanCodecKnown = hasExplicitScanCodec && data.codec_checked !== false;
        currentScannedCodecKnown = scanCodecKnown;
        currentScannedHasInefficientVideo = Boolean(data.has_inefficient_video);
        currentScannedLocalMetadata = (data.local_metadata && typeof data.local_metadata === "object")
            ? data.local_metadata
            : null;
        currentScannedFileDurationSeconds = (typeof data.file_duration_seconds === "number" && data.file_duration_seconds > 0)
            ? Math.round(data.file_duration_seconds)
            : null;
        currentScannedDetectedCollectionPrefix = (typeof data.detected_collection_prefix === "string" && data.detected_collection_prefix.trim())
            ? data.detected_collection_prefix.trim()
            : null;
        if (scanCodecKnown) {
            applySmartConversionDefault(currentScannedHasInefficientVideo, { codecKnown: true });
        } else if (hasExplicitScanCodec && data.has_inefficient_video === true) {
            applySmartConversionDefault(true, { codecKnown: true });
        }
        const wizOverlay = document.getElementById("modal-film-wizard");
        if (wizOverlay && !wizOverlay.classList.contains("hidden") && typeof initFilmWizard === "function") {
            const wiz = initFilmWizard();
            if (wiz && typeof wiz.setProjectContext === "function") {
                wiz.setProjectContext({
                    projectName: project,
                    isDir: !currentScannedIsSingleFile,
                    videoFilenames: currentScannedVideoFilenames,
                    hasInefficientVideo: currentScannedHasInefficientVideo,
                    codecChecked: scanCodecKnown,
                    localMetadata: currentScannedLocalMetadata,
                    fileDurationSeconds: currentScannedFileDurationSeconds,
                    detectedCollectionPrefix: currentScannedDetectedCollectionPrefix,
                    smartConversionDefault: isSmartConversionEnabled(),
                });
            }
        }
        path.textContent = `Pfad: ${data.current_dir}`;
        projectFiles = data.files || [];
        activeSeriesGroupFiles = null;
        activeSeriesGroupName = "";
        if (typeof globalThis !== 'undefined') {
            globalThis.activeSeriesGroupFiles = null;
            globalThis.activeSeriesGroupName = "";
        }
        window.currentProjectFileNfoStatuses = data.file_nfo_statuses || {};
        if (Array.isArray(data.metadata_collections)) {
            setSeriesCollectionsState(data.metadata_collections, { asBaseline: true });
        }
        const resolveLatestScanType = () => {
            const latestOverride = inboxMediaTypeOverrides.get(project);
            const effectiveIsDoku = latestOverride === "doku"
                ? true
                : (latestOverride === "movie" || latestOverride === "tv")
                    ? false
                    : Boolean(data.is_doku);
            const nfoMediaType = (data.metadata_provider && (data.metadata_provider.startsWith("tmdb_movie") || data.metadata_provider === "ytdlp_movie"))
                ? "movie"
                : "series";
            let effectiveMediaType = nfoMediaType;
            if (latestOverride === "tv") {
                effectiveMediaType = "series";
            } else if (latestOverride === "movie" || latestOverride === "doku") {
                effectiveMediaType = "movie";
            }
            return { latestOverride, effectiveIsDoku, nfoMediaType, effectiveMediaType };
        };
        const initialScanType = resolveLatestScanType();
        currentProjectIsDoku = initialScanType.effectiveIsDoku;
        currentProjectSuggestedQuery = data.suggested_query || "";

        // Auto load existing metadata provider and id if found
        if (data.metadata_provider && data.metadata_id) {
            const startOverrideGen = inboxMediaTypeOverrideGen.get(project) || 0;

            setTimeout(() => {
                if (isStaleScan()) return;
                const latest = resolveLatestScanType();
                currentProjectIsDoku = latest.effectiveIsDoku;
                if ((inboxMediaTypeOverrideGen.get(project) || 0) !== startOverrideGen) return;

                const modeCard = document.getElementById(latest.effectiveMediaType === "series" ? "mode-series" : "mode-movie");
                if (modeCard) {
                    modeCard.click();
                }

                if (latest.effectiveMediaType === "series" && latest.nfoMediaType === "series") {
                    const metaObj = {
                        id: data.metadata_id,
                        provider: data.metadata_provider,
                        name: data.metadata_name || data.suggested_query || project,
                        metadata_collections: Array.isArray(data.metadata_collections) ? data.metadata_collections : []
                    };

                    setTimeout(() => {
                        if (isStaleScan()) return;
                        if ((inboxMediaTypeOverrideGen.get(project) || 0) !== startOverrideGen) return;
                        const latestBeforeShow = resolveLatestScanType();
                        currentProjectIsDoku = latestBeforeShow.effectiveIsDoku;
                        if (latestBeforeShow.effectiveMediaType !== "series") return;
                        selectShow(metaObj);
                    }, 100);
                }
            }, 100);
        }

        if (projectFiles.length === 0) {
            const emptyMsg = project === "" ? "Keine unsortierten Einzeldateien in der Hauptinbox gefunden." : (project === "__inbox_recursive__" ? "Keine Dateien in der gesamten Inbox (inkl. Unterordnern) gefunden." : "Dieser Ordner ist leer.");
            tbody.innerHTML = `<tr><td colspan="3" class="text-center text-muted">${emptyMsg}</td></tr>`;
            return;
        }

        // Render files list
        let rowsHtml = "";
        projectFiles.forEach(f => {
            const isDir = f.endsWith("/");
            const name = isDir ? f.slice(0, -1) : f;
            const ext = isDir ? "ordner" : f.split('.').pop().toLowerCase();
            const isVideo = !isDir && INBOX_VIDEO_EXT_RE.test(f);

            let badgeClass = "file-type-badge";
            if (isDir) badgeClass += " dir";
            else if (isVideo) badgeClass += " video";
            else if (['srt', 'vtt', 'ass', 'ssa', 'sub', 'idx'].includes(ext)) badgeClass += " subtitle";
            else if (ext === 'nfo') badgeClass += " nfo";

            let actionHtml = "";
            if (!isDir && isVideo && project !== "__inbox_recursive__" && !data.is_single_file && project !== "") {
                actionHtml = `<button class="btn btn-sm btn-split-file" data-project="${escapeHTML(project)}" data-file="${escapeHTML(name)}" title="In ein separates Projekt abspalten" style="background: rgba(255, 255, 255, 0.1); border: 1px solid var(--border-glass); color: var(--text-normal); cursor: pointer; padding: 3px 8px; border-radius: var(--radius-sm); font-size: 0.7rem; transition: all 0.2s ease;">Trennen</button>`;
            }

            rowsHtml += `
                <tr>
                    <td>${escapeHTML(name)}</td>
                    <td><span class="${badgeClass}">${isDir ? "ORDNER" : ext.toUpperCase()}</span></td>
                    <td style="text-align:right;">${actionHtml}</td>
                </tr>
            `;
        });
        tbody.innerHTML = rowsHtml;

        tbody.querySelectorAll(".btn-split-file").forEach(btn => {
            btn.addEventListener("click", () => {
                const proj = btn.getAttribute("data-project");
                const fname = btn.getAttribute("data-file");
                splitProjectFile(proj, fname);
            });
        });

        // Render statistics
        if (data.ext_counts && Object.keys(data.ext_counts).length > 0) {
            statsContainer.style.display = "block";
            let badgesHtml = "";
            for (const [ext, count] of Object.entries(data.ext_counts)) {
                badgesHtml += `<span class="stat-badge">${count}x .${ext}</span>`;
            }
            statsBadges.innerHTML = badgesHtml;
        }

        // Trigger size estimations for the currently active context panel if any
        const movieContext = document.getElementById("context-movie");
        const seriesContext = document.getElementById("context-series");
        if (movieContext && !movieContext.classList.contains("hidden")) {
            updateSizeEstimation("movie");
        }
        if (seriesContext && !seriesContext.classList.contains("hidden")) {
            updateSizeEstimation("series");
        }

    } catch (e) {
        if (isStaleScan()) return;
        tbody.innerHTML = `<tr><td colspan="3" class="text-center text-danger">Verbindungsfehler: ${e}</td></tr>`;
    }
}

// ==========================================================================
// AUTO MATCHING ALGORITHM
// ==========================================================================

async function detectExistingSeries(projectName) {
    const currentDetectId = ++detectExistingSeriesRequestId;
    const expectedProject = currentProject;
    if (!projectName) {
        searchSeries();
        return;
     }
    const nasDestId = document.getElementById("series-nas-destination").value;
    try {
        const url = `/api/series/detect?project_name=${encodeURIComponent(projectName)}&nas_destination_id=${encodeURIComponent(nasDestId)}`;
        const response = await fetch(url);
        if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
        if (response.ok) {
            const data = await response.json();
            if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
            if (data.found && data.show_id && data.provider) {
                console.log("[Auto-Detect] Found existing show:", data);
                selectShow({
                    id: data.show_id,
                    name: data.show_name || projectName,
                    provider: data.provider,
                    loadedFromNfo: true,
                    title: data.title,
                    year: data.year,
                    plot: data.plot,
                    mw_data: data.mw_data,
                    metadata_collections: Array.isArray(data.metadata_collections) ? data.metadata_collections : []
                });
                return;
            }
        }
    } catch (err) {
        if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
        console.error("Error in detectExistingSeries:", err);
    }
    if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
    autoMatchNasFolder("series-nas-folder-override", "series-nas-destination", projectName);
    searchSeries();
}

async function triggerSeriesMatchingFromFolder(folderName) {
    const currentDetectId = ++detectExistingSeriesRequestId;
    const expectedProject = currentProject;
    if (!folderName) return;

    // Show a loading spinner in the matching panel
    const matchingContainer = document.getElementById("matching-panel-container");
    if (matchingContainer) {
        matchingContainer.innerHTML = `
            <div class="loading-spinner"></div>
            <p class="text-center text-muted" style="margin-top:10px;">Lese tvshow.nfo...</p>
        `;
    }

    const nasDestId = document.getElementById("series-nas-destination").value;
    try {
        const url = `/api/series/detect?project_name=${encodeURIComponent(folderName)}&nas_destination_id=${encodeURIComponent(nasDestId)}`;
        const response = await fetch(url);
        if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
        if (response.ok) {
            const data = await response.json();
            if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
            if (data.found && data.show_id && data.provider) {
                console.log("[Folder Select] Found existing show from tvshow.nfo:", data);
                appendConsoleLog(`[System]: tvshow.nfo gefunden. Serie "${data.show_name}" wird geladen...`);
                selectShow({
                    id: data.show_id,
                    name: data.show_name || folderName,
                    provider: data.provider,
                    loadedFromNfo: true,
                    title: data.title,
                    year: data.year,
                    plot: data.plot,
                    mw_data: data.mw_data,
                    metadata_collections: Array.isArray(data.metadata_collections) ? data.metadata_collections : []
                });
                return;
            }
        }
    } catch (err) {
        if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;
        console.error("Error in triggerSeriesMatchingFromFolder detect:", err);
    }
    if (currentDetectId !== detectExistingSeriesRequestId || currentProject !== expectedProject) return;

    // Clear the loading spinner since no existing tvshow.nfo was found
    if (matchingContainer) {
        matchingContainer.innerHTML = "";
    }

    // If tvshow.nfo not found, trigger online search automatically
    appendConsoleLog(`[System]: Keine tvshow.nfo gefunden. Starte Online-Suche nach "${folderName}"...`);
    const searchQueryInput = document.getElementById("series-search-query");
    if (searchQueryInput) {
        const cleanQuery = folderName.replace(/\([0-9]{4}\)/g, "").replace(/_/g, " ").trim();
        searchQueryInput.value = cleanQuery;
        searchSeries();
    }
}

// ==========================================================================
// SEARCH & METADATA HANDLERS (SERIES & MOVIES)
// ==========================================================================
const SERIES_SEARCH_TIMEOUT_MS = 30000;
let currentSearchSeriesController = null;
let lastSearchSeriesQuery = "";
let searchSeriesRequestSeq = 0;

function openMovieOrDokuFromSeriesSearch(targetMediaType, showObj, wizardQuery, isDokuContext) {
    const wizardMediaType = (targetMediaType === "doku" || isDokuContext) ? "doku" : "movie";
    if (typeof openFilmWizard === "function" && document.getElementById("modal-film-wizard")) {
        document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));
        if (currentProject && typeof handleWizardMediaTypeChange === "function") {
            handleWizardMediaTypeChange(currentProject, wizardMediaType);
        }
        const defaultDestId = wizardMediaType === "doku"
            ? getCatIdBySub("/Dokus/Einzelne Dokus", "3")
            : getCatIdBySub("/Filme", "1");
        for (const id of ["movie-nas-destination", "movie-pcloud-destination"]) {
            const el = document.getElementById(id);
            if (el) el.value = defaultDestId;
        }
        const movieQueryInput = document.getElementById("movie-search-query");
        if (movieQueryInput) movieQueryInput.value = wizardQuery;
        const projCtx = resolveWizardProjectContext(currentProject);
        openFilmWizard({
            mediaType: wizardMediaType, query: wizardQuery, projectName: currentProject,
            isDir: projCtx.isDir, videoFilenames: projCtx.videoFilenames,
            hasInefficientCodec: projCtx.hasInefficientCodec, codecChecked: projCtx.codecChecked,
            localMetadata: projCtx.localMetadata, fileDurationSeconds: projCtx.fileDurationSeconds,
            detectedCollectionPrefix: projCtx.detectedCollectionPrefix,
            smartConversionDefault: isSmartConversionEnabled(),
            resolveDefaultDestinationId: (mt) => (mt === "doku" ? getCatIdBySub("/Dokus/Einzelne Dokus", "3") : getCatIdBySub("/Filme", "1")),
            onMediaTypeChange: handleWizardMediaTypeChange, onSwitchToSeries: switchWizardProjectToSeries,
            onProcessSuccess: () => connectLogStream(), onPersistOptions: saveConversionSettings,
            onClosed: () => { if (typeof window.goHome === "function") window.goHome(); }, onLog: appendConsoleLog
        });
        return true;
    }

    document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));
    document.getElementById("context-movie").classList.remove("hidden");
    const movieHeader = document.getElementById("context-movie-header");
    if (movieHeader) { movieHeader.textContent = "Doku verarbeiten"; movieHeader.innerText = "Doku verarbeiten"; }
    document.getElementById("movie-search-query").value = wizardQuery;
    selectMovie(showObj);
    return false;
}

async function searchSeries() {
    const query = document.getElementById("series-search-query").value.trim();
    const resultsContainer = document.getElementById("series-search-results");

    if (!query) return;

    if (currentSearchSeriesController) {
        currentSearchSeriesController.abort();
    }
    const localController = new AbortController();
    currentSearchSeriesController = localController;
    lastSearchSeriesQuery = query;
    const seq = ++searchSeriesRequestSeq;
    let didTimeout = false;
    const deadlineId = setTimeout(() => {
        didTimeout = true;
        localController.abort();
    }, SERIES_SEARCH_TIMEOUT_MS);

    resultsContainer.innerHTML = '<div class="loading-spinner"></div>';

    try {

        const destId = getCatIdBySub("/Dokus/Doku-Serien", "4");
        const nasDestSelect = document.getElementById("series-nas-destination");
        const isDokuDest = Boolean(nasDestSelect && nasDestSelect.value === destId);
        const isDokuQuery = query.toLowerCase().includes("doku") || query.toLowerCase().includes("dokumentation");
        const isDokuContext = Boolean(isDokuDest || isDokuQuery || currentProjectIsDoku);
        const searchType = "tv";

        const response = await fetch(`/api/search?type=${searchType}&q=${encodeURIComponent(query)}`, {
            signal: localController.signal
        });
        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || `HTTP-Fehler ${response.status}`);
        }
        const data = await response.json();
        if (!Array.isArray(data)) {
            throw new Error(data.error || "Unerwartetes Antwortformat vom Server");
        }

        if (query !== lastSearchSeriesQuery) return;

        if (data.length === 0) {
            resultsContainer.innerHTML = '<p class="text-muted text-center" style="padding:15px;">Keine Serie gefunden.</p>';
            return;
        }

        // Auto-select if URL query returns exactly one result
        const isUrlSearch = query.startsWith("http://") || query.startsWith("https://");
        if (isUrlSearch && data.length === 1) {
            const item = data[0];
            const targetMediaType = item.media_type;
            const showObj = {
                id: item.id,
                name: item.name,
                provider: item.provider
            };

            resultsContainer.innerHTML = "";
            if (targetMediaType === "movie" || targetMediaType === "doku") {
                openMovieOrDokuFromSeriesSearch(targetMediaType, showObj, isUrlSearch ? query : showObj.name, isDokuContext);
            } else {
                selectShow(showObj);
            }
            return;
        }

        let html = "";
        data.forEach(item => {
            let badge = "";
            if (item.media_type === "movie") {
                badge = `<span class="badge badge-movie" style="background: var(--primary); padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 8px;">Film</span>`;
            } else if (item.media_type === "doku") {
                badge = `<span class="badge badge-movie" style="background: var(--primary); padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 8px;">Doku</span>`;
            }

            const escapedId = escapeHTML(item.id);
            const escapedName = escapeHTML(item.name);
            const escapedProvider = escapeHTML(item.provider);
            const escapedMediaType = escapeHTML(item.media_type);
            html += `
                <div class="search-item" data-id="${escapedId}" data-name="${escapedName}" data-provider="${escapedProvider}" data-media-type="${escapedMediaType}">
                    <div class="search-item-name">${badge}${escapedName}</div>
                    <div class="search-item-provider">Metadatendienst: ${escapedProvider}</div>
                </div>
            `;
        });
        resultsContainer.innerHTML = html;

        // Bind selection clicks
        resultsContainer.querySelectorAll(".search-item").forEach(item => {
            item.addEventListener("click", () => {
                // Visual feedback: remove selected class from all, add to this
                resultsContainer.querySelectorAll(".search-item").forEach(i => {
                    i.style.background = "";
                    i.style.borderColor = "var(--border-light)";
                });
                item.style.background = "var(--primary-light)";
                item.style.borderColor = "var(--primary)";

                const targetMediaType = item.getAttribute("data-media-type");
                const showObj = {
                    id: item.getAttribute("data-id"),
                    name: item.getAttribute("data-name"),
                    provider: item.getAttribute("data-provider")
                };

                if (targetMediaType === "movie" || targetMediaType === "doku") {
                    const openedWizard = openMovieOrDokuFromSeriesSearch(
                        targetMediaType,
                        showObj,
                        isUrlSearch ? query : showObj.name,
                        isDokuContext
                    );
                    if (!openedWizard) {
                        setTimeout(() => {
                            const panel = document.getElementById("selected-movie-panel");
                            if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 200);
                    }
                } else {
                    selectShow(showObj);

                    setTimeout(() => {
                        const panel = document.getElementById("selected-show-panel");
                        if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 200);
                }
            });
        });

    } catch (e) {
        if (e.name === 'AbortError') {
            if (didTimeout && seq === searchSeriesRequestSeq) {
                resultsContainer.innerHTML = '<p class="text-center text-danger">Suchfehler: Zeitüberschreitung nach 30 Sekunden. Bitte erneut versuchen.</p>';
            }
            return; // Ignore aborted requests
        }
        if (query !== lastSearchSeriesQuery) return;
        resultsContainer.innerHTML = `<p class="text-center text-danger">Suchfehler: ${e.message || e}</p>`;
    } finally {
        clearTimeout(deadlineId);
    }
}

function renderProviderInfo(element, providerName, id, loadedFromNfo) {
    if (!element) return;
    element.innerHTML = "";
    element.className = "provider-badge-container";
    element.style.display = "flex";
    element.style.flexWrap = "wrap";
    element.style.gap = "8px";
    element.style.alignItems = "center";
    element.style.marginTop = "8px";
    element.style.marginBottom = "12px";

    // Source Badge (NAS or Online)
    const srcBadge = document.createElement("span");
    srcBadge.className = "source-badge";
    if (loadedFromNfo) {
        srcBadge.textContent = "NAS (tvshow.nfo)";
        srcBadge.style.background = "rgba(139, 92, 246, 0.15)";
        srcBadge.style.color = "#a78bfa";
        srcBadge.style.border = "1px solid rgba(139, 92, 246, 0.35)";
    } else {
        srcBadge.textContent = "Online-Suche";
        srcBadge.style.background = "rgba(59, 130, 246, 0.15)";
        srcBadge.style.color = "#60a5fa";
        srcBadge.style.border = "1px solid rgba(59, 130, 246, 0.35)";
    }
    element.appendChild(srcBadge);

    // Provider Badge
    const provBadge = document.createElement("span");
    let displayProvider = (providerName || "unbekannt").toLowerCase();

    if (displayProvider === "tvdb") {
        provBadge.className = "provider-badge tvdb";
        provBadge.textContent = "Metadatendienst: TVDB";
    } else if (displayProvider === "tmdb_tv" || displayProvider === "tmdb") {
        provBadge.className = "provider-badge tmdb";
        provBadge.textContent = "Metadatendienst: TMDb";
    } else if (displayProvider === "mediathek") {
        provBadge.className = "provider-badge mediathek";
        provBadge.textContent = "Metadatendienst: Mediathek";
    } else if (displayProvider === "ytdlp" || displayProvider === "youtube") {
        provBadge.className = "provider-badge ytdlp";
        provBadge.textContent = "Metadatendienst: YouTube / yt-dlp";
    } else if (displayProvider === "manual" || displayProvider === "manuell") {
        provBadge.className = "provider-badge manual";
        provBadge.textContent = "Metadatendienst: Manuell";
    } else {
        provBadge.className = "provider-badge manual";
        provBadge.textContent = "Metadatendienst: " + providerName.toUpperCase();
    }
    element.appendChild(provBadge);

    // ID Badge/Text
    const idStr = id !== null && id !== undefined ? String(id) : "";
    if (idStr && idStr !== "null" && idStr !== "undefined" && !idStr.startsWith("{")) {
        const idBadge = document.createElement("span");
        idBadge.className = "provider-badge manual"; // use simple styling
        idBadge.style.background = "rgba(255, 255, 255, 0.05)";
        idBadge.style.color = "var(--text-muted)";
        idBadge.style.border = "1px solid var(--border-glass)";
        idBadge.textContent = `ID: ${idStr}`;
        element.appendChild(idBadge);
    }
}

async function selectShow(show) {
    selectShowRequestId++;
    detectExistingSeriesRequestId++;
    const currentRequestId = selectShowRequestId;
    const hadPreviousShow = Boolean(selectedShow);
    selectedShow = show;
    window.currentShowHasCustomProfile = false;
    currentShowProfileAutoH265 = null;
    ensureSeriesCollectionsPicker();
    if (seriesCollectionsPicker && typeof seriesCollectionsPicker.setMatchContext === "function") {
        seriesCollectionsPicker.setMatchContext(null);
    }
    const hasExplicitShowCollections = Array.isArray(show?.metadata_collections);
    if (hasExplicitShowCollections) {
        setSeriesCollectionsState(show.metadata_collections, { asBaseline: true });
    } else if (hadPreviousShow) {
        setSeriesCollectionsState([], { asBaseline: true });
    } else {
        seriesOriginalCollections = [];
    }

    // Update local profile dropdown selection to match this show if possible
    const localProfileSelect = document.getElementById("series-local-profile-select");
    if (localProfileSelect) {
        let found = false;
        const normalizeCompareName = (name) => {
            if (!name) return "";
            return name.toLowerCase().replace(/[^a-z0-9]/g, "");
        };
        const normS = normalizeCompareName(show.name);

        for (let i = 0; i < localProfileSelect.options.length; i++) {
            const opt = localProfileSelect.options[i];
            if (opt.value) {
                try {
                    const pData = JSON.parse(opt.value);
                    const normP = normalizeCompareName(pData.show_name);
                    const normF = pData.filename ? normalizeCompareName(pData.filename.replace(".json", "")) : "";

                    const idMatch = (pData.show_id && show.id && String(pData.show_id) === String(show.id) && pData.provider === show.provider);

                    if (idMatch ||
                        pData.show_name === show.name ||
                        (normP && normP === normS) ||
                        (normF && normF === normS)) {
                        localProfileSelect.selectedIndex = i;
                        found = true;
                        break;
                    }
                } catch(e) {}
            }
        }
        if (!found) {
            localProfileSelect.value = "";
        }
    }

    const overrideInput = document.getElementById("series-nas-folder-override");
    const matchStatusLabel = document.getElementById("series-nas-folder-match-status");
    if (matchStatusLabel) {
        matchStatusLabel.classList.add("hidden");
        matchStatusLabel.textContent = "";
    }

    const panel = document.getElementById("selected-show-panel");
    const title = document.getElementById("selected-show-title");
    const provider = document.getElementById("selected-show-provider-info");
    const seasonsInfo = document.getElementById("selected-show-seasons-info");

    title.textContent = show.name;
    renderProviderInfo(provider, show.provider, show.id, show.loadedFromNfo);
    seasonsInfo.textContent = "Lade Staffel-Informationen...";
    panel.classList.remove("hidden");

    const clearBtn = document.getElementById("btn-clear-profile-selection");
    if (clearBtn) clearBtn.classList.remove("hidden");

    // Reset and close series details collapsible block
    const seriesDetails = document.getElementById("series-nfo-details");
    if (seriesDetails) {
        seriesDetails.removeAttribute("open");
    }
    const seriesNfoTitle = document.getElementById("series-nfo-title");
    const seriesNfoYear = document.getElementById("series-nfo-year");
    const seriesNfoPlot = document.getElementById("series-nfo-plot");
    if (seriesNfoTitle) seriesNfoTitle.value = show.name;
    if (seriesNfoYear) seriesNfoYear.value = "";
    if (seriesNfoPlot) seriesNfoPlot.value = "Lade Metadaten...";

    const hasLocalMetadata = show.loadedFromNfo === true && (
        (show.title && show.title.trim().length > 0) ||
        (show.year && String(show.year).trim().length > 0) ||
        (show.plot && show.plot.trim().length > 0)
    );

    if (hasLocalMetadata) {
        if (seriesNfoTitle) seriesNfoTitle.value = show.title || "";
        if (seriesNfoYear) seriesNfoYear.value = show.year || "";
        if (seriesNfoPlot) seriesNfoPlot.value = show.plot || "";
        if (currentScannedDetectedCollectionPrefix) {
            applyPickerMatchContextSafe(ensureSeriesCollectionsPicker(), { showcase_prefix: currentScannedDetectedCollectionPrefix }, { mediaType: "tvshow", title: show.title || show.name || "", plot: show.plot || "", filename: currentProject || "" });
        }
    } else {
        // Fetch and populate show NFO metadata (background thread, guarded)
        let tvFetchUrl = `/api/metadata/fetch?media_type=tv&provider=${encodeURIComponent(show.provider)}&show_id=${encodeURIComponent(show.id)}`;
        if (currentProject) tvFetchUrl += `&filename=${encodeURIComponent(currentProject)}`;
        if (currentScannedDetectedCollectionPrefix) tvFetchUrl += `&showcase_prefix=${encodeURIComponent(currentScannedDetectedCollectionPrefix)}`;
        fetch(tvFetchUrl)
            .then(res => {
                if (currentRequestId !== selectShowRequestId) return null;
                return res.json();
            })
            .then(data => {
                if (!data || currentRequestId !== selectShowRequestId) return;
                if (seriesNfoTitle && data.title) seriesNfoTitle.value = data.title;
                if (seriesNfoYear && data.year) seriesNfoYear.value = data.year;
                if (seriesNfoPlot) seriesNfoPlot.value = data.plot || "";
                applyPickerMatchContextSafe(ensureSeriesCollectionsPicker(), data, { mediaType: "tvshow", title: data.title || show.name || "", plot: data.plot || "", filename: currentProject || "", fallbackPrefix: currentScannedDetectedCollectionPrefix || "" });
            })
            .catch(err => {
                console.error("Error fetching show NFO preview:", err);
                if (currentRequestId === selectShowRequestId && seriesNfoPlot) {
                    seriesNfoPlot.value = "";
                }
            });
    }

    // Safely update the mw_data UI panel
    const mwDataContainer = document.getElementById("selected-show-mw-data");
    const mwUrlSpan = document.getElementById("selected-show-mw-url");
    const mwSyncSpan = document.getElementById("selected-show-mw-sync");
    updateMwDataPanel(mwDataContainer, mwUrlSpan, mwSyncSpan, show.mw_data);

    // 1. Find folder on NAS (AWAIT)
    let nasFolder = cleanSeriesName(show.name);
    let matchedExistingFolder = "";
    const destSelect = document.getElementById("series-nas-destination");
    const destVal = destSelect ? destSelect.value : "";
    if (window.nasFolderSelected) {
        nasFolder = window.nasFolderSelected;
        matchedExistingFolder = window.nasFolderSelected;
    } else {
        try {
            const res = await fetch(`/api/series/find-folder-by-id?provider=${encodeURIComponent(show.provider)}&show_id=${encodeURIComponent(show.id)}&destination_id=${encodeURIComponent(destVal)}`);
            if (currentRequestId !== selectShowRequestId) return;
            if (res.ok) {
                const data = await res.json();
                if (currentRequestId !== selectShowRequestId) return;
                if (data.folder) {
                    nasFolder = data.folder;
                    matchedExistingFolder = data.folder;
                    if (matchStatusLabel) {
                        matchStatusLabel.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; color:var(--success);"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check-circle" style="height:12px; width:12px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>Zugeordnet zu existierendem NAS-Ordner: ${escapeHTML(data.folder)}</span>`;
                        matchStatusLabel.classList.remove("hidden");
                    }
                }
            }
        } catch (err) {
            console.error("Error finding folder by show ID:", err);
        }
    }
    if (matchedExistingFolder && !hasExplicitShowCollections) {
        try {
            const detRes = await fetch(`/api/series/detect?project_name=${encodeURIComponent(matchedExistingFolder)}&nas_destination_id=${encodeURIComponent(destVal)}`);
            if (currentRequestId !== selectShowRequestId) return;
            if (detRes.ok) {
                const detData = await detRes.json();
                if (currentRequestId !== selectShowRequestId) return;
                if (Array.isArray(detData?.metadata_collections)) {
                    const existingCols = normalizeCollectionsListSafe(detData.metadata_collections);
                    const currentPickerCols = (seriesCollectionsPicker && typeof seriesCollectionsPicker.getSelected === "function")
                        ? normalizeCollectionsListSafe(seriesCollectionsPicker.getSelected())
                        : normalizeCollectionsListSafe(seriesSelectedCollections);
                    seriesOriginalCollections = existingCols.map((c) => ({ ...c }));
                    const mergedCols = normalizeCollectionsListSafe([...existingCols, ...currentPickerCols]);
                    setSeriesCollectionsState(mergedCols, { asBaseline: false });
                }
            }
        } catch (detErr) {
            console.error("Error loading existing series collections for folder:", detErr);
        }
    }
    if (overrideInput) {
        overrideInput.value = nasFolder;
    }
    autoMatchNasFolder("series-nas-folder-override", "series-nas-destination", nasFolder);

    let hasLoadedAllSeasons = false;

    // 2. Fetch and apply profile settings (AWAIT)
    try {
        const profRes = await fetch(`/api/profile?show_name=${encodeURIComponent(show.name)}`);
        if (currentRequestId !== selectShowRequestId) return;
        if (profRes.ok) {
            const profile = await profRes.json();
            if (currentRequestId !== selectShowRequestId) return;
            if (profile) {
                window.currentShowHasCustomProfile = !!profile.is_custom;
                const hasProfilePref = Boolean(profile.is_custom || profile.auto_h265 === "j");
                currentShowProfileAutoH265 = hasProfilePref ? (profile.auto_h265 === "j" ? "j" : "n") : null;

                // Apply auto_h265 (respecting known efficient codecs like AV1/HEVC/VP9)
                const convertCb = document.getElementById("series-option-convert");
                if (convertCb) {
                    convertCb.checked = resolveSeriesConvertDefault();
                }

                // Apply copy_to_nas
                const nasCb = document.getElementById("series-option-copy-nas");
                if (nasCb) {
                    if (profile.copy_to_nas !== undefined) {
                        nasCb.checked = profile.copy_to_nas;
                    } else {
                        nasCb.checked = true; // default
                    }
                    nasCb.dispatchEvent(new Event('change'));
                }

                // Apply copy_to_pcloud
                const pcloudCb = document.getElementById("series-option-copy-pcloud");
                if (pcloudCb) {
                    if (profile.copy_to_pcloud !== undefined) {
                        pcloudCb.checked = profile.copy_to_pcloud;
                    } else {
                        pcloudCb.checked = (profile.pcloud_sonstiges === "j");
                    }
                    pcloudCb.dispatchEvent(new Event('change'));
                }

                // Apply destination category (wrapped in programmatic change block to prevent override sync)
                const nasSelect = document.getElementById("series-nas-destination");
                const pcloudSelect = document.getElementById("series-pcloud-destination");

                window.isProgrammaticCategoryChange = true;
                try {
                    if (nasSelect) {
                        if (profile.nas_destination_id) {
                            nasSelect.value = profile.nas_destination_id;
                        } else {
                            nasSelect.value = "2"; // Default for Serien
                        }
                        nasSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }

                    if (pcloudSelect) {
                        if (profile.pcloud_destination_id) {
                            pcloudSelect.value = profile.pcloud_destination_id;
                        } else {
                            if (profile.pcloud_sonstiges === "j") {
                                pcloudSelect.value = "6"; // Sonstiges category ID
                            } else {
                                pcloudSelect.value = "2"; // Serien category ID
                            }
                        }
                        pcloudSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                } finally {
                    window.isProgrammaticCategoryChange = false;
                }

                // Apply force_absolute_season_1
                const absoluteCb = document.getElementById("series-option-absolute-numbering");
                if (absoluteCb) {
                    absoluteCb.checked = !!profile.force_absolute_season_1;
                    absoluteCb.dispatchEvent(new Event('change', { bubbles: true }));
                }

                // Apply all_seasons
                const allSeasonsCb = document.getElementById("series-all-seasons");
                if (allSeasonsCb) {
                    allSeasonsCb.checked = !!profile.all_seasons;
                    const seasonInput = document.getElementById("series-season-num");
                    if (seasonInput) {
                        if (allSeasonsCb.checked) {
                            seasonInput.disabled = true;
                            seasonInput.style.opacity = "0.5";
                            hasLoadedAllSeasons = true;
                        } else {
                            seasonInput.disabled = false;
                            seasonInput.style.opacity = "1";
                        }
                    }
                }
            }
        }
    } catch (err) {
        console.error("Error loading show profile:", err);
    }

    // 3. Auto-routing destination for Dokus (default fallback before profile application)
    const nameLower = show.name.toLowerCase();
    const isDoku = nameLower.includes("doku") || nameLower.includes("dokumentation") || currentProjectIsDoku;
    if (isDoku) {
        const destId = getCatIdBySub("/Dokus/Doku-Serien", "4");
        const nasSelect = document.getElementById("series-nas-destination");
        const pcloudSelect = document.getElementById("series-pcloud-destination");
        if (nasSelect) {
            nasSelect.value = destId;
            nasSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (pcloudSelect) {
            pcloudSelect.value = destId;
            pcloudSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    // 4. Fetch NAS seasons now that profile and correct folder/destination is loaded (AWAIT)
    await fetchNasSeasons(currentRequestId);
    if (currentRequestId !== selectShowRequestId) return;

    updateSizeEstimation("series");

    try {
        const response = await fetch(`/api/fetch-show-info?provider=${show.provider}&show_id=${show.id}`);
        if (currentRequestId !== selectShowRequestId) return;
        const data = await response.json();
        if (currentRequestId !== selectShowRequestId) return;
        seasonsInfo.textContent = data.info || "Keine Info gefunden";
    } catch (e) {
        if (currentRequestId === selectShowRequestId) {
            seasonsInfo.textContent = "Fehler beim Laden der Details.";
        }
    }

    if (hasLoadedAllSeasons) {
        fetchEpisodes(currentRequestId);
    } else {
        // Auto guess season
        const videoFiles = projectFiles.filter(f => {
            const isDir = f.endsWith("/");
            if (isDir) return false;
            const ext = f.split('.').pop().toLowerCase();
            return ['mp4', 'mkv', 'avi', 'webm', 'mov', 'ts', 'm2ts', 'flv', '3gp', 'wmv'].includes(ext);
        });

        if (videoFiles.length > 0) {
            try {
                const guessResponse = await fetch("/api/guess-season", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        provider: show.provider,
                        show_id: show.id,
                        filenames: videoFiles
                    })
                });
                if (currentRequestId !== selectShowRequestId) return;
                if (guessResponse.ok) {
                    const guessData = await guessResponse.json();
                    if (currentRequestId !== selectShowRequestId) return;
                    if (guessData.season) {
                        const seasonInput = document.getElementById("series-season-num");
                        if (seasonInput) {
                            seasonInput.value = guessData.season;
                        }
                        // Automatically trigger fetchEpisodes to populate matrix!
                        fetchEpisodes(currentRequestId);
                    }
                }
            } catch (err) {
                console.error("Error guessing season:", err);
            }
        }
    }
}

async function fetchEpisodes(requestId = null) {
    if (requestId && typeof requestId !== 'number') {
        requestId = null; // Ignore Event objects from click listeners
    }
    const targetRequestId = requestId !== null ? requestId : selectShowRequestId;
    if (!selectedShow) return;

    const allSeasonsCb = document.getElementById("series-all-seasons");
    const isAllSeasons = allSeasonsCb && allSeasonsCb.checked;
    const season = isAllSeasons ? "all" : document.getElementById("series-season-num").value;
    const matchingContainer = document.getElementById("matching-panel-container");
    const execPanel = document.getElementById("series-execution-panel");

    matchingContainer.innerHTML = '<div class="loading-spinner"></div>';
    execPanel.classList.add("hidden");

    if (isManualSeriesMode) {
        renderMatchingMatrix();
        execPanel.classList.remove("hidden");
        return;
    }

    try {
        const response = await fetch(`/api/fetch-episodes?provider=${selectedShow.provider}&show_id=${selectedShow.id}&season=${season}`);
        if (targetRequestId !== selectShowRequestId) return;
        episodesData = await response.json();
        if (targetRequestId !== selectShowRequestId) return;

        if (Object.keys(episodesData).length === 0) {
            matchingContainer.innerHTML = '<p class="text-center text-danger">Keine Episoden gefunden.</p>';
            return;
        }

        // Get video files
        const videoFiles = projectFiles.filter(f => {
            const isDir = f.endsWith("/");
            if (isDir) return false;
            const ext = f.split('.').pop().toLowerCase();
            return ['mp4', 'mkv', 'avi', 'webm', 'mov', 'ts', 'm2ts', 'flv', '3gp', 'wmv'].includes(ext);
        });

        let matches = {};
        let duplicates = {};
        const nasDestEl = document.getElementById("series-nas-destination");
        const nasFolderEl = document.getElementById("series-nas-folder-override");
        if (videoFiles.length > 0) {
            try {
                const matchResponse = await fetch('/api/match-episodes', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        provider: selectedShow.provider,
                        show_id: selectedShow.id,
                        season: season,
                        filenames: videoFiles,
                        show_name: selectedShow.name,
                        nas_destination_id: nasDestEl ? nasDestEl.value : null,
                        nas_show_folder: nasFolderEl ? nasFolderEl.value : null
                    })
                });
                if (targetRequestId !== selectShowRequestId) return;
                if (matchResponse.ok) {
                    const matchData = await matchResponse.json();
                    if (targetRequestId !== selectShowRequestId) return;
                    matches = matchData.matches || {};
                    duplicates = matchData.duplicates || {};
                }
            } catch (err) {
                console.error("Error matching episodes:", err);
            }
        }

        if (targetRequestId !== selectShowRequestId) return;
        renderMatchingMatrix(matches, duplicates);
        execPanel.classList.remove("hidden");

    } catch (e) {
        matchingContainer.innerHTML = `<p class="text-center text-danger">Fehler beim Episoden-Laden: ${e}</p>`;
    }
}

function renderMatchingMatrix(matches = {}, duplicates = {}) {
    const container = document.getElementById("matching-panel-container");

    // Filter only local video files
    const videoFiles = projectFiles.filter(f => {
        const isDir = f.endsWith("/");
        if (isDir) return false;
        const ext = f.split('.').pop().toLowerCase();
        return ['mp4', 'mkv', 'avi', 'webm', 'mov', 'ts', 'm2ts', 'flv', '3gp', 'wmv'].includes(ext);
    });

    if (videoFiles.length === 0) {
        container.innerHTML = '<p class="text-center text-warning">Keine Videodateien im Projektordner zum Zuordnen gefunden.</p>';
        return;
    }

    if (isManualSeriesMode) {
        let html = "";
        const defaultSeason = document.getElementById("series-season-num")?.value || "1";

        videoFiles.forEach((file, index) => {
            let seasonVal = defaultSeason;
            let episodeVal = (index + 1).toString();
            const fileName = file ? file.split(/[/\\]/).pop() : file;

            // Try to parse season and episode from filename
            const guessedStr = guessSeasonAndEpisode(fileName);
            if (guessedStr) {
                const s_e_match = guessedStr.match(/^S(\d+)E(\d+)$/i);
                if (s_e_match) {
                    seasonVal = parseInt(s_e_match[1], 10).toString();
                    episodeVal = parseInt(s_e_match[2], 10).toString();
                }
            } else {
                const guessedEp = guessEpisodeNumber(fileName);
                if (guessedEp !== null && !isNaN(guessedEp)) {
                    episodeVal = guessedEp.toString();
                }
            }

            const cleanTitle = cleanFilenameForManualTitle(fileName);

            html += `
                <div class="matching-row manual-matching-row" data-file="${escapeHTML(file)}" style="display: flex; flex-direction: column; gap: 10px; padding: 15px; border: 1px solid var(--border-glass); border-radius: var(--radius-md); margin-bottom: 15px; background: rgba(255,255,255,0.02);">
                    <div style="font-weight: bold; color: var(--text-main); word-break: break-all;">${escapeHTML(file)}</div>

                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 15px;">
                        <div>
                            <label style="display:block; font-size:11px; color:var(--text-muted); margin-bottom:5px;">Staffel:</label>
                            <input type="number" class="manual-season" id="manual-season-${index}" value="${seasonVal}" style="width:100%;">
                        </div>
                        <div>
                            <label style="display:block; font-size:11px; color:var(--text-muted); margin-bottom:5px;">Episode:</label>
                            <input type="number" class="manual-episode" id="manual-episode-${index}" value="${episodeVal}" style="width:100%;">
                        </div>
                        <div style="grid-column: span 2;">
                            <label style="display:block; font-size:11px; color:var(--text-muted); margin-bottom:5px;">Episodentitel:</label>
                            <input type="text" class="manual-title" id="manual-title-${index}" value="${cleanTitle}" style="width:100%;">
                        </div>
                    </div>

                    <div style="display: flex; gap: 10px; align-items: flex-end;">
                        <div style="flex: 1;">
                            <label style="display:block; font-size:11px; color:var(--text-muted); margin-bottom:5px;">Episode URL (Scraping):</label>
                            <input type="text" class="manual-url" id="manual-url-${index}" placeholder="z.B. ARD oder ZDF Mediathek URL" style="width:100%;">
                        </div>
                        <button type="button" class="btn btn-secondary btn-scrape-row" data-index="${index}" style="padding: 0 15px; height: 38px; display: flex; align-items: center; justify-content: center;">Scrapieren</button>
                    </div>

                    <div>
                        <label style="display:block; font-size:11px; color:var(--text-muted); margin-bottom:5px;">Plot / Beschreibung:</label>
                        <textarea class="manual-plot" id="manual-plot-${index}" rows="2" placeholder="Beschreibung für diese Folge..." style="width:100%; resize:vertical;"></textarea>
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;

        // Bind scrape listeners for each row
        videoFiles.forEach((file, index) => {
            const btnScrape = container.querySelector(`.btn-scrape-row[data-index="${index}"]`);
            if (btnScrape) {
                btnScrape.addEventListener("click", async () => {
                    const urlInput = document.getElementById(`manual-url-${index}`);
                    const urlVal = urlInput ? urlInput.value.trim() : "";
                    if (!urlVal) {
                        alert("Bitte geben Sie zuerst eine URL ein!");
                        return;
                    }

                    btnScrape.disabled = true;
                    btnScrape.textContent = "...";

                    try {
                        const response = await fetch('/api/yt/fetch', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ url: urlVal })
                        });
                        if (response.ok) {
                            const data = await response.json();
                            if (data.error) {
                                alert("Fehler beim Scraping: " + data.error);
                            } else {
                                const titleInput = document.getElementById(`manual-title-${index}`);
                                const plotTextarea = document.getElementById(`manual-plot-${index}`);
                                if (titleInput && data.title) {
                                    titleInput.value = data.title;
                                }
                                if (plotTextarea && data.description) {
                                    plotTextarea.value = data.description;
                                }
                            }
                        } else {
                            alert("Fehler bei der Anfrage an den Scraper.");
                        }
                    } catch (err) {
                        alert("Fehler beim Abrufen der Metadaten: " + err.message);
                    } finally {
                        btnScrape.disabled = false;
                        btnScrape.textContent = "Scrapieren";
                    }
                });
            }
        });

        return;
    }

    const allSeasonsCb = document.getElementById("series-all-seasons");
    const isAllSeasons = allSeasonsCb && allSeasonsCb.checked;

    let html = "";
    videoFiles.forEach((file, index) => {
        const fileName = file ? file.split(/[/\\]/).pop() : file;
        // Try backend match first, fallback to frontend guess
        let guessedEp = matches[file];
        if (guessedEp === undefined || guessedEp === null) {
            if (isAllSeasons) {
                guessedEp = guessSeasonAndEpisode(fileName);
            } else {
                guessedEp = guessEpisodeNumber(fileName);
            }
        }

        html += `
            <div class="matching-row" data-file="${escapeHTML(file)}">
                <div class="match-file" title="${escapeHTML(file)}">
                    <div style="word-break: break-all;">${escapeHTML(file)}</div>
                    <div class="duplicate-badge-container" id="dup-badge-${index}">${duplicates[file] ? `
                        <div class="duplicate-badge" data-existing-path="${duplicates[file].path}" data-existing-filename="${duplicates[file].filename}" data-new-file="${escapeHTML(file)}" data-badge-id="dup-badge-${index}" style="margin-top: 5px; font-size: 11px; color: #ffb300; background: rgba(255, 179, 0, 0.08); border: 1px solid rgba(255, 179, 0, 0.25); padding: 4px 8px; border-radius: var(--radius-sm); display: inline-flex; align-items: center; gap: 6px; font-weight: normal; line-height: 1.2; max-width: 100%; box-sizing: border-box; cursor: pointer;" title="Klicken für Video-Vergleich & Upgrade">
                            <span><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: #ffb300; height: 12px; width: 12px;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>Bereits auf NAS:</span>
                            <span style="font-weight: 500; opacity: 0.9; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; max-width: 150px;" title="${duplicates[file].filename}">${duplicates[file].filename}</span>
                            <span style="opacity: 0.6; font-size: 10px;">(${duplicates[file].size_gb.toFixed(2)} GB${duplicates[file].resolution ? `, ${duplicates[file].resolution}` : ''})</span>
                        </div>
                    ` : ''}</div>
                </div>
                <div class="match-selection">
                    <div style="display: flex; gap: 8px; width: 100%;">
                        <input type="text" class="match-search-input" id="match-search-${index}" placeholder="Filtern..." style="flex: 0 0 35%; min-width: 80px;">
                        <select class="match-select" id="match-select-${index}" style="flex: 1; min-width: 0;">
                            ${(() => {
                                const fileStatus = window.currentProjectFileNfoStatuses ? window.currentProjectFileNfoStatuses[file] : null;
                                const shouldSkip = fileStatus && fileStatus.exists && fileStatus.complete;
                                return `<option value="skip" ${shouldSkip ? 'selected' : ''}>-- Überspringen --</option>`;
                            })()}
                            ${Object.entries(episodesData).map(([num, ep]) => {
                                const title = typeof ep === 'object' ? ep.title : ep;
                                const fileStatus = window.currentProjectFileNfoStatuses ? window.currentProjectFileNfoStatuses[file] : null;
                                const shouldSkip = fileStatus && fileStatus.exists && fileStatus.complete;

                                let isSelected = false;
                                if (!shouldSkip) {
                                    if (isAllSeasons) {
                                        isSelected = (guessedEp === num);
                                    } else {
                                        isSelected = (guessedEp === parseInt(num, 10) || String(guessedEp) === String(num));
                                    }
                                }

                                let label = `Episode ${num}: ${title}`;
                                if (isAllSeasons) {
                                    const s_e_match = num.match(/^S(\d+)E(\d+)$/i);
                                    if (s_e_match) {
                                        const s = parseInt(s_e_match[1], 10);
                                        const e = parseInt(s_e_match[2], 10);
                                        label = `Staffel ${s} - Folge ${e}: ${title}`;
                                    }
                                }
                                return `<option value="${num}" ${isSelected ? 'selected' : ''}>${label}</option>`;
                            }).join('')}
                        </select>
                    </div>
                    <div class="selected-match-info" id="selected-match-info-${index}"></div>
                </div>

                <!-- Episoden NFO Editier-Bereich (Spans both columns for full width) -->
                <details class="episode-nfo-details" id="episode-nfo-details-${index}" data-index="${index}" style="grid-column: span 2; margin-top: 10px; border: 1px solid rgba(255,255,255,0.05); border-radius: var(--radius-sm); padding: 8px; background: rgba(0,0,0,0.15); width: 100%; box-sizing: border-box;">
                    <summary style="cursor: pointer; font-size: 11px; color: var(--text-muted);">📝 NFO für diese Episode bearbeiten</summary>
                    <div style="margin-top: 8px; display: flex; flex-direction: column; gap: 8px;">
                        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
                            <div>
                                <label style="display:block; font-size:10px; color:var(--text-muted); margin-bottom:3px;">Staffel Override (optional):</label>
                                <input type="number" class="episode-nfo-season-override" id="episode-nfo-season-override-${index}" placeholder="z.B. 1" style="width:100%; font-size: 12px; padding: 6px; box-sizing: border-box;">
                            </div>
                            <div>
                                <label style="display:block; font-size:10px; color:var(--text-muted); margin-bottom:3px;">Episode Override (optional):</label>
                                <input type="number" class="episode-nfo-episode-override" id="episode-nfo-episode-override-${index}" placeholder="z.B. 5" style="width:100%; font-size: 12px; padding: 6px; box-sizing: border-box;">
                            </div>
                        </div>
                        <div>
                            <label style="display:block; font-size:10px; color:var(--text-muted); margin-bottom:3px;">Episodentitel:</label>
                            <input type="text" class="episode-nfo-title" id="episode-nfo-title-${index}" style="width:100%; font-size: 12px; padding: 6px; box-sizing: border-box;">
                        </div>
                        <div>
                            <label style="display:block; font-size:10px; color:var(--text-muted); margin-bottom:3px;">Erstausstrahlung (Aired):</label>
                            <input type="text" class="episode-nfo-aired" id="episode-nfo-aired-${index}" style="width:100%; font-size: 12px; padding: 6px; box-sizing: border-box;">
                        </div>
                        <div>
                            <label style="display:block; font-size:10px; color:var(--text-muted); margin-bottom:3px;">Beschreibung / Plot:</label>
                            <textarea class="episode-nfo-plot" id="episode-nfo-plot-${index}" rows="2" style="width:100%; resize:vertical; font-size: 12px; padding: 6px; box-sizing: border-box;"></textarea>
                        </div>
                    </div>
                </details>
            </div>
        `;
    });

    container.innerHTML = html;

    // Bind change listeners to update the selected match info and search inputs
    videoFiles.forEach((file, index) => {
        const select = document.getElementById(`match-select-${index}`);
        const search = document.getElementById(`match-search-${index}`);
        const info = document.getElementById(`selected-match-info-${index}`);
        const seasonOverrideInput = document.getElementById(`episode-nfo-season-override-${index}`);
        const episodeOverrideInput = document.getElementById(`episode-nfo-episode-override-${index}`);
        if (select && info) {
            const updateInfo = () => {
                const selectedOption = select.options[select.selectedIndex];
                if (selectedOption) {
                    const text = selectedOption.text;
                    const val = selectedOption.value;
                    if (val === 'skip') {
                        info.innerHTML = '<span style="display:inline-flex; align-items:center; gap:4px; color:var(--text-muted);"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="height:12px; width:12px; color:var(--warning);"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>Wird übersprungen</span>';
                        info.classList.remove("matched");
                    } else {
                        info.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; color:var(--success);"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" style="height:12px; width:12px;"><polyline points="20 6 9 17 4 12"/></svg>Zugeordnet: ${escapeHTML(text)}</span>`;
                        info.classList.add("matched");
                    }
                }
            };

            const checkNasDuplicate = async () => {
                const val = select.value;
                const badgeContainer = document.getElementById(`dup-badge-${index}`);
                if (!badgeContainer) return;

                if (val === 'skip') {
                    badgeContainer.innerHTML = '';
                    return;
                }

                // Parse season/episode from the selected value, respecting overrides if set
                let epSeason, epNum;
                const sOverride = seasonOverrideInput ? parseInt(seasonOverrideInput.value, 10) : NaN;
                const eOverride = episodeOverrideInput ? parseInt(episodeOverrideInput.value, 10) : NaN;

                if (!isNaN(sOverride)) {
                    epSeason = sOverride;
                } else {
                    const seMatch = val.match(/^S(\d+)E(\d+)$/i);
                    if (seMatch) {
                        epSeason = parseInt(seMatch[1], 10);
                    } else {
                        epSeason = parseInt(document.getElementById("series-season-num")?.value || "1", 10);
                    }
                }

                if (!isNaN(eOverride)) {
                    epNum = eOverride;
                } else {
                    const seMatch = val.match(/^S(\d+)E(\d+)$/i);
                    if (seMatch) {
                        epNum = parseInt(seMatch[2], 10);
                    } else {
                        epNum = parseInt(val, 10);
                    }
                }

                if (isNaN(epSeason) || isNaN(epNum)) {
                    badgeContainer.innerHTML = '';
                    return;
                }

                const nasDestEl = document.getElementById("series-nas-destination");
                const nasFolderEl = document.getElementById("series-nas-folder-override");

                try {
                    badgeContainer.innerHTML = '<div style="margin-top: 5px; font-size: 10px; color: var(--text-muted); display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="animation: spin 1s linear infinite; height: 10px; width: 10px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Prüfe NAS...</div>';
                    const response = await fetch('/api/check-nas-duplicate', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            episode: epNum,
                            season: epSeason,
                            show_name: selectedShow?.name || '',
                            nas_show_folder: nasFolderEl?.value || null,
                            nas_destination_id: nasDestEl?.value || null
                        })
                    });

                    if (response.ok) {
                        const data = await response.json();
                        if (data.duplicate) {
                            const d = data.duplicate;
                             badgeContainer.innerHTML = `
                                <div class="duplicate-badge" data-existing-path="${d.path}" data-existing-filename="${d.filename}" data-new-file="${file}" data-badge-id="dup-badge-${index}" style="margin-top: 5px; font-size: 11px; color: #ffb300; background: rgba(255, 179, 0, 0.08); border: 1px solid rgba(255, 179, 0, 0.25); padding: 4px 8px; border-radius: var(--radius-sm); display: inline-flex; align-items: center; gap: 6px; font-weight: normal; line-height: 1.2; max-width: 100%; box-sizing: border-box; cursor: pointer;" title="Klicken für Video-Vergleich & Upgrade">
                                    <span><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: #ffb300; height: 12px; width: 12px;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>Bereits auf NAS:</span>
                                    <span style="font-weight: 500; opacity: 0.9; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; max-width: 150px;" title="${d.filename}">${d.filename}</span>
                                    <span style="opacity: 0.6; font-size: 10px;">(${d.size_gb.toFixed(2)} GB${d.resolution ? `, ${d.resolution}` : ''})</span>
                                </div>`;
                        } else {
                            badgeContainer.innerHTML = '';
                        }
                    }
                } catch (err) {
                    console.error("NAS duplicate check error:", err);
                    badgeContainer.innerHTML = '';
                }
            };

            select.addEventListener("change", () => {
                updateInfo();
                checkNasDuplicate();
            });

            if (seasonOverrideInput) {
                seasonOverrideInput.addEventListener("input", () => {
                    checkNasDuplicate();
                });
            }
            if (episodeOverrideInput) {
                episodeOverrideInput.addEventListener("input", () => {
                    checkNasDuplicate();
                });
            }

            updateInfo();

            if (search) {
                search.addEventListener("input", () => {
                    const query = search.value;
                    const currentVal = select.value;

                    const searchTerms = query.toLowerCase().split(/\s+/).filter(t => t);

                    let selectHtml = `<option value="skip" ${currentVal === 'skip' ? 'selected' : ''}>-- Überspringen --</option>`;

                    Object.entries(episodesData).forEach(([num, ep]) => {
                        const title = typeof ep === 'object' ? ep.title : ep;
                        let label = `Episode ${num}: ${title}`;
                        if (isAllSeasons) {
                            const s_e_match = num.match(/^S(\d+)E(\d+)$/i);
                            if (s_e_match) {
                                const s = parseInt(s_e_match[1], 10);
                                const e = parseInt(s_e_match[2], 10);
                                label = `Staffel ${s} - Folge ${e}: ${title}`;
                            }
                        }

                        const matchesQuery = searchTerms.every(term =>
                            label.toLowerCase().includes(term) || num.toLowerCase().includes(term)
                        );

                        const isSelected = (currentVal === num);

                        if (matchesQuery || isSelected) {
                            selectHtml += `<option value="${num}" ${isSelected ? 'selected' : ''}>${label}</option>`;
                        }
                    });

                    select.innerHTML = selectHtml;
                    updateInfo();
                });
            }

            // Bind NFO collapsible events
            const details = document.getElementById(`episode-nfo-details-${index}`);
            const epTitleInput = document.getElementById(`episode-nfo-title-${index}`);
            const epAiredInput = document.getElementById(`episode-nfo-aired-${index}`);
            const epPlotTextarea = document.getElementById(`episode-nfo-plot-${index}`);

            const loadEpisodeNfoData = async () => {
                const val = select.value;
                if (val === 'skip') {
                    if (epTitleInput) epTitleInput.value = "";
                    if (epAiredInput) epAiredInput.value = "";
                    if (epPlotTextarea) epPlotTextarea.value = "Folge wird übersprungen";
                    return;
                }

                let epNum = val;
                let epSeason = document.getElementById("series-season-num")?.value || "1";
                if (isAllSeasons) {
                    const s_e_match = val.match(/^S(\d+)E(\d+)$/i);
                    if (s_e_match) {
                        epSeason = parseInt(s_e_match[1], 10).toString();
                        epNum = parseInt(s_e_match[2], 10).toString();
                    }
                }

                const cacheKey = `${selectedShow.provider}_${selectedShow.id}_${epSeason}_${epNum}`;
                if (fetchedEpisodeMetadataCache[cacheKey]) {
                    const cached = fetchedEpisodeMetadataCache[cacheKey];
                    if (epTitleInput) epTitleInput.value = cached.title || "";
                    if (epAiredInput) epAiredInput.value = cached.aired || "";
                    if (epPlotTextarea) epPlotTextarea.value = cached.plot || "";
                    return;
                }

                if (epPlotTextarea) epPlotTextarea.value = "Lade Metadaten...";
                try {
                    const response = await fetch(`/api/metadata/fetch?media_type=episode&provider=${encodeURIComponent(selectedShow.provider)}&show_id=${encodeURIComponent(selectedShow.id)}&season=${encodeURIComponent(epSeason)}&episode=${encodeURIComponent(epNum)}`);
                    if (response.ok) {
                        const data = await response.json();
                        const cacheKeys = Object.keys(fetchedEpisodeMetadataCache);
                        if (cacheKeys.length >= 500) {
                            delete fetchedEpisodeMetadataCache[cacheKeys[0]];
                        }
                        fetchedEpisodeMetadataCache[cacheKey] = data;
                        if (select.value === val) {
                            if (epTitleInput) epTitleInput.value = data.title || "";
                            if (epAiredInput) epAiredInput.value = data.aired || "";
                            if (epPlotTextarea) epPlotTextarea.value = data.plot || "";
                        }
                    }
                } catch (err) {
                    console.error("Error fetching episode NFO:", err);
                    if (epPlotTextarea) epPlotTextarea.value = "";
                }
            };

            if (details) {
                details.addEventListener("toggle", () => {
                    if (details.open) {
                        loadEpisodeNfoData();
                    }
                });
            }

            select.addEventListener("change", () => {
                if (details && details.open) {
                    loadEpisodeNfoData();
                }
            });
        }
    });
}

let currentSearchMovieController = null;
let lastSearchMovieQuery = "";

async function searchMovie() {
    const query = document.getElementById("movie-search-query").value.trim();
    const resultsContainer = document.getElementById("movie-search-results");

    if (!query) return;

    if (currentSearchMovieController) {
        currentSearchMovieController.abort();
    }
    currentSearchMovieController = new AbortController();
    lastSearchMovieQuery = query;

    resultsContainer.innerHTML = '<div class="loading-spinner"></div>';

    try {

        const destId = getCatIdBySub("/Dokus/Einzelne Dokus", "3");
        const nasDestSelect = document.getElementById("movie-nas-destination");
        const isDokuDest = nasDestSelect && nasDestSelect.value === destId;
        const queryLower = query.toLowerCase();
        const isDokuQuery = queryLower.includes("doku") || queryLower.includes("dokumentation");

        const searchType = (isDokuDest || isDokuQuery || currentProjectIsDoku) ? "doku" : "movie";

        const response = await fetch(`/api/search?type=${searchType}&q=${encodeURIComponent(query)}`, {
            signal: currentSearchMovieController.signal
        });
        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error || `HTTP-Fehler ${response.status}`);
        }
        const data = await response.json();
        if (!Array.isArray(data)) {
            throw new Error(data.error || "Unerwartetes Antwortformat vom Server");
        }

        if (query !== lastSearchMovieQuery) return;

        if (data.length === 0) {
            resultsContainer.innerHTML = '<p class="text-muted text-center" style="padding:15px;">Keine Einträge gefunden.</p>';
            return;
        }

        // Auto-select if URL query returns exactly one result
        const isUrlSearch = query.startsWith("http://") || query.startsWith("https://");
        if (isUrlSearch && data.length === 1) {
            const item = data[0];
            const targetMediaType = item.media_type;
            const showObj = {
                id: item.id,
                name: item.name,
                provider: item.provider
            };

            resultsContainer.innerHTML = "";
            if (targetMediaType === "tv") {
                document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));
                document.getElementById("context-series").classList.remove("hidden");
                document.getElementById("series-search-query").value = query;
                selectShow(showObj);
            } else {
                selectMovie(showObj);
            }
            return;
        }

        let html = "";
        data.forEach(item => {
            let badge = "";
            if (searchType === "doku") {
                if (item.media_type === "movie") {
                    badge = `<span class="badge badge-movie" style="background: var(--primary); padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 8px;">Film</span>`;
                } else if (item.media_type === "tv" && item.provider === "mediathek") {
                    badge = `<span class="badge badge-mediathek" style="background: #e67e22; padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 8px;">Mediathek</span>`;
                } else {
                    badge = `<span class="badge badge-series" style="background: #2ecc71; padding: 2px 6px; border-radius: 4px; font-size: 11px; margin-right: 8px;">Serie</span>`;
                }
            }

            const escapedId = escapeHTML(item.id);
            const escapedName = escapeHTML(item.name);
            const escapedProvider = escapeHTML(item.provider);
            const escapedMediaType = escapeHTML(item.media_type);
            html += `
                <div class="search-item" data-id="${escapedId}" data-name="${escapedName}" data-provider="${escapedProvider}" data-media-type="${escapedMediaType}">
                    <div class="search-item-name">${badge}${escapedName}</div>
                    <div class="search-item-provider">Metadatendienst: ${escapedProvider}</div>
                </div>
            `;
        });
        resultsContainer.innerHTML = html;

        resultsContainer.querySelectorAll(".search-item").forEach(item => {
            item.addEventListener("click", () => {
                const targetMediaType = item.getAttribute("data-media-type");
                const showObj = {
                    id: item.getAttribute("data-id"),
                    name: item.getAttribute("data-name"),
                    provider: item.getAttribute("data-provider")
                };

                if (targetMediaType === "tv") {
                    document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));
                    document.getElementById("context-series").classList.remove("hidden");
                    document.getElementById("series-search-query").value = showObj.name;
                    selectShow(showObj);
                } else {
                    selectMovie(showObj);
                }
            });
        });

    } catch (e) {
        if (e.name === 'AbortError') return; // Ignore aborted requests
        if (query !== lastSearchMovieQuery) return;
        resultsContainer.innerHTML = `<p class="text-center text-danger">Suchfehler: ${e.message || e}</p>`;
    }
}

function selectMovie(movie) {
    selectedMovie = movie;

    const panel = document.getElementById("selected-movie-panel");
    const title = document.getElementById("selected-movie-title");
    const provider = document.getElementById("selected-movie-provider-info");

    title.textContent = movie.name;
    renderProviderInfo(provider, movie.provider, movie.id, movie.loadedFromNfo);
    panel.classList.remove("hidden");

    // Reset and close movie details collapsible block
    const movieDetails = document.getElementById("movie-nfo-details");
    if (movieDetails) {
        movieDetails.removeAttribute("open");
    }
    const movieNfoTitle = document.getElementById("movie-nfo-title");
    const movieNfoYear = document.getElementById("movie-nfo-year");
    const movieNfoPlot = document.getElementById("movie-nfo-plot");
    if (movieNfoTitle) movieNfoTitle.value = movie.name;
    if (movieNfoYear) movieNfoYear.value = "";
    if (movieNfoPlot) movieNfoPlot.value = "Lade Metadaten...";

    // Fetch and populate movie NFO metadata
    fetch(`/api/metadata/fetch?media_type=movie&provider=${encodeURIComponent(movie.provider)}&movie_id=${encodeURIComponent(movie.id)}`)
        .then(res => res.json())
        .then(data => {
            if (movieNfoTitle && data.title) movieNfoTitle.value = data.title;
            if (movieNfoYear && data.year) movieNfoYear.value = data.year;
            if (movieNfoPlot) movieNfoPlot.value = data.plot || "";
        })
        .catch(err => {
            console.error("Error fetching movie NFO preview:", err);
            if (movieNfoPlot) movieNfoPlot.value = "";
        });

    // Auto-routing destination for Dokus
    const nameLower = movie.name.toLowerCase();
    const isDoku = nameLower.includes("doku") || nameLower.includes("dokumentation") || currentProjectIsDoku;
    if (isDoku) {

        const destId = getCatIdBySub("/Dokus/Einzelne Dokus", "3");

        const nasSelect = document.getElementById("movie-nas-destination");
        const pcloudSelect = document.getElementById("movie-pcloud-destination");
        if (nasSelect) nasSelect.value = destId;
        if (pcloudSelect) pcloudSelect.value = destId;
    }
}

// ==========================================================================
// CORE EXECUTION HANDLERS (SERIES & MOVIES & TOOLS)
// ==========================================================================
async function executeSeriesWorkflow() {
    const isGroupWorkflow = Boolean(typeof activeSeriesGroupFiles !== "undefined" && activeSeriesGroupFiles && activeSeriesGroupFiles.length > 0);
    const procSet = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : new Set();
    if (isGroupWorkflow) {
        const queueList = (typeof currentQueueJobs !== "undefined" && currentQueueJobs) || (typeof globalThis !== "undefined" && globalThis.currentQueueJobs) || [];
        const activeJobs = queueList.filter(j => j && isQueueJobActive(j.status));
        const activeFilesSet = new Set();
        activeJobs.forEach(job => {
            if (job.project_name !== undefined && job.project_name !== null && job.project_name !== "") {
                const projStr = String(job.project_name);
                if (projStr.trim()) {
                    activeFilesSet.add(projStr);
                    const topProj = projStr.replace(/^[\\/]+/, "").split(/[\\/]/)[0];
                    if (topProj) activeFilesSet.add(topProj);
                }
            }
            if (Array.isArray(job.files)) {
                job.files.forEach(f => {
                    if (typeof f === "string" && f.trim()) {
                        activeFilesSet.add(f);
                        const stripped = f.replace(/^[\\/]+/, "");
                        activeFilesSet.add(stripped);
                        const normSlash = stripped.replace(/\\/g, "/");
                        activeFilesSet.add(normSlash);
                        const topF = normSlash.split("/")[0];
                        if (topF) activeFilesSet.add(topF);
                    }
                });
            }
        });
        const overlapping = activeSeriesGroupFiles.filter(f => {
            const fStr = String(f || "");
            if (!fStr.trim()) return false;
            const stripped = fStr.replace(/^[\\/]+/, "");
            const normSlash = stripped.replace(/\\/g, "/");
            const topSeg = normSlash.split("/")[0];
            return activeFilesSet.has(fStr)
                || activeFilesSet.has(normSlash)
                || Boolean(topSeg && activeFilesSet.has(topSeg))
                || isInboxProjectProcessing(fStr, procSet);
        });
        if (overlapping.length > 0) {
            alert(`Folgende Dateien werden bereits verarbeitet oder befinden sich in der Warteschlange: ${overlapping.join(", ")}`);
            return;
        }
    } else {
        if (currentProject && isInboxProjectProcessing(currentProject, procSet)) {
            alert("Dieses Projekt wird bereits verarbeitet oder befindet sich in der Warteschlange!");
            return;
        }
    }
    if (!selectedShow) return;

    const allSeasonsCb = document.getElementById("series-all-seasons");
    const isAllSeasons = allSeasonsCb && allSeasonsCb.checked;

    // Collect mappings
    const mappings = {};
    const rows = document.querySelectorAll(".matching-row");

    if (isManualSeriesMode) {
        rows.forEach((row, index) => {
            const file = row.getAttribute("data-file");
            const seasonInput = document.getElementById(`manual-season-${index}`);
            const episodeInput = document.getElementById(`manual-episode-${index}`);
            const titleInput = document.getElementById(`manual-title-${index}`);
            const plotTextarea = document.getElementById(`manual-plot-${index}`);

            const seasonVal = seasonInput ? parseInt(seasonInput.value, 10) : 1;
            const episodeVal = episodeInput ? parseInt(episodeInput.value, 10) : 1;
            const titleVal = titleInput ? titleInput.value.trim() : "";
            const plotVal = plotTextarea ? plotTextarea.value.trim() : "";

            mappings[file] = {
                season: isNaN(seasonVal) ? 1 : seasonVal,
                episode: isNaN(episodeVal) ? 1 : episodeVal,
                title: titleVal,
                plot: plotVal
            };
        });
    } else {
        rows.forEach((row, index) => {
            const file = row.getAttribute("data-file");
            const select = document.getElementById(`match-select-${index}`);
            const val = select.value;
            if (val !== "skip") {
                const sOverrideEl = document.getElementById(`episode-nfo-season-override-${index}`);
                const eOverrideEl = document.getElementById(`episode-nfo-episode-override-${index}`);
                const sOverride = sOverrideEl ? parseInt(sOverrideEl.value, 10) : NaN;
                const eOverride = eOverrideEl ? parseInt(eOverrideEl.value, 10) : NaN;

                if (!isNaN(sOverride) || !isNaN(eOverride)) {
                    let defaultSeason, defaultEpisode;
                    const seMatch = val.match(/^S(\d+)E(\d+)$/i);
                    if (seMatch) {
                        defaultSeason = parseInt(seMatch[1], 10);
                        defaultEpisode = parseInt(seMatch[2], 10);
                    } else {
                        defaultSeason = parseInt(document.getElementById("series-season-num")?.value || "1", 10);
                        defaultEpisode = parseInt(val, 10);
                    }

                    mappings[file] = {
                        season: !isNaN(sOverride) ? sOverride : defaultSeason,
                        episode: !isNaN(eOverride) ? eOverride : defaultEpisode,
                        metadata_ep_num: val
                    };
                } else {
                    if (isAllSeasons) {
                        mappings[file] = val;
                    } else {
                        mappings[file] = parseInt(val, 10);
                    }
                }
            }
        });
    }

    if (Object.keys(mappings).length === 0) {
        alert("Bitte mindestens eine Datei einer Episode zuordnen!");
        return;
    }

    let season = "1";
    if (isManualSeriesMode) {
        const firstEp = Object.values(mappings)[0];
        season = firstEp ? firstEp.season.toString() : "1";
    } else {
        season = isAllSeasons ? "all" : document.getElementById("series-season-num").value;
    }

    const convert = document.getElementById("series-option-convert").checked;
    const deleteOrig = document.getElementById("series-option-delete").checked;
    const copyNas = document.getElementById("series-option-copy-nas").checked;
    const copyPcloud = document.getElementById("series-option-copy-pcloud").checked;
    const nasDestId = document.getElementById("series-nas-destination").value;
    const pcloudDestId = document.getElementById("series-pcloud-destination").value;
    const quality = document.getElementById("series-quality-slider") ? parseInt(document.getElementById("series-quality-slider").value, 10) : 60;

    const nasShowFolder = document.getElementById("series-nas-folder-override")?.value?.trim();
    const forceAbsoluteSeason1 = document.getElementById("series-option-absolute-numbering") ? document.getElementById("series-option-absolute-numbering").checked : false;

    const payload = {
        media_type: "tv",
        project_name: currentProject,
        show_name: selectedShow.name,
        show_id: selectedShow.id,
        provider: selectedShow.provider,
        season: (isManualSeriesMode || !isAllSeasons) ? parseInt(season, 10) : "all",
        ui_season: parseInt(document.getElementById("series-season-num")?.value || "1", 10) || 1,
        mappings: mappings,
        convert: convert,
        quality: quality,
        delete_original: deleteOrig,
        copy_to_nas: copyNas,
        copy_to_pcloud: copyPcloud,
        destination_id: nasDestId,
        nas_destination_id: nasDestId,
        pcloud_destination_id: pcloudDestId,
        force_absolute_season_1: forceAbsoluteSeason1,
        is_anime: document.getElementById("series-is-anime")?.checked || false,
        overwrite_nfo: false
    };
    if (activeSeriesGroupFiles && activeSeriesGroupFiles.length > 0) {
        payload.files = [...activeSeriesGroupFiles];
    }
    if (nasShowFolder) {
        payload.nas_show_folder = nasShowFolder;
    }

    // Collect NFO overrides
    const nfoOverrides = {
        show: {},
        episodes: {}
    };
    const showTitle = document.getElementById("series-nfo-title")?.value?.trim();
    const showYear = document.getElementById("series-nfo-year")?.value?.trim();
    const showPlot = document.getElementById("series-nfo-plot")?.value?.trim();
    if (showTitle) nfoOverrides.show.title = showTitle;
    if (showYear) nfoOverrides.show.year = showYear;
    if (showPlot) nfoOverrides.show.plot = showPlot;
    const currentSeriesCols = (seriesCollectionsPicker && typeof seriesCollectionsPicker.getSelected === "function")
        ? normalizeCollectionsListSafe(seriesCollectionsPicker.getSelected())
        : normalizeCollectionsListSafe(seriesSelectedCollections);
    const seriesColsChanged = !areCollectionsListsEqualSafe(currentSeriesCols, seriesOriginalCollections);
    if (currentSeriesCols.length > 0 || (seriesOriginalCollections.length > 0 && seriesColsChanged)) {
        nfoOverrides.show.collections = formatCollectionsForOverride(currentSeriesCols);
        nfoOverrides.show.collections_explicit = true;
    }

    if (!isManualSeriesMode) {
        rows.forEach((row, index) => {
            const file = row.getAttribute("data-file");
            const select = document.getElementById(`match-select-${index}`);
            if (select && select.value !== "skip") {
                const epTitle = document.getElementById(`episode-nfo-title-${index}`)?.value?.trim();
                const epAired = document.getElementById(`episode-nfo-aired-${index}`)?.value?.trim();
                const epPlot = document.getElementById(`episode-nfo-plot-${index}`)?.value?.trim();

                const epOverrides = {};
                if (epTitle) epOverrides.title = epTitle;
                if (epAired) epOverrides.aired = epAired;
                if (epPlot) epOverrides.plot = epPlot;

                if (Object.keys(epOverrides).length > 0) {
                    nfoOverrides.episodes[file] = epOverrides;
                }
            }
        });
    }
    payload.nfo_overrides = nfoOverrides;

    const finalPayload = prepareSeriesPayload(selectedShow, payload);
    openPreviewModal(finalPayload);
}

async function executeMovieWorkflow() {
    if (currentProject && activeProjectsProcessing && activeProjectsProcessing.has(currentProject)) {
        alert("Dieses Projekt wird bereits verarbeitet oder befindet sich in der Warteschlange!");
        return;
    }
    if (!selectedMovie) {
        alert("Bitte zuerst einen Film suchen und auswählen!");
        return;
    }

    const convert = document.getElementById("movie-option-convert").checked;
    const deleteOrig = document.getElementById("movie-option-delete").checked;
    const copyNas = document.getElementById("movie-option-copy-nas").checked;
    const copyPcloud = document.getElementById("movie-option-copy-pcloud").checked;
    const nasDestId = document.getElementById("movie-nas-destination").value;
    const pcloudDestId = document.getElementById("movie-pcloud-destination").value;
    const quality = document.getElementById("movie-quality-slider") ? parseInt(document.getElementById("movie-quality-slider").value, 10) : 60;

    let titleVal = document.getElementById("movie-nfo-title")?.value?.trim() || selectedMovie.name;
    titleVal = titleVal.replace(/\s*\(Mediathek.*?\)/g, "").replace(/\s*\(Freie Mediathek.*?\)/g, "").trim();

    const yearVal = document.getElementById("movie-nfo-year")?.value?.trim();
    let finalMovieName = titleVal;
    if (yearVal && /^\d{4}$/.test(yearVal)) {
        titleVal = titleVal.replace(/\s*\(\d{4}\)$/, "").trim();
        finalMovieName = `${titleVal} (${yearVal})`;
    }

    const payload = {
        media_type: "movie",
        project_name: currentProject,
        movie_name: finalMovieName,
        movie_id: selectedMovie.id,
        provider: selectedMovie.provider,
        convert: convert,
        quality: quality,
        delete_original: deleteOrig,
        copy_to_nas: copyNas,
        copy_to_pcloud: copyPcloud,
        destination_id: nasDestId,
        nas_destination_id: nasDestId,
        pcloud_destination_id: pcloudDestId,
        overwrite_nfo: false
    };

    // Collect NFO overrides
    const nfoOverrides = {
        movie: {}
    };
    const movieTitle = document.getElementById("movie-nfo-title")?.value?.trim();
    const movieYear = document.getElementById("movie-nfo-year")?.value?.trim();
    const moviePlot = document.getElementById("movie-nfo-plot")?.value?.trim();
    if (movieTitle) nfoOverrides.movie.title = movieTitle;
    if (movieYear) nfoOverrides.movie.year = movieYear;
    if (moviePlot) nfoOverrides.movie.plot = moviePlot;
    payload.nfo_overrides = nfoOverrides;

    openPreviewModal(payload);
}

// Helper to render files list in clean modal with sizes and video codecs
function renderCleanFileList(files, isJunk) {
    const sortedFiles = [...files].sort((a, b) => {
        const nameA = typeof a === "string" ? a : (a.name || "");
        const nameB = typeof b === "string" ? b : (b.name || "");
        return nameA.localeCompare(nameB, undefined, { numeric: true, sensitivity: "base" });
    });
    return sortedFiles.map(fileObj => {
        const f = typeof fileObj === "string" ? fileObj : fileObj.name;
        const sizeBytes = fileObj.size_bytes || 0;
        const codec = fileObj.codec || "";
        const resolution = fileObj.resolution || "";

        let sizeStr = "";
        if (sizeBytes > 0) {
            if (sizeBytes > 1024 * 1024 * 1024) {
                sizeStr = `(${(sizeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB)`;
            } else if (sizeBytes > 1024 * 1024) {
                sizeStr = `(${(sizeBytes / (1024 * 1024)).toFixed(1)} MB)`;
            } else {
                sizeStr = `(${(sizeBytes / 1024).toFixed(0)} KB)`;
            }
        }

        let detailsStr = "";
        if (codec || resolution) {
            const parts = [];
            if (codec) parts.push(codec.toUpperCase());
            if (resolution) parts.push(resolution);
            detailsStr = `<span style="background: rgba(var(--accent-rgb), 0.15); color: var(--accent); font-size: 9.5px; font-weight: 600; padding: 1.5px 5px; border-radius: 4px; margin-left: 6px; letter-spacing: 0.3px;">${parts.join(" • ")}</span>`;
        }

        return `
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer; padding: 2px 0;">
                <input type="checkbox" class="clean-cb-item" data-file="${escapeHTML(f)}" ${isJunk ? 'checked' : ''} style="accent-color:#ff4757;">
                <span style="font-size:11px; color:var(--text-main); word-break:break-all;">
                    ${escapeHTML(f)}
                    <span style="color:var(--text-muted); font-size: 10.5px; margin-left: 4px;">${sizeStr}</span>
                    ${detailsStr}
                </span>
            </label>
        `;
    }).join("");
}

// Helper clean project
async function cleanCurrentProject() {
    if (!currentProject) return;

    // UI Loading state
    const overlay = document.getElementById("clean-modal-overlay");
    const modal = document.getElementById("clean-modal");
    const list = document.getElementById("clean-list");

    list.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Scanne Ordner...</div>`;

    overlay.classList.remove("hidden");
    setTimeout(() => {
        overlay.style.opacity = "1";
        overlay.style.pointerEvents = "auto";
        modal.style.transform = "translateY(0)";
    }, 10);

    try {
        const response = await fetch("/api/preview_clean", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project: currentProject })
        });

        if (!response.ok) throw new Error("Fehler beim Scannen");
        const data = await response.json();

        if (data.error) {
            alert(data.error);
            closeCleanModal();
            return;
        }

        list.innerHTML = "";

        const groups = data.groups || {};
        if (Object.keys(groups).length === 0) {
            list.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Ordner ist bereits komplett leer.</div>`;
            return;
        }

        // Render groups sorted alphabetically by extension
        const sortedKeys = Object.keys(groups).sort();
        for (const ext of sortedKeys) {
            const files = groups[ext];
            // Check by default if it's typical junk
            const isJunk = ['txt', 'url', 'exe', 'ds_store', 'nfo', 'jpg', 'png'].includes(ext);

            const groupDiv = document.createElement("div");
            groupDiv.className = "clean-group-container";
            groupDiv.style.marginBottom = "10px";
            groupDiv.innerHTML = `
                <div style="font-size:12px; font-weight:bold; color:var(--accent); text-transform:uppercase; margin-bottom:5px; display:flex; justify-content:space-between; align-items:center;">
                    <span>Dateityp: .${ext} <span style="color:var(--text-muted); font-weight:normal;">(${files.length} Dateien)</span></span>
                    <span class="group-select-toggle" data-ext="${ext}" style="font-size:10px; color:var(--text-muted); text-transform:none; font-weight:normal; cursor:pointer; text-decoration:underline;">Alle aus-/abwählen</span>
                </div>
                <div style="display:flex; flex-direction:column; gap:5px; padding-left:10px; border-left:2px solid rgba(255,255,255,0.05);">
                    ${renderCleanFileList(files, isJunk)}
                </div>
            `;
            list.appendChild(groupDiv);
        }

        // Store target path for execution
        document.getElementById("btn-clean-execute").dataset.target = currentProject;

    } catch (e) {
        alert("Fehler: " + e.message);
        closeCleanModal();
    }
}

// Tool events
async function runToolPullFiles() {
    const targetPath = document.getElementById("tools-target-path").value || currentProject;
    if (activeProjectsProcessing && activeProjectsProcessing.has(targetPath)) {
        alert("Dieses Projekt wird bereits verarbeitet oder befindet sich in der Warteschlange!");
        return;
    }
    expandConsole();
    appendConsoleLog("[System]: Verschiebe Dateien aus Unterordnern nach oben...");

    try {
        const response = await fetch("/api/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                media_type: "tool_pull_files",
                project_name: targetPath
            })
        });
        if (response.ok) {
            connectLogStream();
        } else {
            appendConsoleLog(`[System]: ❌ Serverfehler (${response.status}) beim Verschieben.`);
        }
    } catch (e) {
        console.error("Error in runToolPullFiles:", e);
        appendConsoleLog(`[System]: ❌ Fehler beim Verschieben: ${e.message}`);
    }
}
async function runToolClean(path) {
    const targetPath = path || currentProject;
    if (!targetPath) {
        alert("Bitte wähle zuerst einen Zielordner-Pfad aus!");
        return;
    }

    // UI Loading state
    const overlay = document.getElementById("clean-modal-overlay");
    const modal = document.getElementById("clean-modal");
    const list = document.getElementById("clean-list");

    list.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Scanne Ordner...</div>`;

    overlay.classList.remove("hidden");
    setTimeout(() => {
        overlay.style.opacity = "1";
        overlay.style.pointerEvents = "auto";
        modal.style.transform = "translateY(0)";
    }, 10);

    try {
        const response = await fetch("/api/preview_clean", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project: targetPath })
        });

        if (!response.ok) throw new Error("Fehler beim Scannen");
        const data = await response.json();

        if (data.error) {
            alert(data.error);
            closeCleanModal();
            return;
        }

        list.innerHTML = "";

        const groups = data.groups || {};
        if (Object.keys(groups).length === 0) {
            list.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Ordner ist bereits komplett leer.</div>`;
            return;
        }

        // Render groups sorted alphabetically by extension
        const sortedKeys = Object.keys(groups).sort();
        for (const ext of sortedKeys) {
            const files = groups[ext];
            // Check by default if it's typical junk
            const isJunk = ['txt', 'url', 'exe', 'ds_store', 'nfo', 'jpg', 'png'].includes(ext);

            const groupDiv = document.createElement("div");
            groupDiv.className = "clean-group-container";
            groupDiv.style.marginBottom = "10px";
            groupDiv.innerHTML = `
                <div style="font-size:12px; font-weight:bold; color:var(--accent); text-transform:uppercase; margin-bottom:5px; display:flex; justify-content:space-between; align-items:center;">
                    <span>Dateityp: .${ext} <span style="color:var(--text-muted); font-weight:normal;">(${files.length} Dateien)</span></span>
                    <span class="group-select-toggle" data-ext="${ext}" style="font-size:10px; color:var(--text-muted); text-transform:none; font-weight:normal; cursor:pointer; text-decoration:underline;">Alle aus-/abwählen</span>
                </div>
                <div style="display:flex; flex-direction:column; gap:5px; padding-left:10px; border-left:2px solid rgba(255,255,255,0.05);">
                    ${renderCleanFileList(files, isJunk)}
                </div>
            `;
            list.appendChild(groupDiv);
        }

        // Store target path for execution
        document.getElementById("btn-clean-execute").dataset.target = targetPath;

    } catch (e) {
        alert("Fehler: " + e.message);
        closeCleanModal();
    }
}

function closeCleanModal() {
    const overlay = document.getElementById("clean-modal-overlay");
    const modal = document.getElementById("clean-modal");

    overlay.style.opacity = "0";
    overlay.style.pointerEvents = "none";
    modal.style.transform = "translateY(20px)";
    setTimeout(() => {
        overlay.classList.add("hidden");
    }, 300);
}

// Medienpfade bereinigen (ROADMAP #107 — Projektbezogener Aufräum-Dialog)
const PATHS_CLEAN_SAFE_STATUSES = new Set(["synced", "junk", "synced_inbox_original", "empty_dir"]);
const PATHS_CLEAN_STATUS_META = {
    synced: ["Synchronisiert", "online"],
    synced_inbox_original: ["Synchronisiertes Original", "online"],
    nas_only_cloud_unverified: ["Auf NAS · Cloud ungeprüft", "warning"],
    local_only: ["Noch nicht auf Ziel", "warning"],
    incomplete: ["Unvollständig", "warning"],
    unverified_offline: ["NAS offline · ungeprüft", "offline"],
    in_progress: ["In Verarbeitung — gesperrt", "neutral"],
    junk: ["Nur Begleit-/Junk-Reste", "neutral"],
    empty_dir: ["Leerer Ordner (Rest)", "neutral"],
    unprocessed: ["Unverarbeitet", "warning"],
};

const pathsCleanState = {
    activeTab: "all", data: null, loading: false, executing: false, awaitingUnverifiedConfirm: false,
    selectedFiles: { inbox: new Map(), output: new Map() },
};

function _mkCleanEl(tag, cls = "", text = "") {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
}

function _clearCleanEl(el) {
    if (!el) return;
    if (typeof el.replaceChildren === "function") el.replaceChildren();
    else el.textContent = "";
}

function _setPathsCleanInlineMessage(text, kind = "info") {
    const el = document.getElementById("paths-clean-inline-message");
    if (!el) return;
    el.textContent = text || "";
    el.classList.remove("is-error", "is-success", "is-info");
    el.classList.toggle("hidden", !text);
    if (text) el.classList.add(`is-${kind}`);
}

function setPathsCleanTab(tab, { rerender = true } = {}) {
    pathsCleanState.activeTab = (tab === "output" || tab === "inbox") ? tab : "all";
    [["all", "paths-clean-tab-all"], ["output", "paths-clean-tab-outbox"], ["inbox", "paths-clean-tab-inbox"]].forEach(([key, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const active = key === pathsCleanState.activeTab;
        btn.classList.toggle("active", active);
        btn.setAttribute?.("aria-selected", active ? "true" : "false");
    });
    if (rerender && pathsCleanState.data) { renderPathsCleanTree(); updatePathsCleanSelectionUI(); }
}

function openPathsCleanModal(selectInbox = true, selectOutput = true) {
    const dialog = document.getElementById("paths-clean-dialog");
    if (!dialog) return;
    const useIn = typeof selectInbox === "boolean" ? selectInbox : true;
    const useOut = typeof selectOutput === "boolean" ? selectOutput : true;
    pathsCleanState.awaitingUnverifiedConfirm = false;
    _setPathsCleanInlineMessage("");
    setPathsCleanTab(useOut && !useIn ? "output" : (useIn && !useOut ? "inbox" : "all"), { rerender: false });
    if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
    } else {
        dialog.open = true;
        dialog.setAttribute?.("open", "");
    }
    runPathsCleanScan();
}

function closePathsCleanModal() {
    const dialog = document.getElementById("paths-clean-dialog");
    pathsCleanState.awaitingUnverifiedConfirm = false;
    if (!dialog) return;
    if (typeof dialog.close === "function") {
        if (dialog.open) dialog.close();
    } else {
        dialog.open = false;
        dialog.removeAttribute?.("open");
    }
}

function _iterCleanUnits(data) {
    const units = [];
    if (!data) return units;
    (data.outbox_projects || []).forEach(p => {
        const hasSeriesChildren = p.kind === "series" && ((p.seasons || []).length > 0 || Boolean(p.show_metadata?.files?.length));
        if (hasSeriesChildren) {
            (p.seasons || []).forEach(s => units.push({ source: "output", status: s.status, locked: Boolean(s.locked), preselected: Boolean(s.preselected), files: s.files || [] }));
            if (p.show_metadata?.files?.length) units.push({ source: "output", status: p.show_metadata.status, locked: Boolean(p.show_metadata.locked), preselected: Boolean(p.show_metadata.preselected), isShowMetadata: true, files: p.show_metadata.files });
        } else {
            units.push({ source: "output", status: p.status, locked: Boolean(p.locked), preselected: Boolean(p.preselected), files: p.files || [] });
        }
    });
    (data.inbox_projects || []).forEach(p => units.push({ source: "inbox", status: p.status, locked: Boolean(p.locked), preselected: Boolean(p.preselected), files: p.files || [] }));
    return units;
}

function _setCleanFileSelected(source, fileObj, status, checked, requiresConfirm = false) {
    const map = pathsCleanState.selectedFiles[source];
    if (checked) map.set(fileObj.rel_path, { rel_path: fileObj.rel_path, size_bytes: Number(fileObj.size_bytes) || 0, status, source, requiresConfirm: Boolean(requiresConfirm) });
    else map.delete(fileObj.rel_path);
}

function _initPathsCleanSelectionFromData(data) {
    pathsCleanState.selectedFiles.inbox.clear();
    pathsCleanState.selectedFiles.output.clear();
    pathsCleanState.awaitingUnverifiedConfirm = false;
    _iterCleanUnits(data).forEach(u => {
        if (u.locked) return;
        const reqConfirm = Boolean(u.isShowMetadata && !u.preselected);
        u.files.forEach(f => { if (f.preselected) _setCleanFileSelected(u.source, f, u.status, true, reqConfirm); });
    });
}

function selectPathsCleanPreset(preset) {
    if (!pathsCleanState.data) return;
    pathsCleanState.selectedFiles.inbox.clear();
    pathsCleanState.selectedFiles.output.clear();
    pathsCleanState.awaitingUnverifiedConfirm = false;
    _setPathsCleanInlineMessage("");
    if (preset !== "none") {
        _iterCleanUnits(pathsCleanState.data).forEach(u => {
            if (u.locked) return;
            const match = (preset === "synced" && ((u.status === "synced" && (!u.isShowMetadata || u.preselected)) || u.status === "synced_inbox_original"))
                || (preset === "junk" && (u.status === "junk" || u.status === "empty_dir"));
            if (match) u.files.forEach(f => _setCleanFileSelected(u.source, f, u.status, true, false));
        });
    }
    renderPathsCleanTree();
    updatePathsCleanSelectionUI();
}

function _getPathsCleanSelectionStats() {
    let count = 0, totalBytes = 0, hasUnverified = false;
    const inboxFiles = [], outputFiles = [];
    [["inbox", inboxFiles], ["output", outputFiles]].forEach(([src, bucket]) => {
        pathsCleanState.selectedFiles[src].forEach(e => {
            count += 1;
            totalBytes += e.size_bytes || 0;
            if (!PATHS_CLEAN_SAFE_STATUSES.has(e.status) || e.requiresConfirm) hasUnverified = true;
            bucket.push(e.rel_path);
        });
    });
    return { count, totalBytes, hasUnverified, inboxFiles, outputFiles };
}

function updatePathsCleanSelectionUI() {
    const hasPreview = Boolean(pathsCleanState.data);
    const { count, totalBytes, hasUnverified } = hasPreview
        ? _getPathsCleanSelectionStats()
        : { count: 0, totalBytes: 0, hasUnverified: false };
    const fileWord = count === 1 ? "Datei" : "Dateien";
    const summaryEl = document.getElementById("paths-clean-selection-summary");
    if (summaryEl) summaryEl.textContent = `${count} ${fileWord} ausgewählt (${formatBytes(totalBytes)})`;
    if (!hasUnverified) pathsCleanState.awaitingUnverifiedConfirm = false;
    document.getElementById("paths-clean-unverified-warning")?.classList.toggle("hidden", !hasUnverified);
    document.getElementById("paths-clean-unverified-confirm")?.classList.toggle("hidden", !(hasUnverified && pathsCleanState.awaitingUnverifiedConfirm));
    const execBtn = document.getElementById("btn-paths-clean-execute");
    if (execBtn) {
        execBtn.disabled = pathsCleanState.loading || pathsCleanState.executing || !hasPreview || count === 0;
        execBtn.classList.toggle("btn-warning", hasPreview && count > 0 && hasUnverified);
        execBtn.classList.toggle("btn-primary", !(hasPreview && count > 0 && hasUnverified));
        execBtn.textContent = (!hasPreview || count === 0)
            ? "Nichts ausgewählt"
            : `${count} ${fileWord} (${formatBytes(totalBytes)}) in Quarantäne${hasUnverified ? " (ungeprüft)" : " verschieben"}`;
    }
}

function _syncGroupCb(groupCb, childCbs) {
    if (!groupCb) return;
    const enabled = childCbs.filter(cb => !cb.disabled);
    const checked = enabled.filter(cb => cb.checked).length;
    groupCb.checked = enabled.length > 0 && checked === enabled.length;
    groupCb.indeterminate = checked > 0 && checked < enabled.length;
}

function _buildCleanSummary(title, status, sizeBytes, cbClass, { category = "", note = "", disabled = false } = {}) {
    const summary = _mkCleanEl("summary", cbClass === "mw-clean-season-cb" ? "mw-clean-season-summary" : "mw-clean-project-summary");
    const chevron = _mkCleanEl("span", "mw-clean-chevron", "▸");
    chevron.setAttribute("aria-hidden", "true");
    const cb = _mkCleanEl("input", cbClass);
    cb.type = "checkbox";
    cb.disabled = Boolean(disabled);
    cb.setAttribute("aria-label", `${title} auswählen`);
    cb.addEventListener("click", (e) => e?.stopPropagation?.());

    const titleWrap = _mkCleanEl("span", "mw-clean-project-title-wrap");
    titleWrap.appendChild(_mkCleanEl("span", cbClass === "mw-clean-season-cb" ? "mw-clean-season-title" : "mw-clean-project-title", note ? `${title} (${note})` : title));
    if (category) titleWrap.appendChild(_mkCleanEl("span", "mw-clean-cat-pill", category));

    let [label, badgeCls] = PATHS_CLEAN_STATUS_META[status] || [String(status || "Unbekannt"), "neutral"];
    if (status === "synced" && Array.isArray(pathsCleanState.data?.cloud_targets_active) && pathsCleanState.data.cloud_targets_active.length > 0) {
        label = "Synchronisiert (NAS & Cloud)";
    }
    const meta = _mkCleanEl("span", "mw-clean-summary-meta");
    meta.appendChild(_mkCleanEl("span", `status-badge ${badgeCls} mw-clean-status-badge`, label));
    meta.appendChild(_mkCleanEl("span", "mw-clean-size", formatBytes(sizeBytes || 0)));

    summary.appendChild(chevron);
    summary.appendChild(cb);
    summary.appendChild(titleWrap);
    summary.appendChild(meta);
    return { summary, cb };
}

function _buildCleanFileRow(source, fileObj, status, locked, onToggle, requiresConfirm = false) {
    const row = _mkCleanEl("label", "mw-clean-file-row");
    const left = _mkCleanEl("span", "mw-clean-file-left");
    const cb = _mkCleanEl("input", "paths-clean-cb-item");
    cb.type = "checkbox";
    cb.disabled = Boolean(locked);
    cb.checked = !locked && pathsCleanState.selectedFiles[source].has(fileObj.rel_path);
    cb.setAttribute("data-source", source);
    cb.setAttribute("data-file", fileObj.rel_path);
    cb.setAttribute("data-status", status);
    cb.addEventListener("change", () => {
        _setCleanFileSelected(source, fileObj, status, cb.checked, requiresConfirm);
        pathsCleanState.awaitingUnverifiedConfirm = false;
        onToggle?.();
        updatePathsCleanSelectionUI();
    });
    left.appendChild(cb);
    left.appendChild(_mkCleanEl("span", "mw-clean-file-name", fileObj.display_name || fileObj.rel_path));
    row.appendChild(left);
    row.appendChild(_mkCleanEl("span", "mw-clean-size", formatBytes(fileObj.size_bytes || 0)));
    return { row, cb };
}

function _renderCleanProjectNode(proj, source) {
    const details = _mkCleanEl("details", "mw-clean-project");
    details.setAttribute("data-project-id", proj.project_id || "");
    details.setAttribute("data-status", proj.status || "");
    const { summary, cb: projCb } = _buildCleanSummary(proj.title || proj.rel_path, proj.status, proj.size_bytes, "mw-clean-project-cb", { category: proj.category || "" });
    details.appendChild(summary);

    const body = _mkCleanEl("div", "mw-clean-project-body");
    const allRefs = [];
    const subSyncers = [];

    const appendFilesBlock = (container, files, status, locked, syncFn, requiresConfirm = false) => {
        const wrap = _mkCleanEl("div", "mw-clean-files-list");
        const cbs = [];
        (files || []).forEach(f => {
            const { row, cb } = _buildCleanFileRow(source, f, status, locked, syncFn, requiresConfirm);
            cbs.push(cb);
            allRefs.push({ cb, file: f, status, locked: Boolean(locked), requiresConfirm: Boolean(requiresConfirm) });
            wrap.appendChild(row);
        });
        container.appendChild(wrap);
        return cbs;
    };

    if (source === "output" && proj.kind === "series" && ((proj.seasons || []).length > 0 || Boolean(proj.show_metadata?.files?.length))) {
        const subUnits = (proj.seasons || []).map(s => ({
            title: s.title || s.rel_path, status: s.status, locked: s.locked, size: s.size_bytes, files: s.files || [],
            note: s.episode_count > 0 ? `${s.episode_count} ${s.episode_count === 1 ? "Folge" : "Folgen"}` : "",
            requiresConfirm: false,
        }));
        if (proj.show_metadata?.files?.length) {
            subUnits.push({
                title: "Serien-Hauptdateien", status: proj.show_metadata.status, locked: proj.show_metadata.locked,
                size: proj.show_metadata.size_bytes, files: proj.show_metadata.files,
                note: `${proj.show_metadata.files.length} Dateien`, requiresConfirm: !proj.show_metadata.preselected,
            });
        }
        subUnits.forEach(u => {
            const subDet = _mkCleanEl("details", "mw-clean-season");
            subDet.setAttribute("data-status", u.status || "");
            const { summary: subSum, cb: subCb } = _buildCleanSummary(u.title, u.status, u.size, "mw-clean-season-cb", { note: u.note, disabled: u.locked || u.files.length === 0 });
            subDet.appendChild(subSum);
            let subCbs = [];
            const syncSub = () => { _syncGroupCb(subCb, subCbs); _syncGroupCb(projCb, allRefs.map(r => r.cb)); };
            subCbs = appendFilesBlock(subDet, u.files, u.status, u.locked, syncSub, u.requiresConfirm);
            subCb.addEventListener("change", () => {
                subCbs.forEach((cb, i) => { if (!cb.disabled) { cb.checked = subCb.checked; _setCleanFileSelected(source, u.files[i], u.status, subCb.checked, u.requiresConfirm); } });
                pathsCleanState.awaitingUnverifiedConfirm = false;
                syncSub();
                updatePathsCleanSelectionUI();
            });
            _syncGroupCb(subCb, subCbs);
            subSyncers.push(syncSub);
            body.appendChild(subDet);
        });
    } else {
        appendFilesBlock(body, proj.files || [], proj.status, proj.locked, () => _syncGroupCb(projCb, allRefs.map(r => r.cb)), false);
    }

    projCb.disabled = allRefs.every(r => r.locked) || allRefs.length === 0;
    _syncGroupCb(projCb, allRefs.map(r => r.cb));
    projCb.addEventListener("change", () => {
        allRefs.forEach(r => { if (!r.locked && !r.cb.disabled) { r.cb.checked = projCb.checked; _setCleanFileSelected(source, r.file, r.status, projCb.checked, r.requiresConfirm); } });
        pathsCleanState.awaitingUnverifiedConfirm = false;
        subSyncers.forEach(fn => fn());
        _syncGroupCb(projCb, allRefs.map(r => r.cb));
        updatePathsCleanSelectionUI();
    });

    details.appendChild(body);
    return details;
}

function renderPathsCleanTree() {
    const list = document.getElementById("paths-clean-list");
    if (!list || !pathsCleanState.data) return;
    _clearCleanEl(list);
    const outProjs = (pathsCleanState.activeTab === "all" || pathsCleanState.activeTab === "output") ? (pathsCleanState.data.outbox_projects || []) : [];
    const inProjs = (pathsCleanState.activeTab === "all" || pathsCleanState.activeTab === "inbox") ? (pathsCleanState.data.inbox_projects || []) : [];
    if (outProjs.length === 0 && inProjs.length === 0) {
        list.appendChild(_mkCleanEl("div", "mw-clean-empty-state", "Keine aufräumbaren Projekte in diesem Bereich gefunden."));
        return;
    }
    [["Outbox (Medien Output)", outProjs, "output"], ["Inbox (Medien Input)", inProjs, "inbox"]].forEach(([title, projs, src]) => {
        if (!projs.length) return;
        const sec = _mkCleanEl("section", "mw-clean-section");
        const hdr = _mkCleanEl("div", "mw-clean-section-header");
        hdr.appendChild(_mkCleanEl("span", "", `${title} — ${projs.length} ${projs.length === 1 ? "Projekt" : "Projekte"}`));
        hdr.appendChild(_mkCleanEl("span", "mw-clean-size", formatBytes(projs.reduce((s, p) => s + (Number(p.size_bytes) || 0), 0))));
        sec.appendChild(hdr);
        projs.forEach(p => sec.appendChild(_renderCleanProjectNode(p, src)));
        list.appendChild(sec);
    });
}

function _updatePathsCleanStatusBanner(data) {
    const banner = document.getElementById("paths-clean-status-banner");
    if (!banner) return;
    const clouds = Array.isArray(data?.cloud_targets_active) ? data.cloud_targets_active : [];
    banner.classList.remove("is-warning", "is-info");
    if (data?.nas_state && data.nas_state !== "connected") {
        banner.textContent = `NAS nicht verbunden${data.nas_message ? ` (${data.nas_message})` : ""} — automatische Vorauswahl für Outbox-Projekte ist pausiert.`;
        banner.classList.remove("hidden");
        banner.classList.add("is-warning");
    } else if (clouds.length > 0) {
        banner.textContent = `Cloud-Ziel aktiv (${clouds.join(", ")}) — Vorauswahl erfolgt erst nach bestätigtem NAS- und Cloud-Transfer.`;
        banner.classList.remove("hidden");
        banner.classList.add("is-info");
    } else {
        banner.textContent = "";
        banner.classList.add("hidden");
    }
}

async function runPathsCleanScan({ preserveMessage = false } = {}) {
    const list = document.getElementById("paths-clean-list");
    pathsCleanState.loading = true;
    pathsCleanState.data = null;
    pathsCleanState.selectedFiles.inbox.clear();
    pathsCleanState.selectedFiles.output.clear();
    pathsCleanState.awaitingUnverifiedConfirm = false;
    if (!preserveMessage) _setPathsCleanInlineMessage("");
    updatePathsCleanSelectionUI();
    if (list) { _clearCleanEl(list); list.appendChild(_mkCleanEl("div", "mw-clean-loading-state", "Prüfe Inbox, Outbox und NAS-Bestand…")); }
    try {
        const response = await fetch("/api/paths/preview_clean", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inbox: true, output: true }) });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.error || "Fehler beim Scannen der Medienpfade.");
        pathsCleanState.data = data;
        _initPathsCleanSelectionFromData(data);
        _updatePathsCleanStatusBanner(data);
        renderPathsCleanTree();
    } catch (e) {
        pathsCleanState.data = null;
        pathsCleanState.selectedFiles.inbox.clear();
        pathsCleanState.selectedFiles.output.clear();
        pathsCleanState.awaitingUnverifiedConfirm = false;
        _updatePathsCleanStatusBanner(null);
        if (list) { _clearCleanEl(list); list.appendChild(_mkCleanEl("div", "mw-clean-empty-state", "Scan konnte nicht abgeschlossen werden.")); }
        _setPathsCleanInlineMessage(`Fehler beim Scannen: ${e.message}`, "error");
    } finally {
        pathsCleanState.loading = false;
        updatePathsCleanSelectionUI();
    }
}

async function executePathsClean({ confirmedUnverified = false } = {}) {
    if (!pathsCleanState.data || pathsCleanState.loading || pathsCleanState.executing) {
        _setPathsCleanInlineMessage("Keine gültige Vorschau geladen. Bitte zuerst neu prüfen.", "info");
        updatePathsCleanSelectionUI();
        return;
    }
    const { count, hasUnverified, inboxFiles, outputFiles } = _getPathsCleanSelectionStats();
    if (count === 0) { _setPathsCleanInlineMessage("Bitte wähle mindestens eine Datei aus.", "info"); return; }
    if (hasUnverified && !confirmedUnverified) {
        pathsCleanState.awaitingUnverifiedConfirm = true;
        updatePathsCleanSelectionUI();
        document.getElementById("btn-paths-clean-confirm-unverified")?.focus?.();
        return;
    }
    pathsCleanState.executing = true;
    pathsCleanState.awaitingUnverifiedConfirm = false;
    _setPathsCleanInlineMessage("Verschiebe ausgewählte Dateien in die Quarantäne…", "info");
    updatePathsCleanSelectionUI();
    if (typeof appendConsoleLog === "function") appendConsoleLog("[System]: Quarantäne-Vorgang gestartet...");
    try {
        const response = await fetch("/api/paths/clean", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ inbox_files: inboxFiles, output_files: outputFiles, require_synced: !hasUnverified }),
        });
        const data = await response.json();
        if (!response.ok || data.error || data.status !== "ok") throw new Error(data.error || "Fehler bei der Übertragung an den Server.");
        const fc = (data.deleted_files || []).length, dc = (data.deleted_dirs || []).length;
        if (typeof appendConsoleLog === "function") appendConsoleLog(`[System]: Quarantäne abgeschlossen (${fc} Dateien, ${dc} Ordner).`);
        const successMsg = (fc === 0 && dc > 0)
            ? `${dc} ${dc === 1 ? "leerer Ordner wurde" : "leere Ordner wurden"} in die Quarantäne verschoben.`
            : `${fc} Dateien${dc > 0 ? ` und ${dc} leere Ordner` : ""} wurden in die Quarantäne verschoben.`;
        _setPathsCleanInlineMessage(successMsg, "success");
        if (typeof loadStatus === "function") loadStatus();
        if (typeof refreshCleanupSuggestion === "function") {
            await refreshCleanupSuggestion({ force: true });
        }
        pathsCleanState.executing = false;
        await runPathsCleanScan({ preserveMessage: true });
    } catch (e) {
        if (typeof appendConsoleLog === "function") appendConsoleLog(`[System]: ❌ Fehler beim Verschieben in Quarantäne: ${e.message}`);
        _setPathsCleanInlineMessage(`Fehler beim Verschieben in Quarantäne: ${e.message}`, "error");
    } finally {
        pathsCleanState.executing = false;
        updatePathsCleanSelectionUI();
    }
}

const CLEANUP_SUGGEST_SNOOZE_KEY = "mw-cleanup-suggest-snooze-until";
const CLEANUP_SUGGEST_SNOOZE_MS = 24 * 60 * 60 * 1000;
let cleanupSuggestFetchSeq = 0;

function _isCleanupSuggestionSnoozed() {
    try {
        if (typeof localStorage === "undefined" || !localStorage) return false;
        const until = Number(localStorage.getItem(CLEANUP_SUGGEST_SNOOZE_KEY));
        return Number.isFinite(until) && until > Date.now();
    } catch (_) {
        return false;
    }
}

function _snoozeCleanupSuggestion() {
    try {
        if (typeof localStorage !== "undefined" && localStorage) {
            localStorage.setItem(CLEANUP_SUGGEST_SNOOZE_KEY, String(Date.now() + CLEANUP_SUGGEST_SNOOZE_MS));
        }
    } catch (_) {}
}

function _clearCleanupSuggestionSnooze() {
    try {
        if (typeof localStorage !== "undefined" && localStorage) {
            localStorage.removeItem(CLEANUP_SUGGEST_SNOOZE_KEY);
        }
    } catch (_) {}
}

function renderCleanupSuggestionBanner(data) {
    const banner = document.getElementById("cleanup-suggestion-banner");
    if (!banner) return;
    const count = Number(data?.project_count) || 0;
    const bytes = Number(data?.reclaimable_bytes) || 0;
    if (!data || data.suggest !== true || count < 1 || _isCleanupSuggestionSnoozed()) {
        _clearCleanEl(banner);
        if (banner.style) banner.style.display = "none";
        return;
    }

    _clearCleanEl(banner);
    const row = _mkCleanEl("div", "cleanup-suggestion-row");
    const projLabel = count === 1 ? "1 Projekt" : `${count} Projekte`;
    const sizeStr = typeof formatBytes === "function" ? formatBytes(bytes) : `${bytes} B`;
    const textEl = _mkCleanEl("span", "cleanup-suggestion-text", `${projLabel} (${sizeStr}) bereits synchronisiert oder Junk — lokal aufräumbar.`);

    const actions = _mkCleanEl("div", "cleanup-suggestion-actions");
    const openBtn = _mkCleanEl("button", "btn btn-primary btn-xs", "Prüfen & aufräumen");
    openBtn.setAttribute?.("type", "button");
    openBtn.id = "btn-cleanup-suggest-open";
    openBtn.addEventListener("click", () => {
        if (typeof openPathsCleanModal === "function") openPathsCleanModal(true, true);
    });

    const snoozeBtn = _mkCleanEl("button", "btn btn-secondary btn-xs", "Für heute ausblenden");
    snoozeBtn.setAttribute?.("type", "button");
    snoozeBtn.id = "btn-cleanup-suggest-snooze";
    snoozeBtn.addEventListener("click", () => {
        _snoozeCleanupSuggestion();
        _clearCleanEl(banner);
        if (banner.style) banner.style.display = "none";
    });

    actions.appendChild(openBtn);
    actions.appendChild(snoozeBtn);
    row.appendChild(textEl);
    row.appendChild(actions);
    banner.appendChild(row);
    if (banner.style) banner.style.display = "flex";
}

async function refreshCleanupSuggestion({ force = false, clearSnooze = false } = {}) {
    if (clearSnooze) {
        _clearCleanupSuggestionSnooze();
    }
    const mySeq = ++cleanupSuggestFetchSeq;
    if (!force && _isCleanupSuggestionSnoozed()) {
        renderCleanupSuggestionBanner(null);
        return null;
    }
    try {
        const url = force ? "/api/cleanup/suggest?force=1" : "/api/cleanup/suggest";
        const response = await fetch(url);
        if (!response || !response.ok) {
            const statusCode = response ? response.status : "unbekannt";
            console.warn(`Cleanup-Vorschlag konnte nicht geladen werden (HTTP ${statusCode}).`);
            if (mySeq === cleanupSuggestFetchSeq) {
                renderCleanupSuggestionBanner(null);
            }
            return null;
        }
        const data = await response.json();
        if (mySeq !== cleanupSuggestFetchSeq) return null;
        renderCleanupSuggestionBanner(data);
        return data;
    } catch (e) {
        console.warn("Cleanup-Vorschlag konnte nicht geladen werden:", e);
        if (mySeq === cleanupSuggestFetchSeq) {
            renderCleanupSuggestionBanner(null);
        }
        return null;
    }
}

async function runToolConvert() {
    const targetPath = document.getElementById("tools-target-path").value || currentProject;
    if (activeProjectsProcessing && activeProjectsProcessing.has(targetPath)) {
        alert("Dieses Projekt wird bereits verarbeitet oder befindet sich in der Warteschlange!");
        return;
    }
    expandConsole();
    appendConsoleLog("[System]: Starte Batch-H.265-Konvertierung...");
    const quality = document.getElementById("tool-quality-slider") ? parseInt(document.getElementById("tool-quality-slider").value, 10) : 60;
    try {
        const response = await fetch("/api/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                media_type: "tool_batch_convert",
                project_name: targetPath,
                quality: quality
            })
        });
        if (response.ok) {
            connectLogStream();
        } else {
            appendConsoleLog(`[System]: ❌ Serverfehler (${response.status}) bei der Konvertierung.`);
        }
    } catch (e) {
        console.error("Error in runToolConvert:", e);
        appendConsoleLog(`[System]: ❌ Fehler bei der Konvertierung: ${e.message}`);
    }
}

async function runToolGeneric(toolType, logMsg, extraParams = {}) {
    const targetPath = document.getElementById("tools-target-path").value.trim();

    if (!targetPath) {
        alert("Sicherheits-Stopp: Bitte wähle zuerst einen spezifischen Zielordner-Pfad aus oder klicke auf 'Durchsuchen'!");
        return;
    }
    if (activeProjectsProcessing && activeProjectsProcessing.has(targetPath)) {
        alert("Dieses Projekt wird bereits verarbeitet oder befindet sich in der Warteschlange!");
        return;
    }

    // Check if a dangerous root directory is selected
    const nasRoot = currentSettings.nas_root || "";
    const inbox = currentSettings.inbox_dir || "";
    const outbox = currentSettings.outbox_dir || "";

    if (targetPath === nasRoot || targetPath === inbox || targetPath === outbox || targetPath === "/") {
        const confirmRoot = confirm(`WARNUNG: Du hast einen Hauptordner (${targetPath}) ausgewählt!\n\nDas Werkzeug wird auf ALLE Unterordner und Dateien darin angewendet, was sehr lange dauern kann.\n\nBist du dir ganz sicher, dass du keinen spezifischen Unterordner auswählen wolltest?`);
        if (!confirmRoot) return;
    }

    expandConsole();
    appendConsoleLog(`[System]: ${logMsg}`);

    const openAfter = document.getElementById("opt-open-after")?.checked || false;
    const deleteOriginal = document.getElementById("opt-delete-original")?.checked || false;

    const payload = {
        media_type: toolType,
        project_name: targetPath,
        open_after: openAfter,
        delete_original: deleteOriginal,
        ...extraParams
    };

    const response = await fetch("/api/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    if (response.ok) connectLogStream();
}

// ==========================================================================
// EVENT LISTENERS BINDINGS
// ==========================================================================
function initEventListeners() {
    // Startseiten-Arbeitsbereich Buttons
    document.getElementById("btn-open-inbox")?.addEventListener("click", () => {
        if (currentSettings && currentSettings.inbox_dir) {
            window.openFolder({ path: currentSettings.inbox_dir });
        } else {
            alert("Inbox-Pfad ist nicht konfiguriert!");
        }
    });
    document.getElementById("btn-open-outbox")?.addEventListener("click", () => {
        if (currentSettings && currentSettings.outbox_dir) {
            window.openFolder({ path: currentSettings.outbox_dir });
        } else {
            alert("Outbox-Pfad ist nicht konfiguriert!");
        }
    });
    document.getElementById("btn-paths-clean-trigger")?.addEventListener("click", () => openPathsCleanModal(true, true));
    const cleanTriggerEl = document.getElementById("btn-paths-clean-trigger");
    if (cleanTriggerEl) cleanTriggerEl.dataset.initialized = "true";

    // Bibliotheks-Wartung Pflege-Werkzeuge
    document.getElementById("lib-tool-btn-convert")?.addEventListener("click", () => {
        const path = document.getElementById("lib-tools-manual-path")?.value.trim();
        openToolRunnerModal("tool_batch_convert", "H.265 Batch-Konvertierung", "Videos im gewählten Verzeichnis in das platzsparende H.265 (HEVC) Format konvertieren.", true, path || undefined);
    });
    document.getElementById("lib-tool-btn-nfo-agent")?.addEventListener("click", () => {
        const path = document.getElementById("lib-tools-manual-path")?.value.trim();
        if (!path) {
            alert("Bitte gib zuerst ein zu scannendes Verzeichnis ein.");
            return;
        }
        openNfoAgentModal(path);
    });
    document.getElementById("lib-tool-btn-clean")?.addEventListener("click", () => {
        const path = document.getElementById("lib-tools-manual-path")?.value.trim();
        if (path) {
            if (confirm(`Ordner bereinigen für dieses Verzeichnis ausführen?\n\nPfad: ${path}`)) {
                runContextTool("tool_clean", path);
            }
        } else {
            openToolRunnerModal("tool_clean", "Ordner bereinigen", "Entfernt leere Ordner und unerwünschte Junk-Dateien (z.B. txt, url, exe, ds_store, nfo, jpg, png).");
        }
    });
    document.getElementById("lib-tool-btn-manual-sync")?.addEventListener("click", () => {
        const path = document.getElementById("lib-tools-manual-path")?.value.trim();
        openToolRunnerModal("tool_manual_sync", "Speicherziel-Syncing", "Kopiert den gewählten Ordner auf das NAS-Speicherziel und optional in die pCloud.", false, path || undefined);
    });

    const connectNasBtn = document.getElementById("btn-connect-nas");
    if (connectNasBtn) {
        connectNasBtn.addEventListener("click", async () => {
            connectNasBtn.disabled = true;
            connectNasBtn.textContent = "Verbinde...";
            try {
                const response = await fetch("/api/nas/connect", { method: "POST" });
                const data = await response.json();
                alert(data.message || (response.ok ? "NAS wurde verbunden." : "NAS-Verbindung fehlgeschlagen."));
                await loadStatus();
            } catch (error) {
                console.error("NAS-Verbindung fehlgeschlagen:", error);
                alert("NAS-Verbindung fehlgeschlagen. Bitte prüfe, ob der Server erreichbar ist.");
            } finally {
                connectNasBtn.disabled = false;
                connectNasBtn.textContent = "Verbinden";
            }
        });
    }

    const heroConnectNasBtn = document.getElementById("btn-hero-connect-nas");
    if (heroConnectNasBtn) {
        heroConnectNasBtn.addEventListener("click", async () => {
            if (heroConnectNasBtn.textContent.trim() === "Einrichten") {
                openSettingsSection("settings-storage-targets-container");
                return;
            }
            const originalText = heroConnectNasBtn.textContent;
            heroConnectNasBtn.disabled = true;
            heroConnectNasBtn.textContent = "Verbinde...";

            if (connectNasBtn) {
                connectNasBtn.disabled = true;
                connectNasBtn.textContent = "Verbinde...";
            }

            try {
                const response = await fetch("/api/nas/connect", { method: "POST" });
                const data = await response.json();
                alert(data.message || (response.ok ? "NAS wurde verbunden." : "NAS-Verbindung fehlgeschlagen."));
                await loadStatus();
            } catch (error) {
                console.error("NAS-Verbindung fehlgeschlagen:", error);
                alert("NAS-Verbindung fehlgeschlagen. Bitte prüfe, ob der Server erreichbar ist.");
            } finally {
                heroConnectNasBtn.disabled = false;
                heroConnectNasBtn.textContent = originalText;
                if (connectNasBtn) {
                    connectNasBtn.disabled = false;
                    connectNasBtn.textContent = "Verbinden";
                }
            }
        });
    }

    const heroRefreshNasBtn = document.getElementById("btn-hero-refresh-nas");
    if (heroRefreshNasBtn) {
        heroRefreshNasBtn.addEventListener("click", async () => {
            heroRefreshNasBtn.disabled = true;
            const originalText = heroRefreshNasBtn.textContent;
            heroRefreshNasBtn.textContent = "Prüfe...";
            try {
                await loadStatus(true);
            } finally {
                heroRefreshNasBtn.disabled = false;
                heroRefreshNasBtn.textContent = originalText;
            }
        });
    }

    // Settings Sub-Tabs navigation is wired centrally via initSettingsTabNavigation() on DOMContentLoaded.

    // Refresh & Clean
    document.getElementById("btn-scan-project").addEventListener("click", () => scanProject(currentProject));
    document.getElementById("btn-clean-project").addEventListener("click", cleanCurrentProject);

    const cleanList = document.getElementById("clean-list");
    if (cleanList) {
        cleanList.addEventListener("click", (e) => {
            const toggle = e.target.closest(".group-select-toggle");
            if (toggle) {
                const groupContainer = toggle.closest(".clean-group-container");
                if (groupContainer) {
                    const checkboxes = groupContainer.querySelectorAll(".clean-cb-item");
                    const anyUnchecked = Array.from(checkboxes).some(cb => !cb.checked);
                    checkboxes.forEach(cb => {
                        const wasChecked = cb.checked;
                        cb.checked = anyUnchecked;
                        if (wasChecked !== anyUnchecked) {
                            cb.dispatchEvent(new Event("change", { bubbles: true }));
                        }
                    });
                }
            }
        });

        cleanList.addEventListener("change", (e) => {
            const cb = e.target.closest(".clean-cb-item");
            if (cb) {
                const filename = cb.dataset.file;
                if (!filename) return;

                const dotIdx = filename.lastIndexOf(".");
                if (dotIdx === -1) return;
                const ext = filename.substring(dotIdx).toLowerCase();

                if (INBOX_VIDEO_EXT_RE.test(ext)) {
                    const baseName = filename.substring(0, dotIdx);
                    const isChecked = cb.checked;

                    const otherCbs = cleanList.querySelectorAll(".clean-cb-item");
                    otherCbs.forEach(otherCb => {
                        if (otherCb === cb) return;
                        const otherFile = otherCb.dataset.file;
                        if (!otherFile) return;
                        const otherDotIdx = otherFile.lastIndexOf(".");
                        if (otherDotIdx === -1) return;

                        const otherBaseName = otherFile.substring(0, otherDotIdx);
                        const otherExt = otherFile.substring(otherDotIdx).toLowerCase();

                        if (otherBaseName === baseName && !INBOX_VIDEO_EXT_RE.test(otherExt)) {
                            if (otherCb.checked !== isChecked) {
                                otherCb.checked = isChecked;
                                const label = otherCb.closest("label");
                                if (label) {
                                    label.style.transition = "background-color 0.2s ease";
                                    label.style.backgroundColor = "rgba(var(--accent-rgb), 0.25)";
                                    setTimeout(() => {
                                        label.style.backgroundColor = "transparent";
                                    }, 800);
                                }
                            }
                        }
                    });
                }
            }
        });
    }

    // Import StreamFab Preview & Execution
    let currentImportPreviewData = [];

    document.getElementById("btn-streamfab-import").addEventListener("click", async () => {
        appendConsoleLog("[System]: Lade Import-Vorschau...");
        try {
            const response = await fetch("/api/streamfab-import/preview", { method: "GET" });
            const data = await response.json();
            if (data.status === "ok") {
                currentImportPreviewData = data.preview;
                renderImportPreviewModal(currentImportPreviewData);
                document.getElementById("modal-import-preview").classList.add("active");
            } else {
                appendConsoleLog("❌ Fehler beim Laden der Import-Vorschau.");
            }
        } catch (e) {
            appendConsoleLog(`❌ Fehler beim Laden der Import-Vorschau: ${e}`);
        }
    });

    window.closeImportPreview = function() {
        document.getElementById("modal-import-preview").classList.remove("active");
    };

    window.openFolder = async function(params) {
        if (window.AppCapabilities && window.AppCapabilities.capabilities && !window.AppCapabilities.capabilities.open_local_folder) {
            // Docker Modus: Web-Ansicht öffnen
            document.getElementById("docker-folder-view-list").innerHTML = "";
            document.getElementById("docker-folder-view-loading").classList.remove("hidden");
            document.getElementById("docker-folder-view-empty").classList.add("hidden");
            document.getElementById("docker-folder-view-error").classList.add("hidden");
            document.getElementById("docker-folder-view-path").textContent = params.path || "Lade...";
            document.getElementById("docker-folder-view-title").textContent = "Ordnerinhalt";
            document.getElementById("modal-docker-folder-view").classList.remove("hidden");

            try {
                const res = await fetch('/api/system-folder-contents', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(params)
                });
                const data = await res.json();

                document.getElementById("docker-folder-view-loading").classList.add("hidden");

                if (!res.ok || data.error) {
                    document.getElementById("docker-folder-view-error").textContent = data.error || "Unbekannter Fehler beim Laden des Ordners.";
                    document.getElementById("docker-folder-view-error").classList.remove("hidden");
                    return;
                }

                if (data.path) {
                    document.getElementById("docker-folder-view-path").textContent = data.path;
                }
                if (data.folder_name) {
                    document.getElementById("docker-folder-view-title").textContent = data.folder_name;
                }

                const listEl = document.getElementById("docker-folder-view-list");
                if (!data.files || data.files.length === 0) {
                    document.getElementById("docker-folder-view-empty").classList.remove("hidden");
                } else {
                    data.files.forEach(f => {
                        const tr = document.createElement("tr");
                        tr.style.borderBottom = "1px solid rgba(255,255,255,0.05)";

                        const tdIcon = document.createElement("td");
                        tdIcon.style.padding = "10px 15px";
                        tdIcon.style.color = f.is_error ? "#ef4444" : "inherit";
                        if (f.is_error) {
                            tdIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="display:inline-block; vertical-align:middle; color:#ef4444;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>`;
                        } else if (f.is_dir) {
                            tdIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="display:inline-block; vertical-align:middle; color:var(--accent);"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/></svg>`;
                        } else {
                            tdIcon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-file" style="display:inline-block; vertical-align:middle; color:var(--text-muted);"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>`;
                        }

                        const tdName = document.createElement("td");
                        tdName.style.padding = "10px 15px";
                        tdName.style.color = f.is_error ? "#ef4444" : "var(--text-main)";
                        tdName.style.wordBreak = "break-all";
                        tdName.textContent = f.name + (f.is_error ? " (Fehler: " + f.error + ")" : "");

                        const tdSize = document.createElement("td");
                        tdSize.style.padding = "10px 15px";
                        tdSize.style.textAlign = "right";
                        tdSize.style.color = "var(--text-muted)";
                        if (!f.is_dir && !f.is_error && f.size_bytes !== null) {
                            tdSize.textContent = formatBytes(f.size_bytes);
                        } else {
                            tdSize.textContent = "-";
                        }

                        const tdTime = document.createElement("td");
                        tdTime.style.padding = "10px 15px";
                        tdTime.style.textAlign = "right";
                        tdTime.style.color = "var(--text-muted)";
                        if (f.modified_time) {
                            const d = new Date(f.modified_time * 1000);
                            tdTime.textContent = d.toLocaleString();
                        } else {
                            tdTime.textContent = "-";
                        }

                        tr.appendChild(tdIcon);
                        tr.appendChild(tdName);
                        tr.appendChild(tdSize);
                        tr.appendChild(tdTime);
                        listEl.appendChild(tr);
                    });
                }
            } catch (e) {
                document.getElementById("docker-folder-view-loading").classList.add("hidden");
                document.getElementById("docker-folder-view-error").textContent = "Netzwerkfehler: " + e.message;
                document.getElementById("docker-folder-view-error").classList.remove("hidden");
            }
        } else {
            // Desktop Modus: Normal im OS öffnen
            return fetch('/api/system-open-folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(params)
            }).then(res => res.json()).then(data => {
                if (data.error && params.category_id) {
                    alert(data.error);
                } else if (data.msg && params.category_id) {
                    appendConsoleLog(`[System]: ${data.msg}`);
                }
                return data;
            }).catch(() => {});
        }
    };

    window.openFolderInFinder = function(path) {
        return window.openFolder({ path: path });
    };

    let folderPickerCallback = null;
    let folderPickerCurrentPath = "";
    let folderPickerRootLimit = "";
    let folderPickerIsMultiRoot = false;
    let folderPickerAllowedRoots = [];
    let folderPickerTarget = null;
    let folderPickerRequestSeq = 0;

    function canNavigateUpInPicker(normPath) {
        const p = normalizePickerPath(normPath);
        if (!p || p === "/") return false;
        const parentPath = getParentPickerPath(p);
        if (folderPickerIsMultiRoot) {
            if (!Array.isArray(folderPickerAllowedRoots) || folderPickerAllowedRoots.length === 0) {
                return false;
            }
            return folderPickerAllowedRoots.some(r => isPathWithinRoot(parentPath, r.path));
        }
        if (!folderPickerRootLimit) return true;
        const normLimit = normalizePickerPath(folderPickerRootLimit);
        if (p === normLimit) return false;
        return isPathWithinRoot(parentPath, normLimit);
    }

    let folderPickerOpenSeq = 0;

    function renderFolderPickerRoots() {
        const rootsEl = document.getElementById("folder-picker-roots");
        if (!rootsEl) return;
        const hasDockerMountRoot = Array.isArray(folderPickerAllowedRoots)
            && folderPickerAllowedRoots.some(r => r && (r.source === "docker_mount" || r.isDockerMount));
        const minRootsToShow = hasDockerMountRoot ? 1 : 2;
        if (!folderPickerIsMultiRoot || !Array.isArray(folderPickerAllowedRoots) || folderPickerAllowedRoots.length < minRootsToShow) {
            rootsEl.innerHTML = "";
            rootsEl.classList.add("hidden");
            return;
        }
        rootsEl.innerHTML = "";
        rootsEl.classList.remove("hidden");
        const activeRoot = findLongestMatchingRoot(folderPickerCurrentPath, folderPickerAllowedRoots);
        folderPickerAllowedRoots.forEach(r => {
            const isActive = Boolean(activeRoot && activeRoot.path === r.path);
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "btn btn-secondary btn-xs folder-picker-root-btn" + (isActive ? " active" : "");
            btn.setAttribute("aria-pressed", isActive ? "true" : "false");
            btn.dataset.rootPath = r.path;
            btn.title = r.path;
            btn.textContent = r.label;
            btn.addEventListener("click", () => {
                loadFolderPickerDir(r.path, false);
            });
            rootsEl.appendChild(btn);
        });
    }

    function renderFolderPickerBreadcrumbs(currentPath) {
        const navEl = document.getElementById("folder-picker-breadcrumbs");
        if (!navEl) return;
        navEl.innerHTML = "";
        const norm = normalizePickerPath(currentPath) || "/";
        const activeRoot = folderPickerIsMultiRoot
            ? findLongestMatchingRoot(norm, folderPickerAllowedRoots)
            : (folderPickerRootLimit ? { path: normalizePickerPath(folderPickerRootLimit), label: normalizePickerPath(folderPickerRootLimit) } : null);
        const baseRootPath = activeRoot ? normalizePickerPath(activeRoot.path) : "";
        const segments = [];
        if (baseRootPath && isPathWithinRoot(norm, baseRootPath)) {
            segments.push({ label: baseRootPath, path: baseRootPath });
            const rel = norm.slice(baseRootPath.length).replace(/^\/+/, "");
            if (rel) {
                let acc = baseRootPath;
                rel.split("/").filter(Boolean).forEach((part) => {
                    acc = acc === "/" ? "/" + part : acc + "/" + part;
                    segments.push({ label: part, path: acc });
                });
            }
        } else {
            const parts = norm.split("/").filter(Boolean);
            let acc = "";
            if (parts.length === 0) {
                segments.push({ label: "/", path: "/" });
            } else {
                parts.forEach((part) => {
                    acc += "/" + part;
                    segments.push({ label: part, path: acc });
                });
            }
        }
        segments.forEach((seg, idx) => {
            if (idx > 0) {
                const sep = document.createElement("span");
                sep.className = "mw-folder-picker-crumb-sep";
                sep.setAttribute("aria-hidden", "true");
                sep.textContent = "/";
                navEl.appendChild(sep);
            }
            const isLast = idx === segments.length - 1;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mw-folder-picker-crumb" + (isLast ? " is-current" : "");
            btn.textContent = seg.label;
            btn.dataset.crumbPath = seg.path;
            if (isLast) {
                btn.setAttribute("aria-current", "location");
            } else {
                btn.addEventListener("click", () => loadFolderPickerDir(seg.path, false));
            }
            navEl.appendChild(btn);
        });
    }

    window.closeFolderPicker = function() {
        folderPickerRequestSeq++;
        folderPickerOpenSeq++;
        const modalEl = document.getElementById("modal-folder-picker");
        if (modalEl) modalEl.classList.remove("active");
        folderPickerCallback = null;
        folderPickerIsMultiRoot = false;
        folderPickerAllowedRoots = [];
        folderPickerRootLimit = "";
    };

    window.openFolderPicker = function(startPath, rootLimit, target, title, onSelect, options = {}) {
        const openSeq = ++folderPickerOpenSeq;
        const normLimit = normalizePickerPath(rootLimit);
        const normStart = normalizePickerPath(startPath);
        const isMulti = Boolean((options && options.multiRoot) || !normLimit);

        folderPickerCallback = onSelect;
        folderPickerTarget = target;
        folderPickerIsMultiRoot = isMulti;

        const manualDetails = document.getElementById("folder-picker-manual-details");
        if (manualDetails) {
            manualDetails.open = false;
            manualDetails.removeAttribute?.("open");
        }

        let path = "/media";
        let shouldColdFetchMounts = false;
        let configuredRoots = [];
        if (isMulti) {
            if (Array.isArray(options?.roots)) {
                folderPickerAllowedRoots = options.roots
                    .map(r => ({ ...r, path: normalizePickerPath(r?.path) }))
                    .filter(r => r.path.startsWith("/") && r.path !== "/");
            } else {
                configuredRoots = getConfiguredPickerRoots(currentSettings);
                folderPickerAllowedRoots = mergePickerRoots(
                    configuredRoots,
                    !isOpenLocalFolderEnabled() ? cachedMountedRoots : []
                );
                shouldColdFetchMounts = !isOpenLocalFolderEnabled()
                    && !mountedRootsLoaded
                    && cachedMountedRoots.length === 0
                    && configuredRoots.length === 0;
            }
            folderPickerRootLimit = "";
            const roots = folderPickerAllowedRoots;
            const matchedStart = findLongestMatchingRoot(normStart, roots);
            if (matchedStart) {
                path = normStart;
            } else if (roots.length > 0) {
                const prefNorm = normalizePickerPath(options?.preferredRootPath || normLimit);
                const prefMatch = findLongestMatchingRoot(prefNorm, roots) || roots[0];
                path = prefMatch.path;
            } else {
                path = normStart || normLimit || "/media";
            }
        } else {
            folderPickerAllowedRoots = [];
            folderPickerRootLimit = normLimit;
            path = (normStart && isPathWithinRoot(normStart, normLimit))
                ? normStart
                : (normLimit || normStart || "/media");
        }

        const titleEl = document.getElementById("modal-folder-picker-title");
        if (titleEl) {
            titleEl.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-open" style="display:inline-block; vertical-align:middle; margin-right: 6px; color: var(--accent);"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/></svg>${escapeHTML(title || "Ordner auswählen")}`;
        }

        document.getElementById("modal-folder-picker").classList.add("active");
        loadFolderPickerDir(path, true);

        if (shouldColdFetchMounts) {
            loadMountedRoots().then((discovered) => {
                if (openSeq !== folderPickerOpenSeq || !Array.isArray(discovered) || discovered.length === 0) return;
                folderPickerAllowedRoots = mergePickerRoots(configuredRoots, discovered);
                renderFolderPickerRoots();
                const errorEl = document.getElementById("folder-picker-error");
                const hasError = Boolean(errorEl && !errorEl.classList.contains("hidden"));
                if ((!normStart || hasError) && folderPickerAllowedRoots.length > 0) {
                    loadFolderPickerDir(folderPickerAllowedRoots[0].path, false);
                }
            });
        }
    };

    async function loadFolderPickerDir(rawPath, allowRootFallback = true) {
        const requestId = ++folderPickerRequestSeq;
        const path = normalizePickerPath(rawPath) || "/";
        folderPickerCurrentPath = path;
        document.getElementById("folder-picker-current-path").textContent = path;
        const manualIn = document.getElementById("folder-picker-manual-input");
        if (manualIn) manualIn.value = path;

        const upBtn = document.getElementById("folder-picker-up-btn");
        if (upBtn) {
            const canUp = canNavigateUpInPicker(path);
            upBtn.disabled = !canUp;
            upBtn.style.opacity = canUp ? "1" : "0.5";
        }
        renderFolderPickerRoots();
        renderFolderPickerBreadcrumbs(path);

        const listEl = document.getElementById("folder-picker-list");
        const loadingEl = document.getElementById("folder-picker-loading");
        const errorEl = document.getElementById("folder-picker-error");

        listEl.innerHTML = "";
        loadingEl.style.display = "block";
        errorEl.classList.add("hidden");

        try {
            const response = await fetch(`/api/list-subfolders?path=${encodeURIComponent(path)}`);
            if (requestId !== folderPickerRequestSeq) return;
            const data = await response.json();
            if (requestId !== folderPickerRequestSeq) return;
            loadingEl.style.display = "none";

            if (data.error) {
                if (allowRootFallback) {
                    const fallbackRoot = folderPickerIsMultiRoot
                        ? ((findLongestMatchingRoot(path, folderPickerAllowedRoots) || folderPickerAllowedRoots[0] || {}).path || "")
                        : normalizePickerPath(folderPickerRootLimit);
                    if (fallbackRoot && fallbackRoot !== path) {
                        return loadFolderPickerDir(fallbackRoot, false);
                    }
                }
                errorEl.textContent = data.error;
                errorEl.classList.remove("hidden");
                return;
            }

            const subfolders = data.subfolders || [];
            if (subfolders.length === 0) {
                const li = document.createElement("li");
                li.className = "mw-folder-picker-empty";
                li.textContent = "Keine Unterordner vorhanden.";
                listEl.appendChild(li);
            } else {
                subfolders.forEach(sub => {
                    const li = document.createElement("li");
                    li.className = "mw-folder-picker-item";
                    const iconSpan = document.createElement("span");
                    iconSpan.className = "mw-folder-picker-item-icon";
                    iconSpan.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/></svg>';
                    const nameSpan = document.createElement("span");
                    nameSpan.className = "folder-name";
                    nameSpan.textContent = sub;
                    li.appendChild(iconSpan);
                    li.appendChild(nameSpan);
                    li.addEventListener("click", () => {
                        let newPath = path;
                        if (!newPath.endsWith("/")) newPath += "/";
                        newPath += sub;
                        loadFolderPickerDir(newPath, false);
                    });
                    listEl.appendChild(li);
                });
            }
        } catch (e) {
            if (requestId !== folderPickerRequestSeq) return;
            loadingEl.style.display = "none";
            errorEl.textContent = "Netzwerkfehler beim Laden: " + e.message;
            errorEl.classList.remove("hidden");
        }
    }

    const upBtn = document.getElementById("folder-picker-up-btn");
    if (upBtn) {
        upBtn.onclick = (e) => {
            e.preventDefault();
            if (!canNavigateUpInPicker(folderPickerCurrentPath)) {
                return;
            }
            loadFolderPickerDir(getParentPickerPath(folderPickerCurrentPath), false);
        };
    }

    const manualGoBtn = document.getElementById("folder-picker-manual-go-btn");
    const manualInput = document.getElementById("folder-picker-manual-input");
    const openManualPickerPath = () => {
        const raw = String(manualInput?.value || "").trim();
        const errorEl = document.getElementById("folder-picker-error");
        if (!raw || !raw.startsWith("/")) {
            if (errorEl) {
                errorEl.textContent = "Bitte einen gültigen absoluten Pfad (beginnend mit /) eingeben.";
                errorEl.classList.remove("hidden");
            }
            return;
        }
        loadFolderPickerDir(raw, false);
    };
    if (manualGoBtn) {
        manualGoBtn.onclick = (e) => {
            e.preventDefault();
            openManualPickerPath();
        };
    }
    if (manualInput) {
        manualInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                openManualPickerPath();
            }
        });
    }

    const selectBtn = document.getElementById("folder-picker-select-btn");
    if (selectBtn) {
        selectBtn.onclick = (e) => {
            e.preventDefault();
            if (folderPickerCallback) {
                folderPickerCallback(folderPickerCurrentPath);
            }
            window.closeFolderPicker();
        };
    }

    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        const modalEl = document.getElementById("modal-folder-picker");
        if (modalEl && modalEl.classList.contains("active")) {
            e.preventDefault();
            window.closeFolderPicker();
        }
    });

    function renderImportPreviewModal(previewData) {
        const listContainer = document.getElementById("import-preview-list");
        listContainer.innerHTML = "";

        if (!previewData || previewData.length === 0) {
            listContainer.innerHTML = "<p class='text-muted'>Keine Dateien zum Importieren gefunden.</p>";
            return;
        }

        // --- Bulk Action Toolbar ---
        let allExtensions = new Set();
        previewData.forEach(g => g.files.forEach(f => {
            let parts = f.filename.split('.');
            if (parts.length > 1) {
                allExtensions.add("." + parts[parts.length-1].toLowerCase());
            } else {
                allExtensions.add("Ohne Endung");
            }
        }));

        const bulkDiv = document.createElement("div");
        bulkDiv.className = "flex justify-between items-center mb-4 p-3 rounded";
        bulkDiv.style.background = "var(--bg-main)";
        bulkDiv.style.border = "1px solid var(--border-color)";
        bulkDiv.innerHTML = `
            <div class="flex items-center gap-3">
                <span class="font-bold text-sm">Filter:</span>
                <select id="filter-ext" class="input input-sm" style="width:140px;" onchange="applyVisualFilter()">
                    <option value="all">Alle anzeigen</option>
                    ${Array.from(allExtensions).sort().map(ext => `<option value="${ext}">${ext}</option>`).join("")}
                </select>
            </div>
            <div class="flex items-center gap-3 border-l border-gray-600 pl-4">
                <span class="text-sm">Sichtbare setzen auf:</span>
                <select id="bulk-action" class="input input-sm" style="width:130px;">
                    <option value="import">Importieren</option>
                    <option value="ignore">Ignorieren</option>
                    <option value="delete">In Quarantäne</option>
                </select>
                <button class="btn btn-sm btn-secondary" onclick="applyBulkImportAction()">Anwenden</button>
            </div>
        `;
        listContainer.appendChild(bulkDiv);

        window.applyVisualFilter = function() {
            const ext = document.getElementById("filter-ext").value;
            // Iterate over all groups and their rows
            document.querySelectorAll(".import-group").forEach(groupDiv => {
                let visibleCount = 0;
                groupDiv.querySelectorAll(".file-row").forEach(row => {
                    if (ext === "all" || row.getAttribute("data-ext") === ext) {
                        row.style.display = "flex";
                        visibleCount++;
                    } else {
                        row.style.display = "none";
                    }
                });
                // Hide entire group if no files are visible
                groupDiv.style.display = visibleCount > 0 ? "block" : "none";
            });
        };

        window.applyBulkImportAction = function() {
            const act = document.getElementById("bulk-action").value;
            document.querySelectorAll("#import-preview-list .file-row").forEach(row => {
                if (row.style.display !== "none") {
                    const sel = row.querySelector(".action-select");
                    if (sel) sel.value = act;
                }
            });
        };
        // --- End Bulk Action Toolbar ---

        previewData.forEach((group) => {
            // Sort files by extension, then name
            group.files.sort((a, b) => {
                const extA = a.filename.split('.').pop().toLowerCase();
                const extB = b.filename.split('.').pop().toLowerCase();
                if (extA !== extB) return extA.localeCompare(extB);
                return a.filename.localeCompare(b.filename);
            });

            const groupDiv = document.createElement("div");
            groupDiv.className = "mb-4 border border-gray-700 rounded p-3 inline-style-119 import-group";
            groupDiv.style.background = "var(--bg-card)";

            // Assume all files in group come from roughly same dir
            const firstPath = group.files.length > 0 ? group.files[0].path : "";
            const dirPath = firstPath ? firstPath.substring(0, firstPath.lastIndexOf('/')) : "";

            const header = document.createElement("div");
            header.className = "flex justify-between items-center mb-2 pb-2 border-b border-gray-700";
            header.innerHTML = `
                <div>
                    <strong style="color: var(--accent);">${group.project_name}</strong>
                    <span class="text-muted text-sm ml-2">Ordner: ${group.safe_folder_name}</span>
                </div>
                <button class="btn btn-xs btn-secondary" onclick="openFolderInFinder('${dirPath.replace(/'/g, "\\'")}')" title="Im Finder öffnen"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="display:inline-block; vertical-align:middle; margin-right: 4px; height: 12px; width: 12px;"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/></svg>Finder</button>
            `;
            groupDiv.appendChild(header);

            group.files.forEach((file) => {
                const fileRow = document.createElement("div");
                fileRow.className = "flex justify-between items-center py-1 text-sm file-row";
                fileRow.style.borderBottom = "1px solid var(--border-color)";

                let parts = file.filename.split('.');
                let fExt = parts.length > 1 ? "." + parts[parts.length-1].toLowerCase() : "Ohne Endung";
                fileRow.setAttribute("data-ext", fExt);

                const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
                const defaultAction = "import";

                fileRow.innerHTML = `
                    <div style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 10px;" title="${file.path}">
                        ${file.filename} <span class="text-muted" style="font-size: 0.8em;">(${sizeMb} MB)</span>
                    </div>
                    <select class="input input-sm action-select" data-group="${group.safe_folder_name}" data-path="${file.path}" data-filename="${file.filename}" style="width: 130px;">
                        <option value="import" ${defaultAction === 'import' ? 'selected' : ''}>Importieren</option>
                        <option value="ignore">Ignorieren</option>
                        <option value="delete">In Quarantäne</option>
                    </select>
                `;
                groupDiv.appendChild(fileRow);
            });

            listContainer.appendChild(groupDiv);
        });
    }

    window.confirmImportPreview = async function() {
        const selects = document.querySelectorAll("#import-preview-list .action-select");
        const importItems = {};
        const deleteItems = [];

        selects.forEach(select => {
            const action = select.value;
            const group = select.getAttribute("data-group");
            const path = select.getAttribute("data-path");

            if (action === "import") {
                if (!importItems[group]) importItems[group] = [];
                importItems[group].push(path);
            } else if (action === "delete") {
                deleteItems.push(path);
            }
        });

        closeImportPreview();
        appendConsoleLog("[System]: Führe Import aus...");

        try {
            const response = await fetch("/api/streamfab-import", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ import_items: importItems, delete_items: deleteItems })
            });
            const data = await response.json();
            if (data.status === "ok") {
                appendConsoleLog(`${data.moved_count} Datei(en) in die Inbox importiert.`);
                loadStatus();
                if (currentProject === "") {
                    scanProject("");
                }
            } else {
                appendConsoleLog(`❌ Fehler beim StreamFab Import.`);
            }
        } catch (e) {
            appendConsoleLog(`❌ Fehler beim StreamFab Import: ${e}`);
        }
    };

    // Browse Tools Path
    const btnBrowseTools = document.getElementById("btn-browse-tools-path");
    if (btnBrowseTools) {
        btnBrowseTools.addEventListener("click", async () => {
            const openLocalEnabled = isOpenLocalFolderEnabled();
            const inputEl = document.getElementById("tools-target-path");
            if (!inputEl) return;

            if (!openLocalEnabled) {
                const nasRoot = getPrimaryNasRoot(currentSettings, false) || "/media";
                window.openFolderPicker(inputEl.value.trim() || nasRoot, "", null, "Ordner auswählen", (selectedPath) => {
                    inputEl.value = selectedPath;
                }, { multiRoot: true, preferredRootPath: nasRoot });
            } else {
                try {
                    const response = await fetch("/api/browse-folder");
                    const data = await response.json();
                    if (data.status === "ok" && data.path) {
                        inputEl.value = data.path;
                    }
                } catch (e) {
                    console.error("Browse folder error:", e);
                }
            }
        });
    }

    // Workflow routing relies entirely on the big cards now.

    // Series searches & loads
    document.getElementById("btn-search-series").addEventListener("click", searchSeries);
    document.getElementById("series-search-query").addEventListener("keypress", (e) => {
        if (e.key === "Enter") searchSeries();
    });
    document.getElementById("btn-fetch-episodes").addEventListener("click", fetchEpisodes);
    document.getElementById("btn-execute-series-process").addEventListener("click", executeSeriesWorkflow);

    // Manual Movie setup
    const btnManualMovie = document.getElementById("btn-manual-movie");
    const manualMovieContainer = document.getElementById("manual-movie-container");
    if (btnManualMovie && manualMovieContainer) {
        btnManualMovie.addEventListener("click", () => {
            isManualMovieMode = !isManualMovieMode;
            if (isManualMovieMode) {
                btnManualMovie.classList.add("active");
                btnManualMovie.textContent = "Suche nutzen";
                manualMovieContainer.classList.remove("hidden");
                const movieResults = document.getElementById("movie-search-results");
                if (movieResults) movieResults.innerHTML = "";
                const selectedMoviePanel = document.getElementById("selected-movie-panel");
                if (selectedMoviePanel) selectedMoviePanel.classList.add("hidden");

                updateSelectedMovieFromInputs();
            } else {
                btnManualMovie.classList.remove("active");
                btnManualMovie.textContent = "Manuell eintragen";
                manualMovieContainer.classList.add("hidden");
                selectedMovie = null;
            }
        });
    }

    const updateSelectedMovieFromInputs = () => {
        if (isManualMovieMode) {
            const titleVal = document.getElementById("manual-movie-title").value.trim() || currentProject || "Manueller Film";
            const yearVal = document.getElementById("manual-movie-year").value.trim() || "";
            const plotVal = document.getElementById("manual-movie-plot").value.trim() || "";

            const movieMetaObj = {
                title: titleVal,
                year: yearVal,
                plot: plotVal
            };

            selectedMovie = {
                id: JSON.stringify(movieMetaObj),
                name: titleVal,
                provider: "manual"
            };
        }
    };
    document.getElementById("manual-movie-title")?.addEventListener("input", updateSelectedMovieFromInputs);
    document.getElementById("manual-movie-year")?.addEventListener("input", updateSelectedMovieFromInputs);
    document.getElementById("manual-movie-plot")?.addEventListener("input", updateSelectedMovieFromInputs);

    // Manual Series setup
    const btnManualSeries = document.getElementById("btn-manual-series");
    const manualSeriesContainer = document.getElementById("manual-series-container");
    if (btnManualSeries && manualSeriesContainer) {
        btnManualSeries.addEventListener("click", () => {
            isManualSeriesMode = !isManualSeriesMode;
            if (isManualSeriesMode) {
                currentShowProfileAutoH265 = null;
                btnManualSeries.classList.add("active");
                btnManualSeries.textContent = "Suche nutzen";
                manualSeriesContainer.classList.remove("hidden");
                const seriesResults = document.getElementById("series-search-results");
                if (seriesResults) seriesResults.innerHTML = "";
                const selectedShowPanel = document.getElementById("selected-show-panel");
                if (selectedShowPanel) selectedShowPanel.classList.add("hidden");

                updateSelectedShowFromInputs();
                renderMatchingMatrix();
                const seriesExec = document.getElementById("series-execution-panel");
                if (seriesExec) seriesExec.classList.remove("hidden");
            } else {
                btnManualSeries.classList.remove("active");
                btnManualSeries.textContent = "Manuell eintragen";
                manualSeriesContainer.classList.add("hidden");
                selectedShow = null;
                const matchContainer = document.getElementById("matching-panel-container");
                if (matchContainer) matchContainer.innerHTML = "";
                const seriesExec = document.getElementById("series-execution-panel");
                if (seriesExec) seriesExec.classList.add("hidden");
            }
        });
    }

    const updateSelectedShowFromInputs = () => {
        if (isManualSeriesMode) {
            const mTitleEl = document.getElementById("manual-series-title");
            let titleVal = (mTitleEl && mTitleEl.value) ? mTitleEl.value.trim() : "";
            if (!titleVal) {
                if (typeof activeSeriesGroupFiles !== "undefined" && activeSeriesGroupFiles && activeSeriesGroupFiles.length > 0) {
                    const grpName = (typeof activeSeriesGroupName !== "undefined" && activeSeriesGroupName) ? activeSeriesGroupName.trim() : "";
                    titleVal = (grpName ? grpName.replace(/\s*\(Gruppe\)$/, "").trim() : "") || "Serie";
                } else {
                    titleVal = currentProject || "Manuelle Serie";
                }
            }
            const plotVal = document.getElementById("manual-series-plot")?.value?.trim() || "";

            const showMetaObj = {
                title: titleVal,
                plot: plotVal
            };

            selectedShow = {
                id: JSON.stringify(showMetaObj),
                name: titleVal,
                plot: plotVal,
                provider: "manual"
            };
        }
    };
    document.getElementById("manual-series-title")?.addEventListener("input", updateSelectedShowFromInputs);
    document.getElementById("manual-series-plot")?.addEventListener("input", updateSelectedShowFromInputs);

    const allSeasonsCb = document.getElementById("series-all-seasons");
    if (allSeasonsCb) {
        allSeasonsCb.addEventListener("change", (e) => {
            const seasonInput = document.getElementById("series-season-num");
            if (seasonInput) {
                if (e.target.checked) {
                    seasonInput.disabled = true;
                    seasonInput.style.opacity = "0.5";
                } else {
                    seasonInput.disabled = false;
                    seasonInput.style.opacity = "1";
                }
            }
            fetchEpisodes();
        });
    }

    // Movie searches & loads
    document.getElementById("btn-search-movie").addEventListener("click", searchMovie);
    document.getElementById("movie-search-query").addEventListener("keypress", (e) => {
        if (e.key === "Enter") searchMovie();
    });
    document.getElementById("btn-execute-movie-process").addEventListener("click", executeMovieWorkflow);

    // Tools Tab
    document.getElementById("tool-btn-pull-files")?.addEventListener("click", () => {
        openToolRunnerModal("tool_pull_files", "Dateien hochziehen", "Löst alle Unterordner im gewählten Verzeichnis auf und zieht alle Mediendateien hoch.");
    });
    document.getElementById("tool-btn-clean")?.addEventListener("click", () => {
        openToolRunnerModal("tool_clean", "Ordner bereinigen", "Entfernt leere Ordner und unerwünschte Junk-Dateien (z.B. txt, url, exe, ds_store, nfo, jpg, png).");
    });
    document.getElementById("tool-btn-paths-clean")?.addEventListener("click", () => openPathsCleanModal(true, true));

    // Dialog-Steuerung für Medienpfade bereinigen (ROADMAP #107)
    document.getElementById("btn-paths-clean-close")?.addEventListener("click", closePathsCleanModal);
    document.getElementById("btn-paths-clean-cancel")?.addEventListener("click", closePathsCleanModal);
    document.getElementById("btn-paths-clean-rescan")?.addEventListener("click", () => runPathsCleanScan());
    document.getElementById("btn-paths-clean-execute")?.addEventListener("click", () => executePathsClean({ confirmedUnverified: false }));
    document.getElementById("btn-paths-clean-confirm-unverified")?.addEventListener("click", () => executePathsClean({ confirmedUnverified: true }));
    document.getElementById("btn-paths-clean-cancel-unverified")?.addEventListener("click", () => {
        pathsCleanState.awaitingUnverifiedConfirm = false;
        updatePathsCleanSelectionUI();
    });

    // Quell-Tabs
    document.getElementById("paths-clean-tab-all")?.addEventListener("click", () => setPathsCleanTab("all"));
    document.getElementById("paths-clean-tab-outbox")?.addEventListener("click", () => setPathsCleanTab("output"));
    document.getElementById("paths-clean-tab-inbox")?.addEventListener("click", () => setPathsCleanTab("inbox"));

    // Schnellauswahl
    document.getElementById("btn-paths-clean-select-synced")?.addEventListener("click", () => selectPathsCleanPreset("synced"));
    document.getElementById("btn-paths-clean-select-junk")?.addEventListener("click", () => selectPathsCleanPreset("junk"));
    document.getElementById("btn-paths-clean-select-none")?.addEventListener("click", () => selectPathsCleanPreset("none"));

    document.getElementById("paths-clean-dialog")?.addEventListener("click", (e) => {
        if (e && e.target === e.currentTarget) {
            closePathsCleanModal();
        }
    });

    document.getElementById("tool-btn-convert")?.addEventListener("click", () => {
        openToolRunnerModal("tool_batch_convert", "H.265 Batch-Konvertierung", "Videos im gewählten Verzeichnis in das platzsparende H.265 (HEVC) Format konvertieren.", true);
    });

    document.getElementById("tool-btn-nfo-agent")?.addEventListener("click", () => {
        const path = prompt("Bitte gib das zu scannende Verzeichnis für den NFO Agenten ein:");
        if (path && path.trim()) {
            openNfoAgentModal(path.trim());
        }
    });
    document.getElementById("tool-btn-nfo-batch")?.addEventListener("click", () => {
        const fskEl = document.getElementById("tool-fsk-value");
        const fsk = fskEl ? fskEl.value : "6";
        runToolGeneric("tool_nfo_batch_fsk", `Passe FSK auf ${fsk} an...`, { fsk: parseInt(fsk, 10) });
    });
    document.getElementById("tool-btn-manual-sync")?.addEventListener("click", () => {
        openToolRunnerModal("tool_manual_sync", "Speicherziel-Syncing", "Kopiert den gewählten Ordner auf das NAS-Speicherziel und optional in die pCloud.");
    });

    document.getElementById("tool-btn-pcloud-sync")?.addEventListener("click", () => {
        openToolRunnerModal("tool_pcloud_sync", "Reiner pCloud Sync", "Kopiert den gewählten Ordner in den Cloud-Ordner der pCloud.");
    });

    document.getElementById("tool-btn-profiles")?.addEventListener("click", openProfilesModal);
    document.getElementById("close-modal-profiles")?.addEventListener("click", () => {
        document.getElementById("modal-profiles").classList.remove("active");
    });

    // Modal-Tool-Runner Events
    document.getElementById("btn-browse-tool-modal-path")?.addEventListener("click", async () => {
        const openLocalEnabled = isOpenLocalFolderEnabled();
        const inputEl = document.getElementById("tool-modal-target-path");
        if (!inputEl) return;

        if (!openLocalEnabled) {
            const rawVal = inputEl.value.trim();
            let startVal = rawVal;
            if (rawVal && !rawVal.startsWith("/")) {
                const normInbox = normalizePickerPath(currentSettings?.inbox_dir || "");
                startVal = isSingleFileInboxProject(rawVal)
                    ? normInbox
                    : (normInbox ? normInbox + "/" + rawVal : "");
            }
            const nasRoot = getPrimaryNasRoot(currentSettings, false);
            const isSyncTool = (window.currentActiveTool === "tool_manual_sync" || window.currentActiveTool === "tool_pcloud_sync");
            const preferredRootPath = isSyncTool
                ? (normalizePickerPath(currentSettings?.outbox_dir) || nasRoot || normalizePickerPath(currentSettings?.inbox_dir))
                : (normalizePickerPath(currentSettings?.inbox_dir) || nasRoot || normalizePickerPath(currentSettings?.outbox_dir));

            window.openFolderPicker(startVal, "", null, "Ordner auswählen", (selectedPath) => {
                inputEl.value = selectedPath;
            }, { multiRoot: true, preferredRootPath });
        } else {
            try {
                let qs = "";
                if (inputEl.value) {
                    qs = "?default_path=" + encodeURIComponent(inputEl.value);
                }
                const response = await fetch("/api/browse-folder" + qs);
                const data = await response.json();
                if (data.status === "ok" && data.path) {
                    inputEl.value = data.path;
                }
            } catch (e) {
                console.error("Fehler beim Browsen im Modal:", e);
            }
        }
    });

    document.getElementById("btn-tool-modal-shortcut-inbox")?.addEventListener("click", () => {
        if (currentSettings && currentSettings.inbox_dir) {
            document.getElementById("tool-modal-target-path").value = currentSettings.inbox_dir;
        }
    });

    document.getElementById("btn-tool-modal-shortcut-outbox")?.addEventListener("click", () => {
        if (currentSettings && currentSettings.outbox_dir) {
            document.getElementById("tool-modal-target-path").value = currentSettings.outbox_dir;
        }
    });

    const closeToolRunnerModal = () => {
        document.getElementById("modal-tool-runner").classList.remove("active");
    };
    document.getElementById("btn-tool-modal-cancel")?.addEventListener("click", closeToolRunnerModal);
    document.getElementById("close-modal-tool-runner")?.addEventListener("click", closeToolRunnerModal);

    document.getElementById("btn-tool-modal-execute")?.addEventListener("click", async () => {
        const path = document.getElementById("tool-modal-target-path").value.trim();
        if (!path) {
            alert("Bitte wähle zuerst einen Zielordner-Pfad aus!");
            return;
        }
        const normTarget = normalizePickerPath(path);
        const normInbox = normalizePickerPath(currentSettings?.inbox_dir);
        const candidateKeys = new Set([path]);
        if (normTarget) candidateKeys.add(normTarget);
        if (normInbox) {
            if (!path.startsWith("/")) {
                candidateKeys.add(normInbox + "/" + path);
            } else if (normTarget.startsWith(normInbox + "/")) {
                const rel = normTarget.slice(normInbox.length + 1);
                if (rel && !rel.includes("/")) {
                    candidateKeys.add(rel);
                }
            }
        }
        if (activeProjectsProcessing && Array.from(candidateKeys).some(k => activeProjectsProcessing.has(k))) {
            alert("Dieses Projekt wird bereits verarbeitet oder befindet sich in der Warteschlange!");
            return;
        }

        const toolType = window.currentActiveTool;
        if (normTarget === "/" || /(^|\/)\.\.?(\/|$)/.test(normTarget) || /(^|\/)\.\.?(\/|$)/.test(path)) {
            alert("Sicherheits-Stopp: Das System-Wurzelverzeichnis '/' sowie relative Punkt-Pfade ('.' / '..') dürfen nicht als Zielordner verwendet werden.");
            return;
        }
        const configuredRootSet = new Set(getConfiguredPickerRoots(currentSettings, true).map(r => r.path));
        [currentSettings?.inbox_dir, currentSettings?.outbox_dir, currentSettings?.nas_root].forEach(p => {
            const np = normalizePickerPath(p);
            if (np.startsWith("/") && np !== "/") configuredRootSet.add(np);
        });
        if (configuredRootSet.has(normTarget)) {
            if (toolType === "tool_manual_sync" || toolType === "tool_pcloud_sync") {
                alert(`Sicherheits-Stopp: Du hast das Hauptverzeichnis "${normTarget}" ausgewählt.\n\nBitte wähle über "Durchsuchen..." einen konkreten Film- oder Serien-Unterordner aus, statt das gesamte Wurzelverzeichnis zu synchronisieren.`);
                return;
            }
            const confirmRoot = confirm(`WARNUNG: Du hast einen Hauptordner (${normTarget}) ausgewählt!\n\nDas Werkzeug wird auf ALLE Unterordner und Dateien darin angewendet.\n\nBist du dir ganz sicher, dass du keinen spezifischen Unterordner auswählen wolltest?`);
            if (!confirmRoot) return;
        }

        closeToolRunnerModal();

        if (toolType === "tool_pull_files") {
            expandConsole();
            appendConsoleLog("[System]: Verschiebe Dateien aus Unterordnern nach oben...");
            try {
                const res = await fetch("/api/process", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ media_type: "tool_pull_files", project_name: path })
                });
                if (res.ok) connectLogStream();
                else appendConsoleLog(`[System]: ❌ Serverfehler bei der Ausführung.`);
            } catch(e) {
                appendConsoleLog(`[System]: ❌ Fehler: ${e.message}`);
            }
        } else if (toolType === "tool_batch_convert") {
            const slider = document.getElementById("tool-modal-quality-slider");
            const quality = slider ? parseInt(slider.value, 10) : 60;
            expandConsole();
            appendConsoleLog("[System]: Starte Batch-H.265-Konvertierung...");
            try {
                const res = await fetch("/api/process", {
                     method: "POST",
                     headers: { "Content-Type": "application/json" },
                     body: JSON.stringify({ media_type: "tool_batch_convert", project_name: path, quality: quality })
                });
                if (res.ok) connectLogStream();
                else appendConsoleLog(`[System]: ❌ Serverfehler bei der Ausführung.`);
            } catch(e) {
                appendConsoleLog(`[System]: ❌ Fehler: ${e.message}`);
            }
        } else if (toolType === "tool_clean") {
            runToolClean(path);
        } else if (toolType === "tool_manual_sync") {
            const catId = document.getElementById("tool-modal-sync-category")?.value;
            const category = currentSettings.sync_categories?.find(c => String(c.id) === String(catId));
            if(!category) {
                alert("Bitte wähle eine gültige Kategorie."); return;
            }

            const copyToTargets = {};
            if (currentSettings.storage_targets) {
                currentSettings.storage_targets.forEach(t => {
                    const cb = document.getElementById(`tool-sync-target-${t.id}`);
                    if (cb) {
                        copyToTargets[`copy_to_${t.id}`] = cb.checked;
                    }
                });
            }

            expandConsole();
            appendConsoleLog("[System]: Starte NAS Sync...");
            try {
                const res = await fetch("/api/process", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        media_type: "tool_manual_sync",
                        project_name: path,
                        category_id: catId,
                        ...copyToTargets
                    })
                });
                if (res.ok) connectLogStream();
            } catch(e) {
                appendConsoleLog(`[System]: ❌ Fehler: ${e.message}`);
            }
        } else if (toolType === "tool_pcloud_sync") {
            if(!currentSettings.sync_categories || currentSettings.sync_categories.length === 0) {
                alert("Bitte lege zuerst Sync-Kategorien in den Einstellungen an."); return;
            }
            const promptText = "In welchen Cloud-Ordner soll kopiert werden?\n\n" +
                               currentSettings.sync_categories.map(c => `${c.id} = ${c.name}`).join("\n") +
                               "\n\nZiel wählen:";
            const dest = prompt(promptText, currentSettings.sync_categories[0].id);

            const category = currentSettings.sync_categories.find(c => String(c.id) === String(dest));
            if(!category) return;

            expandConsole();
            appendConsoleLog("[System]: Starte reinen pCloud Sync...");
            try {
                const res = await fetch("/api/process", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        media_type: "tool_pcloud_sync",
                        project_name: path,
                        destination: category.nas_sub
                    })
                });
                if (res.ok) connectLogStream();
            } catch(e) {
                appendConsoleLog(`[System]: ❌ Fehler: ${e.message}`);
            }
        }
    });

    setupDestinationToggles();

    // Re-trigger auto-matching if destination is changed
    document.getElementById("series-nas-destination")?.addEventListener("change", () => {
        if (window.isProgrammaticCategoryChange) return;
        const showName = selectedShow ? selectedShow.name : (currentProject ? currentProject.replace(/\([0-9]{4}\)/g, "").replace(/_/g, " ").trim() : "");
        if (showName) {
            autoMatchNasFolder("series-nas-folder-override", "series-nas-destination", showName);
        }
    });

    // Conversion Intelligence Event Listeners
    const seriesIsAnime = document.getElementById("series-is-anime");
    if (seriesIsAnime) {
        seriesIsAnime.addEventListener("change", triggerQualityHintUpdates);
    }
    const movieNasDest = document.getElementById("movie-nas-destination");
    if (movieNasDest) {
        movieNasDest.addEventListener("change", triggerQualityHintUpdates);
    }
    const seriesNasDest = document.getElementById("series-nas-destination");
    if (seriesNasDest) {
        seriesNasDest.addEventListener("change", triggerQualityHintUpdates);
    }
}

// ==========================================================================
// SETTINGS DASHBOARD LOGIC
// ==========================================================================
let currentSettings = { import_sources: [] };
let savedSettingsSnapshot = null;
let conversionRecommendations = null;

const SETTINGS_TAB_ALIASES = {
    "tab-paths": "tab-paths",
    "settings-tab-paths": "tab-paths",
    "tab-sync": "tab-sync",
    "settings-tab-sync": "tab-sync",
    "tab-notifications": "tab-sync",
    "settings-tab-notifications": "tab-sync",
    "tab-appearance": "tab-appearance",
    "settings-tab-appearance": "tab-appearance",
    "tab-security": "tab-security",
    "settings-tab-security": "tab-security",
    "tab-docker-hardware": "tab-security",
    "settings-tab-docker-hardware": "tab-security"
};

const SETTINGS_TAB_DESCRIPTIONS = {
    "tab-paths": "Lege fest, wo das Medienwerkzeug arbeitet, wo Filme und Serien gespeichert werden und welche Ordner importiert werden.",
    "tab-sync": "Verbinde Film- und Serien-Datenbanken, deinen Medienserver sowie Benachrichtigungen.",
    "tab-appearance": "Passe Farbthema, Video-Umwandlung und den Speicherplatz-Wächter für deine Arbeitsordner an.",
    "tab-security": "Verwalte Passwortschutz, Papierkorb, Updates, Neustart und System-Diagnose."
};

const SETTINGS_BACKEND_FIELD_MAP = {
    inbox_dir: "settings-inbox-dir",
    outbox_dir: "settings-outbox-dir",
    tmdb_api_key: "settings-tmdb-key",
    tvdb_api_key: "settings-tvdb-key",
    emby_api_key: "settings-emby-api-key",
    emby_url: "settings-emby-url",
    emby_enabled: "settings-emby-enabled",
    emby_allow_self_signed: "settings-emby-allow-self-signed",
    emby_auto_sync: "settings-emby-auto-sync",
    emby_local_path_prefix: "settings-emby-local-prefix",
    emby_remote_path_prefix: "settings-emby-remote-prefix",
    telegram_token: "settings-telegram-token",
    telegram_chat_id: "settings-telegram-chat-id",
    whatsapp_apikey: "settings-whatsapp-apikey",
    whatsapp_phone: "settings-whatsapp-phone",
    media_server: "settings-media-server",
    storage_targets: "settings-storage-targets-container",
    import_sources: "settings-import-sources-container",
    local_download_folders: "settings-local-folders-container",
    sync_categories: "settings-sync-categories-container",
    app_theme: "settings-app-theme",
    trash_retention_days: "settings-trash-retention-days"
};

function cloneSettingsData(data) {
    if (!data || typeof data !== "object") return {};
    try {
        if (typeof structuredClone === "function") return structuredClone(data);
    } catch (_) {
        // Fallback to JSON round-trip below
    }
    return JSON.parse(JSON.stringify(data));
}

function resolveSettingsTabId(tabOrLegacyId) {
    const raw = String(tabOrLegacyId || "").trim();
    return SETTINGS_TAB_ALIASES[raw] || "tab-paths";
}

function activateSettingsTab(tabOrLegacyId) {
    const targetTabId = resolveSettingsTabId(tabOrLegacyId);
    const buttons = document.querySelectorAll(".settings-tab-btn");
    buttons.forEach(btn => {
        const isActive = btn.getAttribute("data-settings-tab") === targetTabId;
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-selected", isActive ? "true" : "false");
        btn.setAttribute?.("tabindex", isActive ? "0" : "-1");
    });

    document.querySelectorAll(".settings-tab-panel").forEach(panel => {
        const isTarget = panel.id === `settings-${targetTabId}`;
        if (isTarget) {
            panel.classList?.remove?.("hidden");
            panel.removeAttribute?.("hidden");
        } else {
            panel.classList?.add?.("hidden");
            panel.setAttribute?.("hidden", "until-found");
        }
    });

    const descEl = document.getElementById("settings-tab-desc");
    if (descEl && SETTINGS_TAB_DESCRIPTIONS[targetTabId]) {
        descEl.textContent = SETTINGS_TAB_DESCRIPTIONS[targetTabId];
    }
    return targetTabId;
}

function findSettingsTabForElement(el) {
    let cur = el;
    while (cur) {
        if (cur.classList?.contains?.("settings-tab-panel") && cur.id?.startsWith?.("settings-")) {
            return resolveSettingsTabId(cur.id);
        }
        cur = cur.parentNode;
    }
    return null;
}

function revealAncestorDetails(el) {
    let cur = el?.parentNode;
    while (cur) {
        if (cur.tagName && cur.tagName.toLowerCase() === "details") {
            cur.open = true;
            cur.setAttribute?.("open", "");
        }
        cur = cur.parentNode;
    }
}

function openSettingsSection(sectionOrTabId) {
    const navSettings = document.getElementById("nav-settings-dashboard");
    if (navSettings && typeof navSettings.click === "function") {
        navSettings.click();
    }
    const rawId = String(sectionOrTabId || "").replace(/^#/, "").trim();
    if (!rawId) {
        return activateSettingsTab("tab-paths");
    }
    if (SETTINGS_TAB_ALIASES[rawId]) {
        return activateSettingsTab(rawId);
    }
    const targetEl = document.getElementById(rawId);
    const resolvedTab = findSettingsTabForElement(targetEl) || (
        rawId === "settings-media-server" || rawId.startsWith("settings-emby-") || rawId.includes("tmdb") || rawId.includes("tvdb")
            ? "tab-sync"
            : "tab-paths"
    );
    activateSettingsTab(resolvedTab);
    if (targetEl) {
        revealAncestorDetails(targetEl);
        if (typeof targetEl.scrollIntoView === "function") {
            targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
    }
    return resolvedTab;
}

function focusSettingsField(fieldOrId) {
    const raw = String(fieldOrId || "").trim();
    if (!raw) return null;
    const baseKey = raw.replace(/\[[^\]]*\].*$/, "").split(".")[0];
    const domId = document.getElementById(raw)
        ? raw
        : (SETTINGS_BACKEND_FIELD_MAP[raw] || SETTINGS_BACKEND_FIELD_MAP[baseKey] || raw);
    const el = document.getElementById(domId);
    if (!el) return null;
    const tabId = findSettingsTabForElement(el);
    if (tabId) {
        activateSettingsTab(tabId);
    }
    revealAncestorDetails(el);
    if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const focusTarget = (typeof el.focus === "function" && ["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(el.tagName))
        ? el
        : el.querySelector?.("input, select, textarea, button") || el;
    if (focusTarget && typeof focusTarget.focus === "function") {
        focusTarget.focus();
    }
    return focusTarget;
}

function setSettingsDirty(isDirty) {
    const saveBar = document.getElementById("settings-save-bar");
    const statusText = document.getElementById("settings-save-bar-text");
    const dirty = Boolean(isDirty);
    if (saveBar) {
        saveBar.classList?.toggle?.("is-dirty", dirty);
    }
    if (statusText) {
        statusText.textContent = dirty
            ? "Ungespeicherte Änderungen vorhanden."
            : "Alle Änderungen sind gespeichert.";
    }
    if (dirty) {
        const feedbackEl = document.getElementById("settings-save-feedback");
        if (feedbackEl && feedbackEl.classList?.contains?.("is-success")) {
            feedbackEl.textContent = "";
            feedbackEl.classList.add("hidden");
            feedbackEl.classList.remove("is-success", "is-error", "is-info");
        }
    }
}

function showSettingsFeedback(message, type = "info") {
    const feedbackEl = document.getElementById("settings-save-feedback");
    if (!feedbackEl) return;
    feedbackEl.textContent = String(message || "");
    feedbackEl.classList?.remove?.("hidden", "is-success", "is-error", "is-info");
    if (type === "success") feedbackEl.classList?.add?.("is-success");
    else if (type === "error") feedbackEl.classList?.add?.("is-error");
    else feedbackEl.classList?.add?.("is-info");
}

function openSettingsConfirmDialog({
    title = "Bestätigung",
    message = "",
    confirmLabel = "Bestätigen",
    cancelLabel = "Abbrechen"
} = {}) {
    const dlg = document.getElementById("settings-confirm-dialog");
    if (!dlg || typeof dlg.showModal !== "function") {
        return Promise.resolve(false);
    }
    const titleEl = document.getElementById("settings-confirm-title");
    const msgEl = document.getElementById("settings-confirm-message");
    const okBtn = document.getElementById("btn-settings-confirm-ok");
    const cancelBtn = document.getElementById("btn-settings-confirm-cancel");
    const closeBtn = document.getElementById("btn-settings-confirm-close");
    if (titleEl) titleEl.textContent = title;
    if (msgEl) msgEl.textContent = message;
    if (okBtn) okBtn.textContent = confirmLabel;
    if (cancelBtn) cancelBtn.textContent = cancelLabel;

    return new Promise((resolve) => {
        let settled = false;
        const finish = (accepted) => {
            if (settled) return;
            settled = true;
            okBtn?.removeEventListener?.("click", onOk);
            cancelBtn?.removeEventListener?.("click", onCancel);
            closeBtn?.removeEventListener?.("click", onCancel);
            dlg.removeEventListener?.("close", onClose);
            if (dlg.open && typeof dlg.close === "function") {
                dlg.close(accepted ? "confirm" : "cancel");
            }
            resolve(accepted);
        };
        const onOk = () => finish(true);
        const onCancel = () => finish(false);
        const onClose = () => finish(false);

        okBtn?.addEventListener?.("click", onOk);
        cancelBtn?.addEventListener?.("click", onCancel);
        closeBtn?.addEventListener?.("click", onCancel);
        dlg.addEventListener?.("close", onClose);
        try {
            dlg.showModal();
        } catch (_) {
            finish(false);
        }
    });
}

function initSettingsTabNavigation() {
    const tabList = document.querySelector(".settings-tabs-nav");
    const tabButtons = Array.from(document.querySelectorAll(".settings-tab-btn"));
    tabButtons.forEach((btn, idx) => {
        btn.addEventListener("click", () => {
            const targetTabId = btn.getAttribute("data-settings-tab");
            activateSettingsTab(targetTabId);
        });
        btn.addEventListener("keydown", (e) => {
            if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
            e.preventDefault();
            let nextIdx = idx;
            if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabButtons.length;
            else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
            else if (e.key === "Home") nextIdx = 0;
            else if (e.key === "End") nextIdx = tabButtons.length - 1;
            const nextBtn = tabButtons[nextIdx];
            if (nextBtn) {
                activateSettingsTab(nextBtn.getAttribute("data-settings-tab"));
                nextBtn.focus?.();
            }
        });
    });

    if (tabList && tabButtons.length > 0) {
        const activeBtn = tabButtons.find(b => b.classList?.contains?.("active")) || tabButtons[0];
        if (activeBtn) {
            activateSettingsTab(activeBtn.getAttribute("data-settings-tab"));
        }
    }

    document.querySelectorAll(".settings-tab-panel").forEach(panel => {
        panel.addEventListener("beforematch", () => {
            if (panel.id && panel.id.startsWith("settings-")) {
                activateSettingsTab(panel.id);
            }
        });
    });
}

if (typeof window !== "undefined") {
    window.activateSettingsTab = activateSettingsTab;
    window.openSettingsSection = openSettingsSection;
    window.focusSettingsField = focusSettingsField;
    window.openSettingsConfirmDialog = openSettingsConfirmDialog;
}

async function checkAppUpdate() {
    const btn = document.getElementById("btn-check-app-update");
    const badge = document.getElementById("app-update-status-badge");
    const detailsArea = document.getElementById("app-update-details-area");
    const currentVal = document.getElementById("app-current-version-val");
    const latestVal = document.getElementById("app-latest-version-val");
    const instructionBox = document.getElementById("app-update-instruction-box");
    const commandVal = document.getElementById("app-update-command-val");

    if (!btn || !badge || !detailsArea || !currentVal || !latestVal || !instructionBox || !commandVal) return;

    btn.disabled = true;
    btn.innerHTML = `<span style="display: inline-block; animation: spin 1s linear infinite; margin-right: 6px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="height:12px; width:12px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></span> Prüfe...`;

    badge.style.display = "none";
    detailsArea.style.display = "none";
    instructionBox.style.display = "none";

    try {
        const response = await fetch('/api/update-status');
        if (response.ok) {
            const data = await response.json();

            currentVal.textContent = data.current_version || "N/A";
            latestVal.textContent = data.latest_version || "N/A";
            detailsArea.style.display = "block";

            if (data.update_check_available === false) {
                badge.textContent = "Updates nicht konfiguriert";
                badge.style.backgroundColor = "var(--text-muted)";
                badge.style.color = "#fff";
                badge.style.display = "inline-block";
            } else if (data.update_available) {
                badge.textContent = "Update verfügbar";
                badge.style.backgroundColor = "var(--warning)";
                badge.style.color = "#000";
                badge.style.display = "inline-block";

                if (data.recommended_command) {
                    commandVal.textContent = data.recommended_command;
                    instructionBox.style.display = "block";
                }
            } else if (data.error) {
                badge.textContent = "Fehler bei Prüfung";
                badge.style.backgroundColor = "var(--danger)";
                badge.style.color = "#fff";
                badge.style.display = "inline-block";
            } else {
                badge.textContent = "Aktuell";
                badge.style.backgroundColor = "var(--success)";
                badge.style.color = "#fff";
                badge.style.display = "inline-block";
            }
        } else {
            badge.textContent = "Fehler";
            badge.style.backgroundColor = "var(--danger)";
            badge.style.color = "#fff";
            badge.style.display = "inline-block";
        }
    } catch (e) {
        console.error("Error checking app update:", e);
        badge.textContent = "Verbindungsfehler";
        badge.style.backgroundColor = "var(--danger)";
        badge.style.color = "#fff";
        badge.style.display = "inline-block";
    } finally {
        btn.disabled = false;
        btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw" style="height:12px; width:12px; margin-right:6px;"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>Auf Aktualisierung prüfen`;
    }
}

async function checkDependencies(force = false) {
    const listContainer = document.getElementById("dependency-status-list");
    if (!listContainer) return;

    if (force) {
        listContainer.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: var(--text-muted);">
            <span style="display: inline-block; animation: spin 1s linear infinite; margin-right: 8px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="height:12px; width:12px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg></span> Abhängigkeiten werden geprüft...
        </div>`;
    }

    try {
        const response = await fetch(`/api/check-dependencies?force=${force}`);
        if (response.ok) {
            const data = await response.json();
            renderDependencyStatus(data);
        } else {
            listContainer.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: var(--danger);">
                Fehler beim Abrufen des Status der Abhängigkeiten.
            </div>`;
        }
    } catch (e) {
        console.error("Error checking dependencies:", e);
        listContainer.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: var(--danger);">
            Verbindungsfehler: ${e.message}
        </div>`;
    }
}

function renderDependencyStatus(deps) {
    const listContainer = document.getElementById("dependency-status-list");
    if (!listContainer) return;

    listContainer.innerHTML = "";

    const statusLabels = {
        "missing": "Nicht installiert",
        "installed": "Bereit",
        "up_to_date": "Aktuell",
        "update_available": "Update verfügbar",
        "unknown": "Unbekannt"
    };

    const missingDeps = [];

    for (const [name, info] of Object.entries(deps)) {
        const card = document.createElement("div");
        card.className = `dep-card status-${info.status}`;

        const label = statusLabels[info.status] || info.status;

        if (info.status === "missing") {
            missingDeps.push(name);
        }

        let versionLines = "";
        if (info.status === "missing") {
            versionLines = `
                <div class="dep-version-label">
                    <span>Status:</span>
                    <span class="dep-version-val" style="color: var(--danger);">Fehlt</span>
                </div>
            `;
        } else {
            versionLines = `
                <div class="dep-version-label">
                    <span>Installiert:</span>
                    <span class="dep-version-val">${info.installed_version || "N/A"}</span>
                </div>
            `;
            if (info.latest_version) {
                versionLines += `
                    <div class="dep-version-label">
                        <span>Verfügbar:</span>
                        <span class="dep-version-val" style="color: ${info.status === 'update_available' ? 'var(--warning)' : 'var(--text-muted)'};">${info.latest_version}</span>
                    </div>
                `;
            }
        }

        card.innerHTML = `
            <div class="dep-header">
                <span class="dep-name">${name}</span>
                <span class="dep-badge badge-${info.status}">${label}</span>
            </div>
            <div class="dep-version-info">
                ${versionLines}
            </div>
        `;
        listContainer.appendChild(card);
    }
}

let dashboardNasPendingMetrics = false;
let dashboardMetricsRefreshInFlight = false;
let dashboardWarmupRefreshDone = false;

async function loadDashboard() {
    const tableBody = document.getElementById("dashboard-history-tbody");
    const renderTableMessageRow = (messageText, { className = "text-center", color = "", withSpinner = false } = {}) => {
        if (!tableBody) return;
        tableBody.textContent = "";
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 6;
        td.className = className;
        td.style.padding = "30px";
        if (color) td.style.color = color;
        if (withSpinner) {
            const spinner = document.createElement("div");
            spinner.className = "loading-spinner";
            td.appendChild(spinner);
            const span = document.createElement("span");
            span.textContent = ` ${messageText}`;
            td.appendChild(span);
        } else {
            td.textContent = messageText;
        }
        tr.appendChild(td);
        tableBody.appendChild(tr);
    };

    renderTableMessageRow("Letzte Statistiken werden geladen...", { withSpinner: true });

    try {
        const response = await fetch("/api/stats");
        if (!response.ok) {
            throw new Error(`Server antwortete mit Code ${response.status}`);
        }
        const data = await response.json();
        if (!data || typeof data !== "object") {
            renderTableMessageRow("Keine Verlaufsdaten vorhanden.", { color: "var(--text-muted)" });
            return;
        }

        const nas = data.nas && typeof data.nas === "object" ? data.nas : {};
        const stats = data.stats && typeof data.stats === "object" ? data.stats : {};
        const history = Array.isArray(data.history) ? data.history : [];

        // Helper to format bytes safely
        const formatDashboardBytes = (rawBytes, decimals = 2) => {
            const bytes = Number(rawBytes);
            if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
            const k = 1024;
            const dm = decimals < 0 ? 0 : decimals;
            const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
            const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
            return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
        };

        // 1. NAS Storage Info (flat horizontal progress bar in Kachel 2)
        const usageBar = document.getElementById("nas-usage-bar");
        const detailText = document.getElementById("nas-usage-detail-text");
        const pathText = document.getElementById("nas-usage-path-text");

        // Label aufs aktive Speicherziel umstellen (NAS, Cloud, ... – je nach Fallback)
        const storageLabel = document.getElementById("dashboard-storage-label");
        if (storageLabel) storageLabel.textContent = String(nas.name || "NAS");

        const setUsageBarFill = (pctStr) => {
            if (!usageBar || !usageBar.style) return;
            if (typeof usageBar.style.setProperty === "function") {
                usageBar.style.setProperty("--fill-pct", pctStr);
            } else {
                usageBar.style["--fill-pct"] = pctStr;
            }
        };

        const resetUsageBar = () => {
            if (!usageBar) return;
            setUsageBarFill("0%");
            usageBar.setAttribute("aria-valuenow", "0");
            usageBar.classList.remove("warning", "danger");
        };

        if (pathText) {
            pathText.textContent = nas.path || "-";
            pathText.title = nas.path ? String(nas.path) : "";
        }

        if (nas.available && nas.usage_unreliable) {
            dashboardNasPendingMetrics = false;
            dashboardWarmupRefreshDone = false;
            // SMB-Netzlaufwerk: Belegung nicht zuverlässig messbar -> nur freien Platz zeigen
            resetUsageBar();
            if (detailText) {
                detailText.textContent = `${formatDashboardBytes(nas.free)} frei (Belegung bei Netzlaufwerk nicht ermittelbar)`;
            }
        } else if (nas.available) {
            dashboardNasPendingMetrics = false;
            dashboardWarmupRefreshDone = false;
            const rawPct = Number(nas.used_percent);
            const pct = Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0;
            if (usageBar) {
                setUsageBarFill(`${pct.toFixed(1)}%`);
                usageBar.setAttribute("aria-valuenow", String(Math.round(pct)));
                usageBar.classList.remove("warning", "danger");
                if (pct >= 90) {
                    usageBar.classList.add("danger");
                } else if (pct >= 75) {
                    usageBar.classList.add("warning");
                }
            }
            if (detailText) {
                detailText.textContent = `${formatDashboardBytes(nas.used)} von ${formatDashboardBytes(nas.total)} belegt · ${formatDashboardBytes(nas.free)} frei · ${pct.toFixed(1)} %`;
            }
        } else {
            const rawNasErr = String(nas.error || "NAS nicht erreichbar");
            const isMetricsWarmup = rawNasErr.startsWith("Lade Speicherdaten");
            dashboardNasPendingMetrics = isMetricsWarmup;
            resetUsageBar();
            if (detailText) {
                detailText.textContent = "";
                const errSpan = document.createElement("span");
                if (isMetricsWarmup) {
                    errSpan.style.color = "var(--text-muted)";
                    errSpan.textContent = "Speicherplatz wird berechnet…";
                } else {
                    errSpan.className = "text-danger";
                    errSpan.textContent = rawNasErr;
                }
                detailText.appendChild(errSpan);
            }
        }

        // 2. Savings & Conversion Summary (K2 Details Footer)
        const savedSpaceVal = document.getElementById("stats-saved-space");
        const savedPercentVal = document.getElementById("stats-saved-percent");
        const sizeInVal = document.getElementById("stats-size-in");
        const sizeOutVal = document.getElementById("stats-size-out");
        const totalFilesVal = document.getElementById("stats-total-files");
        const totalFilesLabel = document.getElementById("stats-total-files-label");
        const summaryEmptyEl = document.getElementById("conversion-summary-empty");
        const summaryValuesEl = document.getElementById("conversion-summary-values");

        const savedBytesTotal = Number(stats.saved_bytes) || 0;
        const ratioPercent = Number.isFinite(Number(stats.ratio_percent)) ? Number(stats.ratio_percent) : 0;
        const sizeInTotal = Number(stats.size_in_total) || 0;
        const sizeOutTotal = Number(stats.size_out_total) || 0;
        const totalFiles = Number(stats.total_files) || 0;
        const averageRatio = Number.isFinite(Number(stats.average_ratio)) ? Number(stats.average_ratio) : 0;
        const hasSizedConversions = totalFiles > 0 && sizeInTotal > 0;

        if (summaryEmptyEl && summaryValuesEl) {
            if (hasSizedConversions) {
                summaryEmptyEl.classList.add("hidden");
                summaryValuesEl.classList.remove("hidden");
            } else {
                summaryEmptyEl.textContent = totalFiles > 0
                    ? `${totalFiles} ${totalFiles === 1 ? "Datei" : "Dateien"} konvertiert (ohne Größendaten)`
                    : "Noch keine Konvertierungen erfasst";
                summaryEmptyEl.classList.remove("hidden");
                summaryValuesEl.classList.add("hidden");
            }
        }

        if (savedSpaceVal) savedSpaceVal.textContent = formatDashboardBytes(savedBytesTotal);
        if (savedPercentVal) savedPercentVal.textContent = `-${ratioPercent.toFixed(1)} %`;
        if (sizeInVal) sizeInVal.textContent = hasSizedConversions ? formatDashboardBytes(sizeInTotal) : "–";
        if (sizeOutVal) sizeOutVal.textContent = hasSizedConversions ? formatDashboardBytes(sizeOutTotal) : "–";
        if (totalFilesVal) totalFilesVal.textContent = String(totalFiles);
        if (totalFilesLabel) totalFilesLabel.textContent = totalFiles === 1 ? "Datei" : "Dateien";

        // 3. Ratio Info
        const averageRatioVal = document.getElementById("stats-average-ratio");
        const averageRatioPercentVal = document.getElementById("stats-average-ratio-percent");

        if (averageRatioVal) averageRatioVal.textContent = `${averageRatio.toFixed(2)}×`;
        if (averageRatioPercentVal) averageRatioPercentVal.textContent = hasSizedConversions ? `${(averageRatio * 100).toFixed(1)} %` : "–";

        // 4. Bar Chart for the last 15 entries
        const barChartContainer = document.getElementById("dashboard-bar-chart");
        if (barChartContainer) {
            barChartContainer.textContent = "";
            const historySlice = history.slice(0, 15).reverse(); // show chronological order (left to right)

            if (historySlice.length === 0) {
                const emptyDiv = document.createElement("div");
                emptyDiv.style.width = "100%";
                emptyDiv.style.display = "flex";
                emptyDiv.style.alignItems = "center";
                emptyDiv.style.justifyContent = "center";
                emptyDiv.style.height = "100%";
                emptyDiv.style.color = "var(--text-muted)";
                emptyDiv.textContent = "Keine Konvertierungsdaten für das Diagramm vorhanden.";
                barChartContainer.appendChild(emptyDiv);
            } else {
                const maxVal = Math.max(...historySlice.map(h => Number(h?.size_in) || 0), 1);

                historySlice.forEach((item) => {
                    const ts = Number(item?.timestamp) || 0;
                    const dateObj = new Date(ts * 1000);
                    const labelStr = ts > 0 ? dateObj.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) : "-";
                    const timeStr = ts > 0 ? dateObj.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";

                    const sizeIn = Number(item?.size_in) || 0;
                    const sizeOut = Number(item?.size_out) || 0;
                    const savedDiff = Math.max(0, sizeIn - sizeOut);
                    const percentSaved = sizeIn > 0 ? Math.max(0, (savedDiff / sizeIn) * 100) : 0;
                    const formattedSaved = formatDashboardBytes(savedDiff);
                    const codecStr = String(item?.codec || "hevc");
                    const qualityStr = String(item?.quality ?? "Unbekannt");

                    const heightBg = Math.max(0, Math.min(100, (sizeIn / maxVal) * 100));
                    const heightFill = Math.max(0, Math.min(100, (sizeOut / maxVal) * 100));

                    const col = document.createElement("div");
                    col.className = "bar-column";

                    const wrapper = document.createElement("div");
                    wrapper.className = "bar-wrapper";
                    const bgEst = document.createElement("div");
                    bgEst.className = "bar-bg-est";
                    bgEst.style.height = `${heightBg.toFixed(1)}%`;
                    const fillActual = document.createElement("div");
                    fillActual.className = "bar-fill-actual";
                    fillActual.style.height = `${heightFill.toFixed(1)}%`;
                    wrapper.appendChild(bgEst);
                    wrapper.appendChild(fillActual);

                    const tooltip = document.createElement("div");
                    tooltip.className = "bar-tooltip";

                    const titleStrong = document.createElement("strong");
                    titleStrong.textContent = timeStr ? `${labelStr} ${timeStr}` : labelStr;
                    tooltip.appendChild(titleStrong);
                    tooltip.appendChild(document.createElement("br"));

                    const codecLine = document.createElement("div");
                    codecLine.textContent = `Codec: ${codecStr} (Q ${qualityStr})`;
                    tooltip.appendChild(codecLine);

                    const beforeLine = document.createElement("div");
                    beforeLine.textContent = `Größe vorher: ${formatDashboardBytes(sizeIn)}`;
                    tooltip.appendChild(beforeLine);

                    const afterLine = document.createElement("div");
                    afterLine.textContent = `Größe nachher: ${formatDashboardBytes(sizeOut)}`;
                    tooltip.appendChild(afterLine);

                    const savedLine = document.createElement("div");
                    const savedPrefix = document.createElement("span");
                    savedPrefix.textContent = "Ersparnis: ";
                    const savedAccent = document.createElement("span");
                    savedAccent.style.color = "var(--accent)";
                    savedAccent.style.fontWeight = "700";
                    savedAccent.textContent = `-${formattedSaved} (-${percentSaved.toFixed(1)}%)`;
                    savedLine.appendChild(savedPrefix);
                    savedLine.appendChild(savedAccent);
                    tooltip.appendChild(savedLine);

                    const labelDiv = document.createElement("div");
                    labelDiv.className = "bar-label";
                    labelDiv.title = labelStr;
                    labelDiv.textContent = labelStr;

                    col.appendChild(wrapper);
                    col.appendChild(tooltip);
                    col.appendChild(labelDiv);
                    barChartContainer.appendChild(col);
                });
            }
        }

        // 5. History Table
        if (tableBody) {
            tableBody.textContent = "";
            if (history.length === 0) {
                renderTableMessageRow("Keine Verlaufsdaten vorhanden.", { color: "var(--text-muted)" });
            } else {
                history.forEach((item) => {
                    const tr = document.createElement("tr");

                    const ts = Number(item?.timestamp) || 0;
                    let dateStr = "-";
                    if (ts > 0) {
                        const d = new Date(ts * 1000);
                        dateStr = `${d.toLocaleDateString("de-DE")} ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
                    }

                    const codecStr = String(item?.codec || "hevc");
                    const qualityStr = String(item?.quality ?? "Unbekannt");
                    const sizeIn = Number(item?.size_in) || 0;
                    const sizeOut = Number(item?.size_out) || 0;
                    const ratioVal = Number.isFinite(Number(item?.ratio))
                        ? Number(item.ratio)
                        : (sizeIn > 0 ? sizeOut / sizeIn : 0);
                    const savedBytes = Math.max(0, sizeIn - sizeOut);
                    const savedPct = sizeIn > 0 ? ((savedBytes / sizeIn) * 100) : 0;

                    const tdDate = document.createElement("td");
                    tdDate.textContent = dateStr;

                    const tdCodec = document.createElement("td");
                    const codecBadge = document.createElement("span");
                    codecBadge.className = "badge";
                    codecBadge.style.background = "rgba(var(--primary-rgb), 0.15)";
                    codecBadge.style.color = "var(--primary)";
                    codecBadge.textContent = `${codecStr.toUpperCase()} (Q:${qualityStr})`;
                    tdCodec.appendChild(codecBadge);

                    const tdSizeIn = document.createElement("td");
                    tdSizeIn.textContent = formatDashboardBytes(sizeIn);

                    const tdSizeOut = document.createElement("td");
                    tdSizeOut.textContent = formatDashboardBytes(sizeOut);

                    const tdSaved = document.createElement("td");
                    tdSaved.style.color = "var(--accent)";
                    tdSaved.style.fontWeight = "600";
                    tdSaved.textContent = `-${formatDashboardBytes(savedBytes)} (-${savedPct.toFixed(1)}%)`;

                    const tdRatio = document.createElement("td");
                    tdRatio.textContent = `${ratioVal.toFixed(2)}x`;

                    tr.appendChild(tdDate);
                    tr.appendChild(tdCodec);
                    tr.appendChild(tdSizeIn);
                    tr.appendChild(tdSizeOut);
                    tr.appendChild(tdSaved);
                    tr.appendChild(tdRatio);
                    tableBody.appendChild(tr);
                });
            }
        }
    } catch (error) {
        console.error("Error loading dashboard data:", error);
        renderTableMessageRow(
            `Fehler beim Laden der Dashboard-Statistiken: ${error?.message || "Unbekannter Fehler"}`,
            { className: "text-center text-danger" }
        );
    }
}

function formatLibraryFreshness(finishedAt, nowSec = Date.now() / 1000) {
    const rawTs = Number(finishedAt);
    if (!Number.isFinite(rawTs) || rawTs <= 0) return "";
    const tsSec = rawTs > 1e11 ? rawTs / 1000 : rawTs;
    const diffSec = Math.max(0, Math.floor(nowSec - tsSec));
    if (diffSec < 60) return "Zuletzt geprüft gerade eben";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Zuletzt geprüft vor ${diffMin} Min.`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `Zuletzt geprüft vor ${diffHours} Std.`;
    const diffDays = Math.floor(diffHours / 24);
    return `Zuletzt geprüft vor ${diffDays} ${diffDays === 1 ? "Tag" : "Tagen"}`;
}

async function loadHomeLibrarySummary() {
    const badgeEl = document.getElementById("home-library-health-badge");
    const freshnessEl = document.getElementById("home-library-freshness");
    const countsEl = document.getElementById("home-library-counts");

    const setBadge = (variantClass, labelText) => {
        if (!badgeEl) return;
        badgeEl.className = `status-badge ${variantClass} home-library-badge`;
        badgeEl.textContent = labelText;
    };

    try {
        const response = await fetch("/api/nas/health-status");
        if (!response.ok) {
            throw new Error(`Health-Status antwortete mit Code ${response.status}`);
        }
        const data = await response.json();
        if (!data || typeof data !== "object") {
            setBadge("neutral", "○ Noch nicht geprüft");
            if (freshnessEl) freshnessEl.textContent = "";
            return;
        }

        const status = String(data.status || "idle");
        const finishedAt = Number(data.finished_at);
        const hasFinishedAt = Number.isFinite(finishedAt) && finishedAt > 0;

        const mediaStructure = data.media_structure && typeof data.media_structure === "object"
            ? data.media_structure
            : {};
        const moviesList = Array.isArray(mediaStructure.movies) ? mediaStructure.movies : [];
        const seriesList = Array.isArray(mediaStructure.series) ? mediaStructure.series : [];
        const moviesCount = moviesList.length;
        const seriesCount = seriesList.length;
        const episodesCount = seriesList.reduce((acc, seriesItem) => {
            const seasons = Array.isArray(seriesItem?.seasons) ? seriesItem.seasons : [];
            const seriesEpisodes = seasons.reduce((seasonAcc, seasonItem) => {
                const episodes = Array.isArray(seasonItem?.episodes) ? seasonItem.episodes : [];
                return seasonAcc + episodes.length;
            }, 0);
            return acc + seriesEpisodes;
        }, 0);
        const hasMediaCounts = moviesCount > 0 || seriesCount > 0 || episodesCount > 0;
        const ignoredCount = Math.max(0, Number(data.ignored_count) || 0);

        const summary = data.summary && typeof data.summary === "object" ? data.summary : {};
        const criticalCount = Number(summary.critical) || 0;
        const warningCount = Number(summary.warning) || 0;
        const infoCount = Number(summary.info) || 0;
        const summaryFindings = criticalCount + warningCount + infoCount;
        const issuesListCount = Array.isArray(data.issues) ? data.issues.length : 0;
        const totalFindings = summaryFindings > 0 ? summaryFindings : issuesListCount;

        // 1. Status-Badge (immer Symbol + Text)
        if (status === "running") {
            setBadge("warning", "◌ Prüfung läuft…");
        } else if (status === "idle" && !hasFinishedAt) {
            setBadge("neutral", "○ Noch nicht geprüft");
        } else if (status === "error") {
            setBadge("offline", "! Letzte Prüfung fehlgeschlagen");
        } else if (status === "cancelled") {
            setBadge("warning", "! Letzte Prüfung abgebrochen");
        } else if (totalFindings === 0) {
            setBadge("online", "✓ Alles in Ordnung");
        } else {
            const findingWord = totalFindings === 1 ? "Befund" : "Befunde";
            setBadge(criticalCount > 0 ? "offline" : "warning", `● ${totalFindings} ${findingWord}`);
        }

        // 2. Ruhige graue Frische-Angabe (keine Alterungsfärbung)
        if (freshnessEl) {
            freshnessEl.textContent = hasFinishedAt ? formatLibraryFreshness(finishedAt) : "";
        }

        // 3. Bestandszeile (strikt DOM-API / textContent, keine Phantom-Nullen vor erstem Scan)
        if (countsEl) {
            const shouldShowCounts = status === "done"
                || hasFinishedAt
                || ((status === "running" || status === "error" || status === "cancelled") && hasMediaCounts);

            countsEl.textContent = "";
            if (shouldShowCounts) {
                countsEl.classList.remove("home-library-counts--empty");
                const appendMetric = (value, label, withSeparator) => {
                    if (withSeparator) {
                        const sep = document.createElement("span");
                        sep.textContent = " · ";
                        countsEl.appendChild(sep);
                    }
                    const strong = document.createElement("strong");
                    strong.textContent = String(value);
                    countsEl.appendChild(strong);
                    const suffix = document.createElement("span");
                    suffix.textContent = ` ${label}`;
                    countsEl.appendChild(suffix);
                };
                appendMetric(moviesCount, "Filme", false);
                appendMetric(seriesCount, "Serien", true);
                appendMetric(episodesCount, "Episoden", true);
                if (ignoredCount > 0) {
                    const ignoredSpan = document.createElement("span");
                    ignoredSpan.className = "home-library-ignored";
                    ignoredSpan.textContent = ` (+${ignoredCount} ignoriert)`;
                    countsEl.appendChild(ignoredSpan);
                }
            } else {
                countsEl.classList.add("home-library-counts--empty");
                if (status === "running") {
                    countsEl.textContent = "Bibliotheks-Prüfung läuft — Bestand wird ermittelt…";
                } else if (status === "error" || status === "cancelled") {
                    countsEl.textContent = "Keine vollständigen Bestandsdaten aus der letzten Prüfung.";
                } else {
                    countsEl.textContent = "Noch kein Scan durchgeführt — starte eine erste Prüfung über „Bibliothek pflegen öffnen“.";
                }
            }
        }
    } catch (error) {
        console.error("Error loading home library summary:", error);
        setBadge("neutral", "○ Status nicht verfügbar");
        if (freshnessEl) freshnessEl.textContent = "";
    }
}

function applySettingsToForm(settingsObj) {
    if (!settingsObj) return;

    // Startseite Pfadanzeigen befüllen
    const inboxPathDisplay = document.getElementById("inbox-path-display");
    const outboxPathDisplay = document.getElementById("outbox-path-display");
    if (inboxPathDisplay) {
        inboxPathDisplay.textContent = settingsObj.inbox_dir || "-";
        inboxPathDisplay.title = settingsObj.inbox_dir || "";
    }
    if (outboxPathDisplay) {
        outboxPathDisplay.textContent = settingsObj.outbox_dir || "-";
        outboxPathDisplay.title = settingsObj.outbox_dir || "";
    }

    const inboxEl = document.getElementById("settings-inbox-dir");
    if (inboxEl) inboxEl.value = settingsObj.inbox_dir || "";
    const outboxEl = document.getElementById("settings-outbox-dir");
    if (outboxEl) outboxEl.value = settingsObj.outbox_dir || "";

    const checkDepUpdatesEl = document.getElementById("settings-check-dependency-updates");
    if (checkDepUpdatesEl) {
        checkDepUpdatesEl.checked = !!settingsObj.check_dependency_updates;
    }

    const setCheckbox = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.checked = !!val;
    };
    const setInputVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val !== undefined ? val : "";
    };

    setCheckbox("settings-open-outbox-finder", settingsObj.open_outbox_finder);
    setCheckbox("settings-open-nas-finder", settingsObj.open_nas_finder);
    setCheckbox("settings-open-pcloud-finder", settingsObj.open_pcloud_finder);

    setCheckbox("settings-notify-macos", settingsObj.notify_macos);
    setCheckbox("settings-notify-telegram", settingsObj.notify_telegram);

    const tgTokenEl = document.getElementById("settings-telegram-token");
    if (tgTokenEl) {
        setupMaskedInput(tgTokenEl);
        setMaskedInputValue(tgTokenEl, settingsObj.telegram_token, {
            configured: "Hinterlegt",
            unconfigured: "z.B. 123456:ABC-DEF..."
        });
    }
    const tgChatIdEl = document.getElementById("settings-telegram-chat-id");
    if (tgChatIdEl) {
        setupMaskedInput(tgChatIdEl);
        setMaskedInputValue(tgChatIdEl, settingsObj.telegram_chat_id, {
            configured: "Hinterlegt",
            unconfigured: "z.B. -100123456789"
        });
    }

    setCheckbox("settings-notify-whatsapp", settingsObj.notify_whatsapp);

    const waApiKeyEl = document.getElementById("settings-whatsapp-apikey");
    if (waApiKeyEl) {
        setupMaskedInput(waApiKeyEl);
        setMaskedInputValue(waApiKeyEl, settingsObj.whatsapp_apikey, {
            configured: "Hinterlegt",
            unconfigured: "apikey von CallMeBot"
        });
    }
    const waPhoneEl = document.getElementById("settings-whatsapp-phone");
    if (waPhoneEl) {
        setupMaskedInput(waPhoneEl);
        setMaskedInputValue(waPhoneEl, settingsObj.whatsapp_phone, {
            configured: "Hinterlegt",
            unconfigured: "+49123456789"
        });
    }

    const tmdbInput = document.getElementById("settings-tmdb-key");
    if (tmdbInput) {
        setupMaskedInput(tmdbInput);
        setMaskedInputValue(tmdbInput, settingsObj.tmdb_api_key || "", {
            configured: "Hinterlegt",
            unconfigured: "Nicht konfiguriert (Metadaten eingeschränkt)"
        });
    }
    const tvdbInput = document.getElementById("settings-tvdb-key");
    if (tvdbInput) {
        setupMaskedInput(tvdbInput);
        setMaskedInputValue(tvdbInput, settingsObj.tvdb_api_key || "", {
            configured: "Hinterlegt",
            unconfigured: "Nicht konfiguriert (optional)"
        });
    }

    setInputVal("settings-notify-min-size-macos", settingsObj.notify_min_size_macos !== undefined ? settingsObj.notify_min_size_macos : 10);
    setInputVal("settings-notify-min-size-telegram", settingsObj.notify_min_size_telegram !== undefined ? settingsObj.notify_min_size_telegram : 10);
    setInputVal("settings-notify-min-size-whatsapp", settingsObj.notify_min_size_whatsapp !== undefined ? settingsObj.notify_min_size_whatsapp : 10);
    setCheckbox("settings-notify-only-end", settingsObj.notify_only_end !== false); // default to true

    // Folder Monitor Settings
    setCheckbox("set-monitor-enabled", settingsObj.folder_monitor_enabled !== false); // default true
    setInputVal("set-monitor-inbox-gb", settingsObj.folder_monitor_inbox_threshold_gb !== undefined ? settingsObj.folder_monitor_inbox_threshold_gb : 50);
    setInputVal("set-monitor-outbox-gb", settingsObj.folder_monitor_outbox_threshold_gb !== undefined ? settingsObj.folder_monitor_outbox_threshold_gb : 50);
    setInputVal("set-monitor-interval", settingsObj.folder_monitor_interval_minutes !== undefined ? settingsObj.folder_monitor_interval_minutes : 30);

    setCheckbox("set-monitor-notify-macos", settingsObj.folder_monitor_notify_macos !== false); // default true
    setCheckbox("set-monitor-notify-telegram", !!settingsObj.folder_monitor_notify_telegram);
    setCheckbox("set-monitor-notify-whatsapp", !!settingsObj.folder_monitor_notify_whatsapp);

    setCheckbox("settings-smart-conversion-default", settingsObj.smart_conversion_default !== false); // default to true
    setCheckbox("settings-show-console", settingsObj.show_console || false);
    setCheckbox("settings-telemetry-enabled", !!settingsObj.telemetry_enabled);
    applyConsoleVisibility(settingsObj.show_console || false);

    let themeVal = settingsObj.app_theme || "deep-space";
    if (themeVal === "apple-silver") themeVal = "apple-black";
    setInputVal("settings-app-theme", themeVal);
    applyTheme(themeVal);

    setInputVal("settings-media-server", settingsObj.media_server || "");
    setCheckbox("settings-emby-enabled", !!settingsObj.emby_enabled);
    setInputVal("settings-emby-url", settingsObj.emby_url || "");
    setCheckbox("settings-emby-allow-self-signed", !!settingsObj.emby_allow_self_signed);
    setCheckbox("settings-emby-auto-sync", settingsObj.emby_auto_sync !== false);
    setInputVal("settings-emby-local-prefix", settingsObj.emby_local_path_prefix || "");
    setInputVal("settings-emby-remote-prefix", settingsObj.emby_remote_path_prefix || "");
    const embyKeyEl = document.getElementById("settings-emby-api-key");
    if (embyKeyEl) {
        setupMaskedInput(embyKeyEl);
        setMaskedInputValue(embyKeyEl, settingsObj.emby_api_key || "", {
            configured: "Hinterlegt",
            unconfigured: "Nicht konfiguriert"
        });
    }
    setEmbyPathsPanelOpen(Boolean(String(settingsObj.emby_local_path_prefix || "").trim() || String(settingsObj.emby_remote_path_prefix || "").trim()));
    updateEmbySettingsVisibility();

    // Trash Settings
    setCheckbox("settings-trash-auto-empty", !!settingsObj.trash_auto_empty);
    setInputVal("settings-trash-retention-days", settingsObj.trash_retention_days !== undefined ? settingsObj.trash_retention_days : 7);

    if (!settingsObj.import_sources) settingsObj.import_sources = [];
    if (!settingsObj.sync_categories) settingsObj.sync_categories = [];
    if (!settingsObj.local_download_folders) settingsObj.local_download_folders = [];
    if (!settingsObj.storage_targets) settingsObj.storage_targets = [];
    renderMountedRootsZone();
    renderImportSources();
    renderLocalFolders();
    renderSyncCategories();
    renderStorageTargets();
    updateMediaserverPathZone();
    updateDestinationDropdowns();
}

async function loadSettings() {
    try {
        const response = await fetch("/api/settings");
        if (response.ok) {
            currentSettings = await response.json();
            if (!currentSettings.import_sources) currentSettings.import_sources = [];
            if (!currentSettings.sync_categories) currentSettings.sync_categories = [];
            if (!currentSettings.local_download_folders) currentSettings.local_download_folders = [];
            if (!currentSettings.storage_targets) currentSettings.storage_targets = [];
            savedSettingsSnapshot = cloneSettingsData(currentSettings);

            applySettingsToForm(currentSettings);
            setSettingsDirty(false);
            if (!isOpenLocalFolderEnabled()) {
                loadMountedRoots();
            }

            // Stats loading
            loadTrashStats();

            checkDependencies(false);
            checkAppUpdate();
            applyDashboardWidgetsSichtbarkeit();
            loadHealthCategories();
        }
    } catch (e) {
        console.error("Error loading settings:", e);
    }
}

function applyLibraryRootToPrimaryNas(selectedPath) {
    const cleanPath = normalizePickerPath(selectedPath);
    if (!cleanPath || cleanPath === "/") return;
    if (!Array.isArray(currentSettings.storage_targets)) currentSettings.storage_targets = [];
    let nasTarget = currentSettings.storage_targets.find(t => t && t.id === "nas")
        || currentSettings.storage_targets.find(t => t && classifyStorageTarget(t) === "nas");
    if (!nasTarget) {
        nasTarget = { id: "nas", type: "nas", name: "NAS Server", root_path: cleanPath, enabled: true };
        currentSettings.storage_targets.unshift(nasTarget);
    } else {
        nasTarget.root_path = cleanPath;
        nasTarget.enabled = true;
    }
    setSettingsDirty(true);
    renderStorageTargets();
    updateMediaserverPathZone();
    showSettingsFeedback(`Bibliotheks-Ordner auf ${cleanPath} gesetzt (noch nicht gespeichert).`, "info");
}

function renderMountedRootsZone() {
    const section = document.getElementById("settings-mounted-roots-section");
    const listEl = document.getElementById("settings-mounted-roots-list");
    if (!section || !listEl) return;
    if (isOpenLocalFolderEnabled()) {
        section.classList.add("hidden");
        return;
    }
    section.classList.remove("hidden");
    listEl.innerHTML = "";

    const dockerMounts = cachedMountedRoots.filter(r => r && r.source === "docker_mount");
    const rootsToShow = dockerMounts.length > 0 ? dockerMounts : cachedMountedRoots;
    if (rootsToShow.length === 0) {
        const empty = document.createElement("div");
        empty.className = "mw-mounted-roots-empty";
        empty.textContent = "Keine zusätzlichen Container-Laufwerke erkannt. Du kannst jeden eingebundenen Pfad auch direkt eintragen.";
        listEl.appendChild(empty);
        return;
    }

    const statusMeta = {
        writable: { cls: "mw-mounted-root-status--writable", text: "✓ Beschreibbar" },
        readonly: { cls: "mw-mounted-root-status--readonly", text: "⚠ Nur lesbar" },
        unreadable: { cls: "mw-mounted-root-status--unreadable", text: "✕ Kein Zugriff" },
    };

    rootsToShow.forEach((root) => {
        const card = document.createElement("div");
        card.className = "mw-mounted-root-card";

        const head = document.createElement("div");
        head.className = "mw-mounted-root-head";
        const pathCode = document.createElement("code");
        pathCode.className = "mw-mounted-root-path";
        pathCode.textContent = root.path;
        head.appendChild(pathCode);

        const stateKey = statusMeta[root.access_state] ? root.access_state : (root.writable ? "writable" : "readonly");
        const chip = document.createElement("span");
        chip.className = `mw-mounted-root-status ${statusMeta[stateKey].cls}`;
        chip.textContent = statusMeta[stateKey].text;
        head.appendChild(chip);
        card.appendChild(head);

        if (typeof root.free_bytes === "number" && Number.isFinite(root.free_bytes)) {
            const space = document.createElement("div");
            space.className = "mw-mounted-root-space";
            const freeText = typeof formatBytes === "function" ? formatBytes(root.free_bytes) : String(root.free_bytes);
            space.textContent = `Freier Speicher: ${freeText}`;
            card.appendChild(space);
        }

        const subs = Array.isArray(root.sample_subfolders) ? root.sample_subfolders.slice(0, 6) : [];
        if (subs.length > 0) {
            const subWrap = document.createElement("div");
            subWrap.className = "mw-mounted-root-subfolders";
            subs.forEach((sub) => {
                const subChip = document.createElement("button");
                subChip.type = "button";
                subChip.className = "mw-mounted-root-chip";
                subChip.textContent = sub;
                subChip.title = `${root.path}/${sub}`;
                subChip.addEventListener("click", () => {
                    if (typeof window.openFolderPicker !== "function") return;
                    const subPath = root.path.endsWith("/") ? root.path + sub : `${root.path}/${sub}`;
                    window.openFolderPicker(subPath, "", null, "Ordner durchsuchen", (picked) => {
                        applyLibraryRootToPrimaryNas(picked);
                    }, { multiRoot: true });
                });
                subWrap.appendChild(subChip);
            });
            card.appendChild(subWrap);
        }

        const actions = document.createElement("div");
        actions.className = "mw-mounted-root-actions";

        const browseBtn = document.createElement("button");
        browseBtn.type = "button";
        browseBtn.className = "btn btn-secondary btn-xs mw-mounted-root-browse-btn";
        browseBtn.textContent = "Durchsuchen…";
        browseBtn.addEventListener("click", () => {
            if (typeof window.openFolderPicker !== "function") return;
            window.openFolderPicker(root.path, "", null, `Ordner in ${root.path} durchsuchen`, (picked) => {
                applyLibraryRootToPrimaryNas(picked);
            }, { multiRoot: true });
        });

        const applyBtn = document.createElement("button");
        applyBtn.type = "button";
        applyBtn.className = "btn btn-secondary btn-xs mw-mounted-root-apply-btn";
        applyBtn.textContent = "Als Bibliothek übernehmen";
        applyBtn.addEventListener("click", () => applyLibraryRootToPrimaryNas(root.path));

        actions.appendChild(browseBtn);
        actions.appendChild(applyBtn);
        card.appendChild(actions);
        listEl.appendChild(card);
    });
}

function updateMediaserverPathZone() {
    const zoneEl = document.getElementById("settings-zone-mediaserver-paths");
    const cardEl = document.getElementById("settings-mediaserver-mapping-card");
    const embyPreviewEl = document.getElementById("settings-emby-paths-live-preview");
    const mediaServer = document.getElementById("settings-media-server")?.value ?? currentSettings?.media_server ?? "";
    const embyEnabledEl = document.getElementById("settings-emby-enabled");
    const embyEnabled = embyEnabledEl ? Boolean(embyEnabledEl.checked) : Boolean(currentSettings?.emby_enabled);
    const isEmbyActive = mediaServer === "emby" && embyEnabled;

    if (zoneEl && zoneEl.classList) {
        if (isEmbyActive) zoneEl.classList.remove("hidden");
        else zoneEl.classList.add("hidden");
    }

    const rawLocal = String(document.getElementById("settings-emby-local-prefix")?.value ?? currentSettings?.emby_local_path_prefix ?? "").trim();
    const rawRemote = String(document.getElementById("settings-emby-remote-prefix")?.value ?? currentSettings?.emby_remote_path_prefix ?? "").trim();
    const primaryNas = getPrimaryNasRoot(currentSettings) || "/media";
    const firstCat = (currentSettings?.sync_categories || []).find(c => c && (c.nas_sub || c.targets?.nas));
    const sampleSubRaw = String(firstCat?.targets?.nas || firstCat?.nas_sub || "/Filme").trim();
    const sampleSub = sampleSubRaw.startsWith("/") ? sampleSubRaw : "/" + sampleSubRaw;

    const normLocal = normalizePickerPath(rawLocal);
    const normRemote = normalizePickerPath(rawRemote);
    const hasTranslation = Boolean(normLocal && normRemote && normLocal !== normRemote);
    const displayLocal = hasTranslation ? normLocal : (normLocal || normRemote || primaryNas);
    const displayRemote = hasTranslation ? normRemote : displayLocal;
    const exampleText = hasTranslation
        ? `Beispiel: ${displayLocal}${sampleSub}/… ↔ ${displayRemote}${sampleSub}/…`
        : `1:1 identisch — keine Übersetzung nötig (${displayLocal}${sampleSub}/… ↔ ${displayRemote}${sampleSub}/…)`;

    if (cardEl && isEmbyActive) {
        cardEl.innerHTML = "";
        const bridge = document.createElement("div");
        bridge.className = "mw-path-bridge";

        const mkSide = (labelText, codeText) => {
            const side = document.createElement("div");
            side.className = "mw-path-bridge-side";
            const lbl = document.createElement("span");
            lbl.className = "mw-path-bridge-label";
            lbl.textContent = labelText;
            const code = document.createElement("code");
            code.className = "mw-path-bridge-code";
            code.textContent = codeText;
            side.appendChild(lbl);
            side.appendChild(code);
            return side;
        };

        const arrow = document.createElement("span");
        arrow.className = "mw-path-bridge-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "↔";

        bridge.appendChild(mkSide("Medienwerkzeug liest/schreibt unter", displayLocal));
        bridge.appendChild(arrow);
        bridge.appendChild(mkSide("Emby findet denselben Ordner unter", displayRemote));
        cardEl.appendChild(bridge);

        const ex = document.createElement("div");
        ex.className = "mw-mediaserver-mapping-example";
        ex.textContent = exampleText;
        cardEl.appendChild(ex);
    }

    if (embyPreviewEl) {
        embyPreviewEl.textContent = exampleText;
    }
}

function updateDestinationDropdowns() {
    const nasSelects = ["movie-nas-destination", "mw-wizard-nas-destination", "series-nas-destination"];
    const pcloudSelects = ["movie-pcloud-destination", "mw-wizard-pcloud-destination", "series-pcloud-destination"];

    nasSelects.forEach(selId => {
        const select = document.getElementById(selId);
        if (!select) return;

        const currentVal = select.value;
        select.innerHTML = "";

        currentSettings.sync_categories.forEach(cat => {
            const opt = document.createElement("option");
            opt.value = cat.id;
            opt.textContent = `${cat.name} (NAS: ${cat.nas_sub})`;
            select.appendChild(opt);
        });

        if (currentVal && Array.from(select.options).some(o => o.value === currentVal)) {
            select.value = currentVal;
        } else {
            if ((selId.includes("movie") || selId.includes("wizard")) && Array.from(select.options).some(o => o.value === "1")) {
                select.value = "1";
            } else if (selId.includes("series") && Array.from(select.options).some(o => o.value === "2")) {
                select.value = "2";
            }
        }
    });

    pcloudSelects.forEach(selId => {
        const select = document.getElementById(selId);
        if (!select) return;

        const currentVal = select.value;
        select.innerHTML = "";

        currentSettings.sync_categories.forEach(cat => {
            const opt = document.createElement("option");
            opt.value = cat.id;
            opt.textContent = `${cat.name} (pCloud: ${cat.pcloud_remote})`;
            select.appendChild(opt);
        });

        if (currentVal && Array.from(select.options).some(o => o.value === currentVal)) {
            select.value = currentVal;
        } else {
            if ((selId.includes("movie") || selId.includes("wizard")) && Array.from(select.options).some(o => o.value === "1")) {
                select.value = "1";
            } else if (selId.includes("series") && Array.from(select.options).some(o => o.value === "2")) {
                select.value = "2";
            }
        }
    });
}

function setupDestinationToggles() {
    const pairs = [
        { cb: "movie-option-copy-nas", container: "movie-nas-destination-container" },
        { cb: "movie-option-copy-pcloud", container: "movie-pcloud-destination-container" },
        { cb: "series-option-copy-nas", container: "series-nas-destination-container" },
        { cb: "series-option-copy-pcloud", container: "series-pcloud-destination-container" }
    ];

    pairs.forEach(({ cb, container }) => {
        const checkbox = document.getElementById(cb);
        const cont = document.getElementById(container);
        if (checkbox && cont) {
            const updateVisibility = () => {
                if (checkbox.checked) {
                    cont.classList.remove("hidden");
                } else {
                    cont.classList.add("hidden");
                }
            };
            checkbox.addEventListener("change", updateVisibility);
            updateVisibility();
        }
    });
}

const autoSlugTargetObjects = new WeakSet();

function migrateCategoryTargetKey(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return;
    (currentSettings.sync_categories || []).forEach((cat) => {
        if (cat && cat.targets && typeof cat.targets === "object" && Object.prototype.hasOwnProperty.call(cat.targets, oldId)) {
            if (cat.targets[newId] === undefined) cat.targets[newId] = cat.targets[oldId];
            delete cat.targets[oldId];
        }
    });
}

function allocateUniqueCustomTargetId(candidateRaw, excludeIndex, fallbackBase) {
    const clean = String(candidateRaw || "").toLowerCase().replace(/[^a-z0-9_]/g, "").replace(/^_+|_+$/g, "");
    const base = clean || fallbackBase || `ziel_${excludeIndex + 1}`;
    const used = new Set(["nas", "pcloud"]);
    (currentSettings.storage_targets || []).forEach((t, idx) => {
        if (idx !== excludeIndex && t && t.id) used.add(String(t.id));
    });
    if (!used.has(base)) return base;
    let suffix = excludeIndex + 1;
    let next = `${base}_${suffix}`;
    while (used.has(next)) {
        suffix += 1;
        next = `${base}_${suffix}`;
    }
    return next;
}

function parseStorageNasInput(inputVal) {
    const val = String(inputVal || "").trim().replace(/\/+$/, "");
    if (val.toLowerCase().startsWith("smb://")) {
        const parts = val.substring(6).split("/");
        const host = parts[0] || "";
        const share = parts.slice(1).join("/");
        return { host, share, root_path: share ? `/Volumes/${share}` : "" };
    }
    if (val.startsWith("/")) {
        const parts = val.split("/").filter(Boolean);
        return { host: "", share: parts[parts.length - 1] || "", root_path: val };
    }
    return { host: "", share: "", root_path: val };
}

function slugifyStorageTargetId(rawName, fallback) {
    const base = String(rawName || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    return base || fallback;
}

function cleanStorageSmbAddress(raw) {
    const trimmed = String(raw || "").trim();
    if (trimmed.toLowerCase().startsWith("smb://")) {
        const parts = trimmed.substring(6).split("/");
        return { host: parts[0] || "", share: parts.slice(1).join("/") || null };
    }
    return { host: trimmed, share: null };
}

function renderStorageTargets() {
    const container = document.getElementById("settings-storage-targets-container");
    if (!container) return;
    container.innerHTML = "";
    if (!Array.isArray(currentSettings.storage_targets)) currentSettings.storage_targets = [];
    const openLocalEnabled = isOpenLocalFolderEnabled();
    const isDockerMode = !openLocalEnabled;

    const makeField = (labelText, value, placeholder, onInput, helpText = "") => {
        const wrap = document.createElement("div");
        wrap.className = "mw-storage-field";
        const label = document.createElement("label");
        label.className = "mw-storage-field-label";
        label.textContent = labelText;
        const input = document.createElement("input");
        input.type = "text";
        input.className = "form-select mw-storage-input";
        input.placeholder = placeholder;
        input.value = value || "";
        input.addEventListener("input", (e) => { onInput(e.target.value); setSettingsDirty(true); });
        wrap.appendChild(label);
        wrap.appendChild(input);
        if (helpText) {
            const help = document.createElement("span");
            help.className = "mw-storage-field-help";
            help.textContent = helpText;
            wrap.appendChild(help);
        }
        return { wrap, input };
    };

    currentSettings.storage_targets.forEach((target, index) => {
        const isCloud = classifyStorageTarget(target) === "cloud";
        const isNas = !isCloud;
        const isDefaultSlot = target.id === "nas" || target.id === "pcloud";

        const card = document.createElement("div");
        card.className = "mw-storage-target-card" + (target.enabled === false ? " is-disabled" : "");
        card.dataset.targetId = target.id || "";
        card.dataset.targetKind = isCloud ? "cloud" : "nas";

        // Card header: title, type badge, status chip, active toggle, optional delete
        const header = document.createElement("div");
        header.className = "mw-storage-target-header";
        const headLeft = document.createElement("div");
        headLeft.className = "mw-storage-target-head-main";
        const titleEl = document.createElement("h4");
        titleEl.className = "mw-storage-target-title";
        titleEl.textContent = target.name || target.id || "Speicherziel";
        const typeBadge = document.createElement("span");
        typeBadge.className = `mw-storage-target-badge ${isCloud ? "mw-storage-target-badge--cloud" : "mw-storage-target-badge--nas"}`;
        typeBadge.textContent = isCloud ? "Cloud via rclone" : "NAS / Bibliotheks-Ordner";
        const statusChip = document.createElement("span");
        const syncStatusChip = () => {
            const on = target.enabled !== false;
            statusChip.className = `mw-storage-target-status ${on ? "mw-storage-target-status--active" : "mw-storage-target-status--paused"}`;
            statusChip.textContent = on ? "✓ Aktiv" : "○ Pausiert";
            if (on) card.classList.remove("is-disabled");
            else card.classList.add("is-disabled");
        };
        syncStatusChip();
        headLeft.appendChild(titleEl);
        headLeft.appendChild(typeBadge);
        headLeft.appendChild(statusChip);

        const headRight = document.createElement("div");
        headRight.className = "mw-storage-target-head-actions";
        const toggleLabel = document.createElement("label");
        toggleLabel.className = "mw-storage-target-toggle";
        const enabledCb = document.createElement("input");
        enabledCb.type = "checkbox";
        enabledCb.id = `target-enabled-${index}`;
        enabledCb.checked = target.enabled !== false;
        enabledCb.addEventListener("change", (e) => {
            target.enabled = e.target.checked;
            syncStatusChip();
            setSettingsDirty(true);
            renderSyncCategories();
        });
        const toggleText = document.createElement("span");
        toggleText.textContent = "Aktiv";
        toggleLabel.appendChild(enabledCb);
        toggleLabel.appendChild(toggleText);
        headRight.appendChild(toggleLabel);

        if (!isDefaultSlot) {
            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.className = "btn btn-danger btn-xs";
            deleteBtn.textContent = "✕ Entfernen";
            deleteBtn.onclick = async (e) => {
                e.preventDefault();
                const okDel = await openSettingsConfirmDialog({
                    title: "Speicherziel entfernen",
                    message: `Möchtest du das Speicherziel „${target.name || target.id}“ wirklich entfernen?`,
                    confirmLabel: "Entfernen",
                    cancelLabel: "Abbrechen"
                });
                if (okDel) {
                    currentSettings.storage_targets.splice(index, 1);
                    setSettingsDirty(true);
                    renderStorageTargets();
                    renderSyncCategories();
                }
            };
            headRight.appendChild(deleteBtn);
        }
        header.appendChild(headLeft);
        header.appendChild(headRight);
        card.appendChild(header);

        // Primary body
        const body = document.createElement("div");
        body.className = "mw-storage-target-body";

        let idFieldRef = null;
        const applyTargetIdRename = (newId) => {
            const oldId = target.id;
            if (!newId || newId === oldId) return;
            target.id = newId;
            card.dataset.targetId = newId;
            migrateCategoryTargetKey(oldId, newId);
            if (idFieldRef && idFieldRef.input.value !== newId) idFieldRef.input.value = newId;
            renderSyncCategories();
        };
        const nameField = makeField("Name des Speicherziels:", target.name, isCloud ? "z. B. pCloud Backup" : "z. B. NAS Filme", (val) => {
            target.name = val;
            titleEl.textContent = val || target.id || "Speicherziel";
            if (!isDefaultSlot && autoSlugTargetObjects.has(target)) {
                const slug = slugifyStorageTargetId(val, `ziel_${index + 1}`);
                applyTargetIdRename(allocateUniqueCustomTargetId(slug, index, `ziel_${index + 1}`));
            } else {
                renderSyncCategories();
            }
        });
        body.appendChild(nameField.wrap);

        // Single-field path section (NAS: inside .nas-guided-setup; Cloud: rclone primary + optional sync folder)
        const rcloneField = makeField(
            isCloud ? "Cloud-Zugang (rclone):" : "Cloud-Fallback (rclone, optional):",
            target.rclone_remote,
            "z. B. pcloud: oder gdrive:",
            (val) => { target.rclone_remote = val; }
        );

        let ipField = null, backupIpField = null, shareField = null;
        const buildPathSection = () => {
            const sec = document.createElement("div");
            sec.className = isNas ? "nas-guided-setup mw-storage-path-section" : "mw-storage-path-section";
            const lbl = document.createElement("label");
            lbl.className = "mw-storage-field-label";
            lbl.textContent = isNas
                ? (openLocalEnabled ? "Lokaler Ordner (z. B. auf dem Mac):" : "Ordner in der App (NAS-Pfad):")
                : (openLocalEnabled ? "Lokaler Sync-Ordner (optional, z. B. auf dem Mac):" : "Lokaler Sync-Ordner (optional — bei Direkt-Upload via rclone leer lassen):");

            const row = document.createElement("div");
            row.className = "mw-storage-path-row";
            const pathInput = document.createElement("input");
            pathInput.type = "text";
            pathInput.className = "form-select mw-storage-input";
            pathInput.placeholder = isNas
                ? (isDockerMode ? "z. B. /media" : "z. B. /Volumes/media oder smb://192.168.2.208/media")
                : (isDockerMode ? "optional, falls lokal eingebunden" : "optional, z. B. /Volumes/pCloud");
            pathInput.value = (isNas && openLocalEnabled && !target.root_path && target.nas_ip && target.nas_share)
                ? `smb://${target.nas_ip}/${target.nas_share}`
                : (target.root_path || "");
            pathInput.addEventListener("input", (e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                    target.root_path = "";
                } else if (isNas) {
                    const parsed = parseStorageNasInput(raw);
                    if (parsed.host) { target.nas_ip = parsed.host; if (ipField) ipField.input.value = parsed.host; }
                    if (parsed.share && !target.nas_share) { target.nas_share = parsed.share; if (shareField) shareField.input.value = parsed.share; }
                    target.root_path = parsed.root_path || raw;
                } else {
                    target.root_path = raw;
                }
                setSettingsDirty(true);
                updateMediaserverPathZone();
            });

            const browseBtn = document.createElement("button");
            browseBtn.type = "button";
            browseBtn.className = "btn btn-secondary btn-sm mw-storage-browse-btn";
            browseBtn.textContent = "Ordner wählen";
            if (!openLocalEnabled) {
                if (isNas) {
                    browseBtn.title = "NAS-Ordner in der App auswählen";
                    browseBtn.onclick = (e) => {
                        e.preventDefault();
                        if (typeof window.openFolderPicker !== "function") return;
                        const startPath = pathInput.value.trim() || target.root_path || getPrimaryNasRoot() || "/media";
                        window.openFolderPicker(startPath, "", target, "NAS-Ordner in der App auswählen", (selectedPath) => {
                            pathInput.value = selectedPath;
                            target.root_path = selectedPath;
                            pathInput.dispatchEvent(new Event("input", { bubbles: true }));
                        }, { multiRoot: true });
                    };
                } else {
                    browseBtn.disabled = true;
                    browseBtn.setAttribute("disabled", "true");
                    browseBtn.title = "Bei Cloud-Zielen via rclone wird kein lokaler Container-Ordner benötigt.";
                }
            } else {
                browseBtn.title = "Ordner auswählen";
                browseBtn.onclick = async (e) => {
                    e.preventDefault();
                    try {
                        const data = await (await fetch("/api/browse-folder")).json();
                        if (data.path) {
                            pathInput.value = data.path;
                            target.root_path = data.path;
                            pathInput.dispatchEvent(new Event("input", { bubbles: true }));
                        }
                    } catch (err) { console.error("Browse error:", err); }
                };
            }
            row.appendChild(pathInput);
            row.appendChild(browseBtn);
            sec.appendChild(lbl);
            sec.appendChild(row);
            return sec;
        };

        if (isNas) {
            body.appendChild(buildPathSection());
            const testRow = document.createElement("div");
            testRow.className = "mw-storage-actions-row";
            const btnCheckNas = document.createElement("button");
            btnCheckNas.type = "button";
            btnCheckNas.className = "btn btn-secondary btn-sm mw-storage-test-btn";
            btnCheckNas.textContent = "NAS-Verbindung prüfen";
            const testResultBox = document.createElement("div");
            testResultBox.className = "nas-test-result-box mw-nas-test-result hidden";

            btnCheckNas.addEventListener("click", async () => {
                btnCheckNas.disabled = true;
                btnCheckNas.textContent = "Prüfe…";
                testResultBox.classList.remove("hidden");
                testResultBox.textContent = "Verbindungstest läuft…";
                try {
                    const res = await fetch("/api/nas/test", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            nas_ip: target.nas_ip || "",
                            nas_ip_backup: target.nas_ip_backup || "",
                            nas_share: target.nas_share || "",
                            root_path: target.root_path || ""
                        })
                    });
                    const result = await res.json();
                    testResultBox.innerHTML = "";
                    if (result.error) {
                        const errDiv = document.createElement("div");
                        errDiv.className = "mw-nas-test-summary-err";
                        errDiv.textContent = `Fehler beim Test: ${result.error}`;
                        testResultBox.appendChild(errDiv);
                        return;
                    }
                    const checks = [
                        [result.server_reachable, result.reachable_ip === "Container-Pfad erreichbar" ? "Container-Pfad erreichbar" : `Server erreichbar (${result.reachable_ip || target.nas_ip || "lokal"})`],
                        [result.share_specified, result.share_required === false && !target.nas_share ? "Freigabe (nicht erforderlich)" : `Freigabe (${target.nas_share || "fehlt"})`],
                        [result.local_path_exists, `${isDockerMode ? "Container-Pfad" : "Lokaler Pfad"} vorhanden (${target.root_path || "fehlt"})`],
                        [result.local_path_readable, `${isDockerMode ? "Container-Pfad" : "Lokaler Pfad"} lesbar`],
                        [result.categories_found, "Kategoriepfade gefunden"],
                        [result.media_folders_found, "Bibliotheksordner (Serien/Filme) gefunden"],
                    ];
                    checks.forEach(([ok, text]) => {
                        const line = document.createElement("div");
                        line.className = `mw-nas-test-line ${ok ? "mw-nas-test-ok" : "mw-nas-test-err"}`;
                        line.textContent = `${ok ? "✓" : "✕"} ${text}`;
                        testResultBox.appendChild(line);
                    });
                    if (Array.isArray(result.missing_categories) && result.missing_categories.length > 0) {
                        const warn = document.createElement("div");
                        warn.className = "mw-nas-test-warn";
                        warn.textContent = `Fehlende Kategorie-Ordner: ${result.missing_categories.join(", ")}`;
                        testResultBox.appendChild(warn);
                    }
                    const allOk = checks.every(([ok]) => Boolean(ok));
                    const summary = document.createElement("div");
                    summary.className = allOk ? "mw-nas-test-summary-ok" : "mw-nas-test-summary-err";
                    summary.textContent = allOk ? "✓ NAS-Ordner ist bereit." : "✕ NAS-Ordner ist noch unvollständig konfiguriert.";
                    testResultBox.appendChild(summary);
                } catch (err) {
                    testResultBox.innerHTML = "";
                    const errDiv = document.createElement("div");
                    errDiv.className = "mw-nas-test-summary-err";
                    errDiv.textContent = `Fehler beim Verbindungstest: ${err?.message || err}`;
                    testResultBox.appendChild(errDiv);
                } finally {
                    btnCheckNas.disabled = false;
                    btnCheckNas.textContent = "NAS-Verbindung prüfen";
                }
            });
            testRow.appendChild(btnCheckNas);
            body.appendChild(testRow);
            body.appendChild(testResultBox);
        } else {
            body.appendChild(rcloneField.wrap);
            body.appendChild(buildPathSection());
        }

        // Desktop-only Mac SMB mount details (never rendered under Docker or on Cloud cards)
        if (isNas && openLocalEnabled) {
            const smbDetails = document.createElement("details");
            smbDetails.className = "mw-settings-advanced mw-storage-smb-advanced";
            const smbSummary = document.createElement("summary");
            smbSummary.className = "mw-settings-advanced-summary";
            smbSummary.textContent = "Erweitert: Automatischer Mac-SMB-Mount";
            const smbBody = document.createElement("div");
            smbBody.className = "mw-settings-advanced-body mw-storage-advanced-grid";
            ipField = makeField("Lokale Serveradresse:", target.nas_ip, "z. B. 192.168.2.208", (val) => {
                const c = cleanStorageSmbAddress(val);
                target.nas_ip = c.host;
                if (c.share) { target.nas_share = c.share; if (shareField) shareField.input.value = c.share; }
            });
            backupIpField = makeField("Alternative Serveradresse (Tailscale/VPN):", target.nas_ip_backup, "z. B. 100.74.187.125", (val) => {
                const c = cleanStorageSmbAddress(val);
                target.nas_ip_backup = c.host;
                if (c.share) { target.nas_share = c.share; if (shareField) shareField.input.value = c.share; }
            });
            shareField = makeField("Freigabename:", target.nas_share, "z. B. media", (val) => { target.nas_share = val; });
            smbBody.appendChild(ipField.wrap);
            smbBody.appendChild(backupIpField.wrap);
            smbBody.appendChild(shareField.wrap);
            smbDetails.appendChild(smbSummary);
            smbDetails.appendChild(smbBody);
            body.appendChild(smbDetails);
        }

        // Advanced details: unique ID, custom type switch, optional rclone fallback (for NAS)
        const advDetails = document.createElement("details");
        advDetails.className = "mw-settings-advanced mw-storage-target-advanced";
        const advSummary = document.createElement("summary");
        advSummary.className = "mw-settings-advanced-summary";
        advSummary.textContent = isNas ? "Erweitert: Schlüssel & Cloud-Fallback" : "Erweitert: Schlüssel & Typ";
        const advBody = document.createElement("div");
        advBody.className = "mw-settings-advanced-body mw-storage-advanced-grid";

        idFieldRef = makeField("Eindeutige ID (Schlüssel):", target.id, "z. B. nas_dokus", (val) => {
            autoSlugTargetObjects.delete(target);
            const clean = val.toLowerCase().replace(/[^a-z0-9_]/g, "");
            idFieldRef.input.value = clean;
            if (!clean) return;
            const used = new Set(["nas", "pcloud", ...currentSettings.storage_targets.filter((_, i) => i !== index).map(t => String(t?.id || ""))]);
            if (!used.has(clean)) applyTargetIdRename(clean);
        });
        if (!isDefaultSlot) {
            idFieldRef.input.addEventListener("change", () => {
                const clean = idFieldRef.input.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
                if (!clean) {
                    idFieldRef.input.value = target.id;
                    return;
                }
                const resolved = allocateUniqueCustomTargetId(clean, index, target.id || `ziel_${index + 1}`);
                idFieldRef.input.value = resolved;
                applyTargetIdRename(resolved);
            });
        }
        if (isDefaultSlot) {
            idFieldRef.input.disabled = true;
            idFieldRef.input.title = "Standard-IDs können nicht umbenannt werden.";
        }
        advBody.appendChild(idFieldRef.wrap);

        if (!isDefaultSlot) {
            const typeWrap = document.createElement("div");
            typeWrap.className = "mw-storage-field";
            const typeLbl = document.createElement("label");
            typeLbl.className = "mw-storage-field-label";
            typeLbl.textContent = "Typ des Speichers:";
            const typeSelect = document.createElement("select");
            typeSelect.className = "form-select mw-storage-input";
            [
                ["nas", "NAS / Bibliotheks-Ordner"],
                ["cloud", "Cloud via rclone"]
            ].forEach(([val, txt]) => {
                const opt = document.createElement("option");
                opt.value = val;
                opt.textContent = txt;
                if ((isNas && val === "nas") || (isCloud && val === "cloud")) opt.selected = true;
                typeSelect.appendChild(opt);
            });
            typeSelect.addEventListener("change", (e) => {
                target.type = e.target.value;
                setSettingsDirty(true);
                renderStorageTargets();
                renderSyncCategories();
            });
            typeWrap.appendChild(typeLbl);
            typeWrap.appendChild(typeSelect);
            advBody.appendChild(typeWrap);
        }

        if (isNas) {
            advBody.appendChild(rcloneField.wrap);
        }
        advDetails.appendChild(advSummary);
        advDetails.appendChild(advBody);
        body.appendChild(advDetails);

        card.appendChild(body);
        container.appendChild(card);
    });
}

function renderImportSources() {
    const container = document.getElementById("settings-import-sources-container");
    if (!container) return;
    container.innerHTML = "";
    const openLocalEnabled = isOpenLocalFolderEnabled();

    (currentSettings.import_sources || []).forEach((source, index) => {
        const row = document.createElement("div");
        row.className = "mw-settings-inline-row";

        const input = document.createElement("input");
        input.type = "text";
        input.className = "form-select mw-settings-inline-input";
        input.value = source;
        const onSourceEdit = (e) => { currentSettings.import_sources[index] = e.target.value; setSettingsDirty(true); };
        input.addEventListener("input", onSourceEdit);
        input.addEventListener("change", onSourceEdit);

        const browseBtn = document.createElement("button");
        browseBtn.type = "button";
        browseBtn.className = "btn btn-secondary btn-sm";
        browseBtn.textContent = "Ordner wählen";
        browseBtn.title = openLocalEnabled ? "Ordner auswählen" : "Ordner im Container auswählen";
        browseBtn.onclick = async (e) => {
            e.preventDefault();
            if (!openLocalEnabled) {
                if (typeof window.openFolderPicker !== "function") return;
                const startPath = input.value.trim() || getPrimaryNasRoot() || "/media";
                window.openFolderPicker(startPath, "", null, "Ordner für Downloads/Import auswählen", (selectedPath) => {
                    input.value = selectedPath;
                    currentSettings.import_sources[index] = selectedPath;
                    setSettingsDirty(true);
                }, { multiRoot: true });
            } else {
                try {
                    const data = await (await fetch("/api/browse-folder")).json();
                    if (data.path) { input.value = data.path; currentSettings.import_sources[index] = data.path; setSettingsDirty(true); }
                } catch (err) { console.error("Browse error:", err); }
            }
        };

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-danger btn-sm";
        removeBtn.textContent = "✕";
        removeBtn.setAttribute("aria-label", "Import-Quelle entfernen");
        removeBtn.onclick = () => { currentSettings.import_sources.splice(index, 1); setSettingsDirty(true); renderImportSources(); };

        row.appendChild(input);
        row.appendChild(browseBtn);
        row.appendChild(removeBtn);
        container.appendChild(row);
    });
}

function renderLocalFolders() {
    const container = document.getElementById("settings-local-folders-container");
    if (!container) return;
    container.innerHTML = "";
    if (!currentSettings.local_download_folders) currentSettings.local_download_folders = [];
    const openLocalEnabled = isOpenLocalFolderEnabled();

    currentSettings.local_download_folders.forEach((folder, index) => {
        const row = document.createElement("div");
        row.className = "mw-settings-inline-row";

        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.className = "form-select mw-settings-inline-name";
        nameInput.placeholder = "Name";
        nameInput.value = folder.name || "";
        const onLocalName = (e) => { currentSettings.local_download_folders[index].name = e.target.value; setSettingsDirty(true); };
        nameInput.addEventListener("input", onLocalName);
        nameInput.addEventListener("change", onLocalName);

        const pathInput = document.createElement("input");
        pathInput.type = "text";
        pathInput.className = "form-select mw-settings-inline-input";
        pathInput.placeholder = openLocalEnabled ? "Pfad (z. B. /Users/benutzer/Videos)" : "Pfad (z. B. /downloads)";
        pathInput.value = folder.path || "";
        const onLocalPath = (e) => { currentSettings.local_download_folders[index].path = e.target.value; setSettingsDirty(true); };
        pathInput.addEventListener("input", onLocalPath);
        pathInput.addEventListener("change", onLocalPath);

        const applyPicked = (picked) => {
            pathInput.value = picked;
            currentSettings.local_download_folders[index].path = picked;
            if (!nameInput.value) {
                const parts = picked.split("/").filter(Boolean);
                nameInput.value = parts[parts.length - 1] || "Ordner";
                currentSettings.local_download_folders[index].name = nameInput.value;
            }
            setSettingsDirty(true);
        };

        const browseBtn = document.createElement("button");
        browseBtn.type = "button";
        browseBtn.className = "btn btn-secondary btn-sm";
        browseBtn.textContent = "Ordner wählen";
        browseBtn.onclick = async (e) => {
            e.preventDefault();
            if (!openLocalEnabled) {
                if (typeof window.openFolderPicker !== "function") return;
                window.openFolderPicker(pathInput.value.trim() || getPrimaryNasRoot() || "/media", "", null, "Lokalen Ordner auswählen", applyPicked, { multiRoot: true });
            } else {
                try {
                    const data = await (await fetch("/api/browse-folder")).json();
                    if (data.path) applyPicked(data.path);
                } catch (err) { console.error("Browse error:", err); }
            }
        };

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-danger btn-sm";
        removeBtn.textContent = "✕";
        removeBtn.setAttribute("aria-label", "Lokalen Ordner entfernen");
        removeBtn.onclick = () => { currentSettings.local_download_folders.splice(index, 1); setSettingsDirty(true); renderLocalFolders(); };

        row.appendChild(nameInput);
        row.appendChild(pathInput);
        row.appendChild(browseBtn);
        row.appendChild(removeBtn);
        container.appendChild(row);
    });
}

function renderSyncCategories() {
    const container = document.getElementById("settings-sync-categories-container");
    if (!container) return;
    container.innerHTML = "";
    const cloudHintEl = document.getElementById("settings-sync-cloud-hint");
    if (cloudHintEl) { cloudHintEl.textContent = ""; cloudHintEl.classList.add("hidden"); }

    const categories = Array.isArray(currentSettings.sync_categories) ? currentSettings.sync_categories : [];
    const activeTargets = (currentSettings.storage_targets || []).filter(t => t && t.enabled !== false);
    const openLocalEnabled = isOpenLocalFolderEnabled();

    const tableWrap = document.createElement("div");
    tableWrap.className = "mw-sync-categories-table-wrap";
    const table = document.createElement("table");
    table.className = "mw-sync-categories-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const thName = document.createElement("th");
    thName.textContent = "Kategorie";
    headRow.appendChild(thName);
    activeTargets.forEach((target) => {
        const th = document.createElement("th");
        const isCloud = classifyStorageTarget(target) === "cloud";
        th.textContent = `${target.name || target.id} (${isCloud ? "rclone" : "Ordner"})`;
        headRow.appendChild(th);
    });
    const thAct = document.createElement("th");
    thAct.className = "mw-sync-cat-col-actions";
    thAct.setAttribute("aria-label", "Aktionen");
    headRow.appendChild(thAct);
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    categories.forEach((cat, index) => {
        const tr = document.createElement("tr");

        const tdName = document.createElement("td");
        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.className = "form-select mw-sync-cat-input";
        nameInput.placeholder = "z. B. Filme";
        nameInput.value = cat.name || "";
        const onCatName = (e) => {
            cat.name = e.target.value;
            setSettingsDirty(true);
            updateDestinationDropdowns();
        };
        nameInput.addEventListener("input", onCatName);
        nameInput.addEventListener("change", onCatName);
        tdName.appendChild(nameInput);
        tr.appendChild(tdName);

        activeTargets.forEach((target) => {
            const td = document.createElement("td");
            const cell = document.createElement("div");
            cell.className = "mw-sync-cat-cell";
            const isCloud = classifyStorageTarget(target) === "cloud";
            const isNas = !isCloud;
            const rawRemote = target.rclone_remote || "pcloud";
            const remotePrefix = rawRemote.endsWith(":") ? rawRemote : rawRemote + ":";

            let val = "";
            if (cat.targets && cat.targets[target.id] !== undefined) val = cat.targets[target.id];
            else if (target.id === "nas") val = cat.nas_sub || "";
            else if (target.id === "pcloud") val = cat.pcloud_remote || "";

            const applyCatVal = (newVal) => {
                if (!cat.targets || typeof cat.targets !== "object") cat.targets = {};
                cat.targets[target.id] = newVal;
                if (target.id === "nas") cat.nas_sub = newVal;
                else if (target.id === "pcloud") cat.pcloud_remote = newVal;
                setSettingsDirty(true);
                updateMediaserverPathZone();
            };

            const input = document.createElement("input");
            input.type = "text";
            input.className = "form-select mw-sync-cat-input";
            input.placeholder = isCloud ? `${remotePrefix}04_${cat.name || "Filme"}` : `/${cat.name || "Filme"}`;
            input.value = val || "";
            input.addEventListener("input", (e) => applyCatVal(e.target.value));
            input.addEventListener("change", (e) => applyCatVal(e.target.value));
            cell.appendChild(input);

            if (isNas) {
                const browseBtn = document.createElement("button");
                browseBtn.type = "button";
                browseBtn.className = "btn btn-secondary btn-xs mw-sync-cat-browse-btn";
                browseBtn.textContent = "Ordner";
                browseBtn.title = `Unterordner auf ${target.name || target.id} auswählen`;
                browseBtn.onclick = async (e) => {
                    e.preventDefault();
                    if (!openLocalEnabled) {
                        if (typeof window.openFolderPicker !== "function") return;
                        const rootPath = normalizePickerPath(target.root_path || "/media") || "/media";
                        const cur = input.value.trim();
                        const startPath = cur ? (cur.startsWith("/") ? rootPath + cur : `${rootPath}/${cur}`) : rootPath;
                        const titleStr = cat.name ? `Ordner für ${cat.name} auswählen` : "Unterordner auswählen";
                        window.openFolderPicker(startPath, rootPath, target, titleStr, (selectedPath) => {
                            let subPath = selectedPath;
                            if (subPath.startsWith(rootPath)) subPath = subPath.substring(rootPath.length);
                            if (!subPath.startsWith("/")) subPath = "/" + subPath;
                            input.value = subPath;
                            applyCatVal(subPath);
                        });
                    } else {
                        try {
                            const data = await (await fetch("/api/browse-folder")).json();
                            if (data.path) {
                                let subPath = data.path;
                                const nasRoot = target.root_path || currentSettings.nas_root || "";
                                if (nasRoot && subPath.startsWith(nasRoot)) {
                                    subPath = subPath.substring(nasRoot.length);
                                    if (!subPath.startsWith("/")) subPath = "/" + subPath;
                                }
                                input.value = subPath;
                                applyCatVal(subPath);
                            }
                        } catch (err) { console.error("Browse error:", err); }
                    }
                };
                cell.appendChild(browseBtn);
            } else {
                const infoBtn = document.createElement("button");
                infoBtn.type = "button";
                infoBtn.className = "btn btn-secondary btn-xs mw-sync-cat-info-btn";
                infoBtn.textContent = "Hinweis";
                infoBtn.title = "Hinweis zur Cloud-Pfadeingabe";
                infoBtn.onclick = async (e) => {
                    e.preventDefault();
                    if (openLocalEnabled) {
                        try {
                            const data = await (await fetch("/api/browse-folder")).json();
                            if (data.path) {
                                let subPath = data.path;
                                const pcloudRoot = target.root_path || currentSettings.pcloud_dir || "";
                                if (pcloudRoot && subPath.startsWith(pcloudRoot)) {
                                    subPath = remotePrefix + subPath.substring(pcloudRoot.length).replace(/^\/+/, "");
                                }
                                input.value = subPath;
                                applyCatVal(subPath);
                            }
                        } catch (err) { console.error("Browse error:", err); }
                        return;
                    }
                    if (cloudHintEl) {
                        cloudHintEl.textContent = `${target.name || "Cloud"} wird per rclone synchronisiert und ist nicht als lokaler Ordner durchsuchbar. Trage den Zielpfad direkt ein (z. B. ${remotePrefix}04_${cat.name || "Serien"}).`;
                        cloudHintEl.classList.remove("hidden");
                    }
                };
                cell.appendChild(infoBtn);
            }

            td.appendChild(cell);
            tr.appendChild(td);
        });

        const tdAct = document.createElement("td");
        tdAct.className = "mw-sync-cat-col-actions";
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "btn btn-danger btn-xs";
        removeBtn.textContent = "✕";
        removeBtn.setAttribute("aria-label", `Kategorie ${cat.name || index + 1} entfernen`);
        removeBtn.onclick = () => { currentSettings.sync_categories.splice(index, 1); setSettingsDirty(true); renderSyncCategories(); };
        tdAct.appendChild(removeBtn);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);

    if (categories.length > 0) {
        const idsDetails = document.createElement("details");
        idsDetails.className = "mw-settings-advanced mw-sync-categories-ids-details";
        const summary = document.createElement("summary");
        summary.className = "mw-settings-advanced-summary";
        summary.textContent = "Erweitert: Interne Kategorie-IDs";
        idsDetails.appendChild(summary);
        const idsGrid = document.createElement("div");
        idsGrid.className = "mw-settings-advanced-body mw-sync-categories-ids-grid";
        categories.forEach((cat, idx) => {
            const field = document.createElement("label");
            field.className = "mw-storage-field";
            const lbl = document.createElement("span");
            lbl.className = "mw-storage-field-label";
            lbl.textContent = `${cat.name || `Kategorie ${idx + 1}`} — ID:`;
            const idIn = document.createElement("input");
            idIn.type = "text";
            idIn.className = "form-select mw-sync-cat-id-input";
            idIn.value = cat.id || "";
            idIn.placeholder = String(idx + 1);
            const onCatId = (e) => { const v = e.target.value.trim(); if (v) cat.id = v; setSettingsDirty(true); };
            idIn.addEventListener("input", onCatId);
            idIn.addEventListener("change", onCatId);
            field.appendChild(lbl);
            field.appendChild(idIn);
            idsGrid.appendChild(field);
        });
        idsDetails.appendChild(idsGrid);
        container.appendChild(idsDetails);
    }
}

const SERVER_RESTART_BUTTON_HTML = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-power" style="height:12px; width:12px; margin-right:6px;"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></svg>Server neu starten';

function restoreServerRestartButton(button) {
    button.disabled = false;
    button.innerHTML = SERVER_RESTART_BUTTON_HTML;
}

async function waitForServerRestart(fetchStatus = () => fetch("/api/status"), options = {}) {
    const maxAttempts = options.maxAttempts ?? 60;
    const pollDelayMs = options.pollDelayMs ?? 1000;
    const sleep = options.sleep ?? ((delay) => new Promise((resolve) => setTimeout(resolve, delay)));

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        await sleep(pollDelayMs);
        try {
            const response = await fetchStatus();
            if (response.ok) {
                return true;
            }
        } catch (error) {
            // A short connection failure is expected while the process restarts.
        }
    }
    return false;
}

function updateEmbyPasswordHint() {
    document.getElementById("settings-emby-password-hint")?.classList?.toggle?.("hidden", appAuthRequired === true || Boolean(currentSettings?.password_hash));
}

function setEmbyPathsPanelOpen(open) {
    document.getElementById("settings-emby-paths-panel")?.classList?.toggle?.("hidden", !open);
    document.getElementById("btn-settings-emby-paths-toggle")?.setAttribute?.("aria-expanded", open ? "true" : "false");
}

function isHttpsEmbyUrl(rawUrl) {
    return /^https:\/\//i.test(String(rawUrl || "").trim());
}

function updateEmbySettingsVisibility() {
    const $id = (id) => document.getElementById(id);
    const block = $id("settings-emby-block");
    block?.classList?.toggle?.("hidden", $id("settings-media-server")?.value !== "emby");
    const on = Boolean($id("settings-emby-enabled")?.checked);
    const fields = $id("settings-emby-fields");
    fields?.classList?.toggle?.("is-disabled", !on);
    const tlsOption = block?.querySelector?.(".mw-emby-tls-option") || $id("settings-emby-allow-self-signed")?.closest?.(".mw-emby-tls-option");
    const isHttps = isHttpsEmbyUrl($id("settings-emby-url")?.value);
    tlsOption?.classList?.toggle?.("hidden", !isHttps);
    const keyIn = $id("settings-emby-api-key"), delBtn = $id("settings-emby-api-key-delete"), confirmEl = $id("settings-emby-api-key-confirm"), testBtn = $id("btn-settings-emby-test");
    const hasActiveKey = Boolean(keyIn?.dataset?.hasKey === "true" && keyIn.dataset.deleted !== "true" && keyIn.dataset.pendingDelete !== "true");
    if (!on && confirmEl) {
        confirmEl.style.display = "none";
        if (delBtn && hasActiveKey) delBtn.style.display = "";
    }
    const setDis = (el, dis) => {
        if (!el) return;
        el.disabled = dis;
        if (dis) el.setAttribute?.("disabled", "true");
        else el.removeAttribute?.("disabled");
    };
    const controls = new Set(["settings-emby-url", "settings-emby-api-key", "settings-emby-api-key-delete", "settings-emby-api-key-confirm-yes", "settings-emby-api-key-confirm-no", "settings-emby-allow-self-signed", "settings-emby-auto-sync", "settings-emby-local-prefix", "settings-emby-remote-prefix", "btn-settings-browse-emby-local", "btn-settings-emby-test", "btn-settings-emby-paths-toggle"].map($id).filter(Boolean));
    for (const sel of ["input", "button", "select", "textarea"]) for (const el of fields?.querySelectorAll?.(sel) || []) controls.add(el);
    for (const el of controls) {
        if (el === delBtn) setDis(el, !(on && hasActiveKey));
        else if (el === testBtn && testBtn?.dataset?.busy === "true") setDis(el, true);
        else setDis(el, !on);
    }
    updateEmbyPasswordHint();
    updateMediaserverPathZone();
}

async function runEmbyConnectionTest() {
    const $id = (id) => document.getElementById(id);
    const testBtn = $id("btn-settings-emby-test"), resultBox = $id("settings-emby-test-result"), keyIn = $id("settings-emby-api-key");
    if (!resultBox || !$id("settings-emby-enabled")?.checked) return;
    const rawKey = String(keyIn?.value || "").trim();
    const isEditedKey = Boolean(keyIn && rawKey && !rawKey.includes("****") && keyIn.dataset?.deleted !== "true" && rawKey !== String(keyIn.dataset?.original || ""));
    const embyUrl = String($id("settings-emby-url")?.value || "").trim();
    const body = { emby_url: embyUrl, emby_allow_self_signed: isHttpsEmbyUrl(embyUrl) ? Boolean($id("settings-emby-allow-self-signed")?.checked) : false };
    if (isEditedKey) body.emby_api_key = rawKey;
    const nasRootInMemory = String($id("settings-nas-root")?.value || currentSettings?.nas_root || "").trim();
    if (nasRootInMemory) body.nas_root = nasRootInMemory;
    if (Array.isArray(currentSettings?.storage_targets) && currentSettings.storage_targets.length) body.storage_targets = currentSettings.storage_targets;
    if (Array.isArray(currentSettings?.sync_categories) && currentSettings.sync_categories.length) body.sync_categories = currentSettings.sync_categories;
    const renderMsg = (text, kind) => {
        resultBox.innerHTML = "";
        resultBox.classList.remove("hidden", "is-success", "is-error", "is-warning");
        if (kind) resultBox.classList.add(kind);
        const line = document.createElement("div");
        line.className = "mw-emby-test-summary";
        line.textContent = isEditedKey ? String(text || "").split(rawKey).join("***") : String(text || "");
        resultBox.appendChild(line);
    };
    const mkBtn = (cls, text, disNow, onClick) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = `btn btn-secondary btn-xs ${cls}`; b.textContent = text;
        b.disabled = disNow; if (disNow) b.setAttribute("disabled", "true");
        b.addEventListener("click", () => { if (!b.disabled && $id("settings-emby-enabled")?.checked) onClick(); });
        return b;
    };
    const appendMappingDetails = (pm) => {
        const examples = (Array.isArray(pm.examples) ? pm.examples : []).filter((ex) => ex && typeof ex === "object").slice(0, 3);
        if (examples.length) {
            const ul = document.createElement("ul"); ul.className = "mw-emby-mapping-examples";
            for (const ex of examples) { const li = document.createElement("li"); li.textContent = `${String(ex.local_path || "")} ↔ ${String(ex.emby_path || "")}`; ul.appendChild(li); }
            resultBox.appendChild(ul);
        }
        const unmatched = (Array.isArray(pm.unmatched_categories) ? pm.unmatched_categories : []).filter((c) => String(c || "").trim());
        if (unmatched.length) {
            const w = document.createElement("div"); w.className = "mw-emby-mapping-unmatched";
            w.textContent = `Hinweis: Ohne automatische Zuordnung: ${unmatched.join(", ")}.`;
            resultBox.appendChild(w);
        }
    };
    if (testBtn) { testBtn.dataset.busy = "true"; testBtn.disabled = true; testBtn.setAttribute?.("disabled", "true"); }
    renderMsg("Verbindung zu Emby wird geprüft…", "");
    try {
        const res = await fetch("/api/collections/emby/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const data = await res?.json?.().catch(() => null);
        if (!res?.ok || !data?.ok) {
            const srv = data?.server_name ? `${data.server_name}${data.version ? ` (${data.version})` : ""}: ` : "";
            renderMsg(`${srv}${data?.locations_error || data?.error || data?.message || `Verbindung fehlgeschlagen (HTTP ${res?.status ?? "Fehler"}).`}`, "is-error");
            return;
        }
        renderMsg(`Verbunden: ${data.server_name || "Emby"}${data.version ? ` · Version ${data.version}` : ""}`, "is-success");
        const locs = (Array.isArray(data.locations) ? data.locations : []).filter((l) => String(l || "").trim());
        const pm = data.path_mapping && typeof data.path_mapping === "object" ? data.path_mapping : null;
        const disNow = !$id("settings-emby-enabled")?.checked;
        let showLocationsList = locs.length > 0;
        const addNote = (txt) => { const n = document.createElement("div"); n.className = "mw-emby-mapping-note"; n.textContent = txt; resultBox.appendChild(n); return n; };

        if (pm && pm.status === "detected" && pm.local_prefix && pm.remote_prefix) {
            showLocationsList = false;
            const localIn = $id("settings-emby-local-prefix"), remoteIn = $id("settings-emby-remote-prefix");
            const bothEmpty = !String(localIn?.value || "").trim() && !String(remoteIn?.value || "").trim();
            const row = document.createElement("div"); row.className = "mw-emby-mapping-actions";
            if (bothEmpty) {
                if (localIn) localIn.value = String(pm.local_prefix);
                if (remoteIn) remoteIn.value = String(pm.remote_prefix);
                setEmbyPathsPanelOpen(false);
                updateMediaserverPathZone();
                addNote(`Bibliotheks-Ordner automatisch erkannt: ${pm.local_prefix} ↔ ${pm.remote_prefix}`);
                appendMappingDetails(pm);
            } else {
                const note = addNote(`Bibliotheks-Ordner erkannt: ${pm.local_prefix} ↔ ${pm.remote_prefix} (bestehende Eingabe wurde nicht überschrieben).`);
                appendMappingDetails(pm);
                row.appendChild(mkBtn("mw-emby-mapping-apply-btn", "Erkannte Stamm-Ordner übernehmen", disNow, () => {
                    if (localIn) localIn.value = String(pm.local_prefix);
                    if (remoteIn) remoteIn.value = String(pm.remote_prefix);
                    note.textContent = `Bibliotheks-Ordner automatisch erkannt: ${pm.local_prefix} ↔ ${pm.remote_prefix}`;
                    setEmbyPathsPanelOpen(true);
                    updateMediaserverPathZone();
                }));
            }
            row.appendChild(mkBtn("mw-emby-details-btn", "Details anpassen", disNow, () => setEmbyPathsPanelOpen(true)));
            resultBox.appendChild(row);
        } else if (pm && pm.status === "identical") {
            showLocationsList = false;
            addNote("Bibliotheks-Ordner stimmen 1:1 überein — keine Pfad-Übersetzung nötig.");
            appendMappingDetails(pm);
            const row = document.createElement("div"); row.className = "mw-emby-mapping-actions";
            row.appendChild(mkBtn("mw-emby-details-btn", "Details anpassen", disNow, () => setEmbyPathsPanelOpen(true)));
            resultBox.appendChild(row);
        } else if (pm && (pm.status === "ambiguous" || pm.status === "no_match") && locs.length > 0) {
            addNote(pm.status === "ambiguous"
                ? "Emby nutzt mehrere unterschiedliche Stamm-Ordner — bitte wähle die passenden Pfad-Präfixe manuell aus."
                : "Stamm-Ordner konnten nicht automatisch zugeordnet werden — bitte wähle einen Emby-Pfad aus oder trage die Präfixe manuell ein.");
            setEmbyPathsPanelOpen(true);
        }

        if (showLocationsList) {
            const title = document.createElement("div"), ul = document.createElement("ul");
            title.className = "mw-emby-locations-title"; title.textContent = "Erkannte Emby-Bibliothekspfade:";
            ul.className = "mw-emby-locations-list";
            for (const loc of locs) {
                const li = document.createElement("li"), code = document.createElement("code"), btn = document.createElement("button");
                li.className = "mw-emby-location-item"; code.textContent = String(loc);
                btn.type = "button"; btn.className = "btn btn-secondary btn-xs mw-emby-location-apply-btn"; btn.textContent = "Als Emby-Pfad übernehmen";
                btn.disabled = disNow;
                if (disNow) btn.setAttribute("disabled", "true");
                btn.addEventListener("click", () => { if (btn.disabled || !$id("settings-emby-enabled")?.checked) return; const rem = $id("settings-emby-remote-prefix"); if (rem) { rem.value = String(loc); rem.focus?.(); } setEmbyPathsPanelOpen(true); });
                li.appendChild(code); li.appendChild(btn); ul.appendChild(li);
            }
            resultBox.appendChild(title); resultBox.appendChild(ul);
        }
    } catch (err) {
        renderMsg(err?.message || "Netzwerkfehler beim Emby-Verbindungstest.", "is-error");
    } finally {
        if (testBtn) {
            delete testBtn.dataset.busy;
            const dis = !$id("settings-emby-enabled")?.checked;
            testBtn.disabled = dis;
            if (dis) testBtn.setAttribute?.("disabled", "true");
            else testBtn.removeAttribute?.("disabled");
        }
    }
}

// Bind Settings Events
document.addEventListener("DOMContentLoaded", () => {
    initSettingsTabNavigation();

    document.getElementById("settings-media-server")?.addEventListener("change", updateEmbySettingsVisibility);
    document.getElementById("settings-emby-enabled")?.addEventListener("change", updateEmbySettingsVisibility);
    document.getElementById("settings-emby-url")?.addEventListener("input", updateEmbySettingsVisibility);
    document.getElementById("settings-emby-url")?.addEventListener("change", updateEmbySettingsVisibility);
    document.getElementById("settings-emby-local-prefix")?.addEventListener("input", updateMediaserverPathZone);
    document.getElementById("settings-emby-local-prefix")?.addEventListener("change", updateMediaserverPathZone);
    document.getElementById("settings-emby-remote-prefix")?.addEventListener("input", updateMediaserverPathZone);
    document.getElementById("settings-emby-remote-prefix")?.addEventListener("change", updateMediaserverPathZone);
    document.getElementById("btn-settings-jump-emby")?.addEventListener("click", () => {
        openSettingsSection("settings-emby-block");
    });
    document.getElementById("btn-settings-emby-paths-toggle")?.addEventListener("click", () => {
        if (!document.getElementById("settings-emby-enabled")?.checked) return;
        setEmbyPathsPanelOpen(Boolean(document.getElementById("settings-emby-paths-panel")?.classList?.contains("hidden")));
    });
    document.getElementById("btn-settings-emby-test")?.addEventListener("click", runEmbyConnectionTest);

    const KEY_FIELD_IDS = [
        "settings-tmdb-key",
        "settings-tvdb-key",
        "settings-emby-api-key",
        "settings-telegram-token",
        "settings-telegram-chat-id",
        "settings-whatsapp-apikey",
        "settings-whatsapp-phone"
    ];
    const IMMEDIATE_SAVE_FIELD_IDS = new Set([
        "settings-app-theme",
        "settings-current-password",
        "settings-new-password"
    ]);
    const markSettingsDirtyFromEvent = (e) => {
        const target = e?.target;
        if (!target) return;
        if (target.id && IMMEDIATE_SAVE_FIELD_IDS.has(target.id)) return;
        if (target.closest?.("#settings-save-bar")) return;
        setSettingsDirty(true);
    };
    const settingsViewEl = document.getElementById("view-settings");
    if (settingsViewEl) {
        settingsViewEl.addEventListener("input", markSettingsDirtyFromEvent);
        settingsViewEl.addEventListener("change", markSettingsDirtyFromEvent);
    }
    KEY_FIELD_IDS.forEach((fieldId) => {
        document.getElementById(`${fieldId}-confirm-yes`)?.addEventListener("click", () => setSettingsDirty(true));
    });

    const btnDiscardSettings = document.getElementById("btn-discard-settings");
    if (btnDiscardSettings) {
        btnDiscardSettings.addEventListener("click", () => {
            if (savedSettingsSnapshot) {
                currentSettings = cloneSettingsData(savedSettingsSnapshot);
            }
            applySettingsToForm(currentSettings);
            setSettingsDirty(false);
            showSettingsFeedback("Ungespeicherte Änderungen wurden verworfen.", "info");
        });
    }

    const btnSaveSettings = document.getElementById("btn-save-settings");
    if (btnSaveSettings) {
        btnSaveSettings.addEventListener("click", async () => {
            // Validation Gate: Check all masked fields
            const validation = validateAllMaskedFields(KEY_FIELD_IDS);
            if (!validation.valid) {
                const firstErr = validation.errors[0];
                focusSettingsField(firstErr.fieldId);
                showSettingsFeedback("Fehler beim Speichern: " + firstErr.error, "error");
                return;
            }

            const changed = validation.changedFields;
            const checkDepUpdatesEl = document.getElementById("settings-check-dependency-updates");
            const embyUrlVal = (document.getElementById("settings-emby-url")?.value || "").trim();
            const embyTlsEl = document.getElementById("settings-emby-allow-self-signed");
            const embyAutoSyncEl = document.getElementById("settings-emby-auto-sync");
            const embyAllowSelfSigned = isHttpsEmbyUrl(embyUrlVal) ? Boolean(embyTlsEl?.checked) : false;
            if (!isHttpsEmbyUrl(embyUrlVal) && embyTlsEl) {
                embyTlsEl.checked = false;
            }
            const payload = {
                inbox_dir: document.getElementById("settings-inbox-dir")?.value || "",
                outbox_dir: document.getElementById("settings-outbox-dir")?.value || "",
                check_dependency_updates: checkDepUpdatesEl ? checkDepUpdatesEl.checked : false,

                trash_auto_empty: document.getElementById("settings-trash-auto-empty")?.checked || false,
                trash_retention_days: (() => { const val = parseInt(document.getElementById("settings-trash-retention-days")?.value, 10); return isNaN(val) ? 7 : val; })(),

                open_outbox_finder: document.getElementById("settings-open-outbox-finder")?.checked || false,
                open_nas_finder: document.getElementById("settings-open-nas-finder")?.checked || false,
                open_pcloud_finder: document.getElementById("settings-open-pcloud-finder")?.checked || false,

                notify_macos: document.getElementById("settings-notify-macos")?.checked || false,
                notify_telegram: document.getElementById("settings-notify-telegram")?.checked || false,
                notify_whatsapp: document.getElementById("settings-notify-whatsapp")?.checked || false,
                notify_min_size_macos: parseInt(document.getElementById("settings-notify-min-size-macos")?.value, 10) || 0,
                notify_min_size_telegram: parseInt(document.getElementById("settings-notify-min-size-telegram")?.value, 10) || 0,
                notify_min_size_whatsapp: parseInt(document.getElementById("settings-notify-min-size-whatsapp")?.value, 10) || 0,
                notify_only_end: document.getElementById("settings-notify-only-end")?.checked || false,

                smart_conversion_default: document.getElementById("settings-smart-conversion-default")?.checked || false,
                show_console: document.getElementById("settings-show-console")?.checked || false,
                telemetry_enabled: document.getElementById("settings-telemetry-enabled")?.checked || false,
                app_theme: document.getElementById("settings-app-theme")?.value || "deep-space",
                media_server: document.getElementById("settings-media-server")?.value || "",
                emby_enabled: document.getElementById("settings-emby-enabled")?.checked || false,
                emby_url: embyUrlVal,
                emby_allow_self_signed: embyAllowSelfSigned,
                emby_auto_sync: embyAutoSyncEl ? Boolean(embyAutoSyncEl.checked) : (currentSettings?.emby_auto_sync !== false),
                emby_local_path_prefix: (document.getElementById("settings-emby-local-prefix")?.value || "").trim(),
                emby_remote_path_prefix: (document.getElementById("settings-emby-remote-prefix")?.value || "").trim(),

                folder_monitor_enabled: document.getElementById("set-monitor-enabled")?.checked || false,
                folder_monitor_inbox_threshold_gb: parseFloat(document.getElementById("set-monitor-inbox-gb")?.value) || 50.0,
                folder_monitor_outbox_threshold_gb: parseFloat(document.getElementById("set-monitor-outbox-gb")?.value) || 50.0,
                folder_monitor_interval_minutes: parseInt(document.getElementById("set-monitor-interval")?.value, 10) || 30,

                folder_monitor_notify_macos: document.getElementById("set-monitor-notify-macos")?.checked || false,
                folder_monitor_notify_telegram: document.getElementById("set-monitor-notify-telegram")?.checked || false,
                folder_monitor_notify_whatsapp: document.getElementById("set-monitor-notify-whatsapp")?.checked || false,

                import_sources: (currentSettings.import_sources || []).filter(s => s.trim() !== ""),
                sync_categories: (currentSettings.sync_categories || []).filter(c => c.id.trim() !== "" && c.name.trim() !== ""),
                local_download_folders: (currentSettings.local_download_folders || []).filter(f => f.path && f.path.trim() !== ""),
                storage_targets: (currentSettings.storage_targets || []).filter(t => t.id && t.id.trim() !== "")
            };

            // Atomic single-POST credential updates (only changed fields)
            if ("settings-tmdb-key" in changed) {
                payload.tmdb_api_key = changed["settings-tmdb-key"];
            }
            if ("settings-tvdb-key" in changed) {
                payload.tvdb_api_key = changed["settings-tvdb-key"];
            }
            if ("settings-telegram-token" in changed) {
                payload.telegram_token = changed["settings-telegram-token"];
            }
            if ("settings-telegram-chat-id" in changed) {
                payload.telegram_chat_id = changed["settings-telegram-chat-id"];
            }
            if ("settings-whatsapp-apikey" in changed) {
                payload.whatsapp_apikey = changed["settings-whatsapp-apikey"];
            }
            if ("settings-whatsapp-phone" in changed) {
                payload.whatsapp_phone = changed["settings-whatsapp-phone"];
            }
            if ("settings-emby-api-key" in changed) {
                payload.emby_api_key = changed["settings-emby-api-key"];
            }

            try {
                const response = await fetch("/api/settings", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });

                if (response.ok) {
                    showSettingsFeedback("✓ Einstellungen erfolgreich gespeichert.", "success");
                    await loadSettings();
                } else {
                    const errData = await response.json().catch(() => ({}));
                    if (errData && errData.field) {
                        focusSettingsField(errData.field);
                    }
                    showSettingsFeedback("Fehler beim Speichern: " + (errData?.error || response.statusText || "Unbekannter Fehler"), "error");
                }
            } catch (e) {
                showSettingsFeedback("Verbindungsfehler beim Speichern: " + (e?.message || e), "error");
            }
        });
    }

    const btnRestartServer = document.getElementById("btn-restart-server");
    if (btnRestartServer) {
        btnRestartServer.addEventListener("click", async () => {
            const confirmed = await openSettingsConfirmDialog({
                title: "Server neu starten",
                message: "Bist du sicher, dass du den Server neu starten möchtest? Laufende Aufträge könnten unterbrochen werden.",
                confirmLabel: "Server neu starten",
                cancelLabel: "Abbrechen"
            });
            if (!confirmed) {
                return;
            }

            btnRestartServer.disabled = true;
            btnRestartServer.innerHTML = '<span style="display:inline-flex; align-items:center; gap:6px;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="animation: spin 1s linear infinite; height: 14px; width: 14px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Starte neu...</span>';

            try {
                const response = await fetch("/api/system/restart", {
                    method: "POST"
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data.status === "busy") {
                        showSettingsFeedback("Neustart abgebrochen: " + (data.message || "Aktiver Vorgang läuft."), "error");
                        restoreServerRestartButton(btnRestartServer);
                    } else if (data.status === "restarting") {
                        showSettingsFeedback("Server startet neu… Warte auf Rückmeldung.", "info");
                        appendConsoleLog("[System]: Server startet neu... Warte auf Neustart.");
                        expandConsole();
                        const serverIsOnline = await waitForServerRestart();
                        if (serverIsOnline) {
                            appendConsoleLog("[System]: Server wieder online. Lade Seite neu...");
                            setTimeout(() => {
                                location.reload();
                            }, 500);
                        } else {
                            appendConsoleLog("[System]: Neustart nach 60 Sekunden nicht abgeschlossen.");
                            showSettingsFeedback("Der Server wurde innerhalb von 60 Sekunden nicht wieder erreichbar. Bitte prüfe den Container-Status und die Server-Logs.", "error");
                            restoreServerRestartButton(btnRestartServer);
                        }
                    } else {
                        showSettingsFeedback("Der Server hat den Neustart-Befehl nicht bestätigt.", "error");
                        restoreServerRestartButton(btnRestartServer);
                    }
                } else {
                    showSettingsFeedback("Fehler beim Senden des Neustart-Befehls.", "error");
                    restoreServerRestartButton(btnRestartServer);
                }
            } catch (e) {
                appendConsoleLog("[System]: Verbindung getrennt. Warte auf Server...");
                const serverIsOnline = await waitForServerRestart();
                if (serverIsOnline) {
                    appendConsoleLog("[System]: Server wieder online. Lade Seite neu...");
                    setTimeout(() => {
                        location.reload();
                    }, 500);
                } else {
                    appendConsoleLog("[System]: Neustart nach 60 Sekunden nicht abgeschlossen.");
                    showSettingsFeedback("Der Server wurde innerhalb von 60 Sekunden nicht wieder erreichbar. Bitte prüfe den Container-Status und die Server-Logs.", "error");
                    restoreServerRestartButton(btnRestartServer);
                }
            }
        });
    }

    const btnCheckDeps = document.getElementById("btn-check-dependencies");
    if (btnCheckDeps) {
        btnCheckDeps.addEventListener("click", () => {
            checkDependencies(true);
        });
    }

    const btnCheckAppUpdate = document.getElementById("btn-check-app-update");
    if (btnCheckAppUpdate) {
        btnCheckAppUpdate.addEventListener("click", () => {
            checkAppUpdate();
        });
    }

    // Storage Targets Help Modal
    const btnStorageHelp = document.getElementById("btn-storage-help");
    const linkRcloneSetup = document.getElementById("link-rclone-setup");
    const storageHelpModal = document.getElementById("storage-help-modal");
    const btnCloseStorageHelp = document.getElementById("btn-close-storage-help");
    const btnCloseStorageHelpOk = document.getElementById("btn-close-storage-help-ok");

    const openStorageHelp = () => {
        if (storageHelpModal) {
            storageHelpModal.classList.remove("hidden");
            setTimeout(() => {
                storageHelpModal.style.opacity = "1";
                storageHelpModal.style.pointerEvents = "auto";
            }, 10);
        }
    };

    const closeStorageHelp = () => {
        if (storageHelpModal) {
            storageHelpModal.style.opacity = "0";
            storageHelpModal.style.pointerEvents = "none";
            setTimeout(() => {
                storageHelpModal.classList.add("hidden");
            }, 300);
        }
    };

    if (btnStorageHelp) btnStorageHelp.addEventListener("click", openStorageHelp);
    if (linkRcloneSetup) linkRcloneSetup.addEventListener("click", openStorageHelp);
    if (btnCloseStorageHelp) btnCloseStorageHelp.addEventListener("click", closeStorageHelp);
    if (btnCloseStorageHelpOk) btnCloseStorageHelpOk.addEventListener("click", closeStorageHelp);

    // Docker Folder View Modal Listeners
    document.getElementById("btn-close-docker-folder-view")?.addEventListener("click", () => {
        document.getElementById("modal-docker-folder-view").classList.add("hidden");
    });
    document.getElementById("btn-docker-folder-view-ok")?.addEventListener("click", () => {
        document.getElementById("modal-docker-folder-view").classList.add("hidden");
    });
    document.getElementById("btn-docker-folder-copy-path")?.addEventListener("click", () => {
        const pathText = document.getElementById("docker-folder-view-path").textContent;
        navigator.clipboard.writeText(pathText).then(() => {
            const btn = document.getElementById("btn-docker-folder-copy-path");
            const oldHtml = btn.innerHTML;
            btn.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; color:var(--success);"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" style="height:12px; width:12px;"><polyline points="20 6 9 17 4 12"/></svg>Kopiert!</span>`;
            setTimeout(() => btn.innerHTML = oldHtml, 2000);
        });
    });

    const btnAddSource = document.getElementById("btn-settings-add-source");
    if (btnAddSource) {
        btnAddSource.addEventListener("click", () => {
            if (!Array.isArray(currentSettings.import_sources)) currentSettings.import_sources = [];
            currentSettings.import_sources.push("");
            setSettingsDirty(true);
            renderImportSources();
        });
    }

    const btnDockerImportPick = document.getElementById("btn-docker-import-pick");
    if (btnDockerImportPick) {
        btnDockerImportPick.addEventListener("click", (e) => {
            e.preventDefault();
            if (typeof window.openFolderPicker !== "function") return;
            const startPath = getPrimaryNasRoot() || "/media";
            window.openFolderPicker(startPath, "", null, "Import-Ordner auswählen", (selectedPath) => {
                const picked = String(selectedPath || "").trim();
                if (!picked) return;
                if (!Array.isArray(currentSettings.import_sources)) currentSettings.import_sources = [];
                if (!currentSettings.import_sources.includes(picked)) {
                    const emptyIdx = currentSettings.import_sources.findIndex((s) => !String(s || "").trim());
                    if (emptyIdx !== -1) currentSettings.import_sources[emptyIdx] = picked;
                    else currentSettings.import_sources.push(picked);
                }
                setSettingsDirty(true);
                renderImportSources();
            }, { multiRoot: true });
        });
    }

    const nextNumericCategoryId = () => {
        const used = new Set((currentSettings.sync_categories || []).map(c => String(c?.id || "").trim()));
        let n = 1;
        while (used.has(String(n))) n += 1;
        return String(n);
    };

    const btnGenerateDefaults = document.getElementById("btn-settings-generate-default-categories");
    if (btnGenerateDefaults) {
        btnGenerateDefaults.addEventListener("click", async () => {
            if (!Array.isArray(currentSettings.sync_categories)) currentSettings.sync_categories = [];
            const nasTarget = (currentSettings.storage_targets || []).find(t => t && (t.id === "nas" || classifyStorageTarget(t) === "nas"));
            const nasId = nasTarget?.id || "nas";
            const primaryRoot = getPrimaryNasRoot(currentSettings) || "/media";

            let detectedSubfolders = [];
            try {
                const res = await fetch(`/api/list-subfolders?path=${encodeURIComponent(primaryRoot)}`);
                if (res && res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data?.subfolders)) detectedSubfolders = data.subfolders;
                }
            } catch (err) {
                console.warn("Konnte Unterordner für Standard-Kategorien nicht abrufen:", err);
            }

            const findMatchingSub = (aliases) => {
                const lowerMap = new Map(detectedSubfolders.map(s => [String(s).trim().toLowerCase(), String(s).trim()]));
                for (const alias of aliases) {
                    if (lowerMap.has(alias)) return "/" + lowerMap.get(alias);
                }
                return null;
            };

            const presets = [
                { name: "Filme", fallbackSub: "/Filme", aliases: ["filme", "movies", "kino", "spielfilme"] },
                { name: "Serien", fallbackSub: "/Serien", aliases: ["serien", "series", "tv", "tv-shows", "tv shows"] },
                { name: "Dokus", fallbackSub: "/Dokus", aliases: ["dokus", "dokumentationen", "documentaries", "doku"] },
                { name: "Doku-Serien", fallbackSub: null, aliases: ["doku-serien", "dokuserien", "doku serien"] },
            ];

            let matchedCount = 0;
            presets.forEach((preset) => {
                const detected = findMatchingSub(preset.aliases);
                const chosenSub = detected || preset.fallbackSub;
                if (!chosenSub) return;
                if (detected) matchedCount += 1;
                const existing = currentSettings.sync_categories.find(
                    c => c && (String(c.name || "").trim().toLowerCase() === preset.name.toLowerCase())
                );
                if (existing) {
                    if (!existing.targets || typeof existing.targets !== "object") existing.targets = {};
                    if (detected || !existing.targets[nasId]) existing.targets[nasId] = chosenSub;
                    if (detected || !existing.nas_sub) existing.nas_sub = chosenSub;
                } else {
                    const targetsObj = { [nasId]: chosenSub };
                    currentSettings.sync_categories.push({
                        id: nextNumericCategoryId(),
                        name: preset.name,
                        nas_sub: chosenSub,
                        pcloud_remote: "",
                        targets: targetsObj
                    });
                }
            });

            setSettingsDirty(true);
            renderSyncCategories();
            updateMediaserverPathZone();
            showSettingsFeedback(
                matchedCount > 0
                    ? `${matchedCount} vorhandene Ordner unter ${primaryRoot} automatisch zugeordnet (noch nicht gespeichert).`
                    : "Standard-Kategorien (Filme, Serien, Dokus) vorbelegt (noch nicht gespeichert).",
                "info"
            );
        });
    }

    const btnAddCategory = document.getElementById("btn-settings-add-category");
    if (btnAddCategory) {
        btnAddCategory.addEventListener("click", () => {
            if (!Array.isArray(currentSettings.sync_categories)) currentSettings.sync_categories = [];
            currentSettings.sync_categories.push({ id: nextNumericCategoryId(), name: "", nas_sub: "", pcloud_remote: "", targets: {} });
            setSettingsDirty(true);
            renderSyncCategories();
        });
    }

    const btnAddTarget = document.getElementById("btn-settings-add-target");
    const addTargetChooser = document.getElementById("settings-add-target-chooser");
    const closeTargetChooser = () => {
        if (addTargetChooser) addTargetChooser.classList.add("hidden");
        if (btnAddTarget) btnAddTarget.setAttribute("aria-expanded", "false");
    };
    const createStorageTarget = (kind) => {
        if (!Array.isArray(currentSettings.storage_targets)) currentSettings.storage_targets = [];
        const isCloud = kind === "cloud";
        const basePrefix = isCloud ? "cloud" : "nas";
        const usedIds = new Set(currentSettings.storage_targets.map(t => String(t?.id || "")));
        let suffix = 2;
        while (usedIds.has(`${basePrefix}_${suffix}`)) suffix += 1;
        const newId = `${basePrefix}_${suffix}`;
        const newTarget = {
            id: newId,
            name: isCloud ? `Cloud-Speicher ${suffix}` : `Bibliotheks-Ordner ${suffix}`,
            type: isCloud ? "cloud" : "nas",
            root_path: "",
            rclone_remote: "",
            enabled: true
        };
        autoSlugTargetObjects.add(newTarget);
        currentSettings.storage_targets.push(newTarget);
        closeTargetChooser();
        setSettingsDirty(true);
        renderStorageTargets();
        renderSyncCategories();
    };
    if (btnAddTarget) {
        btnAddTarget.addEventListener("click", () => {
            if (addTargetChooser) {
                const isHidden = addTargetChooser.classList.contains("hidden");
                addTargetChooser.classList.toggle("hidden", !isHidden);
                btnAddTarget.setAttribute("aria-expanded", isHidden ? "true" : "false");
            } else {
                createStorageTarget("nas");
            }
        });
    }
    document.getElementById("btn-settings-add-target-nas")?.addEventListener("click", () => createStorageTarget("nas"));
    document.getElementById("btn-settings-add-target-cloud")?.addEventListener("click", () => createStorageTarget("cloud"));
    document.getElementById("btn-settings-add-target-cancel")?.addEventListener("click", closeTargetChooser);


    const btnAddLocalFolder = document.getElementById("btn-settings-add-local-folder");
    if (btnAddLocalFolder) {
        btnAddLocalFolder.addEventListener("click", () => {
            if (!currentSettings.local_download_folders) currentSettings.local_download_folders = [];
            currentSettings.local_download_folders.push({ name: "", path: "" });
            setSettingsDirty(true);
            renderLocalFolders();
        });
    }

    // Browse Buttons
    const bindBrowse = (btnId, inputId) => {
        const btn = document.getElementById(btnId);
        if (btn) {
            btn.addEventListener("click", async (e) => {
                e.preventDefault();
                const inputEl = document.getElementById(inputId);
                if (!isOpenLocalFolderEnabled()) {
                    if (typeof window.openFolderPicker === "function") {
                        const startPath = (inputEl && inputEl.value.trim()) || getPrimaryNasRoot() || "/media";
                        window.openFolderPicker(startPath, "", null, "Ordner auswählen", (selectedPath) => {
                            if (inputEl) {
                                inputEl.value = selectedPath;
                                inputEl.dispatchEvent(new Event("change", { bubbles: true }));
                                setSettingsDirty(true);
                            }
                        }, { multiRoot: true });
                    }
                    return;
                }
                try {
                    let qs = "";
                    if (inputEl && inputEl.value) {
                        qs = "?default_path=" + encodeURIComponent(inputEl.value);
                    }
                    const response = await fetch("/api/browse-folder" + qs);
                    const data = await response.json();
                    if (data.path || data.folder) {
                        if (inputEl) {
                            inputEl.value = data.path || data.folder;
                            inputEl.dispatchEvent(new Event("change", { bubbles: true }));
                            setSettingsDirty(true);
                        }
                    }
                } catch (e) { console.error("Browse error:", e); }
            });
        }
    };
    bindBrowse("btn-settings-browse-inbox", "settings-inbox-dir");
    bindBrowse("btn-settings-browse-outbox", "settings-outbox-dir");
    bindBrowse("btn-settings-browse-emby-local", "settings-emby-local-prefix");

    // Toggle Buttons (macOS Desktop only)
    const bindToggle = (btnId, inputId) => {
        const btn = document.getElementById(btnId);
        if (btn) {
            btn.addEventListener("click", async () => {
                const inputEl = document.getElementById(inputId);
                const path = inputEl ? inputEl.value : "";
                if (!path) return;

                const hide = confirm(`Möchtest du den Ordner '${path}' im Finder VERSTECKEN?\n(Abbrechen für WIEDER SICHTBAR MACHEN)`);
                try {
                    const response = await fetch("/api/toggle-visibility", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ path: path, hide: hide })
                    });
                    if (response.ok) {
                        showSettingsFeedback(`Ordner wurde im Finder ${hide ? "versteckt" : "sichtbar gemacht"}.`, "success");
                    } else {
                        showSettingsFeedback("Fehler beim Ändern der Finder-Sichtbarkeit.", "error");
                    }
                } catch (e) { console.error(e); }
            });
        }
    };
    bindToggle("btn-settings-toggle-inbox", "settings-inbox-dir");
    bindToggle("btn-settings-toggle-outbox", "settings-outbox-dir");
});

// ==========================================================================
// PREVIEW MODAL LOGIC
// ==========================================================================
let currentPreviewPayload = null;
let isExecutingPreview = false;

async function openPreviewModal(basePayload) {
    expandConsole();
    appendConsoleLog("[System]: Erstelle Trockenlauf-Vorschau...");

    // Set loading state in UI
    const overlay = document.getElementById("preview-modal-overlay");
    const modal = document.getElementById("preview-modal");
    const listRenames = document.getElementById("preview-list-renames");
    const listSubs = document.getElementById("preview-list-subs");
    const listJunk = document.getElementById("preview-list-junk");
    const dest = document.getElementById("preview-destination");
    const warningBox = document.getElementById("preview-season-warning");
    const warningText = document.getElementById("preview-season-warning-text");

    if (warningBox) {
        warningBox.classList.add("hidden");
    }

    const mismatchBox = document.getElementById("preview-show-name-mismatch");
    if (mismatchBox) {
        mismatchBox.classList.add("hidden");
    }

    const similarBox = document.getElementById("preview-similar-existing");
    const similarText = document.getElementById("preview-similar-existing-text");
    if (similarBox) {
        similarBox.classList.add("hidden");
    }
    if (similarText) {
        similarText.innerHTML = "";
    }

    // Check if any mapped season is >= 1000 (possible year warning)
    let hasHighSeason = false;
    let highSeasonNum = null;

    if (!basePayload.force_absolute_season_1) {
        if (basePayload.season && basePayload.season !== "all") {
            const s = parseInt(basePayload.season, 10);
            if (!isNaN(s) && s >= 1000) {
                hasHighSeason = true;
                highSeasonNum = s;
            }
        }
        if (!hasHighSeason && basePayload.mappings) {
            for (const val of Object.values(basePayload.mappings)) {
                if (val && typeof val === "object") {
                    const s = parseInt(val.season, 10);
                    if (!isNaN(s) && s >= 1000) {
                        hasHighSeason = true;
                        highSeasonNum = s;
                        break;
                    }
                } else if (typeof val === "string") {
                    const match = val.match(/^S(\d+)/i);
                    if (match) {
                        const s = parseInt(match[1], 10);
                        if (s >= 1000) {
                            hasHighSeason = true;
                            highSeasonNum = s;
                            break;
                        }
                    }
                }
            }
        }
    }

    if (hasHighSeason && warningBox && warningText) {
        warningText.textContent = `Staffel-Nummer ist eine Jahreszahl (${highSeasonNum})! Bitte prüfen, ob das korrekt ist (z.B. Staffel 56 statt 2026).`;
        warningBox.classList.remove("hidden");
    }

    listRenames.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Analysiere Ordner und Metadaten...</div>`;
    listSubs.innerHTML = "";
    listJunk.innerHTML = "";
    dest.textContent = "Wird berechnet...";
    isExecutingPreview = false;
    const executeBtn = document.getElementById("btn-preview-execute");
    if (executeBtn) {
        executeBtn.disabled = false;
        if (executeBtn.textContent && executeBtn.textContent.includes("wird gestartet")) {
            executeBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-play" style="display:inline-block; vertical-align:middle; margin-right: 6px;"><polygon points="6 3 20 12 6 21 6 3"/></svg>Jetzt final verarbeiten`;
        }
    }

    // Show modal
    overlay.classList.remove("hidden");
    setTimeout(() => {
        overlay.style.opacity = "1";
        overlay.style.pointerEvents = "auto";
        modal.style.transform = "translateY(0)";
    }, 10);

    try {
        const response = await fetch("/api/preview_process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(basePayload)
        });

        if (!response.ok) {
            let errorMsg = "Fehler beim Abrufen der Vorschau";
            try {
                const errData = await response.json();
                if (errData && (errData.error || errData.message)) {
                    errorMsg = errData.error || errData.message;
                }
            } catch (_) {}
            throw new Error(errorMsg);
        }
        const data = await response.json();

        if (data.error) {
            alert(data.error);
            closePreviewModal();
            return;
        }

        if (data.warning && warningBox && warningText && !basePayload.force_absolute_season_1) {
            warningText.textContent = data.warning;
            warningBox.classList.remove("hidden");
        }

        if (data.show_name_mismatch && mismatchBox) {
            const mText = document.getElementById("preview-show-name-mismatch-text");
            if (mText) {
                mText.innerHTML = `Der Zielordner auf dem NAS heißt <strong>"${escapeHTML(data.show_name_mismatch.nas_name)}"</strong>, aber die Vorschau verwendet den Namen <strong>"${escapeHTML(data.show_name_mismatch.metadata_name)}"</strong>.`;
            }

            const btnAdoptNas = document.getElementById("btn-preview-adopt-nas-name");
            const btnAdoptMeta = document.getElementById("btn-preview-adopt-metadata-name");

            if (btnAdoptNas) {
                const newBtn = btnAdoptNas.cloneNode(true);
                btnAdoptNas.parentNode.replaceChild(newBtn, btnAdoptNas);
                newBtn.addEventListener("click", () => {
                    const overrideInput = document.getElementById("series-nas-folder-override");
                    if (overrideInput) {
                        overrideInput.value = data.show_name_mismatch.nas_name;
                        autoMatchNasFolder("series-nas-folder-override", "series-nas-destination", overrideInput.value);
                    }
                    basePayload.nas_show_folder = data.show_name_mismatch.nas_name;
                    openPreviewModal(basePayload);
                });
            }

            if (btnAdoptMeta) {
                const newBtn = btnAdoptMeta.cloneNode(true);
                btnAdoptMeta.parentNode.replaceChild(newBtn, btnAdoptMeta);
                newBtn.addEventListener("click", () => {
                    const overrideInput = document.getElementById("series-nas-folder-override");
                    if (overrideInput) {
                        overrideInput.value = data.show_name_mismatch.metadata_name;
                        autoMatchNasFolder("series-nas-folder-override", "series-nas-destination", overrideInput.value);
                    }
                    basePayload.nas_show_folder = data.show_name_mismatch.metadata_name;
                    openPreviewModal(basePayload);
                });
            }

            mismatchBox.classList.remove("hidden");
        }

        currentPreviewPayload = basePayload;

        renderPreviewData(
            {
                similarBox,
                similarText,
                dest,
                listRenames,
                listSubs,
                listJunk
            },
            data,
            {
                idPrefix: "preview-similar",
                onLog: appendConsoleLog
            }
        );

        appendConsoleLog("[System]: Vorschau erfolgreich generiert.");

    } catch (e) {
        alert("Fehler: " + e.message);
        appendConsoleLog("[System]: Fehler: " + e.message);
        closePreviewModal();
    }
}

function closePreviewModal() {
    const overlay = document.getElementById("preview-modal-overlay");
    const modal = document.getElementById("preview-modal");

    overlay.style.opacity = "0";
    overlay.style.pointerEvents = "none";
    modal.style.transform = "translateY(20px)";
    setTimeout(() => {
        overlay.classList.add("hidden");
    }, 300);
}

function saveConversionSettings() {
    if (isApplyingSmartConversion) return;
    const settings = {
        movieOptionConvert: document.getElementById("movie-option-convert")?.checked,
        movieOptionDelete: document.getElementById("movie-option-delete")?.checked,
        movieOptionCopyNas: document.getElementById("movie-option-copy-nas")?.checked,
        movieOptionCopyPcloud: document.getElementById("movie-option-copy-pcloud")?.checked,
        movieQualitySlider: document.getElementById("movie-quality-slider")?.value,

        seriesOptionConvert: document.getElementById("series-option-convert")?.checked,
        seriesOptionDelete: document.getElementById("series-option-delete")?.checked,
        seriesOptionCopyNas: document.getElementById("series-option-copy-nas")?.checked,
        seriesOptionCopyPcloud: document.getElementById("series-option-copy-pcloud")?.checked,
        seriesOptionAbsoluteNumbering: document.getElementById("series-option-absolute-numbering")?.checked,
        seriesQualitySlider: document.getElementById("series-quality-slider")?.value,

        toolQualitySlider: document.getElementById("tool-quality-slider")?.value,
        toolForceReconvert: document.getElementById("tool-force-reconvert")?.checked
    };
    localStorage.setItem("conversionSettings", JSON.stringify(settings));
}

function loadConversionSettings() {
    try {
        const stored = localStorage.getItem("conversionSettings");
        if (!stored) return;
        const settings = JSON.parse(stored);

        const setCheckbox = (id, val) => {
            const cb = document.getElementById(id);
            if (cb && val !== undefined) {
                cb.checked = !!val;
                cb.dispatchEvent(new Event('change'));
            }
        };

        const setSlider = (id, valElId, val) => {
            const slider = document.getElementById(id);
            const valEl = document.getElementById(valElId);
            if (slider && val !== undefined) {
                slider.value = val;
                if (valEl) updateQualityIndicator(val, valElId);
            }
        };

        setCheckbox("movie-option-convert", settings.movieOptionConvert);
        setCheckbox("movie-option-delete", settings.movieOptionDelete);
        setCheckbox("movie-option-copy-nas", settings.movieOptionCopyNas);
        setCheckbox("movie-option-copy-pcloud", settings.movieOptionCopyPcloud);
        setSlider("movie-quality-slider", "movie-quality-val", settings.movieQualitySlider);

        setCheckbox("series-option-convert", settings.seriesOptionConvert);
        setCheckbox("series-option-delete", settings.seriesOptionDelete);
        setCheckbox("series-option-copy-nas", settings.seriesOptionCopyNas);
        setCheckbox("series-option-copy-pcloud", settings.seriesOptionCopyPcloud);
        setCheckbox("series-option-absolute-numbering", settings.seriesOptionAbsoluteNumbering);
        setSlider("series-quality-slider", "series-quality-val", settings.seriesQualitySlider);

        setSlider("tool-quality-slider", "tool-quality-val", settings.toolQualitySlider);
        setCheckbox("tool-force-reconvert", settings.toolForceReconvert);
    } catch (e) {
        console.error("Error loading conversion settings:", e);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    // 1. Load settings from localStorage first
    loadConversionSettings();

    // 2. Register listeners that trigger both size estimation/UI toggles and save settings
    const saveAndEstMovie = () => {
        saveConversionSettings();
        updateSizeEstimation("movie");
        triggerQualityHintUpdates();
    };

    const saveAndEstSeries = () => {
        saveConversionSettings();
        updateSizeEstimation("series");
        triggerQualityHintUpdates();
    };

    document.getElementById("movie-option-convert")?.addEventListener("change", saveAndEstMovie);
    document.getElementById("movie-option-delete")?.addEventListener("change", saveConversionSettings);
    document.getElementById("movie-option-copy-nas")?.addEventListener("change", saveConversionSettings);
    document.getElementById("movie-option-copy-pcloud")?.addEventListener("change", saveConversionSettings);

    document.getElementById("series-option-convert")?.addEventListener("change", saveAndEstSeries);
    document.getElementById("series-option-delete")?.addEventListener("change", saveConversionSettings);
    document.getElementById("series-option-copy-nas")?.addEventListener("change", saveConversionSettings);
    document.getElementById("series-option-copy-pcloud")?.addEventListener("change", saveConversionSettings);
    document.getElementById("series-option-absolute-numbering")?.addEventListener("change", saveConversionSettings);

    // Movie quality slider
    const movieSlider = document.getElementById("movie-quality-slider");
    const movieVal = document.getElementById("movie-quality-val");
    if (movieSlider && movieVal) {
        movieSlider.addEventListener("input", () => {
            updateQualityIndicator(movieSlider.value, "movie-quality-val");
            triggerQualityHintUpdates();
        });
        movieSlider.addEventListener("change", saveAndEstMovie);
    }
    document.getElementById("movie-nas-destination")?.addEventListener("change", triggerQualityHintUpdates);

    // Series quality slider
    const seriesSlider = document.getElementById("series-quality-slider");
    const seriesVal = document.getElementById("series-quality-val");
    if (seriesSlider && seriesVal) {
        seriesSlider.addEventListener("input", () => {
            updateQualityIndicator(seriesSlider.value, "series-quality-val");
            triggerQualityHintUpdates();
        });
        seriesSlider.addEventListener("change", saveAndEstSeries);
    }
    document.getElementById("series-nas-destination")?.addEventListener("change", triggerQualityHintUpdates);
    document.getElementById("series-is-anime")?.addEventListener("change", triggerQualityHintUpdates);

    // Tool quality slider
    const toolSlider = document.getElementById("tool-quality-slider");
    const toolVal = document.getElementById("tool-quality-val");
    if (toolSlider && toolVal) {
        toolSlider.addEventListener("input", () => {
            updateQualityIndicator(toolSlider.value, "tool-quality-val");
        });
        toolSlider.addEventListener("change", () => {
            saveConversionSettings();
        });
    }

    document.getElementById("tool-force-reconvert")?.addEventListener("change", () => {
        saveConversionSettings();
    });

    // Initialize size estimations and visibility of quality sliders on startup
    updateSizeEstimation("movie");
    updateSizeEstimation("series");

    document.getElementById("btn-open-nas-folder-series")?.addEventListener("click", async () => {
        const catSelect = document.getElementById("series-nas-destination");
        const folderInput = document.getElementById("series-nas-folder-override");
        if (!catSelect) return;
        const catId = catSelect.value;
        const folderName = folderInput ? folderInput.value.trim() : "";

        try {
            await window.openFolder({ category_id: catId, folder_name: folderName });
        } catch (err) {
            console.error("Fehler beim Öffnen des Ordners:", err);
        }
    });

    document.getElementById("btn-preview-close")?.addEventListener("click", closePreviewModal);
    document.getElementById("btn-preview-cancel")?.addEventListener("click", closePreviewModal);

    document.getElementById("btn-preview-execute")?.addEventListener("click", async () => {
        if (!currentPreviewPayload || isExecutingPreview) return;
        const executeBtn = document.getElementById("btn-preview-execute");
        if (executeBtn && executeBtn.disabled) return;

        isExecutingPreview = true;
        let originalContent = "";
        if (executeBtn) {
            executeBtn.disabled = true;
            originalContent = executeBtn.innerHTML;
            executeBtn.textContent = "wird gestartet…";
        }

        const resetExecuteBtn = () => {
            isExecutingPreview = false;
            if (executeBtn) {
                executeBtn.disabled = false;
                executeBtn.innerHTML = originalContent;
            }
        };

        // Collect checked items using full original names (scoped strictly to the legacy preview modal)
        const selection = typeof collectPreviewSelection === "function"
            ? collectPreviewSelection({
                listRenames: document.getElementById("preview-list-renames"),
                listSubs: document.getElementById("preview-list-subs"),
                listJunk: document.getElementById("preview-list-junk"),
                root: document.getElementById("preview-modal") || document.getElementById("preview-modal-overlay"),
            })
            : { explicit_renames: [], explicit_subs: [], explicit_junk: [] };

        const finalPayload = {
            ...currentPreviewPayload,
            explicit_renames: selection.explicit_renames,
            explicit_subs: selection.explicit_subs,
            explicit_junk: selection.explicit_junk
        };

        // Save profile if media_type is TV and "no-profile" is not checked
        const noProfileCb = document.getElementById("series-option-no-profile");
        const skipProfileSave = noProfileCb ? noProfileCb.checked : false;

        if (finalPayload.media_type === "tv" && !skipProfileSave) {
            try {
                const rawConvertChecked = Boolean(document.getElementById("series-option-convert")?.checked);
                let auto_h265 = rawConvertChecked ? "j" : "n";
                if (!rawConvertChecked && currentProjectCodecKnown && !currentProjectHasInefficientVideo) {
                    if (currentShowProfileAutoH265 === "j") {
                        auto_h265 = "j";
                    } else if (currentShowProfileAutoH265 === "n") {
                        auto_h265 = "n";
                    } else {
                        auto_h265 = isSmartConversionEnabled() ? "j" : "n";
                    }
                }
                const pcloud_sonstiges = document.getElementById("series-option-copy-pcloud").checked ? "j" : "n";
                const copy_to_nas = document.getElementById("series-option-copy-nas").checked;
                const copy_to_pcloud = document.getElementById("series-option-copy-pcloud").checked;
                const nas_destination_id = document.getElementById("series-nas-destination").value;
                const pcloud_destination_id = document.getElementById("series-pcloud-destination").value;
                const force_absolute_season_1 = document.getElementById("series-option-absolute-numbering")?.checked || false;

                const response = await fetch("/api/profile", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        show_name: finalPayload.show_name,
                        profile: {
                            auto_h265: auto_h265,
                            pcloud_sonstiges: pcloud_sonstiges,
                            schema: "staffeln",
                            provider: finalPayload.provider || "",
                            show_id: finalPayload.show_id || "",
                            all_seasons: document.getElementById("series-all-seasons").checked,
                            copy_to_nas: copy_to_nas,
                            copy_to_pcloud: copy_to_pcloud,
                            nas_destination_id: nas_destination_id,
                            pcloud_destination_id: pcloud_destination_id,
                            force_absolute_season_1: force_absolute_season_1
                        }
                    })
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data && data.success === true) {
                        populateLocalProfilesDropdown();
                    } else {
                        appendConsoleLog("[System]: ❌ Profil wurde nicht gespeichert. Einstellungen gelten nur für diesen Lauf. Nach Neuladen erneut versuchen.");
                    }
                } else {
                    appendConsoleLog("[System]: ❌ Profil konnte nicht gespeichert werden (Verbindungsfehler). Einstellungen gelten nur für diesen Lauf.");
                }
            } catch (err) {
                console.error("Error saving show profile on execution:", err);
                appendConsoleLog("[System]: ❌ Profil konnte nicht gespeichert werden (Verbindungsfehler). Einstellungen gelten nur für diesen Lauf.");
            }
        }

        appendConsoleLog("[System]: Starte finalen Verarbeitungsprozess...");

        try {
            const response = await fetch("/api/process", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(finalPayload)
            });

            if (response.ok) {
                if (executeBtn) {
                    executeBtn.disabled = false;
                    executeBtn.innerHTML = originalContent;
                }
                isExecutingPreview = false;
                closePreviewModal();
                connectLogStream();
            } else {
                resetExecuteBtn();
                let errorMsg = "";
                try {
                    const errData = await response.json();
                    if (errData && (errData.error || errData.message)) {
                        errorMsg = errData.error || errData.message;
                    }
                } catch (_) {}
                if (errorMsg) {
                    appendConsoleLog(`[System] Fehler beim Starten des Prozesses: ${errorMsg}`);
                    alert(`Fehler beim Starten des Prozesses: ${errorMsg}`);
                } else {
                    appendConsoleLog("[System] Fehler beim Starten des Prozesses.");
                }
            }
        } catch (e) {
            resetExecuteBtn();
            appendConsoleLog(`[System] Fehler: ${e}`);
        }
    });

    // Clean Modal Listeners
    document.getElementById("btn-clean-close")?.addEventListener("click", closeCleanModal);
    document.getElementById("btn-clean-cancel")?.addEventListener("click", closeCleanModal);

    document.getElementById("btn-clean-execute")?.addEventListener("click", async (e) => {
        const targetPath = e.currentTarget.dataset.target;
        if (!targetPath) return;

        const explicitFiles = Array.from(document.querySelectorAll(".clean-cb-item:checked")).map(cb => cb.dataset.file);

        if (explicitFiles.length === 0) {
            alert("Es wurden keine Dateien zum Löschen ausgewählt.");
            closeCleanModal();
            return;
        }

        closeCleanModal();
        appendConsoleLog("[System]: Lösche ausgewählte Dateien...");

        try {
            const response = await fetch("/api/clean-project", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ project: targetPath, explicit_files: explicitFiles })
            });
            const data = await response.json();

            if (data.status === "ok") {
                appendConsoleLog(`Bereinigung fertig! (${data.deleted_files.length} Dateien, ${data.deleted_dirs.length} Ordner gelöscht)`);
                scanProject(targetPath);
            }
        } catch (err) {
            appendConsoleLog(`❌ Fehler bei Bereinigung: ${err}`);
        }
    });
});

// ==========================================================================
// TASK QUEUE SYSTEM
// ==========================================================================
function initQueue() {
    const queuePanel = document.getElementById("queue-panel");
    const overlay = document.getElementById("queue-panel-overlay");
    const navBtn = document.getElementById("nav-queue-dashboard");
    const headerBtn = document.getElementById("header-queue-btn");
    const closeBtn = document.getElementById("btn-close-queue");

    function openQueue() {
        overlay.classList.remove("hidden");
        setTimeout(() => {
            overlay.style.opacity = "1";
            overlay.style.pointerEvents = "auto";
            queuePanel.style.transform = "translateX(0)";
        }, 10);
    }

    function closeQueue() {
        overlay.style.opacity = "0";
        overlay.style.pointerEvents = "none";
        queuePanel.style.transform = "translateX(100%)";
        setTimeout(() => {
            overlay.classList.add("hidden");
        }, 300);
    }

    if (navBtn) navBtn.addEventListener("click", openQueue);
    if (headerBtn) headerBtn.addEventListener("click", openQueue);
    if (closeBtn) closeBtn.addEventListener("click", closeQueue);
    if (overlay) overlay.addEventListener("click", closeQueue);

    window.openQueue = openQueue;

    const clearBtn = document.getElementById("btn-clear-queue");
    if (clearBtn) {
        clearBtn.addEventListener("click", async () => {
            if (confirm("Möchtest du alle abgeschlossenen, fehlgeschlagenen und abgebrochenen Aufgaben aus der Liste entfernen? (Laufende und wartende Aufgaben bleiben erhalten)")) {
                try {
                    const res = await fetch("/api/queue/clear", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({})
                    });
                    if (res.ok) {
                        pollQueue();
                    }
                } catch (e) {
                    console.error("Fehler beim Leeren der Warteschlange:", e);
                }
            }
        });
    }

    setInterval(pollQueue, 2000);
    pollQueue();
}

const pendingQueueActions = new Map();

function isQueueJobActive(status) {
    return status === "queued" || status === "running" || status === "pausing" || status === "paused" || status === "cancelling";
}

async function runQueueAction(taskId, action, endpoint, errorPrefix) {
    if (!taskId || pendingQueueActions.has(taskId)) return;

    const job = (Array.isArray(currentQueueJobs) ? currentQueueJobs : []).find(j => j.id === taskId);
    if (action === "cancel") {
        const isStarted = Boolean(
            job && (
                job.status === "running" ||
                job.status === "pausing" ||
                (job.status === "paused" && job.paused_from === "running")
            )
        );
        if (isStarted && !confirm("Möchtest du diese bereits angelaufene Aufgabe wirklich abbrechen?")) {
            return;
        }
    }

    pendingQueueActions.set(taskId, action);
    renderQueue(currentQueueJobs);

    try {
        const res = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ task_id: taskId })
        });

        if (res.ok) {
            pendingQueueActions.delete(taskId);
            await pollQueue();
        } else {
            let errMsg = "Unbekannter Fehler";
            try {
                const data = await res.json();
                if (data && data.message) errMsg = data.message;
            } catch (_) {
                // ignore JSON parse error on non-JSON error responses
            }
            console.error(`${errorPrefix}:`, errMsg);
            alert(`${errorPrefix}: ${errMsg}`);
            pendingQueueActions.delete(taskId);
            renderQueue(currentQueueJobs);
        }
    } catch (err) {
        console.error(`${errorPrefix}:`, err);
        alert(`${errorPrefix}: Fehler beim Verbinden mit dem Server.`);
        pendingQueueActions.delete(taskId);
        renderQueue(currentQueueJobs);
    }
}

async function pollQueue() {
    if (document.hidden) return;
    if (document.visibilityState === "hidden") return;
    try {
        const res = await fetch("/api/queue");
        if (!res.ok) return;
        const data = await res.json();
        renderQueue(data.jobs || []);
    } catch (e) {
        // ignore network errors for polling
    }
}

let prevQueueHadActiveJobs = undefined;
let queueCompletionRefreshInFlight = false;

function renderQueue(jobs) {
    const list = document.getElementById("queue-list");
    const badge = document.getElementById("queue-badge");
    const headerBadge = document.getElementById("header-queue-badge");

    currentQueueJobs = Array.isArray(jobs) ? jobs : [];
    if (typeof globalThis !== 'undefined') {
        globalThis.currentQueueJobs = currentQueueJobs;
    }

    const hasActive = currentQueueJobs.some(j => j && isQueueJobActive(j.status));
    const justFinishedQueue = prevQueueHadActiveJobs === true && hasActive === false;
    prevQueueHadActiveJobs = hasActive;
    if (justFinishedQueue && !queueCompletionRefreshInFlight && (typeof loadDashboard === "function" || typeof loadHomeLibrarySummary === "function" || typeof refreshCleanupSuggestion === "function")) {
        queueCompletionRefreshInFlight = true;
        const refreshTasks = [];
        if (typeof loadDashboard === "function") {
            refreshTasks.push(Promise.resolve().then(() => loadDashboard()).catch(() => {}));
        }
        if (typeof loadHomeLibrarySummary === "function") {
            refreshTasks.push(Promise.resolve().then(() => loadHomeLibrarySummary()).catch(() => {}));
        }
        if (typeof refreshCleanupSuggestion === "function") {
            refreshTasks.push(Promise.resolve().then(() => refreshCleanupSuggestion({ force: true })).catch(() => {}));
        }
        Promise.all(refreshTasks)
            .finally(() => {
                queueCompletionRefreshInFlight = false;
            });
    }

    const activeSet = new Set();
    const stateMap = new Map();
    const registerActiveKey = (rawKey, status) => {
        if (typeof rawKey !== "string" || !rawKey.trim()) return;
        activeSet.add(rawKey);
        const prio = QUEUE_STATE_PRIORITY[status] || 0;
        const prevStatus = stateMap.get(rawKey);
        const prevPrio = prevStatus ? (QUEUE_STATE_PRIORITY[prevStatus] || 0) : -1;
        if (prio > prevPrio) {
            stateMap.set(rawKey, status);
        }
    };
    currentQueueJobs.forEach(j => {
        if (j && isQueueJobActive(j.status)) {
            const p = j.project_name;
            if (p !== undefined && p !== null && p !== "") {
                const pStr = String(p);
                if (pStr.trim()) {
                    registerActiveKey(pStr, j.status);
                    const topP = pStr.replace(/^[\\/]+/, "").split(/[\\/]/)[0];
                    if (topP) registerActiveKey(topP, j.status);
                }
            }
            if (Array.isArray(j.files)) {
                j.files.forEach(entry => {
                    if (typeof entry === "string" && entry.trim()) {
                        registerActiveKey(entry, j.status);
                        const stripped = entry.replace(/^[\\/]+/, "");
                        registerActiveKey(stripped, j.status);
                        const normSlash = stripped.replace(/\\/g, "/");
                        registerActiveKey(normSlash, j.status);
                        const topSeg = normSlash.split("/")[0];
                        if (topSeg) registerActiveKey(topSeg, j.status);
                    }
                });
            }
        }
    });
    activeProjectsProcessing = activeSet;
    activeProjectJobStates = stateMap;
    if (typeof globalThis !== "undefined") {
        globalThis.activeProjectsProcessing = activeProjectsProcessing;
        globalThis.activeProjectJobStates = activeProjectJobStates;
    }
    updateSidebarProcessingStates(activeProjectsProcessing);

    const activeJobs = jobs.filter(j => isQueueJobActive(j.status));

    if (activeJobs.length > 0) {
        if (badge) {
            badge.textContent = activeJobs.length;
            badge.classList.remove("hidden");
        }
        if (headerBadge) {
            headerBadge.textContent = activeJobs.length;
            headerBadge.classList.remove("hidden");
        }
    } else {
        if (badge) badge.classList.add("hidden");
        if (headerBadge) headerBadge.classList.add("hidden");
    }

    if (jobs.length === 0) {
        list.innerHTML = `<div style="color:var(--text-muted); text-align:center; padding: 30px;">Keine Aufgaben in der Warteschlange.</div>`;
        return;
    }

    list.innerHTML = "";

    // Sort so newest is at the top
    [...jobs].reverse().forEach(job => {
        let statusColor = "var(--text-muted)";
        let icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-clock" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--text-muted);"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
        let statusLabel = "Wartet";

        if (job.status === "running") {
            statusColor = "var(--accent)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--accent); animation: spin 2s linear infinite;"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`;
            statusLabel = "Läuft";
        }
        else if (job.status === "pausing") {
            statusColor = "var(--warning)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-pause-circle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--warning);"><circle cx="12" cy="12" r="10"/><line x1="10" x2="10" y1="15" y2="9"/><line x1="14" x2="14" y1="15" y2="9"/></svg>`;
            statusLabel = "Pausiert nach Schritt";
        }
        else if (job.status === "paused") {
            statusColor = "var(--warning)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-pause-circle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--warning);"><circle cx="12" cy="12" r="10"/><line x1="10" x2="10" y1="15" y2="9"/><line x1="14" x2="14" y1="15" y2="9"/></svg>`;
            statusLabel = "Pausiert";
        }
        else if (job.status === "cancelling") {
            statusColor = "var(--danger)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--danger); animation: spin 2s linear infinite;"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`;
            statusLabel = "Bricht ab…";
        }
        else if (job.status === "cancelled") {
            statusColor = "var(--text-muted)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ban" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--text-muted);"><circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/></svg>`;
            statusLabel = "Abgebrochen";
        }
        else if (job.status === "done") {
            statusColor = "var(--success)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--success);"><polyline points="20 6 9 17 4 12"/></svg>`;
            statusLabel = "Abgeschlossen";
        }
        else if (job.status === "warning") {
            statusColor = "var(--warning)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--warning);"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>`;
            statusLabel = "Warnung";
        }
        else if (job.status === "conflict") {
            statusColor = "var(--warning)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--warning);"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;
            statusLabel = "Konflikt";
        }
        else if (job.status === "skipped") {
            statusColor = "var(--text-muted)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-minus" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--text-muted);"><line x1="5" x2="19" y1="12" y2="12"/></svg>`;
            statusLabel = "Übersprungen";
        }
        else if (job.status === "partial") {
            statusColor = "var(--warning)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--warning);"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>`;
            statusLabel = "Teilweise";
        }
        else if (job.status === "error" || job.status === "failed") {
            statusColor = "var(--danger)";
            icon = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: var(--danger);"><line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/></svg>`;
            statusLabel = "Fehlgeschlagen";
        }

        let progressHtml = "";
        if (
            job.status === "running" ||
            job.status === "queued" ||
            job.status === "done" ||
            job.status === "pausing" ||
            job.status === "paused" ||
            job.status === "cancelling"
        ) {
            const displayProgress = job.progress || 0;
            const isAnimated = job.status === "running" ? "animation: pulse 2s infinite;" : "";
            progressHtml = `
                <div style="background:var(--bg-dark); height:8px; border-radius:4px; margin-top:10px; overflow:hidden;">
                    <div style="background:${statusColor}; height:100%; width:${displayProgress}%; transition:width 0.3s; ${isAnimated}"></div>
                </div>
            `;
        }

        let pipelineHtml = "";
        if (job.pipeline) {
            const steps = [
                { key: "metadata", label: "Metadaten" },
                { key: "convert", label: "Konvertierung" }
            ];

            // Dynamically add storage targets from settings or fallback to pipeline keys
            if (currentSettings && currentSettings.storage_targets) {
                currentSettings.storage_targets.forEach(target => {
                    const t_id = target.id;
                    if (job.pipeline[t_id]) {
                        let label = target.name || t_id;
                        if (t_id === "nas") label = "Auf NAS speichern";
                        else if (t_id === "pcloud") label = "Auf pCloud speichern";
                        steps.push({ key: t_id, label: label });
                    }
                });
            }

            // Fallback for targets in pipeline not present in storage_targets
            Object.keys(job.pipeline).forEach(key => {
                if (key !== "metadata" && key !== "convert" && key !== "local" && !steps.some(s => s.key === key)) {
                    let fallbackLabel = key;
                    if (key === "nas") fallbackLabel = "Auf NAS speichern";
                    else if (key === "pcloud") fallbackLabel = "Auf pCloud speichern";
                    steps.push({ key: key, label: fallbackLabel });
                }
            });

            if (job.pipeline.local) {
                steps.push({ key: "local", label: "In lokalen Ordner speichern" });
            }

            pipelineHtml = `<div class="pipeline-container" style="display: flex; justify-content: space-between; align-items: center; margin-top: 15px; gap: 4px; background: rgba(0,0,0,0.25); padding: 8px; border-radius: var(--radius-md); box-sizing: border-box; width: 100%;">`;

            steps.forEach((step, idx) => {
                const sData = job.pipeline[step.key];
                if (!sData) return;

                let stepColor = "rgba(255, 255, 255, 0.05)";
                let stepIcon = "⚪";
                let textColor = "var(--text-muted)";
                let borderStyle = "1px solid rgba(255,255,255,0.05)";
                let stepDimOpacity = "1";

                if (sData.status === "running") {
                    stepColor = "rgba(59, 130, 246, 0.1)";
                    stepIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw" style="display:inline-block; vertical-align:middle; animation: spin 2s linear infinite;"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`;
                    textColor = "var(--primary)";
                    borderStyle = "1px solid rgba(59, 130, 246, 0.3)";
                } else if (sData.status === "done") {
                    stepColor = "rgba(16, 185, 129, 0.1)";
                    stepIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" style="display:inline-block; vertical-align:middle;"><polyline points="20 6 9 17 4 12"/></svg>`;
                    textColor = "var(--success)";
                    borderStyle = "1px solid rgba(16, 185, 129, 0.3)";
                } else if (sData.status === "error") {
                    stepColor = "rgba(239, 68, 68, 0.1)";
                    stepIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x" style="display:inline-block; vertical-align:middle;"><line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/></svg>`;
                    textColor = "var(--danger)";
                    borderStyle = "1px solid rgba(239, 68, 68, 0.3)";
                } else if (sData.status === "cancelled") {
                    stepColor = "rgba(255, 255, 255, 0.03)";
                    stepIcon = "⊘";
                    textColor = "var(--text-muted)";
                    borderStyle = "1px solid var(--border-glass)";
                    stepDimOpacity = "0.65";
                } else if (sData.status === "skipped") {
                    stepColor = "rgba(255, 255, 255, 0.02)";
                    stepIcon = "—";
                    textColor = "rgba(255,255,255,0.15)";
                    borderStyle = "1px solid rgba(255,255,255,0.02)";
                }
                const effectiveStepMsg = sData.message || (sData.status === "cancelled" ? "Abgebrochen" : "");
                const stepMessageHtml = effectiveStepMsg
                    ? `<span style="font-size: 8px; color: ${textColor}; opacity: 0.85; line-height: 1.1; display: block; max-width: 100%; word-break: break-word;" title="${escapeHTML(effectiveStepMsg)}">${escapeHTML(effectiveStepMsg)}</span>`
                    : "";
                const safeStepLabel = escapeHTML(step.label);

                pipelineHtml += `
                    <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 2px; border-radius: var(--radius-sm); background: ${stepColor}; border: ${borderStyle}; opacity: ${stepDimOpacity}; text-align: center; box-sizing: border-box;">
                        <span style="font-size: 13px; line-height: 1; display: inline-flex; align-items: center; justify-content: center;">${stepIcon}</span>
                        <span style="font-size: 9px; font-weight: 500; color: ${textColor}; white-space: normal; line-height: 1.1; word-break: break-word; max-width: 100%; display: block;" title="${safeStepLabel}">${safeStepLabel}</span>
                        ${sData.status === "running" ? `<span style="font-size: 9px; color: ${textColor}; font-weight: bold; display: block;">${sData.progress}%</span>` : ""}
                        ${stepMessageHtml}
                    </div>
                `;

                if (idx < steps.length - 1) {
                    pipelineHtml += `
                        <div style="font-size: 9px; color: rgba(255,255,255,0.15); font-weight: bold; flex: 0 0 auto;">➔</div>
                    `;
                }
            });

            pipelineHtml += `</div>`;
        }

        const safeTaskId = escapeHTML(job.id || "");
        const safeJobName = escapeHTML(job.name || "");
        const safeJobMessage = escapeHTML(job.message || "");
        const pendingAction = pendingQueueActions.get(job.id);
        const disabledAttr = pendingAction ? " disabled" : "";

        let actionsHtml = "";
        if (job.status === "queued" || job.status === "running") {
            actionsHtml = `
                <div class="queue-card-actions">
                    <button type="button" class="queue-pause-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "pause" ? "Pausiere…" : "Pausieren"}</button>
                    <button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>
                </div>
            `;
        } else if (job.status === "pausing" || job.status === "paused") {
            actionsHtml = `
                <div class="queue-card-actions">
                    <button type="button" class="queue-resume-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "resume" ? "Setze fort…" : "Fortsetzen"}</button>
                    <button type="button" class="queue-cancel-btn btn-secondary queue-action-btn queue-action-btn-danger" data-task-id="${safeTaskId}"${disabledAttr}>${pendingAction === "cancel" ? "Breche ab…" : "Abbrechen"}</button>
                </div>
            `;
        } else if (job.status === "cancelling") {
            actionsHtml = `
                <div class="queue-card-actions">
                    <button type="button" class="btn-secondary queue-action-btn" disabled>Wird abgebrochen…</button>
                </div>
            `;
        } else if ((job.status === "error" || job.status === "cancelled") && !["normalize", "youtube", "youtube_merge", "youtube_subscription_check"].includes(job.type)) {
            actionsHtml = `
                <div class="queue-card-actions">
                    <button type="button" class="queue-retry-btn btn-secondary queue-action-btn" data-task-id="${safeTaskId}"${disabledAttr}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw" style="display:inline-block; vertical-align:middle; margin-right: 4px;"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg> ${pendingAction === "retry" ? "Einreihen…" : "Task wiederholen"}
                    </button>
                </div>
            `;
        }

        const card = document.createElement("div");
        card.className = "queue-card";
        card.style.cssText = "background: var(--bg-surface); border: 1px solid var(--border-glass); border-radius: var(--radius-lg); padding: 15px;";

        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; margin-bottom:5px; align-items: center;">
                <strong style="font-size:14px; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; padding-right:10px; display:inline-flex; align-items:center; gap: 6px;">${icon} ${safeJobName}</strong>
                <span style="font-size:12px; color:${statusColor}; text-transform:uppercase; font-weight:600;">${statusLabel}</span>
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin-left: 20px;">${safeJobMessage}</div>
            ${progressHtml}
            ${pipelineHtml}
            ${actionsHtml}
        `;
        list.appendChild(card);
    });

    // Registriere Klick-Handler für Queue-Aktionsbuttons
    list.querySelectorAll(".queue-pause-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const taskId = e.currentTarget.getAttribute("data-task-id");
            return runQueueAction(taskId, "pause", "/api/queue/pause", "Fehler beim Pausieren");
        });
    });

    list.querySelectorAll(".queue-resume-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const taskId = e.currentTarget.getAttribute("data-task-id");
            return runQueueAction(taskId, "resume", "/api/queue/resume", "Fehler beim Fortsetzen");
        });
    });

    list.querySelectorAll(".queue-cancel-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const taskId = e.currentTarget.getAttribute("data-task-id");
            return runQueueAction(taskId, "cancel", "/api/queue/cancel", "Fehler beim Abbrechen");
        });
    });

    list.querySelectorAll(".queue-retry-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const taskId = e.currentTarget.getAttribute("data-task-id");
            return runQueueAction(taskId, "retry", "/api/queue/retry", "Fehler beim Wiederholen");
        });
    });
}

function setupNasFolderAutocomplete(inputId, dropdownId, loadBtnId, destSelectId) {
    const input = document.getElementById(inputId);
    const dropdown = document.getElementById(dropdownId);
    const loadBtn = document.getElementById(loadBtnId);
    const destSelect = document.getElementById(destSelectId);

    if (!input || !dropdown || !loadBtn || !destSelect) return;

    let allFolders = [];
    let folderDestinations = {};
    const originalBtnText = loadBtn.textContent || "NAS laden";

    const loadFolders = async (shouldFocusInnerSearch = false) => {
        let destVal = destSelect.value;
        if (inputId === "series-nas-folder-override") {
            destVal = "all";
        }
        loadBtn.disabled = true;
        loadBtn.textContent = "Lade...";
        try {
            const res = await fetch(`/api/nas-series?destination_id=${encodeURIComponent(destVal)}`);
            if (res.ok) {
                const data = await res.json();
                if (data.folders) {
                    allFolders = data.folders;
                    folderDestinations = data.folder_destinations || {};
                    appendConsoleLog(`[System]: ${allFolders.length} Serienordner erfolgreich geladen.`);
                    showDropdown(allFolders, shouldFocusInnerSearch);
                } else {
                    appendConsoleLog("[System]: Keine Serienordner auf dem NAS gefunden.");
                }
            } else {
                appendConsoleLog("[System]: Fehler beim Laden der Serienordner vom NAS.");
            }
        } catch (e) {
            console.error("Error loading NAS folders:", e);
            appendConsoleLog(`[System]: Fehler beim Laden der Serienordner: ${e.message}`);
        } finally {
            loadBtn.disabled = false;
            loadBtn.textContent = originalBtnText;
        }
    };

    const showDropdown = (list, shouldFocusInnerSearch = false) => {
        dropdown.innerHTML = "";

        // Add a search/filter input container at the top of the dropdown
        const searchWrapper = document.createElement("div");
        searchWrapper.className = "autocomplete-search-wrapper";
        searchWrapper.addEventListener("click", (e) => {
            e.stopPropagation();
        });

        // Premium magnifying glass SVG
        searchWrapper.innerHTML = `
            <svg class="search-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
        `;

        const searchInput = document.createElement("input");
        searchInput.type = "text";
        searchInput.className = "autocomplete-search-input";
        searchInput.placeholder = "Serienname suchen...";
        searchInput.autocomplete = "off";

        searchWrapper.appendChild(searchInput);
        dropdown.appendChild(searchWrapper);

        const itemsContainer = document.createElement("div");
        itemsContainer.className = "autocomplete-items-container";
        dropdown.appendChild(itemsContainer);

        const renderItems = (filteredList) => {
            itemsContainer.innerHTML = "";
            if (filteredList.length === 0) {
                itemsContainer.innerHTML = `<div class="autocomplete-no-results">Keine Ergebnisse</div>`;
            } else {
                filteredList.forEach(folder => {
                    const item = document.createElement("div");
                    item.className = "autocomplete-item";
                    item.textContent = folder;
                    item.addEventListener("click", (e) => {
                        e.stopPropagation();
                        input.value = folder;
                        if (inputId === "series-nas-folder-override") {
                            window.nasFolderSelected = folder;
                        }
                        closeDropdown();

                        // Automatically switch category if category mapping exists
                        if (destSelect && folderDestinations && folderDestinations[folder.toLowerCase()]) {
                            const matchedDestPath = folderDestinations[folder.toLowerCase()];
                            const nasRoot = currentSettings.nas_root || "";
                            const foundCat = (currentSettings.sync_categories || []).find(cat => {
                                const fullPath = nasRoot + (cat.nas_sub || "");
                                return fullPath.toLowerCase() === matchedDestPath.toLowerCase();
                            });

                            if (foundCat) {
                                const matchedDest = foundCat.id;
                                let hasOption = false;
                                for (let i = 0; i < destSelect.options.length; i++) {
                                    if (destSelect.options[i].value === matchedDest) {
                                        hasOption = true;
                                        break;
                                    }
                                }
                                if (hasOption) {
                                    window.isProgrammaticCategoryChange = true;
                                    destSelect.value = matchedDest;
                                    destSelect.dispatchEvent(new Event("change", { bubbles: true }));
                                    window.isProgrammaticCategoryChange = false;
                                }
                            }
                        }

                        // Trigger listeners
                        input.dispatchEvent(new Event("input", { bubbles: true }));
                        input.dispatchEvent(new Event("change", { bubbles: true }));

                        // Custom action: If this is the series tab autocomplete, trigger show matching!
                        if (inputId === "series-nas-folder-override") {
                            triggerSeriesMatchingFromFolder(folder);
                        }
                    });
                    itemsContainer.appendChild(item);
                });
            }
        };

        // Inner search input event listener
        searchInput.addEventListener("input", () => {
            const query = searchInput.value.toLowerCase().trim();
            if (!query) {
                renderItems(list);
            } else {
                const filtered = list.filter(folder => folder.toLowerCase().includes(query));
                renderItems(filtered);
            }
        });

        // Initial render
        renderItems(list);

        dropdown.classList.remove("hidden");

        if (shouldFocusInnerSearch) {
            setTimeout(() => {
                searchInput.focus();
            }, 50);
        }
    };

    const closeDropdown = () => {
        dropdown.classList.add("hidden");
    };

    loadBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        loadFolders(true);
    });

    input.addEventListener("focus", async () => {
        if (allFolders.length === 0) {
            await loadFolders(false);
        } else {
            filterFolders(false);
        }
    });

    const filterFolders = (shouldFocusInnerSearch = false) => {
        const query = input.value.toLowerCase().trim();
        if (allFolders.length === 0) return;
        if (!query) {
            showDropdown(allFolders, shouldFocusInnerSearch);
            return;
        }
        // Case-insensitive substring match (fuzzy)
        const filtered = allFolders.filter(folder => folder.toLowerCase().includes(query));
        showDropdown(filtered, shouldFocusInnerSearch);
    };

    const debouncedFilter = debounce(() => filterFolders(false), 250);
    input.addEventListener("input", debouncedFilter);

    // Clear folder cache when destination select changes
    destSelect.addEventListener("change", () => {
        allFolders = [];
        folderDestinations = {};
    });

    // Close dropdown on click outside
    document.addEventListener("click", (e) => {
        if (!input.contains(e.target) && !dropdown.contains(e.target) && !loadBtn.contains(e.target)) {
            closeDropdown();
        }
    });
}

function findBestNasFolderMatch(cleanedTitle, folders) {
    if (!cleanedTitle || !folders || folders.length === 0) return null;

    const cleanStr = cleanSeriesName(cleanedTitle).trim();
    if (!cleanStr) return null;

    // 1. Exact case-insensitive match
    for (const f of folders) {
        if (f.toLowerCase().trim() === cleanStr.toLowerCase()) {
            return f;
        }
    }

    // 2. Normalized alphanumeric match
    const normProj = cleanStr.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (normProj) {
        for (const f of folders) {
            const normF = f.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (normF === normProj) {
                return f;
            }
        }
    }

    // 3. Substring match
    if (normProj.length >= 4) {
        const hasYear = (str) => /\d{4}/.test(str);
        for (const f of folders) {
            const normF = f.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (normF.includes(normProj) || normProj.includes(normF)) {
                if (hasYear(normProj) !== hasYear(normF)) {
                    continue; // Skip mismatching years to prevent e.g. Avatar (2024) matching Avatar (2005)
                }
                return f;
            }
        }
    }

    return null;
}

async function autoMatchNasFolder(inputId, destSelectId, originalCleanedName) {
    if (!originalCleanedName) return;
    const input = document.getElementById(inputId);
    const destSelect = document.getElementById(destSelectId);
    if (!input || !destSelect) return;

    const destVal = destSelect.value;
    try {
        const res = await fetch(`/api/nas-series?destination_id=${encodeURIComponent(destVal)}`);
        if (res.ok) {
            const data = await res.json();
            if (data.folders && data.folders.length > 0) {
                const bestMatch = findBestNasFolderMatch(originalCleanedName, data.folders);
                if (bestMatch) {
                    input.value = bestMatch;

                    // Trigger visual flash
                    input.classList.remove("highlight-match-flash");
                    void input.offsetWidth; // trigger reflow
                    input.classList.add("highlight-match-flash");
                    setTimeout(() => {
                        input.classList.remove("highlight-match-flash");
                    }, 1500);

                    appendConsoleLog(`[System]: Automatisch passenden NAS-Ordner "${bestMatch}" zugeordnet.`);
                }
            }
        }
    } catch (e) {
        console.error("Error auto matching NAS folder:", e);
    }
}

// Duplicate Compare Modal Logic
let activeDuplicateInfo = null;

function openDuplicateCompareModal(existingPath, existingFilename, newFilename, badgeId) {
    const modal = document.getElementById("duplicate-compare-modal");
    if (!modal) return;

    modal.classList.remove("hidden");

    // Reset fields to loading state
    document.getElementById("dup-new-name").textContent = newFilename;
    document.getElementById("dup-new-res").textContent = "Lade...";
    document.getElementById("dup-new-size").textContent = "Lade...";
    document.getElementById("dup-new-vcodec").textContent = "Lade...";
    document.getElementById("dup-new-acodec").textContent = "Lade...";
    document.getElementById("dup-new-bitrate").textContent = "Lade...";
    document.getElementById("dup-new-duration").textContent = "Lade...";

    document.getElementById("dup-exist-name").textContent = existingFilename;
    document.getElementById("dup-exist-res").textContent = "Lade...";
    document.getElementById("dup-exist-size").textContent = "Lade...";
    document.getElementById("dup-exist-vcodec").textContent = "Lade...";
    document.getElementById("dup-exist-acodec").textContent = "Lade...";
    document.getElementById("dup-exist-bitrate").textContent = "Lade...";
    document.getElementById("dup-exist-duration").textContent = "Lade...";

    const projName = typeof currentProject === "string" ? currentProject : "";
    const newPath = currentSettings.inbox_dir + "/" + (projName ? projName + "/" : "") + newFilename;

    activeDuplicateInfo = {
        new_path: newPath,
        existing_path: existingPath,
        badge_id: badgeId
    };

    fetch(`/api/media/compare-files?new_path=${encodeURIComponent(newPath)}&existing_path=${encodeURIComponent(existingPath)}`)
        .then(res => {
            if (!res.ok) throw new Error("HTTP Fehler");
            return res.json();
        })
        .then(data => {
            const n = data.new_file;
            const e = data.existing_file;

            document.getElementById("dup-new-res").textContent = n.resolution;
            document.getElementById("dup-new-size").textContent = n.size_readable;
            document.getElementById("dup-new-vcodec").textContent = n.video_codec;
            document.getElementById("dup-new-acodec").textContent = n.audio_codec;
            document.getElementById("dup-new-bitrate").textContent = n.bitrate_kbps;
            document.getElementById("dup-new-duration").textContent = n.duration_str;

            document.getElementById("dup-exist-res").textContent = e.resolution;
            document.getElementById("dup-exist-size").textContent = e.size_readable;
            document.getElementById("dup-exist-vcodec").textContent = e.video_codec;
            document.getElementById("dup-exist-acodec").textContent = e.audio_codec;
            document.getElementById("dup-exist-bitrate").textContent = e.bitrate_kbps;
            document.getElementById("dup-exist-duration").textContent = e.duration_str;
        })
        .catch(err => {
            console.error("Comparison error:", err);
            ["new", "exist"].forEach(prefix => {
                document.getElementById(`dup-${prefix}-res`).textContent = "Fehler";
                document.getElementById(`dup-${prefix}-size`).textContent = "Fehler beim Laden";
            });
        });
}

function closeDuplicateCompareModal() {
    document.getElementById("duplicate-compare-modal").classList.add("hidden");
    activeDuplicateInfo = null;
}

// Global click event delegation for duplicate badges
document.addEventListener("click", (e) => {
    const badge = e.target.closest(".duplicate-badge");
    if (badge) {
        const existingPath = badge.getAttribute("data-existing-path");
        const existingFilename = badge.getAttribute("data-existing-filename");
        const newFile = badge.getAttribute("data-new-file");
        const badgeId = badge.getAttribute("data-badge-id");

        if (existingPath && newFile) {
            openDuplicateCompareModal(existingPath, existingFilename, newFile, badgeId);
        }
    }
});

// Hook up duplicate modal events
document.addEventListener("DOMContentLoaded", () => {
    const btnClose = document.getElementById("btn-close-dup-compare");
    const btnKeep = document.getElementById("btn-dup-keep-both");
    const btnUpgrade = document.getElementById("btn-dup-upgrade");

    if (btnClose) btnClose.addEventListener("click", closeDuplicateCompareModal);
    if (btnKeep) btnKeep.addEventListener("click", closeDuplicateCompareModal);

    if (btnUpgrade) {
        btnUpgrade.addEventListener("click", async () => {
            if (!activeDuplicateInfo) return;

            if (confirm("Möchtest du die existierende Datei auf dem NAS wirklich in Quarantäne verschieben?")) {
                btnUpgrade.disabled = true;
                btnUpgrade.textContent = "Führe Upgrade aus...";

                try {
                    const res = await fetch("/api/media/resolve-duplicate", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            action: "upgrade",
                            new_path: activeDuplicateInfo.new_path,
                            existing_path: activeDuplicateInfo.existing_path
                        })
                    });

                    if (res.ok) {
                        appendConsoleLog(`[System]: Vorhandene Datei auf NAS gelöscht: ${activeDuplicateInfo.existing_path}`);
                        alert("Upgrade erfolgreich vorbereitet! Die alte Datei auf dem NAS wurde gelöscht. Klicke jetzt auf 'Zuweisung starten', um das neue Video dorthin zu kopieren.");

                        const badgeContainer = document.getElementById(activeDuplicateInfo.badge_id);
                        if (badgeContainer) {
                            badgeContainer.innerHTML = "";
                        }

                        closeDuplicateCompareModal();
                    } else {
                        const data = await res.json();
                        alert(`Fehler beim Upgrade: ${data.error || 'Serverfehler'}`);
                    }
                } catch (err) {
                    console.error(err);
                    alert("Netzwerkfehler beim Ausführen des Upgrades.");
                } finally {
                    btnUpgrade.disabled = false;
                    btnUpgrade.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2" style="display:inline-block; vertical-align:middle; margin-right: 4px; height: 12px; width: 12px;"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>Vorhandene in Quarantäne & Upgrade';
                }
            }
        });
    }
});

// ==========================================================================
// WELCOME DASHBOARD DATA BINDING & INTERACTION
// ==========================================================================
async function updateHomepageData(statusData) {
    if (!statusData) return;

    const threshInbox = parseFloat(document.getElementById("set-monitor-inbox-gb")?.value) || 50.0;
    const threshOutbox = parseFloat(document.getElementById("set-monitor-outbox-gb")?.value) || 50.0;

    // 0. Update Workspace Folder Sizes
    const inboxSizeDisplay = document.getElementById("inbox-size-display");
    const outboxSizeDisplay = document.getElementById("outbox-size-display");
    if (inboxSizeDisplay) {
        if (statusData.metrics_loading) {
            inboxSizeDisplay.textContent = "Berechne...";
        } else {
            const rawInboxBytes = Number(statusData.inbox_bytes) || 0;
            inboxSizeDisplay.textContent = `Größe: ${formatBytes(rawInboxBytes)}`;
        }
    }
    if (outboxSizeDisplay) {
        if (statusData.metrics_loading) {
            outboxSizeDisplay.style.color = "var(--text-muted)";
            outboxSizeDisplay.textContent = "Berechne...";
        } else {
            const rawOutboxBytes = Number(statusData.outbox_bytes) || 0;
            const computedOutboxGb = rawOutboxBytes / (1024 ** 3);
            const outboxSizeGb = (typeof statusData.outbox_size_gb === "number" && Number.isFinite(statusData.outbox_size_gb) && statusData.outbox_size_gb > 0)
                ? statusData.outbox_size_gb
                : computedOutboxGb;
            if (rawOutboxBytes <= 0) {
                outboxSizeDisplay.style.color = "var(--text-muted)";
                outboxSizeDisplay.textContent = `Größe: ${formatBytes(0)} (leer)`;
            } else if (outboxSizeGb > threshOutbox) {
                outboxSizeDisplay.style.color = "var(--warning)";
                outboxSizeDisplay.textContent = `Größe: ${formatBytes(rawOutboxBytes)}`;
            } else {
                outboxSizeDisplay.style.color = "var(--text-muted)";
                outboxSizeDisplay.textContent = `Größe: ${formatBytes(rawOutboxBytes)}`;
            }
        }
    }

    // 0.1 Folder Size Warnings (Feature 5)
    const warningBanner = document.getElementById("folder-size-warning");
    const warningText = document.getElementById("folder-size-warning-text");
    if (warningBanner && warningText) {
        if (statusData.metrics_loading) {
            warningText.textContent = "";
            warningBanner.classList.add("hidden");
        } else {
            const warnings = [];
            const inboxSize = (typeof statusData.inbox_size_gb === "number" && Number.isFinite(statusData.inbox_size_gb))
                ? statusData.inbox_size_gb
                : ((Number(statusData.inbox_bytes) || 0) / (1024 ** 3));
            const outboxSize = (typeof statusData.outbox_size_gb === "number" && Number.isFinite(statusData.outbox_size_gb))
                ? statusData.outbox_size_gb
                : ((Number(statusData.outbox_bytes) || 0) / (1024 ** 3));

            if (inboxSize > threshInbox) {
                warnings.push(`Der Inbox-Ordner belegt ${inboxSize.toFixed(1)} GB (Schwelle: ${threshInbox} GB).`);
            }
            if (outboxSize > threshOutbox) {
                warnings.push(`Der Outbox-Ordner belegt ${outboxSize.toFixed(1)} GB (Schwelle: ${threshOutbox} GB). Denke daran, verarbeitete Projekte zu löschen.`);
            }

            warningText.textContent = "";
            if (warnings.length > 0) {
                warnings.forEach((msg) => {
                    const line = document.createElement("div");
                    line.textContent = msg;
                    warningText.appendChild(line);
                });
                warningBanner.classList.remove("hidden");
            } else {
                warningBanner.classList.add("hidden");
            }
        }
    }

    // 1. Detailed NAS connection info & buttons on startpage (null-safe)
    const nasInfoContainer = document.getElementById("hero-nas-connection-info");
    const nasInfoMsg = document.getElementById("hero-nas-info-message");
    const heroConnectBtn = document.getElementById("btn-hero-connect-nas");
    const heroRefreshBtn = document.getElementById("btn-hero-refresh-nas");

    if (nasInfoContainer && nasInfoMsg) {
        const details = statusData.nas_details;
        const setNasInfoMessage = (svgMarkup, messageText) => {
            nasInfoMsg.textContent = "";
            const rowSpan = document.createElement("span");
            rowSpan.style.display = "inline-flex";
            rowSpan.style.alignItems = "center";
            rowSpan.style.gap = "6px";
            if (svgMarkup) {
                const iconWrap = document.createElement("span");
                iconWrap.style.display = "inline-flex";
                iconWrap.style.alignItems = "center";
                iconWrap.innerHTML = svgMarkup;
                rowSpan.appendChild(iconWrap);
            }
            const textSpan = document.createElement("span");
            textSpan.textContent = messageText;
            rowSpan.appendChild(textSpan);
            nasInfoMsg.appendChild(rowSpan);
        };

        if (details) {
            if (heroConnectBtn) heroConnectBtn.style.display = "none";
            if (heroRefreshBtn) heroRefreshBtn.style.display = "none";

            const runtimeDocker = window.AppCapabilities && window.AppCapabilities.runtime === "docker";
            const mountAllowed = !runtimeDocker;

            if (!details.enabled) {
                nasInfoContainer.style.display = "block";
                setNasInfoMessage(
                    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x-circle" style="height:14px; width:14px;"><circle cx="12" cy="12" r="10"/><line x1="15" x2="9" y1="9" y2="15"/><line x1="9" x2="15" y1="9" y2="15"/></svg>',
                    "NAS-Verbindung in den Einstellungen deaktiviert."
                );
                nasInfoMsg.style.color = "var(--text-muted)";
            } else if (!details.has_root) {
                nasInfoContainer.style.display = "block";
                setNasInfoMessage(
                    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="height:14px; width:14px;"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="12" y2="16"/><line x1="12" x2="12.01" y1="8" y2="8"/></svg>',
                    "Nicht konfiguriert (Einhängepfad fehlt)."
                );
                nasInfoMsg.style.color = "var(--text-muted)";
                if (heroConnectBtn) {
                    heroConnectBtn.textContent = "Einrichten";
                    heroConnectBtn.style.display = "inline-block";
                }
            } else if (details.status === "connected_but_no_library_paths") {
                nasInfoContainer.style.display = "block";
                setNasInfoMessage(
                    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="height:14px; width:14px;"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="12" y2="16"/><line x1="12" x2="12.01" y1="8" y2="8"/></svg>',
                    "NAS verbunden, aber keine Bibliotheksordner gefunden."
                );
                nasInfoMsg.style.color = "var(--warning)";
                if (details.error_message) {
                    const subSpan = document.createElement("span");
                    subSpan.style.opacity = "0.7";
                    subSpan.style.fontSize = "0.9em";
                    subSpan.style.display = "block";
                    subSpan.style.marginTop = "4px";
                    subSpan.textContent = String(details.error_message);
                    nasInfoMsg.appendChild(subSpan);
                }
            } else if (details.status === "connected") {
                nasInfoContainer.style.display = "none";
                nasInfoMsg.textContent = "";
            } else if (details.status === "available_not_mounted") {
                nasInfoContainer.style.display = "block";
                let ipType = "IP-Adresse";
                if (Array.isArray(details.ip_details)) {
                    const reachedInfo = details.ip_details.find(info => info.address === details.reachable_ip);
                    if (reachedInfo && reachedInfo.role === "backup") {
                        ipType = "Backup-/Tailscale-IP";
                    }
                }

                setNasInfoMessage(
                    '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="height:14px; width:14px;"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="12" y2="16"/><line x1="12" x2="12.01" y1="8" y2="8"/></svg>',
                    `NAS erreichbar via ${ipType} (${details.reachable_ip || "unbekannt"}), aber nicht eingehängt.`
                );
                nasInfoMsg.style.color = "var(--warning)";

                const subSpan = document.createElement("span");
                subSpan.style.opacity = "0.7";
                subSpan.style.fontSize = "0.9em";
                subSpan.style.display = "block";
                subSpan.style.marginTop = "4px";
                if (mountAllowed) {
                    if (heroConnectBtn) {
                        heroConnectBtn.textContent = "NAS-Verbindung herstellen";
                        heroConnectBtn.style.display = "inline-block";
                    }
                    subSpan.textContent = "Der automatische Mount-Vorgang kann Zugangsdaten erfordern.";
                } else {
                    subSpan.textContent = "Im Docker-Modus muss das Volume vom Host gemountet sein (Volume-Mapping in docker-compose.yml prüfen).";
                }
                nasInfoMsg.appendChild(subSpan);
            } else {
                // offline
                nasInfoContainer.style.display = "block";
                const checkedStr = Array.isArray(details.checked_ips) && details.checked_ips.length > 0 ? details.checked_ips.join(" / ") : "";
                if (runtimeDocker) {
                    nasInfoMsg.textContent = "❌ NAS offline (Volume nicht verfügbar).";
                } else if (checkedStr) {
                    nasInfoMsg.textContent = `❌ NAS offline (keine Verbindung zu: ${checkedStr}).`;
                } else {
                    nasInfoMsg.textContent = "❌ NAS offline (keine IP konfiguriert).";
                }
                nasInfoMsg.style.color = "var(--danger)";

                const errDetail = details.error_message;
                if (errDetail || runtimeDocker || (Array.isArray(details.checked_ips) && details.checked_ips.length > 1)) {
                    const subSpan = document.createElement("span");
                    subSpan.style.opacity = "0.7";
                    subSpan.style.fontSize = "0.9em";
                    subSpan.style.display = "block";
                    subSpan.style.marginTop = "4px";

                    let tipText = "";
                    if (errDetail) {
                        tipText += `Fehler: ${errDetail}`;
                    }
                    if (runtimeDocker) {
                        if (tipText) tipText += " • ";
                        tipText += "Tipp: Docker-Volume-Mapping in docker-compose.yml prüfen.";
                        if (Array.isArray(details.checked_ips) && details.checked_ips.length > 0) {
                            tipText += " (oder VPN/Tailscale auf dem Host prüfen)";
                        }
                    } else if (Array.isArray(details.checked_ips) && details.checked_ips.length > 1) {
                        if (tipText) tipText += " • ";
                        tipText += "Tipp: VPN-Verbindung oder Tailscale prüfen.";
                    }
                    subSpan.textContent = tipText;
                    nasInfoMsg.appendChild(subSpan);
                }
                if (heroRefreshBtn) heroRefreshBtn.style.display = "inline-block";
            }
        } else if (statusData.nas_status && statusData.nas_status !== "connected") {
            if (heroConnectBtn) heroConnectBtn.style.display = "none";
            if (heroRefreshBtn) heroRefreshBtn.style.display = "inline-block";
            nasInfoContainer.style.display = "block";
            nasInfoMsg.textContent = "NAS nicht verbunden.";
            nasInfoMsg.style.color = "var(--warning)";
        } else {
            nasInfoContainer.style.display = "none";
        }
    }

    if (!statusData.metrics_loading && dashboardNasPendingMetrics && !dashboardWarmupRefreshDone && !dashboardMetricsRefreshInFlight && typeof loadDashboard === "function") {
        dashboardNasPendingMetrics = false;
        dashboardWarmupRefreshDone = true;
        dashboardMetricsRefreshInFlight = true;
        Promise.resolve()
            .then(() => loadDashboard())
            .catch(() => {})
            .finally(() => {
                dashboardMetricsRefreshInFlight = false;
            });
    }

    initSmartInboxRefreshControls();
    await refreshSmartInbox({ force: false });
}

let smartInboxFetchSeq = 0;
let lastSmartInboxUpdatedAt = null;

function formatInboxFreshness(updatedAt, nowSec = Date.now() / 1000) {
    if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt) || updatedAt <= 0) return "";
    const tsSec = updatedAt > 1e11 ? updatedAt / 1000 : updatedAt;
    const diffSec = Math.max(0, Math.floor(nowSec - tsSec));
    if (diffSec < 60) return `Aktualisiert vor ${diffSec} s`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Aktualisiert vor ${diffMin} min`;
    const formatted = formatDateDe(tsSec);
    return formatted ? `Aktualisiert: ${formatted}` : `Aktualisiert vor ${diffMin} min`;
}

function updateSmartInboxFreshnessUI(updatedAt) {
    const freshnessEl = document.getElementById("smart-inbox-freshness");
    if (freshnessEl) freshnessEl.textContent = formatInboxFreshness(updatedAt);
}

async function _callFetchSmartInbox(opts = {}) {
    if (typeof fetchSmartInboxSuggestions === "function") return await fetchSmartInboxSuggestions(opts);
    const params = new URLSearchParams();
    if (opts.phase) params.set("phase", String(opts.phase));
    if (opts.force) params.set("force", "1");
    const qs = params.toString();
    const url = qs ? `/api/inbox/analyze?${qs}` : "/api/inbox/analyze";
    const res = opts.signal ? await fetch(url, { signal: opts.signal }) : await fetch(url);
    return res && res.ok ? await res.json() : null;
}

function renderSmartInboxError(err) {
    const smartInboxList = document.getElementById("smart-inbox-list");
    if (!smartInboxList) return;
    smartInboxList.setAttribute?.("aria-busy", "false");
    const filterBar = document.getElementById("smart-inbox-filter-bar");
    if (filterBar && filterBar.style) filterBar.style.display = "none";
    const sortBar = document.getElementById("smart-inbox-sort-bar");
    if (sortBar && sortBar.style) sortBar.style.display = "none";
    for (const id of ["smart-inbox-group-banner", "smart-inbox-bulk-actions"]) {
        const bar = document.getElementById(id);
        if (bar) {
            if (bar.style) bar.style.display = "none";
            bar.innerHTML = "";
        }
    }
    const freshnessEl = document.getElementById("smart-inbox-freshness");
    if (freshnessEl && freshnessEl.textContent === "Wird aktualisiert…") {
        updateSmartInboxFreshnessUI(lastSmartInboxUpdatedAt);
    }

    const detailMsg = (err && err.message && err.message !== "Inbox-Analyse fehlgeschlagen")
        ? err.message
        : "Die Projekte in der Inbox konnten nicht geladen werden. Möglicherweise ist der Inbox-Ordner nicht erreichbar.";

    smartInboxList.innerHTML = "";
    if (typeof document.createElement !== "function" || typeof smartInboxList.appendChild !== "function") {
        smartInboxList.textContent = `Inbox-Analyse fehlgeschlagen: ${detailMsg}`;
        return;
    }
    const errorDiv = document.createElement("div");
    errorDiv.className = "smart-inbox-error";
    errorDiv.setAttribute?.("role", "alert");
    const iconDiv = document.createElement("div");
    iconDiv.className = "smart-inbox-error-icon";
    iconDiv.setAttribute?.("aria-hidden", "true");
    iconDiv.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`;
    const bodyDiv = document.createElement("div");
    bodyDiv.className = "smart-inbox-error-body";
    const titleStrong = document.createElement("strong");
    titleStrong.textContent = "Inbox-Analyse fehlgeschlagen";
    const detailP = document.createElement("p");
    detailP.className = "smart-inbox-error-detail";
    detailP.textContent = String(detailMsg);
    bodyDiv.appendChild?.(titleStrong);
    bodyDiv.appendChild?.(detailP);
    const retryBtn = document.createElement("button");
    retryBtn.setAttribute?.("type", "button");
    retryBtn.className = "btn btn-secondary btn-sm";
    retryBtn.id = "btn-inbox-retry";
    retryBtn.textContent = "Erneut versuchen";
    retryBtn.addEventListener?.("click", () => refreshSmartInbox({ force: true }));
    [iconDiv, bodyDiv, retryBtn].forEach((n) => errorDiv.appendChild?.(n));
    smartInboxList.appendChild(errorDiv);
}

function initSmartInboxRefreshControls() {
    const refreshBtn = document.getElementById("btn-inbox-refresh");
    if (refreshBtn && refreshBtn.dataset && refreshBtn.dataset.initialized !== "true") {
        refreshBtn.dataset.initialized = "true";
        refreshBtn.addEventListener?.("click", () => {
            refreshSmartInbox({ force: true });
            if (typeof refreshCleanupSuggestion === "function") {
                refreshCleanupSuggestion({ force: true, clearSnooze: true });
            }
        });
    }
    const cleanTriggerBtn = document.getElementById("btn-paths-clean-trigger");
    if (cleanTriggerBtn && cleanTriggerBtn.dataset && cleanTriggerBtn.dataset.initialized !== "true") {
        cleanTriggerBtn.dataset.initialized = "true";
        bindSingleClickAction(cleanTriggerBtn, () => {
            if (typeof openPathsCleanModal === "function") {
                openPathsCleanModal(true, true);
            }
        });
    }
}

async function refreshSmartInbox({ force = false } = {}) {
    initSmartInboxRefreshControls();
    const mySeq = ++smartInboxFetchSeq;
    const isForce = Boolean(force);
    const freshnessEl = document.getElementById("smart-inbox-freshness");
    const refreshBtn = document.getElementById("btn-inbox-refresh");

    if (isForce) {
        if (freshnessEl) freshnessEl.textContent = "Wird aktualisiert…";
        if (refreshBtn) refreshBtn.disabled = true;
    }

    const applyInboxResponse = (data, updateFreshness = true) => {
        currentSmartInboxRawSuggestions = data.suggestions;
        if (updateFreshness) {
            const ts = typeof data.updated_at === "number" ? data.updated_at : null;
            if (ts !== null) lastSmartInboxUpdatedAt = ts;
            updateSmartInboxFreshnessUI(ts);
        }
        const cardSmartInbox = document.getElementById("card-smart-inbox");
        const smartInboxList = document.getElementById("smart-inbox-list");
        if (cardSmartInbox && smartInboxList) {
            renderSmartInboxList(currentSmartInboxRawSuggestions, activeProjectsProcessing);
        }
    };

    try {
        const structData = await _callFetchSmartInbox({ phase: "structure", force: isForce });
        if (mySeq !== smartInboxFetchSeq) return;
        if (!structData || !Array.isArray(structData.suggestions)) {
            throw new Error((structData && structData.error) || "Inbox-Analyse fehlgeschlagen");
        }
        applyInboxResponse(structData, !isForce || structData.codecs_complete !== false);

        if (structData.codecs_complete === false) {
            const fullData = await _callFetchSmartInbox({ phase: "full", force: isForce });
            if (mySeq !== smartInboxFetchSeq) return;
            if (!fullData || !Array.isArray(fullData.suggestions)) {
                throw new Error((fullData && fullData.error) || "Inbox-Analyse fehlgeschlagen");
            }
            applyInboxResponse(fullData, true);
        }
    } catch (e) {
        if (mySeq !== smartInboxFetchSeq) return;
        console.error("Error fetching smart inbox suggestions:", e);
        renderSmartInboxError(e);
    } finally {
        if (mySeq === smartInboxFetchSeq && refreshBtn) {
            refreshBtn.disabled = false;
        }
    }
}

function sortInboxSuggestions(items, field, dir) {
    if (!Array.isArray(items)) return [];
    const normalizedField = field || 'date';
    const normalizedDir = dir || 'desc';

    return [...items].sort((a, b) => {
        let cmp = 0;
        if (normalizedField === 'name') {
            cmp = (a.project || '').localeCompare(b.project || '', 'de', { numeric: true, sensitivity: 'base' });
            if (normalizedDir === 'desc') {
                cmp = -cmp;
            }
        } else if (normalizedField === 'date') {
            const aVal = a.modified_at;
            const bVal = b.modified_at;
            if (aVal === null || aVal === undefined) {
                if (bVal === null || bVal === undefined) {
                    cmp = 0;
                } else {
                    return 1;
                }
            } else if (bVal === null || bVal === undefined) {
                return -1;
            } else {
                cmp = normalizedDir === 'asc' ? (aVal - bVal) : (bVal - aVal);
            }
        } else if (normalizedField === 'size') {
            const aVal = a.total_size;
            const bVal = b.total_size;
            if (aVal === null || aVal === undefined) {
                if (bVal === null || bVal === undefined) {
                    cmp = 0;
                } else {
                    return 1;
                }
            } else if (bVal === null || bVal === undefined) {
                return -1;
            } else {
                cmp = normalizedDir === 'asc' ? (aVal - bVal) : (bVal - aVal);
            }
        }

        if (cmp === 0) {
            return (a.project || '').localeCompare(b.project || '', 'de', { numeric: true, sensitivity: 'base' });
        }
        return cmp;
    });
}

function getInboxSortState() {
    try {
        if (typeof sessionStorage !== 'undefined') {
            const raw = sessionStorage.getItem('smart-inbox-sort');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && (parsed.field === 'name' || parsed.field === 'date' || parsed.field === 'size') &&
                    (parsed.direction === 'asc' || parsed.direction === 'desc')) {
                    return parsed;
                }
            }
        }
    } catch (e) {
        console.warn("Could not read inbox sort state from sessionStorage:", e);
    }
    return { field: 'date', direction: 'desc' };
}

function setInboxSortState(field, direction) {
    try {
        if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem('smart-inbox-sort', JSON.stringify({ field, direction }));
        }
    } catch (e) {
        console.warn("Could not save inbox sort state to sessionStorage:", e);
    }
}

function formatDateDe(timestamp) {
    if (timestamp === null || timestamp === undefined || typeof timestamp !== 'number' || isNaN(timestamp)) {
        return null;
    }
    try {
        return new Date(timestamp * 1000).toLocaleDateString('de-DE', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    } catch (e) {
        return null;
    }
}

let currentSmartInboxRawSuggestions = [];
let currentSmartInboxProcessingSet = new Set();
let selectedInboxProjects = new Set();
let selectedInboxMovieProjects = new Set();
const VALID_INBOX_TYPE_OVERRIDES = new Set(["movie", "doku", "tv"]);
const inboxMediaTypeOverrides = new Map();
const inboxMediaTypeOverrideGen = new Map();
let openInboxTypeMenuProject = null;
let inboxTypeMenuOutsideListenerBound = false;
let appliedInboxGroups = new Set();
let expandedInboxGroups = new Set();
const expandedInboxSplitProjects = new Set();
const splittingInboxProjects = new Set();
let ignoredInboxGroupsFallback = new Set();
let bannerApplyErrors = new Map();
let groupRowStartErrors = new Map();
let bulkStartError = null;
let groupWorkflowRunning = false;
let bannerMoreProposalsExpanded = false;
let bannerIgnoredProposalsExpanded = false;
let activeSeriesGroupFiles = null;
let activeSeriesGroupName = "";

function extractStrictSeasonEpisode(filename) {
    if (!filename || typeof filename !== 'string') return null;
    const match = filename.match(/(?<!\d)[sS](\d{1,2})[eE](\d{1,3})(?!\d)/i);
    if (!match) return null;
    const sNum = parseInt(match[1], 10);
    const eNum = parseInt(match[2], 10);
    if (isNaN(sNum) || isNaN(eNum)) return null;
    const sFormatted = `S${String(sNum).padStart(2, '0')}E${String(eNum).padStart(2, '0')}`;
    return {
        season: sNum,
        episode: eNum,
        formatted: sFormatted
    };
}

function inboxFilesEntryForItem(item) {
    if (!item) return "";
    if (item.is_dir === true && item.single_video_relpath) {
        return item.single_video_relpath;
    }
    return item.project;
}

function getEffectiveInboxMediaType(item) {
    if (!item) return "";
    if (item.project && inboxMediaTypeOverrides.has(item.project)) {
        return inboxMediaTypeOverrides.get(item.project);
    }
    return item.media_type || "";
}

function setInboxMediaTypeOverride(projectName, nextType) {
    if (!projectName) return;
    inboxMediaTypeOverrideGen.set(projectName, (inboxMediaTypeOverrideGen.get(projectName) || 0) + 1);
    const rawSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
    const match = rawSuggestions.find((s) => s && !s.is_group && s.project === projectName);
    const autoType = match ? (match.media_type || "") : "";
    if (!nextType || nextType === "auto" || !VALID_INBOX_TYPE_OVERRIDES.has(nextType) || (autoType && nextType === autoType)) {
        inboxMediaTypeOverrides.delete(projectName);
    } else {
        inboxMediaTypeOverrides.set(projectName, nextType);
    }
    const effective = inboxMediaTypeOverrides.get(projectName) || autoType;
    if (typeof currentProject !== "undefined" && currentProject === projectName) {
        currentProjectIsDoku = (effective === "doku");
    }
    if (effective === "tv") {
        selectedInboxMovieProjects.delete(projectName);
    } else if (effective === "movie" || effective === "doku") {
        selectedInboxProjects.delete(projectName);
    }
}

function handleWizardMediaTypeChange(projectName, newType) {
    if (!projectName) return;
    setInboxMediaTypeOverride(projectName, newType);
    if (currentProject === projectName) {
        currentProjectIsDoku = (newType === "doku");
    }
    if (Array.isArray(currentSmartInboxRawSuggestions) && currentSmartInboxRawSuggestions.length > 0) {
        const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : new Set();
        renderSmartInboxList(currentSmartInboxRawSuggestions, liveProc);
    }
}

function switchWizardProjectToSeries(projectName, query) {
    const targetProject = String(projectName || currentProject || "").trim();
    if (targetProject) {
        setInboxMediaTypeOverride(targetProject, "tv");
        if (Array.isArray(currentSmartInboxRawSuggestions) && currentSmartInboxRawSuggestions.length > 0) {
            const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : new Set();
            renderSmartInboxList(currentSmartInboxRawSuggestions, liveProc);
        }
        if (currentProject !== targetProject && typeof selectProject === "function") {
            selectProject(targetProject);
        }
    }
    currentProjectIsDoku = false;
    if (query) {
        currentProjectSuggestedQuery = query;
    }
    const modeSeries = document.getElementById("mode-series");
    if (modeSeries && typeof modeSeries.click === "function") {
        modeSeries.click();
    }
}

function closeOpenInboxTypeMenu({ restoreFocus = false } = {}) {
    if (!openInboxTypeMenuProject) return;
    const prevProj = openInboxTypeMenuProject;
    openInboxTypeMenuProject = null;
    const smartInboxList = document.getElementById("smart-inbox-list");
    if (!smartInboxList || typeof smartInboxList.querySelectorAll !== "function") return;
    smartInboxList.querySelectorAll(".inbox-type-picker").forEach((picker) => {
        const trigger = picker.querySelector(".inbox-type-badge-btn");
        const menu = picker.querySelector(".inbox-type-menu");
        if (menu && menu.classList) menu.classList.add("hidden");
        if (trigger) {
            trigger.setAttribute("aria-expanded", "false");
            const proj = (trigger.dataset && trigger.dataset.project !== undefined ? trigger.dataset.project : trigger.getAttribute("data-project")) || "";
            if (restoreFocus && proj === prevProj && typeof trigger.focus === "function") {
                trigger.focus();
            }
        }
    });
}

function ensureInboxTypeMenuGlobalListeners() {
    if (inboxTypeMenuOutsideListenerBound || typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    inboxTypeMenuOutsideListenerBound = true;
    document.addEventListener("click", (e) => {
        if (!openInboxTypeMenuProject) return;
        const target = e && e.target;
        if (target && typeof target.closest === "function" && target.closest(".inbox-type-picker")) {
            return;
        }
        closeOpenInboxTypeMenu({ restoreFocus: true });
    });
    document.addEventListener("keydown", (e) => {
        if (!openInboxTypeMenuProject) return;
        if (e && e.key === "Escape") {
            if (typeof e.preventDefault === "function") e.preventDefault();
            closeOpenInboxTypeMenu({ restoreFocus: true });
        }
    });
}

function isInboxProjectEligibleForSelection(item) {
    if (!item || item.is_group === true) return false;
    const effectiveType = getEffectiveInboxMediaType(item);
    if (effectiveType !== "tv") return false;
    return item.is_dir === false || (item.is_dir === true && Boolean(item.single_video_relpath));
}

function isInboxProjectEligibleForMovieQueue(item) {
    if (!item || item.is_group === true) return false;
    const effectiveType = getEffectiveInboxMediaType(item);
    return effectiveType === "movie" || effectiveType === "doku";
}

function stripMediaExtension(name) {
    return String(name || "").replace(INBOX_VIDEO_EXT_RE, "").trim();
}

function getInboxItemVideoFilenames(item) {
    if (!item) return [];
    if (Array.isArray(item.video_filenames) && item.video_filenames.length > 0) {
        return item.video_filenames
            .map((f) => String(f || "").split("/").pop().split("\\").pop().trim())
            .filter(Boolean);
    }
    if (item.single_video_relpath) {
        return [String(item.single_video_relpath).split("/").pop().split("\\").pop().trim()].filter(Boolean);
    }
    return [];
}

function getInboxItemVideoRelpaths(item) {
    if (!item || item.is_dir !== true) return [];
    if (Array.isArray(item.video_relpaths)) {
        return item.video_relpaths
            .map((p) => String(p || "").replace(/\\/g, "/").trim())
            .filter(Boolean);
    }
    if (item.video_relpaths === undefined) {
        return getInboxItemVideoFilenames(item);
    }
    return [];
}

async function _runInboxSplitRequest(project, payload, { isSplitAll = false, singleRelPath = "" } = {}) {
    if (!project || splittingInboxProjects.has(project)) return false;
    const activeSet = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing)
        ? activeProjectsProcessing
        : new Set();
    if (isInboxProjectProcessing({ project }, activeSet)) return false;

    splittingInboxProjects.add(project);
    updateProjectProcessingStatus(activeSet);

    try {
        const response = await fetch("/api/split-project-file", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });
        let data = {};
        try {
            data = await response.json();
        } catch (parseErr) {
            console.error("Antwort von /api/split-project-file konnte nicht gelesen werden:", parseErr);
            data = {};
        }

        if (!response.ok || data.status !== "success") {
            const errMsg = data.error || data.message || `HTTP ${response.status}`;
            if (typeof appendConsoleLog === "function" && document.getElementById("console-body-text")) {
                appendConsoleLog(`❌ Aufteilen von "${project}" fehlgeschlagen: ${errMsg}`);
            }
            if (typeof alert === "function") {
                alert(`Fehler beim Aufteilen von "${project}": ${errMsg}`);
            }
            return false;
        }

        const createdProjects = Array.isArray(data.new_projects) && data.new_projects.length > 0
            ? data.new_projects
            : (data.new_project ? [data.new_project] : []);

        if (isSplitAll || data.source_quarantined) {
            expandedInboxSplitProjects.delete(project);
        }

        if (typeof appendConsoleLog === "function" && document.getElementById("console-body-text")) {
            if (isSplitAll) {
                const quarantineHint = data.source_quarantined ? " (Quellordner in Quarantäne)" : "";
                appendConsoleLog(`✂️ Projekt "${project}" in ${createdProjects.length} Einzelprojekte aufgeteilt${quarantineHint}.`);
            } else {
                appendConsoleLog(`✂️ Datei "${singleRelPath}" aus "${project}" in "${data.new_project || ""}" abgespalten.`);
            }
        }

        await refreshSmartInbox({ force: false });

        const latestSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
        let needsRerender = false;

        // Kategorie-Filter automatisch auf "all" zurücksetzen, wenn neue Projekte sonst ausgeblendet wären
        const activeFilter = getInboxFilterState();
        if (activeFilter !== "all" && createdProjects.length > 0) {
            const createdSet = new Set(createdProjects);
            const anyCreatedHidden = latestSuggestions.some(
                (s) => s && createdSet.has(s.project) && !matchesInboxCategoryFilter(s, activeFilter)
            );
            if (anyCreatedHidden) {
                setInboxFilterState("all");
                needsRerender = true;
            }
        }

        // Neu entstandene Film-Projekte nach Sammel-Aufteilung automatisch für "Als Filmreihe verarbeiten" vorselektieren
        if (isSplitAll && selectedInboxProjects.size === 0 && createdProjects.length > 0) {
            const createdSet = new Set(createdProjects);
            let preselectedCount = 0;
            for (const item of latestSuggestions) {
                if (item && createdSet.has(item.project) && isInboxProjectEligibleForMovieQueue(item)) {
                    selectedInboxMovieProjects.add(item.project);
                    preselectedCount += 1;
                }
            }
            if (preselectedCount > 0) {
                needsRerender = true;
            }
        }

        if (needsRerender) {
            const liveActive = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing)
                ? activeProjectsProcessing
                : new Set();
            renderSmartInboxList(currentSmartInboxRawSuggestions, liveActive);
        }

        return true;
    } catch (err) {
        console.error(`Fehler beim Aufteilen von "${project}":`, err);
        if (typeof alert === "function") {
            alert(`Netzwerkfehler beim Aufteilen von "${project}".`);
        }
        return false;
    } finally {
        splittingInboxProjects.delete(project);
        const liveActive = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing)
            ? activeProjectsProcessing
            : new Set();
        updateProjectProcessingStatus(liveActive);
    }
}

async function splitInboxProjectAll(project, count) {
    if (!project || splittingInboxProjects.has(project)) return false;
    const countLabel = Number(count) > 0 ? String(Number(count)) : "alle";
    if (typeof confirm === "function" && !confirm(`Möchtest du alle ${countLabel} Hauptvideos aus "${project}" in separate Einzelprojekte aufteilen?`)) {
        return false;
    }
    return _runInboxSplitRequest(project, { project, split_all: true }, { isSplitAll: true });
}

async function splitInboxProjectSingle(project, relPath) {
    if (!project || !relPath || splittingInboxProjects.has(project)) return false;
    if (typeof confirm === "function" && !confirm(`Möchtest du die Datei "${relPath}" und zugehörige Begleitdateien aus "${project}" in ein eigenes Projekt abspalten?`)) {
        return false;
    }
    return _runInboxSplitRequest(project, { project, file_name: relPath }, { isSplitAll: false, singleRelPath: relPath });
}

function resolveWizardProjectContext(projectName) {
    const suggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
    const match = suggestions.find((it) => it && !it.is_group && it.project === projectName);
    if (match) {
        let hasInefficientCodec;
        let codecChecked = false;
        if (match.codec_checked !== false && typeof match.has_inefficient_codec === "boolean") {
            hasInefficientCodec = match.has_inefficient_codec;
            codecChecked = true;
        } else if (projectName && currentScannedProject === projectName && currentScannedCodecKnown) {
            hasInefficientCodec = currentScannedHasInefficientVideo;
            codecChecked = true;
        }
        const matchPrefix = (typeof match.detected_collection_prefix === "string" && match.detected_collection_prefix.trim())
            ? match.detected_collection_prefix.trim()
            : ((projectName && currentScannedProject === projectName) ? currentScannedDetectedCollectionPrefix : null);
        return {
            isDir: Boolean(match.is_dir),
            videoFilenames: getInboxItemVideoFilenames(match),
            hasInefficientCodec,
            codecChecked,
            localMetadata: (projectName && currentScannedProject === projectName) ? currentScannedLocalMetadata : undefined,
            fileDurationSeconds: (projectName && currentScannedProject === projectName) ? currentScannedFileDurationSeconds : undefined,
            detectedCollectionPrefix: matchPrefix,
        };
    }
    if (projectName && currentScannedProject === projectName) {
        return {
            isDir: !currentScannedIsSingleFile,
            videoFilenames: currentScannedVideoFilenames.slice(),
            hasInefficientCodec: currentScannedCodecKnown ? currentScannedHasInefficientVideo : undefined,
            codecChecked: Boolean(currentScannedCodecKnown),
            localMetadata: currentScannedLocalMetadata,
            fileDurationSeconds: currentScannedFileDurationSeconds,
            detectedCollectionPrefix: currentScannedDetectedCollectionPrefix,
        };
    }
    return {
        isDir: undefined,
        videoFilenames: [],
        hasInefficientCodec: undefined,
        codecChecked: false,
        localMetadata: undefined,
        fileDurationSeconds: undefined,
        detectedCollectionPrefix: null,
    };
}

function buildMovieQueryFromInboxItem(item) {
    let q = String((item && item.suggested_query) || (item && item.project) || "").trim();
    if (!item?.suggested_query && item?.is_dir === false) {
        q = q.replace(/\.[a-z0-9]{2,4}$/i, "");
    }
    q = q
        .replace(/[._\-]+/g, " ")
        .trim()
        .replace(/\([0-9]{4}\)/g, "")
        .replace(/\s+(?:19|20)\d{2}$/, "")
        .trim();
    return q || String(item?.project || "").trim();
}

function detectInboxGroups(suggestions) {
    if (!Array.isArray(suggestions)) return {};
    const groups = {};
    suggestions.forEach(item => {
        if (getEffectiveInboxMediaType(item) !== "tv") return;
        if (item.is_dir === true && !item.single_video_relpath) return;
        const rawKey = item.is_dir === true ? item.single_video_query : item.suggested_query;
        const query = (rawKey || "").trim();
        if (!query || query === "__inbox_recursive__") return;
        let se = null;
        if (item.is_dir === true && item.single_video_relpath) {
            const filename = item.single_video_relpath.split('/').pop().split('\\').pop();
            se = extractStrictSeasonEpisode(filename) || extractStrictSeasonEpisode(item.project);
        } else {
            se = extractStrictSeasonEpisode(item.project);
        }
        if (!se) return;

        if (!groups[query]) {
            groups[query] = [];
        }
        groups[query].push({ ...item, _se: se });
    });

    const validGroups = {};
    for (const [key, items] of Object.entries(groups)) {
        if (items.length >= 2) {
            validGroups[key] = items;
        }
    }
    return validGroups;
}

function buildGroupedInboxSuggestions(suggestions, appliedGroups) {
    if (!Array.isArray(suggestions)) return [];
    const validGroups = detectInboxGroups(suggestions);
    const groupedItemsByProject = new Map();
    const groupPseudoEntries = [];

    for (const [groupKey, members] of Object.entries(validGroups)) {
        if (appliedGroups && appliedGroups.has(groupKey)) {
            members.forEach(m => groupedItemsByProject.set(m.project, groupKey));

            const maxModifiedAt = members.reduce((max, m) => {
                if (m.modified_at === null || m.modified_at === undefined) return max;
                return max === null ? m.modified_at : Math.max(max, m.modified_at);
            }, null);

            const totalSize = members.reduce((sum, m) => {
                if (m.total_size === null || m.total_size === undefined) return sum;
                return sum + m.total_size;
            }, 0);

            const sortedMembers = [...members].sort((a, b) => {
                if (a._se.season !== b._se.season) return a._se.season - b._se.season;
                if (a._se.episode !== b._se.episode) return a._se.episode - b._se.episode;
                return String(a.project || "").localeCompare(String(b.project || ""), "de", { numeric: true, sensitivity: "base" });
            });

            groupPseudoEntries.push({
                is_group: true,
                project: groupKey,
                group_key: groupKey,
                media_type: "tv",
                is_dir: false,
                modified_at: maxModifiedAt,
                total_size: totalSize,
                video_count: members.length,
                has_inefficient_codec: members.some(m => Boolean(m && m.has_inefficient_codec)),
                items: sortedMembers,
                reasons: [`Seriengruppe (${members.length} Folgen)`]
            });
        }
    }

    const result = [];
    suggestions.forEach(item => {
        if (groupedItemsByProject.has(item.project)) {
            return;
        }
        result.push(item);
    });

    result.push(...groupPseudoEntries);
    return result;
}

function isInboxGroupIgnored(groupKey, currentMembers = null) {
    try {
        if (typeof localStorage !== "undefined" && localStorage !== null) {
            const raw = localStorage.getItem("smart-inbox-ignore-group-" + groupKey);
            if (raw !== null) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.ignored === true) {
                    if (Array.isArray(currentMembers) && currentMembers.length > 0) {
                        const currentIds = currentMembers.map(m => String((m && m.project) || "")).filter(Boolean);
                        const prevCount = typeof parsed.episodeCount === "number"
                            ? parsed.episodeCount
                            : (Array.isArray(parsed.members) ? parsed.members.length : null);
                        const hasCountIncreased = prevCount !== null && currentMembers.length > prevCount;
                        const hasNewMemberAtSameOrHigherCount = Array.isArray(parsed.members)
                            && currentMembers.length >= parsed.members.length
                            && currentIds.some(id => !parsed.members.includes(id));
                        if (hasCountIncreased || hasNewMemberAtSameOrHigherCount) {
                            clearInboxGroupIgnored(groupKey);
                            return false;
                        }
                    }
                    return true;
                }
            }
        }
    } catch (err) {
        console.warn("Ignorier-Zustand für Inbox-Gruppe konnte nicht aus localStorage gelesen werden:", err);
    }
    return ignoredInboxGroupsFallback.has(groupKey);
}

function setInboxGroupIgnored(groupKey, members = null) {
    bannerApplyErrors.delete(groupKey);
    const payload = { ignored: true };
    if (Array.isArray(members) && members.length > 0) {
        payload.episodeCount = members.length;
        payload.members = members.map(m => String((m && m.project) || "")).filter(Boolean);
    }
    try {
        if (typeof localStorage !== "undefined" && localStorage !== null) {
            localStorage.setItem("smart-inbox-ignore-group-" + groupKey, JSON.stringify(payload));
        } else {
            ignoredInboxGroupsFallback.add(groupKey);
            console.warn("localStorage nicht verfügbar; Ignorier-Zustand für Inbox-Gruppe wird nur für die Sitzung gespeichert.");
        }
    } catch (err) {
        ignoredInboxGroupsFallback.add(groupKey);
        console.warn("Ignorier-Zustand für Inbox-Gruppe konnte nicht in localStorage gespeichert werden (nutze Sitzungs-Fallback):", err);
    }
}

function clearInboxGroupIgnored(groupKey) {
    bannerApplyErrors.delete(groupKey);
    ignoredInboxGroupsFallback.delete(groupKey);
    try {
        if (typeof localStorage !== "undefined" && localStorage !== null) {
            localStorage.removeItem("smart-inbox-ignore-group-" + groupKey);
        }
    } catch (err) {
        console.warn("Ignorier-Zustand für Inbox-Gruppe konnte nicht aus localStorage entfernt werden:", err);
    }
}

function formatGroupSeasonsLabel(members) {
    const seasons = Array.from(new Set(members.map(m => m._se.season))).sort((a, b) => a - b);
    return seasons.length > 1 ? `Staffeln ${seasons.join(', ')}` : `Staffel ${seasons[0]}`;
}

function updateGroupBannerUI(validGroups) {
    const banner = document.getElementById("smart-inbox-group-banner");
    if (!banner) return;

    const entries = validGroups && typeof validGroups === "object" ? Object.entries(validGroups) : [];
    if (entries.length === 0) {
        banner.style.display = "none";
        banner.innerHTML = "";
        return;
    }

    const openGroups = [];
    const ignoredGroups = [];

    for (const [groupKey, members] of entries) {
        const isIgnored = isInboxGroupIgnored(groupKey, members);
        if (isIgnored) {
            ignoredGroups.push({ groupKey, members });
        } else if (!appliedInboxGroups.has(groupKey)) {
            openGroups.push({ groupKey, members });
        }
    }

    if (openGroups.length === 0 && ignoredGroups.length === 0) {
        banner.style.display = "none";
        banner.innerHTML = "";
        return;
    }

    let html = "";

    if (openGroups.length > 0) {
        const primary = openGroups[0];
        const primarySeasonsStr = formatGroupSeasonsLabel(primary.members);
        const primarySeasonCount = new Set(primary.members.map(m => m._se.season)).size;
        const primaryHintHtml = primarySeasonCount >= 2
            ? `<span style="display: block; font-size: 0.85em; color: var(--text-muted); margin-top: 2px;">Diese Serie hat mehrere Staffeln – nach dem Gruppieren kannst du in der Liste eine einzelne Staffel oder alle Folgen verarbeiten.</span>`
            : "";
        const primaryError = bannerApplyErrors.has(primary.groupKey)
            ? `<div class="smart-inbox-group-banner-error" role="alert" aria-live="polite">${escapeHTML(bannerApplyErrors.get(primary.groupKey))}</div>`
            : "";

        html += `
            <div class="smart-inbox-group-banner-primary">
                <div class="smart-inbox-group-banner-row">
                    <div class="smart-inbox-group-banner-content">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-layers" style="color: #c4b5fd;"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
                        <span>Als Serie gruppieren: <strong>${escapeHTML(primary.groupKey)}</strong> (${primary.members.length} Folgen, ${primarySeasonsStr})${primaryHintHtml}</span>
                    </div>
                    <div class="smart-inbox-group-banner-actions">
                        <button type="button" class="btn btn-primary btn-xs btn-banner-apply-group" data-group-key="${escapeHTML(primary.groupKey)}">Als Serie gruppieren</button>
                        <button type="button" class="btn btn-secondary btn-xs btn-banner-ignore-group" data-group-key="${escapeHTML(primary.groupKey)}">Ignorieren</button>
                    </div>
                </div>
                ${primaryError}
            </div>
        `;
    }

    if (openGroups.length > 1) {
        const moreGroups = openGroups.slice(1);
        let moreItemsHtml = "";
        moreGroups.forEach(({ groupKey, members }) => {
            const seasonsStr = formatGroupSeasonsLabel(members);
            const itemSeasonCount = new Set(members.map(m => m._se.season)).size;
            const itemHintHtml = itemSeasonCount >= 2
                ? `<span style="display: block; font-size: 0.85em; color: var(--text-muted); margin-top: 2px;">Diese Serie hat mehrere Staffeln – nach dem Gruppieren kannst du in der Liste eine einzelne Staffel oder alle Folgen verarbeiten.</span>`
                : "";
            const itemError = bannerApplyErrors.has(groupKey)
                ? `<div class="smart-inbox-group-banner-error" role="alert" aria-live="polite">${escapeHTML(bannerApplyErrors.get(groupKey))}</div>`
                : "";
            moreItemsHtml += `
                <div class="smart-inbox-group-banner-item">
                    <div class="smart-inbox-group-banner-row">
                        <div class="smart-inbox-group-banner-content">
                            <span>Als Serie gruppieren: <strong>${escapeHTML(groupKey)}</strong> (${members.length} Folgen, ${seasonsStr})${itemHintHtml}</span>
                        </div>
                        <div class="smart-inbox-group-banner-actions">
                            <button type="button" class="btn btn-primary btn-xs btn-banner-apply-group" data-group-key="${escapeHTML(groupKey)}">Als Serie gruppieren</button>
                            <button type="button" class="btn btn-secondary btn-xs btn-banner-ignore-group" data-group-key="${escapeHTML(groupKey)}">Ignorieren</button>
                        </div>
                    </div>
                    ${itemError}
                </div>
            `;
        });

        const moreExpandedAttr = bannerMoreProposalsExpanded ? "true" : "false";
        const moreListDisplay = bannerMoreProposalsExpanded ? "flex" : "none";

        html += `
            <div class="smart-inbox-group-banner-more">
                <button type="button" class="smart-inbox-group-banner-toggle smart-inbox-group-banner-more-toggle" aria-expanded="${moreExpandedAttr}">
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right"><polyline points="9 18 15 12 9 6"/></svg>
                    <span>Weitere Vorschläge (${moreGroups.length})</span>
                </button>
                <div class="smart-inbox-group-banner-more-list" style="display: ${moreListDisplay};">
                    ${moreItemsHtml}
                </div>
            </div>
        `;
    }

    if (ignoredGroups.length > 0) {
        let ignoredItemsHtml = "";
        ignoredGroups.forEach(({ groupKey, members }) => {
            const seasonsStr = formatGroupSeasonsLabel(members);
            ignoredItemsHtml += `
                <div class="smart-inbox-group-banner-item">
                    <div class="smart-inbox-group-banner-row">
                        <div class="smart-inbox-group-banner-content">
                            <span><strong>${escapeHTML(groupKey)}</strong> (${members.length} Folgen, ${seasonsStr})</span>
                        </div>
                        <div class="smart-inbox-group-banner-actions">
                            <button type="button" class="btn btn-secondary btn-xs btn-banner-unignore-group" data-group-key="${escapeHTML(groupKey)}">Wieder anzeigen</button>
                        </div>
                    </div>
                </div>
            `;
        });

        const ignoredExpandedAttr = bannerIgnoredProposalsExpanded ? "true" : "false";
        const ignoredListDisplay = bannerIgnoredProposalsExpanded ? "flex" : "none";

        html += `
            <div class="smart-inbox-group-banner-ignored">
                <div class="smart-inbox-group-banner-ignored-header">
                    <button type="button" class="smart-inbox-group-banner-toggle smart-inbox-group-banner-ignored-toggle" aria-expanded="${ignoredExpandedAttr}">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right"><polyline points="9 18 15 12 9 6"/></svg>
                        <span>Ausgeblendete Vorschläge (${ignoredGroups.length}) – wieder anzeigen</span>
                    </button>
                    <div class="smart-inbox-group-banner-actions">
                        <button type="button" class="btn btn-secondary btn-xs btn-banner-unignore-all">Alle wieder anzeigen</button>
                    </div>
                </div>
                <div class="smart-inbox-group-banner-ignored-list" style="display: ${ignoredListDisplay};">
                    ${ignoredItemsHtml}
                </div>
            </div>
        `;
    }

    banner.style.display = "flex";
    banner.innerHTML = html;

    const moreToggle = banner.querySelector(".smart-inbox-group-banner-more-toggle");
    const moreList = banner.querySelector(".smart-inbox-group-banner-more-list");
    if (moreToggle) {
        moreToggle.setAttribute("aria-expanded", bannerMoreProposalsExpanded ? "true" : "false");
    }
    if (moreList) {
        moreList.style.display = bannerMoreProposalsExpanded ? "flex" : "none";
    }
    if (moreToggle && moreList) {
        const toggleMore = () => {
            bannerMoreProposalsExpanded = !bannerMoreProposalsExpanded;
            moreToggle.setAttribute("aria-expanded", bannerMoreProposalsExpanded ? "true" : "false");
            moreList.style.display = bannerMoreProposalsExpanded ? "flex" : "none";
        };
        moreToggle.addEventListener("click", toggleMore);
    }

    const ignoredToggle = banner.querySelector(".smart-inbox-group-banner-ignored-toggle");
    const ignoredList = banner.querySelector(".smart-inbox-group-banner-ignored-list");
    if (ignoredToggle) {
        ignoredToggle.setAttribute("aria-expanded", bannerIgnoredProposalsExpanded ? "true" : "false");
    }
    if (ignoredList) {
        ignoredList.style.display = bannerIgnoredProposalsExpanded ? "flex" : "none";
    }
    if (ignoredToggle && ignoredList) {
        const toggleIgnored = () => {
            bannerIgnoredProposalsExpanded = !bannerIgnoredProposalsExpanded;
            ignoredToggle.setAttribute("aria-expanded", bannerIgnoredProposalsExpanded ? "true" : "false");
            ignoredList.style.display = bannerIgnoredProposalsExpanded ? "flex" : "none";
        };
        ignoredToggle.addEventListener("click", toggleIgnored);
    }

    const ignoreBtns = banner.querySelectorAll(".btn-banner-ignore-group");
    ignoreBtns.forEach((btn, idx) => {
        const candidate = openGroups[idx];
        if (!candidate) return;
        btn.addEventListener("click", () => {
            setInboxGroupIgnored(candidate.groupKey, candidate.members);
            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
        });
    });

    const applyBtns = banner.querySelectorAll(".btn-banner-apply-group");
    applyBtns.forEach((btn, idx) => {
        const candidate = openGroups[idx];
        if (!candidate) return;
        const { groupKey, members } = candidate;
        btn._groupMembers = members;
        const procSet = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : currentSmartInboxProcessingSet;
        const isGroupActive = members.some(m => isInboxProjectProcessing(m, procSet));
        if (isGroupActive) {
            btn.disabled = true;
            btn.style.opacity = "0.5";
            btn.style.cursor = "not-allowed";
        }
        btn.addEventListener("click", async (e) => {
            if (groupWorkflowRunning) return;
            const targetBtn = e.currentTarget || e.target;
            if (targetBtn && targetBtn.disabled) return;
            const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : currentSmartInboxProcessingSet;
            if (members.some(m => isInboxProjectProcessing(m, liveProc))) return;
            groupWorkflowRunning = true;
            if (targetBtn) {
                targetBtn.disabled = true;
                targetBtn.textContent = "wird gestartet…";
            }
            try {
                bannerApplyErrors.delete(groupKey);
                appliedInboxGroups.add(groupKey);
                renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
                const seasonCount = new Set(members.map(m => m._se.season)).size;
                if (seasonCount < 2) {
                    const sortedMembers = [...members].sort((a, b) => {
                        if (a._se.season !== b._se.season) return a._se.season - b._se.season;
                        if (a._se.episode !== b._se.episode) return a._se.episode - b._se.episode;
                        return String(a.project || "").localeCompare(String(b.project || ""), "de", { numeric: true, sensitivity: "base" });
                    });
                    const files = sortedMembers.map(m => inboxFilesEntryForItem(m));
                    await startSeriesGroupWorkflow(groupKey, files);
                }
            } catch (err) {
                appliedInboxGroups.delete(groupKey);
                console.error("Serien-Start aus Gruppenbanner fehlgeschlagen:", err);
                bannerApplyErrors.set(groupKey, "Serien-Start fehlgeschlagen. Bitte erneut versuchen.");
                renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
            } finally {
                groupWorkflowRunning = false;
            }
        });
    });

    const unignoreBtns = banner.querySelectorAll(".btn-banner-unignore-group");
    unignoreBtns.forEach((btn, idx) => {
        const candidate = ignoredGroups[idx];
        if (!candidate) return;
        btn.addEventListener("click", () => {
            clearInboxGroupIgnored(candidate.groupKey);
            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
        });
    });

    const unignoreAllBtn = banner.querySelector(".btn-banner-unignore-all");
    if (unignoreAllBtn) {
        unignoreAllBtn.addEventListener("click", () => {
            ignoredGroups.forEach(({ groupKey }) => {
                clearInboxGroupIgnored(groupKey);
            });
            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
        });
    }
}

function detectManualGroupSeriesName(files, fallbackName) {
    if (!Array.isArray(files) || files.length === 0) return fallbackName || "";
    const episodeRegex = /(?:[._\s\-]+|\b)(?:[sS]\d{1,4}[eE]\d{1,4}|\d{1,3}x\d{1,4}|(?:staffel|season)\s*\d+\s*(?:folge|episode)\s*\d+|(?:staffel|season)\s*\d+|(?:folge|episode)\s*\d+)(?:[._\s\-]+|\b|$)/i;
    const prefixes = files.map(f => {
        let base = String(f || '').replace(/^.*[\\/]/, '').replace(/\.[^/.]+$/, '');
        const match = base.match(episodeRegex);
        if (match && match.index !== undefined) {
            base = base.slice(0, match.index);
        }
        return base.replace(/[\s._-]+$/, '').trim();
    });

    let common = prefixes[0] || "";
    for (let i = 1; i < prefixes.length; i++) {
        while (common && !prefixes[i].toLowerCase().startsWith(common.toLowerCase())) {
            common = common.slice(0, -1);
        }
    }
    common = common.replace(/[\s._-]+$/, '').trim();
    return common || fallbackName || "";
}

function countSelectedMovieAndDokuProjects() {
    const rawSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
    let onlyMovieCount = 0;
    let onlyDokuCount = 0;
    for (const proj of selectedInboxMovieProjects) {
        const match = rawSuggestions.find((s) => s && !s.is_group && s.project === proj);
        const eff = match ? getEffectiveInboxMediaType(match) : (inboxMediaTypeOverrides.get(proj) || "movie");
        if (eff === "doku") {
            onlyDokuCount += 1;
        } else {
            onlyMovieCount += 1;
        }
    }
    return { onlyMovieCount, onlyDokuCount };
}

function formatBulkCountLabel(seriesCount, movieCount) {
    if (seriesCount === 0 && movieCount === 0) {
        return "0 ausgewählt";
    }
    if (seriesCount >= 1 && movieCount === 0) {
        return `${seriesCount} ausgewählt`;
    }
    const { onlyMovieCount, onlyDokuCount } = countSelectedMovieAndDokuProjects();
    const parts = [];
    if (onlyMovieCount > 0 && onlyDokuCount > 0) {
        parts.push(`${onlyMovieCount} ${onlyMovieCount === 1 ? "Film" : "Filme"}`);
        parts.push(`${onlyDokuCount} ${onlyDokuCount === 1 ? "Doku" : "Dokus"}`);
    } else if (onlyDokuCount > 0 && onlyMovieCount === 0) {
        parts.push(`${onlyDokuCount} ${onlyDokuCount === 1 ? "Doku" : "Dokus"}`);
    } else {
        parts.push(`${movieCount} ${movieCount === 1 ? "Film" : "Filme"}`);
    }
    if (seriesCount >= 1) {
        parts.push(`${seriesCount} Folgen`);
    }
    return `${parts.join(" · ")} ausgewählt`;
}

function syncExclusiveCheckboxLocks() {
    const smartInboxList = document.getElementById("smart-inbox-list");
    if (!smartInboxList || typeof smartInboxList.querySelectorAll !== "function") return;
    const hasSeriesSelection = selectedInboxProjects.size >= 1;
    const hasMovieSelection = selectedInboxMovieProjects.size >= 1;
    const activeSet = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : new Set();
    const renderSet = currentSmartInboxProcessingSet || new Set();
    const rawSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];

    smartInboxList.querySelectorAll(".smart-inbox-cb").forEach(cb => {
        const proj = (cb.dataset && cb.dataset.project !== undefined ? cb.dataset.project : cb.getAttribute("data-project")) || "";
        const match = rawSuggestions.find(s => s && s.project === proj);
        const proc = isInboxProjectProcessing(match || proj, activeSet) || isInboxProjectProcessing(match || proj, renderSet);
        const locked = hasMovieSelection && !cb.checked;
        cb.disabled = Boolean(proc || locked);
        cb.style.cursor = cb.disabled ? "not-allowed" : "pointer";
        cb.style.opacity = cb.disabled ? "0.5" : "";
        if (locked) {
            cb.setAttribute("title", "Erst Filmreihe starten oder Auswahl aufheben");
        } else {
            if (match && match.is_dir === true && match.single_video_relpath) {
                cb.setAttribute("title", `Verarbeitet wird: ${match.single_video_relpath}`);
            } else if (cb.getAttribute("title") === "Erst Filmreihe starten oder Auswahl aufheben") {
                cb.removeAttribute("title");
            }
        }
        cb.title = cb.getAttribute("title") || "";
    });

    smartInboxList.querySelectorAll(".smart-inbox-movie-cb").forEach(cb => {
        const proj = (cb.dataset && cb.dataset.project !== undefined ? cb.dataset.project : cb.getAttribute("data-project")) || "";
        const match = rawSuggestions.find(s => s && s.project === proj);
        const proc = isInboxProjectProcessing(match || proj, activeSet) || isInboxProjectProcessing(match || proj, renderSet);
        const locked = hasSeriesSelection && !cb.checked;
        cb.disabled = Boolean(proc || locked);
        cb.style.cursor = cb.disabled ? "not-allowed" : "pointer";
        cb.style.opacity = cb.disabled ? "0.5" : "";
        if (locked) {
            cb.setAttribute("title", "Erst Serien-Auswahl starten oder Auswahl aufheben");
        } else if (cb.getAttribute("title") === "Erst Serien-Auswahl starten oder Auswahl aufheben") {
            cb.removeAttribute("title");
        }
        cb.title = cb.getAttribute("title") || "";
    });
}

function updateBulkActionsBarUI() {
    const bulkBar = document.getElementById("smart-inbox-bulk-actions");
    if (!bulkBar) {
        syncExclusiveCheckboxLocks();
        return;
    }
    const seriesCount = selectedInboxProjects.size;
    const movieCount = selectedInboxMovieProjects.size;
    const totalCount = seriesCount + movieCount;
    if (totalCount >= 1) {
        const bulkErrorHtml = bulkStartError
            ? `<div class="smart-inbox-group-banner-error" role="alert" aria-live="polite" style="width: 100%;">${escapeHTML(bulkStartError)}</div>`
            : "";
        const countLabel = formatBulkCountLabel(seriesCount, movieCount);
        const { onlyMovieCount, onlyDokuCount } = countSelectedMovieAndDokuProjects();
        let movieBtnLabel;
        if (onlyDokuCount > 0 && onlyMovieCount === 0) {
            movieBtnLabel = movieCount >= 2
                ? `Als Doku-Reihe verarbeiten (${movieCount})`
                : "Im Doku-Assistenten verarbeiten";
        } else if (onlyDokuCount > 0 && onlyMovieCount > 0) {
            movieBtnLabel = `Im Assistenten verarbeiten (${movieCount})`;
        } else {
            movieBtnLabel = movieCount >= 2
                ? `Als Filmreihe verarbeiten (${movieCount})`
                : "Als Filmreihe verarbeiten";
        }
        const seriesBtnLabel = seriesCount >= 2
            ? `Ausgewählte Folgen als Serie verarbeiten (${seriesCount})`
            : "Ausgewählte Folgen als Serie verarbeiten";
        const movieBtnHtml = movieCount >= 1
            ? `<button type="button" class="btn btn-primary btn-xs" id="btn-bulk-queue-movies">${movieBtnLabel}</button>`
            : "";
        const seriesBtnHtml = seriesCount >= 1
            ? `<button type="button" class="btn btn-primary btn-xs" id="btn-bulk-group-series">${seriesBtnLabel}</button>`
            : "";
        const sortBar = document.getElementById("smart-inbox-sort-bar");
        if (sortBar && sortBar.style.display === "none") {
            sortBar.style.display = "flex";
        }
        bulkBar.style.display = "flex";
        bulkBar.innerHTML = `
            <div class="smart-inbox-bulk-info">
                <span id="smart-inbox-bulk-count">${countLabel}</span>
            </div>
            ${bulkErrorHtml}
            <div class="smart-inbox-bulk-buttons">
                <button type="button" class="btn btn-secondary btn-xs" id="btn-bulk-deselect">Auswahl aufheben</button>
                ${movieBtnHtml}
                ${seriesBtnHtml}
            </div>
        `;
        bulkBar.querySelector("#btn-bulk-deselect")?.addEventListener("click", () => {
            bulkStartError = null;
            selectedInboxProjects.clear();
            selectedInboxMovieProjects.clear();
            updateBulkActionsBarUI();
            const smartInboxList = document.getElementById("smart-inbox-list");
            if (smartInboxList) {
                smartInboxList.querySelectorAll(".smart-inbox-cb").forEach(cb => {
                    cb.checked = false;
                });
                smartInboxList.querySelectorAll(".smart-inbox-movie-cb").forEach(cb => {
                    cb.checked = false;
                });
            }
        });
        bulkBar.querySelector("#btn-bulk-queue-movies")?.addEventListener("click", (e) => {
            if (groupWorkflowRunning) return;
            const btn = e.currentTarget || e.target;
            if (btn && btn.disabled) return;
            groupWorkflowRunning = true;
            let originalContent = "";
            if (btn) {
                btn.disabled = true;
                originalContent = btn.innerHTML;
                btn.textContent = "wird gestartet…";
            }
            try {
                const rawSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
                const processing = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : new Set();

                const validMovies = [];
                const skippedProjects = [];

                for (const proj of Array.from(selectedInboxMovieProjects)) {
                    const match = rawSuggestions.find(s => s && s.project === proj);
                    if (match && !processing.has(proj) && isInboxProjectEligibleForMovieQueue(match)) {
                        validMovies.push(match);
                    } else {
                        skippedProjects.push(proj);
                    }
                }

                if (skippedProjects.length > 0) {
                    const allMovieCheckboxes = document.querySelectorAll(".smart-inbox-movie-cb");
                    for (const proj of skippedProjects) {
                        selectedInboxMovieProjects.delete(proj);
                        allMovieCheckboxes.forEach(cb => {
                            if (cb.dataset?.project === proj) {
                                cb.checked = false;
                            }
                        });
                    }
                    const countEl = document.getElementById("smart-inbox-bulk-count");
                    if (countEl) {
                        countEl.textContent = formatBulkCountLabel(selectedInboxProjects.size, selectedInboxMovieProjects.size);
                    }
                }

                if (validMovies.length === 0) {
                    alert("Keiner der ausgewählten Filme ist noch verfügbar in der Inbox – nichts gestartet.");
                    updateBulkActionsBarUI();
                    return;
                }

                if (skippedProjects.length > 0) {
                    const skippedCount = skippedProjects.length;
                    alert(skippedCount === 1
                        ? "1 Eintrag ist nicht mehr in der Inbox und wurde übersprungen."
                        : `${skippedCount} Einträge sind nicht mehr in der Inbox und wurden übersprungen.`);
                }

                bulkStartError = null;
                const queueItems = validMovies.map(item => ({
                    projectName: item.project,
                    mediaType: getEffectiveInboxMediaType(item) === "doku" ? "doku" : "movie",
                    query: buildMovieQueryFromInboxItem(item),
                    isDir: Boolean(item.is_dir),
                    videoFilenames: getInboxItemVideoFilenames(item),
                    hasInefficientCodec: typeof item.has_inefficient_codec === "boolean" ? item.has_inefficient_codec : undefined,
                    codecChecked: typeof item.codec_checked === "boolean"
                        ? item.codec_checked
                        : (typeof item.has_inefficient_codec === "boolean" ? true : undefined),
                    detectedCollectionPrefix: (typeof item.detected_collection_prefix === "string" && item.detected_collection_prefix.trim())
                        ? item.detected_collection_prefix.trim()
                        : undefined,
                }));

                const firstIsDoku = queueItems.length > 0 && queueItems[0].mediaType === "doku";
                if (typeof getCatIdBySub === "function") {
                    const defaultDestId = firstIsDoku
                        ? getCatIdBySub("/Dokus/Einzelne Dokus", "3")
                        : getCatIdBySub("/Filme", "1");
                    const nasDest = document.getElementById("movie-nas-destination");
                    if (nasDest) nasDest.value = defaultDestId;
                    const pcloudDest = document.getElementById("movie-pcloud-destination");
                    if (pcloudDest) pcloudDest.value = defaultDestId;
                }

                if (typeof openFilmWizard !== "function" || !document.getElementById("modal-film-wizard")) {
                    throw new Error("Film-Assistent ist nicht verfügbar.");
                }

                openFilmWizard({
                    queue: queueItems,
                    smartConversionDefault: isSmartConversionEnabled(),
                    resolveDefaultDestinationId: typeof getCatIdBySub === "function"
                        ? (mt) => (
                            mt === "doku"
                                ? getCatIdBySub("/Dokus/Einzelne Dokus", "3")
                                : getCatIdBySub("/Filme", "1")
                        )
                        : undefined,
                    onMediaTypeChange: handleWizardMediaTypeChange,
                    onSwitchToSeries: switchWizardProjectToSeries,
                    onProcessSuccess: () => {
                        if (typeof connectLogStream === "function") connectLogStream();
                    },
                    onPersistOptions: typeof saveConversionSettings === "function" ? saveConversionSettings : undefined,
                    onClosed: () => {
                        if (typeof window !== "undefined" && typeof window.goHome === "function") window.goHome();
                    },
                    onLog: typeof appendConsoleLog === "function" ? appendConsoleLog : undefined,
                });

                selectedInboxMovieProjects.clear();
                const smartInboxList = document.getElementById("smart-inbox-list");
                if (smartInboxList) {
                    smartInboxList.querySelectorAll(".smart-inbox-movie-cb").forEach(cb => {
                        cb.checked = false;
                    });
                }
                updateBulkActionsBarUI();
            } catch (err) {
                console.error("Film-Queue-Start fehlgeschlagen:", err);
                bulkStartError = "Start der Film-Queue fehlgeschlagen. Bitte erneut versuchen.";
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = originalContent;
                }
                updateBulkActionsBarUI();
            } finally {
                groupWorkflowRunning = false;
            }
        });
        bulkBar.querySelector("#btn-bulk-group-series")?.addEventListener("click", async (e) => {
            if (groupWorkflowRunning) return;
            const btn = e.currentTarget || e.target;
            if (btn && btn.disabled) return;
            groupWorkflowRunning = true;
            let originalContent = "";
            if (btn) {
                btn.disabled = true;
                originalContent = btn.innerHTML;
                btn.textContent = "wird gestartet…";
            }
            try {
                const rawSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
                const processing = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : new Set();

                const validItems = [];
                const skippedProjects = [];

                for (const proj of Array.from(selectedInboxProjects)) {
                    const match = rawSuggestions.find(s => s && s.project === proj);
                    if (match && !processing.has(proj)) {
                        validItems.push(match);
                    } else {
                        skippedProjects.push(proj);
                    }
                }

                if (skippedProjects.length > 0) {
                    const allCheckboxes = document.querySelectorAll(".smart-inbox-cb");
                    for (const proj of skippedProjects) {
                        selectedInboxProjects.delete(proj);
                        allCheckboxes.forEach(cb => {
                            if (cb.dataset?.project === proj) {
                                cb.checked = false;
                            }
                        });
                    }
                    const countEl = document.getElementById("smart-inbox-bulk-count");
                    if (countEl) {
                        countEl.textContent = `${selectedInboxProjects.size} ausgewählt`;
                    }
                }

                if (validItems.length === 0) {
                    alert("Keine der ausgewählten Dateien ist noch in der Inbox – nichts gestartet.");
                    if (btn) {
                        queueMicrotask(() => {
                            btn.disabled = false;
                            btn.innerHTML = originalContent;
                        });
                    }
                    return;
                }

                if (skippedProjects.length > 0) {
                    const skippedCount = skippedProjects.length;
                    alert(skippedCount === 1
                        ? "1 Eintrag ist nicht mehr in der Inbox und wurde übersprungen."
                        : `${skippedCount} Einträge sind nicht mehr in der Inbox und wurden übersprungen.`);
                }

                const hadBulkError = bulkStartError !== null;
                bulkStartError = null;
                const files = validItems.map(item => inboxFilesEntryForItem(item));
                const firstItem = validItems[0];
                const fallbackName = firstItem ? (firstItem.single_video_query || firstItem.suggested_query || cleanSeriesName(firstItem.project)) : cleanSeriesName(files[0]);
                const groupName = detectManualGroupSeriesName(files, fallbackName);
                await startSeriesGroupWorkflow(groupName, files);
                if (hadBulkError) {
                    updateBulkActionsBarUI();
                }
            } catch (err) {
                console.error("Serien-Start aus Sammelauswahl fehlgeschlagen:", err);
                bulkStartError = "Serien-Start fehlgeschlagen. Bitte erneut versuchen.";
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = originalContent;
                }
                updateBulkActionsBarUI();
            } finally {
                groupWorkflowRunning = false;
            }
        });
    } else {
        bulkStartError = null;
        bulkBar.style.display = "none";
        bulkBar.innerHTML = "";
    }
    syncExclusiveCheckboxLocks();
}

function startSeriesGroupWorkflow(groupName, files) {
    if (!Array.isArray(files) || files.length === 0) return Promise.resolve();
    activeSeriesGroupFiles = [...files];
    activeSeriesGroupName = groupName || "";
    if (typeof globalThis !== 'undefined') {
        globalThis.activeSeriesGroupFiles = activeSeriesGroupFiles;
        globalThis.activeSeriesGroupName = activeSeriesGroupName;
    }
    currentProject = "";
    projectFiles = [...files];
    currentShowProfileAutoH265 = null;
    currentProjectCodecKnown = false;
    currentProjectHasInefficientVideo = false;

    if (typeof window !== "undefined") {
        window.isNfoAgentMode = false;
        window.nasFolderSelected = null;
        window.ytNasFolderSelected = null;
    }

    // Reset local profile search
    const profileSearchInput = document.getElementById("series-local-profile-search");
    if (profileSearchInput) {
        profileSearchInput.value = "";
    }
    if (typeof allLocalProfiles !== "undefined" && typeof renderLocalProfilesDropdown === "function") {
        renderLocalProfilesDropdown(allLocalProfiles);
    }

    // Reset manual mode variables
    isManualMovieMode = false;
    isManualSeriesMode = false;

    const manualMovieContainer = document.getElementById("manual-movie-container");
    if (manualMovieContainer) manualMovieContainer.classList.add("hidden");
    const manualSeriesContainer = document.getElementById("manual-series-container");
    if (manualSeriesContainer) manualSeriesContainer.classList.add("hidden");

    const btnManualMovie = document.getElementById("btn-manual-movie");
    if (btnManualMovie) {
        btnManualMovie.classList.remove("active");
        btnManualMovie.textContent = "Manuell eintragen";
    }
    const btnManualSeries = document.getElementById("btn-manual-series");
    if (btnManualSeries) {
        btnManualSeries.classList.remove("active");
        btnManualSeries.textContent = "Manuell eintragen";
    }

    const mMovieTitle = document.getElementById("manual-movie-title");
    if (mMovieTitle) mMovieTitle.value = "";
    const mMovieYear = document.getElementById("manual-movie-year");
    if (mMovieYear) mMovieYear.value = "";
    const mMoviePlot = document.getElementById("manual-movie-plot");
    if (mMoviePlot) mMoviePlot.value = "";
    const mSeriesTitle = document.getElementById("manual-series-title");
    if (mSeriesTitle) mSeriesTitle.value = "";
    const mSeriesPlot = document.getElementById("manual-series-plot");
    if (mSeriesPlot) mSeriesPlot.value = "";

    selectedMovie = null;
    selectedShow = null;
    selectShowRequestId++;
    detectExistingSeriesRequestId++;
    setSeriesCollectionsState([], { asBaseline: true });
    const moviePanel = document.getElementById("selected-movie-panel");
    if (moviePanel) moviePanel.classList.add("hidden");
    const showPanel = document.getElementById("selected-show-panel");
    if (showPanel) showPanel.classList.add("hidden");
    const movieResults = document.getElementById("movie-search-results");
    if (movieResults) movieResults.innerHTML = "";
    const seriesResults = document.getElementById("series-search-results");
    if (seriesResults) seriesResults.innerHTML = "";
    const matchContainer = document.getElementById("matching-panel-container");
    if (matchContainer) matchContainer.innerHTML = "";
    const seriesExec = document.getElementById("series-execution-panel");
    if (seriesExec) seriesExec.classList.add("hidden");

    // Update active state in UI list and navs
    document.querySelectorAll(".project-item").forEach(item => {
        item.classList.remove("active");
    });
    ["nav-tools-dashboard", "nav-settings-dashboard", "nav-dashboard"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("active");
    });

    // Hide context panels and reset mode cards on new project selection
    document.querySelectorAll(".context-panel").forEach(c => c.classList.add("hidden"));
    ["movie", "series", "doku", "tools"].forEach(m => {
        const el = document.getElementById(`mode-${m}`);
        if (el) {
            el.classList.remove("active");
            el.setAttribute("aria-checked", "false");
        }
    });

    // Close NFO details panels by default
    const movieDetails = document.getElementById("movie-nfo-details");
    if (movieDetails) movieDetails.removeAttribute("open");
    const seriesDetails = document.getElementById("series-nfo-details");
    if (seriesDetails) seriesDetails.removeAttribute("open");

    if (typeof triggerQualityHintUpdates === "function") {
        triggerQualityHintUpdates();
    }

    applySmartConversionDefault(false, { codecKnown: false });
    const rawGroupSuggestions = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
    const nonGroupSuggestions = rawGroupSuggestions.filter((s) => s && !s.is_group);
    let anyInefficientGroupFile = false;
    let allGroupFilesChecked = files.length > 0;
    for (const f of files) {
        const matched = nonGroupSuggestions.find(
            (s) => inboxFilesEntryForItem(s) === f || s.project === f || s.single_video_relpath === f
        );
        if (matched && matched.codec_checked !== false && typeof matched.has_inefficient_codec === "boolean") {
            if (matched.has_inefficient_codec === true) {
                anyInefficientGroupFile = true;
            }
        } else {
            allGroupFilesChecked = false;
        }
    }
    if (anyInefficientGroupFile) {
        applySmartConversionDefault(true, { codecKnown: true });
    } else if (allGroupFilesChecked) {
        applySmartConversionDefault(false, { codecKnown: true });
    }

    // UI View Switching: Arbeitsansicht zeigen
    document.querySelectorAll(".view-panel").forEach(p => {
        p.classList.add("hidden");
        p.classList.remove("active");
    });
    const viewFolder = document.getElementById("view-folder");
    if (viewFolder) {
        viewFolder.classList.remove("hidden");
        viewFolder.classList.add("active");
    }
    if (typeof scrollToDetailTop === "function" && typeof document !== "undefined" && document.body) {
        scrollToDetailTop();
    }

    const title = document.getElementById("current-project-title");
    if (title) {
        title.textContent = groupName ? `Gruppe: ${groupName}` : "Serie (Gruppe)";
    }
    const path = document.getElementById("current-project-path");
    if (path) {
        path.textContent = `${files.length} Datei(en) ausgewählt`;
    }
    const statsContainer = document.getElementById("project-stats-container");
    if (statsContainer) {
        statsContainer.style.display = "none";
    }

    // Modus-Auswahl sichtbar
    const modeSelector = document.getElementById("folder-mode-selector");
    const recursiveNotice = document.getElementById("recursive-mode-notice");
    if (modeSelector) modeSelector.classList.remove("hidden");
    if (recursiveNotice) recursiveNotice.classList.add("hidden");

    // Dateiliste in view-folder füllen
    const tbody = document.getElementById("files-table-body");
    if (tbody) {
        let rowsHtml = "";
        files.forEach(f => {
            const isDir = f.endsWith("/");
            const name = isDir ? f.slice(0, -1) : f;
            const ext = isDir ? "ordner" : f.split('.').pop().toLowerCase();
            const isVideo = !isDir && INBOX_VIDEO_EXT_RE.test(f);

            let badgeClass = "file-type-badge";
            if (isDir) badgeClass += " dir";
            else if (isVideo) badgeClass += " video";
            else if (['srt', 'vtt', 'ass', 'ssa', 'sub', 'idx'].includes(ext)) badgeClass += " subtitle";
            else if (ext === 'nfo') badgeClass += " nfo";

            rowsHtml += `
                <tr>
                    <td>${escapeHTML(name)}</td>
                    <td><span class="${badgeClass}">${isDir ? "ORDNER" : ext.toUpperCase()}</span></td>
                    <td style="text-align:right;"></td>
                </tr>
            `;
        });
        tbody.innerHTML = rowsHtml;
    }

    // Modus 'Serie' aktivieren
    const modeCard = document.getElementById("mode-series");
    if (modeCard) {
        modeCard.classList.add("active");
        modeCard.setAttribute("aria-checked", "true");
        modeCard.click();
    }

    const seriesContext = document.getElementById("context-series");
    if (seriesContext) {
        seriesContext.classList.remove("hidden");
    }

    const searchInput = document.getElementById("series-search-query");
    if (searchInput) {
        searchInput.value = groupName || "";
    }

    if (typeof searchSeries === "function" && groupName) {
        return searchSeries();
    }
    return Promise.resolve();
}


const INBOX_FILTER_DEFINITIONS = [
    { key: "all", label: "Alle" },
    { key: "movie", label: "Filme" },
    { key: "tv", label: "Serien" },
    { key: "doku", label: "Dokus" },
    { key: "anime", label: "Anime" },
    { key: "h265", label: "H.265 empfohlen" }
];
const VALID_INBOX_FILTERS = new Set(INBOX_FILTER_DEFINITIONS.map(d => d.key));
let currentInboxSearchQuery = "";

function getInboxFilterState() {
    try {
        if (typeof sessionStorage !== "undefined" && sessionStorage !== null) {
            const raw = sessionStorage.getItem("smart-inbox-filter");
            if (raw && VALID_INBOX_FILTERS.has(raw)) return raw;
        }
    } catch (e) {}
    return "all";
}

function setInboxFilterState(filterKey) {
    const normalized = VALID_INBOX_FILTERS.has(filterKey) ? filterKey : "all";
    try {
        if (typeof sessionStorage !== "undefined" && sessionStorage !== null) {
            sessionStorage.setItem("smart-inbox-filter", normalized);
        }
    } catch (e) {}
}

function matchesInboxCategoryFilter(item, filterKey) {
    if (!item) return false;
    if (!filterKey || filterKey === "all") return true;
    if (item.is_group === true) {
        if (filterKey === "tv") return true;
        if (filterKey === "h265") {
            return Boolean(item.has_inefficient_codec || (Array.isArray(item.items) && item.items.some(m => m && m.has_inefficient_codec)));
        }
        return false;
    }
    const effectiveType = getEffectiveInboxMediaType(item);
    if (filterKey === "h265") return Boolean(item.has_inefficient_codec);
    return effectiveType === filterKey;
}

function matchesInboxSearchQuery(item, rawQuery) {
    const q = String(rawQuery || "").trim().toLowerCase();
    if (!q) return true;
    if (!item) return false;
    if (item.is_group === true) {
        return String(item.project || "").toLowerCase().includes(q)
            || String(item.group_key || "").toLowerCase().includes(q)
            || (Array.isArray(item.items) && item.items.some(m => matchesInboxSearchQuery(m, q)));
    }
    for (const val of [item.project, item.suggested_query, item.single_video_query, item.single_video_relpath]) {
        if (String(val || "").toLowerCase().includes(q)) return true;
    }
    if (Array.isArray(item.video_filenames) && item.video_filenames.some(fn => String(fn || "").toLowerCase().includes(q))) {
        return true;
    }
    return Array.isArray(item.video_relpaths) && item.video_relpaths.some(rp => String(rp || "").toLowerCase().includes(q));
}

function filterInboxSuggestions(items, filterKey, searchQuery) {
    if (!Array.isArray(items)) return [];
    return items.filter(item => matchesInboxCategoryFilter(item, filterKey) && matchesInboxSearchQuery(item, searchQuery));
}

function ensureSmartInboxFilterBarDOM(filterBar) {
    if (!filterBar) return;
    const existingChips = filterBar.querySelectorAll(".smart-inbox-filter-chip");
    if (!existingChips || existingChips.length === 0) {
        const chipsWrap = document.createElement("div");
        chipsWrap.className = "smart-inbox-filter-chips";
        chipsWrap.setAttribute("role", "group");
        INBOX_FILTER_DEFINITIONS.forEach(def => {
            const btn = document.createElement("button");
            btn.setAttribute("type", "button");
            btn.className = "btn btn-secondary btn-xs smart-inbox-filter-chip";
            btn.setAttribute("data-filter", def.key);
            btn.setAttribute("aria-pressed", def.key === "all" ? "true" : "false");
            btn.textContent = def.label;
            chipsWrap.appendChild(btn);
        });
        filterBar.appendChild(chipsWrap);
    }
    const searchInput = document.getElementById("smart-inbox-search") || filterBar.querySelector(".smart-inbox-search-input");
    if ((!searchInput || !searchInput.tagName || searchInput.tagName.toUpperCase() !== "INPUT") && !filterBar.querySelector(".smart-inbox-search-input")) {
        const searchWrap = document.createElement("div");
        searchWrap.className = "smart-inbox-search-wrap";
        const inp = document.createElement("input");
        inp.setAttribute("type", "search");
        inp.id = "smart-inbox-search";
        inp.className = "smart-inbox-search-input";
        inp.setAttribute("placeholder", "Projekte filtern…");
        inp.setAttribute("aria-label", "Inbox durchsuchen");
        searchWrap.appendChild(inp);
        filterBar.appendChild(searchWrap);
    }
}

function initSmartInboxFilterBar() {
    const filterBar = document.getElementById("smart-inbox-filter-bar");
    if (!filterBar) return;
    ensureSmartInboxFilterBarDOM(filterBar);
    filterBar.querySelectorAll(".smart-inbox-filter-chip").forEach(chip => {
        if (chip.dataset.initialized === "true") return;
        chip.dataset.initialized = "true";
        bindSingleClickAction(chip, () => {
            setInboxFilterState(chip.getAttribute("data-filter") || "all");
            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
        });
    });
    const searchInput = filterBar.querySelector(".smart-inbox-search-input") || document.getElementById("smart-inbox-search");
    if (searchInput && searchInput.dataset.initialized !== "true") {
        searchInput.dataset.initialized = "true";
        const onSearchChange = () => {
            currentInboxSearchQuery = String(searchInput.value || "");
            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
        };
        searchInput.addEventListener("input", onSearchChange);
        searchInput.addEventListener("search", onSearchChange);
    }
}

function updateSmartInboxFilterBarUI(allItems, activeFilter) {
    const filterBar = document.getElementById("smart-inbox-filter-bar");
    if (!filterBar) return;
    ensureSmartInboxFilterBarDOM(filterBar);
    const items = Array.isArray(allItems) ? allItems : [];
    filterBar.querySelectorAll(".smart-inbox-filter-chip").forEach(chip => {
        const fk = chip.getAttribute("data-filter") || "all";
        const def = INBOX_FILTER_DEFINITIONS.find(d => d.key === fk);
        const count = items.filter(it => matchesInboxCategoryFilter(it, fk)).length;
        const isActive = fk === activeFilter;
        chip.setAttribute("aria-pressed", isActive ? "true" : "false");
        if (chip.classList) {
            if (isActive) chip.classList.add("active");
            else chip.classList.remove("active");
        }
        chip.textContent = `${def ? def.label : fk} (${count})`;
    });
    const searchInput = filterBar.querySelector(".smart-inbox-search-input") || document.getElementById("smart-inbox-search");
    if (searchInput && typeof searchInput.value === "string") {
        currentInboxSearchQuery = searchInput.value;
    }
}

function resetSmartInboxFilters() {
    setInboxFilterState("all");
    currentInboxSearchQuery = "";
    const filterBar = document.getElementById("smart-inbox-filter-bar");
    const searchInput = (filterBar && filterBar.querySelector(".smart-inbox-search-input")) || document.getElementById("smart-inbox-search");
    if (searchInput) searchInput.value = "";
    renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
}

function updateSmartInboxSortBarUI(activeField, activeDir) {
    const sortBar = document.getElementById("smart-inbox-sort-bar");
    if (!sortBar) return;
    const buttons = sortBar.querySelectorAll(".smart-inbox-sort-btn");
    const labelMap = {
        name: "Name",
        date: "Datum",
        size: "Größe"
    };
    buttons.forEach(btn => {
        const f = btn.getAttribute("data-field");
        const baseLabel = labelMap[f] || f;
        if (f === activeField) {
            btn.setAttribute("aria-pressed", "true");
            const arrow = activeDir === "asc" ? "▲" : "▼";
            btn.innerHTML = `${baseLabel} <span aria-hidden="true">${arrow}</span>`;
        } else {
            btn.setAttribute("aria-pressed", "false");
            btn.textContent = baseLabel;
        }
    });
}

function initSmartInboxSortBar() {
    const sortBar = document.getElementById("smart-inbox-sort-bar");
    if (!sortBar || sortBar.dataset.initialized === "true") return;
    sortBar.dataset.initialized = "true";

    const buttons = sortBar.querySelectorAll(".smart-inbox-sort-btn");
    buttons.forEach(btn => {
        btn.addEventListener("click", () => {
            const field = btn.getAttribute("data-field");
            const currentState = getInboxSortState();
            let newDir = "asc";
            if (currentState.field === field) {
                newDir = currentState.direction === "asc" ? "desc" : "asc";
            }
            setInboxSortState(field, newDir);
            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
        });
    });
}

function renderSmartInboxList(rawSuggestions, processingSet) {
    const cardSmartInbox = document.getElementById("card-smart-inbox");
    const smartInboxList = document.getElementById("smart-inbox-list");
    const filterBar = document.getElementById("smart-inbox-filter-bar");
    const sortBar = document.getElementById("smart-inbox-sort-bar");
    if (!cardSmartInbox || !smartInboxList) return;

    initSmartInboxRefreshControls();
    smartInboxList.setAttribute("aria-busy", "false");

    currentSmartInboxRawSuggestions = rawSuggestions || [];
    const suggestions = currentSmartInboxRawSuggestions;
    const currentProcessing = processingSet || (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing ? activeProjectsProcessing : new Set());
    currentSmartInboxProcessingSet = currentProcessing;

    for (const proj of Array.from(selectedInboxProjects)) {
        const item = suggestions.find(s => s && s.project === proj);
        if (!item || isInboxProjectProcessing(item, currentProcessing) || !isInboxProjectEligibleForSelection(item)) {
            selectedInboxProjects.delete(proj);
        }
    }
    for (const proj of Array.from(selectedInboxMovieProjects)) {
        const item = suggestions.find(s => s && s.project === proj);
        if (!item || isInboxProjectProcessing(item, currentProcessing) || !isInboxProjectEligibleForMovieQueue(item)) {
            selectedInboxMovieProjects.delete(proj);
        }
    }
    for (const proj of Array.from(expandedInboxSplitProjects)) {
        const item = suggestions.find(s => s && s.project === proj);
        if (!item || getInboxItemVideoRelpaths(item).length < 2) {
            expandedInboxSplitProjects.delete(proj);
        }
    }
    updateBulkActionsBarUI();

    cardSmartInbox.style.display = "block";

    if (suggestions.length > 0) {
        if (filterBar) filterBar.style.display = "flex";
        if (sortBar) sortBar.style.display = "flex";
        initSmartInboxFilterBar();
        initSmartInboxSortBar();
        const sortState = getInboxSortState();
        updateSmartInboxSortBarUI(sortState.field, sortState.direction);

        const validGroups = detectInboxGroups(suggestions);
        updateGroupBannerUI(validGroups);

        const processedSuggestions = buildGroupedInboxSuggestions(suggestions, appliedInboxGroups);
        const filterState = getInboxFilterState();
        updateSmartInboxFilterBarUI(processedSuggestions, filterState);
        const searchInput = (filterBar && filterBar.querySelector(".smart-inbox-search-input")) || document.getElementById("smart-inbox-search");
        const activeSearchQuery = (searchInput && typeof searchInput.value === "string") ? searchInput.value : currentInboxSearchQuery;
        const filteredSuggestions = filterInboxSuggestions(processedSuggestions, filterState, activeSearchQuery);
        const sortedSuggestions = sortInboxSuggestions(filteredSuggestions, sortState.field, sortState.direction);

        smartInboxList.innerHTML = "";

        if (sortedSuggestions.length === 0) {
            const emptyFilterDiv = document.createElement("div");
            emptyFilterDiv.className = "smart-inbox-filter-empty";
            const msgSpan = document.createElement("span");
            msgSpan.textContent = "Keine Projekte entsprechen dem aktuellen Filter.";
            const resetBtn = document.createElement("button");
            resetBtn.setAttribute("type", "button");
            resetBtn.className = "btn btn-secondary btn-xs btn-inbox-filter-reset";
            resetBtn.id = "btn-inbox-filter-reset";
            resetBtn.textContent = "Filter zurücksetzen";
            bindSingleClickAction(resetBtn, () => resetSmartInboxFilters());
            emptyFilterDiv.appendChild(msgSpan);
            emptyFilterDiv.appendChild(resetBtn);
            smartInboxList.appendChild(emptyFilterDiv);
            updateBulkActionsBarUI();
            return;
        }

        sortedSuggestions.forEach(item => {
            if (item.is_group === true) {
                // Group pseudo-row (AK11: own class, data-group-key, NO data-project, NO quarantine button)
                const groupDiv = document.createElement("div");
                groupDiv.className = "smart-inbox-group-row";
                groupDiv.setAttribute("data-group-key", item.group_key);
                groupDiv._groupMembers = item.items;
                groupDiv.style.cssText = "background: rgba(139, 92, 246, 0.04); border: 1px solid rgba(139, 92, 246, 0.25); border-radius: 8px; padding: 14px 18px; display: flex; flex-direction: column; gap: 10px; transition: all 0.2s ease;";

                const metaSegments = [`${escapeHTML(String(item.video_count))} Folgen`];
                if (item.total_size !== null && item.total_size !== undefined && typeof item.total_size === 'number') {
                    metaSegments.push(formatBytes(item.total_size));
                }
                if (item.modified_at !== null && item.modified_at !== undefined && typeof item.modified_at === 'number') {
                    const formattedDate = formatDateDe(item.modified_at);
                    if (formattedDate) metaSegments.push(formattedDate);
                }
                const metaHtml = metaSegments.join(" · ");

                const isGroupExpanded = expandedInboxGroups.has(item.group_key);

                const headerDiv = document.createElement("div");
                headerDiv.className = "smart-inbox-group-header";
                headerDiv.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%;";

                headerDiv.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 10px; flex-grow: 1; flex-wrap: wrap;">
                        <button type="button" class="smart-inbox-group-toggle" aria-expanded="${isGroupExpanded ? 'true' : 'false'}" aria-label="Folgen anzeigen" style="background:none; border:none; color:var(--text-muted); cursor:pointer; padding:4px; display:inline-flex; align-items:center;">
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right" style="transition: transform 0.2s ease; ${isGroupExpanded ? 'transform: rotate(90deg);' : ''}"><polyline points="9 18 15 12 9 6"/></svg>
                        </button>
                        <strong class="smart-inbox-group-title" style="font-size: 1rem; color: var(--text-main); overflow-wrap: break-word;">${escapeHTML(item.project)}</strong>
                        <span style="font-size: 0.75em; padding: 2px 8px; border-radius: 12px; font-weight: 500; background: rgba(139, 92, 246, 0.15); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.3);">Serie (Gruppe)</span>
                        <span style="font-size: 0.8em; color: var(--text-muted);">${metaHtml}</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <button type="button" class="status-badge smart-inbox-status-badge smart-inbox-group-status-badge" style="display: none;"></button>
                        <button class="btn btn-primary btn-sm btn-select-group" data-group-key="${escapeHTML(item.group_key)}" style="white-space: nowrap;">
                            <span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-zap" style="height: 12px; width: 12px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>Alle verarbeiten</span>
                        </button>
                    </div>
                `;
                const groupStatusBadge = headerDiv.querySelector(".smart-inbox-group-status-badge");
                if (groupStatusBadge) {
                    bindSingleClickAction(groupStatusBadge, (e) => {
                        if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                        openQueuePanel();
                    });
                }

                const distinctSeasons = Array.from(new Set(item.items.map(m => m._se.season))).sort((a, b) => a - b);
                let seasonsDiv = null;
                if (distinctSeasons.length >= 2) {
                    seasonsDiv = document.createElement("div");
                    seasonsDiv.className = "smart-inbox-group-seasons";
                    seasonsDiv.style.cssText = "display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-top: 4px; border-top: 1px dashed rgba(139, 92, 246, 0.15);";
                    distinctSeasons.forEach(seasonNum => {
                        const seasonMembers = item.items.filter(m => m._se.season === seasonNum);
                        const seasonBtn = document.createElement("button");
                        seasonBtn.setAttribute("type", "button");
                        seasonBtn.className = "btn btn-secondary btn-xs";
                        seasonBtn.style.cssText = "white-space: nowrap;";
                        seasonBtn.textContent = `Staffel ${seasonNum} (${seasonMembers.length})`;
                        seasonBtn._seasonMembers = seasonMembers;
                        seasonBtn.addEventListener("click", async (e) => {
                            if (groupWorkflowRunning) return;
                            const btn = e.currentTarget || e.target;
                            if (btn && btn.disabled) return;
                            const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : currentProcessing;
                            if (item.items.some(m => isInboxProjectProcessing(m, liveProc)) || seasonMembers.some(m => isInboxProjectProcessing(m, liveProc))) {
                                return;
                            }
                            groupWorkflowRunning = true;
                            let originalContent = "";
                            if (btn) {
                                btn.disabled = true;
                                originalContent = btn.textContent;
                                btn.textContent = "wird gestartet…";
                            }
                            try {
                                const hadGroupError = groupRowStartErrors.has(item.group_key);
                                groupRowStartErrors.delete(item.group_key);
                                const files = seasonMembers.map(m => inboxFilesEntryForItem(m));
                                await startSeriesGroupWorkflow(item.group_key, files);
                                if (hadGroupError) {
                                    renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
                                }
                            } catch (err) {
                                console.error("Serien-Start für Staffel fehlgeschlagen:", err);
                                groupRowStartErrors.set(item.group_key, "Serien-Start fehlgeschlagen. Bitte erneut versuchen.");
                                if (btn) {
                                    btn.disabled = false;
                                    btn.textContent = originalContent;
                                }
                                renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
                            } finally {
                                groupWorkflowRunning = false;
                            }
                        });
                        seasonsDiv.appendChild(seasonBtn);
                    });
                }

                const membersDiv = document.createElement("div");
                membersDiv.className = "smart-inbox-group-members";
                membersDiv.style.cssText = `display: ${isGroupExpanded ? 'flex' : 'none'}; flex-direction: column; gap: 6px; margin-top: 8px; padding-top: 10px; border-top: 1px dashed rgba(139, 92, 246, 0.2);`;

                item.items.forEach(m => {
                    const memberEl = document.createElement("div");
                    memberEl.className = "smart-inbox-group-member-item";
                    memberEl.style.cssText = "display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 10px; background: rgba(255, 255, 255, 0.02); border: 1px solid var(--border-light); border-radius: 6px; font-size: 0.85rem;";
                    memberEl.innerHTML = `
                        <div style="display: flex; align-items: center; gap: 8px; overflow: hidden;">
                            <span class="badge-season-episode">${m._se ? m._se.formatted : 'Folge'}</span>
                            <span style="overflow-wrap: break-word; font-weight: 500; color: var(--text-main);">${escapeHTML(m.project)}</span>
                        </div>
                        <div style="font-size: 0.8em; color: var(--text-muted); flex-shrink: 0;">
                            ${m.total_size ? formatBytes(m.total_size) : ''}
                        </div>
                    `;
                    membersDiv.appendChild(memberEl);
                });

                const toggleBtn = headerDiv.querySelector(".smart-inbox-group-toggle");
                const chevronIcon = toggleBtn ? toggleBtn.querySelector("svg") : null;
                const toggleHandler = () => {
                    const isExpanded = toggleBtn.getAttribute("aria-expanded") === "true";
                    if (isExpanded) {
                        expandedInboxGroups.delete(item.group_key);
                        toggleBtn.setAttribute("aria-expanded", "false");
                        membersDiv.style.display = "none";
                        if (chevronIcon) {
                            chevronIcon.style.transform = "rotate(0deg)";
                        }
                    } else {
                        expandedInboxGroups.add(item.group_key);
                        toggleBtn.setAttribute("aria-expanded", "true");
                        membersDiv.style.display = "flex";
                        if (chevronIcon) {
                            chevronIcon.style.transform = "rotate(90deg)";
                        }
                    }
                };
                if (toggleBtn) {
                    toggleBtn.addEventListener("click", toggleHandler);
                    toggleBtn.addEventListener("keydown", (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggleHandler();
                        }
                    });
                }

                headerDiv.querySelector(".btn-select-group")?.addEventListener("click", async (e) => {
                    if (groupWorkflowRunning) return;
                    const btn = e.currentTarget || e.target;
                    if (btn && btn.disabled) return;
                    const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : currentProcessing;
                    if (item.items.some(m => isInboxProjectProcessing(m, liveProc))) return;
                    groupWorkflowRunning = true;
                    let originalContent = "";
                    if (btn) {
                        btn.disabled = true;
                        originalContent = btn.innerHTML;
                        btn.textContent = "wird gestartet…";
                    }
                    try {
                        const hadGroupError = groupRowStartErrors.has(item.group_key);
                        groupRowStartErrors.delete(item.group_key);
                        const files = item.items.map(m => inboxFilesEntryForItem(m));
                        await startSeriesGroupWorkflow(item.group_key, files);
                        if (hadGroupError) {
                            renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
                        }
                    } catch (err) {
                        console.error("Serien-Start aus Gruppenzeile fehlgeschlagen:", err);
                        groupRowStartErrors.set(item.group_key, "Serien-Start fehlgeschlagen. Bitte erneut versuchen.");
                        if (btn) {
                            btn.disabled = false;
                            btn.innerHTML = originalContent;
                        }
                        renderSmartInboxList(currentSmartInboxRawSuggestions, typeof activeProjectsProcessing !== "undefined" ? activeProjectsProcessing : new Set());
                    } finally {
                        groupWorkflowRunning = false;
                    }
                });

                groupDiv.appendChild(headerDiv);
                if (seasonsDiv) {
                    groupDiv.appendChild(seasonsDiv);
                }
                if (groupRowStartErrors.has(item.group_key)) {
                    const errorDiv = document.createElement("div");
                    errorDiv.className = "smart-inbox-group-banner-error";
                    errorDiv.setAttribute("role", "alert");
                    errorDiv.setAttribute("aria-live", "polite");
                    errorDiv.textContent = groupRowStartErrors.get(item.group_key);
                    groupDiv.appendChild(errorDiv);
                }
                groupDiv.appendChild(membersDiv);
                updateGroupRowProcessingUI(groupDiv, currentProcessing);
                smartInboxList.appendChild(groupDiv);
                return;
            }

            ensureInboxTypeMenuGlobalListeners();
            const effectiveMediaType = getEffectiveInboxMediaType(item);
            const autoMediaType = item.media_type || "";
            const canSwitchType = VALID_INBOX_TYPE_OVERRIDES.has(autoMediaType) || VALID_INBOX_TYPE_OVERRIDES.has(effectiveMediaType);
            const isOverridden = Boolean(item.project && inboxMediaTypeOverrides.has(item.project) && inboxMediaTypeOverrides.get(item.project) !== autoMediaType);
            const isMenuOpen = Boolean(canSwitchType && openInboxTypeMenuProject === item.project);
            const typeLabelMap = { movie: "Film", doku: "Doku", tv: "Serie", anime: "Anime" };
            let typeBadge = "";
            let badgeColor = "";
            if (effectiveMediaType === "movie") {
                typeBadge = `<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-film" style="height:12px; width:12px;"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M17 3v18"/><path d="M3 7h4"/><path d="M3 17h4"/><path d="M17 17h4"/><path d="M17 7h4"/><path d="M7 12h10"/></svg>Film</span>`;
                badgeColor = "background: rgba(59, 130, 246, 0.15); color: #3b82f6; border: 1px solid rgba(59, 130, 246, 0.3);";
            } else if (effectiveMediaType === "tv") {
                typeBadge = `<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-tv" style="height:12px; width:12px;"><rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/></svg>Serie</span>`;
                badgeColor = "background: rgba(139, 92, 246, 0.15); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.3);";
            } else if (effectiveMediaType === "doku") {
                typeBadge = `<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-leaf" style="height:12px; width:12px;"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.3 5.45-6"/></svg>Doku</span>`;
                badgeColor = "background: rgba(16, 185, 129, 0.15); color: #10b981; border: 1px solid rgba(16, 185, 129, 0.3);";
            } else if (effectiveMediaType === "anime") {
                typeBadge = `<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-sparkles" style="height:12px; width:12px;"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>Anime</span>`;
                badgeColor = "background: rgba(245, 158, 11, 0.15); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.3);";
            }

            const reasonsList = (item.reasons || []).map(r => `<span style="font-size: 0.8em; padding: 2px 6px; border-radius: 4px; background: rgba(255,255,255,0.05); color: var(--text-muted);">${escapeHTML(r)}</span>`);
            if (item.codec_checked === false) {
                reasonsList.push(`<span class="smart-inbox-analysis-chip" aria-live="polite"><span class="loading-spinner" style="width:10px; height:10px; border-width:2px; margin:0; display:inline-block; vertical-align:middle;"></span>Medienanalyse läuft…</span>`);
            }
            const ignoredSampleCount = Number(item.ignored_sample_count) || 0;
            if (ignoredSampleCount > 0) {
                reasonsList.push(`<span class="smart-inbox-sample-hint">+${ignoredSampleCount} Sample(s) ignoriert</span>`);
            }
            const reasonsHtml = reasonsList.join(" ");

            const metaSegments = [`${escapeHTML(String(item.video_count))} Datei(en)`];
            if (item.total_size !== null && item.total_size !== undefined && typeof item.total_size === 'number') {
                metaSegments.push(formatBytes(item.total_size));
            }
            if (item.modified_at !== null && item.modified_at !== undefined && typeof item.modified_at === 'number') {
                const formattedDate = formatDateDe(item.modified_at);
                if (formattedDate) {
                    metaSegments.push(formattedDate);
                }
            }
            const metaHtml = metaSegments.join(" · ");

            const isProcessing = isInboxProjectProcessing(item, currentProcessing);
            const jobStatus = isProcessing ? (getInboxProjectJobStatus(item.project, item.single_video_relpath) || "running") : null;
            const borderStyle = isProcessing ? "border: 1px solid rgba(0, 229, 255, 0.3);" : "border: 1px solid var(--border-light);";
            const bgStyle = isProcessing ? "background: rgba(0, 229, 255, 0.03);" : "background: rgba(255,255,255,0.02);";

            // Checkbox eligibility check (AK12, AK13, ROADMAP #71, ROADMAP #77, ROADMAP #93)
            const isEligible = isInboxProjectEligibleForSelection(item);

            let checkboxHtml = "";
            if (isEligible) {
                const isChecked = selectedInboxProjects.has(item.project);
                const isLockedByMovies = selectedInboxMovieProjects.size >= 1 && !isChecked;
                const isDisabled = Boolean(isProcessing || isLockedByMovies);
                const disabledAttr = isDisabled ? 'disabled style="cursor: not-allowed; opacity: 0.5;"' : 'style="cursor: pointer;"';
                const lockTitle = isLockedByMovies ? 'Erst Filmreihe starten oder Auswahl aufheben' : '';
                if (item.is_dir === true && item.single_video_relpath) {
                    const titleText = lockTitle || `Verarbeitet wird: ${escapeHTML(item.single_video_relpath)}`;
                    checkboxHtml = `<input type="checkbox" class="smart-inbox-cb" data-project="${escapeHTML(item.project)}" ${isChecked ? 'checked' : ''} ${disabledAttr} aria-label="Ordner mit einer Folge auswählen" title="${titleText}">`;
                } else {
                    const titleAttr = lockTitle ? ` title="${lockTitle}"` : '';
                    checkboxHtml = `<input type="checkbox" class="smart-inbox-cb" data-project="${escapeHTML(item.project)}" ${isChecked ? 'checked' : ''} ${disabledAttr} aria-label="Auswählen für Serie"${titleAttr}>`;
                }
            } else if (isInboxProjectEligibleForMovieQueue(item)) {
                const isMovieChecked = selectedInboxMovieProjects.has(item.project);
                const isLockedBySeries = selectedInboxProjects.size >= 1 && !isMovieChecked;
                const isDisabled = Boolean(isProcessing || isLockedBySeries);
                const disabledAttr = isDisabled ? 'disabled style="cursor: not-allowed; opacity: 0.5;"' : 'style="cursor: pointer;"';
                const titleAttr = isLockedBySeries ? ' title="Erst Serien-Auswahl starten oder Auswahl aufheben"' : '';
                const queueCbAriaLabel = effectiveMediaType === "doku" ? "Doku für Vorab-Queue auswählen" : "Film für Vorab-Queue auswählen";
                checkboxHtml = `<input type="checkbox" class="smart-inbox-movie-cb" data-project="${escapeHTML(item.project)}" ${isMovieChecked ? 'checked' : ''} ${disabledAttr} aria-label="${queueCbAriaLabel}"${titleAttr}>`;
            }

            let filenameSubtitleHtml = "";
            if (item.is_dir === true) {
                const videoFiles = getInboxItemVideoFilenames(item);
                const folderNorm = String(item.project || "").trim().toLowerCase();
                const differsFromFolder = videoFiles.length > 0 && videoFiles.some((fn) => stripMediaExtension(fn).toLowerCase() !== folderNorm);
                if (differsFromFolder) {
                    let subtitleText = "";
                    if (videoFiles.length === 1) {
                        subtitleText = `Datei: ${videoFiles[0]}`;
                    } else {
                        const shown = videoFiles.slice(0, 2).join(", ");
                        const extra = videoFiles.length > 2 ? ` (+${videoFiles.length - 2} weitere)` : "";
                        subtitleText = `Dateien: ${shown}${extra}`;
                    }
                    filenameSubtitleHtml = `<div class="smart-inbox-filename-sub">${escapeHTML(subtitleText)}</div>`;
                }
            }

            const isSplitting = splittingInboxProjects.has(item.project);
            const isBusy = Boolean(isProcessing || isSplitting);
            const videoRelpaths = getInboxItemVideoRelpaths(item);
            const canSplit = item.is_dir === true && videoRelpaths.length >= 2;
            const isSplitExpanded = canSplit && expandedInboxSplitProjects.has(item.project);
            const splitToggleHtml = canSplit
                ? `<button type="button" class="btn btn-secondary btn-xs btn-toggle-split-panel" data-project="${escapeHTML(item.project)}" aria-expanded="${isSplitExpanded ? 'true' : 'false'}" ${isBusy ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}>${isSplitExpanded ? `Dateien ausblenden (${videoRelpaths.length})` : `Dateien trennen (${videoRelpaths.length})`}</button>`
                : "";

            // Compact dropdown type switcher (ROADMAP #93 E2-AK2 / F2)
            let typeControlHtml = "";
            if (canSwitchType) {
                const autoLabel = typeLabelMap[autoMediaType] || "Auto";
                const triggerTitle = isOverridden
                    ? `Medientyp manuell auf ${typeLabelMap[effectiveMediaType] || effectiveMediaType} geändert (Auto: ${autoLabel}) – klicken zum Umstellen`
                    : "Medientyp umstellen (Film / Doku / Serie)";
                const overrideBadgeHtml = isOverridden
                    ? `<span class="inbox-type-override-indicator" title="Manuell umgestellt (Auto: ${escapeHTML(autoLabel)})">manuell</span>`
                    : "";
                const resetOptionHtml = isOverridden
                    ? `<button type="button" role="menuitem" class="inbox-type-menu-option inbox-type-menu-reset" data-project="${escapeHTML(item.project)}" data-type="auto">Auf Auto zurücksetzen (${escapeHTML(autoLabel)})</button>`
                    : "";
                typeControlHtml = `
                    <div class="inbox-type-picker" data-project="${escapeHTML(item.project)}">
                        <button type="button"
                                class="inbox-type-badge-btn is-${escapeHTML(effectiveMediaType)}${isOverridden ? ' is-overridden' : ''}"
                                data-project="${escapeHTML(item.project)}"
                                data-effective-type="${escapeHTML(effectiveMediaType)}"
                                data-auto-type="${escapeHTML(autoMediaType)}"
                                aria-haspopup="menu"
                                aria-expanded="${isMenuOpen ? 'true' : 'false'}"
                                title="${escapeHTML(triggerTitle)}"
                                ${isBusy ? 'disabled' : ''}>
                            ${typeBadge}<span class="inbox-type-chevron" aria-hidden="true">▾</span>
                        </button>
                        ${overrideBadgeHtml}
                        <div class="inbox-type-menu${isMenuOpen ? '' : ' hidden'}" role="menu" aria-label="Medientyp wählen">
                            <button type="button" role="menuitemradio" class="inbox-type-menu-option${effectiveMediaType === 'movie' ? ' active' : ''}" data-project="${escapeHTML(item.project)}" data-type="movie" aria-checked="${effectiveMediaType === 'movie' ? 'true' : 'false'}">Film</button>
                            <button type="button" role="menuitemradio" class="inbox-type-menu-option${effectiveMediaType === 'doku' ? ' active' : ''}" data-project="${escapeHTML(item.project)}" data-type="doku" aria-checked="${effectiveMediaType === 'doku' ? 'true' : 'false'}">Doku</button>
                            <button type="button" role="menuitemradio" class="inbox-type-menu-option${effectiveMediaType === 'tv' ? ' active' : ''}" data-project="${escapeHTML(item.project)}" data-type="tv" aria-checked="${effectiveMediaType === 'tv' ? 'true' : 'false'}">Serie</button>
                            ${resetOptionHtml}
                        </div>
                    </div>
                `;
            } else {
                typeControlHtml = `<span style="font-size: 0.75em; padding: 2px 8px; border-radius: 12px; font-weight: 500; ${badgeColor}">${typeBadge}</span>`;
            }

            const itemDiv = document.createElement("div");
            itemDiv.className = "smart-inbox-item";
            itemDiv.setAttribute("data-project", item.project);
            if (item.is_dir === true && item.single_video_relpath) {
                itemDiv.setAttribute("data-single-relpath", item.single_video_relpath);
                const singleVideoTitle = `Verarbeitet wird: ${item.single_video_relpath}`;
                itemDiv.title = singleVideoTitle;
                itemDiv.setAttribute("title", singleVideoTitle);
            }
            itemDiv.style.cssText = `${bgStyle} ${borderStyle} border-radius: 8px; padding: 14px 18px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; transition: all 0.2s ease;`;
            itemDiv.innerHTML = `
                <div style="display: flex; align-items: center; gap: 12px; flex-grow: 1;">
                    ${checkboxHtml}
                    <div style="display: flex; flex-direction: column; gap: 6px; flex-grow: 1;">
                        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                            <strong style="font-size: 1rem; color: var(--text-main); overflow-wrap: break-word;">${escapeHTML(item.project)}</strong>
                            ${typeControlHtml}
                            <span style="font-size: 0.8em; color: var(--text-muted);">${metaHtml}</span>
                        </div>
                        ${filenameSubtitleHtml}
                        <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px;">
                            ${reasonsHtml}
                        </div>
                    </div>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    ${splitToggleHtml}
                    <button type="button" class="btn btn-secondary btn-xs btn-delete-smart"
                            aria-label="In Quarantäne verschieben"
                            title="In Quarantäne verschieben"
                            ${isBusy ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}>
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" class="lucide lucide-trash-2"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    </button>
                    <button class="btn btn-select-smart"
                            data-media-type="${escapeHTML(effectiveMediaType)}"
                            data-suggested-query="${escapeHTML(item.suggested_query || "")}"></button>
                </div>
            `;

            const sampleHintEl = itemDiv.querySelector(".smart-inbox-sample-hint");
            if (sampleHintEl && Array.isArray(item.ignored_samples) && item.ignored_samples.length > 0) {
                sampleHintEl.title = `Ignorierte Samples: ${item.ignored_samples.join(", ")}`;
                sampleHintEl.setAttribute("title", sampleHintEl.title);
            }

            const btn = itemDiv.querySelector(".btn-select-smart");
            configureSmartInboxButton(btn, item.project, isProcessing, jobStatus);
            if (btn && !isProcessing && isSplitting) {
                btn.disabled = true;
                btn.style.opacity = "0.5";
                btn.style.cursor = "not-allowed";
            }

            const splitToggleBtn = itemDiv.querySelector(".btn-toggle-split-panel");
            if (splitToggleBtn) {
                splitToggleBtn.addEventListener("click", () => {
                    if (splitToggleBtn.disabled || splittingInboxProjects.has(item.project)) return;
                    const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : currentProcessing;
                    if (isInboxProjectProcessing(item, liveProc)) return;
                    if (expandedInboxSplitProjects.has(item.project)) {
                        expandedInboxSplitProjects.delete(item.project);
                    } else {
                        expandedInboxSplitProjects.add(item.project);
                    }
                    renderSmartInboxList(currentSmartInboxRawSuggestions, liveProc);
                });
            }

            const deleteBtn = itemDiv.querySelector(".btn-delete-smart");
            if (deleteBtn) {
                deleteBtn.title = "In Quarantäne verschieben";
                if (!isBusy) {
                    deleteBtn.onclick = () => {
                        if (confirm(`Möchtest du das gesamte Inbox-Projekt "${item.project}" wirklich in die Quarantäne verschieben?`)) {
                            deleteProject(item.project);
                        }
                    };
                }
            }

            const cb = itemDiv.querySelector(".smart-inbox-cb");
            if (cb) {
                if (item.is_dir === true && item.single_video_relpath && !(selectedInboxMovieProjects.size >= 1 && !cb.checked)) {
                    const rawCbTitle = `Verarbeitet wird: ${item.single_video_relpath}`;
                    cb.title = rawCbTitle;
                    cb.setAttribute("title", rawCbTitle);
                } else {
                    cb.title = cb.getAttribute("title") || "";
                }
                cb.addEventListener("change", () => {
                    if (cb.checked && selectedInboxMovieProjects.size >= 1) {
                        cb.checked = false;
                        return;
                    }
                    if (cb.checked) {
                        selectedInboxProjects.add(item.project);
                    } else {
                        selectedInboxProjects.delete(item.project);
                    }
                    updateBulkActionsBarUI();
                });
            }

            const movieCb = itemDiv.querySelector(".smart-inbox-movie-cb");
            if (movieCb) {
                movieCb.title = movieCb.getAttribute("title") || "";
                movieCb.addEventListener("change", () => {
                    if (movieCb.checked && selectedInboxProjects.size >= 1) {
                        movieCb.checked = false;
                        return;
                    }
                    if (movieCb.checked) {
                        selectedInboxMovieProjects.add(item.project);
                    } else {
                        selectedInboxMovieProjects.delete(item.project);
                    }
                    updateBulkActionsBarUI();
                });
            }

            const typeBadgeBtn = itemDiv.querySelector(".inbox-type-badge-btn");
            const typeMenuEl = itemDiv.querySelector(".inbox-type-menu");
            if (typeBadgeBtn && typeMenuEl) {
                typeBadgeBtn.addEventListener("click", (e) => {
                    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                    if (typeBadgeBtn.disabled) return;
                    const currentlyOpen = openInboxTypeMenuProject === item.project;
                    closeOpenInboxTypeMenu({ restoreFocus: false });
                    if (!currentlyOpen) {
                        openInboxTypeMenuProject = item.project;
                        if (typeMenuEl.classList) typeMenuEl.classList.remove("hidden");
                        typeBadgeBtn.setAttribute("aria-expanded", "true");
                    }
                });
                itemDiv.querySelectorAll(".inbox-type-menu-option").forEach((optBtn) => {
                    optBtn.addEventListener("click", (e) => {
                        if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                        const chosenType = optBtn.getAttribute("data-type") || "auto";
                        openInboxTypeMenuProject = null;
                        setInboxMediaTypeOverride(item.project, chosenType);
                        const liveProc = (typeof activeProjectsProcessing !== "undefined" && activeProjectsProcessing) ? activeProjectsProcessing : currentProcessing;
                        renderSmartInboxList(currentSmartInboxRawSuggestions, liveProc);
                    });
                });
            }

            if (isSplitExpanded) {
                const panelDiv = document.createElement("div");
                panelDiv.className = "smart-inbox-split-panel";
                panelDiv.setAttribute("data-project", item.project);

                const headerDiv = document.createElement("div");
                headerDiv.className = "smart-inbox-split-header";

                const headerInfo = document.createElement("span");
                headerInfo.className = "smart-inbox-split-summary";
                headerInfo.textContent = `${videoRelpaths.length} Hauptvideos im Sammelordner`;
                headerDiv.appendChild(headerInfo);

                const splitAllBtn = document.createElement("button");
                splitAllBtn.setAttribute("type", "button");
                splitAllBtn.className = "btn btn-primary btn-xs btn-split-all-inbox";
                splitAllBtn.setAttribute("data-project", item.project);
                splitAllBtn.textContent = `Alle ${videoRelpaths.length} in Einzelprojekte aufteilen`;
                if (isBusy) {
                    splitAllBtn.disabled = true;
                    splitAllBtn.style.opacity = "0.5";
                    splitAllBtn.style.cursor = "not-allowed";
                }
                splitAllBtn.addEventListener("click", () => {
                    if (splitAllBtn.disabled || splittingInboxProjects.has(item.project)) return;
                    splitInboxProjectAll(item.project, videoRelpaths.length);
                });
                headerDiv.appendChild(splitAllBtn);
                panelDiv.appendChild(headerDiv);

                const listDiv = document.createElement("div");
                listDiv.className = "smart-inbox-split-list";

                videoRelpaths.forEach((relPath) => {
                    const rowDiv = document.createElement("div");
                    rowDiv.className = "smart-inbox-split-row";

                    const pathSpan = document.createElement("span");
                    pathSpan.className = "smart-inbox-split-path";
                    pathSpan.textContent = relPath;
                    pathSpan.title = relPath;
                    pathSpan.setAttribute("title", relPath);

                    const singleBtn = document.createElement("button");
                    singleBtn.setAttribute("type", "button");
                    singleBtn.className = "btn btn-secondary btn-xs btn-split-single-inbox";
                    singleBtn.setAttribute("data-project", item.project);
                    singleBtn.setAttribute("data-relpath", relPath);
                    singleBtn.textContent = "Einzeln abspalten";
                    if (isBusy) {
                        singleBtn.disabled = true;
                        singleBtn.style.opacity = "0.5";
                        singleBtn.style.cursor = "not-allowed";
                    }
                    singleBtn.addEventListener("click", () => {
                        if (singleBtn.disabled || splittingInboxProjects.has(item.project)) return;
                        splitInboxProjectSingle(item.project, relPath);
                    });

                    rowDiv.appendChild(pathSpan);
                    rowDiv.appendChild(singleBtn);
                    listDiv.appendChild(rowDiv);
                });

                panelDiv.appendChild(listDiv);
                itemDiv.appendChild(panelDiv);
            }

            smartInboxList.appendChild(itemDiv);
        });

        updateBulkActionsBarUI();
    } else {
        if (filterBar) filterBar.style.display = "none";
        if (sortBar) sortBar.style.display = "none";
        const groupBanner = document.getElementById("smart-inbox-group-banner");
        if (groupBanner) {
            groupBanner.style.display = "none";
            groupBanner.innerHTML = "";
        }
        const bulkBar = document.getElementById("smart-inbox-bulk-actions");
        if (bulkBar) {
            bulkBar.style.display = "none";
            bulkBar.innerHTML = "";
        }
        smartInboxList.innerHTML = `<div style="color:var(--text-muted); font-size:13px; text-align:center; padding:20px; background: rgba(255,255,255,0.01); border: 1px dashed var(--border-light); border-radius: 8px;">Keine verarbeitbaren Film- oder Serienprojekte in der Inbox gefunden.</div>`;
    }
}

if (typeof globalThis !== 'undefined') {
    globalThis.INBOX_VIDEO_EXT_RE = INBOX_VIDEO_EXT_RE;
    globalThis.extractStrictSeasonEpisode = extractStrictSeasonEpisode;
    globalThis.inboxFilesEntryForItem = inboxFilesEntryForItem;
    globalThis.detectInboxGroups = detectInboxGroups;
    globalThis.buildGroupedInboxSuggestions = buildGroupedInboxSuggestions;
    globalThis.startSeriesGroupWorkflow = startSeriesGroupWorkflow;
    globalThis.selectedInboxProjects = selectedInboxProjects;
    globalThis.isInboxProjectEligibleForSelection = isInboxProjectEligibleForSelection;
    globalThis.appliedInboxGroups = appliedInboxGroups;
    globalThis.expandedInboxGroups = expandedInboxGroups;
    globalThis.updateBulkActionsBarUI = updateBulkActionsBarUI;
    globalThis.executeSeriesWorkflow = executeSeriesWorkflow;
    globalThis.openPreviewModal = openPreviewModal;
    globalThis.renderMatchingMatrix = renderMatchingMatrix;
    globalThis.setSelectedShow = (val) => { selectedShow = val; };
    globalThis.getSelectedShow = () => selectedShow;
    globalThis.setEpisodesData = (val) => { episodesData = val; };
    globalThis.detectManualGroupSeriesName = detectManualGroupSeriesName;
    globalThis.activeSeriesGroupName = activeSeriesGroupName;
    globalThis.setCurrentPreviewPayload = (val) => { currentPreviewPayload = val; };
    globalThis.getCurrentPreviewPayload = () => currentPreviewPayload;
    globalThis.renderQueue = renderQueue;
    globalThis.currentQueueJobs = currentQueueJobs;
    globalThis.setCurrentQueueJobs = (val) => { currentQueueJobs = val; };
    globalThis.getCurrentQueueJobs = () => currentQueueJobs;
    globalThis.activeProjectJobStates = activeProjectJobStates;
    globalThis.getActiveProjectJobStates = () => activeProjectJobStates;
    globalThis.renderProjectList = renderProjectList;
    globalThis.updateProjectProcessingStatus = updateProjectProcessingStatus;
    globalThis.updateHomepageData = updateHomepageData;
    globalThis.loadDashboard = loadDashboard;
    globalThis.loadHomeLibrarySummary = loadHomeLibrarySummary;
    globalThis.refreshCleanupSuggestion = refreshCleanupSuggestion;
    globalThis.renderCleanupSuggestionBanner = renderCleanupSuggestionBanner;
    globalThis.openPathsCleanModal = openPathsCleanModal;
    globalThis.formatLibraryFreshness = formatLibraryFreshness;
    globalThis.loadStatus = loadStatus;
    globalThis.refreshSmartInbox = refreshSmartInbox;
    globalThis.renderSmartInboxList = renderSmartInboxList;
    globalThis.renderSmartInboxError = renderSmartInboxError;
    globalThis.formatInboxFreshness = formatInboxFreshness;
    globalThis.updateSmartInboxFreshnessUI = updateSmartInboxFreshnessUI;
    globalThis.getInboxFilterState = getInboxFilterState;
    globalThis.setInboxFilterState = setInboxFilterState;
    globalThis.filterInboxSuggestions = filterInboxSuggestions;
    globalThis.resetSmartInboxFilters = resetSmartInboxFilters;
    globalThis.selectedInboxMovieProjects = selectedInboxMovieProjects;
    globalThis.getInboxItemVideoRelpaths = getInboxItemVideoRelpaths;
    globalThis.expandedInboxSplitProjects = expandedInboxSplitProjects;
    globalThis.splittingInboxProjects = splittingInboxProjects;
    globalThis.splitInboxProjectAll = splitInboxProjectAll;
    globalThis.splitInboxProjectSingle = splitInboxProjectSingle;
    globalThis.applySmartConversionDefault = applySmartConversionDefault;
    globalThis.resolveSeriesConvertDefault = resolveSeriesConvertDefault;
    globalThis.resolveMovieConvertDefault = resolveMovieConvertDefault;
    globalThis.handleSmartInboxClick = handleSmartInboxClick;
    globalThis.selectShow = selectShow;
}

function handleSmartInboxClick(projectName, mediaType, suggestionTitle) {
    activeSeriesGroupFiles = null;
    activeSeriesGroupName = "";
    if (typeof globalThis !== 'undefined') {
        globalThis.activeSeriesGroupFiles = null;
        globalThis.activeSeriesGroupName = "";
    }
    selectProject(projectName);

    const rawInboxItems = Array.isArray(currentSmartInboxRawSuggestions) ? currentSmartInboxRawSuggestions : [];
    const matchedInboxItem = rawInboxItems.find((it) => it && !it.is_group && it.project === projectName);
    if (matchedInboxItem && matchedInboxItem.codec_checked !== false && typeof matchedInboxItem.has_inefficient_codec === "boolean") {
        applySmartConversionDefault(matchedInboxItem.has_inefficient_codec, { codecKnown: true });
    }

    setTimeout(() => {
        currentProjectSuggestedQuery = suggestionTitle;
        currentProjectIsDoku = (mediaType === 'doku');

        if (mediaType === 'movie' || mediaType === 'doku') {
            const card = document.getElementById("mode-movie");
            if (card) card.click();
        } else {
            const card = document.getElementById("mode-series");
            if (card) {
                card.click();

                setTimeout(() => {
                    const animeCheck = document.getElementById("series-is-anime");
                    if (animeCheck) {
                        animeCheck.checked = (mediaType === 'anime');
                        animeCheck.dispatchEvent(new Event('change'));
                    }
                }, 50);
            }
        }
    }, 100);
}

async function populateLocalProfilesDropdown() {
    const select = document.getElementById("series-local-profile-select");
    if (!select) return;

    try {
        const res = await fetch("/api/profiles");
        const data = await res.json();

        allLocalProfiles = [];
        if (data.profiles && data.profiles.length > 0) {
            // Sort by show name
            data.profiles.sort((a, b) => {
                const nameA = a.data.show_name || a.filename;
                const nameB = b.data.show_name || b.filename;
                return nameA.localeCompare(nameB);
            });

            data.profiles.forEach(p => {
                const displayName = p.data.show_name || p.filename.replace(".json", "");
                p.data.show_name = displayName;
                p.data.filename = p.filename;
                allLocalProfiles.push(p.data);
            });
        }

        renderLocalProfilesDropdown(allLocalProfiles);
    } catch (e) {
        console.error("Fehler beim Laden lokaler Profile:", e);
    }
}

function renderLocalProfilesDropdown(profiles) {
    const select = document.getElementById("series-local-profile-select");
    if (!select) return;

    let html = "<option value=\"\">-- Lokales Profil wählen --</option>";
    profiles.forEach(p => {
        html += `<option value='${JSON.stringify(p).replace(/'/g, "&#39;")}' data-name="${p.show_name.toLowerCase()}">${p.show_name}</option>`;
    });
    select.innerHTML = html;
}

document.addEventListener("DOMContentLoaded", () => {
    populateLocalProfilesDropdown();

    const select = document.getElementById("series-local-profile-select");
    if (select) {
        select.addEventListener("change", (e) => {
            if (!e.target.value) return;
            try {
                const profileData = JSON.parse(e.target.value);
                const showObj = {
                    id: profileData.show_id,
                    provider: profileData.provider || "tmdb",
                    name: profileData.show_name || "",
                    year: "",
                    plot: profileData.plot || "",
                    poster: profileData.poster || ""
                };

                const resultsContainer = document.getElementById("series-search-results");
                if (resultsContainer) resultsContainer.innerHTML = "";

                selectShow(showObj);
            } catch(err) {
                console.error("Fehler beim Profil-Auswählen", err);
            }
        });
    }

    // Fuzzy-Suche für Profile
    const searchInput = document.getElementById("series-local-profile-search");
    if (searchInput) {
        searchInput.addEventListener("input", (e) => {
            const query = e.target.value.toLowerCase().trim();
            if (!query) {
                renderLocalProfilesDropdown(allLocalProfiles);
                return;
            }

            // Fuzzy match helper: true if all query characters appear in string in relative order
            const fuzzyMatch = (str, q) => {
                str = str.toLowerCase();
                if (str.includes(q)) return true;
                let qIdx = 0;
                for (let i = 0; i < str.length; i++) {
                    if (str[i] === q[qIdx]) {
                        qIdx++;
                    }
                    if (qIdx === q.length) return true;
                }
                return false;
            };

            const filtered = allLocalProfiles.filter(p => {
                const displayName = p.show_name || "";
                return fuzzyMatch(displayName, query);
            });

            renderLocalProfilesDropdown(filtered);
        });
    }
});



// ==========================================================================
// Feature 3: NAS Bibliotheks-Check (Health Dashboard)
// ==========================================================================
let healthPollTimer = null;
window.healthGroupMode = "type";

const HEALTH_TYPE_LABELS = {
    missing_age_rating: "Fehlende Altersfreigabe",
    invalid_age_rating: "Ungültige Altersfreigabe",
    nested_duplicate: "Doppelte Ordnerstruktur",
    genre_container: "Sammelordner",
    bad_folder_name: "Ungültiger Ordnername",
    name_mismatch: "Namensabweichung (Ordner vs. Datei)",
    missing_nfo: "Fehlende Metadaten",
    unreadable_nfo: "NFO unlesbar",
    incomplete_nfo: "Metadaten unvollständig",
    episode_gap: "Episodenlücke in Staffel",
    empty_folder: "Leerer Ordner",
    no_video: "Keine Videodatei im Ordner",
    codec_inconsistency: "Uneinheitliche Codecs in Staffel",
    small_file: "Verdächtig kleine Videodatei",
    missing_season_poster: "Fehlendes Staffelposter",
    missing_poster: "Fehlendes Poster / Primärbild",
    missing_backdrop: "Fehlendes Hintergrundbild / Backdrop",
    missing_logo: "Fehlendes Logo / Clearlogo",
    missing_banner: "Fehlendes Banner",
    inconsistent_naming: "Uneinheitliche Benennung in Serie"
};

const HEALTH_RECOMMENDED_ACTIONS = {
    missing_age_rating: "Altersfreigabe (FSK-Stufe) über die NFO-Datei zuweisen.",
    invalid_age_rating: "Altersfreigabe (FSK-Stufe) über die NFO-Datei korrigieren.",
    nested_duplicate: "Doppelte Ordnerverschachtelung auflösen.",
    genre_container: "Sammelordner auflösen (Inhalte eine Ebene nach oben verschieben).",
    bad_folder_name: "Ordnername an das Standardformat (Name (Jahr)) angleichen.",
    name_mismatch: "Ordnername und Dateiname aneinander angleichen.",
    missing_nfo: "NFO Agent starten, um Metadaten automatisch zu generieren.",
    incomplete_nfo: "NFO Agent starten, um Metadaten über die Review-UI neu zu generieren.",
    episode_gap: "Fehlende Episoden überprüfen oder NFO/Video-Mapping korrigieren.",
    empty_folder: "Leeren Ordner löschen (über 'Ordner bereinigen').",
    no_video: "Videodatei hinzufügen oder Ordner bereinigen.",
    codec_inconsistency: "Videos in einheitliche Formate (H.265) transkodieren.",
    small_file: "Dateigröße prüfen (Gefahr eines unvollständigen Downloads).",
    missing_season_poster: "Staffelposter hinzufügen.",
    missing_poster: "Filmplakat / Primärbild hinzufügen.",
    missing_backdrop: "Hintergrundbild / Backdrop hinzufügen.",
    missing_logo: "Logo / Clearlogo hinzufügen.",
    missing_banner: "Banner hinzufügen.",
    inconsistent_naming: "Seriendateien einheitlich benennen (Renaming-Tool nutzen)."
};

const HEALTH_MEDIA_NFO_TYPES = new Set(["missing_nfo", "incomplete_nfo", "unreadable_nfo"]);
const HEALTH_MEDIA_ARTWORK_TYPES = new Set(["missing_season_poster", "missing_poster", "missing_backdrop", "missing_logo", "missing_banner"]);
const HEALTH_MEDIA_FSK_TYPES = new Set(["missing_age_rating", "invalid_age_rating"]);
const HEALTH_MEDIA_METADATA_TYPES = new Set([...HEALTH_MEDIA_NFO_TYPES, ...HEALTH_MEDIA_FSK_TYPES]);

function getIssuesForKeys(issueKeys, issuesByKey) {
    return [...new Set(issueKeys || [])].map((key) => issuesByKey[key]).filter(Boolean);
}

function renderMediaSummaryChip(label, tone = "neutral") {
    return `<span class="health-media-chip health-media-chip-${tone}">${escapeHTML(label)}</span>`;
}

function countHealthMediaIssues(issues, typeSet) {
    return issues.filter((issue) => typeSet.has(issue.type)).length;
}

function formatFskSummaryValue(value) {
    return String(value || "").trim().replace(/^FSK\s*/i, "");
}

function getSeriesFskSummary(series, totalEpisodes, affectedEpisodes, showFskActionable) {
    const episodeLabel = affectedEpisodes === 1 ? "Folge" : "Folgen";
    if (!series.has_nfo || ["nfo_missing", "unreadable"].includes(series.fsk_status)) {
        const episodeSuffix = affectedEpisodes > 0 ? ` + ${affectedEpisodes} ${episodeLabel}` : "";
        return { label: `FSK: Serien-NFO${episodeSuffix} prüfen`, tone: "danger" };
    }
    if (showFskActionable && affectedEpisodes > 0) {
        return { label: `FSK: Serie + ${affectedEpisodes} ${episodeLabel} prüfen`, tone: "warning" };
    }
    if (showFskActionable) {
        return { label: "FSK: Serie prüfen", tone: "warning" };
    }
    if (affectedEpisodes > 0) {
        const totalLabel = totalEpisodes > 0 ? ` von ${totalEpisodes}` : "";
        return { label: `FSK: ${affectedEpisodes}${totalLabel} ${episodeLabel} prüfen`, tone: "warning" };
    }

    const currentFsk = formatFskSummaryValue(series.current_fsk);
    return { label: currentFsk ? `FSK: ${currentFsk}` : "FSK: korrekt", tone: "success" };
}

function getMovieFskSummary(movie, hasNfoIssue) {
    if (hasNfoIssue || ["nfo_missing", "unreadable"].includes(movie.fsk_status)) {
        return { label: "FSK: nicht prüfbar", tone: "danger" };
    }
    if (movie.fsk_status === "missing_fsk") {
        return { label: "FSK: fehlt", tone: "warning" };
    }
    if (movie.fsk_status === "invalid_fsk") {
        const currentFsk = formatFskSummaryValue(movie.current_fsk);
        return { label: currentFsk ? `FSK: ${currentFsk} ungültig` : "FSK: ungültig", tone: "warning" };
    }

    const currentFsk = formatFskSummaryValue(movie.current_fsk);
    return { label: currentFsk ? `FSK: ${currentFsk}` : "FSK: korrekt", tone: "success" };
}

function getHealthIssueGroup(issue) {
    if (issue && issue.group) return issue.group;
    if (issue && HEALTH_MEDIA_METADATA_TYPES.has(issue.type)) return "metadata";
    if (issue && HEALTH_MEDIA_ARTWORK_TYPES.has(issue.type)) return "artwork";
    if (issue && ["small_file", "no_video", "empty_folder", "codec_inconsistency"].includes(issue.type)) return "files";
    if (issue && ["episode_gap", "nested_duplicate", "genre_container", "bad_folder_name", "name_mismatch", "inconsistent_naming"].includes(issue.type)) return "structure";
    return "other";
}

function hasMetadataProblem(issues, fskStatus = "") {
    return issues.some((issue) => getHealthIssueGroup(issue) === "metadata")
        || ["nfo_missing", "unreadable", "missing_fsk", "invalid_fsk"].includes(fskStatus);
}

function getMetadataProblemLabels(issues, fskStatus = "") {
    const labels = issues
        .filter((issue) => getHealthIssueGroup(issue) === "metadata")
        .map((issue) => issue.label || HEALTH_TYPE_LABELS[issue.type] || issue.type);
    const hasFskIssue = issues.some((issue) => HEALTH_MEDIA_FSK_TYPES.has(issue.type));
    if (!hasFskIssue && fskStatus === "missing_fsk") labels.push("FSK fehlt");
    if (!hasFskIssue && fskStatus === "invalid_fsk") labels.push("FSK ungültig");
    if (fskStatus === "nfo_missing" && !labels.length) labels.push("Fehlende Metadaten");
    if (fskStatus === "unreadable" && !labels.length) labels.push("Metadaten nicht lesbar");
    return [...new Set(labels)];
}

function renderHealthMetadataButton(path, editMode, episodeFile = "", label = "Metadaten bearbeiten") {
    const episodeData = episodeFile ? ` data-episode-file="${escapeHTML(episodeFile)}"` : "";
    return `<button class="btn btn-accent btn-sm health-nfo-agent" data-path="${escapeHTML(path)}" data-edit-mode="${escapeHTML(editMode)}"${episodeData}>${escapeHTML(label)}</button>`;
}

function renderHealthIgnoreButton(scopeKind, scopePath) {
    return `<button class="btn btn-secondary btn-sm health-ignore-scope" data-scope-kind="${escapeHTML(scopeKind)}" data-scope-path="${escapeHTML(scopePath)}">Hinweise ignorieren</button>`;
}

function renderHealthIssueRows(issues) {
    return issues.map((issue) => {
        const label = issue.label || HEALTH_TYPE_LABELS[issue.type] || issue.type;
        const missingFields = Array.isArray(issue.missing_fields) && issue.missing_fields.length
            ? `Fehlende Felder: ${issue.missing_fields.join(", ")}`
            : "";
        return `<div class="health-media-detail-row health-media-finding-row">
                    <span>${escapeHTML(label)}</span>
                    <span class="text-muted">${escapeHTML(missingFields || issue.message || "")}</span>
                </div>`;
    }).join("");
}

// Active tab of the media view; persists across status re-renders.
let healthMediaActiveTab = "series";

function renderHealthMediaView(data, openTypes) {
    const seriesList = data.media_structure ? data.media_structure.series || [] : [];
    const moviesList = data.media_structure ? data.media_structure.movies || [] : [];
    const issuesByKey = {};
    (data.issues || []).forEach((issue) => { issuesByKey[issue.key] = issue; });
    const issuesFor = (item) => getIssuesForKeys(item && item.issue_keys ? item.issue_keys : [], issuesByKey);
    const issueCountForGroup = (issues, group) => issues.filter((issue) => getHealthIssueGroup(issue) === group).length;
    let html = "";
    let renderedSeriesCount = 0;

    seriesList.forEach((series) => {
        const showIssues = issuesFor(series);
        const seasons = series.seasons || [];
        const allEpisodes = seasons.flatMap((season) => season.episodes || []);
        const episodeEntries = allEpisodes.map((episode) => ({ episode, issues: issuesFor(episode) }));
        const affectedEpisodes = episodeEntries.filter(({ episode, issues }) => issues.length || hasMetadataProblem(issues, episode.fsk_status));
        const metadataEpisodes = episodeEntries.filter(({ episode, issues }) => hasMetadataProblem(issues, episode.fsk_status));
        const allSeriesIssues = [...showIssues];
        seasons.forEach((season) => {
            allSeriesIssues.push(...issuesFor(season));
            (season.episodes || []).forEach((episode) => allSeriesIssues.push(...issuesFor(episode)));
        });
        const uniqueSeriesIssues = [...new Map(allSeriesIssues.map((issue) => [issue.key, issue])).values()];
        const showMetadataProblem = hasMetadataProblem(showIssues, series.fsk_status);
        if (!showMetadataProblem && affectedEpisodes.length === 0 && uniqueSeriesIssues.length === 0) return;

        renderedSeriesCount++;
        const summaryChips = [];
        if (showMetadataProblem) summaryChips.push(renderMediaSummaryChip("Serien-Metadaten: prüfen", "danger"));
        if (metadataEpisodes.length > 0) {
            summaryChips.push(renderMediaSummaryChip(
                `Metadaten: ${metadataEpisodes.length} von ${allEpisodes.length} ${metadataEpisodes.length === 1 ? "Folge" : "Folgen"} unvollständig`,
                "warning"
            ));
        }
        const artworkCount = issueCountForGroup(uniqueSeriesIssues, "artwork");
        const fileCount = issueCountForGroup(uniqueSeriesIssues, "files");
        const structureCount = issueCountForGroup(uniqueSeriesIssues, "structure");
        if (artworkCount) summaryChips.push(renderMediaSummaryChip(`Artwork: ${artworkCount} fehlen`, "warning"));
        if (fileCount) summaryChips.push(renderMediaSummaryChip(`Dateien: ${fileCount} prüfen`, "warning"));
        if (structureCount) summaryChips.push(renderMediaSummaryChip(`Struktur: ${structureCount} prüfen`, "warning"));

        const isShowOpen = openTypes.includes(`show:${series.path}`);
        html += `<details class="health-media-card" data-show-path="${escapeHTML(series.path)}" ${isShowOpen ? "open" : ""}>
                    <summary class="health-media-summary">
                        <div class="health-media-summary-main"><span>${escapeHTML(series.name)}</span></div>
                        <div class="health-media-summary-chips">${summaryChips.join("")}</div>
                        <span class="health-media-disclosure"><span class="health-media-disclosure-closed">Details anzeigen</span><span class="health-media-disclosure-open">Details schließen</span></span>
                    </summary>
                    <div class="health-media-details">
                        <div class="health-media-scope-action">
                            <span><strong>Gesamte Serie</strong><small>Serien-NFO, Staffeln und Folgen gemeinsam prüfen</small></span>
                            <div class="health-media-row-actions">
                                ${renderHealthIgnoreButton("series", series.path)}
                                ${renderHealthMetadataButton(series.path, "full", "", "Ganze Serie bearbeiten")}
                            </div>
                        </div>`;

        if (showMetadataProblem) {
            const showLabels = getMetadataProblemLabels(showIssues, series.fsk_status);
            const agentPath = showIssues.find((issue) => issue.agent_path)?.agent_path || series.path;
            html += `<div class="health-media-detail-row health-media-primary-row">
                        <span class="health-media-file">📄 tvshow.nfo</span>
                        <div class="health-media-row-actions">
                            <span class="text-danger">${escapeHTML(showLabels.join(" · ") || "Metadaten unvollständig")}</span>
                            ${renderHealthMetadataButton(agentPath, "series")}
                        </div>
                     </div>`;
        }
        html += renderHealthIssueRows(showIssues.filter((issue) => getHealthIssueGroup(issue) !== "metadata"));

        seasons.forEach((season) => {
            const seasonIssues = issuesFor(season);
            const episodeEntriesInSeason = (season.episodes || []).map((episode) => ({ episode, issues: issuesFor(episode) }));
            const affectedInSeason = episodeEntriesInSeason.filter(({ episode, issues }) => issues.length || hasMetadataProblem(issues, episode.fsk_status));
            const metadataInSeason = episodeEntriesInSeason.filter(({ episode, issues }) => hasMetadataProblem(issues, episode.fsk_status));
            if (!seasonIssues.length && !affectedInSeason.length) return;

            const seasonChips = [];
            if (metadataInSeason.length) {
                seasonChips.push(renderMediaSummaryChip(
                    `Metadaten: ${metadataInSeason.length} von ${episodeEntriesInSeason.length} ${metadataInSeason.length === 1 ? "Folge" : "Folgen"} unvollständig`,
                    "warning"
                ));
            }
            const seasonArtwork = issueCountForGroup(seasonIssues, "artwork");
            const seasonFiles = issueCountForGroup(seasonIssues, "files");
            const seasonStructure = issueCountForGroup(seasonIssues, "structure");
            if (seasonArtwork) seasonChips.push(renderMediaSummaryChip(`Artwork: ${seasonArtwork} fehlt`, "warning"));
            if (seasonFiles) seasonChips.push(renderMediaSummaryChip(`Dateien: ${seasonFiles} prüfen`, "warning"));
            if (seasonStructure) seasonChips.push(renderMediaSummaryChip(`Struktur: ${seasonStructure} prüfen`, "warning"));

            html += `<details class="health-media-season" data-season-path="${escapeHTML(season.path)}">
                        <summary class="health-media-nested-summary">
                            <span class="health-media-nested-title">📁 ${escapeHTML(season.name)}</span>
                            <span class="health-media-summary-chips">${seasonChips.join("")}</span>
                            <span class="health-media-nested-disclosure">Staffel anzeigen</span>
                        </summary>
                        <div class="health-media-nested-body">
                            <div class="health-media-scope-action">
                                <span><strong>${escapeHTML(season.name)}</strong><small>Optionale Staffel-NFO und betroffene Folgen prüfen</small></span>
                                <div class="health-media-row-actions">
                                    ${renderHealthIgnoreButton("season", season.path)}
                                    ${renderHealthMetadataButton(season.path, "season", "", "Staffel bearbeiten")}
                                </div>
                            </div>
                            ${renderHealthIssueRows(seasonIssues)}`;

            if (affectedInSeason.length) {
                html += `<div class="health-media-episode-heading">Folgen</div>`;
            }
            affectedInSeason.forEach(({ episode, issues }) => {
                const metadataProblem = hasMetadataProblem(issues, episode.fsk_status);
                const labels = getMetadataProblemLabels(issues, episode.fsk_status);
                const episodeLabel = labels.length ? labels.join(" · ") : `${issues.length} ${issues.length === 1 ? "Hinweis" : "Hinweise"}`;
                const agentPath = issues.find((issue) => issue.agent_path)?.agent_path || season.path;
                html += `<details class="health-media-episode" data-episode-path="${escapeHTML(episode.path || episode.nfo_path || episode.name)}">
                            <summary class="health-media-nested-summary health-media-episode-summary">
                                <span class="health-media-nested-title">📄 ${escapeHTML(episode.name)}</span>
                                <span class="health-media-chip ${metadataProblem ? "health-media-chip-warning" : ""}">${escapeHTML(episodeLabel)}</span>
                                <span class="health-media-nested-disclosure">Folge anzeigen</span>
                            </summary>
                            <div class="health-media-nested-body">
                                ${renderHealthIssueRows(issues)}
                                <div class="health-media-episode-action">
                                    ${renderHealthIgnoreButton("episode", episode.path || episode.nfo_path || episode.name)}
                                    ${metadataProblem ? renderHealthMetadataButton(agentPath, "episode", episode.name) : ""}
                                </div>
                            </div>
                         </details>`;
            });
            html += `</div></details>`;
        });
        html += `</div></details>`;
    });

    if (!renderedSeriesCount) html += `<p class="text-muted health-media-empty">Keine auffälligen Serien gefunden.</p>`;

    const seriesHtml = html;
    html = "";
    let renderedMoviesCount = 0;
    moviesList.forEach((movie) => {
        const movieIssues = issuesFor(movie);
        const metadataProblem = hasMetadataProblem(movieIssues, movie.fsk_status);
        if (!movieIssues.length && !metadataProblem) return;
        renderedMoviesCount++;
        const chips = [];
        if (metadataProblem) chips.push(renderMediaSummaryChip("Metadaten: prüfen", "danger"));
        const artworkCount = issueCountForGroup(movieIssues, "artwork");
        const fileCount = issueCountForGroup(movieIssues, "files");
        if (artworkCount) chips.push(renderMediaSummaryChip(`Artwork: ${artworkCount} fehlen`, "warning"));
        if (fileCount) chips.push(renderMediaSummaryChip(`Dateien: ${fileCount} prüfen`, "warning"));
        const isMovieOpen = openTypes.includes(`movie:${movie.path}`);
        html += `<details class="health-media-card" data-movie-path="${escapeHTML(movie.path)}" ${isMovieOpen ? "open" : ""}>
                    <summary class="health-media-summary">
                        <div class="health-media-summary-main"><span>${escapeHTML(movie.name)}</span></div>
                        <div class="health-media-summary-chips">${chips.join("")}</div>
                        <span class="health-media-disclosure"><span class="health-media-disclosure-closed">Details anzeigen</span><span class="health-media-disclosure-open">Details schließen</span></span>
                    </summary>
                    <div class="health-media-details">
                        <div class="health-media-episode-action">${renderHealthIgnoreButton("movie", movie.path)}</div>`;
        if (metadataProblem) {
            const labels = getMetadataProblemLabels(movieIssues, movie.fsk_status);
            const agentPath = movieIssues.find((issue) => issue.agent_path)?.agent_path || movie.path;
            html += `<div class="health-media-detail-row health-media-primary-row">
                        <span class="health-media-file">📄 ${escapeHTML(osBasename(movie.nfo_path || "movie.nfo"))}</span>
                        <div class="health-media-row-actions">
                            <span class="text-danger">${escapeHTML(labels.join(" · ") || "Metadaten unvollständig")}</span>
                            ${renderHealthMetadataButton(agentPath, "full")}
                        </div>
                     </div>`;
        }
        html += renderHealthIssueRows(movieIssues.filter((issue) => getHealthIssueGroup(issue) !== "metadata"));
        html += `</div></details>`;
    });
    if (!renderedMoviesCount) html += `<p class="text-muted health-media-empty">Keine auffälligen Filme gefunden.</p>`;
    const moviesHtml = html;

    const activeTab = healthMediaActiveTab === "movies" ? "movies" : "series";
    return `<div class="health-media-tabs" role="tablist">
                <button type="button" role="tab" class="health-media-tab ${activeTab === "series" ? "active" : ""}" data-media-tab="series" aria-selected="${activeTab === "series"}">Serien (${renderedSeriesCount})</button>
                <button type="button" role="tab" class="health-media-tab ${activeTab === "movies" ? "active" : ""}" data-media-tab="movies" aria-selected="${activeTab === "movies"}">Filme (${renderedMoviesCount})</button>
            </div>
            <div class="health-media-tab-panel ${activeTab === "series" ? "" : "hidden"}" data-media-panel="series">${seriesHtml}</div>
            <div class="health-media-tab-panel ${activeTab === "movies" ? "" : "hidden"}" data-media-panel="movies">${moviesHtml}</div>`;
}

function switchHealthMediaTab(tabName) {
    healthMediaActiveTab = tabName === "movies" ? "movies" : "series";
    document.querySelectorAll(".health-media-tab").forEach((button) => {
        const isActive = button.getAttribute("data-media-tab") === healthMediaActiveTab;
        button.classList.toggle("active", isActive);
        button.setAttribute("aria-selected", String(isActive));
    });
    document.querySelectorAll(".health-media-tab-panel").forEach((panel) => {
        panel.classList.toggle("hidden", panel.getAttribute("data-media-panel") !== healthMediaActiveTab);
    });
}

window.switchLibraryTab = function(tabId) {
    document.querySelectorAll(".library-tab-content").forEach(el => el.classList.add("hidden"));
    const tabEl = document.getElementById("library-tab-" + tabId);
    if (tabEl) tabEl.classList.remove("hidden");

    document.querySelectorAll("#view-library .btn-tab").forEach(btn => {
        btn.classList.remove("active");
        btn.style.borderBottomColor = "transparent";
        btn.style.color = "var(--text-muted)";
    });
    const activeBtn = document.getElementById("tab-btn-" + tabId);
    if (activeBtn) {
        activeBtn.classList.add("active");
        activeBtn.style.borderBottomColor = "var(--accent)";
        activeBtn.style.color = "var(--text-main)";
    }

    const subtabsContainer = document.getElementById("library-cleanup-subtabs");
    if (subtabsContainer) {
        if (tabId === "cleanup") {
            subtabsContainer.classList.remove("hidden");
        } else {
            subtabsContainer.classList.add("hidden");
        }
    }
};

window.switchLibrarySubTab = function(subTabId) {
    document.querySelectorAll(".library-subtab-content-panel").forEach(el => el.classList.add("hidden"));
    const subTabEl = document.getElementById("library-subtab-" + subTabId);
    if (subTabEl) subTabEl.classList.remove("hidden");

    document.querySelectorAll("#view-library .btn-subtab").forEach(btn => {
        btn.classList.remove("active");
        btn.style.background = "none";
        btn.style.color = "var(--text-muted)";
    });
    const activeBtn = document.getElementById("subtab-btn-" + subTabId);
    if (activeBtn) {
        activeBtn.classList.add("active");
        activeBtn.style.background = "var(--accent)";
        activeBtn.style.color = "white";
    }
};

function initHealthDashboard() {
    const btn = document.getElementById("btn-health-scan");
    if (btn) {
        btn.addEventListener("click", () => {
            // Starte echten Bibliothekscheck und Duplikate-Check parallel
            startHealthScan();
            startDuplicateScan();
        });
    }
    const cancelBtn = document.getElementById("btn-health-cancel");
    if (cancelBtn) {
        cancelBtn.addEventListener("click", cancelHealthScan);
    }

    const btnType = document.getElementById("btn-health-group-type");
    const btnMedia = document.getElementById("btn-health-group-media");
    if (btnType && btnMedia) {
        btnType.addEventListener("click", () => {
            if (window.healthGroupMode !== "type") {
                window.healthGroupMode = "type";
                btnType.classList.add("active");
                btnMedia.classList.remove("active");
                pollHealthStatus(false);
            }
        });
        btnMedia.addEventListener("click", () => {
            if (window.healthGroupMode !== "media") {
                window.healthGroupMode = "media";
                btnMedia.classList.add("active");
                btnType.classList.remove("active");
                pollHealthStatus(false);
            }
        });
    }

    // Top-Level Tabs Klick-Handler
    document.getElementById("tab-btn-overview")?.addEventListener("click", () => window.switchLibraryTab("overview"));
    document.getElementById("tab-btn-cleanup")?.addEventListener("click", () => window.switchLibraryTab("cleanup"));
    document.getElementById("tab-btn-tools")?.addEventListener("click", () => window.switchLibraryTab("tools"));

    // Sub-Tabs Klick-Handler
    document.getElementById("subtab-btn-structure")?.addEventListener("click", () => window.switchLibrarySubTab("structure"));
    document.getElementById("subtab-btn-media")?.addEventListener("click", () => window.switchLibrarySubTab("media"));
    document.getElementById("subtab-btn-duplicates")?.addEventListener("click", () => window.switchLibrarySubTab("duplicates"));

    // Manuelle Werkzeuge Ordner-Picker
    document.getElementById("btn-lib-tools-browse")?.addEventListener("click", async () => {
        const input = document.getElementById("lib-tools-manual-path");
        const startPath = input ? input.value.trim() : "";
        const openLocalEnabled = isOpenLocalFolderEnabled();
        if (openLocalEnabled) {
            try {
                const qs = startPath ? "?default_path=" + encodeURIComponent(startPath) : "";
                const response = await fetch("/api/browse-folder" + qs);
                const data = await response.json();
                if (data.status === "ok" && data.path && input) {
                    input.value = data.path;
                }
            } catch (e) {
                console.error("Fehler beim Browsen in Bibliotheks-Werkzeugen:", e);
            }
        } else {
            const nasRoot = getPrimaryNasRoot(currentSettings, false);
            const preferredRootPath = nasRoot || normalizePickerPath(currentSettings?.outbox_dir) || normalizePickerPath(currentSettings?.inbox_dir);
            window.openFolderPicker(startPath, "", null, "Ordner für Werkzeuge auswählen", (selectedPath) => {
                if (input) input.value = selectedPath;
            }, { multiRoot: true, preferredRootPath });
        }
    });

    // Lade Kategorien dynamisch
    loadHealthCategories();
    // Vorhandenes (gecachtes) Ergebnis laden
    pollHealthStatus(false);
}

async function loadHealthCategories() {
    const container = document.getElementById("health-categories-container");
    if (!container) return;
    try {
        const res = await fetch("/api/settings");
        if (!res.ok) {
            container.innerHTML = `<span style="font-size:0.85em; color:#ef4444; font-style:italic;">Fehler beim Laden der Kategorien.</span>`;
            return;
        }
        const settings = await res.json();
        const categories = (settings.sync_categories || []).filter(cat => cat.nas_sub && cat.nas_sub.trim() !== "");
        const btn = document.getElementById("btn-health-scan");

        if (categories.length === 0) {
            container.innerHTML = `
                <div style="grid-column: 1 / -1; display:flex; flex-direction:column; align-items:center; gap:8px; padding:20px; background:rgba(255,255,255,0.02); border:1px dashed var(--border-light); border-radius:6px; text-align:center; width:100%;">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-open" style="color:var(--text-muted);"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/></svg>
                    <span style="font-size:0.9rem; color:var(--text-muted); font-weight:500;">Keine Sync-Kategorien konfiguriert</span>
                    <span style="font-size:0.8rem; color:var(--text-muted); max-width:320px;">Du hast noch keine Kategorien mit einem NAS-Pfad hinterlegt. Richte sie unter <a href="#" onclick="window.openSettingsSection?.('settings-sync-categories-section'); return false;" style="color:var(--color-primary); text-decoration:underline;">Einstellungen > Ordner &amp; Bibliothek</a> ein.</span>
                </div>
            `.trim();
            if (btn) {
                btn.disabled = true;
                btn.title = "Bitte konfiguriere zuerst mindestens eine Sync-Kategorie mit NAS-Pfad.";
            }
            return;
        }

        if (btn && btn.disabled && btn.title === "Bitte konfiguriere zuerst mindestens eine Sync-Kategorie mit NAS-Pfad." && !btn.innerHTML.includes("Scan läuft")) {
            btn.disabled = false;
            btn.title = "";
        }

        container.innerHTML = categories.map(cat => {
            const id = cat.id || "";
            const name = cat.name || "Unbenannt";
            return `
                <label class="checkbox-container" style="font-size:0.85em; color:var(--text-muted); margin:0;">
                    <input type="checkbox" class="health-category-checkbox" value="${escapeHTML(id)}" checked>
                    <span class="checkmark"></span> ${escapeHTML(name)}
                </label>
            `.trim();
        }).join("");
    } catch (e) {
        console.error("Kategorien für Health Scan konnten nicht geladen werden:", e);
        container.innerHTML = `<span style="font-size:0.85em; color:#ef4444; font-style:italic;">Fehler beim Laden der Kategorien.</span>`;
    }
}

async function startHealthScan() {
    const btn = document.getElementById("btn-health-scan");
    const deepCheck = document.getElementById("health-option-deep");
    const deep = deepCheck ? deepCheck.checked : false;

    // Ausgewählte Kategorien auslesen
    const checkboxes = document.querySelectorAll(".health-category-checkbox");
    if (checkboxes.length === 0) {
        setHealthStatusText("Keine Sync-Kategorien konfiguriert. Bitte richte diese unter Einstellungen > Ordner & Bibliothek ein.");
        return;
    }

    const categoryIds = [];
    checkboxes.forEach(cb => {
        if (cb.checked) {
            categoryIds.push(cb.value);
        }
    });

    if (categoryIds.length === 0) {
        setHealthStatusText("Bitte mindestens eine Kategorie auswählen.");
        return;
    }

    const payload = { deep: deep };
    if (checkboxes.length > 0) {
        payload.category_ids = categoryIds;
    }

    if (btn) {
        btn.disabled = true;
        btn.innerHTML = "Vorbereiten...";
    }
    setHealthStatusText("Scan wird vorbereitet. NAS wird geprüft, bitte warten...");

    try {
        const res = await fetch("/api/nas/health-scan", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
            setHealthStatusText(data.error || data.message || `Fehler ${res.status}: Scan konnte nicht gestartet werden.`);
            resetHealthScanButton();
            return;
        }
        if (data.started === false) {
            // Läuft bereits -> einfach weiterpollen
            setHealthStatusText(data.message || "Ein Scan läuft bereits.");
        }
        pollHealthStatus(true);
    } catch (e) {
        console.error("Health-Scan konnte nicht gestartet werden:", e);
        setHealthStatusText("Fehler: Scan konnte nicht gestartet werden.");
        resetHealthScanButton();
    }
}

function resetHealthScanButton() {
    const btn = document.getElementById("btn-health-scan");
    if (btn) {
        const checkboxes = document.querySelectorAll(".health-category-checkbox");
        if (checkboxes.length === 0) {
            btn.disabled = true;
            btn.title = "Bitte konfiguriere zuerst mindestens eine Sync-Kategorie mit NAS-Pfad.";
        } else {
            btn.disabled = false;
            btn.title = "";
        }
        btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search" style="display:inline-block; vertical-align:middle; margin-right: 8px;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> Bibliothek prüfen`;
    }
}

async function cancelHealthScan() {
    const cancelBtn = document.getElementById("btn-health-cancel");
    if (cancelBtn) {
        cancelBtn.disabled = true;
        cancelBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square" style="display:inline-block; vertical-align:middle; margin-right: 8px;"><rect width="18" height="18" x="3" y="3" rx="2"/></svg> Abbruch...`;
    }
    try {
        const res = await fetch("/api/nas/health-cancel", { method: "POST" });
        const data = await res.json();
        if (data.stopped) {
            setHealthStatusText("Abbruch angefordert...");
        }
    } catch (e) {
        console.error("Health-Scan konnte nicht abgebrochen werden:", e);
    }
}

function setHealthStatusText(txt) {
    const el = document.getElementById("health-scan-status");
    if (el) el.textContent = txt;
}

async function pollHealthStatus(keepPolling) {
    try {
        const res = await fetch("/api/nas/health-status");
        if (!res.ok) return;
        const data = await res.json();
        renderHealthStatus(data);

        const running = data.status === "running";
        const btn = document.getElementById("btn-health-scan");
        const cancelBtn = document.getElementById("btn-health-cancel");
        if (btn) {
            if (running) {
                btn.disabled = true;
                btn.innerHTML = "Scan läuft...";
            } else {
                resetHealthScanButton();
            }
        }

        if (cancelBtn) {
            cancelBtn.style.display = running ? "inline-block" : "none";
            if (!running) {
                cancelBtn.disabled = false;
                cancelBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-square" style="display:inline-block; vertical-align:middle; margin-right: 8px;"><rect width="18" height="18" x="3" y="3" rx="2"/></svg> Abbrechen`;
            }
        }

        if (running) {
            // Weiterpollen, solange der Scan läuft
            clearTimeout(healthPollTimer);
            healthPollTimer = setTimeout(() => pollHealthStatus(true), 2000);
        }
    } catch (e) {
        console.error("Health-Status konnte nicht geladen werden:", e);
    }
}

function runContextTool(toolType, path) {
    if (toolType === "tool_nfo_agent") {
        openNfoAgentModal(path);
    } else if (toolType === "tool_batch_convert") {
        openToolRunnerModal("tool_batch_convert", "H.265 Batch-Konvertierung", "Videos im gewählten Verzeichnis in das platzsparende H.265 (HEVC) Format konvertieren.", true, path);
    } else if (toolType === "tool_clean") {
        runToolClean(path);
    }
}

function renderHealthStatus(data) {
    window.currentHealthStatusData = data;
    const statusEl = document.getElementById("health-scan-status");
    const progWrap = document.getElementById("health-progress-wrap");
    const progBar = document.getElementById("health-progress-bar");
    const summaryEl = document.getElementById("health-summary");
    const issuesEl = document.getElementById("health-issues");
    const groupControls = document.getElementById("health-group-controls");
    if (!statusEl || !summaryEl || !issuesEl) return;

    if (data.status === "running") {
        statusEl.textContent = "Scan läuft...";
        if (progWrap) progWrap.style.display = "block";
        if (progBar) progBar.style.width = `${data.progress || 0}%`;
        if (groupControls) groupControls.style.display = "none";

        const structureBadge = document.getElementById("badge-count-structure");
        if (structureBadge) structureBadge.style.display = "none";
        const mediaBadge = document.getElementById("badge-count-media");
        if (mediaBadge) mediaBadge.style.display = "none";

        const overviewLastScan = document.getElementById("overview-last-scan");
        if (overviewLastScan) overviewLastScan.textContent = "Scan läuft...";
        const overviewHealthSummary = document.getElementById("overview-health-summary");
        if (overviewHealthSummary) overviewHealthSummary.textContent = "Scan läuft...";

        summaryEl.innerHTML = "";

        issuesEl.innerHTML = `
            <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.95em;">
                <div class="loading-spinner"></div>
                Health-Scan wird aktualisiert ...
            </div>
        `;
        const structureIssuesEl = document.getElementById("health-issues-structure");
        if (structureIssuesEl) {
            structureIssuesEl.innerHTML = `
                <div style="text-align: center; color: var(--text-muted); padding: 30px; font-size: 0.95em;">
                    <div class="loading-spinner"></div>
                    Health-Scan wird aktualisiert ...
                </div>
            `;
        }
        return;
    }

    let bannerHtml = "";
    if (data.media_server_skipped === true) {
        bannerHtml = `
            <div class="alert alert-warning" style="margin-bottom:12px; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.25); color:#f59e0b; padding:10px; border-radius:var(--radius-sm); font-size:12px; display:flex; align-items:center; gap:8px; width:100%;">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="height:16px; width:16px; flex-shrink:0;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                <span><strong>Medienserver-Prüfung übersprungen</strong> (Poster, Fanart, Banner, ClearLogos und Staffel-Poster). Du kannst den Medienserver unter <a href="#" onclick="window.openSettingsSection?.('settings-media-server'); return false;" style="color:#f59e0b; text-decoration:underline; font-weight:600;">Einstellungen > Dienste &amp; Verbindungen</a> konfigurieren.</span>
            </div>
        `.trim();
    }

    // Synchronisiere Übersicht-Dashboard
    const overviewLastScan = document.getElementById("overview-last-scan");
    if (overviewLastScan) {
        overviewLastScan.textContent = data.finished_at ? new Date(data.finished_at * 1000).toLocaleString("de-DE") : (data.status === "running" ? "Scan läuft..." : "Nie");
    }
    const overviewHealthSummary = document.getElementById("overview-health-summary");
    if (overviewHealthSummary) {
        if (data.issues || data.summary) {
            const count = (data.issues || []).length;
            overviewHealthSummary.textContent = count > 0 ? `${count} Hinweise` : "Keine Auffälligkeiten";
        } else {
            overviewHealthSummary.textContent = "Keine Daten";
        }
    }



    if (data.status === "warning") {
        statusEl.textContent = `Warnung: ${data.message || "Warnung beim Scan"}`;
        if (progWrap) progWrap.style.display = "none";
        if (groupControls) groupControls.style.display = "none";

        const structureBadge = document.getElementById("badge-count-structure");
        if (structureBadge) structureBadge.style.display = "none";
        const mediaBadge = document.getElementById("badge-count-media");
        if (mediaBadge) mediaBadge.style.display = "none";
        const overviewStructureSummary = document.getElementById("overview-structure-summary");
        if (overviewStructureSummary) overviewStructureSummary.textContent = "Keine Daten";
        const overviewHealthSummary = document.getElementById("overview-health-summary");
        if (overviewHealthSummary) overviewHealthSummary.textContent = "Keine Daten";

        const targetStructureIssuesEl = document.getElementById("health-issues-structure");
        if (targetStructureIssuesEl) targetStructureIssuesEl.innerHTML = "";
        const structureContainer = document.getElementById("structure-health-issues-container");
        if (structureContainer) structureContainer.style.display = "none";

        let warningHtml = `<div class="alert alert-warning" style="margin:4px 0; background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.3); color:#f59e0b; padding:10px; border-radius:var(--radius-sm); font-size:12px; display:flex; align-items:center; gap:8px;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="height:16px; width:16px;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            <span>Scan nicht aussagekräftig: keine Bibliotheksordner gefunden.</span>
        </div>`;
        issuesEl.innerHTML = warningHtml;
        summaryEl.innerHTML = "";
        return;
    }

    // Filter nested_duplicate and genre_container issues into the Cleanup-Structure tab
    const allIssues = data.issues || [];
    const structureIssues = allIssues.filter(it => it.type === "nested_duplicate" || it.type === "genre_container");
    const mediaIssues = allIssues.filter(it => it.type !== "nested_duplicate" && it.type !== "genre_container");

    const structureContainer = document.getElementById("structure-health-issues-container");
    const structureIssuesEl = document.getElementById("health-issues-structure");
    if (structureContainer && structureIssuesEl) {
        if (structureIssues.length > 0) {
            structureContainer.style.display = "block";
            let batchHeaderHtml = "";
            if (structureIssues.length > 1) {
                batchHeaderHtml = `<div style="padding: 10px; margin-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.04); display: flex; justify-content: flex-end;">
                    <button class="btn btn-accent btn-sm" id="btn-structure-batch-check" style="display:inline-flex; align-items:center; gap:6px;"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-layers" style="height:14px; width:14px;"><polygon points="12 2 2 7 12 12 22 7 12 2"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>Ordnerstrukturen vorbereiten</button>
                </div>`;
            }
            structureIssuesEl.innerHTML = batchHeaderHtml + structureIssues.map(it => {
                const previewBtn = `<button class="btn btn-secondary btn-sm health-structure-preview" data-path="${escapeHTML(it.path)}" title="Vorschau der Änderungen anzeigen" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search" style="height:12px; width:12px;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>Vorschau</button>`;
                const applyBtn = `<button class="btn btn-primary btn-sm health-structure-apply" data-path="${escapeHTML(it.path)}" title="Ordnerstruktur auflösen" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-wrench" style="height:12px; width:12px;"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>Auflösen</button>`;
                return `<div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:0.9em; padding:8px 0; border-top:1px solid rgba(255,255,255,0.04);">
                            <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0; color: var(--text-main); font-weight: 500;">
                                <span style="min-width:0; overflow-wrap:anywhere; word-break:break-word;">${escapeHTML(it.category)} · ${escapeHTML(it.message)}</span>
                            </div>
                            <span style="display:flex; gap:6px; flex-wrap:wrap; white-space:nowrap; flex-shrink:0;">
                                ${previewBtn}
                                ${applyBtn}
                                <button class="btn btn-secondary btn-sm health-open-folder" data-path="${escapeHTML(it.path)}" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="height:12px; width:12px;"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>Öffnen</button>
                                <button class="btn btn-secondary btn-sm finding-ignore" data-key="${escapeHTML(it.key || "")}" title="Diesen Befund dauerhaft ausblenden" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ban" style="height:12px; width:12px;"><circle cx="12" cy="12" r="10"/><line x1="4.93" x2="19.07" y1="4.93" y2="19.07"/></svg>Ignorieren</button>
                            </span>
                         </div>`;
            }).join("");
        } else {
            structureContainer.style.display = "none";
            structureIssuesEl.innerHTML = "";
        }
    }

    // Assign mediaIssues back to data.issues for subsequent rendering in #health-issues
    data.issues = mediaIssues;

    // Update Sub-Tab Badges & visibility
    const structureBadge = document.getElementById("badge-count-structure");
    if (structureBadge) {
        structureBadge.textContent = structureIssues.length;
        structureBadge.style.display = structureIssues.length > 0 ? "inline" : "none";
    }
    const mediaBadge = document.getElementById("badge-count-media");
    if (mediaBadge) {
        mediaBadge.textContent = mediaIssues.length;
        mediaBadge.style.display = mediaIssues.length > 0 ? "inline" : "none";
    }

    // Update Overview Tab Structure KPI
    const overviewStructureSummary = document.getElementById("overview-structure-summary");
    if (overviewStructureSummary) {
        overviewStructureSummary.textContent = structureIssues.length > 0 ? `${structureIssues.length} Hinweise` : "Keine Auffälligkeiten";
    }

    // 1. Zustand sichern (geöffnete Gruppen und Scrollposition)
    const openTypes = [];
    const hadDetails = issuesEl.querySelector("details") !== null;
    if (hadDetails) {
        issuesEl.querySelectorAll("details").forEach(d => {
            if (d.open) {
                const typ = d.getAttribute("data-type-id");
                if (typ) openTypes.push(typ);
                const showPath = d.getAttribute("data-show-path");
                if (showPath) openTypes.push(`show:${showPath}`);
                const moviePath = d.getAttribute("data-movie-path");
                if (moviePath) openTypes.push(`movie:${moviePath}`);
                const seasonPath = d.getAttribute("data-season-path");
                if (seasonPath) openTypes.push(`season:${seasonPath}`);
                const episodePath = d.getAttribute("data-episode-path");
                if (episodePath) openTypes.push(`episode:${episodePath}`);
            }
        });
    }
    const scrollTop = window.scrollY || document.documentElement.scrollTop;

    // Statuszeile + Fortschritt
    if (data.status === "running") {
        statusEl.textContent = data.message || "Scan läuft...";
        if (progWrap) progWrap.style.display = "block";
        if (progBar) progBar.style.width = `${data.progress || 0}%`;
    } else {
        if (progWrap) progWrap.style.display = "none";
        if (data.status === "error") {
            statusEl.textContent = `Fehler: ${data.message || data.error || "Unbekannt"}`;
        } else if (data.status === "cancelled") {
            const when = data.finished_at ? new Date(data.finished_at * 1000).toLocaleString("de-DE") : "";
            statusEl.textContent = `Abgebrochen: ${data.message || "Vom Benutzer abgebrochen."}` + (when ? ` (${when})` : "");
        } else if (data.status === "done" || (data.issues && data.issues.length >= 0 && data.finished_at)) {
            const when = data.finished_at ? new Date(data.finished_at * 1000).toLocaleString("de-DE") : "";
            statusEl.textContent = data.message + (when ? ` (zuletzt: ${when})` : "");
        } else {
            statusEl.textContent = "Noch kein Scan durchgeführt.";
        }
    }

    // Summary-Badges (Gesamtzahl + 4 Gruppen: Metadaten, Artwork, Dateien, Struktur)
    const hasResult = (allIssues && data.finished_at) || data.status === "done";
    if (hasResult) {
        const groupCounts = { metadata: 0, artwork: 0, files: 0, structure: 0 };
        allIssues.forEach(it => {
            const grp = getHealthIssueGroup(it);
            if (groupCounts[grp] !== undefined) {
                groupCounts[grp]++;
            }
        });
        const totalCount = allIssues.length;
        const groupsDef = [
            { key: "metadata", label: "Metadaten" },
            { key: "artwork", label: "Artwork" },
            { key: "files", label: "Dateien" },
            { key: "structure", label: "Struktur" }
        ];

        const chipsHtml = [
            `<span style="font-size:0.85em; padding:4px 10px; border-radius:12px; background:rgba(255,255,255,0.06); color:var(--text-main); border:1px solid var(--border-light); font-weight:500;">Gesamt: ${totalCount}</span>`,
            ...groupsDef.map(g => `<span style="font-size:0.85em; padding:4px 10px; border-radius:12px; background:rgba(255,255,255,0.035); color:var(--text-muted); border:1px solid var(--border-light);">${g.label}: ${groupCounts[g.key] || 0}</span>`)
        ].join("");

        summaryEl.innerHTML = `<div style="font-size:0.9em; font-weight:600; color:var(--text-muted); margin-bottom: 8px; width: 100%; text-align: center;">Ergebnis des Scans:</div>`
            + `<div style="display:flex; justify-content:center; gap:10px; flex-wrap:wrap; width:100%;">`
            + chipsHtml
            + `</div>`;
    } else {
        summaryEl.innerHTML = "";
    }

    // Gruppierungs-Steuerung ein-/ausblenden
    if (groupControls) {
        groupControls.style.display = hasResult && data.issues && data.issues.length > 0 ? "flex" : "none";
    }

    // Issues gruppiert nach Fehlertyp oder Medien
    if ((data.issues && data.issues.length > 0) || structureIssues.length > 0) {
        let html = "";
        let totalRendered = 0;
        const DOM_LIMIT = 500;
        let limitReached = false;

        if (window.healthGroupMode === "type") {
            // Gruppierung nach Fehlertyp
            const grouped = {};
            data.issues.forEach(it => {
                if (!grouped[it.type]) {
                    grouped[it.type] = [];
                }
                grouped[it.type].push(it);
            });

            const typeKeys = Object.keys(grouped).sort((a, b) => {
                const labelA = HEALTH_TYPE_LABELS[a] || a;
                const labelB = HEALTH_TYPE_LABELS[b] || b;
                return labelA.localeCompare(labelB);
            });

            typeKeys.forEach(typeId => {
                const list = grouped[typeId];
                if (!list.length) return;
                const label = HEALTH_TYPE_LABELS[typeId] || typeId;
                const recommendedAction = HEALTH_RECOMMENDED_ACTIONS[typeId] || "";

                // Visuelle Vorbereitung für Batch-Aktionen
                let batchBtnHtml = "";
                if (typeId === "missing_age_rating" || typeId === "invalid_age_rating") {
                    batchBtnHtml = `
                        <div style="display:inline-flex; align-items:center; gap:6px;">
                            <select class="form-select form-select-xs health-batch-fsk-select" style="padding:2px 4px; font-size:11px; width:auto; height:24px; background:var(--bg-surface-3); border-color:var(--border-light); color:var(--text-main);">
                                <option value="">FSK...</option>
                                <option value="0">FSK 0</option>
                                <option value="6">FSK 6</option>
                                <option value="12">FSK 12</option>
                                <option value="16">FSK 16</option>
                                <option value="18">FSK 18</option>
                            </select>
                            <button class="btn btn-primary btn-xs health-batch-fsk-btn" style="padding:2px 8px; height:24px;" title="Ausgewählte FSK-Werte zuweisen">FSK Batch</button>
                        </div>
                    `;
                } else if (typeId === "nested_duplicate" || typeId === "genre_container") {
                    batchBtnHtml = `
                        <button class="btn btn-primary btn-xs health-batch-btn" data-type-id="${escapeHTML(typeId)}" data-action="flatten" style="padding:2px 8px; height:24px;" title="Alle ausgewählten Ordnerstrukturen auflösen">Auflösen</button>
                    `;
                } else if (typeId === "missing_nfo" || typeId === "incomplete_nfo") {
                    // NFO Agent is offered per finding (health-nfo-agent button on each issue),
                    // since every series needs its own metadata source/ID — no batch action here.
                    batchBtnHtml = "";
                } else if (typeId === "codec_inconsistency") {
                    batchBtnHtml = `
                        <button class="btn btn-accent btn-xs health-batch-tool-btn" data-type-id="${escapeHTML(typeId)}" data-tool="tool_batch_convert" style="padding:2px 8px; height:24px;" title="H.265 Konvertierung für erstes ausgewähltes Verzeichnis öffnen">H.265 Konverter (1.)</button>
                    `;
                } else if (typeId === "empty_folder") {
                    batchBtnHtml = `
                        <button class="btn btn-accent btn-xs health-batch-tool-btn" data-type-id="${escapeHTML(typeId)}" data-tool="tool_clean" style="padding:2px 8px; height:24px;" title="Ordner bereinigen für erstes ausgewähltes Verzeichnis ausführen">Ordner bereinigen (1.)</button>
                    `;
                } else {
                    batchBtnHtml = `
                        <button class="btn btn-secondary btn-xs health-batch-btn-placeholder" disabled style="padding:2px 8px; height:24px; opacity:0.6;">Aktion (Phase 2.5b)</button>
                    `;
                }

                const isOpen = openTypes.includes(typeId);

                html += `<details data-type-id="${typeId}" ${isOpen ? "open" : ""} style="border:1px solid var(--border-light); border-radius:8px; padding:8px 12px; margin-bottom:8px;">
                            <summary style="cursor:pointer; font-weight:500; display:flex; align-items:center; justify-content:space-between; gap:12px; list-style:none;">
                                <div style="display:flex; align-items:center; gap:8px; flex:1;">
                                    <input type="checkbox" class="health-group-select-all" data-type-id="${typeId}" style="margin:0; width:14px; height:14px; cursor:pointer;" onclick="event.stopPropagation();">
                                    <span style="color:var(--text-main);">${escapeHTML(label)} (${list.length})</span>
                                </div>
                                <div style="display:flex; align-items:center; gap:10px;" onclick="event.stopPropagation();">
                                    ${batchBtnHtml}
                                </div>
                            </summary>
                            <div style="margin-top:8px; display:flex; flex-direction:column; gap:6px; border-top:1px solid var(--border-light); padding-top:8px;">`;

                if (recommendedAction) {
                    html += `<div style="font-size:0.8em; color:var(--text-muted); padding:4px 8px; background:rgba(255,255,255,0.02); border-left:3px solid var(--accent); border-radius:0 4px 4px 0; margin-bottom:4px; font-style:italic; display:inline-flex; align-items:center; gap:6px;">
                                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-lightbulb" style="height:12px; width:12px; display:inline-block; vertical-align:middle; color:var(--accent);"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A5.5 5.5 0 0 0 7.5 8c0 1.3.5 2.6 1.5 3.5.8.8 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg><strong>Empfehlung:</strong> ${escapeHTML(recommendedAction)}
                             </div>`;
                }

                for (let i = 0; i < list.length; i++) {
                    if (totalRendered >= DOM_LIMIT) {
                        if (!limitReached) {
                            html += `<div style="padding: 10px; text-align: center; color: var(--text-muted); font-style: italic; display:flex; align-items:center; justify-content:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-circle" style="height:12px; width:12px;"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>Anzeige-Limit erreicht. Es werden nur die ersten ${DOM_LIMIT} Befunde dargestellt.</div>`;
                            limitReached = true;
                        }
                        break;
                    }
                    const it = list[i];
                    totalRendered++;
                    let fixBtns = "";
                    let scopeData = "";
                    if (it.scope_kind) scopeData += ` data-scope-kind="${escapeHTML(it.scope_kind)}"`;
                    if (it.series_path) scopeData += ` data-series-path="${escapeHTML(it.series_path)}"`;
                    if (it.season_path) scopeData += ` data-season-path="${escapeHTML(it.season_path)}"`;

                    let mediaKind = it.media_kind || "unknown";
                    scopeData += ` data-media-kind="${mediaKind}"`;
                    const nfoEditMode = mediaKind === "series" ? "series" : (mediaKind === "episode" ? "episode" : "full");
                    const episodeFileData = it.episode_file ? ` data-episode-file="${escapeHTML(it.episode_file)}"` : "";


                    if (it.type === "nested_duplicate") {
                        fixBtns = `<button class="btn btn-secondary btn-sm health-structure-preview" data-path="${escapeHTML(it.path)}" title="Vorschau anzeigen" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search" style="height:12px; width:12px;"><circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/></svg>Vorschau</button>
                                   <button class="btn btn-primary btn-sm health-structure-apply" data-path="${escapeHTML(it.path)}" title="Unterordner auflösen" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-wrench" style="height:12px; width:12px;"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>Auflösen</button>`;
                    } else if (it.type === "name_mismatch" || it.type === "bad_folder_name") {
                        fixBtns = `<button class="btn btn-secondary btn-sm health-fix-rename" data-path="${escapeHTML(it.path)}" data-type="${escapeHTML(it.type)}" title="Umbenennen" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-edit-3" style="height:12px; width:12px;"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>Umbenennen</button>`;
                    } else if (it.type === "missing_age_rating" || it.type === "invalid_age_rating") {
                        fixBtns = `<button class="btn btn-accent btn-sm health-fix-fsk" data-path="${escapeHTML(it.path)}" ${scopeData} title="Metadaten bearbeiten" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-settings" style="height:12px; width:12px;"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>Metadaten bearbeiten</button>`;
                    } else if (it.type === "missing_poster" || it.type === "missing_backdrop" || it.type === "missing_logo" || it.type === "missing_banner" || it.type === "missing_season_poster") {
                        fixBtns = `<button class="btn btn-secondary btn-sm health-artwork-search" data-path="${escapeHTML(it.path)}" data-type="${escapeHTML(it.type)}" title="Bild online suchen" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-image" style="height:12px; width:12px;"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>Bild suchen</button>`;
                    } else if (it.type === "missing_nfo" || it.type === "incomplete_nfo") {
                        fixBtns = `<button class="btn btn-accent btn-sm health-nfo-agent" data-path="${escapeHTML(it.agent_path || it.path)}" data-edit-mode="${nfoEditMode}"${episodeFileData} title="Metadaten bearbeiten" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-file-text" style="height:12px; width:12px;"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>Metadaten bearbeiten</button>`;
                    }

                    html += `<div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:0.9em; padding:8px 0; border-top:1px solid rgba(255,255,255,0.04);">
                                <div style="display:flex; align-items:center; gap:8px; flex:1; min-width:0; color:var(--text-main); font-weight:500;">
                                    <input type="checkbox" class="health-item-select" data-type-id="${typeId}" data-path="${escapeHTML(it.path)}" ${scopeData} style="margin:0; width:14px; height:14px; cursor:pointer; flex-shrink:0;">
                                    <span style="min-width:0; overflow-wrap:anywhere; word-break:break-word;">${escapeHTML(it.category)} · ${escapeHTML(it.message)}</span>
                                </div>
                                <span style="display:flex; gap:6px; flex-wrap:wrap; white-space:nowrap; flex-shrink:0;">
                                    ${fixBtns}
                                    <button class="btn btn-secondary btn-sm health-open-folder" data-path="${escapeHTML(it.path)}" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="height:12px; width:12px;"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>Öffnen</button>
                                    <button class="btn btn-secondary btn-sm finding-ignore" data-key="${escapeHTML(it.key || "")}" title="Diesen Befund dauerhaft ausblenden" style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ban" style="height:12px; width:12px;"><circle cx="12" cy="12" r="10"/><line x1="4.93" x2="19.07" y1="4.93" y2="19.07"/></svg>Ignorieren</button>
                                </span>
                             </div>`;
                }
                html += `</div></details>`;
            });
        } else if (window.healthGroupMode === "media") {
            html += renderHealthMediaView(data, openTypes);
        }

        html += renderIgnoredFooter(data.ignored_count);
        issuesEl.innerHTML = bannerHtml + html;
        if ((!data.issues || data.issues.length === 0) && structureIssues.length > 0) {
            issuesEl.innerHTML = bannerHtml + `<p class="text-muted" style="margin:4px 0;">Keine Auffälligkeiten für einzelne Medien. Strukturprobleme findest du im Tab Struktur.</p>` + renderIgnoredFooter(data.ignored_count);
        }

        // 2. Zustand wiederherstellen
        if (hadDetails) {
            issuesEl.querySelectorAll("details").forEach(d => {
                if (window.healthGroupMode === "type") {
                    const typ = d.getAttribute("data-type-id");
                    d.open = openTypes.includes(typ);
                } else if (window.healthGroupMode === "media") {
                    const showPath = d.getAttribute("data-show-path");
                    const moviePath = d.getAttribute("data-movie-path");
                    const seasonPath = d.getAttribute("data-season-path");
                    const episodePath = d.getAttribute("data-episode-path");
                    d.open = (showPath && openTypes.includes(`show:${showPath}`))
                        || (moviePath && openTypes.includes(`movie:${moviePath}`))
                        || (seasonPath && openTypes.includes(`season:${seasonPath}`))
                        || (episodePath && openTypes.includes(`episode:${episodePath}`));
                }
            });
        }

        // Checkboxen-Logik & Batch-Steuerung (nur im Fehlertyp-Modus)
        if (window.healthGroupMode === "type") {
            issuesEl.querySelectorAll("details").forEach(detailsEl => {
                const selectAllCb = detailsEl.querySelector(".health-group-select-all");
                const itemCbs = detailsEl.querySelectorAll(".health-item-select");

                if (selectAllCb) {
                    selectAllCb.addEventListener("change", () => {
                        const checked = selectAllCb.checked;
                        itemCbs.forEach(cb => {
                            cb.checked = checked;
                        });
                    });
                }

                itemCbs.forEach(cb => {
                    cb.addEventListener("change", () => {
                        const allChecked = Array.from(itemCbs).every(c => c.checked);
                        const someChecked = Array.from(itemCbs).some(c => c.checked);
                        if (selectAllCb) {
                            selectAllCb.checked = allChecked;
                            selectAllCb.indeterminate = someChecked && !allChecked;
                        }
                    });
                });
            });

            // FSK Batch-Buttons
            issuesEl.querySelectorAll(".health-batch-fsk-btn").forEach(b => {
                b.addEventListener("click", () => {
                    const detailsEl = b.closest("details");
                    const checkedItems = Array.from(detailsEl.querySelectorAll(".health-item-select:checked")).map(cb => ({
                        path: cb.getAttribute("data-path"),
                        scope_kind: "single", // Allgemeine Checkbox-Batches sind strikt single
                        media_kind: cb.getAttribute("data-media-kind") || "unknown",
                        series_path: cb.getAttribute("data-series-path") || "",
                        season_path: cb.getAttribute("data-season-path") || ""
                    }));
                    const fskVal = detailsEl.querySelector(".health-batch-fsk-select")?.value;

                    if (checkedItems.length === 0) {
                        alert("Bitte wähle mindestens einen Befund aus.");
                        return;
                    }
                    if (!fskVal) {
                        alert("Bitte wähle eine FSK-Stufe aus.");
                        return;
                    }

                    const isMixed = new Set(checkedItems.map(i => i.media_kind)).size > 1;
                    const mediaKind = isMixed ? "mixed" : (checkedItems.length > 0 ? checkedItems[0].media_kind : "unknown");
                    openFskBatchModal(checkedItems, fskVal, "single", mediaKind);
                });
            });

            // Andere Batch-Buttons (Phase 2.5b/c)
            issuesEl.querySelectorAll(".health-batch-btn").forEach(b => {
                b.addEventListener("click", () => {
                    const action = b.getAttribute("data-action");
                    const detailsEl = b.closest("details");
                    const checkedPaths = Array.from(detailsEl.querySelectorAll(".health-item-select:checked")).map(cb => cb.getAttribute("data-path"));

                    if (checkedPaths.length === 0) {
                        alert("Bitte wähle mindestens einen Befund aus.");
                        return;
                    }

                    alert(`Batch-Aktion [${action}] für ${checkedPaths.length} ausgewählte(s) Element(e) vorgemerkt.\n\n(Diese Batch-Funktion wird in Phase 2.5b/c implementiert.)`);
                });
            });

            // Kontextuelle Verknüpfung der Medienpflege-Werkzeuge
            issuesEl.querySelectorAll(".health-batch-tool-btn").forEach(b => {
                b.addEventListener("click", () => {
                    const tool = b.getAttribute("data-tool");
                    const detailsEl = b.closest("details");
                    const checkedPaths = Array.from(detailsEl.querySelectorAll(".health-item-select:checked")).map(cb => cb.getAttribute("data-path"));

                    if (checkedPaths.length === 0) {
                        alert("Bitte wähle mindestens einen Befund aus.");
                        return;
                    }

                    if (tool === "tool_nfo_agent") {
                        if (confirm(`NFO Agent für das erste ausgewählte Verzeichnis starten (Review-Modus)?\n\nPfad: ${checkedPaths[0]}`)) {
                            runContextTool("tool_nfo_agent", checkedPaths[0]);
                        }
                    } else if (tool === "tool_batch_convert") {
                        if (confirm(`H.265 Batch-Konvertierung für das erste ausgewählte Verzeichnis öffnen?\n\nPfad: ${checkedPaths[0]}`)) {
                            runContextTool("tool_batch_convert", checkedPaths[0]);
                        }
                    } else if (tool === "tool_clean") {
                        if (confirm(`Ordner bereinigen für das erste ausgewählte Verzeichnis ausführen?\n\nPfad: ${checkedPaths[0]}`)) {
                            runContextTool("tool_clean", checkedPaths[0]);
                        }
                    }
                });
            });
        }



        // ==========================================================================
        // NEU: Doppelte Ordnerstruktur auflösen (Einzel & Batch)
        // ==========================================================================

        function renderTreeHtml(treeList) {
            return treeList.map(line => {
                const isDir = line.endsWith("/");
                const icon = isDir ?
                    `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder" style="height:14px; width:14px; color:var(--accent); display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>` :
                    `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-file" style="height:14px; width:14px; color:var(--text-muted); display:inline-block; vertical-align:middle; margin-right:4px;"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>`;
                const name = isDir ? line.slice(0, -1) : line;
                const parts = name.split("/");
                const indent = (parts.length - 1) * 16;
                const baseName = parts.pop();
                return `<div style="padding-left: ${indent}px; display: flex; align-items: center; gap: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHTML(line)}">${icon}${escapeHTML(baseName)}${isDir ? '/' : ''}</div>`;
            }).join("");
        }

        async function openStructurePreview(path, options = {}) {
            const modal = document.getElementById("modal-structure-preview");
            const pathEl = document.getElementById("structure-preview-path");
            const treeCurrentEl = document.getElementById("structure-preview-tree-current");
            const treeTargetEl = document.getElementById("structure-preview-tree-target");
            const actionsEl = document.getElementById("structure-preview-actions-list");
            const conflictsWrap = document.getElementById("structure-preview-conflicts-wrap");
            const conflictsEl = document.getElementById("structure-preview-conflicts-list");
            const confirmBtn = document.getElementById("btn-structure-preview-confirm");

            if (pathEl) pathEl.textContent = path;
            if (treeCurrentEl) treeCurrentEl.innerHTML = `<div style="padding: 10px; color: var(--text-muted);">Vorschau wird geladen...</div>`;
            if (treeTargetEl) treeTargetEl.innerHTML = `<div style="padding: 10px; color: var(--text-muted);">Vorschau wird geladen...</div>`;
            if (actionsEl) actionsEl.innerHTML = `<li>Lade...</li>`;
            if (conflictsWrap) conflictsWrap.style.display = "none";
            if (confirmBtn) confirmBtn.disabled = true;

            if (modal) {
                modal.dataset.structurePreviewPath = path;
                modal.classList.remove("hidden");
                modal.classList.add("active");
            }

            try {
                const res = await fetch("/api/nas/structure-fix/preview", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ path: path })
                });
                const data = await res.json();
                if (!data.ok) {
                    throw new Error(data.message || "Vorschau konnte nicht geladen werden.");
                }

                if (treeCurrentEl) treeCurrentEl.innerHTML = renderTreeHtml(data.current_tree);
                if (treeTargetEl) treeTargetEl.innerHTML = renderTreeHtml(data.target_tree);

                // Passe Titel und Buttons je nach Typ an
                const modalTitleEl = document.getElementById("structure-preview-modal-title");
                if (modalTitleEl) {
                    modalTitleEl.textContent = data.type_id === "genre_container" ? "Sammelordner auflösen: Vorschau" : "Ordnerstruktur auflösen: Vorschau";
                }
                if (confirmBtn) {
                    confirmBtn.textContent = data.type_id === "genre_container" ? "Sammelordner auflösen" : "Struktur auflösen";
                }

                const actionsHtml = [];
                const moveItems = data.items_to_move || data.files_to_move || [];
                moveItems.forEach(f => {
                    if (data.type_id === "genre_container") {
                        actionsHtml.push(`<li>Verschiebe Filmordner <strong>${escapeHTML(f.rel_src)}</strong> &rarr; <strong>${escapeHTML(f.rel_dst)}</strong></li>`);
                    } else {
                        actionsHtml.push(`<li>Verschiebe Datei/Ordner <strong>${escapeHTML(f.rel_src)}</strong> &rarr; <strong>${escapeHTML(f.rel_dst)}</strong></li>`);
                    }
                });
                data.folders_to_delete.forEach(f => {
                    if (data.type_id === "genre_container") {
                        actionsHtml.push(`<li>Leeren Sammelordner quarantänisieren: <strong>${escapeHTML(f.rel_path)}</strong></li>`);
                    } else {
                        actionsHtml.push(`<li>Leeren Unterordner quarantänisieren: <strong>${escapeHTML(f.rel_path)}</strong></li>`);
                    }
                });
                if (actionsEl) actionsEl.innerHTML = actionsHtml.join("");

                if (data.conflicts && data.conflicts.length > 0) {
                    if (conflictsWrap) conflictsWrap.style.display = "block";
                    if (conflictsEl) conflictsEl.innerHTML = data.conflicts.map(c => `<li>${escapeHTML(c)}</li>`).join("");
                    if (confirmBtn) confirmBtn.disabled = true;
                } else if (window.structureBatchBusy) {
                    if (confirmBtn) {
                        confirmBtn.disabled = true;
                        confirmBtn.textContent = "Prüfung läuft...";
                    }
                } else {
                    if (conflictsWrap) conflictsWrap.style.display = "none";
                    if (confirmBtn) confirmBtn.disabled = false;
                }

                if (options.onLoaded) {
                    options.onLoaded(data);
                }

            } catch (err) {
                if (treeCurrentEl) treeCurrentEl.innerHTML = `<div style="color: #ef4444; padding: 10px;">Fehler: ${escapeHTML(err.message)}</div>`;
                if (treeTargetEl) treeTargetEl.innerHTML = `<div style="color: #ef4444; padding: 10px;">Fehler: ${escapeHTML(err.message)}</div>`;
                if (actionsEl) actionsEl.innerHTML = `<li style="color: #ef4444;">Fehler: ${escapeHTML(err.message)}</li>`;
                if (confirmBtn) confirmBtn.disabled = true;
            }
        }

        async function applyStructureFix(path, confirmBtn) {
            if (confirmBtn) {
                confirmBtn.disabled = true;
                confirmBtn.textContent = "Wird ausgeführt...";
            }
            try {
                const res = await fetch("/api/nas/structure-fix/apply", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ path: path })
                });
                const data = await res.json();
                if (data.ok) {
                    const modal = document.getElementById("modal-structure-preview");
                    if (modal) {
                        modal.classList.remove("active");
                        modal.classList.add("hidden");
                    }
                    pollHealthStatus(false);
                } else {
                    alert(data.message || "Fehler bei der Ausführung.");
                }
            } catch (err) {
                alert("Fehler bei der Ausführung: " + err);
            } finally {
                if (confirmBtn) {
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = "Struktur auflösen";
                }
            }
        }

        function confirmDirectStructureFix(path) {
            const skipKey = "skipStructureFixDirectConfirm";
            try {
                if (localStorage.getItem(skipKey) === "true") {
                    return Promise.resolve(true);
                }
            } catch (_) {
                // localStorage can be unavailable in restricted browser contexts.
            }

            const modal = document.getElementById("modal-structure-direct-confirm");
            const pathEl = document.getElementById("structure-direct-confirm-path");
            const skipCheckbox = document.getElementById("structure-direct-confirm-skip");
            const confirmBtn = document.getElementById("btn-structure-direct-confirm-apply");
            const cancelBtn = document.getElementById("btn-structure-direct-confirm-cancel");
            const closeBtn = document.getElementById("close-modal-structure-direct-confirm");

            if (!modal || !confirmBtn || !cancelBtn || !closeBtn) {
                return Promise.resolve(window.confirm("Ordnerstruktur ohne Vorschau auflösen? Dateien werden verschoben und leere Restordner werden in die Quarantäne verschoben."));
            }

            if (pathEl) pathEl.textContent = path;
            if (skipCheckbox) skipCheckbox.checked = false;
            modal.classList.remove("hidden");
            modal.classList.add("active");

            return new Promise(resolve => {
                const finish = (confirmed) => {
                    modal.classList.remove("active");
                    modal.classList.add("hidden");
                    confirmBtn.onclick = null;
                    cancelBtn.onclick = null;
                    closeBtn.onclick = null;

                    if (confirmed && skipCheckbox && skipCheckbox.checked) {
                        try {
                            localStorage.setItem(skipKey, "true");
                        } catch (_) {
                            // Ignore persistence failures; the current confirmation still proceeds.
                        }
                    }
                    resolve(confirmed);
                };

                confirmBtn.onclick = () => finish(true);
                cancelBtn.onclick = () => finish(false);
                closeBtn.onclick = () => finish(false);
            });
        }

        const closePreviewElements = ["close-modal-structure-preview", "btn-structure-preview-cancel"];
        closePreviewElements.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener("click", () => {
                    const modal = document.getElementById("modal-structure-preview");
                    if (modal) {
                        modal.classList.remove("active");
                        modal.classList.add("hidden");
                    }
                });
            }
        });

        const btnStructurePreviewConfirm = document.getElementById("btn-structure-preview-confirm");
        if (btnStructurePreviewConfirm) {
            const newConfirmBtn = btnStructurePreviewConfirm.cloneNode(true);
            btnStructurePreviewConfirm.replaceWith(newConfirmBtn);
            newConfirmBtn.addEventListener("click", () => {
                const modal = document.getElementById("modal-structure-preview");
                const activePath = modal && modal.dataset ? modal.dataset.structurePreviewPath : "";
                if (activePath) {
                    applyStructureFix(activePath, newConfirmBtn);
                }
            });
        }

        async function startStructureBatchCheck() {
            const paths = Array.from(document.querySelectorAll("#health-issues-structure .health-structure-preview")).map(b => b.getAttribute("data-path"));
            if (paths.length === 0) return;
            window.structureBatchBusy = true;

            const batchModal = document.getElementById("modal-structure-batch");
            const progressWrap = document.getElementById("structure-batch-progress-wrap");
            const progressBar = document.getElementById("structure-batch-progress-bar");
            const progressTitle = document.getElementById("structure-batch-progress-title");
            const progressNum = document.getElementById("structure-batch-progress-num");
            const tableBody = document.getElementById("structure-batch-list-body");
            const confirmBatchBtn = document.getElementById("btn-structure-batch-confirm");

            const findRowByPath = (path) => {
                if (!tableBody) return null;
                const rows = tableBody.querySelectorAll("tr");
                for (let r of rows) {
                    if (r.getAttribute("data-batch-path") === path) {
                        return r;
                    }
                }
                return null;
            };

            if (tableBody) {
                tableBody.innerHTML = paths.map(p => {
                    const name = p.split("/").pop();
                    return `<tr data-batch-path="${escapeHTML(p)}" style="border-bottom: 1px solid var(--border-light);">
                        <td style="padding: 10px 12px; font-weight: 500; color: var(--text-main); max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHTML(p)}">${escapeHTML(name)}</td>
                        <td class="batch-status-col" style="padding: 10px 12px; color: var(--text-muted);"><span style="color: var(--text-muted); opacity: 0.5;">Warte auf Prüfung...</span></td>
                        <td style="padding: 10px 12px; text-align: right;">
                            <button class="btn btn-secondary btn-xs batch-item-preview-btn" disabled data-path="${escapeHTML(p)}" style="padding: 2px 8px; font-size: 0.8em;">Vorschau</button>
                        </td>
                    </tr>`;
                }).join("");
            }

            if (progressWrap) progressWrap.style.display = "block";
            if (progressBar) progressBar.style.width = "0%";
            if (progressTitle) progressTitle.textContent = "Prüfe Befunde...";
            if (progressNum) progressNum.textContent = `0 / ${paths.length}`;
            if (confirmBatchBtn) {
                confirmBatchBtn.disabled = true;
                confirmBatchBtn.textContent = "Geprüfte Ordnerstrukturen auflösen";
            }

            if (batchModal) {
                batchModal.classList.remove("hidden");
                batchModal.classList.add("active");
            }

            let processedCount = 0;
            let safePaths = [];

            for (let i = 0; i < paths.length; i++) {
                const p = paths[i];
                const row = findRowByPath(p);
                if (!row) continue;

                const statusCol = row.querySelector(".batch-status-col");
                const previewBtn = row.querySelector(".batch-item-preview-btn");

                try {
                    const res = await fetch("/api/nas/structure-fix/preview", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ path: p })
                    });
                    const data = await res.json();
                    if (data.ok) {
                        if (data.safe) {
                            if (statusCol) statusCol.innerHTML = `<span style="color: #10b981; font-weight: 500;">✓ Kann automatisch aufgelöst werden</span>`;
                            safePaths.push(p);
                        } else {
                            if (statusCol) statusCol.innerHTML = `<span style="color: #ef4444; font-weight: 500;" title="${escapeHTML(data.conflicts.join(', '))}">⚠️ Manuelle Prüfung nötig</span>`;
                        }
                        if (previewBtn) {
                            previewBtn.dataset.previewReady = "true";
                            previewBtn.addEventListener("click", () => {
                                openStructurePreview(p);
                            });
                        }
                    } else {
                        if (statusCol) statusCol.innerHTML = `<span style="color: #ef4444;">Fehler</span>`;
                    }
                } catch (e) {
                    if (statusCol) statusCol.innerHTML = `<span style="color: #ef4444;">Fehler: ${escapeHTML(e.message)}</span>`;
                }

                processedCount++;
                const pct = Math.round((processedCount / paths.length) * 100);
                if (progressBar) progressBar.style.width = `${pct}%`;
                if (progressNum) progressNum.textContent = `${processedCount} / ${paths.length}`;
            }

            window.structureBatchBusy = false;
            if (tableBody) {
                tableBody.querySelectorAll(".batch-item-preview-btn").forEach(btn => {
                    if (btn.dataset && btn.dataset.previewReady === "true") {
                        btn.disabled = false;
                    }
                });
            }

            if (progressTitle) {
                if (safePaths.length === 0) {
                    progressTitle.innerHTML = `<span style="color: #ef4444; font-weight: 500;">Keine Ordnerstruktur automatisch auflösbar. Manuelle Prüfung bei allen Befunden nötig.</span>`;
                } else {
                    progressTitle.textContent = "Prüfung abgeschlossen.";
                }
            }
            if (confirmBatchBtn) {
                if (safePaths.length > 0) {
                    confirmBatchBtn.disabled = false;
                    confirmBatchBtn.textContent = `${safePaths.length} geprüfte Ordnerstrukturen auflösen`;
                } else {
                    confirmBatchBtn.disabled = true;
                    confirmBatchBtn.textContent = "Geprüfte Ordnerstrukturen auflösen";
                }

                confirmBatchBtn.replaceWith(confirmBatchBtn.cloneNode(true));
                const newConfirmBatchBtn = document.getElementById("btn-structure-batch-confirm");
                if (newConfirmBatchBtn) {
                    newConfirmBatchBtn.addEventListener("click", async () => {
                        window.structureBatchBusy = true;
                        newConfirmBatchBtn.disabled = true;
                        if (progressWrap) progressWrap.style.display = "block";
                        if (progressBar) progressBar.style.width = "0%";
                        if (progressTitle) progressTitle.textContent = "Löse Strukturen auf...";

                        let executedCount = 0;
                        for (let i = 0; i < safePaths.length; i++) {
                            const p = safePaths[i];
                            const row = tableBody ? findRowByPath(p) : null;
                            if (!row) continue;

                            const statusCol = row.querySelector(".batch-status-col");
                            if (statusCol) statusCol.innerHTML = `<span style="color: var(--accent);">Löse auf...</span>`;

                            try {
                                const res = await fetch("/api/nas/structure-fix/apply", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ path: p })
                                });
                                const data = await res.json();
                                if (data.ok) {
                                    if (statusCol) statusCol.innerHTML = `<span style="color: #10b981; font-weight: 600;">✓ Gelöst</span>`;
                                } else {
                                    if (statusCol) statusCol.innerHTML = `<span style="color: #ef4444;">Fehler: ${escapeHTML(data.message)}</span>`;
                                }
                            } catch (e) {
                                if (statusCol) statusCol.innerHTML = `<span style="color: #ef4444;">Fehler</span>`;
                            }

                            executedCount++;
                            const pct = Math.round((executedCount / safePaths.length) * 100);
                            if (progressBar) progressBar.style.width = `${pct}%`;
                            if (progressNum) progressNum.textContent = `${executedCount} / ${safePaths.length}`;
                        }

                        if (progressTitle) progressTitle.textContent = "Abarbeitung abgeschlossen.";
                        window.structureBatchBusy = false;
                        pollHealthStatus(false);

                        const doneBtn = newConfirmBatchBtn.cloneNode(true);
                        doneBtn.disabled = false;
                        doneBtn.textContent = "Fertig";
                        newConfirmBatchBtn.replaceWith(doneBtn);
                        doneBtn.addEventListener("click", () => {
                            const modal = document.getElementById("modal-structure-batch");
                            if (modal) {
                                modal.classList.remove("active");
                                modal.classList.add("hidden");
                            }
                        });
                    });
                }
            }
        }

        const libraryView = document.getElementById("view-library");
        if (libraryView && !libraryView.dataset) {
            libraryView.dataset = {};
        }
        if (libraryView && libraryView.dataset.structureFixDelegated !== "true") {
            libraryView.dataset.structureFixDelegated = "true";
            libraryView.addEventListener("click", (event) => {
                const previewBtn = event.target.closest(".health-structure-preview");
                if (previewBtn && libraryView.contains(previewBtn)) {
                    event.preventDefault();
                    openStructurePreview(previewBtn.getAttribute("data-path"));
                    return;
                }

                const applyBtn = event.target.closest(".health-structure-apply");
                if (applyBtn && libraryView.contains(applyBtn)) {
                    event.preventDefault();
                    if (window.structureBatchBusy) {
                        alert("Die Ordnerstruktur-Prüfung läuft noch. Bitte warte, bis sie abgeschlossen ist.");
                        return;
                    }
                    const path = applyBtn.getAttribute("data-path");
                    confirmDirectStructureFix(path).then(confirmed => {
                        if (confirmed) {
                            applyStructureFix(path, applyBtn);
                        }
                    });
                    return;
                }

                const batchBtn = event.target.closest("#btn-structure-batch-check");
                if (batchBtn && libraryView.contains(batchBtn)) {
                    event.preventDefault();
                    startStructureBatchCheck();
                }
            });
        }

        const closeBatchElements = ["close-modal-structure-batch", "btn-structure-batch-cancel"];
        closeBatchElements.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener("click", () => {
                    const modal = document.getElementById("modal-structure-batch");
                    if (modal) {
                        modal.classList.remove("active");
                        modal.classList.add("hidden");
                    }
                });
            }
        });

        document.querySelectorAll("#health-issues .health-fix-rename, #health-issues-structure .health-fix-rename").forEach(b => {
            b.addEventListener("click", async () => {
                const p = b.getAttribute("data-path");
                const issueType = b.getAttribute("data-type");
                const folderName = p.split("/").filter(Boolean).pop();

                const modal = document.getElementById("modal-health-rename");
                const pathEl = document.getElementById("health-rename-path");
                const mismatchOptions = document.getElementById("health-rename-mismatch-options");
                const customInput = document.getElementById("health-rename-custom-input");

                if (!modal || !pathEl) return;

                pathEl.textContent = p;
                customInput.value = folderName || "";

                // Mismatch-Optionen nur bei name_mismatch anzeigen
                if (issueType === "name_mismatch") {
                    mismatchOptions.style.display = "flex";

                    // Befülle die Details im Optionstext
                    // Suche die Videodatei im Pfad (Ordnername vs Videodatei)
                    const lblFolderTo = document.getElementById("lbl-rename-opt-folder-to-file");
                    const lblFileTo = document.getElementById("lbl-rename-opt-file-to-folder");
                    if (lblFolderTo) lblFolderTo.textContent = `Der Ordner wird an den Namen der Videodatei angepasst.`;
                    if (lblFileTo) lblFileTo.textContent = `Die Videodatei wird an den aktuellen Ordnernamen „${folderName}“ angepasst.`;
                } else {
                    mismatchOptions.style.display = "none";
                }

                modal.classList.remove("hidden");

                const cleanListeners = () => {
                    const cloneAndReplace = (id) => {
                        const el = document.getElementById(id);
                        if (!el) return null;
                        const clone = el.cloneNode(true);
                        el.parentNode.replaceChild(clone, el);
                        return clone;
                    };

                    return {
                        customBtn: cloneAndReplace("btn-rename-opt-custom"),
                        folderToBtn: cloneAndReplace("btn-rename-opt-folder-to-file"),
                        fileToBtn: cloneAndReplace("btn-rename-opt-file-to-folder"),
                        closeBtn: cloneAndReplace("btn-close-health-rename"),
                        cancelBtn: cloneAndReplace("btn-close-health-rename-cancel")
                    };
                };

                const btns = cleanListeners();

                const closeModal = () => {
                    modal.classList.add("hidden");
                };

                btns.closeBtn?.addEventListener("click", closeModal);
                btns.cancelBtn?.addEventListener("click", closeModal);

                const executeFix = async (body) => {
                    b.disabled = true;
                    closeModal();
                    try {
                        const res = await fetch("/api/nas/health-fix", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify(body),
                        });
                        const data = await res.json();
                        if (data.ok) { pollHealthStatus(false); }
                        else { alert(data.message || "Fehler"); b.disabled = false; }
                    } catch (e) { alert("Fehler: " + e); b.disabled = false; }
                };

                if (issueType === "name_mismatch") {
                    btns.folderToBtn?.addEventListener("click", () => {
                        executeFix({ action: "rename_folder_to_file", path: p });
                    });
                    btns.fileToBtn?.addEventListener("click", () => {
                        executeFix({ action: "rename_file_to_folder", path: p });
                    });
                }

                btns.customBtn?.addEventListener("click", () => {
                    const customName = customInput.value.trim();
                    if (!customName) {
                        alert("Bitte einen Namen eingeben.");
                        return;
                    }
                    if (issueType === "name_mismatch") {
                        executeFix({ action: "rename_both", path: p, new_name: customName });
                    } else {
                        executeFix({ action: "rename_folder", path: p, new_name: customName });
                    }
                });
            });
        });

        document.querySelectorAll("#health-issues .health-artwork-search, #health-issues-structure .health-artwork-search").forEach(b => {
            b.addEventListener("click", () => {
                const p = b.getAttribute("data-path");
                const type = b.getAttribute("data-type");
                const typeLabel = HEALTH_TYPE_LABELS[type] || "Bild";
                alert(`Bildsuche (Phase 2.5c)\n\nDie automatische Online-Bildsuche mit Vorschau und Auswahl für „${typeLabel}“ wird in Phase 2.5c umgesetzt.\n\nDu kannst das Bild bis dahin manuell im Ordner ablegen:\n${p}`);
            });
        });

        document.querySelectorAll("#health-issues .health-fix-fsk, #health-issues-structure .health-fix-fsk").forEach(b => {
            b.addEventListener("click", () => {
                const scopeKind = b.getAttribute("data-scope-kind") || "single";
                const scope = (scopeKind === "series" || scopeKind === "season") ? scopeKind : "single";
                if (scope === "single") {
                    openNfoAgentModal(
                        b.getAttribute("data-agent-path") || b.getAttribute("data-season-path") || b.getAttribute("data-series-path") || b.getAttribute("data-path"),
                        scopeKind === "episode"
                            ? { mode: "episode", episodeFile: b.getAttribute("data-episode-file") || b.getAttribute("data-path") }
                            : { mode: "series" }
                    );
                    return;
                }
                const item = {
                    path: b.getAttribute("data-path"),
                    scope_kind: scopeKind,
                    series_path: b.getAttribute("data-series-path"),
                    season_path: b.getAttribute("data-season-path"),
                    media_kind: b.getAttribute("data-media-kind") || "unknown"
                };
                openFskBatchModal([item], "12", scope, item.media_kind);
            });
        });

        // Event-Listener für Serien-Gruppenaktion im Medienorientiert-Modus
        document.querySelectorAll("#health-issues .show-group-fsk-btn").forEach(b => {
            b.addEventListener("click", () => {
                const path = b.getAttribute("data-path");
                const selectEl = b.previousElementSibling;
                const fskVal = selectEl ? selectEl.value : "12";
                const item = {
                    series_path: path,
                    path: path,
                    media_kind: "series"
                };
                openFskBatchModal([item], fskVal, "series", "series");
            });
        });

        // Event-Listener für Staffel-Gruppenaktion im Medienorientiert-Modus
        document.querySelectorAll("#health-issues .season-group-fsk-btn").forEach(b => {
            b.addEventListener("click", () => {
                const path = b.getAttribute("data-path");
                const seriesPath = b.getAttribute("data-series-path");
                const selectEl = b.previousElementSibling;
                const fskVal = selectEl ? selectEl.value : "12";
                const item = {
                    season_path: path,
                    series_path: seriesPath,
                    path: path,
                    media_kind: "series" // Staffel gehört zu Serien
                };
                openFskBatchModal([item], fskVal, "season", "series");
            });
        });

        // Akkordeon-Zustand für Shows persistieren im Medienorientiert-Modus
        issuesEl.querySelectorAll("details[data-show-path]").forEach(detailsEl => {
            const path = detailsEl.getAttribute("data-show-path");
            detailsEl.addEventListener("toggle", () => {
                const key = `show:${path}`;
                if (detailsEl.open) {
                    if (!openTypes.includes(key)) openTypes.push(key);
                } else {
                    const idx = openTypes.indexOf(key);
                    if (idx !== -1) openTypes.splice(idx, 1);
                }
            });
        });
        issuesEl.querySelectorAll("details[data-movie-path]").forEach(detailsEl => {
            const path = detailsEl.getAttribute("data-movie-path");
            detailsEl.addEventListener("toggle", () => {
                const key = `movie:${path}`;
                if (detailsEl.open) {
                    if (!openTypes.includes(key)) openTypes.push(key);
                } else {
                    const idx = openTypes.indexOf(key);
                    if (idx !== -1) openTypes.splice(idx, 1);
                }
            });
        });

        wireIgnoreButtons(document.getElementById("view-library"), () => pollHealthStatus(false));
        wireRestoreAll(document.getElementById("view-library"));
    } else if (hasResult) {
        if (structureIssues && structureIssues.length > 0) {
            issuesEl.innerHTML = bannerHtml + `<p class="text-muted" style="margin:4px 0;">Keine Auffälligkeiten für einzelne Medien. Strukturprobleme findest du im Tab Struktur.</p>` + renderIgnoredFooter(data.ignored_count);
        } else {
            issuesEl.innerHTML = bannerHtml + `<p class="text-muted" style="margin:4px 0;">Keine Auffälligkeiten gefunden. 🎉</p>` + renderIgnoredFooter(data.ignored_count);
        }
        wireRestoreAll(issuesEl);
    } else if (bannerHtml) {
        issuesEl.innerHTML = bannerHtml;
    } else {
        issuesEl.innerHTML = "";
    }

    // 3. Scrollposition wiederherstellen
    if (hadDetails) {
        window.scrollTo(0, scrollTop);
    }
}

// Gemeinsame Helfer für die "Ignorieren"-Funktion (Health & Duplikate)
let currentHealthIgnoreScope = null;

function healthIssueBelongsToScope(issue, scopeKind, scopePath) {
    if (scopeKind === "series") {
        return issue.series_path === scopePath || (issue.scope_kind === "series" && issue.scope_path === scopePath);
    }
    if (scopeKind === "season") {
        return issue.season_path === scopePath || (issue.scope_kind === "season" && issue.scope_path === scopePath);
    }
    if (scopeKind === "episode") {
        return issue.episode_path === scopePath || (issue.scope_kind === "episode" && issue.scope_path === scopePath);
    }
    return issue.scope_kind === "movie" && issue.scope_path === scopePath;
}

function closeHealthIgnoreModal() {
    const modal = document.getElementById("modal-health-ignore");
    if (modal) {
        modal.classList.remove("active");
        modal.classList.add("hidden");
    }
    currentHealthIgnoreScope = null;
}

function updateHealthIgnoreSubmitState() {
    const groupList = document.getElementById("health-ignore-groups");
    const submit = document.getElementById("btn-health-ignore-submit");
    if (!groupList || !submit) return;
    const checked = groupList.querySelectorAll(".health-ignore-type:checked").length;
    submit.disabled = checked === 0;
}

// Sync group toggles (checked/indeterminate) and the select-all master with
// the individual issue-type checkboxes.
function syncHealthIgnoreToggleStates() {
    const groupList = document.getElementById("health-ignore-groups");
    if (!groupList) return;
    groupList.querySelectorAll(".health-ignore-group-toggle").forEach((toggle) => {
        const group = toggle.getAttribute("data-group");
        const types = Array.from(groupList.querySelectorAll(`.health-ignore-type[data-group="${group}"]`));
        toggle.checked = types.length > 0 && types.every((input) => input.checked);
        toggle.indeterminate = !toggle.checked && types.some((input) => input.checked);
    });
    const allTypes = Array.from(groupList.querySelectorAll(".health-ignore-type"));
    const selectAll = document.getElementById("health-ignore-select-all");
    if (selectAll) {
        selectAll.checked = allTypes.length > 0 && allTypes.every((input) => input.checked);
        selectAll.indeterminate = !selectAll.checked && allTypes.some((input) => input.checked);
    }
}

function openHealthIgnoreModal(scopeKind, scopePath) {
    const data = window.currentHealthStatusData || {};
    const issues = (data.issues || []).filter((issue) =>
        issue.ignoreable !== false && healthIssueBelongsToScope(issue, scopeKind, scopePath)
    );
    const catalogGroups = data.issue_catalog && data.issue_catalog.groups ? data.issue_catalog.groups : {};
    const catalogTypes = data.issue_catalog && data.issue_catalog.types ? data.issue_catalog.types : {};
    // One entry per issue type present in this scope, grouped by registry group.
    const typeEntries = {};
    issues.forEach((issue) => {
        const entry = typeEntries[issue.type] || {
            type: issue.type,
            group: getHealthIssueGroup(issue),
            label: catalogTypes[issue.type]?.label || issue.label || HEALTH_TYPE_LABELS[issue.type] || issue.type,
            count: 0,
        };
        entry.count += 1;
        typeEntries[issue.type] = entry;
    });
    const groupedTypes = {};
    Object.values(typeEntries).forEach((entry) => {
        (groupedTypes[entry.group] = groupedTypes[entry.group] || []).push(entry);
    });
    const groups = Object.keys(groupedTypes).sort((left, right) =>
        (catalogGroups[left]?.order || 999) - (catalogGroups[right]?.order || 999)
    );
    groups.forEach((group) => groupedTypes[group].sort((left, right) => left.label.localeCompare(right.label, "de")));
    currentHealthIgnoreScope = { scopeKind, scopePath };

    const scopeLabels = { series: "diese Serie", season: "diese Staffel", episode: "diese Folge", movie: "diesen Film" };
    const description = document.getElementById("health-ignore-description");
    const groupList = document.getElementById("health-ignore-groups");
    const error = document.getElementById("health-ignore-error");
    const selectAll = document.getElementById("health-ignore-select-all");
    if (description) description.textContent = `Wähle aus, welche Hinweise für ${scopeLabels[scopeKind] || "diesen Bereich"} künftig ausgeblendet werden sollen.`;
    if (error) {
        error.textContent = "";
        error.style.display = "none";
    }
    if (selectAll) {
        selectAll.checked = groups.length > 0;
        selectAll.indeterminate = false;
    }
    if (groupList) {
        groupList.innerHTML = groups.length
            ? groups.map((group) => {
                const groupLabel = catalogGroups[group]?.label || group;
                const typeRows = groupedTypes[group].map((entry) =>
                    `<label class="health-ignore-option"><input type="checkbox" class="health-ignore-type" value="${escapeHTML(entry.type)}" data-group="${escapeHTML(group)}" checked><span><strong>${escapeHTML(entry.label)}</strong><small>${entry.count} ${entry.count === 1 ? "Hinweis" : "Hinweise"}</small></span></label>`
                ).join("");
                return `<div class="health-ignore-group-block">
                            <label class="health-ignore-group-header"><input type="checkbox" class="health-ignore-group-toggle" data-group="${escapeHTML(group)}" checked><strong>${escapeHTML(groupLabel)}</strong></label>
                            <div class="health-ignore-group-types">${typeRows}</div>
                        </div>`;
            }).join("")
            : `<p class="text-muted">Für diesen Bereich sind keine ignorierbaren Hinweise vorhanden.</p>`;
    }
    updateHealthIgnoreSubmitState();
    const modal = document.getElementById("modal-health-ignore");
    if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("active");
    }
}

async function submitHealthIgnoreRule() {
    if (!currentHealthIgnoreScope) return;
    const groupList = document.getElementById("health-ignore-groups");
    const submit = document.getElementById("btn-health-ignore-submit");
    const error = document.getElementById("health-ignore-error");
    const issueTypes = Array.from(groupList?.querySelectorAll(".health-ignore-type:checked") || []).map((input) => input.value);
    if (!issueTypes.length) return;
    if (submit) submit.disabled = true;
    try {
        const response = await fetch("/api/findings/ignore-rules", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                scope_kind: currentHealthIgnoreScope.scopeKind,
                scope_path: currentHealthIgnoreScope.scopePath,
                issue_types: issueTypes,
            }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.message || "Die Hinweise konnten nicht ausgeblendet werden.");
        closeHealthIgnoreModal();
        await pollHealthStatus(false);
    } catch (err) {
        if (error) {
            error.textContent = err.message;
            error.style.display = "block";
        }
        if (submit) submit.disabled = false;
    }
}

function renderIgnoredFooter(count) {
    if (!count) return "";
    return `<p class="text-muted" style="margin:10px 0 0; font-size:0.82em;">
              ${count} Befund(e) ausgeblendet ·
              <a href="#" class="finding-restore-all" style="color:var(--accent);">↩︎ wieder einblenden</a>
            </p>`;
}

function wireIgnoreButtons(container, onDone) {
    container.querySelectorAll(".finding-ignore").forEach(b => {
        b.addEventListener("click", async () => {
            const key = b.getAttribute("data-key");
            if (!key) return;
            b.disabled = true;
            try {
                await fetch("/api/findings/ignore", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ key }),
                });
                if (onDone) onDone();
            } catch (e) { b.disabled = false; }
        });
    });
}

function wireRestoreAll(container) {
    const link = container.querySelector(".finding-restore-all");
    if (!link) return;
    link.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
            const res = await fetch("/api/findings/ignored", { method: "DELETE" });
            if (!res.ok) throw new Error("Ausgeblendete Hinweise konnten nicht wiederhergestellt werden.");
            pollHealthStatus(false);
            pollDuplicateStatus(false);
        } catch (err) {
            console.error(err);
        }
    });
}

// ==========================================================================
// Feature 4: NAS-weite Duplikat-Erkennung
// ==========================================================================
let duplicatePollTimer = null;

function fmtSize(bytes) {
    if (!bytes || bytes <= 0) return "0 MB";
    const gb = bytes / (1024 ** 3);
    if (gb >= 1) return gb.toFixed(2) + " GB";
    return (bytes / (1024 ** 2)).toFixed(0) + " MB";
}

// Beschriftet NAS-/Cloud-Schalter und Zielordner-Labels mit den tatsächlichen
// Speicherziel-Namen aus den Einstellungen (statt fix "NAS"/"pCloud").
// So heißt der Cloud-Schalter z.B. "Auch in Google Drive sichern", wenn das
// Cloud-Ziel entsprechend benannt ist.
async function applyStorageTargetLabels() {
    try {
        const res = await fetch("/api/settings");
        if (!res.ok) return;
        const settings = await res.json();
        const targets = settings.storage_targets || [];
        const nasT = targets.find(t => t.id === "nas") || targets.find(t => t.type === "nas");
        const cloudT = targets.find(t => t.id === "pcloud")
            || targets.find(t => (t.rclone_remote || "").trim() && t.id !== "nas");
        const nasName = (nasT && nasT.name) ? nasT.name : "NAS";
        const cloudName = (cloudT && cloudT.name) ? cloudT.name : "Cloud";
        document.querySelectorAll(".nas-target-name").forEach(el => { el.textContent = nasName; });
        document.querySelectorAll(".cloud-target-name").forEach(el => { el.textContent = cloudName; });
    } catch (e) {
        console.error("Speicherziel-Labels konnten nicht gesetzt werden:", e);
    }
}

function initDuplicateDashboard() {
    pollDuplicateStatus(false);
}

async function startDuplicateScan() {
    try {
        const res = await fetch("/api/nas/scan-duplicates", { method: "POST" });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            const statusEl = document.getElementById("duplicate-scan-status");
            if (statusEl) {
                statusEl.textContent = data.error || data.message || "Fehler beim Starten des Duplikat-Scans.";
            }
            return;
        }
        pollDuplicateStatus(true);
    } catch (e) {
        console.error("Duplikat-Scan konnte nicht gestartet werden:", e);
        const statusEl = document.getElementById("duplicate-scan-status");
        if (statusEl) {
            statusEl.textContent = "Fehler: Netzwerkfehler beim Starten des Duplikat-Scans.";
        }
    }
}

async function pollDuplicateStatus() {
    try {
        const res = await fetch("/api/nas/duplicates");
        if (!res.ok) return;
        const data = await res.json();
        renderDuplicateStatus(data);
        const running = data.status === "running";
        if (running) {
            clearTimeout(duplicatePollTimer);
            duplicatePollTimer = setTimeout(() => pollDuplicateStatus(true), 2000);
        }
    } catch (e) {
        console.error("Duplikat-Status konnte nicht geladen werden:", e);
    }
}

function renderDuplicateStatus(data) {
    const statusEl = document.getElementById("duplicate-scan-status");
    const progWrap = document.getElementById("duplicate-progress-wrap");
    const progBar = document.getElementById("duplicate-progress-bar");
    const summaryEl = document.getElementById("duplicate-summary");
    const groupsEl = document.getElementById("duplicate-groups");
    if (!statusEl || !summaryEl || !groupsEl) return;

    if (data.status === "warning") {
        statusEl.textContent = `Warnung: ${data.message || "Warnung beim Scan"}`;
        if (progWrap) progWrap.style.display = "none";

        const dupBadge = document.getElementById("badge-count-duplicates");
        if (dupBadge) dupBadge.style.display = "none";
        const overviewDuplicateSummary = document.getElementById("overview-duplicate-summary");
        if (overviewDuplicateSummary) overviewDuplicateSummary.textContent = "Keine Daten";

        let warningHtml = `<div class="alert alert-warning" style="margin:4px 0; background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.3); color:#f59e0b; padding:10px; border-radius:var(--radius-sm); font-size:12px; display:flex; align-items:center; gap:8px;">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="height:16px; width:16px;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            <span>Scan nicht aussagekräftig: keine Bibliotheksordner gefunden.</span>
        </div>`;
        groupsEl.innerHTML = warningHtml;
        summaryEl.innerHTML = "";
        return;
    }

    if (data.status === "running") {
        statusEl.textContent = data.message || "Scan läuft...";
        if (progWrap) progWrap.style.display = "block";
        if (progBar) progBar.style.width = `${data.progress || 0}%`;
        return;
    }
    if (progWrap) progWrap.style.display = "none";

    if (data.status === "error") {
        statusEl.textContent = `Fehler: ${data.message || data.error || "Unbekannt"}`;
        return;
    }

    const hasResult = data.finished_at || data.status === "done";
    if (!hasResult) {
        statusEl.textContent = "Noch kein Scan durchgeführt.";
        summaryEl.innerHTML = "";
        groupsEl.innerHTML = "";
        return;
    }

    const when = data.finished_at ? new Date(data.finished_at * 1000).toLocaleString("de-DE") : "";
    statusEl.textContent = data.message + (when ? ` (zuletzt: ${when})` : "");

    const groups = data.groups || [];

    const dupBadge = document.getElementById("badge-count-duplicates");
    if (dupBadge) {
        dupBadge.textContent = groups.length;
        dupBadge.style.display = groups.length > 0 ? "inline" : "none";
    }

    const overviewDuplicateSummary = document.getElementById("overview-duplicate-summary");
    if (overviewDuplicateSummary) {
        overviewDuplicateSummary.textContent = groups.length > 0 ? `${groups.length} doppelte Episode(n)` : "Keine Auffälligkeiten";
    }

    if (groups.length === 0) {
        summaryEl.innerHTML = "";
        statusEl.textContent = "";
        groupsEl.innerHTML = `<p class="text-muted" style="margin:4px 0; text-align: center;">Keine Duplikate gefunden.</p>`;
        return;
    }

    const sum = data.summary || { groups: 0, reclaimable_bytes: 0 };
    summaryEl.innerHTML = `<span style="font-size:0.9em;">
        <strong>${sum.groups || 0}</strong> auffällige Gruppe(n) · rückgewinnbar:
        <strong>${fmtSize(sum.reclaimable_bytes)}</strong></span>`;

    groupsEl.innerHTML = "";
    groups.forEach(g => {
        const card = document.createElement("div");
        card.style.cssText = "border:1px solid var(--border-light); border-radius:8px; padding:10px 12px;";
        const seLabel = `S${String(g.season).padStart(2, "0")}E${String(g.episode).padStart(2, "0")}`;
        const isCollision = g.kind === "collision";
        const headerColor = isCollision ? "#f59e0b" : "var(--text-main)";

        let html = `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:8px;">
                        <span style="font-weight:500; color:${headerColor};">${isCollision ? '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-alert-triangle" style="display:inline-block; vertical-align:middle; margin-right: 4px; color: #ffb300; height: 12px; width: 12px;"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>' : ""}${escapeHTML(g.category || "")} · ${escapeHTML(g.show)} ${seLabel}</span>
                        <button class="btn btn-secondary btn-sm finding-ignore" data-key="${escapeHTML(g.key || "")}" title="Diese Gruppe dauerhaft ausblenden" style="white-space:nowrap; display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ban" style="height:12px; width:12px;"><circle cx="12" cy="12" r="10"/><line x1="4.93" x2="19.07" y1="4.93" y2="19.07"/></svg>Ignorieren</button>
                    </div>`;
        if (isCollision && g.note) {
            html += `<p class="text-muted" style="margin:0 0 8px; font-size:0.82em;">${escapeHTML(g.note)}</p>`;
        }
        html += `<div style="display:flex; flex-direction:column; gap:6px;">`;
        g.files.forEach(f => {
            const keep = f.recommended === "keep";
            let badge;
            if (isCollision) {
                badge = `<span style="color:#f59e0b; font-size:0.8em; white-space:nowrap;">prüfen</span>`;
            } else if (keep) {
                badge = `<span style="color:#10b981; font-size:0.8em; white-space:nowrap; display:inline-flex; align-items:center; gap:3px;"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" style="height:11px; width:11px;"><path d="M20 6 9 17l-5-5"/></svg>behalten</span>`;
            } else {
                badge = `<span style="color:#f59e0b; font-size:0.8em; white-space:nowrap;">Duplikat</span>`;
            }
            const details = `${f.codec || "?"} · ${f.resolution || "?"} · ${fmtSize(f.size)}`;
            const openBtn = `<button class="btn btn-secondary btn-sm dup-open" data-path="${escapeHTML(f.path)}" style="white-space:nowrap; display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-open" style="height:12px; width:12px;"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/></svg>Öffnen</button>`;
            // Echtes Duplikat: nur die NICHT zu behaltende Datei löschbar.
            // Kollision: kein Auto-Vorschlag -> Löschen pro Datei manuell möglich.
            const showDelete = isCollision ? true : !keep;
            const delBtn = showDelete
                ? `<button class="btn btn-secondary btn-sm dup-delete" data-path="${escapeHTML(f.path)}" style="white-space:nowrap; color:#ef4444; display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2" style="height:12px; width:12px;"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>In Quarantäne</button>`
                : "";
            html += `<div class="dup-file-row" style="display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:0.88em; padding:4px 0; border-top:1px solid rgba(255,255,255,0.04);">
                        <span style="overflow:hidden; text-overflow:ellipsis;">${badge} &nbsp; ${escapeHTML(f.filename)}<br><span class="text-muted" style="font-size:0.85em;">${details}</span></span>
                        <span style="display:flex; gap:6px; white-space:nowrap;">${openBtn}${delBtn}</span>
                     </div>`;
        });
        html += `</div>`;
        card.innerHTML = html;

        // "Öffnen" öffnet den Ordner, in dem die Datei liegt
        card.querySelectorAll(".dup-open").forEach(b => {
            b.addEventListener("click", () => {
                const p = b.getAttribute("data-path");
                const folder = p.substring(0, p.lastIndexOf("/"));
                window.openFolder({ path: folder });
            });
        });
        card.querySelectorAll(".dup-delete").forEach(b => {
            b.addEventListener("click", () => resolveDuplicate(b.getAttribute("data-path"), b, card));
        });
        groupsEl.appendChild(card);
    });

    // Ignorieren-Footer + Verdrahtung (Gruppen ausblenden / wieder einblenden)
    const footer = document.createElement("div");
    footer.innerHTML = renderIgnoredFooter(data.ignored_count);
    groupsEl.appendChild(footer);
    wireIgnoreButtons(groupsEl, () => pollDuplicateStatus(false));
    wireRestoreAll(groupsEl);
}

async function resolveDuplicate(path, btn, card) {
    const name = path.split("/").pop();
    if (!confirm(`Diese Datei wirklich in Quarantäne verschieben?\n\n${name}\n\nBegleitdateien (NFO/Untertitel/Thumbnail) werden mitverschoben.`)) {
        return;
    }
    btn.disabled = true;
    btn.innerHTML = '<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="animation: spin 1s linear infinite; height: 12px; width: 12px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Verschiebe...</span>';
    try {
        const res = await fetch("/api/nas/resolve-duplicate-global", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ path }),
        });
        const data = await res.json();
        if (data.ok) {
            // Zeile entfernen; Gruppe entfernen, wenn nur noch eine Datei übrig ist
            const row = btn.closest(".dup-file-row");
            if (row) row.remove();
            const remaining = card.querySelectorAll(".dup-file-row").length;
            if (remaining <= 1) card.remove();
        } else {
            alert("Verschieben in Quarantäne fehlgeschlagen: " + (data.message || "Unbekannt"));
            btn.disabled = false;
            btn.innerHTML = '<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2" style="height:12px; width:12px;"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>In Quarantäne</span>';
        }
    } catch (e) {
        alert("Fehler beim Verschieben in Quarantäne: " + e);
        btn.disabled = false;
        btn.innerHTML = '<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2" style="height:12px; width:12px;"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>In Quarantäne</span>';
    }
}

// ==========================================================================
// Filme normalisieren (Genre-Ordner auflösen + lose Dateien einsammeln)
// ==========================================================================
let normalizePlan = [];

function initNormalizeTool() {
    const pv = document.getElementById("btn-normalize-preview");
    if (pv) pv.addEventListener("click", loadNormalizePreview);
    const ap = document.getElementById("btn-normalize-apply");
    if (ap) ap.addEventListener("click", applyNormalize);
}

async function loadNormalizePreview() {
    const statusEl = document.getElementById("normalize-status");
    const planEl = document.getElementById("normalize-plan");
    const applyWrap = document.getElementById("normalize-apply-wrap");
    if (statusEl) statusEl.textContent = "Analysiere…";
    if (planEl) planEl.innerHTML = "";
    if (applyWrap) applyWrap.style.display = "none";
    try {
        const res = await fetch("/api/nas/normalize-films/preview", { method: "POST" });
        const data = await res.json();
        if (!res.ok || data.error) {
            if (statusEl) {
                statusEl.innerHTML = `<span style="color:#f59e0b;">Warnung: ${escapeHTML(data.error || "Keine Bibliotheksordner gefunden.")}</span>`;
            }
            if (planEl) {
                planEl.innerHTML = `<div class="alert alert-warning" style="margin:4px 0; background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.3); color:#f59e0b; padding:10px; border-radius:var(--radius-sm); font-size:12px;">Scan nicht aussagekräftig: keine Bibliotheksordner gefunden.</div>`;
            }
            if (applyWrap) applyWrap.style.display = "none";
            return;
        }
        normalizePlan = data.plan || [];
        renderNormalizePlan(normalizePlan);
    } catch (e) {
        if (statusEl) statusEl.textContent = "Fehler bei der Vorschau.";
    }
}

function renderNormalizePlan(plan) {
    const statusEl = document.getElementById("normalize-status");
    const planEl = document.getElementById("normalize-plan");
    const applyWrap = document.getElementById("normalize-apply-wrap");
    if (!planEl) return;
    if (!plan.length) {
        if (statusEl) statusEl.textContent = "Keine Auffälligkeiten gefunden.";
        planEl.innerHTML = "";
        if (applyWrap) applyWrap.style.display = "none";
        return;
    }
    const conflicts = plan.filter(p => p.conflict).length;
    if (statusEl) {
        const word = plan.length === 1 ? "Vorschlag" : "Vorschläge";
        statusEl.textContent = `${plan.length} ${word}` + (conflicts ? ` · ${conflicts} mit Konflikt (übersprungen)` : "");
    }
    planEl.innerHTML = plan.map((p, i) => {
        const attr = p.conflict ? "disabled" : "checked";
        const warn = p.conflict ? ` <span style="color:#ef4444;">(Ziel existiert bereits)</span>` : "";
        const kindBadge = p.kind === "genre" ? "Genre" : "lose";
        return `<label style="display:flex; gap:8px; align-items:flex-start; font-size:0.85em; padding:4px 0; border-top:1px solid rgba(255,255,255,0.04);">
                    <input type="checkbox" class="normalize-item" data-idx="${i}" ${attr} style="margin-top:3px;">
                    <span><span class="text-muted">${kindBadge}</span> ${escapeHTML(p.label)}${warn}</span>
                </label>`;
    }).join("");
    if (applyWrap) applyWrap.style.display = "block";
    planEl.querySelectorAll(".normalize-item").forEach(cb => cb.addEventListener("change", updateNormalizeApplyCount));
    updateNormalizeApplyCount();
}

function updateNormalizeApplyCount() {
    const n = document.querySelectorAll(".normalize-item:checked").length;
    const btn = document.getElementById("btn-normalize-apply");
    if (btn) { btn.textContent = `${n} Änderungen anwenden`; btn.disabled = n === 0; }
}

async function waitForQueueJob(taskId, { intervalMs = 2000, timeoutMs = 10 * 60 * 1000 } = {}) {
    const deadline = Date.now() + timeoutMs;
    let notFoundCount = 0;
    while (Date.now() < deadline) {
        try {
            const res = await fetch("/api/queue");
            if (res.ok) {
                const data = await res.json();
                const job = (data.jobs || []).find(j => j.id === taskId);
                if (job) {
                    notFoundCount = 0;
                    if (!isQueueJobActive(job.status)) return job;
                } else if (++notFoundCount >= 3) {
                    // Job ist aus der Queue verschwunden (z. B. geleert) — nicht ewig warten
                    return null;
                }
            }
        } catch (e) {
            // Netzwerk-Aussetzer beim Polling ignorieren, nächster Versuch folgt
        }
        await new Promise(resolve => setTimeout(resolve, intervalMs));
    }
    console.warn(`waitForQueueJob: Timeout beim Warten auf Job ${taskId}`);
    return null;
}

async function applyNormalize() {
    const idxs = Array.from(document.querySelectorAll(".normalize-item:checked"))
        .map(cb => parseInt(cb.getAttribute("data-idx")));
    const items = idxs.map(i => normalizePlan[i]).filter(Boolean);
    if (!items.length) return;
    if (!confirm(`${items.length} Verschiebung(en) jetzt ausführen?\n\nDateien werden auf dem NAS verschoben. Es wird nichts überschrieben.`)) return;
    const btn = document.getElementById("btn-normalize-apply");
    if (btn) { btn.disabled = true; btn.textContent = "Verschiebe…"; }
    try {
        const res = await fetch("/api/nas/normalize-films/apply", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
        });
        const data = await res.json();
        if (data.ok) {
            const statusEl = document.getElementById("normalize-status");
            if (statusEl) statusEl.textContent = "In die Warteschlange eingereiht – Fortschritt im Queue-Panel.";
            window.openQueue();
            pollQueue();
            // Vorschau erst neu laden, wenn der Verschiebe-Job wirklich fertig ist
            // (fester 3s-Timeout zeigte vorher den alten Stand, weil der Job länger läuft)
            if (data.task_id) {
                await waitForQueueJob(data.task_id);
            }
            loadNormalizePreview();
        } else {
            const statusEl = document.getElementById("normalize-status");
            if (statusEl) statusEl.textContent = data.message || "Fehler beim Anwenden.";
            if (btn) { btn.disabled = false; }
        }
    } catch (e) {
        const statusEl = document.getElementById("normalize-status");
        if (statusEl) statusEl.textContent = "Fehler beim Anwenden.";
        if (btn) { btn.disabled = false; }
    }
}

function renderToolModalTargetShortcuts() {
    const container = document.getElementById("tool-modal-target-shortcuts");
    if (!container) return;
    container.innerHTML = "";

    const openLocalEnabled = isOpenLocalFolderEnabled();
    const skipPaths = new Set(
        [normalizePickerPath(currentSettings?.inbox_dir), normalizePickerPath(currentSettings?.outbox_dir)].filter(Boolean)
    );

    const addShortcutBtn = (targetId, label, normPath) => {
        if (!normPath.startsWith("/") || normPath === "/" || skipPaths.has(normPath)) return;
        skipPaths.add(normPath);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-secondary btn-xs tool-modal-shortcut-target-btn";
        btn.dataset.targetId = String(targetId || "nas");
        btn.dataset.rootPath = normPath;
        btn.title = normPath;
        btn.textContent = label;
        btn.addEventListener("click", () => {
            const inputEl = document.getElementById("tool-modal-target-path");
            if (inputEl) inputEl.value = normPath;
        });
        container.appendChild(btn);
    };

    if (Array.isArray(currentSettings?.storage_targets)) {
        currentSettings.storage_targets.forEach((t, idx) => {
            if (!isBrowsableStorageTarget(t, openLocalEnabled)) return;
            const normPath = normalizePickerPath(t.root_path || t.path || "");
            const label = String(t.name || (t.id === "nas" ? "NAS" : (t.id || "Speicherziel")));
            addShortcutBtn(t.id || idx, label, normPath);
        });
    }

    const normNas = normalizePickerPath(currentSettings?.nas_root);
    if (normNas.startsWith("/") && normNas !== "/") {
        addShortcutBtn("nas", "NAS", normNas);
    }
}

function openToolRunnerModal(toolType, title, desc, hasQualitySlider = false, presetPath = null) {
    window.currentActiveTool = toolType;

    const titleEl = document.getElementById("tool-modal-title");
    const descEl = document.getElementById("tool-modal-desc");
    const pathInput = document.getElementById("tool-modal-target-path");
    const extraOpt = document.getElementById("tool-modal-extra-options");
    const modal = document.getElementById("modal-tool-runner");

    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;
    renderToolModalTargetShortcuts();
    if (pathInput) {
        const isSyncTool = (toolType === "tool_manual_sync" || toolType === "tool_pcloud_sync");
        const libView = document.getElementById("view-library");
        const inLibraryView = Boolean(libView && libView.classList.contains("active") && !libView.classList.contains("hidden"));
        const validCurrentProject = (!inLibraryView && currentProject && currentProject !== "__inbox_recursive__") ? currentProject : "";
        const nasRoot = getPrimaryNasRoot(currentSettings);
        if (presetPath) {
            pathInput.value = presetPath;
        } else if (isSyncTool) {
            pathInput.value = normalizePickerPath(currentSettings?.outbox_dir) || nasRoot || normalizePickerPath(currentSettings?.inbox_dir) || "";
        } else if (inLibraryView) {
            pathInput.value = nasRoot || normalizePickerPath(currentSettings?.outbox_dir) || normalizePickerPath(currentSettings?.inbox_dir) || "";
        } else {
            pathInput.value = validCurrentProject || normalizePickerPath(currentSettings?.inbox_dir) || "";
        }
    }

    if (extraOpt) {
        if (hasQualitySlider) {
            extraOpt.innerHTML = `
                <div class="quality-slider-container form-group" style="margin-top: 15px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <label for="tool-modal-quality-slider" style="font-weight: 500;">Konvertierungs-Qualität (Qualitätswert):</label>
                        <span id="tool-modal-quality-val" style="font-weight: bold; color: var(--accent);">60</span>
                    </div>
                    <input type="range" id="tool-modal-quality-slider" min="10" max="100" value="60" step="1" style="width: 100%; margin-top: 5px;">
                    <div style="display: flex; justify-content: space-between; font-size: 10px; color: var(--text-muted); margin-top: 4px;">
                        <span>Schneller / Kleinere Datei (10)</span>
                        <span>Sehr hohe Qualität / Große Datei (100)</span>
                    </div>
                </div>
            `;
            extraOpt.style.display = "block";
            const slider = document.getElementById("tool-modal-quality-slider");
            const valText = document.getElementById("tool-modal-quality-val");
            if (slider && valText) {
                // Initialen Wert setzen
                updateQualityIndicator(slider.value, "tool-modal-quality-val");
                slider.addEventListener("input", () => {
                    updateQualityIndicator(slider.value, "tool-modal-quality-val");
                });
            }
        } else if (toolType === "tool_manual_sync") {
            extraOpt.innerHTML = `
                <div class="form-group" style="margin-top: 15px;">
                    <label style="font-weight: 500;">Kategorie wählen:</label>
                    <select id="tool-modal-sync-category" class="form-select inline-style-40"></select>
                </div>
                <div class="form-group" style="margin-top: 15px;">
                    <label style="font-weight: 500;">Speicherziele aktivieren:</label>
                    <div id="tool-modal-sync-targets" style="display: flex; flex-direction: column; gap: 8px; margin-top: 5px;"></div>
                </div>
            `;
            extraOpt.style.display = "block";

            const catSelect = document.getElementById("tool-modal-sync-category");
            if (currentSettings && currentSettings.sync_categories) {
                currentSettings.sync_categories.forEach(c => {
                    const opt = document.createElement("option");
                    opt.value = c.id;
                    opt.textContent = c.name;
                    catSelect.appendChild(opt);
                });
            }

            const targetsDiv = document.getElementById("tool-modal-sync-targets");
            if (currentSettings && currentSettings.storage_targets) {
                currentSettings.storage_targets.forEach(t => {
                    if (t.enabled === false) return;

                    const label = document.createElement("label");
                    label.className = "checkbox-container";

                    const input = document.createElement("input");
                    input.type = "checkbox";
                    input.id = `tool-sync-target-${t.id}`;
                    input.value = t.id;
                    input.checked = true;

                    const span = document.createElement("span");
                    span.className = "checkmark";

                    label.appendChild(input);
                    label.appendChild(span);
                    label.appendChild(document.createTextNode(" " + (t.name || t.id)));

                    targetsDiv.appendChild(label);
                });
            }
        } else {
            extraOpt.innerHTML = "";
            extraOpt.style.display = "none";
        }
    }

    if (modal) modal.classList.add("active");
}

function openProfilesModal() {
    const modal = document.getElementById("modal-profiles");
    if (modal) {
        modal.classList.add("active");
        loadProfilesInModal();
    }
}

async function loadProfilesInModal() {
    const container = document.getElementById("profiles-list-container");
    if (!container) return;

    container.innerHTML = `<div style="color:var(--text-muted); font-size:13px; padding:10px; text-align:center;">Lade Profile...</div>`;

    try {
        const res = await fetch("/api/profiles");
        const data = await res.json();

        if (!data.profiles || data.profiles.length === 0) {
            container.innerHTML = `<div style="color:var(--text-muted); font-size:13px; padding:20px; text-align:center;">Keine gespeicherten Profile gefunden.</div>`;
            return;
        }

        // Sortieren
        data.profiles.sort((a, b) => {
            const nameA = a.data.show_name || a.filename;
            const nameB = b.data.show_name || b.filename;
            return nameA.localeCompare(nameB);
        });

        let html = "";
        data.profiles.forEach(p => {
            const displayName = p.data.show_name || p.filename.replace(".json", "");
            const info = `ID: ${p.data.show_id || 'N/A'} | Provider: ${p.data.provider || 'N/A'}`;
            html += `
                <div class="profile-card" style="display: flex; justify-content: space-between; align-items: center; padding: 12px; background: rgba(255,255,255,0.02); border: 1px solid var(--border-glass); border-radius: 6px; gap: 10px;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="font-weight: 600; color: var(--text-main); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${displayName}</div>
                        <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${info}</div>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-secondary btn-sm" onclick="loadProfileFromModal('${p.filename.replace(/'/g, "\\'")}', '${displayName.replace(/'/g, "\\'")}', ${p.data.show_id || null}, '${p.data.provider || ''}')" title="Auf Startseite laden" style="padding: 4px 8px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-folder-open" style="height:12px; width:12px;"><path d="m6 14 1.45-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2"/></svg>Laden
                        </button>
                        <button class="btn btn-danger btn-sm" onclick="deleteProfileFromModal('${p.filename.replace(/'/g, "\\'")}', '${displayName.replace(/'/g, "\\'")}')" title="Profil löschen" style="padding: 4px 8px; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;">
                            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2" style="height:12px; width:12px;"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
                        </button>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    } catch(err) {
        console.error("Fehler beim Laden der Profile im Modal:", err);
        container.innerHTML = `<div style="color:var(--danger); font-size:13px; padding:10px; text-align:center;">Fehler beim Laden der Profile.</div>`;
    }
}

async function deleteProfileFromModal(filename, displayName) {
    if (!confirm(`Möchtest du das Profil für "${displayName}" wirklich löschen?`)) return;

    try {
        const response = await fetch("/api/profiles", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "delete", filename: filename })
        });
        const data = await response.json();
        if (data.status === "success") {
            loadProfilesInModal();
            // Haupt-Dropdown ebenfalls aktualisieren falls vorhanden
            if (typeof populateLocalProfilesDropdown === "function") {
                populateLocalProfilesDropdown();
            }
        } else {
            alert("Fehler beim Löschen des Profils.");
        }
    } catch (e) {
        console.error("Fehler beim Löschen des Profils:", e);
    }
}

function loadProfileFromModal(filename, displayName, showId, provider) {
    // Schließe Modal
    const modal = document.getElementById("modal-profiles");
    if (modal) modal.classList.remove("active");

    // Wechsle zur Startseite
    const homeBtn = document.getElementById("master-btn-home");
    if (homeBtn) homeBtn.click();

    // Lade Show mit selectShow
    const showObj = {
        id: showId || "",
        provider: provider || "tmdb",
        name: displayName || "",
        year: "",
        plot: "",
        poster: ""
    };
    selectShow(showObj);
}

// Global registrieren, damit Inline-onclicks funktionieren
window.loadProfileFromModal = loadProfileFromModal;
window.deleteProfileFromModal = deleteProfileFromModal;

function showMergeConfirmModal(source, target) {
    return new Promise((resolve) => {
        const modal = document.getElementById("modal-confirm-merge");
        const textEl = document.getElementById("confirm-merge-text");
        const btnCancel = document.getElementById("btn-cancel-merge");
        const btnClose = document.getElementById("close-modal-confirm-merge");
        const btnConfirm = document.getElementById("btn-confirm-merge-execute");
        const skipCb = document.getElementById("confirm-merge-skip-cb");

        if (!modal || !textEl || !btnCancel || !btnConfirm) {
            resolve(confirm(`Möchtest du den Ordner "${source}" in den Ordner "${target}" verschieben und mit ihm zusammenführen?`));
            return;
        }

        textEl.textContent = `Möchtest du den Ordner "${source}" in den Ordner "${target}" verschieben und mit ihm zusammenführen?`;
        if (skipCb) skipCb.checked = false;

        modal.classList.add("active");

        const cleanup = (result) => {
            modal.classList.remove("active");
            btnCancel.removeEventListener("click", onCancel);
            if (btnClose) btnClose.removeEventListener("click", onCancel);
            btnConfirm.removeEventListener("click", onConfirm);

            if (result && skipCb && skipCb.checked) {
                localStorage.setItem("skipMergeConfirm", "true");
            }

            resolve(result);
        };

        function onCancel() {
            cleanup(false);
        }

        function onConfirm() {
            cleanup(true);
        }

        btnCancel.addEventListener("click", onCancel);
        if (btnClose) btnClose.addEventListener("click", onCancel);
        btnConfirm.addEventListener("click", onConfirm);
    });
}

async function mergeProjects(source, target) {
    appendConsoleLog(`[System]: Führe Ordner zusammen: "${source}" -> "${target}"...`);
    try {
        const response = await fetch("/api/merge-projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ source: source, target: target })
        });
        const data = await response.json();
        if (data.status === "success") {
            appendConsoleLog(`Ordner erfolgreich zusammengeführt.`);
            if (typeof loadStatus === "function") {
                await loadStatus();
            }
            if (currentProject === source) {
                selectProject(target);
            } else if (currentProject === target) {
                scanProject(target);
            }
        } else {
            appendConsoleLog(`❌ Fehler beim Zusammenführen: ${data.error || "Unbekannter Fehler"}`);
            alert(`Fehler beim Zusammenführen: ${data.error || "Unbekannter Fehler"}`);
        }
    } catch (e) {
        console.error("Error merging projects:", e);
        appendConsoleLog(`❌ Fehler: ${e.message}`);
        alert(`Fehler: ${e.message}`);
    }
}

// Initialize Reset Button
document.addEventListener("DOMContentLoaded", () => {
    const btnResetMerge = document.getElementById("btn-reset-merge-confirm");
    if (btnResetMerge) {
        btnResetMerge.addEventListener("click", () => {
            localStorage.removeItem("skipMergeConfirm");
            alert("Bestätigungs-Dialog beim Zusammenführen von Ordnern wurde erfolgreich reaktiviert!");
        });
    }
});


window.clearSelectedShow = function() {
    selectedShow = null;
    window.selectedShow = null;
    selectShowRequestId++;
    detectExistingSeriesRequestId++;
    currentShowProfileAutoH265 = null;
    const panel = document.getElementById("selected-show-panel");
    if (panel) panel.classList.add("hidden");

    const clearBtn = document.getElementById("btn-clear-profile-selection");
    if (clearBtn) clearBtn.classList.add("hidden");

    const localProfileSelect = document.getElementById("series-local-profile-select");
    if (localProfileSelect) localProfileSelect.value = "";

    const overrideInput = document.getElementById("series-nas-folder-override");
    if (overrideInput) {
        overrideInput.value = "";
        window.nasFolderSelected = "";
    }

    const matchingContainer = document.getElementById("matching-panel-container");
    if (matchingContainer) matchingContainer.innerHTML = "";

    const execPanel = document.getElementById("series-execution-panel");
    if (execPanel) execPanel.classList.add("hidden");

    const seriesNfoTitle = document.getElementById("series-nfo-title");
    const seriesNfoYear = document.getElementById("series-nfo-year");
    const seriesNfoPlot = document.getElementById("series-nfo-plot");
    if (seriesNfoTitle) seriesNfoTitle.value = "";
    if (seriesNfoYear) seriesNfoYear.value = "";
    if (seriesNfoPlot) seriesNfoPlot.value = "";
    setSeriesCollectionsState([], { asBaseline: true });

    fetchNasSeasons();
};

window.clearNasOverride = function() {
    const overrideInput = document.getElementById("series-nas-folder-override");
    if (overrideInput && selectedShow) {
        overrideInput.value = cleanSeriesName(selectedShow.name);
        window.nasFolderSelected = ""; // Clear polluted saved state
        window.disableNasFuzzyMatch = true; // Prevent backend from re-matching the wrong folder

        // Visual flash to indicate reset
        overrideInput.classList.remove("highlight-match-flash");
        void overrideInput.offsetWidth;
        overrideInput.classList.add("highlight-match-flash");
        setTimeout(() => {
            overrideInput.classList.remove("highlight-match-flash");
        }, 1500);

        // Re-fetch NAS info and reset duplicates
        fetchNasSeasons();

        // If we are currently showing episodes, we must re-trigger match to clear duplicate warnings
        const execPanel = document.getElementById("series-execution-panel");
        if (execPanel && !execPanel.classList.contains("hidden")) {
            const btn = document.getElementById("btn-fetch-episodes");
            if (btn) btn.click();
        }
    }
};

// ==========================================
// Docker Trash & Quarantine Management
// ==========================================

let trashCleanupInterval = null;
let trashCleanupStartedAt = null;

async function loadTrashStats() {
    const statsTextEl = document.getElementById("trash-stats-text");
    if (!statsTextEl) return;

    try {
        const response = await fetch("/api/system/trash/stats");
        if (response.ok) {
            const data = await response.json();
            if (data.error) {
                statsTextEl.innerHTML = `<span class="text-danger">Fehler: ${data.error}</span>`;
                return;
            }
            const sizeMB = (data.bytes / (1024 * 1024)).toFixed(2);
            statsTextEl.textContent = `${data.count} Dateien (${sizeMB} MB) in der Quarantäne.`;
        } else {
            statsTextEl.textContent = "Fehler beim Laden der Quarantäne-Statistiken.";
        }
    } catch (error) {
        console.error("Error loading trash stats:", error);
        statsTextEl.textContent = "Fehler beim Laden der Quarantäne-Statistiken.";
    }
}

async function probeTrash() {
    const btnProbe = document.getElementById("btn-trash-probe");
    const previewListEl = document.getElementById("trash-preview-list");
    const retentionInput = document.getElementById("settings-trash-retention-days");
    const modal = document.getElementById("modal-trash-preview");

    if (btnProbe) {
        btnProbe.disabled = true;
        btnProbe.innerHTML = '<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2" style="animation: spin 1s linear infinite; height: 12px; width: 12px;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>Prüfe...</span>';
    }

    const val = parseInt(retentionInput?.value, 10);
    const retentionDays = isNaN(val) ? 7 : val;

    try {
        const response = await fetch("/api/system/trash/cleanup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dry_run: true, retention_days: retentionDays })
        });

        if (response.ok) {
            const data = await response.json();
            if (data.deleted && data.deleted.length > 0) {
                previewListEl.textContent = data.deleted.join("\n");
                document.getElementById("btn-trash-preview-confirm").disabled = false;
            } else {
                previewListEl.textContent = "Keine abgelaufenen Elemente gefunden.";
                document.getElementById("btn-trash-preview-confirm").disabled = true;
            }
            if (modal) modal.classList.add("active");
        } else {
            const data = await response.json();
            alert("Fehler bei der Papierkorb-Prüfung: " + (data.error || response.statusText));
        }
    } catch (error) {
        console.error("Error probing trash:", error);
        alert("Error probing trash: " + error.message);
    } finally {
        if (btnProbe) {
            btnProbe.disabled = false;
            btnProbe.innerHTML = '<span style="display:inline-flex; align-items:center; gap:4px;"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search" style="height:12px; width:12px;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>Prüfen</span>';
        }
    }
}

async function triggerTrashCleanup() {
    const retentionInput = document.getElementById("settings-trash-retention-days");
    const val = parseInt(retentionInput?.value, 10);
    const retentionDays = isNaN(val) ? 7 : val;

    try {
        const response = await fetch("/api/system/trash/cleanup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dry_run: false, retention_days: retentionDays })
        });

        if (response.status === 409) {
            alert("Ein Bereinigungslauf ist bereits aktiv.");
            return;
        }

        if (response.ok) {
            // Start polling
            const progressDiv = document.getElementById("trash-cleanup-progress");
            if (progressDiv) progressDiv.classList.remove("hidden");

            const btnCleanup = document.getElementById("btn-trash-cleanup");
            if (btnCleanup) btnCleanup.disabled = true;

            document.getElementById("trash-cleanup-progress-bar").style.width = "0%";
            document.getElementById("trash-cleanup-status-info").textContent = "Löschvorgang gestartet...";

            trashCleanupStartedAt = Date.now();
            document.getElementById("trash-stuck-warning").classList.add("hidden");

            if (trashCleanupInterval) clearInterval(trashCleanupInterval);
            trashCleanupInterval = setInterval(pollTrashCleanupStatus, 2000);
        } else {
            const data = await response.json();
            alert("Fehler beim Starten der Bereinigung: " + (data.error || response.statusText));
        }
    } catch (error) {
        console.error("Error starting trash cleanup:", error);
        alert("Error starting trash cleanup: " + error.message);
    }
}

async function pollTrashCleanupStatus() {
    try {
        const response = await fetch("/api/system/trash/cleanup-status");
        if (response.ok) {
            const status = await response.json();

            // Stuck warning check (after 5 minutes = 300 seconds)
            if (status.running) {
                const elapsedSeconds = (Date.now() - trashCleanupStartedAt) / 1000;
                if (elapsedSeconds > 300) {
                    document.getElementById("trash-stuck-warning").classList.remove("hidden");
                } else {
                    document.getElementById("trash-stuck-warning").classList.add("hidden");
                }

                // Show simple progress indicator
                document.getElementById("trash-cleanup-progress-bar").style.width = "50%";
                document.getElementById("trash-cleanup-status-info").textContent = `${status.deleted_count || 0} Elemente gelöscht...`;
            } else {
                // Done
                clearInterval(trashCleanupInterval);
                trashCleanupInterval = null;

                document.getElementById("trash-cleanup-progress-bar").style.width = "100%";
                document.getElementById("trash-cleanup-status-info").textContent = `Fertig. ${status.deleted_count} gelöscht.`;

                if (status.last_error) {
                    alert("Bereinigung abgeschlossen mit Fehlern: " + status.last_error);
                }

                setTimeout(() => {
                    document.getElementById("trash-cleanup-progress").classList.add("hidden");
                    const btnCleanup = document.getElementById("btn-trash-cleanup");
                    if (btnCleanup) btnCleanup.disabled = false;
                }, 4000);

                loadTrashStats();
            }
        }
    } catch (error) {
        console.error("Error polling trash cleanup status:", error);
    }
}

// Bind Trash Events
document.addEventListener("DOMContentLoaded", () => {
    const btnProbe = document.getElementById("btn-trash-probe");
    const btnCleanup = document.getElementById("btn-trash-cleanup");
    const modal = document.getElementById("modal-trash-preview");

    if (btnProbe) btnProbe.addEventListener("click", probeTrash);
    if (btnCleanup) {
        btnCleanup.addEventListener("click", () => {
            if (confirm("Möchtest du alle abgelaufenen Elemente in der Quarantäne wirklich endgültig löschen? Dieser Vorgang kann nicht rückgängig gemacht werden.")) {
                triggerTrashCleanup();
            }
        });
    }

    // Close Modal Bindings
    const closeModal = () => { if (modal) modal.classList.remove("active"); };
    document.getElementById("close-modal-trash-preview")?.addEventListener("click", closeModal);
    document.getElementById("btn-trash-preview-cancel")?.addEventListener("click", closeModal);
    document.getElementById("btn-trash-preview-confirm")?.addEventListener("click", () => {
        closeModal();
        triggerTrashCleanup();
    });
});

// Dashboard Widget Visibility Management
function applyDashboardWidgetsSichtbarkeit() {
    // Widgets sind jetzt fest in die jeweiligen Views integriert und nicht mehr ausblendbar.
}

async function saveDashboardWidgetSichtbarkeit(key, enabled) {
    // Sichtbarkeits-Einstellungen werden nicht mehr verwendet.
}

// Bind Dashboard Customize Events (No-Op, da Widgets fest integriert)
document.addEventListener("DOMContentLoaded", () => {
    // Events fuer Customization Panel entfallen
});


// --- NFO Agent Dedicated Modal Controller ---
let nfoAgentCurrentPath = null;
let nfoAgentScanData = null;
let nfoAgentLogInterval = null;

let nfoAgentProfileId = "";
let nfoAgentProfileProvider = "";
let nfoAgentFieldSources = {};
let nfoAgentEditContext = { originMode: "full", mode: "full", episodeFile: "", seasonName: "" };
let nfoAgentHasRenderedMainNfo = false;
let nfoAgentMovieEditor = null;
let nfoAgentMovieModeActive = false;

const NFO_AGENT_SOURCE_LABELS = {
    existing_nfo: "aus vorhandener NFO",
    metadata_provider: "vom Metadatendienst",
    manual: "manuell",
    profile: "aus Serienprofil",
    missing: "Noch keine Angabe",
    metadata_provider_missing: "Metadatensuche liefert keine Angabe"
};

function ensureNfoAgentMovieEditor() {
    const container = document.getElementById("nfo-agent-movie-editor");
    if (!container || typeof container.appendChild !== "function" || typeof renderNfoEditor !== "function") {
        return null;
    }
    if (!nfoAgentMovieEditor || nfoAgentMovieEditor.container !== container) {
        nfoAgentMovieEditor = renderNfoEditor(
            container,
            { title: "", year: "", plot: "", fsk: "", genre: [] },
            (values, changedField) => {
                if (changedField) {
                    const normalized = changedField === "genres" ? "genre" : changedField;
                    nfoAgentFieldSources[normalized] = "manual";
                    const label = document.getElementById(`nfo-agent-${normalized}-source`);
                    if (label) label.textContent = NFO_AGENT_SOURCE_LABELS.manual;
                }
                updateNfoAgentCompletenessWarning();
            },
            {
                idPrefix: "nfo-agent-movie",
                titleLabel: "Filmtitel (movie.nfo)",
                showSourceBadges: true
            }
        );
        Object.entries(nfoAgentFieldSources).forEach(([field, src]) => {
            const normalized = field === "genres" ? "genre" : field;
            const labelText = NFO_AGENT_SOURCE_LABELS[src || "missing"] || "Noch keine Angabe";
            nfoAgentMovieEditor.setFieldSource(normalized, labelText);
        });
    }
    return nfoAgentMovieEditor;
}

function setNfoAgentFieldSource(field, source) {
    const normalized = field === "genres" ? "genre" : field;
    const resolvedSource = source || "missing";
    nfoAgentFieldSources[normalized] = resolvedSource;
    const labelText = NFO_AGENT_SOURCE_LABELS[resolvedSource] || "Noch keine Angabe";
    const label = document.getElementById(`nfo-agent-${normalized}-source`);
    if (label) label.textContent = labelText;
    if (nfoAgentMovieEditor && typeof nfoAgentMovieEditor.setFieldSource === "function") {
        nfoAgentMovieEditor.setFieldSource(normalized, labelText);
    }
}
const setNfoAgentSource = setNfoAgentFieldSource;

function getNfoAgentMainFieldValues(mediaType) {
    if (mediaType === "movie" && nfoAgentMovieEditor && nfoAgentMovieModeActive) {
        const vals = nfoAgentMovieEditor.getValues();
        const genreList = Array.isArray(vals.genres) ? vals.genres : (Array.isArray(vals.genre) ? vals.genre : []);
        return {
            title: (vals.title || "").trim(),
            year: (vals.year || "").trim(),
            plot: (vals.plot || "").trim(),
            genres: genreList,
            fsk: vals.fsk || ""
        };
    }
    return {
        title: (document.getElementById("nfo-agent-show-title")?.value || "").trim(),
        year: (document.getElementById("nfo-agent-show-year")?.value || "").trim(),
        plot: (document.getElementById("nfo-agent-show-plot")?.value || "").trim(),
        genres: (document.getElementById("nfo-agent-show-genres")?.value || "")
            .split(/[,;]/)
            .map(value => value.trim())
            .filter(Boolean),
        fsk: document.getElementById("nfo-agent-show-fsk")?.value || ""
    };
}

function applyFskLookupAnchorSafe(anchorEl, rawTitle, rawYear = "") {
    if (!anchorEl) return "";
    if (typeof syncFskLookupAnchor === "function") {
        return syncFskLookupAnchor(anchorEl, rawTitle, rawYear);
    }
    let titleText = String(rawTitle ?? "").replace(/\s+/g, " ").trim();
    let yearText = String(rawYear ?? "").trim();
    const trailingYear = titleText.match(/^(.*?)\s*\((\d{4})\)\s*$/);
    if (trailingYear && trailingYear[1].trim()) {
        titleText = trailingYear[1].trim();
        if (!/^\d{4}$/.test(yearText)) yearText = trailingYear[2];
    }
    const validYear = /^\d{4}$/.test(yearText) ? yearText : "";
    if (!titleText) {
        anchorEl.href = "#";
        anchorEl.title = "";
        anchorEl.setAttribute?.("href", "#");
        anchorEl.removeAttribute?.("aria-label");
        anchorEl.removeAttribute?.("title");
        anchorEl.classList?.add?.("hidden");
        return "";
    }
    const query = validYear ? `${titleText} ${validYear} FSK` : `${titleText} FSK`;
    const url = `https://www.google.com/search?${new URLSearchParams({ q: query }).toString()}`;
    anchorEl.href = url;
    anchorEl.target = "_blank";
    anchorEl.rel = "noopener noreferrer";
    anchorEl.setAttribute?.("href", url);
    anchorEl.setAttribute?.("target", "_blank");
    anchorEl.setAttribute?.("rel", "noopener noreferrer");
    const subjectLabel = validYear ? `${titleText} (${validYear})` : titleText;
    anchorEl.setAttribute?.("aria-label", `FSK suchen für „${subjectLabel}“ (öffnet neuen Tab)`);
    anchorEl.title = `Google-Suche öffnen: ${query}`;
    anchorEl.classList?.remove?.("hidden");
    return url;
}

function syncSeriesNfoAgentFskLookupLink() {
    const showLinkEl = document.getElementById("nfo-agent-show-fsk-lookup");
    const episodesLinkEl = document.getElementById("nfo-agent-episodes-fsk-lookup");
    const mediaType = document.getElementById("nfo-agent-media-type")?.value || "tvshow";
    const searchTitle = (document.getElementById("nfo-agent-search-title")?.value || "").trim();

    if (mediaType === "movie" && nfoAgentMovieModeActive && nfoAgentMovieEditor?.elements?.fskLookupLink) {
        const movieVals = nfoAgentMovieEditor.getValues();
        const movieTitle = (movieVals.title || "").trim();
        const movieYear = (movieVals.year || "").trim();
        applyFskLookupAnchorSafe(nfoAgentMovieEditor.elements.fskLookupLink, movieTitle || searchTitle, movieYear);
    }

    const showTitle = (document.getElementById("nfo-agent-show-title")?.value || "").trim();
    const showYear = (document.getElementById("nfo-agent-show-year")?.value || "").trim();
    const effectiveShowTitle = mediaType === "tvshow" ? (showTitle || searchTitle) : "";
    const url = showLinkEl ? applyFskLookupAnchorSafe(showLinkEl, effectiveShowTitle, showYear) : "";

    if (episodesLinkEl) {
        const mode = nfoAgentEditContext?.mode || "full";
        const showEpisodeSectionLink = mediaType === "tvshow" && (mode === "episode" || mode === "season");
        applyFskLookupAnchorSafe(episodesLinkEl, showEpisodeSectionLink ? effectiveShowTitle : "", showYear);
    }
    return url;
}

function updateNfoAgentCompletenessWarning() {
    syncSeriesNfoAgentFskLookupLink();
    const mediaType = document.getElementById("nfo-agent-media-type")?.value;
    const mode = nfoAgentEditContext.mode;
    // Only fields the current mode actually shows and submits count as missing.
    const includeMainFields = mediaType !== "tvshow" || mode === "series" || mode === "full";
    const missing = [];

    if (includeMainFields) {
        const mainValues = getNfoAgentMainFieldValues(mediaType);
        [
            ["Titel", mainValues.title],
            ["Jahr", mainValues.year],
            ["Plot", mainValues.plot],
            ["Genre", (mainValues.genres || []).join(", ")],
            ["FSK", mainValues.fsk]
        ].forEach(([label, value]) => {
            if (!String(value || "").trim()) missing.push(label);
        });
    }

    if (mediaType === "tvshow" && mode !== "series") {
        document.querySelectorAll("#nfo-agent-episodes-list .nfo-episode-row").forEach((row) => {
            if (row.style.display === "none") return;
            const mappingSelect = row.querySelector(".nfo-agent-ep-mapping-select");
            if (mappingSelect && mappingSelect.value === "skip") return;
            const episodeValues = [
                row.querySelector(".nfo-agent-ep-override-title")?.value,
                row.querySelector(".nfo-agent-ep-override-plot")?.value,
                row.querySelector(".nfo-agent-ep-override-fsk")?.value
            ];
            if (!episodeValues.every((value) => String(value || "").trim())) {
                missing.push(row.getAttribute("data-file") || "Folge");
            }
        });
    }

    const submit = document.getElementById("btn-nfo-agent-submit");
    const status = document.getElementById("nfo-agent-main-nfo-current-status");
    if (!submit) return missing;

    if (missing.length === 0) {
        submit.textContent = "Metadaten übernehmen";
        if (includeMainFields && status && !["missing", "unreadable"].includes(status.dataset.nfoState || "")) {
            status.textContent = "Metadaten vollständig";
            status.className = "nfo-agent-status nfo-agent-status-success";
        }
    } else {
        submit.textContent = "Trotz unvollständiger Metadaten fortfahren";
        if (includeMainFields && status && !["missing", "unreadable"].includes(status.dataset.nfoState || "")) {
            status.textContent = "Metadaten unvollständig";
            status.className = "nfo-agent-status nfo-agent-status-warning";
        }
    }
    return missing;
}

function normalizeProvider(prov) {
    if (!prov) return "";
    let p = prov.toLowerCase();
    if (p === "tmdb") {
        const type = document.getElementById("nfo-agent-media-type").value;
        return type === "movie" ? "tmdb_movie" : "tmdb_tv";
    }
    if (p === "tmdb_tv_en") return "tmdb_tv";
    return p;
}

let wasFskModalOpenForNfoAgent = false;
let nfoAgentJobSuccess = false;
let nfoAgentJobErrorMsg = null;

function getEpisodeContextKey(file) {
    const basename = String(file || "").split(/[\\/]/).pop() || "";
    return basename.replace(/\.(?:nfo|mkv|mp4|avi|webm|mov)$/i, "").toLowerCase();
}

function episodeContextMatches(file, requestedFile) {
    return Boolean(requestedFile) && getEpisodeContextKey(file) === getEpisodeContextKey(requestedFile);
}

function getEpisodeEditTitle(file) {
    const basename = String(file || "").split(/[\\/]/).pop() || "";
    const match = basename.match(/S(\d+)E(\d+)/i);
    if (match) {
        return `Folge S${match[1].padStart(2, "0")}E${match[2].padStart(2, "0")} bearbeiten`;
    }
    return `Folge ${basename.replace(/\.[^.]+$/, "") || "bearbeiten"}`.trim();
}

function getSeasonEditTitle() {
    const seasonName = nfoAgentEditContext.seasonName || "Staffel";
    return `${seasonName} bearbeiten`;
}

function applyNfoAgentEditMode() {
    const mediaType = document.getElementById("nfo-agent-media-type")?.value;
    const modeBar = document.getElementById("nfo-agent-edit-mode-bar");
    const modeTitle = document.getElementById("nfo-agent-edit-mode-title");
    const wholeSeriesBtn = document.getElementById("btn-nfo-agent-edit-whole-series");
    const backBtn = document.getElementById("btn-nfo-agent-edit-back");
    const mainSection = document.getElementById("nfo-agent-main-nfo-section");
    const detailsSection = document.getElementById("nfo-agent-details-container");
    const episodesSection = document.getElementById("nfo-agent-episodes-section");

    if (mediaType !== "tvshow") {
        if (modeBar) modeBar.style.display = "none";
        if (detailsSection) detailsSection.style.display = "block";
        syncNfoAgentCollectionsVisibility();
        updateNfoAgentCompletenessWarning();
        return;
    }

    const mode = nfoAgentEditContext.mode;
    if (modeBar) modeBar.style.display = "flex";
    if (modeTitle) {
        modeTitle.textContent = mode === "series"
            ? "Serien-NFO bearbeiten"
            : (mode === "episode"
                ? getEpisodeEditTitle(nfoAgentEditContext.episodeFile)
                : (mode === "season" ? getSeasonEditTitle() : "Ganze Serie bearbeiten"));
    }
    if (wholeSeriesBtn) wholeSeriesBtn.style.display = mode === "full" ? "none" : "inline-flex";
    // Direct whole-series entry has no previous view to return to.
    const cameFromNarrowerView = nfoAgentEditContext.originMode !== "full";
    if (backBtn) backBtn.style.display = mode === "full" && cameFromNarrowerView ? "inline-flex" : "none";

    const showMainEditor = mode === "series" || mode === "full";
    const showEpisodes = mode !== "series";
    if (mainSection) mainSection.style.display = showMainEditor && nfoAgentHasRenderedMainNfo ? "block" : "none";
    if (detailsSection) detailsSection.style.display = showMainEditor ? "block" : "none";
    if (episodesSection) episodesSection.style.display = showEpisodes ? "block" : "none";
    syncNfoAgentCollectionsVisibility();

    const rows = document.querySelectorAll("#nfo-agent-episodes-list .nfo-episode-row");
    rows.forEach(row => {
        const isFocusedEpisode = episodeContextMatches(row.getAttribute("data-file"), nfoAgentEditContext.episodeFile);
        row.style.display = mode === "episode" && !isFocusedEpisode ? "none" : "flex";
        if (mode === "episode" && isFocusedEpisode) {
            const select = row.querySelector(".nfo-agent-ep-mapping-select");
            const overrideContainer = row.querySelector(".nfo-agent-ep-override-container");
            const defaultMapping = row.getAttribute("data-default-mapping");
            if (select && select.value === "skip" && defaultMapping && defaultMapping !== "skip") {
                select.value = defaultMapping;
            }
            if (overrideContainer) overrideContainer.style.display = "flex";
            if (typeof row.scrollIntoView === "function") {
                row.scrollIntoView({ block: "nearest" });
            }
        }
    });
    document.querySelectorAll("#nfo-agent-episodes-list .nfo-agent-season-nfo-row").forEach(row => {
        row.style.display = mode === "season" || mode === "full" ? "flex" : "none";
    });

    // After the row visibility is final: recompute the submit label for this mode.
    updateNfoAgentCompletenessWarning();
}

function setNfoAgentEditMode(mode) {
    nfoAgentEditContext.mode = mode;
    applyNfoAgentEditMode();
}

function openNfoAgentModal(path, options = {}) {
    if (!path) {
        alert("Bitte gib einen Pfad an.");
        return;
    }

    wasFskModalOpenForNfoAgent = false;
    nfoAgentJobSuccess = false;
    nfoAgentJobErrorMsg = null;
    const requestedMode = ["series", "season", "episode", "full"].includes(options.mode) ? options.mode : "full";
    const pathBasename = String(path).split(/[\\/]/).filter(Boolean).pop() || "";
    nfoAgentEditContext = {
        originMode: requestedMode,
        mode: requestedMode,
        episodeFile: options.episodeFile || "",
        seasonName: options.seasonName || pathBasename
    };

    const fskModal = document.getElementById("modal-fsk-batch-preview");
    if (fskModal && fskModal.classList.contains("active")) {
        wasFskModalOpenForNfoAgent = true;
        fskModal.classList.remove("active");
        fskModal.classList.add("hidden");
    }

    nfoAgentCurrentPath = path;
    const modal = document.getElementById("modal-nfo-agent");
    if (!modal) return;

    // Clear / reset UI
    nfoAgentHasRenderedMainNfo = false;
    modal.classList.add("active");
    modal.classList.remove("hidden");
    document.getElementById("nfo-agent-current-path").textContent = path;
    document.getElementById("nfo-agent-search-title").value = "";
    document.getElementById("nfo-agent-metadata-id").value = "";
    document.getElementById("nfo-agent-show-title").value = "";
    document.getElementById("nfo-agent-show-year").value = "";
    document.getElementById("nfo-agent-show-plot").value = "";
    const genresInput = document.getElementById("nfo-agent-show-genres");
    if (genresInput) genresInput.value = "";
    const fskSelect = document.getElementById("nfo-agent-show-fsk");
    if (fskSelect) fskSelect.value = "";
    nfoAgentMovieModeActive = false;
    document.getElementById("nfo-agent-series-fields")?.classList?.remove("hidden");
    document.getElementById("nfo-agent-movie-editor")?.classList?.add("hidden");
    if (nfoAgentMovieEditor) {
        nfoAgentMovieEditor.setValues({ title: "", year: "", plot: "", fsk: "", genre: [] });
        nfoAgentMovieEditor.clearFieldSources();
    }
    setNfoAgentCollectionsState([], { asBaseline: true });
    if (nfoAgentCollectionsPicker && typeof nfoAgentCollectionsPicker.setMatchContext === "function") {
        nfoAgentCollectionsPicker.setMatchContext(null);
    }
    syncNfoAgentCollectionsVisibility();
    syncSeriesNfoAgentFskLookupLink();
    nfoAgentFieldSources = {};
    ["title", "year", "plot", "genre", "fsk"].forEach(field => setNfoAgentFieldSource(field, "missing"));
    const overwriteInput = document.getElementById("nfo-agent-overwrite-nfo");
    if (overwriteInput) overwriteInput.checked = false;
    document.getElementById("nfo-agent-main-nfo-status").innerHTML = "";
    document.getElementById("nfo-agent-main-nfo-section").style.display = "none";
    document.getElementById("nfo-agent-edit-mode-bar").style.display = "none";
    document.getElementById("nfo-agent-episodes-list").innerHTML = "";
    document.getElementById("nfo-agent-log-container").style.display = "none";
    document.getElementById("nfo-agent-log-container").textContent = "";
    document.getElementById("btn-nfo-agent-submit").disabled = false;
    document.getElementById("btn-nfo-agent-submit").style.opacity = "1";
    document.getElementById("btn-nfo-agent-submit").style.display = "inline-flex";
    const doneBtnReset = document.getElementById("btn-nfo-agent-done");
    if (doneBtnReset) doneBtnReset.style.display = "none";

    // Stop any lingering job poll and reset the log stream from a previous run
    if (nfoAgentLogInterval) clearInterval(nfoAgentLogInterval);
    const logReset = document.getElementById("nfo-agent-log-container");
    if (logReset) { logReset.style.display = "none"; logReset.textContent = ""; }

    // Reset search results list container and advanced details block
    const resultsContainer = document.getElementById("nfo-agent-search-results");
    if (resultsContainer) {
        resultsContainer.innerHTML = "";
        resultsContainer.style.display = "none";
    }
    const advancedDetails = document.getElementById("nfo-agent-advanced-details");
    if (advancedDetails) {
        advancedDetails.removeAttribute("open");
    }

    nfoAgentProfileId = "";
    nfoAgentProfileProvider = "";

    // Call scan project to preload values
    const searchBtn = document.getElementById("btn-nfo-agent-search");
    if (searchBtn) {
        searchBtn.disabled = true;
        searchBtn.textContent = "Scanne...";
    }

    fetch(`/api/scan-project?project=${encodeURIComponent(path)}`)
        .then(res => res.json())
        .then(data => {
            if (data.error) {
                alert(`Fehler beim Scannen: ${data.error}`);
                return;
            }
            nfoAgentScanData = data;

            // Set type
            const mediaTypeSelect = document.getElementById("nfo-agent-media-type");
            mediaTypeSelect.value = data.type === "movie" ? "movie" : "tvshow";
            triggerNfoAgentMediaTypeChange();

            // Derive the season number from the folder name (e.g. "Staffel 2" -> 2) so the
            // episode dropdown options match the files in a season subfolder.
            const seasonBase = (path || "").split("/").filter(Boolean).pop() || "";
            const seasonMatch = seasonBase.match(/^(?:staffel|season)\s*(\d+)$|^s(\d+)$/i);
            if (seasonMatch) {
                const seasonNum = seasonMatch[1] || seasonMatch[2];
                if (seasonNum) document.getElementById("nfo-agent-season").value = parseInt(seasonNum, 10);
            }

            // Set search input to the suggested search name
            const titleInput = document.getElementById("nfo-agent-search-title");
            titleInput.value = data.suggested_search_name || "";

            // Populate backend-resolved ID/provider/name (priority: NFO -> Profile)
            if (data.metadata_provider) {
                const providerSelect = document.getElementById("nfo-agent-provider");
                if (providerSelect) {
                    const allowedProviders = data.type === "movie"
                        ? ["tmdb_movie", "ofdb", "manual"]
                        : ["tvdb", "tmdb_tv", "manual"];
                    providerSelect.value = allowedProviders.includes(data.metadata_provider)
                        ? data.metadata_provider
                        : "manual";
                    if (!providerSelect.value) {
                        providerSelect.value = "manual";
                    }
                }
            }
            if (data.metadata_id) {
                document.getElementById("nfo-agent-metadata-id").value = data.metadata_id;
            }
            if (data.type === "movie") {
                const editor = ensureNfoAgentMovieEditor();
                if (editor) {
                    editor.setValues({
                        title: data.metadata_name || "",
                        year: data.metadata_year || "",
                        plot: data.metadata_plot || "",
                        fsk: data.metadata_fsk || "",
                        genre: data.metadata_genres || []
                    });
                }
            } else {
                if (data.metadata_name) {
                    document.getElementById("nfo-agent-show-title").value = data.metadata_name;
                    document.getElementById("nfo-agent-show-year").value = data.metadata_year || "";
                    document.getElementById("nfo-agent-show-plot").value = data.metadata_plot || "";
                }
                if (genresInput) genresInput.value = (data.metadata_genres || []).join(", ");
                if (fskSelect) fskSelect.value = data.metadata_fsk || "";
            }
            const initialSource = data.metadata_source === "nfo" ? "existing_nfo" : (data.metadata_source || "missing");
            setNfoAgentCollectionsState(data.metadata_collections || [], { asBaseline: true });
            const scanPrefix = typeof data.detected_collection_prefix === "string" ? data.detected_collection_prefix.trim() : "";
            applyPickerMatchContextSafe(ensureNfoAgentCollectionsPicker(), data, { mediaType: data.type === "movie" ? "movie" : "tvshow", title: data.metadata_name || data.suggested_search_name || "", plot: data.metadata_plot || "", filename: pathBasename || "", fallbackPrefix: scanPrefix });
            syncNfoAgentCollectionsVisibility();
            setNfoAgentFieldSource("title", data.metadata_name ? initialSource : "missing");
            setNfoAgentFieldSource("year", data.metadata_year ? initialSource : "missing");
            setNfoAgentFieldSource("plot", data.metadata_plot ? initialSource : "missing");
            setNfoAgentFieldSource("genre", (data.metadata_genres || []).length ? initialSource : "missing");
            setNfoAgentFieldSource("fsk", data.metadata_fsk ? initialSource : "missing");
            updateNfoAgentCompletenessWarning();

            // Fetch series profile in background (only for badge comparison "Profil abweichend")
            const showNameQuery = data.metadata_name || data.project || "";
            if (data.type !== "movie" && showNameQuery) {
                fetch(`/api/profile?show_name=${encodeURIComponent(showNameQuery)}`)
                    .then(r => r.ok ? r.json() : null)
                    .then(prof => {
                        if (prof && !prof.error && prof.show_id) {
                            nfoAgentProfileId = prof.show_id;
                            nfoAgentProfileProvider = prof.provider || "";
                        }
                    })
                    .catch(err => {
                        console.error("Error fetching profile for verification:", err);
                    })
                    .finally(() => {
                        // Render files list
                        renderNfoAgentFiles(data);
                        // Trigger auto-search when project is scanned
                        if (titleInput.value) {
                            searchNfoAgentMetadata();
                        }
                    });
            } else {
                renderNfoAgentFiles(data);
                // Trigger auto-search when project is scanned
                if (titleInput.value) {
                    searchNfoAgentMetadata();
                }
            }
        })
        .catch(err => {
            console.error(err);
            alert("Fehler beim Scannen des Ordners.");
        })
        .finally(() => {
            if (searchBtn) {
                searchBtn.disabled = false;
                searchBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> Suchen`;
            }
        });
}

function triggerNfoAgentMediaTypeChange() {
    const type = document.getElementById("nfo-agent-media-type").value;
    const providerSelect = document.getElementById("nfo-agent-provider");
    const seasonContainer = document.getElementById("nfo-agent-season-container");
    const epSection = document.getElementById("nfo-agent-episodes-section");
    const modalTitle = document.getElementById("nfo-agent-modal-title");
    const searchLabel = document.getElementById("nfo-agent-search-label");
    const titleLabel = document.getElementById("nfo-agent-title-label");
    const titleLabelText = document.getElementById("nfo-agent-title-label-text");
    const filesHeading = document.getElementById("nfo-agent-files-heading");
    const detailsHeading = document.getElementById("nfo-agent-details-heading");
    const seriesFields = document.getElementById("nfo-agent-series-fields");
    const movieEditorContainer = document.getElementById("nfo-agent-movie-editor");

    // Clear and build options based on type
    providerSelect.innerHTML = "";
    if (type === "tvshow") {
        providerSelect.innerHTML = `
            <option value="tvdb">TVDB</option>
            <option value="tmdb_tv">TMDb Serie</option>
            <option value="manual">Manuell</option>
        `;
        nfoAgentMovieModeActive = false;
        seasonContainer.style.display = "block";
        epSection.style.display = "block";
        if (seriesFields) seriesFields.classList.remove("hidden");
        if (movieEditorContainer) movieEditorContainer.classList.add("hidden");
        if (modalTitle) modalTitle.textContent = "NFO Agent: Serien-Metadaten";
        if (searchLabel) searchLabel.textContent = "Name der Serie:";
        if (titleLabelText) titleLabelText.textContent = "Serientitel (tvshow.nfo):";
        else if (titleLabel) titleLabel.textContent = "Serientitel (tvshow.nfo):";
        if (detailsHeading) detailsHeading.textContent = "Serien-Metadaten";
        if (filesHeading) filesHeading.textContent = "Episoden-NFOs und Zuordnung";
    } else {
        providerSelect.innerHTML = `
            <option value="tmdb_movie">TMDb Film</option>
            <option value="ofdb">OFDb</option>
            <option value="manual">Manuell</option>
        `;
        seasonContainer.style.display = "none";
        epSection.style.display = "none";
        if (seriesFields) seriesFields.classList.add("hidden");
        if (movieEditorContainer) movieEditorContainer.classList.remove("hidden");
        if (modalTitle) modalTitle.textContent = "NFO Agent: Film-Metadaten";
        if (searchLabel) searchLabel.textContent = "Name des Films:";
        if (titleLabelText) titleLabelText.textContent = "Filmtitel (movie.nfo):";
        else if (titleLabel) titleLabel.textContent = "Filmtitel (movie.nfo):";
        if (detailsHeading) detailsHeading.textContent = "Film-Metadaten";
        const editor = ensureNfoAgentMovieEditor();
        nfoAgentMovieModeActive = Boolean(editor);
        if (editor) {
            Object.entries(nfoAgentFieldSources).forEach(([field, src]) => {
                const normalized = field === "genres" ? "genre" : field;
                const labelText = NFO_AGENT_SOURCE_LABELS[src || "missing"] || "Noch keine Angabe";
                editor.setFieldSource(normalized, labelText);
            });
        }
    }

    ensureNfoAgentCollectionsPicker();
    syncNfoAgentCollectionsVisibility();
    if (nfoAgentScanData) renderNfoAgentFiles(nfoAgentScanData);
    else updateNfoAgentCompletenessWarning();
}

function searchNfoAgentMetadata() {
    const title = document.getElementById("nfo-agent-search-title").value.trim();
    const type = document.getElementById("nfo-agent-media-type").value;
    const season = document.getElementById("nfo-agent-season").value;

    if (!title) {
        alert("Bitte gib einen Suchbegriff ein.");
        return;
    }

    const searchBtn = document.getElementById("btn-nfo-agent-search");
    searchBtn.disabled = true;
    searchBtn.textContent = "Suche...";

    // 1. Search for ID using the unified search endpoint
    const queryType = type === 'tvshow' ? 'tv' : 'movie';
    fetch(`/api/search?type=${queryType}&q=${encodeURIComponent(title)}`)
        .then(res => res.json())
        .then(results => {
            const resultsContainer = document.getElementById("nfo-agent-search-results");
            resultsContainer.innerHTML = "";

            if (!results || results.length === 0) {
                resultsContainer.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 8px; font-size: 0.85em;">Keine Treffer gefunden. Bitte gib die ID manuell in den erweiterten Einstellungen ein.</div>`;
                resultsContainer.style.display = "block";

                const advDetails = document.getElementById("nfo-agent-advanced-details");
                if (advDetails) {
                    advDetails.open = true;
                }
                return;
            }

            resultsContainer.style.display = "block";

            results.forEach((item, index) => {
                const itemDiv = document.createElement("div");
                itemDiv.className = "search-result-item";
                itemDiv.style = "display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid var(--border-light); cursor: pointer; font-size: 0.85em; transition: background 0.2s;";
                itemDiv.addEventListener("mouseenter", () => { itemDiv.style.background = "rgba(255,255,255,0.05)"; });
                itemDiv.addEventListener("mouseleave", () => { itemDiv.style.background = "transparent"; });

                // Determine badges
                let badgeHTML = "";
                const normItemProv = normalizeProvider(item.provider);
                const normScanProv = normalizeProvider(nfoAgentScanData ? nfoAgentScanData.metadata_provider : "");
                const scanId = nfoAgentScanData ? nfoAgentScanData.metadata_id : "";

                // 1. Check NFO / Profile match
                if (scanId && String(item.id) === String(scanId) && normItemProv === normScanProv) {
                    if (nfoAgentScanData && nfoAgentScanData.metadata_source === "nfo") {
                        badgeHTML += `<span style="background: var(--accent); color: white; font-size: 0.75em; padding: 2px 6px; border-radius: 10px; font-weight: 600; margin-left: 6px;">aus tvshow.nfo</span>`;
                    } else if (nfoAgentScanData && nfoAgentScanData.metadata_source === "profile") {
                        badgeHTML += `<span style="background: #3b82f6; color: white; font-size: 0.75em; padding: 2px 6px; border-radius: 10px; font-weight: 600; margin-left: 6px;">aus Serienprofil</span>`;
                    }
                }

                // 2. Check Profile discrepant match
                const normProfProv = normalizeProvider(nfoAgentProfileProvider);
                if (nfoAgentProfileId && String(item.id) === String(nfoAgentProfileId) && normItemProv === normProfProv) {
                    // Only show discrepant profile badge if NFO took priority and profile differs
                    if (nfoAgentScanData && nfoAgentScanData.metadata_source === "nfo" && String(scanId) !== String(nfoAgentProfileId)) {
                        badgeHTML += `<span style="background: #f59e0b; color: white; font-size: 0.75em; padding: 2px 6px; border-radius: 10px; font-weight: 600; margin-left: 6px;">Profil abweichend</span>`;
                    }
                }

                itemDiv.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 8px; color: var(--text-main); flex: 1;">
                        <strong style="color: var(--accent); font-size: 0.8em; text-transform: uppercase;">[${escapeHTML(item.provider || "Manual")}]</strong>
                        <span>${escapeHTML(item.name)}</span>
                        ${badgeHTML}
                    </div>
                `;

                itemDiv.addEventListener("click", () => {
                    // Highlight selected item by setting border-left
                    resultsContainer.querySelectorAll(".search-result-item").forEach(el => {
                        el.style.borderLeft = "none";
                        el.style.background = "transparent";
                    });
                    itemDiv.style.borderLeft = "4px solid var(--accent)";
                    itemDiv.style.background = "rgba(255,255,255,0.02)";

                    // The free-text Mediathek entry has no service to fetch from:
                    // switch to manual entry instead of forcing a TVDB lookup.
                    if (String(item.id).startsWith("url_mediathek:")) {
                        applyNfoAgentMediathekSelection(item);
                        return;
                    }

                    // Set inputs
                    let mappedProv = item.provider;
                    if (queryType === "movie" && mappedProv === "tmdb") {
                        mappedProv = "tmdb_movie";
                    }
                    if (queryType === "tv") {
                        if (mappedProv === "tmdb_tv_en") mappedProv = "tmdb_tv";
                        if (mappedProv !== "tvdb" && mappedProv !== "tmdb_tv" && mappedProv !== "manual") {
                            mappedProv = "tvdb";
                        }
                    }
                    document.getElementById("nfo-agent-provider").value = mappedProv;
                    document.getElementById("nfo-agent-metadata-id").value = item.id;

                    // Fetch full details
                    loadNfoAgentDetails(item.id, mappedProv, type, season);
                });

                resultsContainer.appendChild(itemDiv);

                // Auto-select/highlight the best matching item
                if (scanId && String(item.id) === String(scanId) && normItemProv === normScanProv) {
                    itemDiv.style.borderLeft = "4px solid var(--accent)";
                    itemDiv.style.background = "rgba(255,255,255,0.02)";
                }
            });
        })
        .catch(err => {
            console.error(err);
            const resultsContainer = document.getElementById("nfo-agent-search-results");
            resultsContainer.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 8px; font-size: 0.85em;">Metadatensuche fehlgeschlagen. Bitte gib die ID manuell in den erweiterten Einstellungen ein.</div>`;
            resultsContainer.style.display = "block";

            const advDetails = document.getElementById("nfo-agent-advanced-details");
            if (advDetails) {
                advDetails.open = true;
            }
        })
        .finally(() => {
            searchBtn.disabled = false;
            searchBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg> Suchen`;
        });
}

// The Mediathek search result is a free-text fallback without fetchable
// details: use it as a manual-entry shortcut that prefills the title.
function applyNfoAgentMediathekSelection(item) {
    const providerSelect = document.getElementById("nfo-agent-provider");
    if (providerSelect) providerSelect.value = "manual";
    const idInput = document.getElementById("nfo-agent-metadata-id");
    if (idInput) idInput.value = "";
    const queryText = String(item.id).split("url_mediathek:", 2)[1] || item.name || "";
    const mediaType = document.getElementById("nfo-agent-media-type")?.value;
    if (mediaType === "movie") {
        const editor = ensureNfoAgentMovieEditor();
        if (editor) {
            nfoAgentMovieModeActive = true;
            const currentVals = editor.getValues();
            if (!currentVals.title && queryText) {
                editor.setValues({ ...currentVals, title: queryText });
                setNfoAgentFieldSource("title", "manual");
            }
        }
    } else {
        const titleInput = document.getElementById("nfo-agent-show-title");
        if (titleInput && !titleInput.value.trim() && queryText) {
            titleInput.value = queryText;
            setNfoAgentFieldSource("title", "manual");
        }
    }
    updateNfoAgentCompletenessWarning();
}

// Remembered parameters of the last detail fetch so the inline
// "Erneut versuchen" button can repeat it after a transient failure.
let nfoAgentLastDetailsRequest = null;

function retryNfoAgentDetails() {
    if (!nfoAgentLastDetailsRequest) return;
    const { id, provider, type, season } = nfoAgentLastDetailsRequest;
    document.getElementById("nfo-agent-search-results")?.querySelectorAll(".nfo-agent-details-error").forEach((el) => el.remove());
    loadNfoAgentDetails(id, provider, type, season);
}

function showNfoAgentDetailsError(message) {
    const resultsContainer = document.getElementById("nfo-agent-search-results");
    if (!resultsContainer) {
        alert(`Fehler beim Laden der Details: ${message}`);
        return;
    }
    resultsContainer.querySelectorAll(".nfo-agent-details-error").forEach((el) => el.remove());
    const errorBox = document.createElement("div");
    errorBox.className = "nfo-agent-details-error";
    errorBox.style = "display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 10px; margin-top: 6px; border: 1px solid rgba(239,68,68,0.35); border-radius: 4px; background: rgba(239,68,68,0.08); font-size: 0.85em; color: var(--text-main);";
    errorBox.innerHTML = `<span>${escapeHTML(`Details konnten nicht geladen werden: ${message}`)}</span>`
        + `<button type="button" class="btn btn-secondary btn-sm" onclick="retryNfoAgentDetails()" style="flex-shrink: 0;">Erneut versuchen</button>`;
    resultsContainer.appendChild(errorBox);
    resultsContainer.style.display = "block";
}

function loadNfoAgentDetails(id, provider, type, season) {
    nfoAgentLastDetailsRequest = { id, provider, type, season };
    let url = "";
    if (type === "tvshow") {
        url = `/api/metadata/fetch?media_type=tv&provider=${provider}&show_id=${id}`;
    } else {
        url = `/api/metadata/fetch?media_type=movie&provider=${provider}&movie_id=${id}`;
    }
    const agentBasename = String(nfoAgentCurrentPath || "").split(/[\\/]/).filter(Boolean).pop() || "";
    const agentScanPrefix = (nfoAgentScanData && typeof nfoAgentScanData.detected_collection_prefix === "string")
        ? nfoAgentScanData.detected_collection_prefix.trim()
        : "";
    if (agentBasename) url += `&filename=${encodeURIComponent(agentBasename)}`;
    if (agentScanPrefix) url += `&showcase_prefix=${encodeURIComponent(agentScanPrefix)}`;

    fetch(url)
        .then(res => res.json())
        .then(meta => {
            if (meta.error) throw new Error(meta.error);
            // Populate Show / Movie details
            const metadataTitle = meta.name || meta.title || "";
            if (type === "movie") {
                const editor = ensureNfoAgentMovieEditor();
                if (editor) {
                    nfoAgentMovieModeActive = true;
                    editor.setValues({
                        title: metadataTitle,
                        year: meta.year || "",
                        plot: meta.plot || "",
                        fsk: meta.fsk || "",
                        genre: meta.genres || []
                    });
                }
            } else {
                document.getElementById("nfo-agent-show-title").value = metadataTitle;
                document.getElementById("nfo-agent-show-year").value = meta.year || "";
                document.getElementById("nfo-agent-show-plot").value = meta.plot || "";
                const genresInput = document.getElementById("nfo-agent-show-genres");
                if (genresInput) genresInput.value = (meta.genres || []).join(", ");
                const fskSelect = document.getElementById("nfo-agent-show-fsk");
                if (fskSelect) fskSelect.value = meta.fsk || "";
            }
            applyPickerMatchContextSafe(ensureNfoAgentCollectionsPicker(), meta, { mediaType: type === "movie" ? "movie" : "tvshow", title: metadataTitle, plot: meta.plot || "", filename: agentBasename, fallbackPrefix: agentScanPrefix });
            setNfoAgentFieldSource("title", metadataTitle ? "metadata_provider" : "metadata_provider_missing");
            setNfoAgentFieldSource("year", meta.year ? "metadata_provider" : "metadata_provider_missing");
            setNfoAgentFieldSource("plot", meta.plot ? "metadata_provider" : "metadata_provider_missing");
            setNfoAgentFieldSource("genre", (meta.genres || []).length ? "metadata_provider" : "metadata_provider_missing");
            setNfoAgentFieldSource("fsk", meta.fsk ? "metadata_provider" : "metadata_provider_missing");
            updateNfoAgentCompletenessWarning();

            // If series, rebuild the files list with the loaded episode metadata
            if (type === "tvshow" && nfoAgentScanData) {
                renderNfoAgentFiles(nfoAgentScanData, meta.episodes || {});
            }
        })
        .catch(err => {
            console.error(err);
            showNfoAgentDetailsError(err.message || "Unbekannter Fehler");
        });
}

function renderNfoAgentFiles(scanData, loadedEpisodes = {}) {
    const listBody = document.getElementById("nfo-agent-episodes-list");
    const mainNfoBody = document.getElementById("nfo-agent-main-nfo-status");
    const mainNfoSection = document.getElementById("nfo-agent-main-nfo-section");
    listBody.innerHTML = "";
    mainNfoBody.innerHTML = "";

    const mediaType = document.getElementById("nfo-agent-media-type").value;

    // 1. Render the authoritative main NFO for the selected media type.
    const mainNfoStatus = scanData.main_nfo_status
        || (mediaType === "movie" ? scanData.movie_nfo_status : scanData.show_nfo_status);
    nfoAgentHasRenderedMainNfo = Boolean(mainNfoStatus);
    if (mainNfoStatus) {
        const showNfoRow = document.createElement("div");
        showNfoRow.className = "nfo-agent-main-nfo-card show-nfo-row";

        const nfoStatus = mainNfoStatus;
        const mainNfoFilename = nfoStatus.filename || (mediaType === "movie" ? "movie.nfo" : "tvshow.nfo");
        let statusLabel = "";
        let statusTone = "warning";
        let nfoState = "complete";
        let nfoActionOptions = "";

        if (!nfoStatus.exists) {
            statusLabel = "Fehlende Metadaten";
            statusTone = "danger";
            nfoState = "missing";
            nfoActionOptions = `
                <option value="process" selected>⚙️ Verarbeiten</option>
                <option value="skip">⏭️ Überspringen</option>
            `;
        } else if (!nfoStatus.parseable) {
            statusLabel = "Metadaten nicht lesbar";
            statusTone = "danger";
            nfoState = "unreadable";
            nfoActionOptions = `
                <option value="process" selected>⚙️ Verarbeiten</option>
                <option value="skip">⏭️ Überspringen</option>
            `;
        } else if (nfoStatus.needs_review || !nfoStatus.complete) {
            statusLabel = "Metadaten unvollständig";
            nfoState = "incomplete";
            nfoActionOptions = `
                <option value="process" selected>⚙️ Verarbeiten</option>
                <option value="skip">⏭️ Überspringen</option>
            `;
        } else {
            statusLabel = "Metadaten vollständig";
            statusTone = "success";
            nfoActionOptions = `
                <option value="process" selected>⚙️ Verarbeiten</option>
                <option value="skip">⏭️ Überspringen</option>
            `;
        }

        showNfoRow.innerHTML = `
            <div class="nfo-agent-main-nfo-content">
                <div class="nfo-agent-main-nfo-title">
                    <span class="nfo-agent-main-nfo-file">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-file-key"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><circle cx="10" cy="16" r="2"/><path d="m16 10-4.5 4.5"/></svg>
                        ${escapeHTML(mainNfoFilename)}
                    </span>
                    <span id="nfo-agent-main-nfo-current-status" class="nfo-agent-status nfo-agent-status-${statusTone}" data-nfo-state="${nfoState}" role="status">${escapeHTML(statusLabel)}</span>
                </div>
            </div>
            <label class="nfo-agent-main-nfo-action">
                <span>Aktion</span>
                <select id="nfo-agent-show-nfo-action">
                        ${nfoActionOptions}
                </select>
            </label>
        `;
        mainNfoBody.appendChild(showNfoRow);
        mainNfoSection.style.display = "block";
    } else {
        mainNfoSection.style.display = "none";
    }

    // A film has exactly one main metadata NFO and no episode mappings.
    if (mediaType === "movie") {
        applyNfoAgentEditMode();
        return;
    }

    const seasonNfoStatuses = scanData.season_nfo_statuses || [];
    seasonNfoStatuses.forEach(status => {
        const row = document.createElement("div");
        row.className = "nfo-agent-season-nfo-row";
        row.dataset.path = status.relative_path || status.filename || "season.nfo";
        const currentValue = String(status.raw_fsk || "").replace(/^FSK\s*/i, "");
        row.innerHTML = `
            <div>
                <strong>${escapeHTML(status.relative_path || "season.nfo")}</strong>
                <span class="nfo-agent-status nfo-agent-status-${status.needs_review ? "warning" : "success"}">
                    ${status.needs_review ? "Metadaten prüfen" : "Metadaten vollständig"}
                </span>
            </div>
            <label>
                <span>Altersfreigabe</span>
                <select class="nfo-agent-season-fsk">
                    <option value="" ${currentValue ? "" : "selected"}>Keine Angabe</option>
                    ${[0, 6, 12, 16, 18].map(value => `<option value="${value}" ${currentValue === String(value) ? "selected" : ""}>FSK ${value}</option>`).join("")}
                </select>
            </label>
        `;
        listBody.appendChild(row);
    });

    const nfoStatuses = scanData.file_nfo_statuses || {};
    const files = (scanData.files || []).filter(file => nfoStatuses[file]);

    if (files.length === 0) {
        const noFilesMsg = document.createElement("div");
        noFilesMsg.style = "text-align: center; color: var(--text-muted); padding: 12px;";
        noFilesMsg.textContent = "Keine Videodateien in diesem Verzeichnis gefunden.";
        listBody.appendChild(noFilesMsg);
        applyNfoAgentEditMode();
        return;
    }

    files.forEach(file => {
        const basename = file;
        const status = nfoStatuses[basename] || { exists: false, complete: false };
        const episodeFsk = status.fsk || "";

        // Auto-detect season and episode numbers from filename
        let match = basename.match(/S(\d+)E(\d+)/i) || basename.match(/E(\d+)/i);
        let epNum = "";
        if (match) {
            epNum = match[2] ? `S${parseInt(match[1])}E${parseInt(match[2])}` : `E${parseInt(match[1])}`;
        }

        // Get metadata title if loaded
        let metaTitle = "";
        let metaPlot = "";

        if (epNum) {
            let epKey = epNum;
            if (!epKey.startsWith("S")) {
                const curSeason = document.getElementById("nfo-agent-season").value;
                epKey = `S${parseInt(curSeason).toString().padStart(2, "0")}${epKey}`;
            }
            // Check if epKey is in format SxxExx and find it in loadedEpisodes
            const formatMatch = epKey.match(/S(\d+)E(\d+)/i);
            if (formatMatch) {
                const s = parseInt(formatMatch[1]);
                const e = parseInt(formatMatch[2]);
                const standardKey = `S${s}E${e}`;
                const altKey = `${s}x${e}`;
                // Search by standard or exact key
                const epObj = loadedEpisodes[standardKey] || loadedEpisodes[altKey] || loadedEpisodes[e] || {};
                if (typeof epObj === "object") {
                    metaTitle = epObj.title || "";
                    metaPlot = epObj.plot || "";
                } else {
                    metaTitle = String(epObj);
                }
            }
        }
        const displayedTitle = status.title || metaTitle;
        const displayedPlot = status.plot || metaPlot;

        const isFocusedEpisode = nfoAgentEditContext.mode === "episode"
            && episodeContextMatches(basename, nfoAgentEditContext.episodeFile);
        // A directly opened episode is always selected, even when title and plot are complete
        // but another field such as FSK still needs attention.
        const defaultSelectValue = isFocusedEpisode
            ? (epNum || "skip")
            : (status.needs_review ? (epNum || "skip") : "skip");
        const startExpanded = isFocusedEpisode && defaultSelectValue !== "skip";

        const buildSummaryText = (titleVal, fskVal) => {
            const parts = [];
            if (titleVal) parts.push(titleVal);
            if (fskVal) parts.push(`FSK ${fskVal}`);
            return parts.length ? `· ${parts.join(" · ")}` : "";
        };

        const row = document.createElement("div");
        row.className = "nfo-episode-row";
        row.dataset.file = basename;
        row.dataset.defaultMapping = epNum || "skip";
        row.innerHTML = `
            <div class="nfo-episode-header">
                <div class="nfo-episode-header-left" role="button" tabindex="0" title="Episoden-Details ein-/ausklappen">
                    <span class="nfo-episode-chevron" style="display: ${defaultSelectValue === "skip" ? "none" : "inline-flex"};">${startExpanded ? "▾" : "▸"}</span>
                    <span style="font-weight: 600; font-size: 0.9em; word-break: break-all; color: var(--text-main);">${escapeHTML(basename)}</span>
                    ${status.exists ?
                        (!status.needs_review && status.complete ?
                            '<span class="nfo-agent-status nfo-agent-status-success">Metadaten vollständig</span>' :
                            '<span class="nfo-agent-status nfo-agent-status-warning">Metadaten unvollständig</span>') :
                        '<span class="nfo-agent-status nfo-agent-status-danger">Keine NFO</span>'
                    }
                    <span class="nfo-episode-summary-meta">${escapeHTML(buildSummaryText(displayedTitle, episodeFsk))}</span>
                </div>
                <div class="nfo-episode-header-actions">
                    <button type="button" class="nfo-episode-toggle-btn" style="display: ${defaultSelectValue === "skip" ? "none" : "inline-flex"}; align-items: center;">${startExpanded ? "Einklappen" : "Details"}</button>
                    <div style="width: 145px;">
                        <select class="nfo-agent-ep-mapping-select" data-file="${escapeHTML(basename)}">
                            <option value="skip" ${defaultSelectValue === "skip" ? "selected" : ""}>⏭️ Überspringen</option>
                            ${buildEpisodeOptionsHTML(scanData.files.length, defaultSelectValue)}
                        </select>
                    </div>
                </div>
            </div>
            <div class="nfo-agent-ep-override-container" style="display: ${startExpanded ? "flex" : "none"}; flex-direction: column; gap: 8px; border-top: 1px dashed var(--border-light); padding-top: 10px; margin-top: 4px;">
                <div style="display: flex; gap: 10px;">
                    <div style="flex: 1;">
                        <label style="display: block; font-size: 0.78em; margin-bottom: 4px; color: var(--text-muted);">Episodentitel:</label>
                        <input type="text" class="nfo-agent-ep-override-title" data-file="${escapeHTML(basename)}" value="${escapeHTML(displayedTitle)}">
                    </div>
                    <div style="width: 150px;">
                        <label style="display: block; font-size: 0.78em; margin-bottom: 4px; color: var(--text-muted);">Altersfreigabe:</label>
                        <select class="nfo-agent-ep-override-fsk" data-file="${escapeHTML(basename)}">
                            <option value="" ${episodeFsk ? "" : "selected"}>Keine Angabe</option>
                            ${[0, 6, 12, 16, 18].map(value => `<option value="${value}" ${String(episodeFsk) === String(value) ? "selected" : ""}>FSK ${value}</option>`).join("")}
                        </select>
                    </div>
                </div>
                <div>
                    <label style="display: block; font-size: 0.78em; margin-bottom: 4px; color: var(--text-muted);">Beschreibung (Episoden-Plot):</label>
                    <textarea class="nfo-agent-ep-override-plot" data-file="${escapeHTML(basename)}" rows="2" style="resize: vertical;">${escapeHTML(displayedPlot)}</textarea>
                </div>
            </div>
        `;
        listBody.appendChild(row);

        const select = row.querySelector(".nfo-agent-ep-mapping-select");
        const container = row.querySelector(".nfo-agent-ep-override-container");
        const chevron = row.querySelector(".nfo-episode-chevron");
        const toggleBtn = row.querySelector(".nfo-episode-toggle-btn");
        const headerLeft = row.querySelector(".nfo-episode-header-left");
        const summaryMeta = row.querySelector(".nfo-episode-summary-meta");
        const epTitleInput = row.querySelector(".nfo-agent-ep-override-title");
        const epFskSelect = row.querySelector(".nfo-agent-ep-override-fsk");

        const syncEpisodeExpandedUI = (expanded) => {
            if (!container) return;
            if (select && select.value === "skip") {
                container.style.display = "none";
                if (chevron) chevron.style.display = "none";
                if (toggleBtn) toggleBtn.style.display = "none";
                return;
            }
            container.style.display = expanded ? "flex" : "none";
            if (chevron) {
                chevron.style.display = "inline-flex";
                chevron.textContent = expanded ? "▾" : "▸";
            }
            if (toggleBtn) {
                toggleBtn.style.display = "inline-flex";
                toggleBtn.textContent = expanded ? "Einklappen" : "Details";
            }
        };

        const updateSummaryMeta = () => {
            if (!summaryMeta) return;
            summaryMeta.textContent = buildSummaryText(
                epTitleInput ? epTitleInput.value.trim() : "",
                epFskSelect ? epFskSelect.value : ""
            );
        };

        const toggleEpisodeDetails = () => {
            if (!container || (select && select.value === "skip")) return;
            const isCurrentlyOpen = container.style.display !== "none";
            syncEpisodeExpandedUI(!isCurrentlyOpen);
        };

        if (toggleBtn && typeof toggleBtn.addEventListener === "function") {
            toggleBtn.addEventListener("click", (e) => {
                if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                toggleEpisodeDetails();
            });
        }
        if (headerLeft && typeof headerLeft.addEventListener === "function") {
            headerLeft.addEventListener("click", () => toggleEpisodeDetails());
            headerLeft.addEventListener("keydown", (e) => {
                if (e && (e.key === "Enter" || e.key === " ")) {
                    if (typeof e.preventDefault === "function") e.preventDefault();
                    toggleEpisodeDetails();
                }
            });
        }
        if (epTitleInput && typeof epTitleInput.addEventListener === "function") {
            epTitleInput.addEventListener("input", updateSummaryMeta);
        }
        if (epFskSelect && typeof epFskSelect.addEventListener === "function") {
            epFskSelect.addEventListener("change", updateSummaryMeta);
        }

        // Dynamic episode metadata fetch helper
        const loadEpMetadata = async (val) => {
            if (val === "skip") return;
            const prov = document.getElementById("nfo-agent-provider").value;
            const shId = document.getElementById("nfo-agent-metadata-id").value.trim();
            if (!prov || prov === "manual" || !shId) return;

            const matchFormat = val.match(/S(\d+)E(\d+)/i);
            if (!matchFormat) return;
            const s = matchFormat[1];
            const e = matchFormat[2];

            const titleInput = row.querySelector(".nfo-agent-ep-override-title");
            const plotTextarea = row.querySelector(".nfo-agent-ep-override-plot");

            if (plotTextarea) plotTextarea.placeholder = "Lade Metadaten...";

            try {
                const response = await fetch(`/api/metadata/fetch?media_type=episode&provider=${encodeURIComponent(prov)}&show_id=${encodeURIComponent(shId)}&season=${encodeURIComponent(s)}&episode=${encodeURIComponent(e)}`);
                if (response.ok) {
                    const data = await response.json();
                    if (select.value === val) {
                        if (titleInput) titleInput.value = data.title || "";
                        if (plotTextarea) plotTextarea.value = data.plot || "";
                        updateSummaryMeta();
                    }
                }
            } catch (err) {
                console.error("Error fetching episode metadata for NFO Agent:", err);
            } finally {
                if (plotTextarea) plotTextarea.placeholder = "";
            }
        };

        // If mapping is selected, and we don't have cached/preloaded details, fetch them now
        if (defaultSelectValue !== "skip" && !metaTitle) {
            loadEpMetadata(defaultSelectValue);
        }

        if (select && typeof select.addEventListener === "function") {
            select.addEventListener("change", () => {
                if (select.value === "skip") {
                    syncEpisodeExpandedUI(false);
                } else {
                    syncEpisodeExpandedUI(container && container.style.display !== "none");
                    loadEpMetadata(select.value);
                }
            });
        }
    });

    applyNfoAgentEditMode();
}

function buildEpisodeOptionsHTML(fileCount, selectedVal) {
    let html = "";
    const seasonVal = parseInt(document.getElementById("nfo-agent-season").value) || 1;
    // Render up to fileCount * 2 or at least 30 options
    const maxVal = Math.max(fileCount + 5, 30);
    for (let i = 1; i <= maxVal; i++) {
        const epStr = `S${seasonVal.toString().padStart(2, "0")}E${i.toString().padStart(2, "0")}`;
        const optionVal = `S${seasonVal}E${i}`;
        const isSelected = selectedVal === optionVal || selectedVal === `E${i}` || selectedVal === epStr;
        html += `<option value="${optionVal}" ${isSelected ? "selected" : ""}>${epStr}</option>`;
    }
    return html;
}

function submitNfoAgentJob() {
    if (!nfoAgentCurrentPath) return;

    let provider = document.getElementById("nfo-agent-provider").value;
    const mediaType = document.getElementById("nfo-agent-media-type").value;
    let showId = document.getElementById("nfo-agent-metadata-id").value.trim();
    const season = parseInt(document.getElementById("nfo-agent-season").value) || 1;
    const overwriteNfo = document.getElementById("nfo-agent-overwrite-nfo").checked;

    if (!provider || ["ytdlp", "youtube", "ytdlp_movie", "mediathek"].includes(provider)) {
        provider = "manual";
    }

    // A provider ID is optional: without one there is nothing to fetch, so the
    // entered form fields are written manually instead of blocking the user.
    if (provider !== "manual" && !showId) {
        provider = "manual";
    }

    // Build mappings & overrides
    const mappings = {};
    const episodesOverrides = {};
    const episodeFingerprints = {};

    const includeEpisodes = nfoAgentEditContext.mode !== "series";
    const mappingSelects = document.querySelectorAll(".nfo-agent-ep-mapping-select");
    mappingSelects.forEach(select => {
        const file = select.getAttribute("data-file");
        const val = select.value;
        const isSelectedContext = nfoAgentEditContext.mode !== "episode"
            || episodeContextMatches(file, nfoAgentEditContext.episodeFile);
        if (includeEpisodes && isSelectedContext && val !== "skip") {
            mappings[file] = val;
            episodeFingerprints[file] = nfoAgentScanData?.file_nfo_statuses?.[file]?.fingerprint ?? null;
        }
    });

    const epTitleInputs = document.querySelectorAll(".nfo-agent-ep-override-title");
    epTitleInputs.forEach(input => {
        const file = input.getAttribute("data-file");
        const title = input.value.trim();
        const plotTextarea = document.querySelector(`.nfo-agent-ep-override-plot[data-file="${CSS.escape(file)}"]`);
        const plot = plotTextarea ? plotTextarea.value.trim() : "";
        const fskSelect = document.querySelector(`.nfo-agent-ep-override-fsk[data-file="${CSS.escape(file)}"]`);
        const fsk = fskSelect ? fskSelect.value : "";

        const originalStatus = nfoAgentScanData?.file_nfo_statuses?.[file] || {};
        const episodeChanges = {};
        if (title && title !== (originalStatus.title || "")) episodeChanges.title = title;
        if (plot && plot !== (originalStatus.plot || "")) episodeChanges.plot = plot;
        if (fsk && fsk !== (originalStatus.fsk || "")) episodeChanges.fsk = fsk;
        const isSelectedContext = nfoAgentEditContext.mode !== "episode"
            || episodeContextMatches(file, nfoAgentEditContext.episodeFile);
        if (includeEpisodes && isSelectedContext && Object.keys(episodeChanges).length) {
            episodesOverrides[file] = episodeChanges;
        }
    });

    const mainValues = getNfoAgentMainFieldValues(mediaType);
    const showTitle = mainValues.title;
    const showYear = mainValues.year;
    const showPlot = mainValues.plot;
    const showGenres = mainValues.genres;
    const showFsk = mainValues.fsk;

    if (provider === "manual" && !showId) {
        showId = JSON.stringify({ title: showTitle, year: showYear, plot: showPlot, genres: showGenres, fsk: showFsk });
    }
    const movieId = showId;

    const showOverrides = {};
    const movieOverrides = {};
    const existingMainNfo = Boolean(nfoAgentScanData?.main_nfo_status?.exists);
    const originalGenres = nfoAgentScanData?.metadata_genres || [];
    const includeMainField = (value, original) => !existingMainNfo || JSON.stringify(value) !== JSON.stringify(original);

    if (showTitle && includeMainField(showTitle, nfoAgentScanData?.metadata_name || "")) { showOverrides.title = showTitle; movieOverrides.title = showTitle; }
    if (showYear && includeMainField(showYear, String(nfoAgentScanData?.metadata_year || ""))) { showOverrides.year = showYear; movieOverrides.year = showYear; }
    if (showPlot && includeMainField(showPlot, nfoAgentScanData?.metadata_plot || "")) { showOverrides.plot = showPlot; movieOverrides.plot = showPlot; }
    if (showGenres.length && includeMainField(showGenres, originalGenres)) { showOverrides.genres = showGenres; movieOverrides.genres = showGenres; }
    if (showFsk && includeMainField(showFsk, nfoAgentScanData?.metadata_fsk || "")) { showOverrides.fsk = showFsk; movieOverrides.fsk = showFsk; }

    const includeMainNfo = mediaType === "movie" || nfoAgentEditContext.mode === "series" || nfoAgentEditContext.mode === "full";
    const currentAgentCols = (nfoAgentCollectionsPicker && typeof nfoAgentCollectionsPicker.getSelected === "function")
        ? normalizeCollectionsListSafe(nfoAgentCollectionsPicker.getSelected())
        : normalizeCollectionsListSafe(nfoAgentSelectedCollections);
    const originalAgentCols = nfoAgentOriginalCollections.length > 0
        ? normalizeCollectionsListSafe(nfoAgentOriginalCollections)
        : normalizeCollectionsListSafe(nfoAgentScanData?.metadata_collections || []);
    const agentColsChanged = !areCollectionsListsEqualSafe(currentAgentCols, originalAgentCols);
    const shouldSendAgentCols = includeMainNfo && (
        (currentAgentCols.length > 0 && (agentColsChanged || !existingMainNfo))
        || (originalAgentCols.length > 0 && agentColsChanged)
    );
    if (shouldSendAgentCols) {
        const formattedAgentCols = formatCollectionsForOverride(currentAgentCols);
        if (mediaType === "movie") {
            movieOverrides.collections = formattedAgentCols;
            movieOverrides.collections_explicit = true;
        } else {
            showOverrides.collections = formattedAgentCols;
            showOverrides.collections_explicit = true;
        }
    }
    const nfoOverrides = {
        show: includeMainNfo ? showOverrides : {},
        movie: includeMainNfo ? movieOverrides : {},
        episodes: episodesOverrides
    };

    const seasonNfoOverrides = {};
    document.querySelectorAll(".nfo-agent-season-nfo-row").forEach(row => {
        const fskValue = row.querySelector(".nfo-agent-season-fsk")?.value || "";
        const relativePath = row.getAttribute("data-path");
        const original = (nfoAgentScanData?.season_nfo_statuses || [])
            .find(status => status.relative_path === relativePath);
        const originalValue = String(original?.raw_fsk || "").replace(/^FSK\s*/i, "");
        if (relativePath && fskValue && fskValue !== originalValue) {
            seasonNfoOverrides[relativePath] = {
                fields: { fsk: fskValue },
                fingerprint: original?.fingerprint ?? null
            };
        }
    });

    const showNfoActionSelect = document.getElementById("nfo-agent-show-nfo-action");
    const writeShowNfo = includeMainNfo
        && (showNfoActionSelect ? (showNfoActionSelect.value !== "skip") : true);
    const mainNfoStatus = nfoAgentScanData?.main_nfo_status || null;
    const nfoWriteMode = mainNfoStatus?.exists ? (overwriteNfo ? "replace" : "patch") : "create";

    const payload = {
        project_name: nfoAgentCurrentPath,
        media_type: "tool_nfo_agent",
        nfo_type: mediaType,
        provider: provider,
        show_id: showId,
        movie_id: movieId,
        season: season,
        overwrite_nfo: overwriteNfo,
        nfo_write_mode: nfoWriteMode,
        main_nfo_fingerprint: mainNfoStatus?.fingerprint ?? null,
        write_show_nfo: writeShowNfo,
        mappings: mappings,
        episode_fingerprints: episodeFingerprints,
        nfo_overrides: nfoOverrides,
        season_nfo_overrides: seasonNfoOverrides
    };

    const submitBtn = document.getElementById("btn-nfo-agent-submit");
    submitBtn.disabled = true;
    submitBtn.style.opacity = "0.5";

    const logContainer = document.getElementById("nfo-agent-log-container");
    logContainer.style.display = "block";
    logContainer.textContent = "Starte NFO Agent Job...\n";

    fetch("/api/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    })
        .then(res => res.json())
        .then(data => {
            if (data.status === "started" && data.task_id) {
                logContainer.textContent += `Job erfolgreich gestartet (Task ID: ${data.task_id}). Warte auf Logs...\n`;
                startNfoAgentLogStreaming(data.task_id);
            } else {
                alert(`Fehler beim Starten des Jobs: ${data.error || "Unbekannter Fehler"}`);
                submitBtn.disabled = false;
                submitBtn.style.opacity = "1";
            }
        })
        .catch(err => {
            console.error(err);
            alert("Netzwerkfehler beim Starten des NFO Agenten.");
            submitBtn.disabled = false;
            submitBtn.style.opacity = "1";
        });
}

function showNfoAgentDone() {
    // Do NOT auto-close: reveal the "Fertig" button so the user returns to the health check on click.
    const submitBtn = document.getElementById("btn-nfo-agent-submit");
    if (submitBtn) submitBtn.style.display = "none";
    const doneBtn = document.getElementById("btn-nfo-agent-done");
    if (doneBtn) doneBtn.style.display = "inline-flex";
}

function startNfoAgentLogStreaming(taskId) {
    if (nfoAgentLogInterval) clearInterval(nfoAgentLogInterval);
    const logContainer = document.getElementById("nfo-agent-log-container");

    nfoAgentLogInterval = setInterval(() => {
        // /api/queue returns { jobs: [{ id, status, progress, message, pipeline, ... }] }
        fetch("/api/queue")
            .then(res => res.json())
            .then(queueData => {
                const jobs = queueData.jobs || [];
                const job = jobs.find(j => j.id === taskId);

                if (!job) {
                    // Job vanished from the queue -> treat as finished.
                    clearInterval(nfoAgentLogInterval);
                    logContainer.textContent += "\n=== Job nicht mehr verfügbar ===\n";
                    logContainer.scrollTop = logContainer.scrollHeight;
                    nfoAgentJobErrorMsg = "Das Ergebnis des NFO-Agenten ist nicht mehr abrufbar.";
                    showNfoAgentDone();
                    return;
                }

                const meta = (job.pipeline && job.pipeline.metadata) ? job.pipeline.metadata : null;
                const prog = meta && typeof meta.progress === "number" ? meta.progress : (job.progress || 0);
                logContainer.textContent = `NFO Agent läuft… ${prog}%` + (job.message ? `\n${job.message}` : "");
                logContainer.scrollTop = logContainer.scrollHeight;

                if (job.status === "done") {
                    nfoAgentJobSuccess = true;
                    clearInterval(nfoAgentLogInterval);
                    logContainer.textContent += "\n=== ✅ NFO Agent abgeschlossen ===\n";
                    logContainer.scrollTop = logContainer.scrollHeight;
                    showNfoAgentDone();
                } else if (job.status === "error") {
                    clearInterval(nfoAgentLogInterval);
                    logContainer.textContent += `\n=== ❌ Fehler: ${job.message || "unbekannt"} ===\n`;
                    logContainer.scrollTop = logContainer.scrollHeight;
                    nfoAgentJobErrorMsg = `Fehler beim NFO-Agent: ${job.message || "unbekannt"}`;
                    showNfoAgentDone();
                } else if (job.status === "cancelled") {
                    clearInterval(nfoAgentLogInterval);
                    logContainer.textContent += `\n=== 🛑 Abgebrochen ===\n`;
                    logContainer.scrollTop = logContainer.scrollHeight;
                    nfoAgentJobErrorMsg = "NFO-Agent wurde abgebrochen.";
                    showNfoAgentDone();
                }
            })
            .catch(err => console.error("Error polling queue for NFO Agent job", err));
    }, 1000);
}

function closeNfoAgentModal() {
    if (nfoAgentLogInterval) clearInterval(nfoAgentLogInterval);
    const modal = document.getElementById("modal-nfo-agent");
    if (modal) {
        modal.classList.remove("active");
        modal.classList.add("hidden");
    }
    nfoAgentMovieModeActive = false;
    document.getElementById("nfo-agent-series-fields")?.classList?.remove("hidden");
    document.getElementById("nfo-agent-movie-editor")?.classList?.add("hidden");
    if (nfoAgentMovieEditor) {
        nfoAgentMovieEditor.setValues({ title: "", year: "", plot: "", fsk: "", genre: [] });
        nfoAgentMovieEditor.clearFieldSources();
    }
    const searchInputReset = document.getElementById("nfo-agent-search-title");
    if (searchInputReset) searchInputReset.value = "";
    const showTitleReset = document.getElementById("nfo-agent-show-title");
    if (showTitleReset) showTitleReset.value = "";
    const showYearReset = document.getElementById("nfo-agent-show-year");
    if (showYearReset) showYearReset.value = "";
    setNfoAgentCollectionsState([], { asBaseline: true });
    syncSeriesNfoAgentFskLookupLink();

    if (wasFskModalOpenForNfoAgent) {
        const fskModal = document.getElementById("modal-fsk-batch-preview");
        if (fskModal) {
            fskModal.classList.remove("hidden");
            fskModal.classList.add("active");
        }
        if (nfoAgentJobSuccess) {
            loadFskBatchPreview(true);
            if (typeof pollHealthStatus === "function") pollHealthStatus(true);
        } else if (nfoAgentJobErrorMsg) {
            showFskBatchError(nfoAgentJobErrorMsg);
        }
        wasFskModalOpenForNfoAgent = false;
        nfoAgentJobSuccess = false;
        nfoAgentJobErrorMsg = null;
    }
}

let nfoAgentEventsBound = false;

window.bindNfoAgentEvents = function() {
    if (nfoAgentEventsBound) return;
    nfoAgentEventsBound = true;

    document.getElementById("close-modal-nfo-agent")?.addEventListener("click", closeNfoAgentModal);
    document.getElementById("btn-nfo-agent-cancel")?.addEventListener("click", closeNfoAgentModal);
    document.getElementById("btn-nfo-agent-done")?.addEventListener("click", () => {
        const wasFskOpen = wasFskModalOpenForNfoAgent;
        closeNfoAgentModal();
        if (!wasFskOpen && typeof pollHealthStatus === "function") pollHealthStatus(true);
    });
    document.getElementById("btn-nfo-agent-submit")?.addEventListener("click", submitNfoAgentJob);
    document.getElementById("btn-nfo-agent-search")?.addEventListener("click", searchNfoAgentMetadata);
    document.getElementById("nfo-agent-media-type")?.addEventListener("change", triggerNfoAgentMediaTypeChange);
    document.getElementById("btn-nfo-agent-edit-whole-series")?.addEventListener("click", () => {
        setNfoAgentEditMode("full");
    });
    document.getElementById("btn-nfo-agent-edit-back")?.addEventListener("click", () => {
        setNfoAgentEditMode(nfoAgentEditContext.originMode);
    });
    [
        ["nfo-agent-show-title", "title"],
        ["nfo-agent-show-year", "year"],
        ["nfo-agent-show-plot", "plot"],
        ["nfo-agent-show-genres", "genre"],
        ["nfo-agent-show-fsk", "fsk"]
    ].forEach(([elementId, field]) => {
        document.getElementById(elementId)?.addEventListener("input", () => {
            setNfoAgentFieldSource(field, "manual");
            updateNfoAgentCompletenessWarning();
        });
        document.getElementById(elementId)?.addEventListener("change", () => {
            setNfoAgentFieldSource(field, "manual");
            updateNfoAgentCompletenessWarning();
        });
    });
    // Episode fields are rendered dynamically: one delegated listener keeps
    // the submit label in sync while the user types.
    ["input", "change"].forEach((eventName) => {
        document.getElementById("nfo-agent-episodes-list")?.addEventListener(eventName, () => {
            updateNfoAgentCompletenessWarning();
        });
    });

    // Bind Enter key inside search box & keep series FSK lookup synced
    document.getElementById("nfo-agent-search-title")?.addEventListener("input", () => {
        syncSeriesNfoAgentFskLookupLink();
    });
    document.getElementById("nfo-agent-search-title")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            searchNfoAgentMetadata();
        }
    });
};

let healthActionEventsBound = false;

window.bindHealthActionEvents = function() {
    if (healthActionEventsBound) return;
    healthActionEventsBound = true;

    document.getElementById("close-modal-health-ignore")?.addEventListener("click", closeHealthIgnoreModal);
    document.getElementById("btn-health-ignore-cancel")?.addEventListener("click", closeHealthIgnoreModal);
    document.getElementById("btn-health-ignore-submit")?.addEventListener("click", submitHealthIgnoreRule);
    document.getElementById("health-ignore-select-all")?.addEventListener("change", (event) => {
        document.getElementById("health-ignore-groups")?.querySelectorAll(".health-ignore-type, .health-ignore-group-toggle").forEach((input) => {
            input.checked = event.target.checked;
            input.indeterminate = false;
        });
        event.target.indeterminate = false;
        updateHealthIgnoreSubmitState();
    });
    document.getElementById("health-ignore-groups")?.addEventListener("change", (event) => {
        const groupToggle = event.target.closest?.(".health-ignore-group-toggle");
        if (groupToggle) {
            const group = groupToggle.getAttribute("data-group");
            document.getElementById("health-ignore-groups")?.querySelectorAll(`.health-ignore-type[data-group="${group}"]`).forEach((input) => {
                input.checked = groupToggle.checked;
            });
        }
        syncHealthIgnoreToggleStates();
        updateHealthIgnoreSubmitState();
    });

    document.addEventListener("click", (e) => {
        const mediaTabBtn = e.target.closest(".health-media-tab");
        if (mediaTabBtn) {
            switchHealthMediaTab(mediaTabBtn.getAttribute("data-media-tab"));
            return;
        }

        const ignoreScopeBtn = e.target.closest(".health-ignore-scope");
        if (ignoreScopeBtn) {
            openHealthIgnoreModal(
                ignoreScopeBtn.getAttribute("data-scope-kind"),
                ignoreScopeBtn.getAttribute("data-scope-path")
            );
            return;
        }

        const nfoBtn = e.target.closest(".health-nfo-agent");
        if (nfoBtn) {
            const path = nfoBtn.getAttribute("data-path");
            if (path) {
                openNfoAgentModal(path, {
                    mode: nfoBtn.getAttribute("data-edit-mode") || "full",
                    episodeFile: nfoBtn.getAttribute("data-episode-file") || ""
                });
            }
            return;
        }

        const openFolderBtn = e.target.closest(".health-open-folder");
        if (openFolderBtn) {
            const path = openFolderBtn.getAttribute("data-path");
            if (path) window.openFolder({ path });
        }
    });
};

// Bind DOM Events for NFO Agent Modal
document.addEventListener("DOMContentLoaded", () => {
    if (typeof window.bindNfoAgentEvents === "function") {
        window.bindNfoAgentEvents();
    }
    if (typeof window.bindHealthActionEvents === "function") {
        window.bindHealthActionEvents();
    }

    // FSK-Batch Event-Listener verdrahten
    document.getElementById("close-modal-fsk-batch-preview")?.addEventListener("click", closeFskBatchModal);
    document.getElementById("btn-fsk-batch-cancel")?.addEventListener("click", closeFskBatchModal);
    document.getElementById("btn-fsk-batch-refresh")?.addEventListener("click", () => loadFskBatchPreview());
    document.getElementById("fsk-batch-scope-select")?.addEventListener("change", (e) => {
        currentFskBatchScope = e.target.value;
        loadFskBatchPreview();
    });
    document.getElementById("fsk-batch-target-select")?.addEventListener("change", (e) => {
        currentFskBatchTarget = e.target.value;
        loadFskBatchPreview();
    });
});


// ==========================================================================
// FSK-Batch Logik & UI-Controller (Phase 2.5c-1)
// ==========================================================================
let currentFskBatchItems = [];
let currentFskBatchTarget = "";
let currentFskBatchScope = "single";
let currentFskBatchPlan = null;
let currentPreviewRequestId = 0;
let isFskBatchApplying = false;

let currentFskBatchMediaKind = "unknown";

function openFskBatchModal(items, fskVal, scope = "single", mediaKind = "unknown") {
    currentFskBatchItems = items;
    currentFskBatchTarget = fskVal;
    currentFskBatchScope = scope;
    currentFskBatchPlan = null;
    currentFskBatchMediaKind = mediaKind;
    isFskBatchApplying = false;
    const isSingleMovie = mediaKind === "movie" && items.length === 1;

    const modalTitle = document.getElementById("fsk-batch-modal-title");
    if (modalTitle) modalTitle.textContent = isSingleMovie ? "FSK-Altersfreigabe setzen" : "FSK-Altersfreigabe: Stapeländerung";

    const scopeField = document.getElementById("fsk-batch-scope-field");
    if (scopeField) scopeField.style.display = isSingleMovie ? "none" : "block";

    const cancelBtn = document.getElementById("btn-fsk-batch-cancel");
    if (cancelBtn) {
        cancelBtn.textContent = "Schließen";
        cancelBtn.disabled = false;
        cancelBtn.onclick = closeFskBatchModal;
    }

    const confirmBtn = document.getElementById("btn-fsk-batch-confirm");
    if (confirmBtn) {
        confirmBtn.style.display = "";
    }

    const refreshBtn = document.getElementById("btn-fsk-batch-refresh");
    if (refreshBtn) {
        refreshBtn.style.display = "inline-flex";
        refreshBtn.disabled = false;
    }

    const modalX = document.querySelector("#modal-fsk-batch-preview .modal-close");
    if (modalX) {
        modalX.onclick = closeFskBatchModal;
    }

    const modal = document.getElementById("modal-fsk-batch-preview");
    if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("active");
    }

    const targetSelect = document.getElementById("fsk-batch-target-select");
    if (targetSelect) {
        targetSelect.disabled = false;
        targetSelect.value = fskVal;
    }

    const scopeSelect = document.getElementById("fsk-batch-scope-select");
    if (scopeSelect) {
        scopeSelect.querySelectorAll("option").forEach(opt => {
            if (opt.value === "season" || opt.value === "series") {
                if (mediaKind !== "series") {
                    opt.style.display = "none";
                    if (scope === opt.value) scope = "single";
                } else {
                    opt.style.display = "";
                }
            }
        });
        currentFskBatchScope = scope;
        scopeSelect.disabled = false;
        scopeSelect.value = scope;
    }

    const errorEl = document.getElementById("fsk-batch-error-inline");
    if (errorEl) {
        errorEl.style.display = "none";
        errorEl.textContent = "";
    }

    syncFskBatchLookupLink(items, mediaKind);

    loadFskBatchPreview();
}

function extractFskBatchLookupSubject(items, mediaKind = "unknown") {
    if (!Array.isArray(items) || items.length === 0) return "";
    const genericNfoRe = /^(?:movie|tvshow|season)\.nfo$/i;
    const seasonFolderRe = /^(?:(?:staffel|season)\s*\d+|s\d{1,3}|specials)$/i;
    const episodeFileRe = /(?:^|[\s._-])s\d{1,3}e\d{1,3}(?:[\s._-]|$)|^\d{1,2}x\d{1,3}(?:[\s._-]|$)/i;
    const extStripRe = /\.(?:nfo|mkv|mp4|avi|mov|m4v|webm|ts|m2ts|wmv|flv)$/i;
    const subjectsByKey = new Map();

    for (const it of items) {
        if (!it) continue;
        const itemKind = String(it.media_kind || mediaKind || "unknown").toLowerCase();
        const rawCandidate = it.series_path
            || ((itemKind === "series" || itemKind === "episode") ? (it.season_path || it.path || "") : (it.path || ""));
        const segments = String(rawCandidate).split(/[\\/]+/).filter(Boolean);
        if (segments.length === 0) continue;

        let idx = segments.length - 1;
        let chosen = segments[idx];
        if (!it.series_path) {
            if (genericNfoRe.test(chosen) && idx >= 1) {
                idx -= 1;
                chosen = segments[idx];
            } else {
                const strippedLeaf = chosen.replace(extStripRe, "");
                const isEpisodeLeaf = itemKind === "episode" || episodeFileRe.test(strippedLeaf);
                if (isEpisodeLeaf && idx >= 1 && !it.season_path) {
                    idx -= 1;
                    chosen = segments[idx];
                } else {
                    chosen = strippedLeaf;
                }
            }
            while (seasonFolderRe.test(chosen) && idx >= 1) {
                const parentSeg = segments[idx - 1];
                if (!parentSeg || seasonFolderRe.test(parentSeg)) break;
                idx -= 1;
                chosen = parentSeg;
            }
        }
        const cleaned = chosen.replace(/_/g, " ").replace(/\s+/g, " ").trim();
        if (!cleaned) continue;
        const normKey = cleaned.toLowerCase();
        if (!subjectsByKey.has(normKey)) {
            subjectsByKey.set(normKey, cleaned);
        }
    }

    if (subjectsByKey.size !== 1) return "";
    return Array.from(subjectsByKey.values())[0];
}

function syncFskBatchLookupLink(items, mediaKind = "unknown") {
    const linkEl = document.getElementById("fsk-batch-lookup-link");
    if (!linkEl) return "";
    const subject = extractFskBatchLookupSubject(items, mediaKind);
    return applyFskLookupAnchorSafe(linkEl, subject, "");
}

function resolveSendPaths(items, scope) {
    if (!items) return [];
    let sendPaths = [];
    for (let it of items) {
        if (!it) continue;
        if (scope === "series") {
            if (it.series_path) sendPaths.push(it.series_path);
        } else if (scope === "season") {
            if (it.season_path) sendPaths.push(it.season_path);
        } else {
            if (it.path) sendPaths.push(it.path);
        }
    }
    // Eindeutige Werte
    return [...new Set(sendPaths)];
}
// Export für Node.js Tests
if (typeof globalThis !== 'undefined') {
    globalThis.resolveSendPaths = resolveSendPaths;
    globalThis.extractFskBatchLookupSubject = extractFskBatchLookupSubject;
    globalThis.syncFskBatchLookupLink = syncFskBatchLookupLink;
    globalThis.syncSeriesNfoAgentFskLookupLink = syncSeriesNfoAgentFskLookupLink;
    globalThis.openFskBatchModal = openFskBatchModal;
}

async function loadFskBatchPreview(keepError = false) {
    const loader = document.getElementById("fsk-batch-loader");
    const container = document.getElementById("fsk-batch-tree-container");
    const summaryEl = document.getElementById("fsk-batch-summary");
    const confirmBtn = document.getElementById("btn-fsk-batch-confirm");
    const errorEl = document.getElementById("fsk-batch-error-inline");

    if (loader) loader.style.display = "flex";
    if (container) container.innerHTML = "";
    if (summaryEl) summaryEl.innerHTML = "Wird berechnet...";
    if (errorEl && !keepError) {
        errorEl.style.display = "none";
        errorEl.textContent = "";
    }
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.onclick = applyFskBatch; // Standardaktion
        confirmBtn.innerHTML = `
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-wrench" style="height: 12px; width: 12px;"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
            <span>Änderungen anwenden</span>
        `;
    }

    const requestId = ++currentPreviewRequestId;

    try {
        const sendPaths = resolveSendPaths(currentFskBatchItems, currentFskBatchScope);

        if (sendPaths.length === 0) {
            if (requestId !== currentPreviewRequestId) return;
            if (container) container.innerHTML = `<div class="text-danger" style="padding:10px;">Fehler: Keine gültigen Zielpfade für den gewählten Scope gefunden.</div>`;
            if (summaryEl) summaryEl.innerHTML = "Aktion nicht möglich.";
            if (loader) loader.style.display = "none";
            return;
        }

        const res = await fetch("/api/nas/fsk-batch/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                paths: sendPaths,
                scope: currentFskBatchScope,
                new_fsk: currentFskBatchTarget
            })
        });

        if (requestId !== currentPreviewRequestId) return;

        if (!res.ok) {
            const errData = await res.json();
            const errMsg = errData.message || "Vorschau fehlgeschlagen.";
            if (container) container.innerHTML = `<div class="text-danger" style="padding:10px;">Fehler: ${escapeHTML(errMsg)}</div>`;
            if (summaryEl) summaryEl.innerHTML = "Fehler bei der Berechnung.";
            if (loader) loader.style.display = "none";
            showFskBatchError(`Fehler bei der Vorschau: ${errMsg}`);
            return;
        }

        const data = await res.json();
        if (requestId !== currentPreviewRequestId) return;
        currentFskBatchPlan = data;

        if (loader) loader.style.display = "none";

        // Hierarchischen Baum rendern
        if (container) renderFskBatchTree(data.files, container);

        // Summary anzeigen
        const sum = data.summary;
        if (summaryEl) {
            summaryEl.innerHTML = `
                <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                    <span>Gesamtanzahl NFOs: <strong>${sum.total}</strong></span>
                    <span class="text-success">Bereit zur Änderung: <strong>${sum.ready}</strong></span>
                    <span class="text-muted">Bereits korrekt: <strong>${sum.unchanged}</strong></span>
                    <span class="text-warning">NFO fehlt (übersprungen): <strong>${sum.skipped_missing}</strong></span>
                    <span class="text-danger">Problematic: <strong>${sum.skipped_problematic}</strong></span>
                </div>
            `;
        }

        // Button nur freigeben, wenn mindestens ein File "ready" ist, und Text anpassen
        // Phase-Logik (preview -> terminal if ready===0)
        if (confirmBtn) {
            if (sum.ready === 0) {
                confirmBtn.disabled = false;
                confirmBtn.onclick = () => {
                    closeFskBatchModal();
                    if (typeof pollHealthStatus === "function") pollHealthStatus(false);
                };
                confirmBtn.innerHTML = `<span>Fertig</span>`;
            } else {
                confirmBtn.disabled = false;
                confirmBtn.onclick = applyFskBatch; // Direktbindung, globaler Eventlistener ignoriert isFskBatchApplying
                confirmBtn.innerHTML = `
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-wrench" style="height: 12px; width: 12px;"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
                    <span>${sum.ready} ${sum.ready === 1 ? "NFO" : "NFOs"} auf FSK ${currentFskBatchTarget} ändern</span>
                `;
            }
        }

    } catch (err) {
        if (requestId !== currentPreviewRequestId) return;
        if (container) container.innerHTML = `<div class="text-danger" style="padding:10px;">Netzwerkfehler: ${escapeHTML(err.message)}</div>`;
        if (summaryEl) summaryEl.innerHTML = "Netzwerkfehler.";
        if (loader) loader.style.display = "none";
        showFskBatchError(`Netzwerkfehler bei der Vorschau: ${err.message}`);
    }
}

function showFskBatchError(msg) {
    const errorEl = document.getElementById("fsk-batch-error-inline");
    if (errorEl) {
        errorEl.textContent = msg;
        errorEl.style.display = "block";
    }
}

function renderFskBatchTree(files, container) {
    if (!files || files.length === 0) {
        container.innerHTML = '<div class="text-muted" style="font-style:italic; text-align:center; padding:20px 0;">Keine betroffenen Dateien gefunden.</div>';
        return;
    }

    // Gruppieren nach Serie -> Staffel
    const tree = {};
    const movies = [];

    files.forEach(f => {
        const h = f.hierarchy;
        if (f.media_kind === "movie") {
            movies.push(f);
        } else {
            const showKey = h.show || "Unbekannte Serie";
            if (!tree[showKey]) {
                tree[showKey] = {};
            }
            const seasonKey = h.season || "Hauptverzeichnis / tvshow.nfo";
            if (!tree[showKey][seasonKey]) {
                tree[showKey][seasonKey] = [];
            }
            tree[showKey][seasonKey].push(f);
        }
    });

    let html = "";

    // Filme rendern
    if (movies.length > 0) {
        html += `<div style="font-weight:600; color:var(--text-main); margin-bottom:4px;">🎬 Filme</div>`;
        movies.forEach(m => {
            html += renderFskFileRow(m, 1);
        });
    }

    // Serien rendern
    const shows = Object.keys(tree).sort();
    shows.forEach(show => {
        html += `<div style="font-weight:600; color:var(--text-main); margin-top:8px; margin-bottom:4px;">📺 Serie: ${escapeHTML(show)}</div>`;
        const seasons = Object.keys(tree[show]).sort();
        seasons.forEach(season => {
            const isSeasonMain = season.includes("tvshow.nfo") || season.includes("Hauptverzeichnis");
            const indent = isSeasonMain ? 1 : 2;
            if (!isSeasonMain) {
                html += `<div style="padding-left:16px; font-weight:500; color:var(--text-muted); margin-bottom:2px;">📁 ${escapeHTML(season)}</div>`;
            }
            tree[show][season].forEach(f => {
                html += renderFskFileRow(f, indent);
            });
        });
    });

    container.innerHTML = html;
}

function renderFskFileRow(f, indent) {
    const padding = indent * 16;
    let statusBadge = "";
    let color = "var(--text-muted)";
    let rowStyle = "";

    if (f.status === "ready") {
        const fromFsk = f.current_fsk ? f.current_fsk : "Keine";
        statusBadge = `<span class="badge" style="background:rgba(16,185,129,0.1); color:#10b981; font-size:10px;">FSK ändern (${fromFsk} → FSK ${currentFskBatchTarget})</span>`;
        color = "var(--text-main)";
    } else if (f.status === "unchanged") {
        statusBadge = `<span class="badge" style="background:rgba(255,255,255,0.05); color:var(--text-muted); font-size:10px;">Bereits FSK ${currentFskBatchTarget} (übersprungen)</span>`;
    } else if (f.status === "skipped_missing") {
        let btn = "";
        if (f.agent_path) {
             btn = `<button type="button" class="btn btn-sm btn-outline-primary health-nfo-agent" style="padding:1px 6px; font-size:9px;" data-path="${escapeHTML(f.agent_path)}">Metadaten bearbeiten</button>`;
        }
        statusBadge = `${btn} <span class="badge" style="background:rgba(245,158,11,0.1); color:#f59e0b; font-size:10px;">Übersprungen: NFO fehlt</span>`;
        rowStyle = "opacity:0.6;";
    } else if (f.status === "skipped_problematic") {
        statusBadge = `<span class="badge" style="background:rgba(239,68,68,0.1); color:#ef4444; font-size:10px;">Fehler: ${escapeHTML(f.error)}</span>`;
        rowStyle = "color:#ef4444;";
    }

    const name = f.media_kind === "movie"
        ? (f.hierarchy.show || osBasename(f.path))
        : (f.hierarchy.episode ? f.hierarchy.episode : osBasename(f.path));

    return `
        <div style="padding-left:${padding}px; display:flex; justify-content:space-between; gap:10px; margin-bottom:2px; font-size:0.9em; ${rowStyle}">
            <span class="fsk-path-monospace" style="color:${color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHTML(f.path)}">📄 ${escapeHTML(name)}</span>
            ${statusBadge}
        </div>
    `;
}

async function applyFskBatch() {
    if (!currentFskBatchPlan || isFskBatchApplying) return;

    isFskBatchApplying = true;

    const confirmBtn = document.getElementById("btn-fsk-batch-confirm");
    const cancelBtn = document.getElementById("btn-fsk-batch-cancel");
    const refreshBtn = document.getElementById("btn-fsk-batch-refresh");
    const scopeSelect = document.getElementById("fsk-batch-scope-select");
    const targetSelect = document.getElementById("fsk-batch-target-select");
    const summaryEl = document.getElementById("fsk-batch-summary");
    const errorEl = document.getElementById("fsk-batch-error-inline");

    if (errorEl) {
        errorEl.style.display = "none";
        errorEl.textContent = "";
    }
    if (confirmBtn) confirmBtn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = true;
    if (refreshBtn) refreshBtn.disabled = true;
    if (scopeSelect) scopeSelect.disabled = true;
    if (targetSelect) targetSelect.disabled = true;
    if (summaryEl) summaryEl.innerHTML = "Änderungen werden angewendet. Bitte warten...";

    try {
        const payloadFiles = currentFskBatchPlan.files.map(f => ({
            path: f.path,
            status: f.status,
            fingerprint: f.fingerprint
        }));

        const sendPaths = resolveSendPaths(currentFskBatchItems, currentFskBatchScope);
        if (sendPaths.length === 0) {
            showFskBatchError("Fehler: Keine gültigen Zielpfade gefunden.");
            isFskBatchApplying = false;
            if (cancelBtn) cancelBtn.disabled = false;
            if (refreshBtn) refreshBtn.disabled = false;
            if (scopeSelect) scopeSelect.disabled = false;
            if (targetSelect) targetSelect.disabled = false;
            return;
        }

        const res = await fetch("/api/nas/fsk-batch/apply", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                root_paths: sendPaths,
                scope: currentFskBatchScope,
                new_fsk: currentFskBatchTarget,
                files: payloadFiles
            })
        });

        if (res.status === 409) {
            const errData = await res.json();
            showFskBatchError(`Konflikt/Race-Condition erkannt: ${errData.message || "Eine oder mehrere NFO-Dateien wurden extern modifiziert. Die Aktion wurde komplett abgebrochen."}`);
            isFskBatchApplying = false;
            loadFskBatchPreview(true);
            if (cancelBtn) {
                cancelBtn.disabled = false;
                cancelBtn.textContent = "Schließen";
            }
            if (refreshBtn) refreshBtn.disabled = false;
            if (scopeSelect) scopeSelect.disabled = false;
            if (targetSelect) targetSelect.disabled = false;
            return;
        }

        if (!res.ok) {
            const errData = await res.json();
            showFskBatchError("Fehler bei der Ausführung: " + (errData.message || "Unbekannter Fehler"));
            isFskBatchApplying = false;
            loadFskBatchPreview(true);
            if (cancelBtn) {
                cancelBtn.disabled = false;
                cancelBtn.textContent = "Schließen";
            }
            if (refreshBtn) refreshBtn.disabled = false;
            if (scopeSelect) scopeSelect.disabled = false;
            if (targetSelect) targetSelect.disabled = false;
            return;
        }

        const data = await res.json();
        const applySum = data.summary;
        const failedItems = data.results ? data.results.filter(r => r.status === "failed") : [];

        // 4-Phasen-Modell: completed, partial, failed
        let phase = "completed";
        if (applySum.failed > 0 && applySum.success > 0) phase = "partial";
        if (applySum.failed > 0 && applySum.success === 0) phase = "failed";

        let resultHtml = `<div style="font-weight:600; margin-bottom:4px;">Zusammenfassung der Ausführung:</div>`;
        if (phase === "failed") {
            resultHtml += `<div style="color:var(--danger); margin-bottom:8px;">Kompletter Fehlschlag. Bitte Fehler prüfen.</div>`;
        } else if (phase === "partial") {
            resultHtml += `<div style="color:var(--warning); margin-bottom:8px;">Teilweise erfolgreich abgeschlossen.</div>`;
        } else {
            resultHtml += `<div style="color:var(--success); margin-bottom:8px;">Erfolgreich abgeschlossen.</div>`;
        }

        resultHtml += `
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
                <span class="text-success">Erfolgreich geändert: <strong>${applySum.success}</strong></span>
                <span class="text-danger">Fehlgeschlagen: <strong>${applySum.failed}</strong></span>
                <span class="text-muted">Unverändert: <strong>${applySum.unchanged}</strong></span>
            </div>
        `;

        if (failedItems.length > 0) {
            resultHtml += `<div style="color:#ef4444; font-size:0.85em; margin-top:8px; max-height:100px; overflow-y:auto;">`;
            failedItems.forEach(fi => {
                resultHtml += `⚠️ ${escapeHTML(osBasename(fi.path))}: ${escapeHTML(fi.message)}<br>`;
            });
            resultHtml += `</div>`;
        }

        if (summaryEl) summaryEl.innerHTML = resultHtml;

        if (phase === "failed") {
            // Fehlgeschlagen: Retry anbieten (Vorschau neu laden)
            isFskBatchApplying = false;
            if (cancelBtn) {
                cancelBtn.textContent = "Schließen";
                cancelBtn.disabled = false;
            }
            if (refreshBtn) refreshBtn.disabled = false;
            if (scopeSelect) scopeSelect.disabled = false;
            if (targetSelect) targetSelect.disabled = false;
            if (confirmBtn) {
                confirmBtn.disabled = false;
                confirmBtn.innerHTML = `<span>Erneut versuchen</span>`;
                confirmBtn.onclick = applyFskBatch;
            }
        } else {
            // Completed oder Partial: Terminal-Zustand "Fertig"
            if (typeof pollHealthStatus === "function") await pollHealthStatus(false);
            if (cancelBtn) {
                cancelBtn.textContent = "Fertig";
                cancelBtn.disabled = false;
                cancelBtn.onclick = () => {
                    isFskBatchApplying = false;
                    closeFskBatchModal();
                };
            }
            if (confirmBtn) confirmBtn.style.display = "none";
            if (refreshBtn) refreshBtn.style.display = "none";

            const modalX = document.querySelector("#modal-fsk-batch-preview .modal-close");
            if (modalX) {
                modalX.onclick = () => {
                    isFskBatchApplying = false;
                    closeFskBatchModal();
                };
            }
        }

    } catch (err) {
        showFskBatchError("Netzwerkfehler: " + err.message);
        isFskBatchApplying = false;
        loadFskBatchPreview(true);
        if (cancelBtn) {
            cancelBtn.disabled = false;
            cancelBtn.textContent = "Schließen";
        }
        if (refreshBtn) refreshBtn.disabled = false;
        if (scopeSelect) scopeSelect.disabled = false;
        if (targetSelect) targetSelect.disabled = false;
    } finally {
        isFskBatchApplying = false;
    }
}

function closeFskBatchModal() {
    if (isFskBatchApplying) return;
    currentPreviewRequestId++; // Laufende Vorschau entwerten!
    const modal = document.getElementById("modal-fsk-batch-preview");
    if (modal) {
        modal.classList.remove("active");
        modal.classList.add("hidden");
    }

    // Standard-Handler zurücksetzen
    const cancelBtn = document.getElementById("btn-fsk-batch-cancel");
    if (cancelBtn) {
        cancelBtn.textContent = "Schließen";
        cancelBtn.onclick = closeFskBatchModal;
    }
    const confirmBtn = document.getElementById("btn-fsk-batch-confirm");
    if (confirmBtn) {
        confirmBtn.style.display = "";
        confirmBtn.onclick = null;
    }
    const refreshBtn = document.getElementById("btn-fsk-batch-refresh");
    if (refreshBtn) refreshBtn.style.display = "inline-flex";
}
