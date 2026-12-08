# Kreativteam-Vollplanung (`Modus: briefing`) — Doku-Assistent, Fremdquellen (Mediathek / Direkt-Links / Lokale Datei-Infos & Standbilder) & Typ-Umschalter `Film · Doku · Serie` (`ROADMAP #93` Stufe 1 + `#47`, 2026-12-08)

## 1. Modus, Rollen & strikte Arbeitsgrenzen

- **Modus:** `Modus: briefing` — **`ohne plan-reviewer`** (das aufrufende äußere Modell prüft `briefing.md` vor Freigabepunkt 2 selbst hart gegen Hausregeln, `AGENTS.md` und alle Rollen-Rohoutputs). **Niemals `rechercheur`** und **niemals `repo-operator`** oder `pr-operator` aufrufen!
- **Arbeitsverzeichnis (`--dir`, strikte Pfadgrenze):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93`
  *(WICHTIG: Ausschließlich Dateien unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93` lesen oder schreiben! Niemals Pfade außerhalb dieses Worktrees öffnen oder referenzieren — sonst bricht der Headless-Wächter sofort mit `AUTO_REJECT` Exit 7 ab!)*
- **Zu konsultierende Subagenten (alle vier einbeziehen; Übergabe des kompakten Faktenpakets + Pfad zu `marktrecherche.md` direkt im `task`-Prompt, damit kein Subagent das Repository flächig crawlt):**
  1. `produktberater` — Scope, Etappenschnitt / Ketten-Schnitt (Diff-Budget ≤ 80 KB je Etappe!) & Table-Stakes vs. Ballast:
     - Wie schneiden wir die Etappen (oder ggf. zwei sauber getrennte Ketten, wie Alex ausdrücklich erlaubt hat: *„Genau, das können wir dann in verschiedenen Ketten machen.“*), sodass jede Etappe einzeln im Alltag nutzbar ist und das Diff-Budget von ≤ 80 KB je Gate-A2-Etappe sicher einhält?
     - Wie funktioniert der Medientyp-Wechsel `Film` / `Doku` / `Serie` fachlich sauber in der Smart Inbox (inkl. Mehrfachauswahl-Checkboxen, Filter-Chips `Alle / Filme / Serien / Dokus / Anime`) **und** im geöffneten Assistenten (`Film-Assistent` ↔ `Doku-Assistent` inkl. Zielkategorie `/Filme` vs. `/Dokus/Einzelne Dokus`) — und was passiert, wenn eine Doku sich bei der Suche doch als mehrteilige **Doku-Serie** entpuppt?
  2. `grafiker` — UX/UI-Konzept & HTML-Mockups unter Beachtung von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/frontend-trust-redesign-audit.md` und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/marktrecherche.md`:
     - **Wunsch 1 von Alex (Link-Eingabe in Schritt 1 sofort erkennbar machen):** Da `#mw-wizard-search-input` beim Öffnen fast immer schon mit dem vorgeschlagenen Projektnamen vorbelegt ist, sieht man einen `placeholder` gar nicht! Wie gestalten wir Label / dauerhaft sichtbaren Hilfetext (`aria-describedby`) / Quell-Chips in Schritt 1 so ruhig und eindeutig, dass sofort klar ist: *Hier gehen Titel-Suche UND Direkt-Links (ARD/ZDF/ARTE/3sat-Mediathek, TMDb, OFDb)* — ohne das ruhige K2-/Assistenten-Design zu überladen?
     - **Wunsch 2 von Alex (`Film · Doku · Serie`-Umschalter):** Ist in der Smart-Inbox-Zeile ein klickbares Typ-Badge / Zyklus-Button (`Film` → `Doku` → `Serie` → `Film` mit kleinem Reset-Indikator bei Abweichung von der Auto-Erkennung) oder ein kompaktes 3er-Segment besser — und wie spiegelt der Assistent im Kopfbereich `Film` vs. `Doku` wider (inkl. 1-Klick-Umschalten im Assistenten, falls man erst nach dem Öffnen merkt „Moment, das ist ja eine Doku“)?
     - **Schritt 2 & Schritt 3 bei Fremdquellen:** Darstellung von Mediathek-Einzelsendungen (Sender-Badge, Datum, Dauer-Abgleich), lokaler Datei-Quelle (`Datei-Tags / Infodatei` als Provider-Badge in `nfo_editor.js`) und lokalen Video-Standbildern / Link-Vorschaubildern in Schritt 3 über alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`).
  3. `advocatus` — Sicherheits-, Robustheits-, Edge-Case- & Test-Kollisions-Prüfung:
     - **SSRF-, Größen- & Redirect-Risiken** bei `resolve_mediathek_url_topic` / HTML-Meta-Parsing (`og:image`, `JSON-LD`) und Bild-Download von Dritt-CDNs außerhalb von `image.tmdb.org` (DNS-Rebinding / private IPs, Redirects auf interne Hosts, riesige HTML-/JSON-Payloads, kaputtes JSON-LD, XSS in extrahierten Texten).
     - **FFmpeg-Standbild-Extraktion in Schritt 3:** Performance auf NAS/Docker (schnelles Input-Seeking `-ss` *vor* `-i`), kaputte/sehr kurze Videos (`duration < 5 s`), Temp-Datei-Lebenszyklus / Pfad-Confinement (keine Leichen in Inbox/Temp, kein Path-Traversal über `projectName`), Speichergröße von Base64/Temp-Previews.
     - **Rückbau `#context-movie` & Regressionsfallen:** Welche Stellen in `gui/static/app.js`, `gui/static/index.html` und `tests/frontend/*.test.js` hängen heute noch an `#context-movie`, `#movie-option-*`, `#movie-nas-destination` oder an den bisherigen Override-Klassen `.btn-unlock-movie-series` / `.btn-unlock-series-movie`?
     - **Mediathek-ID-Vertrag & NFO-Schreiben:** Kollisionsfreies ID-Format für Mediathek-Einzelsendungen vs. bestehende Serien-Topics (`fetch_mediathek_episodes` für TV/Doku-Serien darf **nicht** brechen!), `generate_movie_nfo` + `patch_nfo_fields`, Sonderzeichen/XML-Escaping.
  4. `scout` — Clevere Architektur-Hebel & Ausbaustufen:
     - Wie lassen sich `nfo_editor.js` (bestehende Multi-Provider-Badges aus `#92 E4`!), `get_media_info` (`ffprobe -show_format` läuft in `media.py:285` bereits!), `/api/scan-project` und TMDb-/OFDb-URL-Erkennung mit minimalem Code maximal wirksam kombinieren? Trenne scharf in *(a) sofort hoher Hebel in dieser Kette* vs. *(b) spätere Kette / `ROADMAP.md`*.

