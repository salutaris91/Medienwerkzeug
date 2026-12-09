### Technisches Plan-Review Runde 2 (`plan-reviewer`) — `ROADMAP #108` (+ Voranmeldung `#110`)

Geprüft wurden die überarbeiteten Fassungen von [briefing.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/briefing.md) und [ALEX_ZUSAMMENFASSUNG.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/ALEX_ZUSAMMENFASSUNG.md) gegen alle 6 Befunde aus Runde 1, die Session-Rohoutputs, die globalen Hausregeln und [AGENTS.md](file:///Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/AGENTS.md).

#### Verifikation der Nachbesserungen aus Runde 1
1. **`[kritisch]` #1 erledigt:** `E1-AK2(b)` und `E1-AK3(a/b)` binden den On-Demand-HTML-Abruf in Schritt 3 (`_fetch_mediathek_artwork_page_safe`) an dieselbe Socket-IP-Pinning-Architektur (`80`/`443` ohne URL-Credentials, `_is_public_global_ip` auf allen DNS-Antworten, direkter TCP-Connect auf die validierte IP + TLS-SNI, `max_redirects=2`, hartes `<= 3.0 s`-Budget) und decken sowohl `mediathek_item:api:` (`url_website`) als auch `mediathek_item:url:` (`item["url"]` / `_decode_mediathek_url_id`) ohne Bruch von `tests/test_roadmap_93_e1_fremdquellen.py` ab.
2. **`[kritisch]` #2 erledigt:** `E1-AK5` trennt `raw_tmdb_id` und `raw_movie_id` sauber (numerische `clean_tmdb_id` behält immer Vorrang; klassische Nicht-Doku-Aufrufe wie `{"tmdb_id": "ofdb_154_Die-Matrix", ...}` in `tests/test_artwork_download.py:159` bleiben unverändert grün); `E2-AK1(c)` prüft `!defaults.tmdbId && !artworkOverrideQuery` und bezieht `provider === "local_info"` sowie `url_mediathek:` ein.
3. **`[wichtig]` #3 erledigt:** Die Zurückstellung der `<= 36 MP`-Dimensionsprüfung in `decode_and_validate_uploaded_image()` (`mode: "upload"`) ist transparent mit der `SAMPLE_PNG_BYTES`-Fixture begründet und als offener `- [ ]`-Sicherheits-Unterpunkt unter `ROADMAP #110` verankert.
4. **`[wichtig]` #4 erledigt:** `Erlaubte Dateien` in `E2` nennt exakt `tests/frontend/doku_wizard_and_type_switch.test.js` und `tests/frontend/roadmap_108_doku_artwork.test.js`; `tests/frontend/film_wizard_artwork.test.js` ist damit im Gate-A2-Lauf mechanisch schreibgeschützt.
5. **`[wichtig]` #5 erledigt:** `STAGED_TTL_SECONDS = 86400` (`24 h` bei unverändertem `200`-Dateien-/`150 MiB`-Deckel) deckt mehrstündige sequenzielle H.265-Queues ab.
6. **`[kosmetisch]` #6 + Potenzial erledigt:** Pixelgenaue `-frames:v 1 -update 1 -filter_complex`-Formel (`drawbox` Schatten `y=394..976`, `overlay=0:404`, Haarlinien `y=403`/`y=966`), `box-shadow: none;` auf `.mw-wizard-tab.active`, neutrale Schritt-4-Summary für `mode: "staged"` und 1-Satz-Profilbegründung für `standard`.

VERDICT: APPROVE
Keine offenen Einwände.
