import { renderTagSettingsUI, parseQuickTagInput, normalizeTagProfilesForSave, normalizeQuickTagsForSave, mergeImportedEmbyTagProfiles, fetchEmbyTagsCached, attachTagAutocomplete } from './tags_settings_ui.js?v=178';

const MAX_TAG_LEN = 60;
const VALID_FSK = new Set([0, 6, 12, 16, 18]);
const cleanText = (raw) => String(raw ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim();
const parseFsk = (raw) => {
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const num = Number(String(raw).trim());
  return Number.isInteger(num) && VALID_FSK.has(num) ? num : null;
};
const focusSafe = (el) => { try { el?.focus?.({ preventScroll: true }); } catch (_) { try { el?.focus?.(); } catch (__) {} } };

export const isTagsManageModalOpen = (doc = typeof document !== 'undefined' ? document : null) => {
  const el = doc?.getElementById?.('modal-tags-manage');
  return Boolean(el && !el.classList?.contains?.('hidden'));
};

const DIALOG_HTML = '<div class="mw-tags-manage-dialog" role="dialog" aria-modal="true" aria-labelledby="mw-tags-manage-title">'
  + '<div class="mw-tags-modal-header"><h3 id="mw-tags-manage-title" class="mw-tags-modal-title">Profile &amp; Favoriten-Tags verwalten</h3>'
  + '<button id="mw-tags-manage-close" type="button" class="close-modal mw-tags-modal-close" aria-label="Schließen">×</button></div>'
  + '<div class="mw-tags-modal-body">'
  + '<div id="mw-tags-manage-status" class="mw-tag-import-status hidden" role="status" aria-live="polite"></div>'
  + '<div class="mw-tags-modal-section"><div class="mw-tag-settings-header"><div class="mw-tags-modal-section-title">Kinder- &amp; Freigabe-Profile</div>'
  + '<div class="mw-tag-settings-header-actions"><button id="btn-tags-manage-emby-import" type="button" class="btn btn-secondary btn-sm hidden">Aus Emby übernehmen</button>'
  + '<button id="btn-tags-manage-profile-add" type="button" class="btn btn-secondary btn-sm">+ Profil hinzufügen</button></div></div>'
  + '<div id="tags-manage-profiles-list" class="mw-tag-profiles-list" aria-label="Kinder- und Freigabe-Profile"></div></div>'
  + '<div class="mw-tags-modal-section mw-quick-tags-section"><div class="mw-tags-modal-section-title">Favoriten-Tags (1-Klick-Knöpfe)</div>'
  + '<div class="mw-tag-settings-hint mw-tag-fav-hint">Häufig genutzte Tags erscheinen als 1-Klick-Knöpfe in den Tag-Dialogen.</div>'
  + '<div class="mw-quick-tags-input-row"><div class="mw-tag-ac-wrap"><input id="tags-manage-quick-input" type="text" class="mw-collections-form-input" placeholder="z. B. gast-ok, emilia-ab-14" autocomplete="off" maxlength="60" aria-label="Favoriten-Tag eingeben"><div id="tags-manage-quick-listbox" class="mw-tag-ac-list mw-tag-ac-list--up hidden" role="listbox" aria-label="Tag-Vorschläge"></div></div>'
  + '<button id="btn-tags-manage-quick-add" type="button" class="btn btn-secondary btn-sm">Hinzufügen</button></div>'
  + '<div id="tags-manage-quick-list" class="mw-quick-tags-list" aria-label="Favoriten-Tags (1-Klick-Knöpfe)"></div></div>'
  + '</div>'
  + '<div class="mw-tags-modal-footer"><button id="btn-tags-manage-cancel" type="button" class="btn btn-secondary btn-sm">Abbrechen</button>'
  + '<button id="btn-tags-manage-save" type="button" class="btn btn-primary btn-sm">Speichern</button></div></div>';

export function openTagsManageDialog({ doc = typeof document !== 'undefined' ? document : null, triggerEl = null, tagProfiles = [], quickTags = [], embyActive = false, fetch: fetchOpt = null, onSaved = null, onClose = null } = {}) {
  if (!doc?.body) return null;
  doc.getElementById('modal-tags-manage')?._closeTagsManage?.({ restoreFocus: false });
  const fetchFn = fetchOpt || (typeof window !== 'undefined' && typeof fetch === 'function' ? (...args) => fetch(...args) : null);
  const retFocus = triggerEl || doc.activeElement || null;
  const draft = {
    tag_profiles: Array.isArray(tagProfiles) ? tagProfiles.filter((item) => item && typeof item === 'object').map((item) => ({ id: String(item.id ?? '').trim(), name: String(item.name ?? ''), tag: String(item.tag ?? ''), max_fsk: parseFsk(item.max_fsk) })) : [],
    quick_tags: normalizeQuickTagsForSave(quickTags),
  };
  let saving = false, importing = false, closed = false, embyTags = [], embyLoaded = false;

  const overlay = doc.createElement('div');
  overlay.id = 'modal-tags-manage';
  overlay.className = 'mw-tags-manage-overlay';
  overlay.innerHTML = DIALOG_HTML;
  doc.body.appendChild(overlay);

  const byId = (id) => doc.getElementById(id);
  const dialog = overlay.querySelector('.mw-tags-manage-dialog');
  const statusBox = byId('mw-tags-manage-status'), importBtn = byId('btn-tags-manage-emby-import');
  const profList = byId('tags-manage-profiles-list'), quickIn = byId('tags-manage-quick-input'), quickLb = byId('tags-manage-quick-listbox'), saveBtn = byId('btn-tags-manage-save');
  importBtn?.classList?.toggle?.('hidden', !embyActive);
  const ensureEmby = (force = false) => (!fetchFn || (embyLoaded && !force)) ? Promise.resolve(false) : fetchEmbyTagsCached(fetchFn, { force }).then((t) => { embyLoaded = true; embyTags = t; return true; }).catch(() => false);

  const renderDraft = () => renderTagSettingsUI({ doc, getSettings: () => draft, profilesListId: 'tags-manage-profiles-list', quickListId: 'tags-manage-quick-list' });
  const showStatus = (summary, { hints = [], kind = 'info' } = {}) => {
    if (!statusBox) return;
    statusBox.innerHTML = '';
    statusBox.classList?.remove?.('hidden', 'is-success', 'is-warning', 'is-error', 'is-info');
    if (!summary) return void statusBox.classList?.add?.('hidden');
    statusBox.classList?.add?.(`is-${kind}`);
    statusBox.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    const summaryEl = doc.createElement('div');
    summaryEl.className = 'mw-tag-import-summary';
    summaryEl.textContent = String(summary);
    statusBox.appendChild(summaryEl);
    if (hints.length) {
      const listEl = doc.createElement('ul');
      listEl.className = 'mw-tag-import-hints';
      hints.forEach((hint) => { const li = doc.createElement('li'); li.textContent = String(hint); listEl.appendChild(li); });
      statusBox.appendChild(listEl);
    }
  };

  function addQuick() {
    const parsed = parseQuickTagInput(quickIn?.value);
    if (!parsed.length) return true;
    if (parsed.some((tag) => tag.length > MAX_TAG_LEN)) { showStatus(`Favoriten-Tags dürfen max. ${MAX_TAG_LEN} Zeichen lang sein.`, { kind: 'error' }); return false; }
    draft.quick_tags = normalizeQuickTagsForSave([...draft.quick_tags, ...parsed]);
    if (quickIn) quickIn.value = '';
    renderDraft();
    ac.close();
    return true;
  }

  async function runEmbyImport() {
    if (importing || !fetchFn) return;
    importing = true;
    if (importBtn) importBtn.disabled = true;
    showStatus('Lade Kinder-/Freigabe-Profile aus Emby…', { kind: 'info' });
    try {
      const resp = await fetchFn('/api/emby/user-tag-profiles', { method: 'GET' });
      const payload = await resp?.json?.().catch(() => null);
      if (!resp?.ok || !payload || payload.status === 'error') return void showStatus(payload?.error || payload?.message || `Abruf fehlgeschlagen (HTTP ${resp?.status ?? '?'}).`, { kind: 'error' });
      const merged = mergeImportedEmbyTagProfiles(draft.tag_profiles, payload.profiles);
      if (merged.addedCount > 0) { draft.tag_profiles = merged.profiles; renderDraft(); }
      showStatus(merged.summary, { hints: merged.hints, kind: merged.kind });
    } catch (err) {
      showStatus(err?.message || 'Netzwerkfehler beim Abruf der Emby-Profile.', { kind: 'error' });
    } finally {
      importing = false;
      if (importBtn) importBtn.disabled = false;
    }
  }

  async function saveChanges() {
    if (saving || closed) return false;
    if (cleanText(quickIn?.value) && !addQuick()) return false;
    const normProfiles = normalizeTagProfilesForSave(draft.tag_profiles);
    const normQuick = normalizeQuickTagsForSave(draft.quick_tags);
    if (normProfiles.some((item) => !item.name || !item.tag)) { showStatus('Jedes Profil benötigt Namen und Emby-Tag.', { kind: 'error' }); return false; }
    if (normProfiles.some((item) => item.name.length > MAX_TAG_LEN || item.tag.length > MAX_TAG_LEN)) { showStatus(`Max. ${MAX_TAG_LEN} Zeichen pro Feld.`, { kind: 'error' }); return false; }
    if (typeof fetchFn !== 'function') { showStatus('Speichern derzeit nicht verfügbar.', { kind: 'error' }); return false; }
    saving = true;
    if (saveBtn) saveBtn.disabled = true;
    showStatus('Speichere Profile & Favoriten-Tags…', { kind: 'info' });
    try {
      const resp = await fetchFn('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tag_profiles: normProfiles, quick_tags: normQuick }) });
      const payload = await resp?.json?.().catch(() => null);
      if (!resp?.ok) { showStatus(payload?.error || payload?.message || `Speichern fehlgeschlagen (HTTP ${resp?.status ?? '?'}).`, { kind: 'error' }); return false; }
      let savedProfiles = Array.isArray(payload?.tag_profiles) ? payload.tag_profiles : null;
      let savedQuick = Array.isArray(payload?.quick_tags) ? payload.quick_tags : null;
      if (!savedProfiles || !savedQuick) {
        try {
          const getResp = await fetchFn('/api/settings', { method: 'GET' });
          const full = getResp?.ok ? await getResp.json().catch(() => null) : null;
          if (!savedProfiles && Array.isArray(full?.tag_profiles)) savedProfiles = full.tag_profiles;
          if (!savedQuick && Array.isArray(full?.quick_tags)) savedQuick = full.quick_tags;
        } catch (_) {}
      }
      await onSaved?.({ tag_profiles: savedProfiles || normProfiles, quick_tags: savedQuick || normQuick });
      closeDialog({ restoreFocus: true, saved: true });
      return true;
    } catch (err) {
      showStatus(err?.message || 'Netzwerkfehler beim Speichern.', { kind: 'error' });
      return false;
    } finally {
      saving = false;
      if (!closed && saveBtn) saveBtn.disabled = false;
    }
  }

  const ac = attachTagAutocomplete({
    doc,
    inputEl: quickIn,
    listboxEl: quickLb,
    listboxId: 'tags-manage-quick-listbox',
    getSources: () => ({ embyTags, quickTags: draft.quick_tags, profileTags: draft.tag_profiles, selectedTags: draft.quick_tags }),
    onPick: () => { addQuick(); },
    onFocusLoad: () => ensureEmby(false),
  });

  function closeDialog({ restoreFocus = true, saved = false } = {}) {
    if (closed) return;
    closed = true;
    ac.destroy();
    doc.removeEventListener?.('keydown', onKey, true);
    if (overlay.parentNode?.removeChild) overlay.parentNode.removeChild(overlay);
    else if (overlay.remove) overlay.remove();
    else overlay.classList?.add?.('hidden');
    if (restoreFocus && retFocus) focusSafe(retFocus);
    onClose?.({ saved });
  }
  const onKey = (ev) => {
    if (ev?.key !== 'Escape') return;
    ev.preventDefault?.();
    ev.stopPropagation?.();
    ev.stopImmediatePropagation?.();
    if (ac.isOpen()) ac.close();
    else closeDialog();
  };

  importBtn?.addEventListener('click', runEmbyImport);
  byId('btn-tags-manage-profile-add')?.addEventListener('click', () => {
    draft.tag_profiles.push({ id: '', name: '', tag: '', max_fsk: null });
    renderDraft();
    const inputs = profList?.querySelectorAll?.('.mw-tag-profile-name-input');
    if (inputs?.length) focusSafe(inputs[inputs.length - 1]);
  });
  byId('btn-tags-manage-quick-add')?.addEventListener('click', addQuick);
  quickIn?.addEventListener('keydown', (ev) => { if (ev?.key === 'Enter') { ev.preventDefault?.(); addQuick(); } });
  byId('mw-tags-manage-close')?.addEventListener('click', () => closeDialog());
  byId('btn-tags-manage-cancel')?.addEventListener('click', () => closeDialog());
  saveBtn?.addEventListener('click', () => { saveChanges(); });
  overlay.addEventListener('click', (ev) => { if (ev?.target === overlay) closeDialog(); });

  overlay._closeTagsManage = closeDialog;
  renderDraft();
  doc.addEventListener?.('keydown', onKey, true);
  ensureEmby(false);
  focusSafe(overlay.querySelector?.('input, button') || byId('mw-tags-manage-close'));
  return { overlay, dialog, close: closeDialog, save: saveChanges, runEmbyImport, autocomplete: ac, getDraft: () => ({ tag_profiles: draft.tag_profiles.map((item) => ({ ...item })), quick_tags: draft.quick_tags.slice() }) };
}

export default { openTagsManageDialog, isTagsManageModalOpen };
