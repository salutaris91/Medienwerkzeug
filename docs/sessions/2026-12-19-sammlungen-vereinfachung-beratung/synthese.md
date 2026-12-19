# Synthese — Ganzheitliche Vereinfachung der Sammlungs-Logik (Handhabung & Codebasis, `ROADMAP #117` + `#118`)

> **Modus:** `beratung` · **Session:** 2026-12-19-sammlungen-vereinfachung-beratung · **Konsultierte Rollen:** `produktberater`, `scout`, `grafiker`, `advocatus` (Rohoutputs ungekürzt in diesem Ordner).
> **Kein Bauplan:** Diese Synthese ist ergebnisoffene Vorab-Beratung. Der technische Bauplan (inkl. `Erlaubte Dateien`, Etappen-Diffs, Testzuschnitte) wird vom Host-Agenten direkt am echten Code geschrieben.
> **Terminologie-Warnung (wichtig fürs Lesen):** Die Rollen verwendeten unterschiedliche B1/B2/B3-Labels ([advocatus] hat das selbst in §10(c) angemerkt). Diese Synthese benutzt durchgängig die Auftrags-Definitionen: **B1** = Stateful 2-Wege-Reconciliation mit Baseline-Snapshot, **B2** = asymmetrisch additiv („Löschen nur im Medienwerkzeug"), **B3** = freie Gegenvorschläge. Die von [advocatus] gemeinten „B1/B2/B3" (= voller Auto-Kern / Kern nur mit Freigabe-Diff / nur Pflaster) sind unten als **Automatisierungsstufen** übersetzt.

---

## 1. Kernaussagen je Rolle

### [produktberater]
- Alex' mentales Modell ist nicht „Push vs. Import", sondern **„Sind meine Sammlungen auf NAS und Fernseher gleich?"** — die heutige Zwei-Richtungs-UI verschleiert genau diese Frage; alle fünf dokumentierten Alltags-Reibungen sind Symptome dieses gebrochenen Mentalmodells.
- Zwei-Wege-Sync (B1) ist für Alex' Alltag **Table Stakes**: B2 löst die Rückkanal-Reibungen (TV-Änderungen, Namensdrift, halbleere BoxSets) nicht und lässt den heutigen Schmerz aktiv.
- Eigener Vorschlag **„Metadata-Owner + Membership-Shared"**: MW alleiniger Owner für Metadaten (Name/Beschreibung/Artwork/LockData — Emby überschreibt nie), Membership gleichberechtigt beidseitig — technisch fast identisch zu B1, aber mit der einfacher zu erklärenden Regel *„Metadata kommt aus MW, Mitglieder kommen von überall"*.
- Erst-Einrichtung (Neu-Nutzer, 0 Verknüpfungen) braucht bewusst erhaltene Matching- + Baseline-Capture-Schritte; danach nur noch Statuschip + EIN Knopf „Jetzt abgleichen".
- Initial-Migration: eher konservativ („Silent Baseline Capture", erster Lauf ohne Übertragung) — mit ausdrücklicher Unsicherheit, was `sync_state="synced"` heute real bedeutet.
- Engpass-Trennung: KI-Umsetzung ~8–12 Sessions; **Alex' menschlicher Engpass ~7–10 h** (4–6 h Review + 3–4 h nicht parallelisierbarer TV-/Emby-Handtest über mehrere Tage, inkrementell statt „alle 38 auf einmal").

### [scout]
- Kernthese: **die Pending-Queue ist ein Irrweg** — Paradigmenwechsel von imperativ (6 Operationstypen enqueue→dispatch) zu deklarativ (ein `reconcile(profile)`: beide Seiten lesen → gegen Baseline diffen → eindeutige Änderungen idempotent anwenden → Baseline atomar erst nach Erfolg fortschreiben).
- `emby_pending.py` kann für Sammlungen komplett entfallen; die 4–6 Schreibpfade (`sync_collection`, `_process_pending_entry`, `sync_media_item_with_emby_safe`, `preview_import`/`apply_import`, 4× `*_best_effort`) werden zu Zweigen eines einzigen Kerns; `emby_connector.py`-Schätzung ~400 Z. (±30 %, eigene Unsicherheitsangabe).
- **LockData als Invariante**: jeder Emby-Schreibzugriff endet mit `ensure_lockdata` — #117 wird damit Wurzel-Fix statt Sonderpfad.
- Initial-Baseline: **„Adopt-First Union-Baseline"** — Vereinigungsmenge beider Seiten, NIEMALS Löschungen im ersten Lauf, Diskrepanzen nur als Report; Schnittmenge verworfen (Täuschung, kein Sicherheitsgewinn).
- Datenmodell-Schlankung: `items[]` → einfache `member_paths[]`-Liste (Reverse-Index on-the-fly, bei 38×~50 Pfaden trivial), `sync_state`/`connector_hint` entfallen (die Baseline IST der Zustand).
- Frontend: 2.765 Z. Sammlungs-Code → 4 natürliche Module (Picker / Manager / neu: Sync-Chip+Konflikt-Inline / temporärer Re-Export-Shim), Importdialog entfällt.
- Konzeptionelle 4-Etappen-Reihenfolge: (1) Reconciler-Kern + Baseline parallel zur alten Welt → (2) UI-Ein-Knopf + Konflikt-Inline → (3) alte Pfade abbauen → (4) Abrundung (LockData-Invariante, Backdrop-Slot, Feldumbenennung).
- Visionen (klar jenseits Scope): Emby-Webhook als Trigger (Reconciler bleibt die idempotente Garantie), TMDb-Auto-Fill als Vorschlag, deklarativer Sammlungs-Templates — **Vision B/C erwähnte Bibliotheken (`huey`, `tmdbsimple`) wären neue Abhängigkeiten → nicht Teil dieser Empfehlung, nur mit Alex-Go + Lizenzprüfung.**

### [grafiker]
- Kernthese: **4 Dialoge → 2 Dialoge.** `#collections-manage-dialog` wird der vereinigte Sammlungs-Manager (Statuschip + EIN Knopf), `#collections-import-dialog` wird komplett entfernt; `#collections-new-dialog` und `#collections-keywords-dialog` bleiben unberührt.
- Statuschip mit 5 Zuständen (Ruhe / Abgleich läuft / Wartet auf Emby / Konflikt / Erst-Einrichtung), **nie Farbe allein** (Immer Farbe + Lucide-Icon + Klartext), vollständige Jargon-Übersetzungstabelle (`sync_state: pending` → „Wartet auf Emby (N offen) — wird automatisch nachgereicht").
- Erst-Einrichtung als **Inline-Panel im Manager** (Dropbox-Selective-Sync-Muster: Checkbox-Liste, Default alles, Suchfilter) statt dauerhaftem Tabellen-Modal; laufende Import-Kandidaten als eine Inline-Karte am Listenende.
- Konfliktkarten: Zerstörungspotenzial **symmetrisch** (beide Buttons gleich gewichtet, keine „Danger"-Farbe, Richtung über Icons), expliziter Hinweis „Änderung betrifft Emby UND lokale .nfo-Dateien"; einzige Ausnahme: bei erkennbarer Scraper-Verfälschung (#117) darf „Lokalen Text behalten" primär sein; Namensdrift als 1-Klick-Karte.
- Harte Grenzen: ≥4,5:1 Text / ≥3,0:1 `:focus-visible` über alle 5 Themes, keine `oklch()`/`color-mix()` im Sammlungs-CSS (Kontrast-Prüfer-Kompatibilität), natives `<dialog>`-Leitplanken (returnValue-Reset, overscroll contain, Buttons nie unter dem Mauszeiger verschieben, `prefers-reduced-motion`).
- DOM-ID-Empfehlung: `#btn-collections-emby-sync` → `#btn-collections-sync-now` (bleibender Ein-Knopf), `#btn-collections-emby-import` + `#collections-import-dialog` entfernen, Manage-Dialog-ID ggf. behalten und nur visuell umbauen — **vorher gegen Test-Selektoren prüfen** (seine eigene Unsicherheit).
- Seine Hex-Werte in §5.2 sind ausdrücklich **konzeptionelle Zielvorgaben, nicht verifizierte Theme-Werte** (→ Prüfauftrag (b)).

### [advocatus]
- Risikokernthese: Das Vorhaben ersetzt ein System ohne Rückrichtung durch eines, das **beidseitig löschen darf** — und zwar über eine Baseline, die es bei allen 38 Bestands-Profilen noch nicht gibt. **Der gefährlichste Operationstyp (Löschen) würde erstmals automatisiert.**
- Drei verifizierte Bruchstellen (vom Host nachgeprüft und bestätigt):
  1. **NFO-Fingerprint existiert, ist aber in KEINEM Sammlungs-Schreibpfad verdrahtet** (`grep` über `gui/core/` findet `assert_nfo_fingerprint`/`expected_fingerprint` nur in `nfo_mutation.py` selbst) → Emby-Rückschreiben und MW-Patch können sich gegenseitig überschreiben.
  2. **Profil-State-Revisionen sind rein In-Memory** (`collections.py:58–59, 73–88`) → nach NAS-Neustart wieder 0, der `expected_state_revision`-Schutz verliert über einen Neustart hinweg jede Aussagekraft.
  3. **`sync_all()` hat heute keinen Hintergrund-Treiber** (einziger Produktiv-Aufruf: `system_api.py:1605`, manueller Button — vom Host verifiziert) → „Hintergrund-Abgleich" ist heute reine UI-Behauptung; der neue Kern braucht einen expliziten, abschaltbaren Treiber.
- Positiv verifiziert: API-Key wird in `emby_pending.json` **nicht** persistiert (nur Redaction via `sanitize_emby_text`) — die bestehende Redaction ist korrekt, sollte aber als Invariante + Test festgehalten werden.
- Wahrheitstypologie-Korrektur: die `.nfo` ist **keine dritte gleichberechtigte Wahrheit**, sondern eine Projektion mit zwei Schreibern (MW + Emby) und für Serien strukturell nicht vorhanden → Mitgliedschaft darf nur P↔E (Profil↔Emby) gediffed werden, N ist nie Lösch-Beweis.
- Vollständige 8-Zeilen-Entscheidungstabelle (E/P/B) inkl. der Fälle, die **trotz** Baseline mehrdeutig bleiben: „Emby lieferte 0 Mitglieder" (Timeout/DB-Rebuild) → **Massendeletion-Risiko über alle 38 Profile**; `emby_id`-Identitätsdrift; `_run_with_404_rebind` legt still Duplikat-BoxSets an; Baseline-Verlust muss konservativ auf Konflikt fallen, nie auf „gelöscht annehmen".
- Migrations-Korrektur an [scout]'s Adopt-First: Union-Baseline ist für **Mitglieder** richtig, aber **Metadaten dürfen NICHT aus dem halbleeren Emby-Zustand adoptiert werden** — erst Soll-Metadaten aus dem Profil pushen + `<set>`-Backfill, DANN Baseline schreiben; idealerweise Lauf 1 read-only mit EINEM Alex-Freigabepunkt.
- Lösch-Endlosschleife: Emby-DELETE ohne vorherige `.nfo`-`<set>`-Entfernung → Emby legt aus der stehen gebliebenen `<set>` sofort wieder an; Tombstone keyed an Profil-UUID statt Emby-Identität → Re-Create nach Neu-Anlage mit gleicher Name/tmdb.
- #117-Einbau-Risiken: Emby-POST-Semantik (Merge vs. DTO-Ersetzung, Verhalten ohne LockData-Feld, Löschen vs. Ignorieren fehlender ProviderIds-Keys) ist **ungeprüfte API-Annahme** — muss vor dem Bauplan live gegen Emby 4.9.5.0 verifiziert werden; Selbst-Sperr-Falle (LockedFields blockiert MWs eigenen Description-Push → temporär entsperren→schreiben→sperren); Provenienz (Alex-Hand vs. Scraper-Müll) ist in Emby NICHT ablesbar → Verstoß gegen gesetztes LockData = Konflikt, nie Auto-Auflösung.
- **Risiko-Präferenz: „ein Kern (B1-Semantik), aber gestufte Automatik"** — Phase 1 automatisch nur Adopt/Push/Metadaten; **Löschen nie automatisch**, sondern sichtbar mit 1-Klick, später optionaler separater „Auto-Delete"-Schalter. Getrennte Notbremsen (Auto-Adopt / Auto-Delete) sind Pflicht, weil der eine Kern ohne zweiten Weg keinen Fallback hat.

---

## 2. Ergebnisoffener Vergleich der Sync- & UI-Modelle + empfohlene Ziel-Architektur

### 2.1 Sync-Modelle

| Kriterium | B1 Volle 2-Wege-Automatik inkl. Auto-Delete | B2 Asymmetrisch additiv | B3-Gegenvorschläge (scout/produktberater) |
|---|---|---|---|
| Löst alle 5 Alltags-Reibungen | ✅ vollständig | ❌ TV-Löschungen/Drift/Rückkanal bleiben | ✅ (scout: Reconciler-only; produktberater: Metadata-Owner-Regel) |
| Alltags-Mentalmodell | „beide Seiten bleiben gleich" — aber überrascht, wenn Emby-Störung als Löschung fehlgedeutet wird | „MW ist Chef" — aber ständige Nachpflege am TV | „Metadata aus MW, Mitglieder von überall" — einfachste Regel |
| Schlimmster Fehlerfall [advocatus] | **Stiller flächiger Datenverlust über Nacht** (0-Mitglieder-Antwort → Auto-Delete in 38 Profilen + .nfo) | Fehlklassifikation → falscher Konflikt-Dialog, kein Datenverlust | wie B1, wenn Auto-Delete; wie B2, wenn ohne |
| Umsetzungsaufwand | hoch | niedrig | hoch (einmalig), danach weniger Code als heute (scout: ~6.500 → ~2.500–3.000 Z. netto, eigene ±30 %-Unsicherheit) |
| Team-Position | [produktberater] + [scout] Richtung B1-Vollautomatik | nur sinnvoll, wenn Alex TV-Änderungen nie macht ([produktberater] Rückfrage offen) | [advocatus]: **B1-Kern mit B2-Automatikstufe** (Auto-Delete aus) |

**Empfohlene Ziel-Architektur (Synthese, alle 4 Rollen einbezogen):**
1. **Ein idempotenter Profil-Reconciler** ([scout]-Design) mit Baseline-Snapshot im Profil-JSON (`last_synced_snapshot`: Mitglieder beider Seiten, Name, Description-Hash, Artwork-Hash, `snapshot_at`) — Vorbild-Muster vdirsyncer/Unison/rclone bisync, 0 neue Abhängigkeiten.
2. **Wahrheits-Rolle der `.nfo` nach [advocatus]:** Diff-Grundlage = Profil (P) ↔ Emby-BoxSet (E); `.nfo` (N) ist Ableitungsziel (Backfill), nie Lösch-Beweis; Serien-Mitgliedschaft ausschließlich P↔E.
3. **Besitzregel nach [produktberater]:** Metadaten (Name/Beschreibung/Artwork/LockData) gehören zum MW, Membership beidseitig — das macht die meisten Scalar-Fälle automatisch konfliktfrei und begründet #117 als Invariante (`ensure_lockdata` nach JEDEM Schreibzugriff, LockData immer im selben Request wie Name/Overview).
4. **Gestufte Automatik nach [advocatus]:** Initial-Lauf read-only + EINE Alex-Freigabe; danach automatisch Adopt/Push/Metadaten; **Löschen erst sichtbar-1-Klick, Auto-Delete später als separater Schalter.** Metadaten-Baseline = Soll aus Profil, NIE Ist aus halbleerem Emby.
5. **Treiber:** expliziter interner Reconciler-Treiber (Cooldown beim Dialog-Öffnen + kurz nach Transfer-Ende, analog zu bestehenden Daemon-Threads wie `folder_size_monitor`) mit globaler Lauf-Sperre + per-Profil-Lock; `sync_state`/`connector_hint` mittelfristig durch Baseline-Zustand ersetzt (nach [scout], aber erst nach Leser-Audit (b)).
6. **Pending-Queue-Ablösung** ([scout]): die 6 Operationstypen entfallen für Sammlungen, weil der Reconciler absturzsicher ist (Baseline nur nach Erfolg); Lösch-Tombstones bleiben als separates, an Emby-Identität (nicht nur Profil-UUID) geknüpertes Konstrukt erhalten — Sequenz fix: erst `.nfo`-`<set>`-Entfernung, dann Emby-DELETE, dann Tombstone schließen ([advocatus]).

### 2.2 Alltags-UX

Empfehlung im Konsens [produktberater]+[grafiker]:
- **Ein Statuschip (5 Zustände, nie Farbe allein) + EIN Knopf „Jetzt abgleichen"** im vereinigten Sammlungs-Manager; gedrosselter Hintergrund-Abgleich mit Notbremse-Schalter.
- **`#collections-import-dialog` entfällt als Dauer-Einrichtung**; Ersatz: Inline-Konfliktkarte an der betroffenen Sammlung + Einmal-Inline-Panel „Jetzt einrichten" (nur bei 0 Verknüpfungen) + eine Inline-Karte für neue Emby-Sammlungen.
- Namensdrift = 1-Klick-Karte; Scraper-Verfälschung = eigene Karte mit erlaubter Default-Empfehlung „Lokal behalten"; echte beidseitige Widersprüche = symmetrisch gewichtete 2-Button-Karte mit Konsequenz-Hinweis „betrifft Emby UND .nfo".
- Fallback [grafiker]: ab ≥5 gleichzeitigen Konflikten (z. B. nach Emby-Reset) kompakte Listenansicht statt Einzelkarten.

---

## 3. Dissens-Pflicht: Abweichungen, verworfene Varianten, offene Risiken

### 3.1 Echte Dissense (nicht glattgebügelt)

1. **Auto-Delete (häufigster und wichtigster Dissens):** [scout] will die Lösch-Richtung vollautomatisch im einen Kern (Idempotenz + Baseline genüge); [advocatus] hält genau das für den einzigen Worst-Case mit flächigem Datenverlust (Timeout → „0 Mitglieder" → 38 Profile leer) und fordert, Löschen Phase-1-Grundsatz nur nach 1-Klick freizugeben. [produktberater] positioniert sich dazwischen (Konflikt-UI, aber automatische einseitige Löschungen ok). → **Echte Scope-/Vertrauensentscheidung für Alex, siehe (a1).**
2. **Initial-Lauf der Bestands-Profile:** [produktberater] „Capture-only, erster Lauf überträgt nichts"; [scout] „Adopt-First Union, Nutzer sieht im Normalfall nichts"; [advocatus] korrigiert hart: Union-Adopt des halbleeren Emby-Metadatenstands zementiert den #117-Schaden — erst Metadaten-Push + Backfill, dann Baseline, idealerweise read-only mit Freigabe. → Die Synthese folgt [advocatus]' Korrektur (Metadaten-Baseline = Profil-Soll), die Frage „ein Freigabe-Klick bei der Migration ja/nein" bleibt bei Alex (a2).
3. **Schicksal `emby_pending.py`:** [scout] will es für Sammlungen komplett streichen; [advocatus] warnt, dass die Queue heute Eviction-/Cap-Schutz (500) und getestete Verträge besitzt und nicht-sammlungsbezogene Aufrufer erst geprüft werden müssen. → Auflösung ist sequenziell (erst Kern parallel, dann abbauen — [scout] selbst in Etappe 3), Rest bleibt Prüfauftrag (b4).
4. **B2 als Alternative:** [produktberater] nur tragfähig, wenn Alex Sammlungen nach Erst-Sync nie am TV ändert — unbeantwortete Nutzerfrage (a3). Wird als verworfene Hauptvariante dokumentiert, weil die dokumentierten Reibungen auf TV-Nutzung deuten.
5. **Label-Chaos B1/B2/B3:** [advocatus] verwendete dieselben Labels mit anderer Bedeutung und hat das selbst flaggt; die Synthese hat übersetzt (Kopf-Box). Kein Sachdissens, aber ein Dokumentationspflicht-Punkt für den Bauplan.

### 3.2 Verworfene Varianten (mit Begründung)

- **„Emby als einzige Wahrheit / reine Projektion"** ([scout]): verworfen — NAS-`.nfo`-Bestände müssen Server-Umzug/Neuaufsetzen überleben; Serien-`tvshow.nfo` wird von Emby nie geschrieben.
- **„Fix-up-on-read ohne Baseline"** ([scout]): verworfen — löst die Hinzufügen-vs.-Löschen-Mehrdeutigkeit nicht (Dossier §2).
- **„Event-getriebener Webhook-Sync ALS KERN"** ([scout]): verworfen als Kern (fire-and-forget, löst das Wahrheits-Problem nicht), bleibt Vision als Trigger-Ergänzung mit Timer-Fallback.
- **„Baseline = Schnittmenge"** ([advocatus]): verworfen — Täuschung ohne Sicherheitsgewinn, kostet nur Information.
- **„Verschlankter 5-Zeilen-Importdialog"** ([grafiker]): verworfen — eigener Dialog für ein 1–2×/Jahr-Ereignis; Inline-Karte ist ruhiger.
- **„‚Lokal behalten' als Default-Primärbutton in allen Konflikten"** ([grafiker]): verworfen — verschleiert Zerstörungspotenzial; Ausnahme nur bei nachweisbarer Scraper-Verfälschung.
- **„Nur Pflaster #117/#118 (advocatus' ‚B3')"**: verworfen gegen Alex' ausdrücklichen Auftrag; [advocatus] zeigt, dass die Pflaster einander widersprechen (LockData blockiert eigenen Description-Push) und die Schein-Konflikt-Quelle (4–6 Pfade) unangetastet lassen.
- **Neue Abhängigkeiten (`huey`, `tmdbsimple` aus [scout]'s Visionen)**: nicht Teil der Empfehlung; jede neue Bibliothek wäre Klasse-B-Alex-Go + Lizenz-/Lockfile-Pflicht.

### 3.3 Offene Risiken (unabhängig von der Modellwahl)

- **Ungeprüfte Emby-4.9.5.0-API-Semantik** für LockData/LockedFields/ProviderIds-Löschung ([advocatus] kritisch #10): der ganze #117-Einbau steht auf dieser Annahme — **vor** dem Bauplan live zu verifizieren (b1).
- **Massendeletion bei Stumm-Fehlern** der Emby-Mitgliederliste ([advocatus] kritisch #1): selbst in der empfohlenen gestuften Variante braucht der Kern eine Plausibilitätsbremse (z. B. „mehr als X % Mitglieder in einem Lauf entfernt" → Konflikt statt Ausführung).
- **Kein Transaktionsverbund** über `.nfo`→Profil→Baseline ([advocatus] kritisch #4): Run-Journal oder äquivalente Wiederaufnahme-Regel nötig.
- **Serien-Lücke bleibt strukturell** ([advocatus] kritisch #2): ohne aktives Emby-Mitglieder-Auslesen geht Serien-Rückkanal nicht — das ist Emby-Realität, kein Implementierungsfehler.
- **Testverträge schützen den ALTEN Vertrag** ([advocatus] wichtig #17): die bestehenden `roadmap_112/113`-Tests sind bei Pfad-Verschmelzung Neu-Implementierungs-Ziele, kein Regressionsschutz für den neuen Kern.
- **TV-Testing-Engpass** ([produktberater]): 3–4 h nicht parallelisierbar, über mehrere Tage; Live-Befunde (Schein-Konflikte, Namensdrift) sind nur am echten Emby reproduzierbar.

---

## 4. Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

**a1 — Darf der Abgleich jemals von sich aus LÖSCHEN (Mitglieder austragen, BoxSets entfernen), oder läuft jede Löschung über einen sichtbaren 1-Klick?**
- **Empfehlung: gestuft** — Phase 1: Auto-Adopt/Auto-Push ja, Auto-Delete nein (jede Löschung sichtbar als Karte mit 1-Klick); ein separater, erst später aktivierbarer „Auto-Delete erlaubt"-Schalter, wenn der Kern sich im Alltag bewährt hat.
- Begründung: [advocatus]' Worst-Case-Analyse (ein Emby-Timeout könnte 38 Profile leer löschen) vs. [scout]'s Idempotenz-Vertrauen; der Komfortverlust der gestuften Variante ist minimal (echte Lösch-Szenarien sind selten), das Risikound ist asymmetrisch.
- Trade-off: volle Bequemlichkeit („löscht auch am TV mit") erst später; bis dahin ein Klick pro Lösch-Konflikt.
- Entscheidungs-punkt: „gestuft mit Auto-Delete-Schalter als spätere Option" OK, oder will Alex Auto-Delete von Anfang an?

**a2 — Migration der 38 Bestands-Profile: EIN read-only Erst-Lauf mit Report + einem Freigabe-Klick („Baseline initialisieren + Backfill ausführen"), oder stiller Adopt ohne Freigabe?**
- **Empfehlung: read-only Dry-Run + ein Freigabepunkt** ([advocatus]' Hybrid), weil genau jetzt die halbleeren BoxSets und die `apply_import`-Altlast (Mitglieder im Profil, nie in `.nfo`) sichtbar werden und Alex einmalig sieht, was das Werkzeug über seine Sammlung denkt.
- Trade-off: ein zusätzlicher Freigabe-Moment; dafür keine Überraschung beim ersten echten Abgleich.
- Entscheidungs-punkt: Freigabe-Klick ja/nein; zusätzlich: [produktberater]-Frage, ob der Report als ruhige Statuszeile oder als kurze Liste je Sammlung gezeigt werden soll.

**a3 — Ändert Alex Sammlungen tatsächlich regelmäßig am TV/Emby (nach der Erst-Verknüpfung)?**
- **Empfehlung: „erst klären"** — fehlende Info, und sie entscheidet über B2-Verwerfung: [produktberater] zeigt, dass bei „nie" das deutlich billigere B2 reichen würde; alle dokumentierten Reibungen deuten aber auf „regelmäßig" → dann B1-Kern. Kurze Rückmeldung von Alex genügt (z. B. „1–2× im Monat am TV").

**a4 — Gedrosselter Hintergrund-Abgleich automatisch (beim Öffnen + nach Transfer) oder nur manueller „Jetzt abgleichen"-Knopf?**
- **Empfehlung: automatisch, mit Notbremse** (einstellbarer Schalter analog `emby_auto_import_on_start`, plus getrennte Auto-Adopt/Auto-Delete-Schalter aus a1) — der „Zero-Knob"-Nutzen ([produktberater]/[grafiker]) entsteht nur mit Hintergrundlauf; [advocatus]' Forderung nach Abschaltbarkeit ist die Absicherung dagegen.
- Trade-off: ein Hintergrund-Prozess mehr auf dem NAS; Cooldown-Logik nötig.
- Entscheidungs-punkt: Default „an" ok?

**a5 — Serien-NFO-Backfill (`<set>` in `tvshow.nfo` schreiben): automatisch bei jedem Abgleich oder nur nach Bestätigung?**
- **Empfehlung: automatisch im Kern, aber erst ab Etappe „Backfill verifiziert"** — die `.nfo`-Schreibpfade sind durch `nfo_mutation` (Backup + Fingerprint) abgesichert, sobald der Fingerprint-Verdrahtungs-Fix (b2) drin ist; vorher wäre Auto-Backfill auf ungeschützten Pfaden fahrlässig.
- Trade-off: ohne Auto-Backfill bleibt die Serien-Lücke (Reibung 3) halb offen.
- Entscheidungs-punkt: ok, an die Fingerprint-Verdrahtung zu knüpfen?

**a6 — Erst-Einrichtungs-Flow: Auto-Matching nach Name/`tmdb_collection_id` mit Rückfrage nur bei Unklarheit, oder immer volle Auswahl-Liste?**
- **Empfehlung: Auto-Match + Bestätigungsliste** ([produktberater] Bedenken zu „Halloween" vs. „Halloween (2018)" ernst nehmen; [grafiker]-Panel mit Default „alle" + Filter ist der Rahmen).
- Trade-off: automatische Namens-Matches können falsch sein → die Liste bleibt sichtbar und editierbar, nur vorausgefüllt.
- Entscheidungs-punkt: Bestätigungsliste als Default ok?

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

**Vor dem Bauplan zu verifizieren (Blocker-Kandidaten):**
1. **Live gegen Emby 4.9.5.0** ([advocatus] kritisch #10): `POST /emby/Items/{id}` — Merge oder DTO-Ersetzung? Setzt ein POST ohne `LockData`-Feld das Flag auf `false`? Akzeptiert Emby `LockData`/`LockedFields` auf BoxSets? Entfernt ein POST mit fehlendem `ProviderIds["Tmdb"]`-Key die ID oder wird gemergt? Ggf. Clear-Weg/Null-Wert nötig. (Kein Repo-Grep möglich — echter Testlauf gegen Alex' Server nötig; Ergebnis bestimmt #117-Kern und a5.)
2. **NFO-Fingerprint verdrahten:** Host bestätigt: `assert_nfo_fingerprint`/`expected_fingerprint` kommen in `gui/core/` ausschließlich in `nfo_mutation.py` selbst vor — kein Sammlungs-Pfad nutzt sie. Bauplan muss `expected_fingerprint`-Roundtrip (lesen→patchen→bei `NfoConflictError` Retry mit frischem Snapshot) für ALLE Sammlungs-`.nfo`-Schreiber (Rename, Cleanup, Backfill) verpflichtend machen.
3. **Persistierte Revisions-/Änderungs-Marke:** Host bestätigt: `_profile_state_revisions` ist ein In-Memory-Dict (`collections.py:58–59`). Prüfen, ob die Profil-JSON bereits ein `updated_at` o. Ä. enthält, das als persistierter Soll-Zustands-Guard taugt; sonst im Kern mitführen.
4. **`emby_pending`-Aufrufer-Audit:** Gibt es Aufrufer/Typen außerhalb der Sammlungs-Logik (Host-Grep bestätigt 6 Typen in `emby_pending.py:18`)? Ist `data/emby_pending.json` auf dem NAS aktuell befüllt (Migrationslast) oder faktisch leer?
5. **`sync_state`-/`connector_hint`-Leser-Audit:** `grep` über `gui/api/` + `gui/static/js/` — wo wird der Status gelesen (API-Responses, Chips, `sync_all`-Selektion)? Voraussetzung für [scout]'s Plan, beide Felder durch Baseline-Zustand zu ersetzen.
6. **Test-Export-Verträge:** exakt ermitteln, welche benannten Exporte + DOM-IDs `tests/frontend/roadmap_112_collections.test.js` / `roadmap_113_emby_collections.test.js` aus `nfo_editor.js` beziehen und welche Assertions auf `#collections-import-dialog`-Elemente existieren → bestimmt Re-Export-Shim und ID-Migrationspfad ([grafiker] §7/§8.7).
7. **Emby-ID↔nfo_path-Mapping:** wie schlägt der Connector heute die Brücke Profilpfad→Emby-Item-ID (`resolve_item`, `map_path_prefix`)? Der Baseline-Diff braucht dieses Mapping stabil (beide Richtungen).
8. **`delete_collection`-Sequenz:** prüft werden: Reihenfolge `.nfo`-`<set>`-Cleanup vs. Emby-DELETE vs. Tombstone (`collections.py` ~812–817, `delete_collection_in_emby_best_effort` Z. 1547) — Grundlage gegen [advocatus]' Lösch-Endlosschleife.
9. **Subprozess-Schreiber:** schreiben `nas_renamer.py`/`processor.py`/rclone-Pfade je direkt `.nfo`/`data/collections/*.json` (am per-Profil-RLock vorbei)?
10. **Treiber-Analogie:** wie starten `folder_size_monitor`/`trash_cleanup_worker` in `main.py` (Daemon-Thread-Muster) — der Reconciler-Treiber sollte exakt diesem etablierten Muster folgen; prüfen, ob bereits ein `emby_auto_*`-Schalter existiert (ROADMAP #118 sieht `emby_auto_import_on_start` nur als Plan vor).
11. **Serien in `items[]`:** enthalten Bestandsprofile Serien-Pfade und wie wird deren `<set>`-Stand heute ermittelt ([scout] Frage 5) — betrifft den Backfill-Umfang von a5.
12. **Theme-Kontraste:** [grafiker]'s Hex-Werte sind Zielvorgaben — gegen die echten `--color-*`-Variablen im Sammlungs-`style.css`-Block prüfen (5 Themes, ≥4,5:1 / ≥3,0:1, kein `oklch`/`color-mix`).

**Darauf achten beim Bauplan (Achtungs-Merkposten):**
13. LockData/LockedFields **immer im selben Request** wie Name/Overview; Update-Prozedur „temporär entsperren → schreiben → wieder sperren" gegen die Selbst-Sperr-Falle; nie `LockData=False` setzen, solange fremde `LockedFields` aktiv sind (ROADMAP #117-Text).
14. Baseline + Run-Journal mit dem etablierten Atomic-Muster (`write_json_file` temp+`os.replace`+fsync; Directory-fsync als dokumentiertes Restrisiko stehen lassen); Baseline erst NACH vollständigem Erfolg fortschreiben.
15. Plausibilitätsbremse gegen „Emby lieferte 0 Mitglieder" (Schwelle → Konflikt statt Auto-Delete); transient-unreachable (Timeout/Offline) nie als `conflict` stempeln — Backoff + „wartet auf Emby"; `conflict` nur bei Auth/403/definitiver Inkonsistenz ([advocatus] #12).
16. `_run_with_404_rebind`-Härtung: vor Neuanlage erst prüfend deduplizieren (Name + `ProviderIds["Tmdb"]`), sonst Duplikat-BoxSets ([advocatus] #8 / Reibung 2).
17. Neuer Trigger nur unter `/api/collections/*` (POST, nie GET) — sonst greift `_is_origin_protected_collection_mutation` nicht; idealer Kern: interner Treiber + ein POST-Endpoint für „Jetzt abgleichen".
18. Frontend-Reihenfolge [advocatus] #17: Re-Export-Shim zuerst, Tests grün, DANN physisch auslagern.
19. Konflikt-UI-Resilienz: Fallback-Listenansicht ab ≥5 Konflikten ([grafiker] 6); Buttons positionsstabil bei dynamisch eingeblendeten Karten ([grafiker] 11); `dialog.returnValue`-Reset auf allen Schließwegen des vereinigten Dialogs ([grafiker] 8).
20. Bestehende API-Key-Redaction (Token nicht persistiert — vom Host bestätigt) als Invariante + Regressionstest festhalten ([advocatus] #22); `_profile_op_locks`-Wachstum als kosmetische ROADMAP-Notiz.
21. Erst-Einrichtungs-Heuristik „0 Sammlungen mit `emby_id`" ist schwächer als „keine Baseline" ([grafiker] 5) — UI-Erst-Einrichtungs-Logik an den Baseline-Status koppeln, sobald er existiert.

---

## 5. Lizenz- & Referenzhinweis (Compliance)

- **0 neue Abhängigkeiten** — alle vier Rollen bestätigen den Rahmen des Dossiers (Python-Stdlib + bestehendes Vanilla-JS/ESM + vorhandene ISC-lizenzierte Inline-Lucide-Icons).
- Genutzte Architektur-/UX-Inspirationen (nur als Pattern, keine Kopiervorlagen, keine Dritt-Screenshots/Assets): `vdirsyncer`, `Unison`, `rclone bisync` (Baseline-Snapshot-Muster), Kometa `sync`/`append` (abgrenzend), tinyMediaManager `<lockdata>`-Konzept (Problem-/Musterbeschreibung), Obsidian Sync / iCloud / GitHub Desktop / Syncthing / Dropbox Selective Sync (Zero-Knob- & Konfliktkarten-UX). Alle als Konzeptreferenzen lizenzneutral; kein Code-/Asset-Übertrag vorgesehen.
- **Klar abgelehnt/verschoben:** [scout]'s Vision-B-/A-Erwähnungen von `huey` (BSD-Lizenzangabe des Agenten, **ungeprüft**) und `tmdbsimple` (MIT-Angabe, **ungeprüft**) wären neue Abhängigkeiten → nicht Teil dieser Empfehlung; jede Aufnahme erst nach Lizenzprüfung, Hash/Lockfile-Pinning, Alex-Go (Klasse B) und ggf. Gate-A2-Worker-Image.
- TMDb/Emby-API-Nutzung bleibt wie heute (bestehende Endpunkte, eigene API-Keys in `.env`/`settings.json`, kein Einbacken ins Image — bestehende ROADMAP-Schutzlinie).

---

## 6. Executive Recommendation

1. **Empfehlung:** Genau **ein idempotenter Profil-Reconciler mit Baseline-Snapshot im Profil-JSON** als neuer einziger Sync-Kern (B1-Semantik nach [scout]-Design, `.nfo` als Ableitungsziel nach [advocatus]-Korrektur), dazu die **gestufte Automatik**: Migration als read-only Dry-Run mit EINEM Alex-Freigabe-Klick; danach automatisch Adopt/Push/Metadaten inkl. `ensure_lockdata`-Invariante (#117 verschwindet im Kern); **Löschen erst sichtbar per 1-Klick**, Auto-Delete später als separater Schalter. Alltags-UX nach [grafiker]: 4 Dialoge → 2, Statuschip + EIN Knopf „Jetzt abgleichen", Inline-Konfliktkarten, Importdialog nur noch als Einmal-Einrichtungs-Panel. Frontend-Auslagerung mit Re-Export-Shim, alte Pfade erst nach grünem Shim abbauen.
2. **Kurzbegründung:** Löst alle fünf dokumentierten Alltags-Reibungen an der Wurzel (ein Zustand statt vier Pfade, Baseline statt Raten, LockData-Invariante statt Sonderpfad), reduziert die ~6.500 Zeilen Sammlungs-Logik netto deutlich ([scout] Schätzung ~2.500–3.000 Z. für den Connector-Bereich, ±30 %) und hält [advocatus]' einzigen Katastrophenfall (stille Massendeletion) durch die 1-Klick-Löschschwelle und Plausibilitätsbremsen gefangen.
3. **Trade-off / Risiko:** Höchster einmaliger Umsetzungsaufwand der drei Modelle; der Kern hat ohne alten Pfad keinen Fallback → Notbremsen-Schalter sind Pflicht; die gesamte #117-/Metadaten-Seite steht auf der noch **ungeprüften Emby-4.9.5.0-POST-Semantik** (Prüfauftrag b1, vor dem Bauplan live zu klären); menschlicher Engpass liegt nicht beim Code, sondern bei Alex' TV-/Emby-Handtests (3–4 h, nicht parallelisierbar, inkrementell über mehrere Sammlungen fahren).
4. **Alex-Entscheidung:** (a1) gestufte Lösch-Automatik (Empfehlung: ja, Auto-Delete erst später als Schalter) · (a2) ein Freigabe-Klick für die Migrations-Baseline (Empfehlung: ja) · (a3) kurze Rückmeldung, wie oft er Sammlungen am TV ändert (entscheidet über B2-Verwerfung) · (a4) Hintergrund-Abgleich Default „an" mit Notbremse (Empfehlung: ja). Vor der Plan-Ausarbeitung zusätzlich b1 (Emby-API-Livetest) und b2–b12 (Host-Codeprüfungen) erledigen.
