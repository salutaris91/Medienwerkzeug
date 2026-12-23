<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d66a2e01cffefQiW4fXnzCJ7wC | Rolle: produktberater | Session: ses_d66a26214ffe5BaSJN0sNMDmI1 | Modell: opencode-go/claude-haiku-5-5 -->

## Kurzfassung für Alex

Mein Vorschlag: **5 logische Schritte, aber der Schnellweg für bekannte Serien überspringt die Serien-Stufe, sobald nichts zu klären ist.** Der Serienweg sollte nicht in einem Zug den Altpfad ersetzen. Zuerst kommt Parität, danach der Rückbau. Die größte Gefahr ist nicht die Schrittzahl, sondern dass eine erratene Staffel oder ein fremdes Artwork still übernommen wird. Das widerspricht „Konflikte nie still überschreiben“ und würde dir im Alltag genau die Vertrauensprobleme bringen, die du vermeiden willst.

Offen bleibt vor allem: Wie oft kommen Staffel 2+ gegenüber neuen Serien vor? Davon hängt ab, wie stark der Schnellweg priorisiert werden soll (siehe Informationsbedarf).

## 1. 4 vs. 5 Schritte

- **Empfehlung: 5 Schritte** nach dem Muster Quelle → Serie & Staffel → Episoden → Artwork → Übersicht/Start. Die Episodenzuordnung ist der eigentliche Serien-Kern und braucht eine eigene, breite Ansicht. Sie in Schritt 2 hineinzupressen, würde die Film-Logik (Metadaten-Formular) überladen.
- **Alternative (Dissens):** 4 Schritte, bei denen Serie/Staffel und Episoden in einer Sonarr-artigen Tabelle zusammenfallen. Weniger Klicks, aber eine dichte Ansicht, die bei Doku-Serien mit vielen Folgen schnell unübersichtlich wird. Ich halte das für riskanter.
- **Staffel-2+-Schnellweg:** Bekannte Serie plus erratene Staffel → direkt zu Episoden, mit einem sichtbaren Banner („Serie erkannt: X · Staffel 2 erraten · [ändern]“). Der Schritt wird nur angezeigt, wenn es Konflikte oder Abweichungen gibt (Staffeljahr, NAS-Namen, fehlende tvshow.nfo). Ein Klick reicht zur Bestätigung.
- **Versteckte Pflichtarbeit vermeiden:** Der Schnellweg darf die erratene Staffel nicht stillschweigend übernehmen. Das Banner ist Pflicht, nicht optional.

## 2. Mindestumfang und Tag-2-Wartung

- **Mindestumfang:** Quelle, Serie & Staffel, Episoden, Start. Artwork kann ein Platzhalter mit klarem Hinweis sein, bis die Candidates-API existiert.
- **Veto: `film_wizard.js` (5.092 Zeilen) weiter aufblähen.** Ein eigenes Modul für den Serien-Wizard (z. B. `series_wizard.js`), das die Helfer wiederverwendet, senkt die Wartungslast deutlich. Das ist eine Architekturfrage, daher deine Entscheidung.
- **Veto: Feldvergleich tvdb/tmdb als eigener Schritt.** Besser als read-only Hinweis im Metadaten-Bereich. Das reicht für den Nutzen und spart einen Schritt.

## 3. Gruppen vs. Einzelprojekt und Medientyp-Wechsel

- **Gruppen (mehrere Dateien einer Serie)** bleiben als „eine Serie = eine Session“. Die Gruppenlogik mit `currentProject=""` und `activeSeriesGroupFiles` wird übernommen. Keine Mehrserien-Queue (bewusst ausgeschlossen, passt).
- **Medientyp-Wechsel (Film ↔ Doku ↔ Serie) mitten im Wizard:** Nur mit Bestätigungsdialog und ausdrücklichem Verwerfen des Zustands. Ein stiller Wechsel würde Eingaben verlieren. Diese Regel gehört in den ersten Schnitt, nicht später.

## 4. Table Stakes vs. Ballast

