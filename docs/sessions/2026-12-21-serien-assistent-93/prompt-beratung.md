# Kreativteam-Beratung (`Modus: beratung`) — Geführter Serien- & Doku-Serien-Assistent (`ROADMAP #93` Stufe 2, Ansatz 2)

## 1. Modus, Rollen & strikte Leitplanken

- **Modus:** `Modus: beratung` (reine Vorab-Beratung & Meinungsrunde vor dem technischen Bauplan).
- **Arbeitsverzeichnis:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93` (absolut). Schreibe ausschließlich unterhalb dieses Verzeichnisses; leite keine Pfade außerhalb davon ab.
- **Zu konsultierende Subagenten (exakt diese drei, niemals `rechercheur`, niemals `repo-operator`):**
  1. `produktberater` (Nutzerwert, Schritt-Architektur, Staffel-2+-Alltagsfluss, Table Stakes vs. Ballast, Tag-2-Wartung)
  2. `grafiker` (Visuelle Hierarchie im bestehenden `.mw-wizard-*`-Designsystem, scannbare Folgen-Zuordnung ohne Scroll-Wüste, Medientyp-Umschalter, konkrete HTML-Struktur-Mockups)
  3. `advocatus` (Staffel-2+-Überschreibschutz vs. bewusste Änderung in Outbox→NAS-Transfer, SSRF-/Pfad-/Symlink-Grenzen bei TV-Artwork & URL-Auflösung, Race-Conditions bei Suche/Episoden-Abruf, Regressionsrisiken beim Rückbau von `#context-series` / `#context-movie` / `#preview-modal-overlay`)
- **Strikte Verbote:**
  - Schreibe **keine** technische `briefing.md`, rate **keine** `Erlaubte Dateien`-Listen oder Testdatei-Zuschnitte und führe **keine** Code-Änderungen aus.
  - Tippe **keine** `<rolle>.md`-Dateien manuell ab (`opencode-guarded-run.py --extract-raw-dir` extrahiert die Subagenten-Rohoutputs mechanisch und ungekürzt).
  - Durchsuche das Repository nicht flächig — arbeite primär mit diesem verifizierten Faktenpaket und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/marktrecherche.md` (max. 2–4 gezielte Datei-Reads pro Subagent ausschließlich innerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/`, niemals `.env*`).
  - Optionale Dateien `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren in diesem Projekt **nicht** (nicht danach suchen; Design-Referenz ist `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/frontend-trust-redesign-audit.md`).

---

## 2. Alex' Auftrag & gewählter Rahmen (O-Ton)

- **Initialer Wunsch:** `Alex: „Bitte lies stand.md angehen; ich würde gerne an einem serien wizard arbeiten so wie bei Filmen und Doku Filmen“`
- **Richtungs-Entscheidung & Beratungs-Go:** `Alex: „ja Ansatz 2 mit dem Krativteam“`
- **Gewählter Ansatz 2 (Scope-Rahmen):**
  - Vollwertiger geführter Assistent für **Serien** (`/Serien`) und **Doku-Serien** (`/Dokus/Doku-Serien`) auf Augenhöhe mit dem bestehenden Film- und Einzeldoku-Assistenten (`#modal-film-wizard`), umgesetzt in mehreren sauberen Etappen inklusive abschließendem Rückbau der alten Scroll-Ansichten (`#context-series`, versteckte Brücke `#context-movie` und `#preview-modal-overlay`).
  - **Bewusst ausgeklammert (war Ansatz 3):** Keine eigene Bildauswahl pro einzelner Staffel (`season01-poster.jpg`), keine manuelle Thumbnail-Auswahl pro Einzelfolge und keine „Mehrere verschiedene Serien hintereinander“-Vorab-Queue (eine Inbox-Seriengruppe verarbeitet bereits alle markierten Folgen/Staffeln *einer* Serie in einem Durchlauf).

---

## 3. Verifizierte Ist-Fakten aus der Codebasis (vom Host-Agenten am echten Code geprüft)

