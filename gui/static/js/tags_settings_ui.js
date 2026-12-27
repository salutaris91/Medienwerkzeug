const CTRL_CHARS_RE = /[\x00-\x1f\x7f]/g;
const VALID_FSK_VALUES = new Set([0, 6, 12, 16, 18]);
const MAX_TAG_LEN = 60;
const EMBY_TTL_MS = 60000;
const MAX_SUG = 30;
const browserFetch = () => (typeof window !== "undefined" && typeof fetch === "function" ? (...a) => fetch(...a) : null);

export const TAG_PROFILE_FSK_OPTIONS = [
    { value: "", label: "Keine Grenze" },
    { value: "0", label: "FSK 0" },
    { value: "6", label: "FSK 6" },
    { value: "12", label: "FSK 12" },
    { value: "16", label: "FSK 16" },
    { value: "18", label: "FSK 18" },
];

const cleanTagText = (raw) => String(raw ?? "").replace(CTRL_CHARS_RE, "").trim();

function parseMaxFsk(raw) {
    if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") return null;
    const parsed = Number(String(raw).trim());
    return Number.isInteger(parsed) && VALID_FSK_VALUES.has(parsed) ? parsed : null;
}

export const parseQuickTagInput = (rawText) => String(rawText ?? "").split(/[,;]/).map(cleanTagText).filter(Boolean);

export function normalizeTagsList(raw) {
    const seen = new Set();
    const out = [];
    const items = Array.isArray(raw) ? raw : (typeof raw === "string" ? raw.split(/[,;]/) : []);
    for (const x of items) {
        if (typeof x !== "string") continue;
        const c = cleanTagText(x);
        if (c && c.length <= MAX_TAG_LEN && !seen.has(c.toLowerCase())) {
            seen.add(c.toLowerCase());
            out.push(c);
        }
    }
    return out;
}

const normalizeTagSearch = (raw) => cleanTagText(raw).toLowerCase().replace(/[_\-\s]+/g, " ").trim();

export function filterTagSuggestions(query, { embyTags = [], quickTags = [], profileTags = [], selectedTags = [], limit = MAX_SUG } = {}) {
    const cap = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : MAX_SUG;
    if (!cap) return [];
    const sel = new Set(normalizeTagsList(selectedTags).map((t) => t.toLowerCase()));
    const seen = new Set();
    const all = [];
    for (const pool of [profileTags, quickTags, embyTags]) {
        for (const r of (Array.isArray(pool) ? pool : [])) {
            const c = cleanTagText(typeof r === "string" ? r : r?.tag);
            if (c && c.length <= MAX_TAG_LEN && !sel.has(c.toLowerCase()) && !seen.has(c.toLowerCase())) {
                seen.add(c.toLowerCase());
                all.push(c);
            }
        }
    }
    const q = cleanTagText(query).toLowerCase();
    if (!q) return all.slice(0, cap);
    const nq = normalizeTagSearch(q);
    const tokens = nq ? nq.split(" ").filter(Boolean) : [];
    const pre = [];
    const sub = [];
    for (const t of all) {
        const l = t.toLowerCase();
        const nl = normalizeTagSearch(l);
        if (l.startsWith(q) || (nq && nl.startsWith(nq))) pre.push(t);
        else if (l.includes(q) || (nq && (nl.includes(nq) || (tokens.length > 1 && tokens.every((tok) => nl.includes(tok)))))) sub.push(t);
    }
    return pre.concat(sub).slice(0, cap);
}

const embyCache = { tags: [], exp: 0, inflight: null, gen: 0 };

export function invalidateEmbyTagsCache() {
    embyCache.tags = [];
    embyCache.exp = 0;
    embyCache.inflight = null;
    embyCache.gen += 1;
}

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
            const d = await r.json().catch(() => null);
            const tags = normalizeTagsList(d?.emby_available === false ? [] : (Array.isArray(d?.tags) ? d.tags : []));
            if (embyCache.gen === gen) {
                embyCache.tags = tags;
                embyCache.exp = (typeof now === "function" ? now() : Date.now()) + EMBY_TTL_MS;
            }
            return tags.slice();
        } catch (_) {
            return [];
        } finally {
            if (embyCache.inflight === p) embyCache.inflight = null;
        }
    })();
    return (embyCache.inflight = p);
}

