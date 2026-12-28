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
  quick_tags: ['FavoritTag'],
};

const mkItem = (title, media_type, emby_id, fsk, ex = {}) => ({
  title, media_type, emby_id,
  status: ex.status || 'will_add',
  fsk,
  genres: ex.genres || ['Familie'],
  current_tags: ex.current_tags || ['Emilia_ab_11'],
  prebooked: Boolean(ex.prebooked),
  above_profile_fsk: Boolean(ex.above_profile_fsk),
  tags_to_add: (ex.status || 'will_add') === 'will_add' ? ['Mattheo'] : [],
  tags_to_remove: ex.tags_to_remove || [],
  hints: ex.hints || (ex.above_profile_fsk ? [`Über FSK-Grenze (Mattheo): FSK ${fsk} > FSK 6 — wäre erst ab FSK ${fsk} sichtbar.`] : []),
});

const mkRes = (items, sum = {}, ex = {}) => ({
  ok: true, emby_available: ex.emby_available ?? true, scope: ex.scope || 'source_tag', target_tags: ex.target_tags || ['Mattheo'],
  summary: {
    total: items.length, total_found: items.length, max_batch_items: 200, page_size: 200, offset: 0, has_more: false,
    source_tag: 'Emilia_ab_11',
    will_add: items.filter((x) => x.status === 'will_add').length,
    already_present: items.filter((x) => x.status === 'already_present').length,
    removable: items.filter((x) => x.tags_to_remove?.length).length,
    prebooked: items.filter((x) => x.prebooked).length,
    prebooked_total: items.filter((x) => x.prebooked).length,
    hidden_already_present: 0, hidden_missing: 0, hidden_skipped: 0, hidden_not_prebooked: 0,
    hidden_fsk: 0, hidden_media_type: 0, hidden_genres: 0, hidden_excluded_tags: 0,
    available_genres_all: ['Familie'], available_tags_all: ['Emilia_ab_11'], ...sum,
  },
  items, ...ex,
});

const checkedIds = (doc) => doc.querySelectorAll('.mw-tb-item-cb').filter((c) => c.checked).map((c) => c.getAttribute('data-batch-item-id'));
const clickPresence = (doc, val) => doc.getElementById('tags-batch-presence-filter').querySelectorAll('button').find((b) => b.getAttribute('data-presence') === val).dispatchEvent('click');
const activePresence = (doc) => doc.getElementById('tags-batch-presence-filter').querySelectorAll('button').find((b) => b.getAttribute('aria-pressed') === 'true')?.getAttribute('data-presence');

test('AK-F1: Scope option, source-tag dropdown (profiles+favorites+async Emby with selection stability) & smart missing default', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);

  // Scope option present directly after all_categories
  const scOpts = $('tags-batch-scope-select').children;
  assert.deepEqual(scOpts.map((o) => o.value), ['all_categories', 'source_tag', 'collection', 'category', 'folder', 'profile_gap']);
  assert.equal(scOpts[1].textContent, 'Titel eines vorhandenen Tags (übernehmen)');

  let resolveEmby;
  const embyPromise = new Promise((r) => { resolveEmby = r; });
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return embyPromise;
      return ok(mkRes([]));
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  assert.equal(activePresence(doc), 'present');
  assert.equal($('tags-batch-target-source-tag-wrap').classList.contains('hidden'), true);

  // Before async Emby finishes: profiles + favorites present, placeholder '' is kept (minDom auto-select protection)
  const srcSel = $('tags-batch-source-tag-select');
  assert.equal(srcSel.value, '');
  assert.deepEqual(srcSel.children.map((o) => [o.value, o.textContent]), [
    ['', 'Quell-Tag wählen…'],
    ['Mattheo', 'Mattheo (Mattheo)'],
    ['FavoritTag', 'FavoritTag'],
  ]);

  // Switching scope to source_tag reveals wrap & auto-switches present -> missing
  $('tags-batch-scope-select').value = 'source_tag';
  $('tags-batch-scope-select').dispatchEvent('change');
  assert.equal($('tags-batch-target-source-tag-wrap').classList.contains('hidden'), false);
  assert.equal($('tags-batch-tags-section').classList.contains('hidden'), false);
  assert.equal($('tags-batch-presence-wrap').classList.contains('hidden'), false);
  assert.equal(activePresence(doc), 'missing');

  // User picks a tag (case-variant) BEFORE async Emby resolves -> selection stays intact after Emby loads
  srcSel.value = 'favorittag';
  resolveEmby(ok({ ok: true, emby_available: true, tags: ['Emilia_ab_11', 'Weihnachten', 'xss<img src=x>'] }));
  await tick();
  assert.equal(srcSel.value, 'FavoritTag');
  assert.deepEqual(srcSel.children.map((o) => o.value), ['', 'Mattheo', 'Emilia_ab_11', 'FavoritTag', 'Weihnachten', 'xss<img src=x>']);
  assert.equal(srcSel.querySelectorAll('img').length, 0);

  // User can still manually switch presence back to 'present' or 'all'
  clickPresence(doc, 'present');
  assert.equal(activePresence(doc), 'present');
  clickPresence(doc, 'all');
  assert.equal(activePresence(doc), 'all');

  // Opening directly with initialScope: 'source_tag' also flips present -> missing
  clickPresence(doc, 'present');
  await ctrl.open({ triggerEl: $('btn-open-tags-batch'), initialScope: 'source_tag' });
  assert.equal(activePresence(doc), 'missing');

  // Empty settings before Emby loads shows loading placeholder
  invalidateEmbyTagsCache();
  const doc2 = minDom(batchHtml), $2 = (id) => doc2.getElementById(id);
  let resolveEmby2;
  const ctrl2 = initTagsBatchUI({
    doc: doc2,
    getSettings: () => ({ media_server: 'emby', emby_enabled: true, sync_categories: [], tag_profiles: [], quick_tags: [] }),
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return new Promise((r) => { resolveEmby2 = r; });
      return ok(mkRes([]));
    },
  });
  await ctrl2.open({ triggerEl: $2('btn-open-tags-batch') });
  assert.equal($2('tags-batch-source-tag-select').children[0].textContent, 'Emby-Tags werden geladen…');
  resolveEmby2(ok({ ok: true, emby_available: true, tags: ['Emilia_ab_11'] }));
  await tick();
  assert.equal($2('tags-batch-source-tag-select').children[0].textContent, 'Quell-Tag wählen…');
  assert.equal($2('tags-batch-source-tag-select').value, '');
});

