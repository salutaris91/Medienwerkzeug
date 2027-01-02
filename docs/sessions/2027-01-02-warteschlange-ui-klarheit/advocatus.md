<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d29e65b3affe1rdUCqyVa1i1Sk | Rolle: advocatus | Session: ses_d29da532effeCRWhp84bRJtw0O | Modell: opencode-go/deepseek-v4-pro -->

## Vorab: eine technische Prämisse, die beide Vorschläge betrifft

Der Queue-Rebuild ist ein **Vollteardown**: `app.js:11651` setzt `list.innerHTML = ""` und rendert alle Karten neu — alle 2 s (`:11294`), plus manuell nach `pollQueue()`. Das heißt: **jeglicher DOM-Zustand (Aufklappzustand, Fokus, Cursorposition) stirbt im Takt von 2 s**, es sei denn, der Zustand liegt extern (JS-Variable/localStorage) und wird nach dem Rendern wieder angewendet. Ein gezieltes Fokus-Management nach dem Rebuild ist im Rend-Pfad nicht sichtbar. Daraus folgen fast alle Scheiterpfade unten; sie sind kein hypothetisches Worst-Case-Szenario, sondern die derzeitige Mechanik.

Beide Vorschläge teilen außerdem den Befund, dass das Clear-Label heute **schon korrekt** formuliert ist (`:11277`: „alle abgeschlossenen, fehlgeschlagenen und abgebrochenen Aufgaben … Laufende und wartende bleiben erhalten“). Der „Label präzisieren“-Anteil ist also marginal — kein Risiko, aber auch kaum Nutzen; nicht zum Regressionstreiber machen.

---

## Vorschlag A (Gruppe standardmäßig eingeklappt)

**A1 — Stummer Hänger hinter einer Zahl versteckt.**
Auslöser: Ein `waiting_secondary`-Job darf laut Code einen **leeren** `wait_reason` und **kein** `next_window_label` haben (`secondary_queue_ui.js:249–260` füllt `detailParts` nur bedingt). Eingeklappt zeigt die Gruppe nur „8 wartend“. Ein Upload, der aus Konfigurations-/Randfall-Gründen faktisch nie startet (kein Zeitfenster, leerer Grund), ist damit unsichtbar und ununterscheidbar von korrekt wartenden Nachtjobs.
Alltagsfolge: User glaubt, es gehe „planmäßig“ weiter; Upload hängt Stunden/Tage; Entdeckung nur zufällig.
Kleinste Gegenmaßnahme: Eingeklapptes Aggregat zeigt **immer** mindestens „nächster Grund + nächstes Zeitfenster“ (z. B. „nächstes Fenster 02:00“) und eine getrennte Zählung „ohne Zeitfenster/o. Grund“. Ein wartender Job ohne Grund wird nie reiner Gruppeninhalt, sondern erzwingt eine sichtbare Einzelkarte/ein Badge.

**A2 — Aufklapp-/Fokus-Zustand überlebt den 2-s-Rebuild nicht.**
Auslöser: Rebuild ersetzt alle Knoten. Wird der Aufklappzustand naiv als globales Boolean geführt oder beim Neuzeichnen nicht neu angewendet, springt die Gruppe mitten in einer Interaktion zu. Browser-Fokus fällt auf `<body>` zurück; Screenreader-Ansage geht verloren.
Alltagsfolge: Tastatur-/Screenreader-Nutzer öffnet die Gruppe, will „Pausieren“ klicken, Poll feuert, Gruppe klappt zu, Zielkarte ist weg, Klick trifft nichts oder Falsches.
Kleinste Gegenmaßnahme: Aufklappzustand in Modulvariable halten (nicht im DOM), **nach** dem Rendern wieder anwenden, und Re-Render/Reorder unterdrücken, solange ein `pendingQueueActions`-Eintrag („Starte…/Pausiere…“) aktiv ist. Fokus: vor Teardown `document.activeElement` merken und, falls er in der Gruppe lag, auf den stabilen Gruppenanker zurückgeben.

