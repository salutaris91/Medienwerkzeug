import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const {
  initTagsBatchUI,
  filterBatchPreviewItems,
  renderTagsBatchApplyReport,
  hasApplyIssues,
} = await importStaticModule('js/tags_batch_ui.js');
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
    { id: 'emilia11', name: 'Emilia 11+', tag: 'emilia_ab_11', max_fsk: 12 },
  ],
  quick_tags: ['weihnachten'],
};

const mkItem = (title, media_type, emby_id, status, fsk, ex = {}) => ({
  title, media_type, emby_id, status, fsk,
  genres: ex.genres || [],
  current_tags: ex.current_tags || [],
  prebooked: Boolean(ex.prebooked),
  raw_rating: ex.raw_rating ?? null,
  other_rating: Boolean(ex.other_rating),
  missing_fsk: fsk == null,
  tags_to_add: status === 'will_add' ? (ex.tags || ['emilia_ab_11']) : [],
  tags_to_remove: status === 'already_present' ? (ex.tags || ['emilia_ab_11']) : [],
  hints: ex.hints || [],
});

const mkRes = (items, sum = {}, ex = {}) => ({
  ok: true, emby_available: true, scope: ex.scope || 'all_categories', target_tags: ex.target_tags || ['emilia_ab_11'],
  summary: {
    total: items.length, total_found: items.length, max_batch_items: 200, page_size: 200, offset: 0, has_more: false,
    will_add: items.filter((x) => x.status === 'will_add').length,
    already_present: items.filter((x) => x.status === 'already_present').length,
    removable: items.filter((x) => x.tags_to_remove?.length).length,
    hidden_already_present: 0, hidden_missing: 0, hidden_skipped: 0, hidden_not_prebooked: 0,
    hidden_fsk: 0, hidden_media_type: 0, hidden_genres: 0, hidden_excluded_tags: 0,
    not_in_emby: 0, error: 0, prebooked: 0, prebooked_total: 0, missing_fsk: 0, missing_fsk_total: 0,
    other_rating: 0, other_rating_total: 0,
    only_prebooked: false, fsk_filter: 'all', media_type_filter: 'all',
    include_genres: [], exclude_genres: [], exclude_tags: [],
    available_genres: [], available_genres_all: [], available_tags_all: [],
    ...sum,
  },
  items, skipped_items: ex.skipped_items || [], ...ex,
});

