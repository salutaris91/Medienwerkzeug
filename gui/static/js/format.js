/**
 * Formatting utilities for the frontend.
 */

/**
 * Formats a number of bytes into a human-readable string (e.g. KB, MB, GB, TB).
 * 
 * @param {number} bytes - The number of bytes to format.
 * @returns {string} The formatted byte string.
 */
export function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = 2;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Formats a conversion size estimate with unambiguous sign, semantic tone and fallback transparency.
 *
 * @param {object} [opts]
 * @param {number} opts.sizeIn - Input size in bytes.
 * @param {number} opts.sizeOut - Estimated output size in bytes.
 * @param {boolean} [opts.isFallback=false] - True when derived from historical fallback instead of test encode.
 * @param {number|null} [opts.samplesCount=null] - Number of test encode samples used.
 * @param {number} [opts.lowSavingsThreshold=10] - Savings percentage threshold below which a calm hint is shown.
 * @param {string} [opts.prefix="Voraussichtliche Größe"] - Leading label for detail text.
 * @returns {{ ok: boolean, tone: "good"|"warn"|"danger"|"muted", pctDiff: number, deltaBytes: number, summaryText: string, detailText: string, isFallback: boolean, samplesCount: number|null }}
 */
export function formatConversionEstimate({
    sizeIn,
    sizeOut,
    isFallback = false,
    samplesCount = null,
    lowSavingsThreshold = 10,
    prefix = "Voraussichtliche Größe",
} = {}) {
    const inBytes = Number(sizeIn);
    const outBytes = Number(sizeOut);
    const fallbackFlag = Boolean(isFallback);
    const normalizedSamples = samplesCount === undefined ? null : samplesCount;

    if (!Number.isFinite(inBytes) || inBytes <= 0 || !Number.isFinite(outBytes) || outBytes < 0) {
        return {
            ok: false,
            tone: "muted",
            pctDiff: 0,
            deltaBytes: 0,
            summaryText: "",
            detailText: "Größenprognose nicht verfügbar.",
            isFallback: fallbackFlag,
            samplesCount: normalizedSamples,
        };
    }

    const deltaBytes = outBytes - inBytes;
    const pctDiff = Math.round(((inBytes - outBytes) / inBytes) * 100);
    const inStr = formatBytes(inBytes);
    const outStr = formatBytes(outBytes);
    const fallbackSuffix = fallbackFlag
        ? " (grobe Schätzung aus Verlauf, Test-Konvertierung nicht möglich)"
        : "";

    let tone;
    let summaryText;
    let detailText;

    if (outBytes > inBytes) {
        const absPct = Math.abs(pctDiff);
        tone = "danger";
        summaryText = `~${outStr} (+${absPct}%)`;
        detailText = `⚠ ${prefix}: ${inStr} → ~${outStr} (+${absPct}%) — Konvertierung vergrößert die Datei. Original behalten empfohlen.${fallbackSuffix}`;
    } else if (outBytes === inBytes) {
        tone = "danger";
        summaryText = `~${outStr} (±0%)`;
        detailText = `⚠ ${prefix}: ${inStr} → ~${outStr} (±0%) — Keine Platzersparnis. Original behalten spart Zeit und vermeidet Qualitätsverlust.${fallbackSuffix}`;
    } else if (pctDiff <= 0) {
        tone = "warn";
        summaryText = `~${outStr} (-<1%)`;
        detailText = `ℹ ${prefix}: ${inStr} → ~${outStr} (-<1%) — Kaum Platzersparnis. Original behalten spart Zeit und vermeidet Qualitätsverlust.${fallbackSuffix}`;
    } else if (pctDiff < lowSavingsThreshold) {
        tone = "warn";
        summaryText = `~${outStr} (-${pctDiff}%)`;
        detailText = `ℹ ${prefix}: ${inStr} → ~${outStr} (-${pctDiff}%) — Kaum Platzersparnis. Original behalten spart Zeit und vermeidet Qualitätsverlust.${fallbackSuffix}`;
    } else {
        tone = fallbackFlag ? "muted" : "good";
        summaryText = `~${outStr}`;
        detailText = `${prefix}: ${inStr} → ~${outStr} (-${pctDiff}%)${fallbackSuffix}`;
    }

    return {
        ok: true,
        tone,
        pctDiff,
        deltaBytes,
        summaryText,
        detailText,
        isFallback: fallbackFlag,
        samplesCount: normalizedSamples,
    };
}
