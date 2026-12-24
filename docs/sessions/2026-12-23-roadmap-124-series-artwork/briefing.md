---
kind: plan
status: approved
roadmap_item: "124"
session: 2026-12-23-roadmap-124-series-artwork
approved_by: alex
approved_on: 2026-12-23
approval_quote: "Ja Go. Reviewer sollte deep seek sein"
source: code
---

# Briefing — `ROADMAP #124` (Ansatz A): Serien-Assistent Artwork-Vorauswahl, Auto-Fallback ohne Durchklicken & Multi-Backdrop-NAS-Vorschau

- **Stand / Basis:** `main` (`9a0a737`), Branch `feat/roadmap-124-series-artwork` (Commit 1 = `#215`-Huckepack in `VERLAUF.md`)
- **Freigabe von Alex (2026-12-23):**
  - `Alex: „ja mit Ansatz A starten“`
  - `Alex: „Ja Go. Reviewer sollte deep seek sein“`
- **Umfang:** 1 geschlossene Etappe (Backend + Frontend + `API.md` + Tests, synchrones Cache-Busting `?v=159` → `?v=160`).
- **Nicht im Scope (bewusst abgegrenzt gemäß Ansatz A):**
  - Keine zusätzliche Online-Senderbild-/TMDb-Quersuche für `url_mediathek:`/`fernsehserien` in `mw_metadata.py` (Ansatz B).
  - Kein einzelnes Mischen/Umnummerieren alter NAS-Backdrops mit neuen Kandidaten (Ansatz C — NAS-Backdrops bleiben ein gemeinsamer `keep`-Block; neue Auswahl ersetzt den Satz wie bisher).
  - Keine Änderungen an `gui/static/style.css` (bestehende 5-Theme-WCAG-AA-Klassen wiederverwenden).
  - Keine Änderung an `ROADMAP.md` oder `STAND.md` im Container-Lauf (Pflege erfolgt nach Review auf dem Host).

---

## Erlaubte Dateien

- `gui/api/search_api.py`
- `gui/mw_metadata.py`
- `gui/workers/processor.py`
- `gui/static/js/series_wizard.js`
- `gui/static/index.html`
- `gui/static/app.js`
- `gui/static/js/film_wizard.js`
- `gui/static/js/nfo_editor.js` (Achtung: bestehende Zeilen-Invariante `<= 1073` Zeilen exakt einhalten — nur `?v=159` → `?v=160`!)
- `gui/static/js/nfo_ui.js`
- `API.md`
- `tests/test_*.py`
- `tests/**/test_*.py`
- `tests/**/*.test.js`

---

## Anforderungen & technische Spezifikation

### 1. Natürliche Multi-Backdrop-Auflistung & `index`-Abruf (`AK1`)

**Dateien:** `gui/api/search_api.py`, `API.md`

1. Gemeinsamer, deterministischer Helfer `_collect_existing_series_backdrops(directory, val)` in `gui/api/search_api.py` (wiederverwendet in `GET /api/series/detect` und `GET /api/series/existing-artwork`):
   - Prüft `directory` (`os.path.isdir` und `not os.path.islink`).
   - Sammelt alle regulären, **nicht verlinkten** Dateien (`not os.path.islink(ep)` und `os.path.isfile(ep)`), die entweder zu `val.get_series_backdrop_names()` via `val.matches_artwork_name(en, exp)` passen **oder** `mw_metadata._NUMBERED_BACKDROP_RE.match(en)` entsprechen.
   - Natürliche, deterministische Sortierung (unter Erhalt der Original-Schreibweise des Dateinamens, case-insensitiv dedupliziert):
     1. Zuerst unnummerierte Haupt-Backdrops (in Prioritätsreihenfolge von `val.get_series_backdrop_names()`, z. B. `fanart.jpg` vor `backdrop.jpg`, Tie-Break `en.lower()`).
     2. Danach nummerierte Backdrops nach numerischem Suffix aufsteigend (`(int(num), stem_prio, en.lower())`), sodass z. B. `fanart-1.jpg` vor `fanart-2.jpg` und `fanart-2.jpg` vor `fanart-10.jpg` einsortiert wird (ebenso `fanart1.jpg` / `fanart_1.jpg` bei Emby/Jellyfin).
   - Hilfsfunktion (oder Flag) für `existing-artwork`, damit auch ein Symlink-Eintrag an einem passenden Backdrop-Dateinamen als `symlink_blocked = True` erkannt wird, ohne jemals in `detect` ausgeliefert zu werden.
