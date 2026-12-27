<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d49bae4f4ffenUurjBh643RDtw | Rolle: grafiker | Session: ses_d49ba6516ffeWe6cPbbVPkHnkd | Modell: opencode-go/qwen3.7-plus -->

# UX-Beratung: Stapel-Tagging Modal + Werkzeugkarte

> **Hinweis zur Designgrundlage:** `docs/designsprache.md` liegt im Arbeitsverzeichnis nicht vor — ich melde das Fehlen und arbeite ohne sie. Alle Empfehlungen beziehen sich auf das übergebene Faktenpaket + etablierte Plattform-Konventionen; wo die Designsprache später Farbtoken/Radius vorgibt, sind die Vorschläge dort einzupassen.

---

## 1. Werkzeugkarte: Hierarchie der drei Buttons

**Empfehlung — klare Primär/Sekundär/Tertiär-Schichtung:**

| Rolle | Button | Visuelle Kodierung |
|---|---|---|
| **Primär** | „Stapel-Vorschau" | Gefüllter Primary-Button (aktuelle `.btn-primary`-Farbe, **ohne** Gradient/Glow im disabled-Zustand — siehe §4) |
| **Sekundär** | „Familien-Check" | Outline-Button (1px Border, transparent fill, Text in Foreground) |
| **Tertiär** | „Verwaltung" | Ghost-Button (nur Text, kein Rahmen) oder reiner Textlink mit `chevron`-Icon |

**Begründung:** Derzeit drei gleichgewichtige Buttons → keine Klick-Hierarchie, Nutzer:in muss lesen statt zu scannen. Eine abgestufte Affordanz lenkt den Blick in <500 ms auf die Hauptaktion.

**Präzedenzfall (Gedächtnis-Referenz):** Apple Photos iOS wählt im Auswahlmodus exakt diese Schichtung — „Hinzufügen zu…" als Primary, „Teilen" als Outline, „Löschen" als destruktiver Ghost. Übernommen: Primäraktion visuell isoliert. Bewusst ignoriert: Apples destruktive Farbkodierung (hier irrelevant, Verwaltung ist neutral).

---

## 2. Mini-Wizard links (Schritt 1 → Schritt 2) + eindeutiger Startknopf

**Empfehlung — vertikaler 2-Schritt-Akkordeon, kein Tab-Strip:**

```
┌─────────────────────────────────────┐
│ ① Medien & Scope                    │  ← immer offen, aktiv
│   [Filter-Chips: Typ · Jahr · …]    │
│   „12 Titel ausgewählt"             │
├─────────────────────────────────────┤
│ ② Aktion wählen                     │  ← öffnet nach Step-1-Validierung
│   [Tag ergänzen ▾]  [Fam.-Check ☐]  │
│   ───────────────────────────────── │
│   [ ▶ Stapel-Vorschau starten ]     │  ← einziger Primary, Label mit Verb+Ziel
└─────────────────────────────────────┘
```