test('E2-AK1: hasApplyIssues, Option A auto-reload with filter snapshot & in-try autoClamp, failure fallback & sibling continue button', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);

  // 1) Shared hasApplyIssues helper + renderTagsBatchApplyReport alignment
  assert.equal(hasApplyIssues({ ok: true, emby_available: true, summary: { applied: 2, error: 0 }, failed_items: [] }, true), false);
  for (const [data, httpOk] of [
    [{ ok: true, summary: { applied: 1 } }, false],
    [{ ok: false, summary: {} }, true],
    [{ ok: true, partial: true, summary: { applied: 1 } }, true],
    [{ ok: true, emby_available: false, summary: {} }, true],
    [{ ok: true, failed_items: [{ title: 'X', error: 'fail' }], summary: {} }, true],
    [{ ok: true, summary: { error: 1 } }, true],
    [{ ok: true, summary: { applied_nfo_warning: 1 } }, true],
    [{ ok: true, summary: { removed_nfo_warning: 1 } }, true],
    [{ ok: true, emby_error: 'offline', summary: {} }, true],
    [{ ok: true, skipped_error: 'disk full', summary: {} }, true],
  ]) {
    assert.equal(hasApplyIssues(data, httpOk), true);
  }
  const repHost = doc.createElement('div');
  renderTagsBatchApplyReport(repHost, { ok: true, partial: true, summary: { applied: 1, error: 0 }, failed_items: [] }, doc);
  assert.deepEqual([repHost.getAttribute('role'), repHost.classList.contains('is-warning')], ['alert', true]);

  // 2) Sibling DOM placement of #tags-batch-continue-wrap right after #tags-batch-report (OUTSIDE #tags-batch-report)
  const rightCol = doc.querySelector('.mw-tb-col-right');
  const repIdx = rightCol.children.indexOf($('tags-batch-report'));
  const contIdx = rightCol.children.indexOf($('tags-batch-continue-wrap'));
  assert.ok(repIdx >= 0 && contIdx === repIdx + 1);
  assert.equal($('tags-batch-report')._all((e) => e.id === 'btn-tags-batch-continue-next').length, 0);

  // 3) Interactive Option A flow: filter preservation, shrinking vs non-shrinking offset, in-try autoClamp, failure fallback, issue stop & busy disable
  const reqs = [];
  let previewBehavior = 'normal';
  let applyBehavior = 'ok';
  let busyCheckDuringApply = null;
  let releaseApply = null;

  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['emilia', 'emilia_ab_11', 'alt'] });
      if (u.endsWith('/preview')) {
        if (previewBehavior === 'fail_500') return ok({ ok: false, error: 'Vorschau-Serverfehler' }, 500);
        if (previewBehavior === 'clamp_test') {
          if ((b?.offset || 0) >= 100) {
            return ok(mkRes([], { total_found: 80, page_size: 50, offset: b.offset, has_more: false }));
          }
          return ok(mkRes([mkItem('Offen Clamped Film', 'movie', 'c1', 'will_add', 12, { genres: ['Familie'] })], {
            total_found: 80, page_size: 50, offset: b?.offset || 0, has_more: false,
            available_genres_all: ['Familie', 'Horror'], available_tags_all: ['emilia', 'alt'],
            fsk_filter: b?.fsk_filter || 'all', media_type_filter: b?.media_type || 'all',
            include_genres: b?.include_genres || [], exclude_genres: b?.exclude_genres || [], exclude_tags: b?.exclude_tags || [],
          }));
        }
        if (previewBehavior === 'paged_all') {
          return ok(mkRes([mkItem(`Titel@${b?.offset || 0}`, 'movie', `a${b?.offset || 0}`, 'will_add', 12, { genres: ['Familie'] })], {
            total_found: 150, page_size: b?.page_size || 50, offset: b?.offset || 0, has_more: (b?.offset || 0) + (b?.page_size || 50) < 150,
            available_genres_all: ['Familie'], available_tags_all: ['emilia'],
          }));
        }
        if (previewBehavior === 'single_block') {
          return ok(mkRes([mkItem('Einzel', 'movie', 's1', 'will_add', 6)], { total_found: 1, page_size: 50, offset: 0, has_more: false }));
        }
        return ok(mkRes([mkItem(`Offen@${b?.offset || 0}`, 'movie', 'm1', 'will_add', 12, { genres: ['Familie'], current_tags: [] })], {
          total_found: 120, page_size: b?.page_size || 50, offset: b?.offset || 0, has_more: (b?.offset || 0) < 50,
          available_genres_all: ['Familie', 'Horror'], available_tags_all: ['emilia', 'alt'],
          only_prebooked: Boolean(b?.only_prebooked), fsk_filter: b?.fsk_filter || 'all', media_type_filter: b?.media_type || 'all',
          include_genres: b?.include_genres || [], exclude_genres: b?.exclude_genres || [], exclude_tags: b?.exclude_tags || [],
        }));
      }
      if (u.endsWith('/apply')) {
        if (applyBehavior === 'hold_for_busy') {
          await new Promise((res) => { releaseApply = res; });
        }
        if (applyBehavior === 'nfo_warn') {
          return ok({
            ok: true, emby_available: true,
            summary: { applied: 0, applied_nfo_warning: 1, removed: 0, error: 0 },
            items: [], failed_items: [{ title: 'Offen@0', media_type: 'tvshow', nfo_error: 'tvshow.nfo fehlt' }],
          });
        }
        if (applyBehavior === 'present_removed') {
          return ok({ ok: true, emby_available: true, summary: { removed: 1, error: 0 }, items: [], failed_items: [] });
        }
        return ok({ ok: true, emby_available: true, summary: { applied: 1, error: 0, prebooked: 1, prebooked_total: 1 }, items: [], failed_items: [] });
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia_ab_11']);
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  $('tags-batch-page-size').value = '50'; $('tags-batch-page-size').dispatchEvent('change');
  await ctrl.runPreview({ offset: 0, pageSize: 50, fskFilter: '12', mediaTypeFilter: 'movie', excludeGenres: ['Horror'], excludeTags: ['emilia'], keepFilters: true });
  $('tags-batch-filter-query').value = 'Offen'; $('tags-batch-filter-query').dispatchEvent('input');

  // Error-free shrinking apply (presence='missing', offset=0) -> green banner stays visible AND auto-reloads with ALL filters preserved!
  const beforeApplyReqs = reqs.length;
  await ctrl.runApply();
  assert.equal(reqs.length, beforeApplyReqs + 2);
  assert.equal(reqs.at(-2).u, '/api/nas/tags-batch/apply');
  assert.equal(reqs.at(-1).u, '/api/nas/tags-batch/preview');
  assert.deepEqual([
    reqs.at(-1).b.offset,
    reqs.at(-1).b.page_size,
    reqs.at(-1).b.fsk_filter,
    reqs.at(-1).b.media_type,
    reqs.at(-1).b.exclude_genres,
    reqs.at(-1).b.exclude_tags,
  ], [undefined, 50, '12', 'movie', ['horror'], ['emilia']]);
  assert.deepEqual([
    $('tags-batch-report').classList.contains('hidden'),
    $('tags-batch-report').getAttribute('role'),
    $('tags-batch-continue-wrap').classList.contains('hidden'),
    $('tags-batch-filter-fsk').value,
    $('tags-batch-filter-media').value,
    $('tags-batch-filter-query').value,
  ], [false, 'status', true, '12', 'movie', 'Offen']);

  // In-try autoClamp: shrinking apply at offset=100 gets 0 items (total_found=80, ps=50) -> single retry at offset=50!
  await ctrl.runPreview({ offset: 100, pageSize: 50, keepFilters: true });
  previewBehavior = 'clamp_test';
  const reqsBeforeClamp = reqs.length;
  await ctrl.runApply();
  const afterClampReqs = reqs.slice(reqsBeforeClamp);
  assert.deepEqual(afterClampReqs.map((r) => [r.u.split('/').at(-1), r.b.offset]), [['apply', undefined], ['preview', 100], ['preview', 50]]);
  assert.match($('tags-batch-list').textContent, /Clamped Film/);

  // Non-shrinking apply (presence='all', hadMore=true) -> advances offset from 0 to 50!
  previewBehavior = 'paged_all';
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  await ctrl.runPreview({ offset: 0, pageSize: 50 });
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  await ctrl.runApply();
  assert.deepEqual([reqs.at(-1).u, reqs.at(-1).b.offset], ['/api/nas/tags-batch/preview', 50]);

  // Auto-reload failure fallback: keeps green apply banner, sets mode='apply' (prebooked disabled), shows error & focuses #btn-tags-batch-continue-next!
  previewBehavior = 'fail_500';
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  await ctrl.runApply();
  assert.deepEqual([
    $('tags-batch-report').classList.contains('hidden'),
    $('tags-batch-report').getAttribute('role'),
    $('tags-batch-error-inline').classList.contains('hidden'),
    $('tags-batch-continue-wrap').classList.contains('hidden'),
    $('btn-tags-batch-continue-next').textContent,
    $('tags-batch-count-prebooked').disabled,
    doc.activeElement,
  ], [false, 'status', false, false, 'Mit dem nächsten Block fortfahren', true, $('btn-tags-batch-continue-next')]);
  assert.match($('tags-batch-error-inline').textContent, /Vorschau-Serverfehler/);

  // Clicking continue button after failure clears banner & loads next preview
  previewBehavior = 'normal';
  $('btn-tags-batch-continue-next').dispatchEvent('click'); await tick();
  assert.deepEqual([$('tags-batch-continue-wrap').classList.contains('hidden'), $('tags-batch-report').classList.contains('hidden'), reqs.at(-1).u], [true, true, '/api/nas/tags-batch/preview']);

  // Apply with NFO warning on paged result -> NO auto-reload, shows 'Mit dem nächsten Block fortfahren' & focuses button
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview({ offset: 0, pageSize: 50, fskFilter: '12', keepFilters: true });
  $('tags-batch-filter-query').value = 'KeepMe'; $('tags-batch-filter-query').dispatchEvent('input');
  applyBehavior = 'nfo_warn';
  const reqsBeforeWarn = reqs.length;
  await ctrl.runApply();
  assert.equal(reqs.length, reqsBeforeWarn + 1);
  assert.deepEqual([
    $('tags-batch-report').getAttribute('role'),
    $('tags-batch-continue-wrap').classList.contains('hidden'),
    $('btn-tags-batch-continue-next').textContent,
    doc.activeElement,
  ], ['alert', false, 'Mit dem nächsten Block fortfahren', $('btn-tags-batch-continue-next')]);
  assert.equal($('tags-batch-report').textContent.includes('Mit dem nächsten Block fortfahren'), false);

  // Clicking continue button restores filters (fsk='12', query='KeepMe') and reloads preview
  $('btn-tags-batch-continue-next').dispatchEvent('click'); await tick();
  assert.deepEqual([$('tags-batch-filter-fsk').value, $('tags-batch-filter-query').value, reqs.at(-1).b.fsk_filter], ['12', 'KeepMe', '12']);

  // Single-block apply with issue -> label is 'Mit offenen Titeln fortfahren'; pageSize change in apply mode hides continue button!
  previewBehavior = 'single_block';
  await ctrl.runPreview({ offset: 0, pageSize: 50 });
  await ctrl.runApply();
  assert.equal($('btn-tags-batch-continue-next').textContent, 'Mit offenen Titeln fortfahren');
  $('tags-batch-page-size').value = '100'; $('tags-batch-page-size').dispatchEvent('change');
  assert.equal($('tags-batch-continue-wrap').classList.contains('hidden'), true);

  // Local filter reset clears #tags-batch-report as well
  applyBehavior = 'ok';
  await ctrl.runPreview({ offset: 0, pageSize: 100 });
  await ctrl.runApply();
  assert.equal($('tags-batch-report').classList.contains('hidden'), false);
  $('btn-tags-batch-filter-reset').dispatchEvent('click');
  assert.equal($('tags-batch-report').classList.contains('hidden'), true);

  // setBusy(true) disables #tags-batch-page-size and #btn-tags-batch-continue-next during in-flight request
  applyBehavior = 'hold_for_busy';
  const applyPromise = ctrl.runApply();
  await tick();
  busyCheckDuringApply = [$('tags-batch-page-size').disabled, $('btn-tags-batch-continue-next').disabled];
  releaseApply();
  await applyPromise;
  assert.deepEqual(busyCheckDuringApply, [true, true]);
  assert.equal($('tags-batch-page-size').disabled, false);
});

