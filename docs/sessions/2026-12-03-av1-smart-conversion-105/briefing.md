---
kind: plan
status: approved
roadmap_item: "105"
session: 2026-12-03-av1-smart-conversion-105
fp1_approved_by: alex
fp1_approved_on: 2026-12-03
fp1_approval_quote: "ja go"
approved_by: alex
approved_on: 2026-12-03
approval_quote: "gerne dne internen Reviewer drüber sehen lassen und dann go"
---

# Briefing (`ROADMAP #105`, Revision R3): AV1-/HEVC-/VP9-Vorauswahl für H.265-Konvertierung über alle Eingangswege reparieren (Option 1)

## Freigabe-Zitate (Alex)

- Ansatzwahl (Option 1): `Alex: „ja go“` (2026-12-03)
- Plan- & Gate-A2-Freigabe (Klasse B inkl. vorgeschaltetem internem Plan-Review): `Alex: „gerne dne internen Reviewer drüber sehen lassen und dann go“` (2026-12-03)

## Ausgangslage & Problemursachen

Obwohl `EFFICIENT_VIDEO_CODECS` in `gui/api/project_api.py` (`Z. 17–26`) bereits `'av1'`, `'av01'`, `'hevc'`, `'h265'`, `'hvc1'`, `'x265'`, `'vp9'` und `'vp09'` enthält, wird bei AV1-Medien in der Praxis regelmäßig „Nach H.265 konvertieren“ vorausgewählt oder „Codec ineffizient (H.265 empfohlen)“ gemeldet. Belegte Ursachen im Codestand `3c004a2`:

1. **Sample-Clips & Cover-Streams in der Codec-Erkennung (`gui/core/media.py`, `gui/api/project_api.py`):**
   - `media.get_video_codec` (`gui/core/media.py:256–262`) ruft `ffprobe` mit `-select_streams v:0 -of csv=p=0` auf (`v:0` erfasst auch eingebettete Cover-Grafiken `attached_pic` wie `mjpeg`/`png`); in `media.get_media_info` (`gui/core/media.py:281–285`) überschreibt zudem ein nachfolgender Cover-Stream den Hauptvideo-Codec.
   - `/api/scan-project` (`gui/api/project_api.py:358–378`) ermittelt `sorted_non_sample_relpaths`, prüft in `Z. 368` aber ungefiltert `video_files[:10]` inklusive H.264-Samples.
   - `/api/inbox/analyze` (`gui/api/project_api.py:1825–1871` vs. `2016–2033`) führt die Codec-Prüfung auf `video_files` aus, *bevor* `find_sample_video_files` die Sample-Dateien herausfiltert.
2. **Race-Condition, fehlender Projekt-Reset & fehlende Nachsynchronisation im Film-Assistenten (`gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/index.html`):**
   - `handleSmartInboxClick` (`gui/static/app.js:12956–12986`) startet `selectProject(projectName)` ohne `await` und öffnet nach `100 ms` `openFilmWizard` (`Z. 1919`).
   - `syncWizardOptionsFromContext` liest den alten Stand von `#movie-option-convert` (`localStorage` bzw. vom vorherigen Projekt), und ein später eintreffendes `/api/scan-project` aktualisiert `#mw-wizard-option-convert` im offenen Modal nicht nach. Zudem fehlt in `gui/static/index.html:693` das `checked`-Attribut an `#movie-option-convert` (inkonsistent zu `#series-option-convert` und `#mw-wizard-option-convert`).
3. **Filmreihe (`queueItems` / `loadQueueItemAt`) vererbt den Haken vom Vorgängerfilm (`gui/static/app.js:11730–11765`, `gui/static/js/film_wizard.js:2806–2830`):**
   - Beim Start über `#btn-bulk-queue-movies` werden `has_inefficient_codec` und `codec_checked` nicht an `queueItems` übergeben; `loadQueueItemAt` passt `#mw-wizard-option-convert` beim Wechsel zum nächsten Film nicht pro Film an.
4. **Serien-Gruppen & Serien-Profile übersteuern AV1/HEVC (`gui/static/app.js`):**
   - `startSeriesGroupWorkflow` (`Z. 11873–12055`) wertet den Codec-Status der Gruppenmitglieder nicht aus.
   - `selectShow` (`Z. 3630–3642`) setzt `#series-option-convert.checked = (profile.auto_h265 === "j")` blind auch für AV1-/HEVC-Staffeln.

