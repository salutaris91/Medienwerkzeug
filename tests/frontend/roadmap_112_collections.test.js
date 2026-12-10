import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
    renderNfoEditor,
    getNfoEditorValues,
    buildMovieNfoOverrides,
    fuzzyFilterCollections,
    renderCollectionsPicker,
    openCollectionsNewDialog,
    openCollectionsManageDialog,
    resetCollectionsCache,
    setCachedCollections,
    normalizeCollectionsSelection,
    collectionsListsEqual,
} from '../../gui/static/js/nfo_editor.js';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const flush = () => new Promise((r) => setTimeout(r, 0));

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);

function createMockDom(initialHtml = '') {
    const byId = new Map();
    const docListeners = {};

    function registerRecursive(node) {
        if (!node) return;
        if (node.id) byId.set(node.id, node);
        if (Array.isArray(node.children)) node.children.forEach(registerRecursive);
    }

    function matchesSelector(el, sel) {
        if (!sel || !el) return false;
        const s = sel.trim();
        if (s.startsWith('#')) return el.id === s.slice(1);
        if (s.startsWith('.')) return el.classList && el.classList.contains(s.slice(1));
        return Boolean(el.tagName && el.tagName.toLowerCase() === s.toLowerCase());
    }

    function findDescendants(root, parts) {
        if (!parts || parts.length === 0) return [];
        const [first, ...rest] = parts;
        const out = [];
        function walk(curr) {
            if (!curr || !Array.isArray(curr.children)) return;
            for (const ch of curr.children) {
                if (matchesSelector(ch, first)) {
                    if (rest.length === 0) out.push(ch);
                    else out.push(...findDescendants(ch, rest));
                }
                walk(ch);
            }
        }
        walk(root);
        return out;
    }

    function collectText(el) {
        let out = (el._textParts || []).join('');
        for (const ch of el.children || []) out += collectText(ch);
        return out;
    }

    function parseHtmlInto(rootEl, html) {
        rootEl.children.length = 0;
        rootEl._textParts = [];
        if (!html) return;
        const stack = [rootEl];
        const tokenRegex = /<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi;
        let match;
        while ((match = tokenRegex.exec(html)) !== null) {
            if (match[4] !== undefined) {
                stack[stack.length - 1]._textParts.push(match[4]);
                continue;
            }
            const isClosing = match[1] === '/';
            const tagName = match[2].toLowerCase();
            const attrStr = match[3] || '';
            if (isClosing) {
                for (let i = stack.length - 1; i > 0; i -= 1) {
                    if (stack[i].tagName.toLowerCase() === tagName) { stack.length = i; break; }
                }
                continue;
            }
            const el = makeElement(tagName);
            el.ownerDocument = rootEl.ownerDocument;
            const attrRegex = /([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi;
            let aMatch;
            while ((aMatch = attrRegex.exec(attrStr)) !== null) {
                const k = aMatch[1];
                const v = aMatch[2] ?? '';
                if (!k) continue;
                if (k === 'class') el.className = v;
                else if (k === 'id') el.id = v;
                else el.setAttribute(k, v);
            }
            stack[stack.length - 1].appendChild(el);
            if (!VOID_TAGS.has(tagName) && !/\/\s*$/.test(attrStr)) stack.push(el);
        }
    }

    function makeElement(tagName) {
        const classes = new Set();
        const attrs = new Map();
        const listeners = {};
        const dataset = {};
        let idVal = '';
        let innerHtmlVal = '';
        let focused = false;

        const el = {
            tagName: String(tagName).toUpperCase(),
            type: '',
            value: '',
            checked: false,
            disabled: false,
            open: false,
            placeholder: '',
            style: {},
            children: [],
            options: [],
            parentNode: null,
            parentElement: null,
            _textParts: [],
            dataset,
            ownerDocument: null,
            showModalCalls: 0,
            closeCalls: 0,
            get id() { return idVal; },
            set id(v) { idVal = String(v || ''); if (idVal) byId.set(idVal, el); },
            get textContent() { return collectText(el); },
            set textContent(v) { const s = String(v ?? ''); innerHtmlVal = s; el.children.length = 0; el._textParts = [s]; },
            get className() { return Array.from(classes).join(' '); },
            set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
            classList: {
                add: (...n) => n.forEach((c) => c && classes.add(c)),
                remove: (...n) => n.forEach((c) => classes.delete(c)),
                contains: (c) => classes.has(c),
                toggle: (c, force) => {
                    if (force === undefined) { if (classes.has(c)) { classes.delete(c); return false; } classes.add(c); return true; }
                    if (force) classes.add(c); else classes.delete(c);
                    return Boolean(force);
                },
            },
            get innerHTML() { return innerHtmlVal; },
            set innerHTML(v) { innerHtmlVal = String(v ?? ''); parseHtmlInto(el, innerHtmlVal); registerRecursive(el); },
            appendChild(child) {
                if (!child) return child;
                child.parentNode = el;
                child.parentElement = el;
                child.ownerDocument = el.ownerDocument || doc;
                el.children.push(child);
                registerRecursive(child);
                return child;
            },
            contains(node) {
                for (let cur = node; cur; cur = cur.parentNode) if (cur === el) return true;
                return false;
            },
            setAttribute(k, v) {
                attrs.set(k, String(v));
                if (k === 'id') el.id = v;
                else if (k === 'class') el.className = v;
                else if (k === 'type') el.type = v;
                else if (k === 'placeholder') el.placeholder = v;
                else if (k === 'open') el.open = true;
                else if (k.startsWith('data-')) {
                    const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                    dataset[camel] = String(v);
                }
            },
            getAttribute(k) {
                if (k === 'id') return el.id || null;
                if (k === 'class') return el.className || null;
                return attrs.has(k) ? attrs.get(k) : null;
            },
            hasAttribute(k) { return attrs.has(k); },
            removeAttribute(k) { attrs.delete(k); if (k === 'open') el.open = false; },
            addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
            removeEventListener(type, fn) { if (listeners[type]) listeners[type] = listeners[type].filter((f) => f !== fn); },
            dispatchEvent(ev) {
                const event = ev && typeof ev === 'object' ? ev : { type: String(ev || '') };
                event.target = event.target || el;
                event.currentTarget = el;
                event.preventDefault = event.preventDefault || (() => { event.defaultPrevented = true; });
                event.stopPropagation = event.stopPropagation || (() => { event.propagationStopped = true; });
                for (const fn of (listeners[event.type] || []).slice()) fn(event);
                return !event.defaultPrevented;
            },
            click() { if (!el.disabled) el.dispatchEvent({ type: 'click' }); },
            focus() { focused = true; el.dispatchEvent({ type: 'focus' }); },
            blur() { focused = false; el.dispatchEvent({ type: 'blur' }); },
            isFocused: () => focused,
            showModal() { el.open = true; el.showModalCalls += 1; attrs.set('open', ''); },
            close() { el.open = false; el.closeCalls += 1; attrs.delete('open'); },
            querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
            querySelectorAll(sel) {
                const groups = String(sel || '').split(',').map((s) => s.trim()).filter(Boolean);
                const seen = new Set();
                const out = [];
                for (const g of groups) {
                    for (const hit of findDescendants(el, g.split(/\s+/).filter(Boolean))) {
                        if (!seen.has(hit)) { seen.add(hit); out.push(hit); }
                    }
                }
                return out;
            },
        };
        return el;
    }

    const body = makeElement('body');
    body.scrollTop = 0;
    const doc = {
        body,
        documentElement: { scrollTop: 0 },
        createElement(tag) { const e = makeElement(tag); e.ownerDocument = doc; return e; },
        getElementById(id) { return byId.get(id) || null; },
        querySelector: (s) => body.querySelector(s),
        querySelectorAll: (s) => body.querySelectorAll(s),
        addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
        removeEventListener(type, fn) { if (docListeners[type]) docListeners[type] = docListeners[type].filter((f) => f !== fn); },
        dispatchKeydown(key) {
            const ev = { type: 'keydown', key, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.propagationStopped = true; } };
            for (const fn of (docListeners.keydown || []).slice()) fn(ev);
            return ev;
        },
    };
    body.ownerDocument = doc;
    if (initialHtml) body.innerHTML = initialHtml;
    return { doc, body };
}

test('E2-AK1: fuzzyFilterCollections 3-tier ranking, umlaut/separator normalization, exclusion, lazy renderCollectionsPicker, keyboard/Escape/XSS & 5-key editor contract', async () => {
    resetCollectionsCache();
    const samples = [
        { id: '1', name: 'Überflieger-Dokus', updated_at: '2026-12-01T10:00:00Z', items: [] },
        { id: '2', name: 'James Bond-Reihe', updated_at: '2026-12-08T10:00:00Z', items: [{ nfo_path: '/nas/a.nfo', media_type: 'movie' }] },
        { id: '3', name: 'Der Herr der Ringe', updated_at: '2026-12-05T10:00:00Z', items: [] },
        { id: '4', name: 'Bondage Thriller', updated_at: '2026-12-09T10:00:00Z', items: [] },
        { id: '5', name: 'Abendprogramm', updated_at: '2026-12-07T10:00:00Z', items: [] },
        { id: '6', name: 'Börsen-Special', updated_at: '2026-12-04T10:00:00Z', items: [] },
    ];

    // Empty query sorts by updated_at desc and excludes case-insensitively
    const emptyRes = fuzzyFilterCollections(samples, '', ['bondage thriller']);
    assert.deepEqual(emptyRes.map((c) => c.id), ['2', '5', '3', '6', '1']);

    // Umlaut + separator normalization: ueber -> Überflieger-Dokus, boersen -> Börsen-Special, herr_der.ringe -> Der Herr der Ringe
    assert.equal(fuzzyFilterCollections(samples, 'ueber')[0].name, 'Überflieger-Dokus');
    assert.equal(fuzzyFilterCollections(samples, 'boersen special')[0].name, 'Börsen-Special');
    assert.equal(fuzzyFilterCollections(samples, 'herr_der.ringe')[0].name, 'Der Herr der Ringe');

    // 3-tier deterministic ranking: word-start prefix (Tier 0) before substring (Tier 1) before subsequence (Tier 2)
    const ranked = fuzzyFilterCollections([
        { id: 'seq', name: 'A-B-O-N-D-X', updated_at: '2026-12-10T00:00:00Z' },
        { id: 'sub', name: 'Altbond', updated_at: '2026-12-10T00:00:00Z' },
        { id: 'pre', name: 'James Bond', updated_at: '2026-12-01T00:00:00Z' },
    ], 'bond');
    assert.deepEqual(ranked.map((c) => c.id), ['pre', 'sub', 'seq']);

    // Subsequence matches jbond -> James Bond-Reihe, hdr -> Der Herr der Ringe
    assert.equal(fuzzyFilterCollections(samples, 'jbond')[0].name, 'James Bond-Reihe');
    assert.equal(fuzzyFilterCollections(samples, 'hdr')[0].name, 'Der Herr der Ringe');

    // Strict lazy loading + keyboard + Escape isolation + XSS safety
    const { doc, body } = createMockDom();
    const host = doc.createElement('div');
    body.appendChild(host);
    const fetchCalls = [];
    const xssName = '<img src=x onerror=alert(1)>';
    const changes = [];

    const picker = renderCollectionsPicker(host, {
        idPrefix: 'test-col',
        fetch: async (url) => {
            fetchCalls.push(url);
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    collections: [
                        { id: 'u1', name: 'James Bond-Reihe', updated_at: '2026-12-09T00:00:00Z', items: [] },
                        { id: 'u2', name: xssName, updated_at: '2026-12-08T00:00:00Z', items: [] },
                    ],
                }),
            };
        },
        onChange: (sel, meta) => changes.push({ sel, meta }),
    });

    // ZERO fetch on mount!
    assert.equal(fetchCalls.length, 0, 'mounting picker must never eagerly fetch /api/collections');
    assert.equal(picker.elements.label.getAttribute('for'), 'test-col-collections-input');
    assert.equal(picker.elements.input.getAttribute('role'), 'combobox');
    assert.equal(picker.elements.input.getAttribute('autocomplete'), 'off');
    assert.equal(picker.elements.input.getAttribute('aria-expanded'), 'false');
    assert.equal(picker.elements.input.getAttribute('aria-controls'), 'test-col-collections-listbox');

    // Escape while closed MUST NOT stopPropagation
    const closedEsc = { type: 'keydown', key: 'Escape', propagationStopped: false, stopPropagation() { this.propagationStopped = true; } };
    picker.elements.input.dispatchEvent(closedEsc);
    assert.equal(closedEsc.propagationStopped, false);

    // Focus triggers lazy fetch once
    picker.elements.input.focus();
    await flush();
    assert.deepEqual(fetchCalls, ['/api/collections']);
    assert.equal(picker.elements.input.getAttribute('aria-expanded'), 'true');

    // XSS check: zero <img> elements inside listbox!
    assert.equal(picker.elements.listbox.querySelectorAll('img').length, 0);
    assert.ok(picker.elements.listbox.textContent.includes(xssName));

    // Enter while IME isComposing MUST be ignored
    picker.elements.input.dispatchEvent({ type: 'keydown', key: 'Enter', isComposing: true });
    assert.equal(picker.getSelected().length, 0);

    // ArrowDown + Enter selects second option (xssName) safely as chip via textContent
    picker.elements.input.dispatchEvent({ type: 'keydown', key: 'ArrowDown' });
    picker.elements.input.dispatchEvent({ type: 'keydown', key: 'Enter', isComposing: false });
    assert.equal(picker.getSelected().length, 1);
    assert.equal(picker.getSelected()[0].name, xssName);
    assert.equal(picker.elements.chipsList.querySelectorAll('img').length, 0);
    const chipRemove = picker.elements.chipsList.querySelector('.mw-collection-chip-remove');
    assert.equal(chipRemove.getAttribute('aria-label'), `Aus Sammlung „${xssName}“ entfernen`);

    // Escape while open closes dropdown AND calls stopPropagation()
    picker.elements.input.focus();
    assert.equal(picker.isOpen(), true);
    const openEsc = { type: 'keydown', key: 'Escape', propagationStopped: false, stopPropagation() { this.propagationStopped = true; } };
    picker.elements.input.dispatchEvent(openEsc);
    assert.equal(picker.isOpen(), false);
    assert.equal(openEsc.propagationStopped, true);

    // Backspace on empty input removes last chip
    picker.elements.input.value = '';
    picker.elements.input.dispatchEvent({ type: 'keydown', key: 'Backspace' });
    assert.equal(picker.getSelected().length, 0);

    // 5-key contract of renderNfoEditor / getNfoEditorValues / buildMovieNfoOverrides unchanged
    const edHost = doc.createElement('div');
    body.appendChild(edHost);
    const ed = renderNfoEditor(edHost, { title: 'Dune', year: '2021', plot: 'Arrakis', fsk: '12', genres: ['Sci-Fi'] });
    assert.deepEqual(Object.keys(getNfoEditorValues(ed)).sort(), ['fsk', 'genres', 'plot', 'title', 'year']);
    assert.deepEqual(Object.keys(buildMovieNfoOverrides(ed).movie).sort(), ['fsk', 'genres', 'plot', 'title', 'year']);
    picker.destroy();
});

