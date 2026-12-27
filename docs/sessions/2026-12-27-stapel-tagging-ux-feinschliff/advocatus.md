<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d49bae4f4ffenUurjBh643RDtw | Rolle: advocatus | Session: ses_d49ba64f2ffexy5Ml5nRAEjASB | Modell: opencode-go/deepseek-v4-pro -->

Ich prüfe gezielt die benannten risikokritischen Stellen in den vier Dateien, statt zu raten.



Ich hole die Kerndatei vollständig und die kritischen CSS-/HTML-Stellen.



Ich prüfe gezielt die offenen Stellen: Modal-Struktur im HTML, fehlendes `.btn-primary:disabled` und die Definition der Filter-/Suchfunktion.



Ich verifiziere noch die Button-Beschriftung und die Filter-Control-Struktur, um nicht über ungeprüfte UI-Zustände zu spekulieren.



# Dossier (advocatus / Gegenposition) — Stapel-Tagging UX-Feinschliff

Rolle: vorgelagerter Produkt-/Risiko-Berater. Kein Code, keine Abnahme, keine Third-Party-Vorschläge. Belegt sind nur die stichprobenartig geprüften Stellen (`gui/static/js/tags_batch_ui.js`, `style.css`, `index.html`); alles andere ist explizit als Prüfauftrag markiert.

## Kernbefund (Wurzel fast aller Stolperfallen)

**Es gibt keinen Auswahlmodus-Zustand.** `selIds` ist ein flaches `Set` (`tags_batch_ui.js:103`); „automatisch folgt Filtern“ vs. „manuell geschützt“ existiert nirgends als boolescher Zustand. Jede Unterscheidung, die das Faktenpaket und die Marktrecherche fordern, ist damit derzeit **unentscheidbar**: Der Code kann nicht wissen, ob ein Filterwechsel eine normale Auto-Auswahl einschränkt (leise) oder eine manuell geschützte Auswahl gefährdet (Warnung). Alle Schutzregeln unten setzen voraus, dass dieser eine Zustand eingeführt wird — ohne ihn ist die zentrale Anforderung („versteckte Auswahl nur bei manueller Auswahl warnen“) nicht implementierbar.

## Stolperfallen (konkret)

**1. Pager-/Seiten-Semantik der Auswahl — größter Hebel.** Der Pager ruft `runPreview({offset})` → `inv(off>0)` setzt `selIds = new Set()` (`:113`, `:238`), nach dem Fetch wird `selIds` neu auf *alle `will_add` des neu geladenen Batches* gesetzt (`:246`/`:248`). `runApply` sendet `emby_ids: [...selIds]` (`:255`). Folge: Die Auswahl ist **seiten-lokal**, nicht modal-global. Ein Nutzer mit 500 Treffern sieht „alles ausgewählt“, blättert, wählt manuell ab — und beim Blättern sind die Abwahlen der Vorseite still weg; „Anwenden“ verschickt nur die IDs der aktuell sichtbaren Seite. Das ist exakt die verbotene „stille Arbeitsvernichtung“ und potenziell eine unterschätzte Massenaktion. *(Belegt aus dem JS; ob der Server `total_found` trotzdem über alle Seiten abwickelt, ist ungeprüft — siehe Prüfauftrag 1.)*

**2. Suche als punktueller Lookup vs. Massen-Auswahl.** Die Titelsuche filtert `title.includes(q)` (`:46`) und läuft bei jedem Tastendruck (`:288`). Sie löst selbst **weder** Massen-Auswahl aus **noch** entfernt sie etwas — aber weil die Default-Auswahl *alle* `will_add` umfasst, lässt sie eine Suche („mal eben nachschlagen“) die volle Auswahl unsichtbar weiterbestehen. Der Nutzer sieht 1 Treffer, der Anwenden-Button zählt aber weiterhin die volle Menge. Die eigentliche Gefahr ist nicht die Suche, sondern die **Diskrepanz zwischen Sichtmenge und aktiver Anwende-Menge**.

**3. Warnbalken feuert bei jedem normalen Filtern.** `renderView` zeigt den Balken, sobald `hid > 0` (`:137`, `:157`). Da die Default-Auswahl alle `will_add` umfasst, löst *jedes* Filtern sofort „Achtung: X ausgefiltert“ + „Nur sichtbare behalten“ aus — genau das, was die Marktrecherche als nervig verwirft („kein Alarm-Banner bei normalem Filtern“). Ohne Modus-Unterscheidung kann der Balken nicht „normales Filtern (leise)“ von „Filtern nach manueller Auswahl (Warnung)“ trennen.