test('E2-AK2: Selectable block size #tags-batch-page-size (50/100/200), minDom safety, defensive pager & confirm protection', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];

  // #tags-batch-page-size is inside #tags-batch-step-2 with 50 / 100 / 200 options
  const psSel = $('tags-batch-page-size');
  assert.equal($('tags-batch-step-2')._all((e) => e.id === 'tags-batch-page-size').length, 1);
  assert.deepEqual(psSel.children.map((o) => o.value), ['50', '100', '200']);
  // Simulate minDom ignoring `selected` attribute (value starts on '50'!)
  assert.equal(psSel.value, '50');

  let badPsSummary = false;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['emilia_ab_11'] });
      if (u.endsWith('/preview')) {
        const ps = badPsSummary ? 0 : (b?.page_size || 200);
        return ok(mkRes([mkItem('A', 'movie', 'm1', 'will_add', 6)], {
          total_found: 240, page_size: ps, max_batch_items: badPsSummary ? 0 : 200, offset: b?.offset || 0, has_more: true,
          fsk_filter: b?.fsk_filter || 'all',
        }));
      }
      return ok({});
    },
  });

  // initTagsBatchUI forces curPageSize = 200 & sets psSel.value = '200' despite minDom!
  assert.equal(psSel.value, '200');
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia_ab_11']);
  $('btn-tags-batch-presence-missing').dispatchEvent('click');

  // Default 200 omits page_size from preview payload
  await ctrl.runPreview();
  assert.equal('page_size' in reqs.at(-1).b, false);

  // No-op when selecting current page size
  const beforeNoop = reqs.length;
  psSel.value = '200'; psSel.dispatchEvent('change'); await tick();
  assert.equal(reqs.length, beforeNoop);

  // Switch to 50 in preview mode without manual selection -> reloads immediately at offset=0 with page_size: 50
  psSel.value = '50'; psSel.dispatchEvent('change'); await tick();
  assert.deepEqual([reqs.at(-1).b.page_size, reqs.at(-1).b.offset], [50, undefined]);
  assert.match($('tags-batch-pager-info').textContent, /50er-Block/);

  // curPageSize survives inv() & open()
  ctrl.invalidatePreview();
  assert.equal(psSel.value, '50');
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await ctrl.runPreview({ fskFilter: '12', keepFilters: true });
  assert.equal(reqs.at(-1).b.page_size, 50);

  // Switch to 100 WITH manual selection -> shows confirm, cancel reverts select to '50', confirm reloads with page_size: 100 & preserves server filter!
  const cb1 = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0];
  cb1.checked = false; cb1.dispatchEvent('change');
  const beforeConfirm = reqs.length;
  psSel.value = '100'; psSel.dispatchEvent('change');
  assert.deepEqual([reqs.length, $('tags-batch-pager-confirm').classList.contains('hidden')], [beforeConfirm, false]);
  $('btn-tags-batch-pager-confirm-no').dispatchEvent('click');
  assert.equal(psSel.value, '50');

  psSel.value = '100'; psSel.dispatchEvent('change');
  $('btn-tags-batch-pager-confirm-yes').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.page_size, reqs.at(-1).b.offset, reqs.at(-1).b.fsk_filter, psSel.value], [100, undefined, '12', '100']);

  // Defensive getPagerMeta when summary returns page_size: 0 / max_batch_items: 0 -> falls back to 200 without NaN/Infinity!
  badPsSummary = true;
  await ctrl.runPreview({ offset: 0, pageSize: 200 });
  assert.match($('tags-batch-pager-info').textContent, /Block 1.*200er-Block/);
});

