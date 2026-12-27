import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseGenresInput,
  parseGenres,
  formatGenresValue,
  renderCollectionsPicker,
  openCollectionsNewDialog,
  openCollectionsManageDialog,
  openCollectionsKeywordsDialog,
  setCachedCollections,
  resetCollectionsCache,
} from '../../gui/static/js/nfo_editor.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readRepo = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const $ = (d, id) => d.getElementById(id);
const q = (d, s) => d.querySelector(s);
const qa = (d, s) => d.querySelectorAll(s);

function createDom({ ids = [], fireFocusEvent = true } = {}) {
  const byId = new Map();
  const docLs = {};
  const reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const hit = (e, s) => {
    if (!e || !(s = s.trim())) return false;
    if (s[0] === '#') return e.id === s.slice(1);
    if (s[0] === '.') return Boolean(e.classList?.contains(s.slice(1)));
    const m = s.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    return m ? e.getAttribute?.(m[1]) === m[2] : e.tagName?.toLowerCase() === s.toLowerCase();
  };
  const find = (r, [h, ...t]) => {
    const out = [];
    const walk = (n) => {
      for (const c of n?.children || []) {
        if (hit(c, h)) out.push(...(t.length ? find(c, t) : [c]));
        walk(c);
      }
    };
    walk(r);
    return out;
  };
  const txt = (e) => (e._t || []).join('') + (e.children || []).map(txt).join('');
  let activeEl = null;
  const splitSel = (s) => String(s || '').trim().match(/\[[^\]]+\]|[^\s]+/g) || [];
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {};
    let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, open: false,
      scrollTop: 0, scrollIntoViewCalls: [], lastFocusOptions: undefined,
      style: {}, dataset: {}, children: [], ownerDocument: null, parentNode: null, _t: [],
      get id() { return id; },
      set id(v) { id = String(v || ''); if (id) byId.set(id, el); },
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...a) => a.forEach((c) => cls.add(c)),
        remove: (...a) => a.forEach((c) => cls.delete(c)),
        toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; },
        contains: (c) => cls.has(c),
      },
      setAttribute(k, v) {
        const sv = String(v); at.set(k, sv);
        if (k === 'id') el.id = sv;
        else if (k === 'class') el.className = sv;
        else if (k === 'type' || k === 'value' || k === 'href' || k === 'title') el[k] = sv;
        else if (k === 'disabled' || k === 'open') el[k] = true;
      },
      getAttribute: (k) => (at.has(k) ? at.get(k) : null),
      hasAttribute: (k) => at.has(k),
      removeAttribute(k) { at.delete(k); if (k === 'disabled' || k === 'open') el[k] = false; },
      appendChild(c) { c.ownerDocument = el.ownerDocument; c.parentNode = el; el.children.push(c); reg(c); return c; },
      contains(node) { for (let cur = node; cur; cur = cur.parentNode) if (cur === el) return true; return false; },
      addEventListener(ev, fn) { (ls[ev] = ls[ev] || []).push(fn); },
      removeEventListener(ev, fn) { if (ls[ev]) ls[ev] = ls[ev].filter((f) => f !== fn); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev } : { ...ev };
        e.target ||= el;
        e.defaultPrevented = false;
        e.propagationStopped = false;
        e.preventDefault = () => { e.defaultPrevented = true; };
        e.stopPropagation = () => { e.propagationStopped = true; };
        for (const fn of (ls[e.type] || []).slice()) fn(e);
        if (e.type === 'click' && !e.propagationStopped) {
          for (const fn of (docLs.click || []).slice()) fn(e);
        }
        return e;
      },
      click() { if (!el.disabled) return el.dispatchEvent('click'); },
      scrollIntoView(opts) { el.scrollIntoViewCalls.push(opts); },
      focus(opts) { el.lastFocusOptions = opts; activeEl = el; if (fireFocusEvent) el.dispatchEvent('focus'); },
      blur() { if (activeEl === el) activeEl = null; el.dispatchEvent('blur'); },
      showModal() { el.open = true; },
      close() { el.open = false; el.dispatchEvent('close'); },
      querySelector: (s) => find(el, splitSel(s))[0] || null,
      querySelectorAll: (s) => find(el, splitSel(s)),
      get textContent() { return txt(el); },
      set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; },
      get innerHTML() { return ''; },
      set innerHTML(_v) { el.children.length = 0; el._t = []; },
      get options() { return el.children.filter((c) => c.tagName === 'OPTION'); },
    };
    return el;
  };
  const body = mk('body');
  const doc = {
    body,
    get activeElement() { return activeEl; },
    createElement: (t) => { const e = mk(t); e.ownerDocument = doc; return e; },
    getElementById: (id) => byId.get(id) || null,
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
    addEventListener(ev, fn) { (docLs[ev] = docLs[ev] || []).push(fn); },
    removeEventListener(ev, fn) { if (docLs[ev]) docLs[ev] = docLs[ev].filter((f) => f !== fn); },
  };
  body.ownerDocument = doc;
  for (const id of ids) { const e = doc.createElement('div'); e.id = id; body.appendChild(e); }
  return doc;
}

const EMPTY_T12_SUG = {
  tier1_tag_matches: [],
  tier2_text_matches: [],
  tier3_core_tags: [
    { tag: 'disaster movie', de_hint: 'Katastrophenfilm' },
    { tag: 'train', de_hint: 'Zug' },
    { tag: 'runaway train', de_hint: '' },
    { tag: 'fourth-tag', de_hint: 'Viertes Thema' },
  ],
  tier4_other_tags: [{ tag: 'pandemic', de_hint: 'Pandemie' }],
  total_keywords: 5,
};