**4. Modus-Konvertierung undefiniert.** Einzelhaken (`:62`), „alle sichtbaren wählen/abwählen“ und „Nur sichtbare behalten“ (`:298`, `:300`) mutieren `selIds`, setzen aber nirgends „manuell“. Konsequenz: Wer einmal ein Häkchen setzt, bekommt beim nächsten Filterwechsel trotzdem nur die Standard-Logik — kein gezielter Schutz, keine gezielte Warnung. Es gibt keinen definierten Übergangspunkt „auto → manuell“.

**5. Count/Status bezeichnen die Sichtmenge, nicht die Anwende-Menge.** `selCnt` zählt „X von `allS.length` ausgewählt“ (`:156`), wobei `allS` nur `lastRes.items` ist — also die aktuelle Seite, nicht `total_found`. „42 von 200 ausgewählt“ bei 500 Gesamttreffern ist ohne Pager-Kontext irreführend. „Anwenden“/Count müssen die tatsächlich aktive Menge bezeichnen, sonst suggeriert die UI eine Vollständigkeit, die der `emby_ids`-Payload nicht hat.

**6. `profile_gap`-Sonderfall.** Bei `profile_gap` werden bei `off===0` die Kinder-Genres automatisch in `excludeGenres` gelegt und `selIds` aus dem *gefilterten* Ergebnis gebaut (`:245`–`:246`) — die Vorauswahl folgt hier also schon dem Filter, anders als im Normalfall. Gleichzeitig wird die Tagwahl ausgeblendet (`syncScope :114`). Nutzer können im Familien-Check nicht sehen, *was* angewendet wird (keine Tagliste), und die „alles oder nichts“-Semantik ist nicht explizit. Die Kategorien „Fehler / Vorgemerkt / Ohne FSK“ (`setCounts :117`, `gapExcl :118`) sind **nicht** `will_add`, bekommen also keine Checkbox (`:61`) — sie erscheinen in der Liste, sind aber weder abwählbar noch anwendbar. Verwirrungspotenzial: sichtbar, aber nicht handhabbar.

**7. Disabled-Stil fehlt (belegt).** `.btn-primary` existiert (`style.css:630`), aber es gibt **keine** `.btn-primary:disabled`-Regel (Grep fand nur `.queue-action-btn:disabled`, `.smart-inbox-cb:disabled`, `.inbox-type-badge-btn:disabled`). Der Anwenden-Button ist vor Vorschau/Auswahl disabled, wirkt aber ohne Stil klickbar — die Marktrecherche-Anforderung (neutral, gedämpft, `cursor: not-allowed`, alle 5 Themes + `forced-colors`) ist aktuell nicht erfüllt.

**8. Barrierefreiheit.** Checkboxen haben brauchbare `aria-label` (`:61`). Aber: Der Warnbalken und der Count ändern sich ohne `role="status"/"alert"` und ohne `aria-live`; Screenreader-Nutzer erfahren nicht, dass Titel ausgefiltert wurden. `forced-colors`-Absicherung existiert nur für Kinder-Button und „Nur sichtbare behalten“ (`style.css:6585`), nicht für Genre-Buttons/Checkboxen/Disabled.

## Minimale Schutzregeln (Empfehlung)

1. **Einen expliziten Modus einführen** (`auto`/`manual`): `manual` wird bei *jeder* Interaktion gesetzt, die `selIds` verändert (Einzelhaken, sichtbare wählen/abwählen, keep-only-visible). Nur in `auto` darf Filtern die Auswahl neu berechnen — **ohne** Warnbalken. In `manual` schützt Filtern die Auswahl und zeigt **erst dann** Warnbalken + „Nur sichtbare behalten“.
2. **Suche niemals auto-folgen lassen** (weder auslösen noch entfernen); Suche als punktuellen Lookup behandeln und Count/Button so beschriften, dass die verbleibende volle Auswahl sichtbar benannt wird.
3. **Anwende-Menge ehrlich beschriften**: „X Titel taggen“ muss die tatsächlich gesendeten `emby_ids` zählen, inklusive geklärter Seiten-Semantik. Lieber „12 auf dieser Seite · 200 gesamt ausgewählt“ als eine suggerierte Gesamtzahl.
4. **Pager-Semantik entscheiden und kommunizieren**: wirkt „Anwenden“ über alle Seiten oder nur die aktuelle? Wenn seiten-lokal, muss der Button das sagen und Blättern darf manuelle Auswahl **nicht** still zurücksetzen (übernehmen oder explizit warnen).
5. **`.btn-primary:disabled`** für alle Themes + `forced-colors: active` nachrüsten.
6. **Warnbalken/Count mit `role`/`aria-live`** koppeln, damit Zustandswechsel für Tastatur/Screenreader hörbar sind.

