# Kreativteam-Beratung — Automatischer Aufräum-Vorschlag Inbox/Outbox & Projekt-Darstellung (`ROADMAP #107` + `#45`-Absicherung, 2026-12-04)

## 1. Modus, Rollen & strikte Arbeitsgrenzen

- **Modus:** `Modus: beratung` (offene Produkt-, Sicherheits-, Informationsarchitektur- und UX-Beratungsrunde **ohne** `briefing.md`, **ohne** `ALEX_ZUSAMMENFASSUNG.md`, **`ohne plan-reviewer`** und **niemals `rechercheur`** oder `repo-operator`).
- **Arbeitsverzeichnis (`--dir`, strikte Pfadgrenze):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107`
  *(Wichtig: Ausschließlich Dateien unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107` lesen oder schreiben — niemals Pfade außerhalb referenzieren oder öffnen, sonst bricht der Headless-Wächter mit `AUTO_REJECT` ab!)*
- **Zu konsultierende Subagenten (alle vier einbeziehen; kompaktes Faktenpaket + Pfad zu `marktrecherche.md` direkt im `task`-Aufruf übergeben, damit kein Subagent das Repo flächig crawlt):**
  1. `produktberater` — kritischer Scope-Wächter & Alltags-Architekt: Wie definieren wir „bereits synchronisiert“ für Outbox und Inbox fachlich ehrlich und wasserdicht (NAS-Live-Abgleich vs. Cloud/pCloud-Ziele), wie viele und welche Teile von `#45` nehmen wir direkt mit (und was lassen wir bewusst draußen, z. B. Quarantäne-Onboarding), und welche **2–3 klar unterscheidbaren Gesamt-Ansätze** (inkl. Etappenschnitt) bieten das beste Verhältnis aus Sicherheit, Alltagsnutzen und Komplexität?
  2. `grafiker` — Informationsarchitektur, Startseiten-Integration in `#card-smart-inbox` (`Deine Projekte`) und Neugestaltung des Aufräum-Dialogs (`#paths-clean-modal`): Wie fügt sich der automatische Aufräum-Vorschlag ruhig in das frisch ent-KI-fizierte 2-Kachel-Cockpit (`#101`) ein, ohne mit `#smart-inbox-group-banner` oder `#folder-size-warning` zu konkurrieren? Wie gruppieren wir Filme, Serien/Staffeln und Inbox-Reste im Dialog übersichtlich (Projekt-Ebene + aufklappbare Dateien via `<details>`), inklusive klarer Versicherung *„NAS- & Cloud-Bestand bleibt unberührt — verschiebt nur lokale Arbeitskopien in Quarantäne“* und sauberer Token-Farben über alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`)? Bitte `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/frontend-trust-redesign-audit.md` und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/marktrecherche.md` einbeziehen und konkrete strukturelle Layout-Skizzen liefern!
  3. `advocatus` — kalte Sicherheits-, Datenverlust-, Race-Condition- und Performance-Analyse: Wann könnte eine naive „Synchronisiert“-Erkennung fälschlich grünes Licht geben (Teildateien/abgebrochener `rsync`, identischer Ordnername bei anderer Schnittfassung/Größe, aktiviertes `pcloud`-Ziel dessen Upload fehlgeschlagen/abgebrochen oder noch nicht gelaufen ist, gelöschte `jobs_state.json` nach „Abgeschlossene leeren“, laufende/pausierte Jobs in Outbox & Inbox, Symlinks, Pfad-Confinement, 0-Byte-Dateien, schlafendes/offline NAS beim App-Start)?
  4. `scout` — divergente Perspektive („nach rechts und links denken“): Welche bereits im Code vorhandenen Mechanismen (z. B. deterministisches 1:1-Pfadmapping Outbox ↔ NAS in `processor.py`, `justFinishedQueue`-Edge-Trigger in `app.js:9718`, `get_claimed_inbox_top_folders` in `jobs.py`, `inbox_codec_cache`-/Snapshot-Muster aus `#99`/`#106`, kleiner persistenter Sync-Beleg pro abgeschlossenem Transfer) lösen das Problem elegant mit minimalem neuem Code — scharf getrennt in *(a) sofort hoher Hebel für `#107`* vs. *(b) spätere Ausbaustufe*?

---

## 2. Ziel & Alex' Auftrag

