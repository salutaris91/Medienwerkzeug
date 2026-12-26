<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4d88b4edffePsW3lfriDv2u0t | Rolle: produktberater | Session: ses_d4d8806faffe0uQjkI4F2Q5Goa | Modell: opencode-go/claude-haiku-5-5 -->

## Chancen-Einschätzung: Kinder-Tags, Schnell-Tags und Bulk-Werkzeug

**Kurzfazit:** Der Kern ist vernünftig geschnitten. Vorschau vor dem Schreiben, nur additive Änderungen und Tags statt automatischer Regeln halten die Wartung klein. Der größte offene Punkt ist, ob die Tag-Lösung neben den Altersgrenzen von Emby überhaupt gebraucht wird. Das solltest du vor weiterem Ausbau klären, nicht danach.

### 1. Alltagsnutzen für den Familienbetrieb

- **Neue Filme/Serien im Wizard:** Das Tag-Modal mit FSK-Hinweisen ist gut. Profile machen nur Vorschläge und setzen nichts automatisch. Das verhindert, dass ein falscher Tag still durchgeht. Der Nutzen ist real, weil du beim Hinzufügen direkt siehst, für welche Profile der Titel passt.
- **Bestandsfilme und -serien:** Hier liegt der eigentliche Alltagswert, denn die Bibliothek ist vermutlich größer als das, was neu dazukommt. Das Bulk-Werkzeug kann das leisten, aber nur über Sammlung, Kategorie oder Ordner. Das funktioniert gut, wenn deine Bibliothek ohnehin nach Kinder/Erwachsene sortiert ist. Wenn nicht, musst du pro Lauf aufwendig Ordner zusammensuchen.
- **Trockenlauf mit Zählern:** Das ist das wichtigste Vertrauenselement für Alex als Entscheider. Du siehst vor dem Schreiben, was passiert. Das ist Table Stakes für ein Werkzeug, das Tags in einer fremden Datenbank setzt, und ist vorhanden.

**Offen:** Wie groß ist die Bibliothek (Filme, Serien, Folgen)? Wie viele Batches à 200 wären nötig? Wie viele Titel haben überhaupt eine verlässliche FSK in Emby? Ohne diese Zahlen ist der Bestands-Aufwand nicht einschätzbar.

### 2. Kritische Frage zuerst: Bringt Emby das nicht schon mit?

Emby kennt nach meinem Wissensstand Nutzerprofile mit Altersgrenze und Tag-Sperren. Ob das auf deinem NAS-Stand und mit eurer Nutzerstruktur greift, habe ich nicht geprüft.

- Wenn Kinder eigene Emby-Nutzer mit Altersgrenze haben, ist die App-interne Tag-Lösung möglicherweise doppelt.
- Wenn die Kinder nicht über Emby-Nutzer schauen, sondern z. B. über Geräte oder Accounts ohne Profil, ist die Tag-Lösung dagegen der eigentliche Weg.

**Empfehlung:** Erst klären, welcher Weg für euch greift. Dann entscheiden, ob der Ausbau der Tag-Regeln sich lohnt.
**Deine Entscheidung:** Nutzt ihr heute Emby-Nutzerprofile mit Altersgrenze für die Kinder, oder sollen die Tags genau diese Funktion ersetzen?

### 3. Tag-2-Wartungslast

- **Additiver Apply:** Gut. Es gibt keine Automatik zum Entfernen. Der Preis: Ein Fehler muss von Hand in Emby zurückgenommen werden. Dafür fehlt bisher ein Hinweis im Dialog.
- **Profilpflege:** Ändert sich eine FSK-Grenze oder kommt ein neues Kinderprofil dazu, ist Nacharbeit nötig. Dafür sollte die Settings-Seite so klar sein, dass du nicht raten musst, welche Filme betroffen sind.
- **Zwei Wahrheiten für Serien:** Tags in Emby und Spiegelung in `tvshow.nfo` sind zwei Speicherorte. Ob sie sich bei späteren Scans oder Rescans gegenseitig überschreiben, ist offen. Bitte am Code prüfen, wie sich Emby beim Rescan verhält, sobald eine NFO geschrieben wurde.
- **Batch-Limit 200:** Bei größerer Bibliothek bedeutet das viele Läufe. Das ist aktuell nur ein Limit ohne Anleitung im Dialog.

### 4. Handtest-Stolpersteine (ohne aktuelle Screenshots)

