import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appJsPath = path.resolve(__dirname, '../../gui/static/app.js');
const indexHtmlPath = path.resolve(__dirname, '../../gui/static/index.html');
const styleCssPath = path.resolve(__dirname, '../../gui/static/style.css');
const filmWizardJsPath = path.resolve(__dirname, '../../gui/static/js/film_wizard.js');

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'polygon', 'polyline', 'path', 'line', 'rect', 'circle']);

function decodeHtmlEntities(str) {
    return String(str || '')
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

/**
 * Minimal Mock DOM intentionally omitting forbidden methods (insertBefore, parentNode,
 * parentElement, classList.toggle, createElementNS, closest, remove, replaceChildren)
 * so any accidental usage fails immediately.
 */
function createStrictMockDom() {
    const elementsById = {};

    function matchesSingle(el, sel) {
        if (!sel || !el) return false;
        const s = sel.trim();
        if (s.startsWith('#')) return el.id === s.slice(1);
        if (s.startsWith('.')) return Boolean(el.classList && el.classList.contains(s.slice(1)));
        if (s.startsWith('[') && s.endsWith(']')) {
            const inner = s.slice(1, -1);
            const eq = inner.indexOf('=');
            if (eq !== -1) {
                const k = inner.slice(0, eq).trim();
                const v = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
                return el.getAttribute(k) === v;
            }
            return el.hasAttribute(inner);
        }
        return Boolean(el.tagName && el.tagName.toLowerCase() === s.toLowerCase());
    }

    function findDescendants(root, parts) {
        if (!parts.length) return [];
        const [first, ...rest] = parts;
        const out = [];
        const walk = (curr) => {
            if (!curr || !Array.isArray(curr.children)) return;
            for (const child of curr.children) {
                if (matchesSingle(child, first)) {
                    if (rest.length === 0) out.push(child);
                    else out.push(...findDescendants(child, rest));
                }
                walk(child);
            }
        };
        walk(root);
        return out;
    }

    function createMockElement(tagName, id = '') {
        const attrs = {};
        const listeners = {};
        const classes = new Set();
        let rawInnerHtml = '';
        let textContentVal = '';

        const el = {
            tagName: String(tagName || 'div').toUpperCase(),
            id,
            style: { cssText: '' },
            dataset: {},
            children: [],
            disabled: false,
            checked: false,
            value: '',
            title: '',
            onclick: null,
            classList: {
                add: (...cls) => cls.forEach((c) => c && classes.add(c)),
                remove: (...cls) => cls.forEach((c) => classes.delete(c)),
                contains: (c) => classes.has(c),
            },
            get className() {
                return Array.from(classes).join(' ');
            },
            set className(val) {
                classes.clear();
                String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
            },
            setAttribute(name, val) {
                const sVal = String(val);
                attrs[name] = sVal;
                if (name === 'id') {
                    el.id = sVal;
                    elementsById[sVal] = el;
                } else if (name === 'class') {
                    el.className = sVal;
                } else if (name === 'disabled') {
                    el.disabled = true;
                } else if (name === 'checked') {
                    el.checked = true;
                } else if (name.startsWith('data-')) {
                    const camel = name.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                    el.dataset[camel] = sVal;
                }
            },
            getAttribute(name) {
                return name in attrs ? attrs[name] : null;
            },
            hasAttribute(name) {
                return name in attrs;
            },
            removeAttribute(name) {
                delete attrs[name];
                if (name === 'disabled') el.disabled = false;
            },
            appendChild(child) {
                el.children.push(child);
                return child;
            },
            addEventListener(type, fn) {
                if (!listeners[type]) listeners[type] = [];
                listeners[type].push(fn);
            },
            click() {
                if (el.disabled) return;
                if (typeof el.onclick === 'function') el.onclick({ target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} });
                for (const fn of listeners.click || []) {
                    fn({ target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} });
                }
            },
            dispatchEvent(ev) {
                for (const fn of listeners[ev.type] || []) fn(ev);
            },
            querySelectorAll(selector) {
                const results = [];
                for (const branch of String(selector || '').split(',')) {
                    const parts = branch.trim().split(/\s+/).filter(Boolean);
                    results.push(...findDescendants(el, parts));
                }
                return results;
            },
            querySelector(selector) {
                return el.querySelectorAll(selector)[0] || null;
            },
            get textContent() {
                if (el.children.length === 0) return textContentVal;
                return textContentVal + el.children.map((c) => c.textContent).join('');
            },
            set textContent(val) {
                textContentVal = String(val ?? '');
                el.children.length = 0;
                rawInnerHtml = '';
            },
            get innerHTML() {
                return rawInnerHtml;
            },
            set innerHTML(html) {
                rawInnerHtml = String(html || '');
                textContentVal = '';
                el.children.length = 0;
                parseHtmlInto(el, rawInnerHtml);
            },
        };
        if (id) elementsById[id] = el;
        return el;
    }

    function parseHtmlInto(rootEl, html) {
        if (!html) return;
        const stack = [rootEl];
        const tokenRe = /<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi;
        let match;
        while ((match = tokenRe.exec(html)) !== null) {
            if (match[4] !== undefined) {
                const top = stack[stack.length - 1];
                if (top.children.length === 0) {
                    top.textContent = (top.textContent || '') + decodeHtmlEntities(match[4]);
                }
                continue;
            }
            const isClosing = match[1] === '/';
            const tag = match[2].toLowerCase();
            const attrStr = match[3] || '';
            if (isClosing) {
                for (let i = stack.length - 1; i > 0; i--) {
                    if (stack[i].tagName.toLowerCase() === tag) {
                        stack.length = i;
                        break;
                    }
                }
                continue;
            }
            const node = createMockElement(tag);
            const attrRe = /([a-z0-9\-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/gi;
            let am;
            while ((am = attrRe.exec(attrStr)) !== null) {
                const aName = am[1].toLowerCase();
                const aVal = am[2] !== undefined ? decodeHtmlEntities(am[2]) : (am[3] !== undefined ? decodeHtmlEntities(am[3]) : '');
                node.setAttribute(aName, aVal);
            }
            stack[stack.length - 1].appendChild(node);
            if (!VOID_TAGS.has(tag) && !attrStr.trim().endsWith('/')) {
                stack.push(node);
            }
        }
    }

    const root = createMockElement('div', '__root__');
    const cardSmartInbox = createMockElement('div', 'card-smart-inbox');
    const smartInboxList = createMockElement('div', 'smart-inbox-list');
    const filterBar = createMockElement('div', 'smart-inbox-filter-bar');
    const sortBar = createMockElement('div', 'smart-inbox-sort-bar');
    const bulkActions = createMockElement('div', 'smart-inbox-bulk-actions');
    const groupBanner = createMockElement('div', 'smart-inbox-group-banner');
    cardSmartInbox.appendChild(filterBar);
    cardSmartInbox.appendChild(sortBar);
    cardSmartInbox.appendChild(groupBanner);
    cardSmartInbox.appendChild(bulkActions);
    cardSmartInbox.appendChild(smartInboxList);
    root.appendChild(cardSmartInbox);

    const document = {
        cookie: '',
        body: root,
        createElement: (tag) => createMockElement(tag),
        getElementById: (id) => elementsById[id] || null,
        querySelector: (sel) => root.querySelector(sel),
        querySelectorAll: (sel) => root.querySelectorAll(sel),
        addEventListener: () => {},
    };

    return { document, elementsById, createMockElement };
}

function loadAppEnvironment({ fetchHandler, confirmResult = true } = {}) {
    const dom = createStrictMockDom();
    const sessionStore = {};
    const alerts = [];
    const confirms = [];
    const fetchCalls = [];

    const mockFetch = async (url, opts = {}) => {
        fetchCalls.push({ url: String(url), opts });
        if (typeof fetchHandler === 'function') {
            return fetchHandler(String(url), opts);
        }
        return { ok: true, status: 200, json: async () => ({ status: 'success' }) };
    };

    const windowObj = {
        fetch: mockFetch,
        location: { href: 'http://localhost/' },
        addEventListener: () => {},
        confirm: (msg) => { confirms.push(msg); return confirmResult; },
        alert: (msg) => { alerts.push(msg); },
    };

    const rawApp = fs.readFileSync(appJsPath, 'utf8')
        .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '');

    const sandbox = {
        window: windowObj,
        document: dom.document,
        fetch: mockFetch,
        confirm: windowObj.confirm,
        alert: windowObj.alert,
        console,
        setTimeout: () => 0,
        clearTimeout: () => {},
        setInterval: () => 0,
        clearInterval: () => {},
        Event: class Event { constructor(type) { this.type = type; } },
        Headers: class Headers { set() {} },
        sessionStorage: {
            getItem: (k) => (k in sessionStore ? sessionStore[k] : null),
            setItem: (k, v) => { sessionStore[k] = String(v); },
            removeItem: (k) => { delete sessionStore[k]; },
        },
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        formatBytes: (b) => `${b} B`,
        cleanSeriesName: (s) => String(s || ''),
        fetchStats: async () => {
            fetchCalls.push({ url: '/api/stats', opts: {} });
            return { total: 0 };
        },
        fetchSmartInboxSuggestions: async (opts = {}) => {
            const url = `/api/inbox/analyze?phase=${opts.phase || 'full'}&force=${opts.force ? '1' : '0'}`;
            const res = await mockFetch(url, { method: 'GET' });
            return res.json();
        },
        applyTheme: () => {},
        initFilmWizard: () => {},
        openFilmWizard: () => {},
        renderPreviewData: () => {},
        collectPreviewSelection: () => ({}),
        renderNfoEditor: () => {},
        buildMovieNfoOverrides: () => ({}),
        buildWizardMovieOverrides: () => ({}),
        normalizeFsk: (v) => v,
        parseGenres: () => [],
        buildFskLookupUrl: () => '',
        syncFskLookupAnchor: () => {},
        setupMaskedInput: () => {},
        setMaskedInputValue: () => {},
        validateAllMaskedFields: () => true,
        updateMwDataPanel: () => {},
        prepareSeriesPayload: () => ({}),
        loadConversionRecommendations: () => {},
        triggerQualityHintUpdates: () => {},
        osBasename: (p) => String(p || '').split('/').pop(),
        formatFskLabel: (v) => String(v || ''),
        guessSeasonAndEpisode: () => null,
        guessEpisodeNumber: () => null,
        cleanFilenameForManualTitle: (s) => s,
    };
    sandbox.globalThis = sandbox;
    sandbox.self = sandbox;

    vm.createContext(sandbox);
    vm.runInContext(rawApp, sandbox);
    return { ctx: sandbox, dom, alerts, confirms, fetchCalls };
}