**Table Stakes (ohne sie wirkt es halbfertig):**
- Kompakte Episodenzeilen mit editierbarem Ziel und Status (OK / Konflikt / Skip), volle Dateinamen mit End-Token, sticky Kopfzeile
- Duplikat-Hinweis und Detail-Overrides je Folge
- Parität der Serienoptionen: NAS-Ordneroverride, absolute Nummerierung, Anime, no_profile
- Warnungen für Staffeljahr und NAS-Namensabweichungen
- Transfer-Transparenz: übersprungene Dateien (Poster, fanart, logo) als eigener Status anzeigen, nicht still auslassen
- Dialoge mit Fokus-Management und ESC-Schutz, Fehler inline statt `window.alert()`

**Ballast (bewusst nicht jetzt):** Staffelposter, Folgen-Thumbnails, Mehrserien-Queue. Außerdem der manuelle Modus mit dem defekten `/api/yt/fetch`-Scraper: nicht im neuen Wizard anbieten, sondern ausblenden oder klar als „nicht verfügbar“ kennzeichnen.

**Grenzfall:** Multi-backdrops. Kodi-Nutzer erwarten sie oft, aber sie sind kein Muss für den ersten Schnitt.

## 5. Etappen (Empfehlung)

1. **Backend-Lücken als eigene Kette:** fsk/genres-Overrides in tvshow.nfo, Transfer-Status für übersprungene Dateien. Ohne diese Basis ist jede UI-Aussage unzuverlässig.
2. **Serien-Wizard Quelle → Serie/Staffel → Episoden → Start** mit Schnellweg und Parität zu den alten Optionen.
3. **Artwork-Schritt**, erst wenn die Candidates-API existiert.
4. **Altpfad-Rückbau**, erst nach Parität und deinem Go.

Das passt zu deiner Vorgabe, nur einen Freigabepunkt je Kette zu setzen.

## Offener Informationsbedarf

- `[produktberater] benötigt: Häufigkeit der Fälle „Staffel 2+ einer bekannten Serie“ gegenüber „neue Serie“ und „Einzeldoku“ im Alltag (grobe Schätzung reicht). Das entscheidet, wie früh der Schnellweg kommt.`
- `[produktberater] benötigt: Ob Doku-Serien in /Dokus/Doku-Serien andere Pflichtfelder oder Artwork-Erwartungen haben als /Serien. Ohne diese Info bleibt unklar, ob ein Preset im selben Wizard reicht oder eine Variante nötig ist.`
- `[produktberater] benötigt (optional, würde die UX-Empfehlung belastbarer machen): ein Screenshot der heutigen Serienansicht unter docs/sessions/2026-12-21-serien-assistent-93/. Ohne den Screenshot stütze ich mich auf das Dossier, nicht auf den echten Zustand.`

## Offene Fragen & Prüfhinweise für den Bauplan