- **Ursprungswunsch von Alex (wörtlich, 2026-12-04):**
  *„automatischer aufräum vorschlag Inbox und Outbox (z.B. als Idee, beim Start die sachen bzw. regelmäßig, die aus Inbox und Outbox schon synchronisiert sind:; bessere Darstellung nach Projekten)“*
- **Kontext:** Nach Fertigstellung von Smart Inbox (`#99`, `#104`), Startseite K2 (`#101`) und Film-Assistent (`#92`–`#106`) hat Alex `ROADMAP #107` (inkl. Sicherheits-/Job-Sperr-Punkten aus `#45`) als nächste Hauptaufgabe gewählt. Nach dieser Beratungsrunde entscheidet Alex über Ansatz, Sync-Definition und Etappen; ab dem anschließenden `briefing.md` läuft die Ausarbeitung und Prüfung intern weiter.
- **Vorab-Marktdossier (bereits verifiziert & abgelegt):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/marktrecherche.md`

---

## 3. Verifizierter Ist-Stand im Code (Faktenpaket — nicht neu crawlen!)

Alle folgenden Fakten wurden direkt am Stand `fbab2b4` (`feat/auto-cleanup-107`) verifiziert:

### A. Warum sich in Outbox & Inbox real Daten ansammeln (`gui/workers/processor.py`)
1. **Outbox behält standardmäßig 100 % aller verarbeiteten Filme & Episoden:**
   - **Filme / Dokus (`processor.py:2985–3235`):** Der Worker verschiebt (`shutil.move` + `safe_move_recursive`) das fertige Video samt `.nfo`, `poster.*`, `fanart.*`, `logo.*` und Untertiteln nach `<outbox_dir>/<rel_dest>/<clean_movie_name>/` (z. B. `<outbox_dir>/Filme/Inception (2010)/Inception (2010).mkv`) und kopiert diesen Ordner danach per `rsync` nach `<nas_root>/<rel_dest>/<clean_movie_name>/` sowie optional per `rclone` auf Cloud-Ziele (`copy_to_cloud_target`). **Die Outbox-Kopie wird nach Job-Ende nie automatisch gelöscht** (`delete_original` löscht in Film-/Serien-Jobs nur die unkonvertierte *Originaldatei in der Inbox* während `execute_video_conversion`, `processor.py:2107, 2967`).
   - **Serien (`processor.py:1798–1802, 2124–2414`):** Episoden landen unter `<outbox_dir>/<rel_dest>/<clean_show_name>/Staffel <int(ep_season)>/<clean_title>/<final_filename>` (plus Serien-Metadaten `tvshow.nfo`/Artworks in `<outbox_dir>/<rel_dest>/<clean_show_name>/`) und werden identisch nach `<nas_root>/<rel_dest>/<clean_show_name>/Staffel <int(ep_season)>/<clean_title>/` gespiegelt — bleiben danach ebenfalls komplett in `outbox_dir` liegen!
   - **Manueller Sync (`tool_manual_sync` / `tool_pcloud_sync`, `processor.py:3658–3778`):** Löscht den Quellordner nur, wenn `delete_original=True` explizit angehakt war.
2. **Was in der Inbox (`inbox_dir`) liegen bleibt:**
   - Unkonvertierte Originalvideos, wenn bei H.265-Konvertierung `delete_original=False` gewählt wurde (dann bleibt `<inbox_dir>/<projekt>/<original.mkv>` bewusst als Sicherheitsnetz stehen, da `_finalize_job` in `processor.py:414–429` Ordner mit verbleibenden Videodateien nicht in Quarantäne schiebt).
   - Ignorierte Sample-Clips (`< 300 MB` / `Sample/`-Unterordner bei bestimmten Nicht-Gruppen-Fällen) oder lose Begleit-/Junk-Dateien (`.txt`, `.url`, `.sfv`, `.nfo`) im Wurzelverzeichnis bzw. in Restordnern.
   - Reguläre, **noch komplett unverarbeitete** neue Projekte in `Deine Projekte`!

### B. Die 4 konkreten Schwachstellen des heutigen Aufräum-Werkzeugs
1. **Kein Sync-Abgleich im Backend (`gui/api/project_api.py:770–815`):**
   - `POST /api/paths/preview_clean` (`handle_api_paths_preview_clean`) ruft lediglich `find_files_recursively(inbox_dir)` und `find_files_recursively(outbox_dir)` auf und gibt `[{"rel_path": f, "size_bytes": sz}]` zurück — ohne jede Information zu Projektzugehörigkeit, Medientyp, aktivem Job-Status oder ob die Datei bereits auf NAS/Cloud existiert.
2. **Gefährliche Voll-Vorauswahl & kaputte Outbox-Gruppierung im Frontend (`gui/static/app.js:5126–5365`, `gui/static/index.html:2162–2230`):**
   - `runPathsCleanScan()` setzt **jede** gefundene Datei (auch ungesicherte Neu-Projekte in der Inbox und noch nicht übertragene Outbox-Filme!) standardmäßig auf `checked` (`Quarantäne`)! Der einzige Filter-Button neben `Alle`/`Keine` ist `Nur Junk` (`.txt`, `.url`, `.nfo`, `.db`, `.ds_store` — wobei `.nfo` in der Outbox kein Junk ist, sondern die frisch erzeugte Kodi/Jellyfin-Metadatendatei!).
   - **Gruppierungs-Bug (`app.js:5208–5217`):** `const parts = f.rel_path.split('/'); const groupName = parts.length > 1 ? parts[0] : "Hauptverzeichnis";` — da die Outbox nach Kategorien (`Filme/...`, `Serien/...`, `Dokus/...`) strukturiert ist, landen **alle** Filme gemeinsam in einer einzigen riesigen Gruppe `Filme` und **alle** Serienepisoden aller Shows in einer einzigen Gruppe `Serien`, ohne Projekt-Checkboxen und ohne Einklappen!
   - **Veraltete Technik & Theme-Bruch:** `#paths-clean-modal` ist ein altes Custom-Overlay mit Dutzenden `inline-style-*`-Klassen, hartcodierten Dark-Farben (`rgba(255,255,255,0.01)`, `#ff4757`, `#2ed573`), `innerHTML`-Konkatenation und nativen `alert()`/`confirm()`-Aufrufen.
