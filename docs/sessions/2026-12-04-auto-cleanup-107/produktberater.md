# Rohoutput produktberater — Kreativteam-Beratung ROADMAP #107 (2026-12-04)

> **Sitzung:** `2026-12-04-auto-cleanup-107` · **Modus:** beratung · **Rolle:** produktberater (Scope-Wächter & Alltags-Architekt)
> Ungekürzter, wortgleicher Rohoutput des Subagenten; Grundlage: Faktenpaket des Kickoffs (Stand `fbab2b4`), `marktrecherche.md`, `docs/frontend-trust-redesign-audit.md`. Keine Web-Recherche, keine Codeänderungen.

---

# Produktberatung — Auto-Cleanup #107

## (1) Kernthese

Das heutige Aufräum-Werkzeug ist in zwei Arten halbfertig: **Es weiß nicht, was synchronisiert ist** (keine Projektzugehörigkeit, kein Sync-Nachweis), und **es weiß nicht, was gerade in Arbeit ist** (keine Job-Sperren). Beides zusammen bedeutet: Der Nutzer sieht eine Liste, bei der standardmäßig alles angehakt ist — inklusive ungesicherter Neu-Projekte und laufender rclone-Uploads. Das ist nicht „verbesserungsbedürftig", das ist **aktiv gefährlich**.

Die gute Nachricht: Die Bausteine für eine sichere Lösung sind alle vorhanden (os.stat für NAS, Job-Status, Quarantäne-Ordner). Es braucht keinen neuen Framework, keine Drittanbieter-Bibliothek. Der Schnitt ist: **Backend liefert eine projekt-gruppierte Liste mit Sync-Status und Job-Sperre, Frontend zeigt sie als ruhigen Vorschlag mit nativem `<dialog>` und `<details>`**. Alles andere (Cloud-Ledger, Startseiten-Trigger) sind sinnvolle Erweiterungen, aber keine Voraussetzung für den sicheren Kern.

---

## (2) Empfehlungen zu den vier Punkten

### Punkt 1: Definition & Nachweis „bereits synchronisiert"

**Empfehlung: Zweigleisig — NAS live, Cloud per Ledger, Inbox über Job-Abschluss + Ledger.**

**Outbox → NAS (der einfache Teil):**
Die Outbox-Pfade entsprechen 1:1 den NAS-Zielpfaden (`<outbox_dir>/<rel_sub>/...` ↔ `<target.root_path>/<rel_sub>/...`). Ein gezielter `os.stat`-Vergleich (Existenz + `st_size` + keine `.mwtmp`/`.part`-Teildatei) ist **billig, deterministisch und braucht kein Ledger**. Das ist der Goldstandard: Live-Verifikation, kein gespeicherter Zustand, der auseinanderlaufen kann.

**Outbox → Cloud (pcloud/rclone):**
Hier wird es knifflig. `rclone lsf` oder `rclone check` pro Projekt beim Start = Sekunden bis Minuten Netzwerk-Latenz, und das bei jedem Dialog-Öffnen. **Empfehlung: Ein schlankes `data/sync_ledger.json`**, das der `processor.py` bei jedem erfolgreichen Cloud-Upload schreibt (Eintrag: `{outbox_rel_path, cloud_target, size_bytes, timestamp, status: "synced"}`). Beim Aufräum-Dialog liest das Backend nur diese JSON — kein Netzwerk-Call. Trade-off: Das Ledger kann mit der Realität auseinanderlaufen (manuell gelöschte Cloud-Dateien, abgebrochene Uploads ohne Ledger-Eintrag). **Konsequenz: Cloud-Projekte im Dialog mit „Laut Ledger synchronisiert" kennzeichnen, nicht mit „Bestätigt synchronisiert".** Der Unterschied ist klein, aber wichtig für das Vertrauen.

**Inbox — die eigentliche Herausforderung:**
Inbox-Quellordner sind kryptisch (`EMwimA2000/...`), NAS-Ziele heißen anders (`Ey Mann, wo is' mein Auto? (2000).mkv`), und die Größe stimmt nicht (H.264 → H.265). Namen/Größe-Vergleich ist blind.

**Mein Vorschlag:** Die Inbox aufräumbar zu machen, hängt nicht an einem eigenen Sync-Nachweis, sondern an einer **Kette aus drei Bedingungen**:
1. Der Job für dieses Inbox-Projekt ist `done` (aus `jobs_state.json`).
2. `delete_original` war `False` (sonst ist die Originaldatei ohnehin schon weg).
3. Die **Outbox-Entsprechung** dieses Projekts ist ihrerseits synchronisiert (NAS live via os.stat, Cloud via Ledger).

