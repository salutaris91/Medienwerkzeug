import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getStaticAssetVersion } from './_cache_version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'polygon', 'polyline', 'path', 'line', 'rect', 'circle']);

function decodeHtmlEntities(str) {
    return String(str)
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function matchesSelector(el, sel) {
    if (!sel || !el) return false;
    sel = sel.trim();
    if (sel.startsWith('[') && sel.endsWith(']')) {
        const inner = sel.slice(1, -1);
        if (inner.includes('=')) {
            const eq = inner.indexOf('=');
            const attrName = inner.slice(0, eq);
            const val = inner.slice(eq + 1).replace(/^["']|["']$/g, '');
            return el.getAttribute(attrName) === val;
        }
        return el.hasAttribute(inner) || el[inner] === true;
    }
    if (sel.includes('[')) {
        const idx = sel.indexOf('[');
        return matchesSelector(el, sel.slice(0, idx)) && matchesSelector(el, sel.slice(idx));
    }
    if (sel.startsWith('#')) return el.id === sel.slice(1);
    if (sel.startsWith('.')) return el.classList && el.classList.contains(sel.slice(1));
    return Boolean(el.tagName && el.tagName.toLowerCase() === sel.toLowerCase());
}

function splitSelectorParts(sel) {
    const parts = [];
    let cur = '', inBracket = false, inQuote = false, qChar = '';
    for (const ch of String(sel || '')) {
        if (inQuote) { cur += ch; if (ch === qChar) inQuote = false; }
        else if (ch === '"' || ch === "'") { inQuote = true; qChar = ch; cur += ch; }
        else if (ch === '[') { inBracket = true; cur += ch; }
        else if (ch === ']') { inBracket = false; cur += ch; }
        else if (/\s/.test(ch) && !inBracket) { if (cur.trim()) { parts.push(cur.trim()); cur = ''; } }
        else cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
}

function findDescendants(node, parts) {
    if (!parts || parts.length === 0) return [];
    const [first, ...rest] = parts;
    const out = [];
    function walk(curr) {
        if (!curr || !curr.__children) return;
        for (const c of curr.__children) {
            if (matchesSelector(c, first)) {
                if (rest.length === 0) out.push(c);
                else out.push(...findDescendants(c, rest));
            }
            walk(c);
        }
    }
    walk(node);
    return out;
}

function createMockElement(tagName = 'div') {
    const el = {
        tagName: tagName.toUpperCase(),
        id: '',
        style: {},
        dataset: {},
        attributes: {},
        __children: [],
        __listeners: {},
        _classSet: new Set(),
        _textContent: '',
        _innerHTML: '',
        disabled: false,
        checked: false,
        value: '',
        title: '',
        classList: {
            add: (...cls) => cls.forEach(c => c && el._classSet.add(c)),
            remove: (...cls) => cls.forEach(c => el._classSet.delete(c)),
            contains: (c) => el._classSet.has(c),
            toggle: (c, force) => {
                if (force === undefined) {
                    if (el._classSet.has(c)) { el._classSet.delete(c); return false; }
                    el._classSet.add(c); return true;
                }
                if (force) el._classSet.add(c); else el._classSet.delete(c);
                return Boolean(force);
            }
        },
        get className() { return Array.from(this._classSet).join(' '); },
        set className(val) { this._classSet = new Set(String(val || '').split(/\s+/).filter(Boolean)); },
        setAttribute(k, v) {
            const sv = String(v);
            this.attributes[k] = sv;
            if (k === 'id') this.id = sv;
            if (k === 'class') this.className = sv;
            if (k === 'disabled') this.disabled = true;
            if (k.startsWith('data-')) {
                const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
                this.dataset[camel] = sv;
            }
        },
        getAttribute(k) {
            if (k === 'id' && this.id) return this.id;
            if (k === 'class') return this.className;
            return k in this.attributes ? this.attributes[k] : null;
        },
        hasAttribute(k) { return k in this.attributes || (k === 'id' && Boolean(this.id)); },
        removeAttribute(k) { delete this.attributes[k]; if (k === 'disabled') this.disabled = false; },
        appendChild(child) { this.__children.push(child); child.parentNode = this; return child; },
        addEventListener(ev, fn) { (this.__listeners[ev] ||= []).push(fn); },
        async dispatchEvent(ev) {
            const fns = this.__listeners[ev.type] || [];
            for (const fn of fns) await fn({ currentTarget: this, target: this, preventDefault: () => {}, stopPropagation: () => {}, ...ev });
        },
        async click() {
            if (this.disabled) return;
            await this.dispatchEvent({ type: 'click' });
            if (typeof this.onclick === 'function') await this.onclick({ currentTarget: this, target: this, preventDefault: () => {}, stopPropagation: () => {} });
        },
        querySelectorAll(sel) {
            const out = [];
            for (const part of String(sel).split(',')) {
                out.push(...findDescendants(this, splitSelectorParts(part.trim())));
            }
            return out;
        },
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
        get children() { return this.__children; },
        get textContent() {
            if (this.__children.length > 0) return this.__children.map(c => c.textContent).join('');
            return this._textContent;
        },
        set textContent(v) { this._textContent = String(v ?? ''); this._innerHTML = this._textContent; this.__children = []; },
        get innerHTML() { return this._innerHTML; },
        set innerHTML(html) {
            this._innerHTML = String(html || '');
            this.__children = [];
            this._textContent = '';
            const stack = [this];
            const tokenRe = /<(\/?)([a-zA-Z0-9-]+)([^>]*?)(\/?)>|([^<]+)/g;
            let m;
            while ((m = tokenRe.exec(this._innerHTML)) !== null) {
                const parent = stack[stack.length - 1];
                if (m[5] !== undefined) {
                    const txt = decodeHtmlEntities(m[5]);
                    if (parent === this) this._textContent += txt;
                    else parent._textContent = (parent._textContent || '') + txt;
                    continue;
                }
                const isClose = m[1] === '/';
                const tag = m[2].toLowerCase();
                const attrsStr = m[3] || '';
                const selfClose = m[4] === '/' || VOID_TAGS.has(tag);
                if (isClose) {
                    for (let i = stack.length - 1; i >= 1; i--) {
                        if (stack[i].tagName.toLowerCase() === tag) { stack.length = i; break; }
                    }
                    continue;
                }
                const child = createMockElement(tag);
                const attrRe = /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
                let am;
                while ((am = attrRe.exec(attrsStr)) !== null) {
                    const key = am[1];
                    const val = am[2] ?? am[3] ?? am[4] ?? '';
                    child.setAttribute(key, decodeHtmlEntities(val));
                }
                parent.appendChild(child);
                if (!selfClose) stack.push(child);
            }
        }
    };
    return el;
}

function createStorageMock(backingStore) {
    return {
        getItem: (k) => (k in backingStore ? backingStore[k] : null),
        setItem: (k, v) => { backingStore[k] = String(v); },
        removeItem: (k) => { delete backingStore[k]; },
        clear: () => { Object.keys(backingStore).forEach(k => delete backingStore[k]); }
    };
}

function setupAppEnv({ localBacking = {}, sessionBacking = {}, fetchImpl = null } = {}) {
    globalThis.localStorage = createStorageMock(localBacking);
    globalThis.sessionStorage = createStorageMock(sessionBacking);

    const elementsById = {};
    const getEl = (id, tag = 'div') => {
        if (!elementsById[id]) {
            elementsById[id] = createMockElement(tag);
            elementsById[id].id = id;
        }
        return elementsById[id];
    };

    const smartInboxList = getEl('smart-inbox-list');
    getEl('card-smart-inbox');
    getEl('smart-inbox-group-banner');
    getEl('smart-inbox-filter-bar');
    getEl('smart-inbox-sort-bar');
    getEl('smart-inbox-bulk-bar');
    getEl('queue-list');
    getEl('queue-badge');
    getEl('header-queue-badge');
    getEl('queue-panel').className = 'hidden';
    getEl('queue-panel-overlay').className = 'hidden';
    getEl('project-list-container');
    getEl('series-season-num', 'input').value = '1';

    const alerts = [];
    globalThis.alert = (msg) => alerts.push(String(msg));
    globalThis.confirm = () => true;
    globalThis.formatBytes = (b) => `${b} B`;
    globalThis.escapeHTML = (s) => String(s || '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    globalThis.cleanSeriesName = (n) => String(n || '').replace(/\.[^/.]+$/, '').replace(/[._]/g, ' ').trim();
    globalThis.triggerQualityHintUpdates = () => {};

    globalThis.document = {
        cookie: '',
        documentElement: { scrollTop: 0, style: { setProperty: () => {}, removeProperty: () => {} } },
        body: { scrollTop: 0 },
        getElementById: (id) => getEl(id),
        createElement: (tag) => createMockElement(tag),
        querySelectorAll: (sel) => {
            const parts = splitSelectorParts(sel);
            if (parts[0] === '#smart-inbox-list') return findDescendants(smartInboxList, parts.slice(1));
            if (parts[0] === '#smart-inbox-group-banner') return findDescendants(getEl('smart-inbox-group-banner'), parts.slice(1));
            const all = [];
            for (const root of Object.values(elementsById)) {
                if (matchesSelector(root, parts[0])) {
                    if (parts.length === 1) all.push(root);
                    else all.push(...findDescendants(root, parts.slice(1)));
                } else {
                    all.push(...findDescendants(root, parts));
                }
            }
            return all;
        },
        querySelector: (sel) => (/^#[a-zA-Z0-9_-]+$/.test(sel) ? getEl(sel.slice(1)) : (globalThis.document.querySelectorAll(sel)[0] || null)),
        addEventListener: () => {},
        dispatchEvent: () => {}
    };

    const fetchCalls = [];
    globalThis.window = {
        fetch: (url, opts) => {
            fetchCalls.push({ url, opts });
            if (fetchImpl) return fetchImpl(url, opts);
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'success', suggestions: [] }) });
        },
        scrollTo: () => {},
        addEventListener: () => {}
    };
    globalThis.fetch = globalThis.window.fetch;
    globalThis.setTimeout = (fn) => { if (typeof fn === 'function') fn(); return 0; };
    globalThis.clearTimeout = () => {};
    globalThis.setInterval = () => 0;
    globalThis.clearInterval = () => {};

    let code = rd('gui/static/app.js').replace(/import\s+[\s\S]*?from\s+['"].*?['"];?/g, '');
    code += `
        globalThis.__r135 = {
            renderQueue,
            renderSmartInboxList,
            executeSeriesWorkflow,
            getAppliedInboxGroups: () => appliedInboxGroups,
            getExpandedInboxGroups: () => expandedInboxGroups,
            setRefreshSmartInboxSpy: (fn) => { refreshSmartInbox = fn; },
            setStartSeriesGroupWorkflowSpy: (fn) => { startSeriesGroupWorkflow = fn; },
            setSeriesState: (st) => {
                selectedShow = st.selectedShow;
                currentProject = st.currentProject || "";
                activeSeriesGroupFiles = Array.isArray(st.activeSeriesGroupFiles) ? st.activeSeriesGroupFiles : [];
                activeSeriesGroupName = st.activeSeriesGroupName || "";
            }
        };
    `;
    (0, eval)(code);
    return { getEl, alerts, fetchCalls, api: globalThis.__r135 };
}

// --------------------------------------------------------------------------
// AK 3a: Queued (Shogun) & Running/Paused (Scrubs renamed_files) group jobs
//        after F5 with renderQueue arriving AFTER renderSmartInboxList
// --------------------------------------------------------------------------
test('AK3: queued Shogun + running/paused Scrubs (renamed_files) render as job:<id> groups without banner, keep expand state & block duplicates', async () => {
    const env = setupAppEnv();

    const shogunFiles = Array.from({ length: 10 }, (_, i) => {
        const ep = String(i + 1).padStart(2, '0');
        return `Sho1080S01E${ep}/Shogun.S01E${ep}.mkv`;
    });
    const shogunSuggestions = shogunFiles.map((rel, i) => ({
        project: `Sho1080S01E${String(i + 1).padStart(2, '0')}`,
        is_dir: true,
        single_video_relpath: rel,
        single_video_query: 'Shogun',
        suggested_query: 'Shogun',
        media_type: 'tv',
        video_count: 1,
        total_size: 2000 * (i + 1),
        modified_at: 1700000000 + i
    }));

    const scrubsOrigFiles = Array.from({ length: 8 }, (_, i) => {
        const ep = String(i + 1).padStart(2, '0');
        return `SCRBS1080.S02E${ep}/SCRBS1080.S02E${ep}.mkv`;
    });
    const scrubsRenamed = Array.from({ length: 8 }, (_, i) => {
        const ep = String(i + 1).padStart(2, '0');
        return `Scrubs 2026 - S02E${ep} - Ep${ep}.mkv`;
    });
    const scrubsSuggestions = scrubsRenamed.map((fn, i) => ({
        project: fn,
        is_dir: false,
        suggested_query: 'Scrubs 2026',
        media_type: 'tv',
        video_count: 1,
        total_size: 1500 * (i + 1),
        modified_at: 1700001000 + i
    }));

    // Second unstarted series that MUST still appear in the group banner
    const darkSuggestions = [
        { project: 'Dark.S01E01.mkv', is_dir: false, suggested_query: 'Dark', media_type: 'tv', video_count: 1, total_size: 1000 },
        { project: 'Dark.S01E02.mkv', is_dir: false, suggested_query: 'Dark', media_type: 'tv', video_count: 1, total_size: 1000 }
    ];

    const allSuggestions = [...shogunSuggestions, ...scrubsSuggestions, ...darkSuggestions];

    // Simulate F5: appliedInboxGroups is empty and inbox resolves BEFORE pollQueue!
    assert.strictEqual(env.api.getAppliedInboxGroups().size, 0);
    env.api.renderSmartInboxList(allSuggestions, new Set());

    // Now pollQueue delivers the active group jobs -> renderQueue triggers re-render automatically!
    const shogunJob = {
        id: 'job-shogun',
        type: 'tv',
        name: 'Shogun',
        status: 'queued',
        project_name: '',
        files: shogunFiles
    };
    const scrubsJob = {
        id: 'job-scrubs',
        type: 'tv',
        name: 'Scrubs 2026',
        status: 'running',
        project_name: '',
        files: scrubsOrigFiles,
        renamed_files: scrubsRenamed
    };
    env.api.renderQueue([shogunJob, scrubsJob]);

    const groupRows = globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-group-row');
    assert.strictEqual(groupRows.length, 2, 'Exactly two job-backed Serie (Gruppe) rows rendered');

    const byKey = Object.fromEntries(groupRows.map(r => [r.getAttribute('data-group-key'), r]));
    assert.ok(byKey['job:job-shogun'], 'Shogun group uses job:<id> key');
    assert.ok(byKey['job:job-scrubs'], 'Scrubs group uses job:<id> key');

    // No Shogun or Scrubs loose items remain outside groups; only Dark stays loose
    const looseProjects = globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item')
        .map(el => el.getAttribute('data-project'));
    assert.deepStrictEqual(looseProjects.sort(), ['Dark.S01E01.mkv', 'Dark.S01E02.mkv']);

    // Check Shogun row UI (queued -> Eingereiht, disabled button, 10 Folgen)
    const shogunRow = byKey['job:job-shogun'];
    assert.strictEqual(shogunRow.querySelector('.btn-select-group').disabled, true);
    const shogunBadge = shogunRow.querySelector('.smart-inbox-group-status-badge');
    assert.strictEqual(shogunBadge.textContent, 'Eingereiht');
    assert.strictEqual(shogunBadge.getAttribute('data-job-status'), 'queued');
    assert.match(shogunRow.querySelector('.smart-inbox-group-header').innerHTML, /10 Folgen/);

    // Check Scrubs row UI (running -> Läuft, disabled button, 8 Folgen)
    const scrubsRow = byKey['job:job-scrubs'];
    assert.strictEqual(scrubsRow.querySelector('.btn-select-group').disabled, true);
    const scrubsBadge = scrubsRow.querySelector('.smart-inbox-group-status-badge');
    assert.strictEqual(scrubsBadge.textContent, 'Läuft');
    assert.strictEqual(scrubsBadge.getAttribute('data-job-status'), 'running');
    assert.match(scrubsRow.querySelector('.smart-inbox-group-header').innerHTML, /8 Folgen/);

    // Group banner must NOT propose Shogun or Scrubs, ONLY Dark!
    const bannerHtml = env.getEl('smart-inbox-group-banner').innerHTML;
    assert.ok(bannerHtml.includes('Dark'), 'Unstarted series Dark stays proposed in banner');
    assert.strictEqual(bannerHtml.includes('Shogun'), false, 'Queued group job Shogun must not trigger banner');
    assert.strictEqual(bannerHtml.includes('Scrubs 2026'), false, 'Running group job Scrubs must not trigger banner');

    // Expand Scrubs manually, then transition running -> paused via renderQueue: expand state preserved!
    await scrubsRow.querySelector('.smart-inbox-group-toggle').click();
    assert.strictEqual(env.api.getExpandedInboxGroups().has('job:job-scrubs'), true);
    env.api.renderQueue([shogunJob, { ...scrubsJob, status: 'paused' }]);

    const scrubsRowAfterPause = globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-group-row')
        .find(r => r.getAttribute('data-group-key') === 'job:job-scrubs');
    assert.strictEqual(scrubsRowAfterPause.querySelector('.smart-inbox-group-toggle').getAttribute('aria-expanded'), 'true');
    assert.strictEqual(scrubsRowAfterPause.querySelector('.smart-inbox-group-status-badge').textContent, 'Pausiert');
    assert.strictEqual(scrubsRowAfterPause.querySelector('.btn-select-group').disabled, true);

    // executeSeriesWorkflow blocks duplicate start on hoisted renamed_files
    env.fetchCalls.length = 0;
    env.api.setSeriesState({
        selectedShow: { id: 's2', name: 'Scrubs 2026' },
        activeSeriesGroupFiles: ['Scrubs 2026 - S02E01 - Ep01.mkv']
    });
    await env.api.executeSeriesWorkflow();
    assert.strictEqual(env.alerts.length, 1);
    assert.match(env.alerts[0], /Scrubs 2026 - S02E01 - Ep01\.mkv/);
    assert.strictEqual(env.fetchCalls.length, 0);
});

// --------------------------------------------------------------------------
// AK 3b: Last remaining episode ("1 Folge"), _se === null safety, anime match (without type==="tv" lock)
// --------------------------------------------------------------------------
test('AK3: last remaining episode shows "1 Folge", files without SxxExx render without TypeError & anime items/jobs match', () => {
    const env = setupAppEnv();
    const suggestions = [
        { project: 'SpecialOVA.mkv', is_dir: false, suggested_query: 'MyAnime', media_type: 'anime', video_count: 1, total_size: 4096 }
    ];
    env.api.renderSmartInboxList(suggestions, new Set());
    env.api.renderQueue([{
        id: 'job-anime',
        type: 'anime',
        name: 'MyAnime',
        status: 'running',
        project_name: '',
        files: ['RawDir1/vid1.mkv', 'RawDir2/vid2.mkv'],
        renamed_files: ['SpecialOVA.mkv']
    }]);

    const groupRows = globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-group-row');
    assert.strictEqual(groupRows.length, 1);
    const row = groupRows[0];
    assert.strictEqual(row.getAttribute('data-group-key'), 'job:job-anime');
    const headerText = row.querySelector('.smart-inbox-group-header').textContent;
    assert.ok(headerText.includes('1 Folge') && !headerText.includes('1 Folgen'), `Expected singular "1 Folge" in header, got: ${headerText}`);
    assert.strictEqual(row.querySelector('.smart-inbox-group-seasons'), null, 'Job group renders no season split buttons');
    assert.strictEqual(row.querySelector('.badge-season-episode').textContent, 'Folge');
    assert.strictEqual(row.querySelector('.btn-select-group').disabled, true);
});

// --------------------------------------------------------------------------
// AK 4a: Selective sessionStorage persistence for appliedInboxGroups + refreshSmartInbox on completion
// --------------------------------------------------------------------------
test('AK4: appliedInboxGroups survives reload via sessionStorage and group-job finish triggers refreshSmartInbox({ force: false })', async () => {
    const localBacking = {};
    const sessionBacking = {};
    const env1 = setupAppEnv({ localBacking, sessionBacking });
    env1.api.setStartSeriesGroupWorkflowSpy(async () => {});

    const darkSuggestions = [
        { project: 'Dark.S01E01.mkv', is_dir: false, suggested_query: 'Dark', media_type: 'tv', video_count: 1, total_size: 1000 },
        { project: 'Dark.S01E02.mkv', is_dir: false, suggested_query: 'Dark', media_type: 'tv', video_count: 1, total_size: 1000 }
    ];
    env1.api.renderSmartInboxList(darkSuggestions, new Set());
    assert.strictEqual(sessionBacking['smart-inbox-applied-groups'], undefined, 'Render must not write sessionStorage');

    // Click apply in banner -> persists to sessionStorage
    const applyBtn = env1.getEl('smart-inbox-group-banner').querySelector('.btn-banner-apply-group');
    assert.ok(applyBtn);
    await applyBtn.click();
    assert.deepStrictEqual(JSON.parse(sessionBacking['smart-inbox-applied-groups']), ['Dark']);

    // Simulate F5 (fresh module eval with same sessionStorage!)
    const env2 = setupAppEnv({ localBacking, sessionBacking });
    assert.strictEqual(env2.api.getAppliedInboxGroups().has('Dark'), true);
    env2.api.renderSmartInboxList(darkSuggestions, new Set());
    const rowsAfterReload = globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-group-row');
    assert.strictEqual(rowsAfterReload.length, 1);
    assert.strictEqual(rowsAfterReload[0].getAttribute('data-group-key'), 'Dark');

    // Ungroup ("Trennen") button splits non-active group (e.g. pre-grouped or after queue cancel) & syncs sessionStorage
    const queuedDarkJob = { id: 'jDark', type: 'tv', name: 'Dark', status: 'queued', files: ['Dark.S01E01.mkv', 'Dark.S01E02.mkv'] };
    env2.api.renderQueue([queuedDarkJob]);
    const activeJobRow = globalThis.document.querySelector('#smart-inbox-list .smart-inbox-group-row');
    assert.ok(activeJobRow);
    assert.strictEqual(activeJobRow.querySelector('.btn-ungroup-series'), null, 'Active job group must not offer Trennen button');

    // Cancel queued job -> falls back to appliedInboxGroups ('Dark') where Trennen IS available
    env2.api.renderQueue([{ ...queuedDarkJob, status: 'cancelled' }]);
    await new Promise(r => setImmediate(r));

    // When a member of a non-job group is individually processing, Trennen is disabled and hidden
    env2.api.renderSmartInboxList(darkSuggestions, new Set(['Dark.S01E01.mkv']));
    const lockedGroupRow = globalThis.document.querySelector('#smart-inbox-list .smart-inbox-group-row');
    assert.ok(lockedGroupRow);
    const lockedUngroupBtn = lockedGroupRow.querySelector('.btn-ungroup-series');
    assert.ok(lockedUngroupBtn);
    assert.strictEqual(lockedUngroupBtn.disabled, true, 'Trennen must be disabled while a member is processing');
    assert.strictEqual(lockedUngroupBtn.style.display, 'none', 'Trennen must be hidden while a member is processing');

    env2.api.renderSmartInboxList(darkSuggestions, new Set());
    const cancelledGroupRow = globalThis.document.querySelector('#smart-inbox-list .smart-inbox-group-row');
    assert.ok(cancelledGroupRow);
    const ungroupBtn = cancelledGroupRow.querySelector('.btn-ungroup-series');
    assert.ok(ungroupBtn, 'Inactive/cancelled applied group must offer Trennen button');
    assert.strictEqual(ungroupBtn.textContent.trim(), 'Trennen');
    await ungroupBtn.click();

    assert.strictEqual(env2.api.getAppliedInboxGroups().has('Dark'), false, 'Trennen must remove group from appliedInboxGroups');
    assert.deepStrictEqual(JSON.parse(sessionBacking['smart-inbox-applied-groups']), [], 'Trennen must persist empty list to sessionStorage');
    assert.strictEqual(globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-group-row').length, 0, 'Group row must dissolve into individual items');
    assert.strictEqual(globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item').length, 2, 'Individual items must reappear');

    // Refresh trigger on group-job completion (1st while another job still active, 2nd when queue empties)
    const refreshCalls = [];
    env2.api.setRefreshSmartInboxSpy(async (opts) => { refreshCalls.push(opts); });

    const jobA = { id: 'jA', type: 'tv', name: 'Show A', status: 'running', files: ['A1.mkv', 'A2.mkv'] };
    const jobB = { id: 'jB', type: 'tv', name: 'Show B', status: 'queued', files: ['B1.mkv', 'B2.mkv'] };
    env2.api.renderQueue([jobA, jobB]);
    await Promise.resolve();
    assert.strictEqual(refreshCalls.length, 0);

    // Job A completes while Job B is still active (!justFinishedQueue)
    env2.api.renderQueue([{ ...jobA, status: 'done' }, { ...jobB, status: 'running' }]);
    await new Promise(r => setImmediate(r));
    assert.strictEqual(refreshCalls.length, 1);
    assert.deepStrictEqual(refreshCalls[0], { force: false });

    // Job B completes -> queue becomes empty (justFinishedQueue)
    env2.api.renderQueue([{ ...jobA, status: 'done' }, { ...jobB, status: 'done' }]);
    await new Promise(r => setImmediate(r));
    assert.strictEqual(refreshCalls.length, 2);
    assert.deepStrictEqual(refreshCalls[1], { force: false });
});

// --------------------------------------------------------------------------
// AK 4b: Synchronous ?v= >= 175, zero ?v=174/?v=175 leftovers, line budgets, API.md & ROADMAP.md
// --------------------------------------------------------------------------
test('AK4: ?v= sync (>= 175) across all 9 static files, 0 ?v=174/?v=175 leftovers, line budgets, API.md & ROADMAP.md', () => {
    const v = getStaticAssetVersion();
    assert.ok(Number(v) >= 175, `Expected ?v>=175, got ${v}`);
    const html = rd('gui/static/index.html');
    assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
    assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
    assert.match(html, /href="utilities\.css\?v=1"/);

    const staticJsFiles = [
        'gui/static/app.js',
        'gui/static/js/film_wizard.js',
        'gui/static/js/nfo_editor.js',
        'gui/static/js/nfo_ui.js',
        'gui/static/js/series_wizard.js',
        'gui/static/js/tags_batch_ui.js',
        'gui/static/js/tags_manage_ui.js',
        'gui/static/js/tags_modal_ui.js'
    ];
    for (const rel of staticJsFiles) {
        const content = rd(rel);
        assert.ok(content.includes(`?v=${v}`), `Expected ?v=${v} in ${rel}`);
    }

    // Zero ?v=174 (and ?v=175 once bumped past 175) leftovers anywhere under gui/static/
    const walkStatic = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? walkStatic(p) : [p];
    });
    for (const f of walkStatic(path.join(ROOT, 'gui/static'))) {
        if (/\.(html|js|css)$/i.test(f)) {
            const content = fs.readFileSync(f, 'utf8');
            assert.strictEqual(content.includes('?v=174'), false, `Leftover ?v=174 in ${f}`);
            if (Number(v) > 175) {
                assert.strictEqual(content.includes('?v=175'), false, `Leftover ?v=175 in ${f}`);
            }
        }
    }

    // nfo_editor.js <= 1073 lines & 7-file production line budget <= 7105
    const nfoLines = rd('gui/static/js/nfo_editor.js').replace(/\n$/, '').split('\n').length;
    assert.ok(nfoLines <= 1073, `nfo_editor.js line budget exceeded: ${nfoLines}`);
    const budgetFiles = [
        'gui/core/collections.py',
        'gui/core/emby_connector.py',
        'gui/core/emby_pending.py',
        'gui/core/collection_artwork.py',
        'gui/core/collection_matcher.py',
        'gui/static/js/nfo_editor.js',
        'gui/static/js/collections_ui.js'
    ];
    const totalLines = budgetFiles.reduce((sum, f) => sum + rd(f).replace(/\n$/, '').split('\n').length, 0);
    assert.ok(totalLines <= 7105, `7-file line budget exceeded: ${totalLines}`);

    // API.md & ROADMAP.md updated
    const apiMd = rd('API.md');
    assert.match(apiMd, /renamed_files/);
    assert.match(apiMd, /ROADMAP #135/);

    const rm = rd('ROADMAP.md');
    assert.match(rm, /\|\s*135\s*\|.*erledigt/);
    const idx135 = rm.indexOf('## 135.');
    assert.ok(idx135 >= 0, 'ROADMAP.md missing ## 135.');
    assert.match(rm.slice(idx135), /- \[x\] \*\*Status:\*\* erledigt/);
    assert.match(rm.slice(idx135), /\?v=175/);
});
