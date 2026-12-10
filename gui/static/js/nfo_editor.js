const VALID_FSK_VALUES = new Set(["0", "6", "12", "16", "18"]);
const ALL_FIELDS = ["title", "year", "plot", "fsk", "genres"];
const ALTERNATIVE_FIELDS = ["title", "year", "plot", "fsk"];
const SOURCE_BADGE_FIELDS = ["title", "year", "fsk", "genre", "plot"];

export function formatProviderLabel(provider) {
    const prov = String(provider || "").trim().toLowerCase();
    if (prov === "tmdb" || prov === "tmdb_movie") return "TMDb";
    if (prov === "ofdb") return "OFDb";
    if (prov === "mediathek") return "Mediathek";
    if (prov === "local_info") return "Datei-Info";
    if (prov === "manual") return "Manuell";
    return prov ? prov.toUpperCase() : "";
}

function syncElementClasses(el, ...initialClasses) {
    if (!el) return;
    const clean = initialClasses.filter(Boolean);
    el.className = clean.join(" ");
    if (el.classList && typeof el.classList.add === "function") {
        for (const cls of clean) {
            el.classList.add(cls);
        }
    }
}

function setElementClass(el, className, active) {
    if (!el || !className) return;
    const isOn = Boolean(active);
    if (el.classList && typeof el.classList.toggle === "function") {
        el.classList.toggle(className, isOn);
    } else if (el.classList) {
        if (isOn && typeof el.classList.add === "function") el.classList.add(className);
        else if (!isOn && typeof el.classList.remove === "function") el.classList.remove(className);
    }
    const parts = String(el.className || "").split(/\s+/).filter(Boolean);
    const has = parts.includes(className);
    if (isOn && !has) {
        parts.push(className);
        el.className = parts.join(" ");
    } else if (!isOn && has) {
        el.className = parts.filter((c) => c !== className).join(" ");
    }
}

export function normalizeFskValue(rawValue) {
    if (rawValue === null || rawValue === undefined) return "";
    const text = String(rawValue).trim();
    if (!text) return "";
    if (VALID_FSK_VALUES.has(text)) return text;
    const match = text.match(/\b(0|6|12|16|18)\b/);
    if (match && VALID_FSK_VALUES.has(match[1])) {
        return match[1];
    }
    return "";
}

export const normalizeFsk = normalizeFskValue;

export function parseFskLookupSubject(rawTitle, rawYear = "") {
    let titleText = String(rawTitle ?? "").replace(/\s+/g, " ").trim();
    let yearText = String(rawYear ?? "").trim();
    const trailingYearMatch = titleText.match(/^(.*?)\s*\((\d{4})\)\s*$/);
    if (trailingYearMatch && trailingYearMatch[1].trim()) {
        titleText = trailingYearMatch[1].trim();
        if (!/^\d{4}$/.test(yearText)) {
            yearText = trailingYearMatch[2];
        }
    }
    const validYear = /^\d{4}$/.test(yearText) ? yearText : "";
    return { title: titleText, year: validYear };
}

export function buildFskLookupUrl(rawTitle, rawYear = "") {
    const { title, year } = parseFskLookupSubject(rawTitle, rawYear);
    if (!title) return "";
    const query = year ? `${title} ${year} FSK` : `${title} FSK`;
    const params = new URLSearchParams({ q: query });
    return `https://www.google.com/search?${params.toString()}`;
}

export function syncFskLookupAnchor(anchorEl, rawTitle, rawYear = "") {
    if (!anchorEl) return "";
    const { title, year } = parseFskLookupSubject(rawTitle, rawYear);
    const url = buildFskLookupUrl(title, year);
    if (url) {
        const subjectLabel = year ? `${title} (${year})` : title;
        anchorEl.href = url;
        safeSetAttribute(anchorEl, "href", url);
        anchorEl.target = "_blank";
        safeSetAttribute(anchorEl, "target", "_blank");
        anchorEl.rel = "noopener noreferrer";
        safeSetAttribute(anchorEl, "rel", "noopener noreferrer");
        const ariaLabel = `FSK suchen für „${subjectLabel}“ (öffnet neuen Tab)`;
        safeSetAttribute(anchorEl, "aria-label", ariaLabel);
        anchorEl.title = `Google-Suche öffnen: ${year ? `${title} ${year} FSK` : `${title} FSK`}`;
        setElementClass(anchorEl, "hidden", false);
    } else {
        anchorEl.href = "#";
        safeSetAttribute(anchorEl, "href", "#");
        anchorEl.title = "";
        if (typeof anchorEl.removeAttribute === "function") {
            anchorEl.removeAttribute("aria-label");
        }
        setElementClass(anchorEl, "hidden", true);
    }
    return url;
}

export function parseGenresInput(rawValue) {
    if (Array.isArray(rawValue)) {
        const seen = new Set();
        const result = [];
        for (const item of rawValue) {
            const cleaned = String(item ?? "").trim();
            if (!cleaned) continue;
            const key = cleaned.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                result.push(cleaned);
            }
        }
        return result;
    }
    if (rawValue === null || rawValue === undefined) return [];
    const parts = String(rawValue).split(/[,;]/);
    return parseGenresInput(parts);
}

export const parseGenres = parseGenresInput;

export function formatGenresValue(genres) {
    if (Array.isArray(genres)) {
        return parseGenresInput(genres).join(", ");
    }
    if (typeof genres === "string") {
        return parseGenresInput(genres).join(", ");
    }
    return "";
}

function normalizeSnapshot(data = {}) {
    return {
        title: String(data.title ?? data.name ?? "").trim(),
        year: String(data.year ?? "").trim(),
        plot: String(data.plot ?? data.overview ?? "").trim(),
        fsk: normalizeFskValue(data.fsk ?? data.mpaa ?? ""),
        genres: parseGenresInput(data.genres ?? data.genre ?? []),
    };
}

function fieldValuesEqual(fieldKey, a, b) {
    if (fieldKey === "genres") {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
        return a.every((val, idx) => val === b[idx]);
    }
    return String(a ?? "") === String(b ?? "");
}

function hasNonEmptyFieldValue(fieldKey, val) {
    if (fieldKey === "genres") {
        return Array.isArray(val) && val.length > 0;
    }
    return String(val ?? "").trim() !== "";
}

function snapshotsEqual(a, b) {
    if (!a || !b) return false;
    return ALL_FIELDS.every((key) => fieldValuesEqual(key, a[key], b[key]));
}

function safeSetAttribute(el, key, value) {
    if (el && typeof el.setAttribute === "function") {
        el.setAttribute(key, value);
    }
}

function normalizeSourceFieldKey(field) {
    const key = String(field || "").trim();
    if (key === "genres") return "genre";
    return SOURCE_BADGE_FIELDS.includes(key) ? key : "";
}

function createFieldWrapper(doc, labelText, fieldKey, inputEl, badgeEl = null, fieldBadgesContainer = null) {
    const wrapper = doc.createElement("div");
    syncElementClasses(wrapper, "mw-wizard-field", `mw-wizard-field-${fieldKey}`);
    safeSetAttribute(wrapper, "data-editor-field", fieldKey);

    const label = doc.createElement("label");
    syncElementClasses(label, "mw-wizard-label");
    if (inputEl.id) {
        safeSetAttribute(label, "for", inputEl.id);
    }
    label.textContent = labelText;
    if (badgeEl) {
        label.appendChild(badgeEl);
    }

    wrapper.appendChild(label);
    wrapper.appendChild(inputEl);
    if (fieldBadgesContainer) {
        wrapper.appendChild(fieldBadgesContainer);
    }
    return wrapper;
}

