---
kind: plan
status: approved
roadmap_item: "107"
session: 2026-12-04-auto-cleanup-107
fp1_approved_by: alex
fp1_approved_on: 2026-12-04
fp1_approval_quote: "Klingt gut, lass gerne den internen Reviewer intensiv drüber gucken und dann können wir das umsetzen."
approved_by: alex
approved_on: 2026-12-04
approval_quote: "passt gerne umsetzenm"
---

# Feature Briefing (`ROADMAP #107` + `#45`-Absicherung): Automatischer Aufräum-Vorschlag für synchronisierte Inbox-/Outbox-Bestände & Projekt-Darstellung

## Freigabe-Zitate & Prozess-Kontext

- **Themenwahl (Klasse B, Kreativteam-Beratung + interner Briefing-Workflow):**
  - `Alex: „ja option a“` (2026-12-04)
  - `Alex: „Ja, lass uns die Beratungsrunde gerne starten und danach läuft es hier intern mit dem internen Reviewer, also ab dem Briefing.“` (2026-12-04)
- **FP1-Richtungsentscheidung (`F1–F6` wie empfohlen — Ansatz 2 in 2 Etappen):**
  - `Alex: „Klingt gut, lass gerne den internen Reviewer intensiv drüber gucken und dann können wir das umsetzen.“` (2026-12-04)
- **Grundlagen im Session-Ordner (`docs/sessions/2026-12-04-auto-cleanup-107/`):**
  - Kreativteam-Beratung (`ses_dc00c61d4ffeSdMUc59zP4mkMU`, Exit `0`): `marktrecherche.md`, `00-kickoff.md`, `produktberater.md`, `grafiker.md`, `advocatus.md`, `scout.md`, `synthese.md`.
  - Interner Plan-Review (`40b4a1fe-4a8b-41af-8f3d-efdf81122c92`): Runde 1 `REVISE` (`plan-review-r1.md`, 10 Befunde) → Runde 2 `REVISE` (`plan-review-r2.md`, 3 Befunde) → Runde 3 `VERDICT: APPROVE` (`plan-review-r3.md`, 0 offene Einwände).

---

## 1. Problemstellung

Im täglichen NAS-/Docker-Betrieb sammeln sich in **Outbox (`Medien Output`)** und **Inbox (`Medien Input`)** rasch dutzende bis hunderte Gigabyte an lokalen Arbeitskopien an:
1. **Outbox behält standardmäßig 100 % aller verarbeiteten Medien:** Sowohl der Film-/Doku-Pfad (`gui/workers/processor.py:2985–3235`) als auch der Serien-Pfad (`processor.py:1798–2414`) verschieben Videos, NFOs und Artworks in `<outbox_dir>/<rel_dest>/...` und kopieren sie von dort auf NAS (`rsync -a`) sowie aktivierte Cloud-Ziele (`rclone`), löschen die Outbox-Arbeitskopie danach aber nie (`delete_original` löscht nur unkonvertierte Nicht-`.mkv`-Inbox-Originale während `execute_video_conversion`).
2. **Aktueller Aufräum-Dialog ist blind, unübersichtlich und sicherheitskritisch fehlerhaft:**
   - **Kein Sync-Bewusstsein & gefährliche Voll-Vorauswahl:** `POST /api/paths/preview_clean` (`gui/api/project_api.py:770–815`) liefert flache Dateilisten ohne Sync- oder Job-Status; `runPathsCleanScan()` (`gui/static/app.js:5208–5248`) hakt **jede** Datei (inkl. unverarbeiteter Inbox-Projekte und ungesicherter Outbox-Medien) pauschal an.
   - **Kaputte Projekt-Gruppierung:** `app.js:5211` gruppiert nach `parts[0]`, sodass alle Outbox-Filme in einem Sammeltopf `Filme` und alle Serien in `Serien` landen statt nach echtem Film (`Titel (Jahr)`) bzw. Serie/Staffel. Zudem stuft `app.js:5233` `.nfo`-Dateien pauschal als Junk ein (in der Outbox sind `.nfo`-Dateien reguläre Ziel-Metadaten).
   - **Kritische Symlink- & Job-Sperr-Lücken (`advocatus`-Befunde 1.5 & 1.6, am Code bestätigt):**
     - `POST /api/paths/clean` (`project_api.py:818–896`) prüft `abspath` (ohne Symlink-Auflösung) und ruft `trash.send_to_trash(path_f, force=True)` auf. Da `send_to_trash` (`gui/core/trash.py:53–96`) `os.path.realpath` auflöst und `nas_root` in `get_allowed_roots()` erlaubt ist, verschiebt ein Symlink innerhalb von Inbox/Outbox Richtung NAS das **echte NAS-Ziel** unter Umgehung des `tvshow.nfo`/`season.nfo`-Guards in die Quarantäne.
     - Weder Inbox-Job-Claims (`get_claimed_inbox_top_folders`) noch aktive/wartende/pausierte Outbox-Transfers werden in `preview_clean` oder `paths/clean` gesperrt.
3. **Kein proaktiver Hinweis:** Es gibt keinen ruhigen Start- oder Nach-Auftrags-Hinweis in `Deine Projekte`, der bereits vollständig gesicherte Arbeitskopien zum Aufräumen vorschlägt.

## 2. Zielnutzer

Alex im täglichen Medienwerkzeug-Betrieb (primär Docker auf dem NAS mit aktivem NAS-Speicherziel und aktivem Cloud-Speicherziel `pCloud` via `rclone`, sowie macOS-Desktop-/SMB-Betrieb):
- Möchte auf einen Blick sicher erkennen, welche Film- und Serienprojekte in Outbox und Inbox bereits vollständig auf allen aktivierten Zielen (NAS **und**, sofern aktiviert, Cloud) gesichert sind,
- beim Öffnen der App sowie nach Abschluss von Verarbeitungs-Jobs dezent auf aufräumbare Projekte hingewiesen werden (ohne aufdringliche Popups und niemals mit stillem Auto-Löschen),
- und im Aufräum-Dialog sauber nach Projekten gruppiert entscheiden, wobei NAS- und Cloud-Bestände garantiert unberührt bleiben und ausschließlich lokale Arbeitskopien in die Quarantäne verschoben werden.

---

## 3. Akzeptanzkriterien

### Etappe 1 (`E1` — Sicherheit, NAS-Live-Sync-Engine & neuer Projekt-Dialog)

