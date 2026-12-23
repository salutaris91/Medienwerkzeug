# Unabhängiges Review — Staffel-Wechsel im Reiter `Staffel-Poster (2:3)` (`928ba5a..a501390`)

Geprüfter Worktree: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93`
Branch / Ziel-Commit: `feat/serien-assistent-93`, `HEAD = a5013908f93860c068a770872f1e2cd3d70b8a1b`

### Findings

Keine kritischen, wichtigen oder kosmetischen Mängel gefunden.

### Eigenständige Verifikation

1. **Staffel-Erkennung, Umschalt-Pills & Standard-Fokus (`gui/static/js/series_wizard.js:506-557, 828-868, 1576, 1614-1621`)**
   - `parseExistingSeasonLabel` (`gui/static/js/series_wizard.js:506-513`) spiegelt die Backend-Erkennung aus `gui/api/search_api.py:926-934` exakt (`Specials` → `0`, reine Ziffern `/^\d+$/`, verankertes `/^(?:staffel|season)\s*(\d+)$/i`) und verwirft Nicht-Staffel-Unterordner wie `Extras 5` oder `Behind the Scenes` zuverlässig (`null`).
   - `getExistingNasSeasonSet` (`gui/static/js/series_wizard.js:515-525`) vereint erkannte NAS-Staffelordner (`existingSeasons`) und vorhandene NAS-Staffelposter (`existingArtwork.season_posters`), sodass auch Root-basierte Emby-/Jellyfin-Staffelposter ohne gelisteten Staffelordner als `(auf NAS)` erkannt werden.
   - `getSelectableArtSeasons` (`gui/static/js/series_wizard.js:537-549`) ergänzt vorangehende Staffeln `1..s-1` ausschließlich für `2 <= s <= 25` (kein Aufblähen bei Jahresstaffeln wie `2024`). Nicht auf dem NAS vorhandene Vorstaffeln erhalten ehrlich das Label `Staffel 1` ohne falsches `(auf NAS)` (`gui/static/js/series_wizard.js:848-852`).
   - `ensureActiveArtSeason` (`gui/static/js/series_wizard.js:551-557`) öffnet dank Nullish Coalescing (`mapped[0] ?? selectable[0] ?? 1`) standardmäßig auf der aktuell importierten Staffel (z. B. `Staffel 2 (aktuell)` beim S02-Import und `0` bei Specials ohne Falsy-`0`-Bug), hält einen bewussten Pill-Klick über `state.userPickedArtSeason = true` stabil und setzt ihn bei `resetArtworkState` (`:580`), globalem `invalidateEpisodeThumb()` (`:588`) sowie `#mw-sw-season-input`-Wechsel (`:1576`) sauber zurück.
   - Bei echten Multi-Season-Läufen (z. B. S01 + S02 im selben Lauf) ist `hasCompareSeasons === false` (`:835`), sodass die bisherigen Labels `Staffel 1` / `Staffel 2` ohne Regression erhalten bleiben.

2. **Bestandsschutz beim reinen Anschauen (`gui/static/js/series_wizard.js:491, 493-504, 635-653`)**
   - Hat die angeschaute Vergleichsstaffel bereits ein NAS-Poster (`hasEx === true`), steht sie über `syncExistingArtworkDefaults` / `defaultSeasonPosterSel` auf `{ mode: "keep" }` und zeigt die Live-NAS-Kachel (`✓ Aktuell auf NAS`) samt Hinweis `Vergleich / Bestand … bleibt unverändert, solange du kein Bild wählst` (`:858-862, :871-872`).
   - Hat eine angeschaute Vergleichsstaffel noch **kein** NAS-Poster (`!mappedSet.has(sNum) && !hasEx`), liefert `defaultSeasonPosterSel` `{ mode: "none" }` und `buildArtworkOverrides` überspringt sie ohne explizite Bildwahl via `if (!mappedSet.has(sNum) && !hasEx && !isExplicit) continue;` (`:647`). Dadurch wird weder ein ungewollter `"auto"`-Download für unbeteiligte Staffeln noch ein Phantom-Eintrag in der Schritt-5-Diff-Karte ausgelöst (selbst nach Klick auf „Kein neues Bild laden“ oder Abwahl eines Uploads).