**Hierarchie-Texte (Beispiele):**
- Step-Label: „① Medien & Scope" / „② Aktion wählen" — Ziffer + Kurzname, nicht „Schritt 1 von 2" (spart Weißraum, semantisch klar).
- Startknopf: **„▶ Stapel-Vorschau starten"** (Verb + Substantiv; kein „Weiter", kein „OK").
- Inaktiver Zustand: Button disabled + darunter 1 Zeile Kontexttext („Wähle mindestens einen Titel"), **nicht** nur Tooltip.

**A11y:** `<ol>` mit `aria-current="step"` am aktiven Schritt; disabled-Button bleibt fokussierbar (`tabindex="0"`) mit `aria-disabled="true"` + zugänglichem Begründungstext im Klartext (nicht ausschließlich im `title`-Attribut).

---

## 3. Rechter Bereich: ruhiger 1-2-3 Leerzustand

**Empfehlung — illustrierter 3-Punkt-Leerzustand statt Badge-Flut:**

```
┌──────────────────────────────────────────┐
│                                          │
│        [neutrale Line-Illustration]      │
│                                          │
│   So funktioniert's:                     │
│   1. Filter setzen & Titel wählen        │
│   2. Aktion konfigurieren                │
│   3. „Stapel-Vorschau starten" klicken   │
│                                          │
│   ⓘ Emby- & NFO-Hinweise unten          │
└──────────────────────────────────────────┘
```

**Warum:** Die aktuellen Zählerbadges im Leerzustand erzeugen visuelle Lautstärke ohne Informationswert (0 Titel = 0 Badges). Ein nummerierter Kurz-Howto ersetzt beide Funktionen: erklärt den Flow **und** markiert den Leerzustand als intentional, nicht als Fehler.

**Präzedenzfall (Gedächtnis):** Linear's Empty States nutzen genau dieses Muster — 3-Schritt-Text + dezentte Illustration, keine Metriken. Übernommen: nummerierte Anleitung. Ignoriert: Linears CTA-Button im Leerzustand (hier redundant, da der Primary-Button links bereits sichtbar ist).

---

## 4. Anwenden-Knopf: valider Zustand + dynamische Zahl

**Empfehlung — Footer-Primary mit kontextueller Zahl:**

```
[ Schließen ]                    [ 12 Titel hinzufügen ]
                                  ↑ disabled wenn <1 || invalid
```

**Label-Dynamik:**
- 0 Titel oder invalid → `„Aktion anwenden"` disabled, neutral-grau, **ohne** Gradient/Glow (entspricht Faktenpaket: disabled ohne Glow).
- 1 Titel → `„1 Titel hinzufügen"`
- N Titel → `„N Titel hinzufügen"` (oder „entfernen", sobald Weiche kommt — 1 Satz siehe §8)
- Familien-Check aktiv → `„12 Titel prüfen"` (andere Verbkodierung, weil anderer Aktions-Typ)

**Visueller disabled-Zustand (kritisch für 5 Themes + forced-colors):**
- `opacity: 0.5` + `cursor: not-allowed` **allein reicht nicht** in forced-colors (Opacity wird dort oft ignoriert).
- Robust: `background: ButtonFace; color: GrayText; border: 1px solid ButtonBorder` — das sind CSS-System-Farben, die in allen 5 Themes UND `forced-colors: active` automatisch korrekt mappen.
- **Kein** Hover-Ripple, **kein** Shadow, **kein** Gradient — das ist die zentrale Forderung aus dem Faktenpaket und gleichzeitig der häufigste A11y-Fail.

**Präzedenzfall (Gedächtnis):** GOV.UK disabled buttons nutzen exakt diese System-Color-Mapping-Strategie und bestehen damit alle Contrast-Checker ohne Theme-spezifische Overrides. Übernommen: System-Farbtoken für disabled.

---

## 5. Statuszeile: nur relevante Zähler, keine Pillen

**Empfehlung — eine Zeile, drei Zahlen, Text-Trennung statt Badge-Container:**

```
12 Titel · 3 bereits markiert · 9 neu
```

**Warum keine Pillen:** Pillen/Chips erzeugen eigene Klick-Affordanz (Nutzer:in erwartet Interaktion). Reine Zahlen mit `·`-Trennung sind lesbar, aber nicht klickbar — das ist der gewünschte „ruhige" Charakter.

**Informationspriorität:**
1. **Gesamtzahl** (links, stärkstes Gewicht) — „was passiert"
2. **Bereits markiert** (Mitte, neutral) — Kontext, keine Aktion
3. **Neu** (rechts, leicht betont) — eigentlicher Delta-Wert

Falls „bereits markiert" = 0 → Segment ganz ausblenden (keine „0 bereits markiert"-Leiche).

---

## 6. ⓘ-Disclosure: Additiv-/NFO-Hinweise sichtbar halten

**Empfehlung — `<details>` mit sichtbarem Summary + Teaser-Text:**

```html
<details class="tag-hint-disclosure">
  <summary>ⓘ Wirkt sich auf Emby & NFO aus</summary>
  <p>„Additiv": Bestehende Tags bleiben erhalten, neue kommen dazu.
     In NFO-Dateien wird das <genre>-Element ergänzt, nicht ersetzt.</p>
  <p>Film vs. Serie: Bei Serien wird nur die Show-Level-NFO
     geschrieben, nicht jede Episode.</p>
</details>
```

**Warum kein reines Icon:** Ein isoliertes `ⓘ` ohne Text-Label wird von Screenreadern als „Info" vorgelesen — ohne Kontext. Die Kombination `ⓘ + Kurztext im Summary` (z. B. „Wirkt sich auf Emby & NFO aus") gibt allen Nutzer:innen einen Grund, das Disclosure zu öffnen.

