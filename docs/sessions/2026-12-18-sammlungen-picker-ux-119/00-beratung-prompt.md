# Kreativteam-Kurzberatung (`ROADMAP #119` / Option 3): Bedienbarkeit & Alltagssprache-Terminologie für Sammlungs-Picker, Regel-Editor & 1-Klick-Schlagwort-Querschnitt

## 1. Modus & zu konsultierende Rollen

- **Modus:** `Modus: beratung` (fokussierte UX- & Terminologie-Kurzberatung mit Rohoutputs + `synthese.md`; **kein** technisches `briefing.md` schreiben, **keine** `Erlaubte Dateien` raten, und **niemals** `rechercheur` oder `repo-operator` aufrufen!).
- **Pflicht-Konsultation:** Konsultiere genau diese drei schreibgeschützten Rollen und übergib jeder Rolle das vollständige Faktenpaket aus Abschnitt 2 & 3 (inkl. Pfad zu `marktrecherche.md`), damit kein Subagent das Repository flächig neu absucht:
  1. `produktberater` (Alltagssprache-Terminologie, Kuratierungs-Ergonomie, Schutz vor Sammlungs-Wildwuchs)
  2. `grafiker` (Layout der Picker-Kopfzeile, `▾`-Combobox-Affordance, visuelle Unterscheidung zwischen Sammlungs-Chips & Schlagwort-Impulsen, Inline-Film-Querschnitt in allen 5 Themes)
  3. `advocatus` (Edge-Cases, TMDb-Rate-Limit-/Cache-/XSS-/A11y-Risiken, Rückwärtskompatibilität bestehender `#111`–`#114`-Tests)

---

## 2. Auftrag & bereits getroffene Scope-Entscheidung von Alex (in seinen Worten)

Alex hat den Funktionsumfang (**Option 3**) bereits freigegeben und bittet vor dem technischen Bauplan gezielt um eine **kurze Kreativteam-Beratung zu guter Bedienbarkeit und verständlicher Terminologie**:

> **Alex (2026-12-18, Freigabe Option 3):** „ja go Option 3, bitte kurze kreativteamberatung im Hinblick auf gute Bedienbarkeit und Terminologie und dann gerne ab ins briefing mit internem review“

> **Alex' vorangegangene Live-Beobachtungen vom 17.12.2026:**
> - Zum Sammlungs-Block in Schritt 2 (*Stop! That! Train!*): *„Unten muss man immer erst draufklicken, damit sich das irgendwie öffnet. Man sieht sozusagen bei dem Sammlungsteil nicht sofort, was man da so machen kann.“*
> - Zum Regel-Editor (*Adrenalin & Wahnsinn*): *„Warum werden da keine weiteren sachnahen Vorschläge gemacht? Vielleicht wäre es auch gut, wenn man eine TMDb-Übersicht aller Schlagwörter öffnen kann oder auch eine schnelle Google-Suche + Hinweis, dass hier nur auf Englisch am besten ist; ich dachte, dass man quasi wenn man einen hat auch verwandte Begriffe vorgeschlagen werden.“*
> - Zum Schlagwort-Blindflug (*Train to Busan* → `pandemic`): *„Man kann das gar nicht so prüfen, also braucht man ggf. einen Knopf, wo man als Übersicht dann mögliche weitere Filme sieht, so etwas wie einen Querschnitt.“*

**WICHTIG:** Der Scope (**Option 3**) ist durch Alex bereits entschieden — stellt also **keine** Grundsatzfrage mehr, *ob* Option 3 gebaut wird, sondern schärft **Bedienbarkeit, Mikro-Texte/Terminologie, Interaktionsdetails und technische Watch-outs** so präzise, dass im Idealfall unter `(a) Richtungs- & Entscheidungsfragen an Alex` keine künstlichen Rückfragen entstehen (nur falls ein echter, nicht naheliegend lösbarer Produktkonflikt auftaucht!).

---

## 3. Verifiziertes Faktenpaket (Markt/UX + exakte Code-Stellen im Worktree)

**Strikte Pfad-Regel:** Arbeite ausschließlich innerhalb dieses Projekt-Worktrees:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119`
Greife niemals auf Pfade außerhalb dieses Worktrees zu (`external_directory` würde im Headless-Lauf zu `AUTO_REJECT` führen).

### A. Markt- & UX-Dossier (Pflichtlektüre für alle 3 Rollen)
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/docs/sessions/2026-12-18-sammlungen-picker-ux-119/marktrecherche.md`

