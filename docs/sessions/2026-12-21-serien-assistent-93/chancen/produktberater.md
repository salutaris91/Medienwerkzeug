<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d630525c7ffeCqcEOvvPVYfwnO | Rolle: produktberater | Session: ses_d6304b188ffebnOcgkysfM3BCe | Modell: opencode-go/claude-haiku-5-5 -->

**Kurzfassung:** Die Kette 1 wirkt im Desktop-Screenshot (1440px) aufgeräumt: Der Status „Bereits auf NAS“ und die Zuordnungstabelle sind klar lesbar, und der Bestandsserien-Schnellweg ist sichtbar. Offen bleiben drei Punkte, die ich nicht aus den Bildern beantworten kann: Was „Alle Video-Szenen wechseln“ mit bereits auf dem NAS liegenden Bildern macht, ob die Platzhalter-Beschriftung „S02E01“ auf allen vier Karten ein echter Fehler oder nur Testdaten ist, und ob die 640px-Ansicht für dich überhaupt relevant ist. Die Scroll-Last bei langen Staffeln ist im Schmalformat real. Ich habe keine Dateien geändert und nichts gebaut.

**(1) Echte Stolpersteine für Handtest und NAS-Alltag**

- **Bestandsschutz unklar (wichtigster Punkt):** „Alle Video-Szenen wechseln“ und „Andere Szene“ können bereits vorhandene NAS-Bilder überschreiben. Das ist eine Datenfrage und gehört dir: Soll ein Klick nur neu erzeugte Bilder ändern, oder auch bestehende? Bis du entschieden hast, würde ich den Handtest nur mit Testserie fahren.
- **Platzhalter-Beschriftung:** Alle vier Karten zeigen „S02E01 · Bereits auf NAS“, obwohl es S02E01 bis S02E04 sind. Wenn das im echten Lauf so ist, verliert man das Vertrauen in die Zuordnung. Bitte prüfen, ob es nur Testbilder sind.
- **Schrittanzeige im 640px-Screenshot:** Schritt 4 ist nicht als aktiv markiert, Schritt 3 hat noch blaue Farbe. Wer dort landet, weiß nicht sicher, wo er ist. Frage: Ist das ein Zwischenzustand beim Screenshot oder ein echter Befund?
- **Scroll-Last:** Die Karten sind im Schmalformat groß und gestapelt, der untere Zurück/Weiter-Bereich bleibt stehen. Bei Staffeln mit 10+ Folgen bedeutet das viel Scrollen. Nur relevant, wenn du die Oberfläche auch am Handy oder schmalen Fenster nutzt.
- **Unklare Begriffe:** „Andere Szene“ und „Standard“ erklären sich nicht von selbst. Für dich als Einzelbetreiber ist unklar, was danach auf dem NAS steht.
- **Zuordnungsstatus:** In Schritt 3 sehe ich nur das Badge „Zugeordnet“. Die Erklärung ist laut Faktenpaket vorhanden, aber im Screenshot eingeklappt oder nicht sichtbar. Ob sie beim Handtest auffällt, ist offen.

**(2) Maximal 3 schnelle Verbesserungen mit Nutzen**

1. **Button-Beschriftung klarer:** „Andere Szene“ → z. B. „Anderes Vorschaubild wählen“, „Standard“ → z. B. „Automatisches Bild verwenden“. Nutzen: Du weißt vor dem Klick, was passiert. Aufwand gering. Die genauen Formulierungen sind deine Entscheidung.
2. **Bestätigung vor Überschreiben:** Bevor ein Klick bestehende NAS-Bilder ersetzt, eine kurze Liste „wird geändert / bleibt unverändert“. Nutzen: Schutz vor Fehlklicks bei deinen echten Serien. Aufwand klein, weil nur eine Anzeige vor dem Schreiben.
3. **Schmalformat entschärfen:** Entweder Karten in 2 Spalten oder kompakte Zeilen mit kleinem Vorschaubild. Nutzen: deutlich weniger Scrollen bei langen Staffeln. Nur sinnvoll, wenn Schmalformat für dich zählt (Frage an dich).

**(3) Maximal 3 ROADMAP-Kandidaten** (Abgleich mit #123, Kette 2, #41, #42 gemacht; keine Überschneidung erkannt)

- **Vorschau vor dem Schreiben (Trockenlauf):** Vor dem Schreiben auf das NAS eine Liste aller Änderungen zeigen. Abgrenzung: Das betrifft nur den Assistenten, nicht den nachträglichen Editor aus #123. Ballast-Risiko: Keine Rückgängig-Funktion mit Backups, das wäre zu viel für den Einzelbetrieb.
- **Emby-Aktualisierung nach dem Schreiben:** Ein Hinweis oder Auslöser, damit Emby die neuen Staffeln und Bilder sicher anzeigt. Offen: Ob Emby das bei euch automatisch macht, weiß ich nicht. Bitte prüfen, bevor das Kandidat wird.
- **Wiederkehrender Staffel-Schnellweg:** Für deine Hauptnutzung (regelmäßige Staffeln bestehender Serien): Einstellungen wie Bildstil oder Artwork-Auswahl einer Staffel für die nächste übernehmen. Abgrenzung zu #42 (Nummerierung): Hier geht es um Vorlagen, nicht um Nummern.

**Offene Fragen & Prüfhinweise für den Bauplan**

- Bauplan beachten: Bestehende NAS-Bilder dürfen nur nach deiner ausdrücklichen Entscheidung geändert werden.
- Platzhalter-Text auf den Karten prüfen, bevor der Handtest als Abnahme gilt.
- Schrittanzeige bei schmaler Breite prüfen.
- Erklärung des Zuordnungsstatus in Schritt 3 sichtbar machen oder bewusst einklappen.
- Keine Dritt-Bibliotheken für die Verbesserungen vorgeschlagen; alle Vorschläge sind mit vorhandenen Mitteln umsetzbar.

**Offener Informationsbedarf**

- [produktberater] benötigt: Entscheidung, ob „Alle Video-Szenen wechseln“ bestehende NAS-Bilder überschreiben darf.
- [produktberater] benötigt: Bestätigung, ob der Platzhalter „S02E01“ Testdaten sind.
- [produktberater] benötigt: Ob du die Oberfläche auch am Handy oder schmalen Fenster nutzt.
- [produktberater] benötigt: Ob Emby nach Schreibvorgängen automatisch aktualisiert.

---

**Technische Details & Belege**

- Gesehen: `neu-series-wizard-step3-1440px.png` (Schritt 3 mit Staffel-Banner, 4 Zeilen „Zugeordnet“), `neu-series-wizard-step4-grid-1440px.png` (4 Karten, „Bereits auf NAS“, Actions), `neu-series-wizard-step4-grid-640px.png` (gestapelte Karten, Stepper ohne aktive Markierung bei Schritt 4, fixierter Footer).
- Nicht geprüft: Verhalten der Buttons im Code, tatsächliche Datenwirkung, Emby-Verhalten, Testabdeckung. Keine technische Abnahme.
- Keine Dritt-Referenzen, Lizenzen oder Assets vorgeschlagen.
- Designprinzip laut Faktenpaket: „Boring trust vor wow UI“ (`docs/frontend-trust-redesign-audit.md`). `docs/designsprache.md` und `docs/ABLAUFPLAN.md` fehlen, daher keine Abgleichung dagegen.
