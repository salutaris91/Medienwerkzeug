import { normalizeTagsList, fetchEmbyTagsCached, invalidateEmbyTagsCache, attachTagAutocomplete, createQuickTagsSaver } from './tags_modal_ui.js?v=177';
import { openTagsManageDialog, isTagsManageModalOpen } from './tags_manage_ui.js?v=177';

const MAX = 60, cln = (v) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim();
const foc = (e) => { try { e?.focus?.({ preventScroll: true }); } catch (_) { try { e?.focus?.(); } catch (__) {} } };
const VALID_PRESENCE = new Set(['present', 'missing', 'all']);
const VALID_PAGE_SIZES = new Set([50, 100, 200]);
const ST = {
  will_add: ['Wird ergänzt', 'is-will-add'],
  already_present: ['Bereits vorhanden', 'is-already'],
  not_in_emby: ['Nicht in Emby', 'is-missing'],
  not_present: ['Nicht vorhanden', 'is-already'],
  error: ['Fehler', 'is-error'],
  applied: ['Ergänzt', 'is-applied'],
  applied_nfo_warning: ['In Emby gespeichert · NFO-Hinweis', 'is-warning'],
  removed: ['Entfernt', 'is-removed'],
  removed_nfo_warning: ['In Emby entfernt · NFO-Hinweis', 'is-warning'],
};
const mk = (d, t, o = {}, ch = []) => {
  const e = d.createElement(t);
  if (o.id) e.id = o.id; if (o.cls) e.className = o.cls; if (o.type) e.type = o.type;
  if (o.value !== undefined) e.value = String(o.value); if (o.text !== undefined) e.textContent = String(o.text);
  for (const [k, v] of Object.entries(o.attrs || {})) if (v != null) e.setAttribute(k, String(v));
  ch.forEach((c) => c && e.appendChild(c)); return e;
};
const D = () => (typeof document !== 'undefined' ? document : null);
const elOpen = (d) => { const m = d?.getElementById?.('modal-tags-batch-preview'); return Boolean(m && !m.classList?.contains?.('hidden')); };
export const isTagsBatchModalOpen = (d = D()) => elOpen(d);

/** Zweisprachige (DE/EN) Standard-Ausschlussliste typischer Nicht-Kinder-Genres fuer den Familien-Check. */
export const KIDS_DEFAULT_EXCLUDED_GENRES = Object.freeze([
  'horror', 'thriller', 'krimi', 'crime', 'krieg', 'kriegsfilm',
  'war', 'war & politics', 'mystery', 'drama', 'action', 'western',
]);
const KIDS_EXCLUDED_SET = new Set(KIDS_DEFAULT_EXCLUDED_GENRES);

/** Ermittelt case-insensitiv alle Nicht-Kinder-Genres aus den verfuegbaren Genres. */
export function computeKidsExcludedGenres(availableGenres) {
  if (!availableGenres || typeof availableGenres === 'string' || typeof availableGenres[Symbol.iterator] !== 'function') return [];
  const seen = new Set(), out = [];
  for (const g of availableGenres) {
    const c = cln(g), k = c.toLowerCase();
    if (c && KIDS_EXCLUDED_SET.has(k) && !seen.has(k)) { seen.add(k); out.push(c); }
  }
  return out;
}

const toGSet = (v) => { const s = new Set(); if (v && typeof v !== 'string' && typeof v[Symbol.iterator] === 'function') for (const x of v) { const c = cln(x).toLowerCase(); if (c) s.add(c); } return s; };
const normList = (v) => { const seen = new Set(), out = []; if (v && typeof v !== 'string' && typeof v[Symbol.iterator] === 'function') for (const x of v) { const c = cln(x), k = c.toLowerCase(); if (c && !seen.has(k)) { seen.add(k); out.push(c); } } return out; };
const sameSet = (a, b) => a.size === b.size && [...a].every((v) => b.has(v));
const isOtherRating = (it) => it?.fsk == null && Boolean(it?.other_rating || cln(it?.raw_rating));
const formatFskPill = (it) => {
  if (it?.fsk != null) return { text: `FSK ${it.fsk}`, isOther: false };
  const raw = cln(it?.raw_rating);
  if (it?.other_rating || raw) {
    const clipped = raw.length > 24 ? `${raw.slice(0, 24)}…` : (raw || '?');
    return { text: `Andere: ${clipped}`, isOther: true };
  }
  return { text: 'Ohne FSK', isOther: false };
};

/** Gemeinsamer Issue-Check fuer Apply-Ergebnisbanner und Auto-Weiterladen (Option A). */
export function hasApplyIssues(data, httpOk = true) {
  if (!httpOk || !data || !data.ok) return true;
  const s = data.summary || {};
  const fl = Array.isArray(data.failed_items) ? data.failed_items : [];
  return Boolean(
    data.partial
    || data.emby_available === false
    || fl.length > 0
    || Number(s.error || 0) > 0
    || Number(s.applied_nfo_warning || 0) + Number(s.removed_nfo_warning || 0) > 0
    || data.emby_error
    || data.skipped_error
  );
}

export function filterBatchPreviewItems(items, filters = {}) {
  if (!Array.isArray(items)) return [];
  const f = filters && typeof filters === 'object' ? filters : {}, st = String(f.status || 'all').trim().toLowerCase(), mt = String(f.mediaType ?? f.media_type ?? 'all').trim().toLowerCase();
  const rf = f.fsk == null || f.fsk === '' ? 'all' : String(f.fsk).trim().toLowerCase(), q = cln(f.query ?? f.search ?? '').toLowerCase(), inc = toGSet(f.includeGenres), exc = toGSet(f.excludeGenres), excTags = toGSet(f.excludeTags ?? f.exclude_tags);
  const onlyPb = Boolean(f.onlyPrebooked ?? f.only_prebooked);
  const eqMatch = /^eq:(\d+)$/.exec(rf), eqF = eqMatch ? Number(eqMatch[1]) : null;
  const maxF = rf !== 'all' && rf !== 'missing' && rf !== 'unrated' && rf !== 'other' && eqF === null && /^\d+$/.test(rf) ? Number(rf) : null;
  return items.filter((it) => {
    if (!it || typeof it !== 'object') return false;
    if (onlyPb && !it.prebooked) return false;
    if ((st !== 'all' && String(it.status || '').toLowerCase() !== st) || (mt !== 'all' && String(it.media_type || 'movie').toLowerCase() !== mt)) return false;
    if (rf === 'missing') { if (it.fsk != null) return false; }
    else if (rf === 'unrated') { if (it.fsk != null || isOtherRating(it)) return false; }
    else if (rf === 'other') { if (!isOtherRating(it)) return false; }
    else if (eqF !== null) { if (typeof it.fsk !== 'number' || Number.isNaN(it.fsk) || it.fsk !== eqF) return false; }
    else if (maxF !== null) { if (typeof it.fsk !== 'number' || Number.isNaN(it.fsk) || it.fsk > maxF) return false; }
    if (q && !String(it.title || '').toLowerCase().includes(q)) return false;
    if (inc.size || exc.size) { const gl = Array.isArray(it.genres) ? it.genres.map((g) => cln(g).toLowerCase()).filter(Boolean) : []; if ((inc.size && !gl.some((g) => inc.has(g))) || (exc.size && gl.some((g) => exc.has(g)))) return false; }
    if (excTags.size) { const tl = Array.isArray(it.current_tags) ? it.current_tags.map((t) => cln(t).toLowerCase()).filter(Boolean) : []; if (tl.some((t) => excTags.has(t))) return false; }
    return true;
  });
}

export function renderTagsBatchPreview(box, data, d = D(), opts = {}) {
  if (!box || !d) return;
  box.innerHTML = '';
  const items = Array.isArray(data?.items) ? data.items : [];
  const selectable = Boolean(opts?.selectable), selIds = opts?.selectedIds || null, remIds = opts?.removeIds || null;
  const allowRemove = Boolean(opts?.allowRemove);
  const onToggle = typeof opts?.onToggle === 'function' ? opts.onToggle : null;
  const onToggleRemove = typeof opts?.onToggleRemove === 'function' ? opts.onToggleRemove : null;
  if (!items.length) return void box.appendChild(mk(d, 'div', { cls: 'mw-tb-empty', text: opts?.emptyText || 'Keine Filme oder Serien gefunden.' }));
  box.appendChild(mk(d, 'ul', { cls: 'mw-tb-ul', attrs: { role: 'list' } }, items.map((it) => {
    let [lbl, cls] = ST[it.status] || [String(it.status || '?'), 'is-info'];
    const eid = it.emby_id ? String(it.emby_id) : '';
    const cbEl = selectable && it.status === 'will_add' && eid
      ? mk(d, 'input', { type: 'checkbox', cls: 'mw-tb-item-cb', attrs: { 'data-batch-item-id': eid, 'aria-label': `Titel ${it.title || 'Unbenannt'} auswählen` } })
      : null;
    if (cbEl) {
      cbEl.checked = Boolean(selIds?.has?.(eid));
      cbEl.addEventListener('change', () => onToggle?.(eid, cbEl.checked));
      if (!cbEl.checked) { lbl = 'Ohne Tag'; cls = 'is-already'; }
    }
    const canRem = Boolean(selectable && allowRemove && eid && Array.isArray(it.tags_to_remove) && it.tags_to_remove.length > 0);
    const isMarkedRem = canRem && Boolean(remIds?.has?.(eid));
    const remBtn = canRem ? mk(d, 'button', {
      type: 'button',
      cls: `mw-tb-rem-btn${isMarkedRem ? ' is-marked' : ''}`,
      text: isMarkedRem ? '✓ Zum Entfernen markiert' : 'Entfernen',
      attrs: {
        'data-batch-remove-id': eid,
        'aria-pressed': String(isMarkedRem),
        'aria-label': isMarkedRem ? `Entfernen-Markierung für ${it.title || 'Unbenannt'} aufheben` : `Tag bei ${it.title || 'Unbenannt'} entfernen`,
      },
    }) : null;
    if (remBtn) {
      remBtn.addEventListener('click', () => onToggleRemove?.(eid, !isMarkedRem));
      if (isMarkedRem) { lbl = '− Wird entfernt'; cls = 'is-will-remove'; }
    }
    const stStr = String(it.status || '');
    const tTxt = /applied/.test(stStr)
      ? (it.added_tags?.length ? `Ergänzt: ${it.added_tags.join(', ')}` : '')
      : (/removed/.test(stStr)
        ? (it.removed_tags?.length ? `Entfernt: ${it.removed_tags.join(', ')}` : '')
        : (isMarkedRem && it.tags_to_remove?.length
          ? `Entfernen: −${it.tags_to_remove.join(', ')}`
          : (it.tags_to_add?.length && (!cbEl || cbEl.checked) ? `Neu: +${it.tags_to_add.join(', ')}` : '')));
    const nfo = it.nfo_status === 'synced' ? 'tvshow.nfo gespiegelt.' : (it.nfo_status === 'emby_managed' ? 'movie.nfo speichert Emby.' : '');
    const fskPill = formatFskPill(it);
    return mk(d, 'li', { cls: `mw-tb-li ${cls}`, attrs: { 'data-item-status': it.status || '', 'data-media-type': it.media_type || 'movie' } }, [
      mk(d, 'div', { cls: 'mw-tb-ih' }, [
        mk(d, 'div', { cls: 'mw-tb-wrap' }, [cbEl, mk(d, 'span', { cls: 'mw-tb-pill', text: it.media_type === 'tvshow' ? 'Serie' : 'Film' }), mk(d, 'strong', { cls: 'mw-tb-it', text: it.title || 'Unbenannt' }), mk(d, 'span', { cls: fskPill.isOther ? 'mw-tb-pill mw-tb-pill-other' : 'mw-tb-pill', text: fskPill.text }), ...(Array.isArray(it.genres) ? it.genres : []).filter((g) => cln(g)).map((g) => mk(d, 'span', { cls: 'mw-tb-genre-pill', text: g }))]),
        mk(d, 'div', { cls: 'mw-tb-wrap mw-tb-ih-right' }, [
          remBtn,
          mk(d, 'span', { cls: `mw-tb-badge ${cls}` }, [mk(d, 'span', { cls: 'sr-only', text: 'Status: ' }), mk(d, 'span', { text: lbl })]),
        ]),
      ]),
      tTxt && mk(d, 'div', { cls: 'mw-tb-tags', text: tTxt }), nfo && mk(d, 'div', { cls: 'mw-tb-mut', text: nfo }),
      (it.error && it.error !== data?.emby_error) && mk(d, 'div', { cls: 'mw-tb-note mw-tb-err', attrs: { role: 'alert' }, text: it.error }),
      ...(it.hints || []).map((h) => mk(d, 'div', { cls: 'mw-tb-mut', text: h })),
    ]);
  })));
}

export function renderTagsBatchApplyReport(box, data, d = D()) {
  if (!box || !d) return;
  box.innerHTML = '';
  if (!data) return void box.classList?.add?.('hidden');
  const s = data.summary || {}, fl = Array.isArray(data.failed_items) ? data.failed_items : [];
  const addWarn = s.applied_nfo_warning || 0, remWarn = s.removed_nfo_warning || 0;
  const addedTotal = (s.applied || 0) + addWarn, removedTotal = (s.removed || 0) + remWarn;
  const skippedRec = s.skipped_recorded || 0;
  const already = s.already_present || 0, notPres = s.not_present || 0, notEmby = s.not_in_emby || 0, errs = s.error || 0;
  const isSkipOnly = skippedRec > 0 && addedTotal === 0 && removedTotal === 0 && already === 0 && notPres === 0 && notEmby === 0;
  const w = hasApplyIssues(data, true);
  box.className = `mw-tb-note mw-tb-rep ${w ? 'is-warning' : ''}`;
  box.setAttribute('role', w ? 'alert' : 'status'); box.classList?.remove?.('hidden');
  const parts = [];
  if (addedTotal > 0 || (removedTotal === 0 && notPres === 0 && skippedRec === 0)) {
    parts.push(addWarn > 0 ? `${addedTotal} in Emby ergänzt (${addWarn} mit NFO-Hinweis)` : `${addedTotal} ergänzt`);
  }
  if (removedTotal > 0 || (addedTotal === 0 && notPres > 0)) {
    parts.push(remWarn > 0 ? `${removedTotal} in Emby entfernt (${remWarn} mit NFO-Hinweis)` : `${removedTotal} entfernt`);
  }
  if (skippedRec > 0) {
    parts.push(isSkipOnly ? `${skippedRec} als übersprungen gemerkt (Emby & NFOs unverändert)` : `${skippedRec} als übersprungen gemerkt`);
  }
  if (already > 0) parts.push(`${already} bereits vorhanden`);
  if (notPres > 0) parts.push(`${notPres} nicht vorhanden`);
  if (notEmby > 0) parts.push(`${notEmby} nicht in Emby`);
  parts.push(`${errs} Fehler`);
  box.appendChild(mk(d, 'div', { text: `Ergebnis: ${parts.join(', ')}.` }));
  if (data.skipped_error) {
    box.appendChild(mk(d, 'div', { cls: 'mw-tb-b', text: data.skipped_error }));
  }
  if (fl.length) {
    box.appendChild(mk(d, 'div', { cls: 'mw-tb-b', text: `Teilfehler / Hinweise (${fl.length}):` }));
    box.appendChild(mk(d, 'ul', {}, fl.map((f) => mk(d, 'li', { text: `${f.title || '?'} (${f.media_type === 'tvshow' ? 'Serie' : 'Film'}): ${f.error || f.nfo_error || 'Fehler'}` }))));
  }
}

let activeCtrl = null;
export const closeTagsBatchModal = (o = {}) => activeCtrl?.close?.(o);
export const openTagsBatchModal = (o = {}) => activeCtrl?.open?.(o) || null;

