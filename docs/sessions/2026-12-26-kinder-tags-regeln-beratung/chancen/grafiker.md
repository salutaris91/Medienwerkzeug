<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4d88b4edffePsW3lfriDv2u0t | Rolle: grafiker | Session: ses_d4d8806f1ffehVUCfIDKWQRD4P | Modell: opencode-go/qwen3.7-plus -->

# UX/UI-Chancen-Rückkanal: Tag-System & Bulk-Dialog

**Hinweis vorab:** `docs/designsprache.md` fehlt im Arbeitsverzeichnis. Ich arbeite ohne sie und stütze mich auf allgemeine UX-Prinzipien (Hierarchie, Weißraum, Kontrast, Affordanz) sowie die übergebenen Markup-/JS-Fakten. Abweichungen von einer später nachgelieferten Designsprache müssten explizit begründet werden.

---

## Kurzfassung (Alltagssprache)

Das bestehende Tag-System zeigt eine **solide Grundstruktur** mit klarer Trennung zwischen Einstellungen (Profile), Modal (Einzelauswahl) und Bulk-Dialog (Massenoperation). Die **Hierarchie ist intakt**: Profile → Tags → Freigaben → Preview → Apply folgt einer logischen Progression. Drei konkrete Chancen für mehr Klarheit:

1. **Bulk-Dialog**: Status-Zähler sind gut, aber die Ergebnisliste braucht visuelle Gruppierung nach Status (z. B. "wird hinzugefügt" vs. "bereits vorhanden") — aktuell vermutlich eine flache Liste ohne klare Trennung.
2. **Tag-Modal**: "Vormerken-Hinweis" ist kognitiv belastend — Nutzer müssen verstehen, dass Tags nicht sofort, sondern bei nächster Synchronisation gesetzt werden. Besser: explizites "Wird angewendet bei…" mit Zeitangabe oder Trigger.
3. **Regel-Auswahl (Konzept)**: Der vorgeschlagene MVP-Ansatz (FSK + "hat Tag noch nicht" als Filter, dann manuelle Checkbox-Abwahl) ist richtig — vermeidet KI-Automatik, hält den Mensch in der Kontrolle. Preview muss Regeln, Trefferzahl und Tag-Ziel **gleichzeitig sichtbar** halten (nicht erst nach Klick auf "Vorschau aktualisieren").

**Offene visuelle Unsicherheiten** (siehe unten): Ich habe den aktuellen Endstand nicht live gesehen — Screenshots sind nur vor dem Feature vorhanden. Einige Aussagen (z. B. genaue Farbwahl für Status-Badges, Abstände zwischen Chips) basieren auf Annahmen über Standard-UI-Patterns.

---

## Detaillierte Einschätzung (mit Fachvokabular)

### 1. Einstellungen (`tags_settings_ui.js`)

**Ist-Zustand (laut Faktenpaket):** Profile mit Name, Emby-Tag, max FSK; Schnell-Tags; read-only Emby-Import.

**Chancen:**
- **Hierarchie der Profile**: Falls mehrere Profile nebeneinander stehen, braucht es eine klare visuelle Gewichtung — das aktive/ausgewählte Profil sollte durch **Kontrast** (z. B. stärkerer Border, subtiler Hintergrund) hervortreten, nicht nur durch Textgröße.
- **Read-only Emby-Import**: Muss als "Information, nicht editierbar" erkennbar sein — entweder durch **reduzierte Sättigung** (grau statt schwarz) oder ein dezentes Lock-Icon. **Affordanz**: Keine Hover-Effekte, die Editierbarkeit suggerieren.
- **Schnell-Tags**: Falls es sich um vordefinierte Tags handelt, die oft verwendet werden, sollten sie als **wiederkehrende Elemente** (z. B. Pills/Chips) gestaltet sein, nicht als Textliste.

