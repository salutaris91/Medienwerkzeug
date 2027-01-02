import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion, importStaticModule } from './_cache_version.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const dec = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function createMiniDom({ autoCreate = true } = {}) {
  const byId = new Map();
  const match = (el, sel) => {
    if (!el || !sel) return false;
    const ma = sel.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (ma) { const v = el.getAttribute(ma[1]); return ma[2] === undefined ? v !== null : v === ma[2]; }
    if (sel[0] === '#') return el.id === sel.slice(1);
    if (sel[0] === '.') return el.classList.contains(sel.slice(1));
    return el.tagName === sel.toUpperCase();
  };
  const mk = (tag) => {
    const cls = new Set(), attrs = new Map(), ls = {};
    let idVal = '', htmlVal = '', textVal = '';
    const applyAttrs = (n, s, seen) => {
      n.disabled = /\bdisabled\b/i.test(s); n.checked = /\bchecked\b/i.test(s);
      for (const [, k, v] of s.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) {
        const val = dec(v); n.setAttribute(k, val);
        if (k === 'class') n.className = val; else if (k === 'type') n.type = val; else if (k === 'value') n.value = val;
      }
      if (n.id && seen) seen.add(n.id);
    };
    const el = {
      tagName: String(tag).toUpperCase(), type: '', value: '', checked: false, disabled: false, focused: false,
      style: {}, children: [], parentNode: null, dataset: {}, options: [],
      get id() { return idVal; }, set id(v) { idVal = String(v || ''); if (idVal) byId.set(idVal, el); },
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...ns) => ns.forEach((n) => n && cls.add(n)), remove: (...ns) => ns.forEach((n) => cls.delete(n)),
        contains: (n) => cls.has(n), toggle: (n, f) => { const on = f !== undefined ? Boolean(f) : !cls.has(n); if (on) cls.add(n); else cls.delete(n); return on; },
      },
      get textContent() { return textVal + el.children.map((c) => c.textContent).join(''); },
      set textContent(v) { textVal = String(v ?? ''); htmlVal = textVal; el.children = []; },
      get innerHTML() { return htmlVal; },
      set innerHTML(v) {
        htmlVal = String(v ?? ''); textVal = htmlVal.replace(/<[^>]*>/g, ''); el.children = [];
        const seen = new Set();
        for (const [, a, inner] of htmlVal.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
          const b = mk('button'); b.innerHTML = inner; applyAttrs(b, a, seen); el.appendChild(b);
        }
        for (const [, t, a] of htmlVal.matchAll(/<(input|select|div|span)\b([^>]*?)>/gi)) {
          const im = a.match(/\bid\s*=\s*"([^"]+)"/);
          if (im && !seen.has(im[1])) { const n = mk(t); applyAttrs(n, a, seen); el.appendChild(n); }
        }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = v; if (k === 'class') el.className = v; if (k === 'type') el.type = v; },
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), removeAttribute: (k) => attrs.delete(k),
      appendChild(c) { if (c) { c.parentNode = el; if (c.id) byId.set(c.id, c); el.children.push(c); } return c; },
      addEventListener(t, fn) { (ls[t] = ls[t] || []).push(fn); },
      removeEventListener(t, fn) { if (ls[t]) ls[t] = ls[t].filter((f) => f !== fn); },
      dispatchEvent(evt) { const e = { target: el, currentTarget: el, preventDefault() {}, stopPropagation() {}, ...evt }; (ls[e.type] || []).forEach((fn) => fn.call(el, e)); },
      async clickAsync() { if (el.disabled) return; const e = { type: 'click', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} }; for (const fn of (ls.click || [])) await fn.call(el, e); },
      click() { el.dispatchEvent({ type: 'click' }); }, focus() { el.focused = true; }, scrollIntoView() {},
      closest: (s) => { let c = el; while (c) { if (match(c, s)) return c; c = c.parentNode; } return null; },
      querySelectorAll(s) { const o = []; const w = (n) => { for (const c of (n.children || [])) { if (match(c, s)) o.push(c); w(c); } }; w(el); return o; },
      querySelector: (s) => el.querySelectorAll(s)[0] || null,
    };
    return el;
  };
  const dls = {}, body = mk('body');
  const doc = {
    cookie: 'mw_csrf_token=csrf-38', hidden: false, visibilityState: 'visible',
    documentElement: { style: { setProperty() {}, removeProperty() {} } }, body,
    createElement: mk, createTextNode: (t) => ({ nodeType: 3, textContent: String(t ?? '') }),
    getElementById(id) {
      if (!id) return null;
      if (!byId.has(id)) {
        if (!autoCreate || String(id).includes('_')) return null;
        const e = mk('div'); e.id = id; body.appendChild(e);
      }
      return byId.get(id);
    },
    querySelectorAll: (s) => body.querySelectorAll(s), querySelector: (s) => body.querySelector(s),
    addEventListener(t, fn) { (dls[t] = dls[t] || []).push(fn); },
    removeEventListener(t, fn) { if (dls[t]) dls[t] = dls[t].filter((f) => f !== fn); },
    dispatchEvent(evt) { (dls[evt?.type] || []).forEach((fn) => fn(evt)); },
  };
  return { doc, mk };
}

