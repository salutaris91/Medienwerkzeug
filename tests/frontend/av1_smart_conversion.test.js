import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';
import { renderPreviewData, collectPreviewSelection } from '../../gui/static/js/preview_render.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexHtmlPath = path.resolve(__dirname, '../../gui/static/index.html');
const appJsPath = path.resolve(__dirname, '../../gui/static/app.js');
const filmWizardJsPath = path.resolve(__dirname, '../../gui/static/js/film_wizard.js');

function flushAsync() {
    return new Promise((r) => setTimeout(r, 0));
}

function createMockElement(tagName, id = '') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    const el = {
        tagName: String(tagName || 'DIV').toUpperCase(),
        id,
        type: '',
        value: '',
        checked: false,
        disabled: false,
        textContent: '',
        innerText: '',
        innerHTML: '',
        style: {},
        dataset: {},
        options: [],
        children: [],
        parentNode: null,
        classList: {
            add(...names) { names.forEach((n) => n && classes.add(n)); },
            remove(...names) { names.forEach((n) => classes.delete(n)); },
            contains(name) { return classes.has(name); },
            toggle(name, force) {
                if (force === undefined) {
                    if (classes.has(name)) { classes.delete(name); return false; }
                    classes.add(name); return true;
                }
                if (force) { classes.add(name); return true; }
                classes.delete(name); return false;
            },
        },
        setAttribute(k, v) {
            attrs.set(k, String(v));
            if (k === 'id') el.id = String(v);
            if (k === 'class') {
                classes.clear();
                String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
            }
            if (k.startsWith('data-')) {
                const key = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                el.dataset[key] = String(v);
            }
        },
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
        hasAttribute(k) { return attrs.has(k); },
        removeAttribute(k) { attrs.delete(k); },
        appendChild(child) {
            if (!child) return child;
            child.parentNode = el;
            el.children.push(child);
            return child;
        },
        removeChild(child) {
            const idx = el.children.indexOf(child);
            if (idx >= 0) el.children.splice(idx, 1);
            if (child) child.parentNode = null;
            return child;
        },
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        dispatchEvent(evt) {
            const type = typeof evt === 'string' ? evt : (evt && evt.type);
            const list = listeners.get(type) || [];
            let last;
            for (const fn of list) last = fn(evt || { type, target: el, currentTarget: el });
            return last;
        },
        click() {
            return el.dispatchEvent({ type: 'click', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} });
        },
        focus() {},
        querySelector(sel) {
            const all = el.querySelectorAll(sel);
            return all.length ? all[0] : null;
        },
        querySelectorAll(sel) {
            const out = [];
            const walk = (node) => {
                for (const c of node.children || []) {
                    if (sel.startsWith('#') && c.id === sel.slice(1)) out.push(c);
                    else if (sel.startsWith('.') && c.classList.contains(sel.slice(1))) out.push(c);
                    else if (c.tagName && c.tagName.toLowerCase() === sel.toLowerCase()) out.push(c);
                    walk(c);
                }
            };
            walk(el);
            return out;
        },
    };
    return el;
}

