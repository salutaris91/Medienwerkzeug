# Kreativteam-Beratungsauftrag (`Modus: beratung`, `Stresstest: ja`) — Kinder-/Freigabe-Tags, Regel-Automatik, Wizard-Integration & Bulk-Pflege

## 1. Modus, Rollen & strikte Leitplanken

- **Modus:** `Modus: beratung` mit `Stresstest: ja` (intensive, ergebnisoffene Vorab-Beratung inklusive anonymisiertem Welle-2-Pre-Mortem an `advocatus` für den Vergleich der Top-Architektur-/UX-Vorschläge vor einem technischen Bauplan).
- **Zu konsultierende Subagenten (exakt diese 4 — NIEMALS `rechercheur` und NIEMALS `repo-operator` aufrufen!):**
  1. `produktberater` (Alltags-Mentalmodell für Familien-/Wohnzimmer-Betrieb ohne Technik-Jargon, Scope-Zuschnitt *Kindersicherung-fokussiert vs. allgemeines Tag-System*, Wizard-Ablauf, Schutz vor Überladung & Tag-2-Wartungslast)
  2. `scout` (Divergente Ideen, clevere Abkürzungen, Zusammenspiel mit bestehenden Kategorien `sync_categories` & Sammlungen, elegante Bulk- & Kontroll-Funktionen klar getrennt in *Quick Wins / Kern* vs. *spätere ROADMAP*)
  3. `grafiker` (UX-Einordnung im 4-Schritt-Film-Wizard & 5-Schritt-Serien-Wizard inkl. Auflösung des Schritt-2-vs.-Schritt-4/5-Spannungsfelds, übersichtliche Tag-Chips & Regel-Ansicht, Bulk-Vorschau-Dialog passend zu den 5 bestehenden Themes inkl. WCAG-AA-Kontrast; HTML-Mockups für 2 klare Varianten erwünscht)
  4. `advocatus` (Harter Risiko- & Kantenfall-Prüfer: Emby-Whitelist-Fallen bei Serien/Staffeln/Folgen/Kollektionen, `season.nfo`-Kantenfälle, Radarr-Falle „Regel überschreibt manuelle Ausnahmen“, Schutz fremder manueller Tags in NFO & Emby, Nebenläufigkeit/Performance bei Bulk-Läufen auf NAS + Emby, Tag-2-Betriebsbrüche + Welle-2-Pre-Mortem `Vorschlag A` vs. `Vorschlag B`)
- **Strikte Pfad- & Arbeitsgrenzen:**
  - Lies und schreibe **ausschließlich** unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung` (nutze überall exakte absolute Pfade innerhalb dieses Worktrees; niemals Pfade außerhalb dieses Ordners und niemals `.env*` lesen oder referenzieren!).
  - **Optionale Projektdateien (verifiziert):** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren in diesem Projekt **nicht** (nicht danach suchen!).
  - **Keine technischen Pläne / kein Code:** Schreibe **keine** technische `briefing.md`, rate **keine** `Erlaubte Dateien`-Listen, ändere **keinen** Produktiv- oder Testcode und triff **keine** Entscheidungen stellvertretend für Alex.
  - **Wichtig zur Rohoutput-Extraktion:** Schreibe **ausschließlich** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/synthese.md` (die Rohoutputs `<rolle>.md` werden mechanisch durch den Wrapper `--extract-raw-dir` extrahiert — tippe `<rolle>.md` niemals selbst ab!). Nur falls eine Rolle unter `Offener Informationsbedarf` fehlende Fakten/Screenshots meldet, ohne die ihre Empfehlung blind geraten wäre, schreibe stattdessen ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/informationsbedarf.md` (`## A.` / `## B.` mit `[<rolle>]`-Tags) und stoppe.

---

## 2. Auftrag von Alex, verifizierte Code-Fakten & Markt-/Emby-Dossier

### Auftraggeber-Kontext & konkrete Wünsche von Alex
Alex steuert das Medienwerkzeug als Auftraggeber ohne vorausgesetztes Programmierwissen und betreibt es als Docker-Container auf seinem NAS zusammen mit seinem **Emby-Server (`4.9.5.0`)**.

