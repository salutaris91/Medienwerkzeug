const CTRL_RE = /[\x00-\x1f\x7f]/g, VALID_FSK = new Set([0, 6, 12, 16, 18]), MAX_LEN = 60;
const clean = (v) => String(v ?? "").replace(CTRL_RE, "").trim();

export function parseFskNumber(raw) {
  if (raw == null || raw === "" || typeof raw === "boolean") return null;
  if (typeof raw === "number") return Number.isInteger(raw) && VALID_FSK.has(raw) ? raw : null;
  const m = String(raw).trim().match(/\b(0|6|12|16|18)\b/);
  return m ? Number(m[1]) : null;
}

export function normalizeTagsList(raw) {
  const seen = new Set(), out = [];
  for (const x of (Array.isArray(raw) ? raw : (typeof raw === "string" ? raw.split(/[,;]/) : []))) {
    if (typeof x !== "string") continue;
    const c = clean(x);
    if (c && c.length <= MAX_LEN && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); out.push(c); }
  }
  return out;
}

export function evaluateTagProfilesForFsk(rawProfiles, rawFsk, selectedTags = []) {
  const fsk = parseFskNumber(rawFsk), missingFsk = fsk === null;
  const sel = new Set(normalizeTagsList(selectedTags).map((t) => t.toLowerCase())), items = [], seen = new Set();
  for (const p of (Array.isArray(rawProfiles) ? rawProfiles : [])) {
    if (!p || typeof p !== "object") continue;
    const tag = clean(p.tag);
    if (!tag || tag.length > MAX_LEN || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    const name = clean(p.name) || tag, maxFsk = parseFskNumber(p.max_fsk), selected = sel.has(tag.toLowerCase());
    const fits = !missingFsk && (maxFsk === null || fsk <= maxFsk), above = !missingFsk && !fits;
    items.push({
      id: clean(p.id), name, tag, maxFsk, selected, status: missingFsk ? "missing_fsk" : (fits ? "suggested" : "above_fsk"),
      suggested: fits, prebooked: above && selected,
      badgeText: missingFsk ? "" : (fits ? "✓ Vorschlag" : (selected ? "📌 Vorgemerkt" : `ℹ Über FSK ${maxFsk}`)),
      prebookHint: above ? `Vorgemerkt — aktuell über FSK ${maxFsk}, wird ab FSK ${fsk} sichtbar` : "",
    });
  }
  return { fsk, missingFsk, missingFskHint: missingFsk ? "Ohne FSK blockt Emby diesen Titel trotz Tag." : "", items };
}

export const formatTagsSummary = (tags, { emptyText = "Keine" } = {}) => `Tags: ${normalizeTagsList(tags).join(", ") || emptyText}`;
export const isTagsModalOpen = (doc = typeof document !== "undefined" ? document : null) => Boolean(doc?.getElementById?.("mw-tags-modal") && !doc.getElementById("mw-tags-modal").classList?.contains?.("hidden"));

function mk(doc, tag, o = {}, ch = []) {
  const el = doc.createElement(tag);
  if (o.id) el.id = o.id; if (o.cls) el.className = o.cls; if (o.type) el.type = o.type;
  if (o.text !== undefined) el.textContent = String(o.text);
  for (const [k, v] of Object.entries(o.attrs || {})) if (v != null) el.setAttribute(k, String(v));
  for (const c of ch) if (c) el.appendChild(c);
  return el;
}
const focusSafe = (el) => { try { el?.focus?.({ preventScroll: true }); } catch (_) { try { el?.focus?.(); } catch (__) {} } };
const mkChip = (doc, tag, onRm, cls, attrs = {}) => {
  const rm = mk(doc, "button", { type: "button", cls: "mw-quick-tag-chip-remove", text: "×", attrs: { "aria-label": `Tag ${tag} entfernen` } });
  rm.addEventListener("click", onRm);
  return mk(doc, "span", { cls, attrs }, [mk(doc, "span", { cls: "mw-quick-tag-chip-label", text: tag }), rm]);
};

export function openTagsModal({ doc = typeof document !== "undefined" ? document : null, triggerEl = null, selectedTags = [], fsk = "", tagProfiles = [], quickTags = [], onApply = null, onClose = null } = {}) {
  if (!doc?.body) return null;
  doc.getElementById("mw-tags-modal")?._closeTagsModal?.({ restoreFocus: false });
  const retFocus = triggerEl || doc.activeElement || null;
  let draft = normalizeTagsList(selectedTags);
  const normQuick = normalizeTagsList(quickTags);
  const has = (t) => draft.some((x) => x.toLowerCase() === t.toLowerCase());
  const setTag = (t, on) => {
    const c = clean(t); if (!c || c.length > MAX_LEN) return;
    const k = c.toLowerCase(), ex = has(c), add = on === undefined ? !ex : Boolean(on);
    if (add && !ex) draft.push(c); else if (!add && ex) draft = draft.filter((x) => x.toLowerCase() !== k);
  };

  const overlay = mk(doc, "div", { id: "mw-tags-modal", cls: "mw-tags-modal-overlay" });
  const closeBtn = mk(doc, "button", { id: "mw-tags-modal-close", type: "button", cls: "close-modal mw-tags-modal-close", text: "×", attrs: { "aria-label": "Schließen" } });
  const cancelBtn = mk(doc, "button", { id: "mw-tags-modal-cancel", type: "button", cls: "btn btn-secondary btn-sm", text: "Abbrechen" });
  const applyBtn = mk(doc, "button", { id: "mw-tags-modal-apply", type: "button", cls: "btn btn-primary btn-sm", text: "Übernehmen" });
  const pSec = mk(doc, "div", { id: "mw-tags-modal-profiles", cls: "mw-tags-modal-section" });
  const qSec = mk(doc, "div", { id: "mw-tags-modal-quick", cls: "mw-tags-modal-section" });
  const freeIn = mk(doc, "input", { id: "mw-tags-modal-free-input", type: "text", cls: "mw-wizard-input mw-tags-free-input", attrs: { placeholder: "Eigenes Tag eingeben…", "aria-label": "Eigenes Tag eingeben", maxlength: String(MAX_LEN) } });
  const freeAdd = mk(doc, "button", { id: "mw-tags-modal-free-add", type: "button", cls: "btn btn-secondary btn-sm", text: "Hinzufügen" });
  const freeErr = mk(doc, "div", { id: "mw-tags-modal-free-error", cls: "mw-tags-modal-error hidden", attrs: { role: "alert" } });
  const customChips = mk(doc, "div", { id: "mw-tags-modal-custom-chips", cls: "mw-tags-custom-chips" });
  const ev0 = evaluateTagProfilesForFsk(tagProfiles, fsk, draft);
  const dialog = mk(doc, "div", { cls: "mw-tags-modal-dialog", attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "mw-tags-modal-title" } }, [
    mk(doc, "div", { cls: "mw-tags-modal-header" }, [mk(doc, "h3", { id: "mw-tags-modal-title", cls: "mw-tags-modal-title", text: "Tags & Freigaben wählen" }), closeBtn]),
    mk(doc, "div", { cls: "mw-tags-modal-body" }, [
      ev0.missingFsk ? mk(doc, "div", { id: "mw-tags-modal-fsk-warning", cls: "mw-tag-import-status is-warning mw-tags-modal-fsk-warning", attrs: { role: "status" }, text: `⚠ ${ev0.missingFskHint}` }) : null,
      pSec, qSec,
      mk(doc, "div", { cls: "mw-tags-modal-section" }, [mk(doc, "div", { cls: "mw-tags-modal-section-title", text: "Eigenes Tag hinzufügen" }), mk(doc, "div", { cls: "mw-tags-free-row" }, [freeIn, freeAdd]), freeErr, customChips]),
    ]),
    mk(doc, "div", { cls: "mw-tags-modal-footer" }, [cancelBtn, applyBtn]),
  ]);
  overlay.appendChild(dialog);

  function renderLists() {
    const ev = evaluateTagProfilesForFsk(tagProfiles, fsk, draft);
    const pKeys = new Set(ev.items.map((p) => p.tag.toLowerCase())), qKeys = new Set(normQuick.map((t) => t.toLowerCase()));
    pSec.innerHTML = ""; pSec.appendChild(mk(doc, "div", { cls: "mw-tags-modal-section-title", text: "Kinder- & Freigabe-Profile" }));
    if (!ev.items.length) pSec.appendChild(mk(doc, "div", { cls: "mw-tag-settings-empty", text: "Keine Kinder-/Freigabe-Profile hinterlegt." }));
    for (const it of ev.items) {
      const cb = mk(doc, "input", { type: "checkbox", cls: "mw-tags-profile-checkbox", attrs: { "data-profile-tag": it.tag, "aria-label": `${it.name} (${it.tag})` } });
      cb.checked = it.selected; cb.addEventListener("change", () => { setTag(it.tag, cb.checked); renderLists(); });
      const badge = it.badgeText ? mk(doc, "span", { cls: `mw-tags-status-badge ${it.suggested ? "is-suggested" : (it.prebooked ? "is-prebooked" : "is-above-fsk")}`, text: it.badgeText }) : null;
      const row = mk(doc, "label", { cls: "mw-tags-profile-toggle" }, [cb, mk(doc, "span", { cls: "mw-tags-profile-name", text: it.name }), mk(doc, "span", { cls: "mw-tags-profile-tag-code", text: it.tag }), mk(doc, "span", { cls: "mw-tags-profile-fsk", text: it.maxFsk !== null ? `FSK ${it.maxFsk}` : "ohne Grenze" }), badge]);
      const note = it.status === "above_fsk" && it.selected ? mk(doc, "div", { cls: "mw-tags-prebook-note", attrs: { role: "status", "data-prebook-tag": it.tag }, text: `📌 ${it.prebookHint}` }) : null;
      pSec.appendChild(mk(doc, "div", { cls: `mw-tags-profile-item${it.suggested ? " is-suggested" : ""}${it.prebooked ? " is-prebooked" : ""}`, attrs: { "data-profile-tag": it.tag } }, [row, note]));
    }
    qSec.innerHTML = ""; qSec.classList?.toggle?.("hidden", !normQuick.length);
    if (normQuick.length) {
      qSec.appendChild(mk(doc, "div", { cls: "mw-tags-modal-section-title", text: "Schnell-Tags" }));
      qSec.appendChild(mk(doc, "div", { cls: "mw-tags-quick-list" }, normQuick.map((qt) => {
        const on = has(qt), b = mk(doc, "button", { type: "button", cls: `mw-tags-quick-btn${on ? " is-active" : ""}`, text: `${on ? "✓" : "+"} ${qt}`, attrs: { "aria-pressed": String(on), "data-quick-tag": qt } });
        b.addEventListener("click", () => { setTag(qt); renderLists(); }); return b;
      })));
    }
    customChips.innerHTML = "";
    for (const tag of draft.filter((t) => !pKeys.has(t.toLowerCase()) && !qKeys.has(t.toLowerCase()))) {
      customChips.appendChild(mkChip(doc, tag, () => { setTag(tag, false); renderLists(); }, "mw-quick-tag-chip", { "data-custom-tag": tag }));
    }
  }

  function addFree() {
    const parts = String(freeIn.value || "").split(/[,;]/).map(clean).filter(Boolean);
    freeErr.textContent = ""; freeErr.classList?.add?.("hidden");
    if (!parts.length) return;
    if (parts.some((p) => p.length > MAX_LEN)) { freeErr.textContent = `Max. ${MAX_LEN} Zeichen.`; freeErr.classList?.remove?.("hidden"); return; }
    parts.forEach((p) => setTag(p, true)); freeIn.value = ""; renderLists();
  }

  let closed = false;
  function closeModal({ restoreFocus = true, applied = false } = {}) {
    if (closed) return; closed = true;
    doc.removeEventListener?.("keydown", onKey, true);
    if (overlay.parentNode?.removeChild) overlay.parentNode.removeChild(overlay);
    else if (overlay.remove) overlay.remove(); else overlay.classList?.add?.("hidden");
    if (restoreFocus && retFocus) focusSafe(retFocus);
    onClose?.({ applied });
  }
  const onKey = (ev) => { if (ev?.key === "Escape") { ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); closeModal(); } };

  freeAdd.addEventListener("click", addFree);
  freeIn.addEventListener("keydown", (ev) => { if (ev?.key === "Enter") { ev.preventDefault?.(); addFree(); } });
  closeBtn.addEventListener("click", () => closeModal()); cancelBtn.addEventListener("click", () => closeModal());
  applyBtn.addEventListener("click", () => { if (clean(freeIn.value)) addFree(); if (!freeErr.classList?.contains?.("hidden")) return; const out = normalizeTagsList(draft); closeModal({ restoreFocus: true, applied: true }); onApply?.(out); });
  overlay.addEventListener("click", (ev) => { if (ev?.target === overlay) closeModal(); });

  overlay._closeTagsModal = closeModal; renderLists(); doc.body.appendChild(overlay); doc.addEventListener?.("keydown", onKey, true);
  focusSafe(overlay.querySelector?.("input, button") || closeBtn);
  return { overlay, dialog, close: closeModal, getDraftTags: () => draft.slice() };
}

