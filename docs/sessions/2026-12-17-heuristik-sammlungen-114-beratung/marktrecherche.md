# Markt-, Datenbank- & UX-Dossier: Heuristische Sammlungs-Vorschläge (`ROADMAP #114` Vorstufe ohne KI)

> Erstellt am `2026-12-17` als verifizierte Faktenbasis für den Offline-Headless-Lauf des Kreativteams (`Modus: beratung`). Alle externen Web-Befunde sind als paraphrasierte, nicht vertrauenswürdige Vergleichsdaten destilliert; keine Drittanbieter-Screenshots im Repository gespeichert.
> *(Hinweis Mobbin-Connector: Mobbin MCP meldete in dieser Sitzung ein Plan-Limit `requires a paid plan`, daher stützen sich die UI-Präzedenzfälle auf dokumentierte Web-/Desktop-Produktmuster und den bestehenden Medienwerkzeug-Code.)*

---

## 1. Live-Realitätstest an echten, brandneuen 2026er-Filmen (TMDb-Messung vom 17.12.2026)

Alex hat per Inbox-Screenshot drei reale aktuelle Film-Releases aus dem Jahr 2026 als Prüfstein mitgegeben, ergänzt um eine Kontrollstichprobe von 6 brandneuen Kino-/Streaming-Starts aus November/Dezember 2026 (1 bis 30 Tage alt). Abgefragt wurde exakt der bestehende TMDb-Endpunkt `/3/movie/{id}?language=de-DE&append_to_response=release_dates,keywords`:

### A. Die 3 Filme aus Alex' Inbox-Screenshot

| Inbox-Release / Titel | TMDb-ID & Start | FSK (DE) | TMDb-Genres (`de-DE`) | TMDb-Keywords (`keywords.keywords`, EN) | Deutscher Plot (`overview`, `de-DE`) | Erkenntnis für die Heuristik |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`The Only Living Pickpocket in New York`** (`2026`, AV1) | `1458099` · `2026-10-16` | `6` | `Drama`, `Thriller`, `Krimi` | **5 Keywords:** `new york city`, `pickpocket`, `independent film`, `nyc subway`, `tragic` (`belongs_to_collection: null`) | **412 Zeichen** vorhanden (*„Der alternde Taschendieb Harry Lehman … wertvollen USB-Stick stiehlt … skrupellose Mafiafamilie am Hals …“*) | Selbst ein kleinerer Indie-Film hat 2 Monate nach Start 5 Keywords + deutschen Plot. **Wichtig:** Das Motiv *Mafia* steht im deutschen Plot (*„Mafiafamilie“*), nicht in den englischen Keywords → **TMDb-Keywords + deutscher Plot ergänzen sich gegenseitig!** Zudem ist `independent film` ein formales Meta-Keyword, kein Inhaltsthema. |
| **`Stop! That! Train!`** (`Stop.That.Train.2026`, H.264) | `1541560` · `2026-06-12` | `12` | `Action`, `Komödie` | **15 Keywords:** `post-traumatic stress disorder (ptsd)`, `drag queen`, `stewardess`, `female friendship`, `train`, `campy`, `lgbt`, `runaway train`, `disaster movie`, `black lgbt`, `action comedy`, `best friends`, `female president`, `gay interest`, `musical number` | **476 Zeichen** vorhanden (*„Die besten Freundinnen und Zugbegleiterinnen Tess und DeeDee … Glamazonian Express … katastrophale Stormaganza … Hochgeschwindigkeitszug …“*) | Paradebeispiel, warum **reine Genres (`Action, Komödie`) blind** sind, während **TMDb-Keywords** sofort scharfe Sammlungs-Treffer liefern (`disaster movie` → *Katastrophenfilme*, `train`/`runaway train` → *Zug-Filme*, `lgbt`/`drag queen`/`campy` → *Queer / Camp*). |
| **`Pressure`** (`2026`, BluRay H.265) | `1318413` · `2026-05-28` | `12` | `Thriller`, `Historie`, `Kriegsfilm` | **11 Keywords:** `weather forecast`, `world war ii`, `metereologist` *(sic!)*, `d-day`, `historical drama`, `1940s`, `clinical`, `extreme weather`, `matter of fact`, `unexpected problems`, `high‑stakes mission` *(enthält Unicode `U+2011` Non-Breaking Hyphen!)* | **701 Zeichen** vorhanden (*„England, Juni 1944: Unter dem Oberbefehl von US General Dwight D. Eisenhower (Brendan Fraser) steht die größte See-Invasion … Normandie … richtigen Wetter …“*) | **Drei Gold-Befunde:** 1. Obwohl es ein reales historisches Ereignis (Eisenhower / D-Day 1944) ist, fehlt das explizite Keyword `based on a true story` — dafür greifen `Genre: Historie` + Keywords `world war ii`, `d-day`, `historical drama`. 2. Community-Tippfehler (`metereologist` statt `meteorologist`). 3. Nicht-ASCII-Bindestrich `U+2011` in `high‑stakes mission` → **Unicode-NFKC- & Bindestrich-Normalisierung Pflicht!** |