test('E2-AK1: single-row header, persistent help, focus-safe chevron toggle & Thema impulse chips (0 eager fetch, 0 POST)', async () => {
  for (const fireFocusEvent of [true, false]) {
    resetCollectionsCache();
    const doc = createDom({ ids: ['host'], fireFocusEvent });
    const calls = [];
    const mf = async (u, o = {}) => {
      calls.push(`${(o.method || 'GET').toUpperCase()} ${u}`);
      if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'On Board', items: [] }] });
      return ok({});
    };
    const p = renderCollectionsPicker($(doc, 'host'), { idPrefix: 'ux', fetch: mf });
    assert.equal(calls.length, 0);

    // Header actions: keywordsBtn (initially hidden) & manageBtn side-by-side inside .mw-collections-header-actions
    const header = q(doc, '.mw-collections-header');
    const actions = q(header, '.mw-collections-header-actions');
    const kwBtn = $(doc, 'ux-collections-keywords-btn');
    const mgBtn = $(doc, 'ux-collections-manage-btn');
    assert.ok(actions && kwBtn && mgBtn && kwBtn.classList.contains('hidden'));
    assert.equal(kwBtn.getAttribute('title'), 'Schlagwort-Regeln ansehen und Sammlungen zuordnen');
    assert.equal(mgBtn.getAttribute('title'), 'Namen ändern, zusammenlegen oder löschen');

    // Persistent help + aria-describedby + updated default placeholder
    const help = $(doc, 'ux-collections-help');
    const input = $(doc, 'ux-collections-input');
    assert.equal(help.textContent, 'Vorhandene Sammlung wählen, nach Namen suchen oder neue anlegen.');
    assert.equal(input.getAttribute('aria-describedby'), 'ux-collections-help');
    assert.equal(input.placeholder, 'Vorhandene Sammlung wählen oder neue eintippen…');

    // Focus-safe chevron toggle: no aria-expanded on button, aria-expanded strictly on combobox input
    const toggleBtn = $(doc, 'ux-collections-toggle-btn');
    assert.equal(toggleBtn.getAttribute('tabindex'), '-1');
    assert.equal(toggleBtn.getAttribute('aria-label'), 'Sammlungen anzeigen');
    assert.equal(toggleBtn.hasAttribute('aria-expanded'), false);
    assert.equal(q(toggleBtn, 'svg').getAttribute('aria-hidden'), 'true');
    const md = toggleBtn.dispatchEvent('mousedown');
    assert.equal(md.defaultPrevented, true);
    const c1 = toggleBtn.click();
    assert.equal(c1.propagationStopped, true);
    assert.deepEqual([p.isOpen(), input.getAttribute('aria-expanded'), toggleBtn.classList.contains('is-open')], [true, 'true', true]);
    const c2 = toggleBtn.click();
    assert.equal(c2.propagationStopped, true);
    assert.deepEqual([p.isOpen(), input.getAttribute('aria-expanded'), toggleBtn.classList.contains('is-open')], [false, 'false', false]);
    await flush();

    // Reset cache so we verify 0 eager fetch on setMatchContext + conditional load on impulse click
    resetCollectionsCache();
    calls.length = 0;
    p.setMatchContext({ title: 'Stop! That! Train!', media_type: 'movie', suggestions: EMPTY_T12_SUG });
    assert.equal(calls.length, 0);
    assert.equal(kwBtn.classList.contains('hidden'), false);
    assert.equal(kwBtn.textContent, 'Schlagwörter & Zuordnung (5)…');
    assert.equal($(doc, 'ux-collections-suggestions').classList.contains('hidden'), true);
    assert.equal(qa(doc, '.mw-collection-suggest-chip').length, 0);

    const impulses = qa($(doc, 'ux-collections-impulses'), '.mw-collection-impulse-chip');
    assert.equal(impulses.length, 3);
    assert.deepEqual(
      impulses.map((b) => [b.textContent, b.getAttribute('data-tag'), b.getAttribute('aria-label'), b.hasAttribute('data-collection-id')]),
      [
        ['Thema: Katastrophenfilm', 'disaster movie', 'Schlagwort-Vorschlag: Katastrophenfilm — öffnet Zuordnungsfenster', false],
        ['Thema: Zug', 'train', 'Schlagwort-Vorschlag: Zug — öffnet Zuordnungsfenster', false],
        ['Thema: runaway train', 'runaway train', 'Schlagwort-Vorschlag: runaway train — öffnet Zuordnungsfenster', false],
      ]
    );
    assert.equal(q(impulses[0], 'svg').getAttribute('aria-hidden'), 'true');

    // Click impulse chip -> 0 POSTs, opens dialog with focusTag expanded & loads collections once
    impulses[1].click();
    await flush();
    assert.equal(calls.some((c) => c.startsWith('POST ')), false);
    assert.deepEqual(calls, ['GET /api/collections']);
    const dlg = $(doc, 'collections-keywords-dialog');
    assert.equal(dlg.open, true);
    assert.ok(q(dlg, '.is-focused-tag') && q(dlg, '.mw-keywords-map-select'));
    assert.equal(doc.activeElement, q(dlg, '.mw-keywords-map-select'));
    dlg.close();

    // Second impulse click with warm cache -> 0 network requests at all!
    calls.length = 0;
    impulses[0].click();
    assert.equal(calls.length, 0);
    assert.equal(doc.activeElement, q(dlg, '.mw-keywords-map-select'));
    dlg.close();

    // Normal keywords button open (no focusTag) with cold cache -> 0 fetches
    resetCollectionsCache();
    calls.length = 0;
    kwBtn.click();
    assert.equal(calls.length, 0);
    dlg.close();
    p.destroy();
  }
});

