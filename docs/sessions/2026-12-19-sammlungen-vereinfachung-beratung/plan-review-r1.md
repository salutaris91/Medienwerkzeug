# Interner Plan-Review — Runde 1 (`briefing.md`)

Reviewer: Unabhängiger Plan-Reviewer (`research`-Subagent `7d72a336-c615-4902-9fe7-3e675cbf7729`)
Datum: 2026-12-19

## Befunde & Urteil

VERDICT: REVISE
1. `[kritisch]` Etappen-Bruch `E1 ↔ E2` zwischen `preview_import`/`apply_import` (`emby_connector.py:1050-1170`), den Routen `/api/collections/emby/import/*` (`system_api.py:1619-1678`) und dem `API.md`-Test-Lock (`test_roadmap_113:1018`) auflösen.
2. `[kritisch]` `gui/static/js/film_wizard.js` in `E2` `Erlaubte Dateien` aufnehmen (für synchrones `?v=`-Cache-Busting) und in `E3-AK1.2` die `12`/`3`-Import-Invariante (`roadmap_108:345,348`) sowie `export default`-Kompatibilität (`nfo_editor.js:3879-3906`) festschreiben.
3. `[kritisch]` Keinen mutierenden Hintergrund-Sync aus dem ungeschützten `GET /api/collections` starten (`auth_middleware.py:26`, Verstoß gegen Watch-out `b17` + `unittest`-Thread-Races).
4. `[kritisch]` Lost-Update-Race zwischen `reconcile_collection` und nebenläufigem `sync_media_collections`/`promote_collection_item_path` (`collections.py:890, 978`) durch `profile_op_lock(pid)` bzw. atomaren Re-Read-Merge am Ende von `reconcile_collection` absichern.
5. `[kritisch]` Nicht existierende Klasse `EmbyServerError` (`briefing.md:66`) durch die reale Klasse `EmbyHttpError` (`gui/core/emby_client.py:54`) ersetzen.
6. `[wichtig]` Verhalten & Konflikt-`kind` bei in Emby verschwundener verknüpfter `emby_id` (`404` / TV-Löschung / DB-Rebuild, `b16`) sowie Tombstone-Abschluss bei `404` / `emby_id=None` / deaktiviertem Emby (`K1`) spezifizieren.
7. `[wichtig]` `_build_local_nfo_index()` (`emby_connector.py:944-964`) auf `_resolve_primary_nas_root(settings)` umstellen, `media_type == "doku"` beim Item-Merge bewahren und Outbox-Items vom Emby-Diff ausnehmen.
8. `[wichtig]` `<path:collection_id>`-`405`-Guard für `/api/collections/<id>/resolve` (`system_api.py:1423`), Konflikt bei beidseitiger Umbenennung (`briefing.md:63`) und `HTTP 409` bei `CollectionConflictError` in `resolve` ergänzen.
9. `[wichtig]` Lock-Hierarchie zwischen `reconcile_all`-Single-Flight-Lock und `get_profile_operation_lock(pid)` deadlocksicher festlegen (`reconcile_collection` wartet nie unter gehaltenem `profile_op_lock` auf den globalen Single-Flight-Lock).
10. `[wichtig]` `#btn-collections-emby-sync` bei aktivem Emby auch mit `0` lokalen Sammlungen aktiv halten (`nfo_editor.js:2550`) und ehrlichen Statuschip-Zustand vor Erst-Sync / bei ungesyncten `"local"`-Profilen (`b21`) definieren.
11. `[kosmetisch]` Dialog-Zählung in `E2` von `(4 → 2 Dialoge)` auf `(4 → 3 Dialoge)` korrigieren (`briefing.md:80, 124`).
12. `[kosmetisch]` Singuläre CSS-Klassen `.mw-collection-import-*` (`style.css:5887-5902, 5987`), `forced-colors`-Parser-Kompatibilität (`roadmap_112:1150`) und `ROADMAP #120`-Teilstatus-Assertion (`roadmap_116:259`) erwähnen.
