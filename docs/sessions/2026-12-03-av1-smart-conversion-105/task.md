# Task (`ROADMAP #105`): AV1-/HEVC-/VP9-Vorauswahl für H.265-Konvertierung über alle Eingangswege reparieren (Option 1)

## Ziel & Freigabe

Setze `ROADMAP #105` (Option 1) gemäß dem freigegebenen und im internen Plan-Review gehärteten Briefing vollständig um (`Alex: „ja go“` / `Alex: „gerne dne internen Reviewer drüber sehen lassen und dann go“`).

## Strikt einzuhaltender Dateiscope (`--allowed-paths`)

Fasse **ausschließlich** diese Dateien an (keine anderen Dateien, kein `.env`, keine ungebetenen Refactorings, keine Trailing Whitespaces, keine Test-Backdoors im Produktivcode):
- `gui/core/media.py`
- `gui/api/project_api.py`
- `gui/static/app.js`
- `gui/static/js/film_wizard.js`
- `gui/static/index.html`
- `API.md`
- `ROADMAP.md`
- `tests/frontend/inbox_split_project.test.js`
- `tests/test_av1_smart_conversion.py` (neu anlegen, **reines `unittest.TestCase`**, kein `pytest`-Import!)
- `tests/frontend/av1_smart_conversion.test.js` (neu anlegen, `node:test` + `node:assert/strict`)

## Exakte Umsetzungsschritte

1. **Backend: `attached_pic`-Ausschluss in `gui/core/media.py` (`Z. 256–288`):**
   - `get_video_codec(filepath)`:
     - Nutze `cmd = ["ffprobe", "-v", "quiet", "-show_entries", "stream=codec_name", "-select_streams", "V:0", "-of", "default=noprint_wrappers=1:nokey=1", filepath]`.
     - Lies `out = subprocess.check_output(cmd, text=True, timeout=5)` und gib `next((ln.strip().rstrip(",").lower() for ln in out.splitlines() if ln.strip()), None)` zurück (`None` bei leerer Ausgabe oder Fehler).
   - `get_media_info(filepath)`:
     - Überspringe im `video`-Zweig Streams mit `(stream.get("disposition") or {}).get("attached_pic") == 1` und übernimm `codec`, `width`, `height` nur für den **ersten** echten Video-Stream (`if info["codec"] is None:`).

2. **Backend: `Sample`-Ausschluss in `/api/scan-project` & `/api/inbox/analyze` (`gui/api/project_api.py`) + `API.md`:**
   - In `/api/scan-project` (`Z. 334–381` & JSON-Response `Z. 673`):
     - Bilde für Verzeichnisse (`not is_single_file`) deterministisch `non_sample_video_files = [os.path.join(target_parent, f) for f in sorted_non_sample_relpaths]`.
     - Wähle `candidate_videos = non_sample_video_files if (not is_single_file and non_sample_video_files) else video_files` und `files_to_check = candidate_videos[:10]`.
     - Berechne `scan_codec_checked`:
       - Keine `files_to_check` → `scan_codec_checked = True`.
       - Nach `codecs = list(executor.map(media.get_video_codec, files_to_check))` und Berechnung von `has_inefficient_video`: `scan_codec_checked = bool(has_inefficient_video or all(bool(c and str(c).strip()) for c in codecs))`.
       - Im `except`-Block → `scan_codec_checked = False`.
     - Gib im JSON-Response neben `"has_inefficient_video": has_inefficient_video` auch `"codec_checked": scan_codec_checked` zurück.
   - In `get_inbox_suggestions()` (`/api/inbox/analyze`, `Z. 1810–2055`):
     - Ziehe den Sample-Erkennungsblock (`Z. 2016–2033`, `non_sample_group_videos` + `sample_relpaths`) **vor** die Codec-Prüfung (`Z. 1824`) nach oben — **behalte dabei zwingend die `os.path.getsize(gvf)`-Schleife inkl. `except OSError as e: log_message(f"⚠️ Datei konnte für Einzelvideo-Erkennung nicht gelesen werden ({gvf}): {e}")` exakt bei**, damit `test_ak11_lanterns_stat_error_in_single_video_detection_logs_message` in `tests/test_inbox_suggestions.py` weiterhin den erwarteten zweiten `stat`-Aufruf und Logeintrag erhält!
     - Setze für die Codec-Prüfung `files_to_check = non_sample_group_videos if (is_dir and non_sample_group_videos) else video_files`.
     - Alle übrigen Response-Felder (`video_count`, `total_size`, `modified_at`, `ignored_sample_count`, `ignored_samples`, `video_filenames`, `video_relpaths`, `single_video_relpath`) bleiben exakt unverändert.
   - In `API.md` (`Z. 117–165`): dokumentiere `codec_checked` und den Sample-Ausschluss bei `/api/scan-project` sowie den Sample-Ausschluss für `has_inefficient_codec`/`codec_checked` bei `/api/inbox/analyze`.

