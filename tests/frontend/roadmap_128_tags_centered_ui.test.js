import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const { initTagsBatchUI, renderTagsBatchPreview, renderTagsBatchApplyReport } = await importStaticModule('js/tags_batch_ui.js');
const { fetchEmbyTagsCached, invalidateEmbyTagsCache } = await importStaticModule('js/tags_modal_ui.js');
const nfoMod = await importStaticModule('js/nfo_editor.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = () => new Promise((r) => setTimeout(r, 10));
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
  tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }, { id: 'emilia', name: 'Emilia', tag: 'kind-emilia', max_fsk: 12 }],
  quick_tags: [],
};
const mkItem = (title, media_type, emby_id, status, fsk, genres = [], tags = ['kind-leon']) => ({
  title, media_type, emby_id, status, fsk, genres,
  tags_to_add: status === 'will_add' ? tags : [],
  tags_to_remove: status === 'already_present' ? tags : [],
  hints: [],
});
const mkRes = (items, sum = {}, ex = {}) => ({
  ok: true, emby_available: true, scope: 'all_categories', target_tags: ['kind-leon'],
  summary: {
    total: items.length, total_found: items.length, max_batch_items: 200, offset: 0, has_more: false,
    will_add: items.filter((x) => x.status === 'will_add').length,
    already_present: items.filter((x) => x.status === 'already_present').length,
    hidden_already_present: 0, hidden_missing: 0, not_in_emby: 0, error: 0, prebooked: 0, missing_fsk: 0, available_genres: [],
    ...sum,
  },
  items, ...ex,
});

test('E2-AK1: Tag-centered layout, visible Emby tags (XSS & offline fallback), multi-tag hint, all_categories default & 3-way filter', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);

  // Card hierarchy + updated description mentioning add & remove
  const cardBtns = $('widget-tags-batch')._all((e) => e.tagName === 'BUTTON');
  assert.deepEqual(cardBtns.map((b) => [b.id, b.classList.contains('btn-primary'), b.classList.contains('btn-secondary'), b.classList.contains('mw-tb-btn-subtle')]), [
    ['btn-open-tags-batch', true, false, false],
    ['btn-open-tags-family-check', false, true, false],
    ['btn-tags-batch-card-manage', false, false, true],
  ]);
  assert.match($('widget-tags-batch').textContent, /Ergänzt oder entfernt.*fremde Tags bleiben unberührt/i);

  // Step 1 / Step 2 defaults & 6 scopes
  assert.deepEqual($('tags-batch-scope-select').children.map((o) => o.value), ['all_categories', 'source_tag', 'collection', 'category', 'folder', 'profile_gap']);
  assert.equal($('tags-batch-scope-select').value, 'all_categories');
  const pBtns = $('tags-batch-presence-filter').children;
  assert.deepEqual(pBtns.map((b) => [b.getAttribute('data-presence'), b.getAttribute('aria-pressed'), b.textContent]), [
    ['present', 'true', 'Nur mit diesem Tag'],
    ['missing', 'false', 'Nur ohne dieses Tag'],
    ['all', 'false', 'Alle'],
  ]);

  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon', 'weihnachten', 'xss<img src=x>'] });
      return ok(mkRes([]));
    },
  });
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await tick();

  assert.deepEqual([
    $('tags-batch-step1-title').textContent,
    $('tags-batch-step2-title').textContent,
    $('tags-batch-quick-wrap').classList.contains('hidden'),
    $('tags-batch-target-collection-wrap').classList.contains('hidden'),
    $('tags-batch-target-category-wrap').classList.contains('hidden'),
    $('tags-batch-target-folder-wrap').classList.contains('hidden'),
    $('tags-batch-multi-tag-hint').classList.contains('hidden'),
    $('tags-batch-asymmetry-details').getAttribute('open'),
  ], ['1. Welches Tag (oder Profil) bearbeiten?', '2. Wo schauen?', true, true, true, true, true, null]);

  // Visible Emby tags disclosure with XSS-safe 1-click chips
  assert.equal($('tags-batch-emby-tags-summary').textContent, 'Vorhandene Emby-Tags anzeigen (3)');
  const chips = $('tags-batch-emby-tags-list')._all((e) => e.getAttribute('data-emby-tag') !== null);
  assert.equal(chips.length, 3);
  assert.equal($('tags-batch-emby-tags-list')._all((e) => e.tagName === 'IMG').length, 0);
  const xmasChip = chips.find((c) => c.getAttribute('data-emby-tag') === 'weihnachten');
  assert.equal(xmasChip.getAttribute('aria-pressed'), 'false');
  xmasChip.dispatchEvent('click');
  assert.deepEqual(ctrl.getSelectedTags(), ['weihnachten']);
  const xmasActive = $('tags-batch-emby-tags-list')._all((e) => e.getAttribute('data-emby-tag') === 'weihnachten')[0];
  assert.deepEqual([xmasActive.getAttribute('aria-pressed'), xmasActive.classList.contains('is-active'), xmasActive.textContent], ['true', true, '✓ weihnachten']);
  assert.equal($('tags-batch-multi-tag-hint').classList.contains('hidden'), true);

  // Selecting >= 2 tags reveals calm multi-tag hint
  $('tags-batch-emby-tags-list')._all((e) => e.getAttribute('data-emby-tag') === 'kind-leon')[0].dispatchEvent('click');
  assert.equal($('tags-batch-multi-tag-hint').classList.contains('hidden'), false);
  assert.match($('tags-batch-multi-tag-hint').textContent, /Mehrere Tags gewählt.*genau 1 Tag wählen/);

  // profile_gap hides tags-section & presence-wrap, shows profile_gap in step 1 with dynamic hint
  $('tags-batch-scope-select').value = 'profile_gap';
  $('tags-batch-scope-select').dispatchEvent('change');
  assert.deepEqual([
    $('tags-batch-step1-title').textContent,
    $('tags-batch-tags-section').classList.contains('hidden'),
    $('tags-batch-presence-wrap').classList.contains('hidden'),
    $('tags-batch-target-profile-gap-wrap').classList.contains('hidden'),
  ], ['1. Welches Kinder-Profil prüfen?', true, true, false]);
  assert.match($('tags-batch-gap-hint').textContent, /FSK ≤ 6.*kind-leon/);

  // Idle guide & details note
  assert.match($('tags-batch-list').textContent, /Tag oder Profil wählen.*Bereich wählen.*Gezielt ergänzen oder entfernen/s);
  assert.match($('tags-batch-asymmetry-note').textContent, /Emby[\s\S]*movie\.nfo[\s\S]*tvshow\.nfo/);
  assert.equal(/additiv|NFO-Saver/i.test($('tags-batch-asymmetry-note').textContent), false);

  // Offline / empty Emby tags fallback
  invalidateEmbyTagsCache();
  const doc2 = minDom(batchHtml);
  const ctrl2 = initTagsBatchUI({
    doc: doc2, getSettings: () => baseCfg,
    fetch: async (u) => u === '/api/emby/tags' ? ok({ ok: false, emby_available: false, tags: [] }) : ok({ collections: [] }),
  });
  await ctrl2.open({ triggerEl: doc2.getElementById('btn-open-tags-batch') });
  await tick();
  assert.equal(doc2.getElementById('tags-batch-emby-tags-summary').textContent, 'Vorhandene Emby-Tags anzeigen');
  assert.match(doc2.getElementById('tags-batch-emby-tags-list').textContent, /Keine Emby-Tags gefunden/);
});

