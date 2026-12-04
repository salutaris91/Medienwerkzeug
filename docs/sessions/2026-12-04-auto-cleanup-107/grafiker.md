# Rohoutput grafiker — Kreativteam-Beratung ROADMAP #107 (2026-12-04)

> **Sitzung:** `2026-12-04-auto-cleanup-107` · **Modus:** beratung · **Rolle:** grafiker (konzeptioneller UI/UX-Designer)
> Ungekürzter Rohoutput des Subagenten. Hinweis zur Archivierung: Der erste Transfer wurde am Ende abgeschnitten; der Nachlauf (ab der Google-Photos-Zeile in Abschnitt 6 bis zum Ende) wurde in derselben Session wortgetreu nachgeliefert und ist hier nahtlos eingefügt — der Output ist vollständig.
> Grundlage: Faktenpaket des Kickoffs, `docs/frontend-trust-redesign-audit.md`, `marktrecherche.md`. Keine Assets/Code aus Referenzprojekten übernommen.

---

Jetzt habe ich alle relevanten Kontexte. Die `docs/designsprache.md` existiert in diesem Arbeitsverzeichnis nicht — ich melde das Fehlen und arbeite auf Basis der verbindlichen Leitplanken aus `docs/frontend-trust-redesign-audit.md` (die faktisch die Designverfassung dieses Projekts ist).

---

# Grafik-Rohoutput: Auto-Cleanup-107 — Aufräum-Vorschlag & Projekt-Darstellung

> **Rolle:** grafiker (konzeptioneller UI/UX-Designer) · **Modus:** beratung
> **Arbeitsverzeichnis:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-auto-cleanup-107`
> **Referenz-Dateien:** `docs/frontend-trust-redesign-audit.md` (verbindlich), `docs/sessions/2026-12-04-auto-cleanup-107/marktrecherche.md`
> **Fehlende Datei:** `docs/designsprache.md` existiert in diesem Arbeitsverzeichnis nicht. Alle Entscheidungen stützen sich auf den Audit als „Grundgesetz" — kein Ausgriff außerhalb des Arbeitsverzeichnisses.

---

## 0. Präambel: Design-Prinzipien aus dem Audit (Kurzabruf)

Fünf Leitprinzipien steuern jede Struktur-Entscheidung:

1. **Boring trust vor wow UI** — Vorhersagbarkeit, nicht Effektstärke.
2. **Farbe ist Status, nicht Dekoration** — Akzentfarben = semantische Ampel.
3. **Konsequenzklarheit in Buttons** — Verb + Objekt + Zahl.
4. **Technische Begriffe übersetzen** — Outbox, Quarantäne, Sync-Status mit Ein-Satz-Erklärung am Entscheidungsort.
5. **Dekoration darf Status nicht übertönen** — keine Glows, keine Parallax, keine Emojis in operativen Flächen.

Zusätzlich aus der Marktrecherche:
- **Keine ungefragten Start-Modals** — Vorschlag bleibt ruhig inline.
- **Natives `<dialog>`** mit sicherem `autofocus` auf Abbrechen/Filter, `Esc` schließt ohne Aktion.
- **Natives `<details>`/`<summary>`** — Chevron links am Projektnamen, kein `<h3>` in `<summary>`, kein Layout-Shift.
- **Immich-Drei-Stufen-Vertrauensformel:** Verifikation → Status-Trennung → Reversibilität.

---

## 1. Startseiten-Integration — 3 Optionen

### Ausgangslage in `#card-smart-inbox`

Drei Hinweisquellen konkurrieren um dieselbe vertikale Fläche:

| Quelle | ID | Charakter | Auslöser |
|--------|----|-----------|----------|
| **(A)** Serien-Gruppierung | `#smart-inbox-group-banner` | Kompakt, einzeilig, ausblendbar, ohne Layout-Shift | Inbox-Scan erkennt Serien-Staffel-Struktur |
| **(B)** Aufräum-Vorschlag | *neu* | Proaktive Empfehlung | Outbox/Inbox enthalten syncsichere Projekte |
| **(C)** Speicher-Warnung | `#folder-size-warning` | Card-eigene Warnung, rot | Outbox > 50 GB |

**Prioritätsregel (Empfehlung):** C > B > A. Die Speicher-Warnung ist ein harter Schwellenwert (Datenverlust-Risiko bei vollem NAS). Der Aufräum-Vorschlag ist eine Komfort-Empfehlung. Das Gruppen-Banner ist strukturelle Information. Bei Überlagerung gilt: **Warnung immer sichtbar, Aufräum-Vorschlag rückt eine Position nach unten oder wird zum Snooze-Banner, Gruppen-Banner bleibt immer (weil es die Inbox-Liste strukturiert, nicht konkurriert).**

---

### Option A — Dezentes einzeiliges Vorschlags-Banner (Empfehlung: MVP)

**Analog zum bestehenden `#smart-inbox-group-banner`** — gleiche Sprache, gleiche Positionierung, gleiche Ausblend-Logik.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  📥 Deine Projekte                                          [Neu scannen]│
│                                                                         │
│  ┌─ Arbeitsordner ────────────────────────────────────────────────────┐ │
│  │ Inbox:  /volume1/medien/input          Größe: 14,3 GB    [Öffnen]  │ │
│  │ Outbox: /volume1/medien/output         Größe: 61,2 GB    [Öffnen]  │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ #folder-size-warning (nur wenn > 50 GB) ─────────────────────────┐ │
│  │ ⚠ Speicherplatz-Warnung: Outbox belegt 61,2 GB …                  │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ #cleanup-suggestion-banner (neu, optional) ──────────────────────┐ │
│  │ ✦ 12 Projekte (18,4 GB) sind auf NAS & Cloud gesichert und       │ │
│  │   können lokal aufgeräumt werden.              [Prüfen] [Ausblenden]│ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ #smart-inbox-group-banner (nur wenn Serien erkannt) ────────────┐ │
│  │ Serien-Gruppierung aktiv: 3 Serien mit Staffeln erkannt …        │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  Erkannte Projekte in der Inbox                                         │
│  [Filter-Leiste] [Sortier-Leiste]                                       │
│  ┌─ Projekt-Zeile 1 ────────────────────────────────────────────────┐ │
│  │ …                                                                │ │
│  └────────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────────┘
```

**Bewertung:**
- ✅ **Ruhe:** Einzeilig, gleiche visuelle Sprache wie `#smart-inbox-group-banner`. Kein Layout-Shift im 6s-Takt, weil das Banner nur bei *abgeschlossenem* Scan erscheint (nicht bei jedem Polling-Zyklus).
- ✅ **Snooze:** „Ausblenden" persistiert pro Session (oder mit `localStorage`-Datum für N Tage). Kein nerviges Wiederauftauchen.
- ✅ **Kein Konkurrenzdruck:** Das Banner ist eine *Empfehlungs-Zeile*, keine Card und keine Warnung. Es konkurriert nicht mit dem `folder-size-warning` (anderes Styling: neutral/success vs. danger).
- ⚠️ **Trade-off:** Geringere Entdeckungswahrscheinlichkeit als Option B. Nutzer, die nie nach unten scrollen, sehen den Aufräum-Hinweis nur, wenn sie die Outbox-Zeile lesen.