export function renderNfoEditor(container, initialData = {}, onChangeOrOptions = null, maybeOptions = {}) {
    if (!container) {
        throw new Error("renderNfoEditor requires a valid container element");
    }
    const directOnChange = typeof onChangeOrOptions === "function" ? onChangeOrOptions : null;
    const options = directOnChange
        ? (maybeOptions || {})
        : ((onChangeOrOptions && typeof onChangeOrOptions === "object") ? onChangeOrOptions : (maybeOptions || {}));
    const optionsOnChange = typeof options.onChange === "function" ? options.onChange : null;

    const doc = container.ownerDocument || document;
    const prefix = options.idPrefix || "mw-nfo-editor";
    const showSourceBadges = options.showSourceBadges === true;
    const titleLabelText = options.titleLabel || "Titel";

    container.innerHTML = "";

    const sourceBadges = {};
    const fieldSources = {
        title: "",
        year: "",
        fsk: "",
        genre: "",
        plot: "",
    };
    const fieldBadgeContainers = {};
    const providerBadgesByField = {
        title: {},
        year: {},
        genres: {},
        fsk: {},
        plot: {},
    };
    const selectedProvidersByField = {
        title: new Set(),
        year: new Set(),
        genres: new Set(),
        fsk: new Set(),
        plot: new Set(),
    };
    const initialSelectedProvidersByField = {
        title: new Set(),
        year: new Set(),
        genres: new Set(),
        fsk: new Set(),
        plot: new Set(),
    };
    let currentComparisonData = null;

    function createFieldBadgesContainer(fieldKey) {
        const badgesDiv = doc.createElement("div");
        badgesDiv.id = `${prefix}-badges-${fieldKey}`;
        syncElementClasses(badgesDiv, "mw-wizard-field-badges", "hidden");
        safeSetAttribute(badgesDiv, "data-field-badges", fieldKey);
        fieldBadgeContainers[fieldKey] = badgesDiv;
        return badgesDiv;
    }

    function createSourceBadge(sourceField) {
        if (!showSourceBadges) return null;
        const badge = doc.createElement("span");
        badge.className = "nfo-agent-source-badge";
        if (badge.classList && typeof badge.classList.add === "function") {
            badge.classList.add("nfo-agent-source-badge");
        }
        safeSetAttribute(badge, "data-source-field", sourceField);
        sourceBadges[sourceField] = badge;
        if (sourceField === "genre") {
            sourceBadges.genres = badge;
        }
        return badge;
    }

    const root = doc.createElement("div");
    root.className = "mw-wizard-nfo-editor";

    const topRow = doc.createElement("div");
    topRow.className = "mw-wizard-field-row";

    const titleInput = doc.createElement("input");
    titleInput.type = "text";
    titleInput.id = `${prefix}-title`;
    titleInput.className = "mw-wizard-input";
    titleInput.placeholder = "Filmtitel...";
    safeSetAttribute(titleInput, "data-field", "title");

    const yearInput = doc.createElement("input");
    yearInput.type = "text";
    yearInput.id = `${prefix}-year`;
    yearInput.className = "mw-wizard-input";
    yearInput.placeholder = "z. B. 2024";
    safeSetAttribute(yearInput, "data-field", "year");

    const titleFieldWrapper = createFieldWrapper(
        doc,
        titleLabelText,
        "title",
        titleInput,
        createSourceBadge("title"),
        createFieldBadgesContainer("title")
    );
    const titleLabel = titleFieldWrapper.children && titleFieldWrapper.children[0] ? titleFieldWrapper.children[0] : null;
    topRow.appendChild(titleFieldWrapper);
    topRow.appendChild(
        createFieldWrapper(doc, "Jahr", "year", yearInput, createSourceBadge("year"), createFieldBadgesContainer("year"))
    );

    const metaRow = doc.createElement("div");
    metaRow.className = "mw-wizard-field-row";

    const fskSelect = doc.createElement("select");
    fskSelect.id = `${prefix}-fsk`;
    fskSelect.className = "mw-wizard-select";
    safeSetAttribute(fskSelect, "data-field", "fsk");

    const fskOptions = [
        { value: "", label: "Keine Angabe" },
        { value: "0", label: "FSK 0" },
        { value: "6", label: "FSK 6" },
        { value: "12", label: "FSK 12" },
        { value: "16", label: "FSK 16" },
        { value: "18", label: "FSK 18" },
    ];
    for (const optDef of fskOptions) {
        const opt = doc.createElement("option");
        opt.value = optDef.value;
        opt.textContent = optDef.label;
        fskSelect.appendChild(opt);
    }

    const genresInput = doc.createElement("input");
    genresInput.type = "text";
    genresInput.id = `${prefix}-genres`;
    genresInput.className = "mw-wizard-input";
    genresInput.placeholder = "z. B. Drama, Sci-Fi";
    safeSetAttribute(genresInput, "data-field", "genres");

    const fskBadgesContainer = createFieldBadgesContainer("fsk");
    const fskFieldWrapper = createFieldWrapper(
        doc,
        "FSK",
        "fsk",
        fskSelect,
        createSourceBadge("fsk"),
        null
    );
    const fskLookupRow = doc.createElement("div");
    syncElementClasses(fskLookupRow, "mw-fsk-lookup-row");
    const fskLookupLink = doc.createElement("a");
    fskLookupLink.id = `${prefix}-fsk-lookup`;
    fskLookupLink.href = "#";
    fskLookupLink.target = "_blank";
    fskLookupLink.rel = "noopener noreferrer";
    fskLookupLink.textContent = "FSK suchen ↗";
    syncElementClasses(fskLookupLink, "mw-fsk-lookup-link", "hidden");
    safeSetAttribute(fskLookupLink, "href", "#");
    safeSetAttribute(fskLookupLink, "target", "_blank");
    safeSetAttribute(fskLookupLink, "rel", "noopener noreferrer");
    fskLookupRow.appendChild(fskLookupLink);
    fskFieldWrapper.appendChild(fskLookupRow);
    fskFieldWrapper.appendChild(fskBadgesContainer);

    metaRow.appendChild(
        createFieldWrapper(doc, "Genre", "genres", genresInput, createSourceBadge("genre"), createFieldBadgesContainer("genres"))
    );
    metaRow.appendChild(fskFieldWrapper);

    const plotTextarea = doc.createElement("textarea");
    plotTextarea.id = `${prefix}-plot`;
    plotTextarea.className = "mw-wizard-textarea";
    plotTextarea.rows = 3;
    plotTextarea.placeholder = "Handlung / Beschreibung...";
    safeSetAttribute(plotTextarea, "data-field", "plot");

    root.appendChild(topRow);
    root.appendChild(metaRow);
    root.appendChild(
        createFieldWrapper(doc, "Plot", "plot", plotTextarea, createSourceBadge("plot"), createFieldBadgesContainer("plot"))
    );
    container.appendChild(root);

    let baseline = normalizeSnapshot(initialData);
    let isInternalDomWrite = false;
    const touchedFields = new Set();
    const loadedFields = new Set();

    function getNonEmptyGenreProviders() {
        if (!currentComparisonData || !currentComparisonData.providers) return [];
        const result = [];
        for (const p of currentComparisonData.provider_order || []) {
            const entry = currentComparisonData.providers[p];
            if (entry && entry.status === "ok" && hasNonEmptyFieldValue("genres", entry.fields.genres)) {
                result.push(p);
            }
        }
        return result;
    }

    function updateFieldBadgeSelectionDom(fieldKey) {
        const badgeMap = providerBadgesByField[fieldKey] || {};
        const selectedSet = selectedProvidersByField[fieldKey] || new Set();
        const nonEmptyGenres = fieldKey === "genres" ? getNonEmptyGenreProviders() : [];
        for (const [prov, btn] of Object.entries(badgeMap)) {
            if (!btn || btn.disabled) continue;
            const isSel = (fieldKey === "genres" && prov === "all")
                ? (nonEmptyGenres.length >= 2 && nonEmptyGenres.every((p) => selectedSet.has(p)))
                : selectedSet.has(prov);
            setElementClass(btn, "selected", isSel);
            safeSetAttribute(btn, "aria-pressed", isSel ? "true" : "false");
        }
    }

    function instrumentElementValue(el, fieldKey) {
        if (!el) return;
        const proto = Object.getPrototypeOf(el);
        const desc = Object.getOwnPropertyDescriptor(el, "value")
            || (proto ? Object.getOwnPropertyDescriptor(proto, "value") : null);
        if (desc && typeof desc.get === "function" && typeof desc.set === "function") {
            Object.defineProperty(el, "value", {
                configurable: true,
                enumerable: desc.enumerable ?? true,
                get() {
                    return desc.get.call(this);
                },
                set(v) {
                    desc.set.call(this, v);
                    if (!isInternalDomWrite) {
                        touchedFields.add(fieldKey);
                        if (selectedProvidersByField[fieldKey]) {
                            selectedProvidersByField[fieldKey].clear();
                            updateFieldBadgeSelectionDom(fieldKey);
                        }
                        if (fieldKey === "title" || fieldKey === "year") {
                            refreshFskLookupLink();
                        }
                    }
                },
            });
        } else {
            let currentVal = String(el.value ?? "");
            Object.defineProperty(el, "value", {
                configurable: true,
                enumerable: true,
                get() {
                    return currentVal;
                },
                set(v) {
                    currentVal = String(v ?? "");
                    if (!isInternalDomWrite) {
                        touchedFields.add(fieldKey);
                        if (selectedProvidersByField[fieldKey]) {
                            selectedProvidersByField[fieldKey].clear();
                            updateFieldBadgeSelectionDom(fieldKey);
                        }
                        if (fieldKey === "title" || fieldKey === "year") {
                            refreshFskLookupLink();
                        }
                    }
                },
            });
        }
    }

    function refreshFskLookupLink() {
        syncFskLookupAnchor(fskLookupLink, titleInput.value, yearInput.value);
    }

    instrumentElementValue(titleInput, "title");
    instrumentElementValue(yearInput, "year");
    instrumentElementValue(plotTextarea, "plot");
    instrumentElementValue(fskSelect, "fsk");
    instrumentElementValue(genresInput, "genres");

    function applyValuesToDom(snap) {
        isInternalDomWrite = true;
        try {
            titleInput.value = snap.title;
            yearInput.value = snap.year;
            plotTextarea.value = snap.plot;
            fskSelect.value = snap.fsk;
            genresInput.value = formatGenresValue(snap.genres);
        } finally {
            isInternalDomWrite = false;
        }
        refreshFskLookupLink();
    }

    for (const key of ALL_FIELDS) {
        if (hasNonEmptyFieldValue(key, baseline[key]) || (initialData && Object.prototype.hasOwnProperty.call(initialData, key) && initialData[key] !== undefined)) {
            loadedFields.add(key);
        }
    }
    applyValuesToDom(baseline);

    function getValues() {
        const parsedGenres = parseGenresInput(genresInput.value);
        const result = {
            title: String(titleInput.value ?? "").trim(),
            year: String(yearInput.value ?? "").trim(),
            plot: String(plotTextarea.value ?? "").trim(),
            fsk: normalizeFskValue(fskSelect.value),
            genres: parsedGenres,
        };
        Object.defineProperty(result, "genre", {
            value: parsedGenres,
            enumerable: false,
            configurable: true,
        });
        return result;
    }

    function setValues(newData = {}, markClean = true, setOptions = {}) {
        const normalized = normalizeSnapshot(newData);
        applyValuesToDom(normalized);
        if (markClean) {
            baseline = normalized;
            touchedFields.clear();
            loadedFields.clear();
            if (Array.isArray(setOptions.loadedFields)) {
                for (const key of setOptions.loadedFields) {
                    if (ALL_FIELDS.includes(key)) loadedFields.add(key);
                }
            } else {
                for (const key of ALL_FIELDS) {
                    if (hasNonEmptyFieldValue(key, normalized[key]) || (newData && Object.prototype.hasOwnProperty.call(newData, key) && newData[key] !== undefined)) {
                        loadedFields.add(key);
                    }
                }
            }
        }
        return normalized;
    }

    function applyProviderMetadata(providerData = {}) {
        const currentVals = getValues();
        for (const key of ALL_FIELDS) {
            if (!fieldValuesEqual(key, currentVals[key], baseline[key])) {
                touchedFields.add(key);
            }
        }
        const providerSnap = normalizeSnapshot({
            title: (providerData.title !== undefined && providerData.title !== "") ? providerData.title : (providerData.name ?? baseline.title ?? ""),
            year: providerData.year ?? "",
            plot: providerData.plot ?? providerData.overview ?? "",
            fsk: providerData.fsk ?? providerData.mpaa ?? "",
            genres: providerData.genres ?? providerData.genre ?? [],
        });
        baseline = providerSnap;
        for (const key of ALL_FIELDS) {
            loadedFields.add(key);
        }
        const mergedDomValues = {
            title: touchedFields.has("title") ? currentVals.title : providerSnap.title,
            year: touchedFields.has("year") ? currentVals.year : providerSnap.year,
            plot: touchedFields.has("plot") ? currentVals.plot : providerSnap.plot,
            fsk: touchedFields.has("fsk") ? currentVals.fsk : providerSnap.fsk,
            genres: touchedFields.has("genres") ? currentVals.genres : providerSnap.genres,
        };
        applyValuesToDom(mergedDomValues);
        return getValues();
    }

    function resetToInitial() {
        applyValuesToDom(baseline);
        touchedFields.clear();
        for (const key of ALL_FIELDS) {
            selectedProvidersByField[key] = new Set(initialSelectedProvidersByField[key]);
            updateFieldBadgeSelectionDom(key);
        }
        return { ...baseline, genres: [...baseline.genres] };
    }

    function clearProviderComparison() {
        currentComparisonData = null;
        for (const key of ALL_FIELDS) {
            selectedProvidersByField[key].clear();
            initialSelectedProvidersByField[key].clear();
            providerBadgesByField[key] = {};
            const containerEl = fieldBadgeContainers[key];
            if (containerEl) {
                containerEl.innerHTML = "";
                setElementClass(containerEl, "hidden", true);
            }
        }
    }

    function getProviderComparison() {
        return currentComparisonData;
    }

    function notifyChangeListeners(changedFieldKey) {
        const sourceKey = changedFieldKey === "genres" ? "genre" : changedFieldKey;
        const currentValues = getValues();
        const dirty = isDirty();
        if (directOnChange) {
            directOnChange(currentValues, sourceKey, dirty);
        }
        if (optionsOnChange) {
            optionsOnChange(currentValues, dirty);
        }
    }

    function handleProviderBadgeClick(fieldKey, prov) {
        if (!currentComparisonData || !currentComparisonData.providers) return;
        if (fieldKey === "genres" && prov === "all") {
            const allProvs = getNonEmptyGenreProviders();
            if (allProvs.length === 0) return;
            selectedProvidersByField.genres = new Set(allProvs);
            const combined = [];
            for (const p of allProvs) {
                combined.push(...(currentComparisonData.providers[p].fields.genres || []));
            }
            const unionGenres = parseGenresInput(combined);
            isInternalDomWrite = true;
            try {
                genresInput.value = formatGenresValue(unionGenres);
            } finally {
                isInternalDomWrite = false;
            }
            touchedFields.add(fieldKey);
            updateFieldBadgeSelectionDom(fieldKey);
            if (showSourceBadges || directOnChange) {
                const activeLabels = Array.from(selectedProvidersByField.genres).map(formatProviderLabel);
                setFieldSource("genre", activeLabels.join(" + "));
            }
            notifyChangeListeners(fieldKey);
            return;
        }
        if (!currentComparisonData.providers[prov]) return;
        const entry = currentComparisonData.providers[prov];
        if (entry.status !== "ok" || !hasNonEmptyFieldValue(fieldKey, entry.fields[fieldKey])) return;

        if (fieldKey === "genres") {
            selectedProvidersByField.genres = new Set([prov]);
            const chosenGenres = parseGenresInput(entry.fields.genres || []);
            isInternalDomWrite = true;
            try {
                genresInput.value = formatGenresValue(chosenGenres);
            } finally {
                isInternalDomWrite = false;
            }
            if (fieldKey === "title" || fieldKey === "year") {
                refreshFskLookupLink();
            }
        } else {
            selectedProvidersByField[fieldKey] = new Set([prov]);
            const newVal = entry.fields[fieldKey];
            isInternalDomWrite = true;
            try {
                if (fieldKey === "title") titleInput.value = newVal;
                else if (fieldKey === "year") yearInput.value = newVal;
                else if (fieldKey === "plot") plotTextarea.value = newVal;
                else if (fieldKey === "fsk") fskSelect.value = newVal;
            } finally {
                isInternalDomWrite = false;
            }
            if (fieldKey === "title" || fieldKey === "year") {
                refreshFskLookupLink();
            }
        }

        touchedFields.add(fieldKey);
        updateFieldBadgeSelectionDom(fieldKey);
        const sourceKey = fieldKey === "genres" ? "genre" : fieldKey;
        if (showSourceBadges || directOnChange) {
            const activeLabels = Array.from(selectedProvidersByField[fieldKey]).map(formatProviderLabel);
            setFieldSource(sourceKey, activeLabels.join(" + ") || formatProviderLabel(prov));
        }
        notifyChangeListeners(fieldKey);
    }

    function setProviderComparison(comparisonData, _comparisonOptions = {}) {
        if (!comparisonData || typeof comparisonData !== "object" || !comparisonData.providers || typeof comparisonData.providers !== "object") {
            clearProviderComparison();
            return getValues();
        }

        const rawOrder = Array.isArray(comparisonData.provider_order) && comparisonData.provider_order.length > 0
            ? comparisonData.provider_order
            : Object.keys(comparisonData.providers);
        const providerOrder = [];
        const normalizedProviders = {};
        let hasAnyOkProvider = false;

        for (const rawProv of rawOrder) {
            const prov = String(rawProv || "").trim().toLowerCase() === "tmdb_movie"
                ? "tmdb"
                : String(rawProv || "").trim().toLowerCase();
            const rawEntry = comparisonData.providers[rawProv] ?? comparisonData.providers[prov];
            if (!prov || !rawEntry || providerOrder.includes(prov)) continue;
            providerOrder.push(prov);
            const isError = String(rawEntry.status || "").toLowerCase() === "error" || Boolean(rawEntry.error);
            if (!isError) hasAnyOkProvider = true;
            normalizedProviders[prov] = {
                provider: prov,
                movie_id: String(rawEntry.movie_id ?? rawEntry.id ?? ""),
                status: isError ? "error" : "ok",
                error: isError ? String(rawEntry.error || "Nicht erreichbar") : null,
                fields: isError ? normalizeSnapshot({}) : normalizeSnapshot(rawEntry.fields || rawEntry || {}),
            };
        }

        if (providerOrder.length === 0) {
            clearProviderComparison();
            return getValues();
        }

        currentComparisonData = {
            providers: normalizedProviders,
            provider_order: providerOrder,
        };

        const currentVals = getValues();
        for (const key of ALL_FIELDS) {
            if (!fieldValuesEqual(key, currentVals[key], baseline[key])) {
                touchedFields.add(key);
            }
        }

        if (hasAnyOkProvider) {
            const mergedBaseline = {
                title: "",
                year: "",
                plot: "",
                fsk: "",
                genres: [],
            };

            for (const fieldKey of ALTERNATIVE_FIELDS) {
                let winnerProv = null;
                for (const prov of providerOrder) {
                    const entry = normalizedProviders[prov];
                    if (entry.status === "ok" && hasNonEmptyFieldValue(fieldKey, entry.fields[fieldKey])) {
                        winnerProv = prov;
                        break;
                    }
                }
                if (winnerProv) {
                    mergedBaseline[fieldKey] = normalizedProviders[winnerProv].fields[fieldKey];
                    initialSelectedProvidersByField[fieldKey] = new Set([winnerProv]);
                } else {
                    mergedBaseline[fieldKey] = fieldKey === "title" ? (baseline.title || "") : "";
                    initialSelectedProvidersByField[fieldKey] = new Set();
                }
            }

            const genreContributors = [];
            const combinedGenres = [];
            for (const prov of providerOrder) {
                const entry = normalizedProviders[prov];
                if (entry.status === "ok" && hasNonEmptyFieldValue("genres", entry.fields.genres)) {
                    genreContributors.push(prov);
                    combinedGenres.push(...entry.fields.genres);
                }
            }
            mergedBaseline.genres = parseGenresInput(combinedGenres);
            initialSelectedProvidersByField.genres = new Set(genreContributors);

            for (const key of ALL_FIELDS) {
                loadedFields.add(key);
            }
            const preserveNonEmpty = Boolean(_comparisonOptions && _comparisonOptions.preserveNonEmptyFields);
            const mergedDomValues = {};
            const nextBaseline = { ...mergedBaseline };
            for (const key of ALL_FIELDS) {
                if (touchedFields.has(key)) {
                    selectedProvidersByField[key] = new Set();
                    mergedDomValues[key] = currentVals[key];
                } else if (preserveNonEmpty && hasNonEmptyFieldValue(key, currentVals[key])) {
                    const matchesMerged = fieldValuesEqual(key, currentVals[key], mergedBaseline[key]);
                    selectedProvidersByField[key] = matchesMerged
                        ? new Set(initialSelectedProvidersByField[key])
                        : new Set();
                    mergedDomValues[key] = currentVals[key];
                    nextBaseline[key] = currentVals[key];
                } else {
                    selectedProvidersByField[key] = new Set(initialSelectedProvidersByField[key]);
                    mergedDomValues[key] = mergedBaseline[key];
                    if (showSourceBadges) {
                        const sourceKey = key === "genres" ? "genre" : key;
                        const labels = Array.from(selectedProvidersByField[key]).map(formatProviderLabel);
                        if (labels.length > 0) setFieldSource(sourceKey, labels.join(" + "));
                    }
                }
            }
            baseline = normalizeSnapshot(nextBaseline);
            applyValuesToDom(mergedDomValues);
        } else {
            for (const key of ALL_FIELDS) {
                selectedProvidersByField[key] = new Set();
                initialSelectedProvidersByField[key] = new Set();
            }
        }

        for (const fieldKey of ALL_FIELDS) {
            const badgeContainer = fieldBadgeContainers[fieldKey];
            providerBadgesByField[fieldKey] = {};
            if (!badgeContainer) continue;
            badgeContainer.innerHTML = "";
            setElementClass(badgeContainer, "hidden", false);

            for (const prov of providerOrder) {
                const entry = normalizedProviders[prov];
                const provLabel = formatProviderLabel(prov);
                const val = entry.fields[fieldKey];
                const isErr = entry.status === "error";
                const isEmpty = !isErr && !hasNonEmptyFieldValue(fieldKey, val);
                const isSelected = !isErr && !isEmpty && selectedProvidersByField[fieldKey].has(prov);

                let displayValue = "";
                if (isErr) {
                    displayValue = `${provLabel}: nicht erreichbar`;
                } else if (isEmpty) {
                    displayValue = fieldKey === "fsk" ? `${provLabel}: keine FSK` : `${provLabel}: keine Daten`;
                } else if (fieldKey === "fsk") {
                    displayValue = `FSK ${val}`;
                } else if (fieldKey === "genres") {
                    displayValue = formatGenresValue(val);
                } else {
                    displayValue = String(val);
                }

                const badgeBtn = doc.createElement("button");
                badgeBtn.type = "button";
                safeSetAttribute(badgeBtn, "data-provider", prov);
                safeSetAttribute(badgeBtn, "data-field", fieldKey);
                safeSetAttribute(badgeBtn, "aria-pressed", isSelected ? "true" : "false");

                const classes = ["mw-wizard-provider-badge"];
                if (isErr) {
                    classes.push("error", "mw-wizard-badge-error");
                    badgeBtn.disabled = true;
                    safeSetAttribute(badgeBtn, "disabled", "disabled");
                } else if (isEmpty) {
                    classes.push("empty", "mw-wizard-badge-empty");
                    badgeBtn.disabled = true;
                    safeSetAttribute(badgeBtn, "disabled", "disabled");
                } else if (isSelected) {
                    classes.push("selected");
                }
                syncElementClasses(badgeBtn, ...classes);

                const nameSpan = doc.createElement("span");
                syncElementClasses(nameSpan, "mw-wizard-provider-name");
                nameSpan.textContent = provLabel;

                const valSpan = doc.createElement("span");
                syncElementClasses(valSpan, "mw-wizard-provider-value");
                valSpan.textContent = displayValue;

                badgeBtn.appendChild(nameSpan);
                badgeBtn.appendChild(valSpan);

                badgeBtn.addEventListener("click", () => {
                    if (isErr || isEmpty || badgeBtn.disabled) return;
                    handleProviderBadgeClick(fieldKey, prov);
                });

                badgeContainer.appendChild(badgeBtn);
                providerBadgesByField[fieldKey][prov] = badgeBtn;
            }

            if (fieldKey === "genres") {
                const nonEmptyGenres = getNonEmptyGenreProviders();
                if (nonEmptyGenres.length >= 2) {
                    const isAllSelected = nonEmptyGenres.every((p) => selectedProvidersByField.genres.has(p));
                    const combineBtn = doc.createElement("button");
                    combineBtn.type = "button";
                    safeSetAttribute(combineBtn, "data-provider", "all");
                    safeSetAttribute(combineBtn, "data-field", "genres");
                    safeSetAttribute(combineBtn, "aria-pressed", isAllSelected ? "true" : "false");
                    const combineClasses = ["mw-wizard-provider-badge", "mw-wizard-provider-badge-combine"];
                    if (isAllSelected) combineClasses.push("selected");
                    syncElementClasses(combineBtn, ...combineClasses);

                    const nameSpan = doc.createElement("span");
                    syncElementClasses(nameSpan, "mw-wizard-provider-name");
                    nameSpan.textContent = "Kombinieren";

                    const valSpan = doc.createElement("span");
                    syncElementClasses(valSpan, "mw-wizard-provider-value");
                    valSpan.textContent = "Beide Quellen";

                    combineBtn.appendChild(nameSpan);
                    combineBtn.appendChild(valSpan);
                    combineBtn.addEventListener("click", () => {
                        if (combineBtn.disabled) return;
                        handleProviderBadgeClick("genres", "all");
                    });

                    badgeContainer.appendChild(combineBtn);
                    providerBadgesByField.genres.all = combineBtn;
                }
            }
        }

        return getValues();
    }

    function isDirty() {
        return !snapshotsEqual(getValues(), baseline);
    }

    function buildMovieOverrides() {
        const vals = getValues();
        return {
            title: vals.title,
            year: vals.year,
            plot: vals.plot,
            fsk: vals.fsk,
            genres: vals.genres,
        };
    }

    function buildWizardMovieOverrides() {
        const vals = getValues();
        const movie = {};
        for (const key of ALL_FIELDS) {
            if (!fieldValuesEqual(key, vals[key], baseline[key])) {
                touchedFields.add(key);
            }
            const val = vals[key];
            if (hasNonEmptyFieldValue(key, val)) {
                movie[key] = val;
            } else if (hasNonEmptyFieldValue(key, baseline[key]) || touchedFields.has(key)) {
                movie[key] = val;
            }
        }
        return { movie };
    }

    function getNfoOverrides() {
        return {
            movie: buildMovieOverrides(),
        };
    }

    function setFieldSource(field, labelText = "") {
        const key = normalizeSourceFieldKey(field);
        if (!key) return;
        const text = String(labelText ?? "");
        fieldSources[key] = text;
        if (sourceBadges[key]) {
            sourceBadges[key].textContent = text;
        }
    }

    function getFieldSource(field) {
        const key = normalizeSourceFieldKey(field);
        if (!key) return "";
        if (sourceBadges[key]) {
            return String(sourceBadges[key].textContent ?? "");
        }
        return fieldSources[key] || "";
    }

    function clearFieldSources(defaultText = "") {
        for (const key of SOURCE_BADGE_FIELDS) {
            setFieldSource(key, defaultText);
        }
    }

    const bindFieldEvents = (el, fieldKey) => {
        if (!el || typeof el.addEventListener !== "function") return;
        const sourceKey = fieldKey === "genres" ? "genre" : fieldKey;
        const handler = () => {
            touchedFields.add(fieldKey);
            if (selectedProvidersByField[fieldKey]) {
                selectedProvidersByField[fieldKey].clear();
                updateFieldBadgeSelectionDom(fieldKey);
            }
            if (showSourceBadges || directOnChange) {
                setFieldSource(sourceKey, "manuell");
            }
            if (fieldKey === "title" || fieldKey === "year") {
                refreshFskLookupLink();
            }
            const currentValues = getValues();
            const dirty = isDirty();
            if (directOnChange) {
                directOnChange(currentValues, sourceKey, dirty);
            }
            if (optionsOnChange) {
                optionsOnChange(currentValues, dirty);
            }
        };
        el.addEventListener("input", handler);
        el.addEventListener("change", handler);
    };

    bindFieldEvents(titleInput, "title");
    bindFieldEvents(yearInput, "year");
    bindFieldEvents(plotTextarea, "plot");
    bindFieldEvents(fskSelect, "fsk");
    bindFieldEvents(genresInput, "genres");

    const controller = {
        container,
        elements: {
            title: titleInput,
            year: yearInput,
            plot: plotTextarea,
            fsk: fskSelect,
            genres: genresInput,
            titleInput,
            yearInput,
            plotInput: plotTextarea,
            fskSelect,
            genreInput: genresInput,
            titleLabel,
            fskLookupLink,
            sourceBadges,
            fieldBadges: fieldBadgeContainers,
            providerBadges: providerBadgesByField,
        },
        sourceBadges,
        fieldBadges: fieldBadgeContainers,
        providerBadges: providerBadgesByField,
        getValues,
        setValues,
        applyProviderMetadata,
        setProviderComparison,
        getProviderComparison,
        clearProviderComparison,
        resetToInitial,
        isDirty,
        buildMovieOverrides,
        buildWizardMovieOverrides,
        getNfoOverrides,
        setFieldSource,
        getFieldSource,
        clearFieldSources,
    };

    container._nfoEditor = controller;
    return controller;
}

