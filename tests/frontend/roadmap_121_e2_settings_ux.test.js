import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { setupMaskedInput, setMaskedInputValue, validateAllMaskedFields } from '../../gui/static/js/masked_input.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const ok = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, statusText: status === 200 ? 'OK' : 'Bad Request', json: async () => data });

function mockDom(html = '') {
  const byId = new Map(), dLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const hit = (e, s) => {
    if (!e || !(s = s.trim())) return false;
    if (s[0] === '#') return e.id === s.slice(1);
    if (s[0] === '.') return Boolean(e.classList?.contains(s.slice(1)));
    const attrM = s.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    if (attrM) return e.getAttribute?.(attrM[1]) === attrM[2];
    const tagAttrM = s.match(/^([a-z0-9\-]+)\[([^=\]]+)="([^"]*)"\]$/i);
    if (tagAttrM) return e.tagName?.toLowerCase() === tagAttrM[1].toLowerCase() && e.getAttribute?.(tagAttrM[2]) === tagAttrM[3];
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
      blur() { el.dispatchEvent({ type: 'blur', bubbles: false }); },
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
  const doc = {
    body, cookie: '', activeElement: null,
    createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; },
    getElementById: (id) => byId.get(id) || null,
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener: (ev, f) => { (dLs[ev] = dLs[ev] || []).push(f); },
    fire: (ev) => (dLs[ev] || []).forEach((f) => f({ type: ev })),
  };
  body.ownerDocument = doc;
  if (html) parse(body, html);
  return doc;
}

function bootSettingsApp({ settings, postResponder, restartResponder }) {
  const html = readRepo('gui/static/index.html');
  const vsStart = html.indexOf('<div id="view-settings"');
  const vsEnd = html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->', vsStart);
  const dlgStart = html.indexOf('<dialog id="settings-confirm-dialog"');
  const dlgEnd = html.indexOf('</dialog>', dlgStart) + 9;
  const doc = mockDom(`<button id="nav-settings-dashboard" type="button">Settings</button>${html.slice(vsStart, vsEnd)}${html.slice(dlgStart, dlgEnd)}`);

  const requests = [], alerts = [], confirms = [];
  const noop = () => {};
  const mockFetch = async (u, o = {}) => {
    const url = String(u), method = (o.method || 'GET').toUpperCase();
    const parsedBody = o.body ? JSON.parse(o.body) : null;
    requests.push({ url, method, body: parsedBody });
    if (url.includes('capabilities')) return new Promise(() => {});
    if (url === '/api/auth/status') return ok({ auth_required: false, authenticated: true });
    if (url === '/api/settings' && method === 'GET') return ok(structuredClone(settings));
    if (url === '/api/settings' && method === 'POST') {
      if (postResponder) return postResponder(parsedBody, requests);
      Object.assign(settings, parsedBody);
      return ok({ status: 'success' });
    }
    if (url === '/api/system/restart' && method === 'POST') {
      return restartResponder ? restartResponder() : ok({ status: 'busy', message: 'Job aktiv' });
    }
    return ok({});
  };

  const rawApp = readRepo('gui/static/app.js');
  const sb = {
    addEventListener: noop, removeEventListener: noop, document: doc,
    console: { log: noop, warn: noop, error: noop },
    fetch: mockFetch,
    alert: (m) => alerts.push(String(m)),
    confirm: (m) => { confirms.push(String(m)); return true; },
    setTimeout: (fn) => { return 0; }, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    AbortController, Headers, Event: class { constructor(t, opts = {}) { this.type = t; this.bubbles = opts.bubbles !== false; } },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    setupMaskedInput, setMaskedInputValue, validateAllMaskedFields,
  };
  for (const m of rawApp.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) {
    for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  }
  sb.window = sb.globalThis = sb;
  const prevDoc = globalThis.document;
  globalThis.document = doc;
  vm.runInNewContext(
    rawApp.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') +
    '\nthis.__ex={loadSettings,activateSettingsTab,openSettingsSection,getCur:()=>currentSettings,getSnap:()=>savedSettingsSnapshot};',
    sb
  );
  doc.fire('DOMContentLoaded');
  return { doc, sb, requests, alerts, confirms, cleanup: () => { globalThis.document = prevDoc; } };
}

