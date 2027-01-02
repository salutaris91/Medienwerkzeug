import {
    renderNfoEditor,
    buildMovieNfoOverrides,
    formatProviderLabel,
    renderCollectionsPicker,
    normalizeCollectionsSelection,
    upsertCollectionInCache,
    normalizeTagsList,
    renderTagsInlineBar,
    formatTagsSummary,
    isTagsModalOpen,
} from './nfo_editor.js?v=179';
import { formatBytes, formatConversionEstimate } from './format.js?v=179';
import {
    renderPreviewData,
    collectPreviewSelection,
} from './preview_render.js?v=179';

const VIDEO_EXT_RE = /\.(mp4|mkv|avi|webm|mov|m4v|3gp|ts|m2ts|flv|wmv)$/i;
const URL_INPUT_RE = /^https?:\/\//i;
const UNSUPPORTED_URL_MESSAGE = "Link konnte nicht zugeordnet werden. Unterstützt werden öffentlich-rechtliche Mediatheken (z. B. ARD, ZDF, ARTE, 3sat), TMDb und OFDb — oder nutze die Titelsuche.";

let activeWizardInstance = null;
const searchInputValueHooks = new WeakMap();

/**
 * Intercepts programmatic `.value = ...` assignments on `#mw-wizard-search-input`
 * (without relying on synthetic input/change events) while delegating to any
 * prototype accessor such as HTMLInputElement.prototype.value.
 */
function bindSearchInputValueSync(inputEl, onValueChange) {
    if (!inputEl || (typeof inputEl !== "object" && typeof inputEl !== "function")) return;
    const alreadyHooked = searchInputValueHooks.has(inputEl);
    searchInputValueHooks.set(inputEl, onValueChange);
    if (alreadyHooked) return;

    const own = Object.getOwnPropertyDescriptor(inputEl, "value");
    let baseDesc = null;
    let isOwnData = false;
    let configurable = true;

    if (own && (typeof own.get === "function" || typeof own.set === "function")) {
        baseDesc = own;
        configurable = own.configurable !== false;
    } else if (own) {
        baseDesc = own;
        isOwnData = true;
        configurable = own.configurable !== false;
    } else {
        let proto = Object.getPrototypeOf(inputEl);
        while (proto) {
            const protoDesc = Object.getOwnPropertyDescriptor(proto, "value");
            if (protoDesc) {
                baseDesc = protoDesc;
                break;
            }
            proto = Object.getPrototypeOf(proto);
        }
    }

    if (!configurable || !Object.isExtensible(inputEl)) return;

    let storedValue = isOwnData
        ? String((baseDesc && "value" in baseDesc ? baseDesc.value : inputEl.value) ?? "")
        : "";

    Object.defineProperty(inputEl, "value", {
        configurable: true,
        enumerable: true,
        get() {
            if (!isOwnData && baseDesc && typeof baseDesc.get === "function") {
                return baseDesc.get.call(this);
            }
            return storedValue;
        },
        set(nextVal) {
            const normalized = nextVal === undefined || nextVal === null ? "" : String(nextVal);
            if (!isOwnData && baseDesc && typeof baseDesc.set === "function") {
                baseDesc.set.call(this, normalized);
            } else {
                storedValue = normalized;
            }
            const hook = searchInputValueHooks.get(this);
            if (typeof hook === "function") {
                hook();
            }
        },
    });
}

function normalizeWizardMediaType(rawType) {
    return String(rawType || "").trim().toLowerCase() === "doku" ? "doku" : "movie";
}

function buildCleanedFilenameSearchTerm(projectName, videoFilenames) {
    const rawCandidate = (Array.isArray(videoFilenames) && videoFilenames.length > 0 ? videoFilenames[0] : "") || projectName;
    const base = String(rawCandidate || "").split("/").pop().split("\\").pop().trim();
    if (!base) return "";
    const withoutExt = base.replace(VIDEO_EXT_RE, "");
    return withoutExt.replace(/[._-]+/g, " ").replace(/\s+/g, " ").trim() || base;
}

function buildGoogleSearchUrl(query) {
    const cleaned = String(query || "").trim();
    if (!cleaned) return "";
    const params = new URLSearchParams({ q: cleaned });
    return `https://www.google.com/search?${params.toString()}`;
}

function isCompleteHttpUrl(rawText) {
    const trimmed = String(rawText || "").trim();
    if (!URL_INPUT_RE.test(trimmed)) return false;
    try {
        const parsed = new URL(trimmed);
        return (parsed.protocol === "http:" || parsed.protocol === "https:")
            && Boolean(parsed.hostname)
            && parsed.hostname.includes(".");
    } catch (_) {
        return false;
    }
}

function cleanMediathekTitleSuffixes(rawTitle) {
    return String(rawTitle || "")
        .replace(/\s*\(Mediathek.*?\)/gi, "")
        .replace(/\s*\(Freie Mediathek.*?\)/gi, "")
        .replace(/\s*\[[^\[\]]+\]\s*$/, "")
        .trim();
}

function formatMediathekSearchMeta(item) {
    if (!item || typeof item !== "object") return "";
    const parts = [];
    const channel = String(item.channel || "").trim();
    if (channel) parts.push(channel);
    const dateVal = String(item.release_date || item.year || "").trim();
    if (dateVal) parts.push(dateVal);
    const durNum = Number(item.duration_seconds);
    if (Number.isFinite(durNum) && durNum > 0) {
        parts.push(`${Math.max(1, Math.round(durNum / 60))} min`);
    }
    return parts.join(" · ");
}

function hasNonEmptyLocalMetadata(meta) {
    if (!meta || typeof meta !== "object") return false;
    return Boolean(
        String(meta.title || "").trim()
        || String(meta.plot || "").trim()
        || String(meta.year || "").trim()
        || String(meta.channel || "").trim()
        || (Array.isArray(meta.genres) && meta.genres.some((g) => String(g || "").trim()))
    );
}

function buildLocalInfoProviderEntry(meta) {
    const genres = Array.isArray(meta && meta.genres)
        ? meta.genres.map((g) => String(g || "").trim()).filter(Boolean)
        : [];
    return {
        provider: "local_info",
        movie_id: "",
        status: "ok",
        error: null,
        fields: {
            title: String((meta && meta.title) || "").trim(),
            year: String((meta && meta.year) || "").trim(),
            plot: String((meta && meta.plot) || "").trim(),
            fsk: "",
            genres,
        },
    };
}

function formatSingleProviderHeaderBadge(provider) {
    const norm = String(provider || "").trim().toLowerCase();
    if (norm === "mediathek") return "Mediathek";
    if (norm === "local_info") return "Datei-Info";
    return String(provider || "").toUpperCase();
}

function parseSearchItemTitleAndYear(item) {
    const rawName = String(item?.name || item?.title || "").trim();
    const yearMatch = rawName.match(/\((\d{4})\)\s*$/);
    const year = yearMatch ? yearMatch[1] : String(item?.year || "").trim();
    const titlePart = rawName.replace(/\s*\((?:\d{4}|\?\?\?\?)\)\s*$/, "").trim();
    const normTitle = titlePart.toLowerCase().replace(/[^a-z0-9äöüß]+/gi, "");
    return { normTitle, year };
}

function findCounterpartInSearchResults(clickedItem, results) {
    if (!clickedItem || !Array.isArray(results) || results.length === 0) return null;
    const clickedProv = String(clickedItem.provider || "tmdb").toLowerCase() === "tmdb_movie"
        ? "tmdb"
        : String(clickedItem.provider || "tmdb").toLowerCase();
    if (clickedProv !== "tmdb" && clickedProv !== "ofdb") return null;
    const targetProv = clickedProv === "ofdb" ? "tmdb" : "ofdb";
    const { normTitle, year } = parseSearchItemTitleAndYear(clickedItem);
    if (!normTitle) return null;

    for (const cand of results) {
        const candProv = String(cand?.provider || "tmdb").toLowerCase() === "tmdb_movie"
            ? "tmdb"
            : String(cand?.provider || "tmdb").toLowerCase();
        if (candProv !== targetProv) continue;
        const candParsed = parseSearchItemTitleAndYear(cand);
        if (candParsed.normTitle !== normTitle) continue;
        if (year && candParsed.year && year !== candParsed.year) continue;
        return {
            id: String(cand.id ?? ""),
            name: String(cand.name || cand.title || ""),
            provider: candProv,
        };
    }
    return null;
}

function mkEl(doc, tag, { id = "", cls = "", text = "", type = "", attrs = {} } = {}, children = []) {
    const el = doc.createElement(tag);
    if (id) el.id = id;
    if (cls) el.className = cls;
    if (type) el.type = type;
    if (text) el.textContent = text;
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
        if (k === "src") el.src = String(v);
        if (k === "alt") el.alt = String(v);
    }
    for (const ch of children) {
        if (ch) el.appendChild(ch);
    }
    return el;
}

function buildResultGroupDom(doc, key, titleText, initialCollapsed = false) {
    const collapsedCls = initialCollapsed ? " collapsed" : "";
    const contentHiddenCls = initialCollapsed ? " hidden" : "";
    return mkEl(
        doc,
        "div",
        { id: `mw-wizard-group-${key}`, cls: `mw-wizard-result-group${collapsedCls}` },
        [
            mkEl(
                doc,
                "button",
                {
                    id: `mw-wizard-group-header-${key}`,
                    cls: `mw-wizard-result-group-header${collapsedCls}`,
                    type: "button",
                    attrs: { "aria-expanded": initialCollapsed ? "false" : "true" },
                },
                [
                    mkEl(doc, "span", { id: `mw-wizard-group-title-${key}`, text: titleText }),
                    mkEl(doc, "span", { cls: "mw-wizard-result-group-chevron", text: "▼" }),
                ]
            ),
            mkEl(doc, "div", { id: `mw-wizard-list-${key}`, cls: `mw-wizard-result-group-content${contentHiddenCls}` }),
        ]
    );
}

function buildOptionsGroupDom(doc) {
    const optConvert = mkEl(doc, "input", { id: "mw-wizard-option-convert", type: "checkbox", attrs: { checked: "checked" } });
    optConvert.checked = true;

    const qualitySlider = mkEl(doc, "input", {
        id: "mw-wizard-quality-slider",
        type: "range",
        attrs: { min: "10", max: "100", value: "60", step: "1" },
    });
    qualitySlider.value = "60";

    const optDelete = mkEl(doc, "input", { id: "mw-wizard-option-delete", type: "checkbox", attrs: { checked: "checked" } });
    optDelete.checked = true;

    const optCopyNas = mkEl(doc, "input", { id: "mw-wizard-option-copy-nas", type: "checkbox", attrs: { checked: "checked" } });
    optCopyNas.checked = true;

    const nasSelect = mkEl(doc, "select", { id: "mw-wizard-nas-destination", cls: "mw-wizard-select" }, [
        mkEl(doc, "option", { text: "Filme", attrs: { value: "1" } }),
    ]);
    nasSelect.value = "1";

    const optCopyPcloud = mkEl(doc, "input", { id: "mw-wizard-option-copy-pcloud", type: "checkbox" });
    optCopyPcloud.checked = false;

    const pcloudSelect = mkEl(doc, "select", { id: "mw-wizard-pcloud-destination", cls: "mw-wizard-select" }, [
        mkEl(doc, "option", { text: "Filme", attrs: { value: "1" } }),
    ]);
    pcloudSelect.value = "1";

    const qualityLabel = mkEl(doc, "label", { cls: "mw-wizard-label", text: "Qualität: ", attrs: { for: "mw-wizard-quality-slider" } }, [
        mkEl(doc, "span", { id: "mw-wizard-quality-val", text: "60" }),
    ]);

    const optionsGrid = mkEl(doc, "div", { cls: "mw-wizard-options-grid" }, [
        mkEl(doc, "label", { cls: "mw-wizard-option-row" }, [
            optConvert,
            mkEl(doc, "span", { text: "Zu H.265 konvertieren" }),
        ]),
        mkEl(doc, "div", { id: "mw-wizard-quality-slider-container", cls: "mw-wizard-option-sub" }, [
            qualityLabel,
            qualitySlider,
        ]),
        mkEl(doc, "label", { cls: "mw-wizard-option-row" }, [
            optDelete,
            mkEl(doc, "span", { text: "Original löschen" }),
        ]),
        mkEl(doc, "div", {
            id: "mw-wizard-size-estimate",
            cls: "mw-wizard-size-estimate hidden",
            attrs: { role: "status", "aria-live": "polite" },
        }),
    ]);

    // NAS/pCloud targets live next to the destination path (summary card), not in this group.
    const targetsBlock = mkEl(doc, "div", { id: "mw-wizard-targets", cls: "mw-wizard-targets" }, [
        mkEl(doc, "label", { cls: "mw-wizard-option-row" }, [
            optCopyNas,
            mkEl(doc, "span", { text: "Auf NAS kopieren" }),
        ]),
        mkEl(doc, "div", { id: "mw-wizard-nas-destination-container", cls: "mw-wizard-option-sub" }, [
            mkEl(doc, "label", { cls: "mw-wizard-label", text: "NAS Ziel-Kategorie", attrs: { for: "mw-wizard-nas-destination" } }),
            nasSelect,
        ]),
        mkEl(doc, "label", { cls: "mw-wizard-option-row" }, [
            optCopyPcloud,
            mkEl(doc, "span", { text: "Auf pCloud kopieren" }),
        ]),
        mkEl(doc, "div", { id: "mw-wizard-pcloud-destination-container", cls: "mw-wizard-option-sub hidden" }, [
            mkEl(doc, "label", { cls: "mw-wizard-label", text: "pCloud Ziel-Kategorie", attrs: { for: "mw-wizard-pcloud-destination" } }),
            pcloudSelect,
            mkEl(doc, "div", { id: "mw-wizard-secondary-upload-hint", cls: "mw-wizard-secondary-hint hidden", attrs: { role: "note" } }),
        ]),
    ]);

    const group = mkEl(
        doc,
        "div",
        { id: "mw-wizard-group-options", cls: "mw-wizard-result-group" },
        [
            mkEl(
                doc,
                "button",
                {
                    id: "mw-wizard-group-header-options",
                    cls: "mw-wizard-result-group-header",
                    type: "button",
                    attrs: { "aria-expanded": "true" },
                },
                [
                    mkEl(doc, "span", { id: "mw-wizard-group-title-options", text: "Qualität & Conversion" }),
                    mkEl(doc, "span", { id: "mw-wizard-options-summary", cls: "mw-wizard-options-summary" }),
                    mkEl(doc, "span", { cls: "mw-wizard-result-group-chevron", text: "▼" }),
                ]
            ),
            mkEl(doc, "div", { id: "mw-wizard-options-content", cls: "mw-wizard-result-group-content" }, [
                optionsGrid,
            ]),
        ]
    );
    return { group, targetsBlock };
}

function buildWizardDom(doc, modalOverlay) {
    modalOverlay.classList.add("mw-modal-overlay", "mw-wizard-overlay", "hidden");
    const stepDefs = [
        [1, "Film suchen"],
        [2, "Metadaten"],
        [3, "Artwork"],
        [4, "Übersicht"],
    ];
    const stepper = mkEl(
        doc,
        "div",
        { id: "mw-wizard-stepper", cls: "mw-wizard-stepper" },
        stepDefs.map(([num, label]) =>
            mkEl(
                doc,
                "div",
                { cls: `mw-wizard-step${num === 1 ? " active" : ""}`, attrs: { "data-step": num } },
                [
                    mkEl(doc, "span", { cls: `step-dot${num === 1 ? " active" : ""}`, text: String(num) }),
                    mkEl(doc, "span", { cls: "mw-wizard-step-label", text: label }),
                ]
            )
        )
    );

    const searchInput = mkEl(doc, "input", {
        id: "mw-wizard-search-input",
        cls: "mw-wizard-input",
        type: "text",
        attrs: {
            "aria-label": "Filmtitel oder Suchbegriff",
            autocorrect: "off",
            autocapitalize: "none",
            spellcheck: "false",
            "aria-describedby": "mw-wizard-search-hint mw-wizard-search-resolve",
        },
    });
    searchInput.placeholder = "Titel oder Direkt-Link (Mediathek, TMDb, OFDb)...";

    const googleQueryLink = mkEl(doc, "a", {
        id: "mw-wizard-google-query-link",
        cls: "mw-wizard-input-google-link hidden",
        attrs: {
            href: "#",
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": "Auf Google suchen (öffnet neuen Tab)",
            title: "Auf Google suchen",
        },
    });
    googleQueryLink.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="lucide lucide-globe"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>';

    const step1 = mkEl(
        doc,
        "section",
        { id: "mw-wizard-step-1", cls: "mw-wizard-panel active", attrs: { "data-step-panel": "1" } },
        [
            mkEl(doc, "div", { cls: "mw-wizard-search-row" }, [
                mkEl(doc, "div", { cls: "mw-wizard-search-input-wrap" }, [
                    searchInput,
                    googleQueryLink,
                ]),
                mkEl(doc, "button", { id: "mw-wizard-search-btn", cls: "btn btn-primary", type: "button", text: "Suchen" }),
                mkEl(doc, "button", { id: "mw-wizard-manual-btn", cls: "btn btn-secondary", type: "button", text: "Metadaten manuell eintragen" }),
            ]),
            mkEl(doc, "div", { cls: "mw-wizard-search-subbar" }, [
                mkEl(doc, "div", { cls: "mw-wizard-search-hints" }, [
                    mkEl(doc, "div", {
                        id: "mw-wizard-search-hint",
                        cls: "mw-wizard-search-hint",
                        text: "Titel suchen oder Direkt-Link einfügen (Mediathek, TMDb, OFDb).",
                    }),
                    mkEl(doc, "div", {
                        id: "mw-wizard-search-resolve",
                        cls: "mw-wizard-search-resolve hidden",
                        attrs: { role: "status", "aria-live": "polite" },
                    }),
                ]),
                mkEl(doc, "button", {
                    id: "mw-wizard-switch-series-btn",
                    cls: "mw-wizard-series-escape-btn",
                    type: "button",
                    text: "Mehrteilige Reihe? → Als Serie verarbeiten",
                }),
            ]),
            mkEl(doc, "div", { id: "mw-wizard-search-results", cls: "mw-wizard-search-results" }),
        ]
    );

    const step2 = mkEl(
        doc,
        "section",
        { id: "mw-wizard-step-2", cls: "mw-wizard-panel hidden", attrs: { "data-step-panel": "2" } },
        [
            mkEl(doc, "div", { cls: "mw-wizard-meta-header hidden", attrs: { "aria-hidden": "true" } }, [
                mkEl(doc, "span", { id: "mw-wizard-selected-info", cls: "mw-wizard-selected-info" }),
            ]),
            mkEl(doc, "div", {
                id: "mw-wizard-duration-check",
                cls: "mw-wizard-duration-check hidden",
                attrs: { role: "status", "aria-live": "polite" },
            }),
            mkEl(
                doc,
                "div",
                {
                    id: "mw-wizard-meta-compact-card",
                    cls: "mw-wizard-meta-compact-card",
                    attrs: { "aria-label": "Metadaten-Vorschau" },
                },
                [
                    mkEl(doc, "div", { cls: "mw-wizard-meta-compact-top" }, [
                        mkEl(doc, "div", { cls: "mw-wizard-meta-compact-facts" }, [
                            mkEl(doc, "span", { id: "mw-wizard-meta-compact-title", cls: "mw-wizard-meta-compact-title" }),
                            mkEl(doc, "span", { id: "mw-wizard-meta-compact-fsk", cls: "mw-wizard-meta-compact-pill hidden" }),
                            mkEl(doc, "button", {
                                id: "mw-wizard-meta-compact-fsk-missing",
                                cls: "mw-wizard-meta-compact-pill mw-wizard-meta-compact-pill-warn hidden",
                                type: "button",
                                text: "FSK fehlt · ergänzen",
                            }),
                            mkEl(doc, "span", { id: "mw-wizard-meta-compact-genres", cls: "mw-wizard-meta-compact-genres hidden" }),
                        ]),
                        mkEl(doc, "span", {
                            id: "mw-wizard-meta-compact-edit-label",
                            cls: "mw-wizard-meta-compact-edit-label hidden",
                            text: "Metadaten bearbeiten",
                        }),
                        mkEl(doc, "div", { cls: "mw-wizard-meta-compact-actions" }, [
                            mkEl(doc, "span", { id: "mw-wizard-provider-badge", cls: "mw-wizard-badge" }),
                            mkEl(doc, "button", {
                                id: "mw-wizard-meta-toggle-btn",
                                cls: "btn btn-secondary btn-sm mw-wizard-meta-toggle-btn",
                                type: "button",
                                text: "Metadaten bearbeiten ▾",
                                attrs: {
                                    "aria-expanded": "false",
                                    "aria-controls": "mw-wizard-nfo-editor-container",
                                },
                            }),
                        ]),
                    ]),
                    mkEl(doc, "p", { id: "mw-wizard-meta-compact-plot", cls: "mw-wizard-meta-compact-plot hidden" }),
                    mkEl(doc, "div", {
                        id: "mw-wizard-meta-plot-popover",
                        cls: "mw-wizard-meta-plot-popover hidden",
                        attrs: { role: "tooltip", "aria-hidden": "true" },
                    }),
                ]
            ),
            mkEl(doc, "div", { id: "mw-wizard-nfo-editor-container", cls: "mw-wizard-editor-host" }),
            mkEl(
                doc,
                "div",
                {
                    id: "mw-wizard-tmdb-collection-banner",
                    cls: "mw-wizard-tmdb-collection-banner hidden",
                    attrs: { role: "status", "aria-live": "polite" },
                },
                [
                    mkEl(doc, "span", { id: "mw-wizard-tmdb-collection-text", cls: "mw-wizard-tmdb-collection-text" }),
                    mkEl(doc, "button", {
                        id: "mw-wizard-tmdb-collection-apply-btn",
                        cls: "btn btn-secondary btn-xs mw-wizard-tmdb-collection-apply-btn",
                        type: "button",
                        text: "Übernehmen",
                    }),
                ]
            ),
            mkEl(doc, "div", { id: "mw-wizard-collections-container", cls: "mw-wizard-collections-host" }),
            mkEl(doc, "div", { id: "mw-wizard-tags-container", cls: "mw-wizard-tags-host" }),
        ]
    );

    const artworkSearchInput = mkEl(doc, "input", {
        id: "mw-wizard-artwork-search-input",
        cls: "mw-wizard-input mw-wizard-artwork-search-input",
        type: "text",
        attrs: { "aria-label": "Filmtitel für TMDb-Bilder suchen" },
    });
    artworkSearchInput.placeholder = "Anderen Filmtitel für TMDb-Bilder suchen...";

    const artworkUploadInput = mkEl(doc, "input", {
        id: "mw-wizard-artwork-upload-input",
        cls: "hidden",
        type: "file",
        attrs: {
            accept: ".jpg,.jpeg,.png,.webp",
            "aria-label": "Eigenes Bild hochladen",
        },
    });

    const tmdbLogoWrap = mkEl(doc, "span", { cls: "mw-wizard-tmdb-logo-wrap" });
    tmdbLogoWrap.innerHTML = '<svg id="mw-wizard-tmdb-logo" class="mw-wizard-tmdb-logo" role="img" aria-label="TMDB" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24" width="60" height="12"><rect width="120" height="24" rx="4" fill="#0d253f"></rect><rect x="78" y="6" width="34" height="12" rx="6" fill="#01b4e4"></rect><circle cx="84" cy="12" r="4" fill="#90cea1"></circle><path d="M10 7h12v3h-4.5v7h-3v-7H10V7zm15 0h3.2l2.8 5.2L33.8 7H37v10h-2.8v-5.5l-2.5 4.5h-1.4l-2.5-4.5V17H25V7zm16 0h4.8c3 0 5 2 5 5s-2 5-5 5H41V7zm2.8 2.5v5h1.9c1.4 0 2.3-.9 2.3-2.5s-.9-2.5-2.3-2.5h-1.9zM54 7h5.2c2.1 0 3.5 1 3.5 2.5 0 1-.6 1.8-1.5 2.1 1.1.3 1.8 1.1 1.8 2.3 0 1.8-1.5 3.1-3.8 3.1H54V7zm2.8 2.2v1.8h2c.7 0 1.1-.4 1.1-.9s-.4-.9-1.1-.9h-2zm0 3.8v2h2.2c.8 0 1.3-.4 1.3-1s-.5-1-1.3-1h-2.2z" fill="#90cea1"></path></svg>';
    const parsedSvg = tmdbLogoWrap.children && tmdbLogoWrap.children[0];
    if (parsedSvg && typeof parsedSvg.setAttribute === "function") {
        parsedSvg.setAttribute("role", "img");
        parsedSvg.setAttribute("aria-label", "TMDB");
    }

    const step3 = mkEl(
        doc,
        "section",
        { id: "mw-wizard-step-3", cls: "mw-wizard-panel hidden", attrs: { "data-step-panel": "3" } },
        [
            mkEl(doc, "div", { id: "mw-wizard-artwork-source-bar", cls: "mw-wizard-artwork-source-bar" }, [
                mkEl(doc, "span", { id: "mw-wizard-artwork-source-info", cls: "mw-wizard-artwork-source-info", text: "Bildquelle: TMDb" }),
                mkEl(doc, "select", { id: "mw-wizard-artwork-match-select", cls: "mw-wizard-select mw-wizard-artwork-match-select hidden", attrs: { "aria-label": "TMDb-Film für Artwork wählen" } }),
                artworkSearchInput,
                mkEl(doc, "button", { id: "mw-wizard-artwork-search-btn", cls: "btn btn-secondary btn-sm", type: "button", text: "Bilder suchen" }),
                mkEl(doc, "button", { id: "mw-wizard-artwork-local-reset-btn", cls: "btn btn-secondary btn-sm hidden", type: "button", text: "↺ Sender & Video" }),
            ]),
            mkEl(doc, "div", { cls: "mw-wizard-tabs", attrs: { role: "tablist", "aria-label": "Artwork-Rollen" } }, [
                mkEl(doc, "button", { id: "mw-wizard-tab-poster", cls: "mw-wizard-tab active", type: "button", text: "Poster (2:3)", attrs: { "data-artwork-tab": "poster", role: "tab", "aria-selected": "true", "aria-controls": "mw-wizard-artwork-poster" } }),
                mkEl(doc, "button", { id: "mw-wizard-tab-fanart", cls: "mw-wizard-tab", type: "button", text: "Hintergrundbild (16:9)", attrs: { "data-artwork-tab": "fanart", role: "tab", "aria-selected": "false", "aria-controls": "mw-wizard-artwork-fanart" } }),
                mkEl(doc, "button", { id: "mw-wizard-tab-logo", cls: "mw-wizard-tab", type: "button", text: "Logo", attrs: { "data-artwork-tab": "logo", role: "tab", "aria-selected": "false", "aria-controls": "mw-wizard-artwork-logo" } }),
            ]),
            mkEl(doc, "div", { id: "mw-wizard-artwork-toolbar", cls: "mw-wizard-artwork-toolbar" }, [
                mkEl(doc, "button", { id: "mw-wizard-artwork-deselect-btn", cls: "btn btn-secondary btn-sm", type: "button", text: "Kein Bild für diese Rolle", attrs: { "aria-pressed": "false" } }),
                mkEl(doc, "div", { cls: "mw-wizard-artwork-toolbar-actions" }, [
                    mkEl(doc, "button", { id: "mw-wizard-artwork-rescan-btn", cls: "btn btn-secondary btn-sm hidden", type: "button", text: "↻ Andere Szenen" }),
                    artworkUploadInput,
                    mkEl(doc, "button", { id: "mw-wizard-artwork-upload-btn", cls: "btn btn-secondary btn-sm", type: "button", text: "Eigenes Bild wählen…" }),
                ]),
            ]),
            mkEl(doc, "div", { id: "mw-wizard-artwork-poster", cls: "mw-wizard-artwork-panel mw-wizard-artwork-placeholder active", attrs: { role: "tabpanel", "aria-labelledby": "mw-wizard-tab-poster" }, text: "Automatischer Poster-Download (TMDb) ist aktiv. Dieser Schritt kann übersprungen werden." }),
            mkEl(doc, "div", { id: "mw-wizard-artwork-fanart", cls: "mw-wizard-artwork-panel mw-wizard-artwork-placeholder hidden", attrs: { role: "tabpanel", "aria-labelledby": "mw-wizard-tab-fanart", hidden: "" }, text: "Automatischer Hintergrundbild-Download (TMDb) ist aktiv. Dieser Schritt kann übersprungen werden." }),
            mkEl(doc, "div", { id: "mw-wizard-artwork-logo", cls: "mw-wizard-artwork-panel mw-wizard-artwork-placeholder hidden", attrs: { role: "tabpanel", "aria-labelledby": "mw-wizard-tab-logo", hidden: "" }, text: "Automatischer Logo-Download (TMDb) ist aktiv. Dieser Schritt kann übersprungen werden." }),
            mkEl(doc, "div", { id: "mw-wizard-tmdb-attribution", cls: "mw-wizard-tmdb-attribution" }, [
                tmdbLogoWrap,
                mkEl(doc, "span", { id: "mw-wizard-tmdb-attribution-text", cls: "mw-wizard-tmdb-attribution-text", text: "This product uses the TMDB API but is not endorsed or certified by TMDB." }),
            ]),
        ]
    );

    const optionsDom = buildOptionsGroupDom(doc);
    const step4 = mkEl(
        doc,
        "section",
        { id: "mw-wizard-step-4", cls: "mw-wizard-panel hidden", attrs: { "data-step-panel": "4" } },
        [
            mkEl(doc, "div", { id: "mw-wizard-similar-existing", cls: "mw-wizard-similar-box hidden" }, [
                mkEl(doc, "div", { id: "mw-wizard-similar-existing-text", cls: "mw-wizard-similar-text" }),
            ]),
            mkEl(doc, "div", { cls: "mw-wizard-result-summary" }, [
                mkEl(doc, "div", { id: "mw-wizard-result-title", cls: "mw-wizard-result-title" }),
                mkEl(doc, "div", { cls: "mw-wizard-result-dest-label", text: "Zielpfad" }),
                mkEl(doc, "div", { id: "mw-wizard-destination", cls: "mw-wizard-result-destination", text: "Wird berechnet..." }),
                optionsDom.targetsBlock,
                mkEl(doc, "div", { id: "mw-wizard-summary", cls: "mw-wizard-summary" }),
                mkEl(doc, "div", { id: "mw-wizard-tags-summary", cls: "mw-wizard-summary-row mw-wizard-tags-summary" }),
            ]),
            buildResultGroupDom(doc, "renames", "Umbenennungen (0)", false),
            buildResultGroupDom(doc, "subs", "Untertitel & Extras (0)", false),
            buildResultGroupDom(doc, "junk", "Junk-Dateien (0)", false),
            optionsDom.group,
        ]
    );

    const seriesContext = mkEl(
        doc,
        "div",
        {
            id: "mw-wizard-series-context",
            cls: "mw-wizard-series-context hidden",
            attrs: { role: "region", "aria-label": "Filmreihen-Fortschritt" },
        },
        [
            mkEl(doc, "div", { cls: "mw-wizard-queue-main" }, [
                mkEl(doc, "span", { cls: "mw-wizard-queue-icon", text: "🎬", attrs: { "aria-hidden": "true" } }),
                mkEl(doc, "span", { id: "mw-wizard-queue-label", cls: "mw-wizard-queue-label" }),
            ]),
            mkEl(doc, "div", { cls: "mw-wizard-queue-actions" }, [
                mkEl(doc, "div", { id: "mw-wizard-queue-status", cls: "mw-wizard-queue-status", attrs: { "aria-live": "polite" } }),
                mkEl(doc, "button", {
                    id: "mw-wizard-queue-skip-btn",
                    cls: "btn btn-secondary btn-sm mw-wizard-queue-skip-btn",
                    type: "button",
                    text: "Film überspringen →",
                }),
            ]),
            mkEl(doc, "div", {
                id: "mw-wizard-queue-collections-info",
                cls: "mw-wizard-queue-collections-info hidden",
                attrs: { role: "status", "aria-live": "polite" },
            }),
        ]
    );

    const modal = mkEl(doc, "div", { cls: "mw-modal mw-wizard-modal" }, [
        mkEl(doc, "div", { cls: "mw-wizard-header" }, [
            mkEl(doc, "div", { cls: "mw-wizard-header-titles" }, [
                mkEl(doc, "h3", { id: "mw-wizard-title", cls: "mw-wizard-title", text: "Film-Assistent" }),
                mkEl(doc, "div", { cls: "mw-wizard-project-subtitle-row" }, [
                    mkEl(doc, "div", { id: "mw-wizard-project-subtitle", cls: "mw-wizard-project-subtitle hidden" }),
                    mkEl(doc, "a", {
                        id: "mw-wizard-google-file-link",
                        cls: "mw-fsk-lookup-link mw-wizard-google-file-link hidden",
                        text: "Auf Google suchen ↗",
                        attrs: {
                            href: "#",
                            target: "_blank",
                            rel: "noopener noreferrer",
                        },
                    }),
                ]),
            ]),
            mkEl(doc, "div", { cls: "mw-wizard-header-actions" }, [
                mkEl(
                    doc,
                    "div",
                    {
                        id: "mw-wizard-type-switch",
                        cls: "mw-wizard-type-switch",
                        attrs: { role: "group", "aria-label": "Medientyp wählen" },
                    },
                    [
                        mkEl(doc, "button", {
                            id: "mw-wizard-type-movie",
                            cls: "mw-wizard-type-btn active",
                            type: "button",
                            text: "Film",
                            attrs: { "data-type": "movie", "aria-pressed": "true" },
                        }),
                        mkEl(doc, "button", {
                            id: "mw-wizard-type-doku",
                            cls: "mw-wizard-type-btn",
                            type: "button",
                            text: "Doku",
                            attrs: { "data-type": "doku", "aria-pressed": "false" },
                        }),
                    ]
                ),
                mkEl(doc, "button", {
                    id: "mw-wizard-header-switch-series-btn",
                    cls: "btn btn-secondary btn-sm mw-sw-switch-btn",
                    type: "button",
                    text: "Als Serie fortfahren",
                }),
                mkEl(doc, "button", { id: "mw-wizard-close", cls: "close-modal mw-wizard-close-btn", type: "button", text: "×", attrs: { "aria-label": "Schließen" } }),
            ]),
        ]),
        seriesContext,
        stepper,
        mkEl(doc, "div", { id: "mw-wizard-error-banner", cls: "mw-wizard-error-banner hidden" }, [
            mkEl(doc, "span", { id: "mw-wizard-error-text", cls: "mw-wizard-error-text" }),
            mkEl(doc, "button", { id: "mw-wizard-error-retry", cls: "btn btn-secondary btn-sm", type: "button", text: "Erneut versuchen" }),
        ]),
        mkEl(doc, "div", { cls: "mw-wizard-body" }, [step1, step2, step3, step4]),
        mkEl(doc, "div", { cls: "mw-modal-actions mw-wizard-footer" }, [
            mkEl(doc, "button", { id: "mw-wizard-btn-back", cls: "mw-modal-btn mw-modal-btn-cancel hidden", type: "button", text: "Zurück" }),
            mkEl(doc, "button", { id: "mw-wizard-btn-skip", cls: "btn btn-secondary hidden", type: "button", text: "Überspringen" }),
            mkEl(doc, "button", { id: "mw-wizard-btn-next", cls: "btn btn-primary", type: "button", text: "Weiter" }),
            mkEl(doc, "button", { id: "mw-wizard-btn-execute", cls: "mw-modal-btn mw-modal-btn-confirm hidden", type: "button", text: "Jetzt final verarbeiten" }),
        ]),
    ]);
    modalOverlay.appendChild(modal);
}

