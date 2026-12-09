# Round-2-Rückkanal-Review (`produktberater`) — `ROADMAP #108` auf `HEAD` `c3a2ef2`

**Keine offenen Findings (`[kritisch]`: 0, `[wichtig]`: 0, `[kosmetisch]`: 0).** Beide Befunde aus Runde 1 sind in Commit `c3a2ef2` sauber und ursächlich behoben; neue Wechselwirkungs-Lücken zwischen E1 und E2 sind nicht entstanden.

---

## 1. Nachprüfung der Round-1-Nachbesserungen (`c3a2ef2`)

1. **Finding 1 `[wichtig]` (Stabile `staged_id`s für Sender-/Cover-Kandidaten über `scene_offset 0..4`) — restlos gelöst:**
   - In `gui/mw_metadata.py:5281-5415` kapselt `resolve_doku_artwork_candidates` das `scene_offset`-unabhängige Basis-Paket unter `base_key = ("base", project_real, mtime_ns, mid)` (Sender-Abruf Schritt A, lokale Sidecars + `ffprobe` + `attached_pic` Schritt B sowie die veredelten Dual-Poster `Poster-Karte` + `Ausschnitt` der Sender-/Coverbilder).
   - **Wechselwirkung mit E2 (`gui/static/js/film_wizard.js:3295-3315`):** Da `base_posters` und `cover_backdrops` beim Rotieren über `↻ Andere Szenen` (`scene_offset 0..4`) exakt dieselben `staged_id`s behalten, erkennt `availableStagedIds.has(...)` im Frontend bestehende explizite Nutzer-Auswahlen (z. B. `Ausschnitt · Sender` als Poster oder `Sender · 1920×1080` als Hintergrundbild) zuverlässig als weiterhin gültig und verwirft nur tatsächlich rotierte alte `video_scene`-/`poster_*_scene`-IDs. Bleibt die Auswahl hingegen unberührt (`explicit === false`), zieht `✓ 2` bei `↻ Andere Szenen` weiterhin bequem auf die erste Szene des neuen Offsets nach.
   - **Cache-, LRU- & Concurrency-Sicherheit (`gui/mw_metadata.py:5207-5253`):** Die Lock-Hierarchie `cache_key` → `base_key` → `_STAGED_ARTWORK_LOCK` ist zyklenfrei; `_doku_cache_put` und `_doku_cache_get` arbeiten mit `copy.deepcopy` (keine zustandsübergreifende Mutation); `_doku_cache_get(base_key)` validiert alle `base_staged_ids` via `get_staged_artwork_entry(sid)`, wodurch bei jedem Szenen-Wechsel zugleich deren LRU-Position in `_STAGED_ARTWORK_REGISTRY` aufgefrischt wird (und bei tatsächlicher Eviction/Ablauf sauber neu berechnet würde). Zudem spart ein Klick auf `↻ Andere Szenen` sämtliche erneuten HTTP-Senderabrufe, `ffprobe`-Läufe und `gblur`-Dual-Poster-Renders für Sender/Cover ein.

2. **Finding 2 `[kosmetisch]` (`attempted_groups < 6` nach `hint`-Skip) — restlos gelöst:**
   - In `gui/mw_metadata.py:5309-5318` werden Gruppen mit bereits erfülltem `poster`- bzw. `backdrop`-Hint vor der Budget-Zählung übersprungen; `attempted_groups` begrenzt weiterhin hart auf maximal 6 tatsächlich angefragte Kandidatengruppen, erreicht aber nachgelagerte ARD-`2x3`-Porträtbilder auch dann, wenn im JSON-LD ≥ 6 `16:9`-Bilder vorangehen.

3. **Regressionstest (`tests/test_roadmap_108_e1_artwork.py:849-921`):**
   - `test_rueckkanal_stable_base_staged_ids_across_scene_offsets_and_ard_portrait_after_six_backdrops` deckt beide Korrekturen deterministisch, offline und ohne `ffmpeg`-Binary im Temp-Verzeichnis ab.

---

## 2. Gesamtabgleich E1, E2, E1↔E2-Vertrag & Roadmap

- **E1 (`E1-AK1..E1-AK6`):** Vollständig erfüllt (`mode: "staged"`, `GET /api/artwork/staged/<id>`, Socket-IP-Pinning + `_DeadlineGuard` `<= 3 s`, Header-Dimensionsparser `<= 36 MP` mit EXIF-Skip, `ffmpeg`-Re-Encode unter `BoundedSemaphore(2)`, CDN-Upgrader, Pfad-/Symlink-/Sample-Confinement, Dual-Poster `y=404` + `Ausschnitt`, `API.md`).
- **E2 (`E2-AK1..E2-AK5`):** Vollständig erfüllt (automatische 2-Bilder-Hintergrund-Vorauswahl `✓ 1` + `✓ 2`, `↻ Andere Szenen`, `↺ Sender & Video`, kontextsensitive TMDb-Attribution, `AbortController`, 1:1-DOM-Parität, CLS-freier `2px`-Auswahlring & 5-Theme-WCAG-AA-Kontraste, `?v=144`, `ROADMAP #108` erledigt & `#110` neu inkl. `<= 36 MP` Upload-Dimensions-Nachzug).

---

## 3. Restrisiken & ungeprüfte Punkte

- In dieser strikt Read-Only-Subagenten-Umgebung ohne Shell-Werkzeug wurden Backend- und Frontend-Tests statisch gegen den Produktivcode geprüft (mechanischer Testlauf-Nachweis erfolgt durch den Host-/CI-Lauf).
- Live-Sender-CDN-Upgrades hängen im echten Betrieb von den beim jeweiligen Sender hinterlegten Auflösungs-Varianten ab und fallen bei HTTP `404` still auf die Original-URL bzw. lokale `ffmpeg`-Video-Szenen zurück.

VERDICT: APPROVE
ABNAHME: JA
