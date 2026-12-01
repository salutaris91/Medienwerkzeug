import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexHtmlPath = path.resolve(__dirname, '../../gui/static/index.html');
const styleCssPath = path.resolve(__dirname, '../../gui/static/style.css');
const appJsPath = path.resolve(__dirname, '../../gui/static/app.js');
const filmWizardJsPath = path.resolve(__dirname, '../../gui/static/js/film_wizard.js');

const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
const styleCss = fs.readFileSync(styleCssPath, 'utf8');
const appJs = fs.readFileSync(appJsPath, 'utf8');
const filmWizardJs = fs.readFileSync(filmWizardJsPath, 'utf8');

const jsonRes = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

function createHomepageEnv({ onFetch, missingIds = [] } = {}) {
    const byId = new Map();
    const missing = new Set(missingIds);
    const fetchCalls = [];
    const errors = [];
    const innerHtmlWrites = [];

    const matches = (el, sel) => {
        if (!el || !sel) return false;
        if (sel.startsWith('#')) return el.id === sel.slice(1);
        if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
        return el.tagName === sel.toUpperCase();
    };

    function makeElement(tagName) {
        const classes = new Set();
        const attrs = new Map();
        let idVal = '';
        let textVal = '';
        let htmlVal = '';
        const el = {
            tagName: String(tagName).toUpperCase(),
            value: '',
            title: '',
            colSpan: 1,
            style: {
                setProperty(k, v) { this[k] = String(v ?? ''); },
                removeProperty(k) { delete this[k]; },
                getPropertyValue(k) { return this[k] || ''; },
            },
            children: [],
            dataset: {},
            get id() { return idVal; },
            set id(v) { idVal = String(v || ''); if (idVal) byId.set(idVal, el); },
            get className() { return Array.from(classes).join(' '); },
            set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
            classList: {
                add: (...ns) => ns.forEach((n) => n && classes.add(n)),
                remove: (...ns) => ns.forEach((n) => classes.delete(n)),
                contains: (n) => classes.has(n),
                toggle(n, force) {
                    const shouldAdd = force === undefined ? !classes.has(n) : Boolean(force);
                    if (shouldAdd && n) classes.add(n);
                    else classes.delete(n);
                    return shouldAdd;
                },
            },
            get textContent() { return textVal + el.children.map((c) => c.textContent).join(''); },
            set textContent(v) { textVal = String(v ?? ''); htmlVal = ''; el.children = []; },
            get innerHTML() { return htmlVal; },
            set innerHTML(v) {
                htmlVal = String(v ?? '');
                innerHtmlWrites.push({ id: idVal, tag: el.tagName, html: htmlVal });
                el.children = [];
                textVal = '';
                const tagRe = /<(img|script)\b[^>]*>/gi;
                let m;
                while ((m = tagRe.exec(htmlVal)) !== null) {
                    el.children.push(makeElement(m[1]));
                }
            },
            setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = v; if (k === 'class') el.className = v; },
            getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
            removeAttribute(k) { attrs.delete(k); },
            replaceChildren(...nodes) {
                el.children = [];
                textVal = '';
                htmlVal = '';
                for (const n of nodes) {
                    if (typeof n === 'string') {
                        const txt = makeElement('#text');
                        txt.textContent = n;
                        el.appendChild(txt);
                    } else if (n) {
                        el.appendChild(n);
                    }
                }
            },
            appendChild(child) {
                if (child) {
                    if (child.id) byId.set(child.id, child);
                    el.children.push(child);
                }
                return child;
            },
            addEventListener() {},
            querySelectorAll(sel) {
                const out = [];
                const walk = (node) => {
                    for (const ch of node.children || []) {
                        if (matches(ch, sel)) out.push(ch);
                        walk(ch);
                    }
                };
                walk(el);
                return out;
            },
            querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
        };
        return el;
    }

    const body = makeElement('body');
    const document = {
        cookie: 'mw_csrf_token=test-csrf',
        hidden: false,
        visibilityState: 'visible',
        body,
        documentElement: { style: { setProperty() {}, removeProperty() {} } },
        createElement: (tag) => makeElement(tag),
        getElementById(id) {
            if (!id || missing.has(id)) return null;
            if (!byId.has(id)) {
                const el = makeElement('div');
                el.id = id;
                body.appendChild(el);
            }
            return byId.get(id);
        },
        querySelectorAll: (sel) => body.querySelectorAll(sel),
        querySelector: (sel) => body.querySelector(sel),
        addEventListener() {},
    };

    const baseFetch = async (url, options = {}) => {
        const urlStr = String(url);
        fetchCalls.push({ url: urlStr, options });
        if (onFetch) {
            const custom = await onFetch(urlStr, options);
            if (custom !== undefined) return custom;
        }
        return jsonRes({ suggestions: [], updated_at: 1700000000, codecs_complete: true });
    };

    const sandbox = {
        window: { fetch: baseFetch, location: { reload() {} }, scrollTo() {}, addEventListener() {}, AppCapabilities: { runtime: 'native' } },
        document,
        fetch: baseFetch,
        Headers: class Headers {},
        URLSearchParams,
        formatBytes: (b) => `${Number(b) || 0} B`,
        cleanSeriesName: (s) => String(s || ''),
        console: { log() {}, warn() {}, error: (...args) => errors.push(args.map((a) => (a?.message || String(a))).join(' ')) },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        setTimeout: (fn) => { fn(); return 1; },
        clearTimeout() {},
        setInterval: () => 1,
        clearInterval() {},
    };
    sandbox.globalThis = sandbox;

    const stripped = appJs.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
    vm.createContext(sandbox);
    vm.runInContext(stripped, sandbox);

    return { sandbox, document, body, fetchCalls, errors, innerHtmlWrites };
}

