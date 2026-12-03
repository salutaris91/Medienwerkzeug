### Interner Plan- & Vertrags-Review zu `ROADMAP #105` (Runde 2, Basis: Commit `3c004a2`)

Subagent: `97aa0f9a-906a-41d3-9032-9a16c10b5fd1` (`Internal Plan & Collision Reviewer`)
Urteil Runde 2: `VERDICT: REVISE` (3 Test-Sandbox-/Guard-Einwände: 2 `[kritisch]`, 1 `[kosmetisch]`)

1. `[kritisch]` `gui/static/app.js` (`applySmartConversionDefault`): Event-Dispatch mit `typeof Event === "function" ? new Event("change") : { type: "change" }` und `try/finally` um `isApplyingSmartConversion` absichern, damit `E3-AK3` in `tests/frontend/film_wizard.test.js:1849-1882` (`vm.runInNewContext` ohne `Event`) nicht mit `ReferenceError` abbricht.
2. `[kritisch]` `gui/static/app.js` (`startSeriesGroupWorkflow` & `applySmartConversionDefault`): Den `applySmartConversionDefault`-Block in `startSeriesGroupWorkflow` **zwischen** `Z. 11972` (`triggerQualityHintUpdates()`) und `Z. 12035` (`modeCard.click()`) platzieren und `dispatchEvent`-Rückgaben mit `if (res && typeof res.catch === "function") res.catch(() => {})` sichern, damit `AK9` in `tests/frontend/inbox_group_banner.test.js:1125` und `tests/frontend/inbox_group_seasons.test.js:1693` kein `ERR_UNHANDLED_REJECTION` auslösen.
3. `[kosmetisch]` `gui/static/app.js` (`getStoredConvertFallback` & Smart-Default-Reads): `try/catch` + `typeof localStorage !== "undefined"` sowie `(typeof currentSettings !== "undefined" && currentSettings) ? currentSettings.smart_conversion_default !== false : true` verwenden (Schutz für `AK10`/`AK16` in `inbox_group_banner.test.js` und TDZ vor `Z. 6555`).
