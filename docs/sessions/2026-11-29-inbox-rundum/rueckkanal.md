# Rückkanal- & Post-Gate-Review: Smart Inbox Rundum-Verbesserung & Straffziehen (E1–E3)

**Geprüfter Stand:** Worktree `/Users/alex/Documents/Medienwerkzeug/.worktrees/inbox-rundum` (`feat/inbox-rundum`, Bereich `e1b679d..997348a`), abgeglichen gegen `briefing.md`, `full-diff-main-to-head.patch` (7.150 Zeilen), alle Ampel-/Browser-Probe-Nachweise (`AK0`, `E1`, `E2`, `E3`), die echten Produktiv-, Test- und Dokudateien im Worktree sowie `STAND.md`.
**Perspektiven (gemäß ADR-FK-5, intern ausgeführt zur Schonung des OpenCode-Kontingents auf Wunsch von Alex):** Vereinte unabhängige Prüfung aus Sicht `reviewer`, `advocatus` und `produktberater`.

---

## Findings (zuerst, nach Schweregrad sortiert)

### `[kritisch]`
- **Keine.** Weder Datenverlust-, Path-Traversal-, Symlink- noch XSS-Lücken oder gebrochene Akzeptanzkriterien gefunden.

### `[wichtig]` *(nicht datenzerstörend, keine AK-Verletzung, nicht merge-blockierend — für `ROADMAP.md` / optionalen Nachzug erfasst)*

1. **`[wichtig]` [reviewer / advocatus] 2-Sekunden-Optik-Flackern der wechselseitigen Film-/Serien-Checkbox-Sperre (`#92 E6b`) durch `updateProjectProcessingStatus()`:**
   - **Stellen:** `gui/static/app.js:2729–2743` (aufgerufen alle 2 s via `pollQueue()` → `renderQueue()`) im Zusammenspiel mit `syncExclusiveCheckboxLocks()` (`gui/static/app.js:13808–13851`).
   - **Ursache & Wirkung:** `updateProjectProcessingStatus()` setzt für jedes nicht aktiv verarbeitete Projekt (`isProcessing === false`) pauschal `disabled = false` auf `.smart-inbox-cb` und `.smart-inbox-movie-cb`, ohne am Ende `syncExclusiveCheckboxLocks()` aufzurufen. Ist mindestens eine Serien-Checkbox ausgewählt (`selectedInboxProjects.size >= 1`), hebt der 2-s-Queue-Poll das `disabled = true` auf allen Film-Checkboxen optisch auf, bis der 6-s-`loadStatus()`-Poll es wieder setzt (und umgekehrt).
   - **Schadensgrenze:** Funktional bleibt die Sperre dicht — die `change`-Listener (`gui/static/app.js:14939–14941`, `14956–14958`) weisen Klicks sofort ab (`checked = false; return;`), und aktive Queue-Projekte (`isProcessing === true`, `E3-AK1b`) bleiben durchgehend gesperrt. *Fix für Nachzug:* Am Ende von `updateProjectProcessingStatus()` `syncExclusiveCheckboxLocks()` aufrufen und dort `isInboxProjectProcessing(...)` verwenden.

2. **`[wichtig]` [advocatus] Alt-Sammelansicht `Unsortierte Einzeldateien` (`project_name == ""`, ohne `files[]`) wird in Queue-Sperre und Top-Folder-Claim-Prüfung nicht erfasst:**
   - **Stellen:** `gui/core/jobs.py:973–986`, `gui/static/app.js:11402–11410` und `gui/static/app.js:2610–2615`.
   - **Ursache & Wirkung:** Startet ein Nutzer über den Sidebar-Eintrag `Unsortierte Einzeldateien` (`data-project=""`) einen Alt-Sammelauftrag ohne `files[]`, ignoriert `renderQueue` leere `project_name`-Werte (`if (p !== "")`, nötig da Gruppen-Jobs `project_name: ""` mit `files[]` tragen), und `_collect_claimed_inbox_top_folders_locked` prüft `proj.strip()`.
   - **Schadensgrenze:** Alle über die Smart Inbox gestarteten Einzeldatei-, Ordner-, Filmreihen- und `files[]`-Aufträge sind vollständig geschützt; außerdem verhindert der Datei-Inhalts-Scan in `_finalize_job` (`gui/workers/processor.py:492–550`) unabhängig vom Job-Claim jede Quarantäne eines Ordners mit verbleibendem Nicht-Sample-Video.