- [ ] **E1-AK1 (Symlink-, Confinement- & `force=False`-Härtung inkl. defekter Symlinks & macOS-Dotfiles):** Es prüft, dass (a) `send_to_trash(filepath, force=False)` in `gui/core/trash.py` über `if not os.path.exists(filepath) and not os.path.islink(filepath): return True` und expliziten `os.path.islink(filepath)`-Check **sowohl intakte als auch defekte/Offline-NAS-Symlinks** vor jeder `realpath`-Verschiebung mit `TrashError` ablehnt (niemals das Symlink-Ziel verschiebt, während alle bestehenden Mocks in `tests/test_trash.py` inkl. `test_symlink_resolution` grün bleiben), (b) `POST /api/paths/clean` (und Alias `/api/paths-clean`) Pfade mit `..`, absoluten Pfaden, Nullbytes, `.medienwerkzeug-trash`-Segmenten, direkten Datei-Symlinks, zwischengeschalteten Verzeichnis-Symlinks oder `realpath`-Zielen außerhalb von `realpath(inbox_dir)` bzw. `realpath(outbox_dir)` vor jeder Dateibewegung nebenwirkungsfrei mit HTTP `400` ablehnt, (c) `send_to_trash` im Clean-Pfad ausschließlich mit `force=False` aufgerufen wird und (d) `cleanup_empty_dirs` `os.walk(..., followlinks=False)` nutzt, Symlink-Ordner niemals antastet und ansonsten leere, ungesperrte Projektunterordner auch dann sauber in die Quarantäne räumt, wenn darin nur noch harmlose OS-Metadateien (`.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*`) liegen.
- [ ] **E1-AK2 (Lock-freie Queue-Schnappschüsse, bidirektionale Inbox-/Outbox-Jobsperren & TOCTOU/`require_synced`-Schutz):** Es prüft, dass (a) Queue-Abfragen unter `job_queue.mutex -> active_jobs_lock` keinerlei Disk-I/O, `realpath()` oder `load_settings()` ausführen, (b) aktive Jobs (`status` in `ACTIVE_JOB_STATUSES`: `queued`, `running`, `pausing`, `paused`, `cancelling`) sowohl betroffene **Inbox-Projekte** (`project_name`, `files[]`, absolute Pfade unter `inbox_dir` inkl. `tool_*`-Jobs, `__inbox_recursive__`) als auch betroffene **Outbox-Projekte** (`job["manifest"]`-Zielordner + übergeordneter Serienordner, absolute `project_name`-Pfade unter `outbox_dir` für alle `tool_*`-Jobs wie `tool_manual_sync`, `tool_pcloud_sync`, `tool_nfo_agent`, `tool_pull_files`, `tool_clean`, `tool_batch_convert`, sowie vor Manifest-Schreibung geplante Film-/Serienordner inkl. `normalize_series_name()`-Abgleich gegen bestehende Outbox-Serienordner) mit `status: "in_progress"`, `preselected: false`, `locked: true` sperren, (c) `POST /api/paths/clean` den Claim-Check sowohl vorab als auch vor jeder einzelnen Datei-/Ordner-Bewegung prüft und bei Konflikt mit HTTP `409` abbricht, und (d) bei übergebenem `require_synced: true` (Standard des neuen Dialogs ohne F4-Warnbestätigung) der Server vor dem Löschen gegenprüft, dass jede angeforderte Datei tatsächlich den Status `synced` bzw. `junk` (ab E2 auch `synced_inbox_original`) besitzt (sonst HTTP `409`; Default `require_synced: false` hält Legacy-Tests kompatibel).
- [ ] **E1-AK3 (Deterministische Live-NAS-Verifikation via `resolve_target_destination`, Mount-Health-Gate & Cloud-Ehrlichkeit F2):** Es prüft für Outbox-Projekte, dass (a) bei nicht verbundenem NAS (`nas_state != "connected"`) **kein** Projekt als `"synced"` oder vorausgewählt gilt, (b) Kategorie-Unterpfade in `outbox_dir` per Longest-Prefix-Match gegen `sync_categories[].nas_sub` (auch mehrteilig wie `"/Medien/Filme"`) aufgelöst und pro aktiviertem NAS-Target über `resolve_target_destination(target, ...)` geprüft werden, (c) ein Outbox-Projekt nur dann NAS-bestätigt ist, wenn für **alle** aktivierten NAS-Ziele sämtliche Hauptvideos (`GROUP_VIDEO_EXTENSIONS`) am Ziel existieren, `st_size > 0` exakt übereinstimmt, `abs(nas_mtime - outbox_mtime) <= 2.0` s gilt, keine echten Teildateien (`.mwtmp`, `.part`, `.tmp`, `_neu.mkv` oder rsync-Temps `^\.(?!_).+\.[A-Za-z0-9]{6}$` — macOS-AppleDouble `._*` und `.DS_Store` blockieren **nicht**!) im Outbox- oder NAS-Ordner liegen, alle regulären Nicht-Video-Begleitdateien (ohne OS-Müll `.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*`, `@eaDir`, `.@__thumb`) am NAS mit `nas_size > 0` existieren und kein Job in `active_jobs` zu diesem Pfad einen Fehlerstatus trägt, und (d) gemäß **F2** bei mindestens einem aktivierten Nicht-NAS-Ziel (`pcloud` / Cloud) in E1 das Projekt `status: "nas_only_cloud_unverified"` (`preselected: false`, Badge `Auf NAS · Cloud ungeprüft`) erhält.
- [ ] **E1-AK4 (Echte Projekt-Gruppierung via `get_category_media_type`/`is_season_folder_name` & Serien-Hauptdateien-Regel F5):** Es prüft in `GET|POST /api/paths/preview_clean`, dass (a) ohne explizite `inbox`/`output`-Parameter standardmäßig beide Bereiche gescannt werden, (b) Outbox-Filme/Dokus pro Filmordner und Outbox-Serien (`get_category_media_type(cat) == "series"`, inkl. `Doku-Serien`/`Anime`, oder Ordner mit `tvshow.nfo` bzw. `is_season_folder_name()`-Unterordnern wie `Staffel 1`, `S01`, `Specials`) hierarchisch pro Serie mit Staffel-Einheiten gruppiert werden, (c) `show_metadata` auf Serienebene gemäß **F5** gegen `_get_series_meta_files(settings)` geprüft und nur dann vorausgewählt wird, wenn **alle** vorhandenen Staffeln der Serie in der Outbox `status == "synced"` haben und kein Job für die Serie aktiv ist, und (d) Inbox-Bestände sauber zwischen Junk-/Sample-Resten (`status: "junk"`, `preselected: true`) und unverarbeiteten Medienprojekten (`status: "unprocessed"`, `preselected: false` gemäß **F4**) trennen.
- [ ] **E1-AK5 (Abwärtskompatible API- & Fehlertext-Verträge):** Es prüft, dass `GET|POST /api/paths/preview_clean` (und `/api/paths-preview-clean`) neben dem definierten Projekt-Schema (`outbox_projects`, `inbox_projects`, `summary`, `nas_state`, `cloud_targets_active`) weiterhin `inbox_files` und `output_files` enthält (`test_paths_clean_api` in `tests/test_utils.py` bleibt grün), und `POST /api/paths/clean` bei ungültigen Pfaden HTTP `400`, bei Job-/Sync-Konflikten HTTP `409` und bei Quarantäne-Ausnahmen HTTP `500` mit dem exakten Fehlerpräfix `"Quarantäne-Fehler bei inbox/{f}: {e}"` bzw. `"Quarantäne-Fehler bei output/{f}: {e}"` sowie bereits verschobenen `deleted_files`/`deleted_dirs` liefert (`tests/test_trash.py` und `tests/test_inbox_analyze_cache.py` bleiben grün).
- [ ] **E1-AK6 (Natives `<dialog id="paths-clean-dialog">` mit `<details>`-Projektbaum, Mock-DOM-Sicherheit & F4-Zweistufen-Schutz ohne `alert`/`confirm`):** Es prüft im Frontend, dass (a) `#btn-paths-clean-trigger` und `#tool-btn-paths-clean` ein natives `<dialog id="paths-clean-dialog">` öffnen (defensiv gekapselt gegen `dialog.open === true` und fehlendes `showModal`/`close` in `node:test`-Mock-DOMs; sämtliche veralteten `getElementById(...).addEventListener`-Zeilen des Alt-Modals in `app.js:6380–6398` sind sauber abgelöst, sodass kein `null`-`TypeError` nachfolgende Tool-Listener blockiert), (b) oben dauerhaft die Versicherungs-Zeile (*„NAS- und Cloud-Bestand bleiben unberührt …“*) sichtbar ist, (c) Projekte als `<details>`/`<summary>` (Chevron links, kein Heading in `<summary>`) mit Quell-Tabs (`Alle`, `Outbox`, `Inbox`), Schnellwahl (`Nur Synchronisierte`, `Nur Junk`, `Keine`), dynamischem Konsequenz-Button und Inline-Meldungen ohne `window.alert`/`window.confirm` arbeiten, und (d) beim manuellen Anhaken unbestätigter Einträge (`unprocessed`, `local_only`, `incomplete`, `nas_only_cloud_unverified`) gemäß **F4** eine Inline-Warnung samt expliziter Zweistufen-Bestätigung erscheint (nur nach deren Bestätigung wird `require_synced: false` gesendet, sonst `require_synced: true`).
- [ ] **E1-AK7 (5-Theme-Token-Treue, `.btn-warning`-Kontrast ≥ 4,5:1 & kein `in oklch`):** Es prüft, dass keinerlei hartcodierte Dark-Only-Hintergründe oder Hex-Badges (`#ff4757`, `#2ed573`) und kein `color-mix(... in oklch ...)` (`homepage_library_e2.test.js:552`) verwendet werden, `.status-badge.{online,warning,offline,neutral}` sowie `.btn-warning` (inkl. expliziter `body.theme-superfood-light`-Regel für Kontrast ≥ 4,5:1) in allen 5 Themes sauber lesbar sind und alle bestehenden Startseiten-IDs unverändert bleiben.
- [ ] **E1-AK8 (Synchrones Cache-Busting `>= 139`, Doku `#107`/`#45` & `unittest`-reine Tests):** Es prüft, dass `index.html` (`app.js?v=139`, `style.css?v=139`; `utilities.css?v=1` unverändert), alle 12 relativen Imports in `app.js` und alle 3 relativen Imports in `film_wizard.js` synchron gebumpt sind (`>= 139`-Check), `API.md` sowie `ROADMAP.md` (neuer Abschnitt `#107` + 1-Zeilen-Querverweis unter `#45`) aktualisiert sind und sowohl die Backend-`unittest`-Suite (ohne `import pytest` in `tests/test_cleanup_projects_e1.py`!) als auch `npm run test:frontend` komplett grün laufen.

