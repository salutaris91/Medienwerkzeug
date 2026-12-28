import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importStaticModule } from './_cache_version.js';

const { initTagsBatchUI, KIDS_DEFAULT_EXCLUDED_GENRES, computeKidsExcludedGenres } = await importStaticModule('js/tags_batch_ui.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });
const VOID = new Set(['img', 'input', 'br', 'hr']);

function minDom(html) {
  const byId = new Map(), reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const all = (r, p, o = []) => { for (const c of r.children) { if (p(c)) o.push(c); all(c, p, o); } return o; };
  const txt = (e) => e._t.join('') + e.children.map(txt).join('');
  const mk = (t) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: t.toUpperCase(), type: '', value: '', checked: false, disabled: false, children: [], _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id' || k === 'type' || k === 'value') el[k] = sv; else if (k === 'class') el.className = sv; else if (k === 'disabled' || k === 'checked') el[k] = true; },
      getAttribute: (k) => at.get(k) ?? null, _all: (p) => all(el, p), focus() {},
      appendChild(c) { el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && !el.value) el.value = c.value; reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).slice().forEach((f) => f.call(el, e)); },
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&')); continue; }
      const t = m[2].toLowerCase(); if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); for (const a of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (a[1]) el.setAttribute(a[1], a[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t)) st.push(el);
    }
  };
  const body = mk('body'); parse(body, html);
  return { body, createElement: mk, getElementById: (id) => byId.get(id) || null, addEventListener() {}, removeEventListener() {} };
}

const h = rd('gui/static/index.html');
const bHtml = h.slice(h.indexOf('<div id="library-tab-tools"'), h.indexOf('<div id="view-settings"')) + h.slice(h.indexOf('<div id="modal-tags-batch-preview"'), h.indexOf('<!-- Modal: Health-Hinweise'));
const it = (title, media_type, emby_id, status, fsk, genres = []) => ({ title, media_type, emby_id, status, fsk, genres, tags_to_add: status === 'will_add' ? ['kind-leon'] : [], hints: [] });
const cfg = { sync_categories: [{ id: 'cf', name: 'Filme', nas_sub: '/F', targets: { nas: '/F' } }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: [] };

test('127-UX: computeKidsExcludedGenres handles DE/EN case-insensitively and preserves kids genres', () => {
  assert.ok(['horror', 'thriller', 'krimi', 'crime', 'krieg', 'kriegsfilm', 'war', 'war & politics', 'mystery', 'drama', 'action', 'western'].every((g) => KIDS_DEFAULT_EXCLUDED_GENRES.includes(g)));
  assert.deepEqual(computeKidsExcludedGenres(['Animation', 'Familie', 'Horror', 'horror', 'Krimi', 'War & Politics', 'Abenteuer', 'Komödie', 'THRILLER']), ['Horror', 'Krimi', 'War & Politics', 'THRILLER']);
  assert.deepEqual(computeKidsExcludedGenres(null), []);
  assert.deepEqual(computeKidsExcludedGenres('horror'), []);
});

test('127-UX: profile_gap auto-excludes non-kids genres & selIds, collection stays backwards-compatible, keep-visible & calm limit banner', async () => {
  const doc = minDom(bHtml), $ = (id) => doc.getElementById(id), reqs = [];
  const gapRes = {
    ok: true, emby_available: true, scope: 'profile_gap',
    limit_warning: 'Zeige 1–200 von 280 Titeln.', emby_error: '',
    summary: { total: 3, total_found: 280, max_batch_items: 200, offset: 0, has_more: true, will_add: 3, already_present: 0, not_in_emby: 0, error: 0, available_genres: ['Familie', 'Horror', 'Thriller', 'Kriegsfilm'] },
    items: [it('Paddington', 'movie', 'm1', 'will_add', 0, ['Familie']), it('Grusel', 'movie', 'm2', 'will_add', 6, ['Horror', 'Thriller']), it('Front', 'movie', 'm3', 'will_add', 6, ['Kriegsfilm'])],
  };
  const colRes = {
    ok: true, emby_available: true, limit_warning: 'Zeige 1–200 von 280 Titeln.', emby_error: 'Emby-Hinweis',
    summary: { total: 2, total_found: 280, max_batch_items: 200, offset: 0, has_more: true, will_add: 2, already_present: 0, not_in_emby: 0, error: 0, available_genres: ['Familie', 'Horror'] },
    items: [it('Paddington', 'movie', 'm1', 'will_add', 0, ['Familie']), it('Grusel', 'movie', 'm2', 'will_add', 12, ['Horror'])],
  };
  const ctrl = initTagsBatchUI({
    doc, getSettings: () => cfg,
    fetch: async (u, o = {}) => {
      const b = o.body ? JSON.parse(o.body) : null; reqs.push({ u, b });
      if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'Fam', items: [{}] }] });
      if (u.endsWith('/preview')) return ok(b?.scope === 'profile_gap' ? gapRes : colRes);
      return ok({ ok: true, emby_available: true, summary: { applied: b.emby_ids.length }, items: [], failed_items: [] });
    },
  });

  // 1. profile_gap: auto kids preset + only visible selIds + consolidated block banner (no duplicate limit-info)
  await ctrl.open({ triggerEl: $('btn-open-tags-family-check'), initialScope: 'profile_gap' });
  await ctrl.runPreview();
  const kidsBtn = $('btn-tags-batch-kids-preset');
  assert.deepEqual([ctrl.getSelectedItemIds(), kidsBtn.getAttribute('aria-pressed'), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [['m1'], 'true', true]);
  assert.deepEqual([$('tags-batch-limit-info').classList.contains('hidden'), $('tags-batch-pager').classList.contains('hidden'), $('tags-batch-error-inline').classList.contains('hidden')], [true, false, true]);
  assert.match($('tags-batch-pager-info').textContent, /Block 1.*280/);
  assert.equal($('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') !== null).length, 1);

  // Toggle individual genre chips freely & toggle preset off/on
  const horrorChip = $('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Horror'));
  horrorChip.dispatchEvent('click'); // exclude -> off (Grusel still has Thriller excluded)
  assert.deepEqual([kidsBtn.getAttribute('aria-pressed'), $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') !== null).length], ['false', 1]);
  const thrillerChip = $('tags-batch-filter-genres').children.find((b) => b.textContent.includes('Thriller'));
  thrillerChip.dispatchEvent('click'); // exclude -> off (Grusel now visible)
  assert.equal($('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') !== null).length, 2);
  kidsBtn.dispatchEvent('click'); // re-excludes Horror/Thriller/Kriegsfilm
  assert.equal(kidsBtn.getAttribute('aria-pressed'), 'true');
  kidsBtn.dispatchEvent('click'); // releases all non-kids genres
  assert.deepEqual([kidsBtn.getAttribute('aria-pressed'), $('tags-batch-list')._all((e) => e.getAttribute('data-batch-item-id') !== null).length], ['false', 3]);

  // Re-activate kids preset before apply -> sends only ['m1']
  kidsBtn.dispatchEvent('click');
  await ctrl.runApply();
  assert.deepEqual(reqs.filter((r) => r.u.endsWith('/apply')).at(-1).b.emby_ids, ['m1']);

  // 2. collection: kids preset off by default, auto filter adapts selIds without warning; manual action protects selIds & shows keep-visible warning; emby_error separated from pager
  $('tags-batch-scope-select').value = 'collection'; $('tags-batch-scope-select').dispatchEvent('change');
  ctrl.setPresenceFilter('missing');
  ctrl.setSelectedTags(['kind-leon']);
  await ctrl.runPreview();
  assert.deepEqual([ctrl.getSelectedItemIds(), kidsBtn.getAttribute('aria-pressed'), $('tags-batch-limit-info').classList.contains('hidden'), $('tags-batch-error-inline').textContent], [['m1', 'm2'], 'false', true, 'Emby-Hinweis']);
  assert.match($('tags-batch-pager-info').textContent, /Block 1.*280/);
  kidsBtn.dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [['m1'], true]);
  kidsBtn.dispatchEvent('click');
  $('btn-tags-batch-select-visible').dispatchEvent('click');
  kidsBtn.dispatchEvent('click');
  assert.deepEqual([$('tags-batch-hidden-selected-warn').classList.contains('hidden'), $('tags-batch-hidden-selected-text').textContent.includes('1 ausgewählte')], [false, true]);
  $('btn-tags-batch-keep-visible').dispatchEvent('click');
  assert.deepEqual([ctrl.getSelectedItemIds(), $('tags-batch-hidden-selected-warn').classList.contains('hidden')], [['m1'], true]);
});

