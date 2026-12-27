# Synthese — Stapel-Tagging UX-Feinschliff

**Modus:** beratung · **Rollen:** produktberater, grafiker, advocatus · **Stresstest:** nein
**Stand:** 2026-12-27 · basiert auf den nachgereichten Fakten, Alex' verbindlichen Antworten, vier PII-freien Screenshots und dem Markt-/UX-Dossier.

## Executive Recommendation

**Empfehlung:** Den bestätigten Frontend-Feinschliff als zusammenhängenden, blockbewussten Ablauf planen: Auto-/Manuell-Auswahl sichtbar unterscheiden, den angewendeten 200er-Block ehrlich benennen, die Vorschau links als klaren nächsten Schritt platzieren und den Anwenden-Knopf erst bei gültiger Vorschau und mindestens einem ausgewählten Titel aktivieren. Den Wunsch „Bereits getaggte ausblenden“ empfehle ich als separaten Folge-Quick-Win statt als Beifang dieses UX-Schritts, weil dafür die serverseitige Kandidatenmenge vor dem 200er-Schnitt geändert und eigens geprüft werden muss. **Trade-off:** Der aktuelle Stapel-Dialog wird dadurch verständlicher, aber bereits getaggte Titel können zunächst weiter Plätze im Block belegen; Alex muss außerdem noch festlegen, wie ein Pagerwechsel mit unbestätigten manuellen Änderungen umgehen soll.

## Kernthesen je Rolle

### [produktberater]

- Bestätigt die von Alex freigegebene Auswahl-Policy: Im Modus `auto` folgt die Vorauswahl FSK, Genre, Kinder-Vorausschluss, Typ, Status und Reset; die Titelsuche verändert die Auswahl nie. Die erste manuelle Einzel- oder Sammelauswahl wechselt zu `manual`; dort bleiben ausgewählte IDs bei Filterwechseln erhalten. Ausgeblendete Titel werden gezählt und können mit „Nur sichtbare behalten“ bewusst verworfen werden.
- **Korrektur zum ersten Beitrag:** Checkboxen, Filter und Suche ändern lokale Anzeige/Auswahl und sollen keine neue Server-Vorschau erzwingen. Nur Änderungen an Scope oder Tag machen die Vorschau ungültig.
- Der Anwenden-Knopf soll die tatsächlich gesendete, aktuelle Blockauswahl benennen, zum Beispiel „17 Titel aus Block 1 taggen“; unmittelbar daneben müssen die Sichtbarkeit und ausgefilterten ausgewählten Titel verständlich bleiben. Die Suche darf nicht den Eindruck erwecken, dass die gesamte Auswahl auf den sichtbaren Suchtreffer geschrumpft ist.
- Empfehlung für den Pager: Vor einem Blockwechsel bei manueller, noch nicht angewendeter Auswahl nachfragen, weil der aktuelle Wechsel diese Auswahl verwirft. Die nächste Seite ist ein eigener Auswahl-/Anwenden-Schritt.
- Empfiehlt `only_missing` als Folge-Quick-Win. Ein reiner UI-Filter reicht nicht, weil er keine späteren, bisher durch bereits getaggte Titel verdrängten Kandidaten in den Block nachrücken lässt.
- Favoriten-Tags appweit als neuen sichtbaren Namen der vorhandenen `quick_tags` führen; im Stapel-Dialog als zurückhaltende Chip-Reihe, nicht prominenter als Scope/Medienauswahl.

### [grafiker]

