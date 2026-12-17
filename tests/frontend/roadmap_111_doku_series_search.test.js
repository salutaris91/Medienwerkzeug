import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CATS = [{ id: '1', nas_sub: '/Filme' }, { id: '2', nas_sub: '/Serien' }, { id: '3', nas_sub: '/Dokus/Einzelne Dokus' }, { id: '4', nas_sub: '/Dokus/Doku-Serien' }];

function setupEnv({ fetchImpl, openFilmWizardImpl } = {}) {
    const byId = new Map();
    const mk = () => {
        const cls = new Set();
        const el = {
            _id: '', _html: '', value: '', style: {}, attrs: {}, children: [], l: new Map(),
            classList: { add: (...c) => c.forEach((x) => x && cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c) },
            get id() { return el._id; }, set id(v) { el._id = String(v || ''); if (el._id) byId.set(el._id, el); },
            set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
            get innerHTML() { return el._html; },
            set innerHTML(h) {
                el._html = String(h ?? ''); el.children = [];
                for (const m of el._html.matchAll(/<div class="search-item"([^>]*)>([\s\S]*?)<\/div>\s*<\/div>/g)) {
                    const it = mk(); it.className = 'search-item'; it._html = m[2];
                    for (const a of m[1].matchAll(/([a-z0-9-]+)="([^"]*)"/gi)) it.attrs[a[1]] = a[2].replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&');
                    el.children.push(it);
                }
            },
            getAttribute: (k) => (k in el.attrs ? el.attrs[k] : null),
            addEventListener: (e, fn) => { if (!el.l.has(e)) el.l.set(e, []); el.l.get(e).push(fn); },
            click: () => (el.l.get('click') || []).forEach((fn) => fn({ target: el, preventDefault() {}, stopPropagation() {} })),
            scrollIntoView() {}, querySelectorAll: (s) => (s === '.search-item' ? el.children : []),
        };
        return el;
    };
    const doc = {
        createElement: mk, getElementById: (id) => byId.get(id) || Object.assign(mk(), { id }),
        querySelectorAll: (s) => (s.startsWith('.') ? [...byId.values()].filter((n) => n.classList.contains(s.slice(1))) : []),
        addEventListener: () => {},
    };
    for (const [id, cls] of [['series-search-query', ''], ['series-search-results', ''], ['series-nas-destination', ''], ['context-series', 'context-panel'], ['context-movie', 'context-panel hidden'], ['movie-nas-destination', ''], ['movie-pcloud-destination', ''], ['movie-search-query', ''], ['modal-film-wizard', 'hidden']]) {
        const e = doc.getElementById(id); if (cls) e.className = cls;
    }
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8').replace(/import\s+[\s\S]*?from\s+['"].*?['"];?/g, '');
    const stubs = `const applyTheme=()=>{},cleanSeriesName=n=>n||'',formatBytes=b=>b+' B',guessSeasonAndEpisode=()=>null,guessEpisodeNumber=()=>1,cleanFilenameForManualTitle=f=>f,osBasename=p=>String(p||''),formatFskLabel=f=>f,fetchStats=()=>Promise.resolve(),fetchSmartInboxSuggestions=()=>Promise.resolve([]),loadConversionRecommendations=()=>{},triggerQualityHintUpdates=()=>{},updateMwDataPanel=()=>{},prepareSeriesPayload=(s,p)=>({...p}),setupMaskedInput=()=>{},setMaskedInputValue=()=>{},validateAllMaskedFields=()=>true,renderNfoEditor=()=>({}),buildMovieNfoOverrides=()=>({}),buildWizardMovieOverrides=()=>({}),normalizeFsk=v=>v,parseGenres=v=>v,buildFskLookupUrl=()=>'',syncFskLookupAnchor=()=>'',renderCollectionsPicker=()=>{},openCollectionsManageDialog=()=>{},normalizeCollectionsSelection=l=>l||[],collectionsListsEqual=()=>true,renderPreviewData=()=>{},collectPreviewSelection=()=>({explicit_renames:[],explicit_subs:[],explicit_junk:[]}),initFilmWizard=()=>({}),openFilmWizard=o=>globalThis.__openFilmWizard(o);`;
    const tail = `globalThis.__searchSeries=searchSeries;globalThis.__setState=({project,isDoku}={})=>{if(project!==undefined)currentProject=project;if(isDoku!==undefined)currentProjectIsDoku=isDoku;currentSettings={...(currentSettings||{}),sync_categories:${JSON.stringify(CATS)}};};globalThis.__getDoku=()=>currentProjectIsDoku;globalThis.__getOverride=p=>inboxMediaTypeOverrides.get(p);selectShow=o=>globalThis.__showCalls.push(o);selectMovie=o=>globalThis.__movieCalls.push(o);`;
    const store = new Map();
    const sb = {
        document: doc, fetch: fetchImpl, window: { fetch: fetchImpl, scrollTo: () => {}, addEventListener: () => {}, goHome: () => {} },
        Event: class { constructor(t) { this.type = t; } },
        localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        setTimeout: () => 1, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
        alert: () => {}, confirm: () => true, console: { log: () => {}, warn: () => {}, error: () => {} },
        EventSource: class { close() {} }, AbortController,
        __openFilmWizard: openFilmWizardImpl || (() => {}), __showCalls: [], __movieCalls: [],
    };
    sb.globalThis = sb;
    vm.runInNewContext(stubs + appJs + tail, sb);
    return { doc, sb };
}

