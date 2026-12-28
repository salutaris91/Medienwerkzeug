import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion } from './_cache_version.js';
import { setupMaskedInput, setMaskedInputValue, validateAllMaskedFields } from '../../gui/static/js/masked_input.js';
import { initTagSettingsUI, renderTagSettingsUI, updateTagEmbyImportVisibility, normalizeTagProfilesForSave, normalizeQuickTagsForSave } from '../../gui/static/js/tags_settings_ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);
const ok = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, statusText: 'OK', json: async () => data });

function mockDom(html = '') {
  const byId = new Map(), dLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const hit = (e, s) => !e || !(s = s.trim()) ? false : s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? Boolean(e.classList?.contains(s.slice(1))) : e.tagName?.toLowerCase() === s.toLowerCase();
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
      getAttribute: (k) => (at.has(k) ? at.get(k) : null), removeAttribute(k) { at.delete(k); if (k === 'disabled') el.disabled = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev, bubbles: true } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).slice().forEach((f) => f.call(el, e)); if (e.bubbles !== false && el.parentNode) el.parentNode.dispatchEvent(e); },
      click() { if (!el.disabled) { el.onclick?.({ type: 'click', target: el, preventDefault() {} }); el.dispatchEvent('click'); } },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; }, scrollIntoView() {},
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
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')); continue; }
      const t = m[2].toLowerCase();
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc;
      for (const am of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (am[1]) el.setAttribute(am[1], am[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body');
  const doc = { body, cookie: '', activeElement: null, createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; }, getElementById: (id) => byId.get(id) || null, querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), addEventListener: (ev, f) => { (dLs[ev] = dLs[ev] || []).push(f); }, fire: (ev) => (dLs[ev] || []).forEach((f) => f({ type: ev })) };
  body.ownerDocument = doc; if (html) parse(body, html); return doc;
}

function bootApp({ settings, embyResp, postResp }) {
  const html = readRepo('gui/static/index.html');
  const vs = html.slice(html.indexOf('<div id="view-settings"'), html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->'));
  const doc = mockDom(`<button id="nav-settings-dashboard" type="button">S</button>${vs}`);
  const reqs = [], alerts = [], noop = () => {};
  const sb = {
    addEventListener: noop, removeEventListener: noop, document: doc, console: { log: noop, warn: noop, error: noop },
    alert: (m) => alerts.push(String(m)), confirm: () => true, setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    AbortController, Headers, Event: class { constructor(t, o = {}) { this.type = t; this.bubbles = o.bubbles !== false; } },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    setupMaskedInput, setMaskedInputValue, validateAllMaskedFields,
    initTagSettingsUI, renderTagSettingsUI, updateTagEmbyImportVisibility, normalizeTagProfilesForSave, normalizeQuickTagsForSave,
    fetch: async (u, o = {}) => {
      const url = String(u), method = (o.method || 'GET').toUpperCase(), body = o.body ? JSON.parse(o.body) : null;
      reqs.push({ url, method, body });
      if (url.includes('capabilities')) return new Promise(() => {});
      if (url === '/api/auth/status') return ok({ auth_required: false, authenticated: true });
      if (url === '/api/settings' && method === 'GET') return ok(structuredClone(settings));
      if (url === '/api/settings' && method === 'POST') return postResp ? postResp(body) : (Object.assign(settings, body), ok({ status: 'success' }));
      if (url === '/api/emby/user-tag-profiles') return embyResp();
      return ok({});
    },
  };
  const raw = readRepo('gui/static/app.js');
  for (const m of raw.matchAll(/import\s*\{([\s\S]*?)\}\s*from/g)) for (const k of m[1].split(',').map((x) => x.trim()).filter(Boolean)) sb[k] ||= () => ({});
  sb.window = sb.globalThis = sb;
  const prev = globalThis.document; globalThis.document = doc;
  vm.runInNewContext(raw.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '') + '\nthis.__ex={loadSettings,activateSettingsTab,getCur:()=>currentSettings};', sb);
  doc.fire('DOMContentLoaded');
  return { doc, sb, reqs, alerts, cleanup: () => { globalThis.document = prev; } };
}

