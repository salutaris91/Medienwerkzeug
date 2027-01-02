# Synthese: Intelligente Warteschlange & entkoppelter Zweitspeicher-Upload

**Modus:** beratung · **Stresstest:** Welle 2 durchgeführt, anonymisiert · **Stand:** 2027-01-01
**Grundlage:** Faktenpaket und `marktrecherche.md`; [advocatus] im gezielten Resume mit den nachgereichten, am Code/UI verifizierten Fakten erneut konsultiert. `docs/designsprache.md` und `docs/ABLAUFPLAN.md` fehlen; die UI-Einschätzung stützt sich auf die drei PII-freien Projektscreenshots. Dies ist eine Produkt-/UX-Beratung, kein technischer Bauplan.

## Kernthesen je Rolle

### [produktberater]

- Empfiehlt **eigenständige persistente Sekundär-Transfer-Tickets**: Der Hauptauftrag darf nach erfolgreicher NAS-Kopie abgeschlossen sein, während ein zweiter, einzelner Transfer-Slot die Sekundärziele abarbeitet. Das trennt „Film in Emby verfügbar“ von „Backup fertig“ und verhindert, dass die langsame Cloud-Kopie den nächsten Hauptauftrag blockiert.
- Für den kleinen ersten Schritt empfiehlt [produktberater] Sofort-Upload im Hintergrund mit globaler Pause/Fortsetzen; Zeitfenster und Leerlauf-Erkennung können später folgen. Die Gegenkosten sind zusätzliche Zustände und vor allem eine zwingende Verbindung zwischen Ticket, Outbox-Aufbewahrung und Cleanup.
- Rät zu klar getrennten Bedeutungen von „Verarbeitung fertig“ und „Sekundärkopie fertig“, einem Transfer-only-Retry statt erneutem monolithischem Joblauf sowie einem sichtbaren „wartet auf Anmeldung“-Zustand. Die Inbox sollte nach NAS-Erfolg frei werden können, sofern die Outbox bis zum Ende aller Zieltransfers sicher beansprucht bleibt.
- [produktberater] empfiehlt Stdlib plus vorhandenes Persistenzmodell statt eines neuen Schedulers für einen einzelnen Worker und ein einfaches Startkriterium. Neue Bibliotheken oder Produkt-Assets werden nicht vorgeschlagen.

### [advocatus]

- Nach den nachgereichten Fakten sind Pause/Fortsetzen kooperativ: Ein laufendes `ffmpeg`/`rsync`/`rclone` endet erst am nächsten Schritt-Checkpoint; Abbruch dagegen beendet registrierte Prozessgruppen und räumt beim NAS neu angelegte Teildaten auf. rclone hat bis zu drei Gesamtversuche mit Backoff und dynamischem Timeout; NAS-rsync hat einen Versuch ohne Timeout/Retry. Der vorhandene manuelle Retry startet weiterhin den vollständigen `process_worker` erneut.
- [advocatus] sieht die Hauptgefahr nicht im Worker-Slot, sondern in einer Status-„Dead Zone“: Der heutige Cleanup-Claim schützt Outbox-Pfade nur über aktive Jobs. Ein neuer wartender Status außerhalb der bestehenden Status-Buckets kann zwar einen Neustart überleben, zugleich aber den Outbox-Cleanup nicht blockieren. Ticket- oder Jobstatus müssen daher ausdrücklich in Recovery, Cleanup-Claims und „Leeren“ einsortiert werden.
- Im anonymisierten Pre-Mortem (Details unten) tendiert [advocatus] zu **Vorschlag B** – ein Job mit persistenter Sekundärphase plus eigenständigem, ziel-globalem Upload-Worker. Bedingungen: eigene Phasen-/Recovery-/Claim-Semantik, Transfer-only-Retry und sichtbarer Sekundärstatus. [advocatus] hält Vorschlag A für verständlicher, warnt dort aber vor Waisen-Tickets und einer irreführenden „done“-Meldung, wenn Sekundärarbeit noch offen ist.
- Weitere hohe Risiken: unterschiedliche Kollisionsemantik zwischen NAS-Quarantäne und rclone-Dateiübertragung bei erneuter Verarbeitung gleicher Namen; inkonsistente Wiederherstellung von `jobs_state.json` und `sync_ledger.json`; Badge-, Benachrichtigungs- und „Leeren“-Semantik; Auth-Fehler, die nicht in blinde Wiederholungen laufen dürfen. Die Outbox-Schwelle (50 GB, Prüfung alle 30 Minuten) macht wartende Sekundärtransfers zu einem Datenhaltbarkeits-Thema.

