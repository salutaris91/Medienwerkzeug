# Unabhängiges Code-Review (`ROADMAP #107b` — Leere Ordnerhüllen & Kategorie-Schutz)

- **Reviewer:** Interner Plan- & Security-Reviewer (`40b4a1fe-4a8b-41af-8f3d-efdf81122c92`)
- **Datum:** 2026-12-04
- **Geprüfter Stand:** `7d2e0f9..863e32c` (`feat/cleanup-empty-dirs-107b`)
- **Freigabe für Schnellweg (Option 2):** `Alex: „Option 2“`

---

### Unabhängiges Code-Review (Alleinige Review-Instanz vor PR): `feat/cleanup-empty-dirs-107b` (`7d2e0f9..863e32c`)

Vollständige zeilenweise Prüfung aller 9 geänderten Dateien (`+514 / -57 Zeilen` über Commits `3c0dbee` und `863e32c`) im Worktree `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-cleanup-empty-dirs-107b` gegen `main` (`7d2e0f9`), die Aufgabenspezifikation `empty-dirs-107b-task.md`, `STAND.md` und die globalen Hausregeln (`03-review-modus.md`).

Es wurden **keine funktionalen Fehler, Sicherheitslücken oder Spezifikationsabweichungen** gefunden.

---

### 1. Fachliche & technische Korrektheit (`empty_dir` / `Leerer Ordner (Rest)`)

- **Sichere rekursive Leer-/OS-Hüllen-Prüfung (`gui/core/cleanup.py:92–140`):**
  - `_inspect_empty_or_os_only_dir(abs_dir)` (`cleanup.py:92–129`) traversiert mit `os.walk(abs_dir, followlinks=False, onerror=_on_walk_error)` Fail-Closed: Nicht existente Pfade, Wurzel-/Unterordner-/Datei-Symlinks (`os.path.islink`), Nicht-Regulärdateien (`not os.path.isfile`), jede Datei außerhalb von `is_ignorable_os_file` (`.ds_store`, `thumbs.db`, `desktop.ini`, `._*`) sowie jeder `OSError` führen sofort zu `(False, 0)`. Reine OS-Metadateien summieren ihre `st_size` exakt in `total_os_bytes`; `_make_empty_dir_file_entry` (`cleanup.py:132–140`) erzeugt den synthetischen Ordner-Eintrag (`display_name: "Leere Ordnerhülle"`, `is_video: False`, `is_dir: True`).
- **Alle vier Projekt-/Ordner-Varianten konsistent abgedeckt (`gui/core/cleanup.py:838–961, 995–1013`):**
  - *Outbox-Film/Doku (`cleanup.py:838–858`):* Leere bzw. reine OS-Ordnerhüllen (inkl. leerer Unterordner) erhalten `status = "in_progress" if locked else "empty_dir"`, `preselected = not locked`, `files = [_make_empty_dir_file_entry(...)]` — auch bei `nas_state != "connected"`.
  - *Outbox-Serienstaffel (`cleanup.py:884–900`):* Leere Staffelordner wie `Serien/Dragon Ball (1986)/Staffel 1` (auch mit leeren Episoden-Unterordnern oder `.DS_Store`) erhalten `status = "in_progress" if s_lck else "empty_dir"`, `preselected = not s_lck` und ihren Staffelpfad als wählbaren Eintrag.
  - *Staffellose leere Serienordner (`cleanup.py:913–932`):* `Outbox/Serien/Leere Serie` liefert `kind: "series"`, `seasons: []`, `show_metadata: None` und `files: [_make_empty_dir_file_entry(proj_rel, os_bytes, pre)]` — durchgängig abgestimmt mit `_iterCleanUnits` (`gui/static/app.js:5216–5222`) und `_renderCleanProjectNode` (`app.js:5383–5416`).
  - *Inbox-Ordner (`cleanup.py:995–1013`):* Sowohl komplett leere (`0` Dateien) als auch reine OS-Metadatei-Unterordner in `inbox_dir` erhalten `status = "in_progress" if locked else "empty_dir"`, `group = "in_progress" if locked else "junk"`, `preselected = not locked`.
- **F5-Invariante & Serien-Gesamtstatus (`gui/core/cleanup.py:936–958`):**
  - `all_seasons_synced` (`cleanup.py:936, 938`) prüft unverändert strikt `s["status"] == "synced" and not s["locked"]`. Existiert neben einer synchronisierten `Staffel 1` eine `"empty_dir"`-`Staffel 2`, ist `Staffel 2` vorausgewählt, während `tvshow.nfo` (`show_metadata`) gemäß F5 nicht vorausgewählt wird (`tests/test_cleanup_projects_e1.py:625–631`).
  - `series_st` (`cleanup.py:944–956`) liefert `"empty_dir"` bei ausschließlich leeren Einheiten (auch offline), `"synced"` bei Mischung aus `"synced"` + `"empty_dir"`, und erhält alle F2-/Incomplete-Zweige.
