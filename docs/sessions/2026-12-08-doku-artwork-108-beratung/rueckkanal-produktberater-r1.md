# Post-Gate-Rückkanal-Review (`produktberater`) — `ROADMAP #108` (`feat/doku-artwork-108`, `HEAD` `5f83631`)

## Kurzfazit aus Produktsicht

Die Umsetzung von `ROADMAP #108` hebt Schritt 3 („Artwork“) für Einzeldokus, Mediathek-Sendungen und lokale Aufnahmen ohne TMDb-Eintrag auf ein im Alltag sofort nutzbares Niveau: Fehlgeleitete TMDb-Kinofilm-Vorauswahlen entfallen komplett, im Standardfall sind mit **0 Klicks** ein gesichts- und textsicheres `2:3`-Poster sowie **2 passende `16:9`-Hintergrundbilder** (`fanart.jpg` = Sender-/Coverbild + `fanart-1.jpg` = erste Video-Szene) vorausgewählt, und alle Einzel-Akzeptanzkriterien `E1-AK1..E1-AK6` sowie `E2-AK1..E2-AK5` sind für sich genommen vollständig erfüllt.

Im echten **E1↔E2-Zusammenspiel** habe ich jedoch **einen wichtigen Integrationsbefund (`Finding 1 [wichtig]`)** gefunden, der durch das statische Mocking im Frontend-Test verdeckt wurde: Weil `resolve_doku_artwork_candidates()` in E1 bei jedem neuen `scene_offset` (`1..4`) auch die unveränderten Sender- und Datei-Cover-Bilder erneut herunterlädt, neu encodiert und unter **neuen zufälligen `staged_id`s** ablegt, verwirft `film_wizard.js` in E2 beim Klick auf **`↻ Andere Szenen`** eine zuvor von Alex auf Tab 1 getroffene explizite Poster-Wahl (z. B. `Ausschnitt · Sender`) bzw. das Sender-Hintergrundbild in gemischten Auswahlen als vermeintlich „verwaist“ (`hasOrphanedStagedSelection`). Das trifft exakt den natürlichen Links-nach-rechts-Bedienfluss (`Tab 1 Poster wählen -> Tab 2 ↻ Andere Szenen klicken`) und widerspricht der eigenen E2-Testannahme in `tests/frontend/roadmap_108_doku_artwork.test.js:865-891`. Ich empfehle daher einen engen Integrations-Fix vor dem Merge (`VERDICT: REVISE` / `ABNAHME: NEIN`).

---

## 1. Prüfung Etappe E1 (`E1-AK1..E1-AK6`)

- **E1-AK1 (Ephemeral-Staging-Store `mode: "staged"` & `GET /api/artwork/staged/<id>`) — Erfüllt:**
  - Thread-sicherer Store unter `<tempdir>/mw_artwork_stage` (`0o700`, Dateien `0o600`), strikt außerhalb von Inbox/Outbox/NAS, mit `MAX_STAGED_FILES = 200`, `MAX_STAGED_BYTES = 150 MiB`, `STAGED_TTL_SECONDS = 86400` (24 h für lange H.265-Queues), echter LRU-Verdrängung sowie Init-Sweep und Wiederaufnahme überlebender Dateien nach Prozess-Neustart (`gui/mw_metadata.py:4234-4420`).
  - `GET /api/artwork/staged/<candidate_id>` weist jede Nicht-`^[a-f0-9]{32}$`-ID ohne Dateisystemzugriff mit `404` ab, prüft `realpath`-Confinement und setzt `nosniff`, `Content-Security-Policy: default-src 'none'` sowie `Cache-Control: private, max-age=900` (`gui/api/search_api.py:925-942`).
  - `_parse_artwork_override_spec`, `_get_explicit_artwork_modes` und `_save_single_artwork_item` unterstützen `mode: "staged"` (`id`/`artifact_id`/`candidate_id`) einzeln und in `backdrop: { mode: "multi", items }` per `.part`-Kopie + `os.replace` unter Erhalt der Staging-Datei für Job-Retries; `validate_tmdb_image_url` und `decode_and_validate_uploaded_image` blieben zu 100 % unangetastet (`gui/mw_metadata.py:1345-1538`).