2. **`GET /api/series/detect` (`gui/api/search_api.py`, um Z. 909–956):**
   - Auch für `poster`/`logo` in `detect` Symlinks überspringen (`not os.path.islink(ep)`).
   - `existing_artwork` abwärtskompatibel erweitern um `"backdrops": backdrops` (Liste der Original-Dateinamen, z. B. `["fanart.jpg", "fanart-1.jpg"]` bzw. `[]`):
     - `"backdrop"`: `backdrops[0] if backdrops else None`
     - `"backdrops"`: `backdrops`
     - `"backdrop_count"`: `len(backdrops)`
3. **`GET /api/series/existing-artwork` (`gui/api/search_api.py`, um Z. 1262–1414):**
   - Optionaler Query-Parameter `index`:
     - Wenn `index` fehlt oder leer ist: Standard `backdrop_index = 0` (100 % abwärtskompatibel).
     - Wenn `index` gesetzt ist: als nicht-negativer Integer parsen (`int(raw_index)`). Bei Nicht-Integer oder `< 0` → HTTP `400` (`{"error": "Ungültiger index-Parameter."}`).
     - Wenn `role != "backdrop"` und `index` explizit gesetzt (und ungleich `0`, oder generell bei Nicht-Backdrop-Rollen mit `index != 0`) → HTTP `400` (`{"error": "Parameter 'index' wird nur für role=backdrop unterstützt."}`).
     - Bei `role == "backdrop"`: ermittelt alle Backdrops in `real_show` via `_collect_existing_series_backdrops(real_show, val)` (Symlink-Treffer am angefragten Slot → `symlink_blocked = True`). Liegt `0 <= backdrop_index < len(backdrops)` vor, wird `rel_target = backdrops[backdrop_index]` über `_resolve_confined_existing_artwork_bytes(real_root, [show_folder, rel_target])` ausgeliefert (segmentweise Symlink-Abwehr, `<= 15 MiB`, `realpath`/`commonpath`/`is_path_allowed`, Magic-Byte-Prüfung, `Content-Security-Policy: default-src 'none'`, `X-Content-Type-Options: nosniff`). Liegt `backdrop_index >= len(backdrops)` vor, wird das nächste Root versucht bzw. am Ende HTTP `404` zurückgegeben (oder `400`, wenn `symlink_blocked`).
4. **`API.md` (Z. 428–429):**
   - `existing_artwork.backdrops` bei `GET /api/series/detect` und optionales `index=<0..N-1>` bei `GET /api/series/existing-artwork` kurz und präzise ergänzen.

---

### 2. Backend-Fallback für `mode == "auto"` ohne Durchklicken (`AK2`)

**Dateien:** `gui/mw_metadata.py`, `gui/workers/processor.py`