- Die Screenshots bestätigen die gewünschte Hierarchie: Auf der Werkzeug-Karte „Stapel-Tagging starten…“ als Primäraktion nach vorn, Familien-Check als sekundärer Einstieg und Verwaltung dezent. Der Familien-Check öffnet dasselbe Modal mit `profile_gap`; deshalb sollte er denselben Grundaufbau verwenden und in Schritt 2 Profil/Kategorie statt Tag-Auswahl zeigen.
- Links zwei klar nummerierte Bereiche: **1. Welche Filme oder Serien durchsuchen?** und **2. Welches Tag ergänzen?** (beim Familien-Check entsprechend Profil-/Kategorie-Eingabe). „Vorschau berechnen“ direkt unter Schritt 2 als einziger Startknopf; im Footer bleiben Schließen und die spätere Anwenden-Aktion. Rechts ersetzt eine ruhige 1-2-3-Anleitung die leere Fläche. So werden Start und Anwenden nicht als zwei gleichzeitige Primäraktionen missverstanden.
- Im Screenshot 02 konkurrieren Limitbanner, Auswahlzähler und Pager; Screenshot 03 zeigt zudem, dass „17 von 17 ausgewählt“, „12 von 24 sichtbar“ und „9 ausgefiltert“ leicht falsch aufeinander bezogen werden. Status deshalb in getrennten, explizit beschrifteten Angaben für **Block**, **Treffer in der Ansicht**, **ausgewählt im Block**, **davon sichtbar** und **ausgefiltert** ausdrücken; keine Zahl ohne eindeutigen Bezug.
- Die vier farbigen Null-Pillen gehören im Leerzustand weg. Nach der Vorschau nur relevante Zähler als ruhige Textzeile, ohne Button-Optik. Die lange Additiv-/NFO-Notiz in ein natives `<details>`/`<summary>` mit aussagekräftigem Summary einklappen; die Kernaussage „Bestehende Tags bleiben erhalten; Rücknahme derzeit in Emby“ soll aber schon ohne Öffnen erkennbar sein.
- Der disabled-Anwenden-Knopf braucht in normalen Themes gedämpfte Theme-Tokens (`--bg-input`, `--text-muted`, `--border-light`) ohne Gradient, Glow oder Schatten. Systemfarben wie `ButtonFace`/`GrayText`/`ButtonBorder` nur in `forced-colors: active` verwenden. Favoriten-Tags sind die serverseitig synchronisierten bisherigen `quick_tags`, kein lokaler Speicher und kein zweites Konzept.

### [advocatus]

- Das größte Fehlbedienungsrisiko ist nicht mehr die bestätigte Auto-/Manuell-Policy, sondern die **blocklokale Anwende-Menge**: Preview liefert höchstens 200 Einträge pro Block; Apply verarbeitet ausschließlich die konkret gesendeten `emby_ids` (max. 200). Das UI darf nie den Eindruck erwecken, es würden alle `total_found`-Treffer oder mehrere Blöcke angewendet.
- Der Pagerwechsel setzt aktuell die Auswahl zurück und wählt die neuen `will_add`-Titel vor. Manuelle Abwahlen aus dem alten Block dürfen dabei nicht lautlos verschwinden. Als einfache Gegenposition zur Produktberater-Empfehlung eines Bestätigungsdialogs schlägt [advocatus] vor, die Auswahl ausdrücklich als „gilt nur für den angezeigten Block“ auszuweisen und den Wechsel samt neuem Auswahlzustand sofort sichtbar zu melden. **Das ist echter Dissens**; die passende Schutzstärke ist noch von Alex zu entscheiden.
- Der Screenshot zeigt eine Zahlenabweichung: Limitbanner sagt „1–200 von 280“, der Pager dagegen „1–24 von 280“, bei zugleich „max. 200“. Die Bildansicht belegt damit nicht eindeutig, wie viele Einträge tatsächlich im aktuellen Block liegen. Vor Festlegung von Zähler- und Button-Text am echten Code eine gemeinsame Datenquelle und die konkrete Blocklänge klären.
- Bereits getaggte Einträge verdrängen in `category`, `folder` und `collection` Kandidaten, weil dort `already_present` vor dem 200er-Schnitt nicht herausgefiltert wird. Ein Frontend-Ausblenden löst das Nachrücken nicht. Empfehlung: `only_missing` als eigenen Folge-Schritt behandeln, nach Klärung der Kandidaten-/Vorschau-Semantik.
- Weitere Risiken: Suche blendet nur die Anzeige aus, nicht die Auswahl; der Apply-Text muss deshalb die aktive Auswahl weiter ehrlich benennen. Der Disabled-Zustand leuchtet im Leer-Screenshot trotz `disabled`. Zähler und Warnung haben `role="status"`, aber kein `aria-live="polite"`; das ist am echten Markup zu prüfen und zugänglich zu ergänzen.

## Einigkeit

