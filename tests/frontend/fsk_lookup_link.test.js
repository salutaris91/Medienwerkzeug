import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
    renderNfoEditor,
    buildFskLookupUrl,
    syncFskLookupAnchor,
} from '../../gui/static/js/nfo_editor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexHtml = fs.readFileSync(path.resolve(__dirname, '../../gui/static/index.html'), 'utf8');
const appJs = fs.readFileSync(path.resolve(__dirname, '../../gui/static/app.js'), 'utf8');
const filmWizardJs = fs.readFileSync(path.resolve(__dirname, '../../gui/static/js/film_wizard.js'), 'utf8');

function createEditorDom() {
    function makeEl(tag) {
        const classes = new Set();
        const attrs = new Map();
        const listeners = new Map();
        const children = [];
        let idVal = '';
        let textVal = '';
        let valStore = '';
        const el = {
            tagName: String(tag).toUpperCase(),
            type: '',
            href: '',
            target: '',
            rel: '',
            title: '',
            placeholder: '',
            rows: 0,
            disabled: false,
            style: {},
            get id() { return idVal; },
            set id(v) { idVal = String(v || ''); },
            get value() { return valStore; },
            set value(v) { valStore = String(v ?? ''); },
            get textContent() { return textVal + children.map((c) => c.textContent).join(''); },
            set textContent(v) { textVal = String(v ?? ''); children.length = 0; },
            set innerHTML(v) { textVal = String(v ?? ''); children.length = 0; },
            get className() { return Array.from(classes).join(' '); },
            set className(v) {
                classes.clear();
                String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
            },
            classList: {
                add: (...ns) => ns.forEach((n) => n && classes.add(n)),
                remove: (...ns) => ns.forEach((n) => classes.delete(n)),
                contains: (n) => classes.has(n),
                toggle(n, force) {
                    const on = force === undefined ? !classes.has(n) : Boolean(force);
                    if (on && n) classes.add(n);
                    else classes.delete(n);
                    return on;
                },
            },
            get children() { return children; },
            setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = v; },
            getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
            removeAttribute(k) { attrs.delete(k); },
            appendChild(ch) { if (ch) children.push(ch); return ch; },
            addEventListener(type, fn) {
                if (!listeners.has(type)) listeners.set(type, []);
                listeners.get(type).push(fn);
            },
            dispatchEvent(ev) {
                (listeners.get(ev.type) || []).forEach((fn) => fn(ev));
            },
            click() {
                el.dispatchEvent({ type: 'click', target: el, preventDefault() {} });
            },
        };
        el.ownerDocument = { createElement: makeEl };
        return el;
    }
    return makeEl('div');
}

test('#102 AK1: buildFskLookupUrl encodes Google search query cleanly, deduplicates trailing (YYYY), and returns empty string without title', () => {
    const cases = [
        ['A Great Awakening', '2026', 'https://www.google.com/search?q=A+Great+Awakening+2026+FSK'],
        ['A Great Awakening (2026)', '2026', 'https://www.google.com/search?q=A+Great+Awakening+2026+FSK'],
        ['A Great Awakening (2026)', '', 'https://www.google.com/search?q=A+Great+Awakening+2026+FSK'],
        ['Fast & Furious + Co. – Ära', '2023', 'https://www.google.com/search?q=Fast+%26+Furious+%2B+Co.+%E2%80%93+%C3%84ra+2023+FSK'],
        ['Inception', 'invalid', 'https://www.google.com/search?q=Inception+FSK'],
        ['   ', '2026', ''],
        ['(2026)', '', 'https://www.google.com/search?q=%282026%29+FSK'],
    ];

    for (const [title, year, expected] of cases) {
        assert.equal(buildFskLookupUrl(title, year), expected, `Failed for (${title}, ${year})`);
    }
});