export function attachTagAutocomplete({ doc, inputEl, listboxEl, listboxId, getSources, onPick, onFocusLoad } = {}) {
    if (!doc || !inputEl || !listboxEl) return { isOpen: () => false, open: () => {}, close: () => {}, refresh: () => {}, destroy: () => {} };
    const lbId = String(listboxId || listboxEl.id || "mw-tag-ac-listbox");
    listboxEl.id = lbId;
    listboxEl.setAttribute("role", "listbox");
    if (!listboxEl.getAttribute?.("aria-label")) listboxEl.setAttribute("aria-label", "Tag-Vorschläge");
    listboxEl.classList?.add?.("hidden");
    [["role", "combobox"], ["aria-autocomplete", "list"], ["aria-expanded", "false"], ["aria-controls", lbId], ["autocomplete", "off"]].forEach(([k, v]) => inputEl.setAttribute(k, v));

    let items = [], optEls = [], idx = -1, openSt = false, focused = doc.activeElement === inputEl, dismissed = false, destroyed = false;

    const token = () => {
        const v = String(inputEl.value ?? "");
        const s = Math.max(v.lastIndexOf(","), v.lastIndexOf(";"));
        return s >= 0 ? v.slice(s + 1) : v;
    };
    const sync = () => {
        optEls.forEach((e, i) => {
            const on = i === idx;
            e.classList?.toggle?.("is-active", on);
            e.setAttribute("aria-selected", String(on));
        });
        if (idx >= 0 && optEls[idx]) inputEl.setAttribute("aria-activedescendant", optEls[idx].id);
        else inputEl.removeAttribute?.("aria-activedescendant");
    };
    const close = (markDismissed = true) => {
        if (markDismissed) dismissed = true;
        if (!openSt) return;
        openSt = false;
        idx = -1;
        listboxEl.classList?.add?.("hidden");
        inputEl.setAttribute("aria-expanded", "false");
        inputEl.removeAttribute?.("aria-activedescendant");
    };
    const pick = (tag) => {
        const v = String(inputEl.value ?? "");
        const s = Math.max(v.lastIndexOf(","), v.lastIndexOf(";"));
        inputEl.value = s >= 0 ? `${v.slice(0, s + 1)} ${tag}` : tag;
        close(true);
        onPick?.(tag);
    };
    const render = (force = false) => {
        if (destroyed) return;
        items = filterTagSuggestions(token(), getSources?.() || {});
        listboxEl.innerHTML = "";
        optEls = [];
        idx = -1;
        if (!items.length) return close(false);
        items.forEach((tag, i) => {
            const o = doc.createElement("div");
            o.id = `${lbId}-opt-${i}`;
            o.className = "mw-tag-ac-opt";
            o.setAttribute("role", "option");
            o.setAttribute("aria-selected", "false");
            o.textContent = tag;
            o.addEventListener("mousedown", (ev) => ev?.preventDefault?.());
            o.addEventListener("click", (ev) => {
                ev?.preventDefault?.();
                ev?.stopPropagation?.();
                pick(tag);
            });
            listboxEl.appendChild(o);
            optEls.push(o);
        });
        if (force || openSt) {
            openSt = true;
            dismissed = false;
            listboxEl.classList?.remove?.("hidden");
            inputEl.setAttribute("aria-expanded", "true");
            sync();
        }
    };
    const open = () => {
        if (destroyed) return;
        dismissed = false;
        if (doc.activeElement === inputEl) focused = true;
        render(true);
        if (typeof onFocusLoad === "function") {
            Promise.resolve(onFocusLoad())
                .then((ok) => {
                    if (ok && !destroyed && !dismissed && (focused || openSt || doc.activeElement === inputEl)) {
                        render(true);
                    }
                })
                .catch(() => {});
        }
    };
    const onFocusOrInput = () => {
        focused = true;
        open();
    };
    const onBlur = () => {
        focused = false;
        close(true);
    };
    const onInputKeydown = (ev) => {
        const k = ev?.key;
        if (k === "ArrowDown") {
            if (!openSt) render(true);
            if (!items.length) return;
            ev.preventDefault?.();
            idx = (idx + 1) % items.length;
            sync();
            optEls[idx]?.scrollIntoView?.({ block: "nearest" });
        } else if (k === "ArrowUp") {
            if (!openSt || !items.length) return;
            ev.preventDefault?.();
            idx = idx <= 0 ? items.length - 1 : idx - 1;
            sync();
            optEls[idx]?.scrollIntoView?.({ block: "nearest" });
        } else if (k === "Enter") {
            if (openSt && idx >= 0 && items[idx]) {
                ev.preventDefault?.();
                ev.stopPropagation?.();
                ev.stopImmediatePropagation?.();
                pick(items[idx]);
            } else {
                close(true);
            }
        } else if (k === "Escape" && openSt) {
            ev.preventDefault?.();
            ev.stopPropagation?.();
            ev.stopImmediatePropagation?.();
            close(true);
        }
    };
    const onDocClick = (ev) => {
        const t = ev?.target;
        if (openSt && t !== inputEl && t !== listboxEl && !optEls.includes(t) && !listboxEl.contains?.(t)) {
            close(true);
        }
    };
    const onDocKey = (ev) => {
        if (ev?.key === "Escape" && openSt) {
            ev.preventDefault?.();
            ev.stopPropagation?.();
            close(true);
        }
    };
    ["focus", "click", "input"].forEach((ev) => inputEl.addEventListener(ev, onFocusOrInput));
    inputEl.addEventListener("blur", onBlur);
    inputEl.addEventListener("keydown", onInputKeydown);
    doc.addEventListener?.("click", onDocClick);
    doc.addEventListener?.("keydown", onDocKey);
    return {
        isOpen: () => openSt,
        open,
        close: () => close(true),
        refresh: () => { if (openSt) render(true); },
        destroy: () => {
            destroyed = true;
            focused = false;
            close(true);
            ["focus", "click", "input"].forEach((ev) => inputEl.removeEventListener?.(ev, onFocusOrInput));
            inputEl.removeEventListener?.("blur", onBlur);
            inputEl.removeEventListener?.("keydown", onInputKeydown);
            doc.removeEventListener?.("click", onDocClick);
            doc.removeEventListener?.("keydown", onDocKey);
        },
    };
}

