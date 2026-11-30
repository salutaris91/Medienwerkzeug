# Aufgabe Etappe E2 — Frontend-Rückbau, Cache-Busting, Dokumentation & JS-Tests

Setze **Etappe E2** aus `docs/sessions/2026-11-30-remove-youtube-downloader/briefing.md` (Freigabe Alex: `"Lass gerne den internen Reviewer nochmal draufgucken, insbesondere ob da noch irgendwelche Implikationen sind, die man leicht übersehen kann, irgendwelche Querverbindungen oder sowas. Dass wir das wirklich nochmal checken, dass es keine negativen Auswirkungen auf andere Punkte hat. Und dann hast du für die Kette 1 das Go. Gate A2 ist momentan noch belegt, aber das dürfte eigentlich dann auch bald frei sein."`) vollständig, sauber und strikt innerhalb der `Erlaubte Dateien` von **E2** um (`E2-AK1` bis `E2-AK4`, `ADR-01` bis `ADR-04`).

## Kernpunkte für die Umsetzung (E2)

1. **Vollständiger UI-Rückbau von Downloader, Geschwister-Modals, Abos, Queue-Retry-Button & leerem `.homepage-hero` (`E2-AK1`):**
   - `gui/static/index.html`: Entferne `#nav-youtube-downloader` (Sidebar), den `.homepage-hero`-Block (`#hero-yt-url`, `#btn-hero-yt-go`, `#btn-hero-yt-abos`), `#card-hero-abos`, `#view-youtube` sowie die außerhalb von `#view-youtube` liegenden Geschwister-Modals `#yt-losslesscut-modal`, `#yt-mapping-modal` und `#yt-merge-modal` sowie `#view-youtube-abos`.
   - `gui/static/js/welcome.js`: Entferne `fetchYoutubeSubscriptions`, behalte aber `fetchStats` und `fetchSmartInboxSuggestions` unverändert!
   - `gui/static/app.js`:
     - Behalte den Import `import { fetchStats, fetchSmartInboxSuggestions } from './js/welcome.js?v=131';` bei (**Pflicht**: `appImports.length === 12` wird in Bestandstests hart geprüft!).
     - Entferne alle YouTube-Downloader-, Merge- und Abo-Zustände, Funktionen (`handleHeroYtGo`, `window.openYoutubeAbosPage`, etc.), Navigationseinträge (`nav-youtube-downloader`, `nav-youtube-abos`) sowie zwingend alle 12 ungeschützten `DOMContentLoaded`-Listener um `Z. 8121–8153` und die Abo-Listener darunter, damit beim Start kein `TypeError` entsteht.
     - Entferne in `updateHomepageData()` den `fetchYoutubeSubscriptions`-Aufruf und das Abo-Karten-Rendering.
     - Nimm in `renderQueue()` (`um Z. 11604`) neben `"normalize"` auch `"youtube"`, `"youtube_merge"` und `"youtube_subscription_check"` vom Anzeigen des `"Task wiederholen"`-Buttons aus.
   - `gui/static/style.css`: Entferne **nur** die reinen YouTube-/`.homepage-hero`-Selektoren (`.subs-checkboxes-list`, `.yt-preview-*` um Z. 1445–1488 sowie `.homepage-hero`, `.hero-badge`, `.hero-title`, `.hero-desc`, `.hero-action-box*` um Z. 2403–2470 und den `.hero-title`-Media-Query-Eintrag um Z. 2628). **WICHTIG:** Die global geteilten Regeln ab Z. 1490 (`.modal-overlay`, `.modal-card`, `.label-sm`, `.mapping-row`), Z. 1998 (`.provider-badge.ytdlp`) und ab Z. 2472 (`.interactive-card`, `.card-hero-*`) MÜSSEN unverändert erhalten bleiben!