test('E2-AK3: Tag exclusion 1A (XSS-safe, minDom-safe), unified pre-filter button 2A, available_genres_all, legacy fallback & honest empty states', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];

  // 1) filterBatchPreviewItems excludeTags (case-insensitive)
  const sample = [
    mkItem('Mit Emilia', 'movie', '1', 'will_add', 6, { current_tags: ['Emilia', 'Familie'] }),
    mkItem('Ohne Emilia', 'tvshow', '2', 'will_add', 12, { current_tags: ['Neu'] }),
    mkItem('Ohne Tags', 'movie', '3', 'will_add', 12, { current_tags: [] }),
  ];
  assert.deepEqual(filterBatchPreviewItems(sample, { excludeTags: ['emilia'] }).map((x) => x.title), ['Ohne Emilia', 'Ohne Tags']);
  assert.deepEqual(filterBatchPreviewItems(sample, { exclude_tags: ['NEU'] }).map((x) => x.title), ['Mit Emilia', 'Ohne Tags']);

  // 2) Full UI test for 1A + 2A + available_genres_all + legacy fallback + honest empty states + mt cancel confirm
  let respMode = 'paged';
  let legacyMock = false;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['emilia', 'emby-only', '<img src=x>'] });
      if (u.endsWith('/preview')) {
        if (respMode === 'empty_mt') return ok(mkRes([], { total_found: 0, hidden_media_type: 9, media_type_filter: 'tvshow' }));
        if (respMode === 'empty_genres') return ok(mkRes([], { total_found: 0, hidden_genres: 8, exclude_genres: ['Horror'] }));
        if (respMode === 'empty_extags') return ok(mkRes([], { total_found: 0, hidden_excluded_tags: 7, exclude_tags: ['emilia'] }));
        if (legacyMock) {
          // Legacy mock omits media_type_filter, include_genres, exclude_genres, exclude_tags, available_genres_all
          return ok({
            ok: true, emby_available: true, scope: 'all_categories', target_tags: ['emilia_ab_11'],
            summary: { total: 1, total_found: 1, max_batch_items: 200, offset: 0, has_more: false, will_add: 1, available_genres: ['Familie'] },
            items: [mkItem('Legacy', 'tvshow', 'l1', 'will_add', 12, { genres: ['Familie'] })],
            skipped_items: [],
          });
        }
        return ok(mkRes([
          mkItem('Film A', 'movie', 'm1', 'will_add', 6, { genres: ['Drama'], current_tags: ['emilia'] }),
          mkItem('Serie B', 'tvshow', 's2', 'will_add', 12, { genres: ['Animation'], current_tags: ['item-only'] }),
        ], {
          total_found: 250, page_size: b?.page_size || 200, offset: b?.offset || 0, has_more: !b?.offset,
          available_genres: ['Drama', 'Animation'],
          available_genres_all: ['Animation', 'Drama', 'Horror', 'Kinder'],
          available_tags_all: ['emilia', 'block2-tag'],
          only_prebooked: Boolean(b?.only_prebooked),
          fsk_filter: b?.fsk_filter || 'all',
          media_type_filter: b?.media_type || 'all',
          include_genres: b?.include_genres || [],
          exclude_genres: b?.exclude_genres || [],
          exclude_tags: b?.exclude_tags || [],
        }));
      }
      if (u.endsWith('/skipped/restore')) return ok({ ok: true, tag: b.tag, restored: 1, remaining: 0, skipped_items: [] });
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia_ab_11']);
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview();

  // available_genres_all populates genre chips beyond current page ('Horror', 'Kinder')
  const genreTexts = $('tags-batch-filter-genres').children.map((b) => b.textContent);
  assert.ok(genreTexts.includes('Horror') && genreTexts.includes('Kinder'));

  // Tag-exclusion dropdown populated from profiles (first with Name (tag)), quick_tags, embyTags, available_tags_all, item.current_tags; value forced to ''!
  const exSel = $('tags-batch-filter-exclude-tag-select');
  assert.equal($('tags-batch-filter-exclude-tags-wrap').classList.contains('hidden'), false);
  assert.equal(exSel.value, '');
  assert.equal(exSel.children[0].textContent, 'Tag zum Ausblenden wählen…');
  assert.equal(exSel.children[1].textContent, 'Emilia (emilia)');
  const optVals = exSel.children.map((o) => o.value);
  for (const t of ['emilia', 'emilia_ab_11', 'weihnachten', 'emby-only', 'block2-tag', 'item-only', '<img src=x>']) {
    assert.ok(optVals.includes(t), `Missing tag option: ${t}`);
  }

  // Pick XSS tag + 'emilia' synchronously (0 fetches), renders XSS-safe chips '− <tag>' & filters 'Film A' locally
  const reqsBeforeEx = reqs.length;
  exSel.value = '<img src=x>'; exSel.dispatchEvent('change');
  exSel.value = 'emilia'; exSel.dispatchEvent('change');
  assert.equal(reqs.length, reqsBeforeEx);
  assert.equal(exSel.value, '');
  assert.equal($('tags-batch-filter-exclude-tags')._all((e) => e.tagName === 'IMG').length, 0);
  assert.match($('tags-batch-filter-exclude-tags').textContent, /− <img src=x>.*− emilia/);
  assert.equal($('tags-batch-list')._all((e) => e.tagName === 'LI').length, 1);
  assert.match($('tags-batch-list').textContent, /Serie B/);

  // Remove XSS chip via × button
  $('tags-batch-filter-exclude-tags')._all((e) => e.getAttribute('data-remove-exclude-tag') === '<img src=x>')[0].dispatchEvent('click');
  assert.equal($('tags-batch-filter-exclude-tags').children.length, 1);

  // Combine with mediaType='tvshow', FSK='12', genre exclude 'Horror' -> unified button shows 'Filter auf alle Blöcke anwenden'
  $('tags-batch-filter-media').value = 'tvshow'; $('tags-batch-filter-media').dispatchEvent('change');
  $('tags-batch-filter-fsk').value = '12'; $('tags-batch-filter-fsk').dispatchEvent('change');
  const horrorBtn = () => $('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Horror'));
  horrorBtn().dispatchEvent('click'); horrorBtn().dispatchEvent('click'); // off -> include -> exclude
  assert.deepEqual([
    $('btn-tags-batch-fsk-server-search').classList.contains('hidden'),
    $('btn-tags-batch-fsk-server-search').textContent,
  ], [false, 'Filter auf alle Blöcke anwenden']);

  // Click 'Filter auf alle Blöcke anwenden' -> sends ALL structural filters in one preview call & switches button to 'Gesamtfilter aufheben'
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.deepEqual([
    reqs.at(-1).b.fsk_filter,
    reqs.at(-1).b.media_type,
    reqs.at(-1).b.exclude_genres,
    reqs.at(-1).b.exclude_tags,
  ], ['12', 'tvshow', ['Horror'], ['emilia']]);
  assert.equal($('btn-tags-batch-fsk-server-search').textContent, 'Gesamtfilter aufheben');

  // Pager forwards ALL active server filters
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.offset, reqs.at(-1).b.media_type, reqs.at(-1).b.exclude_genres, reqs.at(-1).b.exclude_tags], [200, 'tvshow', ['horror'], ['emilia']]);

  // 'Gesamtfilter aufheben' resets structural filters while preserving flt.status, flt.query & only_prebooked!
  $('tags-batch-filter-status').value = 'will_add'; $('tags-batch-filter-status').dispatchEvent('change');
  $('tags-batch-filter-query').value = 'Serie'; $('tags-batch-filter-query').dispatchEvent('input');
  await ctrl.runPreview({ offset: 0, onlyPrebooked: true, fskFilter: '12', mediaTypeFilter: 'tvshow', excludeTags: ['emilia'], keepFilters: true });
  $('btn-tags-batch-fsk-server-search').dispatchEvent('click'); await tick();
  assert.deepEqual([
    reqs.at(-1).b.fsk_filter,
    reqs.at(-1).b.media_type,
    reqs.at(-1).b.exclude_tags,
    reqs.at(-1).b.only_prebooked,
    $('tags-batch-filter-status').value,
    $('tags-batch-filter-query').value,
  ], [undefined, undefined, undefined, true, 'will_add', 'Serie']);

  // fltMt -> 'all' while server media_type active triggers confirm on manual selection & reverts on cancel!
  await ctrl.runPreview({ offset: 0, mediaTypeFilter: 'tvshow', keepFilters: true });
  const cbS2 = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 's2')[0];
  cbS2.checked = false; cbS2.dispatchEvent('change');
  $('tags-batch-filter-media').value = 'all'; $('tags-batch-filter-media').dispatchEvent('change');
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), false);
  $('btn-tags-batch-pager-confirm-no').dispatchEvent('click');
  assert.equal($('tags-batch-filter-media').value, 'tvshow');

  // Legacy mock fallback: server omits new summary keys -> curServer* falls back to sent values, button shows 'Gesamtfilter aufheben'
  legacyMock = true;
  await ctrl.runPreview({ offset: 0, mediaTypeFilter: 'tvshow', excludeTags: ['emilia'], keepFilters: true });
  assert.equal($('btn-tags-batch-fsk-server-search').textContent, 'Gesamtfilter aufheben');
  legacyMock = false;

  // Honest 0-hit empty states keep #tags-batch-filters OPEN for hidden_media_type, hidden_genres, hidden_excluded_tags
  respMode = 'empty_mt';
  await ctrl.runPreview({ offset: 0, mediaTypeFilter: 'tvshow', keepFilters: true });
  assert.equal($('tags-batch-filters').classList.contains('hidden'), false);
  assert.match($('tags-batch-list').textContent, /Medientyp/);

  respMode = 'empty_genres';
  await ctrl.runPreview({ offset: 0, excludeGenres: ['Horror'], keepFilters: true });
  assert.equal($('tags-batch-filters').classList.contains('hidden'), false);
  assert.match($('tags-batch-list').textContent, /Genre-Filter/);

  respMode = 'empty_extags';
  await ctrl.runPreview({ offset: 0, excludeTags: ['emilia'], keepFilters: true });
  assert.equal($('tags-batch-filters').classList.contains('hidden'), false);
  assert.match($('tags-batch-list').textContent, /Tag-Ausschluss/);
});

