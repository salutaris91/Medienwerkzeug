# Kreativteam-Beratung (`ROADMAP #112`): Sammlungen & Sammlungs-Profile für Film, Einzeldoku und Serie / Doku-Serie

## 1. Modus & zu konsultierende Rollen

- **Modus:** `Modus: beratung` (ausschließlich Beratungsrunde mit Rohoutputs + `synthese.md`; **ohne** Briefing/ADR, **ohne** `plan-reviewer`, und **niemals** `rechercheur` oder `repo-operator` aufrufen!).
- **Pflicht-Konsultation:** Konsultiere nacheinander bzw. parallel genau diese vier schreibgeschützten Rollen und übergib jeder Rolle das vollständige Faktenpaket aus Abschnitt 2 & 3, damit kein Subagent das Repository flächig neu absucht:
  1. `produktberater`
  2. `grafiker`
  3. `advocatus`
  4. `scout`

---

## 2. Auftrag & Wunsch von Alex (Architektur-„Wie“ bewusst ergebnisoffen!)

Alex möchte als nächstes Feature (`ROADMAP #112`) **Sammlungen (Emby-Collections)** ähnlich wie wiederverwendbare **Profile** direkt im Medienwerkzeug verwalten, neu erstellen und beim Verarbeiten sowie im NFO-Agenten für **Film, Einzeldoku und Serie / Doku-Serie** zuweisen können — inklusive Perspektive für Sammlungs-Cover (`2:3`) und Sammlungs-Hintergrundbilder (`16:9`, eigener Upload sowie spätere Verzahnung mit KI-Artwork `ROADMAP #110`).

**Ausdrückliche Vorgabe von Alex für diese Runde:**
> „Lass die Frage des Wie gerne offen. Das ist doch eigentlich ein guter Punkt für das Kreativteam, um da reinzugehen und anhand der Codebasis zu entscheiden, welche Option die beste ist und was wir dafür brauchen, um das umzusetzen.“

Das Team soll also **ergebnisoffen** anhand der verifizierten Emby-Fakten und der echten Medienwerkzeug-Codebasis prüfen, welche Architektur-Option (z. B. rein dateibasiert vs. rein Live-Emby-API vs. gestufter/integrierter Hybrid aus lokalen Sammlungs-Profilen + NFO-`<set>` + lokaler Emby-REST-API — oder ein noch clevererer Zuschnitt) die beste ist, was wir technisch und fachlich dafür brauchen und wie wir das sinnvoll in Etappen schneiden.

---

## 3. Verifiziertes Faktenpaket (Codebase + Emby-Quellcode-Recherche)

**WICHTIG (Pfad-Regel):** Arbeite ausschließlich innerhalb dieses Projekt-Worktrees:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112`
Greife niemals auf Pfade außerhalb dieses Worktrees zu.

### A. Verifiziertes Markt-, Emby-4.8/4.9- & UX-Dossier
Lies zuerst und übergib allen 4 Subagenten die zentralen Punkte aus:
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/marktrecherche.md`

**Kernbefunde der Emby-Primärquellen-Prüfung (`MediaBrowser/NfoMetadata` Stand `2026-12-05` & Emby 4.8/4.9 REST API):**
1. Embys `BaseNfoParser.cs` (Z. 780–818) und `BaseNfoSaver.cs` (Z. 805–833) unterstützen `<set [tmdbcolid="..."]><name>…</name></set>` (auch mehrfach pro Datei!) in der gemeinsamen Basisklasse für `Movie` **und** `Series` (`tvshow.nfo`).
2. **ABER drei harte Grenzen der reinen NFO-Ebene:**
   - `ParseSetXml` (`BaseNfoParser.cs` Z. 1287–1338) liest **nur `<name>`** (und `tmdbcolid`); ein `<overview>` innerhalb von `<set>` wird von Emby per `reader.SkipAsync()` komplett verworfen!
   - Die Bibliotheks-Schalter `ImportCollections` und `MinCollectionItems` (Default `2`) sind in der Emby-UI auf Film-Bibliotheken ausgelegt: 1-Titel-Sammlungen und Serien-Sammlungen legt Emby allein aus NFO-`<set>` nicht zuverlässig automatisch als `BoxSet` an.
   - Das `BoxSet` selbst (Sammlungs-Beschreibung, `displayorder`, Sammlungs-Poster `Primary` `2:3`, `Backdrop` `16:9`, `Logo`) liegt zentral in Emby (`metadata/collections/...` + DB) und wird über die **Emby-REST-API** gesteuert (`GET /emby/Items?Recursive=true&IncludeItemTypes=BoxSet`, `POST /emby/Collections`, `POST /emby/Collections/{Id}/Items`, `POST /emby/Items/{Id}/Images/{Type}` mit **Base64-kodiertem Body** und Header `X-Emby-Token`).
   - **Timing-Falle bei Emby-API:** Direkt nach dem Kopieren aufs NAS (`_handle_transfer_task`) kennt Emby das neue Film-/Serien-Item erst nach Bibliotheks-Scan (`inotify` oder `POST /emby/Library/Media/Updated` / `/Library/Refresh`)!