export function getNfoEditorValues(target) {
    if (!target) {
        return { title: "", year: "", plot: "", fsk: "", genres: [] };
    }
    if (typeof target.getValues === "function") {
        return target.getValues();
    }
    if (target._nfoEditor && typeof target._nfoEditor.getValues === "function") {
        return target._nfoEditor.getValues();
    }
    return normalizeSnapshot(target);
}

export function buildMovieNfoOverrides(target) {
    const vals = getNfoEditorValues(target);
    return {
        movie: {
            title: vals.title,
            year: vals.year,
            plot: vals.plot,
            fsk: vals.fsk,
            genres: vals.genres,
        },
    };
}

export function buildWizardMovieOverrides(target) {
    if (target && typeof target.buildWizardMovieOverrides === "function") {
        return target.buildWizardMovieOverrides();
    }
    if (target && target._nfoEditor && typeof target._nfoEditor.buildWizardMovieOverrides === "function") {
        return target._nfoEditor.buildWizardMovieOverrides();
    }
    return buildMovieNfoOverrides(target);
}

// ==========================================================================
// ROADMAP #112: Sammlungs-Fuzzy-Suche, Chip-Multi-Select & native <dialog>
// ==========================================================================

const COLLECTION_CONTROL_RE = /[\x00-\x1f\x7f]/g;
const COLLECTION_TMDB_ID_RE = /^\d{1,12}$/;
const COLLECTION_NAME_MAX = 200;
const COLLECTION_DESC_MAX = 2000;

let sharedCollectionsCache = [];
let sharedCollectionsLoaded = false;
let sharedCollectionsInFlight = null;
const mountedCollectionPickers = new Set();
let activeManageDialogRefresh = null;

function createColEl(doc, tag, opts = {}, children = []) {
    const el = doc.createElement(tag);
    if (opts.id) el.id = opts.id;
    if (opts.cls) syncElementClasses(el, ...String(opts.cls).split(/\s+/).filter(Boolean));
    if (opts.type) el.type = opts.type;
    if (opts.placeholder !== undefined) el.placeholder = opts.placeholder;
    if (opts.value !== undefined) el.value = opts.value;
    if (opts.rows !== undefined) el.rows = opts.rows;
    if (opts.maxLength !== undefined) el.maxLength = opts.maxLength;
    if (opts.text !== undefined) el.textContent = opts.text;
    if (opts.attrs) {
        for (const [k, v] of Object.entries(opts.attrs)) safeSetAttribute(el, k, String(v));
    }
    for (const child of children) {
        if (child) el.appendChild(child);
    }
    return el;
}

function cleanCollectionName(rawName) {
    return String(rawName ?? "").replace(COLLECTION_CONTROL_RE, "").trim();
}

function cleanTmdbCollectionId(rawId) {
    if (rawId === null || rawId === undefined || typeof rawId === "boolean") return null;
    const cleaned = String(rawId).trim();
    return COLLECTION_TMDB_ID_RE.test(cleaned) ? cleaned : null;
}

export function normalizeCollectionsSelection(rawList) {
    if (!Array.isArray(rawList)) return [];
    const result = [];
    const indexByKey = new Map();
    for (const rawItem of rawList) {
        let name = "";
        let tmdbId = null;
        if (typeof rawItem === "string") {
            name = cleanCollectionName(rawItem);
        } else if (rawItem && typeof rawItem === "object") {
            name = cleanCollectionName(rawItem.name ?? rawItem.title ?? "");
            tmdbId = cleanTmdbCollectionId(rawItem.tmdb_collection_id ?? rawItem.tmdbcolid ?? null);
        }
        if (!name) continue;
        const key = name.toLowerCase();
        if (indexByKey.has(key)) {
            const existing = result[indexByKey.get(key)];
            if (!existing.tmdb_collection_id && tmdbId) existing.tmdb_collection_id = tmdbId;
            continue;
        }
        indexByKey.set(key, result.length);
        result.push({ name, tmdb_collection_id: tmdbId });
    }
    return result;
}

export function collectionsListsEqual(listA, listB) {
    const a = normalizeCollectionsSelection(listA);
    const b = normalizeCollectionsSelection(listB);
    if (a.length !== b.length) return false;
    return a.every((it, idx) => (
        it.name.toLowerCase() === b[idx].name.toLowerCase()
        && (it.tmdb_collection_id || null) === (b[idx].tmdb_collection_id || null)
    ));
}

