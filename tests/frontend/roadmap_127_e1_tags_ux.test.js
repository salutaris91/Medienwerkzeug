import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as nfoMod from '../../gui/static/js/nfo_editor.js';
import * as nfoUiMod from '../../gui/static/js/nfo_ui.js';
import { setupMaskedInput, setMaskedInputValue, validateAllMaskedFields } from '../../gui/static/js/masked_input.js';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const { mergeImportedEmbyTagProfiles, initTagSettingsUI, renderTagSettingsUI, updateTagEmbyImportVisibility, normalizeTagProfilesForSave, normalizeQuickTagsForSave } = await importStaticModule('js/tags_settings_ui.js');
const { openTagsManageDialog, isTagsManageModalOpen } = await importStaticModule('js/tags_manage_ui.js');
const { openTagsModal, isTagsModalOpen, filterTagSuggestions, fetchEmbyTagsCached, invalidateEmbyTagsCache } = await importStaticModule('js/tags_modal_ui.js');
const { initTagsBatchUI, isTagsBatchModalOpen } = await importStaticModule('js/tags_batch_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8'), flush = () => new Promise((r) => setTimeout(r, 10)), VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']), jr = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, statusText: 'OK', json: async () => d });

function mockDom(html = '') {
  const byId = new Map(), dLs = {}, reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); }, unreg = (n) => { if (n?.id && byId.get(n.id) === n) byId.delete(n.id); (n?.children || []).forEach(unreg); };
  const hit = (e, s) => !e || !(s = s.trim()) ? false : s.includes(',') ? s.split(',').some((p) => hit(e, p)) : s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? Boolean(e.classList?.contains(s.slice(1))) : e.tagName?.toLowerCase() === s.toLowerCase();
  const find = (r, [h, ...t]) => { const o = []; const w = (n) => { for (const c of n?.children || []) { if (hit(c, h)) o.push(...(t.length ? find(c, t) : [c])); w(c); } }; w(r); return o; };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, selected: false, style: {}, dataset: {}, children: [], parentNode: null, ownerDocument: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id') el.id = sv; else if (k === 'class') el.className = sv; else if (k === 'type' || k === 'value') el[k] = sv; else if (k === 'disabled' || k === 'checked' || k === 'selected') el[k] = true; else if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = sv; },
      getAttribute: (k) => at.get(k) ?? null, removeAttribute(k) { at.delete(k); if (k === 'disabled') el.disabled = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && !el.value) el.value = c.value; reg(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); c.parentNode = null; unreg(c); } return c; },
      remove() { el.parentNode?.removeChild?.(el); }, contains: (t) => t === el || el.children.some((c) => c.contains(t)),
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); }, removeEventListener(ev, f) { ls[ev] = (ls[ev] || []).filter((x) => x !== f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev, bubbles: true } : ev; e.target ||= el; e.preventDefault ||= () => {}; e.stopPropagation ||= () => { e._s = true; }; e.stopImmediatePropagation ||= () => { e._i = e._s = true; }; for (const f of (ls[e.type] || []).slice()) { f.call(el, e); if (e._i) break; } if (!e._s && e.bubbles !== false && el.parentNode) el.parentNode.dispatchEvent(e); },
      click() { if (!el.disabled) { el.onclick?.({ type: 'click', target: el, preventDefault() {} }); el.dispatchEvent('click'); } },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; el.dispatchEvent({ type: 'focus', bubbles: false }); }, scrollIntoView() {},
      closest(s) { for (let c = el; c; c = c.parentNode) if (hit(c, s)) return c; return null; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null, querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.forEach(unreg); el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.forEach(unreg); root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')); continue; }
      const t = m[2].toLowerCase(); if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc; for (const a of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (a[1]) el.setAttribute(a[1], a[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body'), doc = {
    body, cookie: '', activeElement: null, createElement: (t) => Object.assign(mk(t), { ownerDocument: doc }),
    getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener: (ev, f, cap = false) => { (dLs[ev] = dLs[ev] || []).push({ f, cap: Boolean(cap) }); },
    removeEventListener: (ev, f, cap = false) => { dLs[ev] = (dLs[ev] || []).filter((x) => !(x.f === f && x.cap === Boolean(cap))); },
    fire: (ev) => (dLs[ev] || []).slice().forEach((h) => h.f({ type: ev })),
    fireKey(key) { const e = { type: 'keydown', key, preventDefault() {}, stopPropagation() { this._s = true; }, stopImmediatePropagation() { this._i = this._s = true; } }; for (const h of (dLs.keydown || []).slice().sort((a, b) => Number(b.cap) - Number(a.cap))) { h.f(e); if (e._i || e._s) break; } },
  };
  body.ownerDocument = doc; if (html) parse(body, html); return doc;
}

test('E1-AK1 & E1-AK3: Batch note, addFree length-error, filterTagSuggestions, 60s TTL cache, XSS-safe autocomplete & Escape priority', async () => {
  const html = rd('gui/static/index.html');
  const doc = mockDom(html.slice(html.indexOf('<div id="library-tab-tools"'), html.indexOf('<div id="view-settings"')) + html.slice(html.indexOf('<div id="modal-tags-batch-preview"'), html.indexOf('<!-- Modal: Health-Hinweise')));
  const $ = (id) => doc.getElementById(id), note = $('tags-batch-asymmetry-note').textContent;
  assert.ok(/Emby/i.test(note) && /movie\.nfo.*tvshow\.nfo/s.test(note) && !/additiv/i.test(note));
  assert.equal(filterTagSuggestions('', { embyTags: Array.from({ length: 45 }, (_, i) => `t-${i}`) }).length, 30);
  assert.deepEqual(filterTagSuggestions('leo', { embyTags: ['kind-leon', 'leon-x'], quickTags: ['KIND-LEON'], profileTags: [{ tag: 'leon-p' }], selectedTags: ['kind-leon'] }), ['leon-p', 'leon-x']);

  invalidateEmbyTagsCache();
  let tNow = 1000, calls = 0;
  const tf = async () => { calls += 1; return jr({ ok: true, emby_available: true, tags: ['emilia-ab-14', 'x"[<b>y</b>]'] }); };
  assert.deepEqual(await fetchEmbyTagsCached(tf, { now: () => tNow }), ['emilia-ab-14', 'x"[<b>y</b>]']);
  await fetchEmbyTagsCached(tf, { now: () => tNow + 59000 }); assert.equal(calls, 1);
  tNow += 61000; await fetchEmbyTagsCached(tf, { now: () => tNow }); assert.equal(calls, 2);
  invalidateEmbyTagsCache(); await fetchEmbyTagsCached(tf, { now: () => tNow }); assert.equal(calls, 3);

  invalidateEmbyTagsCache(); let prevCalls = 0;
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => ({ media_server: 'emby', emby_enabled: true, tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: ['gast-ok'], sync_categories: [] }),
    fetch: async (u) => u === '/api/collections' ? jr({ collections: [{ id: 'c1', name: 'Fam', items: [{}] }] }) : u === '/api/emby/tags' ? jr({ ok: true, emby_available: true, tags: ['emilia-ab-14', 'bad"[<b>xss</b>]'] }) : (u.endsWith('/preview') && prevCalls++, jr({ ok: true, emby_available: true, summary: {}, items: [] })),
  });
  await ctrl.open({ triggerEl: $('btn-open-tags-batch') });
  $('tags-batch-free-input').value = 'a'.repeat(61); await ctrl.runPreview();
  assert.deepEqual([prevCalls, $('tags-batch-error-inline').classList.contains('hidden')], [0, false]);
  assert.match($('tags-batch-error-inline').textContent, /höchstens 60 Zeichen/);

  const bfIn = $('tags-batch-free-input'), bfLb = $('tags-batch-free-listbox');
  bfIn.value = ''; bfIn.focus(); await flush();
  assert.deepEqual([bfIn.getAttribute('aria-expanded'), bfIn.getAttribute('aria-controls'), bfLb.getAttribute('role'), bfLb.querySelectorAll('b').length], ['true', 'tags-batch-free-listbox', 'listbox', 0]);
  doc.fireKey('Escape'); assert.deepEqual([bfLb.classList.contains('hidden'), bfIn.getAttribute('aria-expanded'), isTagsBatchModalOpen(doc)], [true, 'false', true]);
  bfIn.value = 'bad"['; bfIn.dispatchEvent('input'); bfIn.dispatchEvent({ type: 'keydown', key: 'ArrowDown' }); bfIn.dispatchEvent({ type: 'keydown', key: 'Enter' });
  assert.deepEqual([ctrl.getSelectedTags().includes('bad"[<b>xss</b>]'), $('tags-batch-custom-chips').querySelectorAll('b').length], [true, 0]);
  await ctrl.openManage($('btn-tags-batch-manage'));
  assert.deepEqual([isTagsManageModalOpen(doc), isTagsBatchModalOpen(doc)], [true, true]);
  doc.fireKey('Escape'); assert.deepEqual([isTagsManageModalOpen(doc), isTagsBatchModalOpen(doc)], [false, true]);
  doc.fireKey('Escape'); assert.equal(isTagsBatchModalOpen(doc), false);

  // Card 1-click button opens #modal-tags-manage + GET /api/settings fallback when POST omits tag_profiles
  $('btn-tags-batch-card-manage').click(); await flush();
  assert.equal(isTagsManageModalOpen(doc), true);
  doc.fireKey('Escape'); assert.equal(isTagsManageModalOpen(doc), false);
});

