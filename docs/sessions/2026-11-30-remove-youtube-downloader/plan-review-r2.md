# Internes Plan-Review (Runde 2): Kette 1 — Rückbau YouTube, Abos & Video-/Mediathek-Downloader

**Prüfgegenstand:** Überarbeitete `docs/sessions/2026-11-30-remove-youtube-downloader/briefing.md` gegen `feat/remove-youtube-downloader` (`d8dcca3` auf Basis `9bed601`).

## Prüfergebnis

Es wurden **keine relevanten Probleme** mehr gefunden. Sämtliche 9 Findings aus Runde 1 sind vollständig, widerspruchsfrei und codegenau eingearbeitet:

1. **Mediathek-URL-Abgrenzung (`E1-AK4`, `ADR-02`):** Die Hostname-Whitelist in `gui/api/search_api.py` (inkl. Subdomains, HTTP `200 []` ohne `errors.append` bei Fremd-/YouTube-URLs sowie unauflösbaren Mediathek-Startseiten und `has_real_results = len(results) > 0` bei URLs) lässt `resolve_mediathek_url_topic()` in `gui/mw_metadata.py` für `tests/test_mediathek_url_resolution.py` unangetastet und deckt auch den bestehenden `arte.tv`-Fall in `tests/test_utils.py:2527-2555` sauber ab.
2. **Altbestands-Kompatibilität in Backend & Frontend (`E1-AK5`, `E2-AK3`, `ADR-04`):** Alle 6 NFO-Funktionen in `gui/mw_metadata.py` fangen `provider in ("ytdlp", "youtube", "ytdlp_movie")` sowie nicht-`url_mediathek:`-`http(s)://`-Film-IDs vor dem TMDb-Default lokal analog `"manual"` ab (passt auch exakt zu `tests/test_artwork_download.py:424-445`); im Frontend fällt der NFO-Agent (`app.js:18597,19277,19343`) bei `!providerSelect.value` sauber auf `"manual"` zurück.
3. **Gate-A2-Container-Testlauf vs. Host-/CI-Suite (`briefing.md:49-51,73`):** Alle 13 im expliziten Container-`--test-cmd` gelisteten Bestands-Testdateien wurden gegen den Worktree geprüft und enthalten **keinerlei** `import pytest`; `FLASK_SECRET_KEY=test-secret` verhindert `.env`-Seiteneffekte beim Import von `gui.main`.
4. **Roadmap-#97-Schutz (`E2-AK2`, `ADR-01`):** `local_download_folders` und `#settings-local-folders-container` bleiben für `getConfiguredPickerRoots` / `get_allowed_roots` erhalten, während der UI-Text in `index.html:1409-1410` vom Video-Downloader entkoppelt wird.
5. **DOM-/CSS- & Job-Randsicherheit (`E1-AK2`, `E2-AK1`, `E2-AK4`):** `#yt-losslesscut-modal` & `#yt-mapping-modal`, die 12 ungeschützten `DOMContentLoaded`-Listener (`app.js:8121-8153`), die Schutzgrenzen in `style.css` (`ab Z. 1490`, `Z. 1998`, `ab Z. 2472`), `gui/core/jobs.py` (`retry_job`), `_process_worker_body` (`ValueError`), der Retry-Button-Ausschluss in `renderQueue` (`app.js:11604`), `mw_metadata.py:3768` (`__main__`), `health.py` (`<mw_data><provider>` + `"youtube"`), die 5 `docs/wiki/*.md`-Dateien, die Diff-Begründung (~145–170 KB bei > 90 % Löschungen) sowie `utilities.css?v=1` sind vollständig abgedeckt.
6. **Mechanischer Gate-A2-Parser-Check (`briefing_stage.extract_stage`):** Direkt gegen die aktualisierte `briefing.md` für `E1` (31 Pfade, 5 AKs) und `E2` (21 Pfade, 4 AKs) ausgeführt → `missing_ak_ids: []`, `rejected_allowed_entries: []`.

---

VERDICT: APPROVE

Keine offenen Einwände.