---

## 2. Alex' Auftrag & Freigabe-Zitate (FP1 abgeschlossen)

- **Alex' Wahl & Zusatzwünsche (wörtlich, 2026-12-08):**
  1. `Alex: „ja Option A aber dann lass uns auch nochmal schauen, wie gut wir mit fremden Metadatenquellen umgehen, z.B. aus der Mediathek bzw. welche Optionen es noch gibt; nutze gerne auch die recherche“`
  2. `Alex: „Ja, Ansatz 2 macht Sinn und den Rest von Ansatz 3 kann man ja dann in die ROADMAP.md aufnehmen, um das gegebenenfalls nochmal später zu verbessern. Was mir wichtig ist, ist, dass auch klar ist, wenn man den Assistenten öffnet, dass man eben auch andere Links dort eingeben kann und nicht nur die reine Filmsuche. Dass wir das da an der Stelle ein bisschen klarstellen. Außerdem wäre es super, wenn man bestimmte Filme, die jetzt nicht direkt als Doku erkannt wurden, dass man die auch als Doku markieren kann. Vielleicht nehmen wir da diesen Umschalter, wir haben ja sowas als Serie oder sowas, vielleicht kann man da so einen Umschalter draus machen, dass man dann durchschalten kann: Serie, Film, Doku, Film, Doku, Serie dann später oder sowas, dass man es richtig benennen kann. Da kannst du ja gerne auch nochmal schauen, wie man das am besten regelt. Genau, das können wir dann in verschiedenen Ketten machen.“`
