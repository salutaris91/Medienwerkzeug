# Interner Plan-Review Runde 1 (`ROADMAP #112` Stufe 1)

- **Reviewer:** Isolierter schreibgeschützter `research`-Subagent (`conversationId: 57d23361-d930-46e7-a1b0-91100715f91a`)
- **Datum:** `2026-12-10`
- **Worktree-Integrität (PRE == POST):** `HEAD = 5f714a7557ede0e83dd10ce9cdb2809cd8a060a6`, alle SHA-256-Prüfsummen vor/nach R1 identisch.
- **Urteil Runde 1:** `VERDICT: REVISE` (3 `[kritisch]`, 5 `[wichtig]`, 1 `[kosmetisch]`)

---

## Einwände aus Runde 1 (ungekürzt dokumentiert)

1. **`[kritisch]` Staffel-2+-Serienimport (`media_type == "tv"`) verliert `<set>`-Updates auf bestehenden Outbox- und NAS-`tvshow.nfo`-Dateien + Desynchronisation zum Reverse-Index `items[]`** (`gui/workers/processor.py:260–300, 1565, 2398–2406, 2458–2466` & `gui/mw_metadata.py:2608–2609`):
   - `show_metadata_nas_transfer` überspringt bestehende `dest_show_dir_nas/tvshow.nfo` ohne `<set>`-Patch; Inbox→Outbox verwirft `current_dir/tvshow.nfo`, wenn `dest_show_dir_outbox/tvshow.nfo` existiert; `tvmaze`/`fernsehserien` erzeugen bei Erstimport keine `tvshow.nfo`.
2. **`[kritisch]` CSRF-Schutz-Bypass durch `PATCH /api/collections/<collection_id>` bei aktivem Passwortschutz** (`briefing.md:69` vs. `gui/core/auth_middleware.py:66` & `gui/static/app.js:23`):
   - `auth_middleware.py:66` prüft CSRF nur für `('POST', 'PUT', 'DELETE')`. `PATCH` streichen und auf `PUT`/`POST`/`DELETE` beschränken.
3. **`[kritisch]` Harter Bruch schreibgeschützter Frontend-Regressionssuiten durch unbedingtes Mitsenden von `collections` + `collections_explicit: true` und etwaige Eager-Fetches auf `/api/collections`** (`tests/frontend/film_wizard.test.js:312, 389, 727, 787` & `tests/frontend/fsk_batch_dom.test.js:1945, 2034, 2148, 2193`):
   - `collections` + `collections_explicit: true` nur bei echter Auswahl bzw. tatsächlicher Änderung/Leerung mitsenden; `GET /api/collections` ausschließlich lazy bei Picker-/Dialog-/TMDb-Banner-Interaktion laden.
4. **`[wichtig]` Selbstschließende `<set />`-Tags in Bestands-NFOs** (`gui/core/nfo_mutation.py:160`):
   - Gepaartes `<set(?:\s[^>]*?)?(?<!/)>.*?</set\s*>` strikt von selbstschließenden `<set(?:\s[^>]*)?/>`-Tags trennen und beides in `E1-AK4` testen.
5. **`[wichtig]` Doppelzählung & Fehlalarme in `unpatched_paths` durch gleichzeitiges Speichern von Outbox- UND NAS-NFO-Pfad desselben Mediums in `items[]`**:
   - Nach erfolgreichem NAS-Transfer Outbox-Pfad in `items[]` auf den kanonischen NAS-Pfad promoten/ersetzen und nicht mehr existente transiente `outbox_dir`-Pfade beim Umbenennen/Löschen still bereinigen statt als `unpatched_paths` zu melden.
6. **`[wichtig]` Serien-Ansicht (`#context-series`) kennt bestehende NAS-/Outbox-`<set>`-Tags bei Staffel 2+ nicht (`/api/series/detect`) + falsche DOM-ID `#view-series`** (`gui/api/search_api.py:881–912`, `gui/static/index.html:744`):
   - `gui/api/search_api.py` in `E1` `Erlaubte Dateien` aufnehmen (`metadata_collections` in `handle_api_series_detect`), Vorbelegung in `app.js` ergänzen und `#view-series` auf `#context-series` korrigieren.
7. **`[wichtig]` NFO-Agent `mode === "season"`, Episoden-Abruf ohne `mappings` & Nicht-Wizard-/OFDb-Filmzweig** (`gui/static/app.js:17077–17081`, `gui/workers/processor.py:3031–3065, 3601–3610`, `gui/mw_metadata.py:1102`):
   - `#nfo-agent-collections-container` aktiv bei `movie` sowie `tvshow` in `mode === "series" | "full"` (ausgeblendet bei `episode` und `season`); `if mappings:` vor Episoden-Netzwerkabruf in `tool_nfo_agent`; `generate_ofdb_nfo` & alle Nicht-Wizard-Filmzweige inkl. `protected_movie_paths` abdecken.
8. **`[wichtig]` Globaler Fokusring `var(--accent)` verletzt in `theme-superfood-light` die `>= 3:1`-Kontrastschranke** (`gui/static/style.css:215–224, 5242–5271`):
   - Für `:focus-visible` auf allen neuen interaktiven Sammlungs- und Dialog-Controls explizit `var(--artwork-focus-ring, var(--primary))` vorschreiben.
9. **`[kosmetisch]` `ROADMAP.md`-Überschriften in `E2-AK5`, `[scout]`-UI-Dissens in `ADR-112-4` & FP1/FP2-Abgrenzung in `ALEX_ZUSAMMENFASSUNG.md`**:
   - Überschriften zeichengenau angleichen, `[scout]`-UI-Alternative in `ADR-112-4` ergänzen und die zwei Detailfestlegungen in `ALEX_ZUSAMMENFASSUNG.md` transparent als Teil der FP2-Freigabe benennen.
