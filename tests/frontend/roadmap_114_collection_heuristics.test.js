import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  renderCollectionsPicker, openCollectionsNewDialog, openCollectionsManageDialog, openCollectionsKeywordsDialog,
  upsertCollectionInCache, removeCollectionFromCache, resetCollectionsCache, normalizeCollectionsSelection, collectionsListsEqual,
} from '../../gui/static/js/nfo_editor.js';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const $ = (d, id) => d.getElementById(id), q = (d, s) => d.querySelector(s), qa = (d, s) => d.querySelectorAll(s);
const C = '.mw-collection-suggest-', K = '.mw-keywords-', N = 'collections-new-';

function mockDom(ids = []) {
  const byId = new Map(), reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const hit = (e, s) => !e || !(s = s.trim()) ? false : s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? Boolean(e.classList?.contains(s.slice(1))) : ((m) => (m ? e.getAttribute?.(m[1]) === m[2] : e.tagName?.toLowerCase() === s.toLowerCase()))(s.match(/^\[([^=\]]+)="([^"]*)"\]$/));
  const find = (r, [h, ...t]) => { const o = [], w = (n) => { for (const c of n?.children || []) { if (hit(c, h)) o.push(...(t.length ? find(c, t) : [c])); w(c); } }; w(r); return o; };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, open: false, style: {}, dataset: {}, children: [], ownerDocument: null, _t: [], showModalCalls: 0,
      get id() { return id; }, set id(v) { id = String(v || ''); if (id) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id') el.id = sv; else if (k === 'class') el.className = sv; else if (k === 'type' || k === 'value') el[k] = sv; else if (k === 'disabled' || k === 'open') el[k] = true; },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null), removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
      appendChild(c) { c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); }, removeEventListener() {},
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : { ...ev }; e.target ||= el; e.preventDefault ||= () => { e.defaultPrevented = true; }; e.stopPropagation ||= () => {}; (ls[e.type] || []).forEach((f) => f(e)); return e; },
      click() { if (!el.disabled) el.dispatchEvent('click'); }, focus() {}, blur() { el.dispatchEvent('blur'); },
      showModal() { el.showModalCalls += 1; el.open = true; }, close() { el.open = false; el.dispatchEvent('close'); },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null, querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; },
      get innerHTML() { return ''; }, set innerHTML(_v) { el.children.length = 0; el._t = []; },
      get options() { return el.children.filter((c) => c.tagName === 'OPTION'); },
    };
    return el;
  };
  const body = mk('body'), doc = { body, cookie: '', createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; }, getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), addEventListener() {}, removeEventListener() {} };
  body.ownerDocument = doc;
  for (const id of ids) { const e = doc.createElement('div'); e.id = id; body.appendChild(e); }
  return doc;
}

const SUG = {
  tier1_tag_matches: [{ collection_id: 'c1', name: 'Katastrophenfilme', matched_via: 'tag', matched_value: 'disaster movie', matched_values: ['disaster movie'] }, { collection_id: 'c2', name: 'Sonntagsmärchen', matched_via: 'prefix', matched_value: 'Sonntagsmärchen', matched_values: ['Sonntagsmärchen'] }],
  tier2_text_matches: [{ collection_id: 'c3', name: 'Mafia & Gangster', matched_via: 'text', matched_value: 'Mafiafamilie' }, { collection_id: 'c4', name: 'Überlauf', matched_via: 'text', matched_value: 'Geheimnis' }],
  tier3_core_tags: [{ tag: 'pickpocket', de_hint: 'Taschendieb' }],
  tier4_other_tags: [{ tag: 'duringcreditsstinger', de_hint: '' }],
  total_keywords: 4,
};

