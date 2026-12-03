# Plan-Review Runde 1 (`ROADMAP #105`)

Reviewer-Subagent: `8a264120-f91c-4866-b8a4-5c30b550832b` (`03-review-modus.md`)

---

## 1. Strategische & architektonische Einschätzung zu Ansatz 3 (inkl. Zweifel & Alternativen)

**Gesamturteil zum Ansatz:**
Ansatz 3 trifft die **tatsächliche Hauptursache** präzise und ist im Kern der **richtige, verhältnismäßige Zuschnitt** — mit einer wichtigen Einschränkung beim **allerersten Kaltstart nach Container-Neustart** und einer Überlegung zum **15-s-Snapshot-Fenster**:

### Zu 1a) Monolithisches `/api/preview_process` + Step-3-Prefetch vs. Step-4-Entkopplung vs. früheres Vorwärmen
1. **Warum es heute unter Hintergrundlast (`ffmpeg`/`rsync`/`rclone`) so stark bremst:**
   - Auf dem NAS läuft Medienwerkzeug im Docker-Container direkt auf dem gemounteten Dateisystem (`docker-compose.yml:16`). Wenn `ffmpeg` oder `rsync` parallel große Videodateien schreibt, verdrängt der Linux-Page-Cache zwischengespeicherte Klein-Dateien (`.nfo`) bzw. konkurriert um HDD-Kopfbewegungen.
   - Aktuell führt **jeder** Aufruf von `handle_api_preview_process()` (`gui/api/queue_api.py:378–398`) zwei komplette Verzeichnis-Walks plus dreifache `os.listdir`-Läufe und für jeden Filmordner ein ungecachtes `open() + read() + ET.fromstring()` aus (~1.000 zufällige Klein-Reads pro Vorschau = auf drehenden RAID-Platten unter Last leicht 5–15+ Sekunden).
   - **Ab dem 2. Film (und dauerhaft im laufenden Container)** löst Ansatz 3 dieses Problem nahezu vollständig: `_folder_entry_cache` hält die geparsten NFO-IDs und bereinigten Titel-Tokens im Python-Prozessspeicher (wenige MB RAM), selbst wenn `ffmpeg`/`rsync` den Betriebssystem-Cache komplett überspült.
2. **Ehrlicher Schwachpunkt von reinem Ansatz 3 (Kaltstart + schnelles Überspringen von Schritt 3):**
   - Beim **allerersten Film nach einem Container-Start/Update** (oder wenn die NAS-Platten aus dem Standby anlaufen: ~5–10 s Spin-up) muss der Backend-Index einmalig alle Filmordner scannen und alle vorhandenen `.nfo`-Dateien lesen.
   - In Schritt 3 steht explizit *„Automatischer Poster-Download (TMDb) ist aktiv. Dieser Schritt kann übersprungen werden.“* (`gui/static/js/film_wizard.js:301`). Klickt man in Schritt 3 sofort auf `Weiter` oder `Überspringen` (< 1 s), reicht der Vorsprung aus Schritt 3 beim Kaltstart unter schwerer Plattenlast nicht aus — Schritt 4 wartet dann einmalig trotzdem noch die Restzeit des Erst-Scans ab.
3. **Warum eine UI-Entkopplung in Schritt 4 (`skip_similar` + asynchrones Nachladen) fachlich riskant wäre (Gegenempfehlung):**
   - Würde man `Zielpfad` + `Umbenennungen` + `Jetzt final verarbeiten` sofort (< 15 ms) freischalten und `similar_existing` erst Sekunden später nachladen, hebelt man den eigentlichen Schutzzweck von `#91` (*„Diesen Film hast du schon auf dem NAS“*) genau dann aus, wenn das NAS langsam ist: Man klickt bereits auf `Jetzt final verarbeiten`, bevor die Duplikat-Warnung überhaupt aufgepoppt ist (oder hat Layout-Springen kurz vor dem Klick). Daher ist es fachlich richtig, dass die Vorschau komplett ist, bevor der Start-Button freigegeben wird.
