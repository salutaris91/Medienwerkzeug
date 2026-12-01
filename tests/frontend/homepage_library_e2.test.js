import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexHtml = fs.readFileSync(path.resolve(__dirname, '../../gui/static/index.html'), 'utf8');
const styleCss = fs.readFileSync(path.resolve(__dirname, '../../gui/static/style.css'), 'utf8');
const appJs = fs.readFileSync(path.resolve(__dirname, '../../gui/static/app.js'), 'utf8');
const filmWizardJs = fs.readFileSync(path.resolve(__dirname, '../../gui/static/js/film_wizard.js'), 'utf8');
const roadmapMd = fs.readFileSync(path.resolve(__dirname, '../../ROADMAP.md'), 'utf8');

const jsonRes = (data, ok = true, status = 200) => ({ ok, status, json: async () => data });

function extractViewEmptyHtml() {
    const startIdx = indexHtml.indexOf('<div id="view-empty"');
    const endIdx = indexHtml.indexOf('<!-- STATE: FOLDER WORKFLOW -->');
    assert.ok(startIdx >= 0 && endIdx > startIdx, 'Could not locate #view-empty block in index.html');
    return indexHtml.slice(startIdx, endIdx);
}

function createHomepageE2Env({ onFetch } = {}) {
    const byId = new Map();
    const fetchCalls = [];
    const errors = [];
    const innerHtmlWrites = [];

    function makeElement(tagName) {
        const classes = new Set();
        const attrs = new Map();
        const listeners = new Map();
        let idVal = '';
        let textVal = '';
        let htmlVal = '';
        const el = {
            tagName: String(tagName).toUpperCase(),
            value: '',
            title: '',
            colSpan: 1,
            open: false,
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
            },
            setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = v; if (k === 'class') el.className = v; },
            getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
            hasAttribute(k) { return attrs.has(k); },
            removeAttribute(k) { attrs.delete(k); },
            appendChild(child) {
                if (child) {
                    if (child.id) byId.set(child.id, child);
                    el.children.push(child);
                }
                return child;
            },
            addEventListener(type, fn) {
                if (!listeners.has(type)) listeners.set(type, []);
                listeners.get(type).push(fn);
            },
            click() {
                (listeners.get('click') || []).forEach((fn) => fn({ type: 'click', target: el, preventDefault() {} }));
            },
            querySelectorAll() { return []; },
            querySelector() { return null; },
        };
        return el;
    }

    const body = makeElement('body');
    for (const m of indexHtml.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)\bid="([^"]+)"([^>]*)>/g)) {
        const tagName = m[1];
        const attrsStr = `${m[2] || ''} ${m[4] || ''}`;
        const id = m[3];
        if (byId.has(id)) continue;
        const el = makeElement(tagName);
        el.id = id;
        const classMatch = attrsStr.match(/\bclass="([^"]*)"/);
        if (classMatch) el.className = classMatch[1];
        const styleMatch = attrsStr.match(/\bstyle="([^"]*)"/);
        if (styleMatch && /display\s*:\s*none/i.test(styleMatch[1])) {
            el.style.display = 'none';
        }
        if (tagName.toLowerCase() === 'details' && /\bopen\b/.test(attrsStr)) {
            el.open = true;
            el.setAttribute('open', '');
        }
        body.appendChild(el);
    }

    const document = {
        cookie: 'mw_csrf_token=test-csrf',
        hidden: false,
        visibilityState: 'visible',
        body,
        documentElement: { style: { setProperty() {}, removeProperty() {} } },
        createElement: (tag) => makeElement(tag),
        getElementById(id) {
            if (!id) return null;
            return byId.get(id) || null;
        },
        querySelectorAll: () => [],
        querySelector: () => null,
        addEventListener() {},
    };

    const baseFetch = async (url, options = {}) => {
        const urlStr = String(url);
        const method = String(options.method || 'GET').toUpperCase();
        fetchCalls.push({ url: urlStr, method, options });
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

test('E2-AK1 (Seitenkopf): calm header is first child of #view-empty without .card, directly above #folder-size-warning', () => {
    const viewEmpty = extractViewEmptyHtml();
    assert.match(
        viewEmpty,
        /^<div id="view-empty"[^>]*>\s*<header class="home-page-header">\s*<h2>Dein Medienwerkzeug<\/h2>\s*<p class="home-page-subtitle">[^<]+<\/p>\s*<\/header>\s*(?:<!--[\s\S]*?-->\s*)?<div[^>]*id="folder-size-warning"/
    );
    const headerTag = viewEmpty.match(/<header[^>]*>/)[0];
    assert.equal(headerTag.includes('card'), false, 'Page header must not use .card');
    assert.match(viewEmpty, /<div class="card inline-style-10 hidden" id="folder-size-warning">/);
});

test('E2-AK2 (Kachel 2 & IDs): single #card-media-library, removed old cards, no duplicate IDs, single openLibraryView click', () => {
    const viewEmpty = extractViewEmptyHtml();

    // Exactly one #card-media-library as a full .card with h3, badge, freshness, and secondary button
    const cardMatches = viewEmpty.match(/<section[^>]*class="[^"]*\bcard\b[^"]*"[^>]*id="card-media-library"/g) || [];
    assert.equal(cardMatches.length, 1);
    assert.match(viewEmpty, /<h3[^>]*id="home-library-heading"[^>]*>Medienbibliothek<\/h3>/);
    assert.match(viewEmpty, /id="home-library-health-badge"/);
    assert.match(viewEmpty, /id="home-library-freshness"/);
    const openBtnMatch = viewEmpty.match(/<button[^>]*id="btn-home-open-library"[^>]*>/);
    assert.ok(openBtnMatch, '#btn-home-open-library must exist');
    assert.equal(openBtnMatch[0].includes('btn-secondary'), true, '#btn-home-open-library must use btn-secondary');
    assert.equal(openBtnMatch[0].includes('btn-primary'), false, '#btn-home-open-library must not use btn-primary');

    // Old replaced cards removed completely
    for (const oldId of ['card-media-library-stats', 'card-storage-import-sources', 'card-conversion-stats', 'card-library-health-state', 'nas-usage-circle', 'media-stat-size']) {
        assert.equal(indexHtml.includes(`id="${oldId}"`), false, `Old #${oldId} must be removed`);
    }

    // Key IDs exist exactly once across the full index.html
    const uniqueIds = [
        'card-media-library', 'dashboard-bar-chart', 'dashboard-history-tbody',
        'stats-saved-space', 'stats-saved-percent', 'stats-total-files', 'stats-average-ratio',
        'stats-size-in', 'stats-size-out', 'stats-average-ratio-percent',
        'hero-nas-connection-info', 'btn-hero-connect-nas', 'btn-hero-refresh-nas',
    ];
    for (const id of uniqueIds) {
        const occurrences = (indexHtml.match(new RegExp(`id="${id}"`, 'g')) || []).length;
        assert.equal(occurrences, 1, `Expected #${id} exactly once in index.html, found ${occurrences}`);
    }

    // No duplicate IDs inside #view-empty at all
    const seenIds = new Set();
    for (const m of viewEmpty.matchAll(/\bid="([^"]+)"/g)) {
        assert.equal(seenIds.has(m[1]), false, `Duplicate ID #${m[1]} inside #view-empty`);
        seenIds.add(m[1]);
    }

    // Dead cardHeroLibrary listener removed; clicking #btn-home-open-library triggers openLibraryView once
    assert.equal(appJs.includes('card-hero-library'), false, 'Dead card-hero-library lookup must be removed');
    const env = createHomepageE2Env({
        onFetch: async () => jsonRes({ status: 'idle', finished_at: null, media_structure: { movies: [], series: [] } }),
    });
    assert.equal(env.document.getElementById('card-media-library-stats'), null, 'Strict DOM mock must return null for removed/unknown IDs');
    env.sandbox.initViews();
    const viewLibrary = env.document.getElementById('view-library');
    viewLibrary.classList.add('hidden');
    let switchCount = 0;
    env.sandbox.window.switchLibraryTab = () => { switchCount++; };
    env.document.getElementById('btn-home-open-library').click();
    assert.equal(viewLibrary.classList.contains('active'), true, 'Clicking #btn-home-open-library activates #view-library');
    assert.equal(switchCount, 1, 'openLibraryView must execute exactly once per click');
});