**A3 — Whitelist-Loch: handlungsbedürftiger Status rutscht in die Gruppe.**
Auslöser: „Aktive, Fehler, Anmeldung nötig und Übergangszustände bleiben außen“ lässt sich als Allowlist implementieren. `pausing_secondary`/`paused_secondary`/`pausing` sind Übergangs-/Pausenzustände; wird einer davon versehentlich als „wartend“ gebucktet, landet ein Job mit „Fortsetzen“-Bedarf versteckt in der Gruppe.
Alltagsfolge: pausierter Upload verschwindet aus dem Blick; User setzt nicht fort.
Kleinste Gegenmaßnahme: **Exhaustive Zuordnung statt Ausschluss** — jeder Status des Enum wird beim Rendern explizit genau einem Bucket zugewiesen, und ein `else`-Fall schlägt laut fehl (console.error + sichtbares „unbekannter Status“), statt still zu gruppieren.

**A4 — Entlastung kippt bei wenigen Jobs ins Gegenteil.**
Auslöser: Ist nur 1 wartender Upload da, versteckt eine eingeklappte Gruppe eine einzelne, eigentlich harmlose Karte hinter einem Klick.
Alltagsfolge: Zusätzlicher Klick für triviale Fälle; wahrgenommene Komplexität steigt statt sinkt.
Kleinste Gegenmaßnahme: Unterhalb einer Schwelle (z. B. ≤2 wartend) automatisch offen anzeigen oder gar nicht gruppieren.

---

## Vorschlag B (Gruppe standardmäßig offen, explizit schließbar, Move-Out)

**B1 — Default offen reproduziert das eigentliche Problem.**
Auslöser: 8 wartende Nachtfensterjobs werden standardmäßig als 8 (kompakte) Zeilen gerendert. Ist die Kompaktierung nicht aggressiv genug, bleibt der Ausgangsbefund aus Screenshot 04 (nur ~4,5 Karten sichtbar) faktisch bestehen.
Alltagsfolge: Der Kernmotiv-Nutzen (Weniger-Rauschen) existiert nur **nach** manuellem Schließen — also praktisch nie für Gelegenheitsnutzer.
Kleinste Gegenmaßnahme: Vor Umsetzung im 400/450px-Panel messen: 8er-Fall muss auf ≤~4 sichtbare Zeilen mit sichtbarem Grund schrumpfen; sonst ist B als Default verfehlt. (Panelbreite-Konflikt 400 vs. 450 px, `style.css:2514`, klären — siehe Host-Aufträge.)

**B2 — Move-Out-Rennen mit dem Poll: Karte springt/flackert.**
Auslöser: Ein Job wird aktiv (Fenster 02:00 erreicht) und soll von Gruppe zu Einzelkarte **wandern**. Zwischen serverseitigem Statuswechsel und nächstem Poll rendert der Client noch den alten Zustand; der Wechsel ist ein sichtbarer Teardown/Rebuild. Hängt die Move-Out-Entscheidung zusätzlich an Client-Flags (`pendingQueueActions`) statt nur an `job.status`, kann ein Job über mehrere Polls zwischen Gruppe und außen hin- und herspringen.
Alltagsfolge: Flackern, Fokusverlust, Buttons verschieben sich unter dem Zeiger → Fehlklick oder optisches Rauschen.
Kleinste Gegenmaßnahme: **Eine Wahrheitsquelle**: Bucket-Zuordnung ausschließlich aus `job.status` (Server), nie aus UI-Pending-State. Außenkarten und Gruppe getrennt sortieren, damit die Position eines Jobs beim Aufstieg nicht mit neu eintreffenden Jobs kollidiert.