- **Vorab-Markt- & UX-Dossier (liegt im Worktree bereit):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/marktrecherche.md`

---

## 3. Verifizierter Ist-Stand im Code (Faktenpaket — nicht neu crawlen!)

Alle Pfade liegen unter `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93` (Basis-Commit `061c2a8`, aktuelles Cache-Busting `app.js?v=141` / `style.css?v=141`, `utilities.css?v=1`):

### A. Doku-Weiche & `#context-movie`-Altlast (`gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/index.html`)
1. **Inbox-Erkennung (`gui/api/project_api.py:1848–1922` & `scan-project` Z. `310–329`):**
   - `_scan_inbox_suggestions` setzt `media_type = "doku"` **nur**, wenn der Ordner-/Dateiname oder eine vorhandene `.nfo` wörtlich `"doku"`, `"dokumentation"` oder `"documentary"` enthält. Jede TV-Doku wie `Terra_X_-_Faszination_Tiefsee_2025.mp4` oder `ARTE_Der_grosse_Bruch.mkv` landet als `media_type = "movie"`.
2. **Bisheriger Typ-Override in `Deine Projekte` (`gui/static/app.js:11288–11289, 11327–11348, 13075–13090, 13239–13275`):**
   - Aktuell existieren zwei binäre Sets `unlockedMovieProjects` (`movie -> tv`) und `unlockedSeriesAsMovieProjects` (`tv -> movie`), gerendert als `<a href="#" class="btn-unlock-movie-series">Als Serie / Folge behandeln</a>` bzw. `.btn-unlock-series-movie` (`Als Film behandeln`).
   - Ein Wechsel zu **`doku`** (oder von `doku` zu `movie` / `tv`) existiert **gar nicht**!
   - Zudem prüft `isInboxProjectEligibleForMovieQueue(item)` (`app.js:11345–11348`) hart `getEffectiveInboxMediaType(item) === "movie"` — `doku`-Projekte haben bisher keine Vorab-Queue-Checkbox `.smart-inbox-movie-cb`!
3. **Klick auf „Auswählen“ (`app.js:1905–1946, 13429–13465`):**
   - `handleSmartInboxClick` setzt `currentProjectIsDoku = (mediaType === 'doku')` und klickt `#mode-movie`.
   - In `#mode-movie` (`app.js:1906–1945`): Ist `isDoku === true`, öffnet er die alte Scroll-Ansicht `#context-movie` (`#movie-nas-destination` = `getCatIdBySub("/Dokus/Einzelne Dokus", "3")`, `searchMovie()`, `#preview-modal`); nur bei `isDoku === false` öffnet er `openFilmWizard(...)` (`gui/static/js/film_wizard.js`).
   - **Achtung beim Abbau von `#context-movie` (`advocatus`-Falle!):** Prüft genau, ob `openFilmWizard` bzw. `app.js` aktuell noch versteckte DOM-Elemente wie `#movie-nas-destination`, `#movie-pcloud-destination` oder `#movie-option-*` als Initialwert-Speicher mitliest (`app.js:1923–1928`, `12179–12183`, `saveConversionSettings`), und welche bestehenden Frontend-Tests in `tests/frontend/*.test.js` diese IDs oder `.btn-unlock-movie-series` referenzieren!
4. **Assistenten-Suchfeld (`gui/static/index.html:2783–2910`, `gui/static/js/film_wizard.js:2850–2960`):**
   - `<h3 id="mw-wizard-title">Film-Assistent</h3>`, Step-1-Label `Film suchen`, `<input id="mw-wizard-search-input" placeholder="Filmtitel oder TMDb/OFDb-Suchbegriff...">`.
   - Da `openFilmWizard({ query: cleanedQuery, ... })` das Feld sofort mit `cleanedQuery` füllt, ist der `placeholder` beim Öffnen **unsichtbar**; es gibt keinen sichtbaren Hinweis, dass Direkt-Links funktionieren.
   - `film_wizard.js:2862` ruft bisher starr `/api/search?type=movie&q=...` mit `380 ms` Typeahead ab `>= 2` Zeichen auf.