export function renderTagsInlineBar(container, options = {}) {
  const doc = container?.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (!container || !doc) return null;
  const idPrefix = String(options.idPrefix || "mw-tags").trim() || "mw-tags";
  const { onChange = null, getFsk = () => "", getTagConfig = null, fetch: fetchFn = null } = options;
  container._tagsInlineBar?.destroy?.(); container.innerHTML = "";
  let selected = normalizeTagsList(options.initialTags || []), activeModal = null, lazyCfg = null;

  const chipsEl = mk(doc, "div", { id: `${idPrefix}-tags-chips`, cls: "mw-tags-inline-chips", attrs: { role: "list", "aria-label": "Ausgewählte Tags" } });
  const openBtn = mk(doc, "button", { id: `${idPrefix}-tags-open-btn`, type: "button", cls: "btn btn-secondary btn-xs mw-tags-open-btn", text: "+ Tags wählen…" });
  const root = mk(doc, "div", { cls: "mw-tags-inline-bar", attrs: { "data-tags-bar": idPrefix } }, [mk(doc, "span", { cls: "mw-tags-inline-label", text: "Tags & Freigaben" }), chipsEl, openBtn]);
  container.appendChild(root);

  function renderChips() {
    chipsEl.innerHTML = "";
    if (!selected.length) { chipsEl.appendChild(mk(doc, "span", { cls: "mw-tags-inline-empty", text: "Keine Tags gewählt" })); return; }
    for (const tag of selected) {
      chipsEl.appendChild(mkChip(doc, tag, () => { selected = selected.filter((t) => t.toLowerCase() !== tag.toLowerCase()); renderChips(); onChange?.(selected.slice(), { reason: "remove" }); }, "mw-quick-tag-chip mw-tags-inline-chip", { role: "listitem", "data-tag": tag }));
    }
  }

  async function resolveConfig() {
    const src = (typeof getTagConfig === "function" ? getTagConfig() : null) || (typeof globalThis !== "undefined" ? globalThis.currentSettings : null);
    if (src && (Array.isArray(src.tag_profiles) || Array.isArray(src.quick_tags))) return { tag_profiles: src.tag_profiles || [], quick_tags: src.quick_tags || [] };
    if (lazyCfg) return lazyCfg;
    if (typeof fetchFn === "function") { try { const r = await fetchFn("/api/settings"); if (r?.ok) { const d = await r.json(); return (lazyCfg = { tag_profiles: d?.tag_profiles || [], quick_tags: d?.quick_tags || [] }); } } catch (_) {} }
    return { tag_profiles: [], quick_tags: [] };
  }

  async function openModal() {
    const cfg = await resolveConfig();
    activeModal = openTagsModal({ doc, triggerEl: openBtn, selectedTags: selected, fsk: getFsk(), tagProfiles: cfg.tag_profiles, quickTags: cfg.quick_tags, onApply: (n) => { selected = normalizeTagsList(n); renderChips(); onChange?.(selected.slice(), { reason: "modal" }); }, onClose: () => { activeModal = null; } });
    return activeModal;
  }

  openBtn.addEventListener("click", () => { openModal(); }); renderChips();
  const ctrl = { root, openBtn, chipsEl, getSelected: () => selected.slice(), setSelected: (n, { silent = false, reason = "set" } = {}) => { selected = normalizeTagsList(n); renderChips(); if (!silent) onChange?.(selected.slice(), { reason }); return selected.slice(); }, clear: ({ silent = false } = {}) => ctrl.setSelected([], { silent, reason: "clear" }), openModal, refresh: renderChips, destroy: () => { activeModal?.close?.({ restoreFocus: false }); activeModal = null; } };
  container._tagsInlineBar = ctrl;
  return ctrl;
}

export default { parseFskNumber, normalizeTagsList, evaluateTagProfilesForFsk, formatTagsSummary, isTagsModalOpen, openTagsModal, renderTagsInlineBar };
