# Rohoutput — produktberater

> Kreativteam-Lauf `beratung`, ROADMAP #119 Option 3, 2026-12-18. Ungekürzter Rohoutput des Subagenten `produktberater` (Task ses_d77640b3cffeNZvmwL5VEMBdin). Kontext: verifiziertes Faktenpaket + `marktrecherche.md` im selben Ordner.

---

# Produktgutachten: Sammlungen-Picker-UX (Option 3)

## 1. Kopfzeile & Eingabefeld: Klarheit ohne Klick

**Empfehlung:**

**Label:** `"Sammlungen"` (bleibt) — aber mit einzeiliger Feldhilfe direkt darunter:
`"Vorhandene Sammlung wählen, nach Name suchen oder neu anlegen."`

**Begründung:** Das Label allein sagt nicht, *was* man hier tut; die Feldhilfe (persistent, nicht nur im Placeholder) beantwortet die Frage „Was kann ich hier?" bevor der Nutzer klickt — genau die Beobachtung bei *Stop! That! Train!*.

**Platzhalter:** `"Sammlung suchen oder neu anlegen… ▾"` (▾-Chevron fest im Placeholder oder als visuelles Suffix am Eingabefeld)

**Begründung:** Der ▾-Chevron signalisiert sofort „hier klappt eine Liste auf" (Carbon/Material/Linear-Standard); der aktuelle Placeholder ohne ▾ wirkt wie ein reines Textfeld.

**Button „Sammlungen verwalten…"** → umbenennen in `"Sammlungen bearbeiten…"` (Tooltip: `"Namen ändern, zusammenlegen oder löschen"`)

**Begründung:** „Verwalten" ist vage; „bearbeiten" + Tooltip sagt konkret, was passiert (Rename/Merge/Delete), ohne den Button zu überladen.

**Button „Schlagwörter & Zuordnung (N)…"** → **Text NICHT ändern** (Test-Assertion Z.70), aber Tooltip ergänzen: `"Regeln für automatische Sammlungsvorschläge ansehen und bearbeiten"`

**Begründung:** Der Button-Text ist testabgesichert; der Tooltip erklärt den Zweck für Nutzer, die nicht wissen, was „Schlagwörter & Zuordnung" bedeutet.

**Visuelle Gruppierung:** Die zwei Sekundär-Buttons (bearbeiten + Schlagwörter) in **eine** Zeile rechts vom Label stellen, nicht übereinander gestapelt — reduziert visuelles Rauschen.

---

## 2. Themen-Impuls-Chips bei leeren Stufen 1/2

**Empfehlung:**

**Chip-Texte (max. 3):** Statt Roh-Tags (`train`) thematische deutsche Begriffe:
- `"Zug & Eisenbahn"` (aus `train · Zug`)
- `"Reise & Abenteuer"` (thematisch zu *Stop! That! Train!*)
- `"Action & Spannung"` (Fallback, wenn nur Gattung bekannt)

**Begründung:** Roh-Tags wie „train" führen zu Missverständnissen (Alex könnte „train" als Sammlungsname übernehmen); deutsche Themenbegriffe sind selbsterklärend und passen zur bestehenden Begleitwort-Logik.

**Klick-Aktion:** Impuls-Chips öffnen **NICHT** den Anlage-POST, sondern den **„Neue Sammlung anlegen"-Dialog** mit dem Themenbegriff als Vorausfüllung (z.B. `"Zug & Eisenbahn"` im Namensfeld, nicht `"train"`).

**Begründung:** Der aktuelle Chip-Klick (direkter POST) ist für Impuls-Chips gefährlich — Alex würde unbeabsichtigt Sammlungen mit Roh-Tag-Namen anlegen; der Dialog gibt Kontrolle zurück.

**Visuelle Kennzeichnung:** Impuls-Chips mit anderer Hintergrundfarbe (z.B. hellgrau statt blau) + kleinem Präfix `"Thema:"` → `"Thema: Zug & Eisenbahn"`

**Begründung:** Verwechslungsgefahr mit bestehenden Sammlungs-Chips (die direkt zuweisen) muss visuell unmöglich sein; das Präfix „Thema:" signalisiert „das ist ein Vorschlag, keine fertige Sammlung".

