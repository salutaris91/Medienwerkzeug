# Rohoutput — advocatus

> Kreativteam-Lauf `beratung`, ROADMAP #119 Option 3, 2026-12-18. Ungekürzter Rohoutput des Subagenten `advocatus` (Task ses_d7762ed7fffedKRgE2YXNGSWdU). Kontext: verifiziertes Faktenpaket + `marktrecherche.md` im selben Ordner. Der Agent hat die risikokritischen Stellen punktuell am echten Code gegengeprüft.

---

# Risikogutachten (advocatus) — ROADMAP #119 Option 3, Sammlungs-Picker-UX

Methodischer Hinweis vorab: Ich habe die risikokritischen Stellen punktuell am echten Code gegengeprüft (`collection_matcher.py` Z.24–79 & Z.216–263, `system_api.py` Z.20–31 & Z.1252–1293, `mw_metadata.py` Z.2052–2077, `nfo_editor.js` Z.110–139, Z.1507–1638, Z.2562–2999). Wo ich eine Frage nicht abschließend beantworten kann, markiere ich sie explizit als Prüfauftrag statt zu raten.

---

## Frage 1 — Neuer Lese-Endpunkt „Beispiel-Filme"

**Rate-Limit-Klasse & Höhe** `[wichtig]`. Der Endpunkt ist kein reiner `/search/keyword`-Aufruf (wie die 30/min-Präzedenz `KEYWORD_SEARCH`), sondern eine Zwei-Schritt-Kette: erst exakter Keyword-Lookup (ggf. `/3/search/keyword`), dann `/3/discover/movie?with_keywords={id}`. Er ähnelt damit strukturell `SUGGEST_ITEMS` (10/min, `_suggest_items_rate_limit_hits`/`_suggest_items_rate_limit_lock`, `system_api.py` Z.21, Z.1259), das pro Request seriell mehrere TMDb-Calls absetzt. Empfehlung: **eigener Bucket + eigener `threading.Lock`, Höhe 10/min**, nicht an die 30/min-Schiene hängen. Zusätzlich `limit`-Cap: der Endpunkt liefert 6–8 Filme; jede Paging-/`limit`-Erweiterung auf 1–8 hart kappen und Werte >8 auf 8 beschneiden, sonst Missbrauchsvektor. Die genaue Zahl (10 vs. 8 vs. 30) ist eine echte Kosten-/UX-Abwägung → **vorher mit Alex klären** (siehe Frage 9).

