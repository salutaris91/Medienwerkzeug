import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion } from './_cache_version.js';
import { formatConversionEstimate } from '../../gui/static/js/format.js';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';
import { createSeriesWizard } from '../../gui/static/js/series_wizard.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readRepo = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const VOID = new Set(['img', 'input', 'br', 'hr']);
const DEC = { quot: '"', '#039': "'", lt: '<', gt: '>', amp: '&' };
const dec = (s) => String(s || '').replace(/&(quot|#039|lt|gt|amp);/g, (_, k) => DEC[k]);
const jr = (d, s = 200) => Promise.resolve({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const tick = (ms = 12) => new Promise((r) => setTimeout(r, ms));

function createMockDom() {
  const byId = new Map(), docLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const m1 = (el, sel) => Boolean(el && sel) && (sel.trim().match(/\[[^\]]+\]|[.#]?[^.#\[]+/g) || []).every((p) =>
    p[0] === '#' ? el.id === p.slice(1)
    : p[0] === '.' ? Boolean(el.classList?.contains(p.slice(1)))
    : p[0] === '[' ? (() => {
      const r = p.slice(1, -1), i = r.indexOf('=');
      return i >= 0
        ? el.attributes?.[r.slice(0, i).trim()] === r.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')
        : Object.hasOwn(el.attributes || {}, r.trim());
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
    r.children.length = 0; r._t = [];
    const st = [r], re = /<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi;
    let m;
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
    const cls = new Set(), ls = {};
    let val = '';
    return {
      tagName: tag.toUpperCase(), id: '', type: '', children: [], parentNode: null, ownerDocument: doc,
      attributes: {}, dataset: {}, style: {}, options: [], checked: false, disabled: false, files: [], _t: [], _ls: ls,
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...c) => c.forEach((x) => x && cls.add(x)),
        remove: (...c) => c.forEach((x) => cls.delete(x)),
        contains: (c) => cls.has(c),
        toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))),
      },
      get value() { return val; },
      set value(v) { val = String(v ?? ''); },
      get textContent() { return [...this._t, ...this.children.map((c) => c.textContent)].join(''); },
      set textContent(v) { this.children.length = 0; this._t = [String(v ?? '')]; },
      get innerHTML() { return this._h ?? this.textContent; },
      set innerHTML(h) { this._h = String(h ?? ''); parse(this, this._h); },
      setAttribute(k, v) {
        this.attributes[k] = String(v ?? '');
        if (k === 'id') { this.id = String(v ?? ''); byId.set(this.id, this); }
        if (k === 'class') this.className = String(v ?? '');
        if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = String(v ?? '');
      },
      getAttribute(k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null; },
      hasAttribute(k) { return Object.hasOwn(this.attributes, k); },
      removeAttribute(k) { delete this.attributes[k]; },
      appendChild(ch) { if (!ch) return ch; ch.parentNode = this; this.children.push(ch); reg(ch); return ch; },
      removeChild(ch) { const i = this.children.indexOf(ch); if (i >= 0) this.children.splice(i, 1); if (ch) ch.parentNode = null; return ch; },
      addEventListener(e, fn) { (ls[e] = ls[e] || []).push(fn); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev } : ev;
        e.target = e.target || this; e.currentTarget = e.currentTarget || this;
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
    body: null, activeElement: null, createElement: mk,
    getElementById: (id) => { if (!byId.has(id)) reg(doc.body); return byId.get(id) || null; },
    addEventListener: (e, fn) => { (docLs[e] = docLs[e] || []).push(fn); },
    removeEventListener: (e, fn) => { if (docLs[e]) docLs[e] = docLs[e].filter((f) => f !== fn); },
  };
  const body = mk('body');
  doc.body = body;
  const swOv = mk('div'); swOv.id = 'modal-series-wizard'; swOv.className = 'mw-modal-overlay mw-wizard-overlay hidden'; body.appendChild(swOv);
  return { doc, $: (id) => doc.getElementById(id) };
}

test('AK3: formatConversionEstimate formats growth (+X%, never --X%), zero, low savings (<10%), good savings & fallback', () => {
  const grow = formatConversionEstimate({ sizeIn: 1000, sizeOut: 1050 });
  assert.equal(grow.ok, true);
  assert.equal(grow.tone, 'danger');
  assert.match(grow.detailText, /\(\+5%\)/);
  assert.doesNotMatch(grow.detailText, /--5%/);
  assert.match(grow.detailText, /⚠.*vergrößert die Datei/i);
  assert.match(grow.summaryText, /\(\+5%\)/);

  const zero = formatConversionEstimate({ sizeIn: 1000, sizeOut: 1000 });
  assert.equal(zero.tone, 'danger');
  assert.match(zero.detailText, /\(±0%\)/);
  assert.match(zero.detailText, /Keine Platzersparnis/);

  const tiny = formatConversionEstimate({ sizeIn: 1000, sizeOut: 996 });
  assert.equal(tiny.tone, 'warn');
  assert.match(tiny.detailText, /ℹ.*\(-<1%\).*Kaum Platzersparnis/);
  assert.match(tiny.summaryText, /\(-<1%\)/);

  const low = formatConversionEstimate({ sizeIn: 1000, sizeOut: 960 });
  assert.equal(low.tone, 'warn');
  assert.match(low.detailText, /ℹ.*\(-4%\).*Kaum Platzersparnis/);
  assert.match(low.summaryText, /\(-4%\)/);

  const good = formatConversionEstimate({ sizeIn: 4000, sizeOut: 1000 });
  assert.equal(good.tone, 'good');
  assert.match(good.detailText, /^Voraussichtliche Größe:.*→ ~.*\(-75%\)$/);
  assert.equal(good.summaryText, '~1000 Bytes');

  const fb = formatConversionEstimate({ sizeIn: 4000, sizeOut: 2600, isFallback: true, samplesCount: 0 });
  assert.equal(fb.tone, 'muted');
  assert.match(fb.detailText, /grobe Schätzung aus Verlauf, Test-Konvertierung nicht möglich/);
});

test('AK3 & AK4 (Film Wizard): Step-1 prefetch for H.264, zero duplicate requests in Step 4, in-flight joining, late setProjectContext, no prefetch for AV1/unchecked, tone classes & a11y', async () => {
  const { doc, $ } = createMockDom();
  const estimateCalls = [];
  let holdEstimate = false;
  let releaseEstimate = null;
  let nextEstimatesPayload = {
    'sub/movie.mkv': { size_in: 10_000, size_out: 6_000, method: 'sample', is_fallback: false, samples_count: 3 },
  };

  const fetchMock = async (url, opts = {}) => {
    const body = opts?.body ? JSON.parse(opts.body) : null;
    if (String(url).includes('/api/estimate-conversion')) {
      estimateCalls.push({ body, signal: opts?.signal });
      const resp = { ok: true, status: 200, json: async () => ({ estimates: nextEstimatesPayload }) };
      if (holdEstimate) {
        holdEstimate = false;
        return new Promise((resolve) => { releaseEstimate = () => resolve(resp); });
      }
      return resp;
    }
    if (String(url).includes('/api/preview_process')) {
      return jr({
        destination: 'NAS: /Filme/Matrix (1999)',
        renames: [{ old: body.project_name === 'LateProj' ? 'late.mkv' : 'sub/movie.mkv', new: 'Matrix (1999).mkv' }],
        subs: [], junk: [],
      });
    }
    if (String(url).includes('/api/artwork/candidates')) return jr({ posters: [], backdrops: [], logos: [] });
    return jr({});
  };

  const wiz = createFilmWizard({ document: doc, fetch: fetchMock, confirm: () => true });

  // 1) H.265/AV1 (hasInefficientCodec: false) & unchecked (codecChecked: false) must NOT trigger Step-1 prefetch
  wiz.open({ projectName: 'Av1Proj', query: 'AV1', autoSearch: false, videoRelpaths: ['av1.mkv'], codecChecked: true, hasInefficientCodec: false });
  await tick();
  assert.equal(estimateCalls.length, 0, 'Efficient codec must not prefetch in Step 1');
  wiz.close({ force: true });

  wiz.open({ projectName: 'UnknownProj', query: 'Unk', autoSearch: false, videoRelpaths: ['unk.mkv'], codecChecked: false });
  await tick();
  assert.equal(estimateCalls.length, 0, 'Unchecked codec must not prefetch in Step 1');
  wiz.close({ force: true });

  // 2) Confirmed H.264 triggers Step-1 prefetch immediately; Step 4 reuses cached result with 0 extra requests
  wiz.open({
    projectName: 'MatrixProj', query: 'Matrix', autoSearch: false,
    videoRelpaths: ['sub/movie.mkv'], codecChecked: true, hasInefficientCodec: true,
  });
  await tick();
  assert.equal(estimateCalls.length, 1);
  assert.deepEqual(estimateCalls[0].body, { project_name: 'MatrixProj', filenames: ['sub/movie.mkv'], quality: 60 });

  await wiz.selectMovieInWizard({ id: '603', name: 'Matrix', year: '1999', provider: 'manual' }, false);
  wiz.goToStep(4);
  await tick();
  assert.equal(estimateCalls.length, 1, 'Step 4 must reuse Step-1 prefetched estimate without 2nd request');
  const estEl = $('mw-wizard-size-estimate');
  assert.equal(estEl.getAttribute('role'), 'status');
  assert.equal(estEl.getAttribute('aria-live'), 'polite');
  assert.equal(estEl.classList.contains('mw-wizard-size-estimate--good'), true);
  assert.match(estEl.textContent, /-40%/);
  wiz.close({ force: true });

  // 3) Late setProjectContext + in-flight joining + growth warning (+5%, danger) + stale abort on uncheck
  holdEstimate = true;
  nextEstimatesPayload = {
    'late.mkv': { size_in: 1000, size_out: 1050, method: 'sample', is_fallback: false, samples_count: 3 },
  };
  wiz.open({ projectName: 'LateProj', query: 'Late', autoSearch: false, codecChecked: false });
  assert.equal(estimateCalls.length, 1);
  wiz.setProjectContext({ projectName: 'LateProj', videoRelpaths: ['late.mkv'], codecChecked: true, hasInefficientVideo: true });
  assert.equal(estimateCalls.length, 2, 'Late setProjectContext with H.264 must start Step-1 prefetch');

  await wiz.selectMovieInWizard({ id: '1', name: 'Late', year: '2020', provider: 'manual' }, false);
  wiz.goToStep(4);
  await tick();
  assert.equal(estimateCalls.length, 2, 'Step 4 must join in-flight Step-1 prefetch');
  assert.match(estEl.textContent, /Größenprognose läuft/);
  releaseEstimate();
  await tick();
  assert.equal(estEl.classList.contains('mw-wizard-size-estimate--danger'), true);
  assert.match(estEl.textContent, /\(\+5%\)/);
  assert.doesNotMatch(estEl.textContent, /--5%/);

  // Fallback tone check via slider change (quality 50)
  nextEstimatesPayload = {
    'late.mkv': { size_in: 1000, size_out: 600, method: 'history_fallback', is_fallback: true, samples_count: 0 },
  };
  const slider = $('mw-wizard-quality-slider');
  slider.value = '50';
  slider.dispatchEvent({ type: 'change' });
  await tick();
  assert.equal(estEl.classList.contains('mw-wizard-size-estimate--muted'), true);
  assert.match(estEl.textContent, /grobe Schätzung aus Verlauf/);

  // Low savings (<10%) -> warn tone
  nextEstimatesPayload = {
    'late.mkv': { size_in: 1000, size_out: 960, method: 'sample', is_fallback: false, samples_count: 3 },
  };
  slider.value = '75';
  slider.dispatchEvent({ type: 'change' });
  await tick();
  assert.equal(estEl.classList.contains('mw-wizard-size-estimate--warn'), true);
  assert.match(estEl.textContent, /Kaum Platzersparnis/);

  // Unchecking H.265 hides and clears estimate
  const optConv = $('mw-wizard-option-convert');
  optConv.checked = false;
  optConv.dispatchEvent({ type: 'change' });
  assert.equal(estEl.classList.contains('hidden'), true);
  assert.equal(estEl.textContent, '');
});

test('AK4 (Series Wizard): Step-1 prefetch, Step-5 subset summation without 2nd request, slider change vs input, AV1 no-prefetch & groupFiles', async () => {
  const { doc, $ } = createMockDom();
  const estimateCalls = [];
  const files = ['Show.S01E01.mkv', 'Show.S01E02.mkv', 'Show.S01E03.mkv'];

  const fetchMock = async (url, opts = {}) => {
    const u = String(url), b = opts?.body ? JSON.parse(opts.body) : null;
    if (u.includes('/api/estimate-conversion')) {
      estimateCalls.push(b);
      const ratio = b.quality <= 45 ? 0.4 : 0.6;
      const estimates = Object.fromEntries(b.filenames.map((f) => [f, {
        size_in: 1000, size_out: Math.round(1000 * ratio), method: 'sample', is_fallback: false, samples_count: 3,
      }]));
      return jr({ estimates });
    }
    if (u.includes('/api/series/detect')) return jr({ found: true, provider: 'tvdb', show_id: '77', show_name: 'Dark' });
    if (u.includes('/api/profiles')) return jr({ profiles: [] });
    if (u.includes('/api/metadata/fetch')) return jr({ provider_order: ['tvdb'], providers: { tvdb: { provider: 'tvdb', show_id: '77', status: 'ok', fields: { title: 'Dark', year: '2017', plot: '', fsk: '16', genres: ['Sci-Fi'] } } } });
    if (u.includes('/api/fetch-episodes')) return jr({ '1': { title: 'E1', season: 1, episode: 1 }, '2': { title: 'E2', season: 1, episode: 2 }, '3': { title: 'E3', season: 1, episode: 3 } });
    if (u.includes('/api/match-episodes')) return jr({ matches: { 'Show.S01E01.mkv': '1', 'Show.S01E02.mkv': '2', 'Show.S01E03.mkv': '3' } });
    if (u.includes('/api/artwork/candidates')) return jr({ posters: [], backdrops: [], logos: [] });
    if (u.includes('/api/preview_process')) return jr({ destination: 'NAS: /Serien/Dark/Staffel 1', renames: [], subs: [], junk: [] });
    return jr({});
  };

  const wiz = createSeriesWizard({ document: doc, fetch: fetchMock });

  // 1) AV1/H.265 -> NO Step-1 prefetch
  await wiz.open({ projectName: 'Dark_HEVC', files, codecChecked: true, hasInefficientCodec: false });
  await tick();
  assert.equal(estimateCalls.length, 0, 'Series wizard must not prefetch for efficient codec');
  wiz.close();

  // 2) H.264 -> Step-1 prefetch starts immediately; skipping Ep2 in Step 3 still sums Ep1+Ep3 from cache in Step 5 with 0 extra requests
  await wiz.open({ projectName: 'Dark_H264', files, codecChecked: true, hasInefficientCodec: true });
  await tick(25);
  assert.equal(estimateCalls.length, 1);
  assert.deepEqual(estimateCalls[0], { project_name: 'Dark_H264', filenames: files, quality: 60 });

  // Skip episode 2 (row index 1) in Step 3
  const skipBtns = $('mw-sw-ep-tbody').querySelectorAll('.mw-sw-skip-btn');
  assert.ok(skipBtns.length === 3, 'Expected 3 episode rows in Step 3');
  skipBtns[1].click();
  await tick();

  wiz.goToStep(5);
  await tick(25);
  assert.equal(estimateCalls.length, 1, 'Step 5 subset summation must reuse Step-1 cache without 2nd request');
  const swEst = $('mw-sw-size-estimate');
  assert.equal(swEst.classList.contains('hidden'), false);
  assert.equal(swEst.getAttribute('role'), 'status');
  assert.equal(swEst.getAttribute('aria-live'), 'polite');
  assert.equal(swEst.classList.contains('mw-wizard-size-estimate--good'), true);
  // Sum of 2 active files (2000 Bytes -> 1200 Bytes, -40%)
  assert.match(swEst.textContent, /1\.95 KB.*1\.17 KB.*-40%/);

  // Slider input does NOT trigger new estimate; slider change DOES
  const slider = $('mw-sw-quality-slider');
  slider.value = '40';
  slider.dispatchEvent({ type: 'input' });
  await tick();
  assert.equal(estimateCalls.length, 1, 'Slider input must not trigger /api/estimate-conversion');
  slider.dispatchEvent({ type: 'change' });
  await tick();
  assert.equal(estimateCalls.length, 2, 'Slider change must trigger /api/estimate-conversion');
  assert.deepEqual(estimateCalls[1].filenames, ['Show.S01E01.mkv', 'Show.S01E03.mkv']);
  assert.match(swEst.textContent, /-60%/);

  // Unchecking H.265 hides and clears #mw-sw-size-estimate
  const swConv = $('mw-sw-option-convert');
  swConv.checked = false;
  swConv.dispatchEvent({ type: 'change' });
  assert.equal(swEst.classList.contains('hidden'), true);
  assert.equal(swEst.textContent, '');
  wiz.close();

  // 3) Group project (groupFiles) sends project_name: ""
  await wiz.open({
    groupName: 'DarkGroup', groupFiles: ['Show.S01E01.mkv', 'Show.S01E02.mkv'],
    codecChecked: true, hasInefficientCodec: true,
  });
  await tick(25);
  const grpCall = estimateCalls.at(-1);
  assert.equal(grpCall.project_name, '');
  assert.deepEqual(grpCall.filenames, ['Show.S01E01.mkv', 'Show.S01E02.mkv']);
  wiz.goToStep(5);
  await tick(25);
  assert.equal(swEst.classList.contains('hidden'), false);
  assert.match(swEst.textContent, /-40%/);
  wiz.close();
});

test('AK3: 5-theme WCAG AA contrast (>=4.5:1 text, >=3.0:1 border), forced-colors, no oklch/color-mix, sync ?v=162 & invariants', () => {
  const css = readRepo('gui/static/style.css');
  const html = readRepo('gui/static/index.html');
  const appJs = readRepo('gui/static/app.js');
  const filmJs = readRepo('gui/static/js/film_wizard.js');
  const swJs = readRepo('gui/static/js/series_wizard.js');
  const nfoJs = readRepo('gui/static/js/nfo_editor.js');
  const nfoUiJs = readRepo('gui/static/js/nfo_ui.js');

  const i125 = css.indexOf('ROADMAP #125:');
  assert.ok(i125 > 0, 'Missing ROADMAP #125 CSS section');
  const sec125 = css.slice(i125);
  assert.doesNotMatch(sec125, /\bin\s+oklch\b|color-mix\s*\(/i);
  assert.match(sec125, /@media\s*\(forced-colors:\s*active\)[\s\S]*\.mw-wizard-size-estimate[\s\S]*\.mw-wizard-size-estimate--danger/);

  // Parse CSS rules (outside @media) and verify mathematical contrast in all 5 themes
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{[\s\S]*?\}\s*\}/g, '');
  const rules = [...stripped.matchAll(/([^{}@]+)\{([^{}]+)\}/g)].map((m) => ({
    sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
    decls: Object.fromEntries(
      m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1)
        .map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])
    ),
  }));
  const resV = (raw, vars) => {
    let c = String(raw || '').trim(), d = 0;
    while (c.includes('var(') && d++ < 12) {
      c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vars[k] ?? fb ?? '').trim());
    }
    return c.replace(/!important$/i, '').trim();
  };
  const parseHex = (hex) => {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  };
  const relLum = ([r, g, b]) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const cr = (c1, c2) => { const l1 = relLum(c1), l2 = relLum(c2); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };

  const variants = [
    ['base', '--estimate-bg', '--estimate-fg', '--estimate-border'],
    ['good', '--estimate-good-bg', '--estimate-good-fg', '--estimate-good-border'],
    ['warn', '--estimate-warn-bg', '--estimate-warn-fg', '--estimate-warn-border'],
    ['danger', '--estimate-danger-bg', '--estimate-danger-fg', '--estimate-danger-border'],
    ['muted', '--estimate-muted-bg', '--estimate-muted-fg', '--estimate-muted-border'],
  ];

  for (const tn of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const th = `theme-${tn}`;
    const vars = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const surf = parseHex(resV('var(--bg-surface)', vars));
    for (const [name, bgVar, fgVar, bdVar] of variants) {
      const bg = parseHex(resV(`var(${bgVar})`, vars));
      const fg = parseHex(resV(`var(${fgVar})`, vars));
      const bd = parseHex(resV(`var(${bdVar})`, vars));
      const textCr = cr(fg, bg);
      const borderSurfCr = cr(bd, surf);
      const borderBgCr = cr(bd, bg);
      assert.ok(textCr >= 4.5, `${th} ${name} text CR ${textCr.toFixed(2)} < 4.5`);
      assert.ok(borderSurfCr >= 3.0, `${th} ${name} border-vs-surface CR ${borderSurfCr.toFixed(2)} < 3.0`);
      assert.ok(borderBgCr >= 3.0, `${th} ${name} border-vs-bg CR ${borderBgCr.toFixed(2)} < 3.0`);
    }
  }

  // Synchronous ?v=, utilities.css?v=1, import counts & nfo_editor.js line ceiling
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 161, `Expected app.js?v>=161, got ${v}`);
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.match(html, /href="utilities\.css\?v=1"/);
  const appImps = [...appJs.matchAll(/from\s+['"](\.\/js\/[^'"]+)['"]/g)].map((m) => m[1]);
  const filmImps = [...filmJs.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]);
  const swImps = [...swJs.matchAll(/from\s+['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]);
  assert.equal(appImps.length, 12);
  assert.equal(filmImps.length, 3);
  assert.ok(appImps.every((i) => i.endsWith(`?v=${v}`)));
  assert.ok(filmImps.every((i) => i.endsWith(`?v=${v}`)));
  assert.ok(swImps.every((i) => i.endsWith(`?v=${v}`)));
  assert.match(nfoJs, new RegExp(`collections_ui\\.js\\?v=${v}`));
  assert.ok(nfoJs.replace(/\n$/, '').split('\n').length <= 1073, 'nfo_editor.js must stay <= 1073 lines');
  assert.match(nfoUiJs, new RegExp(`series_wizard\\.js\\?v=${v}`));
});