test('E2-AK1: Quick chips (max 3, sublabels, 0 eager fetch, cache sync) & 4 entries + VM stub safety', async () => {
  resetCollectionsCache();
  const doc = mockDom(['host']), calls = [];
  const mf = async (u, o = {}) => { calls.push(`${(o.method || 'GET').toUpperCase()} ${u}`); return u === '/api/collections' && o.method === 'POST' ? ok({ status: 'success', collection: { id: 'c-new', name: JSON.parse(o.body).name, items: [] } }, 201) : ok({ collections: [] }); };
  const p = renderCollectionsPicker($(doc, 'host'), { idPrefix: 'p1', fetch: mf });
  p.setMatchContext({ suggestions: SUG, title: 'T', media_type: 'movie', keywords: ['disaster movie', 'pickpocket', 'duringcreditsstinger'] });
  assert.equal(calls.length, 0);
  assert.deepEqual(qa(doc, `${C}chip`).map((c) => [q(c, `${C}name`).textContent, q(c, `${C}reason`).textContent]), [
    ['+ Katastrophenfilme', 'Tag: disaster movie'], ['+ Sonntagsmärchen', 'Dateiname'], ['+ Mafia & Gangster', 'Text: „Mafiafamilie“'],
  ]);
  assert.equal($(doc, 'p1-collections-keywords-btn').textContent, 'Schlagwörter & Zuordnung (4)…');

  q(doc, `${C}chip`).click();
  assert.deepEqual([p.getSelected().map((c) => c.name), calls.length], [['Katastrophenfilme'], 0]);
  upsertCollectionInCache({ id: 'c3', name: 'Gangster-Klassiker', items: [] }, { previousName: 'Mafia & Gangster' });
  removeCollectionFromCache('c2', 'Sonntagsmärchen');
  const names = qa(doc, `${C}chip`).map((c) => c.getAttribute('data-collection-name'));
  assert.ok(names.includes('Gangster-Klassiker') && names.includes('Überlauf') && !names.includes('Sonntagsmärchen'));

  p.setMatchContext({ suggestions: null, title: 'Sterntaler', showcase_prefix: 'Märchenperlen' });
  assert.equal(calls.length, 0);
  q(doc, `${C}chip`).click(); await flush();
  assert.deepEqual([calls, p.getSelected().map((c) => c.name)], [['POST /api/collections'], ['Katastrophenfilme', 'Märchenperlen']]);
  p.destroy();

  const rawApp = readRepo('gui/static/app.js'), noop = () => {};
  const ids = 'series-collections-container nfo-agent-collections-container selected-show-panel selected-show-title selected-show-provider-info selected-show-seasons-info series-nfo-title series-nfo-year series-nfo-plot series-nas-destination series-nas-folder-override modal-nfo-agent nfo-agent-current-path nfo-agent-search-title nfo-agent-metadata-id nfo-agent-show-title nfo-agent-show-year nfo-agent-show-plot nfo-agent-show-genres nfo-agent-show-fsk nfo-agent-media-type nfo-agent-provider nfo-agent-season nfo-agent-season-container nfo-agent-episodes-section nfo-agent-series-fields nfo-agent-movie-editor nfo-agent-main-nfo-status nfo-agent-main-nfo-section nfo-agent-edit-mode-bar nfo-agent-episodes-list nfo-agent-log-container nfo-agent-search-results btn-nfo-agent-submit btn-nfo-agent-search'.split(' ');
  for (const stub of [false, true]) {
    const aDoc = mockDom(ids), urls = [];
    const af = async (u) => { urls.push(String(u)); return String(u).startsWith('/api/metadata/fetch') ? ok({ title: 'Dark', year: '2017', plot: 'Z', genres: [], keywords: ['time travel'], collection_suggestions: SUG }) : String(u).startsWith('/api/scan-project') ? ok({ type: 'movie', project: 'Sonntagsmärchen - Die Sterntaler.mp4', suggested_search_name: 'Die Sterntaler', detected_collection_prefix: 'Sonntagsmärchen', metadata_collections: [], files: [] }) : ok({}); };
    const sb = { addEventListener: noop, removeEventListener: noop, document: aDoc, console: { log: noop, warn: noop, error: noop }, fetch: af, alert: noop, confirm: () => true, setTimeout: () => 1, clearTimeout: noop, setInterval: () => 0, clearInterval: noop, AbortController, Headers, Event: class {}, EventSource: class { close() {} }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop }, renderCollectionsPicker: stub ? (() => ({})) : ((c, o) => renderCollectionsPicker(c, { ...o, fetch: af })), renderNfoEditor: () => ({ setValues: noop, clearFieldSources: noop, setFieldSource: noop, getValues: () => ({ title: '', year: '', plot: '', fsk: '', genres: [] }) }), normalizeCollectionsSelection, collectionsListsEqual };
    for (const m of rawApp.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
    sb.window = sb.globalThis = sb;
    vm.runInNewContext(rawApp.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') + '\nthis.__ex={selectShow,openNfoAgentModal,loadNfoAgentDetails};', sb);
    await sb.__ex.selectShow({ id: '70523', name: 'Dark', provider: 'tmdb_tv' }); await flush();
    sb.__ex.openNfoAgentModal('/nas/Sonntagsmärchen - Die Sterntaler.mp4'); await flush();
    sb.__ex.loadNfoAgentDetails('816552', 'tmdb_movie', 'movie', 1); await flush();
    assert.equal(urls.some((u) => u.includes('/api/collections')), false);
    if (!stub) assert.ok(q($(aDoc, 'series-collections-container'), `${C}chip`) && q($(aDoc, 'nfo-agent-collections-container'), `${C}chip`));
  }
});

test('E2-AK2: #collections-keywords-dialog 4 uncensored tiers, PUT add_match_tag -> Tier-1 jump & + Neue Sammlung', async () => {
  resetCollectionsCache();
  const kwTag = readRepo('gui/static/index.html').match(/<dialog id="collections-keywords-dialog"[^>]*>/)?.[0] || '';
  assert.ok(kwTag && !/role="dialog"|aria-modal/.test(kwTag));
  const doc = mockDom(['h']), store = [{ id: 'col-1', name: 'Heist & Gauner', match_tags: [], items: [] }], calls = [];
  let failPut = false;
  const mf = async (u, o = {}) => {
    const m = (o.method || 'GET').toUpperCase(), b = o.body ? JSON.parse(o.body) : null; calls.push({ m, u, b });
    if (u === '/api/collections' && m === 'GET') return ok({ collections: store.map((c) => ({ ...c })) });
    if (u === '/api/collections' && m === 'POST') { const c = { id: 'c-new', name: b.name, match_tags: b.match_tags || [], items: [] }; store.push(c); return ok({ status: 'success', collection: c }, 201); }
    if (u === '/api/collections/col-1' && m === 'PUT') { if (failPut) return ok({ error: 'Serverfehler' }, 500); if (b.add_match_tag) store[0].match_tags.push(b.add_match_tag); return ok({ status: 'success', collection: { ...store[0] }, emby_meta_changed: false }); }
    if (u === '/api/collections/match') { const hit = store[0].match_tags.includes('pickpocket'); return ok({ status: 'success', ...SUG, tier1_tag_matches: hit ? [...SUG.tier1_tag_matches, { collection_id: 'col-1', name: 'Heist & Gauner', matched_via: 'tag', matched_value: 'pickpocket', matched_values: ['pickpocket'] }] : SUG.tier1_tag_matches, tier3_core_tags: hit ? [] : SUG.tier3_core_tags }); }
    return ok({}, 404);
  };
  const p = renderCollectionsPicker($(doc, 'h'), { idPrefix: 'kw', fetch: mf });
  p.setMatchContext({ suggestions: SUG, title: 'Pickpocket', media_type: 'movie', keywords: ['disaster movie', 'pickpocket', 'duringcreditsstinger'] });
  $(doc, 'kw-collections-keywords-btn').click();
  const dlg = $(doc, 'collections-keywords-dialog');
  assert.deepEqual([dlg.open, dlg.showModalCalls, qa(dlg, `${K}tier`).length], [true, 1, 4]);
  assert.match(q(dlg, '[data-tier="3"]').textContent, /pickpocket.*Taschendieb/);
  assert.match(q(dlg, '[data-tier="4"]').textContent, /duringcreditsstinger/);

  q(q(dlg, '[data-tier="1"]'), `${K}assign-btn`).click(); await flush();
  assert.equal(q(q(dlg, '[data-tier="1"]'), `${K}assign-btn`).disabled, true);
  q(q(dlg, '[data-tier="3"]'), `${K}map-btn`).click(); await flush();
  assert.equal(calls.filter((c) => c.m === 'GET' && c.u === '/api/collections').length, 1);
  failPut = true; q(dlg, `${K}map-confirm-btn`).click(); await flush();
  assert.match($(doc, 'collections-keywords-status').textContent, /Serverfehler/);
  failPut = false; q(dlg, `${K}map-confirm-btn`).click(); await flush(); await flush();
  assert.deepEqual(calls.filter((c) => c.m === 'PUT').at(-1).b, { add_match_tag: 'pickpocket' });
  assert.ok(p.getSelected().some((c) => c.name === 'Heist & Gauner') && /Heist & Gauner/.test(q(dlg, '[data-tier="1"]').textContent));

  q(q(dlg, '[data-tier="4"]'), `${K}new-col-btn`).click();
  assert.equal($(doc, `${N}name`).value, 'duringcreditsstinger');
  $(doc, `${N}form`).dispatchEvent('submit'); await flush(); await flush();
  assert.deepEqual(calls.find((c) => c.m === 'POST' && c.u === '/api/collections').b.match_tags, ['duringcreditsstinger']);
  dlg.close(); p.destroy();
});

test('E2-AK3: Rules editor in New & Manage dialogs (debounce/clearTimeout, 404 resilience, item tags, #112 compat)', async () => {
  resetCollectionsCache();
  const doc = mockDom(), timers = new Map(), reqs = []; let tid = 1, cleared = 0, sStatus = 404;
  const st = (fn) => { const id = tid++; timers.set(id, fn); return id; }, ct = (id) => { if (timers.delete(id)) cleared += 1; };
  const runT = async () => { const fns = [...timers.values()]; timers.clear(); for (const f of fns) await f(); };
  const store = [{ id: 'c1', name: 'Katastrophenfilme', match_tags: ['disaster'], items: [{ nfo_path: '/nas/a.nfo', title: '2012', media_type: 'movie' }] }];
  const mf = async (u, o = {}) => {
    const m = (o.method || 'GET').toUpperCase(), b = o.body ? JSON.parse(o.body) : null; reqs.push({ m, u, b });
    if (u === '/api/collections' && m === 'GET') return ok({ collections: store.map((c) => ({ ...c })) });
    if (u === '/api/collections' && m === 'POST') return ok({ status: 'success', collection: { id: 'c2', ...b, items: [] } }, 201);
    if (u === '/api/collections/c1' && m === 'PUT') return ok({ status: 'success', collection: { ...store[0], ...b }, patched_nfo_count: 0, unpatched_paths: [] });
    if (u === '/api/collections/suggest-rules') return sStatus !== 200 ? ok({ error: '404' }, sStatus) : ok(b.include_items ? { status: 'success', item_tags: [{ tag: 'earthquake', count: 3, inspected: 4, de_hint: 'Erdbeben' }], inspected_items: 4, warnings: [] } : { status: 'success', suggested_tags: ['disaster movie'], suggested_terms: ['Erdbeben'], tag_hints: { 'disaster movie': 'Katastrophenfilm' }, item_tags: [], warnings: [] });
    if (u.startsWith('/api/collections/keywords/search')) return ok({ status: 'success', keywords: ['tsunami'], results: [{ tag: 'tsunami', de_hint: 'Tsunami' }] });
    return ok({}, 404);
  };
  const d1 = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct });
  const ni = $(doc, `${N}name`);
  ni.value = 'Kat'; ni.dispatchEvent('input'); ni.value = 'Katastrophenfilme'; ni.dispatchEvent('input');
  assert.ok(cleared >= 1); await runT();
  assert.equal($(doc, `${N}form-error`).classList.contains('hidden'), true);
  $(doc, `${N}form`).dispatchEvent('submit'); await flush();
  assert.deepEqual([d1.open, reqs.find((r) => r.m === 'POST' && r.u === '/api/collections').b], [false, { name: 'Katastrophenfilme', description: '' }]);

  sStatus = 200;
  const d2 = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct, initialName: 'Katastrophenfilme' });
  await runT();
  q(doc, '[data-suggest-kind="tag"]').click(); q(doc, '[data-suggest-kind="term"]').click();
  const kwIn = $(doc, `${N}rules-kw-search`);
  kwIn.value = 'tsun'; kwIn.dispatchEvent('input'); await runT(); q(doc, '[data-search-tag="tsunami"]').click();
  kwIn.value = 'volcano'; assert.equal(kwIn.dispatchEvent({ type: 'keydown', key: 'Enter' }).defaultPrevented, true);
  $(doc, `${N}rules-mt-movie`).checked = true; $(doc, `${N}rules-mt-movie`).dispatchEvent('change');
  $(doc, `${N}rules-exclude-genres`).value = 'Komödie'; $(doc, `${N}rules-exclude-genres`).dispatchEvent('input');
  $(doc, `${N}form`).dispatchEvent('submit'); await flush();
  const rp = reqs.filter((r) => r.m === 'POST' && r.u === '/api/collections').at(-1).b;
  assert.deepEqual([d2.open, rp.match_tags, rp.match_terms, rp.media_types, rp.exclude_genres], [false, ['disaster movie', 'tsunami', 'volcano'], ['Erdbeben'], ['movie'], ['Komödie']]);

  const d3 = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct, initialName: 'Mafia' });
  assert.equal(timers.size, 1); d3.close(); assert.equal(timers.size, 0);

  const md = await openCollectionsManageDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct });
  q(doc, '.mw-collection-edit-btn').click(); q(doc, '.mw-rules-from-items-btn').click(); await flush();
  const ip = q(doc, '[data-item-tag="earthquake"]');
  assert.ok(ip && ip.textContent.includes('3/4 Titel')); ip.click();
  q(doc, '.mw-collection-edit-form').dispatchEvent('submit'); await flush();
  assert.deepEqual(reqs.find((r) => r.m === 'PUT' && r.u === '/api/collections/c1').b.match_tags, ['disaster', 'earthquake']);
  md.close();
});

