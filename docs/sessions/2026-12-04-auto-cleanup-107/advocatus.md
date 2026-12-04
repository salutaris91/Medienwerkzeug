# Rohoutput advocatus — Kreativteam-Beratung ROADMAP #107 (2026-12-04)

> **Sitzung:** `2026-12-04-auto-cleanup-107` · **Modus:** beratung · **Rolle:** advocatus (Sicherheits-, Datenverlust-, Race-Condition- und Performance-Prüfer)
> Ungekürzter Rohoutput des Subagenten; nur ein offensichtlicher Zeichen-Echosplice aus dem Auftragstext („Risiken引入t #107“ → „Risiken einführt #107“) wurde lesbar korrigiert, sonst wortgleich. Grundlage: Faktenpaket Stand `fbab2b4` + gezieltes Nachlesen (`project_api.py:760–919`, `trash.py`, `jobs.py:1020–1109`, `processor.py:2950–3249` + `3658–3778`, `helpers.py:113–140`, `utils.py:239–284`).

---

# Advocatus-Gutachten — ROADMAP #107 (Auto-Aufräum-Vorschlag + Härtung `POST /api/paths/clean`)

Modus: kalte Prüfung. Ich habe die kritischen Kernstellen gezielt nachgelesen (`project_api.py:760–919`, `trash.py` vollständig, `jobs.py:1020–1109`, `processor.py:2950–3249` + `3658–3778`, `helpers.py:113–140`, `utils.py:239–284`). Was ich nicht verifiziert habe, ist explizit als Annahme gekennzeichnet. Keine Beschönigung.

---

## 0. Verifikations-Vorbehalt (vorab, damit nichts als gesichert gilt)

Ich habe **nicht** gesehen: die Implementierung von `copy_to_cloud_target` (nur deren Aufruf, `processor.py:3732`), `_finalize_job` (nur deren Aufruf, `:3235`), `run_rsync_with_progress` (nur deren Aufruf, `:3708`) und die rsync-Flags selbst. Daraus folgen offene Annahmen, die ich im Text markiere. Diese drei Funktionen sind genau die Stellen, an denen die Frage „wird der Job bei fehlgeschlagenem rsync/rclone überhaupt `done`?“ entschieden wird — sie sind **Pflicht-Nachlese im Briefing**, nicht optional.

---

## 1. Falsch-Positiv-Szenarien der „Synchronisiert“-Erkennung

Vorab der architektonische Kernbefund, der alle Szenarien prägt: **Die Outbox-Datei ist KEIN Sync-Beweis.** Sie wird lokal erzeugt (`shutil.move` nach Outbox, `processor.py:3005`), *bevor* irgendein NAS-/Cloud-Transfer läuft (`_queue_movie_targets_for_file`, `:3218`). „Datei liegt in der Outbox“ bedeutet also immer nur „lokal verarbeitet“, nie „übertragen“. Jede Erkennung, die Outbox-Präsenz als grün wertet, ist konstruktiv falsch.

### 1.1 Abgebrochener/teilweiser rsync (Teildateien, `.mwtmp`/`.part`, Datei fehlt/zu klein)

- **Wahrscheinlichkeit:** hoch — realer Regelfall bei Netzwerk-/NAS-Ausfall mitten im Batch.
- **Folge:** Irreführender Vorschlag → Quarantäne der einzigen noch vollständigen lokalen Kopie, bevor eine valide NAS-Kopie existiert. **Das ist echter, ggf. irreversibler Datenverlust** (Quarantäne ist zwar rückholbar, aber der Nutzer *glaubt* gesichert zu sein und leert die Quarantäne nach Retentionszeit — der Datenverlust tritt zeitverzögert und unbeobachtet ein).
- **Verifiziert:** Bei manuellem Sync setzt ein `run_rsync_with_progress → False` den Job über `all_success=False` → `raise RuntimeError(...)` (`:3747–3748`) auf `error`, nicht `done`. Das ist gut — *falls* der automatische Pfad (`transfer_errors` → `_finalize_job`) dasselbe tut. **Zu verifizierende Annahme:** Ob der automatische Transferpfad bei rsync-Fehler auf `error` geht oder nur warnt, steht in `_finalize_job` und ich habe es nicht gesehen.
- **Zwingende Gegenmaßnahme (Design-Auflage):**
  1. „Synchronisiert“ = **Soll-Ist-Vergleich gegen das NAS-Ziel**, nie Outbox-Präsenz. Prüfung: Existenz der Ziel-Datei UND `st_size` exakt gleich UND **keine** Teildatei im Ziel-Ordner (`.mwtmp`, `.part`, `*.tmp`, rsync-Temp-Suffix).
  2. Existiert eine Teildatei → Zustand „teilweise übertragen / in Arbeit“, **nie** als aufräumbar anbieten.
  3. Job-Status `error`/`cancelled` mit bereits erzeugter Outbox-Datei → Zustand „fehlgeschlagen“, nicht aufräumbar, bis ein erneuter Sync grün ist.

### 1.2 Identischer Ordnername, andere Schnittfassung (NAS-Altdatei vs. neue Outbox-Version)

- **Wahrscheinlichkeit:** mittel (Re-Rips, „Director's Cut“, Neu-Encode unter gleichem Titel).
- **Folge:** Irreführender Vorschlag; Datenverlust nur im Extremfall (s. u. Zufalls-Größengleichheit).
- **Zufalls-Größengleichheit:** `st_size`-Vergleich allein ist bei exakt gleicher Bytezahl blind. Ein 40-GB-Rip kann zufällig gleich groß sein wie ein anderer 40-GB-Rip (Container-Overhead gleicht selten aufs Byte aus, aber es ist nicht ausgeschlossen). **Reicht os.stat?** Als *Sperr-Kriterium* (Größe weicht ab → blockieren) ist es gut; als *Positiv-Beweis* (Größe gleich → grün) ist es unzureichend.
- **Zwingende Gegenmaßnahme:**
  1. Größenvergleich nur als **Ausschluss** verwenden (abweichend = blockieren), nicht als Bestätigung.
  2. Optionaler, **vom Nutzer aktivierbarer** Hash-/Mtime-Check **nur** für die Zweifelsfälle, nie im Hintergrund-Vollscan. Kosten: Hash über 40-GB auf SMB ist Minuten je Datei und Netzwerk-Sättigung — deshalb nie default, sondern nur auf Nutzerklick „dieses Projekt wirklich verifizieren“.
  3. Mtime als billige Zusatz-Heuristik (rsync überträgt Zeiten; stimmt mtime nicht überein, ist es mit hoher Sicherheit eine andere Datei) — aber als „zu verifizieren“ kennzeichnen: rsync-Preserve-Flags nicht gesehen.

### 1.3 pcloud-Ziel aktiviert, Upload fehlgeschlagen/abgebrochen/nie gelaufen

- **Wahrscheinlichkeit:** hoch, sobald Cloud genutzt wird (rclone-Transienten, Quota, Token-Ablauf).
- **Folge:** NAS grün, Cloud rot → Nutzer quarantänisiert die Outbox-Quelle, Cloud-Kopie fehlt dauerhaft.
- **Zwingende Gegenmaßnahme (Design-Auflage):**
  1. Definition „synchronisiert“ muss **je Ziel getrennt** geführt werden: „NAS gesichert“ ≠ „Cloud gesichert“. Der Vorschlag darf „aufräumbar“ nur sein, wenn **alle aktivierten Ziele** des Projekts grün sind (oder der Nutzer explizit ein Ziel abwählt).
  2. **Cloud-Ziel nachträglich deaktiviert:** Der Ledger muss beim Deaktivieren eines Ziels die betroffenen Projekte auf „unsicher“ zurückstufen bzw. als „NAS-only gesichert“ markieren — sonst gilt ein Projekt als „vollständig gesichert“, obwohl das Cloud-Ziel nie lief. **Konkret:** Deaktivierung eines storage_targets → Invalidierung der Ledger-Einträge, die auf dieses Ziel verweisen.
  3. Cloud-Status nie aus `jobs_state.json` allein, sondern aus dem (überlebenden) Ledger.

### 1.4 `jobs_state.json` nach „Abgeschlossene leeren“ geleert

- **Verifiziert:** `clear_finished_jobs()` (`jobs.py:1084–1098`) entfernt `done`-Jobs und speichert. Danach ist jede Job→Projekt-Zuordnung für alte Läufe weg. `konv_history.json` erfasst nur Konvertierungen, keine reinen Copy-/Sync-Läufe (Faktenpaket C, plausibel).
- **Folge:** Ohne persistentes Ledger ist „war das je synchronisiert?“ nach dem Leeren **unbeantwortbar**; die Erkennung degradiert zu reinem Größenvergleich mit allen obigen Risiken.
- **Zwingende Gegenmaßnahme:** Das im Faktenpaket diskutierte `data/sync_ledger.json` ist **kein Nice-to-have, sondern Voraussetzung** für jede ernsthafte Cloud-/Inbox-Zuordnung. Es muss `clear_finished_jobs()` überleben (eigene Datei, eigener Schreibzeitpunkt, nicht an Job-Lebenszyklus gekoppelt).

### 1.5 Laufende/pausierte Jobs (Sperrlogik)

- **Verifiziert:** `get_claimed_inbox_top_folders()` (`jobs.py:1045`) liefert nur **Inbox-Top-Level-Ordner** aktiver Jobs. Es deckt **keine** Outbox-Zielordner eines laufenden rsync/rclone ab. Der heutige `clean`-Endpoint ruft es **gar nicht** auf — bestätigt die Schwachstelle B.3.
- **Zwingende Gegenmaßnahme (Design-Auflage):**
  1. Zum Ausführungszeitpunkt **erneut** sperren (siehe 1.9) — die Sperre zum Preview-Zeitpunkt ist wertlos, weil zwischen Preview und `POST clean` Sekunden liegen können.
  2. Sperr-Status muss **beide Richtungen** abdecken:
     - **Inbox:** `queued`, `running`, `paused` (`pausing`) — alle Status aus `ACTIVE_JOB_STATUSES` bzw. `_is_job_stopped_or_paused_locked`-Logik (`jobs.py:1024`).
     - **Outbox:** Der Zielordner eines laufenden rsync/rclone ist der *Input* des Transfers — ihn zu quarantänisieren heißt, die Quelle mitten im Upload zu entfernen. Es gibt **keine** bestehende Funktion für „Outbox-Zielordner aktiver Jobs“. Diese muss **neu** gebaut werden (Mapping `task_id → outbox_dest_dir` existiert ansatzweise über `manifest`/`prepare_outbox_manifest_entry`, `processor.py:2998`, aber nicht als öffentliche Sperr-Query).
  3. Quarantäne der Inbox-Quelle eines laufenden Jobs ist bereits über `run_quarantine_if_unclaimed_and_active` (`jobs.py:1058`) atomar abgesichert — **diese Mechanik für den neuen Dialog wiederverwenden** statt sie neu zu erfinden; der heutige `clean`-Endpoint tut das nicht.

### 1.6 Symlinks (Inbox/Outbox-Unterordner nach außerhalb, NAS-Mount)

Das ist der schwerste Befund, den ich verifiziert habe — **härter als im Faktenpaket dargestellt**:

- **Verifiziert:** `is_path_allowed` (`helpers.py:113–140`) löst `realpath` auf und prüft gegen `get_allowed_roots` (`utils.py:239–284`). **Dort steht `nas_root` und `storage_targets.root_path` explizit drin.** Das heißt: Ein Symlink in der Inbox/Outbox, der auf eine Datei **auf dem NAS** zeigt, besteht die Boundary-Prüfung — das NAS ist eine erlaubte Lösch-Zone.
- **Verifiziert (kritisch):** `send_to_trash` (`trash.py:53–159`) macht `real_path = os.path.realpath(filepath)` und verschiebt dann **`shutil.move(real_path, …)`** (`:156`). Bei einem Symlink wird also **das Ziel** verschoben, nicht der Symlink. Ein `inbox/foo.mkv` → `/nas/Filme/Wichtig.mkv` wird beim „Aufräumen der Inbox“ die **NAS-Datei** in die Quarantäne verschieben.
- **Verifiziert (verschärfend):** Der `clean`-Endpoint ruft `send_to_trash(..., force=True)` (`project_api.py:847,861`). `force=True` überspringt den NAS-Metadaten-Guard (`trash.py:60`), der sonst `tvshow.nfo`/`season.nfo` auf dem NAS blockiert. Die redundante `startswith(os.path.abspath(inbox_dir) + os.sep)`-Prüfung (`:843,857`) löst **keine** Symlinks auf (textueller Vergleich) und fügt daher **keinen** Symlink-Schutz hinzu.
- **Verifiziert:** `cleanup_empty_dirs` (`project_api.py:867–878`) nutzt `os.walk` ohne `followlinks=False` (Default ist zwar `False`, aber Symlink-*Verzeichnisse* werden trotzdem als `dirs` gelistet) und `os.listdir(dir_path)` folgt dem Link — dann `send_to_trash(dir_path)` → realpath → verschiebt das Zielverzeichnis.
- **Folge:** Quarantäne fremder NAS-Dateien über einen Inbox-Symlink = **echter Datenverlust auf dem NAS**. Das ist der gefährlichste Einzelpfad in #107.
- **Zwingende Gegenmaßnahme (nicht verhandelbar):**
  1. `os.walk(..., followlinks=False)` **explizit** setzen.
  2. Vor jedem Quarantäne-Kandidaten: **`os.path.islink()` prüfen**; ist es ein Symlink, nur den Link entfernen (`os.unlink`), **nie** das Ziel verschieben. `send_to_trash` darf bei Symlink-Eingabe **nicht** realpath-aufgelöst-verschieben; es muss zwischen „Link selbst“ und „Ziel“ unterscheiden (der interne Trash-Code bei `_empty_trash_core`/`_secure_delete_entry` macht das bereits korrekt, `trash.py:284–303,309` — aber der Eingang `send_to_trash` **nicht**).
  3. `realpath`-Confinement des Endpoints: nicht `abspath`-`startswith`, sondern `realpath` gegen `realpath(inbox_dir)`/`realpath(outbox_dir)` prüfen **und** zusätzlich Symlink-Ziele **ausschließen**, die außerhalb von inbox/outbox liegen — auch wenn `nas_root` generell erlaubt ist.
  4. Der `force=True`-Aufruf im Clean-Endpoint ist zu entfernen bzw. auf einen dedizierten, eng begrenzten Pfad zu beschränken.

### 1.7 0-Byte-Dateien & halbfertige Outbox-Dateien (fehlgeschlagene Konvertierung)

- **Wahrscheinlichkeit:** mittel (abgestürzter ffmpeg, leerer Container).
- **Folge:** `st_size` 0==0 zwischen einer leeren Outbox-Datei und einer leeren NAS-Datei → fälschlich „synchronisiert“.
- **Zwingende Gegenmaßnahme:** 0-Byte-Dateien **nie** als „synchronisiert“ werten; explizit als „defekt“ markieren und aus dem Vorschlag ausnehmen. Existenzgröße > 0 ist Bedingung für grün.

### 1.8 Schlafendes/offline/nicht gemountetes NAS beim App-Start; Stale-Mount

- **Wahrscheinlichkeit:** hoch (NAS im Energiesparmodus, SMB-Drop, Mount nicht aufgebaut).
- **Folge A (leerer/fehlender Mount):** Jede Outbox wirkt „nicht gesichert“ → Vorschlag bleibt aus (konservativ, kein Datenverlust, aber Feature nutzlos).
- **Folge B (Stale-Mount mit altem Bestand — gefährlicher):** Der Mount zeigt alten NAS-Stand; Größenvergleich schlägt „grün“ an, obwohl die letzten rsyncs fehlschlugen. → falsch-positiver Vorschlag, Quarantäne der einzigen lokalen Kopie.
- **Zwingende Gegenmaßnahme:** Vor jedem „Synchronisiert“-Urteil einen **Mount-/NAS-Health-Check** vorschalten (existiert als Status-Thread-Ergebnis bzw. `os.statvfs`/Mount-Prüfung). Ist der Mount fragwürdig oder nicht erreichbar → **kein** Vorschlag, Zustand „nicht prüfbar“ ausweisen. `ensure_nas_mounted()` existiert bereits als Aufhänger (`processor.py:3685`).

### 1.9 Race zwischen Vorschlag/Scan und Ausführung (TOCTOU)

- **Wahrscheinlichkeit:** real, weil Nutzer den Dialog offen lässt während ein neuer Job anläuft (z. B. automatischer Folder-Watch oder manueller Start auf zweitem Gerät).
- **Folge:** `POST clean` quarantänisiert Outbox-Dateien, die ein frisch gestarteter Job gerade als Input liest oder die soeben neu erzeugt wurden.
- **Zwingende Gegenmaßnahme:** Der Vorschlag ist ein **nicht-verbindliches Preview**. `POST clean` muss **zum Ausführungszeitpunkt** server-seitig re-validieren (siehe §3): für jeden Eintrag erneut (a) Job-Sperre prüfen, (b) Pfad-/Symlink-Guard, (c) Soll-Ist-Größenvergleich gegen NAS. Ein Client-Payload wird **nie** als „aktuell geprüft“ behandelt. Die Antwort des Previews und der Ausführung müssen strukturell identisch sein (Dry-Run-Liste == Ausführungsliste), damit das Frontend keinen Blindflug macht.

### 1.10 Quarantäne-Vollzug (`shutil.move`, Cross-Device, Batch-Abbruch)

- **Verifiziert (anders als im Faktenpaket angenommen):** `send_to_trash` legt den Quarantäne-Ordner **auf dem Mountpoint der Quelle** an (`_get_mount_point` über `st_dev`, `trash.py:32–51,114–121`). Dadurch ist Cross-Device (EXDEV) **im Normalfall konstruktiv ausgeschlossen** — Inbox/Outbox auf anderem Mount als „der“ Quarantäne-Ordner ist kein Problem, weil es **je Mount** einen eigenen `.medienwerkzeug-trash` gibt. Die Sorge „Cross-Device-Fehler beim os.rename“ ist damit weitgehend entschärft.
  - **Restrisiko:** `shutil.move` fällt bei doch auftretendem EXDEV auf **Copy+Delete** zurück — bei 40-GB-Dateien teuer und bei Abbruch mittendrin hinterlässt es eine halb kopierte Quarantäne-Datei **und** ggf. die Originaldatei. Wahrscheinlichkeit niedrig (weil gleicher Mount), aber im Design benennen.
- **Verifiziert (Batch-Abbruch):** Der Endpoint bricht bei erstem `send_to_trash`-Fehler mit `return … 500` ab (`:850,864`). Bereits verschobene Dateien liegen dann im Trash, der Rest nicht. **Kein echter Datenverlust** (Quarantäne ist reversibel), aber ein **inkonsistenter, für den Nutzer intransparenter Zustand**: Die Fehlermeldung suggeriert „nichts passiert“, tatsächlich ist ein Teil schon verschoben.
- **Zwingende Gegenmaßnahme:** Ergebnis atomar berichten: entweder alle Einträge vorab auf Machbarkeit prüfen (Pre-Flight: Beschreibbarkeit, Symlinks, Job-Sperren) und erst dann verschieben, oder — falls mitten im Batch ein Fehler auftritt — die **bereits verschobenen Pfade explizit in der Fehlerantwort** auflisten („teilweise verschoben, keine Daten gelöscht, alles in Quarantäne“).

---

## 2. Performance

- **os.stat über SMB je Datei:** Der Kernfehler jeder naiven Erkennung. Bei 300 Projekten × n Dateien und SMB-Latenz (~5–30 ms je Stat, teils mehr) wird ein Voll-Vergleich schnell Sekunden bis Minuten. **Verifiziert:** Der heutige `preview_clean` (`project_api.py:770–814`) macht genau das — rekursive `find_files_recursively` + `os.path.getsize` **für jede Datei** — und ist bereits ohne Sync-Logik teuer.
- **Zwingende Gegenmaßnahmen (Design-Auflagen):**
  1. **Kein NAS-Vollscan.** Nur die **konkreten Zielpfade** aus dem Ledger/der Zuordnung per `os.stat` prüfen (O(Projekte), nicht O(Dateien)). Das 1:1-Pfadmapping (`<outbox>/<rel_sub>` ↔ `<target.root_path>/<rel_sub>`) macht gezielte Stat-Checks möglich — das Faktenpaket bestätigt das.
  2. **Scan in Hintergrundthread** mit Drosselung und Backoff; **nie** blockierend im Request-Handler. Der Preview-Endpoint darf nur gecachte Ergebnisse liefern oder einen Scan-Job anstoßen.
  3. **Cache + Invalidierung:** Gecachte Vorschläge müssen bei folgenden Ereignissen verworfen werden: Job-Statuswechsel (done/error/start), Ledger-Änderung, Settings-Änderung (Ziel aktiviert/deaktiviert), manueller Sync, `justFinishedQueue`-Edge (`app.js:9718`), NAS-Mount-Wechsel. Ein reiner Zeitstempel-TTL reicht **nicht**.
  4. **Ledger-Größe:** Trivial (ein JSON-Eintrag je Projekt/Ziel, wenige KB bei 300 Projekten). Kein Problem — im Gegensatz zum Hash-Vollscan, der **verboten** bleibt.

---

## 3. Berechtigungs-/API-Härtung (ROADMAP #45 → zwingend in #107)

- **Fehlercodes statt HTTP 200:** **Verifiziert inkonsistent.** Innere `send_to_trash`-Fehler liefern korrekt `500` (`:850,864`), aber der umschließende `except Exception` liefert `200` + `{"error": …}` (`:894–895`). **Auflage:** Fehler immer als echte HTTP-Statuscodes (400 Validierungsfehler, 409 Sperr-Konflikt/Job aktiv, 500 IO-Fehler), nie 200+error.
- **Server-seitige Re-Validierung jeder Datei:** Der Payload des Frontends (`inbox_files`/`output_files`) ist **nie** vertrauenswürdig. Jede Datei muss zum Ausführungszeitpunkt erneut geprüft werden: Pfad-Confinement, Symlink-Guard, Job-Sperre, Soll-Ist-Zustand. **Verifiziert:** Heute wird nur `is_path_allowed` + textuelle `startswith` geprüft, beides unzureichend (Symlink auf NAS, s. §1.6).
- **Dry-Run == Ausführung:** Die Preview-Antwort und die Ausführungsantwort müssen dieselbe Listenstruktur haben, damit das Frontend nichts interpretiert. Sonst driftet „was der Nutzer sieht“ von „was passiert“.
- **Idempotenz bei Doppelklick:** Doppelklick auf „Bestätigen“ darf nicht doppelt verschieben. `send_to_trash` gibt bei nicht-existentem Pfad bereits `True` zurück (`trash.py:54–55`, idempotent). **Auflage:** Server-seitig pro Request einen Idempotenz-Schutz (z. B. einmalige Ausführungs-ID/Job, oder deduplizierte Pfadmenge) und die Antwort muss bei erneutem Aufruf „bereits erledigt“ melden statt erneut zu arbeiten.
- **Verifiziert positiv:** `send_to_trash` blockiert `.medienwerkzeug-trash`-Selbstlöschung (`trash.py:80`) und hat einen Boundary-Check gegen `allowed_roots` (`:84–95`). Das ist die richtige Grundlage — aber der Clean-Endpoint umgeht den NAS-Metadaten-Guard via `force=True`.

---

## 4. Was aus ROADMAP #45 zwingend Bestandteil von #107 ist

**Pflicht (nicht optional):**
1. **Symlink-/Confinement-Härtung** (realpath, Symlink-Ziel-Ausschluss, `followlinks=False`) — §1.6. Ohne das ist #107 ein aktiver Datenverlust-Vektor auf dem NAS.
2. **Job-Sperren in beide Richtungen** (Inbox via bestehende `get_claimed_inbox_top_folders`/`run_quarantine_if_unclaimed_and_active`; **neu**: Outbox-Zielordner-Sperre) — §1.5.
3. **Fehlercodes** statt 200+error — §3.
4. **`force=True`-Missbrauch im Clean-Endpoint beenden** — §1.6.

**Neue Risiken, die #107 selbst einführt (und die #45 nicht hatte):**
1. **Ledger-Manipulation/-Drift:** Ein vom Nutzer editierbares (oder bei Fehlern korruptes) `sync_ledger.json` wird zur einzigen „Wahrheit“ für Cloud/Inbox. Wird es per Hand/Fehler auf „synced“ gesetzt, schlägt die Erkennung falsch grün an. **Auflage:** Ledger-Einträge nie blind glauben; **Live-NAS-Prüfung bleibt auch MIT Ledger Pflicht.** Das Ledger liefert die *Zuordnung* (welches Projekt → welches Ziel), die *Bestätigung* kommt immer aus einem aktuellen `os.stat` gegen das NAS-Ziel. Ledger = „wohin prüfen“, nicht „ist gesichert“.
2. **Ledger vs. Realität-Drift:** Datei später auf dem NAS gelöscht/verschoben → Ledger sagt „synced“, Realität nein. **Auflage:** Erkennung als „synced“ nur, wenn Ledger-Eintrag **und** Live-Zielprüfung **beide** grün sind. Fehlt die NAS-Datei, wird der Ledger-Eintrag als „stale“ markiert/invalidiert und das Projekt als „nicht mehr gesichert“ ausgewiesen.
3. **Proaktiver Vorschlag erzeugt Handlungsdruck ohne Verifikation:** Je prominenter der Vorschlag auf der Startseite ist, desto eher klickt Alex „aufräumen“, ohne dass die Server-Seite erneut validiert hat. **Auflage:** Der Vorschlag ist immer nur ein „Kandidat“, die Freigabe/Wirkung liegt ausschließlich in der re-validierten `POST clean`-Logik.

---

## 5. Priorisierte Findings-Liste

### [kritisch]

1. **Symlink auf NAS → `send_to_trash` verschiebt das Ziel, nicht den Link; `force=True` umgeht den NAS-Metadaten-Guard.** (`project_api.py:847,861` + `trash.py:57,156`; Boundary erlaubt `nas_root`, `utils.py:254`). Direkter Datenverlust-Pfad auf dem NAS. **Auflage:** Symlink-Erkennung vor Verschiebung, `realpath`-Confinement gegen inbox/outbox (nicht nas_root), `followlinks=False`, `force=True` entfernen.
2. **`POST /api/paths/clean` ohne Job-Sperre** — quarantänisiert mitten im laufenden rsync/rclone die Outbox-Quelle. (`project_api.py:818–893`; keine `get_claimed_inbox_top_folders`, keine Outbox-Sperre). **Auflage:** Re-Validierung + Sperre zum Ausführungszeitpunkt (Inbox + Outbox), Wiederverwendung von `run_quarantine_if_unclaimed_and_active`.

### [wichtig]

3. **„Synchronisiert“ ohne Live-NAS-Prüfung definiert** → falsch-positiv, weil Outbox-Präsenz kein Sync-Beweis ist (`processor.py:3005` vor Transfer). **Auflage:** Soll-Ist-`os.stat`-Vergleich (Existenz + exakte Größe + keine Teildatei), Ledger nur als Zuordnung.
4. **Teildateien/0-Byte werden nicht erkannt** → grünes Urteil trotz unvollständigem Transfer. **Auflage:** `.mwtmp`/`.part`/`*.tmp`-Erkennung, 0-Byte-Ausschluss.
5. **Stale/offline NAS-Mount** → falsch grün oder Feature tot. **Auflage:** Mount-/Health-Check vor jedem Urteil, Zustand „nicht prüfbar“ statt falsch grün.
6. **Cloud-Ziel-Zustand nicht getrennt geführt** (NAS grün ≠ Cloud grün; Deaktivierung eines Ziels invalidierte nichts). **Auflage:** Ziel-weiser Status, Invalidierung bei Ziel-Deaktivierung.
7. **Fehlercodes inkonsistent** (200+error vs. 500) und **kein atomarer Batch-Bericht** (teilweiser Move wird als Fehler verschleiert). **Auflage:** echte Statuscodes; bei Teilfehler explizit „teilweise verschoben, alles in Quarantäne“.
8. **TOCTOU Preview↔Ausführung** — Payload wird nicht re-validiert. **Auflage:** Server-seitige Re-Validierung jeder Datei; Dry-Run == Ausführung; Idempotenz.

### [kosmetisch]

9. **Frontend-Mängel** (alles angehakt, „Nur Junk“ zählt `.nfo` als Junk, kaputte Gruppierung `parts[0]`, hartcodierte Farben, `innerHTML`, `alert/confirm`) — Funktions-/UX-Klasse, keine Datenverlust-Klasse, aber im neuen `<dialog>` gleich miterledigen, nicht verschleppen.

---

## 6. Die 3 Risiken, die ich NIE ohne Alex-Entscheidung akzeptieren würde

1. **Jede „Synchronisiert“-Erkennung, die Outbox-Präsenz oder einen Ledger-Eintrag als alleinigen Beweis wertet** — ohne gleichzeitige Live-NAS-Zielprüfung (Existenz + exakte Größe + keine Teildatei). Konsequenz sonst: zeitverzögerter, unbeobachteter Datenverlust über die Quarantäne-Retention.
2. **Quarantäne über einen Symlink, der auf das NAS zeigt** (inkl. `force=True`-Aufruf). Konsequenz: aktiver Datenverlust fremder NAS-Dateien. Das ist ein No-Go, das nur durch Symlink-Guard + Confinement + Entfernen von `force=True` geschlossen wird — vor jeder Freigabe der Ausführungslogik.
3. **Job-Sperr-Lücke in der Outbox**: Solange ein laufender/pausierter rsync/rclone die Outbox-Quelle nicht atomar sperrt, darf es **keine** UI-Freigabe für Outbox-Aufräumen geben — nicht einmal „nur Vorschlag“, weil der Vorschlag selbst den Irrglauben erzeugt, das sei sicher.

---

## Offener Informationsbedarf (zwingend im Briefing nachzulesen, nicht raten)

- `copy_to_cloud_target` (processor.py): Setzt ein abgebrochener/fehlgeschlagener rclone-Upload den Job auf `error` oder bleibt er `done`? Werden `.part`/Teil-Remotes erkannt?
- `_finalize_job` (processor.py): Wie wirken `transfer_errors` auf den Endstatus? Bleibt die Outbox-Datei bei Transfer-Fehler liegen (vermutlich ja, via `:3005` vor Transfer)?
- `run_rsync_with_progress`: Welche Flags (Preserve-Zeiten, `--partial`, Temp-Suffix, `--delete`)? Bestimmt die Mtime-Heuristik aus §1.2.
- `_queue_movie_targets_for_file` / `transfer_queue`: Führt das Outbox-Zielordner-Mapping ein, das für die neue Outbox-Sperre (§1.5) wiederverwendbar wäre — genaue Struktur nachlesen.
- Startseiten-/Preview-Frontend-Code (`app.js:5126–5365`, `9718–9733`): nicht gelesen, nur Faktenpaket — für UX-Auflagen im Briefing als „zu prüfen“ markieren.