### B. Verifizierte Kernstellen in der Medienwerkzeug-Codebasis (alle Pfade im Worktree)

1. **NFO-Erzeugung & Artwork-Staging (`gui/mw_metadata.py`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/mw_metadata.py`
   - `generate_movie_nfo(...)` (Z. 1643–1925): Erzeugt `<movie>`-NFOs für TMDb-Filme, Mediathek-Dokus (`_write_local_movie_nfo`, Z. 1706–1760), `manual`/`local_info` (Z. 1787–1798) und Legacy-Provider. Schreibt aktuell **kein** `<set>` und liest `data.get("belongs_to_collection")` bei TMDb (Z. 1845) noch nicht aus.
   - `generate_tvshow_nfo(...)` (Z. 2461–2820): Erzeugt `tvshow.nfo` für `manual`, `mediathek`, `tvdb`, `tmdb_tv`/`tmdb_tv_en`. Schreibt aktuell **kein** `<set>`.
   - Ephemeral-Staging-Store aus `#108` (`_STAGED_ARTWORK_REGISTRY`, Z. 4243 ff.): Liegt fertig gehärtet bereit (`mode: "staged"`, `<tempdir>/mw_artwork_stage`, `ffmpeg -map_metadata -1`-Re-Encode).
2. **Sicheres In-Place-NFO-Patching für bestehenden Bestand & NFO-Agent (`gui/core/nfo_mutation.py`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/core/nfo_mutation.py` (Z. 1–301)
   - `patch_nfo_fields(nfo_path, fields, expected_fingerprint=..., create_backup=True, allow_clear=False)`: Patcht `movie`, `tvshow`, `season`, `episodedetails` byte-schonend mit SHA-256-Fingerprint-Konfliktschutz (`.bak`-Sicherung, atomares `os.replace`), aktuell für `title`, `year`, `plot`, `fsk` (`mpaa`) und `genres` — noch **ohne** `collections` / `<set>`.
3. **Bestehende Serien-Profile, Settings & `.env`-Secrets (`gui/api/system_api.py` & `gui/core/persistence.py`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/api/system_api.py`:
     - Settings & API-Key-Maskierung (`api_settings`, Z. 78–160): Speichert `TMDB_API_KEY` und `TVDB_API_KEY` in `.env` via `save_env_keys`, liefert maskierte Werte (`mask_credential`, `is_masked`) ans Frontend.
     - Serien-Profile (`api_profiles`, Z. 843–903): `GET|POST /api/profiles` liest/schreibt Einzel-JSONs in `data/profiles/*.json`. *(Sicherheits-Notiz für `advocatus`: Das alte `api_profiles` nutzt Z. 883 `os.path.join(profiles_dir, filename)` ohne strikte Pfad-/Slug-Härtung und ohne Lock — für neue Sammlungs-Profile sollte stattdessen auf saubere UUID/Slug-Validierung + `read_json_file`/`write_json_file` mit Thread-Lock und `.bak`-Backup aus `persistence.py` gesetzt werden!)*
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/core/persistence.py` (Z. 180–295, Z. 390–510): `DEFAULT_SETTINGS` hat `"media_server": ""` (Z. 207), `sync_categories` `1..6` (`Filme`, `Serien`, `Einzel-Dokus`, `Doku-Serien`, `Filme 3D`, `Sonstiges`), atomare JSON-Helfer mit `.bak`-Backup und `.env`-Key-Verwaltung.
4. **Verarbeitungs-Worker & Transfer-Pipeline (`gui/workers/processor.py` & `gui/api/queue_api.py`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/workers/processor.py`:
     - `_handle_transfer_task(...)` (Z. 139 ff.): Synchronisiert fertige Outbox-Ordner per `rsync`/lokalem Copy auf `storage_targets` (NAS) bzw. `rclone` (Cloud) und schreibt `sync_ledger.json`.
     - TV-/Doku-Serien-Pipeline (Z. 1580–1775), Film-/Einzeldoku-Pipeline (Z. 2740–3080) und `tool_nfo_agent` (Z. 3484–3810).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/api/queue_api.py`: `handle_api_preview_process()` (Z. 21 ff.) und `handle_api_process()` (Z. 821 ff.).
5. **Frontend-Oberflächen (`gui/static/`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/static/js/film_wizard.js` (Z. 360–560): Gemeinsamer 4-Schritte-Assistent (`#modal-film-wizard`) für **Filme UND Einzeldokus** (seit `#93`), mit 1:1-DOM-Parität zwischen `buildWizardDom()` und `gui/static/index.html` (Z. 2813–2940): Schritt 1 *Suchen*, Schritt 2 *Metadaten* (`renderNfoEditor`), Schritt 3 *Artwork*, Schritt 4 *Übersicht*. unterstützt auch **Filmreihen-Queues** (*„Film 1 von N“*, Carry-Over von Einstellungen!).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/static/js/nfo_editor.js` (Z. 1–260): Gemeinsamer Metadaten-Editor (`renderNfoEditor`) für Film-Assistent Schritt 2, Doku-Assistent Schritt 2 und `#modal-nfo-agent`.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/static/app.js`: Serien-Ansicht & Serien-Profile (`renderLocalProfilesDropdown` Z. 13698, `#modal-profiles` Z. 16338), NFO-Agent (`openNfoAgentModal` Z. 17113), Settings (`Z. 7740`, `Z. 9030`).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/gui/static/style.css`: 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`), WCAG-AA-Kontrastpflicht `>= 4,5:1`.

---

## 4. Konkrete Leitfragen an das Kreativteam

1. **Architektur-Entscheidung („Welches Wie ist das beste?“):**
   - Welche Architektur ist anhand unserer Codebasis und der verifizierten Emby-4.8/4.9-Fakten das Optimum:
     - *(Variante 1)* Rein lokal/dateibasiert (lokale Sammlungs-Profile + `<set><name>…</name></set>` in Film-, Doku- und Serien-NFOs, ohne Emby-API)?
     - *(Variante 2)* Rein Live-Emby-API ohne lokale Sammlungs-Profile?
     - *(Variante 3)* **Hybrid (Lokale Sammlungs-Profile als Offline-First Source of Truth + NFO-`<set>` für alle Medientypen + optionale lokale Emby-REST-API-Synchronisation für sofortige `BoxSet`-Anlage ab 1 Item, Serien, gemischte Sammlungen, Sammlungs-Beschreibung und Sammlungs-Cover/Backdrop)**?
     - Oder eine andere/schlankere Kombination (z. B. auch Blick auf Jellyfin-Kompatibilität, da Emby und Jellyfin `/Collections` und `/Items/{Id}/Images` nahezu identisch teilen)?
2. **Emby-Timing & Zuverlässigkeit (speziell für `advocatus` & `scout`):**
   - Wenn das Medienwerkzeug eine Datei gerade erst aufs NAS kopiert hat (`_handle_transfer_task`), kennt Emby das neue Medien-Item oft erst Sekunden bis Minuten später nach dem Bibliotheks-Scan. Wie lösen wir das robust, ohne den Verarbeitungs-Worker minutenlang zu blockieren und ohne stille Datenverluste (z. B. Sammlungs-`BoxSet` + Artwork sofort in Emby anlegen, `Library/Media/Updated` anstoßen, kurzes Backoff-Polling vs. leichtgewichtige „Pending Emby Sync“-Nachreich-Liste beim nächsten Sync/Health-Check + NFO-`<set>` als dauerhaftes Sicherheitsnetz)?
   - Welche Sicherheitsleitplanken braucht ein lokaler Emby-Connector zwingend (SSRF-Schutz bei nutzerkonfigurierter LAN-/Tailscale-URL vs. öffentliches Internet, `X-Emby-Token`-Speicherung in `.env` + Maskierung, `BaseItemDto`-Update-Falle, Bild-Upload-Validierung, XML-Escaping/Mehrfach-`<set>`-Erhalt in `nfo_mutation.py`)?
3. **Datenmodell & Alltagsnutzen (speziell für `produktberater`):**
   - Was gehört in ein **Sammlungs-Profil** (MVP vs. späterer Ausbau)? Soll ein Medium **genau 0/1** oder auch **mehreren** Sammlungen angehören können (Emby-NFO und Emby-API unterstützen beides)?
   - Wie gehen wir mit TMDb `belongs_to_collection` bei Spielfilmen um (stiller 1-Klick-Vorschlag vs. Ausblenden vs. Auto-Übernahme), damit Emby nicht mit ungewollten 2-Film-Sammlungen vollläuft?
   - Wie nutzen wir den genialen **Filmreihen-Workflow** (*„Als Filmreihe verarbeiten: Film 1 von N“* aus `#104`/`#105` in `film_wizard.js`), damit eine beim 1. Film gewählte/erstellte Sammlung automatisch für Film 2..N vorausgewählt mitreist?
4. **UI/UX-Platzierung & Sammlungs-Verwaltung (speziell für `grafiker`):**
   - Wo sitzt die Sammlungs-Zuweisung + Inline-Erstellung (*„+ Neue Sammlung…“*) am ruhigsten und konsistentesten über alle 4 Einstiege (**Film-Assistent**, **Doku-Assistent**, **Serien-Ansicht**, **NFO-Agent**)? Gehört sie direkt in den gemeinsamen `renderNfoEditor` (`gui/static/js/nfo_editor.js` — erschlägt auf einen Schlag Film Schritt 2, Doku Schritt 2 UND NFO-Agent!) ergänzt um ein Feld in der Serien-Ansicht?
   - Wo und wie verwaltet Alex seine Sammlungs-Profile (inkl. Beschreibung, Emby-Sync-Status und Sammlungs-Cover `2:3` / Backdrop `16:9` bzw. Brücke zu `#110`) ohne die Oberfläche zu überfrachten (z. B. eigener Reiter/Dialog analog `#modal-profiles` oder natives `<dialog>`)? Bitte mit konkretem Text-/HTML-Strukturvorschlag im Rahmen unserer 5 Themes.
5. **Etappen-Schnitt:**
   - Wie schneiden wir `ROADMAP #112` in 2 (max. 3) saubere, jeweils eigenständig test- und ausrollbare Gate-A2-Etappen, und wie verzahnt es sich mit `ROADMAP #110` (KI-Artwork & `clearlogo.png`)?

---

## 5. Ergebnisformat, Informationsbedarf-Regel & strikte Grenzen

1. **Ungekürzte Einzelgutachten speichern:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/scout.md`
2. **Synthese speichern:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/synthese.md`
   - Pflichtbestandteile von `synthese.md`:
     1. Kernthesen je Rolle (klar den Rollen zugeordnet)
     2. Konsens im Team (Empfohlene Architektur, Datenmodell, Etappen-Schnitt)
     3. Dokumentierter Dissens & verworfene Alternativen (Tabelle mit Positionen & Auflösung)
     4. Quellen, Referenzen & Lizenzen (Compliance)
     5. **Executive Recommendation für Alex** (1. Empfehlung, 2. Kurzbegründung, 3. Trade-off/Risiko, 4. Konkrete Entscheidungen an Alex vor dem Briefing — **niemals** stellvertretend für Alex entscheiden!)
3. **Falls zwingende Fakten fehlen:** Schreibe statt eines spekulativen Zielartefakts ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112/docs/sessions/2026-12-10-sammlungen-112-beratung/informationsbedarf.md` mit exakt den Abschnitten `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` und stoppe.
4. **Grenzen:** Keine Codeänderungen, keine Edits außerhalb von `docs/sessions/2026-12-10-sammlungen-112-beratung/*.md`, niemals Pfade außerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-112` lesen oder referenzieren.