---

## Architektur-Entscheidungen (ADR 1–5, gehärtet nach internem Review R1)

### ADR 1: `attached_pic`-sichere `ffprobe`-Abfrage und Ausschluss von `Sample`-Dateien bei der Codec-Prüfung
1. **`gui/core/media.py` (`Z. 256–288`):**
   - `get_video_codec(filepath)`: Verwendet `["ffprobe", "-v", "quiet", "-show_entries", "stream=codec_name", "-select_streams", "V:0", "-of", "default=noprint_wrappers=1:nokey=1", filepath]`. Extrahiert die erste nicht-leere Zeile (`first = next((ln.strip().rstrip(",").lower() for ln in out.splitlines() if ln.strip()), None)`), gibt sonst `None` zurück.
   - `get_media_info(filepath)`: Überspringt im `video`-Zweig Streams mit `(stream.get("disposition") or {}).get("attached_pic") == 1` und übernimmt nur den ersten echten Video-Stream (`if info["codec"] is None:`).
2. **`gui/api/project_api.py` (`/api/scan-project`, `Z. 334–381` & `Z. 673`):**
   - Für Verzeichnisse (`not is_single_file`) wird deterministisch `non_sample_video_files = [os.path.join(target_parent, f) for f in sorted_non_sample_relpaths]` gebildet; `candidate_videos = non_sample_video_files if (not is_single_file and non_sample_video_files) else video_files`, `files_to_check = candidate_videos[:10]`.
   - Berechnet `scan_codec_checked`:
     - Keine `files_to_check` → `True`.
     - Im `try`-Block nach `executor.map`: `scan_codec_checked = bool(has_inefficient_video or all(bool(c and str(c).strip()) for c in codecs))` (da `media.get_video_codec` Fehler als `None` schluckt, gilt `has_inefficient_video == False` nur dann als `codec_checked == True`, wenn **alle** geprüften Dateien einen gültigen Codec geliefert haben!). Im `except`-Block → `False`.
   - Ergänzt `"codec_checked": scan_codec_checked` im JSON-Response von `/api/scan-project`.
3. **`gui/api/project_api.py` (`get_inbox_suggestions` / `/api/inbox/analyze`, `Z. 1810–2055`):**
   - Der Block zur Berechnung von `sample_relpaths` und `non_sample_group_videos` (`Z. 2016–2033`) wird **exakt mit seiner `os.path.getsize(gvf)`-Schleife und dem `except OSError: log_message(...)`-Handler** vor die Codec-Prüfung (`Z. 1824`) vorgezogen (zwingend für Kompatibilität mit `test_ak11_lanterns_stat_error_in_single_video_detection_logs_message` in `tests/test_inbox_suggestions.py:548–574`!).
   - `files_to_check = non_sample_group_videos if (is_dir and non_sample_group_videos) else video_files`.
   - Alle übrigen Response-Felder behalten ihre exakten Werte; `API.md` dokumentiert `codec_checked` in `/api/scan-project` sowie den Sample-Ausschluss bei der Codec-Prüfung in `/api/scan-project` und `/api/inbox/analyze`.

### ADR 2: Sauberer Projekt-Reset, Stored-Default bei unbekanntem Codec & `userTouchedConvert`-geschützte Nachsynchronisation
1. **HTML-Default angleichen (`gui/static/index.html:693`):**
   - `<input type="checkbox" id="movie-option-convert" checked>` erhält wie `#series-option-convert` (`Z. 852`) und `#mw-wizard-option-convert` (`Z. 2961`) das `checked`-Attribut, damit der Fallback ohne `localStorage` konsistent ist.
