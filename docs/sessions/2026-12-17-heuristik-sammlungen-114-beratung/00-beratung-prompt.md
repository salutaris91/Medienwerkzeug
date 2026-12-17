# Kreativteam-Beratung (`ROADMAP #114` Heuristik-Stufe): Intelligente Sammlungs-Vorschläge ohne KI (Genres, TMDb-Keywords, Leitplanken & Praxistest an neuen 2026er-Filmen)

## 1. Modus & zu konsultierende Rollen

- **Modus:** `Modus: beratung` (ausschließlich Vorab-Beratung mit Rohoutputs + `synthese.md`; **kein** technisches `briefing.md` schreiben, **keine** `Erlaubte Dateien` raten, und **niemals** `rechercheur` oder `repo-operator` aufrufen!).
- **Pflicht-Konsultation:** Konsultiere genau diese vier schreibgeschützten Rollen und übergib jeder Rolle das vollständige Faktenpaket aus Abschnitt 2 & 3 (inkl. Pfad zu `marktrecherche.md`), damit kein Subagent das Repository flächig neu absucht:
  1. `produktberater`
  2. `grafiker`
  3. `advocatus`
  4. `scout`

---

## 2. Auftrag & Fragestellung von Alex (in seinen Worten)

Alex möchte im Medienwerkzeug beim Einpflegen von Filmen (und perspektivisch Dokus/Serien) passende **Sammlungen (Emby-Collections)** vorschlagsweise steuern — **zuerst rein heuristisch (ohne KI)**, während die KI-Stufe bewusst nach hinten gestellt wird:

> **Alex (Impuls 1):** „Ich habe vielleicht eine aktuelle Idee, wie wir Filme vorschlagsweise mit Kollektionen im Medienwerkzeug steuern können, und zwar wenn wir für Kollektionen jeweils immer die Genres raussuchen, die dazu passen könnten. Klar, das wird dann zum Beispiel schwierig bei Silvester oder Weihnachten, aber bei anderen könnten wir vielleicht damit Erfolg haben. Oder wie siehst du das? Wie könnte man etwas, ich würde ja gerne da auch noch eine KI drüber sehen lassen, aber das im zweiten Schritt, wie könnte man das, sage ich mal, heuristisch erstmal lösen? Vielleicht gibt es ja auch eine Datenbank, die man anbinden kann oder so.“

> **Alex (Impuls 2 + Screenshot mit 3 brandneuen 2026er-Filmen):** „Das klingt sehr gut. Kannst du die Fragen vielleicht mal ans Kreativteam spielen, auch gegebenenfalls mit Recherche, wenn notwendig? Das Thema KI können wir dann ja auch ein bisschen weiter hinten anstellen. Und wir sollten mal für so ein paar neuere Filme, die gerade erst rausgekommen sind – ich schicke dir mal einen Screenshot anbei –, auch gucken, ob das da auch gut funktioniert.“

Die 3 brandneuen 2026er-Filme auf Alex' Smart-Inbox-Screenshot sind:
1. `The.Only.Living.Pickpocket.in.New.York.2026.German.DL.1080p.DV.HDR.WEBRip.AV1-WOTT`
2. `Stop.That.Train.2026.German.DL.EAC3.1080p.WEB.H264-ViDEOTHEK`
3. `Pressure.2026.German.AC3.DL.1080p.BluRay.H265-ODEON`

---

## 3. Verifiziertes Faktenpaket (Live-TMDb-Messung 2026 + Markt/UX + Codebase)

**WICHTIG (Strikte Pfad-Regel):** Arbeite ausschließlich innerhalb dieses Projekt-Worktrees:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114`
Greife niemals auf Pfade außerhalb dieses Worktrees zu (`external_directory` würde im Headless-Lauf zu `AUTO_REJECT` führen). Hinweis: Eine separate `docs/designsprache.md` oder `docs/ABLAUFPLAN.md` existiert in diesem Repo nicht; Design-Grundgesetz sind die 5 bestehenden CSS-Themes in `gui/static/style.css` (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light` mit WCAG-AA `>= 4,5:1`) sowie das Alltagssprache-Prinzip aus `ROADMAP #116`.