test('E2-AK1: 4 everyday tabs, ARIA tablist, hidden="until-found", removed ghost field, Docker .mw-desktop-only & CSS tail invariants', () => {
  const html = readRepo('gui/static/index.html');
  const css = readRepo('gui/static/style.css');
  const appJs = readRepo('gui/static/app.js');
  const vsStart = html.indexOf('<div id="view-settings"');
  const vsEnd = html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->', vsStart);
  const vsHtml = html.slice(vsStart, vsEnd);
  const doc = mockDom(vsHtml);

  // 1. Accessible single-row tablist with exactly 4 everyday tabs
  const tablist = doc.querySelector('.settings-tabs-nav');
  assert.equal(tablist.getAttribute('role'), 'tablist');
  assert.equal(tablist.getAttribute('aria-label'), 'Einstellungs-Bereiche');
  const tabBtns = doc.querySelectorAll('.settings-tab-btn');
  assert.deepEqual(
    tabBtns.map((b) => [b.getAttribute('data-settings-tab'), b.textContent.trim(), b.getAttribute('role'), b.getAttribute('aria-selected')]),
    [
      ['tab-paths', 'Ordner & Bibliothek', 'tab', 'true'],
      ['tab-sync', 'Dienste & Verbindungen', 'tab', 'false'],
      ['tab-appearance', 'Verarbeitung & Ansicht', 'tab', 'false'],
      ['tab-security', 'System & Schutz', 'tab', 'false'],
    ]
  );

  // 2. 4 tabpanels with .settings-tab-panel-inner and hidden="until-found" on inactive tabs
  const panels = doc.querySelectorAll('.settings-tab-panel');
  assert.deepEqual(
    panels.map((p) => [p.id, p.getAttribute('role'), p.getAttribute('hidden'), Boolean(p.querySelector('.settings-tab-panel-inner'))]),
    [
      ['settings-tab-paths', 'tabpanel', null, true],
      ['settings-tab-sync', 'tabpanel', 'until-found', true],
      ['settings-tab-appearance', 'tabpanel', 'until-found', true],
      ['settings-tab-security', 'tabpanel', 'until-found', true],
    ]
  );

  // 3. Domain grouping across the 4 tabs
  const tab1 = doc.getElementById('settings-tab-paths');
  for (const id of ['settings-inbox-dir', 'settings-outbox-dir', 'settings-import-sources-container', 'btn-docker-import-pick', 'settings-storage-targets-container', 'settings-sync-categories-section', 'settings-local-folders-container']) {
    assert.ok(tab1.querySelector(`#${id}`), `Tab 1 must contain #${id}`);
  }
  assert.ok(vsHtml.includes('Zusätzliche lokale Ordner (Ordner-Browser):'), 'Exact substring preserved for remove_youtube_e2.test.js');
  assert.ok(tab1.querySelector('#settings-local-folders-container').closest('.mw-settings-advanced'), 'Local folders live inside <details class="mw-settings-advanced">');

  const tab2 = doc.getElementById('settings-tab-sync');
  for (const id of ['settings-tmdb-key', 'settings-tvdb-key', 'settings-media-server', 'settings-emby-block', 'settings-notify-telegram', 'settings-notify-whatsapp', 'settings-notify-only-end']) {
    assert.ok(tab2.querySelector(`#${id}`), `Tab 2 must contain #${id}`);
  }
  assert.ok(vsHtml.indexOf('id="settings-tmdb-key"') < vsHtml.indexOf('id="settings-media-server"'), 'TMDb/TVDb placed at top of Tab 2 before Medienserver');
  assert.equal(vsHtml.includes('/config/.env'), false, 'No /config/.env jargon in Tab 2');
  assert.match(doc.getElementById('settings-emby-password-hint').textContent, /im Tab „System & Schutz“/);

  const tab3 = doc.getElementById('settings-tab-appearance');
  for (const id of ['settings-app-theme', 'settings-app-theme-saved', 'settings-app-theme-error', 'settings-smart-conversion-default', 'btn-reset-merge-confirm', 'set-monitor-enabled', 'set-monitor-inbox-gb']) {
    assert.ok(tab3.querySelector(`#${id}`), `Tab 3 must contain #${id}`);
  }

  const tab4 = doc.getElementById('settings-tab-security');
  for (const id of ['settings-password-status-area', 'btn-update-password', 'btn-logout', 'settings-trash-auto-empty', 'trash-stats-text', 'settings-group-system-update', 'btn-restart-server', 'hardware-diagnostics-container', 'settings-show-console', 'dependency-status-list', 'settings-telemetry-enabled']) {
    assert.ok(tab4.querySelector(`#${id}`), `Tab 4 must contain #${id}`);
  }
  assert.equal(vsHtml.includes('.medienwerkzeug-trash'), false, 'No .medienwerkzeug-trash path jargon in main text');
  assert.ok(tab4.querySelector('#hardware-diagnostics-container').closest('.mw-settings-advanced'));

  // 4. Ghost field & dead browse bindings removed + macOS-only elements encapsulated in .mw-desktop-only
  assert.equal(html.includes('settings-profiles-path'), false);
  assert.equal(html.includes('btn-settings-browse-profiles'), false);
  assert.equal(css.includes('#btn-settings-browse-profiles'), false);
  assert.equal(appJs.includes('bindBrowse("btn-settings-browse-nas"'), false);
  assert.equal(appJs.includes('bindBrowse("btn-settings-browse-pcloud"'), false);
  assert.ok(css.includes('body.runtime-docker .mw-desktop-only'), 'Docker runtime hides .mw-desktop-only declaratively');

  for (const macId of ['btn-settings-toggle-inbox', 'btn-settings-toggle-outbox', 'settings-open-outbox-finder', 'settings-notify-macos', 'settings-notify-min-size-macos', 'set-monitor-notify-macos', 'settings-check-dependency-updates']) {
    const el = doc.getElementById(macId);
    assert.ok(el && el.closest('.mw-desktop-only'), `#${macId} must be hidden under Docker via .mw-desktop-only`);
  }

  // 5. CSS tail invariants & deep-link label updates in app.js
  const i112 = css.indexOf('ROADMAP #112 E2:'), i116 = css.indexOf('ROADMAP #116 E2:');
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(/i.test(css.slice(i112)), false);
  assert.equal(/color:\s*var\(--accent\)/i.test(css.slice(i116)), false);
  assert.equal(appJs.includes('Einstellungen > Speicher & Sync'), false);
  assert.ok(appJs.includes('Einstellungen > Ordner & Bibliothek') && appJs.includes('Einstellungen > Dienste &amp; Verbindungen'));
});

