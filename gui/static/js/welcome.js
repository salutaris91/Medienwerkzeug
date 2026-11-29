/**
 * Welcome Dashboard API fetchers
 * Note: Network errors are intentionally propagated to the caller.
 */

export async function fetchStats() {
    const res = await fetch("/api/stats");
    return res.ok ? await res.json() : null;
}

export async function fetchYoutubeSubscriptions() {
    const res = await fetch("/api/youtube/subscriptions");
    return res.ok ? await res.json() : null;
}

export async function fetchSmartInboxSuggestions(options = {}) {
    const { phase, force, signal, throwOnHttpError = false } = options || {};
    const params = new URLSearchParams();
    if (phase) {
        params.set("phase", String(phase));
    }
    if (force) {
        params.set("force", "1");
    }
    const qs = params.toString();
    const url = qs ? `/api/inbox/analyze?${qs}` : "/api/inbox/analyze";
    const res = signal ? await fetch(url, { signal }) : await fetch(url);
    if (!res.ok) {
        if (throwOnHttpError) {
            let errMsg = `HTTP ${res.status}`;
            try {
                const errData = await res.json();
                if (errData && errData.error) {
                    errMsg = String(errData.error);
                }
            } catch (_) {
                // ignore JSON parse failure on non-JSON error responses
            }
            const err = new Error(errMsg);
            err.status = res.status;
            throw err;
        }
        return null;
    }
    return await res.json();
}
