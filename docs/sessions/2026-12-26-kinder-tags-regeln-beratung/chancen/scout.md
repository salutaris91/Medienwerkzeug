<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4d88b4edffePsW3lfriDv2u0t | Rolle: scout | Session: ses_d4d880704ffetZ22qeVVIbdp5z | Modell: opencode-go/minimax-m4 -->

# Scout-Einschätzung — Chancen-Rückkanal `#126` (Bestandsbibliothek regelbasiert auswählen/taggen)

**Gelesen:** `briefing.md` (genehmigt) sowie `library-tools.png` und `fsk-batch-preview.png` — beide zeigen den Vor-Feature-Stand (Werkzeuge-Tab, FSK-Batch-Modal mit Baum-Vorschau, Summary-Zeile, drei Buttons). Für das Tags-Bulk-Layout ist der Endstand nicht belegt.

## Kernaussage

Die Regel, die Alex sucht, steckt bereits im Datenmodell: ein Kinderprofil ist `{tag, max_fsk}` — genau die UND-Bedingung, die Emby später auswertet. Die erste Folgeausbaustufe sollte deshalb **keine Regelsprache, keinen Filter-Builder und keine gespeicherten Regeln** bringen, sondern eine **Profil-Lücke**: „alle Titel mit FSK ≤ Profilgrenze, denen das Profil-Tag fehlt" — als Statusansicht plus Knopf, der die vorhandene Preview/Apply-Kette mit vorausgefülltem Scope öffnet. Weil add-only und idempotent gearbeitet wird, läuft die Lücke nach jedem Lauf monoton gegen null; eine Dauer-Automatik wird für den Hauptanwendungsfall überflüssig. Das ist die Antwort auf „welche Filter-Regeln helfen im Familienalltag wirklich": eine einzige, nämlich die, die Emby ohnehin schon erzwingt.

## Was der Ist-Stand hergibt (belegt)