### B. Verifizierte Code-Stellen im Worktree
1. **Sammlungs-Picker, 4-Stufen-Schlagwort-Dialog, Regel-Editor & Genre-Deduplizierung:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/gui/static/js/nfo_editor.js`:
     - `Z. 110–128`: `parseGenresInput(rawValue)` — nutzt aktuell `cleaned.toLowerCase()` ohne Bindestrich-Faltung (`Science Fiction` vs. `Science-Fiction`).
     - `Z. 1507–1638`: `createCollectionRulesEditor(doc, opts)` — `<details class="mw-collections-rules-panel">` mit Summary *„Automatische Vorschlags-Tags & Begleitworte“*, Untertiteln *„Schlagwörter (Stufe 1 — TMDb / TVDB):“* und *„Deutsche Begleitworte (Stufe 2 — Titel & Handlung):“*, Suchfeld `#${pre}-kw-search`, Buttons `+ Schlagwort` / `+ Begleitwort`.
     - `Z. 2526–2687`: `ensureCollectionsKeywordsDialogDom` & `openCollectionsKeywordsDialog` (`<dialog id="collections-keywords-dialog">` mit den 4 Stufen + `Sammlung zuordnen…` und `+ Neue Sammlung…`).
     - `Z. 2689–2995`: `renderCollectionsPicker` — rendert aktuell `mw-collections-header` (`label` + `Sammlungen verwalten…`), darunter `suggestionsRow` (bis zu 3 Chips aus Stufe 1/2 + rechts `Schlagwörter & Zuordnung (N)…`, wodurch die zwei Sekundär-Buttons übereinander rechts stehen!), darunter `chipsList` und `mw-collections-combobox-wrap` (`input.mw-collections-input` ohne `▾`-Chevron + `listbox`).
2. **Styling & 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/gui/static/style.css` (`Z. 5363–5520` & `Z. 5906–5942`): CSS-Regeln für Picker, Dialoge, Chips und Pillen (Wichtig: kein `in oklch` und kein `color-mix(...)`, da die 5-Theme-Kontrasttests in `tests/frontend/roadmap_112_collections.test.js` und `roadmap_113_emby_collections.test.js` alle Hex-/RGB-Farben statisch parsen und `>= 4,5:1` prüfen!).
3. **Heuristik-Engine & REST-Endpunkte:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/gui/core/collection_matcher.py`:
     - `Z. 33–34`: `disaster` (ohne `disaster movie`) und `dystopia;dystopie|apokalypse|endzeit;...` (vermischt Dystopie & Apokalypse).
     - `Z. 216–263`: `suggest_rules_for_collection(name, ..., collection_id, include_items)` — wertet bisher nur `name` aus (nicht `description` und keine Geschwister-Tags aus `THEME_CATALOG` anhand bereits gewählter `selected_tags`, und fügt `cname` ungeprüft als Einzel-Begleitwort hinzu, selbst wenn `cname` wie `"Adrenalin & Wahnsinn"` Sonderzeichen/`&`/mehrere Wörter enthält).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/gui/api/system_api.py` (`Z. 1252–1295`): `POST /api/collections/suggest-rules` & `GET /api/collections/keywords/search`.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/gui/mw_metadata.py` (`Z. 2062–2078`): `search_tmdb_keywords(query, limit=15)`.
4. **Bestehende Test-Verträge (dürfen nicht brechen):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/tests/frontend/roadmap_112_collections.test.js` (`!u.includes('/api/collections')` beim bloßen Öffnen der 4 Einstiege! Kein automatischer Netzwerk-Request ohne Nutzerklick!).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/tests/frontend/roadmap_114_collection_heuristics.test.js` (bestehende IDs/Klassen wie `${idPrefix}-collections-manage-btn`, `${idPrefix}-collections-keywords-btn`, `mw-collection-suggest-chip`, `#collections-keywords-dialog`).

---

## 4. Konkrete Beratungsfragen zu Bedienbarkeit & Terminologie