function normalizeCollectionProfile(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = cleanCollectionName(raw.name);
    if (!name) return null;
    return {
        id: String(raw.id || ""),
        name,
        description: String(raw.description ?? "").trim(),
        tmdb_collection_id: cleanTmdbCollectionId(raw.tmdb_collection_id),
        created_at: String(raw.created_at || ""),
        updated_at: String(raw.updated_at || raw.created_at || ""),
        emby_id: raw.emby_id ?? null,
        sync_state: String(raw.sync_state || "local"),
        connector_hint: String(raw.connector_hint || ""),
        cover_artwork_id: raw.cover_artwork_id ?? null,
        backdrop_artwork_id: raw.backdrop_artwork_id ?? null,
        items: Array.isArray(raw.items) ? raw.items.map((it) => ({ ...it })) : [],
    };
}

function sortCollectionsByRecency(list) {
    return list.slice().sort((a, b) => {
        const ua = String(a?.updated_at || "");
        const ub = String(b?.updated_at || "");
        if (ua !== ub) return ub.localeCompare(ua);
        return String(a?.name || "").localeCompare(String(b?.name || ""), "de");
    });
}

function normalizeFuzzyText(rawText) {
    return String(rawText ?? "")
        .normalize("NFC")
        .toLowerCase()
        .replace(/ä/g, "ae")
        .replace(/ö/g, "oe")
        .replace(/ü/g, "ue")
        .replace(/ß/g, "ss")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[-_.]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function computeSubsequenceScore(compactQuery, compactTarget) {
    if (!compactQuery) return -1;
    let qIdx = 0;
    let firstIdx = -1;
    let lastIdx = -1;
    for (let tIdx = 0; tIdx < compactTarget.length && qIdx < compactQuery.length; tIdx += 1) {
        if (compactTarget[tIdx] === compactQuery[qIdx]) {
            if (firstIdx === -1) firstIdx = tIdx;
            lastIdx = tIdx;
            qIdx += 1;
        }
    }
    return qIdx === compactQuery.length ? (firstIdx * 1000 + (lastIdx - firstIdx + 1)) : -1;
}

export function fuzzyFilterCollections(collections, query = "", excludedNames = []) {
    const source = Array.isArray(collections) ? collections : [];
    const excludedSet = new Set();
    if (excludedNames && typeof excludedNames[Symbol.iterator] === "function") {
        for (const entry of excludedNames) {
            const cleaned = cleanCollectionName(typeof entry === "string" ? entry : entry?.name);
            if (cleaned) excludedSet.add(cleaned.toLowerCase());
        }
    }
    const candidates = source.filter((item) => {
        const name = cleanCollectionName(item?.name);
        return Boolean(name) && !excludedSet.has(name.toLowerCase());
    });
    const normQuery = normalizeFuzzyText(query);
    if (!normQuery) return sortCollectionsByRecency(candidates);

    const compactQuery = normQuery.replace(/\s+/g, "");
    const queryWords = normQuery.split(" ").filter(Boolean);
    const scored = [];
    for (const item of candidates) {
        const normName = normalizeFuzzyText(item.name);
        const compactName = normName.replace(/\s+/g, "");
        const words = normName.split(" ").filter(Boolean);
        let tier = -1;
        let subRank = 0;

        if (normName === normQuery) {
            tier = 0;
            subRank = 0;
        } else if (normName.startsWith(normQuery)) {
            tier = 0;
            subRank = 1;
        } else if (words.some((w) => w.startsWith(normQuery))) {
            tier = 0;
            subRank = 2;
        } else if (queryWords.length > 1 && queryWords.every((qw) => words.some((w) => w.startsWith(qw)))) {
            tier = 0;
            subRank = 3;
        } else {
            const subIdx = normName.indexOf(normQuery);
            if (subIdx !== -1) {
                tier = 1;
                subRank = subIdx;
            } else {
                const seqScore = computeSubsequenceScore(compactQuery, compactName);
                if (seqScore !== -1) {
                    tier = 2;
                    subRank = seqScore;
                }
            }
        }
        if (tier !== -1) scored.push({ item, tier, subRank });
    }
    scored.sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier;
        if (a.subRank !== b.subRank) return a.subRank - b.subRank;
        const ua = String(a.item?.updated_at || "");
        const ub = String(b.item?.updated_at || "");
        if (ua !== ub) return ub.localeCompare(ua);
        return String(a.item?.name || "").localeCompare(String(b.item?.name || ""), "de");
    });
    return scored.map((entry) => entry.item);
}

function notifyMountedPickers(eventInfo = { type: "refresh" }) {
    for (const picker of mountedCollectionPickers) {
        try {
            if (picker && typeof picker._handleCacheEvent === "function") picker._handleCacheEvent(eventInfo);
        } catch (err) {
            if (typeof console !== "undefined" && typeof console.warn === "function") {
                console.warn("[Sammlungen] Picker-Synchronisation fehlgeschlagen:", err);
            }
        }
    }
    if (typeof activeManageDialogRefresh === "function") {
        try { activeManageDialogRefresh(); } catch (_) {}
    }
}

export function getCachedCollections() {
    return sharedCollectionsCache.map((c) => ({
        ...c,
        items: Array.isArray(c.items) ? c.items.map((it) => ({ ...it })) : [],
    }));
}

export function setCachedCollections(list) {
    const normalized = Array.isArray(list) ? list.map(normalizeCollectionProfile).filter(Boolean) : [];
    sharedCollectionsCache = sortCollectionsByRecency(normalized);
    sharedCollectionsLoaded = true;
    notifyMountedPickers({ type: "refresh" });
}

export function upsertCollectionInCache(rawCollection, { previousName = "" } = {}) {
    const normalized = normalizeCollectionProfile(rawCollection);
    if (!normalized) return null;
    const prevKey = cleanCollectionName(previousName).toLowerCase();
    const nextList = sharedCollectionsCache.filter((c) => (
        !(normalized.id && c.id && c.id === normalized.id)
        && !(prevKey && c.name.toLowerCase() === prevKey)
        && c.name.toLowerCase() !== normalized.name.toLowerCase()
    ));
    nextList.push(normalized);
    sharedCollectionsCache = sortCollectionsByRecency(nextList);
    notifyMountedPickers(
        prevKey && prevKey !== normalized.name.toLowerCase()
            ? { type: "rename", oldName: previousName, collection: normalized }
            : { type: "upsert", collection: normalized }
    );
    return normalized;
}

export function removeCollectionFromCache(collectionId, collectionName = "") {
    const targetId = String(collectionId || "");
    const targetKey = cleanCollectionName(collectionName).toLowerCase();
    const removed = sharedCollectionsCache.find(
        (c) => (targetId && c.id === targetId) || (targetKey && c.name.toLowerCase() === targetKey)
    );
    const removedName = removed ? removed.name : cleanCollectionName(collectionName);
    sharedCollectionsCache = sharedCollectionsCache.filter((c) => (
        !(targetId && c.id === targetId) && !(targetKey && c.name.toLowerCase() === targetKey)
    ));
    notifyMountedPickers({ type: "delete", id: targetId, name: removedName });
}

export function resetCollectionsCache() {
    sharedCollectionsCache = [];
    sharedCollectionsLoaded = false;
    sharedCollectionsInFlight = null;
    mountedCollectionPickers.clear();
    activeManageDialogRefresh = null;
}

export async function ensureCollectionsLoaded(fetchFn, { force = false } = {}) {
    if (!force && sharedCollectionsLoaded) {
        return { ok: true, collections: getCachedCollections(), error: "" };
    }
    const activeFetch = typeof fetchFn === "function"
        ? fetchFn
        : (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    if (!activeFetch) {
        return { ok: false, collections: getCachedCollections(), error: "Netzwerkzugriff für Sammlungen ist nicht verfügbar." };
    }
    if (sharedCollectionsInFlight && !force) return sharedCollectionsInFlight;

    const reqPromise = (async () => {
        try {
            const response = await activeFetch("/api/collections");
            if (!response || !response.ok) {
                throw new Error(`Sammlungen konnten nicht geladen werden (HTTP ${response?.status ?? "Fehler"}).`);
            }
            const data = typeof response.json === "function" ? await response.json() : null;
            if (!data || !Array.isArray(data.collections)) {
                throw new Error("Unerwartete Serverantwort beim Laden der Sammlungen.");
            }
            setCachedCollections(data.collections);
            return { ok: true, collections: getCachedCollections(), error: "" };
        } catch (err) {
            const message = err?.message ? String(err.message) : "Sammlungen konnten nicht geladen werden.";
            if (typeof console !== "undefined" && typeof console.warn === "function") {
                console.warn("[Sammlungen]", message);
            }
            return { ok: false, collections: getCachedCollections(), error: message };
        } finally {
            if (sharedCollectionsInFlight === reqPromise) sharedCollectionsInFlight = null;
        }
    })();
    sharedCollectionsInFlight = reqPromise;
    return reqPromise;
}

function showNativeDialogSafe(dialog) {
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
    } else {
        dialog.open = true;
        safeSetAttribute(dialog, "open", "");
    }
}

function closeNativeDialogSafe(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === "function") {
        if (dialog.open) dialog.close();
    } else {
        dialog.open = false;
        if (typeof dialog.removeAttribute === "function") dialog.removeAttribute("open");
    }
}

function getCollectionInitials(name) {
    const cleaned = cleanCollectionName(name);
    if (!cleaned) return "S";
    const words = cleaned.split(/[\s\-_.]+/).filter(Boolean);
    return words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : cleaned.slice(0, 2).toUpperCase();
}

function formatCollectionMediaSummary(items) {
    const list = Array.isArray(items) ? items : [];
    if (list.length === 0) return "0 Medien";
    let movies = 0;
    let dokus = 0;
    let shows = 0;
    for (const item of list) {
        const mt = String(item?.media_type || "movie").trim().toLowerCase();
        if (mt === "doku") dokus += 1;
        else if (mt === "tvshow") shows += 1;
        else movies += 1;
    }
    const parts = [];
    if (movies > 0) parts.push(`${movies} ${movies === 1 ? "Film" : "Filme"}`);
    if (dokus > 0) parts.push(`${dokus} ${dokus === 1 ? "Doku" : "Dokus"}`);
    if (shows > 0) parts.push(`${shows} ${shows === 1 ? "Serie" : "Serien"}`);
    const totalLabel = `${list.length} ${list.length === 1 ? "Medium" : "Medien"}`;
    return parts.length > 0 ? `${totalLabel} · ${parts.join(", ")}` : totalLabel;
}

function getPathBasename(rawPath) {
    const parts = String(rawPath || "").replace(/\\/g, "/").split("/").filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : String(rawPath || "");
}

function ensureCollectionsNewDialogDom(doc) {
    let dialog = typeof doc.getElementById === "function" ? doc.getElementById("collections-new-dialog") : null;
    if (dialog) return dialog;
    dialog = createColEl(doc, "dialog", {
        id: "collections-new-dialog",
        cls: "mw-collections-dialog mw-collections-new-dialog",
        attrs: { "aria-labelledby": "collections-new-title" },
    }, [
        createColEl(doc, "div", { cls: "mw-collections-dialog-header" }, [
            createColEl(doc, "h2", { id: "collections-new-title", cls: "mw-collections-dialog-title", text: "Neue Sammlung anlegen" }),
            createColEl(doc, "button", { id: "btn-collections-new-close", type: "button", cls: "btn btn-secondary btn-sm mw-collections-close-btn", text: "×", attrs: { "aria-label": "Dialog schließen" } }),
        ]),
        createColEl(doc, "form", { id: "collections-new-form", cls: "mw-collections-dialog-body", attrs: { novalidate: "" } }, [
            createColEl(doc, "div", { cls: "mw-collections-form-field" }, [
                createColEl(doc, "label", { cls: "mw-collections-form-label", text: "Name", attrs: { for: "collections-new-name" } }),
                createColEl(doc, "input", {
                    id: "collections-new-name",
                    type: "text",
                    cls: "mw-collections-form-input",
                    maxLength: COLLECTION_NAME_MAX,
                    placeholder: "z. B. James Bond-Reihe",
                    attrs: { maxlength: COLLECTION_NAME_MAX, required: "", autocomplete: "off", "aria-describedby": "collections-new-name-error" },
                }),
                createColEl(doc, "div", { id: "collections-new-name-error", cls: "mw-collections-field-error hidden", attrs: { role: "alert" } }),
            ]),
            createColEl(doc, "div", { cls: "mw-collections-form-field" }, [
                createColEl(doc, "label", { cls: "mw-collections-form-label", text: "Beschreibung (optional)", attrs: { for: "collections-new-description" } }),
                createColEl(doc, "textarea", {
                    id: "collections-new-description",
                    cls: "mw-collections-form-textarea",
                    rows: 3,
                    maxLength: COLLECTION_DESC_MAX,
                    placeholder: "Optionale Beschreibung der Sammlung…",
                    attrs: { rows: 3, maxlength: COLLECTION_DESC_MAX },
                }),
                createColEl(doc, "p", {
                    id: "collections-new-description-hint",
                    cls: "mw-collections-hint",
                    text: "Sammlungs-Beschreibungen werden lokal im Profil gespeichert und bei aktiver Emby-Anbindung beim Abgleich an Emby übertragen.",
                }),
            ]),
            createColEl(doc, "div", { id: "collections-new-form-error", cls: "mw-collections-form-error hidden", attrs: { role: "alert" } }),
            createColEl(doc, "div", { cls: "mw-collections-dialog-footer" }, [
                createColEl(doc, "button", { id: "btn-collections-new-cancel", type: "button", cls: "btn btn-secondary", text: "Abbrechen" }),
                createColEl(doc, "button", { id: "btn-collections-new-submit", type: "submit", cls: "btn btn-primary", text: "Sammlung anlegen" }),
            ]),
        ]),
    ]);
    if (doc.body && typeof doc.body.appendChild === "function") doc.body.appendChild(dialog);
    return dialog;
}