**Präzedenzfall 1: Spotify Playlists**
Spotify zeigt "Quick picks" als horizontal scrollbare Chips mit klarem Border und Hover-State. **Übernommen**: Chip-Design für Schnell-Tags. **Ignoriert**: Scroll-Horizontalität (bei 5–10 Tags reicht vertikale Liste).

**Präzedenzfall 2: Notion Database Properties**
Notion trennt editierbare Properties (schwarzer Text, Cursor ändert sich) von read-only Properties (grauer Text, kein Cursor-Change). **Übernommen**: Visuelle Trennung editierbar vs. read-only durch Textfarbe und Cursor.

---

### 2. Tag-Modal (`tags_modal_ui.js`)

**Ist-Zustand:** Kleines Modal "Tags & Freigaben wählen", Profile-Chips/Checkboxen mit FSK-Badge, Vorschläge ohne Vorauswahl, Vormerken-Hinweis, Schnell-Tags, Freitext, ESC, Focus-Return.

**Chancen:**
- **Profile-Chips mit FSK-Badge**: Die Kombination aus Chip (Profil) + Badge (FSK) ist gut, aber das Badge muss **subordiniert** sein — kleiner, weniger Kontrast, rechtsbündig im Chip. Sonst konkurrieren zwei Elemente um Aufmerksamkeit.
- **Vorschläge ohne Vorauswahl**: Richtig — vermeidet versehentliches Anwenden. Aber: Vorschläge brauchen eine **eigene Sektion** mit Überschrift ("Vorschläge basierend auf…"), sonst wirken sie wie Teil der Hauptauswahl.
- **Vormerken-Hinweis**: Der Begriff "Vormerken" ist unklar. Besser: **"Tags werden angewendet bei nächster Synchronisation"** oder **"Wird gesetzt, sobald der Film in Emby aktualisiert wird"**. Kognitiv leichter verdaulich.
- **Focus-Return nach ESC**: Gute Accessibility. Aber: Fokus sollte **nicht einfach zurück**, sondern auf den **auslösenden Button** — sonst springt der Fokus willkürlich.

**Präzedenzfall 3: GitHub Labels-Modal**
GitHub zeigt Labels als Checkbox-Liste mit Farb-Badges. Vorschläge ("Recently used") sind durch eine Trennlinie + Überschrift abgesetzt. **Übernommen**: Trennung Hauptauswahl vs. Vorschläge durch visuelle Hierarchie (Linie + Überschrift). **Ignoriert**: Farb-Badges (FSK-Badges sind bereits farbig, weitere Farben überladen).

---

### 3. Bulk-Dialog (`tags_batch_ui.js`)

**Ist-Zustand:** Bereich wählen (Sammlung/Kategorie/Ordner), Ziele, Tag-Checkboxen/Quicktags/Freitext, Preview berechnen, Status-Zähler und Ergebnisliste nach Status; Zeile: Film/Serie, Titel, FSK, Status, neue Tags, Hinweise; Apply. Noch keine per-Titel-Checkbox, Filter oder Ergebnis-Suche. Emby-Apply add-only mit Read-back.

**Chancen:**
- **Status-Zähler**: Gut, aber die **Ergebnisliste** braucht visuelle Gruppierung. Aktuell vermutlich eine flache Liste — besser: **Accordion-ähnliche Sektionen** nach Status ("Wird hinzugefügt (12)", "Bereits vorhanden (8)", "Fehler (2)"). Jede Sektion aufklappbar, Standardzustand: erste Sektion offen.
- **Zeile: Film/Serie, Titel, FSK, Status, neue Tags, Hinweise**: Das sind 6 Spalten — zu viel für eine Tabelle. **Hierarchie-Problem**: Was ist die Hauptinformation? Vermutlich "Titel" + "neue Tags". FSK und Status können als **Badges** rechtsbündig im Titel-Feld stehen, Hinweise als Tooltip oder Untertext.
- **Preview berechnen**: Der Button "Preview berechnen" impliziert, dass die Preview nicht live ist. Besser: **Live-Counter** ("12 Filme werden aktualisiert") neben den Filtern, Button nur für "Vorschau aktualisieren" wenn Filter geändert wurden.
- **Add-only mit Read-back**: Gut — vermeidet versehentliches Entfernen. Aber: Nach Apply sollte eine **klare Bestätigung** kommen ("12 Tags erfolgreich hinzugefügt") mit Option, die Aktion rückgängig zu machen (falls technisch möglich).