### A. Bestehender Film- & Einzeldoku-Assistent (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/gui/static/js/film_wizard.js`, 5.092 Zeilen)
- Lebt in `#modal-film-wizard` (`gui/static/index.html:2976`) mit 1:1-DOM-Parität zu `buildWizardDom()`.
- **4 Schritte:** `1. Quelle suchen` (`380 ms` Live-Typeahead mit `AbortController` + `searchRequestSeq`, Direkt-Link-Auflösung für Mediathek/TMDb/OFDb, 1-Klick-Google-Suche, Gegentreffer-Paarung TMDb ↔ OFDb, „Manuell eintragen“) → `2. Metadaten` (`renderNfoEditor` aus `gui/static/js/nfo_editor.js` mit Multi-Provider-Feld-Badges, `FSK suchen ↗`, `Datei-Info`-Chip, `renderCollectionsPicker` aus `gui/static/js/collections_ui.js`) → `3. Artwork` (3 Rollen-Tabs `Poster (2:3)` / `Hintergrundbild (16:9)` [geordnete Mehrfachauswahl bis 10 als `fanart-1.*`] / `Logo`, TMDb-Bildsuche auch bei Fremdprovider/Manuell, `#108` Staged-Senderbilder & `ffmpeg`-Video-Szenen, lokaler Upload bis 15 MB, explizite Abwahl `"none"`) → `4. Übersicht` (stilles Prefetching ab Schritt 3 via `#106`, Zielpfad + Ähnliche-Titel-Hinweis + Video-/Untertitel-/Junk-Auswahl via `gui/static/js/preview_render.js` + zweigeteilte Optionen Qualität/H.265/Original-löschen vs. Speicherziele).
- Header besitzt bereits Dateinamen-Unterzeile (`#mw-wizard-project-subtitle`), `Film | Doku`-Umschalter und einen Serien-Ausweg (`onSwitchToSeries`).

### B. Heutiger Serien-Altpfad (`gui/static/index.html:753-923, 2162`, `gui/static/app.js:3646-5285, 10463-10750, 13598-13780`)
1. **Alle Einstiegswege in den Serien-Workflow:**
   - Klick auf ein als `tv` erkanntes (oder per `Film · Doku · Serie`-Aufklapp-Umschalter in `Deine Projekte` auf `Serie` gestelltes) Projekt in der Smart Inbox (`currentProject` gesetzt, `projectFiles` aus `/api/scan-project`).
   - Klick auf Serien-Gruppenbanner (Einzelstaffel-/Mehrstaffel-Erkennung `#71`/`#74`/`#87`) oder Bulk-Auswahl mehrerer Folgen-Ordner (`startSeriesGroupWorkflow(groupName, files)` in `app.js:13598`, wobei `currentProject = ""` und `activeSeriesGroupFiles = [...files]` gilt!).
   - Wechsel aus dem Film-/Doku-Assistenten auf Serie (`switchWizardProjectToSeries`) bzw. Rückwechsel bei Einzelfilm-/Einzeldoku-Treffer in der Serien-Suche (`openMovieOrDokuFromSeriesSearch`, `app.js:3754`).
2. **Automatische Wiedererkennung & Serien-Profile:**
   - `detectExistingSeries(projectName)` (`app.js:3646`) fragt `/api/series/detect` (`gui/api/search_api.py:727`) ab: findet vorhandene Serienordner auf NAS/Outbox, liest `tvshow.nfo` (`show_id`, `provider`, `title`, `year`, `plot`, `mw_data`, `metadata_collections`, `existing_seasons`) und wählt die Serie automatisch vor.
   - `selectShow()` (`app.js:4007`) gleicht zusätzlich `/api/series/find-folder-by-id` (bestehender NAS-Ordnername per Provider-ID), `/api/profile?show_name=...` (gespeicherte Serien-Einstellungen: `auto_h265` unter Beachtung effizienter AV1/HEVC/VP9-Codecs aus `#105`, `copy_to_nas`, `copy_to_pcloud`, `nas_destination_id`, `pcloud_destination_id`, `force_absolute_season_1`, `all_seasons`), `series-nas-folder-override` (mit NAS-Ordner-Autocomplete), `/api/fetch-show-info` und `/api/guess-season` ab.
   - Lokale Profile (`data/profiles/*.json`, in `#115` bereits mit `profiles_lock` & `resolve_confined_profile_path` gehärtet) lassen sich bisher oben in `#context-series` über `#series-local-profile-select` filtern/laden und beim Ausführen automatisch speichern (sofern `#series-option-no-profile` nicht gesetzt ist; vgl. auch offenen Mini-Punkt `ROADMAP #46`: frisch erstellte Profile ohne Page-Reload im Dropdown aktualisieren).