Die vorhandenen Screenshots zeigen den Stand vor dem Feature. Zu Tagmodal und Bulk-Dialog kann ich deshalb nur begrenzt urteilen. Ein Screenshot oder kurzer Ablauf des aktuellen Stands wäre vor einer belastbaren UX-Einschätzung hilfreich.

Vorläufig erkennbare Stolpersteine:
- **Vorschau ≠ Apply:** Die UI übergibt aktuell keine `emby_ids`. Apply berechnet den Bereich deshalb neu. Wenn sich die Bibliothek zwischen Vorschau und Apply ändert, werden Titel getaggt, die du nicht gesehen hast. Das ist der wichtigste technische Punkt. Die Vorschau muss vor Apply frisch laufen, und der Dialog sollte das deutlich machen.
- **Trockenlauf-Begriff:** „Vorschau" reicht nicht. Der Button sollte klar sagen, dass noch nichts geschrieben wurde.
- **Zähler nach Apply:** Ob die Read-back-Ergebnisse (erfolgreich / fehlgeschlagen / übersprungen) klar sichtbar sind, ist vor dem Handtest zu prüfen.
- **Tag-Namen:** Umlaute und Schreibweise von Tags sollten einheitlich sein, sonst entstehen doppelte Tags. Bitte prüfen, wie Namen normalisiert werden.

### 5. Quick Wins (max. 3)

