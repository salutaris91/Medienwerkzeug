# Kreativteam-Beratung — Rundum-Verbesserung & Straffziehen der Inbox (2026-11-29)

## 1. Modus & Rollen

- **Modus:** `Modus: beratung` (offene Ideen-, UX-, Produkt- und Risiko-Runde **ohne** `briefing.md`/ADR und **`ohne plan-reviewer`**).
- **Arbeitsverzeichnis (strikte Pfadgrenze):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum`
  *(Wichtig: Ausschließlich Pfade innerhalb dieses Worktrees lesen oder schreiben — niemals Pfade außerhalb referenzieren oder öffnen!)*
- **Zu konsultierende Subagenten (alle vier einbeziehen, Kontext-Faktenpaket im `task`-Aufruf mitgeben, damit kein Subagent das Repo flächig crawlt):**
  1. `scout` — divergente Ideen („nach rechts und links denken“: Was macht die Inbox spürbar transparenter, schneller, aufgeräumter und komfortabler? Wo schlummern blinde Flecken oder clevere Vereinfachungen?)
  2. `grafiker` — Informationsarchitektur, Hierarchie, Lade-/Leer-/Fehler-/Verarbeitungszustände, Entschlackung („straffziehen“ statt Button-Wildwuchs). *Hinweis für `grafiker`:* Eine separate `docs/designsprache.md` existiert im Projekt noch nicht; verbindliche Referenz sind das bestehende CSS-Variablen-/Theme-System in `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/static/style.css` sowie `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/docs/frontend-trust-redesign-audit.md`. Bitte 2–3 reale Referenz-Apps/Patterns mit Quelle benennen und kompakte HTML/UI-Struktur-Skizzen liefern.
  3. `produktberater` — kritischer Scope-Wächter: Welche Ideen bringen im echten Medien-Alltag (Filme, Serien-Staffeln, Einzelvideo-Ordner, Dokus, Downloads) maximalen Nutzen pro Review-Aufwand, wo kann man bestehende Dopplungen rund um die Inbox **straffziehen/reduzieren**, und wie schneidet man ein sauberes Etappenpaket?
  4. `advocatus` — kalte Risiko-, Edge-Case-, Concurrency- und Sicherheitsanalyse (Dateibewegungen/Quarantäne in `processor.py`, Race Conditions zwischen 6s-Polling, Cache-Invalidierung, `ffprobe`-Last auf NAS/SMB/Docker, XSS/Escaping, Pfad-Confinement).

---

## 2. Ziel & Alex' Auftrag im Wortlaut

Alex möchte ausgehend von der Inbox-Hygiene (`ROADMAP #81` + `#68`) bewusst weiter greifen und das Kreativteam offen denken lassen:

- **Alex (2026-11-29, Nachricht 1):**
  > „ich würde gerne Option 2 nehmen und noch erweitern; dass man rund um die Inbox schaut, was man verbessern kann; z.B. auch während diese geladen wird, das transparent machen und ggf. weiterre Transparenz bzw. Komfort Features“
- **Alex (2026-11-29, Nachricht 2 — Klasse-B-Go für diese Beratungsrunde):**
  > „Wollen wir diese Fragen auch an das Kreativteam richten? Du hast es ja schon vorgeschlagen. Ich finde das auch gut. Ich würde den Ansatz vielleicht offen lassen und das Kreativteam einfach kreativ sein lassen in der Hinsicht und auch mal nach rechts und links denken, wie man die Inbox und so noch alles gleich mit verbessern und straffziehen kann.“

Der Zuschnitt ist also **bewusst noch offen**: Das Team soll sowohl konkrete Schmerzpunkte lösen als auch rechts und links schauen, wie sich der gesamte Inbox-Arbeitsbereich transparenter, schneller, ruhiger („straffgezogen“) und komfortabler gestalten lässt.

---

## 3. Verifizierter Ist-Stand im Code (Branch `feat/inbox-rundum` auf `e1b679d`)

Alle folgenden Punkte wurden vorab direkt am Code verifiziert (als Faktenpaket an alle Subagenten weitergeben):

