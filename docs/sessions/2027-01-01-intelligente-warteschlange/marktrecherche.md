# Markt-, Architektur- & UX-Recherche: Intelligente Warteschlange & entkoppelter Zweitspeicher-Upload

**Session:** `2027-01-01-intelligente-warteschlange`
**Erstellt durch:** Host-Agent (Vorab-Dossier für `Modus: beratung` mit `Stresstest: ja`; externe Quellen als untrusted Fakten paraphrasiert/destilliert)

---

## 1. Fragestellung & Ausgangspunkt

Im Medienwerkzeug durchläuft heute jeder Auftrag Metadaten, Konvertierung (`ffmpeg`), Speichern auf dem primären Ziel (`NAS` via `rsync`) und den Upload auf ein zweites Speichermedium (`pCloud` / generisches Cloud-Ziel via `rclone`) in einer einzigen blockierenden Kette. Da global nur **ein** `job_queue_worker`-Thread Aufträge nacheinander abarbeitet, wartet bei mehreren Filmen der nächste Film komplett (wird weder konvertiert noch aufs NAS kopiert), bis der langsame Cloud-Upload des vorherigen Films zu 100 % beendet ist.

Ziel der Recherche:
1. Wie lösen etablierte Medien-, Download- und Backup-Pipelines den **Parallelbetrieb** zwischen schneller lokaler Aufbereitung/Primärablage und langsamem Sekundär-/Cloud-Transfer, ohne lokale Festplatten (NAS-I/O) zu überlasten?
2. Was sind bewährte **Zeitfenster- / Leerlauf-Mechanismen** (z. B. Nachtbetrieb) und deren typische Alltags- & UX-Fallen?
3. Wo und wie werden solche Regeln in der Oberfläche verankert (Einstellungen vs. Schnellzugriff in der Warteschlange)?

---

## 2. Reale Vergleichslösungen & Best-Practice-Muster (4 Referenzsysteme)

### A. FileFlows / Tdarr + SABnzbd (Self-Hosted Media-Pipelines)
- **Architektur-Muster („Intermediate Staging / Zwei-Stufen-Handoff“):** Erfolgreiche Self-Hosted-Setups trennen strikt zwischen (1) der lokalen Aufbereitung in einen Zwischenordner (*Staging / Outbox*) samt schnellem Import in die lokale Medienbibliothek (Emby/Jellyfin/Plex sofort bedienbar) und (2) nachgelagerten, zeit- oder ressourcengesteuerten Transfer-/Archiv-Schritten.
- **Ressourcen-Trennung:** CPU/VAAPI-Transcodierung (`ffmpeg`) und langsamer WAN-Upload (`rclone`) nutzen völlig unterschiedliche Engpass-Ressourcen (GPU/CPU vs. Internet-Upstream) und lassen sich hervorragend parallelisieren (`1` lokaler Verarbeitungs-Slot + `1` Hintergrund-Upload-Slot). Dagegen führt gleichzeitiges `ffmpeg`-Schreiben und großes lokales `rsync`-Kopieren auf denselben NAS-Festplatten häufig zu Kopfbewegungs-Stau (*Disk I/O Thrashing*) und ruckelnden Medienserver-Streams.
- **Zeitfenster-Verhalten (*Soft-Cutoff*):** Wenn ein Nachtfenster (z. B. `01:00–07:00`) um `07:00` endet, brechen Tdarr/FileFlows laufende Datei-Operationen standardmäßig **nicht** hart mitten in der Datei ab, sondern lassen das gerade laufende Element fertigstellen (*Soft-Drain*) und starten danach lediglich kein neues Element mehr.

