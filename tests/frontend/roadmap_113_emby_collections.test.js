import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { openCollectionsNewDialog, openCollectionsManageDialog, openCollectionsImportDialog, resetCollectionsCache } from '../../gui/static/js/nfo_editor.js';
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
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, open: false, files: [], title: '', style: {}, dataset: {}, children: [], parentNode: null, ownerDocument: null, _t: [], showModalCalls: 0,
      get id() { return id; }, set id(v) { id = String(v || ''); if (id) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id') el.id = sv; else if (k === 'class') el.className = sv; else if (k === 'type' || k === 'value' || k === 'title') el[k] = sv; else if (k === 'disabled' || k === 'open') el[k] = true; else if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = sv; },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null), removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).forEach((f) => f(e)); },
      click() { if (!el.disabled) el.dispatchEvent('click'); }, focus() {}, blur() { el.dispatchEvent('blur'); },
      showModal() { el.showModalCalls += 1; el.open = true; at.set('open', ''); }, close() { el.open = false; at.delete('open'); el.dispatchEvent('close'); },
      closest(s) { for (let c = el; c; c = c.parentNode) if (hit(c, s)) return c; return null; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null, querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; },
      get innerHTML() { return ''; }, set innerHTML(v) { parse(el, String(v || '')); },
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
  const body = mk('body');
  const doc = { body, cookie: '', createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; }, getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), addEventListener: (ev, f) => { (dLs[ev] = dLs[ev] || []).push(f); }, fire: (ev) => (dLs[ev] || []).forEach((f) => f({ type: ev })) };
  body.ownerDocument = doc; if (html) parse(body, html);
  return doc;
}

