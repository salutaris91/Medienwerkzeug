import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { formatBytes } from '../../gui/static/js/format.js';
import { setupMaskedInput, setMaskedInputValue, validateAllMaskedFields } from '../../gui/static/js/masked_input.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const ok = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, statusText: 'OK', json: async () => data });

function mockDom(html = '') {
  const byId = new Map(), dLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const hit = (e, s) => {
    if (!e || !(s = s.trim())) return false;
    if (s[0] === '#') return e.id === s.slice(1);
    if (s[0] === '.') return Boolean(e.classList?.contains(s.slice(1)));
    const tagCls = s.match(/^([a-z0-9\-]+)\.([a-z0-9_\-]+)$/i);
    if (tagCls) return e.tagName?.toLowerCase() === tagCls[1].toLowerCase() && e.classList?.contains(tagCls[2]);
    return e.tagName?.toLowerCase() === s.toLowerCase();
  };
  const find = (r, [h, ...t]) => {
    const o = [];
    const walk = (n) => {
      for (const c of n?.children || []) {
        if (hit(c, h)) o.push(...(t.length ? find(c, t) : [c]));
        walk(c);
      }
    };
    walk(r);
    return o;
  };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {};
    let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', placeholder: '', checked: false, disabled: false, open: false, title: '', style: {}, dataset: {}, children: [], parentNode: null, ownerDocument: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...a) => a.forEach((c) => cls.add(c)),
        remove: (...a) => a.forEach((c) => cls.delete(c)),
        toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; },
        contains: (c) => cls.has(c),
      },
      setAttribute(k, v) {
        const sv = String(v);
        at.set(k, sv);
        if (k === 'id') el.id = sv;
        else if (k === 'class') el.className = sv;
        else if (['type', 'value', 'title', 'placeholder'].includes(k)) el[k] = sv;
        else if (k === 'disabled' || k === 'open' || k === 'checked') el[k] = true;
        else if (k.startsWith('data-')) el.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = sv;
      },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null),
      removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      removeEventListener(ev, f) { if (ls[ev]) ls[ev] = ls[ev].filter((fn) => fn !== f); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev, bubbles: true } : ev;
        e.target ||= el;
        e.preventDefault ||= () => {};
        e.stopPropagation ||= () => {};
        (ls[e.type] || []).slice().forEach((f) => f.call(el, e));
        if (e.bubbles !== false && el.parentNode) el.parentNode.dispatchEvent(e);
      },
      click() { if (!el.disabled) { el.onclick?.({ type: 'click', target: el, preventDefault() {} }); el.dispatchEvent('click'); } },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; },
      scrollIntoView() { el.scrolledIntoView = true; },
      showModal() { el.open = true; at.set('open', ''); },
      close(rv) { if (rv !== undefined) el.returnValue = String(rv); el.open = false; at.delete('open'); el.dispatchEvent({ type: 'close', bubbles: false }); },
      closest(s) { for (let c = el; c; c = c.parentNode) if (hit(c, s)) return c; return null; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null,
      querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; },
      get innerHTML() { return ''; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')); continue; }
      const t = m[2].toLowerCase();
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc;
      for (const am of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (am[1]) el.setAttribute(am[1], am[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body');
  let autoStubMissing = false;
  const doc = {
    body, cookie: '', activeElement: null,
    createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; },
    getElementById: (id) => {
      if (byId.has(id)) return byId.get(id);
      if (autoStubMissing && id) { const e = mk('div'); e.id = id; e.ownerDocument = doc; return e; }
      return null;
    },
    setAutoStub: (on) => { autoStubMissing = Boolean(on); },
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener: (ev, f) => { (dLs[ev] = dLs[ev] || []).push(f); },
    fire: (ev, payload = {}) => (dLs[ev] || []).forEach((f) => f({ type: ev, preventDefault() {}, ...payload })),
  };
  body.ownerDocument = doc;
  if (html) parse(body, html);
  return doc;
}

function bootE3App({ settings = {}, caps, mountedRoots = [], subfoldersMap = {}, onboarded = true, fetchHook } = {}) {
  const html = readRepo('gui/static/index.html');
  const obStart = html.indexOf('<div id="onboarding-wizard-overlay"');
  const obEnd = html.indexOf('<!-- Top-Header & Statusbar -->', obStart);
  const vsStart = html.indexOf('<div id="view-settings"');
  const vsEnd = html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->', vsStart);
  const fpStart = html.indexOf('<div id="modal-folder-picker"');
  const fpEnd = html.indexOf('<!-- Login Overlay Screen -->', fpStart);
  const dlgStart = html.indexOf('<dialog id="settings-confirm-dialog"');
  const dlgEnd = html.indexOf('</dialog>', dlgStart) + 9;
  const doc = mockDom(`<button id="nav-settings-dashboard" type="button">Settings</button>${html.slice(obStart, obEnd)}${html.slice(vsStart, vsEnd)}${html.slice(fpStart, fpEnd)}${html.slice(dlgStart, dlgEnd)}`);

  const requests = [], alerts = [], confirms = [];
  const noop = () => {};
  const mockFetch = async (u, o = {}) => {
    const url = String(u), method = (o.method || 'GET').toUpperCase();
    const parsedBody = o.body ? JSON.parse(o.body) : null;
    requests.push({ url, method, body: parsedBody });
    if (fetchHook) {
      const custom = await fetchHook(url, method, parsedBody);
      if (custom !== undefined) return custom;
    }
    if (url.includes('/api/system/capabilities')) return new Promise(() => {});
    if (url === '/api/auth/status') return ok({ auth_required: false, authenticated: true });
    if (url === '/api/onboarding/status') return ok({ onboarded });
    if (url === '/api/onboarding/setup-settings') return ok({ status: 'success' });
    if (url === '/api/system/mounted-roots') return ok({ runtime: caps?.runtime || 'docker', roots: mountedRoots });
    if (url.startsWith('/api/list-subfolders')) {
      const p = new URL(url, 'http://localhost').searchParams.get('path') || '';
      if (subfoldersMap[p] && subfoldersMap[p].error) return ok({ error: subfoldersMap[p].error }, 403);
      return ok({ subfolders: subfoldersMap[p] || [] });
    }
    if (url === '/api/settings' && method === 'GET') return ok(structuredClone(settings));
    if (url === '/api/settings' && method === 'POST') return ok({ status: 'success' });
    if (url === '/api/nas/test') return ok({ server_reachable: true, reachable_ip: 'Container-Pfad erreichbar', share_specified: true, share_required: false, local_path_exists: true, local_path_readable: true, categories_found: true, media_folders_found: true });
    return ok({});
  };

  const rawApp = readRepo('gui/static/app.js');
  const sb = {
    addEventListener: noop, removeEventListener: noop, document: doc,
    console: { log: noop, warn: noop, error: noop },
    fetch: mockFetch,
    alert: (m) => alerts.push(String(m)),
    confirm: (m) => { confirms.push(String(m)); return true; },
    setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    AbortController, Headers, URL, Event: class { constructor(t, opts = {}) { this.type = t; this.bubbles = opts.bubbles !== false; } },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    formatBytes, setupMaskedInput, setMaskedInputValue, validateAllMaskedFields,
  };
  for (const m of rawApp.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) {
    for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  }
  sb.window = sb.globalThis = sb;
  const prevDoc = globalThis.document;
  globalThis.document = doc;
  vm.runInNewContext(
    rawApp.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') +
    '\nthis.__ex={loadSettings,loadMountedRoots,classifyStorageTarget,getConfiguredPickerRoots,initOnboardingWizard,initEventListeners,getCur:()=>currentSettings,resetMountCache:()=>{cachedMountedRoots=[];mountedRootsLoaded=false;}};',
    sb
  );
  if (caps) sb.AppCapabilities = caps;
  doc.setAutoStub(true);
  sb.__ex.initEventListeners();
  doc.setAutoStub(false);
  doc.fire('DOMContentLoaded');
  return { doc, sb, requests, alerts, confirms, cleanup: () => { globalThis.document = prevDoc; } };
}

test('E3-AK1: Onboarding #121 type="nas" + Docker pickers, 3-Zone Folder Map, Emby ↔ Bridge & Upgraded Folder Picker', async () => {
  const mountedRoots = [
    { path: '/media', label: 'media', free_bytes: 536870912000, total_bytes: 1099511627776, access_state: 'writable', writable: true, sample_subfolders: ['Filme', 'Serien', 'Dokus', 'A', 'B', 'C', 'D'], source: 'docker_mount' },
    { path: '/downloads', label: 'downloads', free_bytes: 10737418240, access_state: 'readonly', writable: false, sample_subfolders: ['Incoming'], source: 'docker_mount' },
    { path: '/locked', label: 'locked', free_bytes: 0, access_state: 'unreadable', writable: false, sample_subfolders: [], source: 'docker_mount' },
  ];
  const env = bootE3App({
    onboarded: false,
    caps: { runtime: 'docker', capabilities: { open_local_folder: false } },
    mountedRoots,
    subfoldersMap: { '/media': ['Filme', 'Serien', 'Dokus'], '/media/Filme': ['2026'], '/downloads': ['Incoming'] },
    settings: {
      inbox_dir: '/media/Input',
      outbox_dir: '/media/Output',
      media_server: 'emby',
      emby_enabled: true,
      emby_local_path_prefix: '/media',
      emby_remote_path_prefix: '/kino/media',
      storage_targets: [{ id: 'nas', name: 'NAS Server', root_path: '/media', enabled: true }],
      sync_categories: [{ id: '1', name: 'Filme', nas_sub: '/Filme', targets: { nas: '/Filme' } }],
      import_sources: [],
      local_download_folders: [],
    },
  });

  try {
    const $ = (id) => env.doc.getElementById(id);
    await env.sb.__ex.initOnboardingWizard();
    await env.sb.__ex.loadSettings();
    await flush();

    // 1. Onboarding step 4 sends explicit type: "nas" + steps 4 & 5 have working Docker folder pickers
    $('onboarding-nas-root').value = '/media';
    $('btn-onboarding-next-4').click();
    await flush();
    const obSave = env.requests.find((r) => r.url === '/api/onboarding/setup-settings' && r.method === 'POST');
    assert.equal(obSave.body.storage_targets[0].id, 'nas');
    assert.equal(obSave.body.storage_targets[0].type, 'nas');

    for (const [btnId, inputId] of [
      ['btn-onboarding-browse-nas', 'onboarding-nas-root'],
      ['btn-onboarding-browse-inbox', 'onboarding-inbox-dir'],
      ['btn-onboarding-browse-outbox', 'onboarding-outbox-dir'],
    ]) {
      $(btnId).click();
      await flush();
      assert.equal($('modal-folder-picker').classList.contains('active'), true, `${btnId} opens folder picker`);
      $('folder-picker-select-btn').click();
      assert.ok($(inputId).value.startsWith('/'));
    }

    // 2. Zone 1: Mounted roots cards with path, symbol+text status chips, free space, max 6 subfolder chips & 1-click apply
    assert.equal($('settings-mounted-roots-section').classList.contains('hidden'), false);
    const cards = $('settings-mounted-roots-list').querySelectorAll('.mw-mounted-root-card');
    assert.equal(cards.length, 3);
    assert.match(cards[0].textContent, /\/media[\s\S]*✓ Beschreibbar[\s\S]*500/);
    assert.equal(cards[0].querySelectorAll('.mw-mounted-root-chip').length, 6, 'Capped at max 6 subfolder chips');
    assert.match(cards[1].textContent, /⚠ Nur lesbar/);
    assert.match(cards[2].textContent, /✕ Kein Zugriff/);
    cards[1].querySelector('.mw-mounted-root-apply-btn').click();
    assert.equal(env.sb.__ex.getCur().storage_targets[0].root_path, '/downloads');
    assert.equal($('settings-save-bar').classList.contains('is-dirty'), true);

    // 3. Emby ↔ path translation card nested inside collapsed "Erweiterte Ordner-Optionen" (<details>) + 1-click jump to #settings-emby-block + Emby local picker
    const advPathsDetails = $('settings-paths-advanced-details');
    assert.ok(advPathsDetails && advPathsDetails.tagName === 'DETAILS' && advPathsDetails.open === false, 'Advanced folder options collapsed by default');
    assert.equal($('settings-zone-mediaserver-paths').closest('#settings-paths-advanced-details'), advPathsDetails, 'Emby path translation lives inside Erweiterte Ordner-Optionen');
    const zoneTxt = $('settings-zone-mediaserver-paths').textContent;
    assert.ok(zoneTxt.includes('denselben Film-Ordner auf deinem NAS') && zoneTxt.includes('beim Emby-Verbindungstest in der Regel automatisch'));
    assert.equal($('settings-zone-mediaserver-paths').classList.contains('hidden'), false);
    assert.match($('settings-mediaserver-mapping-card').textContent, /\/media[\s\S]*↔[\s\S]*\/kino\/media[\s\S]*\/media\/Filme\/… ↔ \/kino\/media\/Filme\/…/);
    $('settings-emby-remote-prefix').value = '';
    $('settings-emby-remote-prefix').dispatchEvent({ type: 'input', bubbles: true });
    assert.match($('settings-mediaserver-mapping-card').textContent, /1:1 identisch — keine Übersetzung nötig/);
    $('btn-settings-jump-emby').click();
    assert.equal($('settings-tab-sync').classList.contains('hidden'), false);
    assert.equal($('settings-emby-block').scrolledIntoView, true);

    $('btn-settings-browse-emby-local').click();
    await flush();
    assert.equal($('modal-folder-picker').classList.contains('active'), true);
    env.doc.fire('keydown', { key: 'Escape' });
    assert.equal($('modal-folder-picker').classList.contains('active'), false, 'Escape closes folder picker');

    // 4. Upgraded Folder Picker: breadcrumbs, manual <details> without alert, and cold-start mount fetch ONLY when empty
    env.sb.openFolderPicker('/media/Filme', '', null, 'Test', () => {}, { multiRoot: true });
    await flush();
    const crumbs = $('folder-picker-breadcrumbs').querySelectorAll('.mw-folder-picker-crumb');
    assert.deepEqual(crumbs.map((c) => c.textContent), ['/media', 'Filme']);
    assert.equal(crumbs[1].getAttribute('aria-current'), 'location');
    crumbs[0].click();
    await flush();
    assert.equal($('folder-picker-current-path').textContent, '/media');

    $('folder-picker-manual-input').value = '/downloads';
    $('folder-picker-manual-go-btn').click();
    await flush();
    assert.equal($('folder-picker-current-path').textContent, '/downloads');
    assert.equal(env.alerts.length, 0);
    env.sb.closeFolderPicker();

    // Cold-start case: 0 configured roots + empty cache -> triggers 1 /api/system/mounted-roots fetch & shows >= 1 docker mount root
    env.sb.__ex.getCur().inbox_dir = '';
    env.sb.__ex.getCur().outbox_dir = '';
    env.sb.__ex.getCur().storage_targets = [];
    env.sb.__ex.resetMountCache();
    const beforeMountFetches = env.requests.filter((r) => r.url === '/api/system/mounted-roots').length;
    env.sb.openFolderPicker('', '', null, 'Cold Start', () => {}, { multiRoot: true });
    await flush();
    assert.equal(env.requests.filter((r) => r.url === '/api/system/mounted-roots').length, beforeMountFetches + 1);
    assert.equal($('folder-picker-roots').classList.contains('hidden'), false);
    assert.ok($('folder-picker-roots').querySelectorAll('.folder-picker-root-btn').length >= 1);
  } finally {
    env.cleanup();
  }
});

test('E3-AK2: classifyStorageTarget, zero-inline-style cards, Mac-SMB hiding, category table + 1-click detect, >= 350 lines reduced, 5-theme WCAG AA, ?v=156 & docs', async () => {
  const env = bootE3App({
    caps: { runtime: 'docker', capabilities: { open_local_folder: false } },
    subfoldersMap: { '/media': ['Filme', 'Serien', 'Dokus', 'Doku-Serien'] },
    settings: {
      inbox_dir: '/media/Input',
      outbox_dir: '/media/Output',
      storage_targets: [
        { id: 'nas', name: 'Cloud-Backup Name', root_path: '/media', enabled: true }, // missing type!
        { id: 'pcloud', name: 'pCloud', type: 'pcloud', root_path: '', rclone_remote: 'pcloud:', enabled: true },
      ],
      sync_categories: [{ id: '1', name: 'Filme', nas_sub: '/Filme', pcloud_remote: 'pcloud:04_Filme', targets: { nas: '/Filme', pcloud: 'pcloud:04_Filme' } }],
      import_sources: [],
      local_download_folders: [],
    },
  });

  try {
    const $ = (id) => env.doc.getElementById(id);
    const classify = env.sb.__ex.classifyStorageTarget;
    assert.equal(classify({ id: 'nas', name: 'pCloud Fake', root_path: '/media' }), 'nas');
    assert.equal(classify({ id: 'pcloud', name: 'NAS Fake' }), 'cloud');
    assert.equal(classify({ id: 'custom_cloud', rclone_remote: 'gdrive:' }), 'cloud');
    assert.equal(classify({ id: 'custom_nas', type: 'nas', root_path: '/mnt/a' }), 'nas');

    await env.sb.__ex.loadSettings();
    await flush();

    // 1. Storage target cards: 0 inline color/border styles, no SMB under Docker or on Cloud, 2-type add chooser
    const [nasCard, cloudCard] = $('settings-storage-targets-container').querySelectorAll('.mw-storage-target-card');
    assert.equal(nasCard.dataset.targetKind, 'nas');
    assert.equal(cloudCard.dataset.targetKind, 'cloud');
    for (const card of [nasCard, cloudCard]) {
      assert.equal(card.style.color || card.style.background || card.style.border, undefined, 'Zero inline color/border styles on target card');
      assert.equal(card.querySelector('.mw-storage-smb-advanced'), null, 'No Mac SMB fields under Docker or on Cloud cards');
      assert.ok(card.querySelector('.mw-storage-target-advanced').textContent.includes('Eindeutige ID (Schlüssel):'));
    }

    // 2-type add chooser
    $('btn-settings-add-target').click();
    assert.equal($('settings-add-target-chooser').classList.contains('hidden'), false);
    $('btn-settings-add-target-nas').click();
    assert.equal(env.sb.__ex.getCur().storage_targets.length, 3);
    assert.equal(env.sb.__ex.getCur().storage_targets[2].type, 'nas');

    // 2. Category table: no ID column in main table, hidden under <details>, no alert() on cloud hint, auto numeric ID, 1-click subfolder detection
    const table = $('settings-sync-categories-container').querySelector('.mw-sync-categories-table');
    assert.ok(table && !table.querySelector('thead').textContent.includes('ID'));
    assert.ok($('settings-sync-categories-container').querySelector('.mw-sync-categories-ids-details'));
    const cloudInfoBtn = table.querySelector('.mw-sync-cat-info-btn');
    cloudInfoBtn.click();
    assert.equal($('settings-sync-cloud-hint').classList.contains('hidden'), false);
    assert.equal(env.alerts.length, 0);

    $('btn-settings-add-category').click();
    assert.equal(env.sb.__ex.getCur().sync_categories.at(-1).id, '2', 'Auto-assigned next numeric ID');

    $('btn-settings-generate-default-categories').click();
    await flush();
    const catNames = env.sb.__ex.getCur().sync_categories.map((c) => c.name);
    assert.ok(catNames.includes('Serien') && catNames.includes('Dokus') && catNames.includes('Doku-Serien'));
  } finally {
    env.cleanup();
  }

  // Desktop check: Mac SMB details shown ONLY on NAS card inside <details class="mw-settings-advanced">, never on Cloud
  const macEnv = bootE3App({
    caps: { runtime: 'desktop', capabilities: { open_local_folder: true } },
    settings: {
      storage_targets: [
        { id: 'nas', name: 'NAS', type: 'nas', root_path: '/Volumes/media', enabled: true },
        { id: 'pcloud', name: 'pCloud', type: 'pcloud', root_path: '', rclone_remote: 'pcloud:', enabled: true },
      ],
      sync_categories: [], import_sources: [], local_download_folders: [],
    },
  });
  try {
    await macEnv.sb.__ex.loadSettings();
    await flush();
    const [macNas, macCloud] = macEnv.doc.getElementById('settings-storage-targets-container').querySelectorAll('.mw-storage-target-card');
    assert.ok(macNas.querySelector('.mw-storage-smb-advanced').textContent.includes('Erweitert: Automatischer Mac-SMB-Mount'));
    assert.equal(macCloud.querySelector('.mw-storage-smb-advanced'), null);
    assert.equal(macEnv.doc.getElementById('settings-mounted-roots-section').classList.contains('hidden'), true);
  } finally {
    macEnv.cleanup();
  }

  // 3. Hard code-slimming metric: 4 renderer functions <= 755 lines (>= 350 below 1105) & exact 12 imports
  const appJs = readRepo('gui/static/app.js');
  const startIdx = appJs.indexOf('function renderStorageTargets()');
  const endIdx = appJs.indexOf('const SERVER_RESTART_BUTTON_HTML');
  assert.ok(startIdx > 0 && endIdx > startIdx);
  const rendererLines = appJs.slice(startIdx, endIdx).trimEnd().split('\n').length;
  assert.ok(rendererLines <= 755, `Expected settings renderer block <= 755 lines (>= 350 reduction from 1105), got ${rendererLines}`);

  // 4. Synchronous ?v=156, z-index > 1000000, README & ROADMAP completion
  const html = readRepo('gui/static/index.html');
  const wizJs = readRepo('gui/static/js/film_wizard.js');
  const nfoJs = readRepo('gui/static/js/nfo_editor.js');
  const css = readRepo('gui/static/style.css');
  const readme = readRepo('README.md');
  const roadmap = readRepo('ROADMAP.md');

  const styleV = html.match(/href="style\.css\?v=(\d+)"/)?.[1];
  const appV = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
  const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const wizImports = [...wizJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const nfoImport = nfoJs.match(/from\s+['"]\.\/collections_ui\.js\?v=(\d+)['"]/)?.[1];
  assert.deepEqual([Number(appV) >= 156, styleV, appImports.length, wizImports.length, nfoImport], [true, appV, 12, 3, appV]);
  assert.ok(appImports.every((v) => v === appV) && wizImports.every((v) => v === appV));

  assert.match(css, /#modal-folder-picker\s*\{\s*z-index:\s*1000010\s*;\s*\}/);
  assert.ok(!html.includes('✨ Standard-Kategorien generieren'));
  assert.match(readme, /Einstellungen → Dienste & Verbindungen/);
  assert.match(readme, /"Ordner & Bibliothek"/);
  assert.match(readme, /„Ordner & Bibliothek“/);
  assert.match(readme, /„System & Schutz“/);
  const r120 = roadmap.indexOf('## 120.'), r121 = roadmap.indexOf('## 121.');
  assert.match(roadmap.slice(r120, r121), /- \[x\] \*\*Status:\*\* erledigt \(2026-12-20 —/);
  assert.match(roadmap.slice(r121), /- \[x\] \*\*Status:\*\* erledigt \(2026-12-20 —/);

  // 5. Mathematical 5-theme WCAG AA contrast verification (>= 4.5:1 text, >= 3.0:1 :focus-visible) & CSS invariants
  const i112 = css.indexOf('ROADMAP #112 E2:'), i116 = css.indexOf('ROADMAP #116 E2:');
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(/i.test(css.slice(i112)), false);
  assert.equal(/color:\s*var\(--accent\)/i.test(css.slice(i116)), false);

  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({
    sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])),
  }));
  const pOf = (s, p, th) => { let f = null; for (const r of rules) if ((r.sels.includes(s) || r.sels.includes(`body.${th} ${s}`)) && r.decls[p] !== undefined) f = r.decls[p]; assert.ok(f !== null, `Missing ${s}.${p}`); return f; };
  const rv = (x, vs) => { let c = String(x || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vs[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (x, vs) => { const v = rv(x, vs).replace(/!important$/i, '').trim(), m = v.match(/^#([0-9a-f]{6})$/i) || v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i); assert.ok(m, `Bad color: ${v}`); return m.length === 2 ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1) : [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1]; };
  const cmp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  for (const tn of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const th = `theme-${tn}`;
    const vs = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const bg = (s, b) => cmp(col(pOf(s, 'background', th), vs), b);
    const base = col('var(--bg-base)', vs);
    const zone = bg('.mw-settings-zone', base);
    const mountedSec = bg('.mw-mounted-roots-section', zone);
    const mountedCard = bg('.mw-mounted-root-card', mountedSec);
    const mappingCard = bg('.mw-mediaserver-mapping-card', zone);
    const bridgeSide = bg('.mw-path-bridge-side', mappingCard);
    const targetCard = bg('.mw-storage-target-card', zone);
    const nasRes = bg('.mw-nas-test-result', targetCard);
    const catWrap = bg('.mw-sync-categories-table-wrap', zone);
    const pickerList = bg('.mw-folder-picker-list-wrapper', base);
    const pickerManual = bg('.mw-folder-picker-manual', base);
    const pickerCrumbs = bg('.mw-folder-picker-breadcrumbs', base);

    for (const [sel, parentBg, selfBg] of [
      ['.mw-settings-zone-title', zone],
      ['.mw-settings-zone-desc', zone],
      ['.mw-mounted-roots-subhint', mountedSec],
      ['.mw-mounted-root-path', mountedCard, 1],
      ['.mw-mounted-root-status--writable', mountedCard, 1],
      ['.mw-mounted-root-status--readonly', mountedCard, 1],
      ['.mw-mounted-root-status--unreadable', mountedCard, 1],
      ['.mw-mounted-root-space', mountedCard],
      ['.mw-mounted-root-chip', mountedCard, 1],
      ['.mw-path-bridge-label', bridgeSide],
      ['.mw-path-bridge-code', bridgeSide],
      ['.mw-path-bridge-arrow', mappingCard],
      ['.mw-mediaserver-mapping-example', mappingCard],
      ['.mw-storage-target-title', targetCard],
      ['.mw-storage-target-badge--nas', targetCard, 1],
      ['.mw-storage-target-badge--cloud', targetCard, 1],
      ['.mw-storage-target-status--active', targetCard, 1],
      ['.mw-storage-target-status--paused', targetCard, 1],
      ['.mw-storage-field-label', targetCard],
      ['.mw-storage-input', targetCard, 1],
      ['.mw-nas-test-ok', nasRes, 1],
      ['.mw-nas-test-err', nasRes, 1],
      ['.mw-nas-test-warn', nasRes, 1],
      ['.mw-nas-test-summary-ok', nasRes, 1],
      ['.mw-nas-test-summary-err', nasRes, 1],
      ['.mw-sync-categories-table th', catWrap, 1],
      ['.mw-sync-cat-input', catWrap, 1],
      ['.mw-sync-cat-cloud-hint', zone, 1],
      ['.mw-folder-picker-crumb', pickerCrumbs],
      ['.mw-folder-picker-item', pickerList],
      ['.mw-folder-picker-empty', pickerList],
      ['.mw-folder-picker-manual-summary', pickerManual],
      ['.mw-folder-picker-manual-input', pickerManual, 1],
    ]) {
      const ratio = cr(col(pOf(sel, 'color', th), vs), selfBg ? bg(sel, parentBg) : parentBg);
      assert.ok(ratio >= 4.5, `${th} ${sel} contrast ${ratio.toFixed(2)} < 4.5`);
    }

    for (const [sel, surfaceBg] of [
      ['.mw-mounted-root-chip:focus-visible', mountedCard],
      ['.mw-storage-input:focus-visible', targetCard],
      ['.mw-storage-browse-btn:focus-visible', targetCard],
      ['.mw-storage-test-btn:focus-visible', targetCard],
      ['.mw-sync-cat-input:focus-visible', catWrap],
      ['.mw-folder-picker-crumb:focus-visible', pickerCrumbs],
      ['.mw-folder-picker-manual-summary:focus-visible', pickerManual],
    ]) {
      const m = rv(pOf(sel, 'outline', th), vs).match(/(#[0-9a-f]{6}|rgba?\([^)]+\))\s*$/i);
      assert.ok(m, `Missing outline color on ${sel}`);
      const ratio = cr(col(m[1], vs), surfaceBg);
      assert.ok(ratio >= 3.0, `${th} ${sel} focus ring contrast ${ratio.toFixed(2)} < 3.0`);
    }
  }
});

test('E3-AK2 End-HEAD regressions: saved custom target ID stability, category target-key migration, secondary target isolation & live input sync', async () => {
  const env = bootE3App({
    caps: { runtime: 'docker', capabilities: { open_local_folder: false } },
    settings: {
      inbox_dir: '/media/Input',
      outbox_dir: '/media/Output',
      storage_targets: [
        { id: 'nas', name: 'Haupt-NAS', type: 'nas', root_path: '/media', enabled: true },
        { id: 'archiv_box', name: 'Archiv Alt', type: 'nas', root_path: '/archiv', enabled: true },
      ],
      sync_categories: [
        { id: '1', name: 'Filme', nas_sub: '/Filme', pcloud_remote: '', targets: { nas: '/Filme', archiv_box: '/Klassiker' } },
      ],
      import_sources: ['/downloads/a'],
      local_download_folders: [{ name: 'DL', path: '/downloads/b' }],
    },
  });

  try {
    const $ = (id) => env.doc.getElementById(id);
    await env.sb.__ex.loadSettings();
    await flush();

    // 1. Saved custom target keeps its ID when only its display name changes after loadSettings()
    let cards = $('settings-storage-targets-container').querySelectorAll('.mw-storage-target-card');
    const savedCustomNameIn = cards[1].querySelectorAll('.mw-storage-input')[0];
    savedCustomNameIn.value = 'Archiv Neu Umbenannt';
    savedCustomNameIn.dispatchEvent({ type: 'input', bubbles: true });
    assert.equal(env.sb.__ex.getCur().storage_targets[1].id, 'archiv_box', 'Already-saved custom target ID stays stable on rename');
    assert.equal(env.sb.__ex.getCur().sync_categories[0].targets.archiv_box, '/Klassiker');

    // 2. Newly added custom target auto-slugs ID from name AND migrates sync_categories[*].targets[oldId -> newId]
    $('btn-settings-add-target').click();
    $('btn-settings-add-target-nas').click();
    const initialNewId = env.sb.__ex.getCur().storage_targets[2].id;
    // Type into the new target's column in sync_categories via 'input' event (no blur/change!)
    let catRowInputs = $('settings-sync-categories-container').querySelectorAll('tbody tr')[0].querySelectorAll('.mw-sync-cat-input');
    catRowInputs[3].value = '/Kinderfilme';
    catRowInputs[3].dispatchEvent({ type: 'input', bubbles: true });
    assert.equal(env.sb.__ex.getCur().sync_categories[0].targets[initialNewId], '/Kinderfilme');
    assert.equal(env.sb.__ex.getCur().sync_categories[0].nas_sub, '/Filme', 'Secondary NAS target must NOT overwrite primary cat.nas_sub');

    cards = $('settings-storage-targets-container').querySelectorAll('.mw-storage-target-card');
    const newTargetInputs = cards[2].querySelectorAll('.mw-storage-input');
    newTargetInputs[0].value = 'Kinder Kino';
    newTargetInputs[0].dispatchEvent({ type: 'input', bubbles: true });
    assert.equal(env.sb.__ex.getCur().storage_targets[2].id, 'kinder_kino');
    assert.equal(env.sb.__ex.getCur().sync_categories[0].targets.kinder_kino, '/Kinderfilme', 'Migrated category mapping to new auto-slugged ID');
    assert.equal(env.sb.__ex.getCur().sync_categories[0].targets[initialNewId], undefined);

    // 3. Manual ID edit prevents empty ID and reserved 'nas' collision while migrating category keys
    const idInput = cards[2].querySelector('.mw-storage-target-advanced .mw-storage-input');
    idInput.value = '';
    idInput.dispatchEvent({ type: 'input', bubbles: true });
    idInput.dispatchEvent({ type: 'change', bubbles: true });
    assert.equal(env.sb.__ex.getCur().storage_targets[2].id, 'kinder_kino', 'Empty ID edit restores valid ID instead of dropping target');

    idInput.value = 'nas';
    idInput.dispatchEvent({ type: 'input', bubbles: true });
    idInput.dispatchEvent({ type: 'change', bubbles: true });
    const disambiguatedId = env.sb.__ex.getCur().storage_targets[2].id;
    assert.notEqual(disambiguatedId, 'nas');
    assert.ok(disambiguatedId.startsWith('nas_'));
    assert.equal(env.sb.__ex.getCur().sync_categories[0].targets[disambiguatedId], '/Kinderfilme');

    // 4. Live 'input' events on dynamic import_sources & local_download_folders update currentSettings without blur
    const srcIn = $('settings-import-sources-container').querySelector('.mw-settings-inline-input');
    srcIn.value = '/downloads/live-typed';
    srcIn.dispatchEvent({ type: 'input', bubbles: true });
    assert.equal(env.sb.__ex.getCur().import_sources[0], '/downloads/live-typed');

    const localPathIn = $('settings-local-folders-container').querySelector('.mw-settings-inline-input');
    localPathIn.value = '/downloads/local-live';
    localPathIn.dispatchEvent({ type: 'input', bubbles: true });
    assert.equal(env.sb.__ex.getCur().local_download_folders[0].path, '/downloads/local-live');
  } finally {
    env.cleanup();
  }
});