test('AK-F2: End-to-end Emilia_ab_11 -> Mattheo flow, validation, XSS-safe wizard summary, empty texts & select-visible apply', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  const previewBodies = [], applyBodies = [];
  let previewResp = mkRes([
    mkItem('Fit6', 'movie', 'm6', 6),
    mkItem('Curated12', 'movie', 'm12', 12, { above_profile_fsk: true }),
    mkItem('CuratedSerie12', 'tvshow', 's12', 12, { above_profile_fsk: true }),
  ]);

  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u, o = {}) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['Emilia_ab_11', '<b>XSS</b>'] });
      if (u.endsWith('/preview')) {
        previewBodies.push(JSON.parse(o.body));
        return ok(previewResp);
      }
      if (u.endsWith('/apply')) {
        applyBodies.push(JSON.parse(o.body));
        return ok({ ok: true, emby_available: true, summary: { applied: 3, error: 0 }, items: [], failed_items: [] });
      }
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await tick();
  ctrl.setSelectedTags(['Mattheo']);
  $('tags-batch-scope-select').value = 'source_tag';
  $('tags-batch-scope-select').dispatchEvent('change');

  // (a) Missing source tag -> inline validation error, no POST
  await ctrl.runPreview();
  assert.equal($('tags-batch-error-inline').textContent, 'Bitte Quell-Tag wählen.');
  assert.equal(previewBodies.length, 0);

  // (b) Select Emilia_ab_11 -> POST sends exact source_tag payload with presence_filter: 'missing'
  $('tags-batch-source-tag-select').value = 'Emilia_ab_11';
  $('tags-batch-source-tag-select').dispatchEvent('change');
  await ctrl.runPreview();
  assert.deepEqual(previewBodies[0], {
    scope: 'source_tag',
    tags: ['Mattheo'],
    source_tag: 'Emilia_ab_11',
    presence_filter: 'missing',
  });

  // (c) Collapsed wizard summary displays exact plain text
  assert.equal($('tags-batch-setup-bar').classList.contains('hidden'), false);
  assert.equal($('tags-batch-setup-body').classList.contains('hidden'), true);
  assert.equal($('tags-batch-setup-summary').textContent, 'Mattheo · Quell-Tag: Emilia_ab_11 · Fehlt ‚Mattheo‘ noch · 200er-Block');

  // (e) Auto-select only picked Fit6 (#132); "Alle sichtbaren wählen" includes above_profile_fsk -> Apply sends all 3 + source_tag
  assert.deepEqual(checkedIds(doc), ['m6']);
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  assert.deepEqual(checkedIds(doc), ['m6', 'm12', 's12']);
  $('btn-tags-batch-apply').dispatchEvent('click');
  await tick();
  assert.equal(applyBodies.length, 1);
  assert.equal(applyBodies[0].scope, 'source_tag');
  assert.equal(applyBodies[0].source_tag, 'Emilia_ab_11');
  assert.deepEqual(applyBodies[0].tags, ['Mattheo']);
  assert.deepEqual(applyBodies[0].emby_ids.slice().sort(), ['m12', 'm6', 's12']);

  // (c2) XSS-safe wizard summary for tag containing HTML
  previewResp = mkRes([mkItem('XssItem', 'movie', 'mx', 6)], { source_tag: '<b>XSS</b>' });
  $('tags-batch-source-tag-select').value = '<b>XSS</b>';
  await ctrl.runPreview();
  assert.equal($('tags-batch-setup-summary').textContent, 'Mattheo · Quell-Tag: <b>XSS</b> · Fehlt ‚Mattheo‘ noch · 200er-Block');
  assert.equal($('tags-batch-setup-summary').querySelectorAll('b').length, 0);

  // (d1) 0 hits without hidden* -> specific source_tag empty text
  previewResp = mkRes([], { source_tag: 'Emilia_ab_11' });
  $('tags-batch-source-tag-select').value = 'Emilia_ab_11';
  await ctrl.runPreview();
  assert.equal($('tags-batch-list').textContent, 'Keine Filme oder Serien mit dem Quell-Tag ‚Emilia_ab_11‘ in der Bibliothek gefunden.');

  // (d2) 0 hits WITH hidden_already_present > 0 -> hiddenAlready message wins with clear source_tag button reference
  previewResp = mkRes([], { source_tag: 'Emilia_ab_11', hidden_already_present: 4 });
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /Alle 4 Titel aus dem Quell-Tag besitzen das Ziel-Tag bereits\. Zum Prüfen oder Entfernen unter ‚Welche Titel anzeigen\?‘ auf „Hat ‚Mattheo‘ schon“ oder „Alle“ umschalten/);

  // (d3) 0 hits with Emby offline (emby_available: false) -> generic text, no misleading "0 hits with source_tag"
  previewResp = mkRes([], { source_tag: 'Emilia_ab_11' }, { emby_available: false, emby_error: 'Emby offline' });
  await ctrl.runPreview();
  assert.equal($('tags-batch-list').textContent, 'Keine Filme oder Serien gefunden.');
});