async function createAppEnv({ onFetch, onConfirm, withSecondary = true } = {}) {
  const { doc, mk } = createMiniDom();
  const secMod = withSecondary ? await importStaticModule('js/secondary_queue_ui.js') : {};
  const alerts = [], confirms = [], errors = [];
  const add = (p, t, id, cls = '', ex = {}) => { const e = mk(t); if (id) e.id = id; if (cls) e.className = cls; Object.assign(e, ex); p.appendChild(e); return e; };
  const vs = add(doc.body, 'div', 'view-settings');
  add(vs, 'button', 'settings-tab-btn-paths', 'settings-tab-btn').setAttribute('data-settings-tab', 'tab-paths');
  add(vs, 'button', 'settings-tab-btn-appearance', 'settings-tab-btn').setAttribute('data-settings-tab', 'tab-appearance');
  add(add(vs, 'div', 'settings-tab-paths', 'settings-tab-panel'), 'div', 'settings-storage-targets-container');
  const tabApp = add(vs, 'div', 'settings-tab-appearance', 'settings-tab-panel hidden');
  const secSec = add(tabApp, 'div', 'settings-secondary-upload-section');
  add(secSec, 'select', 'settings-secondary-upload-mode', '', { value: 'immediate' });
  const secRow = add(secSec, 'div', 'settings-secondary-window-row', 'hidden');
  add(secRow, 'input', 'settings-secondary-window-start', '', { type: 'time', value: '01:00' });
  add(secRow, 'input', 'settings-secondary-window-end', '', { type: 'time', value: '07:00' });
  add(tabApp, 'select', 'settings-app-theme', '', { value: 'deep-space' });
  add(vs, 'button', 'btn-save-settings');

  const fetchImpl = async (url, opts = {}) => (onFetch && await onFetch(String(url), opts)) || { ok: true, status: 200, json: async () => ({ jobs: [], secondary_lane: null }) };
  const sb = {
    ...secMod, applyTheme() {}, cleanSeriesName: (s) => String(s || ''), formatBytes: String, formatConversionEstimate: () => '',
    fetchStats: async () => ({}), fetchSmartInboxSuggestions: async () => ({ suggestions: [] }), loadConversionRecommendations: async () => null,
    triggerQualityHintUpdates() {}, initFilmWizard() {}, initSeriesWizard() {}, initTagSettingsUI() {}, initTagsBatchUI() {},
    setupMaskedInput() {}, setMaskedInputValue() {}, validateAllMaskedFields: () => ({ valid: true, errors: [], changedFields: {} }),
    window: { fetch: fetchImpl, location: { reload() {} }, scrollTo() {}, addEventListener() {}, AppCapabilities: { capabilities: { open_local_folder: true } } },
    document: doc, fetch: fetchImpl, Headers: class Headers {}, AbortController, Event: class Event { constructor(t) { this.type = t; } },
    console: { log() {}, warn() {}, error: (...a) => errors.push(a.join(' ')) },
    alert: (m) => alerts.push(String(m)), confirm: (m) => { confirms.push(String(m)); return onConfirm ? Boolean(onConfirm(String(m))) : true; },
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(Number(ms) || 0, 5)), clearTimeout, setInterval: () => 1, clearInterval() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, URLSearchParams,
  };
  sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(rd('gui/static/app.js').replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, ''), sb);
  return { sb, doc, alerts, confirms, errors, run: (e) => vm.runInContext(e, sb) };
}

