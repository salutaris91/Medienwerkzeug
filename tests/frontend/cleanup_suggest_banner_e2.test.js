import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const indexHtml = fs.readFileSync(path.resolve(__dirname, '../../gui/static/index.html'), 'utf8');
const appJs = fs.readFileSync(path.resolve(__dirname, '../../gui/static/app.js'), 'utf8');
const styleCss = fs.readFileSync(path.resolve(__dirname, '../../gui/static/style.css'), 'utf8');
const filmWizardJs = fs.readFileSync(path.resolve(__dirname, '../../gui/static/js/film_wizard.js'), 'utf8');
const apiMd = fs.readFileSync(path.resolve(__dirname, '../../API.md'), 'utf8');
const roadmapMd = fs.readFileSync(path.resolve(__dirname, '../../ROADMAP.md'), 'utf8');

function createMockElement(tagName, id = '') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    const el = {
        tagName: tagName.toUpperCase(),
        id,
        type: '',
        checked: false,
        indeterminate: false,
        disabled: false,
        open: false,
        textContent: '',
        style: { display: 'none' },
        dataset: {},
        children: [],
        parentNode: null,
        classList: {
            add: (...cls) => cls.forEach((c) => classes.add(c)),
            remove: (...cls) => cls.forEach((c) => classes.delete(c)),
            toggle: (c, force) => {
                if (force === undefined) {
                    if (classes.has(c)) classes.delete(c);
                    else classes.add(c);
                } else if (force) {
                    classes.add(c);
                } else {
                    classes.delete(c);
                }
            },
            contains: (c) => classes.has(c),
        },
        get className() {
            return Array.from(classes).join(' ');
        },
        set className(val) {
            classes.clear();
            String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        },
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
        removeAttribute(k) { attrs.delete(k); },
        appendChild(child) {
            child.parentNode = el;
            el.children.push(child);
            return child;
        },
        replaceChildren(...nodes) {
            el.children = [];
            nodes.forEach((n) => el.appendChild(n));
        },
        addEventListener(ev, fn) {
            if (!listeners.has(ev)) listeners.set(ev, []);
            listeners.get(ev).push(fn);
        },
        click() {
            (listeners.get('click') || []).forEach((fn) => fn({ type: 'click', target: el }));
        },
        focus() { el._focused = true; },
    };
    if (tagName.toLowerCase() === 'dialog') {
        el.showModal = () => { el.open = true; };
        el.close = () => { el.open = false; };
    }
    return el;
}

function walkTree(node, fn) {
    if (!node) return;
    fn(node);
    (node.children || []).forEach((c) => walkTree(c, fn));
}

