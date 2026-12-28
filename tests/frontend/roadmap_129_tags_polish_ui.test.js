import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const { initTagsBatchUI, filterBatchPreviewItems, renderTagsBatchPreview, renderTagsBatchApplyReport } = await importStaticModule('js/tags_batch_ui.js');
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
      _all: (p) => all(el, p), focus() { if (el._doc) el._doc.activeElement = el; },
      querySelector(s) { const m = String(s || '').trim(); return all(el, (c) => m.startsWith('#') ? c.id === m.slice(1) : m.startsWith('.') ? c.classList.contains(m.slice(1)) : c.tagName.toLowerCase() === m.toLowerCase())[0] || null; },
      querySelectorAll(s) { const m = String(s || '').trim(); return all(el, (c) => m.startsWith('#') ? c.id === m.slice(1) : m.startsWith('.') ? c.classList.contains(m.slice(1)) : c.tagName.toLowerCase() === m.toLowerCase()); },
      appendChild(c) { c.parentNode = el; c._doc ||= el._doc; el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && (!el.value || c.getAttribute('selected') !== null)) el.value = c.value; reg(c); return c; },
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
    fireKey(key) { (dLs.keydown || []).slice().forEach((f) => f({ type: 'keydown', key, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} })); },
  };
  const body = mk('body'); body._doc = doc; doc.body = body; parse(body, html);
  return doc;
}

const html = rd('gui/static/index.html');
const batchHtml = html.slice(html.indexOf('<div id="library-tab-tools"'), html.indexOf('<div id="view-settings"')) + html.slice(html.indexOf('<div id="modal-tags-batch-preview"'), html.indexOf('<!-- Modal: Health-Hinweise'));
const baseCfg = {
  media_server: 'emby', emby_enabled: true,
  sync_categories: [{ id: 'cf', name: 'Filme', nas_sub: '/Filme', targets: { nas: '/Filme' } }],
  tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }],
  quick_tags: [],
};
const mkItem = (title, media_type, emby_id, status, fsk, ex = {}) => ({
  title, media_type, emby_id, status, fsk, genres: ex.genres || [],
  prebooked: Boolean(ex.prebooked), raw_rating: ex.raw_rating ?? null,
  other_rating: Boolean(ex.other_rating), missing_fsk: fsk == null,
  tags_to_add: status === 'will_add' ? (ex.tags || ['kind-leon']) : [],
  tags_to_remove: status === 'already_present' ? (ex.tags || ['kind-leon']) : [],
  hints: ex.hints || [],
});
const mkRes = (items, sum = {}, ex = {}) => ({
  ok: true, emby_available: true, scope: ex.scope || 'all_categories', target_tags: ex.target_tags || ['kind-leon'],
  summary: {
    total: items.length, total_found: items.length, max_batch_items: 200, offset: 0, has_more: false,
    will_add: items.filter((x) => x.status === 'will_add').length,
    already_present: items.filter((x) => x.status === 'already_present').length,
    removable: items.filter((x) => x.tags_to_remove?.length).length,
    hidden_already_present: 0, hidden_missing: 0, hidden_skipped: 0, hidden_not_prebooked: 0, hidden_fsk: 0,
    not_in_emby: 0, error: 0,
    prebooked: items.filter((x) => x.prebooked).length,
    prebooked_total: items.filter((x) => x.prebooked).length,
    missing_fsk: items.filter((x) => x.fsk == null).length,
    missing_fsk_total: items.filter((x) => x.fsk == null).length,
    other_rating: items.filter((x) => x.other_rating).length,
    other_rating_total: items.filter((x) => x.other_rating).length,
    only_prebooked: false, fsk_filter: 'all', available_genres: [],
    ...sum,
  },
  items, skipped_items: ex.skipped_items || [], ...ex,
});

