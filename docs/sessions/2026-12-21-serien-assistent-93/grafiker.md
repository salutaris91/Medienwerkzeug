<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d66a2e01cffefQiW4fXnzCJ7wC | Rolle: grafiker | Session: ses_d66a26206ffeeJtvSjZErM8tPd | Modell: opencode-go/qwen3.7-plus -->

# UX-Beratung: Geführter Serien- & Doku-Serien-Assistent

**Hinweis zur Design-Grundlage:** `docs/designsprache.md` existiert nicht (laut Faktenpaket bestätigt). Ich arbeite ausschließlich auf Basis der verbindlichen Referenz `docs/frontend-trust-redesign-audit.md` („Boring trust vor wow UI", matte Flächen, 1px Linien, Monospace für Dateien/Pfade, sparsame Statusfarben). Abweichungen können ohne Designsprache nicht validiert werden — das ist eine bewusste Einschränkung, kein Übergehen.

---

## 1. Schrittmodell: 4 Schritte + kontextueller Schnellweg

**Empfehlung: 4 Schritte beibehalten, aber Schritt 2 (Metadaten) serie-spezifisch aufspalten.**

| Schritt | Film-Modus | Serien-Modus |
|---|---|---|
| 1 | Quelle | Quelle (Dateigruppe = Serie) |
| 2 | Metadaten (Einzeltitel) | **Zuordnung** (Serie erkennen + Staffeln/Episoden-Matrix) |
| 3 | Artwork | Artwork (Staffel-Poster als optionale Erweiterung, aktuell ausgeklammert) |
| 4 | Übersicht | Übersicht (Gruppen-Commit) |

**Schnellweg („Express-Pfad"):** Wenn NAS-tvshow.nfo + Profil die Serie bereits kennt → Schritt 2 überspringt die manuelle Matrix und bietet nur eine Bestätigungszeile („Erkannt: ‚X', Staffel 3, 12 Folgen — Zuordnung prüfen?" mit einem einzigen „Übernehmen & weiter"-Button). Das spart Klicks bei der häufigsten Route (bekannte Serie, klare Folgen). Der Schnellweg ist **optional**, nicht automatisch — Nutzerin sieht immer mindestens eine Zusammenfassung vor Commit.

**Präzedenzfälle:**
- **Sonarr „Add Series"-Flow:** Serie suchen → Staffeln/Episoden automatisch vorbelegt → Import bestätigen. Übernommen: die automatische Vorbelegung bei bekannter Serie. Bewusst ignoriert: Sonarrs mehrstufige Sidebar-Navigation (wir bleiben modal/linear).
- **Plex „Fix Match"-Dialog:** Zeigt erkannte Metadaten mit Override-Optionen in einer kompakten Zeile. Übernommen: die „ein Blick genügt"-Philosophie bei bekanntem Treffer.
- **TMDb-App (iOS/Android) Serien-Import:** 3-Schritt-Wizard (Suche → Zuordnung → Bestätigung). Übernommen: die Reduktion auf 3 Schritte bei klarem Kontext; bei uns bleibt Schritt 3 (Artwork) wegen der Film/Serien-Parität.

**Dissens-Risiko:** 5 Schritte wären verlockend, um „Staffel-Details" und „Episoden-Matrix" zu trennen — aber das fragmentiert einen Flow, den Nutzerinnen als *eine* Zuordnungsaufgabe denken. Empfehlung: **4 Schritte, Schritt 2 intern zweigeteilt** (oben Serie erkennen, darunter Matrix).

---

## 2. Architektur: Separates `series_wizard.js` auf gemeinsamen Helfern

**Dringende Empfehlung: Neues Modal + eigene JS-Datei.**

Begründung aus UX-Sicht (nicht nur Code-Hygiene):

- **Kognitive Last:** `film_wizard.js` hat 5.092 Zeilen. Eine Serie mit 10–30 Episoden pro Datei erzeugt eine völlig andere Informationsdichte als ein Einzelfilm. Das Modal muss visuell und im DOM klar abgegrenzt sein, sonst „schwappen" Film-States in Serien-Kontext über (z. B. `currentProject=""`-Problem aus dem Faktenpaket).
- **Fehlerkosten:** Ein falscher Commit bei 25 Episoden ist deutlich schwerer zu korrigieren als bei einem Film. Separates Modal erlaubt eigenen Undo/Änderungsschutz (ESC-Dialog nur bei Dirty-State der Matrix, nicht bei Film-Metadaten).
- **Gemeinsame Helfer bleiben:** `nfo_editor.js`, `collections_ui.js`, `preview_render.js` werden weiter genutzt — das ist die geteilte Design-Sprache auf Code-Ebene. Nur der Wizard-Controller wird getrennt.

**Konsequenz:** `#modal-film-wizard` bleibt für Film/Einzeldoku. Neues `#modal-series-wizard` für Serien/Doku-Serien. Der „Serien-Ausweg" im Film-Header wird zum **Modal-Wechsel** (nicht nur Tab-Wechsel): Button „Als Serie fortsetzen" schließt Film-Wizard (nach Dirty-Check) und öffnet Serien-Wizard mit denselben Quelldateien als Startzustand.

---

## 3. Header-Umschalter Serie | Doku-Serie + Film/Einzeldoku-Ausweg

**Empfehlung: Zweistufige Hierarchie im Header.**

```
┌─────────────────────────────────────────────────────────────────┐
│ [Dateiname/Gruppe]                                              │
│                                                                 │
│ (●) Serie  ( ) Doku-Serie          [→ Als Film/Einzeldoku …]   │
└─────────────────────────────────────────────────────────────────┘
```

- **Segmented Control** (kein Dropdown) für Serie/Doku-Serie — beide sind gleichwertige Varianten *derselben* Gruppenaufgabe, also visuelle Nachbarn. Doku-Serie unterscheidet sich primär durch Metadaten-Quelle (andere NFO-Felder, andere Artwork-Logik), nicht durch Flow.
- **Film/Einzeldoku-Ausweg als Ghost-Button rechts** (keine gleichwertige Option, sondern Modus-Wechsel). Label: „Als Film/Einzeldoku fortfahren" — nicht „Wechseln", weil es den aktuellen Kontext verlässt.
- **Einzelprojekt vs. Gruppe:** Der Umschalter ist nur aktiv, wenn `activeSeriesGroupFiles.length >= 1`. Bei Einzeldatei ohne Gruppe: Serie/Doku-Serie ausgegraut mit Tooltip „Mindestens 2 Folgen für Serien-Modus". Das verhindert den leeren Zustand.

**Präzedenzfall:**
- **Apple Music „Album/Playlist/Artist"-Toggle** in der Mac-App: Segmented Control für gleichwertige Entitätstypen, klar vom „Andere Aktion"-Bereich getrennt. Übernommen: die visuelle Gleichwertigkeit der Segmente + räumliche Trennung vom Ausweg.

---

## 4. Episodenzeilen-Struktur (Pseudomarkup, scanbar)

**Design-Prinzip aus Audit:** „Boring trust vor wow UI" — die Zeile muss in 200 ms erfassbar sein. Monospace für Dateinamen, semantische Statusfarbe nur bei Aktionserforderlichkeit.

```
┌─ sticky Tabellenkopf (10–30 Zeilen hoch, bleibt beim Scrollen) ─┐
│ Datei              │ Ziel-Episode    │ Status NAS    │ Aktion   │
├────────────────────┼─────────────────┼───────────────┼──────────┤
│ …s02e14.mkv   [mono]│ S02 E14 [edit]  │ ✓ vorhanden   │ [Skip]   │
│ …s02e15.mkv   [mono]│ S02 E15 [edit]  │ ✗ fehlt       │ [Skip]   │
│ …s02e16.mkv   [mono]│ S02 E16 [edit]  │ ✓ vorhanden   │ [Skip]   │
│ [▸ 3 weitere Folgen mit Overrides ausklappen]                    │
└──────────────────────────────────────────────────────────────────┘
```

**Direkt sichtbar (pro Zeile):**
- Dateiname **gekürzt auf das signifikante Ende** (Staffel/Episode-Teil voll sichtbar, Prefix gekürzt mit `…` — nicht JS-seitig gekürzt, sondern via CSS `text-overflow: ellipsis` + `direction: rtl` auf dem Monospace-Span, damit das Ende immer sichtbar bleibt).
- Ziel-Episode als editierbares Inline-Feld (nicht Dropdown pro Zeile — zu viel Klick-Overhead bei 25 Zeilen; stattdessen Textfeld mit Auto-Vorschlag aus Dateiname, Tab-Navigation).
- NAS-Duplikatstatus als **Icon + Text** (nicht nur Icon — Farbblinde benötigen Text). Klickbar → zeigt Pfad im Preview-Overlay.
- Skip als Ghost-Button (niedrige Affordanz, weil seltener genutzt).

**In `<details>` (pro Folge, nur bei Bedarf):**
- NFO-Overrides (Titel, Originaltitel, Erstausstrahlungsdatum)
- Thumbnail-Zuordnung (aktuell ausgeklammert, aber Platzhalter-Struktur: leere Drop-Zone mit „+ Thumbnail")
- „Von Dateiabweichung lernen"-Button (falls später gewünscht)

**Warum nicht alles direkt sichtbar?** 30 Zeilen × 5 Felder = 150 interaktive Elemente — das überfordert visuell und per Keyboard. `<details>` pro Folge ist der bewusste Kompromiss: Scanbarkeit für 90 % der Fälle (Datei → Episode → Status), Tiefe für die 10 % Ausnahmen.

**Präzedenzfälle:**
- **GitHub Pull-Request-Dateiliste:** Datei-Header immer sichtbar, Diff in `<details>`-ähnlichem Toggle. Übernommen: das „Scan-first, Dive-on-demand"-Prinzip.
- **Finder/Explorer „Liste"-Ansicht:** Spalten fest, Inhalt scrollbar, Ende sichtbar. Übernommen: die Spaltenhierarchie.
- **Sonarr „Manual Import"-Tabelle:** Zeilen mit Datei → Episode → Status, Override erst bei Klick. Übernommen: die gesamte Zeilenstruktur. Bewusst ignoriert: Sonarrs kontextmenü-basierte Overrides (wir nutzen Inline-Expansion, weil weniger versteckt).

---

## 5. Mobile / Keyboard / Status / Scroll

- **Scrollcontainer:** `max-height: 70vh`, `overflow-y: auto`, **tastaturfokussiert** (`tabindex="-1"` auf dem Container, damit Pfeiltasten scrollen ohne Fokus-Verlust). Sticky Header via `position: sticky; top: 0` mit 1px Bottom-Border (Audit: „1px Linien").
- **Schmale Breite (< 640 px):** Tabellen-Layout kippt zu **Card-Stack** (jede Folge = eine Card, Spalten werden Zeilen). Nicht via JS umschalten, sondern via CSS `display: block` auf den Cells bei `@media (max-width: 640px)`.
- **Keyboard:** Tab-Reihenfolge: Header-Toggle → „Erkennen"-Button → erste Episode-Ziel-Feld → zweites … → „Weiter"-Button. `Enter` im Episoden-Feld = nächstes Feld (nicht Submit). `ESC` nur bei Dirty-State → Inline-Änderungsschutz-Dialog (nicht `alert()`, sondern eigener Dialog im Modal mit „Verwerfen / Weiter bearbeiten").
- **Inline-Status:** „Erkenne Serie…" / „25 Episoden zugeordnet" / „3 Dateien ohne Zuordnung" als **Textzeile unter dem Header** (nicht als Toast, nicht als Alert). Farbcode: nur bei Fehler (rot, 4.5:1 Kontrast), sonst neutral-grau.
- **Fokus-Ring:** 2px solid, Farbton des aktiven Themes, 3:1 Kontrast minimum (Audit-Vorgabe). In allen 5 Themes testen.

---

## 6. Bestands-Artwork: verständlich & nicht destruktiv

**Empfehlung: „Vorschau + explizites Überschreiben"-Muster.**

- Schritt 3 (Artwork) zeigt **bestehendes** Staffel-Poster/Thumbnail links, **vorgeschlagenes** rechts. Pfeil dazwischen mit Label „Ersetzen".
- Button „Übernehmen" schreibt **nicht sofort**, sondern markiert die Änderung in der Übersicht (Schritt 4) als „Artwork wird ersetzt".
- **Backup-Hinweis:** Einmaliger Tooltip beim ersten Kontakt: „Bestehende Dateien werden vor dem Überschreiben nach `data/backups/` kopiert." (Nur wenn dieser Mechanismus existiert — sonst: „Bestehende Dateien werden überschrieben. Rückgängig nur manuell." — ehrlich statt schönfärberisch.)
- **Keine stillen Löschungen:** Wenn ein Staffelposter entfernt wird, immer als „Entfernen" markiert mit Bestätigung in Schritt 4, nicht als sofortiges Delete.

**Präzedenzfall:**
- **macOS „Get Info" Icon-Replace:** Ziehen des neuen Icons auf das alte → sofortige Vorschau, aber erst nach Enter dauerhaft. Übernommen: die Vorschau-pflicht vor Commit.

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **`activeSeriesGroupFiles`-State:** Im Faktenpaket steht „currentProject=''". Bitte im bestehenden Code prüfen, ob der Gruppen-Workflow bereits eine in-memory Dateiliste hält oder ob diese erst noch in den Serien-Wizard-Controller überführt werden muss. Davon abhäng

ig ist die Architektur-Empfehlung (separates `series_wizard.js` vs. Aufblähen des Film-Wizards): Wenn die Liste bereits exists, kann der Serien-Wizard-Controller sie als einzige Datenquelle übernehmen und `currentProject`-Konflikte bleiben aus. Wenn nicht, muss Stufe 2 zuerst diesen State sauber abgrenzen — das wäre ein Scope-Risiko, das nichts mit UX zu tun hat, aber den Zeitplan beeinflusst.

2. **Theme-Kontrast der Statusfarben:** Das Audit fordert 4.5:1 für Text, 3:1 für Fokus. Die Episoden-Matrix führt drei neue Statuskombinationen ein (NAS-vorhanden-grün, NAS-fehlend-rot, Skip-neutral). Bitte in allen 5 Themes gegen die bestehenden `nfo_editor.js`-Farbwerte kreuzprüfen — nicht nur im Default-Theme. Konkret: `getComputedStyle` der Status-Icons in jedem Theme auslesen und gegen `#FFFFFF` bzw. `#1A1A1A` Hintergrund rechnen.

3. **ESC-Dirty-State-Logik:** Das Faktenpaket nennt „ESC-Änderungsschutz". Bitte prüfen, ob der Film-Wizard bereits einen `isDirty`-Mechanismus hat, der als Blaupause taugt. Falls ja: übernehmen (Konsistenz). Falls nein: für den Serien-Wizard neu bauen, aber mit dem expliziten Ziel, ihn später in den Film-Wizard zurückzuspiegeln (sonst divergieren die Modale).

4. **Sticky-Header-Höhe im Kontext:** „10–30 Zeilen sticky Tabellenkopf" — die tatsächliche Höhe hängt von der Zeilenhöhe ab, die wiederum von der Typografie der Designsprache abhängt. Bitte im bestehenden `film_wizard.js`-DOM nachmessen: Wenn eine Zeile 32 px hat, sind 30 Zeilen = 960 px + Header. Bei `max-height: 70vh` auf einem 1080p-Monitor passt das; auf einem 13"-MacBook (900 px Viewport-Höhe) wird der Container 630 px hoch, also ~19 Zeilen sichtbar — akzeptabel, aber bitte mit 30-Testdateien im Handtest validieren, nicht mit 5.

5. **Keyboard-Tab-Reihenfolge bei 30 Zeilen:** 30 Zeilen × 3 fokussierbare Felder = 90 Tab-Stops. Das ist technisch machbar, aber UX-fragwürdig. Bitte prüfen, ob der Film-Wizard bereits eine „Skip-to-next-untouched"-Logik hat (Tab springt nur zu Feldern ohne Auto-Vorschlag). Falls ja: übernehmen. Falls nein: für den Serien-Wizard als Option vorsehen (`Tab` = nächstes leeres Feld, `Shift+Tab` = normales Backward), aber im Handtest mit 30 Zeilen validieren — 90 Tab-Drücker sind eine Zumutung, wenn die Auto-Vorschläge zu 80 % stimmen.

6. **Card-Stack-Breakpoint:** Meine Empfehlung „< 640 px → Card-Stack" basiert auf Sonarr/Plex-Präzedenz, nicht auf Messung am Medienwerkzeug-Bestand. Bitte im bestehenden `#context-series`-DOM prüfen, ob bei 640 px bereits andere Elemente umbrechen (z. B. der Header-Toggle). Falls ja: Breakpoint angleichen, sonst entstehen zwei Bruchstellen im selben Viewport.

---

## Offener Informationsbedarf

**Entscheidungsrelevante Fakten oder Screenshots, die meine Empfehlungen jetzt blockieren würden: keine.**

Die Empfehlungen tragen auf Basis des Faktenpakets + `docs/frontend-trust-redesign-audit.md`. Zwei Validierungen würden die Empfehlungen **belastbarer** machen, aber ihr Fehlen zwingt nicht zu Annahmen:

- **Screenshot von `#context-series` + aktueller Episodenmatrix** (als `.png`/`.jpg` unter `<worktree>/docs/sessions/2026-12-21-serien-assistent-93/`): Würde helfen, die „Card-Stack vs. Tabelle"-Entscheidung bei schmaler Breite am realen Bestand zu validieren statt nur am Präzedenzfall. [grafiker] benötigt: 1 Screenshot des aktuellen Serien-Kontexts bei ~640 px Viewport-Breite, mit 5–10 Testdateien befüllt.

- **`docs/designsprache.md`**: Würde die Theme-Farb-Entscheidungen (Statusfarben, Fokus-Ring, Border-Stärke) absichern statt nur auf das Audit zu verweisen. Da das Faktenpaket das Audit als verbindliche Referenz nennt und die Designsprache explizit als fehlend markiert, ist das kein Blocker — aber eine spätere Ergänzung würde die Empfehlungen von „auf Audit gestützt" auf „voll abgestimmt" heben.

Beides sind **Nice-to-have-Validierungen**, keine Entscheidungen, die ich ohne sie rate.

---

## Zusammenfassung der Richtungsfragen

Drei Punkte, bei denen ich **echte Dissense** erwarte und die Alex entscheiden sollte:

1. **4 Schritte vs. 5 Schritte:** Ich empfehle 4 + Schnellweg. Dissens-Risiko: Wenn die Episoden-Matrix komplexer wird als skizziert (z. B. mit Multi-Select-Batch-Overrides), könnte ein eigener Schritt „Staffel-Details" sinnvoll sein. Entscheidung erst nach Bauplan, nicht jetzt.

2. **Segmented Control vs. Dropdown für Serie/Doku-Serie:** Ich empfehle Segmented Control (visuelle Gleichwertigkeit). Dissens-Risiko: Wenn später eine dritte Gruppen-Entität dazukommt (z. B. „Anthologie-Serie"), wird die Control zu breit. Dann Dropdown — aber das ist Spekulation.

3. **Inline-Edit vs. Dropdown pro Episode:** Ich empfehle Textfeld mit Auto-Vorschlag (weniger Klicks bei 25+ Folgen). Dissens-Risiko: Wenn die Episoden-Namen nicht aus dem Dateinamen ableitbar sind (z. B. `disc1.mkv` ohne S02E14-Pattern), fehlt die Affordanz zur korrekten Zuordnung. Dann doch Dropdown mit „S02E01…S02E25"-Liste. Bitte im Handtest mit 3–5 realen Dateinamen prüfen, bevor die Entscheidung fällt.

---

**Verdichtete Empfehlung:** Separates Modal, 4 Schritte mit optionalem Schnellweg bei bekannter Serie, Segmented Control im Header, scanbare Tabellenzeile mit `<details>` für Overrides, Card-Stack unter 640 px, Inline-Status statt Alert, nicht-destruktive Artwork-Vorschau. Drei Richtungsfragen zur Alex-Entscheidung nach Bauplan. Kein entscheidungsrelevanter Informationsbedarf, der jetzt blockiert.

# Konkrete UX-Empfehlung nach Sichtung der Screenshots

## Visuelle Fakten aus den Screenshots

**1440px (Desktop):**
- Bestehender Serien-Kontext nutzt **vertikal gestapelte Cards pro Episode** (je ~120 px hoch)
- Jede Card: Monospace-Dateiname links, amber-Chip „Bereits auf NAS: …", Dropdown für Episode-Zuordnung rechts, kollabierbarer „NFO bearbeiten"-Bereich
- Staffel-Wahl ist **eigener Interaktionspunkt** (Input-Feld + „Episoden laden"-Button) vor der Card-Liste
- Verarbeitungs-Optionen als Checkbox-Grid am Ende

**640px (Mobile):**
- Sidebar collapsed, Hauptbereich zeigt leere Tabelle „Unsortierte Einzeldateien verarbeiten"
- Bei 25+ Episoden-Cards (je 120 px) = 3.000 px Scroll-Höhe → **nicht skalierbar**

---

## 1. Schrittmodell: 5 Schritte mit Schnellweg (Dissens zu 4 Schritten)

**Empfehlung: 5 Schritte**, basierend auf der visuellen Realität des Bestands:

| Schritt | Inhalt | Schnellweg bei bekannter Serie |
|---|---|---|
| 1 | Quelle (Dateien wählen) | — |
| 2 | Serie erkennen (Suche/Profil) | **Übersprungen** |
| 3 | Staffel wählen | **Übersprungen** (Staffel aus Profil) |
| 4 | Episoden-Matrix (Zuordnung) | Direkt hier starten |
| 5 | Übersicht/Commit | — |

**Dissens zu 4 Schritten:**
- **Produktberater-Argument:** „Staffel wählen" ist Teil der Serie-Erkennung → Schritt 2+3 zusammen → 4 Schritte
- **Mein Dissens:** Der Screenshot zeigt, dass Staffel-Wahl ein **eigener Interaktionspunkt** ist (Input + Button „Episoden laden"). Das Zusammenführen mit Schritt 2 würde die klare Trennung „Serie finden" vs. „Staffel auswählen" verwischen — besonders relevant bei Mehrstaffel-Serien (Staffel 2+ kommt laut Faktenpaket regelmäßig vor)
- **Trade-off:** 5 Schritte = 1 Klick mehr im Normalfall, aber **Schnellweg kompensiert** (bekannte Serie → effektiv 3 Klicks). 4 Schritte = kompakter, aber Staffel-Wahl wird in Schritt 2 „versteckt" und ist bei Mehrstaffel-Serien weniger auffindbar
- **Empfehlung:** 5 Schritte, Schnellweg überspringt 2+3 → häufigster Fall (bekannte Serie) bleibt bei 3 Klicks

**Schnellweg-Banner** (wie im Faktenpaket gefordert):
```
┌─────────────────────────────────────────────────────────────┐
│ ✓ Serie erkannt: Planet der Ozeane (2024) · Staffel 2      │
│   [Ändern]                                                  │
└─────────────────────────────────────────────────────────────┘
```
- Banner erscheint in Schritt 4 (nicht in Schritt 2), weil erst dann die Matrix relevant wird
- „Ändern" öffnet Schritt 2+3 rückwirkend (nicht Modal-Wechsel, sondern Inline-Expansion)

---

## 2. Episodenmatrix: Hybrid Card/Zeile (Bruch mit Bestand)

**Problem:** Bestand nutzt Cards (120 px/Episode) → bei 25 Episoden = 3.000 px Scroll. Nicht skalierbar.

**Empfehlung: Kompakte Zeilen als Default, Card-Expansion nur bei Override.**

```
┌─ Sticky Header (40 px hoch, 1px Bottom-Border) ──────────────┐
│ Datei                          │ Episode          │ Status   │
├────────────────────────────────┼──────────────────┼──────────┤
│ …SO2E01.Korallenriffe.mkv [ⓘ] │ S02E01 [edit]    │ ✓ NAS    │
│ …SO2E02.Tiefseegraben.mkv [ⓘ] │ S02E02 [edit]    │ ✓ NAS    │
│ …SO2E03.Arktisches.Eis.mkv    │ S02E03 [edit]    │ — fehlt  │
│ [▸ 22 weitere Folgen]                                         │
└──────────────────────────────────────────────────────────────┘
```

**Zeile (Default, 48 px hoch):**
- Dateiname: Monospace, Ende sichtbar via `text-overflow: ellipsis` + `direction: rtl` (wie empfohlen)
- `[ⓘ]`-Icon: nur wenn NAS-Duplikat oder Override vorhanden → klickbar öffnet Card-Expansion
- Episode: Textfeld mit Auto-Vorschlag (nicht Dropdown — bei 25 Zeilen zu viel Klick-Overhead)
- Status: Text + Icon (grün ✓ NAS, rot ✗ fehlt, neutral — neu)

**Card-Expansion (bei Klick auf `[ⓘ]` oder „NFO bearbeiten"):**
- Zeile wird zu 120 px Card (wie Bestand)
- Zeigt: NFO-Overrides, Thumbnail-Status, „Von Dateiabweichung lernen"-Button
- **Thumbnail-Status:** Da kein manueller Wähler (Hintergrund-Worker via #108), nur Text: „Thumbnail wird generiert" oder „Thumbnail vorhanden (ffmpeg)". Kein Drop-Zone, kein „+ Thumbnail"-Button.

**Warum Bruch mit Bestand?**
- Bestand ist für 3–5 Episoden optimiert (Screenshot zeigt 3)
- Neue Anforderung: 10–30 Episoden (Faktenpaket) → Cards nicht skalierbar
- Kompromiss: Scanbarkeit für 90 % (Zeile), Tiefe für 10 % (Card-Expansion)

**Präzedenzfall:** GitHub PR-Dateiliste (Header immer sichtbar, Diff in Expansion). Übernommen: „Scan-first, Dive-on-demand".

---

## 3. Header-Umschalter: Gruppe vs. Einzelprojekt

**Empfehlung: Zweistufige Hierarchie im Serien-Wizard-Header.**

```
┌─────────────────────────────────────────────────────────────┐
│ Planet.der.Ozeane.S02E01–E12.mkv (12 Dateien)              │
│                                                             │
│ (●) Serie  ( ) Doku-Serie          [→ Als Film/Einzeldoku]  │
└─────────────────────────────────────────────────────────────┘
```

**Bei Gruppe (`activeSeriesGroupFiles.length >= 2`):**
- Segmented Control aktiv: Serie | Doku-Serie
- „Als Film/Einzeldoku" als Ghost-Button rechts (Modus-Wechsel, schließt Serien-Wizard, öffnet Film-Wizard mit erster Datei)

**Bei Einzelprojekt (`length == 1`):**
- Segmented Control ausgegraut mit Tooltip: „Mindestens 2 Folgen für Serien-Modus"
- „Als Film/Einzeldoku" aktiv (Default-Pfad)

**Warum Segmented Control, nicht Dropdown?**
- Serie und Doku-Serie sind **gleichwertige Varianten** derselben Gruppenaufgabe (gleicher Wizard, gleiche Schritte, nur Metadaten-Quelle unterschiedlich)
- Dropdown würde Hierarchie implizieren (eine Option ist „primär")
- Präzedenz: Apple Music „Album/Playlist/Artist"-Toggle (visuelle Gleichwertigkeit)

---

## 4. Status/Dupe-Chip: Konsolidiertes Chip-System

**Bestand (Screenshot):** Amber-Chip „⚠ Bereits auf NAS: Planet der Ozeane - S02E01 - Kora… (1,84 GB, 1920x1080)" + blauer Text „✓ Zugeordnet: Episode 1: Korallenriffe im Wandel"

**Problem:** Zwei Status-Systeme parallel (Chip + Text), unterschiedliche Positionen, keine konsistente Farbcodierung.

**Empfehlung: Ein Chip-System mit drei Zuständen.**

```
┌─────────────────────────────────────────────────────────────┐
│ …SO2E01.Korallenriffe.mkv  │ S02E01 [edit]  │ [✓ NAS] [ⓘ]  │
│ …SO2E03.Arktisches.Eis.mkv │ S02E03 [edit]  │ [✗ fehlt]    │
│ …SO2E04.Neue.Folge.mkv     │ S02E04 [edit]  │ [— neu]      │
└─────────────────────────────────────────────────────────────┘
```

- **Grün ✓ NAS:** Datei existiert bereits auf NAS (wie bestehender amber-Chip, aber grün für „OK")
- **Rot ✗ fehlt:** Datei nicht auf NAS (neu importiert)
- **Neutral — neu:** Keine NAS-Prüfung möglich (z. B. Offline-Modus)
- **[ⓘ]-Icon:** Nur bei Duplikat oder Override → klickbar öffnet Card-Expansion

**Chip-Design:**
- 1px Border (Audit: „1px Linien")
- Hintergrund: Theme-Farbe mit 10 % Opazität (matte Fläche, Audit: „matte Flächen")
- Text: Icon + Kurztext („NAS", „fehlt", „neu") — nicht nur Icon (Farbblinde benötigen Text)
- Klick auf Chip: Öffnet Preview-Overlay mit NAS-Pfad (wie bestehender amber-Chip)

**Farbkontrast:** Alle drei Chips müssen in allen 5 Themes 4.5:1 gegen Hintergrund erreichen. Bitte `getComputedStyle` der Chip-Farben in jedem Theme auslesen und gegen `#FFFFFF`/`#1A1A1A` rechnen.

---

## 5. Thumbnail-Status in Übersicht (ohne manuelle UI)

**Fakten:** Automatische Episode-Thumbs via #108 ffmpeg, wenn Online-Still fehlt. Kein manueller Thumbnail-Wähler.

**Empfehlung: Thumbnail-Status nur in Schritt 5 (Übersicht) als Textzeile, keine per-Episode-UI.**

```
┌─ Übersicht (Schritt 5) ──────────────────────────────────────┐
│ Planet der Ozeane (2024) · Staffel 2 · 12 Folgen            │
│                                                             │
│ Artwork:                                                    │
│   Staffel-Poster: bestehendes Bild wird behalten            │
│   Episode-Thumbs: 8 vorhanden, 4 werden generiert (ffmpeg)  │
│                                                             │
│ [Zurück]  [Überschreiben]                                   │
└─────────────────────────────────────────────────────────────┘
```

- **Kein Thumbnail-Preview in Schritt 3** (Artwork), weil keine manuelle Auswahl
- **Stattdessen:** Schritt 3 zeigt nur „Staffel-Poster" (wenn vorhanden) mit „Ersetzen"-Option
- **Episode-Thumbs:** Nur Status-Text in Schritt 5 („X vorhanden, Y werden generiert")
- **Begründung:** Manuelle Thumbnail-Auswahl bei 12+ Episoden = 12+ Klicks. Hintergrund-Worker ist die richtige Lösung, UI sollte das nicht aufbrechen.

---

## 6. „Behält/Aktualisiert"-Darstellung in Schritt 5

**Fakten:** Bestands-NFO/Bilder schützen; nur aktiv geänderte Feldgruppen/Rollen gezielt aktualisieren.

**Empfehlung: Zweispaltige Diff-Ansicht, nur geänderte Felder.**

```
┌─ Übersicht (Schritt 5) ──────────────────────────────────────┐
│ Planet der Ozeane (2024) · Staffel 2 · 12 Folgen            │
│                                                             │
│ Änderungen:                                                 │
│   NFO:                                                      │
│     Titel:          „Planet der Ozeane" → „Planet der Ozeane│
│                     (2024)" [aktualisiert]                  │
│     Erstausstrahlung: (leer) → „2024-03-15" [aktualisiert] │
│     Genre:          „Dokumentation" → „Dokumentation"       │
│                     [behalten]                              │
│                                                             │
│   Artwork:                                                  │
│     Staffel-Poster: bestehendes Bild [behalten]             │
│     Episode-Thumbs: 4 werden generiert [aktualisiert]       │
│                                                             │
│ [Zurück]  [Überschreiben]                                   │
└─────────────────────────────────────────────────────────────┘
```

- **Nur geänderte Felder** werden aufgelistet (nicht alle Felder)
- **Format:** `Feldname: „alt" → „neu" [Status]`
- **Status:** `[behalten]` (grau, durchgestrichen wenn ersetzt) oder `[aktualisiert]` (fett)
- **Begründung:** Nutzerin soll in 5 Sekunden sehen, was sich ändert — nicht alle Felder lesen müssen

**Präzedenzfall:** Git `diff`-Ansicht (nur geänderte Zeilen, alt/neu nebeneinander). Übernommen: die Fokussierung auf Änderungen.

---

## 7. Pseudomarkup: Episodenzeile (kompakt)

```html
<div class="episode-row" data-episode="S02E01">
  <div class="episode-file">
    <span class="filename" style="direction: rtl; text-overflow: ellipsis; overflow: hidden;">
      …SO2E01.Korallenriffe.mkv
    </span>
    <button class="info-chip" aria-label="NAS-Duplikat prüfen">ⓘ</button>
  </div>
  <div class="episode-target">
    <input type="text" value="S02E01" aria-label="Episode-Zuordnung" />
  </div>
  <div class="episode-status">
    <span class="chip chip-nas" role="status">✓ NAS</span>
  </div>
</div>
```

- `direction: rtl` auf Dateiname: Ende (S02E01) immer sichtbar, auch bei Ellipsis
- `role="status"` auf Chip: Screenreader lesen Status-Änderungen vor
- Kein Dropdown: Textfeld mit Auto-Vorschlag (Tab-Navigation, `Enter` = nächstes Feld)

---

## 8. Mobile/Keyboard/Scroll

- **Scrollcontainer:** `max-height: 70vh`, `overflow-y: auto`, `tabindex="-1"` (Pfeiltasten scrollen ohne Fokus-Verlust)
- **Sticky Header:** `position: sticky; top: 0`, 1px Bottom-Border (Audit: „1px Linien"), 40 px hoch (nicht 10–30 Zeilen — das war Missverständnis im Faktenpaket, gemeint war wahrscheinlich „10–30 Zeilen sichtbar")
- **< 640 px (Screenshot 2):** Tabelle kippt zu Card-Stack via CSS `display: block` auf Cells. Breakpoint angleichen an bestehenden Sidebar-Collapse (640 px im Screenshot)
- **Keyboard:** Tab-Reihenfolge: Header-Toggle → „Erkennen"-Button → erste Episode-Ziel-Feld → zweites … → „Weiter"-Button. `Enter` im Episoden-Feld = nächstes Feld (nicht Submit). `ESC` bei Dirty-State → Inline-Änderungsschutz-Dialog (nicht `alert()`)
- **Fokus-Ring:** 2px solid, Theme-Farbe, 3:1 Kontrast (Audit-Vorgabe). In allen 5 Themes testen.

---

## Zusammenfassung

| Aspekt | Empfehlung | Dissens/Risiko |
|---|---|---|
| Schritte | 5 + Schnellweg | Produktberater könnte 4 bevorzugen (Staffel in Schritt 2 integrieren) |
| Episodenmatrix | Hybrid Zeile/Card | Bruch mit Bestand (Cards → Zeilen) |
| Header | Segmented Control | Bei 3+ Entitätstypen zu breit → Dropdown |
| Status-Chips | Konsolidiert (grün/rot/neutral) | Farbkontrast in 5 Themes prüfen |
| Thumbnail | Nur Status-Text in Schritt 5 | Keine manuelle Auswahl (Faktenpaket) |
| Diff-Ansicht | Zweispaltig, nur Änderungen | Git-Diff-Präzedenz, nicht Sonarr |

**Offener Informationsbedarf:** Keiner. Alle Empfehlungen basieren auf Screenshots + Faktenpaket. Zwei Validierungen wären Nice-to-have (Theme-Farb-Kontrast der Chips, Tab-Reihenfolge bei 30 Zeilen), aber nicht entscheidungsblockierend.