test('E2-AK2: On-demand Beispiel-Filme (0 eager, 4 states, XSS, cache, stale discard, data-search-tag & Escape/cancel)', async () => {
  resetCollectionsCache();
  const doc = createDom({ ids: ['h'] });
  const previewCalls = [];
  let pendingResolve = null;
  let mode = 'found';
  const mf = async (u) => {
    if (String(u).startsWith('/api/collections/keywords/preview')) {
      previewCalls.push(String(u));
      if (mode === 'deferred') return new Promise((r) => { pendingResolve = r; });
      if (mode === 'empty') return ok({ status: 'success', tag: 'train', keyword_id: null, found: false, reason: 'no_exact_match', movies: [] });
      if (mode === 'error') return ok({ status: 'error', error: 'down' }, 503);
      return ok({
        status: 'success', tag: 'pandemic', keyword_id: 188, found: true, reason: 'ok',
        movies: [
          { id: 1, title: 'Contagion', year: '2011' },
          { id: 2, title: 'Pearl', year: '' },
          { id: 3, title: '<img src=x onerror=alert(1)>', year: '2020' },
        ],
      });
    }
    if (String(u).startsWith('/api/collections/keywords/search')) {
      const qVal = new URL(String(u), 'http://localhost').searchParams.get('q') || '';
      if (qVal.startsWith('volc')) return ok({ status: 'success', results: [{ tag: 'volcano', de_hint: 'Vulkan' }] });
      if (qVal.startsWith('quak')) return ok({ status: 'success', results: [{ tag: 'earthquake', de_hint: 'Erdbeben' }] });
      return ok({ status: 'success', results: [{ tag: 'tsunami', de_hint: 'Tsunami' }] });
    }
    if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'Apokalypse', match_tags: [], items: [] }] });
    return ok({});
  };

  const p = renderCollectionsPicker($(doc, 'h'), { idPrefix: 'ex', fetch: mf });
  p.setMatchContext({ title: 'Train to Busan', suggestions: EMPTY_T12_SUG });
  $(doc, 'ex-collections-keywords-btn').click();
  const dlg = $(doc, 'collections-keywords-dialog');
  assert.equal(previewCalls.length, 0);

  // Loading -> Found + XSS + no empty parens
  mode = 'deferred';
  const panBtn = q(dlg, '[data-examples-tag="pandemic"]');
  assert.equal(panBtn.textContent, 'Beispiel-Filme ▾');
  assert.equal(panBtn.getAttribute('aria-expanded'), 'false');
  panBtn.click();
  assert.equal(previewCalls.length, 1);
  assert.match(previewCalls[0], /\/api\/collections\/keywords\/preview\?tag=pandemic&limit=6$/);
  const loadingBox = q(dlg, '.mw-keywords-examples');
  assert.match(loadingBox.textContent, /Filme werden geladen…/);
  assert.equal(q(loadingBox, '.mw-keywords-examples-status').getAttribute('role'), 'status');

  pendingResolve(ok({
    status: 'success', tag: 'pandemic', keyword_id: 188, found: true,
    movies: [
      { id: 1, title: 'Contagion', year: '2011' },
      { id: 2, title: 'Pearl', year: '' },
      { id: 3, title: '<img src=x onerror=alert(1)>', year: '2020' },
    ],
  }));
  await flush();
  const foundBox = q(dlg, '.mw-keywords-examples');
  assert.match(foundBox.textContent, /Beliebte Filme mit diesem Schlagwort:/);
  assert.deepEqual(qa(foundBox, 'li').map((li) => li.textContent), ['Contagion (2011)', 'Pearl', '<img src=x onerror=alert(1)> (2020)']);
  assert.equal(qa(foundBox, 'img').length, 0);

  // First Escape closes Beispiel-Filme, focuses trigger, and suppresses same-keypress cancel!
  const esc1 = dlg.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(esc1.defaultPrevented, true);
  assert.equal(q(dlg, '.mw-keywords-examples'), null);
  assert.equal(doc.activeElement, q(dlg, '[data-examples-tag="pandemic"]'));
  const sameTurnCancel = dlg.dispatchEvent('cancel');
  assert.equal(sameTurnCancel.defaultPrevented, true);
  await flush();
  // Next cancel with no inline open does NOT preventDefault
  const closeCancel = dlg.dispatchEvent('cancel');
  assert.equal(closeCancel.defaultPrevented, false);

  // Re-opening pandemic uses cache (0 new preview calls)
  q(dlg, '[data-examples-tag="pandemic"]').click();
  assert.equal(previewCalls.length, 1);
  assert.ok(q(dlg, '.mw-keywords-examples'));
  // Cancel directly closes inline panel and prevents dialog close
  assert.equal(dlg.dispatchEvent('cancel').defaultPrevented, true);
  assert.equal(q(dlg, '.mw-keywords-examples'), null);

  // 0-hit state
  mode = 'empty';
  q(dlg, '[data-examples-tag="train"]').click();
  await flush();
  assert.match(q(dlg, '.mw-keywords-examples').textContent, /Keine Beispiel-Filme gefunden — das Schlagwort ist selten oder sehr speziell\./);

  // 503 error state (not cached -> retry re-fetches)
  mode = 'error';
  q(dlg, '[data-examples-tag="runaway train"]').click();
  await flush();
  assert.match(q(dlg, '.mw-keywords-examples').textContent, /Beispiel-Filme derzeit nicht verfügbar\./);
  const callsAfterErr = previewCalls.length;
  q(dlg, '[data-examples-tag="runaway train"]').click(); // close
  q(dlg, '[data-examples-tag="runaway train"]').click(); // retry
  await flush();
  assert.equal(previewCalls.length, callsAfterErr + 1);

  // Stale response after Keywords dialog close changes neither DOM nor focus
  const focusAnchor = $(doc, 'ex-collections-keywords-btn');
  mode = 'deferred';
  q(dlg, '[data-examples-tag="disaster movie"]').click();
  const kwBodyEl = $(doc, 'collections-keywords-body');
  const kwTextBefore = kwBodyEl.textContent;
  const kwExElBefore = q(dlg, '.mw-keywords-examples');
  dlg.close();
  focusAnchor.focus();
  pendingResolve(ok({ status: 'success', tag: 'disaster movie', found: true, movies: [{ id: 9, title: 'Late', year: '2024' }] }));
  await flush();
  assert.equal(dlg.open, false);
  assert.equal(kwBodyEl.textContent, kwTextBefore);
  assert.doesNotMatch(kwBodyEl.textContent, /Late \(2024\)/);
  assert.equal(q(dlg, '.mw-keywords-examples'), kwExElBefore);
  assert.equal(doc.activeElement, focusAnchor);

  // Rules editor live search: data-search-tag strictly on + button, Beispiel-Filme on-demand, Escape/cancel & stale-after-close in New & Manage dialogs
  mode = 'found';
  const timers = new Map(); let tid = 1;
  const st = (fn) => { const id = tid++; timers.set(id, fn); return id; };
  const ct = (id) => timers.delete(id);
  const runT = async () => { const fns = [...timers.values()]; timers.clear(); for (const f of fns) await f(); };
  const nd = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct });
  const kwIn = $(doc, 'collections-new-rules-kw-search');
  kwIn.value = 'tsun'; kwIn.dispatchEvent('input'); await runT();
  const searchBtns = qa(nd, '[data-search-tag="tsunami"]');
  assert.equal(searchBtns.length, 1);
  assert.match(searchBtns[0].textContent, /^\+ tsunami/);
  const pvCountBefore = previewCalls.length;
  q(nd, '[data-preview-tag="tsunami"]').click();
  await flush();
  assert.equal(previewCalls.length, pvCountBefore + 1);
  assert.ok(q(nd, '.mw-rules-examples'));
  assert.equal(nd.dispatchEvent({ type: 'keydown', key: 'Escape' }).defaultPrevented, true);
  assert.equal(q(nd, '.mw-rules-examples'), null);
  assert.equal(doc.activeElement, q(nd, '[data-preview-tag="tsunami"]'));

  // Stale deferred preview after New Dialog close changes neither DOM nor focus
  kwIn.value = 'volc'; kwIn.dispatchEvent('input'); await runT();
  mode = 'deferred';
  q(nd, '[data-preview-tag="volcano"]').click();
  const ndTextBefore = nd.textContent;
  const ndExElBefore = q(nd, '.mw-rules-examples');
  assert.match(ndExElBefore.textContent, /Filme werden geladen…/);
  $(doc, 'btn-collections-new-close').click();
  focusAnchor.focus();
  pendingResolve(ok({ status: 'success', tag: 'volcano', found: true, movies: [{ id: 10, title: 'Dante Peak', year: '1997' }] }));
  await flush();
  assert.equal(nd.open, false);
  assert.equal(nd.textContent, ndTextBefore);
  assert.doesNotMatch(nd.textContent, /Dante Peak/);
  assert.equal(q(nd, '.mw-rules-examples'), ndExElBefore);
  assert.equal(doc.activeElement, focusAnchor);

  mode = 'found';
  const md = await openCollectionsManageDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct });
  q(md, '.mw-collection-edit-btn').click();
  const mKwIn = $(doc, 'mw-col-edit-rules-c1-kw-search');
  mKwIn.value = 'tsun'; mKwIn.dispatchEvent('input'); await runT();
  q(md, '[data-preview-tag="tsunami"]').click();
  await flush();
  assert.ok(q(md, '.mw-rules-examples'));
  assert.equal(md.dispatchEvent('cancel').defaultPrevented, true);
  assert.equal(q(md, '.mw-rules-examples'), null);

  // Stale deferred preview after Manage Dialog close/destroy changes neither DOM nor focus
  mKwIn.value = 'quak'; mKwIn.dispatchEvent('input'); await runT();
  mode = 'deferred';
  q(md, '[data-preview-tag="earthquake"]').click();
  const mdTextBefore = md.textContent;
  const mdExElBefore = q(md, '.mw-rules-examples');
  assert.match(mdExElBefore.textContent, /Filme werden geladen…/);
  md.close();
  focusAnchor.focus();
  pendingResolve(ok({ status: 'success', tag: 'earthquake', found: true, movies: [{ id: 11, title: 'San Andreas', year: '2015' }] }));
  await flush();
  assert.equal(md.open, false);
  assert.equal(md.textContent, mdTextBefore);
  assert.doesNotMatch(md.textContent, /San Andreas/);
  assert.equal(q(md, '.mw-rules-examples'), mdExElBefore);
  assert.equal(doc.activeElement, focusAnchor);
  p.destroy();
});

