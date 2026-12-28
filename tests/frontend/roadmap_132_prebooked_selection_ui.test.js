import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const { initTagsBatchUI } = await importStaticModule('js/tags_batch_ui.js');
const { invalidateEmbyTagsCache } = await importStaticModule('js/tags_modal_ui.js');
const nfoMod = await importStaticModule('js/nfo_editor.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = () => new Promise((r) => setTimeout(r, 15));
const VOID = new Set(['img', 'input', 'br', 'hr']);

function minDom(html = '') {
  const byId = new Map(), dLs = {}, reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const all = (r, p, o = []) => { for (const c of r.children) { if (p(c)) o.push(c); all(c, p, o); } return o; };
  const txt = (e) => e._t.join('') + e.children.map(txt).join('');
  const mk = (t) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: t.toUpperCase(), type: '', value: '', checked: false, disabled: false, open: false, dataset: {}, children: [], parentNode: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id' || k === 'type' || k === 'value') el[k] = sv; else if (k === 'class') el.className = sv; else if (k === 'disabled' || k === 'checked' || k === 'open') el[k] = true; },
      getAttribute: (k) => at.get(k) ?? null, removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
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
  tag_profiles: [{ id: 'mattheo', name: 'Mattheo', tag: 'Mattheo', max_fsk: 6 }],
  quick_tags: [],
};

const mkItem = (title, media_type, emby_id, fsk, ex = {}) => ({
  title, media_type, emby_id,
  status: ex.status || 'will_add',
  fsk,
  genres: ex.genres || ['Familie'],
  current_tags: ex.current_tags || [],
  prebooked: Boolean(ex.prebooked),
  above_profile_fsk: Boolean(ex.above_profile_fsk),
  tags_to_add: (ex.status || 'will_add') === 'will_add' ? ['Mattheo'] : [],
  tags_to_remove: ex.tags_to_remove || [],
  hints: ex.hints || (ex.above_profile_fsk ? [`Über FSK-Grenze (Mattheo): FSK ${fsk} > FSK 6 — wäre erst ab FSK ${fsk} sichtbar.`] : []),
});

const mkRes = (items, sum = {}, ex = {}) => ({
  ok: true, emby_available: true, scope: ex.scope || 'all_categories', target_tags: ex.target_tags || ['Mattheo'],
  summary: {
    total: items.length, total_found: items.length, max_batch_items: 200, page_size: 200, offset: 0, has_more: false,
    will_add: items.filter((x) => x.status === 'will_add').length,
    already_present: items.filter((x) => x.status === 'already_present').length,
    removable: items.filter((x) => x.tags_to_remove?.length).length,
    prebooked: items.filter((x) => x.prebooked).length,
    prebooked_total: items.filter((x) => x.prebooked).length,
    hidden_already_present: 0, hidden_missing: 0, hidden_skipped: 0, hidden_not_prebooked: 0,
    hidden_fsk: 0, hidden_media_type: 0, hidden_genres: 0, hidden_excluded_tags: 0,
    available_genres_all: ['Action', 'Familie'], available_tags_all: ['Mattheo'], ...sum,
  },
  items, ...ex,
});

const checkedIds = (doc) => doc.querySelectorAll('.mw-tb-item-cb').filter((c) => c.checked).map((c) => c.getAttribute('data-batch-item-id'));
const findCb = (doc, id) => doc.querySelectorAll('.mw-tb-item-cb').find((c) => c.getAttribute('data-batch-item-id') === id);
const clickPresence = (doc, val) => doc.getElementById('tags-batch-presence-filter').querySelectorAll('button').find((b) => b.getAttribute('data-presence') === val).dispatchEvent('click');

test('AK-F1: Missing preview never auto-checks above_profile_fsk items (initial & filter sync) and renders conjunctive hint', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const items = [
    mkItem('Fit0', 'movie', 'm0', 0, { genres: ['Familie'] }),
    mkItem('Fit6', 'tvshow', 's6', 6, { genres: ['Familie'] }),
    mkItem('Over12', 'movie', 'm12', 12, { above_profile_fsk: true, genres: ['Action'] }),
    mkItem('Over16', 'tvshow', 's16', 16, { above_profile_fsk: true, genres: ['Action'] }),
  ];
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      return ok(mkRes(items));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['Mattheo']);
  clickPresence(doc, 'missing');
  await ctrl.runPreview();

  assert.deepEqual(checkedIds(doc), ['m0', 's6']);
  assert.equal(findCb(doc, 'm12').checked, false);
  assert.equal(findCb(doc, 's16').checked, false);
  assert.ok($('tags-batch-list').textContent.includes('Über FSK-Grenze (Mattheo): FSK 12 > FSK 6 — wäre erst ab FSK 12 sichtbar.'));
  assert.ok($('tags-batch-list').textContent.includes('Über FSK-Grenze (Mattheo): FSK 16 > FSK 6 — wäre erst ab FSK 16 sichtbar.'));

  // Filter change (syncAutoSelection) keeps above_profile_fsk items unchecked
  $('tags-batch-filter-media').value = 'movie';
  $('tags-batch-filter-media').dispatchEvent('change');
  assert.deepEqual(checkedIds(doc), ['m0']);
  assert.equal(findCb(doc, 'm12').checked, false);

  // Even filtering specifically to Action (only above_profile_fsk items visible) leaves 0 auto-checked
  $('tags-batch-filter-media').value = 'all';
  $('tags-batch-filter-media').dispatchEvent('change');
  const actionBtn = $('tags-batch-filter-genres').querySelectorAll('.mw-tb-gbtn').find((b) => b.textContent.includes('Action'));
  actionBtn.dispatchEvent('click');
  assert.deepEqual(checkedIds(doc), []);
});