test('AK5: Split panel toggle renders in mock DOM, persists across refreshes, escapes XSS, and supports video_relpaths search', () => {
    const { ctx, dom } = loadAppEnvironment();
    const packItem = {
        project: 'TeFstadthFros1GrmnDLA3180BuRyx65u',
        media_type: 'tv',
        confidence: 'low',
        suggested_query: 'TeFstadthFros1GrmnDLA3180BuRyx65u',
        video_count: 2,
        is_dir: true,
        video_filenames: ['funxd1.mkv', 'funxd2.mkv'],
        video_relpaths: [
            'The.Fast.and.the.Furious.1-7/funxd1.mkv',
            'The.Fast.and.the.Furious.1-7/<img src=x onerror=alert(1)>.mkv',
        ],
        reasons: ['Serie erkannt'],
    };
    const singleDirItem = {
        project: 'SingleMovie',
        media_type: 'movie',
        video_count: 1,
        is_dir: true,
        video_filenames: ['movie.mkv'],
        video_relpaths: ['movie.mkv'],
        reasons: ['Film erkannt'],
    };

    ctx.renderSmartInboxList([packItem, singleDirItem], new Set());

    const list = dom.elementsById['smart-inbox-list'];
    const items = list.querySelectorAll('.smart-inbox-item');
    assert.equal(items.length, 2);

    const toggleButtons = list.querySelectorAll('.btn-toggle-split-panel');
    assert.equal(toggleButtons.length, 1, 'Only multi-video directory gets split toggle button');
    assert.equal(toggleButtons[0].getAttribute('aria-expanded'), 'false');
    assert.equal(list.querySelectorAll('.smart-inbox-split-panel').length, 0);

    // Search matches subfolder path in video_relpaths even while collapsed
    const filtered = ctx.filterInboxSuggestions([packItem, singleDirItem], 'all', 'Furious');
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].project, packItem.project);

    // Expand panel
    toggleButtons[0].click();
    assert.ok(ctx.expandedInboxSplitProjects.has(packItem.project));
    const panel = list.querySelector('.smart-inbox-split-panel');
    assert.ok(panel, 'Split panel rendered when expanded');
    assert.equal(list.querySelector('.btn-toggle-split-panel').getAttribute('aria-expanded'), 'true');
    assert.equal(panel.querySelectorAll('.smart-inbox-split-row').length, 2);

    // XSS check: malicious path rendered as textContent, no <img> element created
    assert.equal(panel.querySelectorAll('img').length, 0);
    const paths = panel.querySelectorAll('.smart-inbox-split-path').map((el) => el.textContent);
    assert.equal(paths[1], 'The.Fast.and.the.Furious.1-7/<img src=x onerror=alert(1)>.mkv');

    // Background refresh keeps panel expanded
    ctx.renderSmartInboxList([packItem, singleDirItem], new Set());
    assert.ok(list.querySelector('.smart-inbox-split-panel'), 'Expanded state survives 6s refresh');

    // Pruning when project disappears
    ctx.renderSmartInboxList([singleDirItem], new Set());
    assert.equal(ctx.expandedInboxSplitProjects.has(packItem.project), false);
});