function buildCleanupBannerEnv({ fetchImpl } = {}) {
    const startIdx = appJs.indexOf('// Medienpfade bereinigen (ROADMAP #107');
    const endIdx = appJs.indexOf('async function runToolConvert()');
    const block = appJs.slice(startIdx, endIdx);

    const elements = new Map();
    const reg = (tag, id) => {
        const el = createMockElement(tag, id);
        elements.set(id, el);
        return el;
    };

    const banner = reg('div', 'cleanup-suggestion-banner');
    const dialog = reg('dialog', 'paths-clean-dialog');
    reg('button', 'paths-clean-tab-all');
    reg('button', 'paths-clean-tab-outbox');
    reg('button', 'paths-clean-tab-inbox');
    reg('div', 'paths-clean-status-banner');
    const list = reg('div', 'paths-clean-list');
    reg('div', 'paths-clean-inline-message');
    reg('div', 'paths-clean-unverified-warning');
    reg('div', 'paths-clean-unverified-confirm');
    reg('button', 'btn-paths-clean-confirm-unverified');
    reg('div', 'paths-clean-selection-summary');
    reg('button', 'btn-paths-clean-execute');

    const storage = new Map();
    const fetchCalls = [];
    const warnCalls = [];

    const sandbox = {
        console: {
            log() {},
            warn(...args) { warnCalls.push(args.map(String).join(' ')); },
            error() {},
        },
        Date,
        Set,
        Map,
        Array,
        Number,
        String,
        Boolean,
        Error,
        JSON,
        localStorage: {
            getItem: (k) => (storage.has(k) ? storage.get(k) : null),
            setItem: (k, v) => { storage.set(k, String(v)); },
            removeItem: (k) => { storage.delete(k); },
        },
        document: {
            getElementById: (id) => elements.get(id) || null,
            createElement: (tag) => createMockElement(tag),
        },
        formatBytes: (b) => `${(Number(b) / (1024 * 1024 * 1024)).toFixed(1)} GB`,
        appendConsoleLog: () => {},
        loadStatus: () => {},
        fetch: async (url, opts = {}) => {
            fetchCalls.push({ url: String(url), method: opts.method || 'GET' });
            return fetchImpl(String(url), opts);
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox);
    return { sandbox, banner, dialog, list, storage, fetchCalls, warnCalls };
}

test('E2-AK2: dialog badge shows "Synchronisiert (NAS & Cloud)" when cloud targets are active', async () => {
    const previewWithCloud = {
        nas_state: 'connected',
        nas_message: '',
        cloud_targets_active: ['pcloud'],
        outbox_projects: [{
            project_id: 'outbox:Filme/Inception (2010)',
            kind: 'movie',
            category: 'Filme',
            title: 'Inception (2010)',
            rel_path: 'Filme/Inception (2010)',
            size_bytes: 1024,
            status: 'synced',
            locked: false,
            preselected: true,
            files: [{ rel_path: 'Filme/Inception (2010)/Inception.mkv', display_name: 'Inception.mkv', size_bytes: 1024, is_video: true, preselected: true }],
            seasons: [],
            show_metadata: null,
        }],
        inbox_projects: [],
    };
    const env = buildCleanupBannerEnv({
        fetchImpl: async () => ({ ok: true, json: async () => previewWithCloud }),
    });
    await env.sandbox.runPathsCleanScan();

    const badgeTexts = [];
    walkTree(env.list, (n) => {
        if (n.classList.contains('mw-clean-status-badge')) badgeTexts.push(n.textContent);
    });
    assert.deepEqual(badgeTexts, ['Synchronisiert (NAS & Cloud)']);
});

test('E2-AK5(a): DOM placement inside #card-smart-inbox between #folder-size-warning and #smart-inbox-group-banner without .card', () => {
    const warnIdx = indexHtml.indexOf('id="folder-size-warning"');
    const cardIdx = indexHtml.indexOf('id="card-smart-inbox"');
    const suggestIdx = indexHtml.indexOf('id="cleanup-suggestion-banner"');
    const groupIdx = indexHtml.indexOf('id="smart-inbox-group-banner"');
    assert.ok(warnIdx > 0 && cardIdx > warnIdx && suggestIdx > cardIdx && groupIdx > suggestIdx);

    const bannerTag = indexHtml.match(/<div[^>]*id="cleanup-suggestion-banner"[^>]*>/)?.[0] || '';
    assert.ok(bannerTag, '#cleanup-suggestion-banner element must exist');
    assert.equal(/\bclass="[^"]*\bcard\b/.test(bannerTag), false, '#cleanup-suggestion-banner must never have class .card');
    assert.equal(/\bin\s+oklch\b/i.test(styleCss), false, 'style.css must never use in oklch');
});

test('E2-AK5(b): wiring order (after loadHomeLibrarySummary, in justFinishedQueue without setTimeout, never in loadStatus)', () => {
    const initStart = appJs.indexOf('loadSettings().then(');
    const initSlice = appJs.slice(initStart, initStart + 420);
    const libPos = initSlice.indexOf('loadHomeLibrarySummary()');
    const sugPos = initSlice.indexOf('refreshCleanupSuggestion()');
    assert.ok(libPos > 0 && libPos < 320, 'loadHomeLibrarySummary() must stay within 320-char slice');
    assert.ok(sugPos > libPos, 'refreshCleanupSuggestion() must run after loadHomeLibrarySummary()');

    const queueStart = appJs.indexOf('const justFinishedQueue =');
    const queueBlock = appJs.slice(queueStart, queueStart + 900);
    assert.ok(queueBlock.includes('refreshCleanupSuggestion({ force: true })'), 'justFinishedQueue must refresh cleanup suggestion');
    assert.equal(queueBlock.includes('setTimeout'), false, 'justFinishedQueue must not use setTimeout');

    const loadStatusStart = appJs.indexOf('async function loadStatus(');
    const loadStatusEnd = appJs.indexOf('\nasync function ', loadStatusStart + 30);
    const loadStatusBlock = appJs.slice(loadStatusStart, loadStatusEnd);
    assert.equal(loadStatusBlock.includes('/api/cleanup/suggest'), false, '6s loadStatus must never fetch /api/cleanup/suggest');
    assert.equal(loadStatusBlock.includes('refreshCleanupSuggestion'), false, '6s loadStatus must never call refreshCleanupSuggestion');
});