**B3 — Doppelanzeige/Zählfehler bei auth_required & Co.**
Auslöser: `auth_required` ist gleichzeitig „sekundär“ **und** handlungsbedürftig; die Bar zählt es separat (`authRequiredCount`, `:330–334`). Ist die Gruppen-Mitgliedschaft nicht exklusiv („nur waiting“), kann ein Job in Gruppe **und** außen erscheinen, oder die Summe („3 wartend“) passt nicht zu den sichtbaren Karten.
Alltagsfolge: Derselbe Job doppelt sichtbar oder Zahl/Karte unstimmig → Vertrauensverlust in die Anzeige.
Kleinste Gegenmaßnahme: **Exklusivität erzwingen**: jede `job.id` erscheint in genau einem gerenderten Ort; Zähler werden aus den tatsächlich gerenderten Karten/Gruppeninhalten abgeleitet, nicht parallel aus drei Quellen.

**B4 — „Explizit geschlossen“ hält nicht über Reload/Sitzungen; Re-Open-Ärger.**
Auslöser: Wird der Closed-Zustand nur in-memory gehalten, geht er bei Seiten-Reload verloren; wird er in localStorage gehalten, kann er stale werden (alte Job-IDs). Wird die Gruppe bei **beliebiger** Änderung automatisch wieder geöffnet, nervt das ständige Wiederaufklappen.
Alltagsfolge: Zustand inkonsistent; User muss wiederholt entscheiden.
Kleinste Gegenmaßnahme: Closed-Flag an die Gruppe (nicht an Einzel-Job-IDs) binden; nur durch explizite User-Aktion wieder öffnen, nicht durch fremde Jobs.

---

## Unterschiede A vs. B in Kurzform

- **Sichtbarkeits-Philosophie:** B ist „grundehrlich“ — nichts ist initial verborgen, dafür löst es das 8er-Rauschen nicht von selbst (B1). A löst das Rauschen sofort, erkauft das aber mit dem Risiko unsichtbarer hängender Wartender (A1) — dies ist durch ein sichtbares Aggregat + Stuck-Erkennung **beherrschbar**.
- **Zustandswechsel-Fläche:** B fügt einen expliziten Move-Out-Übergang hinzu (die technisch heikelste Sache unter dem Voll-Rebuild, B2/B3). A verschiebt die Härte auf „was gehört in die Gruppe“ (A3). Beide sind gleich anfällig für den Fokus-/Aufklapp-Tod (A2), nur mit unterschiedlichen sichtbaren Symptomen (A: Gruppe klappt zu; B: Job wandert).
- **Fehler/Auth:** Beide halten Fehler und `auth_required` außen. Der entscheidende Unterschied ist, ob ein **pausierter/Übergangs**-Job außen bleibt — bei B explizit, bei A implizit über die Whiteslist (A3).

---

## Host-Code-Prüfaufträge (am echten Code vor dem Bauplan)

1. **Fokus-Baseline:** Bestätigen, dass im `pollQueue`-Pfad nirgends `activeElement`/`focus()` restauriert wird (kein Gretp-Treffer rund um die Render-Funktion). Falls doch geprügelt/ungetestet: als bekannte Vor-Schuld dokumentieren, nicht als Teil dieses Features „neu einführen“.
2. **Status-Enum vollständig erfassen:** `isQueueJobSecondary`, `isSecondaryJobStatus`, `isActiveSecondaryUploadStatus` aufzählen — die Bucket-Logik darf keinen Status auslassen (`pausing_secondary`, `paused_secondary`, `pausing`, `cancelling`, `conflict`, `warning`, `partial`, `skipped`).
3. **Leerer-Wartegrund-Fall:** Im Backend (`gui/core/jobs.py`, wo `waiting_secondary`/`wait_reason`/`next_window_label` gesetzt werden) prüfen, ob ein wartender Job dauerhaft ohne Grund/Fenster existieren kann — entscheidend für A1.
4. **Sortierung/Position der Gruppe:** Wo sitzt die Gruppe im `reverse()`-neueste-oben-Flow (`:11654`)? Positionsstabilität beim Move-Out (B2) hängt davon ab.
5. **Forced-colors/Theme-Abdeckung:** Prüfen, ob `style.css` die **neuen** kompakten Zeilen/Glyphe/Buttons in `forced-colors` und in den 5 Themes abdeckt — die bestehende `btn-secondary`/`btn-xs`-/(X-)Lesbarkeit im Light-Theme ist laut Screenshot bereits grenzwertig; die neuen, kleineren Elemente nicht per Sprung daraus ableiten, sondern 3 neue Zustände (wartend mit/ohne Grund, Übergang) in allen Themes rendern.
6. **`pendingQueueActions`-Lebenszyklus:** Wird der Eintrag bei Erfolg **und** Fehler garantiert gelöscht? Sonst bleibt ein „Starte…“-Button dauerhaft `disabled` (Blockade).