3. **HTML-Default & Cache-Busting `?v=137` (`gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `tests/frontend/inbox_split_project.test.js`):**
   - Setze in `gui/static/index.html:693` das `checked`-Attribut auf `<input type="checkbox" id="movie-option-convert" checked>`.
   - Hebe alle `?v=136`-Versionsstrings in `gui/static/index.html` (`style.css?v=137`, `app.js?v=137`), `gui/static/app.js` (alle 12 `./js/...`-Imports) und `gui/static/js/film_wizard.js` (alle 3 `./...`-Imports) synchron auf `?v=137` an (`utilities.css?v=1` bleibt unverändert!).
   - Aktualisiere in `tests/frontend/inbox_split_project.test.js` (`AK6`, `Z. 574–595`) die Versionsprüfung dynamisch (`const verMatch = indexHtml.match(/src="app\.js\?v=(\d+)"/); assert.ok(verMatch && Number(verMatch[1]) >= 136); const ver = verMatch[1];` und prüfe `style.css?v=${ver}` sowie alle 12 `app.js`- und 3 `film_wizard.js`-Imports auf `?v=${ver}`).

4. **Frontend: Film-Assistent & Filmreihe (`gui/static/js/film_wizard.js`):**
   - Ergänze im Wizard-State `let userTouchedConvert = false;` und `let smartConversionDefault = true;`.
   - In `open(openOptions)`: setze **vor** `syncWizardOptionsFromContext(openOptions)` `smartConversionDefault = openOptions.smartConversionDefault !== false;` und `userTouchedConvert = false;`.
   - In `syncWizardOptionsFromContext(openOptions)`:
     - Falls `openOptions && openOptions.options && openOptions.options.convert !== undefined`: setze wie bisher `optConvert.checked = Boolean(openOptions.options.convert);` **und zusätzlich `userTouchedConvert = true;`** (damit ein explizites Aufrufer-Override nicht von einem späteren `setProjectContext` überschrieben wird).
     - Sonst falls `openOptions && openOptions.codecChecked === true && typeof openOptions.hasInefficientCodec === "boolean"`:
       `if (optConvert) { optConvert.checked = Boolean(smartConversionDefault && openOptions.hasInefficientCodec); syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false }); }`
     - Sonst bleibt der bestehende Fallback (`ctxConvert.checked` → `storedSettings.movieOptionConvert` → `true`) unverändert.
   - Im `change`-Handler von `optConvert` (`Z. 3128`): setze `userTouchedConvert = true;`.
   - Neue Instanz-Methode `applySmartConversionResult(hasInefficientVideo, { smartDefault } = {})` (auch im `instance`-Objekt exponieren):
     - Wenn `modalOverlay.classList.contains("hidden")` oder `userTouchedConvert`: `return false;`.
     - `const effSmart = smartDefault !== undefined ? Boolean(smartDefault) : smartConversionDefault;`
     - `const nextChecked = Boolean(effSmart && hasInefficientVideo);`
     - `if (optConvert) { optConvert.checked = nextChecked; syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false }); }`
     - Rufe `updateOptionSubcontainers()` auf.
     - Wenn `!nextChecked`: rufe **immer** `resetSizeEstimate()` auf (`++sizeEstimateSeq`, versteckt `#mw-wizard-size-estimate` und leert `lastSizeEstimateText`, damit auf Schritt 4 keine alte oder noch laufende Größenprognose stehenbleibt!).
     - Wenn `nextChecked && currentStep === 4 && hasValidPreview`: rufe `refreshSizeEstimate()` auf.
     - Gib `true` zurück.
   - In `setProjectContext(ctx)` (`Z. 643`): wenn `ctx && ctx.codecChecked === true && typeof ctx.hasInefficientVideo === "boolean"`, rufe `applySmartConversionResult(ctx.hasInefficientVideo, { smartDefault: ctx.smartConversionDefault })` auf.
   - In `normalizeQueueInput(rawQueue)` (`Z. 692`):
     - `hasInefficientCodec: (typeof entry === "object" && typeof entry.hasInefficientCodec === "boolean") ? entry.hasInefficientCodec : undefined`
     - `codecChecked: (typeof entry === "object" && typeof entry.codecChecked === "boolean") ? entry.codecChecked : ((typeof entry === "object" && typeof entry.hasInefficientCodec === "boolean") ? true : undefined)`
   - In `loadQueueItemAt(idx)` (`Z. 2806`):
     - Setze `userTouchedConvert = false;`.
     - **Nur wenn `item.codecChecked === true && typeof item.hasInefficientCodec === "boolean"`:**
       `if (optConvert) { optConvert.checked = Boolean(smartConversionDefault && item.hasInefficientCodec); syncOptionBackToContext(optConvert, "movie-option-convert", "checked", { dispatchChange: false }); }`
       `updateOptionSubcontainers();`
     - **Wenn `item.codecChecked === false` (`phase=structure`, Codec noch ungeprüft):**
       Setze `optConvert.checked` **nicht** vorab auf `false`, sondern starte bei vorhandenem `fetchFn` nicht-blockierend `fetchFn('/api/scan-project?project=' + encodeURIComponent(item.projectName))` mit Stale-Guard (`expectedSession === sessionSeq && queueActive && queueIndex === idx && currentProjectName === item.projectName`). Liefert die Antwort `res && res.ok` und `data && (data.codec_checked !== false || data.has_inefficient_video === true) && typeof data.has_inefficient_video === "boolean"`, speichere `item.hasInefficientCodec = data.has_inefficient_video; item.codecChecked = true;` und rufe `applySmartConversionResult(data.has_inefficient_video)` auf.
     - **Wenn `item.codecChecked === undefined && item.hasInefficientCodec === undefined`:** lasse `optConvert.checked` unverändert (Carry-Over für `E6-AK1` in `tests/frontend/film_queue.test.js`) und starte keinen Fetch!

