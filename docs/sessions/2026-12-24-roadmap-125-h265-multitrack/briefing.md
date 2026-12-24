---
kind: plan
status: approved
roadmap_item: "125"
session: 2026-12-24-roadmap-125-h265-multitrack
approved_by: alex
approved_on: 2026-12-24
approval_quote: "Perfekt, klingt gut, Schatz. Du hast mein Go."
source: code
---

# Briefing — `ROADMAP #125` (Ansatz A): H.265-Mehrspur-Erhalt aller Audio-/Untertitelspuren, 3-Punkt-Größenprognose, früher Schritt-1-Prefetch & Serien-Parität

- **Stand / Basis:** `main` (`780ccc6`), Branch `feat/roadmap-125-h265-multitrack-estimate` (Commit 1 = `#216`-Huckepack in `VERLAUF.md`)
- **Freigaben von Alex (2026-12-24):**
  - `Alex: „ja Ansatz A; analyse bei 264 codec wäre super, wenn das schon quasi ab schritt 1 des wizards startet damit es quasi durchgelaufen ist, wenn ich hinten ankomme“`
  - `Alex: „Perfekt, klingt gut, Schatz. Du hast mein Go.“`
- **Umfang:** 1 geschlossene Etappe (Backend + API + Film- & Serien-Assistent + Legacy-Anzeige + 5-Theme-WCAG-AA-CSS + `API.md` + Tests, synchrones Cache-Busting `?v=160` → `?v=161`).
- **Nicht im Scope (bewusst abgegrenzt):**
  - Keine Änderungen an `ROADMAP.md` oder `STAND.md` im Container-Lauf (Pflege erfolgt nach Review auf dem Host).
  - Keine neuen Drittanbieter-Abhängigkeiten (ausschließlich bestehendes `ffmpeg`/`ffprobe`, Python-Stdlib und Vanilla-JS/CSS).
  - Kein Blockieren der Konvertierung bei geringer/negativer Ersparnis (nur klare Warn-/Hinweis-UX; Nutzer behält bewusste Wahl).

---

## Erlaubte Dateien

- `gui/core/media.py`
- `gui/workers/processor.py`
- `gui/api/search_api.py`
- `gui/static/js/format.js`
- `gui/static/js/film_wizard.js`
- `gui/static/js/series_wizard.js`
- `gui/static/js/nfo_editor.js` (Achtung: bestehende Zeilen-Invariante `<= 1073` Zeilen exakt einhalten — nur `?v=160` → `?v=161`!)
- `gui/static/js/nfo_ui.js` (nur `?v=160` → `?v=161`)
- `gui/static/app.js` (Achtung: Import-Zähler exakt `12` relative `./js/...`-Imports beibehalten!)
- `gui/static/style.css` (keine `oklch`/`color-mix`-Funktionen; 5-Theme-WCAG-AA `>= 4,5:1` Text / `>= 3,0:1` Rahmen + `@media (forced-colors: active)`)
- `gui/static/index.html` (`style.css?v=161`, `app.js?v=161`; `utilities.css?v=1` unverändert lassen!)
- `API.md`
- `tests/test_*.py`
- `tests/**/test_*.py`
- `tests/**/*.test.js`

---

## Akzeptanzkriterien