### A. Ladefluss, Caching & Transparenz-Lücken beim Öffnen
1. **Leeres Container-DIV ohne Lade-/Fehlerzustand:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/static/index.html` (Z. 427–482): `#card-smart-inbox` („Deine Projekte“) zeigt oben `Inbox (Input)` / `Outbox (Output)` mit Pfad + Größe (`Berechne...`), darunter „Erkannte Projekte in der Inbox“ mit `#btn-paths-clean-trigger` (`BEREINIGEN`), `#smart-inbox-group-banner`, `#smart-inbox-sort-bar` und `<div id="smart-inbox-list"></div>`.
   - Während die linke Sidebar `#project-list-container` (Z. 329–331) initial `<div class="loading-spinner"></div>` enthält, ist `#smart-inbox-list` beim Seitenstart komplett leer.
   - Schlägt `/api/inbox/analyze` fehl, fängt `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/static/app.js` (Z. 12785–12795) den Fehler nur mit `console.error` ab — der Nutzer sieht eine leere Fläche ohne Fehlermeldung oder Retry-Knopf.
2. **Sequentielle Request-Kaskade im 6-Sekunden-Takt:**
   - `loadStatus()` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/static/app.js`, Z. 684, Z. 693 `setInterval(loadStatus, 6000)`, Z. 2384–2439) lädt `/api/status` und ruft dann `updateHomepageData(data)` (Z. 12491–12796).
   - In `updateHomepageData()` werden nacheinander `await fetchStats()` (Z. 12708), `await fetchYoutubeSubscriptions()` (Z. 12767) und **erst ganz am Schluss** `await fetchSmartInboxSuggestions()` (`/api/inbox/analyze`, Z. 12786; definiert in `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/static/js/welcome.js`, Z. 16–18) abgewartet.
3. **Synchroner `ffprobe`-Block vs. blinder 30-Sekunden-Cache im Backend:**
   - `get_inbox_suggestions()` in `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/api/project_api.py` (Z. 1318–1571) hält einen globalen In-Memory-Cache `_inbox_cache` für 30 Sekunden (`if now - _inbox_cache_time < 30: return _inbox_cache`, Z. 1323 — ohne Lock und ohne Invalidierung bei Job-Abschluss, Projekt-Löschung/Quarantäne oder StreamFab-Import!).
   - Ist der Cache kalt/abgelaufen, läuft `os.walk` über jeden Inbox-Eintrag und startet für bis zu 10 Videodateien **pro Projektordner** `media.get_video_codec` (`ffprobe` über `ThreadPoolExecutor(max_workers=5)`, Z. 1372–1382), liest NFO-Dateien und durchsucht Profile. Bei 15–30 Projekten in der Inbox dauert ein Kaltstart mehrere Sekunden ohne jedes UI-Feedback; umgekehrt zeigt die UI nach einer Aktion u. U. bis zu 30 s lang veraltete Einträge, während `/api/status` (`data.projects` in der Sidebar) bereits aktuell ist!

### B. Zwei parallele Inbox-Darstellungen & UI-Struktur („Straffziehen“-Potenzial)
- **Linke Master-Sidebar (`#section-project-folders`, `index.html` Z. 320–333, `renderProjectList` in `app.js` Z. 2449–2538):** Listet Ordner/Dateien aus `/api/status` (`Unsortierte Einzeldateien`, `Alle Dateien (inkl. Unterordner)` + Projekt-Buttons). Ein Klick ruft `selectProject(p)` → alte Detailansicht (`#context-series` / `#context-movie` bzw. für Filme den Film-Wizard).
- **Startseiten-Karte `#card-smart-inbox` (`renderSmartInboxList` in `app.js` Z. 13947–14411):** Zeigt dieselben Inbox-Projekte angereichert (Typ-Badge, Dateianzahl, Größe, Datum, Codec-Badge, Profil-Treffer, Dateinamen-Unterzeile aus `#94`, Serien-Gruppenbanner `#75`, Staffel-Schnellauswahl `#74`, Checkboxen für Serien-Gruppen `#65` & Filmreihen `#69`/`#92 E6`, Quarantäne-Button, Direktstart-Button).
- **Kopf & Werkzeuge rund um die Inbox:** Oben stehen `Inbox (Input)` + `Outbox (Output)` (Größenanzeige aus `SYSTEM_METRICS`), rechts über der Liste ein roter Mini-Button `BEREINIGEN` (`#btn-paths-clean-trigger`), während StreamFab-Downloads separat weiter unten unter „Speicher & Importquellen“ bzw. im Top-Header-Badge liegen.