test('E2-AK1: Native prebooked button, filter toggle, independent FSK combo, pre-slice reload & sibling confirm banner', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];

  // Native <button type="button"> & sibling #tags-batch-pager-confirm right after #tags-batch-pager in .mw-tb-col-right
  const pbStat = $('tags-batch-count-prebooked');
  assert.deepEqual([pbStat.tagName, pbStat.getAttribute('type'), pbStat.getAttribute('aria-pressed')], ['BUTTON', 'button', 'false']);
  const rightCol = doc.querySelector('.mw-tb-col-right');
  const pagerIdx = rightCol.children.indexOf($('tags-batch-pager'));
  const confirmIdx = rightCol.children.indexOf($('tags-batch-pager-confirm'));
  assert.ok(pagerIdx >= 0 && confirmIdx === pagerIdx + 1, 'pager-confirm must be direct sibling after pager');
  assert.equal($('tags-batch-pager')._all((e) => e.id === 'tags-batch-pager-confirm').length, 0);

  const singleItems = [
    mkItem('Kind 6', 'movie', 'm1', 'already_present', 6),
    mkItem('Vorgemerkt 12', 'movie', 'm2', 'already_present', 12, { prebooked: true }),
    mkItem('Versehen 16', 'movie', 'm3', 'already_present', 16, { prebooked: true }),
    mkItem('Ohne FSK', 'movie', 'm4', 'already_present', null),
  ];
  let serverMode = 'single';
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon'] });
      if (u.endsWith('/preview')) {
        if (serverMode === 'single') return ok(mkRes(singleItems, { missing_fsk: 1, missing_fsk_total: 4 }));
        if (b?.only_prebooked) {
          const pagedPb = serverMode === 'paged_pb';
          return ok(mkRes([mkItem(b?.offset ? 'Vorgemerkt Block 2' : 'Versehen 16', 'movie', b?.offset ? 'm9' : 'm3', 'already_present', 16, { prebooked: true })], {
            total_found: pagedPb ? 260 : 1, has_more: pagedPb && !b?.offset, offset: b?.offset || 0, prebooked: 1, prebooked_total: pagedPb ? 260 : 3, only_prebooked: true, fsk_filter: b?.fsk_filter || 'all',
          }));
        }
        return ok(mkRes([mkItem(b?.offset ? 'Kind Block 2' : 'Kind 6', 'movie', b?.offset ? 'm8' : 'm1', 'already_present', 6)], {
          total_found: 260, has_more: !b?.offset, offset: b?.offset || 0, prebooked: 0, prebooked_total: 3, only_prebooked: false, fsk_filter: b?.fsk_filter || 'all',
        }));
      }
      if (u.endsWith('/apply')) return ok({ ok: true, emby_available: true, summary: { removed: 0, removed_nfo_warning: 1, prebooked: 1, prebooked_total: 1, error: 0 }, items: [], failed_items: [] });
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();

  // Single block: displays prebooked_total & missing_fsk_total, toggles locally (0 fetches) & combines with FSK eq:16!
  assert.deepEqual([pbStat.textContent, $('tags-batch-count-missing-fsk').textContent, $('btn-tags-batch-prebooked-filter').textContent, $('btn-tags-batch-prebooked-filter').classList.contains('hidden')], ['Vorgemerkt: 2', 'Ohne FSK: 4', 'Nur Vorgemerkte (2)', false]);
  const reqsBeforeLocal = reqs.length;
  pbStat.dispatchEvent('click');
  assert.deepEqual([reqs.length, pbStat.getAttribute('aria-pressed'), $('btn-tags-batch-prebooked-filter').getAttribute('aria-pressed')], [reqsBeforeLocal, 'true', 'true']);
  assert.equal($('tags-batch-list')._all((e) => e.tagName === 'LI').length, 2);
  $('tags-batch-filter-fsk').value = 'eq:16'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.equal($('tags-batch-list')._all((e) => e.tagName === 'LI').length, 1);
  assert.match($('tags-batch-list').textContent, /Versehen 16/);
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click');
  assert.equal(pbStat.getAttribute('aria-pressed'), 'false');

  // Multi-block (>200): toggle triggers server pre-slice only_prebooked: true; sibling confirm works even when !isPaged!
  serverMode = 'paged';
  $('btn-tags-batch-preview').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.only_prebooked, reqs.at(-1).b.fsk_filter], [undefined, undefined]);
  assert.equal(pbStat.textContent, 'Vorgemerkt: 3 gesamt');
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.only_prebooked, true);
  assert.equal($('tags-batch-pager').classList.contains('hidden'), true);

  // Mark item for remove, then click prebooked toggle to disable server filter -> sibling confirm appears even though pager is hidden!
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'm3')[0].dispatchEvent('click');
  const reqsBeforeOff = reqs.length;
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.length, $('tags-batch-pager').classList.contains('hidden'), $('tags-batch-pager-confirm').classList.contains('hidden')], [reqsBeforeOff, true, false]);
  assert.match($('tags-batch-pager-confirm-text').textContent, /Neuladen der Liste/);
  assert.equal($('btn-tags-batch-pager-confirm-no').textContent, 'Auswahl behalten');
  $('btn-tags-batch-pager-confirm-yes').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.only_prebooked, undefined);

  // Block-paging forwards active server filters & explicit onlyPrebooked:false resets local flt.onlyPrebooked!
  serverMode = 'paged_pb';
  await ctrl.runPreview({ offset: 0, onlyPrebooked: true, fskFilter: 'eq:16', keepFilters: true });
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.offset, reqs.at(-1).b.only_prebooked, reqs.at(-1).b.fsk_filter], [200, true, 'eq:16']);
  serverMode = 'paged';
  await ctrl.runPreview({ offset: 200, onlyPrebooked: false, fskFilter: 'all', keepFilters: true });
  assert.deepEqual([pbStat.getAttribute('aria-pressed'), $('tags-batch-filter-fsk').value, $('tags-batch-list')._all((e) => e.tagName === 'LI').length], ['false', 'all', 1]);
  assert.match($('tags-batch-list').textContent, /Kind Block 2/);

  // Apply mode disables #tags-batch-count-prebooked
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click'); await tick();
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'm3')[0].dispatchEvent('click');
  await ctrl.runApply({ confirmed: true });
  assert.deepEqual([pbStat.disabled, pbStat.getAttribute('aria-pressed')], [true, 'false']);
});

