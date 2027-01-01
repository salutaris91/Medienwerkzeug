<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d2ef12718ffeqIspUiJ2r8yCBu | Rolle: advocatus | Sessions: ses_d2ef08bc0ffeavMzqS3CoZX3la, ses_d2eeac13dffeqo3JcgMBS84fYt -->

## Aufruf 1 (Risikoanalyse Queue-Entkopplung (@advocatus subagent) · ses_d2ef08bc0ffeavMzqS3CoZX3la · opencode-go/deepseek-v4-pro)

# Welle 1 — Gegenposition (advocatus): Entkopplung Sekundär-Transfer

> Hinweis vorab: Die drei PII-freien Screenshots (`01–03…ist.png`) kann ich in dieser Runde **nicht lesen** (kein Bildinput in diesem Modell-Lauf). Meine UI-/Ist-Zustand-Aussagen sind deshalb als Annahmen markiert; eine kurze Klartext-Beschreibung der drei Ansichten würde die Empfehlung spürbar härten (siehe Offener Informationsbedarf).

## Gegenposition in Kürze

Die Vorhabens-Richtung (Hauptspur nach NAS-done freigeben, Sekundärziel abkoppeln) ist fachlich richtig. Die größte Gefahr liegt **nicht** in den Jobmodellen, sondern in drei stillen Invarianten-Brüchen: (1) Cleanup/Retention löscht Outbox-Dateien, die ein noch **nicht gestartetes** Sekundär-Ticket braucht, (2) Startup-Recovery markiert einen halbfertigen Sekundär-Transfer als Fehler und (3) „dateibasierte Idempotenz“ verwechselt Teildateien mit fertigen Dateien. Gegen die wahrscheinliche Team-Neigung rate ich **nicht** zu „sofort parallel“ als Default.

## Risiken & Fehlerfälle nach Domäne

**Entkopplung / Job-Lebenszyklus.** (a) *Waisen-Tickets* (Modell A): `Leeren` löscht terminale Jobs (`jobs.py:L1399-1413`); ein Ticket mit `parent_job_id` auf einen gelöschten Parent wird im Drawer potenziell un-löschbar/un-erreichbar. Es braucht zwingend eine Lösch-Kaskade oder einen „verwaist“-Zustand. (b) *Zustandsexplosion* (Modell B): mehr Status in der Phasenkette eines 450px-Drawers; jede neue Statusstufe landet potenziell in `ACTIVE_STATUSES` und wird damit vom Startup-Recovery (`jobs.py:L1416-1447`) mit-kassiert. (c) *Idempotenz nur auf Existenz*: Wenn „Datei am Ziel vorhanden = erledigt“ gilt, wird ein abgebrochener Transfer mit liegengebliebener Teildatei fälschlich als fertig übersprungen — der klassische Fall bei rclone/rsync-Abbrüchen. Idempotenz muss Größe/Checksumme oder explizites Erfolgs-Flag prüfen, nicht bloß Existenz.

**Datenhaltbarkeit / Retention.** Die Outbox ist gleichzeitig Staging **und** Quelle für den abgekoppelten Sekundär-Transfer. Cleanup wartet heute „bis alle aktiven targets gesynct“ (`cleanup.py:L168-219` sync_ledger) und prüft retained originals über alle aktiven Targets (`processor.py:L226-275, L1020-1150`). Kernfrage: Zählt ein **verzögertes, noch nicht gestartetes** Sekundär-Target als „aktives“ Target? Wenn „aktiv“ = „überträgt gerade“, sieht Cleanup das wartende Sekundärziel als inaktiv an → löscht die Datei → Ticket läuft ins Leere. Der `sync_ledger.json` muss explizit den Soll-Zustand „sync auf Sekundärziel noch ausstehend“ kennen, nicht nur den erreichten Zustand.

