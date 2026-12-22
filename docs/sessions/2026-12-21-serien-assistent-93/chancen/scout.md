<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d630525c7ffeCqcEOvvPVYfwnO | Rolle: scout | Session: ses_d6304b192ffe6JGzGuQ2LWWlse | Modell: opencode-go/minimax-m4 -->

Ich habe das Faktenpaket gelesen und keine weiteren Repository-Recherchen angestellt. Die folgenden Punkte sind beratend und keine Abnahme; sie stützen sich nur auf die im Paket genannten Fakten und die drei benannten Screenshots.

---

# 1. Stolpersteine für Alltag & Handtest

**a) 640px: sehr lange Scrollstrecke bis zum Weiter-Button.** Bei einer großen Karte pro Zeile und fixierter unterer Leiste muss Alex bei 4 Karten weit scrollen. Alltagsrelevant, weil auf dem Handy die Gefahr besteht, dass die unteren Karten gar nicht gesehen werden.
- *Prüfhinweis:* Gibt es einen sichtbaren Zähler „3 von 4 erledigt“? Der wäre wichtiger als eine schicke Leiste.

**b) `Serie erkannt… Staffel 2` — Vertrauen ohne Bestätigung.** Der Text signalisiert eine automatische Erkennung. Wenn Emby die Staffelnummer anders interpretiert (z. B. Staffel 0 für Specials, oder abweichende Schreibweise), merkt Alex das erst beim fertigen Lauf.
- *Prüfhinweis:* Ist die erkannte Staffelnummer ein editierbares Feld, oder nur Text? Bei reinem Text wäre das ein echter Alltags-Stolperstein.

**c) Bestandsserien-Schutz: „gezielte Änderungen“ braucht Vorschau der betroffenen Dateien.** „Boring trust vor wow UI“ und „klare Folgen vor riskanten Aktionen“ verlangen, dass Alex vor dem Schreiben sieht, *welche* bestehenden Dateien überschrieben werden und welche unangetastet bleiben.
- *Prüfhinweis:* Gibt es eine Liste „wird geändert / bleibt unverändert“ vor dem Start? Ohne sie ist der Schutz nur behauptet, nicht erlebbar.

**d) Episoden-Zuordnungstabelle: Erkennungsfehler sind teuer.** Wenn Emby die Folgennummer aus dem Dateinamen falsch liest, landen Bilder in der falschen Folge. Alex muss das im Emby-Frontend einzeln korrigieren — genau die Arbeit, die der Wizard sparen soll.
- *Prüfhinweis:* Sind nicht zugeordnete oder mehrdeutige Episoden sichtbar markiert (nicht nur farblich, gemäß Audit), und gibt es eine Korrekturmöglichkeit in der Tabelle?

**e) Handtest-Lücke: „Szenenwechsel“ und „Standard“.** Der Screenshot zeigt die Optionen, aber nicht was passiert, wenn Alex sie in falscher Reihenfolge oder doppelt benutzt. Ebenso: Was passiert, wenn ein Upload fehlschlägt (zu groß, falsches Format, Netzwerkabbruch)?
- *Prüfhinweis:* Bitte am Code prüfen, ob Fehlerzustände beim Upload einen sichtbaren, nicht-farblichen Status haben und ob ein fehlgeschlagener Upload den Schritt blockiert oder still übersprungen wird.

**f) Fehlende Thumbnails.** Laut Fakten werden fehlende Thumbnails automatisch aus Videos erzeugt. Ungeklärt für den Alltag: Wo landet das erzeugte Bild, wenn Alex danach *kein* eigenes Bild hochlädt — und ist die Qualität (Zeitstempel im Bild, schwarzes Frame bei dunklem Serienstart) für Alex akzeptabel?
- *Prüfhinweis:* Wird der automatisch erzeugte Frame Alex vor dem Schreiben gezeigt, oder ist das Bild beim ersten Emby-Blick eine Überraschung?

**g) Race mit Emby-Scan.** Wenn der Worker schreibt, während Emby parallel scannt, kann Emby halbfertige Zustände einlesen.
- *Prüfhinweis:* Gibt es eine Empfehlung/Warnung „Emby-Scan während des Laufs pausieren“ im Wizard? Wenn nicht, ist das ein Quick-Win-Kandidat (siehe unten).

---

# 2. Quick Wins (klein, hoher Hebel)

### QW 1 — Konsequenz-Vorschau vor dem Start: „Was wird geschrieben, was bleibt“

**Rolle:** Vertrauens-Element im letzten Schritt, passt direkt zu „klare Folgen vor riskanten Aktionen“ aus dem Audit-Dokument.

**Mehrwert:** Alex sieht eine kompakte Liste: *N neue Folgenbilder in Staffel 2, M bestehende unverändert, K werden überschrieben (nur mit aktiver „gezielte Änderung“).* Bei einer Bestandsserie mit 20 Folgen ist das der Unterschied zwischen „ich klicke auf Start und hoffe“ und „ich klicke auf Start und weiß Bescheid“.

