<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4e74b6adffezR3pc59MJSCuXg | Rolle: scout | Session: ses_d4e74289affeOuUzYrxR3W2zdx | Modell: opencode-go/minimax-m4 -->

## Gutachten: Kinder-Tags & Regeln (Modus beratung)

**Kurzfassung & Empfehlung.** Der Auftrag heißt „Tag-Regeln", der Nutzen ist aber nicht Automatisierung, sondern Gewissheit: *Was sieht mein Kind – und stimmt das?* Weil Emby-Whitelist und FSK UND-verknüpft sind, kann eine reine Tag-Regel nie Sicherheit versprechen; sie erzeugt Scheinsicherheit. Ich empfehle, das Vorhaben als **Kinderfreigabe mit Tags als Durchsetzungsmittel** zu bauen, nicht als Regelsystem: erst ein read-only **Freigabe-Check** (Tag ∧ FSK ∧ Kategorie plus „wartet auf Scan"), dann genau eine Schreibfunktion (Tags additiv ins NFO, aus der Kategorie abgeleitet), erst danach Regeln im engeren Sinn. Trade-off: kein allgemeiner Tag-Automat in dieser Runde. **Alex-Entscheidung:** Geht es um Kinderfreigabe (dann eng bauen) oder um allgemeine Tag-Automatisierung (dann sind Tag-Vokabular, Tag-UI und Bestandsmigration ein eigenes Vorhaben)?

### Was ich am Auftrag herausfordere

1. **Vierter Gruppierungsbegriff.** `sync_categories`, Sammlungen und Tags existieren bereits; die Sammlungsprofile haben deterministische Matcher (Tags/Terms/Medientyp/Genre-Ausschluss) samt Reverse-Index. Eine neue Regelschicht dupliziert das. Wiederverwendung statt eigener Bedingungssprache.
2. **Regeln sind dort gefährlich, wo sie automatisch entfernen** (Radarr-Falle) oder still umschreiben. Dauer-Automatik ist nur beim Intake vertretbar; der Bestand braucht Vorschau und Bestätigung.
3. **NFO ist dauerhaft, der Emby-Scan verzögert.** Eine UI, die „sofort sichtbar" verspricht, ist falsch. „Wartet auf Scan" muss ein sichtbarer Zustand sein, kein Fehler.
4. **Serien nicht flächig patchen.** Serienebene schreiben, Vererbung prüfen, Ausnahmen melden. `season.nfo` bleibt unangetastet (Cache-Risiko, fehlt oft).

### Leitbild: eine Entscheidung, drei Projektionen

Kategorie (NAS-Ziel) → Sammlung (Emby-Präsentation) → Tags + FSK (Mitglieder). Der Wizard fragt die Kategorie; alles andere ist abgeleitet. Der Check prüft die Kette und meldet die **erste** Abweichung. Tags treiben dabei **niemals** Dateiumzüge – Metadaten ändern keine Pfade.

### Kern (MVP)

- **Freigabe-Check (read-only)** als Filter im bestehenden Bibliothek-Werkzeug-Tab, drei Eimer: *Lücke* (Kategorie sagt Kinder, Tag fehlt), *Konflikt* (Tag gesetzt, FSK über der Kindergrenze), *Wartet* (NFO geschrieben, in Emby noch nicht angekommen). Kein Schreibzugriff, kein Risiko, sofort nützlich.
- **Kategorie → Tags als Mapping-Tabelle** neben den `sync_categories`. Eine Zeile pro Kategorie, keine Bedingungen, keine Prioritäten, keine Verschachtelung.
- **Ein Schreibpfad: NFO, additiv.** Tags im NFO-Patcher ergänzen (Roots existieren), nur hinzufügen, nie entfernen, idempotent. Emby-API-Push erst nach verifizierter 4.9.5.0-Payload.
- **Bulk „fehlende Tags ergänzen"** für den Bestand: Auswahl über Kategorie oder ein bestehendes Sammlungsprofil, Vorschau mit Abwahl, kein Entfernen.

