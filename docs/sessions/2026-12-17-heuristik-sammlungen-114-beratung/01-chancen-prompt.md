# Kreativteam Chancen- & Produkt-Rückkanal (`ROADMAP #114` Heuristik-Stufe, nach Gate-A2 `APPROVED` von E1 & E2)

## 1. Modus & zu konsultierende Rollen

- **Modus:** `Modus: chancen` (rein beratender Chancen- & Produkt-Rückkanal nach Gate A2 — **keine** technische Code-Abnahme, **kein** `advocatus`, **kein** `ABNAHME: JA/NEIN`, und **niemals** `rechercheur` oder `repo-operator` aufrufen!).
- **Pflicht-Konsultation:** Konsultiere genau diese drei schreibgeschützten Rollen und übergib jeder Rolle das vollständige Faktenpaket aus Abschnitt 2:
  1. `scout`
  2. `produktberater`
  3. `grafiker`

---

## 2. Kontext & verifizierte Diff-Fakten des gebauten Standes

**WICHTIG (Strikte Pfad-Regel):** Arbeite ausschließlich innerhalb dieses Projekt-Worktrees:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114`
Greife niemals auf Pfade außerhalb dieses Worktrees zu und ignoriere gitignorierte Dateien (`STAND.md`, `graphify-out/`).

### A. Abgenommener Plan (`status: approved`)
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/briefing.md`

### B. Gebaute & durch Gate A2 (`gpt-6`) in E1 + E2 abgenommene Dateien (`origin/main..HEAD`, `725/725` Backend-Tests + `399/399` Frontend-Tests grün)

1. **Backend (`E1`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/core/collection_matcher.py` (279 Zeilen: NFKC-/Bindestrich-Normalisierung, 36 kuratierte DE↔EN-Themen inkl. `TAG_DE_HINTS` & Tippfehler-Aliase, Sendeplatz-Präfix-Splitter `split_showcase_prefix` / `split_showcase_for_project`, deterministische 4-Stufen-Engine `evaluate_collection_matches` ohne Tag-Sperrlisten, Kaltstart-Vorschlagsgeber `suggest_rules_for_collection` inkl. Lock-freier NFO-Extraktion `include_items=True` für max. 15 NFOs à `<= 2 MiB`).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/core/collections.py` (persistente Felder `match_tags`, `match_terms`, `media_types`, `exclude_genres`, `rules_configured`, atomare `add_match_tag` / `add_match_term`, `emby_meta_changed`-Flag).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/mw_metadata.py` (`append_to_response=...,keywords,translations` für TMDb Film/TV, TVDB v4 `tags`, KiKA-`Jetzt streamen!`-Bereinigung + `showcase_prefix`, `search_tmdb_keywords`).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/api/project_api.py` (Sendeplatz-Präfix-Abtrennung in `/api/scan-project` & `/api/inbox/analyze` → `detected_collection_prefix` + bereinigter Werktitel).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/api/search_api.py` (`collection_suggestions` direkt in `/api/metadata/fetch` eingebettet).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/api/system_api.py` & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/core/auth_middleware.py` & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/API.md` (`POST /api/collections/match`, `POST /api/collections/suggest-rules`, `GET /api/collections/keywords/search`, Cross-Site-Herkunftsschutz).
2. **Frontend & Styling (`E2`, synchrones Cache-Busting `?v=149`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/static/js/nfo_editor.js` (`setMatchContext` mit bis zu 3 Schnell-Chips für Stufe 1 & 2 + Sublabel + Button `Schlagwörter & Zuordnung (N)…`, natives `<dialog id="collections-keywords-dialog">` mit allen 4 Stufen unzensiert + 1-Klick-Zuordnung `add_match_tag` an bestehende Sammlung oder `+ Neue Sammlung…`, sowie `<details class="mw-collections-rules-panel">` mit anklickbaren Tag-/Begleitwort-Pillen, Live-TMDb-Keyword-Suche und *„Aus enthaltenen Titeln vorschlagen“* in `#collections-new-dialog` und `#collections-manage-dialog`).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/static/js/film_wizard.js` & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/static/app.js` (Verdrahtung über alle 4 Einstiege: Film-Assistent Schritt 2, Doku-Assistent Schritt 2, Serien-Ansicht `#context-series`, NFO-Agent `#modal-nfo-agent`, inkl. `detected_collection_prefix`-Durchstich).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/static/index.html`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/gui/static/style.css` (alle 5 Themes WCAG AA `>= 4,5:1`) & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/ROADMAP.md` (`#114` Heuristik-Stufe erledigt, KI später; `#118` Emby-Start-Sync).

---

## 3. Ergebnisformat & strikte Grenzen

1. **Ungekürzte Einzelbeiträge speichern** (mit Präfix `rueckkanal-`, damit die `beratung`-Dateien erhalten bleiben!):
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/rueckkanal-scout.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/rueckkanal-produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/rueckkanal-grafiker.md`
2. **Beratenden Rückkanal speichern unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-heuristik-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/rueckkanal.md`
   - Gliedere `rueckkanal.md` **strikt** in genau diese drei Abschnitte (Aussagen immer klar `[scout]`, `[produktberater]`, `[grafiker]` zuordnen; **niemals** `ABNAHME: JA/NEIN` schreiben!):
     - `## 1. Stolpersteine für Alltag & Handtest (falls aufgefallen)` (echte Bedien-, Nutzerfluss- oder Design-Brüche am gebauten Code in `nfo_editor.js` / `film_wizard.js` / `app.js` / `style.css` / `collection_matcher.py`; sonst `Keine aufgefallen.`)
     - `## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)` (1–3 naheliegende Verbesserungen)
     - `## 3. Spätere Ausbaustufen (ROADMAP-Ideen)` (kreative Anschlussideen als optionaler Vorschlag für Alex, inkl. Brücke zur späteren KI-Stufe und `#118`)
3. **Grenzen:** Keine Codeänderungen, keine Edits an `ROADMAP.md` oder Code-Dateien — schreibe ausschließlich die oben genannten vier `rueckkanal*.md`-Dateien unter `docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/`.