test('E1-AK1 (Polling): 6s loadStatus polling does not trigger recurring /api/stats fetches', async () => {
    assert.match(appJs, /setInterval\(\s*loadStatus\s*,\s*6000\s*\)/);

    const statusPayload = {
        nas_status: 'connected',
        nas_details: { enabled: true, has_root: true, status: 'connected' },
        projects: [],
        project_types: {},
        streamfab_downloads: [],
        metrics_loading: false,
        inbox_bytes: 0,
        outbox_bytes: 0,
    };
    const statsPayload = {
        nas: { available: true, name: 'NAS', used: 100, total: 1000, free: 900, used_percent: 10, path: '/nas' },
        stats: { saved_bytes: 50, ratio_percent: 25, size_in_total: 200, size_out_total: 150, total_files: 1, average_ratio: 0.75 },
        history: [],
    };

    const env = createHomepageEnv({
        onFetch: async (url) => {
            if (url === '/api/status') return jsonRes(statusPayload);
            if (url === '/api/stats') return jsonRes(statsPayload);
            return jsonRes({ suggestions: [], updated_at: 1700000000, codecs_complete: true });
        },
    });

    await env.sandbox.loadDashboard();
    await env.sandbox.loadStatus();
    // Simulate 3x 6s timer ticks
    for (let i = 0; i < 3; i++) {
        await env.sandbox.loadStatus();
    }

    const statsCalls = env.fetchCalls.filter((c) => c.url === '/api/stats');
    const statusCalls = env.fetchCalls.filter((c) => c.url === '/api/status');
    assert.equal(statsCalls.length, 1, 'Expected at most 1 initial /api/stats call across 3x 6s status polls');
    assert.equal(statusCalls.length, 4, 'Expected initial + 3 recurring /api/status polls');
});

