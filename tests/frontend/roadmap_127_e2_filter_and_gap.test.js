import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importStaticModule } from './_cache_version.js';

const { initTagsBatchUI, filterBatchPreviewItems, isTagsBatchModalOpen } = await importStaticModule('js/tags_batch_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8'), VOID = new Set(['img', 'input', 'br', 'hr']), ok = (d) => ({ ok: true, status: 200, json: async () => d }), tick = () => new Promise((r) => setTimeout(r, 10));

function minDom(html) {
  const byId = new Map(), reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); }, all = (r, p, o = []) => { for (const c of r.children) { if (p(c)) o.push(c); all(c, p, o); } return o; }, txt = (e) => e._t.join('') + e.children.map(txt).join('');
  const mk = (t) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: t.toUpperCase(), type: '', value: '', checked: false, disabled: false, children: [], _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id' || k === 'type' || k === 'value') el[k] = sv; else if (k === 'class') el.className = sv; else if (k === 'disabled' || k === 'checked') el[k] = true; },
      getAttribute: (k) => at.get(k) ?? null, _all: (p) => all(el, p), focus() {},
      appendChild(c) { el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && !el.value) el.value = c.value; reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).slice().forEach((f) => f.call(el, e)); },
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&')); continue; }
      const t = m[2].toLowerCase(); if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); for (const a of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (a[1]) el.setAttribute(a[1], a[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t)) st.push(el);
    }
  };
  const body = mk('body'); parse(body, html);
  return { body, createElement: mk, getElementById: (id) => byId.get(id) || null, addEventListener() {}, removeEventListener() {} };
}

const h = rd('gui/static/index.html'), bHtml = h.slice(h.indexOf('<div id="library-tab-tools"'), h.indexOf('<div id="view-settings"')) + h.slice(h.indexOf('<div id="modal-tags-batch-preview"'), h.indexOf('<!-- Modal: Health-Hinweise'));
const it = (title, media_type, emby_id, status, fsk, genres = []) => ({ title, media_type, emby_id, status, fsk, genres, tags_to_add: status === 'will_add' ? ['kind-leon'] : [], hints: [] });
const mkR = (items, sum = {}, ex = {}) => ({ ok: true, emby_available: true, summary: { total: items.length, total_found: items.length, truncated: false, max_batch_items: 200, offset: 0, has_more: false, will_add: items.filter((x) => x.status === 'will_add').length, already_present: 0, not_in_emby: 0, error: 0, prebooked: 0, missing_fsk: 0, available_genres: [], ...sum }, items, ...ex });
const cfg = { sync_categories: [{ id: 'cf', name: 'Filme', nas_sub: '/F', targets: { nas: '/F' } }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }, { id: 'gast', name: 'Gast', tag: 'gast-ok', max_fsk: null }], quick_tags: [] };