1. **UI übergibt die Vorschau-IDs an Apply (`emby_ids`).** Die API kann das schon. Das schließt die Lücke aus Abschnitt 4. Klein, sicherheitsrelevant, nur Frontend-Anbindung. Aufwand gering.
2. **Hinweis im Dialog: „Rücknahme nur manuell in Emby".** Ein Satz, der Fehlschläge entschärft.
3. **Sichtbarer Batch-Hinweis bei mehr als 200 Treffern** („Es werden 200 von N verarbeitet, erneut starten für den Rest"). Verhindert Verwirrung bei großen Sammlungen.

### 6. Ballast (aktuell nicht bauen)

- **Regel-Filter für Genre, Ausschlüsse, Laufzeit (Duration):** Die Metadaten sind dafür vermutlich zu lückenhaft, und Regeln werden schnell schwer nachvollziehbar. Duration ist für Altersfragen ohnehin kein sinnvolles Kriterium. Veto.
- **Checkbox-Abwahl pro Treffer:** Nützlich, aber nicht vor dem Pilotlauf. Erst wenn der Pilot echte Fehlgriffe zeigt.
- **Automatik zum Entfernen oder Synchronisieren:** Derzeit richtig ausgeschlossen. Nicht ohne belastbare Rückgängig-Funktion.

### 7. Stage-Idee (nur Vorschlag, nicht jetzt)

Eine eng begrenzte Regel: **FSK-Obergrenze plus „Tag fehlt" plus manuelle Ausnahme.** Das ist nachvollziehbar und erklärbar. Voraussetzung ist ein Pilotlauf auf einer Teilmenge (z. B. eine Sammlung), bei dem du die Vorschau gegen deine eigene Einschätzung prüfst. Erst danach entscheiden.

### 8. Table Stakes vs. Ballast (Kurzcheck)

- **Table Stakes, vorhanden:** Vorschau mit Zählern, additiver Apply, FSK-Hinweise im Modal, keine automatische Entfernung.
- **Table Stakes, fehlt noch:** Klare Rücknahme-Anleitung, Apply mit frischer Vorschau-Bindung, Batch-Hinweis.
- **Ballast:** Regel-Filter, Duration, Genre-Logik, Ausschluss-Regeln.

### 9. Lizenzen und Abhängigkeiten

Es sind keine Drittanbieter-Artefakte vorgesehen. Falls später eine Bibliothek für NFO-Parsing oder UI-Komponenten dazukommt, brauchen wir vorher Quelle, Lizenz und erlaubte Nutzung.

---

### Offene Fragen & Prüfhinweise für den Bauplan

- Ist die Bibliothek nach Kindern/Erwachsenen sortiert, oder muss die Auswahl über Ordner oder Sammlungen laufen? Wie viele Titel insgesamt?
- Greifen bei euch bereits Emby-Nutzerprofile mit Altersgrenze? Wenn ja, welchen Mehrwert bringen die Tags?
- Am Code prüfen: Wird bei `apply_tags_batch` die übergebene `emby_ids`-Liste respektiert, und was passiert, wenn sie fehlt?
- Am Code prüfen: Überschreibt ein Emby-Rescan die gespiegelte `tvshow.nfo`-Tag-Information?
- Am Code prüfen: Wie werden Tag-Namen normalisiert (Groß-/Kleinschreibung, Umlaute, Leerzeichen)?
- Beim Bauplan darauf achten, dass Read-back-Fehler im Dialog sichtbar bleiben und nicht nur im Log landen.

### Offener Informationsbedarf

- `[produktberater] benötigt:` ein aktueller Screenshot des Tagmodals im Wizard und des Bulk-Dialogs (Vorschau mit Zählern), am besten mit Beispieldaten ohne persönliche Angaben. Ohne das kann ich zur UX nur eingeschränkt urteilen.
- `[produktberater] benötigt:` Anzahl der Titel pro Bibliotheksbereich und die Emby-Version des NAS.
- `[produktberater] benötigt:` Antwort, wie die Kinder heute Filme sehen (Emby-Nutzer, Geräte, Accounts).

### Handtest-Vorschlag (sobald Quick Win 1 umgesetzt ist)

1. **Bevor du startest:** Medienwerkzeug öffnen, Testsammlung mit 5–10 Titeln wählen (kein echter Bestand).
2. Bibliothek → Werkzeuge → Sammlung wählen, Tag wählen, **Vorschau** klicken. *Erwarte: Liste mit Zählern, noch nichts in Emby geändert. Wenn nicht: Zähler stimmen nicht mit der Sammlung überein.*
3. Bibliothek ändern (z. B. einen Titel in Emby zur Sammlung hinzufügen), dann **Apply** klicken. *Erwarte: Der neue Titel wird nicht still mitgetaggt, sondern die Vorschau wird aufgefrischt oder Apply wird verweigert. Wenn nicht: Der Titel wurde getaggt, ohne dass du ihn gesehen hast.*
4. In Emby prüfen, ob die Tags genau dort stehen, und den Read-back-Status im Dialog vergleichen.

Falls etwas anders aussieht: Schreib einfach kurz in Alltagsworten, bei welchem Schritt was passiert ist.

### Empfehlung und Entscheidung

1. **Empfehlung:** Erst die Emby-Nutzerprofil-Frage klären, dann Quick Win 1 (Vorschau-IDs an Apply) und Quick Win 2 (Rücknahme-Hinweis). Batch-Hinweis danach. Keine Regel-Erweiterung vor dem Pilot.
2. **Begründung:** Die Lücke zwischen Vorschau und Apply ist das größte Risiko für Fehlgriffe. Die Emby-Frage entscheidet, ob der Ausbau überhaupt sinnvoll ist.
3. **Trade-off:** Ohne Regel-Filter bleibt die Bestandspflege manuell. Das ist bei einer überschaubaren Bibliothek vertretbar, bei einer großen nicht.
4. **Deine Entscheidung:** Greift bei euch schon eine Emby-Altersgrenze pro Nutzer? Und soll ich die Quick Wins als nächsten Schritt in einen Plan übernehmen?

---

<details>
<summary>Technische Details & Belege</summary>

- Gelesen: nur Faktenpaket. Keine Repository-Suche, kein Code gelesen, keine Screenshots geöffnet (laut Faktenpaket veraltet, vor dem Feature). Keine Dateien geschrieben.
- Erwähnte Stellen (nicht geprüft, nur als Prüfhinweise): `gui/static/js/tags_batch_ui.js` (`renderTagsBatchPreview`, `runPreview`, `runApply`), `gui/core/tags_batch.py` (`preview_tags_batch`, `apply_tags_batch`, `_resolve_scope`), `gui/static/js/tags_settings_ui.js`, `gui/static/js/tags_modal_ui.js`.
- Fehlende Referenzen laut Faktenpaket: `docs/designsprache.md`, `docs/ABLAUFPLAN.md` (verifiziert nicht vorhanden).
- Aussagen zu Emby-Nutzerprofilen (Altersgrenze, Tag-Sperren) stammen aus allgemeinem Wissen und sind nicht am NAS-Stand verifiziert.
- Keine Lizenz- oder Bibliotheksprüfung nötig (keine Drittanbieter-Artefakte im Faktenpaket).
- Kein `git`-Preflight erforderlich (Beratungsmodus, keine Schreiboperation).

</details>
