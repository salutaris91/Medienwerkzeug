# Round-2-Rückkanal- & End-HEAD-Review (`advocatus` + unabhängiger Code-Reviewer) — `HEAD` `c3a2ef2`

**Geprüfter Stand:** Worktree `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108`, Basis `main` (`76740d2`), End-`HEAD` `c3a2ef286c45b6f76d538bac24f26f21f439eda6` (`fix(artwork): preserve broadcaster and cover staged IDs across scene_offset rotations`).

---

## Findings

Keine (`0` `[kritisch]`, `0` `[wichtig]`, `0` `[kosmetisch]`).

---

## Detailprüfung der Änderungen in Commit `c3a2ef2` & Wechselwirkungen

1. **Zweistufiges `_DOKU_ARTWORK_CACHE`-Keying (`gui/mw_metadata.py:5269-5406`):**
   - `cache_key = (project_real, mtime_ns, mid, norm_offset)` (`(str, int, str, int)`) und `base_key = ("base", project_real, mtime_ns, mid)` (`(str, str, int, str)`) besitzen strikt disjunkte Tupel-Domänen — Schlüsselkollisionen sind ausgeschlossen.
   - `mtime_ns` (inkl. `max(primary_mtime_ns, sidecar_mtime_ns)` bei Projektordnern) invalidiert bei Dateiänderungen sowohl `base_key` als auch `cache_key`.
   - Mit `_DOKU_ARTWORK_CACHE_MAX = 64` belegt eine vollständige 5-Offset-Rotation maximal `1 + 5 = 6` Slots.

2. **Lock-Hierarchie & Deadlock-Freiheit (`gui/mw_metadata.py:5232-5286`):**
   - Strikte partielle Ordnung ohne Zyklus: `_doku_cache_key_lock(cache_key)` → `_doku_cache_key_lock(base_key)` → Blatt-Locks (`_STAGED_ARTWORK_LOCK`, `_MEDIATHEK_ITEM_CACHE_LOCK`, `_FFMPEG_ARTWORK_SEMAPHORE`).
   - Parallele Kaltstart-Requests mit verschiedenem `scene_offset` serialisieren über `base_key` exakt einmal Schritt A/B und berechnen danach Schritt C/D konfliktfrei.

3. **LRU-/Eviction-Konsistenz gegenüber `_STAGED_ARTWORK_REGISTRY` (`gui/mw_metadata.py:5207-5222, 5352-5488`):**
   - `base_staged_ids` und `all_staged_ids` erfassen alle referenzierten Artefakte lückenlos; bei Verdrängung oder Ablauf baut `_doku_cache_get` sauber neu auf, und jeder Treffer auf `base_key` frischt über `get_staged_artwork_entry(sid)` alle Basis-Artefakte ans MRU-Ende auf.

4. **Mutationsfreiheit gecachter Strukturen (`gui/mw_metadata.py:5214-5227, 5410-5413`):**
   - `_doku_cache_put` und `_doku_cache_get` klonen jeweils per `_copy.deepcopy(...)`, ergänzt um defensive Listenkopien vor dem Anhängen von Szenen-Kandidaten.

5. **`attempted_groups >= 6` in Schritt A (`gui/mw_metadata.py:5309-5318`):**
   - Redundante Gruppen bereits gefüllter Seitenverhältnisse werden vor der Budget-Zählung übersprungen, während tatsächliche Abrufversuche hart auf maximal 6 Gruppen begrenzt bleiben.

6. **Testabdeckung (`tests/test_roadmap_108_e1_artwork.py:849-921`) & Zusammenspiel mit `hasOrphanedStagedSelection` (`gui/static/js/film_wizard.js:3294-3368`):**
   - `test_rueckkanal_stable_base_staged_ids_across_scene_offsets_and_ard_portrait_after_six_backdrops` sichert ARD-Porträt-Erreichbarkeit hinter 7 `16:9`-URLs sowie stabile Basis-`staged_id`s bei `0` Zusatz-HTTPs/`ffprobe`s/Basis-Dual-Postern ab.

7. **End-HEAD-Gesamtprüfung (`76740d2..c3a2ef2`):**
   - E1, E2, byte-genauer Huckepack-Eintrag in `VERLAUF.md`, `ROADMAP #108`/`#110` und 6-s-Polling-Stabilität sind konsistent und regressionsfrei.

---

## Restrisiken & Ungeprüfte Punkte

- Dieser Reviewer-Subagent arbeitet strikt Read-Only ohne Shell-Tool; die mechanische Ausführung von `pytest`, `npm run test:frontend` und `git status`/`git diff` gegen `HEAD` `c3a2ef2` liegt beim aufrufenden Host-Agenten.
- Der vereinbarte Sicherheits-Nachzug für manuelle Base64-Uploads (`decode_and_validate_uploaded_image <= 36 MP` in `mode: "upload"`) ist explizit in `ROADMAP.md` unter `#110` verankert.

VERDICT: APPROVE
ABNAHME: JA
