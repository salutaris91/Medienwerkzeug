# Produktberater — Session `2026-12-08-doku-assistent-93` (Modus: Briefing)

> Ungekürzter Rohoutput des Subagenten `produktberater`, konsultiert am 2026-12-08 im Kreativteam-Briefing-Lauf (Basis-Commit 061c2a8).

---

## 1) Kernthesen

1. **#93 Stufe 1 ist im Kern ein Routing-Problem, kein neues Assistenten-Design.** Der Film-Wizard (#92 E1–E6) ist fertig und getestet. Doku-Einzelsendungen teilen sich 90 % des Workflows mit Filmen (Single-Item, gleiche NFO-Struktur, gleicher Artwork-Flow). Der minimale Eingriff ist: Wizard für Doku öffnen, Zielkategorie umschalten, Typ-Umschalter rein, Fremdquellen-Backend darunter. Ein separater „Doku-Assistent" als neues Modal wäre Rad-neu-erfinden mit null Zusatznutzen.

2. **`#context-movie`-Entkopplung ist ein eigener Rückbau-Job, kein Etappen-Bestandteil dieser Kette.** 25+ Zugriffsstellen in `app.js`, `executeMovieWorkflow`/`saveConversionSettings` lesen `movie-option-*`-Werte die der Wizard via `syncOptionBackToContext` zurückschreibt. Solange diese Shared-Code-Pfade existieren, ist die pragmatische Lösung: Wizard schreibt auch im Doku-Modus in die bestehenden DOM-Brücken (funktioniert, ist getestet, ist reversibel). Vollständiger Rückbau von `#context-movie` + `#preview-modal` gehört in ein eigenes ROADMAP-Item *nach* Stufe 1+2, nicht in diese Kette.

3. **Das 80-KB-Diff-Budget pro Etappe ist bei 2 Etappen (Backend + Frontend) sicher einhaltbar, bei 3 Etappen (Zwischenschnitt für Standbilder) komfortabler.** Die Frontend-Etappe (E2) ist mit ~35–45 KB realistisch unter 80 KB, wenn der `#context-movie`-Rückbau rausbleibt. Die Standbild-Etappe (E3) ist mit ~15–25 KB klein. Drei Etappen sind deshalb vorzuziehen: Alex bekommt nach E1+E2 einen voll nutzbaren Doku-Assistenten *ohne* Artwork-Kompromisse, und E3 kann separat validiert werden (ffmpeg-Verfügbarkeit, SSRF-Guard für `og:image`), ohne die Hauptkette zu blockieren.