export function createFilmWizard(options = {}) {
    const doc = options.document || (typeof document !== "undefined" ? document : null);
    if (!doc) throw new Error("createFilmWizard requires a document");

    const fetchFn = options.fetch || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    const confirmFn = options.confirm || (typeof confirm === "function" ? confirm.bind(globalThis) : () => true);
    const setTimeoutFn = options.setTimeout || globalThis.setTimeout.bind(globalThis);
    const clearTimeoutFn = options.clearTimeout || globalThis.clearTimeout.bind(globalThis);
    const LIVE_SEARCH_DEBOUNCE_MS = typeof options.liveSearchDebounceMs === "number"
        ? Math.max(0, options.liveSearchDebounceMs)
        : 380;
    const LIVE_SEARCH_MIN_CHARS = 2;
    let logFn = options.onLog || (typeof globalThis.appendConsoleLog === "function" ? globalThis.appendConsoleLog : null);

    let modalOverlay = doc.getElementById("modal-film-wizard");
    if (!modalOverlay) {
        modalOverlay = doc.createElement("div");
        modalOverlay.id = "modal-film-wizard";
        if (doc.body) doc.body.appendChild(modalOverlay);
    }
    if (!doc.getElementById("mw-wizard-step-1")) {
        buildWizardDom(doc, modalOverlay);
    }

    const getEl = (id) => doc.getElementById(id);
    const panels = [1, 2, 3, 4].map((n) => getEl(`mw-wizard-step-${n}`));
    const wizardTitleEl = getEl("mw-wizard-title");
    const typeSwitchMovieBtn = getEl("mw-wizard-type-movie");
    const typeSwitchDokuBtn = getEl("mw-wizard-type-doku");
    const headerSwitchSeriesBtn = getEl("mw-wizard-header-switch-series-btn");
    const switchSeriesBtn = getEl("mw-wizard-switch-series-btn");
    const searchResolveEl = getEl("mw-wizard-search-resolve");
    const durationCheckEl = getEl("mw-wizard-duration-check");
    const projectSubtitleEl = getEl("mw-wizard-project-subtitle");
    const googleFileLink = getEl("mw-wizard-google-file-link");
    const googleQueryLink = getEl("mw-wizard-google-query-link");
    const seriesContextEl = getEl("mw-wizard-series-context");
    const queueLabelEl = getEl("mw-wizard-queue-label");
    const queueStatusEl = getEl("mw-wizard-queue-status");
    const queueSkipBtn = getEl("mw-wizard-queue-skip-btn");
    const queueCollectionsInfoEl = getEl("mw-wizard-queue-collections-info");
    const stepperEl = getEl("mw-wizard-stepper");
    const closeBtn = getEl("mw-wizard-close");
    const backBtn = getEl("mw-wizard-btn-back");
    const skipBtn = getEl("mw-wizard-btn-skip");
    const nextBtn = getEl("mw-wizard-btn-next");
    const executeBtn = getEl("mw-wizard-btn-execute");
    const searchInput = getEl("mw-wizard-search-input");
    const searchBtn = getEl("mw-wizard-search-btn");
    const manualBtn = getEl("mw-wizard-manual-btn");
    const searchResults = getEl("mw-wizard-search-results");
    const selectedInfo = getEl("mw-wizard-selected-info");
    const providerBadge = getEl("mw-wizard-provider-badge");
    const metaCompactCard = getEl("mw-wizard-meta-compact-card");
    const metaCompactTitle = getEl("mw-wizard-meta-compact-title");
    const metaCompactFsk = getEl("mw-wizard-meta-compact-fsk");
    const metaCompactFskMissing = getEl("mw-wizard-meta-compact-fsk-missing");
    const metaCompactGenres = getEl("mw-wizard-meta-compact-genres");
    const metaCompactEditLabel = getEl("mw-wizard-meta-compact-edit-label");
    const metaToggleBtn = getEl("mw-wizard-meta-toggle-btn");
    const metaCompactPlot = getEl("mw-wizard-meta-compact-plot");
    const metaPlotPopover = getEl("mw-wizard-meta-plot-popover");
    const wizardBodyEl = modalOverlay && typeof modalOverlay.querySelector === "function"
        ? modalOverlay.querySelector(".mw-wizard-body")
        : null;
    const winTarget = options.window || (typeof globalThis.window !== "undefined" ? globalThis.window : null);
    const editorContainer = getEl("mw-wizard-nfo-editor-container");
    const tmdbCollectionBannerEl = getEl("mw-wizard-tmdb-collection-banner");
    const tmdbCollectionTextEl = getEl("mw-wizard-tmdb-collection-text");
    const tmdbCollectionApplyBtn = getEl("mw-wizard-tmdb-collection-apply-btn");
    const collectionsContainer = getEl("mw-wizard-collections-container");
    const tabPoster = getEl("mw-wizard-tab-poster");
    const tabFanart = getEl("mw-wizard-tab-fanart");
    const tabLogo = getEl("mw-wizard-tab-logo");
    const posterPanel = getEl("mw-wizard-artwork-poster");
    const fanartPanel = getEl("mw-wizard-artwork-fanart");
    const logoPanel = getEl("mw-wizard-artwork-logo");
    const artworkSourceInfo = getEl("mw-wizard-artwork-source-info");
    const artworkMatchSelect = getEl("mw-wizard-artwork-match-select");
    const artworkSearchInputEl = getEl("mw-wizard-artwork-search-input");
    const artworkSearchBtn = getEl("mw-wizard-artwork-search-btn");
    const artworkLocalResetBtn = getEl("mw-wizard-artwork-local-reset-btn");
    const artworkDeselectBtn = getEl("mw-wizard-artwork-deselect-btn");
    const artworkRescanBtn = getEl("mw-wizard-artwork-rescan-btn");
    const artworkUploadInputEl = getEl("mw-wizard-artwork-upload-input");
    const artworkUploadBtn = getEl("mw-wizard-artwork-upload-btn");
    const artworkTmdbAttributionEl = getEl("mw-wizard-tmdb-attribution");
    const summaryBox = getEl("mw-wizard-summary");
    const resultTitleEl = getEl("mw-wizard-result-title");
    const destEl = getEl("mw-wizard-destination");
    const similarExistingBox = getEl("mw-wizard-similar-existing");
    const similarExistingText = getEl("mw-wizard-similar-existing-text");
    const listRenames = getEl("mw-wizard-list-renames");
    const listSubs = getEl("mw-wizard-list-subs");
    const listJunk = getEl("mw-wizard-list-junk");
    const errorBanner = getEl("mw-wizard-error-banner");
    const errorText = getEl("mw-wizard-error-text");
    const retryBtn = getEl("mw-wizard-error-retry");

    const optConvert = getEl("mw-wizard-option-convert");
    const optQualityContainer = getEl("mw-wizard-quality-slider-container");
    const optQualitySlider = getEl("mw-wizard-quality-slider");
    const optQualityVal = getEl("mw-wizard-quality-val");
    const optDelete = getEl("mw-wizard-option-delete");
    const optCopyNas = getEl("mw-wizard-option-copy-nas");
    const optNasContainer = getEl("mw-wizard-nas-destination-container");
    const optNasDest = getEl("mw-wizard-nas-destination");
    const optCopyPcloud = getEl("mw-wizard-option-copy-pcloud");
    const optPcloudContainer = getEl("mw-wizard-pcloud-destination-container");
    const optPcloudDest = getEl("mw-wizard-pcloud-destination");
    const optSecondaryHint = getEl("mw-wizard-secondary-upload-hint");

    function resolveFilmSecondaryHintText(explicitHint, secSettings) {
        const direct = String(explicitHint || "").trim();
        if (direct) return direct;
        const src = secSettings && typeof secSettings === "object" ? secSettings : {};
        if (Boolean(src.secondary_upload_paused ?? src.paused)) {
            return "Uploads auf sekundäre Speicherziele sind aktuell pausiert — Start jederzeit in der Warteschlange möglich.";
        }
        const mode = String(src.secondary_upload_mode ?? src.mode ?? "immediate").trim();
        if (mode === "window") {
            const ws = String(src.secondary_upload_window_start ?? src.windowStart ?? src.window_start ?? "01:00").trim() || "01:00";
            const we = String(src.secondary_upload_window_end ?? src.windowEnd ?? src.window_end ?? "07:00").trim() || "07:00";
            return `Sekundäres Speicherziel: Im Zeitfenster ${ws}–${we} Uhr (läuft getrennt nach der Hauptspur).`;
        }
        if (mode === "after_primary") {
            return "Sekundäres Speicherziel: Nach Abschluss der Hauptwarteschlange (läuft getrennt nach der Hauptspur).";
        }
        return "Sekundäres Speicherziel: Sofort im Hintergrund nach der Hauptspur.";
    }
    let secondaryUploadHintText = resolveFilmSecondaryHintText(options.secondaryUploadHint, options.secondaryUploadSettings);

    let currentStep = 1;
    let currentMediaType = normalizeWizardMediaType(options.mediaType);
    let userTouchedDestination = false;
    let onMediaTypeChangeCallback = typeof options.onMediaTypeChange === "function" ? options.onMediaTypeChange : null;
    let onSwitchToSeriesCallback = typeof options.onSwitchToSeries === "function" ? options.onSwitchToSeries : null;
    let resolveDefaultDestinationId = typeof options.resolveDefaultDestinationId === "function" ? options.resolveDefaultDestinationId : null;
    let getTagConfigCallback = typeof options.getTagConfig === "function" ? options.getTagConfig : null;
    let selectedTags = normalizeTagsList(options.metadataTags ?? options.metadata_tags ?? []);
    let userTouchedTags = false;
    let currentLocalMetadata = hasNonEmptyLocalMetadata(options.localMetadata) ? { ...options.localMetadata } : null;
    let currentFileDurationSeconds = (Number.isFinite(Number(options.fileDurationSeconds)) && Number(options.fileDurationSeconds) > 0)
        ? Math.round(Number(options.fileDurationSeconds))
        : null;
    let currentSourceDurationSeconds = null;
    let currentSourceDurationLabel = "";
    let localScanLoadedForProject = "";
    let lastOnlineComparisonData = null;
    let queueActive = false;
    let queueItems = [];
    let queueIndex = 0;
    let queueCurrentError = "";
    let selectedMovie = null;
    let selectedProviders = [];
    const successfulProviders = new Map();
    let lastSearchResults = [];
    let currentProjectName = options.projectName || "";
    let currentProjectIsDir = options.isDir !== undefined ? Boolean(options.isDir) : null;
    let currentProjectVideoFilenames = Array.isArray(options.videoFilenames)
        ? options.videoFilenames.map(String).filter(Boolean)
        : [];
    let currentProjectVideoRelpaths = Array.isArray(options.videoRelpaths)
        ? options.videoRelpaths.map(String).filter(Boolean)
        : [];
    let currentCodecChecked = Boolean(options.codecChecked);
    let currentHasInefficientCodec = typeof options.hasInefficientCodec === "boolean"
        ? options.hasInefficientCodec
        : undefined;
    let liveSearchTimer = null;
    let activeSearchAbortController = null;
    let lastExecutedSearchQuery = "";
    let isImeComposing = false;
    let artworkSkipped = false;
    let activeArtworkTab = "poster";
    const MAX_ARTWORK_UPLOAD_BYTES = 15 * 1024 * 1024;
    const MAX_BACKDROP_SELECTION = 10;
    const ARTWORK_ROLES = ["poster", "backdrop", "logo"];
    let artworkRequestSeq = 0;
    let artworkSessionSeq = 0;
    let activeArtworkAbortController = null;
    const uploadSeqByRole = { poster: 0, backdrop: 0, logo: 0 };
    let artworkCandidatesLoadedKey = "";
    let artworkResolvedTmdbId = "";
    let artworkResolvedTitle = "";
    let artworkMatches = [];
    let artworkOverrideTmdbId = "";
    let artworkOverrideQuery = "";
    let artworkSourceMode = "tmdb";
    let artworkSourceLabel = "";
    let artworkSceneOffset = 0;
    let artworkHasVideoScenes = false;
    let artworkRecommendedBackdropCount = 1;
    let artworkLoading = false;
    let artworkLoadError = "";

    function getCandidateStagedId(cand) {
        if (!cand || typeof cand !== "object") return "";
        const direct = String(cand.staged_id || "").trim();
        if (direct) return direct;
        if (cand.override && typeof cand.override === "object" && String(cand.override.mode || "").toLowerCase() === "staged") {
            return String(cand.override.id || "").trim();
        }
        return "";
    }

    function buildCandidateSelectionItem(cand) {
        if (!cand || typeof cand !== "object") return null;
        const stagedId = getCandidateStagedId(cand);
        const url = String(cand.url || "");
        const thumbUrl = String(cand.thumb_url || cand.preview_url || url);
        if (stagedId) {
            return { mode: "staged", id: stagedId, url, thumbUrl };
        }
        if (url) {
            return { mode: "url", url, thumbUrl };
        }
        return null;
    }

    function abortActiveArtwork() {
        if (activeArtworkAbortController) {
            const ctrl = activeArtworkAbortController;
            activeArtworkAbortController = null;
            try {
                ctrl.abort();
            } catch (_) {}
        }
    }

    function getStep12TmdbId() {
        if (successfulProviders.has("tmdb") && /^\d+$/.test(String(successfulProviders.get("tmdb") || ""))) {
            return String(successfulProviders.get("tmdb"));
        }
        if (
            selectedMovie &&
            (String(selectedMovie.provider).toLowerCase() === "tmdb" || String(selectedMovie.provider).toLowerCase() === "tmdb_movie") &&
            /^\d+$/.test(String(selectedMovie.id || ""))
        ) {
            return String(selectedMovie.id);
        }
        return "";
    }

    function isBaseDokuArtworkContext() {
        if (getStep12TmdbId()) return false;
        const prov = String((selectedMovie && selectedMovie.provider) || "").trim().toLowerCase();
        const mid = String((selectedMovie && selectedMovie.id) || "").trim();
        return (
            currentMediaType === "doku" ||
            prov === "mediathek" ||
            prov === "local_info" ||
            mid.startsWith("mediathek_item:") ||
            mid.startsWith("url_mediathek:")
        );
    }

    function createInitialArtworkRoleState() {
        return {
            candidates: [],
            customUpload: null,
            selectedItems: [],
            mode: "auto",
            selectedStagedId: "",
            selectedUrl: "",
            selectedThumbUrl: "",
            selectedDataUrl: "",
            explicit: false,
            uploadError: "",
        };
    }

    function syncBackdropStateFromItems(st) {
        if (!st) return;
        const items = Array.isArray(st.selectedItems) ? st.selectedItems : [];
        st.selectedItems = items;
        if (items.length === 0) {
            st.mode = st.explicit ? "none" : "auto";
            st.selectedStagedId = "";
            st.selectedUrl = "";
            st.selectedThumbUrl = "";
            st.selectedDataUrl = "";
            return;
        }
        const first = items[0];
        if (items.length === 1) {
            if (first.mode === "upload") {
                st.mode = "upload";
                st.selectedDataUrl = String(first.dataUrl || "");
                st.selectedStagedId = "";
                st.selectedUrl = "";
                st.selectedThumbUrl = "";
            } else if (first.mode === "staged") {
                st.mode = "staged";
                st.selectedStagedId = String(first.id || "");
                st.selectedUrl = String(first.url || "");
                st.selectedThumbUrl = String(first.thumbUrl || first.url || "");
                st.selectedDataUrl = "";
            } else {
                st.mode = "url";
                st.selectedStagedId = "";
                st.selectedUrl = String(first.url || "");
                st.selectedThumbUrl = String(first.thumbUrl || first.url || "");
                st.selectedDataUrl = "";
            }
            return;
        }
        st.mode = "multi";
        st.selectedStagedId = first.mode === "staged" ? String(first.id || "") : "";
        st.selectedUrl = (first.mode === "url" || first.mode === "staged") ? String(first.url || "") : "";
        st.selectedThumbUrl = (first.mode === "url" || first.mode === "staged") ? String(first.thumbUrl || first.url || "") : "";
        st.selectedDataUrl = first.mode === "upload" ? String(first.dataUrl || "") : "";
    }

    let artworkState = {
        poster: createInitialArtworkRoleState(),
        backdrop: createInitialArtworkRoleState(),
        logo: createInitialArtworkRoleState(),
    };
    let onProcessSuccessCallback = options.onProcessSuccess || null;
    // Called after every successful close (×, ESC, after starting the process) so the app can leave
    // the project view instead of falling back to the legacy movie panel.
    let onClosedCallback = options.onClosed || null;
    let lastRetryAction = null;
    let sessionSeq = 0;
    let searchRequestSeq = 0;
    let metadataRequestSeq = 0;
    let previewRequestSeq = 0;
    let prefetchedPreview = null;
    let currentPreviewPayload = null;
    let hasValidPreview = false;
    let isExecutingProcess = false;
    let userTouchedConvert = false;
    let smartConversionDefault = true;
    let sizeEstimateSeq = 0;
    let lastSizeEstimateText = "";
    let lastPreviewVideoFiles = [];
    const sizeEstimateCache = new Map();
    const sizeEstimateInFlight = new Map();
    let persistOptionsCallback = options.onPersistOptions || null;
    const previewCheckboxState = {
        renames: new Map(),
        subs: new Map(),
        junk: new Map(),
    };

    let currentShowcasePrefix = "";
    let currentMatchSuggestions = null;
    let currentMatchExtra = { keywords: [], title_en: "", plot_en: "" };

    function normalizeShowcasePrefix(raw) {
        return String(raw ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim();
    }

    function extractMatchContextFromMetadata(data) {
        if (!data || typeof data !== "object") {
            return { suggestions: null, keywords: [], title_en: "", plot_en: "", showcase_prefix: "" };
        }
        if (data.providers && typeof data.providers === "object") {
            const order = Array.isArray(data.provider_order) && data.provider_order.length > 0
                ? data.provider_order
                : Object.keys(data.providers);
            const okEntries = order
                .map((p) => ({ prov: String(p || "").toLowerCase(), entry: data.providers[p] }))
                .filter(({ entry }) => entry && entry.status !== "error" && !entry.error);
            let best = okEntries.find(({ prov, entry }) => prov === "tmdb" && entry.collection_suggestions)
                || okEntries.find(({ entry }) => entry.collection_suggestions && Array.isArray(entry.keywords) && entry.keywords.length > 0)
                || okEntries.find(({ entry }) => entry.collection_suggestions)
                || okEntries.find(({ entry }) => Array.isArray(entry.keywords) && entry.keywords.length > 0)
                || null;
            const foundPrefix = okEntries.map(({ entry }) => normalizeShowcasePrefix(entry.showcase_prefix)).find(Boolean) || "";
            const ent = best ? best.entry : null;
            return {
                suggestions: ent && ent.collection_suggestions ? ent.collection_suggestions : null,
                keywords: ent && Array.isArray(ent.keywords) ? ent.keywords.slice() : [],
                title_en: ent && ent.title_en ? String(ent.title_en) : "",
                plot_en: ent && ent.plot_en ? String(ent.plot_en) : "",
                showcase_prefix: foundPrefix,
            };
        }
        return {
            suggestions: data.collection_suggestions || null,
            keywords: Array.isArray(data.keywords) ? data.keywords.slice() : [],
            title_en: data.title_en ? String(data.title_en) : "",
            plot_en: data.plot_en ? String(data.plot_en) : "",
            showcase_prefix: normalizeShowcasePrefix(data.showcase_prefix),
        };
    }

    let metaEditorExpanded = false;
    let userTouchedMetaEditorToggle = false;
    let metaLoadFailed = false;
    let isMetaLoading = false;

    const nfoEditor = renderNfoEditor(editorContainer, {}, {
        idPrefix: "mw-wizard-nfo",
        onChange: () => {
            if (nfoEditor.isDirty()) {
                userTouchedMetaEditorToggle = true;
            }
            renderMetaCompactPreview();
            if (currentMatchSuggestions || currentShowcasePrefix || currentMatchExtra.keywords.length > 0) {
                syncCollectionsMatchContext({ preserveEpoch: true });
            }
        },
    });

    const PLOT_POPOVER_OPEN_DELAY_MS = 180;
    const PLOT_POPOVER_CLOSE_DELAY_MS = 120;
    let plotPopoverOpenTimer = null;
    let plotPopoverCloseTimer = null;
    let plotPopoverOpen = false;
    let plotHoverActive = false;
    let popoverHoverActive = false;
    let plotFocusActive = false;
    let plotTruncationRafId = null;

    function clearPlotPopoverOpenTimer() {
        if (plotPopoverOpenTimer !== null) {
            clearTimeoutFn(plotPopoverOpenTimer);
            plotPopoverOpenTimer = null;
        }
    }

    function clearPlotPopoverCloseTimer() {
        if (plotPopoverCloseTimer !== null) {
            clearTimeoutFn(plotPopoverCloseTimer);
            plotPopoverCloseTimer = null;
        }
    }

    function cancelScheduledPlotTruncationSync() {
        if (plotTruncationRafId !== null && typeof globalThis.cancelAnimationFrame === "function") {
            globalThis.cancelAnimationFrame(plotTruncationRafId);
        }
        plotTruncationRafId = null;
    }

    function isMetaPlotPopoverOpen() {
        return Boolean(
            plotPopoverOpen
            && metaPlotPopover
            && !metaPlotPopover.classList?.contains("hidden")
        );
    }

    function hideMetaPlotPopover({ resetFlags = false } = {}) {
        clearPlotPopoverOpenTimer();
        clearPlotPopoverCloseTimer();
        plotPopoverOpen = false;
        if (resetFlags) {
            plotHoverActive = false;
            popoverHoverActive = false;
            plotFocusActive = false;
        }
        if (metaPlotPopover) {
            metaPlotPopover.classList?.add("hidden");
            metaPlotPopover.setAttribute?.("aria-hidden", "true");
        }
    }

    function scheduleClosePlotPopover(delayMs = PLOT_POPOVER_CLOSE_DELAY_MS) {
        clearPlotPopoverCloseTimer();
        plotPopoverCloseTimer = setTimeoutFn(() => {
            plotPopoverCloseTimer = null;
            if (!plotHoverActive && !popoverHoverActive && !plotFocusActive) {
                hideMetaPlotPopover();
            }
        }, delayMs);
    }

    function isMetaCompactPlotTruncated() {
        if (
            !metaCompactPlot
            || metaEditorExpanded
            || currentStep !== 2
            || metaCompactPlot.classList?.contains("hidden")
            || metaCompactPlot.classList?.contains("is-empty")
            || !String(metaCompactPlot.textContent || "").trim()
        ) {
            return false;
        }
        const sh = Number(metaCompactPlot.scrollHeight || 0);
        const ch = Number(metaCompactPlot.clientHeight || 0);
        return ch > 0 && sh > ch + 1;
    }

    function positionMetaPlotPopover() {
        if (!metaPlotPopover || !metaCompactPlot || !metaPlotPopover.style) return;
        if (typeof metaCompactPlot.getBoundingClientRect !== "function") return;
        const anchorRect = metaCompactPlot.getBoundingClientRect();
        if (!anchorRect || typeof anchorRect.top !== "number") return;

        const vw = Number(winTarget?.innerWidth || doc.documentElement?.clientWidth || 1024);
        const vh = Number(winTarget?.innerHeight || doc.documentElement?.clientHeight || 768);
        const popWidth = Math.min(
            680,
            Math.max(260, Math.round(Number(anchorRect.width) || 560)),
            Math.max(220, vw - 32)
        );
        metaPlotPopover.style.width = `${popWidth}px`;

        const measuredRect = typeof metaPlotPopover.getBoundingClientRect === "function"
            ? metaPlotPopover.getBoundingClientRect()
            : null;
        const popHeight = Math.max(
            1,
            Math.round(
                Number(measuredRect?.height || metaPlotPopover.offsetHeight || metaPlotPopover.scrollHeight || 160)
            )
        );

        const spaceBelow = vh - anchorRect.bottom - 12;
        const spaceAbove = anchorRect.top - 12;
        let top = anchorRect.bottom + 6;
        if (spaceBelow < popHeight && spaceAbove > spaceBelow) {
            top = Math.max(12, anchorRect.top - popHeight - 6);
        } else {
            top = Math.max(12, top);
        }
        const left = Math.max(16, Math.min(Number(anchorRect.left || 16), Math.max(16, vw - popWidth - 16)));
        const targetTop = Math.round(top);
        const targetLeft = Math.round(left);

        metaPlotPopover.style.top = `${targetTop}px`;
        metaPlotPopover.style.left = `${targetLeft}px`;
        // Compensate when an ancestor (e.g. .mw-wizard-modal with CSS transform) creates a containing block for position:fixed
        if (typeof metaPlotPopover.getBoundingClientRect === "function") {
            const actualRect = metaPlotPopover.getBoundingClientRect();
            if (actualRect && typeof actualRect.top === "number" && typeof actualRect.left === "number") {
                const dx = actualRect.left - targetLeft;
                const dy = actualRect.top - targetTop;
                if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                    metaPlotPopover.style.top = `${Math.round(targetTop - dy)}px`;
                    metaPlotPopover.style.left = `${Math.round(targetLeft - dx)}px`;
                }
            }
        }
    }

    function showMetaPlotPopover() {
        if (!metaPlotPopover || !metaCompactPlot) return false;
        clearPlotPopoverOpenTimer();
        clearPlotPopoverCloseTimer();
        if (!isMetaCompactPlotTruncated()) {
            hideMetaPlotPopover();
            return false;
        }
        const fullText = String(metaCompactPlot.textContent || "").trim();
        if (!fullText) {
            hideMetaPlotPopover();
            return false;
        }
        metaPlotPopover.textContent = fullText;
        metaPlotPopover.classList?.remove("hidden");
        metaPlotPopover.setAttribute?.("aria-hidden", "false");
        plotPopoverOpen = true;
        positionMetaPlotPopover();
        return true;
    }

    function syncMetaCompactPlotTruncation() {
        if (!metaCompactPlot) return false;
        metaCompactPlot.removeAttribute?.("title");
        const truncated = isMetaCompactPlotTruncated();
        if (truncated) {
            metaCompactPlot.classList?.add("is-truncated");
            metaCompactPlot.setAttribute?.("tabindex", "0");
            metaCompactPlot.setAttribute?.("aria-describedby", "mw-wizard-meta-plot-popover");
        } else {
            metaCompactPlot.classList?.remove("is-truncated");
            metaCompactPlot.removeAttribute?.("tabindex");
            metaCompactPlot.removeAttribute?.("aria-describedby");
            hideMetaPlotPopover();
        }
        return truncated;
    }

    function scheduleMetaCompactPlotTruncationSync() {
        syncMetaCompactPlotTruncation();
        if (typeof globalThis.requestAnimationFrame === "function") {
            cancelScheduledPlotTruncationSync();
            plotTruncationRafId = globalThis.requestAnimationFrame(() => {
                plotTruncationRafId = null;
                syncMetaCompactPlotTruncation();
                if (isMetaPlotPopoverOpen()) {
                    positionMetaPlotPopover();
                }
            });
        }
    }

    function resetMetaEditorDisclosureState() {
        metaEditorExpanded = false;
        userTouchedMetaEditorToggle = false;
        metaLoadFailed = false;
        isMetaLoading = false;
    }

    function hasMissingRequiredMetaField() {
        const vals = nfoEditor.getValues();
        if (!String(vals.title || "").trim()) return true;
        if (!String(vals.year || "").trim()) return true;
        if (!String(vals.plot || "").trim()) return true;
        const hasGenre = Array.isArray(vals.genres) && vals.genres.some((g) => String(g || "").trim());
        if (!hasGenre) return true;
        if (currentMediaType !== "doku" && !String(vals.fsk ?? "").trim()) return true;
        return false;
    }

    function shouldAutoExpandMetaEditor() {
        if (!selectedMovie || selectedMovie.provider === "manual") return true;
        if (metaLoadFailed) return true;
        if (!isMetaLoading && hasMissingRequiredMetaField()) return true;
        return false;
    }

    function syncMetaEditorDisclosure({ fromUser = false, forceExpanded = null, allowCollapse = true } = {}) {
        if (fromUser) {
            userTouchedMetaEditorToggle = true;
            metaEditorExpanded = forceExpanded !== null ? Boolean(forceExpanded) : !metaEditorExpanded;
        } else if (!userTouchedMetaEditorToggle && !nfoEditor.isDirty()) {
            const nextExpanded = shouldAutoExpandMetaEditor();
            if (nextExpanded || allowCollapse) {
                metaEditorExpanded = nextExpanded;
            }
        }
        editorContainer?.classList?.toggle("hidden", !metaEditorExpanded);
        metaCompactCard?.classList?.toggle("is-expanded", metaEditorExpanded);
        metaCompactEditLabel?.classList?.toggle("hidden", !metaEditorExpanded);
        if (metaToggleBtn) {
            if (typeof metaToggleBtn.setAttribute === "function") {
                metaToggleBtn.setAttribute("aria-expanded", metaEditorExpanded ? "true" : "false");
            }
            metaToggleBtn.textContent = metaEditorExpanded ? "Vorschau einklappen ▴" : "Metadaten bearbeiten ▾";
        }
        if (metaEditorExpanded) {
            hideMetaPlotPopover({ resetFlags: true });
        } else {
            scheduleMetaCompactPlotTruncationSync();
        }
    }

    function renderMetaCompactPreview() {
        const vals = nfoEditor.getValues();
        const cleanTitle = String(vals.title || "").trim();
        const cleanYear = String(vals.year || "").trim();
        const cleanFsk = String(vals.fsk ?? "").trim();
        const cleanGenres = (Array.isArray(vals.genres) ? vals.genres : [])
            .map((g) => String(g || "").trim())
            .filter(Boolean);
        const cleanPlot = String(vals.plot || "").trim();

        if (metaCompactTitle) {
            if (cleanTitle && cleanYear) {
                metaCompactTitle.textContent = `${cleanTitle} (${cleanYear})`;
            } else if (cleanTitle) {
                metaCompactTitle.textContent = cleanTitle;
            } else if (isMetaLoading) {
                metaCompactTitle.textContent = "Metadaten werden geladen…";
            } else {
                metaCompactTitle.textContent = "Ohne Titel";
            }
        }

        if (metaCompactFsk || metaCompactFskMissing) {
            if (cleanFsk) {
                if (metaCompactFsk) {
                    metaCompactFsk.textContent = `FSK ${cleanFsk}`;
                    metaCompactFsk.classList?.remove("hidden");
                }
                metaCompactFskMissing?.classList?.add("hidden");
            } else if (!isMetaLoading) {
                if (metaCompactFsk) {
                    metaCompactFsk.textContent = "";
                    metaCompactFsk.classList?.add("hidden");
                }
                metaCompactFskMissing?.classList?.remove("hidden");
            } else {
                if (metaCompactFsk) {
                    metaCompactFsk.textContent = "";
                    metaCompactFsk.classList?.add("hidden");
                }
                metaCompactFskMissing?.classList?.add("hidden");
            }
        }

        if (metaCompactGenres) {
            if (cleanGenres.length > 0) {
                metaCompactGenres.textContent = cleanGenres.join(", ");
                metaCompactGenres.classList?.remove("hidden");
                metaCompactGenres.classList?.remove("is-empty");
            } else if (!isMetaLoading) {
                metaCompactGenres.textContent = "Keine Genres";
                metaCompactGenres.classList?.remove("hidden");
                metaCompactGenres.classList?.add("is-empty");
            } else {
                metaCompactGenres.textContent = "";
                metaCompactGenres.classList?.add("hidden");
                metaCompactGenres.classList?.remove("is-empty");
            }
        }

        if (metaCompactPlot) {
            if (cleanPlot) {
                metaCompactPlot.textContent = cleanPlot;
                metaCompactPlot.classList?.remove("hidden");
                metaCompactPlot.classList?.remove("is-empty");
            } else if (!isMetaLoading) {
                metaCompactPlot.textContent = "Keine Handlung hinterlegt";
                metaCompactPlot.classList?.remove("hidden");
                metaCompactPlot.classList?.add("is-empty");
            } else {
                metaCompactPlot.textContent = "";
                metaCompactPlot.classList?.add("hidden");
                metaCompactPlot.classList?.remove("is-empty");
            }
        }
        scheduleMetaCompactPlotTruncationSync();
        if (isMetaPlotPopoverOpen() && metaPlotPopover && metaCompactPlot) {
            metaPlotPopover.textContent = String(metaCompactPlot.textContent || "").trim();
            positionMetaPlotPopover();
        }
    }

    let selectedCollections = [];
    let currentTmdbCollectionSuggestion = null;
    let queueCarryOverCollections = [];
    let queueCarryOverAppliedNames = [];
    let isApplyingTmdbCollection = false;
    let tmdbCollectionApplySeq = 0;

    function normalizeTmdbCollectionSuggestion(raw) {
        if (!raw || typeof raw !== "object") return null;
        const rawId = raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : "";
        const rawName = raw.name !== undefined && raw.name !== null ? String(raw.name).trim() : "";
        if (!rawId || !rawName) return null;
        return { id: rawId, name: rawName };
    }

    function extractTmdbCollectionSuggestion(data) {
        if (!data || typeof data !== "object") return null;
        if (data.providers && typeof data.providers === "object" && data.providers.tmdb?.tmdb_collection) {
            return normalizeTmdbCollectionSuggestion(data.providers.tmdb.tmdb_collection);
        }
        return normalizeTmdbCollectionSuggestion(data.tmdb_collection);
    }

    function renderTmdbCollectionBanner() {
        if (!tmdbCollectionBannerEl) return;
        const sug = currentTmdbCollectionSuggestion;
        const isAlreadySelected = Boolean(
            sug && selectedCollections.some((c) => (
                c.name.toLowerCase() === sug.name.toLowerCase()
                || (c.tmdb_collection_id && sug.id && String(c.tmdb_collection_id) === String(sug.id))
            ))
        );
        if (currentMediaType !== "movie" || !sug || isAlreadySelected) {
            tmdbCollectionBannerEl.classList?.add("hidden");
            if (tmdbCollectionTextEl) tmdbCollectionTextEl.textContent = "";
            return;
        }
        if (tmdbCollectionTextEl) {
            tmdbCollectionTextEl.textContent = `TMDb schlägt vor: Sammlung „${sug.name}“`;
        }
        tmdbCollectionBannerEl.classList?.remove("hidden");
    }

    const collectionsPicker = collectionsContainer
        ? renderCollectionsPicker(collectionsContainer, {
            idPrefix: "mw-wizard",
            fetch: fetchFn,
            showManageButton: true,
            compact: true,
            onChange: (nextSelected, meta) => {
                selectedCollections = normalizeCollectionsSelection(nextSelected);
                if (queueActive && meta && meta.reason !== "set") {
                    queueCarryOverCollections = selectedCollections.map((c) => ({ ...c }));
                    if (selectedCollections.length === 0) {
                        queueCarryOverAppliedNames = [];
                        renderQueueHeader();
                    }
                }
                renderTmdbCollectionBanner();
                if (currentStep === 4) {
                    renderSummary();
                }
            },
            onMatchContextChange: (updatedCtx) => {
                if (updatedCtx && typeof updatedCtx === "object") {
                    currentMatchSuggestions = updatedCtx.suggestions || null;
                    if (Array.isArray(updatedCtx.keywords)) {
                        currentMatchExtra = {
                            keywords: updatedCtx.keywords.slice(),
                            title_en: updatedCtx.title_en ?? currentMatchExtra.title_en ?? "",
                            plot_en: updatedCtx.plot_en ?? currentMatchExtra.plot_en ?? "",
                        };
                    }
                }
            },
        })
        : null;

    const tagsBar = getEl("mw-wizard-tags-container")
        ? renderTagsInlineBar(getEl("mw-wizard-tags-container"), {
            idPrefix: "mw-wizard", fetch: fetchFn, initialTags: selectedTags,
            getFsk: () => nfoEditor.getValues().fsk,
            getTagConfig: () => (typeof getTagConfigCallback === "function" ? getTagConfigCallback() : null),
            onChange: (next, meta) => { selectedTags = normalizeTagsList(next); if (meta?.reason !== "set") userTouchedTags = true; if (currentStep === 4) renderSummary(); },
        }) : null;
    const applyInitialMetadataTags = (raw) => {
        const clean = normalizeTagsList(raw);
        if (!clean.length || userTouchedTags || selectedTags.length > 0) return;
        selectedTags = clean; tagsBar?.setSelected(selectedTags, { silent: true }); if (currentStep === 4) renderSummary();
    };

    function applyMatchMetadata(data) {
        const extracted = extractMatchContextFromMetadata(data);
        if (extracted.showcase_prefix && !currentShowcasePrefix) currentShowcasePrefix = extracted.showcase_prefix;
        currentMatchSuggestions = extracted.suggestions;
        currentMatchExtra = { keywords: extracted.keywords, title_en: extracted.title_en, plot_en: extracted.plot_en };
        syncCollectionsMatchContext();
    }

    function syncCollectionsMatchContext({ preserveEpoch = false } = {}) {
        if (!collectionsPicker || typeof collectionsPicker.setMatchContext !== "function") return;
        if (!currentMatchSuggestions && !currentShowcasePrefix && currentMatchExtra.keywords.length === 0) {
            collectionsPicker.setMatchContext(null);
            return;
        }
        const vals = nfoEditor.getValues();
        collectionsPicker.setMatchContext({
            suggestions: currentMatchSuggestions,
            title: vals.title,
            plot: vals.plot,
            title_en: currentMatchExtra.title_en || "",
            plot_en: currentMatchExtra.plot_en || "",
            media_type: currentMediaType,
            keywords: currentMatchExtra.keywords || [],
            genres: vals.genres || [],
            filename: currentProjectName || "",
            showcase_prefix: currentShowcasePrefix || "",
        }, { preserveEpoch });
    }

    async function applyTmdbCollectionSuggestion() {
        const sug = currentTmdbCollectionSuggestion;
        if (!sug || isApplyingTmdbCollection || !fetchFn) return;
        const applySeq = ++tmdbCollectionApplySeq;
        const expectedSession = sessionSeq;
        const expectedMetadataSeq = metadataRequestSeq;
        const expectedQueueActive = queueActive;
        const expectedQueueIndex = queueIndex;
        const expectedProjectName = currentProjectName;
        const expectedMediaType = currentMediaType;
        const isCurrentContext = () => (
            applySeq === tmdbCollectionApplySeq
            && expectedSession === sessionSeq
            && expectedMetadataSeq === metadataRequestSeq
            && expectedQueueActive === queueActive
            && expectedQueueIndex === queueIndex
            && expectedProjectName === currentProjectName
            && expectedMediaType === currentMediaType
            && Boolean(modalOverlay && !modalOverlay.classList?.contains("hidden"))
        );
        isApplyingTmdbCollection = true;
        if (tmdbCollectionApplyBtn) tmdbCollectionApplyBtn.disabled = true;
        try {
            const res = await fetchFn("/api/collections", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: sug.name,
                    tmdb_collection_id: sug.id,
                    if_exists: "return",
                }),
            });
            const data = res && typeof res.json === "function" ? await res.json() : null;
            if (!res || !res.ok || !data || !data.collection) {
                const errMsg = (data && (data.error || data.message))
                    || `Sammlung konnte nicht übernommen werden (HTTP ${res?.status ?? "Fehler"}).`;
                throw new Error(errMsg);
            }
            upsertCollectionInCache(data.collection);
            if (!isCurrentContext()) return;
            const entry = {
                name: data.collection.name || sug.name,
                tmdb_collection_id: data.collection.tmdb_collection_id || sug.id,
            };
            if (collectionsPicker) {
                collectionsPicker.addCollection(entry, { silent: false, reason: "add" });
            } else {
                selectedCollections = normalizeCollectionsSelection([...selectedCollections, entry]);
                if (queueActive) queueCarryOverCollections = selectedCollections.map((c) => ({ ...c }));
                renderTmdbCollectionBanner();
                if (currentStep === 4) renderSummary();
            }
        } catch (err) {
            if (!isCurrentContext()) return;
            showError(err?.message ? String(err.message) : "TMDb-Sammlung konnte nicht übernommen werden.");
        } finally {
            if (applySeq === tmdbCollectionApplySeq) {
                isApplyingTmdbCollection = false;
                if (tmdbCollectionApplyBtn) tmdbCollectionApplyBtn.disabled = false;
            }
        }
    }

    if (tmdbCollectionApplyBtn && typeof tmdbCollectionApplyBtn.addEventListener === "function") {
        tmdbCollectionApplyBtn.addEventListener("click", () => {
            applyTmdbCollectionSuggestion();
        });
    }

    function clearPreviewCheckboxState() {
        previewCheckboxState.renames.clear();
        previewCheckboxState.subs.clear();
        previewCheckboxState.junk.clear();
        if (listRenames) listRenames.innerHTML = "";
        if (listSubs) listSubs.innerHTML = "";
        if (listJunk) listJunk.innerHTML = "";
    }

    function snapshotPreviewCheckboxState() {
        const groups = [
            ["renames", listRenames],
            ["subs", listSubs],
            ["junk", listJunk],
        ];
        for (const [group, container] of groups) {
            if (!container || typeof container.querySelectorAll !== "function") continue;
            const cbs = container.querySelectorAll(`.preview-cb-${group}`);
            for (const cb of cbs) {
                const key = (cb.dataset && cb.dataset.old !== undefined ? cb.dataset.old : cb.getAttribute("data-old")) || "";
                if (key) {
                    previewCheckboxState[group].set(key, Boolean(cb.checked));
                }
            }
        }
    }

    function isPreviewItemChecked(entry, groupName) {
        const rawOld = (typeof entry === "object" && entry !== null) ? (entry.old || "") : (entry || "");
        const groupMap = previewCheckboxState[groupName];
        if (groupMap && groupMap.has(rawOld)) {
            return groupMap.get(rawOld);
        }
        return true;
    }

    function formatProjectSubtitle(projectName, isDir, videoFilenames) {
        const proj = String(projectName || "").trim();
        if (!proj) return "";
        const files = Array.isArray(videoFilenames)
            ? videoFilenames
                .map((f) => String(f || "").split("/").pop().split("\\").pop().trim())
                .filter(Boolean)
            : [];
        if (isDir === false || (isDir === null && VIDEO_EXT_RE.test(proj) && files.length <= 1)) {
            return `Datei: ${files[0] || proj}`;
        }
        if (files.length === 1) {
            return `Ordner: ${proj} · Datei: ${files[0]}`;
        }
        if (files.length > 1) {
            const shown = files.slice(0, 2).join(", ");
            const extra = files.length > 2 ? ` (+${files.length - 2} weitere)` : "";
            return `Ordner: ${proj} · Dateien: ${shown}${extra}`;
        }
        return `Ordner: ${proj}`;
    }

    function syncGoogleAnchor(anchorEl, query, ariaLabel) {
        if (!anchorEl) return;
        const url = buildGoogleSearchUrl(query);
        if (url) {
            anchorEl.href = url;
            anchorEl.target = "_blank";
            anchorEl.rel = "noopener noreferrer";
            anchorEl.title = `Auf Google suchen: ${String(query || "").trim()}`;
            if (typeof anchorEl.setAttribute === "function") {
                anchorEl.setAttribute("href", url);
                anchorEl.setAttribute("target", "_blank");
                anchorEl.setAttribute("rel", "noopener noreferrer");
                anchorEl.setAttribute("aria-label", ariaLabel);
            }
            if (anchorEl.classList) anchorEl.classList.remove("hidden");
        } else {
            anchorEl.href = "#";
            anchorEl.title = "";
            if (typeof anchorEl.setAttribute === "function") {
                anchorEl.setAttribute("href", "#");
            }
            if (typeof anchorEl.removeAttribute === "function") {
                anchorEl.removeAttribute("aria-label");
            }
            if (anchorEl.classList) anchorEl.classList.add("hidden");
        }
    }

    function syncGoogleSearchLinks() {
        const fileTerm = buildCleanedFilenameSearchTerm(currentProjectName, currentProjectVideoFilenames);
        syncGoogleAnchor(
            googleFileLink,
            fileTerm,
            fileTerm ? `Dateiname „${fileTerm}“ auf Google suchen (öffnet neuen Tab)` : ""
        );
        const rawInput = String(searchInput ? searchInput.value || "" : "").trim();
        const effectiveQuery = (rawInput && !URL_INPUT_RE.test(rawInput)) ? rawInput : fileTerm;
        syncGoogleAnchor(
            googleQueryLink,
            effectiveQuery,
            effectiveQuery ? `„${effectiveQuery}“ auf Google suchen (öffnet neuen Tab)` : ""
        );
    }

    function renderProjectSubtitle() {
        if (projectSubtitleEl) {
            const text = formatProjectSubtitle(currentProjectName, currentProjectIsDir, currentProjectVideoFilenames);
            projectSubtitleEl.textContent = text;
            projectSubtitleEl.classList.toggle("hidden", !text);
        }
        syncGoogleSearchLinks();
    }

    function applySmartConversionResult(hasInefficientVideo, { smartDefault } = {}) {
        if (!modalOverlay || modalOverlay.classList.contains("hidden") || userTouchedConvert) {
            return false;
        }
        currentCodecChecked = true;
        currentHasInefficientCodec = Boolean(hasInefficientVideo);
        const effSmart = smartDefault !== undefined ? Boolean(smartDefault) : smartConversionDefault;
        const nextChecked = Boolean(effSmart && hasInefficientVideo);
        if (optConvert) {
            optConvert.checked = nextChecked;
            syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false });
        }
        updateOptionSubcontainers();
        if (!nextChecked) {
            abortAllSizeEstimates();
            resetSizeEstimate();
        } else if (currentStep === 4 && hasValidPreview) {
            refreshSizeEstimate();
        } else {
            maybePrefetchSizeEstimate();
        }
        return true;
    }

    function updateSearchResolveHint(message = "") {
        if (!searchResolveEl) return;
        const text = String(message || "").trim();
        searchResolveEl.textContent = text;
        if (searchResolveEl.classList) {
            searchResolveEl.classList.toggle("hidden", !text);
        }
    }

    function resolveDestinationDefaultForType(mediaType) {
        const norm = normalizeWizardMediaType(mediaType);
        if (typeof resolveDefaultDestinationId === "function") {
            try {
                const resolved = resolveDefaultDestinationId(norm);
                if (resolved !== undefined && resolved !== null && String(resolved).trim() !== "") {
                    return String(resolved);
                }
            } catch (_) {}
        }
        if (typeof globalThis !== "undefined" && typeof globalThis.getCatIdBySub === "function") {
            return norm === "doku"
                ? String(globalThis.getCatIdBySub("/Dokus/Einzelne Dokus", "3"))
                : String(globalThis.getCatIdBySub("/Filme", "1"));
        }
        return norm === "doku" ? "3" : "1";
    }

    function setSelectDestinationValue(selectEl, destId) {
        if (!selectEl || destId === undefined || destId === null) return;
        const targetVal = String(destId);
        if (selectEl.options && selectEl.options.length > 0) {
            const hasOption = Array.from(selectEl.options).some((opt) => opt && String(opt.value) === targetVal);
            if (!hasOption && typeof doc.createElement === "function") {
                const opt = doc.createElement("option");
                opt.value = targetVal;
                opt.textContent = targetVal === "3" ? "Einzelne Dokus" : "Filme";
                selectEl.appendChild(opt);
            }
        }
        selectEl.value = targetVal;
    }

    function applyDefaultDestinationForMediaType(mediaType) {
        const destId = resolveDestinationDefaultForType(mediaType);
        setSelectDestinationValue(optNasDest, destId);
        setSelectDestinationValue(optPcloudDest, destId);
        syncOptionBackToContext(optNasDest, "movie-nas-destination", "value", { dispatchChange: false });
        syncOptionBackToContext(optPcloudDest, "movie-pcloud-destination", "value", { dispatchChange: false });
        updateOptionsSummary();
    }

    function updateSwitchSeriesButtons() {
        const isDoku = currentMediaType === "doku";
        const hideForMultiQueue = Boolean(queueActive && queueItems.length > 1);
        if (headerSwitchSeriesBtn) {
            headerSwitchSeriesBtn.textContent = isDoku ? "Als Doku-Serie fortfahren" : "Als Serie fortfahren";
            if (headerSwitchSeriesBtn.classList) {
                headerSwitchSeriesBtn.classList.toggle("hidden", hideForMultiQueue);
            }
        }
        if (switchSeriesBtn && switchSeriesBtn.classList) {
            switchSeriesBtn.classList.toggle("hidden", hideForMultiQueue);
        }
    }

    function applyMediaTypeUI() {
        const isDoku = currentMediaType === "doku";
        if (wizardTitleEl) {
            wizardTitleEl.textContent = isDoku ? "Doku-Assistent" : "Film-Assistent";
        }
        if (stepperEl && stepperEl.children && stepperEl.children[0]) {
            const step1El = stepperEl.children[0];
            const labelEl = (typeof step1El.querySelector === "function" && step1El.querySelector(".mw-wizard-step-label"))
                || (step1El.children && step1El.children[1]);
            if (labelEl) {
                labelEl.textContent = isDoku ? "Doku suchen" : "Film suchen";
            }
        }
        if (typeSwitchMovieBtn) {
            typeSwitchMovieBtn.classList.toggle("active", !isDoku);
            if (typeof typeSwitchMovieBtn.setAttribute === "function") {
                typeSwitchMovieBtn.setAttribute("aria-pressed", !isDoku ? "true" : "false");
            }
        }
        if (typeSwitchDokuBtn) {
            typeSwitchDokuBtn.classList.toggle("active", isDoku);
            if (typeof typeSwitchDokuBtn.setAttribute === "function") {
                typeSwitchDokuBtn.setAttribute("aria-pressed", isDoku ? "true" : "false");
            }
        }
        updateSwitchSeriesButtons();
        if (queueActive) {
            renderQueueHeader();
        }
        renderTmdbCollectionBanner();
        updateExecuteButtonState();
    }

    function setMediaType(nextType, { fromUser = true } = {}) {
        const normalized = normalizeWizardMediaType(nextType);
        const changed = normalized !== currentMediaType;
        currentMediaType = normalized;
        applyMediaTypeUI();
        syncGoogleSearchLinks();
        if (!changed) return currentMediaType;

        if (queueActive && queueItems[queueIndex]) {
            queueItems[queueIndex].mediaType = currentMediaType;
            renderQueueHeader();
        }
        syncCollectionsMatchContext({ preserveEpoch: true });
        clearLiveSearchTimer();
        cancelScheduledPlotTruncationSync();
        hideMetaPlotPopover({ resetFlags: true });
        abortActiveSearch();
        abortActiveArtwork();
        searchRequestSeq += 1;
        artworkRequestSeq += 1;
        artworkCandidatesLoadedKey = "";
        artworkLoadError = "";
        artworkSourceMode = isBaseDokuArtworkContext() && !artworkOverrideTmdbId && !artworkOverrideQuery ? "doku" : "tmdb";
        lastExecutedSearchQuery = "";

        if (!userTouchedDestination) {
            applyDefaultDestinationForMediaType(currentMediaType);
        }
        prefetchedPreview = null;
        previewRequestSeq += 1;
        if (currentStep === 2) {
            renderMetaCompactPreview();
            syncMetaEditorDisclosure({ fromUser: false });
        }
        if (currentStep === 3) {
            ensureArtworkCandidatesForStep3();
        }
        if (currentStep === 4) {
            renderSummary();
            loadStep4Preview({ force: true });
        }
        if (fromUser && typeof onMediaTypeChangeCallback === "function" && currentProjectName) {
            try {
                onMediaTypeChangeCallback(currentProjectName, currentMediaType);
            } catch (_) {}
        }
        return currentMediaType;
    }

    function renderDurationPlausibilityCheck() {
        if (!durationCheckEl) return;
        const srcSec = Number(currentSourceDurationSeconds);
        const fileSec = Number(currentFileDurationSeconds);
        if (!Number.isFinite(srcSec) || srcSec <= 0 || !Number.isFinite(fileSec) || fileSec <= 0) {
            durationCheckEl.textContent = "";
            if (durationCheckEl.classList) {
                durationCheckEl.classList.add("hidden");
                durationCheckEl.classList.remove("is-ok", "is-warn", "is-mismatch");
            }
            return;
        }
        const srcMin = Math.max(1, Math.round(srcSec / 60));
        const fileMin = Math.max(1, Math.round(fileSec / 60));
        const diffSec = Math.abs(fileSec - srcSec);
        const diffRatio = diffSec / Math.max(srcSec, 1);
        let symbol = "✓";
        let verdictLabel = "passt";
        let stateClass = "is-ok";
        if (diffRatio > 0.25 && diffSec > 600) {
            symbol = "!";
            verdictLabel = "starke Abweichung";
            stateClass = "is-mismatch";
        } else if (diffRatio > 0.10 && diffSec > 180) {
            symbol = "~";
            verdictLabel = "leichte Abweichung";
            stateClass = "is-warn";
        }
        const sourceLabel = currentSourceDurationLabel || "Mediathek";
        durationCheckEl.textContent = `Quelle: ${sourceLabel} · ${srcMin} min — Datei: ${fileMin} min ${symbol} (${verdictLabel})`;
        if (durationCheckEl.classList) {
            durationCheckEl.classList.remove("hidden", "is-ok", "is-warn", "is-mismatch");
            durationCheckEl.classList.add(stateClass);
        }
    }

    function applyLocalMetadataToEditor() {
        if (!hasNonEmptyLocalMetadata(currentLocalMetadata)) return;
        const localEntry = buildLocalInfoProviderEntry(currentLocalMetadata);
        if (lastOnlineComparisonData && selectedMovie && selectedMovie.provider !== "manual") {
            const mergedProviders = {
                ...lastOnlineComparisonData.providers,
                local_info: localEntry,
            };
            const mergedOrder = lastOnlineComparisonData.provider_order
                .filter((p) => String(p || "").toLowerCase() !== "local_info");
            mergedOrder.push("local_info");
            nfoEditor.setProviderComparison({
                providers: mergedProviders,
                provider_order: mergedOrder,
            });
            renderMetaCompactPreview();
            syncMetaEditorDisclosure({ fromUser: false, allowCollapse: false });
            return;
        }
        if (!selectedMovie || selectedMovie.provider === "manual") {
            nfoEditor.setProviderComparison(
                {
                    providers: { local_info: localEntry },
                    provider_order: ["local_info"],
                },
                { preserveNonEmptyFields: true }
            );
            renderMetaCompactPreview();
            syncMetaEditorDisclosure({ fromUser: false, allowCollapse: false });
        }
    }

    function ensureLocalProjectMetadataForStep2() {
        if (!currentProjectName) return;
        if (localScanLoadedForProject === currentProjectName) {
            applyLocalMetadataToEditor();
            renderDurationPlausibilityCheck();
            return;
        }
        if (!fetchFn) return;
        localScanLoadedForProject = currentProjectName;
        const expectedSession = sessionSeq;
        const expectedProject = currentProjectName;
        const expectedQueueIdx = queueIndex;
        (async () => {
            try {
                const res = await fetchFn(`/api/scan-project?project=${encodeURIComponent(expectedProject)}`);
                if (!res || !res.ok) return;
                const data = await res.json();
                if (
                    expectedSession !== sessionSeq ||
                    currentProjectName !== expectedProject ||
                    (queueActive && queueIndex !== expectedQueueIdx)
                ) {
                    return;
                }
                if (data && typeof data === "object") {
                    if (hasNonEmptyLocalMetadata(data.local_metadata)) {
                        currentLocalMetadata = { ...data.local_metadata };
                    }
                    const dur = Number(data.file_duration_seconds);
                    if (Number.isFinite(dur) && dur > 0) {
                        currentFileDurationSeconds = Math.round(dur);
                    }
                    const scanPrefix = normalizeShowcasePrefix(data.detected_collection_prefix);
                    if (scanPrefix && !currentShowcasePrefix) {
                        currentShowcasePrefix = scanPrefix;
                    }
                    if (Array.isArray(data.metadata_tags)) {
                        applyInitialMetadataTags(data.metadata_tags);
                    }
                    if (currentStep === 2) {
                        applyLocalMetadataToEditor();
                        renderDurationPlausibilityCheck();
                        syncCollectionsMatchContext({ preserveEpoch: true });
                    }
                }
            } catch (_) {
                // Silent fallback: offline scans or unmocked test fetches must not show an error banner
            }
        })();
    }

    function setProjectContext(ctx = {}) {
        const targetProj = String((ctx && ctx.projectName) || "").trim();
        if (!currentProjectName || !targetProj || targetProj !== currentProjectName) return false;
        if (ctx.isDir !== undefined) {
            currentProjectIsDir = ctx.isDir === null ? null : Boolean(ctx.isDir);
        }
        if (Array.isArray(ctx.videoFilenames)) {
            currentProjectVideoFilenames = ctx.videoFilenames.map(String).filter(Boolean);
        }
        if (Array.isArray(ctx.videoRelpaths)) {
            currentProjectVideoRelpaths = ctx.videoRelpaths.map(String).filter(Boolean);
        }
        let updatedLocalInfo = false;
        if (ctx.localMetadata !== undefined) {
            currentLocalMetadata = hasNonEmptyLocalMetadata(ctx.localMetadata) ? { ...ctx.localMetadata } : null;
            localScanLoadedForProject = currentProjectName;
            updatedLocalInfo = true;
        }
        if (ctx.fileDurationSeconds !== undefined) {
            const dur = Number(ctx.fileDurationSeconds);
            currentFileDurationSeconds = (Number.isFinite(dur) && dur > 0) ? Math.round(dur) : null;
            localScanLoadedForProject = currentProjectName;
            updatedLocalInfo = true;
        }
        const rawCtxPrefix = ctx.detectedCollectionPrefix ?? ctx.detected_collection_prefix ?? ctx.showcasePrefix ?? ctx.showcase_prefix;
        if (rawCtxPrefix !== undefined) {
            currentShowcasePrefix = normalizeShowcasePrefix(rawCtxPrefix);
            updatedLocalInfo = true;
        }
        const rawCtxTags = ctx.metadataTags ?? ctx.metadata_tags;
        if (Array.isArray(rawCtxTags)) {
            applyInitialMetadataTags(rawCtxTags);
        }
        if (queueActive && queueItems[queueIndex] && queueItems[queueIndex].projectName === targetProj) {
            if (ctx.isDir !== undefined) {
                queueItems[queueIndex].isDir = currentProjectIsDir;
            }
            if (Array.isArray(ctx.videoFilenames)) {
                queueItems[queueIndex].videoFilenames = currentProjectVideoFilenames.slice();
            }
            if (Array.isArray(ctx.videoRelpaths)) {
                queueItems[queueIndex].videoRelpaths = currentProjectVideoRelpaths.slice();
            }
            if (ctx.codecChecked === true && typeof ctx.hasInefficientVideo === "boolean") {
                queueItems[queueIndex].hasInefficientCodec = ctx.hasInefficientVideo;
                queueItems[queueIndex].codecChecked = true;
            }
            if (ctx.localMetadata !== undefined) {
                queueItems[queueIndex].localMetadata = currentLocalMetadata;
            }
            if (ctx.fileDurationSeconds !== undefined) {
                queueItems[queueIndex].fileDurationSeconds = currentFileDurationSeconds;
            }
            if (rawCtxPrefix !== undefined) {
                queueItems[queueIndex].detectedCollectionPrefix = currentShowcasePrefix;
            }
        }
        renderProjectSubtitle();
        if (ctx.codecChecked === true && typeof ctx.hasInefficientVideo === "boolean") {
            currentCodecChecked = true;
            currentHasInefficientCodec = ctx.hasInefficientVideo;
            applySmartConversionResult(ctx.hasInefficientVideo, { smartDefault: ctx.smartConversionDefault });
            if (ctx.hasInefficientVideo) {
                maybePrefetchSizeEstimate();
            }
        } else if (Array.isArray(ctx.videoRelpaths) || Array.isArray(ctx.videoFilenames)) {
            maybePrefetchSizeEstimate();
        }
        if (updatedLocalInfo && currentStep === 2) {
            applyLocalMetadataToEditor();
            renderDurationPlausibilityCheck();
            syncCollectionsMatchContext({ preserveEpoch: true });
        }
        return true;
    }

    function clearLiveSearchTimer() {
        if (liveSearchTimer !== null) {
            clearTimeoutFn(liveSearchTimer);
            liveSearchTimer = null;
        }
    }

    function clearLoadingIndicator() {
        if (
            searchResults &&
            typeof searchResults.querySelector === "function" &&
            searchResults.querySelector(".mw-wizard-loading")
        ) {
            searchResults.innerHTML = "";
        }
    }

    function abortActiveSearch() {
        if (activeSearchAbortController) {
            const ctrl = activeSearchAbortController;
            activeSearchAbortController = null;
            try {
                ctrl.abort();
            } catch (_) {}
        }
        clearLoadingIndicator();
    }

    function normalizeQueueInput(rawQueue) {
        if (!Array.isArray(rawQueue)) return [];
        const out = [];
        for (const entry of rawQueue) {
            if (!entry) continue;
            const projectName = typeof entry === "string"
                ? entry.trim()
                : String(entry.projectName || entry.project || "").trim();
            if (!projectName) continue;
            let query = typeof entry === "object" && entry.query !== undefined
                ? String(entry.query || "").trim()
                : "";
            if (!query) {
                query = projectName
                    .replace(/\.[a-z0-9]{2,4}$/i, "")
                    .replace(/[._\-]/g, " ")
                    .trim()
                    .replace(/\([0-9]{4}\)/g, "")
                    .trim() || projectName;
            }
            const isDir = typeof entry === "object" && entry.isDir !== undefined
                ? Boolean(entry.isDir)
                : null;
            const videoFilenames = typeof entry === "object" && Array.isArray(entry.videoFilenames)
                ? entry.videoFilenames.map(String).filter(Boolean)
                : [];
            const videoRelpaths = typeof entry === "object" && Array.isArray(entry.videoRelpaths)
                ? entry.videoRelpaths.map(String).filter(Boolean)
                : [];
            const hasInefficientCodec = (typeof entry === "object" && typeof entry.hasInefficientCodec === "boolean")
                ? entry.hasInefficientCodec
                : undefined;
            const codecChecked = (typeof entry === "object" && typeof entry.codecChecked === "boolean")
                ? entry.codecChecked
                : ((typeof entry === "object" && typeof entry.hasInefficientCodec === "boolean") ? true : undefined);
            const mediaType = (typeof entry === "object" && entry.mediaType !== undefined)
                ? normalizeWizardMediaType(entry.mediaType)
                : ((typeof entry === "object" && entry.media_type !== undefined)
                    ? normalizeWizardMediaType(entry.media_type)
                    : "movie");
            const localMetadata = (typeof entry === "object" && hasNonEmptyLocalMetadata(entry.localMetadata))
                ? { ...entry.localMetadata }
                : undefined;
            const fileDurationSeconds = (typeof entry === "object" && Number.isFinite(Number(entry.fileDurationSeconds)) && Number(entry.fileDurationSeconds) > 0)
                ? Math.round(Number(entry.fileDurationSeconds))
                : undefined;
            const detectedCollectionPrefix = typeof entry === "object"
                ? normalizeShowcasePrefix(entry.detectedCollectionPrefix ?? entry.detected_collection_prefix ?? entry.showcasePrefix ?? entry.showcase_prefix ?? "")
                : "";
            const metadataTags = typeof entry === "object"
                ? normalizeTagsList(entry.metadataTags ?? entry.metadata_tags ?? [])
                : [];
            out.push({
                projectName,
                query,
                mediaType,
                isDir,
                videoFilenames,
                videoRelpaths,
                hasInefficientCodec,
                codecChecked,
                localMetadata,
                fileDurationSeconds,
                detectedCollectionPrefix,
                metadataTags,
                status: "pending",
                hadError: false,
            });
        }
        return out;
    }

    function renderQueueHeader() {
        updateSwitchSeriesButtons();
        if (!queueActive || queueItems.length === 0) {
            if (seriesContextEl && seriesContextEl.classList) {
                seriesContextEl.classList.add("hidden");
            }
            if (queueLabelEl) queueLabelEl.textContent = "";
            if (queueStatusEl) queueStatusEl.innerHTML = "";
            if (queueCollectionsInfoEl) {
                queueCollectionsInfoEl.textContent = "";
                queueCollectionsInfoEl.classList?.add("hidden");
            }
            return;
        }
        if (seriesContextEl && seriesContextEl.classList) {
            seriesContextEl.classList.remove("hidden");
        }
        const currentItem = queueItems[queueIndex] || queueItems[0];
        const itemNoun = currentMediaType === "doku" ? "Doku" : "Film";
        if (queueLabelEl) {
            queueLabelEl.textContent = `${itemNoun} ${queueIndex + 1} von ${queueItems.length} · ${currentItem ? currentItem.projectName : ""}`;
        }
        if (queueStatusEl) {
            queueStatusEl.innerHTML = "";
            const queuedCount = queueItems.filter((it) => it.status === "queued").length;
            const skippedCount = queueItems.filter((it) => it.status === "skipped").length;
            if (queuedCount > 0) {
                queueStatusEl.appendChild(
                    mkEl(doc, "span", { cls: "mw-wizard-queue-chip ok", text: `✓ ${queuedCount} eingereiht` })
                );
            }
            if (skippedCount > 0) {
                queueStatusEl.appendChild(
                    mkEl(doc, "span", { cls: "mw-wizard-queue-chip muted", text: `${skippedCount} übersprungen` })
                );
            }
            if (queueCurrentError !== "") {
                queueStatusEl.appendChild(
                    mkEl(doc, "span", {
                        id: "mw-wizard-queue-error-chip",
                        cls: "mw-wizard-queue-chip error",
                        text: `⚠ ${queueCurrentError}`,
                        attrs: { role: "status" },
                    })
                );
            }
        }
        if (queueSkipBtn) {
            queueSkipBtn.disabled = Boolean(isExecutingProcess);
            queueSkipBtn.textContent = queueIndex < queueItems.length - 1
                ? `${itemNoun} überspringen →`
                : `${itemNoun} überspringen & schließen`;
        }
        if (queueCollectionsInfoEl) {
            if (queueCarryOverAppliedNames.length > 0) {
                queueCollectionsInfoEl.textContent = `Sammlung übernommen: ${queueCarryOverAppliedNames.join(", ")}`;
                queueCollectionsInfoEl.classList?.remove("hidden");
            } else {
                queueCollectionsInfoEl.textContent = "";
                queueCollectionsInfoEl.classList?.add("hidden");
            }
        }
    }

    function updateExecuteButtonState() {
        if (!executeBtn) return;
        executeBtn.disabled = Boolean(isExecutingProcess || currentStep !== 4 || !hasValidPreview);
        if (!isExecutingProcess) {
            if (queueActive && queueIndex < queueItems.length - 1) {
                const nextItem = queueItems[queueIndex + 1];
                const nextIsDoku = nextItem && normalizeWizardMediaType(nextItem.mediaType) === "doku";
                executeBtn.textContent = nextIsDoku ? "Einreihen & nächste Doku" : "Einreihen & nächster Film";
            } else {
                executeBtn.textContent = "Jetzt final verarbeiten";
            }
        }
        if (queueSkipBtn) {
            queueSkipBtn.disabled = Boolean(isExecutingProcess);
        }
    }

    function hideError() {
        if (errorBanner) errorBanner.classList.add("hidden");
        lastRetryAction = null;
    }

    function showError(message, retryAction = null) {
        if (errorText) errorText.textContent = message;
        if (errorBanner) errorBanner.classList.remove("hidden");
        if (currentStep === 2 && providerBadge) {
            providerBadge.textContent = "Nicht erreichbar";
            providerBadge.classList.remove("mw-wizard-badge-loading");
            providerBadge.classList.add("mw-wizard-badge-error");
        }
        lastRetryAction = retryAction;
    }

    function setGroupCollapsed(groupEl, headerEl, contentEl, collapsed) {
        const isCollapsed = Boolean(collapsed);
        if (groupEl && groupEl.classList) groupEl.classList.toggle("collapsed", isCollapsed);
        if (headerEl && headerEl.classList) headerEl.classList.toggle("collapsed", isCollapsed);
        if (headerEl && typeof headerEl.setAttribute === "function") {
            headerEl.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
        }
        if (contentEl && contentEl.classList) contentEl.classList.toggle("hidden", isCollapsed);
    }

    function bindGroupToggle(groupId, headerId, contentId) {
        const groupEl = getEl(groupId);
        const headerEl = getEl(headerId);
        const contentEl = getEl(contentId);
        if (!headerEl || typeof headerEl.addEventListener !== "function") return;
        headerEl.addEventListener("click", () => {
            const currentlyCollapsed = groupEl && groupEl.classList
                ? groupEl.classList.contains("collapsed")
                : Boolean(contentEl && contentEl.classList && contentEl.classList.contains("hidden"));
            setGroupCollapsed(groupEl, headerEl, contentEl, !currentlyCollapsed);
        });
    }

    function applyResultGroupState(key, labelPrefix, items) {
        const count = Array.isArray(items) ? items.length : 0;
        const titleEl = getEl(`mw-wizard-group-title-${key}`);
        if (titleEl) titleEl.textContent = `${labelPrefix} (${count})`;
        const groupEl = getEl(`mw-wizard-group-${key}`);
        const headerEl = getEl(`mw-wizard-group-header-${key}`);
        const contentEl = getEl(`mw-wizard-list-${key}`);
        // Empty groups start collapsed (the "(0)" in the header is enough), long lists too.
        setGroupCollapsed(groupEl, headerEl, contentEl, count === 0 || count > 3);
    }

    function updateOptionSubcontainers() {
        if (optQualityContainer && optConvert) {
            optQualityContainer.classList.toggle("hidden", !optConvert.checked);
        }
        if (optNasContainer && optCopyNas) {
            optNasContainer.classList.toggle("hidden", !optCopyNas.checked);
        }
        if (optPcloudContainer && optCopyPcloud) {
            optPcloudContainer.classList.toggle("hidden", !optCopyPcloud.checked);
        }
        if (optSecondaryHint && optCopyPcloud) {
            const showHint = Boolean(optCopyPcloud.checked && secondaryUploadHintText);
            optSecondaryHint.textContent = showHint ? secondaryUploadHintText : "";
            optSecondaryHint.classList.toggle("hidden", !showHint);
        }
        if (optQualityVal && optQualitySlider) {
            optQualityVal.textContent = String(optQualitySlider.value || "60");
        }
        updateOptionsSummary();
    }

    // An NFO that already lies in the inbox folder is listed by the backend as an "extra" to rename.
    // The wizard always writes its own NFO, so the old one is offered as junk instead (sent to the
    // trash before the new NFO is written). If the user unchecks it, the backend moves the old
    // file with its old name into the target folder next to the new NFO (same as before E2).
    function moveExistingNfoToJunk(data) {
        const subs = Array.isArray(data.subs) ? data.subs : [];
        const junk = Array.isArray(data.junk) ? data.junk.slice() : [];
        const keptSubs = [];
        let movedNfoCount = 0;
        for (const entry of subs) {
            const oldName = (entry && typeof entry === "object") ? String(entry.old || "") : String(entry || "");
            if (/\.nfo$/i.test(oldName)) {
                if (!junk.includes(oldName)) junk.push(oldName);
                movedNfoCount += 1;
            } else {
                keptSubs.push(entry);
            }
        }
        return {
            ...data,
            renames: Array.isArray(data.renames) ? data.renames : [],
            subs: keptSubs,
            junk,
            movedNfoCount,
        };
    }

    function renderExistingNfoNote(movedNfoCount) {
        if (!listJunk || !movedNfoCount) return;
        listJunk.appendChild(mkEl(doc, "div", {
            id: "mw-wizard-junk-nfo-note",
            cls: "mw-wizard-result-note",
            text: "Vorhandene NFO wird in den Papierkorb verschoben und automatisch durch die neue NFO aus dem Assistenten ersetzt.",
        }));
    }

    // The preview's renames only contain the main video file(s); no extension filter needed
    // (the backend also accepts .ts/.m2ts/.wmv etc.).
    function extractVideoFiles(renames) {
        const list = Array.isArray(renames) ? renames : [];
        return list
            .map((entry) => ((entry && typeof entry === "object") ? String(entry.old || "") : String(entry || "")))
            .filter(Boolean);
    }

    function persistOptions() {
        if (typeof persistOptionsCallback !== "function") return;
        try {
            persistOptionsCallback();
        } catch (err) {
            if (logFn) {
                try { logFn(`[System]: Einstellungen aus dem Film-Assistenten konnten nicht gespeichert werden: ${err && err.message ? err.message : err}`); } catch (_) {}
            }
        }
    }

    const SIZE_ESTIMATE_TONE_CLASSES = [
        "mw-wizard-size-estimate--good",
        "mw-wizard-size-estimate--warn",
        "mw-wizard-size-estimate--danger",
        "mw-wizard-size-estimate--muted",
    ];

    function applySizeEstimateTone(estimateEl, tone = "") {
        if (!estimateEl) return;
        if (estimateEl.classList) {
            for (const cls of SIZE_ESTIMATE_TONE_CLASSES) {
                estimateEl.classList.remove(cls);
            }
            if (tone && ["good", "warn", "danger", "muted"].includes(tone)) {
                estimateEl.classList.add(`mw-wizard-size-estimate--${tone}`);
            }
        }
        if (typeof estimateEl.setAttribute === "function") {
            estimateEl.setAttribute("role", "status");
            estimateEl.setAttribute("aria-live", "polite");
        }
    }

    function abortAllSizeEstimates() {
        for (const [key, entry] of Array.from(sizeEstimateInFlight.entries())) {
            if (entry && entry.controller) {
                try {
                    entry.controller.abort();
                } catch (_) {}
            }
            sizeEstimateInFlight.delete(key);
        }
    }

    function resetSizeEstimate() {
        sizeEstimateSeq += 1;
        lastSizeEstimateText = "";
        const estimateEl = getEl("mw-wizard-size-estimate");
        if (estimateEl) {
            estimateEl.classList.add("hidden");
            estimateEl.textContent = "";
            applySizeEstimateTone(estimateEl, "");
        }
        updateOptionsSummary();
    }

    function showSizeEstimateResult(estimateEl, result) {
        lastSizeEstimateText = result.summaryText;
        estimateEl.textContent = result.detailText;
        applySizeEstimateTone(estimateEl, result.tone || "good");
        updateOptionsSummary();
    }

    function normalizeEstimateRelPath(p) {
        return String(p || "").replace(/\\/g, "/").trim();
    }

    function lookupEstimateEntry(estMap, file) {
        if (!estMap) return undefined;
        if (estMap.has(file)) return estMap.get(file);
        const norm = normalizeEstimateRelPath(file);
        if (norm && estMap.has(norm)) return estMap.get(norm);
        const base = norm.split("/").pop();
        if (base) {
            if (estMap.has(base)) return estMap.get(base);
            let matched = undefined;
            for (const [k, v] of estMap.entries()) {
                if (normalizeEstimateRelPath(k).split("/").pop() === base) {
                    if (matched !== undefined) return undefined;
                    matched = v;
                }
            }
            return matched;
        }
        return undefined;
    }

    function hasAllFilesInEstimateMap(estMap, filenames) {
        if (!estMap || !Array.isArray(filenames) || filenames.length === 0) return false;
        return filenames.every((f) => {
            const entry = lookupEstimateEntry(estMap, f);
            return entry !== undefined && entry.size_in !== undefined && entry.size_out !== undefined;
        });
    }

    function aggregateEstimateResults(filenames, estMap) {
        let sizeIn = 0;
        let sizeOut = 0;
        let anyFallback = false;
        let samplesCount = null;
        let firstFileError = "";
        for (const f of filenames) {
            const est = lookupEstimateEntry(estMap, f);
            if (est && est.size_in !== undefined && est.size_out !== undefined) {
                sizeIn += Number(est.size_in) || 0;
                sizeOut += Number(est.size_out) || 0;
                if (est.is_fallback === true || est.method === "history_fallback") {
                    anyFallback = true;
                }
                if (samplesCount === null && typeof est.samples_count === "number") {
                    samplesCount = est.samples_count;
                }
            } else if (est && est.error && !firstFileError) {
                firstFileError = String(est.error);
            }
        }
        if (sizeIn > 0) {
            return formatConversionEstimate({
                sizeIn,
                sizeOut,
                isFallback: anyFallback,
                samplesCount,
                prefix: "Voraussichtliche Größe",
            });
        }
        return {
            ok: false,
            tone: "muted",
            summaryText: "",
            detailText: firstFileError
                ? `Größenprognose nicht verfügbar (${firstFileError}).`
                : "Größenprognose nicht verfügbar.",
        };
    }

    function getStep1PrefetchVideoFiles() {
        const preferred = currentProjectVideoRelpaths.length > 0
            ? currentProjectVideoRelpaths
            : currentProjectVideoFilenames;
        const filtered = preferred
            .map((f) => normalizeEstimateRelPath(f))
            .filter((f) => f && !f.endsWith("/") && VIDEO_EXT_RE.test(f));
        if (filtered.length > 0) return filtered;
        if (currentProjectIsDir === false && currentProjectName && VIDEO_EXT_RE.test(currentProjectName)) {
            return [currentProjectName];
        }
        return [];
    }

    // Runs one forecast request per (projectName, quality) and stores per-file estimates in the cache.
    // Shared while in flight so Step 4 seamlessly joins a Step-1 prefetch or preview reload without a 2nd ffmpeg run.
    function requestSizeEstimate(projectName, filenames, quality) {
        const pairKey = JSON.stringify([projectName, quality]);
        const cachedMap = sizeEstimateCache.get(pairKey);
        if (hasAllFilesInEstimateMap(cachedMap, filenames)) {
            return Promise.resolve(cachedMap);
        }
        const missing = cachedMap
            ? filenames.filter((f) => {
                const ent = lookupEstimateEntry(cachedMap, f);
                return !(ent && ent.size_in !== undefined && ent.size_out !== undefined);
            })
            : filenames;
        const reqFiles = missing.length > 0 ? missing : filenames;
        const existingInFlight = sizeEstimateInFlight.get(pairKey);
        if (existingInFlight) {
            const allCovered = reqFiles.every((f) => {
                const norm = normalizeEstimateRelPath(f);
                const base = norm.split("/").pop();
                return (
                    existingInFlight.files.has(f)
                    || existingInFlight.files.has(norm)
                    || (base && existingInFlight.basenames.has(base))
                );
            });
            if (allCovered) {
                return existingInFlight.promise;
            }
        }
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const fileSet = new Set();
        const baseSet = new Set();
        for (const f of reqFiles) {
            const norm = normalizeEstimateRelPath(f);
            fileSet.add(f);
            if (norm) {
                fileSet.add(norm);
                const base = norm.split("/").pop();
                if (base) baseSet.add(base);
            }
        }
        const fetchOpts = {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_name: projectName, filenames: reqFiles, quality }),
        };
        if (controller) {
            fetchOpts.signal = controller.signal;
        }
        const pending = (async () => {
            const res = await fetchFn("/api/estimate-conversion", fetchOpts);
            if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : "Fehler"}`);
            const data = await res.json();
            const rawEstimates = (data && data.estimates && typeof data.estimates === "object")
                ? data.estimates
                : {};
            let mergedMap = sizeEstimateCache.get(pairKey);
            const resultMap = new Map(mergedMap || []);
            let hasValidEntry = false;
            for (const [fname, est] of Object.entries(rawEstimates)) {
                if (!est || typeof est !== "object") continue;
                resultMap.set(fname, est);
                const norm = normalizeEstimateRelPath(fname);
                if (norm && norm !== fname) resultMap.set(norm, est);
                if (est.size_in !== undefined && est.size_out !== undefined) {
                    hasValidEntry = true;
                }
            }
            if (hasValidEntry) {
                // Only cache successful per-file estimates so transient errors can be retried.
                if (!mergedMap) {
                    mergedMap = new Map();
                    sizeEstimateCache.set(pairKey, mergedMap);
                }
                for (const [fname, est] of Object.entries(rawEstimates)) {
                    if (est && est.size_in !== undefined && est.size_out !== undefined) {
                        mergedMap.set(fname, est);
                        const norm = normalizeEstimateRelPath(fname);
                        if (norm && norm !== fname) mergedMap.set(norm, est);
                    }
                }
            }
            return resultMap;
        })();
        const flightEntry = { files: fileSet, basenames: baseSet, promise: pending, controller };
        sizeEstimateInFlight.set(pairKey, flightEntry);
        const cleanup = () => {
            if (sizeEstimateInFlight.get(pairKey) === flightEntry) {
                sizeEstimateInFlight.delete(pairKey);
            }
        };
        pending.then(cleanup, cleanup);
        return pending;
    }

    // Silent Step-1 background prefetch: starts ONLY when wizard is open, codec is confirmed inefficient
    // (H.264/older), H.265 conversion is checked, and video file paths are already known.
    function maybePrefetchSizeEstimate() {
        if (!modalOverlay || modalOverlay.classList.contains("hidden")) return null;
        if (currentCodecChecked !== true || currentHasInefficientCodec !== true) return null;
        if (!optConvert || !optConvert.checked) return null;
        if (!currentProjectName || !fetchFn) return null;
        const files = getStep1PrefetchVideoFiles();
        if (files.length === 0) return null;
        const quality = optQualitySlider ? parseInt(optQualitySlider.value, 10) || 60 : 60;
        const p = requestSizeEstimate(currentProjectName, files, quality);
        p.catch(() => {});
        return p;
    }

    // Size forecast via the existing /api/estimate-conversion (3-point test conversion, ~15 s).
    // Only runs with H.265 enabled; stale answers are discarded, errors are shown but never block.
    async function refreshSizeEstimate() {
        const estimateEl = getEl("mw-wizard-size-estimate");
        const reqSeq = ++sizeEstimateSeq;
        lastSizeEstimateText = "";
        updateOptionsSummary();
        if (!estimateEl) return null;
        const convertOn = optConvert ? Boolean(optConvert.checked) : false;
        if (!convertOn || lastPreviewVideoFiles.length === 0 || !fetchFn || !currentProjectName) {
            estimateEl.classList.add("hidden");
            estimateEl.textContent = "";
            applySizeEstimateTone(estimateEl, "");
            return null;
        }
        const quality = optQualitySlider ? parseInt(optQualitySlider.value, 10) || 60 : 60;
        estimateEl.classList.remove("hidden");
        // Same project, files and quality -> reuse the cached per-file result (incl. Step-1 prefetch).
        const pairKey = JSON.stringify([currentProjectName, quality]);
        const cachedMap = sizeEstimateCache.get(pairKey);
        if (hasAllFilesInEstimateMap(cachedMap, lastPreviewVideoFiles)) {
            const cachedResult = aggregateEstimateResults(lastPreviewVideoFiles, cachedMap);
            if (cachedResult.ok) {
                showSizeEstimateResult(estimateEl, cachedResult);
                return cachedResult;
            }
        }
        applySizeEstimateTone(estimateEl, "");
        estimateEl.textContent = "Größenprognose läuft (Test-Konvertierung, ca. 15 Sek.)…";
        try {
            const estMap = await requestSizeEstimate(currentProjectName, lastPreviewVideoFiles, quality);
            if (reqSeq !== sizeEstimateSeq) return null;
            const result = aggregateEstimateResults(lastPreviewVideoFiles, estMap);
            if (result.ok) {
                showSizeEstimateResult(estimateEl, result);
            } else {
                applySizeEstimateTone(estimateEl, "muted");
                estimateEl.textContent = result.detailText;
                updateOptionsSummary();
            }
            return result;
        } catch (err) {
            if (reqSeq !== sizeEstimateSeq) return null;
            if (err && err.name === "AbortError") return null;
            const msg = err && err.message ? err.message : String(err);
            applySizeEstimateTone(estimateEl, "danger");
            estimateEl.textContent = `Größenprognose fehlgeschlagen (${msg}).`;
            if (logFn) {
                try { logFn(`[System]: Größenprognose im Film-Assistenten fehlgeschlagen: ${msg}`); } catch (_) {}
            }
            return null;
        }
    }

    // Short, always visible summary of the processing options in the group header,
    // so the important choices (H.265, delete original, targets) are not hidden.
    function buildOptionsSummaryText() {
        const parts = [];
        if (optConvert) {
            const qualityText = optQualitySlider ? ` (${optQualitySlider.value || "60"})` : "";
            parts.push(optConvert.checked ? `H.265 an${qualityText}` : "H.265 aus");
        }
        if (optConvert && optConvert.checked && lastSizeEstimateText) parts.push(lastSizeEstimateText);
        if (optDelete) parts.push(optDelete.checked ? "Original löschen" : "Original behalten");
        return parts.join(" · ");
    }

    function updateOptionsSummary() {
        const summaryEl = getEl("mw-wizard-options-summary");
        if (summaryEl) summaryEl.textContent = buildOptionsSummaryText();
    }

    function syncWizardOptionsFromContext(openOptions = {}) {
        const ctxConvert = getEl("movie-option-convert");
        const ctxDelete = getEl("movie-option-delete");
        const ctxCopyNas = getEl("movie-option-copy-nas");
        const ctxCopyPcloud = getEl("movie-option-copy-pcloud");
        const ctxQuality = getEl("movie-quality-slider");
        const ctxNasDest = getEl("movie-nas-destination");
        const ctxPcloudDest = getEl("movie-pcloud-destination");

        let storedSettings = null;
        try {
            if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
                const raw = localStorage.getItem("conversionSettings");
                if (raw) storedSettings = JSON.parse(raw);
            }
        } catch (_) {}

        const hasExplicitConvertOption = Boolean(
            openOptions && openOptions.options && typeof openOptions.options === "object" && openOptions.options.convert !== undefined
        );
        if (optConvert) {
            if (hasExplicitConvertOption) {
                optConvert.checked = Boolean(openOptions.options.convert);
                userTouchedConvert = true;
            } else if (openOptions && openOptions.codecChecked === true && typeof openOptions.hasInefficientCodec === "boolean") {
                optConvert.checked = Boolean(smartConversionDefault && openOptions.hasInefficientCodec);
                syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false });
            } else {
                optConvert.checked = (ctxConvert && ctxConvert.tagName === "INPUT")
                    ? Boolean(ctxConvert.checked)
                    : (storedSettings && storedSettings.movieOptionConvert !== undefined ? Boolean(storedSettings.movieOptionConvert) : true);
            }
        }
        if (optDelete) {
            optDelete.checked = (ctxDelete && ctxDelete.tagName === "INPUT")
                ? Boolean(ctxDelete.checked)
                : (storedSettings && storedSettings.movieOptionDelete !== undefined ? Boolean(storedSettings.movieOptionDelete) : true);
        }
        if (optCopyNas) {
            optCopyNas.checked = (ctxCopyNas && ctxCopyNas.tagName === "INPUT")
                ? Boolean(ctxCopyNas.checked)
                : (storedSettings && storedSettings.movieOptionCopyNas !== undefined ? Boolean(storedSettings.movieOptionCopyNas) : true);
        }
        if (optCopyPcloud) {
            optCopyPcloud.checked = (ctxCopyPcloud && ctxCopyPcloud.tagName === "INPUT")
                ? Boolean(ctxCopyPcloud.checked)
                : (storedSettings && storedSettings.movieOptionCopyPcloud !== undefined ? Boolean(storedSettings.movieOptionCopyPcloud) : false);
        }
        if (optQualitySlider) {
            optQualitySlider.value = (ctxQuality && ctxQuality.tagName === "INPUT" && ctxQuality.value !== "")
                ? String(ctxQuality.value)
                : (storedSettings && storedSettings.movieQualitySlider !== undefined ? String(storedSettings.movieQualitySlider) : "60");
        }
        if (optNasDest) {
            if (ctxNasDest && ctxNasDest.tagName === "SELECT") {
                if (ctxNasDest.options && ctxNasDest.options.length > 0 && (!optNasDest.options || optNasDest.options.length <= 1)) {
                    optNasDest.innerHTML = ctxNasDest.innerHTML;
                }
                if (ctxNasDest.value) optNasDest.value = ctxNasDest.value;
            }
            if (!optNasDest.value) optNasDest.value = "1";
        }
        if (optPcloudDest) {
            if (ctxPcloudDest && ctxPcloudDest.tagName === "SELECT") {
                if (ctxPcloudDest.options && ctxPcloudDest.options.length > 0 && (!optPcloudDest.options || optPcloudDest.options.length <= 1)) {
                    optPcloudDest.innerHTML = ctxPcloudDest.innerHTML;
                }
                if (ctxPcloudDest.value) optPcloudDest.value = ctxPcloudDest.value;
            }
            if (!optPcloudDest.value) optPcloudDest.value = "1";
        }

        if (openOptions && openOptions.options && typeof openOptions.options === "object") {
            const o = openOptions.options;
            if (optConvert && o.convert !== undefined) {
                optConvert.checked = Boolean(o.convert);
                userTouchedConvert = true;
            }
            if (optDelete && o.delete_original !== undefined) optDelete.checked = Boolean(o.delete_original);
            if (optCopyNas && o.copy_to_nas !== undefined) optCopyNas.checked = Boolean(o.copy_to_nas);
            if (optCopyPcloud && o.copy_to_pcloud !== undefined) optCopyPcloud.checked = Boolean(o.copy_to_pcloud);
            if (optQualitySlider && o.quality !== undefined) optQualitySlider.value = String(o.quality);
            if (optNasDest && o.nas_destination_id !== undefined) optNasDest.value = String(o.nas_destination_id);
            if (optPcloudDest && o.pcloud_destination_id !== undefined) optPcloudDest.value = String(o.pcloud_destination_id);
        }

        updateOptionSubcontainers();
    }

    // dispatchChange=false: only mirror the value. Used for H.265 and quality, whose legacy change
    // listeners start an ffmpeg size estimate for the (hidden) legacy panel on every event.
    function syncOptionBackToContext(wizardEl, contextId, prop = "checked", { dispatchChange = true, dispatchInput = false } = {}) {
        const ctxEl = getEl(contextId);
        if (!wizardEl || !ctxEl || (ctxEl.tagName !== "INPUT" && ctxEl.tagName !== "SELECT")) return;
        ctxEl[prop] = wizardEl[prop];
        if (!dispatchChange) {
            // Legacy "input" listeners only refresh the value label and quality hints (no estimate),
            // so the legacy panel stays in sync without starting an ffmpeg test run.
            if (dispatchInput && typeof ctxEl.dispatchEvent === "function" && typeof Event === "function") {
                try {
                    ctxEl.dispatchEvent(new Event("input"));
                } catch (_) {}
            }
            return;
        }
        if (typeof ctxEl.dispatchEvent === "function" && typeof Event === "function") {
            try {
                ctxEl.dispatchEvent(new Event("change"));
            } catch (_) {}
        }
    }

    function buildArtworkOverridesPayload(resolvedProvider = "tmdb") {
        if (artworkSkipped) return undefined;
        const normProv = String(resolvedProvider || "").toLowerCase();
        const isTmdbProvider = normProv === "tmdb" || normProv === "tmdb_movie";
        const hasExplicitSelection = ARTWORK_ROLES.some((role) => {
            const st = artworkState[role];
            return Boolean(st && st.explicit);
        });
        const hasAnySelection = ARTWORK_ROLES.some((role) => {
            const st = artworkState[role];
            if (!st) return false;
            return Boolean(
                st.explicit ||
                (st.mode === "multi" && Array.isArray(st.selectedItems) && st.selectedItems.length > 0) ||
                (st.mode === "staged" && st.selectedStagedId) ||
                (st.mode === "url" && st.selectedUrl) ||
                (st.mode === "upload" && st.selectedDataUrl) ||
                st.mode === "none"
            );
        });
        if (isTmdbProvider) {
            if (!hasExplicitSelection) return undefined;
        } else if (!hasAnySelection) {
            return undefined;
        }

        const serializeItem = (it) => {
            if (it.mode === "upload") return { mode: "upload", data_url: it.dataUrl };
            if (it.mode === "staged") return { mode: "staged", id: it.id };
            return { mode: "url", url: it.url };
        };

        const out = {};
        for (const role of ARTWORK_ROLES) {
            const st = artworkState[role];
            if (!st) {
                out[role] = { mode: "auto" };
            } else if (isTmdbProvider && !st.explicit) {
                out[role] = { mode: "auto" };
            } else if (st.mode === "none") {
                out[role] = { mode: "none" };
            } else if (role === "backdrop" && Array.isArray(st.selectedItems) && st.selectedItems.length >= 2) {
                out[role] = {
                    mode: "multi",
                    items: st.selectedItems.map(serializeItem),
                };
            } else if (st.mode === "upload" && st.selectedDataUrl) {
                out[role] = { mode: "upload", data_url: st.selectedDataUrl };
            } else if (st.mode === "staged" && st.selectedStagedId) {
                out[role] = { mode: "staged", id: st.selectedStagedId };
            } else if (st.mode === "url" && st.selectedUrl) {
                out[role] = { mode: "url", url: st.selectedUrl };
            } else {
                out[role] = { mode: "auto" };
            }
        }
        return out;
    }

    function formatArtworkSummaryLine() {
        if (artworkSkipped) return "Übersprungen (Standard-Artwork)";
        const hasExplicit = ARTWORK_ROLES.some((r) => Boolean(artworkState[r] && artworkState[r].explicit));
        if (!hasExplicit) {
            const baseProv = String((selectedMovie && selectedMovie.provider) || "manual").toLowerCase();
            const isTmdb = baseProv === "tmdb" || baseProv === "tmdb_movie" || successfulProviders.has("tmdb");
            if (isTmdb) return "Standard-Artwork (TMDb)";
            const hasPreselectedStaged = ARTWORK_ROLES.some((r) => {
                const st = artworkState[r];
                if (!st) return false;
                return Boolean(
                    (st.mode === "staged" && st.selectedStagedId) ||
                    (Array.isArray(st.selectedItems) && st.selectedItems.some((it) => it && it.mode === "staged"))
                );
            });
            if (hasPreselectedStaged) {
                const bdCount = Array.isArray(artworkState.backdrop && artworkState.backdrop.selectedItems)
                    ? artworkState.backdrop.selectedItems.length
                    : 0;
                return bdCount >= 2
                    ? `Sender-/Video-Vorauswahl · Hintergrundbild: ${bdCount} Bilder`
                    : "Sender-/Video-Vorauswahl";
            }
            const hasPreselectedUrl = ARTWORK_ROLES.some(
                (r) => Boolean(
                    artworkState[r] &&
                    ((artworkState[r].mode === "url" && artworkState[r].selectedUrl) ||
                        (artworkState[r].mode === "multi" && artworkState[r].selectedItems.length > 0))
                )
            );
            return hasPreselectedUrl ? "TMDb-Vorauswahl" : "Kein Artwork ausgewählt";
        }
        const labels = { poster: "Poster", backdrop: "Hintergrundbild", logo: "Logo" };
        return ARTWORK_ROLES.map((r) => {
            const st = artworkState[r];
            let statusText = "Auto";
            if (r === "backdrop" && Array.isArray(st.selectedItems) && st.selectedItems.length >= 2) {
                statusText = `${st.selectedItems.length} Bilder`;
            } else if (st.mode === "none") {
                statusText = "Kein Bild";
            } else if (st.mode === "upload") {
                statusText = "Eigenes Bild";
            } else if (st.mode === "staged") {
                statusText = "Sender-/Video-Auswahl";
            } else if (st.mode === "url") {
                statusText = "TMDb-Auswahl";
            }
            return `${labels[r]}: ${statusText}`;
        }).join(" · ");
    }

    function buildMovieBasePayload() {
        const overrides = typeof nfoEditor.buildWizardMovieOverrides === "function"
            ? nfoEditor.buildWizardMovieOverrides()
            : buildMovieNfoOverrides(nfoEditor);
        const currentVals = nfoEditor.getValues();
        const baseMovie = selectedMovie || {
            id: "manual",
            name: currentVals.title || "Unbekannter Film",
            provider: "manual",
        };

        let titleVal = String(currentVals.title || baseMovie.name || "").trim();
        titleVal = cleanMediathekTitleSuffixes(titleVal);

        const yearVal = String(currentVals.year || "").trim();
        let finalMovieName = titleVal;
        if (yearVal && /^\d{4}$/.test(yearVal)) {
            titleVal = titleVal.replace(/\s*\(\d{4}\)$/, "").trim();
            finalMovieName = `${titleVal} (${yearVal})`;
        }

        const convert = optConvert ? Boolean(optConvert.checked) : true;
        const deleteOrig = optDelete ? Boolean(optDelete.checked) : true;
        const copyNas = optCopyNas ? Boolean(optCopyNas.checked) : true;
        const copyPcloud = optCopyPcloud ? Boolean(optCopyPcloud.checked) : false;
        const nasDestId = (optNasDest && optNasDest.value) ? String(optNasDest.value) : resolveDestinationDefaultForType(currentMediaType);
        const pcloudDestId = (optPcloudDest && optPcloudDest.value) ? String(optPcloudDest.value) : resolveDestinationDefaultForType(currentMediaType);
        const parsedQuality = optQualitySlider ? parseInt(optQualitySlider.value, 10) : 60;
        const quality = isNaN(parsedQuality) ? 60 : parsedQuality;

        let resolvedProvider = String(baseMovie.provider || "manual").trim().toLowerCase();
        let resolvedMovieId = String(baseMovie.id || "manual");
        if (resolvedProvider === "local_info") {
            resolvedProvider = "manual";
            resolvedMovieId = "manual";
        }
        if (resolvedProvider !== "manual") {
            const onlineOkEntries = Array.from(successfulProviders.entries()).filter(
                ([prov]) => String(prov || "").trim().toLowerCase() !== "local_info"
            );
            const onlineOkMap = new Map(onlineOkEntries);
            if (resolvedProvider === "mediathek") {
                if (onlineOkMap.has("mediathek") && onlineOkMap.get("mediathek")) {
                    resolvedMovieId = String(onlineOkMap.get("mediathek"));
                } else if (onlineOkMap.size > 0) {
                    const [firstOkProv, firstOkId] = onlineOkMap.entries().next().value;
                    resolvedProvider = String(firstOkProv);
                    resolvedMovieId = String(firstOkId);
                }
            } else if (onlineOkMap.has("tmdb") && onlineOkMap.get("tmdb")) {
                resolvedProvider = "tmdb";
                resolvedMovieId = String(onlineOkMap.get("tmdb"));
            } else if (onlineOkMap.size > 0 && !onlineOkMap.has(resolvedProvider)) {
                const [firstOkProv, firstOkId] = onlineOkMap.entries().next().value;
                resolvedProvider = String(firstOkProv);
                resolvedMovieId = String(firstOkId);
            }
        }

        const payload = {
            media_type: "movie",
            project_name: currentProjectName,
            movie_name: finalMovieName,
            movie_id: resolvedMovieId,
            provider: resolvedProvider,
            convert,
            quality,
            delete_original: deleteOrig,
            copy_to_nas: copyNas,
            copy_to_pcloud: copyPcloud,
            destination_id: nasDestId,
            nas_destination_id: nasDestId,
            pcloud_destination_id: pcloudDestId,
            overwrite_nfo: false,
            wizard_overrides: true,
            nfo_overrides: overrides,
        };
        const artworkOverrides = buildArtworkOverridesPayload(resolvedProvider);
        if (artworkOverrides !== undefined) {
            payload.artwork_overrides = artworkOverrides;
        }
        return payload;
    }

    function buildProcessPayload() {
        const basePayload = buildMovieBasePayload();
        const selection = collectPreviewSelection({
            listRenames,
            listSubs,
            listJunk,
            root: panels[3] || modalOverlay,
        });
        const finalPayload = {
            ...basePayload,
            explicit_renames: selection.explicit_renames,
            explicit_subs: selection.explicit_subs,
            explicit_junk: selection.explicit_junk,
        };
        if (selectedCollections.length > 0) {
            finalPayload.nfo_overrides = {
                ...(basePayload.nfo_overrides || {}),
                movie: {
                    ...(basePayload.nfo_overrides?.movie || {}),
                    collections: selectedCollections.map((c) => (
                        c.tmdb_collection_id
                            ? { name: c.name, tmdb_collection_id: c.tmdb_collection_id }
                            : { name: c.name }
                    )),
                    collections_explicit: true,
                },
            };
        }
        if (selectedTags.length > 0) {
            finalPayload.tags = selectedTags.slice();
            finalPayload.nfo_overrides = { ...(finalPayload.nfo_overrides || {}), movie: { ...(finalPayload.nfo_overrides?.movie || {}), tags: selectedTags.slice() } };
        }
        return finalPayload;
    }

    function renderSummary() {
        const vals = nfoEditor.getValues();
        const baseTitle = vals.title || (selectedMovie ? selectedMovie.name : "—");
        const yearSuffix = vals.year && /^\d{4}$/.test(String(vals.year).trim()) ? ` (${String(vals.year).trim()})` : "";
        if (resultTitleEl) {
            resultTitleEl.textContent = `${baseTitle}${yearSuffix}`;
        }
        const tagsSumEl = getEl("mw-wizard-tags-summary"); if (tagsSumEl) tagsSumEl.textContent = formatTagsSummary(selectedTags);
        if (!summaryBox) return;
        summaryBox.innerHTML = "";
        const collectionNames = selectedCollections.map((c) => c.name).filter(Boolean);
        const lines = [
            `Titel: ${baseTitle}`,
            `Jahr: ${vals.year || "—"}`,
            `FSK: ${vals.fsk !== "" ? `FSK ${vals.fsk}` : "Keine Angabe"}`,
            `Genre: ${vals.genres.length > 0 ? vals.genres.join(", ") : "Keine Angabe"}`,
            `Sammlungen: ${collectionNames.length > 0 ? collectionNames.join(", ") : "Keine"}`,
            `Artwork: ${formatArtworkSummaryLine()}`,
        ];
        for (const text of lines) {
            summaryBox.appendChild(mkEl(doc, "div", { cls: "mw-wizard-summary-row", text }));
        }

        // Long plots are clamped to three lines (CSS) so the result groups stay in view.
        const plotText = `Plot: ${vals.plot || "—"}`;
        const plotEl = mkEl(doc, "div", {
            id: "mw-wizard-summary-plot",
            cls: "mw-wizard-summary-row mw-wizard-summary-plot clamped",
            text: plotText,
        });
        summaryBox.appendChild(plotEl);
        if (String(vals.plot || "").trim()) {
            const toggleBtn = mkEl(doc, "button", {
                id: "mw-wizard-summary-plot-toggle",
                cls: "mw-wizard-summary-plot-toggle",
                type: "button",
                text: "mehr",
            });
            toggleBtn.addEventListener("click", () => {
                const isClamped = plotEl.classList.contains("clamped");
                plotEl.classList.toggle("clamped", !isClamped);
                toggleBtn.textContent = isClamped ? "weniger" : "mehr";
            });
            summaryBox.appendChild(toggleBtn);
            // Hide the toggle once layout shows the plot fits into three lines (depends on width).
            const hideToggleIfNotClipped = () => {
                const clientHeight = Number(plotEl.clientHeight) || 0;
                const scrollHeight = Number(plotEl.scrollHeight) || 0;
                if (clientHeight > 0 && scrollHeight <= clientHeight + 1 && plotEl.classList.contains("clamped")) {
                    toggleBtn.classList.add("hidden");
                }
            };
            if (typeof globalThis.requestAnimationFrame === "function") {
                globalThis.requestAnimationFrame(hideToggleIfNotClipped);
            }
        }
    }

    function buildPreviewRequestPayload(basePayload = buildMovieBasePayload()) {
        const { artwork_overrides: _omitArtwork, ...previewBody } = basePayload || {};
        return previewBody;
    }

    function computePreviewCacheKey(basePayload) {
        const payload = basePayload || {};
        const overrideYear = (payload.nfo_overrides && payload.nfo_overrides.movie && payload.nfo_overrides.movie.year) || "";
        return JSON.stringify([
            payload.media_type || "movie",
            payload.project_name || "",
            payload.movie_name || "",
            String(payload.movie_id ?? ""),
            String(payload.provider || ""),
            Boolean(payload.copy_to_nas),
            Boolean(payload.copy_to_pcloud),
            String(payload.destination_id ?? ""),
            String(payload.nas_destination_id ?? ""),
            String(payload.pcloud_destination_id ?? ""),
            String(overrideYear),
        ]);
    }

    function prefetchStep4Preview() {
        if (!fetchFn || !currentProjectName || !selectedMovie) return null;
        const basePayload = buildMovieBasePayload();
        const previewKey = computePreviewCacheKey(basePayload);
        const reqBody = buildPreviewRequestPayload(basePayload);
        const expectedSession = sessionSeq;

        if (
            prefetchedPreview &&
            prefetchedPreview.session === expectedSession &&
            prefetchedPreview.key === previewKey
        ) {
            return prefetchedPreview.promise;
        }

        const entry = {
            session: expectedSession,
            key: previewKey,
            promise: null,
            resolved: null,
        };
        prefetchedPreview = entry;

        entry.promise = (async () => {
            try {
                const res = await fetchFn("/api/preview_process", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(reqBody),
                });
                if (!res || !res.ok) {
                    let errorMsg = `HTTP ${res ? res.status : "Fehler"}`;
                    if (res && typeof res.json === "function") {
                        try {
                            const errData = await res.json();
                            if (errData && (errData.error || errData.message)) {
                                errorMsg = errData.error || errData.message;
                            }
                        } catch (_) {}
                    }
                    if (prefetchedPreview === entry) prefetchedPreview = null;
                    return { status: "error", error: new Error(errorMsg) };
                }

                const data = await res.json();
                if (data && data.error) {
                    if (prefetchedPreview === entry) prefetchedPreview = null;
                    return { status: "error", error: new Error(data.error) };
                }
                if (
                    !data ||
                    typeof data !== "object" ||
                    typeof data.destination !== "string" ||
                    !Array.isArray(data.renames)
                ) {
                    if (prefetchedPreview === entry) prefetchedPreview = null;
                    return { status: "invalid" };
                }

                if (prefetchedPreview === entry) {
                    entry.resolved = data;
                }
                return { status: "ok", data };
            } catch (err) {
                if (prefetchedPreview === entry) prefetchedPreview = null;
                return {
                    status: "error",
                    error: err instanceof Error ? err : new Error(String(err)),
                };
            }
        })();

        return entry.promise;
    }

    function applyLoadedStep4PreviewData(data, basePayload) {
        const displayData = moveExistingNfoToJunk(data || {});
        applyResultGroupState("renames", "Umbenennungen", displayData.renames);
        applyResultGroupState("subs", "Untertitel & Extras", displayData.subs);
        applyResultGroupState("junk", "Junk-Dateien", displayData.junk);

        renderPreviewData(
            {
                similarBox: similarExistingBox,
                similarText: similarExistingText,
                dest: destEl,
                listRenames,
                listSubs,
                listJunk,
            },
            displayData,
            {
                idPrefix: "mw-wizard-similar",
                onLog: logFn,
                isItemChecked: isPreviewItemChecked,
            }
        );
        renderExistingNfoNote(displayData.movedNfoCount);

        snapshotPreviewCheckboxState();
        currentPreviewPayload = basePayload;
        hasValidPreview = true;
        if (queueActive && queueCurrentError === "Vorschau fehlgeschlagen") {
            queueCurrentError = "";
            renderQueueHeader();
        }
        updateExecuteButtonState();
        lastPreviewVideoFiles = extractVideoFiles(displayData.renames);
        refreshSizeEstimate();

        return data;
    }

    async function loadStep4Preview({ force = false } = {}) {
        snapshotPreviewCheckboxState();
        const reqSeq = ++previewRequestSeq;
        const reqSession = sessionSeq;
        hideError();
        const basePayload = buildMovieBasePayload();
        const previewKey = computePreviewCacheKey(basePayload);
        const reqBody = buildPreviewRequestPayload(basePayload);

        let matchedPrefetch = null;
        if (force) {
            prefetchedPreview = null;
        } else if (
            prefetchedPreview &&
            prefetchedPreview.session === reqSession &&
            prefetchedPreview.key === previewKey
        ) {
            matchedPrefetch = prefetchedPreview;
            prefetchedPreview = null;
        } else if (prefetchedPreview) {
            prefetchedPreview = null;
        }

        hasValidPreview = false;
        currentPreviewPayload = null;
        resetSizeEstimate();

        if (matchedPrefetch && matchedPrefetch.resolved) {
            try {
                return applyLoadedStep4PreviewData(matchedPrefetch.resolved, basePayload);
            } catch (err) {
                if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;
                hasValidPreview = false;
                currentPreviewPayload = null;
                updateExecuteButtonState();
                const msg = err && err.message ? err.message : String(err);
                if (destEl) destEl.textContent = "Vorschau konnte nicht geladen werden.";
                if (listRenames) listRenames.innerHTML = "";
                if (queueActive && !queueCurrentError) {
                    queueCurrentError = "Vorschau fehlgeschlagen";
                    if (queueItems[queueIndex]) queueItems[queueIndex].hadError = true;
                    renderQueueHeader();
                }
                showError(`Vorschau fehlgeschlagen: ${msg}`, () => loadStep4Preview({ force: true }));
                if (logFn) {
                    try {
                        logFn(`[System]: Vorschau fehlgeschlagen: ${msg}`);
                    } catch (_) {}
                }
                return null;
            }
        }

        updateExecuteButtonState();

        if (similarExistingBox && similarExistingBox.classList) {
            similarExistingBox.classList.add("hidden");
        }
        if (similarExistingText) {
            similarExistingText.innerHTML = "";
        }
        if (destEl) {
            destEl.textContent = "Wird berechnet...";
        }
        if (listRenames) {
            listRenames.innerHTML = `<div class="mw-wizard-result-empty">Analysiere Ordner und Metadaten...</div>`;
        }
        if (listSubs) listSubs.innerHTML = "";
        if (listJunk) listJunk.innerHTML = "";

        if (!fetchFn) return null;

        try {
            if (matchedPrefetch && matchedPrefetch.promise) {
                const outcome = await matchedPrefetch.promise;
                if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;
                if (outcome && outcome.status === "ok") {
                    return applyLoadedStep4PreviewData(outcome.data, basePayload);
                }
                if (outcome && outcome.status === "error") {
                    throw outcome.error || new Error("Vorschau fehlgeschlagen");
                }
            }

            const res = await fetchFn("/api/preview_process", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(reqBody),
            });
            if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;

            if (!res || !res.ok) {
                let errorMsg = `HTTP ${res ? res.status : "Fehler"}`;
                if (res && typeof res.json === "function") {
                    try {
                        const errData = await res.json();
                        if (errData && (errData.error || errData.message)) {
                            errorMsg = errData.error || errData.message;
                        }
                    } catch (_) {}
                }
                throw new Error(errorMsg);
            }

            const data = await res.json();
            if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;
            if (data && data.error) {
                throw new Error(data.error);
            }

            return applyLoadedStep4PreviewData(data, basePayload);
        } catch (err) {
            if (reqSeq !== previewRequestSeq || reqSession !== sessionSeq || currentStep !== 4) return null;
            hasValidPreview = false;
            currentPreviewPayload = null;
            updateExecuteButtonState();
            const msg = err && err.message ? err.message : String(err);
            if (destEl) destEl.textContent = "Vorschau konnte nicht geladen werden.";
            if (listRenames) listRenames.innerHTML = "";
            if (queueActive && !queueCurrentError) {
                queueCurrentError = "Vorschau fehlgeschlagen";
                if (queueItems[queueIndex]) queueItems[queueIndex].hadError = true;
                renderQueueHeader();
            }
            showError(`Vorschau fehlgeschlagen: ${msg}`, () => loadStep4Preview({ force: true }));
            if (logFn) {
                try {
                    logFn(`[System]: Vorschau fehlgeschlagen: ${msg}`);
                } catch (_) {}
            }
            return null;
        }
    }

    async function executeStep4Process() {
        if (isExecutingProcess) return null;
        if (currentStep !== 4 || !hasValidPreview || !currentPreviewPayload) return null;
        if (executeBtn && executeBtn.disabled) return null;
        if (!fetchFn) return null;

        hideError();
        const procSession = sessionSeq;
        const sessionSuccessCb = onProcessSuccessCallback;
        isExecutingProcess = true;
        if (executeBtn) {
            executeBtn.disabled = true;
            executeBtn.textContent = "wird gestartet…";
        }
        if (queueSkipBtn) {
            queueSkipBtn.disabled = true;
        }

        const finalPayload = buildProcessPayload();

        try {
            const res = await fetchFn("/api/process", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(finalPayload),
            });

            if (res && res.ok) {
                isExecutingProcess = false;
                if (procSession === sessionSeq) {
                    if (queueActive && queueItems[queueIndex]) {
                        queueItems[queueIndex].status = "queued";
                    }
                    if (queueActive && queueIndex < queueItems.length - 1) {
                        loadQueueItemAt(queueIndex + 1, { autoSearch: true });
                    } else {
                        updateExecuteButtonState();
                        close({ force: true });
                    }
                    if (typeof sessionSuccessCb === "function") {
                        try {
                            sessionSuccessCb(finalPayload);
                        } catch (cbErr) {
                            if (logFn) {
                                try { logFn(`[System]: Nachbereitung nach Prozessstart fehlgeschlagen: ${cbErr && cbErr.message ? cbErr.message : cbErr}`); } catch (_) {}
                            }
                        }
                    }
                } else {
                    updateExecuteButtonState();
                }
                return finalPayload;
            }

            let errorMsg = `HTTP ${res ? res.status : "Fehler"}`;
            if (res && typeof res.json === "function") {
                try {
                    const errData = await res.json();
                    if (errData && (errData.error || errData.message)) {
                        errorMsg = errData.error || errData.message;
                    }
                } catch (_) {}
            }
            isExecutingProcess = false;
            updateExecuteButtonState();
            if (procSession === sessionSeq) {
                showError(`Fehler beim Starten des Prozesses: ${errorMsg}`, () => executeStep4Process());
                if (logFn) {
                    try {
                        logFn(`[System] Fehler beim Starten des Prozesses: ${errorMsg}`);
                    } catch (_) {}
                }
            }
            return null;
        } catch (err) {
            isExecutingProcess = false;
            updateExecuteButtonState();
            if (procSession === sessionSeq) {
                const msg = err && err.message ? err.message : String(err);
                showError(`Fehler beim Starten des Prozesses: ${msg}`, () => executeStep4Process());
                if (logFn) {
                    try {
                        logFn(`[System] Fehler: ${msg}`);
                    } catch (_) {}
                }
            }
            return null;
        }
    }

    function normalizeArtworkRole(roleOrTab) {
        const val = String(roleOrTab || "poster").trim().toLowerCase();
        if (val === "fanart" || val === "backdrop" || val === "backdrops") return "backdrop";
        if (val === "logo" || val === "logos") return "logo";
        return "poster";
    }

    function artworkRoleLabel(role) {
        const norm = normalizeArtworkRole(role);
        if (norm === "backdrop") return "Hintergrundbild";
        if (norm === "logo") return "Logo";
        return "Poster";
    }

    function getArtworkRolePanel(role) {
        const norm = normalizeArtworkRole(role);
        if (norm === "backdrop") return fanartPanel;
        if (norm === "logo") return logoPanel;
        return posterPanel;
    }

    function updateArtworkToolbarState() {
        const activeRole = normalizeArtworkRole(activeArtworkTab);
        const st = artworkState[activeRole];
        const isNone = Boolean(st && st.mode === "none");
        if (artworkDeselectBtn) {
            if (artworkDeselectBtn.classList) artworkDeselectBtn.classList.toggle("active", isNone);
            if (typeof artworkDeselectBtn.setAttribute === "function") {
                artworkDeselectBtn.setAttribute("aria-pressed", isNone ? "true" : "false");
            }
        }
        if (artworkRescanBtn) {
            const showRescan = Boolean(
                isBaseDokuArtworkContext() &&
                !artworkOverrideTmdbId &&
                !artworkOverrideQuery &&
                String(currentProjectName || "").trim()
            );
            if (artworkRescanBtn.classList) {
                artworkRescanBtn.classList.toggle("hidden", !showRescan);
            }
            artworkRescanBtn.disabled = Boolean(artworkLoading);
        }
    }

    function updateArtworkSourceBar() {
        const activeRole = normalizeArtworkRole(activeArtworkTab);
        const activeUploadError = artworkState[activeRole] && artworkState[activeRole].uploadError;
        const baseDoku = isBaseDokuArtworkContext();
        const hasManualTmdbOverride = Boolean(artworkOverrideTmdbId || artworkOverrideQuery);
        const inDokuDisplayMode = artworkSourceMode === "doku" || (baseDoku && !hasManualTmdbOverride && !artworkResolvedTmdbId);

        if (artworkSearchInputEl) {
            const expectedPlaceholder = baseDoku
                ? "Optional auf TMDb suchen…"
                : "Anderen Filmtitel für TMDb-Bilder suchen...";
            artworkSearchInputEl.placeholder = expectedPlaceholder;
            if (typeof artworkSearchInputEl.setAttribute === "function") {
                artworkSearchInputEl.setAttribute("placeholder", expectedPlaceholder);
            }
        }
        if (artworkLocalResetBtn && artworkLocalResetBtn.classList) {
            const showLocalReset = Boolean(baseDoku && hasManualTmdbOverride);
            artworkLocalResetBtn.classList.toggle("hidden", !showLocalReset);
        }
        if (artworkTmdbAttributionEl && artworkTmdbAttributionEl.classList) {
            const hideAttribution = Boolean(
                !hasManualTmdbOverride &&
                !artworkResolvedTmdbId &&
                (artworkSourceMode === "doku" || baseDoku)
            );
            artworkTmdbAttributionEl.classList.toggle("hidden", hideAttribution);
        }

        if (artworkSourceInfo) {
            if (artworkLoading) {
                artworkSourceInfo.textContent = inDokuDisplayMode
                    ? "Sender- & Video-Bilder werden geladen…"
                    : "TMDb-Bildkandidaten werden geladen…";
            } else if (activeUploadError) {
                artworkSourceInfo.textContent = activeUploadError;
            } else if (artworkLoadError) {
                artworkSourceInfo.textContent = inDokuDisplayMode
                    ? `Bildabruf fehlgeschlagen: ${artworkLoadError}`
                    : `TMDb-Bildabruf fehlgeschlagen: ${artworkLoadError}`;
            } else if (artworkSourceMode === "doku" && !artworkResolvedTmdbId) {
                const label = artworkSourceLabel || "Sender & Video-Szenen";
                artworkSourceInfo.textContent = `Bildquelle: ${label}`;
            } else if (artworkResolvedTmdbId) {
                const titleInfo = artworkResolvedTitle ? `${artworkResolvedTitle} · ` : "";
                artworkSourceInfo.textContent = `TMDb-Bildquelle: ${titleInfo}#${artworkResolvedTmdbId}`;
            } else if (artworkCandidatesLoadedKey) {
                artworkSourceInfo.textContent = inDokuDisplayMode
                    ? "Keine Sender- oder Videobilder gefunden."
                    : "Kein passender TMDb-Eintrag für automatische Bildkandidaten gefunden.";
            } else {
                artworkSourceInfo.textContent = baseDoku
                    ? "Bildquelle: Sender & Video-Szenen"
                    : "TMDb-Bildquelle (Poster, Hintergrundbild, Logo)";
            }
        }
        if (artworkMatchSelect) {
            artworkMatchSelect.innerHTML = "";
            if (Array.isArray(artworkMatches) && artworkMatches.length > 1) {
                for (const m of artworkMatches) {
                    const mId = String((m && (m.id ?? m.tmdb_id)) || "").trim();
                    if (!mId) continue;
                    const opt = mkEl(doc, "option", {
                        text: String(m.name || m.title || `TMDb #${mId}`),
                        attrs: { value: mId },
                    });
                    opt.value = mId;
                    if (mId === artworkResolvedTmdbId) {
                        opt.selected = true;
                        opt.setAttribute("selected", "selected");
                    }
                    artworkMatchSelect.appendChild(opt);
                }
                if (artworkResolvedTmdbId) artworkMatchSelect.value = artworkResolvedTmdbId;
                artworkMatchSelect.classList.remove("hidden");
            } else {
                artworkMatchSelect.classList.add("hidden");
            }
        }
    }

    function renderArtworkRolePanel(role) {
        const normRole = normalizeArtworkRole(role);
        const panel = getArtworkRolePanel(normRole);
        if (!panel) return;
        const st = artworkState[normRole];
        if (!st) return;

        if (artworkLoading) {
            panel.classList.remove("mw-wizard-artwork-placeholder");
            panel.innerHTML = "";
            const loadingGrid = mkEl(doc, "div", {
                cls: `mw-wizard-artwork-grid mw-wizard-artwork-grid-${normRole}`,
                attrs: { "data-artwork-role": normRole, "aria-busy": "true" },
            });
            for (let i = 0; i < 3; i++) {
                loadingGrid.appendChild(mkEl(doc, "div", {
                    cls: "mw-wizard-artwork-tile loading",
                    attrs: { "data-artwork-role": normRole },
                }, [
                    mkEl(doc, "div", { cls: "mw-wizard-artwork-skeleton" }),
                ]));
            }
            panel.appendChild(loadingGrid);
            return;
        }

        const uploadErrorEl = st.uploadError
            ? mkEl(doc, "div", {
                  cls: "mw-wizard-artwork-tile error mw-wizard-artwork-upload-error",
                  attrs: { "data-artwork-role": normRole, "data-artwork-upload-error": "true" },
                  text: st.uploadError,
              })
            : null;

        if (artworkLoadError && !st.customUpload && (!Array.isArray(st.candidates) || st.candidates.length === 0)) {
            panel.classList.remove("mw-wizard-artwork-placeholder");
            panel.innerHTML = "";
            if (uploadErrorEl) panel.appendChild(uploadErrorEl);
            const retryTileBtn = mkEl(doc, "button", {
                cls: "btn btn-secondary btn-sm mw-wizard-artwork-retry-btn",
                type: "button",
                text: "Erneut versuchen",
                attrs: { "data-artwork-role": normRole },
            });
            retryTileBtn.addEventListener("click", () => {
                loadArtworkCandidates({ force: true });
            });
            const errTile = mkEl(doc, "div", {
                cls: "mw-wizard-artwork-tile error",
                attrs: { "data-artwork-role": normRole, "data-artwork-error": "true" },
            }, [
                mkEl(doc, "div", {
                    cls: "mw-wizard-artwork-error-text",
                    text: `${artworkRoleLabel(normRole)}-Kandidaten konnten nicht geladen werden (${artworkLoadError}).`,
                }),
                retryTileBtn,
            ]);
            panel.appendChild(errTile);
            return;
        }

        const hasCandidates = Array.isArray(st.candidates) && st.candidates.length > 0;
        if (!st.customUpload && !hasCandidates) {
            panel.innerHTML = "";
            if (uploadErrorEl) {
                panel.classList.remove("mw-wizard-artwork-placeholder");
                panel.appendChild(uploadErrorEl);
            }
            if (artworkCandidatesLoadedKey) {
                panel.classList.remove("mw-wizard-artwork-placeholder");
                const emptyText = artworkSourceMode === "doku"
                    ? `Kein ${artworkRoleLabel(normRole)} in Sender- oder Videodaten verfügbar.`
                    : `Kein ${artworkRoleLabel(normRole)} bei TMDb verfügbar.`;
                const emptyGrid = mkEl(doc, "div", {
                    cls: `mw-wizard-artwork-grid mw-wizard-artwork-grid-${normRole}`,
                    attrs: { "data-artwork-role": normRole },
                }, [
                    mkEl(doc, "div", {
                        cls: "mw-wizard-artwork-tile empty",
                        attrs: { "data-artwork-role": normRole },
                        text: emptyText,
                    }),
                ]);
                panel.appendChild(emptyGrid);
            } else if (!uploadErrorEl) {
                panel.classList.add("mw-wizard-artwork-placeholder");
                panel.textContent = (isBaseDokuArtworkContext() && !artworkOverrideTmdbId && !artworkOverrideQuery)
                    ? `Sender- & Video-${artworkRoleLabel(normRole)} werden beim Öffnen geladen. Dieser Schritt kann übersprungen werden.`
                    : `Automatischer ${artworkRoleLabel(normRole)}-Download (TMDb) ist aktiv. Dieser Schritt kann übersprungen werden.`;
            }
            return;
        }

        panel.classList.remove("mw-wizard-artwork-placeholder");
        panel.innerHTML = "";
        if (uploadErrorEl) {
            panel.appendChild(uploadErrorEl);
        }
        const grid = mkEl(doc, "div", {
            cls: `mw-wizard-artwork-grid mw-wizard-artwork-grid-${normRole}`,
            attrs: { "data-artwork-role": normRole },
        });

        if (st.customUpload && st.customUpload.dataUrl) {
            let isUploadSelected = false;
            let uploadCheckText = "✓";
            if (normRole === "backdrop") {
                const uploadIdx = Array.isArray(st.selectedItems)
                    ? st.selectedItems.findIndex((it) => it.mode === "upload" && it.dataUrl === st.customUpload.dataUrl)
                    : -1;
                isUploadSelected = uploadIdx >= 0;
                if (isUploadSelected && st.selectedItems.length >= 2) {
                    uploadCheckText = `✓ ${uploadIdx + 1}`;
                }
            } else {
                isUploadSelected = st.mode === "upload" && st.selectedDataUrl === st.customUpload.dataUrl;
            }
            const uploadImg = mkEl(doc, "img", {
                cls: "mw-wizard-artwork-image",
                attrs: {
                    src: st.customUpload.dataUrl,
                    alt: st.customUpload.fileName || `Eigenes ${artworkRoleLabel(normRole)}`,
                },
            });
            const uploadTile = mkEl(doc, "button", {
                cls: `mw-wizard-artwork-tile mw-wizard-artwork-tile-upload${isUploadSelected ? " selected" : ""}`,
                type: "button",
                attrs: {
                    "aria-pressed": isUploadSelected ? "true" : "false",
                    "data-artwork-role": normRole,
                    "data-artwork-source": "upload",
                },
            }, [
                uploadImg,
                mkEl(doc, "span", { cls: "mw-wizard-artwork-check", text: uploadCheckText, attrs: { "aria-hidden": "true" } }),
                mkEl(doc, "span", {
                    cls: "mw-wizard-artwork-meta",
                    text: st.customUpload.fileName ? `Eigenes Bild · ${st.customUpload.fileName}` : "Eigenes Bild",
                }),
            ]);
            uploadTile.addEventListener("click", () => {
                artworkSkipped = false;
                st.uploadError = "";
                if (normRole === "backdrop") {
                    const existingIdx = Array.isArray(st.selectedItems)
                        ? st.selectedItems.findIndex((it) => it.mode === "upload")
                        : -1;
                    if (existingIdx >= 0) {
                        st.selectedItems.splice(existingIdx, 1);
                    } else {
                        if (st.selectedItems.length >= MAX_BACKDROP_SELECTION) {
                            setArtworkUploadError("backdrop", `Maximal ${MAX_BACKDROP_SELECTION} Hintergrundbilder auswählbar.`);
                            return;
                        }
                        st.selectedItems.push({
                            mode: "upload",
                            dataUrl: st.customUpload.dataUrl,
                            fileName: st.customUpload.fileName,
                        });
                    }
                    st.explicit = true;
                    syncBackdropStateFromItems(st);
                } else {
                    if (st.mode === "upload" && st.selectedDataUrl === st.customUpload.dataUrl) {
                        st.mode = "none";
                        st.selectedStagedId = "";
                        st.selectedDataUrl = "";
                        st.selectedUrl = "";
                        st.selectedThumbUrl = "";
                        st.selectedItems = [];
                    } else {
                        st.mode = "upload";
                        st.selectedStagedId = "";
                        st.selectedDataUrl = st.customUpload.dataUrl;
                        st.selectedUrl = "";
                        st.selectedThumbUrl = "";
                        st.selectedItems = [{
                            mode: "upload",
                            dataUrl: st.customUpload.dataUrl,
                            fileName: st.customUpload.fileName,
                        }];
                    }
                    st.explicit = true;
                }
                renderArtworkRolePanel(normRole);
                updateArtworkToolbarState();
                updateArtworkSourceBar();
            });
            grid.appendChild(uploadTile);
        }

        if (hasCandidates) {
            st.candidates.forEach((cand, idx) => {
                const stagedId = getCandidateStagedId(cand);
                if (!cand || (!cand.url && !stagedId)) return;
                let isSelected = false;
                let checkText = "✓";
                if (normRole === "backdrop") {
                    const selIdx = Array.isArray(st.selectedItems)
                        ? st.selectedItems.findIndex((it) => {
                              if (!it) return false;
                              if (stagedId) return it.mode === "staged" && it.id === stagedId;
                              return it.mode === "url" && it.url === cand.url;
                          })
                        : -1;
                    isSelected = selIdx >= 0;
                    if (isSelected && st.selectedItems.length >= 2) {
                        checkText = `✓ ${selIdx + 1}`;
                    }
                } else {
                    isSelected = stagedId
                        ? (st.mode === "staged" && st.selectedStagedId === stagedId)
                        : (st.mode === "url" && st.selectedUrl === cand.url);
                }
                const badgeText = typeof cand.badge === "string" ? cand.badge.trim() : "";
                const rawLang = String(cand.lang ?? cand.iso_639_1 ?? "").trim();
                const langLabel = rawLang ? rawLang.toUpperCase() : "Neutral";
                const dimLabel = cand.width && cand.height ? `${cand.width}×${cand.height}` : "";
                const metaText = badgeText || [langLabel, dimLabel].filter(Boolean).join(" · ");
                const tileAttrs = {
                    "aria-pressed": isSelected ? "true" : "false",
                    "data-artwork-role": normRole,
                    "data-artwork-url": String(cand.url || ""),
                    "data-artwork-index": String(idx),
                };
                if (stagedId) {
                    tileAttrs["data-artwork-staged-id"] = stagedId;
                }
                if (cand.source) {
                    tileAttrs["data-artwork-source"] = String(cand.source);
                }
                if (badgeText) {
                    tileAttrs["aria-label"] = `${artworkRoleLabel(normRole)} ${idx + 1}: ${badgeText}`;
                }
                const tile = mkEl(doc, "button", {
                    cls: `mw-wizard-artwork-tile${isSelected ? " selected" : ""}`,
                    type: "button",
                    attrs: tileAttrs,
                });
                const imgSrc = String(cand.thumb_url || cand.preview_url || cand.url || "");
                const img = mkEl(doc, "img", {
                    cls: "mw-wizard-artwork-image",
                    attrs: {
                        src: imgSrc,
                        alt: badgeText ? `${artworkRoleLabel(normRole)} ${idx + 1}: ${badgeText}` : `${artworkRoleLabel(normRole)} ${idx + 1}`,
                        loading: "lazy",
                    },
                });
                const imgRetryBtn = mkEl(doc, "button", {
                    cls: "btn btn-secondary btn-sm mw-wizard-artwork-img-retry-btn",
                    type: "button",
                    text: "Erneut laden",
                });
                const brokenBox = mkEl(doc, "div", { cls: "mw-wizard-artwork-broken hidden" }, [
                    mkEl(doc, "span", { cls: "mw-wizard-artwork-broken-text", text: "Bild nicht geladen" }),
                    imgRetryBtn,
                ]);
                img.addEventListener("error", () => {
                    tile.classList.add("error");
                    img.classList.add("hidden");
                    brokenBox.classList.remove("hidden");
                });
                imgRetryBtn.addEventListener("click", (e) => {
                    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                    if (e && typeof e.preventDefault === "function") e.preventDefault();
                    tile.classList.remove("error");
                    brokenBox.classList.add("hidden");
                    img.classList.remove("hidden");
                    const sep = imgSrc.includes("?") ? "&" : "?";
                    const nextSrc = `${imgSrc}${sep}retry=${Date.now()}`;
                    img.setAttribute("src", nextSrc);
                    img.src = nextSrc;
                });

                const checkEl = mkEl(doc, "span", { cls: "mw-wizard-artwork-check", text: checkText, attrs: { "aria-hidden": "true" } });
                const sourceKey = String(cand.source || "").toLowerCase();
                const isPrimarySource = Boolean(
                    badgeText && (
                        sourceKey.startsWith("broadcaster_") ||
                        sourceKey.startsWith("local_cover_") ||
                        sourceKey === "poster_card_broadcaster"
                    )
                );
                const metaEl = isPrimarySource
                    ? mkEl(doc, "span", { cls: "mw-wizard-artwork-meta" }, [
                          mkEl(doc, "span", { cls: "mw-wizard-artwork-dot", attrs: { "aria-hidden": "true" } }),
                          mkEl(doc, "span", { text: metaText }),
                      ])
                    : mkEl(doc, "span", { cls: "mw-wizard-artwork-meta", text: metaText });

                tile.appendChild(img);
                tile.appendChild(checkEl);
                tile.appendChild(brokenBox);
                tile.appendChild(metaEl);

                tile.addEventListener("click", () => {
                    selectArtworkCandidate(normRole, idx);
                });
                grid.appendChild(tile);
            });
        }

        panel.appendChild(grid);
    }

    function renderAllArtworkPanels() {
        updateArtworkSourceBar();
        for (const role of ARTWORK_ROLES) {
            renderArtworkRolePanel(role);
        }
        updateArtworkToolbarState();
    }

    function resetArtworkState() {
        abortActiveArtwork();
        artworkRequestSeq += 1;
        artworkSessionSeq += 1;
        uploadSeqByRole.poster += 1;
        uploadSeqByRole.backdrop += 1;
        uploadSeqByRole.logo += 1;
        artworkCandidatesLoadedKey = "";
        artworkResolvedTmdbId = "";
        artworkResolvedTitle = "";
        artworkMatches = [];
        artworkOverrideTmdbId = "";
        artworkOverrideQuery = "";
        artworkSourceMode = isBaseDokuArtworkContext() ? "doku" : "tmdb";
        artworkSourceLabel = "";
        artworkSceneOffset = 0;
        artworkHasVideoScenes = false;
        artworkRecommendedBackdropCount = 1;
        artworkLoading = false;
        artworkLoadError = "";
        artworkState = {
            poster: createInitialArtworkRoleState(),
            backdrop: createInitialArtworkRoleState(),
            logo: createInitialArtworkRoleState(),
        };
        if (artworkSearchInputEl) artworkSearchInputEl.value = "";
        if (artworkUploadInputEl) artworkUploadInputEl.value = "";
        renderAllArtworkPanels();
    }

    function getArtworkState() {
        const snapshot = {};
        for (const role of ARTWORK_ROLES) {
            const st = artworkState[role];
            const itemsCopy = Array.isArray(st.selectedItems)
                ? st.selectedItems.map((it) => ({ ...it }))
                : [];
            snapshot[role] = {
                mode: st.mode,
                selectedStagedId: st.selectedStagedId,
                selectedUrl: st.selectedUrl,
                selectedThumbUrl: st.selectedThumbUrl,
                selectedDataUrl: st.selectedDataUrl,
                selectedCount: itemsCopy.length,
                selectedItems: itemsCopy,
                explicit: st.explicit,
                uploadError: st.uploadError,
                candidatesCount: Array.isArray(st.candidates) ? st.candidates.length : 0,
                hasCustomUpload: Boolean(st.customUpload && st.customUpload.dataUrl),
            };
        }
        return snapshot;
    }

    function setArtworkUploadError(role, message) {
        const normRole = normalizeArtworkRole(role || activeArtworkTab);
        const st = artworkState[normRole];
        if (!st) return;
        st.uploadError = String(message || "");
        if (logFn && st.uploadError) {
            try { logFn(`[System]: ${st.uploadError}`); } catch (_) {}
        }
        renderArtworkRolePanel(normRole);
        updateArtworkSourceBar();
    }

    function selectArtworkCandidate(role, indexOrUrl) {
        const normRole = normalizeArtworkRole(role || activeArtworkTab);
        const st = artworkState[normRole];
        if (!st || !Array.isArray(st.candidates)) return getArtworkState();

        let cand = null;
        if (typeof indexOrUrl === "number" || /^\d+$/.test(String(indexOrUrl))) {
            const idx = Number(indexOrUrl);
            if (idx >= 0 && idx < st.candidates.length) {
                cand = st.candidates[idx];
            }
        }
        if (!cand && indexOrUrl) {
            const targetVal = String(indexOrUrl);
            cand = st.candidates.find((c) => {
                if (!c) return false;
                const sid = getCandidateStagedId(c);
                return (
                    c.url === targetVal ||
                    c.thumb_url === targetVal ||
                    c.preview_url === targetVal ||
                    (sid && sid === targetVal) ||
                    (c.id && String(c.id) === targetVal)
                );
            }) || null;
        }
        const item = buildCandidateSelectionItem(cand);
        if (!item) return getArtworkState();

        artworkSkipped = false;
        st.uploadError = "";
        if (normRole === "backdrop") {
            const existingIdx = Array.isArray(st.selectedItems)
                ? st.selectedItems.findIndex((it) => {
                      if (!it) return false;
                      if (item.mode === "staged") return it.mode === "staged" && it.id === item.id;
                      return it.mode === "url" && it.url === item.url;
                  })
                : -1;
            if (existingIdx >= 0) {
                st.selectedItems.splice(existingIdx, 1);
            } else {
                if (st.selectedItems.length >= MAX_BACKDROP_SELECTION) {
                    setArtworkUploadError("backdrop", `Maximal ${MAX_BACKDROP_SELECTION} Hintergrundbilder auswählbar.`);
                    return getArtworkState();
                }
                st.selectedItems.push(item);
            }
            st.explicit = true;
            syncBackdropStateFromItems(st);
        } else {
            const isSameSelected = item.mode === "staged"
                ? (st.mode === "staged" && st.selectedStagedId === item.id)
                : (st.mode === "url" && st.selectedUrl === item.url);
            if (isSameSelected) {
                st.mode = "none";
                st.selectedStagedId = "";
                st.selectedUrl = "";
                st.selectedThumbUrl = "";
                st.selectedDataUrl = "";
                st.selectedItems = [];
            } else {
                st.mode = item.mode;
                st.selectedStagedId = item.mode === "staged" ? item.id : "";
                st.selectedUrl = item.url;
                st.selectedThumbUrl = item.thumbUrl;
                st.selectedDataUrl = "";
                st.selectedItems = [item];
            }
            st.explicit = true;
        }
        renderArtworkRolePanel(normRole);
        updateArtworkToolbarState();
        updateArtworkSourceBar();
        return getArtworkState();
    }

    function deselectArtworkRole(role) {
        const normRole = normalizeArtworkRole(role || activeArtworkTab);
        const st = artworkState[normRole];
        if (!st) return getArtworkState();
        artworkSkipped = false;
        st.uploadError = "";
        st.selectedItems = [];
        st.mode = "none";
        st.selectedStagedId = "";
        st.selectedUrl = "";
        st.selectedThumbUrl = "";
        st.selectedDataUrl = "";
        st.explicit = true;
        renderArtworkRolePanel(normRole);
        updateArtworkToolbarState();
        updateArtworkSourceBar();
        return getArtworkState();
    }

    function setCustomArtworkUpload(role, dataUrl, fileName = "upload.png") {
        const normRole = normalizeArtworkRole(role || activeArtworkTab);
        const st = artworkState[normRole];
        if (!st) return false;
        const rawDataUrl = String(dataUrl || "").trim();
        const headerMatch = rawDataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([a-z0-9+/=\s]+)$/i);
        if (!headerMatch) {
            setArtworkUploadError(normRole, "Ungültiges Bildformat für den Artwork-Upload (erlaubt: JPG, PNG, WebP).");
            return false;
        }
        const b64Payload = headerMatch[2].replace(/\s+/g, "");
        const approxBytes = Math.floor((b64Payload.length * 3) / 4);
        if (approxBytes <= 0 || approxBytes > MAX_ARTWORK_UPLOAD_BYTES) {
            setArtworkUploadError(normRole, "Artwork-Upload abgelehnt (Datei leer oder größer als 15 MB).");
            return false;
        }

        const normalizedUpload = {
            dataUrl: `data:image/${headerMatch[1].toLowerCase()};base64,${b64Payload}`,
            fileName: String(fileName || "upload"),
        };

        if (normRole === "backdrop") {
            const existingUploadIdx = Array.isArray(st.selectedItems)
                ? st.selectedItems.findIndex((it) => it.mode === "upload")
                : -1;
            if (existingUploadIdx < 0 && st.selectedItems.length >= MAX_BACKDROP_SELECTION) {
                setArtworkUploadError("backdrop", `Maximal ${MAX_BACKDROP_SELECTION} Hintergrundbilder auswählbar.`);
                return false;
            }
            artworkSkipped = false;
            st.uploadError = "";
            st.customUpload = normalizedUpload;
            const uploadEntry = {
                mode: "upload",
                dataUrl: normalizedUpload.dataUrl,
                fileName: normalizedUpload.fileName,
            };
            if (existingUploadIdx >= 0) {
                st.selectedItems[existingUploadIdx] = uploadEntry;
            } else {
                st.selectedItems.push(uploadEntry);
            }
            st.explicit = true;
            syncBackdropStateFromItems(st);
        } else {
            artworkSkipped = false;
            st.uploadError = "";
            st.customUpload = normalizedUpload;
            st.mode = "upload";
            st.selectedStagedId = "";
            st.selectedDataUrl = normalizedUpload.dataUrl;
            st.selectedUrl = "";
            st.selectedThumbUrl = "";
            st.selectedItems = [{
                mode: "upload",
                dataUrl: normalizedUpload.dataUrl,
                fileName: normalizedUpload.fileName,
            }];
            st.explicit = true;
        }
        renderArtworkRolePanel(normRole);
        updateArtworkToolbarState();
        updateArtworkSourceBar();
        return true;
    }

    function resolveDefaultArtworkQuery() {
        const vals = nfoEditor.getValues();
        let defaultTmdbId = "";
        if (artworkOverrideTmdbId && /^\d+$/.test(artworkOverrideTmdbId)) {
            defaultTmdbId = artworkOverrideTmdbId;
        } else {
            defaultTmdbId = getStep12TmdbId();
        }
        const query = artworkOverrideQuery || String(vals.title || (selectedMovie ? selectedMovie.name : "") || "").trim();
        const year = String(vals.year || "").trim();
        return { tmdbId: defaultTmdbId, query, year };
    }

    async function loadArtworkCandidates(opts = {}) {
        const defaults = resolveDefaultArtworkQuery();
        const resolvedTmdbId = opts.tmdbId !== undefined ? String(opts.tmdbId || "").trim() : defaults.tmdbId;
        const resolvedQuery = opts.query !== undefined ? String(opts.query || "").trim() : defaults.query;
        const resolvedYear = opts.year !== undefined ? String(opts.year || "").trim() : defaults.year;
        const markExplicit = Boolean(opts.markExplicit);
        const resetSelection = Boolean(opts.resetSelection);

        const baseDoku = isBaseDokuArtworkContext();
        const useDokuMode = opts.sourceMode === "doku"
            ? true
            : (opts.sourceMode === "tmdb"
                ? false
                : Boolean(!resolvedTmdbId && !artworkOverrideTmdbId && !artworkOverrideQuery && baseDoku));

        const prov = String((selectedMovie && selectedMovie.provider) || "").trim().toLowerCase();
        const mid = String((selectedMovie && selectedMovie.id) || "").trim();
        const project = String(currentProjectName || "").trim();
        const offset = ((Number(opts.sceneOffset !== undefined ? opts.sceneOffset : artworkSceneOffset) || 0) % 5 + 5) % 5;

        const targetKey = useDokuMode
            ? `doku:${currentMediaType}|p:${prov}|id:${mid}|proj:${project}|off:${offset}|q:${resolvedQuery}|y:${resolvedYear}`
            : (resolvedTmdbId ? `tmdb:${resolvedTmdbId}` : `q:${resolvedQuery}|y:${resolvedYear}`);

        if (!opts.force && artworkCandidatesLoadedKey === targetKey && !artworkLoadError && !artworkLoading) {
            renderAllArtworkPanels();
            return null;
        }
        if (!fetchFn) {
            renderAllArtworkPanels();
            return null;
        }
        if (!useDokuMode && !resolvedTmdbId && !resolvedQuery) {
            renderAllArtworkPanels();
            return null;
        }
        if (useDokuMode && !project && !mid && !resolvedQuery) {
            renderAllArtworkPanels();
            return null;
        }

        abortActiveArtwork();
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        activeArtworkAbortController = controller;

        const reqSeq = ++artworkRequestSeq;
        const reqSession = sessionSeq;
        artworkSourceMode = useDokuMode ? "doku" : "tmdb";
        if (useDokuMode) {
            artworkResolvedTmdbId = "";
            artworkResolvedTitle = "";
            artworkMatches = [];
        }
        artworkLoading = true;
        artworkLoadError = "";
        renderAllArtworkPanels();

        const params = new URLSearchParams();
        if (useDokuMode) {
            params.set("source_mode", "doku");
            params.set("media_type", currentMediaType || "doku");
            if (prov) params.set("provider", prov);
            if (mid) params.set("movie_id", mid);
            if (project) params.set("project", project);
            params.set("scene_offset", String(offset));
            if (resolvedQuery) params.set("query", resolvedQuery);
            if (resolvedYear) params.set("year", resolvedYear);
        } else {
            if (resolvedTmdbId) params.set("tmdb_id", resolvedTmdbId);
            if (resolvedQuery) params.set("query", resolvedQuery);
            if (resolvedYear) params.set("year", resolvedYear);
        }
        const url = `/api/artwork/candidates?${params.toString()}`;

        try {
            const res = controller
                ? await fetchFn(url, { signal: controller.signal })
                : await fetchFn(url);
            if (reqSeq !== artworkRequestSeq || reqSession !== sessionSeq) return null;
            if (!res || !res.ok) {
                let errMsg = `HTTP ${res ? res.status : "Fehler"}`;
                if (res && typeof res.json === "function") {
                    try {
                        const errData = await res.json();
                        if (errData && (errData.error || errData.message)) {
                            errMsg = String(errData.error || errData.message);
                        }
                    } catch (_) {}
                }
                throw new Error(errMsg);
            }
            const data = await res.json();
            if (reqSeq !== artworkRequestSeq || reqSession !== sessionSeq) return null;
            if (data && (data.status === "error" || data.error)) {
                throw new Error(String(data.error || (useDokuMode ? "Bildabruf fehlgeschlagen" : "TMDb-Bildabruf fehlgeschlagen")));
            }

            artworkLoading = false;
            artworkLoadError = "";
            artworkCandidatesLoadedKey = targetKey;
            const respSourceMode = String((data && data.source_mode) || "").trim().toLowerCase();
            artworkSourceMode = respSourceMode === "doku" || (useDokuMode && !(data && data.tmdb_id)) ? "doku" : "tmdb";
            artworkSourceLabel = String((data && data.source_label) || "").trim();
            artworkHasVideoScenes = Boolean(data && data.has_video_scenes);
            if (data && data.scene_offset !== undefined && Number.isFinite(Number(data.scene_offset))) {
                artworkSceneOffset = ((Number(data.scene_offset) % 5) + 5) % 5;
            }
            artworkRecommendedBackdropCount = Math.max(
                1,
                Math.min(MAX_BACKDROP_SELECTION, Number((data && data.recommended_backdrop_count) || 1) || 1)
            );
            artworkResolvedTmdbId = String((data && data.tmdb_id) || (useDokuMode ? "" : resolvedTmdbId) || "");
            artworkResolvedTitle = String((data && (data.matched_title || data.resolved_title)) || (useDokuMode ? "" : resolvedQuery) || "");
            artworkMatches = (data && Array.isArray(data.matches)) ? data.matches : [];

            const candsFallback = (data && data.candidates && typeof data.candidates === "object") ? data.candidates : {};
            const roleLists = {
                poster: Array.isArray(data && data.posters)
                    ? data.posters
                    : (Array.isArray(candsFallback.poster) ? candsFallback.poster : []),
                backdrop: Array.isArray(data && data.backdrops)
                    ? data.backdrops
                    : (Array.isArray(candsFallback.backdrop) ? candsFallback.backdrop : []),
                logo: Array.isArray(data && data.logos)
                    ? data.logos
                    : (Array.isArray(candsFallback.logo) ? candsFallback.logo : []),
            };
            for (const role of ARTWORK_ROLES) {
                const list = roleLists[role] || [];
                const st = artworkState[role];
                st.candidates = list;

                let hasOrphanedStagedSelection = false;
                if (!resetSelection && st.explicit && st.mode !== "none" && st.mode !== "upload") {
                    const availableStagedIds = new Set(list.map(getCandidateStagedId).filter(Boolean));
                    if (role === "backdrop" && Array.isArray(st.selectedItems) && st.selectedItems.length > 0) {
                        const hadStaged = st.selectedItems.some((it) => it && it.mode === "staged");
                        if (hadStaged) {
                            const surviving = st.selectedItems.filter(
                                (it) => it && (it.mode !== "staged" || availableStagedIds.has(it.id))
                            );
                            if (surviving.length !== st.selectedItems.length) {
                                if (surviving.length > 0) {
                                    st.selectedItems = surviving;
                                    syncBackdropStateFromItems(st);
                                } else {
                                    hasOrphanedStagedSelection = true;
                                }
                            }
                        }
                    } else if (st.mode === "staged" && st.selectedStagedId && !availableStagedIds.has(st.selectedStagedId)) {
                        hasOrphanedStagedSelection = true;
                    }
                }

                if (resetSelection || !st.explicit || hasOrphanedStagedSelection) {
                    const validItems = list.map(buildCandidateSelectionItem).filter(Boolean);
                    if (validItems.length > 0) {
                        if (
                            role === "backdrop" &&
                            artworkSourceMode === "doku" &&
                            artworkRecommendedBackdropCount >= 2 &&
                            validItems.length >= 2
                        ) {
                            st.selectedItems = validItems.slice(0, 2);
                            st.explicit = Boolean(markExplicit);
                            syncBackdropStateFromItems(st);
                        } else {
                            const firstItem = validItems[0];
                            st.selectedItems = [firstItem];
                            st.mode = firstItem.mode;
                            st.selectedStagedId = firstItem.mode === "staged" ? firstItem.id : "";
                            st.selectedUrl = firstItem.url;
                            st.selectedThumbUrl = firstItem.thumbUrl;
                            st.selectedDataUrl = "";
                            st.explicit = Boolean(markExplicit);
                        }
                    } else if (st.customUpload) {
                        st.selectedItems = Array.isArray(st.selectedItems)
                            ? st.selectedItems.filter((it) => it && it.mode === "upload")
                            : [];
                        if (role === "backdrop") {
                            syncBackdropStateFromItems(st);
                        } else if (st.selectedItems.length > 0) {
                            st.mode = "upload";
                            st.selectedDataUrl = String(st.selectedItems[0].dataUrl || "");
                            st.selectedStagedId = "";
                            st.selectedUrl = "";
                            st.selectedThumbUrl = "";
                        } else {
                            st.mode = st.explicit ? "none" : "auto";
                            st.selectedStagedId = "";
                            st.selectedUrl = "";
                            st.selectedThumbUrl = "";
                            st.selectedDataUrl = "";
                        }
                    } else {
                        st.selectedItems = [];
                        st.mode = "auto";
                        st.selectedStagedId = "";
                        st.selectedUrl = "";
                        st.selectedThumbUrl = "";
                        st.selectedDataUrl = "";
                        st.explicit = false;
                    }
                }
            }
            renderAllArtworkPanels();
            return data;
        } catch (err) {
            if (
                (err && err.name === "AbortError") ||
                (controller && controller.signal && controller.signal.aborted) ||
                reqSeq !== artworkRequestSeq ||
                reqSession !== sessionSeq
            ) {
                return null;
            }
            artworkLoading = false;
            artworkLoadError = err && err.message ? String(err.message) : String(err || (useDokuMode ? "Bildabruf fehlgeschlagen" : "TMDb nicht erreichbar"));
            renderAllArtworkPanels();
            return null;
        } finally {
            if (activeArtworkAbortController === controller) {
                activeArtworkAbortController = null;
            }
        }
    }

    function ensureArtworkCandidatesForStep3() {
        const defaults = resolveDefaultArtworkQuery();
        const useDokuMode = !defaults.tmdbId && !artworkOverrideTmdbId && !artworkOverrideQuery && isBaseDokuArtworkContext();
        if (useDokuMode) {
            if (artworkSearchInputEl && !artworkOverrideTmdbId && !artworkOverrideQuery) {
                const autoPrefilled = defaults.query || defaults.tmdbId || "";
                if (artworkSearchInputEl.value === autoPrefilled) {
                    artworkSearchInputEl.value = "";
                }
            }
            loadArtworkCandidates({
                sourceMode: "doku",
                tmdbId: "",
                query: defaults.query,
                year: defaults.year,
                markExplicit: false,
                resetSelection: false,
            });
            return;
        }
        if (artworkSearchInputEl && !artworkSearchInputEl.value) {
            artworkSearchInputEl.value = defaults.query || defaults.tmdbId || "";
        }
        loadArtworkCandidates({
            sourceMode: "tmdb",
            tmdbId: defaults.tmdbId,
            query: defaults.query,
            year: defaults.year,
            markExplicit: false,
            resetSelection: false,
        });
    }

    function triggerManualArtworkSearch() {
        const rawInput = artworkSearchInputEl ? String(artworkSearchInputEl.value || "").trim() : "";
        if (!rawInput) return null;
        const year = String(nfoEditor.getValues().year || "").trim();
        if (/^\d+$/.test(rawInput)) {
            artworkOverrideTmdbId = rawInput;
            artworkOverrideQuery = "";
            return loadArtworkCandidates({
                sourceMode: "tmdb",
                tmdbId: rawInput,
                query: "",
                year: "",
                markExplicit: true,
                resetSelection: true,
                force: true,
            });
        }
        artworkOverrideTmdbId = "";
        artworkOverrideQuery = rawInput;
        return loadArtworkCandidates({
            sourceMode: "tmdb",
            tmdbId: "",
            query: rawInput,
            year,
            markExplicit: true,
            resetSelection: true,
            force: true,
        });
    }

    function resetToLocalDokuArtwork() {
        artworkOverrideTmdbId = "";
        artworkOverrideQuery = "";
        if (artworkSearchInputEl) artworkSearchInputEl.value = "";
        return loadArtworkCandidates({
            sourceMode: "doku",
            tmdbId: "",
            markExplicit: false,
            resetSelection: true,
            force: true,
        });
    }

    function rescanVideoScenes() {
        if (artworkLoading) return null;
        artworkSceneOffset = (artworkSceneOffset + 1) % 5;
        return loadArtworkCandidates({
            sourceMode: "doku",
            sceneOffset: artworkSceneOffset,
            force: true,
        });
    }

    function goToStep(stepNumber) {
        const nextStepNum = Math.max(1, Math.min(4, Number(stepNumber) || 1));
        const wasStep2 = currentStep === 2;
        if (nextStepNum !== 2) {
            hideMetaPlotPopover({ resetFlags: true });
        }
        if (currentStep === 4 && nextStepNum !== 4) {
            snapshotPreviewCheckboxState();
            previewRequestSeq += 1;
            prefetchedPreview = null;
            hasValidPreview = false;
            currentPreviewPayload = null;
        }
        currentStep = nextStepNum;
        panels.forEach((panel, idx) => {
            if (!panel) return;
            const isCurrent = idx + 1 === currentStep;
            panel.classList.toggle("active", isCurrent);
            panel.classList.toggle("hidden", !isCurrent);
        });

        const stepItems = stepperEl && stepperEl.children ? Array.from(stepperEl.children) : [];
        stepItems.forEach((item, idx) => {
            const stepIdx = idx + 1;
            const dot = item.children && item.children[0];
            item.classList.toggle("active", stepIdx === currentStep);
            item.classList.toggle("completed", stepIdx < currentStep);
            if (dot && dot.classList) {
                dot.classList.toggle("active", stepIdx === currentStep);
                dot.classList.toggle("completed", stepIdx < currentStep);
                // Completed steps show a check mark instead of their number (theme accent colour, see CSS).
                dot.textContent = stepIdx < currentStep ? "✓" : String(stepIdx);
            }
        });

        if (backBtn) backBtn.classList.toggle("hidden", currentStep === 1);
        if (skipBtn) skipBtn.classList.toggle("hidden", currentStep !== 2 && currentStep !== 3);
        if (nextBtn) nextBtn.classList.toggle("hidden", currentStep === 4);
        if (executeBtn) executeBtn.classList.toggle("hidden", currentStep !== 4);
        updateExecuteButtonState();
        if (currentStep === 2) {
            ensureLocalProjectMetadataForStep2();
            renderDurationPlausibilityCheck();
            renderMetaCompactPreview();
            syncMetaEditorDisclosure({ fromUser: false, allowCollapse: !wasStep2 });
            scheduleMetaCompactPlotTruncationSync();
        }
        if (currentStep === 3) {
            artworkSkipped = false;
            ensureArtworkCandidatesForStep3();
            prefetchStep4Preview();
        }
        if (currentStep === 4) {
            renderSummary();
            loadStep4Preview();
        }
        return currentStep;
    }

    function switchArtworkTab(tabName) {
        const raw = String(tabName || "poster").trim().toLowerCase();
        if (raw === "fanart" || raw === "backdrop") {
            activeArtworkTab = "fanart";
        } else if (raw === "logo") {
            activeArtworkTab = "logo";
        } else {
            activeArtworkTab = "poster";
        }
        const tabPairs = [
            ["poster", tabPoster, posterPanel],
            ["fanart", tabFanart, fanartPanel],
            ["logo", tabLogo, logoPanel],
        ];
        for (const [key, tabEl, panelEl] of tabPairs) {
            const isActive = activeArtworkTab === key;
            if (tabEl) {
                tabEl.classList.toggle("active", isActive);
                if (typeof tabEl.setAttribute === "function") {
                    tabEl.setAttribute("aria-selected", isActive ? "true" : "false");
                }
            }
            if (panelEl) {
                panelEl.classList.toggle("active", isActive);
                panelEl.classList.toggle("hidden", !isActive);
                if (isActive) {
                    if (typeof panelEl.removeAttribute === "function") panelEl.removeAttribute("hidden");
                } else if (typeof panelEl.setAttribute === "function") {
                    panelEl.setAttribute("hidden", "");
                }
            }
        }
        updateArtworkToolbarState();
        updateArtworkSourceBar();
    }

    function collectCheckedSearchItems() {
        if (!searchResults || typeof searchResults.querySelectorAll !== "function") return [];
        const cbs = searchResults.querySelectorAll(".mw-wizard-compare-cb");
        const checked = [];
        for (const cb of cbs) {
            if (cb && cb.checked) {
                const id = (cb.dataset && cb.dataset.id !== undefined ? cb.dataset.id : cb.getAttribute("data-id")) || "";
                const prov = (cb.dataset && cb.dataset.provider !== undefined ? cb.dataset.provider : cb.getAttribute("data-provider")) || "tmdb";
                const name = (cb.dataset && cb.dataset.name !== undefined ? cb.dataset.name : cb.getAttribute("data-name")) || "";
                checked.push({ id: String(id), name: String(name), provider: String(prov) });
            }
        }
        return checked;
    }

    async function loadMovieMetadata(movie, reqSeq = ++metadataRequestSeq) {
        if (!movie || !fetchFn || movie.provider === "manual") return;
        const expectedMovie = selectedMovie;
        const providersToFetch = selectedProviders.length > 0
            ? selectedProviders.slice()
            : [{ id: String(movie.id || ""), name: movie.name || "", provider: movie.provider || "tmdb" }];
        isMetaLoading = true;
        metaLoadFailed = false;
        renderMetaCompactPreview();
        syncMetaEditorDisclosure({ fromUser: false });
        hideError();
        const headerBadgeText = providersToFetch.length > 1
            ? providersToFetch.map((p) => formatProviderLabel(p.provider)).join(" + ")
            : formatSingleProviderHeaderBadge(movie.provider);
        if (providerBadge) {
            providerBadge.textContent = `${headerBadgeText} · Lade Metadaten...`;
            providerBadge.classList.remove("mw-wizard-badge-error");
            providerBadge.classList.add("mw-wizard-badge-loading");
        }
        try {
            const metaMediaType = currentMediaType === "doku" ? "doku" : "movie";
            const url = `/api/metadata/fetch?media_type=${metaMediaType}&provider=${encodeURIComponent(movie.provider)}&movie_id=${encodeURIComponent(movie.id)}`;
            const reqPayload = {
                media_type: metaMediaType,
                providers: providersToFetch.map((p) => ({
                    provider: String(p.provider || "tmdb"),
                    movie_id: String(p.id || ""),
                })),
            };
            if (currentProjectName) reqPayload.filename = currentProjectName;
            if (currentShowcasePrefix) reqPayload.showcase_prefix = currentShowcasePrefix;
            const fetchOptions = {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(reqPayload),
            };
            const res = await fetchFn(url, fetchOptions);
            if (reqSeq !== metadataRequestSeq || selectedMovie !== expectedMovie) return;
            if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : "Fehler"}`);
            const data = await res.json();
            if (reqSeq !== metadataRequestSeq || selectedMovie !== expectedMovie) return;

            if (data && data.providers && typeof data.providers === "object") {
                const order = Array.isArray(data.provider_order) && data.provider_order.length > 0
                    ? data.provider_order
                    : Object.keys(data.providers);
                const okProviders = [];
                const errProviders = [];
                successfulProviders.clear();

                for (const prov of order) {
                    const entry = data.providers[prov];
                    if (!entry || entry.status === "error" || entry.error) {
                        errProviders.push(prov);
                    } else {
                        okProviders.push(prov);
                        if (String(prov || "").trim().toLowerCase() !== "local_info") {
                            successfulProviders.set(prov, String(entry.movie_id || ""));
                        }
                        if (entry.fields && !entry.fields.title && (prov === String(movie.provider || "").toLowerCase() || order.length === 1)) {
                            entry.fields.title = prov === "mediathek"
                                ? cleanMediathekTitleSuffixes(movie.name || "")
                                : (movie.name || "");
                        }
                        if (prov === "mediathek" && Number.isFinite(Number(entry.duration_seconds)) && Number(entry.duration_seconds) > 0) {
                            currentSourceDurationSeconds = Math.round(Number(entry.duration_seconds));
                            currentSourceDurationLabel = entry.channel
                                ? `${String(entry.channel).trim()} (Mediathek)`
                                : "Mediathek";
                        }
                    }
                }

                lastOnlineComparisonData = {
                    providers: { ...data.providers },
                    provider_order: order.slice(),
                };
                if (hasNonEmptyLocalMetadata(currentLocalMetadata)) {
                    const mergedProviders = {
                        ...data.providers,
                        local_info: buildLocalInfoProviderEntry(currentLocalMetadata),
                    };
                    const mergedOrder = order.filter((p) => String(p || "").toLowerCase() !== "local_info");
                    mergedOrder.push("local_info");
                    nfoEditor.setProviderComparison({
                        providers: mergedProviders,
                        provider_order: mergedOrder,
                    });
                } else {
                    nfoEditor.setProviderComparison(data);
                }
                renderDurationPlausibilityCheck();
                currentTmdbCollectionSuggestion = extractTmdbCollectionSuggestion(data);
                renderTmdbCollectionBanner();
                applyMatchMetadata(data);

                if (okProviders.length === 0) {
                    const firstErrProv = errProviders[0];
                    const errMsg = (firstErrProv && data.providers[firstErrProv]?.error) || "Provider nicht erreichbar";
                    isMetaLoading = false;
                    metaLoadFailed = true;
                    renderMetaCompactPreview();
                    syncMetaEditorDisclosure({ fromUser: false });
                    if (queueActive) {
                        queueCurrentError = "Metadaten-Abruf fehlgeschlagen";
                        if (queueItems[queueIndex]) queueItems[queueIndex].hadError = true;
                        renderQueueHeader();
                    }
                    showError(`Metadaten-Abruf fehlgeschlagen (${errMsg})`, () => loadMovieMetadata(movie));
                    return;
                }

                if (errProviders.length > 0) {
                    isMetaLoading = false;
                    metaLoadFailed = false;
                    renderMetaCompactPreview();
                    syncMetaEditorDisclosure({ fromUser: false });
                    if (queueActive) {
                        queueCurrentError = `Teil-Erfolg (${errProviders.map(formatProviderLabel).join(", ")} nicht erreichbar)`;
                        if (queueItems[queueIndex]) queueItems[queueIndex].hadError = true;
                        renderQueueHeader();
                    }
                    showError(
                        "Einige Provider sind nicht erreichbar. Du kannst mit den geladenen Daten fortfahren.",
                        () => loadMovieMetadata(movie)
                    );
                    if (providerBadge) {
                        providerBadge.textContent = `${order.map(formatProviderLabel).join(" + ")} (Teil-Erfolg)`;
                        providerBadge.classList.remove("mw-wizard-badge-loading", "mw-wizard-badge-error");
                    }
                    return;
                }

                isMetaLoading = false;
                metaLoadFailed = false;
                renderMetaCompactPreview();
                syncMetaEditorDisclosure({ fromUser: false });
                if (queueActive && queueCurrentError) {
                    queueCurrentError = "";
                    renderQueueHeader();
                }
                if (providerBadge) {
                    providerBadge.textContent = order.length > 1
                        ? order.map(formatProviderLabel).join(" + ")
                        : formatSingleProviderHeaderBadge(order[0] || movie.provider);
                    providerBadge.classList.remove("mw-wizard-badge-loading", "mw-wizard-badge-error");
                }
                return;
            }

            if (data && data.error) throw new Error(data.error);
            if (queueActive && queueCurrentError) {
                queueCurrentError = "";
                renderQueueHeader();
            }
            const normProv = String(movie.provider || "tmdb").toLowerCase() === "tmdb_movie"
                ? "tmdb"
                : String(movie.provider || "tmdb").toLowerCase();
            successfulProviders.clear();
            if (normProv !== "local_info") {
                successfulProviders.set(normProv, String(movie.id || ""));
            }
            if (normProv === "mediathek" && Number.isFinite(Number(data.duration_seconds)) && Number(data.duration_seconds) > 0) {
                currentSourceDurationSeconds = Math.round(Number(data.duration_seconds));
                currentSourceDurationLabel = data.channel
                    ? `${String(data.channel).trim()} (Mediathek)`
                    : "Mediathek";
            }
            if (providerBadge) {
                providerBadge.textContent = formatSingleProviderHeaderBadge(movie.provider);
                providerBadge.classList.remove("mw-wizard-badge-loading", "mw-wizard-badge-error");
            }
            const fallbackTitle = normProv === "mediathek"
                ? cleanMediathekTitleSuffixes(movie.name || "")
                : (movie.name || "");
            const resolvedFields = {
                title: (data.title !== undefined && data.title !== "") ? data.title : (data.name || fallbackTitle),
                year: data.year ?? "",
                plot: data.plot ?? "",
                fsk: data.fsk ?? "",
                genres: Array.isArray(data.genres) ? data.genres : (data.genres ?? []),
            };
            const singleComparison = {
                providers: {
                    [normProv]: {
                        provider: normProv,
                        movie_id: String(movie.id || ""),
                        status: "ok",
                        error: null,
                        fields: resolvedFields,
                    },
                },
                provider_order: [normProv],
            };
            lastOnlineComparisonData = {
                providers: { ...singleComparison.providers },
                provider_order: singleComparison.provider_order.slice(),
            };
            if (hasNonEmptyLocalMetadata(currentLocalMetadata)) {
                singleComparison.providers.local_info = buildLocalInfoProviderEntry(currentLocalMetadata);
                singleComparison.provider_order = [...singleComparison.provider_order, "local_info"];
            }
            nfoEditor.setProviderComparison(singleComparison);
            renderDurationPlausibilityCheck();
            currentTmdbCollectionSuggestion = extractTmdbCollectionSuggestion(data);
            renderTmdbCollectionBanner();
            applyMatchMetadata(data);
            isMetaLoading = false;
            metaLoadFailed = false;
            renderMetaCompactPreview();
            syncMetaEditorDisclosure({ fromUser: false });
        } catch (err) {
            if (reqSeq !== metadataRequestSeq || selectedMovie !== expectedMovie) return;
            isMetaLoading = false;
            metaLoadFailed = true;
            renderMetaCompactPreview();
            syncMetaEditorDisclosure({ fromUser: false });
            if (queueActive) {
                queueCurrentError = "Metadaten-Abruf fehlgeschlagen";
                if (queueItems[queueIndex]) queueItems[queueIndex].hadError = true;
                renderQueueHeader();
            }
            showError(`Metadaten-Abruf fehlgeschlagen (${err.message || err})`, () => loadMovieMetadata(movie));
        }
    }

    async function selectMovieInWizard(movie, fetchMeta = true, comparisonMovies = null) {
        clearLiveSearchTimer();
        cancelScheduledPlotTruncationSync();
        hideMetaPlotPopover({ resetFlags: true });
        abortActiveSearch();
        abortActiveArtwork();
        lastExecutedSearchQuery = "";
        searchRequestSeq += 1;
        prefetchedPreview = null;
        lastOnlineComparisonData = null;
        const reqSeq = ++metadataRequestSeq;
        const movieProv = String(movie.provider || "manual").trim().toLowerCase();
        const rawDisplayName = movie.name || movie.title || "";
        const cleanedInitialTitle = movieProv === "mediathek"
            ? cleanMediathekTitleSuffixes(movie.title || movie.name || "")
            : (movie.title || movie.name || "");
        selectedMovie = {
            id: String(movie.id || "manual"),
            name: rawDisplayName,
            provider: movie.provider || "manual",
            channel: movie.channel ? String(movie.channel).trim() : "",
            duration_seconds: (Number.isFinite(Number(movie.duration_seconds)) && Number(movie.duration_seconds) > 0)
                ? Math.round(Number(movie.duration_seconds))
                : null,
        };
        currentSourceDurationSeconds = selectedMovie.duration_seconds;
        currentSourceDurationLabel = selectedMovie.channel
            ? `${selectedMovie.channel} (${formatProviderLabel(movieProv) || "Mediathek"})`
            : (movieProv === "mediathek" ? "Mediathek" : (formatProviderLabel(movieProv) || ""));
        successfulProviders.clear();
        nfoEditor.clearProviderComparison();
        resetArtworkState();

        const isManual = selectedMovie.provider === "manual";
        if (isManual) {
            selectedProviders = [];
        } else if (Array.isArray(comparisonMovies) && comparisonMovies.length > 0) {
            const seenProvs = new Set();
            const list = [];
            for (const item of [selectedMovie, ...comparisonMovies]) {
                if (!item || !item.provider || item.provider === "manual") continue;
                const normProv = String(item.provider).toLowerCase() === "tmdb_movie"
                    ? "tmdb"
                    : String(item.provider).toLowerCase();
                if (normProv === "local_info" || seenProvs.has(normProv)) continue;
                seenProvs.add(normProv);
                list.push({
                    id: String(item.id || ""),
                    name: String(item.name || item.title || ""),
                    provider: normProv,
                });
            }
            selectedProviders = list;
        } else {
            const normProv = String(selectedMovie.provider).toLowerCase() === "tmdb_movie"
                ? "tmdb"
                : String(selectedMovie.provider).toLowerCase();
            selectedProviders = [{
                id: selectedMovie.id,
                name: selectedMovie.name,
                provider: normProv,
            }];
        }

        if (selectedInfo) selectedInfo.textContent = cleanedInitialTitle || selectedMovie.name || (isManual ? "Metadaten manuell eintragen" : "");
        if (providerBadge) {
            providerBadge.textContent = isManual
                ? "Metadaten manuell eintragen"
                : (selectedProviders.length > 1
                    ? selectedProviders.map((p) => formatProviderLabel(p.provider)).join(" + ")
                    : formatSingleProviderHeaderBadge(selectedMovie.provider));
            providerBadge.classList.remove("mw-wizard-badge-error", "mw-wizard-badge-loading");
        }
        const initialLoaded = [];
        if (cleanedInitialTitle) initialLoaded.push("title");
        if (movie.year !== undefined && movie.year !== "") initialLoaded.push("year");
        if (movie.plot !== undefined && movie.plot !== "") initialLoaded.push("plot");
        if (movie.fsk !== undefined && movie.fsk !== "") initialLoaded.push("fsk");
        if (Array.isArray(movie.genres) && movie.genres.length > 0) initialLoaded.push("genres");
        nfoEditor.setValues({
            title: cleanedInitialTitle,
            year: movie.year ?? "",
            plot: movie.plot ?? "",
            fsk: movie.fsk ?? "",
            genres: movie.genres ?? [],
        }, true, { loadedFields: initialLoaded });
        resetMetaEditorDisclosureState();
        const willFetchMeta = Boolean(fetchMeta && fetchFn && selectedMovie.provider !== "manual");
        isMetaLoading = willFetchMeta;
        renderMetaCompactPreview();
        syncMetaEditorDisclosure({ fromUser: false });
        currentMatchSuggestions = null;
        currentMatchExtra = { keywords: [], title_en: "", plot_en: "" };
        syncCollectionsMatchContext();
        goToStep(2);
        if (willFetchMeta) {
            await loadMovieMetadata(selectedMovie, reqSeq);
        }
    }

    async function performSearch(queryOverride) {
        clearLiveSearchTimer();
        const query = String(queryOverride ?? (searchInput ? searchInput.value : "") ?? "").trim();
        if (!query || !fetchFn) return [];
        updateSearchResolveHint("");
        abortActiveSearch();
        lastExecutedSearchQuery = "";
        const reqSeq = ++searchRequestSeq;
        const reqSession = sessionSeq;
        const reqQueueIndex = queueIndex;
        const reqProjectName = currentProjectName;
        const isStaleSearch = () => (
            reqSeq !== searchRequestSeq ||
            reqSession !== sessionSeq ||
            (queueActive && reqQueueIndex !== queueIndex) ||
            reqProjectName !== currentProjectName
        );
        const controller = typeof AbortController === "function" ? new AbortController() : null;
        activeSearchAbortController = controller;
        hideError();
        if (searchResults) {
            searchResults.innerHTML = "";
            searchResults.appendChild(mkEl(doc, "div", { cls: "mw-wizard-loading", text: "Suche läuft..." }));
        }
        try {
            const searchType = currentMediaType === "doku" ? "doku" : "movie";
            const searchUrl = `/api/search?type=${searchType}&q=${encodeURIComponent(query)}`;
            const res = controller
                ? await fetchFn(searchUrl, { signal: controller.signal })
                : await fetchFn(searchUrl);
            if (isStaleSearch()) return [];
            if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : "Fehler"}`);
            const items = await res.json();
            if (isStaleSearch()) return [];
            if (!Array.isArray(items)) throw new Error((items && items.error) || "Unerwartetes Suchergebnis");
            lastExecutedSearchQuery = query;
            lastSearchResults = items.map((item) => ({
                id: String(item.id ?? ""),
                name: String(item.name || item.title || ""),
                provider: String(item.provider || "tmdb"),
                channel: item.channel ? String(item.channel).trim() : "",
                release_date: item.release_date ? String(item.release_date).trim() : "",
                year: item.year ? String(item.year).trim() : "",
                duration_seconds: (Number.isFinite(Number(item.duration_seconds)) && Number(item.duration_seconds) > 0)
                    ? Math.round(Number(item.duration_seconds))
                    : null,
            }));
            if (searchResults) {
                searchResults.innerHTML = "";
                if (items.length === 0 && URL_INPUT_RE.test(query)) {
                    searchResults.appendChild(
                        mkEl(doc, "div", {
                            cls: "mw-wizard-search-empty",
                            text: UNSUPPORTED_URL_MESSAGE,
                            attrs: { role: "status" },
                        })
                    );
                }
                for (const item of items) {
                    const prov = String(item.provider || "tmdb");
                    const compareCb = mkEl(doc, "input", {
                        cls: "mw-wizard-compare-cb",
                        type: "checkbox",
                        attrs: {
                            "data-provider": prov,
                            "data-id": item.id ?? "",
                            "data-name": item.name || "",
                            title: "Zum Provider-Vergleich auswählen",
                        },
                    });
                    compareCb.addEventListener("click", (e) => {
                        if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                        if (compareCb.checked && searchResults && typeof searchResults.querySelectorAll === "function") {
                            const allCbs = searchResults.querySelectorAll(".mw-wizard-compare-cb");
                            for (const otherCb of allCbs) {
                                if (otherCb !== compareCb) {
                                    const otherProv = (otherCb.dataset && otherCb.dataset.provider) || otherCb.getAttribute("data-provider");
                                    if (otherProv === prov) {
                                        otherCb.checked = false;
                                    }
                                }
                            }
                        }
                    });

                    const metaLineText = formatMediathekSearchMeta(item);
                    const rowChildren = [
                        mkEl(doc, "div", { cls: "mw-wizard-search-item-main" }, [
                            compareCb,
                            mkEl(doc, "div", { cls: "search-item-name", text: item.name || "" }),
                        ]),
                    ];
                    if (metaLineText) {
                        rowChildren.push(mkEl(doc, "div", { cls: "mw-wizard-search-item-meta", text: metaLineText }));
                    }
                    rowChildren.push(
                        mkEl(doc, "div", {
                            cls: "search-item-provider",
                            text: `Metadatendienst: ${formatProviderLabel(prov) || prov}`,
                        })
                    );

                    const row = mkEl(
                        doc,
                        "div",
                        {
                            cls: "search-item mw-wizard-search-item",
                            attrs: { "data-id": item.id ?? "", "data-name": item.name ?? "", "data-provider": prov },
                        },
                        rowChildren
                    );
                    row.addEventListener("click", (e) => {
                        if (e && e.target === compareCb) return;
                        const clickedMovie = {
                            id: item.id,
                            name: item.name,
                            provider: prov,
                            channel: item.channel ? String(item.channel).trim() : "",
                            release_date: item.release_date ? String(item.release_date).trim() : "",
                            year: item.year ? String(item.year).trim() : "",
                            duration_seconds: (Number.isFinite(Number(item.duration_seconds)) && Number(item.duration_seconds) > 0)
                                ? Math.round(Number(item.duration_seconds))
                                : null,
                        };
                        const checkedList = collectCheckedSearchItems();
                        if (checkedList.length > 0) {
                            selectMovieInWizard(clickedMovie, true, [clickedMovie, ...checkedList]);
                            return;
                        }
                        const counterpart = findCounterpartInSearchResults(clickedMovie, lastSearchResults);
                        const comparisonList = counterpart ? [clickedMovie, counterpart] : [clickedMovie];
                        selectMovieInWizard(clickedMovie, true, comparisonList);
                    });
                    searchResults.appendChild(row);
                }
            }
            if (queueActive && queueCurrentError) {
                queueCurrentError = "";
                renderQueueHeader();
            }
            return items;
        } catch (err) {
            if (
                (err && err.name === "AbortError") ||
                (controller && controller.signal && controller.signal.aborted) ||
                isStaleSearch()
            ) {
                if (reqSeq === searchRequestSeq) {
                    clearLoadingIndicator();
                    lastExecutedSearchQuery = "";
                }
                return [];
            }
            lastExecutedSearchQuery = "";
            if (searchResults) searchResults.innerHTML = "";
            if (queueActive) {
                queueCurrentError = "Provider-Suche fehlgeschlagen";
                if (queueItems[queueIndex]) queueItems[queueIndex].hadError = true;
                renderQueueHeader();
            }
            showError(`Suche fehlgeschlagen: ${err.message || err}`, () => performSearch(query));
            return [];
        } finally {
            if (activeSearchAbortController === controller) {
                activeSearchAbortController = null;
            }
        }
    }

    function scheduleLiveSearchFromInput() {
        if (isImeComposing || currentStep !== 1 || modalOverlay.classList.contains("hidden")) return;
        clearLiveSearchTimer();
        const trimmed = String(searchInput ? searchInput.value || "" : "").trim();
        if (URL_INPUT_RE.test(trimmed)) {
            abortActiveSearch();
            searchRequestSeq += 1;
            lastExecutedSearchQuery = "";
            hideError();
            updateSearchResolveHint("Link wird beim Suchen aufgelöst.");
            return;
        }
        updateSearchResolveHint("");
        if (trimmed.length < LIVE_SEARCH_MIN_CHARS) {
            abortActiveSearch();
            searchRequestSeq += 1;
            lastExecutedSearchQuery = "";
            hideError();
            if (trimmed.length === 0 && searchResults) {
                searchResults.innerHTML = "";
                lastSearchResults = [];
            }
            return;
        }
        if (trimmed === lastExecutedSearchQuery) return;
        liveSearchTimer = setTimeoutFn(() => {
            liveSearchTimer = null;
            if (isImeComposing || currentStep !== 1 || modalOverlay.classList.contains("hidden")) return;
            const latest = String(searchInput ? searchInput.value || "" : "").trim();
            if (URL_INPUT_RE.test(latest)) {
                updateSearchResolveHint("Link wird beim Suchen aufgelöst.");
                return;
            }
            if (latest.length < LIVE_SEARCH_MIN_CHARS || latest === lastExecutedSearchQuery) return;
            performSearch(latest);
        }, LIVE_SEARCH_DEBOUNCE_MS);
    }

    function resetCurrentMovieState() {
        clearLiveSearchTimer();
        cancelScheduledPlotTruncationSync();
        hideMetaPlotPopover({ resetFlags: true });
        abortActiveSearch();
        abortActiveArtwork();
        lastExecutedSearchQuery = "";
        updateSearchResolveHint("");
        resetSizeEstimate();
        searchRequestSeq += 1;
        metadataRequestSeq += 1;
        previewRequestSeq += 1;
        prefetchedPreview = null;
        hasValidPreview = false;
        currentPreviewPayload = null;
        lastOnlineComparisonData = null;
        currentSourceDurationSeconds = null;
        currentSourceDurationLabel = "";
        renderDurationPlausibilityCheck();
        clearPreviewCheckboxState();
        hideError();
        if (searchResults) searchResults.innerHTML = "";
        selectedMovie = null;
        selectedProviders = [];
        successfulProviders.clear();
        lastSearchResults = [];
        artworkSkipped = false;
        resetArtworkState();
        switchArtworkTab("poster");
        nfoEditor.clearProviderComparison();
        resetMetaEditorDisclosureState();
        renderMetaCompactPreview();
        syncMetaEditorDisclosure({ fromUser: false });
        tmdbCollectionApplySeq += 1;
        isApplyingTmdbCollection = false;
        if (tmdbCollectionApplyBtn) tmdbCollectionApplyBtn.disabled = false;
        currentTmdbCollectionSuggestion = null;
        currentMatchSuggestions = null;
        currentMatchExtra = { keywords: [], title_en: "", plot_en: "" };
        selectedCollections = [];
        collectionsPicker?.clear({ silent: true });
        if (collectionsPicker && typeof collectionsPicker.setMatchContext === "function") {
            collectionsPicker.setMatchContext(null);
        }
        selectedTags = [];
        userTouchedTags = false;
        tagsBar?.clear({ silent: true });
        renderTmdbCollectionBanner();
    }

    function loadQueueItemAt(idx, { autoSearch = true } = {}) {
        if (!queueActive || idx < 0 || idx >= queueItems.length) return false;
        prefetchedPreview = null;
        queueIndex = idx;
        queueCurrentError = "";
        userTouchedConvert = false;
        userTouchedDestination = false;
        const item = queueItems[queueIndex];
        currentProjectName = item.projectName;
        currentProjectIsDir = item.isDir;
        currentProjectVideoFilenames = Array.isArray(item.videoFilenames) ? item.videoFilenames.slice() : [];
        currentProjectVideoRelpaths = Array.isArray(item.videoRelpaths) ? item.videoRelpaths.slice() : [];
        currentCodecChecked = item.codecChecked === true;
        currentHasInefficientCodec = typeof item.hasInefficientCodec === "boolean" ? item.hasInefficientCodec : undefined;
        currentMediaType = normalizeWizardMediaType(item.mediaType);
        currentLocalMetadata = hasNonEmptyLocalMetadata(item.localMetadata) ? { ...item.localMetadata } : null;
        currentFileDurationSeconds = (Number.isFinite(Number(item.fileDurationSeconds)) && Number(item.fileDurationSeconds) > 0)
            ? Math.round(Number(item.fileDurationSeconds))
            : null;
        currentShowcasePrefix = normalizeShowcasePrefix(item.detectedCollectionPrefix || "");
        localScanLoadedForProject = (item.localMetadata !== undefined || item.fileDurationSeconds !== undefined)
            ? currentProjectName
            : "";
        resetCurrentMovieState();
        syncCollectionsMatchContext();
        if (Array.isArray(item.metadataTags) && item.metadataTags.length > 0) {
            applyInitialMetadataTags(item.metadataTags);
        }
        if (idx > 0 && queueCarryOverCollections.length > 0) {
            selectedCollections = queueCarryOverCollections.map((c) => ({ ...c }));
            collectionsPicker?.setSelected(selectedCollections, { silent: true });
            queueCarryOverAppliedNames = selectedCollections.map((c) => c.name);
        } else {
            queueCarryOverAppliedNames = [];
        }
        applyMediaTypeUI();
        applyDefaultDestinationForMediaType(currentMediaType);
        renderProjectSubtitle();
        if (item.codecChecked === true && typeof item.hasInefficientCodec === "boolean") {
            if (optConvert) {
                optConvert.checked = Boolean(smartConversionDefault && item.hasInefficientCodec);
                syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false });
            }
            updateOptionSubcontainers();
        } else if (item.codecChecked === false && fetchFn && item.projectName) {
            const expectedSession = sessionSeq;
            const targetProject = item.projectName;
            (async () => {
                try {
                    const res = await fetchFn(`/api/scan-project?project=${encodeURIComponent(targetProject)}`);
                    if (!res || !res.ok) {
                        const statusLabel = res && res.status !== undefined ? `HTTP ${res.status}` : "keine gültige Antwort";
                        throw new Error(statusLabel);
                    }
                    const data = await res.json();
                    if (
                        expectedSession !== sessionSeq ||
                        !queueActive ||
                        queueIndex !== idx ||
                        currentProjectName !== targetProject
                    ) {
                        return;
                    }
                    if (Array.isArray(data && data.files) && data.files.length > 0 && currentProjectVideoRelpaths.length === 0) {
                        const scannedRelpaths = data.files
                            .map((f) => normalizeEstimateRelPath(f))
                            .filter((f) => f && !f.endsWith("/") && VIDEO_EXT_RE.test(f));
                        if (scannedRelpaths.length > 0) {
                            item.videoRelpaths = scannedRelpaths;
                            currentProjectVideoRelpaths = scannedRelpaths.slice();
                        }
                    }
                    if (
                        data &&
                        (data.codec_checked !== false || data.has_inefficient_video === true) &&
                        typeof data.has_inefficient_video === "boolean"
                    ) {
                        item.hasInefficientCodec = data.has_inefficient_video;
                        item.codecChecked = true;
                        currentHasInefficientCodec = data.has_inefficient_video;
                        currentCodecChecked = true;
                        applySmartConversionResult(data.has_inefficient_video);
                        if (data.has_inefficient_video) {
                            maybePrefetchSizeEstimate();
                        }
                    }
                } catch (err) {
                    const errMsg = err && err.message ? err.message : String(err);
                    const logMsg = `[System]: Codec-Nachprüfung für "${targetProject}" fehlgeschlagen: ${errMsg}`;
                    if (logFn) {
                        try {
                            logFn(logMsg);
                        } catch (_) {}
                    } else if (typeof console !== "undefined" && typeof console.warn === "function") {
                        console.warn(logMsg);
                    }
                }
            })();
        }
        const initialQuery = String(item.query || item.projectName || "").trim();
        if (searchInput) searchInput.value = initialQuery;
        syncGoogleSearchLinks();
        nfoEditor.setValues(
            { title: initialQuery, year: "", plot: "", fsk: "", genres: [] },
            true,
            { loadedFields: initialQuery ? ["title"] : [] }
        );
        resetMetaEditorDisclosureState();
        renderMetaCompactPreview();
        syncMetaEditorDisclosure({ fromUser: false });
        renderQueueHeader();
        goToStep(1);
        updateExecuteButtonState();
        maybePrefetchSizeEstimate();
        if (initialQuery && autoSearch !== false && fetchFn) {
            performSearch(initialQuery);
        }
        return true;
    }

    function skipQueueMovie() {
        if (!queueActive || isExecutingProcess || queueItems.length === 0) return false;
        if (queueItems[queueIndex]) {
            queueItems[queueIndex].status = "skipped";
        }
        if (queueIndex < queueItems.length - 1) {
            loadQueueItemAt(queueIndex + 1, { autoSearch: true });
            return true;
        }
        close({ force: true });
        return true;
    }

    function getQueueState() {
        return {
            active: queueActive,
            index: queueIndex,
            total: queueItems.length,
            currentError: queueCurrentError,
            items: queueItems.map((it) => ({ ...it })),
        };
    }

    function open(openOptions = {}) {
        cancelScheduledPlotTruncationSync();
        hideMetaPlotPopover({ resetFlags: true });
        sessionSeq += 1;
        prefetchedPreview = null;
        if (openOptions.onProcessSuccess) onProcessSuccessCallback = openOptions.onProcessSuccess;
        if (openOptions.onClosed) onClosedCallback = openOptions.onClosed;
        if (openOptions.onPersistOptions) persistOptionsCallback = openOptions.onPersistOptions;
        if (openOptions.onLog) logFn = openOptions.onLog;
        if (openOptions.onMediaTypeChange !== undefined) {
            onMediaTypeChangeCallback = typeof openOptions.onMediaTypeChange === "function" ? openOptions.onMediaTypeChange : null;
        }
        if (openOptions.onSwitchToSeries !== undefined) {
            onSwitchToSeriesCallback = typeof openOptions.onSwitchToSeries === "function" ? openOptions.onSwitchToSeries : null;
        }
        if (openOptions.resolveDefaultDestinationId !== undefined) {
            resolveDefaultDestinationId = typeof openOptions.resolveDefaultDestinationId === "function" ? openOptions.resolveDefaultDestinationId : null;
        }
        if (openOptions.getTagConfig !== undefined) {
            getTagConfigCallback = typeof openOptions.getTagConfig === "function" ? openOptions.getTagConfig : null;
        }
        if (openOptions.secondaryUploadHint !== undefined || openOptions.secondaryUploadSettings !== undefined) {
            secondaryUploadHintText = resolveFilmSecondaryHintText(openOptions.secondaryUploadHint, openOptions.secondaryUploadSettings);
        }
        smartConversionDefault = openOptions.smartConversionDefault !== false;
        userTouchedConvert = false;
        const hasExplicitDest = Boolean(
            openOptions && openOptions.options && typeof openOptions.options === "object"
            && (openOptions.options.nas_destination_id !== undefined || openOptions.options.pcloud_destination_id !== undefined)
        );
        userTouchedDestination = hasExplicitDest;
        currentMediaType = normalizeWizardMediaType(openOptions.mediaType);
        syncWizardOptionsFromContext(openOptions);

        const normalizedQueue = normalizeQueueInput(openOptions.queue);
        queueCarryOverCollections = [];
        queueCarryOverAppliedNames = [];
        if (normalizedQueue.length > 0) {
            queueActive = true;
            queueItems = normalizedQueue;
            queueIndex = 0;
            queueCurrentError = "";
            modalOverlay.classList.remove("hidden");
            modalOverlay.classList.add("active");
            loadQueueItemAt(0, { autoSearch: openOptions.autoSearch !== false });
            return;
        }

        queueActive = false;
        queueItems = [];
        queueIndex = 0;
        queueCurrentError = "";
        renderQueueHeader();

        currentProjectName = openOptions.projectName !== undefined ? String(openOptions.projectName || "") : "";
        currentProjectIsDir = openOptions.isDir !== undefined ? Boolean(openOptions.isDir) : null;
        currentProjectVideoFilenames = Array.isArray(openOptions.videoFilenames)
            ? openOptions.videoFilenames.map(String).filter(Boolean)
            : [];
        currentProjectVideoRelpaths = Array.isArray(openOptions.videoRelpaths)
            ? openOptions.videoRelpaths.map(String).filter(Boolean)
            : [];
        currentCodecChecked = openOptions.codecChecked === true;
        currentHasInefficientCodec = typeof openOptions.hasInefficientCodec === "boolean"
            ? openOptions.hasInefficientCodec
            : undefined;
        currentLocalMetadata = hasNonEmptyLocalMetadata(openOptions.localMetadata)
            ? { ...openOptions.localMetadata }
            : null;
        currentFileDurationSeconds = (Number.isFinite(Number(openOptions.fileDurationSeconds)) && Number(openOptions.fileDurationSeconds) > 0)
            ? Math.round(Number(openOptions.fileDurationSeconds))
            : null;
        currentShowcasePrefix = normalizeShowcasePrefix(
            openOptions.detectedCollectionPrefix ?? openOptions.detected_collection_prefix ?? openOptions.showcasePrefix ?? openOptions.showcase_prefix ?? ""
        );
        localScanLoadedForProject = (openOptions.localMetadata !== undefined || openOptions.fileDurationSeconds !== undefined)
            ? currentProjectName
            : "";
        resetCurrentMovieState();
        syncCollectionsMatchContext();
        const openTags = openOptions.metadataTags ?? openOptions.metadata_tags;
        if (Array.isArray(openTags) && openTags.length > 0) {
            applyInitialMetadataTags(openTags);
        }
        applyMediaTypeUI();
        if (!userTouchedDestination) {
            applyDefaultDestinationForMediaType(currentMediaType);
        }
        renderProjectSubtitle();

        const initialQuery = String(openOptions.query ?? "").trim();
        if (searchInput) searchInput.value = initialQuery;
        syncGoogleSearchLinks();
        nfoEditor.setValues(
            { title: initialQuery, year: "", plot: "", fsk: "", genres: [] },
            true,
            { loadedFields: initialQuery ? ["title"] : [] }
        );
        resetMetaEditorDisclosureState();
        renderMetaCompactPreview();
        syncMetaEditorDisclosure({ fromUser: false });
        goToStep(1);
        updateExecuteButtonState();
        modalOverlay.classList.remove("hidden");
        modalOverlay.classList.add("active");
        maybePrefetchSizeEstimate();
        if (initialQuery && openOptions.autoSearch !== false && fetchFn) {
            performSearch(initialQuery);
        }
    }

    function close({ force = false, skipOnClosed = false } = {}) {
        if (isExecutingProcess && !force) return false;
        if (!force && nfoEditor.isDirty()) {
            const confirmMsg = currentMediaType === "doku"
                ? "Änderungen im Doku-Assistenten verwerfen?"
                : "Änderungen im Film-Assistenten verwerfen?";
            if (!confirmFn(confirmMsg)) return false;
        }
        clearLiveSearchTimer();
        cancelScheduledPlotTruncationSync();
        hideMetaPlotPopover({ resetFlags: true });
        abortActiveSearch();
        abortActiveArtwork();
        lastExecutedSearchQuery = "";
        updateSearchResolveHint("");
        currentProjectIsDir = null;
        currentProjectVideoFilenames = [];
        currentProjectVideoRelpaths = [];
        currentCodecChecked = false;
        currentHasInefficientCodec = undefined;
        currentLocalMetadata = null;
        currentFileDurationSeconds = null;
        currentSourceDurationSeconds = null;
        currentSourceDurationLabel = "";
        localScanLoadedForProject = "";
        lastOnlineComparisonData = null;
        renderDurationPlausibilityCheck();
        if (projectSubtitleEl) {
            projectSubtitleEl.textContent = "";
            projectSubtitleEl.classList.add("hidden");
        }
        syncGoogleAnchor(googleFileLink, "", "");
        syncGoogleAnchor(googleQueryLink, "", "");
        sessionSeq += 1;
        queueActive = false;
        queueCarryOverCollections = [];
        queueCarryOverAppliedNames = [];
        selectedCollections = [];
        tmdbCollectionApplySeq += 1;
        isApplyingTmdbCollection = false;
        if (tmdbCollectionApplyBtn) tmdbCollectionApplyBtn.disabled = false;
        currentTmdbCollectionSuggestion = null;
        currentShowcasePrefix = "";
        currentMatchSuggestions = null;
        currentMatchExtra = { keywords: [], title_en: "", plot_en: "" };
        collectionsPicker?.clear({ silent: true });
        if (collectionsPicker && typeof collectionsPicker.setMatchContext === "function") {
            collectionsPicker.setMatchContext(null);
        }
        selectedTags = [];
        userTouchedTags = false;
        tagsBar?.destroy?.();
        tagsBar?.clear({ silent: true });
        renderTmdbCollectionBanner();
        renderQueueHeader();
        abortAllSizeEstimates();
        resetSizeEstimate();
        searchRequestSeq += 1;
        metadataRequestSeq += 1;
        previewRequestSeq += 1;
        prefetchedPreview = null;
        artworkRequestSeq += 1;
        artworkSessionSeq += 1;
        uploadSeqByRole.poster += 1;
        uploadSeqByRole.backdrop += 1;
        uploadSeqByRole.logo += 1;
        hasValidPreview = false;
        currentPreviewPayload = null;
        updateExecuteButtonState();
        modalOverlay.classList.add("hidden");
        modalOverlay.classList.remove("active");
        if (!skipOnClosed && typeof onClosedCallback === "function") {
            try {
                onClosedCallback();
            } catch (err) {
                if (logFn) {
                    try { logFn(`[System]: Rücksprung nach dem Film-Assistenten fehlgeschlagen: ${err && err.message ? err.message : err}`); } catch (_) {}
                }
            }
        }
        return true;
    }

    function handleEscapeKey(event) {
        if (!event || event.key !== "Escape") return false;
        if (isTagsModalOpen(doc)) return false;
        if (modalOverlay.classList.contains("hidden")) return false;
        if (isMetaPlotPopoverOpen()) {
            if (typeof event.preventDefault === "function") event.preventDefault();
            if (typeof event.stopPropagation === "function") event.stopPropagation();
            hideMetaPlotPopover();
            return true;
        }
        // E1-AK1 & D3: ESC schließt das Modal NUR im Schritt-1-Panel, mit Rückfrage bei geänderten Eingaben
        if (currentStep === 1) {
            if (typeof event.preventDefault === "function") event.preventDefault();
            return close({ force: false });
        }
        return false;
    }

    function nextStep() {
        if (isExecutingProcess) return currentStep;
        if (currentStep === 1) {
            clearLiveSearchTimer();
            abortActiveSearch();
            lastExecutedSearchQuery = "";
            const checkedItems = collectCheckedSearchItems();
            if (checkedItems.length > 0) {
                const primaryItem = checkedItems.find((it) => String(it.provider).toLowerCase() === "tmdb") || checkedItems[0];
                selectMovieInWizard(primaryItem, true, checkedItems);
                return currentStep;
            }
            if (!selectedMovie) {
                searchRequestSeq += 1;
                metadataRequestSeq += 1;
                const manualTitle = searchInput ? String(searchInput.value || "").trim() : "";
                selectedMovie = { id: "manual", name: manualTitle || "Unbekannter Film", provider: "manual" };
                selectedProviders = [];
                successfulProviders.clear();
                nfoEditor.clearProviderComparison();
                resetArtworkState();
                resetMetaEditorDisclosureState();
                if (selectedInfo) selectedInfo.textContent = selectedMovie.name;
                if (providerBadge) {
                    providerBadge.textContent = "Metadaten manuell eintragen";
                    providerBadge.classList.remove("mw-wizard-badge-error", "mw-wizard-badge-loading");
                }
                nfoEditor.setValues(
                    { title: selectedMovie.name, year: "", plot: "", fsk: "", genres: [] },
                    true,
                    { loadedFields: ["title"] }
                );
                renderMetaCompactPreview();
                syncMetaEditorDisclosure({ fromUser: false });
            }
            return goToStep(2);
        }
        return currentStep < 4 ? goToStep(currentStep + 1) : currentStep;
    }

    function prevStep() {
        if (isExecutingProcess) return currentStep;
        return currentStep > 1 ? goToStep(currentStep - 1) : currentStep;
    }

    function skipCurrentStep() {
        if (isExecutingProcess) return currentStep;
        if (currentStep === 2) {
            nfoEditor.resetToInitial();
            renderMetaCompactPreview();
            return goToStep(3);
        }
        if (currentStep === 3) {
            artworkSkipped = true;
            return goToStep(4);
        }
        return currentStep;
    }

    const bindClick = (el, fn) => el && typeof el.addEventListener === "function" && el.addEventListener("click", fn);
    bindClick(closeBtn, () => close({ force: false }));
    bindClick(typeSwitchMovieBtn, () => setMediaType("movie", { fromUser: true }));
    bindClick(typeSwitchDokuBtn, () => setMediaType("doku", { fromUser: true }));
    const handleSwitchToSeriesClick = () => {
        if (isExecutingProcess) return;
        const proj = currentProjectName;
        const queryVal = searchInput ? String(searchInput.value || "").trim() : "";
        const mediaTypeSnapshot = currentMediaType;
        if (!close({ force: false, skipOnClosed: true })) return;
        if (typeof onSwitchToSeriesCallback === "function") {
            onSwitchToSeriesCallback(proj, queryVal, mediaTypeSnapshot);
        }
    };
    bindClick(switchSeriesBtn, handleSwitchToSeriesClick);
    bindClick(headerSwitchSeriesBtn, handleSwitchToSeriesClick);
    bindClick(queueSkipBtn, () => skipQueueMovie());
    bindClick(backBtn, () => prevStep());
    bindClick(skipBtn, () => skipCurrentStep());
    bindClick(nextBtn, () => nextStep());
    bindClick(executeBtn, () => executeStep4Process());
    bindClick(searchBtn, () => performSearch());
    bindClick(manualBtn, () => {
        const queryTitle = searchInput ? String(searchInput.value || "").trim() : "";
        selectMovieInWizard({ id: "manual", name: queryTitle, title: queryTitle, provider: "manual" }, false);
    });
    bindClick(tabPoster, () => switchArtworkTab("poster"));
    bindClick(tabFanart, () => switchArtworkTab("fanart"));
    bindClick(tabLogo, () => switchArtworkTab("logo"));
    bindClick(artworkDeselectBtn, () => deselectArtworkRole(activeArtworkTab));
    bindClick(artworkRescanBtn, () => rescanVideoScenes());
    bindClick(artworkUploadBtn, () => {
        if (artworkUploadInputEl && typeof artworkUploadInputEl.click === "function") {
            artworkUploadInputEl.click();
        }
    });
    bindClick(artworkSearchBtn, () => triggerManualArtworkSearch());
    bindClick(artworkLocalResetBtn, () => resetToLocalDokuArtwork());
    bindClick(retryBtn, () => typeof lastRetryAction === "function" && lastRetryAction());
    bindClick(metaToggleBtn, () => {
        syncMetaEditorDisclosure({ fromUser: true });
        renderMetaCompactPreview();
        if (!metaEditorExpanded) {
            metaToggleBtn?.focus?.();
        }
    });
    bindClick(metaCompactFskMissing, () => {
        syncMetaEditorDisclosure({ fromUser: true, forceExpanded: true });
        renderMetaCompactPreview();
        getEl("mw-wizard-nfo-fsk")?.focus?.();
    });
    if (metaCompactPlot && typeof metaCompactPlot.addEventListener === "function") {
        metaCompactPlot.addEventListener("mouseenter", () => {
            plotHoverActive = true;
            clearPlotPopoverCloseTimer();
            syncMetaCompactPlotTruncation();
            if (!isMetaCompactPlotTruncated()) return;
            if (isMetaPlotPopoverOpen()) {
                positionMetaPlotPopover();
                return;
            }
            clearPlotPopoverOpenTimer();
            plotPopoverOpenTimer = setTimeoutFn(() => {
                plotPopoverOpenTimer = null;
                if (plotHoverActive || plotFocusActive) {
                    showMetaPlotPopover();
                }
            }, PLOT_POPOVER_OPEN_DELAY_MS);
        });
        metaCompactPlot.addEventListener("mouseleave", () => {
            plotHoverActive = false;
            clearPlotPopoverOpenTimer();
            if (!popoverHoverActive && !plotFocusActive) {
                scheduleClosePlotPopover(PLOT_POPOVER_CLOSE_DELAY_MS);
            }
        });
        metaCompactPlot.addEventListener("focus", () => {
            plotFocusActive = true;
            clearPlotPopoverCloseTimer();
            syncMetaCompactPlotTruncation();
            if (isMetaCompactPlotTruncated()) {
                showMetaPlotPopover();
            }
        });
        metaCompactPlot.addEventListener("blur", () => {
            plotFocusActive = false;
            clearPlotPopoverOpenTimer();
            if (!plotHoverActive && !popoverHoverActive) {
                hideMetaPlotPopover();
            }
        });
    }
    if (metaPlotPopover && typeof metaPlotPopover.addEventListener === "function") {
        metaPlotPopover.addEventListener("mouseenter", () => {
            popoverHoverActive = true;
            clearPlotPopoverCloseTimer();
        });
        metaPlotPopover.addEventListener("mouseleave", () => {
            popoverHoverActive = false;
            if (!plotHoverActive && !plotFocusActive) {
                scheduleClosePlotPopover(PLOT_POPOVER_CLOSE_DELAY_MS);
            }
        });
    }
    if (wizardBodyEl && typeof wizardBodyEl.addEventListener === "function") {
        wizardBodyEl.addEventListener("scroll", () => {
            if (isMetaPlotPopoverOpen() || plotPopoverOpenTimer !== null) {
                hideMetaPlotPopover({ resetFlags: true });
            }
        }, { passive: true });
    }
    if (winTarget && typeof winTarget.addEventListener === "function") {
        winTarget.addEventListener("resize", () => {
            if (modalOverlay.classList.contains("hidden") || currentStep !== 2) return;
            scheduleMetaCompactPlotTruncationSync();
            if (isMetaPlotPopoverOpen()) {
                if (isMetaCompactPlotTruncated()) {
                    positionMetaPlotPopover();
                } else {
                    hideMetaPlotPopover();
                }
            }
        }, { passive: true });
    }

    if (artworkSearchInputEl && typeof artworkSearchInputEl.addEventListener === "function") {
        artworkSearchInputEl.addEventListener("keydown", (e) => {
            if (e && e.key === "Enter") {
                if (e.isComposing) return;
                if (typeof e.preventDefault === "function") e.preventDefault();
                triggerManualArtworkSearch();
            }
        });
    }
    if (artworkMatchSelect && typeof artworkMatchSelect.addEventListener === "function") {
        artworkMatchSelect.addEventListener("change", () => {
            const chosenId = String(artworkMatchSelect.value || "").trim();
            if (chosenId && /^\d+$/.test(chosenId)) {
                artworkOverrideTmdbId = chosenId;
                artworkOverrideQuery = "";
                loadArtworkCandidates({
                    sourceMode: "tmdb",
                    tmdbId: chosenId,
                    query: "",
                    year: "",
                    markExplicit: true,
                    resetSelection: true,
                    force: true,
                });
            }
        });
    }
    if (artworkUploadInputEl && typeof artworkUploadInputEl.addEventListener === "function") {
        artworkUploadInputEl.addEventListener("change", () => {
            const targetRole = normalizeArtworkRole(activeArtworkTab);
            const expectedSession = sessionSeq;
            const expectedArtworkSession = artworkSessionSeq;
            const reqUploadSeq = ++uploadSeqByRole[targetRole];
            const file = artworkUploadInputEl.files && artworkUploadInputEl.files[0];
            artworkUploadInputEl.value = "";
            if (!file) return;
            const fName = String(file.name || "upload");
            const fType = String(file.type || "").toLowerCase();
            const fSize = Number(file.size || 0);
            if (fSize <= 0 || fSize > MAX_ARTWORK_UPLOAD_BYTES) {
                setArtworkUploadError(targetRole, "Artwork-Upload abgelehnt (Datei leer oder größer als 15 MB).");
                return;
            }
            const validExt = /\.(jpe?g|png|webp)$/i.test(fName);
            const validMime = /^image\/(jpeg|jpg|png|webp)$/.test(fType);
            if (!validExt && !validMime) {
                setArtworkUploadError(targetRole, "Ungültiges Bildformat für den Artwork-Upload (erlaubt: JPG, PNG, WebP).");
                return;
            }
            if (typeof globalThis.FileReader !== "function") {
                setArtworkUploadError(targetRole, "FileReader wird in dieser Umgebung nicht unterstützt.");
                return;
            }
            const reader = new globalThis.FileReader();
            const isStale = () => (
                expectedSession !== sessionSeq ||
                expectedArtworkSession !== artworkSessionSeq ||
                reqUploadSeq !== uploadSeqByRole[targetRole]
            );
            reader.onload = () => {
                if (isStale()) return;
                if (typeof reader.result === "string" && reader.result) {
                    setCustomArtworkUpload(targetRole, reader.result, fName);
                } else {
                    setArtworkUploadError(targetRole, `Eigenes Bild (${fName}) konnte nicht gelesen werden.`);
                }
            };
            reader.onerror = () => {
                if (isStale()) return;
                setArtworkUploadError(targetRole, `Fehler beim Lesen der Bilddatei (${fName}).`);
            };
            reader.onabort = () => {
                if (isStale()) return;
                setArtworkUploadError(targetRole, `Lesen der Bilddatei (${fName}) wurde abgebrochen.`);
            };
            try {
                reader.readAsDataURL(file);
            } catch (err) {
                if (!isStale()) {
                    setArtworkUploadError(targetRole, `Fehler beim Lesen der Bilddatei (${fName}): ${err && err.message ? err.message : err}`);
                }
            }
        });
    }

    bindGroupToggle("mw-wizard-group-renames", "mw-wizard-group-header-renames", "mw-wizard-list-renames");
    bindGroupToggle("mw-wizard-group-subs", "mw-wizard-group-header-subs", "mw-wizard-list-subs");
    bindGroupToggle("mw-wizard-group-junk", "mw-wizard-group-header-junk", "mw-wizard-list-junk");
    bindGroupToggle("mw-wizard-group-options", "mw-wizard-group-header-options", "mw-wizard-options-content");

    if (optConvert && typeof optConvert.addEventListener === "function") {
        optConvert.addEventListener("change", () => {
            userTouchedConvert = true;
            updateOptionSubcontainers();
            syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false });
            persistOptions();
            if (!optConvert.checked) {
                abortAllSizeEstimates();
                resetSizeEstimate();
            } else if (currentStep === 4 && hasValidPreview) {
                refreshSizeEstimate();
            } else {
                maybePrefetchSizeEstimate();
            }
        });
    }
    if (optDelete && typeof optDelete.addEventListener === "function") {
        optDelete.addEventListener("change", () => {
            updateOptionsSummary();
            syncOptionBackToContext(optDelete, "movie-option-delete", "checked");
        });
    }
    if (optQualitySlider && typeof optQualitySlider.addEventListener === "function") {
        // While dragging only the label updates; mirroring, saving and the forecast follow on release.
        optQualitySlider.addEventListener("input", () => updateOptionSubcontainers());
        optQualitySlider.addEventListener("change", () => {
            updateOptionSubcontainers();
            syncOptionBackToContext(optQualitySlider, "movie-quality-slider", "value", { dispatchChange: false, dispatchInput: true });
            persistOptions();
            if (currentStep === 4 && hasValidPreview) refreshSizeEstimate();
        });
    }
    if (optCopyNas && typeof optCopyNas.addEventListener === "function") {
        optCopyNas.addEventListener("change", () => {
            updateOptionSubcontainers();
            syncOptionBackToContext(optCopyNas, "movie-option-copy-nas", "checked");
            if (currentStep === 4) loadStep4Preview({ force: true });
        });
    }
    if (optCopyPcloud && typeof optCopyPcloud.addEventListener === "function") {
        optCopyPcloud.addEventListener("change", () => {
            updateOptionSubcontainers();
            syncOptionBackToContext(optCopyPcloud, "movie-option-copy-pcloud", "checked");
            if (currentStep === 4) loadStep4Preview({ force: true });
        });
    }
    if (optNasDest && typeof optNasDest.addEventListener === "function") {
        optNasDest.addEventListener("change", () => {
            userTouchedDestination = true;
            updateOptionsSummary();
            syncOptionBackToContext(optNasDest, "movie-nas-destination", "value");
            if (currentStep === 4) loadStep4Preview({ force: true });
        });
    }
    if (optPcloudDest && typeof optPcloudDest.addEventListener === "function") {
        optPcloudDest.addEventListener("change", () => {
            userTouchedDestination = true;
            updateOptionsSummary();
            syncOptionBackToContext(optPcloudDest, "movie-pcloud-destination", "value");
            if (currentStep === 4) loadStep4Preview({ force: true });
        });
    }

    if (searchInput) {
        bindSearchInputValueSync(searchInput, syncGoogleSearchLinks);
    }
    if (searchInput && typeof searchInput.addEventListener === "function") {
        searchInput.addEventListener("input", () => {
            syncGoogleSearchLinks();
            scheduleLiveSearchFromInput();
        });
        searchInput.addEventListener("change", () => {
            syncGoogleSearchLinks();
        });
        searchInput.addEventListener("paste", (e) => {
            const clipText = e && e.clipboardData && typeof e.clipboardData.getData === "function"
                ? String(e.clipboardData.getData("text") || "").trim()
                : "";
            const directCandidate = clipText || String(searchInput.value || "").trim();
            if (isCompleteHttpUrl(directCandidate)) {
                clearLiveSearchTimer();
                if (clipText) {
                    if (e && typeof e.preventDefault === "function") e.preventDefault();
                    searchInput.value = clipText;
                }
                syncGoogleSearchLinks();
                updateSearchResolveHint("");
                performSearch(directCandidate);
                return;
            }
            setTimeoutFn(() => {
                if (currentStep !== 1 || modalOverlay.classList.contains("hidden")) return;
                syncGoogleSearchLinks();
                const latest = String(searchInput.value || "").trim();
                if (isCompleteHttpUrl(latest)) {
                    clearLiveSearchTimer();
                    updateSearchResolveHint("");
                    performSearch(latest);
                }
            }, 0);
        });
        searchInput.addEventListener("compositionstart", () => {
            isImeComposing = true;
            clearLiveSearchTimer();
        });
        searchInput.addEventListener("compositionend", () => {
            isImeComposing = false;
            scheduleLiveSearchFromInput();
        });
        searchInput.addEventListener("keydown", (e) => {
            if (e && e.key === "Enter") {
                if (e.isComposing || isImeComposing) return;
                if (typeof e.preventDefault === "function") e.preventDefault();
                clearLiveSearchTimer();
                performSearch();
            }
        });
    }
    if (typeof doc.addEventListener === "function") {
        doc.addEventListener("keydown", handleEscapeKey);
    }

    const instance = {
        modalOverlay,
        nfoEditor,
        open,
        close,
        goToStep,
        nextStep,
        prevStep,
        skipCurrentStep,
        selectMovieInWizard,
        performSearch,
        setProjectContext,
        setMediaType,
        getMediaType: () => currentMediaType,
        applySmartConversionResult,
        switchArtworkTab,
        loadArtworkCandidates,
        selectArtworkCandidate,
        deselectArtworkRole,
        setCustomArtworkUpload,
        getArtworkState,
        handleEscapeKey,
        buildMovieBasePayload,
        buildProcessPayload,
        loadStep4Preview,
        executeStep4Process,
        skipQueueMovie,
        getQueueState,
        collectionsPicker,
        tagsBar,
        getSelectedTags: () => selectedTags.slice(),
        setSelectedTags: (list, opts = { silent: false }) => {
            selectedTags = normalizeTagsList(list);
            if (!opts?.silent) userTouchedTags = true;
            tagsBar?.setSelected(selectedTags, opts);
            if (currentStep === 4) renderSummary();
            return selectedTags.slice();
        },
        getSelectedCollections: () => selectedCollections.map((c) => ({ ...c })),
        setSelectedCollections: (list, opts = { silent: false }) => {
            selectedCollections = normalizeCollectionsSelection(list);
            if (collectionsPicker) {
                collectionsPicker.setSelected(selectedCollections, opts);
            } else if (!opts?.silent && queueActive) {
                queueCarryOverCollections = selectedCollections.map((c) => ({ ...c }));
            }
            if (!opts?.silent && queueActive) {
                queueCarryOverCollections = selectedCollections.map((c) => ({ ...c }));
                if (selectedCollections.length === 0) {
                    queueCarryOverAppliedNames = [];
                    renderQueueHeader();
                }
            }
            renderTmdbCollectionBanner();
            if (currentStep === 4) renderSummary();
            return selectedCollections.map((c) => ({ ...c }));
        },
        getTmdbCollectionSuggestion: () => (currentTmdbCollectionSuggestion ? { ...currentTmdbCollectionSuggestion } : null),
        getCurrentStep: () => currentStep,
        isArtworkSkipped: () => artworkSkipped,
        getActiveArtworkTab: () => activeArtworkTab,
    };

    activeWizardInstance = instance;
    return instance;
}

export function initFilmWizard(options = {}) {
    if (!activeWizardInstance) activeWizardInstance = createFilmWizard(options);
    return activeWizardInstance;
}

export function openFilmWizard(openOptions = {}) {
    const wizard = initFilmWizard(openOptions);
    wizard.open(openOptions);
    return wizard;
}

export default { createFilmWizard, initFilmWizard, openFilmWizard };
