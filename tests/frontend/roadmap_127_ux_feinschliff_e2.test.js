import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importStaticModule } from './_cache_version.js';

const { initTagsBatchUI } = await importStaticModule('js/tags_batch_ui.js');
const { openTagsModal } = await importStaticModule('js/tags_modal_ui.js');
const { openTagsManageDialog } = await importStaticModule('js/tags_manage_ui.js');
const { renderTagSettingsUI } = await importStaticModule('js/tags_settings_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = () => new Promise((r) => setTimeout(r, 10));
const VOID = new Set(['img', 'input', 'br', 'hr']);

function minDom(html = '') {
  const byId = new Map(), reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const all = (r, p, o = []) => { for (const c of r.children) { if (p(c)) o.push(c); all(c, p, o); } return o; };
  const txt = (e) => e._t.join('') + e.children.map(txt).join('');
  const mk = (t) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: t.toUpperCase(), type: '', value: '', checked: false, disabled: false, dataset: {}, children: [], parentNode: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id' || k === 'type' || k === 'value') el[k] = sv; else if (k === 'class') el.className = sv; else if (k === 'disabled' || k === 'checked') el[k] = true; },
      getAttribute: (k) => at.get(k) ?? null, removeAttribute(k) { at.delete(k); if (k === 'disabled') el.disabled = false; },
      _all: (p) => all(el, p), focus() {},
      querySelector(s) { const m = String(s || '').trim(); return all(el, (c) => m.startsWith('#') ? c.id === m.slice(1) : m.startsWith('.') ? c.classList.contains(m.slice(1)) : c.tagName.toLowerCase() === m.toLowerCase())[0] || null; },
      querySelectorAll(s) { const m = String(s || '').trim(); return all(el, (c) => m.startsWith('#') ? c.id === m.slice(1) : m.startsWith('.') ? c.classList.contains(m.slice(1)) : c.tagName.toLowerCase() === m.toLowerCase()); },
      appendChild(c) { c.parentNode = el; el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && !el.value) el.value = c.value; reg(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); c.parentNode = null; } return c; },
      remove() { el.parentNode?.removeChild?.(el); },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).slice().forEach((f) => f.call(el, e)); },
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
  const body = mk('body'); parse(body, html);
  return { body, createElement: mk, getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), addEventListener() {}, removeEventListener() {} };
}

const html = rd('gui/static/index.html');
const batchHtml = html.slice(html.indexOf('<div id="library-tab-tools"'), html.indexOf('<div id="view-settings"')) + html.slice(html.indexOf('<div id="modal-tags-batch-preview"'), html.indexOf('<!-- Modal: Health-Hinweise'));
const mkItem = (title, media_type, emby_id, status, fsk, genres = []) => ({ title, media_type, emby_id, status, fsk, genres, tags_to_add: status === 'will_add' ? ['kind-leon'] : [], hints: [] });
const mkRes = (items, sum = {}, ex = {}) => ({ ok: true, emby_available: true, summary: { total: items.length, total_found: items.length, max_batch_items: 200, offset: 0, has_more: false, will_add: items.filter((x) => x.status === 'will_add').length, already_present: items.filter((x) => x.status === 'already_present').length, hidden_already_present: 0, not_in_emby: 0, error: 0, prebooked: 0, missing_fsk: 0, available_genres: [], ...sum }, items, ...ex });
const baseCfg = { sync_categories: [{ id: 'cf', name: 'Filme', nas_sub: '/F', targets: { nas: '/F' } }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }, { id: 'emilia', name: 'Emilia', tag: 'kind-emilia<b>x</b>', max_fsk: 12 }], quick_tags: [] };