test('AK5: split_all uses force:false without /api/stats, resets hiding tv filter to all, and preselects movie projects only', async () => {
    const newMovies = [
        {
            project: 'The Fast and the Furious - funxd1',
            media_type: 'movie',
            video_count: 1,
            is_dir: true,
            video_filenames: ['funxd1.mkv'],
            video_relpaths: ['funxd1.mkv'],
            suggested_query: 'The Fast and the Furious',
        },
        {
            project: 'The Fast and the Furious - funxd2',
            media_type: 'movie',
            video_count: 1,
            is_dir: true,
            video_filenames: ['funxd2.mkv'],
            video_relpaths: ['funxd2.mkv'],
            suggested_query: 'The Fast and the Furious',
        },
        {
            project: 'BonusEpisode.S01E01',
            media_type: 'tv',
            video_count: 1,
            is_dir: true,
            single_video_relpath: 'BonusEpisode.S01E01/ep1.mkv',
            video_filenames: ['ep1.mkv'],
            video_relpaths: ['ep1.mkv'],
            suggested_query: 'BonusEpisode',
        },
    ];

    const { ctx, dom, fetchCalls } = loadAppEnvironment({
        fetchHandler: async (url) => {
            if (url === '/api/split-project-file') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        status: 'success',
                        new_project: newMovies[0].project,
                        new_projects: newMovies.map((m) => m.project),
                        source_quarantined: true,
                    }),
                };
            }
            if (url.startsWith('/api/inbox/analyze')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        suggestions: newMovies,
                        updated_at: 1700000000,
                        codecs_complete: true,
                    }),
                };
            }
            throw new Error(`Unexpected fetch URL: ${url}`);
        },
    });

    // User was on "Serien" filter because the 7-movie pack was classified as tv
    ctx.setInboxFilterState('tv');
    const ok = await ctx.splitInboxProjectAll('FastPack', 3);
    assert.equal(ok, true);

    // No /api/stats call and analyze called with force=0
    assert.equal(fetchCalls.some((c) => c.url.includes('/api/stats')), false);
    const analyzeCalls = fetchCalls.filter((c) => c.url.startsWith('/api/inbox/analyze'));
    assert.ok(analyzeCalls.length >= 1);
    assert.ok(analyzeCalls.every((c) => c.url.includes('force=0')));

    // Category filter automatically reset from tv -> all
    assert.equal(ctx.getInboxFilterState(), 'all');

    // Newly created movie projects preselected, TV episode NOT preselected as movie
    assert.equal(ctx.selectedInboxMovieProjects.has('The Fast and the Furious - funxd1'), true);
    assert.equal(ctx.selectedInboxMovieProjects.has('The Fast and the Furious - funxd2'), true);
    assert.equal(ctx.selectedInboxMovieProjects.has('BonusEpisode.S01E01'), false);

    // Bulk bar displays "Als Filmreihe verarbeiten (2)"
    const movieQueueBtn = dom.elementsById['btn-bulk-queue-movies'];
    assert.ok(movieQueueBtn, 'Bulk movie queue button visible');
    assert.equal(movieQueueBtn.textContent, 'Als Filmreihe verarbeiten (2)');
});

