<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d29e65b3affe1rdUCqyVa1i1Sk | Rolle: produktberater | Sessions: ses_d29e5e910ffe71vMg5beCiKpsK, ses_d29dd4bd2ffeYTFHixhmv0gMO6 -->

## Aufruf 1 (Queue UX beraten (@produktberater subagent) · ses_d29e5e910ffe71vMg5beCiKpsK · opencode-go/claude-haiku-5-5)

**Kurzfassung:** Die Warteschlange zeigt für eine wartende Karte dreimal dieselbe Information (Status oben, zwei Textzeilen, Vier-Kasten-Pipeline) und drückt Titel und Statusbadge zusammen. Die schlanke Lösung: Pro Karte nur **ein Statusmerkmal plus eine Grundzeile**, wartende Sekundär-Uploads **eingeklappt in einer Gruppe**, und Fehler, Anmeldung nötig und aktive Uploads **nie versteckt**. Der Leeren-Button braucht einen klareren Namen. Der größte Hebel ist das Zusammenstreichen der Redundanzen; das Gruppieren ist der zweite Schritt.

**Empfehlung 1 (Kartenaufbau):** Eine Karte zeigt nur Titel (einzeilig, mit `…`), rechts einen kleinen Statusmarker mit Symbol und Farbe, darunter eine Grundzeile mit dem Grund. Die Vier-Kasten-Pipeline entfällt bei wartenden und fertigen Karten. Bei aktiven Uploads bleibt nur der Fortschritt, bei Fehlern nur die Stelle, an der es hängt.
- *Begründung:* Bei einem wartenden Film sind NAS-Speicherung und Konvertierung bereits erledigt. Der Kasten-Block wiederholt nur Vergangenheit und hilft bei der Entscheidung nichts.
- *Trade-off:* Wer die genaue Stufe wissen will, verliert die Vollansicht. Die Stufe kann ein Klick auf die Karte im Detail zeigen.
- *Alex-Entscheidung:* Sollen wir die Pipeline komplett streichen oder nur bei aktiven und fehlerhaften Karten zeigen?

**Empfehlung 2 (Statusmodell, Abweichung von deinem Vorschlag):** Du hast Grün/Amber/Rot vorgeschlagen. Ich würde vier Zustände nehmen, weil „Abbruch“ und „Fehler“ verschiedene Bedeutungen haben:
- **Grün** Komplett fertig (NAS und Cloud).
- **Amber** „Auf NAS fertig, Cloud ausstehend“ (wartet oder pausiert). Statt „Hauptspur fertig“ empfehle ich diesen Klartext.
- **Blau** Läuft gerade, mit Fortschrittsbalken.
- **Grau** Noch nicht gestartet bzw. vom Nutzer abgebrochen („Abgebrochen“, Symbol ⊘).
- **Rot** Fehler oder „Anmeldung nötig“.
- *Begründung:* Ein bewusster Abbruch ist kein Fehler. Rot soll nur Handlungsbedarf signalisieren, sonst wird es Alltagsrauschen.
- *Trade-off:* Ein Zustand mehr als gewünscht. Sofern Abbruch bei dir rot bleiben soll, ist das eine bewusste Entscheidung.
- *Alex-Entscheidung:* Abbruch grau oder rot?

**Empfehlung 3 (Gruppierung):** Wartende Sekundär-Uploads in eine Gruppe „N warten auf Cloud-Upload“, standardmäßig zugeklappt, Klick klappt auf. Die Kopfzeile nennt den Wartegrund, zum Beispiel das Zeitfenster, sofern der Grund verfügbar ist. Nicht in die Gruppe gehören: aktive Uploads, Fehler, „Anmeldung nötig“ und fertige Einträge (bleiben sichtbar bis zum Leeren).
- *Wichtig:* Der Klappzustand muss im Modul-Zustand gehalten werden, weil die Liste alle 2 Sekunden neu gerendert wird. Sonst klappt die Gruppe bei jedem Poll wieder zu, und der Tastaturfokus springt.
- *Trade-off:* Wer eine wartende Karte einzeln vorziehen will, muss einmal aufklappen.