### Etappe 2 (`E2` — Persistentes Sync-Ledger für Cloud/Inbox-Originale & proaktiver Startseiten-Vorschlag)

- [ ] **E2-AK1 (Kollisionsfreies Video-Pfad-Ledger `data/sync_ledger.json` auf echten Ziel-Erfolgspfaden):** Es prüft, dass `gui/core/cleanup.py` über `persistence.py` ein Thread-sicheres, FIFO-gedeckeltes Ledger `data/sync_ledger.json` bereitstellt, das `outbox_transfers` **pro relativem Videopfad ab `outbox_dir`** (`"<Kat>/.../video.mkv": { "size_bytes": int, "targets": { "<target_id>": float }, "updated_at": float }`) additiv führt und **ausschließlich** im echten Erfolgszweig eines tatsächlich aktivierten Ziels (`target.get("enabled", True) != False` und `success == True` in `_handle_transfer_task`, `tool_manual_sync` unter `outbox_dir` sowie `tool_pcloud_sync` unter `outbox_dir` bei `not delete_original`) beschreibt — niemals aus `job["status"] == "done"` und niemals bei deaktiviertem Target (`transfers.py:1149`) — sowie `clear_finished_jobs()` überlebt.
- [ ] **E2-AK2 (Kombinierter NAS-Live- + Cloud-Ledger-Beweis pro Staffel/Film gemäß F2):** Es prüft, dass bei aktiviertem Cloud-Ziel (`pcloud` / Nicht-NAS-`storage_targets`) ein Outbox-Filmprojekt bzw. eine Outbox-Serienstaffel genau dann `status: "synced"` (`preselected: true`, Badge `Synchronisiert (NAS & Cloud)`) erreicht, wenn **(1)** die Live-NAS-Prüfung aus `E1-AK3` grün ist **UND (2)** für jedes aktivierte Cloud-Ziel und jedes Hauptvideo dieser Einheit ein `outbox_transfers`-Eintrag mit passender `size_bytes` und eingetragenem `target_id` vorliegt (Staffel 1 und Staffel 2 derselben Serie stören oder überschreiben einander niemals!). Fehlt der Nachweis für mindestens ein Video oder aktives Cloud-Ziel, bleibt die Einheit auf `"nas_only_cloud_unverified"` (`preselected: false`).
- [ ] **E2-AK3 (Sichere Erkennung in-place umbenannter Nicht-`.mkv`-Inbox-Originale & loser Root-Dateien):** Es prüft unter Beachtung des realen Umbenennungsverhaltens in `processor.py:1395, 1845, 2768` und `media.py:449` (`.mkv`-Quellen werden bei Konvertierung ersetzt; Nicht-`.mkv`-Quellen wie `.mp4`/`.avi`/`.ts`/`.mov` bleiben bei `convert=True, delete_original=False` unter ihrem umbenannten `target_filepath` in `inbox_root` erhalten), dass `inbox_originals` den **tatsächlich nach Konvertierung in `inbox_root` verbleibenden relativen Pfad** (sowohl in Projekt-Unterordnern als auch als lose Wurzeldatei `is_single_file == True`) samt `(source_size_bytes, source_mtime_ns)`, `targets_completed` und `nas_target_video_paths` speichert — und beim Scan nur dann `status: "synced_inbox_original"` (`preselected: true`) vergibt, wenn kein aktiver Job sperrt, keine weiteren unregistrierten Hauptvideos im selben Projektordner liegen, alle aktuell aktivierten Ziele in `targets_completed` stehen **und** das zugehörige NAS-Zielvideo live per `os.stat` (`st_size > 0`) existiert.
- [ ] **E2-AK4 (Gecachter Vorschlags-Endpunkt `GET /api/cleanup/suggest` mit zentraler Invalidierung & Live-Claim-Filter):** Es prüft, dass `GET /api/cleanup/suggest` (`?force=1` optional) die bereinigbaren Projekte mit 15-Minuten-TTL-Cache und Single-Flight-Schutz liefert, `invalidate_cleanup_suggest_cache()` direkt aus `invalidate_inbox_cache()` (`project_api.py:1545` — deckt damit automatisch `delete-project`, `clean-project`, `merge-projects`, `paths/clean`, `split-project-file`, `streamfab-import` und `job_queue_worker` ab!) sowie in `POST /api/settings` aufgerufen wird, und `get_cleanup_suggestion()` gecachte Einträge bei jedem Lesezugriff live im RAM gegen `get_claimed_cleanup_scopes()` filtert, sodass frisch gestartete Jobs sofort herausfallen.
- [ ] **E2-AK5 (Ruhiges Startseiten-Banner `#cleanup-suggestion-banner` gemäß F3 ohne Test-Kollisionen):** Es prüft im Frontend, dass (a) `#cleanup-suggestion-banner` (ohne Klasse `.card`, vgl. `homepage_library_e2.test.js:546`!) in `#card-smart-inbox` zwischen `#folder-size-warning` und `#smart-inbox-group-banner` sitzt, (b) `refreshCleanupSuggestion()` beim Start in `app.js:574` **nach** `loadHomeLibrarySummary()` (`homepage_library_e2.test.js:560`!), im `justFinishedQueue`-Zweig direkt als Promise in `refreshTasks` **ohne `setTimeout`** (`remove_jokes_and_quotes.test.js:113`!), nach `#btn-inbox-refresh` (`force: true, clearSnooze: true`, inkl. sauberer Anpassung von `tests/frontend/inbox_loading_state.test.js:249`) und nach `executePathsClean` läuft (**nie** im 6-s-Polling), und (c) ab `>= 1` bereinigbarem Projekt einzeilig Projektanzahl, Byte-Größe, `Prüfen & aufräumen` sowie `Für heute ausblenden` (`24 h` in `localStorage`) anzeigt.
- [ ] **E2-AK6 (Synchrones Cache-Busting `>= 140`, Doku-Abschluss & grüne Suiten):** Es prüft, dass `index.html`, alle 12 `app.js`-Imports und alle 3 `film_wizard.js`-Imports synchron auf `?v=140` stehen (`utilities.css?v=1` unverändert), `API.md` (`GET /api/cleanup/suggest`) und `ROADMAP.md` (`#107` auf `[x] erledigt`) aktualisiert sind und alle Backend-`unittest`-Suiten sowie `npm run test:frontend` komplett grün laufen.

---

## Architekturentscheidungen (ADRs)