test('E2-AK1: Card hierarchy, 2-step wizard, dynamic gap hint, single preview CTA, 1-2-3 idle guide & details disclosure', async () => {
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const cardBtns = $('widget-tags-batch')._all((e) => e.tagName === 'BUTTON');
  assert.deepEqual(cardBtns.map((b) => [b.id, b.textContent.trim()]), [
    ['btn-open-tags-batch', 'Stapel-Tagging starten…'],
    ['btn-open-tags-family-check', 'Familien-Check…'],
    ['btn-tags-batch-card-manage', 'Profile verwalten…'],
  ]);
  assert.ok(cardBtns[0].classList.contains('btn-primary') && cardBtns[1].classList.contains('btn-secondary') && cardBtns[2].classList.contains('mw-tb-btn-subtle'));

  const ftBtns = doc.querySelector('.mw-tb-ft')._all((e) => e.tagName === 'BUTTON').map((b) => b.id);
  assert.deepEqual(ftBtns, ['btn-tags-batch-cancel', 'btn-tags-batch-apply']);
  assert.equal($('btn-tags-batch-presence-present').getAttribute('aria-pressed'), 'true');
  assert.equal($('tags-batch-asymmetry-details').getAttribute('open'), null);
  assert.ok($('tags-batch-asymmetry-details')._all((e) => e.tagName === 'SUMMARY')[0].textContent.includes('ⓘ Details zu Emby & NFO'));
  assert.ok($('tags-batch-core-hint').textContent.includes('Bestehende fremde Tags bleiben immer erhalten'));

  const ctrl = initTagsBatchUI({ doc, getSettings: () => baseCfg, fetch: async (u) => ok(u === '/api/collections' ? { collections: [{ id: 'c1', name: 'Fam', items: [{}] }] } : mkRes([mkItem('Pad', 'movie', 'm1', 'will_add', 0)])) });
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  assert.ok($('tags-batch-list').querySelector('.mw-tb-guide') && /noch nichts geändert/i.test($('tags-batch-list').textContent));
  assert.deepEqual([$('tags-batch-step1-title').textContent, $('tags-batch-step2-title').textContent, $('tags-batch-presence-wrap').classList.contains('hidden'), $('btn-tags-batch-preview').classList.contains('btn-primary'), $('tags-batch-counters').classList.contains('hidden')], ['1. Welches Tag (oder Profil) bearbeiten?', '2. Wo schauen?', false, true, true]);

  $('tags-batch-scope-select').value = 'profile_gap';
  $('tags-batch-scope-select').dispatchEvent('change');
  assert.deepEqual([$('tags-batch-step1-title').textContent, $('tags-batch-tags-section').classList.contains('hidden'), $('tags-batch-presence-wrap').classList.contains('hidden')], ['1. Welches Kinder-Profil prüfen?', true, true]);
  assert.match($('tags-batch-gap-hint').textContent, /FSK ≤ 6.*kind-leon/);
  $('tags-batch-gap-profile-select').value = 'emilia';
  $('tags-batch-gap-profile-select').dispatchEvent('change');
  assert.match($('tags-batch-gap-hint').textContent, /FSK ≤ 12.*kind-emilia<b>x<\/b>/);
  assert.equal($('tags-batch-gap-hint')._all((e) => e.tagName === 'B').length, 0);

  await ctrl.runPreview();
  assert.deepEqual([$('btn-tags-batch-preview').classList.contains('btn-secondary'), $('btn-tags-batch-preview').classList.contains('btn-primary'), $('btn-tags-batch-apply').textContent], [true, false, '1 Titel jetzt taggen']);
});