test('E2-AK2: Safe +/- interactions (no delete trap), separate bulk actions, >=2 tag guard, pager guard & honest empty states', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  const presentRes = mkRes([
    mkItem('Paddington', 'movie', 'm1', 'already_present', 0, ['Familie']),
    mkItem('Bluey', 'tvshow', 's1', 'already_present', 6, ['Animation']),
  ], { total_found: 250, has_more: true, hidden_missing: 14, removable: 2 });
  const mixedRes = mkRes([
    mkItem('Neuer Film', 'movie', 'm2', 'will_add', 6, ['Familie']),
    mkItem('Paddington', 'movie', 'm1', 'already_present', 0, ['Familie']),
  ], { total_found: 2, removable: 1 });
  const multiRes = mkRes([
    mkItem('Paddington', 'movie', 'm1', 'already_present', 0, ['Familie'], ['kind-leon', 'weihnachten']),
    mkItem('Neuer Film', 'movie', 'm2', 'will_add', 6, ['Familie'], ['kind-leon', 'weihnachten']),
  ], { total_found: 2, removable: 1 }, { target_tags: ['kind-leon', 'weihnachten'] });
  const emptyPresent = mkRes([], { total_found: 0, hidden_missing: 12 });
  const emptyMissing = mkRes([], { total_found: 0, hidden_already_present: 9 });
  let nextMode = 'present';

  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['kind-leon', 'weihnachten'] });
      if (u.endsWith('/preview')) {
        if (nextMode === 'present') return ok(presentRes);
        if (nextMode === 'mixed') return ok(mixedRes);
        if (nextMode === 'multi') return ok(multiRes);
        if (nextMode === 'emptyPresent') return ok(emptyPresent);
        return ok(emptyMissing);
      }
      return ok(mkRes([]));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();

  // Default all_categories + present: sends presence_filter: 'present', NO path/category_id, starts with 0 planned changes!
  assert.deepEqual(reqs.at(-1).b, { scope: 'all_categories', tags: ['kind-leon'], presence_filter: 'present' });
  assert.deepEqual([ctrl.getSelectedItemIds(), ctrl.getRemoveItemIds(), $('btn-tags-batch-apply').disabled, $('btn-tags-batch-apply').textContent], [[], [], true, 'Änderungen anwenden']);
  assert.equal($('tags-batch-count-hidden-missing').classList.contains('hidden'), false);
  assert.match($('tags-batch-count-hidden-missing').textContent, /Ohne Tag ausgeblendet: 14/);
  assert.equal($('tags-batch-add-actions').classList.contains('hidden'), true);
  assert.equal($('tags-batch-remove-actions').classList.contains('hidden'), false);
  assert.equal($('btn-tags-batch-clear-remove').disabled, true);

  // Toggle single remove button -> aria-pressed="true", red badge is-will-remove, pager guard active!
  const remBtn = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 's1')[0];
  assert.deepEqual([remBtn.getAttribute('aria-pressed'), remBtn.textContent], ['false', 'Entfernen']);
  remBtn.dispatchEvent('click');
  assert.deepEqual(ctrl.getRemoveItemIds(), ['s1']);
  const remBtnOn = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 's1')[0];
  assert.deepEqual([remBtnOn.getAttribute('aria-pressed'), remBtnOn.textContent], ['true', '✓ Zum Entfernen markiert']);
  assert.ok($('tags-batch-list')._all((e) => e.classList.contains('is-will-remove')).length >= 2);
  assert.match($('tags-batch-list').textContent, /− Wird entfernt/);

  // Pager guard protects removeIds even when selectionManual is false
  const reqsBeforePage = reqs.length;
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.length, $('tags-batch-pager-confirm').classList.contains('hidden')], [reqsBeforePage, false]);
  assert.match($('tags-batch-pager-confirm-text').textContent, /Entfernen-Markierung in Block 1/);
  $('btn-tags-batch-pager-confirm-no').dispatchEvent('click');

  // Bulk remove actions
  $('btn-tags-batch-mark-remove-visible').dispatchEvent('click');
  assert.deepEqual(ctrl.getRemoveItemIds().sort(), ['m1', 's1']);
  $('btn-tags-batch-clear-remove').dispatchEvent('click');
  assert.deepEqual(ctrl.getRemoveItemIds(), []);

  // Switch to 'all': both selIds AND removeIds start empty; add bulk actions NEVER touch removeIds!
  nextMode = 'mixed';
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  await ctrl.runPreview();
  assert.equal(reqs.at(-1).b.presence_filter, 'all');
  assert.deepEqual([ctrl.getSelectedItemIds(), ctrl.getRemoveItemIds()], [[], []]);
  assert.match($('tags-batch-list').textContent, /Status: Ohne Tag/);
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'm1')[0].dispatchEvent('click');
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), ctrl.getRemoveItemIds()], [['m2'], ['m1']]);
  assert.match($('tags-batch-list').textContent, /Status: Wird ergänzt/);
  $('btn-tags-batch-deselect-visible').dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), ctrl.getRemoveItemIds()], [[], ['m1']]);

  // >= 2 tags: NO remove buttons rendered and remove bulk actions hidden!
  nextMode = 'multi';
  ctrl.setSelectedTags(['kind-leon', 'weihnachten']);
  await ctrl.runPreview();
  assert.equal($('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') !== null).length, 0);
  assert.equal($('tags-batch-remove-actions').classList.contains('hidden'), true);

  // Honest empty states for hidden_missing & hidden_already_present
  ctrl.setSelectedTags(['kind-leon']);
  nextMode = 'emptyPresent';
  $('btn-tags-batch-presence-present').dispatchEvent('click');
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /Kein Titel in diesem Bereich trägt dieses Tag\./);
  assert.equal($('tags-batch-count-hidden-missing').classList.contains('hidden'), false);

  nextMode = 'emptyMissing';
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /Alle 9 Titel besitzen dieses Tag bereits\./);
  assert.equal($('tags-batch-count-hidden-already').classList.contains('hidden'), false);
});