Keine neue Abhängigkeit: vorhandene Module plus Standardbibliothek.

### (a) Quick Wins – klein, hoher Hebel

- **Freigabe-Statuszeile** im Zielkategorie-Schritt (Film Schritt 4, Serie Schritt 5): „FSK 6 · Tag `kind` wird gesetzt · kein Konflikt" – bzw. Warnung, wenn FSK über der Grenze liegt. Warnung beim Intake statt Regel beim Bulk.
- **„Wartet auf Scan"** als eigener Zustand in der Kontrollliste: ehrlich statt scheinbar fertig.
- **Run-Protokoll** je Bulk-Lauf (was, wann, welche Items) im vorhandenen Datenverzeichnis. Das ist Audit und zugleich Basis für Undo und Provenienz.
- **Idempotenz sichtbar machen:** „bereits vollständig" statt stummer Wiederholung.
- **Zählwert am Tab:** „Kinderfreigabe: 3 Konflikte". Ein Blick genügt.
- **Manuelle Emby-Tags als „manuell" kennzeichnen**, statt sie anzufassen.

### (b) Spätere Ausbaustufen (ROADMAP)

- **Provenienz + Undo:** Ledger der selbst geschriebenen Tags; „nur eigene Tags entfernen" und „letzten Lauf zurücknehmen". Erst damit darf das Werkzeug überhaupt etwas entfernen.
- **Emby-Durchsetzung:** gezielter Tag-Push, gezielter Scan, Ankunftsbestätigung. Vor Eigenbau prüfen, ob die vorhandene Worker-Mechanik das trägt; erst bei Bedarf `APScheduler` (Lizenz nicht verifiziert – vor Einsatz prüfen).
- **Regelumfang erweitern** (FSK-Spanne, Genre-Ausschluss, Terms) – ausschließlich als Auswahlfilter in der Bulk-Arbeitsliste, nicht als Dauer-Automat. Bibliothek statt Eigenbau, falls die vorhandenen Matcher nicht reichen: `json-rules-engine` (ISC, verifiziert) für JS-seitige Auswertung; `rapidfuzz` (MIT, verifiziert, Python ≥3.11) für Tippfehlertoleranz. Beides nur bei nachgewiesenem Bedarf, dann gepinnt.
- **„Was sieht mein Kind?"** – Vorschau aus Emby-Nutzerperspektive (read-only, braucht Leserechte auf Nutzerrichtlinien).
- **Mehrere Altersstufen** nur, wenn die FSK-Grenze des Kinderprofils nicht reicht; sonst genügt ein einziger Tag.
- **Sammlungen ableiten:** Sammlungsprofil aus der Kategorie erzeugen statt separat pflegen (heute Schritt 2 vs. Schritt 4/5 – das ist die eigentliche Driftquelle).
- **Ledger wächst:** `sqlite3` (Standardbibliothek) statt JSON, sobald mehrere Läufe und Undo dazukommen.

### Regelumfang – rein/raus

**Rein:** eine Mapping-Tabelle Kategorie→Tags; Auswahlfilter für Bulk; ein Tag-Name für Kinder (die FSK-Grenze macht die Altersstufe). **Raus:** Bedingungssprache, if/else, Prioritäten, Zeitpläne, Auto-Entfernen, Auto-Verschieben von Dateien, freie Tag-Texteingabe im Wizard, Regeln pro Episode.

### Wizard-Flow

Kein neuer Schritt. Die Entscheidung gehört in den Zielkategorie-Schritt, weil Kategorie und Freigabe dieselbe Frage sind: „wohin gehört das?". Tags erscheinen dort als sichtbare Konsequenz, nicht als eigenes Eingabefeld – freie Texteingabe ist der Anfang von Tippfehlern und Drift. Schritt 2 (Metadaten/Sammlungen) bleibt unberührt.