test('E2-AK2 & E2-AK3: only_missing, smart auto/manual selection, protected query, pager guard 1A, calm counters & dynamic apply label', async () => {
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id), reqs = [];
  const p0 = mkRes([mkItem('Alpha', 'movie', 'm1', 'will_add', 0, ['Familie']), mkItem('Beta', 'movie', 'm2', 'will_add', 12, ['Action']), mkItem('Gamma', 'tvshow', 's1', 'already_present', 6, ['Familie'])], { total_found: 250, has_more: true, hidden_already_present: 4, available_genres: ['Familie', 'Action'] }, { limit_warning: 'Zeige 1–200 von 250.' });
  const p1 = mkRes([mkItem('Delta', 'movie', 'm201', 'will_add', 0, ['Familie']), mkItem('Epsilon', 'movie', 'm202', 'will_add', 16, ['Horror'])], { total_found: 250, offset: 200, has_more: false, available_genres: ['Familie', 'Horror'] }, { limit_warning: 'Zeige 201–250 von 250.' });
  const allTagged = mkRes([], { total_found: 0, will_add: 0, hidden_already_present: 7 });
  let modeRes = 'normal';
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'Fam', items: [{}] }] });
      if (u.endsWith('/preview')) return ok(modeRes === 'empty' ? allTagged : ((b?.offset || 0) >= 200 ? p1 : p0));
      return ok(mkRes([], { applied: b.emby_ids.length }, { failed_items: [] }));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  $('tags-batch-scope-select').value = 'collection'; $('tags-batch-scope-select').dispatchEvent('change');
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();
  assert.deepEqual([reqs.at(-1).b.presence_filter, $('tags-batch-limit-info').classList.contains('hidden')], ['missing', true]);
  assert.match($('tags-batch-pager-info').textContent, /Block 1 \(Titel 1–3 von 250\).*200er-Block/);
  assert.equal($('btn-tags-batch-apply').textContent, '2 Titel aus Block 1 jetzt taggen');
  assert.deepEqual([$('tags-batch-counters').classList.contains('hidden'), $('tags-batch-count-will-add').classList.contains('hidden'), $('tags-batch-count-hidden-already').classList.contains('hidden'), $('tags-batch-count-error').classList.contains('hidden')], [false, false, false, true]);
  assert.deepEqual([$('tags-batch-selection-count').getAttribute('aria-live'), $('tags-batch-hidden-selected-warn').getAttribute('aria-live')], ['polite', 'polite']);

  // Query search in Auto mode: display only, preserves selIds & Auto mode, no warn, no fetch
  const reqsBeforeQuery = reqs.length;
  $('tags-batch-filter-query').value = 'Alpha';
  $('tags-batch-filter-query').dispatchEvent('input');
  assert.deepEqual([reqs.length, ctrl.getSelectedItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [reqsBeforeQuery, ['m1', 'm2'], true]);
  assert.match($('tags-batch-selection-count').textContent, /Geplant: \+2 von 2 im Block zum Ergänzen gewählt \(1 von 3 sichtbar · 1 ausgefiltert\)/);
  $('tags-batch-filter-query').value = '';
  $('tags-batch-filter-query').dispatchEvent('input');

  // Structural filter in Auto mode adapts selIds live & stays across auto paging to block 2
  $('tags-batch-filter-fsk').value = '6';
  $('tags-batch-filter-fsk').dispatchEvent('change');
  assert.deepEqual([ctrl.getSelectedItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden'), $('btn-tags-batch-apply').textContent], [['m1'], true, '1 Titel aus Block 1 jetzt taggen']);
  $('btn-tags-batch-next-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.at(-1).b.offset, ctrl.getSelectedItemIds(), $('btn-tags-batch-apply').textContent, $('tags-batch-pager-confirm').classList.contains('hidden')], [200, ['m201'], '1 Titel aus Block 2 jetzt taggen', true]);

  // Manual toggle -> manual mode (even with 0 selected!), pager requires inline confirm
  const cb = $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') === 'm201')[0];
  cb.checked = false; cb.dispatchEvent('change');
  assert.deepEqual([ctrl.getSelectedItemIds(), $('btn-tags-batch-apply').disabled, $('btn-tags-batch-apply').textContent], [[], true, 'Änderungen anwenden']);
  assert.match($('tags-batch-selection-count').textContent, /0 von 2 im Block zum Ergänzen gewählt/);
  const reqsBeforePrev = reqs.length;
  $('btn-tags-batch-prev-page').dispatchEvent('click'); await tick();
  assert.deepEqual([reqs.length, $('tags-batch-pager-confirm').classList.contains('hidden')], [reqsBeforePrev, false]);
  assert.match($('tags-batch-pager-confirm-text').textContent, /Manuelle Auswahl in Block 2/);
  $('btn-tags-batch-pager-confirm-no').dispatchEvent('click');
  assert.deepEqual([reqs.length, $('tags-batch-pager-confirm').classList.contains('hidden')], [reqsBeforePrev, true]);

  // Confirm yes loads block 1 & resets manual mode; open pager-confirm is dismissed by close() and inv()
  $('btn-tags-batch-prev-page').dispatchEvent('click');
  ctrl.close({ restoreFocus: false });
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), true);
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await ctrl.runPreview({ offset: 200 });
  $('btn-tags-batch-deselect-visible').dispatchEvent('click');
  $('btn-tags-batch-prev-page').dispatchEvent('click');
  assert.equal($('tags-batch-pager-confirm').classList.contains('hidden'), false);
  $('btn-tags-batch-pager-confirm-yes').dispatchEvent('click'); await tick();
  assert.equal(reqs.at(-1).b.offset, undefined);
  $('btn-tags-batch-presence-all').dispatchEvent('click');
  assert.deepEqual([$('btn-tags-batch-apply').disabled, $('tags-batch-filter-fsk').value, $('tags-batch-counters').classList.contains('hidden')], [true, 'all', true]);

  // Preview with presence_filter: 'all', then apply omits presence_filter
  await ctrl.runPreview();
  assert.equal(reqs.at(-1).b.presence_filter, 'all');
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  await ctrl.runApply();
  assert.equal('presence_filter' in reqs.filter((r) => r.u.endsWith('/apply')).at(-1).b, false);

  // Honest empty state when all items are hidden by presence_filter: 'missing'
  modeRes = 'empty';
  $('btn-tags-batch-presence-missing').dispatchEvent('click');
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /Alle 7 Titel besitzen dieses Tag bereits/);
  assert.deepEqual([$('tags-batch-counters').classList.contains('hidden'), $('tags-batch-count-hidden-already').classList.contains('hidden'), $('tags-batch-count-will-add').classList.contains('hidden')], [false, false, true]);
});