test('E2-AK4: Showcase prefix flow (Sonntagsmärchen - Die Sterntaler.mp4 -> Step-2 chip & 1-click create)', async () => {
  resetCollectionsCache();
  const doc = mockDom(), metaB = [], colP = [], urls = [];
  const wiz = createFilmWizard({
    document: doc,
    fetch: async (u, o = {}) => {
      const m = (o.method || 'GET').toUpperCase(); urls.push(`${m} ${u}`);
      if (u.startsWith('/api/metadata/fetch')) { metaB.push(JSON.parse(o.body)); return ok({ providers: { tmdb: { provider: 'tmdb', movie_id: '816552', status: 'ok', fields: { title: 'Die Sterntaler', year: '2011', plot: 'M', fsk: '0', genres: ['Familie'] }, keywords: ['fairy tale'], collection_suggestions: { tier1_tag_matches: [], tier2_text_matches: [], tier3_core_tags: [{ tag: 'fairy tale', de_hint: 'Märchen' }], tier4_other_tags: [], total_keywords: 1 } } }, provider_order: ['tmdb'] }); }
      if (u === '/api/collections' && m === 'POST') { const b = JSON.parse(o.body); colP.push(b); return ok({ status: 'success', collection: { id: 'c-sm', name: b.name, items: [] } }, 201); }
      return ok({});
    },
  });
  wiz.open({ projectName: 'Sonntagsmärchen - Die Sterntaler.mp4', query: 'Die Sterntaler', detectedCollectionPrefix: 'Sonntagsmärchen', autoSearch: false });
  await wiz.selectMovieInWizard({ id: '816552', name: 'Die Sterntaler (2011)', provider: 'tmdb' }, true);
  assert.equal(urls.some((u) => u.includes('/api/collections')), false);
  assert.deepEqual([metaB[0].filename, metaB[0].showcase_prefix], ['Sonntagsmärchen - Die Sterntaler.mp4', 'Sonntagsmärchen']);
  const chip = q($(doc, 'mw-wizard-collections-container'), `${C}chip`);
  assert.deepEqual([q(chip, `${C}name`).textContent, q(chip, `${C}reason`).textContent], ['+ Sonntagsmärchen', 'Dateiname']);
  chip.click(); await flush();
  assert.deepEqual([colP, wiz.collectionsPicker.getSelected().map((c) => c.name)], [[{ name: 'Sonntagsmärchen', if_exists: 'return' }], ['Sonntagsmärchen']]);
  wiz.close({ force: true });
});

