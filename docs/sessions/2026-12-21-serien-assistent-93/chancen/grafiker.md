<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d630525c7ffeCqcEOvvPVYfwnO | Rolle: grafiker | Session: ses_d6304b182ffeJILscZc1dmCAEo | Modell: opencode-go/qwen3.7-plus -->

**Hinweis vorab:** `docs/designsprache.md` liegt im Arbeitsverzeichnis nicht vor — die folgenden Einordnungen stützen sich ausschließlich auf das übergebene Trust-Redesign-Audit (`docs/frontend-trust-redesign-audit.md`) und die vom Host beschriebenen Screenshot-Befunde. `docs/ABLAUFPLAN.md` fehlt ebenfalls. Ohne Designsprache als „Grundgesetz" sind alle Varianten frei schwebend; für Kette 2 (Legacy-UI-Entfernung) ist das Dokument dringend nachzuliefern, sonst fehlt der verbindliche Referenzrahmen.

---

## 1. Stolpersteine & Handtest-Hinweise

### 1.1 Thumbnail-Status: „Auf NAS" vs. Platzhalter vs. abrufbar — Vertrauenslücke
Das Audit fordert „boring trust": Status textuell, riskante Folgen klar, matte Oberflächen. In Step 4 muss der Nutzer auf den ersten Blick unterscheiden können:
- **(a)** Bild liegt als Datei auf dem NAS (Emby zeigt es bereits),
- **(b)** Bild wäre von TMDb/TheTVDB abrufbar (mit Quellen-Attribution),
- **(c)** reiner Platzhalter ohne Quelle.

**Stolperstein:** Wenn alle drei Zustände ähnlich aussehen (grauer 16:9-Slot), entsteht eine Vertrauenslücke — der Nutzer muss jede Karte anklicken oder Kleinsttext lesen, um den Zustand zu erkennen. Das widerspricht dem Audit-Prinzip „Status textlich".

**Handtest-Prüfung:** Bei einer 10-Folgen-Staffel, von denen Folge 3 und 7 NAS-Bilder haben, der Rest Platzhalter ist: Ist der Zustand **ohne Klick** in unter 2 Sekunden erkennbar? Wenn nein → Nachbesserung nötig.

**Präzedenzfall (Gedächtnis-Referenz, keine verifizierte Live-Ansicht):** Plex behandelt „Missing Media" mit mattem Overlay-Badge plus Textlabel — nie nur Farbunterschied. Apple TV+ nutzt bei Episoden ohne Thumbnail einen klar abgesetzten Grauton mit „Kein Bild verfügbar"-Text. Beide Muster übernehmbar: matte Fläche + Text-Label, nie nur Farbe.

### 1.2 Mobile Step 4: Scrollstrecke und cramped Header
Bei 640 px wird das Kartenraster zur Einspalter mit großen 16:9-Platzhaltern. Bei einer 22-Folgen-Staffel:
- 22 × (16:9-Platzhalter + Aktionsleiste) = sehr lange Scrollstrecke,
- fester Fußbereich überlagert bei kleiner Viewport-Höhe Inhalte,
- Tabs/Step-Anzeige laut Befund „eng".

**Stolperstein:** Nutzer verliert den Überblick, welche Folgen bereits bearbeitet sind. Die Step-Anzeige (1–2–3–4–5) ist auf Mobile kein Fortschrittsindikator mehr, sondern nur noch eine Nummer.

**Handtest-Prüfung:** Auf einem 640×960-Viewport (typisches älteres Smartphone) mit 12 Folgen: Ist die Step-Anzeige noch vollständig lesbar, ohne dass der Footer Inhalte überdeckt? Wenn nein → Layout-Adjustment nötig.

**Präzedenzfall (Gedächtnis-Referenz):** Spotify-Podcast-Episoden nutzen auf Mobile eine kompakte Listenansicht (kleines Thumbnail links, Text rechts, Action-Icon) statt großer Karten — reduziert die Scrollstrecke drastisch. Übernehmbar für Step 4 Mobile: Kompaktmodus mit 4:3 oder quadratischem Thumbnail, volle 16:9-Ansicht erst bei Tap.

### 1.3 „Alle Video-Szenen wechseln" — Bulk-Action ohne sichtbare Bremse
Eine Bulk-Action, die alle Folgen einer Staffel auf einen Schlag neu belegt, ist potenziell destruktiv (überschreibt ggf. manuell gepflegte Bilder).

**Stolperstein:** Wenn der Button prominent platziert ist, aber keine Bestätigung oder Vorschau kommt, kann ein versehentlicher Klick aus Nutzersicht eine ganze Staffel „zerstören".

