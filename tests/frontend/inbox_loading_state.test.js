import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fetchSmartInboxSuggestions } from '../../gui/static/js/welcome.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [indexHtmlPath, styleCssPath, appJsPath, filmWizardJsPath] = [
    '../../gui/static/index.html',
    '../../gui/static/style.css',
    '../../gui/static/app.js',
    '../../gui/static/js/film_wizard.js',
].map((p) => path.resolve(__dirname, p));
const jsonRes = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

function createInboxLoadingEnv({ onFetch } = {}) {
    const byId = new Map(), errors = [], fetchCalls = [], sessionStore = {};
    const matches = (el, sel) => el && sel && (sel.startsWith('#') ? el.id === sel.slice(1) : sel.startsWith('.') ? el.classList.contains(sel.slice(1)) : el.tagName === sel.toUpperCase());

    function makeElement(tagName) {
        const classes = new Set(), attrs = new Map(), listeners = {};
        let idVal = '', htmlVal = '', textVal = '';
        const el = {
            tagName: String(tagName).toUpperCase(),
            type: '', value: '', checked: false, disabled: false, style: {}, children: [], dataset: {}, onclick: null,
            get id() { return idVal; },
            set id(v) { idVal = String(v || ''); if (idVal) byId.set(idVal, el); },
            get className() { return Array.from(classes).join(' '); },
            set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
            classList: { add: (...ns) => ns.forEach((n) => n && classes.add(n)), remove: (...ns) => ns.forEach((n) => classes.delete(n)), contains: (n) => classes.has(n) },
            get textContent() { return textVal + el.children.map((c) => c.textContent).join(''); },
            set textContent(v) { textVal = String(v ?? ''); htmlVal = textVal; el.children = []; },
            get innerHTML() { return (el.children.length > 0 && !htmlVal) ? el.children.map((c) => c.innerHTML || c.textContent).join('') : htmlVal; },
            set innerHTML(v) { htmlVal = String(v ?? ''); textVal = htmlVal.replace(/<[^>]*>/g, ''); el.children = []; },
            setAttribute: (k, v) => { attrs.set(k, String(v)); if (k === 'id') el.id = v; if (k === 'class') el.className = v; if (k.startsWith('data-')) el.dataset[k.slice(5)] = String(v); },
            getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
            hasAttribute: (k) => attrs.has(k),
            removeAttribute: (k) => attrs.delete(k),
            appendChild(c) { if (c) { if (c.id) byId.set(c.id, c); el.children.push(c); } return c; },
            addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
            click() {
                if (el.disabled) return;
                const evt = { type: 'click', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} };
                for (const fn of (listeners.click || [])) fn(evt);
                if (typeof el.onclick === 'function') el.onclick(evt);
            },
            querySelectorAll(sel) {
                const out = [], walk = (n) => { for (const ch of n.children || []) { if (matches(ch, sel)) out.push(ch); walk(ch); } };
                walk(el);
                return out;
            },
            querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
        };
        return el;
    }

    const body = makeElement('body');
    const document = {
        cookie: 'mw_csrf_token=test-csrf', hidden: false, visibilityState: 'visible',
        documentElement: { style: { setProperty() {}, removeProperty() {} } }, body,
        createElement: (tag) => makeElement(tag),
        getElementById(id) {
            if (!id) return null;
            if (!byId.has(id)) { const el = makeElement('div'); el.id = id; body.appendChild(el); }
            return byId.get(id);
        },
        querySelectorAll: (sel) => body.querySelectorAll(sel),
        querySelector: (sel) => body.querySelector(sel),
        addEventListener() {},
    };

    document.getElementById('card-smart-inbox');
    const list = document.getElementById('smart-inbox-list');
    list.setAttribute('aria-busy', 'true');
    const freshness = document.getElementById('smart-inbox-freshness');
    const refreshBtn = document.getElementById('btn-inbox-refresh');

    const baseFetch = async (url, options = {}) => {
        fetchCalls.push({ url: String(url), options });
        return (onFetch && await onFetch(String(url), options)) || jsonRes({ suggestions: [], updated_at: 1700000000, codecs_complete: true });
    };

    const sandbox = {
        window: { fetch: baseFetch, location: { reload() {} }, scrollTo() {}, addEventListener() {} },
        document, fetch: baseFetch, Headers: class Headers {}, URLSearchParams,
        formatBytes: (b) => `${b} B`, cleanSeriesName: (s) => String(s || ''),
        console: { log() {}, warn() {}, error: (...args) => errors.push(args.map((a) => (a && a.message ? a.message : String(a))).join(' ')) },
        sessionStorage: { getItem: (k) => (k in sessionStore ? sessionStore[k] : null), setItem: (k, v) => { sessionStore[k] = String(v); }, removeItem: (k) => { delete sessionStore[k]; } },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    };
    sandbox.globalThis = sandbox;
    const stripped = fs.readFileSync(appJsPath, 'utf8').replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
    vm.createContext(sandbox);
    vm.runInContext(stripped, sandbox);
    return { sandbox, document, list, freshness, refreshBtn, fetchCalls, errors };
}