**Kollisionsregeln:**
- `folder-size-warning` UND `cleanup-suggestion-banner` gleichzeitig? → Beide zeigen. Die Warnung steht *über* dem Vorschlag (Priorität C > B). Der Vorschlag wird dann leicht anders formuliert: „Outbox belegt 61,2 GB — 12 davon sind bereits syncsicher und können lokal aufgeräumt werden."
- `group-banner` UND `cleanup-suggestion-banner`? → Beide zeigen. Das Gruppen-Banner ist strukturell (ändert die Inbox-Liste-Darstellung), der Vorschlag ist handlungsorientiert. Sie konkurrieren nicht.
- Alle drei gleichzeitig? → Vertikale Reihenfolge: `folder-size-warning` → `cleanup-suggestion-banner` → `group-banner` → Inbox-Liste. Maximal 3 einzeilige Banner — vertretbar, aber an der Grenze. Wenn alle drei greifen, könnte der `cleanup-suggestion-banner` in den `folder-size-warning` *integriert* werden (siehe Option C).

---

### Option B — Angereicherte Outbox-Zeile mit Zähler-Chip

**Kein separates Banner.** Stattdessen wird die bestehende Outbox-Zeile in `.workspace-paths-compact` um einen Sync-Status-Chip und eine Aktions-Affordanz erweitert.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  📥 Deine Projekte                                          [Neu scannen]│
│                                                                         │
│  ┌─ Arbeitsordner ────────────────────────────────────────────────────┐ │
│  │ Inbox:  /volume1/medien/input          Größe: 14,3 GB    [Öffnen]  │ │
│  │                                                                      │ │
│  │ Outbox: /volume1/medien/output         Größe: 61,2 GB    [Öffnen]  │ │
│  │         ┌──────────────────────────────────────────────────────┐    │ │
│  │         │ 18,4 GB syncsicher · 12 Projekte  [Aufräumen…]      │    │ │
│  │         └──────────────────────────────────────────────────────┘    │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ #folder-size-warning (nur wenn > 50 GB) ─────────────────────────┐ │
│  │ ⚠ Speicherplatz-Warnung: Outbox belegt 61,2 GB …                  │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ #smart-inbox-group-banner ───────────────────────────────────────┐ │
│  │ Serien-Gruppierung aktiv …                                        │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  Erkannte Projekte in der Inbox                                         │
│  …                                                                      │
└─────────────────────────────────────────────────────────────────────────┘
```

**Bewertung:**
- ✅ **Kontext-Nähe:** Der Hinweis sitzt *direkt* an der Outbox-Zeile — der Nutzer sieht Größe und syncsicheren Anteil in einem Atemzug. Kein Banner-Stacking.
- ✅ **Kein Layout-Shift:** Die Unterzeile ist Teil der Outbox-Row, kein separates Element. Sie erscheint/verschwindet nur bei Scan-Abschluss.
- ⚠️ **Trade-off:** Die `.workspace-paths-compact`-Zeile wird höher (zusätzliche Unterzeile). Das ist akzeptabel, weil die Zeile ohnehin schon `flex-wrap` erlaubt. Aber es verändert das etablierte kompakte Erscheinungsbild der Arbeitsordner-Sektion.
- ⚠️ **Snooze fehlt:** Kein natürlicher Ort für „Für heute ausblenden". Könnte über einen kleinen `×`-Button am rechten Rand der Unterzeile gelöst werden — ist aber weniger offensichtlich als bei einem Banner.
- ⚠️ **Entdeckung:** Wenn der Nutzer die Arbeitsordner-Zeile als „statisch" wahrnimmt (Pfad + Größe, immer gleich), übersieht er möglicherweise den syncsicheren Anteil. Ein Banner (Option A) hat eine höhere Signalwirkung als eine Unterzeile.

**Kollisionsregeln:**
- `folder-size-warning` UND angereicherte Outbox-Zeile? → Kein Problem, verschiedene Orte. Die Warnung steht als eigene Card *über* der Arbeitsordner-Sektion.
- `group-banner`? → Kein Konflikt, andere Sektion.
- **Insgesamt:** Option B ist die ruhigste Variante, aber mit dem Risiko der Übersehbarkeit.

---

### Option C — Kombination: Schwellenwert-Banner mit integriertem Aufräum-Vorschlag + Snooze

**Wenn `folder-size-warning` greift (> 50 GB), absorbiert es den Aufräum-Vorschlag als Aktions-Zeile.** Wenn die Warnung *nicht* greift, erscheint ein eigenständiges Banner wie in Option A.

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Szenario 1: Outbox > 50 GB (Warnung aktiv)                            │
│                                                                         │
│  ┌─ #folder-size-warning (erweitert) ────────────────────────────────┐ │
│  │ ⚠ Speicherplatz-Warnung: Outbox belegt 61,2 GB                   │ │
│  │   davon sind 18,4 GB (12 Projekte) bereits syncsicher und können  │ │
│  │   lokal aufgeräumt werden.                    [Prüfen] [Ausblenden]│ │
│  └────────────────────────────────────────────────────────────────────┘ │
│  (kein separates cleanup-suggestion-banner nötig)                      │
│                                                                         │
│  ┌─ #smart-inbox-group-banner ───────────────────────────────────────┐ │
│  │ Serien-Gruppierung aktiv …                                        │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│  Szenario 2: Outbox ≤ 50 GB, aber syncsichere Projekte vorhanden       │
│                                                                         │
│  ┌─ #cleanup-suggestion-banner (wie Option A) ──────────────────────┐ │
│  │ ✦ 12 Projekte (18,4 GB) sind auf NAS & Cloud gesichert und       │ │
│  │   können lokal aufgeräumt werden.              [Prüfen] [Ausblenden]│ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
├─────────────────────────────────────────────────────────────────────────┤
│  Szenario 3: Outbox ≤ 50 GB, keine syncsicheren Projekte               │
│                                                                         │
│  (kein Banner, kein Vorschlag — Stille)                                │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

**Bewertung:**
- ✅ **Wenigste Banner-Kollision:** Maximal 2 einzeilige Banner gleichzeitig (erweiterte Warnung + Gruppen-Banner). Das ist die ruhigste Variante im Worst Case.
- ✅ **Sinnvolle Kopplung:** Die Speicher-Warnung bekommt eine *Handlungs-Option* statt nur „Oh oh, es ist voll". Das ist psychologisch deutlich wertvoller.
- ✅ **Snooze** ist natürlich im Banner integriert.
- ⚠️ **Trade-off:** Höhere Implementations-Komplexität (zwei Darstellungsmodi für den Aufräum-Vorschlag). Der `folder-size-warning` muss dynamisch erweitert werden können.
- ⚠️ **Kopplungs-Risiko:** Wenn der `folder-size-warning` später refactored wird (z. B. eigene Card statt Card-intern), muss die Aufräum-Integration mitwandern.

---

### Empfehlung für Alex

**MVP = Option A** (eigenständiges einzeiliges Banner analog `#smart-inbox-group-banner`).