**Handtest-Prüfung:** Klick auf „Alle Video-Szenen wechseln" — kommt ein Dialog mit „Das betrifft X Folgen. Bereits vorhandene Bilder werden überschrieben. Fortfahren?" Wenn nein → Quick Win (siehe QW-3).

**Präzedenzfall (Gedächtnis-Referenz):** macOS Finder „Alle ersetzen" zeigt einen expliziten Dialog mit Count und „Abbrechen"/„Ersetzen". Übernehmbar: Bestätigungsdialog mit Count + Überschreib-Hinweis.

### 1.4 Step 3 → Step 4: Paradigmen-Wechsel und „Übersprungene" Folgen
Step 3 ist eine tabellarische Ansicht (Staffel, Titel, Status, Zuordnung), Step 4 ein Kartenraster. Der Nutzer muss mental von „Zuordnen" auf „Bild pflegen" umschalten.

**Stolperstein:** Wenn in Step 3 eine Folge auf „Überspringen" gesetzt wurde — taucht sie in Step 4 auf? Ausgegraut? Fehlend? Normal editierbar? Das Verhalten muss konsistent und vorhersehbar sein; im Briefing ist das nicht explizit.

**Handtest-Prüfung:** Folge in Step 3 auf „Überspringen" setzen → in Step 4 prüfen: Ist die Karte ausgegraut, fehlt sie, oder ist sie normal editierbar? Inkonsistenz hier erzeugt Misstrauen in den gesamten Wizard.

---

## 2. Quick Wins (sofort, geringes Risiko)

### QW-1: Thumbnail-Status-Badge — Priorität **hoch**
Jede Karte in Step 4 bekommt ein kleines, textbasiertes Badge in einer Ecke:
- „Auf NAS" (matte Fläche, neutraler Grauton),
- „TMDb verfügbar" (mit Quellen-Attribution im Tooltip),
- „Kein Bild" (deutlich als Platzhalter gekennzeichnet).

**Begründung:** Erfüllt das „boring trust"-Prinzip aus dem Audit. Keine neue Library, keine neuen Icons — nur ein `<span>` mit Text + CSS-Klasse.

**Risiko:** Minimal. Rein additive CSS-Klasse, keine Logik-Änderung.

### QW-2: Bestätigungsdialog für „Alle Video-Szenen wechseln" — Priorität **hoch**
Klick auf den Button öffnet einen Modal-Dialog:
- Titel: „Alle Video-Szenen wechseln?"
- Text: „Das betrifft {X} Folgen. Bereits auf dem NAS vorhandene Bilder werden überschrieben."
- Buttons: „Abbrechen" (primär) / „Alle wechseln" (sekundär, destruktiv).

**Begründung:** Verhindert versehentliche Bulk-Überschreibungen. Entspricht dem „riskante Folgen klar"-Prinzip aus dem Audit.

**Risiko:** Minimal. Standard-Pattern, keine neuen Abhängigkeiten.

### QW-3: Mobile Kompaktmodus für Step 4 — Priorität **mittel**
Unterhalb 768 px Breakpoint: Karten werden zu einer kompakten Liste (Thumbnail 4:3 oder 1:1 links, Titel + Staffel/Episode rechts, Action-Icons darunter). Erst bei Tap auf eine Karte öffnet sich eine Detail-Ansicht mit dem vollen 16:9-Slot.

**Begründung:** Reduziert die Scrollstrecke bei 20+ Folgen von „endlos" auf „überschaubar". Nutzt das etablierte Mobile-Pattern „Liste → Detail".

**Risiko:** Mittel. Erfordert CSS-Media-Query-Adjustment und ggf. eine zusätzliche Detail-Ansicht. Aber: Kein neues Framework, nur bestehende CSS-Klassen.

---

## 3. Spätere Ausbaustufen (nach Kette 1, Synergie mit ROADMAP #123)

### 3.1 Drag-and-Drop Reordering innerhalb der Staffel
Nutzer kann Folgen innerhalb einer Staffel per Drag-and-Drop umsortieren (z. B. wenn Emby die Reihenfolge nicht korrekt erkannt hat). **Nicht in Kette 1 bauen**, sondern als „TODO für #123" in der ROADMAP notieren — der Folge-/Bestandseditor ist der natürliche Ort.

