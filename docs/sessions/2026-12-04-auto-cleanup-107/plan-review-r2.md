# Plan-Review Runde 2 (`ROADMAP #107` + `#45`-Absicherung)

Reviewer-Subagent: `40b4a1fe-4a8b-41af-8f3d-efdf81122c92` (`03-review-modus.md`)

---

## Zusammenfassung & Findings

Alle 10 Einwände aus Runde 1 wurden inhaltlich vollständig und sauber in `briefing.md` eingearbeitet. Verbleibend in Runde 2: 1 kritischer Punkt in `--test-cmd` sowie 2 kosmetische Präzisierungen.

VERDICT: REVISE

1. `[kritisch]` Globales `MW_RUNTIME=docker` aus beiden `--test-cmd`-Zeilen (`briefing.md:261, 263`) entfernen (bricht sonst `tests/test_utils.py:2602` via `trash.py:118` `mount_point == "/"` im Container und `PermissionError` auf macOS) und in `briefing.md:108, 259` `patch.dict(os.environ, ...)` + `_get_mount_point`-Mock für Docker-Quarantäne-Tests auf `/tmp` vorschreiben.
2. `[kosmetisch]` 3-s-TTL-Cache von `_check_nas_health` (`briefing.md:107`) an `(runtime, nas_root, enabled, nas_subs)` binden und in `invalidate_cleanup_suggest_cache()` zurücksetzen.
3. `[kosmetisch]` Summen-Tippfehler im JSON-Beispiel `summary` (`briefing.md:179–183`: `2 + 1 = 3`) korrigieren und `not os.path.islink` für `_IGNORABLE_OS_FILES` in `cleanup_empty_dirs` (`briefing.md:102`) ergänzen.