### Bulk & Kontrolle – elegant statt mächtig

- **Vorschau als Ergebnis statt als Diff:** „Nach dem Anwenden: +37 sichtbar, 0 Konflikte". Das ist die Frage, die ein Elternteil hat.
- **Drei Eimer, drei Aktionen:** Lücke → ergänzen (mit Vorschau); Konflikt → nur markieren, nie automatisch lösen; Wartet → Scan anstoßen.
- **Kein Entfernen im MVP.** Konflikte werden quarantäniert, nicht gelöscht.
- **Wiederholbar:** derselbe Lauf zweimal = keine Änderung.

### Radikale / unerwartete Wege

1. **Regel = Sammlungsprofil.** Kein neuer Regelbegriff: Der Matcher eines bestehenden Profils ist die Auswahl, die Aktion ist „Tag ergänzen". Der Reverse-Index liefert die Vorschau praktisch gratis.
2. **Nur FSK.** Wenn das Kinderprofil eine FSK-Grenze hat und alle Items eine FSK tragen, ist der Tag nur für Items ohne oder mit falscher FSK nötig. Prüfen, ob die Tag-Schicht überhaupt gebraucht wird – das wäre der größte Einfachheitsgewinn.
3. **Bibliothek statt Tag.** Wenn das Kinderprofil auf eine Bibliothek beschränkt werden kann und `sync_categories` ohnehin in Zielordner synct, ist „Kinder" = eine Kategorie = eine Bibliothek. Nachteil: ein Item liegt in genau einer Bibliothek, Umzug = Pfadwechsel. Tags erlauben Überlappung – das ist ihr eigentlicher Daseinsgrund.
4. **Freigabe-Stempel statt Automatik.** Regeln schlagen nur vor, bestätigt wird einzeln oder gesammelt. Für einen Ein-Personen-Haushalt reicht das oft – und es ist der sicherste Weg.

### Offene Fragen & Prüfhinweise für den Bauplan

- **Emby-Scan-Verhalten:** Überschreibt ein NFO-Rescan manuell in Emby gesetzte Tags, oder werden sie gemerged? Das entscheidet, ob NFO als einzige Quelle sicher ist und ob Provenienz Pflicht ist. Bitte mit **einem** Testitem prüfen, nicht annehmen.
- **Sichtbarkeitsmechanismus:** Welcher Emby-Mechanismus macht ein Item für das Kinderprofil sichtbar (Tag-Whitelist, Bibliothekszugriff, FSK-Grenze)? Bestimmt, ob ein Tag auf Serienebene genügt und ob ein Tag-Name reicht.
- **Payload 4.9.5.0** für gezieltes Tag-Add/Delete verifizieren, bevor irgendein Push geplant wird (das Dossier fordert es selbst).
- Prüfen, ob `gui/core/nfo_mutation.py` Tag-Elemente je Root unterschiedlich behandeln muss und ob der Processor fehlende `season.nfo` wirklich toleriert.
- Prüfen, ob Bibliothek-Werkzeug-Tab und FSK-Vorschau die drei Eimer ohne neue Seite tragen (Filter statt Ansicht).
- Prüfen, ob Sammlungsprofile ihre Ergebnismenge ohne Schreibzugriff liefern können (für die Vorschau).
- Zielrichtung für Alex: Kinderfreigabe oder allgemeine Tag-Automatisierung (siehe oben).

### Offener Informationsbedarf

- `[scout] benötigt:` 2–3 Screenshots – Bibliothek-Werkzeug-Tab, FSK-Vorschau, Zielkategorie-Schritt (Film und Serie). Ohne sie ist die Aussage „Filter im bestehenden Tab statt neuer Seite" und „eine Zeile in Schritt 4/5" nicht belastbar (Dichte, Platz, 5 Themes/AA).
- `[scout] benötigt:` Emby-Verhalten beim NFO-Rescan (Tags ersetzen oder mergen) – entscheidet über Schreibpfad und Provenienz.
- `[scout] benötigt:` Emby-Sichtbarkeitsmechanismus des Kinderprofils – entscheidet über Tag-Granularität und darüber, ob Alternative 2 oder 3 überhaupt trägt.