function ensureCollectionsManageDialogDom(doc) {
    let dialog = typeof doc.getElementById === "function" ? doc.getElementById("collections-manage-dialog") : null;
    if (dialog) return dialog;
    dialog = createColEl(doc, "dialog", {
        id: "collections-manage-dialog",
        cls: "mw-collections-dialog mw-collections-manage-dialog",
        attrs: { "aria-labelledby": "collections-manage-title" },
    }, [
        createColEl(doc, "div", { cls: "mw-collections-dialog-header" }, [
            createColEl(doc, "h2", { id: "collections-manage-title", cls: "mw-collections-dialog-title", text: "Sammlungen verwalten" }),
            createColEl(doc, "button", { id: "btn-collections-manage-close", type: "button", cls: "btn btn-secondary btn-sm mw-collections-close-btn", text: "×", attrs: { "aria-label": "Sammlungen-Verwaltung schließen" } }),
        ]),
        createColEl(doc, "div", { cls: "mw-collections-manage-toolbar" }, [
            createColEl(doc, "input", {
                id: "collections-manage-search",
                type: "search",
                cls: "mw-collections-form-input mw-collections-manage-search",
                placeholder: "Sammlungen filtern…",
                attrs: { "aria-label": "Sammlungen filtern", autocomplete: "off" },
            }),
            createColEl(doc, "div", { cls: "mw-collections-manage-toolbar-actions" }, [
                createColEl(doc, "button", { id: "btn-collections-emby-sync", type: "button", cls: "btn btn-secondary btn-sm", text: "Jetzt mit Emby abgleichen" }),
                createColEl(doc, "button", { id: "btn-collections-emby-import", type: "button", cls: "btn btn-secondary btn-sm", text: "Aus Emby importieren…" }),
                createColEl(doc, "button", { id: "btn-collections-manage-new", type: "button", cls: "btn btn-primary btn-sm", text: "+ Neue Sammlung" }),
            ]),
        ]),
        createColEl(doc, "div", { id: "collections-manage-status", cls: "mw-collections-status hidden", attrs: { role: "status", "aria-live": "polite" } }),
        createColEl(doc, "div", { id: "collections-manage-list", cls: "mw-collections-manage-list" }),
        createColEl(doc, "div", { cls: "mw-collections-dialog-footer" }, [
            createColEl(doc, "button", { id: "btn-collections-manage-done", type: "button", cls: "btn btn-secondary", text: "Schließen" }),
        ]),
    ]);
    if (doc.body && typeof doc.body.appendChild === "function") doc.body.appendChild(dialog);
    return dialog;
}

export function openCollectionsNewDialog(options = {}) {
    const doc = options.document || (typeof document !== "undefined" ? document : null);
    if (!doc) return null;
    const dialog = ensureCollectionsNewDialogDom(doc);
    const getById = (id) => (typeof doc.getElementById === "function" ? doc.getElementById(id) : null);
    const form = getById("collections-new-form");
    const nameInput = getById("collections-new-name");
    const nameError = getById("collections-new-name-error");
    const descInput = getById("collections-new-description");
    const formError = getById("collections-new-form-error");
    const closeBtn = getById("btn-collections-new-close");
    const cancelBtn = getById("btn-collections-new-cancel");
    const submitBtn = getById("btn-collections-new-submit");

    dialog._mwNewState = {
        fetchFn: options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null),
        onCreated: typeof options.onCreated === "function" ? options.onCreated : null,
        tmdbCollectionId: cleanTmdbCollectionId(options.tmdbCollectionId),
        submitting: false,
    };

    const setFieldError = (msg) => {
        if (nameError) {
            nameError.textContent = msg || "";
            setElementClass(nameError, "hidden", !msg);
        }
        if (nameInput) safeSetAttribute(nameInput, "aria-invalid", msg ? "true" : "false");
    };
    const setFormError = (msg) => {
        if (formError) {
            formError.textContent = msg || "";
            setElementClass(formError, "hidden", !msg);
        }
    };
    const validateName = () => {
        const cleaned = cleanCollectionName(nameInput ? nameInput.value : "");
        if (!cleaned) {
            setFieldError("Bitte gib einen Sammlungsnamen ein.");
            return null;
        }
        if (cleaned.length > COLLECTION_NAME_MAX) {
            setFieldError(`Der Name darf maximal ${COLLECTION_NAME_MAX} Zeichen lang sein.`);
            return null;
        }
        setFieldError("");
        return cleaned;
    };

    if (!dialog._mwNewListenersBound) {
        dialog._mwNewListenersBound = true;
        const handleClose = () => closeNativeDialogSafe(dialog);
        closeBtn?.addEventListener?.("click", handleClose);
        cancelBtn?.addEventListener?.("click", handleClose);
        nameInput?.addEventListener?.("blur", () => validateName());
        nameInput?.addEventListener?.("input", () => { setFieldError(""); setFormError(""); });
        descInput?.addEventListener?.("input", () => setFormError(""));
        form?.addEventListener?.("submit", async (e) => {
            e?.preventDefault?.();
            const st = dialog._mwNewState || {};
            if (st.submitting) return;
            setFormError("");
            const validName = validateName();
            if (!validName) {
                nameInput?.focus?.();
                return;
            }
            const description = String(descInput ? descInput.value : "").trim();
            if (description.length > COLLECTION_DESC_MAX) {
                setFormError(`Die Beschreibung darf maximal ${COLLECTION_DESC_MAX} Zeichen lang sein.`);
                return;
            }
            const activeFetch = st.fetchFn || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
            if (!activeFetch) {
                setFormError("Netzwerkzugriff ist nicht verfügbar.");
                return;
            }
            st.submitting = true;
            if (submitBtn) submitBtn.disabled = true;
            try {
                const body = { name: validName, description };
                if (st.tmdbCollectionId) body.tmdb_collection_id = st.tmdbCollectionId;
                const res = await activeFetch("/api/collections", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body),
                });
                const data = res && typeof res.json === "function" ? await res.json() : null;
                if (!res || !res.ok || !data || !data.collection) {
                    setFormError((data && (data.error || data.message)) || `Sammlung konnte nicht angelegt werden (HTTP ${res?.status ?? "Fehler"}).`);
                    return;
                }
                const saved = upsertCollectionInCache(data.collection);
                closeNativeDialogSafe(dialog);
                if (typeof st.onCreated === "function" && saved) st.onCreated(saved);
            } catch (err) {
                setFormError(err?.message ? String(err.message) : "Netzwerkfehler beim Anlegen der Sammlung.");
            } finally {
                st.submitting = false;
                if (submitBtn) submitBtn.disabled = false;
            }
        });
    }

    if (nameInput) nameInput.value = cleanCollectionName(options.initialName || "");
    if (descInput) descInput.value = String(options.initialDescription || "");
    setFieldError("");
    setFormError("");
    showNativeDialogSafe(dialog);
    nameInput?.focus?.();
    return dialog;
}

const COLLECTION_ARTWORK_MAX_BYTES = 15 * 1024 * 1024;
const COLLECTION_SYNC_LABELS = { local: "Lokal · NFO", pending: "Ausstehend", synced: "Synchronisiert", conflict: "Konflikt" };
const COLLECTION_IMPORT_LABELS = { new: "Neu", linked: "Bereits verknüpft", conflict: "Namenskonflikt" };
const COL_CLS = "mw-collection-";
const COL_BTN_XS = "btn btn-secondary btn-xs ";

function getCollectionSyncBadgeInfo(raw) {
    const k = String(raw || "local").trim().toLowerCase();
    return COLLECTION_SYNC_LABELS[k] ? { state: k, label: COLLECTION_SYNC_LABELS[k] } : { state: "local", label: COLLECTION_SYNC_LABELS.local };
}

function buildCollectionArtworkUrl(id, type, ver = "") {
    const u = `/api/collections/${encodeURIComponent(String(id || ""))}/artwork/${encodeURIComponent(String(type || ""))}`;
    return ver ? `${u}?v=${encodeURIComponent(String(ver))}` : u;
}

function readFileAsDataUrl(file) {
    return new Promise((res, rej) => {
        if (typeof globalThis.FileReader !== "function") return rej(new Error("Datei-Upload nicht unterstützt."));
        const r = new globalThis.FileReader();
        r.onload = () => res(String(r.result || ""));
        r.onerror = () => rej(new Error("Bilddatei konnte nicht gelesen werden."));
        r.readAsDataURL(file);
    });
}

function setBannerStatus(el, msg, kind = "") {
    if (!el) return;
    el.textContent = msg || "";
    setElementClass(el, "hidden", !msg);
    for (const k of ["error", "warning", "success"]) setElementClass(el, `is-${k}`, kind === k);
}

function ensureCollectionsImportDialogDom(doc) {
    let dlg = doc.getElementById?.("collections-import-dialog");
    if (dlg) return dlg;
    const mk = (t, o, c) => createColEl(doc, t, o, c), P = "mw-collections-";
    dlg = mk("dialog", { id: "collections-import-dialog", cls: `${P}dialog ${P}import-dialog`, attrs: { "aria-labelledby": "collections-import-title" } }, [
        mk("div", { cls: `${P}dialog-header` }, [mk("h2", { id: "collections-import-title", cls: `${P}dialog-title`, text: "Sammlungen aus Emby importieren" }), mk("button", { id: "btn-collections-import-close", type: "button", cls: `btn btn-secondary btn-sm ${P}close-btn`, text: "×", attrs: { "aria-label": "Import-Dialog schließen" } })]),
        mk("div", { id: "collections-import-status", cls: `${P}status hidden`, attrs: { role: "status", "aria-live": "polite" } }),
        mk("div", { id: "collections-import-list", cls: `${P}manage-list ${P}import-list` }),
        mk("div", { cls: `${P}dialog-footer` }, [mk("button", { id: "btn-collections-import-cancel", type: "button", cls: "btn btn-secondary", text: "Abbrechen" }), mk("button", { id: "btn-collections-import-confirm", type: "button", cls: "btn btn-primary", text: "Auswahl übernehmen", attrs: { disabled: "" } })]),
    ]);
    doc.body?.appendChild?.(dlg);
    return dlg;
}

async function fetchCollectionJson(fetchFn, url, opts) {
    if (!fetchFn) return { ok: false, data: null, error: "Netzwerkzugriff nicht verfügbar." };
    try {
        const res = await fetchFn(url, opts), data = await res?.json?.().catch(() => null);
        return res?.ok && data ? { ok: true, data, error: "" } : { ok: false, data, error: data?.error || data?.message || `Fehler (HTTP ${res?.status ?? "?"}).` };
    } catch (err) {
        return { ok: false, data: null, error: err?.message ? String(err.message) : "Netzwerkfehler." };
    }
}