test('E2-AK2: Grouped FSK dropdown, exact/other/unrated filter, Andere pill (XSS+clip), server FSK search & honest empty states', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];

  // #tags-batch-filter-fsk starts with direct <option value="all"> followed by 3 <optgroup> groups
  const fskSel = $('tags-batch-filter-fsk');
  assert.equal(fskSel.children[0].tagName, 'OPTION');
  assert.equal(fskSel.children[0].value, 'all');
  assert.equal(fskSel.value, 'all');
  const groups = fskSel.children.slice(1);
  assert.deepEqual(groups.map((g) => [g.tagName, g.getAttribute('label'), g.children.map((o) => o.value)]), [
    ['OPTGROUP', 'Genau diese Stufe', ['0', 'eq:6', 'eq:12', 'eq:16', 'eq:18']],
    ['OPTGROUP', 'Bis maximal', ['6', '12', '16', '18']],
    ['OPTGROUP', 'Ohne deutsche FSK', ['unrated', 'other', 'missing']],
  ]);

  // filterBatchPreviewItems covers all FSK values & onlyPrebooked combination
  const sample = [
    mkItem('F0', 'movie', '1', 'will_add', 0),
    mkItem('F6', 'movie', '2', 'will_add', 6),
    mkItem('F12', 'movie', '3', 'will_add', 12, { prebooked: true }),
    mkItem('F16', 'movie', '4', 'will_add', 16, { prebooked: true }),
    mkItem('F18', 'movie', '5', 'will_add', 18),
    mkItem('Unr', 'movie', '6', 'will_add', null),
    mkItem('US', 'movie', '7', 'will_add', null, { other_rating: true, raw_rating: 'PG-13' }),
  ];
  assert.deepEqual([
    filterBatchPreviewItems(sample, { fsk: '0' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'eq:0' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'eq:6' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'eq:12' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'eq:16' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'eq:18' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: '6' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'unrated' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'other' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { fsk: 'missing' }).map((x) => x.title),
    filterBatchPreviewItems(sample, { onlyPrebooked: true, fsk: 'eq:16' }).map((x) => x.title),
  ], [['F0'], ['F0'], ['F6'], ['F12'], ['F16'], ['F18'], ['F0', 'F6'], ['Unr'], ['US'], ['Unr', 'US'], ['F16']]);

  // renderTagsBatchPreview renders Andere: <clipped> XSS-safely
  const host = doc.createElement('div');
  renderTagsBatchPreview(host, mkRes([
    mkItem('PG Film', 'movie', 'o1', 'will_add', null, { other_rating: true, raw_rating: 'PG-13' }),
    mkItem('Long XSS', 'movie', 'o2', 'will_add', null, { other_rating: true, raw_rating: '<b>123456789012345678901234567890</b>' }),
    mkItem('Leer', 'movie', 'o3', 'will_add', null),
  ]), doc);
  assert.equal(host._all((e) => e.tagName === 'B').length, 0);
  const pills = host._all((e) => e.classList.contains('mw-tb-pill')).map((e) => e.textContent);
  assert.ok(pills.includes('Andere: PG-13'));
  assert.ok(pills.some((t) => t.startsWith('Andere: <b>') && t.endsWith('…') && t.length === 'Andere: '.length + 25));
  assert.ok(pills.includes('Ohne FSK'));

  // Paged preview + synchronous FSK dropdown + 3-state server search + 0-hit open filter bar + profile_gap keepFilters
  let respMode = 'paged';
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon'] });
      if (u.endsWith('/preview')) {
        if (respMode === 'empty_fsk') return ok(mkRes([], { total_found: 0, hidden_fsk: 12, fsk_filter: b?.fsk_filter || 'all' }));
        if (respMode === 'empty_pb') return ok(mkRes([], { total_found: 0, hidden_not_prebooked: 5, only_prebooked: true }));
        if (respMode === 'empty_skip') return ok(mkRes([], { total_found: 0, hidden_skipped: 3 }));
        if (b?.scope === 'profile_gap') {
          return ok(mkRes([mkItem('A', 'movie', 'g1', 'will_add', 0, { genres: ['Horror', 'Familie'] })], {
            total_found: 240, has_more: true, available_genres: ['Horror', 'Familie'], fsk_filter: b?.fsk_filter || 'all',
          }, { scope: 'profile_gap' }));
        }
        return ok(mkRes([
          mkItem('US Film', 'movie', 'u1', 'already_present', null, { other_rating: true, raw_rating: 'PG-13' }),
          mkItem('FSK 16', 'movie', 'u2', 'already_present', 16),
        ], { total_found: 260, has_more: true, other_rating: 1, other_rating_total: 5, fsk_filter: b?.fsk_filter || 'all' }));
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();
  assert.deepEqual([$('tags-batch-count-other-rating').classList.contains('hidden'), $('tags-batch-count-other-rating').textContent, $('btn-tags-batch-fsk-server-search').classList.contains('hidden')], [false, 'Andere Einstufung: 5', true]);

  // Dropdown change is synchronous (0 fetches) and reveals server search button on paged results
  const reqsBeforeChange = reqs.length;
  fskSel.value = 'eq:16'; fskSel.dispatchEvent('change');
  assert.deepEqual([reqs.length, $('btn-tags-batch-fsk-server-search').classList.contains('hidden'), $('btn-tags-batch-fsk-server-search').textContent], [reqsBeforeChange, false, 'Filter auf alle Blöcke anwenden']);

  // Trigger server FSK search returning 0 items -> filter bar stays OPEN & button offers cancel without aria-pressed!
  respMode = 'empty_fsk';
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.fsk_filter, 'eq:16');
  assert.deepEqual([$('tags-batch-filters').classList.contains('hidden'), $('btn-tags-batch-fsk-server-search').classList.contains('hidden'), $('btn-tags-batch-fsk-server-search').textContent, $('btn-tags-batch-fsk-server-search').getAttribute('aria-pressed')], [false, false, 'Gesamtfilter aufheben', null]);
  assert.match($('tags-batch-list').textContent, /FSK-Stufe/);

  // Changing dropdown to another FSK value switches button back to search; changing to 'all' cancels server FSK search directly!
  fskSel.value = 'other'; fskSel.dispatchEvent('change');
  assert.equal($('btn-tags-batch-fsk-server-search').textContent, 'Filter auf alle Blöcke anwenden');
  respMode = 'paged';
  fskSel.value = 'all'; fskSel.dispatchEvent('change'); await tick();
  assert.deepEqual([reqs.at(-1).b.fsk_filter, fskSel.value], [undefined, 'all']);

  // Cancel server FSK search via button reloads unfiltered
  fskSel.value = 'eq:16'; fskSel.dispatchEvent('change');
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.fsk_filter, 'eq:16');
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.fsk_filter, fskSel.value], [undefined, 'all']);

  // Filter reset reloads unfiltered when server filter is active
  fskSel.value = 'other'; fskSel.dispatchEvent('change');
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.fsk_filter, 'other');
  $('btn-tags-batch-filter-reset').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.fsk_filter, fskSel.value], [undefined, 'all']);

  // Honest empty states for hidden_not_prebooked & hidden_skipped
  respMode = 'empty_pb'; await ctrl.runPreview({ onlyPrebooked: true, keepFilters: true });
  assert.match($('tags-batch-list').textContent, /vorgemerkten Titel/i);
  respMode = 'empty_skip'; await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /Alle 3 offenen Titel wurden beim letzten Mal übersprungen/);

  // profile_gap with keepFilters: true does NOT overwrite manually cleared excluded genres!
  respMode = 'paged';
  $('tags-batch-scope-select').value = 'profile_gap'; $('tags-batch-scope-select').dispatchEvent('change');
  await ctrl.runPreview();
  // Horror was auto-excluded; click Horror genre button to toggle it back off
  const horrorBtn = $('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Horror'));
  assert.equal(horrorBtn.getAttribute('data-genre-mode'), 'exclude');
  horrorBtn.dispatchEvent('click');
  assert.equal($('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Horror')).getAttribute('data-genre-mode'), 'off');
  fskSel.value = '0'; fskSel.dispatchEvent('change');
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.equal($('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Horror')).getAttribute('data-genre-mode'), 'off');
});