3. **Fehlende Job-Sperre & Pfad-/Symlink-Lücken beim Ausführen (`gui/api/project_api.py:818–896`):**
   - `handle_api_paths_clean()` (`POST /api/paths/clean`) prüft **weder** `get_claimed_inbox_top_folders()` (`gui/core/jobs.py:1045`) noch laufende/pausierte Outbox-Transfers in `active_jobs`! Man kann aktuell mitten in einem laufenden `rclone`-Cloud-Upload die Outbox-Quelldatei wegquarantänisieren.
   - Pfadprüfung nutzt `os.path.abspath(path_f).startswith(os.path.abspath(inbox_dir) + os.sep)` statt `os.path.realpath` + Symlink-Guard, und `cleanup_empty_dirs` läuft mit `os.walk` ohne `followlinks=False` und ohne Job-Sperre.
   - Bei Fehler in Zeile 895 gibt `except Exception` HTTP `200` mit `{"error": ...}` statt eines sauberen HTTP-Fehlercodes zurück.
4. **Kein proaktiver Hinweis beim Start oder nach Verarbeitung:**
   - Auf der Startseite (`gui/static/index.html:397–460`, `#card-smart-inbox`) zeigt `.workspace-paths-compact` zwar `Inbox: Pfad · Größe` und `Outbox: Pfad · Größe` (`SYSTEM_METRICS` aus dem 60s-Hintergrund-Thread in `gui/core/helpers.py:535–585`) sowie den Button `#btn-paths-clean-trigger` (`Inbox & Outbox aufräumen…`), und ab `threshOutbox` (Default `50 GB`) greift `#folder-size-warning`. Es gibt aber keinerlei Auskunft oder Vorschlag wie *„3 bereits synchronisierte Projekte (42,4 GB) können aufgeräumt werden“*.

### C. Wichtige Bausteine & Fallstricke für die Sync-Erkennung (für `advocatus` & `scout`)
1. **NAS-Prüfung:**
   - Da Outbox-Pfade `<outbox_dir>/<rel_sub>/...` 1:1 der Struktur unter `<target.root_path>/<rel_sub>/...` entsprechen (`sync_categories` + `storage_targets` in `settings.json`), lässt sich für aktivierte NAS-Ziele gezielt per `os.stat` prüfen, ob die Zieldatei existiert, keine `.mwtmp`/`.part`-Teildatei ist und `st_size` exakt übereinstimmt — ganz ohne teuren Vollscan der gesamten NAS-Bibliothek!
   - Für **Inbox-Projekte** (z. B. übrig gebliebenes unkonvertiertes Original nach H.265-Konvertierung mit `delete_original=False`) heißen Quellordner/-datei in der Inbox oft noch kryptisch (`EMwimA2000/Ey.Mann.2000.h264.mkv`), während Zielordner/-datei auf dem NAS `Ey Mann, wo is’ mein Auto? (2000).mkv` heißen und durch H.265 eine *andere Dateigröße* haben! Hier wäre ein bloßer Dateinamen-/Größenvergleich blind — außer man merkt sich abgeschlossene Job-Zuordnungen oder unterscheidet sauber zwischen Outbox-Sync-Prüfung und Inbox-Herkunft!
