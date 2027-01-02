## Alex' Entscheidung zu `informationsbedarf.md` (`## B.`) liegt vor — jetzt direkt `synthese.md` schreiben!

Alex hat das empfohlene Paket wörtlich bestätigt:
- **Alex' Zitat:** *„Ja super. Wie empfohlen fortsetzen“*
- **Damit sind alle 3 offenen Produkt-/Richtungsfragen entschieden:**
  1. **Wartegruppe (`waiting_secondary`):** Ab **2 oder mehr** wartenden Sekundär-Uploads standardmäßig **zugeklappt** als eigene Sammel-Karte im Listenkörper (`#queue-list`) mit Zähler + konkretem Wartegrund / nächstem Zeitfenster im Kopf (inkl. Klartext-Fallback *„Upload bereit — startet in Kürze“*, falls `wait_reason` unmittelbar vor dem Worker-Claim leer ist). Bei nur **1** wartenden Film bleibt er direkt als schlanke Einzelkarte offen (kein unnötiger Extra-Klick). Aktive Uploads, Fehler, `auth_required` und manuell pausierte Jobs (`paused_secondary` / `pausing_secondary`) werden **niemals** eingeklappt.
  2. **Status-Abzeichen (Form + Farbe) & Abbruch vs. Fehler:** Einzeiliger Titel mit sauberem `…`-Ellipsis + festes seitliches Status-Symbol (`flex-shrink: 0`) statt langer Großbuchstaben-Statuswörter, genau **eine** ruhige Erklärzeile darunter, und 4-Kasten-Pipeline nur noch bei aktiven Läufen und Fehlerfällen (entfällt bei `done` sowie `waiting_secondary` / `paused_secondary`). Bewusster Nutzer-Abbruch (`cancelled`) wird **Grau mit `⊘`** dargestellt; **Rot (`!` / `✕` / Schlüssel)** bleibt exklusiv für echte Fehler und *„Anmeldung erforderlich“*.
  3. **„Leeren“-Button (`#btn-clear-queue`) & Light-Theme-Kontrast:** Gewohntes Verhalten von `#btn-clear-queue` beibehalten (`done`, `error`, `cancelled` nach Bestätigungsdialog entfernen; laufende & wartende Aufgaben unberührt lassen) und den aufgedeckten Kontrastfehler im hellen Theme (`theme-superfood-light`: weiße Schrift auf hellem Grund bei `.queue-action-btn` / `#btn-clear-queue` / `#btn-close-queue` sowie hartcodierte Dark-Mode-Flächen in `.pipeline-container`) direkt im Warteschlangen-Bereich mitreparieren.

### Ergänzte Host-Code-Fakten zu `informationsbedarf.md` (`## A.` von `[advocatus]`):
- **Kein stummer Hänger ohne Grund:** In `gui/core/jobs.py` (`evaluate_secondary_gate` + `build_secondary_queue_metadata`) ist `wait_reason` bei `waiting_secondary` nur im kurzen Moment `can_start == True && !any_uploading` leer (Fallback: *„Upload bereit — startet in Kürze“*); sonst liefert das Backend immer einen expliziten deutschen Wartegrund + `next_window_label`.
- **Polling & Fokus:** `GET /api/queue` (`gui/api/queue_api.py`) liefert im Ruhezustand deterministische Felder ohne tickenden Server-Timestamp -> Payload-/UI-State-Signatur-Guard + Modul-State für den Klappzustand + Fokus-Restore über `id`/`data-task-id` lösen den 2-Sekunden-Rebuild sauber. `pendingQueueActions` räumt bei Erfolg und Fehler zuverlässig auf.
- **Panelbreite:** `#queue-panel` hat in `gui/static/style.css:2514` `width: 450px` (`max-width: 100vw` mobil).

### Dein Auftrag jetzt (KEINE neuen Subagenten mehr aufrufen!):
- Alle 4 Rollen (`produktberater`, `grafiker`, `scout`, `advocatus`) liegen bereits vollständig vor — rufe **keinen** Subagenten (`produktberater`, `grafiker`, `scout`, `advocatus`, und erst recht niemals `rechercheur`, `repo-operator`, `pr-operator`) erneut auf!
- Fass `informationsbedarf.md` **nicht** an!
- Schreibe jetzt **ausschließlich** die finale Synthese-Datei:
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/synthese.md`
  *(inkl. Kernthesen je Rolle `[produktberater]`, `[grafiker]`, `[scout]`, `[advocatus]`, Einigkeit & Dissens, `## Offene Fragen & Prüfhinweise für den Bauplan` mit `(a)` Alex' getroffenen Richtungsentscheidungen und `(b)` den konkreten Code-Achtungspunkten für den Bauplan, Lizenz-/Referenzhinweisen sowie Executive Recommendation).*
