import {
    renderNfoEditor, formatProviderLabel, renderCollectionsPicker,
    normalizeCollectionsSelection, collectionsListsEqual, parseGenresInput,
    normalizeTagsList, renderTagsInlineBar, formatTagsSummary, isTagsModalOpen,
} from './nfo_editor.js?v=176';
import { escapeHTML, renderPreviewData, collectPreviewSelection } from './preview_render.js?v=176';
import { guessSeasonAndEpisode, guessEpisodeNumber, cleanFilenameForManualTitle } from './parse.js?v=176';
import { cleanSeriesName } from './utils.js?v=176';
import { formatConversionEstimate } from './format.js?v=176';
import { formatSecondaryUploadWizardHint } from './secondary_queue_ui.js?v=176';

const VIDEO_EXT_RE = /\.(mp4|mkv|avi|webm|mov|m4v|3gp|ts|m2ts|flv|wmv)$/i;
const URL_INPUT_RE = /^https?:\/\//i;
const UPLOAD_EXT_RE = /\.(jpe?g|png|webp)$/i, UPLOAD_MIME_RE = /^image\/(jpeg|png|webp)$/i;
const IMG_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024, MAX_MULTI_BACKDROPS = 10, MAX_EP_THUMB_CONCURRENCY = 2;
const DIRTY_KEYS = ["title", "year", "plot", "fsk", "genres"];
const FIELD_LABELS = { title: "Titel", year: "Jahr", plot: "Handlung", fsk: "FSK", genres: "Genres" };
const ART_LABELS = { poster: "Serien-Poster", season_poster: "Staffel-Poster", backdrop: "Hintergrundbild", logo: "Logo" };
const ART_ROLES = ["poster", "backdrop", "logo"];
const ALL_ART_TABS = [["poster", "Serien-Poster (2:3)"], ["season_poster", "Staffel-Poster (2:3)"], ["backdrop", "Hintergrundbild (16:9)"], ["logo", "Logo"], ["episodes", "Folgen-Bilder (16:9)"]];
const SERVER_LABELS = { emby: "Emby", jellyfin: "Jellyfin", plex: "Plex", none: "Kein Medienserver" };
const SEARCH_DEBOUNCE_MS = 380;

function safeFocusNoScroll(el) {
    if (!el || typeof el.focus !== "function") return;
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (__) {} }
}

let activeSeriesWizardInstance = null;

const normStr = (v) => String(v ?? "").trim();
const normGenres = (v) => (Array.isArray(v) ? v : parseGenresInput(v)).map((g) => String(g || "").trim()).filter(Boolean);
const normalizeShowcasePrefix = (raw) => String(raw ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim();
const isVideoFile = (n) => Boolean(n) && !String(n).endsWith("/") && VIDEO_EXT_RE.test(String(n));
const getEffectiveRowFiles = (list) => {
    const arr = Array.isArray(list) ? list : [];
    const vids = arr.filter(isVideoFile);
    return vids.length ? vids : arr.filter((f) => f && !String(f).endsWith("/"));
};
const isTmdbTv = (p) => ["tmdb_tv", "tmdb_tv_en", "tmdb"].includes(String(p || "").toLowerCase());

// Lokal definiert (wie privat in film_wizard.js:969) mit TV-Provider-Priorisierung (isTmdbTv):
// nfo_editor.js exportiert extractMatchContextFromMetadata nicht und ist per Invariante auf exakt 26 Exporte festgenagelt.
function extractMatchContextFromMetadata(data) {
    if (!data || typeof data !== "object") return { suggestions: null, keywords: [], title_en: "", plot_en: "", showcase_prefix: "" };
    if (data.providers && typeof data.providers === "object") {
        const order = Array.isArray(data.provider_order) && data.provider_order.length ? data.provider_order : Object.keys(data.providers);
        const ok = order.map((p) => ({ prov: String(p || "").toLowerCase(), entry: data.providers[p] }))
            .filter(({ entry }) => entry && entry.status !== "error" && !entry.error);
        const best = ok.find(({ prov, entry }) => isTmdbTv(prov) && entry.collection_suggestions)
            || ok.find(({ entry }) => entry.collection_suggestions && Array.isArray(entry.keywords) && entry.keywords.length)
            || ok.find(({ entry }) => entry.collection_suggestions)
            || ok.find(({ entry }) => Array.isArray(entry.keywords) && entry.keywords.length)
            || null;
        const foundPrefix = ok.map(({ entry }) => normalizeShowcasePrefix(entry.showcase_prefix)).find(Boolean) || "";
        const ent = best ? best.entry : null;
        return {
            suggestions: ent?.collection_suggestions || null,
            keywords: Array.isArray(ent?.keywords) ? ent.keywords.slice() : [],
            title_en: ent?.title_en ? String(ent.title_en) : "",
            plot_en: ent?.plot_en ? String(ent.plot_en) : "",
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
const normMatch = (n) => cleanSeriesName(String(n || "")).replace(/\(\d{4}\)/g, "").toLowerCase().replace(/[^a-z0-9äöüß]+/g, "");
const googleUrl = (q) => (normStr(q) ? `https://www.google.com/search?${new URLSearchParams({ q: normStr(q) }).toString()}` : "");
const sanitizeTitlePart = (s) => normStr(s).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
const artItemKey = (it) => (!it ? "" : it.mode === "staged" ? `s:${it.id}` : it.mode === "upload" ? `u:${String(it.data_url || "").slice(0, 48)}:${String(it.data_url || "").length}` : `url:${it.url || ""}`);
const serializeArtItem = (it) => (it.mode === "staged" ? { mode: "staged", id: it.id } : it.mode === "upload" ? { mode: "upload", data_url: it.data_url } : { mode: "url", url: it.url });
const candidateToArtItem = (c) => (c?.staged_id ? { mode: "staged", id: String(c.staged_id), thumb_url: c.thumb_url || c.url || `/api/artwork/staged/${c.staged_id}` } : { mode: "url", url: String(c?.url || ""), thumb_url: c?.thumb_url || c?.url || "" });

function hasValidImageMagic(dataUrl) {
    const m = String(dataUrl || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)/i);
    if (!m || typeof atob !== "function") return false;
    try {
        const bin = atob(m[2].slice(0, 16)), b = (i) => bin.charCodeAt(i);
        return (bin.length >= 3 && b(0) === 0xFF && b(1) === 0xD8 && b(2) === 0xFF)
            || (bin.length >= 8 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47 && b(4) === 0x0D && b(5) === 0x0A && b(6) === 0x1A && b(7) === 0x0A)
            || (bin.length >= 12 && bin.slice(0, 4) === "RIFF" && bin.slice(8, 12) === "WEBP");
    } catch (_) { return false; }
}

function readImageUpload(file, FileReaderCtor) {
    return new Promise((resolve, reject) => {
        if (!file) return reject(new Error("Keine Datei gewählt."));
        if ((!UPLOAD_EXT_RE.test(String(file.name || "")) && !UPLOAD_MIME_RE.test(String(file.type || ""))) || (file.type && !UPLOAD_MIME_RE.test(String(file.type)))) return reject(new Error("Nur JPG-, PNG- oder WebP-Bilder erlaubt."));
        if (typeof file.size === "number" && file.size > MAX_UPLOAD_BYTES) return reject(new Error("Datei ist größer als 15 MB."));
        const Reader = FileReaderCtor || (typeof FileReader !== "undefined" ? FileReader : null);
        if (!Reader) return reject(new Error("Dateileser im Browser nicht verfügbar."));
        const r = new Reader();
        r.onload = () => {
            const url = String(r.result || "");
            if (!hasValidImageMagic(url)) return reject(new Error("Ungültige Bilddatei (Dateikopf entspricht keinem JPG-, PNG- oder WebP-Bild)."));
            if (typeof createImageBitmap === "function" && typeof Blob !== "undefined" && file instanceof Blob) {
                createImageBitmap(file).then((bmp) => { bmp?.close?.(); resolve(url); }, () => reject(new Error("Bilddatei konnte nicht dekodiert werden.")));
                return;
            }
            resolve(url);
        };
        r.onerror = () => reject(new Error("Bilddatei konnte nicht gelesen werden."));
        r.readAsDataURL(file);
    });
}

async function runPool(items, limit, worker, isCancelled) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length && !isCancelled()) await worker(items[i++]); }));
}

export function computeSeriesDirtyFields(currentVals, existingNfo) {
    if (!existingNfo || typeof existingNfo !== "object") return [];
    const cur = currentVals || {};
    return DIRTY_KEYS.filter((k) => {
        if (k === "genres") {
            const a = normGenres(cur.genres), b = normGenres(existingNfo.genres);
            return a.length !== b.length || a.some((g, i) => g !== b[i]);
        }
        return normStr(cur[k]) !== normStr(existingNfo[k]);
    });
}

export function guessSeasonFromFilesAndProject(files, projectName = "") {
    for (const item of [...(Array.isArray(files) ? files : []), projectName].filter(Boolean)) {
        const text = String(item);
        const se = guessSeasonAndEpisode(text);
        const m = se?.match(/^S(\d+)E/i) || text.match(/(?:^|[\s._/\-])(?:staffel|season|s)\s*0*(\d{1,4})(?:$|[\s._/\-])/i);
        if (m && Number.isFinite(parseInt(m[1], 10))) return parseInt(m[1], 10);
    }
    return null;
}

function findCounterpartHit(primary, results) {
    if (!primary || !Array.isArray(results)) return null;
    const pProv = String(primary.provider || "").toLowerCase();
    const wantTmdb = pProv === "tvdb", wantTvdb = isTmdbTv(pProv);
    const pKey = normMatch(primary.name || primary.title);
    if ((!wantTmdb && !wantTvdb) || !pKey) return null;
    return results.find((it) => {
        if (!it || it === primary) return false;
        const pr = String(it.provider || "").toLowerCase();
        if (wantTmdb ? !isTmdbTv(pr) : pr !== "tvdb") return false;
        const k = normMatch(it.name || it.title);
        return k === pKey || (k.length >= 4 && pKey.length >= 4 && (k.includes(pKey) || pKey.includes(k)));
    }) || null;
}

function normalizeEpisodesMap(raw, fallbackSeason = 1) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [];
    const fb = parseInt(fallbackSeason, 10) || 1;
    return Object.entries(raw).map(([rawKey, val]) => {
        const key = String(rawKey), isObj = val && typeof val === "object";
        const title = isObj ? normStr(val.title || val.name) : normStr(val);
        let s = isObj && val.season !== undefined ? parseInt(val.season, 10) : NaN;
        let e = isObj && val.episode !== undefined ? parseInt(val.episode, 10) : NaN;
        const m = key.match(/^S(\d+)E(\d+)$/i);
        if (m) { if (Number.isNaN(s)) s = parseInt(m[1], 10); if (Number.isNaN(e)) e = parseInt(m[2], 10); }
        else if (/^\d+$/.test(key)) { if (Number.isNaN(s)) s = fb; if (Number.isNaN(e)) e = parseInt(key, 10); }
        const sNum = Number.isFinite(s) ? s : fb, eNum = Number.isFinite(e) ? e : 0;
        const code = Number.isFinite(e) ? `S${String(sNum).padStart(2, "0")}E${String(eNum).padStart(2, "0")}` : key;
        return { key, code, season: sNum, episode: eNum, title, plot: isObj ? normStr(val.plot || val.overview) : "", aired: isObj ? normStr(val.aired || val.air_date) : "", label: title ? `${code}: ${title}` : code };
    }).sort((a, b) => (a.season - b.season) || (a.episode - b.episode) || a.key.localeCompare(b.key));
}

function attachMwData(show, base) {
    const out = { ...(base || {}) };
    if (show?.mw_data) {
        out.mw_data = show.mw_data;
        if (show.mw_data.source_url) out.source_url = show.mw_data.source_url;
        if (show.mw_data.resolved_topic) out.resolved_topic = show.mw_data.resolved_topic;
    }
    return out;
}

function renderWizardShellHtml() {
    const stepBtn = (n, lbl) => `<button type="button" class="mw-wizard-step${n === 1 ? " active" : ""}" data-step="${n}"${n === 1 ? ' aria-current="step"' : ""}><span class="step-dot${n === 1 ? " active" : ""}">${n}</span><span class="mw-wizard-step-label">${lbl}</span></button>`;
    const grp = (id, title) => `<div class="mw-wizard-result-group"><div class="mw-wizard-result-group-header"><span id="mw-sw-title-${id}">${title} (0)</span></div><div id="mw-sw-list-${id}" class="mw-wizard-result-group-content"></div></div>`;
    const optCb = (id, lbl, chk = false) => `<label class="mw-wizard-option-row"><input type="checkbox" id="mw-sw-option-${id}"${chk ? " checked" : ""}><span>${lbl}</span></label>`;
    const destOpts = `<option value="2">Serien</option><option value="4">Doku-Serien</option>`;
    return `<div class="mw-modal mw-wizard-modal mw-sw-modal">
<div class="mw-wizard-header">
  <div class="mw-wizard-header-titles"><h3 id="mw-sw-title" class="mw-wizard-title">Serien-Assistent</h3><div id="mw-sw-subtitle" class="mw-wizard-project-subtitle hidden"></div></div>
  <div class="mw-wizard-header-actions">
    <div id="mw-sw-subtype-switch" class="mw-wizard-type-switch" role="group" aria-label="Serientyp wählen">
      <button type="button" id="mw-sw-subtype-series" class="mw-wizard-type-btn active" data-subtype="series" aria-pressed="true">Serie</button>
      <button type="button" id="mw-sw-subtype-doku_series" class="mw-wizard-type-btn" data-subtype="doku_series" aria-pressed="false">Doku-Serie</button>
    </div>
    <button type="button" id="mw-sw-switch-film-btn" class="btn btn-secondary btn-sm mw-sw-switch-btn">Als Film/Einzeldoku fortfahren</button>
    <button type="button" id="mw-sw-close" class="close-modal mw-wizard-close-btn" aria-label="Schließen">&times;</button>
  </div>
</div>
<div id="mw-sw-dirty-confirm" class="mw-sw-confirm-bar hidden" role="status" aria-live="polite">
  <span id="mw-sw-dirty-confirm-text" class="mw-sw-confirm-text">Ungespeicherte Änderungen verwerfen?</span>
  <div class="mw-sw-confirm-actions">
    <button type="button" id="mw-sw-dirty-keep-btn" class="btn btn-secondary btn-sm">Weiter bearbeiten</button>
    <button type="button" id="mw-sw-dirty-discard-btn" class="btn btn-danger btn-sm">Änderungen verwerfen</button>
  </div>
</div>
<div id="mw-sw-stepper" class="mw-wizard-stepper mw-sw-stepper" role="navigation" aria-label="Assistent-Schritte">
  ${stepBtn(1, "Serie &amp; Quelle")}${stepBtn(2, "Serien-Infos")}${stepBtn(3, "Folgen zuordnen")}${stepBtn(4, "Serien-Artwork")}${stepBtn(5, "Übersicht &amp; Start")}
</div>
<div id="mw-sw-error-banner" class="mw-wizard-error-banner hidden" role="alert" aria-live="assertive">
  <span id="mw-sw-error-text" class="mw-wizard-error-text"></span>
  <button type="button" id="mw-sw-error-dismiss" class="btn btn-secondary btn-sm">Schließen</button>
</div>
<div class="mw-wizard-body mw-sw-body">
  <section id="mw-sw-step-1" class="mw-wizard-panel active" data-step-panel="1">
    <div class="mw-sw-profile-row"><label for="mw-series-profile-select" class="mw-wizard-label">Gespeichertes Serien-Profil</label><select id="mw-series-profile-select" class="mw-wizard-select"><option value="">-- Lokales Profil wählen --</option></select></div>
    <div id="mw-sw-detect-banner" class="mw-sw-info-banner hidden" role="status" aria-live="polite"></div>
    <div class="mw-wizard-search-row">
      <div class="mw-wizard-search-input-wrap">
        <input type="text" id="mw-sw-search-input" class="mw-wizard-input" placeholder="Serientitel oder Direkt-Link (Mediathek, TMDb-TV, TVDB, fernsehserien.de)..." aria-label="Serientitel oder Direkt-Link" autocorrect="off" autocapitalize="none" spellcheck="false">
        <a id="mw-sw-google-link" class="mw-wizard-input-google-link hidden" href="#" target="_blank" rel="noopener noreferrer" aria-label="Auf Google suchen (öffnet neuen Tab)" title="Auf Google suchen">↗</a>
      </div>
      <button type="button" id="mw-sw-search-btn" class="btn btn-primary">Suchen</button>
      <button type="button" id="mw-sw-manual-btn" class="btn btn-secondary">Manuell eintragen</button>
    </div>
    <div class="mw-wizard-search-hint">Titel suchen oder Direkt-Link einfügen (Mediathek, TMDb-TV, TVDB, fernsehserien.de).</div>
    <div id="mw-sw-search-results" class="mw-wizard-search-results"></div>
  </section>
  <section id="mw-sw-step-2" class="mw-wizard-panel hidden" data-step-panel="2">
    <div class="mw-wizard-meta-header"><span id="mw-sw-selected-info" class="mw-wizard-selected-info"></span><span id="mw-sw-provider-badge" class="mw-wizard-badge"></span></div>
    <div id="mw-sw-existing-nfo-note" class="mw-sw-info-banner hidden" role="status" aria-live="polite"></div>
    <div class="mw-wizard-field"><label for="mw-sw-nas-folder" class="mw-wizard-label">NAS-Serienordner (optionaler Override)</label><input type="text" id="mw-sw-nas-folder" class="mw-wizard-input" placeholder="Leer = Standard-Ordnername aus Serientitel"></div>
    <div id="mw-sw-nfo-editor-container" class="mw-wizard-editor-host"></div>
    <div id="mw-sw-collections-container" class="mw-wizard-collections-host"></div>
    <div id="mw-sw-tags-container" class="mw-wizard-tags-host"></div>
  </section>
  <section id="mw-sw-step-3" class="mw-wizard-panel hidden" data-step-panel="3">
    <div id="mw-sw-fasttrack-banner" class="mw-sw-fasttrack-banner hidden" role="status" aria-live="polite"><span id="mw-sw-fasttrack-text" class="mw-sw-fasttrack-text"></span><button type="button" id="mw-sw-fasttrack-change-btn" class="btn btn-secondary btn-sm">Ändern</button></div>
    <div class="mw-sw-season-bar">
      <label class="mw-sw-inline-field" for="mw-sw-season-input"><span>Staffel</span><input type="number" id="mw-sw-season-input" class="mw-wizard-input mw-sw-season-input" min="0" value="1"></label>
      <label class="mw-wizard-option-row"><input type="checkbox" id="mw-sw-all-seasons"><span>Alle Staffeln</span></label>
      <button type="button" id="mw-sw-load-episodes-btn" class="btn btn-secondary btn-sm">Episoden laden</button>
      <button type="button" id="mw-sw-automatch-btn" class="btn btn-secondary btn-sm">Auto-Zuordnung</button>
      <input type="search" id="mw-sw-ep-filter" class="mw-wizard-input mw-sw-ep-filter" placeholder="Episoden filtern..." aria-label="Kanonische Episoden filtern">
    </div>
    <div id="mw-sw-ep-status" class="mw-sw-ep-status" role="status" aria-live="polite"></div>
    <div class="mw-sw-ep-table-wrap" role="region" aria-label="Folgen-Zuordnung" tabindex="0">
      <table class="mw-sw-ep-table"><thead><tr><th scope="col">Datei</th><th scope="col">Episode</th><th scope="col">Status</th><th scope="col">Aktionen</th></tr></thead><tbody id="mw-sw-ep-tbody"></tbody></table>
    </div>
  </section>
  <section id="mw-sw-step-4" class="mw-wizard-panel hidden" data-step-panel="4"><div id="mw-sw-artwork-shell" class="mw-sw-artwork-shell"></div></section>
  <section id="mw-sw-step-5" class="mw-wizard-panel hidden" data-step-panel="5">
    <div id="mw-sw-season-warning" class="mw-sw-warning-box hidden" role="alert"></div>
    <div id="mw-sw-mismatch-box" class="mw-sw-mismatch-box hidden" role="alert"></div>
    <div id="mw-sw-existing-diff" class="mw-sw-diff-card hidden">
      <div class="mw-sw-diff-title">Bestandsserie auf dem NAS — Änderungen im Überblick</div>
      <div class="mw-sw-diff-grid">
        <div class="mw-sw-diff-col"><div class="mw-sw-diff-col-head">Unverändert behalten</div><ul id="mw-sw-diff-keep" class="mw-sw-diff-list"></ul></div>
        <div class="mw-sw-diff-col"><div class="mw-sw-diff-col-head">Wird aktualisiert</div><ul id="mw-sw-diff-update" class="mw-sw-diff-list"></ul></div>
      </div>
    </div>
    <div id="mw-sw-similar-box" class="mw-wizard-similar-box hidden"><div id="mw-sw-similar-text" class="mw-wizard-similar-text"></div></div>
    <div id="mw-sw-artwork-summary" class="mw-sw-info-banner mw-sw-ep-thumbs-summary"></div>
    <div id="mw-sw-ep-thumbs-summary" class="mw-sw-info-banner mw-sw-ep-thumbs-summary"></div>
    <div id="mw-sw-tags-summary" class="mw-sw-info-banner mw-sw-tags-summary"></div>
    <div class="mw-wizard-result-summary"><div class="mw-wizard-result-dest-label">Zielpfad</div><div id="mw-sw-preview-destination" class="mw-wizard-result-destination">Wird berechnet...</div></div>
    ${grp("renames", "Umbenennungen")}${grp("subs", "Untertitel &amp; Extras")}${grp("junk", "Junk-Dateien")}
    <div class="mw-wizard-result-group">
      <div class="mw-wizard-result-group-header"><span>Serien-Optionen &amp; Speicherziele</span></div>
      <div class="mw-wizard-result-group-content"><div class="mw-wizard-options-grid">
        ${optCb("convert", "Zu H.265 konvertieren", true)}
        <div id="mw-sw-codec-hint" class="mw-sw-codec-hint hidden" role="status"></div>
        <div id="mw-sw-quality-wrap" class="mw-wizard-option-sub"><label for="mw-sw-quality-slider" class="mw-wizard-label">Qualität: <span id="mw-sw-quality-val">60</span></label><input type="range" id="mw-sw-quality-slider" min="10" max="100" value="60" step="1"></div>
        <div id="mw-sw-size-estimate" class="mw-wizard-size-estimate hidden" role="status" aria-live="polite"></div>
        ${optCb("delete", "Original löschen", false)}${optCb("copy-nas", "Auf NAS kopieren", true)}
        <div id="mw-sw-nas-dest-wrap" class="mw-wizard-option-sub"><label for="mw-sw-nas-destination" class="mw-wizard-label">NAS Ziel-Kategorie</label><select id="mw-sw-nas-destination" class="mw-wizard-select">${destOpts}</select></div>
        ${optCb("copy-pcloud", "Auf pCloud kopieren", false)}
        <div id="mw-sw-pcloud-dest-wrap" class="mw-wizard-option-sub hidden"><label for="mw-sw-pcloud-destination" class="mw-wizard-label">pCloud Ziel-Kategorie</label><select id="mw-sw-pcloud-destination" class="mw-wizard-select">${destOpts}</select><div id="mw-sw-secondary-upload-hint" class="mw-wizard-secondary-hint hidden" role="note"></div></div>
        ${optCb("absolute", "Absolutes Nummerieren (Staffel 1)", false)}${optCb("anime", "Anime-Modus", false)}${optCb("no-profile", "Profil nicht speichern", false)}
      </div></div>
    </div>
  </section>
</div>
<div class="mw-modal-actions mw-wizard-footer">
  <button type="button" id="mw-sw-btn-back" class="mw-modal-btn mw-modal-btn-cancel hidden">Zurück</button>
  <button type="button" id="mw-sw-btn-next" class="btn btn-primary">Weiter</button>
  <button type="button" id="mw-sw-btn-execute" class="mw-modal-btn mw-modal-btn-confirm hidden">Verarbeitung starten</button>
</div></div>`;
}