test('E2-AK3 & E2-AK4: Filters, checkboxes, emby_ids, paging, Familien-Check, CSS & docs', async () => {
  const s = [it('Pad', 'movie', '1', 'will_add', 0, ['Fam']), it('Bluey', 'tvshow', '2', 'will_add', 6, ['Ani', 'Fam']), it('Grusel', 'movie', '3', 'will_add', 16, ['Horror']), it('Geheim', 'tvshow', '4', 'already_present', null, ['Myst'])];
  assert.deepEqual([filterBatchPreviewItems(s, { status: 'will_add', fsk: 6 }).map((x) => x.title), filterBatchPreviewItems(s, { fsk: 'missing' }).map((x) => x.title), filterBatchPreviewItems(s, { mediaType: 'tvshow', query: 'blu' }).map((x) => x.title), filterBatchPreviewItems(s, { includeGenres: ['fam', 'horror'], excludeGenres: ['horror'] }).map((x) => x.title)], [['Pad', 'Bluey'], ['Geheim'], ['Bluey'], ['Pad', 'Bluey']]);

  const doc = minDom(bHtml), $ = (id) => doc.getElementById(id), reqs = [];
  const p0 = mkR([it('Pad', 'movie', 'm1', 'will_add', 0, ['Ani', 'bad"[<b>xss</b>]']), it('Grusel', 'movie', 'm2', 'will_add', 16, ['Horror']), it('Alt', 'tvshow', 's1', 'already_present', null)], { total_found: 450, truncated: true, has_more: true, already_present: 1, prebooked: 1, missing_fsk: 1, available_genres: ['Ani', 'bad"[<b>xss</b>]', 'Horror'] });
  const p2 = mkR([it('S2', 'movie', 'm201', 'will_add', 6, ['Fam'])], { total_found: 450, truncated: true, offset: 200, has_more: true, available_genres: ['Fam'] });
  const pg = mkR([it('Pad', 'movie', 'm1', 'will_add', 0, ['Fam'])], { gap_excluded_missing_fsk: 2, gap_excluded_above_fsk: 5, gap_already_tagged: 9 }, { scope: 'profile_gap' });
  const ctrl = initTagsBatchUI({ doc, getSettings: () => cfg, fetch: async (u, o = {}) => { const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b }); return ok(u === '/api/collections' ? { collections: [{ id: 'c1', name: 'Fam', items: [{}] }] } : u.endsWith('/preview') ? (b?.scope === 'profile_gap' ? pg : ((b?.offset || 0) >= 200 ? p2 : p0)) : mkR([], { applied: b.emby_ids.length }, { failed_items: [] })); } });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') }); $('tags-batch-scope-select').value = 'collection'; $('tags-batch-scope-select').dispatchEvent('change'); ctrl.setPresenceFilter('missing'); ctrl.setSelectedTags(['kind-leon']); await ctrl.runPreview();
  assert.deepEqual([$('tags-batch-count-prebooked').classList.contains('hidden'), $('tags-batch-count-missing-fsk').classList.contains('hidden'), $('tags-batch-filter-genres')._all((e) => e.tagName === 'B').length, $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') !== null).map((c) => [c.getAttribute('data-batch-item-id'), c.checked])], [false, false, 0, [['m1', true], ['m2', true]]]);
  $('tags-batch-filter-genres').children[0].dispatchEvent('click'); assert.equal($('tags-batch-filter-genres').children[0].getAttribute('data-genre-mode'), 'include');
  $('tags-batch-filter-genres').children[0].dispatchEvent('click'); assert.equal($('tags-batch-filter-genres').children[0].getAttribute('data-genre-mode'), 'exclude');
  $('btn-tags-batch-filter-reset').dispatchEvent('click'); assert.equal($('tags-batch-filter-genres').children[0].getAttribute('data-genre-mode'), 'off');
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.deepEqual([ctrl.getSelectedItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [['m1'], true]);
  assert.match($('tags-batch-selection-count').textContent, /Geplant: \+1 von 2 im Block zum Ergänzen gewählt.*1 von 3 sichtbar/);
  $('btn-tags-batch-filter-reset').dispatchEvent('click');
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.equal($('tags-batch-hidden-selected-warn').classList.contains('hidden'), false);
  assert.match($('tags-batch-selection-count').textContent, /Geplant: \+2 von 2 im Block zum Ergänzen gewählt.*1 von 3 sichtbar.*1 ausgefiltert/);
  $('btn-tags-batch-select-only-visible').dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [['m1'], true]);
  $('btn-tags-batch-deselect-visible').dispatchEvent('click'); assert.equal($('btn-tags-batch-apply').disabled, true);
  $('btn-tags-batch-select-visible').dispatchEvent('click'); assert.equal($('btn-tags-batch-apply').disabled, false);
  assert.match($('btn-tags-batch-next-page').textContent, /Nächster Block \(201–400\)/);
  const reqCountBeforePage = reqs.length;
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.length, $('tags-batch-pager-confirm').classList.contains('hidden')], [reqCountBeforePage, false]);
  $('btn-tags-batch-pager-confirm-yes').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.offset, ctrl.getSelectedItemIds(), $('tags-batch-count-prebooked').classList.contains('hidden'), $('tags-batch-pager-confirm').classList.contains('hidden')], [200, ['m201'], true, true]);
  await ctrl.runApply();
  const lastApply1 = reqs.filter((r) => r.u.endsWith('/apply')).at(-1);
  assert.deepEqual([lastApply1.u, lastApply1.b.emby_ids, lastApply1.b.offset], ['/api/nas/tags-batch/apply', ['m201'], undefined]);

  assert.match($('btn-open-tags-family-check').textContent, /Familien-Check…/);
  $('btn-open-tags-family-check').dispatchEvent('click'); await tick();
  assert.deepEqual([isTagsBatchModalOpen(doc), $('tags-batch-scope-select').value, $('tags-batch-tags-section').classList.contains('hidden'), $('tags-batch-gap-profile-select').children.map((o) => o.value)], [true, 'profile_gap', true, ['leon']]);
  $('tags-batch-gap-category-select').value = 'cf'; $('tags-batch-gap-category-select').dispatchEvent('change');
  await ctrl.runPreview();
  assert.deepEqual(reqs.at(-1).b, { scope: 'profile_gap', profile_id: 'leon', category_id: 'cf' });
  assert.match($('tags-batch-gap-exclusions').textContent, /2 ohne FSK.*5 über FSK-Grenze.*9 bereits getaggt/);
  await ctrl.runApply();
  const lastApply2 = reqs.filter((r) => r.u.endsWith('/apply')).at(-1);
  assert.deepEqual(lastApply2.b, { scope: 'profile_gap', profile_id: 'leon', category_id: 'cf', emby_ids: ['m1'] });

  const css = rd('gui/static/style.css'), e2Css = css.slice(css.indexOf('ROADMAP #127 E2:')), api = rd('API.md'), rm = rd('ROADMAP.md');
  assert.ok(e2Css.length > 300 && !/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(e2Css) && /@media\s*\(max-width:\s*640px\)/.test(e2Css) && /@media\s*\(forced-colors:\s*active\)/.test(e2Css) && /:focus-visible/.test(e2Css));
  for (const tok of ['profile_gap', 'offset', 'available_genres', 'gap_excluded_missing_fsk', 'gap_excluded_above_fsk', 'gap_already_tagged', 'emby_ids']) assert.ok(api.includes(tok));
  assert.match(rm.slice(rm.indexOf('## 127.')), /- \[x\] \*\*Status:\*\* erledigt/);
});