test('E1-AK2 (XSS): loadDashboard renders payloads via DOM/textContent without img/script injection and handles malformed history', async () => {
    const xssPayload = '<img src=x onerror="alert(1)">';
    const scriptPayload = '<script>alert(1)</script>';

    const env = createHomepageEnv({
        onFetch: async (url) => {
            if (url === '/api/stats') {
                return jsonRes({
                    nas: { available: false, name: 'NAS', error: xssPayload, path: '/nas' },
                    stats: { saved_bytes: 500, ratio_percent: 50, size_in_total: 1000, size_out_total: 500, total_files: 2, average_ratio: 0.5 },
                    history: [
                        { timestamp: 1700000000, codec: xssPayload, quality: scriptPayload, size_in: 1000, size_out: 500, ratio: 0.5 },
                        { timestamp: 0, codec: null, quality: undefined, size_in: 'invalid', size_out: null, ratio: Number.NaN },
                    ],
                });
            }
            return jsonRes({});
        },
    });

    await env.sandbox.loadDashboard();

    assert.equal(env.body.querySelectorAll('img').length, 0, 'No <img> elements may be injected');
    assert.equal(env.body.querySelectorAll('script').length, 0, 'No <script> elements may be injected');
    assert.equal(env.innerHtmlWrites.length, 0, 'loadDashboard must not write innerHTML');

    const nasDetail = env.document.getElementById('nas-usage-detail-text');
    const barChart = env.document.getElementById('dashboard-bar-chart');
    const tbody = env.document.getElementById('dashboard-history-tbody');
    assert.ok(nasDetail.textContent.includes(xssPayload), 'nas.error must appear literally as textContent');
    assert.ok(barChart.textContent.includes(xssPayload), 'bar tooltip codec must appear literally as textContent');
    assert.ok(barChart.textContent.includes(scriptPayload), 'bar tooltip quality must appear literally as textContent');
    assert.ok(tbody.textContent.includes(xssPayload.toUpperCase()), 'history table codec must appear literally as textContent');
    assert.ok(tbody.textContent.includes(scriptPayload), 'history table quality must appear literally as textContent');
    assert.equal(tbody.children.length, 2, 'Malformed second history row must not break table rendering');

    // Also test error.message path on network/throw error
    const errEnv = createHomepageEnv({
        onFetch: async (url) => {
            if (url === '/api/stats') throw new Error(scriptPayload);
            return jsonRes({});
        },
    });
    await errEnv.sandbox.loadDashboard();
    assert.equal(errEnv.body.querySelectorAll('script').length, 0, 'Catch path must not inject <script>');
    assert.equal(errEnv.innerHtmlWrites.length, 0, 'Catch path must not write innerHTML');
    assert.ok(errEnv.document.getElementById('dashboard-history-tbody').textContent.includes(scriptPayload));
});

