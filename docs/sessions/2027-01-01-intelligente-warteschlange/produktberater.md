<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d2ef12718ffeqIspUiJ2r8yCBu | Rolle: produktberater | Session: ses_d2ef08bd2ffeygoDwkMkaZ1gsa | Modell: opencode-go/claude-haiku-5-5 -->

# Beratungsbeitrag: Intelligente Warteschlange (Welle 1, Modus `beratung`)

**Kurzfassung:** Das Problem ist real und sichtbar: Im Warteschlangen-Panel steht bei „Interstellar" wörtlich „blockiert nächsten Auftrag", weil der pCloud-Upload im Job hängt und der nächste Film warten muss. Ich empfehle, den Secondary-Upload aus dem Job herauszulösen und als persistentes Transfer-Ticket pro Datei und Ziel zu führen, mit genau einem Transfer-Slot. Der MVP umfasst nur: Entkopplung, Sofort-Upload mit 1-Klick-Pause, klare Spuren im Panel und einen Neustart, der nichts mehr auf „Fehler" kippt. Zeitfenster, Leerlauf-Erkennung und Kalender kommen nicht in den MVP.

## Rollen-Beiträge

**produktberater:** Alex' Kernfrage („Job mit Tickets" oder „Job mit zweistufigem Status") entscheidet sich an einer Frage: Soll ein Film als „fertig" gelten, sobald er lokal verarbeitet und auf dem NAS ist? Ich sage ja. Die Arbeit ist dann erledigt, und die Cloud-Kopie ist ein Nachgang mit eigener Lebensdauer. Das passt zum Dossier-Muster „Outbox ist Handoff".