test('AK5: splitInboxProjectSingle posts relative file_name with force:false refresh and alerts visibly on 409 error', async () => {
    let splitBody = null;
    let shouldFail = false;
    const { ctx, alerts, fetchCalls } = loadAppEnvironment({
        fetchHandler: async (url, opts) => {
            if (url === '/api/split-project-file') {
                splitBody = JSON.parse(opts.body);
                if (shouldFail) {
                    return {
                        ok: false,
                        status: 409,
                        json: async () => ({ status: 'error', error: 'Projekt wird derzeit verarbeitet oder wartet in der Warteschlange.' }),
                    };
                }
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        status: 'success',
                        new_project: 'The Fast and the Furious - funxd1',
                        new_projects: ['The Fast and the Furious - funxd1'],
                        source_quarantined: false,
                    }),
                };
            }
            if (url.startsWith('/api/inbox/analyze')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ suggestions: [], updated_at: 1700000001, codecs_complete: true }),
                };
            }
            throw new Error(`Unexpected fetch URL: ${url}`);
        },
    });

    const ok = await ctx.splitInboxProjectSingle('FastPack', 'Sub/funxd1.mkv');
    assert.equal(ok, true);
    assert.deepEqual(splitBody, { project: 'FastPack', file_name: 'Sub/funxd1.mkv' });
    assert.ok(fetchCalls.some((c) => c.url.startsWith('/api/inbox/analyze') && c.url.includes('force=0')));

    shouldFail = true;
    const failed = await ctx.splitInboxProjectSingle('FastPack', 'Sub/funxd2.mkv');
    assert.equal(failed, false);
    assert.equal(alerts.length, 1);
    assert.match(alerts[0], /Warteschlange/);
});