test('E1-AK3 (Dead blocks & null-guards): removed dead IDs/writers and null-safe hero NAS controls', async () => {
    const removedHtmlIds = [
        'dashboard-queue-compact', 'queue-compact-spinner', 'queue-compact-status-text', 'btn-queue-compact-open',
        'backup-target-title', 'backup-target-status', 'backup-target-desc', 'backup-target-capacity-row',
        'backup-target-progress', 'backup-target-usage-text', 'hero-nas-badge', 'hero-streamfab-badge',
    ];
    for (const id of removedHtmlIds) {
        assert.equal(indexHtml.includes(`id="${id}"`), false, `index.html must remove #${id}`);
    }

    for (const keptId of ['hero-nas-connection-info', 'hero-nas-info-message', 'btn-hero-connect-nas', 'btn-hero-refresh-nas', 'view-empty', 'card-smart-inbox', 'smart-inbox-list']) {
        assert.equal(indexHtml.includes(`id="${keptId}"`), true, `index.html must keep #${keptId}`);
    }

    const removedJsIds = [
        'hero-nas-progress', 'hero-nas-usage-text', 'hero-storage-label',
        'hero-saved-space', 'hero-converted-files-text', 'hero-streamfab-badge', 'hero-nas-badge',
    ];
    for (const id of removedJsIds) {
        assert.equal(appJs.includes(`getElementById("${id}")`), false, `app.js must not query #${id}`);
        assert.equal(appJs.includes(`getElementById('${id}')`), false, `app.js must not query #${id}`);
    }

    // Null-safety when heroConnectBtn & heroRefreshBtn are absent from DOM
    const env = createHomepageEnv({ missingIds: ['btn-hero-connect-nas', 'btn-hero-refresh-nas'] });
    const nasStates = [
        { enabled: false, has_root: true, status: 'offline' },
        { enabled: true, has_root: false, status: 'offline' },
        { enabled: true, has_root: true, status: 'connected_but_no_library_paths', error_message: 'Keine Pfade' },
        { enabled: true, has_root: true, status: 'connected', reachable_ip: '192.168.1.10' },
        { enabled: true, has_root: true, status: 'available_not_mounted', reachable_ip: '<img src=x onerror=alert(1)>' },
        { enabled: true, has_root: true, status: 'offline', checked_ips: ['192.168.1.10'], error_message: 'Timeout' },
    ];
    for (const details of nasStates) {
        await assert.doesNotReject(() => env.sandbox.updateHomepageData({ metrics_loading: false, nas_details: details }));
        const infoContainer = env.document.getElementById('hero-nas-connection-info');
        if (details.status === 'connected') {
            assert.equal(infoContainer.style.display, 'none', 'Connected state hides redundant NAS info block');
        } else {
            assert.equal(infoContainer.style.display, 'block', `Non-connected state (${details.status}) shows NAS info block`);
        }
    }
    assert.equal(env.body.querySelectorAll('img').length, 0, 'reachable_ip payload must not inject <img>');
});

test('E1-AK4 (False alarms): outbox below threshold is neutral and metrics_loading keeps warning banner hidden', async () => {
    const env = createHomepageEnv();
    const warningBanner = env.document.getElementById('folder-size-warning');
    const outboxDisplay = env.document.getElementById('outbox-size-display');
    const threshOutboxInput = env.document.getElementById('set-monitor-outbox-gb');
    threshOutboxInput.value = '50';
    warningBanner.classList.add('hidden');

    // metrics_loading === true must NOT reveal #folder-size-warning
    await env.sandbox.updateHomepageData({ metrics_loading: true, inbox_bytes: 0, outbox_bytes: 0 });
    assert.equal(warningBanner.classList.contains('hidden'), true, 'metrics_loading must keep #folder-size-warning hidden');

    // outbox_bytes > 0 below threshold (5 GB < 50 GB) -> neutral var(--text-muted), not var(--danger)
    const fiveGb = 5 * (1024 ** 3);
    await env.sandbox.updateHomepageData({ metrics_loading: false, inbox_bytes: 0, outbox_bytes: fiveGb, outbox_size_gb: 5.0 });
    assert.equal(outboxDisplay.style.color, 'var(--text-muted)');
    assert.notEqual(outboxDisplay.style.color, 'var(--danger)');
    assert.equal(warningBanner.classList.contains('hidden'), true);

    // outbox_bytes above threshold (60 GB > 50 GB) -> warning color & banner shown
    const sixtyGb = 60 * (1024 ** 3);
    await env.sandbox.updateHomepageData({ metrics_loading: false, inbox_bytes: 0, outbox_bytes: sixtyGb, outbox_size_gb: 60.0 });
    assert.notEqual(outboxDisplay.style.color, 'var(--text-muted)');
    assert.equal(warningBanner.classList.contains('hidden'), false);
});