test('E1-AK3 & E1-AK4: #mw-tags-modal autocomplete, serialized remember-quick, #modal-tags-manage & server ID adoption', async () => {
  invalidateEmbyTagsCache();
  const doc = mockDom('<button id="trig" type="button">Open</button>'), $ = (id) => doc.getElementById(id), posts = [], synced = [];
  let failQuick = false, releaseFirst, applied = null;
  const firstHold = new Promise((r) => { releaseFirst = r; });
  const fetchMock = async (u, o = {}) => {
    const m = (o.method || 'GET').toUpperCase(), body = o.body ? JSON.parse(o.body) : null;
    if (u === '/api/emby/tags') return jr({ ok: true, emby_available: true, tags: ['emilia-ab-14'] });
    if (u === '/api/emby/user-tag-profiles') return jr({ status: 'success', profiles: [{ emby_user_id: 'u1', name: 'Emilia', max_fsk: 12, whitelist_mode: true, tags: ['kind-emilia'] }, { emby_user_id: 'u2', name: 'Skip', whitelist_mode: false, tags: ['never'], blacklist_warning: 'Kein Whitelist-Modus.' }] });
    if (u === '/api/settings' && m === 'POST') {
      posts.push(body); if (posts.length === 1 && body.quick_tags) await firstHold;
      return failQuick ? jr({ error: 'Limit erreicht.' }, 400) : jr({ status: 'success', tag_profiles: body.tag_profiles?.map((p, i) => ({ ...p, id: p.id || `srv-${i}` })), quick_tags: body.quick_tags });
    }
    return jr({});
  };
  const modal = openTagsModal({ doc, triggerEl: $('trig'), fsk: '12', embyActive: true, fetch: fetchMock, tagProfiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quickTags: ['weihnachten'], onTagSettingsUpdated: (u) => synced.push(u), onApply: (t) => { applied = t; } });
  await flush();
  const freeIn = $('mw-tags-modal-free-input'), lb = $('mw-tags-modal-free-listbox'), remCb = $('mw-tags-modal-remember-quick');
  freeIn.value = 'emil'; freeIn.focus(); assert.equal(lb.classList.contains('hidden'), false);
  doc.fireKey('Escape'); assert.deepEqual([lb.classList.contains('hidden'), isTagsModalOpen(doc)], [true, true]);

  remCb.checked = true; freeIn.value = 'neu-1'; $('mw-tags-modal-free-add').click(); freeIn.value = 'neu-2'; $('mw-tags-modal-free-add').click();
  releaseFirst(); await flush(); await flush();
  assert.deepEqual([posts.map((p) => p.quick_tags), remCb.checked], [[['weihnachten', 'neu-1'], ['weihnachten', 'neu-1', 'neu-2']], false]);

  $('mw-tags-modal-manage-btn').click(); $('btn-tags-manage-emby-import').click(); await flush();
  assert.match($('mw-tags-manage-status').textContent, /Kein Whitelist-Modus/);
  $('btn-tags-manage-save').click(); await flush();
  assert.deepEqual([isTagsManageModalOpen(doc), synced.at(-1).tag_profiles.find((p) => p.tag === 'kind-emilia').id], [false, 'srv-1']);

  failQuick = true; remCb.checked = true; freeIn.value = 'emilia-ab-14'; $('mw-tags-modal-apply').click(); await flush();
  assert.deepEqual([isTagsModalOpen(doc), applied, modal.getDraftTags().includes('emilia-ab-14')], [true, null, true]);
  assert.match($('mw-tags-modal-free-error').textContent, /Limit erreicht/);
  remCb.checked = false; remCb.dispatchEvent('change'); $('mw-tags-modal-apply').click();
  assert.deepEqual([isTagsModalOpen(doc), applied.includes('emilia-ab-14')], [false, true]);

  // Fallback GET /api/settings when POST /api/settings omits tag_profiles/quick_tags
  let fbSaved = null;
  const fbDlg = openTagsManageDialog({
    doc, triggerEl: $('trig'), tagProfiles: [{ id: '', name: 'A', tag: 'tag-a', max_fsk: 6 }], quickTags: ['q1'], embyActive: false,
    fetch: async (u, o = {}) => (o.method || 'GET').toUpperCase() === 'POST' ? jr({ status: 'success' }) : jr({ tag_profiles: [{ id: 'a-slug', name: 'A', tag: 'tag-a', max_fsk: 6 }], quick_tags: ['q1'] }),
    onSaved: (res) => { fbSaved = res; },
  });
  assert.equal($('btn-tags-manage-emby-import').classList.contains('hidden'), true);
  await fbDlg.save();
  assert.deepEqual([isTagsManageModalOpen(doc), fbSaved.tag_profiles[0].id, doc.activeElement === $('trig')], [false, 'a-slug', true]);
});

