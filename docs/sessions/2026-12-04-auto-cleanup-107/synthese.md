# Synthese — Kreativteam-Beratung: Automatischer Aufräum-Vorschlag Inbox/Outbox & Projekt-Darstellung (`ROADMAP #107`, 2026-12-04)

> **Modus:** beratung (kein `briefing.md`, keine `ALEX_ZUSAMMENFASSUNG.md`, kein `plan-reviewer`, kein `rechercheur`, kein `repo-operator`).
> **Grundlagen:** Kickoff-Auftrag mit verifiziertem Faktenpaket (Stand `fbab2b4`), `docs/sessions/2026-12-04-auto-cleanup-107/marktrecherche.md`, `docs/frontend-trust-redesign-audit.md`, `ROADMAP.md` (#45; Hinweis: ein #107-Abschnitt fehlt in `ROADMAP.md` — Datei endet bei #106, siehe Notizen).
> **Konsultierte Rollen (Rohoutputs ungekürzt im Session-Ordner):** `produktberater.md`, `grafiker.md`, `advocatus.md`, `scout.md`.
> **Entscheidungen in dieser Synthese sind Vorschläge — Alex entscheidet.**

---

## 1. Kernthesen je Rolle

**[produktberater]** — Das heutige Werkzeug ist „in zwei Arten halbfertig: Es weiß nicht, was synchronisiert ist, und es weiß nicht, was gerade in Arbeit ist“ — die Voll-Vorauswahl alles Häkchen sei deshalb **aktiv gefährlich**, nicht nur verbesserungsbedürftig. Empfehlung: **zweigleisiger Sync-Nachweis** (NAS live per `os.stat` = Goldstandard; Cloud per kleinem `data/sync_ledger.json`, das `clear_finished_jobs()` überlebt; Inbox nicht über Namen/Größe, sondern über die Kette „Job done + `delete_original=False` + Outbox-Entsprechung ihrerseits synchronisiert“). Altbestände über einmaligen Baseline-Scan. NAS offline ⇒ Vorschlag komplett unterdrücken („niemals auf Verdacht aufräumen“). Präferenz: **Ansatz 2 (Hybrid) in zwei Gate-A2-Etappen** (E1 `standard`: Sync-Engine + Sicherheit + Projekt-Dialog; E2 `light`: Startseiten-Vorschlag + Cloud-Ledger + Feinschliff).

**[grafiker]** — Gestaltung folgt konsequent dem Trust-Audit („Boring trust“, „Farbe ist Status“, Konsequenzklarheit). Startseiten-Integration: **3 Optionen** (A: eigenständiges einzeiliges Vorschlags-Banner analog `#smart-inbox-group-banner` — MVP-Empfehlung; B: Zähler-Chip in der Outbox-Zeile — ruhigste, aber übersehbar; C: Vorschlag absorbiert in `#folder-size-warning` — wenigste Banner-Kollision, Feinschliff). Prioritätsregel bei Gleichzeitigkeit: Warnung > Vorschlag > Gruppen-Banner. Dialog: natives `<dialog>` mit **dauerhaft sichtbarer Versicherungs-Zeile** („NAS- und Cloud-Bestand bleiben unberührt …“), Tabs statt Vorschalt-Schritt, verschachtelte `<details>` (Filmordner; Serie→Staffel→Folge; Show-Metadaten als separat abwählbare Teilzeile), Inbox-Dreiteilung (verarbeitet ✓ / Junk ✓ / unverarbeitet ✗ mit Inline-Warnung beim Anhaken), Status-Chips `synced/local_only/in_progress/junk/conflict` ausschließlich über bestehende `.status-badge.*`-Tokens (5-Themen-Matrix geprüft, Kontrast ≥ 4,5:1), Bestätigungs-Button im **Warning- statt Danger-Stil** („12 lokale Arbeitskopien von 8 Projekten (18,4 GB) in Quarantäne verschieben“), `alert()`/`confirm()` komplett raus. **Keine neuen Design-Token nötig.**

**[advocatus]** — **Architektonischer Kernbefund: „Die Outbox-Datei ist KEIN Sync-Beweis“** — sie wird per `shutil.move` erzeugt, *bevor* irgendein Transfer läuft (`processor.py:3005` vor `_queue_movie_targets_for_file`); jede Erkennung, die Outbox-Präsenz grün wertet, ist konstruktiv falsch. **Verifizierter [kritisch]-Datenverlustpfad im Bestand:** `send_to_trash` (`trash.py:53–159`) löst `realpath` auf und verschiebt bei einem **Symlink das Ziel, nicht den Link**; `get_allowed_roots` (`utils.py:239–284`) lässt `nas_root` als erlaubte Zone durch; der Clean-Endpoint ruft zusätzlich `force=True` (`project_api.py:847,861`) auf, was den NAS-Metadaten-Guard (`trash.py:60`) umgeht → ein Inbox-/Outbox-Symlink aufs NAS kann beim „Aufräumen“ **echte NAS-Dateien in die Quarantäne befördern**. Weiter: `get_claimed_inbox_top_folders()` deckt nur Inbox-Top-Level ab, für **laufende Outbox-Transfers existiert keine Sperr-Query** (muss neu gebaut werden, ansatzweises Mapping über `prepare_outbox_manifest_entry`, `processor.py:2998`). Größen-Gleichheit taugt nur als **Ausschluss-, nicht als Positiv-Beweis** (Zufallsgleichheit, Schnittfassungen); 0-Byte und `.mwtmp`/`.part`-Teildateien müssen explizit ausgeschlossen werden; Stale-Mount (alter NAS-Bestand bei fehlgeschlagenen rsyncs) kann falsch grün urteilen → Mount-/Health-Gate vor jedem Urteil. **Ledger-Grundsatz: „Ledger = ‚wohin prüfen‘, nie ‚ist gesichert‘“ — Live-NAS-Prüfung bleibt auch MIT Ledger Pflicht** (Drift: NAS-Datei später manuell gelöscht). TOCTOU: `POST clean` muss zum Ausführungszeitpunkt jede Datei re-validieren (Sperre, Confinement, Soll-Ist); Dry-Run-Liste == Ausführungsliste; Idempotenz bei Doppelklick; Teilfehler im Batch atomar und ehrlich berichten. Positiv verifiziert: Quarantäne liegt **je Quell-Mount** (`.medienwerkzeug-trash` via `st_dev`, `trash.py:32–51`), Cross-Device-EXDEV-Sorge damit weitgehend entschärft; `send_to_trash` ist bei fehlender Datei bereits idempotent. Drei Risiken, die er **nie ohne Alex-Entscheidung** akzeptiert: (1) Sync-Erkennung ohne Live-NAS-Gegenprüfung, (2) Symlink-Quarantäne aufs NAS inkl. `force=True`, (3) Outbox-Aufräumen ohne atomare Job-Sperre — „nicht einmal ‚nur Vorschlag‘“.

**[scout]** — Fast alles Notwendige ist schon da: **(a) Sofort-Hebel:** A1 1:1-Pfadmapping als Live-Verifikation (~30 Zeilen — „der Kern von #107“), A2 NAS-Mount-Health-Gate (~15 Zeilen — „Pflicht vor allem anderen“), A3 bestehende Job-Sperren `get_claimed_inbox_top_folders`/`run_quarantine_if_unclaimed_and_active` wiederverwenden (~10 Zeilen — „Copy-Paste aus bestehendem Muster“), A4 `justFinishedQueue` als proaktiver Trigger (~25 Zeilen JS), A5 Snapshot/Cache-Blueprint aus #106 (`similar_titles.py`-Muster mit `(mtime_ns, ino)`-Signatur + Invalidierung auf Schreibpfaden), A6 `SYSTEM_METRICS`-60s-Thread als Host des Hintergrund-Scans, A7 `trash.py` unverändert als Ausführungsziel. **Top-3: A1+A2+A3 ≈ 55 Zeilen decken ~90 % von #107** (Sicherheit + Verifikation + Sperre); B4 (Projekt-Gruppierung) zieht er ausdrücklich **in** den Sofort-Teil. **(b) Später:** Sync-Ledger (B1), Quarantäne-Rückholung (B2), „Gesparte GB“ (B3), Fernziel „Outbox ist nur Cache“ (B5 — „erst nach Ledger + 3 Monaten stabilen Betriebs“). **Verworfen:** Hintergrund-Hash-Vollscan (V1), Bidirektional-Sync-Engine (V2), Maintainerr-Zeitregeln (V3), inotify/FSEvents über SMB (V4), Aufräumlogik im Processor (V5).

---

## 2. Einigkeit (alle bzw. drei von vier Rollen)

1. **Live-NAS-Verifikation per 1:1-Pfadmapping + `os.stat` ist der Kern** — gezielt (O(Projekte)), kein NAS-Vollscan, kein Voll-Hash im Hintergrund. [produktberater] „Goldstandard“, [advocatus] Pflichtgegenprüfung, [scout] A1.
2. **Ohne Job-Sperren (Inbox UND Outbox) darf keine Ausführung freigegeben werden** — bestehende Mechanik wiederverwenden, Outbox-Zielordner-Sperre neu bauen. [alle vier]
3. **Symlink-/`realpath`-Confinement + `followlinks=False` + Wegfall von `force=True` sind zwingender Teil von #107**, nicht optional in #45 parkbar. [produktberater, advocatus, scout implizit über A2/A7]
4. **Kein stilles Auto-Abräumen** — proaktiver, ruhiger Vorschlag + bewusster 1-Klick-Prüfdialog (Muster Immich/Google Photos/macOS aus `marktrecherche.md`). [alle vier]
5. **Dialog-Neubau auf natives `<dialog>` + `<details>` + CSS-Tokens**, Versicherungs-Zeile dauerhaft sichtbar, nur nachweislich synchronisierte Projekte vorausgewählt, unverarbeitete Inbox-Projekte standardmäßig NICHT angehakt, aktive Jobs gesperrt, `alert()`/`confirm()` → Inline-Feedback. [produktberater + grafiker deckungsgleich; advocatus fordert deckungsgleiche Dry-Run-/Ausführungsliste]
6. **NAS offline/nicht gemountet ⇒ kein Vorschlag, kein Aufräumen** — Zustand „nicht prüfbar“ statt falsch grün oder falsch rot. [produktberater, advocatus, scout A2]
7. **Keine neuen Drittanbieter-Abhängigkeiten** — Python-Stdlib + `persistence.py`/`jobs.py`/`trash.py`; Lizenzrisiko null. [alle vier, bestätigt durch `marktrecherche.md` §4]
8. **Bestehende UI-Verträge bleiben** (`#card-smart-inbox`, `.workspace-paths-compact`, `#inbox-size-display`, `#outbox-size-display`, `#btn-paths-clean-trigger` werden von Frontend-Tests erwartet). [Faktenpaket, von grafiker respektiert]

---

## 3. Dissens-Pflicht: wo die Rollen widersprechen

### D1 — Sync-Ledger: Voraussetzung (E1) oder Ausbaustufe (E2/später)?
- **[advocatus]**: Ledger ist „kein Nice-to-have, sondern **Voraussetzung** für jede ernsthafte Cloud-/Inbox-Zuordnung“, weil `clear_finished_jobs()` (`jobs.py:1084–1098`) die Job→Projekt-Zuordnungen vernichtet — ohne Ledger ist „war das je synchronisiert?“ nach dem Leeren unbeantwortbar.
- **[scout]**: Ledger gehört in die **spätere Ausbaustufe** (B1); MVP A1+A2+A3 kommt ohne ihn aus.
- **[produktberater]**: Mitte — Ledger in **E2**; für die Inbox-Kette sei die Zuordnung „implizit über Job-Namen/`konv_history` rekonstruierbar“, „falls zu fragil, in E2 minimal ins Ledger“.
- **Auflösungsvorschlag (Modration, nicht Entscheidung):** Die Widersprüche sind vereinbar, wenn man den **Geltungsbereich** trennt: Outbox→NAS braucht **kein** Ledger (Live-`os.stat` genügt, sobald die Soll-Ist-Regeln aus D2 gelten). Ledger braucht man **nur** für (a) Cloud-Ziel-Nachweis und (b) Inbox-Original→Ziel-Zuordnung. Konsequenz für den Etappenschnitt: **E1 bietet ausschließlich Outbox-Projekte (NAS-live-bestätigt) + Inbox-Junk an; Inbox-Originale und Cloud-Anteile kommen erst MIT Ledger in E2.** Das ist die sicherste Lesart und respektiert [advocatus'] Kernregel „Ledger = wohin prüfen, nie ist gesichert“. **Alex muss bestätigen, dass E1 ohne Inbox-Original-Vorschlag auskommt** (Entscheidungsfrage Q2).
- **Festgehaltene verworfene Alternative:** Ledger bereits in E1 (großes E1, ein Lauf) — verworfen wegen Review-Last in einem einzigen Gate-A2-Umfang und weil die Ledger-Schreibpunkte (`processor.py`) ohne Not in der sicherheitskritischen Etappe angefasst würden.

### D2 — Reicht „Größe exakt gleich“ als Synchronisiert-Beweis?
- **[produktberater]/[scout]** initial: `os.stat` (Existenz + `st_size` + keine Teildatei) als „Goldstandard“/Kern-Hebel.
- **[advocatus] widerspricht scharf:** Größen-Gleichheit ist als **Positiv-Beweis unzureichend** (identischer Ordnername bei anderer Schnittfassung; zufällige Byte-Gleichheit; Stale-Mount mit Altbestand) — taugt nur als **Ausschluss-Kriterium**; Mtime nur als Heuristik (rsync-Preserve-Flags **nicht verifiziert**); Hash **nie** im Hintergrund, optional nur auf Nutzerklick „dieses Projekt wirklich verifizieren“.
- **Synthese-Stand:** [advocatus]-Einwand wird übernommen (er hat nachgelesen, die anderen argumentierten aus dem Faktenpaket). Design-Auflage: synced **nur** wenn (Existenz + exakte Größe + Größe > 0 + keine `.mwtmp`/`.part`/`*.tmp` + Mount-Health grün); Mtime-Abgleich als Zusatzheuristik **abhängig von der im Briefing nachzulesenden rsync-Flag-Wirklichkeit**; Restrisiko „zufällige Größengleichheit bei anderer Fassung“ bleibt **explizit offen** und wird als bekanntes Restrisiko dokumentiert statt wegdiskutiert.

### D3 — Etappenschnitt: 1 große oder 2 Etappen?
- **[produktberater]**: 2 Etappen (E1 `standard`, E2 `light`), weil Ansatz 1 Cloud-Nutzer „im Regen stehen lässt“ und Ansatz 3 das Problem nur verschiebt.
- **[scout]**: 1 schmaler MVP (A1+A2+A3, „~55 Zeilen, 90 %“) + A4 als optionale UX-Kür; Cache/Ledger später.
- **Kein harter Widerspruch** (scouts MVP ≈ produktberaters E1 ohne Startseiten-Vorschlag), aber unterschiedliche Antwort auf „gehört der **Startseiten-Vorschlag** schon in E1?“ — [grafiker] baut ihn als MVP-Punkt 1, [produktberater] schiebt ihn nach E2, [scout] nennt ihn „UX-Kür, wenn Zeit/Budget“. **Entscheidungsfrage Q3 an Alex.**

### D4 — Startseiten-Darstellung
- **[grafiker]**: MVP **Option A** (eigenständiges Banner), Feinschliff Option C; Option B (Chip in Outbox-Zeile) wegen Übersehbarkeit nur Nische.
- **[produktberater]**: einzeilige Vorschlagszeile (deckt sich mit A) **plus Mindestschwelle** „ab ≥ 1 synchronisiertem Projekt ODER ≥ 2 GB“ — Schwelle bei [grafiker] nicht bedacht.
- **Relativiert:** [advocatus] dämpft jeden zu prominenten Vorschlag: „Je prominenter der Vorschlag, desto eher klickt man, ohne dass re-validiert wurde“ — Vorschlag ist immer nur **Kandidat**, Freigabe liegt ausschließlich in der re-validierten Ausführung. Dissens ist klein (Schwelle ja/nein + Option A vs. C), bleibt aber als **Q4** bei Alex.

### D5 — Verwerfungen (dokumentiert, nicht vergessen)
- **Quarantäne-Onboarding / Wiederherstellen-UI** → bleibt #45 ([produktberater] Scope-Wächter, [grafiker] Copy setzt nur auf „jederzeit wiederherstellbar“-Hinweis).
- **Zeitregeln à la Maintainerr, Bidirektional-Engine, Hintergrund-Hash, inotify-Watcher, Auto-Löschen im Processor** → verworfen ([scout] V1–V5; [produktberater] Ausklammerungstabelle; deckt sich mit `marktrecherche.md` §1.3-Abgrenzung).
- **Fernziel „Outbox ist nur Cache“** ([scout] B5/D3) → bewusst **nicht** jetzt: braucht ironclade Bestätigung + Rollback-Konzept; als ROADMAP-Vision notieren.
- **Vorschalt-Schritt „Phase 1: Ordner wählen → Scan starten“** → einvernehmlich gestrichen, wird zu Tabs/Filtern ([produktberater] + [grafiker]); [grafiker] relativiert: **nur wenn der Scan billig genug ist** — sonst „Neu scannen“-Button im Dialog (abhängig von Scan-Kosten, siehe Q5/Briefing-Pflichtlektüre).

---

## 4. Die drei Gesamt-Ansätze im Vergleich

| Kriterium | **Ansatz 1 — Schlanker NAS-Abgleich** (1 Etappe) | **Ansatz 2 — Hybrid: E1 NAS-live + E2 Ledger** ⭐ Team-Präferenz | **Ansatz 3 — Big-Bang-Hybrid** (1 Etappe mit Ledger) |
|---|---|---|---|
| Sync-Nachweis Outbox→NAS | `os.stat` live (mit D2-Härtungen) | identisch | identisch |
| Cloud (pcloud) | ❌ nicht erkannt → Cloud-Projekte nur „NAS gesichert“, nie voll „synced“ | ✅ Ledger ab E2, Label „Laut Ledger“ ≠ „Bestätigt“ | ✅ ab Tag 1 |
| Inbox-Originale | ❌ nicht angeboten (nur Junk) | ✅ erst ab E2 (Ledger-Kette) | ✅ ab Tag 1 |
| Altbestände | einmaliger Baseline-Scan | Baseline-Scan (E1) + Ledger-Nachtragung `status:"baseline"` (E2) | wie 2 |
| Startseiten-Vorschlag | optional (Q4) | E2 (Banner-Option A + Trigger Start/`justFinishedQueue`/manuell, 15-min-Cache) | sofort |
| Sicherheit (#45-Kern) | voll in diesem Ansatz | voll in E1 | voll, aber in einem Lauf |
| Komplexität Backend | niedrig (~2 Funktionen) | mittel (Ledger-Schema + Schreibpunkte `processor.py`) | mittel-hoch |
| KI-Coding (Gate A2) | 1× `standard` | E1 `standard` + E2 `light` | 1× `heavy` |
| **Alex-Review-Engpass** | **1 Runde** | **2 Runden** (kleiner, fokussiert) | **1 sehr große Runde** (Sicherheit + Ledger + UX gleichzeitig) |
| Hauptrisiko | Cloud-/Inbox-Lücke bleibt sichtbar offen | Ledger-Drift (durch „Live-Prüfung bleibt Pflicht“ + Kennzeichnung begrenzt) | Ein Fehler im Ledger-Schema infiziert die sicherheitskritische Etappe; Review unübersichtlich |

**[grafiker] zu allen Ansätzen identisch:** Dialog- und Banner-Entwürfe (Abschnitte 6–7) sind ansatzunabhängig; nur die Status-Chips `„Laut Ledger“`-Nuance (Cloud) kommt in Ansatz 1 gar nicht vor.

---

## 5. Empfohlener Scope- & Etappenschnitt (Vorschlag an Alex)

**E1 — „Sicher aufräumen können“ (Gate-A2 `standard`):**
1. **Sicherheit (zwingend, aus #45 vorgezogen):** `realpath`-Confinement gegen Inbox-/Outbox-Roots; Symlink-Erkennung vor jeder Verschiebung (Link selbst `os.unlink`, Ziel **nie** anfassen); `os.walk(followlinks=False)`; `force=True` aus dem Clean-Pfad entfernen; Job-Sperren Inbox (bestehende `get_claimed_inbox_top_folders`/`run_quarantine_if_unclaimed_and_active` nutzen) **und Outbox** (neue Sperr-Query über das Transfer-Mapping); Mount-/NAS-Health-Gate; echte HTTP-Fehlercodes (400/409/500 statt 200+error); Server-Re-Validierung zum Ausführungszeitpunkt (TOCTOU); Dry-Run == Ausführung; Idempotenz; atomarer Teilfehler-Bericht.
2. **Sync-Engine:** 1:1-Pfadmapping + Soll-Ist-`os.stat` (Größe > 0, keine Teildateien), Mtime-Heuristik je nach rsync-Flags (Briefing-Pflichtlektüre).
3. **Projekt-Dialog (grafiker MVP-Punkte 1–12 ohne Startseiten-Banner):** natives `<dialog>`, Tabs, `<details>`-Gruppierung, Status-Chips, Vorauswahl-Logik, Versicherungs-Zeile, Inline-Feedback; Inbox-Angebote in E1: **Junk/Samples + Outbox-NAS-bestätigte Projekte** (Inbox-Originale erst E2, siehe D1).
4. Baseline-Scan für Altbestände (einmalig, transparent als „Erstmals geprüft“).
5. Tests: Pfadgrenzen/Symlinks, gesperrt bei laufenden Jobs, 0-Byte/Teildatei-Fälle, Fehlercodes; bestehende Frontend-IDs unverändert.

**E2 — „Proaktiv vorgeschlagen bekommen“ (Gate-A2 `light`):**
`data/sync_ledger.json` (Schreibpunkte in `processor.py` bei NAS-/Cloud-Erfolg + `inbox_project→target`; Invalidierung bei Ziel-Deaktivierung; Einträge nie als Allein-Beweis) → `/api/cleanup/suggest` mit Cache + Ereignis-Invalidierung → Startseiten-Banner (Option A, Schwelle gem. Q4, Snooze gem. Q4) → Trigger App-Start + `justFinishedQueue` (Debounce ~30 s) + manuell → Inbox-Original-Vorschläge via Ledger-Kette → Show-Metadaten-Regel (nur wenn alle Staffeln synced + keine offenen Jobs).

**Bewusst NICHT in #107 (bleibt #45 / ROADMAP):** Quarantäne-Onboarding & Wiederherstellen-UI, Zeitregeln, „Outbox = Cache“-Fernziel, Bibliotheksspflege, „Gesparte GB“-Gamification.

**Zeitliche Einordnung (KI vs. Mensch):** E1 und E2 sind je ein Gate-A2-Lauf (KI-Coding schnell); der Engpass ist **Alex' Review** — realistisch 1× ~45–60 min (E1, sicherheitskritisch, Handtest gegen echtes NAS empfohlen) + 1× ~30 min (E2). Ein Big-Bang (Ansatz 3) spart keine Review-Zeit, er bündelt sie nur unübersichtlich.

---

## 6. Startseiten-Vorschlag — die drei Darstellungs-Optionen (verdichtet nach [grafiker])

**Prioritätsregel bei Gleichzeitigkeit:** `#folder-size-warning` (C, hart) > Aufräum-Vorschlag (B, Komfort) > `#smart-inbox-group-banner` (A, Struktur; bleibt, weil er die Liste strukturiert statt konkurriert).

- **Option A (Empfehlung MVP):** eigenständiges einzeiliges `#cleanup-suggestion-banner` unter der Arbeitsordner-Sektion, gleiche Sprache wie das bestehende Gruppen-Banner, [Prüfen] [Ausblenden], erscheint nur bei abgeschlossenem Scan (kein Layout-Shift im 6s-Takt). Trade-off: geringere Entdeckung als B/C.
- **Option B:** Zähler-Chip als Unterzeile der Outbox-Zeile in `.workspace-paths-compact` („18,4 GB syncsicher · 12 Projekte [Aufräumen…]“). Ruhigste Variante, Kontext-Nähe; Trade-off: Übersehbarkeit, Snooze nur über kleines ×.
- **Option C (Feinschliff):** `#folder-size-warning` absorbiert den Vorschlag („Outbox belegt 61,2 GB — davon sind 18,4 GB (12 Projekte) bereits syncsicher…“); unter 50 GB fällt Option A zurück. Wenigste Banner im Worst Case; Trade-off: zwei Darstellungsmodi, Kopplungsrisiko bei späterem Refactor.

**Trigger (einvernehmlich [produktberater]/[scout]/[grafiker]):** asynchron beim App-Start + nach `justFinishedQueue` (Debounce) + manueller Button; **nicht** im 6s-Polling; Backend-Cache ~15 min, Invalidierung bei Job-Statuswechsel, Settings-/Zieländerung, Mount-Wechsel (reiner TTL reicht [advocatus] nicht).

## 7. Projekt-Dialog — strukturelle UI-Skizze (verdichtet nach [grafiker], Vollskizze in `grafiker.md` §2)

```
<dialog id="cleanup-dialog"> „Lokale Arbeitskopien aufräumen"                    [×]
│ 🔒 NAS- und Cloud-Bestand bleiben unberührt. Es werden nur lokale
│   Arbeitskopien aus Inbox und Outbox in die Quarantäne verschoben.   ← immer sichtbar
│ [Alle] [Outbox] [Inbox]            „12 von 47 Projekten · 18,4 GB → Quarantäne"
│ ── Outbox — Fertige Medien (lokaler Zwischenordner) ────────────────
│  ▸ Der.Anteaseturn.2024 [Syncsicher ✓] 4,2 GB            ☑ (vorausgewählt)
│  ▾ Breaking.Lead (2020)  [Syncsicher ✓] 11,3 GB          ☑
│      Show-Metadaten: tvshow.nfo ☑ · poster.jpg ☑ · fanart.jpg ☐   ← eigene Teilzeile
│      ▸ Staffel 1 (8 F.) [alle syncsicher] ▸ Staffel 2 … ▸ Staffel 3 …
│ ── Inbox ───────────────────────────────────────────────────────────
│  ▸ Verarbeitet & synchronisiert (E2)      [Syncsicher]      ☑
│  ▸ Junk & Sample-Reste (.txt/.url/.sfv/.DS_Store) [Junk]    ☑   ← .nfo NIE als Junk in Outbox
│  ▸ Noch unverarbeitet                     [Nur lokal ⚠]     ☐   ← Warn-Inline beim Anhaken:
│        „⚠ Weder verarbeitet noch gesichert. Trotzdem in Quarantäne verschieben?"
│  ▸ Laufender Job                          [In Bearbeitung]  ⊘ gesperrt + Tooltip
│ ── Footer ──
│  [Abbrechen]        [12 lokale Arbeitskopien von 8 Projekten (18,4 GB)
│                       in Quarantäne verschieben]   ← btn-warning, nie btn-primary
│  ✓/✗ Inline-Ergebnis im Footer (kein alert()); Teilfehler: „teilweise verschoben,
│    alles in Quarantäne, keine Daten gelöscht"
```

Fokus: `autofocus` auf Filter/Schließen, nie auf Bestätigen; `Esc` = schließen ohne Aktion; Status-Chips über bestehende `.status-badge.online/.warning/.offline/.neutral/.running` (alle 5 Themes, Kontrast ≥ 4,5:1 geprüft); Chevron links am `<summary>`, kein `<h3>` darin.

---

## 8. Quellen, Referenzen & Lizenzen

- **Genutzte Referenz-Patterns (alle reine UX-/Pattern-Referenzen aus `marktrecherche.md`, kein Code-/Asset-Kopieren):** Immich „Free Up Space“ (AGPLv3) → Drei-Stufen-Vertrauensformel Verifikation/Status-Trennung/Reversibilität + persistente Versicherungszeile; Google Photos (Negativbeispiel) → Sammel-Empfehlung, aber explizite Trennung „nur lokal vs. überall“; Maintainerr/Janitorr/Cleanuparr (MIT) → Dry-Run auf Projektebene, Queueschutz, Recycle-Ordner statt hartem Löschen (Zeitregeln bewusst **nicht** übernommen); macOS/iCloud → kein stilles Hintergrund-Abräumen.
- **Drittanbieter-Code/Assets/Fonts/Screenshots:** keine eingesetzt, keine neu installiert. Icons: ausschließlich die im Projekt bereits vorhandenen Lucide-SVGs (MIT/ISC-lizenziert, Bestand). Python: nur Standardbibliothek + Projektkern (`persistence.py`, `jobs.py`, `trash.py`). **Lizenzrisiko: null.**
- **Interne verbindliche Grundlagen:** `docs/frontend-trust-redesign-audit.md` (Designleitplanken), `ROADMAP.md` #45/#107, Faktenpaket Stand `fbab2b4`, die vier ungekürzten Rohoutputs dieses Ordners.
- **Hinweis [grafiker]:** `docs/designsprache.md` existiert im Arbeitsverzeichnis nicht; der Trust-Audit wurde als verbindliche Designverfassung verwendet (wie in den Sessions #99/#101 üblich). Falls eine separate Designsprache existiert, Token-Zuordnungen und Banner-Prioritäten dagegen gegengeprüft werden. Kein Blocker für diese Beratung.

---

## 9. Executive Recommendation (an Alex)

**Empfehlung: Ansatz 2 — Hybrid in zwei Etappen (E1 `standard`, E2 `light`).**

**Kurzbegründung (1–3 Sätze):** E1 schließt sofort die zwei belegten Gefahren (Voll-Vorauswahl, fehlende Job-Sperren) und den von [advocatus] am Code **verifizierten** kritischen Symlink-→NAS-Datenverlustpfad, liefert den Projekt-Dialog und macht nur das sicher anbietbar, was live gegen das NAS bewiesen ist — ohne Ledger, ohne Cloud-Netzwerkabhängigkeit. E2 ergänzt ruhig das, was ohne Ledger gar nicht beweisbar ist (pcloud-Zustand, Inbox-Originale) und den eigentlichen Wunsch „beim Start vorgeschlagen“ erst wirklich einlöst. Ein Big-Bang (Ansatz 3) mischt sicherheitskritische Härtung mit Ledger-Datenmodell-Design in einer einzigen, für dich schwer reviewbaren Runde.

**Wichtigster Trade-off/Risiko:** In E1 bleiben **Inbox-Originale und Cloud-Ziele unbeteiligt** (nur Outbox-NAS-bestätigt + Junk) — der Alltagsnutzen ist in Etappe 1 kleiner, dafür ist jede angebotene Datei live bewiesen. Restrisiko aus D2 bleibt bewusst offen: „exakte Größengleichheit + keine Teildatei“ kann bei zufällig gleich großer anderer Schnittfassung falsch grün urteilen (Gegenmaßnahme: Mtime-Heuristik, optionaler Klick-Hash; Restrisiko dokumentiert statt behauptet aufgelöst).

**Konkrete Entscheidungsfragen an Alex (vor dem `briefing.md` zu beantworten):**

1. **Etappenschnitt:** Zwei Etappen (E1 Sicherheit+Engine+Dialog, E2 Vorschlag+Ledger) wie empfohlen — oder ein einziger Big-Bang-Lauf? *(Empfehlung: zwei.)*
2. **E1 ohne Inbox-Original-Vorschlag akzeptiert?** [advocatus] insistiert: ohne Ledger ist die Inbox→Ziel-Zuordnung nach „Abgeschlossene leeren“ unwiederbringlich blind — E1 bietet dort nur Junk an. *(Empfehlung: ja, so schneiden.)*
3. **Cloud-Nutzung real:** pcloud/rclone aktiv im Alltag oder nur konfiguriert? Wenn nicht genutzt → Ledger aus #107 ganz herausziehen und als eigenes Ticket parken. *(Empfehlung: nur wenn tatsächlich genutzt.)*
4. **Startseiten-Darstellung & Schwelle:** Option A (eigenes Banner, [grafiker]-MVP) vs. C (in die 50-GB-Warnung integriert); Mindestschwelle „ab ≥ 1 syncsicheres Projekt“ oder „ab ≥ 2 GB“ ([produktberater]); Snooze: Session / 24 h / dauerhaft. *(Empfehlung: A + ab ≥ 1 Projekt + 24-h-Snooze „Für heute ausblenden“.)*
5. **Unverarbeitete Inbox-Projekte:** im Dialog sichtbar (abgewählt, Warnfarbe) oder unsichtbar? *(Empfehlung: sichtbar — Transparenz schlägt Ruhe, [grafiker]+[produktberater].)*
6. **Show-Metadaten-Regel:** `tvshow.nfo`/`poster.jpg` auf Show-Ebene nur aufräumen, wenn alle bekannten Staffeln syncsicher sind und keine Serien-Jobs offen sind? *(Empfehlung: ja.)*
7. **Verifikationstiefe:** Größen-+Mtime-Heuristik mit optionalem „Dieses Projekt wirklich verifizieren“-Hash auf Klick — oder soll der Klick-Hash ganz weg? *(Empfehlung: Klick-Hash als Feinschliff, nie im Hintergrund — [advocatus]/[scout] einig.)*

**Hausaufgaben des Briefings (keine Alex-Entscheidung, aber Pflicht-Nachlese laut [advocatus]):** `copy_to_cloud_target`, `_finalize_job` (transfer_errors → Endstatus?), `run_rsync_with_progress`-Flags (bestimmt Mtime-Heuristik), Outbox-Zielordner-Mapping für die neue Sperr-Query, Frontend-Stellen `app.js:5126–5365`/`9718–9733` gegenlesen.

---

## 10. Notizen & offene Randpunkte

- **`ROADMAP.md` enthält keinen Abschnitt #107** (Datei endet bei #106; #107 existiert bisher nur als Auftrag/Branch/Kickoff-Referenz). Für die Briefing-Phase sollte der Eintrag (mit dem hier empfohlenen Schnitt) nachgezogen werden — Doku-Pflicht, kein Entscheidungsblocker.
- **Bestehende Frontend-Tests** erwarten die IDs `#card-smart-inbox`, `.workspace-paths-compact`, `#inbox-size-display`, `#outbox-size-display`, `#btn-paths-clean-trigger` — der Dialog-Umbau muss sie erhalten ([grafiker] offener Punkt 3: anzupassende Tests beim Overlay→`<dialog>`-Wechsel im Briefing klären).
- **[grafikers] offene API-Shape-Fragen** (Projekt-Typ-Erkennung, Chip-Granularität pro Datei/Projekt, `is_show_metadata`-Flag, Quarantäne-Sichtbarkeit im Copy) sind Briefing-, keine Alex-Fragen; die Quarantäne-Ort-Frage ist durch [advocatus] verifiziert beantwortet (je Mount `.medienwerkzeug-trash`).
- **Git-Zustand:** Diese Sitzung hat ausschließlich unter `docs/sessions/2026-12-04-auto-cleanup-107/` geschrieben (`00-kickoff.md` unverändert; neu: `produktberater.md`, `grafiker.md`, `advocatus.md`, `scout.md`, `synthese.md`). Kein Commit, kein Push, keine Code-/Testdatei angefasst. Ein `git status --short --branch`-Preflight steht für einen etwaigen Commit-Auftrag noch aus (bash ist diesem Agenten gesperrt; Alex/repo-operator liefern ihn).