4. **Bessere, minimal-invasive Ergänzung falls Kaltstart-Wartezeit ebenfalls verschwinden soll (Option „Ansatz 3+“):**
   - Die NAS-Zielkategorie (`nas_destination_id`, fast immer `"1"` = `/Filme`) steht bereits beim Öffnen von Projekt/Assistent fest; `_get_category_index(category_root)` hängt **nicht** vom gewählten Film ab.
   - *Wichtig:* Im Frontend darf `open()` / `selectMovieInWizard()` **nicht** einfach `/api/preview_process` aufrufen (das würde bestehende Frontend-Tests wie `tests/frontend/film_wizard.test.js:1320` und strikte `Unexpected URL`-Mocks in `tests/frontend/provider_badges.test.js:365` brechen!).
   - Stattdessen könnte man entweder **(a)** beim Backend-Start (`gui/main.py`) bzw. beim ersten `/api/scan-project` (`type == "movie"`) einmalig einen niedrigprioren Daemon-Thread starten, der `_get_category_index` für die konfigurierten Film-Kategorien im Hintergrund vorwärmt, oder **(b)** es bewusst bei Ansatz 3 belassen und in Kauf nehmen, dass **nur der allererste Film nach einem Container-Neustart** beim sofortigen Überspringen von Schritt 3 einmalig kurz lädt und alle weiteren Filme sofort da sind. Beides ist sauber; (a) kostet im Backend ~15 Zeilen ohne API-/Frontend-Komplexität.
