import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSeriesWizard } from '../../gui/static/js/series_wizard.js';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readRepo = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const VOID = new Set(['img', 'input', 'br', 'hr']), DEC = { quot: '"', '#039': "'", lt: '<', gt: '>', amp: '&' };
const dec = (s) => String(s || '').replace(/&(quot|#039|lt|gt|amp);/g, (_, k) => DEC[k]);
const jr = (d, s = 200) => Promise.resolve({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = (ms = 12) => new Promise((r) => setTimeout(r, ms));
const TMDB = 'https://image.tmdb.org/t/p/';
class MockFR { readAsDataURL(f) { queueMicrotask(() => { this.result = f._url || 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='; this.onload?.(); }); } }

function createMockDom({ withFilmModal = false } = {}) {
  const byId = new Map(), docLs = {}, focusCalls = [];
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
  let doc = null;
  const mk = (tag = 'div') => {
    const cls = new Set(), ls = {}; let val = '';
    return {
      tagName: tag.toUpperCase(), id: '', children: [], parentNode: null, get ownerDocument() { return doc; }, attributes: {}, checked: false, disabled: false, files: [], scrollTop: 0, style: {}, _t: [], _ls: ls,
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))) },
      get value() { return val; }, set value(v) { val = String(v ?? ''); },
      get textContent() { return [...this._t, ...this.children.map((c) => c.textContent)].join(''); }, set textContent(v) { this.children.length = 0; this._t = [String(v ?? '')]; },
      get innerHTML() { return this._h ?? this.textContent; }, set innerHTML(h) { this._h = String(h ?? ''); parse(this, this._h); },
      setAttribute(k, v) { this.attributes[k] = String(v ?? ''); if (k === 'id') { this.id = String(v ?? ''); byId.set(this.id, this); } if (k === 'class') this.className = String(v ?? ''); if (k === 'src') this.src = String(v ?? ''); },
      getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; }, removeAttribute(k) { delete this.attributes[k]; },
      appendChild(ch) { ch.parentNode = this; this.children.push(ch); reg(ch); return ch; }, addEventListener(e, fn) { (ls[e] = ls[e] || []).push(fn); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target = e.target || this; e.preventDefault = e.preventDefault || (() => {}); e.stopPropagation = e.stopPropagation || (() => { e._s = true; }); for (let c = this; c && !e._s; c = c.parentNode) (c._ls[e.type] || []).forEach((fn) => fn(e)); },
      click() { this.dispatchEvent({ type: 'click', target: this }); },
      focus(opts) { doc.activeElement = this; focusCalls.push({ id: this.id, opts }); },
      closest(s) { for (let c = this; c; c = c.parentNode) if (m1(c, s)) return c; return null; },
      querySelector(s) { return qAll(this, s)[0] || null; }, querySelectorAll(s) { return qAll(this, s); },
    };
  };
  const body = mk('body');
  doc = { body, activeElement: null, createElement: mk, getElementById: (id) => byId.get(id) || null, querySelectorAll: (s) => qAll(body, s), addEventListener: (e, fn) => { (docLs[e] = docLs[e] || []).push(fn); }, removeEventListener: (e, fn) => { if (docLs[e]) docLs[e] = docLs[e].filter((f) => f !== fn); } };
  const ov = mk('div'); ov.id = 'modal-series-wizard'; ov.className = 'mw-modal-overlay mw-wizard-overlay hidden'; body.appendChild(ov);
  if (withFilmModal) {
    const fm = mk('div'); fm.id = 'modal-film-wizard'; fm.className = 'mw-modal-overlay mw-wizard-overlay hidden'; body.appendChild(fm);
  }
  return { doc, $: (id) => doc.getElementById(id), focusCalls };
}

test('E4-AK1: #mw-wizard-header-switch-series-btn parity, Doku-Serie label, multi-queue hide, and lossless switch to Doku-Serie', async () => {
  const html = readRepo('gui/static/index.html');
  assert.ok(html.includes('id="mw-wizard-header-switch-series-btn"'), 'index.html missing header switch-series button');

  const { doc, $ } = createMockDom({ withFilmModal: true });
  const switched = [];
  const filmWiz = createFilmWizard({
    document: doc,
    fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
  });

  const hdrBtn = $('mw-wizard-header-switch-series-btn');
  assert.ok(hdrBtn, 'buildWizardDom missing #mw-wizard-header-switch-series-btn');

  filmWiz.open({
    mediaType: 'movie',
    projectName: 'Expedition.Tiefsee.Doku',
    query: 'Expedition Tiefsee',
    autoSearch: false,
    onSwitchToSeries: (proj, query, mediaType) => switched.push({ proj, query, mediaType }),
  });
  assert.strictEqual(hdrBtn.textContent, 'Als Serie fortfahren');
  assert.strictEqual(hdrBtn.classList.contains('hidden'), false);

  // Switch to Doku -> header button updates to "Als Doku-Serie fortfahren"
  $('mw-wizard-type-doku').click();
  assert.strictEqual(hdrBtn.textContent, 'Als Doku-Serie fortfahren');

  // Click header button -> passes "doku" as 3rd arg
  hdrBtn.click();
  assert.deepStrictEqual(switched, [{ proj: 'Expedition.Tiefsee.Doku', query: 'Expedition Tiefsee', mediaType: 'doku' }]);

  // Multi-film queue hides both switch-to-series buttons
  filmWiz.open({
    autoSearch: false,
    queue: [
      { projectName: 'Film1', query: 'Film 1', mediaType: 'movie' },
      { projectName: 'Film2', query: 'Film 2', mediaType: 'doku' },
    ],
  });
  assert.strictEqual(hdrBtn.classList.contains('hidden'), true);
  assert.strictEqual($('mw-wizard-switch-series-btn').classList.contains('hidden'), true);

  // app.js wires switchWizardProjectToSeries without leaking stale currentProjectIsDoku on movie switches
  const appJs = readRepo('gui/static/app.js');
  assert.match(appJs, /function switchWizardProjectToSeries\(projectName,\s*query,\s*sourceMediaType\)/);
  assert.match(appJs, /sourceMediaType\s*===\s*["']doku["'][\s\S]*?explicitSubtype\s*=\s*["']doku_series["'][\s\S]*?sourceMediaType\s*===\s*["']movie["'][\s\S]*?explicitSubtype\s*=\s*["']series["']/);
  assert.match(appJs, /isCurrentProjectDoku\s*=\s*!isGroup\s*&&\s*Boolean\(targetProject\)\s*&&\s*targetProject\s*===\s*currentProject\s*&&\s*currentProjectIsDoku/);
  assert.match(appJs, /matchedInboxItem\?\.is_doku/);
  assert.match(appJs, /effectiveMediaServer\s*=\s*domMediaServer\s*\|\|\s*settingsMediaServer\s*\|\|\s*["']emby["']/);
});

test('E4-AK2, E4-AK3 & E4-AK4: Live NAS preview tile, episode nas_preview_url + reset, no auto-scroll, sticky head, Seren-Poster & Staffel-Poster (Emby/Jellyfin/Plex/none)', async () => {
  const { doc, $, focusCalls } = createMockDom();
  const files = ['Dark.S01E01.mkv', 'Dark.S02E01.mkv'];
  const candCalls = [];
  const wiz = createSeriesWizard({
    document: doc,
    FileReader: MockFR,
    fetch: (url, opts) => {
      const u = String(url), b = opts?.body ? JSON.parse(opts.body) : null;
      if (u.includes('/series/detect')) {
        return jr({
          found: true, provider: 'tmdb_tv', show_id: '70523', show_name: 'Dark', folder_found: true,
          media_server: 'jellyfin', supports_season_posters: true,
          existing_artwork: { poster: 'poster.jpg', backdrop: null, backdrop_count: 0, logo: null, season_posters: { '1': 'season01-poster.jpg' } },
        });
      }
      if (u.includes('/metadata/fetch')) return jr({ provider_order: ['tmdb_tv'], providers: { tmdb_tv: { provider: 'tmdb_tv', show_id: '70523', status: 'ok', fields: { title: 'Dark', year: '2017', plot: '', fsk: '16', genres: ['Sci-Fi'] } } } });
      if (u.includes('/fetch-episodes')) return jr({ S01E01: { title: 'Geheimnisse', season: 1, episode: 1 }, S02E01: { title: 'Anfänge', season: 2, episode: 1 } });
      if (u.includes('/match-episodes')) return jr({ matches: { 'Dark.S01E01.mkv': 'S01E01', 'Dark.S02E01.mkv': 'S02E01' } });
      if (u.includes('/artwork/candidates')) {
        candCalls.push(b);
        return jr({
          media_server: 'jellyfin', supports_season_posters: true,
          posters: [], backdrops: [], logos: [],
          season_posters: b?.season === 2
            ? [{ url: `${TMDB}original/s2.jpg`, thumb_url: `${TMDB}w185/s2.jpg`, source: 'tmdb', season: 2, width: 680, height: 1000 }]
            : [],
        });
      }
      if (u.includes('/artwork/episode-thumbs')) {
        const it = b.items[0];
        if (it.force_scene) {
          return jr({ status: 'ok', items: [{ file: it.file, season: it.season, episode: it.episode, source: 'video_scene', staged_id: 'st-sc-0', url: '/api/artwork/staged/st-sc-0', thumb_url: '/api/artwork/staged/st-sc-0', nas_exists: true, scene_offset: 0 }] });
        }
        return jr({
          status: 'ok',
          items: [{
            file: it.file, season: it.season, episode: it.episode, source: 'none',
            nas_exists: it.season === 1,
            nas_preview_url: it.season === 1 ? '/api/series/existing-artwork?show_folder=Dark&role=episode_thumb&season=1&episode=1' : null,
            scene_offset: 0,
          }],
        });
      }
      if (u.includes('/preview_process')) {
        return jr({
          destination: 'NAS: /Serien/Dark', renames: [], subs: [], junk: [],
          series_existing_status: {
            exists_on_nas: true, nfo_exists: true,
            fields: { title: 'keep' },
            artwork: { poster: 'keep', season_posters: { '1': 'keep', '2': 'update' } },
          },
        });
      }
      return jr({ profiles: [], duplicate: null, success: true });
    },
  });

  await wiz.open({ projectName: 'Dark', files });
  wiz.goToStep(4); await tick(25);

  // E4-AK3: First tab clearly labeled "Serien-Poster (2:3)", sticky head wraps tabs & toolbar
  assert.strictEqual($('mw-sw-art-tab-poster').textContent, 'Serien-Poster (2:3)');
  assert.strictEqual($('mw-sw-art-tab-season_poster').textContent, 'Staffel-Poster (2:3)');
  const stickyHead = $('mw-sw-artwork-shell').querySelector('.mw-sw-art-sticky-head');
  assert.ok(stickyHead && stickyHead.querySelector('.mw-sw-art-tabs') && stickyHead.querySelector('.mw-sw-art-toolbar'));

  // E4-AK2: Live NAS preview tile rendered as first tile in grid even with 0 online candidates
  const posterTiles = $('mw-sw-art-panel').querySelectorAll('.mw-sw-art-tile');
  assert.strictEqual(posterTiles.length, 1);
  assert.ok(posterTiles[0].textContent.includes('Aktuell auf NAS'));
  assert.ok(posterTiles[0].querySelector('img').getAttribute('src').includes('/api/series/existing-artwork?'));

  // E4-AK3: Switching tabs uses focus({ preventScroll: true }) (no auto-scroll!)
  focusCalls.length = 0;
  const swBody = $('modal-series-wizard').querySelector('.mw-sw-body');
  swBody.scrollTop = 250;
  $('mw-sw-art-tab-season_poster').click(); await tick(25);
  assert.strictEqual(swBody.scrollTop, 0);
  assert.ok(focusCalls.some((c) => c.id === 'mw-sw-art-panel' && c.opts?.preventScroll === true));

  // E4-AK4: Jellyfin season poster hint + multi-season switcher pills + selection + Step 5 diff
  assert.ok($('mw-sw-artwork-shell').textContent.includes('season01-poster.jpg'));
  const s1Tiles = $('mw-sw-art-panel').querySelectorAll('.mw-sw-art-tile');
  assert.strictEqual(s1Tiles.length, 1);
  assert.ok(s1Tiles[0].textContent.includes('Aktuell auf NAS'));

  const pill2 = $('mw-sw-artwork-shell').querySelector('[data-art-season-pick="2"]');
  assert.ok(pill2, 'Expected season 2 switcher pill');
  pill2.click(); await tick(25);
  assert.ok($('mw-sw-artwork-shell').textContent.includes('season02-poster.jpg'));
  $('mw-sw-art-panel').querySelector('[data-art-role="season_poster"][data-art-idx="0"]').click();
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.season_posters, {
    '1': { mode: 'keep' },
    '2': { mode: 'url', url: `${TMDB}original/s2.jpg` },
  });

  // E4-AK2: Folgen-Bilder (16:9) shows real NAS thumbnail img via nas_preview_url and restores via ↺ Standard
  $('mw-sw-art-tab-episodes').click(); await tick(40);
  const epCard1 = $('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-card[data-file="Dark.S01E01.mkv"]');
  assert.ok(epCard1.querySelector('img').getAttribute('src').includes('/api/series/existing-artwork?'));
  epCard1.querySelector('.mw-sw-ep-thumb-next-btn').click(); await tick(25);
  assert.ok($('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-card[data-file="Dark.S01E01.mkv"] img').getAttribute('src').includes('/api/artwork/staged/st-sc-0'));
  $('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-reset-btn[data-file="Dark.S01E01.mkv"]').click();
  assert.ok($('mw-sw-art-panel').querySelector('.mw-sw-ep-thumb-card[data-file="Dark.S01E01.mkv"] img').getAttribute('src').includes('/api/series/existing-artwork?'));

  // Step 5 diff shows season posters cleanly
  wiz.goToStep(5); await tick(25);
  assert.ok($('mw-sw-diff-keep').textContent.includes('Staffel-Poster (Staffel 1)'));
  assert.ok($('mw-sw-diff-update').textContent.includes('Staffel-Poster (Staffel 2)'));
  wiz.destroy();

  // E4-AK4: supports_season_posters=false / mediaServer="none" completely hides Staffel-Poster tab & omits season_posters
  const { doc: doc2, $: $2 } = createMockDom();
  const wizNone = createSeriesWizard({
    document: doc2,
    fetch: (u) => {
      const s = String(u);
      if (s.includes('/series/detect')) return jr({ found: true, provider: 'manual', show_id: 'manual', show_name: 'Solo', media_server: 'none', supports_season_posters: false });
      if (s.includes('/artwork/candidates')) return jr({ media_server: 'none', supports_season_posters: false, posters: [], backdrops: [], logos: [], season_posters: [] });
      if (s.includes('/preview_process')) return jr({ destination: 'NAS: /Serien/Solo', renames: [], subs: [], junk: [] });
      return jr({ profiles: [] });
    },
  });
  await wizNone.open({ projectName: 'Solo', files: ['Solo.S01E01.mkv'], mediaServer: 'none' });
  wizNone.goToStep(4); await tick(25);
  assert.strictEqual($2('mw-sw-art-tab-season_poster'), null);
  assert.strictEqual($2('mw-sw-artwork-shell').querySelectorAll('[role="tab"]').length, 4);
  assert.strictEqual(Object.hasOwn(wizNone.buildSeriesPayload().artwork_overrides, 'season_posters'), false);
  wizNone.destroy();

  // E4-AK3: CSS sticky header check (top: 0 + opaque theme surface background)
  const css = readRepo('gui/static/style.css');
  assert.match(css, /\.mw-sw-art-sticky-head\s*\{[^}]*position:\s*sticky[^}]*top:\s*0\b[^}]*background:\s*var\(--bg-surface\)/);
});

test('E4-AK4 follow-up: importing only Season 2 shows Season 1 (auf NAS) & Season 2 (aktuell) pills for cross-season poster comparison and optional harmonization', async () => {
  const { doc, $ } = createMockDom();
  const s2Files = ['Dark.S02E01.mkv', 'Dark.S02E02.mkv'];
  const wiz = createSeriesWizard({
    document: doc,
    fetch: (url, opts) => {
      const u = String(url), b = opts?.body ? JSON.parse(opts.body) : null;
      if (u.includes('/series/detect')) {
        return jr({
          found: true, provider: 'tmdb_tv', show_id: '70523', show_name: 'Dark', folder_found: true,
          media_server: 'emby', supports_season_posters: true,
          existing_seasons: ['Staffel 1', 'Extras 5'],
          existing_artwork: { poster: 'poster.jpg', backdrop: 'fanart.jpg', backdrop_count: 1, logo: null, season_posters: { '1': 'season01.jpg' } },
        });
      }
      if (u.includes('/metadata/fetch')) return jr({ provider_order: ['tmdb_tv'], providers: { tmdb_tv: { provider: 'tmdb_tv', show_id: '70523', status: 'ok', fields: { title: 'Dark', year: '2017', plot: '', fsk: '16', genres: [] } } } });
      if (u.includes('/fetch-episodes')) return jr({ S02E01: { title: 'Anfänge', season: 2, episode: 1 }, S02E02: { title: 'Clausen', season: 2, episode: 2 } });
      if (u.includes('/match-episodes')) return jr({ matches: { 'Dark.S02E01.mkv': 'S02E01', 'Dark.S02E02.mkv': 'S02E02' } });
      if (u.includes('/artwork/candidates')) {
        return jr({
          media_server: 'emby', supports_season_posters: true,
          posters: [], backdrops: [], logos: [],
          season_posters: [{ url: `${TMDB}original/s${b?.season || 2}_match.jpg`, thumb_url: `${TMDB}w185/s${b?.season || 2}_match.jpg`, source: 'tmdb', season: b?.season || 2, width: 680, height: 1000 }],
        });
      }
      if (u.includes('/preview_process')) return jr({ destination: 'NAS: /Serien/Dark/Staffel 2', renames: [], subs: [], junk: [] });
      return jr({ profiles: [], duplicate: null });
    },
  });

  await wiz.open({ projectName: 'Dark.S02', files: s2Files });
  wiz.goToStep(4); await tick(25);
  $('mw-sw-art-tab-season_poster').click(); await tick(25);

  // Starts on currently imported Season 2 ("Staffel 2 (aktuell)") while also offering "Staffel 1 (auf NAS)" (and ignoring "Extras 5")
  const pills = $('mw-sw-artwork-shell').querySelectorAll('[data-art-season-pick]');
  assert.deepStrictEqual(pills.map((p) => p.textContent), ['Staffel 1 (auf NAS)', 'Staffel 2 (aktuell)']);
  assert.strictEqual(pills[1].getAttribute('aria-pressed'), 'true');
  assert.ok($('mw-sw-artwork-shell').textContent.includes('season02.jpg'));

  // Jump to Season 1 to inspect existing NAS poster ("Aktuell auf NAS (season01.jpg)")
  pills[0].click(); await tick(25);
  assert.ok($('mw-sw-artwork-shell').textContent.includes('Vergleich / Bestand'));
  assert.ok($('mw-sw-artwork-shell').textContent.includes('season01.jpg'));
  const s1Tiles = $('mw-sw-art-panel').querySelectorAll('.mw-sw-art-tile');
  assert.strictEqual(s1Tiles.length, 2);
  assert.ok(s1Tiles[0].textContent.includes('Aktuell auf NAS'));

  // Merely peeking at Season 1 leaves Season 1 untouched ("keep") while active Season 2 is auto-preselected
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.season_posters, {
    '1': { mode: 'keep' },
    '2': { mode: 'url', url: `${TMDB}original/s2_match.jpg` },
  });

  // Optionally selecting a matching poster on Season 1 updates Season 1 as well
  $('mw-sw-art-panel').querySelector('[data-art-role="season_poster"][data-art-idx="0"]').click();
  assert.ok($('mw-sw-artwork-shell').textContent.includes('wird mit angepasst'));
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.season_posters, {
    '1': { mode: 'url', url: `${TMDB}original/s1_match.jpg` },
    '2': { mode: 'url', url: `${TMDB}original/s2_match.jpg` },
  });
  wiz.destroy();
});
