# Rohoutput `grafiker` — Chancen-Rückkanal (Modus: chancen, nach Gate A2 E1+E2)

> Session: 2026-12-17-heuristik-sammlungen-114-beratung · Rolle: grafiker · Ungekürzter Beitrag, archiviert am 2026-12-17.

**Vorab-Hinweis zur Grundlage:** `docs/designsprache.md` liegt in diesem Worktree nicht vor (geprüft via `glob docs/designsprache.md` → leer). Ich habe die Designsprache daher direkt aus dem Bestands-Canvas abgeleitet: `style.css` § 5320–5680 (Sammlungs-Dialog-Shell, Picker, Chips, TMDb-Banner, 5-Theme-Tokens), § 5906–5942 (neu gebaute #114-Blöcke), `index.html` Zeile 2303 (Dialog-Markup) und `nfo_editor.js` Zeilen 1580–1759 (Rules-Editor), 2527–2700 (Keywords-Dialog-DOM), 2700–3150 (Picker + `setMatchContext`). Alle Aussagen zur Konsistenz beziehen sich auf diese abgeleitete Sprache — nicht auf ein normatives Grundgesetz. Falls `docs/designsprache.md` in anderen Worktrees existiert, bitte ich um Nachreichen; dann sind Konsistenz-Aussagen dort gegenzuprüfen.

---

## Hierarchie & Leseführung am gebauten Stand (Chips, Dialog, Editor-Panel)

**Schnell-Chips am Picker.** Die Zeile `.mw-collections-suggestions` sitzt *zwischen* Label und Combobox-Input — das ist die richtige Position: Vorschläge werden sichtbar, bevor der Nutzer selbst tippt, und verschwinden, sobald weder Treffer noch Schlagwörter vorliegen (Zeile 2799: `hidden` bei `!vis.length && !nK && !nM`). Die Chips selbst (`+ Name · Grund`) lesen sich wie eine natürliche Fortsetzung des Pickers — das vorangestellte `+` ist ein etabliertes „Hinzufügen“-Signal (vgl. Tag-Input-Pattern). Der Grund (`mw-collection-suggest-reason`) ist in `--text-muted` und 0.74rem klar untergeordnet; die Hierarchie Name → Grund ist sauber. Dass maximal 3 Chips gezeigt werden, ist eine disziplinierte Entscheidung: Sie hält die Zeile scannbar und erzwingt den Keywords-Button als „Mehr…"-Einstieg, statt den Picker in eine Ergebnisliste ausufern zu lassen.

**Keywords-Button als Sekundär-Entry.** `margin-left: auto` schiebt den Button konsequent nach rechts — er wirkt damit bewusst nicht als gleichrangige Alternative zu den Chips, sondern als *Zusammenfassung/Vertiefung*. Der Zähler `(N)…` in der Button-Beschriftung gibt eine grobe Größenordnung, ohne den Picker mit Details zu überladen.

**4-Stufen-Dialog.** Die explizite Nummerierung „1./2./3./4." in den Tier-Titeln ist die stärkste Hierarchie-Entscheidung des gesamten Features. Sie macht die *Abstoßungs-Reihenfolge* der Heuristik auf einen Blick ablesbar — der Solo-Kurator muss nicht raten, welche Stufe „besser" ist. Die visuelle Schachtelung (Tier-Fläche `--collection-surface-bg` → Row-Fläche `--bg-card` → dezente `--border-glass`-Trenner) erzeugt eine klare 2-Ebenen-Hierarchie ohne harte Linien. Die Empty-States pro Tier (`mw-keywords-empty`) sind in `--text-muted` gehalten und damit bewusst leise — richtig, denn ein leeres Tier ist kein Fehler, nur eine Information.

**Rules-Panel im Editor.** Dass das Panel in ein `<details>` geklappt ist, entspricht genau seinem Status: Power-User-Feature, das den Standard-Flow nicht dominieren darf. Die Sub-Labels „Stufe 1 — TMDb / TVDB" und „Stufe 2 — Titel & Handlung" spiegeln die Stufen-Sprache des Dialogs — das ist konsistente Terminologie über zwei Oberflächen hinweg. Die Pillen-Gruppen (`mw-rules-pill-group`) nutzen `flex-wrap: wrap`, was bei vielen Pillen richtig ist; die Suchzeile mit `flex: 1 1 200px` skaliert mit.

## Affordanz & Rückmeldung (Was wirkt klickbar? Wo fehlt Status/Feedback? Blind Flecken?)

**Gestrichelt = Vorschlag, durchgezogen = aktiv.** Das ist die zentrale Affordanz-Linie des Features, und sie wird *konsistent* durchgehalten: Suggest-Chips am Picker (dashed), Suggest-Pills im Rules-Editor (dashed) — beides „noch nicht übernommen"; ausgewählte Collection-Chips und übernommene Rules-Pills (solid) — „ist aktiv". Diese Semantik ist selbsterklärend, sobald der Nutzer sie einmal gesehen hat.

**„Zuweisen" ↔ „✓ Zugewiesen".** Der Primary→Secondary-Wechsel nach Klick ist ein klares Status-Feedback; `btn.disabled = on` verhindert Doppel-Klicks. Der Haken im Text (statt nur Icon) ist screen-reader-freundlich.

**Blinder Fleck 1 — Zähler-Logik.** Der Keywords-Button zeigt `Schlagwörter & Zuordnung (N)…`, wobei `N = nK > 0 ? nK : nM` (Zeile 2818). Das heißt: Wenn sowohl Treffer (nM) als auch Schlagwörter (nK) existieren, zählt nur `nK`; wenn nur Treffer existieren, zählt `nM`. Der Nutzer sieht „(3)" und kann nicht unterscheiden, ob das 3 Sammlungs-Treffer oder 3 unzugeordnete Schlagwörter sind. Die Affordanz „Hier ist mehr zu holen" funktioniert, aber die *Erwartung* vor dem Klick ist mehrdeutig.

**Blinder Fleck 2 — Empty-Dialog.** Wenn alle 4 Tiers leer sind, öffnet sich ein Dialog mit vier „Keine …"-Zeilen übereinander. Der Picker versteckt in diesem Fall die ganze Vorschlagszeile (Zeile 2799) — der Dialog kennt diese Flucht nicht. Das ist ein möglicher „Wofür habe ich das geöffnet?"-Moment.

**Blinder Fleck 3 — Refresh-Feedback.** Nach einer Zuweisung läuft `refreshMatch()` (POST `/api/collections/match`) und `renderBody()` zeichnet neu. Es gibt im Dialog-Body keinen Loading-Indikator für diesen Refresh (nur `st.loadingCols` für die Sammlungsliste im Tag-Mapping). Bei langsamer Antwort sieht der Nutzer einen Moment lang alte Daten — der Status-Text (`Sammlung „X" zugewiesen.`) allein trägt das Feedback.

**Blinder Fleck 4 — Pillen-Remove im Editor.** `mw-rules-pill-remove` ist `border: none; background: transparent; color: var(--collection-chip-fg)` — das × sitzt quasi unsichtbar in der Pille. Hover hebt es via `mw-rules-pill:hover` insgesamt hervor, aber das × selbst hat keine eigene Hover-Fläche. Auf superfood-light (heller Hintergrund, dunkle Pillen-FG) ist das vermutlich ausreichend; auf dunklen Themes mit blassen Pillen könnte die Remove-Affordanz untergehen.

**Blinder Fleck 5 — Übernommene Suggest-Pill.** Wenn eine Suggest-Pill (`mw-rules-suggest-pill`, dashed) übernommen wird, wird sie zur Rule-Pill (`mw-rules-pill`, solid) — aber ohne Übergangs-Moment. Kein Flash, kein Checkmark, kein „gerade passiert"-Signal. Der Nutzer sieht nur: „Oh, die Liste ist kürzer geworden, oben ist eine neue Pille." Für einen Flow, der stark mit *Zuordnung* arbeitet, wäre ein kurzes visuelles Echo wünschenswert.

## Konsistenz mit der bestehenden Designsprache (abgeleitet aus style.css/index.html)

**Geteilte Dialog-Shell.** Der neue Keywords-Dialog nutzt exakt dieselbe Shell wie `#collections-new-dialog` und `#collections-manage-dialog`: `.mw-collections-dialog-header` (14px 18px, `border-bottom: 1px solid var(--border-glass)`), `.mw-collections-dialog-title` (1.05rem/600), `.mw-collections-close-btn` (32×32, `×`, aria-label), `.mw-collections-dialog-footer` (12px 18px, `border-top`, `justify-content: flex-end`). Das ist vorbildlich — drei Dialoge, eine Sprache.

**Breiten-System.** New-Dialog: 520px. Manage-Dialog: 740px. Keywords-Dialog: 740px. Die Breite folgt der Komplexität des Inhalts, nicht der Laune. Der Keywords-Dialog ist breiter als der New-Dialog, weil er 4 Tiers mit Actions zeigt; er ist gleich breit wie der Manage-Dialog, weil beide *Listen mit Actions* darstellen. Diese Begründung ist nachvollziehbar.

**Token-Disziplin.** Alle neuen Komponenten nutzen bestehende Tokens (`--collection-suggest-bg/fg/border`, `--collection-surface-bg`, `--border-light`, `--border-glass`, `--bg-card`, `--bg-hover`, `--artwork-focus-ring`). Es gibt *keine* neuen hartkodierten Farben — das ist wichtig für die 5-Theme-Konsistenz. Superfood-light bekommt eigene Overrides (`--collection-suggest-border: var(--primary)` statt `--text-muted`), was die Absicht zeigt, auf hellem Hintergrund mehr Signal zu geben.

**3px-Akzent-Border.** Das TMDb-Banner (`border-left: 3px solid var(--artwork-focus-ring, var(--primary))`) und das Status-Banner (ebenso) etablieren diese 3px-Akzent-Linie als „hier ist etwas Wichtiges/Status-relevantes". Die neuen Tiers nutzen diese Linie *nicht* — sie bleibt also Status/Offiziellem vorbehalten. Das ist eine sinnvolle Zurückhaltung.

**Theme-Abweichung mit Absicht.** In 4 dunklen Themes ist `--collection-suggest-border: var(--text-muted)` (dezent grau); in superfood-light ist er `var(--primary)` (akzentfarbig). Die *Aufmerksamkeitssignal*-Stärke schwankt damit theme-abhängig: dunkel = zurückhaltend gestrichelt, hell = akzentfarbig gestrichelt. Das ist funktional begründbar (hell braucht mehr Kontrast), erzeugt aber einen leichten semantischen Bruch: Gestrichelt bedeutet in dunklen Themes „leiser Vorschlag", in superfood-light „auffälliger Vorschlag". Vertretbar, aber bewusst zu halten.

**Referenz-Präzedenzfälle (Gedächtnis, nicht Mobbin-verifiziert):**
- **Apple Music „Smart Playlist"-Regel-Editor** (Gedächtnis-Referenz): Pillen mit ×-Remove, „Regeln zusammenstellen"-Flow. *Übernommen:* Pillen-Gruppen mit Add/Remove. *Ignoriert:* Apple nutzt Tabs statt nummerierter Tiers — die Medienwerkzeug-Nummerierung ist für die Heuristik-Stufen besser geeignet, weil sie eine *gerichtete* Priorität ausdrückt, keine gleichrangigen Filter.
- **Notion „Filter & Sort"-Panel** (Gedächtnis-Referenz): Nummerierte Bedingungen mit Empty-States in blasser Farbe. *Übernommen:* Leere Zustände als Information statt als Fehler. *Ignoriert:* Notion nutzt ein einziges Scroll-Panel; die Medienwerkzeug-Tiers sind *visuell geschachtelt* (Tier-Fläche → Row-Fläche), was die Hierarchie stärker macht.
- **Tidal „Mix" / Spotify „Your Library"-Filterchips** (Gedächtnis-Referenz): Gestrichelte vs. durchgezogene Chips zur Unterscheidung „Vorschlag" vs. „aktiv". *Übernommen:* Dashed/Solid-Semantik als zentrales Affordanz-Mittel. *Ignoriert:* Spotify nutzt oft Farb-Füllung statt Border-Style; die Medienwerkzeug-Entscheidung für Border-Style ist theme-robuster (kein Kontrast-Verlust auf hell/dunkel).

## Stolpersteine für Handtest & Wahrnehmung

**Keine größeren Brüche aufgefallen.** Die Oberfläche wirkt in sich stimmig; die gestrichelt/durchgezogen-Linie, die 4-Tier-Nummerierung und die geteilte Dialog-Shell tragen die Konsistenz. Folgendes ist im Handtest *beobachtbar* zu machen:

- **Zähler-Wahrnehmung:** Teste alle 4 Kombinationsfälle (nK=0/nM=0, nK>0/nM=0, nK=0/nM>0, nK>0/nM>0) und prüfe, ob der Button-Zähler in jedem Fall eine plausible Erwartung erzeugt. Insbesondere der Fall „nur Treffer, keine Schlagwörter" zeigt eine Zahl, die „Schlagwörter" suggeriert, aber eigentlich Treffer zählt.
- **Superfood-light-Signalstärke:** Prüfe auf weißem Hintergrund, ob die akzentfarbig gestrichelten Suggest-Chips nicht *lauter* wirken als die durchgezogenen ausgewählten Chips — das würde die Semantik „Vorschlag < aktiv" untergraben.
- **Mobile Viewports:** Bei 360px Breite sind 94vw = 338px. Die Tier-Titel (0.86rem) plus die Row-Actions (2 Buttons + Dropdown) in `flex-wrap` können eng werden. Teste den Dialog auf Telefonbreite, besonders wenn ein Dropdown (`mw-keywords-map-panel`) aufgeht.
- **Fokus-Initialisierung im Dialog:** Native `<dialog>` setzen den Fokus typischerweise auf das erste fokussierbare Element — hier der ×-Close-Button. Für Power-User wäre ein Fokus auf dem ersten „Zuweisen"-Button sinnvoller; für Screen-Reader-Nutzer ist der aktuelle Zustand ok, aber nicht ideal.
- **Stale-Dialog bei Kontext-Wechsel:** Wenn der Dialog offen ist und der Picker im Hintergrund den Kontext wechselt (anderer Titel), prüft `isCur()` nur die Generation, schließt den Dialog aber nicht automatisch. Der Nutzer könnte veraltete Tiers sehen, bis er selbst schließt.

## Kleine Abrundungen mit sofort hohem Hebel (Quick Wins, max. 3)

**1. Dialog-Empty-State bündeln.** Wenn alle 4 Tiers leer sind, *ein* zentraler Empty-State statt 4× „Keine …". Visuell: eine einzelne Fläche mit einer klaren Handlungsempfehlung („Dieser Titel hat keine automatischen Treffer — lege manuell Schlagwörter an oder öffne die Sammlung direkt."). Das reduziert visuelles Rauschen und gibt eine Richtung. Der Picker macht es bereits richtig (versteckt die Zeile komplett); der Dialog sollte einen ähnlichen Mut haben.