### B. Kontrollstichprobe extrem frischer Starts (1–30 Tage alt, Nov/Dez 2026)

- **`Avengers: Doomsday`** (`2026-12-16`, **1 Tag alt**): Genres `Science Fiction, Action, Abenteuer` · **7 Keywords** (`superhero`, `based on comic`, `sequel`, `superhero team`, `marvel cinematic universe (mcu)`, `team up`, `multiverse`) · Plot 265 Z.
- **`Dune: Part Three`** (`2026-12-15`, **2 Tage alt**): Genres `Science Fiction, Abenteuer` · **10 Keywords** (`based on novel or book`, `religious war`, `sequel`, `space`, `planet`, `desert`, `space opera`, `space adventure`) · Plot 697 Z.
- **`Im Namen der Anderen`** (`2026-12-11`, **6 Tage alt**): Genres `Mystery, Thriller, Krimi` · **5 Keywords** (`corruption`, `mind game`, `psychological`, `slow burn`, `suspenseful`) · Plot 213 Z.
- **`Bad Day`** (`2026-12-11`, **6 Tage alt**): Genres `Komödie` · **3 Keywords** (`duringcreditsstinger`, `mother daughter relationship`, `action comedy`) · Plot 296 Z.
- **`Recep Ivedik 8 Teil 1`** (`2026-12-11`, **6 Tage alt**, türkische Komödie): Genres `Komödie` · **1 Keyword** (`absurd`) · deutscher Plot **487 Zeichen**!
- **`Die Tribute von Panem: Sunrise on the Reaping`** (`2026-11-18`, **29 Tage alt**): Genres `Science Fiction, Action, Abenteuer` · **10 Keywords** (`dystopia`, `post-apocalyptic future`, `prequel`, `based on young adult novel` …) · Plot 201 Z.

**Fazit der Live-Messung für neue Releases:**
1. Internationale und deutschsprachige Kinostarts/große Streaming-Titel haben **bereits am Startwochenende 5–15 TMDb-Keywords**.
2. Kleinere oder fremdsprachige Neuerscheinungen (*Recep Ivedik 8*, Nischen-TV-Filme, Mediathek-Dokus) haben zum Start teils nur `0–2` Keywords, verfügen aber fast immer bereits über **Genres + deutschen Beschreibungstext (`overview`) + Dateinamen/Titel**.
3. TMDb enthält häufig **formale Rausch-Keywords** wie `duringcreditsstinger`, `aftercreditsstinger`, `sequel`, `prequel`, `independent film`, `based on novel or book`, `fiction`, die für thematische Ähnlichkeit **zwingend auf eine Stoppwort-Liste** gehören.

---

## 2. Vergleichbare Lösungen am Markt (Table Stakes vs. Bloat)