test('E2-AK4: 5-theme WCAG-AA CSS, strict forced-colors, synchronous ?v=, project invariants & ROADMAP #130 erledigt', () => {
  const css = rd('gui/static/style.css');
  for (const m of [
    'ROADMAP #126 E1:', 'ROADMAP #126 E3', 'ROADMAP #127 E1:', 'ROADMAP #127 E2:',
    'ROADMAP #127 UX-Polish', 'ROADMAP #127 UX-Feinschliff:',
    'ROADMAP #128 Tag im Mittelpunkt & Entfernen', 'ROADMAP #128 UX-Feinschliff E3',
    'ROADMAP #129 Stapel-Tagging Feinschliff (5-Theme WCAG-AA)',
    'ROADMAP #130 Durcharbeits-Fluss & Blockgröße (5-Theme WCAG-AA)',
  ]) {
    assert.ok(css.includes(m), `Missing CSS marker: ${m}`);
  }
  const s130 = css.slice(css.indexOf('/* ROADMAP #130 Durcharbeits-Fluss & Blockgröße (5-Theme WCAG-AA) */'));
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(s130), false);
  for (const sel of ['#btn-tags-batch-continue-next', '#tags-batch-page-size', '#tags-batch-filter-exclude-tag-select', '.mw-tb-extag-chip-rm']) {
    assert.ok(s130.includes(`${sel}:focus-visible`), `Missing :focus-visible for ${sel}`);
  }
  assert.match(s130, /@media\s*\(max-width:\s*640px\)[\s\S]*#btn-tags-batch-continue-next[\s\S]*#tags-batch-page-size[\s\S]*#tags-batch-filter-exclude-tag-select[\s\S]*min-height:36px[\s\S]*\.mw-tb-extag-chip-rm\{min-height:36px/);

  // Strict single-keyword CSS system colors inside forced-colors block
  const fcBlocks = [];
  for (const hm of s130.matchAll(/@media\s*\(forced-colors:\s*active\)\s*\{/g)) {
    let depth = 1, pos = hm.index + hm[0].length;
    while (pos < s130.length && depth > 0) {
      if (s130[pos] === '{') depth += 1;
      else if (s130[pos] === '}') depth -= 1;
      pos += 1;
    }
    assert.equal(depth, 0);
    fcBlocks.push(s130.slice(hm.index + hm[0].length, pos - 1));
  }
  assert.ok(fcBlocks.length >= 1);
  const sysCol = /^(?:ButtonFace|ButtonText|ButtonBorder|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText)$/i;
  for (const m of fcBlocks.join('\n').matchAll(/(?:^|[;{\s])(color|background|outline)\s*:\s*([^;}\n]+)/gi)) {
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

  // Footer invariant: exactly ['btn-tags-batch-cancel', 'btn-tags-batch-apply']
  const doc = minDom(batchHtml);
  const ftBtns = doc.querySelector('.mw-tb-ft').children.map((e) => e.id);
  assert.deepEqual(ftBtns, ['btn-tags-batch-cancel', 'btn-tags-batch-apply']);

  // 7-file production line budget <= 7105
  const prodFiles = ['gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py', 'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py', 'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js'];
  const totalLines = prodFiles.reduce((acc, f) => acc + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(totalLines <= 7105, `7-file line budget exceeded: ${totalLines}`);

  // ROADMAP #130 marked erledigt & retains E1 Backend
  const rm = rd('ROADMAP.md');
  const sec130 = rm.slice(rm.indexOf('## 130.'));
  assert.match(sec130, /- \[x\] \*\*Status:\*\* erledigt/);
  assert.ok(sec130.includes('E1 Backend'));
});

test('E3-AK1: Local filter extensions survive keepFilters reload, pageSizeSel reverts on error, server chip/preset removal reloads, restoreSkipped & autoClamp tot=0', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  let previewMode = 'normal';
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['emilia', 'alt', 'other'] });
      if (u.endsWith('/preview')) {
        if (previewMode === 'http_500') return ok({ ok: false, error: 'Serverfehler' }, 500);
        if (previewMode === 'network_err') throw new Error('Verbindung getrennt');
        if (previewMode === 'empty_tot_zero') {
          return ok(mkRes([], { total_found: 0, page_size: b?.page_size || 50, offset: b?.offset || 0, has_more: false }));
        }
        return ok(mkRes([
          mkItem('Film Keep', 'movie', 'm1', 'will_add', 6, { genres: ['Familie'], current_tags: [] }),
          mkItem('Film Alt', 'movie', 'm2', 'will_add', 12, { genres: ['Horror'], current_tags: ['alt'] }),
        ], {
          total_found: 120, page_size: b?.page_size || 50, offset: b?.offset || 0, has_more: (b?.offset || 0) < 50,
          available_genres_all: ['Familie', 'Horror'], available_tags_all: ['emilia', 'alt', 'other'],
          only_prebooked: Boolean(b?.only_prebooked), fsk_filter: b?.fsk_filter || 'all', media_type_filter: b?.media_type || 'all',
          include_genres: b?.include_genres || [], exclude_genres: b?.exclude_genres || [], exclude_tags: b?.exclude_tags || [],
        }));
      }
      if (u.endsWith('/apply')) return ok({ ok: true, emby_available: true, summary: { applied: 1, error: 0 }, items: [], failed_items: [] });
      if (u.endsWith('/skipped/restore')) return ok({ ok: true, tag: b.tag, restored: 1, remaining: 0, skipped_items: [] });
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia_ab_11']);
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview({
    offset: 0, pageSize: 50, fskFilter: '12', mediaTypeFilter: 'movie',
    includeGenres: ['Familie', 'Horror'], excludeGenres: [], excludeTags: ['emilia'], keepFilters: true,
  });

  // Add local extensions ON TOP of server filter: FSK '6', exclude tag 'alt', exclude genre 'Horror' (switches from include -> exclude via server reload first, so add 'other' locally)
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  $('tags-batch-filter-exclude-tag-select').value = 'alt'; $('tags-batch-filter-exclude-tag-select').dispatchEvent('change');
  // m2 ('alt', FSK 12) is locally excluded -> only m1 is selected
  assert.deepEqual(ctrl.getSelectedItemIds(), ['m1']);

  // Pager reload (keepFilters=true, server filter unchanged) preserves local FSK='6' and local excludeTags=['emilia','alt']!
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.equal($('tags-batch-filter-fsk').value, '6');
  assert.equal($('tags-batch-filter-exclude-tags').children.length, 2);
  assert.deepEqual(ctrl.getSelectedItemIds(), ['m1']);

  // Option A auto-reload ALSO preserves local FSK='6' and local excludeTag 'alt' without re-selecting m2!
  await ctrl.runApply();
  assert.equal($('tags-batch-filter-fsk').value, '6');
  assert.equal($('tags-batch-filter-exclude-tags').children.length, 2);
  assert.deepEqual(ctrl.getSelectedItemIds(), ['m1']);

  // Removing server-active excludeTag 'emilia' via × triggers requestPreviewReload (confirm on manual selection, keeps 'alt' on confirm!)
  const cbM1 = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0];
  cbM1.checked = false; cbM1.dispatchEvent('change'); // selectionManual = true
  const rmEmilia = $('tags-batch-filter-exclude-tags')._all((e) => e.getAttribute('data-remove-exclude-tag') === 'emilia')[0];
  rmEmilia.dispatchEvent('click');
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), false);
  $('btn-tags-batch-pager-confirm-no').dispatchEvent('click');
  assert.equal($('tags-batch-filter-exclude-tags').children.length, 2);
  rmEmilia.dispatchEvent('click');
  $('btn-tags-batch-pager-confirm-yes').dispatchEvent('click'); await tick();
  assert.deepEqual(reqs.at(-1).b.exclude_tags, undefined);
  assert.equal($('tags-batch-filter-exclude-tags').children.length, 1);
  assert.match($('tags-batch-filter-exclude-tags').textContent, /− alt/);

  // Removing server-active includeGenre ('Familie') via chip click -> triggers preview reload without 'Familie' in include_genres
  const famBtn = $('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Familie'));
  famBtn.dispatchEvent('click'); await tick();
  assert.deepEqual(reqs.at(-1).b.include_genres, ['Horror']);

  // Toggling btnKidsPreset OFF when server exclude_genres contains 'Horror' -> triggers preview reload removing 'Horror' from server exclude_genres
  await ctrl.runPreview({ offset: 0, pageSize: 50, excludeGenres: ['Horror'], keepFilters: true });
  $('btn-tags-batch-kids-preset').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.exclude_genres, undefined);

  // runPreview HTTP 500 and network error revert pageSizeSel.value to curPageSize (50)
  previewMode = 'http_500';
  $('tags-batch-page-size').value = '100'; $('tags-batch-page-size').dispatchEvent('change'); await tick();
  assert.equal($('tags-batch-page-size').value, '50');
  previewMode = 'network_err';
  await ctrl.runPreview({ offset: 0, pageSize: 100 });
  assert.equal($('tags-batch-page-size').value, '50');

  // restoreSkipped forwards isOnlyPrebookedActive() even when prebooked was toggled locally on a single block
  previewMode = 'normal';
  await ctrl.runPreview({ offset: 0, pageSize: 200, keepFilters: false });
  // Simulate single-block result with prebooked=1 and skipped_items=[sk1]
  // Directly test via a single-block server response
  const reqsBeforeSkip = reqs.length;
  const doc2 = minDom(batchHtml), $2 = (id) => doc2.getElementById(id), reqs2 = [];
  const ctrl2 = initTagsBatchUI({
    doc: doc2, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      reqs2.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u.endsWith('/preview')) {
        return ok(mkRes([mkItem('PB', 'movie', 'p1', 'will_add', 16, { prebooked: true })], {
          total_found: 1, page_size: 200, offset: 0, has_more: false, prebooked: 1, prebooked_total: 1,
          only_prebooked: Boolean(b?.only_prebooked),
        }, { skipped_items: [{ emby_id: 'sk1', title: 'Skipped', media_type: 'movie', fsk: 6 }] }));
      }
      if (u.endsWith('/skipped/restore')) return ok({ ok: true, tag: b.tag, restored: 1, remaining: 0, skipped_items: [] });
      return ok({});
    },
  });
  await ctrl2.open({ triggerEl: $2('btn-open-tags-batch') });
  ctrl2.setSelectedTags(['emilia_ab_11']);
  $2('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl2.runPreview();
  $2('btn-tags-batch-prebooked-filter').dispatchEvent('click'); // local toggle only!
  $2('btn-tags-batch-restore-all-skipped').dispatchEvent('click'); await tick();
  assert.equal(reqs2.at(-1).b.only_prebooked, true);

  // autoClamp with off > 0 && itemsLen === 0 && tot === 0 resets curOff = 0 (no "Block 2 (0 von 0)" pager!)
  await ctrl.runPreview({ offset: 50, pageSize: 50 });
  previewMode = 'empty_tot_zero';
  await ctrl.runApply();
  assert.equal($('tags-batch-pager').classList.contains('hidden'), true);
});