- **E1-AK2 (SSRF-Härtung, Socket-IP-Pinning, Bomb-/EXIF-Schutz & `ffmpeg`-Re-Encoding) — Erfüllt:**
  - Geschlossene `MEDIATHEK_IMAGE_DOMAINS`-Allowlist (18 Senderdomains + `ard.de`, `srgssr.ch`, `apa.at`, keine Multi-Tenant-CDN-Wildcards), `https:443`, keine Credentials, `<= 2048` Zeichen (`gui/mw_metadata.py:187-198`, `gui/mw_metadata.py:4605-4642`).
  - Echtes TCP-Socket-IP-Pinning (`_PinnedHTTPConnection` / `_PinnedHTTPSConnection` + SNI `server_hostname`) mit erneuter Allowlist- und `_is_public_global_ip`-Prüfung aller DNS-IPs je Redirect-Hop (`max_redirects=2`, Mixed-DNS blockiert), hartem `<= 3.0 s`-Gesamtbudget über `_DeadlineGuard` + DNS-Deadline, `0` Retries bei `404`/`410`/SSRF/Timeout und max. `1` Retry bei `502`/`503` (`gui/mw_metadata.py:4514-4992`).
  - `8 MiB`-Stream-Abbruch, SVG/HTML/GIF-Abwehr, reiner Python-Dimensionsparser `_parse_image_dimensions` (inkl. längenbasiertem JPEG-`APP0..APP15`-Skip gegen EXIF-Thumbnail-`SOF0`-Spoofing, `320×180 .. 36 MP`) und zwingender `ffmpeg`-Re-Encode mit `-map_metadata -1` (`gui/mw_metadata.py:4422-4506`, `gui/core/media.py:948-958`).
- **E1-AK3 (`og:image`-/JSON-LD-Extraktion, beide Mediathek-IDs & CDN-Upgrader) — Erfüllt (mit kleiner `[:6]`-Reihenfolge-Notiz, siehe Finding 2):**
  - `_extract_mediathek_image_urls_from_html` sammelt Meta-Tags, JSON-LD und Inline-ARTE/ARD-CDN-Links und speist additiv `resolve_mediathek_url_metadata` (`gui/mw_metadata.py:3786-3792`, `gui/mw_metadata.py:5003-5071`).
  - `_resolve_mediathek_artwork_source_urls` deckt `mediathek_item:api:` und `mediathek_item:url:` inkl. Cache-Ablauf und `_artwork_html_fetched`-Merker ab; `_upgrade_broadcaster_image_urls` ergänzt hochauflösende `2:3`-/`16:9`-Varianten für `ARTE` (`940x1410`, `1920x1080` ohne `type=TEXT`), `ARD`, `ZDF`/`3sat` und `SRF` mit stillem Fallback; Klassifikation erfolgt anhand der tatsächlich re-encodierten Pixelmaße (`gui/mw_metadata.py:5082-5183`).
- **E1-AK4 (Pfad-Confinement, Datei-Cover/`attached_pic`, Keyframe-Szenen & Dual-Poster) — Erfüllt:**
  - `resolve_inbox_project_media` sichert `realpath`/`commonpath`/`is_path_allowed`/`S_ISREG` und Sample-/Temp-Ausschluss (`gui/core/media.py:768-887`).
  - Globales `BoundedSemaphore(2)`, `shell=False`, `DEVNULL`, `-nostdin`, `-threads 2`, `timeout=8` s, saubere Trennung von `attached_pic` (`-map 0:<apic>`) und Hauptvideo (`-map 0:<v_idx>`), schneller Input-Seek (`-ss` vor `-i`) bei `16/36/58/78 %` + `scene_offset`-Rotation, `+4 %`-Schwarzbild-Ausweich-Seek, `bt2020`-Retry sowie exakter Dual-Poster-Filtergraph (`y=404` Poster-Karte + Vollbild-Ausschnitt, `1000×1500`) (`gui/core/media.py:719-765`, `gui/core/media.py:890-1064`).
- **E1-AK5 (`tmdb_id`-/`movie_id`-Trennung, Doku-Routing & kuratiertes Schema) — Erfüllt:**
  - Numerische `tmdb_id` (`12345` / `tmdb:12345`) sowie klassische Film-Anfragen (`ofdb_...`) bleiben strikt auf dem TMDb-Pfad; Nicht-TMDb-Dokus/Mediathek/`local_info` laufen ohne `TMDB_API_KEY`-Zwang über `resolve_doku_artwork_candidates` mit Single-Flight-Key-Lock `_doku_cache_key_lock`, kuratierter `posters`-/ `backdrops`-Reihenfolge (je max. 6) und exakter `recommended_backdrop_count`-Logik (`2` genau bei `16:9`-Sender-/Coverbild + Video-Szene, sonst `1`/`0`) (`gui/api/search_api.py:945-1013`, `gui/mw_metadata.py:5232-5433`).