### [grafiker]

- Empfiehlt eine im 450-px-Drawer weiterhin erkennbare Karte je Auftrag, aber mit unterscheidbaren Bereichen für Hauptverarbeitung und Sekundärtransfer, eigenem Transferfortschritt und Aktion „Jetzt hochladen“. Der Wartegrund sollte in Klartext stehen, etwa „Wartet bis zum Zeitfenster“ oder „Anmeldung erforderlich“; Status nicht allein über Farbe vermitteln.
- In den Einstellungen schlägt [grafiker] Optionen direkt in der Speicherzielkarte vor; fortgeschrittene Einstellungen könnten eingeklappt sein. Für den Drawer schlug [grafiker] separate Mini-Fortschrittsanzeigen und zusätzliche Status-Badges vor. Das ist konkret, aber in einem 450-px-Panel leicht zu dicht.
- Für den Assistenten genügen vorhandene Ziel-Checkboxen mit einem kurzen Hinweis, wann das Ziel übertragen wird; zusätzliche neue Schalter würden die Auswahl unnötig aufblasen.
- Zu berücksichtigen sind alle fünf Themes und `forced-colors`; Icons/Farbe brauchen Text- und Tastatur-Äquivalente. `docs/designsprache.md` fehlt, daher vor Umsetzung an realen CSS-Variablen und Screenshots verifizieren.

### [scout]

- [scout] bevorzugt **Vorschlag B**: ein mentales Objekt pro Auftrag mit fortgeschriebener Sekundärphase, aber ein separater Transferstrang im Hintergrund. Gegenüber eigenständigen Tickets vermeide das Eltern-/Waisen-Beziehungen, getrennte Zustandsautomaten und einen „Job fertig“-Eindruck, obwohl noch Transferarbeit offen ist.
- Warnt, dass „erst wenn die Hauptwarteschlange leer ist“ bei dauerhaftem Zulauf verhungern kann. Ein Zeitfenster kann dagegen die Outbox lange anwachsen lassen. [scout] regt daher eher eine einfache Ruhezeit bzw. ein manuelles „Jetzt hochladen“ als einen Kalender oder mehrere kombinierte Planungsregeln an; bestehende Installationen sollten nicht ungefragt ein überraschend anderes Verhalten erhalten.
- UI-Idee: globale Policy neben dem Outbox-Speicherwächter in Tab 3, pro Karte der konkrete Wartegrund, ein Link aus dem Drawer zur Einstellung und ein ruhiges Badge für echten Handlungsbedarf. Abgeschlossene Karten sollten bei Rückstau nicht die wartenden Transfers verdrängen.
- [scout] empfiehlt keine Scheduler-Bibliothek für eine einzelne Zeitprüfung; eine Stdlib-Lösung reicht als Produktidee. SQLite (`stdlib`) oder ein weiteres Queue-Produkt wurden als spätere Robustheitsoptionen genannt, nicht als sofortige Empfehlung.

## Konsens, Dissens und Welle-2-Pre-Mortem

### Gemeinsame Leitplanken