test('#102 AK2: renderNfoEditor renders FSK lookup link outside <label> with target=_blank + rel=noopener noreferrer and keeps href live', () => {
    const container = createEditorDom();
    const editor = renderNfoEditor(
        container,
        { title: 'A Great Awakening', year: '2026', fsk: '' },
        null,
        { idPrefix: 'nfo-agent-movie', showSourceBadges: true }
    );

    const link = editor.elements.fskLookupLink;
    assert.ok(link, 'fskLookupLink element must be exposed on editor.elements');
    assert.equal(link.tagName, 'A');
    assert.equal(link.id, 'nfo-agent-movie-fsk-lookup');
    assert.equal(link.getAttribute('target'), '_blank');
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(link.classList.contains('hidden'), false);
    assert.equal(link.getAttribute('href'), 'https://www.google.com/search?q=A+Great+Awakening+2026+FSK');
    assert.match(link.getAttribute('aria-label') || '', /A Great Awakening \(2026\).*neuen Tab/);

    // Verify link is a sibling inside .mw-wizard-field-fsk, NOT nested inside <label>
    const root = container.children[0];
    const metaRow = root.children[1];
    const fskField = metaRow.children[1];
    const fskLabel = fskField.children[0];
    assert.equal(fskLabel.tagName, 'LABEL');
    assert.equal(fskLabel.children.some((ch) => ch.tagName === 'A'), false, '<label> must not wrap the external <a> link');

    // Manual edit updates href immediately; clearing title hides link
    editor.elements.title.value = 'Interstellar';
    editor.elements.year.value = '2014';
    assert.equal(link.getAttribute('href'), 'https://www.google.com/search?q=Interstellar+2014+FSK');

    editor.setValues({ title: '', year: '', fsk: '' });
    assert.equal(link.classList.contains('hidden'), true);
    assert.equal(link.getAttribute('href'), '#');

    // Provider comparison click on title updates FSK lookup link
    editor.setValues({ title: 'Original Title', year: '2024', fsk: '' });
    editor.setProviderComparison({
        provider_order: ['tmdb', 'ofdb'],
        providers: {
            tmdb: { status: 'ok', fields: { title: 'Original Title', year: '2024', plot: '', fsk: '', genres: [] } },
            ofdb: { status: 'ok', fields: { title: 'Deutscher Titel', year: '2024', plot: '', fsk: '', genres: [] } },
        },
    });
    editor.providerBadges.title.ofdb.click();
    assert.equal(link.getAttribute('href'), 'https://www.google.com/search?q=Deutscher+Titel+2024+FSK');

    editor.resetToInitial();
    assert.equal(link.getAttribute('href'), 'https://www.google.com/search?q=Original+Title+2024+FSK');
});

