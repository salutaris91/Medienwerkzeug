# Synthese — Kreativteam-Beratung „Rundum-Verbesserung & Straffziehen der Inbox" (2026-11-29)

- **Modus:** `beratung` — dieses Dokument ist das einzige Ergebnisartefakt; kein `briefing.md`, kein `ALEX_ZUSAMMENFASSUNG.md`, kein `plan-reviewer`, keine Code-Änderungen.
- **Stand:** Branch `feat/inbox-rundum` (e1b679d), Worktree `inbox-rundum`.
- **Konsultierte Rollen:** `scout`, `grafiker`, `produktberater`, `advocatus` — ungekürzte Rohoutputs in diesem Ordner: [`scout.md`](scout.md), [`grafiker.md`](grafiker.md), [`produktberater.md`](produktberater.md), [`advocatus.md`](advocatus.md).
- **Auftrag (Alex, wörtlich, Auszug):** „… dass man rund um die Inbox schaut, was man verbessern kann; z.B. auch während diese geladen wird, das transparent machen und ggf. weiterre Transparenz bzw. Komfort Features" / „… auch mal nach rechts und links denken, wie man die Inbox und so noch alles gleich mit verbessern und straffziehen kann."

---

## 1. Kernthesen je Rolle

### [scout]
- Die Inbox ist heute ein „schwarzes Loch": Der Nutzer sieht weder, was beim Laden passiert (Leere statt Ladezustand, geschluckte Fehler), noch was der 30-s-Blind-Cache verschluckt (veraltete Anzeige nach Job-Ende/Quarantäne/Import).
- Größter ungenutzter Hebel ist **Ehrlichkeit**: die UI soll jederzeit zeigen, was sie weiß, was sie prüft, was sie nicht weiß und warum.
- Komfort entsteht durch weniger Rätselraten, nicht durch mehr Buttons — jede Zeile soll vor dem Klick eine Frage beantworten.
- Top-3-Potenziale: (1) zweistufiges Laden + Zeitstempel + Fehlerzustand, (2) Job-Status + „was wird ignoriert?" direkt am Projekt, (3) Filter/Suche + Fokus-Modus.
- Dazu explizit als „Vision" gekennzeichnete Quergedanken: E-Mail-Metapher (gelesen/Archiv/Spam), Trockenlauf vor Verarbeitung, Duplicate-Detektor, Smart Defaults, Inbox-Timeline, Kontextmenü statt Button-Leiste, „Inbox-Puls".