Alex möchte seine **Kindersicherung in Emby über Tags + Whitelist („Nur Inhalte mit diesen Tags erlauben“)** umsetzen (z. B. pro Kind ein eigenes Tag mit dem Namen des Kindes) und das Medienwerkzeug künftig als komfortable Steuerzentrale dafür nutzen:
1. **Live-Beobachtung von Alex in Emby:** Ein Tag nur auf einer Kollektion (`BoxSet`) reicht in Emby **nicht** aus, damit die Filme darin angezeigt werden — das Tag muss direkt am Film sitzen.
2. **Sicherheitsbedürfnis bei Serien:** Alex möchte bei Serien auf Nummer sicher gehen und prüfen, ob/wie wir Tags sowohl an der **Serie** (`tvshow.nfo`), der **Staffel** (`season.nfo`) als auch an den **Folgen** (`episode.nfo`) setzen sollten (bzw. ob es dabei NFO-/Emby-Fallen gibt und was die robusteste Lösung ist).
3. **Regelbasierte Tags:** Automatische Vergabe bestimmter Tags über Regeln — insbesondere: *„immer wenn es z. B. in die Kategorie ‚Kinder‘ geht, dass dann bestimmte Tags automatisch vergeben werden“* (plus ggf. Ordner- oder Sammlungs-Bezug).
4. **Explizite Kernfrage 1 — Platzierung im Wizard-Ablauf:** *„Wo in dem Ablauf fügt man das am besten hinzu, ich meine jetzt beim Wizard?“*
5. **Explizite Kernfrage 2 — Bulk-Mitnahme für den Bestand:** *„Wie nimmt man vielleicht mit einer Regel bestehende Filme mit und passt sie an, als Bulk?“*
6. **Offene Zuschnitts-Frage:** Soll das Feature bewusst schlank auf **Kindersicherung / Freigabe-Profile** fokussiert werden — oder als **allgemeines Tag- & Regelsystem** gedacht werden, das Kindersicherung als wichtigsten Anwendungsfall abdeckt?

### Vorab recherchiertes Markt-, Emby- & UX-Dossier (bitte zuerst lesen!)
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/marktrecherche.md`

### Verifizierte Ist-Fakten aus der echten Codebasis (Stand `e9d9881`)

1. **Ziel-Kategorien (`sync_categories`) in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/persistence.py` (Z. 202–209):**
   - Standard-Einträge: `Filme` (`id: "1"`), `Serien` (`"2"`), `Einzel-Dokus` (`"3"`), `Doku-Serien` (`"4"`), `Filme 3D` (`"5"`), `Sonstiges` (`"6"`).
   - Nutzer können eigene Kategorien anlegen (z. B. `Kinder`, `Kinder-Filme`, `Kinder-Serien`), jeweils mit eigenem Zielordner `targets.nas` / `nas_sub`.

