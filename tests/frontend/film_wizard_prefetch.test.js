import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexHtmlPath = path.resolve(__dirname, '../../gui/static/index.html');
const appJsPath = path.resolve(__dirname, '../../gui/static/app.js');
const filmWizardJsPath = path.resolve(__dirname, '../../gui/static/js/film_wizard.js');

function flushAsync(turns = 3) {
    let p = Promise.resolve();
    for (let i = 0; i < turns; i += 1) {
        p = p.then(() => new Promise((r) => setTimeout(r, 0)));
    }
    return p;
}

function createMockElement(tagName, id = '') {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    let htmlValue = '';

    const el = {
        tagName: String(tagName || 'DIV').toUpperCase(),
        id,
        type: '',
        value: '',
        checked: false,
        disabled: false,
        textContent: '',
        style: {},
        dataset: {},
        options: [],
        children: [],
        parentNode: null,
        get className() {
            return Array.from(classes).join(' ');
        },
        set className(val) {
            classes.clear();
            String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        },
        get innerHTML() {
            return htmlValue;
        },
        set innerHTML(val) {
            htmlValue = String(val ?? '');
            el.children = [];
            const inputRe = /<input\b([^>]*?)>/gi;
            let match;
            while ((match = inputRe.exec(htmlValue)) !== null) {
                const attrStr = match[1];
                const cb = createMockElement('INPUT');
                const attrRe = /([a-z0-9-]+)(?:="([^"]*)")?/gi;
                let aMatch;
                while ((aMatch = attrRe.exec(attrStr)) !== null) {
                    const k = aMatch[1].toLowerCase();
                    const v = aMatch[2] ?? '';
                    if (k === 'checked') cb.checked = true;
                    else if (k === 'class') cb.className = v;
                    else if (k === 'type') cb.type = v;
                    else cb.setAttribute(k, v);
                }
                el.appendChild(cb);
            }
        },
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
            if (k === 'class') el.className = String(v);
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
    const doc = {
        body: null,
        createElement(tag) {
            const el = createMockElement(tag);
            el.ownerDocument = doc;
            return el;
        },
        getElementById(id) {
            if (byId.has(id)) return byId.get(id);
            registerTree(doc.body);
            return byId.get(id) || null;
        },
        addEventListener(type, fn) {
            if (!docListeners.has(type)) docListeners.set(type, []);
            docListeners.get(type).push(fn);
        },
        dispatchEvent(evt) {
            const type = typeof evt === 'string' ? evt : (evt && evt.type);
            for (const fn of docListeners.get(type) || []) fn(evt);
        },
    };
    const body = createMockElement('BODY');
    body.ownerDocument = doc;
    doc.body = body;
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
    return doc;
}

function makePreviewResponse(dest = '/nas/Filme/Matrix (1999)') {
    return {
        destination: dest,
        renames: [{ old: 'film.mkv', new: 'Matrix (1999).mkv' }],
        subs: [{ old: 'film.srt', new: 'Matrix (1999).srt' }],
        junk: ['readme.txt'],
        similar_existing: { exact: [], similar: [{ folder: 'Matrix Reloaded (2003)', relative_path: 'Matrix Reloaded (2003)', overlap: 1 }] },
    };
}