test('E1-AK5 (Header markup): balanced divs in .app-header and opening .status-indicators before #header-queue-btn', () => {
    const headerMatch = indexHtml.match(/<header\s+class="app-header">([\s\S]*?)<\/header>/);
    assert.ok(headerMatch, 'index.html must contain <header class="app-header">');
    const headerInner = headerMatch[1];

    const indicatorsMatches = headerInner.match(/<div\s+class="status-indicators">/g) || [];
    assert.equal(indicatorsMatches.length, 1, 'Expected exactly one <div class="status-indicators"> in header');
    assert.match(headerInner, /<div\s+class="status-indicators">\s*<button[^>]*id="header-queue-btn"/);

    const divTokens = headerInner.match(/<\/?div\b[^>]*>/g) || [];
    let depth = 0;
    for (const token of divTokens) {
        depth += token.startsWith('</') ? -1 : 1;
        assert.ok(depth >= 0, 'Header div nesting must never go negative');
    }
    assert.equal(depth, 0, 'Header <div> tags must be strictly balanced');
});

test('E1-AK6 (Docker NAS badge): style.css keeps #nas-status-container visible in Docker while hiding #btn-connect-nas', () => {
    const dockerBlockMatch = styleCss.match(/\/\* Docker Runtime Overrides \*\/([\s\S]*?)display:\s*none\s*!important;/);
    assert.ok(dockerBlockMatch, 'style.css must contain Docker Runtime Overrides display:none block');
    assert.equal(dockerBlockMatch[1].includes('#nas-status-container'), false, 'Docker override must not hide #nas-status-container');
    assert.equal(dockerBlockMatch[1].includes('#btn-connect-nas'), true, 'Docker override must still hide #btn-connect-nas');
});