test('E2-AK1: Tab 3 secondary settings, window toggle, field map, snapshot isolation, load/save & Tab 1 Cloud jump', async () => {
  const html = rd('gui/static/index.html');
  const tab3 = html.slice(html.indexOf('id="settings-tab-appearance"'), html.indexOf('id="settings-tab-security"'));
  assert.ok(tab3.indexOf('id="settings-secondary-upload-section"') > 0 && tab3.indexOf('id="settings-secondary-upload-section"') < tab3.indexOf('Speicherplatz-Wächter für Arbeitsordner'));
  for (const re of [
    /Sekundäres Speicherziel \(Cloud- &amp; Backup-Uploads\)/,
    /value="immediate"[^>]*>Sofort im Hintergrund \(Standard\)</,
    /value="window"[^>]*>Im Zeitfenster \(z\. B\. Nachtbetrieb\)</,
    /value="after_primary"[^>]*>Nach Hauptwarteschlange</,
    /id="settings-secondary-window-row"[^>]*class="[^"]*\bhidden\b/,
    /type="time"[^>]*id="settings-secondary-window-start"/,
    /type="time"[^>]*id="settings-secondary-window-end"/,
    /Sanftes Fensterende/,
  ]) assert.match(tab3, re);

  const saved = {
    inbox_dir: '/in', outbox_dir: '/out', app_theme: 'deep-space',
    secondary_upload_mode: 'immediate', secondary_upload_window_start: '01:00', secondary_upload_window_end: '07:00', secondary_upload_paused: false,
    storage_targets: [{ id: 'nas', type: 'nas', name: 'NAS', root_path: '/media', enabled: true }, { id: 'pcloud', type: 'cloud', name: 'pCloud', rclone_remote: 'pcloud:', enabled: true }],
    import_sources: [], sync_categories: [], local_download_folders: [],
  };
  const posted = [];
  const env = await createAppEnv({
    onFetch: async (url, opts) => {
      if (url === '/api/settings' && (!opts.method || opts.method === 'GET')) return { ok: true, status: 200, json: async () => structuredClone(saved) };
      if (url === '/api/settings' && opts.method === 'POST') { const b = JSON.parse(opts.body); posted.push(b); Object.assign(saved, b); return { ok: true, status: 200, json: async () => ({ status: 'success' }) }; }
      return null;
    },
  });
  env.doc.dispatchEvent({ type: 'DOMContentLoaded' });
  await new Promise((r) => setTimeout(r, 15));
  await env.run('loadSettings()');

  assert.equal(env.doc.getElementById('settings-secondary-window-row').classList.contains('hidden'), true);
  const modeSel = env.doc.getElementById('settings-secondary-upload-mode');
  modeSel.value = 'window'; modeSel.dispatchEvent({ type: 'change' });
  assert.equal(env.doc.getElementById('settings-secondary-window-row').classList.contains('hidden'), false);
  env.doc.getElementById('settings-secondary-window-start').value = '22:30';
  env.doc.getElementById('settings-secondary-window-end').value = '06:30';

  // Theme quick-switch isolates savedSettingsSnapshot against unsaved secondary draft
  assert.equal(env.run('savedSettingsSnapshot.secondary_upload_mode'), 'immediate');
  posted.length = 0;
  const themeSel = env.doc.getElementById('settings-app-theme');
  themeSel.value = 'nordic-slate'; themeSel.dispatchEvent({ type: 'change' });
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual([posted.at(-1).app_theme, posted.at(-1).secondary_upload_mode], ['nordic-slate', 'immediate']);

  // SETTINGS_BACKEND_FIELD_MAP + focusSettingsField
  assert.deepEqual(Array.from(env.run('[SETTINGS_BACKEND_FIELD_MAP.secondary_upload_mode, SETTINGS_BACKEND_FIELD_MAP.secondary_upload_window_start, SETTINGS_BACKEND_FIELD_MAP.secondary_upload_window_end]')), [
    'settings-secondary-upload-mode', 'settings-secondary-window-start', 'settings-secondary-window-end',
  ]);
  env.run('focusSettingsField("secondary_upload_window_end")');
  assert.deepEqual([env.doc.getElementById('settings-tab-appearance').classList.contains('hidden'), env.doc.getElementById('settings-secondary-window-end').focused], [false, true]);

  // Explicit Save persists secondary_upload_* fields via POST /api/settings
  posted.length = 0;
  await env.doc.getElementById('btn-save-settings').clickAsync();
  assert.deepEqual([posted.at(-1).secondary_upload_mode, posted.at(-1).secondary_upload_window_start, posted.at(-1).secondary_upload_window_end, env.run('savedSettingsSnapshot.secondary_upload_mode')], ['window', '22:30', '06:30', 'window']);

  // Tab 1 Cloud card shows plain-text mode & 1-click jump to Tab 3 without reloading settings when already visible; NAS card does not
  let navSettingsClicks = 0;
  const navSettingsBtn = env.doc.getElementById('nav-settings-dashboard');
  navSettingsBtn.addEventListener('click', () => { navSettingsClicks += 1; });
  env.run('activateSettingsTab("tab-paths"); renderStorageTargets();');
  const cards = env.doc.getElementById('settings-storage-targets-container').children;
  assert.equal(cards.find((c) => c.dataset.targetKind === 'nas').querySelector('.mw-storage-secondary-hint'), null);
  const cloud = cards.find((c) => c.dataset.targetKind === 'cloud');
  assert.match(cloud.querySelector('.mw-storage-target-badge--cloud').textContent, /Sekundäres Speicherziel · Cloud via rclone/);
  assert.match(cloud.querySelector('.mw-storage-secondary-hint').textContent, /Sekundäres Speicherziel: Im Zeitfenster \(22:30–06:30 Uhr\)/);
  cloud.querySelector('[data-jump-secondary-settings="1"]').click();
  assert.deepEqual([navSettingsClicks, env.doc.getElementById('settings-tab-appearance').classList.contains('hidden'), env.doc.getElementById('settings-secondary-upload-mode').focused, env.alerts.length], [0, false, true, 0]);
  // When #view-settings is hidden (e.g. jump from Queue drawer), navSettings.click() IS triggered
  env.doc.getElementById('view-settings').classList.add('hidden');
  env.run('openSettingsSection("settings-secondary-upload-section")');
  assert.equal(navSettingsClicks, 1);
  env.doc.getElementById('view-settings').classList.remove('hidden');
});