**Begründung:** Geringste Kopplung an bestehende Strukturen, gleiche visuelle Sprache wie der etablierte Gruppen-Banner, Snooze natürlich integriert, keine Änderung an `.workspace-paths-compact`.

**Feinschliff (Phase 2) = Option C**, wenn sich herausstellt, dass `folder-size-warning` und `cleanup-suggestion-banner` zu häufig gleichzeitig greifen und die Banner-Leiste zu lang wird.

**Trade-off/Risiko:** Option A hat eine geringere Entdeckungswahrscheinlichkeit als Option B. Wenn der Aufräum-Vorschlag ein *kernwertiges* Feature sein soll (nicht nur nette Zugabe), wäre Option B oder C besser. Aber für MVP ist Ruhe wichtiger als Signalstärke.

**Alex-Entscheidung:** Welche Option soll als MVP umgesetzt werden?

---

## 2. Neugestaltung `#paths-clean-modal` → natives `<dialog>`

### 2.1 Grundstruktur

```
┌─ <dialog id="cleanup-dialog"> ─────────────────────────────────────────┐
│                                                                         │
│  ┌─ Header ──────────────────────────────────────────────────────────┐ │
│  │  🗑 Lokale Arbeitskopien aufräumen                         [×]    │ │
│  │  ┌─ Versicherungs-Zeile (immer sichtbar) ───────────────────────┐│ │
│  │  │ 🔒 NAS- und Cloud-Bestand bleiben unberührt. Es werden nur   ││ │
│  │  │    lokale Arbeitskopien aus Inbox und Outbox in die Quarantäne││ │
│  │  │    verschoben.                                                ││ │
│  │  └───────────────────────────────────────────────────────────────┘│ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ Tab-Leiste (Filter) ─────────────────────────────────────────────┐ │
│  │  [Alle] [Outbox] [Inbox]                                          │ │
│  │  ┌─ Suchfeld (rechts) ─────────────────────────────────────────┐  │ │
│  │  │ Projekt filtern…                                             │  │ │
│  │  └──────────────────────────────────────────────────────────────┘  │ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ Zusammenfassung (sticky top) ───────────────────────────────────┐ │
│  │  12 von 47 Projekten ausgewählt · 18,4 GB → Quarantäne          │ │
│  │  ┌─ Fortschrittsbalken (visuell, optional) ────────────────────┐ │ │
│  │  │ ████████████░░░░░░░░░░░░░░░░░░░░░░░░  39 %                │ │ │
│  │  └─────────────────────────────────────────────────────────────┘ │ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ Outbox-Sektion ──────────────────────────────────────────────────┐ │
│  │  <h4>Outbox — Fertige Medien (lokaler Zwischenordner)</h4>        │ │
│  │  <p class="explanation">Die Outbox enthält fertige Filme und      │ │
│  │  Serien, die bereits per rsync auf dein NAS und optional per      │ │
│  │  rclone in die Cloud synchronisiert wurden.</p>                   │ │
│  │                                                                    │ │
│  │  ┌─ <details> Film-Projekt ───────────────────────────────────┐  │ │
│  │  │ ▸ Der.Anteaseturn.2024.German.DL.1080p.BluRay.x265    │  │ │
│  │  │   [Syncsicher ✓]  4,2 GB               □ Vorausgewählt    │  │ │
│  │  └────────────────────────────────────────────────────────────┘  │ │
│  │                                                                    │ │
│  │  ┌─ <details> (aufgeklappt) ──────────────────────────────────┐  │ │
│  │  │ ▾ Der.Anteaseturn.2024.German.DL.1080p.BluRay.x265    │  │ │
│  │  │   [Syncsicher ✓]  4,2 GB               □ Vorausgewählt    │  │ │
│  │  │  ┌─ Einzeldateien ─────────────────────────────────────┐   │  │ │
│  │  │  │  ☑ Der.Anteaseturn...mkv          3,8 GB [Syncsicher]│   │  │ │
│  │  │  │  ☑ Der.Anteaseturn...nfo          12 KB  [Syncsicher]│   │  │ │
│  │  │  │  ☑ poster.jpg                      84 KB [Syncsicher]│   │  │ │
│  │  │  │  ☑ fanart.jpg                     120 KB [Syncsicher]│   │  │ │
│  │  │  └──────────────────────────────────────────────────────┘   │  │ │
│  │  └────────────────────────────────────────────────────────────┘  │ │
│  │                                                                    │ │
│  │  ┌─ <details> Serie (Show-Ebene) ─────────────────────────────┐  │ │
│  │  │ ▸ Breaking.Lead (2020)                         [Syncsicher] │  │ │
│  │  │   3 Staffeln · 24 Folgen · 11,3 GB     □ Vorausgewählt    │  │ │
│  │  │  ┌─ (aufgeklappt) ──────────────────────────────────────┐  │  │ │
│  │  │  │ Show-Metadaten:                                       │  │  │ │
│  │  │  │   ☑ tvshow.nfo          2 KB  [Syncsicher]            │  │  │ │
│  │  │  │   ☑ poster.jpg         84 KB  [Syncsicher]            │  │  │ │
│  │  │  │   ☐ fanart.jpg        120 KB  [Syncsicher]  ← abwählbar│  │  │ │
│  │  │  │                                                       │  │  │ │
│  │  │  │ ▸ Staffel 1 (8 Folgen) · 2,1 GB          [alle syncsicher]│  │ │
│  │  │  │ ▸ Staffel 2 (8 Folgen) · 3,4 GB          [alle syncsicher]│  │ │
│  │  │  │ ▸ Staffel 3 (8 Folgen) · 5,8 GB          [alle syncsicher]│  │ │
│  │  │  └──────────────────────────────────────────────────────┘  │  │ │
│  │  └────────────────────────────────────────────────────────────┘  │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ Inbox-Sektion ───────────────────────────────────────────────────┐ │
│  │  <h4>Inbox — Rohe Import-Dateien (Medien Input)</h4>              │ │
│  │                                                                    │ │
│  │  ┌─ Gruppe 1: Verarbeitet & synchronisiert ───────────────────┐  │ │
│  │  │  <p class="group-explanation">Diese Projekte wurden bereits │  │ │
│  │  │  vom Medienwerkzeug verarbeitet und sind auf NAS/Cloud      │  │ │
│  │  │  gesichert. Die Original-Dateien in der Inbox werden nicht   │  │ │
│  │  │  mehr benötigt.</p>                                         │  │ │
│  │  │  ▸ Filme.Release.x265.1080p  [Syncsicher]  3,1 GB  □ vor-  │  │ │
│  │  │    ausgewählt                                                │  │ │
│  │  └────────────────────────────────────────────────────────────┘  │ │
│  │                                                                    │ │
│  │  ┌─ Gruppe 2: Junk & Sample-Reste ────────────────────────────┐  │ │
│  │  │  <p class="group-explanation">DVD-Booklets, .url-Verknüf-   │  │ │
│  │  │  pungen, Sample-Videos und Systemdateien (.DS_Store).       │  │ │
│  │  │  Können bedenkenlos entfernt werden.</p>                    │  │ │
│  │  │  ▸ sample.mkv               [Junk]        42 MB   □ voraus- │  │ │
│  │  │    ausgewählt                                                │  │ │
│  │  │  ▸ .DS_Store              [Junk]        4 KB    □ voraus-   │  │ │
│  │  │    ausgewählt                                                │  │ │
│  │  └────────────────────────────────────────────────────────────┘  │ │
│  │                                                                    │ │
│  │  ┌─ Gruppe 3: Noch unverarbeitet ─────────────────────────────┐  │ │
│  │  │  <p class="group-explanation warning-hint">Diese Projekte   │  │ │
│  │  │  sind noch nicht verarbeitet worden. Entfernen bedeutet:    │  │ │
│  │  │  Import muss wiederholt werden. Standardmäßig nicht         │  │ │
│  │  │  ausgewählt.</p>                                            │  │ │
│  │  │  ▸ Neue.Import.Datei.mkv    [Ungesichert]  8,2 GB  □ NICHT  │  │ │
│  │  │    ausgewählt                                                │  │ │
│  │  │    ↳ Warnung beim manuellen Anhaken: „Diese Datei ist       │  │ │
│  │  │       weder verarbeitet noch auf NAS/Cloud gesichert.        │  │ │
│  │  │       Trotzdem in Quarantäne verschieben?"                   │  │ │
│  │  └────────────────────────────────────────────────────────────┘  │ │
│  └────────────────────────────────────────────────────────────────────┘ │
│                                                                         │
│  ┌─ Footer (sticky bottom) ─────────────────────────────────────────┐ │
│  │  ┌─ Inline-Feedback-Zone (bei Erfolg/Fehler) ─────────────────┐  │ │
│  │  │  ✓ 12 Projekte (18,4 GB) erfolgreich in Quarantäne          │  │ │
│  │  │    verschoben. Leere Ordner wurden entfernt.                 │  │ │
│  │  └─────────────────────────────────────────────────────────────┘  │ │
│  │                                                                    │ │
│  │  [Abbrechen]              [12 lokale Arbeitskopien (18,4 GB)      │ │
│  │                            in Quarantäne verschieben]              │ │
│  └──────────────────────────────────────────────────────────────────┘ │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### 2.2 Struktur-Entscheidungen im Detail

**Header mit Versicherungs-Zeile:**
- Die Versicherungs-Zeile (`🔒 NAS- und Cloud-Bestand bleiben unberührt…`) ist **immer sichtbar** — nicht nur im Footer, nicht nur im Bestätigungs-Button. Sie sitzt direkt unter dem Titel und nutzt ein `info`-artiges Styling (kein Danger-Rot, kein Warning-Gelb — ein ruhiges Neutral/Success-Blau über `var(--accent)` oder `var(--success)` mit dezenter Hintergrundfläche).
- **Präzedenzfall:** Immichs „Free Up Space" zeigt die Versicherung „Your photos are safely stored on the server" als persistentes Banner im Lösch-Flow. Google Photos macht genau das *nicht* — und erzeugt die berühmte Verwechslungsangst („lokal freigeben vs. überall löschen"). Wir übernehmen Immichs Muster explizit.

**Tabs statt Vorschalt-Schritt:**
- Der alte „Phase 1: Inbox/Output wählen → Scan starten"-Vorschalt-Schritt entfällt. Stattdessen: Tabs `[Alle] [Outbox] [Inbox]` als Filter über der Liste. Der Scan läuft automatisch beim Dialog-Öffnen (oder mit einem expliziten „Scan starten"-Button, wenn der Scan teuer ist — das ist eine Backend-Entscheidung).
- **Präzedenzfall:** Maintainerr nutzt einen ähnlichen Tab-Filter für „Media Items" / „Episodes" ohne Vorschalt-Dialog.

**`<details>`/`<summary>` für Projekt-Zeilen:**
- Chevron (`▸`/`▾`) **links** am Projektnamen (nicht rechts — Marktrecherche: „Chevron direkt links am Projektnamen statt am rechten Rand").
- **Kein `<h3>` in `<summary>`** (Marktrecherche: „kein `<h3>` in `<summary>`"). Die Projekt-Zeile nutzt ein `<span>` mit `font-weight: 600`.
- **Kein Layout-Shift:** `<details>`-Inhalt wird nicht mit `display: none` → `display: block` animiert (kein Height-Transition), sondern nativ ein-/ausgeklappt. Das vermeidet Shift im 6s-Polling-Takt.

**Outbox-Gruppierung:**
- **Filme/Dokus:** Eine `<details>`-Zeile pro Filmordner (`<outbox_dir>/Filme/<Titel (Jahr)>/…`). Aufgeklappt: Einzeldateien mit Status-Chip und Größe.
- **Serien:** Verschachtelte `<details>`:
  - **Show-Ebene:** `<details>` mit Show-Name, Gesamtgröße, Staffel-Anzahl, Status-Chip.
  - **Show-Metadaten** (`tvshow.nfo`, `poster.jpg` auf Show-Ebene): Eigene Teilzeile mit eigener Checkbox. Diese Metadaten sind *nicht* Teil der Folgen-Auswahl — sie können separat abgewählt werden (z. B. wenn der Nutzer das Poster lokal behalten will, aber den Rest aufräumen möchte).
  - **Staffel-Ebene:** Verschachteltes `<details>` pro Staffel mit Folgen-Zeilen.
  - **Folgen-Ebene:** Einzelne Episoden mit Status-Chip.
- **Präzedenzfall:** Maintainerr gruppiert auf Medienprojekt-Ebene (ganzer Film / ganze Serie) statt auf Einzeldatei-Ebene. Wir übernehmen das, gehen aber einen Schritt weiter mit der Show-Ebenen-Metadaten-Trennung.

**Inbox-DREIERLEI-Trennung:**
- **Gruppe 1: „Bereits verarbeitet & synchronisiert"** — Sync-Status `synced`. Standardmäßig **angehakt**. Erklärungstext: „Diese Projekte wurden bereits verarbeitet und sind auf NAS/Cloud gesichert."
- **Gruppe 2: „Nur Junk & Sample-Reste"** — Sync-Status `junk`. Standardmäßig **angehakt**. Erklärungstext: „DVD-Booklets, .url-Verknüpfungen, Sample-Videos und Systemdateien."
- **Gruppe 3: „Noch unverarbeitet"** — Sync-Status `local_only` oder `in_progress`. Standardmäßig **NICHT angehakt**. Erklärungstext mit Warn-Hint: „Diese Projekte sind noch nicht verarbeitet. Entfernen bedeutet: Import muss wiederholt werden."
- **Präzedenzfall:** Immich trennt „Lokal & auf Ziel gesichert" (safe to remove) von „Nur lokal / ungesichert" (not safe). Wir übernehmen dieses binäre Muster und erweitern es um die Junk-Kategorie.

### 2.3 Status-Chips und Vorauswahl-Optik

| Sync-Status | Chip-Text | Chip-Farbe (Token) | Checkbox-Default | Zusatz-Optik |
|-------------|-----------|---------------------|-------------------|--------------|
| `synced` | „Syncsicher" | `var(--success)` / `.status-badge.online` | ☑ Angehakt | Grüner Haken-Indikator, Zeile leicht hervorgehoben |
| `local_only` | „Nur lokal" | `var(--warning)` / `.status-badge.warning` | ☐ Nicht angehakt | Warn-Hint beim Anhaken (inline, kein `confirm()`) |
| `in_progress` | „In Bearbeitung" | `var(--accent)` / `.status-badge.running` | ☐ Gesperrt (disabled) | Tooltip: „Wird gerade verarbeitet — nach Abschluss verfügbar" |
| `junk` | „Junk" | `var(--text-muted)` / `.status-badge.neutral` | ☑ Angehakt | Grauton, unauffällig |
| `conflict` | „Konflikt" | `var(--danger)` / `.status-badge.offline` | ☐ Nicht angehakt | Warn-Hint: „Zieldatei existiert bereits — bitte prüfen" |

**Vorauswahl-Optik:**
- **Syncsicher (= angehakt):** Zeile mit dezenter success-hintergrund (`rgba(var(--success-rgb), 0.04)`). Kein harter Farbblock — nur eine Nuance dunkler/heller als `var(--bg-card)`.
- **Ungesichert (= abgewählt):** Zeile neutral. Beim manuellen Anhaken erscheint **inline** (nicht als `alert()`!) ein Warnhinweis unter der Zeile: „⚠ Diese Datei ist weder verarbeitet noch auf NAS/Cloud gesichert. Trotzdem in Quarantäne verschieben?"
- **Gesperrt (in_progress):** Checkbox `disabled`, Mauszeiger `not-allowed`, Tooltip beim Hover.

**Escape-/Fokus-Regeln (natives `<dialog>`):**
- `<dialog>` öffnet mit `showModal()`. `autofocus` liegt auf dem **ersten Filter-Tab** oder dem **Schließen-Button** — niemals auf dem Bestätigungs-Button (Marktrecherche: „autofocus auf eine sichere Steuerung").
- `Esc` schließt den Dialog **ohne Aktion** (natives `<dialog>`-Verhalten).
- Fokus-Falle: Natives `<dialog>` hat eine eingebaute Fokus-Falle. Kein Custom-Focus-Trap nötig.
- `alert()`/`confirm()` werden **vollständig entfernt**. Alle Rückmeldungen laufen inline:
  - Erfolgs-Meldung: Grüne Inline-Zeile im Footer nach Ausführung.
  - Fehler-Meldung: Rote Inline-Zeile im Footer mit Retry-Option.
  - Warnung beim Anhaken: Inline-Text unter der Projektzeile.

**Ergebnis-Meldung nach Ausführung:**
- Im Footer erscheint eine Inline-Zeile: „✓ N lokale Arbeitskopien von X Projekten (Y GB) in Quarantäne verschoben. Leere Ordner wurden entfernt."
- Der Dialog bleibt noch 3–5 Sekunden offen (damit der Nutzer die Meldung lesen kann), schließt dann automatisch — oder der Nutzer schließt manuell.
- Alternativ: Der Dialog zeigt die Meldung und ein „Schließen"-Button ersetzt den Bestätigungs-Button.

---

## 3. Copy / Terminologie

### 3.1 Banner-Zeile (Startseite)

| Element | Text |
|---------|------|
| **Banner-Text** | „✦ **N** Projekte (**Y GB**) sind auf NAS & Cloud gesichert und können lokal aufgeräumt werden." |
| **Primär-Button** | „Prüfen" (öffnet den Dialog) |
| **Snooze-Button** | „Ausblenden" (Session-Snooze) / „Für heute ausblenden" (24h-Snooze via `localStorage`) |
| **Wenn `folder-size-warning` aktiv** | „Speicherplatz-Warnung: Outbox belegt **Y GB** — davon sind **Z GB** (**N** Projekte) bereits syncsicher und können lokal aufgeräumt werden." |

### 3.2 Dialog-Header

| Element | Text |
|---------|------|
| **Titel** | „Lokale Arbeitskopien aufräumen" |
| **Versicherungs-Zeile** | „🔒 NAS- und Cloud-Bestand bleiben unberührt. Es werden nur lokale Arbeitskopien aus Inbox und Outbox in die Quarantäne verschoben." |
| **Erklärung „Outbox"** | „Die Outbox ist dein lokaler Zwischenordner für fertige Medien, bevor sie auf Speicherziele (NAS, Cloud) kopiert werden." (Ein-Satz-Erklärung, direkt unter dem Outbox-Sektions-Titel.) |
| **Erklärung „Inbox"** | „Die Inbox enthält importierte Mediendateien — sowohl verarbeitete Originale als auch noch unbearbeitete Importe." |
| **Erklärung „Quarantäne"** | „Quarantäne bedeutet: Die Dateien werden in einen sicheren Ordner verschoben, nicht gelöscht. Sie können jederzeit wiederhergestellt werden." (Im Footer-Bereich oder als `title`-Tooltip auf dem Bestätigungs-Button.) |

### 3.3 Status-Chips

| Status | Chip-Text | Kurzform (in Tabellenzeile) |
|--------|-----------|------------------------------|
| `synced` | „Syncsicher" | „Syncsicher ✓" |
| `local_only` | „Nur lokal — ungesichert" | „Nur lokal ⚠" |
| `in_progress` | „In Bearbeitung" | „Läuft …" |
| `junk` | „Junk / Sample-Rest" | „Junk" |
| `conflict` | „Konflikt — bitte prüfen" | „Konflikt ⚠" |

### 3.4 Gruppen-Labels

| Gruppe | Label | Erklärungstext (unter dem Label) |
|--------|-------|----------------------------------|
| Outbox > Filme | „Outbox — Fertige Filme" | „Lokale Zwischenkopien fertiger Filme, bereits auf NAS/Cloud gesichert." |
| Outbox > Serien | „Outbox — Fertige Serien" | „Lokale Zwischenkopien fertiger Serien, bereits auf NAS/Cloud gesichert." |
| Outbox > Dokus | „Outbox — Fertige Dokumentationen" | „Lokale Zwischenkopien fertiger Dokumentationen, bereits auf NAS/Cloud gesichert." |
| Inbox > Verarbeitet | „Inbox — Verarbeitet & synchronisiert" | „Diese Projekte wurden bereits vom Medienwerkzeug verarbeitet und sind auf NAS/Cloud gesichert. Die Original-Dateien werden nicht mehr benötigt." |
| Inbox > Junk | „Inbox — Junk & Sample-Reste" | „DVD-Booklets, .url-Verknüpfungen, Sample-Videos und Systemdateien (.DS_Store). Können bedenkenlos entfernt werden." |
| Inbox > Unverarbeitet | „Inbox — Noch unverarbeitet" | „⚠ Diese Projekte sind noch nicht verarbeitet worden. Entfernen bedeutet: Der Import muss wiederholt werden. Standardmäßig nicht ausgewählt." |

### 3.5 Bestätigungs-Button

**Muster:** „**N** lokale Arbeitskopien von **X** Projekten (**Y GB**) in Quarantäne verschieben"

Beispiele:
- „12 lokale Arbeitskopien von 8 Projekten (18,4 GB) in Quarantäne verschieben"
- „1 lokale Arbeitskopie (4,2 GB) in Quarantäne verschieben"
- Wenn nichts ausgewählt: Button `disabled`, Text: „Keine Projekte ausgewählt"

**Button-Stil:** `btn-danger` oder `btn-warning` — nicht `btn-primary`! (Audit: „Löschen / Quarantäne: Danger-Stil".) Quarantäne ist *reversibel*, aber dennoch eine riskante Dateioperation. Ein Warning-Stil (amber/orange) wäre angemessener als Danger (rot), weil die Dateien nicht gelöscht, sondern nur verschoben werden. **Empfehlung: `btn-warning` für Quarantäne-Verschiebung, `btn-danger` nur für echtes Löschen.**

### 3.6 Warnung bei manuellem Anhaken ungesicherter Projekte

**Inline unter der Projektzeile** (nicht als `alert()`):

```
┌─ Projekt-Zeile (manuell angehakt) ──────────────────────────────────┐
│  ☑ Neue.Import.Datei.mkv         [Nur lokal ⚠]  8,2 GB              │
│  ┌─ Inline-Warnung ───────────────────────────────────────────────┐ │
│  │ ⚠ Diese Datei ist weder verarbeitet noch auf NAS/Cloud        │ │
│  │   gesichert. Wenn du sie in Quarantäne verschiebst, muss der   │ │
│  │   Import wiederholt werden, um sie erneut zu verarbeiten.      │ │
│  │                                              [Trotzdem behalten]│ │
│  └────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
```

### 3.7 Snooze-Button

| Variante | Text | Verhalten |
|----------|------|-----------|
| Session-Snooze | „Ausblenden" | Banner verschwindet bis zum nächsten Seitenaufruf |
| Zeit-Snooze | „Für heute ausblenden" | Banner verschwindet für 24h (`localStorage` mit Zeitstempel) |
| Permanent | „Nicht mehr anzeigen" | Banner verschwindet dauerhaft (`localStorage` permanent) — nur in Settings reaktivierbar |

**MVP:** Nur Session-Snooze („Ausblenden"). Feinschliff: Zeit-Snooze.

---

## 4. Theme-Tokens & 5-Themen-Kompatibilität

### 4.1 Wiederverwendete Token/Klassen

| Zweck | Bestehende Klasse / Token | Kommentar |
|-------|--------------------------|-----------|
| Erfolg / Syncsicher | `.status-badge.online` | `background: rgba(16, 185, 129, 0.15); color: var(--success)` — hat bereits `superfood-light`-Override (`color: #047857`) |
| Warnung / Nur lokal | `.status-badge.warning` | `background: rgba(245, 158, 11, 0.15); color: var(--warning)` — hat bereits `superfood-light`-Override (`color: #92400e`) |
| Gefahr / Konflikt | `.status-badge.offline` | `background: rgba(239, 68, 68, 0.15); color: #f87171` — hat bereits `superfood-light`-Override (`color: #b91c1c`) |
| Neutral / Junk | `.status-badge.neutral` | `background: rgba(148, 163, 184, 0.12); color: var(--text-muted)` — hat `apple-black`- und `superfood-light`-Overrides |
| In Bearbeitung | `.status-badge.running` | `background: rgba(var(--accent-rgb), 0.16); color: var(--accent)` — nutzt den Accent-Token, theme-agnostisch |
| Card-Hintergrund | `var(--bg-card)` | Alle 5 Themes definiert |
| Surface-Hintergrund | `var(--bg-surface)` | Für Sektions-Hintergründe |
| Subtile Border | `var(--border-subtle)` / `var(--border-light)` | Für Trennlinien |
| Text primär | `var(--text-main)` | Projekt-Namen, Button-Text |
| Text sekundär | `var(--text-muted)` | Erklärtexte, Größen, Pfade |
| Monospace für Pfade | `var(--font-mono)` (via `.workspace-path-value`) | Alle Pfad-Anzeigen |