export async function openCollectionsImportDialog(options = {}) {
    const doc = options.document || (typeof document !== "undefined" ? document : null);
    if (!doc) return null;
    const dlg = ensureCollectionsImportDialogDom(doc), mk = (t, o, c) => createColEl(doc, t, o, c), IMP = `${COL_CLS}import-`;
    const [closeBtn, cancelBtn, confirmBtn, statusEl, listEl] = ["btn-collections-import-close", "btn-collections-import-cancel", "btn-collections-import-confirm", "collections-import-status", "collections-import-list"].map((id) => doc.getElementById?.(id) || null);
    const fetchFn = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    const gen = (dlg._mwImportGen || 0) + 1;
    dlg._mwImportGen = gen;
    const isCurrent = (g) => dlg._mwImportGen === g && Boolean(dlg.open);
    dlg._mwImportState = { gen, fetchFn, onImported: typeof options.onImported === "function" ? options.onImported : null, rowState: new Map(), submitting: false };
    const setStatus = (m, k = "") => setBannerStatus(statusEl, m, k);
    const showEmpty = (m) => { if (listEl) { listEl.innerHTML = ""; listEl.appendChild(mk("div", { cls: "mw-collections-empty", text: m })); } };
    const syncConfirm = () => {
        const st = dlg._mwImportState || {};
        if (!confirmBtn) return;
        let n = 0;
        for (const e of (st.rowState?.values?.() || [])) if (e.action !== "skip") n += 1;
        confirmBtn.disabled = Boolean(st.submitting || n === 0);
        confirmBtn.textContent = n > 0 ? `Auswahl übernehmen (${n})` : "Auswahl übernehmen";
    };

    const renderRows = (rows) => {
        if (!listEl) return;
        const st = dlg._mwImportState || {};
        listEl.innerHTML = ""; st.rowState = new Map();
        const list = Array.isArray(rows) ? rows : [];
        if (!list.length) { showEmpty("Keine Sammlungen in Emby gefunden."); syncConfirm(); return; }
        for (const row of list) {
            const eid = String(row?.emby_id || "").trim();
            if (!eid) continue;
            const status = COLLECTION_IMPORT_LABELS[row.status] ? row.status : "new";
            const entry = { emby_id: eid, action: status === "new" ? "import" : "skip", local_profile_id: row.local_profile_id || null, import_cover: Boolean(row.has_primary_image && status === "new") };
            st.rowState.set(eid, entry);
            const matched = Array.isArray(row.matched_items) ? row.matched_items : [], unmatched = Array.isArray(row.unmatched_items) ? row.unmatched_items : [];
            const badge = mk("span", { cls: `${IMP}badge ${IMP}badge--${status}`, text: COLLECTION_IMPORT_LABELS[status], attrs: { "data-import-status": status } });
            let coverCb = null;
            const syncCover = () => { if (coverCb) coverCb.disabled = entry.action === "skip"; }, kids = [];
            if (status === "conflict") {
                kids.push(mk("div", { cls: `${COL_CLS}card-header` }, [mk("h3", { cls: `${COL_CLS}card-name`, text: String(row.name || "") }), badge]));
                const rn = `mw-import-conflict-${eid}`, skipR = mk("input", { id: `mw-import-skip-${eid}`, type: "radio", cls: `${IMP}radio`, value: "skip", attrs: { name: rn } }), linkR = mk("input", { id: `mw-import-link-${eid}`, type: "radio", cls: `${IMP}radio`, value: "link", attrs: { name: rn } });
                skipR.checked = true; linkR.checked = false;
                const onCh = () => { entry.action = linkR.checked ? "link" : "skip"; syncCover(); syncConfirm(); };
                skipR.addEventListener("change", onCh); linkR.addEventListener("change", onCh);
                const tgt = row.local_profile_name ? `„${row.local_profile_name}“` : "lokalem Profil";
                kids.push(mk("div", { cls: `${IMP}conflict-options`, attrs: { role: "radiogroup", "aria-label": `Konfliktlösung für ${row.name || eid}` } }, [
                    mk("label", { cls: `${IMP}choice`, attrs: { for: skipR.id } }, [skipR, mk("span", { text: "Überspringen" })]),
                    mk("label", { cls: `${IMP}choice`, attrs: { for: linkR.id } }, [linkR, mk("span", { text: `Mit ${tgt} verknüpfen (lokale Felder behalten)` })]),
                ]));
            } else {
                const cb = mk("input", { id: `mw-import-select-${eid}`, type: "checkbox", cls: `${IMP}select` });
                cb.checked = status === "new";
                cb.addEventListener("change", () => { entry.action = cb.checked ? (status === "new" ? "import" : "link") : "skip"; syncCover(); syncConfirm(); });
                kids.push(mk("div", { cls: `${COL_CLS}card-header` }, [mk("label", { cls: `${IMP}title-label`, attrs: { for: cb.id } }, [cb, mk("span", { cls: `${COL_CLS}card-name`, text: String(row.name || "") })]), badge]));
                if (status === "linked" && row.local_profile_name) kids.push(mk("div", { cls: `${COL_CLS}connector-hint`, text: `Verknüpft mit „${row.local_profile_name}“` }));
            }
            kids.push(mk("div", { cls: `${COL_CLS}card-meta`, text: `${Number(row.child_count ?? (matched.length + unmatched.length))} Titel in Emby · ${matched.length} lokal zugeordnet` }));
            if (row.description) kids.push(mk("p", { cls: `${COL_CLS}card-desc`, text: String(row.description) }));
            if (unmatched.length) kids.push(mk("div", { cls: `${IMP}unmatched` }, [mk("div", { cls: `${IMP}unmatched-title`, text: `${unmatched.length} nicht zuordenbare(r) Titel:` }), mk("ul", { cls: `${COL_CLS}delete-nfo-list` }, unmatched.map((u) => mk("li", { text: String(u?.name || u?.emby_path || u?.emby_id || "Unbekannt") })))]));
            if (row.has_primary_image) {
                coverCb = mk("input", { id: `mw-import-cover-${eid}`, type: "checkbox", cls: `${IMP}cover-cb` });
                coverCb.checked = entry.import_cover;
                coverCb.addEventListener("change", () => { entry.import_cover = Boolean(coverCb.checked); });
                syncCover();
                kids.push(mk("label", { cls: `${IMP}choice ${IMP}cover-label`, attrs: { for: coverCb.id } }, [coverCb, mk("span", { text: "Cover aus Emby übernehmen" })]));
            }
            listEl.appendChild(mk("article", { cls: `${COL_CLS}card ${IMP}row`, attrs: { "data-emby-id": eid, "data-import-status": status } }, kids));
        }
        syncConfirm();
    };

    if (!dlg._mwImportListenersBound) {
        dlg._mwImportListenersBound = true;
        const close = () => {
            dlg._mwImportGen = (dlg._mwImportGen || 0) + 1;
            closeNativeDialogSafe(dlg);
        };
        dlg.addEventListener?.("close", () => { if (!dlg.open) dlg._mwImportGen = (dlg._mwImportGen || 0) + 1; });
        closeBtn?.addEventListener?.("click", close); cancelBtn?.addEventListener?.("click", close);
        confirmBtn?.addEventListener?.("click", async () => {
            const st = dlg._mwImportState || {}, reqGen = st.gen;
            if (!reqGen || !isCurrent(reqGen) || st.submitting || !(st.rowState instanceof Map)) return;
            const selections = Array.from(st.rowState.values()).map((e) => ({ emby_id: e.emby_id, action: e.action, local_profile_id: e.local_profile_id || null, import_cover: e.action !== "skip" ? Boolean(e.import_cover) : false }));
            if (!selections.some((s) => s.action !== "skip")) return;
            const af = st.fetchFn || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
            st.submitting = true; syncConfirm(); setStatus("Übernehme ausgewählte Sammlungen…");
            const out = await fetchCollectionJson(af, "/api/collections/emby/import/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selections }) });
            st.submitting = false;
            if (!isCurrent(reqGen)) return;
            syncConfirm();
            if (!out.ok) { setStatus(out.error, "error"); return; }
            await ensureCollectionsLoaded(af, { force: true });
            if (!isCurrent(reqGen)) return;
            close();
            st.onImported?.(out.data);
        });
    }

    showEmpty("Lade Emby-Sammlungen…"); setStatus(""); syncConfirm(); showNativeDialogSafe(dlg);
    const prev = await fetchCollectionJson(fetchFn, "/api/collections/emby/import/preview");
    if (!isCurrent(gen)) return dlg;
    if (!prev.ok || !Array.isArray(prev.data?.collections)) { const m = prev.error || "Emby nicht erreichbar."; setStatus(m, "error"); showEmpty(m); return dlg; }
    renderRows(prev.data.collections);
    return dlg;
}

function buildCollectionArtworkPanel(doc, col, syncState, st, setStatus, renderCards) {
    const mk = (t, o, c) => createColEl(doc, t, o, c), ART = `${COL_CLS}artwork-`;
    const slots = [{ type: "cover", field: "cover_artwork_id", label: "Cover (2:3)", ratio: "2:3" }, { type: "backdrop", field: "backdrop_artwork_id", label: "Hintergrundbild (16:9)", ratio: "16:9" }].map((slot) => {
        const hasArt = Boolean(col[slot.field]);
        const preview = hasArt ? mk("img", { cls: `${ART}img`, attrs: { src: buildCollectionArtworkUrl(col.id, slot.type, col.updated_at || col[slot.field]), alt: `${slot.label} für ${col.name}` } }) : mk("span", { cls: `${ART}placeholder`, text: slot.ratio });
        const fileIn = mk("input", { id: `mw-col-art-${slot.type}-${col.id}`, type: "file", cls: `${ART}file-input hidden`, attrs: { accept: ".jpg,.jpeg,.png,.webp", "data-artwork-type": slot.type, "data-collection-id": col.id } });
        const upBtn = mk("button", { type: "button", cls: `${COL_BTN_XS}${ART}upload-btn`, text: hasArt ? "Ersetzen…" : "Hochladen…", attrs: { "data-artwork-type": slot.type } });
        upBtn.disabled = st.busyId === col.id;
        upBtn.addEventListener("click", () => fileIn.click?.());
        const runArt = async (btn, method, body, msgFn) => {
            const af = st.fetchFn || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
            st.busyId = col.id; st.artworkOpenId = col.id; btn.disabled = true;
            const out = await fetchCollectionJson(af, buildCollectionArtworkUrl(col.id, slot.type), body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method });
            st.busyId = null; btn.disabled = false;
            if (!out.ok) { setStatus(out.error, "error"); return; }
            if (out.data.collection) upsertCollectionInCache(out.data.collection);
            const [m, k] = msgFn(out.data); setStatus(m, k); renderCards();
        };
        fileIn.addEventListener("change", async () => {
            const f = fileIn.files?.[0];
            if (!f) return;
            if (Number(f.size || 0) > COLLECTION_ARTWORK_MAX_BYTES) { setStatus("Bilddatei größer als 15 MB.", "error"); return; }
            try {
                const dataUrl = await readFileAsDataUrl(f);
                await runArt(upBtn, "POST", { data_url: dataUrl }, (d) => { const p = Boolean(d.collection?.sync_state === "pending" || d.emby_sync?.queued); return [p ? `${slot.label} lokal gespeichert (Push ausstehend).` : `${slot.label} gespeichert.`, p ? "warning" : "success"]; });
            } catch (err) { setStatus(err?.message ? String(err.message) : "Fehler beim Lesen.", "error"); }
        });
        const ctrls = [fileIn, upBtn];
        if (hasArt) {
            const rmBtn = mk("button", { type: "button", cls: `${COL_BTN_XS}${ART}remove-btn`, text: "Entfernen", attrs: { "data-artwork-type": slot.type } });
            rmBtn.disabled = st.busyId === col.id;
            rmBtn.addEventListener("click", () => runArt(rmBtn, "DELETE", null, () => [`${slot.label} entfernt.`, "success"]));
            ctrls.push(rmBtn);
        }
        const kids = [mk("div", { cls: `${ART}slot-label`, text: slot.label }), mk("div", { cls: `${ART}preview ${ART}preview--${slot.type}` }, [preview])];
        if (hasArt && syncState === "pending") kids.push(mk("span", { cls: `${ART}status is-pending`, text: "Push ausstehend" }));
        kids.push(mk("div", { cls: `${ART}actions` }, ctrls));
        return mk("div", { cls: `${ART}slot`, attrs: { "data-artwork-slot": slot.type } }, kids);
    });
    const details = mk("details", { cls: `${ART}panel`, attrs: st.artworkOpenId === col.id ? { open: "" } : {} }, [
        mk("summary", { cls: `${ART}summary`, text: "Cover & Hintergrundbild" }),
        mk("p", { cls: `mw-collections-hint ${ART}hint`, text: "JPEG, PNG oder WebP bis 15 MB (mind. 320×180 px). Cover 2:3 · Hintergrund 16:9." }),
        mk("div", { cls: `${ART}grid` }, slots),
    ]);
    if (st.artworkOpenId === col.id) details.open = true;
    details.addEventListener("toggle", () => { st.artworkOpenId = details.open ? col.id : null; });
    return details;
}

