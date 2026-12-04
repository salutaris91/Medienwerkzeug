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

function createMockElement(tagName, id = '', { supportDialogApi = true } = {}) {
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
        setAttribute(k, v) {
            attrs.set(k, String(v));
        },
        getAttribute(k) {
            return attrs.has(k) ? attrs.get(k) : null;
        },
        removeAttribute(k) {
            attrs.delete(k);
        },
        hasAttribute(k) {
            return attrs.has(k);
        },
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
        dispatch(ev, evtObj = {}) {
            (listeners.get(ev) || []).forEach((fn) => fn(evtObj));
        },
        focus() {
            el._focused = true;
        },
    };
    if (tagName.toLowerCase() === 'dialog' && supportDialogApi) {
        el.showModalCalls = 0;
        el.closeCalls = 0;
        el.showModal = () => {
            if (el.open) throw new Error('InvalidStateError: dialog already open');
            el.open = true;
            el.showModalCalls += 1;
        };
        el.close = () => {
            el.open = false;
            el.closeCalls += 1;
        };
    }
    return el;
}

function walkTree(node, fn) {
    if (!node) return;
    fn(node);
    (node.children || []).forEach((c) => walkTree(c, fn));
}

function buildCleanupEnv({ fetchImpl, supportDialogApi = true } = {}) {
    const startIdx = appJs.indexOf('// Medienpfade bereinigen (ROADMAP #107');
    const endIdx = appJs.indexOf('async function runToolConvert()');
    assert.ok(startIdx > 0 && endIdx > startIdx, 'Cleanup dialog block must exist in app.js');
    const block = appJs.slice(startIdx, endIdx);

    const elements = new Map();
    const register = (tag, id) => {
        const el = createMockElement(tag, id, { supportDialogApi });
        elements.set(id, el);
        return el;
    };

    const dialog = register('dialog', 'paths-clean-dialog');
    register('button', 'paths-clean-tab-all');
    register('button', 'paths-clean-tab-outbox');
    register('button', 'paths-clean-tab-inbox');
    register('div', 'paths-clean-status-banner');
    const list = register('div', 'paths-clean-list');
    const inlineMsg = register('div', 'paths-clean-inline-message');
    const unverifiedWarn = register('div', 'paths-clean-unverified-warning');
    const unverifiedConfirm = register('div', 'paths-clean-unverified-confirm');
    const confirmUnverifiedBtn = register('button', 'btn-paths-clean-confirm-unverified');
    const summaryEl = register('div', 'paths-clean-selection-summary');
    const execBtn = register('button', 'btn-paths-clean-execute');

    let alertCalls = 0;
    let confirmCalls = 0;
    const fetchCalls = [];
    let loadStatusCalls = 0;

    const sandbox = {
        console,
        Set,
        Map,
        Array,
        Number,
        String,
        Boolean,
        Error,
        JSON,
        document: {
            getElementById: (id) => elements.get(id) || null,
            createElement: (tag) => createMockElement(tag, '', { supportDialogApi }),
        },
        alert: () => { alertCalls += 1; },
        confirm: () => { confirmCalls += 1; return true; },
        formatBytes: (b) => `${b} B`,
        appendConsoleLog: () => {},
        loadStatus: () => { loadStatusCalls += 1; },
        fetch: async (url, opts = {}) => {
            const body = opts.body ? JSON.parse(opts.body) : null;
            fetchCalls.push({ url, method: opts.method || 'GET', body });
            return fetchImpl(url, body);
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(block, sandbox);

    return {
        sandbox,
        dialog,
        list,
        inlineMsg,
        unverifiedWarn,
        unverifiedConfirm,
        confirmUnverifiedBtn,
        summaryEl,
        execBtn,
        fetchCalls,
        getAlertCalls: () => alertCalls,
        getConfirmCalls: () => confirmCalls,
        getLoadStatusCalls: () => loadStatusCalls,
    };
}

const SAMPLE_PREVIEW = {
    nas_state: 'connected',
    nas_message: '',
    cloud_targets_active: [],
    inbox_files: [],
    output_files: [],
    outbox_projects: [
        {
            project_id: 'outbox:Filme/Inception (2010)',
            kind: 'movie',
            category: 'Filme',
            title: 'Inception <img src=x onerror=alert(1)> (2010)',
            rel_path: 'Filme/Inception (2010)',
            size_bytes: 5000,
            status: 'synced',
            locked: false,
            preselected: true,
            files: [
                { rel_path: 'Filme/Inception (2010)/Inception.mkv', display_name: 'Inception.mkv', size_bytes: 5000, is_video: true, preselected: true },
            ],
            seasons: [],
            show_metadata: null,
        },
        {
            project_id: 'outbox:Filme/LocalMovie',
            kind: 'movie',
            category: 'Filme',
            title: 'LocalMovie',
            rel_path: 'Filme/LocalMovie',
            size_bytes: 3000,
            status: 'local_only',
            locked: false,
            preselected: false,
            files: [
                { rel_path: 'Filme/LocalMovie/local.mkv', display_name: 'local.mkv', size_bytes: 3000, is_video: true, preselected: false },
            ],
            seasons: [],
            show_metadata: null,
        },
    ],
    inbox_projects: [
        {
            project_id: 'inbox:SampleRest',
            kind: 'inbox_folder',
            group: 'junk',
            title: 'SampleRest',
            rel_path: 'SampleRest',
            size_bytes: 200,
            status: 'junk',
            locked: false,
            preselected: true,
            files: [
                { rel_path: 'SampleRest/sample.mkv', display_name: 'sample.mkv', size_bytes: 200, is_video: true, preselected: true },
            ],
        },
        {
            project_id: 'inbox:UnprocessedFilm',
            kind: 'inbox_folder',
            group: 'unprocessed',
            title: 'UnprocessedFilm',
            rel_path: 'UnprocessedFilm',
            size_bytes: 9000,
            status: 'unprocessed',
            locked: false,
            preselected: false,
            files: [
                { rel_path: 'UnprocessedFilm/movie.mkv', display_name: 'movie.mkv', size_bytes: 8900, is_video: true, preselected: false },
                { rel_path: 'UnprocessedFilm/movie.nfo', display_name: 'movie.nfo', size_bytes: 100, is_video: false, preselected: false },
            ],
        },
    ],
    summary: {
        preselected_projects: 2,
        preselected_files: 2,
        preselected_bytes: 5200,
        outbox_preselected_projects: 1,
        inbox_preselected_projects: 1,
    },
};

test('E1-AK6: native <dialog>, reassurance bar, removed legacy modal/listeners, and defensive showModal/close', async () => {
    assert.match(indexHtml, /<dialog\s+id="paths-clean-dialog"\s+class="mw-clean-dialog"/);
    assert.equal(indexHtml.includes('id="paths-clean-modal-overlay"'), false);
    assert.match(indexHtml, /NAS- und Cloud-Bestand bleiben unberührt/);
    assert.match(indexHtml, /id="paths-clean-tab-all"[^>]*autofocus/);

    // No unguarded legacy Phase-1 modal listeners left in app.js
    assert.equal(appJs.includes('btn-paths-clean-select-cancel'), false);
    assert.equal(appJs.includes('btn-paths-clean-preview-cancel'), false);
    assert.equal(appJs.includes('btn-paths-clean-back'), false);
    assert.equal(appJs.includes('btn-paths-clean-select-all'), false);
    assert.match(appJs, /document\.getElementById\("btn-paths-clean-close"\)\?\.addEventListener/);
    assert.match(appJs, /document\.getElementById\("tool-btn-convert"\)\?\.addEventListener/);

    // 1. Standard browser dialog API + re-open guard (dialog.open === true does not throw)
    const env = buildCleanupEnv({
        supportDialogApi: true,
        fetchImpl: async () => ({ ok: true, json: async () => SAMPLE_PREVIEW }),
    });
    env.sandbox.openPathsCleanModal(true, true);
    env.sandbox.openPathsCleanModal(true, true); // already open -> must not throw InvalidStateError
    assert.equal(env.dialog.open, true);
    assert.equal(env.dialog.showModalCalls, 1);
    env.sandbox.closePathsCleanModal();
    assert.equal(env.dialog.open, false);
    assert.equal(env.dialog.closeCalls, 1);

    // 2. Minimal mock DOM without showModal/close
    const envMinimal = buildCleanupEnv({
        supportDialogApi: false,
        fetchImpl: async () => ({ ok: true, json: async () => SAMPLE_PREVIEW }),
    });
    envMinimal.sandbox.openPathsCleanModal(true, true);
    assert.equal(envMinimal.dialog.open, true);
    assert.equal(envMinimal.dialog.hasAttribute('open'), true);
    envMinimal.sandbox.closePathsCleanModal();
    assert.equal(envMinimal.dialog.open, false);
    assert.equal(envMinimal.dialog.hasAttribute('open'), false);
});

test('E1-AK6: <details>/<summary> tree (no heading in summary, XSS-safe), Nur Junk isolation, safe execute & F4 two-step confirm', async () => {
    const env = buildCleanupEnv({
        fetchImpl: async (url) => {
            if (url === '/api/paths/preview_clean') return { ok: true, json: async () => SAMPLE_PREVIEW };
            return { ok: true, json: async () => ({ status: 'ok', deleted_files: ['output/Filme/Inception (2010)/Inception.mkv'], deleted_dirs: [] }) };
        },
    });

    await env.sandbox.runPathsCleanScan();

    // Check <details>/<summary> structure, chevron first, NO heading tags inside <summary>, XSS text-only
    const summaries = [];
    const headingsInSummary = [];
    const imgElements = [];
    walkTree(env.list, (node) => {
        if (node.tagName === 'IMG') imgElements.push(node);
        if (node.tagName === 'SUMMARY') {
            summaries.push(node);
            assert.equal(node.children[0]?.classList.contains('mw-clean-chevron'), true, 'Chevron must be left-most child in <summary>');
            walkTree(node, (sub) => {
                if (/^H[1-6]$/.test(sub.tagName)) headingsInSummary.push(sub);
            });
        }
    });
    assert.ok(summaries.length >= 4);
    assert.equal(headingsInSummary.length, 0, 'No heading tags allowed inside <summary>');
    assert.equal(imgElements.length, 0, 'XSS payload must never create <img> element');

    // Preset "Nur Junk": selects ONLY SampleRest/sample.mkv, NEVER UnprocessedFilm/movie.nfo!
    env.sandbox.selectPathsCleanPreset('junk');
    const junkCheckboxes = [];
    walkTree(env.list, (n) => {
        if (n.tagName === 'INPUT' && n.classList.contains('paths-clean-cb-item')) junkCheckboxes.push(n);
    });
    const checkedFiles = junkCheckboxes.filter((c) => c.checked).map((c) => c.getAttribute('data-file'));
    assert.deepEqual(checkedFiles, ['SampleRest/sample.mkv']);

    // Preset "Nur Synchronisierte" -> safe execute sends require_synced: true with 0 alert/confirm
    env.sandbox.selectPathsCleanPreset('synced');
    await env.sandbox.executePathsClean({ confirmedUnverified: false });
    const cleanCall1 = env.fetchCalls.find((c) => c.url === '/api/paths/clean');
    assert.ok(cleanCall1, 'Safe selection must immediately call /api/paths/clean');
    assert.equal(cleanCall1.body.require_synced, true);
    assert.deepEqual(cleanCall1.body.output_files, ['Filme/Inception (2010)/Inception.mkv']);
    assert.equal(env.getAlertCalls(), 0);
    assert.equal(env.getConfirmCalls(), 0);

    // F4: Manually check an unverified file (local_only) -> warning visible, .btn-warning, two-step confirm required
    const allCbs = [];
    walkTree(env.list, (n) => {
        if (n.tagName === 'INPUT' && n.classList.contains('paths-clean-cb-item')) allCbs.push(n);
    });
    const localCb = allCbs.find((c) => c.getAttribute('data-file') === 'Filme/LocalMovie/local.mkv');
    assert.ok(localCb);
    localCb.checked = true;
    localCb.dispatch('change');

    assert.equal(env.unverifiedWarn.classList.contains('hidden'), false, 'Warning must appear for unverified item');
    assert.equal(env.execBtn.classList.contains('btn-warning'), true, 'Execute button must use .btn-warning');

    const cleanCallsBefore = env.fetchCalls.filter((c) => c.url === '/api/paths/clean').length;
    await env.sandbox.executePathsClean({ confirmedUnverified: false });
    assert.equal(
        env.fetchCalls.filter((c) => c.url === '/api/paths/clean').length,
        cleanCallsBefore,
        'First click with unverified item must NOT call /api/paths/clean yet'
    );
    assert.equal(env.unverifiedConfirm.classList.contains('hidden'), false, 'Inline confirmation must appear');

    // Second step: explicit confirm sends require_synced: false
    await env.sandbox.executePathsClean({ confirmedUnverified: true });
    const cleanCallsAfter = env.fetchCalls.filter((c) => c.url === '/api/paths/clean');
    assert.equal(cleanCallsAfter.length, cleanCallsBefore + 1);
    assert.equal(cleanCallsAfter[cleanCallsAfter.length - 1].body.require_synced, false);
    assert.equal(env.getAlertCalls(), 0);
    assert.equal(env.getConfirmCalls(), 0);

    // F5: Manually checking show_metadata held back by unsynced season triggers F4 warning
    const f5Preview = {
        ...SAMPLE_PREVIEW,
        inbox_projects: [],
        outbox_projects: [{
            project_id: 'outbox:Serien/Dark (2017)',
            kind: 'series',
            category: 'Serien',
            title: 'Dark (2017)',
            rel_path: 'Serien/Dark (2017)',
            size_bytes: 3000,
            status: 'incomplete',
            locked: false,
            preselected: true,
            files: [],
            seasons: [
                { season_id: 's1', title: 'Staffel 1', rel_path: 'Serien/Dark (2017)/Staffel 1', episode_count: 1, size_bytes: 1000, status: 'synced', locked: false, preselected: true, files: [{ rel_path: 'Serien/Dark (2017)/Staffel 1/e1.mkv', display_name: 'e1.mkv', size_bytes: 1000, is_video: true, preselected: true }] },
                { season_id: 's2', title: 'Staffel 2', rel_path: 'Serien/Dark (2017)/Staffel 2', episode_count: 1, size_bytes: 1500, status: 'local_only', locked: false, preselected: false, files: [{ rel_path: 'Serien/Dark (2017)/Staffel 2/e2.mkv', display_name: 'e2.mkv', size_bytes: 1500, is_video: true, preselected: false }] },
            ],
            show_metadata: { size_bytes: 500, status: 'synced', locked: false, preselected: false, files: [{ rel_path: 'Serien/Dark (2017)/tvshow.nfo', display_name: 'tvshow.nfo', size_bytes: 500, is_video: false, preselected: false }] },
        }],
    };
    const envF5 = buildCleanupEnv({ fetchImpl: async () => ({ ok: true, json: async () => f5Preview }) });
    await envF5.sandbox.runPathsCleanScan();
    assert.equal(envF5.unverifiedWarn.classList.contains('hidden'), true);
    let nfoCb = null;
    walkTree(envF5.list, (n) => {
        if (n.tagName === 'INPUT' && n.getAttribute('data-file') === 'Serien/Dark (2017)/tvshow.nfo') nfoCb = n;
    });
    assert.ok(nfoCb);
    assert.equal(nfoCb.checked, false);
    nfoCb.checked = true;
    nfoCb.dispatch('change');
    assert.equal(envF5.unverifiedWarn.classList.contains('hidden'), false, 'Manually selecting F5-held show_metadata must trigger F4 warning');
});

test('E1-AK6 regression: failed rescan invalidates previous selection and blocks execution', async () => {
    let failScan = false;
    const env = buildCleanupEnv({
        fetchImpl: async (url) => {
            if (url === '/api/paths/preview_clean') {
                if (failScan) return { ok: false, json: async () => ({ error: 'NAS Timeout' }) };
                return { ok: true, json: async () => SAMPLE_PREVIEW };
            }
            return { ok: true, json: async () => ({ status: 'ok', deleted_files: [], deleted_dirs: [] }) };
        },
    });

    // 1. First scan succeeds and user checks an unverified file
    await env.sandbox.runPathsCleanScan();
    const allCbs = [];
    walkTree(env.list, (n) => {
        if (n.tagName === 'INPUT' && n.classList.contains('paths-clean-cb-item')) allCbs.push(n);
    });
    const localCb = allCbs.find((c) => c.getAttribute('data-file') === 'Filme/LocalMovie/local.mkv');
    assert.ok(localCb);
    localCb.checked = true;
    localCb.dispatch('change');
    assert.equal(env.execBtn.disabled, false);
    assert.equal(env.unverifiedWarn.classList.contains('hidden'), false);

    // 2. Second scan fails -> selection cleared, execute button disabled, warnings hidden
    failScan = true;
    await env.sandbox.runPathsCleanScan();
    assert.equal(env.execBtn.disabled, true, 'Execute button must stay disabled after failed rescan');
    assert.equal(env.unverifiedWarn.classList.contains('hidden'), true, 'Stale warning must be hidden after failed rescan');
    assert.equal(env.unverifiedConfirm.classList.contains('hidden'), true, 'Stale confirm bar must be hidden');
    assert.match(env.summaryEl.textContent, /^0 Dateien ausgewählt/);

    // 3. Direct execute calls (even with confirmedUnverified: true) must NOT send /api/paths/clean
    await env.sandbox.executePathsClean({ confirmedUnverified: false });
    await env.sandbox.executePathsClean({ confirmedUnverified: true });
    assert.equal(env.fetchCalls.filter((c) => c.url === '/api/paths/clean').length, 0, 'Must never submit stale selection without valid preview');
});

function parseHexContrast(fgHex, bgHex) {
    const lum = (hex) => {
        const clean = hex.replace('#', '');
        const [r, g, b] = [0, 2, 4].map((i) => {
            const c = parseInt(clean.slice(i, i + 2), 16) / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const l1 = lum(fgHex);
    const l2 = lum(bgHex);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssVar(cssBlock, varName) {
    const m = cssBlock.match(new RegExp(`${varName}\\s*:\\s*([^;]+);`));
    return m ? m[1].trim() : null;
}

test('E1-AK7: 5-theme token discipline, .btn-warning light-theme contrast >= 4.5:1 via tokens, dialog[open] flex, and no in oklch', () => {
    assert.equal(/\bin\s+oklch\b/i.test(styleCss), false, 'style.css must never use in oklch');

    const rootBlock = styleCss.match(/:root\s*\{([^}]+)\}/)?.[1] || '';
    const lightBlock = styleCss.match(/body\.theme-superfood-light\s*\{([^}]+)\}/)?.[1] || '';
    assert.ok(rootBlock && lightBlock, ':root and body.theme-superfood-light blocks must exist');

    const btnWarnRule = styleCss.match(/\.btn-warning\s*\{([^}]+)\}/)?.[1] || '';
    const lightBtnWarnRule = styleCss.match(/body\.theme-superfood-light\s+\.btn-warning\s*\{([^}]+)\}/)?.[1] || '';
    assert.match(btnWarnRule, /background:\s*var\(--warning-strong\)/);
    assert.match(btnWarnRule, /color:\s*var\(--text-on-warning\)/);
    assert.match(btnWarnRule, /border:\s*1px solid var\(--warning-border\)/);
    assert.equal(/#[0-9a-f]{3,8}/i.test(btnWarnRule), false, '.btn-warning must use CSS tokens, not hardcoded hex');
    assert.match(lightBtnWarnRule, /background:\s*var\(--warning-strong\)/);
    assert.match(lightBtnWarnRule, /color:\s*var\(--text-on-warning\)/);
    assert.equal(/#[0-9a-f]{3,8}/i.test(lightBtnWarnRule), false, 'light theme .btn-warning must use CSS tokens');

    const resolveToken = (block, fallbackBlock, name) => {
        const raw = extractCssVar(block, name) || extractCssVar(fallbackBlock, name) || '';
        const varRef = raw.match(/^var\((--[^)]+)\)$/);
        return varRef ? resolveToken(block, fallbackBlock, varRef[1]) : raw;
    };
    const darkContrast = parseHexContrast(resolveToken(rootBlock, rootBlock, '--text-on-warning'), resolveToken(rootBlock, rootBlock, '--warning-strong'));
    const lightContrast = parseHexContrast(resolveToken(lightBlock, rootBlock, '--text-on-warning'), resolveToken(lightBlock, rootBlock, '--warning-strong'));
    assert.ok(darkContrast >= 4.5, `Expected dark-theme .btn-warning contrast >= 4.5, got ${darkContrast.toFixed(2)}`);
    assert.ok(lightContrast >= 4.5, `Expected light-theme .btn-warning contrast >= 4.5, got ${lightContrast.toFixed(2)}`);

    assert.match(styleCss, /dialog\.mw-clean-dialog\[open\]\s*\{[^}]*display:\s*flex;/);
    assert.match(styleCss, /dialog:modal\s*\{[^}]*overscroll-behavior:\s*contain;/);
    assert.match(styleCss, /dialog::backdrop\s*\{[^}]*overscroll-behavior:\s*contain;/);

    const cleanupBlock = appJs.slice(
        appJs.indexOf('// Medienpfade bereinigen (ROADMAP #107'),
        appJs.indexOf('async function runToolConvert()')
    );
    assert.equal(cleanupBlock.includes('#ff4757'), false);
    assert.equal(cleanupBlock.includes('#2ed573'), false);
    assert.equal(/\balert\s*\(/.test(cleanupBlock), false, 'No alert() in cleanup dialog');
    assert.equal(/\bconfirm\s*\(/.test(cleanupBlock), false, 'No confirm() in cleanup dialog');
});

test('E1-AK8: Cache-busting version >= 139 is synchronous across index.html, app.js (12 imports), and film_wizard.js (3 imports)', () => {
    const appVer = indexHtml.match(/<script\s+type="module"\s+src="app\.js\?v=(\d+)"/);
    const cssVer = indexHtml.match(/<link\s+rel="stylesheet"\s+href="style\.css\?v=(\d+)"/);
    assert.ok(appVer && Number(appVer[1]) >= 139, 'index.html app.js?v must be >= 139');
    assert.ok(cssVer && cssVer[1] === appVer[1], 'style.css?v must match app.js?v');
    assert.match(indexHtml, /href="utilities\.css\?v=1"/, 'utilities.css?v=1 stays unchanged');

    const v = appVer[1];
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(appImports.length, 12, 'app.js must have 12 relative ./js/ imports');
    appImports.forEach((m) => assert.equal(m[1], v));

    const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(wizImports.length, 3, 'film_wizard.js must have 3 relative imports');
    wizImports.forEach((m) => assert.equal(m[1], v));
});

test('107b: empty_dir series/season/seasonless UI, Nur Junk preset, dir-only success message & local_only manual two-step confirm', async () => {
    const emptyDirPreview = {
        nas_state: 'connected',
        nas_message: '',
        cloud_targets_active: [],
        inbox_files: [],
        output_files: [],
        outbox_projects: [
            {
                project_id: 'outbox:Serien/Dragon Ball (1986)',
                kind: 'series',
                category: 'Serien',
                title: 'Dragon Ball (1986)',
                rel_path: 'Serien/Dragon Ball (1986)',
                size_bytes: 0,
                status: 'empty_dir',
                locked: false,
                preselected: true,
                files: [],
                seasons: [
                    {
                        season_id: 'outbox:Serien/Dragon Ball (1986)/Staffel 1',
                        title: 'Staffel 1',
                        rel_path: 'Serien/Dragon Ball (1986)/Staffel 1',
                        episode_count: 0,
                        size_bytes: 0,
                        status: 'empty_dir',
                        locked: false,
                        preselected: true,
                        files: [
                            { rel_path: 'Serien/Dragon Ball (1986)/Staffel 1', display_name: 'Leere Ordnerhülle', size_bytes: 0, is_video: false, is_dir: true, preselected: true },
                        ],
                    },
                ],
                show_metadata: null,
            },
            {
                project_id: 'outbox:Serien/Leere Serie',
                kind: 'series',
                category: 'Serien',
                title: 'Leere Serie',
                rel_path: 'Serien/Leere Serie',
                size_bytes: 0,
                status: 'empty_dir',
                locked: false,
                preselected: true,
                files: [
                    { rel_path: 'Serien/Leere Serie', display_name: 'Leere Ordnerhülle', size_bytes: 0, is_video: false, is_dir: true, preselected: true },
                ],
                seasons: [],
                show_metadata: null,
            },
            {
                project_id: 'outbox:Serien/DupShow',
                kind: 'series',
                category: 'Serien',
                title: 'DupShow',
                rel_path: 'Serien/DupShow',
                size_bytes: 4096,
                status: 'local_only',
                locked: false,
                preselected: false,
                files: [],
                seasons: [
                    {
                        season_id: 'outbox:Serien/DupShow/Staffel 1',
                        title: 'Staffel 1',
                        rel_path: 'Serien/DupShow/Staffel 1',
                        episode_count: 1,
                        size_bytes: 4096,
                        status: 'local_only',
                        locked: false,
                        preselected: false,
                        files: [
                            { rel_path: 'Serien/DupShow/Staffel 1/Ep1.mkv', display_name: 'Ep1.mkv', size_bytes: 4096, is_video: true, preselected: false },
                        ],
                    },
                ],
                show_metadata: null,
            },
        ],
        inbox_projects: [],
        summary: { preselected_projects: 2, preselected_files: 2, preselected_bytes: 0, outbox_preselected_projects: 2, inbox_preselected_projects: 0 },
    };

    const env = buildCleanupEnv({
        fetchImpl: async (url) => {
            if (url === '/api/paths/preview_clean') return { ok: true, json: async () => emptyDirPreview };
            return {
                ok: true,
                json: async () => ({
                    status: 'ok',
                    deleted_files: [],
                    deleted_dirs: ['output/Serien/Dragon Ball (1986)/Staffel 1', 'output/Serien/Dragon Ball (1986)'],
                }),
            };
        },
    });

    await env.sandbox.runPathsCleanScan();

    let dbNode = null;
    let emptySeriesNode = null;
    let dupNode = null;
    walkTree(env.list, (n) => {
        if (n.getAttribute?.('data-project-id') === 'outbox:Serien/Dragon Ball (1986)') dbNode = n;
        if (n.getAttribute?.('data-project-id') === 'outbox:Serien/Leere Serie') emptySeriesNode = n;
        if (n.getAttribute?.('data-project-id') === 'outbox:Serien/DupShow') dupNode = n;
    });
    assert.ok(dbNode && emptySeriesNode && dupNode);

    const badges = [];
    walkTree(dbNode, (n) => {
        if (n.classList.contains('mw-clean-status-badge')) badges.push(n.textContent);
    });
    assert.ok(badges.includes('Leerer Ordner (Rest)'));

    const dbCbs = [];
    walkTree(dbNode, (n) => {
        if (n.tagName === 'INPUT' && n.type === 'checkbox') dbCbs.push(n);
    });
    assert.equal(dbCbs.length, 3, 'Series, Season, and Item checkboxes must exist');
    dbCbs.forEach((cb) => {
        assert.equal(cb.disabled, false);
        assert.equal(cb.checked, true);
    });

    const emptySeriesCbs = [];
    walkTree(emptySeriesNode, (n) => {
        if (n.tagName === 'INPUT' && n.type === 'checkbox') emptySeriesCbs.push(n);
    });
    assert.equal(emptySeriesCbs.length, 2, 'Seasonless empty series must render series & item checkboxes');
    emptySeriesCbs.forEach((cb) => {
        assert.equal(cb.disabled, false);
        assert.equal(cb.checked, true);
    });

    // "Nur Synchronisierte" deselects empty_dir; "Nur Junk" reselects empty_dir
    env.sandbox.selectPathsCleanPreset('synced');
    assert.equal(env.execBtn.disabled, true);
    env.sandbox.selectPathsCleanPreset('junk');
    assert.equal(env.execBtn.disabled, false);
    assert.equal(env.unverifiedWarn.classList.contains('hidden'), true);

    await env.sandbox.executePathsClean({ confirmedUnverified: false });
    const cleanDirCall = env.fetchCalls.find((c) => c.url === '/api/paths/clean');
    assert.ok(cleanDirCall);
    assert.equal(cleanDirCall.body.require_synced, true);
    assert.deepEqual(cleanDirCall.body.output_files.sort(), [
        'Serien/Dragon Ball (1986)/Staffel 1',
        'Serien/Leere Serie',
    ]);
    assert.equal(env.inlineMsg.textContent, '2 leere Ordner wurden in die Quarantäne verschoben.');

    // Unsynced local_only series project (duplicate) has active checkboxes & requires two-step yellow confirm
    env.sandbox.selectPathsCleanPreset('none');
    const dupCbs = [];
    walkTree(dupNode, (n) => {
        if (n.tagName === 'INPUT' && n.type === 'checkbox') dupCbs.push(n);
    });
    assert.equal(dupCbs.length, 3);
    dupCbs.forEach((cb) => {
        assert.equal(cb.disabled, false);
        assert.equal(cb.checked, false);
    });

    const dupItemCb = dupCbs.find((c) => c.classList.contains('paths-clean-cb-item'));
    dupItemCb.checked = true;
    dupItemCb.dispatch('change');
    assert.equal(env.unverifiedWarn.classList.contains('hidden'), false);
    assert.equal(env.execBtn.classList.contains('btn-warning'), true);

    const callsBefore = env.fetchCalls.filter((c) => c.url === '/api/paths/clean').length;
    await env.sandbox.executePathsClean({ confirmedUnverified: false });
    assert.equal(env.fetchCalls.filter((c) => c.url === '/api/paths/clean').length, callsBefore);
    assert.equal(env.unverifiedConfirm.classList.contains('hidden'), false);

    await env.sandbox.executePathsClean({ confirmedUnverified: true });
    const cleanDupCalls = env.fetchCalls.filter((c) => c.url === '/api/paths/clean');
    assert.equal(cleanDupCalls.length, callsBefore + 1);
    assert.equal(cleanDupCalls[cleanDupCalls.length - 1].body.require_synced, false);
    assert.deepEqual(cleanDupCalls[cleanDupCalls.length - 1].body.output_files, ['Serien/DupShow/Staffel 1/Ep1.mkv']);
});
