# Synthese: Warteschlangen-UI entrümpeln & schärfen

**Ziel:** So viel Information wie nötig auf einen Blick, ohne Statusverwechslungen, Kartenkollisionen oder im Listenrauschen versteckte Handlungsfälle.

## Kernthesen je Rolle

### [produktberater]

- Die Karte soll nur eine klare Statusaussage und eine erklärende Zeile enthalten. Bei wartenden und abgeschlossenen Jobs wiederholen Pipeline-Kacheln und mehrere Statussätze bereits erledigte oder identische Informationen; bei aktiven Läufen bleibt der aktuelle Fortschritt wichtig.
- Eine Gruppe wartender Sekundär-Uploads schafft besonders bei Nachtfenster-Stapeln Platz. Aktive Uploads, Fehler, Anmeldung nötig und manuell pausierte Aufgaben dürfen nicht eingeklappt verschwinden.
- Die neuen Screenshots belegen, dass die Kontrastprobleme in `superfood-light` nicht nur kosmetisch sind: Kartenaktionen und „Leeren“ sind kaum lesbar. Das muss im Queue-Bereich mitbehoben und in den Themes geprüft werden. In `amber-warmth` braucht Aktiv gegenüber Wartend zusätzlich zu Farbe ein eigenes Form-/Bewegungssignal.
- Das Verhalten von „Leeren“ ist nun verifiziert: Der Bestätigungsdialog erklärt, was entfernt wird; technisch verschwinden nur `done`, `error` und `cancelled`. Die Rolle schlug vor, Fehler aus Diagnosegründen stehenzulassen. Alex hat dagegen bestätigt, das bestehende Verhalten beizubehalten.
- [produktberater] bevorzugte zunächst eine standardmäßig geschlossene Wartengruppe. Alex hat die Schwelle präzisiert: ab zwei Wartenden geschlossen, bei einem einzelnen wartenden Film direkt sichtbar.

### [grafiker]

- Der Kartenkopf braucht eine echte Flex-Aufteilung: Titel nimmt mit `min-width: 0` den verfügbaren Platz ein und erhält ein sauberes `…`; Statusglyph und Statuslabel dürfen nicht schrumpfen oder in den Titel laufen. Kein langer Großbuchstaben-Status im Kopf.
- Strukturvorschlag: Kopfzeile mit festem, zugänglichem Statusglyph, ellipsiertem Titel und kurzem Status; darunter genau eine ruhige Grund-/Erklärzeile. Aktive Karten zeigen den für die Diagnose nötigen Fortschritt. Der große Pipelineblock ist für wartende und fertige Karten entbehrlich.
- Für die Sammelgruppe empfahl [grafiker] eine eigene Zeile im `#queue-list` statt die obere Sekundärleiste gleichzeitig zur Aufklappsteuerung zu machen. Das trennt globale Upload-Aktionen von Listen-Navigation.
- Farbe darf nie allein den Status kodieren: Symbolform, Text und im Aktivzustand ein erkennbarer Fortschritt ergänzen die Farbe. In `forced-colors` muss die Form erhalten und die Interaktion weiterhin erkennbar sein.
- [grafiker] favorisierte standardmäßig eine offene Sammelgruppe; Alex hat stattdessen die geschlossene Voreinstellung ab zwei wartenden Einträgen festgelegt.

### [scout]

- Der 8er-Nachtfenster-Screenshot zeigt den Kernnutzen: Mit den heutigen großen Karten sind bereits bei hoher Panelansicht nur etwa viereinhalb Karten sichtbar; drei Einträge liegen vollständig außerhalb des sichtbaren Bereichs. Eine kompakte Wartegruppe ist deshalb ein direkter Alltagsgewinn, kein spekulativer Ausbau.
- Kompaktierung soll die Gruppe nicht informationsblind machen: Anzahl und Wartegrund beziehungsweise nächstes Zeitfenster müssen bereits im Gruppen-Kopf erkennbar sein. Einzelaktionen bleiben nach dem Öffnen erreichbar.
- Die Light-Theme-Kontrastfehler an sekundären Aktionsbuttons, „Leeren“, Schließen-X und Pipeline-Flächen betreffen konkrete Bedienmöglichkeiten. [scout] ordnet die Reparatur der Queue-Kontraste daher dem MVP zu, aber nicht einem allgemeinen Theme-Redesign.
- [scout] empfahl ursprünglich offene Kompaktzeilen als sichere Voreinstellung, damit kein wartender Eintrag zunächst verborgen ist. Der sichtbare 8er-Stau und Alex’ Entscheidung sprechen nun für die Schwellenlösung: einzeln offen bei einem, ab zwei in der geschlossenen Gruppe.
- Re-Render-Morphing, fertige Gruppen, ETA, Bulk-Sortierung und neue Bibliotheken sind keine MVP-Voraussetzung. Für die aktuelle Lösung reichen Vanilla-JS, CSS-Tokens und vorhandene Inline-SVGs.