**advocatus (Stresstest):**
- *Modell B (ein Job, zweistufiger Status)* wirkt einfacher, behält aber das Kernproblem: Der Job läuft weiter, solange der Upload läuft, und der Worker bleibt belegt. Zudem bleiben Pausieren und Abbrechen mehrdeutig („pausiert der Job oder der Upload?").
- *Modell A (Job endet, Tickets übernehmen)* hat ein Risiko: Wenn das Ticket nicht sauber an die Aufräum-Logik gebunden ist, wird die Outbox-Datei zu früh gelöscht. Das ist der schlimmste denkbare Fehler. Die bestehende Regel „erst löschen, wenn alle aktivierten Ziele bestätigt sind" muss unverändert gelten.
- Mehr als ein Transfer-Slot ist unnötig und gefährlich (Bandbreite, rclone-Rate-Limits, Auth-Stürme). Das bestätigt das Dossier.
- Eine neue Tabelle ist unnötig. Das bestehende `sync_ledger.json` (`outbox_transfers` pro Datei/Ziel) *ist* bereits das Ticket-Register. Es muss nur um Status (wartet / läuft / pausiert / wartet auf Anmeldung / fertig / Fehler) erweitert werden.
- Die Kosten-Frage: Jede Erweiterung der Zustände zieht Aufräum-Logik (`cleanup.py`) und Scope-Claims (`jobs.py`) mit. Das ist der eigentliche Aufwand, nicht die UI.

**grafiker:** Das Panel zeigt heute pro Job eine Phasenkette mit Pausieren/Abbrechen-Buttons. Nach der Entkopplung wären zwei Spuren ehrlicher: „Verarbeitung" (Metadaten, Konvertierung, NAS) und „Übertragung" (pCloud, je Ziel eine Zeile mit eigenem Status). Die Buttons heißen dann „Verarbeitung pausieren" und „Übertragung pausieren". Das Badge zählt nur Dinge, die Alex handeln muss (Fehler, Anmeldung nötig), und wird nicht bei jedem laufenden Upload rot oder pulsierend. Zur Designsprache: `docs/designsprache.md` fehlt. Ich habe mich nur an den drei Screenshots orientiert. Es werden keine fremden Assets oder Designs empfohlen; vorhandene Inline-Icons und Statusfarben reichen.

**scout (Markt-Referenzen aus dem Dossier):**
- FileFlows/Tdarr: Zwei-Spur-Muster und Worker-Slots. Übernehmen: getrennte Verarbeitungs- und Übertragungsspuren. Nicht übernehmen: Worker-Pools und Node-Cluster.
- SABnzbd: Pause/Resume als globaler Schalter mit Grund-Anzeige. Übernehmen: 1-Klick-Pause.
- Synology Cloud Sync / Hyper Backup: Persistente Zustände je Ziel und Neustart-Wiederaufnahme. Übernehmen: Ticket-Zustände überleben Neustarts.
- qBittorrent: Zeitplan-Einstellungen sind schnell unübersichtlich. Das stützt „kein Kalender im MVP".
- Arq/Duplicacy/Backblaze: Sichern erst nach Vollständigkeit, Wiederaufnahme nach Unterbrechung. Stützt die Outbox-Schutz-Regel.

## Empfehlungen und Trade-offs

**1. Modell: Job endet nach lokal + NAS, Secondary-Upload als persistentes Ticket.**
- Empfehlung: Modell A.
- Begründung: Entkoppelt Queue-Semantik und Upload-Dauer. Nutzt das vorhandene Ledger.
- Trade-off: Aufräum- und Claim-Logik muss angepasst werden (höherer Eingriff). Reversibel, wenn man beim bisherigen Verhalten bleibt.
- **Alex-Entscheidung:** Soll ein Job als „fertig" gelten, sobald NAS bestätigt ist, und Cloud-Uploads danach eigenständig weiterlaufen?

**2. Upload-Modus: Sofort, ein Slot, mit globaler Pause.**
- Empfehlung: MVP nur „Sofort (1 Slot)" plus „Pausiert".
- Leerlauf-Erkennung: auf macOS unzuverlässig, nicht im MVP.
- Festes Zeitfenster: ein einfaches Fenster ist später möglich; ein Wochenkalender ist ausgeschlossen (Dossier, Alex' Vorgabe).
- **Alex-Entscheidung:** Reicht dir der Sofort-Modus mit Pause für den Start?

**3. Einstellungsort: Pro Speicherzielkarte nur „Aktiv" und Ziel-Reihenfolge; Slot-Anzahl und Pause global.**
- Begründung: Die Slot-Regel gilt für alle Ziele zusammen (ein Slot). Eine Pro-Karte-Einstellung würde Konflikte erzeugen. Die Karten zeigen schon heute pro Ziel „Aktiv" und sind daher der richtige Ort für Ziel-Optionen.
- Trade-off: Wer pro Ziel pausieren will, braucht später eine Erweiterung.

**4. Assistent-Checkbox mit geplantem Status.**
- Empfehlung: Neben der Checkbox „Nach pCloud übertragen" eine Zeile „geplant, startet nach Verarbeitung". Das ist Klartext ohne neue Logik.

**5. Queue-Panel und Badge.**
- Zwei Spuren (Verarbeitung / Übertragung) mit je einem Pause-Button.
- Badge zählt nur Aufmerksamkeitsfälle; Fortschritt bleibt im Panel.

**6. Stdlib vs. APScheduler.**
- Empfehlung: Stdlib (`threading` plus bestehendes Ledger). Für einen Slot und ohne Zeitpläne braucht es keinen Scheduler.
- APScheduler erst prüfen, falls Zeitfenster später kommen. Lizenz und Version: nicht aus dem Gedächtnis angenommen; laut Dossier bitte am Paket prüfen, bevor es eingesetzt wird.

## Alltagsfälle (Tag-2-Betrieb)

- **Outbox voll:** Vor Start einer neuen Verarbeitung Speicherplatz prüfen (der Wächter in Tab 3 ist dafür der richtige Ort). Neue Verarbeitung anhalten mit klarer Meldung; nichts stillschweigend hängen lassen.
- **Auth abgelaufen (pCloud):** Ticket-Status „wartet auf Anmeldung", kein Fehler-Alarm, kein automatischer Retry-Sturm. Nach Neu-Anmelden ein 1-Klick „Fortsetzen".
- **Neustart / Update:** Heute setzt `recover_interrupted_jobs()` alle aktiven Jobs inkl. `queued` auf Fehler. Das ist die größte Tag-2-Falle. Quick Win: `queued` bleibt `queued`, laufende Tickets werden auf „wartet" zurückgesetzt. Offen: Ist der rclone-Upload nach Abbruch idempotent? (Prüfen.)
- **Erneute Verarbeitung / Kollision:** Ticket-Schlüssel = Datei + Ziel + Größe/Änderungszeit. Unverändertes bereits bestätigtes Ziel wird übersprungen. Geänderte Datei erzeugt neues Ticket, das alte wird als ersetzt markiert. Nie still überschreiben; bei gleichem Zielnamen mit anderem Inhalt nachfragen.
- **NAS offline (Screenshots zeigen „OFFLINE"):** Der NAS-Transfer ist ebenfalls ein Ticket. Die Outbox hält, bis das NAS wieder da ist.

## MVP-Scope

**Table Stakes:** Entkopplung mit einem Transfer-Slot; 1-Klick Pause/Fortsetzen; Neustartfestigkeit (queued bleibt queued); Outbox-Schutz (keine Löschung ohne alle bestätigten Ziele); klare Fehlertexte.

**Unnötiger Ballast:** Wochenkalender, externer Broker (Redis/Celery), parallele ffmpeg- oder rsync-Läufe, mehrere Upload-Slots, Drag-and-drop-Priorität.

**Phasen-Vorschlag:**
1. Recovery-Fix (`queued` bleibt; Quick Win, unabhängig).
2. Entkopplung + Ticket-Status im Ledger + ein Transfer-Slot.
3. Panel-Spuren, Badge, Assistent-Status.

## Offener Informationsbedarf

Keine, die meine Empfehlung umkippen würde. Die oben genannten Entscheidungen (Job-Ende bei NAS-Bestätigung, Sofort-Modus als Start) sind Alex' Entscheidungen und fließen in den Bauplan ein, sobald Alex sie trifft.

## Prüfhinweise für den Bauplan

- Prüfen, ob der Job-Worker bei `processor.py` den Transfer-Thread mit verpflichtendem join (L3460-3461, L4446-4447) rein entkoppeln lässt, ohne Inbox-Aufräumen zu brechen (`processor.py` L226-275, L1020-1150).
- `cleanup.py` L168-219 und `jobs.py` L1213-1362: Ticket-Status in Scope-Claims einbinden, ohne Löschung zu früh auszulösen.
- `jobs.py` L1416-1447: Recovery-Regel für `queued` und laufende Tickets.
- Rclone-Wiederaufnahme nach Abbruch: Idempotenz am echten Befehl prüfen.
- `copy_to_pcloud` ist in einigen UI-Schaltern noch hartcodiert; vor dem Ausbau auf `storage_targets` umstellen.
- Notification `notify_only_end` (processor L1042, index.html L1627) an die neuen Endzustände anpassen.
- Handtest: Der Screenshot-Zustand zeigt NAS OFFLINE. Für einen Handtest braucht es Demo-Daten mit aktivem NAS-Zustand.

**Für Alex zur Entscheidung (Empfehlung: Modell A, Sofort-Modus, Stdlib):**
- Soll ein Job als fertig gelten, sobald NAS bestätigt ist?
- Reicht der Sofort-Modus mit Pause für den Start?

Dateien geschrieben: keine.

<details>
<summary>Technische Details & Belege</summary>

- Kein Repo-Re-Crawl. Gelesen: Faktenpaket, Screenshots `01-queue-panel-ist.png`, `02-settings-speicherziele-ist.png`, `03-settings-verarbeitung-ist.png`.
- `docs/ABLAUFPLAN.md` und `docs/designsprache.md` nicht vorhanden (laut Faktenpaket); nicht gelesen.
- Code-Fakten übernommen aus dem Faktenpaket, nicht eigenständig verifiziert.
- Lizenzen (FileFlows, Tdarr, SABnzbd, APScheduler, schedule, rclone): nicht geprüft, daher keine Aussage dazu.
- Keine neuen fremden Assets oder Code-Vorschläge.

</details>