test('E1-AK7 (Theme & hover hygiene): token header with fallback, no oklab/oklch bug, no pink hover, readable apple-black, calm static cards', () => {
    const headerRuleMatch = styleCss.match(/\.app-header\s*\{([^}]+)\}/);
    assert.ok(headerRuleMatch, '.app-header rule must exist');
    const headerBody = headerRuleMatch[1];
    assert.equal(headerBody.includes('rgba(15, 23, 42, 0.8)'), false, '.app-header must not hardcode navy rgba');
    const solidIdx = headerBody.indexOf('background: var(--bg-surface);');
    const mixIdx = headerBody.indexOf('color-mix(in oklab, var(--bg-surface) 88%, transparent)');
    assert.ok(solidIdx >= 0, '.app-header must declare solid background: var(--bg-surface);');
    assert.ok(mixIdx > solidIdx, '.app-header must place color-mix(in oklab, ...) after solid fallback');

    assert.equal(/\bin\s+oklch\b/i.test(styleCss), false, 'style.css must not use "in oklch"');

    const btnHoverMatch = styleCss.match(/\.btn-primary:hover\s*\{([^}]+)\}/);
    assert.ok(btnHoverMatch, '.btn-primary:hover rule must exist');
    assert.equal(btnHoverMatch[1].includes('#f472b6'), false, '.btn-primary:hover must not use #f472b6');
    assert.equal(btnHoverMatch[1].includes('#a78bfa'), false, '.btn-primary:hover must not use #a78bfa');

    const appleBtnMatch = styleCss.match(/body\.theme-apple-black\s+\.btn-primary\s*\{([^}]+)\}/);
    assert.ok(appleBtnMatch, 'body.theme-apple-black .btn-primary rule must exist');
    assert.match(appleBtnMatch[1], /background:\s*var\(--accent\)/);
    assert.match(appleBtnMatch[1], /color:\s*#ffffff/i);
    assert.equal(styleCss.includes('linear-gradient(135deg, #ffffff 0%, #0071e3 100%)'), false);

    assert.equal(/\.card::before\s*\{/.test(styleCss), false, 'Static .card must not have ::before spotlight');
    assert.equal(/\.card:hover\s*\{[^}]*translateY\(-2px\)/.test(styleCss), false, 'Static .card must not lift on hover');
    assert.ok(/\.interactive-card::before\s*\{/.test(styleCss), '.interactive-card keeps ::before spotlight');
    assert.ok(/\.interactive-card:hover\s*\{[^}]*translateY\(-2px\)/.test(styleCss), '.interactive-card keeps hover lift');
    assert.ok(/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(styleCss), 'prefers-reduced-motion media query remains active');
});

test('E1-AK8 (Cache-Busting): synchronized ?v>=132 across index.html, app.js (12 imports), and film_wizard.js (3 imports)', () => {
    const styleMatch = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const appMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(styleMatch, 'index.html must contain style.css?v=<number>');
    assert.ok(appMatch, 'index.html must contain app.js?v=<number>');
    const version = appMatch[1];
    assert.ok(Number(version) >= 132, `Expected cache-busting version >= 132, got ${version}`);
    assert.equal(styleMatch[1], version);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(appImports.length, 12);
    assert.equal(wizImports.length, 3);
    for (const m of [...appImports, ...wizImports]) {
        assert.equal(m[1], version);
    }
});

test('E1-AK9 (Edge-Trigger): renderQueue fires loadDashboard once on active->idle transition with re-entry guard', async () => {
    let resolveFirstStats;
    let statsCallCount = 0;
    const statsPayload = {
        nas: { available: true, name: 'NAS', used: 10, total: 100, free: 90, used_percent: 10, path: '/nas' },
        stats: { saved_bytes: 0, ratio_percent: 0, size_in_total: 0, size_out_total: 0, total_files: 0, average_ratio: 0 },
        history: [],
    };

    const env = createHomepageEnv({
        onFetch: async (url) => {
            if (url === '/api/stats') {
                statsCallCount++;
                if (statsCallCount === 1) {
                    return new Promise((resolve) => { resolveFirstStats = () => resolve(jsonRes(statsPayload)); });
                }
                return jsonRes(statsPayload);
            }
            return jsonRes({});
        },
    });
    const flush = () => new Promise((r) => setImmediate(r));

    // Initial undefined -> idle must NOT trigger
    env.sandbox.renderQueue([]);
    await flush();
    assert.equal(statsCallCount, 0, 'Initial idle queue must not fire loadDashboard');

    // idle -> idle must NOT trigger
    env.sandbox.renderQueue([{ id: '0', status: 'completed' }]);
    await flush();
    assert.equal(statsCallCount, 0, 'idle -> idle must not fire loadDashboard');

    // idle -> active and active -> active must NOT trigger
    env.sandbox.renderQueue([{ id: '1', status: 'running' }]);
    env.sandbox.renderQueue([{ id: '1', status: 'running' }]);
    await flush();
    assert.equal(statsCallCount, 0, 'active -> active must not fire loadDashboard');

    // active -> idle triggers exactly 1 /api/stats fetch
    env.sandbox.renderQueue([{ id: '1', status: 'completed' }]);
    await flush();
    assert.equal(statsCallCount, 1, 'active -> idle must trigger loadDashboard once');

    // Subsequent idle -> idle must NOT trigger again
    env.sandbox.renderQueue([{ id: '1', status: 'completed' }]);
    await flush();
    assert.equal(statsCallCount, 1, 'Repeated idle after completion must not re-trigger');

    // Re-entry guard: while first fetch is still in-flight, another active -> idle must NOT start a second fetch
    env.sandbox.renderQueue([{ id: '2', status: 'running' }]);
    env.sandbox.renderQueue([{ id: '2', status: 'completed' }]);
    await flush();
    assert.equal(statsCallCount, 1, 'Re-entry guard blocks overlapping loadDashboard while in-flight');

    // Once first fetch settles, a fresh active -> idle triggers once more
    resolveFirstStats();
    await flush();
    await flush();
    env.sandbox.renderQueue([{ id: '3', status: 'running' }]);
    env.sandbox.renderQueue([]);
    await flush();
    assert.equal(statsCallCount, 2, 'New active -> idle after settlement triggers one fresh fetch');
});
