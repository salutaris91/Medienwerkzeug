<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d29e65b3affe1rdUCqyVa1i1Sk | Rolle: scout | Sessions: ses_d29e5e8f6ffefpveNEs0HXSJyy, ses_d29dd4bc0ffeC8GYoplPrCDqln -->

## Aufruf 1 (Queue Chancen beraten (@scout subagent) · ses_d29e5e8f6ffefpveNEs0HXSJyy · opencode-go/minimax-m4)

## Kurzfassung

Der Screenshot belegt die drei genannten Probleme; der Code zeigt, dass die Redundanz an drei Stellen entsteht (Statuswort rechts, Backend-`message`, Pipelineblock). Der MVP braucht vier Frontend-Änderungen, kein Backend, keine neue Abhängigkeit. Größter Hebel: eine Aussage pro Karte plus Wartegruppe, die eingeklappt eine Zeile belegt. Größtes Risiko: das vollständige Neu-Rendern der Liste im 2-Sekunden-Takt (Fokus, Tooltips, Aufklappzustand). Zwei Fakten sind offen und dürfen nicht geraten werden: was „Leeren" tatsächlich entfernt und welche Panelbreite gilt.

Grundlage: 4 gezielte Reads (Screenshot, Dossier, `secondary_queue_ui.js` 200–394, `app.js` 11580–11939). Keine Artefakte verändert.

## Ist-Befund (belegt)