export function normalizeTagProfilesForSave(rawProfiles) {
    if (!Array.isArray(rawProfiles)) return [];
    const normalized = [];
    for (const entry of rawProfiles) {
        if (!entry || typeof entry !== "object") continue;
        const name = String(entry.name ?? "").trim();
        const tag = String(entry.tag ?? "").trim();
        if (name || tag) {
            normalized.push({ id: String(entry.id ?? "").trim(), name, tag, max_fsk: parseMaxFsk(entry.max_fsk) });
        }
    }
    return normalized;
}

export function normalizeQuickTagsForSave(rawTags) {
    if (!Array.isArray(rawTags)) return [];
    const seen = new Set();
    const normalized = [];
    for (const raw of rawTags) {
        if (typeof raw !== "string") continue;
        const clean = cleanTagText(raw);
        if (clean && !seen.has(clean.toLowerCase())) {
            seen.add(clean.toLowerCase());
            normalized.push(clean);
        }
    }
    return normalized;
}

export function updateTagEmbyImportVisibility(doc = document) {
    const importBtn = doc.getElementById("btn-settings-tag-emby-import");
    if (!importBtn) return false;
    const active = (doc.getElementById("settings-media-server")?.value || "") === "emby"
        && Boolean(doc.getElementById("settings-emby-enabled")?.checked);
    importBtn.classList?.toggle?.("hidden", !active);
    if (!active) doc.getElementById("settings-tag-emby-import-status")?.classList?.add?.("hidden");
    return active;
}

function renderImportStatus(doc, { summary, hints = [], kind = "info" }) {
    const statusBox = doc.getElementById("settings-tag-emby-import-status");
    if (!statusBox) return;
    statusBox.innerHTML = "";
    statusBox.classList?.remove?.("hidden", "is-success", "is-warning", "is-error", "is-info");
    statusBox.classList?.add?.(`is-${kind}`);
    const summaryEl = doc.createElement("div");
    summaryEl.className = "mw-tag-import-summary";
    summaryEl.textContent = String(summary || "");
    statusBox.appendChild(summaryEl);
    if (hints.length) {
        const listEl = doc.createElement("ul");
        listEl.className = "mw-tag-import-hints";
        for (const hint of hints) {
            const itemEl = doc.createElement("li");
            itemEl.textContent = String(hint);
            listEl.appendChild(itemEl);
        }
        statusBox.appendChild(listEl);
    }
}