function createMockDocument() {
    const byId = new Map();
    const docListeners = new Map();
    const body = createMockElement('BODY', '');
    const registerTree = (node) => {
        if (!node) return;
        if (node.id) byId.set(node.id, node);
        for (const c of node.children || []) registerTree(c);
    };
    const origAppend = body.appendChild.bind(body);
    body.appendChild = (child) => {
        const res = origAppend(child);
        registerTree(child);
        return res;
    };
    const doc = {
        body,
        documentElement: createMockElement('HTML', ''),
        cookie: '',
        createElement(tag) {
            const el = createMockElement(tag);
            el.ownerDocument = doc;
            const baseSetAttr = el.setAttribute.bind(el);
            el.setAttribute = (k, v) => {
                baseSetAttr(k, v);
                if (k === 'id' && v) byId.set(String(v), el);
            };
            const baseAppend = el.appendChild.bind(el);
            el.appendChild = (child) => {
                const res = baseAppend(child);
                registerTree(child);
                return res;
            };
            return el;
        },
        registerElement(el) {
            if (el && el.id) byId.set(el.id, el);
            return el;
        },
        getElementById(id) {
            if (byId.has(id)) return byId.get(id);
            const walk = (node) => {
                for (const c of node.children || []) {
                    if (c.id === id) { byId.set(id, c); return c; }
                    const found = walk(c);
                    if (found) return found;
                }
                return null;
            };
            return walk(body);
        },
        querySelector(sel) {
            const all = doc.querySelectorAll(sel);
            return all.length ? all[0] : null;
        },
        querySelectorAll(sel) {
            const out = [];
            for (const el of byId.values()) {
                if (sel.startsWith('.') && el.classList.contains(sel.slice(1))) out.push(el);
                else if (sel.startsWith('#') && el.id === sel.slice(1)) out.push(el);
            }
            return out;
        },
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, []);
            docListeners.get(type).push(fn);
        },
        dispatchEvent(evt) {
            const type = typeof evt === 'string' ? evt : (evt && evt.type);
            for (const fn of (docListeners.get(type) || [])) {
                if (type === 'DOMContentLoaded' && !String(fn).includes('loadConversionSettings')) continue;
                fn(evt || { type });
            }
        },
    };
    return doc;
}

function createStorageMock(initial = {}) {
    const map = new Map(Object.entries(initial));
    const writes = [];
    return {
        writes,
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { writes.push({ key: k, value: String(v) }); map.set(k, String(v)); },
        removeItem(k) { map.delete(k); },
    };
}

