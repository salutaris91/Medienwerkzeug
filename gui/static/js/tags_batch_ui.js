import { normalizeTagsList, fetchEmbyTagsCached, invalidateEmbyTagsCache, attachTagAutocomplete, createQuickTagsSaver } from './tags_modal_ui.js?v=166';
import { openTagsManageDialog, isTagsManageModalOpen } from './tags_manage_ui.js?v=166';

const MAX = 60, cln = (v) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim();
const foc = (e) => { try { e?.focus?.({ preventScroll: true }); } catch (_) { try { e?.focus?.(); } catch (__) {} } };
const VALID_PRESENCE = new Set(['present', 'missing', 'all']);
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
export function filterBatchPreviewItems(items, filters = {}) {
  if (!Array.isArray(items)) return [];
  const f = filters && typeof filters === 'object' ? filters : {}, st = String(f.status || 'all').trim().toLowerCase(), mt = String(f.mediaType ?? f.media_type ?? 'all').trim().toLowerCase();
  const rf = f.fsk == null || f.fsk === '' ? 'all' : String(f.fsk).trim().toLowerCase(), q = cln(f.query ?? f.search ?? '').toLowerCase(), inc = toGSet(f.includeGenres), exc = toGSet(f.excludeGenres);
  const maxF = rf !== 'all' && rf !== 'missing' && /^\d+$/.test(rf) ? Number(rf) : null;
  return items.filter((it) => {
    if (!it || typeof it !== 'object') return false;
    if ((st !== 'all' && String(it.status || '').toLowerCase() !== st) || (mt !== 'all' && String(it.media_type || 'movie').toLowerCase() !== mt)) return false;
    if (rf === 'missing' ? it.fsk != null : maxF !== null && (typeof it.fsk !== 'number' || Number.isNaN(it.fsk) || it.fsk > maxF)) return false;
    if (q && !String(it.title || '').toLowerCase().includes(q)) return false;
    if (inc.size || exc.size) { const gl = Array.isArray(it.genres) ? it.genres.map((g) => cln(g).toLowerCase()).filter(Boolean) : []; if ((inc.size && !gl.some((g) => inc.has(g))) || (exc.size && gl.some((g) => exc.has(g)))) return false; }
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
    return mk(d, 'li', { cls: `mw-tb-li ${cls}`, attrs: { 'data-item-status': it.status || '', 'data-media-type': it.media_type || 'movie' } }, [
      mk(d, 'div', { cls: 'mw-tb-ih' }, [
        mk(d, 'div', { cls: 'mw-tb-wrap' }, [cbEl, mk(d, 'span', { cls: 'mw-tb-pill', text: it.media_type === 'tvshow' ? 'Serie' : 'Film' }), mk(d, 'strong', { cls: 'mw-tb-it', text: it.title || 'Unbenannt' }), mk(d, 'span', { cls: 'mw-tb-pill', text: it.fsk != null ? `FSK ${it.fsk}` : 'Ohne FSK' }), ...(Array.isArray(it.genres) ? it.genres : []).filter((g) => cln(g)).map((g) => mk(d, 'span', { cls: 'mw-tb-genre-pill', text: g }))]),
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
  const w = !data.ok || fl.length > 0 || (s.error || 0) > 0 || addWarn + remWarn > 0;
  box.className = `mw-tb-note mw-tb-rep ${w ? 'is-warning' : ''}`;
  box.setAttribute('role', w ? 'alert' : 'status'); box.classList?.remove?.('hidden');
  const parts = [];
  const already = s.already_present || 0, notPres = s.not_present || 0, notEmby = s.not_in_emby || 0, errs = s.error || 0;
  if (addedTotal > 0 || (removedTotal === 0 && notPres === 0)) {
    parts.push(addWarn > 0 ? `${addedTotal} in Emby ergänzt (${addWarn} mit NFO-Hinweis)` : `${addedTotal} ergänzt`);
  }
  if (removedTotal > 0 || (addedTotal === 0 && notPres > 0)) {
    parts.push(remWarn > 0 ? `${removedTotal} in Emby entfernt (${remWarn} mit NFO-Hinweis)` : `${removedTotal} entfernt`);
  }
  if (already > 0) parts.push(`${already} bereits vorhanden`);
  if (notPres > 0) parts.push(`${notPres} nicht vorhanden`);
  if (notEmby > 0) parts.push(`${notEmby} nicht in Emby`);
  parts.push(`${errs} Fehler`);
  box.appendChild(mk(d, 'div', { text: `Ergebnis: ${parts.join(', ')}.` }));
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
  const [scSel, colSel, catSel, fldIn, profList, qWrap, qList, embyDetails, embySummary, embyList, freeIn, freeLb, remCb, cChips, selSum, multiTagHint, errBox, loader, repBox, listBox] = ['scope-select', 'collection-select', 'category-select', 'folder-input', 'profiles-list', 'quick-wrap', 'quick-list', 'emby-tags-details', 'emby-tags-summary', 'emby-tags-list', 'free-input', 'free-listbox', 'remember-quick', 'custom-chips', 'selected-summary', 'multi-tag-hint', 'error-inline', 'loader', 'report', 'list'].map(tb);
  const [presenceWrap, presenceFilterBox, step1Title, step2Title, countersBox, gapProfSel, gapCatSel, gapHint, tagsSec, gapExcl, fltBox, fltSt, fltMt, fltFsk, fltQ, fltGenWrap, fltGenBox, selBar, selCnt, addActBox, remActBox, hidWarn, hidWarnText, limitInfoBox, pagerBox, pagerInfo, pagerConfirmBox, pagerConfirmText, remConfirmBox, remConfirmText] = ['presence-wrap', 'presence-filter', 'step1-title', 'step2-title', 'counters', 'gap-profile-select', 'gap-category-select', 'gap-hint', 'tags-section', 'gap-exclusions', 'filters', 'filter-status', 'filter-media', 'filter-fsk', 'filter-query', 'filter-genres-wrap', 'filter-genres', 'selection-bar', 'selection-count', 'add-actions', 'remove-actions', 'hidden-selected-warn', 'hidden-selected-text', 'limit-info', 'pager', 'pager-info', 'pager-confirm', 'pager-confirm-text', 'remove-confirm', 'remove-confirm-text'].map(tb);
  const [btnPrevPg, btnNextPg, btnPagerConfirmYes, btnPagerConfirmNo, btnRemConfirmYes, btnRemConfirmNo, btnMarkRemVis, btnClearRem, btnKidsPreset, btnKeepVis] = ['btn-tags-batch-prev-page', 'btn-tags-batch-next-page', 'btn-tags-batch-pager-confirm-yes', 'btn-tags-batch-pager-confirm-no', 'btn-tags-batch-remove-confirm-yes', 'btn-tags-batch-remove-confirm-no', 'btn-tags-batch-mark-remove-visible', 'btn-tags-batch-clear-remove', 'btn-tags-batch-kids-preset', 'btn-tags-batch-keep-visible'].map($);
  let sel = [], profs = [], quick = [], embyTags = [], embyLoaded = false, embyActive = false;
  let lastPl = null, lastRes = null, mode = 'idle', curPresence = 'present', previewAutoSelect = false;
  let selectionManual = false, pendingPagerOffset = null, lastPagerBtn = null, pendingRemoveConfirm = false;
  let selIds = new Set(), removeIds = new Set(), curOff = 0, retFocus = null, busy = false;
  let flt = { status: 'all', mediaType: 'all', fsk: 'all', query: '', includeGenres: new Set(), excludeGenres: new Set() };

  const has = (t) => sel.some((x) => x.toLowerCase() === t.toLowerCase());
  const setTag = (t, on) => { const c = cln(t); if (!c || c.length > MAX) return; const ex = has(c), add = on === undefined ? !ex : Boolean(on); if (add && !ex) sel.push(c); else if (!add && ex) sel = sel.filter((x) => x.toLowerCase() !== c.toLowerCase()); };
  const setErr = (m) => { if (errBox) { const t = String(m || '').trim(); errBox.textContent = t; errBox.classList?.toggle?.('hidden', !t); } };
  const setLimitInfo = (m) => { if (limitInfoBox) { const t = String(m || '').trim(); limitInfoBox.textContent = t; limitInfoBox.classList?.toggle?.('hidden', !t); } };
  const clearPagerConfirm = () => { pendingPagerOffset = null; lastPagerBtn = null; if (pagerConfirmText) pagerConfirmText.textContent = ''; pagerConfirmBox?.classList?.add?.('hidden'); };
  const dismissPagerConfirm = ({ restoreFocus = false } = {}) => { const b = lastPagerBtn; clearPagerConfirm(); if (restoreFocus) foc(b || btnNextPg || btnPrevPg); };
  const clearRemoveConfirm = () => { pendingRemoveConfirm = false; if (remConfirmText) remConfirmText.textContent = ''; remConfirmBox?.classList?.add?.('hidden'); };
  const clearConfirms = () => { clearPagerConfirm(); clearRemoveConfirm(); };
  const dismissRemoveConfirm = ({ restoreFocus = false } = {}) => { clearRemoveConfirm(); if (restoreFocus) foc(appBtn); };
  const getPagerMeta = () => {
    const s = lastRes?.summary || {}, tot = Number(s.total_found ?? (lastRes?.items?.length || 0)), ps = Number(s.max_batch_items || 200), hm = Boolean(s.has_more);
    const isPaged = mode === 'preview' && Boolean(lastRes) && (tot > ps || curOff > 0 || hm);
    return { tot, ps, hm, isPaged, blockNum: Math.floor(curOff / ps) + 1, n: lastRes?.items?.length || 0 };
  };
  const isRemoveAllowed = (res = lastRes) => {
    if (!res?.emby_available) return false;
    const sc = res.scope || lastPl?.scope || scSel?.value || 'all_categories';
    if (sc === 'profile_gap') return false;
    const tags = Array.isArray(res.target_tags) ? res.target_tags : (Array.isArray(lastPl?.tags) ? lastPl.tags : sel);
    return tags.length === 1;
  };
  const canApply = () => Boolean(!busy && mode === 'preview' && lastPl && lastRes?.emby_available && (selIds.size > 0 || removeIds.size > 0));
  const syncActionButtons = () => {
    if (prevBtn) {
      const isPrev = mode === 'preview';
      prevBtn.classList?.toggle?.('btn-primary', !isPrev);
      prevBtn.classList?.toggle?.('btn-secondary', isPrev);
      prevBtn.disabled = busy;
    }
    if (appBtn) {
      appBtn.disabled = !canApply();
      const nAdd = selIds.size, nRem = removeIds.size;
      const isRemoveOnly = mode === 'preview' && Boolean(lastRes?.emby_available) && nAdd === 0 && nRem > 0;
      appBtn.classList?.toggle?.('is-remove-only', isRemoveOnly);
      if (mode === 'preview' && lastRes?.emby_available && (nAdd > 0 || nRem > 0)) {
        const { isPaged, blockNum } = getPagerMeta(), blk = isPaged ? ` aus Block ${blockNum}` : '';
        if (nAdd > 0 && nRem === 0) {
          const cnt = nAdd === 1 ? '1 Titel' : `${nAdd} Titel`;
          appBtn.textContent = `${cnt}${blk} jetzt taggen`;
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
  const resetFlt = () => { flt = { status: 'all', mediaType: 'all', fsk: 'all', query: '', includeGenres: new Set(), excludeGenres: new Set() }; if (fltSt) fltSt.value = 'all'; if (fltMt) fltMt.value = 'all'; if (fltFsk) fltFsk.value = 'all'; if (fltQ) fltQ.value = ''; };
  const hideChrome = () => { clearPagerConfirm(); clearRemoveConfirm(); [fltBox, selBar, hidWarn, limitInfoBox, pagerBox, gapExcl].forEach((e) => e?.classList?.add?.('hidden')); };
  const setBusy = (on) => { busy = Boolean(on); loader?.classList?.toggle?.('hidden', !busy); syncActionButtons(); syncPager(); };
  const setCounts = (s = null) => {
    const nfoWarn = (s?.applied_nfo_warning ?? 0) + (s?.removed_nfo_warning ?? 0);
    const rows = [
      ['will-add', mode === 'apply' ? 'Ergänzt' : 'Ohne Tag', Number(mode === 'apply' ? ((s?.applied ?? 0) + (s?.applied_nfo_warning ?? 0)) : (s?.will_add ?? 0))],
      ['removed', 'Entfernt', Number((s?.removed ?? 0) + (s?.removed_nfo_warning ?? 0))],
      ['already', 'Bereits vorhanden', Number(s?.already_present ?? 0)],
      ['hidden-already', 'Bereits getaggt ausgeblendet', Number(s?.hidden_already_present ?? 0)],
      ['hidden-missing', 'Ohne Tag ausgeblendet', Number(s?.hidden_missing ?? 0)],
      ['not-in-emby', 'Nicht in Emby', Number(s?.not_in_emby ?? 0)],
      ['nfo-warning', 'NFO-Hinweise', Number(nfoWarn)],
      ['error', 'Fehler', Number(s?.error ?? 0)],
      ['prebooked', 'Vorgemerkt', Number(s?.prebooked ?? 0)],
      ['missing-fsk', 'Ohne FSK', Number(s?.missing_fsk ?? 0)],
    ];
    let anyVisible = false;
    rows.forEach(([k, l, n]) => {
      const e = tb(`count-${k}`);
      if (!e) return;
      const show = Boolean(s) && n > 0;
      e.textContent = `${l}: ${s ? n : 0}`;
      e.classList?.toggle?.('hidden', !show);
      if (show) anyVisible = true;
    });
    countersBox?.classList?.toggle?.('hidden', !anyVisible);
    if (gapExcl) { const g = s && (s.gap_excluded_missing_fsk != null || s.gap_excluded_above_fsk != null || s.gap_already_tagged != null); gapExcl.textContent = g ? `Familien-Check Ausschlüsse: ${s.gap_excluded_missing_fsk ?? 0} ohne FSK · ${s.gap_excluded_above_fsk ?? 0} über FSK-Grenze · ${s.gap_already_tagged ?? 0} bereits getaggt.` : ''; gapExcl.classList?.toggle?.('hidden', !g); }
  };
  const inv = (keepF = false) => {
    const keep = keepF === true;
    lastPl = null; lastRes = null; mode = 'idle'; previewAutoSelect = false; selectionManual = false;
    selIds = new Set(); removeIds = new Set(); curOff = 0;
    clearPagerConfirm(); clearRemoveConfirm(); setLimitInfo('');
    if (!keep) resetFlt();
    setCounts(null); repBox?.classList?.add?.('hidden'); hideChrome(); syncActionButtons();
    if (!keep) renderIdleGuide();
  };
  const updateGapHint = () => {
    if (!gapHint) return;
    const gp = profs.filter((p) => p && cln(p.id) && cln(p.tag) && p.max_fsk != null);
    if (!gp.length) { gapHint.textContent = 'Kein Profil mit FSK-Grenze.'; return; }
    const curId = cln(gapProfSel?.value), active = gp.find((x) => String(x.id) === curId) || gp[0];
    gapHint.textContent = `Prüft Titel mit FSK ≤ ${active.max_fsk} ohne Tag ‚${active.tag}‘.`;
  };
  const getPresenceButtons = () => Array.from(presenceFilterBox?.children || []).filter((el) => el?.getAttribute?.('data-presence'));
  const syncPresenceButtons = () => {
    const multi = sel.length >= 2;
    getPresenceButtons().forEach((b) => {
      const p = b.getAttribute('data-presence'), on = p === curPresence;
      b.setAttribute('aria-pressed', String(on));
      b.classList?.toggle?.('is-active', on);
      if (p === 'present') b.textContent = multi ? 'Mit gewählten Tags' : 'Nur mit diesem Tag';
      else if (p === 'missing') b.textContent = multi ? 'Noch nicht alle gewählten Tags' : 'Nur ohne dieses Tag';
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
    [['collection', 'collection'], ['category', 'category'], ['folder', 'folder'], ['profile_gap', 'profile-gap']].forEach(([v, k]) => tb(`target-${k}-wrap`)?.classList?.toggle?.('hidden', s !== v));
    tagsSec?.classList?.toggle?.('hidden', isGap);
    presenceWrap?.classList?.toggle?.('hidden', isGap);
    if (step1Title) step1Title.textContent = isGap ? '1. Welches Kinder-Profil prüfen?' : '1. Welches Tag (oder Profil) bearbeiten?';
    if (step2Title) step2Title.textContent = '2. Wo schauen?';
    if (isGap) updateGapHint();
  };
  const selIdsOf = (a) => (Array.isArray(a) ? a : []).filter((i) => i?.status === 'will_add' && i?.emby_id).map((i) => String(i.emby_id));
  const remIdsOf = (a) => (Array.isArray(a) ? a : []).filter((i) => Array.isArray(i?.tags_to_remove) && i.tags_to_remove.length > 0 && i?.emby_id).map((i) => String(i.emby_id));
  const syncAutoSelection = () => {
    if (mode !== 'preview' || !lastRes || selectionManual || !previewAutoSelect) return;
    selIds = new Set(lastRes.emby_available ? selIdsOf(filterBatchPreviewItems(lastRes.items || [], { ...flt, query: '' })) : []);
  };
  const syncPager = () => {
    if (!pagerBox) return;
    const { tot, ps, hm, isPaged, blockNum, n } = getPagerMeta();
    pagerBox.classList?.toggle?.('hidden', !isPaged);
    if (!isPaged) { clearPagerConfirm(); return; }
    if (pagerInfo) pagerInfo.textContent = n ? `Block ${blockNum} (Titel ${curOff + 1}–${curOff + n} von ${tot}) · Auswahl & Anwenden gelten jeweils für den aktuellen ${ps}er-Block.` : `Block ${blockNum} (0 von ${tot}) · Auswahl & Anwenden gelten jeweils für den aktuellen ${ps}er-Block.`;
    if (btnPrevPg) { btnPrevPg.disabled = busy || curOff <= 0; btnPrevPg.textContent = curOff > 0 ? `Vorheriger Block (${Math.max(0, curOff - ps) + 1}–${curOff})` : 'Vorheriger Block'; }
    if (btnNextPg) { btnNextPg.disabled = busy || !hm; btnNextPg.textContent = hm ? `Nächster Block (${curOff + ps + 1}–${Math.min(tot, curOff + ps * 2)})` : 'Nächster Block'; }
  };
  const getResultGenres = (res = lastRes) => {
    const gm = new Map(), items = Array.isArray(res?.items) ? res.items : [];
    [...(res?.summary?.available_genres || []), ...items.flatMap((i) => i?.genres || [])].forEach((g) => { const c = cln(g); if (c && !gm.has(c.toLowerCase())) gm.set(c.toLowerCase(), c); });
    return [...gm.values()];
  };
  const renderView = () => {
    if (mode !== 'preview' || !lastRes) return;
    const all = Array.isArray(lastRes.items) ? lastRes.items : [], vis = filterBatchPreviewItems(all, flt);
    const allowRem = isRemoveAllowed(lastRes);
    const allS = selIdsOf(all), visSet = new Set(selIdsOf(vis)), hid = [...selIds].filter((id) => !visSet.has(id)).length;
    const allR = allowRem ? remIdsOf(all) : [], visRemSet = new Set(allowRem ? remIdsOf(vis) : []), hidR = [...removeIds].filter((id) => !visRemSet.has(id)).length;
    const isF = vis.length < all.length || flt.status !== 'all' || flt.mediaType !== 'all' || flt.fsk !== 'all' || Boolean(cln(flt.query)) || flt.includeGenres.size > 0 || flt.excludeGenres.size > 0;
    const hiddenAlready = Number(lastRes.summary?.hidden_already_present || 0);
    const hiddenMissing = Number(lastRes.summary?.hidden_missing || 0);
    const { isPaged } = getPagerMeta();
    fltBox?.classList?.toggle?.('hidden', !all.length);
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
        b.addEventListener('click', () => { clearConfirms(); st === 'off' ? (flt.excludeGenres.delete(k), flt.includeGenres.add(k)) : st === 'include' ? (flt.includeGenres.delete(k), flt.excludeGenres.add(k)) : flt.excludeGenres.delete(k); syncAutoSelection(); renderView(); });
        fltGenBox.appendChild(b);
      });
    }
    if (selBar) {
      selBar.classList?.toggle?.('hidden', !allS.length && !allR.length);
      addActBox?.classList?.toggle?.('hidden', !allS.length);
      remActBox?.classList?.toggle?.('hidden', !allowRem || !allR.length);
      if (btnMarkRemVis) btnMarkRemVis.disabled = visRemSet.size === 0;
      if (btnClearRem) btnClearRem.disabled = removeIds.size === 0;
      if (selCnt) {
        const scopeBlk = isPaged ? ' im Block' : '';
        if (allS.length > 0 && removeIds.size === 0) {
          const parts = [];
          if (isF) parts.push(`${vis.length} von ${all.length} sichtbar`);
          if (hid > 0) parts.push(`${hid} ausgefiltert`);
          selCnt.textContent = selIds.size > 0
            ? `Geplant: +${selIds.size} von ${allS.length}${scopeBlk} zum Ergänzen gewählt${parts.length ? ` (${parts.join(' · ')})` : ''}`
            : `0 von ${allS.length}${scopeBlk} zum Ergänzen gewählt${parts.length ? ` (${parts.join(' · ')})` : ''}`;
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
    syncPager(); syncActionButtons();
    const multi = sel.length >= 2;
    const emptyText = all.length && !vis.length
      ? 'Keine Treffer für die Filter.'
      : (!all.length && hiddenMissing > 0
        ? (multi
          ? 'Kein Titel in diesem Bereich trägt alle gewählten Tags. Zum Hinzufügen unter ‚Welche Titel anzeigen?‘ auf „Noch nicht alle gewählten Tags“ oder „Alle“ umschalten und die Vorschau neu berechnen.'
          : 'Kein Titel in diesem Bereich trägt dieses Tag. Zum Hinzufügen unter ‚Welche Titel anzeigen?‘ auf „Nur ohne dieses Tag“ oder „Alle“ umschalten und die Vorschau neu berechnen.')
        : (!all.length && hiddenAlready > 0
          ? (multi
            ? `${hiddenAlready === 1 ? '1 Titel besitzt bereits alle gewählten Tags.' : `Alle ${hiddenAlready} Titel besitzen bereits alle gewählten Tags.`} Zur Anzeige unter ‚Welche Titel anzeigen?‘ auf „Mit gewählten Tags“ oder „Alle“ umschalten und die Vorschau neu berechnen.`
            : `${hiddenAlready === 1 ? '1 Titel besitzt dieses Tag bereits.' : `Alle ${hiddenAlready} Titel besitzen dieses Tag bereits.`} Zum Entfernen unter ‚Welche Titel anzeigen?‘ auf „Nur mit diesem Tag“ oder „Alle“ umschalten und die Vorschau neu berechnen.`)
          : 'Keine Filme oder Serien gefunden.'));
    renderTagsBatchPreview(listBox, { ...lastRes, items: vis }, d, {
      selectable: Boolean(lastRes.emby_available),
      selectedIds: selIds,
      removeIds,
      allowRemove: allowRem,
      emptyText,
      onToggle: (id, on) => { clearConfirms(); selectionManual = true; on ? selIds.add(id) : selIds.delete(id); renderView(); },
      onToggleRemove: (id, on) => { clearConfirms(); on ? removeIds.add(id) : removeIds.delete(id); renderView(); },
    });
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
  }

  const quickSaver = createQuickTagsSaver({ getQuickTags: () => quick, setQuickTags: (n) => { quick = normalizeTagsList(n); }, fetchImpl: fetchFn, onSaved: async ({ quick_tags }) => { onTagSettingsUpdated?.({ quick_tags }); renderTags(); ac.refresh(); } });
  const ensureEmby = (force = false) => {
    if (!fetchFn || (embyLoaded && !force)) return Promise.resolve(false);
    return fetchEmbyTagsCached(fetchFn, { force })
      .then((t) => { embyLoaded = true; embyTags = Array.isArray(t) ? t : []; renderEmbyTags(); return true; })
      .catch(() => { embyLoaded = true; embyTags = []; renderEmbyTags(); return false; });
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
    return openTagsManageDialog({ doc: d, triggerEl, tagProfiles: profs, quickTags: quick, embyActive, fetch: fetchFn, onSaved: ({ tag_profiles, quick_tags }) => { profs = Array.isArray(tag_profiles) ? tag_profiles.map((p) => ({ ...p })) : profs; quick = Array.isArray(quick_tags) ? normalizeTagsList(quick_tags) : quick; invalidateEmbyTagsCache(); embyLoaded = false; if (embyDetails?.open) ensureEmby(true); onTagSettingsUpdated?.({ tag_profiles: profs, quick_tags: quick }); inv(); renderTags(); ac.refresh(); } });
  }
  async function populate() {
    const c = await resolveCfg();
    const cats = (c?.sync_categories || []).filter((x) => x && (x.nas_sub || x.targets?.nas)).map((x) => [String(x.id ?? ''), `${x.name || x.nas_sub} (${x.targets?.nas || x.nas_sub})`]);
    fill(catSel, cats, 'Keine Kategorien'); fill(gapCatSel, [['', 'Alle Kategorien'], ...cats], 'Alle Kategorien');
    if (colSel && fetchFn) { try { const r = await fetchFn('/api/collections'), j = r?.ok ? await r.json() : {}; fill(colSel, (j?.collections || []).map((x) => [String(x.id || ''), `${x.name || x.id} (${(x.items || []).length})`]), 'Keine Sammlungen'); } catch (_) { fill(colSel, [], 'Ladefehler'); } }
    const mp = cln($('lib-tools-manual-path')?.value); if (fldIn && !cln(fldIn.value) && mp) fldIn.value = mp;
    renderTags();
  }
  async function runPreview({ offset = 0 } = {}) {
    if (busy || !fetchFn) return null;
    const scope = scSel?.value || 'all_categories', off = Number.isInteger(offset) && offset >= 0 ? offset : 0;
    let base;
    if (scope === 'profile_gap') {
      const pid = cln(gapProfSel?.value); if (!pid) { inv(); setErr('Bitte ein Kinder-Profil mit FSK-Grenze wählen.'); return null; }
      const cid = cln(gapCatSel?.value); base = { scope: 'profile_gap', profile_id: pid, ...(cid ? { category_id: cid } : {}) };
    } else {
      if (cln(freeIn?.value) && !addFree()) return null;
      const tags = normalizeTagsList(sel); if (!tags.length) { inv(); setErr('Mindestens ein Profil oder Tag wählen.'); return null; }
      if (scope === 'all_categories') {
        base = { scope: 'all_categories', tags };
      } else {
        const [k, v, lbl] = ({ collection: ['collection_id', cln(colSel?.value), 'Sammlung'], category: ['category_id', cln(catSel?.value), 'Kategorie'], folder: ['path', cln(fldIn?.value), 'Ordnerpfad'] })[scope] || ['path', '', 'Ordnerpfad'];
        if (!v) { inv(); setErr(`Bitte ${lbl} wählen.`); return null; }
        base = { scope, tags, [k]: v };
      }
    }
    const previewBody = { ...base };
    if (scope !== 'profile_gap') previewBody.presence_filter = curPresence;
    if (off > 0) previewBody.offset = off;
    setErr(''); setLimitInfo(''); clearPagerConfirm(); clearRemoveConfirm(); inv(off > 0); setBusy(true);
    try {
      const { r, j } = await post('/api/nas/tags-batch/preview', previewBody);
      if (!r?.ok || !j?.ok) { setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`); setLimitInfo(''); setCounts(j?.summary || null); renderTagsBatchPreview(listBox, j, d); return j; }
      curOff = Number.isInteger(j.summary?.offset) ? j.summary.offset : off;
      lastRes = j; lastPl = base; mode = 'preview'; selectionManual = false; removeIds = new Set();
      previewAutoSelect = scope === 'profile_gap' || curPresence === 'missing';
      clearPagerConfirm(); clearRemoveConfirm();
      setErr(j.emby_error || '');
      const { isPaged } = getPagerMeta();
      setLimitInfo(isPaged ? '' : (j.limit_warning || ''));
      setCounts(j.summary);
      if (scope === 'profile_gap' && off === 0) computeKidsExcludedGenres(getResultGenres(j)).forEach((g) => flt.excludeGenres.add(g.toLowerCase()));
      selIds = new Set(j.emby_available && previewAutoSelect ? selIdsOf(filterBatchPreviewItems(j.items || [], { ...flt, query: '' })) : []);
      renderView(); return j;
    } catch (e) { setErr(`Vorschau konnte nicht geladen werden: ${e?.message || e}`); setLimitInfo(''); return null; } finally { setBusy(false); }
  }
  async function executeApply() {
    if (!canApply() || !fetchFn) return null;
    const send = { ...lastPl };
    if (selIds.size > 0) send.emby_ids = [...selIds];
    if (removeIds.size > 0) send.remove_emby_ids = [...removeIds];
    setErr(''); setLimitInfo(''); clearPagerConfirm(); clearRemoveConfirm(); setBusy(true);
    try {
      const { r, j } = await post('/api/nas/tags-batch/apply', send);
      inv(); mode = 'apply';
      if (!r?.ok) { setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`); return j; }
      invalidateEmbyTagsCache(); embyLoaded = false;
      if (embyDetails?.open) ensureEmby(true);
      if (j.emby_error) setErr(j.emby_error);
      setCounts(j.summary); renderTagsBatchApplyReport(repBox, j, d); renderTagsBatchPreview(listBox, j, d); return j;
    } catch (e) { inv(); setErr(`Änderungen konnten nicht angewendet werden: ${e?.message || e}`); return null; } finally { setBusy(false); }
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
    else if (pendingPagerOffset !== null) dismissPagerConfirm({ restoreFocus: true });
    else close();
  };
  async function open({ triggerEl = null, initialScope = null, initialPath = null } = {}) {
    retFocus = triggerEl || d.activeElement || trg || null;
    if (initialScope && scSel) scSel.value = initialScope; if (initialPath && fldIn) fldIn.value = initialPath;
    inv(); setErr(''); ac.close();
    syncScope(); syncPresenceButtons(); modal.classList?.remove?.('hidden'); d.addEventListener?.('keydown', onKey, true);
    const activeScope = scSel?.value || 'all_categories';
    foc((activeScope === 'profile_gap' ? gapProfSel : freeIn) || scSel || $('close-modal-tags-batch-preview'));
    ensureEmby(false);
    await populate(); return ctrl;
  }
  function close({ restoreFocus = true } = {}) { if (!elOpen(d)) return; clearPagerConfirm(); clearRemoveConfirm(); ac.close(); d.removeEventListener?.('keydown', onKey, true); modal.classList?.add?.('hidden'); if (restoreFocus && retFocus) foc(retFocus); }
  trg?.addEventListener('click', () => open({ triggerEl: trg, initialScope: scSel?.value === 'profile_gap' ? 'all_categories' : null }));
  $('btn-tags-batch-card-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-card-manage')));
  $('btn-tags-batch-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-manage')));
  ['close-modal-tags-batch-preview', 'btn-tags-batch-cancel'].forEach((id) => $(id)?.addEventListener('click', () => close()));
  modal.addEventListener('click', (ev) => { if (ev?.target === modal) close(); });
  scSel?.addEventListener('change', () => { syncScope(); inv(); });
  [colSel, catSel].forEach((e) => e?.addEventListener('change', () => inv())); fldIn?.addEventListener('input', () => inv());
  getPresenceButtons().forEach((b) => b.addEventListener('click', () => setPresenceFilter(b.getAttribute('data-presence'))));
  embyDetails?.addEventListener('toggle', () => { if (embyDetails.open && !embyLoaded) ensureEmby(false); });
  $('btn-tags-batch-free-add')?.addEventListener('click', addFree);
  freeIn?.addEventListener('keydown', (ev) => ev?.key === 'Enter' && (ev.preventDefault?.(), addFree()));
  $('btn-tags-batch-browse')?.addEventListener('click', () => openFolderPicker?.(cln(fldIn?.value), (p) => p && fldIn && ((fldIn.value = p), inv())));
  prevBtn?.addEventListener('click', () => runPreview({ offset: 0 })); appBtn?.addEventListener('click', () => runApply());
  btnRemConfirmYes?.addEventListener('click', () => { if (pendingRemoveConfirm) executeApply(); });
  btnRemConfirmNo?.addEventListener('click', () => dismissRemoveConfirm({ restoreFocus: true }));
  $('btn-open-tags-family-check')?.addEventListener('click', () => open({ triggerEl: $('btn-open-tags-family-check'), initialScope: 'profile_gap' }));
  $('btn-tags-batch-gap-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-gap-manage')));
  gapProfSel?.addEventListener('change', () => { updateGapHint(); inv(); });
  gapCatSel?.addEventListener('change', () => inv());
  [[fltSt, 'status', 'change'], [fltMt, 'mediaType', 'change'], [fltFsk, 'fsk', 'change']].forEach(([el, k, ev]) => el?.addEventListener(ev, () => { clearConfirms(); flt[k] = el.value || 'all'; syncAutoSelection(); renderView(); }));
  fltQ?.addEventListener('input', () => { clearConfirms(); flt.query = fltQ.value || ''; renderView(); });
  $('btn-tags-batch-filter-reset')?.addEventListener('click', () => { clearConfirms(); resetFlt(); syncAutoSelection(); renderView(); });
  btnKidsPreset?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes) return;
    const kidsKeys = computeKidsExcludedGenres(getResultGenres()).map((g) => g.toLowerCase());
    if (!kidsKeys.length) return;
    clearConfirms();
    const allOn = kidsKeys.every((k) => flt.excludeGenres.has(k));
    kidsKeys.forEach((k) => { if (allOn) flt.excludeGenres.delete(k); else { flt.includeGenres.delete(k); flt.excludeGenres.add(k); } });
    syncAutoSelection(); renderView();
  });
  const keepOnlyVisible = () => {
    if (mode !== 'preview' || !lastRes) return;
    clearConfirms();
    const vis = filterBatchPreviewItems(lastRes.items || [], flt);
    const visAdd = new Set(selIdsOf(vis)), visRem = new Set(remIdsOf(vis));
    if (selIds.size > 0 || selectionManual) selectionManual = true;
    selIds = new Set([...selIds].filter((id) => visAdd.has(id)));
    removeIds = new Set([...removeIds].filter((id) => visRem.has(id)));
    renderView();
  };
  btnKeepVis?.addEventListener('click', keepOnlyVisible);
  [['select-visible', 'add'], ['deselect-visible', 'del'], ['select-only-visible', 'only']].forEach(([id, op]) => $(`btn-tags-batch-${id}`)?.addEventListener('click', () => {
    if (mode !== 'preview' || !lastRes) return;
    clearConfirms(); selectionManual = true;
    const visAdd = selIdsOf(filterBatchPreviewItems(lastRes.items || [], flt));
    if (op === 'only') selIds = new Set(visAdd);
    else visAdd.forEach((x) => (op === 'add' ? selIds.add(x) : selIds.delete(x)));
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
    const { ps, hm, blockNum } = getPagerMeta();
    if (busy || (dir < 0 ? curOff <= 0 : !hm)) return;
    clearRemoveConfirm();
    const nextOff = Math.max(0, curOff + dir * ps);
    if (selectionManual || removeIds.size > 0) {
      pendingPagerOffset = nextOff;
      lastPagerBtn = b;
      if (pagerConfirmText) {
        if (removeIds.size > 0 && selectionManual) pagerConfirmText.textContent = `Auswahl und Entfernen-Markierung in Block ${blockNum} gehen beim Blockwechsel verloren — trotzdem wechseln?`;
        else if (removeIds.size > 0) pagerConfirmText.textContent = `Entfernen-Markierung in Block ${blockNum} geht beim Blockwechsel verloren — trotzdem wechseln?`;
        else pagerConfirmText.textContent = `Manuelle Auswahl in Block ${blockNum} geht beim Blockwechsel verloren — trotzdem wechseln?`;
      }
      pagerConfirmBox?.classList?.remove?.('hidden');
      foc(btnPagerConfirmNo);
      return;
    }
    runPreview({ offset: nextOff });
  }));
  btnPagerConfirmYes?.addEventListener('click', () => { if (pendingPagerOffset === null) return; const target = pendingPagerOffset; clearPagerConfirm(); runPreview({ offset: target }); });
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

export default { initTagsBatchUI, openTagsBatchModal, closeTagsBatchModal, isTagsBatchModalOpen, renderTagsBatchPreview, renderTagsBatchApplyReport, filterBatchPreviewItems, KIDS_DEFAULT_EXCLUDED_GENRES, computeKidsExcludedGenres };