- **E1-AK6 (`API.md` & offline `unittest`-Suite ohne `ffmpeg`-Binary-Zwang) — Erfüllt:**
  - `API.md:316-323` und `API.md:361` sind präzise dokumentiert; `tests/test_roadmap_108_e1_artwork.py:1-851` prüft alle Sicherheits- und Pipeline-Pfade ohne Test-Backdoors im Produktivcode.

---

## 2. Prüfung Etappe E2 (`E2-AK1..E2-AK5`) & Alltags-Nutzerwert für Alex

- **E2-AK1 (`mode: "staged"`, Badges & automatische 2-Hintergrundbilder-Vorauswahl) — Erfüllt:**
  - `film_wizard.js` unterstützt `mode: "staged"` nahtlos für Einzelrollen und gemischte `backdrop: { mode: "multi", items }` (inkl. Kombination mit eigenem Datei-Upload), wählt bei `recommended_backdrop_count >= 2` automatisch `✓ 1` (Sender-/Coverbild -> `fanart.jpg`) + `✓ 2` (erste Video-Szene -> `fanart-1.jpg`) vor, übergibt die Doku-Vorauswahl ohne Extraklick an `/api/process` (während „Überspringen“ `artwork_overrides` weglässt) und zeigt in Schritt 4 quellenneutral `Sender-/Video-Vorauswahl · Hintergrundbild: 2 Bilder` statt `TMDb-Vorauswahl` (`gui/static/js/film_wizard.js:1856-1964`, `gui/static/js/film_wizard.js:3317-3339`).
  - In Schritt 1 gewählte TMDb-Dokus mit numerischer ID behalten ihren vollen TMDb-Pfad (inkl. TMDb-Logo); `AbortController` bricht laufende Requests bei Queue-, Projekt-, Typwechsel oder Schließen sauber ab (`gui/static/js/film_wizard.js:799-834`, `gui/static/js/film_wizard.js:3203-3206`).
- **E2-AK2 (Toolbar `↻ Andere Szenen`, `↺ Sender & Video`, TMDb-Attribution & 1:1-DOM-Parität) — Erfüllt:**
  - Exakte 1:1-DOM-Parität zwischen `gui/static/index.html:2868-2903` und `buildWizardDom()` in `gui/static/js/film_wizard.js:482-515` ohne `MM:SS`-Textfeld.
  - Selbst beim Umschalten des Header-Schalters `Film -> Doku` mitten in Schritt 3 leert `ensureArtworkCandidatesForStep3()` das zuvor im Film-Modus vorbelegte Suchfeld automatisch, sodass der Placeholder `Optional auf TMDb suchen…` sichtbar wird und sofort die lokalen/Sender-Bilder laden (`gui/static/js/film_wizard.js:1166-1168`, `gui/static/js/film_wizard.js:3395-3408`).
  - Manuelle TMDb-Suche blendet `↺ Sender & Video` sowie die TMDb-Attribution ein; 1 Klick auf `↺ Sender & Video` stellt die Doku-Kandidaten wieder her und blendet die TMDb-Attribution wieder aus (`gui/static/js/film_wizard.js:2526-2554`, `gui/static/js/film_wizard.js:3454-3465`).
- **E2-AK3 (CLS-freier 2-px-Auswahlring & 5-Theme-WCAG-AA-Kontrast) — Erfüllt:**
  - Am Ende von `gui/static/style.css:5239-5317` (außerhalb der E4-Zone, `min-width: 0; min-height: 0;` in Zeile 4423 intakt) erreichen `.mw-wizard-tab.active` (`box-shadow: none`) und `.mw-wizard-artwork-check` in allen 5 Themes `>= 4,5:1` (`4,70:1` in `apple-black` bis `12,8:1` in `superfood-light`, statt zuvor `1,75:1`), Auswahl- und Fokusringe liegen bei `5,17:1` bis `10,4:1` (`>= 3,0:1`), und `border-width: 2px` verhindert jeden Layout-Shift.
- **E2-AK4 (Cache-Busting `?v=144` & Frontend-Tests) — Erfüllt:**
  - `?v=144` ist synchron über `gui/static/index.html:9,2217`, alle 12 Imports in `gui/static/app.js:1-12` und alle 3 Imports in `gui/static/js/film_wizard.js:1-6` gesetzt (`utilities.css?v=1` unverändert); `tests/frontend/doku_wizard_and_type_switch.test.js:823-833` prüft zukunftssicher `>= 143`.