test('E2-AK2: native <dialog> #collections-new-dialog & #collections-manage-dialog (validation, create, fuzzy filter, rename sync & NFO-list delete without confirm)', async () => {
    resetCollectionsCache();
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    // Static HTML uses native <dialog> without redundant role="dialog" / aria-modal
    for (const id of ['collections-new-dialog', 'collections-manage-dialog']) {
        const start = indexHtml.indexOf(`<dialog id="${id}"`);
        assert.ok(start > 0, `missing <dialog id="${id}"> in index.html`);
        const openTag = indexHtml.slice(start, indexHtml.indexOf('>', start) + 1);
        assert.match(openTag, /aria-labelledby="/);
        assert.doesNotMatch(openTag, /role="dialog"|aria-modal/);
    }

    const { doc, body } = createMockDom();
    const pickerHost = doc.createElement('div');
    body.appendChild(pickerHost);

    const serverStore = [
        {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'James Bond-Reihe',
            description: '007 Klassiker',
            tmdb_collection_id: '645',
            updated_at: '2026-12-09T10:00:00Z',
            items: [
                { nfo_path: '/nas/Filme/Skyfall (2012)/Skyfall (2012).nfo', media_type: 'movie', title: 'Skyfall' },
                { nfo_path: '/nas/Dokus/Bond Doku/movie.nfo', media_type: 'doku', title: 'Bond Doku' },
            ],
        },
    ];
    let confirmCalled = false;
    const origConfirm = globalThis.confirm;
    globalThis.confirm = () => { confirmCalled = true; return true; };

    const mockFetch = async (url, opts = {}) => {
        const method = (opts.method || 'GET').toUpperCase();
        if (url === '/api/collections' && method === 'GET') {
            return { ok: true, status: 200, json: async () => ({ collections: serverStore.map((c) => ({ ...c })) }) };
        }
        if (url === '/api/collections' && method === 'POST') {
            const req = JSON.parse(opts.body);
            const created = {
                id: '22222222-2222-4222-8222-222222222222',
                name: req.name,
                description: req.description || '',
                tmdb_collection_id: req.tmdb_collection_id || null,
                updated_at: '2026-12-10T12:00:00Z',
                items: [],
            };
            serverStore.push(created);
            return { ok: true, status: 201, json: async () => ({ status: 'success', collection: created }) };
        }
        if (url.startsWith('/api/collections/') && method === 'PUT') {
            const id = decodeURIComponent(url.split('/').pop());
            const req = JSON.parse(opts.body);
            const target = serverStore.find((c) => c.id === id);
            target.name = req.name;
            target.description = req.description || '';
            return { ok: true, status: 200, json: async () => ({ status: 'success', collection: { ...target }, patched_nfo_count: target.items.length, unpatched_paths: [] }) };
        }
        if (url.startsWith('/api/collections/') && method === 'DELETE') {
            const id = decodeURIComponent(url.split('/').pop());
            const idx = serverStore.findIndex((c) => c.id === id);
            const [removed] = serverStore.splice(idx, 1);
            return { ok: true, status: 200, json: async () => ({ status: 'success', cleaned_nfo_count: removed.items.length, unpatched_paths: [] }) };
        }
        return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
    };

    try {
        const picker = renderCollectionsPicker(pickerHost, {
            idPrefix: 'dlg-test',
            fetch: mockFetch,
            initialCollections: [{ name: 'James Bond-Reihe', tmdb_collection_id: '645' }],
        });

        // 1. #collections-new-dialog: validation on blur/submit + error reset on input + POST selects chip
        const newDlg = openCollectionsNewDialog({
            document: doc,
            fetch: mockFetch,
            onCreated: (created) => picker.addCollection(created),
        });
        assert.equal(newDlg.showModalCalls, 1);
        assert.match(doc.getElementById('collections-new-description-hint').textContent, /lokal im Profil gespeichert.*Emby/);

        const nameInput = doc.getElementById('collections-new-name');
        const nameErr = doc.getElementById('collections-new-name-error');
        nameInput.value = '   ';
        nameInput.blur();
        assert.equal(nameErr.classList.contains('hidden'), false);
        nameInput.value = 'Terra X Klassiker';
        nameInput.dispatchEvent({ type: 'input' });
        assert.equal(nameErr.classList.contains('hidden'), true);
        doc.getElementById('collections-new-description').value = 'ZDF Dokureihe';
        doc.getElementById('collections-new-form').dispatchEvent({ type: 'submit' });
        await flush();

        assert.equal(newDlg.open, false);
        assert.deepEqual(picker.getSelected().map((c) => c.name), ['James Bond-Reihe', 'Terra X Klassiker']);

        // 2. #collections-manage-dialog: cards with 2:3 thumb, Lokal · NFO badge, type-mix, live fuzzy filter, rename sync, NFO-list delete
        const manageDlg = await openCollectionsManageDialog({ document: doc, fetch: mockFetch });
        assert.equal(manageDlg.showModalCalls, 1);
        const cards = doc.getElementById('collections-manage-list').querySelectorAll('.mw-collection-card');
        assert.equal(cards.length, 2);
        const bondCard = cards.find((c) => c.textContent.includes('James Bond-Reihe'));
        assert.ok(bondCard.querySelector('.mw-collection-card-thumb').textContent === 'JB');
        assert.match(bondCard.textContent, /Lokal · NFO/);
        assert.match(bondCard.textContent, /2 Medien · 1 Film, 1 Doku/);

        // Fuzzy filter in manage dialog
        const manageSearch = doc.getElementById('collections-manage-search');
        manageSearch.value = 'jbond';
        manageSearch.dispatchEvent({ type: 'input' });
        assert.equal(doc.getElementById('collections-manage-list').querySelectorAll('.mw-collection-card').length, 1);

        // In-dialog edit (rename -> live syncs mounted picker chip!)
        doc.getElementById('collections-manage-list').querySelector('.mw-collection-edit-btn').click();
        const editForm = doc.getElementById('collections-manage-list').querySelector('.mw-collection-edit-form');
        editForm.querySelector('.mw-collection-edit-name').value = '007 James Bond';
        editForm.dispatchEvent({ type: 'submit' });
        await flush();
        assert.deepEqual(picker.getSelected().map((c) => c.name), ['007 James Bond', 'Terra X Klassiker']);

        // In-dialog delete confirmation lists affected NFO files without window.confirm()
        manageSearch.value = '';
        manageSearch.dispatchEvent({ type: 'input' });
        const renamedCard = doc.getElementById('collections-manage-list').querySelectorAll('.mw-collection-card')
            .find((c) => c.textContent.includes('007 James Bond'));
        renamedCard.querySelector('.mw-collection-delete-btn').click();
        const delBox = doc.getElementById('collections-manage-list').querySelector('.mw-collection-delete-confirm');
        assert.ok(delBox);
        assert.match(delBox.textContent, /Betroffene NFO-Dateien \(2\)/);
        assert.match(delBox.textContent, /Skyfall \(2012\)\.nfo/);
        assert.match(delBox.textContent, /movie\.nfo/);
        delBox.querySelector('.mw-collection-delete-confirm-btn').click();
        await flush();

        assert.equal(confirmCalled, false, 'window.confirm() must never be called');
        assert.deepEqual(picker.getSelected().map((c) => c.name), ['Terra X Klassiker']);
        picker.destroy();
    } finally {
        globalThis.confirm = origConfirm;
    }
});

test('E2-AK3(a): Wizard 1:1 DOM parity, lazy load, TMDb 1-click banner (movie only), Filmreihen carry-over & conditional payload', async () => {
    resetCollectionsCache();
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const modalStart = indexHtml.indexOf('<div id="modal-film-wizard"');
    const { doc: staticDoc } = createMockDom(indexHtml.slice(modalStart));
    const { doc: dynDoc } = createMockDom();

    const fetchedUrls = [];
    const postBodies = [];
    const wizard = createFilmWizard({
        document: dynDoc,
        fetch: async (url, opts = {}) => {
            fetchedUrls.push(`${(opts.method || 'GET').toUpperCase()} ${url}`);
            if (url.startsWith('/api/metadata/fetch')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        providers: {
                            tmdb: {
                                provider: 'tmdb',
                                movie_id: '603',
                                status: 'ok',
                                fields: { title: 'Matrix', year: '1999', plot: 'Neo', fsk: '16', genres: ['Sci-Fi'] },
                                tmdb_collection: { id: '2344', name: 'Matrix Filmreihe' },
                            },
                        },
                        provider_order: ['tmdb'],
                    }),
                };
            }
            if (url === '/api/collections' && (opts.method || 'GET').toUpperCase() === 'POST') {
                const body = JSON.parse(opts.body);
                postBodies.push(body);
                return {
                    ok: true,
                    status: 201,
                    json: async () => ({
                        status: 'success',
                        collection: { id: '33333333-3333-4333-8333-333333333333', name: body.name, tmdb_collection_id: body.tmdb_collection_id, items: [] },
                    }),
                };
            }
            if (url === '/api/preview_process') {
                return { ok: true, status: 200, json: async () => ({ destination: '/nas/Filme/Matrix (1999)', renames: [], subs: [], junk: [] }) };
            }
            return { ok: true, status: 200, json: async () => ({ status: 'started' }) };
        },
    });

    // 1:1 DOM parity
    for (const [label, d] of [['index.html', staticDoc], ['buildWizardDom', dynDoc]]) {
        assert.ok(d.getElementById('mw-wizard-collections-container'), `${label}: missing #mw-wizard-collections-container`);
        assert.ok(d.getElementById('mw-wizard-tmdb-collection-banner'), `${label}: missing #mw-wizard-tmdb-collection-banner`);
        assert.equal(d.getElementById('mw-wizard-tmdb-collection-banner').classList.contains('hidden'), true);
        assert.ok(d.getElementById('mw-wizard-queue-collections-info'), `${label}: missing #mw-wizard-queue-collections-info`);
    }

    // Open single movie & fetch metadata -> ZERO eager GET /api/collections, NO auto-apply of TMDb collection!
    wizard.open({ mediaType: 'movie', projectName: 'Matrix.mkv', query: 'Matrix', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', provider: 'tmdb' }, true);
    assert.equal(fetchedUrls.some((u) => u.includes('/api/collections')), false, 'no eager /api/collections fetch');
    assert.deepEqual(wizard.getSelectedCollections(), [], 'TMDb collection must never be auto-applied');

    // Banner visible in movie mode, hidden in doku mode
    const banner = dynDoc.getElementById('mw-wizard-tmdb-collection-banner');
    assert.equal(banner.classList.contains('hidden'), false);
    assert.equal(dynDoc.getElementById('mw-wizard-tmdb-collection-text').textContent, 'TMDb schlägt vor: Sammlung „Matrix Filmreihe“');

    wizard.setMediaType('doku');
    assert.equal(banner.classList.contains('hidden'), true, 'TMDb collection banner must stay hidden in doku mode');
    wizard.setMediaType('movie');
    assert.equal(banner.classList.contains('hidden'), false);

    // Empty selection -> buildMovieBasePayload AND buildProcessPayload keep exact 5 keys
    assert.deepEqual(Object.keys(wizard.buildMovieBasePayload().nfo_overrides.movie).sort(), ['fsk', 'genres', 'plot', 'title', 'year']);
    assert.equal(wizard.buildProcessPayload().nfo_overrides.movie.collections, undefined);

    // Click "Übernehmen" -> POST /api/collections with if_exists:"return" + tmdb_collection_id
    dynDoc.getElementById('mw-wizard-tmdb-collection-apply-btn').click();
    await flush();
    assert.equal(postBodies.length, 1);
    assert.deepEqual(postBodies[0], { name: 'Matrix Filmreihe', tmdb_collection_id: '2344', if_exists: 'return' });
    assert.equal(banner.classList.contains('hidden'), true);
    assert.deepEqual(wizard.getSelectedCollections(), [{ name: 'Matrix Filmreihe', tmdb_collection_id: '2344' }]);

    // Step 4 summary + payload: basePayload stays 5 keys, processPayload appends collections + collections_explicit
    wizard.goToStep(4);
    await flush();
    assert.match(dynDoc.getElementById('mw-wizard-summary').textContent, /Sammlungen: Matrix Filmreihe/);
    assert.deepEqual(Object.keys(wizard.buildMovieBasePayload().nfo_overrides.movie).sort(), ['fsk', 'genres', 'plot', 'title', 'year']);
    const procPayload = wizard.buildProcessPayload();
    assert.deepEqual(procPayload.nfo_overrides.movie.collections, [{ name: 'Matrix Filmreihe', tmdb_collection_id: '2344' }]);
    assert.equal(procPayload.nfo_overrides.movie.collections_explicit, true);

    // Filmreihen queue carry-over: Film 1 -> Film 2 prefilled + info line -> manual clear at Film 2 pauses carry-over for Film 3
    wizard.open({
        queue: [
            { projectName: 'Matrix.1.mkv', query: 'Matrix 1' },
            { projectName: 'Matrix.2.mkv', query: 'Matrix 2' },
            { projectName: 'Matrix.3.mkv', query: 'Matrix 3' },
        ],
        autoSearch: false,
    });
    wizard.collectionsPicker.addCollection({ name: 'Matrix Filmreihe', tmdb_collection_id: '2344' });
    wizard.skipQueueMovie(); // advance to Film 2
    assert.deepEqual(wizard.getSelectedCollections().map((c) => c.name), ['Matrix Filmreihe']);
    const infoEl = dynDoc.getElementById('mw-wizard-queue-collections-info');
    assert.equal(infoEl.classList.contains('hidden'), false);
    assert.equal(infoEl.textContent, 'Sammlung übernommen: Matrix Filmreihe');

    // User manually clears at Film 2 -> pauses carry-over for Film 3
    wizard.collectionsPicker.removeCollection('Matrix Filmreihe');
    assert.equal(infoEl.classList.contains('hidden'), true);
    wizard.skipQueueMovie(); // advance to Film 3
    assert.deepEqual(wizard.getSelectedCollections(), []);
    assert.equal(infoEl.classList.contains('hidden'), true);
});

