import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createSeriesWizard, computeSeriesDirtyFields, guessSeasonFromFilesAndProject } from '../../gui/static/js/series_wizard.js';
import * as nfoUiMod from '../../gui/static/js/nfo_ui.js';
import { formatProviderLabel } from '../../gui/static/js/nfo_editor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const readRepo = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const dec = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const jsonRes = (data, status = 200) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => data });
const tick = (ms = 12) => new Promise((r) => setTimeout(r, ms));

function createMockDom() {
    const byId = new Map(), docLs = {};
    const reg = (n) => { if (!n) return; if (n.id) byId.set(n.id, n); (n.children || []).forEach(reg); };
    const match1 = (el, sel) => {
        if (!el || !sel) return false;
        let s = sel.trim();
        if (s.includes(':checked')) { if (!el.checked) return false; s = s.replace(':checked', '').trim(); if (!s) return true; }
        for (const p of s.split(/(?=[.#\[])/).filter(Boolean)) {
            if (p[0] === '#') { if (el.id !== p.slice(1)) return false; }
            else if (p[0] === '.') { if (!el.classList?.contains(p.slice(1))) return false; }
            else if (p[0] === '[') { if (!Object.prototype.hasOwnProperty.call(el.attributes || {}, p.slice(1, -1).split('=')[0].trim())) return false; }
            else if (el.tagName?.toLowerCase() !== p.toLowerCase()) return false;
        }
        return true;
    };
    const matchChain = (el, ch) => {
        const ps = ch.trim().split(/\s+/).filter(Boolean);
        if (!ps.length || !match1(el, ps[ps.length - 1])) return false;
        let cur = el.parentNode;
        for (let i = ps.length - 2; i >= 0; i--) { while (cur && !match1(cur, ps[i])) cur = cur.parentNode; if (!cur) return false; cur = cur.parentNode; }
        return true;
    };
    const qAll = (root, sel) => {
        const chs = sel.split(',').map((s) => s.trim()).filter(Boolean), out = [];
        const walk = (n) => { for (const c of (n.children || [])) { if (chs.some((ch) => matchChain(c, ch))) out.push(c); walk(c); } };
        walk(root);
        return out;
    };
    const parse = (root, html) => {
        root.children.length = 0; root._t = [];
        const st = [root], re = /<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi;
        let m;
        while ((m = re.exec(html || '')) !== null) {
            if (m[4] !== undefined) { st[st.length - 1]._t.push(dec(m[4])); continue; }
            const tag = m[2].toLowerCase(), a = m[3] || '';
            if (m[1] === '/') { for (let i = st.length - 1; i > 0; i--) if (st[i].tagName.toLowerCase() === tag) { st.length = i; break; } continue; }
            const el = makeEl(tag);
            for (const am of a.matchAll(/([a-z0-9\-:]+)(?:=(?:"([^"]*)"|'([^']*)'))?/gi)) {
                const k = am[1].toLowerCase(), v = dec(am[2] ?? am[3] ?? '');
                if (k === 'class') el.className = v; else if (k === 'id') el.id = v; else if (k === 'value') el.value = v;
                else if (k === 'checked') el.checked = true; else if (k === 'disabled') el.disabled = true;
                else if (k === 'selected') { el.selected = true; el.setAttribute('selected', 'selected'); } else el.setAttribute(k, v);
            }
            st[st.length - 1].appendChild(el);
            if (tag === 'option' && el.selected && st[st.length - 1].tagName === 'SELECT') st[st.length - 1].value = el.value;
            if (!VOID.has(tag) && !/\/\s*$/.test(a)) st.push(el);
        }
        for (const s of qAll(root, 'select')) { const os = qAll(s, 'option'); if (os.length && !os.some((o) => o.selected) && !s.value) s.value = os[0].value; }
        reg(root);
    };
    function makeEl(tag = 'div') {
        const cls = new Set(), ls = {};
        let val = '';
        const el = {
            tagName: tag.toUpperCase(), id: '', children: [], parentNode: null, ownerDocument: doc, attributes: {}, dataset: {}, style: {}, checked: false, disabled: false, selected: false, _t: [], _ls: ls,
            get className() { return Array.from(cls).join(' '); },
            set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
            classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))) },
            get value() { return val; }, set value(v) { val = String(v ?? ''); },
            get textContent() { return [...this._t, ...this.children.map((c) => c.textContent)].join(''); },
            set textContent(v) { this.children.length = 0; this._t = [String(v ?? '')]; },
            get innerHTML() { return this._h ?? this.textContent; }, set innerHTML(h) { this._h = String(h ?? ''); parse(this, this._h); },
            setAttribute(k, v) { this.attributes[k] = String(v ?? ''); if (k === 'id') { this.id = String(v ?? ''); byId.set(this.id, this); } if (k === 'class') this.className = String(v ?? ''); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v ?? ''); },
            getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
            removeAttribute(k) { delete this.attributes[k]; },
            appendChild(ch) { ch.parentNode = this; this.children.push(ch); reg(ch); return ch; },
            addEventListener(e, fn) { (ls[e] = ls[e] || []).push(fn); },
            removeEventListener(e, fn) { if (ls[e]) ls[e] = ls[e].filter((f) => f !== fn); },
            dispatchEvent(ev) {
                const e = typeof ev === 'string' ? { type: ev } : ev;
                e.target = e.target || this; e.preventDefault = e.preventDefault || (() => {}); e.stopPropagation = e.stopPropagation || (() => { e._s = true; });
                for (let c = this; c && !e._s; c = c.parentNode) { e.currentTarget = c; (c._ls[e.type] || []).forEach((fn) => fn(e)); }
            },
            click() { this.dispatchEvent({ type: 'click', target: this }); },
            focus() { doc.activeElement = this; },
            closest(s) { for (let c = this; c; c = c.parentNode) if (match1(c, s)) return c; return null; },
            querySelector: (s) => qAll(el, s)[0] || null,
            querySelectorAll: (s) => qAll(el, s),
        };
        return el;
    }
    const doc = {
        activeElement: null, createElement: (t) => makeEl(t), getElementById: (id) => byId.get(id) || null,
        addEventListener: (e, fn) => { (docLs[e] = docLs[e] || []).push(fn); },
        removeEventListener: (e, fn) => { if (docLs[e]) docLs[e] = docLs[e].filter((f) => f !== fn); },
        dispatchKeydown: (key, extra = {}) => { const e = { type: 'keydown', key, preventDefault() { this.defaultPrevented = true; }, ...extra }; (docLs.keydown || []).forEach((fn) => fn(e)); return e; },
    };
    const overlay = makeEl('div'); overlay.id = 'modal-series-wizard'; overlay.className = 'mw-modal-overlay mw-wizard-overlay hidden'; byId.set(overlay.id, overlay);
    const dupModal = makeEl('div'); dupModal.id = 'duplicate-compare-modal'; dupModal.className = 'modal-overlay hidden'; byId.set(dupModal.id, dupModal);
    return { doc, overlay, dupModal };
}