test('AK-F3: setBusy disables source-tag select, zero ?v=171 leftovers, synchronous ?v=, 7-file budget <= 7105 & ROADMAP #133 erledigt', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  let resolvePrev;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['Emilia_ab_11'] });
      if (u.endsWith('/preview')) return new Promise((r) => { resolvePrev = r; });
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await tick();
  ctrl.setSelectedTags(['Mattheo']);
  $('tags-batch-scope-select').value = 'source_tag';
  $('tags-batch-scope-select').dispatchEvent('change');
  $('tags-batch-source-tag-select').value = 'Emilia_ab_11';

  const prevPromise = ctrl.runPreview();
  assert.equal($('tags-batch-source-tag-select').disabled, true);
  resolvePrev(ok(mkRes([mkItem('Fit6', 'movie', 'm6', 6)])));
  await prevPromise;
  assert.equal($('tags-batch-source-tag-select').disabled, false);

  // Zero ?v=171 leftovers in gui/static/
  const walkStatic = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walkStatic(p) : [p];
  });
  for (const f of walkStatic(path.join(ROOT, 'gui/static'))) {
    if (/\.(html|js|css)$/i.test(f)) {
      assert.equal(fs.readFileSync(f, 'utf8').includes('?v=171'), false, `Unexpected ?v=171 in ${f}`);
    }
  }

  // Synchronous ?v= across all 9 production files + nfo_editor.js invariants + 7-file budget <= 7105
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 172, `Expected ?v>=172, got ${v}`);
  const app = rd('gui/static/app.js'), film = rd('gui/static/js/film_wizard.js'), sw = rd('gui/static/js/series_wizard.js');
  const nfo = rd('gui/static/js/nfo_editor.js'), nfoUi = rd('gui/static/js/nfo_ui.js');
  const tbUi = rd('gui/static/js/tags_batch_ui.js'), tmUi = rd('gui/static/js/tags_manage_ui.js'), tmodUi = rd('gui/static/js/tags_modal_ui.js');
  const appImps = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const filmImps = [...film.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const swImps = [...sw.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.deepEqual([appImps.length, appImps.every((ver) => ver === v), filmImps.length, filmImps.every((ver) => ver === v), swImps.every((ver) => ver === v)], [12, true, 3, true, true]);
  assert.match(nfoUi, new RegExp(`tags_batch_ui\\.js\\?v=${v}`));
  assert.match(tbUi, new RegExp(`tags_modal_ui\\.js\\?v=${v}`));
  assert.match(tmUi, new RegExp(`tags_settings_ui\\.js\\?v=${v}`));
  assert.match(tmodUi, new RegExp(`tags_manage_ui\\.js\\?v=${v}`));
  assert.equal(Object.keys(nfoMod).filter((k) => k !== 'default').length, 32);
  assert.ok(nfo.replace(/\n$/, '').split('\n').length <= 1073);

  const prodFiles = ['gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py', 'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py', 'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js'];
  const totalLines = prodFiles.reduce((acc, f) => acc + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(totalLines <= 7105, `7-file line budget exceeded: ${totalLines}`);

  const rm = rd('ROADMAP.md');
  assert.match(rm.slice(rm.indexOf('## 133.')), /- \[x\] \*\*Status:\*\* erledigt/);
});

test('AK-F4: Unambiguous target-tag presence labels in source_tag scope (0/1/2+ tags, clipping, XSS-safe, scope reset & empty hints)', async () => {
  invalidateEmbyTagsCache();
  const doc = minDom(batchHtml), $ = (id) => doc.getElementById(id);
  let previewResp = mkRes([], { source_tag: 'Emilia_ab_11', hidden_missing: 98 }, { target_tags: ['Mattheo_ab_11'] });
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => baseCfg,
    fetch: async (u) => {
      if (u === '/api/collections') return ok({ collections: [] });
      if (u === '/api/emby/tags') return ok({ ok: true, emby_available: true, tags: ['Emilia_ab_11'] });
      if (u.endsWith('/preview')) return ok(previewResp);
      return ok({});
    },
  });

  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  await tick();
  const btnPres = $('btn-tags-batch-presence-present');
  const btnMiss = $('btn-tags-batch-presence-missing');

  // Default all_categories stays unchanged
  assert.deepEqual([btnPres.textContent, btnMiss.textContent], ['Nur mit diesem Tag', 'Nur ohne dieses Tag']);

  // Switching to source_tag with 0 target tags -> clear generic target-tag wording
  $('tags-batch-scope-select').value = 'source_tag';
  $('tags-batch-scope-select').dispatchEvent('change');
  assert.deepEqual([btnPres.textContent, btnMiss.textContent], ['Hat Ziel-Tag schon', 'Fehlt Ziel-Tag noch']);

  // 1 target tag -> explicitly names the target tag
  ctrl.setSelectedTags(['Mattheo_ab_11']);
  assert.deepEqual([btnPres.textContent, btnMiss.textContent], ['Hat ‚Mattheo_ab_11‘ schon', 'Fehlt ‚Mattheo_ab_11‘ noch']);

  // hidden_missing empty text in source_tag points to the exact unambiguous button label
  $('tags-batch-source-tag-select').value = 'Emilia_ab_11';
  clickPresence(doc, 'present');
  await ctrl.runPreview();
  assert.match($('tags-batch-list').textContent, /Kein Titel aus dem Quell-Tag trägt das Ziel-Tag bereits\. Zum Übernehmen unter ‚Welche Titel anzeigen\?‘ auf „Fehlt ‚Mattheo_ab_11‘ noch“ oder „Alle“ umschalten/);

  // Long tag (> 20 chars) clips cleanly to 19 chars + ellipsis; HTML stays plain text
  ctrl.setSelectedTags(['<b>Sehr_Langer_Ziel_Tag_Name_123</b>']);
  assert.equal(btnPres.textContent, 'Hat ‚<b>Sehr_Langer_Ziel…‘ schon');
  assert.equal(btnMiss.textContent, 'Fehlt ‚<b>Sehr_Langer_Ziel…‘ noch');
  assert.equal(btnPres.querySelectorAll('b').length, 0);

  // 2+ target tags -> plural wording
  ctrl.setSelectedTags(['Mattheo', 'Emilia']);
  assert.deepEqual([btnPres.textContent, btnMiss.textContent], ['Hat alle Ziel-Tags schon', 'Fehlen Ziel-Tags noch']);

  // Switching back to all_categories restores standard wording
  $('tags-batch-scope-select').value = 'all_categories';
  $('tags-batch-scope-select').dispatchEvent('change');
  assert.deepEqual([btnPres.textContent, btnMiss.textContent], ['Mit gewählten Tags', 'Noch nicht alle gewählten Tags']);
  ctrl.setSelectedTags(['Mattheo']);
  assert.deepEqual([btnPres.textContent, btnMiss.textContent], ['Nur mit diesem Tag', 'Nur ohne dieses Tag']);
});