1. **Terminologie & Beschriftungen in klarer deutscher Alltagssprache (ohne Technik-Jargon wie „Stufe 1 / Stufe 2 / Tier / Querschnitt-Endpoint“):**
   - **Kopfzeile & Eingabefeld des Sammlungs-Blocks:** Wie beschriften und gruppieren wir `Sammlungen`, die zwei Aktions-Buttons (`Schlagwörter & Zuordnung (N)…` + `Sammlungen verwalten…`) und den Platzhalter + `▾`-Aufklapp-Button am Eingabefeld so, dass sofort ohne Klick klar ist: *„Hier kann ich vorhandene Sammlungen aufklappen, tippen oder neue anlegen“*?
   - **Wenn Stufe 1 & 2 leer sind, aber Stufe-3-Kern-Schlagwörter vorliegen (wie bei *Stop! That! Train!* mit `train · Zug`):** Wie nennen und gestalten wir die max. 2–3 Einstiegs-Chips, damit der Nutzer sie **nicht** mit einer bereits fertigen Sammlung verwechselt (und kein Wildwuchs durch versehentliches 1-Klick-Anlegen einer Sammlung namens `"train"` entsteht), sondern mit einem Klick genau dieses Schlagwort im Zuordnungs-Fenster einer bestehenden oder neuen Sammlung zuordnen kann?
   - **Der neue „Film-Querschnitt“-Knopf an jedem Schlagwort:** Welches kurze, selbsterklärende deutsche Wort auf dem Button und über der aufgeklappten Filmliste versteht Alex am besten — z. B. **`Beispiel-Filme ▾`** (*„Bekannte Filme mit diesem Schlagwort bei TMDb:“*) vs. **`Querschnitt ▾`** vs. **`Filme zeigen ▾`**? Und was steht dort, wenn ein obskures Schlagwort 0 Filme oder keinen TMDb-Key hat?
   - **Terminologie im Regel-Editor (`createCollectionRulesEditor`):** Aktuell steht dort noch intern klingender Text wie *„Schlagwörter (Stufe 1 — TMDb / TVDB):“* und *„Deutsche Begleitworte (Stufe 2 — Titel & Handlung):“*. Wie formulieren wir diese Labels, den neuen **Englisch-/Komma-/Live-Such-Hinweis** und die zwei **1-Klick-Recherche-Links** (TMDb & Google) so knapp und einladend, dass der Dialog nicht überladen wirkt?

2. **Visuelle Hierarchie & Tastatur-/Screenreader-Ergonomie (`grafiker`):**
   - Wie ordnen wir Header-Buttons, Vorschlagszeile, ausgewählte Sammlungs-Chips und das `▾`-Combobox-Feld räumlich ruhig an (inkl. schmaler Viewports)?
   - Wie heben sich **direkte Sammlungs-Treffer** (`+ Zombies · Tag: zombie`) optisch klar von **unzugeordneten Themen-Impulsen** (bei leeren Stufen 1/2) ab, unter Einhaltung von `>= 4,5:1` Kontrast in allen 5 Themes ohne `color-mix`/`oklch`?
   - Wie fügt sich die aufgeklappte `Beispiel-Filme`-Zeile ruhig in `#collections-keywords-dialog` **und** in die Suchtreffer des Regel-Editors ein, ohne Layout-Springen oder Doppel-Scrollbalken?

3. **Sicherheit, Rate-Limits, Caching & Test-Kompatibilität (`advocatus`):**
   - Welche Sicherheits- und Robustheits-Leitplanken braucht der neue Lese-Endpunkt für den Schlagwort-Film-Querschnitt (z. B. `GET /api/collections/keywords/preview?tag=...`: Rate-Limiting, Input-Validierung, exakter Keyword-Match vs. Substring-Falle bei `/3/search/keyword`, TV-/Film-Abdeckung, kleiner Thread-sicherer In-Memory-TTL-Cache, `api_key`-Sanitizing, XSS-freies `textContent`-Rendering)?
   - Welche bestehenden Tests/Selektoren in `roadmap_112_collections.test.js` und `roadmap_114_collection_heuristics.test.js` könnten brechen, wenn der `Schlagwörter & Zuordnung (N)…`-Button von `suggestionsRow` in den Header umzieht oder wenn bei leeren Stufen 1/2 Stufe-3-Chips gerendert werden?

---

## 5. Ergebnisformat & strikte Grenzen

1. **Ungekürzte Einzelgutachten speichern:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/docs/sessions/2026-12-18-sammlungen-picker-ux-119/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/docs/sessions/2026-12-18-sammlungen-picker-ux-119/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/docs/sessions/2026-12-18-sammlungen-picker-ux-119/advocatus.md`
2. **Synthese speichern:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119/docs/sessions/2026-12-18-sammlungen-picker-ux-119/synthese.md`
   - Pflichtbestandteile:
     1. Kernthesen je Rolle (`[produktberater]`, `[grafiker]`, `[advocatus]`)
     2. Konsens zu Terminologie (exakte deutsche UI-Texte!), Layout & Interaktion
     3. Dokumentierter Dissens & verworfene Alternativen
     4. `## Offene Fragen & Prüfhinweise für den Bauplan` — getrennt in `(a) Richtungs- & Entscheidungsfragen an Alex` (nur falls ein echter Produkt-Blocker besteht, sonst explizit `Keine offenen Richtungsfragen an Alex — Scope Option 3 ist entschieden.`) und `(b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code`
     5. Quellen, Referenzen & Lizenzen
     6. Executive Recommendation für den Bauplan
3. **Grenzen:** Keine Codeänderungen, keine Edits außerhalb von `docs/sessions/2026-12-18-sammlungen-picker-ux-119/*.md`, niemals Pfade außerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-sammlungen-picker-ux-119` lesen oder referenzieren.