test('E2-AK1: exports, 12/3/26/<=7105 invariants, ?v=157 sync, modal layering, CSS rules, 4 entry points & stale abort', async () => {
    assert.strictEqual(typeof nfoUiMod.createSeriesWizard, 'function');
    assert.strictEqual(typeof nfoUiMod.initSeriesWizard, 'function');
    assert.strictEqual(typeof nfoUiMod.openSeriesWizard, 'function');
    assert.deepStrictEqual(['tvdb', 'tmdb_tv', 'tvmaze', 'fernsehserien'].map(formatProviderLabel), ['TVDB', 'TMDb', 'TVmaze', 'fernsehserien.de']);

    const html = readRepo('gui/static/index.html'), appJs = readRepo('gui/static/app.js'), filmJs = readRepo('gui/static/js/film_wizard.js');
    const nfoJs = readRepo('gui/static/js/nfo_editor.js'), swJs = readRepo('gui/static/js/series_wizard.js'), css = readRepo('gui/static/style.css');
    assert.match(html, /<div id="modal-series-wizard" class="mw-modal-overlay mw-wizard-overlay hidden" role="dialog" aria-modal="true" aria-labelledby="mw-sw-title"><\/div>/);
    assert.ok(html.includes('id="context-series"') && html.includes('id="context-movie"') && html.includes('id="preview-modal-overlay"'));
    const styleV = html.match(/style\.css\?v=(\d+)/)?.[1];
    const appV = html.match(/app\.js\?v=(\d+)/)?.[1];
    assert.ok(Number(appV) >= 157 && styleV === appV, `Expected style.css/app.js ?v>=157 in sync, got ${styleV}/${appV}`);

    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    const filmImports = [...filmJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.deepStrictEqual([appImports.length, appImports.every((v) => v === appV), filmImports.length, filmImports.every((v) => v === appV)], [12, true, 3, true]);
    assert.ok(nfoJs.replace(/\n$/, '').split('\n').length <= 1075);

    assert.match(css, /#duplicate-compare-modal\s*\{\s*z-index:\s*1000005\s*;\s*\}/);
    assert.strictEqual(/color-mix\s*\(|\bin\s+oklch\b|color:\s*var\(--accent\)/i.test(css.slice(css.indexOf('ROADMAP #93 Stufe 2 (E2)'))), false);
    assert.strictEqual(/\bwindow\.(alert|confirm)\b|\/api\/yt\/fetch/.test(swJs), false);
    assert.match(appJs, /typeof openSeriesWizard === "function" && document\.getElementById\("modal-series-wizard"\)/);
    assert.match(appJs, /isAnime:\s*mediaType === 'anime'/);

    const { doc } = createMockDom();
    let resolveSlow, aborted = false;
    const wiz = createSeriesWizard({
        document: doc,
        fetch: (url, opts) => {
            if (String(url).includes('/api/search') && String(url).includes('Alt')) {
                opts?.signal?.addEventListener('abort', () => { aborted = true; });
                return new Promise((r) => { resolveSlow = () => r({ ok: true, status: 200, json: async () => [{ id: '1', name: 'Veraltet', provider: 'tvdb' }] }); });
            }
            return String(url).includes('/api/search') ? jsonRes([{ id: '2', name: 'Aktuell', provider: 'tvdb' }]) : String(url).includes('/api/profiles') ? jsonRes({ profiles: [] }) : jsonRes({ found: false });
        },
    });
    const p1 = wiz.open({ projectName: 'Alt', files: ['a.mkv'], query: 'Alt' });
    await tick(5);
    await wiz.open({ projectName: 'Neu', files: ['b.mkv'], query: 'Neu' });
    resolveSlow?.(); await p1;
    assert.strictEqual(aborted, true);
    assert.ok(doc.getElementById('mw-sw-search-results').textContent.includes('Aktuell'));
    assert.strictEqual(doc.getElementById('mw-sw-search-results').textContent.includes('Veraltet'), false);
    wiz.destroy();
});

test('E2-AK2: Serie|Doku-Serie toggle, matched_destination_id auto-subtype, TVDB<->TMDb pairing, dirty_fields & inline dirty guard', async () => {
    const { doc, overlay } = createMockDom();
    const calls = [], changes = [];
    let switched = null;
    const wiz = createSeriesWizard({
        document: doc,
        fetch: (url, opts) => {
            const u = String(url);
            calls.push({ url: u, body: opts?.body ? JSON.parse(opts.body) : null });
            if (u.includes('/api/series/detect')) return jsonRes({ found: false, matched_destination_id: '4', existing_nfo: { title: 'Terra X', year: '2020', plot: 'Alt', fsk: '6', genres: ['Doku'] } });
            if (u.includes('/api/profiles')) return jsonRes({ profiles: [{ filename: 'terra.json', data: { show_name: 'Terra X', provider: 'tvdb', show_id: '555' } }] });
            if (u.includes('/api/search')) return jsonRes([{ id: '555', name: 'Terra X', provider: 'tvdb' }, { id: '999', name: 'Terra X', provider: 'tmdb_tv' }]);
            if (u.includes('/api/metadata/fetch')) return jsonRes({ provider_order: ['tvdb', 'tmdb_tv'], providers: { tvdb: { provider: 'tvdb', show_id: '555', status: 'ok', fields: { title: 'Terra X', year: '2020', plot: 'TVDB', fsk: '6', genres: ['Doku'] } }, tmdb_tv: { provider: 'tmdb_tv', show_id: '999', status: 'ok', fields: { title: 'Terra X', year: '2020', plot: 'TMDb', fsk: '12', genres: ['Dokumentarfilm'] } } } });
            return jsonRes({});
        },
    });
    await wiz.open({
        projectName: 'Terra X', files: ['Terra.X.mkv'], query: 'Terra X',
        resolveDefaultDestinationId: (s) => (s === 'doku_series' ? '4' : '2'), isDokuSeriesDestination: (id) => String(id) === '4',
        onMediaTypeChange: (p, s) => changes.push([p, s]), onSwitchToFilm: (p, q, t) => { switched = { p, q, t }; },
    });
    assert.strictEqual(doc.getElementById('mw-sw-title').textContent, 'Doku-Serien-Assistent');
    assert.strictEqual(doc.getElementById('mw-sw-nas-destination').value, '4');
    assert.ok(calls.some((c) => c.url.includes('/api/search') && c.url.includes('is_doku=true')));
    assert.ok(doc.getElementById('mw-series-profile-select').textContent.includes('Terra X'));

    doc.getElementById('mw-sw-subtype-series').click();
    assert.strictEqual(doc.getElementById('mw-sw-nas-destination').value, '2');
    assert.deepStrictEqual(changes, [['Terra X', 'series']]);
    await tick();

    doc.getElementById('mw-sw-search-results').querySelector('.mw-sw-select-hit-btn').click();
    await tick();
    assert.deepStrictEqual(calls.find((c) => c.url.includes('/api/metadata/fetch')).body.providers, [{ provider: 'tvdb', show_id: '555' }, { provider: 'tmdb_tv', show_id: '999' }]);
    assert.ok(doc.getElementById('mw-sw-nfo-editor-container').textContent.includes('TVDB') && doc.getElementById('mw-sw-nfo-editor-container').textContent.includes('TMDb'));
    assert.ok(doc.getElementById('mw-sw-nfo-fsk-lookup'));

    assert.deepStrictEqual(computeSeriesDirtyFields({ title: 'Terra X', year: '2020', plot: 'Alt', fsk: '6', genres: ['Doku'] }, { title: 'Terra X', year: '2020', plot: 'Alt', fsk: '6', genres: ['Doku'] }), []);
    assert.deepStrictEqual(computeSeriesDirtyFields({ title: 'Terra X', year: '2020', plot: 'Neu', fsk: '12', genres: ['Doku'] }, { title: 'Terra X', year: '2020', plot: 'Alt', fsk: '6', genres: ['Doku'] }), ['plot', 'fsk']);

    doc.dispatchKeydown('Escape');
    assert.strictEqual(overlay.classList.contains('hidden'), false);
    assert.strictEqual(doc.getElementById('mw-sw-dirty-confirm').classList.contains('hidden'), false);
    doc.getElementById('mw-sw-dirty-keep-btn').click();
    assert.strictEqual(doc.getElementById('mw-sw-dirty-confirm').classList.contains('hidden'), true);
    doc.getElementById('mw-sw-switch-film-btn').click();
    assert.strictEqual(switched, null);
    doc.getElementById('mw-sw-dirty-discard-btn').click();
    assert.deepStrictEqual(switched, { p: 'Terra X', q: 'Terra X', t: 'movie' });
    wiz.destroy();
});

test('E2-AK3: Staffel-2+ Schnellweg, full filename, NAS duplicate callback, skip & hardened Mediathek URL override', async () => {
    const { doc } = createMockDom();
    const dupOpens = [], searchUrls = [];
    const wiz = createSeriesWizard({
        document: doc,
        fetch: (url, opts) => {
            const u = String(url);
            if (u.includes('/api/series/detect')) return jsonRes({ found: true, provider: 'tvdb', show_id: '81189', show_name: 'Breaking Bad', folder_found: true, existing_nfo: { title: 'Breaking Bad', year: '2008', plot: 'Plot', fsk: '16', genres: ['Drama'] }, existing_artwork: { poster: 'poster.jpg', backdrop: 'fanart.jpg', backdrop_count: 2, logo: null } });
            if (u.includes('/api/profiles')) return jsonRes({ profiles: [] });
            if (u.includes('/api/metadata/fetch')) return jsonRes({ provider_order: ['tvdb'], providers: { tvdb: { provider: 'tvdb', show_id: '81189', status: 'ok', fields: { title: 'Breaking Bad', year: '2008', plot: 'Neu', fsk: '16', genres: ['Drama'] } } } });
            if (u.includes('/api/fetch-episodes')) return jsonRes({ '1': { title: 'Seven Thirty-Seven', season: 2, episode: 1 }, '2': { title: 'Grilled', season: 2, episode: 2 } });
            if (u.includes('/api/match-episodes')) return jsonRes({ matches: { 'Breaking.Bad.S02E01.1080p.mkv': '1', 'Breaking.Bad.S02E02.1080p.mkv': '2' } });
            if (u.includes('/api/check-nas-duplicate')) return jsonRes({ duplicate: JSON.parse(opts.body).episode === 1 ? { path: '/nas/Serien/Breaking Bad/S02E01.mkv', filename: 'S02E01.mkv' } : null });
            if (u.includes('/api/search')) { searchUrls.push(u); return u.includes('bad-link') ? jsonRes({ error: 'Host nicht erlaubt' }, 400) : jsonRes([{ id: 'url_mediathek:Folge', name: 'Mediathek Spezial (Mediathek Serie aus URL)', provider: 'mediathek' }]); }
            return jsonRes({});
        },
    });
    assert.strictEqual(guessSeasonFromFilesAndProject(['Breaking.Bad.S02E01.1080p.mkv']), 2);
    await wiz.open({ projectName: 'Breaking Bad Staffel 2', files: ['Breaking.Bad.S02E01.1080p.mkv', 'Breaking.Bad.S02E02.1080p.mkv'], onOpenDuplicateCompare: (...a) => dupOpens.push(a) });

    assert.strictEqual(wiz.getState().step, 3);
    assert.deepStrictEqual(wiz.getState().dirtyFields, []);
    assert.match(doc.getElementById('mw-sw-fasttrack-text').textContent, /Serie erkannt: Breaking Bad · Staffel 2/);
    const tbody = doc.getElementById('mw-sw-ep-tbody');
    assert.ok(tbody.textContent.includes('Breaking.Bad.S02E01.1080p.mkv'));
    tbody.querySelector('.mw-sw-chip-warn.duplicate-badge').click();
    assert.strictEqual(dupOpens[0][0], '/nas/Serien/Breaking Bad/S02E01.mkv');

    const uIn = tbody.querySelector('.mw-sw-ovr-url');
    uIn.value = 'https://www.ardmediathek.de/video/test'; uIn.dispatchEvent({ type: 'input', target: uIn });
    tbody.querySelector('.mw-sw-ovr-url-btn').click(); await tick();
    assert.ok(searchUrls.some((u) => u.startsWith('/api/search?type=tv&q=')) && tbody.textContent.includes('Übernommen: Mediathek Spezial'));

    const uIn2 = tbody.querySelector('.mw-sw-ovr-url');
    uIn2.value = 'https://evil.example/bad-link'; uIn2.dispatchEvent({ type: 'input', target: uIn2 });
    tbody.querySelector('.mw-sw-ovr-url-btn').click(); await tick();
    assert.ok(tbody.textContent.includes('Host nicht erlaubt'));

    doc.getElementById('mw-sw-fasttrack-change-btn').click();
    assert.strictEqual(wiz.getState().step, 1);
    wiz.destroy();
});

test('E2-AK4: Step 5 Behalten vs. Aktualisiert, mismatch 1-click, cold-start delete=false, #105 profile save & POST /api/process', async () => {
    const { doc } = createMockDom(), store = new Map(), calls = [];
    globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    let profRefreshed = 0, procDone = null;
    const wiz = createSeriesWizard({
        document: doc,
        fetch: (url, opts) => {
            const u = String(url), body = opts?.body ? JSON.parse(opts.body) : null;
            calls.push({ url: u, method: opts?.method || 'GET', body });
            if (u.includes('/api/series/detect')) return jsonRes({ found: true, provider: 'tvdb', show_id: '77', show_name: 'Dark', existing_nfo: { title: 'Dark', year: '2017', plot: 'Alt', fsk: '16', genres: ['Sci-Fi'] }, existing_artwork: { poster: 'poster.jpg', backdrop: null, logo: null } });
            if (u.includes('/api/profiles')) return jsonRes({ profiles: [{ filename: 'dark.json', data: { show_name: 'Dark', provider: 'tvdb', show_id: '77', auto_h265: 'j' } }] });
            if (u.includes('/api/metadata/fetch')) return jsonRes({ provider_order: ['tvdb'], providers: { tvdb: { provider: 'tvdb', show_id: '77', status: 'ok', fields: { title: 'Dark', year: '2017', plot: 'Alt', fsk: '16', genres: ['Sci-Fi'] } } } });
            if (u.includes('/api/fetch-episodes')) return jsonRes({ '1': { title: 'Geheimnisse', season: 1, episode: 1 } });
            if (u.includes('/api/match-episodes')) return jsonRes({ matches: { 'Dark.S01E01.av1.mkv': '1' } });
            if (u.includes('/api/check-nas-duplicate')) return jsonRes({ duplicate: null });
            if (u.includes('/api/preview_process')) return jsonRes({ destination: 'NAS: /Serien/Dark/Staffel 1', renames: [{ old: 'Dark.S01E01.av1.mkv', new: 'Dark - S01E01 - Geheimnisse.mkv' }], subs: [], junk: [], warning: 'Jahreszahl-Staffel Abweichung', show_name_mismatch: body?.nas_show_folder ? null : { nas_name: 'Dark (2017)', metadata_name: 'Dark' }, series_existing_status: { exists_on_nas: true, nfo_exists: true, fields: { title: 'keep', year: 'keep', plot: 'update', fsk: 'keep', genres: 'keep' }, artwork: { poster: 'keep', backdrop: 'create', logo: 'create' } } });
            if (u.includes('/api/profile')) return jsonRes({ success: true });
            if (u.includes('/api/process')) return jsonRes({ status: 'started', task_id: 'job-93' });
            return jsonRes({});
        },
    });
    await wiz.open({ groupName: 'Dark', groupFiles: ['Dark.S01E01.av1.mkv'], codecChecked: true, hasInefficientCodec: false, smartConversionDefault: true, onProfileSaved: () => { profRefreshed++; }, onProcessSuccess: (d, p) => { procDone = { d, p }; } });
    assert.strictEqual(doc.getElementById('mw-sw-option-delete').checked, false);
    assert.strictEqual(doc.getElementById('mw-sw-option-convert').checked, false);

    wiz.goToStep(5); await tick();
    assert.ok(doc.getElementById('mw-sw-diff-keep').textContent.includes('Poster') && doc.getElementById('mw-sw-diff-update').textContent.includes('Handlung'));
    assert.ok(doc.getElementById('mw-sw-season-warning').textContent.includes('Jahreszahl-Staffel'));
    doc.getElementById('mw-sw-mismatch-box').querySelector('.mw-sw-use-nas-name').click(); await tick();
    assert.strictEqual(doc.getElementById('mw-sw-nas-folder').value, 'Dark (2017)');

    doc.getElementById('mw-sw-btn-execute').click(); await tick();
    assert.strictEqual(calls.find((c) => c.url === '/api/profile').body.profile.auto_h265, 'j');
    assert.strictEqual(profRefreshed, 1);
    const proc = calls.find((c) => c.url === '/api/process').body;
    assert.deepStrictEqual([proc.media_type, proc.delete_original, proc.nas_show_folder, proc.files, procDone?.d?.task_id], ['tv', false, 'Dark (2017)', ['Dark.S01E01.av1.mkv'], 'job-93']);

    store.set('conversionSettings', JSON.stringify({ seriesOptionDelete: true }));
    calls.length = 0;
    await wiz.open({ projectName: 'Dark', files: ['Dark.S01E01.av1.mkv'] });
    assert.strictEqual(doc.getElementById('mw-sw-option-delete').checked, true);
    wiz.goToStep(5); await tick();
    doc.getElementById('mw-sw-option-no-profile').checked = true;
    doc.getElementById('mw-sw-btn-execute').click(); await tick();
    assert.strictEqual(calls.some((c) => c.url === '/api/profile'), false);
    assert.strictEqual(calls.some((c) => c.url === '/api/process'), true);
    delete globalThis.localStorage;
    wiz.destroy();
});