- **AK1 — Verlustfreier Mehrspur-Erhalt & `mov_text → srt`:** `build_hevc_ffmpeg_cmd()` selektiert exakt den ersten echten Videostream (`-map 0:V:0`, ohne `attached_pic`-Cover), übernimmt alle Audio- (`-map 0:a? -c:a copy`), Untertitel- (`-map 0:s? -c:s copy` plus `-c:s:<idx> srt` für erkannte `mov_text`-Spuren), Schrift- (`-map 0:t?`), Metadaten- (`-map_metadata 0`) und Kapitelspuren (`-map_chapters 0`), und `gui/workers/processor.py` (`tool_batch_convert`) nutzt `media.get_video_codec()` (`V:0`).
- **AK2 — 3-Punkt-Größenprognose, Fallback-Transparenz & Pfad-Confinement:** `estimate_conversion_details()` misst Videos `>= 60 s` über 3 verteilte Stichproben (`20 % / 50 % / 80 %`, je `5 s`, `< 60 s` Einzelprobe) mit VAAPI→`libx265`-Fallback und markiert Verlaufs-Fallbacks transparent (`method`, `is_fallback`, `samples_count`, `audio_tracks`, `subtitle_tracks`), während `konvertierung_schaetzen()` rückwärtskompatibel `float` liefert; `POST /api/estimate-conversion` erzwingt striktes `inbox_dir`/`realpath`/`commonpath`/Symlink-Confinement (`400` bei Verstößen), unterstützt Ordner-, Einzeldatei- und Gruppenprojekte und ist in `API.md` dokumentiert.
- **AK3 — Vorzeichen-Fix, Warn-UX, 5-Theme-WCAG-AA & synchrones `?v=161`:** `formatConversionEstimate()` in `gui/static/js/format.js` formatiert Vergrößerung korrekt als `+X%` (`tone: "danger"` + Warnung, niemals `--X%`), geringe Ersparnis (`< 10 %`) als `tone: "warn"` mit ruhigem Hinweis und Fallback transparent; alle 5 Themes erreichen WCAG AA (`>= 4,5:1` Text, `>= 3,0:1` Rahmen, ohne `oklch`/`color-mix`, mit `@media (forced-colors: active)`) und synchrones Cache-Busting `?v=161` (`utilities.css?v=1` unverändert, `app.js` 12 / `film_wizard.js` 3 Imports, `nfo_editor.js <= 1073` Zeilen).
- **AK4 — Früher Schritt-1-Prefetch bei H.264/ineffizientem Codec & Serien-Assistent-Parität:** Film- und Serien-Assistent starten die Größenprognose still ab Schritt 1 ausschließlich bei `codecChecked === true && hasInefficientCodec === true && convertChecked === true` und bekannten Videopfaden, übernehmen das Ergebnis auf der Abschlussseite ohne Doppel-Request aus Cache/In-Flight (inkl. Teilmengen-Summierung bei abgewählten Serienfolgen), rendern die Prognose in `#mw-sw-size-estimate` in Schritt 5 des Serien-Assistenten und starten bei H.265/AV1 oder ungeprüftem Codec keinen Schritt-1-Prefetch.

---

## Anforderungen & technische Spezifikation

### 1. Verlustfreier Mehrspur-Erhalt in `.mkv` inkl. `attached_pic`-Schutz & `mov_text → srt` (`AK1`)

**Dateien:** `gui/core/media.py`, `gui/workers/processor.py`

1. **Stream-Probe-Helfer in `gui/core/media.py`:**
   - Schreibe einen kompakten, fehlertoleranten Helfer `probe_conversion_streams(filepath)` (oder ähnlich), der bei real existierender Datei (`os.path.isfile(filepath)`) über einen einzigen `ffprobe`-Aufruf (`-v quiet -print_format json -show_streams`, `timeout=10`) ermittelt:
     - `audio_count` (`int`, Anzahl Audio-Streams),
     - `subtitle_codecs` (`list[str]`, Codec-Namen aller Untertitel-Streams in Reihenfolge ihres Untertitel-Stream-Indexes `0..K-1`, kleingeschrieben),
     - `subtitle_count` (`int`, `len(subtitle_codecs)`),
     - `has_attached_pic` (`bool`, ob ein Video-Stream `disposition.attached_pic == 1` besitzt).
   - Existiert `filepath` nicht (z. B. Dummy-Pfade in `tests/test_docker_conversion.py` wie `"/path/to/in.mp4"` oder `"in.mp4"`) oder schlägt `ffprobe`/JSON-Parsing fehl: **kein Fehler**, sondern sicherer Default (`None` / leere `subtitle_codecs`, damit `build_hevc_ffmpeg_cmd()` deterministisch ohne I/O-Abhängigkeit läuft).