3. **5 Serien-Suchquellen & Episoden-Zuordnung:**
   - `/api/search?type=tv` (`search_api.py:472-541`) durchsucht `search_all_db` (TheTVDB, TMDb TV, TVmaze, `fernsehserien.de`) + `Freie Mediathek-Suche` (`url_mediathek:<q>`) sowie Direkt-URLs von `fernsehserien.de` und öffentlich-rechtlichen Mediatheken (`resolve_mediathek_url_topic`; TMDb-TV- oder TVDB-Serien-URLs werden in `/api/search` aktuell noch *nicht* als Direkt-Link geparst — nur TMDb-/OFDb-*Film*-URLs!).
   - `fetchEpisodes()` + `renderMatchingMatrix()` (`app.js:4373-4913`) laden `/api/fetch-episodes` (Einzelstaffel oder `season=all`) und `/api/match-episodes` (liefert `matches` + `duplicates` mit Dateigröße & Auflösung). Bei Dropdown- oder S/E-Override-Änderung prüft `/api/check-nas-duplicate` live auf vorhandene Folgen auf dem NAS (Klick auf `.duplicate-badge` öffnet den bestehenden Video-Vergleichs-/Upgrade-Dialog). Pro Zeile gibt es ein `<details>` zum Überschreiben von Staffel, Episode, Episodentitel, Erstausstrahlung und Plot (`/api/metadata/fetch?media_type=episode`).
   - **Verifizierter Alt-Defekt im manuellen Serien-Modus (`app.js:4549`):** `.btn-scrape-row` („Episode URL Scraping“) ruft noch `POST /api/yt/fetch` (in `#100` gelöscht!) und `window.alert()` auf.
4. **Serien-spezifische Optionen & Vorschau-Warnungen (`openPreviewModal`, `app.js:10463-10652`):**
   - Serien-Zusatzoptionen gegenüber Filmen: `series-nas-folder-override` (Zielordnername auf dem NAS), `Absolutes Nummerieren (Staffel 1)` (`force_absolute_season_1`), `Ist Anime` (`is_anime`), `Profil nicht speichern` (`no_profile`).
   - Serien-spezifische Warnungen in `/api/preview_process` (`gui/api/queue_api.py`): **Jahreszahlen-Staffel-Warnung** (`season >= 1000`, z. B. `Staffel 2026` statt `Staffel 56`, sofern nicht `force_absolute_season_1`) und **NAS-Ordnernamen-Abweichung** (`data.show_name_mismatch` mit 2 Direkt-Buttons *„NAS-Ordnernamen übernehmen“* vs. *„Metadaten-Namen übernehmen“*).

