import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const { initTagsBatchUI } = await importStaticModule('js/tags_batch_ui.js');
const { invalidateEmbyTagsCache } = await importStaticModule('js/tags_modal_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = () => new Promise((r) => setTimeout(r, 15));
const VOID = new Set(['img', 'input', 'br', 'hr']);

function minDom(html = '', { blurOnDisable = false } = {}) {
  const byId = new Map(), dLs = {}, reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const all = (r, p, o = []) => { for (const c of r.children) { if (p(c)) o.push(c); all(c, p, o); } return o; };
  const txt = (e) => e._t.join('') + e.children.map(txt).join('');
  const mk = (t) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = ''; let dis = false;
    const el = {
      tagName: t.toUpperCase(), type: '', value: '', checked: false, open: false, dataset: {}, children: [], parentNode: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get disabled() { return dis; },
      set disabled(v) {
        dis = Boolean(v);
        if (blurOnDisable && dis && el._doc?.activeElement === el) el._doc.activeElement = el._doc.body;
      },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id' || k === 'type' || k === 'value') el[k] = sv; else if (k === 'class') el.className = sv; else if (k === 'disabled' || k === 'checked' || k === 'open') el[k] = true; },
      getAttribute: (k) => at.get(k) ?? null, removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
      _all: (p) => all(el, p),
      contains(node) { let cur = node; while (cur) { if (cur === el) return true; cur = cur.parentNode; } return false; },
      focus() { if (!el.disabled && el._doc) el._doc.activeElement = el; },
      querySelector(s) { const m = String(s || '').trim(); return all(el, (c) => m.startsWith('#') ? c.id === m.slice(1) : m.startsWith('.') ? c.classList.contains(m.slice(1)) : c.tagName.toLowerCase() === m.toLowerCase())[0] || null; },
      querySelectorAll(s) { const m = String(s || '').trim(); return all(el, (c) => m.startsWith('#') ? c.id === m.slice(1) : m.startsWith('.') ? c.classList.contains(m.slice(1)) : c.tagName.toLowerCase() === m.toLowerCase()); },
      appendChild(c) { c.parentNode = el; c._doc ||= el._doc; el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && !el.value) el.value = c.value; reg(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); c.parentNode = null; } return c; },
      remove() { el.parentNode?.removeChild?.(el); },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; e.stopPropagation ||= () => {}; e.stopImmediatePropagation ||= () => {}; (ls[e.type] || []).slice().forEach((f) => f.call(el, e)); },
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')); continue; }
      const t = m[2].toLowerCase(); if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); for (const a of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (a[1]) el.setAttribute(a[1], a[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t)) st.push(el);
    }
  };
  const doc = {
    body: null, activeElement: null, createElement: (t) => { const e = mk(t); e._doc = doc; return e; }, getElementById: (id) => byId.get(id) || null,
    querySelector: (s) => doc.body.querySelector(s), querySelectorAll: (s) => doc.body.querySelectorAll(s),
    addEventListener(ev, f) { (dLs[ev] = dLs[ev] || []).push(f); },
    removeEventListener(ev, f) { dLs[ev] = (dLs[ev] || []).filter((x) => x !== f); },
  };
  const body = mk('body'); body._doc = doc; doc.body = body; parse(body, html);
  return doc;
}

const html = rd('gui/static/index.html');
const batchHtml = html.slice(html.indexOf('<div id="library-tab-tools"'), html.indexOf('<div id="view-settings"'))
  + html.slice(html.indexOf('<div id="modal-tags-batch-preview"'), html.indexOf('<!-- Modal: Health-Hinweise'));

const baseCfg = {
  media_server: 'emby', emby_enabled: true,
  sync_categories: [{ id: 'cf', name: 'Filme', nas_sub: '/Filme', targets: { nas: '/Filme' } }],
  tag_profiles: [
    { id: 'emilia', name: 'Emilia', tag: 'emilia', max_fsk: 6 },
    { id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 12 },
  ],
  quick_tags: ['weihnachten', 'ostern'],
};