test('E2-Review-Fix: saving profiles via manage dialog invalidates active preview & Escape respects active #modal-folder-picker', async () => {
  const docListeners = {};
  const doc = minDom(`${bHtml}<div id="modal-folder-picker" class="mw-modal-overlay"></div>`);
  const origCreate = doc.createElement;
  const attachHelpers = (el) => {
    el.dataset = el.dataset || {};
    el.querySelector = (sel) => {
      const m = String(sel || '').trim();
      if (m.startsWith('#')) return doc.getElementById(m.slice(1));
      if (m.startsWith('.')) return el._all((c) => c.classList.contains(m.slice(1)))[0] || null;
      return el._all((c) => c.tagName.toLowerCase() === m.toLowerCase())[0] || null;
    };
    el.querySelectorAll = (sel) => el._all((c) => String(sel || '').startsWith('.') ? c.classList.contains(sel.slice(1)) : c.tagName.toLowerCase() === String(sel || '').toLowerCase());
    el.removeAttribute = () => {};
    el.remove = () => { el.classList.add('hidden'); };
    const origAppend = el.appendChild;
    el.appendChild = (c) => { attachHelpers(c); return origAppend(c); };
    return el;
  };
  doc.createElement = (t) => attachHelpers(origCreate(t));
  attachHelpers(doc.body);
  doc.addEventListener = (ev, f) => { (docListeners[ev] = docListeners[ev] || []).push(f); };
  doc.removeEventListener = (ev, f) => { docListeners[ev] = (docListeners[ev] || []).filter((x) => x !== f); };
  doc.querySelector = (s) => doc.body.querySelector(s);
  const $ = (id) => doc.getElementById(id), reqs = [];
  const liveCfg = { sync_categories: [{ id: 'cf', name: 'Filme', nas_sub: '/F', targets: { nas: '/F' } }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: [] };
  const pg = mkR([it('Pad', 'movie', 'm1', 'will_add', 0, ['Fam'])], { gap_excluded_missing_fsk: 0, gap_excluded_above_fsk: 0, gap_already_tagged: 0 }, { scope: 'profile_gap' });
  const ctrl = initTagsBatchUI({
    doc,
    getSettings: () => liveCfg,
    onTagSettingsUpdated: ({ tag_profiles, quick_tags }) => { liveCfg.tag_profiles = tag_profiles; liveCfg.quick_tags = quick_tags; },
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/settings' && o.method === 'POST') return ok({ status: 'success', tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon-neu', max_fsk: 6 }], quick_tags: [] });
      if (u.endsWith('/preview')) return ok(pg);
      return ok(mkR([], { applied: 0 }, { failed_items: [] }));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-family-check'), initialScope: 'profile_gap' });
  await ctrl.runPreview();
  assert.deepEqual([$('btn-tags-batch-apply').disabled, ctrl.getSelectedItemIds()], [false, ['m1']]);

  $('btn-tags-batch-gap-manage').dispatchEvent('click'); await tick();
  assert.ok($('modal-tags-manage'));
  $('btn-tags-manage-save').dispatchEvent('click'); await tick();
  assert.deepEqual([$('btn-tags-batch-apply').disabled, ctrl.getSelectedItemIds(), liveCfg.tag_profiles[0].tag], [true, [], 'kind-leon-neu']);

  $('modal-folder-picker').classList.add('active');
  (docListeners.keydown || []).slice().forEach((fn) => fn({ type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} }));
  assert.equal(isTagsBatchModalOpen(doc), true);
  $('modal-folder-picker').classList.remove('active');
  (docListeners.keydown || []).slice().forEach((fn) => fn({ type: 'keydown', key: 'Escape', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} }));
  assert.equal(isTagsBatchModalOpen(doc), false);
});