test('E2-AK5(c): banner renders count, bytes, open dialog action, 24h snooze, clearSnooze & post-clean refresh', async () => {
    let suggestPayload = { suggest: true, project_count: 2, file_count: 5, reclaimable_bytes: 2 * 1024 * 1024 * 1024 };
    const env = buildCleanupBannerEnv({
        fetchImpl: async (url) => {
            if (url.startsWith('/api/cleanup/suggest')) return { ok: true, json: async () => suggestPayload };
            if (url === '/api/paths/preview_clean') {
                return {
                    ok: true,
                    json: async () => ({
                        nas_state: 'connected',
                        cloud_targets_active: [],
                        outbox_projects: [{
                            project_id: 'outbox:Filme/A',
                            kind: 'movie',
                            title: 'A',
                            rel_path: 'Filme/A',
                            size_bytes: 100,
                            status: 'synced',
                            locked: false,
                            preselected: true,
                            files: [{ rel_path: 'Filme/A/a.mkv', display_name: 'a.mkv', size_bytes: 100, is_video: true, preselected: true }],
                            seasons: [],
                            show_metadata: null,
                        }],
                        inbox_projects: [],
                    }),
                };
            }
            return { ok: true, json: async () => ({ status: 'ok', deleted_files: ['output/Filme/A/a.mkv'], deleted_dirs: [] }) };
        },
    });

    await env.sandbox.refreshCleanupSuggestion();
    assert.equal(env.banner.style.display, 'flex');

    let textEl = null, openBtn = null, snoozeBtn = null;
    walkTree(env.banner, (n) => {
        if (n.classList.contains('cleanup-suggestion-text')) textEl = n;
        if (n.id === 'btn-cleanup-suggest-open') openBtn = n;
        if (n.id === 'btn-cleanup-suggest-snooze') snoozeBtn = n;
    });
    assert.ok(textEl && textEl.textContent.includes('2 Projekte') && textEl.textContent.includes('2.0 GB'));
    assert.equal(openBtn?.textContent, 'Prüfen & aufräumen');
    assert.equal(snoozeBtn?.textContent, 'Für heute ausblenden');

    // Clicking "Prüfen & aufräumen" opens #paths-clean-dialog
    openBtn.click();
    assert.equal(env.dialog.open, true);

    // Clicking "Für heute ausblenden" writes 24h snooze and hides banner
    snoozeBtn.click();
    assert.equal(env.banner.style.display, 'none');
    const snoozeUntil = Number(env.storage.get('mw-cleanup-suggest-snooze-until'));
    assert.ok(snoozeUntil > Date.now() + 23 * 60 * 60 * 1000, 'Snooze must persist ~24h in localStorage');

    // Non-forced call while snoozed skips fetch and keeps banner hidden
    const callsBefore = env.fetchCalls.length;
    await env.sandbox.refreshCleanupSuggestion();
    assert.equal(env.fetchCalls.length, callsBefore);
    assert.equal(env.banner.style.display, 'none');

    // clearSnooze: true + force: true clears snooze and shows banner again
    await env.sandbox.refreshCleanupSuggestion({ force: true, clearSnooze: true });
    assert.equal(env.storage.has('mw-cleanup-suggest-snooze-until'), false);
    assert.equal(env.banner.style.display, 'flex');

    // executePathsClean refreshes /api/cleanup/suggest?force=1
    await env.sandbox.runPathsCleanScan();
    suggestPayload = { suggest: false, project_count: 0, file_count: 0, reclaimable_bytes: 0 };
    env.fetchCalls.length = 0;
    await env.sandbox.executePathsClean({ confirmedUnverified: false });
    assert.ok(env.fetchCalls.some((c) => c.url === '/api/cleanup/suggest?force=1'));
    assert.equal(env.banner.style.display, 'none');
});

test('E2-AK5(c) error handling: HTTP error logs warning and hides stale banner', async () => {
    let failNext = false;
    const env = buildCleanupBannerEnv({
        fetchImpl: async () => {
            if (failNext) return { ok: false, status: 503, json: async () => ({ error: 'unavailable' }) };
            return { ok: true, json: async () => ({ suggest: true, project_count: 1, file_count: 2, reclaimable_bytes: 1024 * 1024 * 1024 }) };
        },
    });

    await env.sandbox.refreshCleanupSuggestion();
    assert.equal(env.banner.style.display, 'flex');

    failNext = true;
    const res = await env.sandbox.refreshCleanupSuggestion({ force: true });
    assert.equal(res, null);
    assert.equal(env.banner.style.display, 'none', 'Stale banner must be hidden after HTTP error');
    assert.ok(env.warnCalls.some((msg) => msg.includes('HTTP 503')), 'HTTP error must log diagnostic warning');
});

test('E2-AK6: synchronous cache-busting >= 140, API.md & ROADMAP.md updated', () => {
    const appVer = indexHtml.match(/<script\s+type="module"\s+src="app\.js\?v=(\d+)"/);
    const cssVer = indexHtml.match(/<link\s+rel="stylesheet"\s+href="style\.css\?v=(\d+)"/);
    assert.ok(appVer && Number(appVer[1]) >= 140, `Expected app.js?v >= 140, got ${appVer?.[1]}`);
    assert.equal(cssVer?.[1], appVer[1], 'style.css?v must match app.js?v');
    assert.match(indexHtml, /href="utilities\.css\?v=1"/, 'utilities.css?v=1 must stay unchanged');

    const v = appVer[1];
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(appImports.length, 12);
    appImports.forEach((m) => assert.equal(m[1], v));

    const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(wizImports.length, 3);
    wizImports.forEach((m) => assert.equal(m[1], v));

    assert.match(apiMd, /###\s+`GET \/api\/cleanup\/suggest`/);
    assert.match(roadmapMd, /## 107\.[\s\S]*?- \[x\] \*\*Status:\*\* erledigt/);
});
