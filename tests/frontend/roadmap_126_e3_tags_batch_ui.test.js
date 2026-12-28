import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStaticAssetVersion } from './_cache_version.js';
import { initTagsBatchUI, isTagsBatchModalOpen } from '../../gui/static/js/tags_batch_ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), rd = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8'), VOID = new Set(['img', 'input', 'br', 'hr', 'source', 'meta', 'link']), ok = (d, s = 200) => ({ ok: s >= 200 && s < 300, status: s, json: async () => d });

function mockDom(html = '') {
  const byId = new Map(), dLs = {}, reg = (n) => { if (n?.id) byId.set(n.id, n); (n?.children || []).forEach(reg); };
  const find = (r, s) => { for (const c of r.children) { if (s[0] === '#' ? c.id === s.slice(1) : s[0] === '.' ? c.classList.contains(s.slice(1)) : c.tagName.toLowerCase() === s) return c; const x = find(c, s); if (x) return x; } return null; };
  const txt = (e) => e._t.join('') + e.children.map(txt).join('');
  const mk = (tag) => {
    const cls = new Set(), at = new Map(), ls = {}; let id = '';
    const el = {
      tagName: tag.toUpperCase(), type: '', value: '', checked: false, disabled: false, children: [], ownerDocument: null, _t: [],
      get id() { return id; }, set id(v) { if ((id = String(v || ''))) byId.set(id, el); },
      get className() { return [...cls].join(' '); }, set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : Boolean(f); on ? cls.add(c) : cls.delete(c); return on; }, contains: (c) => cls.has(c) },
      setAttribute(k, v) { const sv = String(v); at.set(k, sv); if (k === 'id' || k === 'type' || k === 'value') el[k] = sv; else if (k === 'class') el.className = sv; else if (k === 'disabled' || k === 'checked') el[k] = true; },
      getAttribute: (k) => at.get(k) ?? null,
      appendChild(c) { c.ownerDocument = el.ownerDocument; el.children.push(c); if (el.tagName === 'SELECT' && c.tagName === 'OPTION' && !el.value) el.value = c.value; reg(c); return c; },
      addEventListener(ev, f) { (ls[ev] = ls[ev] || []).push(f); },
      dispatchEvent(ev) { const e = typeof ev === 'string' ? { type: ev } : ev; e.target ||= el; e.preventDefault ||= () => {}; (ls[e.type] || []).slice().forEach((f) => f.call(el, e)); },
      focus() { if (el.ownerDocument) el.ownerDocument.activeElement = el; }, querySelector: (s) => find(el, s.trim()),
      get textContent() { return txt(el); }, set textContent(v) { el.children.length = 0; el._t = [String(v ?? '')]; }, set innerHTML(v) { parse(el, String(v || '')); },
    };
    return el;
  };
  const parse = (root, str) => {
    root.children.length = 0; root._t = []; const st = [root];
    for (const m of str.matchAll(/<(\/?)([a-z0-9\-]+)([^>]*)>|([^<]+)/gi)) {
      if (m[4] !== undefined) { st.at(-1)._t.push(m[4].replace(/&amp;/g, '&')); continue; }
      const t = m[2].toLowerCase();
      if (m[1] === '/') { for (let i = st.length - 1; i > 0; i -= 1) if (st[i].tagName.toLowerCase() === t) { st.length = i; break; } continue; }
      const el = mk(t); el.ownerDocument = doc;
      for (const a of (m[3] || '').matchAll(/([a-z0-9\-:]+)(?:=["']([^"']*)["'])?/gi)) if (a[1]) el.setAttribute(a[1], a[2] ?? '');
      st.at(-1).appendChild(el); if (!VOID.has(t) && !/\/\s*$/.test(m[3] || '')) st.push(el);
    }
  };
  const body = mk('body'), doc = { body, activeElement: null, createElement: (t) => Object.assign(mk(t), { ownerDocument: doc }), getElementById: (id) => byId.get(id) || null, addEventListener: (ev, f) => { (dLs[ev] = dLs[ev] || []).push(f); }, removeEventListener: (ev, f) => { dLs[ev] = (dLs[ev] || []).filter((x) => x !== f); }, fireKey: (key) => (dLs.keydown || []).slice().forEach((f) => f({ type: 'keydown', key, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} })) };
  body.ownerDocument = doc; if (html) parse(body, html); return doc;
}