**Test-Konsequenz:** Neue Chip-Klasse `.mw-collection-impulse-chip` (nicht `.mw-collection-suggest-chip`), damit roadmap_114 Z.67–68 nicht brechen.

---

## 3. „Film-Querschnitt"-Knopf je Schlagwort

**Empfehlung:**

**Button-Text:** `"Film-Beispiele ▾"` (nicht „Querschnitt" — zu technisch, nicht „Filme zeigen" — zu vage)

**Begründung:** „Film-Beispiele" sagt einem Nicht-Techniker exakt, was kommt (eine Liste von Filmen als Beleg, ob das Schlagwort passt); „Querschnitt" ist Datenbank-Jargon.

**Überschrift über der Liste:** `"Beliebte Filme mit diesem Schlagwort:"`

**Begründung:** „Beliebte Filme" signalisiert Kurierung (nicht Vollständigkeit), „mit diesem Schlagwort" erklärt den Bezug.

**Bei 0 Treffern:** `"Keine Beispiel-Filme gefunden. Das Schlagwort ist selten oder sehr speziell."`

**Begründung:** Erklärt den Zustand in Alltagssprache, ohne technische Details (TMDb-Key fehlt, API-Fehler); gibt Alex eine Einschätzung („speziell" = vorsichtig verwenden).

**Bei fehlendem TMDb-Key oder Fehler:** `"Film-Beispiele konnten nicht geladen werden."` (kein technischer Grund, kein Retry-Button — Alex kann es später erneut versuchen)

**Begründung:** Fehlermeldungen sollten nicht technisch sein (Alex weiß nicht, was ein TMDb-Key ist); ein Retry-Button würde die UI überladen, da die Liste optional ist.

**Listenformat:** Max. 6 Filme, je Eintrag `"Titel (Jahr)"` — z.B. `"Train to Busan (2016)"`, `"Contagion (2011)"`

**Begründung:** Titel + Jahr ist die Letterboxd/TMDb-Standardanzeige; 6 Filme reichen für eine Einschätzung (mehr = Scrollen nötig, weniger = zu dünn).

---

## 4. Regel-Editor: Labels, Hinweis, Recherche-Links

**Empfehlung:**

**Label statt „Schlagwörter (Stufe 1 — TMDb / TVDB):":**
`"Internationale Schlagwörter (Englisch):"`

**Begründung:** „TMDb / TVDB" sind für Alex bedeutungslos; „International" + „Englisch" sagt, was er wissen muss (auf Englisch suchen, weil die Datenbanken englisch sind).

**Label statt „Deutsche Begleitworte (Stufe 2 — Titel & Handlung):":**
`"Deutsche Wörter aus Titel & Beschreibung:"`

**Begründung:** „Begleitworte" ist unklar; „Wörter aus Titel & Beschreibung" sagt exakt, woher sie kommen.

**1-Zeilen-Hinweis (über dem Suchfeld, persistent):**
`"Tipp: Auf Englisch suchen (z.B. 'zombie'), mehrere Begriffe mit Komma trennen — live-Suche ab 2 Zeichen."`

**Begründung:** Adressiert alle drei Beobachtungen (Englisch-Hinweis, Komma-Trick, Live-Suche) in einem Satz; „live-Suche ab 2 Zeichen" erklärt das Verhalten, ohne technisch zu sein.

**Recherche-Links (im Stil „FSK suchen ↗"):**
- `"Schlagwörter auf TMDb suchen ↗"` (öffnet `https://www.themoviedb.org/keyword` in neuem Tab)
- `"Verwandte Begriffe auf Google suchen ↗"` (öffnet `https://www.google.com/search?q=<sammelungsname>+keywords` in neuem Tab)

**Begründung:** Beide Links geben Alex eine Escape-Route, wenn die interne Suche nicht weiterhilft (Beobachtung 2: „warum werden keine sachnahen Vorschläge gemacht?"); der Google-Link mit vorbefülltem Sammlungsnamen spart Tipparbeit.

**Überladung verhindern:** Die zwei Recherche-Links **nur** anzeigen, wenn der Regel-Editor für eine bestehende Sammlung geöffnet ist (nicht im leeren Zustand); so bleiben sie sichtbar, wenn Alex sie braucht, aber stören nicht beim ersten Anlegen.

**Begründung:** Im leeren Zustand gibt es keinen Sammlungsnamen für die Google-Suche; die Links wären funktionslos oder müssten leer bleiben (schlechte UX).

---

## 5. Wildwuchsschutz: Produktregeln für Option 3

**Empfehlung:**

**Max. Impuls-Chips:** 3 (harte Obergrenze, nicht konfigurierbar)

**Begründung:** Mehr Chips = Entscheidungsüberlastung; 3 reichen für die häufigsten Themen (Hauptthema, Nebenthema, Gattung).

**Kein Auto-Anlegen:** Impuls-Chips lösen **niemals** einen direkten POST aus; immer erst den Dialog öffnen (siehe Abschnitt 2).

**Begründung:** Alex' Beobachtung („Man kann das gar nicht so prüfen") zeigt, dass er vor dem Anlegen eine Qualitätskontrolle will; der Dialog erzwingt einen Moment zum Nachdenken.

**Namensqualität bei „+ Neue Sammlung" mit Roh-Tag:** Wenn der Dialog mit einem Roh-Tag wie `"train"` vorausgefüllt würde, stattdessen die deutsche Übersetzung aus `TAG_DE_HINTS` nehmen (`"Zug & Eisenbahn"`) — oder, falls nicht vorhanden, den Roh-Tag zeigen + Hinweis `"Dieser Name ist sehr kurz. Erwägen Sie einen aussagekräftigeren Namen wie 'Zug & Eisenbahn'."`

**Begründung:** Roh-Tags als Sammlungsnamen führen zu Wildwuchs (Sammlungen namens „train", „zombie", „disaster" statt deutscher Themenbegriffe); der Hinweis ist sanft, nicht blockierend.

**Beschreibung als Signalquelle:** **NICHT jetzt** (ROADMAP) — die Beschreibungsauswertung (`suggest_rules_for_collection` ignoriert sie aktuell) ist eine größere Änderung, die erst nach Option 3 kommen sollte.

**Begründung:** Option 3 soll die *Kurierungs-Ergonomie* verbessern (Picker, Regel-Editor, Querschnitt), nicht die *Automatik* ausbauen; Beschreibungsauswertung ist ein eigenes Feature mit eigenen Tests.

**Weitere Wildwuchsschutz-Regeln:**
- Sammlungsnamen: min. 3 Zeichen, max. 80 Zeichen (bereits API-seitig durchgesetzt)
- Keine Sonderzeichen außer Bindestrich, Apostroph, Punkt (Vermeidung von „Zug!", „Train@DB")
- Duplikat-Prüfung: Wenn eine Sammlung namens „Züge" bereits existiert und Alex „Zug" anlegen will → Hinweis `"Es gibt bereits eine Sammlung 'Züge'. Trotzdem anlegen?"`

**Begründung:** Die API prüft nur `if_exists:"return"`, aber nicht ähnliche Namen; der Hinweis verhindert versehentliche Duplikate.

---

## 6. Unsicherheiten & offene Punkte (für „Offene Fragen & Prüfhinweise")

**Was ich NICHT entscheiden kann:**

1. **Exakte Klick-Aktion der Impuls-Chips:** Ich empfehle den „Neue Sammlung anlegen"-Dialog, aber ob der Dialog *sofort* öffnet oder erst eine Bestätigung zeigt („Thema 'Zug & Eisenbahn' als neue Sammlung anlegen?") — das hängt davon ab, wie viel „Schutz" Alex will. **Bitte am Code prüfen, ob der bestehende „+ Neue Sammlung"-Dialog (aus dem Schlagwort-Fenster) wiederverwendbar ist oder ob ein neuer Dialog nötig ist.**

2. **Test-Assertion für „Schlagwörter & Zuordnung (N)…":** Z.70 assertiert den Button-Text wörtlich. Ich empfehle, den Text *nicht* zu ändern, aber falls Alex ihn dennoch ändern will: **Testanpassung nötig (Z.70 + alle anderen Assertions, die den Button-Text prüfen).**

3. **Film-Beispiele-Liste: Sortierung?** Ich empfehle „beliebte Filme" (implizit: nach Popularität sortiert), aber ob TMDb die Daten nach `popularity`, `vote_average` oder `release_date` liefert — **bitte am Code prüfen, welches Sortierfeld die API verwendet.**

4. **Google-Suche-Link: URL-Template?** Ich schlage `https://www.google.com/search?q=<sammelungsname>+keywords` vor, aber ob das die besten Ergebnisse liefert oder ob ein spezifischerer Query nötig ist (z.B. `"<sammelungsname>" film keywords`) — **bitte im Handtest prüfen, welche Query die nützlichsten Ergebnisse liefert.**

5. **Impuls-Chip-Generierung: Woher kommen die Themen?** Ich schlage vor, `TAG_DE_HINTS` + `THEME_CATALOG` zu nutzen, aber ob das reicht (Beobachtung 2: „warum werden keine sachnahen Vorschläge gemacht?") — **bitte am Code prüfen, ob `suggest_rules_for_collection` für *Stop! That! Train!* überhaupt Themen-Impulse liefert oder ob eine neue Logik nötig ist.**

6. **Feldhilfe-Position:** Ich empfehle die Feldhilfe *unter* dem Eingabefeld (persistent), aber ob das visuell passt oder ob die Hilfe *über* dem Eingabefeld besser ist — **bitte im Handtest prüfen, welche Position natürlicher wirkt.**

7. **Recherche-Links: Sichtbarkeit?** Ich empfehle, sie nur bei bestehenden Sammlungen zu zeigen, aber ob das verwirrt (Alex könnte sie im leeren Zustand vermissen) — **bitte im Handtest prüfen, ob die Links im leeren Zustand nötig sind.**

---

## Dissens & Zielkonflikte

**Konflikt 1: „Klarheit ohne Klick" vs. „UI-Überladung"**
Alex will ohne Klick sehen, was möglich ist (Beobachtung 1), aber je mehr Buttons/Hinweise/Chips sichtbar sind, desto überladener wirkt die UI. **Mein Kompromiss:** Feldhilfe + ▾-Chevron für Klarheit, aber Recherche-Links nur bei Bedarf (bestehende Sammlung).

**Konflikt 2: „Impuls-Chips" vs. „Wildwuchsschutz"**
Impuls-Chips sollen Ideen geben (Beobachtung 2), aber jeder Chip ist eine potenzielle neue Sammlung. **Mein Kompromiss:** Impuls-Chips mit anderer Farbe + Präfix „Thema:" + Dialog-Pflicht (kein direkter POST).

**Konflikt 3: „Englisch-Hinweis" vs. „Deutsche UI"**
Die UI ist deutsch, aber die Schlagwort-Datenbanken sind englisch. **Mein Kompromiss:** Der Hinweis „auf Englisch suchen" ist explizit, aber die UI-Texte bleiben deutsch; die Recherche-Links (TMDb/Google) führen ins Englische, aber die Links selbst sind deutsch beschriftet.

---

## Zusammenfassung der priorisierten Änderungen

**Must-have (Option 3):**
1. ▾-Chevron am Eingabefeld + Feldhilfe darunter
2. Impuls-Chips (max. 3, deutsche Themenbegriffe, andere Farbe, Dialog-Pflicht)
3. „Film-Beispiele ▾"-Button je Schlagwort
4. Neue Labels im Regel-Editor („Internationale Schlagwörter", „Deutsche Wörter aus Titel & Beschreibung")
5. 1-Zeilen-Hinweis im Regel-Editor (Englisch + Komma + Live-Suche)
6. Recherche-Links (TMDb/Google) bei bestehenden Sammlungen

**Nice-to-have (ROADMAP):**
- Beschreibung als Signalquelle für `suggest_rules_for_collection`
- Duplikat-Prüfung bei ähnlichen Sammlungsnamen
- Sortierung der Film-Beispiele nach `vote_average` statt `popularity`

**Nicht jetzt:**
- Automatische Übersetzung aller Roh-Tags in deutsche Themenbegriffe (zu aufwändig, `TAG_DE_HINTS` ist unvollständig)
- Retry-Button bei fehlgeschlagenen Film-Beispielen
- Konfigurierbare Max-Anzahl der Impuls-Chips
