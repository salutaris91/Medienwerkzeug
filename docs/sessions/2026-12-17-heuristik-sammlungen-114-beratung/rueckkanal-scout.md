# Rohoutput `scout` — Chancen-Rückkanal (Modus: chancen, nach Gate A2 E1+E2)

> Session: 2026-12-17-heuristik-sammlungen-114-beratung · Rolle: scout · Ungekürzter Beitrag, archiviert am 2026-12-17.

## Chancen & nächste Ausbaustufen (mit Brücke zur KI-Stufe #114 Punkt 4–7 und #118)

### (a) Quick Wins — kleiner Aufwand, sofort hoher Hebel

**QW1 — „✕ Diesen Vorschlag nicht mehr" (Session-Feedback mit Upgrade-Pfad)**
In der Synthese (Dissens D2) wurde das persistentes Ablehnungs-Feedback auf „später" verschoben. Aber die aktuelle UI zeigt Stufe-1/2-Chips — und ein einziger `✕`-Klick am Chip, der den Vorschlag **session-lokal** für diesen Titel ausblendet, ist in `nfo_editor.js` mit ~20 Zeilen erledigt. Der Clou: Jeder ✕-Klick schreibt ein winziges JSON-Objekt `{collection_id, title_id, tier, matched_via, timestamp}` in `sessionStorage`. Wenn wir später (KI-Stufe oder auch schon für #118) ein `data/collection_feedback.json` anlegen, ist das die **exakte** Import-Quelle — ohne dass heute eine Persistenz-Entscheidung nötig ist. **Vorschlag:** Chip-`✕` jetzt einbauen, JSON-Log-Format als Kommentar im Code dokumentieren, Persistenz als eigener späterer Schritt.

**QW2 — „Regel-Vorschlag aus dem Katalog automatisch vorbelegen" beim Sammlungs-Neuanlegen**
`suggest_rules_for_collection` liefert bereits `suggested_tags` und `suggested_terms`. Wenn Alex eine neue Sammlung „Katastrophenfilme" anlegt, sind die Pillen schon da — aber er muss sie noch einzeln anklicken. **Vorschlag:** Beim Öffnen von `#collections-new-dialog` mit vorbelegtem Namen automatisch die obersten 3–5 `suggested_tags` als *vorab ausgewählt* markieren (haken-UI direkt gesetzt). Alex kann sie abwählen oder behalten. Spart ~10 Klicks pro neuer Sammlung. Rein frontend-seitig, kein Backend-Change.

**QW3 — Sammlungsverwaltungs-Dialog: „Hat Regeln"-Badge**
Im `#collections-manage-dialog` ist auf den ersten Blick nicht sichtbar, welche Sammlungen bereits `rules_configured == True` haben und welche noch im Kaltstart-Fallback laufen. Ein kleines Badge `🧠 Regeln` / `📖 Automatik` neben dem Sammlungsnamen macht den Zustand sichtbar und erklärt, warum eine Sammlung bestimmte Vorschläge liefert oder nicht. ~30 Zeilen in `nfo_editor.js`.

**QW4 — Keyboard-Shortcut „N" für das Schlagwort-Fenster**
Das 4-Stufen-Dialog ist das leistungsfähigste neue UI-Element, braucht aber einen Klick auf den Button. Ein `keydown`-Listener auf `n` (oder `Shift+K`) im Film-/Doku-Assistenten, der `#collections-keywords-dialog` öffnet, wenn Metadaten geladen sind, macht es zum Power-User-Werkzeug. ~10 Zeilen.

### (b) Mittelfristige Ausbaustufen (ROADMAP-Anschluss)