---

## Einschätzung: robusterer Default und Alex’ Trade-off

**Robuster als Default ist — mit Sicherheitsnetz — Vorschlag A.** Begründung: A löst das Kernmotiv (Rauschen im 8er-Fall) sofort; sein Hauptrisiko (A1, unsichtbare Hänger) ist durch *sichtbares Aggregat + Stuck-Erkennung + exhaustive Bucket-Zuordnung* kontrollierbar. B löst das Rauschen nicht von selbst und führt zusätzlich die heikelste Mechanik (Move-Out unter Voll-Rebuild) ein. **B ist nur dann vorzuziehen, wenn man garantiert keinen wartenden Eintrag je initial verbergen will** — dann akzeptiert man, dass der Entlastungseffekt von manuellen Aktionen abhängt.

**Trade-off für Alex (Entscheidung, nicht Code):** *Persönlicher Sicherheitskomfort vs. sofortige Entlastung.* „Darf beim Öffnen der Queue irgendetwas Wartendes zusammengefaltet sein, solange Zahl + Grund + nächster Zeitpunkt sichtbar sind?“ Wenn ja → A. Wenn nein, weil kein wartender Upload je „hinter einer Zahl“ verschwinden soll → B (mit klarer Messpflicht aus B1). Zweitsentscheidung, unabhängig vom gewählten Vorschlag: **Wie viel Fokus-/Aufklapp-Reparatur** gehört in diesen Zuschnitt, da der Voll-Rebuild beides heute schon zerstört (A2/B2) — ohne Mindestmaßnahmen hier scheitert jedes Gruppen-Feature.

---

## Offener Informationsbedarf

Kein zwingender, aber entscheidungsrelevanter Restbedarf (bitte im Bauplan am echten Code klären, nicht raten):

1. **Existenz hängender Wartender ohne Grund/Fenster** — `[advocatus] benötigt: Nachweis in `jobs.py`, ob `waiting_secondary` garantiert immer `wait_reason` **oder** `next_window_label` trägt; sonst ist A1 ein realer, nicht hypothetischer Pfad.**
2. **Fokus-Verhalten nach `pollQueue`** — `[advocatus] benötigt: Bestätigung, dass heute kein `activeElement`-Restore existiert (würde A2/B2 von „neu entstandenes Risiko“ zu „bereits vorhandene Schuld“ einstufen).**
3. **Sichtbarmachen der Gruppenposition** — `[advocatus] benötigt: Ist-Zustand der Sortier-/Insertionslogik für eine gruppierte Teilmenge im `reverse()`-Flow, um Positionsinstabilität konkret zu beziffern.**

`[advocatus]` benötigt zusätzlich: einen realen Screenshot der 8er-Ansicht **mit der gewählten Gruppierung** in einem Profil, um B1 („kompakt genug?“) überhaupt messen zu können — ohne diese Messung ist die A/B-Entscheidung für B ungedeckt.