export function initTagsBatchUI({ doc: d = D(), fetch: fetchFn = typeof window !== 'undefined' && typeof fetch === 'function' ? (...a) => fetch(...a) : null, getSettings = null, openFolderPicker = null, onTagSettingsUpdated = null } = {}) {
  const modal = d?.getElementById?.('modal-tags-batch-preview');
  if (!modal) return null;
  if (modal._tagsBatchCtrl) return (activeCtrl = modal._tagsBatchCtrl);
  const $ = (id) => d.getElementById(id), tb = (s) => $(`tags-batch-${s}`);
  const [trg, prevBtn, appBtn] = ['btn-open-tags-batch', 'btn-tags-batch-preview', 'btn-tags-batch-apply'].map($);
  const [scSel, srcTagSel, colSel, catSel, fldIn, profList, qWrap, qList, embyDetails, embySummary, embyList, freeIn, freeLb, remCb, cChips, selSum, multiTagHint, errBox, loader, repBox, listBox] = ['scope-select', 'source-tag-select', 'collection-select', 'category-select', 'folder-input', 'profiles-list', 'quick-wrap', 'quick-list', 'emby-tags-details', 'emby-tags-summary', 'emby-tags-list', 'free-input', 'free-listbox', 'remember-quick', 'custom-chips', 'selected-summary', 'multi-tag-hint', 'error-inline', 'loader', 'report', 'list'].map(tb);
  const [setupBar, setupSummary, setupBody, presenceWrap, presenceFilterBox, pageSizeSel, step1Title, step2Title, countersBox, gapProfSel, gapCatSel, gapHint, tagsSec, gapExcl, fltBox, fltSt, fltMt, fltFsk, fltQ, fltGenWrap, fltGenBox, fltExTagsWrap, fltExTagSel, fltExTagsBox, selBar, selCnt, addActBox, remActBox, remSkipWrap, remSkipCb, remSkipLbl, hidWarn, hidWarnText, limitInfoBox, pagerBox, pagerInfo, pagerConfirmBox, pagerConfirmText, skippedDetails, skippedSummary, skippedHint, skippedList, skippedStatusBox, continueWrap, autoNextHint, remConfirmBox, remConfirmText, countPrebookedBtn] = ['setup-bar', 'setup-summary', 'setup-body', 'presence-wrap', 'presence-filter', 'page-size', 'step1-title', 'step2-title', 'counters', 'gap-profile-select', 'gap-category-select', 'gap-hint', 'tags-section', 'gap-exclusions', 'filters', 'filter-status', 'filter-media', 'filter-fsk', 'filter-query', 'filter-genres-wrap', 'filter-genres', 'filter-exclude-tags-wrap', 'filter-exclude-tag-select', 'filter-exclude-tags', 'selection-bar', 'selection-count', 'add-actions', 'remove-actions', 'remember-skipped-wrap', 'remember-skipped', 'remember-skipped-label', 'hidden-selected-warn', 'hidden-selected-text', 'limit-info', 'pager', 'pager-info', 'pager-confirm', 'pager-confirm-text', 'skipped-details', 'skipped-summary', 'skipped-hint', 'skipped-list', 'skipped-status', 'continue-wrap', 'auto-next-hint', 'remove-confirm', 'remove-confirm-text', 'count-prebooked'].map(tb);
  const [btnSetupToggle, btnPrevPg, btnNextPg, btnPagerConfirmYes, btnPagerConfirmNo, btnRemConfirmYes, btnRemConfirmNo, btnMarkRemVis, btnClearRem, btnKidsPreset, btnKeepVis, btnPrebookedFlt, btnFskServerSearch, btnFilterReset, btnRestoreAllSkipped, btnContinueNext] = ['btn-tags-batch-setup-toggle', 'btn-tags-batch-prev-page', 'btn-tags-batch-next-page', 'btn-tags-batch-pager-confirm-yes', 'btn-tags-batch-pager-confirm-no', 'btn-tags-batch-remove-confirm-yes', 'btn-tags-batch-remove-confirm-no', 'btn-tags-batch-mark-remove-visible', 'btn-tags-batch-clear-remove', 'btn-tags-batch-kids-preset', 'btn-tags-batch-keep-visible', 'btn-tags-batch-prebooked-filter', 'btn-tags-batch-fsk-server-search', 'btn-tags-batch-filter-reset', 'btn-tags-batch-restore-all-skipped', 'btn-tags-batch-continue-next'].map($);
  const colLeft = modal.querySelector?.('.mw-tb-col-left') || setupBar?.parentNode || null;
  let sel = [], profs = [], quick = [], embyTags = [], embyLoaded = false, embyActive = false;
  let lastPl = null, lastRes = null, mode = 'idle', curPresence = 'present', previewAutoSelect = false;
  let selectionManual = false, pendingPreviewAction = null, lastPagerBtn = null, pendingRemoveConfirm = false;
  let setupCollapsed = false, keepCollapsedWhileBusy = false;
  let curPageSize = 200;
  let curServerOnlyPrebooked = false, curServerFskFilter = 'all', curServerMediaType = 'all';
  let curServerIncludeGenres = new Set(), curServerExcludeGenres = new Set(), curServerExcludeTags = new Set();
  let lastContinueCtx = null;
  let rememberSkippedManual = false, bulkDeselectUsed = false, hadManualDeselect = false, rememberSkipped = false;
  let selIds = new Set(), removeIds = new Set(), curOff = 0, retFocus = null, busy = false;
  let flt = { status: 'all', mediaType: 'all', fsk: 'all', query: '', onlyPrebooked: false, includeGenres: new Set(), excludeGenres: new Set(), excludeTags: new Set() };
  if (pageSizeSel) pageSizeSel.value = String(curPageSize);

  const has = (t) => sel.some((x) => x.toLowerCase() === t.toLowerCase());
  const setTag = (t, on) => { const c = cln(t); if (!c || c.length > MAX) return; const ex = has(c), add = on === undefined ? !ex : Boolean(on); if (add && !ex) sel.push(c); else if (!add && ex) sel = sel.filter((x) => x.toLowerCase() !== c.toLowerCase()); };
  const setErr = (m) => { if (errBox) { const t = String(m || '').trim(); errBox.textContent = t; errBox.classList?.toggle?.('hidden', !t); } };
  const setLimitInfo = (m) => { if (limitInfoBox) { const t = String(m || '').trim(); limitInfoBox.textContent = t; limitInfoBox.classList?.toggle?.('hidden', !t); } };
  const setSkippedStatus = (m) => { if (skippedStatusBox) { const t = String(m || '').trim(); skippedStatusBox.textContent = t; skippedStatusBox.classList?.toggle?.('hidden', !t); } };
  const setAutoNextHint = (m = '') => { if (autoNextHint) { const t = String(m || '').trim(); autoNextHint.textContent = t; autoNextHint.classList?.toggle?.('hidden', !t); } };
  const clearPagerConfirm = ({ cancelled = true } = {}) => {
    const act = pendingPreviewAction;
    pendingPreviewAction = null; lastPagerBtn = null;
    if (pagerConfirmText) pagerConfirmText.textContent = '';
    pagerConfirmBox?.classList?.add?.('hidden');
    if (btnPagerConfirmNo) btnPagerConfirmNo.textContent = 'Bleiben';
    if (cancelled && typeof act?.onCancel === 'function') act.onCancel();
  };
  const dismissPagerConfirm = ({ restoreFocus = false } = {}) => {
    const b = lastPagerBtn;
    clearPagerConfirm();
    if (restoreFocus) foc((setupCollapsed && isInsideSetup(b)) ? (btnSetupToggle || btnNextPg || btnPrevPg) : (b || btnNextPg || btnPrevPg));
  };
  const clearRemoveConfirm = () => { pendingRemoveConfirm = false; if (remConfirmText) remConfirmText.textContent = ''; remConfirmBox?.classList?.add?.('hidden'); };
  const clearConfirms = () => { clearPagerConfirm(); clearRemoveConfirm(); };
  const dismissRemoveConfirm = ({ restoreFocus = false } = {}) => { clearRemoveConfirm(); if (restoreFocus) foc(appBtn); };
  const clearContinueAction = () => {
    lastContinueCtx = null;
    continueWrap?.classList?.add?.('hidden');
    if (btnContinueNext) btnContinueNext.disabled = busy;
  };
  const showContinueAction = (ctx) => {
    lastContinueCtx = ctx;
    if (btnContinueNext) {
      btnContinueNext.textContent = (ctx?.wasPaged || ctx?.hadMore)
        ? 'Mit dem nächsten Block fortfahren'
        : 'Mit offenen Titeln fortfahren';
      btnContinueNext.disabled = busy;
    }
    continueWrap?.classList?.remove?.('hidden');
  };
  const computeContinueOffset = (ctx, applyData) => {
    if (!ctx) return 0;
    const s = applyData?.summary || {};
    const removedTotal = Number(s.removed || 0) + Number(s.removed_nfo_warning || 0);
    const notPresent = Number(s.not_present || 0);
    const shrinking = ctx.scope === 'profile_gap'
      || ctx.presence === 'missing'
      || (ctx.presence === 'present' && (removedTotal > 0 || notPresent > 0));
    if (shrinking) return ctx.offset;
    return ctx.hadMore ? ctx.offset + ctx.pageSize : ctx.offset;
  };
  const selIdsOf = (a) => (Array.isArray(a) ? a : []).filter((i) => i?.status === 'will_add' && i?.emby_id).map((i) => String(i.emby_id));
  const autoSelIdsOf = (a) => (Array.isArray(a) ? a : []).filter((i) => i?.status === 'will_add' && i?.emby_id && !i?.above_profile_fsk).map((i) => String(i.emby_id));
  const remIdsOf = (a) => (Array.isArray(a) ? a : []).filter((i) => Array.isArray(i?.tags_to_remove) && i.tags_to_remove.length > 0 && i?.emby_id).map((i) => String(i.emby_id));
  const getPagerMeta = () => {
    const s = lastRes?.summary || {}, tot = Number(s.total_found ?? (lastRes?.items?.length || 0));
    const rawPs = Number(s.page_size ?? s.max_batch_items ?? curPageSize ?? 200);
    const ps = Number.isFinite(rawPs) && rawPs > 0 ? rawPs : 200;
    const hm = Boolean(s.has_more);
    const isPaged = mode === 'preview' && Boolean(lastRes) && (tot > ps || curOff > 0 || hm);
    return { tot, ps, hm, isPaged, blockNum: Math.floor(curOff / ps) + 1, n: lastRes?.items?.length || 0 };
  };
  const getSingleTargetTag = (res = lastRes) => {
    const sc = res?.scope || lastPl?.scope || scSel?.value || 'all_categories';
    if (sc === 'profile_gap') {
      if (Array.isArray(res?.target_tags) && res.target_tags.length === 1) return cln(res.target_tags[0]);
      const pid = cln(lastPl?.profile_id || gapProfSel?.value);
      const gp = profs.find((p) => p && String(p.id) === pid && cln(p.tag));
      return gp ? cln(gp.tag) : '';
    }
    const tags = Array.isArray(res?.target_tags) ? res.target_tags : (Array.isArray(lastPl?.tags) ? lastPl.tags : sel);
    return tags.length === 1 ? cln(tags[0]) : '';
  };
  const isRemoveAllowed = (res = lastRes) => {
    if (!res?.emby_available) return false;
    const sc = res.scope || lastPl?.scope || scSel?.value || 'all_categories';
    if (sc === 'profile_gap') return false;
    const tags = Array.isArray(res.target_tags) ? res.target_tags : (Array.isArray(lastPl?.tags) ? lastPl.tags : sel);
    return tags.length === 1;
  };
  const getPrebookedTotal = (s = lastRes?.summary) => Number(s?.prebooked_total ?? s?.prebooked ?? 0);
  const getPagePrebooked = (s = lastRes?.summary) => Number(s?.prebooked ?? 0);
  const isOnlyPrebookedActive = () => Boolean(curServerOnlyPrebooked || flt.onlyPrebooked);
  const syncRememberSkippedAuto = () => { if (!rememberSkippedManual) rememberSkipped = Boolean(hadManualDeselect && selIds.size > 0); };
  const getVisibleDeselectedIds = (vis = null) => {
    if (mode !== 'preview' || !lastRes?.emby_available || !previewAutoSelect || !getSingleTargetTag(lastRes)) return [];
    const v = vis || filterBatchPreviewItems(Array.isArray(lastRes.items) ? lastRes.items : [], flt);
    return autoSelIdsOf(v).filter((id) => !selIds.has(id));
  };
  const getActiveSkippedIds = (vis = null) => (rememberSkipped ? getVisibleDeselectedIds(vis) : []);
  const canApply = (vis = null) => Boolean(!busy && mode === 'preview' && lastPl && lastRes?.emby_available && (selIds.size > 0 || removeIds.size > 0 || getActiveSkippedIds(vis).length > 0));
  const syncPrebookedControls = (s = lastRes?.summary) => {
    const prebookedCount = getPrebookedTotal(s);
    const active = mode === 'preview' && isOnlyPrebookedActive();
    if (countPrebookedBtn) {
      countPrebookedBtn.disabled = mode !== 'preview' || busy;
      countPrebookedBtn.setAttribute('aria-pressed', String(active));
      countPrebookedBtn.classList?.toggle?.('is-active', active);
      const pbTxt = countPrebookedBtn.textContent || `Vorgemerkt: ${prebookedCount}`;
      countPrebookedBtn.setAttribute('title', active
        ? 'Filter „Nur Vorgemerkte“ aufheben und wieder alle Titel zeigen'
        : 'Klicken, um nur vorgemerkte Titel (über FSK-Grenze) anzuzeigen');
      countPrebookedBtn.setAttribute('aria-label', active
        ? `${pbTxt} — Filter „Nur Vorgemerkte“ aufheben`
        : `${pbTxt} — nur vorgemerkte Titel filtern`);
    }
    if (btnPrebookedFlt) {
      const show = mode === 'preview' && (prebookedCount > 0 || curServerOnlyPrebooked);
      btnPrebookedFlt.classList?.toggle?.('hidden', !show);
      btnPrebookedFlt.textContent = `Nur Vorgemerkte (${prebookedCount})`;
      btnPrebookedFlt.setAttribute('aria-pressed', String(active));
      btnPrebookedFlt.classList?.toggle?.('is-active', active);
      btnPrebookedFlt.setAttribute('title', active
        ? 'Filter „Nur Vorgemerkte“ aufheben'
        : 'Nur Titel anzeigen, die trotz höherer FSK dieses Tag bereits vorgemerkt haben');
      btnPrebookedFlt.disabled = busy;
    }
  };
  const hasAnyServerViewFilter = () => (
    curServerFskFilter !== 'all'
    || curServerMediaType !== 'all'
    || curServerIncludeGenres.size > 0
    || curServerExcludeGenres.size > 0
    || curServerExcludeTags.size > 0
  );
  const getSelectedOptionText = (selEl, fallback = '') => {
    if (!selEl) return fallback;
    const val = String(selEl.value ?? '');
    const opts = Array.from(selEl.options || selEl.children || []);
    const hit = opts.find((o) => String(o?.value ?? '') === val);
    return cln(hit?.textContent) || fallback;
  };
  const isInsideSetup = (node) => {
    if (!setupBody || !node) return false;
    if (setupBody === node) return true;
    if (typeof setupBody.contains === 'function') return Boolean(setupBody.contains(node));
    let cur = node.parentNode;
    while (cur) {
      if (cur === setupBody) return true;
      cur = cur.parentNode;
    }
    return node === prevBtn || node === pageSizeSel || node === freeIn || node === scSel || node === srcTagSel || node === gapProfSel;
  };
  const canCollapseSetup = () => {
    if (mode !== 'preview' || !lastRes) return false;
    const itemsLen = Array.isArray(lastRes.items) ? lastRes.items.length : 0;
    return itemsLen > 0 || curServerOnlyPrebooked || hasAnyServerViewFilter();
  };
  const formatSetupSummary = () => {
    const scope = lastRes?.scope || lastPl?.scope || scSel?.value || 'all_categories';
    if (scope === 'profile_gap') {
      const pid = cln(lastPl?.profile_id || gapProfSel?.value);
      const gp = profs.find((p) => p && String(p.id) === pid);
      const profName = cln(gp?.name || gp?.tag || gp?.id);
      const fskPart = gp?.max_fsk != null ? ` (FSK ≤ ${gp.max_fsk})` : '';
      const catId = cln(lastPl?.category_id || gapCatSel?.value);
      const catLbl = catId ? (cln(getSelectedOptionText(gapCatSel, 'Kategorie')) || 'Kategorie') : 'Alle Kategorien';
      return `${profName ? `Familien-Check: ${profName}${fskPart}` : 'Familien-Check'} · ${catLbl} · ${curPageSize}er-Block`;
    }
    const rawTags = (Array.isArray(lastRes?.target_tags) && lastRes.target_tags.length > 0)
      ? lastRes.target_tags
      : (Array.isArray(lastPl?.tags) && lastPl.tags.length > 0 ? lastPl.tags : sel);
    const cleanTags = rawTags.map(cln).filter(Boolean);
    let tagPart = 'Tag';
    if (cleanTags.length === 1) tagPart = cleanTags[0];
    else if (cleanTags.length === 2) tagPart = `${cleanTags[0]}, ${cleanTags[1]}`;
    else if (cleanTags.length > 2) tagPart = `${cleanTags[0]}, ${cleanTags[1]} (+${cleanTags.length - 2})`;
    let scopePart = 'Alle Kategorien';
    if (scope === 'source_tag') scopePart = `Quell-Tag: ${cln(lastRes?.summary?.source_tag || lastPl?.source_tag || srcTagSel?.value) || 'Tag'}`;
    else if (scope === 'collection') scopePart = cln(getSelectedOptionText(colSel, 'Sammlung')) || 'Sammlung';
    else if (scope === 'category') scopePart = cln(getSelectedOptionText(catSel, 'Kategorie')) || 'Kategorie';
    else if (scope === 'folder') {
      const rawPath = cln(lastPl?.path || fldIn?.value);
      scopePart = rawPath.split(/[\\/]+/).filter(Boolean).at(-1) || rawPath || 'Ordner';
    }
    const pLbl = getPresenceLabels(scope, cleanTags);
    let presPart = 'Alle Titel';
    if (curPresence === 'present') presPart = pLbl.present;
    else if (curPresence === 'missing') presPart = pLbl.missing;
    return `${tagPart} · ${scopePart} · ${presPart} · ${curPageSize}er-Block`;
  };
  const syncSetupPanel = () => {
    if (keepCollapsedWhileBusy) {
      setupBar?.classList?.remove?.('hidden');
      setupBody?.classList?.add?.('hidden');
      if (btnSetupToggle) {
        btnSetupToggle.textContent = 'Ändern';
        btnSetupToggle.setAttribute('aria-expanded', 'false');
        btnSetupToggle.disabled = true;
      }
      return;
    }
    if (!canCollapseSetup()) {
      setupCollapsed = false;
      setupBar?.classList?.add?.('hidden');
      setupBody?.classList?.remove?.('hidden');
      if (btnSetupToggle) {
        btnSetupToggle.textContent = 'Ändern';
        btnSetupToggle.setAttribute('aria-expanded', 'false');
        btnSetupToggle.disabled = busy;
      }
      return;
    }
    setupBar?.classList?.remove?.('hidden');
    if (setupSummary) setupSummary.textContent = formatSetupSummary();
    setupBody?.classList?.toggle?.('hidden', setupCollapsed);
    if (btnSetupToggle) {
      btnSetupToggle.textContent = setupCollapsed ? 'Ändern' : 'Einklappen';
      btnSetupToggle.setAttribute('aria-expanded', String(!setupCollapsed));
      btnSetupToggle.disabled = busy;
    }
  };
  const hasAnyLocalStructuralFilter = () => (
    flt.fsk !== 'all'
    || flt.mediaType !== 'all'
    || flt.includeGenres.size > 0
    || flt.excludeGenres.size > 0
    || flt.excludeTags.size > 0
  );
  const hasLocalServerFilterDiff = () => (
    flt.fsk !== curServerFskFilter
    || flt.mediaType !== curServerMediaType
    || !sameSet(flt.includeGenres, curServerIncludeGenres)
    || !sameSet(flt.excludeGenres, curServerExcludeGenres)
    || !sameSet(flt.excludeTags, curServerExcludeTags)
  );
  const syncFskServerSearchBtn = () => {
    if (!btnFskServerSearch) return;
    if (mode !== 'preview' || !lastRes) { btnFskServerSearch.classList?.add?.('hidden'); return; }
    const { isPaged } = getPagerMeta();
    const hasLocal = hasAnyLocalStructuralFilter();
    const hasServer = hasAnyServerViewFilter();
    const show = (isPaged && hasLocal) || hasServer;
    btnFskServerSearch.classList?.toggle?.('hidden', !show);
    if (!show) return;
    const isApply = hasLocalServerFilterDiff() && hasLocal;
    btnFskServerSearch.textContent = isApply ? 'Filter auf alle Blöcke anwenden' : 'Gesamtfilter aufheben';
    btnFskServerSearch.removeAttribute?.('aria-pressed');
    btnFskServerSearch.classList?.toggle?.('is-active', !isApply);
    btnFskServerSearch.disabled = busy;
  };
  const syncActionButtons = (vis = null) => {
    if (prevBtn) {
      const isPrev = mode === 'preview';
      prevBtn.classList?.toggle?.('btn-primary', !isPrev);
      prevBtn.classList?.toggle?.('btn-secondary', isPrev);
      prevBtn.disabled = busy;
    }
    if (appBtn) {
      const skipIds = getActiveSkippedIds(vis);
      const nAdd = selIds.size, nRem = removeIds.size, nSkip = skipIds.length;
      appBtn.disabled = !canApply(vis);
      const isRemoveOnly = mode === 'preview' && Boolean(lastRes?.emby_available) && nAdd === 0 && nRem > 0;
      appBtn.classList?.toggle?.('is-remove-only', isRemoveOnly);
      if (mode === 'preview' && lastRes?.emby_available && (nAdd > 0 || nRem > 0 || nSkip > 0)) {
        const { isPaged, blockNum } = getPagerMeta(), blk = isPaged ? ` aus Block ${blockNum}` : '';
        if (nAdd > 0 && nRem === 0) {
          const cnt = nAdd === 1 ? '1 Titel' : `${nAdd} Titel`;
          appBtn.textContent = nSkip > 0 ? `${cnt}${blk} jetzt taggen (+${nSkip} übersprungen merken)` : `${cnt}${blk} jetzt taggen`;
        } else if (nAdd === 0 && nRem === 0 && nSkip > 0) {
          const cnt = nSkip === 1 ? '1 Titel' : `${nSkip} Titel`;
          appBtn.textContent = `${cnt} als übersprungen merken`;
        } else if (nAdd === 0 && nRem > 0) {
          const cnt = nRem === 1 ? '1 Titel' : `${nRem} Titeln`;
          appBtn.textContent = `Tag bei ${cnt}${blk} entfernen`;
        } else {
          appBtn.textContent = `Änderungen anwenden (+${nAdd} / −${nRem})${blk}`;
        }
      } else {
        appBtn.textContent = 'Änderungen anwenden';
      }
    }
  };
  const renderIdleGuide = () => {
    if (!listBox) return;
    listBox.innerHTML = '';
    const steps = [
      ['Tag oder Profil wählen:', ' Profil, Favoriten-Tag, vorhandenes Emby-Tag oder eigenes Tag festlegen.'],
      ['Bereich wählen & „Vorschau berechnen“:', ' Prüft nur lesend in Emby — es wird noch nichts geändert.'],
      ['Gezielt ergänzen oder entfernen:', ' Fehlende Titel anhaken (+) oder vorhandene einzeln zum Entfernen (−) markieren und anwenden.'],
    ];
    listBox.appendChild(mk(d, 'div', { cls: 'mw-tb-idle-guide' }, [
      mk(d, 'div', { cls: 'mw-tb-guide-title', text: 'So funktioniert das Stapel-Tagging' }),
      mk(d, 'ol', { cls: 'mw-tb-guide' }, steps.map(([b, t]) => mk(d, 'li', {}, [mk(d, 'strong', { text: b }), mk(d, 'span', { text: t })]))),
    ]));
  };
  const resetFlt = () => {
    flt = { status: 'all', mediaType: 'all', fsk: 'all', query: '', onlyPrebooked: false, includeGenres: new Set(), excludeGenres: new Set(), excludeTags: new Set() };
    if (fltSt) fltSt.value = 'all';
    if (fltMt) fltMt.value = 'all';
    if (fltFsk) fltFsk.value = 'all';
    if (fltQ) fltQ.value = '';
    if (fltExTagSel) fltExTagSel.value = '';
  };
  const restoreFiltersFromSnapshot = (snap) => {
    if (!snap || typeof snap !== 'object') return;
    flt = {
      status: String(snap.status || 'all'),
      mediaType: String(snap.mediaType || 'all'),
      fsk: String(snap.fsk || 'all'),
      query: String(snap.query || ''),
      onlyPrebooked: Boolean(snap.onlyPrebooked),
      includeGenres: new Set(snap.includeGenres || []),
      excludeGenres: new Set(snap.excludeGenres || []),
      excludeTags: new Set(snap.excludeTags || []),
    };
    if (fltSt) fltSt.value = flt.status;
    if (fltMt) fltMt.value = flt.mediaType;
    if (fltFsk) fltFsk.value = flt.fsk;
    if (fltQ) fltQ.value = flt.query;
    if (fltExTagSel) fltExTagSel.value = '';
  };
  const hideChrome = () => {
    clearPagerConfirm(); clearRemoveConfirm();
    [fltBox, selBar, remSkipWrap, hidWarn, limitInfoBox, pagerBox, gapExcl, skippedDetails, btnPrebookedFlt, btnFskServerSearch].forEach((e) => e?.classList?.add?.('hidden'));
    if (skippedDetails) skippedDetails.open = false;
  };
  const setBusy = (on) => {
    busy = Boolean(on);
    loader?.classList?.toggle?.('hidden', !busy);
    syncActionButtons(); syncPager(); syncPrebookedControls(); syncFskServerSearchBtn();
    if (btnSetupToggle) btnSetupToggle.disabled = busy;
    if (srcTagSel) srcTagSel.disabled = busy;
    if (pageSizeSel) pageSizeSel.disabled = busy;
    if (btnContinueNext) btnContinueNext.disabled = busy;
    if (fltExTagSel) fltExTagSel.disabled = busy || (fltExTagSel.children?.length || 0) <= 1;
    if (fltExTagsBox) Array.from(fltExTagsBox.querySelectorAll?.('button') || []).forEach((b) => { b.disabled = busy; });
    if (btnRestoreAllSkipped) btnRestoreAllSkipped.disabled = busy;
    if (skippedList) Array.from(skippedList.querySelectorAll?.('button') || []).forEach((b) => { b.disabled = busy; });
  };
  const setCounts = (s = null) => {
    const nfoWarn = (s?.applied_nfo_warning ?? 0) + (s?.removed_nfo_warning ?? 0);
    const prebookedCnt = Number(s?.prebooked_total ?? s?.prebooked ?? 0);
    const pagePrebookedCnt = Number(s?.prebooked ?? 0);
    const missingFskRaw = Number(s?.missing_fsk_total ?? s?.missing_fsk ?? 0);
    const otherRatingCnt = Number(s?.other_rating_total ?? s?.other_rating ?? 0);
    const unratedFskCnt = Math.max(0, missingFskRaw - otherRatingCnt);
    const rows = [
      ['will-add', mode === 'apply' ? 'Ergänzt' : 'Ohne Tag', Number(mode === 'apply' ? ((s?.applied ?? 0) + (s?.applied_nfo_warning ?? 0)) : (s?.will_add ?? 0))],
      ['removed', 'Entfernt', Number((s?.removed ?? 0) + (s?.removed_nfo_warning ?? 0))],
      ['already', 'Bereits vorhanden', Number(s?.already_present ?? 0)],
      ['hidden-already', 'Bereits getaggt ausgeblendet', Number(s?.hidden_already_present ?? 0)],
      ['hidden-missing', 'Ohne Tag ausgeblendet', Number(s?.hidden_missing ?? 0)],
      ['hidden-skipped', 'Übersprungen ausgeblendet', Number(s?.hidden_skipped ?? 0)],
      ['not-in-emby', 'Nicht in Emby', Number(s?.not_in_emby ?? 0)],
      ['nfo-warning', 'NFO-Hinweise', Number(nfoWarn)],
      ['error', 'Fehler', Number(s?.error ?? 0)],
      ['prebooked', 'Vorgemerkt', prebookedCnt],
      ['missing-fsk', 'Ohne FSK', unratedFskCnt],
      ['other-rating', 'Andere Einstufung', otherRatingCnt],
    ];
    let anyVisible = false;
    rows.forEach(([k, l, n]) => {
      const e = tb(`count-${k}`);
      if (!e) return;
      const show = Boolean(s) && n > 0;
      e.textContent = k === 'prebooked' && s && prebookedCnt > pagePrebookedCnt
        ? `${l}: ${n} gesamt`
        : `${l}: ${s ? n : 0}`;
      e.classList?.toggle?.('hidden', !show);
      if (show) anyVisible = true;
    });
    countersBox?.classList?.toggle?.('hidden', !anyVisible);
    syncPrebookedControls(s);
    if (gapExcl) { const g = s && (s.gap_excluded_missing_fsk != null || s.gap_excluded_above_fsk != null || s.gap_already_tagged != null); gapExcl.textContent = g ? `Familien-Check Ausschlüsse: ${s.gap_excluded_missing_fsk ?? 0} ohne FSK · ${s.gap_excluded_above_fsk ?? 0} über FSK-Grenze · ${s.gap_already_tagged ?? 0} bereits getaggt.` : ''; gapExcl.classList?.toggle?.('hidden', !g); }
  };
  const inv = (keepF = false, { keepReport = false } = {}) => {
    const keep = keepF === true;
    lastPl = null; lastRes = null; mode = 'idle'; previewAutoSelect = false; selectionManual = false;
    rememberSkippedManual = false; bulkDeselectUsed = false; hadManualDeselect = false; rememberSkipped = false;
    selIds = new Set(); removeIds = new Set(); curOff = 0;
    clearPagerConfirm(); clearRemoveConfirm(); clearContinueAction(); setLimitInfo(''); setSkippedStatus('');
    if (!keep) {
      resetFlt();
      curServerOnlyPrebooked = false;
      curServerFskFilter = 'all';
      curServerMediaType = 'all';
      curServerIncludeGenres = new Set();
      curServerExcludeGenres = new Set();
      curServerExcludeTags = new Set();
    }
    setCounts(null);
    if (!keepReport) {
      repBox?.classList?.add?.('hidden');
      if (repBox) repBox.innerHTML = '';
      setAutoNextHint('');
    }
    hideChrome(); syncActionButtons();
    if (!keepCollapsedWhileBusy) setupCollapsed = false;
    syncSetupPanel();
    if (!keep) renderIdleGuide();
  };
  const updateGapHint = () => {
    if (!gapHint) return;
    const gp = profs.filter((p) => p && cln(p.id) && cln(p.tag) && p.max_fsk != null);
    if (!gp.length) { gapHint.textContent = 'Kein Profil mit FSK-Grenze.'; return; }
    const curId = cln(gapProfSel?.value), active = gp.find((x) => String(x.id) === curId) || gp[0];
    gapHint.textContent = `Prüft Titel mit FSK ≤ ${active.max_fsk} ohne Tag ‚${active.tag}‘.`;
  };
  const clipTagBtn = (t) => { const s = cln(t); return s.length > 20 ? `${s.slice(0, 19)}…` : s; };
  const getPresenceLabels = (scope, tags) => {
    const clean = (Array.isArray(tags) ? tags : []).map(cln).filter(Boolean);
    const multi = clean.length >= 2;
    if (scope === 'source_tag') {
      if (multi) return { present: 'Hat alle Ziel-Tags schon', missing: 'Fehlen Ziel-Tags noch' };
      if (clean.length === 1) {
        const short = clipTagBtn(clean[0]);
        return { present: `Hat ‚${short}‘ schon`, missing: `Fehlt ‚${short}‘ noch` };
      }
      return { present: 'Hat Ziel-Tag schon', missing: 'Fehlt Ziel-Tag noch' };
    }
    return multi
      ? { present: 'Mit gewählten Tags', missing: 'Noch nicht alle gewählten Tags' }
      : { present: 'Nur mit diesem Tag', missing: 'Nur ohne dieses Tag' };
  };
  const getPresenceButtons = () => Array.from(presenceFilterBox?.children || []).filter((el) => el?.getAttribute?.('data-presence'));
  const syncPresenceButtons = () => {
    const labels = getPresenceLabels(scSel?.value || 'all_categories', sel);
    getPresenceButtons().forEach((b) => {
      const p = b.getAttribute('data-presence'), on = p === curPresence;
      b.setAttribute('aria-pressed', String(on));
      b.classList?.toggle?.('is-active', on);
      if (p === 'present') b.textContent = labels.present;
      else if (p === 'missing') b.textContent = labels.missing;
    });
  };
  const setPresenceFilter = (val, { invalidate = true } = {}) => {
    const v = String(val || '').trim().toLowerCase();
    if (!VALID_PRESENCE.has(v)) return curPresence;
    curPresence = v;
    syncPresenceButtons();
    if (invalidate) inv();
    return curPresence;
  };
  const syncScope = () => {
    const s = scSel?.value || 'all_categories', isGap = s === 'profile_gap';
    [['source_tag', 'source-tag'], ['collection', 'collection'], ['category', 'category'], ['folder', 'folder'], ['profile_gap', 'profile-gap']].forEach(([v, k]) => tb(`target-${k}-wrap`)?.classList?.toggle?.('hidden', s !== v));
    tagsSec?.classList?.toggle?.('hidden', isGap);
    presenceWrap?.classList?.toggle?.('hidden', isGap);
    if (step1Title) step1Title.textContent = isGap ? '1. Welches Kinder-Profil prüfen?' : '1. Welches Tag (oder Profil) bearbeiten?';
    if (step2Title) step2Title.textContent = '2. Wo schauen?';
    if (isGap) updateGapHint();
    syncPresenceButtons();
  };
  const syncAutoSelection = () => {
    if (mode !== 'preview' || !lastRes || selectionManual || !previewAutoSelect) return;
    selIds = new Set(lastRes.emby_available ? autoSelIdsOf(filterBatchPreviewItems(lastRes.items || [], { ...flt, query: '' })) : []);
  };
  const syncPager = () => {
    if (!pagerBox) return;
    const { tot, ps, hm, isPaged, blockNum, n } = getPagerMeta();
    pagerBox.classList?.toggle?.('hidden', !isPaged);
    if (!isPaged) {
      if (pendingPreviewAction?.type === 'pager') clearPagerConfirm();
      return;
    }
    if (pagerInfo) pagerInfo.textContent = n ? `Block ${blockNum} (Titel ${curOff + 1}–${curOff + n} von ${tot}) · Auswahl & Anwenden gelten jeweils für den aktuellen ${ps}er-Block.` : `Block ${blockNum} (0 von ${tot}) · Auswahl & Anwenden gelten jeweils für den aktuellen ${ps}er-Block.`;
    if (btnPrevPg) { btnPrevPg.disabled = busy || curOff <= 0; btnPrevPg.textContent = curOff > 0 ? `Vorheriger Block (${Math.max(0, curOff - ps) + 1}–${curOff})` : 'Vorheriger Block'; }
    if (btnNextPg) { btnNextPg.disabled = busy || !hm; btnNextPg.textContent = hm ? `Nächster Block (${curOff + ps + 1}–${Math.min(tot, curOff + ps * 2)})` : 'Nächster Block'; }
  };
  const renderSkippedDisclosure = (items, tag) => {
    if (!skippedDetails) return;
    const list = Array.isArray(items) ? items : [];
    const show = mode === 'preview' && Boolean(tag) && list.length > 0;
    skippedDetails.classList?.toggle?.('hidden', !show);
    if (!show) {
      skippedDetails.open = false;
      if (skippedList) skippedList.innerHTML = '';
      return;
    }
    if (skippedSummary) skippedSummary.textContent = `Beim letzten Mal übersprungen (${list.length})`;
    const activeScope = lastRes?.scope || lastPl?.scope || scSel?.value || 'all_categories';
    const allHint = activeScope !== 'profile_gap' && curPresence === 'all'
      ? ' Automatisches Ausblenden greift in „Nur ohne dieses Tag“ und im Familien-Check.'
      : '';
    if (skippedHint) skippedHint.textContent = `Lokal für ‚${tag}‘ gemerkt — Emby und NFOs bleiben unberührt.${allHint}`;
    if (btnRestoreAllSkipped) btnRestoreAllSkipped.disabled = busy;
    if (skippedList) {
      skippedList.innerHTML = '';
      list.forEach((it) => {
        const eid = it?.emby_id ? String(it.emby_id) : '';
        if (!eid) return;
        const fskPill = formatFskPill(it);
        const btn = mk(d, 'button', {
          type: 'button',
          cls: 'btn btn-secondary btn-xs mw-tb-restore-btn',
          text: 'Zurückholen',
          attrs: { 'data-restore-skipped-id': eid, 'aria-label': `${it.title || 'Unbenannt'} aus den übersprungenen Titeln zurückholen` },
        });
        btn.disabled = busy;
        btn.addEventListener('click', () => restoreSkipped({ embyIds: [eid], title: it.title || '' }));
        skippedList.appendChild(mk(d, 'li', { cls: 'mw-tb-li mw-tb-skipped-li' }, [
          mk(d, 'div', { cls: 'mw-tb-wrap' }, [
            mk(d, 'span', { cls: 'mw-tb-pill', text: it.media_type === 'tvshow' ? 'Serie' : 'Film' }),
            mk(d, 'strong', { cls: 'mw-tb-it', text: it.title || 'Unbenannt' }),
            mk(d, 'span', { cls: fskPill.isOther ? 'mw-tb-pill mw-tb-pill-other' : 'mw-tb-pill', text: fskPill.text }),
          ]),
          btn,
        ]));
      });
    }
  };
  const getResultGenres = (res = lastRes) => {
    const gm = new Map(), items = Array.isArray(res?.items) ? res.items : [];
    const src = Array.isArray(res?.summary?.available_genres_all)
      ? res.summary.available_genres_all
      : (res?.summary?.available_genres || []);
    [...src, ...items.flatMap((i) => i?.genres || [])].forEach((g) => { const c = cln(g); if (c && !gm.has(c.toLowerCase())) gm.set(c.toLowerCase(), c); });
    return [...gm.values()];
  };
  const getGenreDisplayMap = (res = lastRes) => {
    const gm = new Map();
    getResultGenres(res).forEach((g) => { gm.set(g.toLowerCase(), g); });
    return gm;
  };
  const getTagPool = (res = lastRes) => {
    const entries = [], displayByKey = new Map();
    const add = (rawTag, label = null) => {
      const tag = cln(rawTag);
      if (!tag) return;
      const k = tag.toLowerCase();
      if (displayByKey.has(k)) return;
      displayByKey.set(k, tag);
      entries.push({ key: k, tag, label: label || tag });
    };
    profs.forEach((p) => {
      const tag = cln(p?.tag);
      if (!tag) return;
      const name = cln(p?.name);
      add(tag, name ? `${name} (${tag})` : tag);
    });
    const rest = [], seenRest = new Set();
    const pushRest = (rawTag) => {
      const tag = cln(rawTag);
      if (!tag) return;
      const k = tag.toLowerCase();
      if (displayByKey.has(k) || seenRest.has(k)) return;
      seenRest.add(k);
      rest.push(tag);
    };
    quick.forEach(pushRest);
    embyTags.forEach(pushRest);
    (Array.isArray(res?.summary?.available_tags_all) ? res.summary.available_tags_all : []).forEach(pushRest);
    (Array.isArray(res?.items) ? res.items : []).forEach((it) => (Array.isArray(it?.current_tags) ? it.current_tags : []).forEach(pushRest));
    rest.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    rest.forEach((t) => add(t, t));
    return { entries, displayByKey };
  };
  const resolveDisplayList = (keySet, displayMap) => [...keySet].map((k) => displayMap.get(k) || k);
  const focusAfterExcludeTagRemove = (removedIdx) => {
    const nextBtns = Array.from(fltExTagsBox?.querySelectorAll?.('.mw-tb-extag-chip-rm') || []);
    if (nextBtns.length > 0) foc(nextBtns[Math.min(Math.max(0, removedIdx), nextBtns.length - 1)]);
    else if (fltExTagSel && !fltExTagSel.disabled) foc(fltExTagSel);
  };
  const renderExcludeTagsControl = () => {
    if (!fltExTagsWrap || !fltExTagSel || !fltExTagsBox) return;
    const { entries, displayByKey } = getTagPool(lastRes);
    const selectableEntries = entries.filter((e) => !flt.excludeTags.has(e.key));
    const showWrap = entries.length > 0 || flt.excludeTags.size > 0;
    fltExTagsWrap.classList?.toggle?.('hidden', !showWrap);
    fltExTagSel.innerHTML = '';
    fltExTagSel.appendChild(mk(d, 'option', { value: '', text: 'Tag zum Ausblenden wählen…' }));
    selectableEntries.forEach((e) => {
      fltExTagSel.appendChild(mk(d, 'option', { value: e.tag, text: e.label }));
    });
    fltExTagSel.value = '';
    fltExTagSel.disabled = busy || selectableEntries.length === 0;
    fltExTagsBox.innerHTML = '';
    [...flt.excludeTags].forEach((k, idx) => {
      const displayTag = displayByKey.get(k) || k;
      const rm = mk(d, 'button', {
        type: 'button',
        cls: 'mw-tb-extag-chip-rm',
        text: '×',
        attrs: { 'data-remove-exclude-tag': displayTag, 'aria-label': `Tag-Ausschluss ${displayTag} aufheben` },
      });
      rm.disabled = busy;
      rm.addEventListener('click', () => {
        if (mode === 'preview' && curServerExcludeTags.has(k)) {
          const nextServerSet = new Set([...curServerExcludeTags].filter((x) => x !== k));
          requestPreviewReload({
            type: 'server_filter',
            offset: 0,
            pageSize: curPageSize,
            onlyPrebooked: isOnlyPrebookedActive(),
            fskFilter: curServerFskFilter,
            mediaTypeFilter: curServerMediaType,
            includeGenres: resolveDisplayList(curServerIncludeGenres, getGenreDisplayMap()),
            excludeGenres: resolveDisplayList(curServerExcludeGenres, getGenreDisplayMap()),
            excludeTags: resolveDisplayList(nextServerSet, displayByKey),
            keepFilters: true,
            onSuccess: () => focusAfterExcludeTagRemove(idx),
            triggerBtn: rm,
          });
          return;
        }
        clearConfirms();
        flt.excludeTags.delete(k);
        syncAutoSelection();
        renderView();
        focusAfterExcludeTagRemove(idx);
      });
      fltExTagsBox.appendChild(mk(d, 'span', { cls: 'mw-tb-extag-chip' }, [
        mk(d, 'span', { cls: 'mw-tb-extag-chip-label', text: `− ${displayTag}` }),
        rm,
      ]));
    });
  };
  const getEmptyPreviewText = ({ allLen, visLen, isPaged, ps, hasFilterDiff, hasLocalStructural, hiddenFsk, hiddenMediaType, hiddenGenres, hiddenExcludedTags, hiddenNotPrebooked, hiddenSkipped, hiddenMissing, hiddenAlready, multi, embyAvailable, scope, sourceTag, targetTags = [] }) => {
    if (allLen && !visLen) {
      if (isPaged && hasFilterDiff && hasLocalStructural) {
        return `Keine Treffer für die aktiven Filter im aktuellen ${ps}er-Block — unter ‚Filter‘ ‚Filter auf alle Blöcke anwenden‘ nutzen, um alle Blöcke zu durchsuchen.`;
      }
      return 'Keine Treffer für die Filter.';
    }
    if (allLen) return 'Keine Filme oder Serien gefunden.';
    const activeStructuralReasons = [];
    if (hiddenFsk > 0) activeStructuralReasons.push('FSK-Stufe');
    if (hiddenMediaType > 0) activeStructuralReasons.push('Medientyp');
    if (hiddenGenres > 0) activeStructuralReasons.push('Genres');
    if (hiddenExcludedTags > 0) activeStructuralReasons.push('Tag-Ausschluss');
    if (activeStructuralReasons.length > 1) {
      if (hiddenNotPrebooked > 0) {
        activeStructuralReasons.push('Nur Vorgemerkte');
        return `Keine vorgemerkten Titel für die aktiven Gesamtfilter (${activeStructuralReasons.join(', ')}) gefunden. Über „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.`;
      }
      return `Keine Titel für die aktiven Gesamtfilter (${activeStructuralReasons.join(', ')}) gefunden. Über „Gesamtfilter aufheben“ oder „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.`;
    }
    if (hiddenFsk > 0 && hiddenNotPrebooked > 0) {
      return 'Keine vorgemerkten Titel für die gewählte FSK-Stufe gefunden. Über „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.';
    }
    if (hiddenFsk > 0) {
      return 'Keine Titel für die gewählte FSK-Stufe im gesamten Bereich gefunden. Über „Gesamtfilter aufheben“ oder „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.';
    }
    if (hiddenMediaType > 0) {
      return hiddenNotPrebooked > 0
        ? 'Keine vorgemerkten Titel für den gewählten Medientyp im gesamten Bereich gefunden. Über „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.'
        : 'Keine Titel für den gewählten Medientyp im gesamten Bereich gefunden. Über „Gesamtfilter aufheben“ oder „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.';
    }
    if (hiddenGenres > 0) {
      return hiddenNotPrebooked > 0
        ? 'Keine vorgemerkten Titel für die gewählten Genre-Filter im gesamten Bereich gefunden. Über „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.'
        : 'Keine Titel für die gewählten Genre-Filter im gesamten Bereich gefunden. Über „Gesamtfilter aufheben“ oder „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.';
    }
    if (hiddenExcludedTags > 0) {
      return hiddenNotPrebooked > 0
        ? 'Alle passenden vorgemerkten Titel wurden durch den Tag-Ausschluss ausgeblendet. Über „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.'
        : 'Alle passenden Titel wurden durch den Tag-Ausschluss ausgeblendet. Über „Gesamtfilter aufheben“ oder „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.';
    }
    if (hiddenNotPrebooked > 0) {
      return 'Keine vorgemerkten Titel (über FSK-Grenze) im gewählten Bereich gefunden. Über „Nur Vorgemerkte“ oder „Zurücksetzen“ lassen sich alle Titel wieder anzeigen.';
    }
    if (hiddenSkipped > 0) {
      return hiddenSkipped === 1
        ? '1 offener Titel wurde beim letzten Mal übersprungen und ist ausgeblendet. Über „Beim letzten Mal übersprungen“ lässt er sich jederzeit zurückholen.'
        : `Alle ${hiddenSkipped} offenen Titel wurden beim letzten Mal übersprungen und sind ausgeblendet. Über „Beim letzten Mal übersprungen“ lassen sie sich jederzeit zurückholen.`;
    }
    if (hiddenMissing > 0) {
      if (scope === 'source_tag') {
        const pLbl = getPresenceLabels(scope, targetTags);
        return `Kein Titel aus dem Quell-Tag trägt ${multi ? 'alle Ziel-Tags' : 'das Ziel-Tag'} bereits. Zum Übernehmen unter ‚Welche Titel anzeigen?‘ auf „${pLbl.missing}“ oder „Alle“ umschalten und die Vorschau neu berechnen.`;
      }
      return multi
        ? 'Kein Titel in diesem Bereich trägt alle gewählten Tags. Zum Hinzufügen unter ‚Welche Titel anzeigen?‘ auf „Noch nicht alle gewählten Tags“ oder „Alle“ umschalten und die Vorschau neu berechnen.'
        : 'Kein Titel in diesem Bereich trägt dieses Tag. Zum Hinzufügen unter ‚Welche Titel anzeigen?‘ auf „Nur ohne dieses Tag“ oder „Alle“ umschalten und die Vorschau neu berechnen.';
    }
    if (hiddenAlready > 0) {
      if (scope === 'source_tag') {
        const pLbl = getPresenceLabels(scope, targetTags);
        return `${hiddenAlready === 1 ? `1 Titel aus dem Quell-Tag besitzt ${multi ? 'bereits alle Ziel-Tags' : 'das Ziel-Tag bereits'}.` : `Alle ${hiddenAlready} Titel aus dem Quell-Tag besitzen ${multi ? 'bereits alle Ziel-Tags' : 'das Ziel-Tag bereits'}.`} Zum Prüfen oder Entfernen unter ‚Welche Titel anzeigen?‘ auf „${pLbl.present}“ oder „Alle“ umschalten und die Vorschau neu berechnen.`;
      }
      return multi
        ? `${hiddenAlready === 1 ? '1 Titel besitzt bereits alle gewählten Tags.' : `Alle ${hiddenAlready} Titel besitzen bereits alle gewählten Tags.`} Zur Anzeige unter ‚Welche Titel anzeigen?‘ auf „Mit gewählten Tags“ oder „Alle“ umschalten und die Vorschau neu berechnen.`
        : `${hiddenAlready === 1 ? '1 Titel besitzt dieses Tag bereits.' : `Alle ${hiddenAlready} Titel besitzen dieses Tag bereits.`} Zum Entfernen unter ‚Welche Titel anzeigen?‘ auf „Nur mit diesem Tag“ oder „Alle“ umschalten und die Vorschau neu berechnen.`;
    }
    if (embyAvailable !== false && scope === 'source_tag' && sourceTag) {
      return `Keine Filme oder Serien mit dem Quell-Tag ‚${sourceTag}‘ in der Bibliothek gefunden.`;
    }
    return 'Keine Filme oder Serien gefunden.';
  };
  const renderView = () => {
    if (mode !== 'preview' || !lastRes) return;
    const all = Array.isArray(lastRes.items) ? lastRes.items : [], vis = filterBatchPreviewItems(all, flt);
    const allowRem = isRemoveAllowed(lastRes);
    const allS = selIdsOf(all), visSet = new Set(selIdsOf(vis)), hid = [...selIds].filter((id) => !visSet.has(id)).length;
    const allR = allowRem ? remIdsOf(all) : [], visRemSet = new Set(allowRem ? remIdsOf(vis) : []), hidR = [...removeIds].filter((id) => !visRemSet.has(id)).length;
    const isF = vis.length < all.length || (!curServerOnlyPrebooked && flt.onlyPrebooked) || flt.status !== 'all' || flt.mediaType !== 'all' || flt.fsk !== 'all' || Boolean(cln(flt.query)) || flt.includeGenres.size > 0 || flt.excludeGenres.size > 0 || flt.excludeTags.size > 0;
    const hiddenAlready = Number(lastRes.summary?.hidden_already_present || 0);
    const hiddenMissing = Number(lastRes.summary?.hidden_missing || 0);
    const hiddenFsk = Number(lastRes.summary?.hidden_fsk || 0);
    const hiddenMediaType = Number(lastRes.summary?.hidden_media_type || 0);
    const hiddenGenres = Number(lastRes.summary?.hidden_genres || 0);
    const hiddenExcludedTags = Number(lastRes.summary?.hidden_excluded_tags || 0);
    const hiddenNotPrebooked = Number(lastRes.summary?.hidden_not_prebooked || 0);
    const hiddenSkipped = Number(lastRes.summary?.hidden_skipped || 0);
    const { isPaged, ps } = getPagerMeta();
    const showFilters = all.length > 0 || curServerOnlyPrebooked || hasAnyServerViewFilter();
    fltBox?.classList?.toggle?.('hidden', !showFilters);
    syncPrebookedControls(lastRes.summary);
    syncFskServerSearchBtn();
    const resGenres = getResultGenres();
    if (btnKidsPreset) {
      const kidsKeys = computeKidsExcludedGenres(resGenres).map((g) => g.toLowerCase());
      const allKidsExcluded = kidsKeys.length > 0 && kidsKeys.every((k) => flt.excludeGenres.has(k));
      btnKidsPreset.setAttribute('aria-pressed', String(allKidsExcluded));
      btnKidsPreset.classList?.toggle?.('is-active', allKidsExcluded);
      btnKidsPreset.disabled = kidsKeys.length === 0;
    }
    if (fltGenBox && fltGenWrap) {
      const gm = new Map(); [...resGenres, ...flt.includeGenres, ...flt.excludeGenres].forEach((g) => { const c = cln(g); if (c && !gm.has(c.toLowerCase())) gm.set(c.toLowerCase(), c); });
      const gs = [...gm.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      fltGenBox.innerHTML = ''; fltGenWrap.classList?.toggle?.('hidden', !gs.length);
      gs.forEach((g) => {
        const k = g.toLowerCase(), st = flt.includeGenres.has(k) ? 'include' : (flt.excludeGenres.has(k) ? 'exclude' : 'off');
        const b = mk(d, 'button', { type: 'button', cls: `mw-tb-gbtn${st === 'off' ? '' : ` is-${st}`}`, text: `${st === 'include' ? '+ ' : (st === 'exclude' ? '− ' : '')}${g}`, attrs: { 'aria-pressed': String(st !== 'off'), 'data-genre-mode': st } });
        b.addEventListener('click', () => {
          if (mode === 'preview' && st === 'include' && curServerIncludeGenres.has(k)) {
            const gMap = getGenreDisplayMap();
            const nextServerInc = new Set([...curServerIncludeGenres].filter((x) => x !== k));
            requestPreviewReload({
              type: 'server_filter',
              offset: 0,
              pageSize: curPageSize,
              onlyPrebooked: isOnlyPrebookedActive(),
              fskFilter: curServerFskFilter,
              mediaTypeFilter: curServerMediaType,
              includeGenres: resolveDisplayList(nextServerInc, gMap),
              excludeGenres: resolveDisplayList(curServerExcludeGenres, gMap),
              excludeTags: resolveDisplayList(curServerExcludeTags, getTagPool().displayByKey),
              keepFilters: true,
              onApplyLocal: () => { flt.includeGenres.delete(k); flt.excludeGenres.add(k); },
              triggerBtn: b,
            });
            return;
          }
          if (mode === 'preview' && st === 'exclude' && curServerExcludeGenres.has(k)) {
            const gMap = getGenreDisplayMap();
            const nextServerExc = new Set([...curServerExcludeGenres].filter((x) => x !== k));
            requestPreviewReload({
              type: 'server_filter',
              offset: 0,
              pageSize: curPageSize,
              onlyPrebooked: isOnlyPrebookedActive(),
              fskFilter: curServerFskFilter,
              mediaTypeFilter: curServerMediaType,
              includeGenres: resolveDisplayList(curServerIncludeGenres, gMap),
              excludeGenres: resolveDisplayList(nextServerExc, gMap),
              excludeTags: resolveDisplayList(curServerExcludeTags, getTagPool().displayByKey),
              keepFilters: true,
              onApplyLocal: () => { flt.excludeGenres.delete(k); },
              triggerBtn: b,
            });
            return;
          }
          clearConfirms(); st === 'off' ? (flt.excludeGenres.delete(k), flt.includeGenres.add(k)) : st === 'include' ? (flt.includeGenres.delete(k), flt.excludeGenres.add(k)) : flt.excludeGenres.delete(k); syncAutoSelection(); renderView();
        });
        fltGenBox.appendChild(b);
      });
    }
    renderExcludeTagsControl();
    const visDeselected = getVisibleDeselectedIds(vis);
    if (visDeselected.length === 0) {
      if (rememberSkipped) {
        rememberSkipped = false;
        if (rememberSkippedManual) rememberSkippedManual = false;
      }
    } else {
      syncRememberSkippedAuto();
    }
    const singleTag = getSingleTargetTag(lastRes);
    if (selBar) {
      selBar.classList?.toggle?.('hidden', !allS.length && !allR.length);
      addActBox?.classList?.toggle?.('hidden', !allS.length);
      remActBox?.classList?.toggle?.('hidden', !allowRem || !allR.length);
      if (btnMarkRemVis) btnMarkRemVis.disabled = visRemSet.size === 0;
      if (btnClearRem) btnClearRem.disabled = removeIds.size === 0;
      if (remSkipWrap) {
        const showRemSkip = visDeselected.length > 0;
        remSkipWrap.classList?.toggle?.('hidden', !showRemSkip);
        if (remSkipCb) remSkipCb.checked = Boolean(rememberSkipped);
        if (remSkipLbl && showRemSkip) {
          const nSk = visDeselected.length;
          remSkipLbl.textContent = `${nSk === 1 ? '1 abgewählten Titel' : `${nSk} abgewählte Titel`} beim nächsten Mal für ‚${singleTag}‘ ausblenden (nur lokal)`;
        }
      }
      if (selCnt) {
        const scopeBlk = isPaged ? ' im Block' : '';
        const skipPlanN = rememberSkipped ? visDeselected.length : 0;
        if (allS.length > 0 && removeIds.size === 0) {
          const parts = [];
          if (isF) parts.push(`${vis.length} von ${all.length} sichtbar`);
          if (hid > 0) parts.push(`${hid} ausgefiltert`);
          selCnt.textContent = selIds.size > 0
            ? `Geplant: +${selIds.size} von ${allS.length}${scopeBlk} zum Ergänzen gewählt${parts.length ? ` (${parts.join(' · ')})` : ''}`
            : (skipPlanN > 0
              ? `Geplant: ${skipPlanN === 1 ? '1 Titel' : `${skipPlanN} Titel`} lokal als übersprungen merken${parts.length ? ` (${parts.join(' · ')})` : ''}`
              : `0 von ${allS.length}${scopeBlk} zum Ergänzen gewählt${parts.length ? ` (${parts.join(' · ')})` : ''}`);
        } else if (allS.length === 0 && allR.length > 0) {
          const rParts = [];
          if (isF) rParts.push(`${vis.length} von ${all.length} sichtbar`);
          if (hidR > 0) rParts.push(`${hidR} ausgefiltert`);
          selCnt.textContent = removeIds.size > 0
            ? `Geplant: −${removeIds.size} von ${allR.length}${scopeBlk} zum Entfernen markiert${rParts.length ? ` (${rParts.join(' · ')})` : ''}`
            : `0 Änderungen geplant (${allR.length}${scopeBlk} mit Tag${rParts.length ? ` · ${rParts.join(' · ')}` : ''})`;
        } else {
          const plan = [];
          if (selIds.size > 0) plan.push(`+${selIds.size} ergänzen`);
          if (removeIds.size > 0) plan.push(`−${removeIds.size} entfernen`);
          const mParts = [];
          if (isF) mParts.push(`${vis.length} von ${all.length} sichtbar`);
          if (hid + hidR > 0) mParts.push(`${hid + hidR} ausgefiltert`);
          selCnt.textContent = `Geplant${scopeBlk}: ${plan.join(' · ')}${mParts.length ? ` (${mParts.join(' · ')})` : ''}`;
        }
      }
      if (hidWarn) {
        const showAddWarn = selectionManual && hid > 0, showRemWarn = hidR > 0, showWarn = showAddWarn || showRemWarn;
        let msg = '';
        if (showAddWarn && showRemWarn) msg = `Achtung: ${hid} zum Ergänzen und ${hidR} zum Entfernen markierte Titel sind ausgeblendet — werden beim Anwenden aber trotzdem bearbeitet.`;
        else if (showAddWarn) msg = hid === 1 ? 'Achtung: 1 ausgewählter Titel ist durch den Filter ausgeblendet — wird beim Anwenden aber trotzdem getaggt.' : `Achtung: ${hid} ausgewählte Titel sind durch den Filter ausgeblendet — werden beim Anwenden aber trotzdem getaggt.`;
        else if (showRemWarn) msg = hidR === 1 ? 'Achtung: 1 zum Entfernen markierter Titel ist durch den Filter ausgeblendet — das Tag wird bei diesem Titel beim Anwenden trotzdem entfernt.' : `Achtung: ${hidR} zum Entfernen markierte Titel sind durch den Filter ausgeblendet — das Tag wird bei diesen Titeln beim Anwenden trotzdem entfernt.`;
        if (hidWarnText) hidWarnText.textContent = msg; else hidWarn.textContent = msg;
        btnKeepVis?.classList?.toggle?.('hidden', !showWarn);
        hidWarn.classList?.toggle?.('hidden', !showWarn);
      }
    }
    renderSkippedDisclosure(lastRes.skipped_items, singleTag);
    syncPager(); syncActionButtons(vis);
    const emptyText = getEmptyPreviewText({
      allLen: all.length,
      visLen: vis.length,
      isPaged,
      ps,
      hasFilterDiff: hasLocalServerFilterDiff(),
      hasLocalStructural: hasAnyLocalStructuralFilter(),
      hiddenFsk,
      hiddenMediaType,
      hiddenGenres,
      hiddenExcludedTags,
      hiddenNotPrebooked,
      hiddenSkipped,
      hiddenMissing,
      hiddenAlready,
      multi: sel.length >= 2,
      embyAvailable: lastRes.emby_available,
      scope: lastRes.scope || lastPl?.scope || scSel?.value || 'all_categories',
      sourceTag: cln(lastRes.summary?.source_tag || lastPl?.source_tag || srcTagSel?.value),
      targetTags: (Array.isArray(lastRes.target_tags) && lastRes.target_tags.length > 0)
        ? lastRes.target_tags
        : (Array.isArray(lastPl?.tags) && lastPl.tags.length > 0 ? lastPl.tags : sel),
    });
    renderTagsBatchPreview(listBox, { ...lastRes, items: vis }, d, {
      selectable: Boolean(lastRes.emby_available),
      selectedIds: selIds,
      removeIds,
      allowRemove: allowRem,
      emptyText,
      onToggle: (id, on) => {
        clearConfirms();
        selectionManual = true;
        if (on) selIds.add(id);
        else {
          selIds.delete(id);
          if (!bulkDeselectUsed) hadManualDeselect = true;
        }
        syncRememberSkippedAuto();
        renderView();
      },
      onToggleRemove: (id, on) => { clearConfirms(); on ? removeIds.add(id) : removeIds.delete(id); renderView(); },
    });
    syncSetupPanel();
  };
  const renderGapProfs = () => {
    const gp = profs.filter((p) => p && cln(p.id) && cln(p.tag) && p.max_fsk != null);
    if (gapProfSel) { const p = gapProfSel.value; gapProfSel.value = ''; fill(gapProfSel, gp.map((x) => [String(x.id), `${x.name || x.id} (FSK ${x.max_fsk} · ${x.tag})`]), 'Kein Profil mit FSK-Grenze'); if (p && gp.some((x) => String(x.id) === p)) gapProfSel.value = p; }
    updateGapHint();
  };
  const renderEmbyTags = () => {
    if (embySummary) embySummary.textContent = embyTags.length ? `Vorhandene Emby-Tags anzeigen (${embyTags.length})` : 'Vorhandene Emby-Tags anzeigen';
    if (!embyList) return;
    embyList.innerHTML = '';
    if (!embyTags.length) {
      embyList.appendChild(mk(d, 'span', { cls: 'mw-tb-mut', text: embyLoaded ? 'Keine Emby-Tags gefunden (oder Emby nicht erreichbar).' : 'Emby-Tags werden geladen…' }));
      return;
    }
    const sorted = [...embyTags].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    sorted.forEach((et) => {
      const on = has(et);
      const b = mk(d, 'button', { type: 'button', cls: `mw-tags-quick-btn mw-tb-emby-tag-chip${on ? ' is-active' : ''}`, text: `${on ? '✓' : '+'} ${et}`, attrs: { 'data-emby-tag': et, 'aria-pressed': String(on) } });
      b.addEventListener('click', () => { setTag(et); inv(); renderTags(); });
      embyList.appendChild(b);
    });
  };

  const renderSourceTagSelect = () => {
    if (!srcTagSel) return;
    const prevVal = cln(srcTagSel.value), prevKey = prevVal.toLowerCase();
    const { entries } = getTagPool(lastRes);
    srcTagSel.innerHTML = '';
    const ph = (!embyLoaded && !entries.length) ? 'Emby-Tags werden geladen…' : 'Quell-Tag wählen…';
    srcTagSel.appendChild(mk(d, 'option', { value: '', text: ph }));
    entries.forEach((e) => {
      srcTagSel.appendChild(mk(d, 'option', { value: e.tag, text: e.label }));
    });
    const match = prevKey ? entries.find((e) => e.key === prevKey) : null;
    srcTagSel.value = match ? match.tag : '';
  };

  function renderTags() {
    const pK = new Set(), qK = new Set(quick.map((t) => t.toLowerCase()));
    if (profList) {
      profList.innerHTML = '';
      if (!profs.length) profList.appendChild(mk(d, 'span', { cls: 'mw-tb-mut', text: 'Keine Profile.' }));
      profs.forEach((p) => {
        const tag = cln(p.tag); if (!tag) return; pK.add(tag.toLowerCase());
        const cb = mk(d, 'input', { type: 'checkbox', attrs: { 'data-batch-profile-tag': tag, 'aria-label': `${p.name || tag} (${tag})` } });
        cb.checked = has(tag); cb.addEventListener('change', () => { setTag(tag, cb.checked); inv(); renderTags(); });
        profList.appendChild(mk(d, 'label', { cls: 'mw-tb-pchip' }, [cb, mk(d, 'span', { cls: 'mw-tb-b', text: p.name || tag }), mk(d, 'span', { cls: 'mw-tags-profile-tag-code', text: tag }), mk(d, 'span', { cls: 'mw-tb-mut', text: p.max_fsk != null ? `FSK ${p.max_fsk}` : 'ohne Grenze' })]));
      });
    }
    qWrap?.classList?.toggle?.('hidden', !quick.length);
    if (qList) {
      qList.innerHTML = ''; qList.classList?.toggle?.('hidden', !quick.length);
      quick.forEach((qt) => { const on = has(qt), b = mk(d, 'button', { type: 'button', cls: `mw-tags-quick-btn${on ? ' is-active' : ''}`, text: `${on ? '✓' : '+'} ${qt}`, attrs: { 'aria-pressed': String(on) } }); b.addEventListener('click', () => { setTag(qt); inv(); renderTags(); }); qList.appendChild(b); });
    }
    renderEmbyTags();
    if (cChips) {
      cChips.innerHTML = '';
      sel.filter((t) => !pK.has(t.toLowerCase()) && !qK.has(t.toLowerCase())).forEach((tag) => { const rm = mk(d, 'button', { type: 'button', cls: 'mw-quick-tag-chip-remove', text: '×', attrs: { 'aria-label': `Tag ${tag} aus der Auswahl entfernen` } }); rm.addEventListener('click', () => { setTag(tag, false); inv(); renderTags(); }); cChips.appendChild(mk(d, 'span', { cls: 'mw-quick-tag-chip' }, [mk(d, 'span', { cls: 'mw-quick-tag-chip-label', text: tag }), rm])); });
    }
    if (selSum) selSum.textContent = sel.length ? `Gewählte Tags: ${sel.join(', ')}` : 'Noch keine Tags ausgewählt.';
    multiTagHint?.classList?.toggle?.('hidden', sel.length < 2);
    syncPresenceButtons();
    renderGapProfs();
    renderSourceTagSelect();
  }

  const quickSaver = createQuickTagsSaver({ getQuickTags: () => quick, setQuickTags: (n) => { quick = normalizeTagsList(n); }, fetchImpl: fetchFn, onSaved: async ({ quick_tags }) => { onTagSettingsUpdated?.({ quick_tags }); renderTags(); ac.refresh(); } });
  const ensureEmby = (force = false) => {
    if (!fetchFn || (embyLoaded && !force)) return Promise.resolve(false);
    return fetchEmbyTagsCached(fetchFn, { force })
      .then((t) => { embyLoaded = true; embyTags = Array.isArray(t) ? t : []; renderEmbyTags(); renderSourceTagSelect(); if (mode === 'preview' && lastRes) renderExcludeTagsControl(); return true; })
      .catch(() => { embyLoaded = true; embyTags = []; renderEmbyTags(); renderSourceTagSelect(); if (mode === 'preview' && lastRes) renderExcludeTagsControl(); return false; });
  };
  const addFree = () => {
    const pts = String(freeIn?.value || '').split(/[,;]/).map(cln).filter(Boolean);
    if (!pts.length) return true;
    if (pts.some((p) => p.length > MAX)) { setErr(`Ein Tag darf höchstens ${MAX} Zeichen lang sein.`); return false; }
    setErr(''); pts.forEach((p) => setTag(p, true)); if (freeIn) freeIn.value = ''; inv(); renderTags(); ac.close();
    if (remCb?.checked) quickSaver.enqueue(pts).then(() => { if (remCb && !quickSaver.isPending()) remCb.checked = false; }).catch((e) => setErr(e?.message || 'Favoriten-Tag konnte nicht gespeichert werden (Tag bleibt gewählt).'));
    return true;
  };
  const ac = attachTagAutocomplete({ doc: d, inputEl: freeIn, listboxEl: freeLb, listboxId: 'tags-batch-free-listbox', getSources: () => ({ embyTags, quickTags: quick, profileTags: profs, selectedTags: sel }), onPick: () => { addFree(); }, onFocusLoad: () => ensureEmby(false) });
  const fill = (e, rows, emp) => { if (!e) return; const p = e.value; e.innerHTML = ''; (rows.length ? rows : [['', emp]]).forEach(([v, t]) => e.appendChild(mk(d, 'option', { value: v, text: t }))); if (p) e.value = p; };
  const post = async (u, b) => { const r = await fetchFn(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { r, j: await r.json().catch(() => ({})) }; };

  async function resolveCfg() {
    let c = typeof getSettings === 'function' ? getSettings() : null;
    if ((!c || (!Array.isArray(c.sync_categories) && !Array.isArray(c.tag_profiles))) && fetchFn) { try { const r = await fetchFn('/api/settings'); if (r?.ok) c = await r.json(); } catch (_) {} }
    profs = Array.isArray(c?.tag_profiles) ? c.tag_profiles.map((p) => (p && typeof p === 'object' ? { ...p } : p)) : []; quick = normalizeTagsList(c?.quick_tags || []);
    embyActive = c?.media_server === 'emby' && Boolean(c?.emby_enabled); return c;
  }
  async function openManage(triggerEl) {
    ac.close(); await resolveCfg();
    return openTagsManageDialog({ doc: d, triggerEl, tagProfiles: profs, quickTags: quick, embyActive, fetch: fetchFn, onSaved: ({ tag_profiles, quick_tags }) => { profs = Array.isArray(tag_profiles) ? tag_profiles.map((p) => ({ ...p })) : profs; quick = Array.isArray(quick_tags) ? normalizeTagsList(quick_tags) : quick; invalidateEmbyTagsCache(); embyLoaded = false; if (embyDetails?.open || scSel?.value === 'source_tag') ensureEmby(true); onTagSettingsUpdated?.({ tag_profiles: profs, quick_tags: quick }); inv(); renderTags(); ac.refresh(); } });
  }
  async function populate() {
    const c = await resolveCfg();
    const cats = (c?.sync_categories || []).filter((x) => x && (x.nas_sub || x.targets?.nas)).map((x) => [String(x.id ?? ''), `${x.name || x.nas_sub} (${x.targets?.nas || x.nas_sub})`]);
    fill(catSel, cats, 'Keine Kategorien'); fill(gapCatSel, [['', 'Alle Kategorien'], ...cats], 'Alle Kategorien');
    if (colSel && fetchFn) { try { const r = await fetchFn('/api/collections'), j = r?.ok ? await r.json() : {}; fill(colSel, (j?.collections || []).map((x) => [String(x.id || ''), `${x.name || x.id} (${(x.items || []).length})`]), 'Keine Sammlungen'); } catch (_) { fill(colSel, [], 'Ladefehler'); } }
    const mp = cln($('lib-tools-manual-path')?.value); if (fldIn && !cln(fldIn.value) && mp) fldIn.value = mp;
    renderTags();
  }
  async function runPreview({
    offset = 0,
    pageSize,
    onlyPrebooked,
    fskFilter,
    mediaTypeFilter,
    includeGenres,
    excludeGenres,
    excludeTags,
    keepFilters = false,
    keepReport = false,
    autoClamp = false,
  } = {}) {
    if (busy || !fetchFn) return null;
    const scope = scSel?.value || 'all_categories', off = Number.isInteger(offset) && offset >= 0 ? offset : 0;
    const effPageSize = pageSize !== undefined && VALID_PAGE_SIZES.has(Number(pageSize)) ? Number(pageSize) : curPageSize;
    const nextOnlyPb = onlyPrebooked !== undefined ? Boolean(onlyPrebooked) : (off > 0 ? curServerOnlyPrebooked : false);
    const nextFsk = fskFilter !== undefined ? String(fskFilter || 'all').trim().toLowerCase() : (off > 0 ? curServerFskFilter : 'all');
    const nextMt = mediaTypeFilter !== undefined ? String(mediaTypeFilter || 'all').trim().toLowerCase() : (off > 0 ? curServerMediaType : 'all');
    const nextInc = includeGenres !== undefined ? normList(includeGenres) : (off > 0 ? [...curServerIncludeGenres] : []);
    const nextExc = excludeGenres !== undefined ? normList(excludeGenres) : (off > 0 ? [...curServerExcludeGenres] : []);
    const nextExcTags = excludeTags !== undefined ? normList(excludeTags) : (off > 0 ? [...curServerExcludeTags] : []);
    const keepF = off > 0 || Boolean(keepFilters);
    let base;
    if (scope === 'profile_gap') {
      const pid = cln(gapProfSel?.value); if (!pid) { keepCollapsedWhileBusy = false; inv(); setErr('Bitte ein Kinder-Profil mit FSK-Grenze wählen.'); return null; }
      const cid = cln(gapCatSel?.value); base = { scope: 'profile_gap', profile_id: pid, ...(cid ? { category_id: cid } : {}) };
    } else {
      if (cln(freeIn?.value) && !addFree()) { keepCollapsedWhileBusy = false; syncSetupPanel(); return null; }
      const tags = normalizeTagsList(sel); if (!tags.length) { keepCollapsedWhileBusy = false; inv(); setErr('Mindestens ein Profil oder Tag wählen.'); return null; }
      if (scope === 'all_categories') {
        base = { scope: 'all_categories', tags };
      } else {
        const [k, v, lbl] = ({ source_tag: ['source_tag', cln(srcTagSel?.value), 'Quell-Tag'], collection: ['collection_id', cln(colSel?.value), 'Sammlung'], category: ['category_id', cln(catSel?.value), 'Kategorie'], folder: ['path', cln(fldIn?.value), 'Ordnerpfad'] })[scope] || ['path', '', 'Ordnerpfad'];
        if (!v) { keepCollapsedWhileBusy = false; inv(); setErr(`Bitte ${lbl} wählen.`); return null; }
        base = { scope, tags, [k]: v };
      }
    }
    const previewBody = { ...base };
    if (scope !== 'profile_gap') previewBody.presence_filter = curPresence;
    if (nextOnlyPb && scope !== 'profile_gap') previewBody.only_prebooked = true;
    if (nextFsk && nextFsk !== 'all') previewBody.fsk_filter = nextFsk;
    if (nextMt && nextMt !== 'all') previewBody.media_type = nextMt;
    if (nextInc.length > 0) previewBody.include_genres = nextInc;
    if (nextExc.length > 0) previewBody.exclude_genres = nextExc;
    if (nextExcTags.length > 0) previewBody.exclude_tags = nextExcTags;
    if (effPageSize !== 200) previewBody.page_size = effPageSize;
    if (off > 0) previewBody.offset = off;
    const prevServerOnlyPrebooked = curServerOnlyPrebooked;
    const prevServerFskFilter = curServerFskFilter;
    const prevServerMediaType = curServerMediaType;
    const prevServerIncludeGenres = new Set(curServerIncludeGenres);
    const prevServerExcludeGenres = new Set(curServerExcludeGenres);
    const prevServerExcludeTags = new Set(curServerExcludeTags);
    let result = null;
    let didAutoCollapse = false;
    const focusStartedInSetup = isInsideSetup(d?.activeElement);
    keepCollapsedWhileBusy = Boolean(keepF && setupCollapsed);
    setErr(''); setLimitInfo(''); setSkippedStatus(''); clearPagerConfirm(); clearRemoveConfirm();
    inv(keepF, { keepReport: Boolean(keepReport) });
    setBusy(true);
    try {
      let usedOff = off;
      let forceZeroOffset = false;
      let { r, j } = await post('/api/nas/tags-batch/preview', previewBody);
      if (autoClamp && usedOff > 0 && r?.ok && j?.ok) {
        const itemsLen = Array.isArray(j.items) ? j.items.length : 0;
        const tot = Number(j.summary?.total_found || 0);
        const rawPs = Number(j.summary?.page_size ?? j.summary?.max_batch_items ?? effPageSize);
        const ps = Number.isFinite(rawPs) && rawPs > 0 ? rawPs : effPageSize;
        if (itemsLen === 0 && tot === 0) {
          usedOff = 0;
          forceZeroOffset = true;
        } else if (itemsLen === 0 && tot > 0) {
          const clampedOff = Math.max(0, Math.floor((tot - 1) / ps) * ps);
          if (clampedOff < usedOff) {
            usedOff = clampedOff;
            const clampedBody = { ...previewBody };
            if (clampedOff > 0) clampedBody.offset = clampedOff;
            else delete clampedBody.offset;
            ({ r, j } = await post('/api/nas/tags-batch/preview', clampedBody));
            if (r?.ok && j?.ok && (Array.isArray(j.items) ? j.items.length : 0) === 0 && Number(j.summary?.total_found || 0) === 0) {
              usedOff = 0;
              forceZeroOffset = true;
            }
          }
        }
      }
      if (!r?.ok || !j?.ok) {
        if (pageSizeSel) pageSizeSel.value = String(curPageSize);
        setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`);
        setLimitInfo('');
        setCounts(j?.summary || null);
        renderTagsBatchPreview(listBox, j, d);
        result = { ...(j && typeof j === 'object' ? j : {}), ok: false };
      } else {
        curPageSize = effPageSize;
        if (pageSizeSel) pageSizeSel.value = String(curPageSize);
        curOff = forceZeroOffset ? 0 : (Number.isInteger(j.summary?.offset) ? j.summary.offset : usedOff);
        curServerOnlyPrebooked = scope === 'profile_gap' ? false : Boolean(j.summary?.only_prebooked ?? nextOnlyPb);
        curServerFskFilter = String(j.summary?.fsk_filter || nextFsk || 'all').trim().toLowerCase();
        curServerMediaType = String(j.summary?.media_type_filter || nextMt || 'all').trim().toLowerCase();
        curServerIncludeGenres = toGSet(j.summary?.include_genres ?? nextInc);
        curServerExcludeGenres = toGSet(j.summary?.exclude_genres ?? nextExc);
        curServerExcludeTags = toGSet(j.summary?.exclude_tags ?? nextExcTags);
        const syncSetFilter = (fltSet, curServerSet, prevServerSet) => {
          for (const k of prevServerSet) {
            if (!curServerSet.has(k)) fltSet.delete(k);
          }
          for (const k of curServerSet) {
            fltSet.add(k);
          }
        };
        if (curServerOnlyPrebooked) {
          flt.onlyPrebooked = true;
        } else if (onlyPrebooked === false || prevServerOnlyPrebooked || scope === 'profile_gap' || (usedOff > 0 && !keepFilters)) {
          flt.onlyPrebooked = false;
        }
        if (curServerFskFilter !== prevServerFskFilter) {
          if (curServerFskFilter === 'all') flt.fsk = 'all';
          else if (!keepFilters || flt.fsk === 'all') flt.fsk = curServerFskFilter;
        } else if (!keepFilters && curServerFskFilter !== 'all') {
          flt.fsk = curServerFskFilter;
        }
        if (fltFsk) fltFsk.value = flt.fsk;
        if (curServerMediaType !== prevServerMediaType) {
          if (curServerMediaType === 'all') flt.mediaType = 'all';
          else if (!keepFilters || flt.mediaType === 'all') flt.mediaType = curServerMediaType;
        } else if (!keepFilters && curServerMediaType !== 'all') {
          flt.mediaType = curServerMediaType;
        }
        if (fltMt) fltMt.value = flt.mediaType;
        syncSetFilter(flt.includeGenres, curServerIncludeGenres, prevServerIncludeGenres);
        syncSetFilter(flt.excludeGenres, curServerExcludeGenres, prevServerExcludeGenres);
        syncSetFilter(flt.excludeTags, curServerExcludeTags, prevServerExcludeTags);
        lastRes = j; lastPl = base; mode = 'preview'; selectionManual = false; removeIds = new Set();
        rememberSkippedManual = false; bulkDeselectUsed = false; hadManualDeselect = false; rememberSkipped = false;
        previewAutoSelect = scope === 'profile_gap' || curPresence === 'missing';
        clearPagerConfirm(); clearRemoveConfirm();
        setErr(j.emby_error || '');
        const { isPaged } = getPagerMeta();
        setLimitInfo(isPaged ? '' : (j.limit_warning || ''));
        setCounts(j.summary);
        if (scope === 'profile_gap' && usedOff === 0 && !keepFilters) computeKidsExcludedGenres(getResultGenres(j)).forEach((g) => flt.excludeGenres.add(g.toLowerCase()));
        selIds = new Set(j.emby_available && previewAutoSelect ? autoSelIdsOf(filterBatchPreviewItems(j.items || [], { ...flt, query: '' })) : []);
        if (canCollapseSetup()) {
          setupCollapsed = true;
          didAutoCollapse = true;
          if (colLeft) colLeft.scrollTop = 0;
        }
        renderView();
        result = j;
      }
    } catch (e) {
      if (pageSizeSel) pageSizeSel.value = String(curPageSize);
      setErr(`Vorschau konnte nicht geladen werden: ${e?.message || e}`);
      setLimitInfo('');
      result = null;
    } finally {
      keepCollapsedWhileBusy = false;
      setBusy(false);
      syncSetupPanel();
    }
    if (didAutoCollapse && setupCollapsed && btnSetupToggle) {
      const ae = d?.activeElement;
      if (isInsideSetup(ae) || (focusStartedInSetup && (!ae || ae === d?.body))) {
        foc(btnSetupToggle);
      }
    }
    return result;
  }
  const executePreviewAction = async (action) => {
    if (!action) return null;
    const prevFltSnap = {
      status: flt.status,
      mediaType: flt.mediaType,
      fsk: flt.fsk,
      query: flt.query,
      onlyPrebooked: flt.onlyPrebooked,
      includeGenres: new Set(flt.includeGenres),
      excludeGenres: new Set(flt.excludeGenres),
      excludeTags: new Set(flt.excludeTags),
    };
    if (action.resetLocalFilters) resetFlt();
    if (action.clearStructuralFilters) {
      flt.fsk = 'all';
      flt.mediaType = 'all';
      flt.includeGenres = new Set();
      flt.excludeGenres = new Set();
      flt.excludeTags = new Set();
      if (fltFsk) fltFsk.value = 'all';
      if (fltMt) fltMt.value = 'all';
      if (fltExTagSel) fltExTagSel.value = '';
    }
    if (action.nextLocalOnlyPrebooked !== undefined) flt.onlyPrebooked = Boolean(action.nextLocalOnlyPrebooked);
    if (action.nextLocalFsk !== undefined) {
      flt.fsk = action.nextLocalFsk;
      if (fltFsk) fltFsk.value = flt.fsk;
    }
    if (action.nextLocalMediaType !== undefined) {
      flt.mediaType = action.nextLocalMediaType;
      if (fltMt) fltMt.value = flt.mediaType;
    }
    if (typeof action.onApplyLocal === 'function') action.onApplyLocal();
    const res = await runPreview({
      offset: action.offset ?? 0,
      pageSize: action.pageSize !== undefined ? action.pageSize : curPageSize,
      onlyPrebooked: action.onlyPrebooked !== undefined ? action.onlyPrebooked : curServerOnlyPrebooked,
      fskFilter: action.fskFilter !== undefined ? action.fskFilter : curServerFskFilter,
      mediaTypeFilter: action.mediaTypeFilter !== undefined ? action.mediaTypeFilter : curServerMediaType,
      includeGenres: action.includeGenres !== undefined ? action.includeGenres : [...curServerIncludeGenres],
      excludeGenres: action.excludeGenres !== undefined ? action.excludeGenres : [...curServerExcludeGenres],
      excludeTags: action.excludeTags !== undefined ? action.excludeTags : [...curServerExcludeTags],
      keepFilters: action.keepFilters !== undefined ? action.keepFilters : true,
      keepReport: false,
    });
    if (res && res.ok) {
      if (typeof action.onSuccess === 'function') action.onSuccess(res);
    } else {
      restoreFiltersFromSnapshot(prevFltSnap);
    }
    return res;
  };
  const requestPreviewReload = (action) => {
    clearRemoveConfirm();
    if (pendingPreviewAction && pendingPreviewAction.triggerBtn !== action.triggerBtn) clearPagerConfirm({ cancelled: true });
    const isPager = action.type === 'pager';
    if (selectionManual || removeIds.size > 0) {
      const { blockNum } = getPagerMeta();
      pendingPreviewAction = action;
      lastPagerBtn = action.triggerBtn || null;
      if (pagerConfirmText) {
        if (isPager) {
          if (removeIds.size > 0 && selectionManual) pagerConfirmText.textContent = `Auswahl und Entfernen-Markierung in Block ${blockNum} gehen beim Blockwechsel verloren — trotzdem wechseln?`;
          else if (removeIds.size > 0) pagerConfirmText.textContent = `Entfernen-Markierung in Block ${blockNum} geht beim Blockwechsel verloren — trotzdem wechseln?`;
          else pagerConfirmText.textContent = `Manuelle Auswahl in Block ${blockNum} geht beim Blockwechsel verloren — trotzdem wechseln?`;
        } else {
          if (removeIds.size > 0 && selectionManual) pagerConfirmText.textContent = 'Auswahl und Entfernen-Markierung gehen beim Neuladen der Liste verloren — trotzdem fortfahren?';
          else if (removeIds.size > 0) pagerConfirmText.textContent = 'Entfernen-Markierung geht beim Neuladen der Liste verloren — trotzdem fortfahren?';
          else pagerConfirmText.textContent = 'Manuelle Auswahl geht beim Neuladen der Liste verloren — trotzdem fortfahren?';
        }
      }
      if (btnPagerConfirmNo) btnPagerConfirmNo.textContent = isPager ? 'Bleiben' : 'Auswahl behalten';
      if (btnPagerConfirmYes) btnPagerConfirmYes.textContent = isPager ? 'Ja, Block wechseln' : 'Ja, neu laden';
      pagerConfirmBox?.classList?.remove?.('hidden');
      pagerConfirmBox?.scrollIntoView?.({ block: 'nearest' });
      foc(btnPagerConfirmNo);
      return null;
    }
    return executePreviewAction(action);
  };
  const togglePrebookedFilter = (triggerBtn) => {
    if (mode !== 'preview' || !lastRes || busy) return;
    const nextVal = !isOnlyPrebookedActive();
    const { isPaged } = getPagerMeta();
    const prebookedTotal = getPrebookedTotal(lastRes.summary);
    const pagePrebooked = getPagePrebooked(lastRes.summary);
    const needsServer = isPaged || prebookedTotal > pagePrebooked || curServerOnlyPrebooked;
    if (!needsServer) {
      clearConfirms();
      flt.onlyPrebooked = nextVal;
      syncAutoSelection();
      renderView();
      return;
    }
    requestPreviewReload({
      type: 'server_filter',
      offset: 0,
      pageSize: curPageSize,
      onlyPrebooked: nextVal,
      fskFilter: curServerFskFilter,
      mediaTypeFilter: curServerMediaType,
      includeGenres: [...curServerIncludeGenres],
      excludeGenres: [...curServerExcludeGenres],
      excludeTags: [...curServerExcludeTags],
      keepFilters: true,
      nextLocalOnlyPrebooked: nextVal,
      triggerBtn,
    });
  };
  async function restoreSkipped({ embyIds = null, restoreAll = false, title = '' } = {}) {
    if (busy || !fetchFn || mode !== 'preview' || !lastRes) return null;
    const tag = getSingleTargetTag(lastRes);
    if (!tag) return null;
    const payload = restoreAll ? { tag, restore_all: true } : { tag, emby_ids: embyIds };
    const prevBtns = skippedList ? Array.from(skippedList.querySelectorAll?.('.mw-tb-restore-btn') || []) : [];
    const clickedId = !restoreAll && Array.isArray(embyIds) && embyIds.length === 1 ? String(embyIds[0]) : '';
    const prevIdx = clickedId ? prevBtns.findIndex((b) => b.getAttribute?.('data-restore-skipped-id') === clickedId) : -1;
    let shouldReload = false;
    let restoredWithoutReload = false;
    let result = null;
    setErr('');
    setBusy(true);
    try {
      const { r, j } = await post('/api/nas/tags-batch/skipped/restore', payload);
      result = j;
      if (!r?.ok || !j?.ok) {
        setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`);
        return j;
      }
      const nextSkipped = Array.isArray(j.skipped_items) ? j.skipped_items : [];
      if (lastRes) {
        lastRes.skipped_items = nextSkipped;
        if (lastRes.summary) lastRes.summary.skipped_total_for_tag = nextSkipped.length;
      }
      const hasUnsaved = selectionManual || removeIds.size > 0 || rememberSkippedManual;
      if (!hasUnsaved) {
        shouldReload = true;
      } else {
        restoredWithoutReload = true;
        renderSkippedDisclosure(nextSkipped, tag);
        const restoredN = Number(j.restored ?? (restoreAll ? 1 : (embyIds?.length || 1)));
        const verb = restoredN === 1 ? 'erscheint' : 'erscheinen';
        setSkippedStatus(
          restoreAll
            ? `${restoredN === 1 ? '1 übersprungener Titel wurde' : `Alle ${restoredN} übersprungenen Titel wurden`} zurückgeholt — ${verb} bei der nächsten Vorschau wieder (aktuelle Markierungen bleiben erhalten).`
            : `${title ? `‚${title}‘` : 'Titel'} wurde zurückgeholt — erscheint bei der nächsten Vorschau wieder (aktuelle Markierungen bleiben erhalten).`
        );
      }
    } catch (e) {
      setErr(`Übersprungene Titel konnten nicht zurückgeholt werden: ${e?.message || e}`);
      return null;
    } finally {
      setBusy(false);
    }
    if (shouldReload) {
      await runPreview({
        offset: curOff,
        pageSize: curPageSize,
        onlyPrebooked: isOnlyPrebookedActive(),
        fskFilter: curServerFskFilter,
        mediaTypeFilter: curServerMediaType,
        includeGenres: [...curServerIncludeGenres],
        excludeGenres: [...curServerExcludeGenres],
        excludeTags: [...curServerExcludeTags],
        keepFilters: true,
        keepReport: false,
      });
    } else if (restoredWithoutReload) {
      const nextBtns = skippedList ? Array.from(skippedList.querySelectorAll?.('.mw-tb-restore-btn') || []) : [];
      const detailsVisible = Boolean(skippedDetails && !skippedDetails.classList?.contains?.('hidden'));
      if (detailsVisible && nextBtns.length > 0) {
        foc(nextBtns[prevIdx >= 0 ? Math.min(prevIdx, nextBtns.length - 1) : 0]);
      } else if (detailsVisible && skippedSummary) {
        foc(skippedSummary);
      } else if (skippedStatusBox && !skippedStatusBox.classList?.contains?.('hidden')) {
        foc(skippedStatusBox);
      } else {
        foc(setupCollapsed && btnSetupToggle ? btnSetupToggle : prevBtn);
      }
    }
    return result;
  }
  async function executeApply() {
    if (!canApply() || !fetchFn) return null;
    const skipIds = getActiveSkippedIds();
    const send = { ...lastPl };
    if (selIds.size > 0) send.emby_ids = [...selIds];
    if (removeIds.size > 0) send.remove_emby_ids = [...removeIds];
    if (skipIds.length > 0) send.skipped_emby_ids = skipIds;
    const { isPaged: wasPaged, hm: hadMore } = getPagerMeta();
    const activeScope = lastRes?.scope || lastPl?.scope || scSel?.value || 'all_categories';
    const continueCtx = {
      scope: activeScope,
      offset: curOff,
      pageSize: curPageSize,
      wasPaged,
      hadMore,
      presence: curPresence,
      serverOnlyPrebooked: isOnlyPrebookedActive(),
      serverFskFilter: curServerFskFilter,
      serverMediaType: curServerMediaType,
      serverIncludeGenres: [...curServerIncludeGenres],
      serverExcludeGenres: [...curServerExcludeGenres],
      serverExcludeTags: [...curServerExcludeTags],
      fltSnapshot: {
        status: flt.status,
        mediaType: flt.mediaType,
        fsk: flt.fsk,
        query: flt.query,
        onlyPrebooked: flt.onlyPrebooked,
        includeGenres: new Set(flt.includeGenres),
        excludeGenres: new Set(flt.excludeGenres),
        excludeTags: new Set(flt.excludeTags),
      },
    };
    const wasCollapsedBeforeApply = setupCollapsed;
    let applyJson = null;
    let shouldAutoReload = false;
    let shouldFocusContinue = false;
    setErr(''); setLimitInfo(''); clearPagerConfirm(); clearRemoveConfirm(); setBusy(true);
    try {
      const { r, j } = await post('/api/nas/tags-batch/apply', send);
      applyJson = j;
      const willAutoReload = Boolean(r?.ok && !hasApplyIssues(j, r.ok));
      if (willAutoReload) keepCollapsedWhileBusy = wasCollapsedBeforeApply;
      inv(); mode = 'apply';
      if (!r?.ok) {
        setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`);
        renderTagsBatchPreview(listBox, j, d, {
          emptyText: 'Anwenden fehlgeschlagen — der aktuelle Block lässt sich über den Knopf oben erneut laden.',
        });
        continueCtx.nextOffset = continueCtx.offset;
        showContinueAction(continueCtx);
        shouldFocusContinue = true;
      } else {
        invalidateEmbyTagsCache(); embyLoaded = false;
        if (embyDetails?.open) ensureEmby(true);
        if (j.emby_error || j.skipped_error) setErr(j.emby_error || j.skipped_error);
        setCounts(j.summary); renderTagsBatchApplyReport(repBox, j, d);
        continueCtx.nextOffset = !j?.ok ? continueCtx.offset : computeContinueOffset(continueCtx, j);
        if (!hasApplyIssues(j, r.ok)) {
          shouldAutoReload = true;
        } else {
          const skippedRec = Number(j.summary?.skipped_recorded || 0);
          const listOpts = !(j.items?.length) && skippedRec > 0
            ? { emptyText: `${skippedRec === 1 ? '1 Titel wurde' : `${skippedRec} Titel wurden`} lokal als übersprungen gemerkt (Emby & NFOs unverändert).` }
            : {};
          renderTagsBatchPreview(listBox, j, d, listOpts);
          showContinueAction(continueCtx);
          shouldFocusContinue = true;
        }
      }
    } catch (e) {
      keepCollapsedWhileBusy = false;
      inv();
      mode = 'apply';
      setErr(`Änderungen konnten nicht angewendet werden: ${e?.message || e}`);
      renderTagsBatchPreview(listBox, null, d, {
        emptyText: 'Anwenden fehlgeschlagen — der aktuelle Block lässt sich über den Knopf oben erneut laden.',
      });
      continueCtx.nextOffset = continueCtx.offset;
      showContinueAction(continueCtx);
      shouldFocusContinue = true;
    } finally {
      setBusy(false);
    }
    if (shouldFocusContinue) {
      foc(btnContinueNext);
      return applyJson;
    }
    if (shouldAutoReload && applyJson) {
      setupCollapsed = wasCollapsedBeforeApply;
      keepCollapsedWhileBusy = wasCollapsedBeforeApply;
      restoreFiltersFromSnapshot(continueCtx.fltSnapshot);
      const nextRes = await runPreview({
        offset: continueCtx.nextOffset,
        pageSize: continueCtx.pageSize,
        onlyPrebooked: continueCtx.serverOnlyPrebooked,
        fskFilter: continueCtx.serverFskFilter,
        mediaTypeFilter: continueCtx.serverMediaType,
        includeGenres: continueCtx.serverIncludeGenres,
        excludeGenres: continueCtx.serverExcludeGenres,
        excludeTags: continueCtx.serverExcludeTags,
        keepFilters: true,
        keepReport: true,
        autoClamp: true,
      });
      if (!nextRes || !nextRes.ok) {
        mode = 'apply';
        setCounts(applyJson.summary);
        renderTagsBatchApplyReport(repBox, applyJson, d);
        setAutoNextHint('');
        showContinueAction(continueCtx);
        syncActionButtons();
        syncSetupPanel();
        foc(btnContinueNext);
      } else {
        const nextLen = Array.isArray(nextRes.items) ? nextRes.items.length : 0;
        setAutoNextHint(
          nextLen > 0
            ? 'Gerade gespeichert — der nächste Block steht darunter bereit.'
            : 'Gerade gespeichert — alle offenen Titel in diesem Bereich sind erledigt.'
        );
      }
    }
    return applyJson;
  }
  async function runApply({ confirmed = false } = {}) {
    if (!canApply() || !fetchFn) return null;
    if (removeIds.size > 0 && !confirmed) {
      clearPagerConfirm();
      const tagName = (lastRes?.target_tags?.[0] || lastPl?.tags?.[0] || sel[0] || '');
      const nRem = removeIds.size, nAdd = selIds.size;
      const vis = filterBatchPreviewItems(Array.isArray(lastRes?.items) ? lastRes.items : [], flt);
      const visRemSet = new Set(isRemoveAllowed(lastRes) ? remIdsOf(vis) : []);
      const hidR = [...removeIds].filter((id) => !visRemSet.has(id)).length;
      const remPart = nRem === 1 ? '1 Titel' : `${nRem} Titeln`;
      const addPart = nAdd > 0 ? ` (zusätzlich +${nAdd} ergänzen)` : '';
      const hidPart = hidR > 0 ? ` (davon ${hidR} aktuell durch Filter ausgeblendet)` : '';
      pendingRemoveConfirm = true;
      if (remConfirmText) remConfirmText.textContent = `Tag ‚${tagName}‘ bei ${remPart}${hidPart} wirklich entfernen?${addPart} Fremde Tags bleiben unberührt.`;
      if (btnRemConfirmYes) btnRemConfirmYes.textContent = nAdd > 0 ? 'Ja, Änderungen anwenden' : 'Ja, Tag entfernen';
      remConfirmBox?.classList?.remove?.('hidden');
      remConfirmBox?.scrollIntoView?.({ block: 'nearest' });
      foc(btnRemConfirmNo);
      return null;
    }
    return executeApply();
  }
  const onKey = (ev) => {
    if (ev?.key !== 'Escape' || !elOpen(d) || isTagsManageModalOpen(d) || d?.getElementById?.('modal-folder-picker')?.classList?.contains?.('active')) return;
    ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.();
    if (ac.isOpen()) ac.close();
    else if (pendingRemoveConfirm) dismissRemoveConfirm({ restoreFocus: true });
    else if (pendingPreviewAction !== null) dismissPagerConfirm({ restoreFocus: true });
    else close();
  };
  async function open({ triggerEl = null, initialScope = null, initialPath = null } = {}) {
    retFocus = triggerEl || d.activeElement || trg || null;
    if (initialScope && scSel) scSel.value = initialScope; if (initialPath && fldIn) fldIn.value = initialPath;
    keepCollapsedWhileBusy = false; setupCollapsed = false;
    inv(); setErr(''); ac.close();
    if (colLeft) colLeft.scrollTop = 0;
    const activeScope = scSel?.value || 'all_categories';
    if (activeScope === 'source_tag' && curPresence === 'present') setPresenceFilter('missing', { invalidate: false });
    syncScope(); syncPresenceButtons(); modal.classList?.remove?.('hidden'); d.addEventListener?.('keydown', onKey, true);
    foc((activeScope === 'profile_gap' ? gapProfSel : freeIn) || scSel || $('close-modal-tags-batch-preview'));
    ensureEmby(false);
    await populate(); return ctrl;
  }
  function close({ restoreFocus = true } = {}) { if (!elOpen(d)) return; keepCollapsedWhileBusy = false; clearPagerConfirm(); clearRemoveConfirm(); clearContinueAction(); setAutoNextHint(''); ac.close(); d.removeEventListener?.('keydown', onKey, true); modal.classList?.add?.('hidden'); if (restoreFocus && retFocus) foc(retFocus); }
  btnSetupToggle?.addEventListener('click', () => {
    if (busy || !canCollapseSetup()) return;
    if (!setupCollapsed && pendingPreviewAction?.type === 'page_size') clearPagerConfirm({ cancelled: true });
    setupCollapsed = !setupCollapsed;
    syncSetupPanel();
    foc(btnSetupToggle);
  });
  trg?.addEventListener('click', () => open({ triggerEl: trg, initialScope: scSel?.value === 'profile_gap' ? 'all_categories' : null }));
  $('btn-tags-batch-card-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-card-manage')));
  $('btn-tags-batch-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-manage')));
  ['close-modal-tags-batch-preview', 'btn-tags-batch-cancel'].forEach((id) => $(id)?.addEventListener('click', () => close()));
  modal.addEventListener('click', (ev) => { if (ev?.target === modal) close(); });
  scSel?.addEventListener('change', () => {
    if (scSel.value === 'source_tag') {
      if (curPresence === 'present') setPresenceFilter('missing', { invalidate: false });
      if (!embyLoaded) ensureEmby(false);
    }
    syncScope();
    inv();
  });
  [srcTagSel, colSel, catSel].forEach((e) => e?.addEventListener('change', () => inv())); fldIn?.addEventListener('input', () => inv());
  getPresenceButtons().forEach((b) => b.addEventListener('click', () => setPresenceFilter(b.getAttribute('data-presence'))));
  embyDetails?.addEventListener('toggle', () => { if (embyDetails.open && !embyLoaded) ensureEmby(false); });
  $('btn-tags-batch-free-add')?.addEventListener('click', addFree);
  freeIn?.addEventListener('keydown', (ev) => ev?.key === 'Enter' && (ev.preventDefault?.(), addFree()));
  $('btn-tags-batch-browse')?.addEventListener('click', () => openFolderPicker?.(cln(fldIn?.value), (p) => p && fldIn && ((fldIn.value = p), inv())));
  prevBtn?.addEventListener('click', () => runPreview({
    offset: 0,
    pageSize: curPageSize,
    onlyPrebooked: false,
    fskFilter: 'all',
    mediaTypeFilter: 'all',
    includeGenres: [],
    excludeGenres: [],
    excludeTags: [],
    keepFilters: false,
    keepReport: false,
  }));
  pageSizeSel?.addEventListener('change', () => {
    const parsed = Number(pageSizeSel.value);
    const nextPs = VALID_PAGE_SIZES.has(parsed) ? parsed : 200;
    if (nextPs === curPageSize) {
      pageSizeSel.value = String(curPageSize);
      if (pendingPreviewAction?.type === 'page_size') clearPagerConfirm({ cancelled: false });
      return;
    }
    const prevPs = curPageSize;
    if (mode === 'preview' && lastRes) {
      requestPreviewReload({
        type: 'page_size',
        offset: 0,
        pageSize: nextPs,
        onlyPrebooked: isOnlyPrebookedActive(),
        fskFilter: curServerFskFilter,
        mediaTypeFilter: curServerMediaType,
        includeGenres: [...curServerIncludeGenres],
        excludeGenres: [...curServerExcludeGenres],
        excludeTags: [...curServerExcludeTags],
        keepFilters: true,
        triggerBtn: pageSizeSel,
        onCancel: () => {
          curPageSize = prevPs;
          if (pageSizeSel) pageSizeSel.value = String(prevPs);
        },
      });
      return;
    }
    clearConfirms();
    curPageSize = nextPs;
    if (pageSizeSel) pageSizeSel.value = String(nextPs);
    clearContinueAction();
  });
  btnContinueNext?.addEventListener('click', async () => {
    if (busy || !lastContinueCtx) return;
    const ctx = lastContinueCtx;
    clearContinueAction();
    restoreFiltersFromSnapshot(ctx.fltSnapshot);
    const nextRes = await runPreview({
      offset: ctx.nextOffset ?? computeContinueOffset(ctx, null),
      pageSize: ctx.pageSize,
      onlyPrebooked: ctx.serverOnlyPrebooked,
      fskFilter: ctx.serverFskFilter,
      mediaTypeFilter: ctx.serverMediaType,
      includeGenres: ctx.serverIncludeGenres,
      excludeGenres: ctx.serverExcludeGenres,
      excludeTags: ctx.serverExcludeTags,
      keepFilters: true,
      keepReport: false,
      autoClamp: true,
    });
    if (!nextRes || !nextRes.ok) {
      showContinueAction(ctx);
      foc(btnContinueNext);
      return;
    }
    foc(appBtn && !appBtn.disabled ? appBtn : (setupCollapsed && btnSetupToggle ? btnSetupToggle : prevBtn));
  });
  appBtn?.addEventListener('click', () => runApply());
  btnRemConfirmYes?.addEventListener('click', () => { if (pendingRemoveConfirm) executeApply(); });
  btnRemConfirmNo?.addEventListener('click', () => dismissRemoveConfirm({ restoreFocus: true }));
  $('btn-open-tags-family-check')?.addEventListener('click', () => open({ triggerEl: $('btn-open-tags-family-check'), initialScope: 'profile_gap' }));
  $('btn-tags-batch-gap-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-gap-manage')));
  gapProfSel?.addEventListener('change', () => { updateGapHint(); inv(); });
  gapCatSel?.addEventListener('change', () => inv());
  fltSt?.addEventListener('change', () => { clearConfirms(); flt.status = fltSt.value || 'all'; syncAutoSelection(); renderView(); });
  fltMt?.addEventListener('change', () => {
    const nextMt = fltMt.value || 'all';
    const prevMt = flt.mediaType;
    if (mode === 'preview' && curServerMediaType !== 'all' && nextMt === 'all') {
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: isOnlyPrebookedActive(),
        fskFilter: curServerFskFilter,
        mediaTypeFilter: 'all',
        includeGenres: [...curServerIncludeGenres],
        excludeGenres: [...curServerExcludeGenres],
        excludeTags: [...curServerExcludeTags],
        keepFilters: true,
        nextLocalMediaType: 'all',
        triggerBtn: fltMt,
        onCancel: () => {
          flt.mediaType = prevMt;
          if (fltMt) fltMt.value = prevMt;
          syncFskServerSearchBtn();
        },
      });
      return;
    }
    clearConfirms();
    flt.mediaType = nextMt;
    if (fltMt) fltMt.value = nextMt;
    syncAutoSelection();
    renderView();
  });
  fltFsk?.addEventListener('change', () => {
    const nextFsk = fltFsk.value || 'all';
    const prevFsk = flt.fsk;
    if (mode === 'preview' && curServerFskFilter !== 'all' && nextFsk === 'all') {
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: isOnlyPrebookedActive(),
        fskFilter: 'all',
        mediaTypeFilter: curServerMediaType,
        includeGenres: [...curServerIncludeGenres],
        excludeGenres: [...curServerExcludeGenres],
        excludeTags: [...curServerExcludeTags],
        keepFilters: true,
        nextLocalFsk: 'all',
        triggerBtn: fltFsk,
        onCancel: () => {
          flt.fsk = prevFsk;
          if (fltFsk) fltFsk.value = prevFsk;
          syncFskServerSearchBtn();
        },
      });
      return;
    }
    clearConfirms();
    flt.fsk = nextFsk;
    if (fltFsk) fltFsk.value = nextFsk;
    syncAutoSelection();
    renderView();
  });
  fltExTagSel?.addEventListener('change', () => {
    const picked = cln(fltExTagSel.value);
    fltExTagSel.value = '';
    if (!picked) return;
    const pickedKey = picked.toLowerCase();
    clearConfirms();
    flt.excludeTags.add(pickedKey);
    syncAutoSelection();
    renderView();
    if (fltExTagSel.disabled) {
      const rmBtns = Array.from(fltExTagsBox?.querySelectorAll?.('.mw-tb-extag-chip-rm') || []);
      const matchBtn = rmBtns.find((b) => cln(b.getAttribute?.('data-remove-exclude-tag')).toLowerCase() === pickedKey) || rmBtns.at(-1);
      foc(matchBtn);
    }
  });
  fltQ?.addEventListener('input', () => { clearConfirms(); flt.query = fltQ.value || ''; renderView(); });
  countPrebookedBtn?.addEventListener('click', () => togglePrebookedFilter(countPrebookedBtn));
  btnPrebookedFlt?.addEventListener('click', () => togglePrebookedFilter(btnPrebookedFlt));
  btnFskServerSearch?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes || busy) return;
    const hasLocal = hasAnyLocalStructuralFilter();
    const isApply = hasLocalServerFilterDiff() && hasLocal;
    const onlyPb = isOnlyPrebookedActive();
    if (isApply) {
      const gMap = getGenreDisplayMap();
      const { displayByKey: tMap } = getTagPool();
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: onlyPb,
        fskFilter: flt.fsk,
        mediaTypeFilter: flt.mediaType,
        includeGenres: resolveDisplayList(flt.includeGenres, gMap),
        excludeGenres: resolveDisplayList(flt.excludeGenres, gMap),
        excludeTags: resolveDisplayList(flt.excludeTags, tMap),
        keepFilters: true,
        triggerBtn: btnFskServerSearch,
      });
    } else if (hasAnyServerViewFilter()) {
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: onlyPb,
        fskFilter: 'all',
        mediaTypeFilter: 'all',
        includeGenres: [],
        excludeGenres: [],
        excludeTags: [],
        keepFilters: true,
        clearStructuralFilters: true,
        triggerBtn: btnFskServerSearch,
      });
    }
  });
  btnFilterReset?.addEventListener('click', () => {
    if (mode === 'preview' && (curServerOnlyPrebooked || hasAnyServerViewFilter())) {
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: false,
        fskFilter: 'all',
        mediaTypeFilter: 'all',
        includeGenres: [],
        excludeGenres: [],
        excludeTags: [],
        keepFilters: true,
        resetLocalFilters: true,
        triggerBtn: btnFilterReset,
      });
      return;
    }
    clearConfirms(); clearContinueAction();
    repBox?.classList?.add?.('hidden');
    if (repBox) repBox.innerHTML = '';
    setAutoNextHint('');
    resetFlt(); syncAutoSelection(); renderView();
  });
  remSkipCb?.addEventListener('change', () => {
    clearConfirms();
    rememberSkippedManual = true;
    rememberSkipped = Boolean(remSkipCb.checked);
    renderView();
  });
  btnRestoreAllSkipped?.addEventListener('click', () => restoreSkipped({ restoreAll: true }));
  btnKidsPreset?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes) return;
    const kidsKeys = computeKidsExcludedGenres(getResultGenres()).map((g) => g.toLowerCase());
    if (!kidsKeys.length) return;
    const kidsSet = new Set(kidsKeys);
    const allOn = kidsKeys.every((k) => flt.excludeGenres.has(k));
    if (allOn && kidsKeys.some((k) => curServerExcludeGenres.has(k))) {
      const gMap = getGenreDisplayMap();
      const nextServerExc = new Set([...curServerExcludeGenres].filter((k) => !kidsSet.has(k)));
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: isOnlyPrebookedActive(),
        fskFilter: curServerFskFilter,
        mediaTypeFilter: curServerMediaType,
        includeGenres: resolveDisplayList(curServerIncludeGenres, gMap),
        excludeGenres: resolveDisplayList(nextServerExc, gMap),
        excludeTags: resolveDisplayList(curServerExcludeTags, getTagPool().displayByKey),
        keepFilters: true,
        onApplyLocal: () => { kidsKeys.forEach((k) => flt.excludeGenres.delete(k)); },
        triggerBtn: btnKidsPreset,
      });
      return;
    }
    if (!allOn && kidsKeys.some((k) => curServerIncludeGenres.has(k))) {
      const gMap = getGenreDisplayMap();
      const nextServerInc = new Set([...curServerIncludeGenres].filter((k) => !kidsSet.has(k)));
      requestPreviewReload({
        type: 'server_filter',
        offset: 0,
        pageSize: curPageSize,
        onlyPrebooked: isOnlyPrebookedActive(),
        fskFilter: curServerFskFilter,
        mediaTypeFilter: curServerMediaType,
        includeGenres: resolveDisplayList(nextServerInc, gMap),
        excludeGenres: resolveDisplayList(curServerExcludeGenres, gMap),
        excludeTags: resolveDisplayList(curServerExcludeTags, getTagPool().displayByKey),
        keepFilters: true,
        onApplyLocal: () => { kidsKeys.forEach((k) => { flt.includeGenres.delete(k); flt.excludeGenres.add(k); }); },
        triggerBtn: btnKidsPreset,
      });
      return;
    }
    clearConfirms();
    kidsKeys.forEach((k) => { if (allOn) flt.excludeGenres.delete(k); else { flt.includeGenres.delete(k); flt.excludeGenres.add(k); } });
    syncAutoSelection(); renderView();
  });
  const keepOnlyVisible = () => {
    if (mode !== 'preview' || !lastRes) return;
    clearConfirms();
    const vis = filterBatchPreviewItems(lastRes.items || [], flt);
    const visAdd = new Set(selIdsOf(vis)), visRem = new Set(remIdsOf(vis));
    if (selIds.size > 0 || selectionManual) selectionManual = true;
    const droppedHiddenAdd = [...selIds].some((id) => !visAdd.has(id));
    selIds = new Set([...selIds].filter((id) => visAdd.has(id)));
    removeIds = new Set([...removeIds].filter((id) => visRem.has(id)));
    if (droppedHiddenAdd) { bulkDeselectUsed = true; hadManualDeselect = false; }
    syncRememberSkippedAuto();
    renderView();
  };
  btnKeepVis?.addEventListener('click', keepOnlyVisible);
  [['select-visible', 'add'], ['deselect-visible', 'del'], ['select-only-visible', 'only']].forEach(([id, op]) => $(`btn-tags-batch-${id}`)?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes) return;
    clearConfirms(); selectionManual = true;
    const visAdd = selIdsOf(filterBatchPreviewItems(lastRes.items || [], flt));
    if (op === 'only') {
      const nextSet = new Set(visAdd);
      if (selIdsOf(lastRes.items || []).some((x) => !nextSet.has(x))) { bulkDeselectUsed = true; hadManualDeselect = false; }
      selIds = nextSet;
    } else if (op === 'del') {
      bulkDeselectUsed = true;
      hadManualDeselect = false;
      visAdd.forEach((x) => selIds.delete(x));
    } else {
      visAdd.forEach((x) => selIds.add(x));
    }
    syncRememberSkippedAuto();
    renderView();
  }));
  btnMarkRemVis?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes || !isRemoveAllowed(lastRes)) return;
    clearConfirms();
    remIdsOf(filterBatchPreviewItems(lastRes.items || [], flt)).forEach((id) => removeIds.add(id));
    renderView();
  });
  btnClearRem?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes) return;
    clearConfirms();
    removeIds.clear();
    renderView();
  });
  [[-1, btnPrevPg], [1, btnNextPg]].forEach(([dir, b]) => b?.addEventListener('click', () => {
    const { ps, hm } = getPagerMeta();
    if (busy || (dir < 0 ? curOff <= 0 : !hm)) return;
    const nextOff = Math.max(0, curOff + dir * ps);
    requestPreviewReload({
      type: 'pager',
      offset: nextOff,
      pageSize: curPageSize,
      onlyPrebooked: isOnlyPrebookedActive(),
      fskFilter: curServerFskFilter,
      mediaTypeFilter: curServerMediaType,
      includeGenres: [...curServerIncludeGenres],
      excludeGenres: [...curServerExcludeGenres],
      excludeTags: [...curServerExcludeTags],
      keepFilters: true,
      triggerBtn: b,
    });
  }));
  btnPagerConfirmYes?.addEventListener('click', () => {
    if (!pendingPreviewAction) return;
    const action = pendingPreviewAction;
    clearPagerConfirm({ cancelled: false });
    executePreviewAction(action);
  });
  btnPagerConfirmNo?.addEventListener('click', () => dismissPagerConfirm({ restoreFocus: true }));
  const ctrl = {
    open, close, runPreview, runApply, openManage, autocomplete: ac, invalidatePreview: inv,
    getSelectedTags: () => sel.slice(),
    setSelectedTags: (t) => { sel = normalizeTagsList(t); inv(); renderTags(); },
    getSelectedItemIds: () => [...selIds],
    getRemoveItemIds: () => [...removeIds],
    setPresenceFilter: (v) => setPresenceFilter(v),
  };
  return (modal._tagsBatchCtrl = activeCtrl = ctrl);
}

export default { initTagsBatchUI, openTagsBatchModal, closeTagsBatchModal, isTagsBatchModalOpen, renderTagsBatchPreview, renderTagsBatchApplyReport, hasApplyIssues, filterBatchPreviewItems, KIDS_DEFAULT_EXCLUDED_GENRES, computeKidsExcludedGenres };