- **Redundanz ist im Code nachvollziehbar:** `secondary_queue_ui.js:224` setzt „Hauptspur fertig" als Statuswort, `app.js:11919` gibt zusätzlich `job.message` aus (im Screenshot ebenfalls „Hauptspur fertig — …"), `app.js:11756–11851` rendert den Pipelineblock. `wait_reason` wird nur bei Gleichheit mit `message` unterdrückt (`:255`).
- **Titelkollision ist strukturell:** Der Titel ist ein `inline-flex` mit `overflow:hidden` (`:11916`). Auf einem Flex-Container greift `text-overflow: ellipsis` nicht, und das SVG kann mangels `flex-shrink:0` auf fast 0 schrumpfen — im Screenshot bleibt davon ein Punkt übrig. Ursache bitte am CSS verifizieren.
- **Aktiv und fertig sehen gleich aus:** Im Screenshot-Theme fallen `--accent` (Upload läuft, `:230`) und `--success` (Abgeschlossen, `:11703`) optisch zu einem Grün zusammen. Farbe allein trennt die Zustände nicht.
- **Der offene Schritt ist der hellste Punkt der Karte** (weißes ⚪ für „Auf pCloud speichern"), also genau die unwichtigste Information.
- **Zähler-Differenz:** Badge „2" neben drei Karten. Der Badge zählt nur offene Aufgaben (`:11621–11629`), die Liste zeigt zusätzlich Fertige.
- **Listenreihenfolge ist nicht Verarbeitungsreihenfolge:** „newest first" (`:11653`). Im Screenshot steht die wartende Karte oben, obwohl die ältere gerade hochlädt.
- **„Alle jetzt starten" wirkt nur auf Wartende** (`:333–335`, deaktiviert ohne Wartende). Es gehört semantisch zur Wartegruppe, nicht zur globalen Leiste.

## MVP-Kern (ein Schnitt, rein Frontend)

1. **Kopfzeile entzerren:** Titel als eigenes Element mit `min-width:0` und echter Ellipse, voller Name als Tooltip/`aria-label`. Statusglyph unverdrückbar. Das Statuswort verlässt die Kopfzeile.
2. **Eine Aussage pro Karte:** genau eine Statuszeile (Zustand + Grund). Kein Pipelineblock bei Sekundär- und Endzuständen. Kein leerer Fortschrittsbalken bei Wartend/Pausiert (`showProgress` steht für diese Zustände auf `true`, im Screenshot ist der Balken nur dunkel auf dunkel).
3. **Wartegruppe:** `waiting_secondary` als schlanke Zeilen unter einer Sammelzeile mit Anzahl, Wartegrund, nächstem Zeitfenster und „Alle starten". Eingeklappt belegt die ganze Gruppe eine Zeile. Aufklappzustand im Modul-Scope halten, sonst schnappt sie beim Re-Render zu.
4. **Sichtbarkeitsregel:** „Wartend" ist der einzige gruppierbare Zustand. Alles andere bleibt oben.

Regel für den Bau: eine Tatsache, ein Ort. Der Glyph trägt die Form, die Zeile den Grund.

## Quick Wins

- `flex-shrink:0` am Glyph, Titelelement mit `min-width:0` — behebt Icon-Quetschung und Titel-Abschnitt.
- `text-transform: uppercase` am Statuswort entfernen — weniger Umbruch, ruhigeres Bild.
- Pipelineblock für Sekundärstatus und `done` auslassen — spart pro Karte rund 120 px.
- „Alle jetzt starten" in die Sammelzeile der Wartegruppe verschieben.
- „N wartend" nur an einer Stelle führen; die Sekundärleiste behält „M aktiv", Modus, Chips, Zeitfenster, Fehlerzeile (`role="alert"`).
- Glyph-Formen statt Farbe: Ring/Pfeil für aktiv, Haken für fertig, Wolke-mit-Uhr für wartend, Kreuz/Ausrufezeichen für Fehler, `⊘` für abgebrochen.
- Vorhandene kontrastfeste Tokens nutzen, falls sie existieren — sonst ist das helle Theme ein eigener Schritt.
- `prefers-reduced-motion` für Spin/Pulse prüfen.
- Badge-Differenz erklären: eine Zeile „2 offen · 1 fertig" oder Gruppenköpfe.

## Leeren-Button bei eingeklappter Wartegruppe

- **Empfehlung:** „Leeren" darf nur Einträge ohne offene Arbeit und ohne Entscheidung entfernen (fertig, übersprungen, abgebrochen). Wartende, Pausierte, Aktive, Fehler und „Anmeldung erforderlich" bleiben.
- **Der eingeklappte Zustand darf die Reichweite nie verändern.** Was entfernt wird, steht im Label: „Leeren (1 fertig)". Ohne terminalen Eintrag deaktivieren statt ausblenden.
- **Nichts automatisch ausblenden.** Das Dossier nennt diesen Wunsch; ich teile ihn.
- **Wartende abbrechen** ist eine separate Aktion in der aufgeklappten Gruppe mit Bestätigung und Anzahl — nicht Teil von „Leeren".
- **Entscheidung für Alex, falls der Endpunkt heute auch Wartende entfernt:** Bestätigung oder Einschränkung. Kein stiller Nebenbei-Fix.

## Welche Statusmeldungen immer sichtbar bleiben

- Fehler, „Anmeldung erforderlich", Warnung, Konflikt, „Teilweise" — jeder Zustand mit Entscheidung oder Retry.
- Alles, was sich bewegt: `running`, `uploading_secondary`, `pausing*`, `cancelling` — mit Balken und Rate.
- Vom Nutzer selbst pausierte Einträge — „was ich angefasst habe, bleibt sichtbar".
- Die Sekundärleiste: Modus, „Pausiert", „Anmeldung erforderlich", nächstes Zeitfenster, Fehlerzeile.
- Der Wartegrund selbst, auch eingeklappt (Synology-Lehre): „wartet auf freien Upload-Slot" oder „ab 02:00 Uhr" im Gruppenkopf.
- Nach dem Aufklappen: Einzelaktionen „Jetzt hochladen", „Pausieren", „Abbrechen".

## Kreative Optionen

- **Status-Spur am linken Kartenrand** plus Glyph statt Statuswort rechts. Billig und sehr wirksam; Farbe allein reicht nicht.
- **Kompakt-Zeile per CSS-Modifier statt neuem Template:** eine Klasse blendet Botschaft, Pipeline und Aktionen aus. Weniger Zweige, weniger Abweichung zwischen zwei Renderern. Die Aktionen müssen aufgeklappt erreichbar bleiben.
- **Sammelzeile als einzige Bedienzeile der Wartenden:** ein Nachtstapel von 15 Filmen wird zu einer Zeile mit Grund und „Alle starten".
- **Zeitleiste statt Karten** (einzeilige Einträge, Schritte als Punktreihe): radikaler, aber Umbau aller Zustände.

## Was nicht in diesen Schnitt gehört

- **Primärspur-Karten (`running`, `queued`) umbauen:** nicht Teil des Problems, vergrößert Risiko und Prüffläche.
- **Neue Backend-Felder oder Endpunkte** (ETA, Reihenfolge, Zielname bei `auth_required`).
- **Neue Icon-Bibliothek:** Inline-Lucid ist Bestand (laut Dossier ISC).
- **Automatisches Ausblenden fertiger Einträge.**
- **Panelbreite oder Responsive-Umbau:** erst nach Klärung 400 vs. 450.
- **Polling-Intervall oder Transport ändern.**
- **Theme-Token-System erweitern:** nur bestehende Tokens; Kontrastprüfung ist ein Check.
- **„Ruhe-Zeile statt Liste"** (nur Zusammenfassung): das ist die Synology-Falle.

## Spätere Ausbaustufen (ROADMAP)

1. **Re-Render-Schonung** (Diff-Gate oder DOM-Morphing). Löst Fokus- und Tooltip-Verlust und ist Voraussetzung für alle Listen-Features. Bibliotheken statt Eigenbau, sobald die Liste wächst: `morphdom`, `idiomorph`, `lit-html`, `uhtml`. Lizenzen vor Einsatz prüfen.
2. **„Fertig"-Gruppe, Filter/Segmente** und Leeren-Semantik mit Bestätigung.
3. **Nachtfenster-Vorschau** („7 Filme ab 02:00 Uhr, etwa 2 h") — braucht Durchsatzdaten vom Backend.
4. **Film-zentrierte Gruppierung**, falls derselbe Film mehrfach in der Warteschlange stehen kann.
5. **Bulk-Aktionen und Reihenfolge** (`SortableJS`, Lizenz prüfen) — nur wenn das Backend Reihenfolge kann.
6. **SSE/WebSocket statt Polling** — nur wenn das Diff-Gate nicht reicht.

## Anonymisierte advocatus-Welle (später)

1. **Bedarfsprüfung ohne Absicht:** Eingabe sind nur der PII-freie Ist-Screenshot und drei Aufgaben („Was brauchst du für eine Entscheidung? Was ist Lärm? Was fehlt?"), ohne Dossier-Lösungen und ohne Alex-Zitat. Ausgabe: pro Karte drei nötige und drei störende Informationen. Ergebnis wird mit dem MVP abgeglichen.
2. **Gegenrede zur Gruppierung:** Eingabe sind Ist- und MVP-Ansicht als Screenshot plus die zwei Regeln (Sichtbarkeitsliste, Leeren-Semantik), ohne Code und ohne Sitzungsverlauf. Ausgabe: maximal fünf Fehlszenarien mit Auslöser, Folge und Gegenmaßnahme. Keine Codevorschläge, jeder Befund nennt die Bildregion.

## Offene Fragen & Prüfhinweise für den Bauplan

- **Leeren:** Welcher Endpunkt, welcher Filter, gibt es eine Bestätigung? Bitte am Code prüfen.
- **Panelbreite:** 400 (Briefing) oder 450 (CSS-Stichprobe)? Der Screenshot ist etwa 1200 px breit, das Panel nimmt rund drei Viertel ein — bei Faktor 2 wären das etwa 450 CSS-px. Das ist eine grobe Schätzung, kein Beleg. Layout muss mit beiden Breiten funktionieren.
- **Re-Render:** `renderQueue` baut die Liste vollständig neu (`:11651`). Wird bei jedem 2-Sekunden-Tick gerendert, auch wenn sich nichts geändert hat? Falls ja, verlieren Tastatur-Fokus und native Tooltips ihren Träger.
- **Backend-`message`:** Enthält sie bei Sekundärstatus je etwas Eigenes, das nicht in `wait_reason` steht? Davon hängt ab, ob das Frontend sie unterdrücken darf.
- **Themes:** In welchen der fünf Themes fallen `--accent` und `--success` zusammen? Existieren kontrastfeste Status-Tokens, oder nur Roh-Tokens?
- **Mehrfachkarten:** Im Screenshot stehen zwei Karten mit offenbar gleichem Titel in verschiedenen Zuständen. Sind das zwei Aufträge zum selben Film? Ein reiner Titel in der Kompaktzeile wäre dann mehrdeutig.
- **Reihenfolge:** Gibt es ein Feld für „wer kommt als Nächstes"? Ohne dieses sollte die Wartegruppe keine Reihenfolge suggerieren.
- **`auth_required`:** Nennt die Meldung das betroffene Ziel, oder geht diese Information mit dem Pipelineblock verloren?
- **Buttons:** Wie groß sind die Aktions-Buttons heute in CSS-px? Relevant, falls Icon-Buttons geplant werden.

## Offener Informationsbedarf

- `[scout] benötigt: PII-freier Screenshot eines echten Nachtfenster-Stapels (5–15 wartende Karten) unter docs/sessions/2027-01-02-warteschlange-ui-klarheit/screenshots/` — erst daran lässt sich prüfen, ob die Kompaktzeile auch aufgeklappt reicht.
- `[scout] benötigt: Lizenzfakten zu morphdom, idiomorph, lit-html, uhtml und SortableJS` — nicht aus dem Gedächtnis.
- `[scout] benötigt: Screenshot des hellen Themes und des forced-colors-Modus mit den neuen Glyphen` — erst nach dem Bau.

## Aufruf 2 (Scout gezielt fortsetzen (@scout subagent) · ses_d29dd4bc0ffeC8GYoplPrCDqln · opencode-go/minimax-m4)

## Dossier-Abschluss — Warteschlange-UI-Klarheit (Rolle: Informationsbedarf-Melder)

**Kurzfazit:** Die drei Screenshots bestätigen den Kern der Beratung und verschieben eine Sache: Der Kontrastfehler im Light-Theme ist kein Feinschliff, sondern nimmt dem Fehlerpfad die einzige Handlungsmöglichkeit — er gehört in den MVP. Die Dichte bei 8 wartenden Jobs entsteht durch Inhalte, die bei allen 8 Karten identisch sind, nicht durch die Render-Strategie — deshalb ist die gruppierte, kompakte Warteschlange der richtige MVP und Re-render-Schonung die richtige spätere Stufe. Von meinen früheren Info-Anforderungen ist alles Entscheidungsrelevante erledigt. Es bleiben zwei Host-Codeprüfungen, kein Scout-Bedarf.

Grundlage: die drei genannten Screenshots (selbst angesehen). Kein Code gelesen, keine Datei geändert.

## 1. Screenshot-Befunde

**Batch (04, 8 synthetische Nachtfenster-Jobs, dunkel)**
- Der obere Balken nennt „8 wartend · Ab 02:00 Uhr". Darunter stehen 4 Karten vollständig (Film 8–5), Film 4 ist angeschnitten (Titel, Meta, Balken, Pipeline sichtbar, Aktionszeile abgeschnitten) → die „ca. 4,5 Karten" bestätigen sich. 3 der 8 Jobs liegen komplett außerhalb des Viewports, ohne Hinweis am Listenende.
- Pro wartender Karte: Titel + zweizeiliges Badge („HAUPTSPUR / FERTIG"), 2 Meta-Zeilen, Balken, 4-stufige Pipeline, 3 Buttons. Beide Meta-Zeilen und die Pipeline sind bei allen 8 Karten wortgleich.
- Der Balken ist bei allen 8 Karten identisch lang (wirkt zu ≈60 % gefüllt) und ist damit länger als der des aktiven Jobs (24 % in 02/03): Ein wartender Job sieht „weiter fortgeschritten" aus als ein laufender.
- Der Pending-Schritt („Auf pCloud speichern") trägt einen sehr hellen Punkt und zieht damit die Aufmerksamkeit auf den passivsten Schritt.
- Panelbreite ≈450 px (linke Kante ≈x=630 einer 1080-px-Aufnahme), deckungsgleich mit `style.css:2514`. Die genannten 400 px stammen nicht aus diesen Aufnahmen → für den MVP irrelevant, nur für pixelgenaue Vorgaben zu klären.

**Light (02)**
- Praktisch unsichtbar (heller Text/helles Icon auf hellem Grund): „Leeren" und Schließen-X im Kopf, die Karten-Buttons „Jetzt hochladen", „Pausieren", „Upload wiederholen", „Task wiederholen", die Beschriftung des Konvertierungs-Schritts und der Pending-Punkt. Lesbar bleiben die roten „Abbrechen"-Buttons und die Statusfarben.
- Verschärfend: Die Buttons im oberen Balken („Uploads pausieren", „Alle jetzt starten", „Einstellungen") sind gut lesbar. Es betrifft also eine bestimmte Button-Variante in den Karten, nicht alle.
- Konsequenz: Im Light-Theme hat ein fehlgeschlagener Job keine erkennbare Handlungsmöglichkeit — ein Fehlerpfad-Defekt, kein Politur-Thema.
- Ob „Jetzt hochladen"/„Pausieren" dort wirklich disabled oder nur kontrastarm sind, ist aus der Aufnahme nicht entscheidbar (siehe Prüfauftrag 1).

**Amber (03)**
- Waiting-Balken (blass-cremefarben) und Active-Balken (gesättigtes Amber) liegen in derselben Farbfamilie, ebenso die Nav-Akzentfarbe. Ein wartender Job liest sich dadurch als „läuft".
- Trennend wirken heute schon Form-Unterschiede: Der aktive Job hat eine zusätzliche Meta-Zeile mit Prozent + Rate, einen kürzeren, sich füllenden Balken, einen hervorgehobenen Schritt 4 mit Prozent und nur zwei statt drei Buttons. Die Trennung hängt also nicht allein an der Farbe; der Farbanteil ist trotzdem zu bereinigen (wartend = neutral, aktiv = Akzent).

**Übergreifend (alle drei)**
- Titel/Badge-Kollision: Lange Titel laufen ohne Abstand und ohne Ellipse in das Badge („…Ein sehr langer Filmtitel" + „ABGESCHLOSSEN"); Badges umbrechen auf zwei Zeilen und schmalern den Titelbereich.
- Redundanz: Badge „HAUPTSPUR FERTIG" + Meta „Hauptspur fertig — …"; Schritt-3-Titel „Auf NAS speichern" + Status „Auf NAS gespeichert"; bei aktiven Jobs steht das Prozent doppelt (Meta-Zeile und Schritt 4).
- „Leeren" sieht in allen drei Aufnahmen gleich aus, auch bei 8 wartenden und 0 fertigen Jobs — ein Knopf ohne Wirkung, ohne Hinweis. Laut Code löscht er done/error/cancelled; das Label deckt das nicht ab.
- Der Konvertierungs-Schritt bleibt in allen fünf gezeigten Zuständen grau mit „—" — entweder für diese Jobtypen generell inert oder ein Artefakt der Beispieldaten. Nicht entscheidungsblockierend, aber ein Hinweis, dass die volle Pipeline in der Warteschlange wenig Information trägt.

## 2. Erledigte Info-Anforderungen

- **Screenshots 5–15 Jobs:** erledigt — 04 (8 synthetische Nachtfenster-Jobs, PII-frei) plus 02/03 (echte lokale Themes, PII-frei).
- **Lizenzen optionaler Bibliotheken:** erledigt — morphdom MIT, idiomorph 0BSD, lit/lit-html BSD-3-Clause, uhtml ISC, SortableJS MIT; vorhandene Inline-Lucide-SVGs ISC. Bestätigt: keine neue Abhängigkeit für den MVP.
- **„Leeren"-Semantik:** erledigt — Dialog vorhanden (`app.js:11274–11291`), API ruft `clear_finished_jobs` (`queue_api.py:1046–1052`), löscht nur done/error/cancelled, lässt aktive + sekundäre Status bestehen (`jobs.py:18–26`, `1691–1705`). Zwei Folgen für den Bauplan: Das Label muss Fehler/Abgebrochene mit einschließen, sonst überrascht der Dialog. Und wartende Jobs (sekundärer Status) überleben „Leeren" — die Gruppe darf sich nicht darauf verlassen, dass „Leeren" sie aufräumt.
- **Theme-Kontrast:** erledigt (02/03, plus Dark-Referenz 04).
- **Poll-/Render-Fakten:** erledigt — 2-s-`setInterval` (`app.js:11294`), kompletter Listen-Rebuild (`app.js:11651ff`), Kopf (`app.js:11910–11925`), Karten-Renderer (`secondary_queue_ui.js:217–303`), oberer Balken (`:305–394`), Pipeline (`app.js:11756ff`).
- **Panelbreite:** für die Entscheidung erledigt (siehe oben); die 400-px-Angabe bleibt als Notiz.

## 3. MVP vs. ROADMAP

**MVP-Kern (ohne neue Abhängigkeit)**
1. Wartende Jobs als eigene Gruppe mit Kopf „Wartend (8) · ab 02:00 Uhr" und kompakten Zeilen (Titel, Badge, Aktionen) — ohne Meta-Duplikate, ohne volle Pipeline, ohne anteiligen Balken. Aktive, fehlgeschlagene und abgebrochene Karten bleiben vollständig und unklappbar; nichts Aktives, kein Fehler und nichts Auth-bezogenes wird verborgen.
2. Klappzustand übersteht den 2-s-Poll: Zustand im Speicher halten und nach jedem Rebuild neu anwenden; zusätzlich Rebuild überspringen, wenn sich die Nutzlast nicht geändert hat.
3. Kontrast/Theme-Tokens als Fehlerpfad-Reparatur (Light-Theme-Sekundärbuttons, „Leeren", Schließen-X, Pending-Marker; wartend = neutral vs. aktiv = Akzent). Forced-colors darf nicht brechen.

**(a) Quick Wins mit sofort hohem Hebel**
- Titel/Badge: Abstand, Ellipse, Badge ohne Umbruch (oder feste Mindestbreite).
- Redundanz raus: Badge ↔ Meta-Zeile, Schritt-Titel ↔ Status, doppeltes Prozent.
- „Leeren": Label + Anzahl („Fertige & Fehler leeren (3)"), bei 0 done/error/cancelled deaktiviert — nicht ausgeblendet, Fehler dürfen nie verschwinden.
- Pending-Marker nicht auf einen gefüllten Punkt verlassen (im Dark-Theme sehr hell, im Light-Theme unsichtbar) — Form/Label trägt den Zustand.
- Rebuild-Guard: Signatur der Nutzlast vergleichen, bei Gleichheit das DOM nicht anfassen. Billigste Absicherung gegen Fokus-/Hover-Verlust und macht den Klappzustand im Ruhezustand trivial stabil.

**(b) Spätere Ausbaustufen (ROADMAP)**
- Re-render-Schonung durch gezieltes DOM-Patching statt Voll-Rebuild: etabliert sind morphdom (MIT) oder idiomorph (0BSD); für einen Wechsel zu Templates lit-html (BSD-3-Clause) oder uhtml (ISC). Erst nach dem MVP, wenn der Rebuild nachweislich stört.
- Fertig-Gruppe (abgeschlossen/fehlgeschlagen/abgebrochen) mit Anzahl und Klappen.
- ETA/Countdown für das Zeitfenster (Start ist bekannt: „ab 02:00 Uhr"); eine echte Reihenfolge-ETA bräuchte Backend-Logik.
- Bulk-Aktionen je Gruppe; Umsortieren/Priorisieren mit SortableJS (MIT) — nur wenn das Backend eine Reihenfolge kennt.
- Klappzustand über Reloads persistieren; Virtualisierung bei dreistelligen Jobzahlen (Bibliothek/Lizenz vor Einsatz prüfen).

**Alternative Wege — Empfehlung: Weg A**
- **A (empfohlen):** Gruppe offen, kompakte Zeilen, Position unverändert. Begründung: Alle 8 Zeilen passen ohne Scrollen, keine Information verschwindet, die Scan-Reihenfolge ändert sich nicht. Trade-off: Der aktive Job rückt um die Zeilenhöhe nach unten; reversibel.
- **B:** Gruppe bei >3 wartenden Jobs standardmäßig eingeklappt, Kopf trägt Anzahl + „Alle jetzt starten". Kleinerer Fußabdruck, aber Einzeljobs erst nach Klick sichtbar — widerspricht der „nichts verstecken"-Leitlinie im Normalfall.
- **C (radikal):** Pipeline in der Warteschlange grundsätzlich nicht anzeigen, nur in einer Detailansicht; alle Zustände als einzeilige Zeilen. Größter Dichtegewinn für alle Zustände, aber Verlust des Pipeline-Überblicks — größerer Eingriff als der Auftrag.

**Entscheidung für Alex:** MVP-Kern wie oben mit Weg A? Und: Kontrastfix in den MVP (empfohlen) oder als eigener Schritt?

## 4. Offene Fragen & Prüfhinweise für den Bauplan — die zwei wichtigsten Host-Checks

1. **Light-Theme:** Sind „Jetzt hochladen"/„Pausieren"/„Upload wiederholen"/„Task wiederholen"/„Leeren" dort tatsächlich disabled oder nur kontrastarm? Und welche Werte erzeugen die Unsichtbarkeit — Theme-Tokens pro Theme oder hartcodierte Farben (genannt wurde ein hartcodiertes Dark-Pipeline-Grau)? Davon hängt ab, ob der Kontrastfix ein kleiner Token-Tausch oder ein breiter Eingriff in 5 Themes + forced-colors ist. Bitte am Code prüfen.
2. **Poll/Rebuild:** Enthält die Nutzlast Felder, die sich alle 2 s ändern, auch wenn sich für den Nutzer nichts ändert (Zeitstempel, Fortschritt wartender Jobs)? Und gibt es einen Zustandshalter, an den der Klappzustand andocken kann (Modulvariable, `data-*`, delegierter Klick-Handler am Container)? Davon hängt ab, ob der Rebuild-Guard im Wartefall überhaupt greift und wie billig die Zustandssicherung wird.

Nicht blockierend: Was der ≈60-%-Balken wartender Jobs bedeutet; ob der obere Balken beim Scrollen klebt; ob der Konvertierungs-Schritt generell inert ist.

## 5. Advocatus-Welle (anonymisiert, 2 Vorschläge)

1. **„Warteschlange mit N identischen wartenden Jobs":** Der Advocatus soll die stärksten Gegenargumente gegen Kompaktierung/Gruppierung liefern und zwei Fehlerfälle entscheiden: (i) Ein Job in einer eingeklappten Gruppe wechselt den Zustand (wartend → aktiv/Fehler) — verlässt er die Gruppe, klappt sie auf? (ii) Der Zustand übersteht einen 2-s-Voll-Rebuild. Antwortformat: ja/nein-Empfehlung plus kleinste UI, die beide Fälle abdeckt.
2. **„Panel mit fünf Themes + forced-colors":** Sekundärbuttons und Pending-Marker sind im hellen Theme nahezu unsichtbar, der Warte-Indikator teilt die Farbfamilie mit dem Aktiv-Akzent. Der Advocatus soll entscheiden: (a) Tokens je Theme reparieren oder (b) ein semantisches Paar (wartend vs. aktiv) mit nicht-farbiger Unterscheidung ableiten — und die kleinste Änderung nennen, die in allen Themes und forced-colors hält, ohne neue Farben einzuführen.

## 6. Offener Informationsbedarf

`Kein zwingender Informationsbedarf`

Optional für die Abnahme, nicht entscheidungsrelevant: `[scout] benötigt: je 1 Screenshot der Warteschlange im Light-Theme nach dem Token-Fix sowie im forced-colors-Modus`