test('E2-AK3: Dynamic apply labels, inline remove confirmation, combined apply, cache invalidation & report', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  let embyTagCalls = 0;
  const fetchMock = async (u, o = {}) => {
    const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
    if (u === '/api/collections') return ok({ collections: [] });
    if (u === '/api/emby/tags') { embyTagCalls += 1; return ok({ ok: true, emby_available: true, tags: ['kind-leon'] }); }
    if (u.endsWith('/preview')) {
      return ok(mkRes([
        mkItem('Neuer Film', 'movie', 'm2', 'will_add', 0, ['Familie']),
        mkItem('Paddington', 'movie', 'm1', 'already_present', 0, ['Familie']),
        mkItem('Bluey', 'tvshow', 's1', 'already_present', 6, ['Animation']),
      ], { total_found: 240, has_more: true, removable: 2 }));
    }
    if (u.endsWith('/apply')) {
      const items = [
        { title: 'Neuer Film', media_type: 'movie', emby_id: 'm2', status: 'applied', added_tags: ['kind-leon'], nfo_status: 'emby_managed', hints: [] },
        { title: 'Paddington', media_type: 'movie', emby_id: 'm1', status: 'removed', removed_tags: ['kind-leon'], nfo_status: 'emby_managed', hints: [] },
        { title: 'Bluey', media_type: 'tvshow', emby_id: 's1', status: 'removed_nfo_warning', removed_tags: ['kind-leon'], nfo_status: 'missing', error: 'Emby OK, tvshow.nfo fehlt.', hints: [] },
      ];
      return ok({
        ok: true, partial: true, emby_available: true,
        summary: { applied: 1, removed: 1, removed_nfo_warning: 1, applied_nfo_warning: 0, already_present: 0, not_present: 0, not_in_emby: 0, error: 0 },
        items, failed_items: [items[2]],
      });
    }
    return ok({});
  };

  const ctrl = initTagsBatchUI({ doc, getSettings: () => baseCfg, fetch: fetchMock });
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await tick();
  assert.equal(embyTagCalls, 1);

  $('btn-tags-batch-presence-all').dispatchEvent('click');
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();

  // Pure add label -> direct apply without confirm
  const addCb = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm2')[0];
  addCb.checked = true; addCb.dispatchEvent('change');
  assert.equal($('btn-tags-batch-apply').textContent, '1 Titel aus Block 1 jetzt taggen');

  // Remove only label
  addCb.checked = false; addCb.dispatchEvent('change');
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'm1')[0].dispatchEvent('click');
  assert.equal($('btn-tags-batch-apply').textContent, 'Tag bei 1 Titel aus Block 1 entfernen');
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 's1')[0].dispatchEvent('click');
  assert.equal($('btn-tags-batch-apply').textContent, 'Tag bei 2 Titeln aus Block 1 entfernen');

  // Mixed label (+1 / -2)
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm2')[0].checked = true;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm2')[0].dispatchEvent('change');
  assert.equal($('btn-tags-batch-apply').textContent, 'Änderungen anwenden (+1 / −2) aus Block 1');

  // Click apply -> opens inline confirmation, does NOT send POST yet
  const reqsBeforeClick = reqs.length;
  $('btn-tags-batch-apply').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.length, $('tags-batch-remove-confirm').classList.contains('hidden'), $('tags-batch-remove-confirm').getAttribute('role'), $('tags-batch-remove-confirm').getAttribute('aria-live')], [reqsBeforeClick, false, 'status', 'polite']);
  assert.match($('tags-batch-remove-confirm-text').textContent, /Tag ‚kind-leon‘ bei 2 Titeln wirklich entfernen\?.*\+1 ergänzen.*Fremde Tags bleiben unberührt/);

  // Cancel dismisses cleanly
  $('btn-tags-batch-remove-confirm-no').dispatchEvent('click');
  assert.deepEqual([reqs.length, $('tags-batch-remove-confirm').classList.contains('hidden')], [reqsBeforeClick, true]);

  // Filter change dismisses open confirmation
  $('btn-tags-batch-apply').dispatchEvent('click');
  assert.equal($('tags-batch-remove-confirm').classList.contains('hidden'), false);
  $('tags-batch-filter-query').value = 'Pad'; $('tags-batch-filter-query').dispatchEvent('input');
  assert.equal($('tags-batch-remove-confirm').classList.contains('hidden'), true);
  $('tags-batch-filter-query').value = ''; $('tags-batch-filter-query').dispatchEvent('input');

  // Confirm yes sends POST /apply with emby_ids & remove_emby_ids (no presence_filter!)
  $('btn-tags-batch-apply').dispatchEvent('click');
  $('btn-tags-batch-remove-confirm-yes').dispatchEvent('click'); await tick();
  const applyReq = reqs.at(-1);
  assert.equal(applyReq.u, '/api/nas/tags-batch/apply');
  assert.deepEqual(applyReq.b.emby_ids, ['m2']);
  assert.deepEqual(applyReq.b.remove_emby_ids.sort(), ['m1', 's1']);
  assert.equal('presence_filter' in applyReq.b, false);

  // Cache was invalidated -> next fetchEmbyTagsCached actually re-fetches!
  await fetchEmbyTagsCached(fetchMock);
  assert.equal(embyTagCalls, 2);

  // Report & result rows + removed & nfo-warning counters
  assert.equal($('tags-batch-count-removed').classList.contains('hidden'), false);
  assert.match($('tags-batch-count-removed').textContent, /Entfernt: 2/);
  assert.equal($('tags-batch-count-nfo-warning').classList.contains('hidden'), false);
  assert.match($('tags-batch-count-nfo-warning').textContent, /NFO-Hinweise: 1/);
  assert.equal($('tags-batch-count-error').classList.contains('hidden'), true);
  assert.match($('tags-batch-report').textContent, /1 ergänzt.*2 in Emby entfernt \(1 mit NFO-Hinweis\).*0 Fehler/);
  assert.match($('tags-batch-report').textContent, /Bluey \(Serie\): Emby OK, tvshow\.nfo fehlt/);
  assert.match($('tags-batch-list').textContent, /Entfernt: kind-leon/);
  assert.match($('tags-batch-list').textContent, /In Emby entfernt · NFO-Hinweis/);

  // Standalone renderTagsBatchApplyReport with not_present & renderTagsBatchPreview without allowRemove
  const repHost = doc.createElement('div');
  renderTagsBatchApplyReport(repHost, { ok: true, summary: { applied: 0, removed: 2, not_present: 1, error: 0 }, failed_items: [] }, doc);
  assert.match(repHost.textContent, /2 entfernt.*1 nicht vorhanden.*0 Fehler/);
  const listHost = doc.createElement('div');
  renderTagsBatchPreview(listHost, mkRes([mkItem('A', 'movie', 'm1', 'already_present', 0)]), doc, { selectable: true, allowRemove: false });
  assert.equal(listHost._all((e) => e.getAttribute('data-batch-remove-id') !== null).length, 0);
});