### C. Verifizierte Backend-Lücken für Ansatz 2 (`gui/api/search_api.py`, `gui/mw_metadata.py`, `gui/workers/processor.py`)
1. **`generate_tvshow_nfo` ignoriert bisher `fsk` und `genres` aus `nfo_overrides` (`mw_metadata.py:2764, 2947, 3064`):** Nur `title`, `plot`, `year` und `collections` werden aus `nfo_overrides` übernommen.
2. **Kein Multi-Provider-Feldvergleich für Serien (`search_api.py:1056`):** `fetch_movie_comparison_data` ist auf `movie`/`doku` beschränkt, obwohl `fetch_show_nfo_data` (`mw_metadata.py:2218`) bereits dasselbe Feld-Schema (`title`, `plot`, `year`, `fsk`, `genres`, `keywords`) für `tvdb` und `tmdb_tv` liefert!
3. **Keine Serien-Artwork-Kandidaten-API (`search_api.py:953-1015`):** `/api/artwork/candidates` bedient bisher nur `movie` und `doku`. Dabei kennt `mw_metadata.py` (Z. `2988-3040`) bereits TheTVDB v4 `artworks[]` (`type` `2` Poster, `3` Fanart, `23` Clearlogo) zusätzlich zu TMDb TV (`/3/tv/{id}/images`) und dem `#108`-Staged-Store (Senderbilder + eingebettete Cover + `ffmpeg`-Szenen der ersten/repräsentativen Episodendatei).
4. **Kritische Outbox→NAS-Transfer-Semantik bei Staffel 2+ (`processor.py:12-28, 413-475, 1803-1843`):**
   - `process_worker` erzeugt Serien-Metadaten zunächst in `Outbox/Serien/<Show>` (dort liegen bei Staffel 2 keine Altdateien) und kopiert sie erst im Transfer-Thread (`_handle_transfer_task`) nach `NAS/Serien/<Show>`.
   - `_handle_transfer_task` (`processor.py:420`) überspringt auf dem NAS **jede bereits vorhandene Datei** (`tvshow.nfo`, `poster.jpg`, `fanart.jpg`, `logo.png`), aktualisiert in einer existierenden NAS-`tvshow.nfo` nur `<mw_data>` und `<set>`-Sammlungen und kennt in `_get_series_meta_files()` (`processor.py:11-28`) noch **keine Multi-Backdrops** (`fanart-1.*`..`fanart-9.*` / `backdrop-1.*`..`backdrop-9.*` / `.webp`).
   - *Konsequenz:* Ohne expliziten Unterscheidungs-Vertrag zwischen *„Bestehende NAS-Bilder/Stamm-NFO behalten (Default bei vorhandener Serie)“* und *„Vom Nutzer im Assistenten aktiv geänderte Stamm-Metadaten / neu gewähltes Artwork auf dem NAS anwenden“* gingen bewusste Änderungen bei Bestandsserien im Transfer-Thread still verloren!

---

## 4. Konkrete Beratungsfragen an das Team

Bitte prüft und beantwortet aus eurer jeweiligen Rollenperspektive konkret (inkl. Benennung offener Fragen, Risiken, Dissens und Code-Prüfaufträgen statt Glattbügeln):

1. **Schritt-Architektur & Staffel-2+-Schnellweg (4 vs. 5 Schritte + Navigation):**
   - Sollen wir den Serien-Assistenten in **5 klar fokussierte Schritte** (*1. Serie & Quelle → 2. Serien-Infos & Sammlungen → 3. Folgen zuordnen → 4. Serien-Artwork → 5. Übersicht & Start*) gliedern, oder zwei Schritte zusammenlegen, um bei 4 Schritten zu bleiben?
   - Wie funktioniert der **Alltags-Schnellweg für bereits bekannte Serien** (`tvshow.nfo` auf dem NAS automatisch erkannt oder lokales Serien-Profil gewählt + Staffel automatisch erraten): Direkt-Einstieg in den Folgen-Schritt mit anklickbaren erledigten Schritten 1–2, oder prominenter 1-Klick-Banner/Button in Schritt 1 (*„Bekannter NAS-Bestand erkannt — direkt zur Folgen-Zuordnung →“*)?
2. **Saubere Modul- & UI-Architektur (`series_wizard.js` vs. `film_wizard.js` + Medientyp-Wechsel):**
   - Wie schneiden wir das Frontend-Modul sauber (eigenes `gui/static/js/series_wizard.js` + eigenes `<dialog>`/Modal-Element auf gemeinsamem `.mw-wizard-*`-Styling und geteilten Helfern `nfo_editor.js` / `collections_ui.js` / `preview_render.js`, statt das 5.092-zeilige `film_wizard.js` weiter aufzublähen)?
   - Wie soll der Header-Umschalter zwischen **`Serie | Doku-Serie`** (Zielkategorie `/Serien` vs. `/Dokus/Doku-Serien`) und der Ausweg zu **`Film / Einzeldoku`** gestaltet sein — sowohl bei Einzelprojekten als auch bei Inbox-Seriengruppen (`activeSeriesGroupFiles`)?