test('AK5: updateProjectProcessingStatus locks split and select buttons during in-flight split and active job without false queue badge', () => {
    const { ctx, dom } = loadAppEnvironment();
    const packItem = {
        project: 'FastPack',
        media_type: 'tv',
        video_count: 2,
        is_dir: true,
        video_filenames: ['a.mkv', 'b.mkv'],
        video_relpaths: ['Sub/a.mkv', 'Sub/b.mkv'],
    };
    ctx.expandedInboxSplitProjects.add('FastPack');
    ctx.renderSmartInboxList([packItem], new Set());

    const list = dom.elementsById['smart-inbox-list'];
    const row = list.querySelector('.smart-inbox-item');

    // In-flight split locks buttons, but .btn-select-smart does NOT become a queue status badge
    ctx.splittingInboxProjects.add('FastPack');
    ctx.updateProjectProcessingStatus(new Set());
    const selectBtn = row.querySelector('.btn-select-smart');
    assert.equal(selectBtn.disabled, true);
    assert.equal(selectBtn.classList.contains('smart-inbox-status-badge'), false);
    assert.equal(row.querySelector('.btn-delete-smart').disabled, true);
    assert.equal(row.querySelector('.btn-toggle-split-panel').disabled, true);
    assert.equal(row.querySelector('.btn-split-all-inbox').disabled, true);
    assert.equal(row.querySelectorAll('.btn-split-single-inbox').every((b) => b.disabled), true);

    // After split finishes, buttons are unlocked again
    ctx.splittingInboxProjects.delete('FastPack');
    ctx.updateProjectProcessingStatus(new Set());
    assert.equal(selectBtn.disabled, false);
    assert.equal(row.querySelector('.btn-toggle-split-panel').disabled, false);
    assert.equal(row.querySelector('.btn-split-all-inbox').disabled, false);
    assert.equal(row.querySelectorAll('.btn-split-single-inbox').every((b) => !b.disabled), true);

    // Active job processing locks split buttons and shows status badge on .btn-select-smart
    ctx.updateProjectProcessingStatus(new Set(['FastPack']));
    assert.equal(selectBtn.classList.contains('smart-inbox-status-badge'), true);
    assert.equal(row.querySelector('.btn-toggle-split-panel').disabled, true);
    assert.equal(row.querySelector('.btn-split-all-inbox').disabled, true);
});

test('AK6: Cache-busting version is synchronous across index.html, app.js, film_wizard.js and CSS split styles use theme tokens', () => {
    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    const appJs = fs.readFileSync(appJsPath, 'utf8');
    const filmWizardJs = fs.readFileSync(filmWizardJsPath, 'utf8');
    const styleCss = fs.readFileSync(styleCssPath, 'utf8');

    const verMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(verMatch && Number(verMatch[1]) >= 136, 'index.html must reference app.js?v=<N> with N >= 136');
    const ver = verMatch[1];

    assert.match(indexHtml, new RegExp(`href="style\\.css\\?v=${ver}"`));
    assert.match(indexHtml, new RegExp(`src="app\\.js\\?v=${ver}"`));
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);

    const appImports = [...appJs.matchAll(/from\s+['"](\.\/js\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    for (const imp of appImports) {
        assert.ok(imp.endsWith(`?v=${ver}`), `app.js import ${imp} must use ?v=${ver}`);
    }

    const wizardImports = [...filmWizardJs.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(wizardImports.length, 3);
    for (const imp of wizardImports) {
        assert.ok(imp.endsWith(`?v=${ver}`), `film_wizard.js import ${imp} must use ?v=${ver}`);
    }

    assert.match(styleCss, /\.smart-inbox-split-panel\s*\{[^}]*flex-basis:\s*100%/);
    assert.match(styleCss, /\.smart-inbox-split-path\s*\{[^}]*var\(--text-main\)/);
});
