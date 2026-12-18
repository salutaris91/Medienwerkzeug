# Synthese — Kreativteam-Beratung `#119` Option 3 (Sammlungs-Picker-Bedienbarkeit & Alltagssprache-Terminologie)

> Lauf: `Modus: beratung`, 2026-12-18. Konsultiert: `produktberater`, `grafiker`, `advocatus` (Rohoutputs ungekürzt in diesem Ordner: `produktberater.md`, `grafiker.md`, `advocatus.md`; Faktenbasis: `marktrecherche.md` + verifiziertes Code-Faktenpaket). Scope „Option 3" ist durch Alex freigegeben (Alex: „ja go Option 3, bitte kurze kreativteamberatung im Hinblick auf gute Bedienbarkeit und Terminologie und dann gerne ab ins briefing mit internem review") — diese Synthese schärft Bedienbarkeit, Mikro-Texte und Watch-outs, ohne den Scope neu zu verhandeln. Kein `informationsbedarf.md` nötig: Grundlagen waren ausreichend.

---

## 1. Kernthesen je Rolle

**[produktberater]**
- Klarheit ohne Klick gehört als **persistenten Hilfetext** ans Feld (nie nur in den Placeholder): „Vorhandene Sammlung wählen, nach Name suchen oder neu anlegen."
- Impuls-Chips dürfen **niemals** direkt eine Sammlung anlegen (Wildwuchs-Gefahr „train"); Klick muss einen kontrollierten Dialog öffnen; max. 3 Chips, Präfix „Thema:", deutsche Begriffe statt Roh-Tags.
- „Querschnitt" ist Jargon — Button „Film-Beispiele ▾", Überschrift „Beliebte Filme mit diesem Schlagwort:", 0-Treffer- und Fehlerzustände in Alltagssprache.
- Regel-Editor: Labels ohne „Stufe/TMDb-TVDB"-Jargon; ein 1-Zeilen-Tipp (Englisch + Komma + Live-Suche); zwei Recherche-Links im Stil „FSK suchen ↗".
- Mahnung: Beschreibung als Signalquelle sei eher ROADMAP als Option 3 (Dissens D5) und Duplikat-/Sonderzeichen-Regeln als Zusatzzucht (Dissens D7, verworfen).

**[grafiker]**
- Zwei-Sekundär-Buttons-Übereinander-Stapelung auflösen: „Schlagwörter & Zuordnung (N)…" als Textlink in den Header ziehen, suggestionsRow bleibt frei für Chips; „⋯"-Icon-Menü verworfen (verschlimmert Alex' Kernproblem).
- ▾ als **echter klickbarer Button** im Input (absolut, `padding-right:32px`, Rotation bei offen, `tabindex="-1"`), nicht als CSS-Pseudo-Element; listbox-Position bleibt unverändert.
- Impuls vs. Collectionstreffer: dashed vs. solid Rahmen konsequent halten + ⚡-Inline-SVG-Präfix (`aria-hidden`), nur bestehende Tokens, keine neuen Farben.
- Beispiel-Filme: reine Textliste „Titel (Jahr)" (0.78rem muted), **keine Poster** (Extra-Requests, Rauschen); Dialog: `.mw-keywords-examples` mit `max-height:160px` lokal; Ladezeile ohne Spinner; im Regel-Editor rät er von der Aufklappung ab (Dissens D2).
- Kontrast-Pflichtmatrix für alle neuen Textpaare in 5 Themes benannt (heikel: `--text-muted` auf `--collection-suggest-bg`/`--collection-surface-bg` in `deep-space`); forced-colors-Ergänzungen; sechs nicht sicher beantwortbare Layout-Fragen als Prüfhinweise.

**[advocatus]**
- Neuer Preview-Endpunkt: **exakter casefold-Match gegen die TMDb-Substring-Falle** [kritisch] (nie „first result"), eigener Rate-Limit-Bucket + eigener Lock (~10/min-Präzedenz `SUGGEST_ITEMS`), TTL-Cache nur im Prozess (kein Disk = Lizenz-/DSGVO-Frage), `sanitize_secret_text` in **jedem** Fehlerpfad (api_key steckt in URLs), `language=de-DE` konstant, limit-Cap 1–8.
- Impuls-Chips: **eigene Klasse + eigener Container** (sonst sprengt roadmap_114 Z.67–68 die deepEqual-Chip-Liste), `data-tag` statt `data-collection-*`, Klick = 0 fetches via `focusTag`-Parameter in den bestehenden `st.expTag`-Mechanismus — nie `assignSuggestedCollection`/POST.
- 0-Requests-ohne-Klick-Vertrag ist hart [kritisch]: Beispiel-Filme dürfen nie beim Dialog-Öffnen/`renderBody`/`refreshMatch` laden.
- Test-Breakage-Map [u]/[k]: keywords-btn-Text Z.70 wörtlich assertiert (Umbenennung nur mit koordiniertem Test-Update; Umzug per ID ok); Z.79–82 POST-Semantik der bestehenden Chips unantastbar.
- Dystopie/Apokalypse-Split ist die riskanteste Änderung: Tag-**Werte** müssen stabil bleiben, keine Migration von `data/collections/*.json`, sonst verliert Alex' bestehende „Apokalypse"-Sammlung still ihre Treffer; `TAG_DE_HINTS` braucht `apocalypse=Apokalypse`.
- `parseGenresInput`-Faltung wirkt **global** auf alle Genre-Felder (nur den Dedup-**Key** falten, nie den Anzeige-Wert; gegen Backend `_HYPHEN_RE`/`_WS_RE`/NFKC angleichen).
- `roadmap_111`+übrige `roadmap_11x` sind nicht abgedeckt → ausdrücklicher Scan-Auftrag, kein Raten.

---

## 2. Konsens: Terminologie (exakte deutsche UI-Texte), Layout & Interaktion

### 2.1 Picker-Kopfzeile & Eingabefeld
| Element | Konsens-Text / -Verhalten | Anmerkung |
|---|---|---|
| Label | **„Sammlungen"** (bleibt) | [produktberater] |
| Persistent Feldhilfe (aria-describedby, eine Zeile) | **„Vorhandene Sammlung wählen, nach Namen suchen oder neue anlegen."** | über/unter dem Input — exakte Position im Handtest prüfen (b8) |
| Platzhalter | **„Vorhandene Sammlung wählen oder neue eintippen…"** | ▾-Zeichen im Platzhalter verworfen (Dissens D6): der Chevron ist ein echter Button |
| Button 1 | **„Sammlungen verwalten…"** (Text bleibt) + Tooltip **„Namen ändern, zusammenlegen oder löschen"** | Umbenennung zu „bearbeiten" verworfen (Dissens D3) |
| Button 2 | **„Schlagwörter & Zuordnung (N)…"** — Text **exakt unverändert** (roadmap_114 Z.70), + Tooltip **„Schlagwort-Regeln ansehen: welche Filme gehören zu welcher Sammlung?"**; **Umzug aus der suggestionsRow in die Header-Zeile** (als Textlink neben dem Label; Test findet ihn weiter per ID) | [grafiker] Layout + [advocatus] Z.70-Restriktion |
| ▾-Affordanz | Klickbarer Chevron-**Button** rechts im Input-Feld (absolut positioniert, `padding-right` am Input, 16→14px bei schmal, Rotation 180° bei offen, `aria-label="Sammlungen anzeigen"`); `aria-expanded` switching **auf genau einem Steuerelement** (Input behält `role=combobox`; Button dekorativ/nicht-tabierbar **oder** Trigger-Variante — Mischung verboten) | [grafiker] Muster + [advocatus] A11y-Grenze; exakte ARIA-Variante am echten Code entscheiden (b7) |

### 2.2 Themen-Impuls-Chips (Stufe 1/2 leer, Stufe-3-Tags vorhanden)
- **Max. 3 Chips**, eigener Container unter/nahe der Vorschlagszeile, **eigene Klasse** (z. B. `.mw-collection-impulse-chip`) — niemals `.mw-collection-suggest-chip` (Testvertrag Z.67–68 + falsche Klick-Semantik).
- Chip-Text: **„Thema: <de_hint || tag>"** (Daten-basiert aus `TAG_DE_HINTS`, z. B. **„Thema: Zug"** bei `train`); erfundene Sammel-Phantasienamen wie „Reise & Abenteuer" verworfen (nicht datenbelegt, D6).
- Optik: dashed Rahmen + ⚡-Inline-SVG-Präfix (`aria-hidden`), bestehende `--collection-suggest-*`-Tokens, keine neuen Farben.
- **Klick = öffnet `#collections-keywords-dialog` mit Vor-Fokus auf genau dieses Schlagwort** (neuer `focusTag`-Parameter, setzt `st.expTag`; **0 Netzwerk-Requests**, kein POST, kein Auto-Anlegen). Das ist exakt Alex' Wunsch („mit einem Klick genau dieses Schlagwort im Zuordnungs-Fenster zuordnen").
- Screenreader: `aria-label="Schlagwort-Vorschlag: <Name> — öffnet Zuordnungsfenster"`; `data-tag`-Attribut, keine `data-collection-*`-Attribute.
- Namensqualität bleibt im Dialog erhalten: „+ Neue Sammlung…" prefilt weiter mit `de_hint || tag` (bestehende Logik Z.2630).

### 2.3 „Beispiel-Filme"-Aufklappung je Schlagwort
- Button: **„Beispiel-Filme ▾"** (ablehnung: „Querschnitt" = Jargon [produktberater]; „Film-Beispiele" gleichwertige Variante — Festlegung auf „Beispiel-Filme", weil es Alex' eigenem Wortlaut „mögliche weitere Filme" am nächsten liegt).
- Überschrift über der Liste: **„Beliebte Filme mit diesem Schlagwort:"** [produktberater].
- Inhalt: **6–8 Zeilen „Titel (Jahr)"**, reine Textliste, **keine Poster, keine Links** (TMDb-Deeplinks → ROADMAP) [grafiker/produktberater].
- Zustände (Konsens aus [produktberater]-Texten + [advocatus]-Ehrlichkeitsforderung, Hausregel „kein stilles Scheitern"):
  - Laden: **„Filme werden geladen…"** (0.78rem muted, kein Spinner)
  - 0 Treffer / kein exakter Keyword-Match: **„Keine Beispiel-Filme gefunden — das Schlagwort ist selten oder sehr speziell."**
  - TMDb-Fehler / kein Key / Rate-Limit: **„Beispiel-Filme derzeit nicht verfügbar."** (ruhig, kein Rot-Alarm, kein Retry-Button)
- Placement: **sowohl im Schlagwort-Dialog** (Zeile `.mw-keywords-examples`, `max-height:160px` lokale Scrollzone) **als auch in den Suchtreffern des Regel-Editors** (Scope Option 3; dort kompakt **ohne eigene Scrollzone**, max. 6 Zeilen — Entschärfung von [grafiker] Einwand, siehe D2).
- Lädt **ausschließlich nach Klick** auf den Button (0 Requests ohne Klick — unantastbarer Testvertrag).

### 2.4 Regel-Editor
- Labels (nicht test-assertiert, sicher umbenennbar):
  - „Schlagwörter (Stufe 1 — TMDb / TVDB):" → **„Internationale Schlagwörter (Englisch):"**
  - „Deutsche Begleitworte (Stufe 2 — Titel & Handlung):" → **„Deutsche Wörter aus Titel & Beschreibung:"**
- Persistenter 1-Zeilen-Tipp über dem Suchfeld (aria-describedby): **„Tipp: Schlagwörter sind auf Englisch (z. B. „zombie"). Ab 2 Zeichen wird live gesucht; mit Komma fügst du mehrere Begriffe auf einmal hinzu."**
- Recherche-Links im „FSK suchen ↗"-Stil (Textlink, `↗` Unicode, `target="_blank" rel="noopener"`): **„Auf TMDb suchen ↗"** und **„Auf Google suchen ↗"** — immer sichtbar im aufgeklappten Editor; Query-Vorbefüllung aus dem aktuellen Eingabe-/Sammlungsnamen, leerer Zustand führt auf die Grundseite (Kompromiss [produktberater] „nur bei bestehender Sammlung" vs. [grafiker] „immer", D6).
- Hilfe-Zeile innerhalb des `<details>` direkt nach dem Summary [grafiker]; Summary „Automatische Vorschlags-Tags & Begleitworte" ist nicht test-assertiert — optionale Glättung zu **„Automatisch vorgeschlagene Schlagwörter und Wörter"** (final im Bauplan, Wort „Begleitworte" konsistent zu den neuen Labels).
- Vorschlag-Verbesserung (Beschreibung + gewählte Tags + Geschwister-Tags) bleibt Scope, wird aber **additiv** umgesetzt: neue Antwortfelder (z. B. `suggested_word_terms`, `description` als neuer Input) statt Umdeutung von `suggested_tags`/`suggested_terms` [advocatus]; Tag (EN) und Begleitwort (DE) sauber getrennt; deterministische Katalog-Reihenfolge.

### 2.5 Layout & Style-Leitplanken (Konsens)
- Header-Zeile: Label + Keywords-Textlink links (Trenner `|`), „Sammlungen verwalten…" rechts; suggestionsRow nur noch Chips; `margin-left:auto`-Stapelung entfällt; bricht <480px via bestehendem `flex-wrap` sauber um.
- Alle neuen Styles **Hex/RGB only** (kein `oklch`, kein `color-mix` — statischer Parser der Kontrasttests); nur bestehende CSS-Variablen wiederverwenden; Fokus-Ring-Präzedenz `outline:2px solid var(--artwork-focus-ring, var(--primary)); outline-offset:2px`; forced-colors-Block ergänzen um Chevron, Impuls-Chips, `.mw-keywords-examples`, Hilfe-Zeile.

---

## 3. Dokumentierter Dissens & verworfene Alternativen

| # | Dissens | Positionen | Auflösung & Begründung |
|---|---|---|---|
| D1 | **Klick-Ziel der Impuls-Chips** | [produktberater]: direkt „Neue Sammlung anlegen"-Dialog mit deutsch vorgemischtem Namen vs. [grafiker]/[advocatus]: Schlagwort-**Zuordnungs-Fenster** mit `focusTag` | **Aufgelöst zugunsten Zuordnungs-Fenster**: entspricht Alex' Auftragstext („…genau dieses Schlagwort im Zuordnungs-Fenster **einer bestehenden oder neuen** Sammlung zuordnen") und ist test-sauber (0 fetches, `st.expTag`-Präzedenz). [produktberater] Kernanliegen (deutscher Name statt Roh-Tag) bleibt gewahrt: „+ Neue Sammlung…" prefilt bereits mit `de_hint || tag`. |
| D2 | **Beispiel-Filme im Regel-Editor** | [grafiker] lehnt ab (verschachtelte Scrollzonen, Pill-Ansicht überladen) vs. Scope Option 3 + [advocatus] Technical-How | **Umgesetzt mit Kompromiss**: im Editor als kompakte Textzeilen **ohne eigene Scrollzone** (max. 6); [grafiker] Warnung als Handtest-Punkt (b8) übernommen. Verworfen: Mini-Poster (beide Rollen einig). |
| D3 | **„Sammlungen verwalten…" → „bearbeiten…"** | [produktberater] will Umbenennung | **Verworfen**: Dialog-Titel heißt „Sammlungen verwalten" (index.html Z.2272) — Button-Titel-Mismatch; kein Test- oder UX-Zwang. Stattdessen Tooltip. |
| D4 | **Fehlerzustand Preview: stille leere Liste vs. sichtbarer Hinweis** | [advocatus] als Blocker markiert | **Aufgelöst per Hausregel** („Fehler sichtbar machen, kein stilles Scheitern"): ruhiger Hinweis „Beispiel-Filme derzeit nicht verfügbar." statt leer. Kein Alex-Entscheid nötig — beide Optionen alltagstauglich, eine ist klar ehrlicher. |
| D5 | **Beschreibung als Vorschlagsquelle: jetzt vs. ROADMAP** | [produktberater]: „NICHT jetzt" vs. Scope Option 3 (Alex-freigegeben) | **Scope steht** — aber [advocatus] Befund ernst genommen: nötig ist eine API-Erweiterung (`description`-Feld), kein reiner Frontend-Griff. Bauplan-Hinweis (b9): additiv umsetzen; sollte der Bauplan zeigen, dass der Beschreibungspfad unverhältnismäßig anschwillt, ist eine Etappierung (zuerst Geschwister-Tags aus gewählten Tags, Beschreibung später) ein legitimer Vorschlag **an Alex**, keine Eigenentscheidung. |
| D6 | **Micro-Terminologie** | „Film-Beispiele" vs. „Beispiel-Filme"; ▾ im Platzhalter; „Thema: Zug & Eisenbahn" (erfunden) vs. „Thema: Zug" (Daten); Recherche-Links „nur bei bestehender Sammlung" vs. immer; ↗-Glyphe im Keywords-Button-Text | **Festgelegt**: „Beispiel-Filme"; kein ▾ im Platzhalter; Chip-Text nur aus `de_hint || tag` (erfundene Namen sind nicht datenbelegt); Links immer sichtbar; **kein** ↗ im textContent des Keywords-Buttons (sonst Z.70 bricht) — visuelle Link-Optik via CSS. |
| D7 | **Zusatz-Produktregeln** (Sonderzeichen-Verbot außer `-'.`, Duplikat-ähnlichkeits-Warnung) | [produktberater] | **Verworfen für Option 3**: Sonderzeichen-Regel würde Alex' eigenen realen Namen „Adrenalin & Wahnsinn" verbieten; Duplikat-Fuzzy-Warnung ist ein eigenes Feature → ROADMAP-Kandidat (Abschnitt (b)/ROADMAP-Hinweis). Bestehende API-Validierung (3–80 Zeichen, `if_exists:"return"`) genügt. |
| D8 | **⋯-Icon-Menü für beide Sekundäraktionen** | [grafiker] | **Verworfen**: Zähler (N) und Sichtbarkeit der Aktion sind genau Alex' Kritikpunkt — ein Menü würde ihn verschlimmern. |
| D9 | **Impuls-Chip bei bereits zugeordnetem Schlagwort** | [advocatus] als Blocker markiert (Verhaltensdefinition fehlt) | **Aufgelöst durch Datenlogik**: Stufe-3-Chips stammen per Definition aus `tier3_core_tags` = „noch ohne Sammlung"; nach Zuordnung wandert der Treffer via `refreshMatch` nach Stufe 1 (Test-Stub roadmap_114 Z.113 belegt genau dieses Umschichten). Verifizierung als Prüfauftrag (b2), keine Alex-Frage. |

---

## 4. Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

**A1 — Beispiel-Filme im Serien-Kontext: film-only oder kontextabhängig?**
Der Picker hängt in allen 4 Einstiegen, darunter Serien-Ansicht und NFO-Agent-Serie; der TMDb-`discover`-Endpunkt trennt movie/tv.
- **Empfehlung: jetzt film-only** (Button bleibt ehrlich „Beispiel-Filme"; die populärsten Filme erklären die Tag-Bedeutung auch bei Serien am besten; `ctx.media_type` existiert zwar, aber ein TV-Zweig verdoppelt API-Fläche, Cache-Keys und Tests für einen Nebeneffekt).
- **Trade-off:** Bei reinen Serien-Sammlungen (Terra X, Checker Tobi …) sind die Beispiele weniger repräsentativ; Serien-Awareness als ROADMAP-Punkt nachziehen.
- **Entscheidungspunkt für Alex:** „Beispiel-Filme erst mal nur mit Film-Beispielen — okay, oder willst du im Serien-Kontext von Anfang an Beispiel-Serien?"
*(Reversibilität: hoch — der TV-Zweig ist später additiv nachrüstbar.)*

Darüber hinaus: **keine weiteren offenen Richtungsfragen an Alex** — Scope Option 3 ist entschieden und alle übrigen aufgeworfenen Punkte (D2, D4, D5, D9, Rate-Limit-Höhe) sind mit begründetem Default auflösbar und unter (b) als Prüfaufträge hinterlegt.

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

1. **Test-Scan komplettieren [advocatus, nicht raten]:** Vor dem Bauplan **alle** `tests/frontend/roadmap_11x`-Dateien (insb. `roadmap_111_*`, nicht im Faktenpaket ausgebreitet) scannen auf: harte `textContent`-Assertions, `querySelectorAll('.mw-collection-*')`-Selektormengen, Fetch-Zählungen (`calls.length`, `deepEqual` Request-Pfade), `parseGenres`/`parseGenresInput`-Aufrufe.
2. **Impuls-Chip-Dedup verifizieren:** Bestätigen, dass `tier3_core_tags` nach `refreshMatch` bereits zugeordnete Tags verlässt (Stufe-1-Aufstieg; roadmap_114 Z.113-Stub-Verhalten) — damit „bereits zugeordneter Impuls" konstruktionsbedingt nicht vorkommt; Edge-Fall prüfen, wenn der Nutzer im offenen Dialog zuordnet und zurückkehrt.
3. **Unantastbare Testverträge in den Bauplan gießen [advocatus Map]:** Mount/Öffnen = 0 bzw. exakt 1 `/api/collections`-Request (roadmap_112 Z.300/315/563/964; roadmap_114 Z.66/97/268); Impuls-Klick = 0 fetches; bestehende Suggest-Chip-POST-Semantik (Z.79–82) und Dialog-Fluss (Z.118–127) nicht anfassen; keywords-btn **Text exakt lassen** (Z.70) — Umzug nur per ID/Klasse. Koordiniert mit-update im selben PR: Kontrast-/focus-visible-Selektormengen (roadmap_112 Z.240–243/1269–1308), index.html-Dialog-Markup-Prüfung (roadmap_114 Z.102–104), ggf. SUG-Fixtures nach Theme-Split.
4. **Preview-Endpunkt-Härtung [advocatus]:** exakter `name.casefold() == tag.casefold()`-Match über **alle** `/3/search/keyword`-Kandidaten (0 → `no_exact_match`; >1 exakte → nicht raten, ablehnen/leer mit Grund); drei getrennte Antwortzustände; `limit`-Cap 1–8; eigener Rate-Limit-Bucket + eigener `threading.Lock` (Default-Empfehlung 10/min analog `SUGGEST_ITEMS`, reale TMDb-Calls pro Request vorher zählen); Tag-Validierung per `_NAME_CONTROL_RE` + Längen-Cap, Unicode erlaubt, Binnen-Leerzeichen erhalten; `language=de-DE` konstant (kein User-Input); leere Titel ausfiltern, Jahr nur aus `release_date`-Erstfeld (4 Ziffern); TTL-Cache (~3600 s / ~128 Einträge) **nur Prozessspeicher, kein Disk**, Key = normalisiertes casefold-Tag (+ `media_type`, falls A1 anders fällt), Lock nie während TMDb-Abruf halten; `sanitize_secret_text` in **jedem** Fehlerpfad (Log + Response), da `api_key` in URLs steckt (mw_metadata Z.2058/2072-Präzedenz); prüfen, ob ein bestehendes TTL-Cache-Muster mit Lock wiederverwendbar ist.
5. **XSS-Grenze:** Beispiel-Film-Titel ausschließlich via `createColEl`/`textContent`; kein `innerHTML` mit TMDb-Daten; keine `title`-Attribut-Injektion; Recherche-/TMDb-Links (falls später) nur aus validierter numerischer ID + `rel="noopener noreferrer"`.
6. **Theme-Split Dystopie/Apokalypse + `disaster movie` [advocatus, kritisch]:** (a) **keine** Migration von `data/collections/*.json`; (b) Tag-Werte `dystopia`/`post-apocalyptic`/`apocalypse` bleiben gültig und unverändert — nur Namens→Theme-Zuordnung und Vorschläge ändern sich; (c) `TAG_DE_HINTS` += `apocalypse=Apokalypse` (ggf. `post-apocalyptic`); (d) **Bestandsaufnahme**: existierende Profile mit diesen `match_tags` auf dem NAS/dev-Data prüfen, damit Alex' „Apokalypse"-Sammlung nachweislich keine Treffer verliert; (e) Split-Folge für späteren Emby-Import (#113) in `ROADMAP.md` notieren.
7. **A11y-Details am echten Code entscheiden:** genau ein Steuerelement trägt `aria-expanded` (Input-Variante mit dekorativem Button vs. Button-Trigger — [advocatus] Optionen a/b, Mischung verboten); Esc schließt zuerst die Beispiel-Filme-/map-Aufklappung, nicht den Dialog (Dialog-Tastaturfalle gegenprüfen); Fokus bleibt nach Schließen am Trigger; Ladezeile `role="status"`/`aria-live="polite"` (Präzedenz `iStat` Z.1527); Kontrast-Pflichtmatrix von [grafiker] §5 **automatisiert messen** lassen (5 Themes × neue Paare; heikel: `--text-muted` auf `--collection-suggest-bg`/`--collection-surface-bg` in `deep-space`; Chevron-Icon ≥3:1 non-text); ⚡-SVG in forced-colors prüfen.
8. **Layout-Handtests (grafiker' Unsicherheiten):** Wizard-Spaltenbreite empirisch bei 360/480/700px (Header-Umbuch); Dialog-Höhe auf 13"-Notebook (Beispiel-Filme-Aufklappung vs. Body-Scroll — ggf. Dialog-`max-height`); sehr lange Chips vs. Combobox-Zeile; Feldhilfe-Position (über/unter Input); Google-Query-Template im Handtest optimieren (`"<name>" movie keywords`-Variante); TMDb-Sortierfeld der Beispiele verifizieren (`popularity.desc` laut Dossier — im Response prüfen).
9. **suggest-rules-API additiv halten:** neue Felder (`description`-Input, `suggested_word_terms`, Geschwister-Tags) statt Semantikänderung an `suggested_tags`/`suggested_terms` (Teststub roadmap_114 Z.152); Wortzerlegung „Adrenalin & Wahnsinn" über `&`/`,`/`-`/Leerzeichen + Stoppwortfilter, **lokal** rechnen (Beschreibung nie in die TMDb-`probes[:2]`-Suche einspeisen); deterministische Katalog-Reihenfolge.
10. **parseGenresInput-Faltung:** nur Dedup-**Key** falten (casefold + Unicode-Bindestriche `\u2010-\u2015\u2212` + Leerzeichen), Anzeige-Wert unverändert (Roundtrip-Treue); gegen Backend `normalize_display_tag`/`_HYPHEN_RE`/`_WS_RE`/NFKC angleichen; **globalen** Effekt auf alle Genre-Felder (Wizard, exclude_genres, ctx.genres, `formatGenresValue`) im Bauplan/PR-Kopf explizit ausweisen.
11. **Neue Akzeptanztests (es prüft, dass …):** Impuls-Chip-Klick öffnet das Zuordnungsfenster vorgefokettet **ohne** `/api/collections`-Request; Beispiel-Filme laden erst nach Klick; `pandemic` vs. `pandemics` matcht nicht unscharf; Genre-Dedup „Science-Fiction" == „Science Fiction"; bestehende „Apokalypse"-match_tags behalten ihre Treffer; neue Kontrast-/Fokus-Selektoren in der 5-Theme-Matrix grün.
12. **Projekt-Pflichten nicht vergessen:** nach Codeänderungen `scripts/refresh_graphify.sh`, `STAND.md`/`ROADMAP.md`-Pflege laut Projektblock (dieses Doku-Artefakt ist geschrieben; Committung erst nach Alex-Go via `repo-operator`).

---

## 5. Quellen, Referenzen & Lizenzen

- **Binnenquellen:** `marktrecherche.md` (paraphrasierte, nicht vertrauenswürdige Web-Vergleichsdaten; keine Drittanbieter-Screenshots im Repo), verifizierter Worktree-Code (`nfo_editor.js` Z.110–128/1507–1638/2526–2995, `style.css` Z.5363–5520/5906–5942, `collection_matcher.py` Z.24–79/216–263, `system_api.py` Z.1252–1295, `mw_metadata.py` Z.2062–2078, Tests `roadmap_112/114`, `index.html` Z.2270–2310). `docs/designsprache.md` existiert nicht im Worktree — [grafiker] hat explizit dagegen transparent gemacht und mit Faktenpaket-Tokens gearbeitet.
- **Designmuster (nur Inspiration/Pattern, kein kopierter Code/Asset):** IBM Carbon Combobox, Material/Vaadin Chevron-Affordanz, Linear/Notion Kontext-Chips, Letterboxd/TMDb Tag-Preview. Keine Assets/Icons/Fonts übernommen — Chevron/⚡ als selbst erzeugte Inline-SVGs, ↗ als Unicode-Glyphe (bestehendes „FSK suchen ↗"-Muster).
- **Abhängigkeiten:** **0 neue** (Python-Bordmittel + Vanilla JS/CSS). TMDb API v3 bereits integriert und lizenziert (nicht-kommerziell, Attribution vorhanden); flüchtiger Prozess-Cache zulässig, **keine Disk-Persistenz** fremder TMDb-Daten [advocatus: sonst Lizenz-/DSGVO-Frage].
- **Offene Lizenzfragen:** keine — kein Blocker.

---

## 6. Executive Recommendation für den Bauplan

**Empfehlung:** Option 3 als **ein Briefing mit fünf Etappen** bauen, sortiert nach Risiko:

1. **Terminologie + Kopfzeile + ▾-Chevron + Feldhilfe** (nur Frontend-Text/Layout, geringes Risiko, löst Alex' Beobachtung 1 sofort).
2. **Themen-Impuls-Chips** (eigene Klasse/Container, `focusTag`, 0 fetches — löst „man sieht nicht, was man machen kann" ohne Wildwuchs).
3. **Beispiel-Filme-Endpunkt + UI** (größte neue Fläche: Härtungsliste b4/b5 anwenden; **vor Etappe 3 A1 mit Alex klären**).
4. **Regel-Editor**: neue Labels, Tipp-Zeile, Recherche-Links, additiv erweiterte `suggest-rules`-Vorschläge.
5. **Katalog-Korrekturen zum Schluss**: `disaster movie`, Dystopie/Apokalypse-Split (nach Bestandsaufnahme b6), `parseGenresInput`-Faltung — bewusst zuletzt, weil sie die bestehenden Test-Fixtures und Alex' Datenbestand am ehesten berühren.

**Warum diese Reihenfolge:** Etappen 1–2 liefern den größten Alltagssprung für null neue API-Fläche; Etappe 3 trägt fast das gesamte Sicherheits-/Rate-Limit-Risiko und braucht die A1-Entscheidung; Etappe 5 ist datenrückwärtskompatibilitätskritisch und profitiert von einem sonst grünen Teststand.

**Menschlicher Engpass (ehrlich getrennt):** Die KI-Umsetzung je Etappe ist schnell; der Engpass liegt bei Alex — Review der neuen deutschen Texte am echten Schirm (Handtest 360–700px, 5 Themes), die A1-Entscheidung vor Etappe 3, und die Freigabe der Split-Bestandsaufnahme (b6) vor Etappe 5. Ein Durchstich aller fünf Etappen ohne dazwischenliegende Handtests ist nicht empfohlen.

**Größtes Restrisiko bei Nichtbeachten:** Impuls-Chips in der bestehenden Chip-Klasse (sprengt roadmap_114 Z.67–68 und legt real Roh-Tag-Sammlungen an) und ein „first result"-Keyword-Match (zeigt still die falschen Beispiel-Filme — genau der *pandemic*-Fehltritt, den Alex melden würde).