**Visuell:** Summary mit leichtem Caret `▸` statt `▶` (Ruhe), geöffneter Zustand mit 1px Top-Border zur Abgrenzung vom Haupt-Content. **Nicht** komplett einfärben/rahmen — das würde die Hinweisebene zur gleichwertigen Aktionsfläche hochstufen.

**A11y:** Natives `<details>` ist bereits keyboard-/screenreader-fähig (Faktenpaket bestätigt). Zusätzlich: `aria-live="polite"` am Summary, falls sich der Hinweistext kontextabhängig ändert (z. B. anderer Wortlaut bei Serien-Filter).

---

## 7. Favoriten-Tags: appweit vs. lokal + Präsenz

**Empfehlung — lokal pro Nutzer:in, mit explizitem Leerzustand:**

| Aspekt | Entscheidung | Begründung |
|---|---|---|
| **Speicherort** | `localStorage` (nutzer:innen-lokal) | Appweite Favoriten erfordern User-Account + Sync — das Medienwerkzeug hat laut Faktenpaket kein auth-System. LocalStorage ist lizenzfrei, sofort verfügbar, überlebt Reload. |
| **Sichtbarkeit wenn vorhanden** | Horizontale Chip-Reihe, max. 7 sichtbar + „mehr"-Dropdown | Vermeidet Layout-Shift bei wachsender Liste. |
| **Sichtbarkeit wenn leer** | **Ein** unauffälliger Textlink: „＋ Dieses Tag zu Favoriten hinzufügen" direkt neben dem gewählten Tag — nicht als leere Fläche mit Erklärung. | Ein leerer „Favoriten-Bereich" ohne Inhalt erzeugt tote Weißfläche und fragt „warum ist das hier?". Der Inline-Link macht die Funktion discoverable, ohne Platz zu verbrauchen. |
| **1-Klick-Verhalten** | Chip-Klick = Tag sofort in Step-2 übernommen + visuelle Bestätigung (kurzer Border-Flash, kein Toast) | Toasts sind bei 1-Klick-Aktionen zu laut; ein subtiler Focus-Ring reicht. |

**Präzedenzfall (Gedächtnis):** macOS Finder Tag-Favoriten in der Sidebar — lokal, inline hinzufügbar, verschwindet komplett wenn leer. Übernommen: Inline-Hinzufügen statt separatem Dialog.

---

## 8. Ergänzen/Entfernen-Weiche (1 Satz, nur Anker)

Die Weiche „Tag hinzufügen vs. entfernen" wird **erst in einem späteren Schritt** konzipiert — für dieses Dossier ist nur der Anker relevant: Der Primary-Button-Label (§4) ist bereits so gewählt, dass er das Verb dynamisch austauschen kann (`hinzufügen` ↔ `entfernen`), ohne dass die Layout-Hierarchie neu gedacht werden muss.

---

## Chancen-Rückkanal: Stolpersteine & Quick-Wins

### Visuelle/interaktive Stolpersteine für den Handtest

1. **Disabled-Button in forced-colors:** Unbedingt in Windows High Contrast + iOS „Increase Contrast" + Android „High Contrast" testen — `opacity: 0.5` allein fällt dort oft unter den Tisch. Nur System-Colors (`ButtonFace`/`GrayText`) sind portabel.
2. **Zahlen-Dynamik im Primary-Label:** Bei `1 Titel` vs. `12 Titel` ändert sich die Button-Breite → Footer-Layout kann springen. Lösung: `min-width` auf dem Button oder numerische Breite reservieren.
3. **`<details>` im Modal:** Native `<details>` funktionieren, aber Safari <17 hat einen Bug, bei dem `aria-expanded` nicht automatisch am Summary gesetzt wird — ggf. manuell nachziehen.
4. **Mini-Wizard Step-2 vor Validierung:** Wenn Schritt 2 noch gesperrt ist, während Schritt 1 unvollständig, muss das visuell klar sein (grauer Background + `aria-disabled`), sonst wirkt es wie ein Bug.
5. **Favoriten-Chips + Tastatur:** Chip-Reihe braucht `roving tabindex`-Pattern, sonst springt der Fokus bei 10 Favoriten wild.

### UI-Quick-Wins (geringer Aufwand, hohe Wirkung)