export function renderTagSettingsUI({ doc = document, getSettings, onDirty, profilesListId = "settings-tag-profiles-list", quickListId = "settings-quick-tags-list" } = {}) {
    const settings = typeof getSettings === "function" ? getSettings() : null;
    if (!settings || typeof settings !== "object") return;
    if (!Array.isArray(settings.tag_profiles)) settings.tag_profiles = [];
    if (!Array.isArray(settings.quick_tags)) settings.quick_tags = [];
    const markDirty = () => { if (typeof onDirty === "function") onDirty(); };

    const profilesListEl = doc.getElementById(profilesListId);
    if (profilesListEl) {
        profilesListEl.innerHTML = "";
        if (!settings.tag_profiles.length) {
            const emptyEl = doc.createElement("div");
            emptyEl.className = "mw-tag-settings-empty";
            emptyEl.textContent = "Noch keine Kinder-/Freigabe-Profile angelegt.";
            profilesListEl.appendChild(emptyEl);
        } else {
            settings.tag_profiles.forEach((profile, index) => {
                const row = doc.createElement("div");
                row.className = "mw-tag-profile-row";
                row.dataset.profileIndex = String(index);

                const buildTextInput = (cls, placeholder, value, ariaLabel, fieldKey) => {
                    const inputEl = doc.createElement("input");
                    inputEl.type = "text";
                    inputEl.className = `mw-collections-form-input ${cls}`;
                    inputEl.placeholder = placeholder;
                    inputEl.value = String(value ?? "");
                    inputEl.setAttribute("aria-label", ariaLabel);
                    inputEl.setAttribute("maxlength", "60");
                    const onChange = (event) => { profile[fieldKey] = String(event.target.value ?? ""); markDirty(); };
                    inputEl.addEventListener("input", onChange);
                    inputEl.addEventListener("change", onChange);
                    return inputEl;
                };

                const fskSelect = doc.createElement("select");
                fskSelect.className = "mw-collections-form-input mw-tag-profile-fsk-select";
                fskSelect.setAttribute("aria-label", `Maximale FSK für Profil ${index + 1}`);
                const currentFsk = profile.max_fsk === null || profile.max_fsk === undefined ? "" : String(profile.max_fsk);
                for (const optDef of TAG_PROFILE_FSK_OPTIONS) {
                    const optEl = doc.createElement("option");
                    optEl.value = optDef.value;
                    optEl.textContent = optDef.label;
                    if (optDef.value === currentFsk) {
                        optEl.selected = true;
                        optEl.setAttribute("selected", "");
                    }
                    fskSelect.appendChild(optEl);
                }
                fskSelect.value = currentFsk;
                fskSelect.addEventListener("change", (event) => { profile.max_fsk = parseMaxFsk(event.target.value); markDirty(); });

                const deleteBtn = doc.createElement("button");
                deleteBtn.type = "button";
                deleteBtn.className = "btn btn-danger btn-xs mw-tag-profile-delete-btn";
                deleteBtn.textContent = "✕";
                deleteBtn.setAttribute("aria-label", `Profil ${profile.name || index + 1} entfernen`);
                deleteBtn.addEventListener("click", () => {
                    settings.tag_profiles.splice(index, 1);
                    markDirty();
                    renderTagSettingsUI({ doc, getSettings, onDirty, profilesListId, quickListId });
                });

                row.appendChild(buildTextInput("mw-tag-profile-name-input", "Profilname (z. B. Leon)", profile.name, `Profilname ${index + 1}`, "name"));
                row.appendChild(buildTextInput("mw-tag-profile-tag-input", "Emby-Tag (z. B. kind-leon)", profile.tag, `Emby-Tag ${index + 1}`, "tag"));
                row.appendChild(fskSelect);
                row.appendChild(deleteBtn);
                profilesListEl.appendChild(row);
            });
        }
    }

    const quickListEl = doc.getElementById(quickListId);
    if (quickListEl) {
        quickListEl.innerHTML = "";
        if (!settings.quick_tags.length) {
            const emptyEl = doc.createElement("span");
            emptyEl.className = "mw-tag-settings-empty";
            emptyEl.textContent = "Keine Favoriten-Tags hinterlegt.";
            quickListEl.appendChild(emptyEl);
        } else {
            settings.quick_tags.forEach((tag, index) => {
                const chip = doc.createElement("span");
                chip.className = "mw-quick-tag-chip";
                const labelEl = doc.createElement("span");
                labelEl.className = "mw-quick-tag-chip-label";
                labelEl.textContent = String(tag);
                const removeBtn = doc.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "mw-quick-tag-chip-remove";
                removeBtn.textContent = "×";
                removeBtn.setAttribute("aria-label", `Favoriten-Tag ${tag} entfernen`);
                removeBtn.addEventListener("click", () => {
                    settings.quick_tags.splice(index, 1);
                    markDirty();
                    renderTagSettingsUI({ doc, getSettings, onDirty, profilesListId, quickListId });
                });
                chip.appendChild(labelEl);
                chip.appendChild(removeBtn);
                quickListEl.appendChild(chip);
            });
        }
    }
    if (profilesListId === "settings-tag-profiles-list") updateTagEmbyImportVisibility(doc);
}

