import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeriesWizard } from '../../gui/static/js/series_wizard.js';
import { getStaticAssetVersion } from './_cache_version.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readRepo = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const VOID = new Set(['img', 'input', 'br', 'hr']), DEC = { quot: '"', '#039': "'", lt: '<', gt: '>', amp: '&' };
const dec = (s) => String(s || '').replace(/&(quot|#039|lt|gt|amp);/g, (_, k) => DEC[k]);
const jr = (d, s = 200) => Promise.resolve({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = (ms = 12) => new Promise((r) => setTimeout(r, ms));
const TMDB = 'https://image.tmdb.org/t/p/';
class MockFR { readAsDataURL(f) { queueMicrotask(() => { this.result = f._url || 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='; this.onload?.(); }); } }

function createMockDom() {
  const byId = new Map(), docLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const m1 = (el, sel) => Boolean(el && sel) && (sel.trim().match(/\[[^\]]+\]|[.#]?[^.#\[]+/g) || []).every((p) =>
    p[0] === '#' ? el.id === p.slice(1)
    : p[0] === '.' ? Boolean(el.classList?.contains(p.slice(1)))
    : p[0] === '[' ? (() => { const r = p.slice(1, -1), i = r.indexOf('='); return i >= 0 ? el.attributes?.[r.slice(0, i).trim()] === r.slice(i + 1).trim().replace(/^['"]|['"]$/g, '') : Object.hasOwn(el.attributes || {}, r.trim()); })()
    : el.tagName?.toLowerCase() === p.toLowerCase());
  const qAll = (r, sel) => {
    const cs = sel.split(',').map((s) => s.trim().split(/\s+/).filter(Boolean)), out = [];
    const walk = (n) => { for (const c of (n.children || [])) { if (cs.some((ps) => { if (!m1(c, ps.at(-1))) return false; let cur = c.parentNode; for (let i = ps.length - 2; i >= 0; i--) { while (cur && !m1(cur, ps[i])) cur = cur.parentNode; if (!cur) return false; cur = cur.parentNode; } return true; })) out.push(c); walk(c); } };
    walk(r); return out;
  };
  const parse = (r, html) => {
    r.children.length = 0; r._t = []; const st = [r], re = /<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi; let m;
    while ((m = re.exec(html || '')) !== null) {
      if (m[4] !== undefined) { st.at(-1)._t.push(dec(m[4])); continue; }
      const tag = m[2].toLowerCase(), a = m[3] || '';
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i--) if (st[i].tagName.toLowerCase() === tag) { st.length = i; break; } continue; }
      const el = mk(tag);
      for (const am of a.matchAll(/([a-z0-9\-:]+)(?:=(?:"([^"]*)"|'([^']*)'))?/gi)) {
        const k = am[1].toLowerCase(), v = dec(am[2] ?? am[3] ?? '');
        if (k === 'class') el.className = v; else if (k === 'id' || k === 'value') el[k] = v;
        else if (k === 'checked' || k === 'disabled') el[k] = true; else el.setAttribute(k, v);
      }
      st.at(-1).appendChild(el); if (!VOID.has(tag) && !/\/\s*$/.test(a)) st.push(el);
    }
    reg(r);
  };
  const mk = (tag = 'div') => {
    const cls = new Set(), ls = {}; let val = '';
    return {
      tagName: tag.toUpperCase(), id: '', children: [], parentNode: null, ownerDocument: doc, attributes: {}, checked: false, disabled: false, files: [], _t: [], _ls: ls,
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))) },
      get value() { return val; }, set value(v) { val = String(v ?? ''); },
      get textContent() { return [...this._t, ...this.children.map((c) => c.textContent)].join(''); }, set textContent(v) { this.children.length = 0; this._t = [String(v ?? '')]; },
      get innerHTML() { return this._h ?? this.textContent; }, set innerHTML(h) { this._h = String(h ?? ''); parse(this, this._h); },
      setAttribute(k, v) { this.attributes[k] = String(v ?? ''); if (k === 'id') { this.id = String(v ?? ''); byId.set(this.id, this); } if (k === 'class') this.className = String(v ?? ''); },
      getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; }, removeAttribute(k) { delete this.attributes[k]; },
      appendChild(ch) { ch.parentNode = this; this.children.push(ch); reg(ch); return ch; }, addEventListener(e, fn) { (ls[e] = ls[e] || []).push(fn); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target = e.target || this; e.preventDefault = e.preventDefault || (() => {}); e.stopPropagation = e.stopPropagation || (() => { e._s = true; }); for (let c = this; c && !e._s; c = c.parentNode) (c._ls[e.type] || []).forEach((fn) => fn(e)); },
      click() { this.dispatchEvent({ type: 'click', target: this }); }, focus() { doc.activeElement = this; },
      closest(s) { for (let c = this; c; c = c.parentNode) if (m1(c, s)) return c; return null; },
      querySelector(s) { return qAll(this, s)[0] || null; }, querySelectorAll(s) { return qAll(this, s); },
    };
  };
  const doc = { activeElement: null, createElement: mk, getElementById: (id) => byId.get(id) || null, addEventListener: (e, fn) => { (docLs[e] = docLs[e] || []).push(fn); }, removeEventListener: (e, fn) => { if (docLs[e]) docLs[e] = docLs[e].filter((f) => f !== fn); } };
  const ov = mk('div'); ov.id = 'modal-series-wizard'; ov.className = 'mw-modal-overlay mw-wizard-overlay hidden'; byId.set(ov.id, ov);
  return { doc, $: (id) => doc.getElementById(id) };
}

function makeBaseFetch(cfg, extra) {
  return (url, opts) => {
    const u = String(url), b = opts?.body ? JSON.parse(opts.body) : null;
    cfg.calls?.push({ url: u, body: b, signal: opts?.signal });
    const hit = extra?.(u, b, opts); if (hit !== undefined) return hit;
    if (u.includes('/series/detect')) return jr(cfg.detect);
    if (u.includes('/metadata/fetch')) return jr({ provider_order: [cfg.prov], providers: { [cfg.prov]: { provider: cfg.prov, show_id: cfg.id, status: 'ok', fields: { title: cfg.name, year: '2020', plot: '', fsk: '12', genres: ['Doku'] } } } });
    if (u.includes('/fetch-episodes')) return jr(Object.fromEntries(cfg.files.map((_, i) => [String(i + 1), { title: `Folge ${i + 1}`, season: 1, episode: i + 1 }])));
    if (u.includes('/match-episodes')) return jr({ matches: Object.fromEntries(cfg.files.map((f, i) => [f, String(i + 1)])) });
    if (u.includes('/preview_process')) return jr({ destination: `NAS: /Serien/${cfg.name}/Staffel 1`, renames: cfg.files.map((f, i) => ({ old: f, new: `${cfg.name} - S01E0${i + 1}.mkv` })), subs: [], junk: [] });
    return jr({ profiles: [], duplicate: null, success: true });
  };
}

test('E3-AK1: Step 4 artwork tabs, "keep", multi-backdrop <=10, upload, "none", prefetch & TMDb/TVDB attribution', async () => {
  const { doc, $ } = createMockDom(), calls = [], files = ['Dark.S01E01.mkv', 'Dark.S01E02.mkv'];
  const backdrops = Array.from({ length: 11 }, (_, i) => ({ url: `${TMDB}original/bd${i}.jpg`, thumb_url: `${TMDB}w300/bd${i}.jpg`, width: 1920, height: 1080, source: 'tmdb' }));
  const wiz = createSeriesWizard({
    document: doc, FileReader: MockFR,
    fetch: makeBaseFetch(
      { calls, prov: 'tvdb', id: '81189', name: 'Dark', files, detect: { found: true, provider: 'tvdb', show_id: '81189', show_name: 'Dark', existing_artwork: { poster: 'poster.jpg', backdrop: 'fanart.jpg', backdrop_count: 2, logo: null } } },
      (u, b) => u.includes('/artwork/candidates') ? jr({ tmdb_id: '70523', tvdb_id: '81189', has_video_scenes: true, scene_offset: b?.scene_offset || 0, posters: [{ url: 'https://artworks.thetvdb.com/banners/posters/1.jpg', thumb_url: 'https://artworks.thetvdb.com/banners/posters/1_t.jpg', source: 'tvdb', width: 680, height: 1000 }], backdrops, logos: [{ staged_id: 'st-l', thumb_url: '/api/artwork/staged/st-l', source_label: 'Sender' }] }) : undefined,
    ),
  });
  await wiz.open({ groupName: 'Dark', groupFiles: files, mediaSubtype: 'doku_series' });
  wiz.goToStep(4); await tick(25);
  const ac = calls.find((c) => c.url === '/api/artwork/candidates'), pLen = () => calls.filter((c) => c.url === '/api/preview_process').length;
  assert.deepStrictEqual([ac.body.media_type, ac.body.project, ac.body.files, pLen(), Boolean(ac.signal && 'aborted' in ac.signal)], ['doku_series', '', ['Dark.S01E01.mkv'], 1, true]);
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides, { poster: { mode: 'keep' }, backdrop: { mode: 'keep' }, logo: { mode: 'staged', id: 'st-l' }, season_posters: { '1': { mode: 'auto' } } });
  assert.strictEqual($('mw-sw-artwork-shell').querySelectorAll('[role="tab"]').length, 5);
  assert.ok($('mw-sw-art-attribution').textContent.includes('TMDb') && $('mw-sw-art-attribution').textContent.includes('TheTVDB'));

  wiz.goToStep(5); await tick(); assert.strictEqual(pLen(), 1);
  wiz.goToStep(4); $('mw-sw-art-tab-backdrop').click();
  assert.strictEqual(doc.activeElement?.id, 'mw-sw-art-panel');
  $('mw-sw-art-tab-backdrop').dispatchEvent({ type: 'keydown', key: 'ArrowRight', target: $('mw-sw-art-tab-backdrop') });
  assert.strictEqual(doc.activeElement?.id, 'mw-sw-art-tab-logo');
  $('mw-sw-art-tab-backdrop').click();
  for (let i = 0; i < 11; i++) $('mw-sw-art-panel').querySelector(`[data-art-role="backdrop"][data-art-idx="${i}"]`).click();
  const bd = wiz.buildSeriesPayload().artwork_overrides.backdrop;
  assert.deepStrictEqual([bd.mode, bd.items.length, bd.items[0].url, bd.items[9].url], ['multi', 10, `${TMDB}original/bd0.jpg`, `${TMDB}original/bd9.jpg`]);
  assert.ok($('mw-sw-art-panel').textContent.includes('Maximal 10 Hintergrundbilder'));

  $('mw-sw-art-tab-poster').click(); $('mw-sw-artwork-shell').querySelector('[data-art-action="next-scene"]').click(); await tick();
  assert.strictEqual(calls.filter((c) => c.url === '/api/artwork/candidates').at(-1).body.scene_offset, 1);
  const fireUp = (f) => { const inp = $('mw-sw-artwork-shell').querySelector('.mw-sw-art-upload-input'); inp.files = [f]; inp.dispatchEvent({ type: 'change', target: inp }); };
  fireUp({ name: 'big.jpg', type: 'image/jpeg', size: 16 * 1024 * 1024 }); await tick();
  assert.ok($('mw-sw-art-panel').textContent.includes('15 MB'));
  fireUp({ name: 'spoof.jpg', type: 'image/jpeg', size: 64, _url: 'data:image/jpeg;base64,ZmFrZQ==' }); await tick();
  assert.ok($('mw-sw-art-panel').textContent.includes('Ungültige Bilddatei'));
  fireUp({ name: 'c.webp', type: 'image/webp', size: 1024, _url: 'data:image/webp;base64,UklGRgAAAABXRUJQ' }); await tick();
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.poster, { mode: 'upload', data_url: 'data:image/webp;base64,UklGRgAAAABXRUJQ' });
  $('mw-sw-art-tab-logo').click(); $('mw-sw-artwork-shell').querySelector('[data-art-action="none"]').click();
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.logo, { mode: 'none' });

  wiz.goToStep(5); await tick();
  assert.deepStrictEqual([pLen(), calls.filter((c) => c.url === '/api/preview_process')[1].body.artwork_overrides.backdrop.mode], [2, 'multi']);
  wiz.destroy();
});

test('E3-AK2: Folgen-Bilder (16:9) lazy, max-2 concurrency, scene cycle, upload, reset, bulk switch, r.file keys, summary & abort', async () => {
  const { doc, $ } = createMockDom(), epCalls = [], files = [1, 2, 3, 4, 5].map((n) => `sub/S01E0${n}.mkv`);
  let inFlight = 0, maxInFlight = 0, processBody = null;
  const wiz = createSeriesWizard({
    document: doc, FileReader: MockFR,
    fetch: makeBaseFetch(
      { prov: 'tmdb_tv', id: '100', name: 'Planet Erde', files, detect: { found: true, provider: 'tmdb_tv', show_id: '100', show_name: 'Planet Erde' } },
      (u, b) => {
        if (u.includes('/artwork/candidates')) return jr({ posters: [], backdrops: [], logos: [] });
        if (u.includes('/process')) { processBody = b; return jr({ status: 'started', task_id: 't-e3' }); }
        if (!u.includes('/episode-thumbs')) return undefined;
        epCalls.push(b); inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
        const it = b.items[0], off = it.scene_offset || 0, n = it.episode, sid = `st-${n}-${off}`;
        return new Promise((r) => setTimeout(() => {
          inFlight--;
          const item = (!it.force_scene && n <= 2)
            ? { file: it.file, season: 1, episode: n, source: 'online', online_url: `${TMDB}original/s${n}.jpg`, url: `${TMDB}original/s${n}.jpg`, thumb_url: `${TMDB}w300/s${n}.jpg`, nas_exists: n === 1, scene_offset: 0 }
            : { file: it.file, season: 1, episode: n, source: 'video_scene', staged_id: sid, url: `/api/artwork/staged/${sid}`, thumb_url: `/api/artwork/staged/${sid}`, override: { mode: 'staged', id: sid }, nas_exists: false, scene_offset: off };
          r({ ok: true, status: 200, json: async () => ({ status: 'ok', items: [item] }) });
        }, 10));
      },
    ),
  });
  await wiz.open({ projectName: 'Planet Erde', files });
  $('mw-sw-ep-tbody').querySelectorAll('.mw-sw-skip-btn')[4].click();
  wiz.goToStep(4); await tick(20);
  assert.deepStrictEqual([epCalls.length, $('mw-sw-art-attribution').classList.contains('hidden')], [0, true]);

  $('mw-sw-art-tab-episodes').click(); await tick(80);
  assert.deepStrictEqual([epCalls.length, maxInFlight], [4, 2]);
  const pTxt = $('mw-sw-art-panel').textContent;
  assert.ok(pTxt.includes('Bereits auf NAS') && pTxt.includes('TMDb') && pTxt.includes('Video-Szene'));
  assert.deepStrictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['sub/S01E01.mkv'], { mode: 'keep' });

  const seen = [];
  for (let i = 0; i < 5; i++) { epCalls.length = 0; $('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-next-btn[data-file="sub/S01E03.mkv"]').click(); await tick(25); seen.push(epCalls[0].scene_offset); assert.strictEqual(epCalls[0].force_scene, true); }
  assert.deepStrictEqual(seen, [1, 2, 3, 4, 0]);

  const epUp = $('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-upload-input[data-file="sub/S01E04.mkv"]');
  epUp.files = [{ name: 'ep4.png', type: 'image/png', size: 512, _url: 'data:image/png;base64,iVBORw0KGgo=' }];
  epUp.dispatchEvent({ type: 'change', target: epUp }); await tick();
  assert.deepStrictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['sub/S01E04.mkv'], { mode: 'upload', data_url: 'data:image/png;base64,iVBORw0KGgo=' });
  assert.ok($('mw-sw-art-panel').textContent.includes('Eigener Upload'));

  epCalls.length = 0; $('mw-sw-ep-thumbs-next-all').click(); await tick(40);
  assert.deepStrictEqual([epCalls.map((c) => c.items[0].file), epCalls[0].scene_offset], [['sub/S01E03.mkv'], 1]);
  $('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-reset-btn[data-file="sub/S01E03.mkv"]').click();
  assert.deepStrictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['sub/S01E03.mkv'], { mode: 'staged', id: 'st-3-0' });

  wiz.goToStep(5); await tick(25);
  assert.strictEqual($('mw-sw-ep-thumbs-summary').textContent, 'Folgen-Bilder: 2 vorhanden/Online · 1 Video-Szene · 1 angepasst');
  $('mw-sw-btn-execute').click(); await tick(25);
  assert.deepStrictEqual(Object.keys(processBody.episode_artwork_overrides).sort(), Object.keys(processBody.mappings).sort());
  assert.strictEqual(processBody.episode_artwork_overrides['sub/S01E05.mkv'], undefined);

  let epAborted = false, artAborted = false;
  const wiz2 = createSeriesWizard({ document: doc, fetch: (u, o) => (String(u).includes('/series/detect') ? jr({ found: true, provider: 'manual', show_id: 'manual', show_name: 'Abort' }) : String(u).includes('/artwork/candidates') ? (o?.signal?.addEventListener('abort', () => { artAborted = true; }), new Promise(() => {})) : String(u).includes('/episode-thumbs') ? (o?.signal?.addEventListener('abort', () => { epAborted = true; }), new Promise(() => {})) : jr({ profiles: [] })) });
  await wiz2.open({ projectName: 'Abort', files: ['S01E01.mkv'] });
  wiz2.goToStep(4); $('mw-sw-art-tab-episodes').click(); await tick(10); wiz2.close();
  assert.deepStrictEqual([artAborted, epAborted], [true, true]); wiz.destroy(); wiz2.destroy();
});

test('E3-AK3 & E3-AK4: 5-theme WCAG AA (>=4.5:1 / >=3.0:1), <640px CSS, CSS invariants, ?v=158 sync, ROADMAP #93/#123 & graphify labels', () => {
  const css = readRepo('gui/static/style.css'), html = readRepo('gui/static/index.html'), appJs = readRepo('gui/static/app.js');
  const filmJs = readRepo('gui/static/js/film_wizard.js'), nfoJs = readRepo('gui/static/js/nfo_editor.js'), swJs = readRepo('gui/static/js/series_wizard.js');
  assert.strictEqual(/\bin\s+oklch\b|color-mix\s*\(/i.test(css.slice(css.indexOf('ROADMAP #112 E2:'))), false);
  assert.strictEqual(/color:\s*var\(--accent\)/i.test(css.slice(css.indexOf('ROADMAP #116 E2:'))), false);
  assert.match(css, /@media\s*\(max-width:\s*640px\)[\s\S]*\.mw-sw-ep-table[\s\S]*\.mw-sw-ep-thumbs-grid/);

  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({ sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])) }));
  const pOf = (s, p, th) => { let f = null; for (const r of rules) if ((r.sels.includes(s) || r.sels.includes(`body.${th} ${s}`)) && r.decls[p] !== undefined) f = r.decls[p]; assert.ok(f !== null, `Missing ${s}.${p}`); return f; };
  const rv = (x, vs) => { let c = String(x || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vs[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (x, vs) => { const v = rv(x, vs).replace(/!important$/i, '').trim(), m = v.match(/^#([0-9a-f]{6})$/i) || v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i); assert.ok(m, `Bad: ${v}`); return m.length === 2 ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1) : [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1]; };
  const cmp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  assert.strictEqual(/\bstyle\s*=/i.test(swJs), false);
  const swCss = css.slice(css.indexOf('ROADMAP #93 Stufe 2'));
  assert.strictEqual(/\bcurrentColor\b/i.test(swCss), false);
  const sw = (s) => s.split(' ').map((x) => `.mw-sw-${x}`);
  const surfSels = [...sw('confirm-bar info-banner fasttrack-banner search-name inline-field ep-status filename details-summary inline-error inline-ok art-role-hint art-attribution ep-thumbs-meta ep-thumb-placeholder warning-box mismatch-box diff-title codec-hint'), '.mw-sw-ep-row.is-skipped .mw-sw-filename'];
  const cardSels = [...sw('pair-hint chip chip-muted art-tab art-season-btn art-tile art-dims ep-thumb-card ep-thumb-title diff-col-head diff-list ovr-plot-label'), '.mw-sw-ep-table thead th', '.mw-sw-override-grid label'];
  const actSels = sw('art-tab.active art-action-btn.is-active art-season-btn.is-active art-order-badge');

  for (const tn of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const th = `theme-${tn}`, vs = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const base = col('var(--bg-base)', vs), surf = cmp(col('var(--bg-surface)', vs), base), card = cmp(col('var(--bg-card)', vs), surf), nestedCard = cmp(col('var(--bg-card)', vs), card), actBg = cmp(col('var(--artwork-active-bg)', vs), surf);
    for (const [list, bg] of [[surfSels, surf], [cardSels, card], [sw('chip chip-muted'), nestedCard], [actSels, actBg]])
      for (const sel of list) assert.ok(cr(cmp(col(pOf(sel, 'color', th), vs), bg), bg) >= 4.5, `${th} ${sel} < 4.5`);
    for (const [sel, bg] of [['.mw-sw-stepper .mw-wizard-step:focus-visible', surf], ['.mw-sw-ep-table-wrap:focus-visible', surf], ['.mw-sw-art-tab:focus-visible', surf], ['.mw-sw-art-season-btn:focus-visible', surf], ['.mw-sw-art-panel:focus-visible', surf], ['.mw-sw-art-upload-label:focus-within', surf], ['.mw-sw-art-tile:focus-visible', card], ['.mw-sw-ep-thumb-next-btn:focus-visible', card], ['.mw-sw-chip-warn:focus-visible', card]])
      assert.ok(cr(cmp(col(pOf(sel, 'outline', th).replace(/^\d+px\s+\w+\s+/, ''), vs), bg), bg) >= 3.0, `${th} ${sel} < 3.0`);
  }

  const v = getStaticAssetVersion();
  const imp = (src, re) => [...src.matchAll(re)].map((m) => m[1]);
  const appImps = imp(appJs, /from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g), filmImps = imp(filmJs, /from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g), swImps = imp(swJs, /from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g);
  assert.match(html, new RegExp(`style\\.css\\?v=${v}`)); assert.match(html, new RegExp(`app\\.js\\?v=${v}`));
  assert.deepStrictEqual([appImps.length, appImps.every((ver) => ver === v), filmImps.length, filmImps.every((ver) => ver === v), swImps.every((ver) => ver === v)], [12, true, 3, true, true]);
  assert.match(nfoJs, new RegExp(`collections_ui\\.js\\?v=${v}`)); assert.ok(nfoJs.replace(/\n$/, '').split('\n').length <= 1073);
  assert.match(readRepo('gui/static/js/nfo_ui.js'), new RegExp(`series_wizard\\.js\\?v=${v}`)); assert.match(readRepo('tests/frontend/roadmap_117_118_e3_collections_split.test.js'), /importStaticModule\(['"]js\/collections_ui\.js['"]\)/);

  const rm = readRepo('ROADMAP.md'), r93 = rm.slice(rm.indexOf('## 93.'), rm.indexOf('## 94.')), r123 = rm.slice(rm.indexOf('## 123.'));
  assert.match(r93, /Stufe 2 Serien-Assistent \(Serien & Doku-Serien\) — Kette 1 erledigt/);
  assert.match(r93, /Kette 2[\s\S]*#context-series[\s\S]*#context-movie[\s\S]*#preview-modal-overlay[\s\S]*#46/);
  assert.match(r123, /## 123\. Staffel-Raster-Editor für Folgen-Bilder/); assert.match(r123, /- \[ \] \*\*Status:\*\* offen/);
  const lb = JSON.parse(readRepo('docs/graphify-community-labels.labels'));
  assert.deepStrictEqual([lb['Frontend Workflow Modals'], lb['Series Selection Frontend']], [['gui_static_js_series_wizard_js'], ['static_app_executeseriesworkflow']]);
});

test('R1-F5: Step 3 mapping/skip/override changes invalidate epThumbs & previewPrefetch, goToStep(4) reloads active episodes tab & clean_title uses NAS folder name', async () => {
  const { doc, $ } = createMockDom(), epCalls = [], previewCalls = [], files = ['Dark.S01E01.mkv', 'Dark.S01E02.mkv'];
  const wiz = createSeriesWizard({
    document: doc, FileReader: MockFR,
    fetch: makeBaseFetch(
      {
        prov: 'tmdb_tv', id: '70523', name: 'Dark', files,
        detect: {
          found: true, provider: 'tmdb_tv', show_id: '70523', show_name: 'Dark (2017)', folder_found: true,
          existing_nfo: { title: 'Dark', year: '2017', plot: 'Plot', fsk: '16', genres: ['Sci-Fi'] },
        },
      },
      (u, b) => {
        if (u.includes('/artwork/candidates')) return jr({ posters: [], backdrops: [], logos: [] });
        if (u.includes('/preview_process')) { previewCalls.push(b); return jr({ destination: 'NAS: /Serien/Dark (2017)/Staffel 1', renames: [], subs: [], junk: [] }); }
        if (!u.includes('/episode-thumbs')) return undefined;
        epCalls.push(b);
        const it = b.items[0];
        return jr({ status: 'ok', items: [{ file: it.file, season: it.season, episode: it.episode, source: 'online', online_url: `${TMDB}original/ep${it.episode}.jpg`, url: `${TMDB}original/ep${it.episode}.jpg`, thumb_url: `${TMDB}w300/ep${it.episode}.jpg`, nas_exists: false, scene_offset: 0 }] });
      },
    ),
  });
  await wiz.open({ projectName: 'Dark', files });
  wiz.goToStep(4); await tick(20);
  $('mw-sw-art-tab-episodes').click(); await tick(30);
  assert.strictEqual(epCalls[0].items[0].clean_title, 'Dark (2017) - S01E01 - Folge 1');
  assert.strictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['Dark.S01E01.mkv'].url, `${TMDB}original/ep1.jpg`);
  assert.strictEqual(previewCalls.length, 1);

  // Back to Step 3: reassign Dark.S01E01.mkv from episode 1 -> episode 2
  wiz.goToStep(3);
  const sel0 = $('mw-sw-ep-tbody').querySelectorAll('.mw-sw-ep-select')[0];
  sel0.value = '2'; sel0.dispatchEvent({ type: 'change', target: sel0 }); await tick(20);
  assert.strictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['Dark.S01E01.mkv'], undefined);
  assert.strictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['Dark.S01E02.mkv'].url, `${TMDB}original/ep2.jpg`);

  // Return to Step 4 with episodes tab still active -> auto-reloads only invalidated Dark.S01E01.mkv & invalidates previewPrefetch
  epCalls.length = 0;
  wiz.goToStep(4); await tick(30);
  assert.deepStrictEqual(epCalls.map((c) => [c.items[0].file, c.items[0].episode]), [['Dark.S01E01.mkv', 2]]);
  assert.strictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['Dark.S01E01.mkv'].url, `${TMDB}original/ep2.jpg`);
  assert.strictEqual(previewCalls.length, 2);

  // Override episode number in Step 3 also invalidates Dark.S01E01.mkv thumb
  wiz.goToStep(3);
  const ovrEp = $('mw-sw-ep-tbody').querySelectorAll('.mw-sw-ovr-episode')[0];
  ovrEp.value = '9'; ovrEp.dispatchEvent({ type: 'change', target: ovrEp });
  assert.strictEqual(wiz.buildSeriesPayload().episode_artwork_overrides['Dark.S01E01.mkv'], undefined);

  // Skip button invalidates Dark.S01E02.mkv thumb too
  $('mw-sw-ep-tbody').querySelectorAll('.mw-sw-skip-btn')[1].click();
  assert.strictEqual(wiz.getState().epThumbs.has('Dark.S01E02.mkv'), false);
  wiz.destroy();
});