test('E2-AK1 runtime: Central tab router, legacy aliases, beforematch reveal & native restart confirm dialog', async () => {
  const env = bootSettingsApp({
    settings: { inbox_dir: '/media/in', outbox_dir: '/media/out', app_theme: 'deep-space', import_sources: [], sync_categories: [], local_download_folders: [], storage_targets: [] },
  });
  try {
    const $ = (id) => env.doc.getElementById(id);

    // Legacy tab aliases
    assert.equal(env.sb.__ex.activateSettingsTab('tab-notifications'), 'tab-sync');
    assert.deepEqual([$('settings-tab-sync').classList.contains('hidden'), $('settings-tab-sync').getAttribute('hidden'), $('settings-tab-btn-sync').getAttribute('aria-selected')], [false, null, 'true']);
    assert.deepEqual([$('settings-tab-paths').classList.contains('hidden'), $('settings-tab-paths').getAttribute('hidden'), $('settings-tab-btn-paths').getAttribute('aria-selected')], [true, 'until-found', 'false']);

    assert.equal(env.sb.__ex.activateSettingsTab('tab-docker-hardware'), 'tab-security');
    assert.equal($('settings-tab-security').classList.contains('hidden'), false);
    assert.equal($('settings-tab-btn-security').getAttribute('aria-selected'), 'true');

    // Deep-link section routing opens matching tab and scrolls
    assert.equal(env.sb.__ex.openSettingsSection('settings-sync-categories-section'), 'tab-paths');
    assert.equal($('settings-tab-paths').classList.contains('hidden'), false);
    assert.equal($('settings-sync-categories-section').scrolledIntoView, true);

    assert.equal(env.sb.__ex.openSettingsSection('settings-media-server'), 'tab-sync');
    assert.equal($('settings-tab-sync').classList.contains('hidden'), false);

    // Cmd+F beforematch on inactive panel switches automatically to that tab
    $('settings-tab-appearance').dispatchEvent({ type: 'beforematch', bubbles: false });
    assert.equal($('settings-tab-appearance').classList.contains('hidden'), false);
    assert.equal($('settings-tab-btn-appearance').getAttribute('aria-selected'), 'true');

    // Native <dialog id="settings-confirm-dialog"> for server restart (no window.confirm/alert)
    $('btn-restart-server').click();
    assert.equal($('settings-confirm-dialog').open, true);
    $('btn-settings-confirm-cancel').click();
    await flush();
    assert.equal(env.requests.some((r) => r.url === '/api/system/restart'), false);

    $('btn-restart-server').click();
    assert.equal($('settings-confirm-dialog').open, true);
    $('btn-settings-confirm-ok').click();
    await flush();
    assert.equal(env.requests.some((r) => r.url === '/api/system/restart' && r.method === 'POST'), true);
    assert.match($('settings-save-feedback').textContent, /Neustart abgebrochen/);
    assert.deepEqual([env.alerts.length, env.confirms.length], [0, 0]);
  } finally {
    env.cleanup();
  }
});

