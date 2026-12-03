### Interner Plan- & Vertrags-Review zu `ROADMAP #105` (Runde 3, Basis: Commit `3c004a2`)

Subagent: `97aa0f9a-906a-41d3-9032-9a16c10b5fd1` (`Internal Plan & Collision Reviewer`)
Urteil Runde 3: `VERDICT: APPROVE` (0 `[kritisch]`, 0 `[wichtig]`, 0 `[kosmetisch]`)

Alle Einwände aus R1 (`1`–`9`) und R2 (`1`–`3`) sind in Revision R3 lückenlos, konsistent und rückwärtskompatibel mit sämtlichen bestehenden Backend- und Frontend-Tests aufgelöst:
- Backend (`gui/core/media.py`, `gui/api/project_api.py`, `API.md`): `-select_streams V:0` + `attached_pic`-Filter lösen Cover-Art-Fehlalarme; Vorziehen von `find_sample_video_files` unter Beibehaltung der `os.path.getsize(gvf)`/`log_message`-Schleife hält `tests/test_inbox_suggestions.py:548-574` (`test_ak11`) und `tests/test_inbox_analyze_cache.py` grün; `scan_codec_checked` in `/api/scan-project` ist widerspruchsfrei zu `/api/inbox/analyze` definiert und `API.md` ist im Scope enthalten.
- Frontend (`gui/static/js/film_wizard.js`, `gui/static/app.js`, `gui/static/index.html`): State-Resets, `isSmartConversionEnabled()`, `getStoredConvertFallback(kind)`, `dispatchSafeChangeEvent(el)`, die exakte Platzierung in `scanProject` (vor `Z. 3029`/`Z. 3053`) und `startSeriesGroupWorkflow` (zwischen `Z. 11972` und `Z. 12035`), der Step-4-`resetSizeEstimate()`-Cleanup, der `codecChecked === true`-Guard in `loadQueueItemAt` sowie der Schutz vor `auto_h265: "n"`-Vergiftung bei Erst-Profilen in `#btn-preview-execute` decken alle Eingangswege, Race Conditions und V8-/Mock-DOM-Testumgebungen ab.

VERDICT: APPROVE