**Aufwand:** Klein, wenn die Daten im Wizard schon vorliegen (Zuordnungstabelle + Bestandsschutz-Logik sind laut Paket vorhanden). Reine Anzeige, kein neuer Schreibpfad.

**Prüfhinweis:** Bitte am Code prüfen, ob der Wizard die betroffenen Zielpfade vor dem Worker-Start schon kennt. Falls der Worker die Pfade erst zur Laufzeit ermittelt, wäre die Vorschau ein größerer Eingriff — dann lieber als ROADMAP-Punkt.

### QW 2 — Fortschritts- und Ergebnis-Zusammenfassung nach dem Lauf

**Rolle:** Abschluss-Transparenz; heute endet der Wizard vermutlich mit „fertig“.

**Mehrwert:** Alex bekommt „12 geschrieben, 3 aus Video erzeugt, 1 übersprungen (Folge 5 nicht gefunden) — [Folge 5 jetzt zuordnen]“. Genau die eine übersprungene Folge ist der Alltagsschmerz: Emby verlangt Einzelbearbeitung, also muss Alex wissen, *welche* Folge betroffen ist.

**Aufwand:** Klein, wenn Worker-Ergebnisse bereits strukturiert zurückkommen. **Prüfhinweis:** Bitte prüfen, ob die Worker-Rückgabe pro Episode unterscheidet (geschrieben / erzeugt / übersprungen / fehlgeschlagen). Falls nicht, ist das der eigentliche Aufwand — und dann ein Kandidat für die ROADMAP statt eines Quick Wins.

### QW 3 — Emby-Scan-Hinweis an der richtigen Stelle

**Rolle:** Einzeiliger Hinweis im Startschritt: „Während des Laufs keinen Emby-Scan starten — sonst liest Emby halbfertige Staffeln ein.“

**Mehrwert:** Verhindert einen Fehler, der schwer zu diagnostizieren ist (Emby zeigt falsche/fehlende Bilder, Ursache nicht offensichtlich). Kostet eine Zeile Text.

**Aufwand:** Sehr klein. **Voraussetzung:** Ich weiß nicht, ob der Worker atomar schreibt (erst Temp-Datei, dann Rename) — falls ja, ist der Hinweis weniger wichtig, aber trotzdem nicht falsch. Bitte am Code prüfen.

---

# 3. Spätere Ausbaustufen (ROADMAP)

### R1 — „Staffel nachziehen“ als Ein-Klick-Wiederholung

**Idee:** Alex hat bei einer bestehenden Serie eine neue Staffel. Statt durch alle 5 Schritte zu gehen: Serie wählen → Wizard erkennt „Staffel 3 neu, 10 Folgen“ → nur Schritt 4 (Bilder) → Start.

**Mehrwert:** Das ist laut Faktenpaket der *regelmäßige* Fall (weitere Staffeln bestehender Serien), nicht der Erstfall. Der aktuelle Flow ist auf den Erstfall optimiert.

**Abgrenzung:** Der „Staffel-2+-Schnellweg“ existiert bereits. Die Ausbaustufe wäre nicht „Schnellweg“, sondern „Wiederaufnahme mit gespeicherten Entscheidungen“ (Standardbild, Szenenwechsel-Einstellungen, Bildgröße aus dem letzten Lauf). **Prüfhinweis:** Speichert der Wizard irgendetwas pro Serie? Wenn nicht, wäre das genau der fehlende Baustein.

**Bibliothek-Alternative:** Keine nötig — das ist Persistenz im eigenen Datenmodell (`data/settings.json`-nah), kein Third-party-Problem.

### R2 — Vorher/Nachher-Vergleich im Emby-Stil

**Idee:** Vor dem Schreiben zeigt der Wizard die Karten so, wie Emby sie später zeigt (16:9-Kachel, Serienname, Folgentitel) — nicht als nacktes Bildraster.

**Mehrwert:** Alex erkennt „dieses Bild ist zu dunkel / zu unruhig / zeigt die falsche Szene“ *vor* dem Schreiben statt nach dem Emby-Scan. Senkt die Zahl der nachträglichen Einzelkorrekturen, die laut Paket das eigentliche Problem sind.