- Die Preview liefert pro Titel bereits Titel/Typ/FSK/Tag-Status/Hinweise → die meisten Facetten (Status, Typ, FSK-Stufe, „Tag fehlt") sind **client-seitig auf dem vorhandenen Payload** auswertbar, ohne Backend-Parameter.
- `apply` kann `emby_ids` filtern, die UI sendet sie nicht → manuelle Abwahl ist eine reine UI-Lücke.
- `MAX_BATCH_ITEMS=200` und „Hunderte Filme" passen nicht von selbst zusammen; das ist die zentrale Skalierungsfrage, nicht das Regelwerk.
- `collection_matcher.py` bleibt getrennte Komponente (TMDb-Suchwort-Matching); keine gemeinsame Semantik mit Freigabe-Tags unterstellen.

## (a) Quick Wins mit sofort hohem Hebel

1. **Abwahl in der Vorschau** (`emby_ids` senden): Checkbox-Spalte, „alle `will_add`" als Default, Zähler „12 von 87 ausgewählt". Voraussetzung: `apply` muss den Scope server-seitig neu ableiten und mit den Client-IDs schneiden (Client-IDs sind untrusted input), inkl. `MAX_BATCH_ITEMS`-Prüfung auf der Endmenge.
2. **Facetten client-seitig** auf dem Preview-Payload: Status, Typ, FSK-Stufe, „Tag fehlt". Kein Backend-Parameter, keine Regelsprache. Voraussetzung: Genre fehlt im Payload (siehe 3).
3. **`Genres` (und `Overview`) in die Emby-`Fields`** von `fetch_library_items_with_tags()` — Voraussetzung für Genre-Ausschluss und spätere KI-Vorschläge. Vorher prüfen: pinnen Tests den exakten `Fields`-String (E1-AK4 nennt ihn wörtlich)?
4. **Ehrliche Obergrenze statt stiller Kappung:** Gesamtzahl mitliefern und „200 von N" anzeigen; server-seitig nach FSK aufsteigend sortieren und pagen, damit die Kappung nicht die falschen Titel trifft.
5. **Zwei erklärende Zähler** in der Vorschau: „vorgemerkt (Tag da, FSK über Grenze)" und „ohne FSK (Tag nutzlos, solange Emby blockiert)". Das beantwortet die Alltagsfrage „warum sieht mein Kind den Film nicht?" ohne Simulator.
6. **Apply-Chunking:** 200 × (Add + Read-back) = 400 Aufrufe. Wenn `apply` synchron in einem Request läuft, drohen Proxy-/Browser-Timeouts. Idempotenz erlaubt Blöcke (z. B. 25er) mit Fortschritt ohne neue Semantik. Vorher prüfen: ist `apply` synchron, gibt es Job-/Fortschritts-Infrastruktur in `gui/workers/`?

## Stufe 1 (empfehlung) — „Familien-Check" statt Regelwerk

Status-first, action-second: pro Profil eine Karte „sichtbar / trotz Tag blockiert / ohne FSK blockiert / Lücke (n)" mit Knopf „Lücke schließen", der das bestehende Modal vorausgefüllt öffnet. Technisch: ein neuer, gepagter, pfad-konfinierter Read-Scope plus Gruppierung desselben Payloads — kein neuer Schreibpfad. Umfang nach Hausregel Gate-A2-Größe (ein Backend-Read + Frontend-Facetten), inhaltlich aber klein.

**Bewusst nicht in Stufe 1:** AND/OR/NOT-Builder, gespeicherte Regeln, Scheduler, KI, Remove, Ownership-Register, Episoden-Sichtbarkeitssimulation, neue Abhängigkeiten.

## Vereinfachungen / unerwartete Wege

- **Profil = Regel.** Keine zweite Repräsentation derselben Bedingung.
- **Verlauf statt Regeln:** „zuletzt verwendet" (letzte 5 Scope/Filter-Kombis) statt persistenter Regeln — Bequemlichkeit ohne Synchronversprechen (Radarr-Falle).
- **Genre-Ausschlussliste pro Profil** (deterministisch, erklärbar) statt KI: deckt den Großteil des Restrisikos ab. KI erst für den Rest.
- **Konvergenz statt Automatik:** „regelmäßig prüfen" ist ein Knopf, kein Scheduler.
- **Emby-native Vorauswahl** (dynamische Sammlungen/Filter in 4.9.5.0) könnte ggf. nur die *Auswahl* liefern; Tags auf BoxSets werden nicht vererbt (belegt), daran ändert es nichts. Unverifiziert — nicht einplanen.

## (b) Spätere Ausbaustufen (ROADMAP)

- **B1 Genre-Ausschluss pro Profil** + Begründungsspalte.
- **B2 KI-Vorschläge nur für den Rest** (nach Lücke und Genre-Ausschluss): Eingabe Titel + Handlung + Genre, Ausgabe pro Titel `{vorschlag, ein-satz-begründung, konfidenz}`; Darstellung als eigene Spalte mit eigenem Status `vorschlag`, **niemals** in `will_add`; FSK-Gate und „Tag fehlt" immer server-seitig aus Emby, nie aus dem Modell; kein Auto-Apply. Datenschutz/Kosten (lokal vs. Cloud) ist Alex' Entscheidung.
- **B3 Read-only-Sichtbarkeitscheck:** billige Variante = Gruppierung des vorhandenen Payloads (Quick Win 5); Vollsimulation inkl. Episoden-FSK erst danach.
- **B4 Ownership-Register erst mit Remove.** Kein Shortcut: `movie.nfo` schreibt Emby selbst, `tvshow.nfo` spiegelt Medienwerkzeug — es gibt keine zuverlässige „von uns gesetzt"-Markierung.

**Bibliotheken als Alternative zum Eigenbau** (nur falls Eigenbau nicht reicht; Lizenz/Version vor Einsatz verifizieren, hier bewusst nicht aus dem Gedächtnis behauptet): Payload-/KI-Antwort-Validierung `pydantic` oder `jsonschema`; Regelauswertung (falls je gewünscht) `json-logic`-Implementierungen statt `asteval`; Chunk-/Job-Lauf: vorhandene Worker-Infrastruktur prüfen, sonst stdlib `threading`/`concurrent.futures` + Polling, persistent `sqlite3`; `APScheduler` nur, wenn wirklich geplant wird; Tabellen/Virtualisierung: keine Bibliothek (Vanilla + Paging, ggf. CSS `content-visibility`); TMDb-Plot/Genre: vorhandener interner Client im Umfeld von `collection_matcher.py`, sonst `tmdbsimple`/`themoviedb` (API-Nutzungsbedingungen ≠ OSS-Lizenz); KI lokal: stdlib `urllib` gegen einen lokalen Modell-Dienst, kein Cloud-Anbieter ohne Alex' Entscheidung.

## Dissens / Stolpersteine

- **Gegen einen Filter-Builder:** 4–5 client-seitige Facetten decken den Alltag ab; ein Regelwerk kostet Schema, Validierung, Tests, UI und erzeugt Synchron-Erwartungen.
- **Gegen „alle Bibliotheken" ohne Confinement:** ein bibliotheksweiter Scope darf `sync_categories`/`is_path_allowed` nicht umgehen — Emby-`Path` jedes Treffers gegen erlaubte Wurzeln prüfen, sonst werden Titel außerhalb der konfigurierten Kategorien getaggt.
- **FSK-Normalisierung ist der kritischste Punkt:** Item-`OfficialRating` (String) vs. Profil-`max_fsk` (Zahl). „FSK 0" ≠ „keine FSK"; ungemappte Werte dürfen nicht als 0 durchrutschen.
- **Serien:** was `OfficialRating` auf `tvshow`-Ebene bedeutet, ist unbelegt. Ohne Klärung Serien im Lücken-Scope nur mit Hinweis, nicht stillschweigend.
- **`max_fsk: None`** erzeugt eine Lücke über die ganze Bibliothek → Kappung/Paging umso wichtiger; für solche Profile Lücken-Scope ggf. gar nicht anbieten.
- **KI in der Kindersicherungs-Kette:** niemals Quelle der Freigabeentscheidung, nur begründeter Vorschlag mit eigener Kennzeichnung, Bestätigung pro Zeile.

## Offene Fragen & Prüfhinweise für den Bauplan

1. Akzeptiert `apply` `emby_ids` als Teilmenge und validiert gegen den neu berechneten Scope + `MAX_BATCH_ITEMS`? Falls nein: vor UI-Freischaltung härten.
2. Wie holt `fetch_library_items_with_tags()` mehrere Seiten (`Limit`/`StartIndex`/`TotalRecordCount`)? Wird ein bibliotheksweiter, gepagter Read gebraucht?
3. Existiert ein gemeinsamer FSK-Normalisierer (Item-String ↔ Profil-`max_fsk`) inkl. „leer" vs. „0"?
4. Läuft `/tags-batch/apply` synchron für bis zu 200 Einträge? Gibt es wiederverwendbare Job-/Fortschritts-Infrastruktur?
5. Pinnen Tests den exakten Emby-`Fields`-String, bevor `Genres`/`Overview` ergänzt werden?
6. Greift `_check_emby_rate_limit()` auch für Bulk-Preview/Apply, und verträgt das Limit 2 Aufrufe pro Eintrag?
7. Liefert die Preview eine Gesamtzahl oder nur die gekappte Liste?

## Offener Informationsbedarf

- `[scout] benötigt:` Live-Beleg aus Alex' Emby `4.9.5.0`, was `OfficialRating` bei einem `tvshow`-Item enthält (leer / Maximum / Durchschnitt der Folgen) — bestimmt, ob Serien in die Lückenregel dürfen.
- `[scout] benötigt:` Beleg, ob ein rekursiver, gepagter Items-Read verlässlich `TotalRecordCount` liefert und Rate-Limits/Timeouts (4s/12s) nicht sprengt.
- `[scout] benötigt:` Screenshot der **fertigen** Tags-Bulk-Vorschau (nach E3) unter `docs/sessions/2026-12-26-kinder-tags-regeln-beratung/screenshots/` — die vorhandenen PNGs zeigen den Vor-Feature-Stand.
- `[scout] benötigt:` Alex-Entscheidung: lokales Modell vs. Cloud für KI-Vorschläge; und ob ein Profil ohne FSK-Grenze überhaupt einen Lücken-Scope bekommen soll.
- `[scout] benötigt:` Lizenz- und Nutzungsbedingungs-Prüfung für jede genannte Bibliothek/TMDb-Nutzung vor Einsatz.

**Referenzen/Lizenzen:** keine externen Artefakte vorgeschlagen. Alle Muster stammen aus dem Briefing (Paperless-ngx: Intake vs. bestätigter Lauf; Radarr/Sonarr als Gegenbeispiel für Auto-Entfernen) oder aus dem vorhandenen App-Muster `#modal-fsk-batch-preview`.