test('E2-AK3 (Bestand ehrlich & gecacht): renders all 5 health states safely without scan POST or innerHTML', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const cases = [
        {
            name: 'done + clean + ignored_count',
            payload: {
                status: 'done',
                finished_at: nowSec - 7200,
                ignored_count: 2,
                summary: { critical: 0, warning: 0, info: 0 },
                issues: [],
                media_structure: {
                    movies: [{ name: 'Film A' }, { name: 'Film B' }],
                    series: [
                        { name: 'Serie 1', seasons: [{ episodes: [{}, {}] }, { episodes: [{}] }] },
                        { name: 'Serie 2', seasons: null },
                    ],
                },
            },
            badgeText: '✓ Alles in Ordnung',
            badgeClass: 'online',
            countsParts: ['2 Filme', '2 Serien', '3 Episoden', '(+2 ignoriert)'],
            expectFreshness: true,
        },
        {
            name: 'done + findings (critical + warning)',
            payload: {
                status: 'done',
                finished_at: nowSec - 300,
                summary: { critical: 1, warning: 2, info: 0 },
                issues: [{}, {}, {}],
                media_structure: { movies: [{}], series: [] },
            },
            badgeText: '● 3 Befunde',
            badgeClass: 'offline',
            countsParts: ['1 Filme', '0 Serien', '0 Episoden'],
            expectFreshness: true,
        },
        {
            name: 'idle without finished_at (first run, no phantom zeroes)',
            payload: {
                status: 'idle',
                finished_at: null,
                summary: { critical: 0, warning: 0, info: 0 },
                issues: [],
                media_structure: { movies: [], series: [] },
            },
            badgeText: '○ Noch nicht geprüft',
            badgeClass: 'neutral',
            countsParts: ['Noch kein Scan durchgeführt'],
            forbidParts: ['0 Filme', 'Gesamtgröße'],
            expectFreshness: false,
        },
        {
            name: 'running scan (first run, no cache)',
            payload: { status: 'running', finished_at: null, media_structure: {} },
            badgeText: '◌ Prüfung läuft…',
            badgeClass: 'warning',
            countsParts: ['Prüfung läuft'],
            expectFreshness: false,
        },
        {
            name: 'running scan with cached empty library',
            payload: { status: 'running', finished_at: nowSec - 1200, media_structure: { movies: [], series: [] } },
            badgeText: '◌ Prüfung läuft…',
            badgeClass: 'warning',
            countsParts: ['0 Filme', '0 Serien', '0 Episoden'],
            expectFreshness: true,
        },
        {
            name: 'error state with cached empty library (finished_at set)',
            payload: { status: 'error', finished_at: nowSec - 600, media_structure: { movies: [], series: [] } },
            badgeText: '! Letzte Prüfung fehlgeschlagen',
            badgeClass: 'offline',
            countsParts: ['0 Filme', '0 Serien', '0 Episoden'],
            forbidParts: ['Keine vollständigen Bestandsdaten'],
            expectFreshness: true,
        },
        {
            name: 'error state with cached non-empty library (finished_at set)',
            payload: {
                status: 'error',
                finished_at: nowSec - 600,
                media_structure: {
                    movies: [{}, {}],
                    series: [{ seasons: [{ episodes: [{}, {}] }] }],
                },
            },
            badgeText: '! Letzte Prüfung fehlgeschlagen',
            badgeClass: 'offline',
            countsParts: ['2 Filme', '1 Serien', '2 Episoden'],
            expectFreshness: true,
        },
        {
            name: 'error state without finished_at (no cache)',
            payload: { status: 'error', finished_at: null, media_structure: { movies: [], series: [] } },
            badgeText: '! Letzte Prüfung fehlgeschlagen',
            badgeClass: 'offline',
            countsParts: ['Keine vollständigen Bestandsdaten'],
            expectFreshness: false,
        },
        {
            name: 'cancelled state with cached empty library (finished_at set)',
            payload: { status: 'cancelled', finished_at: nowSec - 600, media_structure: { movies: [], series: [] } },
            badgeText: '! Letzte Prüfung abgebrochen',
            badgeClass: 'warning',
            countsParts: ['0 Filme', '0 Serien', '0 Episoden'],
            forbidParts: ['Keine vollständigen Bestandsdaten'],
            expectFreshness: true,
        },
        {
            name: 'cancelled state with cached non-empty library (finished_at set)',
            payload: {
                status: 'cancelled',
                finished_at: nowSec - 600,
                media_structure: { movies: [{}], series: [] },
            },
            badgeText: '! Letzte Prüfung abgebrochen',
            badgeClass: 'warning',
            countsParts: ['1 Filme', '0 Serien', '0 Episoden'],
            expectFreshness: true,
        },
        {
            name: 'cancelled state without finished_at (no cache)',
            payload: { status: 'cancelled', finished_at: null, media_structure: { movies: [], series: [] } },
            badgeText: '! Letzte Prüfung abgebrochen',
            badgeClass: 'warning',
            countsParts: ['Keine vollständigen Bestandsdaten'],
            expectFreshness: false,
        },
    ];

    for (const tc of cases) {
        const env = createHomepageE2Env({
            onFetch: async (url) => (url === '/api/nas/health-status' ? jsonRes(tc.payload) : jsonRes({})),
        });
        await env.sandbox.loadHomeLibrarySummary();

        const badge = env.document.getElementById('home-library-health-badge');
        const freshness = env.document.getElementById('home-library-freshness');
        const counts = env.document.getElementById('home-library-counts');

        assert.equal(badge.textContent, tc.badgeText, `${tc.name}: badge text`);
        assert.equal(badge.classList.contains(tc.badgeClass), true, `${tc.name}: badge class ${tc.badgeClass}`);
        for (const part of tc.countsParts) {
            assert.ok(counts.textContent.includes(part), `${tc.name}: counts must contain "${part}", got "${counts.textContent}"`);
        }
        for (const forbidden of tc.forbidParts || []) {
            assert.equal(counts.textContent.includes(forbidden), false, `${tc.name}: counts must not contain "${forbidden}"`);
        }
        if (tc.expectFreshness) {
            assert.ok(freshness.textContent.startsWith('Zuletzt geprüft'), `${tc.name}: freshness expected`);
        } else {
            assert.equal(freshness.textContent, '', `${tc.name}: freshness should be empty`);
        }
        assert.equal(env.innerHtmlWrites.length, 0, `${tc.name}: must not write innerHTML`);
        const postCalls = env.fetchCalls.filter((c) => c.method !== 'GET');
        assert.equal(postCalls.length, 0, `${tc.name}: must never trigger POST scan`);
    }

    // Error path: HTTP 500 degrades calmly and logs console.error
    const errEnv = createHomepageE2Env({
        onFetch: async (url) => (url === '/api/nas/health-status' ? jsonRes({}, false, 500) : jsonRes({})),
    });
    await errEnv.sandbox.loadHomeLibrarySummary();
    assert.equal(errEnv.document.getElementById('home-library-health-badge').textContent, '○ Status nicht verfügbar');
    assert.ok(errEnv.errors.length >= 1, 'HTTP error must be logged via console.error');
});