export function createSeriesWizard(initOptions = {}) {
    const doc = initOptions.document || (typeof document !== "undefined" ? document : null);
    const fetchImpl = initOptions.fetch || (typeof fetch !== "undefined" ? (...args) => fetch(...args) : null);
    const fileReaderCtor = initOptions.FileReader || null;
    const overlay = doc?.getElementById("modal-series-wizard");
    if (!overlay) return null;
    if (!overlay.querySelector(".mw-sw-modal")) overlay.innerHTML = renderWizardShellHtml();
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "mw-sw-title");

    const $ = (id) => doc.getElementById(id);
    const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
    const controllers = new Map();
    let searchTimer = null, pendingDiscard = null, isSubmitting = false;
    let sizeEstimateSeq = 0;
    const sizeEstimateCache = new Map();
    const sizeEstimateInFlight = new Map();
    const SIZE_ESTIMATE_TONE_CLASSES = [
        "mw-wizard-size-estimate--good",
        "mw-wizard-size-estimate--warn",
        "mw-wizard-size-estimate--danger",
        "mw-wizard-size-estimate--muted",
    ];

    const state = {
        isOpen: false, sessionSeq: 0, step: 1, isDirty: false,
        projectName: "", groupFiles: null, groupName: "", files: [],
        mediaSubtype: "series", selectedShow: null, pairedHit: null,
        searchResults: [], profiles: [], existingNfo: null, existingArtwork: null,
        existingSeasons: [], nasFolderDetected: "", originalCollections: [],
        loadedProfileAutoH265: null, fasttrackActive: false, fasttrackSeason: null,
        season: 1, allSeasons: false, episodes: [], rowStates: new Map(),
        activeArtTab: "poster", artCandidates: null, artLoaded: false, artLoading: false,
        artError: "", artUploadError: "", artSceneOffset: 0,
        mediaServer: "emby", supportsSeasonPosters: true, activeArtSeason: 1,
        seasonPosterCandidates: {}, seasonPosterLoading: false,
        artSelections: { poster: { mode: "auto", explicit: false }, backdrop: { mode: "auto", items: [], explicit: false }, logo: { mode: "auto", explicit: false }, season_posters: {} },
        epThumbs: new Map(), epThumbsLoaded: false, epThumbsLoading: false, epThumbsBusyAll: false,
        matchSuggestions: null, matchExtra: { keywords: [], title_en: "", plot_en: "" }, showcasePrefix: "",
        previewPrefetchKey: "", previewPrefetchPromise: null, previewPrefetchData: null,
        previewData: null, hasInefficientCodec: undefined, codecChecked: false,
        smartConversionDefault: true, userTouchedConvert: false, callbacks: {},
        selectedTags: [], originalTags: [], userTouchedTags: false,
    };

    const nfoEditor = renderNfoEditor($("mw-sw-nfo-editor-container"), {}, {
        idPrefix: "mw-sw-nfo", titleLabel: "Serientitel", showSourceBadges: true,
        onChange: () => {
            state.isDirty = true;
            updateExistingNfoNote();
            if (state.matchSuggestions || state.showcasePrefix || state.matchExtra?.keywords?.length) {
                syncCollectionsMatchContext({ preserveEpoch: true });
            }
        },
    });
    const collectionsPicker = typeof renderCollectionsPicker === "function" && $("mw-sw-collections-container")
        ? renderCollectionsPicker($("mw-sw-collections-container"), { idPrefix: "mw-sw-col", mediaType: "tvshow", compact: true, onChange: () => { state.isDirty = true; } })
        : null;
    const renderSeriesTagsSummary = () => { const el = $("mw-sw-tags-summary"); if (el) el.textContent = formatTagsSummary(state.selectedTags); };
    const tagsBar = typeof renderTagsInlineBar === "function" && $("mw-sw-tags-container")
        ? renderTagsInlineBar($("mw-sw-tags-container"), {
            idPrefix: "mw-sw", fetch: fetchImpl, getFsk: () => nfoEditor.getValues().fsk,
            getTagConfig: () => (state.callbacks?.getTagConfig || options.getTagConfig)?.() || null,
            onChange: (next, meta) => { state.selectedTags = normalizeTagsList(next); if (meta?.reason !== "set") { state.userTouchedTags = true; state.isDirty = true; } renderSeriesTagsSummary(); },
        }) : null;
    const applyInitialSeriesTags = (raw) => {
        const clean = normalizeTagsList(raw);
        if (!clean.length) return;
        state.originalTags = normalizeTagsList([...state.originalTags, ...clean]);
        if (!state.userTouchedTags) { state.selectedTags = normalizeTagsList([...state.selectedTags, ...clean]); tagsBar?.setSelected(state.selectedTags, { silent: true }); renderSeriesTagsSummary(); }
    };

    function resetCollectionsMatchContext() {
        state.matchSuggestions = null;
        state.matchExtra = { keywords: [], title_en: "", plot_en: "" };
        state.showcasePrefix = "";
        collectionsPicker?.setMatchContext?.(null);
    }

    function syncCollectionsMatchContext({ preserveEpoch = false } = {}) {
        if (!collectionsPicker || typeof collectionsPicker.setMatchContext !== "function") return;
        if (!state.matchSuggestions && !state.showcasePrefix && !(state.matchExtra?.keywords?.length)) {
            collectionsPicker.setMatchContext(null);
            return;
        }
        const vals = nfoEditor.getValues();
        collectionsPicker.setMatchContext({
            suggestions: state.matchSuggestions,
            title: vals.title,
            plot: vals.plot,
            title_en: state.matchExtra?.title_en || "",
            plot_en: state.matchExtra?.plot_en || "",
            media_type: "tvshow",
            keywords: state.matchExtra?.keywords || [],
            genres: vals.genres || [],
            filename: state.projectName || state.groupName || "",
            showcase_prefix: state.showcasePrefix || "",
        }, { preserveEpoch });
    }

    function applyMatchMetadata(data) {
        const extracted = extractMatchContextFromMetadata(data);
        if (extracted.showcase_prefix && !state.showcasePrefix) state.showcasePrefix = extracted.showcase_prefix;
        state.matchSuggestions = extracted.suggestions;
        state.matchExtra = { keywords: extracted.keywords, title_en: extracted.title_en, plot_en: extracted.plot_en };
        syncCollectionsMatchContext();
    }

    const abortChannel = (ch) => { const c = controllers.get(ch); if (c) { try { c.abort(); } catch (_) {} controllers.delete(ch); } };
    const abortAll = () => { for (const k of Array.from(controllers.keys())) abortChannel(k); if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; } };
    const isAbort = (err) => Boolean(err && (err.name === "AbortError" || String(err.message || "").toLowerCase().includes("abort")));
    const logMsg = (m) => { try { state.callbacks.onLog?.(m); } catch (_) {} };

    async function apiJson(url, opts = {}, channel = null) {
        if (!fetchImpl) return { stale: true, ok: false, status: 0, data: null };
        const seq = state.sessionSeq;
        let signal = opts.signal;
        if (channel) {
            abortChannel(channel);
            if (typeof AbortController !== "undefined") {
                const c = new AbortController();
                controllers.set(channel, c);
                signal = c.signal;
            }
        }
        const resp = await fetchImpl(url, { ...opts, signal });
        if (seq !== state.sessionSeq || signal?.aborted) return { stale: true, ok: false, status: resp.status, data: null };
        let data = null;
        try { data = await resp.json(); } catch (_) {}
        if (seq !== state.sessionSeq || signal?.aborted) return { stale: true, ok: false, status: resp.status, data: null };
        return { stale: false, ok: Boolean(resp.ok), status: resp.status, data };
    }

    const showError = (m) => { if ($("mw-sw-error-text")) $("mw-sw-error-text").textContent = String(m || "Fehler"); $("mw-sw-error-banner")?.classList.remove("hidden"); };
    const clearError = () => { $("mw-sw-error-banner")?.classList.add("hidden"); if ($("mw-sw-error-text")) $("mw-sw-error-text").textContent = ""; };
    const hideDirty = () => { pendingDiscard = null; $("mw-sw-dirty-confirm")?.classList.add("hidden"); };
    const guardDirty = (action, label = "Ungespeicherte Änderungen verwerfen?") => {
        if (!state.isDirty) { action(); return; }
        pendingDiscard = action;
        if ($("mw-sw-dirty-confirm-text")) $("mw-sw-dirty-confirm-text").textContent = label;
        $("mw-sw-dirty-confirm")?.classList.remove("hidden");
        $("mw-sw-dirty-keep-btn")?.focus?.();
    };
    const resolveDestId = (sub) => String(state.callbacks.resolveDefaultDestinationId?.(sub) || (sub === "doku_series" ? "4" : "2"));
    const isDokuDest = (id) => Boolean(id && (state.callbacks.isDokuSeriesDestination ? state.callbacks.isDokuSeriesDestination(id) : String(id) === resolveDestId("doku_series") && String(id) !== resolveDestId("series")));

    function applySubtype(sub, { userInitiated = false, explicitDestId = null } = {}) {
        const next = sub === "doku_series" ? "doku_series" : "series";
        state.mediaSubtype = next;
        if ($("mw-sw-title")) $("mw-sw-title").textContent = next === "doku_series" ? "Doku-Serien-Assistent" : "Serien-Assistent";
        for (const [id, act] of [["mw-sw-subtype-series", next === "series"], ["mw-sw-subtype-doku_series", next === "doku_series"]]) {
            $(id)?.classList.toggle("active", act);
            $(id)?.setAttribute("aria-pressed", act ? "true" : "false");
        }
        const destId = explicitDestId || resolveDestId(next);
        if ($("mw-sw-nas-destination") && destId) $("mw-sw-nas-destination").value = String(destId);
        if ($("mw-sw-pcloud-destination") && destId) $("mw-sw-pcloud-destination").value = String(destId);
        if (userInitiated) {
            if (state.projectName) state.callbacks.onMediaTypeChange?.(state.projectName, next);
            if (state.step === 1 && normStr($("mw-sw-search-input")?.value)) runSearch($("mw-sw-search-input").value);
        }
    }

    function updateGoogleLink(q) {
        const a = $("mw-sw-google-link");
        if (!a) return;
        const u = googleUrl(q);
        a.href = u || "#";
        a.classList.toggle("hidden", !u);
    }

    function updateExistingNfoNote() {
        const note = $("mw-sw-existing-nfo-note");
        if (!note) return;
        if (!state.existingNfo) { note.classList.add("hidden"); note.textContent = ""; return; }
        const dirty = computeSeriesDirtyFields(nfoEditor.getValues(), state.existingNfo);
        note.textContent = dirty.length === 0
            ? "Vorhandene tvshow.nfo auf dem NAS erkannt — unveränderte Felder bleiben geschützt."
            : `Vorhandene tvshow.nfo erkannt — ${dirty.length} Feld(er) geändert (${dirty.map((k) => FIELD_LABELS[k] || k).join(", ")}).`;
        note.classList.remove("hidden");
    }

    function updateOptionSubcontainers() {
        $("mw-sw-quality-wrap")?.classList.toggle("hidden", !$("mw-sw-option-convert")?.checked);
        $("mw-sw-nas-dest-wrap")?.classList.toggle("hidden", !$("mw-sw-option-copy-nas")?.checked);
        const copyPcloud = Boolean($("mw-sw-option-copy-pcloud")?.checked);
        $("mw-sw-pcloud-dest-wrap")?.classList.toggle("hidden", !copyPcloud);
        const secHintEl = $("mw-sw-secondary-upload-hint");
        if (secHintEl) {
            const txt = String(state.secondaryUploadHint || "").trim();
            const show = Boolean(copyPcloud && txt);
            secHintEl.textContent = show ? txt : "";
            secHintEl.classList.toggle("hidden", !show);
        }
    }

    function updateCodecHint() {
        const h = $("mw-sw-codec-hint");
        if (!h) return;
        if (!state.codecChecked || typeof state.hasInefficientCodec !== "boolean") { h.classList.add("hidden"); return; }
        h.textContent = state.hasInefficientCodec
            ? "Smart-Codec: H.264/ältere Codierung erkannt — H.265-Konvertierung empfohlen."
            : "Smart-Codec: Video ist bereits effizient (H.265/AV1) — H.265-Konvertierung standardmäßig deaktiviert.";
        h.classList.remove("hidden");
    }

    const normEstPath = (p) => String(p || "").replace(/\\/g, "/").trim();

    function applySeriesSizeEstimateTone(el, tone = "") {
        if (!el) return;
        if (el.classList) {
            for (const cls of SIZE_ESTIMATE_TONE_CLASSES) el.classList.remove(cls);
            if (tone && ["good", "warn", "danger", "muted"].includes(tone)) {
                el.classList.add(`mw-wizard-size-estimate--${tone}`);
            }
        }
        if (typeof el.setAttribute === "function") {
            el.setAttribute("role", "status");
            el.setAttribute("aria-live", "polite");
        }
    }

    function abortSeriesSizeEstimates() {
        for (const [key, entry] of Array.from(sizeEstimateInFlight.entries())) {
            if (entry && entry.controller) {
                try { entry.controller.abort(); } catch (_) {}
            }
            sizeEstimateInFlight.delete(key);
        }
    }

    function resetSeriesSizeEstimate({ abortInFlight = false } = {}) {
        sizeEstimateSeq += 1;
        if (abortInFlight) abortSeriesSizeEstimates();
        const el = $("mw-sw-size-estimate");
        if (el) {
            el.classList.add("hidden");
            el.textContent = "";
            applySeriesSizeEstimateTone(el, "");
        }
    }

    function getSeriesEstimateProjectName() {
        return state.groupFiles ? "" : state.projectName;
    }

    function getSeriesPrefetchVideoFiles() {
        const src = state.groupFiles?.length ? state.groupFiles : state.files;
        const arr = Array.isArray(src) ? src : [];
        const nonSamples = arr.filter((f) => {
            const rel = normEstPath(f);
            if (!rel || !isVideoFile(rel)) return false;
            const segs = rel.split("/").filter(Boolean);
            const leaf = segs[segs.length - 1] || "";
            if (segs.some((s) => /^sample$/i.test(s)) || /(?:^|[\s._\-])sample(?:$|[\s._\-])/i.test(leaf)) return false;
            return true;
        });
        return nonSamples.length ? nonSamples : getEffectiveRowFiles(arr).filter(isVideoFile);
    }

    function getSeriesStep5VideoFiles() {
        const mapped = Object.keys(buildSeriesPayload().mappings || {}).filter(isVideoFile);
        if (mapped.length > 0) return mapped;
        return getSeriesPrefetchVideoFiles();
    }

    function lookupSeriesEstimateEntry(estMap, file) {
        if (!estMap) return undefined;
        if (estMap.has(file)) return estMap.get(file);
        const norm = normEstPath(file);
        if (norm && estMap.has(norm)) return estMap.get(norm);
        return undefined;
    }

    function hasAllSeriesEstimateFiles(estMap, filenames) {
        if (!estMap || !Array.isArray(filenames) || filenames.length === 0) return false;
        return filenames.every((f) => {
            const ent = lookupSeriesEstimateEntry(estMap, f);
            return ent !== undefined && ent.size_in !== undefined && ent.size_out !== undefined;
        });
    }

    function aggregateSeriesEstimate(filenames, estMap) {
        let sizeIn = 0, sizeOut = 0, anyFallback = false, samplesCount = null, firstFileError = "";
        for (const f of filenames) {
            const ent = lookupSeriesEstimateEntry(estMap, f);
            if (ent && ent.size_in !== undefined && ent.size_out !== undefined) {
                sizeIn += Number(ent.size_in) || 0;
                sizeOut += Number(ent.size_out) || 0;
                if (ent.is_fallback === true || ent.method === "history_fallback") anyFallback = true;
                if (samplesCount === null && typeof ent.samples_count === "number") samplesCount = ent.samples_count;
            } else if (ent && ent.error && !firstFileError) {
                firstFileError = String(ent.error);
            }
        }
        if (sizeIn > 0) {
            return formatConversionEstimate({
                sizeIn, sizeOut, isFallback: anyFallback, samplesCount,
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

    function requestSeriesSizeEstimate(projectName, filenames, quality) {
        const pairKey = JSON.stringify([projectName, quality]);
        const cachedMap = sizeEstimateCache.get(pairKey);
        if (hasAllSeriesEstimateFiles(cachedMap, filenames)) {
            return Promise.resolve(cachedMap);
        }
        const inFlight = sizeEstimateInFlight.get(pairKey);
        if (inFlight && filenames.every((f) => inFlight.files.has(f) || inFlight.files.has(normEstPath(f)) || (cachedMap && lookupSeriesEstimateEntry(cachedMap, f) !== undefined))) {
            return inFlight.promise;
        }
        const missing = cachedMap
            ? filenames.filter((f) => {
                const ent = lookupSeriesEstimateEntry(cachedMap, f);
                return !(ent && ent.size_in !== undefined && ent.size_out !== undefined);
            })
            : filenames;
        const reqFiles = missing.length > 0 ? missing : filenames;
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const fileSet = new Set();
        for (const f of reqFiles) {
            fileSet.add(f);
            const norm = normEstPath(f);
            if (norm) fileSet.add(norm);
        }
        const fetchOpts = {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ project_name: projectName, filenames: reqFiles, quality }),
        };
        if (controller) fetchOpts.signal = controller.signal;
        const pending = (async () => {
            const res = await fetchImpl("/api/estimate-conversion", fetchOpts);
            if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : "Fehler"}`);
            const data = await res.json();
            const rawEstimates = (data && data.estimates && typeof data.estimates === "object") ? data.estimates : {};
            let mergedMap = sizeEstimateCache.get(pairKey);
            const resultMap = new Map(mergedMap || []);
            let hasValid = false;
            for (const [fname, est] of Object.entries(rawEstimates)) {
                if (!est || typeof est !== "object") continue;
                resultMap.set(fname, est);
                const norm = normEstPath(fname);
                if (norm && norm !== fname) resultMap.set(norm, est);
                if (est.size_in !== undefined && est.size_out !== undefined) hasValid = true;
            }
            if (hasValid) {
                if (!mergedMap) {
                    mergedMap = new Map();
                    sizeEstimateCache.set(pairKey, mergedMap);
                }
                for (const [fname, est] of Object.entries(rawEstimates)) {
                    if (est && est.size_in !== undefined && est.size_out !== undefined) {
                        mergedMap.set(fname, est);
                        const norm = normEstPath(fname);
                        if (norm && norm !== fname) mergedMap.set(norm, est);
                    }
                }
            }
            return resultMap;
        })();
        const flightEntry = { files: fileSet, promise: pending, controller };
        sizeEstimateInFlight.set(pairKey, flightEntry);
        const cleanup = () => {
            if (sizeEstimateInFlight.get(pairKey) === flightEntry) sizeEstimateInFlight.delete(pairKey);
        };
        pending.then(cleanup, cleanup);
        return pending;
    }

    function maybePrefetchSeriesSizeEstimate() {
        if (!state.isOpen) return null;
        if (state.codecChecked !== true || state.hasInefficientCodec !== true) return null;
        if (!$("mw-sw-option-convert")?.checked) return null;
        if (!fetchImpl) return null;
        const files = getSeriesPrefetchVideoFiles();
        if (files.length === 0) return null;
        const proj = getSeriesEstimateProjectName();
        if (!proj && !state.groupFiles?.length) return null;
        const quality = parseInt($("mw-sw-quality-slider")?.value || "60", 10) || 60;
        const p = requestSeriesSizeEstimate(proj, files, quality);
        p.catch(() => {});
        return p;
    }

    async function refreshSeriesSizeEstimate() {
        const el = $("mw-sw-size-estimate");
        const reqSeq = ++sizeEstimateSeq;
        const reqSession = state.sessionSeq;
        if (!el || !state.isOpen) return null;
        const convertOn = Boolean($("mw-sw-option-convert")?.checked);
        const files = getSeriesStep5VideoFiles();
        const proj = getSeriesEstimateProjectName();
        if (!convertOn || files.length === 0 || !fetchImpl || (!proj && !state.groupFiles?.length)) {
            el.classList.add("hidden");
            el.textContent = "";
            applySeriesSizeEstimateTone(el, "");
            return null;
        }
        const quality = parseInt($("mw-sw-quality-slider")?.value || "60", 10) || 60;
        const pairKey = JSON.stringify([proj, quality]);
        el.classList.remove("hidden");
        const cachedMap = sizeEstimateCache.get(pairKey);
        if (hasAllSeriesEstimateFiles(cachedMap, files)) {
            const resObj = aggregateSeriesEstimate(files, cachedMap);
            if (resObj.ok) {
                el.textContent = resObj.detailText;
                applySeriesSizeEstimateTone(el, resObj.tone || "good");
                return resObj;
            }
        }
        applySeriesSizeEstimateTone(el, "");
        el.textContent = "Größenprognose läuft (Test-Konvertierung, ca. 15 Sek.)…";
        try {
            const estMap = await requestSeriesSizeEstimate(proj, files, quality);
            if (reqSeq !== sizeEstimateSeq || reqSession !== state.sessionSeq || !state.isOpen || !$("mw-sw-option-convert")?.checked) {
                return null;
            }
            const resObj = aggregateSeriesEstimate(files, estMap);
            if (resObj.ok) {
                el.textContent = resObj.detailText;
                applySeriesSizeEstimateTone(el, resObj.tone || "good");
            } else {
                el.textContent = resObj.detailText;
                applySeriesSizeEstimateTone(el, "muted");
            }
            return resObj;
        } catch (err) {
            if (reqSeq !== sizeEstimateSeq || reqSession !== state.sessionSeq || !state.isOpen || !$("mw-sw-option-convert")?.checked) {
                return null;
            }
            if (err && err.name === "AbortError") return null;
            const msg = err && err.message ? err.message : String(err);
            el.textContent = `Größenprognose fehlgeschlagen (${msg}).`;
            applySeriesSizeEstimateTone(el, "danger");
            logMsg(`[System]: Größenprognose im Serien-Assistenten fehlgeschlagen: ${msg}`);
            return null;
        }
    }

    function applyInitialOptions(openOptions = {}) {
        let stored = null;
        try { const raw = typeof localStorage !== "undefined" ? localStorage.getItem("conversionSettings") : null; if (raw) stored = JSON.parse(raw); } catch (_) {}
        const exp = openOptions.options && typeof openOptions.options === "object" ? openOptions.options : {};
        state.smartConversionDefault = openOptions.smartConversionDefault !== undefined ? Boolean(openOptions.smartConversionDefault) : true;
        state.codecChecked = Boolean(openOptions.codecChecked);
        state.hasInefficientCodec = typeof openOptions.hasInefficientCodec === "boolean" ? openOptions.hasInefficientCodec : undefined;
        state.userTouchedConvert = false;
        if ($("mw-sw-option-convert")) {
            if (exp.convert !== undefined) { $("mw-sw-option-convert").checked = Boolean(exp.convert); state.userTouchedConvert = true; }
            else if (state.codecChecked && typeof state.hasInefficientCodec === "boolean") $("mw-sw-option-convert").checked = Boolean(state.smartConversionDefault && state.hasInefficientCodec);
            else $("mw-sw-option-convert").checked = stored?.seriesOptionConvert !== undefined ? Boolean(stored.seriesOptionConvert) : true;
        }
        // E2-AK4: delete_original respects stored preference; cold-start fallback is strictly false.
        if ($("mw-sw-option-delete")) $("mw-sw-option-delete").checked = exp.delete_original !== undefined ? Boolean(exp.delete_original) : (typeof stored?.seriesOptionDelete === "boolean" ? stored.seriesOptionDelete : false);
        if ($("mw-sw-option-copy-nas")) $("mw-sw-option-copy-nas").checked = exp.copy_to_nas !== undefined ? Boolean(exp.copy_to_nas) : (stored?.seriesOptionCopyNas !== undefined ? Boolean(stored.seriesOptionCopyNas) : true);
        if ($("mw-sw-option-copy-pcloud")) $("mw-sw-option-copy-pcloud").checked = exp.copy_to_pcloud !== undefined ? Boolean(exp.copy_to_pcloud) : Boolean(stored?.seriesOptionCopyPcloud);
        const qVal = String(exp.quality ?? stored?.seriesQualitySlider ?? "60");
        if ($("mw-sw-quality-slider")) $("mw-sw-quality-slider").value = qVal;
        if ($("mw-sw-quality-val")) $("mw-sw-quality-val").textContent = qVal;
        if ($("mw-sw-option-absolute")) $("mw-sw-option-absolute").checked = exp.force_absolute_season_1 !== undefined ? Boolean(exp.force_absolute_season_1) : Boolean(stored?.seriesOptionAbsoluteNumbering);
        if ($("mw-sw-option-anime")) $("mw-sw-option-anime").checked = Boolean(openOptions.isAnime);
        if ($("mw-sw-option-no-profile")) $("mw-sw-option-no-profile").checked = false;
        const explicitSecHint = String(openOptions.secondaryUploadHint || "").trim();
        state.secondaryUploadHint = explicitSecHint || formatSecondaryUploadWizardHint(openOptions.secondaryUploadSettings);
        updateCodecHint();
        updateOptionSubcontainers();
    }

    const postJson = (url, body, ch = null, signal = undefined) => apiJson(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body), signal }, ch);
    const invalidatePreviewPrefetch = () => { state.previewPrefetchKey = ""; state.previewPrefetchData = null; state.previewPrefetchPromise = null; };
    const getVisibleArtTabs = () => ALL_ART_TABS.filter(([id]) => id !== "season_poster" || state.supportsSeasonPosters !== false);
    const getExistingNasBackdrops = () => {
        const list = Array.isArray(state.existingArtwork?.backdrops) ? state.existingArtwork.backdrops.filter(Boolean) : [];
        if (list.length) return list;
        return state.existingArtwork?.backdrop ? [String(state.existingArtwork.backdrop)] : [];
    };
    const hasExistingRole = (r) => (r === "backdrop" ? getExistingNasBackdrops().length > 0 : Boolean(state.existingArtwork?.[r]));
    const defaultRoleSel = (r) => { const m = hasExistingRole(r) ? "keep" : "auto"; return r === "backdrop" ? { mode: m, items: [], explicit: false } : { mode: m, explicit: false }; };
    const defaultSeasonPosterSel = (s) => ({ mode: state.existingArtwork?.season_posters?.[String(s)] ? "keep" : (getActiveMappedSeasons().includes(Number(s)) ? "auto" : "none"), explicit: false });
    const setBackdropItems = (items, { explicit = true } = {}) => {
        if (items.length) state.artSelections.backdrop = { mode: items.length >= 2 ? "multi" : items[0].mode, items, explicit: Boolean(explicit) };
        else if (explicit) state.artSelections.backdrop = { mode: getExistingNasBackdrops().length ? "keep" : "none", items: [], explicit: true };
        else state.artSelections.backdrop = defaultRoleSel("backdrop");
    };
    const syncExistingArtworkDefaults = () => {
        for (const r of ART_ROLES) {
            const cur = state.artSelections[r];
            if (hasExistingRole(r) && (!cur || (!cur.explicit && cur.mode !== "keep"))) state.artSelections[r] = defaultRoleSel(r);
        }
        if (!state.artSelections.season_posters || typeof state.artSelections.season_posters !== "object") state.artSelections.season_posters = {};
        const exSp = state.existingArtwork?.season_posters;
        if (exSp && typeof exSp === "object") {
            for (const sKey of Object.keys(exSp)) {
                const curSp = state.artSelections.season_posters[sKey];
                if (exSp[sKey] && (!curSp || (!curSp.explicit && curSp.mode !== "keep"))) {
                    state.artSelections.season_posters[sKey] = { mode: "keep", explicit: false };
                }
            }
        }
    };

    function applyAutoArtworkPreselection({ roles = ART_ROLES, seasonKey = null, candidates = null } = {}) {
        const candStagedIds = (list) => new Set((Array.isArray(list) ? list : []).map((c) => (c?.staged_id ? String(c.staged_id) : "")).filter(Boolean));
        for (const role of (Array.isArray(roles) ? roles : [])) {
            if (!ART_ROLES.includes(role)) continue;
            const cands = Array.isArray(state.artCandidates?.[`${role}s`]) ? state.artCandidates[`${role}s`] : [];
            const sel = state.artSelections[role] || defaultRoleSel(role);
            if (hasExistingRole(role) && !sel.explicit) {
                state.artSelections[role] = defaultRoleSel(role);
                continue;
            }
            let orphanedStaged = false;
            if (sel.explicit && sel.mode !== "none" && sel.mode !== "upload" && sel.mode !== "keep") {
                const availIds = candStagedIds(cands);
                if (role === "backdrop" && Array.isArray(sel.items) && sel.items.length > 0) {
                    if (sel.items.some((it) => it && it.mode === "staged")) {
                        const surviving = sel.items.filter((it) => it && (it.mode !== "staged" || availIds.has(String(it.id))));
                        if (surviving.length !== sel.items.length) {
                            if (surviving.length > 0) {
                                setBackdropItems(surviving, { explicit: true });
                                continue;
                            }
                            orphanedStaged = true;
                        }
                    }
                } else if (sel.mode === "staged" && sel.id && !availIds.has(String(sel.id))) {
                    orphanedStaged = true;
                }
            }
            if (!sel.explicit || orphanedStaged) {
                if (cands.length > 0) {
                    if (role === "backdrop") {
                        const recCount = Number(state.artCandidates?.recommended_backdrop_count || 0);
                        const pick = recCount >= 2 && cands.length >= 2
                            ? [candidateToArtItem(cands[0]), candidateToArtItem(cands[1])]
                            : [candidateToArtItem(cands[0])];
                        setBackdropItems(pick, { explicit: false });
                    } else {
                        state.artSelections[role] = { ...candidateToArtItem(cands[0]), explicit: false };
                    }
                } else {
                    state.artSelections[role] = defaultRoleSel(role);
                }
            }
        }
        if (seasonKey !== null && seasonKey !== undefined && state.supportsSeasonPosters !== false) {
            const sKey = String(seasonKey), sNum = Number(sKey);
            if (!state.artSelections.season_posters || typeof state.artSelections.season_posters !== "object") state.artSelections.season_posters = {};
            const spCands = Array.isArray(candidates) ? candidates : (state.seasonPosterCandidates[sKey] || []);
            const sel = state.artSelections.season_posters[sKey] || defaultSeasonPosterSel(sNum);
            const isActive = getActiveMappedSeasons().includes(sNum);
            const hasExSp = Boolean(state.existingArtwork?.season_posters?.[sKey]);
            let orphanedStaged = false;
            if (sel.explicit && sel.mode === "staged" && sel.id) {
                const availIds = candStagedIds(spCands);
                if (!availIds.has(String(sel.id))) orphanedStaged = true;
            }
            if (!isActive || hasExSp) {
                if (orphanedStaged) state.artSelections.season_posters[sKey] = defaultSeasonPosterSel(sNum);
                return;
            }
            if (!sel.explicit || orphanedStaged) {
                state.artSelections.season_posters[sKey] = spCands.length > 0
                    ? { ...candidateToArtItem(spCands[0]), explicit: false }
                    : defaultSeasonPosterSel(sNum);
            }
        }
    }

    function parseExistingSeasonLabel(raw) {
        const t = String(raw ?? "").trim();
        if (!t) return null;
        if (/^specials$/i.test(t)) return 0;
        if (/^\d+$/.test(t)) return parseInt(t, 10);
        const m = t.match(/^(?:staffel|season)\s*(\d+)$/i);
        return m ? parseInt(m[1], 10) : null;
    }

    function getExistingNasSeasonSet() {
        const set = new Set();
        for (const lbl of (state.existingSeasons || [])) {
            const n = parseExistingSeasonLabel(lbl);
            if (Number.isFinite(n) && n >= 0) set.add(n);
        }
        for (const k of Object.keys(state.existingArtwork?.season_posters || {})) {
            if (/^\d+$/.test(k) && state.existingArtwork.season_posters[k]) set.add(parseInt(k, 10));
        }
        return set;
    }

    function getActiveMappedSeasons() {
        const set = new Set();
        for (const e of getMappedEpisodeEntries()) {
            const s = parseInt(e.season, 10);
            if (Number.isFinite(s) && s >= 0) set.add(s);
        }
        if (!set.size) set.add(Math.max(0, parseInt(state.season, 10) || 1));
        return Array.from(set).sort((a, b) => a - b);
    }

    function getSelectableArtSeasons() {
        const mapped = getActiveMappedSeasons();
        const set = new Set([...mapped, ...getExistingNasSeasonSet()]);
        for (const k of Object.keys(state.artSelections?.season_posters || {})) {
            if (/^\d+$/.test(k)) set.add(parseInt(k, 10));
        }
        for (const s of mapped) {
            if (s >= 2 && s <= 25) {
                for (let prev = 1; prev < s; prev++) set.add(prev);
            }
        }
        return Array.from(set).sort((a, b) => a - b);
    }

    function ensureActiveArtSeason() {
        const selectable = getSelectableArtSeasons(), mapped = getActiveMappedSeasons();
        if (!state.userPickedArtSeason || !selectable.includes(state.activeArtSeason)) {
            state.activeArtSeason = mapped[0] ?? selectable[0] ?? 1;
        }
        return state.activeArtSeason;
    }

    function getPreferredSeasonPosterFilename(seasonNum) {
        const s = Math.max(0, parseInt(seasonNum, 10) || 0), pad = String(s).padStart(2, "0");
        const srv = String(state.mediaServer || "emby").toLowerCase();
        if (srv === "jellyfin") return s === 0 ? "season-specials-poster.jpg" : `season${pad}-poster.jpg`;
        if (srv === "plex") return s === 0 ? "Staffel 0/season-specials-poster.jpg" : `Staffel ${s}/season${pad}.jpg`;
        return s === 0 ? "season-specials.jpg" : `season${pad}.jpg`;
    }

    function buildExistingNasArtworkUrl(role, extra = {}) {
        const showFolder = normStr($("mw-sw-nas-folder")?.value) || state.nasFolderDetected || state.selectedShow?.name || state.projectName;
        if (!showFolder) return "";
        const qs = new URLSearchParams({ show_folder: showFolder, role });
        const destId = $("mw-sw-nas-destination")?.value || resolveDestId(state.mediaSubtype);
        if (destId) qs.set("nas_destination_id", destId);
        if (extra.season !== undefined && extra.season !== null) qs.set("season", String(extra.season));
        if (extra.episode !== undefined && extra.episode !== null) qs.set("episode", String(extra.episode));
        if (extra.index !== undefined && extra.index !== null) qs.set("index", String(extra.index));
        if (extra.clean_title) qs.set("clean_title", String(extra.clean_title));
        return `/api/series/existing-artwork?${qs.toString()}`;
    }

    function resetArtworkState() {
        Object.assign(state, { activeArtTab: "poster", artCandidates: null, artLoaded: false, artLoading: false, artError: "", artUploadError: "", artSceneOffset: 0, seasonPosterCandidates: {}, seasonPosterLoading: false, activeArtSeason: Math.max(0, parseInt(state.season, 10) || 1), userPickedArtSeason: false, epThumbsLoaded: false, epThumbsLoading: false, epThumbsBusyAll: false });
        for (const r of ART_ROLES) state.artSelections[r] = defaultRoleSel(r);
        state.artSelections.season_posters = {};
        syncExistingArtworkDefaults();
        state.epThumbs.clear(); invalidatePreviewPrefetch();
    }

    function invalidateEpisodeThumb(file = null) {
        if (!file) state.userPickedArtSeason = false;
        if (file) {
            const ep = state.epThumbs.get(file);
            if (ep && ep.source !== "upload") state.epThumbs.delete(file);
            else if (ep) {
                const entry = getMappedEpisodeEntries().find((x) => x.file === file);
                if (entry) state.epThumbs.set(file, { ...ep, ...entry });
            }
        } else {
            for (const [f, ep] of Array.from(state.epThumbs.entries())) {
                if (!ep || ep.source !== "upload") state.epThumbs.delete(f);
            }
        }
        state.epThumbsLoaded = false;
        invalidatePreviewPrefetch();
    }

    function getMappedEpisodeEntries() {
        const isManual = state.selectedShow?.provider === "manual";
        const showTitle = sanitizeTitlePart(normStr($("mw-sw-nas-folder")?.value) || state.nasFolderDetected || normStr(nfoEditor.getValues().title) || state.selectedShow?.name || "");
        const out = [];
        for (const r of state.rowStates.values()) {
            if (r.skipped) continue;
            let s = state.season || 1, e = 1, title = "";
            if (isManual) { s = parseInt(r.manualSeason, 10) || 1; e = parseInt(r.manualEpisode, 10) || 1; title = normStr(r.overrideTitle || r.manualTitle); }
            else if (r.selectedKey && r.selectedKey !== "skip") {
                const ep = state.episodes.find((x) => x.key === r.selectedKey);
                s = ep?.season ?? (state.season || 1); e = ep?.episode ?? (parseInt(r.selectedKey, 10) || 1); title = normStr(r.overrideTitle || ep?.title || "");
                if (r.overrideSeason !== "" && !Number.isNaN(parseInt(r.overrideSeason, 10))) s = parseInt(r.overrideSeason, 10);
                if (r.overrideEpisode !== "" && !Number.isNaN(parseInt(r.overrideEpisode, 10))) e = parseInt(r.overrideEpisode, 10);
            } else continue;
            const code = `S${String(s).padStart(2, "0")}E${String(e).padStart(2, "0")}`, ct = sanitizeTitlePart(title);
            out.push({ file: r.file, season: s, episode: e, title, code, clean_title: ct ? `${showTitle} - ${code} - ${ct}` : `${showTitle} - ${code}` });
        }
        return out;
    }

    function buildArtworkOverrides() {
        const out = {};
        for (const r of ART_ROLES) {
            const s = state.artSelections[r] || defaultRoleSel(r);
            if (s.mode === "keep" || s.mode === "none") out[r] = { mode: s.mode };
            else if (r === "backdrop" && s.items?.length >= 2) out[r] = { mode: "multi", items: s.items.slice(0, MAX_MULTI_BACKDROPS).map(serializeArtItem) };
            else if (r === "backdrop" && s.items?.length === 1) out[r] = serializeArtItem(s.items[0]);
            else if ((s.mode === "upload" && s.data_url) || (s.mode === "staged" && s.id) || (s.mode === "url" && s.url)) out[r] = serializeArtItem(s);
            else out[r] = { mode: hasExistingRole(r) ? "keep" : "auto" };
        }
        if (state.supportsSeasonPosters !== false) {
            const spSel = state.artSelections.season_posters || {}, mappedSet = new Set(getActiveMappedSeasons());
            const allSeasons = Array.from(new Set([
                ...mappedSet,
                ...Object.keys(spSel).map((k) => parseInt(k, 10)).filter((n) => Number.isFinite(n) && n >= 0),
            ])).sort((a, b) => a - b);
            const spOut = {};
            for (const sNum of allSeasons) {
                const sKey = String(sNum);
                const s = spSel[sKey] || defaultSeasonPosterSel(sNum);
                const isExplicit = (s.mode === "upload" && s.data_url) || (s.mode === "staged" && s.id) || (s.mode === "url" && s.url);
                const hasEx = Boolean(state.existingArtwork?.season_posters?.[sKey]);
                if (!mappedSet.has(sNum) && !hasEx && !isExplicit) continue;
                if (s.mode === "keep" || s.mode === "none") spOut[sKey] = { mode: s.mode };
                else if (isExplicit) spOut[sKey] = serializeArtItem(s);
                else spOut[sKey] = { mode: hasEx ? "keep" : "auto" };
            }
            out.season_posters = spOut;
        }
        return out;
    }

    const buildEpisodeArtworkOverrides = (files) => Object.fromEntries(files.map((f) => [f, state.epThumbs.get(f)?.override]).filter(([, o]) => Boolean(o?.mode)));

    function renderSeriesArtworkSummary() {
        const el = $("mw-sw-artwork-summary");
        if (!el) return;
        const ovr = buildArtworkOverrides();
        const exBdCount = getExistingNasBackdrops().length;
        const fmtRole = (spec, isBackdrop = false) => {
            const m = spec?.mode || "auto";
            if (m === "keep") return isBackdrop && exBdCount > 0 ? `${exBdCount} auf NAS behalten` : "auf NAS behalten";
            if (m === "none") return "kein Bild";
            if (m === "auto") return "automatisch";
            if (m === "multi") {
                const n = Array.isArray(spec?.items) ? spec.items.length : 0;
                return n > 1 ? `${n} neu` : "neu";
            }
            return "neu";
        };
        const parts = [
            `Poster ${fmtRole(ovr.poster)}`,
            `Hintergrund ${fmtRole(ovr.backdrop, true)}`,
            `Logo ${fmtRole(ovr.logo)}`,
        ];
        if (state.supportsSeasonPosters !== false && ovr.season_posters && typeof ovr.season_posters === "object") {
            const spEntries = Object.entries(ovr.season_posters)
                .sort(([a], [b]) => Number(a) - Number(b))
                .map(([sKey, spSpec]) => {
                    const sNum = Number(sKey);
                    const sLbl = sNum === 0 ? "Specials" : `S${String(sNum).padStart(2, "0")}`;
                    return `${sLbl} ${fmtRole(spSpec)}`;
                });
            if (spEntries.length) parts.push(`Staffel-Poster ${spEntries.join(", ")}`);
        }
        el.textContent = `Serien-Bilder: ${parts.join(" · ")}`;
    }

    function renderEpisodeThumbsSummary() {
        const el = $("mw-sw-ep-thumbs-summary");
        if (!el) return;
        const isOnline = ["tmdb_tv", "tmdb_tv_en", "tvdb"].includes(String(state.selectedShow?.provider || "").toLowerCase());
        let exOnline = 0, scene = 0, custom = 0;
        for (const e of getMappedEpisodeEntries()) {
            const ep = state.epThumbs.get(e.file);
            if (ep && !ep.loading) { if (ep.customized) custom++; else if (ep.source === "nas" || ep.source === "online") exOnline++; else scene++; }
            else if (isOnline) exOnline++; else scene++;
        }
        el.textContent = `Folgen-Bilder: ${exOnline} vorhanden/Online · ${scene} Video-Szene · ${custom} angepasst`;
        renderSeriesTagsSummary();
    }

    function buildArtworkCandidatesBody(off, seasonParam = null) {
        const nv = nfoEditor.getValues(), pv = state.selectedShow.provider || "manual";
        const body = {
            media_type: state.mediaSubtype === "doku_series" ? "doku_series" : "tv",
            provider: pv,
            show_id: state.selectedShow.id || "",
            tmdb_id: isTmdbTv(pv) ? state.selectedShow.id : (isTmdbTv(state.pairedHit?.provider) ? state.pairedHit.id : ""),
            tvdb_id: pv === "tvdb" ? state.selectedShow.id : (state.pairedHit?.provider === "tvdb" ? state.pairedHit.id : ""),
            query: normStr(nv.title) || state.selectedShow.name || "",
            year: normStr(nv.year),
            project: state.groupFiles ? "" : state.projectName,
            scene_offset: off,
            ...(state.groupFiles?.length ? { files: [state.groupFiles[0]] } : {}),
        };
        if (seasonParam !== null && seasonParam !== undefined && state.supportsSeasonPosters !== false) {
            body.season = Number(seasonParam);
        }
        return body;
    }

    function applyServerSupportFromResponse(data) {
        if (!data || typeof data !== "object") return;
        if (typeof data.media_server === "string" && data.media_server.trim()) {
            state.mediaServer = data.media_server.trim().toLowerCase();
        }
        if (typeof data.supports_season_posters === "boolean") {
            state.supportsSeasonPosters = data.supports_season_posters;
            if (!state.supportsSeasonPosters && state.activeArtTab === "season_poster") {
                state.activeArtTab = "poster";
            }
        }
    }

    async function loadSeriesArtworkCandidates({ sceneOffset = state.artSceneOffset, triggerPreviewPrefetch = false } = {}) {
        if (!state.selectedShow || !fetchImpl) return;
        const off = ((parseInt(sceneOffset, 10) || 0) % 5 + 5) % 5;
        const primarySeason = state.supportsSeasonPosters !== false ? ensureActiveArtSeason() : null;
        Object.assign(state, { artSceneOffset: off, artLoading: true, artError: "" }); renderArtworkShell();
        const body = buildArtworkCandidatesBody(off, primarySeason);
        abortChannel("artwork");
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        if (ctrl) controllers.set("artwork", ctrl);
        try {
            const res = await postJson("/api/artwork/candidates", body, null, ctrl?.signal);
            if (res.stale) return;
            state.artLoading = false;
            if (!res.ok || res.data?.error) state.artError = res.data?.error || `Artwork-Kandidaten fehlgeschlagen (HTTP ${res.status}).`;
            else {
                applyServerSupportFromResponse(res.data);
                state.artCandidates = res.data || { posters: [], backdrops: [], logos: [] };
                const hasSeasonCands = primarySeason !== null && Array.isArray(res.data?.season_posters);
                if (hasSeasonCands) {
                    state.seasonPosterCandidates[String(primarySeason)] = res.data.season_posters;
                }
                state.artLoaded = true;
                applyAutoArtworkPreselection({
                    roles: ART_ROLES,
                    seasonKey: hasSeasonCands ? String(primarySeason) : null,
                });
                invalidatePreviewPrefetch();
            }
            renderArtworkShell();
            if (triggerPreviewPrefetch && state.step === 4) prefetchPreview();
        } catch (err) {
            if (!isAbort(err)) {
                state.artLoading = false;
                state.artError = `Fehler: ${err.message || err}`;
                renderArtworkShell();
                if (triggerPreviewPrefetch && state.step === 4) prefetchPreview();
            }
        }
    }

    async function loadSeasonPosterCandidates(seasonNum, { sceneOffset = state.artSceneOffset, force = false } = {}) {
        if (state.supportsSeasonPosters === false || !state.selectedShow || !fetchImpl) return;
        const sNum = Math.max(0, parseInt(seasonNum, 10) || 0), sKey = String(sNum);
        if (!force && Array.isArray(state.seasonPosterCandidates[sKey])) return;
        const off = ((parseInt(sceneOffset, 10) || 0) % 5 + 5) % 5;
        Object.assign(state, { artSceneOffset: off, seasonPosterLoading: true, artError: "" }); renderArtworkShell();
        const body = buildArtworkCandidatesBody(off, sNum);
        abortChannel("seasonPoster");
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        if (ctrl) controllers.set("seasonPoster", ctrl);
        try {
            const res = await postJson("/api/artwork/candidates", body, null, ctrl?.signal);
            if (res.stale) return;
            state.seasonPosterLoading = false;
            if (!res.ok || res.data?.error) state.artError = res.data?.error || `Staffel-Poster fehlgeschlagen (HTTP ${res.status}).`;
            else {
                applyServerSupportFromResponse(res.data);
                state.seasonPosterCandidates[sKey] = Array.isArray(res.data?.season_posters) ? res.data.season_posters : [];
                applyAutoArtworkPreselection({ roles: [], seasonKey: sKey, candidates: state.seasonPosterCandidates[sKey] });
                invalidatePreviewPrefetch();
            }
            renderArtworkShell();
        } catch (err) { if (!isAbort(err)) { state.seasonPosterLoading = false; state.artError = `Fehler: ${err.message || err}`; renderArtworkShell(); } }
    }

    function applyEpisodeThumbResponse(entry, item, { markCustomized = false } = {}) {
        const prev = state.epThumbs.get(entry.file) || {}, nex = Boolean(item?.nas_exists), src = String(item?.source || "none"), purl = item?.thumb_url || item?.url || null, sid = item?.staged_id ? String(item.staged_id) : null;
        const nasPreviewUrl = item?.nas_preview_url || (nex ? buildExistingNasArtworkUrl("episode_thumb", { season: entry.season, episode: entry.episode, clean_title: entry.clean_title }) : null) || prev.nas_preview_url || null;
        const validSrc = src === "video_scene" || src === "online" ? src : "none";
        if (markCustomized) {
            state.epThumbs.set(entry.file, { ...prev, ...entry, loading: false, error: "", nas_exists: prev.nas_exists ?? nex, nas_preview_url: nasPreviewUrl, source: validSrc, preview_url: purl, staged_id: sid, scene_offset: item?.scene_offset ?? entry.scene_offset ?? 0, hasLoadedScene: true, override: sid ? { mode: "staged", id: sid } : (item?.override || null), customized: true });
            return;
        }
        const resolved = nex ? "nas" : validSrc, ou = item?.online_url || (src === "online" ? item?.url : null) || null;
        const effectivePreview = nex ? (nasPreviewUrl || purl) : purl;
        const ovr = nex ? { mode: "keep" } : (src === "video_scene" && sid ? { mode: "staged", id: sid } : (src === "online" && ou ? { mode: "url", url: ou } : null));
        state.epThumbs.set(entry.file, { ...entry, loading: false, error: "", nas_exists: nex, nas_preview_url: nasPreviewUrl, online_url: ou, online_thumb_url: src === "online" ? purl : null, preview_url: effectivePreview, staged_id: sid, default_staged_id: src === "video_scene" ? sid : null, default_preview_url: effectivePreview, scene_offset: item?.scene_offset ?? 0, hasLoadedScene: src === "video_scene", source: resolved, default_source: resolved, override: ovr, customized: false });
    }

    async function fetchSingleEpThumb(entry, { sceneOffset = 0, forceScene = false, signal = null, channel = null, markCustomized = false } = {}) {
        const seq = state.sessionSeq, body = { project: state.groupFiles ? "" : state.projectName, provider: state.selectedShow?.provider || "manual", show_id: state.selectedShow?.id || "", show_name: normStr(nfoEditor.getValues().title) || state.selectedShow?.name || "", nas_show_folder: normStr($("mw-sw-nas-folder")?.value) || state.nasFolderDetected || "", nas_destination_id: $("mw-sw-nas-destination")?.value || resolveDestId(state.mediaSubtype), scene_offset: sceneOffset, force_scene: Boolean(forceScene), items: [{ file: entry.file, season: entry.season, episode: entry.episode, clean_title: entry.clean_title, scene_offset: sceneOffset, force_scene: Boolean(forceScene) }] };
        const fail = (msg) => { state.epThumbs.set(entry.file, { ...(state.epThumbs.get(entry.file) || entry), loading: false, error: msg }); renderArtworkShell(); };
        try {
            const res = await postJson("/api/artwork/episode-thumbs", body, channel, signal);
            if (res.stale || seq !== state.sessionSeq) return;
            if (!res.ok || res.data?.error) return fail(res.data?.error || `HTTP ${res.status}`);
            applyEpisodeThumbResponse({ ...entry, scene_offset: sceneOffset }, Array.isArray(res.data?.items) ? res.data.items[0] : null, { markCustomized });
            invalidatePreviewPrefetch(); renderArtworkShell();
        } catch (err) { if (!isAbort(err) && seq === state.sessionSeq) fail(`Fehler: ${err.message || err}`); }
    }

    async function runEpThumbPool(targets, busyKey, worker) {
        const seq = state.sessionSeq; abortChannel("epThumbs");
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        if (ctrl) controllers.set("epThumbs", ctrl);
        state[busyKey] = true;
        for (const e of targets) state.epThumbs.set(e.file, { ...(state.epThumbs.get(e.file) || {}), ...e, loading: true, error: "" });
        renderArtworkShell();
        await runPool(targets, MAX_EP_THUMB_CONCURRENCY, (e) => worker(e, ctrl?.signal), () => Boolean(ctrl?.signal?.aborted) || seq !== state.sessionSeq);
        if (seq === state.sessionSeq) { state[busyKey] = false; if (busyKey === "epThumbsLoading") state.epThumbsLoaded = true; renderArtworkShell(); }
    }

    async function loadEpisodeThumbsForMapped() {
        if (!fetchImpl || !state.selectedShow) return;
        const pending = getMappedEpisodeEntries().filter((e) => {
            const ex = state.epThumbs.get(e.file);
            return !ex || (ex.source !== "upload" && (ex.season !== e.season || ex.episode !== e.episode || ex.clean_title !== e.clean_title || (ex.source === "none" && !ex.customized)));
        });
        if (!pending.length) { state.epThumbsLoaded = true; renderArtworkShell(); return; }
        await runEpThumbPool(pending, "epThumbsLoading", (e, signal) => fetchSingleEpThumb(e, { sceneOffset: 0, forceScene: false, signal }));
    }

    async function cycleEpisodeScene(file) {
        const entry = getMappedEpisodeEntries().find((x) => x.file === file);
        if (!entry) return;
        const prev = state.epThumbs.get(file) || { ...entry, scene_offset: 0, hasLoadedScene: false };
        state.epThumbs.set(file, { ...prev, loading: true, error: "" }); state.isDirty = true; renderArtworkShell();
        await fetchSingleEpThumb(entry, { sceneOffset: prev.hasLoadedScene ? ((prev.scene_offset + 1) % 5) : 0, forceScene: true, channel: `epThumb-${file}`, markCustomized: true });
    }

    async function cycleAllVideoScenes() {
        const mapped = getMappedEpisodeEntries(), elig = (fn) => mapped.filter((e) => { const ep = state.epThumbs.get(e.file); return ep && ep.source !== "upload" && ep.override?.mode !== "keep" && fn(ep); });
        const targets = elig((ep) => ep.source === "video_scene" || ep.source === "none"), list = targets.length ? targets : elig(() => true);
        if (!list.length) return;
        state.isDirty = true;
        await runEpThumbPool(list, "epThumbsBusyAll", (e, signal) => { const p = state.epThumbs.get(e.file) || { scene_offset: 0, hasLoadedScene: false }; return fetchSingleEpThumb(e, { sceneOffset: p.hasLoadedScene ? ((p.scene_offset + 1) % 5) : 0, forceScene: true, signal, markCustomized: true }); });
    }

    function resetEpisodeThumb(file) {
        const entry = getMappedEpisodeEntries().find((x) => x.file === file), ep = state.epThumbs.get(file);
        if (!entry || !ep) return;
        state.isDirty = true; invalidatePreviewPrefetch();
        if (ep.nas_exists) state.epThumbs.set(file, { ...ep, source: "nas", preview_url: ep.nas_preview_url || ep.default_preview_url, override: { mode: "keep" }, customized: false, error: "" });
        else if (ep.default_source === "online" && ep.online_url) state.epThumbs.set(file, { ...ep, source: "online", preview_url: ep.online_thumb_url || ep.online_url, override: { mode: "url", url: ep.online_url }, customized: false, hasLoadedScene: false, error: "" });
        else if (ep.default_staged_id) state.epThumbs.set(file, { ...ep, source: "video_scene", scene_offset: 0, hasLoadedScene: true, staged_id: ep.default_staged_id, preview_url: ep.default_preview_url, override: { mode: "staged", id: ep.default_staged_id }, customized: false, error: "" });
        else { state.epThumbs.set(file, { ...ep, loading: true, error: "" }); renderArtworkShell(); fetchSingleEpThumb(entry, { sceneOffset: 0, forceScene: false, channel: `epThumb-${file}` }); return; }
        renderArtworkShell();
    }

    function buildRoleArtworkParts(role) {
        const isSeason = role === "season_poster";
        const activeSeason = isSeason ? ensureActiveArtSeason() : null;
        const sKey = isSeason ? String(activeSeason) : "";
        const seasons = isSeason ? getSelectableArtSeasons() : [];
        const mappedSet = isSeason ? new Set(getActiveMappedSeasons()) : null;
        const nasSeasonSet = isSeason ? getExistingNasSeasonSet() : null;
        const hasCompareSeasons = Boolean(isSeason && seasons.some((s) => !mappedSet.has(s)));
        const sel = isSeason ? ((state.artSelections.season_posters || {})[sKey] || defaultSeasonPosterSel(activeSeason)) : (state.artSelections[role] || defaultRoleSel(role));
        const exBackdrops = role === "backdrop" ? getExistingNasBackdrops() : [];
        const ex = isSeason ? (state.existingArtwork?.season_posters?.[sKey] || null) : (role === "backdrop" ? (exBackdrops[0] || null) : (state.existingArtwork?.[role] || null));
        const cands = isSeason ? (state.seasonPosterCandidates[sKey] || []) : (state.artCandidates?.[`${role}s`] || []);
        const isLoading = isSeason ? (state.seasonPosterLoading || (state.artLoading && !Array.isArray(state.seasonPosterCandidates[sKey]))) : state.artLoading;
        const multi = role === "backdrop" && Array.isArray(sel.items) ? sel.items : [];
        const selKey = role !== "backdrop" && ["url", "staged", "upload"].includes(sel.mode) ? artItemKey(sel) : "";
        const ratioCls = isSeason ? "poster" : role;
        const gridCls = isSeason ? "poster" : role;
        const actBtn = (act, lbl, on) => `<button type="button" class="btn btn-secondary btn-sm mw-sw-art-action-btn${on ? " is-active" : ""}" data-art-role="${role}" data-art-action="${act}" aria-pressed="${on ? "true" : "false"}">${lbl}</button>`;
        const keepBtn = role === "backdrop"
            ? (exBackdrops.length > 1
                ? actBtn("keep", `✓ Vorhandene Bilder auf NAS behalten (${exBackdrops.length})`, sel.mode === "keep")
                : (exBackdrops.length === 1 ? actBtn("keep", `✓ Vorhandenes Bild auf NAS behalten (${escapeHTML(exBackdrops[0])})`, sel.mode === "keep") : ""))
            : (ex ? actBtn("keep", `✓ Vorhandenes Bild auf NAS behalten (${escapeHTML(ex)})`, sel.mode === "keep") : "");
        const sceneBtn = (state.artCandidates?.has_video_scenes || cands.some((c) => c?.staged_id)) ? actBtn("next-scene", `↻ Andere Video-Szene (${state.artSceneOffset + 1}/5)`, false) : "";
        const fmtPill = (s) => {
            const base = s === 0 ? "Specials" : `Staffel ${s}`;
            if (!hasCompareSeasons) return base;
            return mappedSet.has(s) ? `${base} (aktuell)` : (nasSeasonSet.has(s) ? `${base} (auf NAS)` : base);
        };
        const seasonPills = isSeason && seasons.length > 1
            ? `<div class="mw-sw-art-season-pills" role="group" aria-label="Staffel wählen">${seasons.map((s) => `<button type="button" class="mw-sw-art-season-btn${s === activeSeason ? " is-active" : ""}" data-art-season-pick="${s}" aria-pressed="${s === activeSeason ? "true" : "false"}">${escapeHTML(fmtPill(s))}</button>`).join("")}</div>`
            : "";
        const seasonBaseLbl = activeSeason === 0 ? "Specials" : `Staffel ${activeSeason}`;
        const seasonTargetLbl = `Zieldatei (${escapeHTML(SERVER_LABELS[state.mediaServer] || state.mediaServer)}): ${escapeHTML(getPreferredSeasonPosterFilename(activeSeason))}`;
        const seasonHintText = isSeason && !mappedSet.has(activeSeason)
            ? (["url", "staged", "upload"].includes(sel.mode)
                ? `${seasonBaseLbl} (wird mit angepasst) · ${seasonTargetLbl}`
                : `${seasonBaseLbl} (Vergleich / Bestand) · ${seasonTargetLbl} — bleibt unverändert, solange du kein Bild wählst`)
            : `${seasonBaseLbl} · ${seasonTargetLbl}`;
        const roleHint = role === "poster"
            ? `<div class="mw-sw-art-role-hint">Hauptposter für die gesamte Serie (nicht das Staffelposter).</div>`
            : isSeason
                ? `<div class="mw-sw-art-role-hint">${seasonHintText}</div>`
                : "";
        const bdCountText = sel.mode === "keep" && exBackdrops.length
            ? `Auf NAS behalten: ${exBackdrops.length}`
            : `Ausgewählt: ${multi.length} / ${MAX_MULTI_BACKDROPS}`;
        const toolbar = `${roleHint}<div class="mw-sw-art-toolbar">${seasonPills}${keepBtn}${actBtn("none", "Kein neues Bild laden", sel.mode === "none")}<label class="btn btn-secondary btn-sm mw-sw-art-upload-label">Eigenes Bild hochladen<input type="file" class="mw-sw-art-upload-input" data-art-role="${role}" accept="${IMG_ACCEPT}"></label>${sceneBtn}${role === "backdrop" ? `<span class="mw-sw-chip mw-sw-chip-neutral" id="mw-sw-art-backdrop-count">${bdCountText}</span>` : ""}</div>`;

        const tile = (src, alt, attr, isSel, order, bCls, badge, meta) => `<button type="button" class="mw-sw-art-tile${isSel ? " selected" : ""}" data-art-role="${role}" ${attr} aria-pressed="${isSel ? "true" : "false"}"><div class="mw-sw-art-thumb-wrap mw-sw-art-ratio-${ratioCls}"><img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" loading="lazy">${isSel ? `<span class="mw-sw-art-order-badge">${order}</span>` : ""}</div><div class="mw-sw-art-meta"><span class="mw-sw-chip ${bCls}">${escapeHTML(badge)}</span>${meta ? `<span class="mw-sw-art-dims">${escapeHTML(meta)}</span>` : ""}</div></button>`;
        let nasCard = "";
        if (role === "backdrop" && exBackdrops.length) {
            nasCard = exBackdrops.map((filename, idx) => {
                const u = buildExistingNasArtworkUrl("backdrop", { index: idx });
                return u ? tile(u, `Aktuell auf NAS (${filename})`, `data-art-action="keep" data-nas-backdrop-idx="${idx}"`, sel.mode === "keep", "✓", "mw-sw-chip-ok", "✓ Aktuell auf NAS", filename) : "";
            }).join("");
        } else if (ex) {
            const nasUrl = buildExistingNasArtworkUrl(role, isSeason ? { season: activeSeason } : {});
            if (nasUrl) nasCard = tile(nasUrl, `Aktuell auf NAS (${ex})`, `data-art-action="keep"`, sel.mode === "keep", "✓", "mw-sw-chip-ok", "✓ Aktuell auf NAS", ex);
        }
        const uploads = role === "backdrop" ? multi.map((it, i) => ({ it, o: i + 1 })).filter(({ it }) => it.mode === "upload") : (sel.mode === "upload" && sel.data_url ? [{ it: sel, o: "✓" }] : []);
        const upCards = uploads.map(({ it, o }) => tile(it.data_url, "Eigener Upload", `data-art-upload-key="${escapeHTML(artItemKey(it))}"`, true, o, "mw-sw-chip-ok", "Eigener Upload", "")).join("");
        const tiles = cands.map((c, idx) => {
            const it = candidateToArtItem(c), k = artItemKey(it), oi = role === "backdrop" ? multi.findIndex((m) => artItemKey(m) === k) : -1, isSel = role === "backdrop" ? oi >= 0 : (selKey && selKey === k);
            return tile(it.thumb_url, `${ART_LABELS[role]} ${idx + 1}`, `data-art-idx="${idx}"`, isSel, role === "backdrop" ? oi + 1 : "✓", "mw-sw-chip-neutral", c.source === "tvdb" ? "TVDB" : c.source === "tmdb" ? "TMDb" : (c.source_label || (c.staged_id ? "Video-Szene" : "Online")), [c.width && c.height ? `${c.width}×${c.height}` : "", c.lang ? String(c.lang).toUpperCase() : ""].filter(Boolean).join(" · "));
        }).join("");
        const gridBody = isLoading
            ? `<div class="mw-wizard-loading">Lade Artwork-Kandidaten...</div>`
            : (!cands.length && !upCards && !nasCard ? `<div class="mw-wizard-result-empty">Keine automatischen Kandidaten gefunden.</div>` : `<div class="mw-sw-art-grid mw-sw-art-grid-${gridCls}">${nasCard}${upCards}${tiles}</div>`);
        const body = `${sel.mode === "none" ? `<div class="mw-sw-info-banner">Kein neues ${ART_LABELS[role]} wird geladen — vorhandene NAS-Bilder bleiben unberührt.</div>` : ""}${state.artError || state.artUploadError ? `<div class="mw-sw-inline-error" role="alert">${escapeHTML(state.artUploadError || state.artError)}</div>` : ""}${gridBody}`;
        return { toolbar, body };
    }

    function buildEpisodesArtworkParts() {
        const mapped = getMappedEpisodeEntries();
        if (!mapped.length) return { toolbar: "", body: `<div class="mw-wizard-result-empty">Keine zugeordneten Folgen vorhanden.</div>` };
        const pv = String(state.selectedShow?.provider || "").toLowerCase(), oLbl = isTmdbTv(pv) ? "TMDb" : (pv === "tvdb" ? "TVDB" : "Online");
        const cards = mapped.map((e) => {
            const ep = state.epThumbs.get(e.file), sf = escapeHTML(e.file), dis = ep?.loading ? " disabled" : "";
            const [bCls, bTxt] = !ep || ep.loading ? ["mw-sw-chip-neutral", "○ Wird geladen..."] : ep.source === "upload" ? ["mw-sw-chip-ok", "⬆ Eigener Upload"] : ep.source === "nas" ? ["mw-sw-chip-ok", "✓ Bereits auf NAS"] : ep.source === "online" ? ["mw-sw-chip-ok", `★ ${oLbl}`] : ep.source === "video_scene" ? ["mw-sw-chip-neutral", `🎬 Video-Szene (${(ep.scene_offset || 0) + 1}/5)`] : ["mw-sw-chip-muted", "○ Kein Bild"];
            const frame = ep?.loading ? `<div class="mw-sw-ep-thumb-placeholder">Lade Vorschaubild...</div>` : (ep?.preview_url ? `<img src="${escapeHTML(ep.preview_url)}" alt="${escapeHTML(`${e.code} ${e.title}`)}" loading="lazy">` : `<div class="mw-sw-ep-thumb-placeholder">${ep?.source === "nas" ? "Vorhandenes NAS-Bild bleibt erhalten" : "Kein Vorschaubild"}</div>`);
            return `<article class="mw-sw-ep-thumb-card" data-file="${sf}"><div class="mw-sw-ep-thumb-frame">${frame}</div><div class="mw-sw-ep-thumb-head"><span class="mw-sw-ep-thumb-title">${escapeHTML(e.code)}${e.title ? `: ${escapeHTML(e.title)}` : ""}</span><span class="mw-sw-chip ${bCls}">${escapeHTML(bTxt)}</span></div>${ep?.error ? `<div class="mw-sw-inline-error" role="alert">${escapeHTML(ep.error)}</div>` : ""}<div class="mw-sw-ep-thumb-actions"><button type="button" class="btn btn-secondary btn-xs mw-sw-ep-thumb-next-btn" data-file="${sf}"${dis}>↻ Andere Szene</button><label class="btn btn-secondary btn-xs mw-sw-ep-thumb-upload-label">Bild hochladen<input type="file" class="mw-sw-ep-thumb-upload-input" data-file="${sf}" accept="${IMG_ACCEPT}"></label><button type="button" class="btn btn-secondary btn-xs mw-sw-ep-thumb-reset-btn" data-file="${sf}"${dis}>↺ Standard</button></div></article>`;
        }).join("");
        const toolbar = `<div class="mw-sw-art-toolbar mw-sw-ep-thumbs-toolbar"><span class="mw-sw-ep-thumbs-meta">${mapped.length} Folge(n) im Staffel-Raster</span><button type="button" id="mw-sw-ep-thumbs-next-all" class="btn btn-secondary btn-sm"${state.epThumbsLoading || state.epThumbsBusyAll ? " disabled" : ""}>↻ Alle Video-Szenen wechseln</button></div>`;
        return { toolbar, body: `<div class="mw-sw-ep-thumbs-grid">${cards}</div>` };
    }

    function renderArtworkShell() {
        const host = $("mw-sw-artwork-shell");
        if (!host) return;
        const visTabs = getVisibleArtTabs();
        if (!visTabs.some(([id]) => id === state.activeArtTab)) state.activeArtTab = "poster";
        const tabs = visTabs.map(([id, lbl]) => `<button type="button" id="mw-sw-art-tab-${id}" class="mw-wizard-tab mw-sw-art-tab${state.activeArtTab === id ? " active" : ""}" role="tab" aria-selected="${state.activeArtTab === id ? "true" : "false"}" aria-controls="mw-sw-art-panel" data-art-tab="${id}">${lbl}</button>`).join("");
        const spCands = Object.values(state.seasonPosterCandidates || {}).flat();
        const allC = [...(state.artCandidates?.posters || []), ...(state.artCandidates?.backdrops || []), ...(state.artCandidates?.logos || []), ...spCands];
        const attr = [allC.some((c) => c?.source === "tmdb" || /image\.tmdb\.org/i.test(c?.url || "")) ? "TMDb (themoviedb.org)" : "", allC.some((c) => c?.source === "tvdb" || /thetvdb\.com/i.test(c?.url || "")) ? "TheTVDB (thetvdb.com)" : ""].filter(Boolean);
        const parts = state.activeArtTab === "episodes" ? buildEpisodesArtworkParts() : buildRoleArtworkParts(state.activeArtTab);
        host.innerHTML = `<div class="mw-sw-art-sticky-head"><div class="mw-sw-art-tabs" role="tablist" aria-label="Serien-Artwork-Kategorien">${tabs}</div>${parts.toolbar}</div><div id="mw-sw-art-panel" class="mw-sw-art-panel" role="tabpanel" tabindex="-1" aria-labelledby="mw-sw-art-tab-${escapeHTML(state.activeArtTab)}"><div id="mw-sw-art-scroll-body" class="mw-sw-art-scroll-body">${parts.body}</div></div><div id="mw-sw-art-attribution" class="mw-sw-art-attribution${attr.length ? "" : " hidden"}">${attr.length ? `Bildquellen: ${escapeHTML(attr.join(" · "))}` : ""}</div>`;
    }

    function switchArtTab(tab, focusTab = false) {
        const visTabs = getVisibleArtTabs();
        if (!tab || !visTabs.some(([id]) => id === tab)) return;
        state.activeArtTab = tab; state.artUploadError = ""; renderArtworkShell();
        const scrollBody = $("mw-sw-art-scroll-body");
        if (scrollBody) scrollBody.scrollTop = 0;
        const swBody = overlay.querySelector?.(".mw-sw-body");
        if (swBody) swBody.scrollTop = 0;
        safeFocusNoScroll(focusTab ? $(`mw-sw-art-tab-${tab}`) : $("mw-sw-art-panel"));
        if (tab === "episodes" && !state.epThumbsLoading) loadEpisodeThumbsForMapped();
        if (tab === "season_poster") loadSeasonPosterCandidates(ensureActiveArtSeason());
    }

    function updateStepUI(focusActive = true) {
        const cur = state.step;
        overlay.querySelectorAll(".mw-wizard-panel").forEach((p) => {
            const act = parseInt(p.getAttribute("data-step-panel") || "0", 10) === cur;
            p.classList.toggle("active", act);
            p.classList.toggle("hidden", !act);
        });
        overlay.querySelectorAll("#mw-sw-stepper .mw-wizard-step").forEach((btn) => {
            const s = parseInt(btn.getAttribute("data-step") || "0", 10);
            btn.classList.toggle("active", s === cur);
            btn.classList.toggle("completed", s < cur);
            if (s === cur) btn.setAttribute("aria-current", "step"); else btn.removeAttribute("aria-current");
            const dot = btn.querySelector(".step-dot");
            dot?.classList.toggle("active", s === cur);
            dot?.classList.toggle("completed", s < cur);
        });
        $("mw-sw-btn-back")?.classList.toggle("hidden", cur <= 1);
        $("mw-sw-btn-next")?.classList.toggle("hidden", cur >= 5);
        $("mw-sw-btn-execute")?.classList.toggle("hidden", cur !== 5);
        $("mw-sw-fasttrack-banner")?.classList.toggle("hidden", !(cur === 3 && state.fasttrackActive));
        if (cur === 4) renderArtworkShell();
        if (focusActive) safeFocusNoScroll($(({ 1: "mw-sw-search-input", 2: "mw-sw-nas-folder", 3: "mw-sw-season-input", 4: "mw-sw-btn-next", 5: "mw-sw-btn-execute" })[cur]));
    }

    const hasMappedEpisode = () => Array.from(state.rowStates.values()).some((r) => !r.skipped && (state.selectedShow?.provider === "manual" || (r.selectedKey && r.selectedKey !== "skip")));
    const getRow = (idx) => Array.from(state.rowStates.values())[Number(idx)] || null;

    function goToStep(nextStep, { skipPreviewLoad = false } = {}) {
        const clamped = Math.max(1, Math.min(5, parseInt(nextStep, 10) || 1));
        clearError();
        if (clamped >= 2 && !state.selectedShow) { showError("Bitte zuerst eine Serie auswählen oder den Manuell-Modus aktivieren."); return; }
        if (clamped >= 4 && !hasMappedEpisode()) { showError("Bitte mindestens eine Folge zuordnen (nicht alle überspringen)."); return; }
        state.step = clamped;
        if (clamped === 4) syncExistingArtworkDefaults();
        updateStepUI(true);
        if (clamped === 3 && state.selectedShow?.provider !== "manual" && state.episodes.length === 0) loadEpisodesAndMatch();
        if (clamped === 4) {
            let startedCandidates = false;
            if (!state.artLoaded && !state.artLoading) {
                startedCandidates = true;
                loadSeriesArtworkCandidates({ triggerPreviewPrefetch: true });
            }
            if (state.activeArtTab === "season_poster" && state.supportsSeasonPosters !== false) loadSeasonPosterCandidates(ensureActiveArtSeason());
            if (state.activeArtTab === "episodes" && !state.epThumbsLoading) loadEpisodeThumbsForMapped();
            if (!startedCandidates && !state.artLoading) prefetchPreview();
        }
        if (clamped === 5) {
            if (!skipPreviewLoad) loadPreview();
            refreshSeriesSizeEstimate();
        }
    }

    function initRowStates() {
        state.rowStates.clear();
        const vids = state.files.filter(isVideoFile);
        const list = vids.length ? vids : state.files.filter((f) => f && !String(f).endsWith("/"));
        list.forEach((file, idx) => {
            const m = guessSeasonAndEpisode(file)?.match(/^S(\d+)E(\d+)$/i);
            state.rowStates.set(file, {
                file, selectedKey: "", skipped: false,
                manualSeason: m ? parseInt(m[1], 10) : (state.season || 1),
                manualEpisode: m ? parseInt(m[2], 10) : (guessEpisodeNumber(file) || idx + 1),
                manualTitle: cleanFilenameForManualTitle(file), manualPlot: "",
                overrideTitle: "", overrideSeason: "", overrideEpisode: "", overrideAired: "", overridePlot: "",
                mediathekUrl: "", mediathekStatus: "", mediathekError: "", duplicate: null,
            });
        });
    }

    function renderEpisodeRows() {
        const tbody = $("mw-sw-ep-tbody");
        if (!tbody) return;
        const isManual = state.selectedShow?.provider === "manual";
        const q = normStr($("mw-sw-ep-filter")?.value).toLowerCase();
        const eps = q ? state.episodes.filter((ep) => ep.label.toLowerCase().includes(q) || ep.code.toLowerCase().includes(q)) : state.episodes;
        const rows = Array.from(state.rowStates.values());
        if (!rows.length) { tbody.innerHTML = `<tr><td colspan="4" class="text-muted">Keine Videodateien gefunden.</td></tr>`; return; }
        tbody.innerHTML = rows.map((r, i) => {
            const sf = escapeHTML(r.file);
            let mapHtml;
            if (isManual) {
                const dis = r.skipped ? " disabled" : "";
                mapHtml = `<div class="mw-sw-manual-ep-grid"><input type="number" class="mw-wizard-input mw-sw-manual-s" data-idx="${i}" min="0" value="${escapeHTML(r.manualSeason)}" aria-label="Staffel für ${sf}"${dis}><input type="number" class="mw-wizard-input mw-sw-manual-e" data-idx="${i}" min="0" value="${escapeHTML(r.manualEpisode)}" aria-label="Folge für ${sf}"${dis}><input type="text" class="mw-wizard-input mw-sw-manual-t" data-idx="${i}" value="${escapeHTML(r.manualTitle)}" placeholder="Folgentitel" aria-label="Folgentitel für ${sf}"${dis}></div>`;
            } else {
                const cur = r.skipped ? "skip" : (r.selectedKey || "skip"), seen = new Set();
                const opts = [`<option value="skip"${cur === "skip" ? " selected" : ""}>-- Überspringen --</option>`];
                for (const ep of eps) { seen.add(ep.key); opts.push(`<option value="${escapeHTML(ep.key)}"${cur === ep.key ? " selected" : ""}>${escapeHTML(ep.label)}</option>`); }
                if (cur !== "skip" && !seen.has(cur)) { const m = state.episodes.find((ep) => ep.key === cur); if (m) opts.push(`<option value="${escapeHTML(m.key)}" selected>${escapeHTML(m.label)}</option>`); }
                mapHtml = `<select class="mw-wizard-select mw-sw-ep-select" data-idx="${i}" aria-label="Episode für ${sf}">${opts.join("")}</select>`;
            }
            const bid = `mw-sw-dup-${i}`;
            const chip = r.skipped ? `<span class="mw-sw-chip mw-sw-chip-muted">⏭ Übersprungen</span>`
                : r.duplicate ? `<button type="button" id="${bid}" class="mw-sw-chip mw-sw-chip-warn duplicate-badge" data-existing-path="${escapeHTML(r.duplicate.path || "")}" data-existing-filename="${escapeHTML(r.duplicate.filename || "")}" data-new-file="${sf}" data-badge-id="${bid}">⚠ Duplikat auf NAS</button>`
                : (isManual || (r.selectedKey && r.selectedKey !== "skip")) ? `<span class="mw-sw-chip mw-sw-chip-ok">✓ Zugeordnet</span>`
                : `<span class="mw-sw-chip mw-sw-chip-neutral">○ Offen</span>`;
            const hasOvr = Boolean(r.overrideTitle || r.overrideSeason || r.overrideEpisode || r.overrideAired || r.overridePlot || r.mediathekUrl);
            const medMsg = r.mediathekError ? `<div class="mw-sw-inline-error" role="alert">${escapeHTML(r.mediathekError)}</div>` : (r.mediathekStatus ? `<div class="mw-sw-inline-ok" role="status">${escapeHTML(r.mediathekStatus)}</div>` : "");
            return `<tr class="mw-sw-ep-row${r.skipped ? " is-skipped" : ""}" data-file="${sf}" data-idx="${i}">
<td class="mw-sw-file-cell"><span class="mw-sw-filename" title="${sf}">${sf}</span></td>
<td class="mw-sw-map-cell">${mapHtml}</td><td class="mw-sw-status-cell">${chip}</td>
<td class="mw-sw-actions-cell"><div class="mw-sw-row-btns">
  <button type="button" class="btn btn-secondary btn-xs mw-sw-skip-btn" data-idx="${i}" aria-pressed="${r.skipped ? "true" : "false"}">${r.skipped ? "Aktivieren" : "Überspringen"}</button>
  <details class="mw-sw-ep-details"${hasOvr ? " open" : ""}><summary class="mw-sw-details-summary">Details${hasOvr ? " •" : ""}</summary><div class="mw-sw-override-panel">
    <div class="mw-sw-override-grid">
      <label>Folgentitel<input type="text" class="mw-wizard-input mw-sw-ovr-title" data-idx="${i}" value="${escapeHTML(r.overrideTitle)}" placeholder="Eigener Titel"></label>
      <label>Staffel-Override<input type="number" class="mw-wizard-input mw-sw-ovr-season" data-idx="${i}" min="0" value="${escapeHTML(r.overrideSeason)}" placeholder="Auto"></label>
      <label>Folgen-Override<input type="number" class="mw-wizard-input mw-sw-ovr-episode" data-idx="${i}" min="0" value="${escapeHTML(r.overrideEpisode)}" placeholder="Auto"></label>
      <label>Ausstrahlung<input type="text" class="mw-wizard-input mw-sw-ovr-aired" data-idx="${i}" value="${escapeHTML(r.overrideAired)}" placeholder="JJJJ-MM-TT"></label>
    </div>
    <label class="mw-sw-ovr-plot-label">Folgen-Handlung<textarea class="mw-wizard-textarea mw-sw-ovr-plot" data-idx="${i}" rows="2" placeholder="Optionale Beschreibung...">${escapeHTML(r.overridePlot)}</textarea></label>
    <div class="mw-sw-mediathek-row"><input type="url" class="mw-wizard-input mw-sw-ovr-url" data-idx="${i}" value="${escapeHTML(r.mediathekUrl)}" placeholder="Mediathek-URL für diese Folge..."><button type="button" class="btn btn-secondary btn-xs mw-sw-ovr-url-btn" data-idx="${i}">Von URL laden</button></div>${medMsg}
  </div></details></div></td></tr>`;
        }).join("");
    }

    async function resolveEpisodeMediathekUrl(idx) {
        const row = getRow(idx);
        if (!row) return;
        const url = normStr(row.mediathekUrl);
        row.mediathekError = ""; row.mediathekStatus = "";
        if (!URL_INPUT_RE.test(url)) { row.mediathekError = "Bitte eine gültige http(s)-Mediathek-URL eingeben."; renderEpisodeRows(); return; }
        try {
            const res = await apiJson(`/api/search?type=tv&q=${encodeURIComponent(url)}`, {}, `epUrl-${idx}`);
            if (res.stale) return;
            if (!res.ok) { row.mediathekError = res.data?.error || `Abruf fehlgeschlagen (HTTP ${res.status}).`; renderEpisodeRows(); return; }
            const hit = Array.isArray(res.data) ? res.data[0] : null;
            if (!hit || (!hit.name && !hit.title)) { row.mediathekError = "Für diese Mediathek-URL wurden keine Episoden-Metadaten gefunden."; renderEpisodeRows(); return; }
            const cleaned = cleanSeriesName(hit.title || hit.name);
            if (cleaned) { row.overrideTitle = cleaned; if (state.selectedShow?.provider === "manual") row.manualTitle = cleaned; }
            if (hit.release_date && !row.overrideAired) row.overrideAired = String(hit.release_date);
            if (hit.plot && !row.overridePlot) row.overridePlot = String(hit.plot);
            row.mediathekStatus = `Übernommen: ${cleaned || hit.name}`;
            state.isDirty = true;
            invalidateEpisodeThumb(row.file);
            renderEpisodeRows();
        } catch (err) {
            if (!isAbort(err)) { row.mediathekError = `Verbindungsfehler beim URL-Abruf: ${err.message || err}`; renderEpisodeRows(); }
        }
    }

    async function checkDuplicateForRow(row) {
        if (!row || !fetchImpl || row.skipped || !state.selectedShow) return;
        let s = state.season || 1, e = null;
        if (state.selectedShow.provider === "manual") { s = parseInt(row.manualSeason, 10); e = parseInt(row.manualEpisode, 10); }
        else if (row.selectedKey && row.selectedKey !== "skip") {
            const ep = state.episodes.find((x) => x.key === row.selectedKey);
            if (ep) { s = ep.season; e = ep.episode; }
            else {
                const m = String(row.selectedKey).match(/^S(\d+)E(\d+)$/i);
                if (m) { s = parseInt(m[1], 10); e = parseInt(m[2], 10); } else if (/^\d+$/.test(row.selectedKey)) e = parseInt(row.selectedKey, 10);
            }
        }
        if (row.overrideSeason !== "" && !Number.isNaN(parseInt(row.overrideSeason, 10))) s = parseInt(row.overrideSeason, 10);
        if (row.overrideEpisode !== "" && !Number.isNaN(parseInt(row.overrideEpisode, 10))) e = parseInt(row.overrideEpisode, 10);
        if (!Number.isFinite(s) || !Number.isFinite(e) || e <= 0) { row.duplicate = null; return; }
        try {
            const res = await apiJson("/api/check-nas-duplicate", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ season: s, episode: e, show_name: state.selectedShow.name, nas_show_folder: normStr($("mw-sw-nas-folder")?.value) || state.nasFolderDetected || "", nas_destination_id: $("mw-sw-nas-destination")?.value || resolveDestId(state.mediaSubtype) }),
            });
            if (!res.stale && res.ok) row.duplicate = res.data?.duplicate || null;
        } catch (err) { if (!isAbort(err)) console.error("NAS duplicate check failed:", err); }
    }

    async function loadEpisodesAndMatch({ autoMatch = true } = {}) {
        if (!state.selectedShow) return;
        invalidateEpisodeThumb();
        if (state.selectedShow.provider === "manual") {
            state.episodes = [];
            if ($("mw-sw-ep-status")) $("mw-sw-ep-status").textContent = "Manuell-Modus: Staffel, Folge und Titel direkt eintragen.";
            renderEpisodeRows();
            return;
        }
        if ($("mw-sw-ep-status")) $("mw-sw-ep-status").textContent = "Lade Episoden...";
        const sp = state.allSeasons ? "all" : String(state.season || 1);
        try {
            const res = await apiJson(`/api/fetch-episodes?provider=${encodeURIComponent(state.selectedShow.provider)}&show_id=${encodeURIComponent(state.selectedShow.id)}&season=${encodeURIComponent(sp)}`, {}, "episodes");
            if (res.stale) return;
            if (!res.ok || res.data?.error) { showError(res.data?.error || `Episoden konnten nicht geladen werden (HTTP ${res.status}).`); state.episodes = []; renderEpisodeRows(); return; }
            state.episodes = normalizeEpisodesMap(res.data, state.season);
            if ($("mw-sw-ep-status")) $("mw-sw-ep-status").textContent = `${state.episodes.length} Episoden geladen.`;
            if (autoMatch && state.episodes.length > 0) await runAutoMatch(); else renderEpisodeRows();
        } catch (err) { if (!isAbort(err)) showError(`Fehler beim Laden der Episoden: ${err.message || err}`); }
    }

    async function runAutoMatch() {
        if (!state.selectedShow || state.selectedShow.provider === "manual" || !state.rowStates.size) return;
        const seq = state.sessionSeq;
        try {
            const res = await apiJson("/api/match-episodes", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ provider: state.selectedShow.provider, show_id: state.selectedShow.id, season: state.allSeasons ? "all" : String(state.season || 1), filenames: Array.from(state.rowStates.keys()) }),
            }, "match");
            if (res.stale) return;
            if (res.ok && res.data) {
                const matches = (res.data.matches && typeof res.data.matches === "object") ? res.data.matches : res.data;
                for (const [file, row] of state.rowStates.entries()) {
                    const mk = matches[file];
                    if (mk !== undefined && mk !== null && String(mk) !== "skip") { row.selectedKey = String(mk); row.skipped = false; }
                    else if (!row.selectedKey) { const g = guessEpisodeNumber(file); const fb = g !== null ? state.episodes.find((ep) => ep.episode === g) : null; if (fb) row.selectedKey = fb.key; }
                }
            }
        } catch (err) { if (!isAbort(err)) console.error("Auto-match failed:", err); }
        if (seq !== state.sessionSeq) return;
        invalidateEpisodeThumb();
        renderEpisodeRows();
        await Promise.all(Array.from(state.rowStates.values()).map((r) => checkDuplicateForRow(r)));
        if (seq === state.sessionSeq) renderEpisodeRows();
    }

    async function loadShowMetadata(show, paired = null, { preserveExistingNfo = false } = {}) {
        if (!show) return;
        if ($("mw-sw-selected-info")) $("mw-sw-selected-info").textContent = show.name || "";
        if ($("mw-sw-provider-badge")) $("mw-sw-provider-badge").textContent = formatProviderLabel(show.provider) + (paired ? ` + ${formatProviderLabel(paired.provider)}` : "");
        if (show.provider === "manual") {
            nfoEditor.clearProviderComparison();
            resetCollectionsMatchContext();
            nfoEditor.setValues({ title: show.name || cleanSeriesName(state.groupName || state.projectName), year: "", plot: "", fsk: "", genres: [] }, true);
            updateExistingNfoNote();
            return;
        }
        const applyEx = () => {
            if (preserveExistingNfo && state.existingNfo) nfoEditor.setValues({ title: state.existingNfo.title || show.name || "", year: state.existingNfo.year || "", plot: state.existingNfo.plot || "", fsk: state.existingNfo.fsk || "", genres: normGenres(state.existingNfo.genres) }, true);
        };
        if (preserveExistingNfo && state.existingNfo) { nfoEditor.clearProviderComparison(); applyEx(); updateExistingNfoNote(); }
        const spec = [{ provider: show.provider, show_id: String(show.id) }];
        if (paired?.provider && paired?.id) spec.push({ provider: paired.provider, show_id: String(paired.id) });
        try {
            const res = await apiJson("/api/metadata/fetch", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ media_type: "tv", providers: spec, project_name: state.projectName || state.groupName || "", include_suggestions: true }),
            }, "metadata");
            if (res.stale || !res.ok || !res.data) return;
            if (res.data.providers && typeof res.data.providers === "object") {
                nfoEditor.setProviderComparison(res.data);
                applyEx();
                applyMatchMetadata(res.data);
            } else if (!res.data.error) {
                if (!preserveExistingNfo) {
                    nfoEditor.setValues({ title: res.data.title || show.name || "", year: res.data.year || "", plot: res.data.plot || "", fsk: res.data.fsk || "", genres: normGenres(res.data.genres) }, true);
                }
                applyMatchMetadata(res.data);
            }
            updateExistingNfoNote();
        } catch (err) { if (!isAbort(err)) console.error("Series metadata fetch failed:", err); }
    }

    async function selectShowHit(show, { paired = null, preserveExistingNfo = false, jumpToStep = 2, markDirty = false } = {}) {
        if (!show) return;
        state.selectedShow = { id: String(show.id ?? ""), name: cleanSeriesName(show.name || show.title || ""), provider: String(show.provider || "tmdb_tv"), mw_data: show.mw_data || null };
        state.pairedHit = paired || findCounterpartHit(show, state.searchResults);
        state.episodes = [];
        resetArtworkState();
        if (markDirty) state.isDirty = true;
        if ($("mw-sw-nas-folder") && !$("mw-sw-nas-folder").value && state.nasFolderDetected) $("mw-sw-nas-folder").value = state.nasFolderDetected;
        if (collectionsPicker && Array.isArray(show.metadata_collections) && show.metadata_collections.length) {
            state.originalCollections = normalizeCollectionsSelection(show.metadata_collections);
            collectionsPicker.setSelected(state.originalCollections);
        }
        await loadShowMetadata(state.selectedShow, state.pairedHit, { preserveExistingNfo });
        state.step = jumpToStep;
        updateStepUI(true);
        if (jumpToStep === 3) await loadEpisodesAndMatch({ autoMatch: true });
    }

    function activateFasttrack(show, title, season, opts = {}) {
        state.season = season;
        if ($("mw-sw-season-input")) $("mw-sw-season-input").value = String(season);
        state.fasttrackActive = true;
        state.fasttrackSeason = season;
        if ($("mw-sw-fasttrack-text")) $("mw-sw-fasttrack-text").textContent = `Serie erkannt: ${title} · Staffel ${season}`;
        return selectShowHit(show, { preserveExistingNfo: Boolean(state.existingNfo), jumpToStep: 3, markDirty: Boolean(opts.markDirty) });
    }

    async function runSearch(rawQuery) {
        const q = normStr(rawQuery);
        updateGoogleLink(q);
        if (!q) return;
        clearError();
        if ($("mw-sw-search-results")) $("mw-sw-search-results").innerHTML = `<div class="mw-wizard-loading">Suche läuft...</div>`;
        try {
            const res = await apiJson(`/api/search?type=tv&q=${encodeURIComponent(q)}${state.mediaSubtype === "doku_series" ? "&is_doku=true" : ""}`, {}, "search");
            if (res.stale) return;
            if (!res.ok || res.data?.error) { showError(res.data?.error || `Suche fehlgeschlagen (HTTP ${res.status}).`); if ($("mw-sw-search-results")) $("mw-sw-search-results").innerHTML = ""; return; }
            state.searchResults = Array.isArray(res.data) ? res.data : [];
            const box = $("mw-sw-search-results");
            if (!box) return;
            box.innerHTML = state.searchResults.length === 0
                ? `<div class="mw-wizard-result-empty">Keine Treffer gefunden. Nutze den Direkt-Link, Google ↗ oder „Manuell eintragen“.</div>`
                : state.searchResults.map((it, idx) => {
                    const pair = findCounterpartHit(it, state.searchResults);
                    const pBadge = pair ? `<span class="mw-sw-pair-hint">+ ${escapeHTML(formatProviderLabel(pair.provider))}-Vergleich</span>` : "";
                    return `<div class="mw-sw-search-item" data-idx="${idx}"><div class="mw-wizard-search-item-main"><span class="mw-wizard-badge">${escapeHTML(formatProviderLabel(it.provider))}</span><span class="mw-sw-search-name">${escapeHTML(it.name || it.title || "")}</span>${pBadge}</div><button type="button" class="btn btn-secondary btn-sm mw-sw-select-hit-btn" data-idx="${idx}">Auswählen</button></div>`;
                }).join("");
        } catch (err) { if (!isAbort(err)) showError(`Suchfehler: ${err.message || err}`); }
    }

    async function loadLocalProfiles() {
        const sel = $("mw-series-profile-select");
        if (!sel) return [];
        try {
            const res = await apiJson("/api/profiles", {}, "profiles");
            if (res.stale || !res.ok) return [];
            state.profiles = Array.isArray(res.data?.profiles)
                ? res.data.profiles.map((p) => ({ ...(p.data || {}), show_name: p.data?.show_name || String(p.filename || "").replace(/\.json$/i, "") })).sort((a, b) => a.show_name.localeCompare(b.show_name))
                : [];
            sel.innerHTML = `<option value="">-- Lokales Profil wählen --</option>` + state.profiles.map((p, i) => `<option value="${i}">${escapeHTML(p.show_name)}</option>`).join("");
            return state.profiles;
        } catch (err) { if (!isAbort(err)) console.error("Failed loading profiles:", err); return []; }
    }

    function applyProfileSettings(p) {
        if (!p || typeof p !== "object") return;
        state.loadedProfileAutoH265 = (p.auto_h265 === "j" || p.auto_h265 === "n") ? p.auto_h265 : null;
        if ($("mw-sw-option-copy-nas") && p.copy_to_nas !== undefined) $("mw-sw-option-copy-nas").checked = Boolean(p.copy_to_nas);
        if ($("mw-sw-option-copy-pcloud") && p.copy_to_pcloud !== undefined) $("mw-sw-option-copy-pcloud").checked = Boolean(p.copy_to_pcloud);
        if ($("mw-sw-option-absolute") && p.force_absolute_season_1 !== undefined) $("mw-sw-option-absolute").checked = Boolean(p.force_absolute_season_1);
        if ($("mw-sw-all-seasons") && p.all_seasons !== undefined) { $("mw-sw-all-seasons").checked = Boolean(p.all_seasons); state.allSeasons = Boolean(p.all_seasons); }
        if (p.nas_destination_id) applySubtype(isDokuDest(p.nas_destination_id) ? "doku_series" : "series", { explicitDestId: String(p.nas_destination_id) });
        if ($("mw-sw-pcloud-destination") && p.pcloud_destination_id) $("mw-sw-pcloud-destination").value = String(p.pcloud_destination_id);
        if ($("mw-sw-option-convert") && !state.userTouchedConvert && !(state.codecChecked && state.hasInefficientCodec === false)) {
            if (p.auto_h265 === "j") $("mw-sw-option-convert").checked = true; else if (p.auto_h265 === "n") $("mw-sw-option-convert").checked = false;
        }
        updateOptionSubcontainers();
        if (!$("mw-sw-option-convert")?.checked) {
            resetSeriesSizeEstimate({ abortInFlight: true });
        } else if (state.step === 5) {
            refreshSeriesSizeEstimate();
        } else {
            maybePrefetchSeriesSizeEstimate();
        }
    }

    async function runDetectAndFasttrack(initialQuery, profilesPromise) {
        const seq = state.sessionSeq;
        const target = state.groupName || state.projectName || initialQuery;
        const guessedSeason = guessSeasonFromFilesAndProject(state.files, state.projectName || state.groupName);
        let d = null;
        if (target) {
            try {
                const res = await apiJson(`/api/series/detect?project_name=${encodeURIComponent(target)}&nas_destination_id=all`, {}, "detect");
                if (res.stale) return;
                if (res.ok) d = res.data;
            } catch (err) { if (isAbort(err)) return; console.error("Series detect failed:", err); }
        }
        if (seq !== state.sessionSeq) return;
        if (d && typeof d === "object") {
            applyServerSupportFromResponse(d);
            if (d.matched_destination_id) applySubtype(isDokuDest(d.matched_destination_id) ? "doku_series" : "series", { explicitDestId: String(d.matched_destination_id) });
            state.existingNfo = d.existing_nfo || null;
            state.existingArtwork = d.existing_artwork || null;
            syncExistingArtworkDefaults();
            state.existingSeasons = Array.isArray(d.existing_seasons) ? d.existing_seasons : [];
            if (d.folder_found && d.show_name) { state.nasFolderDetected = d.show_name; if ($("mw-sw-nas-folder")) $("mw-sw-nas-folder").value = d.show_name; }
            if (Array.isArray(d.metadata_collections) && collectionsPicker) { state.originalCollections = normalizeCollectionsSelection(d.metadata_collections); collectionsPicker.setSelected(state.originalCollections); }
            if (Array.isArray(d.metadata_tags) && d.metadata_tags.length) applyInitialSeriesTags(d.metadata_tags);
            if (d.found && d.provider && d.show_id) {
                const title = d.title || d.show_name || initialQuery;
                if ($("mw-sw-detect-banner")) { $("mw-sw-detect-banner").textContent = `Bestandsserie erkannt: ${title} (${formatProviderLabel(d.provider)}).`; $("mw-sw-detect-banner").classList.remove("hidden"); }
                const profs = await profilesPromise;
                if (seq !== state.sessionSeq) return;
                const mp = (profs || []).find((p) => (p.provider === d.provider && String(p.show_id) === String(d.show_id)) || normMatch(p.show_name) === normMatch(title));
                if (mp) applyProfileSettings(mp);
                const show = { id: d.show_id, name: d.show_name || title, provider: d.provider, mw_data: d.mw_data || null, metadata_collections: d.metadata_collections || [] };
                if (guessedSeason !== null) return activateFasttrack(show, title, guessedSeason);
                return selectShowHit(show, { preserveExistingNfo: Boolean(state.existingNfo), jumpToStep: 2 });
            }
        }
        const profs = await profilesPromise;
        if (seq !== state.sessionSeq) return;
        const pm = normMatch(target) && (profs || []).find((p) => p.provider && p.show_id && normMatch(p.show_name) === normMatch(target));
        if (pm && guessedSeason !== null) {
            applyProfileSettings(pm);
            return activateFasttrack({ id: pm.show_id, name: pm.show_name, provider: pm.provider }, pm.show_name, guessedSeason);
        }
        if (initialQuery) await runSearch(initialQuery);
    }

    function buildSeriesPayload() {
        const isManual = state.selectedShow?.provider === "manual";
        const mappings = {}, episodeOverrides = {};
        for (const r of state.rowStates.values()) {
            if (r.skipped) continue;
            if (isManual) {
                mappings[r.file] = { season: parseInt(r.manualSeason, 10) || 1, episode: parseInt(r.manualEpisode, 10) || 1, title: normStr(r.overrideTitle || r.manualTitle), plot: normStr(r.overridePlot || r.manualPlot) };
            } else if (r.selectedKey && r.selectedKey !== "skip") {
                const sO = r.overrideSeason !== "" ? parseInt(r.overrideSeason, 10) : NaN, eO = r.overrideEpisode !== "" ? parseInt(r.overrideEpisode, 10) : NaN;
                if (!Number.isNaN(sO) || !Number.isNaN(eO)) {
                    const ep = state.episodes.find((x) => x.key === r.selectedKey);
                    mappings[r.file] = { season: !Number.isNaN(sO) ? sO : (ep?.season ?? state.season), episode: !Number.isNaN(eO) ? eO : (ep?.episode ?? 1), metadata_ep_num: r.selectedKey };
                } else {
                    mappings[r.file] = state.allSeasons ? r.selectedKey : (/^\d+$/.test(r.selectedKey) ? parseInt(r.selectedKey, 10) : r.selectedKey);
                }
                const eo = {};
                if (normStr(r.overrideTitle)) eo.title = normStr(r.overrideTitle);
                if (normStr(r.overrideAired)) eo.aired = normStr(r.overrideAired);
                if (normStr(r.overridePlot)) eo.plot = normStr(r.overridePlot);
                if (Object.keys(eo).length) episodeOverrides[r.file] = eo;
            }
        }
        const nv = nfoEditor.getValues();
        const showOvr = { title: normStr(nv.title), year: normStr(nv.year), plot: normStr(nv.plot), fsk: normStr(nv.fsk), genres: normGenres(nv.genres), dirty_fields: computeSeriesDirtyFields(nv, state.existingNfo) };
        if (collectionsPicker?.getSelected) {
            const curCols = normalizeCollectionsSelection(collectionsPicker.getSelected());
            if (curCols.length || (state.originalCollections.length && !collectionsListsEqual(curCols, state.originalCollections))) {
                showOvr.collections = curCols
                    .map((c) => (
                        c && typeof c === "object" && c.tmdb_collection_id
                            ? { name: c.name, tmdb_collection_id: c.tmdb_collection_id }
                            : (typeof c === "string" ? c : c.name)
                    ))
                    .filter((c) => Boolean(typeof c === "string" ? c : c?.name));
                showOvr.collections_explicit = true;
            }
        }
        if (state.selectedTags.length) showOvr.tags = state.selectedTags.slice();
        const nasDestId = $("mw-sw-nas-destination")?.value || resolveDestId(state.mediaSubtype);
        const pcloudDestId = $("mw-sw-pcloud-destination")?.value || nasDestId;
        const nasFolder = normStr($("mw-sw-nas-folder")?.value);
        const firstManualS = isManual ? (Object.values(mappings)[0]?.season || state.season || 1) : state.season;
        const base = {
            media_type: "tv", project_name: state.groupFiles ? "" : state.projectName,
            show_name: normStr(nv.title) || state.selectedShow?.name || "", show_id: state.selectedShow?.id || "", provider: state.selectedShow?.provider || "manual",
            season: (isManual || !state.allSeasons) ? (parseInt(firstManualS, 10) || 1) : "all", ui_season: parseInt(state.season, 10) || 1,
            mappings, convert: Boolean($("mw-sw-option-convert")?.checked), quality: parseInt($("mw-sw-quality-slider")?.value || "60", 10) || 60,
            delete_original: Boolean($("mw-sw-option-delete")?.checked), copy_to_nas: Boolean($("mw-sw-option-copy-nas")?.checked), copy_to_pcloud: Boolean($("mw-sw-option-copy-pcloud")?.checked),
            destination_id: nasDestId, nas_destination_id: nasDestId, pcloud_destination_id: pcloudDestId,
            force_absolute_season_1: Boolean($("mw-sw-option-absolute")?.checked), is_anime: Boolean($("mw-sw-option-anime")?.checked),
            overwrite_nfo: false, nfo_overrides: { show: showOvr, episodes: episodeOverrides },
            artwork_overrides: buildArtworkOverrides(),
            episode_artwork_overrides: buildEpisodeArtworkOverrides(Object.keys(mappings)),
        };
        if (state.groupFiles?.length) base.files = [...state.groupFiles];
        if (nasFolder) base.nas_show_folder = nasFolder;
        if (state.selectedTags.length) base.tags = state.selectedTags.slice();
        return attachMwData(state.selectedShow, base);
    }

    function renderExistingDiff(st) {
        const card = $("mw-sw-existing-diff"), keepEl = $("mw-sw-diff-keep"), updEl = $("mw-sw-diff-update");
        if (!card || !keepEl || !updEl) return;
        if (!st?.exists_on_nas) { card.classList.add("hidden"); keepEl.innerHTML = ""; updEl.innerHTML = ""; return; }
        const keep = [], upd = [];
        for (const [k, m] of Object.entries(st.fields || {})) (m === "keep" ? keep : upd).push(m === "keep" ? (FIELD_LABELS[k] || k) : `${FIELD_LABELS[k] || k} (${m === "create" ? "neu" : "aktualisiert"})`);
        for (const [r, m] of Object.entries(st.artwork || {})) {
            if (r === "season_posters" && m && typeof m === "object") {
                for (const [sNum, sMode] of Object.entries(m)) {
                    const sLabel = String(sNum) === "0" ? "Staffel-Poster (Specials)" : `Staffel-Poster (Staffel ${sNum})`;
                    (sMode === "keep" ? keep : upd).push(sMode === "keep" ? sLabel : `${sLabel} (${sMode === "create" ? "neu" : "aktualisiert"})`);
                }
                continue;
            }
            (m === "keep" ? keep : upd).push(m === "keep" ? (ART_LABELS[r] || r) : `${ART_LABELS[r] || r} (${m === "create" ? "neu" : "aktualisiert"})`);
        }
        keepEl.innerHTML = keep.length ? keep.map((t) => `<li>✓ ${escapeHTML(t)}</li>`).join("") : `<li class="text-muted">Keine</li>`;
        updEl.innerHTML = upd.length ? upd.map((t) => `<li>↻ ${escapeHTML(t)}</li>`).join("") : `<li class="text-muted">Keine Änderungen (nur neue Folgen)</li>`;
        card.classList.remove("hidden");
    }

    function renderPreviewWarnings(data) {
        const sw = $("mw-sw-season-warning"), warn = normStr(data?.season_year_warning || data?.warning);
        if (sw) { sw.textContent = warn ? `⚠ ${warn}` : ""; sw.classList.toggle("hidden", !warn); }
        const mb = $("mw-sw-mismatch-box"), mm = data?.show_name_mismatch;
        if (!mb) return;
        if (mm?.nas_name && mm?.metadata_name) {
            mb.innerHTML = `<div class="mw-sw-mismatch-text"><strong>⚠ Abweichender Serien-Ordnername:</strong> NAS-Bestand „<strong>${escapeHTML(mm.nas_name)}</strong>“ vs. Metadaten „<strong>${escapeHTML(mm.metadata_name)}</strong>“.</div><div class="mw-sw-mismatch-actions"><button type="button" class="btn btn-secondary btn-sm mw-sw-use-nas-name" data-folder="${escapeHTML(mm.nas_name)}">NAS-Ordner „${escapeHTML(mm.nas_name)}“ nutzen</button><button type="button" class="btn btn-secondary btn-sm mw-sw-use-meta-name" data-folder="${escapeHTML(mm.metadata_name)}">Metadaten-Titel „${escapeHTML(mm.metadata_name)}“ nutzen</button></div>`;
            mb.classList.remove("hidden");
        } else { mb.innerHTML = ""; mb.classList.add("hidden"); }
    }

    function applyPreviewData(data) {
        state.previewData = data;
        renderPreviewData({ similarBox: $("mw-sw-similar-box"), similarText: $("mw-sw-similar-text"), dest: $("mw-sw-preview-destination"), listRenames: $("mw-sw-list-renames"), listSubs: $("mw-sw-list-subs"), listJunk: $("mw-sw-list-junk") }, data, { idPrefix: "mw-sw-similar", onLog: logMsg });
        if ($("mw-sw-title-renames")) $("mw-sw-title-renames").textContent = `Umbenennungen (${data.renames?.length || 0})`;
        if ($("mw-sw-title-subs")) $("mw-sw-title-subs").textContent = `Untertitel & Extras (${data.subs?.length || 0})`;
        if ($("mw-sw-title-junk")) $("mw-sw-title-junk").textContent = `Junk-Dateien (${data.junk?.length || 0})`;
        renderPreviewWarnings(data); renderExistingDiff(data.series_existing_status); renderSeriesArtworkSummary(); renderEpisodeThumbsSummary();
        if (state.step === 5) refreshSeriesSizeEstimate();
    }

    function prefetchPreview() {
        if (!state.selectedShow || !fetchImpl || !hasMappedEpisode()) return null;
        const body = JSON.stringify(buildSeriesPayload());
        if (state.previewPrefetchKey === body && (state.previewPrefetchData || state.previewPrefetchPromise)) return state.previewPrefetchPromise;
        const seq = state.sessionSeq; state.previewPrefetchKey = body; state.previewPrefetchData = null;
        const p = postJson("/api/preview_process", body, "preview")
            .then((r) => (seq === state.sessionSeq && state.previewPrefetchKey === body && !r.stale && r.ok && r.data && r.data.status !== "error" && !r.data.error ? (state.previewPrefetchData = r.data) : (state.previewPrefetchKey === body && (state.previewPrefetchKey = ""), null)))
            .catch(() => (state.previewPrefetchKey === body && (state.previewPrefetchKey = ""), null))
            .finally(() => { if (state.previewPrefetchPromise === p) state.previewPrefetchPromise = null; });
        return (state.previewPrefetchPromise = p);
    }

    async function loadPreview({ force = false } = {}) {
        if (!state.selectedShow) return;
        clearError(); renderSeriesArtworkSummary(); renderEpisodeThumbsSummary();
        const body = JSON.stringify(buildSeriesPayload());
        if (!force && state.previewPrefetchKey === body) {
            if (state.previewPrefetchData) { applyPreviewData(state.previewPrefetchData); return; }
            if (state.previewPrefetchPromise) { if ($("mw-sw-preview-destination")) $("mw-sw-preview-destination").textContent = "Berechne Vorschau..."; const pf = await state.previewPrefetchPromise; if (pf && state.step === 5) { applyPreviewData(pf); return; } }
        }
        if ($("mw-sw-preview-destination")) $("mw-sw-preview-destination").textContent = "Berechne Vorschau...";
        try {
            const res = await postJson("/api/preview_process", body, "preview");
            if (res.stale) return;
            if (!res.ok || res.data?.status === "error" || res.data?.error) { showError(res.data?.message || res.data?.error || `Vorschau fehlgeschlagen (HTTP ${res.status}).`); return; }
            state.previewPrefetchKey = body; state.previewPrefetchData = res.data; applyPreviewData(res.data);
        } catch (err) { if (!isAbort(err)) showError(`Fehler beim Laden der Vorschau: ${err.message || err}`); }
    }

    async function executeJob() {
        if (isSubmitting || !fetchImpl || !state.selectedShow) return;
        if (!hasMappedEpisode()) { showError("Bitte mindestens eine Folge zuordnen."); return; }
        isSubmitting = true;
        clearError();
        if ($("mw-sw-btn-execute")) $("mw-sw-btn-execute").disabled = true;
        try {
            const sel = collectPreviewSelection({ listRenames: $("mw-sw-list-renames"), listSubs: $("mw-sw-list-subs"), listJunk: $("mw-sw-list-junk"), root: overlay });
            const finalPayload = { ...buildSeriesPayload(), explicit_renames: sel.explicit_renames, explicit_subs: sel.explicit_subs, explicit_junk: sel.explicit_junk };
            if (!$("mw-sw-option-no-profile")?.checked && finalPayload.show_name) {
                try {
                    const rawConv = Boolean($("mw-sw-option-convert")?.checked);
                    let autoH265 = rawConv ? "j" : "n";
                    if (!rawConv && state.codecChecked && state.hasInefficientCodec === false) {
                        autoH265 = (state.loadedProfileAutoH265 === "j" || state.loadedProfileAutoH265 === "n") ? state.loadedProfileAutoH265 : (state.smartConversionDefault ? "j" : "n");
                    }
                    const pRes = await apiJson("/api/profile", {
                        method: "POST", headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ show_name: finalPayload.show_name, profile: { auto_h265: autoH265, pcloud_sonstiges: finalPayload.copy_to_pcloud ? "j" : "n", schema: "staffeln", provider: finalPayload.provider || "", show_id: finalPayload.show_id || "", all_seasons: Boolean(state.allSeasons), copy_to_nas: finalPayload.copy_to_nas, copy_to_pcloud: finalPayload.copy_to_pcloud, nas_destination_id: finalPayload.nas_destination_id, pcloud_destination_id: finalPayload.pcloud_destination_id, force_absolute_season_1: finalPayload.force_absolute_season_1 } }),
                    });
                    if (pRes.ok && pRes.data?.success === true) state.callbacks.onProfileSaved?.();
                    else logMsg("[System]: ❌ Profil wurde nicht gespeichert. Einstellungen gelten nur für diesen Lauf.");
                } catch (pe) { console.error("Profile save error:", pe); logMsg("[System]: ❌ Profil konnte nicht gespeichert werden (Verbindungsfehler)."); }
            }
            state.callbacks.onPersistOptions?.({ convert: finalPayload.convert, delete_original: finalPayload.delete_original, copy_to_nas: finalPayload.copy_to_nas, copy_to_pcloud: finalPayload.copy_to_pcloud, quality: finalPayload.quality, force_absolute_season_1: finalPayload.force_absolute_season_1 });
            const res = await apiJson("/api/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(finalPayload) });
            if (!res.ok || res.data?.status === "error") { showError(res.data?.message || res.data?.error || `Start fehlgeschlagen (HTTP ${res.status}).`); return; }
            state.isDirty = false;
            state.callbacks.onProcessSuccess?.(res.data, finalPayload);
            close({ notifyClosed: false });
        } catch (err) { showError(`Verbindungsfehler beim Starten: ${err.message || err}`); }
        finally { isSubmitting = false; if ($("mw-sw-btn-execute")) $("mw-sw-btn-execute").disabled = false; }
    }

    function close({ notifyClosed = true } = {}) {
        state.sessionSeq++;
        abortAll(); resetSeriesSizeEstimate({ abortInFlight: true }); hideDirty(); clearError();
        state.selectedTags = []; state.originalTags = []; state.userTouchedTags = false;
        tagsBar?.destroy?.(); tagsBar?.clear?.({ silent: true });
        state.isOpen = false; state.isDirty = false;
        overlay.classList.add("hidden");
        if (notifyClosed) state.callbacks.onClosed?.();
    }

    function open(openOptions = {}) {
        state.sessionSeq++;
        const seq = state.sessionSeq;
        abortAll(); resetSeriesSizeEstimate({ abortInFlight: true }); hideDirty(); clearError();
        const initMediaServer = normStr(openOptions.mediaServer).toLowerCase() || "emby";
        const initSupportsSp = openOptions.supportsSeasonPosters !== undefined
            ? Boolean(openOptions.supportsSeasonPosters)
            : !["none", "disabled", "unsupported"].includes(initMediaServer);
        Object.assign(state, {
            isOpen: true, step: 1, isDirty: false, projectName: normStr(openOptions.projectName),
            groupFiles: Array.isArray(openOptions.groupFiles) && openOptions.groupFiles.length ? [...openOptions.groupFiles] : null,
            groupName: normStr(openOptions.groupName), selectedShow: null, pairedHit: null, searchResults: [],
            existingNfo: null, existingArtwork: null, existingSeasons: [], nasFolderDetected: "", originalCollections: [],
            loadedProfileAutoH265: null, fasttrackActive: false, fasttrackSeason: null, allSeasons: false, episodes: [], previewData: null,
            mediaServer: initMediaServer, supportsSeasonPosters: initSupportsSp, callbacks: openOptions || {},
            selectedTags: [], originalTags: [], userTouchedTags: false,
        });
        state.files = state.groupFiles ? [...state.groupFiles] : (Array.isArray(openOptions.files) ? [...openOptions.files] : []);
        const gs = guessSeasonFromFilesAndProject(state.files, state.projectName || state.groupName);
        state.season = gs !== null ? gs : 1;
        if ($("mw-sw-season-input")) $("mw-sw-season-input").value = String(state.season);
        if ($("mw-sw-all-seasons")) $("mw-sw-all-seasons").checked = false;
        for (const id of ["mw-sw-ep-filter", "mw-sw-nas-folder"]) if ($(id)) $(id).value = "";
        for (const id of ["mw-sw-detect-banner", "mw-sw-existing-nfo-note"]) { $(id)?.classList.add("hidden"); if ($(id)) $(id).textContent = ""; }
        if ($("mw-sw-search-results")) $("mw-sw-search-results").innerHTML = "";
        const subText = state.groupFiles ? `Gruppe: ${state.groupName || "Serie"} (${state.groupFiles.length} Dateien)` : state.projectName;
        if ($("mw-sw-subtitle")) { $("mw-sw-subtitle").textContent = subText; $("mw-sw-subtitle").classList.toggle("hidden", !subText); }
        $("mw-sw-switch-film-btn")?.classList.toggle("hidden", Boolean(state.groupFiles && state.groupFiles.length > 1));
        const destOpts = state.callbacks.getDestinationOptions?.();
        if (Array.isArray(destOpts) && destOpts.length) {
            const html = destOpts.map((o) => `<option value="${escapeHTML(o.value)}">${escapeHTML(o.label)}</option>`).join("");
            if ($("mw-sw-nas-destination")) $("mw-sw-nas-destination").innerHTML = html;
            if ($("mw-sw-pcloud-destination")) $("mw-sw-pcloud-destination").innerHTML = html;
        }
        applySubtype(openOptions.mediaSubtype === "doku_series" ? "doku_series" : "series");
        applyInitialOptions(openOptions);
        resetArtworkState();
        initRowStates();
        resetCollectionsMatchContext();
        if (openOptions.detectedCollectionPrefix) {
            state.showcasePrefix = normalizeShowcasePrefix(openOptions.detectedCollectionPrefix);
            if (state.showcasePrefix) syncCollectionsMatchContext();
        }
        collectionsPicker?.setSelected([]);
        tagsBar?.clear?.({ silent: true });
        const initTags = openOptions.metadataTags ?? openOptions.metadata_tags;
        if (Array.isArray(initTags) && initTags.length) applyInitialSeriesTags(initTags);
        renderSeriesTagsSummary();
        nfoEditor.clearProviderComparison();
        nfoEditor.setValues({ title: "", year: "", plot: "", fsk: "", genres: [] }, true);
        const q = normStr(openOptions.query) || cleanSeriesName(state.groupName || state.projectName);
        if ($("mw-sw-search-input")) $("mw-sw-search-input").value = q;
        updateGoogleLink(q);
        overlay.classList.remove("hidden");
        updateStepUI(true);
        maybePrefetchSeriesSizeEstimate();
        return runDetectAndFasttrack(q, loadLocalProfiles()).catch((e) => { if (!isAbort(e) && seq === state.sessionSeq) console.error("Series wizard init error:", e); });
    }

    function setProjectContext(ctx = {}) {
        if (!state.isOpen || state.groupFiles || (ctx.projectName && state.projectName && ctx.projectName !== state.projectName)) return;
        const rawCtxTags = ctx.metadataTags ?? ctx.metadata_tags;
        if (Array.isArray(rawCtxTags) && rawCtxTags.length) applyInitialSeriesTags(rawCtxTags);
        if (Array.isArray(ctx.files) && ctx.files.length) {
            const curRows = getEffectiveRowFiles(state.files), nextRows = getEffectiveRowFiles(ctx.files);
            const differs = curRows.length !== nextRows.length || curRows.some((f, i) => f !== nextRows[i]);
            if (!state.files.length || (!state.isDirty && differs)) {
                state.files = [...ctx.files];
                initRowStates();
                invalidateEpisodeThumb();
                if (state.episodes.length > 0 && state.selectedShow?.provider !== "manual") runAutoMatch();
                else if (state.step === 3) renderEpisodeRows();
            }
        }
        if (ctx.codecChecked === true && typeof ctx.hasInefficientVideo === "boolean") {
            state.codecChecked = true; state.hasInefficientCodec = ctx.hasInefficientVideo;
            if (!state.userTouchedConvert && $("mw-sw-option-convert")) { $("mw-sw-option-convert").checked = Boolean(state.smartConversionDefault && ctx.hasInefficientVideo); updateOptionSubcontainers(); }
            updateCodecHint();
            if (!$("mw-sw-option-convert")?.checked) {
                resetSeriesSizeEstimate({ abortInFlight: true });
            } else if (state.step === 5) {
                refreshSeriesSizeEstimate();
            } else {
                maybePrefetchSeriesSizeEstimate();
            }
        } else if (Array.isArray(ctx.files) && ctx.files.length) {
            maybePrefetchSeriesSizeEstimate();
        }
    }

    function handleKeydown(ev) {
        if (!state.isOpen || !ev) return;
        if (ev.key === "Escape") {
            if (isTagsModalOpen(doc)) return;
            const dup = doc.getElementById("duplicate-compare-modal");
            if (dup && !dup.classList.contains("hidden")) return;
            ev.preventDefault();
            guardDirty(() => close(), "Ungespeicherte Änderungen verwerfen und Assistent schließen?");
            return;
        }
        if (ev.key === "Tab" && typeof overlay.querySelectorAll === "function") {
            const f = Array.from(overlay.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter((el) => !el.closest(".hidden"));
            if (f.length < 2) return;
            if (ev.shiftKey && doc.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
            else if (!ev.shiftKey && doc.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
        }
    }

    on("mw-sw-subtype-series", "click", () => applySubtype("series", { userInitiated: true }));
    on("mw-sw-subtype-doku_series", "click", () => applySubtype("doku_series", { userInitiated: true }));
    on("mw-sw-close", "click", () => guardDirty(() => close(), "Ungespeicherte Änderungen verwerfen und Assistent schließen?"));
    on("mw-sw-switch-film-btn", "click", () => guardDirty(() => {
        const proj = state.projectName || state.groupFiles?.[0] || "", q = normStr($("mw-sw-search-input")?.value) || state.selectedShow?.name || "", t = state.mediaSubtype === "doku_series" ? "doku" : "movie", cb = state.callbacks.onSwitchToFilm;
        close({ notifyClosed: false });
        cb?.(proj, q, t);
    }, "Ungespeicherte Änderungen verwerfen und als Film/Einzeldoku fortfahren?"));
    on("mw-sw-dirty-keep-btn", "click", hideDirty);
    on("mw-sw-dirty-discard-btn", "click", () => { const a = pendingDiscard; hideDirty(); state.isDirty = false; a?.(); });
    on("mw-sw-error-dismiss", "click", clearError);
    on("mw-sw-stepper", "click", (e) => { const b = e.target?.closest?.(".mw-wizard-step"); if (b) goToStep(parseInt(b.getAttribute("data-step") || "1", 10)); });
    on("mw-series-profile-select", "change", (e) => {
        const p = e.target.value !== "" ? state.profiles[Number(e.target.value)] : null;
        if (!p) return;
        applyProfileSettings(p);
        const gs = guessSeasonFromFilesAndProject(state.files, state.projectName || state.groupName);
        if (gs !== null) activateFasttrack({ id: p.show_id, name: p.show_name, provider: p.provider || "tvdb" }, p.show_name, gs, { markDirty: true });
        else { state.fasttrackActive = false; selectShowHit({ id: p.show_id, name: p.show_name, provider: p.provider || "tvdb" }, { preserveExistingNfo: Boolean(state.existingNfo), jumpToStep: 2, markDirty: true }); }
    });
    on("mw-sw-search-input", "input", () => { const q = normStr($("mw-sw-search-input").value); updateGoogleLink(q); if (searchTimer) clearTimeout(searchTimer); if (q.length >= 2) searchTimer = setTimeout(() => runSearch(q), SEARCH_DEBOUNCE_MS); });
    on("mw-sw-search-input", "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (searchTimer) clearTimeout(searchTimer); runSearch($("mw-sw-search-input").value); } });
    on("mw-sw-search-btn", "click", () => { if (searchTimer) clearTimeout(searchTimer); runSearch($("mw-sw-search-input")?.value); });
    on("mw-sw-manual-btn", "click", () => { state.fasttrackActive = false; selectShowHit({ id: "manual", name: normStr($("mw-sw-search-input")?.value) || cleanSeriesName(state.groupName || state.projectName) || "Unbenannte Serie", provider: "manual" }, { jumpToStep: 2, markDirty: true }); });
    on("mw-sw-search-results", "click", (e) => { const b = e.target?.closest?.(".mw-sw-select-hit-btn"); const it = b ? state.searchResults[Number(b.getAttribute("data-idx"))] : null; if (it) { state.fasttrackActive = false; selectShowHit(it, { jumpToStep: 2, markDirty: true }); } });
    on("mw-sw-nas-folder", "input", () => { state.isDirty = true; invalidateEpisodeThumb(); });
    on("mw-sw-fasttrack-change-btn", "click", () => goToStep(1));
    on("mw-sw-season-input", "change", () => { state.season = parseInt($("mw-sw-season-input").value, 10) || 1; state.userPickedArtSeason = false; state.isDirty = true; });
    on("mw-sw-all-seasons", "change", () => { state.allSeasons = Boolean($("mw-sw-all-seasons").checked); state.isDirty = true; loadEpisodesAndMatch({ autoMatch: true }); });
    on("mw-sw-load-episodes-btn", "click", () => { state.season = parseInt($("mw-sw-season-input")?.value || "1", 10) || 1; loadEpisodesAndMatch({ autoMatch: true }); });
    on("mw-sw-automatch-btn", "click", () => runAutoMatch());
    on("mw-sw-ep-filter", "input", () => renderEpisodeRows());

    const ROW_THUMB_INVALIDATING = new Set(["mw-sw-manual-s", "mw-sw-manual-e", "mw-sw-manual-t", "mw-sw-ovr-title", "mw-sw-ovr-season", "mw-sw-ovr-episode"]);
    const ROW_FIELDS = [["mw-sw-manual-s", (r, v) => { r.manualSeason = parseInt(v, 10) || 1; }], ["mw-sw-manual-e", (r, v) => { r.manualEpisode = parseInt(v, 10) || 1; }], ["mw-sw-manual-t", (r, v) => { r.manualTitle = v; }], ["mw-sw-ovr-title", (r, v) => { r.overrideTitle = v; }], ["mw-sw-ovr-season", (r, v) => { r.overrideSeason = v; }], ["mw-sw-ovr-episode", (r, v) => { r.overrideEpisode = v; }], ["mw-sw-ovr-aired", (r, v) => { r.overrideAired = v; }], ["mw-sw-ovr-plot", (r, v) => { r.overridePlot = v; }], ["mw-sw-ovr-url", (r, v) => { r.mediathekUrl = v; }]];
    on("mw-sw-ep-tbody", "change", (e) => {
        const t = e.target, row = t ? getRow(t.getAttribute("data-idx")) : null;
        if (!row) return;
        if (t.classList.contains("mw-sw-ep-select")) { row.selectedKey = t.value; row.skipped = t.value === "skip"; state.isDirty = true; invalidateEpisodeThumb(row.file); checkDuplicateForRow(row).then(renderEpisodeRows); return; }
        for (const [cls, set] of ROW_FIELDS) if (t.classList.contains(cls)) {
            set(row, t.value);
            if (cls !== "mw-sw-ovr-url") {
                state.isDirty = true;
                if (ROW_THUMB_INVALIDATING.has(cls)) invalidateEpisodeThumb(row.file);
                else invalidatePreviewPrefetch();
            }
            return;
        }
    });
    on("mw-sw-ep-tbody", "input", (e) => { if (e.target?.classList.contains("mw-sw-ovr-url")) { const r = getRow(e.target.getAttribute("data-idx")); if (r) r.mediathekUrl = e.target.value; } });
    on("mw-sw-ep-tbody", "click", (e) => {
        const skip = e.target?.closest?.(".mw-sw-skip-btn");
        if (skip) { const r = getRow(skip.getAttribute("data-idx")); if (r) { r.skipped = !r.skipped; if (!r.skipped && r.selectedKey === "skip") r.selectedKey = ""; state.isDirty = true; invalidateEpisodeThumb(r.file); renderEpisodeRows(); } return; }
        const uBtn = e.target?.closest?.(".mw-sw-ovr-url-btn");
        if (uBtn) { resolveEpisodeMediathekUrl(uBtn.getAttribute("data-idx")); return; }
        const dup = e.target?.closest?.(".mw-sw-chip-warn.duplicate-badge");
        if (dup && typeof state.callbacks.onOpenDuplicateCompare === "function") {
            e.stopPropagation();
            state.callbacks.onOpenDuplicateCompare(dup.getAttribute("data-existing-path"), dup.getAttribute("data-existing-filename"), dup.getAttribute("data-new-file"), dup.getAttribute("data-badge-id"));
        }
    });

    on("mw-sw-artwork-shell", "click", (e) => {
        const hit = (s) => e.target?.closest?.(s), tab = hit("[data-art-tab]");
        if (tab) return switchArtTab(tab.getAttribute("data-art-tab"));
        const spPick = hit("[data-art-season-pick]");
        if (spPick) {
            const sNum = Math.max(0, parseInt(spPick.getAttribute("data-art-season-pick") || "1", 10) || 0);
            state.userPickedArtSeason = true;
            state.activeArtSeason = sNum; state.artUploadError = ""; renderArtworkShell();
            loadSeasonPosterCandidates(sNum);
            return;
        }
        if (hit("#mw-sw-ep-thumbs-next-all")) return cycleAllVideoScenes();
        const epN = hit(".mw-sw-ep-thumb-next-btn"), epR = hit(".mw-sw-ep-thumb-reset-btn");
        if (epN) return cycleEpisodeScene(epN.getAttribute("data-file"));
        if (epR) return resetEpisodeThumb(epR.getAttribute("data-file"));
        const act = hit("[data-art-action]");
        if (act) {
            const r = act.getAttribute("data-art-role"), a = act.getAttribute("data-art-action");
            if (a === "next-scene") {
                if (r === "season_poster") return loadSeasonPosterCandidates(ensureActiveArtSeason(), { sceneOffset: (state.artSceneOffset + 1) % 5, force: true });
                return loadSeriesArtworkCandidates({ sceneOffset: (state.artSceneOffset + 1) % 5 });
            }
            if (r === "season_poster" && (a === "keep" || a === "none")) {
                state.artUploadError = "";
                if (!state.artSelections.season_posters) state.artSelections.season_posters = {};
                state.artSelections.season_posters[String(ensureActiveArtSeason())] = { mode: a, explicit: true };
                state.isDirty = true; invalidatePreviewPrefetch(); renderArtworkShell();
                return;
            }
            if (ART_ROLES.includes(r) && (a === "keep" || a === "none")) { state.artUploadError = ""; state.artSelections[r] = r === "backdrop" ? { mode: a, items: [], explicit: true } : { mode: a, explicit: true }; state.isDirty = true; invalidatePreviewPrefetch(); renderArtworkShell(); }
            return;
        }
        const tile = hit(".mw-sw-art-tile"), role = tile?.getAttribute("data-art-role");
        if (!tile || (!ART_ROLES.includes(role) && role !== "season_poster")) return;
        state.artUploadError = "";
        const uk = tile.getAttribute("data-art-upload-key");
        if (role === "season_poster") {
            const sNum = ensureActiveArtSeason(), sKey = String(sNum);
            if (!state.artSelections.season_posters) state.artSelections.season_posters = {};
            if (uk) state.artSelections.season_posters[sKey] = { mode: state.existingArtwork?.season_posters?.[sKey] ? "keep" : "none", explicit: true };
            else {
                const cand = (state.seasonPosterCandidates[sKey] || [])[Number(tile.getAttribute("data-art-idx"))];
                if (!cand) return;
                state.artSelections.season_posters[sKey] = { ...candidateToArtItem(cand), explicit: true };
            }
            state.isDirty = true; invalidatePreviewPrefetch(); renderArtworkShell();
            return;
        }
        if (uk) { if (role === "backdrop") setBackdropItems((state.artSelections.backdrop?.items || []).filter((it) => artItemKey(it) !== uk), { explicit: true }); else state.artSelections[role] = { mode: hasExistingRole(role) ? "keep" : "none", explicit: true }; }
        else {
            const cand = state.artCandidates?.[`${role}s`]?.[Number(tile.getAttribute("data-art-idx"))];
            if (!cand) return;
            const item = candidateToArtItem(cand);
            if (role === "backdrop") {
                const cur = [...(state.artSelections.backdrop?.items || [])], fi = cur.findIndex((x) => artItemKey(x) === artItemKey(item));
                if (fi >= 0) cur.splice(fi, 1); else if (cur.length >= MAX_MULTI_BACKDROPS) { state.artUploadError = `Maximal ${MAX_MULTI_BACKDROPS} Hintergrundbilder auswählbar.`; return renderArtworkShell(); } else cur.push(item);
                setBackdropItems(cur, { explicit: true });
            } else state.artSelections[role] = { ...item, explicit: true };
        }
        state.isDirty = true; invalidatePreviewPrefetch(); renderArtworkShell();
    });

    on("mw-sw-artwork-shell", "keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const visTabs = getVisibleArtTabs();
        const i = visTabs.findIndex(([id]) => id === e.target?.closest?.("[data-art-tab]")?.getAttribute("data-art-tab"));
        if (i >= 0) { e.preventDefault(); switchArtTab(visTabs[(i + (e.key === "ArrowRight" ? 1 : visTabs.length - 1)) % visTabs.length][0], true); }
    });

    on("mw-sw-artwork-shell", "change", (e) => {
        const inp = e.target, file = inp?.files?.[0], seq = state.sessionSeq;
        if (!inp || !file) return;
        const isRole = inp.classList?.contains("mw-sw-art-upload-input"), isEp = inp.classList?.contains("mw-sw-ep-thumb-upload-input");
        if (!isRole && !isEp) return;
        const role = inp.getAttribute("data-art-role"), epFile = inp.getAttribute("data-file"), entry = isEp ? getMappedEpisodeEntries().find((x) => x.file === epFile) : null;
        if ((isRole && !ART_ROLES.includes(role) && role !== "season_poster") || (isEp && !entry)) return;
        readImageUpload(file, fileReaderCtor).then((dataUrl) => {
            if (seq !== state.sessionSeq) return;
            if (isRole) {
                state.artUploadError = "";
                const item = { mode: "upload", data_url: dataUrl, thumb_url: dataUrl, label: file.name || "Upload", explicit: true };
                if (role === "season_poster") {
                    if (!state.artSelections.season_posters) state.artSelections.season_posters = {};
                    state.artSelections.season_posters[String(ensureActiveArtSeason())] = item;
                } else if (role === "backdrop") {
                    const cur = state.artSelections.backdrop?.items || [];
                    if (cur.length >= MAX_MULTI_BACKDROPS) { state.artUploadError = `Maximal ${MAX_MULTI_BACKDROPS} Hintergrundbilder auswählbar.`; return renderArtworkShell(); }
                    setBackdropItems([...cur, item], { explicit: true });
                } else state.artSelections[role] = item;
            } else state.epThumbs.set(epFile, { ...(state.epThumbs.get(epFile) || entry), ...entry, loading: false, error: "", source: "upload", preview_url: dataUrl, override: { mode: "upload", data_url: dataUrl }, customized: true });
            state.isDirty = true; invalidatePreviewPrefetch(); renderArtworkShell();
        }).catch((err) => {
            if (seq !== state.sessionSeq) return;
            const msg = err?.message || "Upload fehlgeschlagen.";
            if (isRole) state.artUploadError = msg; else state.epThumbs.set(epFile, { ...(state.epThumbs.get(epFile) || entry), ...entry, loading: false, error: msg });
            renderArtworkShell();
        });
    });

    on("mw-sw-mismatch-box", "click", (e) => { const b = e.target?.closest?.("[data-folder]"); if (b) { if ($("mw-sw-nas-folder")) $("mw-sw-nas-folder").value = b.getAttribute("data-folder") || ""; state.isDirty = true; loadPreview({ force: true }); } });
    on("mw-sw-option-convert", "change", () => {
        state.userTouchedConvert = true;
        state.isDirty = true;
        updateOptionSubcontainers();
        if (!$("mw-sw-option-convert")?.checked) {
            resetSeriesSizeEstimate({ abortInFlight: true });
        } else if (state.step === 5) {
            refreshSeriesSizeEstimate();
        } else {
            maybePrefetchSeriesSizeEstimate();
        }
    });
    on("mw-sw-quality-slider", "input", () => { if ($("mw-sw-quality-val")) $("mw-sw-quality-val").textContent = $("mw-sw-quality-slider").value; state.isDirty = true; });
    on("mw-sw-quality-slider", "change", () => {
        if ($("mw-sw-quality-val")) $("mw-sw-quality-val").textContent = $("mw-sw-quality-slider").value;
        state.isDirty = true;
        if (state.step === 5) refreshSeriesSizeEstimate();
    });
    for (const id of ["mw-sw-option-delete", "mw-sw-option-copy-nas", "mw-sw-option-copy-pcloud", "mw-sw-nas-destination", "mw-sw-pcloud-destination", "mw-sw-option-absolute", "mw-sw-option-anime", "mw-sw-option-no-profile"]) {
        on(id, "change", () => {
            state.isDirty = true;
            updateOptionSubcontainers();
            if (state.step === 5 && ["mw-sw-option-copy-nas", "mw-sw-option-copy-pcloud", "mw-sw-nas-destination", "mw-sw-pcloud-destination", "mw-sw-option-absolute"].includes(id)) loadPreview({ force: true });
        });
    }
    on("mw-sw-btn-back", "click", () => goToStep(state.step - 1));
    on("mw-sw-btn-next", "click", () => goToStep(state.step + 1));
    on("mw-sw-btn-execute", "click", () => executeJob());
    doc.addEventListener("keydown", handleKeydown);

    return {
        open, close, goToStep, setProjectContext, buildSeriesPayload,
        tagsBar,
        getSelectedTags: () => state.selectedTags.slice(),
        setSelectedTags: (list, opts = { silent: false }) => {
            state.selectedTags = normalizeTagsList(list);
            if (!opts?.silent) { state.userTouchedTags = true; state.isDirty = true; }
            tagsBar?.setSelected(state.selectedTags, opts);
            renderSeriesTagsSummary();
            return state.selectedTags.slice();
        },
        getState: () => ({ ...state, dirtyFields: computeSeriesDirtyFields(nfoEditor.getValues(), state.existingNfo) }),
        destroy: () => { abortAll(); tagsBar?.destroy?.(); resetSeriesSizeEstimate({ abortInFlight: true }); doc.removeEventListener("keydown", handleKeydown); },
    };
}

export function initSeriesWizard(options = {}) {
    if (!activeSeriesWizardInstance) activeSeriesWizardInstance = createSeriesWizard(options);
    return activeSeriesWizardInstance;
}

export function openSeriesWizard(openOptions = {}) {
    const wiz = initSeriesWizard(openOptions.initOptions || {});
    return wiz ? wiz.open(openOptions) : Promise.resolve(null);
}

export default { createSeriesWizard, initSeriesWizard, openSeriesWizard, computeSeriesDirtyFields, guessSeasonFromFilesAndProject };
