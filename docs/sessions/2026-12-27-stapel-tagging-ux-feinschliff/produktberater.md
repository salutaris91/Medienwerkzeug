<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d49bae4f4ffenUurjBh643RDtw | Rolle: produktberater | Session: ses_d49ba6520ffexcsAmKKUEfKMrP | Modell: opencode-go/claude-haiku-5-5 -->

## Kurzfassung

Die Kernthese: **Filter verändern die Sicht, die Auswahl ist eine bewusste Absicht.** Wer Filter umstellt und dann „Anwenden“ drückt, soll nicht unbemerkt Titel taggen, die er gar nicht mehr sieht. Der Schutz sollte also über sichtbare Zahlen und einen ungültig werdenden Vorschau-Stand laufen, nicht über stilles Verwerfen oder stilles Mitnehmen. Die Auswahl bleibt bei Filterwechseln erhalten, versteckte Treffer werden aber laut gezählt. Der Hauptknopf nennt die Anzahl konkret („4 Titel jetzt taggen“). Das ist die wichtigste Stellschraube gegen Fehlbedienung. Die Wizard-Idee ist sinnvoll, sollte aber als lineare Schritte im bestehenden Modal umgesetzt werden, nicht als echter Mehrseiten-Assistent.

## Empfehlungen pro Frage

**(1) Auswahl bei Filter- und Suchwechseln**

- **Empfehlung:** Filter (Status, Typ, FSK, Genres, Kinder-Preset, Reset) ändern nur die Sichtbarkeit. Gewählte Titel bleiben gewählt, auch wenn sie gerade ausgeblendet sind. Die Anzeige nennt das ausdrücklich: „12 gewählt, davon 3 ausgeblendet“, mit den Knöpfen „Nur sichtbare behalten“ und „Ausgeblendete anzeigen“.
- **Suche:** Gleiche Regel, aber die Suche ist eine bewusste Eingabe des Nutzers. Hier reicht der Zähler, ein Warnblock ist eher störend.
- **Vorschau-Bindung (wichtigster Punkt):** Jede Änderung an der Auswahl macht die aktuelle Vorschau ungültig. Der Hauptknopf wird deaktiviert, bis neu berechnet wurde, mit dem Hinweis „Auswahl geändert – Vorschau neu berechnen“. Damit wird nur getaggt, was in der Vorschau tatsächlich stand.
- **Alle sichtbaren wählen / abwählen:** Der Button nennt die Zahl („Alle 47 sichtbaren wählen“). Die Auswahl gilt über alle Pager-Seiten, nicht nur für die aktuelle Seite. Pager-Wechsel verliert keine Auswahl.
- **Warum nicht automatisch verwerfen?** Dann verliert man bei jedem Filterklick Arbeit. Warum nicht automatisch erweitern? Dann taggt man Dinge, die man nicht gesehen hat.

**(2) Mini-Wizard**

- **Empfehlung:** Linke Spalte in zwei nummerierten Blöcken: 1. Medien/Scope, 2. Tag (bzw. Familien-Check-Ausnahme). Darunter der Knopf „Vorschau berechnen“, direkt nach Schritt 2. Rechts zeigt der Leerzustand die Schritte 1-2-3 als Erklärung. Der Footer behält „Anwenden“ und „Schließen“.
- **Hauptknopf:** Vor gültiger Vorschau deaktiviert, neutral grau, ohne Gradient oder Glow (laut Marktdossier). Darunter ein Grundsatz-Satz, warum er deaktiviert ist. Nach der Vorschau: „X Titel jetzt taggen“. Bei 0 Titeln bleibt er deaktiviert.
- **Familien-Check:** Schritt 2 wechselt den Inhalt. Die Tag-Auswahl verschwindet mit einem Satz, warum (z. B. „Für Familien-Check gilt die Kinder-Regel, kein eigener Tag“). Achtung: Die aktuelle Initialisierung überschreibt eine vorhandene Tag-Auswahl. Das muss sichtbar bleiben, sonst verliert man beim Umschalten stillschweigend die Eingabe.
- **Warum nicht als echter Wizard?** Ein Mehrseiten-Wizard wäre für einen Dialog mit vier Eingabestellen zu viel Ballast. Lineare Nummerierung erfüllt den Zweck.

**(3) Zähler, Hinweis, Favoriten-Tags**