2. **Stored-Default-Helfer & State-Reset in `gui/static/app.js`:**
   - Neue State-Variablen:
     `let currentScannedHasInefficientVideo = false;`
     `let currentScannedCodecKnown = false;`
     `let currentProjectHasInefficientVideo = false;`
     `let currentProjectCodecKnown = false;`
     `let currentShowProfileAutoH265 = null;`
     `let isApplyingSmartConversion = false;`
   - `saveConversionSettings()`: beginnt mit `if (isApplyingSmartConversion) return;`, sodass nur echte Nutzer-Änderungen `localStorage.conversionSettings` schreiben.
   - Helfer `isSmartConversionEnabled()`: gibt `(typeof currentSettings !== "undefined" && currentSettings) ? (currentSettings.smart_conversion_default !== false) : true` zurück (TDZ-sicher vor Deklaration von `let currentSettings` in `Z. 6555`!).
   - Helfer `getStoredConvertFallback(kind)` (`kind` = `"movie"` | `"series"`): liest in `try { if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") ... } catch (_) {}` den Eintrag `"conversionSettings"`; falls `movieOptionConvert` bzw. `seriesOptionConvert` dort `!== undefined` ist, gibt er `Boolean(val)` zurück, sonst `isSmartConversionEnabled()` (sicher gegen `localStorage === undefined` und werfendes `getItem` in `inbox_group_banner.test.js` `AK10`/`AK16`!).
   - Helfer `dispatchSafeChangeEvent(el)`: falls `el && typeof el.dispatchEvent === "function"`, erzeugt er `const evt = typeof Event === "function" ? new Event("change") : { type: "change" };` (sicher in `vm.runInNewContext`-Sandboxes ohne globales `Event` wie `film_wizard.test.js:1849–1882`!) und fängt ein etwaiges Promise-Ergebnis von Mock-`dispatchEvent`-Implementierungen ab (`const r = el.dispatchEvent(evt); if (r && typeof r.catch === "function") r.catch(() => {});`).
   - Helfer `resolveMovieConvertDefault({ hasInefficientVideo = currentProjectHasInefficientVideo, codecKnown = currentProjectCodecKnown, smartDefault = isSmartConversionEnabled() } = {})`:
     - Wenn `codecKnown`: `return Boolean(smartDefault && hasInefficientVideo);`
     - Sonst (`!codecKnown`, z. B. vor Scan-Ende, bei `ffprobe`-Fehler oder in Mocks ohne Codec-Felder): `return getStoredConvertFallback("movie");`
   - Helfer `resolveSeriesConvertDefault({ hasInefficientVideo = currentProjectHasInefficientVideo, codecKnown = currentProjectCodecKnown, profileAutoH265 = currentShowProfileAutoH265, smartDefault = isSmartConversionEnabled() } = {})`:
     - Wenn `codecKnown && !hasInefficientVideo`: `return false;` (alle Episoden nachweislich effizient → niemals automatisch H.265!).
     - Wenn `profileAutoH265 === "j" || profileAutoH265 === "n"`: `return profileAutoH265 === "j";`
     - Wenn `codecKnown`: `return Boolean(smartDefault && hasInefficientVideo);`
     - Sonst (`!codecKnown` und kein Profil): `return getStoredConvertFallback("series");`
   - `applySmartConversionDefault(hasInefficientVideo, { codecKnown = true } = {})`:
     - Setzt `currentProjectHasInefficientVideo = Boolean(hasInefficientVideo); currentProjectCodecKnown = Boolean(codecKnown);`.
     - Berechnet `movieShouldConvert = resolveMovieConvertDefault()` und `seriesShouldConvert = resolveSeriesConvertDefault()`.
     - Setzt unter `isApplyingSmartConversion = true` (`try { ... } finally { isApplyingSmartConversion = false; }`) `#movie-option-convert.checked = movieShouldConvert` (+ `dispatchSafeChangeEvent(movieConvertCb)`) und `#series-option-convert.checked = seriesShouldConvert` (+ `dispatchSafeChangeEvent(seriesConvertCb)`).
   - **Keine versteckten 15-s-`ffmpeg`-Läufe in `updateSizeEstimation(mediaType)` (`gui/static/app.js:2728–2765`):**
     - Nach dem Ein-/Ausblenden von `sliderContainer` prüft `updateSizeEstimation`:
       `const ctxPanel = document.getElementById(mediaType === "movie" ? "context-movie" : "context-series");`
       `if (ctxPanel && ctxPanel.classList.contains("hidden")) { panel.classList.add("hidden"); return; }`
       Damit lösen Hintergrund-Synchronisationen auf `#movie-option-convert` / `#series-option-convert` niemals `POST /api/estimate-conversion` aus, solange das jeweilige Legacy-Panel ausgeblendet ist!
   - **Vollständiger Reset bei Projekt-/Gruppen-/Serienwechsel:**
     - `selectProject(projectName)` setzt `projectFiles = []; currentProjectCodecKnown = false; currentProjectHasInefficientVideo = false; currentShowProfileAutoH265 = null;` und ruft `applySmartConversionDefault(false, { codecKnown: false })` auf (stellt damit sauber die Stored-Defaults auf `#movie-option-convert` & `#series-option-convert` wieder her, sodass kein vorheriger AV1-Zustand in ein `phase=structure`-Projekt leakt!).
     - Auch `goHome` (falls dort Projektstatus geleert wird), der Einstieg in `selectShow` (vor `await fetch('/api/profile')`), `window.clearSelectedShow` und der Wechsel in `#btn-manual-series` setzen `currentShowProfileAutoH265 = null` zurück.
   - **Reihenfolge in `scanProject(project)` (`gui/static/app.js:3010–3092`):**
     - Direkt nach `currentScannedProject = project` (also **vor** `wiz.setProjectContext` in `Z. 3029` und **vor** dem NFO-Auto-Load-Block in `Z. 3053`!):
       - `const hasExplicitScanCodec = typeof data.has_inefficient_video === "boolean";`
       - `const scanCodecKnown = hasExplicitScanCodec && data.codec_checked !== false;`
       - `currentScannedCodecKnown = scanCodecKnown;`
       - `currentScannedHasInefficientVideo = Boolean(data.has_inefficient_video);`
       - Wenn `scanCodecKnown`: `applySmartConversionDefault(currentScannedHasInefficientVideo, { codecKnown: true });`
       - Sonst wenn `hasExplicitScanCodec && data.has_inefficient_video === true`: `applySmartConversionDefault(true, { codecKnown: true });` (bekannter ineffizienter Treffer trotz Teil-Timeout).
       - Sonst: kein Überschreiben mit `false` (bereits bekanntes Inbox-Wissen oder Stored-Default bleibt erhalten!).
     - Anschließend erhält `wiz.setProjectContext({...})` im offenen `#modal-film-wizard` zusätzlich `hasInefficientVideo: currentScannedHasInefficientVideo, codecChecked: scanCodecKnown, smartConversionDefault: currentSettings.smart_conversion_default !== false`.
   - **`resolveWizardProjectContext(projectName)` (`gui/static/app.js:11087`):**
     - Prüft zuerst `match` in `currentSmartInboxRawSuggestions`:
       - Wenn `match` existiert, liefert es `isDir` und `videoFilenames` wie bisher; für Codec-Wissen liefert es `hasInefficientCodec: match.has_inefficient_codec, codecChecked: true`, falls `match.codec_checked !== false && typeof match.has_inefficient_codec === "boolean"` — **fällt aber bei `match.codec_checked === false` für das Codec-Wissen auf `currentScannedProject === projectName && currentScannedCodecKnown` zurück**, falls `scanProject` schneller fertig war als der `100 ms`-Timer!
     - Wenn kein `match`, aber `currentScannedProject === projectName`: liefert `isDir`, `videoFilenames` und bei `currentScannedCodecKnown` `hasInefficientCodec: currentScannedHasInefficientVideo, codecChecked: true` (sonst `undefined` / `false`).