test('E2-AK2 regression: Keywords dialog preserves selected target collection across Beispiel-Filme toggle and deferred preview arrival', async () => {
  resetCollectionsCache();
  const cols = [
    { id: 'c1', name: 'Apokalypse', match_tags: [], items: [] },
    { id: 'c2', name: 'Zombies', match_tags: [], items: [] },
    { id: 'c3', name: 'Seuchen-Thriller', match_tags: [], items: [] },
  ];
  setCachedCollections(cols);
  const doc = createDom({ ids: ['h'] });
  const putCalls = [];
  let resolvePreview = null;
  const mf = async (u, o = {}) => {
    const method = String(o.method || 'GET').toUpperCase();
    if (String(u).startsWith('/api/collections/keywords/preview')) {
      return new Promise((r) => { resolvePreview = r; });
    }
    if (method === 'PUT' && String(u).startsWith('/api/collections/')) {
      const body = o.body ? JSON.parse(o.body) : {};
      putCalls.push({ url: String(u), body });
      const targetId = String(u).split('/').pop();
      const col = cols.find((c) => c.id === targetId) || cols[0];
      return ok({ status: 'success', collection: { ...col, match_tags: [...col.match_tags, body.add_match_tag] } });
    }
    if (u === '/api/collections/match') return ok({ status: 'success', ...EMPTY_T12_SUG });
    return ok({ collections: cols });
  };

  const p = renderCollectionsPicker($(doc, 'h'), { idPrefix: 'mapkeep', fetch: mf });
  p.setMatchContext({ title: 'Train to Busan', suggestions: EMPTY_T12_SUG });
  const dlg = openCollectionsKeywordsDialog({ document: doc, fetch: mf, picker: p, focusTag: 'pandemic' });

  // Choose second collection BEFORE opening Beispiel-Filme
  const sel1 = q(dlg, '.mw-keywords-map-select');
  assert.equal(sel1.value, 'c1');
  sel1.value = 'c2';
  sel1.dispatchEvent('change');

  // Open Beispiel-Filme (loading triggers re-render) -> c2 must stay selected
  q(dlg, '[data-examples-tag="pandemic"]').click();
  const selWhileLoading = q(dlg, '.mw-keywords-map-select');
  assert.equal(selWhileLoading.value, 'c2');
  assert.match(q(dlg, '.mw-keywords-examples').textContent, /Filme werden geladen…/);

  // Change selection to third collection WHILE preview is still loading
  selWhileLoading.value = 'c3';
  selWhileLoading.dispatchEvent('change');

  // Deferred preview arrives (triggers re-render) -> c3 must stay selected
  resolvePreview(ok({
    status: 'success',
    tag: 'pandemic',
    found: true,
    movies: [{ id: 1, title: 'Contagion', year: '2011' }],
  }));
  await flush();
  assert.match(q(dlg, '.mw-keywords-examples').textContent, /Contagion \(2011\)/);
  const selAfterPreview = q(dlg, '.mw-keywords-map-select');
  assert.equal(selAfterPreview.value, 'c3');

  // Confirming maps the tag to c3, not c1
  q(dlg, '.mw-keywords-map-confirm-btn').click();
  await flush();
  assert.equal(putCalls.length, 1);
  assert.equal(putCalls[0].url, '/api/collections/c3');
  assert.deepEqual(putCalls[0].body, { add_match_tag: 'pandemic' });
  dlg.close();
  p.destroy();
});