- **Zähler:** Die vier Badges im Leerzustand durch eine Statuszeile ersetzen, z. B. „Gewählt: 12 · Ausgeblendet: 3 · Vorschau: gültig/veraltet“. Mehr Zahlen erzeugen eher Unsicherheit als Information.
- **Additiv-/NFO-Hinweis:** Die Kernaussage als eine Zeile sichtbar lassen („Bestehende Tags bleiben erhalten“), die Erläuterungen in ein natives `<details>` legen. Wichtig: Die Kernaussage darf nicht verschwinden, weil sie die Folge des Anwendens erklärt.
- **Favoriten-Tags-Umbenennung:** Ich empfehle **appweit**. Schnell-Tags werden heute an vier Stellen verwendet (Tag-Dialog, Management, Einstellungen, Stapel-Dialog). Eine lokale Umbenennung erzeugt einen Begriffsbruch, den Nutzer als Fehler wahrnehmen. Die Umbenennung ist textlich leicht und gut reversibel.
- **Prominenz im Stapel-Dialog:** Favoriten-Tags als Chip-Reihe oberhalb des freien Tag-Feldes, nicht größer als der Scope-Block. Sonst lenken sie von der Medienauswahl ab, die am häufigsten Fehler auslöst.

**(4) Spätere Ergänzen/Entfernen-Option**

Nur einen Platzhalter im Layout freihalten: Schritt 2 als Container, in dem später eine Modus-Zeile („Hinzufügen / Entfernen“) ergänzt werden kann. Nicht konzipieren, nur nicht verbauen.

## Stolperfallen und Trade-offs

- **Suche + Filter gleichzeitig:** Wer beides kombiniert, sieht weniger Titel als gedacht. Die Statuszeile muss die Gesamtzahl der Auswahl zeigen, nicht nur die sichtbare.
- **Vorschau-Invalidierung nervt**, wenn man viel umschaltet. Dafür ist der Hinweis „Vorschau neu berechnen“ direkt am Knopf wichtig, nicht nur im Footer.
- **Null-Auswahl-Zustand:** Ein deaktivierter Knopf ohne Erklärung wirkt kaputt. Immer den Grund nennen.
- **Pager vs. „alle sichtbaren“:** Ohne klare Zahl im Button weiß man nicht, ob „alle“ nur die aktuelle Seite meint.
- **Trade-off Auswahl erhalten:** Das Risiko ist, dass man vergessene Titel mitnimmt. Die Gegenmaßnahme (sichtbare Ausgeblendet-Zahl plus Vorschau-Bindung) ist aber stärker als die Alternative, Arbeit wegzuwerfen.

## Offene Fragen & Prüfhinweise für den Bauplan

- Bitte am Code prüfen, ob die Auswahl (`selIds`) bei `renderView()` und Pager-Wechsel erhalten bleibt, und ob Filteränderungen heute die Vorschau implizit zurücksetzen.
- Bitte prüfen, ob „sichtbar“ im Code global (alle Seiten) oder seitenbezogen gemeint ist.
- Beim Familien-Check darauf achten, dass die Initialisierung der Auswahl nicht vor der Bestätigung durch den Nutzer passiert.
- Beim Bauplan darauf achten, dass die Vorschau-Ungültigkeit an *jeder* Auswahlstelle greift (Checkbox, Alle-Buttons, Filter, Pager), nicht nur an einer.
- Die Umbenennung ist Textarbeit, aber sie berührt mehrere Stellen. Vor dem Umbau eine vollständige Liste der Vorkommen erstellen, nicht raten.

## Offener Informationsbedarf

- [produktberater] benötigt: Ein Screenshot des aktuellen Stapel-Modals (linke Spalte, Vorschau-Bereich, Footer). Ohne ihn kann ich die Platzierung von „Vorschau berechnen“ nur als Vorschlag formulieren, nicht als Entscheidung.
- [produktberater] benötigt: Was genau mit „Favoriten-Tags“ gemeint ist. Ist das der neue Name für die heutigen Schnell-Tags, oder ein zusätzlicher Begriff? Davon hängt die Umbenennungsempfehlung ab.
- [produktberater] benötigt: Typische Batch-Größe (wie viele Titel auf einmal getaggt werden). Bei 10 Titeln ist die Pager-Frage zweitrangig, bei 500 ist sie zentral.
- [produktberater] benötigt: Deine Entscheidung zur Auswahl-Policy (Empfehlung: erhalten, sichtbar gezählt, Vorschau invalidieren). Das ist eine Produktentscheidung; ich empfehle, aber entscheide nicht.
- `docs/designsprache.md` und `docs/ABLAUFPLAN.md` fehlen. Die Gestaltungsregeln für Hauptknöpfe und Hinweisfarben kann ich daher nur aus dem Marktdossier ableiten, nicht aus eurer eigenen Sprache.

## Dissens

Kein echter Dissens. Eine mögliche Gegenposition wäre „Filter setzen Auswahl zurück“ (einfacher, konsistenter). Dagegen spricht, dass Nutzer dann Arbeit verlieren. Diese Entscheidung liegt bei dir.