1. **Auswahlregeln:** Alex' Auto-/Manuell-Regel umsetzen; Suche bleibt reiner Ansichtsfilter. Auto-Filterwechsel sollen keinen gelben Warnbalken auslösen. In `manual` Auswahl schützen, ausgeblendete Auswahl zählen und „Nur sichtbare behalten“ anbieten.
2. **Keine unnötigen Serverläufe:** Einzelhaken, Sammel-Auswahl und Filter/Suche ändern die lokale Auswahl oder Ansicht; sie benötigen keine neue Preview. Nur Scope-/Tag-Änderung invalidiert die Vorschau.
3. **Blockehrlichkeit:** Auswahl, Pager, Limittext und Apply-Aktion müssen denselben aktuellen Block meinen und sichtbar so benannt sein. Mehrere Blöcke werden nicht als eine globale Anwende-Aktion ausgegeben.
4. **Wizard und Aktionen:** Zweischrittige Führung links, erklärender 1-2-3-Leerzustand rechts, Vorschau-Knopf links nach Schritt 2, Anwenden im Footer. Der Familien-Check ist derselbe Dialog mit anderem Schritt-2-Inhalt.
5. **Visuelle Beruhigung und A11y:** Null-Badges ausblenden, Status ohne Pillen, Informationsdetails einklappen, echten theme-tauglichen Disabled-Stil einschließlich `forced-colors` vorsehen und Statusänderungen für assistive Technik wahrnehmbar machen.
6. **Begriffe:** „Favoriten-Tags (1-Klick-Knöpfe)“ appweit als verständliche Beschriftung der vorhandenen servergespeicherten `quick_tags`; dazu ein kurzer Erklärungssatz. Im Stapel-Dialog nur dann eine dezente Reihe zeigen, wenn Favoriten vorhanden sind; keinen leeren Platzhalterblock erzeugen.
7. **Folgeumfang:** Die Idee, bewusst abgewählte Titel später zu merken oder nach unten zu sortieren, bleibt ausschließlich ROADMAP-Idee. Das Layout kann Schritt 2 als erweiterbaren Aktionsbereich vorsehen, ohne jetzt eine Ergänzen/Entfernen-Funktion zu entwerfen.

## Dissens und Zielkonflikte

- **Pagerwechsel nach manueller Auswahl:** [produktberater] empfiehlt eine Rückfrage, bevor unbestätigte manuelle Auswahl verloren geht. [advocatus] bevorzugt blocklokale Auswahl mit jederzeit sichtbarem Geltungsbereich und einer sofortigen Meldung beim Wechsel, ohne zwingenden Bestätigungsdialog. Beide wollen verhindern, dass Auswahlverlust überrascht; der Zielkonflikt ist zusätzlicher Dialogschutz gegen einen schnelleren Blockwechsel. Empfehlung für den Bauplan: bei `manual` vor dem Wechsel nachfragen, solange im aktuellen Block noch nicht angewendete manuelle Änderungen vorliegen; die nächste Seite danach klar als neue Vorauswahl kennzeichnen. Alex' Bestätigung dazu ist unten offen.
- **`only_missing` jetzt oder später:** Die nachkonsultierten Rollen empfehlen, die Backend-Option nicht in diesen Frontend-Feinschliff zu mischen. Der Nutzennachteil des Aufschubs ist real: bei Kategorien/Ordnern/Sammlungen können bereits getaggte Titel weiter Blockplätze verbrauchen und den Weg zu späteren Treffern verlängern. Das sollte ausdrücklich als Folge-Quick-Win dokumentiert, nicht als UI-Filter kaschiert werden.
- **Blockzahlen:** Die Screenshots zeigen 24 in der Pager-Anzeige, während der Backend-Schnitt bis zu 200 pro Block erlaubt. Ohne Abgleich der tatsächlichen Antwort, des Offsets und der dargestellten Fenstergrenzen darf keine der Rollenangaben „1–24“ oder „1–200“ ungeprüft zur einzigen Statuszeile erhoben werden.

## Konkrete Empfehlungen zu Alex' sieben Punkten

### 1. Smarte Vorauswahl

- `auto`: Filter FSK, Genres, Kinder-Vorausschluss, Typ, Status und Reset aktualisieren die Vorauswahl aus den tatsächlich passenden `will_add`-Titeln. Keine gelbe Warnung für das normale Filtern.
- Titelsuche filtert ausschließlich die Anzeige. Sie ändert weder Auswahl noch Auswahlmodus. Die Statuszeile muss deshalb weiterhin die komplette blocklokale Auswahl zeigen; im Suchzustand darf ein einzelner Treffer nicht wie die gesamte Anwende-Menge aussehen.
- Ein manuelles Häkchen oder eine Sammel-Auswahl wechselt zu `manual`. Weitere Filter erhalten diese Auswahl; ausgeblendete Titel werden gezählt und können über „Nur sichtbare behalten“ bewusst entfernt werden. Lokale Checkboxänderungen aktualisieren Anzahl und Apply-Text sofort, ohne Preview-Request.
- Reset als echter Filter-Reset folgt in `auto` den zurückgesetzten Filtern. In `manual` bleibt die getroffene Auswahl bestehen.