### 4.2 Neue Token (falls nötig)

Für den Aufräum-Flow brauche ich **keine neuen globalen Token**. Die bestehenden Status-Badge-Klassen decken alle 5 Sync-Status ab.

**Einzige Ergänzung:** Ein `--cleanup-suggestion-bg` für das Banner auf der Startseite. Aber auch das kann über bestehende Token laufen:
- `background: var(--bg-surface)` + `border: 1px solid var(--border-subtle)` — neutral, theme-agnostisch.
- Alternativ: `rgba(var(--accent-rgb), 0.06)` für eine dezente Accent-Tönung (wie der `smart-inbox-filter-chip.active`).

### 4.3 5-Themen-Matrix

| Theme | `--bg-card` | `--bg-surface` | `--text-main` | `--success` | `--warning` | `--danger` | Problem? |
|-------|-------------|----------------|---------------|-------------|-------------|------------|----------|
| `deep-space` | dunkel | dunkler | hell | grün | amber | rot | Keines — Default |
| `nordic-slate` | mittel-dunkel | dunkel | hell | grün | amber | rot | Keines |
| `amber-warmth` | warm-dunkel | dunkler | warm-hell | grün | amber | rot | Keines |
| `apple-black` | schwarz | dunkelgrau | weiß | grün | amber | rot | `status-badge.neutral` hat Override (`#a1a1a6`) — OK |
| `superfood-light` | weiß/creme | hellgrau | dunkel | dunkelgrün (`#047857`) | dunkel-amber (`#92400e`) | dunkelrot (`#b91c1c`) | **Kontrast-Check nötig:** `#047857` auf `rgba(16,185,129,0.12)` → ca. 4,8:1 ✓. `#92400e` auf `rgba(245,158,11,0.14)` → ca. 5,2:1 ✓. `#b91c1c` auf `rgba(239,68,68,0.12)` → ca. 5,1:1 ✓. Alle ≥ 4,5:1. |