## Lizenz- und Referenzhinweise

- Es wird keine Third-Party-Bibliothek vorgeschlagen. Native `<details>` und das bestehende Markup reichen.
- Mobbin war nicht verfügbar. Die Marktaussagen stammen aus dem Dossier und sind nicht unabhängig gegengeprüft.
- Keine App-Screenshots verfügbar; alle Aussagen zur aktuellen Oberfläche beruhen auf der Beschreibung im Faktenpaket.

---

**Technische Details & Belege**

Quelle: Faktenpaket und Marktdossier `docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/marktrecherche.md`. Keine eigene Repo-Suche, kein Code gelesen, keine Pfad- oder Testzuschnitte vorgeschlagen. Die Prüfhinweise oben sind Merkposten für die spätere Planung, keine Diagnose.

## Kurzfassung

Ich korrigiere meinen ersten Vorschlag: **Checkbox- und Filterklicks invalidieren die Vorschau nicht.** Nur Änderungen an Medien-Scope oder Tag brauchen eine neue Berechnung. Das Hauptrisiko ist jetzt die Frage, *welche Titel beim Anwenden tatsächlich rausgehen*. Dafür braucht es ein Apply-Label, das die gesendete Menge exakt nennt: „Jetzt taggen: 17 Titel in Block 1 (9 davon ausgeblendet)“. Außerdem verwirft der Seitenwechsel ungespeicherte Handauswahl still. Das sollte vor dem Wechsel sichtbar abgefangen werden. `only_missing` ist ein sinnvoller Folge-Quick-Win, kein Muss für den UX-Feinschliff.

## (1) Kernempfehlung je Frage