**Tag-Validierung** `[wichtig]`. Der `tag`-Parameter kommt zwar aus der eigenen Heuristik (`tier3_core_tags`), ist aber letztlich aus TMDb/Fremdquellen abgeleitet und darf nie ungeprüft in eine TMDb-URL. Fordere: `_NAME_CONTROL_RE`-Prüfung gegen Steuerzeichen (Präzedenz `system_api.py` Z.1280), Längen-Cap (realistisch 80 Zeichen wie Z.1280, Tags sind kürzer), Leer-String → 200 mit leerer Liste (analog Z.1282–1283). Unicode ausdrücklich zulassen (Tags wie „Künstliche Intelligenz"). Kein `.strip()`-Verlust von legitimen Binnen-Leerzeichen.

**Exakter Match vs. Substring-Falle** `[kritisch]`. `search_tmdb_keywords` (`mw_metadata.py` Z.2062–2077) ist **fuzzy** und liefert `results` als ungeordnete Kandidatenliste; für `discover` braucht es die **exakte keyword-id**. Der Endpunkt darf niemals den ersten Treffer oder einen Substring-Treffer nehmen („pandemic" vs. „pandemics", „train" vs. „training"). Pflicht: alle Kandidaten auf `name.casefold() == tag.casefold()` prüfen; bei **genau einem** Treffer dessen `id` nutzen; bei **mehreren** casefold-exakten Kandidaten deterministisch (niedrigste `id`) oder — besser — abbrechen und leere Liste + Hinweis liefern; bei **0** Kandidaten leere Liste. Der Endpunkt muss also drei klar getrennte Antwortzustände haben: `{found: true, movies:[…]}` / `{found: false, reason: "no_exact_match"}` / Fehler. Ein impliziter „first result"-Pfad ist ein stiller Qualitätsfehler (falsche Filme angezeigt, User merkt es nicht).

**movie-vs-tv-Abdeckung** `[kritisch → klären]`. `discover` trennt `media_type` (movie vs. tv); das Schlagwort gilt aber beiden (Faktenpaket). Der Scope sagt „Beispiel-Filme", aber der Picker hängt in **allen 4 Einstiegen**, darunter Serien-Ansicht `#context-series` und NFO-Agent Serie. Bei einem Serien-Kontext wären „Beispiel-Serien" fachlich richtig. Das ist eine Produktentscheidung, die der Scope nicht eindeutig beantwortet: **nur movie** (einfach, aber im Serien-Kontext irreführend) vs. **kontextabhängig media_type** (richtiger, aber mehr API-Fläche/Tests). → **vorher mit Alex klären**, nicht raten.

**Sprache/Region** `[wichtig]`. `language=de-DE` in `discover` ist korrekt für Titel, aber `popularity.desc` ist eine globale Popularitäts-Sortierung ohne Region-Filter; Filme ohne deutsche Metadaten liefern u. U. leere `title`-Strings. Fordere: leere/nicht-verfügbare Titel ausfiltern, `release_date` robust auf `(yyyy)`-Jahr kürzen (nur erstes Jahr-Zeichenfeld, nie roh rendern), und ein konstanter `language=de-DE` (kein User-Input in den Language-Parameter — Injektions-/Falsch-Response-Vektor).

**Thread-Sicherheit des TTL-Caches** `[wichtig]`. Präzedenz im Projekt: `threading.Lock` für die drei Rate-Limit-Buckets (`system_api.py` Z.20–22) sowie `_collections_lock` (`collection_matcher.py` Z.9, als `RLock` im Store). Für einen In-Memory-TTL-Cache mit kurzer kritischer Sektion ist ein **eigener `threading.Lock`** das konsistente Muster (GIL schützt Einzelschritte, nicht Check-Then-Set über mehrere Statements). Kein `dict`-Zugriff außerhalb des Locks, kein Lock während des TMDb-Abrufs halten (sonst serialisierst du alle Requests). TTL ~3600s / max ~128 Einträge per Faktenpaket freigegeben, **keine Disk-Persistenz** (sonst fremde TMDb-Daten auf Platte = Lizenz-/DSGVO-Frage).

**Cache-Key-Kollision** `[wichtig]`. Der Key muss exakt dem exakten-Match-Kriterium entsprechen: `normalize_display_tag(tag).casefold()` (Bindestrich-/Leerzeichen-Faltung wie `_HYPHEN_RE`/`_WS_RE`, `collection_matcher.py` Z.13, Z.80). Sonst füllst du „Science Fiction" und „science-fiction" doppelt, oder — schlimmer — ein fuzzy-aufgelöstes „pandemic" überschreibt das exakte. Key zusätzlich vom `media_type` (movie/tv) abhängig machen, falls Frage 1 movie-vs-tv kontextabhängig beantwortet wird.

**`api_key` in Fehlerstrings/Logs** `[kritisch]`. `TMDB_API_KEY` steckt direkt in der URL (Beleg `mw_metadata.py` Z.2058, Z.2072). Jede Exception, die die URL mitführt, leakt den Key in Log/Response. Präzedenz ist vorhanden: `sanitize_secret_text` (Z.14, Z.79) und wird in `suggest_rules_for_collection` (Z.257, Z.269) sowie beiden Endpunkten (Z.1269, Z.1292) konsequent angewendet. Der neue Endpunkt muss das **in jedem einzelnen Fehlerpfad** (discover-Call, search-Call, Cache-Call) und im Log wie in der Response anwenden — es gibt keinen zentralen Safe-Point.

**Fehlertoleranz TMDb down / kein Key** `[kritisch → klären]`. Zwei unehrliche Extreme: stille leere Liste (User sieht „keine Beispiele" und denkt, das Feature sei kaputt oder das Schlagwort habe keine Filme) vs. aufdringlicher Fehler. Ehrlich für Alex ist ein **unterschiedener Zustand**: leere Liste nur bei verifiziert „kein exakter Treffer" oder „keine Filme zum Schlagwort"; bei TMDb-unreachable/kein-Key ein **kleiner, ruhiger Hinweis** „Beispiel-Filme derzeit nicht verfügbar" statt leer. Präzedenz `suggest_rules_for_collection` liefert bereits `warnings` mit (Z.262) — genau so einen Kanal nutzen. → konkrete Ausprägung mit Alex klären.

**0-Requests-ohne-Klick-Testvertrag** `[kritisch]`. Der bestehende Vertrag ist scharf: Mount = 0 fetches, Öffnen des 4-Stufen-Fensters = exakt `['/api/collections']` (roadmap_112 Z.300, Z.315), keine eager Fetches (Z.563/964). Der Beispiel-Filme-Endpunkt darf **ausschließlich** nach explizitem Klick auf „Beispiel-Filme ▾" laden — nie beim Öffnen des Dialogs, nie beim `renderBody()` des 4-Stufen-Fensters, nie beim `refreshMatch`. Wenn du die Liste inline im 4-Stufen-Fenster willst, muss sie pro Schlagwort **kollabiert** bleiben und der erste Aufruf erst bei Klick passieren. Sonst bricht Z.315/118–127 (Fetch-Zählung) sofort.

---

## Frage 2 — XSS / Rendering der Beispiel-Film-Titel

**Titel = fremde Daten** `[kritisch]`. TMDb-Titel sind nicht vertrauenswürdig. Verifiziert: alle bestehenden Renderings laufen über `createColEl`/`textContent` (Editor Z.1557–1582, Picker Z.2803–2820, Dialog Z.2598–2649); `innerHTML` wird nur mit statischen, selbst erzeugten Strings bzw. zum Leeren (`innerHTML = ""`) genutzt. Die Beispiel-Film-Liste muss diese Regel **hart** fortsetzen: Titel und Jahr ausschließlich `createColEl(…, { text: … })`/`textContent`. Kein `innerHTML` mit TMDb-Daten, keine Template-Strings mit Nutzdaten in Markup.

**Links auf TMDb-Webseiten** `[wichtig]`. Wenn Links gewünscht sind: URL ausschließlich aus der reinen numerischen TMDb-ID bauen (`/movie/{id}` mit `id`-Validierung `\d{1,12}`, Präzedenz `fetch_tmdb_item_keywords` Z.2053) — **nie** aus einem von TMDb gelieferten URL-String (href-Injektion). Bei `target="_blank"` zwingend `rel="noopener noreferrer"`. `title`-Attribute: fremde Titel nie ungeprüft in `title` stecken; entweder `safeSetAttribute` mit demselben textContent-Wert oder ganz weglassen (der sichtbare Text reicht als Label). Länge/Steuerzeichen der Titel vor dem Setzen begrenzen, um Layout-Overflow zu vermeiden.

**`cleanCollectionName`-Abgrenzung** `[wichtig]`. `cleanCollectionName` ist für Sammlungsnamen/Tags gedacht, nicht für Filmtitel. Für Filmtitel ist `textContent` die Sicherheitsgrenze, keine „clean"-Utility nötig — aber ein `String(...).trim()` + Leer-/Steuerzeichen-Filter vor dem Rendern verhindert unsichtbare Steuerzeichen aus fremden Daten. Das Jahr **nur** aus `release_date`-Erstfeld ableiten (4 Ziffern, `parseInt`-geprüft), nie ein von TMDb geliefertes fertiges Jahr-String-Objekt blind ausgeben.

---

## Frage 3 — Impuls-Chips

**Klassen-/Container-Trennung** `[kritisch]`. roadmap_114 Z.67–68 assertet `qa('.mw-collection-suggest-chip')` als `deepEqual` mit exakten Chip-Texten. Impuls-Chips **dürfen nicht** `.mw-collection-suggest-chip` heißen. Verifiziert: die Suggest-Chips tragen `mw-collection-suggest-chip mw-collection-suggest-chip--tier${tier}` (Z.2803) und ihre Klick-Semantik ist `assignSuggestedCollection` → `POST /api/collections` (Z.2807–2814). Die Impuls-Chips brauchen eine **eigene Klasse** (z. B. `.mw-collection-impulse-chip`) und idealerweise einen **eigenen Container** getrennt von `suggestionsRow`, damit weder der `deepEqual` noch künftige `querySelectorAll`-Aufrufe kollidieren.

**Klick-Semantik: nie eine Roh-Sammlung anlegen** `[kritisch]`. Der Scope fordert ausdrücklich: Klick öffnet **nur** das Zuordnungsfenster für genau dieses Schlagwort, **kein** Auto-Anlegen einer Sammlung namens „train". Das heißt: kein `assignSuggestedCollection`, kein `POST /api/collections`, kein `openCollectionsNewDialog` mit `initialMatchTags=[tag]`-Automatik. Stattdessen: `openCollectionsKeywordsDialog` mit einem neuen Parameter (z. B. `focusTag: e.tag`), der `st.expTag` auf dieses Schlagwort vorbelegt und ggf. zum Tag-Element scrollt. Verifiziert: der Dialog hält `st.expTag` als Zustand (Z.2613, Z.2617) und `tagRow` rendert den „Sammlung zuordnen…"-Panel nur bei `exp === key` (Z.2642–2666) — das ist der richtige Anker. Der Impuls-Chip-Klick löst damit **0 fetches** aus (nur Dialog-Öffnen), was roadmap_114 Z.72–73 (Chip-Klick: 0 fetches) exakt konsistent bleibt — wichtig, damit der neue Chip nicht versehentlich unter diese Assertion fällt und bricht.

**`data-Attribute`** `[wichtig]`. Impuls-Chips müssen `data-tag` tragen, **nicht** `data-collection-id`/`data-collection-name`/`data-matched-via` wie die Suggest-Chips (Z.2803). Sonst ist die Semantik im DOM irreführend und ein späteres Debugging/`querySelector('[data-collection-id]')` fängt falsche Elemente.

**`isAlreadySelected`-Logik** `[wichtig]`. Die bestehende `isAlreadySelected` (Z.2782–2785) arbeitet über Sammlungsname/`tmdb_collection_id` — für Tags greift sie nicht. Es braucht eigene Dedup-Logik: Impuls-Chip ausblenden, wenn das Schlagwort bereits einer Sammlung zugeordnet ist (aber das erfordert Kenntnis der Zuordnung, die erst nach `refreshMatch`/`match`-Response vorliegt) **oder** — einfacher — den Chip trotzdem zeigen und den Klick in den bestehenden Zuordnungsfluss leiten. Ob ein bereits zugeordnetes Schlagwort als Impuls erscheinen soll, ist Produktlogik → **vorher mit Alex klären**.

**Rückwirkung auf `refreshMatch`/Epoch-Guards** `[wichtig]`. Da der Impuls-Klick nur `openCollectionsKeywordsDialog` öffnet, ändert sich am `refreshMatch` (Z.2580–2591) und den Generations-Guards (`dlg._mwKwGen`, `pickerEpoch`/`isCur`, Z.2568–2572) nichts — aber genau deshalb muss der neue `focusTag`-Parameter **ohne** zusätzlichen Fetch in den Dialog einfließen. Jede unbeabsichtigte `ensureCollectionsLoaded`-oder `refreshMatch`-Auslösung beim Öffnen würde roadmap_112 Z.315 (exakt 1 GET) und roadmap_114 Z.118–127 (Fetch-Zählung) brechen.

---

## Frage 4 — Regel-Editor-Vorschlag-Verbesserung

**Antwortformat vs. Teststub** `[wichtig]`. `suggest_rules_for_collection` liefert heute `{cleaned_name, matched_themes, suggested_tags, suggested_terms, suggested_media_types, tag_hints, item_tags, inspected_items, warnings}` (Z.260–262). **Neue Felder sind additiv unkritisch** (der Z.152-Teststub und der Editor ignorieren unbekannte Felder, Editor liest nur `suggested_tags`/`suggested_terms`/`tag_hints`, Z.1595–1597). **Geänderte Semantik bestehender Felder ist kritisch**: wenn `suggested_terms` plötzlich Einzelwörter statt des ganzen Namens enthält, ändert sich, was der Editor als `+ Begleitwort`-Pills anbietet (Z.1573) und was Tests asserten.

**Description als Vorschlagsquelle** `[kritisch → klären]`. Verifiziert: `handle_api_collections_suggest_rules` akzeptiert **nur** `name` und `collection_id` (Z.1261–1262); `suggest_rules_for_collection` erhält keine Beschreibung (`eff_name` = Name, Z.218/226). Die Verbesserung „Besprechung/Description" erfordert also eine **API-Erweiterung** (neues Feld `description`/`plot`), das im Matching (`_match_themes`) und in der Zerlegung mitverarbeitet wird. Das ist mehr als „bessere Vorschläge im Frontend" — es zieht einen Endpunkt-Umbau nach sich. Scope/Umfang dieser API-Änderung vor dem Bauplan mit Alex abstimmen.

**„Adrenalin & Wahnsinn"-Zerlegung** `[wichtig]`. Heute ist `s_terms = [ganzer cname ab 4 Zeichen] + theme-terms` (Z.228) — **keine** Zerlegung. Zerlegung in Wortbestandteile bedeutet: `&`/Komma/`-`/Leerzeichen als Trennzeichen behandeln, Umlaute über die vorhandene `normalize_display_tag`/`_HYPHEN_RE`-Pipeline vereinheitlichen, Stoppwörter und Einzelbuchstaben filtern. Empfehlung: **neues Feld** (z. B. `suggested_word_terms`) statt `suggested_terms` umzudeuten — dann bleibt die bestehende Semantik für Tests stabil und der Editor kann beide getrennt rendern. Saubere Trennung **Tag vs. Begleitwort** muss bleiben: `suggested_tags` (EN, match auf TMDb-Keywords) und `suggested_terms`/`word_terms` (DE, match auf Titel/Handlung) nicht vermischen — sonst landet ein deutsches Begleitwort als `match_tag` und matcht nie.

**Geschwister-Tags** `[wichtig]`. „Geschwister-Tags aus THEME_CATALOG" heißt: wenn ein Theme matcht, dessen *andere* `tags` (nicht nur das direkt matchende) als Vorschläge anbieten. Präzedenz: `bridge_keyword_query_to_en` macht bereits `th["tags"][:5]` (Z.278). Reihenfolge/Determinismus für Tests: feste Sortierung (z. B. Katalog-Reihenfolge, nicht Set-/Dict-Reihenfolge) und Cap, sonst flaky. `suggested_tags` ist heute `dict.fromkeys`-dedupliziert in Katalog-Reihenfolge (Z.227) — das beibehalten.

**Performance bei langer Description** `[wichtig]`. Zerlegung über `Counter`/Wortfrequenz ist linear und unkritisch, aber **nicht** die Description in den TMDb-`search/keyword`-Proben-Pfad (`search_tmdb_keywords` beschränkt Probes auf `[:2]`, Z.2069) einspeisen — das würde pro Wort einen TMDb-Call auslösen. Zerlegung lokal rechnen, TMDb nur für die exakte Tag-Suche.

---

## Frage 5 — THEME_CATALOG-Split Dystopie/Apokalypse + `disaster movie`

**`disaster movie` ergänzen** `[wichtig]`. Verifiziert Z.33: `tags` enthält `disaster|natural disaster|earthquake|tsunami|volcano`, kein `disaster movie`. Ergänzung ist additiv und beeinflusst `suggested_tags` (Z.227), `bridge_keyword_query_to_en` (Z.273–278) und `_match_themes`. Kaskade überschaubar; kein Datenmigrationsrisiko, da kein bestehender `match_tag` entfernt wird. Aber: Tests, die `suggested_tags` für „Katastrophenfilm" asserten, sehen ein zusätzliches Tag → koordiniert mit-update.

**Dystopie/Apokalypse-Split** `[kritisch]`. Verifiziert Z.34 bündelt `names=dystopie|apokalypse|endzeit` mit `tags=dystopia|post-apocalyptic|apocalypse` und `terms=dystop*|apokalyps*|endzeit*`. Der Split in zwei Themes ist die riskanteste Änderung des Features, weil er drei Ebenen berührt:

1. **`TAG_DE_HINTS`** (Z.69–77): heute `dystopia=Dystopie`, **kein** separater `apocalypse`-Hinweis. Nach Split muss ein `apocalypse=Apokalypse` (und ggf. `post-apocalyptic`) ergänzt werden, sonst zeigt der neue Apokalypse-Tag keinen deutschen Hint (Editor `hintOf`, Z.1553, Dialog `tag-hint`, Z.2639).
2. **`_match_themes`-Name-Matching**: „Apokalypse"/„Endzeit" müsste jetzt das neue `apokalypse`-Theme matchen statt `dystopia`. Das ändert `matched_themes` und damit `suggested_tags` für jeden apokalyptischen Namen.
3. **Bestehende Sammlungsprofile** `[kritisch — Rückwärtskompatibilität]`: Die eigentliche Trefferlogik läuft über die **explizit gespeicherten `match_tags`** in `data/collections/<uuid>.json`, nicht über den Theme-Key. Solange `dystopia`, `post-apocalyptic` und `apocalypse` als gültige Tag-Werte **unverändert bleiben** und der Split **nur** Namens→Theme-Zuordnung und Vorschlags-Heuristik ändert, **verliert eine bestehende Sammlung „Apokalypse" mit `match_tag: dystopia` keine Treffer**. Das Risiko entsteht genau dann, wenn der Split auch die Tag-Sets selbst verändert (z. B. `dystopia`-Theme verliert `apocalypse` aus `tags`) — dann bekäme eine **neu** per Namens-Match „Apokalypse" angelegte Sammlung andere Vorschlags-Tags als vorher. Deshalb: **Prüfauftrag an den Host-Agenten** — im Bauplan verifizieren, dass (a) keine `data/collections/*.json` migriert werden, (b) `dystopia`/`post-apocalyptic`/`apocalypse` als Tag-Werte stabil bleiben, (c) der Split ausschließlich Heuristik/Vorschlag betrifft. Gibt es bestehende Profile, deren `match_tags` auf `apocalypse`/`post-apocalyptic` lauten, müssen deren Treffer-Sets unverändert bleiben.

**Roadmap-114-SUG-Fixtures** `[wichtig]`. Tests, die `suggested_tags`/`matched_themes` für dystopische/apokalyptische Namen asserten, brechen nach dem Split → koordiniert mit-update (im selben PR), nicht unantastbar.

**Import aus Emby** `[kosmetisch]`. Emby-Connector ist Stufe 2/#113, noch nicht vorhanden (Faktenpaket/VERLAUF). Kein aktuelles Risiko, aber in ROADMAP als „Split muss beim Emby-Import berücksichtigt werden" notieren, damit die Heuristik nicht später auf den alten gebündelten `dystopia`-Key referenziert.

---

## Frage 6 — `parseGenresInput`-Faltung

**Verifizierter Ist-Zustand** `[wichtig]`. `parseGenresInput` (Z.110–128): Array-Zweig iteriert, `cleaned = String(item).trim()`, Dedup-Key = `cleaned.toLowerCase()`; String-Zweig splittet `[,;]` und ruft rekursiv; `parseGenres` ist Alias (Z.130). **Keine** Bindestrich-/Leerzeichen-Faltung heute.

**Aufrufer (alle betroffen)** `[kritisch]`. Die Faltung wirkt global: `exclude_genres` (Editor Z.1541, Z.1543, Z.1635), `ctx.genres` (Dialog Z.2575, Picker Z.2829), `formatGenresValue` (Z.132–139) und überall, wo `parseGenres` importiert wird. Eine Änderung ist eine **Verhaltensänderung an allen Genre-Feldern**, nicht nur am Sammlungs-Flow. Das muss der Bauplan explizit als „wirkt auf Wizard/Film-/Doku-Genre-Felder" ausweisen.

**Roundtrip „angezeigter Wert bleibt wie getippt"** `[wichtig]`. Der Rückgabewert behält `cleaned` (Original-Schreibweise), nur der Key ändert sich. „Science-Fiction" vor „Science Fiction" → Ergebnis behält „Science-Fiction". Das ist deterministisch und ändert den sichtbaren Wert nicht — aber die Faltung darf **nur** den Key, nie den Wert normalisieren. Sonst verfälscht du Nutzereingaben sichtbar.

**Konsistenz Frontend/Backend** `[wichtig]`. Backend normalisiert bereits über `normalize_display_tag` (`_HYPHEN_RE` Unicode-Bindestriche + `_WS_RE` + NFKC, Z.13, Z.80) und `canonicalize_tag` (casefold + Alias, Z.81). Die Frontend-Faltung muss mit dieser Normalisierung **übereinstimmen** (Unicode-Bindestriche `\u2010-\u2015\u2212`, nicht nur ASCII `-`), sonst dedupliziert Client und Server unterschiedlich und der Server verwirft, was der Client annahm. **Prüfauftrag**: im Bauplan die Frontend-Normalisierung gegen `_HYPHEN_RE`/`_WS_RE` angleichen.

**Testaufrufe** `[Prüfauftrag]`. `roadmap_111_doku_series_search.test.js` stubbed `parseGenres` nur als `v=>v` (Z.45, verifiziert) — kein echter Faltungstest. Ob andere echte Tests die Faltung/Dedup-Reihenfolge asserten, ist im Faktenpaket nicht belegt. **Nicht raten** → Host-Agent soll alle `parseGenres`/`parseGenresInput`-Assertions scannen, bevor der Bauplan steht.

---

## Frage 7 — A11y-Kipppunkte

**▾-Button vs. `role=combobox`** `[wichtig]`. Verifiziert: `aria-expanded`/`aria-controls`/`role=combobox` liegen auf dem `input` (Z.2757–2763). Ein zusätzlicher ▾-Button darf nicht eine zweite Combobox-Steuerung mit eigenem `aria-expanded` werden (Screenreader-Dopplung). Zwei saubere Optionen: (a) ▾-Button `aria-hidden="true"` + dekorativ, Klick fokussiert nur das Input — Input bleibt das einzige Combobox-Steuerelement; oder (b) Button wird der Combobox-Trigger (`aria-haspopup="listbox"`, `aria-expanded` wandert auf den Button) und das Input verliert die Combobox-Rolle. Mischung beider = Dopplung → vermeiden. `aria-expanded` muss bei `openDropdown`/`closeDropdown` (Z.2924–2947) **einheitlich** auf demselben Element umschalten.

**Tastatur Beispiel-Filme-Liste** `[wichtig]`. Die aufgeklappte Beispiel-Filme-Liste braucht eigene `ArrowDown`/`ArrowUp`/`Enter`/`Escape`-Handling (Präzedenz Listbox-Handling im Picker), `Escape` schließt und gibt den Fokus an den Trigger zurück, Fokus-Management beim Schließen, und ein `aria-live`/`role=status` für den Ladezustand (Präzedenz `iStat` mit `aria-live="polite"`, Editor Z.1527). Ohne das ist die Liste für Tastatur-/SR-Nutzer ein Sackgassen-Fokus.

**Screenreader-Dopplung** `[wichtig]`. „Beispiel-Filme ▾"-Button braucht `aria-expanded` + `aria-controls` auf die Ergebnis-Container-ID; die Liste selbst `role="list"`/`aria-label`. Keine doppelte Beschriftung durch sichtbares ▾-Symbol + `aria-label` (sonst „Beispiel-Filme ▾ Beispiel-Filme").

**`focus-visible`-Kontrast ≥3:1 in 5 Themes** `[kritisch]`. roadmap_112 Z.240–243 prüft eine **statische Kontrast-Selektormenge + focus-visible-Liste**; Z.1269–1308 ein statischer CSS-Kontrastparser (Hex/RGB only, **kein** `oklch`/`color-mix`). Jedes neue interaktive Element (▾-Button, Impuls-Chips, Beispiel-Filme-Links/Buttons, Beispiel-Filme-Liste) muss (a) in die Selektormenge/focus-visible-Liste aufgenommen werden und (b) in **Hex/RGB** gestylt sein. Ein neuer `oklch`/`color-mix`-Farbwert wird vom Parser nicht erkannt → Test bricht oder — schlimmer — der Kontrast bleibt ungeprüft. → koordiniert mit-update, aber die Hex/RGB-Beschränkung ist **unantastbar** bis zur Parser-Erweiterung.

---

## Frage 8 — Test-Breakage-Map

Legende: **[u]** = unantastbar (darf durch die Umsetzung nicht brechen, sonst Verhalten/Testvertrag verletzt), **[k]** = koordiniert mit-update (im selben PR gezielt anpassen).

| Test-Stelle (Faktenpaket) | Assertion | Geplante Änderung, die sie trifft | Einordnung |
|---|---|---|---|
| roadmap_112 Z.300 / Z.315 / Z.563 / Z.964 | mount=0 fetches; öffnen = exakt `['/api/collections']`; keine eager Fetches | Beispiel-Filme inline im 4-Stufen-Fenster → wenn beim Öffnen/`renderBody` geladen | **[u]** — nur On-Demand nach Klick erlaubt |
| roadmap_114 Z.67–68 | `qa('.mw-collection-suggest-chip')` `deepEqual` exakte Chip-Texte | Impuls-Chips | **[u]** — eigene Klasse/Container zwingend |
| roadmap_114 Z.70 | keywords-btn `textContent` exakt `Schlagwörter & Zuordnung (4)…` | Umbenennung/Umzug/Count-Format in (a) | **[k]** — beabsichtigte UX-Änderung, Testtext mitziehen; Umzug in Header **per ID** ok |
| roadmap_114 Z.72–73 | Chip-Klick = 0 fetches | Impuls-Chip-Klick | **[u]** — Impuls-Klick muss 0 fetches bleiben |
| roadmap_114 Z.79–82 | showcase-Chip-Klick → `POST /api/collections` | bestehende Suggest-Chip-Semantik | **[u]** — nicht anfassen |
| roadmap_114 Z.97 / Z.268 | app.js-Pfade: keine `/api/collections`/`metadata`-Fetches | neuer Endpunkt | **[u]** — kein Eager-Fetch |
| roadmap_114 Z.102–104 | Dialog-Markup `index.html` wird eingelesen | statische Strukturänderung für Beispiel-Filme | **[k]** — Markup-Prüfung mitziehen, wenn Struktur sich ändert |
| roadmap_114 Z.118–127 | kwBtn.click → PUT `add_match_tag` → genau 1 GET | Zuordnungsfluss im Dialog | **[u]** — Fetch-Zählung des Flusses darf sich nicht ändern |
| roadmap_112 Z.240–243 | statische Kontrast-Selektormenge + focus-visible-Liste | neue UI-Elemente (▾, Impuls, Beispiel-Filme) | **[k]** — Elemente in Listen aufnehmen |
| roadmap_112 Z.1269–1308 | statischer Kontrastparser `.mw-collections-manage-btn`, Hex/RGB | neue Elemente/Styles | **[k]** — Styles in Hex/RGB halten |
| roadmap_111 & alle `roadmap_11x` | Selektor-/Textabhängigkeiten | gesamt | **[Prüfauftrag]** — nicht im Faktenpaket ausgebreitet, **nicht raten** |

**Expliziter Prüfauftrag (nicht raten):** Vor dem Bauplan sind **alle** `roadmap_11x`-Frontend-Testdateien (`tests/frontend/`) auf (a) harte textContent-Assertions, (b) `querySelectorAll('.mw-collection-*')`-Selektormengen, (c) Fetch-Zählungen (`calls.length`, `deepEqual` auf Request-Pfade) und (d) `parseGenres`/`parseGenresInput`-Aufrufe zu scannen. `roadmap_111` ist im Faktenpaket nicht ausgebreitet — jede Aussage darüber wäre Spekulation.

---

## Frage 9 — Watch-out vs. Blocker

**Blocker (vorher mit Alex klären, nicht stellvertretend entscheiden):**

1. **movie-vs-tv des Beispiel-Filme-Endpunkts** — nur Filme vs. kontextabhängig (Serien-Ansicht zeigt „Beispiel-Serien"). Irreversibel teuer nachzubessern, wenn erst film-only gebaut.
2. **Fehlertoleranz-Verhalten** — stille leere Liste (ruhig, aber unehrlich bei TMDb-down) vs. sichtbarer „derzeit nicht verfügbar"-Hinweis (ehrlich, aber mehr UI). Das ist eine Produkt-/Ehrlichkeits-Entscheidung, keine reine Technik.
3. **Rückwärtskompatibilität des Dystopie/Apokalypse-Splits** — explizit verifizieren, dass bestehende `match_tags` in `data/collections/*.json` unangetastet bleiben und keine Treffer verlieren (Datenbestand von Alex). Bei Unsicherheit vor Umsetzung klären, ob eine Bestandsaufnahme bestehender Profile nötig ist.
4. **Rate-Limit-Höhe des neuen Endpunkts** (10/min vs. anders) — Kosten-/UX-Abwägung mit echten TMDb-Calls pro Request.
5. **Impuls-Chip bei bereits zugeordnetem Schlagwort** — ausblenden oder weiterhin zeigen? Verhaltensdefinition fehlt.

**Watch-out (kein Blocker, im Bauplan berücksichtigen):**

- Cache-Key-Normalisierung (`casefold` + Bindestrich/Leerzeichen-Faltung) und `media_type`-Differenzierung.
- `sanitize_secret_text` in jedem einzelnen Fehlerpfad/Log des neuen Endpunkts (Key steckt in der URL).
- Exakter-Match-Pfad (casefold) statt „first result" gegen die Substring-Falle — stiller Qualitätsfehler sonst.
- Combobox/▾-Button-A11y-Dopplung sauber lösen (genau eine Steuerung trägt `aria-expanded`).
- Deterministische Vorschlags-Reihenfolge (Katalog-/Sortierung, kein Set-Dict-Zufall) für stabile Tests.
- Frontend/Backend-Normalisierung angleichen (`_HYPHEN_RE`/`_WS_RE`/NFKC), sonst divergente Dedup.
- Neue Styles in Hex/RGB (Kontrastparser kennt kein `oklch`/`color-mix`).
- `parseGenresInput`-Faltung wirkt global (Wizard-/Genre-Felder) — als Verhaltensänderung, nicht als Sammlungs-Fix, kommunizieren.
- Beschreibung als Vorschlagsquelle erfordert eine `suggest-rules`-API-Erweiterung (neues `description`-Feld) — Umfang vorab klarstellen.
- Split muss für den späteren Emby-Import (#113) in ROADMAP notiert werden.

---

## Offener Informationsbedarf (an Host-Agenten/Bauplan)

1. `roadmap_111` und alle übrigen `roadmap_11x`-Tests auf Text-/Selektor-/Fetch-/`parseGenres`-Abhängigkeiten scannen (Faktenpaket deckt sie nicht ab — ich rate nicht).
2. Existieren echte `parseGenres`/`parseGenresInput`-Faltungs-/Dedup-Assertions jenseits des `v=>v`-Stubs in `roadmap_111`?
3. Bestehende `data/collections/*.json`-Profile auf `match_tags` mit `dystopia`/`apocalypse`/`post-apocalyptic`/`disaster` prüfen, um das Rückwärtskompatibilitäts-Risiko des Splits zu quantifizieren.
4. Wie viele TMDb-Calls löst der Beispiel-Filme-Endpunkt real pro Request aus (exakter Match + discover) — für die Rate-Limit-Festlegung.
5. Besteht im Projekt ein vorhandenes TTL-Cache-Muster mit Lock, das wiederverwendet werden soll, oder ist der Cache neu zu bauen (Präzedenz `_collections_lock` vs. Rate-Limit-Locks)?