test('AK-F2: Select-visible, select-only-visible & single checkbox intentionally include above_profile_fsk items and send them on Apply', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const applyBodies = [];
  const items = [
    mkItem('Fit0', 'movie', 'm0', 0, { genres: ['Familie'] }),
    mkItem('Over12', 'movie', 'm12', 12, { above_profile_fsk: true, genres: ['Action'] }),
    mkItem('Over16', 'tvshow', 's16', 16, { above_profile_fsk: true, genres: ['Action'] }),
  ];
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u.endsWith('/apply')) {
        applyBodies.push(JSON.parse(o.body));
        return ok({ ok: true, emby_available: true, summary: { applied: 1, error: 0 }, items: [], failed_items: [] });
      }
      return ok(mkRes(items));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['Mattheo']);
  clickPresence(doc, 'missing');
  await ctrl.runPreview();

  // 1) "Alle sichtbaren wählen" picks all visible items including above_profile_fsk
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  assert.deepEqual(checkedIds(doc), ['m0', 'm12', 's16']);

  // 2) Filter to Action & "Nur sichtbare auswählen" keeps only visible above_profile_fsk items
  const actionBtn = $('tags-batch-filter-genres').querySelectorAll('.mw-tb-gbtn').find((b) => b.textContent.includes('Action'));
  actionBtn.dispatchEvent('click');
  $('btn-tags-batch-select-only-visible').dispatchEvent('click');
  assert.deepEqual(checkedIds(doc), ['m12', 's16']);

  // Apply sends both above_profile_fsk IDs
  $('btn-tags-batch-apply').dispatchEvent('click');
  await tick();
  assert.equal(applyBodies.length, 1);
  assert.deepEqual(applyBodies[0].emby_ids.slice().sort(), ['m12', 's16']);

  // 3) Single checkbox click on an above_profile_fsk item selects it & sends it on Apply
  await ctrl.runPreview();
  assert.deepEqual(checkedIds(doc), ['m0']);
  const cb12 = findCb(doc, 'm12');
  cb12.checked = true;
  cb12.dispatchEvent('change');
  assert.deepEqual(checkedIds(doc), ['m0', 'm12']);
  $('btn-tags-batch-apply').dispatchEvent('click');
  await tick();
  assert.equal(applyBodies.length, 2);
  assert.deepEqual(applyBodies[1].emby_ids.slice().sort(), ['m0', 'm12']);
});