### [grafiker]
- Die Smart Inbox ist ein **Arbeitswerkzeug, kein Dashboard**: bis zu 7 visuelle Elemente pro Zeile sind Rauschen statt Hierarchie (Vorbild: Linear-Issue-Zeile).
- Transparenz ist ein **Zweiphasenproblem**: Struktur (Name, Dateien, Datum) ist sofort möglich, ffprobe-Tiefe muss ehrlich als „Medienanalyse läuft…" nachgereicht werden.
- Die **doppelte Inbox-Darstellung** (Sidebar `#section-project-folders` ↔ Karte `#card-smart-inbox`) ist der größte IA-Bruch: zwei Quellen der Wahrheit, die durch den 30-s-Cache auseinanderdriften.
- Lade-, Fehler- und Leerzustände sind komplett unsichtbar (nur `console.error`) — verstößt gegen Leitprinzip 1 des Trust-Audits („Boring trust vor wow UI").
- „BEREINIGEN" sei ein Anti-Pattern (roter Danger-Button für angeblich keine Dateioperation) — **diese Prämisse ist faktisch falsch, siehe Dissens D3**; die Stil-Kritik richtet sich deshalb gegen Umbenennung/Klarheit, nicht gegen Danger per se.

### [produktberater]
- Die Inbox hat ein **Identitätsproblem, kein Feature-Problem**: zwei Render-Pfade für dieselben Daten sind der teuerste Hebel — erst verdichten, dann erweitern.
- **Hygiene vor Komfort**: #81 (lose `-thumb.jpg`) und #68 (fremde Ordner in Quarantäne) sind Datenmüll-/Datenverlust-Risiken; „alles andere baut auf Sand".
- Der 30-s-Blind-TTL ist der eigentliche Transparenz-Killer — ein Invalidierungs-Hook löst „80 % des Problems"; die sequenzielle Fetch-Kaskade ist ein 10-Zeilen-Fix.
- Etappenschnitt: **Etappe 1** = Pflicht-Hygiene + Transparenz-Grundausstattung; **Etappe 2** = Straffziehen + Sample-Hygiene (#90, #70, #95-Badge, Sidebar-Minimal); **Etappe 3** = Komfort-Kür (#71, #82, #87, #84).
- Bremst ausdrücklich: Skeleton mit Stufen-Anzeige, vollständiges zweistufiges Laden, WebSocket/SSE, Drag & Drop, Thumbnail-Grid, Fortschrittsbalken pro Projekt — jeweils mit Begründung (siehe § 2.4).

### [advocatus]
- Der blinde TTL-Cache ist ein „doppelter Lügner": ohne Lock (zwei parallele ffprobe-Kaltstarts bei Polling + Refresh) und mit vorgetäuschter Frische (R1/R2).
- Das eigentliche Risiko von #81/#68 ist nicht der Thumb, sondern die Frage **„wer darf welchen Ordner wann löschen"** — jede Ordner-Aufräumlogik unter `inbox_root` kann parallele, wegen #72 Pkt. 9 (`project_name:""`) nicht erfasste Jobs treffen (R6 kritisch, TOCTOU).
- Es existieren **drei verschiedene Video-Endungslisten** (6er-Zählung vs. 10er `GROUP_VIDEO_EXTENSIONS` vs. lokale Tupel) — ohne eine Wahrheitsquelle löscht jede Aufräumlogik zu viel oder zu wenig (R7).
- Ehrlichkeitsregel für alle Transparenz-Ideen: kein Zustand darf etwas behaupten, was er nicht hält („Aktualisiert vor…" nur aus echten Invalidierungsereignissen, R18; Optimistic-UI braucht Server-Revalidierung bei Klick, R17).
- Sechs Punkte sind **Blocker vor jeder Umsetzung** (§ 5), zwei davon `sicherheits-frage`; sieben Maßnahmen gibt er mit Auflagen sofort frei (§ 5 unten bzw. § 2.1 dieser Synthese).

---

## 2. Ideen-Landkarte

### 2.1 Pflicht-Hygiene & Lade-Transparenz (Kernpaket, Etappe-1-Kandidaten)
| Idee | Quellen | Aufwand | Anmerkung |
|---|---|---|---|
| #81 Kernfix: `{clean_title}-thumb.jpg` in `episode_allowed_files` (processor.py Z. 1960) — nur bei existierender Datei, mit Kollisions-Guard im Ziel | [produktberater MVP], [advocatus R4/§5.1] | S | Trivial, aber advocatus-Auflagen sind Teil des Fix |
| #68 Kernfix: `cleanup_empty_dirs` **niemals** auf `inbox_root`-Ebene bei Einzeldatei-Aufträgen | [produktberater MVP], [advocatus R6 (kritisch)/§5.4] | S–M | Schärfste Einzelkorrektur; ohne sie bleibt Datenverlust-Pfad offen |
| Gezielte Cache-Invalidierung statt blindem 30-s-TTL (Job-Ende nach vollständigem Commit, Quarantäne, Löschung, StreamFab-Import, BEREINIGEN) | [scout 2.5], [produktberater MVP], [advocatus R2 — mit Hook-Timing-Auflage] | S–M | Hook-Platzierung ist Blocker 2 (§ 5) |
| Single-flight-Lock für `_inbox_cache` | [advocatus R1/§5.2] | S | Verhindert doppelte ffprobe-Kaltstarts |
| Fetch-Kaskade parallelisieren / Inbox vorziehen | [produktberater MVP], [grafiker 2.5] | S | „10-Zeilen-Fix", Inbox erscheint 2–4 s früher |
| Sichtbarer Ladezustand (mind. Text „Inbox wird geladen…"; Skeleton optional) + Fehlerzustand mit Retry-Button | [scout 2.3], [grafiker 3.1/3.2], [produktberater MVP (Text)] | S | Streit nur über den Tiefengrad (D1) |
| `_neu.mkv`-Tempfiles vom Inbox-Scan ausschließen | [advocatus R3] | S | Halbfertige Job-Zustände nie anzeigen |
| Doppeltes `escapeHTML` in `itemDiv.title` fixen (#72 Pkt. 10a) | [advocatus R14/§5.5], [grafiker] | S | Risikofrei, kosmetisch sichtbar |
| **Optional/umstritten:** zweistufiges Laden („Struktur sofort, Codec nachreichend") + mtime-Codec-Cache `(mtime,size)` | [scout 2.1/2.2], [grafiker 3.1/3.4], [advocatus §5.3 mit Auflagen] — **abgelehnt als Etappe-1-Ballast von [produktberater]** | M | Dissens D1; Empfehlung Kompromiss § 7 |
| **Gesperrt bis Klärung:** Quellordner-Quarantäne nach `files[]`-Erfolg (inkl. Sample-/Release-Beifang) | [scout 2.7 Kontext], [produktberater Etappe 2], [advocatus §4 Blocker 1 — sicherheits-frage] | M | Bewusst NICHT in Etappe 1; § 5 |

### 2.2 Straffziehen / Entschlackung (Etappe 2)
| Idee | Quellen | Anmerkung |
|---|---|---|
| Sidebar ↔ Smart Inbox entdoppeln: Sidebar wird Navigationsanker, Karte bleibt Arbeitsbereich | [grafiker 4.1 (pur: inkl. Wizard-Flow entfernen)], [produktberater (minimal: Zähler + Anker)], [advocatus R19 (Referenz-Inventur Pflicht)] | Tiefe umstritten — Dissens D2 |
| BEREINIGEN: Benennung/Platz/Stil nach **funktionaler Klarstellung** | [grafiker 4.2], [produktberater §3] | Prämisse faktisch korrigiert — Dissens D3 |
| Reason-Chips zu einem Meta-Segment bündeln; Filename-Subtitle + Typ-Override in aufklappbaren Detailbereich | [grafiker 4.3] | Entspricht Linears Zeilenhierarchie |
| Inbox/Outbox-Pfade kompakt einzeilig; „Berechne…" → Mini-Skeleton; „Öffnen" als Textlink | [grafiker 4.4] | Reines CSS/Markup |
| Gruppenbanner violett-reduziert; Sort-Bar nur bei >3 Projekten, „Sortieren:"-Label weg | [grafiker 4.5] | Banner wird Information, nicht Eye-Catcher |
| Quarantäne-Button optisch zurückstufen (icon-only secondary) | [grafiker 4.6] — **Spannung zu [advocatus R20]** (erst Confirm + „nicht aktiv verarbeitet"-Guard) | Dissens D4 |
| #95-Spiegelung: Status-Chip (`queued/running/pausing/paused/cancelling`) ersetzt den Verarbeiten-Button in der Zeile | [scout 2.6], [grafiker 3.5], [produktberater Etappe 2] | Bestehendes `.status-badge`-Muster, keine neuen Tokens |
| Endungslisten konsolidieren (#72 Pkt. 8 / #90 R5) | [advocatus R7 — Blocker 4], [produktberater Etappe 2] | Voraussetzung für jede Aufräumlogik |

### 2.3 Komfort-Erweiterungen (Etappe 3 / Optionen)
| Idee | Quellen | Anmerkung |
|---|---|---|
| „Was wird ignoriert?" pro Projekt (Samples, Begleitdateien, leere Ordner) | [scout 2.7] | Backend liefert ignorierte Dateien mit |
| Sample **sichtbar** machen statt still ignorieren (<300 MB „Sample vermutet", #90 R3) | [advocatus §5.6] | Vertrauensgewinn, fast kein Risiko |
| „Warum nicht gruppierbar?"-Erklärung + Merge-Angebot (#84) | [scout 2.8] | Macht `clean_show_name`-Problem bedienbar |
| Suche + Chip-Filter (Typ/Profil/Codec) in der Karte (#70) | [scout 2.9], [produktberater Etappe 2] | Rein clientseitig auf bestehenden Daten |
| Fokus-Modus „nur Neue (24–48 h)" | [scout 2.16] | S, Frontend-only |
| Altershinweis „liegt seit X Tagen hier" | [scout 3.4] | S, sanfter Ordnungsdruck |
| „Inbox-Rückkanal": zeigen, warum ein Projekt nicht in der Outbox landete | [scout 3.3] | M; hängt an Job-Ergebnis-Verknüpfung |
| Mehrdatei-Ordner aufklappen (#71), Banner-Sofortstart sortiert (#87), ignorierte Gruppen bei neuen Folgen (#82), `clean_show_name`-Kollisionen (#84) | [produktberater Etappe 3] | Kür nach Stabilitätsnachweis |
| Celebratory Empty State „Inbox leer ✓" | [scout 2.10] | S, reine Motivation |
| „Inbox-Puls" (dezenter Aktivitätsbalken bei laufenden Jobs) | [scout 3.1, Vision] | Nur mit ehrlicher Datenquelle (R18 beachten) |

### 2.4 Bewusst verworfen / später (mit Begründung und Rolle)
- **Skeleton mit Stufen-Protokoll** („Scanne Ordner…/Analysiere Codecs…/Fertig") — verworfen [produktberater]: neues API-Protokoll für minimalen UX-Gewinn; einfacher Ladezustand reicht.
- **Vollständiges zweistufiges Laden als eigener Endpunkt-Split** — zurückgestellt [produktberater] gegen [scout]/[grafiker]; Entscheidung vertagt bis Messung nach Etappe 1 (Kompromiss D1/§ 7), nicht verworfen.
- **WebSocket/SSE-Echtzeit** — verworfen [produktberater] (6-s-Poll genügt Einzelnutzer; Auth/Reconnect eigenes Projekt); [scout 2.1] selbst nennt SSE als komplexeste Variante.
- **Drag & Drop Projekte → Queue** — später [scout 2.12 Vision], abgelehnt für diesen Scope [produktberater] (Sidebar-`draggable` ist Legacy; erst verdichten).
- **Fortschrittsbalken pro Projekt** — verworfen [produktberater]: dupliziert `#dashboard-queue-compact`; Status-Badge (#95) reicht.
- **Thumbnail-Grid/Vorschau** — verworfen [produktberater]: vervielfacht ffprobe-Kaltstarts auf der NAS; [advocatus R11] stützt das.
- **Duplicate-Detektor (Hash)** — später [scout 2.14, XL]: SMB-Performance kritisch.
- **Smart Defaults aus Historie** — später [scout 2.15, XL]: falsche Defaults schaden mehr, als sie nützen.
- **Inbox-Timeline, Gesundheits-Dashboard, Download-Prognosen** — später [scout 2.11/2.17/3.5]: eigene Features mit eigenem Backend, nicht Inbox-Rundum.
- **E-Mail-Metapher (gelesen/Archiv/Spam)** — später [scout 3.2]: braucht neues Status-Konzept jenseits verarbeitet/nicht-verarbeitet.
- **Kontextmenü statt Button-Leiste** — später [scout 2.18]: erst nach dem Straffziehen bewerten.
- **Startseiten-Redesign komplett (#45), StreamFab-Orte zusammenführen, Auto-Leeren der Quarantäne (#32)** — verworfen für dieses Paket [produktberater]: eigene Roadmap-Punkte, Scope creep.
- **Quarantäne-Aufräumlogik `inbox_root`-weit** — gesperrt [advocatus §4.1] bis Blocker-Klärung (§ 5), unabhängig von Etappenzuordnung.

---

## 3. Einigkeit

1. **Der 30-s-Blind-TTL ohne Invalidierung ist der Kern des „UI hinkt"-Gefühls** — gezielte Invalidierung ist Pflicht und billiger als jede neue UI-Schicht. (alle vier Rollen)
2. **#81-Thumb-Fix und #68-`inbox_root`-Schutz stehen vor jedem Komfort** — Datenhygiene ist Etappe 1. ([produktberater], [advocatus]; [scout] teilt die Hygiene-Rahmung implizit)
3. **Sichtbarer Lade- und Fehlerzustand in `#smart-inbox-list` ist nicht verhandelbar** — die aktuelle `console.error`-Stille ist der gravierendste Transparenz-Mangel. ([scout], [grafiker], [produktberater]; [advocatus] mit Ehrlichkeits-Auflagen R17/R18)
4. **Die Doppel-Darstellung Sidebar ↔ Smart Inbox ist der größte IA-Bruch** und muss verdichtet werden — Richtung einhellig: Sidebar wird Navigation, Karte bleibt Arbeitsbereich. ([grafiker], [produktberater]; Tiefe umstritten, siehe D2; [advocatus] mit Regressions-Auflage R19)
5. **Fetch-Kaskade parallelisieren bzw. Inbox vorziehen** — kleiner Fix, sofort spürbar. ([grafiker] Befund 2.5, [produktberater] MVP; [scout] 2.1 als Teil seines Transparenz-Pakets)
6. **Keine neuen Drittanbieter-Abhängigkeiten** — alles basiert auf bestehendem CSS-Variablen-System, `.status-badge`-Muster und Lucide-Inline-SVGs. ([grafiker] explizit; [scout]/[produktberater] implizit; [advocatus] ohne Einwand)
7. **Die Endungslisten-Inkonsistenz ist ein Dauerherd**, der vor/viel jeder Aufräumlogik konsolidiert werden muss. ([advocatus] R7 als Blocker, [produktberater] #72 Pkt. 8 in Etappe 2)

---

## 4. Dissens — explizit dokumentiert

### D1 — Zweistufiges Laden + Skeleton: Volles Programm vs. Minimalösung
- **[scout]**: `/api/inbox/analyze?phase=structure` (Struktur <200 ms) + Codec-Badges die im Hintergrund nachploppen = Top-Potenzial 1, „nah umsetzbar" (M).
- **[grafiker]**: Skeleton-Zeilen + „Medienanalyse läuft…"-Chip als Kern seines Zustandssystems (§ 3.1/3.4).
- **[advocatus]**: bedingt dafür (§ 5.3) — mtime-Codec-Cache reduziert NAS-Last messbar; Auflagen: Key `(mtime,size)`, Invalidierung bei Pfadwechsel, `_neu.mkv`-Ausschluss (R11/R12).
- **[produktberater]**: abgelehnt als Etappe-1-Bestandteil — „bei 15–30 Projekten kein Flaschenhals", N+1-API-Design = Wartungsballast; Invalidierung + Parallelisierung löse dasselbe billiger; Skeleton mit Stufenanzeige explizit „verzichtbar"-Idee.
- **Dokumentierter Kompromiss (kein Konsens der Rollen, nur Empfehlung § 7):** Etappe 1 bekommt Lade-/Fehlerzustand + Invalidierung + Parallelisierung OHNE neuen API-Split; bleibt der Kaltstart danach spürbar, folgt der Zweiphasen-Endpunkt als eigene kleine Etappe. Die Vollversion nach scout/grafiker bleibt damit als **verworfene Alternative für Etappe 1, nicht widerlegt**, dokumentiert.

### D2 — Tiefe der Sidebar-Entdopplung
- **[grafiker] 4.1:** Sidebar wird reine Navigation; ihr eigener Klick-Flow (`selectProject` → `#context-series`/`#context-movie`/Film-Wizard) **entfällt** komplett.
- **[produktberater]:** nur Minimal-Eingriff — Sidebar reduziert auf „Inbox-Projekte (N)"-Zähler + Navigationsanker; alte Detailansicht bleibt erreichbar.
- **[advocatus] R19:** warnt vor Regression — Wizard-/Detail-Flows hängen an der Sidebar; vor jedem Umbau Referenz-Inventur (Greps auf IDs/Handler), sonst Shim behalten.
- **Offen.** Empfehlung § 7 folgt produktberater + advocatus-Auflage; grafikers Voll-Variante als weitergehende Alternative dokumentiert.

### D3 — BEREINIGEN: Falsche Prämisse korrigiert, Naming offen
- **[grafiker]**: „keine Dateioperation", daher Danger-Stil = Anti-Pattern; Umbenennung zu „Pfade prüfen".
- **[produktberater]**: Umbenennung zu „Leere Ordner entfernen" / „Aufräumen".
- **Faktencheck durch das Chat-Modell in dieser Session** (eigenes Lesen, `gui/api/project_api.py` Z. 799–854): `/api/paths/clean` verschiebt die vom Frontend übergebenen Inbox-/Outbox-Dateien via `trash.send_to_trash(..., force=True)` **in die Quarantäne** und räumt anschließend leere Ordner auf. Die Aktion ist also **destruktiv** (Datei-Quarantäne + Ordnerlöschung).
- **Konsequenz:** [grafiker] Prämisse ist widerlegt — Danger-Stil ist nicht per se falsch, aber der Name „BEREINIGEN" und beide Namensvorschläge irreführen („Pfade prüfen" verspricht Nicht-Destruktivität; „Leere Ordner entfernen" verschweigt die Datei-Quarantäne). Offener Punkt: Funktion ggf. aufteilen (Dateien vs. leere Ordner) und Vorschau anzeigen, was in Quarantäne wandert. Als **offenes Risiko** in die Briefing-Phase übernommen.

### D4 — Quarantäne-Button: ruhiger vs. sichtbarer machen
- **[grafiker] 4.6:** Downgrade zu icon-only secondary (Zeile entrümpeln).
- **[advocatus] R20:** kein UI-Undo; vor jeder optischen Beruhigung Confirm-Dialog mit Zielordner-Name + Guard „nicht aktiv verarbeitet".
- **Spannung:** rein visuelle Beruhigung kann Fehlklicks sogar fördern. Empfehlung § 7: erst Guard/Confirm, dann Styling.

### D5 — „Aktualisiert vor…" — Frische-Indikator
- **[scout] 2.4 / [grafiker] 3.6:** wollen die relative Zeitangabe im Karten-Kopf.
- **[advocatus] R18:** lügt, solange der Server blind aus dem TTL-Cache bedient; erlaubt nur aus echtem `_inbox_cache_time` + Invalidierungsereignissen.
- **Auflösung als Reihenfolge-Zwang:** Anzeige erst NACH der echten Invalidierung (also Etappe 1 → Indikator frühestens danach), nie als Ersatz dafür.

### D6 — Cache-Invalidierung: Hook-Platzierung & Prozessmodell
- **[scout] 2.5:** „S — 4–5 Hooks an bestehenden Punkten".
- **[advocatus] R3/R13 + Blocker 2/3:** Invalidierung muss NACH vollständigem Job-Commit erfolgen (sonst Race auf halb-umgezogene Dateien); und: bei >1 Flask/Gunicorn-Worker ist prozess-globale Invalidierung wirkungslos. Die Worker-Zahl konnte in diesem Lauf **nicht verifiziert werden** (Dockerfile-Lesezugriff nicht erfolgt) → erste Klärungsaufgabe der Briefing-Phase.

---

## 5. Offene Risiken & Eskalations-Kandidaten (Pflicht-Klärung vor Umsetzung)

Aus [advocatus § 4], Klassen gemäß Hausregeln (`design-frage` / `sicherheits-frage` = Freigabepunkte, die ausschließlich Alex beantwortet):

1. **[sicherheits-frage]** Wer darf welchen Ordner wann löschen? Datei-Claim-Registry (größerer Aufwand) vs. strikte Heuristik („nur eigener Quellordner, nur Status `done`/`failed-final`, nie `inbox_root` selbst, nie bei `_neu.mkv`-Resten"). → **Ohne diese Antwort wird keine Quellordner-Quarantäne umgesetzt.**
2. **[design-frage]** Invalidierungs-Hooks: Platzierung (Processor-Thread vs. Flask-Kontext) und Timing (nach `commit_job_manifest` vs. Cache pro Request).
3. **[sicherheits-frage]** Deployment-Fakt: läuft die App single-process oder mit mehreren Flask/Gunicorn-Workern? (Bestimmt Wirksamkeit des gesamten Cache-/Invalidierungs-Designs, R13.)
4. **[design-frage]** Eine Video-Endungs-Wahrheitsquelle (10er-Liste) oder bewusst getrennte Anzeige- vs. Verarbeitungsliste? (R7.)
5. **[design-frage]** Quarantäne-Undo-Politik: Confirm-Dialog + Guard ausreichend, oder echtes Undo gewünscht? (R20.)
6. **[design-frage]** Abbruch-/Pause-Semantik (#95-Matrix): nur `done`/`failed-final` räumt auf — oder auch `failed` mit vollständigem Outbox-Manifest?

Weitere offene Risiken (nicht blockierend, aber zu testen/verifizieren):
- Systematischer XSS-/Escaping-Audit aller `renderSmartInboxList`-Felder ([advocatus] R15; eigene Restrisiko-Notiz: Felder vor Z. 14260 ungeprüft).
- Symlink-Behandlung (`followlinks=False`, `islink`-Guards) und durchgängige `move_with_fallback`-Nutzung bei allen Move-Pfaden ([advocatus] R9/R10).
- SMB-Besonderheiten: `mtime`-Granularität/Uhren-Drift als Cache-Key ([advocatus] R12), Case-Collision-Lookups ([advocatus] R16).
- BEREINIGEN-Funktion ist destruktiver als ihr Name ([grafiker]-Prämisse widerlegt, D3) — Namens-/Aufteilungsentscheidung offen.

---

## 6. Quellen, Referenzen & Lizenzen

**Externe Referenz-Apps/Patterns — reine Inspiration, keine Code-Übernahme:**
| Referenz | Genannt von | Nutzung | Lizenzhinweis |
|---|---|---|---|
| Linear (Issue-Listen-Zeilenhierarchie, Status-Chips, dezente Sort-Toolbar) | [grafiker 5.1] | Pattern-Referenz aus gesichertem Wissen; bewusst ignoriert: Cmd+K/Command-Palette | Kein Code, keine Assets übernommen → keine Lizenzrelevanz |
| macOS Finder / Apple Files (Sidebar = Navigation, Status-Footer) | [grafiker 5.2] | Pattern-Referenz (IA-Trennung Navigation ↔ Arbeitsbereich) | wie oben |
| GitHub File List (Skeleton-Rows, Inline-Error mit Retry) | [grafiker 5.3] | Pattern-Referenz für Lade-/Fehlerzustände | wie oben |

**Interne verbindliche Referenzen:** `gui/static/style.css` (CSS-Variablen/Themes, `.status-badge`, `.btn-*` — alle grafiker-Entwürfe nutzen ausschließlich bestehende Custom Properties), `docs/frontend-trust-redesign-audit.md` (Leitprinzipien, Statusmodell, Risk-Action-Policy, Copy-Regeln), `ROADMAP.md` (#45/#68/#70/#71/#72/#81/#82/#84/#87/#90/#95).

**Ergebnis Abhängigkeitsprüfung: Keine neuen Drittanbieter-Abhängigkeiten.** Alle vier Rollen kommen ohne neue Bibliotheken, Assets, Fonts oder Codes aus; Lucide-Icons (`alert-circle`, `search-check`, `chevron-right`) sind bereits als Inline-SVGs im Projekt vorhanden. SSE/WebSocket wurde nur als Möglichkeit erwähnt und von [produktberater] verworfen. Keine unklaren Lizenzen, keine Lizenz-Blocker.

---

## 7. Executive Recommendation (für Alex)

**Empfehlung:** Übergang in die Briefing-Phase mit diesem Schnitt — **Etappe 1 „Ehrliche Basis"**: #81-Thumb-Fix (mit Existenz-/Kollisions-Guard) + #68-`inbox_root`-Schutz + gezielte Cache-Invalidierung mit Single-flight-Lock und `_neu.mkv`-Ausschluss + Fetch-Parallelisierung + sichtbarer Lade-/Fehlerzustand (Minimalvariante, ohne neuen API-Split) + Double-Escaping-Fix. **Etappe 2 „Straffziehen"**: Sidebar-Minimalverdichtung (nach Referenz-Inventur), BEREINIGEN-Klärung + Umbenennung, Chip-/Banner-/Sort-Bar-Entschlackung, #95-Status-Chips, #70-Filter, #90-Sample-Sichtbarkeit, Endungslisten-Konsolidierung. **Etappe 3 „Komfort"**: #71/#82/#87/#84 + scout-Kleinigkeiten (Fokus-Modus, Altershinweis, Empty State). **Die Quellordner-Quarantäne bleibt bis zur Beantwortung der §-5-Blocker gesperrt** — sie ist der einzige Punkt, in dem „Aufräumen" zu Datenverlust kippen kann ([advocatus]).

**Kurzbegründung:** Alle vier Rollen laufen in einem Punkt zusammen: blinder TTL + unsichtbare Lade-/Fehlerzustände + #81/#68 sind die tatsächlichen Schmerzen; daran herrscht Einigkeit (§ 3). Etappe 1 ist klein, im Alltag sofort spürbar und entschärft die Risiken, auf denen alle späteren Etappen stehen. Der einzige echte Streit (D1) lässt sich durch Messen statt Diskutieren lösen.

**Trade-off / wichtigster Nachteil:** Etappe 1 fühlt sich „unspannend" an — keine Komfort-Features, kein Redesign; und der Kaltstart bleibt evtl. spürbar, bis über das zweistufige Laden entschieden ist. Größtes Restrisiko: Ist die App mehrprozessig (Blocker 3), trägt das gesamte Invalidierungs-Design nicht — diese Frage muss die Briefing-Phase zuerst klären.

**Zeitschätzung nach Hausregel (KI vs. Mensch):** Die KI-Implementierung von Etappe 1 ist ein einzelner, eng umrissener Gate-A2-Lauf (`--worker-model standard`, wie [produktberater] empfiehlt). Der Engpass ist nicht das Coding, sondern **Alex' Review der Datei-Verschiebe-Logik (#81/#68)** und die Beantwortung der sechs Klärungspunkte — das ist die reale Taktzeit.

**Konkrete Entscheidungsfragen an Alex** (je mit Default-Empfehlung; die Entscheidung trifft ausschließlich Alex):

1. **Etappenschnitt** wie oben (1: Hygiene + ehrliche Ladezustände; 2: Straffziehen; 3: Komfort)? → *Default: Ja.*
2. **Zweistufiges Laden (D1):** (a) Minimalösung jetzt, nach Invalidierung messen, Zweiphasen-Endpunkt nur bei Bedarf — oder (b) scout/grafiker-Vollprogramm direkt in Etappe 1? → *Empfehlung: (a).*
3. **Sidebar-Entdopplung (D2):** (a) Minimalvariante (Zähler + Anker, alte Detail-/Wizard-Flows bleiben) — oder (b) grafikers reine Navigations-Sidebar inkl. Entfernen des Sidebar-Klick-Flows? → *Empfehlung: (a), (b) erst nach Referenz-Inventur.*
4. **BEREINIGEN (D3):** Funktion ist verifiziert destruktiv (Dateien → Quarantäne + leere Ordner entfernen). (a) Danger-Stil behalten + ehrlicher Name (z. B. „Altdaten in Quarantäne") — oder (b) in zwei getrennte Aktionen aufteilen (Datei-Altdaten vs. leere Ordner)? → *Empfehlung: jetzt (a), (b) als Etappe-2-Kandidat.*
5. **Quellordner-Quarantäne (Blocker 1, sicherheits-frage):** Datei-Claim-Registry (aufwändiger, sicherer) vs. strikte Heuristik (nur eigener Quellordner, nur `done`, nie `inbox_root`, nie mit `_neu.mkv`-Resten)? → *Empfehlung: Heuristik jetzt, Registry nur wenn ein realer Kollisionsfall auftritt. Umsetzung erst nach deinem Go.*
6. **Deployment-Fakt (Blocker 3):** Darf die Briefing-Phase als ersten Schritt die Worker-Zahl in Dockerfile/compose verifizieren, bevor das Cache-Design finalisiert wird? → *Empfehlung: Ja — das ist die Voraussetzung für Frage 5 und die gesamte Invalidierungsarchitektur.*
7. **Quarantäne-Fehlklickschutz (D4/R20):** Confirm-Dialog mit Zielordner-Name + „nicht aktiv verarbeitet"-Guard statt echtem Undo? → *Empfehlung: Ja; echtes Undo nur auf Alex-Expresswunsch.*

---

## 8. Grenzen dieses Laufs

- Keine Änderungen an Produktions- oder Testcode; keine Git-Schreiboperationen; keine Commits (Doku-Ablage gemäß Auftrag, alles Weitere nur nach Alex-Go).
- Kein `briefing.md`, keine `ALEX_ZUSAMMENFASSUNG.md`, kein `plan-reviewer` — Modus `beratung`.
- Keine Entscheidungen stellvertretend für Alex: § 7 enthält Empfehlungen mit begründeten Defaults, die Antworten liegen ausschließlich bei Alex (Freigabepunkte).
- Alle Aussagen sind den Rollen zugeordnet; Abweichungen und Risiken sind in § 4/§ 5 als Dissens bzw. offene Risiken dokumentiert, verworfene Alternativen in § 2.4 mit Begründung.