test('E2-AK4: 5-theme WCAG-AA CSS, synchronous ?v=, all project invariants & ROADMAP #128 erledigt', () => {
  const css = rd('gui/static/style.css');
  for (const marker of ['ROADMAP #126 E1:', 'ROADMAP #126 E3', 'ROADMAP #127 E1:', 'ROADMAP #127 E2:', 'ROADMAP #127 UX-Polish', 'ROADMAP #127 UX-Feinschliff:', 'ROADMAP #128 Tag im Mittelpunkt & Entfernen', 'ROADMAP #128 UX-Feinschliff E3']) {
    assert.ok(css.includes(marker), `Missing CSS section: ${marker}`);
  }
  const s128 = css.slice(css.indexOf('ROADMAP #128 Tag im Mittelpunkt & Entfernen'));
  assert.match(s128, /:focus-visible/);
  assert.match(s128, /@media\s*\(max-width:\s*640px\)/);
  assert.match(s128, /@media\s*\(forced-colors:\s*active\)/);
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(s128), false);

  // Synchronous ?v= & import invariants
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

  // Zero Schnell-Tag & ROADMAP #128 marked done
  for (const rel of ['gui/static/index.html', 'gui/static/js/tags_batch_ui.js', 'gui/static/js/tags_modal_ui.js', 'gui/static/js/tags_manage_ui.js', 'gui/static/js/tags_settings_ui.js']) {
    assert.equal(/schnell-tag/i.test(rd(rel)), false, `Unexpected Schnell-Tag in ${rel}`);
  }
  const rm = rd('ROADMAP.md');
  assert.match(rm.slice(rm.indexOf('## 128.')), /- \[x\] \*\*Status:\*\* erledigt \(2026-12-27/);
});