test('E2-AK1: Emby settings block, toggle, masked key, password hint, test & 1-click path', async () => {
  const html = readRepo('gui/static/index.html'), s = html.indexOf('<select id="settings-media-server"'), e = html.indexOf('<!-- TAB: DOCKER & HARDWARE -->', s);
  const doc = mockDom(`<select id="settings-app-theme"><option value="deep-space">D</option><option value="nordic-slate">N</option></select><div id="settings-app-theme-error" class="hidden"></div>${html.slice(s, e)}<button id="btn-save-settings" type="button">Save</button>`);
  const posts = [], tests = [], SEC = 'tok-secret-999', noop = () => {}, E = 'settings-emby-';
  let authReq = false, testOk = true, storedMask = '****9999';
  const mockFetch = async (u, o = {}) => {
    const url = String(u), m = (o.method || 'GET').toUpperCase();
    if (url.includes('capabilities')) return new Promise(() => {});
    if (url === '/api/auth/status') return ok({ auth_required: authReq, authenticated: true });
    if (url === '/api/settings' && m === 'GET') return ok({ media_server: 'emby', emby_enabled: false, emby_url: 'http://192.168.178.10:8096', emby_api_key: storedMask, emby_allow_self_signed: false, emby_local_path_prefix: '', emby_remote_path_prefix: '', import_sources: [], sync_categories: [], local_download_folders: [], storage_targets: [] });
    if (url === '/api/settings' && m === 'POST') { posts.push(JSON.parse(o.body)); return ok({ status: 'success' }); }
    if (url === '/api/collections/emby/test') { tests.push(JSON.parse(o.body)); return testOk ? ok({ status: 'success', ok: true, server_name: 'nas-ts', version: '4.8.10', locations: ['/volume1/media/Filme'] }) : ok({ status: 'error', ok: false, error: `Token ${SEC} abgelehnt` }, 502); }
    return ok({});
  };
  const rawApp = readRepo('gui/static/app.js');
  const sb = { addEventListener: noop, removeEventListener: noop, document: doc, console: { log: noop, warn: noop, error: noop }, fetch: mockFetch, alert: noop, confirm: () => true, setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, AbortController, Headers, Event: class { constructor(t) { this.type = t; } }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, setupMaskedInput, setMaskedInputValue, validateAllMaskedFields };
  for (const m of rawApp.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  sb.window = sb.globalThis = sb;
  const prevDoc = globalThis.document; globalThis.document = doc;
  try {
    vm.runInNewContext(rawApp.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') + '\nthis.__ex={loadSettings,checkAuthStatus};', sb);
    doc.fire('DOMContentLoaded'); await sb.__ex.checkAuthStatus(); await sb.__ex.loadSettings(); await flush();
    const $ = (id) => doc.getElementById(id);
    assert.deepEqual([$(`${E}block`).classList.contains('hidden'), $(`${E}password-hint`).classList.contains('hidden'), $(`${E}url`).disabled, $(`${E}allow-self-signed`).disabled, $(`${E}api-key-delete`).disabled, $(`${E}api-key-confirm-yes`).disabled, $(`${E}api-key-confirm-no`).disabled, $(`${E}api-key`).value], [false, false, true, true, true, true, true, '****9999']);
    $('settings-media-server').value = 'jellyfin'; $('settings-media-server').dispatchEvent('change'); assert.equal($(`${E}block`).classList.contains('hidden'), true);
    $('settings-media-server').value = 'emby'; $('settings-media-server').dispatchEvent('change');
    $(`${E}enabled`).checked = true; $(`${E}enabled`).dispatchEvent('change'); assert.deepEqual([$(`${E}url`).disabled, $(`${E}api-key-delete`).disabled], [false, false]);
    $('settings-app-theme').value = 'nordic-slate'; $('settings-app-theme').dispatchEvent('change'); await flush(); assert.equal('emby_api_key' in posts[0], false);
    assert.equal(doc.querySelector('.mw-emby-tls-option').classList.contains('hidden'), true);
    $(`${E}url`).value = 'https://192.168.178.10:8920'; $(`${E}url`).dispatchEvent('input');
    assert.equal(doc.querySelector('.mw-emby-tls-option').classList.contains('hidden'), false);
    $(`${E}allow-self-signed`).checked = true; $('btn-settings-emby-test').click(); await flush();
    assert.equal(tests[0].emby_allow_self_signed, true); assert.equal('emby_api_key' in tests[0], false);
    assert.match($(`${E}test-result`).textContent, /nas-ts.*4\.8\.10/);
    // Configured key + open delete-confirm + test result -> turning off emby_enabled disables all follow-up controls
    $(`${E}api-key-delete`).click(); assert.equal($(`${E}api-key-confirm`).style.display, 'flex');
    $(`${E}enabled`).checked = false; $(`${E}enabled`).dispatchEvent('change');
    const applyBtn = $(`${E}test-result`).querySelector('.mw-emby-location-apply-btn');
    assert.deepEqual([$(`${E}api-key-confirm`).style.display, $(`${E}api-key-delete`).disabled, $(`${E}api-key-confirm-yes`).disabled, $(`${E}api-key-confirm-no`).disabled, applyBtn.disabled], ['none', true, true, true, true]);
    $(`${E}api-key-delete`).click(); $(`${E}api-key-confirm-yes`).click(); applyBtn.click();
    assert.deepEqual([$(`${E}api-key`).dataset.deleted, $(`${E}remote-prefix`).value], ['false', '']);
    $('btn-save-settings').click(); await flush(); assert.equal('emby_api_key' in posts.at(-1), false);
    $(`${E}enabled`).checked = true; $(`${E}enabled`).dispatchEvent('change'); $(`${E}url`).value = 'https://192.168.178.10:8920'; $(`${E}url`).dispatchEvent('input'); $(`${E}allow-self-signed`).checked = true;
    assert.deepEqual([$(`${E}api-key-delete`).disabled, applyBtn.disabled], [false, false]);
    applyBtn.click();
    assert.equal($(`${E}remote-prefix`).value, '/volume1/media/Filme'); assert.equal($(`${E}paths-panel`).classList.contains('hidden'), false);
    testOk = false; $(`${E}api-key`).value = SEC; $(`${E}api-key`).dispatchEvent('input'); $('btn-settings-emby-test').click(); await flush();
    assert.equal(tests[1].emby_api_key, SEC); assert.equal($(`${E}test-result`).textContent.includes(SEC), false);
    $('btn-save-settings').click(); await flush();
    assert.deepEqual([posts.at(-1).emby_enabled, posts.at(-1).emby_allow_self_signed, posts.at(-1).emby_remote_path_prefix, posts.at(-1).emby_api_key], [true, true, '/volume1/media/Filme', SEC]);
    $(`${E}url`).value = 'http://192.168.178.10:8096'; $(`${E}url`).dispatchEvent('input');
    assert.equal(doc.querySelector('.mw-emby-tls-option').classList.contains('hidden'), true);
    $('btn-save-settings').click(); await flush();
    assert.deepEqual([posts.at(-1).emby_allow_self_signed, $(`${E}allow-self-signed`).checked], [false, false]);
    authReq = true; await sb.__ex.checkAuthStatus(); assert.equal($(`${E}password-hint`).classList.contains('hidden'), true);
    // Regression (#113 Handtest): unconfigured empty Emby API key entered first must survive blur into URL field and Test/Save clicks
    storedMask = ''; testOk = true; await sb.__ex.loadSettings(); await flush();
    $(`${E}enabled`).checked = true; $(`${E}enabled`).dispatchEvent('change');
    assert.equal($(`${E}api-key`).value, '');
    $(`${E}api-key`).dispatchEvent('focus'); $(`${E}api-key`).value = 'first-emby-key-1234'; $(`${E}api-key`).dispatchEvent('input'); $(`${E}api-key`).dispatchEvent('blur');
    assert.equal($(`${E}api-key`).value, 'first-emby-key-1234');
    $(`${E}url`).value = 'http://192.168.2.139:8096'; $(`${E}api-key`).dispatchEvent('blur');
    $('btn-settings-emby-test').click(); await flush();
    assert.equal(tests.at(-1).emby_api_key, 'first-emby-key-1234');
    assert.equal($(`${E}api-key`).value, 'first-emby-key-1234');
    $('btn-save-settings').click(); await flush();
    assert.equal(posts.at(-1).emby_api_key, 'first-emby-key-1234');
  } finally { globalThis.document = prevDoc; }
});

test('E2-AK2..AK7: 4 badges, sync, artwork panel, delete_emby, import dialog & hint', async () => {
  resetCollectionsCache();
  const html = readRepo('gui/static/index.html');
  assert.doesNotMatch(html, /erst mit der Emby-Anbindung \(ROADMAP #113\)/);
  const impTag = html.match(/<dialog id="collections-import-dialog"[^>]*>/)?.[0] || '';
  assert.ok(impTag && !/role="dialog"|aria-modal/.test(impTag));

  const doc = mockDom(), nd = openCollectionsNewDialog({ document: doc });
  assert.match(doc.getElementById('collections-new-description-hint').textContent, /Emby-Anbindung.*Abgleich/);
  nd.close();

  const store = [
    { id: 'c1', name: 'Doku', sync_state: 'local', connector_hint: 'Aus', items: [{ nfo_path: '/nas/a.nfo', media_type: 'doku', title: 'A' }] },
    { id: 'c2', name: 'Bond', sync_state: 'pending', connector_hint: '1 offen', cover_artwork_id: 'c2_cover', updated_at: '2026-12-10T10:00:00Z', items: [] },
    { id: 'c3', name: 'Xmas', sync_state: 'synced', connector_hint: 'Emby 4.8', items: [] },
    { id: 'c4', name: 'Bad', sync_state: 'conflict', connector_hint: 'Konflikt', items: [] },
  ], dels = [], arts = [], applyPosts = [];
  const mockFetch = async (u, o = {}) => {
    const url = String(u), m = (o.method || 'GET').toUpperCase();
    if (url === '/api/collections') return ok({ collections: store });
    if (url === '/api/collections/emby/sync') { store[1].sync_state = 'synced'; return ok({ status: 'success', synced: 2, pending: 1, conflict: 1, failed: [] }); }
    if (url === '/api/collections/emby/import/preview') return ok({ status: 'success', collections: [
      { emby_id: 'e1', name: 'Tobi', status: 'new', child_count: 3, matched_items: [{ nfo_path: '/nas/a.nfo' }], unmatched_items: [{ name: 'Fehlt' }], has_primary_image: true },
      { emby_id: 'e2', name: 'Xmas', status: 'linked', local_profile_id: 'p2', local_profile_name: 'Xmas', child_count: 2, matched_items: [], unmatched_items: [], has_primary_image: true },
      { emby_id: 'e3', name: 'Welt', status: 'conflict', local_profile_id: 'p3', local_profile_name: 'Welt', child_count: 1, matched_items: [], unmatched_items: [], has_primary_image: true },
    ] });
    if (url === '/api/collections/emby/import/apply') { applyPosts.push(JSON.parse(o.body)); return ok({ status: 'success', imported: 1, linked: 1, skipped: 1, artwork_imported: 1, errors: [] }); }
    if (url.includes('/artwork/')) {
      const c = store.find((x) => url.includes(`/${x.id}/`)), k = url.endsWith('/cover') ? 'cover_artwork_id' : 'backdrop_artwork_id';
      arts.push({ url, m });
      if (m === 'POST') { c[k] = `${c.id}_art`; c.sync_state = 'pending'; return ok({ status: 'success', collection: { ...c }, emby_sync: { queued: true } }); }
      c[k] = null; return ok({ status: 'success', deleted: true, collection: { ...c } });
    }
    if (url.startsWith('/api/collections/') && m === 'DELETE') { dels.push({ url, body: JSON.parse(o.body) }); store.splice(store.findIndex((x) => x.id === decodeURIComponent(url.split('/').pop())), 1); return ok({ status: 'success', cleaned_nfo_count: 1, unpatched_paths: [] }); }
    return ok({ error: '404' }, 404);
  };
  const prevFR = globalThis.FileReader;
  globalThis.FileReader = class { readAsDataURL() { this.result = 'data:image/jpeg;base64,AA=='; this.onload?.(); } };
  try {
    await openCollectionsManageDialog({ document: doc, fetch: mockFetch });
    assert.deepEqual(Object.fromEntries(doc.querySelectorAll('.mw-collection-card').map((c) => { const b = c.querySelector('.mw-collection-status-badge'); return [c.getAttribute('data-collection-id'), [b.getAttribute('data-sync-state'), b.textContent, b.title]]; })), { c1: ['local', 'Lokal · NFO', 'Aus'], c2: ['pending', 'Ausstehend', '1 offen'], c3: ['synced', 'Synchronisiert', 'Emby 4.8'], c4: ['conflict', 'Konflikt', 'Konflikt'] });
    assert.equal(doc.querySelectorAll('.mw-collection-connector-hint').length, 4); assert.ok(doc.querySelector('.mw-collection-card-thumb-img'));

    doc.getElementById('btn-collections-emby-sync').click(); await flush(); await flush();
    assert.match(doc.getElementById('collections-manage-status').textContent, /2 synchronisiert · 1 ausstehend · 1 Konflikte/);
    assert.equal(doc.querySelector('[data-collection-id="c2"]').querySelector('.mw-collection-status-badge').textContent, 'Synchronisiert');

    doc.querySelector('[data-collection-id="c1"]').querySelector('.mw-collection-edit-btn').click();
    assert.equal(doc.querySelector('.mw-collection-artwork-panel').tagName, 'DETAILS');
    doc.getElementById('mw-col-edit-name-c1').value = 'Doku Entwurf';
    doc.getElementById('mw-col-edit-desc-c1').value = 'Ungespeicherte Beschreibung';
    doc.getElementById('mw-col-edit-desc-c1').dispatchEvent('input');
    const covIn = doc.getElementById('mw-col-art-cover-c1');
    covIn.files = [{ size: 16 * 1024 * 1024 }]; covIn.dispatchEvent('change'); await flush(); assert.equal(arts.length, 0);
    covIn.files = [{ size: 512 }]; covIn.dispatchEvent('change'); await flush();
    assert.equal(arts[0].url, '/api/collections/c1/artwork/cover'); assert.match(doc.querySelector('.mw-collection-artwork-panel').textContent, /Push ausstehend/);
    assert.deepEqual([doc.getElementById('mw-col-edit-name-c1').value, doc.getElementById('mw-col-edit-desc-c1').value], ['Doku Entwurf', 'Ungespeicherte Beschreibung']);
    doc.querySelector('.mw-collection-artwork-remove-btn').click(); await flush(); assert.equal(arts[1].m, 'DELETE');
    assert.deepEqual([doc.getElementById('mw-col-edit-name-c1').value, doc.getElementById('mw-col-edit-desc-c1').value], ['Doku Entwurf', 'Ungespeicherte Beschreibung']);

    doc.querySelector('[data-collection-id="c1"]').querySelector('.mw-collection-delete-btn').click();
    assert.equal(doc.getElementById('mw-col-delete-emby-c1').checked, false);
    doc.querySelector('.mw-collection-delete-confirm-btn').click(); await flush();
    assert.deepEqual(dels[0], { url: '/api/collections/c1', body: { cleanup_nfos: true, delete_emby: false } });
    doc.querySelector('[data-collection-id="c3"]').querySelector('.mw-collection-delete-btn').click();
    doc.getElementById('mw-col-delete-emby-c3').checked = true;
    doc.querySelector('.mw-collection-delete-confirm-btn').click(); await flush();
    assert.deepEqual(dels[1], { url: '/api/collections/c3', body: { cleanup_nfos: true, delete_emby: true } });

    let rep = null;
    const impDlg = await openCollectionsImportDialog({ document: doc, fetch: mockFetch, onImported: (r) => { rep = r; } });
    assert.equal(impDlg.showModalCalls, 1); assert.equal(impDlg.getAttribute('role'), null);
    assert.deepEqual(['select-e1', 'cover-e1', 'select-e2', 'cover-e2', 'skip-e3', 'cover-e3'].map((k) => doc.getElementById(`mw-import-${k}`).checked), [true, true, false, false, true, false]);
    assert.match(doc.getElementById('collections-import-list').textContent, /Fehlt/);
    doc.getElementById('mw-import-skip-e3').checked = false; doc.getElementById('mw-import-link-e3').checked = true; doc.getElementById('mw-import-link-e3').dispatchEvent('change');
    doc.getElementById('btn-collections-import-confirm').click(); await flush(); await flush();
    assert.deepEqual(applyPosts[0].selections, [{ emby_id: 'e1', action: 'import', local_profile_id: null, import_cover: true }, { emby_id: 'e2', action: 'skip', local_profile_id: 'p2', import_cover: false }, { emby_id: 'e3', action: 'link', local_profile_id: 'p3', import_cover: false }]);
    assert.equal(rep.imported, 1); assert.equal(impDlg.open, false);

    await openCollectionsImportDialog({ document: doc, fetch: async () => ok({ error: 'Emby offline.' }, 502) });
    assert.match(doc.getElementById('collections-import-status').textContent, /offline/);
    assert.equal(doc.getElementById('btn-collections-import-confirm').disabled, true);
    doc.getElementById('btn-collections-import-close').click();

    // Generation guard: delayed preview & apply from closed opening A must not clobber reopened dialog B
    const mkRow = (emby_id, name) => ({ emby_id, name, status: 'new', child_count: 1, matched_items: [], unmatched_items: [] });
    const $id = (id) => doc.getElementById(id);
    let resPrevA, resApplyA, staleImported = 0;
    const prevAPromise = new Promise((r) => { resPrevA = r; });
    const openA = openCollectionsImportDialog({ document: doc, fetch: () => prevAPromise });
    $id('btn-collections-import-close').click();
    const dlgB = await openCollectionsImportDialog({ document: doc, fetch: async () => ok({ status: 'success', collections: [mkRow('b1', 'DialogB')] }) });
    $id('mw-import-select-b1').checked = false; $id('mw-import-select-b1').dispatchEvent('change');
    resPrevA(ok({ status: 'success', collections: [mkRow('a1', 'StaleA')] }));
    await openA; await flush();
    assert.deepEqual([dlgB.open, $id('mw-import-select-a1'), $id('mw-import-select-b1').checked], [true, null, false]);
    $id('btn-collections-import-close').click();

    const applyAPromise = new Promise((r) => { resApplyA = r; });
    await openCollectionsImportDialog({ document: doc, fetch: async (u) => (String(u).includes('/apply') ? applyAPromise : ok({ status: 'success', collections: [mkRow('a2', 'ApplyA')] })), onImported: () => { staleImported += 1; } });
    $id('btn-collections-import-confirm').click();
    $id('btn-collections-import-cancel').click();
    const dlgB2 = await openCollectionsImportDialog({ document: doc, fetch: async () => ok({ status: 'success', collections: [mkRow('b2', 'StayOpenB')] }) });
    resApplyA(ok({ status: 'success', imported: 1, linked: 0, skipped: 0, artwork_imported: 0, errors: [] }));
    await flush(); await flush();
    assert.deepEqual([dlgB2.open, staleImported, $id('btn-collections-import-confirm').disabled, Boolean($id('mw-import-select-b2'))], [true, 0, false, true]);
  } finally { globalThis.FileReader = prevFR; }
});

test('E2-AK8, AK9, AK10: 5-theme WCAG AA contrast, no oklch/color-mix, sync ?v>=146 & ROADMAP #113', () => {
  const html = readRepo('gui/static/index.html'), app = readRepo('gui/static/app.js'), wiz = readRepo('gui/static/js/film_wizard.js'), css = readRepo('gui/static/style.css'), rm = readRepo('ROADMAP.md');
  const styleV = html.match(/href="style\.css\?v=(\d+)"/)?.[1], appV = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
  assert.ok(Number(styleV) >= 147 && styleV === appV); assert.match(html, /href="utilities\.css\?v=1"/);
  const av = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]), wv = [...wiz.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.equal(av.length, 12); assert.ok(av.every((v) => v === appV));
  assert.equal(wv.length, 3); assert.ok(wv.every((v) => v === appV));
  const i112 = css.indexOf('ROADMAP #112 E2:'), i113 = css.indexOf('ROADMAP #113 E2:');
  assert.ok(i112 > 0 && i113 > i112 && !/\bin\s+oklch\b|color-mix\s*\(/i.test(css.slice(i112)));

  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({
    sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])),
  }));
  const propOf = (sel, p, th) => { let f = null; for (const r of rules) if ((r.sels.includes(sel) || r.sels.includes(`body.${th} ${sel}`)) && r.decls[p] !== undefined) f = r.decls[p]; assert.ok(f !== null, `${sel}.${p}`); return f; };
  const resV = (raw, vars) => { let c = String(raw || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vars[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (raw, vars) => {
    const v = resV(raw, vars).replace(/!important$/i, '').trim();
    let m = v.match(/^#([0-9a-f]{6})$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
    m = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    assert.ok(m, `Bad color: ${raw} -> ${v}`); return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
  };
  const comp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const P = '.mw-collection-';
  const badges = [...['local', 'synced', 'pending', 'conflict'].map((s) => `${P}status-badge--${s}`), ...['new', 'linked', 'conflict'].map((s) => `${P}import-badge--${s}`), `${P}artwork-status.is-pending`, '.mw-emby-password-hint'];

  for (const th of ['theme-deep-space', 'theme-nordic-slate', 'theme-amber-warmth', 'theme-apple-black', 'theme-superfood-light']) {
    const vars = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const base = col('var(--bg-base)', vars), dlgBg = comp(col(propOf('dialog.mw-collections-dialog', 'background', th), vars), base);
    const cardBg = comp(col(propOf(`${P}card`, 'background', th), vars), dlgBg), embyBg = comp(col(propOf('.mw-emby-settings-block', 'background', th), vars), base);
    const resBg = comp(col(propOf('.mw-emby-test-result', 'background', th), vars), embyBg);
    for (const s of badges) assert.ok(cr(col(propOf(s, 'color', th), vars), comp(col(propOf(s, 'background', th), vars), cardBg)) >= 4.5, `${th} ${s}`);
    for (const [s, bg] of [[`${P}connector-hint`, cardBg], [`${P}artwork-summary`, cardBg], [`${P}delete-emby-label`, dlgBg], ['.mw-emby-settings-block', embyBg], ['.mw-emby-test-result', resBg], ['.mw-emby-test-result.is-error', resBg]]) assert.ok(cr(col(propOf(s, 'color', th), vars), bg) >= 4.5, `${th} ${s}`);
    for (const fsel of ['dialog.mw-collections-dialog summary:focus-visible', '.mw-emby-settings-block button:focus-visible', '.mw-emby-settings-block input:focus-visible']) {
      const m = resV(propOf(fsel, 'outline', th), vars).match(/(#[0-9a-f]{6}|rgba?\([^)]+\))\s*$/i);
      assert.ok(m && cr(col(m[1], vars), embyBg) >= 3.0 && cr(col(m[1], vars), dlgBg) >= 3.0, `${th} ${fsel}`);
    }
  }

  const r113 = rm.indexOf('## 113. Sammlungen (Stufe 2): Lokaler Emby-Connector, Sammlungs-Cover/-Hintergrund-Push & Ausstehend-Nachreichliste');
  const sec113 = rm.slice(r113, rm.indexOf('## 114.'));
  assert.ok(r113 > 0 && /- \[x\] \*\*Status:\*\* erledigt \(/.test(sec113));
  for (const t of ['sicherheits-frage', 'design-frage', 'data/emby_pending.json', 'Plex NFO Agent', 'X-Plex-Token', '#110', 'Jellyfin-Adapter', 'Backup-Export']) assert.ok(sec113.includes(t));
});
