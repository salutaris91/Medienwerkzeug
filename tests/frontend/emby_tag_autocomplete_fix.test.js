import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importStaticModule } from './_cache_version.js';

const settingsUi = await importStaticModule('js/tags_settings_ui.js');
const modalUi = await importStaticModule('js/tags_modal_ui.js');
const { openTagsManageDialog, isTagsManageModalOpen } = await importStaticModule('js/tags_manage_ui.js');
const { initTagsBatchUI } = await importStaticModule('js/tags_batch_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 10));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const jr = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, statusText: 'OK', json: async () => d });

function mockDom(html = '') {
  const byId = new Map(), dLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const unreg = (n) => { if (n?.id && byId.get(n.id) === n) byId.delete(n.id); (n?.children || []).forEach(unreg); };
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
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); c.parentNode = null; unreg(c); } return c; },
      remove() { el.parentNode?.removeChild?.(el); }, contains: (t) => t === el || el.children.some((c) => c.contains(t)),
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); }, removeEventListener(ev, f) { ls[ev] = (ls[ev] || []).filter((x) => x !== f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev, bubbles: true } : ev; e.target ||= el; e.preventDefault ||= () => {}; e.stopPropagation ||= () => { e._s = true; }; e.stopImmediatePropagation ||= () => { e._i = e._s = true; }; for (const f of (ls[e.type] || []).slice()) { f.call(el, e); if (e._i) break; } if (!e._s && e.bubbles !== false && el.parentNode) el.parentNode.dispatchEvent(e); },
      click() { if (!el.disabled) { el.onclick?.({ type: 'click', target: el, preventDefault() {} }); el.dispatchEvent('click'); } },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; el.dispatchEvent({ type: 'focus', bubbles: false }); }, scrollIntoView() {},
      closest(s) { for (let c = el; c; c = c.parentNode) if (hit(c, s)) return c; return null; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null, querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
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
    fireKey(key) { const e = { type: 'keydown', key, preventDefault() {}, stopPropagation() { this._s = true; }, stopImmediatePropagation() { this._i = this._s = true; } }; for (const h of (dLs.keydown || []).slice().sort((a, b) => Number(b.cap) - Number(a.cap))) { h.f(e); if (e._i || e._s) break; } },
  };
  body.ownerDocument = doc; if (html) parse(body, html); return doc;
}

test('1. attachTagAutocomplete async re-open after empty initial render, blur guard & Escape guard', async () => {
  const doc = mockDom('<input id="in" type="text"><div id="lb" class="hidden"></div>');
  const inEl = doc.getElementById('in'), lbEl = doc.getElementById('lb');
  let embyTags = [], resolveLoad;
  const ac = settingsUi.attachTagAutocomplete({
    doc,
    inputEl: inEl,
    listboxEl: lbEl,
    listboxId: 'lb',
    getSources: () => ({ embyTags }),
    onFocusLoad: () => new Promise((r) => { resolveLoad = r; }),
  });

  // Case A: initially empty -> closes (openSt=false), then Emby arrives while still focused -> opens automatically
  inEl.focus();
  assert.deepEqual([ac.isOpen(), lbEl.classList.contains('hidden'), inEl.getAttribute('aria-expanded')], [false, true, 'false']);
  embyTags = ['Emilia_ab_11', 'Mattheo_ab_11'];
  resolveLoad(true);
  await flush();
  assert.deepEqual([ac.isOpen(), lbEl.classList.contains('hidden'), inEl.getAttribute('aria-expanded'), lbEl.children.map((c) => c.textContent)], [true, false, 'true', ['Emilia_ab_11', 'Mattheo_ab_11']]);

  // Case B: blurred before async load resolves -> stays closed
  ac.close();
  embyTags = [];
  let resolveBlur;
  const ac2 = settingsUi.attachTagAutocomplete({
    doc,
    inputEl: doc.createElement('input'),
    listboxEl: doc.createElement('div'),
    getSources: () => ({ embyTags }),
    onFocusLoad: () => new Promise((r) => { resolveBlur = r; }),
  });
  const in2 = doc.createElement('input'), lb2 = doc.createElement('div');
  ac2.destroy();
  const acBlur = settingsUi.attachTagAutocomplete({ doc, inputEl: in2, listboxEl: lb2, getSources: () => ({ embyTags }), onFocusLoad: () => new Promise((r) => { resolveBlur = r; }) });
  in2.focus();
  in2.dispatchEvent('blur');
  embyTags = ['Emilia_ab_11'];
  resolveBlur(true);
  await flush();
  assert.deepEqual([acBlur.isOpen(), lb2.classList.contains('hidden')], [false, true]);
  acBlur.destroy();

  // Case C: Escape pressed while async load is pending -> stays closed
  let resolveEsc;
  const in3 = doc.createElement('input'), lb3 = doc.createElement('div');
  let localTags = ['vorhanden'];
  const acEsc = settingsUi.attachTagAutocomplete({ doc, inputEl: in3, listboxEl: lb3, getSources: () => ({ quickTags: localTags }), onFocusLoad: () => new Promise((r) => { resolveEsc = r; }) });
  in3.focus();
  assert.equal(acEsc.isOpen(), true);
  doc.fireKey('Escape');
  assert.equal(acEsc.isOpen(), false);
  localTags = ['vorhanden', 'Emilia_ab_11'];
  resolveEsc(true);
  await flush();
  assert.equal(acEsc.isOpen(), false);
  acEsc.destroy();
  ac.destroy();
});