2. **`build_hevc_ffmpeg_cmd()` (`gui/core/media.py:122–176`):**
   - Optionaler Parameter `stream_info=None` (damit `estimate_conversion_details()` / Tests vorab geprobte Stream-Infos weiterreichen können, ohne `ffprobe` pro Stichprobe dreimal aufzurufen; bei `stream_info is None` wird `probe_conversion_streams(input_path)` nur aufgerufen, wenn `input_path` real existiert).
   - Explizites, `attached_pic`-sicheres Matroska-Mapping (nach `-i <input_path>` und ggf. `-t <duration>`):
     - `-map 0:V:0` (großes `V`! Wählt ausschließlich den ersten echten Videostream und schließt eingebettete Cover-Bilder `attached_pic` aus, damit weder VAAPI `-vf format=nv12,hwupload` noch der HEVC-Encoder crashen).
     - `-map 0:a?` (alle vorhandenen Tonspuren, optional falls Video stumm).
     - `-map 0:s?` (alle vorhandenen Untertitelspuren, optional).
     - `-map 0:t?` (alle eingebetteten Schriftarten/Attachments, optional).
     - `-map_metadata 0` und `-map_chapters 0` (Container-/Stream-Metadaten, Sprach-Tags, Forced-/Default-Dispositions und Kapitel erhalten).
   - Codec-Flags:
     - Video-Codec wie bisher (`hevc_videotoolbox` / `hevc_vaapi` / `libx265`, inkl. `-tag:v hvc1` bzw. `-vf format=nv12,hwupload` / `-qp` / `-crf` / `-q:v` exakt unverändert — alle bestehenden Tests in `tests/test_docker_conversion.py` müssen weiterhin grün bleiben!).
     - Audio: `-c:a copy`.
     - Untertitel: Basis `-c:s copy`. Für jeden erkannten `mov_text`-Untertitelstream an Untertitel-Index `idx` (aus `stream_info["subtitle_codecs"]`, z. B. typisch in `.mp4`-Quellen, da Matroska `mov_text` mit `copy` abweist) zusätzlich gezielt `-c:s:<idx> srt` anhängen, sodass alle anderen Untertitelspuren (`subrip`, `ass`, `ssa`, `hdmv_pgs_subtitle`, `dvd_subtitle`, `webvtt` etc.) verlustfrei kopiert bleiben.
     - Bei Stichproben-Aufrufen (wenn `start_sec is not None` oder `duration is not None` oder optionales Flag `include_attachments=False`): prüfe, dass `-map 0:t?` keine unnötigen Probleme bei kurzen Seek-Clips macht — oder behalte es einheitlich bzw. mache es sauber testbar. Wichtig: Im Produktivaufruf (`execute_video_conversion`) sind `-map 0:V:0`, `-map 0:a?`, `-map 0:s?`, `-map 0:t?`, `-map_metadata 0`, `-map_chapters 0`, `-c:a copy`, `-c:s copy` (+ ggf. `-c:s:<idx> srt`) immer gesetzt.
3. **Batch-Konverter Codec-Check vereinheitlichen (`gui/workers/processor.py:4153–4158`):**
   - Im `tool_batch_convert`-Zweig den rohen `ffprobe`-Aufruf mit kleinem `-select_streams v:0` durch `media.get_video_codec(filepath)` (welches bereits cover-sicheres `-select_streams V:0` nutzt) ersetzen. Wenn `codec` in `("hevc", "h265", "vp9", "av1")` und `not force_reconvert`: wie bisher überspringen.

---

### 2. 3-Punkt-Stichprobe, transparenter Fallback & Pfad-Confinement (`AK2`)

**Dateien:** `gui/core/media.py`, `gui/api/search_api.py`, `API.md`

1. **`estimate_conversion_details(filepath, quality, codec=None)` in `gui/core/media.py`:**
   - Bestimmt wie bisher den voraussichtlichen Codec (`hevc_vaapi` / `hevc_videotoolbox` / `hevc_libx265`), falls `codec` nicht übergeben wurde.
   - Prüft `os.path.isfile(filepath)`, `duration = get_video_duration(filepath)` und `size_in = os.path.getsize(filepath)`. Fehlt die Datei oder `not duration` oder `size_in <= 0`: liefert Fallback-Dict:
     ```python
     {
         "ratio": round(get_historical_ratio(quality, codec), 4),
         "method": "history_fallback",
         "is_fallback": True,
         "samples_count": 0,
         "audio_tracks": stream_info["audio_count"] if stream_info else None,
         "subtitle_tracks": stream_info["subtitle_count"] if stream_info else None,
     }
     ```
   - Probt `stream_info = probe_conversion_streams(filepath)` **einmalig** vor den Stichproben und gibt `stream_info` an `build_hevc_ffmpeg_cmd()` weiter.
   - **Stichproben-Plan:**
     - `duration >= 60.0`: 3 verteilte Stichproben bei `20 %`, `50 %`, `80 %` der Gesamtdauer, jeweils `5.0 s` lang (`start_sec = max(0.0, min(duration - sample_dur, duration * frac - sample_dur / 2.0))`, gesamt `15.0 s` kodierte Laufzeit).
     - `duration < 60.0`: 1 Stichprobe mit `sample_dur = min(15.0, max(1.0, duration))`, `start_sec = max(0.0, (duration - sample_dur) / 2.0)`.
   - **Ausführung & Budget:**
     - Temp-Dateien ausschließlich in einem `tempfile.TemporaryDirectory(prefix="mw_est_")` oder unter `os.path.join(utils.DATA_DIR, "temp")` mit sicherem `finally`-Cleanup aller Temp-Dateien (keine Rückstände).
     - Pro Stichprobe `timeout=15`, Gesamt-Zeitbudget (z. B. `time.monotonic()`) auf maximal `35.0 s` begrenzen. Wenn bei Stichprobe 1 VAAPI fehlschlägt (`res.returncode != 0 and "-vaapi_device" in used_cmd`), einmalig auf `force_software=True` (`hevc_libx265`) umschalten und für folgende Stichproben `force_soft=True` beibehalten.
     - Für jede erfolgreiche Stichprobe (`returncode == 0` und Ausgabedatei `> 0` Bytes): `total_out_bytes += out_size`, `total_sampled_dur += sample_dur`, `succeeded += 1`.
     - Wenn `succeeded > 0` und `total_sampled_dur > 0`:
       - `estimated_size = (total_out_bytes / total_sampled_dur) * duration`
       - `estimated_ratio = max(0.05, min(1.5, estimated_size / size_in))`
       - Rückgabe:
         ```python
         {
             "ratio": round(estimated_ratio, 4),
             "method": "sample",
             "is_fallback": False,
             "samples_count": succeeded,
             "audio_tracks": stream_info["audio_count"] if stream_info else None,
             "subtitle_tracks": stream_info["subtitle_count"] if stream_info else None,
         }
         ```
     - Wenn keine Stichprobe erfolgreich war (Timeout/FFmpeg-Fehler): Fallback-Dict mit `method="history_fallback"`, `is_fallback=True`, `samples_count=0`, `ratio=round(get_historical_ratio(quality, codec), 4)`.
   - **Abwärtskompatibilität `konvertierung_schaetzen(filepath, quality, codec=None)`:**
     - Bleibt exakt mit gleicher Signatur erhalten, delegiert an `estimate_conversion_details(...)` und gibt `float(details["ratio"])` zurück.