1. **Neue Funktion `apply_series_auto_artwork_fallback(...)` in `gui/mw_metadata.py`:**
   ```python
   def apply_series_auto_artwork_fallback(
       show_folder_path,
       artwork_overrides=None,
       provider="",
       fallback_video_path=None,
       sidecar_search_dirs=None,
       existing_check_dir=None,
       settings=None,
   ):
   ```
   - Ermittelt `val = artwork_validators.get_validator(eff_settings.get("media_server", "emby") or "emby")`.
   - Prüft die Rollen `"poster"` und `"backdrop"` unabhängig voneinander:
     - Liest den Override-Spec aus `artwork_overrides` (für `"backdrop"` inkl. Legacy-Alias `"fanart"` wie in `apply_series_artwork_overrides`).
     - Parst den Modus mit `_parse_series_artwork_override_spec(raw_spec, role=role)` (bei `raw_spec is None` gilt `mode = "auto"`).
     - Ist `mode != "auto"` (`"keep"`, `"none"`, `"url"`, `"staged"`, `"upload"`, `"multi"`): Rolle strikt unverändert lassen (`results[role] = {"ok": True, "mode": mode, "path": None, "error": None}`).
     - Existiert bereits ein Bestandsbild für diese Rolle in `show_folder_path` **oder** `existing_check_dir` (für `"poster"` via `val.find_existing_artwork_relpath(..., val.get_series_poster_names())`; für `"backdrop"` via `val.find_existing_artwork_relpath(..., val.get_series_backdrop_names())` oder reguläre Nicht-Symlink-Datei mit `_NUMBERED_BACKDROP_RE`): niemals überschreiben (`results[role] = {"ok": True, "mode": "keep", "path": None, "error": None}`).
   - Nur wenn danach mindestens `"poster"` oder `"backdrop"` noch fehlt und auf `"auto"` steht:
     - Arbeitet ausschließlich in einem `tempfile.TemporaryDirectory(prefix="mw_series_art_fb_")` (keine Artefakte im Repo/Arbeitsverzeichnis).
     - **Quellen-Priorität** (Wiederverwendung bestehender Helfer in `gui/core/media.py` & `gui/mw_metadata.py`, ohne neue Abhängigkeiten):
       1. Lokale Sidecar-Bilddateien (`.jpg`, `.jpeg`, `.png`, `.webp`) aus `sidecar_search_dirs` (nur existierende Nicht-Symlink-Ordner und reguläre Nicht-Symlink-Dateien `<= media.MAX_LOCAL_SIDECAR_BYTES`, per `_validate_image_bytes_for_reencode` und `media.reencode_artwork_to_jpeg` validiert, per `_classify_doku_artwork_dimensions` als `poster` [2:3/Hochformat] oder `backdrop` [16:9/Querformat] eingeordnet; bestehende Standard-Banner/Logo/Season-/Episode-Thumb-Dateien wie `*-thumb.*`, `logo.*`, `clearlogo.*`, `banner.*`, `season*.*` als Sidecar-Quelle ausschließen).
       2. Eingebettetes `attached_pic` aus `fallback_video_path` (wenn reguläre Nicht-Symlink-Datei) via `media.probe_video_streams_for_artwork` + `media.extract_attached_pic_to_jpeg` + Klassifikation in `poster`/`backdrop`.
       3. Video-Szene (`scene_offset=0`) aus `fallback_video_path` via `media.extract_video_scene_frames` (falls noch kein `16:9`-Backdrop bzw. keine Poster-Quelle vorliegt).
     - **Schreiben fehlender Rollen (atomar via `*.part` → `os.replace`, `os.makedirs(show_folder_path, exist_ok=True)`):**
       - **`backdrop`:** Quelle = lokaler `16:9`-Sidecar/`attached_pic` (`mode="auto_local"`), sonst erste extrahierte Video-Szene (`mode="auto_video"`). Validiert per `_validate_series_image_bytes(raw, role="backdrop")`, gespeichert unter `os.path.splitext(val.get_preferred_series_backdrop_name())[0] + ext`.
       - **`poster`:** Quelle = direkter `2:3`-Sidecar/`attached_pic` (`mode="auto_local"`), sonst `2:3`-Generierung per `media.generate_dual_2x3_posters(src_16x9, card_p, crop_p)` (bevorzugt `card_p`, Fallback `crop_p`) aus lokalem `16:9`-Cover (`mode="auto_local"`) oder Video-Szene (`mode="auto_video"`). Validiert per `_validate_series_image_bytes(raw, role="poster")`, gespeichert unter `os.path.splitext(val.get_preferred_series_poster_name())[0] + ext`.
     - **Kein synthetisches Logo:** `logo` wird im Auto-Fallback nicht künstlich erzeugt.
     - Fehler pro Rolle defensiv abfangen (`log_message`), niemals die Episodenverarbeitung abbrechen.
2. **Aufruf in `gui/workers/processor.py` (um Z. 3000–3025, direkt vor `apply_season_poster_overrides` und `show_metadata_nas_transfer`):**
   - Ermittelt `first_fallback_video = fallback_videos_by_season[min(fallback_videos_by_season)] if fallback_videos_by_season else None`.
   - Baut `sidecar_search_dirs = [dest_show_dir_outbox]`; ergänzt `current_dir` **nur**, wenn `not is_inbox_root_dir` und `current_dir` ein anderer Ordner als `dest_show_dir_outbox` ist (verhindert strikt, dass bei Einzeldatei-/Gruppen-Jobs im Inbox-Root fremde Bilder anderer Projekte gegriffen werden).
   - Ruft `mw_metadata.apply_series_auto_artwork_fallback(dest_show_dir_outbox, artwork_overrides=artwork_overrides, provider=provider, fallback_video_path=first_fallback_video, sidecar_search_dirs=sidecar_search_dirs, existing_check_dir=nas_show_dir_check, settings=sp_settings)` auf und loggt das Ergebnis (bei `JobCancelledError` weiterwerfen, sonst defensiv loggen).
   - Der direkt anschließende `show_metadata_nas_transfer` (Z. 520–525) übernimmt die neu erzeugten `auto`-Bilder bereits automatisch aufs NAS, sofern dort noch kein Bestandsbild existiert, und schützt vorhandene NAS-Bilder.