test('E2-AK3: Visible skipped marker, 3-flag guard, filtered-out isolation, skip-only apply/report & profile_gap', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  const items = [
    mkItem('A', 'movie', 'm1', 'will_add', 0, { genres: ['Familie'] }),
    mkItem('B', 'movie', 'm2', 'will_add', 6, { genres: ['Familie'] }),
    mkItem('C', 'movie', 'm3', 'will_add', 16, { genres: ['Horror'] }),
  ];
  let omitGapTargetTags = false;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon', 'weihnachten'] });
      if (u.endsWith('/preview')) {
        const res = mkRes(items, {}, { scope: b?.scope || 'all_categories', target_tags: b?.scope === 'profile_gap' ? ['kind-leon'] : b?.tags });
        if (omitGapTargetTags && b?.scope === 'profile_gap') delete res.target_tags;
        return ok(res);
      }
      if (u.endsWith('/apply')) {
        const added = (b?.emby_ids || []).length, skipped = (b?.skipped_emby_ids || []).length;
        return ok({ ok: true, emby_available: true, summary: { applied: added, removed: 0, skipped_recorded: skipped, error: 0 }, items: [], failed_items: [] });
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  // In 'all' mode -> remember-skipped stays hidden
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();
  assert.equal($('tags-batch-remember-skipped-wrap').classList.contains('hidden'), true);

  // With >= 2 tags in 'missing' mode -> remember-skipped stays hidden
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  ctrl.setSelectedTags(['kind-leon', 'weihnachten']);
  await ctrl.runPreview();
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].checked = false;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].dispatchEvent('change');
  assert.equal($('tags-batch-remember-skipped-wrap').classList.contains('hidden'), true);

  // Single tag + missing mode: single uncheck auto-enables rememberSkipped!
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();
  const cb1 = () => $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0];
  const cb2 = () => $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm2')[0];
  const cb3 = () => $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm3')[0];
  cb3().checked = false; cb3().dispatchEvent('change');
  assert.deepEqual([$('tags-batch-remember-skipped-wrap').classList.contains('hidden'), $('tags-batch-remember-skipped').checked], [false, true]);
  assert.equal($('btn-tags-batch-apply').textContent, '2 Titel jetzt taggen (+1 übersprungen merken)');

  // Filter FSK <= 6 hides m3 (FSK 16) -> m3 is NO LONGER counted or sent in skipped_emby_ids!
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.equal($('tags-batch-remember-skipped-wrap').classList.contains('hidden'), true);
  assert.equal($('btn-tags-batch-apply').textContent, '2 Titel jetzt taggen');
  await ctrl.runApply();
  assert.equal('skipped_emby_ids' in reqs.filter((r) => r.u.endsWith('/apply')).at(-1).b, false);

  // Unchecking ALL items individually -> falls back to false, Apply disabled; manual check enables Skip-only apply!
  await ctrl.runPreview();
  cb1().checked = false; cb1().dispatchEvent('change');
  cb2().checked = false; cb2().dispatchEvent('change');
  cb3().checked = false; cb3().dispatchEvent('change');
  assert.deepEqual([$('tags-batch-remember-skipped-wrap').classList.contains('hidden'), $('tags-batch-remember-skipped').checked, $('btn-tags-batch-apply').disabled, $('btn-tags-batch-apply').textContent], [false, false, true, 'Änderungen anwenden']);
  $('tags-batch-remember-skipped').checked = true; $('tags-batch-remember-skipped').dispatchEvent('change');
  assert.deepEqual([$('btn-tags-batch-apply').disabled, $('btn-tags-batch-apply').textContent], [false, '3 Titel als übersprungen merken']);
  await ctrl.runApply();
  const skipOnlyApply = reqs.filter((r) => r.u.endsWith('/apply')).at(-1);
  assert.deepEqual(['emby_ids' in skipOnlyApply.b, skipOnlyApply.b.skipped_emby_ids], [false, ['m1', 'm2', 'm3']]);
  assert.equal($('tags-batch-report').textContent, 'Ergebnis: 3 als übersprungen gemerkt (Emby & NFOs unverändert), 0 Fehler.');
  assert.equal(reqs.at(-1).u, '/api/nas/tags-batch/preview');

  // Manual check followed by filter hiding all deselected items clears hidden rememberSkipped state (no invisible true state)
  await ctrl.runPreview();
  cb3().checked = false; cb3().dispatchEvent('change');
  $('tags-batch-remember-skipped').checked = true; $('tags-batch-remember-skipped').dispatchEvent('change');
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.deepEqual([$('tags-batch-remember-skipped-wrap').classList.contains('hidden'), $('tags-batch-remember-skipped').checked], [true, false]);

  // Bulk deselect guard: deselect-visible -> check m1/m2 -> uncheck m2 does NOT auto-enable or send skipped_emby_ids!
  await ctrl.runPreview();
  $('btn-tags-batch-deselect-visible').dispatchEvent('click');
  cb1().checked = true; cb1().dispatchEvent('change');
  cb2().checked = true; cb2().dispatchEvent('change');
  cb2().checked = false; cb2().dispatchEvent('change');
  assert.equal($('tags-batch-remember-skipped').checked, false);
  await ctrl.runApply();
  const bulkApply = reqs.filter((r) => r.u.endsWith('/apply')).at(-1);
  assert.deepEqual([bulkApply.b.emby_ids, 'skipped_emby_ids' in bulkApply.b], [['m1'], false]);

  // select-only-visible dropping hidden items also engages bulk-deselect guard (no skipped_emby_ids sent!)
  await ctrl.runPreview();
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  $('btn-tags-batch-select-only-visible').dispatchEvent('click');
  $('btn-tags-batch-filter-reset').dispatchEvent('click');
  cb2().checked = false; cb2().dispatchEvent('change');
  assert.equal($('tags-batch-remember-skipped').checked, false);
  await ctrl.runApply();
  const onlyVisApply = reqs.filter((r) => r.u.endsWith('/apply')).at(-1);
  assert.deepEqual([onlyVisApply.b.emby_ids, 'skipped_emby_ids' in onlyVisApply.b], [['m1'], false]);

  // Works on profile_gap (both target_tags main path AND lastPl.profile_id/gapProfSel fallback)
  $('tags-batch-scope-select').value = 'profile_gap'; $('tags-batch-scope-select').dispatchEvent('change');
  await ctrl.runPreview();
  cb1().checked = false; cb1().dispatchEvent('change');
  assert.deepEqual([$('tags-batch-remember-skipped-wrap').classList.contains('hidden'), $('tags-batch-remember-skipped').checked], [false, true]);
  assert.match($('tags-batch-remember-skipped-label').textContent, /kind-leon/);
  omitGapTargetTags = true;
  await ctrl.runPreview();
  assert.equal(reqs.at(-1).b.profile_id, 'leon');
  cb1().checked = false; cb1().dispatchEvent('change');
  assert.match($('tags-batch-remember-skipped-label').textContent, /kind-leon/);
});