test('E1-AK4: app.js syncPersistedTagSettings snapshot+currentSettings sync, DAG, CSS & invariants', async () => {
  const html = rd('gui/static/index.html'), vs = html.slice(html.indexOf('<div id="view-settings"'), html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->'));
  const doc = mockDom(`<button id="nav-settings-dashboard" type="button">S</button>${vs}`), reqs = [], noop = () => {};
  const base = { inbox_dir: '/media/in', outbox_dir: '/media/out', app_theme: 'deep-space', media_server: 'emby', emby_enabled: true, emby_url: 'http://192.168.178.10:8096', import_sources: [], sync_categories: [], local_download_folders: [], storage_targets: [{ id: 'nas', type: 'nas', name: 'NAS', root_path: '/media', enabled: true }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: ['weihnachten'] };
  const sb = {
    addEventListener: noop, removeEventListener: noop, document: doc, console: { log: noop, warn: noop, error: noop }, alert: noop, confirm: () => true, setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    AbortController, Headers, Event: class { constructor(t, o = {}) { this.type = t; this.bubbles = o.bubbles !== false; } }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    setupMaskedInput, setMaskedInputValue, validateAllMaskedFields, initTagSettingsUI, renderTagSettingsUI, updateTagEmbyImportVisibility, normalizeTagProfilesForSave, normalizeQuickTagsForSave,
    fetch: async (u, o = {}) => { const url = String(u), m = (o.method || 'GET').toUpperCase(), b = o.body ? JSON.parse(o.body) : null; reqs.push({ url, m, b }); if (url.includes('capabilities')) return new Promise(() => {}); if (url === '/api/auth/status') return jr({ auth_required: false, authenticated: true }); if (url === '/api/settings' && m === 'GET') return jr(structuredClone(base)); if (url === '/api/settings' && m === 'POST') return (Object.assign(base, b), jr({ status: 'success' })); return jr({}); },
  };
  const raw = rd('gui/static/app.js');
  for (const m of raw.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  sb.window = sb.globalThis = sb;
  const prev = globalThis.document; globalThis.document = doc;
  try {
    vm.runInNewContext(raw.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') + '\nthis.__ex={loadSettings,getWizardTagConfig,getCur:()=>currentSettings,getSnap:()=>savedSettingsSnapshot};', sb);
    doc.fire('DOMContentLoaded'); await sb.__ex.loadSettings(); await flush();
    const cfg = sb.__ex.getWizardTagConfig();
    assert.deepEqual([cfg.emby_active, typeof cfg.onTagSettingsUpdated], [true, 'function']);
    cfg.onTagSettingsUpdated({ tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }, { id: 'emilia', name: 'Emilia', tag: 'kind-emilia', max_fsk: 12 }], quick_tags: ['weihnachten', 'emilia-ab-14'] });
    assert.deepEqual([doc.getElementById('settings-save-bar').classList.contains('is-dirty'), sb.__ex.getCur().tag_profiles.length, sb.__ex.getSnap().tag_profiles.length], [false, 2, 2]);
    doc.getElementById('settings-app-theme').value = 'nordic-slate'; doc.getElementById('settings-app-theme').dispatchEvent({ type: 'change', bubbles: true }); await flush();
    const tp = reqs.filter((r) => r.url === '/api/settings' && r.m === 'POST').at(-1);
    assert.deepEqual([tp.b.tag_profiles.length, [...tp.b.quick_tags]], [2, ['weihnachten', 'emilia-ab-14']]);
    doc.getElementById('btn-discard-settings').click();
    assert.deepEqual([sb.__ex.getCur().tag_profiles.length, [...sb.__ex.getCur().quick_tags]], [2, ['weihnachten', 'emilia-ab-14']]);
  } finally { globalThis.document = prev; }

  const v = getStaticAssetVersion();
  const ts = rd('gui/static/js/tags_settings_ui.js'), tm = rd('gui/static/js/tags_manage_ui.js'), tmod = rd('gui/static/js/tags_modal_ui.js'), tb = rd('gui/static/js/tags_batch_ui.js'), css = rd('gui/static/style.css'), api = rd('API.md');
  assert.ok(!/^\s*import\s+/m.test(ts) && new RegExp(`tags_settings_ui\\.js\\?v=${v}`).test(tm) && !/tags_modal_ui|tags_batch_ui/.test(tm) && new RegExp(`tags_manage_ui\\.js\\?v=${v}`).test(tmod) && !/tags_batch_ui/.test(tmod) && new RegExp(`tags_modal_ui\\.js\\?v=${v}`).test(tb));
  assert.deepEqual([nfoUiMod.openTagsManageDialog === openTagsManageDialog, nfoUiMod.isTagsManageModalOpen === isTagsManageModalOpen, Object.keys(nfoMod).filter((k) => k !== 'default').length, [...raw.matchAll(new RegExp(`from\\s+['"]\\.\\/js\\/[^'"]+\\?v=${v}['"]`, 'g'))].length], [true, true, 32, 12]);
  assert.ok(html.includes('id="btn-tags-batch-card-manage"') && html.includes('id="btn-tags-batch-manage"') && /GET \/api\/emby\/tags/.test(api) && /POST \/api\/settings[\s\S]*tag_profiles/.test(api));
  assert.equal(mergeImportedEmbyTagProfiles([], [{ emby_user_id: 'u1', name: 'BL', whitelist_mode: false, tags: ['secret'] }]).addedCount, 0);
  const sec = css.slice(css.indexOf('ROADMAP #127 E1:')), zB = Number((css.match(/\.mw-tb-ov\{z-index:(\d+)/) || [])[1] || 0), zM = Number((css.match(/\.mw-tags-modal-overlay\s*\{[^}]*z-index:\s*(\d+)/) || [])[1] || 0), zG = Number((sec.match(/\.mw-tags-manage-overlay\{z-index:(\d+)/) || sec.match(/\.mw-tags-manage-overlay\{[^}]*z-index:(\d+)/) || [])[1] || 0);
  assert.ok(zG > zM && zM > zB && !/\bin\s+oklch\b|color-mix\s*\(|color:\s*var\(--accent\)/i.test(sec) && /@media\s*\(max-width:\s*640px\)/.test(sec) && /@media\s*\(forced-colors:\s*active\)/.test(sec) && /:focus-visible/.test(sec));
});