function buildAppSandbox({ fetchImpl, localStorageMock, smartConversionDefault = true }) {
    const doc = createMockDocument();
    const ensure = (id, tag = 'div', props = {}) => {
        let el = doc.getElementById(id);
        if (!el) {
            el = doc.createElement(tag);
            el.id = id;
            doc.registerElement(el);
        }
        Object.assign(el, props);
        return el;
    };

    const ctxMovie = ensure('context-movie', 'div');
    ctxMovie.classList.add('context-panel', 'hidden');
    const ctxSeries = ensure('context-series', 'div');
    ctxSeries.classList.add('context-panel', 'hidden');
    ensure('view-folder', 'div').classList.add('view-panel', 'hidden');
    ensure('view-empty', 'div').classList.add('view-panel');
    ensure('current-project-title', 'h2');
    ensure('current-project-path', 'div');
    ensure('project-stats-container', 'div');
    ensure('stats-badges-container', 'div');
    ensure('files-table-body', 'tbody');
    ensure('folder-mode-selector', 'div');
    ensure('recursive-mode-notice', 'div');
    ensure('mode-movie', 'button');
    ensure('mode-series', 'button');
    ensure('mode-tools', 'button');

    const movieConvert = ensure('movie-option-convert', 'input', { type: 'checkbox', checked: true });
    ensure('movie-option-delete', 'input', { type: 'checkbox', checked: true });
    ensure('movie-option-copy-nas', 'input', { type: 'checkbox', checked: true });
    ensure('movie-option-copy-pcloud', 'input', { type: 'checkbox', checked: false });
    ensure('movie-quality-slider', 'input', { type: 'range', value: '60' });
    ensure('movie-quality-slider-container', 'div');
    ensure('movie-size-estimate-panel', 'div').classList.add('hidden');
    ensure('movie-size-estimate-text', 'span');
    ensure('movie-nas-destination', 'select', { value: '1' });
    ensure('movie-pcloud-destination', 'select', { value: '1' });
    ensure('movie-search-query', 'input', { value: '' });

    const seriesConvert = ensure('series-option-convert', 'input', { type: 'checkbox', checked: true });
    ensure('series-option-delete', 'input', { type: 'checkbox', checked: true });
    ensure('series-option-copy-nas', 'input', { type: 'checkbox', checked: true });
    ensure('series-option-copy-pcloud', 'input', { type: 'checkbox', checked: false });
    ensure('series-option-absolute-numbering', 'input', { type: 'checkbox', checked: false });
    ensure('series-option-no-profile', 'input', { type: 'checkbox', checked: false });
    ensure('series-all-seasons', 'input', { type: 'checkbox', checked: false });
    ensure('series-season-num', 'input', { value: '1' });
    ensure('series-quality-slider', 'input', { type: 'range', value: '60' });
    ensure('series-quality-slider-container', 'div');
    ensure('series-size-estimate-panel', 'div').classList.add('hidden');
    ensure('series-size-estimate-text', 'span');
    ensure('series-nas-destination', 'select', { value: '2' });
    ensure('series-pcloud-destination', 'select', { value: '2' });
    ensure('series-nas-folder-override', 'input', { value: '' });
    ensure('series-search-query', 'input', { value: '' });
    ensure('series-search-results', 'div');
    ensure('series-provider', 'select', { value: 'tmdb' });
    ensure('series-is-anime', 'input', { type: 'checkbox', checked: false });
    ensure('selected-show-panel', 'div').classList.add('hidden');
    ensure('selected-show-title', 'div');
    ensure('selected-show-provider-info', 'div');
    ensure('selected-show-seasons-info', 'div');
    ensure('btn-preview-execute', 'button');
    ensure('preview-modal-overlay', 'div').classList.add('hidden');
    ensure('preview-modal', 'div');
    ensure('modal-film-wizard', 'div').classList.add('hidden');
    ensure('console-body-text', 'div');
    ensure('console-pulse', 'span');

    const wizardCalls = [];
    const rawAppJs = fs.readFileSync(appJsPath, 'utf8');
    const cleanAppJs = rawAppJs
        .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
        + `
globalThis.__initViews = initViews;
globalThis.__setInboxSuggestions = (items) => { currentSmartInboxRawSuggestions = items; };
globalThis.__setCurrentSettings = (s) => { currentSettings = s; };
globalThis.__selectProject = selectProject;
globalThis.__scanProject = scanProject;
globalThis.__getCodecState = () => ({
    currentProjectHasInefficientVideo,
    currentProjectCodecKnown,
    currentShowProfileAutoH265,
});
`;

    const sandbox = {
        document: doc,
        window: {
            fetch: fetchImpl,
            scrollTo: () => {},
            addEventListener: () => {},
            location: { reload: () => {} },
        },
        fetch: fetchImpl,
        localStorage: localStorageMock,
        sessionStorage: createStorageMock(),
        setTimeout: (fn) => { if (typeof fn === 'function') fn(); return 0; },
        clearTimeout: () => {},
        setInterval: () => 0,
        clearInterval: () => {},
        alert: () => {},
        confirm: () => true,
        console: { log: () => {}, warn: () => {}, error: () => {} },
        EventSource: class { close() {} },
        AbortController,
        Headers: Map,
        applyTheme: () => {},
        cleanSeriesName: (s) => String(s || ''),
        formatBytes: (b) => `${b} B`,
        guessSeasonAndEpisode: () => null,
        guessEpisodeNumber: () => null,
        cleanFilenameForManualTitle: (s) => String(s || ''),
        osBasename: (s) => String(s || '').split('/').pop(),
        formatFskLabel: (v) => String(v || ''),
        fetchStats: async () => ({}),
        fetchSmartInboxSuggestions: async () => ({ suggestions: [] }),
        loadConversionRecommendations: async () => {},
        triggerQualityHintUpdates: () => {},
        updateMwDataPanel: () => {},
        prepareSeriesPayload: () => ({}),
        setupMaskedInput: () => {},
        setMaskedInputValue: () => {},
        validateAllMaskedFields: () => true,
        initFilmWizard: () => null,
        openFilmWizard: (opts) => wizardCalls.push(opts),
        renderNfoEditor: () => ({}),
        buildMovieNfoOverrides: () => ({}),
        buildWizardMovieOverrides: () => ({}),
        normalizeFsk: (v) => v,
        parseGenres: (v) => v,
        buildFskLookupUrl: () => '',
        syncFskLookupAnchor: () => {},
        renderPreviewData,
        collectPreviewSelection,
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(cleanAppJs, sandbox);
    sandbox.__setCurrentSettings({ smart_conversion_default: smartConversionDefault });
    doc.dispatchEvent({ type: 'DOMContentLoaded' });
    sandbox.__initViews();

    return { doc, sandbox, wizardCalls, movieConvert, seriesConvert, ctxMovie, ctxSeries };
}

// ============================================================================
// AK5: HTML default & synchronous cache-busting >= ?v=137
// ============================================================================
test('AK5: #movie-option-convert has checked attribute and cache-busting >= ?v=137 is synchronous across index.html, app.js and film_wizard.js', () => {
    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    const appJs = fs.readFileSync(appJsPath, 'utf8');
    const filmWizardJs = fs.readFileSync(filmWizardJsPath, 'utf8');

    assert.match(indexHtml, /<input[^>]+id="movie-option-convert"[^>]*\bchecked\b/);
    const verMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(verMatch && Number(verMatch[1]) >= 137, 'index.html must reference app.js?v=<N> with N >= 137');
    const ver = verMatch[1];

    assert.match(indexHtml, new RegExp(`href="style\\.css\\?v=${ver}"`));
    assert.match(indexHtml, new RegExp(`src="app\\.js\\?v=${ver}"`));
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);

    const appImports = [...appJs.matchAll(/from\s+['"](\.\/js\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    for (const imp of appImports) assert.ok(imp.endsWith(`?v=${ver}`), `app.js import ${imp} must end with ?v=${ver}`);

    const wizardImports = [...filmWizardJs.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(wizardImports.length, 3);
    for (const imp of wizardImports) assert.ok(imp.endsWith(`?v=${ver}`), `film_wizard.js import ${imp} must end with ?v=${ver}`);
});

// ============================================================================
// AK2: Film-Assistent immediate inbox handover, late scan sync, Step-4 resetSizeEstimate & userTouchedConvert guard
// ============================================================================
test('AK2: Film wizard applies known AV1 codec immediately, resyncs late scan with Step-4 estimate reset, and respects userTouchedConvert & explicit options.convert', async () => {
    const doc = createMockDocument();
    const ctxConvert = doc.createElement('input');
    ctxConvert.id = 'movie-option-convert';
    ctxConvert.checked = true;
    doc.registerElement(ctxConvert);

    let persistCalls = 0;
    const estimateCalls = [];
    let holdNextEstimate = false;
    let releasePendingEstimate = null;
    const fetchMock = async (url) => {
        if (url.includes('/api/preview_process')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    renames: [{ old: 'Dune.2021.mkv', new: 'Dune (2021).mkv' }],
                    subtitles: [],
                    junk: [],
                    target_dir: '/nas/Filme/Dune (2021)',
                }),
            };
        }
        if (url.includes('/api/estimate-conversion')) {
            estimateCalls.push(url);
            const estimateResponse = {
                ok: true,
                status: 200,
                json: async () => ({
                    estimates: { 'Dune.2021.mkv': { size_in: 4_000_000_000, size_out: 2_000_000_000 } },
                }),
            };
            if (holdNextEstimate) {
                holdNextEstimate = false;
                return new Promise((resolve) => {
                    releasePendingEstimate = () => resolve(estimateResponse);
                });
            }
            return estimateResponse;
        }
        if (url.includes('/api/metadata/fetch')) {
            return { ok: true, status: 200, json: async () => ({ title: 'Dune', year: '2021', plot: 'Arrakis', fsk: '12', genres: ['Sci-Fi'] }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
    };

    const wizard = createFilmWizard({
        document: doc,
        fetch: fetchMock,
        onPersistOptions: () => { persistCalls += 1; },
    });

    // 1. Immediate inbox AV1 handover -> optConvert unchecked even though context checkbox is checked; persistOptions NOT called
    wizard.open({
        projectName: 'Dune.2021.AV1',
        query: 'Dune',
        autoSearch: false,
        hasInefficientCodec: false,
        codecChecked: true,
        smartConversionDefault: true,
    });
    const optConvert = doc.getElementById('mw-wizard-option-convert');
    assert.equal(optConvert.checked, false);
    assert.equal(ctxConvert.checked, false);
    assert.equal(persistCalls, 0);

    // 2a. Late scan arrival on Step 4 while estimate is still in flight -> invalidates sizeEstimateSeq so stale response stays hidden/empty
    ctxConvert.checked = true;
    holdNextEstimate = true;
    releasePendingEstimate = null;
    wizard.open({
        projectName: 'Dune.2021.InFlightEstimate',
        query: 'Dune',
        autoSearch: false,
        codecChecked: false,
        smartConversionDefault: true,
    });
    assert.equal(optConvert.checked, true, 'Unknown codec keeps stored/context default');
    await wizard.selectMovieInWizard({ id: '438631', name: 'Dune (2021)', provider: 'tmdb' });
    wizard.goToStep(4);
    await flushAsync();
    const estEl = doc.getElementById('mw-wizard-size-estimate');
    assert.equal(estimateCalls.length, 1);
    assert.equal(typeof releasePendingEstimate, 'function', 'Estimate response must be held back');
    assert.equal(estEl.classList.contains('hidden'), false);
    assert.match(estEl.textContent, /Größenprognose läuft/);

    wizard.setProjectContext({
        projectName: 'Dune.2021.InFlightEstimate',
        isDir: true,
        videoFilenames: ['Dune.2021.mkv'],
        hasInefficientVideo: false,
        codecChecked: true,
        smartConversionDefault: true,
    });
    assert.equal(optConvert.checked, false);
    assert.equal(estEl.classList.contains('hidden'), true);
    assert.equal(estEl.textContent, '');

    releasePendingEstimate();
    await flushAsync();
    assert.equal(estEl.classList.contains('hidden'), true, 'Stale in-flight estimate must stay hidden after sizeEstimateSeq reset');
    assert.equal(estEl.textContent, '', 'Stale in-flight estimate must not repopulate estimate text');

    // 2b. Late scan arrival on Step 4 after completed estimate -> also clears/hides already rendered result
    ctxConvert.checked = true;
    wizard.open({
        projectName: 'Dune.2021.LateScan',
        query: 'Dune',
        autoSearch: false,
        codecChecked: false,
        smartConversionDefault: true,
    });
    await wizard.selectMovieInWizard({ id: '438631', name: 'Dune (2021)', provider: 'tmdb' });
    wizard.goToStep(4);
    await flushAsync();
    assert.equal(estimateCalls.length, 2);
    assert.equal(estEl.classList.contains('hidden'), false);
    assert.match(estEl.textContent, /Voraussichtliche Größe/);

    wizard.setProjectContext({
        projectName: 'Dune.2021.LateScan',
        isDir: true,
        videoFilenames: ['Dune.2021.mkv'],
        hasInefficientVideo: false,
        codecChecked: true,
        smartConversionDefault: true,
    });
    assert.equal(optConvert.checked, false);
    assert.equal(estEl.classList.contains('hidden'), true);
    assert.equal(estEl.textContent, '');

    // 3. Manual user toggle sets userTouchedConvert -> subsequent scan result does NOT overwrite it
    optConvert.checked = true;
    optConvert.dispatchEvent({ type: 'change' });
    assert.equal(persistCalls, 1);
    const appliedAfterUserClick = wizard.applySmartConversionResult(false);
    assert.equal(appliedAfterUserClick, false);
    assert.equal(optConvert.checked, true);

    // 4. Explicit openOptions.options.convert is protected from later setProjectContext
    wizard.open({
        projectName: 'Explicit.Override.2024',
        query: 'Explicit',
        autoSearch: false,
        options: { convert: true },
    });
    assert.equal(optConvert.checked, true);
    wizard.setProjectContext({
        projectName: 'Explicit.Override.2024',
        hasInefficientVideo: false,
        codecChecked: true,
    });
    assert.equal(optConvert.checked, true);
});

// ============================================================================
// AK3: Filmreihe (loadQueueItemAt) per-movie codec, phase=structure async scan with stale-guard & E6-AK1 carry-over
// ============================================================================
test('AK3: Film queue adapts H.265 per checked movie, resolves phase=structure asynchronously with stale-guard, logs HTTP errors, and keeps legacy carry-over', async () => {
    const doc = createMockDocument();
    const scanResolvers = new Map();
    const scanRequests = [];
    const logs = [];

    const fetchMock = (url) => {
        if (url.startsWith('/api/scan-project?project=')) {
            const proj = decodeURIComponent(url.split('project=')[1]);
            scanRequests.push(proj);
            return new Promise((resolve) => {
                scanResolvers.set(proj, (payload, { ok = true, status = 200 } = {}) =>
                    resolve({ ok, status, json: async () => payload })
                );
            });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ results: [] }) });
    };

    const wizard = createFilmWizard({ document: doc, fetch: fetchMock, onLog: (msg) => logs.push(msg) });
    const optConvert = doc.getElementById('mw-wizard-option-convert');
    const sliderContainer = doc.getElementById('mw-wizard-quality-slider-container');

    // 1. Mixed checked queue: H.264 -> AV1 -> H.264
    wizard.open({
        autoSearch: false,
        smartConversionDefault: true,
        queue: [
            { projectName: 'Film1.H264', query: 'Film 1', hasInefficientCodec: true, codecChecked: true },
            { projectName: 'Film2.AV1', query: 'Film 2', hasInefficientCodec: false, codecChecked: true },
            { projectName: 'Film3.H264', query: 'Film 3', hasInefficientCodec: true, codecChecked: true },
        ],
    });
    assert.equal(optConvert.checked, true);
    assert.equal(sliderContainer.classList.contains('hidden'), false);

    wizard.skipQueueMovie();
    assert.equal(optConvert.checked, false);
    assert.equal(sliderContainer.classList.contains('hidden'), true);

    wizard.skipQueueMovie();
    assert.equal(optConvert.checked, true);
    assert.equal(sliderContainer.classList.contains('hidden'), false);
    wizard.close({ force: true });

    // 2. smartConversionDefault: false keeps H.264 unchecked as well
    wizard.open({
        autoSearch: false,
        smartConversionDefault: false,
        queue: [{ projectName: 'Film1.H264', query: 'Film 1', hasInefficientCodec: true, codecChecked: true }],
    });
    assert.equal(optConvert.checked, false);
    wizard.close({ force: true });

    // 3. phase=structure (codecChecked: false) keeps default until /api/scan-project finishes + stale-guard ignores old film
    optConvert.checked = true;
    scanRequests.length = 0;
    scanResolvers.clear();
    wizard.open({
        autoSearch: false,
        smartConversionDefault: true,
        queue: [
            { projectName: 'Unchecked.AV1', query: 'Unchecked 1', codecChecked: false },
            { projectName: 'Unchecked.H264', query: 'Unchecked 2', codecChecked: false },
        ],
    });
    assert.equal(optConvert.checked, true, 'Does not prematurely disable H.265 while codecChecked === false');
    assert.deepEqual(scanRequests, ['Unchecked.AV1']);

    // User skips to Film 2 before Film 1 scan finishes -> stale Film 1 AV1 response must NOT turn off Film 2
    wizard.skipQueueMovie();
    assert.deepEqual(scanRequests, ['Unchecked.AV1', 'Unchecked.H264']);
    scanResolvers.get('Unchecked.AV1')({ has_inefficient_video: false, codec_checked: true });
    await flushAsync();
    assert.equal(optConvert.checked, true, 'Stale scan response for skipped movie must be ignored');

    // Film 2 resolves as AV1 -> turns off Film 2 cleanly
    scanResolvers.get('Unchecked.H264')({ has_inefficient_video: false, codec_checked: true });
    await flushAsync();
    assert.equal(optConvert.checked, false);
    wizard.close({ force: true });

    // 3b. phase=structure HTTP 500 error keeps current convert state and logs project name + HTTP status
    optConvert.checked = true;
    scanRequests.length = 0;
    scanResolvers.clear();
    logs.length = 0;
    wizard.open({
        autoSearch: false,
        smartConversionDefault: true,
        queue: [{ projectName: 'BrokenScan.Film', query: 'Broken Scan', codecChecked: false }],
    });
    assert.deepEqual(scanRequests, ['BrokenScan.Film']);
    scanResolvers.get('BrokenScan.Film')({}, { ok: false, status: 500 });
    await flushAsync();
    assert.equal(optConvert.checked, true, 'Failed codec check keeps existing conversion state');
    assert.ok(
        logs.some((entry) => entry.includes('BrokenScan.Film') && entry.includes('HTTP 500')),
        `Expected error log with project name and HTTP 500, got: ${JSON.stringify(logs)}`
    );
    wizard.close({ force: true });

    // 4. Legacy queue items without codec metadata preserve E6-AK1 carry-over and do NOT fetch /api/scan-project
    scanRequests.length = 0;
    wizard.open({
        autoSearch: false,
        queue: [
            { projectName: 'Legacy1', query: 'Legacy 1' },
            { projectName: 'Legacy2', query: 'Legacy 2' },
        ],
    });
    optConvert.checked = false;
    optConvert.dispatchEvent({ type: 'change' });
    wizard.skipQueueMovie();
    assert.equal(optConvert.checked, false, 'Carry-over preserved for metadata-less queue items');
    assert.deepEqual(scanRequests, []);
});

// ============================================================================
// AK2 & AK4: app.js handleSmartInboxClick, startSeriesGroupWorkflow, selectShow & non-destructive profile save
// ============================================================================
test('AK2 & AK4: app.js handles AV1 inbox clicks without localStorage overwrite or hidden estimate runs, series groups, and non-destructive profile saves', async () => {
    const estimateCalls = [];
    const savedProfiles = [];
    let nextProfileResponse = { is_custom: true, auto_h265: 'j', copy_to_nas: true, copy_to_pcloud: false };

    const fetchMock = async (url, opts = {}) => {
        if (url.includes('/api/estimate-conversion')) {
            estimateCalls.push(url);
            return { ok: true, status: 200, json: async () => ({ estimates: {} }) };
        }
        if (url.startsWith('/api/scan-project')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    current_dir: '/inbox/AV1.Movie',
                    files: ['AV1.Movie.mkv'],
                    video_filenames: ['AV1.Movie.mkv'],
                    has_inefficient_video: false,
                    codec_checked: true,
                    is_single_file: false,
                }),
            };
        }
        if (url.startsWith('/api/profile') && (!opts.method || opts.method === 'GET')) {
            return { ok: true, status: 200, json: async () => nextProfileResponse };
        }
        if (url === '/api/profile' && opts.method === 'POST') {
            savedProfiles.push(JSON.parse(opts.body));
            return { ok: true, status: 200, json: async () => ({ success: true }) };
        }
        if (url === '/api/process' && opts.method === 'POST') {
            return { ok: true, status: 200, json: async () => ({ job_id: 'j1', status: 'queued' }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
    };

    const storage = createStorageMock({
        conversionSettings: JSON.stringify({ movieOptionConvert: true, seriesOptionConvert: true }),
    });
    const { doc, sandbox, wizardCalls, movieConvert, seriesConvert } = buildAppSandbox({
        fetchImpl: fetchMock,
        localStorageMock: storage,
        smartConversionDefault: true,
    });

    // 1. handleSmartInboxClick on AV1 movie sets convert=false immediately, passes codec to wizard, keeps localStorage untouched, and triggers no hidden estimate
    sandbox.__setInboxSuggestions([
        {
            project: 'AV1.Movie.2024',
            media_type: 'movie',
            is_dir: true,
            video_filenames: ['AV1.Movie.2024.mkv'],
            has_inefficient_codec: false,
            codec_checked: true,
        },
        {
            project: 'Show.S01E01.AV1.mkv',
            media_type: 'tv',
            is_dir: false,
            has_inefficient_codec: false,
            codec_checked: true,
        },
        {
            project: 'Show.S01E02.AV1.mkv',
            media_type: 'tv',
            is_dir: false,
            has_inefficient_codec: false,
            codec_checked: true,
        },
        {
            project: 'Show.S01E03.H264.mkv',
            media_type: 'tv',
            is_dir: false,
            has_inefficient_codec: true,
            codec_checked: true,
        },
    ]);

    sandbox.handleSmartInboxClick('AV1.Movie.2024', 'movie', 'AV1 Movie');
    await flushAsync();
    assert.equal(movieConvert.checked, false);
    assert.equal(wizardCalls.length, 1);
    assert.equal(wizardCalls[0].hasInefficientCodec, false);
    assert.equal(wizardCalls[0].codecChecked, true);
    assert.equal(storage.writes.length, 0, 'Smart conversion must not overwrite localStorage.conversionSettings');
    assert.equal(estimateCalls.length, 0, 'Hidden legacy context panels must not start /api/estimate-conversion');

    // 2. Series group: all-AV1 episodes -> unchecked; mixed (AV1 + H.264) -> checked
    await sandbox.startSeriesGroupWorkflow('AV1 Show', ['Show.S01E01.AV1.mkv', 'Show.S01E02.AV1.mkv']);
    assert.equal(seriesConvert.checked, false, 'All-AV1 series group disables H.265');

    // 3. selectShow with custom auto_h265="j" still leaves AV1 season unchecked, and #btn-preview-execute preserves "j"
    nextProfileResponse = { is_custom: true, auto_h265: 'j', copy_to_nas: true, copy_to_pcloud: false };
    await sandbox.selectShow({ id: '100', name: 'AV1 Show', provider: 'tmdb' });
    assert.equal(seriesConvert.checked, false, 'Custom auto_h265="j" must not force H.265 on known-AV1 season');

    sandbox.setCurrentPreviewPayload({ media_type: 'tv', show_name: 'AV1 Show', provider: 'tmdb', show_id: '100' });
    await doc.getElementById('btn-preview-execute').click();
    await flushAsync();
    assert.equal(savedProfiles.length, 1);
    assert.equal(savedProfiles[0].profile.auto_h265, 'j', 'Existing auto_h265="j" must be preserved when unchecked due to AV1');

    // 4. First-time profile save (is_custom: false) on known-AV1 season stores "j" (smart default), not "n"
    nextProfileResponse = { is_custom: false, auto_h265: 'n', copy_to_nas: true, copy_to_pcloud: false };
    await sandbox.selectShow({ id: '101', name: 'New AV1 Show', provider: 'tmdb' });
    assert.equal(seriesConvert.checked, false);
    sandbox.setCurrentPreviewPayload({ media_type: 'tv', show_name: 'New AV1 Show', provider: 'tmdb', show_id: '101' });
    await doc.getElementById('btn-preview-execute').click();
    await flushAsync();
    assert.equal(savedProfiles.length, 2);
    assert.equal(savedProfiles[1].profile.auto_h265, 'j', 'First-time save on AV1 season must keep smart default "j" for future H.264 seasons');

    // 5. Mixed series group (AV1 + H.264) -> checked; deliberate user uncheck saves "n"
    await sandbox.startSeriesGroupWorkflow('Mixed Show', ['Show.S01E01.AV1.mkv', 'Show.S01E03.H264.mkv']);
    assert.equal(seriesConvert.checked, true, 'Mixed AV1+H.264 group enables H.265');
    seriesConvert.checked = false;
    sandbox.setCurrentPreviewPayload({ media_type: 'tv', show_name: 'Mixed Show', provider: 'tmdb', show_id: '102' });
    await doc.getElementById('btn-preview-execute').click();
    await flushAsync();
    assert.equal(savedProfiles.length, 3);
    assert.equal(savedProfiles[2].profile.auto_h265, 'n', 'Explicit user opt-out on H.264 season saves "n"');

    // 6. selectProject resets codec & profile state to stored defaults (no state leak from previous AV1 project)
    sandbox.applySmartConversionDefault(false, { codecKnown: true });
    assert.equal(movieConvert.checked, false);
    sandbox.__selectProject('Unknown.New.Project');
    assert.equal(sandbox.__getCodecState().currentProjectCodecKnown, false);
    assert.equal(sandbox.__getCodecState().currentShowProfileAutoH265, null);
    assert.equal(movieConvert.checked, true, 'Stored localStorage default restored on new project before scan finishes');
});