### `[kosmetisch]`

3. **`[kosmetisch]` [reviewer] Ungenutztes `throwOnHttpError`-Fehlerdetail-Plumbing zwischen `welcome.js` und `app.js`:** `_callFetchSmartInbox()` (`gui/static/app.js:13022`) übergibt `throwOnHttpError: true` nicht, sodass HTTP-500-Antworten stets den generischen Fehlertext in `.smart-inbox-error` nutzen (`E1-AK3c` voll erfüllt).
4. **`[kosmetisch]` [produktberater / reviewer] Kurzer `0`-Treffer-Übergang bei aktivem Filter `H.265 empfohlen` während manuellem `Neu scannen` (`?force=1`):** Zwischen `phase=structure&force=1` (`has_inefficient_codec: false`) und `phase=full&force=1` erscheint kurz `.smart-inbox-filter-empty` (im normalen 6-s-Polling dank Disk-Cache nicht betroffen).
5. **`[kosmetisch]` [produktberater] `has_inefficient_codec` prüft weiterhin auch ignorierte Sample-Clips mit** (`gui/api/project_api.py:1540–1583`, vorbestehendes Verhalten).
6. **`[kosmetisch]` [reviewer] Kleinigkeiten:** Leeres `.nav-icon` auf `#nav-inbox-projects` (`gui/static/index.html:324`), redundante Teilklammer bei `existed_ep_thumb_before` (`gui/workers/processor.py:2078–2081`), `send_to_trash` innerhalb der Queue-Locks (`gui/core/jobs.py:1070–1080`, unter Docker lokales `os.rename`, Deadlock-frei).
7. **`[kosmetisch]` [produktberater / reviewer] Diff-Budget-Überschreitungen (`83 KB`, `90 KB`, `131,6 KB`):** In `etappe-1..3/ampel.md` transparent als GELB dokumentiert; gemeinsamer Mock-DOM-Helfer für `tests/frontend/` künftig sinnvoll.

---

## 1. Prüfabschnitt je Etappe (E1, E2, E3)

- **Etappe E1 (`950455a`):** `E1-AK1..4` vollständig erfüllt (`list[dict]`-Vertrag auf `get_inbox_suggestions()`, Envelope `{"suggestions", "updated_at", "codecs_complete"}`, `phase=structure|full`, `force=1`, HTTP-500-Fehlervertrag, persistenter `(relpath, mtime_ns, size)`-Codec-Cache unter `persistence.get_data_dir_path()` inkl. Pruning, Single-Flight-Lock, `_inbox_generation`-Invalidierung an allen Endpunkten/Workern, Ausschluss von `*_neu.mkv` und Symlinks, 10er-Endungsliste `GROUP_VIDEO_EXTENSIONS`, Skeleton/Frische/Retry-UI, `?v=`-Sync).
- **Etappe E2 (`7098c11`):** `E2-AK1..4` vollständig erfüllt (vorbestandssichere `{clean_title}-thumb.jpg`-Mitnahme ohne Ziel-Überschreiben bei `not overwrite_nfo` inkl. `tv_thumb_generated`-Retry-Status, `is_inbox_root_dir`-Schutz für fremde leere Ordner `#68`, atomare Quellordner-Quarantäne via `run_quarantine_if_unclaimed_and_active` + `pre_identified_samples` + `onerror`-Walk-Guard `#81`, `Sample`-Top-Level-Projektordner `#90 R1/R4/R5`). Die 3 angepassten Bestandstests in `tests/test_inbox_group_files.py` prüfen exakt das neue `#68`/#81-Sollverhalten ohne Abschwächung.
- **Etappe E3 (`5902c9b`):** `E3-AK1..3` vollständig erfüllt (symmetrische `#72.9`-Sperre + `#95`-Status-Badges inkl. Leerzeichen-Schlüsseln, `+N Sample(s) ignoriert`, schlanker 3-Punkte-Sidebar-Anker ohne `initSidebarDragAndDrop`, kompakte Pfadzeilen, ruhige Sekundär-Buttons, unescapter `&`-Tooltip `#72.10a`, 11er-Konstante `INBOX_VIDEO_EXT_RE`, `#smart-inbox-filter-bar` + `#smart-inbox-search` + `#82` Auto-Unignore + `#87` sortierter Banner-Start + `?v=129`-Sync). Die 3 angepassten Frontend-Bestandstests (`inbox_group.test.js`, `inbox_group_banner.test.js`, `roadmap_95_queue_control.test.js`) spiegeln ausschließlich den neuen Vertrag aus `E3-AK1a`/`E3-AK3b`.