const mkItem = (title, media_type, emby_id, status, fsk, ex = {}) => ({
  title, media_type, emby_id, status, fsk,
  genres: ex.genres || ['Familie'],
  current_tags: ex.current_tags || [],
  prebooked: Boolean(ex.prebooked),
  tags_to_add: status === 'will_add' ? (ex.tags || ['emilia']) : [],
  tags_to_remove: status === 'already_present' ? (ex.tags || ['emilia']) : [],
  hints: [],
});

const mkRes = (items, sum = {}, ex = {}) => ({
  ok: true, emby_available: true, scope: ex.scope || 'all_categories', target_tags: ex.target_tags || ['emilia'],
  summary: {
    total: items.length, total_found: items.length, max_batch_items: 200, page_size: 200, offset: 0, has_more: false,
    will_add: items.filter((x) => x.status === 'will_add').length,
    already_present: items.filter((x) => x.status === 'already_present').length,
    removable: items.filter((x) => x.tags_to_remove?.length).length,
    hidden_already_present: 0, hidden_missing: 0, hidden_skipped: 0, hidden_not_prebooked: 0,
    hidden_fsk: 0, hidden_media_type: 0, hidden_genres: 0, hidden_excluded_tags: 0,
    available_genres_all: ['Familie', 'Horror'], available_tags_all: ['emilia'], ...sum,
  },
  items, ...ex,
});

test('AK1: Blockgröße flex:0 0 auto CSS fix, ID-scoped .hidden & exact .mw-tb-col-left DOM order', () => {
  const css = rd('gui/static/style.css');
  assert.match(css, /#modal-tags-batch-preview\s+\.mw-tb-step\s*>\s*\.mw-tb-fld\s*\{\s*flex:\s*0\s+0\s+auto\s*\}/);
  assert.match(css, /#modal-tags-batch-preview\s+\.mw-tb-setup-bar\.hidden\s*,\s*#modal-tags-batch-preview\s+\.mw-tb-setup-body\.hidden\s*\{\s*display:\s*none\s*\}/);

  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const colLeft = doc.querySelector('.mw-tb-col-left');
  assert.deepEqual(colLeft.children.map((c) => c.id), [
    'tags-batch-setup-bar',
    'tags-batch-setup-body',
    'tags-batch-filters',
    'tags-batch-core-hint',
    'tags-batch-asymmetry-details',
  ]);
  assert.deepEqual($('tags-batch-setup-body').children.map((c) => c.id || c.className), [
    'tags-batch-step-1',
    'tags-batch-step-2',
    'mw-tb-preview-cta',
  ]);
  assert.ok($('tags-batch-step-2').contains($('tags-batch-page-size')));
  assert.equal($('btn-tags-batch-setup-toggle').getAttribute('aria-controls'), 'tags-batch-setup-body');
  assert.equal($('btn-tags-batch-setup-toggle').getAttribute('aria-expanded'), 'false');
});

test('AK2: Initial open() and reopen after collapsed session keep setup expanded and scrollTop reset', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const colLeft = doc.querySelector('.mw-tb-col-left');
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['emilia'] });
      return ok(mkRes([mkItem('Paddington', 'movie', 'm1', 'will_add', 0)]));
    },
  });

  colLeft.scrollTop = 120;
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  assert.deepEqual([
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('tags-batch-setup-body').classList.contains('hidden'),
    colLeft.scrollTop,
  ], [true, false, 0]);

  ctrl.setSelectedTags(['emilia']);
  await ctrl.runPreview();
  assert.deepEqual([
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('tags-batch-setup-body').classList.contains('hidden'),
  ], [false, true]);

  ctrl.close({ restoreFocus: false });
  colLeft.scrollTop = 95;
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  assert.deepEqual([
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('tags-batch-setup-body').classList.contains('hidden'),
    colLeft.scrollTop,
  ], [true, false, 0]);
});