- Hauptverarbeitung und langsame Sekundärkopie müssen auseinandergezogen werden; sonst blockiert der derzeitige Single-Worker den nächsten Film bis zum Abschluss der Cloud-Kopie.
- Ein Transfer-Slot als vorsichtiger Start ist sinnvoll; kein paralleles `ffmpeg`-/NAS-Schreiben und keine mehreren gleichzeitigen Uploads als ungeprüfter Standard. Die konkrete I/O-Wirkung muss am realen Betrieb geprüft werden.
- Outbox-Dateien bleiben geschützt, bis jedes geforderte Ziel wirklich bestätigt ist. Wartende, pausierte oder fehlgeschlagene Transfers sind nicht „fertig“ und dürfen nicht durch Cleanup verloren gehen.
- Neustart, Wiederholen, Auth-Fehler, gleiche Dateinamen, Badge, Benachrichtigungen und „Leeren“ sind Teil des Produktverhaltens – nicht bloß nachträgliche UI-Details.
- Ein Transferfehler braucht einen Weg, nur den betroffenen Transfer fortzusetzen; den gesamten monolithischen Hauptjob erneut laufen zu lassen, ist dafür kein guter Nutzerfluss.

### Dissens – verworfene bzw. bedingte Alternativen

| Streitpunkt | Positionen | Synthese / Grund |
|---|---|---|
| Jobmodell | [produktberater] bevorzugt separate Tickets (A); [scout] bevorzugt ein Jobobjekt mit Sekundärphasen (B); [advocatus]s Welle 2 tendiert zu B, wenn dessen Status-/Claim-Modell ausdrücklich korrekt gebaut wird. | **Vorzugsrichtung B**, weil Cleanup, Parent-Bezug und Wiederherstellung am Auftrag bleiben und „done“ nicht zu früh erscheint. Die zusätzliche Zustandskomplexität ist real. A bleibt Rückfalloption, wenn „Auftrag fertig“ in UI und Benachrichtigung ausdrücklich „Hauptspur fertig, Sekundärtransfer offen“ bedeutet und Tickets eigene Cleanup-Claims haben. |
| Standard für Uploadstart | [produktberater] empfiehlt sofort im Hintergrund; [advocatus] Welle 1 warnt vor „sofort“ als Standard; [scout] bevorzugt eine Ruhezeit statt unbegrenztem Leerlauf oder starrem Zeitfenster. | Kein Konsens. Sofortigkeit verkürzt die Backup-Lücke, kann aber I/O und Upstream parallel belasten. Leerlauf kann bei stetiger Queue verhungern; ein Nachtfenster lässt Outbox und Auth-Risiko wachsen. Alex' Motiv (abends weniger Netzlast, weniger NAS-Last oder schnelleres Backup) beeinflusst den Default. |
| Einstellungsort | [grafiker] verortet mehr Steuerung auf der Zielkarte; [scout] empfiehlt eine globale Pipeline-Regel in Tab 3; [produktberater] trennt globale Slot-/Pause-Regel von Zieloptionen. | **Globale Regel in Tab 3** neben dem bestehenden Outbox-Wächter; die Zielkarte zeigt den aktiven Zielzustand und ggf. einen Sprunglink. So werden gemeinsame Slot-Regeln nicht je Ziel widersprüchlich eingestellt. Pro-Ziel-Zeitpläne bleiben eine spätere Erweiterung. |
| Queue-Badge und Jobabschluss | Eine eigene Karte/Ticket ist sichtbar, kann aber Badge und Queue fluten; eine fortlaufende Jobphase hält die Beziehung, kann aber als „fertig“ missverstanden werden. | Badge nicht bei bloß wartenden Nachtaufträgen alarmierend animieren. Status „Hauptspur fertig · Zweitspeicher wartet/läuft“ sichtbar lassen und Fehler/Anmeldung als Handlungsbedarf hervorheben. `notify_only_end` muss zwischen NAS-Abschluss und Gesamt-/Backup-Abschluss unterscheidbar werden. |
| Zusatzoptionen | [grafiker] zeigte beispielhaft einstellbare Parallelitätszahl, Bandbreitenlimit und bis zu mehrere Transfers; [advocatus], [produktberater] und Marktdossier favorisieren zunächst einen einzelnen Transfer-Slot und vermeiden mehr Bloat. | Mehr Slots, Bandbreitenregler, Wochenkalender und Assistenten-Overrides nicht in den ersten Zuschnitt aufnehmen: keine belegte Notwendigkeit und zusätzliche Betriebszustände. |