2. **Cloud-Ziele (`pcloud` / `rclone`):**
   - `jobs_state.json` (`gui/core/jobs.py:746–765, 1084–1099`) hält abgeschlossene Jobs (`status == "done"`, `pipeline["pcloud"]["status"] == "done"`) nur so lange vor, bis der Nutzer in der Warteschlange auf „Abgeschlossene leeren“ (`clear_finished_jobs()`) klickt!
   - Ein Live-`rclone lsf` / `rclone check` gegen pCloud beim Starten der App würde Sekunden dauern, Netzwerk-Abhängigkeit erzeugen und den Start ausbremsen.
   - `load_konv_history()` (`data/konv_history.json`) protokolliert nur *Konvertierungen*, nicht reine Copy-/Sync-Läufe ohne H.265-Transcoding.
3. **Vorhandene Trigger & UI-Verträge:**
   - In `gui/static/app.js:9718–9733` existiert bereits der Edge-Trigger `justFinishedQueue` (`prevQueueHadActiveJobs === true && hasActive === false`), der genau dann einmalig feuert, wenn die Warteschlange von aktiv auf leer wechselt!
   - Bestehende Frontend-Tests (`tests/frontend/inbox_comfort_e3.test.js`, `homepage_hygiene_e1.test.js` u. a.) erwarten weiterhin `#card-smart-inbox`, `.workspace-paths-compact`, `#inbox-size-display`, `#outbox-size-display` und `#btn-paths-clean-trigger`.

---

## 4. Konkrete Beratungsfragen an das Kreativteam

1. **Definition & Nachweis von „bereits synchronisiert“ (Herzstück für Sicherheit gegen Datenverlust):**
   - Woran machen wir für **Outbox-Projekte** und für **Inbox-Bestände** verlässlich fest, dass ein Projekt „synchronisiert & sicher aufräumbar“ ist?
   - Wie lösen wir das Zusammenspiel aus **lokalem NAS-Abgleich (`os.stat` Pfad + Dateigröße)** und einem möglichen **leichten persistenten Sync-Nachweis / Ledger** (z. B. `data/sync_ledger.json`, das beim erfolgreichen Abschluss von `processor.py` für NAS + Cloud-Ziele sowie für `inbox_project -> target` geschrieben wird und `clear_finished_jobs()` überlebt)? Wie gehen wir mit Altbeständen in Outbox/Inbox um, die *vor* Einführung eines solchen Ledgers entstanden sind?
   - Was gilt, wenn ein Cloud-Ziel (`pcloud`) in `storage_targets` aktiviert ist, oder wenn das NAS beim Start offline / nicht gemountet ist?
2. **Proaktiver Aufräum-Vorschlag („beim Start bzw. regelmäßig“) — UX & Trigger:**
   - Wann soll geprüft werden (z. B. asynchron beim App-Start + nach `justFinishedQueue` + gedrosselt/gecacht im Hintergrund statt im 6s-Polling)?
   - Wie soll der Vorschlag auf der Startseite in `#card-smart-inbox` (`Deine Projekte`) erscheinen? Bitte arbeitet **2–3 konkrete Darstellungs-Optionen** heraus (z. B. dezentes einzeiliges Vorschlags-Banner analog `#smart-inbox-group-banner` vs. angereicherte Outbox-/Button-Zeile mit Zähler-Chip vs. Kombination mit Schwellenwert/Snooze „Für heute ausblenden“). Sollte es eine Mindestschwelle geben (oder sofort ab ≥ 1 synchronisiertem Projekt)?