### ADR 1 — Symlink-/Confinement-Härtung, Lock-freie Queue-Schnappschüsse & TOCTOU/`require_synced`-Schutz (`gui/core/trash.py`, `gui/core/jobs.py`, `gui/core/cleanup.py`, `gui/api/project_api.py`)
- **Entscheidung:**
  1. **Defekte & intakte Symlinks in `gui/core/trash.py` (`send_to_trash`, Z. 53–96) sicher abweisen:**
     - Zeile 54 wird von `if not os.path.exists(filepath): return True` geändert auf:
       `if not os.path.exists(filepath) and not os.path.islink(filepath): return True`
       *(Wichtig: Bewusst **kein** `os.path.lexists`, damit alle bestehenden `@patch("gui.core.trash.os.path.exists", return_value=True)`-Unit-Tests in `tests/test_trash.py:49–140` auf nicht-existenten Mock-Pfaden zu 100 % grün bleiben, während echte tote/Offline-NAS-Symlinks auf Platte nicht vorzeitig `True` liefern!)*
     - Unmittelbar nach dem bestehenden Boundary-Check (`außerhalb der erlaubten Lösch-Zonen`, Z. 84–95, damit `test_symlink_resolution` in `tests/test_trash.py:134` unverändert greift) folgt:
       `if os.path.islink(filepath): raise TrashError(f"Symlink-Quarantäne wird aus Sicherheitsgründen blockiert (Ziel wird nicht verschoben): {filepath}")`.
  2. **Lock-freie Queue-Schnappschüsse & `get_claimed_cleanup_scopes(inbox_dir, outbox_dir)` (`gui/core/jobs.py`):**
     - **Strikte Lock-Hygiene:** Unter `job_queue.mutex -> active_jobs_lock` darf **weder** `load_settings()` (`settings_lock`) noch `os.path.realpath()`/`os.listdir()` (Disk-I/O) aufgerufen werden! Eine interne Funktion `_snapshot_active_jobs_for_claims()` kopiert unter den Queue-Locks ausschließlich leichtgewichtige Tupel `(job_id, status, job_type, copy_of_params_or_keys, copy_of_manifest)` aller Einträge mit `status in ACTIVE_JOB_STATUSES` aus `active_jobs` und `job_queue.queue`.
     - Außerhalb der Locks berechnet `get_claimed_cleanup_scopes(inbox_dir, outbox_dir, settings=None)`:
       - **`inbox_lock_all` (`bool`) & `inbox_top_names_lower` (`set[str]`):** Alle Top-Level-Segmente aus relativen `project_name`, `files[]` sowie aus absoluten `project_name`-Pfaden innerhalb von `realpath(inbox_dir)` (deckt auch `tool_manual_sync`, `tool_pcloud_sync`, `tool_nfo_agent`, `tool_pull_files`, `tool_clean`, `tool_batch_convert` ab); `inbox_lock_all = True` bei `project_name == "__inbox_recursive__"` oder `realpath(project_name) == realpath(inbox_dir)`.
       - **`outbox_lock_all` (`bool`), `outbox_rel_prefixes_lower` (`set[str]`) & `claimed_series_norm_names` (`set[str]`):**
         1. Aus `manifest`: jeder `dest_movie_dir_outbox`- und `dest_dir_outbox`-Pfad relativ zu `realpath(outbox_dir)` — bei Serien (`<cat_sub>/<Show>/<Staffel>/<Folge>`) zusätzlich der Serien-Wurzelpfad `<cat_sub>/<Show>`.
         2. Aus absoluten `project_name`-Pfaden innerhalb von `realpath(outbox_dir)` (alle `tool_*`-Jobs): der relative Pfad ab `outbox_dir` (bzw. `outbox_lock_all = True`, wenn `realpath(project_name) == realpath(outbox_dir)`).
         3. Vor Manifest-Schreibung für aktive `movie`-Jobs (`movie_name` gesetzt): der bereinigte Filmordnername (inkl. optionalem `(YYYY)` aus `nfo_overrides.movie.year`) über alle Film-/Doku-Kategorien.
         4. Vor Manifest-Schreibung für aktive `tv`-Jobs (`show_name` oder `nas_show_folder` gesetzt): sowohl das direkte Präfix `<cat_sub>/<clean_show_name>` als auch Aufnahme von `normalize_series_name(nas_show_folder or show_name)` (`gui/core/helpers.py:215`) in `claimed_series_norm_names`, sodass bestehende Outbox-Serienordner wie `Dark (2017)` auch dann gesperrt werden, wenn ein frisch eingereihter Job `show_name = "Dark"` (noch ohne Jahreszahl) trägt (`gui/core/series_helper.py:58–72`)!
  3. **Vorab-Validierung, Schleifen-TOCTOU-Re-Check, `require_synced` & exaktes Fehlerformat in `POST /api/paths/clean` (`gui/api/project_api.py`, `gui/core/cleanup.py`):**
     - **Phase A (Nebenwirkungsfreier Pre-Check aller Pfade):**
       - Prüft lexikalische Sicherheit (`str`, kein `\x00`, nicht absolut, keine leeren/`. `/`..`/`.medienwerkzeug-trash`-Segmente), prüft jedes Präfix-Segment ab `base_real` mit `os.path.islink(...) == False`, und prüft `cand_real != base_real`, `os.path.commonpath([cand_real, base_real]) == base_real` sowie `is_path_allowed(cand_path)` -> bei Verstoß sofort HTTP `400` (`{"error": ...}`).
       - Prüft gegen `get_claimed_cleanup_scopes(...)` -> ist mindestens ein angeforderter Pfad gesperrt, sofort HTTP `409` (`{"error": ...}`).
       - **Optionale Soll-Ist-Revalidierung (`require_synced: bool`, Default `False`):** Übergibt der Client `"require_synced": True` (der neue Dialog sendet `require_synced: true` immer dann, wenn der Nutzer ausschließlich `synced`/`junk`/`synced_inbox_original`-Einträge ohne F4-Warnbestätigung abschickt; nach expliziter F4-Zweistufen-Bestätigung `require_synced: false`; Legacy-Aufrufer ohne Feld wie `tests/test_utils.py:2664` fallen auf `False`), führt der Server vor dem ersten Move eine frische Sync-/Junk-Prüfung der angeforderten Pfade aus und bricht bei Abweichung (z. B. NAS inzwischen offline oder Datei auf NAS gelöscht) nebenwirkungsfrei mit HTTP `409` ab.
     - **Phase B (Ausführung mit Schleifen-TOCTOU-Check & Mock-Kompatibilität):**
       - Vor jeder Datei in der Löschschleife wird der Claim-Check (`get_claimed_cleanup_scopes`) erneut geprüft; startet parallel ein Job auf einer noch offenen Datei, bricht die Schleife sofort mit HTTP `409` und `{"error": ..., "deleted_files": deleted_files, "deleted_dirs": []}` ab.
       - Ruft `trash.send_to_trash(path_f, force=False)` (über die in `gui.api.project_api` gebundenen Symbole `load_settings`, `os.path.exists`, `is_path_allowed`, `trash.send_to_trash`) auf. Bei Exception liefert der Endpunkt wie in `tests/test_trash.py:209` gefordert HTTP `500` mit `{"error": f"Quarantäne-Fehler bei inbox/{f}: {e}", "deleted_files": deleted_files, "deleted_dirs": deleted_dirs}` (analog `output/{f}`).
     - **Phase C (`cleanup_empty_dirs` inkl. harmloser OS-Dotfiles):**
       - Traversiert `os.walk(base_dir, topdown=False, followlinks=False)`, ignoriert `.medienwerkzeug-trash`, Symlink-Ordner (`os.path.islink`) und gesperrte Projekt-Teilbäume. Enthält ein Unterordner keine Unterordner mehr und ausschließlich reguläre Nicht-Symlink-Dateien (`not os.path.islink(entry_path) and os.path.isfile(entry_path)`) aus `_IGNORABLE_OS_FILES` (`.ds_store`, `thumbs.db`, `desktop.ini` oder AppleDouble `._*`), darf dieser ansonsten leere Unterordner über `trash.send_to_trash(dir_path, force=False)` mit in die Quarantäne verschoben werden, damit auf macOS/SMB keine leeren Geister-Projektordner stehen bleiben.