test('E3-AK2: Top layout placement, auto-next hint lifecycle, failed /apply keeps offset + error emptyText + retryable async continue', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);

  // 1) Layout placement: #tags-batch-report, #tags-batch-continue-wrap, #tags-batch-auto-next-hint at top of .mw-tb-col-right right after #tags-batch-error-inline
  const rightCol = doc.querySelector('.mw-tb-col-right');
  const errIdx = rightCol.children.indexOf($('tags-batch-error-inline'));
  const repIdx = rightCol.children.indexOf($('tags-batch-report'));
  const contIdx = rightCol.children.indexOf($('tags-batch-continue-wrap'));
  const hintIdx = rightCol.children.indexOf($('tags-batch-auto-next-hint'));
  assert.deepEqual([repIdx, contIdx, hintIdx], [errIdx + 1, errIdx + 2, errIdx + 3]);
  assert.equal($('tags-batch-report')._all((e) => e.id === 'tags-batch-auto-next-hint').length, 0);

  // #btn-tags-batch-fsk-server-search sits at the very end of #tags-batch-filters directly after #tags-batch-filter-exclude-tags-wrap
  const fltChildren = $('tags-batch-filters').children;
  const exWrapIdx = fltChildren.indexOf($('tags-batch-filter-exclude-tags-wrap'));
  assert.equal(exWrapIdx, fltChildren.length - 2);
  assert.equal(fltChildren.at(-1)._all((e) => e.id === 'btn-tags-batch-fsk-server-search').length, 1);

  let previewMode = 'paged';
  let applyMode = 'ok';
  const reqs = [];
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null;
      reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u.endsWith('/preview')) {
        if (previewMode === 'fail_500') return ok({ ok: false, error: 'Retry-Fehler' }, 500);
        if (previewMode === 'done') return ok(mkRes([], { total_found: 0, page_size: 50, offset: 0, has_more: false }));
        return ok(mkRes([mkItem('Film', 'movie', 'm1', 'will_add', 6)], {
          total_found: 120, page_size: 50, offset: b?.offset || 0, has_more: (b?.offset || 0) < 50,
        }));
      }
      if (u.endsWith('/apply')) {
        if (applyMode === 'fail_500') return ok({ ok: false, error: 'Apply HTTP 500' }, 500);
        if (applyMode === 'net_err') throw new Error('Netzwerk weg');
        return ok({ ok: true, emby_available: true, summary: { applied: 1, error: 0 }, items: [], failed_items: [] });
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['emilia_ab_11']);
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview({ offset: 0, pageSize: 50 });

  // Option A auto-reload sets #tags-batch-auto-next-hint ("nächster Block" when > 0, "erledigt" when 0) and clears on filter reset & manual preview
  await ctrl.runApply();
  assert.deepEqual([$('tags-batch-auto-next-hint').classList.contains('hidden'), $('tags-batch-auto-next-hint').textContent], [false, 'Gerade gespeichert — der nächste Block steht darunter bereit.']);
  $('btn-tags-batch-filter-reset').dispatchEvent('click');
  assert.equal($('tags-batch-auto-next-hint').classList.contains('hidden'), true);

  previewMode = 'done';
  await ctrl.runApply();
  assert.deepEqual([$('tags-batch-auto-next-hint').classList.contains('hidden'), $('tags-batch-auto-next-hint').textContent], [false, 'Gerade gespeichert — alle offenen Titel in diesem Bereich sind erledigt.']);
  ctrl.close({ restoreFocus: false });
  assert.equal($('tags-batch-auto-next-hint').classList.contains('hidden'), true);

  // Failed /apply (HTTP 500 AND catch) in presence='all' (hadMore=true) keeps offset=0, shows error emptyText (not idle guide), shows & focuses continue button
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  previewMode = 'paged';
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  await ctrl.runPreview({ offset: 0, pageSize: 50 });
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  applyMode = 'fail_500';
  await ctrl.runApply();
  assert.deepEqual([
    $('tags-batch-continue-wrap').classList.contains('hidden'),
    doc.activeElement,
    $('tags-batch-list')._all((e) => e.classList.contains('mw-tb-idle-guide')).length,
  ], [false, $('btn-tags-batch-continue-next'), 0]);
  assert.match($('tags-batch-list').textContent, /Anwenden fehlgeschlagen/);

  // Clicking continue reloads offset=0 (not 50!)
  previewMode = 'fail_500';
  $('btn-tags-batch-continue-next').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.offset, undefined);
  // Failed retry keeps continue button visible & focused (repeatable!)
  assert.deepEqual([$('tags-batch-continue-wrap').classList.contains('hidden'), doc.activeElement], [false, $('btn-tags-batch-continue-next')]);

  // Successful retry hides continue button & focuses setup toggle button (since setup auto-collapses and appBtn is disabled in presence='all' before selection)
  previewMode = 'paged';
  $('btn-tags-batch-continue-next').dispatchEvent('click'); await tick();
  assert.deepEqual([$('tags-batch-continue-wrap').classList.contains('hidden'), doc.activeElement], [true, $('btn-tags-batch-setup-toggle')]);

  // Network catch on /apply also keeps offset, renders error emptyText, shows & focuses continue button
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  applyMode = 'net_err';
  await ctrl.runApply();
  assert.deepEqual([
    $('tags-batch-continue-wrap').classList.contains('hidden'),
    doc.activeElement,
    $('tags-batch-list')._all((e) => e.classList.contains('mw-tb-idle-guide')).length,
  ], [false, $('btn-tags-batch-continue-next'), 0]);
  assert.match($('tags-batch-error-inline').textContent, /Netzwerk weg/);
});

