# Rohoutput `produktberater` — Chancen-Rückkanal (Modus: chancen, nach Gate A2 E1+E2)

> Session: 2026-12-17-heuristik-sammlungen-114-beratung · Rolle: produktberater · Ungekürzter Beitrag, archiviert am 2026-12-17.

## Alltagsnutzen am gebauten Stand (was trägt sofort)

**Der wichtigste Alltagsgewinn vorab:** Alex sieht ab dem ersten Film, ohne jede Vorarbeit, konkrete Sammlungsvorschläge. Der 36-Themen-Kaltstart-Katalog (`collection_matcher.py` Zeilen 24–61) sorgt dafür, dass „Sonntagsmärchen – Die Sterntaler", „Terra X – Faszination Tiefsee" oder ein Film mit Keyword `disaster` sofort als Chip auftaucht — kein „leeres Fenster" mehr, kein „Erst mal 20 Regeln anlegen". Das ist der entscheidende Unterschied zu Kometa/Plex Smart Collections, die alle mit YAML/Regelwerk starten und damit den Nutzer vor sich herschieben.

**Konkret trägt sofort:**

1. **Schnell-Chips im Hauptfluss (0 Extraklicks bei klaren Treffern).** Die 3-Chip-Zeile direkt über dem Sammlungs-Eingabefeld (`nfo_editor.js:2786–2822`) zeigt im Film-/Doku-Assistent Schritt 2 auf einen Blick: „+ Sonntagsmärchen · Dateiname", „+ Katastrophenfilme · Tag: disaster movie". Ein Klick, Sammlung zugewiesen, fertig. Das ist der 80%-Fall bei Alex' Bibliothek — Märchen, Dokus, Themen-Abende — und der braucht **keinen** zweiten Dialog.