test('AK1: searchSeries() queries type=tv in all series constellations (Doku-Serien dest, doku query, currentProjectIsDoku)', async () => {
    const urls = [];
    const { doc, sb } = setupEnv({
        fetchImpl: async (u) => { urls.push(u); return { ok: true, status: 200, json: async () => [{ id: '101', name: 'alpha-Centauri', provider: 'tmdb_tv', media_type: 'tv' }, { id: 'url_mediathek:alpha-Centauri', name: 'alpha-Centauri (Freie Mediathek-Suche)', provider: 'mediathek', media_type: 'tv' }] }; },
    });
    sb.__setState({ project: 'alpha-Centauri', isDoku: false });
    doc.getElementById('series-nas-destination').value = '4';
    doc.getElementById('series-search-query').value = 'alpha-Centauri';
    await sb.__searchSeries();
    doc.getElementById('series-nas-destination').value = '2';
    doc.getElementById('series-search-query').value = 'Terra X Dokumentation';
    await sb.__searchSeries();
    sb.__setState({ isDoku: true });
    doc.getElementById('series-search-query').value = 'Planet Erde';
    await sb.__searchSeries();

    assert.deepEqual(urls, ['/api/search?type=tv&q=alpha-Centauri', '/api/search?type=tv&q=Terra%20X%20Dokumentation', '/api/search?type=tv&q=Planet%20Erde']);
    const html = doc.getElementById('series-search-results').innerHTML;
    assert.ok(!html.includes('badge-series') && !html.includes('badge-mediathek') && !html.includes('badge-movie'));
});