test('E3-AK3: Tag-exclusion keyboard focus, mobile-neutral & prebooked combo empty texts, forced-colors disabled opacity:1', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  let emptyKind = 'paged_local';
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => ({ ...baseCfg, tag_profiles: [], quick_tags: [] }),
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: [] });
      if (u.endsWith('/preview')) {
        if (emptyKind === 'pb_fsk') return ok(mkRes([], { total_found: 0, hidden_fsk: 3, hidden_not_prebooked: 2 }));
        if (emptyKind === 'pb_mt') return ok(mkRes([], { total_found: 0, hidden_media_type: 3, hidden_not_prebooked: 2 }));
        if (emptyKind === 'pb_gen') return ok(mkRes([], { total_found: 0, hidden_genres: 3, hidden_not_prebooked: 2 }));
        if (emptyKind === 'pb_ext') return ok(mkRes([], { total_found: 0, hidden_excluded_tags: 3, hidden_not_prebooked: 2 }));
        if (emptyKind === 'pb_multi') return ok(mkRes([], { total_found: 0, hidden_fsk: 2, hidden_media_type: 1, hidden_not_prebooked: 2 }));
        return ok(mkRes([
          mkItem('Film 1', 'movie', 'm1', 'will_add', 6, { current_tags: ['alpha', 'beta'] }),
        ], { total_found: 240, page_size: 200, offset: 0, has_more: true, available_tags_all: ['alpha', 'beta'] }));
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['custom-tag']);
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview();

  // Pick alpha (select still enabled with beta), then pick beta (last entry -> select disables -> focus moves to beta × button!)
  const exSel = $('tags-batch-filter-exclude-tag-select');
  exSel.value = 'alpha'; exSel.dispatchEvent('change');
  exSel.value = 'beta'; exSel.dispatchEvent('change');
  assert.equal(exSel.disabled, true);
  assert.equal(doc.activeElement?.getAttribute('data-remove-exclude-tag'), 'beta');

  // Remove alpha × -> focus moves to remaining beta ×; remove beta × -> focus moves to re-enabled select!
  $('tags-batch-filter-exclude-tags')._all((e) => e.getAttribute('data-remove-exclude-tag') === 'alpha')[0].dispatchEvent('click');
  assert.equal(doc.activeElement?.getAttribute('data-remove-exclude-tag'), 'beta');
  $('tags-batch-filter-exclude-tags')._all((e) => e.getAttribute('data-remove-exclude-tag') === 'beta')[0].dispatchEvent('click');
  assert.equal(doc.activeElement, exSel);

  // Mobile-neutral empty text when local filter hides all items on paged result (no "links")
  $('tags-batch-filter-fsk').value = '18'; $('tags-batch-filter-fsk').dispatchEvent('change');
  // m1 is FSK 6 so m1 matches <= 18; use eq:18!
  $('tags-batch-filter-fsk').value = 'eq:18'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.match($('tags-batch-list').textContent, /unter ‚Filter‘ ‚Filter auf alle Blöcke anwenden‘ nutzen/);
  assert.equal($('tags-batch-list').textContent.includes('links'), false);

  // Combined hiddenNotPrebooked empty texts
  for (const kind of ['pb_fsk', 'pb_mt', 'pb_gen', 'pb_ext', 'pb_multi']) {
    emptyKind = kind;
    await ctrl.runPreview({ onlyPrebooked: true, fskFilter: '12', keepFilters: true });
    const txt = $('tags-batch-list').textContent;
    assert.match(txt, /vorgemerkten/);
    assert.equal(txt.includes('Gesamtfilter aufheben'), false);
    assert.match(txt, /Zurücksetzen/);
  }

  // CSS: .mw-tb-auto-next-hint.hidden & opacity:1 in forced-colors
  const s130 = rd('gui/static/style.css').slice(rd('gui/static/style.css').indexOf('/* ROADMAP #130 Durcharbeits-Fluss & Blockgröße (5-Theme WCAG-AA) */'));
  assert.match(s130, /\.mw-tb-auto-next-hint\.hidden/);
  assert.match(s130, /@media\s*\(forced-colors:\s*active\)[\s\S]*opacity:1/);
});
