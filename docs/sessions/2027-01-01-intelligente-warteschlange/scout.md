<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d2ef12718ffeqIspUiJ2r8yCBu | Rolle: scout | Session: ses_d2ef08ba9ffe3lIA6ZBNn0LlQt | Modell: opencode-go/minimax-m4 -->

**Kernempfehlung.** Ein Auftrag bleibt ein Auftrag: eine Karte, ein Stepper (im Screenshot: Metadaten → Konvertierung → Auf NAS → Auf pCloud). Entkoppelt wird darunter — ein zweiter, kleiner Upload-Strang, der pro Ziel eine persistente Phase fortschreibt, gesteuert von einer Policy-Funktion „darf ein Upload starten?". Kein Scheduler, kein zweites Objekt, kein Broker. Die „Intelligenz" ist ein Wächter, der jede Wartezeit begründen kann und keine unbegrenzt stehen lässt.

## Gekoppelt vs. eigenes Transfer-Objekt

Empfehlung: **ein Job mit Phasen.** Der Stepper zeigt heute schon einen Schritt pro Ziel; ein eigenes Transfer-Objekt hieße zweite Karte, zweite Pause-/Abbruch-Semantik, zweiter Fehlerzustand — und jede bestehende Schutzlogik (Cleanup-Claim, „Leeren", Startup-Interrupt, Inbox-Finalisierung) müsste es kennenlernen. Tag-2: zwei Zustandsautomaten, die zueinander passen müssen.

Gegenposition, die ich benennen will: gar kein zweiter Strang, sondern den gekoppelten Ablauf nur wiederaufnehmbar machen. Das löst „Container-Update killt laufenden Auftrag", aber nicht „blockiert nächsten Auftrag" (steht so wörtlich in der Karte), und macht „Jetzt hochladen" bedeutungslos. Der zweite Strang ist nur sicher, wenn der persistente Bestand zwei Schreiber verträgt.

## Modi

- **„Nur im Zeitfenster" ist die riskanteste Variante:** 16 h kein Upload → Outbox wächst, Staging füllt sich, Cleanup bleibt blockiert. Das häufigere Bedürfnis ist umgekehrt: „abends nicht" — Ruhezeit, wie die „aktiven Stunden" bei Betriebssystem-Updates. Empfehlung: Ruhezeit als einziges neues Zeit-Feature, „nur im Fenster" später.
- **„Leerlauf"** (wartet, bis die Queue leer ist) ist bei dauerhaft voller Queue nie erfüllt und braucht zwingend eine Max-Wartezeit; damit wird es faktisch „sofort mit Verspätung". Nicht in Welle 1. Modi später als Presets über zwei Primitive (Schwelle, Zeit-Tor) — die vorhandene Outbox-Schwelle könnte eines davon schon sein.
- **Soft cutoff:** Ruhezeit sperrt nur den Start neuer Uploads, ein laufender Transfer endet normal.
- **Default:** bestehende Installationen behalten exakt das heutige Verhalten. Ein Verhaltenswechsel per Update wäre die teuerste Tag-2-Überraschung.
- **Minimalvariante**, falls das Motiv rein manuell ist: ein Schalter „Uploads pausieren" im Drawer + „Jetzt hochladen". Kein Zeitmodus.

## Ruhige Warteschlange & Override (aus den Screenshots)

- Die Karte hat schon eine Begründungszeile („Wartet in der Warteschlange…", „blockiert nächsten Auftrag"). Künftig trägt sie den Wartegrund: „wartet bis 23:00 (Ruhezeit)", „Ziel offline", „Anmeldung abgelaufen". Kein neues Element, nur Text aus dem Zustand — größter Hebel für Vertrauen.
- **Drawer-Kopfzeile:** eine Zeile „Upload: Ruhezeit 20–23 Uhr · 5 warten · ändern". Der Link öffnet die Einstellungszeile; damit ist die Auffindbarkeit gelöst, ohne neuen Tab. Die Einstellung selbst neben die Outbox-Schwelle in „Verarbeitung & Ansicht" (laut Faktenpaket dort, im Screenshot unterhalb des sichtbaren Bereichs). Nicht auf die Ziel-Karten — die Policy ist global.
- **„Jetzt hochladen"** als dritte Aktion nur auf Karten, die auf Upload warten, sichtbar getrennt von „Abbrechen". Einmal-Flag am Auftrag, persistent über Neustarts, idempotent (kein zweiter Transfer, wenn schon läuft).
- **Badge:** Screenshot zeigt „2" bei 1 wartend + 1 laufend + 1 abgeschlossen, zählt also vermutlich aktive Aufträge. Mit geparkten Uploads wird die Zahl unruhig, obwohl niemand handeln muss. Empfehlung: Badge zählt nur Handlungsbedarf (Fehler, blockiert).
- Der 450-px-Drawer mischt laufende, wartende und abgeschlossene Karten gleicher Höhe. Für 20 geparkte Uploads: erledigte Karten zu „Zuletzt erledigt" einklappen, geparkte Uploads gruppieren.
- Neue Zustände mit Icon + Text, nicht nur Farbe; in allen 5 Themes und im Forced-Colors-Modus lesbar; Aktionen tastatur-erreichbar, nicht nur bei Hover. Eine Designsprache-Doku fehlt laut Faktenpaket — also aus vorhandenen Mustern ableiten.

## Assistent

Nur lesend. „Warum wartet das?" beantwortet die Karte selbst — sichtbarer als im Chat. Eine schreibende Aktion („lade jetzt hoch") wäre ein neuer Pfad mit Außenwirkung ohne Bestätigungsmodell. Spekulation: ob der Assistent heute Aktionen ausführen kann, weiß ich nicht.