**2. Keywords-Button-Zähler semantisch auflösen.** Statt einer mehrdeutigen Zahl entweder zwei kurze Labels („3 Treffer · 5 Tags") oder ein `title`/Tooltip, der erklärt, was gezählt wird. Der Button ist der *einzige* Einstieg in den Dialog — seine Beschriftung muss vor dem Klick klar machen, was ihn erwartet. Eine Zahl allein ist zu kryptisch.

**3. Frisch-zugewiesen-Highlight.** Eine kurze, rein CSS-getriebene `highlight-fade`-Animation (z. B. 1–1.5s Hintergrund-Aufblitzen) auf der Zeile, die gerade in Tier 1 hochgerückt ist. Das gibt dem Nutzer ein „aha, es ist passiert"-Signal, ohne auf den Status-Text angewiesen zu sein. Der Status-Text allein ist *funktional*, aber das Auge erfasst Bewegung schneller als Text.

## Spätere Ausbaustufen (rein visuell/konzeptionell, im Blick auf die spätere KI-Stufe)

**5. Tier „KI-Vorschläge mit Konfidenz".** Die 4-Tier-Struktur lässt sich nativ um eine fünfte Stufe erweitern, wenn später KI-Scores kommen. Visuell: eigene Tier mit anderem Border-Akzent (z. B. `--accent` statt `--border-light`), um den *anderen Ursprung* der Vorschläge zu signalieren. Die bestehende Nummerierung würde dann „1.–4. Regelbasiert, 5. KI-basiert" — eine saubere semantische Trennung.

**Mini-Dashboard im Dialog-Header.** Ein zusammenfassender Header vor den Tiers: „2 Sammlungen · 5 Schlagwörter · 1 KI-Vorschlag". Das gibt dem Nutzer eine *Gesamtübersicht*, bevor er in die Details eintaucht — besonders wertvoll, wenn die Tiers später länger werden. Der Keywords-Button-Zähler ließe sich aus diesem Dashboard ableiten statt aus einer separaten Logik.

**„Warum dieser Vorschlag?"-Expandable.** Das bestehende `formatMatchReason` ist ein kurzer Text pro Zeile. Für KI-Stufen könnte jede Zeile ein aufklappbares Detail-Panel bekommen, das den *Begründungsweg* zeigt (welche Tags, welche Texte, welche Konfidenz). Visuell: ein kleiner Info-Caret am Zeilenende, der ein `mw-keywords-reason-panel` unter der Zeile ausklappt. Das erhält die knappe Zeilen-Ansicht, bietet aber Tiefe auf Nachfrage.

**Confidence-Bar in Suggest-Chips.** Wenn KI-Scores kommen, könnten die Suggest-Chips einen Mini-Verlauf im Hintergrund bekommen (z. B. `linear-gradient(to right, var(--accent) 0%, var(--accent) 85%, transparent 85%)` auf 10% Opazität). Das würde die Konfidenz *vor* dem Klick sichtbar machen, ohne Zahlen in den Chip zu zwingen.

## Offene Fragen & Unsicherheiten

**Fehlen der normativen Grundlage.** Ohne `docs/designsprache.md` kann ich nicht prüfen, ob es *übergreifende Prinzipien* gibt (z. B. „Gestrichelt = immer Vorschlag", „3px-Akzent-Border = immer Status", „Alle Dialoge = gleiche Breite-Klasse pro Inhaltstyp"), die dokumentiert, aber nicht im CSS kodifiziert sind. Falls solche Prinzipien existieren, bitte ich um Nachreichen — dann sind die Konsistenz-Aussagen dort gegenzuprüfen. Die abgeleitete Sprache aus `style.css` ist belastbar für Tokens, Abstände, Border-Radien, aber sie erfasst keine *intendierten* Prinzipien.

**Theme-spezifische Kontraste.** Die Tokens sind gesetzt, aber ich habe keine echten Kontrastmessungen für superfood-light mit `--collection-suggest-border: var(--primary)` auf weißem Hintergrund vorgenommen. Im Handtest die 5 Themes systematisch durchklicken — besonders superfood-light, wo die Akzent-Gestrichelten gegen die durchgezogenen ausgewählten Chips antreten.

**Keyboard-Fokus im Dialog.** Kein `autofocus` sichtbar; native `<dialog>`-Default landet auf dem ×-Close-Button. Für Power-User wäre ein Fokus auf dem ersten „Zuweisen"-Button ergonomischer; für Screen-Reader ist der aktuelle Zustand funktional, aber nicht optimal. Bitte im Bauplan klären, ob ein `autofocus` auf der ersten relevanten Action gesetzt werden soll.

**Mobile Viewports.** `width: min(740px, 94vw)` auf 360px = 338px. Die Tier-Titel (0.86rem) plus die Row-Actions (2 Buttons + Dropdown) in `flex-wrap` können eng werden. Bitte im Handtest auf Telefonbreite prüfen, besonders mit aufgeklapptem `mw-keywords-map-panel`.

**Zustands-Sync zwischen Picker und Dialog.** Wenn der Dialog offen ist und der Picker den Kontext wechselt, prüft `isCur()` nur die Generation — der Dialog schließt sich nicht automatisch. Das kann zu „stale data"-Ansichten führen. Bitte klären, ob ein automatisches Schließen oder ein „Kontext hat sich geändert"-Banner sinnvoller ist.

**Zähler-Logik als Design-Entscheidung.** Die aktuelle Logik (`nK > 0 ? nK : nM`) ist *eine* Zahl für *zwei* Dimensionen. Das ist eine bewusste Vereinfachung — aber sie verdient eine explizite Entscheidung: Soll der Button *eine* Zahl zeigen (und welche Priorität hat), oder *zwei* (und wie formatiert)? Diese Entscheidung gehört in die Designsprache, nicht in den Code.