---

### 3. Sichtbare Vorauswahl, Multi-Backdrop-NAS-Kacheln & Schritt-5-Statuszeile (`AK3` & `AK4`)

**Dateien:** `gui/static/js/series_wizard.js` (+ synchrones Cache-Busting `?v=159` → `?v=160` in `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js`, `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js`)

1. **Explizit-Tracking & sichtbare Kandidaten-Vorauswahl (`series_wizard.js`):**
   - `defaultRoleSel(r)` und `defaultSeasonPosterSel(s)` liefern `explicit: false`.
   - Jede bewusste Nutzeraktion (Kachel-Klick, `keep`, `none`, Upload, Upload-Entfernen, Abwahl einer Backdrop-Kachel) setzt `explicit: true` für diese Rolle bzw. Staffel.
   - Beim Abwählen der letzten ausgewählten Hintergrundbild-Kachel setzt `setBackdropItems([], { explicit: true })` explizit `{ mode: getExistingNasBackdrops().length ? "keep" : "none", items: [], explicit: true }` (statt still auf `"auto"` zurückzuspringen).
   - Neuer Helfer `applyAutoArtworkPreselection({ roles, seasonKey, candidates })` analog `film_wizard.js:3623–3702`:
     - Für jede Rolle in `["poster", "backdrop", "logo"]`:
       - Existiert bereits ein NAS-Bestandsbild (`role === "backdrop" ? getExistingNasBackdrops().length > 0 : Boolean(state.existingArtwork?.[role])`): **nicht** überschreiben (bleibt auf `"keep"`, sofern `!sel.explicit`).
       - Prüft verwaiste `staged`-Auswahlen nach `↻ Andere Video-Szene` (`sel.explicit && sel.mode !== "none" && sel.mode !== "upload" && sel.mode !== "keep"`): wenn eine ausgewählte `staged_id` in der neuen Kandidatenliste fehlt, werden überlebende Items behalten oder (falls keines überlebt) auf die neue Vorauswahl umgeschaltet.
       - Wenn `!sel.explicit` (oder verwaiste `staged`-Auswahl ohne Überlebende) und `cands.length > 0`:
         - Bei `role === "backdrop"`: Wenn `Number(state.artCandidates?.recommended_backdrop_count || 0) >= 2 && cands.length >= 2`, die ersten `2` Kandidaten (`mode: "multi", items: [c0, c1], explicit: false`) vorauswählen; sonst den ersten Kandidaten (`mode: c0.mode, items: [c0], explicit: false`).
         - Bei `role === "poster"` / `"logo"`: den ersten Kandidaten (`{ ...candidateToArtItem(cands[0]), explicit: false }`) vorauswählen.
       - Wenn `!sel.explicit` und `cands.length === 0`: zurück auf `defaultRoleSel(role)`.
     - Für `season_poster` (Staffel `sKey`):
       - **Nur** wenn `getActiveMappedSeasons().includes(Number(sKey))` **und** `!state.existingArtwork?.season_posters?.[sKey]` (Vergleichs-/Bestandsstaffeln ohne zugeordnete Folgen werden **niemals** automatisch vorausgewählt!).
       - Wenn `!sel.explicit` (oder verwaiste `staged`-Auswahl nach `next-scene`) und `spCands.length > 0`: `{ ...candidateToArtItem(spCands[0]), explicit: false }`.
   - Aufruf von `applyAutoArtworkPreselection(...)` unmittelbar nach erfolgreichem Laden in `loadSeriesArtworkCandidates()` (für `poster`, `backdrop`, `logo` sowie `primarySeason`) und in `loadSeasonPosterCandidates()` (für `sKey`).
   - **Prefetch-Timing in `goToStep(4)`:** Wenn `!state.artLoaded` und `loadSeriesArtworkCandidates()` frisch gestartet wird, `prefetchPreview()` unmittelbar **nach** Abschluss von `loadSeriesArtworkCandidates()` (nach Anwendung der Vorauswahl) ausführen (und bei bereits geladenem `state.artLoaded` direkt in `goToStep(4)`). Dadurch entsteht keine veraltete Preview vor der Vorauswahl und `goToStep(4) → goToStep(5)` bleibt bei genau `1` `/api/preview_process`-Aufruf. Bei Fehler im Kandidaten-Abruf `prefetchPreview()` im `finally`/Fehlerpfad ebenfalls auslösen, sofern `state.step === 4`.