test('AK3: Auto-collapse after preview with hits and XSS-safe summary formatting across scopes & tags', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const colLeft = doc.querySelector('.mw-tb-col-left');
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'Familien-Abend', items: [{}, {}] }] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (b?.scope === 'profile_gap') return ok(mkRes([mkItem('Pad', 'movie', 'm1', 'will_add', 0)], { page_size: 50 }, { scope: 'profile_gap', target_tags: ['emilia'] }));
      return ok(mkRes([mkItem('Pad', 'movie', 'm1', 'will_add', 0)], { page_size: b?.page_size || 200 }, { scope: b?.scope || 'all_categories', target_tags: b?.tags || ['emilia'] }));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  colLeft.scrollTop = 180;
  ctrl.setSelectedTags(['<img src=x onerror=1>']);
  await ctrl.runPreview();
  assert.deepEqual([
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('btn-tags-batch-setup-toggle').getAttribute('aria-expanded'),
    $('btn-tags-batch-setup-toggle').textContent,
    $('tags-batch-filters').classList.contains('hidden'),
    colLeft.scrollTop,
    $('tags-batch-setup-summary').children.length,
    $('tags-batch-setup-summary').textContent,
  ], [
    true, false, 'false', 'Ändern', false, 0, 0,
    '<img src=x onerror=1> · Alle Kategorien · Nur mit diesem Tag · 200er-Block',
  ]);

  // 2 tags, collection, missing
  $('tags-batch-scope-select').value = 'collection'; $('tags-batch-scope-select').dispatchEvent('change');
  $('tags-batch-collection-select').value = 'c1';
  ctrl.setPresenceFilter('missing');
  ctrl.setSelectedTags(['emilia', 'weihnachten']);
  await ctrl.runPreview();
  assert.equal($('tags-batch-setup-summary').textContent, 'emilia, weihnachten · Familien-Abend (2) · Noch nicht alle gewählten Tags · 200er-Block');

  // >2 tags, category, all
  $('tags-batch-scope-select').value = 'category'; $('tags-batch-scope-select').dispatchEvent('change');
  $('tags-batch-category-select').value = 'cf';
  ctrl.setPresenceFilter('all');
  ctrl.setSelectedTags(['emilia', 'weihnachten', 'ostern']);
  await ctrl.runPreview();
  assert.equal($('tags-batch-setup-summary').textContent, 'emilia, weihnachten (+1) · Filme (/Filme) · Alle Titel · 200er-Block');

  // folder with trailing slash
  $('tags-batch-scope-select').value = 'folder'; $('tags-batch-scope-select').dispatchEvent('change');
  $('tags-batch-folder-input').value = '/volume1/video/Filme/Kinder/';
  ctrl.setPresenceFilter('present');
  ctrl.setSelectedTags(['emilia']);
  await ctrl.runPreview();
  assert.equal($('tags-batch-setup-summary').textContent, 'emilia · Kinder · Nur mit diesem Tag · 200er-Block');

  // profile_gap with pageSize 50 & specific category
  $('tags-batch-scope-select').value = 'profile_gap'; $('tags-batch-scope-select').dispatchEvent('change');
  $('tags-batch-gap-profile-select').value = 'emilia';
  $('tags-batch-gap-category-select').value = 'cf';
  $('tags-batch-page-size').value = '50'; $('tags-batch-page-size').dispatchEvent('change');
  await ctrl.runPreview({ pageSize: 50 });
  assert.equal($('tags-batch-setup-summary').textContent, 'Familien-Check: Emilia (FSK ≤ 6) · Filme (/Filme) · 50er-Block');
});