export function mergeImportedEmbyTagProfiles(existingProfiles, remoteProfiles) {
    const profiles = Array.isArray(existingProfiles) ? existingProfiles.map((p) => ({ ...p })) : [];
    const remotes = Array.isArray(remoteProfiles) ? remoteProfiles : [];
    if (!remotes.length) return { profiles, addedCount: 0, skippedCount: 0, hints: [], summary: "Keine Nicht-Admin-Profile in Emby gefunden.", kind: "info" };
    const existingTags = new Set(profiles.map((p) => cleanTagText(p?.tag).toLowerCase()).filter(Boolean));
    let addedCount = 0, skippedCount = 0; const hints = [];
    for (const remote of remotes) {
        if (!remote || typeof remote !== "object") continue;
        const name = cleanTagText(remote.name) || cleanTagText(remote.emby_user_id) || "Emby-Profil";
        if (remote.whitelist_mode !== true) { hints.push(remote.blacklist_warning || `Profil „${name}“ nutzt Blacklist-Modus — nicht als Whitelist übernommen.`); continue; }
        if (remote.rating_hint) hints.push(`${name}: ${remote.rating_hint}`);
        const tags = Array.isArray(remote.tags) ? remote.tags.map(cleanTagText).filter(Boolean) : [];
        if (!tags.length) { hints.push(`Profil „${name}“ hat in Emby keine Whitelist-Stichwörter.`); continue; }
        const maxFsk = parseMaxFsk(remote.max_fsk);
        for (const tag of tags) {
            if (existingTags.has(tag.toLowerCase())) { skippedCount += 1; continue; }
            existingTags.add(tag.toLowerCase());
            profiles.push({ id: "", name: tags.length === 1 ? name : `${name} (${tag})`, tag, max_fsk: maxFsk });
            addedCount += 1;
        }
    }
    const summary = addedCount > 0 ? `${addedCount === 1 ? "1 Profil" : `${addedCount} Profile`} aus Emby übernommen (noch nicht gespeichert).${skippedCount ? ` ${skippedCount} bereits vorhanden.` : ""}` : (skippedCount > 0 ? "Alle Whitelist-Profile aus Emby sind bereits vorhanden." : "Keine Whitelist-Profile aus Emby übernommen.");
    return { profiles, addedCount, skippedCount, hints, summary, kind: hints.length ? "warning" : (addedCount > 0 ? "success" : "info") };
}

export async function runEmbyTagProfilesImport({ doc = document, getSettings, onDirty, fetchImpl } = {}) {
    const importBtn = doc.getElementById("btn-settings-tag-emby-import");
    const settings = typeof getSettings === "function" ? getSettings() : null;
    const requestFn = fetchImpl || (typeof fetch === "function" ? fetch : null);
    if (!settings || !importBtn || !requestFn || importBtn.dataset?.busy === "true") return;

    importBtn.dataset.busy = "true";
    importBtn.disabled = true;
    importBtn.setAttribute?.("disabled", "true");
    renderImportStatus(doc, { summary: "Lade Kinder-/Freigabe-Profile aus Emby…", kind: "info" });
    try {
        const response = await requestFn("/api/emby/user-tag-profiles", { method: "GET" });
        const payload = await response?.json?.().catch(() => null);
        if (!response?.ok || !payload || payload.status === "error") {
            renderImportStatus(doc, { summary: payload?.error || payload?.message || `Abruf fehlgeschlagen (HTTP ${response?.status ?? "Fehler"}).`, kind: "error" });
            return;
        }
        const merged = mergeImportedEmbyTagProfiles(settings.tag_profiles, payload.profiles);
        if (merged.addedCount > 0) {
            settings.tag_profiles = merged.profiles;
            if (typeof onDirty === "function") onDirty();
            renderTagSettingsUI({ doc, getSettings, onDirty });
        }
        renderImportStatus(doc, { summary: merged.summary, hints: merged.hints, kind: merged.kind });
    } catch (err) {
        renderImportStatus(doc, { summary: err?.message || "Netzwerkfehler beim Abruf der Emby-Profile.", kind: "error" });
    } finally {
        delete importBtn.dataset.busy;
        importBtn.disabled = false;
        importBtn.removeAttribute?.("disabled");
    }
}