### Welle-2-Pre-Mortem – anonymisierte Vorschläge A und B

Der [advocatus]-Stresstest erhielt nur die neutralen Bezeichnungen **Vorschlag A** und **Vorschlag B**, ohne Rollen-/Autorenangaben.

**Vorschlag A – Hauptauftrag endet nach NAS-Erfolg; persistente unabhängige Transfer-Tickets:**

- **Möglicher Scheiterpfad:** Der Hauptjob wird als terminal geleert, während das Ticket nicht als Cleanup-Claim zählt. Der Outbox-Wächter kann dann die benötigte Quelle entfernen. Zusätzlich kann `parent_job_id` auf einen gelöschten Auftrag zeigen; ein Transferfehler wird vom normalen Job-Retry nicht isoliert wiederaufgenommen.
- **Frühwarnzeichen:** Wartende Tickets ohne sichtbaren Outbox-Claim, anwachsende Waisenbezüge, „fertig“-Benachrichtigung trotz offenem Cloud-Transfer oder Badge-Zahlen ohne passende Aktion.
- **Erforderliche Sicherungen:** Tickets müssen selbst Outbox-Claims besitzen, einen eigenständigen Transfer-Retry haben und bei „Leeren“ erhalten bleiben oder ausdrücklich und sicher behandelt werden. Haupt- und Sekundärabschluss sowie Meldungen müssen getrennt benannt werden.
- **Qualitative Einschätzung von [advocatus]:** Wahrscheinlichkeit hoch, Schwere hoch, falls Ticketstatus nicht in Cleanup-/Recovery-Regeln integriert wird. A ist verständlich, aber ohne diese Sicherungen kann es Abschluss vortäuschen und die Outbox-Quelle verlieren.

**Vorschlag B – derselbe Auftrag bleibt in persistenter Sekundärphase; Hauptslot wird frei:**

- **Möglicher Scheiterpfad:** Neue Phasen wie `waiting_secondary` fallen aus den heutigen Status-Buckets heraus. Sie überleben eventuell den Neustart, zählen aber nicht als aktiver Cleanup-Claim und nicht als terminal zum Leeren. Außerdem kann eine unklare Slot-Freigabe Doppelbelegung erzeugen; ein Upload-Worker pro Job statt ziel-global könnte parallele Cloud-Transfers zulassen.
- **Frühwarnzeichen:** Jobs bleiben unsichtbar in Wartestatus, Outbox-Bereinigung läuft trotz wartender Phasen, Slot-Anzeigen widersprechen dem tatsächlichen Transferbetrieb oder mehrere Upload-Prozesse greifen auf dasselbe Ziel zu.
- **Erforderliche Sicherungen:** Jede Phase erhält eine explizite Recovery-, Claim-, Badge- und Clear-Regel; der Transfer-Slot ist wirklich ziel-global; Retry kann ausschließlich den Sekundärtransfer fortsetzen. „Hauptspur fertig“ und „Zweittransfer offen“ bleiben klar unterscheidbar.
- **Qualitative Einschätzung von [advocatus]:** Wahrscheinlichkeit hoch, Schwere mittel-hoch, wenn die Status-Dead-Zone nicht geschlossen wird. Der Fehler wird eher als hängenbleibende Phase sichtbar als als verwaistes Ticket.

**Urteil von [advocatus]:** B ist vorzuziehen, sofern die Status-Buckets nicht als Ersatz für Cleanup-Claims verwendet werden, ein ziel-globaler Single-Flight-Transfer existiert und ein Transfer-only-Retry vorgesehen ist. A ist nur dann ehrlicher, wenn die UI den getrennten Abschluss offen benennt und Tickets eigene Schutz-/Löschregeln haben. Beide Vorschläge scheitern an derselben zentralen Lücke, wenn neue Zustände nicht ausdrücklich in Cleanup-Claims und Startup-Recovery aufgenommen werden.