### [advocatus]

- Das vollständige Listen-Neurendern alle zwei Sekunden zerstört DOM-Zustand. Ohne explizit gespeicherten Klappzustand und Fokusbehandlung würde eine Gruppe beim Polling zuklappen oder den Tastaturfokus verlieren.
- Eine geschlossene Gruppe darf keinen stillen Hänger hinter einer bloßen Zahl verbergen. Alex’ bestätigter Klartext-Fallback „Upload bereit — startet in Kürze“ deckt den kurzen Backend-Zustand ab, in dem `wait_reason` leer sein kann; der Backend-Code liefert sonst Wartegrund und gegebenenfalls `next_window_label`.
- Statuszuordnung muss vollständig und exklusiv sein: Ein Job darf nicht doppelt in Gruppe und Einzelkarten erscheinen. Fehler, `auth_required`, aktive sowie manuell pausierte oder im Übergang befindliche Jobs bleiben außerhalb sichtbar.
- [advocatus] sah die standardmäßig geschlossene Gruppe als wirksamere Entlastung als die offene Variante, sofern Anzahl/Grund sichtbar bleiben und unbekannte oder nicht abgedeckte Status nicht still in der Gruppe landen.
- Die nachgelieferten Host-Fakten beantworten die wesentlichen Pre-Mortem-Fragen: im Ruhezustand deterministische Queue-Daten, ein Payload-/UI-Signatur-Guard, Modulzustand und Fokus-Restore sind möglich; `pendingQueueActions` wird bei Erfolg und Fehler bereinigt. Der Panelwert ist `450px` mit `max-width: 100vw`.

## Einigkeit & Dissens

### Einigkeit

- Der aktuelle Kartenkopf kollidiert: Titel und Status brauchen getrennte Breiten, ein fixes Statusglyph und Ellipsis.
- Wartende Karten wiederholen zu viele Informationen. Eine kompakte Erklärung genügt; der große Pipelineblock und ein irreführender Fortschrittsbalken bei bloß wartenden Jobs liefern keinen brauchbaren Zusatznutzen.
- Aktive oder handlungsbedürftige Zustände dürfen nicht hinter der Wartegruppe verschwinden. Farbe ist nur ein Zusatzsignal, nicht die einzige Statusinformation.
- Die Queue muss in allen fünf Themes und in `forced-colors` lesbar und bedienbar bleiben; insbesondere der Light-Theme-Fehler an Buttons und kontrastarme Pipelineflächen gehört in diesen Schnitt.
- Keine neue Abhängigkeit ist für den MVP erforderlich. Die obere `#queue-secondary-bar` bleibt für Status der Sekundärspur und globale Aktionen; die aufklappbare Gruppe gehört in `#queue-list`.

### Dissens und entschiedene Alternativen

- **Gruppe anfangs offen oder geschlossen:** [grafiker] und [scout] bevorzugten zunächst offen, damit keine wartenden Einträge verborgen werden. [produktberater] und [advocatus] sahen den stärkeren Nutzen in der geschlossenen Voreinstellung. Alex hat den Dissens entschieden: ein wartender Eintrag bleibt als Einzelkarte offen; ab zwei wird eine Sammelkarte standardmäßig geschlossen. Der Gruppen-Kopf bleibt mit Anzahl und Grund sichtbar.
- **Pipeline bei Fehlern:** [grafiker] wollte den Pipelineblock vor allem bei aktiven Läufen behalten; Alex hat festgelegt, dass die Pipeline auch in Fehlerfällen sichtbar bleibt, damit der Fehlerort diagnostizierbar ist. Bei `done` sowie `waiting_secondary` und `paused_secondary` entfällt sie.
- **Fehler beim Leeren behalten oder entfernen:** [produktberater] hielt Fehler zur Diagnose lieber in der Queue. Das wurde als verworfene Alternative dokumentiert: Alex hat bestätigt, das verifizierte Verhalten beizubehalten — der Bestätigungsdialog entfernt `done`, `error` und `cancelled`, während laufende und wartende Aufgaben unberührt bleiben.
- **Abgebrochen gegen fehlgeschlagen:** Die Vorschläge, Abbruch in Rot wie einen Fehler zu zeigen, werden verworfen. Alex entscheidet `cancelled` grau mit `⊘`; Rot bleibt echten Fehlern und „Anmeldung erforderlich“ vorbehalten.