| Lösung / Produkt | Wie funktionieren Sammlungs-Regeln dort? | Stärke (Was lernen wir?) | Schwäche / Anti-Pattern (Was vermeiden wir?) |
| :--- | :--- | :--- | :--- |
| **1. Kometa (ehem. Plex Meta Manager)** | Externe Python/YAML-Engine, die `tmdb_keyword` (IDs/Begriffe), `genre`, Altersfreigabe (`content_rating`) und Jahr kombiniert (`all` = UND / `any` = ODER) und statische Sammlungen in den Medienserver schreibt. | Beweist, dass **Genre + TMDb-Keyword + Altersfreigabe** der De-facto-Goldstandard für thematische Sammlungen (*Weihnachten*, *Katastrophenfilme*, *Cyberpunk Action*) ohne KI ist. | **YAML-Hölle & Autopilot-Zwang:** Nutzer müssen numerische TMDb-Keyword-IDs heraussuchen; ein Fehl-Filter müllt sofort hunderte Filme voll, weil es kein interaktiver 1-Klick-Vorschlag beim Import ist. |
| **2. Plex Smart Collections (nativ)** | Live-Datenbankfilter im Web-UI (`Match all / any`: Genre, Jahr, FSK, Regisseur, Benutzer-Tags). | Verständliche Satz-Logik (*Genre enthält … UND FSK ≤ 12*), Live-Treffervorschau. | Kennt **keine TMDb-Keywords** out-of-the-box; verschachtelte UND/ODER-Regelgruppen überfordern Gelegenheitsnutzer schnell. Emby besitzt nativ **keine** vergleichbaren dynamischen Smart-BoxSets (Emby Auto-BoxSets gruppiert nur TMDb-Filmreihen/`belongs_to_collection`). |
| **3. Jellyfin Plugins (`Auto Collections` / `SmartLists`)** | Regelbasierte Sammlungen über Genre/Studio/Tags (`Auto Collections`) bzw. externe Listen wie TMDb/MDBList/Trakt (`SmartLists`). | Einfache Tag-/Genre-Kombinationen für wiederkehrende Themen-Sammlungen. | Entweder boolesche Text-Syntax (`STUDIO "Marvel" OR TAG "mcu"`) für Technik-Profis oder Abhängigkeit von Drittkonten. |
| **4. tinyMediaManager (tMM)** | Desktop-Metadaten-Manager: Lädt TMDb-Keywords beim Scrapen mit; hat Filter-/Renamer-Regeln, schreibt Keywords standardmäßig als `<tag>` in NFOs. | Sofortiger Metadaten-Abruf beim Einpflegen eines einzelnen Films. | **Emby-`<tag>`-Falle:** Schreibt man alle 15 ungefilterten englischen TMDb-Keywords als `<tag>` in die `.nfo`, importiert Emby jedes einzelne (`duringcreditsstinger`, `metereologist`, `nyc subway`) dauerhaft in Embys globale Tag-Ansicht! |
| **5. Linear / moderne Triage-Chips & Apple Music Smart Playlists (UI-Referenz)** | Linear zeigt kontextuelle **Vorschlags-Chips** (gestrichelt / ruhig abgesetzt, 1 Klick zum Übernehmen) mit kurzer Begründung; Apple Music nutzt Formular-Regelzeilen. | **Vorschlags-Chips mit „Warum“-Hinweis (Explainability)** direkt am Tag-/Sammlungs-Feld kosten 0 Extra-Klicks, wenn man sie ignoriert, und nur 1 Klick, wenn sie passen. | Verschachtelte Regel-Baukästen (`(A OR B) AND NOT (C OR D)`) in kleinen Dialogen brechen für Nicht-Programmierer sofort zusammen. |

---

## 3. Bewertung externer Datenbanken & Schnittstellen (inkl. Lizenz & Aufwand)

1. **TMDb REST API v3 (`/3/movie/{id}` & `/3/tv/{id}` mit `append_to_response=...,keywords`) — BEREITS ANGEBUNDEN:**
   - **Status im Medienwerkzeug:** `TMDB_API_KEY` und TMDb-Attribution sind bereits produktiv integriert (`gui/mw_metadata.py`).
   - **Technik & Kosten:** `0` zusätzliche HTTP-Requests, da `keywords` per Komma an das ohnehin laufende `append_to_response=release_dates` (Film) bzw. `append_to_response=content_ratings` (Serie) angehängt wird. *(Wichtige API-Asymmetrie: Bei Filmen liegt die Liste unter `data["keywords"]["keywords"]`, bei TV-Serien unter `data["keywords"]["results"]`; zusätzlich liefert `/3/movie/{id}` die numerische Keyword-`id` + englischen `name`.)*
   - **Lizenz:** TMDb API Terms of Use — kostenlos für nicht-kommerzielle Nutzung bei sichtbarer TMDb-Quellenangabe (im Medienwerkzeug bereits vorhanden).