- **Auswahlmodus:** Die Auto-Vorauswahl bei FSK, Genre, Kinder-Preset, Typ, Status und Reset ist ok, solange sie sichtbar bleibt. Die Statuszeile zeigt „Auto-Auswahl aktiv“ bzw. „Manuell“. Der erste Einzelklick schaltet auf Manuell, und das wird ausdrücklich angezeigt. Die Suche ändert die Auswahl nie.
- **Sichtbar vs. gesamt im aktuellen Block:** Eine feste Zeile über der Liste: „Block 1 von 2 · 24 sichtbar · 17 gewählt, davon 9 ausgeblendet“. Die Zahlen müssen sich immer auf denselben Block beziehen.
- **Apply-Label (Alex' höchstes Anliegen):** Der Knopf nennt genau das, was gesendet wird: „Block 1 jetzt taggen (17 Titel)“. Der Zusatz „davon 9 ausgeblendet“ bleibt daneben sichtbar. Ein Knopf ohne Blocknamen ist unehrlich, weil Apply nur die übergebenen IDs (max. 200) verarbeitet.
- **Ausgeblendete Auswahl:** Die Gelbe Warnung bleibt, wird aber mit der Aktion „Nur sichtbare behalten“ kombiniert. Empfehlung: Ausgeblendete IDs werden beim Anwenden mitgetaggt, weil du sie bewusst gewählt hast. Der Label-Zusatz macht das sichtbar. Gegenposition siehe (7).
- **Checkboxen:** Sie ändern nur IDs und Zähler lokal und sofort. Kein Serveraufruf, keine Invalidierung.
- **Pagerwechsel:** Er leert die Auswahl und wählt die `will_add` des neuen Blocks vor. Eine ungesicherte manuelle Auswahl geht dabei verloren. Empfehlung: Bei Manuell mit Auswahl und ohne vorheriges Anwenden erscheint eine Rückfrage („Block 1 hat 17 Handauswahlen, die beim Wechsel verloren gehen. Erst taggen?“). Ohne Handauswahl gibt es keine Rückfrage.

## (2) `only_missing`: jetzt oder Folge-Quick-Win?

**Empfehlung: Folge-Quick-Win.**

- **Warum nicht jetzt:** Der Frontend-Filter kann das Problem nicht lösen, weil nachrückende Titel im 200er-Block fehlen. Die Lösung braucht eine additive Backend-Option (Default aus). Das ist ein Eingriff in Vorschau-Semantik und Serverlogik, also eigener Klasse-B-Schritt mit Review.
- **Risiko:** Klein, weil der Schalter standardmäßig aus ist. Der Aufwand ist klein bis mittel, inkl. Test.
- **Interim (ehrlich):** Im UX-Feinschliff zeigt die Zeile bereits getaggte Titel nicht als Auswahl-Ziel. Der Zusatz „Bereits getaggte Titel sind in dieser Vorschau enthalten“ bleibt sichtbar, bis `only_missing` existiert.
- **Trade-off:** Jetzt mitnehmen würde den Feinschliff verzögern. Später wirkt der Block „ungenau“, bis der Schalter da ist.

## (3) Pagination und Apply-Erklärung

- **Inkonsistenz beheben (Screenshot 02):** Die Anzeige „1–24 von 280“ widerspricht dem Limit-Banner „1–200 von 280“. Empfehlung: eine einzige Lesart mit drei Ebenen: Gesamt 280 → Block 1 von 2 (200) → Seite 1–24 (sichtbar nach Filter).
- **Reihenfolge:** Pro Block anwenden, dann weiter. Pagerwechsel nach Apply ist unproblematisch. Anwenden für Block 1, dann Block 2.
- **Footer:** Vorschau-Knopf und Apply-Knopf sind für die Erklärung gleichrangig. Apply ist deaktiviert, bis eine gültige Vorschau und mindestens ein gewählter Titel vorliegen (Screenshot 01 zeigt das Gegenteil: leuchtend trotz disabled).

## (4) Favoriten-Tags: Naming-Präsenz

- **Name:** „Favoriten-Tags“ überall, wo heute „Schnell-Tags“ steht: Tag-Dialog, Management, Einstellungen, Stapel-Dialog. Nur der sichtbare Text ändert sich. Der interne Feldname `quick_tags` bleibt.
- **Prominenz im Stapel-Dialog:** Eine kleine Chip-Reihe in Schritt 2, oberhalb des freien Tag-Feldes und nicht größer als der Scope-Block. Sie darf nicht von der Medienauswahl ablenken.
- **Trade-off:** Die Umbenennung ist textlich einfach, aber an mehreren Stellen. Die vollständige Trefferliste muss vor dem Umbau erstellt werden.

## (5) Spätere Ergänzen/Entfernen-Option

Schritt 2 als Container mit reserviertem Platz für eine spätere Modus-Zeile („Hinzufügen / Entfernen“) halten, ohne sie heute zu bauen.

## (6) Risiken und prüfbare Code-Watchouts

- **Apply trotz disabled leuchtend:** Muss als echter disabled-Zustand neutral grau sein, ohne Gradient oder Glow.
- **Invalidierung:** Nur Scope- und Tag-Änderungen dürfen die Vorschau ungültig machen. Bitte am Code prüfen, dass Checkbox-, Filter- und Such-Klicks sie nicht berühren.
- **Payload-Grenze:** Apply darf nie mehr als 200 IDs senden. Bitte prüfen, dass die Auswahl pro Block gebunden ist und nicht blockübergreifend wächst.
- **Pagerwechsel:** Bitte prüfen, dass Auswahl und Vorschau-Zustand beim Wechsel konsistent zurückgesetzt werden und die Rückfrage vor dem Verlust greift.
- **Familien-Check:** Die Initialisierung überschreibt eine vorhandene Tag-Auswahl. Das muss geprüft und sichtbar gemacht werden.
- **Auto-Vorauswahl:** Sie darf eine bestehende manuelle Auswahl nie überschreiben. Der Modus-Wechsel muss zuverlässig greifen.
- **Zahlenquellen:** Die Zähler (280/200/24) werden an mehreren Stellen berechnet. Bitte prüfen, woher jede Zahl kommt.
- **Idempotenz:** Bitte am Code prüfen, ob Apply auf bereits getaggte Titel unschädlich ist. Davon hängt ab, ob `only_missing` nur Komfort oder Korrektheit ist.

## (7) Dissens

**Entscheidung bei dir:** Sollen ausgeblendete, gewählte Titel beim Anwenden mitgetaggt werden?

- *Meine Empfehlung:* Ja, mit ehrlichem Label. Das folgt deiner Vorgabe, dass die Auswahl über Filter geschützt bleibt.
- *Gegenposition:* Nur sichtbare Titel werden angewendet, ausgeblendete bleiben als Auswahl erhalten, aber ungetaggt. Das ist sicherer bei versehentlicher Auswahl, verlangt aber eine zweite Aktion und erzeugt Verwirrung über „gewählt“ vs. „getaggt“.
- *Trade-off:* Die erste Option ist schneller, die zweite konservativer. Ohne eine klare Antwort von dir würde ich nichts davon fest verdrahten.

---

**Technische Details & Belege**

Grundlage: Aufruf-1-Dossier, Ihre verbindlichen Fakten und die vier synthetischen Screenshots (`01`–`04`). Keine Repo-Suche, kein Code gelesen, keine Pfade oder Testzuschnitte vorgeschlagen. Die Watchouts in (6) sind Prüfhinweise für die spätere Planung, keine Diagnose. Korrektur gegenüber Aufruf 1: Die Aussage „jede Auswahländerung invalidiert die Vorschau“ war falsch und ist durch die Trennung lokal (Auswahl) vs. Server (Scope/Tag) ersetzt.