- **[Alex-Entscheidung]** Altpfad-Rückbau erst nach Parität (meine Empfehlung) oder in derselben Kette?
- **[Alex-Entscheidung]** Schnellweg mit Pflicht-Banner (Empfehlung) oder komplett ohne Zwischenstufe?
- **[Alex-Entscheidung]** Eigenes Modul `series_wizard.js` (Empfehlung) oder Erweiterung von `film_wizard.js`?
- **[Alex-Entscheidung]** Medientyp-Wechsel: Verwerfen mit Bestätigung (Empfehlung) oder Zustand merken?
- **[Host am Code prüfen]** Ob die fsk/genres-Lücke in tvshow.nfo und der fehlende Transfer-Status tatsächlich so vorliegen, wie im Faktenpaket beschrieben.
- **[Host am Code prüfen]** Ob der Schnellweg die erratene Staffel bereits im Frontend sichtbar macht oder erst im Backend entscheidet.
- **[Beim Bauplan beachten]** Die Episodentabelle ist der Ort, an dem Tag-2-Fehler am ehesten passieren (Duplikate, Absolute-Nummerierung, Anime). Dafür gezielte Tests für diese Fälle einplanen.
- **[Beim Bauplan beachten]** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` fehlen. Die Designreferenz `docs/frontend-trust-redesign-audit.md` ist die Richtschnur; Kontrast 4.5:1 und Fokus 3:1 als Abnahmekriterium festhalten.

---

**Technische Details & Belege**

- Quelle: Faktenpaket (film_wizard.js 5.092 Zeilen, 4 Schritte; Backend-Lücken lt. Paket) und Marktdossier `docs/sessions/2026-12-21-serien-assistent-93/marktrecherche.md`.
- Keine Dateien gelesen, kein Repo-Suchlauf, keine Code-Annahmen. Alle Aussagen zu Code-Stellen sind dem Faktenpaket entnommen und als „Host prüfen“ markiert.

**Chancen-Quick-Wins (ohne Wizard-Umbau):**
- fsk/genres-Override in tvshow.nfo korrigieren (Vertrauenslücke, klein)
- `window.alert()` durch Inline-Fehler ersetzen
- Defekten manuellen Scraper-Modus sichtbar als „nicht verfügbar“ markieren
- Transfer-Status „übersprungen (vorhanden)“ je Datei anzeigen

**Handtest-Stolpersteine (für später):**
- Erratene Staffel wird übersehen, wenn das Banner fehlt oder unauffällig ist
- Medientyp-Wechsel verwirft Eingaben ohne Warnung
- ESC schließt Dialog mit ungespeicherten Änderungen

## Kurzfassung für Alex

**„Regelmäßig“ reicht für die Produktentscheidung.** Der Schnellweg für bekannte Serien wird damit zum Hauptpfad und nicht zur Ausnahme. Für die Reihenfolge der Etappen brauchst du keine Zahl, weil der Schnellweg ohnehin früh kommt. Eine genaue Quote würde nur die Priorisierung innerhalb des Wizards verfeinern.

**Doku-Serien:** Ein Wizard mit Modus Serie|Doku-Serie ist richtig. Riskant ist der Moduswechsel: Er ändert den Zielordner (/Serien vs. /Dokus/Doku-Serien) und darf nie still erfolgen. Außerdem muss die Erkennung „bekannte Serie“ pro Kategorie laufen, sonst fällt eine gleichnamige Serie aus der anderen Kategorie als „bereits vorhanden“ auf.

**Auto-Thumbnails:** Die Richtung ist gut. Zwei Dinge musst du vorher wissen: Der ffmpeg-Frame wird nach Zeitpunkt gewählt (kann ein schwarzer Frame, Abspann oder Spoiler sein), und die Erzeugung muss **vor** Konvertierung und „Original löschen“ laufen. Sonst ist die Quelle weg.

**4 vs. 5 Schritte:** Mein Votum bleibt **5 Schritte**. Der Schnellweg überspringt Schritt 2, wenn nichts zu klären ist. Die neuen Anforderungen (Bestandsserie „behalten vs. aktualisiert“, bis 10 Backdrops, WebP) machen Artwork zu einem eigenen Schritt. Der Dissens (4 Schritte aus Designsicht) bleibt bestehen; er betrifft die Oberfläche, nicht die Architektur.

**Zuerst die Sicherheitslücke schließen:** fernsehserien.de ist eine offene SSRF-Stelle. Sie sollte als eigene, kleine Kette vor dem Wizard laufen.

## 1. Häufigkeit: reicht „regelmäßig“?

- **Für die Richtung: ja.** Staffel 2+ und bekannte Serien sind Alltagsfälle, also gehört der Schnellweg in den Hauptpfad.
- **Für die Priorisierung: nicht nötig.** Ob 30 % oder 60 % der Fälle Staffel 2+ sind, ändert nichts am Ergebnis, weil beide Fälle bedient werden müssen.
- **Trade-off:** Ohne Zahl ist nicht messbar, ob der Schnellweg später tatsächlich greift. Vorschlag: Nach Release nur grob notieren, wie oft das Banner „Ändern“ gewählt wird. Das kostet nichts und zeigt, ob das Banner zu auffällig oder zu unauffällig ist.

## 2. Screenshot-Befunde (1440px, Serienansicht)

Die Aufnahme zeigt den Ist-Zustand der Serienansicht; die 640px-Aufnahme zeigt dagegen nur die Startseite.

- **Duplikat-Hinweis** („Bereits auf NAS: Staffel 01“ bzw. je Datei) ist vorhanden, aber als kleiner orangefarbener Chip. Das ist im Alltag leicht zu übersehen. Das Konzept „Konflikt nie still“ braucht hier mehr Gewicht.
- **Dateinamen werden mitten im End-Token umgebrochen** („MUSTER.mk / v“). Das widerspricht der Table-Stakes-Regel „volle Dateinamen mit End-Token sichtbar“.
- **Episodenliste** wirkt unten abgeschnitten; die dritte Folge endet hart am Optionsblock. Ob das ein Scroll-Container-Problem oder eine Screenshot-Artefakt ist, ist unklar.
- **Gesamte Ansicht wirkt teilweise abgedunkelt**, ähnlich einem Overlay. Auch hier unklar, ob das Absicht (Ladezustand) oder ein Stilfehler ist.
- **Standard „Original löschen“ ist angehakt**, zusammen mit „Auf NAS verschieben“ und „Nach H.265 konvertieren“. Bei einer Fehlzuordnung ist das die folgenreichste Stelle im ganzen Ablauf. Empfehlung: Löschen nicht standardmäßig aktiv lassen, oder nur mit sichtbarer Warnung.
- **Header-Status** „NAS: LADE…“ und „Import-Quellen: PRÜFE…“ stehen im Screenshot dauerhaft im Ladezustand. Das ist auf den synthetischen Daten vermutlich normal, aber der Zustand „Lädt…“ darf nie länger als nötig stehen bleiben.

## 3. Doku-Serien und Auto-Thumbnails (aktualisiert)

**Doku-Serien:**
- Gleicher Wizard, Modus als Kategorie-Preset. Zielordner und Serienerkennung folgen dem Modus, nicht umgekehrt.
- Die Übersicht zeigt den Zielpfad vollständig an, bevor der Start möglich ist.
- Moduswechsel mitten im Wizard: Bestätigungsdialog mit Verwerfen (wie bereits empfohlen).

**Auto-Thumbnails (#108-Worker):**
- **Default:** automatisch erzeugen, wenn Online-Metadaten kein Episodenbild liefern. Keine manuelle Auswahl pro Folge.
- **Reihenfolge:** Erzeugung läuft vor Konvertierung und vor dem Löschen des Originals. Das muss im Bauplan als harte Abhängigkeit stehen.
- **Bestehende Bilder:** Ein vorhandenes `<Folge>-thumb.jpg` auf dem NAS wird nicht überschrieben (Bestandsregel).
- **Transparenz:** Pro Folge sichtbar als „vorhanden“, „generiert“ oder „fehlgeschlagen“. Ein stiller Fehlschlag wäre genau das Vertrauensproblem, das wir vermeiden wollen.
- **Trade-off:** Der Frame-Zeitpunkt ist eine Heuristik. Als Alternative: kein Thumb bei Fehlschlag, statt einen schlechten Frame zu speichern.

## 4. Dissens: 4 oder 5 Schritte?

- **Empfehlung: 5 Schritte**, Schnellweg überspringt Schritt 2 bei klarem Fall.
- **Dissens (Designsicht, 4 Schritte):** Serie/Staffel und Episoden in einer Tabelle zusammenführen. Weniger Klicks, aber die Tabelle wird bei Doku-Serien mit vielen Folgen dicht. Das Argument gegen 4 Schritte ist nicht gewichtet, sondern eine Abwägung, bei der du entscheidest.

## 5. Überfrachtungs- und Tag-2-Risiken

Die Liste ist lang. Das ist der eigentliche Grund für Etappen:

1. **Zu viele Ketten gleichzeitig:** SSRF, Backend-Lücken, Wizard, Doku-Modus, Artwork (10 Backdrops, WebP), Auto-Thumbs, Bestandsserie-Update. Das passt nicht in einen Schnitt.
2. **Bestandsserie „behalten vs. aktualisiert“:** Die Merge-Logik ist die häufigste Quelle für stille Datenverluste. Sie braucht Tests mit echten Altständen.
3. **Multi-Backdrops + Override-Bereinigung:** Das Löschen vorhandener Backdrops darf nur bei aktivem Override passieren, und die Übersicht muss die Anzahl davor/danach zeigen.
4. **WebP:** Die Kompatibilität mit den tatsächlich genutzten Mediaplayern am NAS ist nicht belegt (siehe Prüfauftrag unten).
5. **Schnellweg:** Das Banner muss sichtbar sein, sonst übersieht man die erratene Staffel. Das ist das wichtigste Handtest-Element.

**Empfohlene Etappen (ohne Dateiliste):**
- **E0:** SSRF-Schließung (fernsehserien.de) und ID-/Slug-Parsing für TMDb/TVDB, mit ROADMAP-Eintrag.
- **E1:** Backend-Lücken (fsk/genres, Transfer-Status je Datei, Bestandsserie-Logik, #108-Rückgabewert-Bug).
- **E2:** Serien/Doku-Wizard mit Schnellweg, Modus, Übersicht und behalten/aktualisiert-Anzeige.
- **E3:** Artwork (Multi-Backdrops bis 10, WebP, Override-Bereinigung) und Auto-Thumbs.
- **E4:** Altpfad-Rückbau, erst nach Parität und deinem Go.

## Offene Fragen & Prüfhinweise für den Bauplan

- **[Alex-Entscheidung]** Standard „Original löschen“ im Wizard: aus (Empfehlung) oder an mit Warnung?
- **[Alex-Entscheidung]** E0 (SSRF) als eigene Kette vorab (Empfehlung) oder gebündelt mit E1?
- **[Alex-Entscheidung]** Auto-Thumbs bei Fehlschlag: kein Thumb (Empfehlung) oder bestmöglicher Frame?
- **[Host am Code prüfen]** Ob alle Abrufe von fernsehserien.de (Suche und `get_fernsehserien_episodes`) über den sicheren Pfad laufen oder ob es weitere Aufrufstellen gibt.
- **[Host am Code prüfen]** Reihenfolge in der Verarbeitung: Läuft Thumbnail-Erzeugung vor Konvertierung und vor dem Löschen des Originals?
- **[Host am Code prüfen]** Der `thumb`-Rückgabewert-Bug: Reproduzieren, welcher Aufrufer betroffen ist, und ob er vor E3 behoben sein muss.
- **[Host am Code prüfen]** Serienerkennung: Ist sie pro Kategorie (/Serien vs. /Dokus/Doku-Serien) getrennt?
- **[Host am Code prüfen]** Multi-Backdrop-Benennung auf dem NAS und ob die Ziel-Mediaplayer WebP tatsächlich lesen. Das ist keine Annahme, sondern muss am Setup geprüft werden.
- **[Host prüfen, Sichtprüfung]** Episodenliste im 1440px-Screenshot: Scroll-Container oder Artefakt? Abdunklung: Overlay oder Stil?
- **[Host prüfen]** Serienansicht bei 640px fehlt in den Screenshots (nur Startseite). Vor dem Responsive-Entscheid bitte ein Screenshot der Serienansicht bei 640px nachziehen.
- **[Beim Bauplan beachten]** Bestandsserie-Merge: Tests mit echten Altständen (NFO + Bilder), bevor Überschreiben aktiv wird.
- **[Beim Bauplan beachten]** Jeder neue Sicherheits- und Architekturpunkt (SSRF, Bereinigung von Backdrops, Löschen von Originalen) gehört in die `ROADMAP.md`.

## Offener Informationsbedarf

Keiner, der die Empfehlung blockiert. Die offenen Punkte sind Prüfaufträge am Code bzw. Sichtprüfungen, keine fehlenden Fakten.

---

**Technische Details & Belege**

- Grundlage: Faktenpaket, Antworten von Alex (Häufigkeit „regelmäßig“, Doku-Serien-Preset, Auto-Thumbs, Bestandsserie-Regel, SSRF, Multi-Backdrops/WebP), Code-Fakten aus gezielter Verifikation (fernsehserien.de-Suche und Episodenabruf ungeprüft; Mediathek-Pfad safe-fetch/IP-pinned; #108 ffmpeg-Pipeline nutzbar, NFO-Thumbs bisher nur bei Online-Stills; `thumb`-Rückgabewert-Bug).
- Screenshots gelesen: `ist-context-series-1440px.png` (Serienansicht mit Duplikat-Chips, Dateinamen-Umbruch, abgeschnittener Episodenliste, Standard-Häkchen bei „Original löschen“) und `ist-context-series-640px.png` (nur Startseite, keine Serienansicht).
- Keine Dateien geschrieben, keine Repository-Suche, kein Code gelesen.
- Unsicher/ungeprüft: Zeitpunkt der Thumbnail-Erzeugung im Ablauf, WebP-Kompatibilität der Ziel-Player, Scroll-/Overlay-Verhalten im Screenshot.