### ADR 2 — Kategorie-/Zielpfad-Auflösung, Projekt-Schema & Live-NAS-Verifikation (`gui/core/cleanup.py`)
- **Entscheidung:**
  1. **Injizierbarer & konfigurations-gekeyter NAS-Mount-Health-Check (Linux-Container-sicher):**
     - `cleanup.py` kapselt `_check_nas_health(settings)` mit kurzem 3-s-TTL-Cache gebunden an den Konfigurations-Schlüssel `(runtime, nas_root, enabled, tuple_of_nas_subs)` (wird zusätzlich in `invalidate_cleanup_suggest_cache()` und einem Test-Reset-Helfer `clear_cleanup_caches()` geleert; vermeidet wiederholte 300-ms-TCP-Probes auf macOS Desktop bei schnellen Tab-Wechseln, ohne schnelle `unittest`-Fälle zu beeinflussen) und delegiert standardmäßig an `check_nas_connection_details()` (`gui/core/transfers.py:120`). Nur `status == "connected"` schaltet `nas_state = "connected"` frei (`"connected_but_no_library_paths"` und `"offline"` gelten als nicht prüfbar -> `preselected = False`).
     - *Hinweis für Unit-Tests im Linux-Gate-A2-Container:* Da `_is_nas_root_mounted()` (`transfers.py:16–25`) im Desktop-Modus das macOS-`mount`-Format erwartet, setzen Tests in `test_cleanup_projects_e1.py` / `e2.py` niemals global `MW_RUNTIME=docker` (das würde `tests/test_utils.py:2602` auf `/tmp` via `trash.py:118` `mount_point == "/"` brechen!), sondern nutzen lokal pro Test `patch.dict(os.environ, {"MW_RUNTIME": "docker"})` (inkl. `patch("gui.core.trash._get_mount_point", return_value=self.temp_dir.name)` bei echten Docker-Quarantäne-Aufrufen, analog `tests/test_logging_and_trash_guards.py:209–229`) oder injizieren `nas_health_fn`.
  2. **Kategorie-Erkennung via Longest-Prefix-Match & Ziel-Auflösung via `resolve_target_destination`:**
     - `outbox_dir` wird **nicht** blind an `parts[0]` gesplittet. Stattdessen werden alle konfigurierten `sync_categories` nach absteigender Segmentlänge von `cat_sub = cat.get("nas_sub", "").strip("/")` geprüft (Longest-Prefix-Match analog `project_api.py:59–72`, ergänzt um Fallback-Erkennung für Standard-Oberordner `Filme`, `Serien`, `Dokus`, `Doku-Serien`, `Anime`).
     - Für ein Outbox-Element unter `<outbox_dir>/<cat_sub>/<rest_rel_path>` wird der Zielpfad für jedes aktivierte NAS-Target (`enabled != False` und `type == "nas" or id == "nas"`) über `resolve_target_destination(target, "/" + cat_sub, media_type)` (`gui/core/transfers.py:1017`) + `<rest_rel_path>` bestimmt (berücksichtigt `cat["targets"][t_id]` vor `cat["nas_sub"]` sowie verschachtelte Wurzeln!). Liegt eine Datei direkt außerhalb einer bekannten Kategorie in `outbox_dir`, ist der Fallback `<target.root_path>/<rel_f>`.
     - Ob eine Kategorie eine Serien-Kategorie ist, entscheidet `get_category_media_type(cat) == "series"` (`gui/core/helpers.py:722`, deckt `"Serien"`, `"Doku-Serien"`, `"Anime"` ab!) — zusätzlich gilt jeder Projektordner, der `tvshow.nfo` oder direkte Unterordner mit `is_season_folder_name(d)` (`gui/core/helpers.py:148`: `Staffel 1`, `Season 1`, `S01`, `Specials`) enthält, als Serie.
  3. **Präzise Datei-Klassifikation & Live-NAS-Soll-Ist-Regel (ohne macOS-`._*`-Fehlalarme & ohne Artwork-Falsch-Negative):**
     - **Ignorierte OS-/System-Artefakte (`_IGNORABLE_OS_Entries`):** `.DS_Store`, `Thumbs.db`, `desktop.ini`, AppleDouble-Dateien `._*` sowie NAS-Systemordner `@eaDir`, `.@__thumb`, `.medienwerkzeug-trash` verlangen **keine** Gegenexistenz auf dem NAS und blockieren niemals die Sync-Freigabe; liegen sie in einem synchronisierten Projektordner in der Outbox, wandern sie beim Aufräumen des Projekts sauber mit in die Quarantäne.
     - **Echte Temp-/Teildateien (`_is_temp_or_partial_file`):** `.mwtmp`, `.mwtmp.mkv` (bzw. `".mwtmp." in lower`), `.part`, `.tmp`, `_neu.mkv` sowie rsync-Tempdateien nach dem Muster `^\.(?!_).+\.[A-Za-z0-9]{6}$` (schließt `._*` und `.DS_Store` explizit aus!). Liegt eine solche Datei im Outbox- oder NAS-Zielordner, oder hat ein Hauptvideo `0` Bytes, gilt die Einheit als `status = "incomplete"`, `preselected = False`.
     - **Hauptvideos (`GROUP_VIDEO_EXTENSIONS`):** Für jedes Hauptvideo muss am aufgelösten NAS-Zielpfad eine reguläre Datei (`not islink`) mit `outbox_size > 0`, **`nas_size == outbox_size`** und **`abs(nas_mtime - outbox_mtime) <= 2.0`** existieren.
     - **Reguläre Nicht-Video-Begleitdateien (`.nfo`, Poster/Fanart/Thumb/Logo/Banner, `.srt`/`.vtt`/`.ass`/`.ssa`/`.sub`/`.idx`):**
       - Für Film-Ordner und Staffel-/Episoden-Ordner muss jede reguläre Begleitdatei am NAS-Zielpfad mit **`nas_size > 0`** existieren (bewusst `nas_size > 0` statt `nas_size == outbox_size`, da bestehende kuratierte Artworks/NFOs auf dem NAS nicht überschrieben bzw. per `mw_data` ergänzt werden!).
       - Für **`show_metadata`** auf Serien-Wurzelebene (`<cat_sub>/<Show>/`): Da `show_metadata_nas_transfer` (`processor.py:198–200`) gezielt `_get_series_meta_files(settings)` aufs NAS überträgt (während `processor.py:2313` evtl. sonstige Restdateien auf Show-Ebene ablegt), prüft `show_metadata` für bekannte Serien-Metadateien (`tvshow.nfo`, `poster.*`, `fanart.*`, `folder.*`, `backdrop.*`, `logo.*`, `clearlogo.*`, `banner.*`), ob auf dem NAS-Serienordner `tvshow.nfo` (`nas_size > 0`) bzw. das entsprechende Artwork existiert; liegen unbekannte Zusatzdateien auf Show-Ebene, die nicht auf dem NAS existieren, bleibt `show_metadata` auf `"local_only"` (`preselected = False`). Gemäß **F5** wird `show_metadata` nur vorausgewählt, wenn alle vorhandenen Staffeln der Serie `"synced"` sind und die Serie nicht `locked` ist.
  4. **Verbindliches JSON-Response-Schema von `GET|POST /api/paths/preview_clean` (und `/api/paths-preview-clean`):**
     - Werden weder `inbox` noch `output` im JSON-Body oder Query-String übergeben, gilt standardmäßig **`scan_inbox = True` und `scan_output = True`** (übergibt ein Aufrufer explizit `inbox`/`output`, z. B. `{"inbox": True, "output": False}`, wird dies respektiert).
     - Antwortstruktur (HTTP `200`):
       ```json
       {
         "nas_state": "connected | offline | unconfigured",
         "nas_message": "optionaler Klartexthinweis",
         "cloud_targets_active": ["pcloud"],
         "inbox_files": [{"rel_path": "...", "size_bytes": 123}],
         "output_files": [{"rel_path": "...", "size_bytes": 456}],
         "outbox_projects": [
           {
             "project_id": "outbox:Filme/Inception (2010)",
             "kind": "movie | series | loose_file",
             "category": "Filme",
             "title": "Inception (2010)",
             "rel_path": "Filme/Inception (2010)",
             "size_bytes": 4500000000,
             "status": "synced | nas_only_cloud_unverified | local_only | incomplete | in_progress | unverified_offline | junk",
             "locked": false,
             "preselected": true,
             "files": [{"rel_path": "Filme/Inception (2010)/Inception (2010).mkv", "display_name": "Inception (2010).mkv", "size_bytes": 4499000000, "is_video": true, "preselected": true}],
             "seasons": [
               {
                 "season_id": "outbox:Serien/Dark (2017)/Staffel 1",
                 "title": "Staffel 1",
                 "rel_path": "Serien/Dark (2017)/Staffel 1",
                 "episode_count": 10,
                 "size_bytes": 12000000000,
                 "status": "synced",
                 "locked": false,
                 "preselected": true,
                 "files": [{"rel_path": "...", "display_name": "...", "size_bytes": 1200000000, "is_video": true, "preselected": true}]
               }
             ],
             "show_metadata": {
               "size_bytes": 850000,
               "status": "synced",
               "locked": false,
               "preselected": true,
               "files": [{"rel_path": "Serien/Dark (2017)/tvshow.nfo", "display_name": "tvshow.nfo", "size_bytes": 4200, "is_video": false, "preselected": true}]
             }
           }
         ],
         "inbox_projects": [
           {
             "project_id": "inbox:SampleRest",
             "kind": "inbox_folder | loose_file",
             "group": "synced_original | junk | unprocessed | in_progress",
             "title": "SampleRest",
             "rel_path": "SampleRest",
             "size_bytes": 52000000,
             "status": "junk | synced_inbox_original | unprocessed | in_progress",
             "locked": false,
             "preselected": true,
             "files": [{"rel_path": "SampleRest/sample.mkv", "display_name": "sample.mkv", "size_bytes": 52000000, "is_video": true, "preselected": true}]
           }
         ],
         "summary": {
           "preselected_projects": 3,
           "preselected_files": 14,
           "preselected_bytes": 16552850000,
           "outbox_preselected_projects": 2,
           "inbox_preselected_projects": 1
         }
       }
       ```