- **Quick-Win 1:** Primary-Button im disabled-Zustand auf `cursor: not-allowed` + `pointer-events: none` setzen — verhindert frustrierte Klicks auf inaktive Elemente.
- **Quick-Win 2:** Statuszeilen-Zahlen mit `tabular-nums` (Font-Feature) rendern — verhindert Springen bei wechselnden Ziffernbreiten.
- **Quick-Win 3:** Leerzustand-Howto mit `prefers-reduced-motion` prüfen — falls später Micro-Animationen dazukommen, müssen sie respektiert werden.
- **Quick-Win 4:** Focus-Ring auf allen interaktiven Elementen mit `:focus-visible` statt `:focus` — verhindert hässliche Ringe bei Maus-Klicks, erhält sie für Tastatur.

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **Theme-Abgleich:** Die 5 Themes sind im Faktenpaket nicht einzeln aufgeführt — im Bauplan bitte `style.css` nach `:root[data-theme="…"]` durchzählen und pro Theme den disabled-Button-Kontrast messen (WCAG AA ≥ 3:1 für UI-Komponenten).
2. **Footer-Höhe:** Wenn der Primary-Button-Label von „Aktion anwenden" (17 Zeichen) auf „12 Titel hinzufügen" (20 Zeichen) wechselt, wächst der Button — bitte im bestehenden CSS prüfen, ob der Modal-Footer `flex-wrap` erlaubt oder eine feste Höhe hat.
3. **Familien-Check-Checkbox:** Im Faktenpaket als „Ausnahme" bezeichnet — unklar, ob das eine Checkbox in Step 2 ist oder ein separater Flow. Bitte im bestehenden `index.html` Zeile ~1195 nachsehen, ob der Button „Familien-Check" bereits ein Modal öffnet oder inline arbeitet; davon hängt die Wizard-Integration ab.
4. **Tagwahl-Dropdown:** „Tag ergänzen ▾" im Vorschlag — ist das ein natives `<select>`, ein Custom-Dropdown oder eine Combobox mit Suche? Bei >20 Tags ist ein natives `<select>` unbrauchbar, dann wäre eine Combobox (`role="combobox"`) Pflicht.
5. **NFO-Hinweis-Text:** Der Faktenpaket erwähnt „Additiv-/Rücknahme in Emby/NFO-Film-vs-Serie" — die exakte Textformulierung (ob „Additiv" ein Label oder ein erklärender Satz ist) muss inhaltlich geklärt werden, bevor das `<details>`-Summary formuliert wird.

---

## Offener Informationsbedarf

**[grafiker] benötigt:**
- Echte Screenshots des aktuellen Modal-Zustands (leer + befüllt) in mindestens einem Theme, um die heutige Badge-Dichte und Footer-Höhe visuell zu validieren.
- Das komplette Theme-Farb-Set (5 × Primary/Background/Foreground/Border) als Token-Tabelle, um disabled-Button-Kontraste vor der Implementierung rechnerisch zu prüfen.
- Eine Entscheidung, ob der Familien-Check ein Inline-Schritt oder ein separates Modal ist — davon hängt die Wizard-Topologie maßgeblich ab.

---

**Zusammenfassung in Alltagssprache (für Alex):**
Die wichtigste Änderung ist eine klare Hierarchie: Ein Hauptbutton auf der Werkzeugkarte, ein zweistufiger Mini-Flow links, ein ruhiger Lehrzustand rechts, und ein Anwenden-Knopf, der seine Beschriftung mit der Titelzahl ändert und in allen 5 Themes + Barrierefrei-Modi korrekt grau aussieht. Die größten Stolpersteine beim Testen sind der disabled-Zustand in High-Contrast-Modi und das Springen des Footers bei wechselnden Button-Labels. Drei Quick-Wins (Tabular-Ziffern, `focus-visible`, `pointer-events: none` auf disabled) bringen mit minimalem Aufwand sichtbare Polish-Wirkung.

# Resume: Geschärfte Empfehlungen auf Basis der vier Ansichten

> **Korrektur vorab:** Die `localStorage`-Empfehlung für Favoriten-Tags war falsch — es handelt sich um **eine** serverseitig synchronisierte Funktion (bisherige `quick_tags`), einheitlich benannt als **„Favoriten-Tags"**. Kein zweites Konzept, kein lokaler Fallback. Die Empfehlung unten ist entsprechend ersetzt.

---

## 1. Werkzeugkarte: Hierarchie bleibt, aber Reihenfolge bestätigt

