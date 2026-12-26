import { normalizeTagsList, fetchEmbyTagsCached, invalidateEmbyTagsCache, attachTagAutocomplete, createQuickTagsSaver } from './tags_modal_ui.js?v=163';
import { openTagsManageDialog, isTagsManageModalOpen } from './tags_manage_ui.js?v=163';

const MAX = 60, cln = (v) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim();
const foc = (e) => { try { e?.focus?.({ preventScroll: true }); } catch (_) { try { e?.focus?.(); } catch (__) {} } };
const ST = { will_add: ['Wird ergänzt', 'is-will-add'], already_present: ['Bereits vorhanden', 'is-already'], not_in_emby: ['Nicht in Emby', 'is-missing'], error: ['Fehler', 'is-error'], applied: ['Bestätigt', 'is-applied'], applied_nfo_warning: ['Emby OK · NFO-Hinweis', 'is-warning'] };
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

export function renderTagsBatchPreview(box, data, d = D()) {
  if (!box || !d) return;
  box.innerHTML = '';
  const items = Array.isArray(data?.items) ? data.items : [];
  if (!items.length) return void box.appendChild(mk(d, 'div', { cls: 'mw-tb-empty', text: 'Keine Filme oder Serien gefunden.' }));
  box.appendChild(mk(d, 'ul', { cls: 'mw-tb-ul', attrs: { role: 'list' } }, items.map((it) => {
    const [lbl, cls] = ST[it.status] || [String(it.status || '?'), 'is-info'];
    const tTxt = /applied/.test(it.status || '') ? (it.added_tags?.length ? `Ergänzt: ${it.added_tags.join(', ')}` : '') : (it.tags_to_add?.length ? `Neu: +${it.tags_to_add.join(', ')}` : '');
    const nfo = it.nfo_status === 'synced' ? 'tvshow.nfo gespiegelt.' : (it.nfo_status === 'emby_managed' ? 'movie.nfo speichert Emby.' : '');
    return mk(d, 'li', { cls: `mw-tb-li ${cls}`, attrs: { 'data-item-status': it.status || '', 'data-media-type': it.media_type || 'movie' } }, [
      mk(d, 'div', { cls: 'mw-tb-ih' }, [
        mk(d, 'div', { cls: 'mw-tb-wrap' }, [mk(d, 'span', { cls: 'mw-tb-pill', text: it.media_type === 'tvshow' ? 'Serie' : 'Film' }), mk(d, 'strong', { cls: 'mw-tb-it', text: it.title || 'Unbenannt' }), mk(d, 'span', { cls: 'mw-tb-pill', text: it.fsk != null ? `FSK ${it.fsk}` : 'Ohne FSK' })]),
        mk(d, 'span', { cls: `mw-tb-badge ${cls}` }, [mk(d, 'span', { cls: 'sr-only', text: 'Status: ' }), mk(d, 'span', { text: lbl })]),
      ]),
      tTxt && mk(d, 'div', { cls: 'mw-tb-tags', text: tTxt }), nfo && mk(d, 'div', { cls: 'mw-tb-mut', text: nfo }),
      it.error && mk(d, 'div', { cls: 'mw-tb-note mw-tb-err', attrs: { role: 'alert' }, text: it.error }),
      ...(it.hints || []).map((h) => mk(d, 'div', { cls: 'mw-tb-mut', text: h })),
    ]);
  })));
}