### B. Synology Cloud Sync & Synology Hyper Backup (NAS-Praxis & bekannte UX-Fallen)
- **Hyper Backup als warnendes Beispiel für Ein-Spur-Blockade:** Mehrere Backup-Tasks teilen sich in Hyper Backup eine einzige streng sequenzielle Warteschlange ohne Überholspur — dauert ein Cloud-Upload Tage, blockiert er alle nachfolgenden Jobs, und es fehlt ein nativer Zeitfenster-Pausierer.
- **Cloud Sync (Zeitfenster + Einzeldatei-Abschluss, aber Neustart-Falle):** Cloud Sync bietet ein Zeitplan-Raster (*Aktiv* vs. *Ausgesetzt*) und stellt beim Wechsel auf *Ausgesetzt* die laufende Einzeldatei noch sauber fertig. Zwei dokumentierte UX-Schmerzpunkte aus der Synology-Praxis:
  1. **Verlust des Pause-Zustands bei Neustart:** Ein manuell pausierter Sync läuft nach einem NAS- oder Dienst-Neustart ungefragt wieder an.
  2. **Fehlende Einzel-Übersteuerung:** Nutzer können aus einer wartenden Liste heraus nicht unkompliziert sagen *„Diesen einen Ordner jetzt sofort vorziehen/hochladen“*.

### C. qBittorrent („Alternative Speed Limits“) & Arq Backup / Duplicacy vs. Backblaze
- **Zwei-Ebenen-Bedienung (Einstellungen + 1-Klick-Override im Arbeitsbereich):**
  - *qBittorrent* trennt die Grundregel (Zeitplan in den Einstellungen) vom Alltags-Schnellschalter (1-Klick-Toggle direkt in der Status-/Queue-Leiste).
  - *Backblaze Personal* gilt in UX-Diskussionen als klassisches Negativbeispiel für Frust bei Hintergrund-Uploads: Manuelles Pausieren ist unintuitiv und wird vom Programm eigenmächtig aufgehoben, während Nutzer sich explizite, verlässliche Zustände wünschen (*„Bis zum nächsten Nachtfenster pausiert“*, *„Jetzt sofort starten“*).
  - *Duplicacy / Restic + rclone:* Setzen auf dateibasierte Idempotenz — wird ein Lauf unterbrochen, überspringt der nächste Lauf bereits vollständig hochgeladene Dateien im Zielordner sofort.

### D. `rclone` als bestehendes Transfer-Fundament im Medienwerkzeug
- Im Medienwerkzeug laufen Sekundär-/Cloud-Uploads bereits vollständig über `rclone` (`copy_to_cloud_target` in `gui/core/transfers.py`).
- `rclone copy` arbeitet inhärent inkrementell/idempotent auf Dateiebene (Größe/Zeitstempel/Checksumme) und unterstützt ~70 Speicher-Backends generisch über `rclone_remote` (pCloud, Google Drive, S3, SFTP, zweites NAS per SMB/WebDAV …).

---

## 3. Destillierte „Table Stakes“ vs. unnötiger Ballast (Bloat)

### Table Stakes (unverzichtbar, damit die Lösung im Alltag rund und sicher ist)
1. **Keine Blockade der Hauptspur:** Sobald ein Film oder eine Serie in der Outbox fertig aufbereitet und auf das primäre NAS-Ziel kopiert ist, ist der Titel für Emby bereit und der nächste Auftrag startet sofort — unabhängig davon, ob der Zweitspeicher-Upload sofort parallel läuft oder auf die Nacht wartet.
2. **Abstraktion vom Namen „pCloud“:** Die Logik darf nicht hart an `id == "pcloud"` kleben, sondern muss für jedes aktivierte Sekundär-/Backup-Speicherziel aus `storage_targets` greifen (Vorbereitung/Synergie mit `ROADMAP #1`).
3. **Neustart-Festigkeit (`jobs_state.json`):** Aufgeschobene oder wartende Zweitspeicher-Uploads dürfen bei einem Container-Update oder App-Neustart **nicht** (wie heute in `recover_interrupted_jobs()`) pauschal als *„Fehler: unerwarteter App-Neustart“* abgebrochen werden, solange ihre fertigen Quelldateien unversehrt in der Outbox liegen. Ebenso muss eine manuelle Pause der Zweitspur einen Neustart überleben (oder klar kommuniziert sein).
4. **Mechanischer Outbox- & Aufräum-Schutz:** Solange für einen Outbox-Ordner noch ein Zweitspeicher-Transfer offen, aufgeschoben, pausiert oder fehlgeschlagen ist, muss `cleanup.py` („Medienpfade bereinigen“) diesen Outbox-Pfad zwingend sperren (`claimed`), damit die Quelle für den Nacht-Upload niemals versehentlich vorab gelöscht wird.
5. **1-Klick-Steuerung direkt im Warteschlangen-Panel:** Im Slide-out-Panel `#queue-panel` muss sofort erkennbar sein, *warum* ein Zweitspeicher-Upload wartet (z. B. *„Auf NAS fertig · Zweitspeicher geplant ab 01:00 Uhr“* oder *„Wartet auf Leerlauf“*), inklusive **„Jetzt hochladen“**-Knopf (einzeln oder für alle aufgeschobenen Uploads).
6. **Sichtbarkeit des Outbox-Puffers:** Da aufgeschobene Filme bis zum Nacht-Upload in der Outbox (`/media/Output`) liegen bleiben, muss das Zusammenspiel mit dem vorhandenen *Speicherplatz-Wächter für Arbeitsordner* (`folder_monitor_outbox_threshold_gb`) bedacht werden.

