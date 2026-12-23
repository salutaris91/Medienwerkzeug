import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeriesWizard } from '../../gui/static/js/series_wizard.js';

const VOID = new Set(['img', 'input', 'br', 'hr']);
const DEC = { quot: '"', '#039': "'", lt: '<', gt: '>', amp: '&' };
const dec = (s) => String(s || '').replace(/&(quot|#039|lt|gt|amp);/g, (_, k) => DEC[k]);
const jr = (d, s = 200) => Promise.resolve({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = (ms = 16) => new Promise((r) => setTimeout(r, ms));
const TMDB = 'https://image.tmdb.org/t/p/';

class MockFR {
  readAsDataURL(f) {
    queueMicrotask(() => {
      this.result = f._url || 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
      this.onload?.();
    });
  }
}

function createMockDom() {
  const byId = new Map(), docLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const m1 = (el, sel) => Boolean(el && sel) && (sel.trim().match(/\[[^\]]+\]|[.#]?[^.#\[]+/g) || []).every((p) =>
    p[0] === '#' ? el.id === p.slice(1)
    : p[0] === '.' ? Boolean(el.classList?.contains(p.slice(1)))
    : p[0] === '[' ? (() => {
      const r = p.slice(1, -1), i = r.indexOf('=');
      return i >= 0 ? el.attributes?.[r.slice(0, i).trim()] === r.slice(i + 1).trim().replace(/^['"]|['"]$/g, '') : Object.hasOwn(el.attributes || {}, r.trim());
    })()
    : el.tagName?.toLowerCase() === p.toLowerCase());
  const qAll = (r, sel) => {
    const cs = sel.split(',').map((s) => s.trim().split(/\s+/).filter(Boolean)), out = [];
    const walk = (n) => {
      for (const c of (n.children || [])) {
        if (cs.some((ps) => {
          if (!m1(c, ps.at(-1))) return false;
          let cur = c.parentNode;
          for (let i = ps.length - 2; i >= 0; i--) {
            while (cur && !m1(cur, ps[i])) cur = cur.parentNode;
            if (!cur) return false;
            cur = cur.parentNode;
          }
          return true;
        })) out.push(c);
        walk(c);
      }
    };
    walk(r);
    return out;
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
      st.at(-1).appendChild(el);
      if (!VOID.has(tag) && !/\/\s*$/.test(a)) st.push(el);
    }
    reg(r);
  };
  const mk = (tag = 'div') => {
    const cls = new Set(), ls = {}; let val = '';
    return {
      tagName: tag.toUpperCase(), id: '', children: [], parentNode: null, ownerDocument: doc, attributes: {}, checked: false, disabled: false, files: [], _t: [], _ls: ls,
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...c) => c.forEach((x) => cls.add(x)),
        remove: (...c) => c.forEach((x) => cls.delete(x)),
        contains: (c) => cls.has(c),
        toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))),
      },
      get value() { return val; }, set value(v) { val = String(v ?? ''); },
      get textContent() { return [...this._t, ...this.children.map((c) => c.textContent)].join(''); },
      set textContent(v) { this.children.length = 0; this._t = [String(v ?? '')]; },
      get innerHTML() { return this._h ?? this.textContent; }, set innerHTML(h) { this._h = String(h ?? ''); parse(this, this._h); },
      setAttribute(k, v) { this.attributes[k] = String(v ?? ''); if (k === 'id') { this.id = String(v ?? ''); byId.set(this.id, this); } if (k === 'class') this.className = String(v ?? ''); },
      getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; },
      removeAttribute(k) { delete this.attributes[k]; },
      appendChild(ch) { ch.parentNode = this; this.children.push(ch); reg(ch); return ch; },
      addEventListener(e, fn) { (ls[e] = ls[e] || []).push(fn); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev } : ev;
        e.target = e.target || this;
        e.preventDefault = e.preventDefault || (() => {});
        e.stopPropagation = e.stopPropagation || (() => { e._s = true; });
        for (let c = this; c && !e._s; c = c.parentNode) (c._ls[e.type] || []).forEach((fn) => fn(e));
      },
      click() { this.dispatchEvent({ type: 'click', target: this }); },
      focus() { doc.activeElement = this; },
      closest(s) { for (let c = this; c; c = c.parentNode) if (m1(c, s)) return c; return null; },
      querySelector(s) { return qAll(this, s)[0] || null; },
      querySelectorAll(s) { return qAll(this, s); },
    };
  };
  const doc = {
    activeElement: null, createElement: mk, getElementById: (id) => byId.get(id) || null,
    addEventListener: (e, fn) => { (docLs[e] = docLs[e] || []).push(fn); },
    removeEventListener: (e, fn) => { if (docLs[e]) docLs[e] = docLs[e].filter((f) => f !== fn); },
  };
  const ov = mk('div'); ov.id = 'modal-series-wizard'; ov.className = 'mw-modal-overlay mw-wizard-overlay hidden'; byId.set(ov.id, ov);
  return { doc, $: (id) => doc.getElementById(id) };
}

