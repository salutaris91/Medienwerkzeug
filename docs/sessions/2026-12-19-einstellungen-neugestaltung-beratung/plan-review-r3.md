# Plan-Review Runde 3 — Schlussprüfung (`internal-plan-reviewer`, 2026-12-20)

Unabhängiges technisches Plan-Review Runde 3 (`76e82465-4e66-4105-9179-b7b8f3fd245c`) zu `briefing.md` (`status: draft`, SHA-256 `5179485dcfb9e7c6cc129bfcf8cf55342b7af76b1d7a8b9fa39f0f5d124ea8b7`) gegen `plan-review-r1.md`, `plan-review-r2.md`, `synthese.md` und den echten Produktiv- und Testcode im Worktree.

## Ergebnis der Nachprüfung aller 6 Befunde aus Runde 2

1. **`E3-AK1.3` — Synchrones `#folder-picker-roots`-Rendering, bedingter Kaltstart-Fetch & `#folder-picker-docker-hint` (behoben):** `openFolderPicker(..., { multiRoot: true })` rendert `#folder-picker-roots` initial immer synchron aus `getConfiguredPickerRoots()` + gecachten `docker_mount`-Wurzeln, legt den regulären Prefetch in `loadSettings()` / Onboarding-Start und lädt in `openFolderPicker` nur bei `!isOpenLocalFolderEnabled() && leerem Mount-Cache && configuredRoots.length === 0` nach (`roadmap_97_folder_picker_sync.test.js:206–432, 608–640` & `roadmap_116_emby_settings_ux.test.js:362` bleiben grün).
2. **`E1-AK2.1` — Reihenfolge vor `DEFAULT_SETTINGS.items()` & `copy.deepcopy(...)` in `load_settings()` (behoben):** `normalize_settings_model(settings)` läuft in `load_settings()` (`gui/core/persistence.py:539–605`) vor der `DEFAULT_SETTINGS.items()`-Auffüllschleife; alle `DEFAULT_SETTINGS`-Übernahmen verwenden `copy.deepcopy(...)`.
3. **`E2-AK1.1` — Erhalt des Substrings `Zusätzliche lokale Ordner (Ordner-Browser):` (behoben):** `tests/frontend/remove_youtube_e2.test.js:157` bleibt unverändert grün.
4. **`E2-AK1.1` — `style.css`-Tail- & Kontrast-Parser-Invariante bereits in `E2` (behoben):** Verbot von `in oklch`, `color-mix(`, `color: var(--accent)` und `@media`-Farb-Overrides auf flach geparsten Selektoren am Ende von `gui/static/style.css` greift bereits verbindlich in `E2` (`roadmap_116:397–417`, `roadmap_112:1141–1163`).
5. **`E1-AK1.1`, `E1-AK1.4`, `E1-AK3.3` — JSON-Fehlervertrag `/api/list-subfolders`, `GET`-Allowlist & Dateigranularität in `_is_forbidden_allowed_root` (behoben):** `handle_api_list_subfolders` antwortet stets mit `jsonify({"error": "..."}), 400|403`; Pre-Onboarding-`is_allowlist` für `/api/system/mounted-roots` und `/api/list-subfolders` ist auf `request.method == "GET"` begrenzt; `_is_forbidden_allowed_root` sperrt für `MW_SETTINGS_FILE`, `MW_ENV_FILE` und `RCLONE_CONFIG` exakt die Dateipfade (nie deren `dirname`).
6. **`E2-AK1.1` & `E2-AK1.3` — Alt-Reiternamen in `index.html:1355` & `app.js:14900` (behoben):** Beide Stellen sind explizit im Plan verankert. Unverbindlicher Umsetzungshinweis (`[kosmetisch]`, kein Blocker): In `app.js:14861` und `14900` lautet das Linkziel *„Einstellungen > Ordner & Bibliothek“* (`tab-paths`), beim `media_server_skipped`-Banner in `app.js:15088` (*`#settings-media-server`* in `tab-sync`) passend *„Einstellungen > Dienste & Verbindungen“*.

## Verbleibende Restrisiken & ungeprüfte Punkte
- Im rein lesenden Plan-Review-Kontext wurden keine Testprozesse aktiv gestartet (statische Prüfung am echten Worktree-Code; Live-Tests laufen im Gate-A2-Runner und Host-Agenten).
- Nach Alex' Plan-Freigabe wird `status: approved` samt wörtlichem `approval_quote` in `briefing.md` gesetzt, bevor `kit-run-gate-a2` startet.
- Reales `/proc/self/mountinfo`-Verhalten auf `nas-ts` und 5-Theme-Darstellung im echten Browser werden durch die neuen Tests in `E1`–`E3`, den lokalen Browser-Check und Alex' Handtest verifiziert; `scripts/refresh_graphify.sh` zieht der Host-Agent nach Abschluss der Code-Etappen nach.

VERDICT: APPROVE
1. Keine blockierenden Einwände — alle 9 Befunde aus Runde 1 und alle 6 Befunde aus Runde 2 sind vollständig und widerspruchsfrei im Plan verankert.