test('E1-AK3(a) & E1-AK4: index.html skeleton, freshness, refresh button, CSS variables, and cache-buster sync', () => {
    const [indexHtml, styleCss, appJs, filmWizardJs] = [indexHtmlPath, styleCssPath, appJsPath, filmWizardJsPath].map((p) => fs.readFileSync(p, 'utf8'));

    assert.match(indexHtml, /id="smart-inbox-list"[^>]*aria-busy="true"/);
    assert.match(indexHtml, /class="smart-inbox-skeleton"/);
    assert.match(indexHtml, /id="smart-inbox-freshness"/);
    assert.match(indexHtml, /<button[^>]*type="button"[^>]*id="btn-inbox-refresh"[\s\S]*?Neu scannen<\/button>/);

    for (const sel of ['.smart-inbox-skeleton', '.smart-inbox-analysis-chip', '.smart-inbox-freshness', '.smart-inbox-error']) {
        const idx = styleCss.indexOf(sel);
        assert.ok(idx > 0);
        assert.doesNotMatch(styleCss.slice(idx, styleCss.indexOf('}', idx) + 1), /#[0-9a-fA-F]{3,8}|\brgba?\s*\(|\bhsla?\s*\(/i);
    }

    const cssMatch = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const jsMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(cssMatch && Number(cssMatch[1]) >= 72 && jsMatch && Number(jsMatch[1]) >= 128);
    const expectedVer = jsMatch[1];

    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(appImports.length, 12);
    assert.equal(wizImports.length, 3);
    [...appImports, ...wizImports].forEach((m) => assert.equal(m[1], expectedVer));
    assert.equal(typeof fetchSmartInboxSuggestions, 'function');
});

test('E1-AK3(b): updateHomepageData starts inbox fetch in parallel and skips phase=full when codecs_complete===true', async () => {
    let resolveStats;
    const statsP = new Promise((r) => { resolveStats = r; });
    const nowSec = Math.floor(Date.now() / 1000) - 7;

    const env = createInboxLoadingEnv({
        onFetch: async (url) => {
            if (url === '/api/stats') return statsP;
            if (url === '/api/inbox/analyze?phase=structure') {
                return jsonRes({
                    suggestions: [{ project: 'CachedMovie.2024.mkv', media_type: 'movie', video_count: 1, codec_checked: true, reasons: ['Film erkannt'] }],
                    updated_at: nowSec, codecs_complete: true,
                });
            }
            return null;
        },
    });

    const homepageP = env.sandbox.updateHomepageData({ metrics_loading: false });
    await new Promise((r) => setImmediate(r));

    assert.deepEqual(env.fetchCalls.map((c) => c.url).filter((u) => u.startsWith('/api/inbox/analyze')), ['/api/inbox/analyze?phase=structure']);
    assert.equal(env.list.getAttribute('aria-busy'), 'false');
    assert.equal(env.list.children.length, 1);
    assert.match(env.freshness.textContent, /^Aktualisiert vor \d+ s$/);

    resolveStats(jsonRes({}));
    await homepageP;
    assert.deepEqual(env.fetchCalls.map((c) => c.url).filter((u) => u.startsWith('/api/inbox/analyze')), ['/api/inbox/analyze?phase=structure']);
});

test('E1-AK3(b): two-phase progressive render shows .smart-inbox-analysis-chip and sequence guard ignores stale phase=full', async () => {
    let resolveFirstFull, structCalls = 0;
    const firstFullP = new Promise((r) => { resolveFirstFull = r; });

    const env = createInboxLoadingEnv({
        onFetch: async (url) => {
            if (url === '/api/inbox/analyze?phase=structure') {
                structCalls++;
                return jsonRes({
                    suggestions: [{ project: `Show.S01E0${structCalls}`, media_type: 'tv', video_count: 1, codec_checked: false, reasons: ['Serie erkannt'] }],
                    updated_at: Math.floor(Date.now() / 1000) - 3, codecs_complete: false,
                });
            }
            if (url === '/api/inbox/analyze?phase=full') return firstFullP;
            if (url === '/api/inbox/analyze?phase=structure&force=1') {
                return jsonRes({
                    suggestions: [{ project: 'FreshShow.S02E01', media_type: 'tv', video_count: 1, codec_checked: true, reasons: ['Serie erkannt'] }],
                    updated_at: Math.floor(Date.now() / 1000), codecs_complete: true,
                });
            }
            return null;
        },
    });

    const firstRun = env.sandbox.refreshSmartInbox({ force: false });
    await new Promise((r) => setImmediate(r));
    assert.equal(env.list.children.length, 1);
    assert.match(env.list.children[0].innerHTML, /smart-inbox-analysis-chip[\s\S]*Medienanalyse läuft…/);

    await env.sandbox.refreshSmartInbox({ force: true });
    assert.equal(env.list.children[0].getAttribute('data-project'), 'FreshShow.S02E01');

    resolveFirstFull(jsonRes({
        suggestions: [{ project: 'StaleShow.S01E01', media_type: 'tv', video_count: 1, codec_checked: true, reasons: [] }],
        updated_at: 100, codecs_complete: true,
    }));
    await firstRun;
    assert.equal(env.list.children[0].getAttribute('data-project'), 'FreshShow.S02E01');
});

test('E1-AK3(c): error state with retry button on HTTP 500 / network error and single-dispatch force=1 refresh', async () => {
    let shouldFail = true, resolveForceFull;
    const forceFullP = new Promise((r) => { resolveForceFull = r; });

    const env = createInboxLoadingEnv({
        onFetch: async (url) => {
            if (shouldFail) return jsonRes({ error: 'Inbox nicht lesbar', suggestions: [] }, false, 500);
            if (url === '/api/inbox/analyze?phase=structure&force=1') {
                return jsonRes({
                    suggestions: [{ project: 'Recovered.2024.mkv', media_type: 'movie', video_count: 1, codec_checked: false, reasons: [] }],
                    updated_at: Math.floor(Date.now() / 1000) - 2, codecs_complete: false,
                });
            }
            if (url === '/api/inbox/analyze?phase=full&force=1') return forceFullP;
            return null;
        },
    });

    await env.sandbox.refreshSmartInbox({ force: false });
    assert.ok(env.errors.length >= 1);
    assert.equal(env.list.getAttribute('aria-busy'), 'false');
    const errBox = env.list.querySelector('.smart-inbox-error');
    assert.ok(errBox && errBox.getAttribute('role') === 'alert');
    const retryBtn = env.document.getElementById('btn-inbox-retry');
    assert.ok(retryBtn && retryBtn.textContent === 'Erneut versuchen');
    assert.equal(env.freshness.textContent, '');

    shouldFail = false;
    env.fetchCalls.length = 0;
    retryBtn.click();
    await new Promise((r) => setImmediate(r));
    assert.equal(env.freshness.textContent, 'Wird aktualisiert…');
    assert.deepEqual(env.fetchCalls.map((c) => c.url), [
        '/api/inbox/analyze?phase=structure&force=1',
        '/api/inbox/analyze?phase=full&force=1',
    ]);

    resolveForceFull(jsonRes({
        suggestions: [{ project: 'Recovered.2024.mkv', media_type: 'movie', video_count: 1, codec_checked: true, reasons: ['Film erkannt'] }],
        updated_at: Math.floor(Date.now() / 1000) - 5, codecs_complete: true,
    }));
    await new Promise((r) => setImmediate(r));

    assert.equal(env.list.children[0].getAttribute('data-project'), 'Recovered.2024.mkv');
    assert.doesNotMatch(env.list.children[0].innerHTML, /smart-inbox-analysis-chip/);
    assert.match(env.freshness.textContent, /^Aktualisiert vor \d+ s$/);

    env.fetchCalls.length = 0;
    env.refreshBtn.click();
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(
        env.fetchCalls.map((c) => c.url).filter((u) => u.startsWith('/api/inbox/analyze')),
        [
            '/api/inbox/analyze?phase=structure&force=1',
            '/api/inbox/analyze?phase=full&force=1',
        ],
    );
    assert.ok(
        env.fetchCalls.some((c) => c.url === '/api/cleanup/suggest?force=1'),
        'Clicking #btn-inbox-refresh must also refresh /api/cleanup/suggest?force=1',
    );
});