### Modi für Sekundärtransfers

| Modus | Vorteil | Risiko / Kante | Beratungseinschätzung |
|---|---|---|---|
| Sofort im Hintergrund, ein Transfer-Slot | Nächster Film wird nicht durch den Upload aufgehalten; geringste Backup-Verzögerung. | Upload läuft neben Hauptverarbeitung; möglicher Platten-/Netzwerkdruck. „Jetzt“ ist dann kein sinnvoller Unterschied, außer bei Pausierung. | Verständlicher Ausgangsmodus, wenn lokale I/O und Upstream parallel verträglich sind. Im Stresstest nicht als risikofreier Default bestätigt. |
| Nach Ende der Hauptwarteschlange | Trennt Hauptverarbeitung und Sekundärlast deutlich. | Bei stets voller Queue kann der Transfer unbegrenzt warten und die Outbox füllen. | Nicht allein ohne Schutz gegen Verhungern, Outbox-Grenze oder „Jetzt hochladen“. |
| Festes Zeitfenster mit Soft-Cutoff | Passt zur Idee des Nachtbetriebs; keine neuen Uploads nach Fensterende, ein laufender Transfer darf fertig werden. | Outbox wächst bis zum Fenster; Zeitzone/DST, Re-Auth und Neustart müssen stimmen. | Als verständliche optionale Regel denkbar; kein Wochenkalender. Zeitfenster nicht unbesehen mit Leerlauf kombinieren. |

Als erste Bedienfläche reichen ein globaler Modus, ein klarer Wartegrund, eine Aktion **„Jetzt hochladen“** und **„Übertragungen pausieren“**. Eine kombinierte Regelmatrix „Leerlauf plus Fenster plus je Ziel“ wäre für den Start zu komplex. Empfehlung zum Default siehe Entscheidungsfragen; ohne Alex' Motiv ist ein eindeutiger Produkt-Default nicht sicher festzulegen.

## Konkrete UI-/UX-Empfehlung

### Einstellungen

**Primärer Ort:** Tab 3 **„Verarbeitung & Ansicht“**, direkt beim bestehenden **„Speicherplatz-Wächter für Arbeitsordner“**. Der Modus steuert eine gemeinsame Upload-Spur und deren Verhältnis zur Hauptwarteschlange; deshalb nicht dieselbe globale Regel auf mehreren Zielkarten duplizieren.

- Vorschlag für die kompakte Zeile: `Sekundärspeicher-Uploads` → Auswahl `Sofort im Hintergrund` / `Nach Hauptwarteschlange` / `Im Zeitfenster`; nur bei letzterem die Uhrzeiten `Von` / `Bis` samt Hinweis „Laufender Upload darf fertig werden“.
- Pro-Speicherzielkarte in Tab 1 bleiben Aktivierung und Verbindungsdaten. Bei Sekundärzielen einen kurzen Status wie `Übertragung: automatisch · Regel in Verarbeitung & Ansicht` und Sprunglink anzeigen, statt je Ziel ein abweichendes Zeitfenster einzuführen.
- Zeitfenster und globale Pausierung müssen einen Restart überleben; manuelles „Jetzt hochladen“ sollte nur die gewählte wartende Übertragung übersteuern, nicht stillschweigend die globale Grundeinstellung ändern.

### `#queue-panel` (450 px)

Keine zweite volle Liste mit doppelten Filmkarten. Pro Auftrag dieselbe Karte behalten und Statuszeilen in Haupt- und Sekundärphase gliedern:

```text
Interstellar (2014)                 HAUPTSPUR FERTIG
Metadaten ✓  Konvertierung ✓  NAS ✓
Zweitspeicher: wartet bis 01:00 · pCloud Backup
[Jetzt hochladen] [Übertragung pausieren]

Arrival (2016)                      IN VERARBEITUNG
Metadaten ✓  Konvertierung …  NAS ·  Zweitspeicher folgt
```