### A. Markt-, Datenbank- & Live-2026-TMDb-Dossier (Pflichtlektüre für alle 4 Rollen)
Lies zuerst und übergib allen 4 Subagenten die zentralen Befunde aus:
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/marktrecherche.md`

**Kurzfassung der Live-TMDb-Messung vom 17.12.2026 an Alex' 3 Filmen + 6 Dezember-Releases:**
1. **`The Only Living Pickpocket in New York` (`2026-10-16`, TMDb `1458099`, FSK `6`):**
   - Genres (`de-DE`): `Drama, Thriller, Krimi` · Keywords (5, EN): `new york city`, `pickpocket`, `independent film`, `nyc subway`, `tragic` · Deutscher Plot (412 Z.): enthält u. a. *„Taschendieb“*, *„New York“*, *„skrupellose Mafiafamilie“* (Motiv *Mafia* steht im deutschen Plot, nicht in den englischen Keywords!).
2. **`Stop! That! Train!` (`2026-06-12`, TMDb `1541560`, FSK `12`):**
   - Genres (`de-DE`): `Action, Komödie` (völlig generisch!) · Keywords (15, EN): u. a. `disaster movie`, `train`, `runaway train`, `action comedy`, `drag queen`, `campy`, `lgbt`, `musical number` · Deutscher Plot (476 Z.).
3. **`Pressure` (`2026-05-28`, TMDb `1318413`, FSK `12`):**
   - Genres (`de-DE`): `Thriller, Historie, Kriegsfilm` · Keywords (11, EN): `weather forecast`, `world war ii`, `metereologist` *(Community-Tippfehler!)*, `d-day`, `historical drama`, `1940s`, `extreme weather`, `high‑stakes mission` *(enthält Unicode Non-Breaking Hyphen `U+2011`!)* — **aber kein** explizites `based on a true story`, obwohl es um Eisenhower & D-Day Juni 1944 geht!
4. **Extrem frische Starts (1–6 Tage alt, Dez. 2026):** Große Releases (*Avengers: Doomsday* 16.12., *Dune: Part Three* 15.12., *Im Namen der Anderen* 11.12.) haben bereits **5–10 Keywords** am Starttag; fremdsprachige/kleinere Starts (*Recep Ivedik 8* 11.12.) teils nur `1` Keyword (`absurd`), aber **487 Zeichen deutschen Plot**; *Bad Day* (11.12.) trägt das Meta-Rausch-Keyword `duringcreditsstinger`.

### B. Verifizierte Kernstellen in der Medienwerkzeug-Codebasis (alle Pfade im Worktree)

1. **Bestehende Sammlungs-Infrastruktur (`#112` & `#113` bereits live auf Alex' NAS mit Emby `4.9.5.0`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/ROADMAP.md` (Z. 2748–2865: `#112`, `#113`, `#114`, `#116`).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/core/collections.py` (Z. 1–360): Gehärteter Store `data/collections/<uuid>.json` mit UUID-v4, `realpath`-Confinement, Lock-Hierarchie, Feldern `id`, `name`, `description`, `tmdb_collection_id`, `emby_id`, `sync_state`, `cover_artwork_id`, `backdrop_artwork_id`, `items[]` (kanonischer Reverse-Index auf NFO-Pfade). Aus Emby importierte Sammlungen auf Alex' NAS heißen u. a. *Weihnachten*, *Doku - Entdeckung der Welt (ÖR)*, *Doku - Checker Tobi*, *Doku - Afrika*.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/api/system_api.py` (Z. 1198–1460): `/api/collections`-Endpunkte + Emby-Sync/Import.
2. **Metadaten-Abruf & NFO-Erzeugung (`gui/mw_metadata.py` & `gui/core/nfo_mutation.py`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/mw_metadata.py`:
     - `fetch_show_nfo_data` (Z. 2060–2110): TVDB v4 `/series/{id}/extended` & TMDb TV `/3/tv/{show_id}?...&append_to_response=content_ratings` (TMDb-TV-Keywords lägen unter `data["keywords"]["results"]`).
     - `fetch_movie_nfo_data` (Z. 2111–2257): `manual`, `mediathek`, `ofdb` und TMDb `/3/movie/{movie_id}?...&append_to_response=release_dates` (Z. 2228 — liest bereits `genres` und `belongs_to_collection` als `tmdb_collection`, aber noch **keine** `keywords` unter `data["keywords"]["keywords"]`).
     - `resolve_mediathek_url_metadata` (Z. 3645–3850): Mediathek-HTML-Resolver (vgl. `#114` Punkt 3 KiKA *„Sonntagsmärchen: Die Sterntaler - Jetzt streamen!“*).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/core/nfo_mutation.py`: Schreibt/patcht `<set>` byte-schonend; schreibt aktuell **keine** `<tag>`-Elemente.
3. **Projekt-Scan & Dateinamen-Bereinigung (`gui/api/project_api.py`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/api/project_api.py` (Z. 470–510 & Z. 1954–2004): `/api/scan-project` und `/api/inbox/analyze` (`_scan_inbox_suggestions`). Schneidet Dateinamen mit ` - ` aktuell auf `parts[0]` (wodurch bei `Sonntagsmärchen - Die Sterntaler.mp4` nach `"Sonntagsmärchen"` statt `"Die Sterntaler"` gesucht wird, siehe `ROADMAP #114` Punkt 2).
4. **Frontend-Sammlungs-Picker & TMDb-Vorschlagsbanner (`gui/static/`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/static/js/nfo_editor.js` (Z. 1540–1700 & Z. 2201–2480): `renderCollectionsPicker` (bereits in allen **4 Einstiegen** eingebunden: Film-Assistent Schritt 2, Doku-Assistent Schritt 2, Serien-Ansicht `#context-series`, NFO-Agent Film & Serie!) sowie die nativen `<dialog>`-Fenster `#collections-new-dialog` und `#collections-manage-dialog`.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/gui/static/js/film_wizard.js` (Z. 978–1085): `renderTmdbCollectionBanner()` + `applyTmdbCollectionSuggestion()` zeigt in Schritt 2 für echte TMDb-Filmreihen (`belongs_to_collection`, z. B. *Dune*, *Avengers*) ein 1-Klick-Banner *„TMDb schlägt vor: Sammlung ‚…‘“* und unterstützt Filmreihen-Carry-Over (*„Film 1 von N“*).

---

## 4. Konkrete Beratungsfragen an das Kreativteam

Alle Rollen werden ausdrücklich ermutigt, **offene Fragen, Unsicherheiten, Grenzen der Heuristik und konkrete Code-Prüfhinweise** für den späteren Bauplan klar auszusprechen statt glattzubügeln!

1. **Heuristik-Design & ehrliche Qualitätsbewertung (insb. an den neuen 2026er-Filmen):**
   - Wie bewerten wir die drei diskutierten Ansätze — bzw. wie sieht der klügste Schnitt aus?
     - *(Option A — Hybrid)* Kleines eingebautes kuratiertes DE↔EN-Themen-Lexikon (erkennt Sammlungsnamen/Themen wie *Weihnachten*, *Silvester*, *Märchen*, *Katastrophenfilme*, *Weltkrieg / Historie*, *Afrika*, *Weltall*, *Natur & Tiere* automatisch) **plus** optionale einfache Leitplanken pro Sammlung (*Medienart Film/Doku/Serie*, *Pflicht-/Ausschluss-Genres*, *max. FSK*, *eigene Suchwörter* + *Dateinamen-/Sendeplatz-Präfixe* wie *Sonntagsmärchen*, *Terra X*).
     - *(Option B — Rein manuelle Regeln)* Jede Sammlung wird ausschließlich vom Nutzer mit Genres/Stichwörtern gefüttert (kein eingebautes Lexikon).
     - *(Option C — Lernen aus vorhandenen Titeln / Fingerabdruck)* Gemeinsame Genres/Keywords vorhandener Sammlungs-Filme automatisch ableiten — taugt das als Hauptmechanismus oder eher als kleiner „Regel-Vorschlag beim Bearbeiten einer bestehenden Sammlung“ (und warum)?
   - **Härtetest an den 2026er-Filmen:** Wie verhindern wir **Vorschlags-Spam (False Positives)** (z. B. wenn jemand nur Genre `Thriller` oder `Komödie` anwählt -> fast jeder Film triggert!) und wie fangen wir die 3 realen 2026er-Beobachtungen sauber auf (*Pickpocket*: Motiv im deutschen Plot statt englischem Keyword; *Stop! That! Train!*: 15 Keywords inkl. `disaster movie`, aber generische Genres; *Pressure*: Historie/D-Day ohne `based on a true story`, Tippfehler `metereologist`, Unicode-Hyphen `U+2011`; *Bad Day*: Meta-Keyword `duringcreditsstinger`; *Recep Ivedik 8*: nur 1 Keyword, langer deutscher Plot)?
   - Wo ziehen wir bewusst die **ehrliche Grenze zur späteren KI**, damit wir keinen fragilen Pseudo-KI-Regelmotor bauen?

2. **Datenbank-Entscheidung & die Emby-`<tag>`-Falle (speziell für `advocatus` & `produktberater`):**
   - Reichen **TMDb `append_to_response=...,keywords`** (Film & TV, 0 Zusatz-Requests) + **TheTVDB `tags`** (Serien) + **lokale DE-Titel/Plot/Dateinamen-Signale** (Mediathek/OFDb/ganz frische Starts) für die Heuristik komplett aus — oder gibt es irgendeinen triftigen Grund für eine zusätzliche externe API (Wikidata `P921`, MDBList)?
   - **Kritische Speicher-/Emby-Frage:** Sollen die englischen TMDb-Keywords überhaupt in die `.nfo` auf dem NAS geschrieben werden? *(Warnung: Schreibt man `<tag>` in die NFO, importiert Emby ungefiltert hunderte englische Roh-Tags wie `duringcreditsstinger` oder `metereologist` in Embys Benutzeroberfläche!)* Ist „nur flüchtig im Metadaten-Abruf für den Vorschlags-Matcher halten (bzw. getrennt von Emby-`<tag>`)“ die sauberere Lösung?
   - Welche Sicherheits-, Performance- und ReDoS-/Input-Grenzen gelten für benutzerdefinierte Suchwörter/Regeln in `data/collections/<uuid>.json` (z. B. **kein freies Regex** durch Nutzer, feste Array-/Längenlimits, Unicode-Normalisierung)?

3. **UI/UX: Ruhige Vorschlags-Chips & Alltagssprache statt „Filter-Baukasten-Monster“ (speziell für `grafiker` & `produktberater`):**
   - **Am Ort der Zuweisung (alle 4 Einstiege):** Heute gibt es in `film_wizard.js` `renderTmdbCollectionBanner` (nur für TMDb-Filmreihen bei `movie`) und darunter in `nfo_editor.js` `renderCollectionsPicker` (in Film, Doku, Serie, NFO-Agent). Wie verschmelzen wir **TMDb-Filmreihen-Vorschlag + Sendeplatz-Vorschlag (*Sonntagsmärchen*) + Themen-/Genre-Heuristik-Vorschläge** zu **einer einzigen, ruhigen Vorschlags-Zeile** direkt am `renderCollectionsPicker` (für *alle* 4 Einstiege!) — inklusive kurzer, alltagssprachlicher Begründung (*Explainability*, z. B. *„Weihnachten · Schlagwort“* oder Tooltip/Sublabel) und sauberem Verhalten bei Filmreihen-Queues (*„Film 1 von N“*)?
   - **Beim Einrichten/Verwalten einer Sammlung (`#collections-new-dialog` / `#collections-manage-dialog`):** Wie gestalten wir die optionalen Vorschlags-Regeln so einfach, dass Alex ohne Programmierwissen in 5 Sekunden versteht, was passiert (z. B. einklappbarer Block *„Automatisch vorschlagen bei…“* mit sichtbarer Erkennung aus dem Sammlungsnamen + wenigen klaren Pillen für Medienart, Pflicht-/Ausschluss-Genre, FSK-Grenze, Stichwörter — kein verschachtelter UND/ODER-Formeleditor)? Bitte mit konkretem Text-/HTML-Strukturvorschlag für unsere 5 Themes.

4. **Zusammenspiel mit `ROADMAP #114` (Sendeplatz-Präfixe & Altbestand) und Etappen-Schnitt (speziell für `produktberater` & `scout`):**
   - Sollen wir `ROADMAP #114` Punkt 1–3 (**Sendeplatz-Präfixe** wie *Sonntagsmärchen* / *Sechs auf einen Streich* / *Märchenperlen* / *Terra X*: Dateinamen-Präfix abtrennen für saubere TMDb-Werktitelsuche + 1-Klick-Sammlungsvorschlag) direkt in dieselbe Heuristik-Kette integrieren, weil beides denselben Vorschlags-Mechanismus nutzt?
   - Gibt es einen schlanken Quick Win für **bereits vorhandene / aus Emby importierte Sammlungen** (`#113`, z. B. Vorschau im Sammlungs-Dialog *„Würde aktuell X Titel aus deinem NAS-Bestand vorschlagen“* auf Basis vorhandener NFO-Genres/Titel/Plots, oder heben wir Bestands-Durchläufe für später / KI auf)?
   - Wie schneiden wir die Heuristik-Umsetzung (ohne KI!) in 1–2 saubere, risikoarme Gate-A2-Etappen?

---

## 5. Ergebnisformat, Informationsbedarf-Regel & strikte Grenzen

1. **Ungekürzte Einzelgutachten speichern:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/scout.md`
2. **Synthese speichern:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/synthese.md`
   - Pflichtbestandteile von `synthese.md`:
     1. Kernthesen je Rolle (klar `[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]` zugeordnet)
     2. Konsens im Team (Heuristik-Modell, Umgang mit neuen Releases, Datenbank/NFO-Strategie, UI-Integration, Etappen-Schnitt)
     3. Dokumentierter Dissens & verworfene Alternativen (mit Begründung)
     4. `## Offene Fragen & Prüfhinweise für den Bauplan` — zwingend getrennt in:
        - `(a) Richtungs- & Entscheidungsfragen an Alex` (nur echte Produkt-/Scope-Entscheidungen, die Alex selbst treffen muss; falls alles klar ist, explizit vermerken)
        - `(b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code` (konkrete technische Stellen, Edge-Cases und Invarianten, die der Host-Agent vor dem Bauplan im Code gegenprüfen muss)
     5. Quellen, Referenzen & Lizenzen (Compliance)
     6. **Executive Recommendation für Alex** (1. Empfehlung, 2. Kurzbegründung, 3. Trade-off/Risiko, 4. Alex-Entscheidung — **niemals** stellvertretend für Alex entscheiden!)
3. **Falls fundamentale Grundlagen komplett fehlen (nur bei Blindflug):** Schreibe statt eines spekulativen Zielartefakts ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114/docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/informationsbedarf.md` mit exakt `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` und stoppe.
4. **Grenzen:** Keine Codeänderungen, keine Edits außerhalb von `docs/sessions/2026-12-17-heuristik-sammlungen-114-beratung/*.md`, niemals Pfade außerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-heuristik-sammlungen-114` lesen oder referenzieren.