// ============================================================================
// AK4: Step-3-Prefetch ohne artwork_overrides, Step-4-Sofortübernahme & voller /api/process-Payload
// ============================================================================
test('AK4: Step 3 prefetches without artwork_overrides, deduplicates, survives artwork pick, renders immediately in Step 4, and sends full artwork_overrides to /api/process', async () => {
    const doc = createMockDocument();
    const previewCalls = [];
    const estimateCalls = [];
    const processCalls = [];

    const fetchMock = async (url, opts = {}) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        if (url.includes('/api/preview_process')) {
            previewCalls.push(body);
            return { ok: true, status: 200, json: async () => makePreviewResponse() };
        }
        if (url.includes('/api/estimate-conversion')) {
            estimateCalls.push(body);
            return { ok: true, status: 200, json: async () => ({ estimated_size_bytes: 500_000_000 }) };
        }
        if (url.includes('/api/artwork/candidates')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    posters: [
                        { url: 'https://img.example/p1.jpg', thumb_url: 'https://img.example/p1_s.jpg' },
                        { url: 'https://img.example/p2.jpg', thumb_url: 'https://img.example/p2_s.jpg' },
                    ],
                    backdrops: [],
                    logos: [],
                }),
            };
        }
        if (url.includes('/api/process')) {
            processCalls.push(body);
            return { ok: true, status: 200, json: async () => ({ status: 'started', task_id: 'job-1' }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
    };

    const wizard = createFilmWizard({ document: doc, fetch: fetchMock, confirm: () => true });
    wizard.open({ projectName: 'MatrixProj', query: 'Matrix', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '603', name: 'Matrix (1999)', title: 'Matrix', year: '1999', provider: 'tmdb' }, false);

    // Schritt 3 startet stilles Vorladen ohne artwork_overrides und ohne estimate-conversion
    wizard.goToStep(3);
    await flushAsync();
    assert.equal(previewCalls.length, 1);
    assert.equal(estimateCalls.length, 0);
    assert.equal('artwork_overrides' in previewCalls[0], false);
    assert.equal(previewCalls[0].project_name, 'MatrixProj');
    assert.equal(previewCalls[0].movie_id, '603');

    // Erneutes Betreten von Schritt 3 mit identischem Key dedupliziert den Prefetch
    wizard.goToStep(2);
    wizard.goToStep(3);
    await flushAsync();
    assert.equal(previewCalls.length, 1);

    // Artwork-Auswahl in Schritt 3 verwirft den Prefetch nicht
    wizard.selectArtworkCandidate('poster', 'https://img.example/p2.jpg');

    // Schritt 4 übernimmt Prefetch sofort ohne 2. /api/preview_process-Aufruf
    wizard.goToStep(4);
    await flushAsync();
    assert.equal(previewCalls.length, 1);
    assert.equal(estimateCalls.length, 1);
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /Matrix \(1999\)/);
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, false);

    // Checkbox-State prüfen (junk-Checkbox abwählen und im Payload verifizieren)
    const junkCb = doc.getElementById('mw-wizard-list-junk').querySelector('.preview-cb-junk');
    assert.ok(junkCb);
    junkCb.checked = false;

    // /api/process sendet die vollen artwork_overrides aus Schritt 3
    await wizard.executeStep4Process();
    assert.equal(processCalls.length, 1);
    assert.ok(processCalls[0].artwork_overrides, '/api/process must receive artwork_overrides');
    assert.equal(processCalls[0].artwork_overrides.poster.url, 'https://img.example/p2.jpg');
    assert.deepEqual(processCalls[0].explicit_junk, []);
});