Das heißt: Die Inbox ist „synchronisiert & sicher aufräumbar", wenn der gesamte Verarbeitungspfad abgeschlossen ist UND das Ergebnis sicher im Ziel liegt. Das ist semantisch korrekt: Die Inbox-Originaldatei wird nur dann als aufräumbar angeboten, wenn die konvertierte Version nachweislich angekommen ist.

**Für diese Kette braucht es kein separates „Inbox→NAS-Ledger"** — die Job-Zuordnung (`inbox_project → outbox_path`) ist bereits implizit über den Job-Namen und den `konv_history.json`-Eintrag rekonstruierbar. Falls sich das als zu fragil herausstellt, kann man in E2 einen minimalen Eintrag `{inbox_folder, outbox_rel_path, job_id}` ins Ledger aufnehmen.

**ALTBESTÄNDE (vor Ledger-Einführung):**
Beim ersten Start des neuen Aufräum-Dialogs macht das Backend einen einmaligen **Baseline-Scan**: Für jeden Outbox-Filmordner wird `os.stat` gegen NAS geprüft. Treffer werden als „bereits synchronisiert" markiert (und bei Cloud: ins Ledger nachgetragen mit `status: "baseline"`). Das ist ein einmaliger Lauf, der beim ersten Öffnen des Dialogs 2–5 Sekunden dauert und dann nie wieder nötig ist. Im Dialog mit „Erstmals geprüft" kennzeichnen — transparent, nicht versteckt.

**Offline NAS / nicht gemountet:**
Wenn das NAS nicht erreichbar ist, unterdrückt das Backend den Aufräum-Vorschlag komplett und zeigt auf der Startseite: „NAS nicht erreichbar — Aufräum-Vorschlag pausiert". **Niemals auf Verdacht aufräumen**, wenn der Sync-Nachweis nicht geführt werden kann. Das ist die wichtigste Sicherheitsregel.

---

### Punkt 2: Proaktiver Vorschlag — UX & Trigger

**Empfehlung: Drei Trigger, ein Cache, eine ruhige Zeile.**

**Wann prüfen:**
1. **App-Start** (debounced, asynchron): Sobald die Seite geladen ist, feuert ein Backend-Call `/api/cleanup/suggest` — der Backend-Scan läuft nebenbei, das Frontend zeigt erst „Prüfe Aufräum-Möglichkeit…" und dann das Ergebnis.
2. **Nach `justFinishedQueue`**: Wenn die Queue von „aktiv" auf „leer" wechselt, ist das der natürlichste Moment — gerade wurden Projekte fertig, Sync ist wahrscheinlich durchgelaufen. Debounce: 30 Sekunden nach Queue-Leerlauf (damit rsync/rclone Zeit hatten).
3. **Manuell**: Button „Nach Aufräum-Möglichkeit suchen" im `#card-smart-inbox` — immer verfügbar, unabhängig vom automatischen Trigger.

**NICHT im 6s-Polling.** Das 6s-Polling holt `SYSTEM_METRICS` (Ordnergrößen) — der Aufräum-Scan ist schwerer und gehört nicht darein.

**Caching:** Das Ergebnis von `/api/cleanup/suggest` wird backend-seitig für **15 Minuten** gecacht (einfacher Timestamp-Vergleich in einer Modulvariable). Manueller Trigger ignoriert den Cache. Das verhindert, dass bei jedem Seitenaufruf ein voller Scan läuft.

**Darstellung in `#card-smart-inbox`:**
Eine kompakte, einzeilige Vorschlagszeile — im Stil des bestehenden `#smart-inbox-group-banner`. Beispiel:

> 📦 **3 synchronisierte Projekte (42,4 GB) können aufgeräumt werden** — [Prüfen & aufräumen] [Heute ausblenden]

**Mindestschwelle:** Ab **≥ 1 synchronisiertem Projekt** ODER **≥ 2 GB** aufräumbarer Outbox. Unter dieser Schwelle ist der Hinweis Rauschen. Die Schwelle ist bewusst niedrig — es geht darum, das Feature bekannt zu machen, nicht nur große Brocken zu melden.

