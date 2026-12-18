# Markt-, Terminologie- & UX-Dossier: Sammlungs-Picker-Selbstverständlichkeit, Regel-Editor-Hilfen & 1-Klick-Schlagwort-Querschnitt (`ROADMAP #119`)

> Erstellt am `2026-12-18` als verifizierte Faktenbasis für den Offline-Headless-Lauf des Kreativteams (`Modus: beratung`). Alle externen Web-Befunde sind als paraphrasierte, nicht vertrauenswürdige Vergleichsdaten destilliert; keine Drittanbieter-Screenshots im Repository gespeichert.

---

## 1. Live-Beobachtungen aus Alex' Praxistest am 17.12.2026 (echte Filme & Screenshots)

Beim produktiven Einpflegen von *Stop! That! Train! (2026)*, *Train to Busan (2016)*, *The Only Living Pickpocket in New York (2026)*, *Kill the Boss (2011)*, *Otto – Der Film (1985)* und *Minority Report (2002)* auf `nas-ts` (`app.js?v=149`) traten fünf konkrete UX-/Terminologie- und Katalog-Reibungspunkte zutage:

1. **Stummes Sammlungs-Feld bei leeren Stufen 1 & 2 (*Stop! That! Train!*):**
   - Wenn für einen Film noch keine bestehende Sammlung matcht (`tier1_tag_matches` und `tier2_text_matches` leer), zeigt der Sammlungs-Block in Schritt 2 rechts übereinander gestapelt `Sammlungen verwalten…` und `Schlagwörter & Zuordnung (15)…` und darunter nur ein schmuckloses Textfeld `Sammlung suchen oder neu anlegen…` ohne Dropdown-Pfeil (`▾`).
   - Alex' Originalton: *„Unten muss man immer erst draufklicken, damit sich das irgendwie öffnet. Man sieht sozusagen bei dem Sammlungsteil nicht sofort, was man da so machen kann.“*
2. **Blinde Zuordnung englischer TMDb-Schlagwörter ohne Film-Querschnitt (*Train to Busan* → `pandemic`):**
   - Im Schlagwort-Fenster sah Alex `pandemic` und wollte es intuitiv seiner neuen Sammlung *Zombies* zuordnen. Erst ein Blick auf die realen Top-Filme hinter `pandemic` auf TMDb (`keyword/188973`: *Contagion 2011*, *Pearl 2022*, *Songbird 2020*, *Perfect Sense 2011*, *Carriers 2009* — überwiegend Seuchen-/Grippe-Dramen **ohne** Zombies!) zeigte, dass `pandemic` auf *Apokalypse* statt *Zombies* gehört.
   - Alex' Originalton: *„Man kann das gar nicht so prüfen, also braucht man ggf. einen Knopf, wo man als Übersicht dann mögliche weitere Filme sieht, so etwas wie einen Querschnitt.“*
3. **Versteckte englische Live-Suche & fehlende Nachbar-Vorschläge im Regel-Editor (*Adrenalin & Wahnsinn*):**
   - Beim freien Sammlungsnamen *„Adrenalin & Wahnsinn“* mit der Beschreibung *„Völlig überdrehte, selbstironische Action- und Adrenalin-Filme wie Crank oder Bullet Train“* schlug `suggest_rules_for_collection` lediglich `+ Adrenalin & Wahnsinn` als ganzes Begleitwort vor (weil `description` und bereits gewählte `match_tags` ignoriert wurden).
   - Zudem war am Eingabefeld `Schlagwort oder Begleitwort suchen / eingeben…` nicht erkennbar, dass (a) TMDb-Schlagwörter auf **Englisch** gepflegt sind, (b) ab 2 Buchstaben bereits eine **Live-Suche bei TMDb** läuft, (c) mehrere Begriffe per **Komma** auf einmal eingefügt werden können, und (d) ein schneller 1-Klick-Absprung analog zu `FSK suchen ↗` (auf TMDb / Google für englische Tags) hilfreich ist.
4. **Kaltstart-Vermischung `Dystopie` vs. `Apokalypse` + fehlendes `disaster movie`:**
   - In `gui/core/collection_matcher.py` fasste Zeile 34 `dystopie` und `apokalypse|endzeit` in einem gemeinsamen Thema zusammen — dadurch schlug *Minority Report* (`dystopia`) fälschlich `+ Apokalypse · Tag: dystopia` vor, obwohl Alex *Dystopie* und *Apokalypse* als zwei getrennte Sammlungen führt. Außerdem fehlte im Thema `disaster` das Zwei-Wort-Tag `disaster movie` (`Katastrophenfilm`).
5. **Doppeltes Genre beim Kombinieren zweier Provider (*Minority Report*):**
   - `Kombinieren (Beide Quellen)` lieferte `Science Fiction, Action, Thriller, Science-Fiction`, weil `parseGenresInput` in `nfo_editor.js` Bindestriche und Leerzeichen im Duplikat-Schlüssel nicht faltete (TMDb ohne Bindestrich, OFDb mit Bindestrich).