2. **Multi-Backdrop-NAS-Vorschau im Reiter *Hintergrundbild (16:9)* (`series_wizard.js`):**
   - Helfer `getExistingNasBackdrops()`: gibt `state.existingArtwork.backdrops` zurück (falls nicht-leeres Array), sonst abwärtskompatibel `[state.existingArtwork.backdrop]` (falls gesetzt), sonst `[]`.
   - `buildExistingNasArtworkUrl(role, extra = {})`: übernimmt `extra.index !== undefined && extra.index !== null` als Query-Parameter `index`.
   - In `buildRoleArtworkParts("backdrop")`:
     - Bei `exBackdrops.length > 0`:
       - Toolbar-Button: bei `exBackdrops.length > 1` → `✓ Vorhandene Bilder auf NAS behalten (${exBackdrops.length})`, bei `1` → `✓ Vorhandenes Bild auf NAS behalten (${escapeHTML(exBackdrops[0])})`.
       - Pro Eintrag `(filename, idx)` in `exBackdrops` eine eigene `✓ Aktuell auf NAS`-Kachel im Grid mit `src = buildExistingNasArtworkUrl("backdrop", { index: idx })`, `alt = Aktuell auf NAS (${filename})`, `data-art-action="keep"`, `data-nas-backdrop-idx="${idx}"`, `isSel = sel.mode === "keep"`, Badge `"✓ Aktuell auf NAS"`, Meta = `filename` (ohne `(+1)`-Textzusatz).
       - Zähler-Chip `#mw-sw-art-backdrop-count`: im `keep`-Modus mit vorhandenen NAS-Bildern `Auf NAS behalten: ${exBackdrops.length}`, sonst `Ausgewählt: ${multi.length} / ${MAX_MULTI_BACKDROPS}`.
3. **Schritt-5-Statuszeile für Serien- & Staffelbilder (`#mw-sw-artwork-summary` in `series_wizard.js`):**
   - Im Shell-HTML von Schritt 5 direkt über `#mw-sw-ep-thumbs-summary`:
     `<div id="mw-sw-artwork-summary" class="mw-sw-info-banner mw-sw-ep-thumbs-summary"></div>`
     (nutzt ausschließlich bestehende 5-Theme-WCAG-AA-Klassen, kein `style=`-Attribut!).
   - Helfer `renderSeriesArtworkSummary()`, aufgerufen in `loadPreview()` und `applyPreviewData()` (direkt neben `renderEpisodeThumbsSummary()`):
     - Formuliert eine kompakte, klarsprachliche Übersicht auf Basis von `buildArtworkOverrides()` und `getExistingNasBackdrops()`, z. B.:
       `Serien-Bilder: Poster neu · Hintergrund 2 auf NAS behalten · Logo kein Bild · Staffel-Poster S01 neu`
     - Unterscheidet klar: `behalten` (`keep`, bei Backdrops mit Anzahl), `neu` (`url`/`staged`/`upload`/`multi`, bei mehreren Backdrops mit Anzahl), `automatisch` (`auto`) und `kein Bild` (`none`); Staffel-Poster nur anzeigen, wenn `state.supportsSeasonPosters !== false`.
4. **Synchrones Cache-Busting (`?v=159` → `?v=160`):**
   - Alle 6 Dateien (`gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/js/nfo_editor.js`, `gui/static/js/nfo_ui.js`, `gui/static/js/series_wizard.js`) sowie die beiden Frontend-Tests (`tests/frontend/series_wizard_artwork_e3.test.js` und `tests/frontend/roadmap_117_118_e3_collections_split.test.js`) konsistent auf `?v=160` aktualisieren.
   - In `tests/frontend/series_wizard_artwork_e3.test.js:97` die bestehende Assertion auf das neue Vorauswahl-Verhalten (`logo: { mode: 'staged', id: 'st-l' }` statt `{ mode: 'auto' }`) aktualisieren.

---

## Akzeptanzkriterien & verpflichtende Tests