- **Konsistenz über `summary`, `suggest` & `require_synced` (`gui/core/cleanup.py:1060–1080, 1117–1165, 1268–1286`):**
  - `_compute_preview_summary`, `_filter_suggest_snapshot_live` (inkl. Übergabe von `series_folder_name=series_name` in `cleanup.py:1153–1154` für `normalize_series_name()`-Live-Claims auf staffellosen Serienordnern!) und `extract_verified_safe_rel_paths` behandeln Film-, Staffel-, staffellose Serien- und Inbox-`empty_dir`-Einträge deckungsgleich.
- **Frontend-Interaktion, `Nur Junk` & `local_only`-Zweistufen-Schutz (`gui/static/app.js:5130–5537`):**
  - `PATHS_CLEAN_SAFE_STATUSES` enthält `"empty_dir"` (`app.js:5130`), `PATHS_CLEAN_STATUS_META.empty_dir` rendert `["Leerer Ordner (Rest)", "neutral"]` (`app.js:5140`), `selectPathsCleanPreset("junk")` wählt `junk` + `empty_dir` (`"synced"` wählt weiterhin ausschließlich `synced` + `synced_inbox_original`, `app.js:5254–5255`), und `executePathsClean` zeigt bei reinen Ordner-Bereinigungen (`fc === 0 && dc > 0`) sauber `"1 leerer Ordner wurde ..."` bzw. `"${dc} leere Ordner wurden in die Quarantäne verschoben."` (`app.js:5534–5537`).
  - Ungesperrte `local_only`-Projekte/Staffeln behalten auf allen Ebenen aktive Checkboxen und lösen beim manuellen Anhaken zuverlässig die gelbe `.btn-warning`-Warnung samt zweistufiger Bestätigung (`require_synced: false`) aus (`tests/frontend/cleanup_dialog_e1.test.js:688–716`).

---

### 2. Sicherheit, Confinement, TOCTOU & Kategorie-Schutz

- **Doppelter Kategorie-Stammordner-Schutz (Phase A + Phase C):**
  - `_scan_outbox_projects` (`cleanup.py:817–818`) steigt in `_is_category_or_strict_prefix(e_rel, cats)` (case-insensitiv über konfigurierte `sync_categories` inkl. mehrteiliger Pfade wie `Dokus/Einzelne Dokus` und deren Präfix `Dokus` sowie Standard-Kategorien `Filme`, `Dokus`, `Serien`, `Doku-Serien`, `Anime`) nur ab, ohne sie je als Projekt auszugeben.
  - In `execute_paths_clean_request` lehnt Phase A (`cleanup.py:1386–1389`) jede direkte Übergabe eines Kategorie-Stammordners oder strikten Präfixes in `output_files` nebenwirkungsfrei mit HTTP `400` (`"Kategorie-Stammordner darf nicht bereinigt werden: output/{raw_f}"`) ab.
  - In Phase C schützt `cleanup_empty_dirs_safe(..., is_protected_dir_fn=out_protected_fn)` (`cleanup.py:1342–1343, 1449–1478`) sämtliche Kategorie-Stammordner dauerhaft vor dem Abräumen, während leere Projekt-Elternordner wie `Outbox/Serien/Dragon Ball (1986)` nach dem Verschieben von `Staffel 1` sauber in die Quarantäne nachrücken (`tests/test_cleanup_projects_e1.py:806–857`).
- **Phase-B-TOCTOU-Härtung für Verzeichnisse (`gui/core/cleanup.py:1414–1433`):**
  - Unmittelbar vor `send_to_trash_fn(path_f, force=False)` prüft Phase B erneut aktive Job-Claims (`1414` -> `409`), `validate_clean_rel_path` inkl. segmentweiser `os.path.islink`-Prüfung (`1417` -> `400`) und bei Verzeichnissen (`os.path.isdir(path_f) and not os.path.islink(path_f)`, `1421`) frisch `_inspect_empty_or_os_only_dir(path_f)` (`1422–1428` -> `409`).
  - Selbst bei `require_synced=False` kann dadurch **niemals** ein Verzeichnis mit echten Mediendateien als Ordnerpfad in die Quarantäne verschoben werden.
  - Randfall gleichzeitige Übergabe von Kind- und Elternordner (`[".../Staffel 1", ".../Dragon Ball (1986)"]` oder umgekehrt): In Kind->Eltern-Reihenfolge sind beide nacheinander leer und wandern sauber in `deleted_dirs`; in Eltern->Kind-Reihenfolge verschiebt der Eltern-Aufruf den gesamten leeren Baum und der Kind-Pfad wird durch `if exists_fn(path_f):` (`1420`) idempotent übersprungen.