test('E2-AK2: Snapshot-isolated theme auto-save, sticky dirty bar, discard, single atomic POST without alert(), error routing & ?v=155', async () => {
  let failPostOnce = null;
  const baseSettings = {
    inbox_dir: '/media/inbox',
    outbox_dir: '/media/outbox',
    app_theme: 'deep-space',
    media_server: 'emby',
    emby_enabled: true,
    emby_url: 'http://192.168.178.10:8096',
    tmdb_api_key: '****1111',
    tvdb_api_key: '****2222',
    emby_api_key: '****3333',
    telegram_token: '',
    telegram_chat_id: '',
    whatsapp_apikey: '',
    whatsapp_phone: '',
    import_sources: ['/downloads'],
    sync_categories: [{ id: '1', name: 'Filme', nas_sub: '/Filme', targets: { nas: '/Filme' } }],
    local_download_folders: [],
    storage_targets: [{ id: 'nas', type: 'nas', name: 'NAS', root_path: '/media', enabled: true }],
  };
  const env = bootSettingsApp({
    settings: structuredClone(baseSettings),
    postResponder: (body) => {
      if (failPostOnce) {
        const res = failPostOnce;
        failPostOnce = null;
        return res;
      }
      return ok({ status: 'success' });
    },
  });

  try {
    const $ = (id) => env.doc.getElementById(id);
    await env.sb.__ex.loadSettings();
    await flush();

    // 1. loadSettings populates TMDb & TVDb directly from GET /api/settings (zero /api/keys fetch)
    assert.equal(env.requests.some((r) => r.url === '/api/keys'), false);
    assert.deepEqual([$('settings-tmdb-key').value, $('settings-tvdb-key').value], ['****1111', '****2222']);
    assert.equal($('settings-save-bar').classList.contains('is-dirty'), false);
    assert.equal($('btn-save-settings').disabled, false);

    // 2. Unsaved draft edits mark dirty, and theme auto-save sends snapshot without leaking drafts
    $('settings-inbox-dir').value = '/media/unsaved-draft';
    $('settings-inbox-dir').dispatchEvent({ type: 'input', bubbles: true });
    env.sb.__ex.getCur().import_sources.push('/unsaved/import');
    assert.equal($('settings-save-bar').classList.contains('is-dirty'), true);

    $('settings-app-theme').value = 'nordic-slate';
    $('settings-app-theme').dispatchEvent({ type: 'change', bubbles: true });
    await flush();

    const themePost = env.requests.filter((r) => r.url === '/api/settings' && r.method === 'POST').at(-1);
    assert.equal(themePost.body.app_theme, 'nordic-slate');
    assert.equal(themePost.body.inbox_dir, '/media/inbox', 'Unsaved inbox draft must not leak into theme auto-save');
    assert.deepEqual(themePost.body.import_sources, ['/downloads'], 'Unsaved array draft must not leak into theme auto-save');
    assert.equal($('settings-app-theme-saved').classList.contains('hidden'), false);
    assert.equal($('settings-inbox-dir').value, '/media/unsaved-draft', 'Ongoing draft survives theme auto-save');
    assert.equal($('settings-save-bar').classList.contains('is-dirty'), true);

    // 3. Discard restores inputs, arrays & masked keys from savedSettingsSnapshot without page reload
    $('settings-tmdb-key').value = 'temp-unsaved-tmdb';
    $('settings-tmdb-key').dispatchEvent({ type: 'input', bubbles: true });
    $('btn-discard-settings').click();
    assert.equal($('settings-inbox-dir').value, '/media/inbox');
    assert.deepEqual([...env.sb.__ex.getCur().import_sources], ['/downloads']);
    assert.equal($('settings-tmdb-key').value, '****1111');
    assert.equal($('settings-app-theme').value, 'nordic-slate', 'Saved theme auto-save preserved on discard');
    assert.equal($('settings-save-bar').classList.contains('is-dirty'), false);

    // 4a. Frontend masked-input validation error switches to Tab 2, focuses invalid key & shows inline error without alert()
    env.sb.__ex.activateSettingsTab('tab-paths');
    $('settings-tmdb-key').dataset.editing = 'true';
    $('settings-tmdb-key').value = '   ';
    $('btn-save-settings').click();
    await flush();
    assert.equal($('settings-tab-sync').classList.contains('hidden'), false);
    assert.equal(env.doc.activeElement, $('settings-tmdb-key'));
    assert.equal($('settings-save-feedback').classList.contains('is-error'), true);
    assert.equal(env.alerts.length, 0);
    $('btn-discard-settings').click();

    // 4b. Backend field error (data.field = "emby_url") switches to Tab 2, focuses field & shows inline feedback
    env.sb.__ex.activateSettingsTab('tab-paths');
    failPostOnce = ok({ error: 'Ungültige Emby-URL', field: 'emby_url' }, 400);
    $('btn-save-settings').click();
    await flush();
    assert.equal($('settings-tab-sync').classList.contains('hidden'), false);
    assert.equal(env.doc.activeElement, $('settings-emby-url'));
    assert.match($('settings-save-feedback').textContent, /Ungültige Emby-URL/);
    assert.equal($('settings-save-feedback').classList.contains('is-error'), true);

    // 5. Single atomic POST /api/settings including TMDb/TVDb keys (0 POST /api/keys, 0 nas_root/pcloud_dir, 0 alert)
    $('settings-inbox-dir').value = '/media/new-inbox';
    $('settings-tmdb-key').dataset.editing = 'true';
    $('settings-tmdb-key').value = 'real-tmdb-key-9999';
    $('settings-tmdb-key').dispatchEvent({ type: 'input', bubbles: true });
    $('btn-save-settings').click();
    await flush();

    const savePost = env.requests.filter((r) => r.url === '/api/settings' && r.method === 'POST').at(-1);
    assert.equal(savePost.body.inbox_dir, '/media/new-inbox');
    assert.equal(savePost.body.tmdb_api_key, 'real-tmdb-key-9999');
    assert.equal('nas_root' in savePost.body, false);
    assert.equal('pcloud_dir' in savePost.body, false);
    assert.equal(env.requests.some((r) => r.url === '/api/keys'), false);
    assert.equal(env.alerts.length, 0);
    assert.equal($('settings-save-feedback').classList.contains('is-success'), true);

    // 6. Cache-busting ?v=155 synchronized across index.html, app.js (12), film_wizard.js (3), nfo_editor.js (1)
    const html = readRepo('gui/static/index.html'), app = readRepo('gui/static/app.js'), wiz = readRepo('gui/static/js/film_wizard.js'), nfo = readRepo('gui/static/js/nfo_editor.js');
    const styleV = html.match(/href="style\.css\?v=(\d+)"/)?.[1];
    const appV = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
    const appImports = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    const wizImports = [...wiz.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    const nfoImport = nfo.match(/from\s+['"]\.\/collections_ui\.js\?v=(\d+)['"]/)?.[1];
    assert.deepEqual([Number(appV) >= 155, styleV, appImports.length, wizImports.length, nfoImport], [true, appV, 12, 3, appV]);
    assert.ok(appImports.every((v) => v === appV) && wizImports.every((v) => v === appV));
  } finally {
    env.cleanup();
  }
});
