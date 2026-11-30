import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const appJsPath = path.resolve(__dirname, '../../gui/static/app.js');
const indexHtmlPath = path.resolve(__dirname, '../../gui/static/index.html');
const styleCssPath = path.resolve(__dirname, '../../gui/static/style.css');
const filmWizardPath = path.resolve(__dirname, '../../gui/static/js/film_wizard.js');

let localStore = {};
const mockLocalStorage = {
    getItem: (k) => (k in localStore ? localStore[k] : null),
    setItem: (k, v) => { localStore[k] = String(v); },
    removeItem: (k) => { delete localStore[k]; },
    clear: () => { localStore = {}; }
};

let sessionStore = {};
const mockSessionStorage = {
    getItem: (k) => (k in sessionStore ? sessionStore[k] : null),
    setItem: (k, v) => { sessionStore[k] = String(v); },
    removeItem: (k) => { delete sessionStore[k]; },
    clear: () => { sessionStore = {}; }
};

const VOID_TAGS = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'polygon', 'polyline', 'path', 'line', 'rect', 'circle']);

function decodeHtmlEntities(str) {
    return String(str).replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function matchesSelector(el, sel) {
    if (!sel || !el) return false;
    sel = sel.trim();
    if (sel.includes(':checked')) {
        const base = sel.replace(':checked', '').trim();
        return (!base || matchesSelector(el, base)) && Boolean(el.checked);
    }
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

function parseHtmlToMockElements(html) {
    const top = [], stack = [];
    const tagRegex = /<(\/?[a-z0-9\-]+)([^>]*)>/gi;
    let m;
    while ((m = tagRegex.exec(html)) !== null) {
        const rawTag = m[1].toLowerCase(), attrStr = m[2];
        if (rawTag.startsWith('/')) {
            const closeName = rawTag.slice(1);
            for (let i = stack.length - 1; i >= 0; i--) {
                if (stack[i].el.tagName.toLowerCase() === closeName) {
                    const popped = stack.splice(i)[0];
                    popped.el._setInnerHtmlDirect(html.slice(popped.contentStart, m.index));
                    break;
                }
            }
            continue;
        }
        const el = createMockElement(rawTag);
        const cls = attrStr.match(/class=["']([^"']+)["']/i);
        if (cls) el.className = cls[1];
        const idm = attrStr.match(/id=["']([^"']+)["']/i);
        if (idm) {
            el.id = idm[1];
            if (globalThis.__currentElementsById) globalThis.__currentElementsById[idm[1]] = el;
        }
        const attrRe = /([a-z0-9\-]+)=["']([^"']*)["']/gi;
        let am;
        while ((am = attrRe.exec(attrStr)) !== null) {
            const k = am[1].toLowerCase(), v = decodeHtmlEntities(am[2]);
            if (k === 'class') continue;
            if (k === 'style') el.style.cssText = v;
            else if (k === 'value') el.value = v;
            else el.setAttribute(k, v);
        }
        if (/\bchecked\b/i.test(attrStr)) el.checked = true;
        if (/\bdisabled\b/i.test(attrStr)) el.disabled = true;
        if (stack.length > 0) stack[stack.length - 1].el.__children.push(el);
        else top.push(el);
        if (!VOID_TAGS.has(rawTag) && !/\/\s*$/.test(attrStr)) {
            stack.push({ el, contentStart: m.index + m[0].length });
        }
    }
    return top;
}

function createMockElement(tagName = 'div', attributes = {}) {
    const classSet = new Set();
    const listeners = {};
    const children = [];
    const dataset = {};
    const attrs = { ...attributes };
    let innerHtmlVal = '', textContentVal = '', titleVal = attributes.title || '';

    const el = {
        tagName: tagName.toUpperCase(),
        id: attributes.id || '',
        value: '',
        checked: false,
        disabled: false,
        scrollCalls: 0,
        scrollIntoView: () => { el.scrollCalls++; },
        get title() { return titleVal; },
        set title(v) { titleVal = String(v); },
        get textContent() { return textContentVal; },
        set textContent(v) { textContentVal = String(v); innerHtmlVal = String(v); children.length = 0; },
        _setInnerHtmlDirect: (v) => { innerHtmlVal = String(v); textContentVal = decodeHtmlEntities(innerHtmlVal.replace(/<[^>]*>/g, '').trim()); },
        get className() { return Array.from(classSet).join(' '); },
        set className(v) { classSet.clear(); if (v) String(v).split(/\s+/).filter(Boolean).forEach(c => classSet.add(c)); },
        get innerHTML() { return innerHtmlVal; },
        set innerHTML(v) {
            innerHtmlVal = String(v);
            textContentVal = decodeHtmlEntities(innerHtmlVal.replace(/<[^>]*>/g, '').trim());
            children.length = 0;
            if (v) parseHtmlToMockElements(v).forEach(c => children.push(c));
        },
        style: {
            display: '',
            get cssText() { return this._cssText || ''; },
            set cssText(v) {
                this._cssText = String(v);
                const dm = this._cssText.match(/\bdisplay\s*:\s*([^;]+)/i);
                if (dm) this.display = dm[1].trim();
            }
        },
        dataset,
        __listeners: listeners,
        __children: children,
        classList: {
            add: (c) => classSet.add(c),
            remove: (c) => classSet.delete(c),
            contains: (c) => classSet.has(c)
        },
        setAttribute: (name, val) => {
            attrs[name] = String(val);
            if (name === 'class' || name === 'className') el.className = String(val);
            if (name === 'title') titleVal = String(val);
            if (name.startsWith('data-')) dataset[name.slice(5)] = String(val);
            if (name === 'disabled') el.disabled = true;
            if (name === 'checked') el.checked = true;
        },
        getAttribute: (name) => (name in attrs ? attrs[name] : null),
        removeAttribute: (name) => {
            delete attrs[name];
            if (name.startsWith('data-')) delete dataset[name.slice(5)];
        },
        hasAttribute: (name) => name in attrs,
        addEventListener: (ev, fn) => {
            if (!listeners[ev]) listeners[ev] = [];
            listeners[ev].push(fn);
        },
        click: async function() {
            if (el.disabled) return;
            const ev = { type: 'click', target: el, currentTarget: el, preventDefault: () => {}, stopPropagation: () => {} };
            for (const h of (listeners['click'] || [])) await h.call(el, ev);
            if (typeof el.onclick === 'function') await el.onclick.call(el, ev);
        },
        dispatchEvent: async function(ev) {
            if (!ev.currentTarget) ev.currentTarget = el;
            for (const h of (listeners[ev.type] || [])) await h.call(el, ev);
        },
        querySelector: (sel) => findDescendants(el, splitSelectorParts(sel))[0] || null,
        querySelectorAll: (sel) => findDescendants(el, splitSelectorParts(sel)),
        appendChild: (c) => { children.push(c); }
    };
    if (attributes.class) el.className = attributes.class;
    return el;
}

function setupEnv() {
    mockLocalStorage.clear();
    mockSessionStorage.clear();
    globalThis.localStorage = mockLocalStorage;
    globalThis.sessionStorage = mockSessionStorage;

    const elementsById = {};
    globalThis.__currentElementsById = elementsById;
    const getEl = (id, tag = 'div') => {
        if (!elementsById[id]) elementsById[id] = createMockElement(tag, { id });
        return elementsById[id];
    };

    getEl('card-smart-inbox');
    const smartInboxList = getEl('smart-inbox-list');
    getEl('smart-inbox-group-banner');
    getEl('smart-inbox-filter-bar');
    const sortBar = getEl('smart-inbox-sort-bar');
    getEl('smart-inbox-bulk-actions');
    ['name', 'date', 'size'].forEach(f => {
        const b = createMockElement('button', { class: 'btn btn-secondary btn-xs smart-inbox-sort-btn', 'data-field': f });
        sortBar.appendChild(b);
    });

    getEl('section-project-folders');
    getEl('project-list-container');
    getEl('project-folders-count');
    getEl('queue-panel').className = 'hidden';
    getEl('queue-panel-overlay').className = 'hidden';
    getEl('view-empty').className = 'view-panel hidden';
    getEl('view-folder').className = 'view-panel active';
    getEl('project-processing-warning').className = 'hidden';
    getEl('folder-mode-selector');
    getEl('btn-clean-project', 'button');
    getEl('series-season-num', 'input').value = '1';

    const alerts = [];
    const confirms = [];
    const deletedProjects = [];
    let confirmResult = true;
    globalThis.alert = (msg) => alerts.push(msg);
    globalThis.confirm = (msg) => { confirms.push(msg); return confirmResult; };
    globalThis.formatBytes = (b) => `${b} B`;
    globalThis.escapeHTML = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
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
            if (parts[0] === '#project-list-container') return findDescendants(getEl('project-list-container'), parts.slice(1));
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

    globalThis.setTimeout = (fn) => { if (typeof fn === 'function') fn(); return 0; };
    globalThis.clearTimeout = () => {};
    globalThis.setInterval = () => 0;
    globalThis.clearInterval = () => {};
    const fetchCalls = [];
    globalThis.window = {
        fetch: (url, opts) => {
            fetchCalls.push({ url, opts });
            return Promise.resolve({ ok: true, json: () => Promise.resolve({ status: 'success' }) });
        },
        scrollTo: () => {},
        addEventListener: () => {}
    };
    globalThis.fetch = globalThis.window.fetch;

    let code = fs.readFileSync(appJsPath, 'utf8').replace(/import\s+[\s\S]*?from\s+['"].*?['"];?/g, '');
    code += `
        globalThis.__e3 = {
            renderQueue,
            executeSeriesWorkflow,
            configureSmartInboxButton,
            getActiveSet: () => activeProjectsProcessing,
            getStateMap: () => activeProjectJobStates,
            setSeriesState: (st) => {
                selectedShow = st.selectedShow;
                currentProject = st.currentProject || "";
                activeSeriesGroupFiles = Array.isArray(st.activeSeriesGroupFiles) ? st.activeSeriesGroupFiles : [];
                activeSeriesGroupName = st.activeSeriesGroupName || "";
            },
            getCurrentProject: () => currentProject,
            setSelectProjectSpy: (fn) => { selectProject = fn; },
            setDeleteProjectSpy: (fn) => { deleteProject = fn; },
            setStartGroupSpy: (fn) => { startSeriesGroupWorkflow = fn; },
            setHandleSmartInboxClickSpy: (fn) => { handleSmartInboxClick = fn; }
        };
    `;
    (0, eval)(code);
    globalThis.__e3.setDeleteProjectSpy((p) => deletedProjects.push(p));

    return { getEl, alerts, confirms, deletedProjects, fetchCalls, setConfirmResult: (v) => { confirmResult = v; } };
}

test('E3-AK1: renderQueue registers project_name + job.files with state priority (including leading/trailing whitespace keys), mirrors clickable status badges, blocks folder<->group duplicates, and shows ignored samples', async () => {
    const { getEl, alerts, fetchCalls } = setupEnv();
    const { renderQueue, executeSeriesWorkflow, configureSmartInboxButton, getActiveSet, getStateMap, setSeriesState, setHandleSmartInboxClickSpy } = globalThis.__e3;

    // Priority: running > pausing > cancelling > paused > queued; terminal states excluded; leading/trailing spaces preserved
    renderQueue([
        { id: '1', status: 'queued', project_name: 'ShowFolder', files: ['LooseMovie.mkv', 'GroupEp1/S01E01.mkv'] },
        { id: '2', status: 'paused', project_name: 'ShowFolder', files: ['PausedShow/S01E02.mkv'] },
        { id: '3', status: 'cancelling', project_name: 'CancelProj', files: [] },
        { id: '4', status: 'pausing', project_name: 'PausingProj', files: ['ShowFolder/S01E01.mkv'] },
        { id: '5', status: 'running', project_name: 'RunProj', files: ['RunSub/ep.mkv'] },
        { id: '6', status: 'completed', project_name: 'DoneProj', files: ['DoneFile.mkv'] },
        { id: '7', status: 'running', project_name: '', files: [' Show/episode.mkv', 'Trailing /ep2.mkv'] }
    ]);

    const active = getActiveSet();
    const states = getStateMap();
    assert.strictEqual(active.has('ShowFolder'), true);
    assert.strictEqual(active.has('LooseMovie.mkv'), true);
    assert.strictEqual(active.has('GroupEp1/S01E01.mkv'), true);
    assert.strictEqual(active.has('GroupEp1'), true);
    assert.strictEqual(active.has(' Show/episode.mkv'), true, 'Exact leading-space file key preserved');
    assert.strictEqual(active.has(' Show'), true, 'Exact leading-space top folder preserved');
    assert.strictEqual(active.has('Trailing /ep2.mkv'), true, 'Exact trailing-space file key preserved');
    assert.strictEqual(active.has('Trailing '), true, 'Exact trailing-space top folder preserved');
    assert.strictEqual(active.has('DoneProj'), false);
    assert.strictEqual(states.get('ShowFolder'), 'pausing', 'pausing beats paused and queued');
    assert.strictEqual(states.get('PausedShow'), 'paused');
    assert.strictEqual(states.get('CancelProj'), 'cancelling');
    assert.strictEqual(states.get('RunSub'), 'running');
    assert.strictEqual(states.get('LooseMovie.mkv'), 'queued');
    assert.strictEqual(states.get(' Show'), 'running');
    assert.strictEqual(states.get('Trailing '), 'running');

    // Symmetric block in executeSeriesWorkflow: folder job blocks group workflow AND group job blocks folder workflow
    fetchCalls.length = 0;
    setSeriesState({ selectedShow: { id: 's1', name: 'Show' }, activeSeriesGroupFiles: ['ShowFolder/S01E01.mkv', 'Other/S01E02.mkv'] });
    await executeSeriesWorkflow();
    assert.strictEqual(alerts.length, 1, 'isGroupWorkflow blocked when member folder is already active');
    assert.match(alerts[0], /Folgende Dateien werden bereits verarbeitet.*ShowFolder\/S01E01\.mkv/);
    assert.strictEqual(fetchCalls.length, 0, 'No /api/process call when group workflow is blocked');

    setSeriesState({ selectedShow: { id: 's1', name: 'Show' }, activeSeriesGroupFiles: [' Show/episode.mkv'] });
    await executeSeriesWorkflow();
    assert.strictEqual(alerts.length, 2, 'isGroupWorkflow blocked for project with leading whitespace');
    assert.match(alerts[1], /Folgende Dateien werden bereits verarbeitet.* Show\/episode\.mkv/);
    assert.strictEqual(fetchCalls.length, 0);

    setSeriesState({ selectedShow: { id: 's1', name: 'Show' }, activeSeriesGroupFiles: [], currentProject: 'GroupEp1' });
    await executeSeriesWorkflow();
    assert.strictEqual(alerts.length, 3, 'Folder workflow blocked when top-level folder is active via group job.files');
    assert.match(alerts[2], /Dieses Projekt wird bereits verarbeitet/);
    assert.strictEqual(fetchCalls.length, 0, 'No /api/process call when folder workflow is blocked');

    // Smart Inbox status badges for all 5 active states + leading-space folder + sample hint
    const suggestions = [
        { project: 'LooseMovie.mkv', is_dir: false, media_type: 'movie', video_count: 1, reasons: [] },
        { project: 'RunSub', is_dir: true, single_video_relpath: 'RunSub/ep.mkv', media_type: 'tv', video_count: 1, reasons: [], ignored_sample_count: 2, ignored_samples: ['sample.mkv', 'Sub/trailer-sample.mp4'] },
        { project: 'PausingProj', is_dir: true, media_type: 'tv', video_count: 2, reasons: [] },
        { project: 'PausedShow', is_dir: true, single_video_relpath: 'PausedShow/S01E02.mkv', media_type: 'tv', video_count: 1, reasons: [] },
        { project: 'CancelProj', is_dir: true, media_type: 'movie', video_count: 1, reasons: [] },
        { project: ' Show', is_dir: true, single_video_relpath: ' Show/episode.mkv', media_type: 'tv', video_count: 1, reasons: [] },
        { project: 'IdleProj', is_dir: true, media_type: 'movie', video_count: 1, reasons: [] }
    ];
    globalThis.renderSmartInboxList(suggestions, active);

    const items = globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item');
    const byProj = Object.fromEntries(items.map(it => [it.getAttribute('data-project'), it]));
    const expectedLabels = {
        'LooseMovie.mkv': ['queued', 'Eingereiht'],
        'RunSub': ['running', 'Läuft'],
        'PausingProj': ['pausing', 'Wird pausiert…'],
        'PausedShow': ['paused', 'Pausiert'],
        'CancelProj': ['cancelling', 'Wird abgebrochen…'],
        ' Show': ['running', 'Läuft']
    };
    for (const [proj, [st, label]] of Object.entries(expectedLabels)) {
        const row = byProj[proj];
        const badgeBtn = row.querySelector('.btn-select-smart');
        assert.strictEqual(badgeBtn.classList.contains('status-badge'), true);
        assert.strictEqual(badgeBtn.getAttribute('data-job-status'), st);
        assert.strictEqual(badgeBtn.textContent, label);
        assert.strictEqual(row.querySelector('.btn-delete-smart').disabled, true);
        const cb = row.querySelector('.smart-inbox-cb') || row.querySelector('.smart-inbox-movie-cb');
        if (cb) assert.strictEqual(cb.disabled, true);
    }

    // Repeated configureSmartInboxButton on the same button invokes handler exactly once per click
    const idleBtn = byProj['IdleProj'].querySelector('.btn-select-smart');
    let selectClicks = 0;
    setHandleSmartInboxClickSpy(() => { selectClicks++; });
    configureSmartInboxButton(idleBtn, 'IdleProj', false, null);
    configureSmartInboxButton(idleBtn, 'IdleProj', false, null);
    configureSmartInboxButton(idleBtn, 'IdleProj', false, null);
    await idleBtn.click();
    assert.strictEqual(selectClicks, 1, 'Repeated configureSmartInboxButton must not stack listeners');

    // Clicking status badge opens #queue-panel
    await byProj['RunSub'].querySelector('.btn-select-smart').click();
    assert.strictEqual(getEl('queue-panel').classList.contains('open'), true);
    assert.strictEqual(getEl('queue-panel').classList.contains('hidden'), false);

    // Ignored sample hint (#90 R3)
    const sampleHint = byProj['RunSub'].querySelector('.smart-inbox-sample-hint');
    assert.ok(sampleHint, 'Sample hint chip rendered');
    assert.strictEqual(sampleHint.textContent, '+2 Sample(s) ignoriert');
    assert.strictEqual(sampleHint.title, 'Ignorierte Samples: sample.mkv, Sub/trailer-sample.mp4');

    // Group row & banner symmetric disabling via updateProjectProcessingStatus
    const groupSuggestions = [
        { project: 'Dark.S01E01.mkv', suggested_query: 'Dark', is_dir: false, media_type: 'tv', video_count: 1, reasons: [] },
        { project: 'Dark.S01E02.mkv', suggested_query: 'Dark', is_dir: false, media_type: 'tv', video_count: 1, reasons: [] },
        { project: 'Dark.S02E01.mkv', suggested_query: 'Dark', is_dir: false, media_type: 'tv', video_count: 1, reasons: [] }
    ];
    renderQueue([]);
    globalThis.renderSmartInboxList(groupSuggestions, getActiveSet());
    const bannerApplyBtn = getEl('smart-inbox-group-banner').querySelector('.btn-banner-apply-group');
    assert.strictEqual(bannerApplyBtn.disabled, false);

    // Apply group to list, then activate one episode via renderQueue
    await bannerApplyBtn.click();
    const groupRow = globalThis.document.querySelector('#smart-inbox-list .smart-inbox-group-row');
    assert.ok(groupRow);
    renderQueue([{ id: 'g1', status: 'queued', project_name: 'Dark', files: ['Dark.S01E01.mkv'] }]);
    assert.strictEqual(groupRow.querySelector('.btn-select-group').disabled, true);
    const groupBadge = groupRow.querySelector('.smart-inbox-group-status-badge');
    assert.strictEqual(groupBadge.textContent, 'Eingereiht');
    const seasonBtns = groupRow.querySelectorAll('.smart-inbox-group-seasons button');
    assert.strictEqual(seasonBtns.length, 2);
    assert.strictEqual(seasonBtns[0].disabled, true);
});

test('E3-AK2: Clean sidebar without INBOX block or drag-and-drop (1a), 2s poll checkbox-lock preservation, secondary clean button, icon-only quarantine button, unescaped titles, and 11-ext regex', async () => {
    const { getEl, confirms, deletedProjects } = setupEnv();
    const { renderQueue } = globalThis.__e3;
    const appJsRaw = fs.readFileSync(appJsPath, 'utf8');
    const indexHtmlRaw = fs.readFileSync(indexHtmlPath, 'utf8');

    // (a) Sidebar INBOX block & initSidebarDragAndDrop removed (1a: Startseite -> Deine Projekte only)
    assert.strictEqual(appJsRaw.includes('initSidebarDragAndDrop'), false, 'initSidebarDragAndDrop must be removed');
    assert.strictEqual(indexHtmlRaw.includes('id="section-project-folders"'), false, 'index.html omits duplicate sidebar INBOX block');
    assert.strictEqual(indexHtmlRaw.includes('id="nav-inbox-projects"'), false, 'index.html omits #nav-inbox-projects');
    assert.ok(indexHtmlRaw.includes('id="master-btn-home"'), 'index.html keeps Startseite button');

    globalThis.renderProjectList(['ProjectA', 'ProjectB', 'ProjectC'], { ProjectA: true });
    assert.strictEqual(getEl('project-folders-count').textContent, '3');
    const sidebarItems = globalThis.document.querySelectorAll('#project-list-container .project-item');
    assert.strictEqual(sidebarItems.length, 0, 'renderProjectList does not populate sidebar project items');
    assert.strictEqual(globalThis.document.querySelectorAll('#project-list-container .project-item-delete').length, 0);

    // 2s pollQueue -> renderQueue -> updateProjectProcessingStatus preserves mutual movie/series checkbox locks
    globalThis.renderSmartInboxList([
        { project: 'SeriesEp.S01E01.mkv', is_dir: false, media_type: 'tv', video_count: 1, reasons: [] },
        { project: 'MovieItem.2024.mkv', is_dir: false, media_type: 'movie', video_count: 1, reasons: [] },
        { project: 'ActiveGroupFolder', is_dir: true, single_video_relpath: 'ActiveGroupFolder/S01E02.mkv', media_type: 'tv', video_count: 1, reasons: [] }
    ], new Set());
    const rowsByProj = Object.fromEntries(
        globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item').map(r => [r.getAttribute('data-project'), r])
    );
    const seriesRowCb = rowsByProj['SeriesEp.S01E01.mkv'].querySelector('.smart-inbox-cb');
    const movieRowCb = rowsByProj['MovieItem.2024.mkv'].querySelector('.smart-inbox-movie-cb');
    const groupMemberCb = rowsByProj['ActiveGroupFolder'].querySelector('.smart-inbox-cb');

    seriesRowCb.checked = true;
    await seriesRowCb.dispatchEvent({ type: 'change' });
    assert.strictEqual(movieRowCb.disabled, true, 'Movie checkbox locked when series checkbox selected');

    // Simulate 2s pollQueue tick with an active files[] group job on ActiveGroupFolder
    renderQueue([{ id: 'q-grp', status: 'running', project_name: '', files: ['ActiveGroupFolder/S01E02.mkv'] }]);
    assert.strictEqual(movieRowCb.disabled, true, 'Movie checkbox stays disabled across 2s renderQueue poll');
    assert.strictEqual(groupMemberCb.disabled, true, 'Group member checkbox stays disabled via isInboxProjectProcessing');

    // Clear series selection, select movie checkbox -> series checkbox stays locked across renderQueue poll
    seriesRowCb.checked = false;
    await seriesRowCb.dispatchEvent({ type: 'change' });
    movieRowCb.checked = true;
    await movieRowCb.dispatchEvent({ type: 'change' });
    renderQueue([]);
    assert.strictEqual(seriesRowCb.disabled, true, 'Series checkbox stays disabled across 2s renderQueue poll when movie selected');
    movieRowCb.checked = false;
    await movieRowCb.dispatchEvent({ type: 'change' });

    // (b) #btn-paths-clean-trigger, compact workspace paths & .btn-delete-smart
    assert.match(indexHtmlRaw, /class="btn btn-secondary btn-xs"[^>]*id="btn-paths-clean-trigger"[^>]*>Inbox &amp; Outbox aufräumen…<\/button>/);
    for (const cls of ['workspace-paths-compact', 'workspace-path-row', 'workspace-path-label', 'workspace-path-value', 'workspace-path-size']) {
        assert.ok(indexHtmlRaw.includes(cls), `index.html binds .${cls}`);
    }
    for (const id of ['inbox-path-display', 'outbox-path-display', 'inbox-size-display', 'outbox-size-display', 'btn-open-inbox', 'btn-open-outbox']) {
        assert.ok(indexHtmlRaw.includes(`id="${id}"`), `index.html preserves #${id}`);
    }

    // (c) Single-video folder with &, <, " in path has no double-escaped &amp; in title
    const specialRel = 'Tom & Jerry <1940>/S01E01 "Pilot".m4v';
    globalThis.renderSmartInboxList([{
        project: 'Tom & Jerry <1940>',
        is_dir: true,
        single_video_relpath: specialRel,
        single_video_query: 'Tom & Jerry S01E01',
        media_type: 'tv',
        video_count: 1,
        reasons: []
    }], new Set());

    const row = globalThis.document.querySelector('#smart-inbox-list .smart-inbox-item');
    assert.strictEqual(row.title, `Verarbeitet wird: ${specialRel}`);
    assert.strictEqual(row.title.includes('&amp;'), false);
    const cb = row.querySelector('.smart-inbox-cb');
    assert.strictEqual(cb.title, `Verarbeitet wird: ${specialRel}`);
    assert.strictEqual(cb.title.includes('&amp;'), false);

    const delBtn = row.querySelector('.btn-delete-smart');
    assert.strictEqual(delBtn.classList.contains('btn-secondary'), true);
    assert.strictEqual(delBtn.classList.contains('btn-xs'), true);
    assert.strictEqual(delBtn.getAttribute('aria-label'), 'In Quarantäne verschieben');
    assert.strictEqual(delBtn.title, 'In Quarantäne verschieben');
    assert.strictEqual(delBtn.textContent.includes('Quarantäne'), false, 'Icon-only button without text label');
    await delBtn.click();
    assert.strictEqual(confirms.length, 1);
    assert.deepStrictEqual(deletedProjects, ['Tom & Jerry <1940>']);

    // 11 video extensions via INBOX_VIDEO_EXT_RE (including .m4v, .ts, .m2ts, .webm, .3gp, .flv)
    for (const ext of ['.mp4', '.mkv', '.avi', '.webm', '.mov', '.m4v', '.3gp', '.ts', '.m2ts', '.flv', '.wmv']) {
        assert.strictEqual(globalThis.INBOX_VIDEO_EXT_RE.test(`video${ext}`), true, `INBOX_VIDEO_EXT_RE matches ${ext}`);
    }
    assert.strictEqual((appJsRaw.match(/\(\?:mp4\|mkv\|avi\|mov\|wmv\)/gi) || []).length, 0, 'No outdated 5-ext regex left in app.js');
});

test('E3-AK3: Filter chips + search combine with #64 sorting, 0-hit filter empty state, #82 auto-unignore on new episode, #87 sorted single-season banner start, and ?v= sync', async () => {
    const { getEl } = setupEnv();

    // Verify DOM sibling structure in index.html
    const indexHtmlRaw = fs.readFileSync(indexHtmlPath, 'utf8');
    const filterPos = indexHtmlRaw.indexOf('id="smart-inbox-filter-bar"');
    const sortPos = indexHtmlRaw.indexOf('id="smart-inbox-sort-bar"');
    assert.ok(filterPos > 0 && filterPos < sortPos, '#smart-inbox-filter-bar is placed directly above #smart-inbox-sort-bar');

    const suggestions = [
        { project: 'Alpha Movie', is_dir: true, media_type: 'movie', video_count: 1, total_size: 300, modified_at: 100, has_inefficient_codec: true, reasons: [] },
        { project: 'Beta Doku', is_dir: true, media_type: 'doku', video_count: 1, total_size: 100, modified_at: 200, has_inefficient_codec: false, reasons: [] },
        { project: 'Gamma Anime', is_dir: true, media_type: 'anime', video_count: 1, total_size: 200, modified_at: 300, has_inefficient_codec: true, reasons: [] },
        { project: 'Lost.S01E03.mkv', suggested_query: 'Lost', is_dir: false, media_type: 'tv', video_count: 1, total_size: 50, modified_at: 400, has_inefficient_codec: false, reasons: [] },
        { project: 'Lost.S01E01.mkv', suggested_query: 'Lost', is_dir: false, media_type: 'tv', video_count: 1, total_size: 50, modified_at: 410, has_inefficient_codec: false, reasons: [] },
        { project: 'Lost.S01E02.mkv', suggested_query: 'Lost', is_dir: false, media_type: 'tv', video_count: 1, total_size: 50, modified_at: 420, has_inefficient_codec: false, reasons: [] }
    ];

    // (b) #82 Banner ignore stores episodeCount and auto-unignores when a new episode arrives
    globalThis.renderSmartInboxList(suggestions, new Set());
    const banner = getEl('smart-inbox-group-banner');
    const ignoreBtn = banner.querySelector('.btn-banner-ignore-group');
    await ignoreBtn.click();
    const storedIgnore = JSON.parse(mockLocalStorage.getItem('smart-inbox-ignore-group-Lost'));
    assert.strictEqual(storedIgnore.ignored, true);
    assert.strictEqual(storedIgnore.episodeCount, 3);
    assert.strictEqual(banner.style.display, 'flex', 'Banner renders collapsed ignored section while episode count remains 3');
    assert.strictEqual(banner.querySelectorAll('.btn-banner-apply-group').length, 0, 'No open proposal while ignored');

    // Add 4th episode -> banner reappears automatically as open proposal
    const withNewEpisode = [...suggestions, { project: 'Lost.S01E04.mkv', suggested_query: 'Lost', is_dir: false, media_type: 'tv', video_count: 1, reasons: [] }];
    globalThis.renderSmartInboxList(withNewEpisode, new Set());
    assert.strictEqual(banner.querySelectorAll('.btn-banner-apply-group').length, 1, 'Open proposal reappears when episodeCount increases from 3 to 4');
    assert.strictEqual(mockLocalStorage.getItem('smart-inbox-ignore-group-Lost'), null);

    // Legacy {"ignored": true} compatibility
    mockLocalStorage.setItem('smart-inbox-ignore-group-Lost', JSON.stringify({ ignored: true }));
    globalThis.renderSmartInboxList(withNewEpisode, new Set());
    assert.strictEqual(banner.querySelectorAll('.btn-banner-apply-group').length, 0, 'Legacy {"ignored": true} entry stays compatible');
    mockLocalStorage.removeItem('smart-inbox-ignore-group-Lost');

    // (c) #87 Single-season banner immediate start sorts episodes ascending by (season, episode)
    let startedGroupArgs = null;
    globalThis.__e3.setStartGroupSpy(async (groupName, files) => { startedGroupArgs = { groupName, files }; });
    globalThis.renderSmartInboxList(suggestions, new Set());
    const applyBtn = banner.querySelector('.btn-banner-apply-group');
    await applyBtn.click();
    assert.deepStrictEqual(startedGroupArgs.files, ['Lost.S01E01.mkv', 'Lost.S01E02.mkv', 'Lost.S01E03.mkv']);

    // (a) #70 Filter chips + search + 0-hit empty state (Lost is now grouped as 1 Serien group item -> 4 total entries)
    globalThis.renderSmartInboxList(withNewEpisode, new Set());
    const filterBar = getEl('smart-inbox-filter-bar');
    const chips = filterBar.querySelectorAll('.smart-inbox-filter-chip');
    const chipByKey = Object.fromEntries(chips.map(c => [c.getAttribute('data-filter'), c]));
    assert.strictEqual(chipByKey.all.textContent, 'Alle (4)');
    assert.strictEqual(chipByKey.movie.textContent, 'Filme (1)');
    assert.strictEqual(chipByKey.tv.textContent, 'Serien (1)');
    assert.strictEqual(chipByKey.doku.textContent, 'Dokus (1)');
    assert.strictEqual(chipByKey.anime.textContent, 'Anime (1)');
    assert.strictEqual(chipByKey.h265.textContent, 'H.265 empfohlen (2)');

    await chipByKey.h265.click();
    assert.strictEqual(mockSessionStorage.getItem('smart-inbox-filter'), 'h265');
    assert.strictEqual(globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item').length, 2);

    // Combine filter with #64 sorting interaction (sort by size asc -> Gamma Anime (200) before Alpha Movie (300), then desc -> Alpha before Gamma)
    const sizeSortBtn = getEl('smart-inbox-sort-bar').querySelector('.smart-inbox-sort-btn[data-field="size"]');
    await sizeSortBtn.click();
    assert.deepStrictEqual(
        globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item').map(el => el.getAttribute('data-project')),
        ['Gamma Anime', 'Alpha Movie']
    );
    await sizeSortBtn.click();
    assert.deepStrictEqual(
        globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item').map(el => el.getAttribute('data-project')),
        ['Alpha Movie', 'Gamma Anime']
    );

    // Search input narrowing to 0 hits keeps filter & sort bars visible and renders .smart-inbox-filter-empty
    const searchInput = filterBar.querySelector('.smart-inbox-search-input');
    searchInput.value = 'nonexistent-xyz';
    await searchInput.dispatchEvent({ type: 'input' });
    assert.strictEqual(filterBar.style.display, 'flex');
    assert.strictEqual(getEl('smart-inbox-sort-bar').style.display, 'flex');
    const emptyEl = globalThis.document.querySelector('#smart-inbox-list .smart-inbox-filter-empty');
    assert.ok(emptyEl, 'Filter empty state rendered');
    assert.strictEqual(getEl('smart-inbox-list').textContent.includes('Keine verarbeitbaren'), false);

    // Reset button restores full list (3 regular items + 1 group row)
    await emptyEl.querySelector('.btn-inbox-filter-reset').click();
    assert.strictEqual(mockSessionStorage.getItem('smart-inbox-filter'), 'all');
    assert.strictEqual(searchInput.value, '');
    assert.strictEqual(globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-item').length, 3);
    assert.strictEqual(globalThis.document.querySelectorAll('#smart-inbox-list .smart-inbox-group-row').length, 1);

    // Cache-busting ?v= synchronization across index.html (app.js + style.css), app.js imports, and film_wizard.js imports
    const appVersion = indexHtmlRaw.match(/src="app\.js\?v=(\d+)"/)[1];
    const cssVersion = indexHtmlRaw.match(/href="style\.css\?v=(\d+)"/)[1];
    assert.strictEqual(cssVersion, appVersion, 'style.css?v= matches app.js?v= in index.html');
    const appJsRaw = fs.readFileSync(appJsPath, 'utf8');
    const appImports = [...appJsRaw.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
    assert.strictEqual(appImports.length, 12);
    for (const m of appImports) {
        assert.strictEqual(m[1], appVersion, 'app.js module imports match index.html app.js?v=');
    }
    const wizardRaw = fs.readFileSync(filmWizardPath, 'utf8');
    const wizImports = [...wizardRaw.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
    assert.strictEqual(wizImports.length, 3);
    for (const m of wizImports) {
        assert.strictEqual(m[1], appVersion, 'film_wizard.js imports match index.html app.js?v=');
    }
    const cssRaw = fs.readFileSync(styleCssPath, 'utf8');
    assert.ok(cssRaw.includes('#smart-inbox-filter-bar'), 'style.css defines #smart-inbox-filter-bar');
});
