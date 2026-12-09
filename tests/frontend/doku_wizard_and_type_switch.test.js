import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { createFilmWizard } from '../../gui/static/js/film_wizard.js';
import { formatProviderLabel } from '../../gui/static/js/nfo_editor.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const flushAsync = async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0)); };

function createDom() {
    const byId = new Map();
    const docListeners = new Map();
    const matchOne = (el, sel) => {
        let rem = String(sel || '').trim();
        const attrs = [];
        rem = rem.replace(/\[([^\]]+)\]/g, (_, x) => (attrs.push(x), ''));
        let id = '';
        rem = rem.replace(/#([a-zA-Z0-9_-]+)/g, (_, x) => (id = x, ''));
        const classes = [];
        rem = rem.replace(/\.([a-zA-Z0-9_-]+)/g, (_, x) => (classes.push(x), ''));
        if (rem.trim() && String(el.tagName || '').toLowerCase() !== rem.trim().toLowerCase()) return false;
        if (id && el.id !== id) return false;
        if (classes.some((c) => !el.classList.contains(c))) return false;
        return attrs.every((a) => {
            const eq = a.indexOf('=');
            if (eq === -1) return el.hasAttribute(a);
            return el.getAttribute(a.slice(0, eq).trim()) === a.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
        });
    };
    const splitSel = (sel) => {
        const out = []; let cur = '', inB = false, q = '';
        for (const ch of sel.trim()) {
            if (q) { cur += ch; if (ch === q) q = ''; }
            else if (ch === '"' || ch === "'") { q = ch; cur += ch; }
            else if (ch === '[') { inB = true; cur += ch; }
            else if (ch === ']') { inB = false; cur += ch; }
            else if (/\s/.test(ch) && !inB) { if (cur) { out.push(cur); cur = ''; } }
            else cur += ch;
        }
        if (cur) out.push(cur);
        return out;
    };
    const doc = {
        activeElement: null,
        createElement(tag) {
            const set = new Set();
            const el = {
                tagName: String(tag || 'div').toUpperCase(), ownerDocument: doc,
                _id: '', _cls: '', _txt: '', _html: '', value: '', checked: false, disabled: false,
                title: '', type: '', style: {}, dataset: {}, attrs: {}, children: [], parentNode: null, listeners: new Map(),
                classList: {
                    add: (...cs) => { cs.forEach((c) => c && set.add(c)); el._cls = [...set].join(' '); },
                    remove: (...cs) => { cs.forEach((c) => set.delete(c)); el._cls = [...set].join(' '); },
                    contains: (c) => set.has(c),
                    toggle: (c, f) => { const on = f === undefined ? !set.has(c) : Boolean(f); on ? set.add(c) : set.delete(c); el._cls = [...set].join(' '); return on; },
                },
                get id() { return el._id; },
                set id(v) { if (el._id && byId.get(el._id) === el) byId.delete(el._id); el._id = String(v || ''); if (el._id) byId.set(el._id, el); },
                get className() { return el._cls; },
                set className(v) { el._cls = String(v || ''); set.clear(); el._cls.split(/\s+/).filter(Boolean).forEach((c) => set.add(c)); },
                get textContent() { return (el.children.length && !el._txt) ? el.children.map((c) => c.textContent || '').join('') : el._txt; },
                set textContent(v) { el._txt = String(v ?? ''); el._html = el._txt; el.children = []; },
                get innerHTML() { return el._html; },
                set innerHTML(html) {
                    el._html = String(html ?? ''); el._txt = ''; el.children = [];
                    if (!el._html.trim()) return;
                    const stack = [el];
                    const re = /<(\/)?([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
                    let m;
                    while ((m = re.exec(el._html)) !== null) {
                        if (m[4] !== undefined) {
                            const t = m[4].trim();
                            if (t && stack.length) { const top = stack[stack.length - 1]; top._txt = top._txt ? `${top._txt} ${t}` : t; }
                            continue;
                        }
                        const tn = m[2].toLowerCase(), aStr = m[3] || '';
                        if (m[1]) { for (let i = stack.length - 1; i > 0; i -= 1) if (stack[i].tagName.toLowerCase() === tn) { stack.length = i; break; } continue; }
                        const node = doc.createElement(tn);
                        const aRe = /([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g;
                        let am;
                        while ((am = aRe.exec(aStr)) !== null) {
                            const k = am[1], v = (am[2] ?? am[3] ?? '').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
                            if (k === 'id') node.id = v; else if (k === 'class') node.className = v; else if (k === 'value') node.value = v;
                            else if (k === 'type') node.type = v; else if (k === 'title') node.title = v; else if (k === 'checked') node.checked = true; else if (k === 'disabled') node.disabled = true;
                            node.setAttribute(k, v);
                        }
                        stack[stack.length - 1].appendChild(node);
                        if (!/\/\s*$/.test(aStr) && !['input', 'br', 'hr', 'img', 'path', 'rect', 'circle', 'polyline'].includes(tn)) stack.push(node);
                    }
                },
                get options() { return el.children.filter((c) => c.tagName === 'OPTION'); },
                appendChild(ch) { ch.parentNode = el; el.children.push(ch); return ch; },
                setAttribute(k, v) { el.attrs[k] = String(v); if (k === 'id') el.id = v; if (k === 'class') el.className = v; if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v); },
                getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null),
                hasAttribute: (k) => k in el.attrs,
                removeAttribute: (k) => { delete el.attrs[k]; },
                addEventListener(ev, fn) { if (!el.listeners.has(ev)) el.listeners.set(ev, []); el.listeners.get(ev).push(fn); },
                dispatchEvent(evt) {
                    const e = typeof evt === 'string' ? { type: evt } : evt;
                    e.target = e.target || el; e.currentTarget = e.currentTarget || el;
                    e.preventDefault = e.preventDefault || (() => {});
                    e.stopPropagation = e.stopPropagation || (() => { e._stopped = true; });
                    (el.listeners.get(e.type) || []).forEach((fn) => fn(e));
                    if (!e._stopped && e.type === 'click') (docListeners.get('click') || []).forEach((fn) => fn(e));
                },
                click() { if (typeof el.onclick === 'function') el.onclick({ target: el, preventDefault() {}, stopPropagation() {} }); el.dispatchEvent({ type: 'click', target: el }); },
                focus() { doc.activeElement = el; },
                closest(sel) { for (let cur = el; cur; cur = cur.parentNode) if (matchOne(cur, sel)) return cur; return null; },
                querySelectorAll(sel) {
                    const parts = splitSel(sel), res = [];
                    const walk = (n, i) => { for (const c of n.children || []) { if (matchOne(c, parts[i])) { if (i === parts.length - 1) res.push(c); else walk(c, i + 1); } walk(c, i); } };
                    walk(el, 0); return res;
                },
                querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
            };
            return el;
        },
        getElementById: (id) => byId.get(id) || null,
        querySelectorAll: (s) => doc.body.querySelectorAll(s),
        querySelector: (s) => doc.body.querySelector(s),
        addEventListener: (ev, fn) => { if (!docListeners.has(ev)) docListeners.set(ev, []); docListeners.get(ev).push(fn); },
        dispatchEvent: (evt) => { const e = typeof evt === 'string' ? { type: evt } : evt; e.preventDefault = e.preventDefault || (() => {}); (docListeners.get(e.type) || []).forEach((fn) => fn(e)); },
    };
    doc.body = doc.createElement('body');
    doc.documentElement = doc.createElement('html');
    return doc;
}

function loadAppSandbox(doc, { fetchImpl, openFilmWizardImpl, deferTimers = false } = {}) {
    const appJsRaw = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');
    const stubs = `const applyTheme=()=>{},cleanSeriesName=n=>n||'',formatBytes=b=>b+' B',guessSeasonAndEpisode=()=>null,guessEpisodeNumber=()=>1,cleanFilenameForManualTitle=f=>f,osBasename=p=>String(p||''),formatFskLabel=f=>f,fetchStats=()=>Promise.resolve(),fetchSmartInboxSuggestions=()=>Promise.resolve([]),loadConversionRecommendations=()=>{},triggerQualityHintUpdates=()=>{},updateMwDataPanel=()=>{},prepareSeriesPayload=(s,p)=>({...p}),setupMaskedInput=()=>{},setMaskedInputValue=()=>{},validateAllMaskedFields=()=>true,renderNfoEditor=()=>({}),buildMovieNfoOverrides=()=>({}),buildWizardMovieOverrides=()=>({}),normalizeFsk=v=>v,parseGenres=v=>v,buildFskLookupUrl=()=>'',syncFskLookupAnchor=()=>'',renderPreviewData=()=>{},collectPreviewSelection=()=>({explicit_renames:[],explicit_subs:[],explicit_junk:[]}),initFilmWizard=()=>globalThis.__wizardInstance,openFilmWizard=o=>globalThis.__openFilmWizard(o);`;
    const exportsTail = `globalThis.__initViews=initViews;globalThis.__renderSmartInboxList=renderSmartInboxList;globalThis.__scanProject=async p=>{currentProject=p;return scanProject(p);};globalThis.__detectInboxGroups=detectInboxGroups;globalThis.__getSelectedMovie=()=>selectedMovie;globalThis.__resetSelectedMovie=()=>{selectedMovie=null;};globalThis.__getCurrentProjectIsDoku=()=>currentProjectIsDoku;globalThis.__setInboxMediaTypeOverride=setInboxMediaTypeOverride;const __origSelectShow=selectShow;selectShow=(...args)=>{globalThis.__selectShowCalls.push(args);return __origSelectShow(...args);};`;
    const origGetEl = doc.getElementById.bind(doc);
    doc.getElementById = (id) => origGetEl(id) || (() => { const el = doc.createElement('div'); el.id = id; doc.body.appendChild(el); return el; })();
    const store = new Map();
    const pendingTimers = [];
    const sandbox = {
        document: doc, fetch: fetchImpl || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
        window: { fetch: fetchImpl, scrollTo: () => {}, addEventListener: () => {}, goHome: () => { sandbox.__goHomeCalls += 1; } },
        Event: class { constructor(t) { this.type = t; } },
        localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        sessionStorage: { getItem: (k) => store.get(`s:${k}`) ?? null, setItem: (k, v) => store.set(`s:${k}`, String(v)), removeItem: (k) => store.delete(`s:${k}`) },
        setTimeout: (fn) => {
            if (typeof fn !== 'function') return 0;
            if (deferTimers) { pendingTimers.push(fn); return pendingTimers.length; }
            fn(); return 0;
        },
        clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
        alert: () => {}, confirm: () => true, console: { log: () => {}, warn: () => {}, error: () => {} },
        EventSource: class { close() {} }, AbortController, __goHomeCalls: 0, __selectShowCalls: [],
        __openFilmWizard: openFilmWizardImpl || (() => {}),
        __runNextTimer: () => { const fn = pendingTimers.shift(); if (fn) fn(); },
        __flushTimers: () => { while (pendingTimers.length) pendingTimers.shift()(); },
        __pendingTimerCount: () => pendingTimers.length,
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(stubs + appJsRaw.replace(/import\s+[\s\S]*?from\s+['"].*?['"];?/g, '') + exportsTail, sandbox);
    return sandbox;
}

test('E2-AK1: Doku wizard mode sets labels, queries type=doku, defaults to /Dokus/Einzelne Dokus, sends media_type="movie", and keeps #context-movie hidden bridge', async () => {
    const doc = createDom();
    const searchUrls = [];
    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url) => {
            if (url.startsWith('/api/search')) {
                searchUrls.push(url);
                return { ok: true, status: 200, json: async () => [{ id: 'mediathek_item:api:abc', name: 'Terra X – Tiefsee [ZDF]', provider: 'mediathek', channel: 'ZDF', year: '2025', duration_seconds: 2640 }] };
            }
            if (url.startsWith('/api/metadata/fetch')) {
                return { ok: true, status: 200, json: async () => ({ providers: { mediathek: { provider: 'mediathek', movie_id: 'mediathek_item:api:abc', status: 'ok', error: null, channel: 'ZDF', duration_seconds: 2640, fields: { title: 'Terra X – Tiefsee', year: '2025', plot: 'Doku-Plot', fsk: '', genres: ['Dokumentarfilm'] } } }, provider_order: ['mediathek'] }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });
    wizard.open({ mediaType: 'doku', projectName: 'Terra.X.Tiefsee.2025', query: 'Terra X Tiefsee', resolveDefaultDestinationId: (mt) => (mt === 'doku' ? '3' : '1') });
    await flushAsync();

    assert.equal(doc.getElementById('mw-wizard-title').textContent, 'Doku-Assistent');
    assert.equal(doc.getElementById('mw-wizard-stepper').children[0].querySelector('.mw-wizard-step-label').textContent, 'Doku suchen');
    assert.equal(doc.getElementById('mw-wizard-type-doku').getAttribute('aria-pressed'), 'true');
    assert.equal(doc.getElementById('mw-wizard-type-movie').getAttribute('aria-pressed'), 'false');
    assert.ok(searchUrls.some((u) => u.includes('/api/search?type=doku&q=Terra%20X%20Tiefsee')));

    await wizard.selectMovieInWizard({ id: 'mediathek_item:api:abc', name: 'Terra X – Tiefsee [ZDF]', provider: 'mediathek', duration_seconds: 2640, channel: 'ZDF' });
    const payload = wizard.buildMovieBasePayload();
    assert.equal(payload.media_type, 'movie');
    assert.equal(payload.nas_destination_id, '3');
    assert.equal(payload.pcloud_destination_id, '3');
    assert.equal(payload.provider, 'mediathek');

    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    for (const id of ['context-movie', 'movie-option-convert', 'movie-nas-destination', 'movie-pcloud-destination']) {
        assert.ok(indexHtml.includes(`id="${id}"`), `Hidden bridge missing #${id}`);
    }
});

test('E2-AK2: Compact Film/Doku/Serie dropdown badge, Escape/outside close, filter chips, detectInboxGroups, race-free scanProject & mixed Film+Doku queue', async () => {
    const doc = createDom();
    for (const id of ['smart-inbox-list', 'smart-inbox-filter-bar', 'smart-inbox-bulk-actions', 'card-smart-inbox', 'modal-film-wizard']) {
        const el = doc.createElement('div'); el.id = id;
        if (id === 'modal-film-wizard') el.classList.add('hidden');
        doc.body.appendChild(el);
    }
    const inboxList = doc.getElementById('smart-inbox-list');
    const filterBar = doc.getElementById('smart-inbox-filter-bar');
    const wizardOpens = [];
    const sandbox = loadAppSandbox(doc, {
        fetchImpl: async (url) => url.startsWith('/api/scan-project')
            ? { ok: true, status: 200, json: async () => ({ current_dir: '/inbox/Terra_X.mp4', files: ['Terra_X.mp4'], is_doku: false, metadata_provider: 'tmdb_movie', metadata_id: '555', metadata_name: 'Terra X' }) }
            : { ok: true, status: 200, json: async () => ({}) },
        openFilmWizardImpl: (opts) => wizardOpens.push(opts),
    });
    sandbox.__initViews();

    assert.equal('unlockedMovieProjects' in sandbox, false);
    assert.equal(fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8').includes('globalThis.unlockedMovieProjects'), false);

    const suggestions = [
        { project: 'Terra_X.mp4', suggested_query: 'Terra X', media_type: 'movie', is_dir: false, video_count: 1 },
        { project: 'Planet.Erde.Doku.mkv', suggested_query: 'Planet Erde', media_type: 'doku', is_dir: false, video_count: 1 },
        { project: 'Show.S01E01.mkv', suggested_query: 'Show', media_type: 'tv', is_dir: false, video_count: 1 },
        { project: 'Show.S01E02.mkv', suggested_query: 'Show', media_type: 'tv', is_dir: false, video_count: 1 },
        { project: 'Naruto.S01E01.mkv', suggested_query: 'Naruto', media_type: 'anime', is_dir: false, video_count: 1 },
    ];
    sandbox.__renderSmartInboxList(suggestions, new Set());

    assert.equal(inboxList.querySelector('[data-project="Naruto.S01E01.mkv"] .inbox-type-badge-btn'), null);
    const terraRow = inboxList.querySelector('[data-project="Terra_X.mp4"]');
    assert.equal(terraRow.querySelectorAll('a').length, 0);
    const badgeBtn = terraRow.querySelector('.inbox-type-badge-btn');
    assert.equal(badgeBtn.tagName, 'BUTTON');

    badgeBtn.click();
    assert.equal(badgeBtn.getAttribute('aria-expanded'), 'true');
    doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(badgeBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(doc.activeElement, badgeBtn);

    badgeBtn.click();
    doc.activeElement = doc.body;
    doc.body.click();
    assert.equal(badgeBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(doc.activeElement, badgeBtn);

    // Movie -> Doku override survives re-render and updates filter chips
    badgeBtn.click();
    terraRow.querySelector('.inbox-type-menu-option[data-type="doku"]').click();
    sandbox.__renderSmartInboxList(suggestions, new Set());
    const terraAfter = inboxList.querySelector('[data-project="Terra_X.mp4"]');
    assert.ok(terraAfter.querySelector('.inbox-type-badge-btn').classList.contains('is-doku'));
    assert.ok(terraAfter.querySelector('.inbox-type-badge-btn').classList.contains('is-overridden'));
    assert.ok(terraAfter.querySelector('.inbox-type-menu-option[data-type="auto"]'));
    assert.equal(filterBar.querySelector('[data-filter="doku"]').textContent, 'Dokus (2)');
    assert.equal(filterBar.querySelector('[data-filter="movie"]').textContent, 'Filme (0)');

    // Overriding one TV episode to doku removes it from detectInboxGroups
    assert.equal(Object.keys(sandbox.__detectInboxGroups(suggestions)).length, 1);
    const tvRow = inboxList.querySelector('[data-project="Show.S01E01.mkv"]');
    tvRow.querySelector('.inbox-type-badge-btn').click();
    tvRow.querySelector('.inbox-type-menu-option[data-type="doku"]').click();
    assert.equal(Object.keys(sandbox.__detectInboxGroups(suggestions)).length, 0);

    // Late scanProject never overwrites manual doku override and never calls selectMovie
    wizardOpens.length = 0;
    sandbox.__resetSelectedMovie();
    await sandbox.__scanProject('Terra_X.mp4');
    assert.equal(sandbox.__getCurrentProjectIsDoku(), true);
    assert.equal(sandbox.__getSelectedMovie(), null);
    assert.equal(wizardOpens.length, 1);
    assert.equal(wizardOpens[0].mediaType, 'doku');

    // Race check with real deferred timers: type override during both setTimeout windows prevents mode-series & selectShow
    const raceDoc = createDom();
    let modeSeriesClicks = 0;
    const modeSeriesBtn = raceDoc.createElement('div');
    modeSeriesBtn.id = 'mode-series';
    raceDoc.body.appendChild(modeSeriesBtn);
    const raceSandbox = loadAppSandbox(raceDoc, {
        deferTimers: true,
        fetchImpl: async (url) => url.startsWith('/api/scan-project')
            ? { ok: true, status: 200, json: async () => ({ current_dir: '/inbox/Show', files: ['Show.mkv'], is_doku: false, metadata_provider: 'tmdb', metadata_id: '777', metadata_name: 'Show' }) }
            : { ok: true, status: 200, json: async () => ({}) },
    });
    modeSeriesBtn.addEventListener('click', () => { modeSeriesClicks += 1; });

    // Window 1: override to doku before first setTimeout fires
    await raceSandbox.__scanProject('Show.S01E01.mkv');
    assert.equal(raceSandbox.__pendingTimerCount(), 1);
    raceSandbox.__setInboxMediaTypeOverride('Show.S01E01.mkv', 'doku');
    raceSandbox.__flushTimers();
    assert.equal(modeSeriesClicks, 0);
    assert.equal(raceSandbox.__selectShowCalls.length, 0);
    assert.equal(raceSandbox.__getCurrentProjectIsDoku(), true);

    // Window 2: override to doku after mode-series click but before second setTimeout (selectShow) fires
    await raceSandbox.__scanProject('Show.S01E02.mkv');
    assert.equal(raceSandbox.__pendingTimerCount(), 1);
    raceSandbox.__runNextTimer();
    assert.equal(modeSeriesClicks, 1);
    assert.equal(raceSandbox.__pendingTimerCount(), 1);
    raceSandbox.__setInboxMediaTypeOverride('Show.S01E02.mkv', 'doku');
    raceSandbox.__flushTimers();
    assert.equal(raceSandbox.__selectShowCalls.length, 0);
    assert.equal(raceSandbox.__getCurrentProjectIsDoku(), true);

    // Mixed Film + Doku Vorab-Queue switches mode & default destination per item
    terraAfter.querySelector('.inbox-type-badge-btn').click();
    terraAfter.querySelector('.inbox-type-menu-option[data-type="auto"]').click();
    for (const proj of ['Terra_X.mp4', 'Planet.Erde.Doku.mkv']) {
        const cb = inboxList.querySelector(`[data-project="${proj}"] .smart-inbox-movie-cb`);
        cb.checked = true; cb.dispatchEvent({ type: 'change' });
    }
    assert.equal(doc.getElementById('smart-inbox-bulk-count').textContent, '1 Film · 1 Doku ausgewählt');
    assert.equal(doc.getElementById('btn-bulk-queue-movies').textContent, 'Im Assistenten verarbeiten (2)');
    wizardOpens.length = 0;
    doc.getElementById('btn-bulk-queue-movies').click();
    assert.deepEqual(JSON.parse(JSON.stringify(wizardOpens[0].queue.map((q) => [q.projectName, q.mediaType]))), [['Terra_X.mp4', 'movie'], ['Planet.Erde.Doku.mkv', 'doku']]);

    const qDoc = createDom();
    const qWizard = createFilmWizard({ document: qDoc, fetch: async () => ({ ok: true, status: 200, json: async () => [] }) });
    qWizard.open({ autoSearch: false, queue: wizardOpens[0].queue, resolveDefaultDestinationId: (mt) => (mt === 'doku' ? '3' : '1') });
    assert.equal(qWizard.getMediaType(), 'movie');
    assert.equal(qDoc.getElementById('mw-wizard-nas-destination').value, '1');
    qWizard.skipQueueMovie();
    assert.equal(qWizard.getMediaType(), 'doku');
    assert.equal(qDoc.getElementById('mw-wizard-title').textContent, 'Doku-Assistent');
    assert.equal(qDoc.getElementById('mw-wizard-nas-destination').value, '3');
    assert.equal(qDoc.getElementById('mw-wizard-queue-label').textContent, 'Doku 2 von 2 · Planet.Erde.Doku.mkv');
    assert.equal(qDoc.getElementById('mw-wizard-queue-skip-btn').textContent, 'Doku überspringen & schließen');
});

test('E2-AK3: Lossless Film|Doku header toggle, Step-4 preview refresh & manual destination guard, Series escape button, and index.html <-> buildWizardDom parity', async () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const doc = createDom();
    const previewPayloads = [], typeChanges = [], seriesSwitches = [];
    let closedCalls = 0;
    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url, opts) => url === '/api/preview_process'
            ? (previewPayloads.push(JSON.parse(opts.body)), { ok: true, status: 200, json: async () => ({ destination: '/nas/dest', renames: [], subs: [], junk: [] }) })
            : { ok: true, status: 200, json: async () => ({}) },
    });

    for (const id of ['mw-wizard-type-switch', 'mw-wizard-type-movie', 'mw-wizard-type-doku', 'mw-wizard-search-hint', 'mw-wizard-search-resolve', 'mw-wizard-switch-series-btn', 'mw-wizard-duration-check']) {
        assert.ok(indexHtml.includes(`id="${id}"`), `index.html missing #${id}`);
        assert.ok(doc.getElementById(id), `buildWizardDom() missing #${id}`);
    }

    wizard.open({
        mediaType: 'movie', projectName: 'Tiefsee.2025', query: 'Tiefsee', autoSearch: false,
        resolveDefaultDestinationId: (mt) => (mt === 'doku' ? '3' : '1'),
        onMediaTypeChange: (p, t) => typeChanges.push([p, t]),
        onSwitchToSeries: (p, q) => seriesSwitches.push([p, q]),
        onClosed: () => { closedCalls += 1; },
    });
    await wizard.selectMovieInWizard({ id: 'manual', name: 'Tiefsee', title: 'Tiefsee', plot: 'Mein Plot', provider: 'manual' }, false);
    wizard.goToStep(4);
    await flushAsync();
    assert.equal(previewPayloads[0].nas_destination_id, '1');

    doc.getElementById('mw-wizard-type-doku').click();
    await flushAsync();
    assert.equal(wizard.nfoEditor.getValues().plot, 'Mein Plot');
    assert.equal(doc.getElementById('mw-wizard-nas-destination').value, '3');
    assert.equal(previewPayloads.length, 2);
    assert.equal(previewPayloads[1].nas_destination_id, '3');
    assert.deepEqual(typeChanges, [['Tiefsee.2025', 'doku']]);

    // Manual destination override is preserved across subsequent mode toggles
    const nasSel = doc.getElementById('mw-wizard-nas-destination');
    nasSel.value = '9'; nasSel.dispatchEvent({ type: 'change' });
    await flushAsync();
    doc.getElementById('mw-wizard-type-movie').click();
    await flushAsync();
    assert.equal(nasSel.value, '9');

    doc.getElementById('mw-wizard-switch-series-btn').click();
    assert.equal(doc.getElementById('modal-film-wizard').classList.contains('hidden'), true);
    assert.equal(closedCalls, 0);
    assert.deepEqual(seriesSwitches, [['Tiefsee.2025', 'Tiefsee']]);

    // Switching mediaType while a movie search is in-flight aborts/discards the stale response & preserves typed query
    const raceDoc = createDom();
    let resolveMovieSearch;
    let capturedSignal = null;
    const raceWizard = createFilmWizard({
        document: raceDoc,
        fetch: (url, opts) => {
            if (url.startsWith('/api/search?type=movie')) {
                capturedSignal = opts && opts.signal;
                return new Promise((resolve) => { resolveMovieSearch = resolve; });
            }
            return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        },
    });
    raceWizard.open({ mediaType: 'movie', projectName: 'Tiefsee.2025', query: 'Tiefsee', autoSearch: true });
    assert.equal(raceDoc.getElementById('mw-wizard-search-input').value, 'Tiefsee');
    raceDoc.getElementById('mw-wizard-type-doku').click();
    assert.equal(capturedSignal && capturedSignal.aborted, true);
    assert.equal(raceDoc.getElementById('mw-wizard-search-input').value, 'Tiefsee');
    resolveMovieSearch({ ok: true, status: 200, json: async () => [{ id: '123', name: 'Stale Movie Hit', provider: 'tmdb' }] });
    await flushAsync();
    assert.equal(raceDoc.getElementById('mw-wizard-search-results').querySelectorAll('.mw-wizard-search-item').length, 0);
    assert.equal(raceDoc.getElementById('mw-wizard-search-input').value, 'Tiefsee');
});

test('E2-AK4: Direct-link hint linked via aria-describedby, URL suppresses 380ms typeahead, paste & Enter search immediately, and 0-hit URL shows clear message', async () => {
    const doc = createDom();
    const searchUrls = [], timers = [];
    let nextItems = [];
    const wizard = createFilmWizard({
        document: doc, liveSearchDebounceMs: 380,
        setTimeout: (fn, ms) => (timers.push({ fn, ms }), timers.length), clearTimeout: () => {},
        fetch: async (url) => (searchUrls.push(url), { ok: true, status: 200, json: async () => nextItems }),
    });

    wizard.open({ mediaType: 'doku', query: 'Vorbelegt', autoSearch: false });
    const input = doc.getElementById('mw-wizard-search-input');
    assert.equal(doc.getElementById('mw-wizard-search-hint').textContent, 'Titel suchen oder Direkt-Link einfügen (Mediathek, TMDb, OFDb).');
    assert.equal(input.getAttribute('aria-describedby'), 'mw-wizard-search-hint mw-wizard-search-resolve');

    input.value = 'https://www.ard';
    input.dispatchEvent({ type: 'input' });
    assert.equal(timers.length, 0);
    assert.equal(searchUrls.length, 0);
    assert.equal(doc.getElementById('mw-wizard-search-resolve').textContent, 'Link wird beim Suchen aufgelöst.');

    const simulateBrowserPaste = (target, text) => {
        const evt = {
            type: 'paste',
            defaultPrevented: false,
            preventDefault() { this.defaultPrevented = true; },
            clipboardData: { getData: () => text },
        };
        target.dispatchEvent(evt);
        if (!evt.defaultPrevented) {
            target.value = `${target.value || ''}${text}`;
            target.dispatchEvent({ type: 'input' });
        }
        return evt;
    };

    const ardUrl = 'https://www.ardmediathek.de/video/terra-x/tiefsee/123';
    nextItems = [{ id: 'mediathek_item:url:xyz', name: 'Terra X (Mediathek Einzeldoku aus URL)', provider: 'mediathek', channel: 'ARD' }];
    const firstPaste = simulateBrowserPaste(input, ardUrl);
    assert.equal(firstPaste.defaultPrevented, true);
    assert.equal(input.value, ardUrl);
    await flushAsync();
    assert.equal(searchUrls.length, 1);
    assert.ok(searchUrls[0].includes(encodeURIComponent(ardUrl)));

    // Re-pasting the identical URL already in the input must still preventDefault so native append + input cannot abort the search
    const secondPaste = simulateBrowserPaste(input, ardUrl);
    assert.equal(secondPaste.defaultPrevented, true);
    assert.equal(input.value, ardUrl);
    await flushAsync();
    assert.equal(searchUrls.length, 2);
    assert.equal(doc.getElementById('mw-wizard-search-results').querySelectorAll('.mw-wizard-search-item').length, 1);

    nextItems = [];
    input.value = 'https://unsupported.example/watch/1';
    input.dispatchEvent({ type: 'keydown', key: 'Enter', isComposing: true });
    assert.equal(searchUrls.length, 2);
    input.dispatchEvent({ type: 'keydown', key: 'Enter', isComposing: false });
    await flushAsync();
    assert.equal(searchUrls.length, 3);
    assert.ok(doc.getElementById('mw-wizard-search-results').querySelector('.mw-wizard-search-empty').textContent.includes('Link konnte nicht zugeordnet werden'));
});

test('E2-AK5: Provider labels, XSS-safe Mediathek meta row, title cleanup, Mediathek precedence, lazy Step-2 scan (silent on throw) & runtime plausibility check', async () => {
    assert.equal(formatProviderLabel('mediathek'), 'Mediathek');
    assert.equal(formatProviderLabel('local_info'), 'Datei-Info');

    const doc = createDom();
    const scanCalls = [];
    let scanThrow = false;
    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url) => {
            if (url.startsWith('/api/scan-project')) {
                scanCalls.push(url);
                if (scanThrow) throw new Error('Unmocked scan');
                return { ok: true, status: 200, json: async () => ({ local_metadata: { title: 'Lokaler Titel', plot: 'Beschreibung aus Datei-Tag', year: '2024', channel: 'ARTE' }, file_duration_seconds: 2660 }) };
            }
            if (url.startsWith('/api/search')) {
                return { ok: true, status: 200, json: async () => [{ id: 'mediathek_item:api:1', name: 'Faszination Tiefsee (Mediathek Einzeldoku aus URL) [ZDF]', provider: 'mediathek', channel: '<img src=x onerror=alert(1)>', release_date: '2025-05-01', duration_seconds: 2640 }] };
            }
            if (url.startsWith('/api/metadata/fetch')) {
                return { ok: true, status: 200, json: async () => ({ providers: { mediathek: { provider: 'mediathek', movie_id: 'mediathek_item:api:1', status: 'ok', error: null, channel: 'ZDF', duration_seconds: 2640, fields: { title: '', year: '2025', plot: 'ZDF Plot', fsk: '', genres: ['Dokumentarfilm'] } }, tmdb: { provider: 'tmdb', movie_id: '99', status: 'ok', error: null, fields: { title: 'Faszination Tiefsee', year: '2025', plot: 'TMDb Plot', fsk: '0', genres: ['Dokumentarfilm'] } } }, provider_order: ['mediathek', 'tmdb'] }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });

    wizard.open({ mediaType: 'doku', projectName: 'Tiefsee.mp4', query: 'Faszination Tiefsee' });
    await flushAsync();
    assert.equal(scanCalls.length, 0, 'Step 1 must not trigger lazy /api/scan-project');

    const resultsEl = doc.getElementById('mw-wizard-search-results');
    assert.equal(resultsEl.querySelectorAll('img').length, 0);
    assert.equal(resultsEl.querySelector('.mw-wizard-search-item-meta').textContent, '<img src=x onerror=alert(1)> · 2025-05-01 · 44 min');

    await wizard.selectMovieInWizard(
        { id: 'mediathek_item:api:1', name: 'Faszination Tiefsee (Mediathek Einzeldoku aus URL) [ZDF]', provider: 'mediathek', duration_seconds: 2640, channel: 'ZDF' },
        true,
        [{ id: 'mediathek_item:api:1', name: 'Faszination Tiefsee (Mediathek Einzeldoku aus URL) [ZDF]', provider: 'mediathek' }, { id: '99', name: 'Faszination Tiefsee (2025)', provider: 'tmdb' }]
    );
    await flushAsync();
    assert.equal(scanCalls.length, 1);

    const payload = wizard.buildMovieBasePayload();
    assert.equal(payload.provider, 'mediathek');
    assert.equal(payload.movie_id, 'mediathek_item:api:1');
    assert.equal(payload.movie_name, 'Faszination Tiefsee (2025)');

    const badges = doc.getElementById('mw-wizard-nfo-editor-container').querySelectorAll('.mw-wizard-provider-badge');
    assert.ok(badges.some((b) => b.getAttribute('data-provider') === 'local_info' && b.textContent.includes('Datei-Info')));

    const durEl = doc.getElementById('mw-wizard-duration-check');
    assert.equal(durEl.classList.contains('is-ok'), true);
    assert.ok(durEl.textContent.includes('44 min') && durEl.textContent.includes('✓'));
    wizard.setProjectContext({ projectName: 'Tiefsee.mp4', fileDurationSeconds: 2220 });
    assert.equal(durEl.classList.contains('is-warn'), true);
    assert.ok(durEl.textContent.includes('~'));
    wizard.setProjectContext({ projectName: 'Tiefsee.mp4', fileDurationSeconds: 900 });
    assert.equal(durEl.classList.contains('is-mismatch'), true);
    assert.ok(durEl.textContent.includes('!'));

    // Manual mode prefills empty fields from local_info & falls back provider to "manual"
    wizard.open({ mediaType: 'doku', projectName: 'Offline.Doku.mp4', query: 'Mein Eigener Titel', autoSearch: false, localMetadata: { title: 'Tag-Titel', plot: 'Lokale Beschreibung', year: '2023' } });
    await wizard.selectMovieInWizard({ id: 'manual', name: 'Mein Eigener Titel', title: 'Mein Eigener Titel', provider: 'manual' }, false);
    assert.equal(wizard.nfoEditor.getValues().title, 'Mein Eigener Titel');
    assert.equal(wizard.nfoEditor.getValues().plot, 'Lokale Beschreibung');
    assert.equal(wizard.nfoEditor.getValues().year, '2023');
    assert.equal(wizard.buildMovieBasePayload().provider, 'manual');

    // Silent error handling when lazy Step-2 scan throws
    scanThrow = true;
    wizard.open({ mediaType: 'movie', projectName: 'ThrowScan.mp4', query: 'Throw', autoSearch: false });
    await wizard.selectMovieInWizard({ id: 'manual', name: 'Throw', title: 'Throw', provider: 'manual' }, false);
    await flushAsync();
    assert.equal(doc.getElementById('mw-wizard-error-banner').classList.contains('hidden'), true);
});

test('E2-AK6: CSS contrast >= 4.5:1 across themes, outside E4 hex-forbidden zone, sync cache-busting >= 142, and ROADMAP.md updates', () => {
    const styleCss = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/style.css'), 'utf8');
    assert.equal(styleCss.includes('in oklch'), false);

    const e4Start = styleCss.indexOf('.mw-wizard-search-item-main');
    const e4End = styleCss.indexOf('@media (max-width: 700px)', e4Start);
    assert.ok(e4Start > 0 && e4End > e4Start);
    assert.ok(styleCss.indexOf('.inbox-type-badge-btn') > e4End);
    assert.ok(styleCss.indexOf('.mw-wizard-type-switch') > e4End);
    assert.ok(styleCss.indexOf('.mw-wizard-duration-check') > e4End);

    const parseVars = (sel) => {
        const re = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([\\s\\S]*?)\\}`, 'g');
        const out = {};
        let m;
        while ((m = re.exec(styleCss)) !== null) {
            for (const line of m[1].split(';')) {
                const vm = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*(.+?)\s*$/i);
                if (vm) out[vm[1]] = vm[2];
            }
        }
        return out;
    };
    const e2Css = styleCss.slice(styleCss.indexOf('ROADMAP #93 Stufe 1 + #47'));
    const parseRuleProps = (sel) => {
        const out = {};
        const re = /([^{}]+)\{([^{}]+)\}/g;
        let m;
        while ((m = re.exec(e2Css)) !== null) {
            const sels = m[1].split(',').map((s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim());
            if (!sels.includes(sel)) continue;
            for (const decl of m[2].split(';')) {
                const dm = decl.match(/^\s*([a-z-]+)\s*:\s*(.+?)\s*$/i);
                if (dm) out[dm[1].toLowerCase()] = dm[2];
            }
        }
        return out;
    };
    const parseColor = (raw, vars) => {
        let s = String(raw || '').trim();
        let prev;
        do { prev = s; s = s.replace(/var\((--[a-z0-9-]+)(?:,\s*([^)]+))?\)/g, (_, k, fb) => vars[k] ?? fb ?? ''); } while (s !== prev);
        if (s.startsWith('#')) {
            const h = s.slice(1);
            const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
            return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16), 1];
        }
        const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        assert.ok(m, `Unparseable CSS color: ${raw} -> ${s}`);
        return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
    };
    const composite = (fg, bg) => [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3]), 1];
    const lum = ([r, g, b]) => [r, g, b].map((c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };
    const extractOutlineColor = (decl) => String(decl || '').replace(/^\s*[\d.]+px\s+solid\s+/i, '').trim();

    const rootVars = parseVars(':root');
    const themes = ['theme-deep-space', 'theme-nordic-slate', 'theme-amber-warmth', 'theme-apple-black', 'theme-superfood-light'];
    for (const theme of themes) {
        const vars = { ...rootVars, ...parseVars(`body.${theme}`) };
        const isLight = theme === 'theme-superfood-light';
        const propsFor = (sel) => ({ ...parseRuleProps(sel), ...(isLight ? parseRuleProps(`body.theme-superfood-light ${sel}`) : {}) });

        const bgBase = parseColor(vars['--bg-base'], vars);
        const bgSurface = composite(parseColor(vars['--bg-surface'], vars), bgBase);
        const bgCard = composite(parseColor(vars['--bg-card'], vars), bgBase);
        const bgInput = composite(parseColor(vars['--bg-input'], vars), bgCard);
        const bgHover = composite(parseColor(vars['--bg-hover'], vars), bgCard);
        const menuBg = composite(parseColor(propsFor('.inbox-type-menu').background, vars), bgCard);

        const textCases = [
            ['search-hint', propsFor('.mw-wizard-search-hint').color, bgCard],
            ['search-resolve', propsFor('.mw-wizard-search-resolve').color, bgCard],
            ['search-empty', propsFor('.mw-wizard-search-empty').color, bgInput],
            ['type-btn inactive', propsFor('.mw-wizard-type-btn').color, bgInput],
            ['type-btn active', propsFor('.mw-wizard-type-btn.active').color, composite(parseColor(propsFor('.mw-wizard-type-btn.active').background, vars), bgInput)],
            ['series-escape', propsFor('.mw-wizard-series-escape-btn').color, bgCard],
            ['series-escape hover', propsFor('.mw-wizard-series-escape-btn:hover').color, bgHover],
            ['duration default', propsFor('.mw-wizard-duration-check').color, bgInput],
            ['badge movie', propsFor('.inbox-type-badge-btn.is-movie').color, composite(parseColor(propsFor('.inbox-type-badge-btn.is-movie').background, vars), bgCard)],
            ['badge doku', propsFor('.inbox-type-badge-btn.is-doku').color, composite(parseColor(propsFor('.inbox-type-badge-btn.is-doku').background, vars), bgCard)],
            ['badge tv', propsFor('.inbox-type-badge-btn.is-tv').color, composite(parseColor(propsFor('.inbox-type-badge-btn.is-tv').background, vars), bgCard)],
            ['menu option', propsFor('.inbox-type-menu-option').color, menuBg],
            ['menu option active', propsFor('.inbox-type-menu-option.active').color || propsFor('.inbox-type-menu-option').color, composite(parseColor(propsFor('.inbox-type-menu-option.active').background, vars), menuBg)],
            ['menu reset', propsFor('.inbox-type-menu-reset').color, menuBg],
        ];
        if (isLight) {
            for (const cls of ['.is-ok', '.is-warn', '.is-mismatch']) {
                const p = propsFor(`.mw-wizard-duration-check${cls}`);
                textCases.push([`duration ${cls}`, p.color, composite(parseColor(p.background, vars), bgCard)]);
            }
        }
        for (const [label, fgRaw, bg] of textCases) {
            const fg = parseColor(fgRaw, vars);
            assert.ok(contrast(fg, bg) >= 4.5, `${theme} ${label} contrast ${contrast(fg, bg).toFixed(2)} < 4.5`);
        }

        const focusCases = [
            ['type-btn focus', extractOutlineColor(propsFor('.mw-wizard-type-btn:focus-visible').outline), bgInput],
            ['series-escape focus', extractOutlineColor(propsFor('.mw-wizard-series-escape-btn:focus-visible').outline), bgCard],
            ['badge focus', extractOutlineColor(propsFor('.inbox-type-badge-btn:focus-visible').outline), bgCard],
            ['menu-option focus', extractOutlineColor(propsFor('.inbox-type-menu-option:focus-visible').outline), menuBg],
        ];
        for (const [label, fgRaw, bg] of focusCases) {
            const fg = parseColor(fgRaw, vars);
            assert.ok(contrast(fg, bg) >= 3.0, `${theme} ${label} contrast ${contrast(fg, bg).toFixed(2)} < 3.0`);
        }
    }

    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');
    const wizJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/js/film_wizard.js'), 'utf8');
    const styleV = indexHtml.match(/href="style\.css\?v=(\d+)"/)?.[1];
    const appV = indexHtml.match(/src="app\.js\?v=(\d+)"/)?.[1];
    assert.ok(styleV && appV && styleV === appV && Number(appV) >= 142);
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    assert.ok(appImports.every((v) => v === appV));
    const wizImports = [...wizJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(wizImports.length, 3);
    assert.ok(wizImports.every((v) => v === appV));

    const roadmap = fs.readFileSync(path.join(REPO_ROOT, 'ROADMAP.md'), 'utf8');
    assert.match(roadmap, /\| 47 \|[^\n]*erledigt/);
    assert.match(roadmap, /## 47\.[\s\S]*?- \[x\] \*\*Status:\*\* erledigt/);
    assert.match(roadmap, /## 93\.[\s\S]*?Stufe 1 Doku-Assistent erledigt[\s\S]*?Stufe 2 Serien-Assistent/);
    assert.match(roadmap, /## 108\.[^\n]*Artwork-Fallback/);
    assert.match(roadmap, /## 109\.[^\n]*TheTVDB/);
});

test('E3-AK2: 1:1 DOM parity and live Google lookup links for search query and filename in Film & Doku wizard', async () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    assert.match(
        indexHtml,
        /<div class="mw-wizard-project-subtitle-row">\s*<div id="mw-wizard-project-subtitle" class="mw-wizard-project-subtitle hidden"><\/div>\s*<a id="mw-wizard-google-file-link" class="mw-fsk-lookup-link mw-wizard-google-file-link hidden" href="#" target="_blank" rel="noopener noreferrer">Auf Google suchen ↗<\/a>\s*<\/div>/
    );
    assert.match(
        indexHtml,
        /<div class="mw-wizard-search-input-wrap">\s*<input type="text" id="mw-wizard-search-input" class="mw-wizard-input"[^>]*aria-label="Filmtitel oder Suchbegriff"[^>]*autocorrect="off"[^>]*autocapitalize="none"[^>]*spellcheck="false"[^>]*>\s*<a id="mw-wizard-google-query-link" class="mw-wizard-input-google-link hidden" href="#" target="_blank" rel="noopener noreferrer"[^>]*>\s*<svg[^>]*stroke="currentColor"[^>]*lucide-globe[^>]*>/
    );
    for (const forbiddenBrandColor of ['#4285f4', '#ea4335', '#fbbc05', '#34a853']) {
        assert.equal(indexHtml.toLowerCase().includes(forbiddenBrandColor), false);
    }

    const doc = createDom();
    const wizard = createFilmWizard({
        document: doc,
        fetch: async () => ({ ok: true, status: 200, json: async () => [] }),
        liveSearchDebounceMs: 10,
    });

    const subtitleEl = doc.getElementById('mw-wizard-project-subtitle');
    const fileLink = doc.getElementById('mw-wizard-google-file-link');
    const queryLink = doc.getElementById('mw-wizard-google-query-link');
    const searchInput = doc.getElementById('mw-wizard-search-input');

    assert.equal(subtitleEl.parentNode.classList.contains('mw-wizard-project-subtitle-row'), true);
    assert.equal(fileLink.parentNode, subtitleEl.parentNode);
    assert.equal(subtitleEl.querySelector('#mw-wizard-google-file-link'), null);
    assert.equal(searchInput.parentNode.classList.contains('mw-wizard-search-input-wrap'), true);
    assert.equal(queryLink.parentNode, searchInput.parentNode);
    const svg = queryLink.querySelector('svg');
    assert.ok(svg);
    assert.equal(svg.getAttribute('stroke'), 'currentColor');
    assert.equal(svg.getAttribute('aria-hidden'), 'true');

    // Without project context or query -> both links stay hidden
    wizard.open({ projectName: '', query: '', autoSearch: false });
    assert.equal(fileLink.classList.contains('hidden'), true);
    assert.equal(fileLink.getAttribute('href'), '#');
    assert.equal(queryLink.classList.contains('hidden'), true);
    assert.equal(queryLink.getAttribute('href'), '#');

    // Open in doku mode with cleaned query and filename
    wizard.open({
        mediaType: 'doku',
        projectName: 'ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4',
        isDir: false,
        videoFilenames: ['ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4'],
        query: 'Geheimnis der Ozeane',
        autoSearch: false,
    });
    assert.equal(subtitleEl.textContent, 'Datei: ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4');
    assert.equal(fileLink.classList.contains('hidden'), false);
    assert.equal(fileLink.textContent, 'Auf Google suchen ↗');
    assert.equal(fileLink.getAttribute('href'), 'https://www.google.com/search?q=ARTE+Doku+Geheimnis+der+Ozeane+2024');
    assert.equal(fileLink.getAttribute('target'), '_blank');
    assert.equal(fileLink.getAttribute('rel'), 'noopener noreferrer');
    assert.match(fileLink.getAttribute('aria-label'), /ARTE Doku Geheimnis der Ozeane 2024/);

    assert.equal(queryLink.classList.contains('hidden'), false);
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Geheimnis+der+Ozeane');
    assert.equal(queryLink.getAttribute('target'), '_blank');
    assert.equal(queryLink.getAttribute('rel'), 'noopener noreferrer');

    // Live input & change updates query link; URL/empty input falls back to cleaned filename
    searchInput.value = 'Tiefsee Expedition';
    searchInput.dispatchEvent({ type: 'input' });
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Tiefsee+Expedition');

    searchInput.value = 'https://www.arte.tv/de/videos/123456-000-A/';
    searchInput.dispatchEvent({ type: 'input' });
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=ARTE+Doku+Geheimnis+der+Ozeane+2024');

    searchInput.value = '';
    searchInput.dispatchEvent({ type: 'change' });
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=ARTE+Doku+Geheimnis+der+Ozeane+2024');

    // Mode switch & setProjectContext keep links synced
    doc.getElementById('mw-wizard-type-movie').click();
    assert.equal(fileLink.classList.contains('hidden'), false);
    wizard.setProjectContext({
        projectName: 'ARTE_Doku_Geheimnis_der_Ozeane_2024.mp4',
        isDir: true,
        videoFilenames: ['Neuer_Film_2025.mkv'],
    });
    assert.equal(fileLink.getAttribute('href'), 'https://www.google.com/search?q=Neuer+Film+2025');
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Neuer+Film+2025');

    // Queue switching updates both links for the active queue item
    wizard.open({
        autoSearch: false,
        queue: [
            { projectName: 'Alpha_Film.mkv', isDir: false, videoFilenames: ['Alpha_Film.mkv'], query: 'Alpha Film', mediaType: 'movie' },
            { projectName: 'Beta_Doku.mp4', isDir: false, videoFilenames: ['Beta_Doku.mp4'], query: 'Beta', mediaType: 'doku' },
        ],
    });
    assert.equal(fileLink.getAttribute('href'), 'https://www.google.com/search?q=Alpha+Film');
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Alpha+Film');
    wizard.skipQueueMovie();
    assert.equal(fileLink.getAttribute('href'), 'https://www.google.com/search?q=Beta+Doku');
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Beta');

    // Programmatic .value assignment without dispatching input/change keeps query link synced
    wizard.open({
        mediaType: 'movie',
        projectName: 'Alpha_Film.mkv',
        isDir: false,
        videoFilenames: ['Alpha_Film.mkv'],
        query: 'Alpha',
        autoSearch: false,
    });
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Alpha');
    searchInput.value = 'Beta';
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Beta');
    assert.match(queryLink.getAttribute('aria-label'), /Beta/);
    searchInput.value = 'https://www.themoviedb.org/movie/123';
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Alpha+Film');
    searchInput.value = '';
    assert.equal(queryLink.getAttribute('href'), 'https://www.google.com/search?q=Alpha+Film');
});

test('E3-AK3: 5-theme WCAG AA contrasts for Google lookup controls, intact subtitle rule, and ?v=143 cache-busting', () => {
    const styleCss = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/style.css'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');
    const wizJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/js/film_wizard.js'), 'utf8');

    const e4Start = styleCss.indexOf('.mw-wizard-search-item-main');
    const e4End = styleCss.indexOf('@media (max-width: 700px)', e4Start);
    assert.ok(styleCss.indexOf('.mw-wizard-search-input-wrap') > e4End);
    assert.ok(styleCss.indexOf('.mw-wizard-input-google-link') > e4End);
    assert.ok(styleCss.indexOf('.mw-wizard-google-file-link') > e4End);

    // Intact .mw-wizard-project-subtitle rule (uses var(--text-muted), no hex)
    const subIdx = styleCss.indexOf('.mw-wizard-project-subtitle');
    const subBlock = styleCss.slice(subIdx, styleCss.indexOf('}', subIdx) + 1);
    assert.match(subBlock, /var\(--text-muted\)/);
    assert.doesNotMatch(subBlock, /#[0-9a-fA-F]{3,8}/);

    // Sync cache-busting (>= v143)
    const styleVer = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const appVer = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(styleVer && Number(styleVer[1]) >= 143, 'style.css cache-buster must be >= 143');
    assert.ok(appVer && appVer[1] === styleVer[1], 'app.js cache-buster must match style.css');
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    assert.ok(appImports.every((v) => v === appVer[1]));
    const wizImports = [...wizJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(wizImports.length, 3);
    assert.ok(wizImports.every((v) => v === appVer[1]));

    // 5-theme WCAG AA contrast check for new E3 controls
    const parseVars = (sel) => {
        const re = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([\\s\\S]*?)\\}`, 'g');
        const out = {};
        let m;
        while ((m = re.exec(styleCss)) !== null) {
            for (const line of m[1].split(';')) {
                const vm = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*(.+?)\s*$/i);
                if (vm) out[vm[1]] = vm[2];
            }
        }
        return out;
    };
    const cleanCss = styleCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const parseRuleProps = (sel) => {
        const out = {};
        const re = /([^{}]+)\{([^{}]+)\}/g;
        let m;
        while ((m = re.exec(cleanCss)) !== null) {
            const sels = m[1].split(',').map((s) => s.replace(/\s+/g, ' ').trim());
            if (!sels.includes(sel)) continue;
            for (const decl of m[2].split(';')) {
                const dm = decl.match(/^\s*([a-z-]+)\s*:\s*(.+?)\s*$/i);
                if (dm) out[dm[1].toLowerCase()] = dm[2];
            }
        }
        return out;
    };
    const parseColor = (raw, vars) => {
        let s = String(raw || '').trim();
        let prev;
        do { prev = s; s = s.replace(/var\((--[a-z0-9-]+)(?:,\s*([^)]+))?\)/g, (_, k, fb) => vars[k] ?? fb ?? ''); } while (s !== prev);
        if (s.startsWith('#')) {
            const h = s.slice(1);
            const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
            return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16), 1];
        }
        const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        assert.ok(m, `Unparseable CSS color: ${raw} -> ${s}`);
        return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
    };
    const composite = (fg, bg) => [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3]), 1];
    const lum = ([r, g, b]) => [r, g, b].map((c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); };

    const btnProps = parseRuleProps('.mw-wizard-input-google-link');
    assert.ok(parseInt(btnProps.width, 10) >= 28 && parseInt(btnProps.height, 10) >= 28);

    const rootVars = parseVars(':root');
    for (const theme of ['theme-deep-space', 'theme-nordic-slate', 'theme-amber-warmth', 'theme-apple-black', 'theme-superfood-light']) {
        const vars = { ...rootVars, ...parseVars(`body.${theme}`) };
        const propsFor = (sels) => Object.assign({}, ...sels.map((s) => parseRuleProps(s)));

        const bgBase = parseColor(vars['--bg-base'], vars);
        const bgCard = composite(parseColor(vars['--bg-card'], vars), bgBase);
        const bgInput = composite(parseColor(vars['--bg-input'], vars), bgCard);
        const bgHover = composite(parseColor(vars['--bg-hover'], vars), bgCard);

        const iconNormal = propsFor(['.mw-wizard-input-google-link', `body.${theme} .mw-wizard-input-google-link`]);
        const iconHover = { ...iconNormal, ...propsFor(['.mw-wizard-input-google-link:hover', `body.${theme} .mw-wizard-input-google-link:hover`]) };
        const iconFocus = propsFor(['.mw-wizard-input-google-link:focus-visible', `body.${theme} .mw-wizard-input-google-link:focus-visible`]);

        const fgIcon = parseColor(iconNormal.color, vars);
        assert.ok(contrast(fgIcon, bgInput) >= 4.5, `${theme} google icon contrast < 4.5`);
        const fgHover = parseColor(iconHover.color, vars);
        assert.ok(contrast(fgHover, bgHover) >= 4.5, `${theme} google icon hover contrast < 4.5`);
        const focusIcon = parseColor(iconFocus.outline.replace(/^\s*[\d.]+px\s+solid\s+/i, ''), vars);
        assert.ok(contrast(focusIcon, bgInput) >= 3.0, `${theme} google icon focus contrast < 3.0`);

        const fileNormal = propsFor([
            '.mw-fsk-lookup-link',
            '.mw-wizard-google-file-link',
            `body.${theme} .mw-fsk-lookup-link`,
            `body.${theme} .mw-wizard-google-file-link`,
        ]);
        const fileHover = {
            ...fileNormal,
            ...propsFor([
                '.mw-fsk-lookup-link:hover',
                '.mw-wizard-google-file-link:hover',
                `body.${theme} .mw-fsk-lookup-link:hover`,
                `body.${theme} .mw-wizard-google-file-link:hover`,
            ]),
        };
        const fileFocus = propsFor([
            '.mw-fsk-lookup-link:focus-visible',
            '.mw-wizard-google-file-link:focus-visible',
            `body.${theme} .mw-fsk-lookup-link:focus-visible`,
            `body.${theme} .mw-wizard-google-file-link:focus-visible`,
        ]);

        const fgFile = parseColor(fileNormal.color, vars);
        assert.ok(contrast(fgFile, bgCard) >= 4.5, `${theme} google file link contrast < 4.5`);
        const fileHoverBgRaw = fileHover['background-color'] || fileHover.background;
        const bgFileHover = fileHoverBgRaw ? composite(parseColor(fileHoverBgRaw, vars), bgCard) : bgCard;
        const fgFileHover = parseColor(fileHover.color, vars);
        assert.ok(contrast(fgFileHover, bgFileHover) >= 4.5, `${theme} google file link hover contrast < 4.5`);
        const focusFile = parseColor(fileFocus.outline.replace(/^\s*[\d.]+px\s+solid\s+/i, ''), vars);
        assert.ok(contrast(focusFile, bgCard) >= 3.0, `${theme} google file link focus contrast < 3.0`);
    }
});