### ADR 3 — Natives `<dialog id="paths-clean-dialog">`, Listener-/Mock-DOM-Sicherheit & 5-Theme-Kontrast (`gui/static/index.html`, `gui/static/app.js`, `gui/static/style.css`)
- **Entscheidung:**
  - **Saubere Ablösung der Alt-DOM-IDs & Listener in `gui/static/app.js:6377–6398`:**
    - Das alte `#paths-clean-modal-overlay` (`index.html:2163–2230`) entfällt zugunsten von `<dialog id="paths-clean-dialog" class="mw-clean-dialog" aria-labelledby="paths-clean-title">`.
    - **Kritisch:** In `initEventListeners()` (`gui/static/app.js:6377–6398`) müssen **alle** ungeschützten `document.getElementById("btn-paths-clean-...").addEventListener(...)`-Aufrufe des entfernten Phase-1-Modals restlos durch `?.addEventListener`-gebundene Handler auf die neuen Dialog-IDs ersetzt werden, damit im echten Browser kein `TypeError` die nachfolgenden Tool-Button-Listener ab Zeile 6400 abbricht!
  - **Defensive `<dialog>`-Steuerung für Browser & `node:test`-Mock-DOMs:**
    - Öffnen: `if (typeof dialog.showModal === "function") { if (!dialog.open) dialog.showModal(); } else { dialog.open = true; dialog.setAttribute?.("open", ""); }` (und Initial-Scan `runPathsCleanScan()` wird direkt beim Öffnen gestartet; `openPathsCleanModal(selectInbox, selectOutput)` setzt den aktiven Quell-Tab `"all"` / `"output"` / `"inbox"` entsprechend).
    - Schließen: `if (typeof dialog.close === "function") { if (dialog.open) dialog.close(); } else { dialog.open = false; dialog.removeAttribute?.("open"); }`.
    - CSS: `dialog.mw-clean-dialog` setzt `display` **nur** auf `dialog.mw-clean-dialog[open]` (`display: flex; flex-direction: column;`), ergänzt `dialog:modal { overscroll-behavior: contain; } dialog::backdrop { overflow: hidden; overscroll-behavior: contain; }`.
  - **Struktur, F4-Zweistufen-Bestätigung & 5-Theme-Kontrast:**
    - Dauerhaft sichtbare Versicherungs-Leiste oben, Quell-Tabs (`#paths-clean-tab-all`, `#paths-clean-tab-outbox`, `#paths-clean-tab-inbox`, erster Tab trägt `autofocus`), Button `#btn-paths-clean-rescan` (`Neu prüfen`), Schnellwahl (`#btn-paths-clean-select-synced` `Nur Synchronisierte`, `#btn-paths-clean-select-junk` `Nur Junk`, `#btn-paths-clean-select-none` `Keine`).
    - Projekte & Serien-Staffeln als `<details>`/`<summary>` (Chevron links, kein Heading-Tag in `<summary>`, `createElement`/`textContent` ohne unescapte `innerHTML`-Konkatenation).
    - **Zweistufen-Schutz gemäß F4:** Sind ausschließlich sichere Einträge (`synced`, `junk`, `synced_inbox_original`) ausgewählt, sendet Klick auf `#btn-paths-clean-execute` sofort `{ inbox_files, output_files, require_synced: true }`. Sobald mindestens eine Datei aus einem unbestätigten Eintrag (`unprocessed`, `local_only`, `incomplete`, `nas_only_cloud_unverified`, `unverified_offline`) angehakt ist, zeigt der Footer die gelbe Inline-Warnung und fordert beim Klick auf `#btn-paths-clean-execute` eine explizite Inline-Bestätigung (`#paths-clean-unverified-confirm`: `[Trotzdem in Quarantäne verschieben]` -> sendet `require_synced: false`, `[Abbrechen]`).
    - **`.btn-warning` über alle 5 Themes ohne `in oklch` (`homepage_library_e2.test.js:552`):**
      - In dunklen Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`): dunkler oder kräftig abgedunkelter Amber-Ton mit klarem Kontrast ≥ 4,5:1 (z. B. `background: #b45309; color: #ffffff; border: 1px solid #d97706;` bzw. dunkle Schrift `#111827` auf `#f59e0b`).
      - In `body.theme-superfood-light`: explizite Regel mit garantiertem WCAG-AA-Kontrast ≥ 4,5:1 (z. B. `background: #b45309; color: #ffffff;`, Kontrast `5,02:1`), und in der gesamten `style.css` **niemals** `in oklch` verwenden!