## Alex’ bestätigte Richtungsentscheidungen

Alex: *„Ja super. Wie empfohlen fortsetzen“*

1. **Gruppierung:** `waiting_secondary` wird ab zwei Einträgen als eigene, standardmäßig geschlossene Sammel-Karte im `#queue-list` dargestellt. Kopf mit Anzahl und konkretem Wartegrund/nächstem Zeitfenster; falls der Grund im kurzen Pre-Claim-Moment leer ist: „Upload bereit — startet in Kürze“. Bei genau einem wartenden Film bleibt die schlanke Einzelkarte offen. Aktive Uploads, Fehler, `auth_required`, `paused_secondary` und `pausing_secondary` werden niemals eingeklappt.
2. **Status und Informationsdichte:** Einzeiliger Titel mit Ellipsis, fixes Statussymbol und genau eine ruhige Erklärzeile. `cancelled` wird grau mit `⊘`; Rot bezeichnet echte Fehler und Anmeldung nötig. Die Vier-Kasten-Pipeline bleibt bei aktiven Läufen und Fehlern, entfällt aber bei `done`, `waiting_secondary` und `paused_secondary`.
3. **Leeren und Kontrast:** Das bestehende Clear-Verhalten bleibt erhalten: nach Bestätigung nur `done`, `error` und `cancelled` entfernen; laufende und wartende Jobs bleiben. Die Queue-Kontrastfehler in `superfood-light` — Aktionsbuttons, `#btn-clear-queue`, `#btn-close-queue` und hartcodierte dunkle Pipeline-Flächen — werden im selben UI-Schnitt behoben.

## Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

Keine offenen Richtungsentscheidungen. Die drei Produktweichen sind durch Alex’ Bestätigung oben entschieden; der Bauplan soll diese Leitplanken umsetzen, nicht erneut zur Wahl stellen.

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

- Die Backend-Semantik als Grundlage für Gruppierung verifizieren: `waiting_secondary` kann kurzzeitig ohne `wait_reason` vorliegen, wenn `can_start == true` und gerade kein Upload aktiv ist. Dafür exakt den bestätigten Fallback „Upload bereit — startet in Kürze“ zeigen; sonst `wait_reason` und `next_window_label` nicht verschlucken.
- Bucket-Zuordnung für alle Queue-Status explizit und exklusiv prüfen. `waiting_secondary` ist der einzige Status in der geschlossenen Wartegruppe; `uploading_secondary`, `auth_required`, Fehler, `paused_secondary`, `pausing_secondary` und Hauptspur-Aktivität müssen sichtbar außerhalb bleiben. Unbekannte Zustände nicht still verbergen.
- Bei der Schwelle 1→2 und 2→1 Anzahl, Standard-Aufklappzustand und Fokusverhalten am tatsächlichen Renderpfad prüfen. Explizite Nutzerentscheidung zum Auf-/Zuklappen muss den 2-Sekunden-Poll überstehen; sie darf beim Übergang der Anzahl nicht überraschend überschrieben werden.
- Der Queue-Render wird derzeit periodisch neu aufgebaut. Den bestätigten Payload-/UI-State-Signatur-Guard, Klappzustand im Modulzustand und Fokus-Restore über stabile `id`/`data-task-id`-Anker so einplanen, dass bei unveränderter Nutzlast kein unnötiger Rebuild stattfindet. `pendingQueueActions` bei Erfolg und Fehler weiter zuverlässig bereinigen.
- Kartenkopf mit echter Flex-Ellipsis-Aufteilung umsetzen: Titel darf schrumpfen (`min-width: 0`), Statusglyph nicht (`flex-shrink: 0`); Statuschip kompakt und nicht umbrechend. Vollständigen Titel und Status zusätzlich für Tastatur-/Screenreader-Nutzung zugänglich halten.
- Pipeline-, Fortschritts- und Textzeilen je Zustand gezielt steuern: kein 100-%-Balken bei fertigen oder wartenden Jobs; Pipeline bei Fehlern zur Diagnose erhalten. Doppeltes Prozent, doppelte Statussätze und redundante „Hauptspur fertig“-Texte vermeiden.
- Vorhandene „Leeren“-Bestätigung und Backend-Semantik nicht versehentlich ändern. Kontrastfixes für Kartenaktionen, `#btn-clear-queue`, `#btn-close-queue` und Pipeline-Elemente im Queue-Bereich prüfen, ohne die Wirkung auf Jobs zu ändern.
- Die relevanten Statusglyphen, Buttons, Karten und Pipeline in allen fünf Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`) sowie `@media (forced-colors: active)` prüfen. Status nicht nur über Farbe unterscheiden; im amber Theme Aktiv gegenüber Wartend durch Form/Bewegung/Fortschritt trennen. Im Light-Theme kontrastfeste bestehende Tokens nutzen und die hartcodierten Dark-Mode-Flächen beseitigen.
- Das echte CSS nennt `#queue-panel` mit `width: 450px` und `max-width: 100vw` (Style-Regel um Zeile 2514). Layout nicht mit 400px als Codefakt planen; zusätzlich schmale Viewports prüfen.
- Für den Handtest nach Umsetzung einen synthetischen 8er-Nachtfenster-Stapel sowie Zustände 1 wartend und 2 wartend abdecken. Nach Umsetzung Screenshots der Queue mindestens in `superfood-light` und `forced-colors` als Verifikationsbelege aufnehmen; vorab keine nicht vorhandenen neuen Glyphen behaupten.