## Tag-2-Fallen und Gegenmittel

1. **Outbox-Wachstum:** Max-Wartezeit pro Auftrag, ab der trotz Modus hochgeladen oder einmalig gewarnt wird; Kapazitätsgrenze fürs Staging. Der „Speicherplatz-Wächter für Arbeitsordner" existiert laut Einstellungs-Untertitel bereits — dort andocken statt neu bauen. Nie still verwerfen.
2. **Anmeldung abgelaufen:** Ziel pausieren statt Endlosschleife (der eine Upload-Strang blockiert sonst alles), Backoff persistent, eine Benachrichtigung pro Ursache, automatisch weiter nach Neu-Anmeldung. Andere Ziele laufen weiter.
3. **Container-Update:** Heute setzt der Startup alle ACTIVE auf Fehler (`jobs.py` L1416-1447). Neustart-Sicherheit heißt reconcilieren statt pauschal abfeuern. Zwei harte Grenzen: ein halbfertiges ffmpeg-Ergebnis darf nicht als fertig gelten; ein unterbrochener Transfer darf nicht als „synchronisiert" ins Ledger (`cleanup.py` L168-219) gelangen — sonst gibt das Ledger eine Quelle zur Löschung frei, die nie vollständig angekommen ist. Gefährlichste Kreuzung im Vorhaben.
4. **Inbox-Finalisierung** hängt an aktiven Zielen (verifiziert): bei geparkten Uploads bleiben Inbox-Einträge stundenlang „aktiv". Die Inbox braucht einen eigenen Wartezustand, sonst wirkt sie verstopft.
5. **Reprocessing:** Neu verarbeiten nach Upload braucht einen Versuchszähler im Ledger, damit ein alter Eintrag nicht die neue Quelle freigibt. In Welle 1 lieber sperren als halb lösen.
6. **„Leeren"** ist terminal (`jobs.py` L1399-1413): Was passiert mit geparkten Uploads, Staging-Dateien und angefangenen Zieldateien? Ohne Antwort ist „Leeren" mit der neuen Warteschlange ein Datenrisiko.
7. **Zeitzone:** Container laufen oft in UTC → Ruhezeit verschiebt sich, Sommerzeit doppelt. Vergleich in lokaler Zeit (`zoneinfo`, Stdlib).
8. **Zwei Schreiber:** JSON-Bestand ohne Lock + zweiter Strang = Korruptionsrisiko. Dann SQLite (stdlib `sqlite3`) statt JSON-Datei.

## (a) Quick Wins — sofort hoher Hebel

- Wartegrund in die vorhandene Begründungszeile der Karte.
- Statuszeile im Drawer-Kopf mit Deep-Link in die Einstellung.
- Badge nur bei Handlungsbedarf.
- Einstellungszeile „Upload-Start" neben der Outbox-Schwelle, Default = heutiges Verhalten.
- Eine Benachrichtigungsklasse „Upload blockiert" (pro Ursache, nicht pro Auftrag); `notify_only_end` für Verarbeitung unverändert.
- Theme-/Forced-Colors-/Tastatur-Prüfung für jeden neuen Zustand.

## (b) Spätere Ausbaustufen (ROADMAP)

