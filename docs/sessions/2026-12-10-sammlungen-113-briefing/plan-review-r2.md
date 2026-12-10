# Interner Plan-Review (Runde 2) — `ROADMAP #113` (`2026-12-10-sammlungen-113-briefing`)

> **Reviewer:** Unabhängiger interner Plan-Reviewer (`research`-Subagent `3dcef547-655d-402c-be34-5ebb05d485a2`, read-only, `PRE == POST` verifiziert).

## Nachprüfung der 4 Befunde aus Runde 1

1. **`CollectionMediaServerConnector`-Sub-Protocol (`briefing.md:86, 135`) — behoben:** `MediaServerConnector` (`gui/core/collections.py:55–72`) bleibt als 3-Methoden-Basisvertrag unverändert; die 3 neuen Methoden werden über das abgeleitete `@runtime_checkable` Sub-Protocol `CollectionMediaServerConnector(MediaServerConnector, Protocol)` definiert. `tests/test_roadmap_112_e1_collections.py:98–110` bleibt ohne Teständerung grün.
2. **`.env.example` & Worktree-Isolation (`briefing.md:58, 134, 135`) — behoben:** `.env.example` steht in `Erlaubte Dateien` von E1, und `E1-AK3` sowie die E1-Scope-Leitplanken schreiben den `APP_ROOT`-Confinement-Guard in `ensure_env_example()` (analog `ensure_env_gitignore()`, `gui/core/persistence.py:443–449`) verbindlich vor.
3. **`processor.py`-Anker & `DELETE`-Vertrag (`briefing.md:65, 75, 114, 135`) — behoben:** `tool_nfo_agent` ist korrekt auf `Z. 3835–4163` (`Z. 3920`, `Z. 4149`) referenziert; `DELETE /api/collections/<id>` akzeptiert `delete_emby` im JSON-Body (plus optional als Query), und das Frontend sendet in `E2-AK6` den JSON-Body an die reine Basis-URL ohne Query-String, sodass `tests/frontend/roadmap_112_collections.test.js:416–421` unangetastet grün bleibt.
4. **Explizites `15 MiB`-Limit bei `_validate_image_bytes_for_reencode` (`briefing.md:63, 103`) — behoben:** `max_bytes=15 * 1024 * 1024` ist in `E1-AK8` und `ADR-4` explizit verankert.

VERDICT: APPROVE
Keine Einwände.