---

### 3. Scope, Cache-Busting, Doku & Huckepack-Prüfung

- **Dateiscope:** Exakt die 8 freigegebenen Aufgabendateien plus `VERLAUF.md` im eigenen Huckepack-Commit `3c0dbee`; keine ungebetenen Nebenänderungen, keine Test-Backdoors, kein `import pytest` in `tests/test_cleanup_projects_e1.py`.
- **Synchrones Cache-Busting `?v=141`:** `gui/static/index.html:9` (`style.css?v=141`), `gui/static/index.html:2217` (`app.js?v=141`), alle 12 relativen `./js/`-Imports in `gui/static/app.js:1–12` und alle 3 relativen Imports in `gui/static/js/film_wizard.js:1–6` stehen synchron auf `?v=141`; `utilities.css?v=1` ist unverändert.
- **Doku:** `API.md:177–178, 197–198` und `ROADMAP.md:2649` dokumentieren `empty_dir`, Kategorie-Schutz (`400`) und Phase-B-Ordner-TOCTOU (`409`) präzise.
- **Byte-genaue Huckepack-Prüfung (`VERLAUF.md` `#107` in Commit `3c0dbee`):**
  - Der in `VERLAUF.md:5–7` eingefügte Block für `ROADMAP #107 / #45` umfasst `3.525` Bytes und stimmt **byte-identisch (`True`)** mit dem Huckepack-Anhang in `/Users/alex/Documents/Medienwerkzeug/STAND.md:14–16` überein.

---

### 4. Eigenständige Verifikation, Hinweise & Restrisiken

- **Eigenständig ausgeführte Tests (alle grün, Worktree & `main` anschließend komplett sauber):**
  - Frontend: `npm --prefix /Users/alex/Documents/Medienwerkzeug/.worktrees/feat-cleanup-empty-dirs-107b run test:frontend` -> `364` Tests grün (`0` Fehler, inkl. neuem `107b`-Test).
  - Backend (im Read-Only-Container `:ro`): `python3 -m unittest tests/test_cleanup_projects_e1.py tests/test_cleanup_suggest_ledger_e2.py tests/test_utils.py tests/test_inbox_analyze_cache.py tests/test_inbox_split_project.py tests/test_roadmap_95_queue_control.py tests/test_movie_processing_fixes.py` (`134` Tests, `0` Fehler, inkl. beider neuer `107b`-Tests und `test_paths_clean_api`) sowie `python3 -m unittest tests/test_auth.py` (`18` Tests, `0` Fehler).
  - Hygiene: `git diff --check main..HEAD` -> `0` Whitespace-Fehler.
- **Nicht-blockierende Hinweise / Restrisiken:**
  - *UI-Hinweistext bei Offline-NAS:* Ist das NAS getrennt (`nas_state != "connected"`) und liegt in der Outbox eine leere Ordnerhülle (`empty_dir`), wird diese gemäß Spezifikation vorausgewählt, während `#paths-clean-status-banner` (`gui/static/app.js:5460`) weiterhin den allgemeinen Hinweis *„automatische Vorauswahl für Outbox-Projekte ist pausiert“* zeigt (rein sprachliche Nuance für echte Medienprojekte, funktional exakt wie gewünscht).
  - *Pflicht-Update-Erinnerung:* Vor Abschluss noch `scripts/refresh_graphify.sh` für die lokalen (nicht versionierten) `graphify-out/`-Artefakte berücksichtigen, sofern für `863e32c` noch nicht gelaufen (`docs/graphify-community-labels.labels` bleibt unverändert valide, da keine Anker-Symbole umbenannt wurden).
  - *Nicht ausgeführte Prüfungen:* Direkter Host-`pytest`-Gesamtlauf entfiel wie in `#107` wegen lokalem `/usr/bin/python3` (`Python 3.9` vs. Projektstandard `Python 3.12+`); Verifikation erfolgte über die isolierten `Python 3.13`-Container-Läufe und wird zusätzlich durch die GitHub-Actions-CI (`Python 3.12`) beim PR abgesichert.

VERDICT: APPROVE
Einwände: Keine (0 offene Einwände).
