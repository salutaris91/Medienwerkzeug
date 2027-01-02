import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFilmWizard } from '../../gui/static/js/film_wizard.js';
import { getStaticAssetVersion } from './_cache_version.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const jr = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, statusText: status < 300 ? 'OK' : 'ERR', json: async () => data });
const flush = () => new Promise((r) => setTimeout(r, 15));
const VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']);

function createMockDom(html = '') {
  const byId = new Map();
  const docLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const unreg = (n) => { if (n?.id && byId.get(n.id) === n) byId.delete(n.id); (n?.children || []).forEach(unreg); };
  const hit = (e, s) => {
    if (!e || !(s = s.trim())) return false;
    if (s.includes(',')) return s.split(',').some((p) => hit(e, p));
    const am = s.match(/^([a-z0-9\-*.#]*)\[([^\]=]+)(?:=["']?([^"'\]]*)["']?)?\]$/i);
    if (am) return (!am[1] || hit(e, am[1])) && (am[3] !== undefined ? e.getAttribute?.(am[2]) === am[3] : e.getAttribute?.(am[2]) !== null);
    return s[0] === '#' ? e.id === s.slice(1) : s[0] === '.' ? Boolean(e.classList?.contains(s.slice(1))) : e.tagName?.toLowerCase() === s.toLowerCase();
  };
  const find = (r, [h, ...t]) => {
    const out = [];
    const walk = (n) => { for (const c of n?.children || []) { if (hit(c, h)) out.push(...(t.length ? find(c, t) : [c])); walk(c); } };
    walk(r);
    return out;
  };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {};
    let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, selected: false, rows: 0,
      style: {}, dataset: {}, children: [], parentNode: null, ownerDocument: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...a) => a.forEach((c) => c && cls.add(c)),
        remove: (...a) => a.forEach((c) => c && cls.delete(c)),
        toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; },
        contains: (c) => cls.has(c),
      },
      setAttribute(k, v) {
        const sv = String(v);
        at.set(k, sv);
        if (k === 'id') el.id = sv;
        else if (k === 'class') el.className = sv;
        else if (k === 'type' || k === 'value') el[k] = sv;
        else if (k === 'disabled' || k === 'checked' || k === 'selected') el[k] = true;
        else if (k.startsWith('data-')) el.dataset[k.slice(5)] = sv;
      },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null),
      removeAttribute(k) { at.delete(k); if (k === 'disabled') el.disabled = false; },
      appendChild(c) { c.parentNode = el; c.ownerDocument = el.ownerDocument; el.children.push(c); reg(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) { el.children.splice(i, 1); c.parentNode = null; unreg(c); } return c; },
      remove() { el.parentNode?.removeChild?.(el); },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      removeEventListener(ev, f) { ls[ev] = (ls[ev] || []).filter((x) => x !== f); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev, bubbles: true } : ev;
        e.target ||= el; e.preventDefault ||= () => {}; e.stopPropagation ||= () => { e._s = true; };
        for (const f of (ls[e.type] || []).slice()) f.call(el, e);
        if (!e._s && e.bubbles !== false && el.parentNode) el.parentNode.dispatchEvent(e);
      },
      click() { if (!el.disabled) el.dispatchEvent('click'); },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; },
      querySelector: (s) => find(el, s.trim().split(/\s+/))[0] || null,
      querySelectorAll: (s) => find(el, s.trim().split(/\s+/)),
      get options() { return el.children.filter((c) => c.tagName === 'OPTION'); },
      get textContent() { return txt(el); },
      set textContent(v) { el.children.forEach(unreg); el.children.length = 0; el._t = [String(v ?? '')]; },
      get innerHTML() { return ''; },
      set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.forEach(unreg); root.children.length = 0; root._t = [];
    const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')); continue; }
      const t = m[2].toLowerCase();
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc;
      for (const am of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (am[1]) el.setAttribute(am[1], am[2] ?? '');
      st.at(-1).appendChild(el);
      if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body');
  const doc = {
    body, activeElement: null,
    createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; },
    getElementById: (id) => byId.get(id) || null,
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener: (ev, f) => { (docLs[ev] = docLs[ev] || []).push(f); },
    removeEventListener: (ev, f) => { docLs[ev] = (docLs[ev] || []).filter((x) => x !== f); },
  };
  body.ownerDocument = doc;
  if (html) parse(body, html);
  return doc;
}

const COMPACT_IDS = [
  'mw-wizard-meta-compact-card',
  'mw-wizard-meta-compact-title',
  'mw-wizard-meta-compact-fsk',
  'mw-wizard-meta-compact-fsk-missing',
  'mw-wizard-meta-compact-genres',
  'mw-wizard-meta-compact-edit-label',
  'mw-wizard-provider-badge',
  'mw-wizard-meta-toggle-btn',
  'mw-wizard-meta-compact-plot',
  'mw-wizard-meta-plot-popover',
];

function createFakeTimers() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map();
  return {
    setTimeout(fn, delay = 0) {
      const id = nextId++;
      tasks.set(id, { fn, runAt: now + Math.max(0, Number(delay) || 0) });
      return id;
    },
    clearTimeout(id) {
      tasks.delete(id);
    },
    advance(ms) {
      const target = now + Math.max(0, Number(ms) || 0);
      while (true) {
        let next = null;
        for (const [id, task] of tasks.entries()) {
          if (task.runAt <= target && (!next || task.runAt < next.task.runAt)) {
            next = { id, task };
          }
        }
        if (!next) break;
        now = next.task.runAt;
        tasks.delete(next.id);
        next.task.fn();
      }
      now = target;
    },
    pendingCount: () => tasks.size,
  };
}