test('127-UX: 2-column CSS overrides utilities.css, preserves compact NFO note & 5-theme WCAG-AA discipline', () => {
  const css = rd('gui/static/style.css'), util = rd('gui/static/utilities.css');
  const uxCss = css.slice(css.indexOf('ROADMAP #127 UX-Polish'));
  assert.match(util, /\.mw-modal\s*\{[^}]*max-width:\s*500px/);
  assert.match(uxCss, /#modal-tags-batch-preview\s+\.mw-tb-dlg,\s*\.mw-modal\.mw-tb-dlg\{[^}]*max-width:1120px/);
  assert.match(uxCss, /@media\s*\(min-width:\s*900px\)\{[^}]*grid-template-columns:minmax\(300px,410px\)\s+minmax\(0,1fr\)/);
  assert.match(uxCss, /\.mw-tb-list\{flex:1 1 auto;min-height:360px;max-height:none;overflow-y:auto\}/);
  assert.match(uxCss, /@media\s*\(max-width:\s*640px\)/);
  assert.match(uxCss, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(uxCss, /:focus-visible/);
  assert.equal(/\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(uxCss), false);
  assert.match(h, /<details[^>]*id="tags-batch-asymmetry-details"[^>]*>[\s\S]*<summary[^>]*>ⓘ Details zu Emby &amp; NFO<\/summary>[\s\S]*id="tags-batch-asymmetry-note"[^>]*mw-tb-note--compact[^>]*>[\s\S]*Emby[\s\S]*movie\.nfo[\s\S]*tvshow\.nfo[\s\S]*<\/details>/);
});