**Snooze „Für heute ausblenden":** In `localStorage` mit Datum speichern (`cleanup_snoozed_until: "2026-12-05"`). Beim nächsten Seitenaufruf nach dem Snooze-Tag erscheint der Vorschlag wieder. Kein Backend-Zustand nötig — rein frontend-seitig.

**Kein ungefragtes Modal beim Start.** Die Marktrecherche ist da eindeutig (macOS-iCloud-Erkenntnis, `content-first-noise-reduction`): Ruhiger Vorschlag in der bestehenden Card, nicht-blockierend, mit klarem Prüf-Button.

---

### Punkt 3: Projektbezogene Darstellung & Dialog-Umbau

**Empfehlung: Natives `<dialog>`, `<details>` für Dateilisten, drei Inbox-Kategorien mit unterschiedlicher Vorauswahl.**

**Dialog-Grundstruktur:**
Das alte `#paths-clean-modal` (hartcodierte Dark-Farben, `innerHTML`, `alert()`/`confirm()`) wird durch ein natives `<dialog>` ersetzt. Das ist barrierefrei, tastaturbedienbar (`Esc` schließt), und braucht keine eigene Focus-Trap-Logik. Der initiale Fokus (`autofocus`) liegt auf dem Schließen/Filter-Bereich, **nicht** auf dem Aufräum-Button — gemäß `dialog`-Leitlinie aus der Marktrecherche.

**Gruppierung — Outbox:**
- **Filme/Dokus:** Pro Filmordner eine Zeile (`<details>`). Zusammenfassung: Filmname, Größe, Sync-Status-Chip. Aufgeklappt: Einzeldateien (`.mkv`, `.nfo`, `poster.jpg`, Fanart).
- **Serien:** Pro **Serie** eine Zeile, aufgeklappt zeigt Staffeln. Pro Staffel eine Unter-Zeile mit Episoden. **Show-Metadaten (`tvshow.nfo`, `poster.jpg`)** werden nur dann mit aufgeräumt, wenn **alle bekannten Staffeln synchronisiert sind** UND **kein Inbox-Job für diese Serie pending/queued/running** ist. Wenn noch Staffeln fehlen oder Jobs laufen: Warn-Chip „Weitere Staffeln erwartet — Metadaten werden behalten" und die Show-Metadaten werden **nicht** zum Löschen angeboten.

**Gruppierung — Inbox (drei Kategorien, visuell getrennt):**

| Kategorie | Beschreibung | Default angehakt? | Visuell |
|---|---|---|---|
| ✅ „Verarbeitet & synchronisiert" | Job done + Outbox→NAS bestätigt | **Ja** | Neutral/Success |
| 🗑️ „Junk & Sample-Reste" | `.txt`, `.sfv`, `.url`, `.db`, `.ds_store`, Sample-Ordner (<300 MB) | **Ja** | Neutral/Muted |
| ⚠️ „Unverarbeitetes Projekt" | Ordner mit Videodateien, kein abgeschlossener Job | **Nein** | Warning — eigene Sektion, klar abgesetzt |

**Vorauswahl-Regel:** Nur Kategorie 1 und 2 sind standardmäßig angehakt. Kategorie 3 ist **immer abgewählt** und visuell als „nicht zum Aufräumen empfohlen" gekennzeichnet. Der Nutzer kann sie manuell anhaken, aber der Dialog zeigt dann eine explizite Warnung: „Dieses Projekt wurde noch nicht verarbeitet. Verschieben in Quarantäne?"

**Wegfall des Vorschalt-Schritts:** Ja. Der heutige Flow „Phase 1: Ordner wählen → Scan starten → Phase 2: Ergebnis ansehen" ist ein Relikt der alten `find_files_recursively`-Logik. Der neue Dialog zeigt **direkt** die projekt-gruppierte Übersicht, weil der Backend-Scan die Projektzuordnung, den Sync-Status und die Job-Sperren kennt. Ein einziger Call `/api/cleanup/preview` liefert alles.

**„Phase 1: Ordner wählen" als Filter statt als Schritt:** Statt zwei getrennter Schritte gibt es Filter-Chips oben im Dialog: „Alle" | „Outbox" | „Inbox" | „Nur synchronisierte". Das ist ein Filter, kein Workflow-Schritt.

---

### Punkt 4: Gesamt-Ansätze & Etappenschnitt

#### Vergleichstabelle