Screenshot 04 zeigt die aktuelle Reihenfolge **Verwaltung → Familien-Check → Stapel-Vorschau**. Die Primary/Sekundär/Tertiär-Schichtung bleibt richtig, aber die **visuelle Platzierung** muss angepasst werden:

- **Stapel-Vorschau** = Primary (rechts positioniert, da sie den Hauptflow startet)
- **Familien-Check** = Secondary (Mitte, gleicher Wizard, anderer Einstieg)
- **Verwaltung** = Tertiary/Ghost (links, seltener genutzt)

**Begründung:** Wenn Familien-Check dasselbe Modal auf `profile_gap` öffnet, ist er **gleichwertig** zur Stapel-Vorschau — nur mit anderer Step-2-Konfiguration. Das bedeutet: Beide sollten als Outline-Buttons gleicher Stärke erscheinen, aber der Primary-Akzent liegt auf Stapel-Vorschau, weil sie der häufigere Flow ist. Verwaltung bleibt Ghost.

---

## 2. Modal-Layout: 200-Block-Hierarchie auflösen

Das Kernproblem aus Screenshot 02: **Drei Zahlen konkurrieren** — „1–200/280" (Limitbanner), „17 von 17" (Auswahl), „Zeige 1–24 von 280" (Pager). Das ist visuell und inhaltlich inkonsistent.

**Empfehlung — klare Informationshierarchie von oben nach unten:**

```
┌─────────────────────────────────────────────────────────┐
│ ⚠ Block 1–200 von 280 · 80 Titel außerhalb dieses Blocks│  ← Limitbanner (gelb, 1 Zeile)
├─────────────────────────────────────────────────────────┤
│                                                         │
│ [Filter/Scope]                                          │
│                                                         │
│ ☑ 17 von 24 sichtbar ausgewählt                         │  ← Auswahlstatus (Primary-Text)
│ 9 ausgefiltert (FSK/Genre)                              │  ← Filter-Hinweis (sekundär, grau)
│                                                         │
│ [Titel-Liste mit Checkboxen]                            │
│                                                         │
│ Pager: 1–24 von 280 · [Nur sichtbare behalten]         │  ← Pager + Option
└─────────────────────────────────────────────────────────┘
```

**Warum diese Reihenfolge:**
1. **Limitbanner oben** — warnt sofort, dass 80 Titel nicht im aktuellen Block sind. Nicht versteckt, aber auch nicht als Alarm.
2. **Auswahlstatus direkt über der Liste** — bezieht sich auf die **sichtbaren** 24, nicht auf den Block. „17 von 24 sichtbar ausgewählt" ist präziser als „17 von 17" (was war das?).
3. **Pager unten** — ist Navigation, keine Statusinfo.

**Textliche Gestaltung des Limitbanners:**
- **Nicht:** „max. 200" (technisch, abstrakt)
- **Sondern:** „Block 1–200 von 280 · 80 Titel außerhalb dieses Blocks" (konkret, erklärend)
- Falls bereits vorhandene Elemente herausgefiltert werden (already-present): „Block 1–200 von 280 · 12 bereits mit Tag · 68 außerhalb"

---

## 3. Auswahlstatus: Seitenbezogen und wahr

**Kritische Regel:** Die Auswahlzahl muss sich **immer auf den aktuellen 200-Block** beziehen, nicht auf die Gesamtmenge.

**Statuszeile (unter dem Limitbanner, über der Liste):**

```
17 von 24 sichtbar ausgewählt · 9 ausgefiltert
```

**Wenn bereits vorhandene Elemente herausgefiltert werden:**
```
17 von 20 sichtbar ausgewählt · 4 bereits mit Tag · 9 ausgefiltert
```

**Warum nicht „17 von 17":** Das ist mehrdeutig — meint es 17 von 17 ausgewählten? Von 17 sichtbaren? Von 17 im Block? Die explizite Nennung „von 24 sichtbar" macht den Bezug glasklar.