export function renderTagsBatchApplyReport(box, data, d = D()) {
  if (!box || !d) return;
  box.innerHTML = '';
  if (!data) return void box.classList?.add?.('hidden');
  const s = data.summary || {}, fl = Array.isArray(data.failed_items) ? data.failed_items : [];
  const w = !data.ok || fl.length > 0 || (s.error || 0) > 0 || (s.applied_nfo_warning || 0) > 0;
  box.className = `mw-tb-note mw-tb-rep ${w ? 'is-warning' : ''}`;
  box.setAttribute('role', w ? 'alert' : 'status'); box.classList?.remove?.('hidden');
  box.appendChild(mk(d, 'div', { text: `Ergebnis: ${s.applied || 0} ok, ${s.applied_nfo_warning || 0} NFO-Hinweis, ${s.already_present || 0} vorh., ${s.not_in_emby || 0} nicht in Emby, ${s.error || 0} Fehler.` }));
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
  const [scSel, colSel, catSel, fldIn, profList, qList, freeIn, freeLb, remCb, cChips, selSum, errBox, loader, repBox, listBox] = ['scope-select', 'collection-select', 'category-select', 'folder-input', 'profiles-list', 'quick-list', 'free-input', 'free-listbox', 'remember-quick', 'custom-chips', 'selected-summary', 'error-inline', 'loader', 'report', 'list'].map(tb);
  let sel = [], profs = [], quick = [], embyTags = [], embyLoaded = false, embyActive = false, lastPl = null, retFocus = null, busy = false;

  const has = (t) => sel.some((x) => x.toLowerCase() === t.toLowerCase());
  const setTag = (t, on) => { const c = cln(t); if (!c || c.length > MAX) return; const ex = has(c), add = on === undefined ? !ex : Boolean(on); if (add && !ex) sel.push(c); else if (!add && ex) sel = sel.filter((x) => x.toLowerCase() !== c.toLowerCase()); };
  const setErr = (m) => { if (errBox) { const t = String(m || '').trim(); errBox.textContent = t; errBox.classList?.toggle?.('hidden', !t); } };
  const setBusy = (on) => { busy = Boolean(on); loader?.classList?.toggle?.('hidden', !busy); if (prevBtn) prevBtn.disabled = busy; if (appBtn) appBtn.disabled = busy || !lastPl; };
  const inv = () => { lastPl = null; if (appBtn) appBtn.disabled = true; repBox?.classList?.add?.('hidden'); };
  const syncScope = () => { const s = scSel?.value || 'collection'; ['collection', 'category', 'folder'].forEach((k) => tb(`target-${k}-wrap`)?.classList?.toggle?.('hidden', s !== k)); };
  const setCounts = (s = {}) => [['will-add', `Werden ergänzt: ${s?.will_add ?? s?.applied ?? 0}`], ['already', `Bereits vorhanden: ${s?.already_present ?? 0}`], ['not-in-emby', `Nicht in Emby: ${s?.not_in_emby ?? 0}`], ['error', `Fehler: ${(s?.error ?? 0) + (s?.applied_nfo_warning ?? 0)}`]].forEach(([k, v]) => { const e = tb(`count-${k}`); if (e) e.textContent = v; });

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
    if (qList) {
      qList.innerHTML = ''; qList.classList?.toggle?.('hidden', !quick.length);
      quick.forEach((qt) => { const on = has(qt), b = mk(d, 'button', { type: 'button', cls: `mw-tags-quick-btn${on ? ' is-active' : ''}`, text: `${on ? '✓' : '+'} ${qt}`, attrs: { 'aria-pressed': String(on) } }); b.addEventListener('click', () => { setTag(qt); inv(); renderTags(); }); qList.appendChild(b); });
    }
    if (cChips) {
      cChips.innerHTML = '';
      sel.filter((t) => !pK.has(t.toLowerCase()) && !qK.has(t.toLowerCase())).forEach((tag) => { const rm = mk(d, 'button', { type: 'button', cls: 'mw-quick-tag-chip-remove', text: '×', attrs: { 'aria-label': `Tag ${tag} entfernen` } }); rm.addEventListener('click', () => { setTag(tag, false); inv(); renderTags(); }); cChips.appendChild(mk(d, 'span', { cls: 'mw-quick-tag-chip' }, [mk(d, 'span', { cls: 'mw-quick-tag-chip-label', text: tag }), rm])); });
    }
    if (selSum) selSum.textContent = sel.length ? `Gewählte Tags: ${sel.join(', ')}` : 'Noch keine Tags ausgewählt.';
  }

  const quickSaver = createQuickTagsSaver({ getQuickTags: () => quick, setQuickTags: (n) => { quick = normalizeTagsList(n); }, fetchImpl: fetchFn, onSaved: async ({ quick_tags }) => { onTagSettingsUpdated?.({ quick_tags }); renderTags(); ac.refresh(); } });
  const ensureEmby = (force = false) => (!fetchFn || (embyLoaded && !force)) ? Promise.resolve(false) : fetchEmbyTagsCached(fetchFn, { force }).then((t) => { embyLoaded = true; embyTags = t; return true; }).catch(() => false);
  const addFree = () => {
    const pts = String(freeIn?.value || '').split(/[,;]/).map(cln).filter(Boolean);
    if (!pts.length) return true;
    if (pts.some((p) => p.length > MAX)) { setErr(`Max. ${MAX} Zeichen.`); return false; }
    setErr(''); pts.forEach((p) => setTag(p, true)); if (freeIn) freeIn.value = ''; inv(); renderTags(); ac.close();
    if (remCb?.checked) quickSaver.enqueue(pts).then(() => { if (remCb && !quickSaver.isPending()) remCb.checked = false; }).catch((e) => setErr(e?.message || 'Schnell-Tag konnte nicht gespeichert werden (Tag bleibt gewählt).'));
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
    return openTagsManageDialog({ doc: d, triggerEl, tagProfiles: profs, quickTags: quick, embyActive, fetch: fetchFn, onSaved: ({ tag_profiles, quick_tags }) => { profs = Array.isArray(tag_profiles) ? tag_profiles.map((p) => ({ ...p })) : profs; quick = Array.isArray(quick_tags) ? normalizeTagsList(quick_tags) : quick; invalidateEmbyTagsCache(); embyLoaded = false; onTagSettingsUpdated?.({ tag_profiles: profs, quick_tags: quick }); renderTags(); ac.refresh(); } });
  }
  async function populate() {
    const c = await resolveCfg();
    fill(catSel, (c?.sync_categories || []).filter((x) => x && (x.nas_sub || x.targets?.nas)).map((x) => [String(x.id ?? ''), `${x.name || x.nas_sub} (${x.targets?.nas || x.nas_sub})`]), 'Keine Kategorien');
    if (colSel && fetchFn) { try { const r = await fetchFn('/api/collections'), j = r?.ok ? await r.json() : {}; fill(colSel, (j?.collections || []).map((x) => [String(x.id || ''), `${x.name || x.id} (${(x.items || []).length})`]), 'Keine Sammlungen'); } catch (_) { fill(colSel, [], 'Ladefehler'); } }
    const mp = cln($('lib-tools-manual-path')?.value); if (fldIn && !cln(fldIn.value) && mp) fldIn.value = mp;
    renderTags();
  }
  async function runPreview() {
    if (busy || !fetchFn) return null;
    if (cln(freeIn?.value) && !addFree()) return null;
    const scope = scSel?.value || 'collection', tags = normalizeTagsList(sel);
    if (!tags.length) { inv(); setErr('Mindestens ein Profil oder Tag wählen.'); return null; }
    const [k, v, lbl] = ({ collection: ['collection_id', cln(colSel?.value), 'Sammlung'], category: ['category_id', cln(catSel?.value), 'Kategorie'], folder: ['path', cln(fldIn?.value), 'Ordnerpfad'] })[scope] || ['path', '', 'Ordnerpfad'];
    if (!v) { inv(); setErr(`Bitte ${lbl} wählen.`); return null; }
    const pl = { scope, tags, [k]: v }; setErr(''); inv(); setBusy(true);
    try {
      const { r, j } = await post('/api/nas/tags-batch/preview', pl);
      if (!r?.ok || !j?.ok) { setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`); setCounts(j?.summary); renderTagsBatchPreview(listBox, j, d); return j; }
      setErr([j.emby_error, j.limit_warning].filter(Boolean).join(' · ')); setCounts(j.summary); renderTagsBatchPreview(listBox, j, d);
      lastPl = (j.emby_available && (j.summary?.will_add || 0) > 0) ? pl : null; return j;
    } catch (e) { setErr(`Vorschau: ${e?.message || e}`); return null; } finally { setBusy(false); }
  }
  async function runApply() {
    if (busy || !fetchFn || !lastPl) return null;
    const send = { ...lastPl }; setErr(''); setBusy(true);
    try {
      const { r, j } = await post('/api/nas/tags-batch/apply', send); lastPl = null;
      if (!r?.ok) { setErr(j?.error || j?.message || `HTTP ${r?.status || '?'}`); return j; }
      if (j.emby_error) setErr(j.emby_error);
      setCounts(j.summary); renderTagsBatchApplyReport(repBox, j, d); renderTagsBatchPreview(listBox, j, d); return j;
    } catch (e) { lastPl = null; setErr(`Stapel: ${e?.message || e}`); return null; } finally { setBusy(false); }
  }
  const onKey = (ev) => { if (ev?.key !== 'Escape' || !elOpen(d) || isTagsManageModalOpen(d)) return; ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); if (ac.isOpen()) ac.close(); else close(); };
  async function open({ triggerEl = null, initialScope = null, initialPath = null } = {}) {
    retFocus = triggerEl || d.activeElement || trg || null;
    if (initialScope && scSel) scSel.value = initialScope; if (initialPath && fldIn) fldIn.value = initialPath;
    inv(); setErr(''); setCounts(); ac.close();
    if (listBox) { listBox.innerHTML = ''; listBox.appendChild(mk(d, 'div', { cls: 'mw-tb-empty', text: 'Bereich & Tags wählen und „Vorschau berechnen“ klicken.' })); }
    syncScope(); modal.classList?.remove?.('hidden'); d.addEventListener?.('keydown', onKey, true); foc(scSel || $('close-modal-tags-batch-preview'));
    await populate(); return ctrl;
  }
  function close({ restoreFocus = true } = {}) { if (!elOpen(d)) return; ac.close(); d.removeEventListener?.('keydown', onKey, true); modal.classList?.add?.('hidden'); if (restoreFocus && retFocus) foc(retFocus); }
  trg?.addEventListener('click', () => open({ triggerEl: trg }));
  $('btn-tags-batch-card-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-card-manage')));
  $('btn-tags-batch-manage')?.addEventListener('click', () => openManage($('btn-tags-batch-manage')));
  ['close-modal-tags-batch-preview', 'btn-tags-batch-cancel'].forEach((id) => $(id)?.addEventListener('click', () => close()));
  modal.addEventListener('click', (ev) => { if (ev?.target === modal) close(); });
  scSel?.addEventListener('change', () => { syncScope(); inv(); });
  [colSel, catSel].forEach((e) => e?.addEventListener('change', inv)); fldIn?.addEventListener('input', inv);
  $('btn-tags-batch-free-add')?.addEventListener('click', addFree);
  freeIn?.addEventListener('keydown', (ev) => ev?.key === 'Enter' && (ev.preventDefault?.(), addFree()));
  $('btn-tags-batch-browse')?.addEventListener('click', () => openFolderPicker?.(cln(fldIn?.value), (p) => p && fldIn && ((fldIn.value = p), inv())));
  prevBtn?.addEventListener('click', runPreview); appBtn?.addEventListener('click', runApply);
  const ctrl = { open, close, runPreview, runApply, openManage, autocomplete: ac, invalidatePreview: inv, getSelectedTags: () => sel.slice(), setSelectedTags: (t) => { sel = normalizeTagsList(t); inv(); renderTags(); } };
  return (modal._tagsBatchCtrl = activeCtrl = ctrl);
}

export default { initTagsBatchUI, openTagsBatchModal, closeTagsBatchModal, isTagsBatchModalOpen, renderTagsBatchPreview, renderTagsBatchApplyReport };