test('E2-AK4 (NAS-Speicherzeile): flat progress bar thresholds, SMB fallback, and conditional #hero-nas-connection-info', async () => {
    const tb = 1024 ** 4;
    const barCases = [
        { pct: 42.5, expectedClass: null },
        { pct: 75.0, expectedClass: 'warning' },
        { pct: 92.3, expectedClass: 'danger' },
    ];

    for (const tc of barCases) {
        const env = createHomepageE2Env({
            onFetch: async (url) => {
                if (url === '/api/stats') {
                    return jsonRes({
                        nas: { available: true, name: 'Synology NAS', path: '/Volumes/media', used: 4 * tb, total: 10 * tb, free: 6 * tb, used_percent: tc.pct },
                        stats: { total_files: 0, saved_bytes: 0, ratio_percent: 0, size_in_total: 0, size_out_total: 0, average_ratio: 0 },
                        history: [],
                    });
                }
                return jsonRes({});
            },
        });
        await env.sandbox.loadDashboard();

        const label = env.document.getElementById('dashboard-storage-label');
        const pathEl = env.document.getElementById('nas-usage-path-text');
        const detail = env.document.getElementById('nas-usage-detail-text');
        const bar = env.document.getElementById('nas-usage-bar');

        assert.equal(label.textContent, 'Synology NAS');
        assert.equal(pathEl.textContent, '/Volumes/media');
        assert.ok(detail.textContent.includes('4 TB von 10 TB belegt'));
        assert.ok(detail.textContent.includes('6 TB frei'));
        assert.ok(detail.textContent.includes(`${tc.pct.toFixed(1)} %`));
        assert.equal(bar.style.getPropertyValue('--fill-pct'), `${tc.pct.toFixed(1)}%`);
        assert.equal(bar.getAttribute('aria-valuenow'), String(Math.round(tc.pct)));
        assert.equal(bar.classList.contains('warning'), tc.expectedClass === 'warning');
        assert.equal(bar.classList.contains('danger'), tc.expectedClass === 'danger');
    }

    // SMB usage_unreliable fallback
    const smbEnv = createHomepageE2Env({
        onFetch: async (url) => (url === '/api/stats'
            ? jsonRes({ nas: { available: true, usage_unreliable: true, name: '', path: '/mnt/smb', free: 3 * tb }, stats: { total_files: 0 }, history: [] })
            : jsonRes({})),
    });
    await smbEnv.sandbox.loadDashboard();
    assert.equal(smbEnv.document.getElementById('dashboard-storage-label').textContent, 'NAS');
    assert.ok(smbEnv.document.getElementById('nas-usage-detail-text').textContent.includes('3 TB frei'));
    assert.equal(smbEnv.document.getElementById('nas-usage-bar').style.getPropertyValue('--fill-pct'), '0%');

    // Conditional #hero-nas-connection-info visibility
    const connEnv = createHomepageE2Env();
    const infoBox = connEnv.document.getElementById('hero-nas-connection-info');
    await connEnv.sandbox.updateHomepageData({ metrics_loading: false, nas_status: 'connected', nas_details: { enabled: true, has_root: true, status: 'connected' } });
    assert.equal(infoBox.style.display, 'none', 'Connected state hides #hero-nas-connection-info');
    await connEnv.sandbox.updateHomepageData({ metrics_loading: false, nas_status: 'offline', nas_details: { enabled: true, has_root: true, status: 'offline', checked_ips: ['192.168.1.5'] } });
    assert.equal(infoBox.style.display, 'block', 'Offline state reveals #hero-nas-connection-info');
});