**HTML-Mockup: Bulk-Dialog mit visueller Gruppierung**

```html
<div class="bulk-dialog">
  <div class="scope-selection">
    <label>Bereich wählen:</label>
    <select>
      <option>Sammlung: Kinderfilme</option>
      <option>Kategorie: Animation</option>
      <option>Ordner: /movies/kids</option>
    </select>
  </div>

  <div class="tag-targets">
    <label>Tags anwenden:</label>
    <div class="tag-chips">
      <span class="chip selected">FSK 0</span>
      <span class="chip selected">Kinderfilm</span>
      <span class="chip">Jugendfrei</span>
    </div>
  </div>

  <div class="preview-summary">
    <div class="counter">
      <strong>12</strong> Filme werden aktualisiert
    </div>
    <button class="btn-secondary">Vorschau aktualisieren</button>
  </div>

  <div class="results-grouped">
    <div class="result-section expanded">
      <div class="section-header">
        <span class="status-badge success">Wird hinzugefügt</span>
        <span class="count">12</span>
        <button class="toggle">▼</button>
      </div>
      <div class="section-content">
        <div class="result-row">
          <div class="title">
            <span class="title-text">Die Eiskönigin</span>
            <span class="fsk-badge">FSK 0</span>
          </div>
          <div class="new-tags">
            <span class="tag">FSK 0</span>
            <span class="tag">Kinderfilm</span>
          </div>
        </div>
        <!-- weitere Zeilen -->
      </div>
    </div>

    <div class="result-section collapsed">
      <div class="section-header">
        <span class="status-badge info">Bereits vorhanden</span>
        <span class="count">8</span>
        <button class="toggle">▶</button>
      </div>
    </div>
  </div>

  <div class="actions">
    <button class="btn-primary">Tags anwenden</button>
    <button class="btn-secondary">Abbrechen</button>
  </div>
</div>
```

**Visuelle Hierarchie im Mockup:**
- **Scope + Tag-Ziele** oben (Primäraktion)
- **Preview-Counter** prominent in der Mitte (entscheidet über Apply)
- **Ergebnisse gruppiert** nach Status (sekundär, aber einsehbar)
- **Actions** unten (tertiär, aber klar positioniert)

---

### 4. Konzept: Regelbasierte Bestandsauswahl (MVP)

**Ist-Zustand (laut Faktenpaket):** `collection_matcher.py` existiert, aber sein Matching dient TMDb-Schlagwort-/Text-/Genre-Zuordnung für Sammlungen, nicht vorhandene Regeln für Kinder-Freigabe/Bestands-Bulk. UI-MVP für Regel-Auswahl soll nicht ausgeweitet werden.

**Vorschlag für nutzbare erste Stufe:**

**Filter als wenige konkrete Bedingungen:**
1. **FSK ≤ X** (Dropdown: 0, 6, 12, 16, 18)
2. **Hat Tag noch nicht** (Dropdown: alle vorhandenen Tags)
3. **Genre** (nur wenn Datenquelle/Qualität erklärt ist — sonst weglassen)

**Live-Counter + "Vorschau aktualisieren":**
- Counter zeigt **sofort** nach Filter-Änderung: "X Filme entsprechen den Filtern"
- Button "Vorschau aktualisieren" nur nötig, wenn die Preview-Liste neu geladen werden muss (z. B. nach Scope-Wechsel)

**Manuelle Checkbox-Abwahl in Trefferliste:**
- Nach Filterung: Liste aller Treffer mit Checkboxen (Standard: alle ausgewählt)
- Nutzer kann einzelne Titel abwählen
- Apply wirkt nur auf ausgewählte Titel

