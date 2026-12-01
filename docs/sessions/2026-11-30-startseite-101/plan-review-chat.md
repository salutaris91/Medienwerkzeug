# Interner Plan-Review durch äußeren Chat-Agenten (vor FP2, 2026-11-30)

Prüfung von `briefing.md` und `ALEX_ZUSAMMENFASSUNG.md` gegen `AGENTS.md`, `FEATURE_BRIEFING.template.md`, `ALEX_ZUSAMMENFASSUNG.template.md`, `briefing_stage.py` (`Gate A2 --briefing-stage`) sowie alle Rohoutputs (`produktberater-briefing.md`, `grafiker-briefing.md`, `advocatus-briefing.md`, `scout-briefing.md` + Beratungsrunde).

## Gefundene & vor FP2 direkt behobene Punkte

1. **`[kritisch]` Gate-A2-Parser-Kompatibilität der AK-Liste (`briefing_stage.py`):** `E1-AK1 … E1-AK9` expandiert in `_base_ids()` nicht und hätte `AK2–AK8` im Etappen-Auszug verworfen; ebenso ließen Zwischenüberschriften `### Etappe E1/E2` unter `## 3. Akzeptanzkriterien` leere Überschriften stehen. → Behoben: flache `- [ ]`-Checkliste unter `## 3. Akzeptanzkriterien` und explizite Aufzählung `E1-AK1, …, E1-AK9` bzw. `E2-AK1, …, E2-AK9`.
2. **`[kritisch]` Gate-A2-Parser-Kompatibilität von `Erlaubte Dateien` (`briefing_stage.py`):** Verschachtelte Listenpunkte und `(neu)` erzeugten `rejected_allowed_entries`. → Behoben: einzeilige, kommagetrennte Backtick-Pfadliste je Etappe; `(neu)` steht ausschließlich in `Hinweise zu den erlaubten Dateien`.
3. **`[wichtig]` Null-Guard-Reihenfolge (`advocatus-briefing.md` §1.1) & NAS-Speicher-Unabhängigkeit:** Null-Guards für `heroConnectBtn`/`heroRefreshBtn` bereits verbindlich in `E1-AK3` gezogen; klargestellt, dass Zeile 2 (`NAS-Speicher` aus `/api/stats`) auch vor dem ersten Health-Scan echte Werte zeigt.
4. **`[wichtig]` `ALEX_ZUSAMMENFASSUNG.md` auf Vorlagen-Disziplin gebracht:** Technischen `git status`-Lückenfüller aus `ceo-planner` (`bash: deny`) entfernt (Git-Zustand `## feat/startseite-101` ist durch den äußeren Agenten verifiziert) und präzise Gate-A2-`--worker-model standard`-Empfehlung ergänzt; historische Kurzbeschreibung von Variante K1 in ADR-01/§4 präzisiert.

## Abschlussurteil nach Korrektur

VERDICT: APPROVE
1. Alle Einwände aus `advocatus-briefing.md` (Null-Guards, Edge-Trigger, 4+2 `innerHTML` → DOM-API, 3-Datei-Cache-Busting inkl. `cache_busting.test.js`-Erweiterung, Docker-Header-Ampel), `produktberater-briefing.md` (offene Frische-Färbungsfrage für FP2 erhalten, kein Scan-Trigger, keine Quarantäne), `grafiker-briefing.md` (`in oklab` + Fallback, `tabular-nums`, Haarlinien, Kachel-Kontrast) und `scout-briefing.md` sind vollständig und widerspruchsfrei abgebildet.
2. Abschnitt `## 5. Quellen, Referenzen & Lizenzen` vollständig (`0` neue Abhängigkeiten, alle Referenzen als reine Inspiration ausgewiesen).