### Bewusster Verzicht (Bloat vermeiden)
- Kein 7-Tage-Stundenraster-Kalender (ein schlichter Modus-Wähler: *Sofort parallel im Hintergrund* / *Im Leerlauf nach Hauptwarteschlange* / *Festes Zeitfenster HH:MM–HH:MM*, ggf. kombiniert, deckt den Heim-NAS-Alltag komplett ab).
- Keine parallelen `ffmpeg`-Jobs und kein gleichzeitiges `ffmpeg` + großes `rsync` auf dem NAS im Default (vermeidet Festplatten-Stau).
- Kein externer Task-Broker (kein Redis/Celery/SQLite-Nebenspeicher).

---

## 4. Bibliotheks- & Lizenz-Check (Compliance nach `docs/kreativteam.md` §1)

| Komponente / Option | Lizenz | Einsatzzweck & Bewertung |
| :--- | :--- | :--- |
| **Python Stdlib** (`threading`, `queue`, `datetime`, `time`) + bestehendes `persistence.py` (`jobs_state.json`, `sync_ledger.json`) | PSF / Eigenbau im Bestand | **Favorit für Worker & Zeitfenster-Check:** Ein dedizierter `secondary_transfer_worker`-Thread mit `threading.Condition` + reinem Uhrzeit-/Leerlauf-Prädikat (`is_in_time_window(now, start, end)`) benötigt ~40 Zeilen klaren Python-Code, 0 neue Abhängigkeiten, keinen zweiten Job-Store und kein neues Gate-A2-Worker-Image. *(Achtung bei Eigenbau: Mitternachts-Überlauf z. B. `23:00–06:00`, Container-Zeitzone `TZ` vs. UTC und Sommer-/Winterzeit-Übergänge sauber testen!)* |
| **`APScheduler`** (PyPI) | **MIT** (lizenz-sauber) | Etablierte Python-Scheduling-Bibliothek mit `BackgroundScheduler` und `CronTrigger`. Für reine „Darf der Transfer-Worker gerade ziehen?“-Fensterlogik tendenziell Overkill (bringt eigenen Lebenszyklus & eigenen JobStore neben `jobs_state.json` mit), wäre aber bei komplexen Cron-Regeln lizenzrechtlich unbedenklich. |
| **`schedule`** (PyPI) | **MIT** (lizenz-sauber) | Schlanker In-Memory-Intervall-Runner ohne eigene Persistenz oder Thread-Pool; bietet gegenüber einer Stdlib-`Condition`-Schleife kaum Mehrwert für Start-/Stopp-Zeitfenster. |
| **`rclone`** (CLI im Container/Host) | **MIT** (bereits im Bestand) | Bestehendes Transfer-Werkzeug in `gui/core/transfers.py` (`copy_to_cloud_target`). Keine Lizenzänderung. |

*Hinweis zu UI-Referenzen:* Mobbin MCP war in dieser Session planbedingt nicht aktiv (`requires a paid plan`, keine fremden Assets geladen oder gespeichert). Für die UI-Bewertung durch `grafiker`, `produktberater` und `scout` wurden stattdessen **4 PII-freie Live-Screenshots der eigenen Medienwerkzeug-Oberfläche** mit rein synthetischen Beispieldaten erzeugt (siehe `screenshots/`).