- In einer laufenden Übertragung Fortschritt und Geschwindigkeit zeigen; in einer geparkten Übertragung den Grund und nächsten geplanten Start anzeigen. „Abgeschlossen“ erst dann ohne Zusatz verwenden, wenn alle vom Auftrag verlangten Ziele fertig sind.
- „Leeren“ darf wartende/pausierte Sekundärtransfers nicht unbemerkt löschen oder ihre Outbox-Claims lösen. Abgeschlossene Aufträge können aus der aktiven Ansicht verschwinden; Fehler und „Anmeldung erforderlich“ bleiben als Handlungsbedarf sichtbar.
- Ruhiges Badge: im Ist-Zustand zählt `[2]` aktive/wartende Jobs (nicht den erledigten Marsianer). Für die neue Semantik empfehlen [scout] und [advocatus], bloß zeitbedingt wartende Transfers nicht wie einen Alarm zu behandeln. Die genaue Badge-Zählung muss aber eindeutig bleiben.
- Pause-Wortlaut präzisieren: Pausieren heißt bei laufendem externem Prozess zunächst „nach aktuellem Schritt“, nicht sofort mitten in der Datei. Abbruch ist eine andere, stärkere Aktion.

### Film-/Serien-Assistent

Bestehende Ziel-Checkbox beibehalten, keine neue Zeitplan-Auswahl. Direkt am aktivierten Sekundärziel genügt ein nicht-interaktiver Zusatz wie `Wird nach der Verarbeitung übertragen` oder, wenn ein Zeitfenster eingestellt ist, `Geplant ab 01:00`. Das erklärt die Folge der Auswahl, ohne einen zweiten Ort für globale Regeln zu schaffen. Keine schreibende „Jetzt“-Aktion im Assistenten.

### Referenz- und Lizenznotiz (`kreativteam.md` §1)

- FileFlows/Tdarr/SABnzbd, Synology Cloud Sync/Hyper Backup, qBittorrent sowie Arq/Duplicacy/Backblaze sind im Dossier ausschließlich als paraphrasierte Architektur- und UX-Muster erwähnt. Es werden weder Code, UI-Screenshots, Icons, Texte noch andere Assets dieser Produkte zur Übernahme vorgeschlagen. Lizenz-/Nutzungsrechte fremder UI-Assets sind daher keine Grundlage dieser Empfehlung.
- Der vorhandene `rclone`-Bestand ist laut Dossier MIT-lizenziert; es wird keine neue Nutzung oder neue Abhängigkeit vorgeschlagen. Für einfache Start-/Zeitfensterprüfungen empfehlen [produktberater], [advocatus] und [scout] zunächst Python-Stdlib. `APScheduler` (MIT laut Dossier) und `schedule` (MIT laut Dossier) wären lizenzseitig grundsätzlich einordenbar, werden für die beschriebene einfache Gate-Logik aber nicht empfohlen. Vor einer späteren tatsächlichen Aufnahme wären Version, Lock/Hash und Worker-Image separat zu prüfen.
- Keine fremden Fonts, Icons, Designs, Screenshots oder Third-Party-Code vorgeschlagen.

## Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

1. **Auftragsmodell und Bedeutung von „fertig“**
   **Empfehlung:** Vorschlag B als Default-Richtung – ein Auftrag mit persistenter Sekundärphase, aber eigenständigem ziel-globalem Upload-Worker. Hauptspur darf nach NAS-Erfolg den Verarbeitungsslot freigeben; der Auftrag bleibt sichtbar „Sekundärtransfer offen“.
   **Begründung / Trade-off:** Vermeidet A's Waisen-Tickets und ein zu frühes „done“, verlangt aber einen sorgfältigen zweiten Status-Lebenszyklus samt Cleanup- und Recovery-Regeln.
   **Entscheidung:** Soll „Auftrag abgeschlossen“ erst nach allen aktivierten Zielen gelten, während die UI schon separat „Hauptspur fertig“ meldet?