**Was weg kann / bleibt:**
- **Weg:** Wartezeile mit „Hauptspur fertig“ (rechts oben, doppelt), Wartezeile „Wartet auf freien Upload-Slot“ (Wiederholung), Vier-Kasten-Block bei Wartenden, Großbuchstaben-Statusromane.
- **Bleibt:** Titel, ein Statusmarker, eine Grundzeile, bei Bedarf Fortschritt, Aktionen nur dort, wo sie gebraucht werden.
- **Nie verstecken:** Aktive Uploads, Fehler, „Anmeldung nötig“, Einträge, die gerade gestartet werden können („Jetzt hochladen“).

**Leeren-Button:** „Leeren“ ist unklar, weil man nicht erkennt, ob aktive Läufe mitgelöscht werden. Vorschlag: Beschriftung „Fertige entfernen“ (nur grüne und abgebrochene Einträge), bei aktiven Läufen eine Rückfrage. Zu prüfen: Was tut „Leeren“ heute genau? Das kann ich nicht aus dem Screenshot ablesen.

**Bedien-Stolpersteine für den Handtest:**
- „Uploads pausieren“ (global, oben) und „Pausieren“ (pro Karte) sind leicht zu verwechseln. Global ließe sich „Alle Uploads pausieren“ nennen.
- „Abbrechen“ steht rot direkt neben „Pausieren“ auf jeder Karte. Ein Abstand oder eine Bestätigung reduziert Fehlklicks.
- „Alle jetzt starten“ vs. „Jetzt hochladen“ sind nicht klar auseinanderzuhalten.

**Quick Wins (klein, sofort):**
1. Titel einzeilig mit `…` und Statusmarker rechts mit fester Breite. Titelüberlappung und gequetschtes Icon verschwinden damit.
2. Doppelte Wartezeile entfernen.
3. Wartende Karten ohne Vier-Kasten-Pipeline.
4. „Leeren“ umbenennen, „Abbrechen“ räumlich absetzen.

**Roadmap (größer):**
- Gruppierung mit persistentem Klappzustand.
- Kontrastprüfung und feste Tokens für `superfood-light` und `amber-warmth`. Dort ist `--accent` bzw. `--primary` problematisch, und Amber für „Wartend“ und „Aktiv“ muss sich über Symbol und Balken unterscheiden.
- Umbau des Statusmodells (eine Zuordnung Backend-Status → Marker).

**Stresstest-Vorschläge (für spätere Anonymisierung):**
- **Variante A (Gruppe):** „3 warten auf Cloud-Upload ▸“ – zugeklappt, darunter die aktiven und fehlerhaften Karten.
- **Variante B (Zweizeiler):** Titel plus Marker, darunter „NAS fertig · Cloud ausstehend“. Keine Gruppe, kompakte Liste.

**Offene Fragen & Prüfhinweise für den Bauplan:**
- Bitte am Code prüfen, ob „Leeren“ aktive Läufe beeinflusst.
- Beim Bauplan darauf achten, dass der Klappzustand den 2-Sekunden-Poll überlebt.
- Die Drawer-Breite ist uneinheitlich: Dossier und Briefing sagen 400 px, der gelesene Stil nennt `#queue-panel { width: 450px; }` (um Zeile 2514). Das ist nicht gesichert. Bitte im Host-Code prüfen, welche Breite gilt, bevor Layout-Maße festgelegt werden.
- Ob der Wartegrund (z. B. Zeitfenster) als Daten vorliegt, ist offen. Ohne Daten bleibt die Grundzeile generisch.
- Wie viele wartende Uploads typisch sind: Die Nachtfenster-Situation mit 5–15 Filmen ist als Stressfall wichtig, Zahlen fehlen.

**Offener Informationsbedarf:** `[produktberater] benötigt:` ein Screenshot der Warteschlange im Theme `superfood-light` und im Theme `amber-warmth`, mit einem gruppierten Zustand, falls vorhanden. Ohne die Ansichten bleiben die Kontrastentscheidungen auf das Dossier gestützt und nicht am echten Bild geprüft. Außerdem: ob „Leeren“ aktive Läufe stoppt (Ablauf, nicht Code).

**Alex-Entscheidung (offen):** Abbruch grau oder rot? Pipeline ganz streichen oder nur bei aktiven und fehlerhaften Karten zeigen? Soll die Gruppe bei wartenden Uploads standardmäßig zugeklappt sein?