test('E2-AK1 regression: POST upsert via TMDb suggestion does not mark collection cache loaded; opening picker still fetches full GET /api/collections', async () => {
    resetCollectionsCache();
    const { doc } = createMockDom();
    const calls = [];
    const existingServerCollections = [
        { id: '11111111-1111-4111-8111-111111111111', name: 'James Bond-Reihe', items: [], updated_at: '2026-12-09T10:00:00Z' },
        { id: '22222222-2222-4222-8222-222222222222', name: 'Der Herr der Ringe', items: [], updated_at: '2026-12-08T10:00:00Z' },
    ];
    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url, opts = {}) => {
            const method = (opts.method || 'GET').toUpperCase();
            calls.push(`${method} ${url}`);
            if (url.startsWith('/api/metadata/fetch')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        providers: {
                            tmdb: {
                                provider: 'tmdb',
                                movie_id: '603',
                                status: 'ok',
                                fields: { title: 'Matrix', year: '1999', plot: 'Neo', fsk: '16', genres: ['Sci-Fi'] },
                                tmdb_collection: { id: '2344', name: 'Matrix Filmreihe' },
                            },
                        },
                        provider_order: ['tmdb'],
                    }),
                };
            }
            if (url === '/api/collections' && method === 'POST') {
                const body = JSON.parse(opts.body);
                const created = { id: '33333333-3333-4333-8333-333333333333', name: body.name, tmdb_collection_id: body.tmdb_collection_id, items: [], updated_at: '2026-12-10T10:00:00Z' };
                existingServerCollections.push(created);
                return { ok: true, status: 201, json: async () => ({ status: 'success', collection: created }) };
            }
            if (url === '/api/collections' && method === 'GET') {
                return { ok: true, status: 200, json: async () => ({ collections: existingServerCollections }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });

    wizard.open({ mediaType: 'movie', projectName: 'Matrix.mkv', query: 'Matrix', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', provider: 'tmdb' }, true);

    // Apply TMDb suggestion BEFORE any picker interaction (only POST happens, no GET yet)
    doc.getElementById('mw-wizard-tmdb-collection-apply-btn').click();
    await flush();
    assert.deepEqual(wizard.getSelectedCollections().map((c) => c.name), ['Matrix Filmreihe']);
    assert.equal(calls.includes('POST /api/collections'), true);
    assert.equal(calls.includes('GET /api/collections'), false);

    // Now open picker -> MUST still fetch GET /api/collections and show existing server collections
    wizard.collectionsPicker.elements.input.focus();
    await flush();
    assert.equal(calls.includes('GET /api/collections'), true, 'opening picker after single POST upsert must still fetch full list');
    const optionNames = wizard.collectionsPicker.elements.listbox
        .querySelectorAll('.mw-collections-option')
        .map((el) => el.getAttribute('data-collection-name'))
        .filter(Boolean);
    assert.deepEqual(optionNames, ['James Bond-Reihe', 'Der Herr der Ringe']);
});

test('E2-AK3(a) regression: delayed TMDb collection POST is ignored after close, reopen on another film, or queue switch', async () => {
    resetCollectionsCache();
    const { doc } = createMockDom();
    const deferredPosts = [];
    const wizard = createFilmWizard({
        document: doc,
        fetch: (url, opts = {}) => {
            const method = (opts.method || 'GET').toUpperCase();
            if (url.startsWith('/api/metadata/fetch')) {
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: async () => ({
                        providers: {
                            tmdb: {
                                provider: 'tmdb',
                                movie_id: '603',
                                status: 'ok',
                                fields: { title: 'Matrix', year: '1999', plot: 'Neo', fsk: '16', genres: ['Sci-Fi'] },
                                tmdb_collection: { id: '2344', name: 'Matrix Filmreihe' },
                            },
                        },
                        provider_order: ['tmdb'],
                    }),
                });
            }
            if (url === '/api/collections' && method === 'POST') {
                const body = JSON.parse(opts.body);
                return new Promise((resolve, reject) => {
                    deferredPosts.push({ body, resolve, reject });
                });
            }
            return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
        },
    });
    const applyBtn = doc.getElementById('mw-wizard-tmdb-collection-apply-btn');
    const makePostRes = (name, id) => ({
        ok: true,
        status: 201,
        json: async () => ({ status: 'success', collection: { id: '44444444-4444-4444-8444-444444444444', name, tmdb_collection_id: id, items: [] } }),
    });

    // 1. Close while POST is pending -> delayed resolve must not add chip
    wizard.open({ mediaType: 'movie', projectName: 'Matrix.mkv', query: 'Matrix', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', provider: 'tmdb' }, true);
    applyBtn.click();
    assert.equal(deferredPosts.length, 1);
    wizard.close({ force: true });
    deferredPosts[0].resolve(makePostRes('Matrix Filmreihe', '2344'));
    await flush();
    assert.deepEqual(wizard.getSelectedCollections(), []);
    assert.equal(wizard.buildProcessPayload().nfo_overrides.movie.collections, undefined);

    // 2. Close & reopen on Film B while POST for Film A is pending -> Film B stays clean & button re-enabled
    wizard.open({ mediaType: 'movie', projectName: 'Matrix.mkv', query: 'Matrix', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', provider: 'tmdb' }, true);
    applyBtn.click();
    assert.equal(deferredPosts.length, 2);
    wizard.close({ force: true });
    wizard.open({ mediaType: 'movie', projectName: 'Inception.mkv', query: 'Inception', autoSearch: false });
    assert.equal(applyBtn.disabled, false, 'apply button must not stay disabled for reopened film');
    deferredPosts[1].resolve(makePostRes('Matrix Filmreihe', '2344'));
    await flush();
    assert.deepEqual(wizard.getSelectedCollections(), [], 'stale POST must not contaminate reopened Film B');
    assert.equal(wizard.buildProcessPayload().nfo_overrides.movie.collections, undefined);

    // 3. Queue switch from Film 1 to Film 2 while POST is pending -> Film 2 & carry-over stay clean
    wizard.open({
        queue: [
            { projectName: 'Matrix.1.mkv', query: 'Matrix 1' },
            { projectName: 'OtherFilm.mkv', query: 'Other Film' },
        ],
        autoSearch: false,
    });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', provider: 'tmdb' }, true);
    applyBtn.click();
    assert.equal(deferredPosts.length, 3);
    wizard.skipQueueMovie(); // switch to Film 2 while POST is in flight
    deferredPosts[2].resolve(makePostRes('Matrix Filmreihe', '2344'));
    await flush();
    assert.deepEqual(wizard.getSelectedCollections(), [], 'stale queue POST must not add chip to Film 2');
    assert.equal(doc.getElementById('mw-wizard-queue-collections-info').classList.contains('hidden'), true);
    assert.equal(wizard.buildProcessPayload().nfo_overrides.movie.collections, undefined);

    // 4. Delayed rejection after switching to another film must not display error on the new film
    wizard.open({ mediaType: 'movie', projectName: 'Matrix.mkv', query: 'Matrix', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', provider: 'tmdb' }, true);
    applyBtn.click();
    assert.equal(deferredPosts.length, 4);
    wizard.close({ force: true });
    wizard.open({ mediaType: 'movie', projectName: 'CleanFilm.mkv', query: 'Clean', autoSearch: false });
    deferredPosts[3].reject(new Error('Network down'));
    await flush();
    assert.equal(doc.getElementById('mw-wizard-error-banner').classList.contains('hidden'), true, 'stale rejection must not show error on active film');
});

test('E2-AK3(b) & E2-AK3(c): app.js Serien-Ansicht (#context-series + /api/series/detect) & NFO-Agent (movie<->tvshow, episode/season hide, clear & untouched {})', async () => {
    resetCollectionsCache();
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const appSource = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');

    // Static placement checks
    const idxProfile = indexHtml.indexOf('id="series-local-profile-select"');
    const idxSeriesCol = indexHtml.indexOf('id="series-collections-container"');
    assert.ok(idxProfile > 0 && idxSeriesCol > idxProfile, '#series-collections-container must follow #series-local-profile-select');
    const idxDetails = indexHtml.indexOf('id="nfo-agent-details-container"');
    const idxAgentCol = indexHtml.indexOf('id="nfo-agent-collections-container"');
    assert.ok(idxDetails > 0 && idxAgentCol > idxDetails, '#nfo-agent-collections-container must reside inside #nfo-agent-details-container');

    // Load app.js in isolated vm context with real collections exports from nfo_editor.js
    const { doc, body } = createMockDom(`
        <div id="context-series">
            <select id="series-local-profile-select"></select>
            <div id="series-collections-container"></div>
            <input id="series-search-query" /><div id="series-search-results"></div>
            <input id="series-nas-folder-override" />
            <div id="series-nas-folder-match-status"></div>
            <div id="selected-show-panel" class="hidden">
                <h4 id="selected-show-title"></h4>
                <p id="selected-show-provider-info"></p>
                <p id="selected-show-seasons-info"></p>
            </div>
            <button id="btn-clear-profile-selection" class="hidden"></button>
            <input id="series-nfo-title" /><input id="series-nfo-year" /><textarea id="series-nfo-plot"></textarea>
            <input type="checkbox" id="series-option-convert" /><input type="checkbox" id="series-option-delete" />
            <input type="checkbox" id="series-option-copy-nas" /><input type="checkbox" id="series-option-copy-pcloud" />
            <select id="series-nas-destination"><option value="2">Serien</option></select>
            <select id="series-pcloud-destination"><option value="2">Serien</option></select>
            <input id="series-season-num" value="2" />
            <div id="matching-panel-container"></div>
        </div>
        <div id="modal-nfo-agent" class="hidden">
            <span id="nfo-agent-current-path"></span>
            <select id="nfo-agent-media-type"><option value="tvshow">tvshow</option><option value="movie">movie</option></select>
            <select id="nfo-agent-provider"><option value="manual">manual</option><option value="tvdb">tvdb</option><option value="tmdb_movie">tmdb_movie</option></select>
            <input id="nfo-agent-search-title" /><input id="nfo-agent-metadata-id" /><input id="nfo-agent-season" value="1" />
            <input type="checkbox" id="nfo-agent-overwrite-nfo" />
            <div id="nfo-agent-edit-mode-bar"><span id="nfo-agent-edit-mode-title"></span><button id="btn-nfo-agent-edit-whole-series"></button><button id="btn-nfo-agent-edit-back"></button></div>
            <div id="nfo-agent-season-container"></div>
            <section id="nfo-agent-details-container">
                <span id="nfo-agent-details-heading"></span>
                <div id="nfo-agent-main-nfo-section"><div id="nfo-agent-main-nfo-status"></div></div>
                <div id="nfo-agent-series-fields">
                    <input id="nfo-agent-show-title" /><input id="nfo-agent-show-year" /><textarea id="nfo-agent-show-plot"></textarea>
                    <input id="nfo-agent-show-genres" /><select id="nfo-agent-show-fsk"></select>
                </div>
                <div id="nfo-agent-movie-editor" class="hidden"></div>
                <div id="nfo-agent-collections-container"></div>
            </section>
            <section id="nfo-agent-episodes-section"><div id="nfo-agent-episodes-list"></div></section>
            <div id="nfo-agent-log-container"></div>
            <button id="btn-nfo-agent-submit"></button><button id="btn-nfo-agent-done"></button>
            <select id="nfo-agent-show-nfo-action"><option value="process">process</option></select>
        </div>
    `);
    doc.getElementById('series-nas-destination').value = '2';
    doc.getElementById('series-pcloud-destination').value = '2';
    doc.getElementById('series-season-num').value = '2';
    doc.getElementById('nfo-agent-media-type').value = 'tvshow';
    doc.getElementById('nfo-agent-provider').value = 'manual';
    doc.getElementById('nfo-agent-show-nfo-action').value = 'process';

    const fetchLog = [];
    const previewPayloads = [];
    const processPayloads = [];
    const findFolderByShowId = {};
    let deferredDetectHook = null;
    const mockFetch = async (url, opts = {}) => {
        fetchLog.push(url);
        if (url.startsWith('/api/series/find-folder-by-id')) {
            const u = new URL('http://localhost' + url);
            const sid = u.searchParams.get('show_id') || '';
            return {
                ok: true,
                status: 200,
                json: async () => ({ folder: findFolderByShowId[sid] || null }),
            };
        }
        if (url.startsWith('/api/series/detect')) {
            if (typeof deferredDetectHook === 'function') {
                const hooked = await deferredDetectHook(url);
                if (hooked) return hooked;
            }
            if (url.includes('Tatort')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        found: true,
                        show_id: '1001',
                        show_name: 'Tatort',
                        provider: 'tvdb',
                        title: 'Tatort',
                        metadata_collections: [],
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    found: true,
                    show_id: '999',
                    show_name: 'Terra X',
                    provider: 'tvdb',
                    title: 'Terra X',
                    metadata_collections: [{ name: 'ZDF Dokus', tmdb_collection_id: null }],
                }),
            };
        }
        if (url.startsWith('/api/scan-project')) {
            const isEmpty = url.includes('Empty');
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    type: 'movie',
                    suggested_search_name: isEmpty ? 'Empty' : 'Skyfall',
                    metadata_provider: isEmpty ? 'manual' : 'tmdb_movie',
                    metadata_id: isEmpty ? '' : '37724',
                    metadata_name: isEmpty ? 'Empty' : 'Skyfall',
                    metadata_year: '2012',
                    metadata_plot: 'Bond',
                    metadata_genres: ['Action'],
                    metadata_fsk: '12',
                    metadata_source: 'nfo',
                    metadata_collections: isEmpty ? [] : [{ name: 'James Bond-Reihe', tmdb_collection_id: '645' }],
                    main_nfo_status: { exists: true, fingerprint: { hash: 'sf' } },
                    file_nfo_statuses: {},
                }),
            };
        }
        if (url === '/api/process') {
            processPayloads.push(JSON.parse(opts.body));
            return { ok: true, status: 200, json: async () => ({ status: 'started', task_id: 't1' }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
    };

    const stripped = appSource.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
    const sandbox = {
        document: doc,
        window: { fetch: mockFetch, addEventListener() {}, scrollTo() {}, location: { search: '' }, localStorage: { getItem: () => null, setItem() {} } },
        fetch: mockFetch,
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        navigator: { clipboard: { writeText: async () => {} } },
        console: { log() {}, warn() {}, error() {} },
        setTimeout, clearTimeout, setInterval: () => 1, clearInterval() {},
        alert() {}, confirm: () => true, Event: class { constructor(t) { this.type = t; } },
        CSS: { escape: (v) => v },
        Headers: class { set() {} },
        AbortController, URLSearchParams,
        applyTheme: () => {}, cleanSeriesName: (n) => n || '', formatBytes: (b) => `${b} B`,
        guessSeasonAndEpisode: () => null, guessEpisodeNumber: () => 1, cleanFilenameForManualTitle: (f) => f,
        osBasename: (p) => String(p || ''), formatFskLabel: (f) => f,
        fetchStats: async () => ({}), fetchSmartInboxSuggestions: async () => [],
        loadConversionRecommendations: () => {}, triggerQualityHintUpdates: () => {},
        updateMwDataPanel: () => {}, prepareSeriesPayload: (_s, p) => ({ ...p }),
        setupMaskedInput: () => {}, setMaskedInputValue: () => {}, validateAllMaskedFields: () => true,
        initFilmWizard: () => ({}), openFilmWizard: () => ({}),
        renderNfoEditor, buildMovieNfoOverrides, buildWizardMovieOverrides: () => ({ movie: {} }),
        normalizeFsk: (v) => v, parseGenres: (v) => (Array.isArray(v) ? v : []),
        buildFskLookupUrl: () => '', syncFskLookupAnchor: () => '',
        renderPreviewData: () => {}, collectPreviewSelection: () => ({ explicit_renames: [], explicit_subs: [], explicit_junk: [] }),
        renderCollectionsPicker, openCollectionsManageDialog, normalizeCollectionsSelection, collectionsListsEqual,
    };
    sandbox.globalThis = sandbox;
    sandbox.window.document = doc;
    vm.runInNewContext(stripped, sandbox);

    // Patch preview modal capture and stub mapping row for executeSeriesWorkflow
    sandbox.openPreviewModal = (p) => previewPayloads.push(JSON.parse(JSON.stringify(p)));
    sandbox.activeProjectsProcessing = new Set();
    sandbox.currentProject = 'Terra X S02';

    // 1. detectExistingSeries pre-populates #series-collections-container from /api/series/detect
    await sandbox.detectExistingSeries('Terra X S02');
    await flush();
    assert.equal(fetchLog.some((u) => u.includes('/api/collections')), false, 'detectExistingSeries must stay lazy');
    assert.match(doc.getElementById('series-collections-container').textContent, /ZDF Dokus/);

    // Execute series workflow -> sends nfo_overrides.show.collections + collections_explicit: true
    const row = doc.createElement('div');
    row.className = 'matching-row';
    row.setAttribute('data-file', 'TerraX_S02E01.mkv');
    const sel = doc.createElement('select');
    sel.id = 'match-select-0';
    sel.value = '1';
    doc.getElementById('matching-panel-container').appendChild(row);
    doc.getElementById('matching-panel-container').appendChild(sel);
    await sandbox.executeSeriesWorkflow();
    assert.equal(previewPayloads.length, 1);
    assert.deepEqual(previewPayloads[0].nfo_overrides.show.collections, [{ name: 'ZDF Dokus' }]);
    assert.equal(previewPayloads[0].nfo_overrides.show.collections_explicit, true);

    // Clear pre-existing series collection -> sends explicit clear []
    sandbox.setSeriesCollectionsState([], { asBaseline: false });
    await sandbox.executeSeriesWorkflow();
    assert.deepEqual(previewPayloads[1].nfo_overrides.show.collections, []);
    assert.equal(previewPayloads[1].nfo_overrides.show.collections_explicit, true);

    // Untouched empty series -> omits collections key completely
    sandbox.setSeriesCollectionsState([], { asBaseline: true });
    await sandbox.executeSeriesWorkflow();
    assert.equal(previewPayloads[2].nfo_overrides.show.collections, undefined);

    // Regression E2-AK3(b): switching from Series A (with collection) to Series B (explicit metadata_collections: [])
    // in the same project must clear selection & baseline so Series A's collection is never sent for Series B!
    await sandbox.detectExistingSeries('Terra X S02');
    await flush();
    assert.match(doc.getElementById('series-collections-container').textContent, /ZDF Dokus/);
    await sandbox.detectExistingSeries('Tatort S01');
    await flush();
    assert.doesNotMatch(doc.getElementById('series-collections-container').textContent, /ZDF Dokus/, 'empty metadata_collections must clear previous series chips');
    doc.getElementById('matching-panel-container').appendChild(row);
    doc.getElementById('matching-panel-container').appendChild(sel);
    await sandbox.executeSeriesWorkflow();
    assert.equal(previewPayloads[3].nfo_overrides.show.collections, undefined, 'Series B with empty metadata_collections must not inherit Series A collection');

    // Series-group workflow via startSeriesGroupWorkflow also transmits collections + collections_explicit
    sandbox.startSeriesGroupWorkflow('Terra X', ['TerraX_S02E01.mkv']);
    await sandbox.selectShow({ id: '999', name: 'Terra X', provider: 'tvdb', loadedFromNfo: true });
    doc.getElementById('matching-panel-container').appendChild(row);
    doc.getElementById('matching-panel-container').appendChild(sel);
    sandbox.setSeriesCollectionsState([{ name: 'Arte & ZDF Dokus' }], { asBaseline: false });
    await sandbox.executeSeriesWorkflow();
    assert.deepEqual(previewPayloads[4].files, ['TerraX_S02E01.mkv']);
    assert.deepEqual(previewPayloads[4].nfo_overrides.show.collections, [{ name: 'Arte & ZDF Dokus' }]);
    assert.equal(previewPayloads[4].nfo_overrides.show.collections_explicit, true);

    // Regression (End-HEAD Review Finding #1a): switching from Series A (with collection) via search/profile dropdown
    // (showObj WITHOUT metadata_collections) to brand-new Series C must clear chips AND baseline (no leak, no destructive [])
    sandbox.currentProject = 'Terra X S02';
    await sandbox.detectExistingSeries('Terra X S02');
    await flush();
    assert.match(doc.getElementById('series-collections-container').textContent, /ZDF Dokus/);
    await sandbox.selectShow({ id: '2002', name: 'BrandNewShow', provider: 'tvdb' });
    await flush();
    assert.doesNotMatch(doc.getElementById('series-collections-container').textContent, /ZDF Dokus/, 'switching via search/profile without metadata_collections must clear previous chips');
    doc.getElementById('matching-panel-container').appendChild(row);
    doc.getElementById('matching-panel-container').appendChild(sel);
    await sandbox.executeSeriesWorkflow();
    assert.equal(previewPayloads[5].nfo_overrides.show.collections, undefined, 'Brand-new show after switching must omit collections (no leak and no destructive clear)');

    // Regression (End-HEAD Review Finding #1b): Season 2+ via startSeriesGroupWorkflow / profile / search when
    // /api/series/find-folder-by-id finds existing NAS folder preloads Season-1 collections and merges additions!
    findFolderByShowId['999'] = 'Terra X';
    sandbox.startSeriesGroupWorkflow('Terra X', ['TerraX_S02E01.mkv']);
    sandbox.setSeriesCollectionsState([{ name: 'Arte & ZDF Dokus' }], { asBaseline: false });
    await sandbox.selectShow({ id: '999', name: 'Terra X', provider: 'tvdb' });
    await flush();
    doc.getElementById('matching-panel-container').appendChild(row);
    doc.getElementById('matching-panel-container').appendChild(sel);
    await sandbox.executeSeriesWorkflow();
    assert.deepEqual(
        previewPayloads[6].nfo_overrides.show.collections,
        [{ name: 'ZDF Dokus' }, { name: 'Arte & ZDF Dokus' }],
        'Season 2+ via find-folder-by-id must preserve Season-1 collections and merge new selections',
    );
    assert.equal(previewPayloads[6].nfo_overrides.show.collections_explicit, true);
    delete findFolderByShowId['999'];

    // Regression (End-HEAD Review Finding #1c): stale detectExistingSeries response after manual selectShow must be ignored
    let resolveStaleDetect = null;
    deferredDetectHook = () => new Promise((resolve) => {
        resolveStaleDetect = () => resolve({
            ok: true,
            status: 200,
            json: async () => ({
                found: true,
                show_id: '999',
                show_name: 'Terra X',
                provider: 'tvdb',
                metadata_collections: [{ name: 'Stale Leaked Collection', tmdb_collection_id: null }],
            }),
        });
    });
    sandbox.currentProject = 'SlowProject';
    const stalePromise = sandbox.detectExistingSeries('SlowProject');
    await sandbox.selectShow({ id: '3003', name: 'ChosenShow', provider: 'tvdb' });
    deferredDetectHook = null;
    resolveStaleDetect();
    await stalePromise;
    await flush();
    assert.doesNotMatch(doc.getElementById('series-collections-container').textContent, /Stale Leaked Collection/, 'stale detectExistingSeries must not overwrite active show collections');

    // 2. NFO-Agent: open loads metadata_collections, preserves across movie <-> tvshow, hides in episode/season, handles clear & untouched {}
    sandbox.openNfoAgentModal('/nas/Filme/Skyfall (2012)', { mode: 'full' });
    await flush();
    await flush();
    const agentHost = doc.getElementById('nfo-agent-collections-container');
    assert.match(agentHost.textContent, /James Bond-Reihe/);

    // Switch movie -> tvshow -> movie preserves chips losslessly
    doc.getElementById('nfo-agent-media-type').value = 'tvshow';
    sandbox.triggerNfoAgentMediaTypeChange();
    assert.match(agentHost.textContent, /James Bond-Reihe/);
    assert.equal(agentHost.classList.contains('hidden'), false);

    // Hide in episode & season modes for tvshow
    sandbox.setNfoAgentEditMode('episode');
    assert.equal(agentHost.classList.contains('hidden'), true);
    sandbox.setNfoAgentEditMode('season');
    assert.equal(agentHost.classList.contains('hidden'), true);
    sandbox.setNfoAgentEditMode('series');
    assert.equal(agentHost.classList.contains('hidden'), false);

    // Switch back to movie -> chip still preserved; untouched existing NFO omits collections
    doc.getElementById('nfo-agent-media-type').value = 'movie';
    sandbox.triggerNfoAgentMediaTypeChange();
    assert.match(agentHost.textContent, /James Bond-Reihe/);
    sandbox.submitNfoAgentJob();
    assert.equal(processPayloads[0].nfo_overrides.movie.collections, undefined, 'untouched collections must not be re-sent');

    // Clear last chip -> sends explicit collections: [] + collections_explicit: true
    sandbox.setNfoAgentCollectionsState([], { asBaseline: false });
    sandbox.submitNfoAgentJob();
    assert.deepEqual(processPayloads[1].nfo_overrides.movie.collections, []);
    assert.equal(processPayloads[1].nfo_overrides.movie.collections_explicit, true);

    // Empty original + empty current -> keeps nfo_overrides.movie == {}
    sandbox.openNfoAgentModal('/nas/Filme/Empty', { mode: 'full' });
    await flush();
    await flush();
    sandbox.submitNfoAgentJob();
    const lastPayload = processPayloads[processPayloads.length - 1];
    assert.deepEqual(lastPayload.nfo_overrides.movie, {});
});

test('E2-AK4 & E2-AK5: ?v=145 sync, 12/3 import limits, 5-theme WCAG AA text (>=4.5:1) & :focus-visible (>=3:1) contrast, and ROADMAP #112-#115', () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');
    const wizJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/js/film_wizard.js'), 'utf8');
    const styleCss = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/style.css'), 'utf8');
    const roadmapMd = fs.readFileSync(path.join(REPO_ROOT, 'ROADMAP.md'), 'utf8');

    // Sync ?v>=145 + exact 12/3 relative imports + utilities.css?v=1 untouched
    const styleVer = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const appVer = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(styleVer && Number(styleVer[1]) >= 145);
    assert.ok(appVer && Number(appVer[1]) >= 145);
    assert.equal(styleVer[1], appVer[1]);
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    assert.ok(appImports.every((v) => v === appVer[1] && Number(v) >= 145));
    const wizImports = [...wizJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(wizImports.length, 3);
    assert.ok(wizImports.every((v) => v === appVer[1] && Number(v) >= 145));

    // CSS placement outside E4 hex-forbidden zone, no `in oklch`, explicit :focus-visible token
    const e4Start = styleCss.indexOf('.mw-wizard-search-item-main');
    const e4End = styleCss.indexOf('@media (max-width: 700px)', e4Start);
    const colStart = styleCss.indexOf('ROADMAP #112 E2:');
    assert.ok(colStart > e4End, 'ROADMAP #112 styles must be placed after the E4 hex-forbidden zone');
    const colCss = styleCss.slice(colStart);
    assert.doesNotMatch(colCss, /\bin\s+oklch\b/i);
    assert.match(colCss, /overscroll-behavior:\s*contain/);
    assert.match(colCss, /outline:\s*2px solid var\(--artwork-focus-ring,\s*var\(--primary\)\)/);

    // Mathematical 5-theme WCAG AA contrast check parsed directly from production gui/static/style.css
    // (zero hardcoded theme color tables; evaluates resolved CSS tokens, alpha compositing, hover/active/dialog buttons & :focus-visible)
    const strippedCss = styleCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const cssRules = [];
    const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
    let ruleMatch;
    while ((ruleMatch = ruleRe.exec(strippedCss)) !== null) {
        const selectors = ruleMatch[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
        const decls = {};
        for (const chunk of ruleMatch[2].split(';')) {
            const colonIdx = chunk.indexOf(':');
            if (colonIdx <= 0) continue;
            const prop = chunk.slice(0, colonIdx).trim().toLowerCase();
            const val = chunk.slice(colonIdx + 1).trim();
            if (prop && val) decls[prop] = val;
        }
        if (Object.keys(decls).length > 0) cssRules.push({ selectors, decls });
    }

    const collectThemeVars = (themeClass) => {
        const vars = {};
        for (const rule of cssRules) {
            if (rule.selectors.includes(':root')) {
                for (const [k, v] of Object.entries(rule.decls)) if (k.startsWith('--')) vars[k] = v;
            }
        }
        for (const rule of cssRules) {
            if (rule.selectors.includes(`body.${themeClass}`)) {
                for (const [k, v] of Object.entries(rule.decls)) if (k.startsWith('--')) vars[k] = v;
            }
        }
        return vars;
    };

    const getRuleProp = (selectorsOrOne, prop, themeClass) => {
        const candidates = Array.isArray(selectorsOrOne) ? selectorsOrOne : [selectorsOrOne];
        let found = null;
        for (const rawSel of candidates) {
            const normSel = rawSel.trim().replace(/\s+/g, ' ');
            const themedSel = `body.${themeClass} ${normSel}`;
            for (const rule of cssRules) {
                if (rule.selectors.includes(normSel) && rule.decls[prop] !== undefined) {
                    found = rule.decls[prop];
                }
                if (rule.selectors.includes(themedSel) && rule.decls[prop] !== undefined) {
                    found = rule.decls[prop];
                }
            }
        }
        assert.ok(found !== null, `style.css must declare "${prop}" for "${candidates.join(' | ')}" (${themeClass})`);
        return found;
    };

    const resolveCssVar = (raw, vars, depth = 0) => {
        if (!raw || depth > 12) return raw;
        let current = String(raw).trim();
        let safety = 0;
        while (current.includes('var(') && safety < 12) {
            safety += 1;
            const start = current.indexOf('var(');
            let parens = 0;
            let end = -1;
            for (let i = start + 3; i < current.length; i += 1) {
                if (current[i] === '(') parens += 1;
                else if (current[i] === ')') {
                    parens -= 1;
                    if (parens === 0) { end = i; break; }
                }
            }
            if (end === -1) break;
            const inner = current.slice(start + 4, end);
            const commaIdx = inner.indexOf(',');
            const varName = (commaIdx >= 0 ? inner.slice(0, commaIdx) : inner).trim();
            const fallback = commaIdx >= 0 ? inner.slice(commaIdx + 1).trim() : '';
            const replacement = vars[varName] !== undefined ? resolveCssVar(vars[varName], vars, depth + 1) : resolveCssVar(fallback, vars, depth + 1);
            current = current.slice(0, start) + replacement + current.slice(end + 1);
        }
        return current.trim();
    };

    const parseCssColor = (raw, vars) => {
        const val = resolveCssVar(raw, vars).replace(/!important$/i, '').trim();
        let m = val.match(/^#([0-9a-f]{6})$/i);
        if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1];
        m = val.match(/^#([0-9a-f]{3})$/i);
        if (m) return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16), 1];
        m = val.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
        if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] !== undefined ? Number(m[4]) : 1];
        if (val.toLowerCase() === 'transparent') return [0, 0, 0, 0];
        if (val.toLowerCase() === 'white') return [255, 255, 255, 1];
        if (val.toLowerCase() === 'black') return [0, 0, 0, 1];
        throw new Error(`Unable to parse CSS color "${raw}" -> "${val}"`);
    };

    const extractOutlineColor = (outlineDecl, vars) => {
        const resolved = resolveCssVar(outlineDecl, vars);
        const tokenMatch = resolved.match(/(#[0-9a-f]{3,6}|rgba?\([^)]+\)|white|black)\s*$/i);
        assert.ok(tokenMatch, `Could not parse color from outline "${outlineDecl}" -> "${resolved}"`);
        return parseCssColor(tokenMatch[1], vars);
    };

    const composite = (fg, bg) => {
        const alpha = fg[3];
        return [
            fg[0] * alpha + bg[0] * (1 - alpha),
            fg[1] * alpha + bg[1] * (1 - alpha),
            fg[2] * alpha + bg[2] * (1 - alpha),
            1,
        ];
    };

    const lum = ([r, g, b]) => [r, g, b]
        .map((c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; })
        .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (fg, bg) => {
        const l1 = lum(fg);
        const l2 = lum(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const themeClasses = ['theme-deep-space', 'theme-nordic-slate', 'theme-amber-warmth', 'theme-apple-black', 'theme-superfood-light'];
    const focusSelectors = [
        '.mw-collections-input:focus-visible',
        '.mw-collections-manage-btn:focus-visible',
        '.mw-collection-chip-remove:focus-visible',
        '.mw-wizard-tmdb-collection-apply-btn:focus-visible',
        'dialog.mw-collections-dialog button:focus-visible',
        'dialog.mw-collections-dialog input:focus-visible',
        'dialog.mw-collections-dialog textarea:focus-visible',
    ];

    for (const themeClass of themeClasses) {
        const vars = collectThemeVars(themeClass);
        const bgBase = parseCssColor('var(--bg-base)', vars);
        const dialogBg = composite(parseCssColor(getRuleProp('dialog.mw-collections-dialog', 'background', themeClass), vars), bgBase);
        const listboxBg = composite(parseCssColor(getRuleProp('.mw-collections-listbox', 'background', themeClass), vars), bgBase);
        const cardBg = composite(parseCssColor(getRuleProp('.mw-collection-card', 'background', themeClass), vars), dialogBg);
        const inputBg = composite(parseCssColor(getRuleProp('.mw-collections-input', 'background', themeClass), vars), dialogBg);
        const chipBg = composite(parseCssColor(getRuleProp('.mw-collection-chip', 'background', themeClass), vars), cardBg);
        const chipRemoveHoverBg = composite(parseCssColor(getRuleProp('.mw-collection-chip-remove:hover', 'background', themeClass), vars), chipBg);
        const manageHoverBg = composite(parseCssColor(getRuleProp('.mw-collections-manage-btn:hover', 'background', themeClass), vars), dialogBg);
        const optActiveBg = composite(parseCssColor(getRuleProp('.mw-collections-option.is-active', 'background', themeClass), vars), listboxBg);
        const badgeBg = composite(parseCssColor(getRuleProp('.mw-collection-status-badge', 'background', themeClass), vars), cardBg);
        const bannerBg = composite(parseCssColor(getRuleProp('.mw-wizard-tmdb-collection-banner', 'background', themeClass), vars), dialogBg);
        const bannerBtnBg = composite(parseCssColor(getRuleProp('.mw-wizard-tmdb-collection-apply-btn', 'background', themeClass), vars), bannerBg);
        const bannerBtnHoverBg = composite(parseCssColor(getRuleProp('.mw-wizard-tmdb-collection-apply-btn:hover:not(:disabled)', 'background', themeClass), vars), bannerBg);
        const statusBg = composite(parseCssColor(getRuleProp('.mw-collections-status', 'background', themeClass), vars), dialogBg);
        const thumbBg = composite(parseCssColor(getRuleProp('.mw-collection-card-thumb', 'background', themeClass), vars), cardBg);
        const inlinePanelBg = composite(parseCssColor(getRuleProp('.mw-collection-inline-panel', 'background', themeClass), vars), cardBg);
        const dlgPrimaryBg = composite(parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-primary', 'background', themeClass), vars), dialogBg);
        const dlgPrimaryHoverBg = composite(parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-primary:hover:not(:disabled)', 'background', themeClass), vars), dialogBg);
        const dlgSecondaryBg = composite(parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-secondary', 'background', themeClass), vars), dialogBg);
        const dlgSecondaryHoverBg = composite(parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-secondary:hover:not(:disabled)', 'background', themeClass), vars), dialogBg);
        const warnBtnBg = composite(parseCssColor(getRuleProp('.btn-warning', 'background', themeClass), vars), inlinePanelBg);
        const warnBtnHoverBg = composite(parseCssColor(getRuleProp('.btn-warning:hover:not(:disabled)', 'background', themeClass), vars), inlinePanelBg);

        const textPairs = [
            ['dialog title', parseCssColor(getRuleProp('.mw-collections-dialog-title', 'color', themeClass), vars), dialogBg],
            ['dialog hint', parseCssColor(getRuleProp('.mw-collections-hint', 'color', themeClass), vars), dialogBg],
            ['dialog empty state', parseCssColor(getRuleProp('.mw-collections-empty', 'color', themeClass), vars), dialogBg],
            ['input text', parseCssColor(getRuleProp('.mw-collections-input', 'color', themeClass), vars), inputBg],
            ['manage button default', parseCssColor(getRuleProp('.mw-collections-manage-btn', 'color', themeClass), vars), dialogBg],
            ['manage button hover', parseCssColor(getRuleProp('.mw-collections-manage-btn:hover', 'color', themeClass), vars), manageHoverBg],
            ['chip text', parseCssColor(getRuleProp('.mw-collection-chip', 'color', themeClass), vars), chipBg],
            ['chip remove default', parseCssColor(getRuleProp('.mw-collection-chip-remove', 'color', themeClass), vars), chipBg],
            ['chip remove hover', parseCssColor(getRuleProp('.mw-collection-chip-remove:hover', 'color', themeClass), vars), chipRemoveHoverBg],
            ['dropdown option default', parseCssColor(getRuleProp('.mw-collections-option', 'color', themeClass), vars), listboxBg],
            ['dropdown option meta default', parseCssColor(getRuleProp('.mw-collections-option-meta', 'color', themeClass), vars), listboxBg],
            ['dropdown option active/hover', parseCssColor(getRuleProp('.mw-collections-option.is-active', 'color', themeClass), vars), optActiveBg],
            ['dropdown option meta active/hover', parseCssColor(getRuleProp('.mw-collections-option.is-active .mw-collections-option-meta', 'color', themeClass), vars), optActiveBg],
            ['dropdown create option', parseCssColor(getRuleProp('.mw-collections-option-create', 'color', themeClass), vars), listboxBg],
            ['card name', parseCssColor(getRuleProp('.mw-collection-card-name', 'color', themeClass), vars), cardBg],
            ['card meta', parseCssColor(getRuleProp('.mw-collection-card-meta', 'color', themeClass), vars), cardBg],
            ['card description', parseCssColor(getRuleProp('.mw-collection-card-desc', 'color', themeClass), vars), cardBg],
            ['Lokal · NFO badge', parseCssColor(getRuleProp('.mw-collection-status-badge', 'color', themeClass), vars), badgeBg],
            ['2:3 initials thumb', parseCssColor(getRuleProp('.mw-collection-card-thumb', 'color', themeClass), vars), thumbBg],
            ['TMDb banner text', parseCssColor(getRuleProp('.mw-wizard-tmdb-collection-banner', 'color', themeClass), vars), bannerBg],
            ['TMDb apply btn default', parseCssColor(getRuleProp('.mw-wizard-tmdb-collection-apply-btn', 'color', themeClass), vars), bannerBtnBg],
            ['TMDb apply btn hover', parseCssColor(getRuleProp('.mw-wizard-tmdb-collection-apply-btn:hover:not(:disabled)', 'color', themeClass), vars), bannerBtnHoverBg],
            ['field error on dialog', parseCssColor(getRuleProp('.mw-collections-field-error', 'color', themeClass), vars), dialogBg],
            ['status error on status bar', parseCssColor(getRuleProp('.mw-collections-status.is-error', 'color', themeClass), vars), statusBg],
            ['delete prompt on inline panel', parseCssColor(getRuleProp('.mw-collection-delete-prompt', 'color', themeClass), vars), inlinePanelBg],
            ['delete NFO list on inline panel', parseCssColor(getRuleProp('.mw-collection-delete-nfo-list', 'color', themeClass), vars), inlinePanelBg],
            ['dialog .btn-primary default', parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-primary', 'color', themeClass), vars), dlgPrimaryBg],
            ['dialog .btn-primary hover', parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-primary:hover:not(:disabled)', 'color', themeClass), vars), dlgPrimaryHoverBg],
            ['dialog .btn-secondary default', parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-secondary', 'color', themeClass), vars), dlgSecondaryBg],
            ['dialog .btn-secondary hover', parseCssColor(getRuleProp('dialog.mw-collections-dialog .btn-secondary:hover:not(:disabled)', 'color', themeClass), vars), dlgSecondaryHoverBg],
            ['delete confirm .btn-warning default', parseCssColor(getRuleProp('.btn-warning', 'color', themeClass), vars), warnBtnBg],
            ['delete confirm .btn-warning hover', parseCssColor(getRuleProp(['.btn-warning', '.btn-warning:hover:not(:disabled)'], 'color', themeClass), vars), warnBtnHoverBg],
        ];
        for (const [label, fg, bg] of textPairs) {
            const ratio = contrast(fg, bg);
            assert.ok(ratio >= 4.5, `${themeClass} [${label}] contrast ${ratio.toFixed(2)}:1 must be >= 4.5:1`);
        }

        const focusSurfaces = [
            ['dialogBg', dialogBg],
            ['cardBg', cardBg],
            ['chipBg', chipBg],
            ['bannerBg', bannerBg],
            ['inputBg', inputBg],
        ];
        for (const sel of focusSelectors) {
            const ringColor = extractOutlineColor(getRuleProp(sel, 'outline', themeClass), vars);
            for (const [surfName, surfBg] of focusSurfaces) {
                const ratio = contrast(ringColor, surfBg);
                assert.ok(ratio >= 3.0, `${themeClass} [${sel} on ${surfName}] focus ring contrast ${ratio.toFixed(2)}:1 must be >= 3.0:1`);
            }
        }
    }

    // ROADMAP.md #112 done + exact headings for #113, #114, #115
    const idx112 = roadmapMd.indexOf('## 112.');
    const idx113 = roadmapMd.indexOf('## 113. Sammlungen (Stufe 2): Lokaler Emby-Connector, Sammlungs-Cover/-Hintergrund-Push & Ausstehend-Nachreichliste');
    const idx114 = roadmapMd.indexOf('## 114. Intelligenter Sammlungs-Vorschlag aus Projekt- und Dateinamen (Fuzzy-Auto-Match)');
    const idx115 = roadmapMd.indexOf('## 115. Sicherheits- & Persistenz-Härtung für bestehende Serien-Profile (`api_profiles`)');
    assert.ok(idx112 > 0 && idx113 > idx112 && idx114 > idx113 && idx115 > idx114, 'ROADMAP #112-#115 must exist in order with exact headings');
    const sec112 = roadmapMd.slice(idx112, idx113);
    assert.match(sec112, /- \[x\] \*\*Status:\*\* erledigt \(2026-12-10 — Stufe 1:/);
    const sec113 = roadmapMd.slice(idx113, idx114);
    assert.match(sec113, /sicherheits-frage/);
    assert.match(sec113, /design-frage/);
    assert.match(sec113, /data\/emby_pending\.json/);
    assert.match(sec113, /emby.*jellyfin.*plex/i);
    assert.match(sec113, /Plex NFO Agent/);
    assert.match(sec113, /X-Plex-Token/);
});