### 2. Werkzeug-Karte und Mini-Wizard

- Werkzeug-Karte: „Stapel-Tagging starten…“ als primäre, hervorgehobene Aktion; „Familien-Check…“ sekundär; „Favoriten-Tags/Profile verwalten…“ dezent.
- Modal links: **1. Welche Filme oder Serien durchsuchen?** (Scope und Ziel) → **2. Welches Tag ergänzen?** (Profile/Favoriten/freies Tag; beim Familien-Check stattdessen Kinder-Profil und optionale Kategorie). Kein mehrseitiger Wizard.
- „Vorschau berechnen“ einmalig direkt unter Schritt 2; im Footer dann nur Schließen und Anwenden. Rechts im Leerzustand drei klare Schritte: Ziel/Filter wählen; Tag oder Familien-Check festlegen; Vorschau berechnen — „es wird noch nichts geändert“ explizit sagen.
- Anwenden bleibt vor gültiger Vorschau und bei null auswählbaren Titeln echt disabled. Danach dynamischer Text, der die blocklokale gesendete Zahl nennt, z. B. „17 Titel aus Block 1 taggen“. Die konkrete Blocknummer/-grenze erst nach Klärung der `24`/`200`-Abweichung festlegen.

### 3. Status, Info-Disclosure und Favoriten-Tags

- Nach einer Vorschau Status als Text, nur relevante Werte > 0. Empfohlene Informationsfelder: Blocknummer/-grenze, Treffer in aktueller Ansicht, ausgewählt im Block, davon sichtbar, ausgefiltert; Fehler und Vorgemerkte weiterhin als relevante, klar benannte Hinweise. Vor Preview keine vier Null-Pillen.
- Kurz und sichtbar: „Bestehende Tags bleiben erhalten; Rücknahme derzeit in Emby.“ Dahinter ein `ⓘ` mit beschriftetem `<summary>` wie „Details zu Emby und NFO“; die Details erklären `movie.nfo` versus `tvshow.nfo` und dass keine Staffel-/Episoden-NFOs geschrieben werden.
- In allen betroffenen Oberflächen „Schnell-Tags“ konsistent in „Favoriten-Tags (1-Klick-Knöpfe)“ ändern und mit einem Satz erklären, dass ein Klick das Tag auswählt. Der interne Name `quick_tags` und die bestehende serverseitige Speicherung bleiben unverändert. Im Stapel-Dialog Favoriten zurückhaltend oberhalb der Tag-Eingabe zeigen, falls vorhanden; bei leerer Liste ausblenden.

### 4. Zukunftskompatibilität

Der zweite nummerierte Bereich sollte als Aktionsbereich flexibel bleiben, sodass dort später eine Ergänzen/Entfernen-Auswahl ergänzt werden könnte, ohne die jetzige Zwei-Schritt-Hierarchie neu aufzubauen; die Funktion selbst bleibt außerhalb dieses Scopes.

### 5. „Bereits getaggte ausblenden“ / `only_missing`

Als Folge-Quick-Win planen, nicht als kosmetischen Frontend-Filter in diesen Feinschliff hineinziehen: die Option muss `already_present` serverseitig vor dem Block-Schnitt aus der Kandidatenmenge nehmen, damit ungetaggte Titel nachrücken können. Das ändert die Bedeutung von Preview/Blockzählung und braucht einen eigenen Test für die Reihenfolge „filtern → 200er-Schnitt“; Aufwand oder Etappengröße werden hier nicht geraten. Bis dahin den vorhandenen Zähler „Bereits vorhanden“ sichtbar halten und nicht behaupten, ein UI-Verbergen schaffe mehr Platz im nächsten Block.

## Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

1. **Pagerwechsel im manuellen Modus:** Empfehlung: bei noch nicht angewendeten manuellen Änderungen vor dem Blockwechsel bestätigen lassen; nach Bestätigung die Auswahl des alten Blocks ausdrücklich als verworfen kennzeichnen und die neue Blockauswahl sichtbar anzeigen. Trade-off: zusätzlicher Klick, dafür kein überraschender Verlust. Soll dieser Schutz gelten?
2. **`only_missing` abgrenzen:** Empfehlung: als separaten Folge-Quick-Win aufnehmen und den aktuellen Feinschliff darauf begrenzen, den bestehenden „Bereits vorhanden“-Status verständlich zu zeigen. Trade-off: die störenden belegten Plätze in großen Kategorie-/Ordner-/Sammlungsblöcken bleiben bis dahin bestehen. Ist diese Trennung für Alex passend?

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