### C. Verifizierte Hygiene-Bugs & bekannte offene Roadmap-Punkte rund um die Inbox
Referenz: `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/ROADMAP.md`
1. **ROADMAP #81 (Einzelvideo-Ordner-Reste & lose `-thumb.jpg` nach `files[]`-Gruppenläufen) — exakte Code-Ursache verifiziert:**
   - In `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/workers/processor.py` ist bei `files[]`-Serienaufträgen `current_dir = inbox_root` (Z. 956–962).
   - `mw_metadata.generate_episode_nfo(..., current_dir, clean_title, ...)` (aufgerufen Z. 1796) erzeugt sowohl `{clean_title}.nfo` als auch `{clean_title}-thumb.jpg` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/gui/mw_metadata.py`, Z. 2793) direkt in `current_dir` (`inbox_root`).
   - Beim anschließenden `safe_move_recursive` (Z. 1955–1994) enthält `episode_allowed_files` zwar `f"{clean_title}.nfo"` (Z. 1960), **aber nicht `f"{clean_title}-thumb.jpg"`**! Dadurch bleiben sämtliche Episoden-Thumbs lose im `inbox_root` liegen.
   - Gleichzeitig ist `cleanup_empty_dirs=(files_param is None)` (Z. 1992) abgeschaltet und die Endbereinigung Z. 382 prüft `if current_dir != inbox_root:` — deshalb bleiben die leergezogenen Einzelvideo-Quellordner (`The.Walking.Dead.S11E01/` inkl. ggf. Sample/Begleit-Müll aus `#89`) nach dem Auftrag in der Inbox zurück.
2. **ROADMAP #68 (Fremde leere Ordner bei Einzeldatei-Aufträgen ohne `files[]`):**
   - Verarbeitet ein Job eine einzelne lose Videodatei direkt im `inbox_root` (`is_single_file = True`, `current_dir = inbox_root`, `processor.py` Z. 978–986), läuft `safe_move_recursive` mit `cleanup_empty_dirs=True` (Z. 610–620) über ganz `inbox_root` und verschiebt leere Ordner **fremder** Inbox-Projekte in die Quarantäne. Außerdem benennt `#68` das Risiko halb-umbenannter Dateien/`_neu.mkv`-Reste nach lautem Abbruch.
3. **Weitere dokumentierte Inbox-Punkte in `ROADMAP.md`:**
   - **#45:** Startseite: Inbox/Outbox aufräumen, Speicherbelegung & Quarantäne-Onboarding.
   - **#70:** Klickbare Filter nach Medientyp (`Film`/`Serie`/`Doku`/`Anime`) in der Smart Inbox, kombinierbar mit Sortierung (`#64`).
   - **#71:** Mehrdatei-Ordner in der Inbox aufklappen und Videodateien einzeln auswählen.
   - **#72 (Restpunkte `files[]` & UI):** u. a. **Pkt. 8** (uneinheitliche Video-Endungslisten: 6er-Liste in `get_inbox_suggestions` Z. 1340 vs. 10er-Liste `GROUP_VIDEO_EXTENSIONS`), **Pkt. 9** (laufende/pausierte `files[]`-Gruppen-Jobs haben `project_name: ""` und sperren ihre betroffenen Einzelvideo-Ordnerzeilen in `activeProjectsProcessing` nicht!), **Pkt. 10a** (doppeltes `escapeHTML` bei `itemDiv.title` in `app.js` Z. 14274: `Law & Order` → `Law &amp; Order`), **Pkt. 10b** (`position: sticky` der Bulk-Leiste unter 1024 px wirkungslos wegen `overflow: hidden`).
   - **#82:** Ignorierte Gruppenvorschläge automatisch wieder einblenden, sobald neue Folgen dazukommen.
   - **#84:** `clean_show_name` schluckt `&`/`'` → Doppel-Leerzeichen und Gruppenschlüssel-Kollisionen.
   - **#87:** Banner-Sofortstart übergibt Folgen unsortiert (`E02, E03, E01`).
   - **#90 (R1–R5):** Sample-Erkennung (`Sample` als Projektordnername R1; kurzer Clip < 300 MB wird kommentarlos als Sample ignoriert R3; Endungslisten R5).
   - **#95 (frisch gemerged in `e1b679d`):** Jobs können jetzt `queued`, `running`, `pausing`, `paused` und `cancelling` sein — wie spiegelt die Smart Inbox laufende vs. pausierte Aufträge transparent wider?

---

## 4. Leitfragen an das Kreativteam

1. **Lade- & System-Transparenz (Frontend + Backend):**
   - Wie fühlt sich die Inbox vom ersten Seitenaufruf über Hintergrund-Refreshes bis nach Job-Ende/Quarantäne/Import sofort reaktionsschnell und ehrlich an? (z. B. Skeleton vs. zweistufiges Laden „Struktur sofort, Codec-Prüfung im Hintergrund“, mtime-basierter Codec-Cache, gezielte Server-Cache-Invalidierung statt blindem 30s-TTL, dezenter „Aktualisiert vor … / Neu scannen“-Trigger, sichtbarer Fehlerzustand).