| | **Ansatz 1: Schlanker NAS-Abgleich** | **Ansatz 2: Hybrid (NAS live + Ledger)** ⭐ Empfehlung | **Ansatz 3: Minimaler Kern + späterer Ausbau** |
|---|---|---|---|
| **Outbox→NAS** | `os.stat` live | `os.stat` live | `os.stat` live |
| **Outbox→Cloud** | ❌ Nicht erkannt | Ledger (`sync_ledger.json`) | ❌ Nicht erkannt |
| **Inbox** | Nur über Job-Status „done" | Job-Status + Outbox→Ziel-Kette | Nur über Job-Status „done" |
| **ALTBESTÄNDE** | Baseline-Scan (einmalig) | Baseline-Scan + Ledger-Nachtragung | Baseline-Scan (einmalig) |
| **Sicherheit** | Hoch für NAS, blind für Cloud | Hoch für NAS, „laut Ledger" für Cloud | Hoch für NAS, blind für Cloud |
| **Alltagsnutzen** | Gut für reine NAS-Nutzer | Gut für alle, inkl. Cloud-Nutzer | Gut für reine NAS-Nutzer |
| **Komplexität (Backend)** | Niedrig — ~2 neue Funktionen | Mittel — Ledger-Schema + Schreibpunkte in processor.py | Niedrig |
| **Komplexität (Frontend)** | Mittel — neuer `<dialog>` + Projekt-Gruppierung | Mittel — identisch zu Ansatz 1 | Mittel — identisch |
| **KI-Coding-Zeit** | ~1 Gate-A2-Etappe (light/standard) | ~2 Gate-A2-Etappen (E1: standard, E2: light) | ~1 Gate-A2-Etappe (standard) + unplanbarer Nachbau |
| **Review-Aufwand (Alex)** | 1 Review-Runde | 2 Review-Runden (E1 + E2) | 1 Review-Runde + später 1 weitere |
| **Risiko** | Cloud-Nutzer sehen keine Cloud-Syncs | Ledger kann mit Realität driften (Kennzeichnung löst das) | Cloud-Thema muss später nochmal angefasst werden |

**Meine Empfehlung: Ansatz 2, umgesetzt in zwei Gate-A2-Etappen.**

Begründung: Ansatz 1 lässt Cloud-Nutzer (pcloud ist aktiv konfiguriert) im Regen stehen. Ansatz 3 verschiebt das Problem nur. Ansatz 2 ist in zwei klar geschnittenen Etappen machbar, und die Ledger-Komponente ist klein genug, dass sie in E2 als `light`-Lauf durchgeht.

#### Etappenschnitt

**E1 (Gate-A2, `standard`): Backend-Sync-Engine + Sicherheit + Projekt-Dialog**
- Backend: `/api/cleanup/preview` mit projekt-gruppierter Liste, Sync-Status (NAS live via os.stat), Job-Sperren
- Sicherheit: `realpath` + Symlink-Guard, Job-Sperren Inbox UND Outbox (keine Löschung bei pending/queued/running), Größen-Konsistenz-Prüfung
- Frontend: Neuer `<dialog>` mit `<details>`-Gruppierung, drei Inbox-Kategorien, Filter-Chips, native Browser-Dialoge statt `alert()`/`confirm()`
- Baseline-Scan für ALTBESTÄNDE
- **Kein** Startseiten-Vorschlag, **kein** Cloud-Ledger, **kein** Snooze

**E2 (Gate-A2, `light`): Startseiten-Vorschlag + Cloud-Ledger + Feinschliff**
- Backend: `data/sync_ledger.json` — geschrieben bei erfolgreichem Cloud-Upload in processor.py, gelesen beim Cleanup-Preview
- Backend: `/api/cleanup/suggest` mit 15-Minuten-Cache
- Frontend: Vorschlagszeile in `#card-smart-inbox`, Trigger bei App-Start + `justFinishedQueue`, Snooze via `localStorage`
- Show-Metadaten-Logik (nur aufräumen wenn alle Staffeln synchronisiert)

#### #45-Abgrenzung

**MUSS in #107 (weil es ohne nicht sicher ist):**
- **Pfad-/Symlink-Confinement:** `realpath()` + Guard gegen Symlink-Escape. Das heutige `abspath().startswith()` ist angreifbar über Symlinks.
- **Job-Sperren Inbox UND Outbox:** Vor jeder Löschung prüfen, ob ein Job (pending/queued/running/paused) die Datei oder den Ordner berührt. Gilt für beide Seiten.
- **Größen-Konsistenz:** Outbox-Datei nur als „synchronisiert" markieren, wenn NAS-Ziel `st_size` exakt übereinstimmt UND keine `.mwtmp`/`.part`-Teildateien existieren.
- **`cleanup_empty_dirs` mit `followlinks=False`:** Heutiger Bug — darf nicht in Symlinks hineinfolgen.

