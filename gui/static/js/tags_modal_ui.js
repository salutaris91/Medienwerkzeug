import { openTagsManageDialog, isTagsManageModalOpen } from './tags_manage_ui.js?v=163';

const CTRL_RE = /[\x00-\x1f\x7f]/g, VALID_FSK = new Set([0, 6, 12, 16, 18]), MAX_LEN = 60, EMBY_TTL_MS = 60000, MAX_SUG = 30;
const clean = (v) => String(v ?? "").replace(CTRL_RE, "").trim();
const browserFetch = () => (typeof window !== "undefined" && typeof fetch === "function" ? (...a) => fetch(...a) : null);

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

export function filterTagSuggestions(query, { embyTags = [], quickTags = [], profileTags = [], selectedTags = [], limit = MAX_SUG } = {}) {
  const cap = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : MAX_SUG;
  if (!cap) return [];
  const sel = new Set(normalizeTagsList(selectedTags).map((t) => t.toLowerCase())), seen = new Set(), all = [];
  for (const pool of [profileTags, quickTags, embyTags]) for (const r of (Array.isArray(pool) ? pool : [])) {
    const c = clean(typeof r === "string" ? r : r?.tag);
    if (c && c.length <= MAX_LEN && !sel.has(c.toLowerCase()) && !seen.has(c.toLowerCase())) { seen.add(c.toLowerCase()); all.push(c); }
  }
  const q = clean(query).toLowerCase();
  if (!q) return all.slice(0, cap);
  const pre = [], sub = [];
  for (const t of all) { const l = t.toLowerCase(); if (l.startsWith(q)) pre.push(t); else if (l.includes(q)) sub.push(t); }
  return pre.concat(sub).slice(0, cap);
}
const embyCache = { tags: [], exp: 0, inflight: null, gen: 0 };
export function invalidateEmbyTagsCache() { embyCache.tags = []; embyCache.exp = 0; embyCache.inflight = null; embyCache.gen += 1; }
export async function fetchEmbyTagsCached(fetchFn, { force = false, now = () => Date.now() } = {}) {
  const ts = typeof now === "function" ? now() : Date.now();
  if (!force && embyCache.exp > ts) return embyCache.tags.slice();
  if (!force && embyCache.inflight) return embyCache.inflight;
  const req = typeof fetchFn === "function" ? fetchFn : browserFetch();
  if (!req) return [];
  const gen = embyCache.gen;
  const p = (async () => {
    try {
      const r = await req("/api/emby/tags", { method: "GET" });
      if (!r?.ok) return [];
      const d = await r.json().catch(() => null), tags = normalizeTagsList(d?.emby_available === false ? [] : (Array.isArray(d?.tags) ? d.tags : []));
      if (embyCache.gen === gen) { embyCache.tags = tags; embyCache.exp = (typeof now === "function" ? now() : Date.now()) + EMBY_TTL_MS; }
      return tags.slice();
    } catch (_) { return []; } finally { if (embyCache.inflight === p) embyCache.inflight = null; }
  })();
  return (embyCache.inflight = p);
}
export function createQuickTagsSaver({ getQuickTags, setQuickTags, fetchImpl, onSaved } = {}) {
  let chain = Promise.resolve(), pending = 0, failed = false, gate = null;
  function enqueue(newTags) {
    const add = normalizeTagsList(newTags);
    if (!add.length) return Promise.resolve({ ok: true, quick_tags: normalizeTagsList(getQuickTags?.() || []) });
    if (!pending) failed = false;
    pending += 1;
    const next = chain.catch(() => {}).then(async () => {
      if (typeof fetchImpl !== "function") throw new Error("Schnell-Tag speichern nicht verfügbar.");
      const merged = normalizeTagsList([...(getQuickTags?.() || []), ...add]);
      const r = await fetchImpl("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ quick_tags: merged }) }), d = await r?.json?.().catch(() => null);
      if (!r?.ok) throw new Error(d?.error || d?.message || `Schnell-Tag konnte nicht gespeichert werden (HTTP ${r?.status ?? "?"}).`);
      const persisted = Array.isArray(d?.quick_tags) ? normalizeTagsList(d.quick_tags) : merged;
      setQuickTags?.(persisted); invalidateEmbyTagsCache(); await onSaved?.({ quick_tags: persisted });
      return { ok: true, quick_tags: persisted };
    });
    const tracked = next.then((v) => (pending = Math.max(0, pending - 1), v), (e) => { failed = true; pending = Math.max(0, pending - 1); throw e; });
    chain = tracked.catch(() => {}); gate = chain.then(() => !failed);
    return tracked;
  }
  return { enqueue, isPending: () => pending > 0, waitActive: () => (pending > 0 && gate ? gate : null) };
}
export function attachTagAutocomplete({ doc, inputEl, listboxEl, listboxId, getSources, onPick, onFocusLoad } = {}) {
  if (!doc || !inputEl || !listboxEl) return { isOpen: () => false, open: () => {}, close: () => {}, refresh: () => {}, destroy: () => {} };
  const lbId = String(listboxId || listboxEl.id || "mw-tag-ac-listbox");
  listboxEl.id = lbId; listboxEl.setAttribute("role", "listbox");
  if (!listboxEl.getAttribute?.("aria-label")) listboxEl.setAttribute("aria-label", "Tag-Vorschläge");
  listboxEl.classList?.add?.("hidden");
  [["role", "combobox"], ["aria-autocomplete", "list"], ["aria-expanded", "false"], ["aria-controls", lbId], ["autocomplete", "off"]].forEach(([k, v]) => inputEl.setAttribute(k, v));
  let items = [], optEls = [], idx = -1, openSt = false;
  const token = () => { const v = String(inputEl.value ?? ""), s = Math.max(v.lastIndexOf(","), v.lastIndexOf(";")); return s >= 0 ? v.slice(s + 1) : v; };
  const sync = () => { optEls.forEach((e, i) => { const on = i === idx; e.classList?.toggle?.("is-active", on); e.setAttribute("aria-selected", String(on)); }); if (idx >= 0 && optEls[idx]) inputEl.setAttribute("aria-activedescendant", optEls[idx].id); else inputEl.removeAttribute?.("aria-activedescendant"); };
  const close = () => { if (!openSt) return; openSt = false; idx = -1; listboxEl.classList?.add?.("hidden"); inputEl.setAttribute("aria-expanded", "false"); inputEl.removeAttribute?.("aria-activedescendant"); };
  const pick = (tag) => { const v = String(inputEl.value ?? ""), s = Math.max(v.lastIndexOf(","), v.lastIndexOf(";")); inputEl.value = s >= 0 ? `${v.slice(0, s + 1)} ${tag}` : tag; close(); onPick?.(tag); };
  const render = (force = false) => {
    items = filterTagSuggestions(token(), getSources?.() || {}); listboxEl.innerHTML = ""; optEls = []; idx = -1;
    if (!items.length) return close();
    items.forEach((tag, i) => { const o = doc.createElement("div"); o.id = `${lbId}-opt-${i}`; o.className = "mw-tag-ac-opt"; o.setAttribute("role", "option"); o.setAttribute("aria-selected", "false"); o.textContent = tag; o.addEventListener("mousedown", (ev) => ev?.preventDefault?.()); o.addEventListener("click", (ev) => { ev?.preventDefault?.(); ev?.stopPropagation?.(); pick(tag); }); listboxEl.appendChild(o); optEls.push(o); });
    if (force || openSt) { openSt = true; listboxEl.classList?.remove?.("hidden"); inputEl.setAttribute("aria-expanded", "true"); sync(); }
  };
  const open = () => { render(true); if (typeof onFocusLoad === "function") Promise.resolve(onFocusLoad()).then((ok) => { if (ok && openSt) render(true); }).catch(() => {}); };
  ["focus", "click", "input"].forEach((ev) => inputEl.addEventListener(ev, open));
  inputEl.addEventListener("keydown", (ev) => {
    const k = ev?.key;
    if (k === "ArrowDown") { if (!openSt) render(true); if (!items.length) return; ev.preventDefault?.(); idx = (idx + 1) % items.length; sync(); optEls[idx]?.scrollIntoView?.({ block: "nearest" }); }
    else if (k === "ArrowUp") { if (!openSt || !items.length) return; ev.preventDefault?.(); idx = idx <= 0 ? items.length - 1 : idx - 1; sync(); optEls[idx]?.scrollIntoView?.({ block: "nearest" }); }
    else if (k === "Enter") { if (openSt && idx >= 0 && items[idx]) { ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); pick(items[idx]); } else close(); }
    else if (k === "Escape" && openSt) { ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); close(); }
  });
  const onDocClick = (ev) => { const t = ev?.target; if (openSt && t !== inputEl && t !== listboxEl && !optEls.includes(t) && !listboxEl.contains?.(t)) close(); };
  doc.addEventListener?.("click", onDocClick);
  return { isOpen: () => openSt, open, close, refresh: () => { if (openSt) render(true); }, destroy: () => { close(); doc.removeEventListener?.("click", onDocClick); } };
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