3. **Projektbezogene Darstellung & Umbau des Aufräum-Dialogs (`#paths-clean-modal`):**
   - Wie gruppieren wir Einträge fachlich sinnvoll nach Projekten?
     - *Outbox:* Filme/Dokus pro Filmordner (`Filme / Titel (Jahr)`), Serien pro Serie + Staffel (`Serien / Show / Staffel X` inkl. Show-Level-Metadaten — wann dürfen `tvshow.nfo`/`poster.jpg` auf Serienebene in der Outbox mit aufgeräumt werden, ohne laufende/weitere Staffeln zu stören?).
     - *Inbox:* Projektordner bzw. lose Wurzeldateien, klar getrennt nach *„Bereits verarbeitet & synchronisiert (z. B. behaltene Originaldatei nach Konvertierung)“*, *„Nur Junk / Sample-Reste“* und *„Noch unverarbeitetes Projekt (standardmäßig NICHT angehakt!)“*.
   - Welche Vorauswahl-Regel ist beim Öffnen des Dialogs sicher (**nur nachweislich synchronisierte Projekte vorausgewählt**, ungesicherte Projekte standardmäßig **abgewählt** mit Warnhinweis beim manuellen Anhaken, aktive Jobs **gesperrt**)?
   - Sollen wir das alte `#paths-clean-modal` auf natives `<dialog>` + `<details>`-Projektzeilen und saubere CSS-Tokens heben (Wegfall des unnötigen Vorschalt-Schritts „Phase 1: Inbox/Output wählen → Scan starten“ zugunsten direkter Tabs/Filter im sofort öffnenden Dialog)?
4. **Gesamt-Architektur-Optionen & Etappenschnitt (inkl. Abgrenzung zu `ROADMAP #45`):**
   - Stellt **2–3 runde Gesamt-Ansätze** gegenüber (z. B. *Ansatz 1: Schlanker NAS-Dateisystem-Abgleich + neuer Projekt-Dialog + Startseiten-Hinweis* vs. *Ansatz 2: Hybrid aus NAS-Live-Verifikation + kleinem persistentem Sync-Ledger für Cloud & Inbox-Originale + Projekt-Dialog + Startseiten-Hinweis* vs. *Ansatz 3: Zweistufiger Ausbau*).
   - Welche Teile aus `ROADMAP #45` gehören zwingend in `#107` mit erledigt (Pfad-/Symlink-Confinement, aktive Job-Sperren für Inbox **und** Outbox, Größen-Konsistenz), und was bleibt bewusst separat in `#45` (z. B. Onboarding-Schritt für Quarantäne)? Ist `#107` in **1 Gate-A2-Etappe** sauber machbar oder sind **2 Etappen** (E1: Backend-Sync-Engine, Sicherheit & Projekt-Dialog; E2: Automatischer Start-/Hintergrund-Vorschlag & Feinschliff) überlegen?

---

## 5. Pflicht-Artefakte, Info-Request-Regel & Grenzen

1. **Rohoutputs jedes konsultierten Subagenten ungekürzt ablegen unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/scout.md`
2. **Synthese schreiben nach:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/synthese.md`
   - Pflichtinhalte von `synthese.md`:
     - Kernthesen je Rolle mit expliziter Zuordnung (`[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]`)
     - Gegenüberstellung der **2–3 konkreten Gesamt-Ansätze** (Sync-Nachweis, Startseiten-Vorschlag, Projekt-Dialog inkl. struktureller UI-Skizze)
     - Einigkeit & **explizite Dissens-Dokumentation** (Wo widersprechen sich Rollen, welche Vorschläge wurden relativiert oder verworfen?)
     - Empfohlener Scope- & Etappenschnitt (inkl. Abgrenzung zu `#45`)
     - Abschnitt **„Quellen, Referenzen & Lizenzen“** (genutzte Referenz-Patterns aus `marktrecherche.md` + Feststellung zu Drittanbieter-Abhängigkeiten)
     - **Executive Recommendation** (Empfehlung, Kurzbegründung in 1–3 Sätzen, wichtigster Trade-off/Risiko, konkrete Entscheidungsfragen an Alex für die anschließende interne Briefing-Ausarbeitung)
3. **Falls entscheidende Bewertungsgrundlagen fehlen:** Nicht raten, sondern ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107/docs/sessions/2026-12-04-auto-cleanup-107/informationsbedarf.md` mit `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` schreiben und stoppen.
4. **Strikte Grenzen:** Kein `briefing.md`, kein `ALEX_ZUSAMMENFASSUNG.md`, kein `plan-reviewer`, niemals `rechercheur` oder `repo-operator`, keine Änderungen an Produktiv- oder Testcode, keine Entscheidungen stellvertretend für Alex treffen, und ausschließlich unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107` lesen/schreiben.