2. **1-Klick-Lerneffekt („Sammlung zuordnen…" im Schlagwort-Fenster).** Wenn ein Tag noch keiner Sammlung zugeordnet ist, reicht ein Klick auf „Sammlung zuordnen…" → bestehende Sammlung wählen → „Zuordnen". Das Tag landet dauerhaft im Profil, und beim nächsten Film mit demselben Tag rückt die Sammlung sofort in Stufe 1 auf. Das ist das Prinzip, das das System über die Zeit immer besser macht, ohne dass Alex Regeln formulieren muss.

3. **Sendeplatz-Erkennung ohne Konfiguration.** `Sonntagsmärchen - Die Sterntaler.mp4` wird automatisch erkannt, der Präfix „Sonntagsmärchen" landet als `showcase_prefix` im Assistenten, und die Sammlung erscheint als Stufe-1-Chip — ohne dass Alex die Datei vorher manuell zerlegen muss. Die KiKA-Bereinigung (`- Jetzt streamen!`) nimmt ebenfalls Arbeit ab.

4. **Unzensierte Stufe 4 als Sicherheitsnetz.** Meta-Tags wie `duringcreditsstinger` oder `independent film` werden nicht gelöscht, sondern sinken einfach nach unten. Alex' Vorgabe „nichts sperren, dem Nutzer überlassen" ist konsequent umgesetzt — und gleichzeitig sieht er im Alltag die relevanten Tags oben.

5. **Emby-Ruhe.** Lokale Tag-Zuordnungen lösen keinen Emby-Sync aus, es werden keine `<tag>`-Elemente in NFOs geschrieben. Embys globale Tag-Ansicht bleibt sauber. Das ist ein wichtiger Vertrauensbaustein — Alex muss nicht befürchten, dass das Werkzeug seine Emby-Bibliothek „zumüllt".

---

## Stolpersteine für Alltag & Handtest (echte Nutzerfluss-/Bedien-Brüche)

**1. Button-Label „Schlagwörter & Zuordnung (N)…" — die Zahl N ist mehrdeutig.**
`nfo_editor.js:2818`: Der Button zeigt `nK` (Anzahl Keywords aus Stufe 3+4) oder `nM` (Anzahl Treffer aus Stufe 1+2). Bei einem Film mit 15 TMDb-Tags steht dort „Schlagwörter & Zuordnung (15)…". Alex könnte denken: 15 Treffer? 15 Zuordnungen? Die Zahl meint „verfügbare Schlagwörter insgesamt", aber das Label sagt das nicht. Im Handtest prüfen: Wirkt die Zahl einladend oder verwirrend? *Empfehlung:* Die Zahl entweder weglassen („Schlagwörter & Zuordnung…") oder aufsplitten in „(3 Treffer · 12 Tags)".

**2. Das `<details>`-Panel im Sammlungs-Editor ist standardmäßig zu.**
`nfo_editor.js:1522`: Das Panel „Automatische Vorschlags-Tags & Begleitworte" öffnet sich nur automatisch, wenn schon Regeln existieren (`tags.length || terms.length || mtypes.length || exGenres.length`). Bei einer brandneuen Sammlung bleibt es zu — und Alex sieht die schönen Vorschlags-Pillen nicht, die der Katalog ihm bietet. Der Summary-Text „Automatische Vorschlags-Tags & Begleitworte" klingt zudem technisch. *Empfehlung für den Handtest:* Prüfen, ob Alex das Panel im Neuanlegen-Dialog entdeckt. Falls nicht: Panel beim Neuanlegen standardmäßig offen lassen (1 Zeile Code, `openByDefault`-Logik exists bereits).

**3. Tag-zu-Sammlung-Zuordnung im Schlagwort-Fenster: Einzelklick-Workflow.**
Wenn Alex 5 Tags derselben Sammlung zuordnen will, muss er 5× „Sammlung zuordnen…" klicken, 5× die Sammlung im Dropdown wählen, 5× „Zuordnen" drücken. Das ist bei 2–3 Tags akzeptabel, bei 10+ wird es mühsam. *Scope-Wächter-Einschätzung:* Aktuell kein Blocker — Alex' typischer Fall sind 1–3 Tags pro Film. Aber im Hinterkopf behalten für die Frage, ob später eine „Alle markierten Tags einer Sammlung zuordnen"-Funktion sinnvoll ist. **Nicht jetzt bauen.**

**4. Stufe-3-`de_hint`-Anzeige: Nur wenn vorhanden.**
`nfo_editor.js:2639`: Der `de_hint` wird nur angezeigt, wenn er im Katalog existiert. Bei exotischen TMDb-Tags wie `pickpocket` steht „Taschendieb" daneben — gut. Bei weniger geläufigen Tags wie `runaway train` fehlt möglicherweise der Hinweis. Im Handtest prüfen, wie viele der typischen Alex-Filme einen `de_hint` haben vs. „nackte" englische Tags zeigen.

**5. Kontext-Zeile im Schlagwort-Fenster zeigt nur Titel oder Dateiname.**
`nfo_editor.js:2684`: `ctxEl.textContent = l ? \`Titel: ${l}\` : ""` — die Zeile zeigt entweder den Titel oder den Dateinamen, aber nicht beides. Bei „Sonntagsmärchen - Die Sterntaler" wäre es hilfreich, sowohl den bereinigten Titel als auch den Sendeplatz-Präfix zu sehen, damit Alex sofort versteht, warum „Sonntagsmärchen" als Stufe-1-Treffer erscheint. *Klein, aber im Handtest beobachten.*

---

## Kleine Abrundungen mit sofort hohem Hebel (Quick Wins, max. 3)

**Quick Win 1: Panel „Automatische Vorschlags-Tags & Begleitworte" beim Neuanlegen standardmäßig offen.**
*Begründung:* Das Panel ist das Herzstück des 1-Klick-Lerneffekts. Wenn es beim ersten Anlegen einer Sammlung zu bleibt, sieht Alex nur Name + Beschreibung + „Sammlung anlegen" — und muss erst entdecken, dass es unter dem `<details>`-Summary noch Vorschläge gibt. Ein `openByDefault: true` beim Neuanlegen (nicht beim Bearbeiten bestehender Sammlungen — dort reicht das geschlossene Panel, wenn keine Regeln existieren) kostet eine Zeile Code und stellt sicher, dass der Lerneffekt beim ersten Kontakt sichtbar ist. *Aufwand: < 5 Min. Nutzen: Entdeckbarkeit des wichtigsten Features.*

**Quick Win 2: Button-Label klarer machen — „Schlagwörter & Zuordnung" ohne Zahl oder mit aufgeschlüsselter Zahl.**
*Begründung:* Die mehrdeutige Zahl `(15)` erzeugt kognitive Reibung. Zwei Optionen: (a) Zahl ganz weglassen — der Button ist auch ohne Zahl auffällig genug, weil er nur erscheint, wenn Treffer oder Tags vorliegen. (b) Aufsplitten: `(3 Treffer · 12 Tags)` — sagt sofort, was den Nutzer erwartet. Option (a) ist einfacher und robuster. *Aufwand: 1 Zeile. Nutzen: Klarere Erwartungshaltung.*

**Quick Win 3: Erfolgs-Feedback nach Tag-Zuordnung sichtbarer machen.**
*Begründung:* Wenn Alex im Schlagwort-Fenster ein Tag einer Sammlung zuordnet, erscheint eine kleine Statuszeile (`setSt(\`Schlagwort „${e.tag}" der Sammlung „${saved?.name}" zugeordnet.\`, "success")`). Für den „Lernmoment" — Alex bringt dem System etwas bei — wäre ein sichtbarer visueller Effekt hilfreicher: z. B. das Tag kurz grün aufleuchten lassen oder die Stufe-1-Zeile im Dialog sofort aktualisieren (was `refreshMatch()` bereits tut — aber der Übergang ist subtil). *Aufwand: CSS-Animation + evtl. kurze Hervorhebung der neu erschienenen Stufe-1-Zeile. Nutzen: Gefühl von „das System lernt mit mir".*

---

## Spätere Ausbaustufen / Scope-Wächterisches (inkl. was NICHT kommen sollte)

**Was bewusst nicht kommen sollte:**

- **Keine Bulk-Tag-Zuordnung UI.** Der Einzelklick-Workflow reicht für Alex' täglichen Gebrauch (1–3 Tags pro Film). Eine „Markiere alle → einer Sammlung zuweisen"-Funktion klingt verlockend, führt aber zu einem zweiten Interaktionsmodus (Checkbox-Auswahl, Batch-Confirm), der die einfache 1-Klick-Mentalität aufweicht. Erst bauen, wenn Alex im Alltag nachweislich 5+ Tags pro Film zuordnet.

- **Keine KI-Stufe jetzt.** Der 36-Themen-Katalog + 1-Klick-Lerneffekt decken Alex' Bibliothek ab. Eine KI-Stufe (Embedding-Ähnlichkeit, semantische Vorschläge) würde neue Abhängigkeiten, API-Keys und Latenz bringen — bei marginallem Zusatznutzen für die bestehenden Use Cases. Das Datenmodell (`match_tags`, `match_terms`) ist bereits KI-tauglich geschnitten; die Stufe kann später aufgesetzt werden, ohne das Fundament anzutasten.

- **Keine zusätzlichen externen Datenbanken (Wikidata, MDBList, Trakt).** TMDb Keywords + TVDB Tags + der DE↔EN-Katalog liefern genug Material. Jede zusätzliche API bedeutet einen weiteren API-Key, weitere Rate-Limits, weitere Fehlerquellen. Nicht nötig.

- **Keine Sperrlisten oder Nutzer-Regex.** Alex' Vorgabe ist klar und richtig: „nichts sperren, dem Nutzer überlassen." Stufe 4 fängt alles auf, Meta-Tags sinken von selbst. Eine Zensur-Schicht würde Vertrauen kosten und gleichzeitig den Lerneffekt behindern (Alex könnte ein nützliches Tag nicht sehen).

- **Kein automatischer Emby-Sync bei Regeländerungen.** Die Trennung „lokal lernen, Emby in Ruhe lassen" ist ein Kernversprechen des Features. Das nicht anzutasten ist richtig.

**Was später sinnvoll sein könnte (aber nicht jetzt):**

- *Automatischer Hintergrund-Abgleich neuer Emby-Sammlungen beim App-Start* (bereits als ROADMAP #118 erfasst).
- *Collection-Merge/Dedup* — wenn Alex versehentlich zwei ähnliche Sammlungen anlegt, wäre ein Zusammenführen hilfreich. Das ist ein separates Feature, nicht Teil von #114.
- *Export/Import der Regel-Felder* — falls Alex sein Setup auf einem zweiten NAS replizieren will. Aktuell kein Bedarf, da die Profile lokal in `data/collections/` liegen.

---

## Offene Fragen & Unsicherheiten (an Alex bzw. für den Handtest)

**1. `rules_configured`-Flag beim Anlegen über das Schlagwort-Fenster: Wird es korrekt gesetzt?**
Wenn Alex im Schlagwort-Fenster „+ Neue Sammlung…" klickt und dort ein Tag als `initialMatchTags` übergeben wird (`nfo_editor.js:2630`): Setzt der Backend-Create-Path dann `rules_configured: true`? Das ist entscheidend, denn nur dann greift später die strikte Regel-Auswertung (statt des Kaltstart-Katalogs). *Bitte am Code prüfen: `POST /api/collections` mit `match_tags: [...]` im Payload — wird `rules_configured` automatisch auf `true` gesetzt?*

**2. Kaltstart-Katalog vs. erste eigene Sammlung: Übergang smooth?**
Wenn Alex eine neue Sammlung „Afrikanische Weihnachten" anlegt, aber noch keine Regeln speichert: Matcht der Katalog-Thema „christmas" UND „africa" gleichzeitig? Oder nur das näherliegende? Im Handtest testen mit einem Film, der sowohl Christmas- als auch Africa-Tags hat, und einer Sammlung, die „Afrikanische Weihnachten" heißt aber keine `match_tags` hat.

**3. Sendeplatz-Erkennung bei unbekannten Präfixen.**
Die `KNOWN_SHOWCASE_PREFIXES`-Liste (`collection_matcher.py:20`) enthält 6 Einträge. Wenn Alex einen Sendeplatz hat, der nicht in der Liste ist (z. B. „Die Sendung mit der Maus"), wird er nicht erkannt — es sei denn, es existiert bereits eine lokale Sammlung mit exakt diesem Namen. *Frage an Alex:* Reichen die 6 bekannten Präfixe für deine Mediathek, oder gibt es weitere Sendeplätze, die du regelmäßig einpflegst? (Die lokale-Sammlung-Namens-Erkennung fängt schon viel ab.)

**4. `de_hint`-Abdeckung im Handtest: Wie viele typische Alex-Filme zeigen „nackte" englische Tags?**
Der `TAG_DE_HINTS`-Katalog (`collection_matcher.py:69–77`) hat ~30 Einträge. TMDb liefert pro Film 5–20 Keywords. Bei einem Film mit 15 Keywords könnten 10–12 ohne `de_hint` erscheinen. *Im Handtest prüfen:* Ist das erträglich oder braucht es eine erweiterte DE-Hint-Liste? (Scope-Frage: Die Liste zu erweitern ist billig, aber wo zieht man die Grenze?)

**5. Queue-Modus: Trägt der Showcase-Prefix über alle Queue-Items?**
`film_wizard.js:1686–1688`: `detectedCollectionPrefix` wird pro Queue-Entry mitgeführt. Wenn Alex 5 Filme in der Queue hat und nur der erste ein Sendeplatz-Präfix hat: Bleibt das Prefix korrekt auf das erste Item beschränkt und „leckt" nicht in die folgenden? *Im Handtest mit 2+ Queue-Items testen, davon nur eines mit Sendeplatz-Präfix.*

**6. Panel-Entdeckbarkeit (Quick Win 1): Bestätigung einholen.**
Bevor ich den Quick Win „Panel beim Neuanlegen standardmäßig offen" empfehle: Ist das für Alex' Arbeitsweise sinnvoll? Oder bevorzugt er das geschlossene Panel, weil er die Vorschläge nur bei Bedarf sieht? *Kurze Rückfrage an Alex.*

---

**Zusammenfassung für Alex (Alltagssprache):**

Das Feature trägt im Alltag sofort: Du siehst beim Einpflegen neuer Filme/Dokus sofort passende Sammlungen als 1-Klick-Chips, und wenn mal kein Treffer kommt, öffnest du das Schlagwort-Fenster und ordnest ein Tag mit einem Klick einer Sammlung zu — das System lernt dauerhaft mit. Sendeplätze wie „Sonntagsmärchen" werden automatisch erkannt. Embys Tag-Ansicht bleibt sauber.

**Drei kleine Stolpersteine** sind mir aufgefallen: (1) Die Zahl im Button „Schlagwörter & Zuordnung (15)…" ist mehrdeutig — Vorschlag: Zahl weglassen. (2) Das Vorschlags-Panel im Sammlungs-Editor ist beim Neuanlegen zu — Vorschlag: beim ersten Mal offen zeigen. (3) Wenn du 5+ Tags derselben Sammlung zuordnen willst, ist das ein Einzelklick-Workflow — aktuell kein Problem, aber im Hinterkopf behalten.

**Offen für den Handtest:** Prüfe bitte, ob (a) das `rules_configured`-Flag korrekt gesetzt wird, wenn du über das Schlagwort-Fenster eine neue Sammlung mit Tag anlegst, (b) die 6 bekannten Sendeplatz-Präfixe für deine Mediathek reichen, und (c) die Queue das Prefix korrekt pro Item isoliert.