### ADR 4 — Kollisionsfreies Video-Pfad-Ledger `data/sync_ledger.json` & In-Place-Inbox-Originale (`gui/core/persistence.py`, `gui/core/cleanup.py`, `gui/workers/processor.py` in Etappe `E2`)
- **Entscheidung:**
  1. **Persistenz-Helfer (`gui/core/persistence.py`):**
     - `sync_ledger_lock = threading.Lock()` und `get_sync_ledger_file_path() -> os.path.join(get_data_dir_path(), "sync_ledger.json")`, gelesen/geschrieben atomar über `read_json_file` / `update_json_file`.
  2. **`outbox_transfers` — kollisionsfrei pro relativem Videopfad ab `outbox_dir` (gedeckelt auf `3.000` Video-Einträge per FIFO `updated_at`):**
     - Key = POSIX-normalisierter Pfad einer Videodatei (`GROUP_VIDEO_EXTENSIONS`) relativ zu `realpath(outbox_dir)`, z. B. `"Filme/Inception (2010)/Inception (2010).mkv"` oder `"Serien/Dark (2017)/Staffel 1/Dark - S01E01/Dark - S01E01.mkv"`.
     - Wert = `{ "size_bytes": <int>, "targets": { "<target_id>": <timestamp_float> }, "updated_at": <float> }`.
     - **Additive Hilfsfunktion `record_outbox_target_sync(outbox_subtree_path, target_id, settings=None)`:**
       - Prüft vorab: **(a)** `target` existiert in `settings["storage_targets"]` und **`target.get("enabled", True) is not False`** (verhindert falsche Einträge, da `copy_to_cloud_target` in `transfers.py:1149` bei deaktiviertem Target `True` zurückgibt!), **(b)** `realpath(outbox_subtree_path)` liegt innerhalb von `realpath(outbox_dir)` und existiert noch auf Platte.
       - Scannt alle regulären Hauptvideos (`GROUP_VIDEO_EXTENSIONS`, `st_size > 0`) unterhalb von `outbox_subtree_path` (Einzeldatei, Episodenordner, Filmordner oder gesamter Serienordner bei `cloud_transfer`!) und trägt für jedes gefundene Video `targets[target_id] = time.time()` ein (ändert sich `size_bytes` gegenüber einem älteren Eintrag, wird `targets` auf `{target_id: now}` zurückgesetzt!).
       - Aufrufstellen in `processor.py` (jeweils fehlertolerant in `try/except Exception` gekapselt):
         - `_handle_transfer_task`: bei `nas_transfer` (`Z. 133`, `dest_dir_outbox`), `movie_nas_transfer` (`Z. 169`, `dest_movie_dir_outbox`), `pcloud_transfer`/`cloud_transfer` (`Z. 281`, `dest_show_dir_outbox`) und `movie_pcloud_transfer`/`movie_cloud_transfer` (`Z. 281`, `dest_movie_dir_outbox`) — funktioniert damit auch nahtlos bei Step-Retry (`#95`), wenn Lauf 1 `nas` erledigte und Lauf 2 `pcloud` nachholt!
         - `tool_manual_sync` (`Z. 3709` & `Z. 3739` bei `success == True`, vor dem optionalen `delete_original`-Block, bzw. übersprungen wenn `delete_original and all_success` den Quellordner direkt löscht) und `tool_pcloud_sync` (`Z. 3770` bei `success == True` und `not delete_original`, sofern `current_dir` innerhalb von `outbox_dir` liegt).
  3. **`inbox_originals` — exakte Erfassung in-place umbenannter Nicht-`.mkv`-Originale & loser Root-Dateien (gedeckelt auf `1.000` Einträge):**
     - **Reales Verhalten in `processor.py` & `media.py`:** Vor H.265-Konvertierung benennt `processor.py` (`Z. 1395, 1845` für TV; `Z. 2768` für Film) die Quelldatei in-place zu `target_filepath` um. Bei `.mkv`-Quellen ersetzt `execute_video_conversion` (`media.py:449–451`) `final_filepath` (verschiebt das alte `.mkv` in Quarantäne) und schiebt das konvertierte `.mkv` in die Outbox; bei Nicht-`.mkv`-Quellen (`.mp4`, `.avi`, `.ts`, `.mov`, `.m4v`, `.wmv`, `.webm`, `.m2ts`) mit `convert=True` und `delete_original=False` bleibt `target_filepath` als Originalkopie in `inbox_root` (entweder in `<inbox_root>/<Projekt>/<target_filename>` oder direkt als lose Datei `<inbox_root>/<target_filename>` bei `is_single_file == True`) erhalten!
     - Während der Verarbeitung merkt sich `process_worker` für jede konvertierte Datei mit `delete_original=False`, deren `target_filepath` nach dem Outbox-Move noch als reguläre Datei innerhalb von `realpath(inbox_root)` existiert, das Paar `(retained_inbox_abs_path, outbox_video_abs_path)`.
     - Am Ende von `process_worker` (vor `_finalize_job`), sofern `not transfer_errors`, mindestens 1 Ziel aktiv war (`active_targets = active_nas_targets + active_cloud_targets`) und für **jedes** `t_id in active_targets` in `get_job(task_id)["pipeline"][t_id]["status"] == "done"` gilt, schreibt `record_retained_inbox_original(...)` in `inbox_originals[inbox_rel_video_path]`:
       `{ "source_size_bytes": st.st_size, "source_mtime_ns": st.st_mtime_ns, "outbox_rel_video_path": outbox_rel, "cat_sub": rel_sub.strip("/"), "media_type": media_type, "targets_completed": list(active_targets), "updated_at": now }`.
     - Beim Scan in `scan_inbox_projects` gilt eine lose Inbox-Datei bzw. ein Inbox-Ordner genau dann als `"synced_inbox_original"` (`preselected: True`), wenn alle darin enthaltenen Nicht-Sample-Hauptvideos einen passenden `inbox_originals`-Eintrag mit unveränderter `(source_size_bytes, source_mtime_ns)` besitzen, alle aktuell aktivierten `storage_targets` in `targets_completed` enthalten sind **und** für alle aktivierten NAS-Ziele das über `resolve_target_destination` aufgelöste Zielvideo live auf dem NAS existiert (`st_size > 0`)!

### ADR 5 — `GET /api/cleanup/suggest`, zentrale Cache-Invalidierung & testvertragssichere Startseiten-Einbindung (Etappe `E2`)
- **Entscheidung:**
  - **Backend (`GET /api/cleanup/suggest`):**
    - 15-Minuten-TTL-Snapshot im RAM (`_SUGGEST_TTL_S = 900.0` s) mit Single-Flight-Lock und `_cleanup_suggest_generation`.
    - **Zentrale Invalidierung:** `invalidate_inbox_cache()` in `gui/api/project_api.py:1545` ruft direkt `invalidate_cleanup_suggest_cache()` mit auf (deckt damit automatisch `delete-project`, `clean-project`, `merge-projects`, `paths/clean`, `split-project-file`, `streamfab-import` und `job_queue_worker` ab!), ergänzt um `handle_api_settings` (`POST` in `gui/api/system_api.py`) und `process_worker` (`finally:`).
    - **Live-Claim-Filterung bei jedem Lesezugriff:** `get_cleanup_suggestion(force=False)` filtert den gecachten Projekt-Snapshot vor Berechnung der Zähler (`project_count`, `file_count`, `reclaimable_bytes`) live im RAM gegen `get_claimed_cleanup_scopes()`, sodass neu eingereihte oder gestartete Jobs sofort herausfallen, ohne `queue_api.py` anzufassen!
  - **Frontend (`#cleanup-suggestion-banner` in `gui/static/index.html` & `gui/static/app.js` — strikte Einhaltung bestehender Testverträge):**
    1. `#cleanup-suggestion-banner` trägt die Klasse `cleanup-suggestion-banner` — **niemals** die Klasse `card` (`tests/frontend/homepage_library_e2.test.js:546` verbietet verschachtelte `.card` in `#view-empty`!).
    2. Beim App-Start in `gui/static/app.js:568–575` (`loadSettings().then(...)`) steht `refreshCleanupSuggestion();` **zwingend hinter `loadHomeLibrarySummary();`**, damit der 320-Zeichen-Slice-Check in `tests/frontend/homepage_library_e2.test.js:560–561` unverändert grün bleibt!
    3. Im `justFinishedQueue`-Zweig (`gui/static/app.js:9720–9733`) wird `refreshCleanupSuggestion({ force: true })` **direkt als Promise in `refreshTasks` ohne `setTimeout`** eingereiht (`job_queue_worker` markiert `done` ohnehin erst nach `transfer_thread.join()` + Ledger-Schreibung; verhindert offene Timer-Handles in `tests/frontend/remove_jokes_and_quotes.test.js:113`!).
    4. Klick auf `#btn-inbox-refresh` ruft `refreshCleanupSuggestion({ force: true, clearSnooze: true })` auf; in `tests/frontend/inbox_loading_state.test.js:249` (in `E2 Erlaubte Dateien` enthalten!) wird die URL-Prüfung sauber um `/api/cleanup/suggest?force=1` ergänzt bzw. auf `/api/inbox/analyze`-Calls gefiltert.

---

## Etappen

