import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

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
        const matches = [];
        function walk(curr) {
            if (!curr || !Array.isArray(curr.children)) return;
            for (const child of curr.children) {
                if (matchesSelector(child, first)) {
                    if (rest.length === 0) matches.push(child);
                    else matches.push(...findDescendants(child, rest));
                }
                walk(child);
            }
        }
        walk(root);
        return matches;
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
                for (let i = stack.length - 1; i > 0; i--) {
                    if (stack[i].tagName.toLowerCase() === tagName) {
                        stack.length = i;
                        break;
                    }
                }
                continue;
            }
            const el = makeElement(tagName);
            el.ownerDocument = rootEl.ownerDocument;
            const attrRegex = /([a-z0-9\-:]+)=["']([^"']*)["']/gi;
            let aMatch;
            while ((aMatch = attrRegex.exec(attrStr)) !== null) {
                const k = aMatch[1];
                const v = aMatch[2];
                if (k === 'class') el.className = v;
                else if (k === 'id') el.id = v;
                else el.setAttribute(k, v);
            }
            stack[stack.length - 1].appendChild(el);
            if (!VOID_TAGS.has(tagName) && !/\/\s*$/.test(attrStr)) stack.push(el);
        }
    }

    function collectText(el) {
        let out = (el._textParts || []).join('');
        for (const ch of el.children || []) out += collectText(ch);
        return out;
    }

    function makeElement(tagName) {
        const classes = new Set();
        const attrs = new Map();
        const listeners = {};
        const dataset = {};
        let idVal = '';
        let innerHtmlVal = '';

        const el = {
            tagName: String(tagName).toUpperCase(),
            type: '',
            value: '',
            src: '',
            alt: '',
            checked: false,
            disabled: false,
            placeholder: '',
            files: [],
            style: {},
            children: [],
            _textParts: [],
            dataset,
            ownerDocument: null,
            get id() { return idVal; },
            set id(v) {
                idVal = String(v || '');
                if (idVal) byId.set(idVal, el);
            },
            get textContent() { return collectText(el); },
            set textContent(v) {
                const str = String(v ?? '');
                innerHtmlVal = str;
                el.children.length = 0;
                el._textParts = [str];
            },
            get className() { return Array.from(classes).join(' '); },
            set className(v) {
                classes.clear();
                String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
            },
            classList: {
                add: (...names) => names.forEach((n) => n && classes.add(n)),
                remove: (...names) => names.forEach((n) => classes.delete(n)),
                contains: (n) => classes.has(n),
                toggle: (n, force) => {
                    const add = force !== undefined ? Boolean(force) : !classes.has(n);
                    if (add) classes.add(n);
                    else classes.delete(n);
                    return add;
                },
            },
            setAttribute(k, v) {
                attrs.set(k, String(v));
                if (k === 'id') el.id = String(v);
                if (k === 'src') el.src = String(v);
                if (k === 'placeholder') el.placeholder = String(v);
                if (k.startsWith('data-')) dataset[k.slice(5)] = String(v);
            },
            getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
            hasAttribute(k) { return attrs.has(k); },
            removeAttribute(k) { attrs.delete(k); },
            appendChild(child) {
                el.children.push(child);
                registerRecursive(child);
                return child;
            },
            addEventListener(type, fn) {
                listeners[type] = listeners[type] || [];
                listeners[type].push(fn);
            },
            click() {
                if (el.disabled) return;
                (listeners.click || []).forEach((fn) => fn({ type: 'click', preventDefault() {}, stopPropagation() {} }));
            },
            dispatchEvent(evt) {
                (listeners[evt.type] || []).forEach((fn) => fn(evt));
            },
            querySelectorAll(sel) { return findDescendants(el, String(sel || '').trim().split(/\s+/)); },
            querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
        };

        Object.defineProperty(el, 'innerHTML', {
            get() { return innerHtmlVal; },
            set(v) {
                innerHtmlVal = String(v ?? '');
                parseHtmlInto(el, innerHtmlVal);
            },
        });
        return el;
    }

    const doc = {
        body: null,
        createElement(tag) {
            const el = makeElement(tag);
            el.ownerDocument = doc;
            return el;
        },
        getElementById(id) { return byId.get(id) || null; },
        querySelectorAll(sel) { return doc.body ? doc.body.querySelectorAll(sel) : []; },
        querySelector(sel) { return doc.querySelectorAll(sel)[0] || null; },
        addEventListener(type, fn) {
            docListeners[type] = docListeners[type] || [];
            docListeners[type].push(fn);
        },
    };
    doc.body = doc.createElement('body');
    if (initialHtml) doc.body.innerHTML = initialHtml;
    return { doc };
}

function makeHexId(n) {
    return String(n).padStart(32, 'a');
}

function makeDokuCandidatesResponse(overrides = {}) {
    const p1 = makeHexId(1);
    const p2 = makeHexId(2);
    const b1 = makeHexId(11);
    const b2 = makeHexId(12);
    const b3 = makeHexId(13);
    return {
        tmdb_id: '',
        matched_title: '',
        matches: [],
        posters: [
            {
                id: p1,
                staged_id: p1,
                override: { mode: 'staged', id: p1 },
                url: `/api/artwork/staged/${p1}`,
                thumb_url: `/api/artwork/staged/${p1}`,
                preview_url: `/api/artwork/staged/${p1}`,
                source: 'poster_card_broadcaster',
                badge: 'Poster-Karte · Sender',
                width: 1000,
                height: 1500,
                timestamp_sec: null,
            },
            {
                id: p2,
                staged_id: p2,
                override: { mode: 'staged', id: p2 },
                url: `/api/artwork/staged/${p2}`,
                thumb_url: `/api/artwork/staged/${p2}`,
                preview_url: `/api/artwork/staged/${p2}`,
                source: 'poster_crop_broadcaster',
                badge: 'Ausschnitt · Sender',
                width: 1000,
                height: 1500,
                timestamp_sec: null,
            },
        ],
        backdrops: [
            {
                id: b1,
                staged_id: b1,
                override: { mode: 'staged', id: b1 },
                url: `/api/artwork/staged/${b1}`,
                thumb_url: `/api/artwork/staged/${b1}`,
                preview_url: `/api/artwork/staged/${b1}`,
                source: 'broadcaster_backdrop_16x9',
                badge: 'Sender · 1920×1080',
                width: 1920,
                height: 1080,
                timestamp_sec: null,
            },
            {
                id: b2,
                staged_id: b2,
                override: { mode: 'staged', id: b2 },
                url: `/api/artwork/staged/${b2}`,
                thumb_url: `/api/artwork/staged/${b2}`,
                preview_url: `/api/artwork/staged/${b2}`,
                source: 'video_scene',
                badge: 'Szene · 14:20',
                width: 1920,
                height: 1080,
                timestamp_sec: 860,
            },
            {
                id: b3,
                staged_id: b3,
                override: { mode: 'staged', id: b3 },
                url: `/api/artwork/staged/${b3}`,
                thumb_url: `/api/artwork/staged/${b3}`,
                preview_url: `/api/artwork/staged/${b3}`,
                source: 'video_scene',
                badge: 'Szene · 28:40',
                width: 1920,
                height: 1080,
                timestamp_sec: 1720,
            },
        ],
        logos: [],
        source_mode: 'doku',
        source_label: 'ZDF Mediathek & Video-Szenen',
        has_video_scenes: true,
        scene_offset: 0,
        recommended_backdrop_count: 2,
        ...overrides,
    };
}

