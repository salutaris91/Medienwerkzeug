import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as nfoMod from '../../gui/static/js/nfo_editor.js';
import { openCollectionsManageDialog, ensureCollectionsLoaded, resetCollectionsCache } from '../../gui/static/js/nfo_editor.js';
import { setupMaskedInput, setMaskedInputValue, validateAllMaskedFields } from '../../gui/static/js/masked_input.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });

function mockDom(html = '') {
  const byId = new Map(), dLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const hit = (e, s) => !e || !(s = s.trim()) ? false : s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? Boolean(e.classList?.contains(s.slice(1))) : ((m) => (m ? e.getAttribute?.(m[1]) === m[2] : e.tagName?.toLowerCase() === s.toLowerCase()))(s.match(/^\[([^=\]]+)="([^"]*)"\]$/));
  const find = (r, [h, ...t]) => { const o = [], w = (n) => { for (const c of n?.children || []) { if (hit(c, h)) o.push(...(t.length ? find(c, t) : [c])); w(c); } }; w(r); return o; };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', placeholder: '', checked: false, disabled: false, open: false, title: '', style: {}, dataset: {}, children: [], parentNode: null, ownerDocument: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id') el.id = sv; else if (k === 'class') el.className = sv; else if (['type', 'value', 'title', 'placeholder'].includes(k)) el[k] = sv; else if (k === 'disabled' || k === 'open') el[k] = true; else if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = sv; },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null), removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).forEach((f) => f(e)); },
      click() { if (!el.disabled) { el.onclick?.({ type: 'click', target: el, preventDefault() {} }); el.dispatchEvent('click'); } },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; },
      showModal() { el.open = true; at.set('open', ''); },
      close(rv) { if (rv !== undefined) el.returnValue = String(rv); el.open = false; at.delete('open'); el.dispatchEvent('close'); },
      closest(s) { for (let c = el; c; c = c.parentNode) if (hit(c, s)) return c; return null; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null, querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4]); continue; }
      const t = m[2].toLowerCase();
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc;
      for (const am of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (am[1]) el.setAttribute(am[1], am[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body'), doc = { body, cookie: '', createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; }, getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), addEventListener: (ev, f) => { (dLs[ev] = dLs[ev] || []).push(f); }, fire: (ev) => (dLs[ev] || []).forEach((f) => f({ type: ev })) };
  body.ownerDocument = doc; if (html) parse(body, html);
  return doc;
}

function bootApp({ settings, caps, testResponder }) {
  const html = readRepo('gui/static/index.html'), s = html.indexOf('<div id="settings-tab-paths"'), e = html.indexOf('<!-- TAB 3: VERARBEITUNG & ANSICHT -->', s);
  const doc = mockDom(`<select id="settings-app-theme"><option value="deep-space">D</option><option value="nordic-slate">N</option></select><div id="settings-app-theme-error" class="hidden"></div>${html.slice(s, e)}<button id="btn-save-settings" type="button">Save</button>`);
  const posts = [], tests = [], alerts = [], picks = [], noop = () => {};
  const fetch = async (u, o = {}) => {
    const url = String(u), m = (o.method || 'GET').toUpperCase();
    if (url.includes('capabilities')) return new Promise(() => {});
    if (url === '/api/auth/status') return ok({ auth_required: false, authenticated: true });
    if (url === '/api/settings') return m === 'POST' ? (posts.push(JSON.parse(o.body)), ok({ status: 'success' })) : ok(settings);
    if (url === '/api/collections/emby/test') { const b = JSON.parse(o.body); tests.push(b); return ok(testResponder ? testResponder(b) : { status: 'success', ok: true, server_name: 'nas-ts', version: '4.9.5', locations: [] }); }
    return ok({});
  };
  const rawApp = readRepo('gui/static/app.js');
  const sb = { addEventListener: noop, removeEventListener: noop, document: doc, console: { log: noop, warn: noop, error: noop }, fetch, alert: (m) => alerts.push(String(m)), confirm: () => true, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, AbortController, Headers, Event: class { constructor(t) { this.type = t; } }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, setupMaskedInput, setMaskedInputValue, validateAllMaskedFields };
  for (const m of rawApp.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  sb.window = sb.globalThis = sb;
  const prevDoc = globalThis.document; globalThis.document = doc;
  vm.runInNewContext(rawApp.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') + '\nthis.__ex={loadSettings,getCur:()=>currentSettings};', sb);
  if (caps) sb.AppCapabilities = caps;
  sb.openFolderPicker = (sp, _r, _t, _ti, onSel, options) => { picks.push({ sp, options }); onSel?.('/downloads/neu'); };
  doc.fire('DOMContentLoaded');
  return { doc, sb, posts, tests, alerts, picks, cleanup: () => { globalThis.document = prevDoc; } };
}

test('E2-AK1 (#118): 4->3 dialogs, unified toolbar, 6 honest status-chip states, b21 empty sync, returnValue reset & throttled auto-sync', async () => {
  const html = readRepo('gui/static/index.html'), css = readRepo('gui/static/style.css'), ds = html.indexOf('<dialog id="collections-manage-dialog"');
  assert.equal('openCollectionsImportDialog' in nfoMod, false);
  assert.equal(html.includes('collections-import-dialog'), false);
  assert.equal(html.includes('btn-collections-emby-import'), false);
  assert.ok(html.includes('id="collections-new-dialog"') && html.includes('id="collections-manage-dialog"') && html.includes('id="collections-keywords-dialog"'));
  assert.doesNotMatch(css, /\.mw-collections?-import-/);

  const hDoc = mockDom(html.slice(ds, html.indexOf('</dialog>', ds) + 9)), fDoc = mockDom();
  const bar = (d) => d.querySelector('.mw-collections-manage-toolbar-actions').children.map((b) => [b.id, b.classList.contains('btn-primary')]);
  const col = (s) => [{ id: 'c1', name: 'X', sync_state: s, items: [] }];

  resetCollectionsCache();
  await openCollectionsManageDialog({ document: fDoc, fetch: async () => ok({ collections: col('pending') }) });
  assert.deepEqual(bar(hDoc), [['collections-emby-status-chip', false], ['btn-collections-emby-sync', false], ['btn-collections-manage-new', true]]);
  assert.deepEqual(bar(fDoc), bar(hDoc));
  const chip0 = fDoc.getElementById('collections-emby-status-chip');
  assert.deepEqual([chip0.getAttribute('role'), chip0.getAttribute('aria-live')], ['status', 'polite']);

  // 6 honest status-chip states + b21 empty sync always clickable when Emby active
  const cases = [
    [[], 0, 'emby', true, 'ready', '○ Bereit zum Abgleich mit Emby', false],
    [col('local'), 0, 'emby', true, 'ready', '○ Bereit zum Abgleich mit Emby', false],
    [col('synced'), 0, 'emby', true, 'synced', '✓ Mit Emby synchron', false],
    [[], 2, 'emby', true, 'pending', '⏳ Wartet auf Emby (2 offen) — wird automatisch nachgereicht', false],
    [col('conflict'), 0, 'emby', true, 'conflict', '⚠ 1 Rückfrage beim Abgleich', false],
    [[{ id: 'a', name: 'A', sync_state: 'conflict', items: [] }, { id: 'b', name: 'B', sync_state: 'conflict', items: [] }], 0, 'emby', true, 'conflict', '⚠ 2 Rückfragen beim Abgleich', false],
    [col('synced'), 0, 'plex', false, 'inactive', '○ Lokal als NFO gespeichert', true],
    [col('synced'), 0, 'jellyfin', false, 'inactive', '○ Lokal als NFO gespeichert', true],
    [col('local'), 0, 'emby', false, 'inactive', '○ Lokal als NFO gespeichert', true],
  ];
  for (const [collections, emby_pending_count, media_server, emby_enabled, expState, expText, expDis] of cases) {
    resetCollectionsCache();
    await openCollectionsManageDialog({ document: hDoc, fetch: async () => ok({ collections, emby_pending_count, media_server, emby_enabled }) });
    const chip = hDoc.getElementById('collections-emby-status-chip'), sB = hDoc.getElementById('btn-collections-emby-sync');
    assert.deepEqual([chip.getAttribute('data-status-state'), chip.textContent, sB.textContent, sB.disabled], [expState, expText, 'Jetzt abgleichen', expDis]);
    if (media_server === 'plex' || media_server === 'jellyfin') assert.match(sB.title, /nur für Emby verfügbar/);
  }

  // Syncing state + confirmed empty sync transitions ready -> synced + returnValue reset on all close paths
  resetCollectionsCache();
  let doneSync;
  const syncP = new Promise((r) => { doneSync = r; });
  const dlg = await openCollectionsManageDialog({ document: hDoc, fetch: async (u) => (String(u).includes('/sync') ? syncP : ok({ collections: [], emby_pending_count: 0, media_server: 'emby', emby_enabled: true })) });
  const sb = hDoc.getElementById('btn-collections-emby-sync'), chip = hDoc.getElementById('collections-emby-status-chip');
  assert.equal(sb.disabled, false);
  sb.click();
  assert.deepEqual([sb.disabled, sb.textContent, chip.getAttribute('data-status-state'), chip.textContent], [true, 'Gleiche ab…', 'syncing', '↻ Abgleich mit Emby läuft…']);
  doneSync(ok({ status: 'success', synced: 0, pending: 0, conflict: 0, imported: 0, failed: [] }));
  await flush(); await flush();
  assert.deepEqual([sb.disabled, sb.textContent, chip.getAttribute('data-status-state'), chip.textContent], [false, 'Jetzt abgleichen', 'synced', '✓ Mit Emby synchron']);

  dlg.returnValue = 'stale-close'; hDoc.getElementById('btn-collections-manage-close').click();
  assert.equal(dlg.returnValue, '');
  await openCollectionsManageDialog({ document: hDoc, fetch: async () => ok({ collections: [], media_server: 'emby', emby_enabled: true }) });
  dlg.returnValue = 'stale-done'; hDoc.getElementById('btn-collections-manage-done').click();
  assert.equal(dlg.returnValue, '');
  await openCollectionsManageDialog({ document: hDoc, fetch: async () => ok({ collections: [], media_server: 'emby', emby_enabled: true }) });
  dlg.close('stale-esc');
  assert.equal(dlg.returnValue, '');

  // Throttled CSRF-safe background POST auto-sync (strict data contract: emby_enabled===true && emby_auto_sync===true)
  resetCollectionsCache();
  let clock = 10_000;
  const syncCalls = [];
  const makeFetch = (meta) => async (u, o = {}) => {
    const url = String(u), m = (o.method || 'GET').toUpperCase();
    if (url === '/api/collections/emby/sync') { syncCalls.push(m); return ok({ status: 'success', synced: 1, pending: 0, conflict: 0, imported: 0, failed: [] }); }
    return ok({ collections: col('synced'), ...meta });
  };
  await ensureCollectionsLoaded(makeFetch({ media_server: 'emby', emby_enabled: true }), { force: true, now: () => clock });
  await flush();
  assert.equal(syncCalls.length, 0); // emby_auto_sync missing -> default false, no POST!

  resetCollectionsCache();
  // Failed lazy auto-sync still honors 120s cooldown, then retries once after >= 120s and marks session done on success
  let failLazy = true;
  const lazyFetch = async (u, o = {}) => {
    const url = String(u), m = (o.method || 'GET').toUpperCase();
    if (url === '/api/collections/emby/sync') {
      syncCalls.push(m);
      if (failLazy) { failLazy = false; return ok({ status: 'error', error: 'Emby nicht erreichbar' }, 503); }
      return ok({ status: 'success', synced: 1, pending: 0, conflict: 0, imported: 0, failed: [] });
    }
    return ok({ collections: col('synced'), media_server: 'emby', emby_enabled: true, emby_auto_sync: true });
  };
  await ensureCollectionsLoaded(lazyFetch, { force: true, now: () => clock });
  await flush(); await flush();
  assert.deepEqual(syncCalls, ['POST']);
  clock += 50_000;
  await ensureCollectionsLoaded(lazyFetch, { force: true, now: () => clock });
  await flush();
  assert.equal(syncCalls.length, 1); // cooldown < 120s blocks immediate retry
  clock += 75_000;
  await ensureCollectionsLoaded(lazyFetch, { force: true, now: () => clock });
  await flush(); await flush();
  assert.equal(syncCalls.length, 2); // retry after >= 120s succeeds
  clock += 130_000;
  await ensureCollectionsLoaded(lazyFetch, { force: true, now: () => clock });
  await flush();
  assert.equal(syncCalls.length, 2); // succeeded once -> no further lazy repeats in session

  // Opening manage dialog after >= 30s triggers throttled POST; reopening within 30s does not
  const aDoc = mockDom();
  await openCollectionsManageDialog({ document: aDoc, fetch: makeFetch({ media_server: 'emby', emby_enabled: true, emby_auto_sync: true }), now: () => clock });
  await flush(); await flush();
  assert.equal(syncCalls.length, 3);
  clock += 10_000;
  await openCollectionsManageDialog({ document: aDoc, fetch: makeFetch({ media_server: 'emby', emby_enabled: true, emby_auto_sync: true }), now: () => clock });
  await flush();
  assert.equal(syncCalls.length, 3);
  // Open edit draft must survive background refresh without losing draft input
  clock += 35_000;
  let resolveBg;
  const bgPromise = new Promise((r) => { resolveBg = r; });
  await openCollectionsManageDialog({ document: aDoc, fetch: async (u) => (String(u).includes('/sync') ? bgPromise : ok({ collections: col('synced'), media_server: 'emby', emby_enabled: true, emby_auto_sync: true })), now: () => clock });
  assert.equal(aDoc.getElementById('collections-emby-status-chip').getAttribute('data-status-state'), 'syncing');
  aDoc.querySelector('[data-collection-id="c1"]').querySelector('.mw-collection-edit-btn').click();
  aDoc.getElementById('mw-col-edit-name-c1').value = 'Mein Entwurf';
  aDoc.getElementById('mw-col-edit-name-c1').dispatchEvent('input');
  resolveBg(ok({ status: 'success', synced: 1, pending: 0, conflict: 0, failed: [] }));
  await flush(); await flush();
  assert.equal(aDoc.getElementById('mw-col-edit-name-c1').value, 'Mein Entwurf');

  // Focus preservation in activeManageDialogRefresh + manage -> close during running auto-sync
  clock += 35_000;
  let resolveFocusBg;
  const focusBgP = new Promise((r) => { resolveFocusBg = r; });
  await openCollectionsManageDialog({ document: aDoc, fetch: async (u) => (String(u).includes('/sync') ? focusBgP : ok({ collections: col('synced'), media_server: 'emby', emby_enabled: true, emby_auto_sync: true })), now: () => clock });
  const editBtnBefore = aDoc.querySelector('[data-collection-id="c1"] [data-action="edit"]');
  editBtnBefore.focus();
  resolveFocusBg(ok({ status: 'success', synced: 1, pending: 0, conflict: 0, failed: [] }));
  await flush(); await flush();
  assert.notEqual(aDoc.activeElement, editBtnBefore); // re-rendered node replaced the old button
  assert.deepEqual([aDoc.activeElement?.getAttribute?.('data-collection-id'), aDoc.activeElement?.getAttribute?.('data-action')], ['c1', 'edit']);

  clock += 35_000;
  let resolveCloseBg, refreshed = false;
  const closeBgP = new Promise((r) => { resolveCloseBg = r; });
  const closeDlg = await openCollectionsManageDialog({
    document: aDoc,
    fetch: async (u) => (String(u).includes('/sync') ? closeBgP : ok({ collections: refreshed ? [{ id: 'c2', name: 'Neu aus Emby', sync_state: 'synced', items: [] }] : col('synced'), media_server: 'emby', emby_enabled: true, emby_auto_sync: true })),
    now: () => clock,
  });
  assert.equal(aDoc.getElementById('collections-emby-status-chip').getAttribute('data-status-state'), 'syncing');
  closeDlg.returnValue = 'mid-sync';
  aDoc.getElementById('btn-collections-manage-close').click();
  assert.deepEqual([closeDlg.open, closeDlg.returnValue], [false, '']);
  refreshed = true;
  resolveCloseBg(ok({ status: 'success', synced: 1, pending: 0, conflict: 0, imported: 1, failed: [] }));
  await flush(); await flush();
  assert.equal(closeDlg.open, false);
  assert.deepEqual(nfoMod.getCachedCollections().map((c) => c.id), ['c2']);
  resetCollectionsCache();
});

test('E2-AK2 (#118): Inline 1-click conflict cards (all 6 kinds, sorting, >=5 compact, resolve actions & errors)', async () => {
  resetCollectionsCache();
  const mkCol = (id, name, conflict, items = []) => ({ id, name, sync_state: conflict ? 'conflict' : 'synced', connector_hint: conflict?.summary || '', pending_conflict: conflict, items });
  const store = [
    mkCol('ok1', 'Normal Synced', null),
    mkCol('k1', 'Bond', { kind: 'emby_renamed', emby_name: '007 Reihe' }),
    mkCol('k2', 'Sci-Fi', { kind: 'name_drift', emby_name: 'Science Fiction' }),
    mkCol('k3', 'Classics', { kind: 'emby_removed_items', removed_items: [{ title: 'Matrix', nfo_path: '/nas/m.nfo' }] }),
    mkCol('k4', 'Kids', { kind: 'emby_members_missing' }, [{ title: 'A', nfo_path: '/nas/a.nfo' }, { title: 'B', nfo_path: '/nas/b.nfo' }]),
    mkCol('k5', 'OldSet', { kind: 'emby_deleted' }),
    mkCol('k6', 'Dokus', { kind: 'unlinked_collision', emby_id: 'dup-2', emby_name: 'Dokus', local_profile_emby_id: 'main-1', emby_child_count: 1 }, [{ title: 'D1', nfo_path: '/nas/d1.nfo' }]),
  ];
  const resolves = [];
  let failNext = false;
  const fetch = async (u, o = {}) => {
    const url = String(u);
    if (url === '/api/collections') return ok({ collections: store, media_server: 'emby', emby_enabled: true });
    if (url.endsWith('/resolve')) {
      const body = JSON.parse(o.body), id = decodeURIComponent(url.split('/')[3]);
      resolves.push({ id, action: body.action });
      if (failNext) { failNext = false; return ok({ status: 'error', error: 'Namenskonflikt mit anderer Sammlung.' }, 409); }
      const idx = store.findIndex((c) => c.id === id);
      if (id === 'k5' && body.action === 'accept_emby') { store.splice(idx, 1); return ok({ status: 'success', deleted_local: true }); }
      store[idx] = { ...store[idx], sync_state: 'synced', pending_conflict: null, connector_hint: 'Emby', name: body.action === 'accept_emby' && store[idx].pending_conflict?.emby_name ? store[idx].pending_conflict.emby_name : store[idx].name };
      return ok({ status: 'success', deleted_local: false, collection: store[idx] });
    }
    return ok({});
  };

  const doc = mockDom();
  await openCollectionsManageDialog({ document: doc, fetch });
  const cards = doc.querySelectorAll('.mw-collection-card');
  // Conflict cards must be sorted before non-conflict cards, and >=5 switches to compact layout
  assert.equal(cards.at(-1).getAttribute('data-collection-id'), 'ok1');
  assert.equal(doc.getElementById('collections-manage-list').classList.contains('has-compact-conflicts'), true);
  assert.equal(doc.querySelectorAll('.mw-collection-conflict-card').filter((el) => el.classList.contains('is-compact')).length, 6);

  const cText = (id) => doc.querySelector(`[data-collection-id="${id}"]`).querySelector('.mw-collection-conflict-card').textContent;
  assert.match(cText('k1'), /007 Reihe.*Deine Wahl aktualisiert Emby und die lokalen \.nfo-Dateien/);
  assert.match(cText('k2'), /Science Fiction/);
  assert.match(cText('k3'), /Matrix/);
  assert.match(cText('k4'), /0 zugeordnete Titel.*2 Titel/);
  assert.match(cText('k5'), /existiert in Emby nicht mehr/);
  const warnEl = doc.querySelector('[data-collection-id="k6"]').querySelector('.mw-collection-conflict-warning');
  assert.ok(warnEl && /ID main-1.*1 Titel.*Lokalen Stand behalten/.test(warnEl.textContent));

  // Two equal-weight, position-stable buttons
  const btns = doc.querySelector('[data-collection-id="k1"]').querySelectorAll('.mw-collection-conflict-btn');
  assert.deepEqual(btns.map((b) => [b.type, b.textContent, b.getAttribute('data-conflict-action'), b.classList.contains('btn-primary')]), [
    ['button', 'Emby-Stand übernehmen', 'accept_emby', false],
    ['button', 'Lokalen Stand behalten', 'keep_local', false],
  ]);

  // 409 error feedback keeps conflict card intact
  failNext = true;
  btns[0].click(); await flush(); await flush();
  assert.match(doc.getElementById('collections-manage-status').textContent, /Namenskonflikt/);
  assert.ok(doc.querySelector('[data-collection-id="k1"]').querySelector('.mw-collection-conflict-card'));

  // accept_emby on emby_deleted removes card locally; keep_local on k6 keeps local profile; dropping below 5 exits compact mode
  doc.querySelector('[data-collection-id="k5"]').querySelector('.mw-collection-conflict-accept-btn').click(); await flush(); await flush();
  assert.equal(doc.querySelector('[data-collection-id="k5"]'), null);
  doc.querySelector('[data-collection-id="k6"]').querySelector('.mw-collection-conflict-keep-btn').click(); await flush(); await flush();
  assert.equal(doc.querySelector('[data-collection-id="k6"]').querySelector('.mw-collection-conflict-card'), null);
  assert.equal(doc.getElementById('collections-manage-list').classList.contains('has-compact-conflicts'), false);
  assert.equal(doc.querySelectorAll('.mw-collection-conflict-card').filter((el) => el.classList.contains('is-compact')).length, 0);
  assert.deepEqual(resolves, [{ id: 'k1', action: 'accept_emby' }, { id: 'k5', action: 'accept_emby' }, { id: 'k6', action: 'keep_local' }]);
  resetCollectionsCache();
});

test('E2-AK3: Guided Emby block (http TLS hide/reset, auto path mapping, no overwrite/Auto-Save leak)', async () => {
  const html = readRepo('gui/static/index.html'), E = 'settings-emby-';
  assert.ok(!html.includes('EMBY_API_KEY') && /<details class="mw-emby-help-details">[\s\S]*Wo finde ich Adresse &amp; Schlüssel in Emby\?/.test(html));
  let pm = { status: 'detected', local_prefix: '/media', remote_prefix: '/kino/media', examples: [{ category: 'Filme', local_path: '/media/Filme', emby_path: '/kino/media/Filme' }], unmatched_categories: ['Filme 3D'] };
  let locs = ['/kino/media/Filme', '/kino/media/Serien'];
  const env = bootApp({
    settings: { media_server: 'emby', emby_enabled: true, emby_url: 'http://100.64.0.10:8096', emby_api_key: '****1234', emby_allow_self_signed: false, emby_local_path_prefix: '', emby_remote_path_prefix: '', nas_root: '/media', import_sources: [], local_download_folders: [], storage_targets: [{ id: 'nas', type: 'nas', name: 'NAS', root_path: '/media', enabled: true }], sync_categories: [{ id: '1', name: 'Filme', targets: { nas: 'Filme' } }] },
    caps: { runtime: 'docker', capabilities: { open_local_folder: false } },
    testResponder: () => ({ status: 'success', ok: true, server_name: 'AlexNas91', version: '4.9.5', locations: locs, path_mapping: pm }),
  });
  try {
    await env.sb.__ex.loadSettings(); await flush();
    const $ = (id) => env.doc.getElementById(id), lp = $(`${E}local-prefix`), rp = $(`${E}remote-prefix`), panel = $(`${E}paths-panel`), res = $(`${E}test-result`), tBtn = $('btn-settings-emby-test');
    assert.equal(env.doc.querySelector('.mw-emby-tls-option').classList.contains('hidden'), true);

    tBtn.click(); await flush();
    assert.deepEqual([env.tests[0].nas_root, env.tests[0].storage_targets[0].root_path, env.tests[0].sync_categories[0].name, env.tests[0].emby_allow_self_signed], ['/media', '/media', 'Filme', false]);
    assert.deepEqual([lp.value, rp.value, panel.classList.contains('hidden')], ['/media', '/kino/media', true]);
    assert.match(res.textContent, /Bibliotheks-Ordner automatisch erkannt: \/media ↔ \/kino\/media[\s\S]*Filme 3D/);
    $('settings-app-theme').value = 'nordic-slate'; $('settings-app-theme').dispatchEvent('change'); await flush();
    assert.deepEqual([env.posts[0].emby_local_path_prefix, env.posts[0].emby_remote_path_prefix], ['', '']);
    res.querySelector('.mw-emby-details-btn').click(); assert.equal(panel.classList.contains('hidden'), false);

    lp.value = '/custom'; rp.value = '/old/remote';
    tBtn.click(); await flush();
    assert.deepEqual([lp.value, rp.value], ['/custom', '/old/remote']);
    res.querySelector('.mw-emby-mapping-apply-btn').click();
    assert.deepEqual([lp.value, rp.value], ['/media', '/kino/media']);

    const emptyPm = (status) => ({ status, local_prefix: '', remote_prefix: '', examples: [], unmatched_categories: [] });
    pm = emptyPm('identical'); tBtn.click(); await flush();
    assert.match(res.textContent, /stimmen 1:1 überein/);

    pm = emptyPm('ambiguous'); locs = ['/vol1/Filme', '/vol2/Serien']; lp.value = ''; rp.value = ''; panel.classList.add('hidden');
    tBtn.click(); await flush();
    assert.deepEqual([lp.value, rp.value, panel.classList.contains('hidden')], ['', '', false]);
    const locBtn = res.querySelector('.mw-emby-location-apply-btn');
    const autoSyncCb = $(`${E}auto-sync`);
    assert.deepEqual([locBtn.disabled, autoSyncCb.checked, autoSyncCb.disabled], [false, true, false]);
    autoSyncCb.checked = false;
    $('settings-app-theme').value = 'deep-space'; $('settings-app-theme').dispatchEvent('change'); await flush();
    assert.equal(env.posts.at(-1).emby_auto_sync, undefined); // unsaved toggle must not leak into theme auto-save
    $('btn-save-settings').click(); await flush();
    assert.equal(env.posts.at(-1).emby_auto_sync, false);
    $(`${E}enabled`).checked = false; $(`${E}enabled`).dispatchEvent('change');
    assert.deepEqual([locBtn.disabled, autoSyncCb.disabled], [true, true]);
  } finally { env.cleanup(); }
});

test('E2-AK4: Storage & Sync labels (Docker/Desktop, NAS/Cloud), .nas-guided-setup & web picker without alert()', async () => {
  const html = readRepo('gui/static/index.html'), css = readRepo('gui/static/style.css'), D = 'body.runtime-docker #btn-settings-browse-';
  assert.ok(!/border:\s*1px solid orange/i.test(html) && html.includes('id="btn-docker-import-pick"') && html.includes('id="folder-picker-docker-hint"'));
  assert.ok(!css.includes(`${D}inbox`) && !css.includes(`${D}outbox`) && !html.includes('settings-profiles-path') && !css.includes('#btn-settings-browse-profiles'));

  const base = { media_server: 'emby', nas_root: '/media', import_sources: [], local_download_folders: [], sync_categories: [], storage_targets: [{ id: 'nas', name: 'NAS', root_path: '/media', rclone_remote: '', enabled: true }, { id: 'pcloud', name: 'pCloud', type: 'pcloud', root_path: '', rclone_remote: 'pcloud:', enabled: true }] };
  const dEnv = bootApp({ settings: structuredClone(base), caps: { runtime: 'docker', capabilities: { open_local_folder: false } } });
  try {
    await dEnv.sb.__ex.loadSettings(); await flush();
    const $ = (id) => dEnv.doc.getElementById(id), [nasCard, cloudCard] = $('settings-storage-targets-container').children;
    assert.match(nasCard.textContent, /NAS \/ Bibliotheks-Ordner[\s\S]*Ordner in der App \(NAS-Pfad\):[\s\S]*NAS-Verbindung prüfen/);
    assert.equal(nasCard.querySelectorAll('.nas-guided-setup input').length, 1, 'Merged single-field NAS path layout');
    assert.match(cloudCard.textContent, /Cloud via rclone[\s\S]*Cloud-Zugang \(rclone\):[\s\S]*Lokaler Sync-Ordner \(optional — bei Direkt-Upload via rclone leer lassen\):/);
    const g = nasCard.querySelector('.nas-guided-setup'), gIn = g.querySelector('input'), gBtn = g.querySelector('button');
    assert.ok(gIn.placeholder === 'z. B. /media' && /Ordner wählen/.test(gBtn.textContent) && !/Lokales Browsen im Docker-Modus deaktiviert/.test(g.textContent));
    gBtn.click();
    assert.deepEqual([dEnv.picks.at(-1).options.multiRoot, gIn.value, dEnv.sb.__ex.getCur().storage_targets[0].root_path], [true, '/downloads/neu', '/downloads/neu']);
    const cloudBrowse = cloudCard.querySelectorAll('button').find((b) => b.title.includes('rclone'));
    assert.equal(cloudBrowse.disabled, true); cloudBrowse.click();
    $('btn-docker-import-pick').click();
    assert.deepEqual(dEnv.sb.__ex.getCur().import_sources, ['/downloads/neu']);
    $('btn-settings-browse-inbox').click();
    assert.deepEqual([$('settings-inbox-dir').value, dEnv.alerts.length], ['/downloads/neu', 0]);
  } finally { dEnv.cleanup(); }

  const macEnv = bootApp({ settings: structuredClone(base), caps: { runtime: 'desktop', capabilities: { open_local_folder: true } } });
  try {
    await macEnv.sb.__ex.loadSettings(); await flush();
    assert.match(macEnv.doc.getElementById('settings-storage-targets-container').children[0].textContent, /Lokaler Ordner \(z\. B\. auf dem Mac\):/);
  } finally { macEnv.cleanup(); }
});

test('E2-AK5 (#116/#118): 5-theme WCAG AA contrast, parser safety, sync ?v=153 & ROADMAP #116/#120', () => {
  const html = readRepo('gui/static/index.html'), app = readRepo('gui/static/app.js'), wiz = readRepo('gui/static/js/film_wizard.js'), css = readRepo('gui/static/style.css'), rm = readRepo('ROADMAP.md');
  const styleV = html.match(/href="style\.css\?v=(\d+)"/)?.[1], appV = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
  const av = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]), wv = [...wiz.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.ok(Number(styleV) >= 153 && styleV === appV && html.includes('href="utilities.css?v=1"') && av.length === 12 && av.every((v) => v === appV) && wv.length === 3 && wv.every((v) => v === appV));

  const i112 = css.indexOf('ROADMAP #112 E2:'), i116 = css.indexOf('ROADMAP #116 E2:'), i118 = css.indexOf('ROADMAP #118 E2:');
  assert.ok(i112 > 0 && i116 > i112 && i118 > i116 && !/\bin\s+oklch\b|color-mix\s*\(/i.test(css.slice(i112)) && !/color:\s*var\(--accent\)/i.test(css.slice(i116)));

  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({
    sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])),
  }));
  const pOf = (s, p, th) => { let f = null; for (const r of rules) if ((r.sels.includes(s) || r.sels.includes(`body.${th} ${s}`)) && r.decls[p] !== undefined) f = r.decls[p]; assert.ok(f !== null, `${s}.${p}`); return f; };
  const rv = (x, vs) => { let c = String(x || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vs[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (x, vs) => { const v = rv(x, vs).replace(/!important$/i, '').trim(), m = v.match(/^#([0-9a-f]{6})$/i) || v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i); assert.ok(m, `Bad: ${v}`); return m.length === 2 ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1) : [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1]; };
  const cmp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  const P = '.mw-';
  for (const tn of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const th = `theme-${tn}`, vs = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const bg = (s, b) => cmp(col(pOf(s, 'background', th), vs), b);
    const base = col('var(--bg-base)', vs), dlg = bg('dialog.mw-collections-dialog', base), card = bg(`${P}collection-card`, dlg), cCard = bg(`${P}collection-conflict-card`, card), emb = bg(`${P}emby-settings-block`, base), res = bg(`${P}emby-test-result`, emb), hlp = bg(`${P}emby-help-details`, emb), note = bg(`${P}docker-info-note`, base);
    for (const [k, b, self] of [
      ['collections-direction-hint', dlg],
      ['collections-emby-status-chip--syncing', dlg, 1],
      ['collections-emby-status-chip--conflict', dlg, 1],
      ['collections-emby-status-chip--pending', dlg, 1],
      ['collections-emby-status-chip--ready', dlg, 1],
      ['collections-emby-status-chip--synced', dlg, 1],
      ['collections-emby-status-chip--inactive', dlg, 1],
      ['collection-conflict-card', card, 1],
      ['collection-conflict-title', cCard],
      ['collection-conflict-desc', cCard],
      ['collection-conflict-warning', cCard, 1],
      ['collection-conflict-note', cCard],
      ['collection-conflict-btn', cCard, 1],
      ['emby-help-summary', hlp],
      ['emby-help-steps', hlp],
      ['emby-mapping-note', res],
      ['emby-mapping-examples', res],
      ['emby-mapping-unmatched', res, 1],
      ['docker-info-note', note],
      ['folder-picker-hint', base],
    ]) {
      const s = `${P}${k}`; assert.ok(cr(col(pOf(s, 'color', th), vs), self ? bg(s, b) : b) >= 4.5, `${th} ${s}`);
    }
    for (const k of ['emby-help-summary', 'collections-sync-btn', 'collection-conflict-btn']) {
      const m = rv(pOf(`${P}${k}:focus-visible`, 'outline', th), vs).match(/(#[0-9a-f]{6}|rgba?\([^)]+\))\s*$/i);
      assert.ok(m && cr(col(m[1], vs), emb) >= 3.0 && cr(col(m[1], vs), dlg) >= 3.0 && cr(col(m[1], vs), cCard) >= 3.0, `${th} ${k}`);
    }
  }

  const r116 = rm.indexOf('## 116.'), r117 = rm.indexOf('## 117.'), r120 = rm.indexOf('## 120. Kleinere Technik- & Test-Hygiene-Nachzüge (Profil-Lock im Inbox-Fuzzy-Fallback & macOS-Temp-Symlink)');
  assert.ok(r116 > 0 && r117 > r116 && r120 > r117 && /- \[x\] \*\*Status:\*\* Umgesetzt \(2026-12-18\)/.test(rm.slice(r116, r117)));
  assert.match(rm.slice(r120), /- \[x\] \*\*Status:\*\* erledigt \(2026-12-20[\s\S]*gui\/api\/project_api\.py[\s\S]*_scan_inbox_suggestions[\s\S]*tests\/test_roadmap_113_e1_emby_connector\.py[\s\S]*os\.path\.realpath/);
});