test('AK1: 1:1 DOM parity, calm collapsed default (single, multi TMDb+OFDb, auto-pairing, partial success, FSK 0) & XSS-safe preview', async () => {
  const html = rd('gui/static/index.html');
  const mStart = html.indexOf('<div id="modal-film-wizard"');
  const sDoc = createMockDom(html.slice(mStart, html.indexOf('<!--', mStart)));
  const dDoc = createMockDom();
  const xssTitle = '<img src=x onerror=alert(1)>';
  const xssPlot = '<script>boom()</script> Eine ruhige Handlung.';
  let metaFetchHandler = async () => jr({
    provider_order: ['tmdb'],
    providers: {
      tmdb: {
        provider: 'tmdb', movie_id: '550', status: 'ok',
        fields: { title: xssTitle, year: '1999', fsk: '12', genres: ['<b>Drama</b>', 'Thriller'], plot: xssPlot },
      },
    },
  });
  let searchFetchHandler = async () => jr([]);
  const fetchMock = async (url, opts) => {
    if (url.startsWith('/api/metadata/fetch')) return metaFetchHandler(url, opts);
    if (url.startsWith('/api/search')) return searchFetchHandler(url, opts);
    return jr({});
  };
  const wiz = createFilmWizard({ document: dDoc, fetch: fetchMock });

  for (const doc of [sDoc, dDoc]) {
    for (const id of COMPACT_IDS) assert.ok(doc.getElementById(id), `Missing #${id}`);
    const step2 = doc.getElementById('mw-wizard-step-2');
    const legacyHeader = step2.querySelector('.mw-wizard-meta-header');
    assert.ok(legacyHeader, 'Legacy .mw-wizard-meta-header container missing');
    assert.equal(legacyHeader.classList.contains('hidden'), true, '.mw-wizard-meta-header must be hidden');
    assert.equal(legacyHeader.getAttribute('aria-hidden'), 'true');
    assert.ok(legacyHeader.querySelector('#mw-wizard-selected-info'), '#mw-wizard-selected-info must remain in legacy header');
    assert.equal(legacyHeader.querySelector('#mw-wizard-provider-badge'), null, '#mw-wizard-provider-badge must not stay in legacy header');

    const card = doc.getElementById('mw-wizard-meta-compact-card');
    const cardIdx = step2.children.indexOf(card);
    const hostIdx = step2.children.indexOf(doc.getElementById('mw-wizard-nfo-editor-container'));
    assert.ok(cardIdx >= 0 && hostIdx === cardIdx + 1, 'Compact card must sit directly before editor host');
    assert.equal(card.getAttribute('aria-label'), 'Metadaten-Vorschau');

    const actions = card.querySelector('.mw-wizard-meta-compact-actions');
    assert.ok(actions, '.mw-wizard-meta-compact-actions missing inside compact card');
    assert.equal(actions.querySelector('#mw-wizard-provider-badge'), doc.getElementById('mw-wizard-provider-badge'));
    assert.equal(actions.querySelector('#mw-wizard-meta-toggle-btn'), doc.getElementById('mw-wizard-meta-toggle-btn'));
    assert.equal(doc.getElementById('mw-wizard-meta-toggle-btn').getAttribute('aria-controls'), 'mw-wizard-nfo-editor-container');
    assert.equal(doc.getElementById('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');

    const popover = card.querySelector('#mw-wizard-meta-plot-popover');
    assert.ok(popover, '#mw-wizard-meta-plot-popover missing inside compact card');
    assert.equal(popover.getAttribute('role'), 'tooltip');
    assert.equal(popover.getAttribute('aria-hidden'), 'true');
    assert.equal(popover.classList.contains('hidden'), true);
  }

  wiz.open({ projectName: 'Fight.Club.1999.mkv', query: 'Fight Club', autoSearch: false });
  await wiz.selectMovieInWizard({ id: '550', name: 'Fight Club', provider: 'tmdb' }, true);

  const $ = (id) => dDoc.getElementById(id);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-compact-card').classList.contains('is-expanded'), false);
  assert.equal($('mw-wizard-meta-compact-edit-label').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-provider-badge').textContent, 'TMDB');
  assert.equal($('mw-wizard-provider-badge').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-meta-toggle-btn').textContent, 'Metadaten bearbeiten ▾');
  assert.equal($('mw-wizard-meta-compact-title').textContent, `${xssTitle} (1999)`);
  assert.equal($('mw-wizard-meta-compact-title').children.length, 0);
  assert.equal($('mw-wizard-meta-compact-fsk').textContent, 'FSK 12');
  assert.equal($('mw-wizard-meta-compact-fsk').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-compact-fsk-missing').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-compact-genres').textContent, '<b>Drama</b>, Thriller');
  assert.equal($('mw-wizard-meta-compact-genres').children.length, 0);
  assert.equal($('mw-wizard-meta-compact-plot').textContent, xssPlot);
  assert.equal($('mw-wizard-meta-compact-plot').children.length, 0);

  // Provider badge remains visible in expanded state as well
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-meta-compact-card').classList.contains('is-expanded'), true);
  assert.equal($('mw-wizard-provider-badge').textContent, 'TMDB');
  assert.equal($('mw-wizard-provider-badge').classList.contains('hidden'), false);

  // FSK "0" counts as valid filled required field -> stays collapsed
  metaFetchHandler = async () => jr({
    provider_order: ['tmdb'],
    providers: {
      tmdb: {
        provider: 'tmdb', movie_id: '551', status: 'ok',
        fields: { title: 'Bambi', year: '1942', fsk: '0', genres: ['Animation'], plot: 'Ein Rehkitz.' },
      },
    },
  });
  await wiz.selectMovieInWizard({ id: '551', name: 'Bambi', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-meta-compact-fsk').textContent, 'FSK 0');
  assert.equal($('mw-wizard-meta-compact-fsk-missing').classList.contains('hidden'), true);

  // Multi-provider TMDb + OFDb with complete fields stays collapsed, shows badge, and opens comparison on click
  metaFetchHandler = async () => jr({
    provider_order: ['tmdb', 'ofdb'],
    providers: {
      tmdb: { provider: 'tmdb', movie_id: '10', status: 'ok', fields: { title: 'Matrix', year: '1999', fsk: '16', genres: ['Sci-Fi'], plot: 'Neo' } },
      ofdb: { provider: 'ofdb', movie_id: '20', status: 'ok', fields: { title: 'Matrix', year: '1999', fsk: '16', genres: ['Action'], plot: 'Neo OFDb' } },
    },
  });
  await wiz.selectMovieInWizard(
    { id: '10', name: 'Matrix', provider: 'tmdb' },
    true,
    [{ id: '20', name: 'Matrix', provider: 'ofdb' }]
  );
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-provider-badge').textContent, 'TMDb + OFDb');
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.ok($('mw-wizard-nfo-editor-container').querySelector('.mw-wizard-provider-badge'), 'Provider comparison controls visible on expand');

  // Auto-pairing in Step 1 (findCounterpartInSearchResults) stays collapsed when all required fields are present
  let fetchedProvidersPayload = null;
  searchFetchHandler = async () => jr([
    { id: '10', name: 'Matrix (1999)', year: '1999', provider: 'tmdb' },
    { id: '20', name: 'Matrix (1999)', year: '1999', provider: 'ofdb' },
  ]);
  metaFetchHandler = async (_url, opts) => {
    fetchedProvidersPayload = JSON.parse(opts.body).providers;
    return jr({
      provider_order: ['tmdb', 'ofdb'],
      providers: {
        tmdb: { provider: 'tmdb', movie_id: '10', status: 'ok', fields: { title: 'Matrix', year: '1999', fsk: '16', genres: ['Sci-Fi'], plot: 'Neo' } },
        ofdb: { provider: 'ofdb', movie_id: '20', status: 'ok', fields: { title: 'Matrix', year: '1999', fsk: '16', genres: ['Action'], plot: 'Neo OFDb' } },
      },
    });
  };
  wiz.open({ projectName: 'Matrix.1999.mkv', query: 'Matrix', autoSearch: false });
  await wiz.performSearch('Matrix');
  const firstResultRow = $('mw-wizard-search-results').querySelector('.mw-wizard-search-item');
  assert.ok(firstResultRow, 'Expected search result row');
  firstResultRow.click();
  await flush();
  assert.deepEqual(fetchedProvidersPayload.map((p) => p.provider), ['tmdb', 'ofdb']);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-provider-badge').textContent, 'TMDb + OFDb');

  // Partial success (TMDb ok with complete fields, OFDb error) keeps Teil-Erfolg badge visible & stays collapsed
  metaFetchHandler = async () => jr({
    provider_order: ['tmdb', 'ofdb'],
    providers: {
      tmdb: { provider: 'tmdb', movie_id: '10', status: 'ok', fields: { title: 'Matrix', year: '1999', fsk: '16', genres: ['Sci-Fi'], plot: 'Neo' } },
      ofdb: { provider: 'ofdb', movie_id: '20', status: 'error', error: 'timeout' },
    },
  });
  await wiz.selectMovieInWizard(
    { id: '10', name: 'Matrix', provider: 'tmdb' },
    true,
    [{ id: '20', name: 'Matrix', provider: 'ofdb' }]
  );
  assert.match($('mw-wizard-provider-badge').textContent, /Teil-Erfolg/);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
});

test('AK2: Auto-expand on manual/error/any missing Film field (no loading flicker, no focus theft) & missing-FSK pill', async () => {
  let metaHandler = async () => jr({});
  const doc = createMockDom();
  const $ = (id) => doc.getElementById(id);
  const wiz = createFilmWizard({
    document: doc,
    fetch: async (url, opts) => (url.startsWith('/api/metadata/fetch') ? metaHandler(url, opts) : jr({})),
  });

  // 1. Manual button & manual nextStep auto-open (provider badge visible inside unified card)
  wiz.open({ projectName: 'HomeVideo.mkv', query: 'Urlaub', autoSearch: false });
  $('mw-wizard-manual-btn').click();
  assert.deepEqual([
    $('mw-wizard-nfo-editor-container').classList.contains('hidden'),
    $('mw-wizard-meta-compact-card').classList.contains('is-expanded'),
    $('mw-wizard-meta-compact-edit-label').classList.contains('hidden'),
    $('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'),
    $('mw-wizard-meta-toggle-btn').textContent,
    $('mw-wizard-provider-badge').textContent,
  ], [false, true, false, 'true', 'Vorschau einklappen ▴', 'Metadaten manuell eintragen']);

  wiz.open({ projectName: 'ManualNext.mkv', query: 'Manuell', autoSearch: false });
  wiz.nextStep();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  assert.equal($('mw-wizard-provider-badge').textContent, 'Metadaten manuell eintragen');

  // 2. Metadata fetch failures (HTTP 500, exception, okProviders === 0) auto-open & show error badge
  metaHandler = async () => jr({ error: 'Serverfehler' }, 500);
  await wiz.selectMovieInWizard({ id: '11', name: 'FailHTTP', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  assert.equal($('mw-wizard-provider-badge').textContent, 'Nicht erreichbar');

  metaHandler = async () => { throw new Error('Network down'); };
  await wiz.selectMovieInWizard({ id: '12', name: 'FailNet', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-provider-badge').textContent, 'Nicht erreichbar');

  metaHandler = async () => jr({
    provider_order: ['tmdb'],
    providers: { tmdb: { provider: 'tmdb', movie_id: '13', status: 'error', error: 'timeout' } },
  });
  await wiz.selectMovieInWizard({ id: '13', name: 'FailZeroOk', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-provider-badge').textContent, 'Nicht erreichbar');

  // 3. No loading flicker while in-flight & no focus theft when auto-expanding after load
  const focusSentinel = $('mw-wizard-meta-toggle-btn');
  let resolveSlow;
  metaHandler = () => new Promise((r) => { resolveSlow = r; });
  const slowP = wiz.selectMovieInWizard({ id: '14', name: '', provider: 'tmdb' }, true);
  doc.activeElement = focusSentinel;
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-meta-compact-title').textContent, 'Metadaten werden geladen…');
  assert.match($('mw-wizard-provider-badge').textContent, /Lade Metadaten\.\.\./);
  assert.equal($('mw-wizard-meta-compact-fsk-missing').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-compact-genres').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-compact-plot').classList.contains('hidden'), true);
  resolveSlow(jr({
    provider_order: ['tmdb'],
    providers: { tmdb: { provider: 'tmdb', movie_id: '14', status: 'ok', fields: { title: '', year: '2020', fsk: '0', genres: ['Drama'], plot: 'Handlung' } } },
  }));
  await slowP;
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  assert.equal(doc.activeElement, focusSentinel, 'Auto-expand must not steal focus');
  assert.equal($('mw-wizard-meta-compact-title').textContent, 'Ohne Titel');
  assert.equal($('mw-wizard-meta-compact-fsk').textContent, 'FSK 0');

  // 4. Every individual missing required Film field (title, year, plot, genres, fsk) auto-expands without focus theft
  const fullMovieFields = { title: 'Vollständig', year: '2022', plot: 'Gute Handlung', genres: ['Drama'], fsk: '12' };
  for (const [missingKey, overrideVal] of [
    ['title', ''],
    ['year', ''],
    ['plot', ''],
    ['genres', []],
    ['fsk', ''],
  ]) {
    metaHandler = async () => jr({
      provider_order: ['tmdb'],
      providers: { tmdb: { provider: 'tmdb', movie_id: `miss-${missingKey}`, status: 'ok', fields: { ...fullMovieFields, [missingKey]: overrideVal } } },
    });
    doc.activeElement = focusSentinel;
    await wiz.selectMovieInWizard({ id: `miss-${missingKey}`, name: missingKey === 'title' ? '' : 'Vollständig', provider: 'tmdb' }, true);
    assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false, `Missing ${missingKey} must auto-expand in Film mode`);
    assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true', `Missing ${missingKey} aria-expanded`);
    assert.equal(doc.activeElement, focusSentinel, `Missing ${missingKey} must not steal focus`);
  }

  // 5. After manual collapse with missing FSK, #mw-wizard-meta-compact-fsk-missing appears and focuses #mw-wizard-nfo-fsk on click
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-meta-compact-fsk').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-compact-fsk-missing').classList.contains('hidden'), false);

  $('mw-wizard-meta-compact-fsk-missing').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  assert.equal(doc.activeElement, $('mw-wizard-nfo-fsk'));
});

test('AK3 (Doku): Empty FSK stays compact in Doku mode, other missing fields expand, setMediaType() syncs Step 2', async () => {
  let metaHandler = async () => jr({});
  const doc = createMockDom();
  const $ = (id) => doc.getElementById(id);
  const wiz = createFilmWizard({
    document: doc,
    fetch: async (url, opts) => (url.startsWith('/api/metadata/fetch') ? metaHandler(url, opts) : jr({})),
  });

  // Mediathek hit in Doku mode without FSK stays collapsed and shows FSK missing pill
  const fullDokuFields = { title: 'Planet Erde', year: '2024', plot: 'Naturdokumentation über Gebirge.', genres: ['Dokumentation'], fsk: '' };
  metaHandler = async () => jr({
    provider_order: ['mediathek'],
    providers: { mediathek: { provider: 'mediathek', movie_id: 'med-1', status: 'ok', fields: fullDokuFields } },
  });
  wiz.open({ projectName: 'Planet_Erde.mp4', query: 'Planet Erde', mediaType: 'doku', autoSearch: false });
  await wiz.selectMovieInWizard({ id: 'med-1', name: 'Planet Erde', provider: 'mediathek' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-meta-compact-fsk').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-compact-fsk-missing').classList.contains('hidden'), false);

  // Switching Doku -> Film in Step 2 immediately expands due to missing FSK; Film -> Doku collapses again
  wiz.setMediaType('movie');
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  wiz.setMediaType('doku');
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-meta-compact-fsk-missing').classList.contains('hidden'), false);

  // Clicking FSK missing pill in Doku mode opens editor and focuses #mw-wizard-nfo-fsk
  $('mw-wizard-meta-compact-fsk-missing').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal(doc.activeElement, $('mw-wizard-nfo-fsk'));

  // Missing title, year, plot, or genres in Doku mode auto-expands
  for (const [missingKey, overrideVal] of [
    ['title', ''],
    ['year', ''],
    ['plot', ''],
    ['genres', []],
  ]) {
    metaHandler = async () => jr({
      provider_order: ['mediathek'],
      providers: { mediathek: { provider: 'mediathek', movie_id: `doku-${missingKey}`, status: 'ok', fields: { ...fullDokuFields, [missingKey]: overrideVal } } },
    });
    await wiz.selectMovieInWizard({ id: `doku-${missingKey}`, name: missingKey === 'title' ? '' : 'Planet Erde', provider: 'mediathek' }, true);
    assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false, `Missing ${missingKey} must auto-expand in Doku mode`);
    assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  }
});

test('AK3: Zero input loss across toggle cycles, Step-4/overrides sync, background-update immunity & queue/reopen reset', async () => {
  let resolveScan;
  const doc = createMockDom();
  const $ = (id) => doc.getElementById(id);
  const fetchMock = async (url) => {
    if (url.startsWith('/api/metadata/fetch')) {
      return jr({
        provider_order: ['tmdb'],
        providers: {
          tmdb: {
            provider: 'tmdb', movie_id: '77', status: 'ok',
            fields: { title: 'Inception', year: '2010', fsk: '12', genres: ['Sci-Fi'], plot: 'Alter Plot' },
          },
        },
      });
    }
    if (url.startsWith('/api/scan-project')) {
      return new Promise((r) => { resolveScan = r; });
    }
    if (url === '/api/preview_process') {
      return jr({ destination: '/nas/Filme/Inception Director (2011)', renames: [{ old: 'a.mkv', new: 'b.mkv' }], subs: [], junk: [] });
    }
    return jr({});
  };

  const wiz = createFilmWizard({ document: doc, fetch: fetchMock });
  wiz.open({ projectName: 'Inception.2010.mkv', query: 'Inception', autoSearch: false });
  await wiz.selectMovieInWizard({ id: '77', name: 'Inception', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);

  // Open editor via toggle, edit all 5 fields
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);

  const editField = (id, val, ev = 'input') => {
    const el = $(id);
    el.value = val;
    el.dispatchEvent(ev);
  };
  editField('mw-wizard-nfo-title', 'Inception Director');
  editField('mw-wizard-nfo-year', '2011');
  editField('mw-wizard-nfo-fsk', '16', 'change');
  editField('mw-wizard-nfo-genres', 'Thriller, Mystery');
  editField('mw-wizard-nfo-plot', 'Neue Traumebene im Schnitt.');

  // Delayed /api/scan-project & setProjectContext must neither collapse open editor nor overwrite user edits
  resolveScan(jr({
    local_metadata: { title: 'Scan-Titel', year: '2009', genres: ['Doku'], plot: 'Scan-Plot' },
    file_duration_seconds: 8880,
  }));
  await flush();
  wiz.setProjectContext({
    projectName: 'Inception.2010.mkv',
    localMetadata: { title: 'Context-Titel', year: '2008', genres: ['Krimi'], plot: 'Context-Plot' },
  });

  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');
  assert.equal($('mw-wizard-nfo-title').value, 'Inception Director');
  assert.equal($('mw-wizard-nfo-plot').value, 'Neue Traumebene im Schnitt.');

  // Collapse -> focus returns to toggle button; live preview reflects all user edits
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal(doc.activeElement, $('mw-wizard-meta-toggle-btn'));
  assert.equal($('mw-wizard-meta-compact-title').textContent, 'Inception Director (2011)');
  assert.equal($('mw-wizard-meta-compact-fsk').textContent, 'FSK 16');
  assert.equal($('mw-wizard-meta-compact-genres').textContent, 'Thriller, Mystery');
  assert.equal($('mw-wizard-meta-compact-plot').textContent, 'Neue Traumebene im Schnitt.');

  // Toggle open & closed again -> zero input loss
  $('mw-wizard-meta-toggle-btn').click();
  $('mw-wizard-meta-toggle-btn').click();
  assert.deepEqual(wiz.nfoEditor.buildWizardMovieOverrides(), {
    movie: {
      title: 'Inception Director',
      year: '2011',
      plot: 'Neue Traumebene im Schnitt.',
      fsk: '16',
      genres: ['Thriller', 'Mystery'],
    },
  });

  // Step 4 summary + payload reflect all edits
  wiz.goToStep(4);
  assert.equal($('mw-wizard-result-title').textContent, 'Inception Director (2011)');
  assert.match($('mw-wizard-summary').textContent, /FSK 16/);
  assert.match($('mw-wizard-summary').textContent, /Thriller, Mystery/);
  assert.match($('mw-wizard-summary').textContent, /Neue Traumebene im Schnitt\./);
  assert.equal(wiz.buildMovieBasePayload().movie_name, 'Inception Director (2011)');

  // skipCurrentStep() in Step 2 resets via resetToInitial() and refreshes compact preview
  wiz.goToStep(2);
  wiz.skipCurrentStep();
  assert.equal($('mw-wizard-meta-compact-title').textContent, 'Inception (2010)');
  assert.equal($('mw-wizard-meta-compact-fsk').textContent, 'FSK 12');

  // User manually collapsing an auto-opened manual editor stays collapsed after delayed setProjectContext
  wiz.open({ projectName: 'ManualStayClosed.mkv', query: 'Eigenbau', autoSearch: false });
  $('mw-wizard-manual-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  wiz.setProjectContext({ projectName: 'ManualStayClosed.mkv', localMetadata: { plot: 'Lokal' } });
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);

  // Queue switch resets toggle state cleanly for next movie
  wiz.open({
    queue: [
      { projectName: 'Film1.mkv', query: 'Film 1' },
      { projectName: 'Film2.mkv', query: 'Film 2' },
    ],
    autoSearch: false,
  });
  await wiz.selectMovieInWizard({ id: '77', name: 'Inception', provider: 'tmdb' }, true);
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  wiz.skipQueueMovie();
  await wiz.selectMovieInWizard({ id: '77', name: 'Inception', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
});

test('AK4b: Auto-expanded editor stays open on typing, delayed scan/setProjectContext & goToStep(2); Retry collapses cleanly', async () => {
  let resolveScan;
  let shouldFailMeta = false;
  let metaFields = { title: 'Fehlender Plot', year: '2021', fsk: '12', genres: ['Drama'], plot: '' };
  const doc = createMockDom();
  const $ = (id) => doc.getElementById(id);
  const wiz = createFilmWizard({
    document: doc,
    fetch: async (url) => {
      if (url.startsWith('/api/metadata/fetch')) {
        if (shouldFailMeta) return jr({ error: 'Timeout' }, 503);
        return jr({
          provider_order: ['tmdb'],
          providers: { tmdb: { provider: 'tmdb', movie_id: '88', status: 'ok', fields: metaFields } },
        });
      }
      if (url.startsWith('/api/scan-project')) {
        return new Promise((r) => { resolveScan = r; });
      }
      return jr({});
    },
  });

  wiz.open({ projectName: 'Fehlender.Plot.2021.mkv', query: 'Fehlender Plot', autoSearch: false });
  await wiz.selectMovieInWizard({ id: '88', name: 'Fehlender Plot', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');

  // Delayed /api/scan-project filling the missing field must NOT collapse the auto-opened editor
  resolveScan(jr({
    local_metadata: { plot: 'Aus lokaler Datei ergänzt.' },
    file_duration_seconds: 5400,
  }));
  await flush();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');

  // Delayed setProjectContext and re-calling goToStep(2) while on Step 2 must NOT collapse it
  wiz.setProjectContext({
    projectName: 'Fehlender.Plot.2021.mkv',
    localMetadata: { plot: 'Aus Context ergänzt.' },
  });
  wiz.goToStep(2);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');

  // Typing the missing field must NOT snap the editor shut
  const plotInput = $('mw-wizard-nfo-plot');
  plotInput.value = 'Selbst eingetippte Handlung.';
  plotInput.dispatchEvent('input');
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'true');

  // Retry after fetch failure with now-complete metadata cleanly collapses back into compact card
  shouldFailMeta = true;
  wiz.open({ projectName: 'RetryTest.2022.mkv', query: 'RetryTest', autoSearch: false });
  await wiz.selectMovieInWizard({ id: '89', name: 'RetryTest', provider: 'tmdb' }, true);
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), false);
  assert.equal($('mw-wizard-provider-badge').textContent, 'Nicht erreichbar');

  shouldFailMeta = false;
  metaFields = { title: 'RetryTest', year: '2022', fsk: '12', genres: ['Thriller'], plot: 'Komplette Handlung.' };
  $('mw-wizard-error-retry').click();
  await flush();
  assert.equal($('mw-wizard-nfo-editor-container').classList.contains('hidden'), true);
  assert.equal($('mw-wizard-meta-toggle-btn').getAttribute('aria-expanded'), 'false');
  assert.equal($('mw-wizard-provider-badge').textContent, 'TMDB');
});

test('AK4: 5-theme WCAG-AA contrast, popover & light badge, Mobile 36px/align-self, strict forced-colors, ?v=178 sync, budgets & ROADMAP #134', () => {
  const css = rd('gui/static/style.css');
  const marker = '/* ROADMAP #134: Film-Wizard Step 2 Compact Metadata Preview */';
  const idx = css.indexOf(marker);
  assert.ok(idx >= 0, 'ROADMAP #134 CSS section missing');
  const s134 = css.slice(idx);

  // Forbidden constructs check
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(s134), false);
  assert.match(s134, /\.mw-wizard-meta-header\.hidden\s*\{\s*display:\s*none;\s*\}/);
  assert.match(s134, /\.mw-wizard-editor-host\.hidden\s*\{\s*display:\s*none;\s*\}/);
  assert.match(s134, /\.mw-wizard-meta-compact-actions\s*\{[\s\S]*display:\s*inline-flex/);
  assert.match(s134, /body\.theme-superfood-light\s+\.mw-wizard-meta-compact-card\s+\.mw-wizard-badge\s*\{[\s\S]*color:\s*var\(--primary\)/);
  assert.match(s134, /\.mw-wizard-meta-plot-popover\s*\{[\s\S]*position:\s*fixed[\s\S]*z-index:\s*1000015[\s\S]*background:\s*var\(--bg-surface\)[\s\S]*color:\s*var\(--text-main\)/);
  assert.match(s134, /\.mw-wizard-meta-plot-popover\.hidden\s*\{\s*display:\s*none;\s*\}/);
  assert.match(s134, /\.mw-wizard-meta-compact-plot\.is-truncated:focus-visible/);
  assert.match(s134, /\.mw-wizard-meta-toggle-btn:focus-visible/);
  assert.match(s134, /\.mw-wizard-meta-compact-pill-warn:focus-visible/);
  assert.match(s134, /@media\s*\(max-width:\s*640px\)[\s\S]*\.mw-wizard-meta-compact-top\s*\{[\s\S]*flex-direction:\s*column/);
  assert.match(s134, /@media\s*\(max-width:\s*640px\)[\s\S]*\.mw-wizard-meta-compact-edit-label\s*\{[\s\S]*align-self:\s*flex-start/);
  assert.match(s134, /@media\s*\(max-width:\s*640px\)[\s\S]*min-height:\s*36px/);

  // Strict forced-colors single-keyword check
  const fcBlocks = [];
  for (const hm of s134.matchAll(/@media\s*\(forced-colors:\s*active\)\s*\{/g)) {
    let depth = 1, pos = hm.index + hm[0].length;
    while (pos < s134.length && depth > 0) {
      if (s134[pos] === '{') depth += 1;
      else if (s134[pos] === '}') depth -= 1;
      pos += 1;
    }
    assert.equal(depth, 0);
    fcBlocks.push(s134.slice(hm.index + hm[0].length, pos - 1));
  }
  assert.ok(fcBlocks.length >= 1, 'forced-colors block missing');
  const fcText = fcBlocks.join('\n');
  assert.match(fcText, /\.mw-wizard-meta-plot-popover\s*\{[\s\S]*background:\s*Canvas[\s\S]*color:\s*CanvasText/);
  assert.match(fcText, /\.mw-wizard-meta-compact-card\s+\.mw-wizard-badge\s*\{[\s\S]*background:\s*Canvas[\s\S]*color:\s*CanvasText/);
  const sysCol = /^(?:ButtonFace|ButtonText|ButtonBorder|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText)$/i;
  for (const m of fcText.matchAll(/(?:^|[;{\s])(color|background|outline|outline-color)\s*:\s*([^;}\n]+)/gi)) {
    assert.match(m[2].trim(), sysCol, `forced-colors ${m[1]} must use single system keyword, got: ${m[2]}`);
  }

  // 5-theme WCAG-AA contrast check parsed from style.css tokens
  const extractBlock = (sel) => {
    const start = css.indexOf(sel);
    assert.ok(start >= 0, `Theme selector ${sel} missing`);
    const open = css.indexOf('{', start);
    let depth = 1, pos = open + 1;
    while (pos < css.length && depth > 0) {
      if (css[pos] === '{') depth += 1;
      else if (css[pos] === '}') depth -= 1;
      pos += 1;
    }
    const vars = {};
    for (const vm of css.slice(open + 1, pos - 1).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      vars[vm[1]] = vm[2].trim();
    }
    return vars;
  };
  const rootVars = extractBlock(':root');
  const parseColor = (raw, vars, bgRgb = [0, 0, 0]) => {
    const val = raw.startsWith('var(') ? vars[raw.slice(4, -1).trim()] : raw;
    if (val.startsWith('#')) {
      const h = val.slice(1);
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    const rgba = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([0-9.]+))?\s*\)/i);
    assert.ok(rgba, `Unsupported token color: ${val}`);
    const a = rgba[4] !== undefined ? Number(rgba[4]) : 1;
    return [0, 1, 2].map((i) => Math.round(Number(rgba[i + 1]) * a + bgRgb[i] * (1 - a)));
  };
  const lum = ([r, g, b]) => {
    const f = (v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (c1, c2) => {
    const l1 = lum(c1), l2 = lum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  for (const themeSel of [
    'body.theme-deep-space',
    'body.theme-nordic-slate',
    'body.theme-amber-warmth',
    'body.theme-apple-black',
    'body.theme-superfood-light',
  ]) {
    const vars = { ...rootVars, ...extractBlock(themeSel) };
    assert.match(vars['--bg-surface'], /^#[0-9a-f]{6}$/i, `${themeSel}: --bg-surface must be opaque hex for popover`);
    const bgSurface = parseColor(vars['--bg-surface'], vars);
    const bgInput = parseColor(vars['--bg-input'], vars, bgSurface);
    const textMain = parseColor(vars['--text-main'], vars, bgSurface);
    const textMuted = parseColor(vars['--text-muted'], vars, bgSurface);
    const primary = parseColor(vars['--primary'], vars, bgSurface);
    const warnBg = parseColor(vars['--warning-strong'], vars, bgSurface);
    const warnHover = parseColor(vars['--warning-strong-hover'], vars, bgSurface);
    const warnFg = parseColor(vars['--text-on-warning'], vars, warnBg);

    assert.ok(contrast(textMain, bgSurface) >= 4.5, `${themeSel}: --text-main on --bg-surface (card & popover) < 4.5`);
    assert.ok(contrast(textMuted, bgSurface) >= 4.5, `${themeSel}: --text-muted on --bg-surface < 4.5`);
    assert.ok(contrast(textMain, bgInput) >= 4.5, `${themeSel}: --text-main on --bg-input < 4.5`);
    assert.ok(contrast(warnFg, warnBg) >= 4.5, `${themeSel}: warning pill contrast < 4.5`);
    assert.ok(contrast(warnFg, warnHover) >= 4.5, `${themeSel}: warning pill hover contrast < 4.5`);
    assert.ok(contrast(primary, bgSurface) >= 3.0, `${themeSel}: focus ring --primary on --bg-surface < 3.0`);
    if (themeSel === 'body.theme-superfood-light') {
      assert.ok(contrast(primary, bgInput) >= 4.5, `${themeSel}: provider badge --primary on --bg-input < 4.5`);
    }
  }

  // Synchronous ?v= >= 176 across all 9 static production files & zero ?v=172..?v=175 leftovers in gui/static/
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 176, `Expected ?v>=176, got ${v}`);
  const html = rd('gui/static/index.html');
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.match(html, /href="utilities\.css\?v=1"/);
  const syncedJsFiles = [
    'gui/static/app.js',
    'gui/static/js/film_wizard.js',
    'gui/static/js/nfo_editor.js',
    'gui/static/js/nfo_ui.js',
    'gui/static/js/series_wizard.js',
    'gui/static/js/tags_batch_ui.js',
    'gui/static/js/tags_manage_ui.js',
    'gui/static/js/tags_modal_ui.js',
  ];
  for (const rel of syncedJsFiles) {
    assert.ok(rd(rel).includes(`?v=${v}`), `Expected ?v=${v} in ${rel}`);
  }
  const walkStatic = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walkStatic(p) : [p];
  });
  for (const f of walkStatic(path.join(ROOT, 'gui/static'))) {
    if (/\.(html|js|css)$/i.test(f)) {
      const content = fs.readFileSync(f, 'utf8');
      for (const oldV of ['?v=172', '?v=173', '?v=174', '?v=175', '?v=178', '?v=177']) {
        assert.equal(content.includes(oldV), false, `Leftover ${oldV} in ${f}`);
      }
    }
  }

  // nfo_editor.js <= 1073 (1070) & 7-file production line budget <= 7105
  const nfoLines = rd('gui/static/js/nfo_editor.js').replace(/\n$/, '').split('\n').length;
  assert.ok(nfoLines <= 1073, `nfo_editor.js line budget exceeded: ${nfoLines}`);
  const budgetFiles = [
    'gui/core/collections.py',
    'gui/core/emby_connector.py',
    'gui/core/emby_pending.py',
    'gui/core/collection_artwork.py',
    'gui/core/collection_matcher.py',
    'gui/static/js/nfo_editor.js',
    'gui/static/js/collections_ui.js',
  ];
  const totalLines = budgetFiles.reduce((sum, f) => sum + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(totalLines <= 7105, `7-file production line budget exceeded: ${totalLines}`);

  // ROADMAP #134 marked erledigt and documents both ?v=174 and ?v=178 Nachzug
  const rm = rd('ROADMAP.md');
  const rm134 = rm.indexOf('## 134.');
  assert.ok(rm134 >= 0, 'ROADMAP.md missing ## 134.');
  assert.match(rm.slice(rm134), /- \[x\] \*\*Status:\*\* erledigt/);
  assert.match(rm.slice(rm134), /\?v=174/);
  assert.match(rm.slice(rm134), /\?v=178/);
});

test('AK5: Plot popover truncation gate, 180ms hover delay, hoverable, focus, Escape dismiss, XSS & delayed-layout sync', async () => {
  const timers = createFakeTimers();
  const doc = createMockDom();
  const $ = (id) => doc.getElementById(id);
  const xssLongPlot = '<img src=x onerror=alert(1)> Eine sehr lange Handlung über zwei Zeilen hinaus, die im schwebenden Popover vollständig und sicher angezeigt werden soll.';
  let currentPlot = 'Kurzer Plot.';

  const winListeners = {};
  const fakeWindow = {
    innerWidth: 1024,
    innerHeight: 700,
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    dispatch(ev) { (winListeners[ev] || []).forEach((fn) => fn()); },
  };

  const wiz = createFilmWizard({
    document: doc,
    window: fakeWindow,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    fetch: async (url) => {
      if (url.startsWith('/api/metadata/fetch')) {
        return jr({
          provider_order: ['tmdb'],
          providers: {
            tmdb: {
              provider: 'tmdb', movie_id: '99', status: 'ok',
              fields: { title: "Otto's Eleven", year: '2010', fsk: '0', genres: ['Komödie'], plot: currentPlot },
            },
          },
        });
      }
      return jr({});
    },
  });

  const plotEl = $('mw-wizard-meta-compact-plot');
  const popEl = $('mw-wizard-meta-plot-popover');
  const bodyEl = wiz.modalOverlay.querySelector('.mw-wizard-body');
  let anchorRect = { top: 200, bottom: 240, left: 80, width: 520, height: 40 };
  plotEl.getBoundingClientRect = () => anchorRect;
  popEl.getBoundingClientRect = () => ({ width: 520, height: 140 });

  // 1. Short non-truncated plot -> never gets .is-truncated / tabindex / title, never opens popover
  plotEl.scrollHeight = 36;
  plotEl.clientHeight = 36;
  plotEl.setAttribute('title', 'legacy-tooltip');
  wiz.open({ projectName: 'Ottos.Eleven.2010.mkv', query: "Otto's Eleven", autoSearch: false });
  await wiz.selectMovieInWizard({ id: '99', name: "Otto's Eleven", provider: 'tmdb' }, true);

  assert.equal(plotEl.classList.contains('is-truncated'), false);
  assert.equal(plotEl.getAttribute('tabindex'), null);
  assert.equal(plotEl.getAttribute('aria-describedby'), null);
  assert.equal(plotEl.getAttribute('title'), null);
  plotEl.dispatchEvent('mouseenter');
  timers.advance(300);
  assert.equal(popEl.classList.contains('hidden'), true);
  assert.equal(popEl.getAttribute('aria-hidden'), 'true');
  plotEl.dispatchEvent('mouseleave');
  plotEl.dispatchEvent('focus');
  assert.equal(popEl.classList.contains('hidden'), true);
  plotEl.dispatchEvent('blur');

  // 2. Truncated plot with XSS -> 180ms hover delay, hoverable, Escape dismiss, positioning & cleanup
  currentPlot = xssLongPlot;
  plotEl.scrollHeight = 112;
  plotEl.clientHeight = 40;
  await wiz.selectMovieInWizard({ id: '99', name: "Otto's Eleven", provider: 'tmdb' }, true);

  assert.equal(plotEl.classList.contains('is-truncated'), true);
  assert.equal(plotEl.getAttribute('tabindex'), '0');
  assert.equal(plotEl.getAttribute('aria-describedby'), 'mw-wizard-meta-plot-popover');
  assert.equal(plotEl.getAttribute('title'), null);

  // Brief hover (< 180ms) cancelled by mouseleave must not open
  plotEl.dispatchEvent('mouseenter');
  timers.advance(179);
  assert.equal(popEl.classList.contains('hidden'), true);
  plotEl.dispatchEvent('mouseleave');
  timers.advance(200);
  assert.equal(popEl.classList.contains('hidden'), true);

  // Sustained hover >= 180ms opens XSS-safe popover positioned below anchor
  plotEl.dispatchEvent('mouseenter');
  timers.advance(179);
  assert.equal(popEl.classList.contains('hidden'), true);
  timers.advance(1);
  assert.equal(popEl.classList.contains('hidden'), false);
  assert.equal(popEl.getAttribute('aria-hidden'), 'false');
  assert.equal(popEl.textContent, xssLongPlot);
  assert.equal(popEl.children.length, 0);
  assert.equal(popEl.style.top, '246px');
  assert.equal(popEl.style.left, '80px');
  assert.equal(popEl.style.width, '520px');

  // Hoverable: moving from plot to popover keeps popover open; leaving popover closes after 120ms grace
  plotEl.dispatchEvent('mouseleave');
  timers.advance(60);
  assert.equal(popEl.classList.contains('hidden'), false);
  popEl.dispatchEvent('mouseenter');
  timers.advance(250);
  assert.equal(popEl.classList.contains('hidden'), false);
  popEl.dispatchEvent('mouseleave');
  timers.advance(119);
  assert.equal(popEl.classList.contains('hidden'), false);
  timers.advance(1);
  assert.equal(popEl.classList.contains('hidden'), true);
  assert.equal(popEl.getAttribute('aria-hidden'), 'true');

  // Flips above anchor when viewport space below is insufficient
  anchorRect = { top: 600, bottom: 640, left: 80, width: 520, height: 40 };
  plotEl.dispatchEvent('focus');
  assert.equal(popEl.classList.contains('hidden'), false);
  assert.equal(popEl.style.top, '454px');

  // Escape dismisses ONLY popover, keeping wizard modal open
  let prevented = false;
  let stopped = false;
  const escHandled = wiz.handleEscapeKey({
    key: 'Escape',
    preventDefault: () => { prevented = true; },
    stopPropagation: () => { stopped = true; },
  });
  assert.equal(escHandled, true);
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(popEl.classList.contains('hidden'), true);
  assert.equal(wiz.modalOverlay.classList.contains('hidden'), false);

  // Blur closes focus-opened popover
  plotEl.dispatchEvent('focus');
  assert.equal(popEl.classList.contains('hidden'), false);
  plotEl.dispatchEvent('blur');
  assert.equal(popEl.classList.contains('hidden'), true);

  // Expanding editor or switching to Step 3 or scrolling closes popover & clears pending timers
  plotEl.dispatchEvent('mouseenter');
  $('mw-wizard-meta-toggle-btn').click();
  assert.equal($('mw-wizard-meta-compact-card').classList.contains('is-expanded'), true);
  assert.equal(timers.pendingCount(), 0);
  timers.advance(300);
  assert.equal(popEl.classList.contains('hidden'), true);

  // Collapse again, open popover, then goToStep(3) closes popover & clears timers
  $('mw-wizard-meta-toggle-btn').click();
  plotEl.dispatchEvent('focus');
  assert.equal(popEl.classList.contains('hidden'), false);
  wiz.goToStep(3);
  assert.equal(popEl.classList.contains('hidden'), true);
  assert.equal(timers.pendingCount(), 0);

  // Scroll inside .mw-wizard-body closes open popover
  wiz.goToStep(2);
  plotEl.dispatchEvent('focus');
  assert.equal(popEl.classList.contains('hidden'), false);
  bodyEl.dispatchEvent('scroll');
  assert.equal(popEl.classList.contains('hidden'), true);

  // 3. Delayed layout (display: none -> scrollHeight=0, clientHeight=0 initially, then 96/40)
  plotEl.scrollHeight = 0;
  plotEl.clientHeight = 0;
  await wiz.selectMovieInWizard({ id: '99', name: "Otto's Eleven", provider: 'tmdb' }, true);
  assert.equal(plotEl.classList.contains('is-truncated'), false);
  assert.equal(plotEl.getAttribute('tabindex'), null);

  // After layout becomes measurable: mouseenter evaluates truncation live and opens popover after 180ms
  plotEl.scrollHeight = 96;
  plotEl.clientHeight = 40;
  plotEl.dispatchEvent('mouseenter');
  assert.equal(plotEl.classList.contains('is-truncated'), true);
  assert.equal(plotEl.getAttribute('tabindex'), '0');
  assert.equal(plotEl.getAttribute('aria-describedby'), 'mw-wizard-meta-plot-popover');
  timers.advance(180);
  assert.equal(popEl.classList.contains('hidden'), false);
  assert.equal(popEl.textContent, xssLongPlot);

  // Window resize closes popover if plot is no longer truncated
  plotEl.scrollHeight = 40;
  plotEl.clientHeight = 40;
  fakeWindow.dispatch('resize');
  assert.equal(plotEl.classList.contains('is-truncated'), false);
  assert.equal(popEl.classList.contains('hidden'), true);

  // goToStep(2) also re-evaluates truncation freshly via immediate sync & requestAnimationFrame
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const rafQueue = new Map();
  let rafSeq = 1;
  globalThis.requestAnimationFrame = (cb) => { const id = rafSeq++; rafQueue.set(id, cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { rafQueue.delete(id); };
  try {
    plotEl.scrollHeight = 0;
    plotEl.clientHeight = 0;
    wiz.goToStep(2);
    assert.equal(plotEl.classList.contains('is-truncated'), false);
    assert.ok(rafQueue.size >= 1, 'Expected scheduled rAF truncation sync');
    plotEl.scrollHeight = 96;
    plotEl.clientHeight = 40;
    for (const cb of [...rafQueue.values()]) cb();
    rafQueue.clear();
    assert.equal(plotEl.classList.contains('is-truncated'), true);
    assert.equal(plotEl.getAttribute('tabindex'), '0');
    assert.equal(plotEl.getAttribute('aria-describedby'), 'mw-wizard-meta-plot-popover');
  } finally {
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = prevRaf;
    if (prevCaf === undefined) delete globalThis.cancelAnimationFrame;
    else globalThis.cancelAnimationFrame = prevCaf;
  }

  // 4. Transformed modal ancestor compensation (position:fixed inside transform containing block)
  const modalOffsetLeft = 280;
  const modalOffsetTop = 190;
  plotEl.getBoundingClientRect = () => ({ top: 410, bottom: 447, left: 318, width: 760, height: 37 });
  popEl.getBoundingClientRect = () => {
    const cssLeft = Number.parseFloat(popEl.style.left) || 0;
    const cssTop = Number.parseFloat(popEl.style.top) || 0;
    return { left: modalOffsetLeft + cssLeft, top: modalOffsetTop + cssTop, width: 760, height: 120 };
  };
  plotEl.scrollHeight = 96;
  plotEl.clientHeight = 37;
  plotEl.dispatchEvent('focus');
  assert.equal(popEl.classList.contains('hidden'), false);
  const finalRect = popEl.getBoundingClientRect();
  assert.equal(finalRect.left, 318, 'Popover left must align with plot anchor even inside transformed modal');
  assert.equal(finalRect.top, 453, 'Popover top must sit 6px below plot anchor even inside transformed modal');
  plotEl.dispatchEvent('blur');
});