export async function openCollectionsManageDialog(options = {}) {
    const doc = options.document || (typeof document !== "undefined" ? document : null);
    if (!doc) return null;
    const dialog = ensureCollectionsManageDialogDom(doc);
    const getById = (id) => (typeof doc.getElementById === "function" ? doc.getElementById(id) : null);
    const searchInput = getById("collections-manage-search");
    const syncBtn = getById("btn-collections-emby-sync");
    const importBtn = getById("btn-collections-emby-import");
    const newBtn = getById("btn-collections-manage-new");
    const closeBtn = getById("btn-collections-manage-close");
    const doneBtn = getById("btn-collections-manage-done");
    const statusBanner = getById("collections-manage-status");
    const listEl = getById("collections-manage-list");
    const fetchFn = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);

    dialog._mwManageState = { fetchFn, editingId: null, deletingId: null, busyId: null, artworkOpenId: null, syncing: false, editDraft: null };

    const setStatus = (msg, kind = "") => {
        if (!statusBanner) return;
        statusBanner.textContent = msg || "";
        setElementClass(statusBanner, "hidden", !msg);
        setElementClass(statusBanner, "is-error", kind === "error");
        setElementClass(statusBanner, "is-warning", kind === "warning");
        setElementClass(statusBanner, "is-success", kind === "success");
    };

    const renderCards = () => {
        if (!listEl) return;
        const st = dialog._mwManageState || {};
        const curForm = st.editingId ? listEl.querySelector?.(".mw-collection-edit-form") : null;
        if (curForm && curForm.getAttribute?.("data-edit-form-id") === st.editingId) {
            const cn = curForm.querySelector?.(".mw-collection-edit-name"), cd = curForm.querySelector?.(".mw-collection-edit-desc");
            if (cn || cd) st.editDraft = { id: st.editingId, name: String(cn?.value ?? ""), description: String(cd?.value ?? "") };
        }
        listEl.innerHTML = "";
        const query = searchInput ? String(searchInput.value || "") : "";
        const filtered = fuzzyFilterCollections(getCachedCollections(), query);
        if (filtered.length === 0) {
            listEl.appendChild(createColEl(doc, "div", {
                cls: "mw-collections-empty",
                text: query.trim()
                    ? `Keine Sammlung passend zu „${query.trim()}“ gefunden.`
                    : "Noch keine Sammlungen angelegt. Nutze „+ Neue Sammlung“, um dein erstes Profil zu erstellen.",
            }));
            return;
        }

        for (const col of filtered) {
            const editBtn = createColEl(doc, "button", {
                type: "button",
                cls: "btn btn-secondary btn-xs mw-collection-edit-btn",
                text: "Bearbeiten",
                attrs: { "data-action": "edit", "data-collection-id": col.id },
            });
            editBtn.disabled = st.busyId === col.id;
            editBtn.addEventListener("click", () => {
                st.editingId = st.editingId === col.id ? null : col.id;
                st.editDraft = null;
                st.deletingId = null;
                renderCards();
            });

            const deleteBtn = createColEl(doc, "button", {
                type: "button",
                cls: "btn btn-secondary btn-xs mw-collection-delete-btn",
                text: "Löschen",
                attrs: { "data-action": "delete", "data-collection-id": col.id },
            });
            deleteBtn.disabled = st.busyId === col.id;
            deleteBtn.addEventListener("click", () => {
                st.deletingId = st.deletingId === col.id ? null : col.id;
                st.editingId = null;
                st.editDraft = null;
                renderCards();
            });

            const badgeInfo = getCollectionSyncBadgeInfo(col.sync_state);
            const statusBadge = createColEl(doc, "span", {
                cls: `mw-collection-status-badge mw-collection-status-badge--${badgeInfo.state}`,
                text: badgeInfo.label,
                attrs: col.connector_hint ? { "data-sync-state": badgeInfo.state, title: col.connector_hint } : { "data-sync-state": badgeInfo.state },
            });
            if (col.connector_hint) statusBadge.title = col.connector_hint;

            const bodyChildren = [
                createColEl(doc, "div", { cls: "mw-collection-card-header" }, [
                    createColEl(doc, "h3", { cls: "mw-collection-card-name", text: col.name }),
                    statusBadge,
                ]),
                createColEl(doc, "div", { cls: "mw-collection-card-meta", text: formatCollectionMediaSummary(col.items) }),
            ];
            if (col.connector_hint) bodyChildren.push(createColEl(doc, "div", { cls: "mw-collection-connector-hint", text: col.connector_hint }));
            if (col.description) {
                bodyChildren.push(createColEl(doc, "p", { cls: "mw-collection-card-desc", text: col.description }));
            }
            bodyChildren.push(createColEl(doc, "div", { cls: "mw-collection-card-actions" }, [editBtn, deleteBtn]));

            const thumbEl = col.cover_artwork_id
                ? createColEl(doc, "div", { cls: "mw-collection-card-thumb has-image" }, [createColEl(doc, "img", { cls: "mw-collection-card-thumb-img", attrs: { src: buildCollectionArtworkUrl(col.id, "cover", col.updated_at || col.cover_artwork_id), alt: `Cover für ${col.name}` } })])
                : createColEl(doc, "div", { cls: "mw-collection-card-thumb", text: getCollectionInitials(col.name), attrs: { "aria-hidden": "true" } });

            const card = createColEl(doc, "article", { cls: "mw-collection-card", attrs: { "data-collection-id": col.id } }, [
                createColEl(doc, "div", { cls: "mw-collection-card-main" }, [
                    thumbEl,
                    createColEl(doc, "div", { cls: "mw-collection-card-body" }, bodyChildren),
                ]),
            ]);

            if (st.editingId === col.id) {
                const draft = st.editDraft && st.editDraft.id === col.id ? st.editDraft : null;
                const eNameInput = createColEl(doc, "input", {
                    id: `mw-col-edit-name-${col.id}`,
                    type: "text",
                    cls: "mw-collections-form-input mw-collection-edit-name",
                    maxLength: COLLECTION_NAME_MAX,
                    value: draft ? draft.name : col.name,
                    attrs: { maxlength: COLLECTION_NAME_MAX },
                });
                const eNameErr = createColEl(doc, "div", { cls: "mw-collections-field-error hidden", attrs: { role: "alert" } });
                const eDescInput = createColEl(doc, "textarea", {
                    id: `mw-col-edit-desc-${col.id}`,
                    cls: "mw-collections-form-textarea mw-collection-edit-desc",
                    rows: 3,
                    maxLength: COLLECTION_DESC_MAX,
                    value: draft ? draft.description : (col.description || ""),
                    attrs: { rows: 3, maxlength: COLLECTION_DESC_MAX },
                });
                const saveDraft = () => { st.editDraft = { id: col.id, name: String(eNameInput.value ?? ""), description: String(eDescInput.value ?? "") }; };
                const setEditErr = (msg) => {
                    eNameErr.textContent = msg || "";
                    setElementClass(eNameErr, "hidden", !msg);
                    safeSetAttribute(eNameInput, "aria-invalid", msg ? "true" : "false");
                };
                const validateEditName = () => {
                    const cleaned = cleanCollectionName(eNameInput.value);
                    if (!cleaned) { setEditErr("Bitte gib einen Sammlungsnamen ein."); return null; }
                    if (cleaned.length > COLLECTION_NAME_MAX) { setEditErr(`Der Name darf maximal ${COLLECTION_NAME_MAX} Zeichen lang sein.`); return null; }
                    setEditErr("");
                    return cleaned;
                };
                eNameInput.addEventListener("blur", validateEditName);
                eNameInput.addEventListener("input", () => { setEditErr(""); saveDraft(); });
                eDescInput.addEventListener("input", saveDraft);

                const eCancelBtn = createColEl(doc, "button", { type: "button", cls: "btn btn-secondary btn-xs", text: "Abbrechen" });
                eCancelBtn.addEventListener("click", () => { st.editingId = null; st.editDraft = null; renderCards(); });
                const eSaveBtn = createColEl(doc, "button", { type: "submit", cls: "btn btn-primary btn-xs mw-collection-edit-save-btn", text: "Speichern" });

                const artworkDetails = buildCollectionArtworkPanel(doc, col, badgeInfo.state, st, setStatus, renderCards);

                const editForm = createColEl(doc, "form", {
                    cls: "mw-collection-inline-panel mw-collection-edit-form",
                    attrs: { novalidate: "", "data-edit-form-id": col.id },
                }, [
                    createColEl(doc, "label", { cls: "mw-collections-form-label", text: "Name", attrs: { for: eNameInput.id } }),
                    eNameInput,
                    eNameErr,
                    createColEl(doc, "label", { cls: "mw-collections-form-label", text: "Beschreibung", attrs: { for: eDescInput.id } }),
                    eDescInput,
                    artworkDetails,
                    createColEl(doc, "div", { cls: "mw-collection-inline-actions" }, [eCancelBtn, eSaveBtn]),
                ]);
                editForm.addEventListener("submit", async (e) => {
                    e?.preventDefault?.();
                    const validName = validateEditName();
                    if (!validName) return;
                    const activeFetch = st.fetchFn || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
                    if (!activeFetch) { setStatus("Netzwerkzugriff ist nicht verfügbar.", "error"); return; }
                    st.busyId = col.id;
                    eSaveBtn.disabled = true;
                    try {
                        const res = await activeFetch(`/api/collections/${encodeURIComponent(col.id)}`, {
                            method: "PUT",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name: validName, description: String(eDescInput.value || "").trim() }),
                        });
                        const data = res && typeof res.json === "function" ? await res.json() : null;
                        if (!res || !res.ok || !data || !data.collection) {
                            setEditErr((data && (data.error || data.message)) || `Aktualisieren fehlgeschlagen (HTTP ${res?.status ?? "Fehler"}).`);
                            return;
                        }
                        const previousName = col.name;
                        st.editingId = null;
                        st.editDraft = null;
                        st.busyId = null;
                        upsertCollectionInCache(data.collection, { previousName });
                        const unpatched = Array.isArray(data.unpatched_paths) ? data.unpatched_paths : [];
                        const patchedCount = Number(data.patched_nfo_count || 0);
                        if (unpatched.length > 0) {
                            setStatus(`Sammlung „${data.collection.name}“ gespeichert (${patchedCount} NFOs aktualisiert, ${unpatched.length} nicht erreichbar).`, "warning");
                        } else if (previousName !== data.collection.name && patchedCount > 0) {
                            setStatus(`Sammlung umbenannt und ${patchedCount} NFO-Datei(en) aktualisiert.`, "success");
                        } else {
                            setStatus(`Sammlung „${data.collection.name}“ gespeichert.`, "success");
                        }
                        renderCards();
                    } catch (err) {
                        setEditErr(err?.message ? String(err.message) : "Netzwerkfehler beim Speichern.");
                    } finally {
                        st.busyId = null;
                        eSaveBtn.disabled = false;
                    }
                });
                card.appendChild(editForm);
            }

            if (st.deletingId === col.id) {
                const items = Array.isArray(col.items) ? col.items : [];
                const confirmChildren = [
                    createColEl(doc, "p", {
                        cls: "mw-collection-delete-prompt",
                        text: items.length > 0
                            ? `Sammlung „${col.name}“ wirklich löschen? Betroffene NFO-Dateien (${items.length}):`
                            : `Sammlung „${col.name}“ wirklich löschen? Es sind derzeit keine NFO-Dateien verknüpft.`,
                    }),
                ];
                if (items.length > 0) {
                    confirmChildren.push(createColEl(
                        doc,
                        "ul",
                        { cls: "mw-collection-delete-nfo-list" },
                        items.map((item) => {
                            const base = getPathBasename(item.nfo_path);
                            const li = createColEl(doc, "li", { text: item.title ? `${item.title} (${base})` : base });
                            if (item.nfo_path) li.title = String(item.nfo_path);
                            return li;
                        })
                    ));
                }
                const deleteEmbyCb = createColEl(doc, "input", { id: `mw-col-delete-emby-${col.id}`, type: "checkbox", cls: "mw-collection-delete-emby-checkbox" });
                deleteEmbyCb.checked = false;
                confirmChildren.push(createColEl(doc, "label", { cls: "mw-collection-delete-emby-label", attrs: { for: deleteEmbyCb.id } }, [deleteEmbyCb, createColEl(doc, "span", { text: "Sammlung auch in Emby löschen (Medien bleiben erhalten)" })]));

                const delCancel = createColEl(doc, "button", { type: "button", cls: "btn btn-secondary btn-xs mw-collection-delete-cancel-btn", text: "Abbrechen" });
                delCancel.addEventListener("click", () => { st.deletingId = null; renderCards(); });
                const delConfirm = createColEl(doc, "button", { type: "button", cls: "btn btn-warning btn-xs mw-collection-delete-confirm-btn", text: "Endgültig löschen" });
                delConfirm.addEventListener("click", async () => {
                    const activeFetch = st.fetchFn || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
                    if (!activeFetch) { setStatus("Netzwerkzugriff ist nicht verfügbar.", "error"); return; }
                    st.busyId = col.id;
                    delConfirm.disabled = true;
                    try {
                        const res = await activeFetch(`/api/collections/${encodeURIComponent(col.id)}`, {
                            method: "DELETE",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ cleanup_nfos: true, delete_emby: Boolean(deleteEmbyCb.checked) }),
                        });
                        const data = res && typeof res.json === "function" ? await res.json() : null;
                        if (!res || !res.ok) {
                            setStatus((data && (data.error || data.message)) || `Löschen fehlgeschlagen (HTTP ${res?.status ?? "Fehler"}).`, "error");
                            return;
                        }
                        st.deletingId = null;
                        st.busyId = null;
                        removeCollectionFromCache(col.id, col.name);
                        const cleanedCount = Number(data?.cleaned_nfo_count || 0);
                        const unpatched = Array.isArray(data?.unpatched_paths) ? data.unpatched_paths : [];
                        const embySuffix = data?.emby_delete?.queued ? " (Emby-Löschung vorgemerkt)" : (data?.emby_delete?.conflict ? " (Emby-Löschung blockiert)" : "");
                        if (unpatched.length > 0) {
                            setStatus(`Sammlung „${col.name}“ gelöscht (${cleanedCount} NFOs bereinigt, ${unpatched.length} nicht erreichbar)${embySuffix}.`, "warning");
                        } else {
                            setStatus((cleanedCount > 0 ? `Sammlung „${col.name}“ gelöscht und aus ${cleanedCount} NFO-Datei(en) entfernt` : `Sammlung „${col.name}“ gelöscht`) + `${embySuffix}.`, data?.emby_delete?.conflict ? "warning" : "success");
                        }
                        renderCards();
                    } catch (err) {
                        setStatus(err?.message ? String(err.message) : "Netzwerkfehler beim Löschen.", "error");
                    } finally {
                        st.busyId = null;
                        delConfirm.disabled = false;
                    }
                });
                confirmChildren.push(createColEl(doc, "div", { cls: "mw-collection-inline-actions" }, [delCancel, delConfirm]));
                card.appendChild(createColEl(doc, "div", {
                    cls: "mw-collection-inline-panel mw-collection-delete-confirm",
                    attrs: { role: "alert", "data-delete-confirm-id": col.id },
                }, confirmChildren));
            }
            listEl.appendChild(card);
        }
    };

    activeManageDialogRefresh = () => { if (dialog.open) renderCards(); };

    if (!dialog._mwManageListenersBound) {
        dialog._mwManageListenersBound = true;
        const handleClose = () => closeNativeDialogSafe(dialog);
        closeBtn?.addEventListener?.("click", handleClose);
        doneBtn?.addEventListener?.("click", handleClose);
        searchInput?.addEventListener?.("input", () => dialog._mwManageRender?.());
        syncBtn?.addEventListener?.("click", async () => {
            const st = dialog._mwManageState || {};
            if (st.syncing) return;
            const activeFetch = st.fetchFn || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
            st.syncing = true;
            syncBtn.disabled = true;
            dialog._mwManageSetStatus?.("Abgleich mit Emby läuft…");
            const out = await fetchCollectionJson(activeFetch, "/api/collections/emby/sync", { method: "POST" });
            st.syncing = false;
            syncBtn.disabled = false;
            if (!out.ok) { dialog._mwManageSetStatus?.(out.error, "error"); return; }
            const [s, p, c] = [Number(out.data.synced || 0), Number(out.data.pending || 0), Number(out.data.conflict || 0)];
            await ensureCollectionsLoaded(activeFetch, { force: true });
            dialog._mwManageSetStatus?.(`Abgleich abgeschlossen: ${s} synchronisiert · ${p} ausstehend · ${c} Konflikte`, c > 0 || p > 0 ? "warning" : "success");
            dialog._mwManageRender?.();
        });
        importBtn?.addEventListener?.("click", () => {
            const st = dialog._mwManageState || {};
            openCollectionsImportDialog({
                document: doc,
                fetch: st.fetchFn,
                onImported: (r) => {
                    const errs = Array.isArray(r?.errors) ? r.errors.length : 0;
                    dialog._mwManageSetStatus?.(
                        `Import abgeschlossen: ${Number(r?.imported || 0)} importiert · ${Number(r?.linked || 0)} verknüpft · ${Number(r?.skipped || 0)} übersprungen${errs > 0 ? ` · ${errs} Fehler` : ""}.`,
                        errs > 0 ? "warning" : "success"
                    );
                    dialog._mwManageRender?.();
                },
            });
        });
        newBtn?.addEventListener?.("click", () => {
            const st = dialog._mwManageState || {};
            openCollectionsNewDialog({
                document: doc,
                fetch: st.fetchFn,
                initialName: searchInput ? cleanCollectionName(searchInput.value) : "",
                onCreated: (created) => {
                    if (searchInput) searchInput.value = "";
                    dialog._mwManageSetStatus?.(`Sammlung „${created.name}“ angelegt.`, "success");
                    dialog._mwManageRender?.();
                },
            });
        });
    }

    dialog._mwManageRender = renderCards;
    dialog._mwManageSetStatus = setStatus;
    if (searchInput) searchInput.value = "";
    setStatus("");
    showNativeDialogSafe(dialog);

    const loadResult = await ensureCollectionsLoaded(fetchFn, { force: true });
    if (!loadResult.ok && loadResult.error) setStatus(loadResult.error, "error");
    renderCards();
    return dialog;
}

