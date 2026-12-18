# Internes Plan-Review — Runde 1 (`ROADMAP #119`, Option 3)

> Geprüft durch unabhängigen `research`-Subagenten (`bb5d74c1-c3b4-48d3-9cfe-78d1cae2e3aa`) am `2026-12-18` gegen Worktree `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119`.

---

### Findings (Runde 1)

1. `[kritisch]` Offene Richtungsfrage `A1` (`synthese.md:100–106`) in `briefing.md` nicht vorab ohne Alex-Zitat als entschieden/verworfen führen, sondern explizit als Entscheidungspunkt für Alex bei der Plan-Freigabe markieren.
2. `[kritisch]` Chevron-Toggle-Fokusfalle (`briefing.md:50` vs. `nfo_editor.js:3088`, `roadmap_112:198`, `roadmap_114:34`) durch `mousedown`-`preventDefault()`, `click`-`stopPropagation()` und `suppressFocusOpen`-Guard spezifizieren, damit ein Klick auf `▾` das offene Dropdown tatsächlich schließen kann.
3. `[kritisch]` Genre-Bindestrich-Faltung im Backend (`briefing.md:35`) nicht nur in `_passes_guardrails` (`collection_matcher.py:163`), sondern über einen gemeinsamen Helfer `_fold_genre_key` zwingend auch bei `genres_f` in `evaluate_collection_matches` (`collection_matcher.py:174`) vorschreiben, damit beide Richtungen (`Science-Fiction` ↔ `Science Fiction`) funktionieren.
4. `[wichtig]` 5-Theme-Hover-Kontrastfalle (`--text-muted` auf `--bg-hover` = `3,81:1` in `apple-black` / `4,07:1` in `deep-space`) und `@media (forced-colors: active)`-Systemfarben-Falle im statischen Parser von `roadmap_112:1150`/`roadmap_113:242` in `E2-AK5` verbindlich absichern.
5. `[wichtig]` `Erlaubte Dateien` in E2 von `tests/frontend/*.test.js` auf `tests/frontend/roadmap_114_collection_heuristics.test.js, tests/frontend/roadmap_119_collection_picker_ux.test.js` verengen und Unantastbarkeit von `#collections-new-description-hint` (`roadmap_112:439`, `roadmap_113:131`) festhalten.
6. `[wichtig]` DOM-/Mock-/Singleton-Verträge in `E2-AK1.3`, `E2-AK2` und `E2-AK3` schärfen (`data-search-tag` exklusiv am `+ tag`-Button, direkte JS-Referenz statt Compound-`querySelector`/`CSS.escape` für `focusTag`, dynamische `_mwNewState`-Delegation am Singleton-`descInput`, erweiterte Debounce-Schwelle ohne synchrones Leeren sowie `keydown`+`cancel`-`Escape`-Schutz in beiden Dialog-Kontexten).
7. `[wichtig]` In `E1-AK2`, `E1-AK3` und `E2-AK3.2` die Reihenfolge Validierung → Rate-Limit → Prozess-Cache, `Bearer`-Token-Maskierung in `_SECRET_RE`, Backend-Filterung von `selected_tags` aus `suggested_tags` (ohne `media_types`-Ableitung aus `description`) sowie die exakten TMDb-/Google-Such-URLs (statt 404-Pfad `/keyword`) festlegen.
8. `[kosmetisch]` In `ADR-1` die bewusste Präzisierung gegenüber `synthese.md:50, 121` (`0 POST`-Requests immer; `1` lazy `GET /api/collections` nur bei kaltem Cache + gematchtem `focusTag`, `0` Requests bei warmem Cache) kurz ausweisen.

`VERDICT: REVISE`
