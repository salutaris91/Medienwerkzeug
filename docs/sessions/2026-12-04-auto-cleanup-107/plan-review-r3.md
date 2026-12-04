# Plan-Review Runde 3 (`ROADMAP #107` + `#45`-Absicherung)

Reviewer-Subagent: `40b4a1fe-4a8b-41af-8f3d-efdf81122c92` (`03-review-modus.md`)

---

## Prüfergebnis

Alle 10 Einwände aus Runde 1 (`plan-review-r1.md`) und alle 3 Einwände aus Runde 2 (`plan-review-r2.md`) sind vollständig, widerspruchsfrei und technisch präzise in `briefing.md` umgesetzt:
- **Container-Testkommandos & `trash.py`-Isolation:** Globales `MW_RUNTIME=docker` entfernt (`tests/test_utils.py:2602` bleibt grün); lokale Aktivierung via `patch.dict` + `_get_mount_point`-Mock; `_check_nas_health` konfigurations-gekeyt und über `clear_cleanup_caches()` rücksetzbar; tote/Offline-NAS-Symlinks in `trash.py:54` abgefangen, ohne bestehende `os.path.exists`-Mocks in `tests/test_trash.py` zu brechen.
- **Sync-Verifikation, Lock-Hygiene & Ledger-Modell:** Lock-freie Queue-Schnappschüsse ohne I/O unter `job_queue.mutex -> active_jobs_lock`, `normalize_series_name()`-Seriensperre vor Manifest, Schleifen-TOCTOU-Re-Check + `require_synced`-Flag, Longest-Prefix-Kategorieauflösung + `resolve_target_destination`, `nas_size > 0` für Begleitdateien, Ausschluss von macOS-`.DS_Store`/`._*` (`not islink` + `isfile` in `cleanup_empty_dirs`), kollisionsfreie Video-Relativpfad-Schlüssel in `outbox_transfers` sowie `target_filepath`-Erfassung für in-place umbenannte Nicht-`.mkv`-`inbox_originals`.
- **Frontend-, Theme- & Dateigrenzen:** Alle Dateilisten (`E1`: 13 Dateien, `E2`: 14 Dateien inkl. `tests/frontend/inbox_loading_state.test.js`), Listener-Ablösungen in `gui/static/app.js:6377–6398`, defensive `<dialog>`-Steuerung für `node:test`, `.btn-warning`-Kontrast ≥ 4,5:1 über alle 5 Themes ohne `in oklch` und bestehende Startseiten-Testverträge passen zusammen.

### Bewusst akzeptierte Restrisiken
1. Theoretische Größengleichheit + `mtime`-Gleichheit (±2 s) zweier verschiedener Schnittfassungen (gemäß Alex-Entscheidung F6 ohne SMB-SHA256-Hash akzeptiert; Quarantäne bleibt Sicherheitsnetz).
2. Manuelle externe Löschung auf Cloud-Remotes (`pCloud`) nach Ledger-Eintrag (bewusst kein Live-`rclone check` beim Öffnen/Start; Live-`os.stat` gegen das NAS bleibt auch in E2 zwingend).

---

VERDICT: APPROVE

Keine offenen Einwände (0 `[kritisch]`, 0 `[wichtig]`, 0 `[kosmetisch]`).