test('AK3: Visible auto-preselection (multi-backdrop, active season only), next-scene preservation & last-backdrop deselect', async () => {
  const { doc, $ } = createMockDom();
  const previewCalls = [];
  const files = ['TerraX.S02E01.mkv', 'TerraX.S02E02.mkv'];
  const wiz = createSeriesWizard({
    document: doc,
    FileReader: MockFR,
    fetch: (url, opts) => {
      const u = String(url), b = opts?.body ? JSON.parse(opts.body) : null;
      if (u.includes('/series/detect')) {
        return jr({
          found: true, provider: 'mediathek', show_id: 'url_mediathek:abc', show_name: 'Terra X',
          media_server: 'emby', supports_season_posters: true,
          existing_seasons: ['Staffel 1'],
          existing_artwork: { poster: null, backdrop: null, backdrops: [], backdrop_count: 0, logo: null, season_posters: {} },
        });
      }
      if (u.includes('/metadata/fetch')) return jr({ provider_order: ['mediathek'], providers: { mediathek: { provider: 'mediathek', show_id: 'url_mediathek:abc', status: 'ok', fields: { title: 'Terra X', year: '2025', plot: '', fsk: '', genres: ['Doku'] } } } });
      if (u.includes('/fetch-episodes')) return jr({ S02E01: { title: 'Folge 1', season: 2, episode: 1 }, S02E02: { title: 'Folge 2', season: 2, episode: 2 } });
      if (u.includes('/match-episodes')) return jr({ matches: { 'TerraX.S02E01.mkv': 'S02E01', 'TerraX.S02E02.mkv': 'S02E02' } });
      if (u.includes('/artwork/candidates')) {
        const off = b?.scene_offset || 0;
        const s = b?.season ?? 2;
        return jr({
          has_video_scenes: true,
          scene_offset: off,
          recommended_backdrop_count: 2,
          posters: [
            { staged_id: `p-${off}-0`, thumb_url: `/api/artwork/staged/p-${off}-0`, width: 1000, height: 1500 },
            { url: `${TMDB}original/p-url.jpg`, thumb_url: `${TMDB}w185/p-url.jpg`, source: 'tmdb', width: 1000, height: 1500 },
          ],
          backdrops: [
            { staged_id: `b-${off}-0`, thumb_url: `/api/artwork/staged/b-${off}-0`, width: 1920, height: 1080 },
            { staged_id: `b-${off}-1`, thumb_url: `/api/artwork/staged/b-${off}-1`, width: 1920, height: 1080 },
            { staged_id: `b-${off}-2`, thumb_url: `/api/artwork/staged/b-${off}-2`, width: 1920, height: 1080 },
          ],
          logos: [{ staged_id: `l-${off}-0`, thumb_url: `/api/artwork/staged/l-${off}-0`, width: 800, height: 300 }],
          season_posters: [{ staged_id: `sp-s${s}-${off}-0`, thumb_url: `/api/artwork/staged/sp-s${s}-${off}-0`, width: 1000, height: 1500, season: s }],
        });
      }
      if (u.includes('/preview_process')) {
        previewCalls.push(b);
        return jr({ destination: 'NAS: /Serien/Terra X/Staffel 2', renames: [], subs: [], junk: [] });
      }
      return jr({ profiles: [], duplicate: null, success: true });
    },
  });

  await wiz.open({ projectName: 'Terra X', files, mediaSubtype: 'doku_series' });
  wiz.goToStep(4); await tick(25);

  // Immediately visible selection on poster, multi-backdrop (2), logo & active season 2
  const posterTile0 = $('mw-sw-art-panel').querySelector('[data-art-role="poster"][data-art-idx="0"]');
  assert.strictEqual(posterTile0.classList.contains('selected'), true);
  assert.strictEqual(posterTile0.getAttribute('aria-pressed'), 'true');
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides, {
    poster: { mode: 'staged', id: 'p-0-0' },
    backdrop: { mode: 'multi', items: [{ mode: 'staged', id: 'b-0-0' }, { mode: 'staged', id: 'b-0-1' }] },
    logo: { mode: 'staged', id: 'l-0-0' },
    season_posters: { '2': { mode: 'staged', id: 'sp-s2-0-0' } },
  });

  // Preview prefetch ran AFTER preselection and Step 5 reuses it (exactly 1 /api/preview_process call)
  assert.strictEqual(previewCalls.length, 1);
  assert.deepStrictEqual(previewCalls[0].artwork_overrides.poster, { mode: 'staged', id: 'p-0-0' });
  wiz.goToStep(5); await tick(20);
  assert.strictEqual(previewCalls.length, 1);
  assert.strictEqual(
    $('mw-sw-artwork-summary').textContent,
    'Serien-Bilder: Poster neu · Hintergrund 2 neu · Logo neu · Staffel-Poster S02 neu',
  );

  // Back to Step 4: check backdrop counter & comparison season 1 (NOT auto-preselected)
  wiz.goToStep(4);
  $('mw-sw-art-tab-backdrop').click();
  assert.strictEqual($('mw-sw-art-backdrop-count').textContent, 'Ausgewählt: 2 / 10');
  const bdTiles = $('mw-sw-art-panel').querySelectorAll('[data-art-role="backdrop"]');
  assert.deepStrictEqual([bdTiles[0].classList.contains('selected'), bdTiles[1].classList.contains('selected'), bdTiles[2].classList.contains('selected')], [true, true, false]);

  $('mw-sw-art-tab-season_poster').click(); await tick(20);
  const pill1 = $('mw-sw-artwork-shell').querySelector('[data-art-season-pick="1"]');
  pill1.click(); await tick(25);
  assert.strictEqual(wiz.buildSeriesPayload().artwork_overrides.season_posters['1'], undefined);
  assert.strictEqual($('mw-sw-art-panel').querySelector('[data-art-role="season_poster"][data-art-idx="0"]').classList.contains('selected'), false);
  // Switch back to active Season 2 before testing next-scene
  $('mw-sw-artwork-shell').querySelector('[data-art-season-pick="2"]').click(); await tick(15);

  // Next-scene updates untouched roles (backdrop, season 2) while preserving explicit choices (logo='none', poster=URL click, upload)
  $('mw-sw-art-tab-logo').click();
  $('mw-sw-artwork-shell').querySelector('[data-art-role="logo"][data-art-action="none"]').click();
  $('mw-sw-art-tab-poster').click();
  $('mw-sw-art-panel').querySelector('[data-art-role="poster"][data-art-idx="1"]').click();
  $('mw-sw-artwork-shell').querySelector('[data-art-action="next-scene"]').click(); await tick(25);

  const afterScene = wiz.buildSeriesPayload().artwork_overrides;
  assert.deepStrictEqual(afterScene.poster, { mode: 'url', url: `${TMDB}original/p-url.jpg` });
  assert.deepStrictEqual(afterScene.logo, { mode: 'none' });
  assert.deepStrictEqual(afterScene.backdrop, { mode: 'multi', items: [{ mode: 'staged', id: 'b-1-0' }, { mode: 'staged', id: 'b-1-1' }] });
  assert.deepStrictEqual(afterScene.season_posters['2'], { mode: 'staged', id: 'sp-s2-1-0' });

  // Explicit upload on poster is also preserved across next-scene
  const upInp = $('mw-sw-artwork-shell').querySelector('.mw-sw-art-upload-input');
  upInp.files = [{ name: 'custom.jpg', type: 'image/jpeg', size: 128, _url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }];
  upInp.dispatchEvent({ type: 'change', target: upInp }); await tick(20);
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.poster, { mode: 'upload', data_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
  $('mw-sw-artwork-shell').querySelector('[data-art-action="next-scene"]').click(); await tick(25);
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.poster, { mode: 'upload', data_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.backdrop, { mode: 'multi', items: [{ mode: 'staged', id: 'b-2-0' }, { mode: 'staged', id: 'b-2-1' }] });

  // Deselecting all selected backdrops explicitly sets mode='none' (no silent fallback to 'auto')
  $('mw-sw-art-tab-backdrop').click();
  $('mw-sw-art-panel').querySelector('[data-art-role="backdrop"][data-art-idx="0"]').click();
  $('mw-sw-art-panel').querySelector('[data-art-role="backdrop"][data-art-idx="1"]').click();
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.backdrop, { mode: 'none' });
  assert.strictEqual($('mw-sw-art-backdrop-count').textContent, 'Ausgewählt: 0 / 10');
  wiz.destroy();
});