test('AK4: Manual toggle, local filter preserves open setup, page_size confirm cancel, flicker guard & inv() reopen', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  let resolveSlow = null;
  let pageMode = 'page1';
  let lastPreviewReq = null;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u === '/api/nas/tags-batch/preview') lastPreviewReq = b;
      if (pageMode === 'slow') {
        return new Promise((res) => { resolveSlow = () => res(ok(mkRes([mkItem('B2', 'movie', 'm2', 'will_add', 0)], { total_found: 100, page_size: 50, offset: 50, has_more: false }, { target_tags: ['emilia'] }))); });
      }
      return ok(mkRes([mkItem('A1', 'movie', 'm1', 'will_add', 0), mkItem('A2', 'movie', 'm3', 'will_add', 12)], { total_found: 100, page_size: b?.page_size || 50, offset: b?.offset || 0, has_more: true }, { target_tags: b?.tags || ['emilia'] }));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia']);
  ctrl.setPresenceFilter('missing');
  $('tags-batch-page-size').value = '50'; $('tags-batch-page-size').dispatchEvent('change');
  await ctrl.runPreview({ pageSize: 50 });
  assert.equal($('tags-batch-setup-body').classList.contains('hidden'), true);

  // Manual expand
  $('btn-tags-batch-setup-toggle').dispatchEvent('click');
  assert.deepEqual([
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('btn-tags-batch-setup-toggle').getAttribute('aria-expanded'),
    $('btn-tags-batch-setup-toggle').textContent,
  ], [false, 'true', 'Einklappen']);

  // Local filtering & item toggle keep manually expanded setup OPEN
  $('tags-batch-filter-query').value = 'A1'; $('tags-batch-filter-query').dispatchEvent('input');
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  const cb = $('tags-batch-list').querySelector('.mw-tb-item-cb');
  cb.checked = false; cb.dispatchEvent('change');
  assert.equal($('tags-batch-setup-body').classList.contains('hidden'), false);

  // Open page_size confirm, then collapse manually -> confirm cancels, pageSize reverts, focus on toggle
  $('tags-batch-page-size').value = '100'; $('tags-batch-page-size').dispatchEvent('change');
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), false);
  $('btn-tags-batch-setup-toggle').dispatchEvent('click');
  assert.deepEqual([
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('tags-batch-pager-confirm').classList.contains('hidden'),
    $('tags-batch-pager-confirm-text').textContent,
    $('btn-tags-batch-pager-confirm-no').textContent,
    $('tags-batch-page-size').value,
    doc.activeElement,
    $('btn-tags-batch-setup-toggle').getAttribute('aria-expanded'),
    $('btn-tags-batch-setup-toggle').textContent,
  ], [true, true, '', 'Bleiben', '50', $('btn-tags-batch-setup-toggle'), 'false', 'Ändern']);

  // Pager reload with keepFilters: true keeps collapsed setup CLOSED during in-flight fetch (no flicker!)
  pageMode = 'slow';
  const nextClick = (async () => {
    $('btn-tags-batch-next-page').dispatchEvent('click');
    await tick();
    $('btn-tags-batch-pager-confirm-yes').dispatchEvent('click');
  })();
  await tick();
  assert.deepEqual([
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('btn-tags-batch-setup-toggle').disabled,
  ], [false, true, true]);
  resolveSlow();
  await nextClick;
  await tick();
  assert.deepEqual([
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('btn-tags-batch-setup-toggle').disabled,
    lastPreviewReq?.page_size,
  ], [false, true, false, 50]);

  // Changing tag/scope (inv()) reopens setup; next preview updates summary & collapses
  pageMode = 'page1';
  ctrl.setSelectedTags(['kind-leon']);
  assert.deepEqual([
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('tags-batch-setup-body').classList.contains('hidden'),
  ], [true, false]);
  await ctrl.runPreview({ pageSize: 50 });
  assert.equal($('tags-batch-setup-body').classList.contains('hidden'), true);
  assert.match($('tags-batch-setup-summary').textContent, /^kind-leon · /);
});

