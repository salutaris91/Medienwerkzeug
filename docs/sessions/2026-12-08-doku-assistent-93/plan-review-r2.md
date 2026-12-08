# Interner Plan-Review — Runde 2 (`2026-12-08-doku-assistent-93`)

> Gegenprüfung durch denselben unabhängigen Read-Only-Plan-Reviewer (`80e5869c-3f90-46f9-a644-1f41fedd69a1`). 6 von 9 Befunden aus Runde 1 sowie `ALEX_ZUSAMMENFASSUNG.md` vollständig abgenommen; 3 verbleibende Präzisierungen an bestehenden Test-Verträgen identifiziert:

---

1. **[kritisch] Offline-Container-`socket.getaddrinfo`-Mocking (`--network none`) in `E1-AK1(d)`:**
   Neben `tests/test_mediathek_url_resolution.py:56–62` rufen auch `tests/test_mediathek_url_resolution.py:33–40` und `tests/test_metadata_retry.py:311–330` `resolve_mediathek_url_topic` ohne `socket.getaddrinfo`-Mock auf und müssen in E1 auf eine gemockte öffentliche IP ergänzt werden.
2. **[kritisch] `fake_tmdb`-Signatur in `tests/test_inbox_movie_overrides.py:122, 294, 324` & `provider in ("manual", "local_info")` in `generate_movie_nfo` (`E1-AK4`):**
   `processor.py` (`Zeilen 2948, 3039, 3736`) darf `provider=provider` nur für Nicht-TMDb-Provider (`if provider and provider not in ("tmdb", "tmdb_movie"):`) an `generate_movie_nfo` übergeben (hält `fake_tmdb` ohne `**kwargs` grün), und `generate_movie_nfo` (`gui/mw_metadata.py:1692`) muss explizit `or provider in ("manual", "local_info")` im manuellen Zweig vor TMDb abfangen.
3. **[kritisch] Lazy Step-2-Nachladen von `/api/scan-project` + 3 Bestands-Frontend-Testverträge in E2 (`E2-AK5`, `E2-AK6`):**
   - `film_wizard.js` lädt fehlende `local_metadata`/`file_duration_seconds` erst lazy beim Eintritt in **Schritt 2 (`goToStep(2)`)** in einem stillen `try { await fetchFn(...) } catch (_) {}`-Block nach (hält `av1_smart_conversion.test.js:655` auf Schritt 1 und synchrone Mock-Throws in `film_wizard.test.js:727` unverändert grün).
   - Vorrang vor ko-geladenem `"tmdb"` in `buildMovieBasePayload()` gilt gezielt für `selectedMovie.provider === "mediathek"` (erhält `#92 E4` TMDb-Basis-NFO bei OFDb+TMDb-Paarung).
   - Neue CSS-Regeln mit Hex-Overrides in `style.css` außerhalb des E4-Blocks (`.mw-wizard-search-item-main` … `@media (max-width: 700px)`, `provider_badges.test.js:511–528`) platzieren und `tests/frontend/film_wizard.test.js:1883–1904` (Alt-Doku-Test auf `#context-movie`) in die Migrationsliste von `E2-AK6(c)` aufnehmen.

---

```text
VERDICT: REVISE
```