2. **Upload-Modus und Default**
   **Empfehlung:** Einfache Modi statt Kalender; als Startoption „Sofort im Hintergrund“ mit genau einem Transfer-Slot, dazu ein optionales festes Zeitfenster und jederzeit „Jetzt hochladen“. Leerlauf nicht als einzige Sperre anbieten.
   **Begründung / Trade-off:** Minimiert Backup-Verzögerung und Verhungern; kann dafür während Hauptverarbeitung Netzwerk- oder Plattenlast erzeugen. Ein Nachtfenster entlastet den Abend, erhöht aber Outbox- und Auth-Wartezeit.
   **Entscheidung:** Ist dein Hauptmotiv weniger Abend-/Netzlast (Zeitfenster), weniger konkurrierende Arbeit (Leerlauf) oder möglichst schnell ein zweites Backup (sofort)? Davon hängt der voreingestellte Modus ab.

3. **Geltungsbereich der Einstellung**
   **Empfehlung:** Eine globale Policy in Tab 3 neben dem Outbox-Wächter; Zielkarten zeigen Zielaktivierung/Verbindung und den Hinweis auf diese globale Policy.
   **Begründung / Trade-off:** Eine gemeinsame Regel ist leichter zu verstehen und verhindert widersprüchliche Zeitfenster; pro-Ziel-Ausnahmen bleiben dadurch zunächst ausgeschlossen.
   **Entscheidung:** Reicht für den ersten Ausbau eine globale Upload-Regel, oder brauchst du heute schon unterschiedliche Zeitpläne je Sekundärziel?

4. **Abschlussmeldung und Queue-Aufräumen**
   **Empfehlung:** „Hauptspur fertig“ separat von „alle Speicherziele fertig“ anzeigen; „Leeren“ nur auf erledigte/vergangene Einträge wirken lassen, nie wartende Transfers oder deren Quellen entfernen.
   **Begründung / Trade-off:** Die Begriffe werden etwas ausführlicher, aber vermeiden eine falsche Fertigmeldung oder den Verlust einer noch benötigten Outbox-Datei.
   **Entscheidung:** Soll eine Benachrichtigung bereits nach erfolgreichem NAS-Speichern kommen und eine zweite nur bei Backup-Fehler/Backup-Abschluss, oder soll „fertig“ erst nach allen Zielen gemeldet werden?

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