test('AK5: Zero-hit & error invariants keep setup open (never empty left col) and preserve server-filtered 0-hit & auto-continue', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  let scenario = 'ok_items';
  let resolveAutoReload = null;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u.endsWith('/apply')) {
        if (scenario === 'apply_500') return ok({ ok: false, error: 'Serverfehler' }, 500);
        return ok({ ok: true, emby_available: true, summary: { applied: 1, error: 0 }, items: [], failed_items: [] });
      }
      if (scenario === 'preview_500') return ok({ ok: false, error: 'Vorschau-Fehler' }, 500);
      if (scenario === 'zero_plain') return ok(mkRes([], { total_found: 0 }));
      if (scenario === 'zero_filtered') return ok(mkRes([], { total_found: 0, only_prebooked: true, hidden_not_prebooked: 3 }));
      if (scenario === 'auto_reload_slow') {
        return new Promise((res) => { resolveAutoReload = () => res(ok(mkRes([mkItem('Next', 'movie', 'm9', 'will_add', 0)]))); });
      }
      return ok(mkRes([mkItem('Hit', 'movie', 'm1', 'will_add', 0)], { total_found: 1 }, { target_tags: b?.tags || ['emilia'] }));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });

  // (a) Validation error (no tag)
  await ctrl.runPreview();
  assert.deepEqual([$('tags-batch-setup-body').classList.contains('hidden'), $('tags-batch-setup-bar').classList.contains('hidden')], [false, true]);

  // (b) HTTP 500 on runPreview
  ctrl.setSelectedTags(['emilia']);
  scenario = 'preview_500';
  await ctrl.runPreview();
  assert.deepEqual([$('tags-batch-setup-body').classList.contains('hidden'), $('tags-batch-setup-bar').classList.contains('hidden')], [false, true]);

  // (c) 0-hit without server filters -> setup stays visible
  scenario = 'zero_plain';
  await ctrl.runPreview();
  assert.deepEqual([$('tags-batch-setup-body').classList.contains('hidden'), $('tags-batch-setup-bar').classList.contains('hidden'), $('tags-batch-filters').classList.contains('hidden')], [false, true, true]);

  // (e) 0-hit WITH active server filter -> filters visible & setup collapsed
  scenario = 'zero_filtered';
  await ctrl.runPreview({ onlyPrebooked: true });
  assert.deepEqual([$('tags-batch-setup-body').classList.contains('hidden'), $('tags-batch-setup-bar').classList.contains('hidden'), $('tags-batch-filters').classList.contains('hidden')], [true, false, false]);

  // (d) Apply HTTP 500 -> mode==='apply', setup visible, setupBar hidden
  scenario = 'ok_items';
  ctrl.setPresenceFilter('missing');
  await ctrl.runPreview();
  assert.equal($('tags-batch-setup-body').classList.contains('hidden'), true);
  scenario = 'apply_500';
  await ctrl.runApply();
  assert.deepEqual([$('tags-batch-setup-body').classList.contains('hidden'), $('tags-batch-setup-bar').classList.contains('hidden')], [false, true]);

  // (f) Error-free Apply with Auto-Continue stays collapsed during slow auto-reload and stays collapsed on hits, opens on 0 hits
  scenario = 'ok_items';
  await ctrl.runPreview();
  assert.equal($('tags-batch-setup-body').classList.contains('hidden'), true);
  scenario = 'auto_reload_slow';
  const applyP = ctrl.runApply();
  await tick();
  assert.deepEqual([
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('btn-tags-batch-setup-toggle').disabled,
  ], [true, false, true]);
  resolveAutoReload();
  await applyP;
  assert.deepEqual([
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('tags-batch-setup-bar').classList.contains('hidden'),
    $('btn-tags-batch-setup-toggle').disabled,
  ], [true, false, false]);

  scenario = 'zero_plain';
  await ctrl.runApply();
  assert.deepEqual([
    $('tags-batch-setup-body').classList.contains('hidden'),
    $('tags-batch-setup-bar').classList.contains('hidden'),
  ], [false, true]);
});