test('E3-AK3 & E3-AK4: Facade/CSS/A11y, dry-run->apply, partial failures, Esc/focus & docs', async () => {
  const h = rd('gui/static/index.html'), app = rd('gui/static/app.js'), css = rd('gui/static/style.css');
  const v = getStaticAssetVersion();
  const imps = [...app.matchAll(/from\s+['"](\.\/js\/[^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual([imps.length, imps.every((i) => i.endsWith(`?v=${v}`)), !app.includes('tags_batch_ui.js')], [12, true, true]);
  assert.match(rd('gui/static/js/nfo_ui.js'), new RegExp(`from\\s+['"]\\.\\/tags_batch_ui\\.js\\?v=${v}['"]`));
  const e3Css = css.slice(css.indexOf('ROADMAP #126 E3'));
  assert.ok(e3Css.length > 500 && !/in\s+oklch|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(e3Css) && /@media\s*\(max-width:\s*640px\)/.test(e3Css) && /@media\s*\(forced-colors:\s*active\)/.test(e3Css) && /:focus-visible/.test(e3Css));
  assert.ok(/\.mw-tb-ov:not\(\.hidden\)\s*\{[^}]*opacity:\s*1[^}]*pointer-events:\s*auto/.test(e3Css) && /\.mw-tb-dlg\s*\{[^}]*max-width:\s*820px/.test(e3Css));

  const doc = mockDom(h.slice(h.indexOf('<div id="library-tab-tools"'), h.indexOf('<div id="view-settings"')) + h.slice(h.indexOf('<div id="modal-tags-batch-preview"'), h.indexOf('<!-- Modal: Health-Hinweise')));
  const $ = (id) => doc.getElementById(id), dlg = $('modal-tags-batch-preview').querySelector('.mw-tb-dlg'), reqs = [];
  assert.ok($('library-tab-tools').querySelector('#widget-tags-batch') && /Kinder-Freigaben & Tags \(Stapel\)/.test($('widget-tags-batch').textContent));
  assert.deepEqual([dlg.getAttribute('role'), dlg.getAttribute('aria-modal'), dlg.getAttribute('aria-labelledby'), $('btn-tags-batch-apply').disabled], ['dialog', 'true', 'tags-batch-modal-title', true]);
  assert.match($('tags-batch-asymmetry-note').textContent, /movie\.nfo.*tvshow\.nfo/s);

  const cfg = { sync_categories: [{ id: 'cat-filme', name: 'Filme', nas_sub: '/Filme', targets: { nas: '/Filme' } }], tag_profiles: [{ id: 'leon', name: 'Leon', tag: 'kind-leon', max_fsk: 6 }], quick_tags: ['gast-ok'] };
  const fetchMock = async (u, o = {}) => {
    reqs.push({ u, body: o.body ? JSON.parse(o.body) : null });
    if (u === '/api/collections') return ok({ collections: [{ id: 'c1', name: 'Fam', items: [{}] }] });
    if (u.endsWith('/preview')) return ok({ ok: true, emby_available: true, summary: { total: 2, will_add: 2, already_present: 0, not_in_emby: 0, error: 0 }, items: [{ title: 'Abenteuer', media_type: 'movie', emby_id: 'm1', status: 'will_add', fsk: 12, tags_to_add: ['kind-leon'], hints: ['Vorgemerkt (Leon): FSK 12 > FSK 6.'] }, { title: 'Bluey', media_type: 'tvshow', emby_id: 's1', status: 'will_add', fsk: null, tags_to_add: ['kind-leon'], hints: ['Ohne FSK.', 'Serie: Tag auf Serienebene.'] }] });
    if (u.endsWith('/apply')) { const fi = [{ title: 'Abenteuer', media_type: 'movie', status: 'error', error: 'Timeout.' }, { title: 'Bluey', media_type: 'tvshow', status: 'applied_nfo_warning', nfo_status: 'missing', error: 'Emby OK, tvshow.nfo fehlt.' }]; return ok({ ok: false, partial: true, emby_available: true, summary: { total: 2, applied: 0, applied_nfo_warning: 1, already_present: 0, not_in_emby: 0, error: 1 }, items: fi, failed_items: fi }); }
    return ok({});
  };
  const ctrl = initTagsBatchUI({ doc, fetch: fetchMock, getSettings: () => cfg });
  const trg = $('btn-open-tags-batch'), appBtn = $('btn-tags-batch-apply'), sc = $('tags-batch-scope-select');
  await ctrl.open({ triggerEl: trg });
  assert.deepEqual([isTagsBatchModalOpen(doc), appBtn.disabled], [true, true]);
  sc.value = 'folder'; sc.dispatchEvent('change');
  assert.deepEqual([$('tags-batch-target-folder-wrap').classList.contains('hidden'), $('tags-batch-target-collection-wrap').classList.contains('hidden')], [false, true]);
  sc.value = 'collection'; sc.dispatchEvent('change');
  ctrl.setPresenceFilter('missing');
  const cb = $('tags-batch-profiles-list').querySelector('input'); cb.checked = true; cb.dispatchEvent('change');
  await ctrl.runPreview();
  assert.deepEqual([reqs.at(-1).u, reqs.at(-1).body.tags, appBtn.disabled], ['/api/nas/tags-batch/preview', ['kind-leon'], false]);
  assert.match($('tags-batch-count-will-add').textContent, /Ohne Tag: 2/);
  assert.match($('tags-batch-list').textContent, /Status: Wird ergänzt.*Vorgemerkt \(Leon\).*Serienebene/s);
  sc.value = 'category'; sc.dispatchEvent('change'); assert.equal(appBtn.disabled, true);
  sc.value = 'collection'; sc.dispatchEvent('change');
  await ctrl.runPreview(); await ctrl.runApply();
  const rep = $('tags-batch-report');
  assert.deepEqual([reqs.at(-1).u, appBtn.disabled, rep.classList.contains('hidden'), rep.getAttribute('role')], ['/api/nas/tags-batch/apply', true, false, 'alert']);
  assert.match(rep.textContent, /Teilfehler \/ Hinweise \(2\).*Abenteuer.*Timeout.*Bluey.*tvshow\.nfo fehlt/s);
  doc.fireKey('Escape'); assert.deepEqual([isTagsBatchModalOpen(doc), doc.activeElement], [false, trg]);

  const rm = rd('ROADMAP.md'), i125 = rm.indexOf('## 125.'), i126 = rm.indexOf('## 126.');
  assert.match(rd('API.md'), /POST \/api\/nas\/tags-batch\/preview.*POST \/api\/nas\/tags-batch\/apply/s);
  assert.ok(i125 > 0 && i126 > i125 && ['KI-Vorschläge', 'Regelautomatik', 'Ownership-Register', 'Sichtbarkeits-Check', '/api/nas/fsk-batch/*'].every((t) => rm.slice(i126).includes(t)));
});