**Neustarts / Update tagsüber.** (d) NAS/Synology-Neustart mitten im Upload: Startup-Recovery setzt `ACTIVE_STATUSES` auf error. Für Sekundär-Tickets ist das die falsche Semantik — die Dateien sind physisch noch da (Outbox + Teile am Ziel); statt „error“ sollte erneut in die Warteschlange (resume/requeue) gegangen werden. (e) CI-Image-Update am Tag: In-Memory-Zustand geht verloren; Recovery muss die persistierten Tickets anhand des Zielverzeichnisses (nicht nur des Ledgers) revalidieren, sonst Doppel-Kopien oder fälschliche Skips. (f) Die Synology-Neustart/Pause-UX-Fallen sind bekannt-eingepreist, aber die Kombination „Pause = laufende Datei fertig, nichts Neues“ (`soft-cutoff`) kollidiert mit einem stundenlangen rclone-Lauf, der „Pause“ faktisch ignoriert.

**Race/Kollisionen.** Zwei Konsumenten (primärer Inline-Transfer + abgekoppeltes Sekundär) teilen sich die Outbox. Ohne explizites Claim je Ticket (Muster existiert: `jobs.py:L1213-1362` claimed cleanup scopes) können Retry-Ticket und laufendes Ticket dieselbe Datei anfassen → Teilschreiben/Korruption. „Sofort parallel“ erzeugt zudem genau den Platten-Thrash (ffmpeg + großes rsync parallel), den das Feature vermeiden soll — die 1-Slot+1-Slot-Erwägung stützt explizit **gegen** sofort-parallel.

**Fehler/Pause/Retry.** Ohne maximale Versuchszahl rotiert ein Token-ablaufendes Ticket ewig („Token nachts abgelaufen“) und spammt die Queue. Nötig: max attempts → terminaler Fehler, sichtbarer Sammelzustand „Auth fehlt“, und eine einzelne „re-authentifizieren & alle erneut“-Aktion statt Dutzender Einzel-Retries. Retry-Policy (Backoff? manuell?) ist im Paket ungeklärt.

**Benachrichtigung.** `notify_only_end` (`index.html:L1627`, `processor.py:L1042`) heißt heute „Job-Ende“. Nach Entkopplung endet der Primär-Job vor dem Sekundär-Transfer; der Nutzer erhält „fertig“, obwohl das Sekundärziel noch offen ist oder fehlschlägt. Es braucht eine **getrennte** Sekundär-Endgebnis-Meldung. Badge (`app.js:L11368-11382`) muss definieren, ob offene Sekundär-Tickets mitgezählt werden — sonst „grün“, obwohl Uploads ausstehen.

**Outbox-Druck.** 15 große Dateien im Sekundär-Rückstau bei gleichzeitig weiterlaufender Primärproduktion füllen die Outbox. Der bestehende Outbox-Threshold (Tab3) hat nun zwei Verbraucher; es braucht eine echte Kapazitätsgrenze, die beides stoppt (neue Verarbeitung blockiert **und** Sekundär-Flush erzwingt), nicht nur den Primary.

**Zeitfenster/Zeitzonen.** Der Soft-cutoff „laufende Datei fertig, nichts Neues“ braucht eine explizite Zeitzone (Synology-TZ vs. Container-`TZ` vs. naives Python-`datetime`); ein stiller TZ-Versatz verschiebt das Fenster unbemerkt. DST-Wechsel und „laufend = faktisch endlos bei Retry“ sind ungeklärt.

**Auth.** Ad-hoc-Annahme (ungenau): pCloud/rclone-Zugang läuft über OAuth/Token, Ablaufmonate. Nach Ablauf muss es einen Re-Auth-Pfad geben, der **kein Image-Rebuild** erfordert und `.env`/`rclone.conf` außerhalb des Images hält (bereits als Sicherheitsbefund notiert). Queue soll bei fehlender Auth **pausieren statt error-spammen**.

**Lizenz/Abhängigkeit.** rclone (MIT, Go-Binary) ist bereits vorhanden — kein neuer Code-Dependency. Für die schlichte Gate-/Zeitfenster-Logik (soft-cutoff, „nach Leerlauf“) reicht die Python-Stdlib (`threading.Event`/`sched`/`time`); **APScheduler (MIT) ist für diese Anforderung Overhead** und ein vermeidbarer neuer Dependency. Falls der Bauplan doch einen Scheduler einführt: exakte Version+Lizenz verifizieren, per `requirements`-Lock/Hash pinnen und Gate-A2-Worker-Image nachziehen (Klasse-B-Go), sonst verzichten.