// ============================================================================
// AK5: In-Flight-Joining, Stale-Guard, {}-Stub-Fallback, stille Step-3-Fehler & Step-4-Optionswechsel
// ============================================================================
test('AK5: In-flight joining, stale guard (option change, navigation, close/reopen), empty-stub fallback, silent Step-3 error with instance guard, and Step-4 option reloads', async () => {
    const doc = createMockDocument();
    const deferredQueue = [];
    const previewCalls = [];
    const estimateCalls = [];

    const fetchMock = async (url, opts = {}) => {
        const body = opts && opts.body ? JSON.parse(opts.body) : null;
        if (url.includes('/api/preview_process')) {
            previewCalls.push(body);
            return new Promise((resolve, reject) => {
                deferredQueue.push({ resolve, reject, body });
            });
        }
        if (url.includes('/api/artwork/candidates')) {
            return { ok: true, status: 200, json: async () => ({ posters: [], backdrops: [], logos: [] }) };
        }
        if (url.includes('/api/estimate-conversion')) {
            estimateCalls.push(body);
            return { ok: true, status: 200, json: async () => ({ estimated_size_bytes: 123_000 }) };
        }
        return { ok: true, status: 200, json: async () => ({}) };
    };

    const wizard = createFilmWizard({ document: doc, fetch: fetchMock, confirm: () => true });
    wizard.open({ projectName: 'DuneProj', query: 'Dune', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '438631', name: 'Dune (2021)', title: 'Dune', year: '2021', provider: 'tmdb' }, false);

    // (a1) In-Flight-Joining: Step 3 -> sofort Step 4 teilt genau 1 Request
    wizard.goToStep(3);
    assert.equal(previewCalls.length, 1);
    wizard.goToStep(4);
    assert.equal(previewCalls.length, 1);
    assert.equal(doc.getElementById('mw-wizard-destination').textContent, 'Wird berechnet...');
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, true);

    deferredQueue.shift().resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/Filme/Dune (2021)') });
    await flushAsync();
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /Dune \(2021\)/);
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, false);

    // (d) Alle 4 Ziel-Optionswechsel in Step 4 laden frisch (force: true)
    const optionTriggers = [
        ['mw-wizard-option-copy-nas', (el) => { el.checked = false; }],
        ['mw-wizard-option-copy-pcloud', (el) => { el.checked = true; }],
        ['mw-wizard-nas-destination', (el) => { el.value = '2'; }],
        ['mw-wizard-pcloud-destination', (el) => { el.value = '2'; }],
    ];
    for (const [elId, mutate] of optionTriggers) {
        const beforeCount = previewCalls.length;
        const optEl = doc.getElementById(elId);
        mutate(optEl);
        optEl.dispatchEvent({ type: 'change', target: optEl });
        assert.equal(previewCalls.length, beforeCount + 1, `${elId} change must trigger fresh /api/preview_process`);
        deferredQueue.shift().resolve({ ok: true, status: 200, json: async () => makePreviewResponse(`/nas/Dest/${elId}`) });
        await flushAsync();
    }

    // (a2) Stale-Guard auf In-Flight-Joining: während Step 4 auf Prefetch wartet, Optionswechsel -> altes Ergebnis verworfen
    wizard.goToStep(3);
    const stalePrefetch = deferredQueue.shift();
    wizard.goToStep(4);
    const optNas = doc.getElementById('mw-wizard-option-copy-nas');
    optNas.checked = true;
    optNas.dispatchEvent({ type: 'change', target: optNas });
    const freshAfterToggle = deferredQueue.shift();

    stalePrefetch.resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/STALE') });
    await flushAsync();
    assert.doesNotMatch(doc.getElementById('mw-wizard-destination').innerHTML, /STALE/);

    freshAfterToggle.resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/FRESH') });
    await flushAsync();
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /FRESH/);

    // (a3) Stale-Guard bei Navigation weg von Step 4 während In-Flight-Joining
    wizard.goToStep(3);
    const navStalePrefetch = deferredQueue.shift();
    wizard.goToStep(4);
    assert.equal(doc.getElementById('mw-wizard-destination').textContent, 'Wird berechnet...');
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, true);
    const estimatesBeforeNav = estimateCalls.length;

    // Nutzer navigiert vor Antwort zurück zu Schritt 2 -> Ergebnis muss verworfen werden
    wizard.goToStep(2);
    navStalePrefetch.resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/STALE_NAV') });
    await flushAsync();
    assert.doesNotMatch(doc.getElementById('mw-wizard-destination').innerHTML, /STALE_NAV/);
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, true);
    assert.equal(estimateCalls.length, estimatesBeforeNav);

    // (c) Unvollständiger {}-Stub in Step 3 -> Step 4 lädt sauber live nach
    wizard.goToStep(3);
    const stubPrefetch = deferredQueue.shift();
    wizard.goToStep(4);
    const beforeFallback = previewCalls.length;
    stubPrefetch.resolve({ ok: true, status: 200, json: async () => ({}) });
    await flushAsync();
    assert.equal(previewCalls.length, beforeFallback + 1, '{}-stub must fall back to live fetch in Step 4');
    deferredQueue.shift().resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/LIVE_FALLBACK') });
    await flushAsync();
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /LIVE_FALLBACK/);

    // (b1) Fehler in Step 3 bleibt dort still; Instanz-Guard schützt neueren Prefetch
    wizard.goToStep(2);
    wizard.goToStep(3);
    const oldFailingPrefetch = deferredQueue.shift();
    // Neuer Key (Jahr ändern) -> neuer Prefetch in Step 3
    wizard.goToStep(2);
    wizard.nfoEditor.setValues({ title: 'Dune', year: '2022', plot: '', fsk: '', genres: [] });
    wizard.goToStep(3);
    const newerGoodPrefetch = deferredQueue.shift();

    // Alter Prefetch schlägt fehl -> darf keinen Banner in Step 3 zeigen und newerGoodPrefetch nicht löschen
    oldFailingPrefetch.resolve({ ok: false, status: 500, json: async () => ({ error: 'Alter Fehler' }) });
    await flushAsync();
    assert.equal(doc.getElementById('mw-wizard-error-banner').classList.contains('hidden'), true);

    newerGoodPrefetch.resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/Filme/Dune (2022)') });
    await flushAsync();
    const beforeStep4Good = previewCalls.length;
    wizard.goToStep(4);
    await flushAsync();
    assert.equal(previewCalls.length, beforeStep4Good, 'newerGoodPrefetch must survive older prefetch failure');
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /Dune \(2022\)/);

    // (b2) Fehler bei In-Flight-Joining in Step 4 zeigt Fehler-Banner + Retry (force: true)
    wizard.goToStep(2);
    wizard.nfoEditor.setValues({ title: 'Dune', year: '2023', plot: '', fsk: '', genres: [] });
    wizard.goToStep(3);
    const failingJoined = deferredQueue.shift();
    wizard.goToStep(4);
    failingJoined.resolve({ ok: false, status: 503, json: async () => ({ error: 'NAS beschäftigt' }) });
    await flushAsync();
    assert.equal(doc.getElementById('mw-wizard-error-banner').classList.contains('hidden'), false);
    assert.match(doc.getElementById('mw-wizard-error-text').textContent, /NAS beschäftigt/);
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, true);

    // Retry-Button löst force: true aus und erholt sich
    const beforeRetry = previewCalls.length;
    doc.getElementById('mw-wizard-error-retry').click();
    assert.equal(previewCalls.length, beforeRetry + 1);
    deferredQueue.shift().resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/Filme/Dune (2023)') });
    await flushAsync();
    assert.equal(doc.getElementById('mw-wizard-error-banner').classList.contains('hidden'), true);
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /Dune \(2023\)/);

    // (a4) Abbruch / Schließen & erneutes Öffnen (Session-Isolation) während wartendem Step-4-Joining
    wizard.goToStep(3);
    const oldSessionPrefetch = deferredQueue.shift();
    wizard.goToStep(4);
    assert.equal(doc.getElementById('mw-wizard-destination').textContent, 'Wird berechnet...');
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, true);

    wizard.close();
    wizard.open({ projectName: 'ArrivalProj', query: 'Arrival', autoSearch: false });
    await wizard.selectMovieInWizard({ id: '329865', name: 'Arrival (2016)', title: 'Arrival', year: '2016', provider: 'tmdb' }, false);
    wizard.goToStep(3);
    const newSessionPrefetch = deferredQueue.shift();
    wizard.goToStep(4);
    const estimatesBeforeOldSession = estimateCalls.length;

    // Verspätetes Ergebnis der alten Session darf die neue Session nicht überschreiben
    oldSessionPrefetch.resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/OLD_SESSION_STALE') });
    await flushAsync();
    assert.doesNotMatch(doc.getElementById('mw-wizard-destination').innerHTML, /OLD_SESSION_STALE/);
    assert.equal(doc.getElementById('mw-wizard-destination').textContent, 'Wird berechnet...');
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, true);
    assert.equal(estimateCalls.length, estimatesBeforeOldSession);

    // Antwort der aktuellen Session rendert sauber
    newSessionPrefetch.resolve({ ok: true, status: 200, json: async () => makePreviewResponse('/nas/Filme/Arrival (2016)') });
    await flushAsync();
    assert.match(doc.getElementById('mw-wizard-destination').innerHTML, /Arrival \(2016\)/);
    assert.equal(doc.getElementById('mw-wizard-btn-execute').disabled, false);
    assert.equal(estimateCalls.length, estimatesBeforeOldSession + 1);
});