test('E2-AK5 (Details-Fußzeile K2): closed by default, clean <summary>, 0 vs >0 summary text, accessible scrollable table', async () => {
    const viewEmpty = extractViewEmptyHtml();
    const detailsMatch = viewEmpty.match(/<details\b([^>]*)id="conversion-details"([^>]*)>([\s\S]*?)<\/details>/);
    assert.ok(detailsMatch, '<details id="conversion-details"> must exist inside #view-empty');
    assert.equal(/\bopen\b/.test(detailsMatch[1] + detailsMatch[2]), false, '<details id="conversion-details"> must be closed by default (no open attr)');

    const summaryMatch = detailsMatch[3].match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/);
    assert.ok(summaryMatch, '<summary> must exist inside #conversion-details');
    assert.equal(/<button\b/i.test(summaryMatch[1]), false, '<summary> must not contain <button>');
    assert.equal(/<a\b/i.test(summaryMatch[1]), false, '<summary> must not contain <a>');

    // Scrollable region wrapper + caption + table
    assert.match(detailsMatch[3], /<div class="home-history-table-wrap"[^>]*tabindex="0"[^>]*role="region"[^>]*aria-labelledby="conversion-history-caption">/);
    assert.match(detailsMatch[3], /<caption id="conversion-history-caption" class="sr-only">/);
    assert.match(detailsMatch[3], /id="dashboard-bar-chart"/);
    assert.match(detailsMatch[3], /id="dashboard-history-tbody"/);
    assert.match(styleCss, /\.home-history-table thead th\s*\{[^}]*position:\s*sticky;[^}]*inset-block-start:\s*0;/);

    // 0 files vs >0 files summary toggle
    const gb = 1024 ** 3;
    const env = createHomepageE2Env({
        onFetch: async (url) => (url === '/api/stats'
            ? jsonRes({ nas: { available: true, name: 'NAS', used: 10, total: 100, free: 90, used_percent: 10 }, stats: { total_files: 0, saved_bytes: 0, ratio_percent: 0, size_in_total: 0, size_out_total: 0, average_ratio: 0 }, history: [] })
            : jsonRes({})),
    });
    const detailsEl = env.document.getElementById('conversion-details');
    assert.equal(detailsEl.open, false);
    assert.equal(detailsEl.hasAttribute('open'), false);

    await env.sandbox.loadDashboard();
    assert.equal(env.document.getElementById('conversion-summary-empty').classList.contains('hidden'), false);
    assert.equal(env.document.getElementById('conversion-summary-values').classList.contains('hidden'), true);

    const envWithData = createHomepageE2Env({
        onFetch: async (url) => (url === '/api/stats'
            ? jsonRes({
                nas: { available: true, name: 'NAS', used: 10, total: 100, free: 90, used_percent: 10 },
                stats: { total_files: 4, saved_bytes: 12 * gb, ratio_percent: 40.0, size_in_total: 30 * gb, size_out_total: 18 * gb, average_ratio: 0.6 },
                history: [],
            })
            : jsonRes({})),
    });
    await envWithData.sandbox.loadDashboard();
    assert.equal(envWithData.document.getElementById('conversion-summary-empty').classList.contains('hidden'), true);
    assert.equal(envWithData.document.getElementById('conversion-summary-values').classList.contains('hidden'), false);
    assert.equal(envWithData.document.getElementById('stats-saved-space').textContent, '12 GB');
    assert.equal(envWithData.document.getElementById('stats-saved-percent').textContent, '-40.0 %');
    assert.equal(envWithData.document.getElementById('stats-total-files').textContent, '4');
    assert.equal(envWithData.document.getElementById('stats-average-ratio').textContent, '0.60×');

    // Legacy history without byte sizes (total_files > 0 && size_in_total === 0) must not display bogus "-100.0 % · Ø 0.00×"
    const envLegacyHistory = createHomepageE2Env({
        onFetch: async (url) => (url === '/api/stats'
            ? jsonRes({
                nas: { available: false, error: 'Lade Speicherdaten...', path: '/nas' },
                stats: { total_files: 110, saved_bytes: 0, ratio_percent: 100.0, size_in_total: 0, size_out_total: 0, average_ratio: 0 },
                history: [],
            })
            : jsonRes({})),
    });
    await envLegacyHistory.sandbox.loadDashboard();
    assert.equal(envLegacyHistory.document.getElementById('conversion-summary-empty').classList.contains('hidden'), false);
    assert.equal(envLegacyHistory.document.getElementById('conversion-summary-empty').textContent, '110 Dateien konvertiert (ohne Größendaten)');
    assert.equal(envLegacyHistory.document.getElementById('conversion-summary-values').classList.contains('hidden'), true);
    assert.equal(envLegacyHistory.document.getElementById('nas-usage-detail-text').textContent, 'Speicherplatz wird berechnet…');

    // Cold-start warmup recovery: once metrics_loading becomes false, loadDashboard refreshes exactly once
    await envLegacyHistory.sandbox.updateHomepageData({ metrics_loading: false, nas_status: 'connected', nas_details: { enabled: true, has_root: true, status: 'connected' } });
    await new Promise((r) => setImmediate(r));
    assert.equal(envLegacyHistory.fetchCalls.filter((c) => c.url === '/api/stats').length, 2, 'Cold-start warmup refreshes /api/stats once when metrics_loading finishes');
    await envLegacyHistory.sandbox.updateHomepageData({ metrics_loading: false, nas_status: 'connected', nas_details: { enabled: true, has_root: true, status: 'connected' } });
    await new Promise((r) => setImmediate(r));
    assert.equal(envLegacyHistory.fetchCalls.filter((c) => c.url === '/api/stats').length, 2, 'Subsequent status polls do not re-fetch /api/stats');
});