test('AK2: Direct movie/doku URL hit in searchSeries() opens openFilmWizard and keeps #context-movie hidden', async () => {
    const wiz = []; let res = [];
    const { doc, sb } = setupEnv({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => res }), openFilmWizardImpl: (o) => wiz.push(o) });
    sb.__setState({ project: 'Mein_Film_Projekt', isDoku: false });

    res = [{ id: 'tmdb_99', name: 'Inception (2010)', provider: 'tmdb', media_type: 'movie' }];
    doc.getElementById('series-nas-destination').value = '2';
    doc.getElementById('series-search-query').value = 'https://www.themoviedb.org/movie/27205';
    await sb.__searchSeries();
    assert.equal(wiz.length, 1);
    assert.equal(wiz[0].mediaType, 'movie');
    assert.equal(doc.getElementById('movie-nas-destination').value, '1');
    assert.equal(doc.getElementById('movie-pcloud-destination').value, '1');
    assert.equal(doc.getElementById('movie-search-query').value, 'https://www.themoviedb.org/movie/27205');
    assert.ok(doc.getElementById('context-movie').classList.contains('hidden'));
    assert.equal(sb.__movieCalls.length, 0);

    doc.getElementById('series-nas-destination').value = '4';
    doc.getElementById('series-search-query').value = 'https://www.ofdb.de/film/12345';
    await sb.__searchSeries();
    assert.equal(wiz.length, 2);
    assert.equal(wiz[1].mediaType, 'doku');
    assert.equal(doc.getElementById('movie-nas-destination').value, '3');
    assert.equal(doc.getElementById('movie-pcloud-destination').value, '3');
    assert.equal(sb.__getDoku(), true);
    assert.equal(sb.__getOverride('Mein_Film_Projekt'), 'doku');
    assert.ok(doc.getElementById('context-movie').classList.contains('hidden'));

    sb.__setState({ isDoku: false });
    res = [{ id: 'ofdb_42', name: 'Unsere Erde', provider: 'ofdb', media_type: 'doku' }];
    doc.getElementById('series-nas-destination').value = '2';
    doc.getElementById('series-search-query').value = 'https://www.ofdb.de/film/42';
    await sb.__searchSeries();
    assert.equal(wiz.length, 3);
    assert.equal(wiz[2].mediaType, 'doku');
    assert.equal(doc.getElementById('movie-nas-destination').value, '3');
    assert.equal(doc.getElementById('movie-pcloud-destination').value, '3');
    assert.ok(doc.getElementById('context-movie').classList.contains('hidden'));

    sb.__setState({ isDoku: false });
    doc.getElementById('series-nas-destination').value = '2';
    res = [{ id: '1', name: 'Film Treffer', provider: 'tmdb', media_type: 'movie' }, { id: '2', name: 'Serie Treffer', provider: 'tmdb_tv', media_type: 'tv' }];
    doc.getElementById('series-search-query').value = 'https://www.themoviedb.org/movie/123';
    await sb.__searchSeries();
    const items = doc.getElementById('series-search-results').querySelectorAll('.search-item');
    assert.ok(items.length === 2 && items[0].innerHTML.includes('badge-movie') && !items[1].innerHTML.includes('badge-'));
    items[0].click();
    assert.equal(wiz.length, 4);
    assert.equal(wiz[3].mediaType, 'movie');
    assert.equal(doc.getElementById('movie-pcloud-destination').value, '1');
    assert.ok(doc.getElementById('context-movie').classList.contains('hidden'));
});

test('AK6: Cache-Busting ?v>=148 is synchronous across index.html, app.js (12) and film_wizard.js (3), and ROADMAP #111 & #115 are done', () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/index.html'), 'utf8');
    const app = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/app.js'), 'utf8');
    const wiz = fs.readFileSync(path.join(REPO_ROOT, 'gui/static/js/film_wizard.js'), 'utf8');
    const md = fs.readFileSync(path.join(REPO_ROOT, 'ROADMAP.md'), 'utf8');

    const styleV = html.match(/href="style\.css\?v=(\d+)"/)?.[1];
    const appV = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
    assert.ok(Number(styleV) >= 148 && styleV === appV);
    assert.match(html, /href="utilities\.css\?v=1"/);
    const appImports = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    const wizImports = [...wiz.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.ok(appImports.length === 12 && appImports.every((v) => v === appV));
    assert.ok(wizImports.length === 3 && wizImports.every((v) => v === appV));

    const i111 = md.indexOf('## 111. Serien-Suche bei Zielkategorie `Doku-Serien`: `type=tv` statt Einzeldoku-Suche (`type=doku`)');
    const i112 = md.indexOf('## 112.');
    const i115 = md.indexOf('## 115. Sicherheits- & Persistenz-Härtung für bestehende Serien-Profile (`api_profiles`)');
    const i116 = md.indexOf('## 116.');
    assert.ok(i111 > 0 && i112 > i111 && i115 > i112 && i116 > i115);
    assert.match(md.slice(i111, i112), /- \[x\] \*\*Status:\*\* erledigt/);
    assert.match(md.slice(i115, i116), /- \[x\] \*\*Status:\*\* erledigt/);
});