5. **Zu `optCopyPcloud` / `optPcloudDest`-Wechseln in Schritt 4 (`gui/static/js/film_wizard.js:3158–3178`):**
   - Ein Wechsel von pCloud ändert im Backend ausschließlich die zweite Textzeile von `preview["destination"]` (`gui/api/queue_api.py:166–173`). Mit dem warmen Backend-Index aus ADR 1 dauert ein erneuter `/api/preview_process`-Aufruf in Schritt 4 ohnehin nur noch wenige Millisekunden (nur Inbox-Ordner mit 1–5 Dateien + RAM-Index). Eine Sonderlogik im Frontend für pCloud-Wechsel ist daher nicht nötig — **aber** Achtung bei der Cache-Strategie in `loadStep4Preview()` (siehe kritisches Finding #2 unten!).

### Zu 1b) Zweistufiges Cache-Modell (`_SNAPSHOT_TTL_S = 15.0` vs. reiner `stat`-Check)
- **Zweifel am 15-s-Blindfenster (`_SNAPSHOT_TTL_S = 15.0`):**
  - `root_sig` (`category_root` `st_mtime_ns`) und `genre_sigs` ändern sich unter POSIX/Linux/macOS **nur**, wenn direkte Unterordner angelegt/gelöscht/umbenannt werden — **niemals**, wenn innerhalb eines bestehenden Filmordners (`Filme/X-Men/movie.nfo`) eine NFO angelegt, editiert oder ersetzt wird!
  - Genau deshalb musste der Plan-Entwurf bereits anfangen, bestehende Tests wie `test_ak1_stage1_id_match_and_nfo_variants` (`tests/test_similar_titles_hint.py:114`) manuell zu patchen, und übersieht prompt weitere Schreibpfade (`handle_api_fsk_batch_apply`, asynchroner Thread in `handle_api_normalize_films_apply`, externe SMB-/Emby-/TinyMediaManager-Änderungen innerhalb von 15 s).
- **Wofür braucht man Stufe A überhaupt?**
  - Innerhalb **desselben** `handle_api_preview_process()`-Aufrufs (`gui/api/queue_api.py:378` & `393`) rufen `find_movie_folders_by_id` und `find_similar_movie_folders_by_name` im Abstand von **< 1 ms** nacheinander `_get_category_index(target_base)` auf. Auf einem lokalen Docker-Mount kosten 1.000 gecachte `stat()`-Prüfungen in Stufe B ~3–8 ms; über ein langsames macOS-SMB-Mount können 2.000 `stat()`-Roundtrips aber ~1–3 s kosten.
- **Empfehlung zu 1b:**
  - `_SNAPSHOT_TTL_S` deutlich kürzer wählen (z. B. **`2.0` s** statt `15.0` s: eliminiert den Doppel-Walk in `queue_api.py` und schnelles Hin-und-her-Klicken über SMB komplett, verkürzt das Blindfenster für externe In-Folder-Edits aber um Faktor 7,5), **und** alle internen Schreibpfade + `clear_similar_titles_cache()` in Tests sauber korrigieren (siehe Findings #4 und #6).

### Zu 1c) Weitere Flaschenhälse im Film-Assistenten unter laufender Verarbeitung
1. **Keine Lock-Blockaden gefunden:** `job_queue_worker`, `system_metrics_worker` (`processor.py:4018`, nutzt separate Probe-Prozesse), `folder_size_monitor` (`helpers.py:535`) und `waitress` (`threads=16`, `gui/main.py:303`) halten keine globalen Locks, die `/api/preview_process` ausbremsen.
2. **Wichtige Beobachtung zu `/api/estimate-conversion` (`gui/static/js/film_wizard.js:985, 1456`, `gui/core/media.py:176–238`):**
   - Sobald Schritt 4 die Vorschau geladen hat und `Zu H.265 konvertieren` aktiv ist (Default `true`), startet `refreshSizeEstimate()` im Hintergrund einen **echten 15-Sekunden-`ffmpeg`-Test-Encode** (`timeout=20` s, VAAPI oder `libx265`).
   - **Konsequenz für diesen Plan:** Die Entscheidung in ADR 3 (*„kein `/api/estimate-conversion` in Schritt 3“*) ist **goldrichtig und zwingend beizubehalten** — ein Vorziehen der Größenprognose nach Schritt 3 würde das NAS unter Last aktiv ausbremsen!
3. **Kollisions-`ffprobe` in `gui/api/queue_api.py:284–301`:**
   - Nur wenn der Zielordner `nas_path` **und** die exakt gleichnamige Zieldatei bereits auf dem NAS existieren, ruft `handle_api_preview_process` synchron zweimal `media.get_media_info()` (`ffprobe`, `timeout=15` s in `gui/core/media.py:279`) auf. Für neue Filme (Normalfall) greift `os.path.exists(nas_path) == False` (1 `stat`). Kein Handlungsbedarf in `#105`.

---

## 2. Konkrete technische Findings (sortiert nach Schwere)

### `[kritisch]`
1. `tests/frontend/inbox_split_project.test.js:574–595` & ADR 4 (`--allowed-paths`): Hartcodierte `?v=136`-Assertions brechen beim Bump auf `?v=137`, Datei fehlt in `--allowed-paths` (und `AK6` in `film_wizard_prefetch.test.js` muss `>= 137` statt `=== 137` prüfen).
2. `gui/static/js/film_wizard.js:1369, 3151–3178` vs. `tests/frontend/film_wizard.test.js:1050–1091, 1658, 1734`: Ziel-Optionswechsel in Schritt 4 müssen den Step-3-Prefetch umgehen/invalidieren (`{ force: true }`), sonst brechen bestehende Race-/Reload-Regressionstests.
3. `gui/static/js/film_wizard.js:1397–1479` (ADR 3): Fehler- und `{}`-Stub-Behandlung beim Beitritt von `loadStep4Preview()` zu einem laufenden Step-3-In-Flight-Promise spezifizieren, damit Schritt 4 bei Fehlern weder auf `"Wird berechnet..."` einfriert noch in Schritt 3 `UnhandledPromiseRejection` auslöst.

### `[wichtig]`
4. `gui/api/nas_api.py:645, 1563, 2162–2242` & `gui/workers/processor.py:3773` (ADR 2): `invalidate_similar_titles_cache()` in `handle_api_normalize_films_apply` muss in den `finally:`-Block des Hintergrund-Threads `_run()` (`Z. 2237`); Funktionsname `handle_api_nas_resolve_duplicate_global` korrigieren; `handle_api_fsk_batch_apply` und direkte `process_worker`-Läufe ergänzen.
5. `gui/core/similar_titles.py:17, 181, 253–271, 330–375` vs. `gui/core/health.py:317` (ADR 1): 9er-Video-Extension-Set (`.webm`, `.m2ts`) für NFO-Auflösungsparität übernehmen, NFO-XML-Reads lazy erst in Stufe 1 für nicht-ausgeschlossene Kandidaten ausführen (keine 1.000 NFO-Reads/Warn-Logs bei `manual`/`ofdb`/Stufe 2) und `os.scandir` sortiert + `OSError`-gesichert traversieren.
6. `gui/core/similar_titles.py`, `tests/conftest.py` & `tests/test_similar_titles_hint.py:114` (ADR 1/2): `st_ino` in NFO-Signatur aufnehmen, `clear_similar_titles_cache()` in `test_ak1` sowie `TestSimilarTitlesHint.setUp()` rufen (`unittest`-Kompatibilität & Linux-4ms-Coarse-Clock), Single-Flight per `(start_gen, norm_root)` gegen parallele Invalidierung absichern (optional `_SNAPSHOT_TTL_S` von `15.0` s auf `2.0` s senken).
7. `gui/static/js/film_wizard.js:1424–1457, 1484, 2553, 2783` (ADR 3): Bei Step-4-Übernahme eines Step-3-Prefetch `currentPreviewPayload`, Checkbox-Snapshots, `refreshSizeEstimate()` und `artwork_overrides` im finalen `/api/process`-Payload vollständig erhalten; Prefetch auch in `resetCurrentMovieState()` und `selectMovieInWizard()` zurücksetzen.

### `[kosmetisch]`
8. `gui/api/project_api.py:1550` (ADR 1): Zeilenverweis für `_probe_file_single_flight` von `1275` auf `1550` aktualisieren.

---

## 3. Abschlussurteil

VERDICT: REVISE

1. `[kritisch]` `tests/frontend/inbox_split_project.test.js:574–595` & ADR 4: Hartcodierte `?v=136`-Assertions auf `>= 136` + Gleichlauf umstellen und in `--allowed-paths` aufnehmen.
2. `[kritisch]` `gui/static/js/film_wizard.js:1369, 3151–3178`: Ziel-Optionswechsel in Schritt 4 müssen `{ force: true }` nutzen.
3. `[kritisch]` `gui/static/js/film_wizard.js:1397–1479`: Status-Envelope `{ status: "ok" | "invalid" | "error" }` für Step-3-Prefetch & In-Flight-Joining spezifizieren.
4. `[wichtig]` `gui/api/nas_api.py` & `gui/workers/processor.py`: `_run()`-`finally` bei `normalize-films/apply`, `handle_api_nas_resolve_duplicate_global`, `handle_api_fsk_batch_apply` und `process_worker` ergänzen.
5. `[wichtig]` `gui/core/similar_titles.py`: 9er-Video-Extensions für primäre NFO-Auflösung, Lazy-NFO-Read erst in Stufe 1 für Nicht-Excludes, sortiertes & `OSError`-gesichertes `os.scandir`.
6. `[wichtig]` `gui/core/similar_titles.py` & Tests: `(st_mtime_ns, st_size, st_ino)` auf NFOs, `_SNAPSHOT_TTL_S = 2.0`, `clear_similar_titles_cache()` in `setUp()`/`test_ak1`, Single-Flight nach `(start_gen, norm_root)`.
7. `[wichtig]` `gui/static/js/film_wizard.js`: Volle State-Parität bei Prefetch-Übernahme in Schritt 4 + Reset in `resetCurrentMovieState()`/`selectMovieInWizard()`.
8. `[kosmetisch]` `gui/api/project_api.py:1550`: Zeilenverweis korrigieren.