test('E2-AK3: Everyday German labels, help/TMDb/Google links, IME guard & singleton description/sibling suggestions', async () => {
  resetCollectionsCache();
  const html = readRepo('gui/static/index.html');
  assert.match(html, /id="collections-new-description-hint"[^>]*>Sammlungs-Beschreibungen werden lokal im Profil gespeichert/);

  const doc = createDom();
  const timers = new Map(), reqs = []; let tid = 1;
  const st = (fn) => { const id = tid++; timers.set(id, fn); return id; };
  const ct = (id) => timers.delete(id);
  const runT = async () => { const fns = [...timers.values()]; timers.clear(); for (const f of fns) await f(); };
  const mf = async (u, o = {}) => {
    const b = o.body ? JSON.parse(o.body) : null;
    reqs.push({ u, m: (o.method || 'GET').toUpperCase(), b });
    if (u === '/api/collections/suggest-rules') {
      const sib = (b.selected_tags || []).includes('parody') ? ['spoof', 'satire'] : ['adrenaline'];
      return ok({
        status: 'success',
        suggested_tags: sib,
        suggested_terms: ['Chaos'],
        suggested_word_terms: ['Adrenalin', 'Wahnsinn', 'chaos'],
        tag_hints: { spoof: 'Parodie', satire: 'Satire', adrenaline: 'Adrenalin' },
      });
    }
    if (u === '/api/collections' && o.method === 'POST') return ok({ status: 'success', collection: { id: 'c-new', ...b, items: [] } }, 201);
    return ok({ collections: [{ id: 'c1', name: 'Test', description: '', match_tags: [], items: [] }] });
  };

  // First open: empty -> 0 timers, everyday labels & default research URLs
  const d1 = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct });
  assert.equal(timers.size, 0);
  assert.equal(q(d1, '.mw-collections-rules-summary').textContent, 'Automatisch vorgeschlagene Schlagwörter & Wörter');
  assert.match(d1.textContent, /Internationale Schlagwörter \(Englisch\):/);
  assert.match(d1.textContent, /Deutsche Wörter aus Titel & Beschreibung:/);
  assert.match(d1.textContent, /Passende Vorschläge \(anklicken zum Übernehmen\):/);
  const helpSpan = $(doc, 'collections-new-rules-help-text');
  const kwIn = $(doc, 'collections-new-rules-kw-search');
  assert.match(helpSpan.textContent, /Tipp: Schlagwörter sind auf Englisch/);
  assert.equal(kwIn.getAttribute('aria-describedby'), 'collections-new-rules-help-text');
  assert.deepEqual(
    [kwIn.getAttribute('autocorrect'), kwIn.getAttribute('autocapitalize'), kwIn.getAttribute('spellcheck')],
    ['off', 'none', 'false']
  );
  const tmdbA = $(doc, 'collections-new-rules-tmdb-link');
  const googleA = $(doc, 'collections-new-rules-google-link');
  assert.equal(tmdbA.getAttribute('href'), 'https://www.themoviedb.org/search');
  assert.equal(googleA.getAttribute('href'), 'https://www.google.com/search?q=tmdb+movie+keywords+english');
  assert.equal(tmdbA.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(tmdbA.getAttribute('target'), '_blank');

  // IME composing Enter is ignored
  kwIn.value = 'zombie';
  const compEv = kwIn.dispatchEvent({ type: 'keydown', key: 'Enter', isComposing: true });
  assert.equal(compEv.defaultPrevented, false);
  assert.equal(kwIn.value, 'zombie');
  kwIn.value = '';
  d1.close();

  // Second open of singleton #collections-new-dialog verifies dynamic description listener + link updates + word_terms + sibling tags
  const d2 = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct });
  const nameIn = $(doc, 'collections-new-name');
  const descIn = $(doc, 'collections-new-description');
  const kwIn2 = $(doc, 'collections-new-rules-kw-search');
  const tmdbA2 = $(doc, 'collections-new-rules-tmdb-link');
  const googleA2 = $(doc, 'collections-new-rules-google-link');

  nameIn.value = 'Adrenalin & Wahnsinn'; nameIn.dispatchEvent('input');
  assert.equal(tmdbA2.getAttribute('href'), 'https://www.themoviedb.org/search?query=Adrenalin%20%26%20Wahnsinn');
  assert.equal(googleA2.getAttribute('href'), 'https://www.google.com/search?q=Adrenalin%20%26%20Wahnsinn%20tmdb%20keywords%20english');

  kwIn2.value = 'zombie'; kwIn2.dispatchEvent('input');
  assert.equal(tmdbA2.getAttribute('href'), 'https://www.themoviedb.org/search?query=zombie');
  kwIn2.value = ''; kwIn2.dispatchEvent('input');
  assert.equal(tmdbA2.getAttribute('href'), 'https://www.themoviedb.org/search?query=Adrenalin%20%26%20Wahnsinn');

  descIn.value = 'Geheime Forschung im Weltall'; descIn.dispatchEvent('input');
  await runT();
  const suggestCall = reqs.filter((r) => r.u === '/api/collections/suggest-rules').at(-1);
  assert.deepEqual(suggestCall.b, { name: 'Adrenalin & Wahnsinn', description: 'Geheime Forschung im Weltall', selected_tags: [], include_items: false });
  // Deduplicated suggested_terms + suggested_word_terms (Chaos/chaos merged once)
  const termPills = qa(d2, '[data-suggest-kind="term"]').map((b) => b.getAttribute('data-suggest-value'));
  assert.deepEqual(termPills, ['Chaos', 'Adrenalin', 'Wahnsinn']);

  // Background suggestions NEVER set dirty -> submit sends clean { name, description }
  $(doc, 'collections-new-form').dispatchEvent('submit');
  await flush();
  const postPayload = reqs.filter((r) => r.m === 'POST' && r.u === '/api/collections').at(-1).b;
  assert.deepEqual(postPayload, { name: 'Adrenalin & Wahnsinn', description: 'Geheime Forschung im Weltall' });

  // Adding a tag triggers sibling refresh with selected_tags without wiping existing suggestions synchronously
  const d3 = openCollectionsNewDialog({ document: doc, fetch: mf, setTimeout: st, clearTimeout: ct, initialMatchTags: ['parody'] });
  await runT();
  assert.deepEqual(reqs.filter((r) => r.u === '/api/collections/suggest-rules').at(-1).b.selected_tags, ['parody']);
  assert.ok(q(d3, '[data-suggest-value="spoof"]') && q(d3, '[data-suggest-value="satire"]'));
  d3.close();
});