### 3.2 Batch-Upload per Drop-Zone
Nutzer kann mehrere Bilder gleichzeitig in eine Drop-Zone ziehen, die dann automatisch anhand des Dateinamens (z. B. „S01E03.jpg") den Folgen zuordnet. Auch das ist eine #123-Funktion. In Kette 1 nur die Einzel-Upload-Affordanz pro Karte bauen.

### 3.3 Preview-Modal vor dem Commit
Klick auf ein Thumbnail öffnet ein Modal mit der Vollansicht des Bildes (inkl. Quelle/Attribution), bevor es endgültig übernommen wird. Verhindert, dass der Nutzer ein Bild übernimmt, das er sich in der kleinen Karte anders vorgestellt hat. Preview-Modal ist eine generische Komponente, die auch im Folge-/Bestandseditor (#123) nutzbar ist — in Kette 1 optional, in #123 Pflicht.

### 3.4 TMDb/TheTVDB-Attribution kontextuell
Wenn ein Bild von TMDb oder TheTVDB stammt, wird die Quelle klein unter dem Thumbnail angezeigt (z. B. „Quelle: TMDb" mit Logo). **Lizenzstatus:** TMDb erfordert laut deren API-ToS eine sichtbare Attribution, TheTVDB ebenfalls — die Attribution muss also rein. Vorschlag für Kette 1: Attribution im Tooltip oder als kleines Text-Label unter dem Thumbnail. In #123 dann prominenter.

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **Übersprungene Folgen in Step 4:** Wie werden in Step 3 übersprungene Folgen in Step 4 dargestellt? Ausgegraut, fehlend oder normal editierbar? Muss im Handtest geprüft und konsistent gemacht werden.
2. **Staffel-Banner auf Mobile:** Bleibt das Staffel-Banner auf Mobile als Sticky Header sichtbar, wenn der Nutzer durch die lange Liste scrollt? Wenn nein → Orientierungsverlust. Prüfen, ob `position: sticky` greift.
3. **Tab „Folgen-Bilder (16:9)" — was ist der andere Tab?** Im Faktenpaket nicht spezifiziert (vermutlich „Serien-Poster"?). Der Tab-Wechsel ist eine kognitive Hürde; braucht ggf. eine erklärende Subline.
4. **Bestandsseries-Schnellweg in Step 3:** Wie discoverable ist dieser Schnellweg? Wenn er nur als kleiner Textlink erscheint, könnte er übersehen werden. Prüfen, ob er prominent genug platziert ist (Button statt Link).
5. **TMDb/TheTVDB-Attribution:** Wo genau wird sie angezeigt? In Step 4 pro Karte? In Step 5 Übersicht? Muss vor dem Bau spezifiziert werden.
6. **Fehlerzustände:** Was passiert, wenn ein Bild-Upload fehlschlägt (falsches Format, zu groß)? Fehlermeldung pro Karte oder globales Toast? Im Briefing nicht explizit.

---

## Offener Informationsbedarf

- **[grafiker] benötigt:** Die fehlende `docs/designsprache.md` ist der wichtigste offene Punkt. Ohne sie sind alle obigen Vorschläge frei schwebend. Für Kette 2 (Legacy-UI-Entfernung) ist das Dokument zwingend nachzuliefern.
- **[grafiker] benötigt:** Ein Screenshot von Step 5 (Übersicht) — wie werden die getroffenen Entscheidungen zusammengefasst? Gibt es einen Count („5 Folgen übersprungen, 15 Bilder zugewiesen")?
- **[grafiker] benötigt:** Ein Screenshot von Step 4 mit gemischtem Status (einige Folgen „Auf NAS", andere Platzhalter) — um zu prüfen, ob der Status-Unterschied visuell klar ist.

---

**Zusammenfassung (Alltagssprache):**

Die Wizard-Struktur ist schlüssig, aber drei Punkte brauchen Aufmerksamkeit: **(1)** Der Thumbnail-Status („Auf NAS" vs. Platzhalter) muss auf den ersten Blick erkennbar sein — sonst entsteht eine Vertrauenslücke. **(2)** Mobile Step 4 hat bei langen Staffeln eine extrem lange Scrollstrecke — ein Kompaktmodus würde helfen. **(3)** Die Bulk-Action „Alle Video-Szenen wechseln" braucht einen Bestätigungsdialog, sonst kann ein Klick eine ganze Staffel ungewollt überschreiben.

Die drei Quick Wins (Status-Badge, Bestätigungsdialog, Mobile-Kompaktmodus) sind sofort umsetzbar und haben minimales Risiko. Die späteren Ausbaustufen (Drag-and-Drop, Batch-Upload, Preview-Modal) gehören in ROADMAP #123, nicht in Kette 1. Ohne die fehlende `docs/designsprache.md` sind alle Vorschläge frei schwebend — für Kette 2 ist das Dokument zwingend.