**„Nur sichtbare behalten"-Button:** Direkt neben dem Pager, als Outline-Button. Label: **„Nur sichtbare behalten"** (nicht „Auswahl zurücksetzen" — das ist destruktiv konnotiert).

---

## 4. Apply-Label: Dynamisch, seitenbezogen, wahr

**Footer-Apply-Button:**

```
[ 17 Titel hinzufügen ]
```

**Regeln:**
- Zahl = **Anzahl ausgewählter Titel im aktuellen Block** (nicht gesamt, nicht sichtbar, sondern ausgewählt).
- Wenn 0 ausgewählt → disabled, Label: **„Aktion anwenden"** (keine Zahl).
- Wenn 1 ausgewählt → **„1 Titel hinzufügen"**.
- Wenn Familien-Check aktiv → **„17 Titel prüfen"** (anderes Verb, weil anderer Aktions-Typ).
- **Kritisch:** Wenn der User den Pager wechselt, leert sich die Auswahl → Button wird sofort disabled. Kein „17" im Label, wenn die Auswahl weg ist.

**Disabled-Zustand (5 Themes + forced-colors):**
- **Normalmodus:** `background: var(--bg-input); color: var(--text-muted); border: 1px solid var(--border-light);` **Kein** Gradient, **kein** Glow, **kein** Shadow.
- **forced-colors:** `background: ButtonFace; color: GrayText; border: 1px solid ButtonBorder;`
- **Nicht** `opacity: 0.5` allein — das fällt in forced-colors durch.

---

## 5. Statuszeile: Nur relevante Zähler, keine Pillen

**Empfehlung bleibt:** Text-Trennung mit `·`, keine Badge-Container.

**Beispiel:**
```
17 ausgewählt · 4 bereits mit Tag · 9 ausgefiltert
```

**Informationspriorität:**
1. **ausgewählt** (links, stärkstes Gewicht) — „was passiert"
2. **bereits mit Tag** (Mitte, neutral) — Kontext, warum manche fehlen
3. **ausgefiltert** (rechts, grau) — erklärend, keine Aktion

**Wenn alle 0 sind** (leerer Zustand): Statuszeile komplett ausblenden, nicht „0 ausgewählt · 0 bereits · 0 ausgefiltert" anzeigen.

---

## 6. ⓘ-Disclosure: Additiv-/NFO-Hinweise

**Empfehlung bleibt:** Natives `<details>` mit sichtbarem Summary + Teaser-Text.

**Summary-Text:** **„ⓘ Wirkt sich auf Emby & NFO aus"** (nicht nur „ⓘ").

**Geöffneter Zustand:**
```
ⓘ Wirkt sich auf Emby & NFO aus
─────────────────────────────────────
„Additiv": Bestehende Tags bleiben erhalten, neue kommen dazu.
In NFO-Dateien wird das <genre>-Element ergänzt, nicht ersetzt.

Film vs. Serie: Bei Serien wird nur die Show-Level-NFO
geschrieben, nicht jede Episode.
```

**Visuell:** Summary mit leichtem Caret `▸`, geöffneter Zustand mit 1px Top-Border. **Nicht** einfärben/rahmen — das würde die Hinweisebene zur Aktionsfläche hochstufen.

---

## 7. Favoriten-Tags: Serverseitig, moderate Prominenz

**Korrektur:** Keine `localStorage`, sondern **serverseitig synchronisiert** (einheitliche Bezeichnung für bisherige `quick_tags`).

**UI-Präsenz:**
- **Wenn vorhanden:** Horizontale Chip-Reihe über der Tag-Combobox, max. 7 sichtbar + „mehr"-Dropdown.
- **Wenn leer:** **Ein** Textlink: **„＋ Dieses Tag zu Favoriten hinzufügen"** direkt neben dem in der Combobox gewählten Tag.
- **1-Klick-Verhalten:** Chip-Klick = Tag sofort in Step-2 übernommen + visueller Fokus-Ring (kein Toast).

**Wording:** Durchgehend **„Favoriten-Tags"** (nicht „Schnell-Tags", „Quick Tags", „1-Klick-Tags"). Einheitlich, serverseitig, kein zweites Konzept.

---

## 8. Familien-Check: Same Wizard, andere Step-2-Konfiguration

**Topologie:** Familien-Check-CTA öffnet **dasselbe Modal**, aber Step 2 zeigt:
- **Profil-Auswahl** (`profile_gap`) statt Tag-Combobox
- **Optionale Kategorie** statt Tagwahl

**Visuell:** Step 1 (Medien/Scope) bleibt identisch. Step 2 ändert nur die Eingabefelder. Der Apply-Button-Label wechselt von **„N Titel hinzufügen"** zu **„N Titel prüfen"**.

**Warum kein separater Dialog:** Sonst müssten Nutzer:innen zwei Flows lernen. Same Wizard = eine mentale Karte.

---

## 9. Already-present-Filter: UI-Präsenz ohne technisches Konzept