function makeTmdbCandidatesResponse(overrides = {}) {
    return {
        tmdb_id: '555',
        matched_title: 'Unser Planet (2019)',
        matches: [{ id: '555', name: 'Unser Planet (2019)' }],
        posters: [
            {
                url: 'https://image.tmdb.org/t/p/original/tmdb_p1.jpg',
                thumb_url: 'https://image.tmdb.org/t/p/w185/tmdb_p1.jpg',
                lang: 'de',
                width: 1000,
                height: 1500,
            },
        ],
        backdrops: [
            {
                url: 'https://image.tmdb.org/t/p/original/tmdb_b1.jpg',
                thumb_url: 'https://image.tmdb.org/t/p/w300/tmdb_b1.jpg',
                lang: '',
                width: 1920,
                height: 1080,
            },
        ],
        logos: [],
        ...overrides,
    };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

test('E2-AK2 & E2-AK4 & E2-AK5: 1:1 DOM parity (index.html <-> buildWizardDom), sync ?v=144 cache-busting, and ROADMAP #108/#110', () => {
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');
    const wizJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/js/film_wizard.js'), 'utf8');
    const roadmapMd = fs.readFileSync(path.join(REPO_ROOT, 'ROADMAP.md'), 'utf8');

    // Sync ?v>=144 across index.html, 12 app.js imports, and 3 film_wizard.js imports; utilities.css?v=1 intact
    const styleVer = indexHtml.match(/href="style\.css\?v=(\d+)"/);
    const appVer = indexHtml.match(/src="app\.js\?v=(\d+)"/);
    assert.ok(styleVer && Number(styleVer[1]) >= 144);
    assert.ok(appVer && Number(appVer[1]) >= 144);
    assert.equal(styleVer[1], appVer[1]);
    assert.match(indexHtml, /href="utilities\.css\?v=1"/);
    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12);
    assert.ok(appImports.every((v) => v === appVer[1] && Number(v) >= 144));
    const wizImports = [...wizJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(wizImports.length, 3);
    assert.ok(wizImports.every((v) => v === appVer[1] && Number(v) >= 144));

    // Static DOM from index.html vs dynamic buildWizardDom()
    const modalStart = indexHtml.indexOf('<div id="modal-film-wizard"');
    const modalSnippet = indexHtml.slice(modalStart, indexHtml.indexOf('<!--', modalStart));
    const { doc: staticDoc } = createMockDom(modalSnippet);
    const { doc: dynDoc } = createMockDom();
    createFilmWizard({ document: dynDoc, fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }) });

    for (const [label, d] of [['index.html', staticDoc], ['buildWizardDom', dynDoc]]) {
        const sourceBar = d.getElementById('mw-wizard-artwork-source-bar');
        const toolbar = d.getElementById('mw-wizard-artwork-toolbar');
        const rescanBtn = d.getElementById('mw-wizard-artwork-rescan-btn');
        const localResetBtn = d.getElementById('mw-wizard-artwork-local-reset-btn');
        const actionsGroup = toolbar.querySelector('.mw-wizard-artwork-toolbar-actions');
        const attribution = d.getElementById('mw-wizard-tmdb-attribution');

        assert.ok(sourceBar, `${label}: missing #mw-wizard-artwork-source-bar`);
        assert.ok(localResetBtn, `${label}: missing #mw-wizard-artwork-local-reset-btn`);
        assert.equal(localResetBtn.classList.contains('hidden'), true, `${label}: local reset button must start hidden`);
        assert.match(localResetBtn.textContent, /↺ Sender (?:&|&amp;) Video/);

        assert.ok(actionsGroup, `${label}: missing .mw-wizard-artwork-toolbar-actions`);
        assert.ok(rescanBtn, `${label}: missing #mw-wizard-artwork-rescan-btn`);
        assert.equal(rescanBtn.classList.contains('hidden'), true, `${label}: rescan button must start hidden`);
        assert.equal(rescanBtn.textContent.trim(), '↻ Andere Szenen');
        assert.ok(actionsGroup.querySelector('#mw-wizard-artwork-rescan-btn'), `${label}: rescan btn inside actions group`);
        assert.ok(actionsGroup.querySelector('#mw-wizard-artwork-upload-input'), `${label}: upload input inside actions group`);
        assert.ok(actionsGroup.querySelector('#mw-wizard-artwork-upload-btn'), `${label}: upload btn inside actions group`);
        assert.ok(attribution, `${label}: missing #mw-wizard-tmdb-attribution`);

        // No manual MM:SS text input inside toolbar
        const toolbarInputs = toolbar.querySelectorAll('input');
        assert.equal(toolbarInputs.length, 1, `${label}: toolbar must only have file upload input (no MM:SS field)`);
        assert.equal(toolbarInputs[0].id, 'mw-wizard-artwork-upload-input');
    }

    // ROADMAP.md #108 marked done and #110 added with security sub-item
    const idx108 = roadmapMd.indexOf('## 108.');
    const idx109 = roadmapMd.indexOf('## 109.');
    const idx110 = roadmapMd.indexOf('## 110.');
    assert.ok(idx108 > 0 && idx109 > idx108 && idx110 > idx109, 'ROADMAP.md must contain ## 108, ## 109, ## 110 in order');
    const sec108 = roadmapMd.slice(idx108, idx109);
    assert.match(sec108, /- \[x\] \*\*Status:\*\* erledigt \(2026-12-09/);
    const sec110 = roadmapMd.slice(idx110);
    assert.match(sec110, /clearlogo\.png/);
    assert.match(sec110, /- \[ \] \*\*Status:\*\* Offen/);
    assert.match(sec110, /mode: "staged"/);
    assert.match(sec110, /#3/);
    assert.match(sec110, /- \[ \] Dimensions-Obergrenze \(<= 36 MP\) & Test-Fixture-Migration für manuelle Base64-Uploads in decode_and_validate_uploaded_image \(mode: "upload"\)/);
});

test('E2-AK1(c): Doku/Mediathek/local_info route to source_mode=doku without false TMDb match, while Step-1 TMDb Doku keeps numeric tmdb_id path', async () => {
    const { doc } = createMockDom();
    const candidateUrls = [];
    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url) => {
            if (url.startsWith('/api/artwork/candidates')) {
                candidateUrls.push(url);
                if (url.includes('source_mode=doku')) {
                    return { ok: true, status: 200, json: async () => makeDokuCandidatesResponse() };
                }
                return { ok: true, status: 200, json: async () => makeTmdbCandidatesResponse({ tmdb_id: '12345' }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });

    // 1. Mediathek Doku -> source_mode=doku with full parameters and empty search input placeholder
    wizard.open({ mediaType: 'doku', query: 'Alpen im Wandel', projectName: 'Alpen_Doku.mkv', autoSearch: false });
    await wizard.selectMovieInWizard(
        { id: 'mediathek_item:zdf_42', name: 'Alpen im Wandel', provider: 'mediathek', year: '2025' },
        false
    );
    wizard.goToStep(3);
    await flush();

    assert.equal(candidateUrls.length, 1);
    const params1 = new URLSearchParams(candidateUrls[0].split('?')[1]);
    assert.equal(params1.get('source_mode'), 'doku');
    assert.equal(params1.get('media_type'), 'doku');
    assert.equal(params1.get('provider'), 'mediathek');
    assert.equal(params1.get('movie_id'), 'mediathek_item:zdf_42');
    assert.equal(params1.get('project'), 'Alpen_Doku.mkv');
    assert.equal(params1.get('scene_offset'), '0');
    assert.equal(params1.get('tmdb_id'), null);
    assert.equal(doc.getElementById('mw-wizard-artwork-search-input').value, '');
    assert.equal(doc.getElementById('mw-wizard-artwork-search-input').placeholder, 'Optional auf TMDb suchen…');

    // 2. Step-1 TMDb Doku with numeric ID MUST stay on regular TMDb path (no source_mode=doku)
    await wizard.selectMovieInWizard(
        { id: '12345', name: 'Unser Planet (2019)', provider: 'tmdb' },
        false
    );
    wizard.goToStep(3);
    await flush();

    assert.equal(candidateUrls.length, 2);
    const params2 = new URLSearchParams(candidateUrls[1].split('?')[1]);
    assert.equal(params2.get('tmdb_id'), '12345');
    assert.equal(params2.get('source_mode'), null);
    assert.equal(doc.getElementById('mw-wizard-tmdb-attribution').classList.contains('hidden'), false);
    assert.equal(doc.getElementById('mw-wizard-artwork-rescan-btn').classList.contains('hidden'), true);

    // 3. Movie mode with url_mediathek: ID & empty query still invokes source_mode=doku via project/movie_id
    wizard.open({ mediaType: 'movie', query: '', projectName: 'ARTE_Film.mkv', autoSearch: false });
    await wizard.selectMovieInWizard(
        { id: 'url_mediathek:arte_99', name: '', provider: 'mediathek' },
        false
    );
    wizard.goToStep(3);
    await flush();

    assert.equal(candidateUrls.length, 3);
    const params3 = new URLSearchParams(candidateUrls[2].split('?')[1]);
    assert.equal(params3.get('source_mode'), 'doku');
    assert.equal(params3.get('movie_id'), 'url_mediathek:arte_99');
    assert.equal(params3.get('project'), 'ARTE_Film.mkv');
});

test('E2-AK1(a,b,d) & E2-AK2(c): Curated badges, primary dot, aria-label, 2-backdrop auto-preselection (✓ 1 + ✓ 2), mixed staged+upload payload, Step 4 summary & Skip', async () => {
    const { doc } = createMockDom();
    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url) => {
            if (url.startsWith('/api/artwork/candidates')) {
                return { ok: true, status: 200, json: async () => makeDokuCandidatesResponse() };
            }
            if (url.startsWith('/api/preview_process')) {
                return { ok: true, status: 200, json: async () => ({ destination: '/nas/Dokus/Alpen', renames: [], subs: [], junk: [] }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });

    wizard.open({ mediaType: 'doku', query: 'Alpen', projectName: 'Alpen.mkv', autoSearch: false });
    await wizard.selectMovieInWizard({ id: 'mediathek_item:zdf_1', name: 'Alpen', provider: 'mediathek' }, false);
    wizard.goToStep(3);
    await flush();

    // Source label & hidden TMDb attribution
    assert.equal(doc.getElementById('mw-wizard-artwork-source-info').textContent, 'Bildquelle: ZDF Mediathek & Video-Szenen');
    assert.equal(doc.getElementById('mw-wizard-tmdb-attribution').classList.contains('hidden'), true);

    // Poster tiles: curated badges, primary dot, speaking aria-label, posters[0] preselected
    const posterPanel = doc.getElementById('mw-wizard-artwork-poster');
    const posterTiles = posterPanel.querySelectorAll('.mw-wizard-artwork-tile');
    assert.equal(posterTiles.length, 2);
    assert.equal(posterTiles[0].getAttribute('aria-pressed'), 'true');
    assert.equal(posterTiles[0].getAttribute('aria-label'), 'Poster 1: Poster-Karte · Sender');
    assert.equal(posterTiles[0].querySelector('.mw-wizard-artwork-meta').textContent, 'Poster-Karte · Sender');
    assert.ok(posterTiles[0].querySelector('.mw-wizard-artwork-dot'), 'Primary broadcaster poster card has dot indicator');
    assert.equal(posterTiles[1].getAttribute('aria-pressed'), 'false');
    assert.equal(posterTiles[1].querySelector('.mw-wizard-artwork-meta').textContent, 'Ausschnitt · Sender');
    assert.equal(posterTiles[1].querySelector('.mw-wizard-artwork-dot'), null);

    // Backdrop tiles: 2 backdrops auto-preselected (✓ 1 + ✓ 2)
    const fanartPanel = doc.getElementById('mw-wizard-artwork-fanart');
    const bdTiles = fanartPanel.querySelectorAll('.mw-wizard-artwork-tile');
    assert.equal(bdTiles.length, 3);
    assert.equal(bdTiles[0].getAttribute('aria-pressed'), 'true');
    assert.equal(bdTiles[0].querySelector('.mw-wizard-artwork-check').textContent, '✓ 1');
    assert.equal(bdTiles[0].querySelector('.mw-wizard-artwork-meta').textContent, 'Sender · 1920×1080');
    assert.ok(bdTiles[0].querySelector('.mw-wizard-artwork-dot'));
    assert.equal(bdTiles[1].getAttribute('aria-pressed'), 'true');
    assert.equal(bdTiles[1].querySelector('.mw-wizard-artwork-check').textContent, '✓ 2');
    assert.equal(bdTiles[1].querySelector('.mw-wizard-artwork-meta').textContent, 'Szene · 14:20');
    assert.equal(bdTiles[1].getAttribute('aria-label'), 'Hintergrundbild 2: Szene · 14:20');
    assert.equal(bdTiles[2].getAttribute('aria-pressed'), 'false');

    // Empty logo panel uses source-neutral Doku message
    const logoPanel = doc.getElementById('mw-wizard-artwork-logo');
    assert.match(logoPanel.textContent, /Kein Logo in Sender- oder Videodaten verfügbar\./);

    // Preselection transmitted to /api/process without any manual click
    assert.deepEqual(wizard.buildMovieBasePayload().artwork_overrides, {
        poster: { mode: 'staged', id: makeHexId(1) },
        backdrop: {
            mode: 'multi',
            items: [
                { mode: 'staged', id: makeHexId(11) },
                { mode: 'staged', id: makeHexId(12) },
            ],
        },
        logo: { mode: 'auto' },
    });

    // Step 4 summary is source-neutral (not "TMDb-Vorauswahl")
    wizard.goToStep(4);
    await flush();
    const step4TextPre = doc.getElementById('mw-wizard-step-4').textContent;
    assert.match(step4TextPre, /Sender-\/Video-Vorauswahl · Hintergrundbild: 2 Bilder/);
    assert.doesNotMatch(step4TextPre, /TMDb-Vorauswahl/);

    // Go back to Step 3, switch poster to 2nd candidate (Ausschnitt), add custom upload to backdrop -> mixed staged+upload multi
    wizard.goToStep(3);
    posterTiles[1].click();
    assert.equal(wizard.getArtworkState().poster.selectedStagedId, makeHexId(2));
    assert.equal(wizard.setCustomArtworkUpload('backdrop', VALID_PNG_DATA_URL, 'eigenes-bg.png'), true);

    assert.deepEqual(wizard.buildMovieBasePayload().artwork_overrides, {
        poster: { mode: 'staged', id: makeHexId(2) },
        backdrop: {
            mode: 'multi',
            items: [
                { mode: 'staged', id: makeHexId(11) },
                { mode: 'staged', id: makeHexId(12) },
                { mode: 'upload', data_url: VALID_PNG_DATA_URL },
            ],
        },
        logo: { mode: 'auto' },
    });

    wizard.goToStep(4);
    await flush();
    const step4TextExplicit = doc.getElementById('mw-wizard-step-4').textContent;
    assert.match(step4TextExplicit, /Poster: Sender-\/Video-Auswahl/);
    assert.match(step4TextExplicit, /Hintergrundbild: 3 Bilder/);

    // Clicking Skip in Step 3 omits artwork_overrides
    wizard.goToStep(3);
    doc.getElementById('mw-wizard-btn-skip').click();
    assert.equal(wizard.getCurrentStep(), 4);
    assert.equal(wizard.buildMovieBasePayload().artwork_overrides, undefined);

    // Single-select staged poster toggle-off sets mode="none"; recommended_backdrop_count=1 selects single backdrop with "✓"
    wizard.goToStep(3);
    const singlePoster = doc.getElementById('mw-wizard-artwork-poster').querySelectorAll('.mw-wizard-artwork-tile')[1];
    singlePoster.click();
    assert.equal(wizard.getArtworkState().poster.mode, 'none');

    const { doc: docSingle } = createMockDom();
    const wizSingle = createFilmWizard({
        document: docSingle,
        fetch: async (url) => {
            if (url.startsWith('/api/artwork/candidates')) {
                return { ok: true, status: 200, json: async () => makeDokuCandidatesResponse({ recommended_backdrop_count: 1 }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });
    wizSingle.open({ mediaType: 'movie', query: '', projectName: 'LocalDoku.mkv', autoSearch: false });
    await wizSingle.selectMovieInWizard({ id: 'local_info', name: 'Lokale Doku', provider: 'local_info' }, false);
    wizSingle.goToStep(3);
    await flush();
    assert.equal(wizSingle.getArtworkState().backdrop.mode, 'staged');
    assert.equal(wizSingle.getArtworkState().backdrop.selectedCount, 1);
    const singleBdTile = docSingle.getElementById('mw-wizard-artwork-fanart').querySelectorAll('.mw-wizard-artwork-tile')[0];
    assert.equal(singleBdTile.querySelector('.mw-wizard-artwork-check').textContent, '✓');

    // Regression: recommended_backdrop_count > 2 (e.g. 3) with >= 3 backdrops still preselects strictly the first 2
    const { doc: docCap } = createMockDom();
    const wizCap = createFilmWizard({
        document: docCap,
        fetch: async (url) => {
            if (url.startsWith('/api/artwork/candidates')) {
                return { ok: true, status: 200, json: async () => makeDokuCandidatesResponse({ recommended_backdrop_count: 3 }) };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });
    wizCap.open({ mediaType: 'doku', query: 'Alpen', projectName: 'Alpen.mkv', autoSearch: false });
    await wizCap.selectMovieInWizard({ id: 'mediathek_item:zdf_cap', name: 'Alpen', provider: 'mediathek' }, false);
    wizCap.goToStep(3);
    await flush();
    assert.equal(wizCap.getArtworkState().backdrop.mode, 'multi');
    assert.equal(wizCap.getArtworkState().backdrop.selectedCount, 2);
    const capBdTiles = docCap.getElementById('mw-wizard-artwork-fanart').querySelectorAll('.mw-wizard-artwork-tile');
    assert.equal(capBdTiles.length, 3);
    assert.equal(capBdTiles[0].getAttribute('aria-pressed'), 'true');
    assert.equal(capBdTiles[0].querySelector('.mw-wizard-artwork-check').textContent, '✓ 1');
    assert.equal(capBdTiles[1].getAttribute('aria-pressed'), 'true');
    assert.equal(capBdTiles[1].querySelector('.mw-wizard-artwork-check').textContent, '✓ 2');
    assert.equal(capBdTiles[2].getAttribute('aria-pressed'), 'false');
    assert.deepEqual(wizCap.buildMovieBasePayload().artwork_overrides.backdrop, {
        mode: 'multi',
        items: [
            { mode: 'staged', id: makeHexId(11) },
            { mode: 'staged', id: makeHexId(12) },
        ],
    });
});

test('E2-AK2(a,b): ↻ Andere Szenen rotates scene_offset 0..4..0, disables while loading, hides without projectName; manual TMDb search + ↺ Sender & Video roundtrip', async () => {
    const { doc } = createMockDom();
    const calls = [];
    let holdNextFetch = false;
    let releaseFetch = null;

    const wizard = createFilmWizard({
        document: doc,
        fetch: (url) => {
            if (url.startsWith('/api/artwork/candidates')) {
                calls.push(url);
                const params = new URLSearchParams(url.split('?')[1]);
                const makeResp = () => {
                    if (params.get('source_mode') === 'doku') {
                        const off = Number(params.get('scene_offset') || 0);
                        const sceneId = makeHexId(20 + off);
                        return {
                            ok: true,
                            status: 200,
                            json: async () => makeDokuCandidatesResponse({
                                scene_offset: off,
                                backdrops: [
                                    makeDokuCandidatesResponse().backdrops[0],
                                    {
                                        id: sceneId,
                                        staged_id: sceneId,
                                        override: { mode: 'staged', id: sceneId },
                                        url: `/api/artwork/staged/${sceneId}`,
                                        thumb_url: `/api/artwork/staged/${sceneId}`,
                                        source: 'video_scene',
                                        badge: `Szene · Offset ${off}`,
                                        width: 1920,
                                        height: 1080,
                                    },
                                ],
                            }),
                        };
                    }
                    return { ok: true, status: 200, json: async () => makeTmdbCandidatesResponse() };
                };
                if (holdNextFetch) {
                    holdNextFetch = false;
                    return new Promise((resolve) => {
                        releaseFetch = () => resolve(makeResp());
                    });
                }
                return Promise.resolve(makeResp());
            }
            return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
        },
    });

    // Without projectName -> rescan button stays hidden
    wizard.open({ mediaType: 'doku', query: 'Nordsee', projectName: '', autoSearch: false });
    await wizard.selectMovieInWizard({ id: 'mediathek_item:ndr_1', name: 'Nordsee', provider: 'mediathek' }, false);
    wizard.goToStep(3);
    await flush();
    const rescanBtn = doc.getElementById('mw-wizard-artwork-rescan-btn');
    assert.equal(rescanBtn.classList.contains('hidden'), true);

    // With projectName -> rescan button visible & rotates offset 0 -> 1 -> 2 -> 3 -> 4 -> 0
    wizard.open({ mediaType: 'doku', query: 'Nordsee', projectName: 'Nordsee.mkv', autoSearch: false });
    await wizard.selectMovieInWizard({ id: 'mediathek_item:ndr_1', name: 'Nordsee', provider: 'mediathek' }, false);
    wizard.goToStep(3);
    await flush();
    assert.equal(rescanBtn.classList.contains('hidden'), false);
    assert.equal(rescanBtn.disabled, false);

    // Verify disabled state while loading
    holdNextFetch = true;
    rescanBtn.click();
    assert.equal(rescanBtn.disabled, true, 'Rescan button must be disabled during loading');
    assert.equal(doc.getElementById('mw-wizard-artwork-source-info').textContent, 'Sender- & Video-Bilder werden geladen…');
    releaseFetch();
    await flush();
    assert.equal(rescanBtn.disabled, false);

    // Click 4 more times to complete full cycle 1 -> 2 -> 3 -> 4 -> 0
    for (let i = 0; i < 4; i++) {
        rescanBtn.click();
        await flush();
    }
    const offsets = calls.slice(-6).map((u) => new URLSearchParams(u.split('?')[1]).get('scene_offset'));
    assert.deepEqual(offsets, ['0', '1', '2', '3', '4', '0']);

    // Manual TMDb search in Step 3 shows ↺ Sender & Video + TMDb attribution and hides ↻ Andere Szenen
    const searchInput = doc.getElementById('mw-wizard-artwork-search-input');
    const searchBtn = doc.getElementById('mw-wizard-artwork-search-btn');
    const localResetBtn = doc.getElementById('mw-wizard-artwork-local-reset-btn');
    const tmdbAttr = doc.getElementById('mw-wizard-tmdb-attribution');

    assert.equal(localResetBtn.classList.contains('hidden'), true);
    assert.equal(tmdbAttr.classList.contains('hidden'), true);

    searchInput.value = 'Unser Planet';
    searchBtn.click();
    await flush();

    const tmdbCallParams = new URLSearchParams(calls[calls.length - 1].split('?')[1]);
    assert.equal(tmdbCallParams.get('query'), 'Unser Planet');
    assert.equal(tmdbCallParams.get('source_mode'), null);
    assert.equal(localResetBtn.classList.contains('hidden'), false);
    assert.equal(tmdbAttr.classList.contains('hidden'), false);
    assert.equal(rescanBtn.classList.contains('hidden'), true);

    // 1-click return via ↺ Sender & Video restores source_mode=doku, clears input, hides attribution & reset btn
    localResetBtn.click();
    await flush();

    const resetCallParams = new URLSearchParams(calls[calls.length - 1].split('?')[1]);
    assert.equal(resetCallParams.get('source_mode'), 'doku');
    assert.equal(searchInput.value, '');
    assert.equal(localResetBtn.classList.contains('hidden'), true);
    assert.equal(tmdbAttr.classList.contains('hidden'), true);
    assert.equal(rescanBtn.classList.contains('hidden'), false);
});

test('E2-AK1(d)/E2-AK4: ↻ Andere Szenen cleans up orphaned explicit staged selections (sole disappearing scene & mixed broadcaster + scene + upload)', async () => {
    const { doc } = createMockDom();
    const broadcasterPosterId = makeHexId(1);
    const broadcasterBdId = makeHexId(11);
    const scenePosterFor = (off) => makeHexId(40 + off);
    const sceneBdFor = (off) => makeHexId(50 + off);

    const wizard = createFilmWizard({
        document: doc,
        fetch: async (url) => {
            if (url.startsWith('/api/artwork/candidates')) {
                const off = Number(new URLSearchParams(url.split('?')[1]).get('scene_offset') || 0);
                const pScene = scenePosterFor(off);
                const bScene = sceneBdFor(off);
                return {
                    ok: true,
                    status: 200,
                    json: async () => makeDokuCandidatesResponse({
                        scene_offset: off,
                        posters: [
                            {
                                id: pScene,
                                staged_id: pScene,
                                override: { mode: 'staged', id: pScene },
                                url: `/api/artwork/staged/${pScene}`,
                                thumb_url: `/api/artwork/staged/${pScene}`,
                                source: 'poster_card_scene',
                                badge: `Poster-Karte · 0${off + 1}:10`,
                                width: 1000,
                                height: 1500,
                            },
                            {
                                id: broadcasterPosterId,
                                staged_id: broadcasterPosterId,
                                override: { mode: 'staged', id: broadcasterPosterId },
                                url: `/api/artwork/staged/${broadcasterPosterId}`,
                                thumb_url: `/api/artwork/staged/${broadcasterPosterId}`,
                                source: 'poster_crop_broadcaster',
                                badge: 'Ausschnitt · Sender',
                                width: 1000,
                                height: 1500,
                            },
                        ],
                        backdrops: [
                            {
                                id: broadcasterBdId,
                                staged_id: broadcasterBdId,
                                override: { mode: 'staged', id: broadcasterBdId },
                                url: `/api/artwork/staged/${broadcasterBdId}`,
                                thumb_url: `/api/artwork/staged/${broadcasterBdId}`,
                                source: 'broadcaster_backdrop_16x9',
                                badge: 'Sender · 1920×1080',
                                width: 1920,
                                height: 1080,
                            },
                            {
                                id: bScene,
                                staged_id: bScene,
                                override: { mode: 'staged', id: bScene },
                                url: `/api/artwork/staged/${bScene}`,
                                thumb_url: `/api/artwork/staged/${bScene}`,
                                source: 'video_scene',
                                badge: `Szene · 0${off + 1}:10`,
                                width: 1920,
                                height: 1080,
                            },
                        ],
                    }),
                };
            }
            return { ok: true, status: 200, json: async () => ({}) };
        },
    });

    wizard.open({ mediaType: 'doku', query: 'Wattenmeer', projectName: 'Wattenmeer.mkv', autoSearch: false });
    await wizard.selectMovieInWizard({ id: 'mediathek_item:ndr_9', name: 'Wattenmeer', provider: 'mediathek' }, false);
    wizard.goToStep(3);
    await flush();

    const rescanBtn = doc.getElementById('mw-wizard-artwork-rescan-btn');

    // Case 1: Explicitly select ONLY disappearing scene candidates (poster = scenePosterFor(0), backdrop = only sceneBdFor(0))
    const initialPosterTiles = doc.getElementById('mw-wizard-artwork-poster').querySelectorAll('.mw-wizard-artwork-tile');
    initialPosterTiles[1].click(); // switch to broadcaster poster
    initialPosterTiles[0].click(); // explicitly select scenePosterFor(0)
    const initialBdTiles = doc.getElementById('mw-wizard-artwork-fanart').querySelectorAll('.mw-wizard-artwork-tile');
    initialBdTiles[0].click(); // toggle off broadcasterBdId, leaving ONLY sceneBdFor(0) as explicit selection

    assert.equal(wizard.getArtworkState().poster.explicit, true);
    assert.equal(wizard.getArtworkState().poster.selectedStagedId, scenePosterFor(0));
    assert.equal(wizard.getArtworkState().backdrop.explicit, true);
    assert.equal(wizard.getArtworkState().backdrop.mode, 'staged');
    assert.equal(wizard.getArtworkState().backdrop.selectedStagedId, sceneBdFor(0));

    // Rotate scenes 0 -> 1: old scene IDs disappear and must NOT linger in state or payload
    rescanBtn.click();
    await flush();

    const stateAfterSole = wizard.getArtworkState();
    const payloadAfterSole = wizard.buildMovieBasePayload().artwork_overrides;
    assert.equal(stateAfterSole.poster.selectedStagedId, scenePosterFor(1));
    assert.notEqual(payloadAfterSole.poster.id, scenePosterFor(0));
    assert.equal(payloadAfterSole.poster.id, scenePosterFor(1));
    assert.equal(stateAfterSole.backdrop.mode, 'multi');
    assert.deepEqual(
        stateAfterSole.backdrop.selectedItems.map((it) => it.id),
        [broadcasterBdId, sceneBdFor(1)]
    );
    assert.deepEqual(payloadAfterSole.backdrop, {
        mode: 'multi',
        items: [
            { mode: 'staged', id: broadcasterBdId },
            { mode: 'staged', id: sceneBdFor(1) },
        ],
    });
    assert.equal(JSON.stringify(payloadAfterSole).includes(sceneBdFor(0)), false);
    assert.equal(JSON.stringify(payloadAfterSole).includes(scenePosterFor(0)), false);

    // Case 2: Mixed explicit selection: surviving broadcaster + disappearing scene (offset 1) + custom upload
    assert.equal(wizard.setCustomArtworkUpload('backdrop', VALID_PNG_DATA_URL, 'eigenes.png'), true);
    assert.deepEqual(wizard.buildMovieBasePayload().artwork_overrides.backdrop, {
        mode: 'multi',
        items: [
            { mode: 'staged', id: broadcasterBdId },
            { mode: 'staged', id: sceneBdFor(1) },
            { mode: 'upload', data_url: VALID_PNG_DATA_URL },
        ],
    });

    // Rotate scenes 1 -> 2: broadcasterBdId + upload MUST survive, orphaned sceneBdFor(1) MUST be pruned
    rescanBtn.click();
    await flush();

    const stateAfterMixed = wizard.getArtworkState();
    const payloadAfterMixed = wizard.buildMovieBasePayload().artwork_overrides;
    assert.equal(stateAfterMixed.backdrop.mode, 'multi');
    assert.equal(stateAfterMixed.backdrop.selectedItems.length, 2);
    assert.deepEqual(payloadAfterMixed.backdrop, {
        mode: 'multi',
        items: [
            { mode: 'staged', id: broadcasterBdId },
            { mode: 'upload', data_url: VALID_PNG_DATA_URL },
        ],
    });
    assert.equal(JSON.stringify(payloadAfterMixed).includes(sceneBdFor(1)), false);

    // Case 3: Mixed explicit selection of ONLY disappearing scene (offset 2) + custom upload
    // Note: tile[0] is the custom upload tile, tile[1] is broadcasterBdId, tile[2] is sceneBdFor(2)
    doc.getElementById('mw-wizard-artwork-fanart').querySelectorAll('.mw-wizard-artwork-tile')[1].click(); // toggle off broadcasterBdId
    doc.getElementById('mw-wizard-artwork-fanart').querySelectorAll('.mw-wizard-artwork-tile')[2].click(); // add sceneBdFor(2) alongside upload
    assert.deepEqual(wizard.buildMovieBasePayload().artwork_overrides.backdrop, {
        mode: 'multi',
        items: [
            { mode: 'upload', data_url: VALID_PNG_DATA_URL },
            { mode: 'staged', id: sceneBdFor(2) },
        ],
    });

    // Rotate scenes 2 -> 3: sceneBdFor(2) disappears, custom upload remains cleanly as single upload
    rescanBtn.click();
    await flush();

    const payloadAfterUploadOnly = wizard.buildMovieBasePayload().artwork_overrides;
    assert.deepEqual(payloadAfterUploadOnly.backdrop, {
        mode: 'upload',
        data_url: VALID_PNG_DATA_URL,
    });
    assert.equal(JSON.stringify(payloadAfterUploadOnly).includes(sceneBdFor(2)), false);
});

test('E2-AK1(c)/E2-AK4: AbortController & stale-response guard protect superseded fetches, queue switches, project switches, mediaType switches, and close', async () => {
    const { doc } = createMockDom();
    const pending = [];

    const makeRespFor = (posterId, bd1Id, bd2Id, label) => ({
        ok: true,
        status: 200,
        json: async () => makeDokuCandidatesResponse({
            source_label: label,
            posters: [
                {
                    id: posterId,
                    staged_id: posterId,
                    override: { mode: 'staged', id: posterId },
                    url: `/api/artwork/staged/${posterId}`,
                    thumb_url: `/api/artwork/staged/${posterId}`,
                    source: 'poster_card_broadcaster',
                    badge: `Poster · ${label}`,
                    width: 1000,
                    height: 1500,
                },
            ],
            backdrops: [
                {
                    id: bd1Id,
                    staged_id: bd1Id,
                    override: { mode: 'staged', id: bd1Id },
                    url: `/api/artwork/staged/${bd1Id}`,
                    thumb_url: `/api/artwork/staged/${bd1Id}`,
                    source: 'broadcaster_backdrop_16x9',
                    badge: `Sender · ${label}`,
                    width: 1920,
                    height: 1080,
                },
                {
                    id: bd2Id,
                    staged_id: bd2Id,
                    override: { mode: 'staged', id: bd2Id },
                    url: `/api/artwork/staged/${bd2Id}`,
                    thumb_url: `/api/artwork/staged/${bd2Id}`,
                    source: 'video_scene',
                    badge: `Szene · ${label}`,
                    width: 1920,
                    height: 1080,
                },
            ],
        }),
    });

    // Note: fetch intentionally does NOT auto-reject on signal abort so we can explicitly simulate
    // late-arriving stale responses and verify they never overwrite the active project's state.
    const wizard = createFilmWizard({
        document: doc,
        fetch: (url, opts = {}) => {
            if (url.startsWith('/api/artwork/candidates')) {
                const entry = { url, signal: opts.signal || null, resolve: null, reject: null };
                const promise = new Promise((resolve, reject) => {
                    entry.resolve = resolve;
                    entry.reject = reject;
                });
                pending.push(entry);
                return promise;
            }
            return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
        },
    });

    const rescanBtn = doc.getElementById('mw-wizard-artwork-rescan-btn');
    const sourceInfo = doc.getElementById('mw-wizard-artwork-source-info');

    // 1) Queue switch while Step 3 request is in-flight + late response from Queue Item 1
    wizard.open({
        mediaType: 'doku',
        autoSearch: false,
        queue: [
            { projectName: 'QueueA.mkv', query: 'Queue A', mediaType: 'doku', codecChecked: true, hasInefficientCodec: false },
            { projectName: 'QueueB.mkv', query: 'Queue B', mediaType: 'doku', codecChecked: true, hasInefficientCodec: false },
        ],
    });
    await wizard.selectMovieInWizard({ id: 'mediathek_item:q_a', name: 'Queue A', provider: 'mediathek' }, false);
    wizard.goToStep(3);

    assert.equal(pending.length, 1);
    assert.ok(pending[0].signal, 'fetch must receive an AbortSignal');
    assert.equal(pending[0].signal.aborted, false);
    assert.equal(rescanBtn.disabled, true);

    // Switch to Queue Item 2 before Queue Item 1 finishes
    assert.equal(wizard.skipQueueMovie(), true);
    assert.equal(pending[0].signal.aborted, true, 'Queue switch must abort previous in-flight artwork request');
    assert.equal(wizard.getQueueState().index, 1);

    await wizard.selectMovieInWizard({ id: 'mediathek_item:q_b', name: 'Queue B', provider: 'mediathek' }, false);
    wizard.goToStep(3);
    assert.equal(pending.length, 2);
    assert.equal(pending[1].signal.aborted, false);
    assert.equal(rescanBtn.disabled, true);
    assert.equal(sourceInfo.textContent, 'Sender- & Video-Bilder werden geladen…');

    // Stale Queue-A response arrives late while Queue-B is still loading -> must NOT clear loading or inject Queue-A candidates
    pending[0].resolve(makeRespFor(makeHexId(61), makeHexId(62), makeHexId(63), 'Queue A'));
    await flush();
    assert.equal(rescanBtn.disabled, true, 'Late stale response must not clear loading state of active queue item');
    assert.equal(sourceInfo.textContent, 'Sender- & Video-Bilder werden geladen…');
    assert.equal(wizard.getArtworkState().poster.candidatesCount, 0);
    assert.equal(wizard.getArtworkState().poster.selectedStagedId, '');

    // Queue-B response resolves cleanly
    pending[1].resolve(makeRespFor(makeHexId(71), makeHexId(72), makeHexId(73), 'Queue B'));
    await flush();
    assert.equal(rescanBtn.disabled, false);
    assert.equal(sourceInfo.textContent, 'Bildquelle: Queue B');
    assert.equal(wizard.getArtworkState().poster.selectedStagedId, makeHexId(71));
    assert.deepEqual(wizard.buildMovieBasePayload().artwork_overrides.backdrop.items.map((it) => it.id), [makeHexId(72), makeHexId(73)]);

    // 2) Superseding an in-flight request with a newer request (e.g. rescan followed by manual TMDb search)
    rescanBtn.click(); // starts pending[2]
    assert.equal(pending.length, 3);
    assert.equal(pending[2].signal.aborted, false);
    assert.equal(rescanBtn.disabled, true);

    const searchInput = doc.getElementById('mw-wizard-artwork-search-input');
    searchInput.value = 'Neuer TMDb Titel';
    doc.getElementById('mw-wizard-artwork-search-btn').click(); // supersedes pending[2] with pending[3]
    assert.equal(pending[2].signal.aborted, true, 'New candidates request must abort superseded in-flight request');
    assert.equal(pending.length, 4);
    assert.equal(pending[3].signal.aborted, false);

    // Late resolution of superseded rescan request pending[2] must not overwrite TMDb loading/selection
    pending[2].resolve(makeRespFor(makeHexId(81), makeHexId(82), makeHexId(83), 'Stale Rescan'));
    await flush();
    assert.notEqual(wizard.getArtworkState().poster.selectedStagedId, makeHexId(81));

    // 3) Project switch via open() while pending[3] is in-flight + late response arriving AFTER new project loaded
    wizard.open({ mediaType: 'doku', query: 'Projekt C', projectName: 'ProjektC.mkv', autoSearch: false });
    assert.equal(pending[3].signal.aborted, true, 'Project switch via open() must abort previous in-flight request');
    await wizard.selectMovieInWizard({ id: 'mediathek_item:proj_c', name: 'Projekt C', provider: 'mediathek' }, false);
    wizard.goToStep(3);
    assert.equal(pending.length, 5);
    assert.equal(pending[4].signal.aborted, false);

    pending[4].resolve(makeRespFor(makeHexId(91), makeHexId(92), makeHexId(93), 'Projekt C'));
    await flush();
    assert.equal(wizard.getArtworkState().poster.selectedStagedId, makeHexId(91));

    // Late response from old request pending[3] arrives AFTER Projekt C finished -> must not overwrite Projekt C
    pending[3].resolve({ ok: true, status: 200, json: async () => makeTmdbCandidatesResponse() });
    await flush();
    assert.equal(sourceInfo.textContent, 'Bildquelle: Projekt C');
    assert.equal(wizard.getArtworkState().poster.selectedStagedId, makeHexId(91));
    assert.deepEqual(wizard.buildMovieBasePayload().artwork_overrides.backdrop.items.map((it) => it.id), [makeHexId(92), makeHexId(93)]);

    // 4) Switching mediaType while on Step 3 aborts in-flight request and immediately starts replacement request
    rescanBtn.click(); // pending[5]
    assert.equal(pending.length, 6);
    assert.equal(pending[5].signal.aborted, false);

    wizard.setMediaType('movie', { fromUser: true });
    assert.equal(pending[5].signal.aborted, true, 'Switching mediaType must abort previous in-flight artwork request');
    assert.equal(pending.length, 7);
    assert.equal(pending[6].signal.aborted, false);

    // 5) Closing wizard aborts active request silently without setting an error state
    wizard.close({ force: true });
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    pending[6].reject(abortErr);
    await flush();
    assert.equal(pending[6].signal.aborted, true, 'Closing wizard must abort in-flight artwork request');
    assert.equal(doc.getElementById('mw-wizard-artwork-poster').querySelector('.mw-wizard-artwork-retry-btn'), null);
});

test('E2-AK3: 5-theme WCAG AA contrast (>= 4.5:1 text, >= 3.0:1 focus/selection ring), CLS-free 2px border, and intact E4 no-hex zone', () => {
    const styleCss = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/style.css'), 'utf8');

    // New #108 block is placed strictly after E4 hex-free zone
    const e4Start = styleCss.indexOf('.mw-wizard-search-item-main');
    const e4End = styleCss.indexOf('@media (max-width: 700px)', e4Start);
    assert.ok(e4Start > 0 && e4End > e4Start);
    const e4Block = styleCss.slice(e4Start, e4End);
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(e4Block), false);
    const block108Start = styleCss.indexOf('ROADMAP #108 E2');
    assert.ok(block108Start > e4End, '#108 CSS rules must come after E4 block');

    // Parse CSS custom properties & cascaded rules cleanly
    const cleanCss = styleCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const parseVars = (sel) => {
        const re = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([\\s\\S]*?)\\}`, 'g');
        const out = {};
        let m;
        while ((m = re.exec(cleanCss)) !== null) {
            for (const line of m[1].split(';')) {
                const vm = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*(.+?)\s*$/i);
                if (vm) out[vm[1]] = vm[2];
            }
        }
        return out;
    };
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
        do {
            prev = s;
            s = s.replace(/var\((--[a-z0-9-]+)(?:,\s*([^)]+))?\)/g, (_, k, fb) => vars[k] ?? fb ?? '');
        } while (s !== prev);
        if (s.startsWith('#')) {
            const h = s.slice(1);
            const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
            return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16), 1];
        }
        const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        assert.ok(m, `Unparseable CSS color: ${raw} -> ${s}`);
        return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
    };
    const lum = ([r, g, b]) => [r, g, b]
        .map((c) => {
            const x = c / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        })
        .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a, b) => {
        const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (l1 + 0.05) / (l2 + 0.05);
    };

    const tabActive = parseRuleProps('.mw-wizard-tab.active');
    const checkBadge = parseRuleProps('.mw-wizard-artwork-check');
    const tileSelected = parseRuleProps('.mw-wizard-artwork-tile.selected');
    const tileFocus = parseRuleProps('.mw-wizard-artwork-tile:focus-visible');
    const metaBadge = parseRuleProps('.mw-wizard-artwork-meta');

    // CLS-free 2px border & removed inset stripe & crisp meta opacity
    assert.equal(tileSelected['border-width'], '2px', 'Selected tile must keep constant 2px border width (no CLS)');
    assert.equal(tabActive['box-shadow'], 'none', 'Active tab must clear legacy inset bottom bar');
    assert.equal(metaBadge.opacity, '1', 'Artwork meta badge must have opacity: 1');
    assert.equal(metaBadge['font-variant-numeric'], 'tabular-nums');
    assert.equal(checkBadge['font-variant-numeric'], 'tabular-nums');

    const rootVars = parseVars(':root');
    const themes = [
        'theme-deep-space',
        'theme-nordic-slate',
        'theme-amber-warmth',
        'theme-apple-black',
        'theme-superfood-light',
    ];
    for (const theme of themes) {
        const vars = { ...rootVars, ...parseVars(`body.${theme}`) };
        const bgBase = parseColor(vars['--bg-base'], vars);
        const bgSurface = parseColor(vars['--bg-surface'], vars);

        // .mw-wizard-tab.active & .mw-wizard-artwork-check text contrast >= 4.5:1
        const tabBg = parseColor(tabActive.background, vars);
        const tabFg = parseColor(tabActive.color, vars);
        assert.ok(contrast(tabFg, tabBg) >= 4.5, `${theme}: .mw-wizard-tab.active contrast < 4.5 (${contrast(tabFg, tabBg).toFixed(2)})`);

        const checkBg = parseColor(checkBadge.background, vars);
        const checkFg = parseColor(checkBadge.color, vars);
        assert.ok(contrast(checkFg, checkBg) >= 4.5, `${theme}: .mw-wizard-artwork-check contrast < 4.5 (${contrast(checkFg, checkBg).toFixed(2)})`);

        // .mw-wizard-artwork-tile.selected border & :focus-visible outline >= 3.0:1 vs --bg-surface
        const selBorder = parseColor(tileSelected['border-color'], vars);
        assert.ok(contrast(selBorder, bgSurface) >= 3.0, `${theme}: selected tile ring contrast < 3.0 (${contrast(selBorder, bgSurface).toFixed(2)})`);

        const focusColor = parseColor(tileFocus.outline.replace(/^\s*[\d.]+px\s+solid\s+/i, ''), vars);
        assert.ok(contrast(focusColor, bgSurface) >= 3.0, `${theme}: focus ring contrast < 3.0 (${contrast(focusColor, bgSurface).toFixed(2)})`);

        // .mw-wizard-artwork-meta contrast >= 4.5:1
        const metaBg = parseColor(metaBadge.background || vars['--bg-base'], vars);
        const metaFg = parseColor(metaBadge.color || vars['--text-main'], vars);
        assert.ok(contrast(metaFg, metaBg) >= 4.5, `${theme}: .mw-wizard-artwork-meta contrast < 4.5`);
        assert.ok(contrast(metaFg, bgBase) >= 4.5, `${theme}: .mw-wizard-artwork-meta vs bg-base < 4.5`);
    }
});