3. **Film-Assistent (`gui/static/js/film_wizard.js`):**
   - State: `let userTouchedConvert = false;` und `let smartConversionDefault = true;`.
   - `open(openOptions)`: setzt `smartConversionDefault = openOptions.smartConversionDefault !== false;` und `userTouchedConvert = false;` **vor** `syncWizardOptionsFromContext(openOptions)`.
   - `syncWizardOptionsFromContext(openOptions)`:
     - Wenn `openOptions?.options?.convert !== undefined`: `optConvert.checked = Boolean(openOptions.options.convert); userTouchedConvert = true;` (schützt explizite Aufrufer-Overrides wie in `tests/frontend/film_wizard.test.js:839–841` gegen späteres `setProjectContext`).
     - Sonst wenn `openOptions?.codecChecked === true && typeof openOptions.hasInefficientCodec === "boolean"`:
       `optConvert.checked = Boolean(smartConversionDefault && openOptions.hasInefficientCodec);`
       `syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false });`
     - Sonst bleibt der bestehende Fallback (`ctxConvert.checked` → `storedSettings.movieOptionConvert` → `true`) exakt erhalten.
   - Im Nutzer-`change`-Handler von `optConvert` (`Z. 3128`): `userTouchedConvert = true;`.
   - `applySmartConversionResult(hasInefficientVideo, { smartDefault } = {})`:
     - Wenn `modalOverlay.classList.contains("hidden")` oder `userTouchedConvert`: `return false;`.
     - `const effSmart = smartDefault !== undefined ? Boolean(smartDefault) : smartConversionDefault;`
     - `const nextChecked = Boolean(effSmart && hasInefficientVideo);`
     - Setzt `optConvert.checked = nextChecked` + `syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false })`.
     - Ruft `updateOptionSubcontainers()` auf.
     - Wenn `!nextChecked`: ruft **immer** `resetSizeEstimate()` auf (`++sizeEstimateSeq`, blendet `#mw-wizard-size-estimate` aus und leert `lastSizeEstimateText`, damit auf Schritt 4 keine verwaiste oder noch laufende Prognose stehenbleibt!).
     - Wenn `nextChecked && currentStep === 4 && hasValidPreview`: ruft `refreshSizeEstimate()` auf.
     - Gibt `true` zurück.

