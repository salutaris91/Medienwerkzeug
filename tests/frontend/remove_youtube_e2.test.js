import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as welcomeMod from '../../gui/static/js/welcome.js';
import { cleanSeriesName } from '../../gui/static/js/utils.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const indexHtml = read('gui/static/index.html'), appJs = read('gui/static/app.js');
const filmWizardJs = read('gui/static/js/film_wizard.js'), styleCss = read('gui/static/style.css');

function createAppSandbox({ onFetch, runtime = 'desktop' } = {}) {
  const elements = new Map(), fetchCalls = [];
  function makeEl(id = '', tag = 'div') {
    const classes = new Set(), listeners = {};
    let val = '', options = [];
    return {
      id, tagName: tag.toUpperCase(), textContent: '', style: {}, dataset: {}, checked: false, disabled: false, children: [], _innerHTML: '',
      get innerHTML() { return this._innerHTML; },
      set innerHTML(html) {
        this._innerHTML = String(html || ''); this.children = [];
        options = [...this._innerHTML.matchAll(/<option\s+value="([^"]*)"/g)].map((m) => ({ value: m[1] }));
        if (options.length > 0 && !options.some((o) => o.value === val)) val = options[0].value;
      },
      get value() { return val; },
      set value(next) {
        const s = String(next ?? '');
        val = options.length > 0 ? (options.some((o) => o.value === s) ? s : '') : s;
      },
      get options() { return options; },
      classList: {
        add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)),
        contains: (c) => classes.has(c), toggle: (c, f) => (f ?? !classes.has(c) ? classes.add(c) : classes.delete(c)),
      },
      appendChild(ch) { this.children.push(ch); return ch; },
      setAttribute(k, v) { this[k] = v; }, getAttribute(k) { return this[k] ?? null; }, removeAttribute(k) { delete this[k]; },
      addEventListener(e, fn) { (listeners[e] ||= []).push(fn); },
      dispatchEvent(e) { (listeners[e.type] || []).forEach((fn) => fn.call(this, e)); },
      querySelector: () => null, querySelectorAll: () => [], closest: () => null,
    };
  }
  const getEl = (id) => (elements.has(id) || elements.set(id, makeEl(id)), elements.get(id));
  const doc = {
    cookie: '', body: makeEl('body', 'body'),
    getElementById: (id) => (/^(yt-|abo-|btn-.*yt|btn-.*abo|hero-yt|view-youtube|nav-youtube|card-hero-abos)/.test(id) ? null : getEl(id)),
    createElement: (tag) => makeEl('', tag), querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {},
  };
  const fetchFn = async (url, options = {}) => {
    fetchCalls.push({ url: String(url), options });
    if (onFetch) { const custom = await onFetch(String(url), options); if (custom) return custom; }
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const windowObj = {
    fetch: fetchFn, location: { reload: () => {} }, addEventListener: () => {},
    AppCapabilities: { runtime, dev_mode: false, capabilities: { open_local_folder: true, mount_nas: true, native_notifications: true, import_sources: true, browser_upload: false, safe_delete: true } },
  };
  const stubs = `
const applyTheme=()=>{},cleanSeriesName=(s)=>String(s||''),formatBytes=(b)=>b+' B',guessSeasonAndEpisode=()=>null,guessEpisodeNumber=()=>1;
const cleanFilenameForManualTitle=(f)=>f,osBasename=(p)=>String(p||''),formatFskLabel=(f)=>f,loadConversionRecommendations=async()=>{};
const fetchStats=()=>window.fetch('/api/stats').then((r)=>(r&&r.ok?r.json():null)),triggerQualityHintUpdates=()=>{},updateMwDataPanel=()=>{};
const fetchSmartInboxSuggestions=()=>window.fetch('/api/inbox/analyze?phase=structure').then((r)=>(r&&r.ok?r.json():null));
const prepareSeriesPayload=(s,p)=>p,setupMaskedInput=()=>{},setMaskedInputValue=()=>{},validateAllMaskedFields=()=>true,initFilmWizard=()=>({}),openFilmWizard=()=>{};
const renderNfoEditor=()=>({setValues:()=>{},getValues:()=>({title:'',year:'',plot:'',fsk:'',genre:[]})}),buildMovieNfoOverrides=()=>({}),buildWizardMovieOverrides=()=>({});
const normalizeFsk=(v)=>v,parseGenres=(v)=>v,renderPreviewData=()=>{},collectPreviewSelection=()=>({});
`;
  const stripped = appJs.replace(/import\s+[\s\S]*?from\s+['"].*?['"];?/g, '');
  const sandbox = {
    window: windowObj, document: doc, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    console, setTimeout: (fn) => { fn(); return 1; }, clearTimeout: () => {}, setInterval: () => 1, clearInterval: () => {},
    Promise, URLSearchParams, AbortController, Event: class { constructor(t) { this.type = t; } }, Headers: class {}, CSS: { escape: (s) => s },
    alert: () => {}, confirm: () => true, fetch: fetchFn,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(stubs + stripped + `\nglobalThis.__setNfoPath = (p, d) => { nfoAgentCurrentPath = p; nfoAgentScanData = d || null; };`, sandbox);
  windowObj.AppCapabilities.runtime = runtime;
  return { sandbox, elements, getEl, makeEl, fetchCalls };
}

test('E2-AK1: index.html, welcome.js, app.js, and style.css remove Downloader, sibling modals, Abos, and homepage-hero cleanly', async () => {
  for (const id of ['nav-youtube-downloader', 'view-youtube', 'yt-losslesscut-modal', 'yt-mapping-modal', 'yt-merge-modal', 'view-youtube-abos', 'card-hero-abos', 'hero-yt-url', 'btn-hero-yt-go', 'btn-hero-yt-abos']) {
    assert.equal(indexHtml.includes(`id="${id}"`), false, `index.html must not contain #${id}`);
  }
  assert.equal(indexHtml.includes('homepage-hero'), false);
  assert.equal('fetchYoutubeSubscriptions' in welcomeMod, false);
  assert.equal(typeof welcomeMod.fetchStats, 'function');
  assert.equal(typeof welcomeMod.fetchSmartInboxSuggestions, 'function');

  for (const sym of ['fetchYoutubeSubscriptions', 'openYoutubeAbosPage', 'handleHeroYtDownload', 'handleHeroYtGo', 'analyseYtLink', 'openYtMergeModal', 'btn-analyse-yt-link', 'btn-yt-cut-done', 'btn-yt-finalize-mapping']) {
    assert.equal(appJs.includes(sym), false, `app.js must not reference ${sym}`);
  }
  for (const sel of ['.subs-checkboxes-list', '.yt-preview-box', '.yt-preview-thumbnail', '.yt-preview-title', '.yt-preview-meta', '.homepage-hero', '.hero-badge', '.hero-title', '.hero-desc', '.hero-action-box']) {
    assert.equal(styleCss.includes(sel), false, `style.css must remove ${sel}`);
  }
  const normCss = styleCss.replace(/\s+/g, ' ');
  for (const rule of [
    '.modal-overlay { position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(11, 15, 25, 0.85); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); z-index: 1000; display: flex; justify-content: center; align-items: center; transition: opacity 0.3s ease; }',
    '.modal-card { background: var(--bg-surface); border: 1px solid var(--border-glass); box-shadow: var(--shadow-lg), 0 0 40px rgba(6, 182, 212, 0.1); border-radius: var(--radius-lg); padding: 40px; width: 90%; max-width: 500px; text-align: center; animation: modal-enter 0.3s ease; max-height: calc(100vh - 80px); overflow-y: auto; box-sizing: border-box; }',
    '.label-sm { font-size: 12px; color: var(--text-muted); display: block; margin-bottom: 4px; }',
    '.mapping-row { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; align-items: center; padding: 10px; border-bottom: 1px solid var(--border-glass); }',
    '.mapping-row:last-child { border-bottom: none; }',
    '.mapping-row .filename { font-family: var(--font-mono); font-size: 12px; color: var(--text-main); word-break: break-all; overflow-wrap: break-word; white-space: normal; line-height: 1.45; }',
    '.provider-badge.ytdlp { background: rgba(239, 68, 68, 0.12); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.35); }',
    '.interactive-card { transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s ease, border-color 0.3s ease; }',
    '.interactive-card:hover { transform: translateY(-4px) scale(1.01) !important; border-color: rgba(var(--accent-rgb), 0.3) !important; }',
    '.card-hero-header { display: flex; align-items: center; gap: 12px; margin-bottom: 15px; }',
    '.card-hero-header .card-icon { font-size: 28px; display: inline-flex; align-items: center; justify-content: center; line-height: 1; }',
    '.card-hero-header h3 { margin: 0 !important; font-size: 18px !important; font-weight: 600 !important; color: var(--text-main) !important; }',
    '.card-hero-text { color: var(--text-muted); font-size: 13px; line-height: 1.4; margin-bottom: 20px; }',
    '.card-hero-footer { margin-top: auto; font-size: 11px; color: var(--accent); font-weight: 600; letter-spacing: 0.5px; text-transform: uppercase; display: flex; align-items: center; gap: 6px; }',
  ]) {
    assert.equal(normCss.includes(rule), true, `style.css must preserve full shared rule: ${rule}`);
  }

  const env = createAppSandbox({
    onFetch: async (url) => url.startsWith('/api/inbox/analyze')
      ? { ok: true, status: 200, json: async () => ({ suggestions: [], updated_at: 1700000000, codecs_complete: true }) }
      : { ok: true, status: 200, json: async () => ({}) },
  });
  await env.sandbox.updateHomepageData({ metrics_loading: false });
  assert.equal(env.fetchCalls.some((c) => c.url.includes('/api/youtube')), false);
  assert.doesNotThrow(() => env.sandbox.initEventListeners());

  const queueList = env.getEl('queue-list');
  env.sandbox.renderQueue([
    { id: '1', name: 'Norm', type: 'normalize', status: 'error', progress: 0, message: 'err' },
    { id: '2', name: 'YT', type: 'youtube', status: 'error', progress: 0, message: 'err' },
    { id: '3', name: 'Merge', type: 'youtube_merge', status: 'cancelled', progress: 0, message: 'err' },
    { id: '4', name: 'Abo', type: 'youtube_subscription_check', status: 'error', progress: 0, message: 'err' },
    { id: '5', name: 'Movie', type: 'movie', status: 'error', progress: 0, message: 'err' },
  ]);
  assert.equal(queueList.children.length, 5);
  assert.equal(queueList.children[0].innerHTML.includes('Task wiederholen'), true);
  for (let i = 1; i < 5; i++) assert.equal(queueList.children[i].innerHTML.includes('Task wiederholen'), false);
});

test('E2-AK2: Onboarding renders only ffmpeg & rclone, FAQ & placeholder drop YouTube/yt-dlp/deno, and local_download_folders stays functional for Roadmap #97', async () => {
  const env = createAppSandbox({ runtime: 'docker' });
  const depList = env.getEl('onboarding-dep-list');
  await env.sandbox.checkOnboardingDependencies();
  const renderedDeps = depList.children.map((c) => c.innerHTML);
  assert.equal(renderedDeps.length, 2);
  assert.equal(renderedDeps.some((h) => h.includes('ffmpeg')), true);
  assert.equal(renderedDeps.some((h) => h.includes('rclone')), true);
  assert.equal(renderedDeps.some((h) => h.includes('yt-dlp') || h.includes('deno')), false);

  assert.equal(indexHtml.includes('brew install ffmpeg rclone'), true);
  assert.equal(indexHtml.includes('yt-dlp'), false);
  assert.equal(indexHtml.includes('deno'), false);
  assert.equal(appJs.includes('placeholder="z.B. ARD oder ZDF Mediathek URL"'), true);
  assert.equal(appJs.includes('YouTube Video URL'), false);

  assert.equal(indexHtml.includes('id="settings-local-folders-container"'), true);
  assert.equal(indexHtml.includes('Zusätzliche lokale Ordner (Ordner-Browser):'), true);
  assert.equal(indexHtml.includes('Video-Downloader'), false);
  for (const id of ['yt-local-destination', 'abo-local-destination', 'yt-merge-local-destination']) assert.equal(appJs.includes(id), false);

  vm.runInContext(`currentSettings = { inbox_dir: '/media/inbox', outbox_dir: '/media/outbox', nas_root: '/media/nas', local_download_folders: [{ name: 'Archiv', path: '/media/archiv' }] };`, env.sandbox);
  assert.equal(env.sandbox.getConfiguredPickerRoots().some((r) => r.path === '/media/archiv'), true);
});

test('E2-AK3: Mediathek metadata UI, passive .provider-badge.ytdlp, and NFO-Agent manual fallback for legacy providers work cleanly', async () => {
  assert.equal(cleanSeriesName('Terra X (Mediathek Serie aus URL)'), 'Terra X');
  assert.equal(appJs.includes('Metadatendienst: Mediathek'), true);
  assert.equal(appJs.includes('applyNfoAgentMediathekSelection'), true);

  const env = createAppSandbox({
    onFetch: async (url) => url.startsWith('/api/scan-project')
      ? { ok: true, status: 200, json: async () => ({ type: 'tvshow', metadata_provider: 'ytdlp', metadata_id: 'https://www.youtube.com/watch?v=legacy123', metadata_name: 'Legacy Doku', metadata_source: 'nfo', files: ['Legacy.S01E01.mkv'], file_nfo_statuses: {} }) }
      : { ok: true, status: 200, json: async () => ({ task_id: 't-1' }) },
  });

  const badgeHostYtdlp = env.makeEl('badge-ytdlp');
  env.sandbox.renderProviderInfo(badgeHostYtdlp, 'ytdlp', 'https://youtu.be/1', 'nfo');
  assert.equal(badgeHostYtdlp.children.some((c) => c.className === 'provider-badge ytdlp'), true);

  const badgeHostMediathek = env.makeEl('badge-mt');
  env.sandbox.renderProviderInfo(badgeHostMediathek, 'mediathek', 'url_mediathek:Terra X', 'api');
  assert.equal(badgeHostMediathek.children.some((c) => c.className === 'provider-badge mediathek'), true);

  env.sandbox.openNfoAgentModal('/media/nas/Dokus/Legacy Doku');
  await new Promise((r) => setImmediate(r));
  const provSelect = env.getEl('nfo-agent-provider');
  assert.equal(provSelect.value, 'manual');
  assert.equal(env.fetchCalls.some((c) => c.url.includes('/api/metadata/fetch')), false);

  env.getEl('nfo-agent-show-title').value = '';
  env.sandbox.applyNfoAgentMediathekSelection({ id: 'url_mediathek:Terra X', name: 'Terra X' });
  assert.equal(provSelect.value, 'manual');
  assert.equal(env.getEl('nfo-agent-metadata-id').value, '');
  assert.equal(env.getEl('nfo-agent-show-title').value, 'Terra X');

  provSelect.innerHTML = ''; provSelect.value = '';
  env.getEl('nfo-agent-media-type').value = 'tvshow';
  env.getEl('nfo-agent-metadata-id').value = 'https://www.youtube.com/watch?v=legacy123';
  env.getEl('nfo-agent-show-title').value = 'Legacy Doku';
  env.sandbox.__setNfoPath('/media/nas/Dokus/Legacy Doku', { main_nfo_status: { exists: true, fingerprint: 'fp1' } });
  env.sandbox.submitNfoAgentJob();

  const processCall = env.fetchCalls.find((c) => c.url === '/api/process');
  assert.ok(processCall);
  assert.equal(JSON.parse(processCall.options.body).provider, 'manual');
});

test('E2-AK4: Cache-Busting versions are synchronously >= 131 (utilities.css stays v=1) and docs/wiki have no active YouTube/yt-dlp/deno promises', () => {
  const styleVer = indexHtml.match(/href="style\.css\?v=(\d+)"/)?.[1];
  const utilVer = indexHtml.match(/href="utilities\.css\?v=(\d+)"/)?.[1];
  const appVer = indexHtml.match(/src="app\.js\?v=(\d+)"/)?.[1];
  assert.ok(styleVer && Number(styleVer) >= 131);
  assert.equal(styleVer, appVer);
  assert.equal(utilVer, '1');

  const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)];
  const wizImports = [...filmWizardJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)];
  assert.equal(appImports.length, 12);
  assert.equal(wizImports.length, 3);
  for (const m of [...appImports, ...wizImports]) assert.equal(m[1], appVer);

  for (const rel of ['API.md', 'README.md', 'docs/wiki/index.md', 'docs/wiki/architecture.md', 'docs/wiki/api-and-frontend.md', 'docs/wiki/processing-flow.md', 'docs/wiki/settings-and-storage.md']) {
    assert.doesNotMatch(read(rel), /youtube|yt-dlp|ytdlp|\bdeno\b|\/api\/yt/i, `${rel} must not contain active YouTube/yt-dlp/deno claims`);
  }
});