test('AK4: Multi-backdrop NAS preview tiles (index=0..2, no (+2), plural keep) & Step 5 artwork summary', async () => {
  const { doc, $ } = createMockDom();
  const files = ['Dark.S01E01.mkv'];
  const wiz = createSeriesWizard({
    document: doc,
    fetch: (url) => {
      const u = String(url);
      if (u.includes('/series/detect')) {
        return jr({
          found: true, provider: 'tmdb_tv', show_id: '70523', show_name: 'Dark', folder_found: true,
          media_server: 'emby', supports_season_posters: true,
          existing_artwork: {
            poster: 'poster.jpg',
            backdrop: 'fanart.jpg',
            backdrops: ['fanart.jpg', 'fanart-1.jpg', 'fanart-2.jpg'],
            backdrop_count: 3,
            logo: null,
            season_posters: {},
          },
        });
      }
      if (u.includes('/metadata/fetch')) return jr({ provider_order: ['tmdb_tv'], providers: { tmdb_tv: { provider: 'tmdb_tv', show_id: '70523', status: 'ok', fields: { title: 'Dark', year: '2017', plot: '', fsk: '16', genres: [] } } } });
      if (u.includes('/fetch-episodes')) return jr({ S01E01: { title: 'Geheimnisse', season: 1, episode: 1 } });
      if (u.includes('/match-episodes')) return jr({ matches: { 'Dark.S01E01.mkv': 'S01E01' } });
      if (u.includes('/artwork/candidates')) {
        return jr({
          posters: [{ url: `${TMDB}original/p1.jpg`, thumb_url: `${TMDB}w185/p1.jpg`, source: 'tmdb', width: 1000, height: 1500 }],
          backdrops: [{ url: `${TMDB}original/b1.jpg`, thumb_url: `${TMDB}w300/b1.jpg`, source: 'tmdb', width: 1920, height: 1080 }],
          logos: [],
          season_posters: [{ url: `${TMDB}original/sp1.jpg`, thumb_url: `${TMDB}w185/sp1.jpg`, source: 'tmdb', width: 1000, height: 1500, season: 1 }],
        });
      }
      if (u.includes('/preview_process')) return jr({ destination: 'NAS: /Serien/Dark/Staffel 1', renames: [], subs: [], junk: [] });
      return jr({ profiles: [], duplicate: null, success: true });
    },
  });

  await wiz.open({ projectName: 'Dark', files });
  wiz.goToStep(4); await tick(25);
  $('mw-sw-art-tab-backdrop').click();

  // Plural toolbar button + counter chip
  const keepBtn = $('mw-sw-artwork-shell').querySelector('.mw-sw-art-action-btn[data-art-action="keep"]');
  assert.strictEqual(keepBtn.textContent, '✓ Vorhandene Bilder auf NAS behalten (3)');
  assert.strictEqual($('mw-sw-art-backdrop-count').textContent, 'Auf NAS behalten: 3');

  // 3 individual NAS backdrop tiles with index=0,1,2 and exact filenames without (+2)
  const nasTiles = $('mw-sw-art-panel').querySelectorAll('.mw-sw-art-tile[data-art-action="keep"]');
  assert.strictEqual(nasTiles.length, 3);
  assert.deepStrictEqual(
    nasTiles.map((t) => [t.getAttribute('data-nas-backdrop-idx'), t.querySelector('.mw-sw-art-dims').textContent, t.classList.contains('selected')]),
    [['0', 'fanart.jpg', true], ['1', 'fanart-1.jpg', true], ['2', 'fanart-2.jpg', true]],
  );
  for (let i = 0; i < 3; i++) {
    const src = nasTiles[i].querySelector('img').getAttribute('src');
    assert.ok(src.includes('/api/series/existing-artwork?') && src.includes('role=backdrop') && src.includes(`index=${i}`), src);
  }
  assert.strictEqual($('mw-sw-artwork-shell').textContent.includes('(+2)'), false);

  // Clicking online candidate replaces keep; deselecting last backdrop with NAS stock returns to keep; clicking NAS tile also returns to keep
  $('mw-sw-art-panel').querySelector('[data-art-role="backdrop"][data-art-idx="0"]').click();
  assert.strictEqual($('mw-sw-art-backdrop-count').textContent, 'Ausgewählt: 1 / 10');
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.backdrop, { mode: 'url', url: `${TMDB}original/b1.jpg` });

  // Deselecting the last selected candidate with NAS backdrops returns explicitly to keep
  $('mw-sw-art-panel').querySelector('[data-art-role="backdrop"][data-art-idx="0"]').click();
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.backdrop, { mode: 'keep' });
  assert.strictEqual($('mw-sw-art-backdrop-count').textContent, 'Auf NAS behalten: 3');

  // Re-selecting online candidate and clicking a NAS tile also switches back to keep
  $('mw-sw-art-panel').querySelector('[data-art-role="backdrop"][data-art-idx="0"]').click();
  $('mw-sw-art-panel').querySelector('.mw-sw-art-tile[data-nas-backdrop-idx="1"]').click();
  assert.deepStrictEqual(wiz.buildSeriesPayload().artwork_overrides.backdrop, { mode: 'keep' });
  assert.strictEqual($('mw-sw-art-backdrop-count').textContent, 'Auf NAS behalten: 3');

  // Step 5 summary reflects mixed states: poster=neu, backdrop=3 auf NAS behalten, logo=automatisch, season_poster=S01 neu
  $('mw-sw-art-tab-poster').click();
  $('mw-sw-art-panel').querySelector('[data-art-role="poster"][data-art-idx="0"]').click();
  wiz.goToStep(5); await tick(25);
  assert.strictEqual(
    $('mw-sw-artwork-summary').textContent,
    'Serien-Bilder: Poster neu · Hintergrund 3 auf NAS behalten · Logo automatisch · Staffel-Poster S01 neu',
  );

  // Explicit none on logo updates summary accurately
  wiz.goToStep(4);
  $('mw-sw-art-tab-logo').click();
  $('mw-sw-artwork-shell').querySelector('[data-art-role="logo"][data-art-action="none"]').click();
  wiz.goToStep(5); await tick(25);
  assert.strictEqual(
    $('mw-sw-artwork-summary').textContent,
    'Serien-Bilder: Poster neu · Hintergrund 3 auf NAS behalten · Logo kein Bild · Staffel-Poster S01 neu',
  );
  wiz.destroy();

  // supports_season_posters=false omits Staffel-Poster from Step 5 summary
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
  wizNone.goToStep(4); await tick(20);
  wizNone.goToStep(5); await tick(20);
  assert.strictEqual($2('mw-sw-artwork-summary').textContent, 'Serien-Bilder: Poster automatisch · Hintergrund automatisch · Logo automatisch');
  wizNone.destroy();
});