test('E2-AK4: Skipped disclosure, XSS-safe list, single/all restore, busy release before reload & sibling status banner', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];

  // #tags-batch-skipped-status is a sibling OUTSIDE #tags-batch-skipped-details
  const det = $('tags-batch-skipped-details'), stBox = $('tags-batch-skipped-status');
  assert.equal(det._all((e) => e.id === 'tags-batch-skipped-status').length, 0);
  assert.equal(det.parentNode, stBox.parentNode);

  let failRestore = false;
  let skippedStore = [
    { emby_id: 'sk1', title: 'Alpha<img src=x>', media_type: 'movie', fsk: null, raw_rating: 'PG-13', other_rating: true, skipped_at: '2026-12-27T20:00:00Z' },
    { emby_id: 'sk2', title: 'Beta Serie', media_type: 'tvshow', fsk: 6, raw_rating: null, other_rating: false, skipped_at: '2026-12-27T21:00:00Z' },
  ];
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon'] });
      if (u.endsWith('/preview')) {
        return ok(mkRes([mkItem('Offen', 'movie', 'm1', 'will_add', 0)], {
          hidden_skipped: skippedStore.length, skipped_total_for_tag: skippedStore.length,
        }, { skipped_items: skippedStore.slice() }));
      }
      if (u.endsWith('/skipped/restore')) {
        if (failRestore) return ok({ ok: false, error: 'Speicherfehler simuliert' }, 500);
        if (b?.restore_all) {
          const n = skippedStore.length; skippedStore = [];
          return ok({ ok: true, tag: b.tag, restored: n, remaining: 0, skipped_items: [] });
        }
        const rmSet = new Set(b?.emby_ids || []);
        const before = skippedStore.length;
        skippedStore = skippedStore.filter((x) => !rmSet.has(x.emby_id));
        return ok({ ok: true, tag: b.tag, restored: before - skippedStore.length, remaining: skippedStore.length, skipped_items: skippedStore.slice() });
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();

  assert.deepEqual([$('tags-batch-count-hidden-skipped').classList.contains('hidden'), $('tags-batch-count-hidden-skipped').textContent], [false, 'Übersprungen ausgeblendet: 2']);
  assert.deepEqual([det.classList.contains('hidden'), $('tags-batch-skipped-summary').textContent], [false, 'Beim letzten Mal übersprungen (2)']);
  assert.match($('tags-batch-skipped-hint').textContent, /Lokal für ‚kind-leon‘ gemerkt — Emby und NFOs bleiben unberührt/);
  assert.equal($('tags-batch-skipped-list')._all((e) => e.tagName === 'IMG').length, 0);
  assert.match($('tags-batch-skipped-list').textContent, /Andere: PG-13/);

  // Single restore WITHOUT manual selection -> immediately reloads preview (busy released before runPreview!)
  const restoreBtn1 = $('tags-batch-skipped-list')._all((e) => e.getAttribute('data-restore-skipped-id') === 'sk1')[0];
  restoreBtn1.dispatchEvent('click'); await tick();
  const restoreCall = reqs.find((r) => r.u.endsWith('/skipped/restore'));
  assert.deepEqual(restoreCall.b, { tag: 'kind-leon', emby_ids: ['sk1'] });
  assert.equal(reqs.at(-1).u, '/api/nas/tags-batch/preview');
  assert.equal($('tags-batch-skipped-summary').textContent, 'Beim letzten Mal übersprungen (1)');

  // Error handling during restore reports via setErr
  failRestore = true;
  $('btn-tags-batch-restore-all-skipped').dispatchEvent('click'); await tick();
  assert.match($('tags-batch-error-inline').textContent, /Speicherfehler simuliert/);
  failRestore = false;

  // Restore all WITH active manual selection -> preserves selection, hides <details>, shows sibling #tags-batch-skipped-status!
  const cbM1 = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0];
  cbM1.checked = false; cbM1.dispatchEvent('change');
  const reqsBeforeAll = reqs.length;
  $('btn-tags-batch-restore-all-skipped').dispatchEvent('click'); await tick();
  assert.equal(reqs.length, reqsBeforeAll + 1);
  assert.deepEqual(reqs.at(-1), { u: '/api/nas/tags-batch/skipped/restore', b: { tag: 'kind-leon', restore_all: true } });
  assert.deepEqual([det.classList.contains('hidden'), stBox.classList.contains('hidden')], [true, false]);
  assert.match(stBox.textContent, /zurückgeholt.*nächsten Vorschau/);
  assert.deepEqual(ctrl.getSelectedItemIds(), []);
});