### B. Fremdquellen-Schwachstellen & Bugs im Backend (`gui/api/search_api.py`, `gui/mw_metadata.py`, `gui/workers/processor.py`, `gui/core/media.py`)
1. **URL-Suche in `GET /api/search` (`gui/api/search_api.py:408–478`):**
   - Erkennt `q.startswith(("http://", "https://"))`, unterstützt bisher aber nur `fernsehserien.de` (immer `tv`) und `_is_supported_mediathek_url(q)` (18 öffentlich-rechtliche Domains in `MEDIATHEK_URL_DOMAINS`). Eingefügte **TMDb-Links** (`themoviedb.org/movie/<id>`) oder **OFDb-Links** (`ofdb.de/film/<id>,...`) liefern heute `[]`!
   - Bei Mediathek-URLs ruft er `resolve_mediathek_url_topic(q)` (`mw_metadata.py:3290–3362`) auf, das die HTML-Seite lädt, aber bei `for sep in [" - ", " | ", " • "]: title = title.split(sep)[0]` sämtliche Untertitel abschneidet (`ROADMAP #47`) und `og:title`, `og:description`, `og:image` sowie `application/ld+json` komplett verwirft. Außerdem setzt Zeile `468–469` für `media_type == "doku"` fälschlich `"Serie aus URL"` statt Einzeldoku.
2. **Mediathek-Suche & NFO-Absturz (`gui/mw_metadata.py:1661–1691, 1773–1783, 2040–2057, 3365–3413`):**
   - `search_mediathek(query)` (`Z. 3365`) fragt `https://mediathekviewweb.de/api/query` ab, wirft aber `title`, `description`, `timestamp`, `duration` weg und dedupliziert nur nach `topic` (`id: topic_clean`, z. B. `"Terra X"`). *(Wichtig: Für Serien / `fetch_mediathek_episodes` wird die Topic-Suche weiterhin gebraucht — also Serien-Pfad nicht brechen, sondern für Film/Einzeldoku eigene Einzelsendungs-Treffer mit eindeutigem Präfix wie `mediathek_item:...` oder Payload-Cache/Lookup bereitstellen!)*
   - `fetch_movie_nfo_data("mediathek", movie_id)` (`Z. 2040`) nimmt immer `eps["1"]` (älteste Folge des Topics!).
   - `generate_movie_nfo` (`Z. 1661`) prüft nur `tmdb_id.startswith("url_mediathek:")`, ignoriert `provider == "mediathek"` ohne dieses Präfix (fällt in TMDb-API `Z. 1774` → 404-Fehler in `processor.py:2953–2968`!) und schreibt selbst bei `url_mediathek:` weder `plot`/`year` aus der Quelle noch `<studio>` (Sender) oder `<genre>`.
3. **Lokale Datei-Metadaten (`gui/core/media.py:282–330`, `gui/api/project_api.py:253–415`):**
   - `get_media_info` ruft `ffprobe -v quiet -print_format json -show_format -show_streams` bereits auf, ignoriert aber `format.tags`. Ebenso werden MediathekView-`.txt`-Begleitdateien (`Sender:` / `Thema:` / `Titel:` / `Datum:` + Beschreibung) im Projektordner bisher nicht ausgelesen.
   - `nfo_editor.js` unterstützt seit `#92 E4` beliebige Provider-Keys in `setProviderComparison({ providers, provider_order })` mit klickbaren Feld-Badges! Eine erkannte lokale Quelle (`local_info` / `Datei-Info`) oder `mediathek` kann sich dort nahtlos einreihen.