**Preview muss klar sichtbar halten:**
- **Regeln** (FSK ≤ 6, hat Tag "Kinderfilm" noch nicht)
- **Trefferzahl** (12 Filme)
- **Tag-Ziel** (wird hinzugefügt: "FSK 0", "Kinderfilm")

**KI-Idee (optional, nie automatisch):**
- Separate Spalte/Badge: "KI-Vorschlag" (z. B. "Basierend auf Beschreibung: wahrscheinlich Kinderfilm")
- **Nie vorausgewählt** — Nutzer muss explizit auswählen
- **Mensch-Kontrolle**: Gleiche Preview wie bei manuellen Tags, kein Auto-Write

**Präzedenzfall 1: Apple Photos "Memories"**
Apple schlägt "Memories" vor (z. B. "Sommer 2024"), aber der Nutzer muss explizit bestätigen. **Übernommen**: Vorschlag als separate Option, nie automatisch angewendet. **Ignoriert**: Vollautomatische Erstellung (hier: Mensch muss entscheiden).

**Präzedenzfall 2: Gmail Filter-Regeln**
Gmail zeigt "Filter erstellen" mit konkreten Bedingungen (Absender, Betreff, hat Wörter). Live-Counter: "X Nachrichten entsprechen diesem Filter". **Übernommen**: Konkrete Bedingungen + Live-Counter. **Ignoriert**: Komplexität (Gmail erlaubt Dutzende Bedingungen — hier: auf 2–3 beschränken).

---

## Konkrete Stolpersteine für den Handtest

1. **Bulk-Dialog: Status-Gruppierung**
   - **Prüfen**: Wird die Ergebnisliste nach Status gruppiert? Falls ja: Sind die Sektionen aufklappbar? Falls nein: Ist die Liste bei >50 Treffern scrollbar, ohne dass der Header verschwindet?
   - **Risiko**: Bei 200 Treffern (MAX_BATCH_ITEMS) wird die Liste unübersichtlich, wenn nicht gruppiert.

2. **Tag-Modal: Focus-Return nach ESC**
   - **Prüfen**: Springt der Fokus nach ESC wirklich auf den auslösenden Button zurück? Oder springt er an den Anfang des Dokuments?
   - **Risiko**: Keyboard-Nutzer verlieren den Kontext, wenn der Fokus willkürlich springt.

3. **Bulk-Dialog: Preview-Button vs. Live-Counter**
   - **Prüfen**: Gibt es einen Button "Preview berechnen" oder einen Live-Counter? Falls Button: Wird er nach Filter-Änderung automatisch aktiviert? Falls Live-Counter: Wird er sofort aktualisiert?
   - **Risiko**: Nutzer ändert Filter, vergisst "Preview berechnen" und wendet alte Preview an.

4. **Einstellungen: Read-only Emby-Import**
   - **Prüfen**: Ist visuell klar, dass der Emby-Import read-only ist? Gibt es Hover-Effekte, die Editierbarkeit suggerieren?
   - **Risiko**: Nutzer versucht zu editieren, frustriert wenn es nicht geht.

5. **Tag-Modal: Vormerken-Hinweis**
   - **Prüfen**: Ist der Begriff "Vormerken" verständlich? Weiß der Nutzer, wann Tags angewendet werden?
   - **Risiko**: Nutzer denkt, Tags sind sofort gesetzt, wundert sich wenn sie nicht sofort in Emby erscheinen.

---

## UI-Quick-Wins (geringer Aufwand, hoher Impact)

1. **Status-Badges mit konsistenter Farbgebung**
   - "Wird hinzugefügt": Grün (success)
   - "Bereits vorhanden": Blau (info)
   - "Fehler": Rot (error)
   - **Aufwand**: Minimal (CSS-Klassen)
   - **Impact**: Hohe visuelle Klarheit