export function renderCollectionsPicker(container, options = {}) {
    if (!container) throw new Error("renderCollectionsPicker requires a valid container element");
    const doc = container.ownerDocument || (typeof document !== "undefined" ? document : null);
    if (!doc) throw new Error("renderCollectionsPicker requires a document");

    const idPrefix = String(options.idPrefix || "mw-collections").trim() || "mw-collections";
    const showManageButton = options.showManageButton !== false;
    const onChange = typeof options.onChange === "function" ? options.onChange : null;
    const fetchFn = options.fetch || null;
    const onManageClick = typeof options.onManageClick === "function" ? options.onManageClick : null;

    container._collectionsPicker?.destroy?.();
    container.innerHTML = "";

    let selected = normalizeCollectionsSelection(options.initialCollections || []);
    let dropdownOpen = false;
    let activeOptionIndex = -1;
    let renderedOptions = [];
    let isLoadingList = false;
    let loadErrorText = "";

    const label = createColEl(doc, "label", {
        cls: "mw-collections-label",
        text: String(options.labelText || "Sammlungen"),
        attrs: { for: `${idPrefix}-collections-input` },
    });
    let manageBtn = null;
    if (showManageButton) {
        manageBtn = createColEl(doc, "button", {
            id: `${idPrefix}-collections-manage-btn`,
            type: "button",
            cls: "mw-collections-manage-btn",
            text: "Sammlungen verwalten…",
        });
        manageBtn.addEventListener("click", () => {
            closeDropdown();
            if (onManageClick) onManageClick();
            else openCollectionsManageDialog({ document: doc, fetch: fetchFn });
        });
    }

    const chipsList = createColEl(doc, "div", {
        id: `${idPrefix}-collections-chips`,
        cls: "mw-collections-chips",
        attrs: { role: "list", "aria-label": "Ausgewählte Sammlungen" },
    });
    const input = createColEl(doc, "input", {
        id: `${idPrefix}-collections-input`,
        type: "text",
        cls: "mw-collections-input",
        placeholder: String(options.placeholder || "Sammlung suchen oder neu anlegen…"),
        attrs: {
            role: "combobox",
            autocomplete: "off",
            "aria-autocomplete": "list",
            "aria-expanded": "false",
            "aria-controls": `${idPrefix}-collections-listbox`,
        },
    });
    const listbox = createColEl(doc, "div", {
        id: `${idPrefix}-collections-listbox`,
        cls: "mw-collections-listbox hidden",
        attrs: { role: "listbox", "aria-label": "Verfügbare Sammlungen" },
    });
    const root = createColEl(doc, "div", { cls: "mw-collections-picker", attrs: { "data-collections-picker": idPrefix } }, [
        createColEl(doc, "div", { cls: "mw-collections-header" }, [label, manageBtn]),
        chipsList,
        createColEl(doc, "div", { cls: "mw-collections-combobox-wrap" }, [input, listbox]),
    ]);
    container.appendChild(root);

    const emitChange = (reason) => { if (onChange) onChange(getSelected(), { reason }); };

    function renderChips() {
        chipsList.innerHTML = "";
        setElementClass(chipsList, "is-empty", selected.length === 0);
        for (const entry of selected) {
            const removeBtn = createColEl(doc, "button", {
                type: "button",
                cls: "mw-collection-chip-remove",
                text: "×",
                attrs: { "aria-label": `Aus Sammlung „${entry.name}“ entfernen` },
            });
            removeBtn.addEventListener("click", (e) => {
                e?.stopPropagation?.();
                removeCollection(entry.name, { silent: false });
            });
            chipsList.appendChild(createColEl(doc, "span", {
                cls: "mw-collection-chip",
                attrs: { role: "listitem", "data-collection-name": entry.name },
            }, [
                createColEl(doc, "span", { cls: "mw-collection-chip-label", text: entry.name }),
                removeBtn,
            ]));
        }
    }

    function syncActiveOptionDom() {
        for (let i = 0; i < renderedOptions.length; i += 1) {
            const isActive = i === activeOptionIndex;
            setElementClass(renderedOptions[i].el, "is-active", isActive);
            safeSetAttribute(renderedOptions[i].el, "aria-selected", isActive ? "true" : "false");
        }
        if (activeOptionIndex >= 0 && renderedOptions[activeOptionIndex]) {
            safeSetAttribute(input, "aria-activedescendant", renderedOptions[activeOptionIndex].el.id);
        } else if (typeof input.removeAttribute === "function") {
            input.removeAttribute("aria-activedescendant");
        }
    }

    function renderListbox() {
        listbox.innerHTML = "";
        renderedOptions = [];
        const query = String(input.value || "");
        const trimmedQuery = query.trim();

        if (isLoadingList && !sharedCollectionsLoaded) {
            listbox.appendChild(createColEl(doc, "div", { cls: "mw-collections-listbox-status", text: "Sammlungen werden geladen…", attrs: { role: "status" } }));
        } else if (loadErrorText) {
            listbox.appendChild(createColEl(doc, "div", { cls: "mw-collections-listbox-error", text: loadErrorText, attrs: { role: "status" } }));
        }

        const matches = fuzzyFilterCollections(sharedCollectionsCache, query, selected);
        for (let i = 0; i < matches.length; i += 1) {
            const item = matches[i];
            const itemCount = Array.isArray(item.items) ? item.items.length : 0;
            const optEl = createColEl(doc, "div", {
                id: `${idPrefix}-collections-opt-${i}`,
                cls: "mw-collections-option",
                attrs: { role: "option", "aria-selected": "false", "data-collection-id": item.id || "", "data-collection-name": item.name },
            }, [
                createColEl(doc, "span", { cls: "mw-collections-option-name", text: item.name }),
                itemCount > 0 ? createColEl(doc, "span", { cls: "mw-collections-option-meta", text: `${itemCount} ${itemCount === 1 ? "Medium" : "Medien"}` }) : null,
            ]);
            const entryRef = { type: "select", item, el: optEl };
            optEl.addEventListener("mousedown", (e) => e?.preventDefault?.());
            optEl.addEventListener("click", () => selectOption(entryRef));
            listbox.appendChild(optEl);
            renderedOptions.push(entryRef);
        }

        const createOptEl = createColEl(doc, "div", {
            id: `${idPrefix}-collections-opt-create`,
            cls: "mw-collections-option mw-collections-option-create",
            text: trimmedQuery ? `+ Neue Sammlung „${trimmedQuery}“ anlegen…` : "+ Neue Sammlung anlegen…",
            attrs: { role: "option", "aria-selected": "false", "data-action": "create" },
        });
        const createRef = { type: "create", query: trimmedQuery, el: createOptEl };
        createOptEl.addEventListener("mousedown", (e) => e?.preventDefault?.());
        createOptEl.addEventListener("click", () => selectOption(createRef));
        listbox.appendChild(createOptEl);
        renderedOptions.push(createRef);

        if (activeOptionIndex >= renderedOptions.length) activeOptionIndex = renderedOptions.length - 1;
        if (activeOptionIndex < 0 && renderedOptions.length > 0) activeOptionIndex = 0;
        syncActiveOptionDom();
    }

    function openDropdown({ triggerLazyLoad = true } = {}) {
        dropdownOpen = true;
        setElementClass(listbox, "hidden", false);
        safeSetAttribute(input, "aria-expanded", "true");
        renderListbox();
        if (triggerLazyLoad && !sharedCollectionsLoaded) {
            isLoadingList = true;
            loadErrorText = "";
            renderListbox();
            ensureCollectionsLoaded(fetchFn).then((res) => {
                isLoadingList = false;
                loadErrorText = res.ok ? "" : (res.error || "");
                if (dropdownOpen) renderListbox();
            });
        }
    }

    function closeDropdown() {
        dropdownOpen = false;
        activeOptionIndex = -1;
        setElementClass(listbox, "hidden", true);
        safeSetAttribute(input, "aria-expanded", "false");
        if (typeof input.removeAttribute === "function") input.removeAttribute("aria-activedescendant");
    }

    function selectOption(optRef) {
        if (!optRef) return;
        if (optRef.type === "select" && optRef.item) {
            input.value = "";
            addCollection({ name: optRef.item.name, tmdb_collection_id: optRef.item.tmdb_collection_id || null }, { silent: false });
            closeDropdown();
            return;
        }
        if (optRef.type === "create") {
            const prefill = cleanCollectionName(input.value || optRef.query || "");
            closeDropdown();
            openCollectionsNewDialog({
                document: doc,
                fetch: fetchFn,
                initialName: prefill,
                onCreated: (created) => {
                    input.value = "";
                    addCollection({ name: created.name, tmdb_collection_id: created.tmdb_collection_id || null }, { silent: false, reason: "create" });
                },
            });
        }
    }

    function getSelected() {
        return selected.map((c) => ({ name: c.name, tmdb_collection_id: c.tmdb_collection_id || null }));
    }

    function setSelected(nextList, { silent = true } = {}) {
        selected = normalizeCollectionsSelection(nextList || []);
        renderChips();
        if (dropdownOpen) renderListbox();
        if (!silent) emitChange("set");
        return getSelected();
    }

    function addCollection(entry, { silent = false, reason = "add" } = {}) {
        const normalized = normalizeCollectionsSelection([entry]);
        if (normalized.length === 0) return false;
        const candidate = normalized[0];
        const existing = selected.find((c) => c.name.toLowerCase() === candidate.name.toLowerCase());
        if (existing) {
            if (!existing.tmdb_collection_id && candidate.tmdb_collection_id) existing.tmdb_collection_id = candidate.tmdb_collection_id;
            return false;
        }
        selected.push(candidate);
        renderChips();
        if (dropdownOpen) renderListbox();
        if (!silent) emitChange(reason);
        return true;
    }

    function removeCollection(name, { silent = false } = {}) {
        const key = cleanCollectionName(name).toLowerCase();
        if (!key) return false;
        const before = selected.length;
        selected = selected.filter((c) => c.name.toLowerCase() !== key);
        if (selected.length === before) return false;
        renderChips();
        if (dropdownOpen) renderListbox();
        if (!silent) emitChange(selected.length === 0 ? "clear" : "remove");
        return true;
    }

    function clear({ silent = false } = {}) {
        const hadAny = selected.length > 0;
        selected = [];
        input.value = "";
        renderChips();
        if (dropdownOpen) renderListbox();
        if (!silent && hadAny) emitChange("clear");
    }

    function handleCacheEvent(eventInfo) {
        if (!eventInfo) return;
        let mutated = false;
        if (eventInfo.type === "rename" && eventInfo.oldName && eventInfo.collection) {
            const oldKey = cleanCollectionName(eventInfo.oldName).toLowerCase();
            selected = selected.map((c) => {
                if (c.name.toLowerCase() === oldKey) {
                    mutated = true;
                    return { name: eventInfo.collection.name, tmdb_collection_id: eventInfo.collection.tmdb_collection_id || c.tmdb_collection_id || null };
                }
                return c;
            });
        } else if (eventInfo.type === "delete" && eventInfo.name) {
            const delKey = cleanCollectionName(eventInfo.name).toLowerCase();
            const before = selected.length;
            selected = selected.filter((c) => c.name.toLowerCase() !== delKey);
            if (selected.length !== before) mutated = true;
        }
        if (mutated) { renderChips(); emitChange("sync"); }
        if (dropdownOpen) renderListbox();
    }

    input.addEventListener("focus", () => openDropdown({ triggerLazyLoad: true }));
    input.addEventListener("click", () => openDropdown({ triggerLazyLoad: true }));
    input.addEventListener("input", () => { activeOptionIndex = 0; openDropdown({ triggerLazyLoad: true }); });
    input.addEventListener("keydown", (e) => {
        if (!e) return;
        if (e.key === "ArrowDown") {
            e.preventDefault?.();
            if (!dropdownOpen) { openDropdown({ triggerLazyLoad: true }); activeOptionIndex = 0; }
            else if (renderedOptions.length > 0) activeOptionIndex = (activeOptionIndex + 1) % renderedOptions.length;
            syncActiveOptionDom();
        } else if (e.key === "ArrowUp") {
            e.preventDefault?.();
            if (!dropdownOpen) { openDropdown({ triggerLazyLoad: true }); activeOptionIndex = Math.max(0, renderedOptions.length - 1); }
            else if (renderedOptions.length > 0) activeOptionIndex = (activeOptionIndex - 1 + renderedOptions.length) % renderedOptions.length;
            syncActiveOptionDom();
        } else if (e.key === "Enter") {
            if (e.isComposing) return;
            e.preventDefault?.();
            if (!dropdownOpen) openDropdown({ triggerLazyLoad: true });
            const targetOpt = renderedOptions[activeOptionIndex] || renderedOptions[0];
            if (targetOpt) selectOption(targetOpt);
        } else if (e.key === "Escape") {
            if (dropdownOpen) {
                closeDropdown();
                e.preventDefault?.();
                e.stopPropagation?.();
            }
        } else if (e.key === "Backspace" && String(input.value || "") === "" && selected.length > 0) {
            removeCollection(selected[selected.length - 1].name, { silent: false });
        }
    });

    const handleDocClick = (e) => {
        if (!dropdownOpen) return;
        const target = e?.target;
        if (!target) { closeDropdown(); return; }
        if (typeof root.contains === "function" && root.contains(target)) return;
        for (let cur = target; cur; cur = cur.parentNode || cur.parentElement || null) {
            if (cur === root) return;
        }
        closeDropdown();
    };
    doc.addEventListener?.("click", handleDocClick);
    renderChips();

    const controller = {
        container,
        elements: { root, label, manageBtn, chipsList, input, listbox },
        getSelected,
        setSelected,
        addCollection,
        removeCollection,
        clear,
        openDropdown: () => openDropdown({ triggerLazyLoad: true }),
        closeDropdown,
        isOpen: () => dropdownOpen,
        refreshFromCache: () => { if (dropdownOpen) renderListbox(); },
        _handleCacheEvent: handleCacheEvent,
        destroy() {
            mountedCollectionPickers.delete(controller);
            doc.removeEventListener?.("click", handleDocClick);
        },
    };
    mountedCollectionPickers.add(controller);
    container._collectionsPicker = controller;
    return controller;
}

export default {
    renderNfoEditor,
    getNfoEditorValues,
    buildMovieNfoOverrides,
    buildWizardMovieOverrides,
    normalizeFskValue,
    normalizeFsk,
    parseFskLookupSubject,
    buildFskLookupUrl,
    syncFskLookupAnchor,
    parseGenresInput,
    parseGenres,
    formatGenresValue,
    formatProviderLabel,
    normalizeCollectionsSelection,
    collectionsListsEqual,
    fuzzyFilterCollections,
    getCachedCollections,
    setCachedCollections,
    upsertCollectionInCache,
    removeCollectionFromCache,
    resetCollectionsCache,
    ensureCollectionsLoaded,
    renderCollectionsPicker,
    openCollectionsNewDialog,
    openCollectionsManageDialog,
};