<details><summary>Technische Details & Belege</summary>

- Gelesen: `docs/sessions/2027-01-02-warteschlange-ui-klarheit/marktrecherche.md` (69 Zeilen) und `screenshots/01-queue-panel-ist.png` (Ist-Zustand, PII-frei).
- Screenshot-Befund: Titel überlappt Statustext (z. B. „Lausbubengeschichten 5 …“ vs. „ABGESCHLOSSEN“); Statusicon links zerquetscht; wartende Karte zeigt „Hauptspur fertig“ dreimal (Badge, Zeile 2, Zeile 3) plus Vier-Kasten-Block.
- Nicht gelesen/nicht geprüft: Quellcode (gemäß Auftrag kein Code-Read), `style.css`-Kontrastwerte nur aus dem Dossier übernommen, nicht selbst nachgemessen.
- Keine Dateien geändert, keine Artefakte geschrieben.
- Hinweis zum Polling: Dossier nennt 2-Sekunden-Poll mit Neurendern; die Aufklappfalle ist dort beschrieben, nicht von mir im Code verifiziert.

</details>

## Aufruf 2 (Produktberater gezielt fortsetzen (@produktberater subagent) · ses_d29dd4bd2ffeYTFHixhmv0gMO6 · opencode-go/claude-haiku-5-5)

## Kurzfassung

Mein Dossier bleibt bei der Grundrichtung, wird aber konkreter: Die Buttons und Pipeline-Flächen sind in den Themes real unlesbar und gehören an den Anfang. Der größte Alltagsgewinn ist die Gruppierung der wartenden Jobs, weil die Liste sonst schon bei 8 Nachtjobs unbrauchbar wird. Der Clear-Button ist im Verhalten jetzt geklärt, in der Beschriftung aber nicht: „Leeren“ sagt nicht, dass Fehler mit verschwinden. Das ist deine Entscheidung. Theme-Kontraste beschränke ich auf den Warteschlangen-Bereich.

## Aktualisiertes Dossier

**1. Statuskopf (Titel/Marker/Grundzeile) – Table Stakes.** Eine Zeile oben mit Anzahl aktiv, wartend und Fehler. Alex sieht damit in einer Sekunde, ob etwas brennt. Das kostet wenig und ersetzt das Scannen der Karten.

**2. Gruppierung nur für `waiting_secondary`.** Wartende Jobs werden zu einer eingeklappten Karte mit Zähler und „aufklappen“. Aktive, Fehler und Auth-Fälle bleiben immer einzeln sichtbar. Das löst den Überlauf (4,5 sichtbare Karten bei 8 Jobs) ohne eigene virtuelle Liste, also ohne Komplexitätsgewinn-Ballast.

**3. Buttons und Kontrast (Blocker, nicht Kosmetik).** „Leeren“, „Jetzt hochladen“, „Pausieren“, „Upload wiederholen“ und „Task wiederholen“ sind in `superfood-light` weiß auf hellem Grund fast unsichtbar. Das heißt: Alex kann Aktionen nicht finden, also ist die Queue in diesem Theme praktisch nicht bedienbar. Das ist ein Bedienproblem, nicht nur ein Schönheitsfehler.

**4. Pipeline nur bei aktiven Jobs zeigen.** Bei wartenden und fertigen Jobs streichen. Gleichzeitig die hartcodierten dunklen Flächen auf Theme-Variablen umstellen, sonst bleibt der Fehler in hellen Themes bestehen. Der Skipped-Zustand braucht einen Text, nicht nur eine blasse Farbe.

**5. Aktiv vs. wartend nicht nur über Farbe.** In `amber-warmth` liegen aktiv und wartend farblich nah beieinander. Abhilfe: Textlabel oder Icon („läuft“/„wartet“), dicker aktiver Fortschrittsbalken, Animation nur bei aktiv. Farbe allein ist hier zu wenig.

**6. Clear-Button: Semantik.**
- Verhalten: Jetzt geklärt. Der Bestätigungsdialog nennt laufende und wartende Jobs als unberührt, entfernt werden nur `done`, `error` und `cancelled`. Das habe ich am Code bestätigt (`app.js:11274–11291`, `jobs.py:1691–1705`).
- Beschriftung: Weiter unklar. „Leeren“ sagt nicht, welche Jobs weg sind. Vorschlag: „Erledigte entfernen“.
- Offen: Fehler-Jobs gehören nach meiner Einschätzung nicht mit in „Leeren“, weil Alex sie zum Diagnostizieren braucht. Das ist eine Produktentscheidung (siehe unten).