2. **Gehärteter Endpunkt `POST /api/estimate-conversion` (`gui/api/search_api.py:331–379`):**
   - **Striktes Pfad-Confinement (Sicherheits-Pflicht):**
     - `real_inbox = os.path.realpath(inbox_root)` (muss existieren und `is_path_allowed(real_inbox)` erfüllen, sonst HTTP `400`).
     - Validierung von `project_name`: falls gesetzt, darf kein Null-Byte, kein absoluter Pfad (`/`, `\`), kein `..`-Segment und kein Symlink entlang der Segmente vorkommen; `realpath` muss innerhalb `real_inbox` (`os.path.commonpath([real_inbox, real_project]) == real_inbox`) und `is_path_allowed(real_project)` liegen — bei Verstoß sofort HTTP `400` (`{"error": "Ungültiger Projektpfad."}`).
     - **Unterstützte Projektformen:**
       - `project_name` ist leer (`""`): Basis ist `real_inbox` (z. B. virtuelle Serien-Dateigruppen `groupFiles` oder Root-Dateien).
       - `project_name` ist ein Ordner unter `real_inbox`: Basis ist `real_project`; jeder Eintrag `f` aus `filenames` wird mit segmentweiser Symlink-Prüfung, Video-Endungs-Check (`GROUP_VIDEO_EXTENSIONS`), `os.path.realpath`, `os.path.commonpath([real_inbox, rp]) == real_inbox`, `os.path.commonpath([real_project, rp]) == real_project`, `is_path_allowed(rp)` und `stat.S_ISREG` gegen `real_project` aufgelöst (analog `_confine_no_symlink`).
       - `project_name` ist eine reguläre Videodatei direkt im Inbox-Root (Einzeldatei-Filmprojekt): erlaubt `f == project_name` oder `f == os.path.basename(project_name)` (ohne Pfadtrenner/Traversal) und löst auf `real_project` auf.
     - Bei jedem Traversal-/Symlink-/Fremdpfad-/Nicht-Video-Verstoß in `filenames`: sofort HTTP `400` (`{"error": "Ungültiger Dateipfad."}` — ohne interne Host-Pfade zu leaken).
     - Existiert eine syntaktisch gültige, confinierte Videodatei innerhalb des Projekts schlicht nicht mehr auf Platte: pro Datei `estimates[f] = {"error": "File not found"}` (bestehende Semantik erhalten).
   - **Schätzung & Monkeypatch-Kompatibilität:**
     - Misst wie bisher nur die **erste** gefundene Datei einmalig und wendet das ermittelte Verhältnis + Metadaten (`method`, `is_fallback`, `samples_count`, `audio_tracks`, `subtitle_tracks`) auf alle weiteren Dateien in `filenames` an.
     - **Wichtig für `tests/test_utils.py:2726`:** Prüfe, ob `media.konvertierung_schaetzen` gegenüber der Original-Implementierung überschrieben (gemockt) wurde (z. B. Vergleich `media.konvertierung_schaetzen is _ORIG_KONVERTIERUNG_SCHAETZEN` oder Helferfunktion in `media`), sodass ein Test-Monkeypatch auf `server.media.konvertierung_schaetzen` weiterhin exakt einmal aufgerufen wird und seinen `float`-Wert liefert! Im Normalbetrieb wird `media.estimate_conversion_details(filepath, quality)` genutzt.
     - Pro Datei in `estimates[f]`:
       ```json
       {
         "ratio": 0.62,
         "size_in": 9835476000,
         "size_out": 6097995120,
         "method": "sample",
         "is_fallback": false,
         "samples_count": 3,
         "audio_tracks": 2,
         "subtitle_tracks": 4
       }
       ```
3. **`API.md` (um Z. 417):**
   - Abschnitt `GET|POST /api/estimate-conversion` präzise ergänzen (Payload `project_name`, `filenames`, `quality`; striktes `inbox_dir`-/`realpath`-/`commonpath`-Confinement mit HTTP `400` bei Verstößen; 3-Punkt-Stichprobe & additive Response-Felder `method`, `is_fallback`, `samples_count`, `audio_tracks`, `subtitle_tracks`).

---

### 3. Gemeinsamer Formatierer, Vorzeichen-/Warn-UX, 5-Theme-WCAG-AA & Barrierefreiheit (`AK3`)

**Dateien:** `gui/static/js/format.js`, `gui/static/js/film_wizard.js`, `gui/static/js/series_wizard.js`, `gui/static/app.js`, `gui/static/style.css`, `gui/static/index.html`

1. **Gemeinsamer Formatier-Helfer `formatConversionEstimate(...)` in `gui/static/js/format.js`:**
   - Bleibt im bereits importierten Modul `format.js` (damit `app.js` exakt **12** und `film_wizard.js` exakt **3** relative Imports behalten!).
   - Signatur:
     ```js
     export function formatConversionEstimate({
         sizeIn,
         sizeOut,
         isFallback = false,
         samplesCount = null,
         lowSavingsThreshold = 10,
         prefix = "Voraussichtliche Größe",
     } = {})
     ```
   - Berechnet `deltaBytes = sizeOut - sizeIn` und `pctDiff = Math.round(((sizeIn - sizeOut) / sizeIn) * 100)` (positiv = Ersparnis, negativ = Vergrößerung):
     - **Fall 1 — Vergrößerung oder 0 % (`sizeOut >= sizeIn`, d. h. `pctDiff <= 0`):**
       - `absPct = Math.abs(pctDiff)` → Vorzeichen **`+${absPct}%`** (wenn `sizeOut > sizeIn`) bzw. **`0%`** (wenn exakt gleich) — **niemals `--5%`!**
       - `tone = "danger"`
       - `detailText`: z. B. `⚠ ${prefix}: ${inStr} → ~${outStr} (+${absPct}%) — Konvertierung vergrößert die Datei. Original behalten empfohlen.` (bei `sizeOut === sizeIn`: `(±0%) — Keine Platzersparnis. Original behalten spart Zeit und vermeidet Qualitätsverlust.`)
       - `summaryText`: `~${outStr} (+${absPct}%)` (bzw. `~${outStr} (±0%)`)
     - **Fall 2 — Geringe Ersparnis (`0 < pctDiff < lowSavingsThreshold`, Standard `< 10`):**
       - `tone = "warn"`
       - `detailText`: `ℹ ${prefix}: ${inStr} → ~${outStr} (-${pctDiff}%) — Kaum Platzersparnis. Original behalten spart Zeit und vermeidet Qualitätsverlust.`
       - `summaryText`: `~${outStr} (-${pctDiff}%)`
     - **Fall 3 — Gute Ersparnis (`pctDiff >= lowSavingsThreshold`):**
       - `tone = isFallback ? "muted" : "good"`
       - `detailText`: `${prefix}: ${inStr} → ~${outStr} (-${pctDiff}%)`
       - `summaryText`: `~${outStr}`
     - **Zusatz bei `isFallback === true`:** hängt in allen Fällen transparent ` (grobe Schätzung aus Verlauf, Test-Konvertierung nicht möglich)` an `detailText` an (und bei `good` wird `tone` auf `"muted"` gesetzt, damit eine grobe Verlaufsschätzung nicht wie eine harte Live-Messung wirkt).
   - **Wichtig für bestehende Tests:** Bei guter Ersparnis (`-75%`, kein Fallback) enthält `detailText` weiterhin exakt `Voraussichtliche Größe: ... → ~... (-75%)` und `summaryText` enthält `~...`!
2. **Einbindung in `film_wizard.js`, `series_wizard.js` & Legacy-`app.js`:**
   - **`film_wizard.js`:** nutzt `formatConversionEstimate` in `requestSizeEstimate` / `showSizeEstimateResult`, setzt semantische Ton-Klassen (`mw-wizard-size-estimate--good|--warn|--danger|--muted`) auf `#mw-wizard-size-estimate` und setzt `role="status"` + `aria-live="polite"` auf das Element. Bestehende Fehlertexte (`Größenprognose fehlgeschlagen (HTTP 500).`, `Größenprognose nicht verfügbar (...).`, `Größenprognose läuft ...`) bleiben unverändert kompatibel zu `tests/frontend/film_wizard.test.js` und `tests/frontend/av1_smart_conversion.test.js`.
   - **`app.js` (Legacy-`updateSizeEstimation`, um Z. 3171–3180):** nutzt ebenfalls `formatConversionEstimate(..., { prefix: "Voraussichtliche Ersparnis" })`, sodass auch dort kein `--5%` mehr auftreten kann.
3. **5-Theme-WCAG-AA-Kontrast & Barrierefreiheit (`gui/static/style.css`):**
   - `.mw-wizard-size-estimate` (und Varianten `--good`, `--warn`, `--danger`, `--muted`) bekommen klare, unaufdringliche Box-/Rahmen-Optik (`border-radius: var(--radius-sm)`, `padding: 6px 10px`, `border: 1px solid ...`, `border-left-width: 3px`) mit **geprüften WCAG-AA-Kontrasten (`>= 4,5:1` Text auf Hintergrund, `>= 3,0:1` Rahmen)** in allen 5 Themes (`theme-deep-space`, `theme-nordic-slate`, `theme-amber-warmth`, `theme-apple-black`, `theme-superfood-light`).
   - **Keine** `oklch(...)`- oder `color-mix(...)`-Ausdrücke verwenden (bestehende CSS-Invariante in `roadmap_114_collection_heuristics.test.js`)!
   - Ergänze `@media (forced-colors: active)`-Regel mit System-Farben (`border-color: CanvasText`, `color: CanvasText`, `background: Canvas`), damit die Zustände auch im High-Contrast-Modus sauber lesbar bleiben.
   - Achte auf WCAG 1.4.1: Warn- und Vergrößerungszustände sind immer über Symbol (`⚠` / `ℹ`) + Klartext **und** Farbe/Rahmen unterscheidbar.
   - Synchrones Cache-Busting `?v=160` → `?v=161` in `gui/static/index.html` (`style.css?v=161`, `app.js?v=161`; `utilities.css?v=1` bleibt!), `gui/static/app.js` (12 Imports), `gui/static/js/film_wizard.js` (3 Imports), `gui/static/js/series_wizard.js`, `gui/static/js/nfo_editor.js` (Zeilen `<= 1073`!), `gui/static/js/nfo_ui.js` sowie den beiden Frontend-Tests `tests/frontend/series_wizard_artwork_e3.test.js` und `tests/frontend/roadmap_117_118_e3_collections_split.test.js`.

---

### 4. Früher Schritt-1-Prefetch bei H.264/ineffizientem Codec & Größenprognose in Schritt 5 des Serien-Assistenten (`AK4`)

**Dateien:** `gui/static/js/film_wizard.js`, `gui/static/js/series_wizard.js`, `gui/static/app.js`

1. **Verlässliche Dateiliste ab Schritt 1 (`app.js` → `film_wizard.js`):**
   - In `app.js` bei allen `openFilmWizard(...)`- und `setProjectContext(...)`-Aufrufen neben `videoFilenames` auch `videoRelpaths: projCtx.videoRelpaths` (falls vorhanden) durchreichen, damit `film_wizard.js` auch bei Unterordnern innerhalb eines Filmprojekts bereits in Schritt 1 die exakten relativen Dateipfade kennt.
2. **Früher Hintergrund-Prefetch ab Schritt 1 im Film-Assistenten (`gui/static/js/film_wizard.js`):**
   - **Auslösebedingung (`maybePrefetchSizeEstimate()`):** Startet still im Hintergrund **nur wenn alle 4 Bedingungen zutreffen**:
     1. Wizard ist offen (`modalOverlay` nicht `hidden`),
     2. `codecChecked === true && hasInefficientCodec === true` (niemals bei `codecChecked === false` oder `hasInefficientCodec === false`, sodass H.265/AV1 keine CPU verschwendet und `tests/frontend/film_wizard_prefetch.test.js` grün bleibt!),
     3. `optConvert.checked === true`,
     4. `currentProjectName` gesetzt und mindestens eine bekannte Videodatei (`currentProjectVideoRelpaths` bzw. Fallback `currentProjectVideoFilenames`) vorhanden ist.
   - **Aufrufstellen:**
     - Direkt am Ende von `open()` (Single-Modus) und `loadQueueItemAt()` (Queue-Modus), falls Codec bereits geprüft ist;
     - In `setProjectContext()` und im Queue-`/api/scan-project`-Callback, sobald `codecChecked === true && hasInefficientCodec === true` eintrifft.
   - **Nahtlose Cache-/In-Flight-Übernahme in Schritt 4:**
     - Die per-Datei-`estimates`-Map wird im Cache unter `(projectName, quality)` abgelegt (zusätzlich zum In-Flight-Promise unter `(projectName, quality)`).
     - Wenn `refreshSizeEstimate()` in Schritt 4 läuft:
       - Prüft zuerst, ob alle `lastPreviewVideoFiles` bereits im Cache für `(currentProjectName, quality)` liegen → **sofortige Anzeige ohne 2. Request**!
       - Läuft bereits ein Schritt-1-Prefetch-Request für `(currentProjectName, quality)`, der diese Dateien umfasst → **hängt sich nahtlos an das laufende Promise an** (kein 2. `ffmpeg`-Lauf!), zeigt kurz „Größenprognose läuft…“ und rendert sofort bei Abschluss!
       - Wird der Wizard geschlossen, gewechselt oder H.265 deaktiviert (`applySmartConversionResult(false)` oder manuelles Abwählen), verwerfen `sizeEstimateSeq` / `sessionSeq` (plus optionaler `AbortController`, falls `fetchFn` Signal unterstützt) alle überholten Antworten.
     - Bei Qualitäts-Slider-`change` in Schritt 4 wird wie bisher frisch für die neue Qualitätsstufe geschätzt (und gecacht).
3. **Größenprognose & Schritt-1-Prefetch im Serien-Assistenten (`gui/static/js/series_wizard.js`):**
   - **DOM in Schritt 5 (`renderWizardShellHtml`, direkt unter `#mw-sw-quality-wrap`):**
     - `<div id="mw-sw-size-estimate" class="mw-wizard-size-estimate hidden" role="status" aria-live="polite"></div>`
   - **Dateiliste & Projektkontext:**
     - Projektname für `/api/estimate-conversion`: `state.groupFiles ? "" : state.projectName`.
     - Schritt-1-Prefetch-Dateien: alle Videodateien aus `state.groupFiles || state.files` (gefiltert auf echte Videodateien ohne Samples/Non-Videos via `getEffectiveRowFiles(...)` oder bestehender Video-Filter).
     - Schritt-5-Anzeigedateien: alle aktiv zugeordneten (nicht übersprungenen) Videodateien aus `buildSeriesPayload().mappings` (Fallback: `getEffectiveRowFiles(state.files)`).
   - **Früher Prefetch ab Schritt 1 (`maybePrefetchSeriesSizeEstimate()`):**
     - Startet still im Hintergrund (gleiche 4 Bedingungen: offen, `state.codecChecked === true && state.hasInefficientCodec === true`, `$("mw-sw-option-convert")?.checked === true`, mindestens 1 Videodatei), sowohl in `open()` als auch bei spätem `setProjectContext()` (sofern Profil `auto_h265 === "n"` nicht deaktiviert hat).
   - **Anzeige & Re-Trigger in Schritt 5:**
     - Beim Betreten von Schritt 5 (`goToStep(5)` / `applyPreviewData`), beim Umschalten von `#mw-sw-option-convert` (`change`) und beim Loslassen von `#mw-sw-quality-slider` (`change` — nicht während `input`!) wird `refreshSeriesSizeEstimate()` ausgelöst.
     - **Teilmengen-Cache-Treffer:** Da der Backend-Lauf ab Schritt 1 bereits `estimates` für alle Folgen aus `state.files` zurückliefert, summiert Schritt 5 selbst dann **ohne zweiten Request** aus dem Cache, wenn der Nutzer in Schritt 3 einzelne Folgen abgewählt (`skip`) hat! Fehlt eine Datei im Cache, wird gezielt nachgefordert.
     - Bei `close()`, Projektwechsel oder Deaktivieren von `#mw-sw-option-convert` werden laufende Antworten per `AbortController` / Sequenz-Guard verworfen und `#mw-sw-size-estimate` ausgeblendet & geleert.

---

## Teststrategie (neue & aktualisierte Regressionstests)

1. **Backend-Tests (`tests/test_roadmap_125_h265_multitrack_estimate.py`, als `unittest.TestCase` damit sowohl im Container-`unittest` als auch unter `pytest` lauffähig!):**
   - `build_hevc_ffmpeg_cmd()` prüft `-map 0:V:0`, `-map 0:a?`, `-map 0:s?`, `-map 0:t?`, `-map_metadata 0`, `-map_chapters 0`, `-c:a copy`, `-c:s copy` über macOS/VAAPI/libx265 sowie gezieltes `-c:s:<idx> srt` für `mov_text`-Streams (bei gemischten Untertiteln `mov_text` + `ass` bleiben Nicht-`mov_text`-Spuren auf `copy`).
   - Echter kleiner `ffmpeg`-Integrationstest (übersprungen falls `ffmpeg`/`ffprobe` fehlen, im Container & auf macOS vorhanden!): synthetisches Testvideo mit 1 Video + 2 Audio-Spuren + 1 `attached_pic`-Cover + `mov_text`/SRT-Untertitel (oder Mock-Check) verifiziert, dass im Ziel-`.mkv` alle 2 Audiospuren und Untertitel erhalten bleiben und das Cover nicht als Videostream mitkodiert wird.
   - `tool_batch_convert` in `gui/workers/processor.py` nutzt cover-sicheres `media.get_video_codec` (`V:0`).
   - `estimate_conversion_details()` testet 3-Punkt-Verteilung (`20 % / 50 % / 80 %`, je `5 s`) bei `duration >= 60 s`, Einzelprobe bei `duration < 60 s`, VAAPI→`libx265`-Fallback, transparentes `is_fallback=True` / `method="history_fallback"` bei Timeout/Fehler sowie `float`-Abwärtskompatibilität von `konvertierung_schaetzen()`.
   - `POST /api/estimate-conversion`: testet HTTP `400` bei Path-Traversal (`..`), Symlink-Angriff, absolutem Fremdpfad und Nicht-Videodatei; testet erfolgreiches Auflösen von Ordner-, Einzeldatei- und Gruppenprojekten sowie additive Response-Felder (`method`, `is_fallback`, `samples_count`, `audio_tracks`, `subtitle_tracks`).
2. **Frontend-Tests (`tests/frontend/roadmap_125_h265_estimate_ux.test.js` + Cache-Buster-Sync in bestehenden Tests):**
   - `formatConversionEstimate()` Unit-Tests: Vergrößerung (`+5%`, kein `--5%`, `tone: "danger"`, Warnung), `±0%`, geringe Ersparnis (`-4%`, `< 10%`, `tone: "warn"`, „Kaum Platzersparnis“-Hinweis), gute Ersparnis (`-35%`, `tone: "good"`), Fallback-Flag (`isFallback: true`, transparenter Verlaufshinweis).
   - Film-Assistent: Schritt-1-Prefetch startet sofort bei `codecChecked: true, hasInefficientCodec: true` (und auch bei spätem `setProjectContext`), Schritt 4 übernimmt Ergebnis mit **0** weiteren `/api/estimate-conversion`-Aufrufen; bei `hasInefficientCodec: false` (H.265/AV1) oder `codecChecked: false` startet **kein** Schritt-1-Prefetch; Vergrößerungs-/Geringersparnis-/Fallback-Klassen und `role="status"`/`aria-live="polite"` gesetzt; Stale-Guard bei Schließen/Abwahl.
   - Serien-Assistent: Schritt-1-Prefetch bei H.264 + sofortige Anzeige in `#mw-sw-size-estimate` in Schritt 5 (inkl. Teilmengen-Summierung nach Überspringen einzelner Folgen in Schritt 3, ohne 2. Request!), Slider-`change` löst neue Schätzung aus, `input` nicht, kein Prefetch bei H.265/AV1, Gruppenprojekt (`project_name: ""`, `groupFiles`) funktioniert sauber.
   - 5-Theme-WCAG-AA-Kontrastprüfung (`>= 4,5:1` Text, `>= 3,0:1` Rahmen) für `.mw-wizard-size-estimate` und alle 4 Ton-Varianten (`--good`, `--warn`, `--danger`, `--muted`) in allen 5 Themes + `@media (forced-colors: active)` + kein `oklch`/`color-mix` + synchrones `?v=161` (`utilities.css?v=1` unverändert) + `nfo_editor.js <= 1073` Zeilen + `app.js` 12 / `film_wizard.js` 3 Imports.