**Tag-2-Wartungslast (Einzelbetrieb).** (g) Token-Re-Auth nach Monaten: Alex braucht einen dokumentierten Ein-Punkt-Pfad + Tooltip, nicht Container-Edit. (h) Backup/Restore-Bruch: `sync_ledger.json` + Ticket-State vs. tatsächliche Outbox-Dateien vs. Zielbestand sind drei getrennte Wahrheiten; Restore einer Wahrheit ohne die anderen → „meint gesynct, ist es nicht“ oder Voll-Re-Kopie. Robustheitsthese: **das Zielverzeichnis (mit Größe/Checksumme) ist die Quelle der Wahrheit, der Ledger nur caches/optimiert daraus** — dann überlebt ein Restore.

## Empfehlung (klar, mit Dissens daneben)

1. **Modell A** (persistente unabhängige Sekundär-Tickets mit `outbox_path` + `parent_job_id`) ist architektonisch sauberer für genau den Schmerz (Slot früh frei, Sekundär langsam/unabhängig retrybar, Token-Ablauf je Ticket ohne Primär-Vergiftung). **Bedingung:** Lösch-Kaskade/Waisen-Handling und explizite Retention-Verknüpfung („ausstehendes Sekundär-Sync blockiert Cleanup“) werden in dieser Welle mitgelöst. Wird das verweigert, ist **Modell B** (States im selben Job) die risikoärmere Zwischenlösung — Retention bleibt dann natürlich am Job hängen.
2. **Default-Modus NICHT „sofort parallel“.** Empfehlung Default „nach Hauptwarteschlange-Leerlauf“, optional Zeitfenster-Modus. „Sofort parallel“ nur als **1-Klick-Override pro Job** („Sekundärziel jetzt hochladen“), damit der 1-Slot-+1-Slot-Schutz nicht standardmäßig unterlaufen wird.
3. **Einstellungsort:** Pipeline-Verhalten (Modus, Zeitfenster, Outbox-Threshold) in **Tab3 Verarbeitung & Ansicht**; das bestehende Threshold-Feld neben dem neuen Modus. Per-Target-Kippschalter („dieses Ziel dekoppelt hochladen?“) in **Tab1 Speicherzielkarten**. Vermeiden: Einstellungen über Tab1+Tab3 zerstreuen.

## Dissens / Gegenargumente zu meiner eigenen Empfehlung

- *Für „sofort parallel“ spricht:* der Nutzer will Sekundär-Kopien zeitnah los sein; „nach Leerlauf“ kann bei Dauer-Betrieb nie greifen. Fair — daher der 1-Klick-Override statt eines reinen Settings-Verbots. Override muss aber sichtbar den Platten-Aspekt (ffmpeg+rsync parallel) zumindest bewusst machen.
- *Für Modell B spricht:* ein mentales Objekt, keine Waisen, Retention „umsonst“. Gegenargument: B verkoppelt Primär-Abschluss und Sekundär-Fortschritt im selben Objekt, macht unabhängiges Retry/Pause je Ziel schwerer, und Startup-Recovery würde den ganzen Job auf Sekundär-Fehler stürzen. Es ist ein Trade-off Komplexität-gegen-Sauberkeit, kein klarer Sieger.

## Offene Fragen & Prüfhinweise für den Bauplan (Informations-Checks, kein Stopp)

Diese Prüfaufträge sind **normale** Host-Code-Verifikationen (fakultativ, lösen keinen Freigabe-/Informationsstopp aus) und sollten in den technischen Zuschnitt/Bauplan einfließen:

1. `cleanup.py:L168-219` + `processor.py:L226-275, L1020-1150`: Zählt ein **geplantes, noch nicht gestartetes** Sekundär-Target als „aktiv“ (blockiert Cleanup/retained-originals)? Konkret: wird bei „finalisiert retained originals“ über alle Targets iteriert, auch wenn Sekundär dekoppelt noch aussteht?
2. `jobs.py:L1416-1447`: Welche Zustände liegen heute in `ACTIVE_STATUSES`; würden neue Sekundär-Stati dort landen und am Startup als error markiert statt requeued?
3. `gui/core/transfers.py`: Idempotenz-Prüfung — Existenz only vs. Größe/mtime/Checksumme/Efolgs-Flag für rsync und rclone?
4. `jobs.py:L1399-1413` (Leeren) + Queue-Liste: existiert ein Lösch-/Waisen-Pfad für Tickets mit `parent_job_id` auf gelöschten Parent?
5. `app.js:L11368-11382` (Badge) + `index.html:L1627`/`processor.py:L1042` (notify_only_end): welche Job-Status zählt der Badge; was umfasst „Ende“ der Benachrichtigung nach Entkopplung?
6. Namens-Konsistenz: UI `copy_to_pcloud` vs. generisches `classifyStorageTarget` in `persistence.py:L185-206` — ist das Sekundärziel immer pCloud oder generisch/mehrfach? Das entscheidet Settings- und Modell-Umfang mit.
7. Zeitzonen-Prüfung: gibt es irgendwo naive `datetime.now()`/`time()` in einem möglichen Zeitfenster-Pfad; Synology-TZ vs. Container-TZ.
8. rclone-Auth-Speicherort + Re-Auth-Pfad (`rclone.conf`/`.env` außerhalb Image, kein Rebuild nötig) — bitte vor Bauplan verifizieren.

## Offener Informationsbedarf

`[advocatus] benötigt:` (nur wirklich entscheidungsrelevante Fehlstellen, ohne die die Empfehlung teils geraten ist):

1. **Klartext-Beschreibung der drei Screenshots** (Queue-Drawer/Ist-Zustand, Speicherzielkarten, Verarbeitungseinstellungen) — ich kann Bilder in diesem Lauf nicht lesen; konkret: Welche Job-Aktionen/Versandstatus zeigt der Drawer heute? Gibt es pro-Ziel schon einen Toggle oder ist pCloud hart verdrahtet? Wo sitzt das Outbox-Threshold-Feld exakt?
2. **Ist das Sekundärziel genau eines (pCloud) oder generisch/mehrfach?** — bestimmt, ob „per-Target dekoppeln“ nötig ist oder ein einzelner Global-Schalter reicht.
3. **Retry-Policy-Oberfläche:** verifizierte Realität, ob es heute schon Retry/Pause-Semantik für Transfers gibt, oder ob diese neu entworfen werden (beeinflusst Aufwand stark).

Soweit nicht entscheidungsrelevant, gilt skopunktuell: **Offener Informationsbedarf: im Übrigen keine.** Alle Zahlen-/Verhaltensannahmen (Token-Ablauf „Monate“, 1+1 Slots, Idempotenz auf Existenz) sind als **Annahmen** markiert und müssen im Code verifiziert werden, bevor sie in den Bauplan als Fakten einfließen.

## Aufruf 2 (Advocatus Resume Stresstest (@advocatus subagent) · ses_d2eeac13dffeqo3JcgMBS84fYt · opencode-go/deepseek-v4-pro)

Ich führe zwei gezielte Stichproben an den risikokritischen Stellen aus (Recovery/Cleanup-Scopes), um die für beide Varianten entscheidende Persistenz-/Neustart-Frage am echten Stand zu verankern — nicht flächig suchen.

Der Recovery-Befund ist bestätigt (alle ACTIVE-Status inkl. neuer persistenter Zustände würden beim Start auf `error` gesetzt). Die `processor.py` liegt nicht unter `gui/core/` — ich lokalisiere sie einmal gezielt, ohne Verzeichnisse zu listen.

`processor.py` liegt unter `gui/workers/`. Ich verifiziere gezielt den Transfer-Handler-Eintritt und die Finalisierungs-/Notify-Logik (für „blockiert nächsten Auftrag" und „prüft gegen alle aktiven Targets").

Ich habe genug verifizierten Stand. Die Stichproben bestätigen den zentralen Befund exakt; nachfolgend das Gutachten.

---

# advocatus — Gegenposition & Welle-2-Pre-Mortem (anonymisiert)

Arbeitsgrundlage: Faktengaket + gezielte Stichproben an `gui/core/jobs.py` (Recovery/Cleanup-Scopes) und `gui/workers/processor.py` (Transfer-Handler, `_finalize_job`, Notify-Eintritt). Kein flächiges Re-Crawling, keine Änderungen, keine Abnahme.