## Zielkonflikte (mögliche UX-Präferenzen von Alex)

- **„Auto folgt Filter“ (flüssiges Massen-Taggen) vs. „nie Arbeit vernichten“ (Schutz):** nicht gleichzeitig vollständig erfüllbar. Die Wahl hängt davon ab, ob der Hauptnutzungsfall schnelles Filter→Alle-Taggen oder vorsichtiges Kuratieren ist. Empfehlung: Default `auto`, aber `manual` sofort und deutlich markieren.
- **Pre-Action-Zusammenfassung („42 Titel jetzt taggen“) vs. Seiten-Unsicherheit:** Die Zusammenfassung ist nur dann vertrauensbildend, wenn die Zahl ehrlich ist; eine falsche Gesamtzahl ist schlimmer als ein generisches „Anwenden“.
- **Warnbalken:** dauerhaft (nervig, aber sicher) vs. nur bei manueller Auswahl (richtig, aber erfordert Modus).
- **`profile_gap`:** bewusst „alles oder nichts“ ohne Tagliste (einfach) vs. kontrollierbar mit sichtbarer Tag-Anzeige (sicherer). Entscheiden, ob manuelle Abwahl dort überhaupt möglich sein soll.

## Offene Fragen & Prüfhinweise für den Bauplan (nicht raten)

1. **Server-Semantik verifizieren:** Wickelt der `/api/nas/tags-batch/apply`-Endpunkt `total_found` über alle Seiten ab, oder verarbeitet er wirklich nur die gesendeten `emby_ids`? (Entscheidet, ob Pager-/Seiten-Semantik ein Produktbug oder beabsichtigt ist.)
2. **Button-Beschriftung:** Was steht aktuell auf dem Anwenden-Button (statisch „Anwenden“ oder dynamisch)? Ich habe den Text nicht gesehen — bitte im HTML prüfen.
3. **Hinweis auf Seiten-Geltung:** Kommuniziert `pager-info` („Zeige X–Y von Z (max. N)“) ausreichend, dass „Anwenden“ ggf. nur die aktuelle Seite betrifft? Gibt es irgendwo einen Hinweis?
4. **Filter-Control-Layout/Beschriftung** (Status/Medientyp/FSK/Suche/Genres) — für die Frage „wie sichtbar kommunizieren“ bitte die tatsächlichen Labels/Layout prüfen.
5. **DOM-Rollen:** Hat der Warnbalken (`hidden-selected-warn`) `role`/`aria-live`? (Für Barrierefreiheits-Empfehlung 6.)

## Offener Informationsbedarf

`[advocatus] benötigt:`
- Screenshot des geöffneten Modals nach einer Vorschau mit >200 Treffern (einmal ungefiltert, einmal gefiltert), um Count/Warnbalken/Pager/Button zusammen zu beurteilen und zu sehen, ob die **aktive Anwende-Menge** visuell erkennbar ist.
- Screenshot des **Disabled**-Zustands des Anwenden-Buttons vor der Vorschau (zur Beurteilung des fehlenden Disabled-Stils).
- Die **sieben Wünsche aus dem Nutzerauftrag im Wortlaut** (mir liegen sie nur verdichtet vor — die genaue Formulierung entscheidet bei Zielkonflikt 1 und 4).

Klarheit der größten Unsicherheit: Alles hängt an der **Seiten-Semantik von `Anwenden`** und am **fehlenden Auswahlmodus**. Diese beiden Punkte sind vor jedem UI-Feinschliff zu klären — sonst poliert man einen Zustand, dessen Kernverhalten (was wird wirklich angewendet?) unklar bleibt.

# Resume (Aufruf 2) — priorisierte Risikoempfehlungen

**Korrektur früherer Annahme:** Ich hatte angenommen, Auswahländerungen invalidieren die Vorschau. Falsch — Checkbox-/„Alle sichtbaren“-Änderungen sind **lokal** (nur Set/Count/Apply), nur Scope-/Tag-Änderung invalidiert und triggert neue Preview. Das entschärft die Sorge „jede Interaktion zerlegt die Vorschau“ und erlaubt flüssige Auswahlarbeit im Block.