2. **„Straffziehen“ & Informationsarchitektur rund um die Inbox:**
   - Wo ist die Oberfläche heute überladen, doppelt oder unklar (z. B. Verhältnis Startseiten-Smart-Inbox ↔ linke Sidebar `#section-project-folders`, Position/Benennung von `BEREINIGEN`, Inbox/Outbox-Pfade & Größen, Gruppenvorschläge, Auswahlleisten, Typ-Umschalter)? Was können wir vereinfachen, ruhiger gliedern oder zusammenführen, statt nur weitere Badges/Buttons anzubauen?
3. **Weitere Transparenz- & Komfort-Hebel („nach rechts und links gedacht“):**
   - Welche Informationen fehlen dem Nutzer heute vor dem Klick auf „Verarbeiten“ (z. B. ignorierte Samples/Begleitdateien im Ordner, warum ein Eintrag nicht gruppierbar oder gesperrt ist, Status laufender/pausierter Queue-Jobs direkt am Projekt, schnelles Filtern/Suchen `#70`, automatisches Wiederauftauchen ignorierter Serien bei neuen Folgen `#82`, Vorschau/Aufklappen von Mehrdatei-Ordnern `#71`)? Welche kreativen Komfort-Ideen bringen im Alltag echten Mehrwert?
4. **Saubere Inbox-Hygiene (`#81`, `#68`, `#90`) & Risikogrenzen:**
   - Wie räumen wir Einzelvideo-Ordner (inkl. verbleibender Sample-/Release-Beifangdateien wie `.sfv`/`.txt`/`Sample/`!) nach erfolgreichem `files[]`-Auftrag sicher auf — über Quarantäne (`send_to_trash`), nur wenn kein weiteres Nicht-Sample-Video mehr darin liegt? Welche Gefahren (Race Conditions, Teil-Abbruch/Pause aus `#95`, Symlinks, Pfadgrenzen) sieht `advocatus`?
5. **Empfohlener Etappenschnitt für Alex:**
   - Wie bündeln wir die besten Punkte in **klare, schlanke Etappen** (Richtwert je Gate-A2-Etappe gut überblickbar, einzeln im Alltag sofort nützlich), was gehört in ein fokussiertes Kernpaket, und was sollte bewusst verworfen oder späteren Punkten überlassen bleiben?

---

## 5. Pflicht-Artefakte & Grenzen

1. **Rohoutputs jedes konsultierten Subagenten ungekürzt schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/docs/sessions/2026-11-29-inbox-rundum/scout.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/docs/sessions/2026-11-29-inbox-rundum/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/docs/sessions/2026-11-29-inbox-rundum/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/docs/sessions/2026-11-29-inbox-rundum/advocatus.md`
2. **Synthese schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum/docs/sessions/2026-11-29-inbox-rundum/synthese.md`
   - Pflichtinhalte von `synthese.md`:
     - Kernthesen je Rolle (mit klarer Rollen-Zuordnung `[scout]`, `[grafiker]`, `[produktberater]`, `[advocatus]`)
     - Ideen-Landkarte („Pflicht-Hygiene & Lade-Transparenz“ vs. „Straffziehen / Entschlackung“ vs. „Komfort-Erweiterungen“ vs. „Bewusst verworfen / später“)
     - Einigkeit & **explizite Dissens-Dokumentation** (Wo widersprechen sich z. B. `scout`/`grafiker` und `produktberater`/`advocatus`?)
     - Abschnitt **„Quellen, Referenzen & Lizenzen“** (alle von `grafiker`/`scout` genannten Referenz-Apps/Patterns als reine Inspiration kennzeichnen; prüfen, ob neue Abhängigkeiten nötig wären — falls nein, explizit „Keine neuen Drittanbieter-Abhängigkeiten“ festhalten)
     - **Executive Recommendation** (Empfehlung, Kurzbegründung, Trade-off/Risiko, konkrete Entscheidungsfragen an Alex für den Übergang in die Briefing-Phase)
3. **Strikte Leitplanken:**
   - **Kein** `briefing.md`, **kein** `ALEX_ZUSAMMENFASSUNG.md` und **kein** `plan-reviewer` in diesem Lauf (`Modus: beratung`).
   - **Keine** Änderungen an Produktions- oder Testcode.
   - **Keine** Entscheidungen stellvertretend für Alex treffen.
   - Ausschließlich unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum` arbeiten.