test('E2-AK5 & E2-AK6: XSS, 5-theme WCAG AA contrast, no oklch/color-mix, forced-colors, ?v=149 & ROADMAP #114/#117/#118', () => {
  resetCollectionsCache();
  const xss = '<img src=x onerror=alert(1)>', doc = mockDom(['h']);
  const p = renderCollectionsPicker($(doc, 'h'), { idPrefix: 'xss' });
  p.setMatchContext({ title: xss, suggestions: { tier1_tag_matches: [{ collection_id: 'x1', name: xss, matched_via: 'tag', matched_value: xss }], tier2_text_matches: [], tier3_core_tags: [{ tag: xss, de_hint: xss }], tier4_other_tags: [], total_keywords: 1 } });
  openCollectionsKeywordsDialog({ document: doc, picker: p, matchContext: p.getMatchContext() });
  assert.deepEqual([qa(doc, 'img').length, q(doc, `${C}name`).textContent], [0, `+ ${xss}`]);
  p.destroy();

  const html = readRepo('gui/static/index.html'), app = readRepo('gui/static/app.js'), wiz = readRepo('gui/static/js/film_wizard.js'), css = readRepo('gui/static/style.css'), rm = readRepo('ROADMAP.md');
  const cssVer = html.match(/href="style\.css\?v=(\d+)"/)?.[1], appVer = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
  const av = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]), wv = [...wiz.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.ok(cssVer && appVer && cssVer === appVer && Number(appVer) >= 149 && /href="utilities\.css\?v=1"/.test(html) && av.length === 12 && av.every((v) => v === appVer) && wv.length === 3 && wv.every((v) => v === appVer));

  const i112 = css.indexOf('ROADMAP #112 E2:'), i114 = css.indexOf('ROADMAP #114 E2:');
  assert.ok(i112 > 0 && i114 > i112 && !/\bin\s+oklch\b|color-mix\s*\(/i.test(css.slice(i112)) && /@media\s*\(forced-colors:\s*active\)/.test(css.slice(i114)));
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{[\s\S]*?\}\s*\}/g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({ sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((pr) => pr.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])) }));
  const propOf = (sel, pr, th) => { let f = null; for (const r of rules) if ((r.sels.includes(sel) || r.sels.includes(`body.${th} ${sel}`)) && r.decls[pr] !== undefined) f = r.decls[pr]; assert.ok(f !== null, `${sel}.${pr}`); return f; };
  const resV = (raw, vars) => { let c = String(raw || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vars[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (raw, vars) => { const v = resV(raw, vars).replace(/!important$/i, '').trim(); let m = v.match(/^#([0-9a-f]{6})$/i); if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1); m = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i); assert.ok(m, `Bad: ${raw}`); return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1]; };
  const comp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  for (const th of ['theme-deep-space', 'theme-nordic-slate', 'theme-amber-warmth', 'theme-apple-black', 'theme-superfood-light']) {
    const vars = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const base = col('var(--bg-base)', vars), dlgBg = comp(col(propOf('dialog.mw-collections-dialog', 'background', th), vars), base);
    const surfBg = comp(col(propOf(`${K}tier`, 'background', th), vars), dlgBg), rowBg = comp(col(propOf(`${K}row`, 'background', th), vars), surfBg);
    const chipBg = comp(col(propOf(`${C}chip`, 'background', th), vars), surfBg), kwBg = comp(col(propOf('.mw-collections-keywords-btn', 'background', th), vars), surfBg), pillBg = comp(col(propOf('.mw-rules-pill', 'background', th), vars), surfBg);
    for (const [s, bg] of [[`${C}name`, chipBg], [`${C}reason`, chipBg], ['.mw-collections-keywords-btn', kwBg], [`${K}tier-title`, surfBg], [`${K}row-name`, rowBg], [`${K}tag-hint`, rowBg], ['.mw-rules-pill', pillBg], ['.mw-rules-suggest-pill', chipBg]]) assert.ok(cr(col(propOf(s, 'color', th), vars), bg) >= 4.5, `${th} ${s}`);
    assert.ok(cr(col('var(--collection-suggest-border)', vars), chipBg) >= 3.0, `${th} border`);
    for (const fsel of [`${C}chip:focus-visible`, '.mw-collections-keywords-btn:focus-visible', '.mw-rules-suggest-pill:focus-visible', 'dialog.mw-collections-dialog select:focus-visible']) {
      const m = resV(propOf(fsel, 'outline', th), vars).match(/(#[0-9a-f]{6}|rgba?\([^)]+\))\s*$/i);
      assert.ok(m && cr(col(m[1], vars), dlgBg) >= 3.0 && cr(col(m[1], vars), surfBg) >= 3.0, `${th} ${fsel}`);
    }
  }
  const i114R = rm.indexOf('## 114. Intelligenter Sammlungs-Vorschlag aus Projekt- und Dateinamen (Fuzzy-Auto-Match)'), i115R = rm.indexOf('## 115.'), i117R = rm.indexOf('## 117.'), i118R = rm.indexOf('## 118.');
  assert.ok(i114R > 0 && i115R > i114R && i117R > i115R && i118R > i117R && /- \[x\] \*\*Status \(Heuristik-Stufe/.test(rm.slice(i114R, i115R)) && /- \[ \] \*\*Status \(KI-Kurator-Ausbaustufe/.test(rm.slice(i114R, i115R)));
});

test('Regressions: NFO-Agent scan suggestions without prefix, wizard tag-learn consistency, out-of-order rules debounce, stale prefix POST on project switch', async () => {
  // 1. NFO-Agent scan passes collection_suggestions/keywords/title_en/plot_en without prefix or metadata fetch
  resetCollectionsCache();
  const rawApp = readRepo('gui/static/app.js'), noop = () => {};
  const ids = 'nfo-agent-collections-container modal-nfo-agent nfo-agent-current-path nfo-agent-search-title nfo-agent-metadata-id nfo-agent-show-title nfo-agent-show-year nfo-agent-show-plot nfo-agent-show-genres nfo-agent-show-fsk nfo-agent-media-type nfo-agent-provider nfo-agent-season nfo-agent-season-container nfo-agent-episodes-section nfo-agent-series-fields nfo-agent-movie-editor nfo-agent-main-nfo-status nfo-agent-main-nfo-section nfo-agent-edit-mode-bar nfo-agent-episodes-list nfo-agent-log-container nfo-agent-search-results btn-nfo-agent-submit btn-nfo-agent-search'.split(' ');
  const aDoc = mockDom(ids), aUrls = []; let agentPicker = null;
  const aFetch = async (u) => {
    aUrls.push(String(u));
    if (String(u).startsWith('/api/scan-project')) return ok({ type: 'movie', project: 'PlainMovie.mp4', metadata_name: 'Plain Movie', metadata_plot: 'Handlung', metadata_genres: ['Thriller'], title_en: 'Plain EN', plot_en: 'Plot EN', keywords: ['disaster movie', 'pickpocket'], collection_suggestions: SUG, metadata_collections: [], files: [] });
    return ok({ results: [] });
  };
  const sb = { addEventListener: noop, removeEventListener: noop, document: aDoc, console: { log: noop, warn: noop, error: noop }, fetch: aFetch, alert: noop, confirm: () => true, setTimeout: () => 1, clearTimeout: noop, setInterval: () => 0, clearInterval: noop, AbortController, Headers, Event: class {}, EventSource: class { close() {} }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop }, renderCollectionsPicker: (c, o) => (agentPicker = renderCollectionsPicker(c, { ...o, fetch: aFetch })), renderNfoEditor: () => ({ setValues: noop, clearFieldSources: noop, setFieldSource: noop, getValues: () => ({ title: '', year: '', plot: '', fsk: '', genres: [] }) }), normalizeCollectionsSelection, collectionsListsEqual };
  for (const m of rawApp.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  sb.window = sb.globalThis = sb;
  vm.runInNewContext(rawApp.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') + '\nthis.__ex={openNfoAgentModal};', sb);
  sb.__ex.openNfoAgentModal('/nas/PlainMovie.mp4'); await flush(); await flush();
  assert.equal(aUrls.some((u) => u.includes('/api/collections') || u.includes('/api/metadata/fetch')), false);
  assert.equal(q($(aDoc, 'nfo-agent-collections-container'), `${C}name`).textContent, '+ Katastrophenfilme');
  const aCtx = agentPicker.getMatchContext();
  assert.deepEqual([aCtx.title_en, aCtx.plot_en, aCtx.keywords, aCtx.genres], ['Plain EN', 'Plot EN', ['disaster movie', 'pickpocket'], ['Thriller']]);

  // 2. Wizard keeps learned tags & cache rename/delete across NFO edits + media_type switch
  resetCollectionsCache();
  const wDoc = mockDom(), store = [{ id: 'col-1', name: 'Heist & Gauner', match_tags: [], items: [] }];
  const wFetch = async (u, o = {}) => {
    const m = (o.method || 'GET').toUpperCase(), b = o.body ? JSON.parse(o.body) : null;
    if (u.startsWith('/api/metadata/fetch')) return ok({ providers: { tmdb: { provider: 'tmdb', movie_id: '10', status: 'ok', fields: { title: 'Pickpocket', year: '2026', plot: 'P', fsk: '12', genres: ['Krimi'] }, keywords: ['disaster movie', 'pickpocket'], collection_suggestions: SUG } }, provider_order: ['tmdb'] });
    if (u === '/api/collections' && m === 'GET') return ok({ collections: store.map((c) => ({ ...c })) });
    if (u === '/api/collections/col-1' && m === 'PUT') { store[0].match_tags.push(b.add_match_tag); return ok({ status: 'success', collection: { ...store[0] } }); }
    if (u === '/api/collections/match') return ok({ status: 'success', ...SUG, tier1_tag_matches: [...SUG.tier1_tag_matches, { collection_id: 'col-1', name: 'Heist & Gauner', matched_via: 'tag', matched_value: 'pickpocket', matched_values: ['pickpocket'] }], tier3_core_tags: [] });
    return ok({});
  };
  const wiz = createFilmWizard({ document: wDoc, fetch: wFetch });
  wiz.open({ projectName: 'Pickpocket.mp4', query: 'Pickpocket', autoSearch: false });
  await wiz.selectMovieInWizard({ id: '10', name: 'Pickpocket', provider: 'tmdb' }, true);
  $(wDoc, 'mw-wizard-collections-keywords-btn').click();
  const kwDlg = $(wDoc, 'collections-keywords-dialog');
  q(q(kwDlg, '[data-tier="3"]'), `${K}map-btn`).click(); await flush();
  q(kwDlg, `${K}map-confirm-btn`).click(); await flush(); await flush();
  kwDlg.close();
  const titleIn = $(wDoc, 'mw-wizard-nfo-title');
  titleIn.value = 'Pickpocket (Neu)'; titleIn.dispatchEvent('input');
  wiz.setMediaType('doku');
  wiz.collectionsPicker._handleCacheEvent({ type: 'rename', oldName: 'Mafia & Gangster', collection: { id: 'c3', name: 'Gangster-Klassiker', items: [] } });
  wiz.collectionsPicker._handleCacheEvent({ type: 'delete', id: 'c2', name: 'Sonntagsmärchen' });
  titleIn.value = 'Pickpocket (Final)'; titleIn.dispatchEvent('input');
  $(wDoc, 'mw-wizard-collections-keywords-btn').click();
  const t1 = q(kwDlg, '[data-tier="1"]').textContent, t2 = q(kwDlg, '[data-tier="2"]').textContent, t3 = q(kwDlg, '[data-tier="3"]').textContent;
  assert.deepEqual([t1.includes('Heist & Gauner'), !t1.includes('Sonntagsmärchen'), t2.includes('Gangster-Klassiker'), !t2.includes('Mafia & Gangster'), !t3.includes('pickpocket')], [true, true, true, true, true]);
  assert.deepEqual([wiz.collectionsPicker.getMatchContext().title, wiz.collectionsPicker.getMatchContext().media_type], ['Pickpocket (Final)', 'doku']);
  kwDlg.close(); wiz.close({ force: true });

  // 3. Out-of-order suggest-rules & keywords/search responses cannot overwrite newer state
  resetCollectionsCache();
  const rDoc = mockDom(), timers = new Map(), def = {}; let tid = 1;
  const st = (fn) => { const id = tid++; timers.set(id, fn); return id; }, ct = (id) => timers.delete(id);
  const fireT = () => { const fns = [...timers.values()]; timers.clear(); fns.forEach((f) => f()); };
  const mkDef = (k) => new Promise((r) => { def[k] = r; });
  const rFetch = (u, o = {}) => {
    if (u === '/api/collections/suggest-rules') return mkDef(`n:${JSON.parse(o.body).name}`);
    if (u.startsWith('/api/collections/keywords/search')) return mkDef(`k:${new URL('http://x' + u).searchParams.get('q')}`);
    return Promise.resolve(ok({}, 404));
  };
  const nd = openCollectionsNewDialog({ document: rDoc, fetch: rFetch, setTimeout: st, clearTimeout: ct });
  const ni = $(rDoc, `${N}name`), ki = $(rDoc, `${N}rules-kw-search`);
  ni.value = 'Kat'; ni.dispatchEvent('input'); fireT();
  ni.value = 'Mafia'; ni.dispatchEvent('input'); fireT();
  def['n:Mafia'](ok({ status: 'success', suggested_tags: ['mafia'], suggested_terms: ['Mafia'], tag_hints: { mafia: 'Mafia' } })); await flush();
  def['n:Kat'](ok({ status: 'success', suggested_tags: ['disaster movie'], suggested_terms: ['Erdbeben'], tag_hints: { 'disaster movie': 'Katastrophenfilm' } })); await flush();
  ki.value = 'tsun'; ki.dispatchEvent('input'); fireT();
  ki.value = 'heist'; ki.dispatchEvent('input'); fireT();
  def['k:heist'](ok({ status: 'success', results: [{ tag: 'heist', de_hint: 'Raub' }] })); await flush();
  def['k:tsun'](ok({ status: 'success', results: [{ tag: 'tsunami', de_hint: 'Tsunami' }] })); await flush();
  q(rDoc, '[data-suggest-value="Mafia"]').click();
  assert.ok(q(rDoc, '[data-suggest-value="mafia"]') && !q(rDoc, '[data-suggest-value="disaster movie"]') && !q(rDoc, '[data-suggest-value="Erdbeben"]'));
  assert.ok(q(rDoc, '[data-search-tag="heist"]') && !q(rDoc, '[data-search-tag="tsunami"]'));
  nd.close();

  // 4. Delayed prefix POST does not pollute the next project's picker after project switch
  resetCollectionsCache();
  const pDoc = mockDom(); let resolvePost = null;
  const pFetch = (u, o = {}) => (u === '/api/collections' && o.method === 'POST' ? new Promise((r) => { resolvePost = r; }) : Promise.resolve(ok({})));
  const pWiz = createFilmWizard({ document: pDoc, fetch: pFetch });
  pWiz.open({ projectName: 'Sonntagsmärchen - Die Sterntaler.mp4', query: 'Die Sterntaler', detectedCollectionPrefix: 'Sonntagsmärchen', autoSearch: false });
  q($(pDoc, 'mw-wizard-collections-container'), `${C}chip`).click();
  assert.equal(typeof resolvePost, 'function');
  pWiz.open({ projectName: 'Anderer Film.mp4', query: 'Anderer Film', autoSearch: false });
  resolvePost(ok({ status: 'success', collection: { id: 'c-sm', name: 'Sonntagsmärchen', items: [] } }, 201)); await flush();
  assert.deepEqual(pWiz.collectionsPicker.getSelected(), []);
  pWiz.close({ force: true });
});