test('E2-AK6 (Kachelruhe & Kontrast): no card-in-card, no rgba(255,255,255,0.01), 24-28px gap, hairlines, tabular-nums, focus ring', () => {
    const viewEmpty = extractViewEmptyHtml();
    assert.equal(viewEmpty.includes('rgba(255,255,255,0.01)'), false, '#view-empty must not contain rgba(255,255,255,0.01)');
    assert.equal(viewEmpty.includes('rgba(255, 255, 255, 0.01)'), false);

    // Ensure no .card nested inside #card-media-library or #card-smart-inbox
    const cardMedia = viewEmpty.slice(viewEmpty.indexOf('id="card-media-library"'));
    assert.equal(/\bclass="[^"]*\bcard\b/.test(cardMedia.slice(cardMedia.indexOf('>') + 1)), false, 'No nested .card inside #card-media-library');

    assert.match(styleCss, /#card-media-library\.home-library-card\s*\{[^}]*margin-top:\s*2[4-8]px;[^}]*font-variant-numeric:\s*tabular-nums;/);
    assert.match(styleCss, /\.home-library-row\s*\{[^}]*border-top:\s*1px solid var\(--border-glass\);/);
    assert.match(styleCss, /\.home-conversion-details\s*\{[^}]*border-top:\s*1px solid var\(--border-glass\);/);
    assert.match(styleCss, /\.home-conversion-summary:focus-visible\s*\{[^}]*outline:/);
    assert.equal(/\bin\s+oklch\b/i.test(styleCss), false, 'style.css must never use in oklch');
    assert.match(styleCss, /body\.theme-superfood-light\s+\.status-badge\.online/);
    assert.match(styleCss, /body\.theme-superfood-light\s+\.status-badge\.warning/);
    assert.match(styleCss, /body\.theme-superfood-light\s+\.status-badge\.offline/);
});