test('E2-AK2: #queue-secondary-bar, single-card SECONDARY_JOB_STATUSES, pollQueue cleanup refresh & stripped-import vm safety', async () => {
  const posts = [];
  let cleanupForce = 0, pollStep = 0, failSecondaryPause = false;
  const polls = [
    {
      secondary_lane: { mode: 'window', window_start: '01:00', window_end: '07:00', paused: false, within_window: false, next_window_label: 'Ab 01:00 Uhr', waiting_count: 1, uploading_count: 1, auth_required_count: 1 },
      jobs: [
        { id: 'j-wait', name: 'Film Nacht', type: 'movie', status: 'waiting_secondary', progress: 65, message: 'Hauptspur fertig', secondary: { wait_reason: 'Wartet auf Zeitfenster ab 01:00 Uhr', can_upload_now: true, units_done: 0, units_total: 1 } },
        { id: 'j-up', name: 'Serie Aktiv', type: 'tv', status: 'uploading_secondary', progress: 80, message: 'Folge 2/3', secondary: { can_upload_now: false, units_done: 1, units_total: 3 } },
        { id: 'j-pausing', name: 'Serie Pause', type: 'tv', status: 'pausing_secondary', progress: 82, message: 'Pausiert nach aktuellem Schritt…', secondary: { units_done: 2, units_total: 4 } },
        { id: 'j-paused', name: 'Film Pausiert', type: 'movie', status: 'paused_secondary', progress: 65, message: 'Pausiert', secondary: { can_upload_now: true, units_done: 0, units_total: 1 } },
        { id: 'j-auth', name: 'Film Auth', type: 'movie', status: 'auth_required', progress: 65, message: 'Anmeldung erforderlich (pCloud)', secondary: { can_retry_secondary_only: true, units_done: 0, units_total: 1 } },
        { id: 'j-err', name: 'Film Retry Only', type: 'movie', status: 'error', progress: 70, message: 'Upload fehlgeschlagen', secondary: { can_retry_secondary_only: true, units_done: 0, units_total: 1 } },
      ],
    },
    {
      secondary_lane: { mode: 'window', window_start: '01:00', window_end: '07:00', paused: false, within_window: true, next_window_label: 'Aktiv bis 07:00 Uhr', waiting_count: 0, uploading_count: 0, auth_required_count: 0 },
      jobs: [{ id: 'j-up', name: 'Serie Aktiv', type: 'tv', status: 'done', progress: 100, message: 'Abgeschlossen' }],
    },
  ];
  const env = await createAppEnv({
    onConfirm: () => false,
    onFetch: async (url, opts) => {
      if (url === '/api/queue') return { ok: true, status: 200, json: async () => polls[Math.min(pollStep, polls.length - 1)] };
      if (url === '/api/queue/secondary-pause' && failSecondaryPause) return { ok: false, status: 500, json: async () => ({ message: 'Speicherfehler' }) };
      if (url.startsWith('/api/queue/')) { posts.push({ url, body: JSON.parse(opts.body || '{}') }); return { ok: true, status: 200, json: async () => ({ status: 'success' }) }; }
      return null;
    },
  });
  env.sb.refreshCleanupSuggestion = (o) => { if (o?.force) cleanupForce += 1; };

  await env.run('pollQueue()');
  const bar = env.doc.getElementById('queue-secondary-bar');
  assert.equal(bar.classList.contains('hidden'), false);
  assert.match(bar.textContent, /Sekundäres Speicherziel: Im Zeitfenster \(01:00–07:00 Uhr\)[\s\S]*1 wartend/);

  env.run('currentSettings = { secondary_upload_mode: "window", secondary_upload_window_start: "01:00", secondary_upload_window_end: "07:00", secondary_upload_paused: false, storage_targets: [{ id: "pcloud", type: "cloud", name: "pCloud", rclone_remote: "pcloud:", enabled: true }], sync_categories: [], import_sources: [], local_download_folders: [] }; renderStorageTargets();');
  await bar.querySelector('#btn-queue-secondary-toggle-pause').clickAsync();
  assert.deepEqual(posts.at(-1), { url: '/api/queue/secondary-pause', body: { paused: true } });
  assert.match(env.doc.querySelector('.mw-storage-secondary-hint-text').textContent, /· pausiert$/);
  await bar.querySelector('#btn-queue-secondary-upload-all').clickAsync();
  assert.deepEqual(posts.at(-1), { url: '/api/queue/upload-now', body: { all_waiting: true } });
  failSecondaryPause = true;
  await bar.querySelector('#btn-queue-secondary-toggle-pause').clickAsync();
  assert.match(bar.innerHTML, /Speicherfehler/);
  assert.equal(env.alerts.length, 0);
  failSecondaryPause = false;

  // "Alle jetzt starten" disabled when only paused_secondary or already force_immediate jobs exist
  env.run('renderQueue([{ id: "p1", name: "Nur Pausiert", status: "paused_secondary", secondary: { can_upload_now: true } }], { mode: "window", window_start: "01:00", window_end: "07:00", paused: false, waiting_count: 0, uploading_count: 0, auth_required_count: 0 })');
  assert.equal(bar.querySelector('#btn-queue-secondary-upload-all').disabled, true);
  env.run('renderQueue([{ id: "f1", name: "Schon Sofort", status: "waiting_secondary", secondary: { force_immediate: true, can_upload_now: false } }], { mode: "window", window_start: "01:00", window_end: "07:00", paused: false, waiting_count: 1, uploading_count: 0, auth_required_count: 0 })');
  assert.equal(bar.querySelector('#btn-queue-secondary-upload-all').disabled, true);
  await env.run('pollQueue()');

  const cards = env.doc.getElementById('queue-list').children;
  assert.equal(cards.length, 6);
  const byName = (n) => cards.find((c) => c.innerHTML.includes(n));
  assert.match(byName('Film Nacht').innerHTML, /Hauptspur fertig[\s\S]*Wartet auf Zeitfenster ab 01:00 Uhr/);
  assert.match(byName('Serie Aktiv').innerHTML, /Sekundäres Speicherziel: 1\/3 Einheiten/);
  assert.match(byName('Serie Pause').innerHTML, /Pausiert nach aktuellem Schritt…/);
  assert.ok(byName('Film Pausiert').querySelector('.queue-upload-now-btn'));
  assert.match(byName('Film Auth').innerHTML, /Anmeldung erforderlich/);
  assert.match(byName('Film Auth').querySelector('.queue-retry-btn').textContent, /Upload wiederholen/);
  assert.match(byName('Film Retry Only').querySelector('.queue-retry-btn').textContent, /Upload wiederholen/);

  await byName('Film Nacht').querySelector('.queue-upload-now-btn').clickAsync();
  assert.deepEqual(posts.at(-1), { url: '/api/queue/upload-now', body: { task_id: 'j-wait' } });

  env.confirms.length = 0;
  await byName('Film Nacht').querySelector('.queue-cancel-btn').clickAsync();
  assert.equal(env.confirms.length, 0);
  await byName('Serie Aktiv').querySelector('.queue-cancel-btn').clickAsync();
  assert.equal(env.confirms.length, 1);

  assert.equal(env.run('isQueueJobActive("uploading_secondary")'), false);
  pollStep = 1;
  await env.run('pollQueue()');
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(cleanupForce, 1);

  // Stripped-import vm.runInContext safety (incl. paused fallback hint)
  const stripped = await createAppEnv({ withSecondary: false });
  stripped.run('currentSettings = { sync_categories: [], storage_targets: [{ id: "pcloud", type: "cloud", name: "pCloud", rclone_remote: "pcloud:", enabled: true }], import_sources: [], local_download_folders: [], secondary_upload_mode: "window", secondary_upload_window_start: "01:00", secondary_upload_window_end: "07:00", secondary_upload_paused: true };');
  assert.doesNotThrow(() => stripped.run(`renderQueue(${JSON.stringify(polls[0].jobs)}, ${JSON.stringify(polls[0].secondary_lane)})`));
  assert.doesNotThrow(() => stripped.run('applySettingsToForm({ sync_categories: [], storage_targets: [], import_sources: [], local_download_folders: [], secondary_upload_mode: "window" })'));
  stripped.run('renderStorageTargets();');
  assert.match(stripped.doc.querySelector('.mw-storage-secondary-hint-text').textContent, /Im Zeitfenster \(01:00–07:00 Uhr\) · pausiert/);
});