// ============================================================================
// AK6: Zukunftssicheres Cache-Busting (>= 138) & Gleichlauf
// ============================================================================
test('AK6: Cache-busting version is >= 138 and synchronous across index.html, app.js (12 imports) and film_wizard.js (3 imports)', () => {
    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');
    const appJs = fs.readFileSync(appJsPath, 'utf8');
    const filmWizardJs = fs.readFileSync(filmWizardJsPath, 'utf8');

    const verMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(verMatch && Number(verMatch[1]) >= 138, 'index.html must reference app.js?v=<N> with N >= 138');
    const ver = verMatch[1];

    assert.match(indexHtml, new RegExp(`href="style\\.css\\?v=${ver}"`));
    assert.match(indexHtml, new RegExp(`src="app\\.js\\?v=${ver}"`));
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);

    const appImports = [...appJs.matchAll(/from\s+['"](\.\/js\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    for (const imp of appImports) {
        assert.ok(imp.endsWith(`?v=${ver}`), `app.js import ${imp} must end with ?v=${ver}`);
    }

    const wizardImports = [...filmWizardJs.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(wizardImports.length, 3);
    for (const imp of wizardImports) {
        assert.ok(imp.endsWith(`?v=${ver}`), `film_wizard.js import ${imp} must end with ?v=${ver}`);
    }
});