2. **Onboarding, Hilfe, Platzhalter & `local_download_folders`-Schutz für Roadmap #97 (`E2-AK2`):**
   - `gui/static/app.js` (`um Z. 1261`): Rendere im Docker-Onboarding nur noch `["ffmpeg", "rclone"]` (ohne `"deno"`, `"yt-dlp"`).
   - `gui/static/index.html` (`um Z. 2480`): Aktualisiere den FAQ-Text zu Systemabhängigkeiten auf `ffmpeg` und `rclone` (`brew install ffmpeg rclone`, ohne `yt-dlp`).
   - `gui/static/app.js` (`um Z. 4053`): Ändere den Platzhalter in `.manual-url` von `"z.B. ARD Mediathek oder YouTube Video URL"` auf `"z.B. ARD oder ZDF Mediathek URL"`.
   - **SCHUTZ ROADMAP #97 (`local_download_folders`):** Lass `#settings-local-folders-container`, `local_download_folders` und `getConfiguredPickerRoots` (`app.js:363`, `9948`) vollständig intakt! Formuliere in `gui/static/index.html` (`Z. 1408–1415`) lediglich Überschrift und Beschreibung neutral um (z. B. *„Zusätzliche lokale Ordner (Ordner-Browser)“* / *„Diese Ordner stehen im Ordner-Browser als zusätzliche lokale Wurzelpfade zur Verfügung.“*) und entferne in `app.js` (`um Z. 9027, 9079–9130`) nur das Befüllen der gelöschten Selects `yt-local-destination`, `abo-local-destination` und `yt-merge-local-destination`.

3. **Mediathek-Metadaten-Erhalt & NFO-Agent-Altbestands-Fallback (`E2-AK3`):**
   - Lass alle `provider === "mediathek"`-Pfade (`badge-mediathek`, `provider-badge mediathek`, `applyNfoAgentMediathekSelection`, `(Mediathek...)`-Bereinigung in `app.js` und `film_wizard.js`) sowie die passive `.provider-badge.ytdlp`-Anzeige (`app.js` um Z. 3159, 3565) vollständig erhalten.
   - Im NFO-Agenten (`gui/static/app.js` um `Z. 18597–18602`, `Z. 19277`, `Z. 19343–19354`): Setzt das Vorbelegen `providerSelect.value = ...` auf einen im `<select id="nfo-agent-provider">` nicht vorhandenen Alt-/Sonder-Provider (`!providerSelect.value`, z. B. `"ytdlp"`, `"youtube"`, `"mediathek"`), setze `providerSelect.value = "manual"` (und falle in `submitNfoAgentJob()` bei `!provider` ebenfalls auf `"manual"` zurück; brich `loadEpMetadata` bei `!prov || prov === "manual"` ab), damit das Speichern von `tvshow.nfo`/`movie.nfo` niemals wegen `provider: ""` übersprungen wird.

4. **Synchrones Cache-Busting, Dokumentation & Frontend-Tests (`E2-AK4`):**
   - Zähle die `?v=`-Version in `gui/static/index.html` (`style.css?v=131`, `app.js?v=131`; `utilities.css?v=1` bleibt auf `1`!), in allen 12 `./js/...?v=131`-Imports in `gui/static/app.js` und in allen 3 `./...?v=131`-Imports in `gui/static/js/film_wizard.js` synchron auf `131` hoch.
   - Bereinige alle YouTube-/Downloader-/`yt-dlp`-/`deno`-Angaben in `API.md`, `README.md` sowie `docs/wiki/index.md`, `docs/wiki/architecture.md`, `docs/wiki/api-and-frontend.md`, `docs/wiki/processing-flow.md` und `docs/wiki/settings-and-storage.md` (Mediathek als Metadatenquelle bleibt dokumentiert).
   - Entferne die obsoleten `fetchYoutubeSubscriptions`-Stubs/Tests in den 8 erlaubten `tests/frontend/*.test.js`-Dateien und ergänze kompakte Tests (≤ 15 KB) für `E2-AK1` bis `E2-AK4` in `tests/frontend/remove_youtube_e2.test.js`.
   - Keine Dateien außerhalb von E2 `Erlaubte Dateien` verändern!