test('2. Separator-tolerant matching in filterTagSuggestions & re-export parity', () => {
  for (const fn of ['filterTagSuggestions', 'invalidateEmbyTagsCache', 'fetchEmbyTagsCached', 'attachTagAutocomplete']) {
    assert.strictEqual(modalUi[fn], settingsUi[fn], `tags_modal_ui.js must re-export ${fn} from tags_settings_ui.js`);
  }
  const pool = ['mein-emilia-ab-tag', 'Emilia_ab_11', 'Mattheo_ab_11', 'emilia-ab-14'];
  assert.deepEqual(settingsUi.filterTagSuggestions('Emilia ab', { embyTags: pool }), ['Emilia_ab_11', 'emilia-ab-14', 'mein-emilia-ab-tag']);
  assert.deepEqual(settingsUi.filterTagSuggestions('emilia 11', { embyTags: pool }), ['Emilia_ab_11']);
  assert.deepEqual(settingsUi.filterTagSuggestions('Emilia_ab', { embyTags: pool }), ['Emilia_ab_11', 'emilia-ab-14', 'mein-emilia-ab-tag']);
  assert.deepEqual(settingsUi.filterTagSuggestions('---', { embyTags: pool }), []);
});

test('3. CSS .mw-tag-ac-list--up, 5-theme/forced-colors discipline & upward placement in modals', () => {
  const css = rd('gui/static/style.css');
  const sec = css.slice(css.indexOf('ROADMAP #127 E1:'));
  assert.match(sec, /\.mw-tag-ac-list--up\s*\{[^}]*top:\s*auto;\s*bottom:\s*calc\(100%\s*\+\s*4px\)/);
  assert.ok(!/\bin\s+oklch\b|color-mix\s*\(|color:\s*var\(--accent\)/i.test(sec));
  assert.match(sec, /@media\s*\(forced-colors:\s*active\)[\s\S]*\.mw-tag-ac-list/);

  const doc = mockDom();
  const wm = modalUi.openTagsModal({ doc, quickTags: ['q1'] });
  assert.equal(doc.getElementById('mw-tags-modal-free-listbox').classList.contains('mw-tag-ac-list--up'), true);
  wm.close({ restoreFocus: false });

  const gm = openTagsManageDialog({ doc, quickTags: ['q1'] });
  assert.equal(doc.getElementById('tags-manage-quick-listbox').classList.contains('mw-tag-ac-list--up'), true);
  gm.close({ restoreFocus: false });
});

test('4. Autocomplete + Escape priority + Prefetch across #modal-tags-manage, Settings & tags_batch_ui.open()', async () => {
  // 4a. #modal-tags-manage: prefetch on open, Escape closes listbox first, click adds via addQuick()
  settingsUi.invalidateEmbyTagsCache();
  let embyCalls = 0;
  const manageDoc = mockDom('<button id="trig" type="button">Open</button>');
  const manageDlg = openTagsManageDialog({
    doc: manageDoc,
    triggerEl: manageDoc.getElementById('trig'),
    quickTags: ['gast-ok'],
    embyActive: true,
    fetch: async (u) => {
      if (u === '/api/emby/tags') { embyCalls += 1; return jr({ ok: true, emby_available: true, tags: ['Emilia_ab_11', 'Mattheo_ab_11'] }); }
      return jr({});
    },
  });
  await flush();
  assert.equal(embyCalls, 1, 'openTagsManageDialog must prefetch /api/emby/tags on open');
  const mIn = manageDoc.getElementById('tags-manage-quick-input'), mLb = manageDoc.getElementById('tags-manage-quick-listbox');
  mIn.value = 'emilia 11';
  mIn.focus();
  assert.deepEqual([mLb.classList.contains('hidden'), mLb.children.map((c) => c.textContent)], [false, ['Emilia_ab_11']]);
  manageDoc.fireKey('Escape');
  assert.deepEqual([mLb.classList.contains('hidden'), isTagsManageModalOpen(manageDoc)], [true, true]);
  mIn.focus();
  assert.equal(mLb.classList.contains('hidden'), false);
  mLb.children[0].click();
  assert.deepEqual([manageDlg.getDraft().quick_tags, mIn.value, mLb.classList.contains('hidden')], [['gast-ok', 'Emilia_ab_11'], '', true]);
  manageDoc.fireKey('Escape');
  assert.equal(isTagsManageModalOpen(manageDoc), false);

  // 4b. Settings #settings-quick-tag-input: async load on focus, Escape closes list, click adds via addQuickTags()
  settingsUi.invalidateEmbyTagsCache();
  const html = rd('gui/static/index.html');
  const vs = html.slice(html.indexOf('<div id="view-settings"'), html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->'));
  const setDoc = mockDom(vs);
  assert.ok(setDoc.getElementById('settings-quick-tag-listbox') && setDoc.getElementById('settings-quick-tag-input').parentNode.classList.contains('mw-tag-ac-wrap'));
  const settingsState = { tag_profiles: [], quick_tags: ['weihnachten'] };
  let dirtyCount = 0;
  settingsUi.initTagSettingsUI({
    doc: setDoc,
    getSettings: () => settingsState,
    onDirty: () => { dirtyCount += 1; },
    fetchImpl: async (u) => u === '/api/emby/tags' ? jr({ ok: true, emby_available: true, tags: ['Emilia_ab_11', 'Mattheo_ab_11'] }) : jr({}),
  });
  const sIn = setDoc.getElementById('settings-quick-tag-input'), sLb = setDoc.getElementById('settings-quick-tag-listbox');
  sIn.value = 'Emilia ab';
  sIn.focus();
  await flush();
  assert.deepEqual([sLb.classList.contains('hidden'), sLb.children.map((c) => c.textContent)], [false, ['Emilia_ab_11']]);
  setDoc.fireKey('Escape');
  assert.equal(sLb.classList.contains('hidden'), true);
  sIn.focus();
  assert.equal(sLb.classList.contains('hidden'), false);
  sLb.children[0].click();
  assert.deepEqual([settingsState.quick_tags, sIn.value, dirtyCount, sLb.classList.contains('hidden')], [['weihnachten', 'Emilia_ab_11'], '', 1, true]);
  assert.match(setDoc.getElementById('settings-quick-tags-list').textContent, /Emilia_ab_11/);

  // 4c. tags_batch_ui.js open() prefetches /api/emby/tags before input focus
  settingsUi.invalidateEmbyTagsCache();
  let batchEmbyCalls = 0;
  const batchHtml = html.slice(html.indexOf('<div id="library-tab-tools"'), html.indexOf('<div id="view-settings"')) + html.slice(html.indexOf('<div id="modal-tags-batch-preview"'), html.indexOf('<!-- Modal: Health-Hinweise'));
  const batchDoc = mockDom(batchHtml);
  const ctrl = initTagsBatchUI({
    doc: batchDoc,
    getSettings: () => ({ media_server: 'emby', emby_enabled: true, tag_profiles: [], quick_tags: [], sync_categories: [] }),
    fetch: async (u) => {
      if (u === '/api/collections') return jr({ collections: [] });
      if (u === '/api/emby/tags') { batchEmbyCalls += 1; return jr({ ok: true, emby_available: true, tags: ['Emilia_ab_11'] }); }
      return jr({});
    },
  });
  await ctrl.open({ triggerEl: batchDoc.getElementById('btn-open-tags-batch') });
  await flush();
  assert.equal(batchEmbyCalls, 1, 'tags_batch_ui.open() must prefetch /api/emby/tags');
  const bIn = batchDoc.getElementById('tags-batch-free-input'), bLb = batchDoc.getElementById('tags-batch-free-listbox');
  bIn.value = 'emilia 11';
  bIn.focus();
  assert.deepEqual([bLb.classList.contains('hidden'), bLb.children.map((c) => c.textContent)], [false, ['Emilia_ab_11']]);
  ctrl.close({ restoreFocus: false });
});