**BLEIBT in #45 (eigenständiges Thema):**
- **Quarantäne-Onboarding:** Der neue Quarantäne-Flow (Wiederherstellen-UI, Quarantäne-Ordner verwalten, Ablaufregeln) ist ein eigenes Feature mit eigenem UI. Es ist verwandt mit #107, aber nicht identisch. #107 verschiebt in Quarantäne (vorhandener `trash.py`-Mechanismus), #45 definiert, wie der Nutzer Quarantäne-Inhalt sieht und wiederherstellt.
- **Zeitbasierte Aufräumregeln** („nach 90 Tagen automatisch vorschlagen"): Gehört zur Bibliothekspflege, nicht zur Staging-Bereinigung. Maintainerr-Nachbau ist Scope-Bloat.

---

## (3) Was ich bewusst AUSKLAMMERE (Scope-Wächter)

| Ausgeklammert | Begründung |
|---|---|
| **Regelbasierte Bibliothekspflege** (Maintainerr-Nachbau, „Leaving Soon", Sehverlauf-Auswertung) | Gehört nicht zur Inbox/Outbox-Staging-Bereinigung. Eigenes Feature, eigener Ticket. |
| **Automatisches stilles Aufräumen im Hintergrund** | macOS/iCloud-Lehrstück: erzeugt Kontrollverlust. Proaktiver Vorschlag + 1-Klick-Dialog ist das richtige Muster. |
| **Vollständiges Quarantäne-Management (Wiederherstellen-UI, Ablaufregeln)** | #45-Thema. #107 nutzt den bestehenden `trash.py`-Mechanismus, baut ihn nicht neu. |
| **Theme-Migration oder Design-Token-Refactor im Aufräum-Dialog** | Der neue `<dialog>` nutzt von Anfang an die bestehenden CSS-Tokens. Kein separates Theme-Project. |
| **`rclone check` als Live-Verifikation** | Zu teuer (Netzwerk, Latenz). Ledger ist die richtige Antwort. |
| **Inbox→NAS-Namensauflösung** (kryptische Ordnernamen → schöne NAS-Namen) | Nicht nötig, wenn wir die Inbox über die Job→Outbox→Ziel-Kette identifizieren statt über Namen. |
| **Neue Drittanbieter-Abhängigkeiten** | Alles mit Bordmitteln machbar (Python-Standardbibliothek + bestehende `persistence.py`, `jobs.py`, `trash.py`). |

---

## (4) Offene Fragen an Alex

1. **Cloud-Priorität:** Nutzt du pcloud/rclone aktiv im Alltag, oder ist das nur konfiguriert aber nicht in Benutzung? Wenn Cloud nur „vielleicht später" ist, könnte E2 (Cloud-Ledger) auch vertagt werden und #107 mit Ansatz 1 starten.

2. **Inbox-Rest-Kategorie „Unverarbeitetes Projekt":** Soll der Dialog diese überhaupt anzeigen (mit „nicht angehakt, Warnfarbe"), oder sollen unverarbeitete Inbox-Ordner komplett unsichtbar bleiben? Ersteres ist transparenter, zweiteres ist ruhiger.

3. **Show-Metadaten in der Outbox:** Wenn eine Serie Staffel 1+2 auf dem NAS hat, aber Staffel 3 noch in der Inbox liegt — sollen `tvshow.nfo` und `poster.jpg` der Staffel 1+2 in der Outbox **behaltbar** bleiben, bis Staffel 3 auch durchgelaufen ist? (Meine Empfehlung: ja, aber ich will deine Bestätigung.)

4. **Snooze-Granularität:** „Für heute ausblenden" reicht, oder soll es auch „Dauerhaft ausblenden" geben (z.B. für Nutzer, die nie automatisch aufräumen wollen)?

5. **E1 vs. E2 — eine oder zwei Etappen?** Zwei Etappen bedeuten zwei Review-Runden für dich. Wenn du Cloud nicht aktiv nutzt, spricht viel dafür, E1 als einzigen Lauf zu machen und das Cloud-Ledger als eigenes Ticket (#108 oder ähnlich) zu parken.