2. **FSK-Badges als einheitliches Design-Element**
   - Überall gleich: kleine Pill, grauer Hintergrund, schwarzer Text, abgerundete Ecken
   - **Aufwand**: Minimal (einmal definieren, überall verwenden)
   - **Impact**: Konsistente visuelle Sprache

3. **Tag-Chips mit Hover-State**
   - Hover: leichter Hintergrund-Wechsel, Cursor ändert sich zu Pointer
   - **Aufwand**: Minimal (CSS)
   - **Impact**: Klare Affordanz (klickbar)

4. **Accordion für Ergebnisliste**
   - Standard: erste Sektion offen, andere geschlossen
   - **Aufwand**: Mittel (JS für Toggle)
   - **Impact**: Hohe Übersichtlichkeit bei vielen Treffern

5. **Tooltip für Hinweise in Bulk-Dialog**
   - Statt "Hinweise" als Spalte: Icon (ℹ️) mit Tooltip
   - **Aufwand**: Minimal (CSS + JS)
   - **Impact**: Weniger visuelle Unruhe, Details auf Anfrage

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **Genaue Farbwahl für Status-Badges**: Welche Farben werden aktuell verwendet? Gibt es ein bestehendes Farbpalette (z. B. in CSS-Variablen)? Falls ja: sollten die Status-Badges daran angelehnt werden.

2. **Abstände zwischen Chips/Elementen**: Gibt es ein bestehendes Spacing-System (z. B. 4px, 8px, 16px)? Falls ja: sollten Abstände konsistent daran ausgerichtet werden.

3. **Responsive Design**: Wird das Tag-Modal und der Bulk-Dialog auch auf mobilen Geräten verwendet? Falls ja: müssen die Layouts für kleine Bildschirme angepasst werden (z. B. Chips umbrechen, Tabelle scrollbar).

4. **Accessibility**: Sind alle interaktiven Elemente per Keyboard erreichbar? Gibt es ARIA-Labels für Screen-Reader? (Focus-Return ist schon gut, aber reicht das?)

5. **Performance bei 200 Treffern**: Wird die Ergebnisliste virtualisiert (nur sichtbare Zeilen gerendert)? Falls nein: könnte es bei 200 Treffern zu Verzögerungen kommen?

6. **Fehlerbehandlung im Bulk-Dialog**: Was passiert, wenn ein Tag nicht angewendet werden kann (z. B. Emby-API-Fehler)? Wird der Fehler pro Zeile angezeigt? Gibt es eine Zusammenfassung am Ende?

---

## Offener Informationsbedarf

**[grafiker] benötigt:**
- Screenshots des **aktuellen Endstands** (Einstellungen, Tag-Modal, Bulk-Dialog) — die vorhandenen Screenshots sind nur vor dem Feature.
- Genaue CSS-Variablen für Farben, Abstände, Typografie (falls vorhanden).
- Information, ob ein Design-System/Styleguide existiert (auch informell).

Ohne diese Informationen basieren einige Aussagen auf Annahmen über Standard-UI-Patterns. Die HTML-Mockups sind **konzeptionell** und müssen an die bestehende Designsprache angepasst werden.

---

## Zusammenfassung

Das Tag-System hat eine **solide Grundlage** mit klarer Trennung der Funktionen. Die größten Chancen liegen in:
1. **Visueller Gruppierung** der Ergebnisliste (Bulk-Dialog)
2. **Klarerer Sprache** ("Vormerken" → "Wird angewendet bei…")
3. **Live-Counter** statt manuellem Preview-Button
4. **Konsistenter Badge/Chip-Gestaltung** über alle Dialoge hinweg

Der vorgeschlagene MVP-Ansatz für regelbasierte Bestandsauswahl (FSK + "hat Tag noch nicht", dann manuelle Abwahl) ist **richtig und menschenzentriert**. KI-Vorschläge sollten **optional und nie automatisch** sein.

**Nächster Schritt**: Screenshots des aktuellen Endstands sichten, um die HTML-Mockups an die reale Umsetzung anzupassen und konkrete Stolpersteine zu validieren.