## 1. Advocatus-Beratungsteil (Fehlerklassen & Tag-2-Last)

**Eigenbau-Fehlerklassen der Entkopplung (gleich streng wie Libs):** Die Kernarbeit beider Varianten ist ein neuer Zustandsautomat. Verifizierte Faktenlage: `ACTIVE_JOB_STATUSES = ("queued","running","pausing","paused","cancelling")`, `TERMINAL_JOB_STATUSES = ("done","error","cancelled")` (`jobs.py:18-19`) — **es gibt keinen dritten Bucket.** Drei Systeme hängen ausschließlich an diesen beiden Tupeln: (a) `recover_interrupted_jobs` setzt alle ACTIVE beim Start auf `error` (`jobs.py:1416-1447`); (b) `clear_finished_jobs` entfernt nur TERMINAL (`jobs.py:1399-1413`); (c) `get_claimed_cleanup_scopes` beansprucht Outbox/Inbox **nur** für ACTIVE (`jobs.py:1360` + `_compute_cleanup_scopes_from_snapshots`). Jeder neue Status (`waiting_secondary`, `uploading_secondary`, Ticket-Zustände), der in kein Tupel fällt, landet im Dead-Zone: übersteht den Neustart unverändert (gut fürs Überleben), wird nie aufgeräumt, **und beansprucht keine Outbox-Präfixe** → der Outbox-Wächter (50 GB / Prüfintervall, `03-settings-verarbeitung-ist.png`) darf genau die Dateien wegräumen, die der wartende Transfer noch braucht. Das ist der Kollisions-Pfad Nummer eins beider Entwürfe — kein exotischer Edge-Case, sondern der Standard-Ruhezustand.

Weitere Eigenbau-Risiken: semantische Kollision bei gleichen Namen ist laut Faktenpaket „noch nicht als Policy gesichert" — NAS quarantänisiert via `.medienwerkzeug-trash`, rclone überschreibt/skippt dateibasiert. Das sind zwei **verschiedene** Kollisionssemantiken auf denselben Namen; eine entkoppelte Sekundärspur erhöht das Fenster, in dem beide gleichzeitig auf denselben Namen schauen. Pfad-Normalisierung/Escaping existiert bereits umfangreich (`jobs.py:1230-1347`, `_claim_path_token`, `_rel_under`) — jede Erweiterung um perserverente Ticket-Pfade muss diese Normalisierung erneut korrekt bedienen, sonst Claim-Drift (Ticket beansprucht `Serie/Name`, Wächter sieht `serie/name`).

**Lieferkette/Lizenz:** Eigenbau vs. Bibliothek ist hier kaum strittig — rclone (MIT, vorhanden) und rsync (GPL) werden nicht neu eingeführt. Das eigentliche Lieferkettenrisiko ist das **Docker-Image**: NAS zieht `latest` per `docker compose pull` (Update-Notizen). Ohne Hash/Digest-Pinning ist „das Image zieht das alte erneut" (Update-Notiz) nicht die einzige Falle — `latest` kann auch stille Bibliotheks-/rclone-Änderungen tragen, deren Verhalten die neue Transfer-Sequenz trägt. Zweitens: rclone.conf/Token darf nicht eingebacken werden (realer Befund 30.08.2026) — gerade weil die neue Sekundärspur länger am Cloud-Ziel hängt, wird der Token-Handling-Fehler teurer.

**Tag-2-Wartungslast im Einzelbetrieb (NAS headless):**
- **Token-Ablauf nach Monaten:** Cloud-OAuth-Refresh-Tokens expiren; auf dem NAS gibt es keinen Browser → Re-Auth heißt manueller Re-Auth-Tanz gegen die rclone-Remote. Eine Sekundärspur, die Wochen wartet (deaktiviertes/zu spät reaktiviertes Ziel), failt dann nicht wegen Daten, sondern wegen abgelaufenem Token — und rclone-Exitcodes für Auth-Fehler sind von Dateifehlern **unterscheidbar zu behandeln**, sonst „Retry" dreht gegen tote Auth leer.
- **Container-Re-Auth analog:** jede neue Phase verlängert die Zeit, in der ein halbfertiger Zustand über einen Container-Re-Auth (Image-Neustart) hinweg konsistent bleiben muss.
- **Backup-/Wiederherstellungs-Bruch:** `jobs_state.json` (Jobzustände) und `sync_ledger.json` (`outbox_transfers` pro Datei + `target_id`, `cleanup.py:168-219`) sind zwei getrennte Dateien. Bei der Einzelbetrieb-Sicherung (Settings/`data/`) kann ein Restore beide **inkonsistent** treffen: Outbox im Ledger „synced", Job/Ticket denkt „pending" oder umgekehrt. Variante A vervielfacht diese Kopplung (Ticket + Ledger + gelöschter Hauptjob), Variante B hält sie an einem Job — das ist ein echter Wiederherstellungs-Unterschied.