test('E2-AK5: 5-theme WCAG-AA CSS, strict forced-colors, synchronous ?v=, project invariants & ROADMAP #129 erledigt', () => {
  const css = rd('gui/static/style.css');
  for (const m of ['ROADMAP #126 E1:', 'ROADMAP #126 E3', 'ROADMAP #127 E1:', 'ROADMAP #127 E2:', 'ROADMAP #127 UX-Polish', 'ROADMAP #127 UX-Feinschliff:', 'ROADMAP #128 Tag im Mittelpunkt & Entfernen', 'ROADMAP #128 UX-Feinschliff E3', 'ROADMAP #129 Stapel-Tagging Feinschliff (5-Theme WCAG-AA)']) {
    assert.ok(css.includes(m), `Missing CSS marker: ${m}`);
  }
  const s129 = css.slice(css.indexOf('ROADMAP #129 Stapel-Tagging Feinschliff'));
  assert.match(s129, /#tags-batch-count-prebooked\{[^}]*font:inherit;cursor:pointer/);
  assert.match(s129, /#tags-batch-count-prebooked:disabled/);
  assert.match(s129, /:focus-visible/);
  assert.match(s129, /@media\s*\(max-width:\s*640px\)[\s\S]*min-height:36px/);
  assert.match(s129, /@media\s*\(forced-colors:\s*active\)/);
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(s129), false);

  // Strict single-keyword CSS system colors inside EVERY forced-colors block (brace-balanced extraction)
  const fcBlocks = [];
  for (const hm of s129.matchAll(/@media\s*\(forced-colors:\s*active\)\s*\{/g)) {
    let depth = 1, pos = hm.index + hm[0].length;
    while (pos < s129.length && depth > 0) {
      if (s129[pos] === '{') depth += 1;
      else if (s129[pos] === '}') depth -= 1;
      pos += 1;
    }
    assert.equal(depth, 0, 'Unbalanced @media (forced-colors: active) block');
    fcBlocks.push(s129.slice(hm.index + hm[0].length, pos - 1));
  }
  assert.ok(fcBlocks.length >= 1, 'Expected at least one forced-colors block');
  const fcAll = fcBlocks.join('\n');
  assert.ok(fcAll.includes('ButtonText') && fcAll.includes('HighlightText') && fcAll.includes('GrayText'));
  const sysCol = /^(?:ButtonFace|ButtonText|ButtonBorder|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText)$/i;
  for (const m of fcAll.matchAll(/(?:^|[;{\s])(color|background|outline)\s*:\s*([^;}\n]+)/gi)) {
    assert.match(m[2].trim(), sysCol, `forced-colors ${m[1]} must be single system color keyword, got: ${m[2]}`);
  }

  // Synchronous ?v= & all project invariants
  const v = getStaticAssetVersion();
  const app = rd('gui/static/app.js'), film = rd('gui/static/js/film_wizard.js'), sw = rd('gui/static/js/series_wizard.js');
  const nfo = rd('gui/static/js/nfo_editor.js'), nfoUi = rd('gui/static/js/nfo_ui.js'), ts = rd('gui/static/js/tags_settings_ui.js');
  const appImps = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const filmImps = [...film.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const swImps = [...sw.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.deepEqual([appImps.length, appImps.every((ver) => ver === v), filmImps.length, filmImps.every((ver) => ver === v), swImps.every((ver) => ver === v)], [12, true, 3, true, true]);
  assert.ok(!/^\s*import\s+/m.test(ts));
  assert.ok(nfo.replace(/\n$/, '').split('\n').length <= 1073);
  assert.equal(Object.keys(nfoMod).filter((k) => k !== 'default').length, 32);
  assert.match(nfoUi, new RegExp(`tags_batch_ui\\.js\\?v=${v}`));

  // 7-file production line budget <= 7105
  const prodFiles = ['gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py', 'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py', 'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js'];
  const totalLines = prodFiles.reduce((acc, f) => acc + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(totalLines <= 7105, `7-file line budget exceeded: ${totalLines}`);

  // ROADMAP #129 marked erledigt
  const rm = rd('ROADMAP.md');
  assert.match(rm.slice(rm.indexOf('## 129.')), /- \[x\] \*\*Status:\*\* erledigt/);
});

test('E3-AK1 & E3-AK2: Prebooked preservation on FSK search/pager, non-double-counted FSK status, scope-aware labels, dropdown cancel-revert & paged empty hint', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  let modeCfg = 'paged_local_pb';
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'Kids', items: [{}] }] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon'] });
      if (u.endsWith('/preview')) {
        if (modeCfg === 'all_other') {
          return ok(mkRes([mkItem('US', 'movie', 'u1', 'already_present', null, { other_rating: true, raw_rating: 'PG-13' })], {
            missing_fsk: 5, missing_fsk_total: 5, other_rating: 5, other_rating_total: 5, prebooked: 1, prebooked_total: 1,
          }));
        }
        const isSmallFiltered = b?.fsk_filter === 'eq:16' && !b?.only_prebooked;
        return ok(mkRes([
          mkItem('Kind 6', 'movie', 'm1', 'already_present', 6),
          mkItem('Vorgemerkt 16', 'movie', 'm2', 'already_present', 16, { prebooked: true }),
        ], {
          total_found: isSmallFiltered ? 2 : 240, has_more: !isSmallFiltered && !b?.offset, offset: b?.offset || 0,
          prebooked: 1, prebooked_total: 1,
          missing_fsk: 2, missing_fsk_total: 5, other_rating: 1, other_rating_total: 2,
          only_prebooked: Boolean(b?.only_prebooked), fsk_filter: b?.fsk_filter || 'all',
        }, { scope: b?.scope || 'collection' }));
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  $('tags-batch-scope-select').value = 'collection'; $('tags-batch-scope-select').dispatchEvent('change');
  $('tags-batch-collection-select').value = 'c1';
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();

  // E3-AK2.1: missing_fsk_total (5) - other_rating_total (2) = 3; prebooked_total (1) === prebooked (1) -> no 'gesamt'
  assert.deepEqual([
    $('tags-batch-count-missing-fsk').textContent,
    $('tags-batch-count-other-rating').textContent,
    $('tags-batch-count-prebooked').textContent,
  ], ['Ohne FSK: 3', 'Andere Einstufung: 2', 'Vorgemerkt: 1']);

  // E3-AK2.2 & E3-AK2.4: unified pre-filter button label & paged empty hint points to 200er-Block & left button
  $('tags-batch-filter-fsk').value = 'eq:18'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.deepEqual([
    $('btn-tags-batch-fsk-server-search').textContent,
    $('btn-tags-batch-fsk-server-search').getAttribute('aria-pressed'),
  ], ['Filter auf alle Blöcke anwenden', null]);
  assert.match($('tags-batch-list').textContent, /200er-Block.*Filter auf alle Blöcke anwenden/);

  // E3-AK1.2: Toggle 'Nur Vorgemerkte' (on paged, awaits server reload), then trigger FSK server search -> preserves only_prebooked: true!
  $('tags-batch-filter-fsk').value = 'eq:16'; $('tags-batch-filter-fsk').dispatchEvent('change');
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click'); await tick();
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.fsk_filter, reqs.at(-1).b.only_prebooked], ['eq:16', true]);
  assert.equal($('btn-tags-batch-fsk-server-search').getAttribute('aria-pressed'), null);

  // Cancel FSK server search via button ALSO preserves only_prebooked: true (even when flt.onlyPrebooked was toggled locally on a single-block filtered result)!
  await ctrl.runPreview({ offset: 0, onlyPrebooked: false, fskFilter: 'eq:16', keepFilters: true });
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click'); await tick();
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.fsk_filter, reqs.at(-1).b.only_prebooked], [undefined, true]);

  // Pager preserves active prebooked filter as well
  await ctrl.runPreview({ offset: 0, onlyPrebooked: false, fskFilter: 'all', keepFilters: true });
  $('btn-tags-batch-prebooked-filter').dispatchEvent('click'); await tick();
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.offset, reqs.at(-1).b.only_prebooked], [200, true]);

  // E3-AK2.3: Dropdown change to 'all' while server FSK search is active triggers confirm when manual selection exists, and cancelling reverts fltFsk.value!
  await ctrl.runPreview({ offset: 0, onlyPrebooked: false, fskFilter: 'eq:16', keepFilters: true });
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'm2')[0].dispatchEvent('click');
  const reqsBeforeAllDrop = reqs.length;
  $('tags-batch-filter-fsk').value = 'all'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.deepEqual([reqs.length, $('tags-batch-pager-confirm').classList.contains('hidden'), $('btn-tags-batch-pager-confirm-no').textContent], [reqsBeforeAllDrop, false, 'Auswahl behalten']);
  $('btn-tags-batch-pager-confirm-no').dispatchEvent('click');
  assert.deepEqual([$('tags-batch-filter-fsk').value, $('btn-tags-batch-fsk-server-search').textContent], ['eq:16', 'Gesamtfilter aufheben']);

  // E3-AK2.1: When all missing FSK items are other_rating, #tags-batch-count-missing-fsk stays hidden
  modeCfg = 'all_other';
  await ctrl.runPreview({ offset: 0, onlyPrebooked: false, fskFilter: 'all', keepFilters: false });
  assert.deepEqual([$('tags-batch-count-missing-fsk').classList.contains('hidden'), $('tags-batch-count-other-rating').classList.contains('hidden')], [true, false]);
});