## Resume: offene Punkte beantwortet, Chancen aktualisiert

**Empfehlung (unverändert, aber jetzt belegt):** Kinderfreigabe statt Regelsystem. Die Live-Belege verschieben den Kern sogar noch weiter weg von Regeln: Der Engpass ist nicht „welche Items bekommen den Tag", sondern „welche Items sind fürs Kind trotz Tag unsichtbar". **Alex-Entscheidung bleibt:** Kinderfreigabe oder allgemeine Tag-Automatisierung? Die Belege stützen die Kinderfreigabe-Lesart.

### 1. Offene Punkte – Antwort und Konsequenz

| Offener Punkt | Beleg (4.9.5.0, reverted test) | Konsequenz |
|---|---|---|
| NFO-Scan: ersetzen oder mergen? | NFO-only wirkt bei **Bestands-Items nicht** (Default Refresh, Media/Updated); FullRefresh überschreibt NFO aus der DB. API `Items Tags/Add/Delete` → HTTP 204, ändert **nur** die angeforderten Tags, alle anderen bleiben | **Emby-API ist der Primärpfad für Bestand.** NFO ist nur Haltbarkeit. Kein Merge-/Überschreibrisiko für manuelle Tags auf dem API-Pfad → Radarr-Falle technisch ausgeschlossen, nicht nur per Policy |
| Sichtbarkeitsmechanismus | Tag-Whitelist **UND** FSK ≤ 12; **unrated wird geblockt**; Serien-Tag macht Serie/Staffeln/Folgen sichtbar; Folge mit FSK 16 bleibt gefiltert; BoxSet-Tag reicht nicht | **Ein Tag auf Serienebene genügt.** Keine Folgen-/Staffel-Tags, `season.nfo` für Sichtbarkeit irrelevant. Ein Tag-Name reicht, FSK macht die Altersgrenze. Ausnahme = Tag nicht setzen (per-Titel-Overrides existieren nicht und werden nicht gebraucht) |
| Payload 4.9.5.0 | Verifiziert | Push ist planbar – aber als **Add**, nie als „Tag-Set ersetzen" |
| NFO-Haltbarkeit | Nfo-Saver schreibt API-Tag-Edits zurück: **Film/Doku ja, Serie/Sammlung nein** | Filme: API genügt, Emby persistiert selbst. **Serien: NFO müssen wir selbst schreiben** (Haltbarkeit für Neuindex) – mit Zombie-Risiko (siehe Roadmap) |
| Trägt der Werkzeug-Tab die Kontrolle? | Screenshots: „Werkzeuge" ist ein **Starter** (NAS-Renaming-Tool, vier Direktwerkzeug-Karten, Ordnerwahl), keine Liste | Kontrolle als **neue Karte in „Manuelle Direktwerkzeuge"** im bestehenden Modal-Muster, nicht als neue Seite. Welche Liste die Items trägt, habe ich nicht gesehen (Übersicht/Aufräumen) |
| Bulk-Vorschau nötig? | Es **existiert bereits**: „FSK-Altersfreigabe: Stapeländerung" mit Geltungsbereich-Auswahl, Zielwert, Baum „Geplanter Zielzustand" mit `[FSK leer → FSK 6]`, Zählzeile „2 aktualisiert, 1 unverändert, 0 Fehler", zwei Schritten „Vorschau berechnen" → „Änderungen anwenden" | Meine Vorschau-Idee ist **bereits gebaut** – nicht neu erfinden, sondern als Muster übernehmen. Idempotenz („unverändert") ist schon Hausstil |
| Profile ohne Schreibzugriff? | Nicht beantwortet, aber entwertet: Der Geltungsbereich-Auswähler der FSK-Maske ist bereits eine Scoping-Quelle | Profile sind nur eine **optionale** Zusatzquelle, kein MVP-Bestandteil |