## 2. Pre-Mortem Vorschlag A (separates persistentes Transfer-Ticket je Sekundärziel)

**Wahrscheinlichste Ausfallursachen in 3 Monaten:**
1. **Claim-Verlust nach `done`:** Hauptjob → `done` → `clear_finished_jobs` entfernt ihn samt seiner Cleanup-Claims. Das neue Ticket existiert, aber sein Status liegt (wie oben) außerhalb ACTIVE → `get_claimed_cleanup_scopes` schützt seine Outbox-Präfixe nicht → Dateien werden weggeräumt, Transfer schlägt später lautlos fehl.
2. **Dangling `parent_job_id`:** Elternteil ist gelöscht; kein Objekt, auf das sich Recovery/UI stützen kann. Mehrere parallele Reste → Waisenkette, kein Sammelstatus „dieser Film ist an Ziel X gescheitert".
3. **„Done" lügt:** `notify_only_end` feuert „Auftrag abgeschlossen", während das Cloud-Ticket noch läuft; der Cloud-Fehler kommt Minuten/Stunden später als separates, leicht übersehbares Ticket (Badge zählt aktive/wartende → Ticket-Flut, nicht „fertig").
4. **Retry-Dead-End:** `retry_job` läuft nur bei terminalen Stati und startet den **monolithischen `process_worker`** auf dem einen Hauptslot erneut — kein eigenständiger Ticket-only-Retry, d.h. ein gescheitertes Sekundärticket zwingt zur Neubearbeitung.

**Frühwarnzeichen:** Badge wächst ohne sichtbare Arbeit; Tickets in „waitend" akkumulieren still; Ledger listet `outbox_transfers` für ein `target_id`, das kein aktiver Claim mehr deckt; Waisen-`parent_job_id`. **Schutzmaßnahmen:** Status-Bucket für Ticket-Zustände **getrennt** modellieren (Claim-relevant ≠ ACTIVE ≠ TERMINAL); Ticket trägt eigene Outbox-Claims unabhängig vom Elternteil; per-Ticket-Retry ohne `process_worker`; Badge/Notify explizit „Sekundär ausstehend" statt „fertig". **Qualitativ:** Wahrscheinlichkeit hoch (Standard-Ruhezustand trifft Claim-Lücke), Schwere hoch (lautloser, verspäteter Datenverlust/Fehlanzeige).

## 3. Pre-Mortem Vorschlag B (ein Job, persistente Phasen `waiting_secondary`/`uploading_secondary`)

**Wahrscheinlichste Ausfallursachen:**
1. **Dieselbe Dead-Zone:** `waiting_secondary`/`uploading_secondary` sind weder ACTIVE noch TERMINAL → Recovery lässt sie stehen (Überleben), aber `clear_finished_jobs` räumt nie und die **Cleanup-Claims** greifen nicht → Outbox-Wächter fegt genau die wartende Phase weg (analog A, hier aber ohne die `done`-Lüge — stattdessen klebt der Job ewig in einer unsichtbaren Phase).
2. **Slot-Doppelbuchung:** „Hauptslot freigegeben, Job aber noch nicht terminal" erfordert explizite Slot-Logik. Fehlt sie, bucht der Haupt-Worker den Slot frei und der nächste Film startet, während der Vorgängerjob noch Outbox + gleiche Serien-/Namen-Claims hält → gleiche-Namen-Kollision (NAS `protect_existing` vs. rclone skip/overwrite) ohne gesicherte Policy.
3. **Kein echter globaler Single-Flight:** „Ein separater einzelner Upload-Worker" muss **Ziel-global** sein — sonst überträgt der Sekundärphasen-Worker parallel zum Sekundärphasen-Worker des nächsten Jobs auf dasselbe Cloud-Ziel (verletzt „höchstens ein Transfer zugleich").
4. **Halbfertiger NAS-rsync ohne Retry:** `run_rsync_with_progress` = 1 Versuch, kein Timeout/Retry. Stirbt der Upload-Worker mitten im rsync, gibt es keinen Auto-Retry; Recovery setzt die Phase (falls ACTIVE-gemappt) auf `error` → kein sauberer „nur Sekundär fortsetzen"-Pfad.

