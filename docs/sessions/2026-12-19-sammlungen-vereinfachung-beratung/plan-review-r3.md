# Interner Plan-Review — Runde 3 (`briefing.md`)

Reviewer: Unabhängiger Plan-Reviewer (`research`-Subagent `7d72a336-c615-4902-9fe7-3e675cbf7729`)
Datum: 2026-12-19

## Prüfergebnis & Urteil

- **`E2-AK1.2` (`briefing.md:102`):** Der verbleibende R2-Punkt ist präzise auf die reine Datenvertrags-Bedingung `data.emby_enabled === true && data.emby_auto_sync === true` (`DEFAULT_COLLECTIONS_META.embyAutoSync = false` + Cooldown-Reset in `resetCollectionsCache()`, explizites Verbot jeder Browser-/Testumgebungs-Erkennung im Produktivcode) umgestellt. Damit bleiben sowohl alle partiellen Alt-Mocks (`roadmap_112`/`114`/`119`) als auch die Testinfrastruktur-Regel und `backdoor_scan.py` in Gate A2 sauber eingehalten.
- **ADR-0002- & Etappen-Verifikation (`plan_contract.py` / `briefing_stage.py`):** `kind: plan`, 3 Etappen (`E1`, `E2`, `E3`), `missing_ak_ids: []`, `rejected_allowed_entries: []`, enge `Erlaubte Dateien` je Etappe, begründeter `E3`-Datei-Umzugs-Diff und `## 5. Quellen, Referenzen & Lizenzen` (`0` neue Pakete) sind vollständig konsistent.
- **Restrisiken & ungeprüfte Punkte:**
  1. Kein Directory-`fsync` in `persistence.write_json_file` bei Stromausfall unmittelbar nach `os.replace` (bekanntes, akzeptiertes Restrisiko im privaten NAS-Betrieb).
  2. Live-Zusammenspiel mit Embys Hintergrund-Bibliotheksscanner (`25 s`-Nachlauf-Timer & TV-Änderungen an Serien-BoxSets auf `AlexNas91` `4.9.5.0`) ist in Unit-Tests simuliert und wird im anschließenden Live-Handtest verifiziert.

VERDICT: APPROVE