5. **Frontend: Projekt-State, Inbox, Serien-Gruppen & Serien-Profile (`gui/static/app.js`):**
   - Ergänze im State-Block (`Z. 230`):
     `let currentScannedHasInefficientVideo = false;`
     `let currentScannedCodecKnown = false;`
     `let currentProjectHasInefficientVideo = false;`
     `let currentProjectCodecKnown = false;`
     `let currentShowProfileAutoH265 = null;`
     `let isApplyingSmartConversion = false;`
   - In `saveConversionSettings()` (`Z. 9141`): füge ganz oben `if (isApplyingSmartConversion) return;` ein.
   - In `updateSizeEstimation(mediaType)` (`Z. 2728–2765`): prüfe direkt nach `if (sliderContainer) sliderContainer.classList.remove("hidden");`:
     `const ctxPanel = document.getElementById(mediaType === "movie" ? "context-movie" : "context-series");`
     `if (ctxPanel && ctxPanel.classList.contains("hidden")) { panel.classList.add("hidden"); return; }`
     (verhindert unnötige 15-s-`POST /api/estimate-conversion`-Läufe auf ausgeblendeten Legacy-Panels!).
   - Helfer `isSmartConversionEnabled()`:
     `return (typeof currentSettings !== "undefined" && currentSettings) ? (currentSettings.smart_conversion_default !== false) : true;`
     (TDZ-sicher vor `let currentSettings` in `Z. 6555` — nutze `isSmartConversionEnabled()` überall statt direktem `currentSettings.smart_conversion_default !== false`!).
   - Helfer `getStoredConvertFallback(kind)` (`"movie"` | `"series"`):
     Kapsle den `localStorage`-Zugriff zwingend in `try { if (typeof localStorage !== "undefined" && localStorage && typeof localStorage.getItem === "function") { const raw = localStorage.getItem("conversionSettings"); if (raw) { const parsed = JSON.parse(raw); const val = kind === "movie" ? parsed?.movieOptionConvert : parsed?.seriesOptionConvert; if (val !== undefined) return Boolean(val); } } } catch (_) {}` und gib als Fallback `isSmartConversionEnabled()` zurück (schützt `AK10`/`AK16` in `inbox_group_banner.test.js`!).
   - Helfer `dispatchSafeChangeEvent(el)`:
     ```javascript
     function dispatchSafeChangeEvent(el) {
         if (!el || typeof el.dispatchEvent !== "function") return;
         const evt = typeof Event === "function" ? new Event("change") : { type: "change" };
         const res = el.dispatchEvent(evt);
         if (res && typeof res.catch === "function") res.catch(() => {});
     }
     ```
     (Zwingend nötig für `vm.runInNewContext`-Sandboxes ohne `Event` in `tests/frontend/film_wizard.test.js:1849–1882` sowie für `async dispatchEvent`-Mocks!)
   - Helfer `resolveMovieConvertDefault({ hasInefficientVideo = currentProjectHasInefficientVideo, codecKnown = currentProjectCodecKnown, smartDefault = isSmartConversionEnabled() } = {})`:
     - `if (codecKnown) return Boolean(smartDefault && hasInefficientVideo);`
     - `return getStoredConvertFallback("movie");`
   - Helfer `resolveSeriesConvertDefault({ hasInefficientVideo = currentProjectHasInefficientVideo, codecKnown = currentProjectCodecKnown, profileAutoH265 = currentShowProfileAutoH265, smartDefault = isSmartConversionEnabled() } = {})`:
     - `if (codecKnown && !hasInefficientVideo) return false;`
     - `if (profileAutoH265 === "j" || profileAutoH265 === "n") return profileAutoH265 === "j";`
     - `if (codecKnown) return Boolean(smartDefault && hasInefficientVideo);`
     - `return getStoredConvertFallback("series");`
   - `applySmartConversionDefault(hasInefficientVideo, { codecKnown = true } = {})`:
     - Setzt `currentProjectHasInefficientVideo = Boolean(hasInefficientVideo); currentProjectCodecKnown = Boolean(codecKnown);`.
     - Berechnet `const movieShouldConvert = resolveMovieConvertDefault();` und `const seriesShouldConvert = resolveSeriesConvertDefault();`.
     - Setzt unter `isApplyingSmartConversion = true` (`try { ... } finally { isApplyingSmartConversion = false; }`) `#movie-option-convert.checked = movieShouldConvert` (+ `dispatchSafeChangeEvent(movieConvertCb)`) und `#series-option-convert.checked = seriesShouldConvert` (+ `dispatchSafeChangeEvent(seriesConvertCb)`).
   - State-Resets:
     - In `selectProject(projectName)`: setze `projectFiles = []; currentProjectCodecKnown = false; currentProjectHasInefficientVideo = false; currentShowProfileAutoH265 = null;` und rufe `applySmartConversionDefault(false, { codecKnown: false })` auf (restauriert Stored-Defaults ohne State-Leak vom Vorprojekt).
     - Setze `currentShowProfileAutoH265 = null` außerdem zu Beginn von `selectShow` (vor `await fetch('/api/profile')`), in `window.clearSelectedShow` und beim Aktivieren von `#btn-manual-series`.
   - In `scanProject(project)` (`Z. 2943–3092`):
     - Bei `project !== currentScannedProject`: setze auch `currentScannedHasInefficientVideo = false; currentScannedCodecKnown = false;` zurück.
     - Nach `const data = await response.json()` und **VOR** `wiz.setProjectContext` (`Z. 3029`) sowie **VOR** dem NFO-Auto-Load-Block (`Z. 3053`):
       `const hasExplicitScanCodec = typeof data.has_inefficient_video === "boolean";`
       `const scanCodecKnown = hasExplicitScanCodec && data.codec_checked !== false;`
       `currentScannedCodecKnown = scanCodecKnown;`
       `currentScannedHasInefficientVideo = Boolean(data.has_inefficient_video);`
       `if (scanCodecKnown) { applySmartConversionDefault(currentScannedHasInefficientVideo, { codecKnown: true }); } else if (hasExplicitScanCodec && data.has_inefficient_video === true) { applySmartConversionDefault(true, { codecKnown: true }); }`
     - Übergib in `wiz.setProjectContext({...})` zusätzlich `hasInefficientVideo: currentScannedHasInefficientVideo, codecChecked: scanCodecKnown, smartConversionDefault: isSmartConversionEnabled()` (und entferne den alten späten `applySmartConversionDefault`-Aufruf unten bei `Z. 3090`).
   - In `resolveWizardProjectContext(projectName)` (`Z. 11087`):
     - Wenn `match` in `currentSmartInboxRawSuggestions` gefunden wird: bestimme `isDir` und `videoFilenames` wie bisher; falls `match.codec_checked !== false && typeof match.has_inefficient_codec === "boolean"`, liefere `hasInefficientCodec: match.has_inefficient_codec, codecChecked: true`; sonst falls `projectName && currentScannedProject === projectName && currentScannedCodecKnown`, liefere `hasInefficientCodec: currentScannedHasInefficientVideo, codecChecked: true`; sonst `hasInefficientCodec: undefined, codecChecked: false`.
     - Wenn kein `match`, aber `projectName && currentScannedProject === projectName`: liefere neben `isDir`/`videoFilenames` bei `currentScannedCodecKnown` ebenfalls `hasInefficientCodec: currentScannedHasInefficientVideo, codecChecked: true` (sonst `undefined` / `false`).
   - Beim Öffnen über `#mode-movie` (`Z. 1919`): übergib `hasInefficientCodec: projCtx.hasInefficientCodec, codecChecked: projCtx.codecChecked, smartConversionDefault: isSmartConversionEnabled()` an `openFilmWizard`.
   - Beim Öffnen der Filmreihe über `#btn-bulk-queue-movies` (`Z. 11730–11765`): übergib pro Item `hasInefficientCodec: typeof item.has_inefficient_codec === "boolean" ? item.has_inefficient_codec : undefined` und `codecChecked: typeof item.codec_checked === "boolean" ? item.codec_checked : (typeof item.has_inefficient_codec === "boolean" ? true : undefined)` sowie `smartConversionDefault: isSmartConversionEnabled()` auf `openFilmWizard`.
   - In `handleSmartInboxClick(projectName, mediaType, suggestionTitle)` (`Z. 12956`): schlage direkt nach `selectProject(projectName)` das Nicht-Gruppen-Item `match` in `currentSmartInboxRawSuggestions` nach; falls `match && match.codec_checked !== false && typeof match.has_inefficient_codec === "boolean"`, rufe sofort synchron `applySmartConversionDefault(match.has_inefficient_codec, { codecKnown: true })` auf.
   - In `startSeriesGroupWorkflow(groupName, files)` (`Z. 11873`):
     - Behalte die 2-Parameter-Signatur `startSeriesGroupWorkflow(groupName, files)` bei.
     - Setze oben nur die Variablen `currentShowProfileAutoH265 = null; currentProjectCodecKnown = false; currentProjectHasInefficientVideo = false;` zurück (noch **kein** `applySmartConversionDefault` vor `triggerQualityHintUpdates()` in `Z. 11971`, damit `AK9` in `inbox_group_banner.test.js:1125` und `inbox_group_seasons.test.js:1693` weiterhin zuerst synchron wirft!).
     - **Zwischen `Z. 11972` (`triggerQualityHintUpdates()`) und `Z. 12035` (`modeCard.click()`):**
       - Rufe zunächst `applySmartConversionDefault(false, { codecKnown: false })` auf.
       - Suche für jedes `f` in `files` den passenden Nicht-Gruppen-Eintrag `s` in `currentSmartInboxRawSuggestions` (`inboxFilesEntryForItem(s) === f || s.project === f || s.single_video_relpath === f`).
       - Wenn mindestens ein gefundener Eintrag `s.codec_checked !== false && s.has_inefficient_codec === true` hat → `applySmartConversionDefault(true, { codecKnown: true })`.
       - Sonst wenn **für jedes `f` in `files`** ein Eintrag mit `s.codec_checked !== false && typeof s.has_inefficient_codec === "boolean"` existiert → `applySmartConversionDefault(false, { codecKnown: true })`.
   - In `selectShow` (`Z. 3630–3642`):
     - `const hasProfilePref = Boolean(profile.is_custom || profile.auto_h265 === "j");`
     - `currentShowProfileAutoH265 = hasProfilePref ? (profile.auto_h265 === "j" ? "j" : "n") : null;`
     - Setze `if (convertCb) { convertCb.checked = resolveSeriesConvertDefault(); }` (ohne `dispatchEvent`, da `selectShow` in `Z. 3747` bereits `updateSizeEstimation("series")` + `triggerQualityHintUpdates()` aufruft).
   - In `#btn-preview-execute` (`Z. 9337–9366`, Speichern via `POST /api/profile`):
     - `const rawConvertChecked = Boolean(document.getElementById("series-option-convert")?.checked);`
     - Berechne `auto_h265`:
       - Wenn `!rawConvertChecked && currentProjectCodecKnown && !currentProjectHasInefficientVideo`:
         - `currentShowProfileAutoH265 === "j"` → `"j"`
         - `currentShowProfileAutoH265 === "n"` → `"n"`
         - `currentShowProfileAutoH265 === null` → `(isSmartConversionEnabled() ? "j" : "n")`
       - Sonst: `rawConvertChecked ? "j" : "n"`.
   - Exponiere im bestehenden `globalThis`-Block (`Z. 12910`) zusätzlich `applySmartConversionDefault`, `resolveSeriesConvertDefault`, `resolveMovieConvertDefault`, `handleSmartInboxClick`, `selectShow`.

6. **Dokumentation (`ROADMAP.md`) & Tests (`tests/test_av1_smart_conversion.py`, `tests/frontend/av1_smart_conversion.test.js`):**
   - Ergänze am Ende von `ROADMAP.md` Abschnitt `## 105.` (`[x] erledigt`).
   - Schreibe kompakte, aussagekräftige Tests in `tests/test_av1_smart_conversion.py` (`unittest.TestCase` ohne `pytest`-Import) und `tests/frontend/av1_smart_conversion.test.js` (`node:test` + `node:assert/strict`), die sämtliche neuen Pfade inkl. der R1-Randfälle (`phase=structure` in Filmreihe, Schritt-4-`resetSizeEstimate` bei spätem `applySmartConversionResult(false)`, Erst-Speichern eines Serien-Profils bei AV1-Staffel, Bewahren von `auto_h265: "j"`, Sample- & `attached_pic`-Ausschluss sowie synchrones `?v=137`) abdecken.