- Pro-Ziel-Policies (Ruhezeit je Ziel-Karte), sobald sich Ziele im Nutzungsprofil wirklich unterscheiden.
- „Nur im Fenster" für gedrosselte Verbindungen.
- Staging-Kapazitätswächter mit Eskalation; „Plan"-Ansicht („was passiert als Nächstes").
- Assistent: erst lesend erklären, schreibende Aktionen nur mit Bestätigungsmodell.
- Bibliotheken statt Eigenbau: SQLite statt JSON (stdlib); für eine echte Auftragswarteschlange ohne Broker `huey` (SQLite-gestützt), Lizenz vor Einsatz prüfen; Redis-gestützte (rq, dramatiq, Celery) widersprechen der „keine externen Broker"-Vorgabe. APScheduler (MIT laut Dossier) erst, wenn mehrere unabhängige Zeitjobs zusammenkommen.

## Stdlib vs. APScheduler

Empfehlung: **Stdlib.** Eine Ruhezeit ist ein Prädikat beim nächsten Pick (Uhrvergleich), kein geplanter Job. APScheduler bringt einen zweiten Persistenz- und Lebenszyklusbegriff, Misfire-Semantik und ein Zeitzonenmodell für diese eine Abfrage; die Fenster-Semantik müsste trotzdem selbst gebaut werden. Preis des eigenen Loops: er braucht ein Lebenszeichen — ein Heartbeat-Zeitstempel, den der Drawer als „Wächter zuletzt geprüft: 12:03" zeigt. Support- und Beruhigungsfunktion in einem.

## Dissens & offene Fragen an Alex

- Ich widerspreche dem Modus-Trio: „Zeitfenster" und „Leerlauf" tragen die meisten Tag-2-Fallen. Ist das Motiv „abends keine Last", reichen Ruhezeit + „Jetzt hochladen".
- Motiv klären: Mediennutzung am Abend, Internet-Bandbreite oder NAS-Last? Davon hängt ab, ob Ruhezeit, Fenster oder gar nichts nötig ist.
- Default für bestehende Installationen: unverändert (empfohlen) oder neue Ruhezeit?
- Sammelaktion „Alle wartenden jetzt hochladen" — ja/nein? (Burst aufs Ziel.)
- Darf ein bereits hochgeladener Auftrag neu verarbeitet werden?

## Offene Fragen & Prüfhinweise für den Bauplan (bitte am Code prüfen)

- Outbox-Schwelle in Tab 3: Anzahl, Zeit oder pro Ziel? Trägt sie die Policy?
- Persistenzformat von Queue/Outbox/Bestand, wie viele Schreiber, Lock, und übersteht die Outbox einen Neustart?
- Wo liegen verarbeitete Dateien zwischen Verarbeitung und Upload; referenziert die Outbox einen stabilen Pfad?
- Wird das Sync-Ledger vor oder nach bestätigtem Transfer geschrieben, pro Datei oder pro Stapel? Berührt der Startup-Interrupt Ledger oder Cleanup-Claims?
- ffmpeg: Temp-Name + Umbenennen oder direkt ins Endziel? Outbox per Scan oder expliziter Übergabe?
- Transfer: copy oder move, Überschreiben ausgeschlossen, Teildateien am Ziel möglich?
- Auth-Fehler vs. Netzwerkfehler unterschieden; Neu-Anmeldungs-Flow für Cloud-Ziele analog zum „Verbinden" bei NAS?
- Zeitzone im Container; SIGTERM-Handler; `notify_only_end` global oder pro Auftrag; was genau zählt der Badge; erfasst „Leeren" Outbox/Staging; kann der Assistent Aktionen ausführen?
- Sind pCloud-Beschriftungen aus dem Zielnamen abgeleitet (der Screenshot legt das nahe: Typ-Badge „Cloud via rclone", Spaltenkopf „pCloud Backup (rclone)") oder hartkodiert?

## Offener Informationsbedarf

Die Empfehlung hängt von nichts davon ab; zwei Screenshots würden nur Layout-Details schärfen:

- `[scout] benötigt: Screenshot der Warteschlange mit 3+ Speicherzielen und mit einem fehlgeschlagenen Auftrag` — Platz für Wartegrund, Schritt-Markierung und dritte Aktion im 450-px-Drawer.
- `[scout] benötigt: Screenshot des unteren Bereichs von „Verarbeitung & Ansicht" (Outbox-Schwelle)` — ob die Policy in die vorhandene Zeile passt.