3. **Ende-zu-Ende-Zusammenspiel beim optionalen Mit-Anpassen (`gui/api/queue_api.py:763-772`, `gui/mw_metadata.py:1731-1750, 2002-2072`, `gui/workers/processor.py:587-632, 3001-3055`)**
   - Wählt man auf einer Vergleichsstaffel aktiv ein passendes Bild (`"url" | "upload" | "staged"`), wechselt der Hinweis auf `(wird mit angepasst)` (`gui/static/js/series_wizard.js:859-860`), `invalidatePreviewPrefetch()` verwirft veraltete Vorschauen (`:1656, :1701`), und `buildArtworkOverrides` serialisiert den Override in `artwork_overrides.season_posters[sKey]`.
   - `handle_api_preview_process` (`gui/api/queue_api.py:764-772`), `apply_season_poster_overrides` (`gui/mw_metadata.py:2026-2072`) und `show_metadata_nas_transfer` (`gui/workers/processor.py:588-632`) bilden jeweils die Vereinigungsmenge aus `mapped_seasons` und `season_posters`-Keys, schreiben das gewählte Staffelposter medienserver-spezifisch (inkl. Auflösung bestehender NAS-Staffelordner bei Plex via `resolve_season_poster_relpath`) und bereinigen konkurrierende Altdateien exakt dieser Staffel über `_cleanup_competing_season_posters`.

4. **Invarianten, Sicherheit & Tests (`gui/static/js/series_wizard.js`, `tests/frontend/series_wizard_e4_polish.test.js:264-326`)**
   - `0×` Inline-`style=` in `gui/static/js/series_wizard.js`; alle dynamischen Texte/Attribute in `buildRoleArtworkParts` laufen durch `escapeHTML(...)` (`:854, :857, :870, :874, :882`); `role="group" aria-label="Staffel wählen"` und `aria-pressed="true"|"false"` sind vollständig gesetzt; benannte Modul-Exporte (`:1742`) sind unverändert.
   - Der neue Regressionstest in `tests/frontend/series_wizard_e4_polish.test.js:264-326` prüft den reinen Staffel-2-Import mit `existing_seasons: ['Staffel 1', 'Extras 5']`, Startfokus auf `Staffel 2 (aktuell)`, Ignorieren von `Extras 5`, Live-NAS-Vorschau + Bestandsschutz (`'1': { mode: 'keep' }`) beim Anschauen von Staffel 1 sowie optionales Mit-Anpassen (`'1': { mode: 'url', ... }`).

### Restrisiken & ungeprüfte Punkte

- Da dieser Review-Subagent rein lesend ohne Shell-/Exec-Tool läuft, müssen `git diff 928ba5a..a501390` (1-Datei-Produktionsscope + Testdatei, Worktree-Sauberkeit) sowie die reale Testausführung (`npm run test:frontend`, `pytest`) mechanisch durch den Host-Agenten belegt sein.
- Lokaler Browser-Cache beim Handtest: Da der Cache-Buster im Rahmen des 1-Datei-Direkt-Nachschliffs unverändert auf `?v=159` bleibt (`gui/static/js/nfo_ui.js:76`), sollte beim lokalen Nachtesten im selben Browser-Tab ggf. einmal hart neu geladen werden (`Cmd+Shift+R`), falls der Browser `series_wizard.js?v=159` aus dem vorherigen Handtest gecacht hat (für das NAS-Deployment gegenüber `main` mit `v=156` greift `v=159` ohnehin frisch).

VERDICT: APPROVE