test('AK6: Real-browser blur-safe focus on toggle after busy=false, synchronous ?v=, CSS forced-colors & mobile 36px, budget & ROADMAP #131', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml, { blurOnDisable: true }), $ = (id) => doc.getElementById(id);
  let busyDuringFocus = null;
  const origFocus = $('btn-tags-batch-setup-toggle').focus.bind($('btn-tags-batch-setup-toggle'));
  $('btn-tags-batch-setup-toggle').focus = () => {
    busyDuringFocus = $('btn-tags-batch-setup-toggle').disabled;
    origFocus();
  };

  let disabledWhenBusy = null;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      disabledWhenBusy = $('btn-tags-batch-setup-toggle').disabled;
      return ok(mkRes([mkItem('Pad', 'movie', 'm1', 'will_add', 0)]));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia']);
  $('btn-tags-batch-preview').focus();
  assert.equal(doc.activeElement, $('btn-tags-batch-preview'));
  await ctrl.runPreview();

  assert.deepEqual([
    disabledWhenBusy,
    busyDuringFocus,
    $('btn-tags-batch-setup-toggle').disabled,
    doc.activeElement,
  ], [true, false, false, $('btn-tags-batch-setup-toggle')]);

  // No ?v=168 remnants anywhere in gui/static/
  const walkStatic = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walkStatic(p) : [p];
  });
  for (const f of walkStatic(path.join(ROOT, 'gui/static'))) {
    if (/\.(html|js|css)$/i.test(f)) {
      assert.equal(fs.readFileSync(f, 'utf8').includes('?v=168'), false, `Unexpected ?v=168 in ${f}`);
    }
  }
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 169, `Expected ?v>=169, got ${v}`);
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));

  // 7-file production line budget <= 7105 & nfo_editor.js <= 1073
  const prodFiles = ['gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py', 'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py', 'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js'];
  assert.ok(rd('gui/static/js/nfo_editor.js').replace(/\n$/, '').split('\n').length <= 1073);
  assert.ok(prodFiles.reduce((acc, f) => acc + rd(f).replace(/\n$/, '').split('\n').length, 0) <= 7105);

  // CSS #131 checks: focus-visible, mobile 36px, strict forced-colors system colors
  const css = rd('gui/static/style.css');
  const s131 = css.slice(css.indexOf('/* ROADMAP #131'));
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(s131), false);
  assert.ok(s131.includes('#btn-tags-batch-setup-toggle:focus-visible'));
  assert.match(s131, /@media\s*\(max-width:\s*640px\)[\s\S]*#btn-tags-batch-setup-toggle\{[^}]*min-height:36px/);

  const fcBlocks = [];
  for (const hm of s131.matchAll(/@media\s*\(forced-colors:\s*active\)\s*\{/g)) {
    let depth = 1, pos = hm.index + hm[0].length;
    while (pos < s131.length && depth > 0) {
      if (s131[pos] === '{') depth += 1;
      else if (s131[pos] === '}') depth -= 1;
      pos += 1;
    }
    assert.equal(depth, 0);
    fcBlocks.push(s131.slice(hm.index + hm[0].length, pos - 1));
  }
  assert.ok(fcBlocks.length >= 1);
  const sysCol = /^(?:ButtonFace|ButtonText|ButtonBorder|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText)$/i;
  for (const m of fcBlocks.join('\n').matchAll(/(?:^|[;{\s])(color|background|outline)\s*:\s*([^;}\n]+)/gi)) {
    assert.match(m[2].trim(), sysCol, `forced-colors ${m[1]} must be single system color keyword, got: ${m[2]}`);
  }

  // ROADMAP #131 marked erledigt
  const rm = rd('ROADMAP.md');
  assert.match(rm.slice(rm.indexOf('## 131.')), /- \[x\] \*\*Status:\*\* erledigt/);
});