### ADR 3: Pro-Film-Codec-Vorauswahl in der Filmreihe (`queueItems` & `loadQueueItemAt`)
1. **`#btn-bulk-queue-movies` (`gui/static/app.js:11730–11765`):**
   - Übergibt auf jedem `queueItems`-Eintrag:
     `hasInefficientCodec: typeof item.has_inefficient_codec === "boolean" ? item.has_inefficient_codec : undefined,`
     `codecChecked: typeof item.codec_checked === "boolean" ? item.codec_checked : (typeof item.has_inefficient_codec === "boolean" ? true : undefined),`
     (Fehlen beide Felder — wie im synthetischen Mock von `tests/frontend/film_queue.test.js:360–472` `E6-AK1` — sind beide `undefined`!)
   - Übergibt `smartConversionDefault: currentSettings.smart_conversion_default !== false` an `openFilmWizard`.
2. **`normalizeQueueInput(rawQueue)` (`gui/static/js/film_wizard.js:692–728`):**
   - `hasInefficientCodec: (typeof entry === "object" && typeof entry.hasInefficientCodec === "boolean") ? entry.hasInefficientCodec : undefined`
   - `codecChecked: (typeof entry === "object" && typeof entry.codecChecked === "boolean") ? entry.codecChecked : ((typeof entry === "object" && typeof entry.hasInefficientCodec === "boolean") ? true : undefined)`
3. **`loadQueueItemAt(idx)` (`gui/static/js/film_wizard.js:2806–2830`):**
   - Setzt `userTouchedConvert = false;`.
   - **Nur wenn `item.codecChecked === true && typeof item.hasInefficientCodec === "boolean"`:**
     Setzt `optConvert.checked = Boolean(smartConversionDefault && item.hasInefficientCodec)`, spiegelt per `syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false })` und ruft `updateOptionSubcontainers()` auf (`resetCurrentMovieState()` alleine blendet den Qualitäts-Slider nicht um!).
   - **Wenn `item.codecChecked === false` (`phase=structure`, Codec noch ungeprüft):**
     Zwingt `optConvert.checked` **nicht** vorab auf `false` (behält den Initial-/Stored-Default), sondern startet bei vorhandenem `fetchFn` nicht-blockierend `fetchFn('/api/scan-project?project=' + encodeURIComponent(item.projectName))` mit Stale-Guard (`expectedSession === sessionSeq && queueActive && queueIndex === idx && currentProjectName === item.projectName`). Liefert die Antwort `res && res.ok` und `(data.codec_checked !== false || data.has_inefficient_video === true) && typeof data.has_inefficient_video === "boolean"`, wird `item.hasInefficientCodec = data.has_inefficient_video; item.codecChecked = true;` gespeichert und `applySmartConversionResult(data.has_inefficient_video)` aufgerufen.
   - **Wenn `item.codecChecked === undefined && item.hasInefficientCodec === undefined` (`E6-AK1`-Legacy-Fixtures):**
     Lässt `optConvert.checked` komplett unangetastet (Carry-Over bleibt erhalten) und startet keinen `/api/scan-project`-Fetch.