**Abgrenzung:** Der separate Bestands-Folgenbilder-Editor (#123) deckt den *vorhandenen Bestand* ab. Diese Stufe wäre die Vorschau im *Wizard* — Überschneidung möglich, also mit #123 zusammen planen, nicht doppelt bauen.

**Bibliothek-Alternative:** Für 16:9-Kacheln mit Überlagerungstext reicht Vanilla-JS/CSS (das Projekt nutzt bereits Vanilla-JS). Für echte Bildbearbeitung (Zuschnitt, Helligkeit) wäre eine etablierte Bibliothek statt Eigenbau sinnvoll — aber das ist ein anderes Feature und gehört in die Prüfung, bevor es in die Roadmap geht.

### R3 — Radikale Abkürzung: gar kein Wizard-Lauf, sondern ein „Emby meldet, Wizard schlägt vor“-Pfad

**Idee (unerwartet):** Statt dass Alex den Wizard startet, erkennt das System neue Staffeln selbst (Emby-API: Serie hat Staffel X ohne Folgenbilder) und legt einen Vorschlag in eine Warteschlange. Alex bestätigt nur noch: „Ja, Standardbilder für Staffel 3“.

**Mehrwert:** Der Alltagsfall „neue Staffel ist da, ich muss dran denken“ verschwindet. Aus 5 Schritten wird 1 Bestätigung.

**Risiko / Voraussetzungen:**
- Erfordert lesenden Zugriff auf die Emby-API (Token, Scope, Rate-Limit) — **ich kenne die im Projekt genutzten Emby-API-Scopes nicht und rate nicht.**
- Erfordert einen Hintergrund-Job (Scheduler) im Container — bisher läuft der Worker offenbar nur auf Zuruf.
- Vertrauensfrage: Ein System, das selbst Vorschläge macht, muss sehr gut erklären, *warum* es etwas vorschlägt, sonst wird es ignoriert oder gefürchtet.

**Bibliothek-Alternative:** Für die Planung im Container ist ein etablierter Scheduler (z. B. APScheduler für Python/Flask — Lizenz und Version bitte prüfen, bevor es in die Roadmap geht) günstiger als ein eigener Cron-Thread. Für den Emby-Zugriff gibt es etablierte Python-Clients; **welche davon lizenz-sauber und im Projekt-Ökosystem sinnvoll sind, habe ich nicht geprüft — das ist offener Informationsbedarf, kein Vorschlag.**

**Empfehlung:** Als *späte* Stufe nach R1. Wenn R1 (gespeicherte Entscheidungen pro Serie) steht, ist R3 nur noch ein Trigger davor — genau deshalb zuerst R1.

---

# Offene Fragen & Prüfhinweise für den Bauplan

Alle Punkte sind für den Host-Agenten zum Prüfen am Code gedacht, nicht von mir geraten:

1. Ist die erkannte Staffelnummer in Schritt 3 ein editierbares Feld oder reiner Text?
2. Kennt der Wizard die Zielpfade vor dem Worker-Start (Voraussetzung für QW 1)?
3. Unterscheidet die Worker-Rückgabe pro Episode zwischen geschrieben / aus Video erzeugt / übersprungen / fehlgeschlagen (Voraussetzung für QW 2)?
4. Schreibt der Worker atomar (Temp + Rename) — relevant für QW 3 und die Emby-Scan-Frage?
5. Werden automatisch erzeugte Thumbnails Alex vor dem Schreiben gezeigt?
6. Haben Upload-Fehler einen sichtbaren, nicht-nur-farblichen Status, und blockieren sie den Schritt?
7. Speichert der Wizard bereits etwas pro Serie (Voraussetzung für R1)?
8. Überschneidet sich die Vorschau-Idee aus R2 mit dem geplanten Bestands-Editor #123?
9. **Roadmap-Abgrenzung:** #41 (Umbenennen bestehender Serienordner) und #42 (absolute Nummerierung) berühren beide die Episoden-Zuordnung. Ich sehe *keine* belastbare Mehrwertverbindung, die eine Doppelung rechtfertigt — die Zuordnungstabelle ist laut Paket bereits umgesetzt. **Empfehlung: nicht zusammenfassen, nur bei einem konkreten Alltagsproblem neu bewerten.** Falls Alex beim Umbenennen (#41) regelmäßig die Zuordnung neu machen muss, wäre das der einzige Grund für eine Verbindung — dafür fehlt mir ein Beleg.

---

# Offener Informationsbedarf

- `[scout] benötigt:` Die im Projekt tatsächlich genutzten **Emby-API-Endpunkte, Scopes und das Rate-Limit-Verhalten** — ohne das ist R3 nicht belastbar bewertbar (nicht aus dem Gedächtnis ergänzen).
- `[scout] benötigt:` Ein Screenshot des **Schritt-5-/Start-Zustands** (Desktop + 640px) — ich habe nur Schritt 3 und 4 gesehen. QW 1 und QW 3 setzen dort an; ohne die Ansicht kann ich nicht sagen, ob dort überhaupt Platz für eine Konsequenz-Vorschau ist.
- `[scout] benötigt:` Ein Screenshot eines **Fehlerzustands** (Upload fehlgeschlagen oder nicht zugeordnete Episode) — der ist im Paket nicht enthalten und bestimmt, wie dringend QW 2 wirklich ist.
- `[scout] benötigt:` Lizenz- und Versionsstand von APScheduler bzw. eines Emby-Python-Clients, **falls** R3 weiterverfolgt wird (Klasse-B-Entscheidung, nicht hier).
- `[scout] benötigt:` Klärung, ob der Worker im Container einen Scheduler-Kontext hat oder ausschließlich auf Zuruf läuft.

**Gesamteinschätzung:** Der Flow ist laut End-HEAD-Review sauber. Die größten Alltagsrisiken sehe ich nicht in der Bedienung, sondern in **Unsichtbarkeit**: was genau überschrieben wird, welche Folge übersprungen wurde, und was Emby während des Laufs tut. Die drei Quick Wins adressieren genau das und sind klein, wenn die genannten Voraussetzungen im Code schon vorliegen — das ist die erste Prüfaufgabe.