## Top-Risiken (priorisiert)

**P0-1 — Anwende-Menge muss blockgenau benannt sein (Alex' Kernanliegen).** Verifiziert: Apply verarbeitet nur die geposteten `emby_ids` (max 200); das Frontend setzt beim Pagerwechsel IDs zurück und nimmt neue `will_add` vor. Screenshot 02 belegt die Gefahr: 280 total, Limit-Meldung „1–200“, aber Pager „1–24“ und „17/17 ausgewählt“ — drei Zahlen aus drei Quellen, die sich widersprechen. Nutzer kann nicht erkennen, dass „Anwenden“ **nur den aktuellen Block** betrifft, nicht 200 und nicht 280. Das ist die größte Quelle für versehentliche Fehl-/Teil-Massenaktionen.

**P0-2 — Stilles Verlieren manueller Abwahl über den Pager.** Verifiziert (nicht mehr Spekulation): Pagerwechsel setzt die Auswahl zurück. Wer auf Block 1 abwählt, verliert das beim Blättern lautlos. Gekoppelt mit P0-1 ist das die exakt verbotene „stille Arbeitsvernichtung“.

**P0-3 — Zahlen-Konsistenz / Blocklänge.** Screenshot 02 zeigt 24 sichtbare Items bei total 280 und angeblichem 200er-Block. Entweder liefert der Server hier keine 200 Items (Widerspruch zur Doku „200 Items je Block“) oder der Pager zählt `items.length`=24 statt der Blockgröße. Beides verzerrt die Grundannahme des ganzen Feinschliffs („Alltag oft >200“).

**P1-1 — `only_missing` ist kein UI-Hide, sondern Kandidatenmengen-Änderung.** Backend bestätigt: `profile_gap` schließt „Bereits vorhanden“ **vor** dem 200-Schnitt aus, category/folder/collection nicht; UI-only-Hide ist fürs Nachrücken unwirksam. Ohne `only_missing` verdrängen bereits getaggte Titel taggbare Titel im Block (bei >200 real spürbar). Das ist mehr als Kosmetik.

**P1-2 — Auto-Modus + Suche-Semantik.** Bestätigt: Suche ändert nie Auswahl (auch nicht den Modus). Restrisiko bleibt die Diskrepanz „1 Suchergebnis sichtbar, aber volle Auswahl aktiv“ — lösbar nur über ehrlichen Count, nicht über Modus-Wechsel.

**P2 — Disabled-Stil (Screenshot 01: leuchtender, deaktivierter Apply), vier Zero-Pills, permanente lange Info, fehlendes aria-live, Kartenreihenfolge (Screenshot 04), `profile_gap` ohne sichtbare Tagliste.**

## Schutzmaßnahmen (empfohlen, einfachste ehrliche Variante)

1. **Block-Ehrlichkeit überall:** Jeder Count/Button nennt Blocknummer, Blockfenster und Quelle. Z. B. „Block 1 (1–200 von 280) · 17 ausgewählt (12 sichtbar, 9 ausgeblendet)“. Apply-Button dynamisch: „17 Titel dieses Blocks taggen“. Nie eine Zahl zeigen, die sich auf `total_found` bezieht, wenn nur `items.length` gilt.
2. **Pager ohne stilles Verlieren — simpleste ehrliche Lösung:** Auswahl ist **block-lokal** und das wird permanent sichtbar gesagt (Statuszeile „Auswahl gilt nur für den angezeigten Block“, nicht nur im Warnbalken). Pagerwechsel setzt die Auswahl auf „alle `will_add` des neuen Blocks“ **und meldet das sichtbar** („Block gewechselt — 17 von 17 dieses Blocks ausgewählt“). Kein Versuch, eine globale Auswahl vorzutäuschen. → Dissens: „preserve-within-session“ klingt nutzerfreundlich, kollidiert aber mit max-200-Apply; wer wirklich >200 auf einmal taggen will, braucht serverseitiges Multi-Block-Anwenden — das ist ROADMAP, nicht jetzt.
3. **Eine Zahlenquelle:** `pager-info`, Limit-Meldung und `selection-count` müssen aus denselben Feldern speisen (`total_found`, `offset`, `items.length`, `has_more`); den Widerspruch 1–24 vs. 1–200 auflösen (Code-Check 1).
4. **Modus-Lebenszyklus definieren:** Scope-/Tag-Wechsel invalidiert Vorschau → Modus zurück auf `auto`. Suche ändert weder Auswahl noch Modus. Nur Einzelhaken/„Alle sichtbaren wählen/abwählen“ setzen `manual`; `manual` hält über Filter und zeigt ausgeblendete Anzahl + „Nur sichtbare behalten“.
5. **Disabled & A11y:** `.btn-primary:disabled` mit Theme-Tokens (Standard-Palette), Systemfarben nur in `forced-colors: active`; Zero-Pills vor erster Berechnung ausblenden; lange Info hinter `<details>`/`<summary>`; `role="status"`-Elemente mit `aria-live="polite"` koppeln.

## `only_missing` — Empfehlung

**Verschieben (Folge-Quick-Win), nicht jetzt einbauen.** Begründung: Es ändert Kandidatenmenge *und* Backend-Preview-Semantik (mehr als „nur Anzeige“) und braucht eigene Server-Arbeit/Tests. Der aktuelle Feinschliff muss zuerst P0-1–P0-3 (Block-Ehrlichkeit, Zahlen-Konsistenz) lösen; `only_missing` jetzt zu mischen vergrößert die Testfläche genau an der Stelle, wo die Semantik ohnehin wackelt. **Nutzerwirkung jetzt:** Bereits getaggte Titel verdrängen bei >200 in category/folder/collection taggbare Titel — der Nutzer sieht sie aber als „Bereits vorhanden“ im Block (Status vorhanden), nur ohne Nachrücken. **Bewertung:** spürbar, aber transparent; kein stiller Datenverlust. Wenn Alex das als störend empfindet, ist es eine echte Kandidatenfilterung im Backend (nicht UI-Hide) und verdient einen eigenen, sauber geschnittenen Schritt mit klarer Preview-Semantik — nicht „nebenbei“. `quick_tags`-Umbennen bleibt reine Serversettings-Änderung, kein `localStorage`.

## Code-Prüfungen (kein Raten)

1. **Blocklänge verifizieren:** Liefert `/api/nas/tags-batch/preview` wirklich 200 Items pro Block, oder 24 (Screenshot 02: Pager „1–24“, `items.length`=24)? Woher kommt die Diskrepanz zu „1–200“? Ist das ein Preview-Kürzungsfehler oder Absicht?
2. **`syncPager` gegen Screenshot 02:** `pager-info` setzt sich aus `max_batch_items`=200 und `items.length`=24 zusammen — bitte prüfen, ob hier `items.length` fälschlich statt der Blockgröße als Fensterende gezeigt wird.
3. **Modus-Reset bei Scope-Wechsel:** Setzt `inv()`/`syncScope` den `manual`-Modus auf `auto` zurück? (Muss: Scope-/Tag-Wechsel = neue Preview = neue Auto-Auswahl.)
4. **Suche:** Greift Suche wirklich weder in `selIds` noch in den Modus ein, und zeigt `selection-count` die volle Auswahl (nicht die Sichtmenge)?
5. **Pager-Reset:** Bestätigen, dass Pagerwechsel `selIds` zurücksetzt, und prüfen, ob die Statuszeile das künftig sichtbar macht (Schutzmaßnahme 2).

## Trade-offs / Dissens

- **Block-lokal + ehrliche Meldung vs. Session-Preserve:** Ersteres ist ehrlich und billig, zweiteres kollidiert mit max-200-Apply. Ich rate zu Block-lokal, wenn Alex nicht bereit ist, Multi-Block-Anwenden serverseitig zu planen — sonst wird die UI ehrlicher als das Backend sie bedienen kann.
- **Pre-Action-Zusammenfassung („42 Titel taggen“):** Nur vertrauensbildend, wenn sie die *Block*-Menge nennt; eine suggerierte Gesamtzahl ist schlimmer als ein generisches „Anwenden“.
- **`only_missing` jetzt vs. später:** Ich widerspreche dem „schnell mitnehmen“ — es ist ein Backend-Feature mit eigener Semantik, kein UI-Polish, und gehört nach P0-Stabilisierung.

Größte verbleibende Unsicherheit ist nicht mehr die Semantik (die ist durch Alex' Entscheidungen klar), sondern der **Zahlen-Widerspruch in Screenshot 02** (Block wirklich 200 oder 24?). Das ist die einzige Stelle, an der ohne Klärung jede Count-/Button-Arbeit auf Sand gebaut würde.