test('E3-AK3: Confirm scrollIntoView & labels, restoreSkipped plural/focus chain, prebooked hints, skip-only selCnt, all-mode hint & CSS E3 polish', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const scrollCalls = [];
  $('tags-batch-pager-confirm').scrollIntoView = (o) => scrollCalls.push(['pager', o]);
  $('tags-batch-remove-confirm').scrollIntoView = (o) => scrollCalls.push(['remove', o]);

  let skippedStore = [
    { emby_id: 'sk1', title: 'Eins', media_type: 'movie', fsk: 6, raw_rating: null, other_rating: false, skipped_at: '2026-12-27T20:00:00Z' },
    { emby_id: 'sk2', title: 'Zwei', media_type: 'movie', fsk: 6, raw_rating: null, other_rating: false, skipped_at: '2026-12-27T20:05:00Z' },
    { emby_id: 'sk3', title: 'Drei', media_type: 'movie', fsk: 6, raw_rating: null, other_rating: false, skipped_at: '2026-12-27T20:10:00Z' },
  ];
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon'] });
      if (u.endsWith('/preview')) {
        return ok(mkRes([
          mkItem('Offen 1', 'movie', 'm1', 'will_add', 0),
          mkItem('Vorhanden', 'movie', 'm2', 'already_present', 12, { prebooked: true }),
        ], { total_found: 240, has_more: true, hidden_skipped: skippedStore.length, skipped_total_for_tag: skippedStore.length }, { skipped_items: skippedStore.slice() }));
      }
      if (u.endsWith('/skipped/restore')) {
        if (b?.restore_all) {
          const n = skippedStore.length; skippedStore = [];
          return ok({ ok: true, tag: b.tag, restored: n, remaining: 0, skipped_items: [] });
        }
        const rmSet = new Set(b?.emby_ids || []);
        const before = skippedStore.length;
        skippedStore = skippedStore.filter((x) => !rmSet.has(x.emby_id));
        return ok({ ok: true, tag: b.tag, restored: before - skippedStore.length, remaining: skippedStore.length, skipped_items: skippedStore.slice() });
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['kind-leon']);
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  await ctrl.runPreview();

  // E3-AK3.3 & E3-AK3.4: prebooked title/aria-label & all-mode skipped hint
  assert.ok($('tags-batch-count-prebooked').getAttribute('title').length > 10);
  assert.match($('tags-batch-count-prebooked').getAttribute('aria-label'), /Vorgemerkt: 1/);
  assert.ok($('btn-tags-batch-prebooked-filter').getAttribute('title').length > 10);
  assert.match($('tags-batch-skipped-hint').textContent, /Automatisches Ausblenden greift in „Nur ohne dieses Tag“ und im Familien-Check/);

  // E3-AK3.1: Pager confirm uses 'Bleiben' + scrollIntoView; remove confirm calls scrollIntoView
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'm2')[0].dispatchEvent('click');
  $('btn-tags-batch-next-page').dispatchEvent('click');
  assert.equal($('btn-tags-batch-pager-confirm-no').textContent, 'Bleiben');
  await ctrl.runApply();
  assert.deepEqual(scrollCalls, [['pager', { block: 'nearest' }], ['remove', { block: 'nearest' }]]);
  $('btn-tags-batch-remove-confirm-no').dispatchEvent('click');

  // E3-AK3.4: Skip-only selCnt text
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview();
  const cbM1 = () => $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0];
  cbM1().checked = false; cbM1().dispatchEvent('change');
  $('tags-batch-remember-skipped').checked = true; $('tags-batch-remember-skipped').dispatchEvent('change');
  assert.match($('tags-batch-selection-count').textContent, /^Geplant: 1 Titel lokal als übersprungen merken/);

  // E3-AK3.2: Restore without reload -> focus goes to next .mw-tb-restore-btn, then on restore_all (2 items) plural 'erscheinen' & focus on #tags-batch-skipped-status (tabindex="-1")!
  const firstRestoreBtn = $('tags-batch-skipped-list')._all((e) => e.getAttribute('data-restore-skipped-id') === 'sk1')[0];
  firstRestoreBtn.dispatchEvent('click'); await tick();
  assert.equal(doc.activeElement?.getAttribute('data-restore-skipped-id'), 'sk2');
  $('btn-tags-batch-restore-all-skipped').dispatchEvent('click'); await tick();
  assert.match($('tags-batch-skipped-status').textContent, /Alle 2 übersprungenen Titel wurden zurückgeholt — erscheinen/);
  assert.deepEqual([$('tags-batch-skipped-status').getAttribute('tabindex'), doc.activeElement], ['-1', $('tags-batch-skipped-status')]);

  // E3-AK3.5: CSS polish checks
  const s129 = rd('gui/static/style.css').slice(rd('gui/static/style.css').indexOf('ROADMAP #129 Stapel-Tagging Feinschliff'));
  assert.match(s129, /#tags-batch-count-prebooked\{[^}]*font:inherit;cursor:pointer;font-weight:600/);
  assert.match(s129, /body\.theme-superfood-light\s+#modal-tags-batch-preview\s+#tags-batch-count-prebooked:hover:not\(:disabled\)\{background:#fef3c7;border-color:#d97706;filter:none\}/);
  assert.match(s129, /@media\s*\(max-width:\s*640px\)[\s\S]*#btn-tags-batch-restore-all-skipped[\s\S]*\.mw-tb-remember-skipped\{min-height:36px\}/);
  assert.match(s129, /@media\s*\(forced-colors:\s*active\)[\s\S]*#btn-tags-batch-restore-all-skipped\{background:ButtonFace;color:ButtonText/);
  assert.match(s129, /@media\s*\(forced-colors:\s*active\)[\s\S]*\.mw-tb-pill-other,[\s\S]*\.mw-tb-skipped-details\{background:Canvas;color:CanvasText/);
});