**7. Abbruch und Fehler trennen.** Optional für den MVP. Abgebrochene Jobs sind Alex' eigene Handlung und deshalb weniger wichtig als Fehler. Eine eigene Kennzeichnung ist billig, aber kein Muss für den ersten Schnitt.

## Theme-Scope: meine Empfehlung

Nur der Warteschlangen-Bereich (Buttons, Karten, Pipeline, Statuskopf) wird in allen fünf Themes gegengeprüft, plus ein Sichtcheck im Forced-Colors-Modus, damit Buttons dort Rahmen oder Text behalten. Die gesamte App-Farbgebung anzufassen ist Ballast für diesen Auftrag. Neue Farbpaletten pro Theme sind ebenfalls Ballast: Es reicht, die bestehenden Variablen konsequent zu nutzen.

**Veto:** Kein Theme-Redesign, keine eigenen Paletten, keine Drag-&-Drop-Sortierung im MVP.

## Optionen für advocatus (anonymisiert)

- **Option A, kleinster Schnitt:** Statuskopf, Gruppierung wartender Jobs, Kontrast-Fix der Queue-Buttons, Clear-Label umbenennen. Keine Pipeline-Änderung, keine Formen-Differenzierung. Schnell und risikoarm, lässt `amber-warmth` teilweise unklar.
- **Option B, voller MVP:** Alles aus A, dazu Pipeline nur bei aktiven Jobs, Text-/Iconlabels für Status, Theme-Variablen in der Pipeline. Mehr Arbeit, aber Queue in allen Themes verlässlich lesbar.

Advocatus soll vor allem prüfen, ob Option A den Nutzen im Nachtfenster-Fall schon liefert oder ob die Farbprobleme B erzwingen.

## Offene Entscheidung für Alex

**Sollen Fehler-Jobs von „Erledigte entfernen“ erfasst werden?**
- Meine Empfehlung: Nein. Fehler bleiben, bis Alex sie einzeln quittiert oder entfernt. Das verhindert, dass Diagnoseinfos verloren gehen.
- Trade-off: Die Liste wächst bei vielen Fehlern. Das ist reversibel, weil man die Regel später ändern kann.

## Prüfhinweise für den Bauplan

- Die Breite der Sekundärleiste wird im Briefing mit 400px, im CSS (Zeile 2514) mit 450px angegeben. Bitte am Code klären, welcher Wert gilt. Das ändert die Empfehlung nicht, betrifft aber die Handtest-Erwartung.
- Vor dem Bau die Button-Kontraste im Forced-Colors-Modus prüfen.
- Handtest-Stolperstelle: Nach der Gruppierung muss der Zähler in der zugeklappten Karte klar sagen, dass Jobs darin stecken. Sonst wirkt es, als seien sie verschwunden.

## Kein zwingender Informationsbedarf

Das Faktenpaket reicht für die Empfehlung aus. Offen sind nur die Produktentscheidung zu Fehler-Jobs und der Breitenwert, beides klärt der Bauplan bzw. Alex.

<details>
<summary>Technische Details & Belege</summary>

- Geprüfte Fakten aus dem Faktenpaket (nicht neu ausgeforscht): `app.js:11274–11291` (Bestätigungsdialog), `queue_api.py:1046–1052` (POST `/api/queue/clear`), `jobs.py:18–26` (active/terminal/secondary-Statuslisten), `jobs.py:1691–1705` (Entfernen nur `done`/`error`/`cancelled`).
- Screenshots (im Worktree, PII-frei): `02-queue-superfood-light-ist.png`, `03-queue-amber-warmth-ist.png`, `04-queue-batch-waiting-ist.png` unter `docs/sessions/2027-01-02-warteschlange-ui-klarheit/screenshots/`. Nicht erneut geöffnet, Befunde stammen aus dem Faktenpaket.
- Keine Dateien geändert, keine weiteren Agenten aufgerufen, kein Repository-Crawl.

</details>