- Die Abweichung im Screenshot `02-preview-200block-unfiltered.png` zwischen „1–200 von 280“ und Pager „1–24 von 280 (max. 200)“ direkt anhand Preview-Antwort, `items.length`, `offset`, `total_found` und Pager-Text auflösen. Eine gemeinsame, wahrheitsgemäße Block-/Fensterquelle für Limitbanner, Auswahlstatus, Pager und Apply-Label verwenden.
- Auswahllebenszyklus exakt prüfen: erste Einzel-/Sammelinteraktion setzt `manual`; Titelsuche ändert weder Modus noch IDs; Auto-Filter setzen die Vorauswahl neu; manuelle Filter bewahren sie; Reset folgt der festgelegten Modusregel; Scope-/Tag-Wechsel invalidieren; lokale Haken lösen keinen neuen Preview-Request aus.
- Prüfen, welche `emby_ids` im Apply-Payload stehen und ob dynamische Zahl/Label exakt dieselbe Menge aus dem aktuellen Block bezeichnen. Apply darf nicht den Eindruck erwecken, `total_found` oder mehrere Blöcke zu verarbeiten.
- Pagerwechsel prüfen: Auswahl wird derzeit zurückgesetzt und der nächste Block vorausgewählt. Den bestätigten Schutz aus (a) so umsetzen, dass keine unbestätigte manuelle Auswahl lautlos verloren geht; neue Vorauswahl und Geltungsbereich sofort sichtbar machen.
- Bei `only_missing` nicht auf Frontend-Verstecken vertrauen. Für einen späteren Schritt die Vorschau-/Kandidatenlogik so prüfen, dass `already_present` vor dem 200er-Schnitt herausgefiltert wird und nachrückende Titel samt Zusammenfassung/Pager korrekt sind. `profile_gap` verhält sich bereits anders als `category`, `folder` und `collection`.
- Disabled-Stil für `.btn-primary` in allen fünf Themes gegen die gelieferten Theme-Tokens prüfen; normale Darstellung neutral ohne Accent-Gradient/Glow, `forced-colors: active` mit Systemfarben. Zusätzlich Tastaturfokus/Tab-Reihenfolge und Statusansagen mit `aria-live="polite"` für Auswahl/Warnung testen.
- Responsive Layout im Modal prüfen: Step-1/Step-2-Überschriften, Vorschau-Knopf, 1-2-3-Leerzustand und Footer dürfen auf schmalen Viewports nicht konkurrieren oder abgeschnitten werden.
- Die Favoriten-Tags-Umbenennung an allen vorhandenen sichtbaren Verwendungen (Stapel, Tag-Verwaltung, Film-/Serien-Assistent, Einstellungen) konsistent halten; `quick_tags`-Speicherung und bestehende Synchronisierung nicht durch ein neues lokales Konzept ersetzen.
- Lizenz-/Referenzhinweis: keine neue Drittanbieter-Bibliothek, Icons, Fonts, Assets oder fremde Designs vorgeschlagen. Für das Disclosure genügt natives HTML `<details>/<summary>`; keine zusätzliche Lizenzprüfung erforderlich. `docs/designsprache.md` und `docs/ABLAUFPLAN.md` sind im Arbeitsverzeichnis nicht vorhanden; keine externen Vorlagen verwendet.

## Quellen & Grundlagen

- Verifiziertes Markt-/UX-Dossier: `docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/marktrecherche.md`.
- PII-freie Screenshots in `docs/sessions/2026-12-27-stapel-tagging-ux-feinschliff/screenshots/`: `01-idle-disabled.png`, `02-preview-200block-unfiltered.png`, `03-preview-filtered-hidden-warn.png`, `04-tools-card.png`.
- Code-Fakten laut Nachlieferung: `gui/static/index.html`, `gui/static/js/tags_batch_ui.js`, `gui/static/js/tags_settings_ui.js`, `gui/static/js/tags_manage_ui.js`, `gui/static/js/tags_modal_ui.js`, `gui/static/style.css`, `gui/core/tags_batch.py`.
- Keine Drittanbieter-Assets/Implementierungen übernommen oder vorgeschlagen; Mobbin war im Dossier nicht verfügbar.