export function openTagsModal({ doc = typeof document !== "undefined" ? document : null, triggerEl = null, selectedTags = [], fsk = "", tagProfiles = [], quickTags = [], embyActive = false, fetch: fetchOpt = null, onTagSettingsUpdated = null, onApply = null, onClose = null } = {}) {
  if (!doc?.body) return null;
  doc.getElementById("mw-tags-modal")?._closeTagsModal?.({ restoreFocus: false });
  const retFocus = triggerEl || doc.activeElement || null, fetchFn = fetchOpt || browserFetch();
  let draft = normalizeTagsList(selectedTags), normQuick = normalizeTagsList(quickTags), embyTags = [], embyLoaded = false;
  tagProfiles = Array.isArray(tagProfiles) ? tagProfiles.map((p) => (p && typeof p === "object" ? { ...p } : p)) : [];
  const has = (t) => draft.some((x) => x.toLowerCase() === t.toLowerCase());
  const setTag = (t, on) => {
    const c = clean(t); if (!c || c.length > MAX_LEN) return;
    const k = c.toLowerCase(), ex = has(c), add = on === undefined ? !ex : Boolean(on);
    if (add && !ex) draft.push(c); else if (!add && ex) draft = draft.filter((x) => x.toLowerCase() !== k);
  };

  const overlay = mk(doc, "div", { id: "mw-tags-modal", cls: "mw-tags-modal-overlay" });
  const closeBtn = mk(doc, "button", { id: "mw-tags-modal-close", type: "button", cls: "close-modal mw-tags-modal-close", text: "×", attrs: { "aria-label": "Schließen" } });
  const manageBtn = mk(doc, "button", { id: "mw-tags-modal-manage-btn", type: "button", cls: "btn btn-secondary btn-sm mw-tags-manage-trigger", text: "Profile & Schnell-Tags verwalten…" });
  const cancelBtn = mk(doc, "button", { id: "mw-tags-modal-cancel", type: "button", cls: "btn btn-secondary btn-sm", text: "Abbrechen" });
  const applyBtn = mk(doc, "button", { id: "mw-tags-modal-apply", type: "button", cls: "btn btn-primary btn-sm", text: "Übernehmen" });
  const pSec = mk(doc, "div", { id: "mw-tags-modal-profiles", cls: "mw-tags-modal-section" });
  const qSec = mk(doc, "div", { id: "mw-tags-modal-quick", cls: "mw-tags-modal-section" });
  const freeIn = mk(doc, "input", { id: "mw-tags-modal-free-input", type: "text", cls: "mw-wizard-input mw-tags-free-input", attrs: { placeholder: "Eigenes Tag eingeben…", "aria-label": "Eigenes Tag eingeben", maxlength: String(MAX_LEN) } });
  const freeLb = mk(doc, "div", { id: "mw-tags-modal-free-listbox", cls: "mw-tag-ac-list hidden", attrs: { role: "listbox", "aria-label": "Tag-Vorschläge" } });
  const freeAdd = mk(doc, "button", { id: "mw-tags-modal-free-add", type: "button", cls: "btn btn-secondary btn-sm", text: "Hinzufügen" });
  const remCb = mk(doc, "input", { id: "mw-tags-modal-remember-quick", type: "checkbox" });
  const remRow = mk(doc, "label", { cls: "mw-tags-remember-row", attrs: { for: "mw-tags-modal-remember-quick" } }, [remCb, mk(doc, "span", { text: "Als Schnell-Tag merken" })]);
  const freeErr = mk(doc, "div", { id: "mw-tags-modal-free-error", cls: "mw-tags-modal-error hidden", attrs: { role: "alert" } });
  const customChips = mk(doc, "div", { id: "mw-tags-modal-custom-chips", cls: "mw-tags-custom-chips" });
  const ev0 = evaluateTagProfilesForFsk(tagProfiles, fsk, draft);
  const dialog = mk(doc, "div", { cls: "mw-tags-modal-dialog", attrs: { role: "dialog", "aria-modal": "true", "aria-labelledby": "mw-tags-modal-title" } }, [
    mk(doc, "div", { cls: "mw-tags-modal-header" }, [mk(doc, "h3", { id: "mw-tags-modal-title", cls: "mw-tags-modal-title", text: "Tags & Freigaben wählen" }), closeBtn]),
    mk(doc, "div", { cls: "mw-tags-modal-body" }, [
      ev0.missingFsk ? mk(doc, "div", { id: "mw-tags-modal-fsk-warning", cls: "mw-tag-import-status is-warning mw-tags-modal-fsk-warning", attrs: { role: "status" }, text: `⚠ ${ev0.missingFskHint}` }) : null,
      pSec, qSec,
      mk(doc, "div", { cls: "mw-tags-modal-section" }, [mk(doc, "div", { cls: "mw-tags-modal-section-title", text: "Eigenes Tag hinzufügen" }), mk(doc, "div", { cls: "mw-tags-free-row" }, [mk(doc, "div", { cls: "mw-tag-ac-wrap" }, [freeIn, freeLb]), freeAdd]), remRow, freeErr, customChips]),
    ]),
    mk(doc, "div", { cls: "mw-tags-modal-footer mw-tags-modal-footer--split" }, [manageBtn, mk(doc, "div", { cls: "mw-tags-modal-footer-actions" }, [cancelBtn, applyBtn])]),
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

  const setFreeErr = (m) => { const t = String(m || "").trim(); freeErr.textContent = t; freeErr.classList?.toggle?.("hidden", !t); };
  const quickSaver = createQuickTagsSaver({ getQuickTags: () => normQuick, setQuickTags: (n) => { normQuick = normalizeTagsList(n); }, fetchImpl: fetchFn, onSaved: async ({ quick_tags }) => { onTagSettingsUpdated?.({ quick_tags }); if (!closed) { renderLists(); ac.refresh(); } } });
  const ensureEmby = (force = false) => (!fetchFn || (embyLoaded && !force)) ? Promise.resolve(false) : fetchEmbyTagsCached(fetchFn, { force }).then((t) => { embyLoaded = true; embyTags = t; return true; }).catch(() => false);
  function addFree() {
    const parts = String(freeIn.value || "").split(/[,;]/).map(clean).filter(Boolean);
    setFreeErr("");
    if (!parts.length) return { ok: true, savePromise: null };
    if (parts.some((p) => p.length > MAX_LEN)) { setFreeErr(`Max. ${MAX_LEN} Zeichen.`); return { ok: false, savePromise: null }; }
    parts.forEach((p) => setTag(p, true)); freeIn.value = ""; renderLists(); ac.close();
    if (!remCb.checked) return { ok: true, savePromise: null };
    const savePromise = quickSaver.enqueue(parts).then(() => { if (!closed && !quickSaver.isPending()) remCb.checked = false; return true; }).catch((e) => { if (!closed) setFreeErr(e?.message || "Schnell-Tag konnte nicht gespeichert werden (Tag bleibt gewählt)."); return false; });
    return { ok: true, savePromise };
  }
  const ac = attachTagAutocomplete({ doc, inputEl: freeIn, listboxEl: freeLb, listboxId: "mw-tags-modal-free-listbox", getSources: () => ({ embyTags, quickTags: normQuick, profileTags: tagProfiles, selectedTags: draft }), onPick: () => { addFree(); }, onFocusLoad: () => ensureEmby(false) });

  let closed = false, applyPending = false;
  function closeModal({ restoreFocus = true, applied = false } = {}) {
    if (closed) return; closed = true; ac.destroy();
    doc.removeEventListener?.("keydown", onKey, true);
    if (overlay.parentNode?.removeChild) overlay.parentNode.removeChild(overlay);
    else if (overlay.remove) overlay.remove(); else overlay.classList?.add?.("hidden");
    if (restoreFocus && retFocus) focusSafe(retFocus);
    onClose?.({ applied });
  }
  const onKey = (ev) => { if (ev?.key !== "Escape" || isTagsManageModalOpen(doc)) return; ev.preventDefault?.(); ev.stopPropagation?.(); ev.stopImmediatePropagation?.(); if (ac.isOpen()) ac.close(); else closeModal(); };

  manageBtn.addEventListener("click", () => { ac.close(); openTagsManageDialog({ doc, triggerEl: manageBtn, tagProfiles, quickTags: normQuick, embyActive, fetch: fetchFn, onSaved: ({ tag_profiles, quick_tags }) => { if (Array.isArray(tag_profiles)) tagProfiles = tag_profiles.map((p) => ({ ...p })); if (Array.isArray(quick_tags)) normQuick = normalizeTagsList(quick_tags); invalidateEmbyTagsCache(); embyLoaded = false; onTagSettingsUpdated?.({ tag_profiles: tagProfiles, quick_tags: normQuick }); if (!closed) { renderLists(); ac.refresh(); } } }); });
  freeAdd.addEventListener("click", () => { addFree(); });
  freeIn.addEventListener("keydown", (ev) => { if (ev?.key === "Enter") { ev.preventDefault?.(); addFree(); } });
  freeIn.addEventListener("input", () => { if (!freeErr.classList?.contains?.("hidden")) setFreeErr(""); });
  remCb.addEventListener("change", () => { if (!remCb.checked) setFreeErr(""); });
  closeBtn.addEventListener("click", () => closeModal()); cancelBtn.addEventListener("click", () => closeModal());
  const finishApply = () => { const out = normalizeTagsList(draft); closeModal({ restoreFocus: true, applied: true }); onApply?.(out); };
  applyBtn.addEventListener("click", () => {
    if (applyPending) return;
    let sp = null; if (clean(freeIn.value)) { const r = addFree(); if (!r.ok) return; sp = r.savePromise; }
    if (!freeErr.classList?.contains?.("hidden")) return;
    const aw = quickSaver.waitActive(), pend = sp ? (aw ? Promise.all([sp, aw]).then(([a, b]) => Boolean(a && b)) : sp) : aw;
    if (!pend) return finishApply();
    applyPending = true; applyBtn.disabled = true;
    pend.then((ok) => { applyPending = false; if (!closed) applyBtn.disabled = false; if (!closed && ok) finishApply(); });
  });
  overlay.addEventListener("click", (ev) => { if (ev?.target === overlay) closeModal(); });

  overlay._closeTagsModal = closeModal; renderLists(); doc.body.appendChild(overlay); doc.addEventListener?.("keydown", onKey, true); ensureEmby(false);
  focusSafe(overlay.querySelector?.("input, button") || closeBtn);
  return { overlay, dialog, close: closeModal, getDraftTags: () => draft.slice(), autocomplete: ac };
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
    if (src && (Array.isArray(src.tag_profiles) || Array.isArray(src.quick_tags))) return { tag_profiles: src.tag_profiles || [], quick_tags: src.quick_tags || [], emby_active: src.emby_active !== undefined ? Boolean(src.emby_active) : (src.media_server === "emby" && Boolean(src.emby_enabled)), onTagSettingsUpdated: typeof src.onTagSettingsUpdated === "function" ? src.onTagSettingsUpdated : null };
    if (lazyCfg) return lazyCfg;
    if (typeof fetchFn === "function") { try { const r = await fetchFn("/api/settings"); if (r?.ok) { const d = await r.json(); return (lazyCfg = { tag_profiles: d?.tag_profiles || [], quick_tags: d?.quick_tags || [], emby_active: d?.media_server === "emby" && Boolean(d?.emby_enabled), onTagSettingsUpdated: null }); } } catch (_) {} }
    return { tag_profiles: [], quick_tags: [], emby_active: false, onTagSettingsUpdated: null };
  }

  async function openModal() {
    const cfg = await resolveConfig(), reqFn = typeof fetchFn === "function" ? fetchFn : browserFetch();
    activeModal = openTagsModal({ doc, triggerEl: openBtn, selectedTags: selected, fsk: getFsk(), tagProfiles: cfg.tag_profiles, quickTags: cfg.quick_tags, embyActive: cfg.emby_active, fetch: reqFn, onTagSettingsUpdated: (u) => { if (lazyCfg && u) { if (Array.isArray(u.tag_profiles)) lazyCfg.tag_profiles = u.tag_profiles; if (Array.isArray(u.quick_tags)) lazyCfg.quick_tags = u.quick_tags; } cfg.onTagSettingsUpdated?.(u); }, onApply: (n) => { selected = normalizeTagsList(n); renderChips(); onChange?.(selected.slice(), { reason: "modal" }); }, onClose: () => { activeModal = null; } });
    return activeModal;
  }

  openBtn.addEventListener("click", () => { openModal(); }); renderChips();
  const ctrl = { root, openBtn, chipsEl, getSelected: () => selected.slice(), setSelected: (n, { silent = false, reason = "set" } = {}) => { selected = normalizeTagsList(n); renderChips(); if (!silent) onChange?.(selected.slice(), { reason }); return selected.slice(); }, clear: ({ silent = false } = {}) => ctrl.setSelected([], { silent, reason: "clear" }), openModal, refresh: renderChips, destroy: () => { activeModal?.close?.({ restoreFocus: false }); activeModal = null; } };
  container._tagsInlineBar = ctrl;
  return ctrl;
}

export default { parseFskNumber, normalizeTagsList, evaluateTagProfilesForFsk, formatTagsSummary, isTagsModalOpen, openTagsModal, renderTagsInlineBar, filterTagSuggestions, fetchEmbyTagsCached, invalidateEmbyTagsCache, attachTagAutocomplete, createQuickTagsSaver };