export function initTagSettingsUI({ doc = document, getSettings, onDirty, fetchImpl } = {}) {
    const bindOnce = (element, eventName, handler) => {
        if (!element || element.dataset[`tagBound_${eventName}`] === "1") return;
        element.dataset[`tagBound_${eventName}`] = "1";
        element.addEventListener(eventName, handler);
    };
    bindOnce(doc.getElementById("btn-settings-tag-profile-add"), "click", () => {
        const settings = typeof getSettings === "function" ? getSettings() : null;
        if (!settings) return;
        if (!Array.isArray(settings.tag_profiles)) settings.tag_profiles = [];
        settings.tag_profiles.push({ id: "", name: "", tag: "", max_fsk: null });
        if (typeof onDirty === "function") onDirty();
        renderTagSettingsUI({ doc, getSettings, onDirty });
        const nameInputs = doc.querySelectorAll(".mw-tag-profile-name-input");
        nameInputs[nameInputs.length - 1]?.focus?.();
    });
    let embyTags = [];
    let embyLoadedGen = -1;
    let quickAc = null;
    const ensureEmby = (force = false) => {
        const requestFn = fetchImpl || browserFetch();
        if (!requestFn || (embyLoadedGen === embyCache.gen && !force)) return Promise.resolve(false);
        const targetGen = embyCache.gen;
        return fetchEmbyTagsCached(requestFn, { force })
            .then((tags) => {
                embyTags = tags;
                embyLoadedGen = targetGen;
                return true;
            })
            .catch(() => false);
    };
    const addQuickTags = () => {
        const inputEl = doc.getElementById("settings-quick-tag-input");
        const settings = typeof getSettings === "function" ? getSettings() : null;
        if (!inputEl || !settings) return;
        const parsedTags = parseQuickTagInput(inputEl.value);
        if (!parsedTags.length) return;
        if (!Array.isArray(settings.quick_tags)) settings.quick_tags = [];
        const existing = new Set(settings.quick_tags.map((item) => cleanTagText(item).toLowerCase()));
        let changed = false;
        for (const tag of parsedTags) {
            if (!existing.has(tag.toLowerCase())) {
                existing.add(tag.toLowerCase());
                settings.quick_tags.push(tag);
                changed = true;
            }
        }
        inputEl.value = "";
        quickAc?.close?.();
        if (changed) {
            if (typeof onDirty === "function") onDirty();
            renderTagSettingsUI({ doc, getSettings, onDirty });
        }
    };
    const quickInputEl = doc.getElementById("settings-quick-tag-input");
    const quickListboxEl = doc.getElementById("settings-quick-tag-listbox");
    if (quickInputEl && quickListboxEl && quickInputEl.dataset?.tagAcBound !== "1") {
        if (quickInputEl.dataset) quickInputEl.dataset.tagAcBound = "1";
        quickAc = attachTagAutocomplete({
            doc,
            inputEl: quickInputEl,
            listboxEl: quickListboxEl,
            listboxId: "settings-quick-tag-listbox",
            getSources: () => {
                const settings = typeof getSettings === "function" ? getSettings() : null;
                return {
                    embyTags,
                    quickTags: settings?.quick_tags || [],
                    profileTags: settings?.tag_profiles || [],
                    selectedTags: settings?.quick_tags || [],
                };
            },
            onPick: () => { addQuickTags(); },
            onFocusLoad: () => ensureEmby(false),
        });
    }
    bindOnce(doc.getElementById("btn-settings-quick-tag-add"), "click", addQuickTags);
    bindOnce(quickInputEl, "keydown", (event) => {
        if (event.key === "Enter") { event.preventDefault(); addQuickTags(); }
    });
    bindOnce(doc.getElementById("btn-settings-tag-emby-import"), "click", () => runEmbyTagProfilesImport({ doc, getSettings, onDirty, fetchImpl }));
}
