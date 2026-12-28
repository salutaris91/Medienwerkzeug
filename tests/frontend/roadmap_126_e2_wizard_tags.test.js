import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as nfoMod from '../../gui/static/js/nfo_editor.js';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';
import { createSeriesWizard } from '../../gui/static/js/series_wizard.js';

const { renderCollectionsPicker } = await importStaticModule('js/collections_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 15));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const jr = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, statusText: 'OK', json: async () => d });

function mockDom(html = '') {
  const byId = new Map(), dLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const unreg = (n) => { if (n?.id && byId.get(n.id) === n) byId.delete(n.id); (n?.children || []).forEach(unreg); };
  const hit = (e, s) => {
    if (!e || !(s = s.trim())) return false;
    if (s.includes(',')) return s.split(',').some((p) => hit(e, p));
    const am = s.match(/^([a-z0-9\-*.#]*)\[([^\]=]+)(?:=["']?([^"'\]]*)["']?)?\]$/i);
    if (am) return (!am[1] || hit(e, am[1])) && (am[3] !== undefined ? e.getAttribute?.(am[2]) === am[3] : e.getAttribute?.(am[2]) !== null);
    return s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? Boolean(e.classList?.contains(s.slice(1))) : e.tagName?.toLowerCase() === s.toLowerCase();
  };
  const find = (r, [h, ...t]) => { const o = []; const w = (n) => { for (const c of n?.children || []) { if (hit(c, h)) o.push(...(t.length ? find(c, t) : [c])); w(c); } }; w(r); return o; };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, selected: false, rows: 0, style: {}, dataset: {}, children: [], parentNode: null, ownerDocument: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id') el.id = sv; else if (k === 'class') el.className = sv; else if (k === 'type' || k === 'value') el[k] = sv; else if (k === 'disabled' || k === 'checked' || k === 'selected') el[k] = true; else if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = sv; },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null), removeAttribute(k) { at.delete(k); if (k === 'disabled') el.disabled = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); c.parentNode = null; unreg(c); } return c; },
      remove() { el.parentNode?.removeChild?.(el); },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); }, removeEventListener(ev, f) { ls[ev] = (ls[ev] || []).filter((x) => x !== f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev, bubbles: true } : ev; e.target ||= el; e.preventDefault ||= () => {}; e.stopPropagation ||= () => { e._s = true; }; e.stopImmediatePropagation ||= () => { e._i = e._s = true; }; for (const f of (ls[e.type] || []).slice()) { f.call(el, e); if (e._i) break; } if (!e._s && e.bubbles !== false && el.parentNode) el.parentNode.dispatchEvent(e); },
      click() { if (!el.disabled) { el.onclick?.({ type: 'click', target: el, preventDefault() {} }); el.dispatchEvent('click'); } },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; }, scrollIntoView() {},
      closest(s) { for (let c = el; c; c = c.parentNode) if (hit(c, s)) return c; return null; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null, querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.forEach(unreg); el.children.length = 0; el._t = [String(v ?? '')]; },
      get innerHTML() { return ''; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.forEach(unreg); root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')); continue; }
      const t = m[2].toLowerCase();
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc;
      for (const am of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (am[1]) el.setAttribute(am[1], am[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body');
  const doc = {
    body, activeElement: null, createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; }, createElementNS: (_n, t) => { const e = mk(t); e.ownerDocument = doc; return e; },
    getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener: (ev, f, cap = false) => { (dLs[ev] = dLs[ev] || []).push({ f, cap: Boolean(cap) }); },
    removeEventListener: (ev, f, cap = false) => { dLs[ev] = (dLs[ev] || []).filter((x) => !(x.f === f && x.cap === Boolean(cap))); },
    fireDocKey(key) { const e = { type: 'keydown', key, preventDefault() {}, stopPropagation() { this._s = true; }, stopImmediatePropagation() { this._i = this._s = true; } }; for (const h of (dLs.keydown || []).slice().sort((a, b) => Number(b.cap) - Number(a.cap))) { h.f(e); if (e._i || e._s) break; } },
  };
  body.ownerDocument = doc; if (html) parse(body, html); return doc;
}

test('E2-AK1: Step-2 tightening, 1:1 DOM parity, opt-in compact collections & facade invariants', () => {
  const html = readRepo('gui/static/index.html'), app = readRepo('gui/static/app.js'), film = readRepo('gui/static/js/film_wizard.js'), sw = readRepo('gui/static/js/series_wizard.js'), nfo = readRepo('gui/static/js/nfo_editor.js');
  const imps = (s, re) => [...s.matchAll(re)].map((m) => m[1]);
  const v = getStaticAssetVersion();
  const aI = imps(app, /from\s+['"](\.\/js\/[^'"]+)['"]/g), fI = imps(film, /from\s+['"](\.\/[^'"]+)['"]/g), sI = imps(sw, /from\s+['"](\.\/[^'"]+)['"]/g);
  assert.deepEqual([aI.length, fI.length, aI.every((i) => i.endsWith(`?v=${v}`)), fI.every((i) => i.endsWith(`?v=${v}`)), sI.every((i) => i.endsWith(`?v=${v}`))], [12, 3, true, true, true]);
  assert.ok(nfo.replace(/\n$/, '').split('\n').length <= 1073 && new RegExp(`tags_modal_ui\\.js\\?v=${v}`).test(nfo));
  const m0 = html.indexOf('<div id="modal-film-wizard"'), sDoc = mockDom(html.slice(m0, html.indexOf('<!--', m0))), dDoc = mockDom();
  createFilmWizard({ document: dDoc, fetch: async () => jr({}) });
  for (const d of [sDoc, dDoc]) assert.ok(d.getElementById('mw-wizard-tags-container') && d.getElementById('mw-wizard-tags-summary'));
  assert.equal(dDoc.getElementById('mw-wizard-nfo-plot').rows, 2);
  const cDoc = mockDom('<div id="d"></div><div id="c"></div>');
  renderCollectionsPicker(cDoc.getElementById('d'), { idPrefix: 'd' }); renderCollectionsPicker(cDoc.getElementById('c'), { idPrefix: 'c', compact: true });
  assert.deepEqual([cDoc.getElementById('d-collections-help').classList.contains('hidden'), cDoc.getElementById('c-collections-help').classList.contains('hidden'), cDoc.getElementById('c').querySelector('.mw-collections-picker').classList.contains('mw-collections-picker--compact')], [false, true, true]);
});

test('E2-AK2: Modal suggestions w/o auto-check, Vormerken above FSK, missing-FSK modal-only, quick/free tags, A11y & CSS', async () => {
  const profiles = [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }, { id: 'maya', name: 'Maya', tag: 'kind-maya', max_fsk: 12 }, { id: 'gast', name: 'Gast', tag: 'gast-ok', max_fsk: null }];
  assert.deepEqual(nfoMod.evaluateTagProfilesForFsk(profiles, '12', []).items.map((i) => [i.tag, i.suggested, i.selected]), [['kind-leon', false, false], ['kind-maya', true, false], ['gast-ok', true, false]]);
  const doc = mockDom('<div id="host"></div>'); let applied = null, curFsk = '12';
  const bar = nfoMod.renderTagsInlineBar(doc.getElementById('host'), { idPrefix: 't1', getFsk: () => curFsk, getTagConfig: () => ({ tag_profiles: profiles, quick_tags: ['weihnachten'] }), onChange: (t) => { applied = t; } });
  await bar.openModal();
  const dlg = doc.querySelector('.mw-tags-modal-dialog'), cbs = doc.querySelectorAll('.mw-tags-profile-checkbox');
  assert.deepEqual([dlg.getAttribute('role'), dlg.getAttribute('aria-modal'), doc.getElementById('mw-tags-modal-fsk-warning'), cbs.every((c) => !c.checked && !c.disabled)], ['dialog', 'true', null, true]);
  assert.match(doc.getElementById('mw-tags-modal-profiles').textContent, /✓ Vorschlag/);
  const lCb = cbs.find((c) => c.getAttribute('data-profile-tag') === 'kind-leon'); lCb.checked = true; lCb.dispatchEvent({ type: 'change', bubbles: true });
  assert.match(doc.querySelector('.mw-tags-prebook-note').textContent, /Vorgemerkt — aktuell über FSK 6, wird ab FSK 12 sichtbar/);
  doc.querySelector('.mw-tags-quick-btn[data-quick-tag="weihnachten"]').click();
  assert.equal(doc.querySelector('.mw-tags-quick-btn[data-quick-tag="weihnachten"]').getAttribute('aria-pressed'), 'true');
  doc.getElementById('mw-tags-modal-free-input').value = '<b>x</b>'; doc.getElementById('mw-tags-modal-free-add').click();
  assert.equal(doc.getElementById('mw-tags-modal-custom-chips').querySelectorAll('b').length, 0);
  doc.getElementById('mw-tags-modal-apply').click();
  assert.deepEqual([applied, doc.activeElement === bar.openBtn], [['kind-leon', 'weihnachten', '<b>x</b>'], true]);

  curFsk = ''; assert.equal(doc.getElementById('mw-tags-modal-fsk-warning'), null);
  await bar.openModal();
  assert.match(doc.getElementById('mw-tags-modal-fsk-warning').textContent, /Ohne FSK blockt Emby diesen Titel trotz Tag/);
  doc.fireDocKey('Escape');
  assert.deepEqual([nfoMod.isTagsModalOpen(doc), doc.activeElement === bar.openBtn], [false, true]);
  const fullCss = readRepo('gui/static/style.css'), e2Css = fullCss.slice(fullCss.indexOf('ROADMAP #126 E2:'));
  const wizZ = Number((fullCss.match(/\.mw-modal-overlay\s*\{[^}]*z-index:\s*(\d+)/) || [])[1] || 0);
  const tagZ = Number((e2Css.match(/\.mw-tags-modal-overlay\s*\{[^}]*z-index:\s*(\d+)/) || [])[1] || 0);
  assert.ok(e2Css.length > 0 && wizZ > 0 && tagZ > wizZ && !/\bin\s+oklch\b|color-mix\s*\(|color:\s*var\(--accent\)/i.test(e2Css) && /forced-colors:\s*active/.test(e2Css));
});

test('E2-AK3 & E2-AK4 (FE): Film/Series wizards carry metadata_tags, 1-line Step-4/5 summary, ESC isolation & payload', async () => {
  const cfg = { tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: ['gast-ok'] };
  const fDoc = mockDom(), fWiz = createFilmWizard({ document: fDoc, getTagConfig: () => cfg, fetch: async () => jr({ destination: '/nas/Filme/Wall-E (2008)', renames: [], subs: [], junk: [] }) });
  fWiz.open({ mediaType: 'movie', projectName: 'Wall-E.mkv', query: 'Wall-E', autoSearch: false, metadataTags: ['alt-film'] });
  assert.deepEqual(fWiz.getSelectedTags(), ['alt-film']);
  await fWiz.tagsBar.openModal(); fDoc.fireDocKey('Escape');
  assert.deepEqual([nfoMod.isTagsModalOpen(fDoc), fDoc.getElementById('modal-film-wizard').classList.contains('hidden')], [false, false]);
  fWiz.setSelectedTags(['alt-film', 'kind-leon']); await fWiz.goToStep(4); await flush();
  assert.deepEqual([fDoc.getElementById('mw-wizard-tags-summary').textContent, fWiz.buildProcessPayload().tags, fWiz.buildProcessPayload().nfo_overrides.movie.tags], ['Tags: alt-film, kind-leon', ['alt-film', 'kind-leon'], ['alt-film', 'kind-leon']]);

  const sDoc = mockDom('<div id="modal-series-wizard" class="hidden"></div>');
  const sWiz = createSeriesWizard({
    document: sDoc, getTagConfig: () => cfg,
    fetch: async (u) => {
      const s = String(u);
      if (s.includes('/series/detect')) return jr({ found: true, provider: 'tvdb', show_id: '77', show_name: 'Bluey', folder_found: true, metadata_tags: ['alt-serie'], existing_nfo: { title: 'Bluey', year: '2018', plot: 'H', fsk: '0', genres: ['Anim'] } });
      if (s.includes('/api/profiles')) return jr({ profiles: [] });
      if (s.includes('/api/metadata/fetch')) return jr({ fields: { title: 'Bluey', year: '2018', plot: 'H', fsk: '0', genres: ['Anim'] } });
      if (s.includes('/api/fetch-episodes')) return jr({ episodes: { '1': { name: 'E1', season: 1, episode: 1 } } });
      if (s.includes('/api/match-episodes')) return jr({ mappings: { 'Bluey.S01E01.mkv': '1' } });
      return jr({ destination: '/nas/Serien/Bluey', renames: [], subs: [], junk: [] });
    },
  });
  await sWiz.open({ projectName: 'Bluey', files: ['Bluey.S01E01.mkv'], getTagConfig: () => cfg }); await flush();
  assert.deepEqual(sWiz.getSelectedTags(), ['alt-serie']);
  await sWiz.tagsBar.openModal(); sDoc.fireDocKey('Escape');
  assert.deepEqual([nfoMod.isTagsModalOpen(sDoc), sWiz.getState().isOpen], [false, true]);
  sWiz.setSelectedTags(['alt-serie', 'gast-ok']); await sWiz.goToStep(5); await flush();
  assert.deepEqual([sDoc.getElementById('mw-sw-tags-summary').textContent, sWiz.buildSeriesPayload().tags, sWiz.buildSeriesPayload().nfo_overrides.show.tags], ['Tags: alt-serie, gast-ok', ['alt-serie', 'gast-ok'], ['alt-serie', 'gast-ok']]);

  const appSrc = readRepo('gui/static/app.js');
  assert.ok(/currentScannedMetadataTags\s*=\s*Array\.isArray\(data\.metadata_tags\)/.test(appSrc) && /metadataTags:\s*projCtx\.metadataTags/.test(appSrc) && /getTagConfig:\s*getWizardTagConfig/.test(appSrc));
});