4. **Artwork in Schritt 3 (`gui/mw_metadata.py:1244–1595`, `gui/api/search_api.py:863–899`, `gui/static/js/film_wizard.js`):**
   - `validate_tmdb_image_url()` (`mw_metadata.py:1318`) erlaubt nur `https://image.tmdb.org/...`; daneben unterstützt `apply_movie_artwork_overrides` bereits sichere Data-URLs (`data:image/...;base64,...`) über `decode_and_validate_uploaded_image()` (Magic-Bytes JPEG/PNG/WebP, max. 15 MB)!
   - *Wichtiger Architektur-Hinweis für `scout` & `advocatus`:* Wenn das Backend für Video-Standbilder (`ffmpeg`) oder für ein serverseitig streng SSRF-geprüftes Mediathek-Vorschaubild das validierte Bild kontrolliert bereitstellt (bzw. signiert/geprüft als Kandidat oder lokaler Projekt-Frame-Endpunkt übergibt), braucht `apply_movie_artwork_overrides` keinerlei offene URL-Whitelist für beliebige Internet-URLs!

---

## 4. Zu klärende Kernfragen für das Briefing

1. **Ketten- & Etappenschnitt (Diff-Budget ≤ 80 KB je Etappe!):**
   - Passt das Gesamtvorhaben sauber in **eine Kette mit 2–3 Etappen** (z. B. **E1:** Backend-Fremdquellen — Mediathek-Einzelsendungen, Smart-URL-Parser inkl. `#47` & TMDb/OFDb-Links, lokale `ffprobe`-/`.txt`-Metadaten & NFO-Generierung; **E2:** Doku-Assistent im Frontend + `Film · Doku · Serie`-Umschalter in Smart Inbox & Wizard + sichtbare Link-Eingabe + Abbau/Entkopplung `#context-movie`; **E3:** Artwork-Fallback in Schritt 3 mit lokalen `ffmpeg`-Video-Standbildern & Mediathek-Link-Vorschaubild + `ROADMAP.md`-Update inkl. neuem Item für TVDB-Movies/Wikipedia) — **oder** ist es wegen Diff-Budget und Testumfang klüger, **Kette 1 (E1 + E2: Doku-Assistent, Typ-Umschalter, Link-Eingabe, Mediathek-Einzelsendungen & lokale Datei-Metadaten)** jetzt komplett durchzuplanen und **Kette 2 (Video-Standbilder & Link-Vorschaubild in Schritt 3)** als direkt anschließende eigene Kette sauber abzugrenzen? Prüft das ehrlich anhand der Dateigrößen und des 80-KB-Diff-Budgets!
2. **UX & Verhalten des `Film · Doku · Serie`-Umschalters:**
   - Wie funktioniert das Durchschalten / Umschalten in `Deine Projekte` konkret (Einzeldateien, Einzelvideo-Ordner, Mehrvideo-Ordner, Vorab-Queue-Checkbox `.smart-inbox-movie-cb` auch für `doku` nutzbar, sodass man sogar mehrere Dokus hintereinander im Assistenten abarbeiten kann, oder gemischte Film+Doku-Queue mit pro-Eintrag-Modus)?
   - Wie verhält sich der Umschalter `Film ↔ Doku` direkt im geöffneten Assistenten (ändert Titel, Standard-Zielkategorie `/Filme` vs. `/Dokus/Einzelne Dokus` und Suchmodus, ohne bereits getippte Eingaben zu verlieren), und wie wechselt man sauber in die Serien-Ansicht, falls man im Doku-Assistenten merkt, dass es eine mehrteilige Doku-Serie ist?
3. **Sichtbarkeit & Bedienung der Link-Eingabe in Schritt 1:**
   - Exakter Text, Platzierung (`<label>` / persistenter Hilfetext mit `aria-describedby`), unterstützte Link-Typen (Mediathek-Domains + TMDb-Film-URL + OFDb-Film-URL) und Verhalten beim Einfügen (`paste`-Event / Typeahead-Schutz für URLs).
4. **Sicherheit & Fehlerpfade:**
   - Größen-/Timeout-/Redirect-/IP-Grenzen beim Abruf von Mediathek-Webseiten (HTML max. z. B. 1–2 MB, keine privaten/Loopback-IPs nach DNS-Auflösung, Redirects nur innerhalb `MEDIATHEK_URL_DOMAINS`), XML-/XSS-Sicherheit aller extrahierten Felder und saubere Rückwärtskompatibilität bestehender Backend- & Frontend-Tests.

---