**Frühwarnzeichen:** Job klebt in `waiting_secondary`, im flachen Queue-Panel („neueste oben", `01-queue-panel-ist.png`) nicht sichtbar; Slot-Zähler driftet; zwei Prozesse greifen auf dasselbe Ziel. **Schutzmaßnahmen:** Phasen in die Buckets explizit einsortieren + pro-Phase Recovery-Entscheidung (Überleben bei `waiting`, Fail-loud bei `uploading`); Ziel-globaler Single-Flight-Slot; „Sekundär ausstehend" als eigener sichtbarer Zustand statt stiller Phase; Per-Target-Retry statt monolithischem `process_worker`. **Qualitativ:** Wahrscheinlichkeit hoch (gleiche Claim-/Recovery-Lücke), Schwere mittel-hoch, aber die Fehleranzeige ist ehrlicher (kein falsches „done").

## 4. Urteil A vs. B

Beide teilen **dieselbe nicht verhandelbare Voraussetzung**: die Entkopplung von „Status-Bucket" von „Claim-/Recovery-/Concurrency-Relevanz" plus ein Transfer-only-Retry, das den monolithischen `process_worker` umgeht. Ohne diese Vorarbeit scheitern beide identisch am Outbox-Wächter + Recovery.

- **Verständlicher:** A. Ein eigenständiges Ticket hat einen klaren Lebenszyklus und ist einfacher zu dokumentieren; der Preis ist eine Lüge („Hauptauftrag done") und zusätzliche UI-/Badge-/Benachrichtigungsfläche.
- **Domänen-/Sicherheits-richtiger:** B. Cleanup/Retention bleiben am selben Objekt verknüpft (keine Dangling-Parents, kein Restore-Bruch zwischen Ticket+Ledger verselbstständigt sich), und der Badge lügt nicht. Der Preis ist eine reichere (und damit fehleranfälligere) Phasenmaschine, die die Dead-Zone bei Recovery und Claim zwingend schließen muss.

**Leansatz:** Bevorzugt **die Datenmodell-Idee von B** (ein Job, persistente Phasen, Cleanup am selben Objekt) **kombiniert mit dem von A geforderten** eigenständigen, Ziel-globalem Upload-Worker und einem Transfer-only-Retry. Tendenz B gegenüber A, weil A das Vollständigkeits-Versprechen bricht und die Waisenkette eröffnet — **unter den Bedingungen**, dass (1) die Phasen-Buckets vorab sauber modelliert werden, (2) ein Ziel-globaler Single-Flight-Slot real existiert, (3) „Sekundär ausstehend" sichtbar/notifizierbar ist. Ist man nicht bereit, diese drei Punkte zu bauen, ist A die ehrlichere Rückfalloption *nur*, wenn der „done"-Status des Hauptjobs in UI/Notify als „Hauptspur fertig, Sekundär läuft" umgedeutet wird — sonst täuscht A aktiv.

## 5. Domänen-Risiken (Beurteilung)

- **Outbox/Kollision:** Höchstes Risiko = Claim-Lücke neuer Status (s.o.) + ungesicherte Gleicher-Name-Policy zwischen `protect_existing` und rclone skip/overwrite. Beide Varianten vergrößern das Überschneidungsfenster. Nicht durch bloßes „Ticket anlegen" lösbar.
- **Neustart:** Zentraler Befund: `recover_interrupted_jobs` pauschalisiert ACTIVE→error; neue persistente Zustände brauchen eine **explizite, begründete** Recovery-Entscheidung je Status, plus Konsistenz `jobs_state.json`↔`sync_ledger.json`.
- **Retry:** Heutiges `retry_job` (nur terminal, monolithischer `process_worker`, 1 Versuch NAS-rsync ohne Timeout/Retry) ist für entkoppelte Sekundärspur unbrauchbar; Per-Target-/Per-Ticket-Retry mit Teilergebniserhaltung ist Pflicht, sonst „ein Ziel gescheitert" erzwingt Voll-Neubearbeitung.
- **Badge/Leeren/Notification:** Badge zählt aktive/wartende; separate Tickets (A) blähen ihn, stille Phasen (B) verschwinden aus ihm. `notify_only_end` ist an das **Job-Ende** gebunden (`_finalize_job` → `trigger_job_notifications(..., is_end_of_job=True)`): dessen Semantik muss für „Sekundär ausstehend" neu definiert werden. „Leeren" (Queue geleert) muss für persistente Tickets klären, ob es Sekundärtickets mitlöscht oder nur die Hauptwarteschlange.
- **Auth/Outbox-Druck:** Cloud-OAuth-Token-Expiry nach Monaten auf headless NAS; Auth-Fehler-Exitcodes getrennt von Dateifehlern auswerten. Outbox-Wächter (50 GB, 30 min) interagiert mit ungeschützten (Nicht-ACTIVE) Claims → Datenverlust-Risiko wird durch die Wartezeit der Sekundärspur größer.
- **Zeitfenster:** Tokens laufen während langer Wartezeiten ab; Soft-Cutoff („laufender Artikel beendet, kein neuer") bezieht sich heute auf den Hauptslot — eine außerhalb des Slots laufende Sekundärspur muss definieren, ob der Cutoff sie mitbetrifft (sonst startet die Sekundärspur zu Zeitpunkten, die der Cutoff eigentlich verhindern wollte, z. B. NAS-Parallel-Last).
- **Dependency:** Die Abhängigkeit liegt nicht in neuer Code-Bibliothek, sondern in (a) nicht-Pinning des `latest`-Images auf dem NAS, (b) rclone/rsync-Versionen im Image, (c) nicht-eingebackene Secret-Handhabung (`rclone.conf`/`.env`/`settings.json`), (d) zwei Kollisions-Semantiken (rsync `protect_existing` vs. rclone skip/overwrite) auf denselben Zielnamen.

## 6. Offene Fragen & Prüfhinweise für den Bauplan (normale Prüfaufträge, nicht „Raten")

1. Vor dem Bauplan im Code verifizieren, ob ein neuer Ticket-/Phasenstatus in `get_claimed_cleanup_scopes`, `recover_interrupted_jobs` und `clear_finished_jobs` jeweils explizit einsortiert wird — andernfalls Dead-Zone/Outbox-Verlust (höchste Priorität).
2. Prüfen, ob der „separate Upload-Worker" **Ziel-global** als Single-Flight realisierbar ist (nicht pro Job), weil sonst parallele Cloud-Transfers entstehen.
3. Klären, ob ein Transfer-only-Retry-Pfad existiert oder ob weiterhin nur der monolithische `process_worker`-Retry greift; ggf. Teilergebnis-/Ledger-basierter Resume definieren.
4. `notify_only_end`/Badge auf „Sekundär ausstehend" statt „done" umstellen und Semantik von „Leeren" für persistente Tickets festlegen.
5. rclone-Remote-Token-Re-Auth-Flow für headless NAS dokumentieren; Auth- vs. Dateifehler-Exitcodes trennen.
6. Gleicher-Name-Kollisions-/Versionspolicy (`protect_existing` vs. rclone-Überschreiben) vor Entkopplung sichern — sonst wird die Rennbedingung schlimmer.

## Offener Informationsbedarf

Keine entscheidungsrelevanten Lücken, die eine Empfehlung erzwingend raten ließen: Die verifizierten Status-Buckets, Recovery-, Claim-, Retry-, Notify- und Kollisionsfakten genügen, um beide Varianten gegeneinander zu stellen und den Leansatz zu begründen. Die oben gelisteten Punkte sind verifizierbare Prüfaufträge am Code, keine fehlenden Fakten, die das Urteil kippen. `Offener Informationsbedarf: Keine.`