### ADR 4: Codec-bewusste Vorauswahl für Serien-Gruppen & zerstörungsfreie Serien-Profile
1. **`startSeriesGroupWorkflow(groupName, files)` (`gui/static/app.js:11873–12055`):**
   - Setzt oben `currentShowProfileAutoH265 = null; currentProjectCodecKnown = false; currentProjectHasInefficientVideo = false;` (ohne dort schon `dispatchEvent` auszulösen, damit `triggerQualityHintUpdates()` in `Z. 11971` für `AK9` in `inbox_group_banner.test.js:1125` und `inbox_group_seasons.test.js:1693` weiterhin zuerst synchron werfen kann, bevor irgendein `async dispatchEvent` läuft!).
   - **Zwischen `Z. 11972` (`triggerQualityHintUpdates()`) und `Z. 12035` (`modeCard.click()`):** restauriert zunächst den Stored-Default via `applySmartConversionDefault(false, { codecKnown: false })` und gleicht dann jedes `f` aus `files` gegen Nicht-Gruppen-Einträge `s` in `currentSmartInboxRawSuggestions` ab (`inboxFilesEntryForItem(s) === f || s.project === f || s.single_video_relpath === f`).
   - Falls mindestens ein gematchter Eintrag `s.codec_checked !== false && s.has_inefficient_codec === true` besitzt → `applySmartConversionDefault(true, { codecKnown: true })`.
   - Sonst falls **für jedes `f` in `files`** ein gematchter Eintrag mit `s.codec_checked !== false && typeof s.has_inefficient_codec === "boolean"` gefunden wurde (alle Folgen geprüft und effizient!) → `applySmartConversionDefault(false, { codecKnown: true })`.
   - (Bei Teilwissen in `phase=structure` oder fehlenden Fixtures bleibt `codecKnown: false` und damit der Stored-Default aktiv.)
2. **`selectShow` (`gui/static/app.js:3489, 3630–3642, 3747`):**
   - Setzt gleich zu Beginn von `selectShow` (vor `await fetch('/api/profile')`) `currentShowProfileAutoH265 = null;`.
   - Nach Laden von `profile`:
     `const hasProfilePref = Boolean(profile.is_custom || profile.auto_h265 === "j");`
     `currentShowProfileAutoH265 = hasProfilePref ? (profile.auto_h265 === "j" ? "j" : "n") : null;`
     Setzt `convertCb.checked = resolveSeriesConvertDefault();` **ohne** `convertCb.dispatchEvent(new Event('change'))` (da `selectShow` am Ende in `Z. 3747` ohnehin `updateSizeEstimation("series")` + `triggerQualityHintUpdates()` aufruft; vermeidet doppelte `estimate-conversion`-Läufe und überschreibt `localStorage` nicht; `updateHwWarning` wird falls vorhanden über ein leichtes Helper-/UI-Refresh oder unter `isApplyingSmartConversion` mitbedient).
3. **Zerstörungsfreies Speichern von `auto_h265` in `#btn-preview-execute` (`gui/static/app.js:9337–9366`):**
   - `const rawConvertChecked = Boolean(document.getElementById("series-option-convert")?.checked);`
   - Wenn `!rawConvertChecked && currentProjectCodecKnown && !currentProjectHasInefficientVideo` (Haken ist aus, weil alle Episoden bereits effizient wie AV1/HEVC sind):
     - `currentShowProfileAutoH265 === "j"` → speichert `"j"` (bewahrt `"j"` des bestehenden Profils);
     - `currentShowProfileAutoH265 === "n"` → speichert `"n"` (bewahrt explizites `"n"` des bestehenden Profils);
     - `currentShowProfileAutoH265 === null` (noch kein Custom-Profil auf Disk!) → speichert `(currentSettings?.smart_conversion_default !== false) ? "j" : "n"`, damit das neu angelegte `<Show>.json` (`is_custom: True` beim späteren Laden!) eine spätere H.264-Staffel derselben Serie nicht fälschlich als vom Nutzer abgewählt behandelt!
   - In allen anderen Fällen (z. B. Nutzer wählt Haken bei H.264-Staffel bewusst ab, oder Haken ist an): `auto_h265 = rawConvertChecked ? "j" : "n"`.

### ADR 5: Synchrones Cache-Busting `?v=137`, `API.md`, `ROADMAP.md` & Tests
- Synchrones Anheben aller `?v=136` auf `?v=137` in `gui/static/index.html`, `gui/static/app.js` und `gui/static/js/film_wizard.js` (`utilities.css?v=1` unverändert); dynamischer Synchronitäts-Check `>= 136` in `tests/frontend/inbox_split_project.test.js` (`AK6`).
- Aktualisierung von `API.md` (`/api/scan-project` & `/api/inbox/analyze`) und neuer Abschnitt `## 105.` in `ROADMAP.md`.
- Neue Regressionstests in `tests/test_av1_smart_conversion.py` (`unittest.TestCase`) und `tests/frontend/av1_smart_conversion.test.js` (`node:test`).

---