4. **Table Stakes sind klar trennbar von Ballast:** Mediathek-Einzelsendung mit echtem Titel (#47), TMDb/OFDb-URL-Erkennung, sichtbarer Link-Hinweis, Doku-Assistent und Film↔Doku-Umschalter sind *notwendig* damit der Workflow im Alltag nicht halbfertig wirkt. ffmpeg-Standbilder, JSON-LD-Tiefeninterpretation, `.txt`-Sidecar-Parsing und Doku→Serie-Fluchtweg sind *nice-to-have* die den ersten nutzbaren Zustand nicht blockieren.

5. **Der Engpass (Alex' Review-Zeit) diktiert: maximal 2 Gate-A2-Ketten für den Kernumfang.** Kette 1 = E1 (Backend-Fremdquellen) + E2 (Frontend Doku-Assistent + Umschalter + Link-Sichtbarkeit). Kette 2 = E3 (ffmpeg-Standbilder + Link-Vorschaubild) separat, wenn Kette 1 stabil läuft. Jede Etappe muss für Alex einzeln handtestbar sein.

---

## 2) Etappen-/Kettenvorschlag mit Diff-Budget-Abschätzung

### Empfehlung: 1 Kette, 2 Etappen (E1 + E2), followed by separate Kette 2 (E3)

**Kette 1 — „Doku-Assistent + Fremdquellen" (2 Etappen, 1 Gate-A2-Start)**

| Etappe | Inhalt | Betroffene Dateien (geschätzt) | Diff-Budget (grob) |
|--------|--------|-------------------------------|-------------------|
| **E1: Backend-Fremdquellen** | (a) `resolve_mediathek_url_topic` Titel-Fix (#47): Trennstrich-Heuristik überarbeiten, Untertitel erhalten, Sender-Suffixe weiterhin bereinigen. (b) `search_mediathek`: Einzelsendungs-Felder (title, description, timestamp, duration, channel) statt nur Topic-Dedup. (c) `fetch_movie_nfo_data("mediathek")`: nicht mehr blind `eps["1"]` (älteste Folge!), sondern beste Einzelsendung nach Relevanz. (d) `search_api.py`: TMDb-/OFDb-Direktlinks parsen (reine URL-Parsing, `urllib.parse`, keine neuen Requests) → bestehende TMDb/OFDb-API-Pfade aufrufen. (e) `processor.py`: `generate_movie_nfo` für `provider=="mediathek"` ohne `url_mediathek:`-Präfix reparieren. (f) `media.py`: `format.tags` (title, description, date, ARTIST/network) aus ffprobe-Ergebnis auslesen und als Fallback-Quelle verfügbar machen. | `mw_metadata.py`, `search_api.py`, `processor.py`, `media.py`, `test_mediathek_url_resolution.py`, neuer Test `test_roadmap_93_fremdquellen.py` | **~20–30 KB** ✅ |
| **E2: Frontend Doku-Assistent** | (a) `#mode-movie`-Handler: `isDoku` → `openFilmWizard(...)` statt `#context-movie`-Scroll-Ansicht (Parameter: `mediaType: "doku"`, Zielkategorie-Override). (b) Wizard-Header: `Film-Assistent` ↔ `Doku-Assistent` dynamisch + Typ-Umschalter `Film · Doku` (Segmented-Control, `<button type="button" aria-pressed>`, `aria-describedby`-Verknüpfung). (c) Schritt 1: sichtbarer Hilfetext unter dem Suchfeld („Titel suchen oder Direkt-Link einfügen: ARD/ZDF/ARTE-Mediathek, TMDb, OFDb"), URL-Eingabe wird erkannt und nicht an den 380-ms-Typeahead gemeldet. (d) Zielkategorie: Doku-Modus → `/Dokus/Einzelne Dokus` (via `getCatIdBySub(...,"3")`), Film-Modus → `/Filme` (value "1"). (e) `syncOptionBackToContext` bleibt vorübergehend (Wizard-Optionen werden weiterhin in `#context-movie`-DOM geschrieben, weil `executeMovieWorkflow` sie dort liest — bewusste Brücke, kein Rückbau). (f) Smart-Inbox: Doku-Projekte bekommen die `.smart-inbox-movie-cb`-Checkbox (dazu = Film-Queue). (g) `index.html`: `#mw-wizard-title` dynamisch, `#mw-wizard-search-input` placeholder + `aria-describedby`-Hint. (h) `style.css`: Segmented-Control-Styles für Typ-Umschalter in allen 5 Themes. (i) Tests: `inbox_group.test.js` (Doku-Unlock-Assert anpassen), `film_queue.test.js`, `test_conversion_recommendation_ui.py`, Frontend-Tests für Umschalter. | `app.js`, `film_wizard.js`, `index.html`, `style.css`, `inbox_group.test.js`, `film_queue.test.js`, `test_conversion_recommendation_ui.py`, neue Frontend-Tests | **~35–50 KB** ✅ |

**Kette 2 — „Artwork-Fallback & Link-Vorschaubild" (separat, nach Kette 1 stabil)**

| Etappe | Inhalt | Diff-Budget |
|--------|--------|------------|
| **E3: Standbilder + Vorschaubild** | (a) `ffmpeg -ss <positionen> -i <video> -frames:v 1` für 3–4 lokale 16:9-Szenenbilder (15 %, 35 %, 55 %, 75 % der Laufzeit) als Fallback wenn kein Online-Artwork verfügbar. (b) `og:image` / JSON-LD `thumbnailUrl` aus Mediathek-Seiten extrahieren (Python-Bordmittel `html.parser` + `json.loads`, SSRF-Guard für CDN-Domains). (c) Vorschaubild im Wizard-Schritt 1 bei URL-Eingabe anzeigen. | **~15–25 KB** ✅ |

### Warum nicht 3 Etappen in 1 Kette?

- E3 (Standbilder) ist funktional unabhängig: Der Doku-Assistent funktioniert auch ohne lokale Standbilder (TMDb/OFDb-Artwork aus E5 ist vorhanden, MediathekViewWeb hat keine Bilder → Lücke ist sichtbar aber nicht blockierend).
- E3 hat eigene Risiken (ffmpeg-Performance bei großen Dateien, SSRF-Guard für `og:image`-CDNs) die die Hauptkette nicht verzögern sollten.
- Alex kann nach Kette 1 den Doku-Assistenten im Alltag testen und *dann* entscheiden, ob E3 Priorität hat oder andere Features (z. B. Serien-Assistent #93 Stufe 2) vorgehen.

### Warum nicht E1 und E2 als getrennte Ketten?

- E1 allein (Backend ohne Frontend) ist für Alex **nicht handtestbar** — es ändert sich nichts Sichtbares. Der Wert von E1 entfaltet sich erst wenn E2 das Frontend darunterlegt.
- E1 + E2 in einer Kette (2 Etappen, 1 Gate-A2-Start) bedeutet: 1× Alex-Review-Setup, 1× Deploy-Verifikation, und danach ist der Doku-Assistent im Alltag nutzbar.
- Das Diff-Budget von E1 (~25 KB) und E2 (~40 KB) liegt jeweils komfortabel unter 80 KB.

---

## 3) Table-Stakes-vs.-Ballast-Tabelle

| Feature | Urteil | Begründung (Alltagsnutzen vs. Risiko) |
|---------|--------|---------------------------------------|
| **Mediathek-Einzelsendung mit vollem Titel/Jahr/Plot** (#47) | ✅ **Table Stake** | Ohne diese Fix ist jeder Mediathek-Import kaputt: „Faszination Tiefsee" statt „Faszination Tiefsee - Expedition zum Grund der Meere" ist im Alltag nicht brauchbar. #47 ist seit langem offen, das Trennstrich-Problem ist konkret und die Fix ist klein (Regex-Überarbeitung + Sender-Suffix-Whitelist). |
| **TMDb-/OFDb-Direktlink-Erkennung** (URL-Parsing) | ✅ **Table Stake** | Alex' expliziter Wunsch („dass man die auch als Doku markieren kann" + „dass auch klar ist, wenn man den Assistenten öffnet, dass man eben auch andere Links dort eingeben kann"). Pure URL-Parsing (`urllib.parse`), 0 neue Requests, 0 neue Abhängigkeiten. Ohne diese Erkennung wirkt das Suchfeld unvollständig. |
| **Doku-Assistent (Wizard im Doku-Modus)** | ✅ **Table Stake** | Kern von #93 Stufe 1. Ohne diese Änderung öffnet Doku weiterhin die alte Scroll-Ansicht — der ganze Zweck dieses Items. |
| **Film↔Doku-Umschalter** | ✅ **Table Stake** | Alex' expliziter Wunsch („Vielleicht nehmen wir da diesen Umschalter... Serie, Film, Doku"). 2 Segmente (Film/Doku) sind minimal; Serie wird ausgegraut/hier nicht angeboten (Stufe 2 ist separat). Ohne Umschalter muss der User den Wizard schließen und neu öffnen wenn er den falschen Typ gewählt hat. |
| **Sichtbarer Link-Hinweis** (Step 1, `aria-describedby`) | ✅ **Table Stake** | Der Placeholder ist fast immer unsichtbar (Projektnamen vorbelegt). Ohne sichtbaren Hinweis wissen Nutzer nicht dass sie URLs einfügen können. 3 Zeilen HTML + CSS, 0 Risiko. |
| **`processor.py`-Fix für `provider=="mediathek"` ohne Präfix** | ✅ **Table Stake** | Bug: aktueller Code läuft in TMDb-404 wenn `provider=="mediathek"` aber kein `url_mediathek:`-Präfix gesetzt ist. Stiller Fehler, NFO wird nicht geschrieben. Muss fix. |
| **Lokale Datei-Tags aus `format.tags`** (ffprobe) | ✅ **Table Stake (light)** | `get_media_info` läuft bereits mit ffprobe, ignoriert aber `format.tags`. Die Tags (title, description, date) als Fallback-Quelle verfügbar zu machen ist trivial (5–10 Zeilen), 0 neue Abhängigkeiten, und hilft bei Dateien die per MediathekView/StreamFab heruntergeladen wurden (Container-Tags sind oft gesetzt). |
| **ffmpeg-Standbilder** | ⏳ **Kette 2** | Nützlich (tinyMediaManager-Präzedenz), aber nicht blockierend: TMDb/OFDb liefern Artwork für die meisten bekannten Dokus. Lokale Standbilder sind der Fallback für Nischenfälle (eigene Produktionen, depublizierte Sendungen). Separat in E3, mit eigener SSRF/Performance-Validierung. |
| **JSON-LD-Vollauswertung** (Schema.org VideoObject/Movie) | ⏳ **Kette 2 / ROADMAP** | `og:*`-Extraktion (Titel, Beschreibung, Bild) ist in E3 ausreichend. JSON-LD-Tiefeninterpretation (verschachtelte Schema.org-Objekte, `TVEpisode` vs `Movie`-Disambiguierung) ist komplex und hat wenig Alltagsnutzen wenn `og:*` die gleichen Felder abdeckt. → ROADMAP. |
| **`.txt`-Sidecar-Parsing** (MediathekView-Begleitdateien) | ⏳ **ROADMAP** | Nützlich für Power-User die MediathekView-Downloads haben, aber: (a) Container-Tags (ffprobe) decken denselben Bedarf ab, (b) das `.txt`-Format ist nicht standardisiert (verschiedene Downloader schreiben verschiedene Header), (c) kein Nutzer hat bisher danach gefragt. → ROADMAP, abwarten user feedback. |
| **Doku→Serie-Fluchtweg** („Als Serie verarbeiten") | ⏳ **Minimal: Hinweistext, kein eigener Workflow** | Wenn eine Doku sich als mehrteilige Serie entpuppt, reicht in Kette 1 ein dezenter Hinweis im Wizard („Mehrteilige Doku-Serie? → Serien-Ansicht verwenden") der zurück zur alten Serien-Ansicht navigiert. Eigener Fluchtweg-Workflow = Stufe-2-Assistent, der ist separat. |
| **Gemischte Film+Doku-Queue** | ❌ **Ballast für diese Kette** | Doku dockt an die bestehende Film-Queue (`.smart-inbox-movie-cb`) an. Separate Doku-Queue wäre neue Infrastruktur für ein Problem das nicht existiert: Alex verarbeitet Dokus einzeln, nicht als gemischte Bulk-Queue mit Filmen. |
| **Persistenz der Typ-Wahl in Settings/NFO** | ⏳ **Später** | Session-Speicher reicht: die Typ-Wahl wirkt sich auf den aktuellen Wizard-Lauf und die Zielkategorie aus. Die NFO enthält bereits `mw_provider` und kann bei Bedarf ein `media_type`-Feld bekommen. Settings-Persistenz (6-Sekunden-Inbox-Neuaufbau!) ist unverhältnismäßig für den Nutzen. → ROADMAP wenn User-Feedback kommt. |

---

## 4) Umschalter-Produktlogik

### (a) Smart-Inbox-Zyklus und Queue-Checkbox

**Empfehlung: Doku dockt an die Film-Queue (`.smart-inbox-movie-cb`) an.**

- **Begründung:** Doku-Einzelsendungen werden identisch zu Filmen verarbeitet (Single-Item, gleiche NFO-Struktur, gleicher Artwork-Flow, gleicher Wizard). Eine separate Doku-Queue wäre neue Infrastruktur (neue Override-Set-Logik, neue CSS-Hover-Rules, neue Test-Assertions) für keinen sichtbaren Gewinn.
- **Konkret:** `isInboxProjectEligibleForMovieQueue` (app.js:11327–11348) wird erweitert: `=== "movie" || === "doku"` → Queue-Checkbox sichtbar. Die `unlockedMovieProjects`-Logik behandelt `doku` wie `movie` (mit abweichender Zielkategorie).
- **Mehrere Dokus nacheinander:** Die Film-Queue-Mehrfachauswahl (#92 E6) funktioniert für Dokus identisch — „Einreihen & nächster" navigiert durch die selektierten Doku-Projekte.
- **Test-Implikation:** `inbox_group.test.js:1028` („Dokus must not have unlock link") muss angepasst werden: Dokus haben jetzt sehr wohl eine Queue-Checkbox (aber keinen „Als Filmreihe verarbeiten"-Unlock-Link — das bleibt Film-exklusiv).

### (b) Assistent-Kopf: `Film-Assistent` ↔ `Doku-Assistent`

- **1-Klick-Umschaltung ohne Eingabeverlust:** Der Typ-Umschalter (`Film · Doku`) sitzt im Wizard-Header (direkt unter oder neben `#mw-wizard-title`). Klick ändert: (1) Titel-Text, (2) Zielkategorie-Override (`/Filme` ↔ `/Dokus/Einzelne Dokus`), (3) `aria-pressed`-State. Das Suchfeld (`#mw-wizard-search-input`) bleibt unberührt — bereits eingegebener Text oder eingefügte URLs gehen nicht verloren.
- **Kein zweites Öffnen nötig:** Wenn der User den Wizard im Film-Modus öffnet und merkt „das ist eigentlich eine Doku", kippt er den Umschalter. Keine State-Reset, keine Modal-Schließung.
- **Default beim Öffnen:** Wird der Wizard aus dem `#mode-movie`-Handler für ein Doku-Projekt geöffnet, steht der Umschalter automatisch auf `Doku`. Wird er aus dem Film-Projekt geöffnet, steht er auf `Film`.

### (c) Doku entpuppt sich als mehrteilige Serie: minimaler Fluchtweg

**Empfehlung: Hinweistext, kein eigener Workflow.**

- Im Wizard-Schritt 1 (oder Schritt 2, wenn die Metadaten da sind) ein dezenter, nicht-modaler Hinweis: *„Mehrteilige Doku-Serie? → Zur Serien-Ansicht wechseln"* als `<a>`-Link der den Wizard schließt und die alte Serien-Scroll-Ansicht (`#context-series`) öffnet.
- **Kein automatischer Serien-Import:** Der Serien-Assistent (#93 Stufe 2) ist ein eigenes Projekt. Diese Kette baut keinen Mini-Serien-Workflow in den Doku-Assistenten.
- **Begründung:** Der Fall ist selten genug dass ein Hinweistext genügt. User die regelmäßig Serien importieren, werden den Serien-Assistenten (Stufe 2) verwenden.

### (d) Persistenz der Typ-Wahl

**Empfehlung: Session-Speicher reicht für Kette 1.**

- Die Typ-Wahl (`mediaType: "movie" | "doku"`) lebt im Wizard-State und wird an `executeMovieWorkflow` / die Zielkategorie weitergegeben.
- Die NFO kann bei Bedarf ein `media_type`-Feld bekommen (analog `mw_provider`), aber das ist kein Muss für Kette 1 — der Zielordner (`/Filme` vs `/Dokus/Einzelne Dokus`) ist die sichtbare Persistenz.
- **Settings-Persistenz ausdrücklich NICHT in Kette 1:** Die Smart Inbox baut sich in ~6 Sekunden neu auf wenn sich die Projekt-Typ-Zuordnung ändert. Ein persistierter Default-Typ pro Projekt würde diese 6-Sekunden-Neuaufbau-Trägheit erzeugen ohne dass der User einen konkreten Vorteil hat (die Typ-Wahl ist pro Wizard-Lauf, nicht pro Projekt).

---

## 5) Verworfen / Zurückgestellt

| Item | Status | Begründung |
|------|--------|------------|
| **TheTVDB v4 Movies** (`/v4/movies`, `/translations/deu`) | → ROADMAP-Folgepunkt | Alex hat bereits entschieden: „Rest von Ansatz 3" wird ROADMAP. JWT ist vorhanden, aber die Integration (neue Suchquelle im Wizard, Provider-Vergleich mit TMDb/OFDb/Mediathek) ist ein eigenes Feature. |
| **Wikipedia REST API + Wikidata** | → ROADMAP-Folgepunkt | dito. Wikimedia verlangt eigenen `User-Agent`, FSK via Wikidata `P1981` ist interessant aber nicht dringend. |
| **JSON-LD-Tiefeninterpretation** (Schema.org-Objekt-Hierarchie, `TVEpisode` vs `Movie`-Disambiguierung) | → Kette 2 oder ROADMAP | `og:*`-Extraktion deckt die gleichen Felder ab (title, description, image). JSON-LD ist nur dann nötig wenn `og:*` fehlt oder mehrdeutig ist — das ist die Ausnahme, nicht die Regel. |
| **`.txt`-Sidecar-Parsing** (MediathekView-Begleitdateien) | → ROADMAP | Container-Tags (ffprobe) decken denselben Bedarf ab. Format nicht standardisiert. Kein User-Feedback dazu. |
| **YouTube-URL-Erkennung** | → ROADMAP | Nicht im Alex-Auftrag erwähnt, nicht in den 18 erlaubten Mediathek-Domains, eigener Scraping-Aufwand. Separates Item wenn nötig. |
| **Vollständiger `#context-movie`-Rückbau** (25+ Zugriffsstellen, `executeMovieWorkflow`-Refactoring) | → Eigenes ROADMAP-Item nach Stufe 1+2 | Die Brücke (Wizard schreibt weiterhin in `#context-movie`-DOM) ist stabil und reversibel. Rückbau ist wichtig, aber kein Bestandteil des Doku-Assistenten-Features. Gehört in den großen `#context-movie`/`#preview-modal`-Rückbau der nach Stufe 2 (Serien-Assistent) kommt. |
| **Separate Doku-Queue** (eigene `.smart-inbox-doku-cb`) | → Verworfen | Doku und Film teilen sich den Single-Item-Workflow. Separate Queue = neue Infrastruktur ohne Alltagsnutzen. |
| **Typ-Persistenz in Settings** (6-Sekunden-Inbox-Neuaufbau) | → Verworfen für Kette 1 | Unverhältnismäßige Trägheit für minimalen Gewinn. Session-Speicher reicht. |

---

## 6) Fragen an Alex mit Empfehlung

### Frage 1: Doku in der Film-Queue andocken — ja oder eigene Doku-Queue?

**Empfehlung:** Doku dockt an die bestehende Film-Queue (`.smart-inbox-movie-cb`) an. Mehrere Dokus nacheinander über „Einreihen & nächster" abarbeiten funktioniert dann automatisch.

**Trade-off/Risiko:** Die Queue-Checkbox heißt intern „movie" — semantisch nicht ganz sauber, aber funktional identisch. Eine eigene Doku-Queue würde neue CSS-Klassen, neue Test-Assertions und neue Inbox-Logik erfordern für keinen sichtbaren Gewinn.

**Alex-Entscheidung:** Soll `doku` die Film-Queue-Checkbox teilen (Empfehlung), oder soll ein eigener Doku-Queue-Mechanismus gebaut werden?

### Frage 2: `#context-movie`-Brücke in dieser Kette akzeptieren, oder sofort vollständig entkoppeln?

**Empfehlung:** Brücke akzeptieren. Der Wizard schreibt auch im Doku-Modus in die bestehenden `#context-movie`-DOM-Elemente (via `syncOptionBackToContext`), weil `executeMovieWorkflow` und `saveConversionSettings` diese als geteilten Zustandspeicher lesen. Das ist die gleiche Brücke die der Film-Wizard heute schon nutzt — bewährt, getestet, reversibel.

**Trade-off/Risiko:** Die Altlast (`#context-movie`, ~25 Zugriffsstellen) bleibt bestehen. Vollständiger Rückbau ist ein eigener Job der nach #93 Stufe 1+2 kommt. Wenn wir jetzt entkoppeln, verdoppelt sich der E2-Scope (Refactoring von `executeMovieWorkflow`, `saveConversionSettings`, 25+ Selektor-Stellen) und das 80-KB-Budget wird knapp.

**Alex-Entscheidung:** Brücke akzeptieren (Empfehlung, kleinerer Scope, schneller nutzbar) oder sofort vollständige Entkopplung (größerer Scope, technisch sauberer, aber riskant für das Etappen-Budget)?

### Frage 3: Kette-2-Schnitt — Standbilder + Vorschaubild als eigene Kette, oder zusammen mit Kette 1?

**Empfehlung:** Separate Kette 2 (E3). Der Doku-Assistent ist nach Kette 1 (E1+E2) voll nutzbar: Mediathek-URLs funktionieren, TMDb/OFDb-Links werden erkannt, Artwork kommt aus TMDb/OFDb (vorhanden seit #92 E5). ffmpeg-Standbilder und `og:image`-Vorschaubilder sind der Fallback für Nischenfälle (depublizierte Sendungen, eigene Produktionen) und haben eigene Risiken (ffmpeg-Performance, SSRF-Guard für CDN-Domains).

**Trade-off/Risiko:** Nach Kette 1 zeigt der Wizard bei Mediathek-Dokus ohne TMDb-Treffer kein Vorschaubild in Schritt 1 an. Das ist eine sichtbare Lücke, aber keine funktionale Blockade — der Rest des Workflows (Metadaten, NFO, Artwork-Auswahl in Schritt 3) funktioniert. Wenn Alex die Lücke sofort geschlossen haben will, kann E3 auch als dritte Etappe in Kette 1 aufgenommen werden (Diff-Budget wäre mit ~55–70 KB noch unter 80 KB, aber straff).

**Alex-Entscheidung:** Separate Kette 2 (Empfehlung, risikoärmer) oder E3 als dritte Etappe in Kette 1 (schneller geschlossen, aber strafferes Budget)?

### Frage 4: Minimaler Doku→Serie-Hinweis — ja oder nein?

**Empfehlung:** Ja, ein einfacher, nicht-modaler Hinweistext im Wizard (Schritt 1 oder 2): *„Mehrteilige Doku-Serie? → Zur Serien-Ansicht wechseln"*. Der Link schließt den Wizard und öffnet die alte Serien-Scroll-Ansicht. Aufwand: ~5 Zeilen HTML + ~10 Zeilen JS.

**Trade-off/Risiko:** Der Hinweis ist ein Band-Aid, kein echter Workflow. User die regelmäßig Serien importieren, brauchen den Serien-Assistenten (#93 Stufe 2). Aber für den gelegentlichen Fall („Ups, das ist eigentlich eine 3-Teilige Doku-Reihe") ist der Hinweis besser als gar kein Ausweg.

**Alex-Entscheidung:** Hinweistext in Kette 1 aufnehmen (Empfehlung, minimaler Aufwand) oder weglassen (User muss Wizard schließen und manuell zur Serien-Ansicht navigieren)?

*Ende Produktberater-Briefing. Bereit für Rückfragen oder Anpassungen vor der Übergabe an die nächsten Rollen.*
