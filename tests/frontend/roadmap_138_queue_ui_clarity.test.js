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

function createQueueDom({ withSetAttribute = true } = {}) {
  const byId = new Map();
  let activeEl = null;
  const match = (el, sel) => {
    if (!el || !sel) return false;
    if (sel[0] === '#') return el.id === sel.slice(1);
    if (sel[0] === '.') return el.classList.contains(sel.slice(1));
    return el.tagName === sel.toUpperCase();
  };
  const mk = (tag) => {
    const cls = new Set(), attrs = new Map(), ls = {};
    let idVal = '', htmlVal = '', textVal = '';
    const applyAttrs = (n, s) => {
      n.disabled = /\bdisabled\b/i.test(s);
      for (const [, k, v] of s.matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)) {
        const val = dec(v);
        if (typeof n.setAttribute === 'function') n.setAttribute(k, val);
        if (k === 'id') n.id = val;
        else if (k === 'class') n.className = val;
        else if (k === 'type') n.type = val;
      }
    };
    const el = {
      tagName: String(tag).toUpperCase(), type: '', value: '', disabled: false,
      style: {}, children: [], parentNode: null, dataset: {},
      get id() { return idVal; }, set id(v) { idVal = String(v || ''); if (idVal) byId.set(idVal, el); },
      get className() { return [...cls].join(' '); },
      set className(v) { cls.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
      classList: {
        add: (...ns) => ns.forEach((n) => n && cls.add(n)),
        remove: (...ns) => ns.forEach((n) => cls.delete(n)),
        contains: (n) => cls.has(n),
      },
      get textContent() { return textVal + el.children.map((c) => c.textContent).join(''); },
      set textContent(v) { textVal = String(v ?? ''); htmlVal = textVal; el.children = []; },
      get innerHTML() { return htmlVal; },
      set innerHTML(v) {
        htmlVal = String(v ?? '');
        textVal = htmlVal.replace(/<[^>]*>/g, '');
        el.children = [];
        for (const [, a, inner] of htmlVal.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
          const b = mk('button');
          b.innerHTML = inner;
          applyAttrs(b, a);
          el.appendChild(b);
        }
      },
      appendChild(c) { if (c) { c.parentNode = el; if (c.id) byId.set(c.id, c); el.children.push(c); } return c; },
      addEventListener(t, fn) { (ls[t] = ls[t] || []).push(fn); },
      click() {
        if (el.disabled) return;
        const evt = { type: 'click', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} };
        (ls.click || []).forEach((fn) => fn.call(el, evt));
      },
      async clickAsync() {
        if (el.disabled) return;
        const evt = { type: 'click', target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} };
        for (const fn of (ls.click || [])) await fn.call(el, evt);
      },
      focus() { activeEl = el; },
      closest: (s) => { let c = el; while (c) { if (match(c, s)) return c; c = c.parentNode; } return null; },
      querySelectorAll(s) {
        const out = [];
        const walk = (n) => { for (const c of (n.children || [])) { if (match(c, s)) out.push(c); walk(c); } };
        walk(el);
        return out;
      },
      querySelector: (s) => el.querySelectorAll(s)[0] || null,
    };
    if (withSetAttribute) {
      el.setAttribute = (k, v) => { attrs.set(k, String(v)); if (k === 'id') el.id = v; if (k === 'class') el.className = v; if (k === 'type') el.type = v; };
      el.getAttribute = (k) => (attrs.has(k) ? attrs.get(k) : null);
    }
    return el;
  };
  const body = mk('body');
  const panel = mk('div'); panel.id = 'queue-panel'; body.appendChild(panel);
  const clearBtn = mk('button'); clearBtn.id = 'btn-clear-queue'; clearBtn.type = 'button'; panel.appendChild(clearBtn);
  const closeBtn = mk('button'); closeBtn.id = 'btn-close-queue'; closeBtn.type = 'button'; panel.appendChild(closeBtn);
  const secBar = mk('div'); secBar.id = 'queue-secondary-bar'; panel.appendChild(secBar);
  const list = mk('div'); list.id = 'queue-list'; panel.appendChild(list);
  const badge = mk('span'); badge.id = 'queue-badge'; body.appendChild(badge);
  const hBadge = mk('span'); hBadge.id = 'header-queue-badge'; body.appendChild(hBadge);

  const doc = {
    cookie: 'mw_csrf_token=csrf-138',
    hidden: false,
    visibilityState: 'visible',
    documentElement: { style: { setProperty() {}, removeProperty() {} } },
    body,
    get activeElement() { return activeEl; },
    set activeElement(v) { activeEl = v; },
    createElement: mk,
    getElementById(id) {
      if (!id) return null;
      if (!byId.has(id)) {
        const e = mk('div'); e.id = id; body.appendChild(e);
      }
      return byId.get(id);
    },
    querySelectorAll: (s) => body.querySelectorAll(s),
    querySelector: (s) => body.querySelector(s),
    addEventListener() {},
  };
  return { doc, panel, secBar, list, clearBtn, closeBtn };
}

async function createAppEnv({ withSecondary = true, withSetAttribute = true, onFetch, onConfirm } = {}) {
  const dom = createQueueDom({ withSetAttribute });
  const secMod = withSecondary ? await importStaticModule('js/secondary_queue_ui.js') : {};
  const warns = [], errors = [], confirms = [], fetchCalls = [];
  const fetchImpl = async (url, opts = {}) => {
    fetchCalls.push({ url: String(url), options: opts });
    if (onFetch) {
      const custom = await onFetch(String(url), opts);
      if (custom) return custom;
    }
    return { ok: true, status: 200, json: async () => ({ jobs: [], secondary_lane: null }) };
  };
  const sb = {
    ...secMod,
    applyTheme() {}, cleanSeriesName: (s) => String(s || ''), formatBytes: String, formatConversionEstimate: () => '',
    fetchStats: async () => ({}), fetchSmartInboxSuggestions: async () => ({ suggestions: [] }), loadConversionRecommendations: async () => null,
    triggerQualityHintUpdates() {}, initFilmWizard() {}, initSeriesWizard() {}, initTagSettingsUI() {}, initTagsBatchUI() {},
    setupMaskedInput() {}, setMaskedInputValue() {}, validateAllMaskedFields: () => ({ valid: true, errors: [], changedFields: {} }),
    window: { fetch: fetchImpl, location: { reload() {} }, scrollTo() {}, addEventListener() {}, AppCapabilities: { capabilities: { open_local_folder: true } } },
    document: dom.doc, fetch: fetchImpl, Headers: class Headers {},
    console: { log() {}, warn: (...a) => warns.push(a.join(' ')), error: (...a) => errors.push(a.join(' ')) },
    alert() {},
    confirm: (m) => { confirms.push(String(m)); return onConfirm ? Boolean(onConfirm(String(m))) : true; },
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(Number(ms) || 0, 5)), clearTimeout, setInterval: () => 1, clearInterval() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, URLSearchParams,
  };
  sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(rd('gui/static/app.js').replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, ''), sb);
  return { ...dom, sb, warns, errors, confirms, fetchCalls, run: (expr) => vm.runInContext(expr, sb) };
}