**Regel:** Keine hartcodierten Farben (`#ff4757`, `#2ed573`, `rgba(255,255,255,0.01)`). Alles über Token. Die bestehenden `superfood-light`-Overrides in `style.css` (Zeilen 360–378) sind die Blaupause — für neue Elemente keine zusätzlichen Theme-Overrides nötig, solange die Token verwendet werden.

### 4.4 Kontrast-Regel

Audit-Vorgabe: „Status-Badge-Kontrast ≥ 4,5:1." Die bestehenden `.status-badge.*`-Klassen erfüllen das bereits für alle 5 Themes (siehe Matrix oben). Neue Elemente (Banner, Inline-Warnungen) nutzen `var(--text-main)` / `var(--text-muted)` — diese sind per Definition theme-kompatibel.

---

## 5. Priorisierung — MVP vs. Feinschliff

### MVP (Gate A2, erste Umsetzung)

| # | Feature | Begründung |
|---|---------|------------|
| 1 | **Startseiten-Banner** (Option A) | Proaktiver Vorschlag, Session-Snooze, kein Layout-Shift |
| 2 | **Natives `<dialog>`** mit Versicherungs-Zeile | Ersetzt das alte Custom-Overlay, Fokus-Sicherheit, Esc-Schließen |
| 3 | **Tabs [Alle] [Outbox] [Inbox]** | Ersetzt den Vorschalt-Schritt „Phase 1" |
| 4 | **Projekt-Zeilen mit `<details>`** | Chevron links, kein `<h3>` in `<summary>`, aufklappbare Einzeldateien |
| 5 | **Outbox-Gruppierung** (Filme pro Ordner, Serien Show→Staffel→Folge) | Projekt-Ebene statt Datei-Ebene |
| 6 | **Inbox-DREIERLEI-Trennung** (verarbeitet / junk / unverarbeitet) | Kritisch für Sicherheit — unverarbeitet = default abgewählt |
| 7 | **Status-Chips** (`synced`, `local_only`, `in_progress`, `junk`) | Farbe = Status, Text-Label + Icon, Token-basiert |
| 8 | **Vorauswahl-Logik** (syncsicher ✓, junk ✓, unverarbeitet ✗, in_progress gesperrt) | Immich-Drei-Stufen-Vertrauensformel |
| 9 | **Inline-Warnung** beim Anhaken ungesicherter Projekte | Ersetzt `alert()`/`confirm()` |
| 10 | **Bestätigungs-Button** mit Verb+Objekt+Zahl | „12 lokale Arbeitskopien (18,4 GB) in Quarantäne verschieben" |
| 11 | **Inline-Ergebnis-Meldung** im Footer | Ersetzt `alert()` nach Ausführung |
| 12 | **Show-Metadaten als eigene Teilzeile** (Serien) | `tvshow.nfo`/`poster.jpg` separat abwählbar |