test('AK-F3: Skipped-marker ignores untouched above_profile_fsk items, prebooked controls hide at 0, tooltip & synchronous ?v=/budget/ROADMAP #132 invariants', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const applyBodies = [];
  let previewMode = 'missing_zero_pb';
  const missingItems = [
    mkItem('Fit0', 'movie', 'm0', 0),
    mkItem('Fit6', 'movie', 'm6', 6),
    mkItem('Over12', 'movie', 'm12', 12, { above_profile_fsk: true }),
    mkItem('Over18', 'movie', 'm18', 18, { above_profile_fsk: true }),
  ];
  const presentItems = [
    mkItem('Pre12', 'movie', 'p12', 12, { status: 'already_present', prebooked: true, tags_to_remove: ['Mattheo'] }),
  ];
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u.endsWith('/apply')) {
        applyBodies.push(JSON.parse(o.body));
        return ok({ ok: true, emby_available: true, summary: { applied: 1, skipped_recorded: 1, error: 0 }, items: [], failed_items: [] });
      }
      return ok(previewMode === 'present_with_pb' ? mkRes(presentItems) : mkRes(missingItems));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['Mattheo']);
  clickPresence(doc, 'missing');
  await ctrl.runPreview();

  // (a) Untouched above_profile_fsk items do NOT trigger or inflate the skipped marker
  assert.equal($('tags-batch-remember-skipped-wrap').classList.contains('hidden'), true);
  // (b) At prebooked_total === 0, both prebooked counter and filter button stay hidden
  assert.equal($('tags-batch-count-prebooked').classList.contains('hidden'), true);
  assert.equal($('btn-tags-batch-prebooked-filter').classList.contains('hidden'), true);

  // Unchecking 1 FSK-6 item shows exactly "1 abgewählten Titel" (not 3!)
  const cb6 = findCb(doc, 'm6');
  cb6.checked = false;
  cb6.dispatchEvent('change');
  assert.equal($('tags-batch-remember-skipped-wrap').classList.contains('hidden'), false);
  assert.match($('tags-batch-remember-skipped-label').textContent, /^1 abgewählten Titel beim nächsten Mal/);

  // Apply sends only m0 in emby_ids and only m6 in skipped_emby_ids (never m12/m18)
  $('btn-tags-batch-apply').dispatchEvent('click');
  await tick();
  assert.deepEqual(applyBodies[0].emby_ids, ['m0']);
  assert.deepEqual(applyBodies[0].skipped_emby_ids, ['m6']);

  // Present preview with real prebooked item shows precise tooltip wording
  previewMode = 'present_with_pb';
  clickPresence(doc, 'present');
  await ctrl.runPreview();
  assert.equal($('tags-batch-count-prebooked').classList.contains('hidden'), false);
  assert.equal($('btn-tags-batch-prebooked-filter').classList.contains('hidden'), false);
  assert.equal(
    $('btn-tags-batch-prebooked-filter').getAttribute('title'),
    'Nur Titel anzeigen, die trotz höherer FSK dieses Tag bereits vorgemerkt haben',
  );

  // (c) Zero ?v=169 leftovers in gui/static/, synchronous ?v=, 7-file budget <= 7105 & ROADMAP #132 erledigt
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 170, `Expected ?v>=170, got ${v}`);
  const walkStatic = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walkStatic(p) : [p];
  });
  for (const f of walkStatic(path.join(ROOT, 'gui/static'))) {
    if (/\.(html|js|css)$/i.test(f)) {
      assert.equal(fs.readFileSync(f, 'utf8').includes('?v=169'), false, `Unexpected ?v=169 in ${f}`);
    }
  }
  const app = rd('gui/static/app.js'), film = rd('gui/static/js/film_wizard.js'), sw = rd('gui/static/js/series_wizard.js');
  const nfo = rd('gui/static/js/nfo_editor.js'), nfoUi = rd('gui/static/js/nfo_ui.js');
  const appImps = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const filmImps = [...film.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const swImps = [...sw.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.deepEqual([appImps.length, appImps.every((ver) => ver === v), filmImps.length, filmImps.every((ver) => ver === v), swImps.every((ver) => ver === v)], [12, true, 3, true, true]);
  assert.match(nfoUi, new RegExp(`tags_batch_ui\\.js\\?v=${v}`));
  assert.equal(Object.keys(nfoMod).filter((k) => k !== 'default').length, 32);
  assert.ok(nfo.replace(/\n$/, '').split('\n').length <= 1073);

  const prodFiles = ['gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py', 'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py', 'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js'];
  const totalLines = prodFiles.reduce((acc, f) => acc + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(totalLines <= 7105, `7-file line budget exceeded: ${totalLines}`);

  const rm = rd('ROADMAP.md');
  assert.match(rm.slice(rm.indexOf('## 132.')), /- \[x\] \*\*Status:\*\* erledigt/);
});