## Erlaubte Dateien (`--allowed-paths`)

- `gui/core/media.py`
- `gui/api/project_api.py`
- `gui/static/app.js`
- `gui/static/js/film_wizard.js`
- `gui/static/index.html`
- `API.md`
- `ROADMAP.md`
- `tests/frontend/inbox_split_project.test.js`
- `tests/test_av1_smart_conversion.py`
- `tests/frontend/av1_smart_conversion.test.js`

## Akzeptanzkriterien

- **AK1 (`attached_pic`- & `Sample`-feste Codec-Erkennung im Backend):** `media.get_video_codec` nutzt `-select_streams V:0 -of default=noprint_wrappers=1:nokey=1` und `media.get_media_info` ignoriert `disposition.attached_pic == 1` (`mjpeg`/`png`). `/api/inbox/analyze` und `/api/scan-project` schließen Sample-Videos (`find_sample_video_files`) bei `is_dir: true` von der Codec-Prüfung aus (`has_inefficient_codec == False` / `has_inefficient_video == False` bei AV1-Hauptfilm + H.264-Sample; `True` bei echtem H.264-Hauptfilm); `/api/scan-project` liefert `codec_checked` konsistent und `test_ak11` in `tests/test_inbox_suggestions.py` bleibt grün.
- **AK2 (Film-Assistent: sofortige Inbox-Übernahme, kein State-Leak & `userTouchedConvert`-Schutz):** Öffnen eines AV1-/HEVC-/VP9-Films über `Deine Projekte` lässt `#mw-wizard-option-convert.checked === false` (auch bei `localStorage.conversionSettings.movieOptionConvert === true`), ohne `localStorage` beim automatischen Setzen zu überschreiben. Verspätet eintreffendes `/api/scan-project` aktualisiert `#mw-wizard-option-convert` im offenen Modal nach (und räumt auf Schritt 4 eine alte Größenprognose via `resetSizeEstimate()` ab), überschreibt aber weder einen manuellen Nutzerklick (`userTouchedConvert === true`) noch ein explizites `openOptions.options.convert`. `#movie-option-convert` trägt in `index.html` `checked`.
- **AK3 (Filmreihe prüft pro Film inkl. `phase=structure`-Nachzug & `E6-AK1`-Kompatibilität):** In einer gemischten Filmreihe (z. B. H.264 → AV1 → H.264) setzt `loadQueueItemAt` `optConvert.checked` für jeden geprüften Film passend (`true` → `false` → `true`, bzw. `false` bei `smart_conversion_default === false`) inkl. `updateOptionSubcontainers()`. Bei `codecChecked === false` (`phase=structure`) wird H.265 nicht vorab ausgeschaltet, sondern asynchron via `/api/scan-project` mit Stale-Guard nachgezogen; Queue-Einträge ohne Codec-Metadaten (`undefined`) bewahren das Carry-Over-Verhalten aus `tests/frontend/film_queue.test.js` (`E6-AK1`).
- **AK4 (Serien-Gruppen & zerstörungsfreie Serien-Profile):** `startSeriesGroupWorkflow` setzt `#series-option-convert.checked === false`, wenn alle Folgen geprüft und effizient sind (`true`, sobald mindestens eine Folge ineffizient ist), ohne `AK9`/`AK10`/`AK16` in `inbox_group_banner.test.js` oder `inbox_group_seasons.test.js` zu stören. `selectShow` lässt `#series-option-convert.checked === false` bei nachweislich effizienten Staffeln auch dann, wenn `profile.auto_h265 === "j"` vorliegt, und `#btn-preview-execute` bewahrt in diesem Fall `"j"` (bzw. speichert bei noch fehlendem Custom-Profil `isSmartConversionEnabled() ? "j" : "n"` statt `"n"`), während eine bewusste Abwahl bei einer H.264-Staffel `"n"` speichert. Ausgeblendete Legacy-Panels starten keinen `POST /api/estimate-conversion`.
- **AK5 (Synchrones Cache-Busting `?v=137`, Doku & grüne Gesamtsuite):** `?v=137` ist über `gui/static/index.html`, alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports synchron (`utilities.css?v=1` unverändert); `tests/frontend/inbox_split_project.test.js` (`AK6`) prüft die Synchronität dynamisch (`>= 136`); `API.md` und `ROADMAP.md` (`## 105.`) sind aktualisiert; alle neuen und bestehenden Backend- und Frontend-Tests laufen grün.