test('E2-AK3: Calm vs alert header/queue badge and calm non-interactive hints in Film & Series wizards', async () => {
  const env = await createAppEnv();
  const hb = env.doc.getElementById('header-queue-badge'), qb = env.doc.getElementById('queue-badge');

  env.run('renderQueue([{ id: "1", status: "waiting_secondary" }, { id: "2", status: "paused_secondary" }])');
  assert.deepEqual([hb.textContent, hb.classList.contains('mw-queue-badge-calm'), hb.classList.contains('mw-queue-badge-alert'), qb.classList.contains('mw-queue-badge-calm')], ['2', true, false, true]);
  env.run('renderQueue([{ id: "1", status: "waiting_secondary" }, { id: "2", status: "uploading_secondary" }])');
  assert.equal(hb.classList.contains('mw-queue-badge-calm'), false);
  for (const st of ['auth_required', 'error']) {
    env.run(`renderQueue([{ id: "1", status: "waiting_secondary" }, { id: "2", status: "${st}" }])`);
    assert.deepEqual([hb.classList.contains('mw-queue-badge-calm'), hb.classList.contains('mw-queue-badge-alert')], [false, true]);
  }

  const html = rd('gui/static/index.html');
  const modalSlice = html.slice(html.indexOf('<div id="modal-film-wizard"'));
  assert.equal(/\bstyle\s*=|inline-style-\d+/i.test(modalSlice), false);
  assert.match(modalSlice, /id="mw-wizard-secondary-upload-hint" class="mw-wizard-secondary-hint hidden" role="note"/);
  assert.equal(/\bstyle\s*=/i.test(rd('gui/static/js/film_wizard.js')), false);
  assert.equal(/\bstyle\s*=|nfo_ui\.js/i.test(rd('gui/static/js/series_wizard.js')), false);

  const prevDoc = globalThis.document;
  try {
    const { createFilmWizard } = await importStaticModule('js/film_wizard.js');
    const fd = createMiniDom({ autoCreate: false });
    globalThis.document = fd.doc;
    const fw = createFilmWizard({ document: fd.doc, fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }) });
    fw.open({ projectName: 'Film.mkv', autoSearch: false, options: { copy_to_pcloud: true }, secondaryUploadSettings: { secondary_upload_mode: 'window', secondary_upload_window_start: '01:00', secondary_upload_window_end: '07:00' } });
    const fh = fd.doc.getElementById('mw-wizard-secondary-upload-hint');
    assert.deepEqual([fh.getAttribute('role'), fh.classList.contains('hidden')], ['note', false]);
    assert.match(fh.textContent, /Sekundäres Speicherziel:.*01:00–07:00/);
    const fcb = fd.doc.getElementById('mw-wizard-option-copy-pcloud'); fcb.checked = false; fcb.dispatchEvent({ type: 'change' });
    assert.equal(fh.classList.contains('hidden'), true);

    const { createSeriesWizard } = await importStaticModule('js/series_wizard.js');
    const sd = createMiniDom({ autoCreate: false });
    const ov = sd.mk('div'); ov.id = 'modal-series-wizard'; sd.doc.body.appendChild(ov);
    globalThis.document = sd.doc;
    const sw = createSeriesWizard({ document: sd.doc, fetch: async () => ({ ok: true, status: 200, json: async () => ({ found: false, profiles: [] }) }) });
    await sw.open({ projectName: 'Dark', files: ['Dark.S01E01.mkv'], options: { copy_to_pcloud: true }, secondaryUploadSettings: { secondary_upload_mode: 'after_primary' } });
    const sh = sd.doc.getElementById('mw-sw-secondary-upload-hint');
    assert.deepEqual([sh.getAttribute('role'), sh.classList.contains('hidden')], ['note', false]);
    assert.match(sh.textContent, /Sekundäres Speicherziel: Nach Abschluss der Hauptwarteschlange/);
    const scb = sd.doc.getElementById('mw-sw-option-copy-pcloud'); scb.checked = false; scb.dispatchEvent({ type: 'change' });
    assert.equal(sh.classList.contains('hidden'), true);
    sw.destroy();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('E2-AK4: CSS invariants, zero alert/confirm in secondary_queue_ui.js, 5-theme WCAG AA, <=640px & forced-colors', () => {
  const css = rd('gui/static/style.css'), secCss = css.slice(css.indexOf('ROADMAP #38 E2:'));
  assert.ok(secCss.length > 200);
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color:\s*var\(--accent\)|\bcurrentColor\b/i.test(secCss), false);
  assert.match(secCss, /\.mw-queue-badge-calm[\s\S]*animation:\s*none/);
  assert.match(secCss, /@media\s*\(max-width:\s*640px\)[\s\S]*\.mw-queue-sec-actions/);
  const fc = secCss.slice(secCss.indexOf('@media (forced-colors: active)'));
  assert.ok(fc.length > 100 && !/rgba?\(|#[0-9a-f]{3,8}|var\(/i.test(fc));
  assert.equal(/\b(?:window\.)?(?:alert|confirm)\s*\(/i.test(rd('gui/static/js/secondary_queue_ui.js')), false);

  const norm = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media\s*\(\s*forced-colors\s*:\s*active\s*\)\s*\{[\s\S]*?\n\}/g, '');
  const rules = [...norm.matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({
    sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])),
  }));
  const pOf = (s, p, th) => { let f = null; for (const r of rules) if ((r.sels.includes(s) || r.sels.includes(`body.${th} ${s}`)) && r.decls[p] !== undefined) f = r.decls[p]; assert.ok(f !== null, `Missing ${s}.${p}`); return f; };
  const rv = (x, vs) => { let c = String(x || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vs[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (x, vs) => { const v = rv(x, vs).replace(/!important$/i, '').trim(), m = v.match(/^#([0-9a-f]{6})$/i) || v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i); assert.ok(m, `Bad: ${v}`); return m.length === 2 ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1) : [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1]; };
  const cmp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  for (const tn of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const th = `theme-${tn}`, vs = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const base = col('var(--bg-base)', vs), surf = cmp(col('var(--bg-surface)', vs), base), card = cmp(col('var(--bg-card)', vs), surf), inp = cmp(col('var(--bg-input)', vs), card), alBg = cmp(col('var(--warning-strong)', vs), card);
    for (const [sel, bg] of [
      ['.mw-secondary-settings-desc', surf], ['.mw-secondary-field-label', card], ['.mw-secondary-window-help', card], ['.mw-secondary-select', inp],
      ['.mw-storage-secondary-hint-text', surf], ['.mw-storage-secondary-jump', card], ['.mw-queue-sec-title', card], ['.mw-queue-sec-meta', card],
      ['.mw-queue-sec-link', surf], ['.mw-queue-sec-chip-paused', surf], ['.mw-queue-sec-chip-alert', alBg], ['.mw-queue-sec-error', alBg],
      ['.mw-queue-badge-calm', surf], ['.mw-queue-badge-alert', alBg], ['.mw-wizard-secondary-hint', surf],
    ]) assert.ok(cr(cmp(col(pOf(sel, 'color', th), vs), bg), bg) >= 4.5, `${th} ${sel} < 4.5`);
    for (const [sel, bg] of [['.mw-secondary-select:focus-visible', card], ['.mw-storage-secondary-jump:focus-visible', surf], ['.mw-queue-sec-btn:focus-visible', card], ['.mw-queue-sec-link:focus-visible', card]])
      assert.ok(cr(cmp(col(pOf(sel, 'outline', th).replace(/^\d+px\s+\w+\s+/, ''), vs), bg), bg) >= 3.0, `${th} ${sel} < 3.0`);
  }
});

test('E2-AK5: ?v=177 sync across all static files, 0 ?v=176/?v=175 & 0 Zweitspeicher leftovers, import & line budgets, API.md & ROADMAP.md', () => {
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 177);
  const html = rd('gui/static/index.html');
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.match(html, /href="utilities\.css\?v=1"/);
  for (const f of ['gui/static/app.js', 'gui/static/js/film_wizard.js', 'gui/static/js/nfo_editor.js', 'gui/static/js/nfo_ui.js', 'gui/static/js/series_wizard.js', 'gui/static/js/tags_batch_ui.js', 'gui/static/js/tags_manage_ui.js', 'gui/static/js/tags_modal_ui.js']) {
    assert.ok(rd(f).includes(`?v=${v}`), `Missing ?v=${v} in ${f}`);
  }
  assert.ok(rd('gui/static/js/nfo_ui.js').includes(`secondary_queue_ui.js?v=${v}`));
  assert.ok(rd('gui/static/js/series_wizard.js').includes(`secondary_queue_ui.js?v=${v}`));
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(ROOT, 'gui/static'))) {
    if (/\.(html|js|css)$/i.test(f)) {
      const src = fs.readFileSync(f, 'utf8');
      assert.equal(src.includes('?v=176') || src.includes('?v=175'), false, `Leftover ?v=176/?v=175 in ${f}`);
    }
  }
  for (const f of walk(path.join(ROOT, 'gui'))) {
    if (/\.(py|html|js|css)$/i.test(f)) {
      assert.equal(/zweitspeicher/i.test(fs.readFileSync(f, 'utf8')), false, `Leftover Zweitspeicher in ${f}`);
    }
  }
  const appImps = [...rd('gui/static/app.js').matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
  const filmImps = [...rd('gui/static/js/film_wizard.js').matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
  assert.deepEqual([appImps.length, appImps.every((m) => m[1] === v), filmImps.length, filmImps.every((m) => m[1] === v)], [12, true, 3, true]);
  assert.ok(rd('gui/static/js/nfo_editor.js').replace(/\n$/, '').split('\n').length <= 1073);
  const total7 = ['gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py', 'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py', 'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js']
    .reduce((s, f) => s + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(total7 <= 7105, `7-file budget exceeded: ${total7}`);

  const api = rd('API.md');
  for (const k of ['secondary_upload_mode', 'secondary_lane', '/api/queue/upload-now', '/api/queue/secondary-pause', 'Transfer-only-Retry']) assert.ok(api.includes(k), `API.md missing ${k}`);
  const rm = rd('ROADMAP.md');
  assert.match(rm, /\|\s*38\s*\|[^\n]*erledigt \(2027-01-01\)/);
  assert.match(rm.slice(rm.indexOf('## 38.'), rm.indexOf('## 39.')), /- \[x\] \*\*Status:\*\* erledigt \(2027-01-01, \?v=177\)/);
});