## Quellen, Referenzmuster & Lizenzen

- Die Referenzen aus `marktrecherche.md` dienen nur als abstrahierte Muster: Google Drive/Dropbox für ruhige Statuszeilen, SABnzbd für unterschiedliche Dichte bei aktiven und wartenden Aufgaben, Linear/GitHub für klar abgegrenzte Gruppen. Keine UI, Assets oder Texte daraus kopieren.
- Das Synology-Hintergrundaufgaben-Popover ist ein Gegenmuster: Eine geschlossene Gruppe darf nicht Zähler und Grund verbergen oder Einzelaktionen unerreichbar machen.
- Die vorhandenen Inline-Lucide-SVGs stehen laut geprüftem Dossier unter **ISC**. Vorhandene Symbole können als Form-Inspiration/Projektbestand genutzt werden; keine neue Icon-Bibliothek ist für diesen Schnitt nötig.
- Für mögliche spätere, hier **nicht** einzuführende Bibliotheken wurden folgende SPDX-Lizenzen nachgeliefert: `morphdom` MIT, `idiomorph` 0BSD, `lit`/`lit-html` BSD-3-Clause, `uhtml` ISC, `SortableJS` MIT. Das ist keine Abhängigkeitsempfehlung. Falls eine davon später tatsächlich vorgeschlagen wird, erneut Quelle, Lizenz, erlaubte Nutzung und Integrationsfolgen prüfen.
- `docs/designsprache.md` und `docs/ABLAUFPLAN.md` sind im Worktree nicht vorhanden. Maßgebliche visuelle Grundlage ist `gui/static/style.css` mit fünf Themes und `forced-colors`-Regeln.

## Executive Recommendation

1. **Empfehlung:** Den Bauplan auf die von Alex bestätigte Schwellen-Gruppierung und Kartenhierarchie ausrichten: eine Wartende bleibt offen, ab zwei wartenden Sekundär-Uploads eine geschlossene Sammelkarte; aktive und handlungsbedürftige Jobs bleiben einzeln sichtbar. Die Light-Theme-Kontrastreparatur gehört in denselben Queue-Schnitt.
2. **Kurzbegründung:** Der bereitgestellte 8er-Screenshot zeigt, dass die aktuelle Kartenhöhe den Nachtfenster-Stapel im Panel praktisch verdeckt; Redundanzen zu entfernen und wartende Jobs zu gruppieren adressiert genau dieses Problem, ohne aktive oder fehlerhafte Arbeit zu verstecken.
3. **Wichtigster Trade-off / Risiko:** Eine geschlossene Gruppe reduziert Rauschen, aber einzelne wartende Jobs sind zunächst nicht sichtbar. Anzahl, Wartegrund und der Fallback „Upload bereit — startet in Kürze“ müssen deshalb im Gruppenkopf stehen; der Aufklappzustand und Fokus müssen trotz Polling stabil bleiben.
4. **Alex’ Entscheidung:** Die Richtung ist bereits bestätigt: *„Ja super. Wie empfohlen fortsetzen“* — einschließlich Gruppenschwelle, Statusdarstellung und Beibehaltung der bestehenden „Leeren“-Semantik. Der Host-Agent soll nun den technischen Bauplan am echten Code ausarbeiten und die obigen Prüfaufträge aufnehmen.
