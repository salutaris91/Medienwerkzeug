## Nachgelieferte Fakten & PII-freie synthetische Screenshots zu `informationsbedarf.md` (`## A.`)

Alle Punkte aus `informationsbedarf.md` (`## A.`) sind hier vollständig am echten Code im Worktree verifiziert bzw. als echte, PII-freie synthetische Lokal-Screenshots abgelegt (`## B.` war `Keine.`):

### 1. Zu `[produktberater]` — Echte PII-freie synthetische Screenshots in `superfood-light` und `amber-warmth`
Beide Screenshots wurden direkt gegen das echte lokale Frontend im Worktree (`index.html` + `style.css` + `app.js` + `secondary_queue_ui.js`, Desktop-Breite `1080 px` mit geöffnetem `400 px` `#queue-panel`) mit rein synthetischen Beispiel-Jobs aller repräsentativen Zustände (`waiting_secondary`, `uploading_secondary`, `done`, `error`, `cancelled`) gerendert:
- **`theme-superfood-light`:**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/screenshots/02-queue-superfood-light-ist.png`
  - **Wichtiger Echt-Befund im Screenshot `02`:** Neben der Titel-Kollision und dem kontrastarmen Pastell-Rosa (`var(--accent)` `#f08aa0` auf Creme bei `HAUPTSPUR FERTIG · UPLOAD LÄUFT`) zeigt sich ein echter Bestands-Kontrastfehler in `superfood-light`: Die sekundären Aktionsbuttons (`.queue-action-btn` wie `Jetzt hochladen`, `Pausieren`, `Upload wiederholen`, `Task wiederholen`) sowie `#btn-clear-queue` (`Leeren`) rendern aktuell **weiße Schrift auf hellem Hintergrund** und sind fast unsichtbar; außerdem nutzt `.pipeline-container` hartcodiertes Dark-Mode-Grau (`rgba(0,0,0,0.25)` + `rgba(255,255,255,0.15)` für übersprungene Schritte). Das sollte die aufgeräumte Lösung in `superfood-light` direkt sauber mitbeheben!
- **`theme-amber-warmth`:**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/screenshots/03-queue-amber-warmth-ist.png`
  - **Echt-Befund im Screenshot `03`:** In `amber-warmth` sind aktiver Upload (`uploading_secondary`, Orange/Amber) und gedämpfte/wartende Töne farblich nah beieinander — die Unterscheidung über klare Icon-Form + Bewegung + aktiven Fortschrittsbalken (WCAG 1.4.1) ist also tatsächlich entscheidend.

### 2. Zu `[produktberater]` — Verifiziertes Echt-Verhalten von `#btn-clear-queue` („Leeren“)
Am echten Code verifiziert (`gui/static/app.js` Zeilen `11274–11292`, `gui/api/queue_api.py` Zeilen `1046–1052`, `gui/core/jobs.py` Zeilen `18–27` und `1691–1705`):
- Klick auf `#btn-clear-queue` öffnet zuerst einen Bestätigungsdialog:
  *„Möchtest du alle abgeschlossenen, fehlgeschlagenen und abgebrochenen Aufgaben aus der Liste entfernen? (Laufende und wartende Aufgaben bleiben erhalten)“*
- Danach ruft `POST /api/queue/clear` im Backend `clear_finished_jobs()` auf.
- `clear_finished_jobs()` entfernt **ausschließlich** Jobs in `TERMINAL_JOB_STATUSES = ("done", "error", "cancelled")` und speichert `jobs_state.json`.
- **Vollständig unberührt bleiben:**
  - alle Hauptspur-Jobs in `ACTIVE_JOB_STATUSES = ("queued", "running", "pausing", "paused", "cancelling")` **und**
  - alle Sekundärspur-Jobs in `SECONDARY_JOB_STATUSES = ("waiting_secondary", "uploading_secondary", "pausing_secondary", "paused_secondary", "auth_required")`.
- Weder aktive noch eingeklappt wartende Sekundär-Uploads noch `auth_required`-Jobs werden durch `#btn-clear-queue` gelöscht.

### 3. Zu `[scout]` — PII-freier synthetischer Screenshot mit 8 wartenden Sekundär-Uploads (Nachtfenster-Stapel)
- **`theme-deep-space` mit 8 wartenden Nachtfenster-Jobs (`02:00–09:00 Uhr`):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/screenshots/04-queue-batch-waiting-ist.png`
  - **Echt-Befund im Screenshot `04`:** Oben in `#queue-secondary-bar` steht kompakt `8 wartend · Ab 02:00 Uhr`, darunter verstopfen jedoch selbst auf `1500 px` Fensterhöhe schon ~4,5 identische ~`240 px`-Großkarten den gesamten Drawer (Filme 1–3 verschwinden komplett unterhalb des sichtbaren Bereichs).

### 4. Zu `[scout]` — Lizenzfakten zu optional genannten späteren Bibliotheks-Kandidaten
- Verifizierte SPDX-Lizenzen (nur als Hintergrund-Fakt für eventuelle spätere `ROADMAP`-Ausbaustufen; für den aktuellen MVP-Schnitt ist **keine neue Abhängigkeit** erforderlich, Vanilla-JS + CSS-Tokens + bestehende ISC-lizenzierte Inline-Lucide-SVGs decken alles ab):
  - `morphdom`: `MIT`
  - `idiomorph`: `0BSD` (Zero-Clause BSD)
  - `lit` / `lit-html`: `BSD-3-Clause`
  - `uhtml`: `ISC`
  - `SortableJS`: `MIT`

### 5. Zu `[scout]` — Nachher-Screenshot der neuen Glyphen
- Bestätigt: Ein Screenshot der *neuen* Glyphen in `superfood-light` und `forced-colors` wird nicht vorab simuliert, sondern nach der Umsetzung als echter Verifikationsbeleg aufgenommen.

---

## Nächste Schritte für `ceo-planner` in dieser fortgesetzten Session

1. Konsultiere **gezielt nur die betroffenen Rollen** (`produktberater` und `scout`) mit diesen neuen Fakten & Screenshot-Pfaden nach, damit sie ihre Dossiers abschließen können (optional `grafiker` kurz nachkonsultieren, falls der reale Button-/Pipeline-Kontrastbefund aus `02-queue-superfood-light-ist.png` seine CSS-Skizze schärft).
2. Konsultiere `advocatus` (inkl. des beauftragten Welle-2-Stresstests `Stresstest: ja` der anonymisierten Top-Vorschläge `Vorschlag A` / `Vorschlag B`).
3. **VERBOTEN:** Rufe weiterhin niemals `rechercheur`, `repo-operator` oder `pr-operator` auf und greife ausschließlich auf Pfade innerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity` zu.
4. Fass `informationsbedarf.md` **nicht** mehr an (unverändert lassen!) und schreibe als Endergebnis **ausschließlich**:
   `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/synthese.md`
   *(mit Kernthesen je Rolle `[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]`, Einigkeit & Dissens-Pflicht, `## Offene Fragen & Prüfhinweise für den Bauplan` aufgeteilt in `(a)` max. 2–4 Richtungsfragen an Alex und `(b)` Code-Prüfaufträge für den Host-Agenten, Lizenz-/Referenzhinweisen und Executive Recommendation — ohne `<rolle>.md` manuell abzutippen).*