test('E2-AK3 & E2-AK4: CSS disabled/forced-colors rules, Favoriten-Tags across all 4 surfaces & invariants', () => {
  const css = rd('gui/static/style.css');
  for (const marker of ['ROADMAP #126 E1:', 'ROADMAP #126 E3', 'ROADMAP #127 E1:', 'ROADMAP #127 E2:', 'ROADMAP #127 UX-Polish']) {
    assert.ok(css.includes(marker), `Missing section comment: ${marker}`);
  }
  const feinCss = css.slice(css.indexOf('ROADMAP #127 UX-Feinschliff:'));
  assert.match(feinCss, /#modal-tags-batch-preview \.btn-primary:disabled,[\s\S]*#modal-tags-batch-preview \.btn-primary:disabled:hover,[\s\S]*#modal-tags-batch-preview \.btn-primary:disabled:active\{[^}]*background:var\(--bg-input\)[^}]*background-image:none[^}]*color:var\(--text-muted\)[^}]*border:1px solid var\(--border-light\)[^}]*box-shadow:none[^}]*cursor:not-allowed[^}]*transform:none/);
  assert.match(feinCss, /@media\s*\(forced-colors:\s*active\)\{[\s\S]*background:ButtonFace;color:GrayText;border-color:ButtonBorder/);
  assert.match(feinCss, /@media\s*\(max-width:\s*640px\)/);
  assert.match(feinCss, /:focus-visible/);
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(feinCss), false);

  // Zero "Schnell-Tag" leftovers across all 5 UI files
  for (const rel of ['gui/static/index.html', 'gui/static/js/tags_batch_ui.js', 'gui/static/js/tags_modal_ui.js', 'gui/static/js/tags_manage_ui.js', 'gui/static/js/tags_settings_ui.js']) {
    assert.equal(/schnell-tag/i.test(rd(rel)), false, `Unexpected Schnell-Tag in ${rel}`);
  }
  assert.match(html, /Favoriten-Tags \(1-Klick-Knöpfe/);

  // Verify Favoriten-Tags on modal, manage dialog & settings empty state + hidden when empty in batch
  const d1 = minDom('<div id="settings-tag-profiles-list"></div><div id="settings-quick-tags-list"></div>');
  renderTagSettingsUI({ doc: d1, getSettings: () => ({ tag_profiles: [], quick_tags: [] }) });
  assert.match(d1.getElementById('settings-quick-tags-list').textContent, /Keine Favoriten-Tags hinterlegt/);

  const d2 = minDom('');
  const modal = openTagsModal({ doc: d2, quickTags: ['weihnachten'], tagProfiles: [] });
  assert.match(d2.getElementById('mw-tags-modal-quick').textContent, /Favoriten-Tags \(1-Klick-Knöpfe\)/);
  assert.match(d2.getElementById('mw-tags-modal-manage-btn').textContent, /Favoriten-Tags/);
  modal.close({ restoreFocus: false });

  const d3 = minDom('');
  const mg = openTagsManageDialog({ doc: d3, quickTags: [], tagProfiles: [] });
  assert.match(d3.getElementById('modal-tags-manage').textContent, /Favoriten-Tags \(1-Klick-Knöpfe\)/);
  mg.close({ restoreFocus: false });

  // Batch modal hides quick-wrap completely when quick_tags is empty
  const d4 = minDom(batchHtml);
  const ctrl = initTagsBatchUI({ doc: d4, getSettings: () => baseCfg, fetch: async () => ok({ collections: [] }) });
  assert.equal(d4.getElementById('tags-batch-quick-wrap').classList.contains('hidden'), true);
  assert.equal(d4.getElementById('tags-batch-quick-list').classList.contains('hidden'), true);
  assert.ok(ctrl);
});