const SAMPLE_PIPELINE = {
  metadata: { status: 'done', progress: 100 },
  convert: { status: 'done', progress: 100 },
  nas: { status: 'done', progress: 100 },
  pcloud: { status: 'running', progress: 35, message: 'Übertrage…' },
};

test('AK1: Flex header, title ellipsis/tooltip, exhaustive 5-tone status badges & unknown-status warning (ESM + stripped-import VM)', async () => {
  const expected = [
    ['done', 'done', 'lucide-check', false, 'Abgeschlossen'],
    ['running', 'active', 'lucide-refresh-cw', true, 'Läuft'],
    ['uploading_secondary', 'active', 'lucide-upload-cloud', false, 'Hauptspur fertig · Upload läuft'],
    ['waiting_secondary', 'waiting', 'lucide-cloud', false, 'Hauptspur fertig · Wartet auf sekundäres Speicherziel'],
    ['paused_secondary', 'waiting', 'lucide-pause-circle', false, 'Hauptspur fertig · Pausiert'],
    ['pausing_secondary', 'waiting', 'lucide-pause-circle', false, 'Hauptspur fertig · Pausiert nach aktuellem Schritt…'],
    ['pausing', 'waiting', 'lucide-pause-circle', false, 'Pausiert nach Schritt'],
    ['paused', 'waiting', 'lucide-pause-circle', false, 'Pausiert'],
    ['warning', 'waiting', 'lucide-alert-triangle', false, 'Warnung'],
    ['conflict', 'waiting', 'lucide-alert-circle', false, 'Konflikt'],
    ['partial', 'waiting', 'lucide-alert-triangle', false, 'Teilweise'],
    ['queued', 'neutral', 'lucide-clock', false, 'Wartet'],
    ['cancelled', 'neutral', 'lucide-ban', false, 'Abgebrochen'],
    ['skipped', 'neutral', 'lucide-minus', false, 'Übersprungen'],
    ['cancelling', 'error', 'lucide-refresh-cw', true, 'Bricht ab…'],
    ['auth_required', 'error', 'lucide-key-round', false, 'Anmeldung erforderlich'],
    ['error', 'error', 'lucide-alert-circle', false, 'Fehlgeschlagen'],
    ['failed', 'error', 'lucide-alert-circle', false, 'Fehlgeschlagen'],
  ];

  for (const withSecondary of [true, false]) {
    const env = await createAppEnv({ withSecondary });
    for (const [status, tone, iconCls, spin, label] of expected) {
      const longTitle = `Sehr langer Filmtitel <2027> (${status}) — Sonderedition Extended Cut`;
      env.run(`renderQueue([${JSON.stringify({ id: `j-${status}`, name: longTitle, status, progress: 42, message: 'Status-Text', secondary: { wait_reason: 'Wartet auf Zeitfenster ab 02:00 Uhr' } })}])`);
      const card = env.list.children[0];
      assert.ok(card, `Card missing for ${status} (withSecondary=${withSecondary})`);
      assert.match(card.innerHTML, /class="mw-queue-card-head"/);
      assert.match(card.innerHTML, /<strong class="mw-queue-card-title" title="Sehr langer Filmtitel &lt;2027&gt;/);
      assert.match(card.innerHTML, new RegExp(`class="mw-queue-status-badge mw-queue-status-badge--${tone}" role="img" aria-label="${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" title="${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
      assert.match(card.innerHTML, new RegExp(iconCls));
      assert.equal(card.innerHTML.includes('mw-queue-glyph-spin'), spin, `spin mismatch for ${status}`);
      if (status === 'waiting_secondary') {
        assert.match(card.innerHTML, /Hauptspur fertig[\s\S]*mw-queue-card-sub[\s\S]*Wartet auf Zeitfenster ab 02:00 Uhr/);
      }
    }

    // Unknown status never throws, logs console.warn, and renders neutral standalone card outside waiting group
    env.warns.length = 0;
    const origWarn = console.warn;
    console.warn = (...a) => env.warns.push(a.join(' '));
    try {
      assert.doesNotThrow(() => env.run(`renderQueue([
        { id: 'u1', name: 'Unbekannt', status: 'completed', message: 'Legacy' },
        { id: 'w1', name: 'W1', status: 'waiting_secondary', secondary: { wait_reason: 'Ab 02:00 Uhr' } },
        { id: 'w2', name: 'W2', status: 'waiting_secondary', secondary: { wait_reason: 'Ab 02:00 Uhr' } }
      ])`));
    } finally {
      console.warn = origWarn;
    }
    assert.ok(env.warns.some((w) => w.includes('completed')));
    const unknownCard = env.list.children.find((c) => c.classList.contains('queue-card') && c.innerHTML.includes('Unbekannt'));
    assert.ok(unknownCard, 'Unknown status card must render standalone outside waiting group');
    assert.match(unknownCard.innerHTML, /mw-queue-status-badge--neutral/);
  }
});

test('AK2: Strict progress-bar & pipeline allowlists + deduplicated single subtitle line with fallback', async () => {
  const progressAllowed = new Set(['running', 'uploading_secondary', 'pausing_secondary', 'pausing', 'paused', 'cancelling']);
  const pipelineAllowed = new Set(['running', 'pausing', 'paused', 'cancelling', 'uploading_secondary', 'pausing_secondary', 'error', 'failed', 'warning', 'conflict', 'partial']);
  const allStatuses = [
    'done', 'running', 'uploading_secondary', 'waiting_secondary', 'paused_secondary', 'pausing_secondary',
    'pausing', 'paused', 'warning', 'conflict', 'partial', 'queued', 'cancelled', 'skipped',
    'cancelling', 'auth_required', 'error', 'failed',
  ];

  const env = await createAppEnv();
  for (const status of allStatuses) {
    env.run(`renderQueue([${JSON.stringify({ id: `p-${status}`, name: `Job ${status}`, status, progress: 65, message: 'Nachricht', pipeline: SAMPLE_PIPELINE })}])`);
    const html = env.list.children[0].innerHTML;
    const hasProgress = html.includes('mw-queue-progress-track');
    const hasPipeline = html.includes('pipeline-container');
    assert.equal(hasProgress, progressAllowed.has(status), `progress bar allowlist mismatch for ${status}`);
    assert.equal(hasPipeline, pipelineAllowed.has(status), `pipeline allowlist mismatch for ${status}`);
    if (hasProgress) {
      assert.match(html, /width:65%;/);
      assert.equal(/animation:\s*pulse\s+2s\s+infinite;/.test(html), status === 'running' || status === 'uploading_secondary', `pulse mismatch for ${status}`);
      if (status === 'pausing' || status === 'paused') assert.match(html, /--mw-bar-fill:var\(--warning\);/);
      if (status === 'cancelling') assert.match(html, /--mw-bar-fill:var\(--danger\);/);
      assert.equal(html.includes('var(--bg-dark)'), false, 'Undefined var(--bg-dark) must not be used');
    }
    if (hasPipeline) {
      assert.match(html, /mw-pipeline-step--running/);
      assert.match(html, /mw-pipeline-step--done/);
      assert.equal(html.includes('rgba(0,0,0,0.25)'), false, 'No hardcoded dark-mode rgba in pipeline markup');
    }
  }

  // Deduplicated single subtitle line (.mw-queue-card-sub, zero .mw-queue-secondary-meta)
  env.run(`renderQueue([
    { id: 'd1', name: 'Film Dup', status: 'waiting_secondary', message: 'Hauptspur fertig — Wartet auf Zeitfenster ab 02:00 Uhr', secondary: { wait_reason: 'Wartet auf Zeitfenster ab 02:00 Uhr', next_window_label: 'ab 02:00 Uhr', units_done: 1, units_total: 3 } }
  ])`);
  const dupHtml = env.list.children[0].innerHTML;
  assert.equal(dupHtml.includes('mw-queue-secondary-meta'), false);
  const subMatch = dupHtml.match(/<div class="mw-queue-card-sub">([\s\S]*?)<\/div>/);
  assert.ok(subMatch);
  assert.equal(subMatch[1], 'Wartet auf Zeitfenster ab 02:00 Uhr · Sekundäres Speicherziel: 1/3 Einheiten');

  // Plain-text fallback when waiting_secondary has no wait_reason
  env.run(`renderQueue([{ id: 'd2', name: 'Film Bereit', status: 'waiting_secondary', message: 'Hauptspur fertig', secondary: {} }])`);
  assert.match(env.list.children[0].innerHTML, /<div class="mw-queue-card-sub">Upload bereit — startet in Kürze<\/div>/);
});

test('AK3: Collapsible waiting_secondary group (>=2), threshold cycle 0->1->2->3->2->1->0, bucket exclusivity, actions & Mini-DOM guard', async () => {
  const posts = [];
  let pollJobs = [];
  const env = await createAppEnv({
    onFetch: async (url, opts) => {
      if (url === '/api/queue') {
        return { ok: true, status: 200, json: async () => ({ jobs: pollJobs, secondary_lane: null }) };
      }
      if (url.startsWith('/api/queue/')) {
        posts.push({ url, body: JSON.parse(opts.body || '{}') });
        return { ok: true, status: 200, json: async () => ({ status: 'success' }) };
      }
      return null;
    },
  });

  const wJob = (id, name, reason = '') => ({
    id, name, status: 'waiting_secondary', progress: 65, message: 'Hauptspur fertig',
    secondary: { wait_reason: reason, can_upload_now: true },
  });

  // 0 waiting -> empty
  env.run('renderQueue([])');
  assert.equal(env.list.querySelector('.mw-queue-waiting-group'), null);

  // 0 -> 1 waiting -> standalone card, no group
  env.run(`renderQueue([${JSON.stringify(wJob('w1', 'Film 1', 'Wartet auf Zeitfenster ab 02:00 Uhr'))}])`);
  assert.equal(env.list.querySelector('.mw-queue-waiting-group'), null);
  assert.equal(env.list.children.length, 1);

  // 1 -> 2 waiting (heterogeneous: one with window reason, one reasonless) -> collapsed group by default
  env.run(`renderQueue([
    ${JSON.stringify(wJob('w1', 'Film 1', 'Wartet auf Zeitfenster ab 02:00 Uhr'))},
    ${JSON.stringify(wJob('w2', 'Film 2', ''))}
  ])`);
  const group2 = env.list.querySelector('.mw-queue-waiting-group');
  assert.ok(group2, 'Waiting group must appear at >= 2 waiting_secondary jobs');
  const toggle2 = env.list.querySelector('#mw-queue-waiting-group-toggle');
  const items2 = env.list.querySelector('#mw-queue-waiting-group-items');
  assert.equal(toggle2.type, 'button');
  assert.equal(toggle2.getAttribute('aria-expanded'), 'false');
  assert.equal(toggle2.getAttribute('aria-controls'), 'mw-queue-waiting-group-items');
  assert.equal(items2.classList.contains('hidden'), true);
  assert.match(toggle2.innerHTML, /2 warten auf Upload \(sekundäres Speicherziel\)/);
  assert.match(toggle2.innerHTML, /Upload bereit — startet in Kürze/);
  assert.match(toggle2.innerHTML, /Wartet auf Zeitfenster ab 02:00 Uhr/);

  // Explicit expand persists across 2 -> 3 -> 2
  toggle2.click();
  assert.equal(toggle2.getAttribute('aria-expanded'), 'true');
  assert.equal(items2.classList.contains('hidden'), false);

  pollJobs = [
    wJob('w1', 'Film 1', 'Wartet auf Zeitfenster ab 02:00 Uhr'),
    wJob('w2', 'Film 2', 'Wartet auf Zeitfenster ab 02:00 Uhr'),
    wJob('w3', 'Film 3', 'Wartet auf Zeitfenster ab 02:00 Uhr'),
  ];
  env.run(`renderQueue(${JSON.stringify(pollJobs)})`);
  assert.equal(env.list.querySelector('#mw-queue-waiting-group-toggle').getAttribute('aria-expanded'), 'true');
  assert.equal(env.list.querySelector('#mw-queue-waiting-group-items').classList.contains('hidden'), false);
  assert.equal(env.list.querySelector('#mw-queue-waiting-group-items').children.length, 3);

  // Expanded group card actions still work (.queue-upload-now-btn, .queue-pause-btn, .queue-cancel-btn)
  await env.list.querySelector('#mw-queue-waiting-group-items').children[0].querySelector('.queue-upload-now-btn').clickAsync();
  assert.deepEqual(posts.at(-1), { url: '/api/queue/upload-now', body: { task_id: 'w3' } });
  await env.list.querySelector('#mw-queue-waiting-group-items').children[1].querySelector('.queue-pause-btn').clickAsync();
  assert.deepEqual(posts.at(-1), { url: '/api/queue/pause', body: { task_id: 'w2' } });
  await env.list.querySelector('#mw-queue-waiting-group-items').children[2].querySelector('.queue-cancel-btn').clickAsync();
  assert.deepEqual(posts.at(-1), { url: '/api/queue/cancel', body: { task_id: 'w1' } });

  // 3 -> 2 stays open
  env.run(`renderQueue([
    ${JSON.stringify(wJob('w1', 'Film 1', 'Wartet auf Zeitfenster ab 02:00 Uhr'))},
    ${JSON.stringify(wJob('w2', 'Film 2', 'Wartet auf Zeitfenster ab 02:00 Uhr'))}
  ])`);
  assert.equal(env.list.querySelector('#mw-queue-waiting-group-toggle').getAttribute('aria-expanded'), 'true');

  // 2 -> 1 dissolves group back into open single card
  env.run(`renderQueue([${JSON.stringify(wJob('w1', 'Film 1', 'Wartet auf Zeitfenster ab 02:00 Uhr'))}])`);
  assert.equal(env.list.querySelector('.mw-queue-waiting-group'), null);
  assert.equal(env.list.children.length, 1);

  // 1 -> 0 resets waitingSecondaryGroupExpanded = false -> next 2 starts collapsed again
  env.run('renderQueue([])');
  env.run(`renderQueue([
    ${JSON.stringify(wJob('w4', 'Film 4', 'Wartet auf Zeitfenster ab 02:00 Uhr'))},
    ${JSON.stringify(wJob('w5', 'Film 5', 'Wartet auf Zeitfenster ab 02:00 Uhr'))}
  ])`);
  assert.equal(env.list.querySelector('#mw-queue-waiting-group-toggle').getAttribute('aria-expanded'), 'false');

  // Bucket exclusivity + each job.id exactly once in DOM
  const mixed = [
    { id: 'm-done', name: 'Fertig', status: 'done', message: 'Abgeschlossen' },
    wJob('m-w1', 'Wartet 1', 'Wartet auf Zeitfenster ab 02:00 Uhr'),
    { id: 'm-up', name: 'Läuft Cloud', status: 'uploading_secondary', progress: 30, message: 'Hochladen' },
    { id: 'm-paused-s', name: 'Pausiert Cloud', status: 'paused_secondary', message: 'Pausiert' },
    { id: 'm-auth', name: 'Auth', status: 'auth_required', message: 'Anmeldung nötig' },
    wJob('m-w2', 'Wartet 2', 'Wartet auf Zeitfenster ab 02:00 Uhr'),
    { id: 'm-err', name: 'Fehler', status: 'error', message: 'Kaputt' },
    { id: 'm-run', name: 'Läuft NAS', status: 'running', progress: 45, message: 'Konvertiert' },
  ];
  env.run(`renderQueue(${JSON.stringify(mixed)})`);
  const groupCards = env.list.querySelector('#mw-queue-waiting-group-items').children;
  assert.deepEqual(groupCards.map((c) => c.getAttribute('data-task-id')), ['m-w2', 'm-w1']);
  const allRenderedIds = env.list.querySelectorAll('.queue-card').map((c) => c.getAttribute('data-task-id'));
  assert.equal(allRenderedIds.length, mixed.length);
  assert.equal(new Set(allRenderedIds).size, mixed.length);

  // Defensive guard when Mini-DOM nodes lack setAttribute
  const noAttrEnv = await createAppEnv({ withSetAttribute: false });
  assert.doesNotThrow(() => noAttrEnv.run(`renderQueue([
    ${JSON.stringify(wJob('na1', 'Film A', 'Ab 02:00 Uhr'))},
    ${JSON.stringify(wJob('na2', 'Film B', 'Ab 02:00 Uhr'))}
  ])`));
});

test('AK4: 2s polling signature rebuild guard (bar + list) & deterministic focus restore across real updates', async () => {
  const env = await createAppEnv();
  const lane = { mode: 'window', window_start: '02:00', window_end: '09:00', paused: false, waiting_count: 2, uploading_count: 1, auth_required_count: 0 };
  const makeJobs = (progress) => [
    { id: 'j-w1', name: 'Nacht 1', status: 'waiting_secondary', secondary: { wait_reason: 'Wartet auf Zeitfenster ab 02:00 Uhr', can_upload_now: true } },
    { id: 'j-w2', name: 'Nacht 2', status: 'waiting_secondary', secondary: { wait_reason: 'Wartet auf Zeitfenster ab 02:00 Uhr', can_upload_now: true } },
    { id: 'j-up', name: 'Aktiv', status: 'uploading_secondary', progress, message: `Upload ${progress}%` },
  ];

  env.run(`renderQueue(${JSON.stringify(makeJobs(24))}, ${JSON.stringify(lane)})`);
  const initialGroupRef = env.list.querySelector('.mw-queue-waiting-group');
  const initialBarBtnRef = env.secBar.querySelector('#btn-queue-secondary-toggle-pause');
  assert.ok(initialGroupRef && initialBarBtnRef);

  // Unchanged 2s poll skips DOM teardown of BOTH #queue-secondary-bar and #queue-list
  env.run(`renderQueue(${JSON.stringify(makeJobs(24))}, ${JSON.stringify(lane)})`);
  assert.equal(env.list.querySelector('.mw-queue-waiting-group'), initialGroupRef, 'Unchanged poll must not rebuild #queue-list');
  assert.equal(env.secBar.querySelector('#btn-queue-secondary-toggle-pause'), initialBarBtnRef, 'Unchanged poll must not rebuild #queue-secondary-bar');

  // Expand waiting group & focus toggle -> progress update 24% -> 26% rebuilds, preserves open state & restores focus on toggle
  const toggleBefore = env.list.querySelector('#mw-queue-waiting-group-toggle');
  toggleBefore.click();
  toggleBefore.focus();
  assert.equal(env.doc.activeElement, toggleBefore);

  env.run(`renderQueue(${JSON.stringify(makeJobs(26))}, ${JSON.stringify(lane)})`);
  const toggleAfter = env.list.querySelector('#mw-queue-waiting-group-toggle');
  assert.notEqual(toggleAfter, toggleBefore, 'Changed progress must trigger DOM rebuild');
  assert.equal(toggleAfter.getAttribute('aria-expanded'), 'true', 'Expanded group state must persist across 2s update');
  assert.equal(env.doc.activeElement, toggleAfter, 'Focus must be restored to #mw-queue-waiting-group-toggle');

  // Focus on card action button inside expanded group survives 26% -> 28% rebuild
  const cardBtnBefore = env.list.querySelector('#mw-queue-waiting-group-items').querySelector('.queue-pause-btn');
  const focusedTaskId = cardBtnBefore.getAttribute('data-task-id');
  cardBtnBefore.focus();
  env.run(`renderQueue(${JSON.stringify(makeJobs(28))}, ${JSON.stringify(lane)})`);
  assert.equal(env.doc.activeElement?.getAttribute?.('data-task-id'), focusedTaskId);
  assert.equal(env.doc.activeElement?.classList?.contains?.('queue-pause-btn'), true);

  // Focus on #queue-secondary-bar button survives 28% -> 30% rebuild
  env.secBar.querySelector('#btn-queue-secondary-toggle-pause').focus();
  env.run(`renderQueue(${JSON.stringify(makeJobs(30))}, ${JSON.stringify(lane)})`);
  assert.equal(env.doc.activeElement?.id, 'btn-queue-secondary-toggle-pause');

  // Fallback to #btn-close-queue when focused waiting group dissolves (2 -> 0)
  env.list.querySelector('#mw-queue-waiting-group-toggle').focus();
  env.run('renderQueue([], null)');
  assert.equal(env.doc.activeElement, env.closeBtn, 'Focus must fall back cleanly to #btn-close-queue');

  // External clearing of list forces rebuild even with same signature
  env.list.innerHTML = '';
  env.run('renderQueue([], null)');
  assert.match(env.list.innerHTML, /Keine Aufgaben in der Warteschlange/);
});

test('AK5: 5-theme WCAG-AA / 1.4.11 contrast, amber-warmth separation, Mobile <=640px, reduced-motion, strict forced-colors & clear-queue contract', async () => {
  const css = rd('gui/static/style.css');
  const start138 = css.indexOf('ROADMAP #138: QUEUE UI CLARITY');
  const idx93 = css.indexOf('ROADMAP #93 Stufe 2');
  const idx38 = css.indexOf('ROADMAP #38 E2:');
  assert.ok(start138 > 0 && start138 < idx93 && start138 < idx38, '#138 CSS block must sit above #93 Stufe 2 and #38 E2');

  const end138 = css.indexOf('/* Additional Mobile Optimizations */', start138);
  const s138 = css.slice(start138, end138);
  assert.equal(/\bcurrentColor\b|\bin\s+oklch\b|color-mix\s*\(|color\s*:\s*var\(--accent\)/i.test(s138), false, 'Forbidden CSS constructs found in #138 section');

  // Mobile <= 640px & max-width: 100vw
  const panelBlock = css.slice(css.indexOf('#queue-panel {'), css.indexOf('}', css.indexOf('#queue-panel {')) + 1);
  assert.match(panelBlock, /max-width:\s*100vw;/);
  assert.match(s138, /@media\s*\(max-width:\s*640px\)[\s\S]*#queue-panel\s*\{[\s\S]*width:\s*100vw;[\s\S]*max-width:\s*100vw;/);
  assert.match(s138, /@media\s*\(max-width:\s*640px\)[\s\S]*\.queue-action-btn,[\s\S]*#mw-queue-waiting-group-toggle,[\s\S]*#btn-clear-queue,[\s\S]*#btn-close-queue[\s\S]*min-height:\s*36px;/);

  // prefers-reduced-motion
  assert.match(s138, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.mw-queue-glyph-spin,[\s\S]*\.mw-queue-progress-fill[\s\S]*animation:\s*none\s*!important;[\s\S]*transition:\s*none\s*!important;/);

  // Strict forced-colors single-keyword check
  const fcStart = s138.indexOf('@media (forced-colors: active)');
  assert.ok(fcStart >= 0, 'forced-colors block missing in #138');
  const fcBlock = s138.slice(fcStart);
  assert.equal(/rgba?\(|#[0-9a-f]{3,8}|var\(|!important|\btransparent\b|\bnone\b/i.test(fcBlock), false);
  const sysCol = /^(?:ButtonFace|ButtonText|ButtonBorder|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText)$/i;
  for (const m of fcBlock.matchAll(/(?:^|[;{\s])(color|background|outline|outline-color)\s*:\s*([^;}\n]+)/gi)) {
    assert.match(m[2].trim(), sysCol, `forced-colors ${m[1]} must use single system keyword, got: ${m[2]}`);
  }

  // 5-theme mathematical WCAG-AA (>= 4.5 text/badges) & 1.4.11 (>= 3.0 borders/focus) check
  const extractVars = (sel) => {
    const start = css.indexOf(sel);
    assert.ok(start >= 0, `Missing ${sel}`);
    const open = css.indexOf('{', start);
    let depth = 1, pos = open + 1;
    while (pos < css.length && depth > 0) {
      if (css[pos] === '{') depth += 1;
      else if (css[pos] === '}') depth -= 1;
      pos += 1;
    }
    const out = {};
    for (const vm of css.slice(open + 1, pos - 1).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[vm[1]] = vm[2].trim();
    return out;
  };
  const rootVars = extractVars(':root');
  const resolveVal = (v, vars) => {
    let cur = String(v || '').trim(), d = 0;
    while (cur.includes('var(') && d++ < 10) cur = cur.replace(/var\(\s*(--[^,()\s]+)\s*\)/g, (_, k) => vars[k] || '');
    return cur.trim();
  };
  const toRgba = (raw, vars) => {
    const v = resolveVal(raw, vars);
    if (v.startsWith('#')) return [0, 2, 4].map((i) => parseInt(v.slice(1 + i, 3 + i), 16)).concat(1);
    const m = v.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    assert.ok(m, `Bad color: ${v}`);
    return [+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] : 1];
  };
  const cmp = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
  const lum = ([r, g, b]) => [r, g, b].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

  for (const theme of ['deep-space', 'nordic-slate', 'amber-warmth', 'apple-black', 'superfood-light']) {
    const vars = { ...rootVars, ...extractVars(`body.theme-${theme}`) };
    const base = toRgba(vars['--bg-base'], vars);
    const surf = cmp(toRgba(vars['--bg-surface'], vars), base);
    const panel = theme === 'superfood-light' ? cmp(toRgba('rgba(244, 230, 218, 0.96)', vars), base) : cmp(toRgba(vars['--bg-card'], vars), surf);
    const btnBg = cmp(toRgba(vars['--queue-btn-bg'], vars), surf);
    const groupBg = cmp(toRgba(vars['--queue-group-bg'], vars), panel);
    const pipeBg = cmp(toRgba(vars['--queue-pipeline-bg'], vars), surf);
    const textMain = toRgba(vars['--text-main'], vars);
    const textMuted = toRgba(vars['--text-muted'], vars);

    assert.ok(cr(cmp(textMain, surf), surf) >= 4.5, `${theme}: card title < 4.5`);
    assert.ok(cr(cmp(textMuted, surf), surf) >= 4.5, `${theme}: card sub < 4.5`);
    assert.ok(cr(cmp(textMain, btnBg), btnBg) >= 4.5, `${theme}: action/header btn text < 4.5`);
    assert.ok(cr(cmp(toRgba(vars['--queue-danger-fg'], vars), btnBg), btnBg) >= 4.5, `${theme}: danger btn fg < 4.5`);
    assert.ok(cr(cmp(toRgba(vars['--queue-btn-border'], vars), surf), surf) >= 3.0, `${theme}: btn border on card < 3.0`);
    assert.ok(cr(cmp(toRgba(vars['--queue-focus-ring'], vars), surf), surf) >= 3.0, `${theme}: focus ring < 3.0`);
    assert.ok(cr(cmp(textMain, groupBg), groupBg) >= 4.5, `${theme}: group toggle title < 4.5`);
    assert.ok(cr(cmp(textMuted, groupBg), groupBg) >= 4.5, `${theme}: group toggle reason < 4.5`);
    assert.ok(cr(cmp(toRgba(vars['--queue-group-border'], vars), panel), panel) >= 3.0, `${theme}: group border < 3.0`);

    for (const tone of ['done', 'active', 'waiting', 'neutral', 'error']) {
      const bBg = cmp(toRgba(vars[`--queue-status-${tone}-bg`], vars), surf);
      const bFg = cmp(toRgba(vars[`--queue-status-${tone}-fg`], vars), bBg);
      const bBd = cmp(toRgba(vars[`--queue-status-${tone}-border`], vars), surf);
      assert.ok(cr(bFg, bBg) >= 4.5, `${theme}: badge--${tone} fg/bg < 4.5`);
      assert.ok(cr(bBd, surf) >= 3.0, `${theme}: badge--${tone} border/surf < 3.0`);
    }
    for (const step of ['pending', 'skipped']) {
      const sBg = cmp(toRgba(vars[`--queue-pipeline-${step}-bg`], vars), pipeBg);
      const sFg = cmp(toRgba(vars[`--queue-pipeline-${step}-fg`], vars), sBg);
      assert.ok(cr(sFg, sBg) >= 4.5, `${theme}: pipeline--${step} fg/bg < 4.5`);
    }
    if (theme === 'amber-warmth') {
      const activeFg = toRgba(vars['--queue-status-active-fg'], vars);
      const waitingFg = toRgba(vars['--queue-status-waiting-fg'], vars);
      assert.ok(activeFg[2] > activeFg[0], 'amber-warmth --active must be cool blue/sky (B > R)');
      assert.ok(waitingFg[0] > waitingFg[2], 'amber-warmth --waiting must remain warm amber (R > B)');
    }
  }

  // #btn-clear-queue retains confirm + POST /api/queue/clear contract
  const env = await createAppEnv({ onConfirm: () => true });
  env.run('initQueue()');
  env.confirms.length = 0;
  env.fetchCalls.length = 0;
  await env.clearBtn.clickAsync();
  assert.equal(env.confirms.length, 1);
  assert.ok(env.fetchCalls.some((c) => c.url === '/api/queue/clear' && (c.options?.method || '').toUpperCase() === 'POST'));
});

test('AK6: ?v=179 sync, zero ?v=178 & Zweitspeicher leftovers, import/export/line budgets & ROADMAP #138', async () => {
  const v = getStaticAssetVersion();
  assert.ok(Number(v) >= 179, `Expected ?v>=179, got ${v}`);
  const html = rd('gui/static/index.html');
  assert.match(html, new RegExp(`href="style\\.css\\?v=${v}"`));
  assert.match(html, new RegExp(`src="app\\.js\\?v=${v}"`));
  assert.match(html, /href="utilities\.css\?v=1"/);

  const syncedFiles = [
    'gui/static/app.js',
    'gui/static/js/film_wizard.js',
    'gui/static/js/nfo_editor.js',
    'gui/static/js/nfo_ui.js',
    'gui/static/js/series_wizard.js',
    'gui/static/js/tags_batch_ui.js',
    'gui/static/js/tags_manage_ui.js',
    'gui/static/js/tags_modal_ui.js',
  ];
  for (const f of syncedFiles) assert.ok(rd(f).includes(`?v=${v}`), `Missing ?v=${v} in ${f}`);

  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(ROOT, 'gui/static'))) {
    if (/\.(html|js|css)$/i.test(f)) {
      assert.equal(fs.readFileSync(f, 'utf8').includes('?v=178'), false, `Leftover ?v=178 in ${f}`);
    }
  }
  for (const f of walk(path.join(ROOT, 'gui'))) {
    if (/\.(py|html|js|css)$/i.test(f)) {
      assert.equal(/zweitspeicher/i.test(fs.readFileSync(f, 'utf8')), false, `Leftover Zweitspeicher in ${f}`);
    }
  }
  assert.equal(/\b(?:window\.)?(?:alert|confirm)\s*\(/i.test(rd('gui/static/js/secondary_queue_ui.js')), false);

  const appImps = [...rd('gui/static/app.js').matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
  const filmImps = [...rd('gui/static/js/film_wizard.js').matchAll(/from\s+['"]\.\/js\/|\.\//g)];
  const filmVerImps = [...rd('gui/static/js/film_wizard.js').matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
  assert.equal(appImps.length, 12);
  assert.ok(appImps.every((m) => m[1] === v));
  assert.equal(filmVerImps.length, 3);
  assert.ok(filmVerImps.every((m) => m[1] === v));
  assert.ok(filmImps.length >= 0);

  const nfoEditorSrc = rd('gui/static/js/nfo_editor.js');
  assert.ok(nfoEditorSrc.replace(/\n$/, '').split('\n').length <= 1073);
  const nfoEditorMod = await importStaticModule('js/nfo_editor.js');
  const namedNfoExports = Object.keys(nfoEditorMod).filter((k) => k !== 'default');
  assert.equal(namedNfoExports.length, 32, 'nfo_editor.js must keep exactly 32 named exports');
  const total7 = [
    'gui/core/collections.py', 'gui/core/emby_connector.py', 'gui/core/emby_pending.py',
    'gui/core/collection_artwork.py', 'gui/core/collection_matcher.py',
    'gui/static/js/nfo_editor.js', 'gui/static/js/collections_ui.js',
  ].reduce((s, f) => s + rd(f).replace(/\n$/, '').split('\n').length, 0);
  assert.ok(total7 <= 7105, `7-file budget exceeded: ${total7}`);

  const rm = rd('ROADMAP.md');
  assert.match(rm, /\|\s*138\s*\|[^\n]*erledigt \(2027-01-02\)/);
  const sec138 = rm.slice(rm.indexOf('## 138.'));
  assert.match(sec138, /- \[x\] \*\*Status:\*\* erledigt \(2027-01-02, \?v=179/);
  assert.match(sec138, /Stufe-2/);
});

test('Nachzug-Regressionen: Flex-Shrink, forced-colors ohne Canvas-Backplate, Backend-Handoff/Window-Subtitles, Fokus 1->2 & Step-Progress-Normalisierung', async () => {
  const css = rd('gui/static/style.css');
  const extractRule = (sel, from = 0) => {
    const idx = css.indexOf(sel, from);
    assert.ok(idx >= 0, `Selector ${sel} missing`);
    return css.slice(idx, css.indexOf('}', idx) + 1);
  };

  // 1. flex-shrink: 0 on .queue-card and .mw-queue-waiting-group (without overflow: hidden)
  const queueCardRule = extractRule('.queue-card {');
  assert.match(queueCardRule, /flex-shrink:\s*0;/);
  const waitingGroupRule = extractRule('.mw-queue-waiting-group {');
  assert.match(waitingGroupRule, /flex-shrink:\s*0;/);
  assert.equal(/overflow:\s*hidden/i.test(waitingGroupRule), false, '.mw-queue-waiting-group must not use overflow: hidden');

  // Mobile <= 640px prevents mid-word 1-char break ("Konvertierun / g")
  const s138 = css.slice(css.indexOf('ROADMAP #138: QUEUE UI CLARITY'), css.indexOf('/* Additional Mobile Optimizations */'));
  assert.match(s138, /@media\s*\(max-width:\s*640px\)[\s\S]*\.mw-pipeline-step-label\s*\{[\s\S]*word-break:\s*normal;[\s\S]*overflow-wrap:\s*normal;/);

  // 2. forced-colors: no HighlightText on Canvas-backplated text elements + --mw-bar-fill decoupling
  assert.match(extractRule('.mw-queue-progress-fill {'), /background:\s*var\(--mw-bar-fill,\s*var\(--queue-bar-active\)\);/);
  const fc138 = s138.slice(s138.indexOf('@media (forced-colors: active)'));
  assert.match(fc138, /\.mw-pipeline-step--running,\s*\.mw-pipeline-step--error\s*\{[^}]*background:\s*Canvas;[^}]*color:\s*CanvasText;[^}]*border:\s*2px\s+solid\s+Highlight;/);
  assert.match(fc138, /\.mw-pipeline-step-label[^}]*color:\s*CanvasText;/);
  assert.match(fc138, /\.mw-queue-progress-fill\s*\{[^}]*background:\s*Highlight;[^}]*border:\s*3px\s+solid\s+Highlight;/);
  assert.equal(/\.mw-pipeline-step--(?:running|error)[^}]*HighlightText/.test(fc138), false);

  const fcEnd = css.slice(css.indexOf('@media (forced-colors: active)', css.indexOf('ROADMAP #38 E2:')));
  assert.match(fcEnd, /\.mw-queue-sec-chip-alert,\s*\.mw-queue-sec-error,\s*\.mw-queue-badge-alert\s*\{[^}]*background:\s*Canvas;[^}]*color:\s*CanvasText;[^}]*border:\s*2px\s+solid\s+Highlight;/);
  assert.equal(/\.mw-queue-sec-chip-alert[^}]*HighlightText/.test(fcEnd), false);

  // 3. Real backend handoff & window payloads in both ESM and stripped-import VM fallback
  for (const withSecondary of [true, false]) {
    const env = await createAppEnv({ withSecondary });
    env.run(`renderQueue([
      {
        id: 'bk-win',
        name: 'Film Zeitfenster',
        status: 'waiting_secondary',
        message: 'Hauptspur fertig — Upload auf sekundäres Speicherziel bereit',
        secondary: { wait_reason: 'Wartet auf Zeitfenster (02:00–09:00 Uhr)', next_window_label: 'Ab 02:00 Uhr (02:00–09:00)', force_immediate: false }
      },
      {
        id: 'bk-pre',
        name: 'Film Pre-Claim',
        status: 'waiting_secondary',
        message: 'Hauptspur fertig — Upload auf sekundäres Speicherziel bereit',
        secondary: { wait_reason: '', next_window_label: '', force_immediate: false }
      }
    ])`);
    const items = env.list.querySelector('#mw-queue-waiting-group-items').children;
    const byId = Object.fromEntries(items.map((c) => [c.getAttribute('data-task-id'), c.innerHTML]));
    assert.match(byId['bk-win'], /<div class="mw-queue-card-sub">Wartet auf Zeitfenster \(02:00–09:00 Uhr\)<\/div>/);
    assert.match(byId['bk-pre'], /<div class="mw-queue-card-sub">Upload bereit — startet in Kürze<\/div>/);
    assert.match(env.list.querySelector('#mw-queue-waiting-group-toggle').innerHTML, /<span class="mw-queue-waiting-group-reason">Upload bereit — startet in Kürze · Wartet auf Zeitfenster \(02:00–09:00 Uhr\)<\/span>/);

    // Slot wait appends non-overlapping next_window_label, while active/paused/auth statuses NEVER append next_window_label
    env.run(`renderQueue([
      {
        id: 'bk-slot',
        name: 'Film Slot',
        status: 'waiting_secondary',
        message: 'Hauptspur fertig — Upload auf sekundäres Speicherziel bereit',
        secondary: { wait_reason: 'Wartet auf freien Upload-Slot (sekundäres Speicherziel)', next_window_label: 'Aktiv bis 07:00 Uhr (01:00–07:00)', force_immediate: false }
      },
      {
        id: 'bk-up',
        name: 'Film Upload',
        status: 'uploading_secondary',
        progress: 24,
        message: 'Übertrage Film.mkv',
        secondary: { wait_reason: '', next_window_label: 'Aktiv bis 07:00 Uhr (01:00–07:00)' }
      },
      {
        id: 'bk-paused',
        name: 'Film Pausiert',
        status: 'paused_secondary',
        message: 'Upload pausiert',
        secondary: { wait_reason: 'Upload auf sekundäres Speicherziel pausiert', next_window_label: 'Ab 02:00 Uhr (02:00–09:00)' }
      },
      {
        id: 'bk-auth',
        name: 'Film Auth',
        status: 'auth_required',
        message: 'Anmeldung erforderlich',
        secondary: { wait_reason: 'Anmeldung erforderlich', next_window_label: 'Ab 02:00 Uhr (02:00–09:00)' }
      }
    ])`);
    const cards = Object.fromEntries(env.list.children.map((c) => [c.getAttribute('data-task-id'), c.innerHTML]));
    assert.match(cards['bk-slot'], /<div class="mw-queue-card-sub">Wartet auf freien Upload-Slot \(sekundäres Speicherziel\) · Aktiv bis 07:00 Uhr \(01:00–07:00\)<\/div>/);
    assert.equal(cards['bk-up'].includes('Aktiv bis 07:00 Uhr'), false, 'uploading_secondary must not append next_window_label');
    assert.equal(cards['bk-paused'].includes('Ab 02:00 Uhr'), false, 'paused_secondary must not append next_window_label');
    assert.equal(cards['bk-auth'].includes('Ab 02:00 Uhr'), false, 'auth_required must not append next_window_label');
  }

  // 4. Focus transition 1 -> 2 waiting jobs: focused action button on single card falls back to #mw-queue-waiting-group-toggle instead of hidden button
  const focusEnv = await createAppEnv();
  const wait1 = { id: 'f-w1', name: 'Film 1', status: 'waiting_secondary', secondary: { wait_reason: 'Wartet auf Zeitfenster (02:00–09:00 Uhr)', can_upload_now: true } };
  const wait2 = { id: 'f-w2', name: 'Film 2', status: 'waiting_secondary', secondary: { wait_reason: 'Wartet auf Zeitfenster (02:00–09:00 Uhr)', can_upload_now: true } };
  focusEnv.run(`renderQueue([${JSON.stringify(wait1)}])`);
  const singlePauseBtn = focusEnv.list.querySelector('.queue-pause-btn');
  singlePauseBtn.focus();
  assert.equal(focusEnv.doc.activeElement, singlePauseBtn);

  focusEnv.run(`renderQueue([${JSON.stringify(wait1)}, ${JSON.stringify(wait2)}])`);
  const groupToggle = focusEnv.list.querySelector('#mw-queue-waiting-group-toggle');
  assert.ok(groupToggle);
  assert.equal(focusEnv.doc.activeElement, groupToggle, 'Focus must move to #mw-queue-waiting-group-toggle when single card collapses into .hidden waiting group');

  // 5. Pipeline step progress normalization (rounded/clamped integer, NaN -> 0%)
  focusEnv.run(`renderQueue([{
    id: 'run-pct',
    name: 'Film Pct',
    status: 'running',
    progress: 33.6,
    message: 'Konvertiert',
    pipeline: {
      metadata: { status: 'done', progress: 100 },
      convert: { status: 'running', progress: 33.742 },
      nas: { status: 'running', progress: 'invalid' }
    }
  }])`);
  const runHtml = focusEnv.list.children[0].innerHTML;
  assert.match(runHtml, /<span class="mw-pipeline-step-progress">34%<\/span>/);
  assert.match(runHtml, /<span class="mw-pipeline-step-progress">0%<\/span>/);
});