**RS1 — Brücke zur KI-Stufe: Kanonischer Signalvektor als einzige Schnittstelle**
Die 4-Stufen-Engine produziert bereits alle Daten, die eine KI später brauchen würde: `matched_via`, `matched_value`, `tier`, `keywords`, `plot_en`, `title_en`, `showcase_prefix`, `filename`. **Vorschlag:** Schon jetzt eine Funktion `build_signal_vector(metadata, match_result) -> dict` auskopeln, die diesen Vektor als wohldefiniertes Dict zurückgibt. Die KI-Stufe (#114 Punkt 4–7) kann dann diesen Vektor als Input nehmen, ohne den Matcher neu erfinden zu müssen. Der Vektor wird auch die Basis für Few-Shot-Prompts (Punkt 6: „Beschreibung als Regelwerk"). Kostet heute 30 Minuten, spart später einen Tag Refactoring.

**RS2 — Brücke zu #118: Emby-Start-Sync könnte `match_tags` direkt mitbefüllen**
Wenn #118 neue Emby-BoxSets automatisch importiert, sind das Sammlungen ohne Regeln (`rules_configured == False`). Der Kaltstart-Fallback greift. **Aber:** Wenn Emby bereits `<set>`-Beschreibungen oder sogar Emby-interne Tags an den BoxSets hat, könnte `preview_import()` diese als initiale `match_terms` mitbringen — die Sammlung hätte sofort schärfere Vorschläge, ohne dass Alex sie manuell konfigurieren muss. Das ist keine Trivialität, weil es die „Besitzregel" aus #118 berührt: Emby-Tags als *Vorschlag* übernehmen, nicht als *Regel*. **Vorschlag:** In #118 die `preview_import()`-Antwort um ein Feld `emby_hints: {tags: [...], overview: "..."}` erweitern; der Import-Dialog zeigt sie als „Vorschläge zum Aktivieren" an.

**RS3 — Brücke zu #117: LockData-Schutz und `match_tags` sind natürliche Verbündete**
#117 schützt freie Themen-Sammlungen vor Embys Auto-Scraper. Wenn eine Sammlung `rules_configured == True` hat, ist das ein starkes Signal: „Diese Sammlung wurde kuratiert, nicht automatisch befüllt." **Vorschlag:** In #117 die `LockData`-Entscheidung an `rules_configured` koppeln — Sammlung mit eigenen Regeln = immer `LockData = True` beim Sync. Das ist die logische Konsequenz aus ADR-1 (Emby-Sync-Ruhe bei lokalen Regeln).

**RS4 — Batch-„Bestand durchleuchten" (KI-Stufe Punkt 5 light)**
`suggest_rules_for_collection(include_items=True)` kann bereits aus bis zu 15 NFOs gemeinsame Tags extrahieren. Das ist im Kern schon der „datensparsame NFO-Bestands-Scanner" aus Punkt 5 — nur auf eine Sammlung begrenzt. **Vorschlag für die KI-Stufe:** Die Funktion auf *alle* Sammlungen erweiterbar machen (mit Progress-Callback), und das Ergebnis als 2-Schritt-Review-Liste darstellen (erst Liste, dann bestätigen — wie in der Synthese empfohlen). Der Matcher ist schnell genug (<5 ms pro Titel); der Engpass ist die NFO-Lese-IO. Bibliothek für Progress-Callbacks: **`concurrent.futures.ThreadPoolExecutor`** (Python-Bordmittel) + SSE (`text/event-stream`) für den Live-Fortschritt im Frontend — kein neues Paket nötig.

**RS5 — Katalog-Wachstum ohne Code-Umlauf**
Das ~36-Themen-Lexikon ist im Code hart verdrahtet. Das ist bewusst so (ADR-6, testbar, deterministisch). Aber: Wenn Alex regelmäßig neue Sendeplätze oder Themen entdeckt, ist ein Code-Umlauf (Branch → Gate → Merge → Deploy) ein hoher Preis. **Vorschlag mittelfristig:** Eine optionale `data/custom_topics.json` als *Erweiterung* des Code-Katalogs (nicht als Ersatz). Die Matcher-Engine lädt beide Quellen und merged sie. Neue Themen sind sofort nach Neustart aktiv, ohne Deploy. Das ist kein YAML-Regelbaukasten (verworfen), sondern eine reine Themennamen-→Tag-Zuordnung. **Bibliothek-Alternative statt Eigenbau:** Ein minimales JSON-Schema mit `jsonschema` (Python, BSD-Lizenz, ~50 KB) validieren — verhindert Tippfehler in der JSON-Datei, ohne einen „Regel-Editor" zu bauen.

**RS6 — Erweiterte DE↔EN-Brücke über den Keyword-Such-Endpunkt**
`GET /api/collections/keywords/search?q=...` schlägt bereits TMDb-Keywords vor und überbrückt DE→EN. **Ausbau:** Die Ergebnisse könnten auch `plot_en`-Fragmente als Kontext zeigen („Gefunden in 3 Beschreibungen als …"). Das macht die Brücke transparenter und hilft bei der Entscheidung, ob ein Tag zur Sammlung passt. Kein neuer Endpoint — `search_api.py` reichert die Antwort an.

---

## Vereinfachungen / Weglassbares

**V1 — `rules_configured`-Weiche könnte entfallen**
Die Kaltstart-Logik (`rules_configured == False` → Katalog-Fallback) ist elegant, aber sie erzeugt zwei Code-Pfade im Matcher, die beide getestet werden müssen. **Alternative Überlegung:** Beim Emby-Import (#118) oder bei der Neuanlage *immer* `rules_configured = True` setzen und die Katalog-Tags als initiale `match_tags` vorbelegen. Dann gibt es nur noch einen Pfad: „Was in `match_tags` steht, gilt." Das vereinfacht den Matcher, macht das Verhalten vorhersagbarer und eliminiert die Frage „Warum schlägt er X vor, obwohl ich nichts konfiguriert habe?". **Trade-off:** Importierte Sammlungen hätten sofort 30+ Tags — das muss zum Nutzer-Modell passen (Solo-Kurator vs. Überwältigung). **Mein Vorschlag:** Nicht jetzt ändern, aber als Refactoring-Kandidat für die KI-Stufe notieren.

**V2 — Stufe 4 („Sonstige Schlagwörter") könnte standardmäßig eingeklappt sein**
Die 4. Stufe zeigt *alle* übrigen Tags ohne Zensur — das ist das richtige Prinzip. Aber bei Titeln mit 15+ Keywords (live gemessen: *Stop! That! Train!* hat 15 Tags) ist Stufe 4 die längste Liste und die am wenigsten nützliche. **Vorschlag:** Stufe 4 standardmäßig hinter einem `<details>`-Toggle verstecken („12 weitere Schlagwörter zeigen"). Prinzip bleibt: nichts weg, nur ruhig.

**V3 — `max. 15 NFOs à <= 2 MiB` ist wahrscheinlich zu konservativ**
Das Limit ist aus Vorsicht gesetzt (Lock-Freigabe, Fan-out). Aber `_collections_lock` wird *vor* dem NFO-I/O freigegeben, und die NFOs sind typischerweise 5–50 KB. Bei 15 NFOs und 50 KB sind das 750 KB — vernachlässigbar. **Vorschlag:** Das Limit auf 30 NFOs anheben, sobald die ersten realen Sammlungen `include_items=True` nutzen. Die 2-MiB-Grenze pro Datei darf bleiben. Kein Code-Risiko, nur eine Konstante.

**V4 — Doppelte Katalog-Einträge für Sendeplatz-Präfixe und Sammlungsnamen**
Die `SHOWCASE_PREFIXES` und der `TOPICS_DE`-Katalog haben Überlappungen (z. B. „Sonntagsmärchen" erscheint als Sendeplatz *und* als mögliches Thema). **Vorschlag:** Die Präfix-Erkennung in `split_showcase_prefix` und die Stufe-1-Tag-Prüfung teilen sich dieselbe Quelle. Ein einheitliches Dict `KNOWN_COLLECTIONS: {name: {prefixes: [...], tags: [...]}}` eliminiert die Doppelpflege. Nicht jetzt, aber als Aufräum-Kandidat für RS5.

**V5 — Kein `suggest-rules`-Cache nötig (gegen die Intuition)**
Der Debounce im Frontend (`setTimeout`/`clearTimeout`) verhindert bereits Netz-Spam. Ein serverseitiger Cache für `POST /api/collections/suggest-rules` würde Komplexität hinzufügen (Invalidierung bei Katalog-Änderung, Speicher), ohne echten Gewinn — der Endpoint ist deterministisch und <5 ms. **Empfehlung:** Bewusst *kein* Cache einbauen. Dokumentieren als „nicht nötig"-Entscheidung, damit niemand es später „optimiert."

---

## Offene Fragen & Unsicherheiten (direkt benennen, nichts unter den Tisch)

**O1 — Wie viele Sammlungen laufen dauerhaft im Kaltstart-Fallback?**
`rules_configured == False` bedeutet: der Katalog entscheidet. Wenn Alex 40 Sammlungen hat und nur 5 konfiguriert, liefern 35 den Katalog-Fallback. Der ist gut, aber nicht perfekt — und es ist nicht transparent, *warum* eine Sammlung im Fallback ein bestimmtes Tag vorschlägt. **Frage am Code zu prüfen:** Gibt es eine Stelle, die im `collections-keywords-dialog` anzeigt „Automatik-Modus (Katalog) — eigene Regeln hinzufügen"? Falls nein, ist das ein UX-Gap.

**O2 — TMDb-Keyword-Qualität bei Nischen-/fremdsprachigen Titeln**
Die Live-Messung hat gezeigt: Bei 2026er-Nischenstarts kommen manchmal nur 0–2 Keywords. Die Heuristik ist dann *stumm* (kein Vorschlag). Das ist korrekt so — aber es bedeutet, dass die KI-Stufe (#114 Punkt 6) für diese Titel die *einzige* Chance ist. **Offene Frage:** Sollen wir im `collections-keywords-dialog` einen Hinweis zeigen wie „Wenige Schlagwörter verfügbar — spätere KI-Analyse könnte hier mehr erkennen"? Das setzt Erwartungen und verhindert Frustration.

**O3 — Katalog-Wachstum: Wer pflegt, und wie oft?**
Das ~36-Themen-Lexikon ist eine *Eigenformulierung*. Neue Themen (z. B. „Space Opera", „Food-Doku", „True Crime") brauchen einen Code-Umlauf. **Frage:** Soll ich (scout) vorschlagen, dass Alex bei der KI-Stufe (#114 Punkt 4) den KI-Provider *neben* dem Katalog laufen lässt und neue Themen-Kandidaten als `data/topic_suggestions.json` landen, die Alex sichtet und per PR in den Code-Katalog aufnimmt? Das wäre ein „KI-gestützter Katalog-Pflege-Workflow" — kein Auto-Learn, sondern KI als Assistent für den Kurator.

**O4 — Matcher-Performance bei großen Bibliotheken (Batch)**
<5 ms pro Titel gilt für den Einzel-Match. Wenn RS4 (Batch-Bestands-Scan) kommt: 500 Filme × 5 ms = 2,5 s Matcher-Zeit, *plus* NFO-I/O für `include_items`. **Frage:** Soll die Lock-freie NFO-Extraktion einen globalen NFO-Cache (Dateipfad → mtime → Keywords) aufbauen? Das wäre ein einfacher `dict` mit TTL, kein neues Paket. **Alternativ:** `functools.lru_cache` auf `_extract_nfo_tmdb_id` — aber der gilt nur pro Prozesslauf und wächst unbounded. **Empfehlung:** Erst messen, dann entscheiden. Ein `time.monotonic()`-Log im Batch-Pfad reicht.

**O5 — #118 und #117 sind Vorbedingungen füreinander?**
#118 (Emby-Start-Sync) importiert neue BoxSets. #117 (LockData-Schutz) schützt bestehende BoxSets vor Auto-Scraper. Wenn #118 *vor* #118 umgesetzt wird, importiert er ungeschützte BoxSets, die Embys Scraper sofort verfälscht. **Empfehlung:** #117 *vor* oder *zusammen mit* #118 umsetzen. Die Reihenfolge ist nicht nur kosmetisch — sie bestimmt, ob der Auto-Import saubere oder verfälschte Profile liefert.

**O6 — Cross-Site-Schutz: Gilt er auch für den KI-Provider?**
`auth_middleware.py` schützt `/api/collections*` gegen Cross-Site-Browser-Requests. Wenn #114 Punkt 7 einen KI-Provider-Endpoint hinzufügt (z. B. `POST /api/collections/ai-suggest`), muss derselbe Schutz gelten. **Frage:** Soll der Cross-Site-Schutz *generisch* für alle neuen `/api/collections/*`-Endpoints gelten (was er aktuell tut, weil er auf Pfad-Präfix prüft), oder braucht es eine explizite Whitelist? **Empfehlung:** Am Code prüfen, ob `_is_origin_protected_collection_mutation()` den Präfix-Match sauber macht — falls ja, ist jeder neue Endpoint automatisch geschützt.

**O7 — Signalvektor-Format: Wer definiert es?**
RS1 schlägt `build_signal_vector()` vor. Aber das Format dieses Vektors ist die *entscheidende* Architektur-Entscheidung für die KI-Stufe. Wenn wir es falsch wählen, muss die KI-Stufe den Vektor umbauen. **Vorschlag:** Das Format in einem kurzen ADR (oder als Kommentar in `collection_matcher.py`) festhalten: `{title, year, media_type, genres, keywords: [str], plot_en, title_en, showcase_prefix, filename, match_results: [{collection_id, tier, matched_via, matched_value}]}`. Alex' Entscheidung: Reicht diese Menge, oder fehlen Felder (z. B. `duration`, `fsk`, `original_language`)?

**O8 — Menschlicher Engpass vs. KI-Umsetzungsgeschwindigkeit**
Die KI-Stufe (#114 Punkt 4–7) ist technisch in 2–3 Gate-Läufen umsetzbar. Aber: Der „2-Schritt-Review-Dialog" (Punkt 5) braucht Alex' Zeit zum Sichten und Abhaken. Bei 500 Titeln und 20 vorgeschlagenen Sammlungen ist das ein Nachmittag Review-Arbeit. **Ehrliche Einordnung:** Die KI-Umsetzung ist nicht der Flaschenhals — Alex' Review-Kapazität ist es. **Vorschlag:** Die KI-Stufe in *Mini-Batches* umsetzen: Erst 10 Titel testen, dann 50, dann 200. Jeder Batch mit eigenem Review-Zyklus. Das verhindert „500 Vorschläge auf einmal sichten."

---

*Dieser Rückkanal ist rein beratend. Keine Zeile ist Beschluss. Alle Vorschläge sind zur Diskussion gestellt — Alex entscheidet über Scope, Reihenfolge und Priorität.*