---

## 2. Wechselwirkungen zwischen Etappen

- **E1 ↔ E3:** Im gecachten 6-s-Polling antwortet bereits `?phase=structure` mit `codecs_complete: true` in einem einzigen Request, erhält Filter-/Suchzustand stabil und spiegelt Queue-Status-Badges live.
- **E1 ↔ E2:** `_finalize_job` läuft vor `status="done"` und vor `invalidate_inbox_cache()` im `finally` von `job_queue_worker`, sodass quarantänisierte Quellordner sofort aus `_inbox_cache` verschwinden und beim nächsten `phase=full`-Scan aus `inbox_codec_cache.json` bereinigt werden.
- **Lock-Hierarchie:** `job_queue.mutex` → `active_jobs_lock` → `_job_controls_lock` in `jobs.py` strikt eingehalten; `_inbox_state_lock` ist davon entkoppelt und Deadlock-frei.

---

## 3. Huckepack-Prüfung (`VERLAUF.md` vs. `STAND.md`)

Byte-genau identisch mit dem Markdown-Codeblock in `/Users/alex/Documents/Medienwerkzeug/STAND.md`; der Anhang in `STAND.md` bleibt bis nach PR-Merge und Deckungsnachweis erhalten.

---

## 4. Zurückgestellte Punkte / `ROADMAP.md`

`#68`, `#70`, `#81`, `#82`, `#87`, `#99` auf `[x] erledigt`, `#72` und `#90` präzise auf teilweise erledigt, `#71` und `#84` offen belassen; Rückkanal-Findings #1 und #2 unter `#99` dokumentiert.

---

## 5. Abschließendes Urteil

ABNAHME: JA
VERDICT: APPROVE


---

## 6. Post-Gate-Delta-Review `E3b` (`225beeb..cc42437`, Handtest-Nachzug `1a`)

- **Geprüfter Delta-Bereich:** `db77b80`, `aa0bf77`, `cc42437` (`feat(inbox): remove sidebar inbox block (1a) and preserve checkbox locks on queue polls`).
- **Beide früheren `[wichtig]`-Befunde (#1 und #2 oben) behoben:**
  - **Zu #1:** `updateProjectProcessingStatus()` ruft am Ende `syncExclusiveCheckboxLocks()` auf (`gui/static/app.js:2722`), wobei `isInboxProjectProcessing(match || proj, ...)` auch laufende `files[]`-Gruppen-Jobs schützt (`tests/frontend/inbox_comfort_e3.test.js:471–564` + Browser-Probe E3b über `4959 ms` / 3 Queue-Polls grün).
  - **Zu #2:** Durch die komplette Entfernung von `#section-project-folders` (`1a`, Alex: `"einverstanden mnit deiner empfehlung"`) entfällt der veraltete Sidebar-Einstieg `Unsortierte Einzeldateien` vollständig; weiterführende Inline-Ordner-/Drag-&-Drop-Ideen sind in `ROADMAP.md` unter `#71` festgehalten.
- **Kosmetische Restnotizen (nicht blockierend, für `#71` vorgemerkt):** Defensive Alt-Referenzen in `setupCollapsibleSections()` / `updateSidebarProcessingStates()` sowie das für `#71` wiederverwendbare `mergeProjects()` in `gui/static/app.js`; optionale Parameter-Durchreichung in `syncExclusiveCheckboxLocks()`.
- **Verifikation:** `backdoor_scan.py` Exit `0`, isolierte Container-Suite (`496` Backend-Unittests + `314/314` Frontend-Tests) Exit `0`, Browser-Probe `E3b` (`127.0.0.1:15814`) **GRÜN** (`0` Console-Errors).

ABNAHME: JA
VERDICT: APPROVE