1. **AK1 (Backend-Tests in `tests/test_roadmap_124_series_artwork.py`):**
   - `GET /api/series/detect` liefert `existing_artwork.backdrops` in natürlicher Reihenfolge (`["fanart.jpg", "fanart-1.jpg", "fanart-2.jpg", "fanart-10.jpg"]`), `backdrop == "fanart.jpg"` und `backdrop_count == 4` und ignoriert Symlinks.
   - `GET /api/series/existing-artwork?role=backdrop&index=<0..N-1>` liefert jedes vorhandene Bild mit korrekten Bytes, MIME-Type, `Content-Security-Policy: default-src 'none'` und `X-Content-Type-Options: nosniff` aus; ohne `index` entspricht es `index=0`.
   - Ungültige `index`-Werte (`-1`, `abc`, `index=1` bei `role=poster`) liefern HTTP `400`; `index` außerhalb des Bereichs liefert HTTP `404`; Symlink am Backdrop-Slot liefert HTTP `400`.
2. **AK2 (Backend-Tests in `tests/test_roadmap_124_series_artwork.py`):**
   - `apply_series_auto_artwork_fallback` erzeugt bei `mode == "auto"` ohne Bestandsbild für Nicht-TMDb/TVDB-Provider (`mediathek`, `fernsehserien`, `tvmaze`, `manual`, `ytdlp`) sowohl `poster.jpg` (2:3) als auch `fanart.jpg` (16:9) — vorrangig aus lokalem Sidecar/`attached_pic`, sonst aus `extract_video_scene_frames` + `generate_dual_2x3_posters`.
   - Bestehende Bilder im Outbox- oder `existing_check_dir`-Ordner (inkl. nummerierter Backdrops) sowie explizite Modi `none`, `keep`, `url`, `staged`, `upload`, `multi` werden niemals überschrieben.
   - Integrationstest im `processor.py`-Pfad prüft, dass `apply_series_auto_artwork_fallback` mit der ersten verarbeiteten Folge vor `show_metadata_nas_transfer` aufgerufen wird (ohne `inbox_root` als Sidecar-Ordner bei `is_inbox_root_dir=True`) und die erzeugten Bilder bei leerem NAS-Ordner ans NAS übertragen werden.
3. **AK3 (Frontend-Tests in `tests/frontend/roadmap_124_series_artwork.test.js`):**
   - Neue Serie ohne NAS-Bestand: nach `/api/artwork/candidates` sind der erste Poster-, Backdrop-, Logo- und aktive Staffel-Poster-Kandidat sofort sichtbar markiert (`.selected`, `aria-pressed="true"`) und im Payload (`buildSeriesPayload().artwork_overrides`) enthalten; bei `recommended_backdrop_count >= 2` werden die ersten `2` Backdrops als `multi` vorausgewählt (`Ausgewählt: 2 / 10`).
   - Vergleichs-Staffel (ohne zugeordnete Folgen) bleibt auf `keep`/`none` und wird nicht automatisch vorausgewählt.
   - `↻ Andere Video-Szene` aktualisiert unberührte (`!explicit`) Vorauswahlen sauber auf die neuen Kandidaten, bewahrt jedoch explizite Nutzerentscheidungen (`none`, `keep`, manueller Klick, Upload).
   - Abwählen der letzten Backdrop-Kachel setzt explizit `none` (bzw. `keep` bei NAS-Bestand).
4. **AK4 (Frontend-Tests in `tests/frontend/roadmap_124_series_artwork.test.js` + bestehende Suite):**
   - Bestandsserie mit `existing_artwork.backdrops: ["fanart.jpg", "fanart-1.jpg", "fanart-2.jpg"]`: Reiter *Hintergrundbild (16:9)* rendert `3` eigene `✓ Aktuell auf NAS`-Kacheln mit `index=0`, `index=1`, `index=2`, jeweiligen Dateinamen ohne `(+2)`, Mehrzahl-Button *„✓ Vorhandene Bilder auf NAS behalten (3)“* und Zähler *„Auf NAS behalten: 3“*; Klick auf eine NAS-Kachel wechselt zurück in `keep`.
   - Schritt 5 zeigt `#mw-sw-artwork-summary` mit akkuratem Klartext für `behalten`, `neu`, `automatisch` und `kein Bild` inkl. Staffel-Poster.
   - Vollständige Backend-`unittest`-Suite und komplette `npm run test:frontend`-Suite (inkl. 5-Theme-WCAG-AA, `cache_busting.test.js`, `?v=160`-Sync und `nfo_editor.js <= 1073` Zeilen) laufen grün.