2. **Aktueller Wizard-Ablauf — wichtiges Spannungsfeld zwischen Schritt 2 und Schritt 4/5!**
   - **Film-Wizard (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/js/film_wizard.js`, 4 Schritte):**
     - Schritt 1: *Film suchen* (`#mw-wizard-step-1`)
     - Schritt 2: *Metadaten* (`#mw-wizard-step-2` — enthält `#mw-wizard-nfo-editor-container` [Titel, Jahr, FSK, Genres, Handlung], `#mw-wizard-tmdb-collection-banner` und `#mw-wizard-collections-container` [Sammlungen-Picker!])
     - Schritt 3: *Artwork* (`#mw-wizard-step-3` — Poster, Hintergrundbild, Logo)
     - Schritt 4: *Übersicht* (`#mw-wizard-step-4` — enthält Zielpfad, **`#mw-wizard-nas-destination` = NAS Ziel-Kategorie**, Umbenennungen, Konvertierungs-/Transfer-Optionen!)
   - **Serien-Wizard (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/js/series_wizard.js`, 5 Schritte):**
     - Schritt 1: *Serie & Quelle* (`#mw-sw-step-1`)
     - Schritt 2: *Serien-Infos* (`#mw-sw-step-2` — enthält `#mw-sw-nfo-editor-container` und `#mw-sw-collections-container` [Sammlungen-Picker!])
     - Schritt 3: *Folgen zuordnen* (`#mw-sw-step-3`)
     - Schritt 4: *Serien-Artwork* (`#mw-sw-step-4`)
     - Schritt 5: *Übersicht & Start* (`#mw-sw-step-5` — enthält Zielpfad, **`#mw-sw-nas-destination` = NAS Ziel-Kategorie**, Optionen!)
   - **Das UX-Spannungsfeld:** Metadaten & Sammlungen sitzen heute in **Schritt 2**, aber die **NAS Ziel-Kategorie** (z. B. „Kinder“) wird erst im letzten Schritt (**Schritt 4 bzw. Schritt 5**) angezeigt/geändert (mit Vorbelegung aus Medientyp/Standard). Wenn eine Regel von der Ziel-Kategorie abhängt (oder von einer gewählten Sammlung in Schritt 2), muss der Wizard-Ablauf dieses Zusammenspiel ohne Hin-und-Her-Springen sauber lösen!

3. **NFO-Mutation & bestehende Datei-Struktur:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/nfo_mutation.py`: Unterstützt bereits alle vier Root-Tags `SUPPORTED_ROOTS = {"movie", "tvshow", "season", "episodedetails"}` für sichere, bytegenaue Feld-Patches mit Encoding-Erhalt, Backup-Rotation (`MAX_NFO_BACKUPS = 3`) und Fingerprint-Konfliktprüfung (`assert_nfo_fingerprint`). Bisherige Felder: `title`, `year`, `plot`, `fsk`/`mpaa`, `genres`, `<set>` (Sammlungen). **`<tag>` ist dort noch nicht implementiert**, passt aber architektonisch direkt daneben.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/workers/processor.py`: Erzeugt/patcht `movie.nfo`, `tvshow.nfo`, `episode.nfo`; `season.nfo` ist heute ausdrücklich **optional** (Z. 4302 — existiert bei vielen Serien auf dem NAS gar nicht, solange sie nicht neu erzeugt wird).

4. **Bestehende Sammlungen, Regel-Matcher & Emby-Anbindung:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/collections.py` & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/collection_matcher.py`: Lokale Sammlungs-Profile (`data/collections/<uuid>.json`) mit deterministischem Regel-Matcher (`match_tags`, `match_terms`, `media_types`, `exclude_genres`) und Reverse-Index auf `nfo_path`.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/emby_connector.py` & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/emby_client.py`: Gehärteter LAN/Tailscale-HTTP-Client (DNS-Pinning), Pfad-Mapping (`map_local_to_emby_path`), Item-Auflösung (`resolve_item`), bidirektionaler 2-Wege-Sammlungs-Reconciler (`reconcile_collection`, `reconcile_all`) mit `emby_pending.py` für frische Transfers, die Emby noch scannt. Noch keine Tag-Push-Methoden implementiert.

5. **Bestehende Oberflächen-Bereiche & Design-Kontext (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/index.html` & `style.css`):**
   - Hauptansichten: Ordner/Inbox (`#view-folder`), Werkzeuge (`#view-tools`), Bibliothek (`#view-library` mit Tabs *Übersicht*, *Aufräumen*, *Werkzeuge*), Einstellungen (`#view-settings`), Sammlungen-Verwaltung (`#collections-manage-dialog` in `gui/static/js/collections_ui.js`).
   - Bestehendes Bulk-Pattern im Projekt: **FSK-Stapeländerung (`#modal-fsk-batch-preview`)** mit Scope-Auswahl, Vorschau-Baum, Zusammenfassung und Bestätigungs-Button.
   - 5 bestehende CSS-Themes: `theme-deep-space`, `theme-nordic-slate`, `theme-amber-warmth`, `theme-apple-black`, `theme-superfood-light` (alle neuen UI-Elemente müssen über alle 5 Themes WCAG-AA-kontrastsicher sein).

---

## 3. Konkrete Beratungsfragen an das Team

Ermutigt alle 4 Rollen ausdrücklich zu offenen Fragen, begründetem Widerspruch und ehrlichen Warnungen (kein Glattbügeln!):

1. **Zuschnitt & Datenmodell (`produktberater` + `scout` + `advocatus`):**
   - Fokus auf **Freigabe-Profile / Kinder-Tags** (z. B. konfigurierbare Kinder-/Freigabe-Tags in den Einstellungen, bewusst getrennt von fremden NFO-/Emby-Tags) **vs.** allgemeines Tag- & Regelsystem: Was ist im Alltag verständlicher, fehlersicherer und wartungsärmer?
   - **Regel-Sprache (Minimal-Set ohne Überladung):** Welche Regel-Bedingungen bringen 90 % des Nutzens bei minimaler Komplexität? (z. B. *Ziel-Kategorie*, *NAS-Ordner/Pfad*, *Sammlung/Kollektion*, optional *FSK <= X* oder *Genre*?)
   - **Schutz manueller Ausnahmen & Fremd-Tags:** Wie verhindern wir die berüchtigte Radarr-Falle (eine Regel darf manuelle Einzelfreigaben oder manuelle Ausschlüsse nicht blind überschreiben — und fremde Tags in Emby/NFO müssen 100 % unangetastet bleiben)?

2. **Wizard-Integration — wo im Ablauf genau? (`produktberater` + `grafiker` + `scout`):**
   - Löst das konkrete Spannungsfeld im 4-Schritt-Film-Wizard und 5-Schritt-Serien-Wizard auf:
     - **Option W1:** Tags/Freigaben in **Schritt 2 (Metadaten & Sammlungen)** + Live-Vorschau/Nachsteuerung in **Schritt 4/5 (Übersicht)**, sobald sich die Ziel-Kategorie ändert.
     - **Option W2:** Ziel-Kategorie früher sichtbar/wählbar machen oder Tags gezielt in **Schritt 4/5 (direkt bei Ziel-Kategorie & Speicherzielen)** platzieren (weil dort erst feststeht, ob der Film in „Kinder“ landet und welche Sammlungen gewählt wurden!).
     - **Option W3 (Hybrid / `grafiker`-/`scout`-Gegenvorschlag):** Gibt es einen noch natürlicheren Flow ohne Doppelpflege (z. B. ein einziger ruhiger Freigabe-Block am optimalen Schritt mit sichtbarer Herkunft wie `automatisch durch Kategorie „Kinder“` / `durch Sammlung „Disney“` + 1-Klick-Override)?
   - Bitte konkrete UX-Skizzen / kompakte HTML-Mockups von `grafiker` für die 2 besten Wizard- & Bulk-Varianten!

3. **Serien-Tiefe (Serie vs. Staffel vs. Folge) & Kollektionen (`advocatus` + `produktberater`):**
   - Alex überlegt, bei Serien „auf Nummer sicher“ Serie (`tvshow.nfo`), Staffel (`season.nfo`) **und** jede Folge (`episode.nfo`) zu taggen.
   - Bewertet kritisch Kosten, Risiken und Nutzen:
     - Was passiert bei einer Serie mit 120 Folgen (120+ NFO-Dateien + fehlende `season.nfo` + Emby-Cache-Kantenfall beim Entfernen von `season.nfo`-Tags + API-Last)?
     - Reicht `tvshow.nfo` + Emby-Series-Tag (wie Emby dokumentiert), oder braucht es eine gezielte Absicherung (z. B. optional / gestaffelt / erst nach 1-Minuten-Live-Test an Alex' Emby 4.9.5.0)?
     - Wie sauber spielt die **Kollektions-Freigabe** mit (Tag an allen Mitgliedern der Kollektion — und ggf. am BoxSet selbst)?

4. **Bulk-Anwendung von Regeln auf den Bestand (`produktberater` + `grafiker` + `advocatus` + `scout`):**
   - Wo gehört der Bulk-Regel-Lauf hin (z. B. eigener Bereich/Dialog unter *Bibliothek → Werkzeuge* analog `#modal-fsk-batch-preview`, oder direkt im Regel-/Freigaben-Dialog per *„Auf Bestand anwenden…“*)?
   - Wie funktioniert ein sicherer, stressfreier Bulk-Lauf für Nicht-Programmierer? (Trockenlauf-Vorschau mit Vorher/Nachher-Diff, Auswahl *Nur hinzufügen* vs. *Auch nicht mehr passende verwaltete Tags entfernen*, Schutz vor Datenverlust/Nebenläufigkeit mit laufenden Transfers, Umgang mit Offline-Emby / Nachlauf-Queue).

5. **Welle-2-Stresstest (`Stresstest: ja`, anonymisiertes Pre-Mortem durch `advocatus`):**
   - Nach Sammlung der 4 Erst-Beiträge formuliert `ceo-planner` die 2 tragfähigsten Gesamt-Vorschläge anonymisiert als `Vorschlag A` und `Vorschlag B` (ohne Rollennamen) und lässt `advocatus` in Welle 2 gnadenlos prüfen: *„Woran scheitert Vorschlag A bzw. Vorschlag B in 3 Monaten im echten Familien- und NAS-Alltag?“*

---

## 4. Erwartete Ausgabe

- Schreibe **ausschließlich** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/synthese.md` (alle Rohoutputs der 4 Rollen inkl. Stresstest extrahiert der Wächter-Wrapper automatisch nach `<rolle>.md`).
- Pflichtbestandteile von `synthese.md`:
  1. **Kernaussagen je Rolle** (`produktberater`, `scout`, `grafiker`, `advocatus`) mit eindeutiger Rollen-Zuordnung.
  2. **Ergebnis des Welle-2-Stresstests** (`Vorschlag A` vs. `Vorschlag B`, klare Stärken/Bruchstellen).
  3. **Einigkeit & Dissens** (alle Reibungspunkte und verworfenen Alternativen ungeschönt dokumentieren!).
  4. **Konkreter Ausbau-Zuschnitt (MVP vs. Ausbaustufen)** mit klarer Einordnung für Wizard, Regel-Engine, Serien-Tiefe und Bulk-Lauf.
  5. **`## Offene Fragen & Prüfhinweise für den Bauplan`** strikt getrennt in:
     - `(a) Richtungs- & Produktentscheidungen für Alex` (max. 3–4 priorisierte Kern-Entscheidungen)
     - `(b) Code- & Live-Prüfaufträge für den Host-Agenten` (z. B. konkrete Stellen im Code und ggf. gezielter 1-Minuten-Test auf Alex' Emby 4.9.5.0)
  6. **Lizenz- & Referenzhinweis** (`0` neue Abhängigkeiten; genutzte Muster-Inspirationen benennen).
  7. **Executive Recommendation** (1. Empfehlung, 2. Kurzbegründung, 3. Trade-off/Risiko, 4. Alex-Entscheidung).