**Problem:** Bereits vorhandene Elemente konsumieren Plätze im 200-Block, wenn sie nicht herausgefiltert werden.

**Empfehlung — UI-Präsenz:**
- **Im Limitbanner:** „Block 1–200 von 280 · 12 bereits mit Tag · 68 außerhalb"
- **In der Statuszeile:** „4 bereits mit Tag" (siehe §5)
- **In der Liste:** Bereits vorhandene Titel mit grauem Badge **„bereits mit Tag"** markieren, aber **nicht** ausblenden — Nutzer:in soll sehen, was schon da ist.

**Benennung:** **„bereits mit Tag"** (nicht „already present", nicht „dupliziert"). Klar, deutsch, nicht-technisch.

---

## 10. Watchouts & Quick-Wins

### Visuelle/interaktive Stolpersteine

1. **Zahleninkonsistenz in Screenshot 02:** „17 von 17" + „Zeige 1–24 von 280" + „max. 200" — das muss aufgelöst werden (siehe §2).
2. **Pagerwechsel leert Auswahl:** Wenn der User auf Seite 2 wechselt, wird die Auswahl geleert → Apply-Button muss **sofort** disabled werden. Kein verzögertes Update.
3. **Already-present-Filter im Backend:** Wenn das Backend bereits vorhandene Elemente herausfiltert, muss die UI das **vorher** anzeigen („12 bereits mit Tag"), sonst wundert sich der User, warum die Liste kürzer ist.
4. **Tag-Combobox bei >20 Tags:** Natives `<select>` ist unbrauchbar → Combobox mit Suche (`role="combobox"`) Pflicht.
5. **Fokus-Ring auf Checkboxen:** Wenn Nutzer:innen einzeln haken, muss der Fokus-Ring sichtbar bleiben (nicht nur `:focus`, sondern `:focus-visible`).

### UI-Quick-Wins

- **Quick-Win 1:** Statuszeilen-Zahlen mit `font-variant-numeric: tabular-nums` — verhindert Springen bei wechselnden Ziffernbreiten.
- **Quick-Win 2:** Limitbanner mit `role="status"` + `aria-live="polite"` — Screenreader lesen die Warnung vor, ohne dass der Fokus springt.
- **Quick-Win 3:** Apply-Button-Label mit `aria-live="polite"` — wenn sich die Zahl ändert, wird das neue Label vorgelesen.
- **Quick-Win 4:** Already-present-Badge in der Liste mit `aria-label="Bereits mit Tag X"` — Screenreader erklären, warum der Titel grau ist.

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **Already-present-Filter:** Wird das Backend die bereits vorhandenen Elemente **vor** dem 200-Block-Rendering herausfiltern, oder werden sie in der Liste angezeigt, aber nicht zählbar? Davon hängt ab, ob die UI „12 bereits mit Tag" **vor** oder **nach** dem Rendering weiß.
2. **Pagerwechsel + Auswahl:** Wenn der User auf Seite 2 wechselt und die Auswahl geleert wird — soll ein Bestätigungsdialog kommen („Auswahl wird geleert, fortfahren?"), oder soll es still passieren?
3. **Familien-Check-Apply:** Wenn Familien-Check aktiv ist und der User „N Titel prüfen" klickt — öffnet sich dann ein **zweiter** Dialog mit den Prüfungsergebnissen, oder wird das Ergebnis inline angezeigt?
4. **Favoriten-Tags-Combobox:** Wenn ein Favoriten-Tag in der Combobox ausgewählt wird — soll es dann **zusätzlich** in der Favoriten-Reihe erscheinen, oder wird es **ersetzt**?

---

**Zusammenfassung in Alltagssprache (für Alex):**
Die wichtigste Änderung ist die Auflösung der Zahleninkonsistenz: Der Limitbanner sagt jetzt „Block 1–200 von 280 · 80 außerhalb", die Auswahlzeile sagt „17 von 24 sichtbar ausgewählt", und der Apply-Button zeigt nur die Zahl im aktuellen Block. Der Familien-Check nutzt denselben Wizard, nur mit anderer Step-2-Konfiguration. Favoriten-Tags sind serverseitig synchronisiert, einheitlich benannt, und erscheinen als Chip-Reihe über der Combobox. Die größten Stolpersteine sind der Pagerwechsel (leert Auswahl sofort) und der already-present-Filter (muss vor dem Rendering sichtbar sein).