### Feinschliff (Phase 2, nach MVP-Validierung)

| # | Feature | Begründung (zurückstellen) |
|---|---------|---------------------------|
| 1 | **Suche im Dialog** | Nützlich bei > 50 Projekten, aber MVP kommt auch ohne aus |
| 2 | **Sortierung** (nach Größe, Datum, Status) | Komfort, nicht kritisch |
| 3 | **Sammelklapp-Regeln** („Alle aufklappen" / „Alle zuklappen") | Nice-to-have bei verschachtelten Serien-Strukturen |
| 4 | **Option C (Banner in Warnung integriert)** | Erst evaluieren, wie oft beide Banner gleichzeitig greifen |
| 5 | **Zeit-Snooze** („Für heute ausblenden") | Session-Snooze reicht für MVP |
| 6 | **Fortschrittsbalken** in der Zusammenfassung | Visuelles Sugar, nicht funktional nötig |
| 7 | **Keyboard-Navigation** (Pfeiltasten zwischen Projektzeilen) | Accessibility-Verbesserung, aber `<details>` ist bereits tastaturbedienbar |
| 8 | **Drag-Select** (Maus über mehrere Checkboxen ziehen) | Power-User-Feature |
| 9 | **Dauerhaftes Snooze** + Settings-Reaktivierung | Komplexere Persistenz |
| 10 | **Automatischer Vorschlag beim Start** (nicht nur bei Scan) | Braucht Backend-Logik für „beim Start einmal prüfen" |

---

## 6. Referenz-Präzedenzfälle (zusammengefasst)

| Referenz | Was übernommen wird | Was bewusst ignoriert wird |
|----------|--------------------|-----------------------------|
| **Immich „Free Up Space"** (AGPLv3, UX-Referenz) | Drei-Stufen-Vertrauensformel: Verifikation vor Freigabe, Status-Trennung (syncsicher vs. nur lokal), Reversibilität über Quarantäne. Versicherungs-Zeile im Dialog. | Immichs Lösch-Button ist final (kein Quarantäne-Begriff). Wir bleiben bei „Quarantäne verschieben" statt „löschen". |
| **Google Photos „Speicherplatz freigeben"** (UX-Referenz, Negativbeispiel) | Sammel-Empfehlung statt hunderte Einzeldateien. | Die Verwechslungsgefahr „lokal freigeben vs. überall löschen" wird durch die explizite Versicherungs-Zeile und den Quarantäne-Begriff vermieden. |
| **Maintainerr / Cleanuparr** (MIT, UX-Referenz) | Dry-Run auf Projekt-Ebene (ganzer Filmordner, nicht einzelne `.nfo`-Zeilen). Schutz aktiver Jobs. Recycle-Bin statt hartem Löschen. | Komplexe Zeitregeln („Leaving Soon", Sehverlauf) gehören zur NAS-Bibliothekspflege, nicht zur Inbox/Outbox-Staging-Bereinigung. |
| **macOS/iCloud „Speicher optimieren"** (UX-Referenz) | Proaktiver, ruhiger Vorschlag + 1-Klick-Prüfdialog statt stilles Auto-Löschen. | Vollautomatisches Hintergrund-Abräumen wird bewusst abgelehnt (Kontrollverlust). |

Alle Referenzen sind **reine UX-Referenzen** — es werden keine Assets, kein Code und keine Screenshots aus diesen Projekten übernommen. Lizenzhinweis-Pflicht für Icons: Bestehende Lucide-SVGs des Projekts werden verwendet (keine neuen externen Abhängigkeiten).

---

## 7. Offener Informationsbedarf

Folgende Informationen fehlen für einen vollständigen Entwurf und müssen vor der Umsetzung geklärt werden:

1. **Backend-API-Shape:** Das Faktenpaket nennt einen „Vorschlag" für den Backend-Lieferumfang (Sync-Status pro Datei/Projekt). Die genaue API-Response-Struktur (`/api/paths/preview_clean` v2) ist noch nicht spezifiziert. Für die UI-Gruppierung brauche ich:
   - Projekt-Typ (Film/Serie/Doku/Anime) — wird der vom Backend erkannt oder nur aus der Ordnerstruktur abgeleitet?
   - Sync-Status pro Datei (`synced`/`local_only`/`in_progress`/`junk`) — Granularität: pro Datei oder pro Projektordner?
   - Für Serien: Staffelfolge-Erkennung — liefert das Backend `season`/`episode`-Metadata oder nur die Ordnerstruktur (`Staffel N/Folge`)?
   - Show-Metadaten (`tvshow.nfo`, `poster.jpg`) — werden die als eigene Einträge mit `is_show_metadata: true` flag geliefert?

2. **Quarantäne-Ordner:** Wo landet die Quarantäne? Ist es ein fester Ordner (`.quarantine/` neben Inbox/Outbox)? Oder konfigurierbar? Die Copy „in Quarantäne verschieben" setzt voraus, dass der Nutzer den Ort kennt oder im Dialog angezeigt bekommt.

3. **Bestehende Frontend-Tests:** Das Faktenpaket erwähnt, dass die IDs `#btn-paths-clean-trigger`, `#smart-inbox-group-banner`, `#folder-size-warning` etc. von bestehenden Frontend-Tests erwartet werden. Welche Tests? Müssen sie angepasst werden, wenn das Modal von einem Custom-Overlay auf `<dialog>` umgestellt wird?

4. **Scan-Kosten:** Ist der Scan teuer (große Verzeichnisse, Netzwerk-Pfade)? Wenn ja, braucht der Dialog einen expliziten „Scan starten"-Button statt Auto-Scan beim Öffnen. Das beeinflusst, ob der Vorschalt-Schritt komplett entfällt oder als „Scan auslösen"-Button im Dialog bleibt.

5. **Snooze-Persistenz:** Session-Snooze (bis Seitenaufruf) vs. `localStorage`-Snooze (24h/ permanent)? Für MVP ist Session-Snooze ausreichend, aber die Entscheidung beeinflusst, ob wir `localStorage`-Logik brauchen.

---

## 8. Hinweis zum Fehlstand der Designverfassung

Die Datei `docs/designsprache.md` existiert in diesem Arbeitsverzeichnis nicht. Alle Entscheidungen dieses Rohoutputs stützen sich ausschließlich auf `docs/frontend-trust-redesign-audit.md` als verbindliche Designleitplanken („Grundgesetz-Ersatz"). Es wurde **nicht** außerhalb des Arbeitsverzeichnisses nach der Datei gesucht. Falls die Designsprache zu einem späteren Zeitpunkt nachgereicht wird, müssen die Token-Zuordnungen (Abschnitt 4) und die Banner-Prioritätsregeln (Abschnitt 1) gegen sie gegengeprüft werden — insbesondere, ob der Audit als alleinige Quelle ausreicht oder ob die Designsprache zusätzliche Constraints setzt (z. B. andere Radien, andere Typografie-Skala, andere Icon-Pflichten).

---

*Ende des Grafik-Rohoutputs. Bereit für Archivierung unter `docs/sessions/2026-12-04-auto-cleanup-107/`.*