- **E2-AK5 (`ROADMAP.md` `#108` erledigt & `#110` neu + Huckepack `VERLAUF.md`) — Erfüllt:**
  - `ROADMAP.md:2675-2727` markiert `#108` erledigt, lässt `#109` unberührt und ergänzt `#110` inkl. Querverweis auf `mode: "staged"` / `#3`, `clearlogo.png` und dem `[advocatus]`-Unterpunkt zur `<= 36 MP`-Upload-Dimensionsprüfung. Der Huckepack-Eintrag zu `#93` steht sauber an oberster Stelle in `VERLAUF.md:5-7`.

---

## 3. Wechselwirkungen zwischen E1, E2 und `processor.py`

- **End-to-End-Speicherpfad (`film_wizard.js` -> `/api/process` -> `processor.py` -> `generate_movie_nfo` / `apply_movie_artwork_overrides`) — Stimmig:**
  - Sowohl für `provider="mediathek"`, `provider="manual"` (inkl. aus `local_info` gemapptem `"manual"`) als auch `provider="ofdb"` übergibt `buildMovieBasePayload()` `artwork_overrides` mit `{"mode": "staged", "id": "<32-hex>"}` bzw. `backdrop: {"mode": "multi", "items": [...]}`. In `gui/workers/processor.py:2952-2987` und `gui/workers/processor.py:3168-3323` werden `poster.jpg`, `fanart.jpg` und `fanart-1.jpg` (bzw. `backdrop-1.jpg`) erzeugt, per `safe_move_recursive` in den Outbox-Filmordner verschoben und von der nachgelagerten Duplikat-Bereinigung **nicht** gelöscht.
- **Gebrochene E1↔E2-Annahme bei `↻ Andere Szenen` (`scene_offset`-Rotation) — Nicht stimmig (siehe Finding 1 `[wichtig]`):**
  - E2s `hasOrphanedStagedSelection`-Bereinigung (`gui/static/js/film_wizard.js:3294-3338`) und der zugehörige Test (`tests/frontend/roadmap_108_doku_artwork.test.js:747-915`) setzen voraus, dass Nicht-Szenen-Kandidaten (`Sender · 2:3`, `Poster-Karte · Sender`, `Ausschnitt · Sender`, `Sender · 1920×1080`, `Datei-Cover`) beim Rotieren von `scene_offset` ihre `staged_id` behalten. E1s `resolve_doku_artwork_candidates()` (`gui/mw_metadata.py:5269-5399`) cached jedoch ausschließlich über `(project_real, mtime_ns, mid, norm_offset)` und vergibt bei jedem neuen `scene_offset` (`1..4`) per `_secrets.token_hex(16)` komplett neue `staged_id`s für **alle** Kandidaten.

---

## 4. Zurückgestellte Punkte & Abgrenzung zu `ROADMAP #110`

- **Sauber nach `ROADMAP #110` abgegrenzt:**
  - Optionaler 1-Klick-KI-Artwork-Knopf (`2:3`-Poster & `16:9`-Hintergrundbild über Gemini/OpenRouter, aufbauend auf `mode: "staged"`).
  - Typografischer / KI-gestützter `clearlogo.png`-Generator im `Logo`-Tab.
  - Dimensions-Obergrenze (`<= 36 MP`) + `SAMPLE_PNG_BYTES`-Fixture-Migration für manuelle Base64-Uploads (`decode_and_validate_uploaded_image`, `mode: "upload"`).

---

## 5. Findings (nach Schweregrad)

1. **`[wichtig]` `↻ Andere Szenen` verwirft im echten E1↔E2-Zusammenspiel explizite Sender-/Cover-Auswahlen (z. B. `Ausschnitt · Sender` auf dem Poster-Tab) und lädt Senderbilder je `scene_offset` unnötig neu** — `gui/mw_metadata.py:5269-5399`, `gui/static/js/film_wizard.js:3294-3338`, `tests/frontend/roadmap_108_doku_artwork.test.js:747-892`.
2. **`[kosmetisch]` Vorab-Slicing `_upgrade_broadcaster_image_urls(raw_img_urls)[:6]` vor dem `hint`-Skip kann auf bildreichen ARD-Seiten ein nachgelagertes `2:3`-Portrait-Poster abschneiden** — `gui/mw_metadata.py:5302-5305`.

VERDICT: REVISE
ABNAHME: NEIN