3. **Scannbare Folgen-Zuordnung ohne Scroll-Wüste (Schritt „Folgen zuordnen“):**
   - Wie gestalten wir die Episoden-Zuordnung für 1 Folge, eine komplette 24-Folgen-Staffel, gemischte Mehrstaffel-Pakete (`Alle Staffeln`) und den manuellen Modus (inkl. Ersatz des toten `/api/yt/fetch`-Scrapers durch die gehärtete Mediathek-URL-Auflösung und Wegfall aller `window.alert()`-Aufrufe)? Welche Kompakt-Informationen gehören direkt in die Zeile (Dateiname mit lesbarem Ende, Ziel-Folge, NAS-Duplikat-Chip mit Klick auf den bestehenden Video-Vergleich, Überspringen) und was klappt per `<details>` auf?
4. **Bestandsserien-Vertrag (Staffel 2+), Sicherheit & Etappenschnitt bis zum Altbau-Abriss:**
   - Welches exakte Standard- & Override-Verhalten brauchen Schritt 2 (Serien-Metadaten) und Schritt 4 (Serien-Artwork), wenn die Serie bereits auf dem NAS existiert (*„Vorhandene NAS-Bilder behalten“* als sicherer Default vs. gezieltes Ersetzen einzelner Rollen Poster/Backdrop/Logo inkl. Multi-Backdrop-Bereinigung und `patch_nfo_fields` auf bestehender NAS-`tvshow.nfo`)?
   - Welche Sicherheits-Invarianten (`advocatus`: URL-Direkteingabe TMDb-TV/TVDB/fernsehserien/Mediathek ohne SSRF, Pfad-Confinement von `nas_show_folder` und Gruppen-`files[]`, `#108`-Staged-Fallback für Gruppen ohne `currentProject`) und welche Rückbau-Abhängigkeiten (`#context-series`, `#context-movie`, `#preview-modal-overlay`, NFO-Agent Serie, Duplikat-Upgrade-Modal, `ROADMAP #46`) müssen im Etappen-Bauplan zwingend beachtet werden?

---

## 5. Ergebnisformat & strikte Zielpfade

- Schreibe **ausschließlich** die Gesamtsynthese nach:
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/synthese.md`
  *(Die ungekürzten Rohoutputs `produktberater.md`, `grafiker.md` und `advocatus.md` extrahiert `opencode-guarded-run.py --extract-raw-dir` automatisch — schreibe `<rolle>.md` nicht selbst!)*
- `synthese.md` muss enthalten:
  1. Kernthesen mit klarer Rollen-Zuordnung (`[produktberater]`, `[grafiker]`, `[advocatus]`),
  2. Konsens sowie explizit dokumentierten Dissens / verworfene Alternativen,
  3. Quellen-, Referenz- & Lizenzhinweise,
  4. Pflichtabschnitt `## Offene Fragen & Prüfhinweise für den Bauplan`, sauber getrennt in:
     - `(a) Richtungs- & Entscheidungsfragen an Alex` (maximal 3–4 priorisierte echte Produkt-/Scope-Entscheidungen — leer lassen / `Keine.`, falls im Rahmen von Alex' Ansatz-2-Go bereits alles klar entscheidbar ist),
     - `(b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code` (konkrete technische Prüfpunkte für das Briefing),
  5. Eine klare **Executive Recommendation**.
- Nur falls eine Rolle unter `Offener Informationsbedarf` fehlende entscheidungsrelevante Fakten meldet, ohne die ihre Empfehlung geraten wäre: schreibe stattdessen ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/informationsbedarf.md` (`## A.` / `## B.` mit `[<rolle>]`) und stoppe.