### E1 — Sicherheitshärtung, Live-NAS-Sync-Abgleich & projektbezogener Aufräum-Dialog (roadmap#107)
- Ziel: Kritische Symlink-/Confinement- und Outbox-/Inbox-Jobsperr-Lücken schließen, Outbox-Projekte live über `resolve_target_destination` gegen das NAS prüfen (mit ehrlichem Cloud-Vorbehalt gemäß F2 und Serien-Hauptdateien-Regel gemäß F5) und das alte Aufräum-Modal durch ein barrierefreies natives `<dialog>` mit `<details>`-Projektbaum über alle 5 Themes ersetzen.
- Akzeptanzkriterien: E1-AK1, E1-AK2, E1-AK3, E1-AK4, E1-AK5, E1-AK6, E1-AK7, E1-AK8
- Erlaubte Dateien: `gui/core/cleanup.py`, `gui/core/jobs.py`, `gui/core/trash.py`, `gui/api/project_api.py`, `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/style.css`, `tests/test_cleanup_projects_e1.py`, `tests/test_trash.py`, `tests/frontend/cleanup_dialog_e1.test.js`, `API.md`, `ROADMAP.md`
- Diff-Schätzung: ~55–70 KB über 13 Dateien (1 neues Backend-Modul `gui/core/cleanup.py`, 2 fokussierte neue Testsuiten ≤ 25 KB je Datei; unter dem 80-KB-Richtwert).
- Abbruchkriterium: Falls bestehende Queue-, Trash- oder Pfad-Tests Regressionen zeigen oder das Diff-Budget von 80 KB überschritten wird.

### E2 — Persistentes Sync-Ledger für Cloud/Inbox-Originale & proaktiver Startseiten-Vorschlag (roadmap#107)
- Ziel: Kollisionsfreies Video-Pfad-Ledger `data/sync_ledger.json` auf den echten Transfer-Erfolgspfaden für Cloud (`pCloud`) und in-place umbenannte Nicht-`.mkv`-Inbox-Originale ergänzen, `GET /api/cleanup/suggest` mit zentraler Invalidierung + Live-Claim-Filter bereitstellen und das ruhige Vorschlags-Banner `#cleanup-suggestion-banner` mit 24-h-Snooze in `Deine Projekte` integrieren.
- Akzeptanzkriterien: E2-AK1, E2-AK2, E2-AK3, E2-AK4, E2-AK5, E2-AK6
- Erlaubte Dateien: `gui/core/cleanup.py`, `gui/core/persistence.py`, `gui/workers/processor.py`, `gui/api/project_api.py`, `gui/api/system_api.py`, `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/film_wizard.js`, `gui/static/style.css`, `tests/test_cleanup_suggest_ledger_e2.py`, `tests/frontend/inbox_loading_state.test.js`, `tests/frontend/cleanup_suggest_banner_e2.test.js`, `API.md`, `ROADMAP.md`
- Diff-Schätzung: ~45–60 KB über 14 Dateien (unter dem 80-KB-Richtwert).
- Abbruchkriterium: Falls Ledger-Schreibzugriffe in `processor.py` mit parallelen Transfer-Threads oder Step-Retry (`#95`) kollidieren oder bestehende Startseiten-/Inbox-Tests brechen.

---

## Container-Testkommandos für Gate A2 (`--test-cmd`, ohne `pytest`!)

- **Wichtig für beide Etappen:** Im gepinnten Gate-A2-Worker-Container (Linux) ist `pytest` nicht installiert, und `python3 -m unittest` lädt `tests/conftest.py` nicht! Sowohl `tests/test_cleanup_projects_e1.py` als auch `tests/test_cleanup_suggest_ledger_e2.py` müssen als reine `unittest.TestCase`-Suiten **ohne `import pytest`** geschrieben werden. **Kein globales `MW_RUNTIME=docker` auf der `--test-cmd`-Zeile setzen** (das würde `tests/test_utils.py:2602` auf `/tmp` über `trash.py:118` `mount_point == "/"` brechen); Docker-Modus nur lokal pro Test via `patch.dict(os.environ, {"MW_RUNTIME": "docker"})` + `patch("gui.core.trash._get_mount_point", return_value=...)` aktivieren und in `setUp()`/`tearDown()` `clear_cleanup_caches()` aufrufen.
- **E1 `--test-cmd` (`--worker-model standard`):**
  `FLASK_SECRET_KEY=test-secret python3 -m unittest tests/test_cleanup_projects_e1.py tests/test_utils.py tests/test_inbox_analyze_cache.py tests/test_inbox_split_project.py tests/test_roadmap_95_queue_control.py && npm run test:frontend`
- **E2 `--test-cmd` (`--worker-model standard`):**
  `FLASK_SECRET_KEY=test-secret python3 -m unittest tests/test_cleanup_projects_e1.py tests/test_cleanup_suggest_ledger_e2.py tests/test_inbox_analyze_cache.py tests/test_roadmap_95_queue_control.py tests/test_movie_processing_fixes.py && npm run test:frontend`

---

## 4. Bewusst verworfen (Scope-Eingrenzung)

- **Stilles automatisches Hintergrund-Löschen ohne Nutzerbestätigung:** Bewusst verworfen (Kontrollverlust & Datenverlust-Risiko; Vorschlag führt immer in den expliziten Prüfdialog Richtung Quarantäne).
- **Hintergrund-SHA256-Prüfsummenläufe oder zusätzlicher „Per Prüfsumme verifizieren“-Button im Dialog (Entscheidung Alex F6):** Bewusst verworfen — `os.stat` (`st_size > 0` + Video-`mtime` ±2 s + Teildatei-Ausschluss) ist schnell, belastet SMB/HDDs nicht und hält den Dialog ruhig; das theoretische Restrisiko zufällig byte- und zeitgleicher unterschiedlicher Schnittfassungen ist akzeptiert und dokumentiert.
- **Live-`rclone check` / `rclone lsf` gegen Cloud-Remotes beim Öffnen des Dialogs oder beim App-Start:** Bewusst verworfen (Netzwerk-Latenz, OAuth-/Rate-Limit-Fehleranfälligkeit; stattdessen lokales `sync_ledger.json` in E2).
- **Quarantäne-Onboarding-Schritt & Quarantäne-Wiederherstellen-Browser:** Bleibt eigenständig in `ROADMAP #45` (in `#107` werden aus `#45` gezielt die Sicherheits-, Confinement- und Job-Sperr-Anforderungen übernommen).
- **Zeitbasierte Bibliotheks-Löschregeln à la Maintainerr/Janitorr („ungesehen nach 90 Tagen löschen“):** Gehört nicht zur Inbox/Outbox-Staging-Bereinigung.

---

## 5. Quellen, Referenzen & Lizenzen

- **Referenzen / Inspirationsquellen (reine UX-/Architektur-Patterns aus `marktrecherche.md`, kein Code-/Asset-Transfer):**
  - *Immich* (AGPLv3, reine UX-Referenz): Drei-Stufen-Vertrauensformel (*Verifikation -> Status-Trennung -> Reversibilität*) und dauerhaft sichtbare Versicherungs-Zeile.
  - *Google Photos Storage Manager* (reine UX-Referenz / Negativbeispiel gegen Verwechslung): Unmissverständliche Trennung *„Nur lokale Arbeitskopien in Quarantäne — NAS- & Cloud-Bestand bleiben unberührt“*.
  - *Maintainerr / Janitorr / Cleanuparr* (MIT, reine UX-Referenz): Projekt- statt Einzeldatei-Vorschau und Schutz aktiver Queue-Jobs.
  - *Modern Web Guidance* (`dialog`, `accordion`, `content-first-noise-reduction`): Natives `<dialog>` mit `showModal()`, `overscroll-behavior: contain` und sicherem Initialfokus; natives `<details>`/`<summary>` ohne Headings in `<summary>`; nicht-blockierendes Inline-Banner statt Start-Popup.
- **Third-Party-Code / Bibliotheken (inkl. Lizenz):** Keine neuen Abhängigkeiten — ausschließlich Python-Standardbibliothek, bestehendes Vanilla-JS und vorhandener Projektkern (`persistence.py`, `jobs.py`, `trash.py`).
- **Assets / Icons / Fonts / Screenshots / Designs:** Ausschließlich bereits im Projekt vorhandene inline Lucide-SVGs (ISC/MIT) und bestehende CSS-Design-Tokens (`gui/static/style.css`); keine Dritt-Screenshots im Repository.
- **Lizenzstatus / offene Freigaben:** Vollständig lizenzsauber, keine Klasse-B-Bibliotheksfreigabe nötig.
