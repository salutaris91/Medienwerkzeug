# Aufgabe Etappe E1 (Seed-Patch-Abschluss) — `test_metadata_retry.py` an IP-gepinntes `get_fernsehserien_episodes()` anpassen & E1 abschließen (`ROADMAP #93` Stufe 2)

Der Container-Workspace enthält über `--seed-patch` bereits die vollständige Umsetzung von **Etappe `E1`** (`E1-AK1` bis `E1-AK5` aus `docs/sessions/2026-12-21-serien-assistent-93/briefing.md`).

## Zwingende Anweisungen für diesen Seed-Durchgang

1. **Kein unnötiger Umbau:** Schreibe den bereits vorhandenen, funktionierenden Produktivcode und `tests/test_roadmap_93_s2_e1_backend.py` **nicht** neu, sofern kein konkreter Test- oder Review-Befund vorliegt.
2. **Gezielte Test-Anpassung in `tests/test_metadata_retry.py` (Zeilen 280–310):**
   - In `test_e4_ak3_html_retries_search_ofdb_fernsehserien_and_mediathek_topic` patcht der Abschnitt für `get_fernsehserien_episodes` bisher noch das alte ungepinnte `urllib.request.urlopen`.
   - Stelle diesen Abschnitt analog zu Zeilen 322–344 derselben Testmethode (`resolve_mediathek_url_topic`) sauber auf den neuen IP-gepinnten Transport (`_socket.getaddrinfo` + `urllib.request.build_opener` bzw. `_fetch_pinned_bytes`) um, ohne die geprüfte Retry-Semantik (Retry bei transientem Netzfehler/Timeout, kein unnötiger Retry bei HTTP 404/Validierungsfehler) abzuschwächen.
   - Baue **keine** Test-Backdoor in `gui/mw_metadata.py` ein.
3. **Verifikation & Sauberkeit:**
   - Stelle sicher, dass keine ungetrackten Laufzeitdateien (`.env`, `data/*`) im Git-Index landen, alle Backend-`unittest`-Module (inkl. `tests/test_metadata_retry.py` und `tests/test_roadmap_93_s2_e1_backend.py`) sowie `npm run test:frontend` komplett grün durchlaufen, und committe gezielt nur deine geänderte Datei.