test('E1-AK5(a): 4 tabs, placement under #settings-emby-block, facade re-export & ?v=162 invariants', () => {
  const html = readRepo('gui/static/index.html'), app = readRepo('gui/static/app.js'), nfoUi = readRepo('gui/static/js/nfo_ui.js');
  const film = readRepo('gui/static/js/film_wizard.js'), sw = readRepo('gui/static/js/series_wizard.js'), nfo = readRepo('gui/static/js/nfo_editor.js');
  const vs = html.slice(html.indexOf('<div id="view-settings"'), html.indexOf('<!-- Duplicate Compare & Upgrade Modal -->'));
  const doc = mockDom(vs);
  assert.deepEqual([doc.querySelectorAll('.settings-tab-btn').length, doc.querySelectorAll('.settings-tab-panel').length], [4, 4]);
  assert.ok(doc.getElementById('settings-tab-sync').querySelector('#settings-tag-profiles-block') && vs.indexOf('id="settings-emby-block"') < vs.indexOf('id="settings-tag-profiles-block"'));
  const imps = (s, re) => [...s.matchAll(re)].map((m) => m[1]);
  const v = getStaticAssetVersion();
  const aI = imps(app, /from\s+['"](\.\/js\/[^'"]+)['"]/g), fI = imps(film, /from\s+['"](\.\/[^'"]+)['"]/g), sI = imps(sw, /from\s+['"](\.\/[^'"]+)['"]/g);
  assert.deepEqual([aI.length, fI.length, aI.every((i) => i.endsWith(`?v=${v}`)), fI.every((i) => i.endsWith(`?v=${v}`)), sI.every((i) => i.endsWith(`?v=${v}`))], [12, 3, true, true, true]);
  assert.match(nfoUi, new RegExp(`tags_settings_ui\\.js\\?v=${v}`)); assert.match(nfoUi, new RegExp(`series_wizard\\.js\\?v=${v}`)); assert.match(nfo, new RegExp(`collections_ui\\.js\\?v=${v}`));
  assert.ok(nfo.replace(/\n$/, '').split('\n').length <= 1073);
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`)); assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
});

test('E1-AK5(b): CRUD profiles & quick tags, Emby import Blacklist guard, save-bar, discard & theme snapshot isolation', async () => {
  let failOnce = null;
  const base = { inbox_dir: '/media/in', outbox_dir: '/media/out', app_theme: 'deep-space', media_server: 'emby', emby_enabled: true, emby_url: 'http://192.168.178.10:8096', import_sources: [], sync_categories: [], local_download_folders: [], storage_targets: [{ id: 'nas', type: 'nas', name: 'NAS', root_path: '/media', enabled: true }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: ['weihnachten'] };
  const env = bootApp({
    settings: structuredClone(base),
    embyResp: () => ok({ status: 'success', profiles: [{ emby_user_id: 'u1', name: 'Maya', max_fsk: 12, whitelist_mode: true, tags: ['kind-maya'] }, { emby_user_id: 'u2', name: 'BL', max_fsk: null, whitelist_mode: false, tags: [], blacklist_warning: 'Blacklist-Modus: blockiert.' }] }),
    postResp: (b) => failOnce ? ((r) => { failOnce = null; return r; })(failOnce) : (Object.assign(base, b), ok({ status: 'success' })),
  });
  try {
    const $ = (id) => env.doc.getElementById(id);
    await env.sb.__ex.loadSettings(); await flush();
    assert.equal($('btn-settings-tag-emby-import').classList.contains('hidden'), false);
    $('settings-emby-enabled').checked = false; $('settings-emby-enabled').dispatchEvent({ type: 'change', bubbles: true });
    assert.equal($('btn-settings-tag-emby-import').classList.contains('hidden'), true);
    $('btn-discard-settings').click();

    $('btn-settings-tag-emby-import').click(); await flush();
    assert.deepEqual([env.sb.__ex.getCur().tag_profiles.length, env.sb.__ex.getCur().tag_profiles[1].tag, $('settings-tag-emby-import-status').classList.contains('is-warning')], [2, 'kind-maya', true]);
    assert.match($('settings-tag-emby-import-status').textContent, /Blacklist-Modus/);

    $('settings-quick-tag-input').value = 'gast-ok, WEIHNACHTEN, <b>x</b>'; $('btn-settings-quick-tag-add').click();
    assert.deepEqual([[...env.sb.__ex.getCur().quick_tags], $('settings-quick-tags-list').querySelectorAll('b').length], [['weihnachten', 'gast-ok', '<b>x</b>'], 0]);

    $('settings-app-theme').value = 'nordic-slate'; $('settings-app-theme').dispatchEvent({ type: 'change', bubbles: true }); await flush();
    const tp = env.reqs.filter((r) => r.url === '/api/settings' && r.method === 'POST').at(-1);
    assert.deepEqual([tp.body.app_theme, tp.body.tag_profiles.length, tp.body.quick_tags, env.sb.__ex.getCur().tag_profiles.length, $('settings-save-bar').classList.contains('is-dirty')], ['nordic-slate', 1, ['weihnachten'], 2, true]);

    $('btn-discard-settings').click();
    assert.deepEqual([env.sb.__ex.getCur().tag_profiles.length, [...env.sb.__ex.getCur().quick_tags], $('settings-save-bar').classList.contains('is-dirty')], [1, ['weihnachten'], false]);

    $('btn-settings-tag-profile-add').click();
    const ni = env.doc.querySelectorAll('.mw-tag-profile-name-input'), ti = env.doc.querySelectorAll('.mw-tag-profile-tag-input'), fsel = env.doc.querySelectorAll('.mw-tag-profile-fsk-select');
    ni[1].value = 'Gast'; ni[1].dispatchEvent({ type: 'input', bubbles: true }); ti[1].value = 'gast-tag'; ti[1].dispatchEvent({ type: 'input', bubbles: true }); fsel[1].value = '16'; fsel[1].dispatchEvent({ type: 'change', bubbles: true });
    env.sb.__ex.activateSettingsTab('tab-paths'); failOnce = ok({ error: 'Ungültiges Profil', field: 'tag_profiles' }, 400);
    $('btn-save-settings').click(); await flush();
    assert.equal($('settings-tab-sync').classList.contains('hidden'), false);
    $('btn-save-settings').click(); await flush();
    const sp = env.reqs.filter((r) => r.url === '/api/settings' && r.method === 'POST').at(-1);
    assert.deepEqual([sp.body.tag_profiles.length, sp.body.tag_profiles[1].tag, sp.body.tag_profiles[1].max_fsk, env.alerts.length], [2, 'gast-tag', 16, 0]);
  } finally { env.cleanup(); }
});

test('E1-AK5(c): 5-theme WCAG-AA contrast (>=4.5:1 text, >=3.0:1 border), forced-colors & no forbidden CSS', () => {
  const css = readRepo('gui/static/style.css'), sec = css.slice(css.indexOf('ROADMAP #126 E1:'));
  assert.ok(sec.length > 0 && !/\bin\s+oklch\b|color-mix\s*\(|color:\s*var\(--accent\)/i.test(sec));
  assert.match(sec, /@media\s*\(forced-colors:\s*active\)[\s\S]*\.mw-tag-settings-block[\s\S]*\.mw-quick-tag-chip[\s\S]*\.mw-tag-import-status/);
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{[\s\S]*?\}\s*\}/g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({
    sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])),
  }));
  const resV = (raw, vars) => { let c = String(raw || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vars[k] ?? fb ?? '').trim()); return c.replace(/!important$/i, '').trim(); };
  const hex = (h) => { const s = h.replace('#', ''), f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
  const lum = (rgb) => rgb.map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const rootRaw = Object.assign({}, ...rules.filter((r) => r.sels.includes(':root')).map((r) => r.decls));
  const rootResolved = Object.fromEntries(Object.entries(rootRaw).map(([k, v]) => [k, resV(v, rootRaw)]));
  for (const tn of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const bodyDecl = Object.assign({}, ...['body', `body.theme-${tn}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const vars = Object.assign({}, rootResolved, bodyDecl);
    const surf = hex(resV('var(--bg-surface)', vars));
    for (const [k, bgV, fgV, bdV] of [['chip', '--tag-chip-bg', '--tag-chip-fg', '--tag-chip-border'], ['info', '--tag-status-info-bg', '--tag-status-info-fg', '--tag-status-info-border'], ['ok', '--tag-status-ok-bg', '--tag-status-ok-fg', '--tag-status-ok-border'], ['warn', '--tag-status-warn-bg', '--tag-status-warn-fg', '--tag-status-warn-border'], ['err', '--tag-status-err-bg', '--tag-status-err-fg', '--tag-status-err-border']]) {
      const bg = hex(resV(`var(${bgV})`, vars)), fg = hex(resV(`var(${fgV})`, vars)), bd = hex(resV(`var(${bdV})`, vars));
      assert.ok(cr(fg, bg) >= 4.5 && cr(bd, surf) >= 3.0 && cr(bd, bg) >= 3.0, `${tn} ${k}`);
    }
  }
});