test('E3-AK1..E3-AK5: Filter safety for removeIds, truthful NFO report, everyday language, CSS contrast/arrows & keyboard/focus/ARIA', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  let embyTagCalls = 0;
  const items = [
    mkItem('Abenteuer', 'movie', 'm1', 'will_add', 0, ['Familie']),
    mkItem('Grusel', 'movie', 'm2', 'will_add', 16, ['Horror']),
    mkItem('Paddington', 'movie', 'r1', 'already_present', 0, ['Familie']),
    mkItem('Scream', 'movie', 'r2', 'already_present', 16, ['Horror']),
  ];
  const fetchMock = async (u, o = {}) => {
    const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
    if (u === '/api/collections') return ok({ collections: [] });
    if (u === '/api/emby/tags') { embyTagCalls += 1; return ok({ ok: true, emby_available: true, tags: ['kind-leon', 'weihnachten'] }); }
    if (u.endsWith('/preview')) return ok(mkRes(items, { total_found: 240, has_more: true, removable: 2 }));
    if (u.endsWith('/apply')) {
      return ok({
        ok: true, partial: true, emby_available: true,
        summary: { applied: 0, applied_nfo_warning: 0, removed: 0, removed_nfo_warning: 1, already_present: 0, not_present: 0, not_in_emby: 0, error: 0 },
        items: [{ title: 'Bluey', media_type: 'tvshow', emby_id: 's1', status: 'removed_nfo_warning', removed_tags: ['kind-leon'], nfo_status: 'missing', error: 'In Emby gespeichert, aber tvshow.nfo fehlt.', hints: [] }],
        failed_items: [{ title: 'Bluey', media_type: 'tvshow', error: 'In Emby gespeichert, aber tvshow.nfo fehlt.' }],
      });
    }
    return ok({});
  };

  const ctrl = initTagsBatchUI({ doc, getSettings: () => baseCfg, fetch: fetchMock });

  // E3-AK5: open() in profile_gap focuses gapProfSel (not hidden freeIn)
  await ctrl.open({ triggerEl: $('btn-open-tags-family-check'), initialScope: 'profile_gap' });
  assert.equal(doc.activeElement, $('tags-batch-gap-profile-select'));
  ctrl.close({ restoreFocus: false });

  // Normal open, everyday labels & 3-way plural when >= 2 tags selected + chip aria-label
  await ctrl.open({ triggerEl: $('btn-open-tags-batch'), initialScope: 'all_categories' });
  assert.equal(/Trockenlauf|Profil-Lücke|NFO-Saver|additiv/i.test($('widget-tags-batch').textContent + $('tags-batch-asymmetry-note').textContent), false);
  assert.match($('tags-batch-scope-select').textContent, /Familien-Check \(fehlende Freigaben\)/);
  assert.equal($('btn-tags-batch-clear-remove').textContent, 'Alle Entfernen-Markierungen aufheben');
  ctrl.setSelectedTags(['kind-leon', 'custom-tag']);
  assert.deepEqual([$('btn-tags-batch-presence-present').textContent, $('btn-tags-batch-presence-missing').textContent], ['Mit gewählten Tags', 'Noch nicht alle gewählten Tags']);
  const chipRm = $('tags-batch-custom-chips')._all((e) => e.classList.contains('mw-quick-tag-chip-remove'))[0];
  assert.equal(chipRm.getAttribute('aria-label'), 'Tag custom-tag aus der Auswahl entfernen');
  chipRm.dispatchEvent('click');
  assert.deepEqual([$('btn-tags-batch-presence-present').textContent, $('btn-tags-batch-presence-missing').textContent], ['Nur mit diesem Tag', 'Nur ohne dieses Tag']);

  // E3-AK4: 'all' mode does NOT render "Neu: +..." for unchecked items, preview status line shows "Ohne Tag: N"
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  await ctrl.runPreview();
  assert.match($('tags-batch-count-will-add').textContent, /Ohne Tag: 2/);
  assert.equal(/Neu: \+/.test($('tags-batch-list').textContent), false);
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].checked = true;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].dispatchEvent('change');
  assert.match($('tags-batch-list').textContent, /Neu: \+kind-leon/);

  // E3-AK1: Filter safety for removeIds
  // Mark r1 (FSK 0) & r2 (FSK 16) for removal, select m2 (FSK 16) for add, then filter FSK <= 6
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm2')[0].checked = true;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm2')[0].dispatchEvent('change');
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'r1')[0].dispatchEvent('click');
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'r2')[0].dispatchEvent('click');
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.equal($('tags-batch-hidden-selected-warn').classList.contains('hidden'), false);
  assert.equal($('btn-tags-batch-keep-visible').classList.contains('hidden'), false);
  assert.match($('tags-batch-hidden-selected-text').textContent, /1 zum Ergänzen und 1 zum Entfernen markierte Titel sind ausgeblendet/);

  // Check #btn-tags-batch-select-only-visible touches ONLY selIds (NOT removeIds)
  $('btn-tags-batch-select-only-visible').dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), ctrl.getRemoveItemIds().sort()], [['m1'], ['r1', 'r2']]);

  // Pure-remove hidden warning keeps #btn-tags-batch-keep-visible visible & shows singular consequence
  assert.equal($('btn-tags-batch-keep-visible').classList.contains('hidden'), false);
  assert.match($('tags-batch-hidden-selected-text').textContent, /1 zum Entfernen markierter Titel ist durch den Filter ausgeblendet — das Tag wird bei diesem Titel beim Anwenden trotzdem entfernt/);

  // Uncheck m1 -> pure remove styling + dynamic confirm text with hidden count + Escape focus return
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].checked = false;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].dispatchEvent('change');
  assert.equal($('btn-tags-batch-apply').classList.contains('is-remove-only'), true);
  $('btn-tags-batch-apply').dispatchEvent('click');
  assert.equal($('tags-batch-remove-confirm').classList.contains('hidden'), false);
  assert.equal($('btn-tags-batch-remove-confirm-yes').textContent, 'Ja, Tag entfernen');
  assert.match($('tags-batch-remove-confirm-text').textContent, /davon 1 aktuell durch Filter ausgeblendet/);
  assert.equal($('btn-tags-batch-remove-confirm-yes').getAttribute('aria-describedby'), 'tags-batch-remove-confirm-text');
  assert.equal($('btn-tags-batch-remove-confirm-no').getAttribute('aria-describedby'), 'tags-batch-remove-confirm-text');
  doc.fireKey('Escape');
  assert.deepEqual([$('tags-batch-remove-confirm').classList.contains('hidden'), doc.activeElement], [true, $('btn-tags-batch-apply')]);

  // Pager confirm focus & Escape closes only pager confirm
  $('btn-tags-batch-next-page').dispatchEvent('click');
  assert.deepEqual([$('tags-batch-pager-confirm').classList.contains('hidden'), doc.activeElement], [false, $('btn-tags-batch-pager-confirm-no')]);
  assert.equal($('btn-tags-batch-pager-confirm-yes').getAttribute('aria-describedby'), 'tags-batch-pager-confirm-text');
  doc.fireKey('Escape');
  assert.deepEqual([$('tags-batch-pager-confirm').classList.contains('hidden'), doc.activeElement, $('modal-tags-batch-preview').classList.contains('hidden')], [true, $('btn-tags-batch-next-page'), false]);

  // keepOnlyVisible prunes BOTH selIds and removeIds to visible!
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].checked = true;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].dispatchEvent('change');
  $('btn-tags-batch-keep-visible').dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), ctrl.getRemoveItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [['m1'], ['r1'], true]);

  // btnMarkRemVis disabled when no removable items are visible
  $('tags-batch-filter-status').value = 'will_add'; $('tags-batch-filter-status').dispatchEvent('change');
  assert.equal($('btn-tags-batch-mark-remove-visible').disabled, true);
  $('tags-batch-filter-status').value = 'all'; $('tags-batch-filter-status').dispatchEvent('change');
  assert.equal($('btn-tags-batch-mark-remove-visible').disabled, false);

  // E3-AK2 & E3-AK5: Pure remove with removed_nfo_warning > 0 omits "0 ergänzt" & refreshes open embyDetails immediately
  $('tags-batch-emby-tags-details').open = true;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].checked = false;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].dispatchEvent('change');
  const callsBeforeApply = embyTagCalls;
  await ctrl.runApply({ confirmed: true });
  await tick();
  assert.equal(embyTagCalls, callsBeforeApply + 1);
  assert.equal($('tags-batch-report').textContent, 'Ergebnis: 1 in Emby entfernt (1 mit NFO-Hinweis), 0 Fehler.Teilfehler / Hinweise (1):Bluey (Serie): In Emby gespeichert, aber tvshow.nfo fehlt.');
  assert.deepEqual([$('tags-batch-count-removed').textContent, $('tags-batch-count-nfo-warning').textContent, $('tags-batch-count-error').classList.contains('hidden')], ['Entfernt: 1', 'NFO-Hinweise: 1', true]);

  // E3-AK5: Deduplicated emby_error alert boxes per row (only item-specific errors render per row)
  const errHost = doc.createElement('div');
  renderTagsBatchPreview(errHost, {
    emby_available: true, emby_error: 'Emby nicht erreichbar.',
    items: [
      { title: 'Film A', media_type: 'movie', status: 'error', error: 'Emby nicht erreichbar.', hints: [] },
      { title: 'Film B', media_type: 'movie', status: 'error', error: 'Anderer Einzelfehler', hints: [] },
    ],
  }, doc);
  assert.equal(errHost._all((e) => e.getAttribute('role') === 'alert').length, 1);
  assert.equal(errHost._all((e) => e.getAttribute('role') === 'alert')[0].textContent, 'Anderer Einzelfehler');

  // E3-AK4: CSS E3 checks (disclosure arrows, red confirm button contrast, mobile target size, forced-colors)
  const e3Css = rd('gui/static/style.css').slice(rd('gui/static/style.css').indexOf('ROADMAP #128 UX-Feinschliff E3'));
  assert.match(e3Css, /\.mw-tb-info-toggle::before\{content:'▸ '/);
  assert.match(e3Css, /\.mw-tb-info-disclosure\[open\] \.mw-tb-info-toggle::before\{content:'▾ '/);
  assert.match(e3Css, /\.mw-tb-remove-confirm-yes\{[^}]*background:#b91c1c;color:#ffffff/);
  assert.match(e3Css, /#btn-tags-batch-apply\.is-remove-only/);
  assert.match(e3Css, /min-height:36px/);
  assert.match(e3Css, /@media\s*\(forced-colors:\s*active\)/);
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(e3Css), false);
});

test('E4-AK2 & E4-AK3: Mutual confirm dismissal, openManage Emby refresh, report 0 entfernt, plural empty states & CSS/HTML polish', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  let embyTagCalls = 0, previewMode = 'normal';
  const items = [
    mkItem('Abenteuer', 'movie', 'm1', 'will_add', 0, ['Familie']),
    mkItem('Paddington', 'movie', 'r1', 'already_present', 0, ['Familie']),
    mkItem('Scream', 'movie', 'r2', 'already_present', 16, ['Horror']),
  ];
  const fetchMock = async (u) => {
    if (u === '/api/collections') return ok({ collections: [] });
    if (u === '/api/emby/tags') { embyTagCalls += 1; return ok({ ok: true, emby_available: true, tags: ['kind-leon', 'weihnachten'] }); }
    if (u.endsWith('/preview')) {
      if (previewMode === 'emptyPresent') return ok(mkRes([], { total_found: 0, hidden_missing: 5 }));
      if (previewMode === 'emptyMissing') return ok(mkRes([], { total_found: 0, hidden_already_present: 5 }));
      return ok(mkRes(items, { total_found: 240, has_more: true, removable: 2 }));
    }
    return ok({});
  };

  const ctrl = initTagsBatchUI({ doc, getSettings: () => baseCfg, fetch: fetchMock });
  await ctrl.open({ triggerEl: $('btn-open-tags-batch'), initialScope: 'all_categories' });
  await tick();

  // E4-AK2: Mutual closing between remove-confirm and pager-confirm + clearRemove clears pager-confirm
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].checked = true;
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm1')[0].dispatchEvent('change');
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'r1')[0].dispatchEvent('click');
  $('tags-batch-list')._all((e) => e.getAttribute('data-batch-remove-id') === 'r2')[0].dispatchEvent('click');
  $('tags-batch-filter-fsk').value = '6'; $('tags-batch-filter-fsk').dispatchEvent('change');

  // Combined confirm puts hidPart directly after remPart (before addPart)
  $('btn-tags-batch-apply').dispatchEvent('click');
  assert.equal($('tags-batch-remove-confirm').classList.contains('hidden'), false);
  assert.match($('tags-batch-remove-confirm-text').textContent, /bei 2 Titeln \(davon 1 aktuell durch Filter ausgeblendet\) wirklich entfernen\? \(zusätzlich \+1 ergänzen\)/);

  // Opening pager-confirm closes remove-confirm
  $('btn-tags-batch-next-page').dispatchEvent('click');
  assert.deepEqual([$('tags-batch-pager-confirm').classList.contains('hidden'), $('tags-batch-remove-confirm').classList.contains('hidden')], [false, true]);

  // Opening remove-confirm closes pager-confirm
  $('btn-tags-batch-apply').dispatchEvent('click');
  assert.deepEqual([$('tags-batch-remove-confirm').classList.contains('hidden'), $('tags-batch-pager-confirm').classList.contains('hidden')], [false, true]);

  // Pager-confirm is also dismissed when clicking btn-tags-batch-clear-remove
  $('btn-tags-batch-next-page').dispatchEvent('click');
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), false);
  $('btn-tags-batch-clear-remove').dispatchEvent('click');
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), true);

  // E4-AK2: openManage -> onSaved immediately refreshes open embyDetails
  $('tags-batch-emby-tags-details').open = true;
  const callsBeforeManage = embyTagCalls;
  await ctrl.openManage($('btn-tags-batch-manage'));
  $('btn-tags-manage-save').dispatchEvent('click');
  await tick();
  assert.equal(embyTagCalls, callsBeforeManage + 1);

  // E4-AK3: renderTagsBatchApplyReport shows "0 entfernt" when not_present > 0 and no add/rem occurred
  const repHost = doc.createElement('div');
  renderTagsBatchApplyReport(repHost, { ok: true, summary: { applied: 0, removed: 0, not_present: 2, error: 0 }, failed_items: [] }, doc);
  assert.equal(repHost.textContent, 'Ergebnis: 0 entfernt, 2 nicht vorhanden, 0 Fehler.');

  // E4-AK3: Plural & single-tag empty states use layout-neutral "unter ‚Welche Titel anzeigen?‘" and omit "Entfernen" for >=2 tags
  ctrl.setSelectedTags(['kind-leon', 'weihnachten']);
  previewMode = 'emptyPresent';
  $('btn-tags-batch-presence-present').dispatchEvent('click');
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /unter ‚Welche Titel anzeigen\?‘.*„Noch nicht alle gewählten Tags“/);
  assert.equal(/\boben\b/i.test($('tags-batch-list').textContent), false);

  previewMode = 'emptyMissing';
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /unter ‚Welche Titel anzeigen\?‘.*„Mit gewählten Tags“/);
  assert.equal(/Entfernen|oben/i.test($('tags-batch-list').textContent), false);

  // E4-AK3: CSS & HTML polish
  const e3Css = rd('gui/static/style.css').slice(rd('gui/static/style.css').indexOf('ROADMAP #128 UX-Feinschliff E3'));
  assert.match(e3Css, /\.mw-tb-info-toggle::before\{content:'▸ ';display:inline-block;margin-right:4px\}/);
  assert.match(e3Css, /#btn-tags-batch-apply\.is-remove-only:not\(:disabled\)/);
  const statusOpt = $('tags-batch-filter-status').children.find((o) => o.value === 'will_add');
  assert.equal(statusOpt?.textContent, 'Ohne Tag');
});