test('#102 AK3: Series NFO-Agent and FSK-Batch modal sync lookup link for single titles and hide for multi-title batches', () => {
    // HTML semantics check: #nfo-agent-show-fsk-lookup is outside <label for="nfo-agent-show-fsk">
    assert.match(indexHtml, /<label for="nfo-agent-show-fsk">Altersfreigabe[\s\S]*?<\/label>\s*<select id="nfo-agent-show-fsk">/);
    assert.match(indexHtml, /<a id="nfo-agent-show-fsk-lookup"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
    assert.match(indexHtml, /<a id="fsk-batch-lookup-link"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);

    // VM test of app.js helpers
    const byId = new Map();
    const makeNode = (id) => {
        const classes = new Set(['hidden']);
        const attrs = new Map();
        const node = {
            id,
            value: '',
            href: '#',
            target: '',
            rel: '',
            title: '',
            style: {},
            dataset: {},
            classList: {
                add: (...ns) => ns.forEach((n) => classes.add(n)),
                remove: (...ns) => ns.forEach((n) => classes.delete(n)),
                contains: (n) => classes.has(n),
            },
            setAttribute(k, v) { attrs.set(k, String(v)); },
            getAttribute(k) { return attrs.get(k) || null; },
            removeAttribute(k) { attrs.delete(k); },
            querySelectorAll: () => [],
            addEventListener() {},
        };
        byId.set(id, node);
        return node;
    };

    ['nfo-agent-show-title', 'nfo-agent-search-title', 'nfo-agent-show-year', 'nfo-agent-show-fsk-lookup', 'fsk-batch-lookup-link'].forEach(makeNode);

    const sandbox = {
        window: { fetch: async () => ({ ok: true, json: async () => ({}) }), location: { reload() {} }, addEventListener() {} },
        document: {
            cookie: 'mw_csrf_token=t',
            body: makeNode('body'),
            documentElement: { style: { setProperty() {}, removeProperty() {} } },
            createElement: () => makeNode('tmp'),
            getElementById: (id) => byId.get(id) || null,
            querySelectorAll: () => [],
            querySelector: () => null,
            addEventListener() {},
        },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        Headers: class Headers {},
        URLSearchParams,
        syncFskLookupAnchor,
        console: { log() {}, warn() {}, error() {} },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        setTimeout: () => 1,
        clearTimeout() {},
        setInterval: () => 1,
        clearInterval() {},
    };
    sandbox.globalThis = sandbox;
    const stripped = appJs.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
    vm.createContext(sandbox);
    vm.runInContext(stripped, sandbox);

    // 1. Series NFO-Agent link sync
    byId.get('nfo-agent-show-title').value = 'Dark';
    byId.get('nfo-agent-show-year').value = '2017';
    sandbox.syncSeriesNfoAgentFskLookupLink();
    assert.equal(byId.get('nfo-agent-show-fsk-lookup').classList.contains('hidden'), false);
    assert.equal(byId.get('nfo-agent-show-fsk-lookup').getAttribute('href'), 'https://www.google.com/search?q=Dark+2017+FSK');

    // 2. Single movie with generic movie.nfo uses parent folder name
    sandbox.syncFskBatchLookupLink([{ path: '/media/Filme/A Great Awakening (2026)/movie.nfo', media_kind: 'movie' }], 'movie');
    assert.equal(byId.get('fsk-batch-lookup-link').classList.contains('hidden'), false);
    assert.equal(byId.get('fsk-batch-lookup-link').getAttribute('href'), 'https://www.google.com/search?q=A+Great+Awakening+2026+FSK');

    // 3. Multiple episodes of the SAME series keep lookup visible for that series
    sandbox.syncFskBatchLookupLink([
        { path: '/media/Serien/Breaking Bad (2008)/Staffel 1/S01E01.nfo', series_path: '/media/Serien/Breaking Bad (2008)', media_kind: 'series' },
        { path: '/media/Serien/Breaking Bad (2008)/Staffel 1/S01E02.nfo', series_path: '/media/Serien/Breaking Bad (2008)', media_kind: 'series' },
    ], 'series');
    assert.equal(byId.get('fsk-batch-lookup-link').classList.contains('hidden'), false);
    assert.equal(byId.get('fsk-batch-lookup-link').getAttribute('href'), 'https://www.google.com/search?q=Breaking+Bad+2008+FSK');

    // 4. Multi-movie batch across DIFFERENT titles hides the single-title lookup link
    sandbox.syncFskBatchLookupLink([
        { path: '/media/Filme/Film A (2020)/movie.nfo', media_kind: 'movie' },
        { path: '/media/Filme/Film B (2021)/movie.nfo', media_kind: 'movie' },
    ], 'movie');
    assert.equal(byId.get('fsk-batch-lookup-link').classList.contains('hidden'), true);
});

test('#102 AK4: Cache-Busting synchronized at ?v>=134 across index.html, app.js (12 imports), and film_wizard.js (3 imports)', () => {
    const styleMatch = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const appMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(styleMatch && appMatch);
    const v = appMatch[1];
    assert.ok(Number(v) >= 134, `Expected ?v>=134, got ${v}`);
    assert.equal(styleMatch[1], v);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.equal(appImports.length, 12);
    assert.equal(wizImports.length, 3);
    for (const m of [...appImports, ...wizImports]) {
        assert.equal(m[1], v);
    }
});