test('E2-AK7 (Bibliotheks-Summary-Abruf): called at init, goHome, and queue completion edge, NEVER in 6s loadStatus poll', async () => {
    // Wired in startup init and goHome
    const initBlock = appJs.slice(appJs.indexOf('loadSettings().then('), appJs.indexOf('loadSettings().then(') + 320);
    assert.ok(initBlock.includes('loadHomeLibrarySummary()'), 'Startup init must call loadHomeLibrarySummary()');
    const goHomeBlock = appJs.slice(appJs.indexOf('const goHome = () =>'), appJs.indexOf('window.goHome = goHome;'));
    assert.ok(goHomeBlock.includes('loadHomeLibrarySummary()'), 'goHome() must call loadHomeLibrarySummary()');

    // Runtime: 1 initial call + 3x 6s loadStatus polls -> still only 1 /api/nas/health-status fetch
    const env = createHomepageE2Env({
        onFetch: async (url) => {
            if (url === '/api/nas/health-status') return jsonRes({ status: 'idle', finished_at: null, media_structure: { movies: [], series: [] } });
            if (url === '/api/status') return jsonRes({ nas_status: 'connected', nas_details: { enabled: true, has_root: true, status: 'connected' }, projects: [], project_types: {}, streamfab_downloads: [], metrics_loading: false });
            if (url === '/api/stats') return jsonRes({ nas: { available: true }, stats: { total_files: 0 }, history: [] });
            return jsonRes({ suggestions: [], updated_at: 1700000000, codecs_complete: true });
        },
    });

    await env.sandbox.loadHomeLibrarySummary();
    for (let i = 0; i < 3; i++) {
        await env.sandbox.loadStatus();
    }
    const healthCallsAfterPoll = env.fetchCalls.filter((c) => c.url === '/api/nas/health-status');
    assert.equal(healthCallsAfterPoll.length, 1, '6s loadStatus poll must never fetch /api/nas/health-status');

    // Queue active -> idle edge trigger fires loadHomeLibrarySummary once
    const flush = () => new Promise((r) => setImmediate(r));
    env.sandbox.renderQueue([{ id: 'job-1', status: 'running' }]);
    await flush();
    assert.equal(env.fetchCalls.filter((c) => c.url === '/api/nas/health-status').length, 1);

    env.sandbox.renderQueue([{ id: 'job-1', status: 'completed' }]);
    await flush();
    assert.equal(env.fetchCalls.filter((c) => c.url === '/api/nas/health-status').length, 2, 'Queue active->idle edge must refresh home library summary once');
});

test('E2-AK9 (Cache-Busting ?v>=133 & ROADMAP): synchronized ?v>=133 and #101/#99 documented as done', () => {
    const styleMatch = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const appMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(styleMatch, 'index.html must contain style.css?v=<number>');
    assert.ok(appMatch, 'index.html must contain app.js?v=<number>');
    const version = appMatch[1];
    assert.ok(Number(version) >= 133, `Expected cache-busting version >= 133, got ${version}`);
    assert.equal(styleMatch[1], version);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(appImports.length, 12);
    assert.equal(wizImports.length, 3);
    for (const m of [...appImports, ...wizImports]) {
        assert.equal(m[1], version, `Expected ?v=${version}, got ?v=${m[1]}`);
    }

    assert.match(roadmapMd, /## 101\.[\s\S]*?- \[x\] \*\*Status:\*\* erledigt/);
    assert.match(roadmapMd, /## 99\.[\s\S]*?- \[x\] \*\*erledigt — Globale Theme-Randbeobachtungen/);
});
