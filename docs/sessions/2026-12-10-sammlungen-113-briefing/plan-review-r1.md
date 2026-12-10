# Interner Plan-Review (Runde 1) — `ROADMAP #113` (`2026-12-10-sammlungen-113-briefing`)

> **Reviewer:** Unabhängiger interner Plan-Reviewer (`research`-Subagent `3dcef547-655d-402c-be34-5ebb05d485a2`, read-only, `PRE == POST` verifiziert).

## Findings (nach Schwere sortiert)

1. `[wichtig]` `MediaServerConnector` in `gui/core/collections.py:55–72` nicht direkt um Pflichtmethoden erweitern, sondern als abgeleitetes `@runtime_checkable` Sub-Protocol (`CollectionMediaServerConnector(MediaServerConnector, Protocol)`) ergänzen (`briefing.md:86, 135, 137`), damit `tests/test_roadmap_112_e1_collections.py:98–110` (`isinstance(_DummyConnector(), MediaServerConnector)`) ohne verbotene Teständerung grün bleibt.
2. `[wichtig]` `.env.example` in E1 `Erlaubte Dateien` aufnehmen und `ensure_env_example()` (`gui/core/persistence.py:465–489`) analog zu `ensure_env_gitignore()` (`persistence.py:443–449`) bei gesetztem `MW_ENV_FILE` außerhalb von `APP_ROOT` vom getrackten `.env.example` entkoppeln (`briefing.md:58, 134, 135`).
3. `[wichtig]` `processor.py`-Zeilenanker für `tool_nfo_agent` in E1 von `Z. 3484–3810` auf `Z. 3835–4163` (`Z. 3920`, `Z. 4149`) korrigieren (`briefing.md:65, 135`) und `DELETE /api/collections/<id>` für `delete_emby` analog zu `cleanup_nfos` (`system_api.py:1155–1161`) via JSON-Body **und** Query-Parameter spezifizieren, wobei `nfo_editor.js` `delete_emby` im JSON-Body an die Basis-URL `/api/collections/<id>` ohne Query-Suffix sendet (`briefing.md:75, 114, 144`), damit `tests/frontend/roadmap_112_collections.test.js:416–421` nicht bricht.
4. `[kosmetisch]` In `E1-AK8` / `ADR-4` (`briefing.md:63, 103`) explizit `max_bytes=15 * 1024 * 1024` für `_validate_image_bytes_for_reencode` (`gui/mw_metadata.py:4561`, Default 8 MiB) vermerken.

VERDICT: REVISE