- Status- und Lebenszyklusprüfung höchste Priorität: neue Sekundärphasen ausdrücklich in `recover_interrupted_jobs()`, `get_claimed_cleanup_scopes()` und `clear_finished_jobs()` behandeln. Der aktuelle Claim hängt laut [advocatus] an `ACTIVE_JOB_STATUSES`; ein Status außerhalb der Buckets schützt den Outbox-Pfad nicht automatisch.
- Sicherstellen, dass der Haupt-Worker-Slot nach NAS-Erfolg frei wird, aber ein wirklich **ziel-globaler** Single-Flight-Sekundärworker existiert. Kein ungewollter Upload pro Job gleichzeitig.
- Transfer-only-Retry verifizieren/entwerfen: heutiges manuelles `retry_job` startet den vollständigen `process_worker`; NAS-rsync hat keinen automatischen Retry/Timeout, während Cloud-Transfers eigene Wiederholungen haben.
- Gleiche-Namen-/Reprocessing-Policy konkret prüfen: NAS-`protect_existing` verschiebt Kollisionen in den Papierkorb; rclone kann fertige Dateien überspringen bzw. gleichnamige Daten anders behandeln. Vor dem Zeitfenster-/Ticket-Fenster muss klar sein, wann Quelle und Zielversion zusammengehören.
- `jobs_state.json` und `sync_ledger.json` auf Neustart sowie Backup/Restore-Konsistenz prüfen. Ein Ledger-Eintrag darf nur bei bestätigtem vollständigem Transfer „synchronisiert“ bedeuten; Teildateien auf dem Remote dürfen nicht als fertig gelten.
- Inbox-Finalisierung/`_record_retained_inbox_originals_if_complete()` mit einer noch offenen Sekundärphase abgleichen: Inbox kann nach NAS-Erfolg frei werden, aber Outbox muss bis zum Abschluss aller erforderlichen Ziele geschützt bleiben.
- Badge, „Leeren“ und `notify_only_end` für getrennte Haupt-/Sekundärphasen prüfen. Anmeldungs- und Transferfehler müssen sichtbar und gezielt behandelbar sein; eine Meldung nach NAS darf nicht „Backup fertig“ suggerieren.
- Outbox-Wächter (50 GB, 30 Minuten) mit wartenden Tickets verbinden: Was wird bei drohendem Platzmangel angehalten bzw. priorisiert? Nie still eine noch benötigte Quelle löschen.
- Falls Zeitfenster umgesetzt werden: Zeitzone des Containers, Mitternachtsüberlauf und Sommer-/Winterzeit am echten Laufzeitumfeld prüfen; Soft-Cutoff darf keine neue Datei starten, aber einen laufenden Einzeltransfer fertigstellen lassen.
- Bestehende Legacy-Schalter `copy_to_pcloud` gegen generische `storage_targets` abgleichen; kein pCloud-Sonderfall in einer generischen Zweit-Ziel-Policy.
- `rclone`-Auth-/Dateifehler unterscheiden und den headless Re-Auth-Pfad prüfen; Secrets (`rclone.conf`, `.env`, `settings.json`) nicht in ein Image einbacken. Keine neue Scheduler-Abhängigkeit ohne konkreten Bedarf und gesonderte Lizenz-/Versions-/Pin-Prüfung.
- UI nach tatsächlichem CSS/DOM verifizieren (die Screenshots sind Ist-Stand, `docs/designsprache.md` fehlt): Darstellbarkeit im 450-px-Drawer, Tastaturbedienung, fünf Themes und `forced-colors`; keine nur farb- oder hoververmittelten Aktionen.

## Abschließende Executive Recommendation

**Empfehlung:** Als Produkt-Richtung Vorschlag B weiterverfolgen: derselbe Auftrag bleibt bis zum Abschluss seiner Sekundärphase nachvollziehbar, während ein separater, ziel-globaler Upload-Worker den Haupt-Worker-Slot nach NAS-Erfolg freigibt. Die Oberfläche sollte Hauptabschluss und Backup-Fortschritt ausdrücklich unterscheiden; globale Upload-Regel in Tab 3, kurze Wartegründe und „Jetzt hochladen“ im Queue-Drawer.

**Kurzbegründung:** Das bewahrt eine eindeutige Beziehung zwischen Auftrag, Outbox-Quelle und Cleanup, ohne die schnelle Hauptspur durch langsame Cloud-Uploads zu blockieren. Es passt zum vorhandenen Outbox-/Ledger-Grundgedanken, setzt aber gezielte Recovery-, Claim-, Retry- und Kollisionsregeln voraus.

**Wichtigster Trade-off / Risiko:** Vorschlag B ist im Statusmodell komplexer. Wenn neue Sekundärstatus nicht ausdrücklich in Cleanup-Claims und Neustart-Recovery aufgenommen werden, kann die Outbox trotz wartendem Transfer bereinigt werden. Der Upload-Modus-Default bleibt vom noch zu klärenden Hauptmotiv abhängig; ein sofortiger Hintergrundtransfer kann Last erzeugen, ein Leerlauf- oder Nachtmodus die Outbox anwachsen lassen.

**Alex-Entscheidung:** Bitte entscheide die vier Punkte unter `(a)` – besonders, was „fertig“ bedeutet und ob primär Abend-/Netzlast, NAS-Ruhe oder schnelles Backup optimiert werden soll. Bis dahin ist dies eine begründete Default-Richtung, keine stellvertretende Produktentscheidung.