test('E2-AK4: parseGenresInput deduplicates hyphen, Unicode-dash & whitespace variants while preserving first display text', () => {
  assert.deepEqual(parseGenresInput('Science Fiction, Action, Thriller, Science-Fiction'), ['Science Fiction', 'Action', 'Thriller']);
  assert.deepEqual(parseGenres('Science-Fiction; Science Fiction; Science\u2011Fiction; Science \u2014 Fiction'), ['Science-Fiction']);
  assert.deepEqual(parseGenresInput(['Sci\u2212Fi', 'Sci  Fi', '---', 'Drama']), ['Sci\u2212Fi', 'Drama']);
  assert.equal(formatGenresValue('Science Fiction, Action, Thriller, Science-Fiction'), 'Science Fiction, Action, Thriller');
});

test('E2-AK5 & E2-AK6: 5-theme WCAG AA contrast (incl. :hover), forced-colors parser safety, ?v>=151 & ROADMAP #119', () => {
  const html = readRepo('gui/static/index.html');
  const app = readRepo('gui/static/app.js');
  const wiz = readRepo('gui/static/js/film_wizard.js');
  const css = readRepo('gui/static/style.css');
  const rm = readRepo('ROADMAP.md');

  // E2-AK6: synchronous ?v>=151 across all 17 places
  const cssVer = html.match(/href="style\.css\?v=(\d+)"/)?.[1];
  const appVer = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
  const av = [...app.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  const wv = [...wiz.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
  assert.ok(
    /href="utilities\.css\?v=1"/.test(html) &&
    cssVer && appVer && Number(appVer) >= 151 &&
    av.length === 12 && wv.length === 3 &&
    [cssVer, appVer, ...av, ...wv].every((v) => v === appVer)
  );

  // E2-AK6: ROADMAP #119 section with [x] implemented & [ ] deferred items
  const i119 = rm.indexOf('## 119.');
  assert.ok(i119 > rm.indexOf('## 118.'));
  const sec119 = rm.slice(i119);
  assert.match(sec119, /- \[x\] \*\*Status/);
  assert.match(sec119, /- \[ \] \*\*Status/);
  assert.match(sec119, /discover\/tv/);
  assert.match(sec119, /Dystopie.*Apokalypse/);

  // E2-AK5: no oklch / color-mix in collection styles (#112..#119), parser-safe forced-colors
  const i112 = css.indexOf('ROADMAP #112 E2:');
  const i119Css = css.indexOf('ROADMAP #119 E2:');
  assert.ok(i112 > 0 && i119Css > i112);
  assert.doesNotMatch(css.slice(i112), /\bin\s+oklch\b|color-mix\s*\(/i);
  const fcBlocks = [...css.matchAll(/@media\s*\(forced-colors:\s*active\)\s*\{([\s\S]*?)\}\s*\}/g)].map((m) => m[1]);
  assert.ok(fcBlocks.length >= 2);
  const sysCol = /^(?:ButtonFace|ButtonText|ButtonBorder|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText)$/i;
  for (const blk of fcBlocks) {
    for (const m of blk.matchAll(/(?:^|[;{\s])(color|background|outline)\s*:\s*([^;}\n]+)/gi)) {
      assert.match(m[2].trim(), sysCol, `forced-colors ${m[1]} must use CSS system color, got: ${m[2]}`);
    }
  }

  // E2-AK5: Mathematical 5-theme WCAG AA contrast check directly from style.css
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]+\{[\s\S]*?\}\s*\}/g, '').matchAll(/([^{}@]+)\{([^{}]+)\}/g)]
    .map((m) => ({
      sels: m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
      decls: Object.fromEntries(m[2].split(';').map((c) => c.split(':')).filter((p) => p.length > 1).map(([k, ...v]) => [k.trim().toLowerCase(), v.join(':').trim()])),
    }));
  const propOf = (sel, pr, th) => {
    let found = null;
    for (const r of rules) if ((r.sels.includes(sel) || r.sels.includes(`body.${th} ${sel}`)) && r.decls[pr] !== undefined) found = r.decls[pr];
    assert.ok(found !== null, `Missing ${sel}.${pr} (${th})`);
    return found;
  };
  const resV = (raw, vars) => { let c = String(raw || '').trim(), d = 0; while (c.includes('var(') && d++ < 12) c = c.replace(/var\(\s*(--[^,()\s]+)\s*(?:,\s*([^()]+))?\)/g, (_, k, fb) => (vars[k] ?? fb ?? '').trim()); return c.trim(); };
  const col = (raw, vars) => {
    const v = resV(raw, vars).replace(/!important$/i, '').trim();
    let m = v.match(/^#([0-9a-f]{6})$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
    m = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    assert.ok(m, `Unparseable color: ${raw} -> ${v}`);
    return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
  };
  const comp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  for (const th of ['theme-deep-space', 'theme-nordic-slate', 'theme-amber-warmth', 'theme-apple-black', 'theme-superfood-light']) {
    const vars = Object.assign({}, ...[':root', `body.${th}`].flatMap((s) => rules.filter((r) => r.sels.includes(s)).map((r) => r.decls)));
    const base = col('var(--bg-base)', vars);
    const cardBg = comp(col('var(--bg-card)', vars), base);
    const surfBg = comp(col('var(--collection-surface-bg)', vars), cardBg);
    const inputBg = comp(col('var(--bg-input)', vars), surfBg);
    const hoverBg = comp(col('var(--bg-hover)', vars), surfBg);
    const impBg = comp(col(propOf('.mw-collection-impulse-chip', 'background', th), vars), surfBg);
    const impHoverBg = comp(col(propOf('.mw-collection-impulse-chip:hover:not(:disabled)', 'background', th), vars), surfBg);
    const exBtnBg = comp(col(propOf('.mw-keywords-examples-btn', 'background', th), vars), cardBg);
    const exBtnHoverBg = comp(col(propOf('.mw-keywords-examples-btn:hover:not(:disabled)', 'background', th), vars), cardBg);
    const exPanelBg = comp(col(propOf('.mw-keywords-examples', 'background', th), vars), cardBg);
    const rulesExBg = comp(col(propOf('.mw-rules-examples', 'background', th), vars), surfBg);
    const kwBg = comp(col(propOf('.mw-collections-keywords-btn', 'background', th), vars), surfBg);

    const textPairs = [
      ['.mw-collections-picker-help', surfBg],
      ['.mw-rules-help-row', surfBg],
      ['.mw-rules-ext-link', surfBg],
      ['.mw-rules-ext-link:hover', surfBg],
      ['.mw-collection-impulse-chip', impBg],
      ['.mw-collection-impulse-chip:hover:not(:disabled)', impHoverBg],
      ['.mw-keywords-examples-btn', exBtnBg],
      ['.mw-keywords-examples-btn:hover:not(:disabled)', exBtnHoverBg],
      ['.mw-collections-keywords-btn', kwBg],
      ['.mw-collections-keywords-btn:hover:not(:disabled)', hoverBg],
      ['.mw-keywords-examples', exPanelBg],
      ['.mw-keywords-examples-title', exPanelBg],
      ['.mw-keywords-examples-list', exPanelBg],
      ['.mw-rules-examples', rulesExBg],
    ];
    for (const [sel, bg] of textPairs) {
      const ratio = cr(col(propOf(sel, 'color', th), vars), bg);
      assert.ok(ratio >= 4.5, `${th} ${sel} contrast ${ratio.toFixed(2)} < 4.5`);
    }
    assert.equal(propOf('.mw-rules-ext-link:hover', 'text-decoration', th), 'underline');
    // Non-text chevron >= 3.0:1
    const chevRatio = cr(col(propOf('.mw-collections-combobox-toggle', 'color', th), vars), inputBg);
    assert.ok(chevRatio >= 3.0, `${th} chevron contrast ${chevRatio.toFixed(2)} < 3.0`);
    // :focus-visible outline >= 3.0:1
    for (const fsel of ['.mw-collection-impulse-chip:focus-visible', '.mw-keywords-examples-btn:focus-visible', '.mw-rules-ext-link:focus-visible']) {
      const m = resV(propOf(fsel, 'outline', th), vars).match(/(#[0-9a-f]{6}|rgba?\([^)]+\))\s*$/i);
      assert.ok(m && cr(col(m[1], vars), cardBg) >= 3.0 && cr(col(m[1], vars), surfBg) >= 3.0, `${th} ${fsel}`);
    }
  }
});

test('#119 regression: impulse chip centers full tag row (cold + warm cache + rAF guards), focus uses preventScroll, normal open resets scrollTop', async () => {
  resetCollectionsCache();
  const doc = createDom({ ids: ['host'] });
  let resolveCols = null;
  const mf = async (u) => {
    if (u === '/api/collections') return new Promise((r) => { resolveCols = r; });
    return ok({});
  };
  const p = renderCollectionsPicker($(doc, 'host'), { idPrefix: 'scr', fetch: mf });
  p.setMatchContext({ title: 'Stop! That! Train!', media_type: 'movie', suggestions: EMPTY_T12_SUG });
  const impulses = qa($(doc, 'scr-collections-impulses'), '.mw-collection-impulse-chip');
  const kwBtn = $(doc, 'scr-collections-keywords-btn');

  const hadOwnRaf = Object.prototype.hasOwnProperty.call(globalThis, 'requestAnimationFrame');
  const prevRaf = globalThis.requestAnimationFrame;
  let rafQueue = [];
  let rafId = 0;
  globalThis.requestAnimationFrame = (fn) => { rafQueue.push(fn); return ++rafId; };
  const runRaf = () => { const fns = rafQueue; rafQueue = []; fns.forEach((fn) => fn()); };

  try {
    // 1. Cold-cache click on impulse chip: centers row during loading render and again after GET /api/collections
    impulses[1].click();
    const dlg = $(doc, 'collections-keywords-dialog');
    const bodyEl = $(doc, 'collections-keywords-body');
    const loadingRow = q(dlg, '.is-focused-tag');
    assert.ok(loadingRow && loadingRow.classList.contains('mw-keywords-tag-row'));
    assert.equal(loadingRow.getAttribute('data-tag'), 'train');
    assert.deepEqual(loadingRow.scrollIntoViewCalls, [{ block: 'center', inline: 'nearest' }]);
    assert.deepEqual(q(loadingRow, '.mw-keywords-map-btn').lastFocusOptions, { preventScroll: true });
    assert.equal(rafQueue.length, 1);

    resolveCols(ok({ collections: [{ id: 'c1', name: 'On Board', items: [] }] }));
    await flush();
    const loadedRow = q(dlg, '.is-focused-tag');
    assert.ok(loadedRow && loadedRow.classList.contains('mw-keywords-tag-row'));
    const loadedSel = q(loadedRow, '.mw-keywords-map-select');
    assert.ok(loadedSel && q(loadedRow, '.mw-keywords-map-panel'));
    assert.deepEqual(loadedRow.scrollIntoViewCalls, [{ block: 'center', inline: 'nearest' }]);
    assert.deepEqual(loadedSel.lastFocusOptions, { preventScroll: true });
    assert.equal(doc.activeElement, loadedSel);
    runRaf();
    assert.deepEqual(loadedRow.scrollIntoViewCalls, [
      { block: 'center', inline: 'nearest' },
      { block: 'center', inline: 'nearest' },
    ]);
    dlg.close();

    // 2. Warm-cache click with stale bodyEl.scrollTop = 420 -> synchronous center + active rAF re-center + preventScroll
    rafQueue = [];
    bodyEl.scrollTop = 420;
    impulses[0].click();
    const warmRow = q(dlg, '.is-focused-tag');
    assert.ok(warmRow && warmRow.classList.contains('mw-keywords-tag-row'));
    const warmSel = q(warmRow, '.mw-keywords-map-select');
    assert.equal(warmRow.getAttribute('data-tag'), 'disaster movie');
    assert.deepEqual(warmRow.scrollIntoViewCalls, [{ block: 'center', inline: 'nearest' }]);
    assert.deepEqual(warmSel.lastFocusOptions, { preventScroll: true });
    assert.equal(doc.activeElement, warmSel);
    assert.equal(rafQueue.length, 1);
    runRaf();
    assert.deepEqual(warmRow.scrollIntoViewCalls, [
      { block: 'center', inline: 'nearest' },
      { block: 'center', inline: 'nearest' },
    ]);
    dlg.close();

    // 2a. rAF follow-up is skipped after dlg.close()
    rafQueue = [];
    impulses[0].click();
    const closedRow = q(dlg, '.is-focused-tag');
    assert.equal(closedRow.scrollIntoViewCalls.length, 1);
    assert.equal(rafQueue.length, 1);
    dlg.close();
    runRaf();
    assert.equal(closedRow.scrollIntoViewCalls.length, 1);

    // 2b. rAF follow-up is skipped when rowToCenter.isConnected === false
    rafQueue = [];
    impulses[0].click();
    const detachedRow = q(dlg, '.is-focused-tag');
    assert.equal(detachedRow.scrollIntoViewCalls.length, 1);
    assert.equal(rafQueue.length, 1);
    detachedRow.isConnected = false;
    runRaf();
    assert.equal(detachedRow.scrollIntoViewCalls.length, 1);
    dlg.close();

    // 3. Normal open without focusTag resets stale scrollTop and does not call scrollIntoView on any tag row
    rafQueue = [];
    bodyEl.scrollTop = 420;
    kwBtn.click();
    assert.equal(bodyEl.scrollTop, 0);
    assert.equal(rafQueue.length, 0);
    const allRows = qa(dlg, '.mw-keywords-tag-row');
    assert.ok(allRows.length > 0 && allRows.every((r) => r.scrollIntoViewCalls.length === 0));
    // Normal inline focus (Escape on Beispiel-Filme) stays without preventScroll
    q(dlg, '[data-examples-tag="pandemic"]').click();
    dlg.dispatchEvent({ type: 'keydown', key: 'Escape' });
    assert.equal(q(dlg, '[data-examples-tag="pandemic"]').lastFocusOptions, undefined);
    dlg.close();
  } finally {
    if (hadOwnRaf) globalThis.requestAnimationFrame = prevRaf;
    else delete globalThis.requestAnimationFrame;
    p.destroy();
  }
});