2. **TheTVDB API v4 (`/v4/series/{id}/extended` -> `tags`) — BEREITS ANGEBUNDEN:**
   - **Status:** `TVDB_API_KEY` ist bereits für Serien angebunden (`gui/mw_metadata.py` Z. 2060). `extended` liefert optional englische `tags` (Setting, Genre-Subtypen, Themen) ohne Zusatz-Call.
3. **Wikidata (`P921` Hauptthema / `P136` Genre via TMDb-ID `P4947` / IMDb-ID `P345`):**
   - **Vorteil:** CC0-Lizenz (Public Domain), kein API-Key, deutsche Labels verfügbar.
   - **Nachteil:** Zusätzlicher externer Netzwerk-Hop (MediaWiki/SPARQL-Endpunkt mit striktem User-Agent- & Rate-Limit-Regime, teils 300–1500 ms Latenz) und bei neuen 2026er-Filmen (*Stop! That! Train!*, *Pickpocket*) ist `P921` fast immer leer, während TMDb-Keywords bereits gefüllt sind. *(Bereits separat in `ROADMAP #109` als späterer Doku-Fallback vermerkt.)*
4. **MDBList / Trakt / Letterboxd / IMDb:**
   - **MDBList:** Aggregiert TMDb/IMDb/Trakt, erfordert aber einen **zusätzlichen persönlichen API-Key** (Freemium/Patreon-Limits) — unnötige Hürde für Alex.
   - **IMDb / Letterboxd:** Kein freier öffentlicher Keyword-API-Zugang (Scraping verstößt gegen ToS / instabil; offizielle IMDb-APIs via AWS Data Exchange kostenpflichtig).

---

## 4. Bibliotheken vs. Python-Bordmittel (Lizenz- & Abhängigkeitsprüfung)

Aktuelle `requirements.txt` im Medienwerkzeug ist extrem schlank (`Flask`, `Werkzeug`, `Flask-Cors`, `send2trash`, `waitress`, `packaging` — `0` NLP-/Fuzzy-Pakete):

| Option | Lizenz | Bewertung für Heuristik-Matching |
| :--- | :--- | :--- |
| **Python-Standardbibliothek (`unicodedata`, `re`)** | PSF-Lizenz (Bordmittel, `0` neue Pakete) | **Klar bevorzugt:** Unicode-NFKC-Normalisierung, Vereinheitlichung aller Unicode-Bindestriche (`\u2010`–`\u2015`, `\u2212` → `-`), Umlaut-/Casefolding und Wortgrenzen-/Wortstamm-Präfix-Matching (`weihnacht*` trifft *Weihnachten*, *Weihnachtsfilm*, *Vorweihnachtszeit*) sind deterministisch, in `< 1 ms` ausführbar, 100 % erklärbar und brauchen kein neues Gate-A2-Docker-Image. |
| **`snowballstemmer`** | BSD-3-Clause (reines Python) | Optional für algorithmisches DE/EN-Stemming, bringt gegenüber gezielten Wortstamm-Präfixen bei 30–60 kuratierten Themen aber kaum Mehrwert und kann Über-Stemming erzeugen. |
| **`rapidfuzz`** | MIT-Lizenz (C++-Erweiterung) | Für Tippfehler-Toleranz stark, erfordert aber binäre Wheels im NAS-/Gate-A2-Docker-Image und erzeugt bei kurzen Keywords (*train* ↔ *brain*/*rain*) gefährliche Falsch-Positive. Für Sammlungs-Vorschläge ist **präzises Token-/Präfix-Matching besser als unscharfes Edit-Distance-Matching**. |