## 5. Pflicht-Artefakte, exakte Vorlagen & Grenzen

1. **Ungekürzte Rohoutputs aller 4 konsultierten Rollen schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/scout.md`

2. **Technisches Briefing schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/briefing.md`
   - **Zwingendes Format für `briefing.md` (Plan-Vertrag kompatibel mit Gate A2):**
     ```markdown
     ---
     kind: plan
     status: draft
     roadmap_item: "93"
     session: 2026-12-08-doku-assistent-93
     approved_by: alex
     approved_on: YYYY-MM-DD
     approval_quote: "<wird nach FP2 eingetragen>"
     source: kreativteam
     ---

     # Feature Briefing: ...

     ## 1. Problemstellung
     ...
     ## 2. Zielnutzer
     ...
     ## 3. Akzeptanzkriterien
     (Alle Kriterien menschenlesbar & als Testfall prüfbar mit Präfix `E1-AK1`, `E1-AK2`, `E2-AK1` ...: `- [ ] **E1-AK1 (...):** Es prüft, dass ...`)

     ## Etappen
     (Maximal 3 Etappen, jede mit Ziel, Akzeptanzkriterien, exakt benannten `Erlaubte Dateien` — Produktivdateien einzeln, Tests als `tests/test_*.py` / `tests/frontend/*.test.js` statt `tests/**`, damit `conftest.py` und `tests/fixtures/**` geschützt bleiben —, realistischer `Diff-Schätzung` ≤ 80 KB und `Abbruchkriterium`.)

     ## Architekturentscheidungen (ADRs)
     (3–7 präzise ADR-Blöcke mit Entscheidung / Alternativen inkl. Rollen-Dissens / Begründung / Konsequenzen.)

     ## 4. Bewusst verworfen (Scope-Eingrenzung & Dissens-Dokumentation)
     (Inkl. Zuordnung zu `[produktberater]`, `[advocatus]`, `[grafiker]`, `[scout]` sowie Vermerk des neuen `ROADMAP.md`-Folgepunkts für TheTVDB-v4-Movies & Wikipedia/Wikidata.)

     ## 5. Quellen, Referenzen & Lizenzen
     - **Referenzen / Inspirationsquellen:** ...
     - **Third-Party-Code / Bibliotheken (inkl. Lizenz):** ...
     - **Assets / Icons / Fonts / Screenshots / Designs:** ...
     - **Lizenzstatus / offene Freigaben:** ...
     ```

3. **Zusammenfassung für Alex (Freigabepunkt 2) schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/ALEX_ZUSAMMENFASSUNG.md`
   - **Zwingendes Format für `ALEX_ZUSAMMENFASSUNG.md` (max. 1 Bildschirmseite, erwachsene Alltagssprache ohne unerklärte Fachbegriffe):**
     - `## Was wird gemacht?`
     - `## Warum?`
     - `## Risiken in Klartext`
     - `## Offene Fragen an dich` (falls Entscheidungen an FP2 offen sind, jeweils mit klarer Executive Recommendation: Empfehlung, Kurzbegründung, Trade-off, Frage; sonst explizit `Keine offenen Fragen.`)
     - `## Deine Entscheidung` (`- [ ] Freigabe — weiter zur Ausführung` / `- [ ] Rückfragen / Anpassungswünsche`)

4. **Vorab-Stopp nur bei echten Grundlagen-Lücken (`informationsbedarf.md`):**
   - Falls wirklich entscheidende Bewertungsgrundlagen fehlen, nicht raten, sondern ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93/docs/sessions/2026-12-08-doku-assistent-93/informationsbedarf.md` mit `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` schreiben und stoppen. Unkritische Detailfragen stattdessen gebündelt in `ALEX_ZUSAMMENFASSUNG.md` unter `## Offene Fragen an dich` sammeln.

5. **Strikte Grenzen:** Keine Änderungen an Produktiv- oder Testcode, `status: draft` im Briefing belassen (FP2 gehört allein Alex!), kein `plan-reviewer`, kein `rechercheur`, kein `repo-operator`, und ausschließlich Pfade unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-wizard-93` verwenden!