---

## 2. Vergleichbare UX- & Design-System-Muster (Table Stakes vs. Bloat)

| Muster / Referenz | Bewährte Lösung am Markt | Übertragung aufs Medienwerkzeug | Zu vermeidendes Anti-Pattern |
| :--- | :--- | :--- | :--- |
| **1. Multi-Select-Combobox Affordance (Carbon / Material / Vaadin / Linear)** | Text-Eingabefeld mit **explizitem Rechts-Chevron (`▾`)** als anklickbarem Aufklapp-Trigger (`aria-expanded`, dreht/wechselt bei offenem Menü) + präziser Platzhalter (*„Vorhandene Sammlung wählen oder neue eintippen…“*). | Macht sofort ohne Erstklick sichtbar, dass hinter dem Feld eine Auswahlliste vorhandener Sammlungen steckt **und** getippt werden kann. | Nacktes `<input type="text">` ohne `▾`, das wie ein reines Freitextfeld aussieht; oder schweres Multi-Checkbox-Modal statt leichtem Inline-Dropdown. |
| **2. Empty-Tier Contextual Chips (Linear Triage / Notion Tag Suggestions)** | Wenn noch keine fertige Kategorie matcht, aber starke Kontext-Signale im Dokument stecken, erscheinen maximal 2–3 klar als *Themen-Impuls* erkennbare Chips statt einer leeren Zeile — optisch klar getrennt von „fertige Sammlung direkt zuweisen“. | Wenn Stufe 1 & 2 leer sind, aber Stufe-3-Kern-Schlagwörter aus der Handlung vorliegen (z. B. `train · Zug` bei *Stop! That! Train!*), zeigen bis zu 3 dezente Chips diesen Einstieg und öffnen gezielt das Zuordnungs-Fenster für genau dieses Schlagwort (kein versehentliches Anlegen ungewollter Roh-Sammlungen!). | Ein Klick auf `train` legt ungefragt eine neue Emby-Sammlung namens `"train"` an (Gefahr von Sammlungs-Wildwuchs!). |
| **3. Inline Tag Sample Preview / „Querschnitt“ (Letterboxd Tag/List Preview, TMDb Keyword Discover)** | Kuratoren prüfen die reale Bedeutung eines Tags über **6–8 populäre Beispiel-Filme (Titel + Jahr)**, bevor sie eine Regel daran knüpfen. TMDb liefert dies nativ über `/3/search/keyword` + `/3/discover/movie?with_keywords={id}&sort_by=popularity.desc&language=de-DE`. | Ein schlanker Aufklapp-Button (z. B. `Beispiel-Filme ▾` / `Querschnitt ▾`) je Schlagwort-Zeile zeigt auf Abruf 6–8 bekannte Filme auf Deutsch direkt unter dem Tag an (mit In-Memory-TTL-Cache, `0` Requests ohne Klick). | Automatisches Vorabladen der Beispiel-Filme für alle 20 Tags beim Öffnen des Fensters (20× TMDb-Fan-out = Rate-Limit-Falle!). |
| **4. Persistente Feld-Hilfe & Recherche-Absprung (Modern Web Guidance `accessibility` & `forms` + bestehendes `FSK suchen ↗`)** | Kritische Eingabe-Hinweise (Sprache Englisch, Live-Suche, Komma-Liste) gehören als **persistenter Hilfetext** (`aria-describedby`) über/an das Eingabefeld, niemals nur in den verschwindenden `placeholder`; Identifier-/Tag-Suchfelder setzen `autocorrect="off" autocapitalize="none" spellcheck="false"`. | Kurzer 1-Zeilen-Klartexthinweis am Tag-Suchfeld + zwei vertraute Text-Links (`Auf TMDb suchen ↗`, `Auf Google suchen ↗`) im exakt gleichen Stil wie das bewährte `FSK suchen ↗` in Schritt 2. | Überfrachtete Erklär-Absätze oder Fachjargon wie *„Boolean OR-Matching gegen NFKC-normalisierte Tokens“*. |

---

## 3. Technische & Lizenz-Randbedingungen

- **0 neue Abhängigkeiten:** Reine Python-Bordmittel (`urllib`, `time`, `threading`, `collections.OrderedDict` für kleinen LRU/TTL-Cache) + Vanilla JS/CSS.
- **TMDb API v3 (`/3/search/keyword` & `/3/discover/movie`):** Bereits angebunden und lizenziert (nicht-kommerziell mit bestehender TMDb-Attribution); Ergebnisse dürfen flüchtig im Prozessspeicher (z. B. TTL `3600 s`, max. `128` Einträge) gecacht werden, werden nicht dauerhaft auf Disk persistiert.
- **5 Themes & CSS-Test-Parser:** Alle neuen Stile in `gui/static/style.css` müssen ohne `oklch` und ohne `color-mix(...)` auskommen und in allen 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`) mindestens `4,5:1` Textkontrast sowie `>= 3:1` Fokus-Ring erfüllen.