**Wichtigste neue Einsicht:** Weil unrated geblockt ist, ist die häufigste reale Panne nicht „Tag fehlt", sondern **„Tag da, trotzdem unsichtbar"** (FSK leer oder > 12). Ein frisch transferierter Kinderfilm ohne FSK bleibt fürs Kind unsichtbar – ohne Fehlermeldung. Und: die vorhandene FSK-Stapeländerung schreibt vermutlich NFO (Formulierung „Dateien werden aktualisiert", Ordner-Scope). Wenn das stimmt, ist sie für Bestands-Items **wirkungslos oder wird beim FullRefresh überschrieben**. Das ist die eine Prüfung, die die Sichtbarkeitszusage trägt.

### 2. Kern (MVP) – deutlich schlanker als zuvor

1. **Sichtbarkeits-Check, read-only, ohne Scope:** Alle Items mit dem Kinder-Tag abfragen und die zeigen, die das FSK-Gate nicht passieren (unrated, > 12, Serie mit einzelnen Folgen darüber). Eine Abfrage, keine Regel, keine Auswahl, kein Schreibzugriff – und der Teil, der echte Pannen findet.
2. **Tag ergänzen für Bestand über die API** (additiv, verifiziert, sofort wirksam). Nach dem Schreiben Tag zurücklesen und bestätigen – kein „wartet auf Scan" mehr nötig, der Zustand entfällt für diesen Pfad.
3. **Intake:** NFO-Tag beim Transfer (wirkt beim ersten Index) plus **eine Zeile in der Übersicht** (Schritt 4) und Warnung, wenn FSK leer oder > 12 ist. FSK ist in Schritt 2 bereits ein Feld mit „FSK suchen".
4. **Bulk im vorhandenen Maskenmuster:** Geltungsbereich wählen → Vorschau-Baum → Zählzeile → Anwenden. Nur ergänzen, idempotent, kein Entfernen.

### 3. (a) Quick Wins

- **Bestehende FSK-Vorschau um eine Ergebnisspalte erweitern:** „fürs Kind sichtbar: ja/nein" je Zeile. Macht aus der vorhandenen Maske die Sichtbarkeits-Vorschau – ohne neue Oberfläche.
- **Übersichtszeile im Wizard** (Schritt 4, wo schon „1 Video, 1 NFO, 2 Bilder · Sammlung: …" steht) um „· Kinderfreigabe: ja" ergänzen; Warnung bei FSK leer/> 12.
- **Neue Karte in „Manuelle Direktwerkzeuge"** statt neuer Seite – der Tab ist ein Starter, das Muster ist da.
- **Bestätigung nach dem Schreiben** (Rücklesen) und Zustand „bereits vollständig".
- **Run-Protokoll** je Lauf (JSON im vorhandenen Datenverzeichnis) – Audit und Undo-Basis.
- **Namensfalle meiden:** `match_tags`/`add_match_tag` sind TMDb-Sammlungs-Matching, nicht Kindersicherung – nicht in die Freigabelogik einhängen.

### 4. (b) ROADMAP

- **Provenienz + Undo:** Ledger der selbst gesetzten Tags; „nur eigene Tags entfernen". Muss **Emby und NFO** abdecken, sonst kommt ein entfernter Serien-Tag beim Neuindex aus dem NFO zurück (Zombie-Tag).
- **Serien-NFO-Schreibpfad** (kein Nfo-Saver) – nur als Haltbarkeit, mit dem Zombie-Vorbehalt.
- **„Was sieht mein Kind?"** – Vorschau aus Emby-Nutzerperspektive, read-only.
- **Kinder-Sammlung aus dem Tag ableiten** (Profil-Matcher auf Tags existiert). Sammlung bleibt Präsentation, nie Durchsetzung.
- **Sichtbarkeits-Kennzahl:** „Kinderprofil: 9 von 12 sichtbar" mit Grund je fehlendem Item – die einzige Zahl, die ein Elternteil braucht.
- **Ledger wächst:** `sqlite3` (Standardbibliothek). Auswahl-Fuzziness nur bei Bedarf: `rapidfuzz` (MIT, verifiziert), `json-rules-engine` (ISC, verifiziert).
- **Nicht geplant:** Altersstufen-Tags (FSK ≤ 12 erledigt das), per-Titel-Overrides, Auto-Entfernen, Auto-Verschieben.

### 5. Regelumfang und Verhältnis Kategorie/Sammlung/Tag

**Regeln im MVP: null.** Der Geltungsbereich-Auswähler der FSK-Maske ist die Auswahl, die Aktion ist „Tag ergänzen". Keine Bedingungen, keine Prioritäten, keine Zeitpläne. Auswahlfilter (FSK-Spanne, Genre-Ausschluss, Terms) kommen nur in die Arbeitsliste, nie als Dauer-Automat.

**Verhältnis:** Der Tag ist die Durchsetzung, die Sammlung ist Präsentation (BoxSet-Tag reicht nicht), die Kategorie ist **optional**. Eine Kinder-Kategorie anzulegen wäre praktisch (Ordner-Scope, Intake-Vorgabe), erzwingt aber eine Dateiort-Entscheidung; der Tag erlaubt Überlappung, die Kategorie nicht. Kategorie nicht zur Voraussetzung machen. Tags treiben weiterhin nie Dateiumzüge.

### 6. Radikale Wege: was wegfällt, was bleibt

- **„Nur FSK" – widerlegt.** Unrated wird geblockt, die Tag-Whitelist ist Pflicht. Die Idee überlebt nur als Einsicht: Die Regel fällt in sich zusammen, weil der Scope-Auswähler schon existiert.
- **„Bibliothek statt Tag" – widerlegt.** Der Mechanismus ist Tag-Whitelist, nicht Bibliothekszugriff.
- **„Regel = Sammlungsprofil" – bleibt**, aber als optionale Zusatzquelle; der Ordner-Scope der FSK-Maske ist der billigere Default.
- **„Freigabe-Stempel statt Automatik" – gestärkt.** Intake-Entscheidung plus Bulk-Scope-Anwendung, keine Dauer-Automatik.
- **Neu: „Sichtbarkeit als einzige Kennzahl"** (siehe Roadmap) – passt zur UND-Verknüpfung besser als jede Regel.

### 7. Offene Fragen & Prüfhinweise für den Bauplan

- **Schreibt die FSK-Stapeländerung nur NFO?** Falls ja, ist sie für Bestands-Items wirkungslos bzw. wird beim FullRefresh überschrieben – dann ist die Sichtbarkeitszusage ohne Korrektur nicht haltbar. Höchste Priorität.
- Welche bestehende Listenansicht (Übersicht/Aufräumen) trägt die Kontrolle? Nicht gesehen; Modal-Muster ist belegt.
- Screenshots sind Layout-Demos („synthetischer Beispiel-Film"); „Kinder" dort ist Beispiel-Daten, keine existierende Kategorie.
- `nfo_mutation.py`: Tag-Element nur für die Roots Film und Serie nötig (Serien-Tag genügt) – prüfen, ob der Patcher das hergibt.
- `emby_connector.py`/`emby_client.py`: Tag-Add als schmaler, additiver Aufruf; kein Tag-Set-Ersatz.
- Verhalten bei „NAS/Emby nicht erreichbar" (im Screenshot: NAS OFFLINE) – kein stilles Erfolgssignal.
- Zielrichtung für Alex (siehe oben) – weiterhin offen.

### Offener Informationsbedarf

Keine.
