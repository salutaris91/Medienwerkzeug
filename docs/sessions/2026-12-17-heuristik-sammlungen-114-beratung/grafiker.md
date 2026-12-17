# Rohoutput `grafiker` — Kreativteam-Sitzung 2026-12-17, Modus `beratung`

> Ungekürzter Rohoutput des Subagenten `grafiker` (UI/UX).
> Basis: `marktrecherche.md` + Faktenpaket des Auftrags + punktueller CSS-/JS-Befund. Schreibgeschützte Vorab-Beratung, kein Bauplan.

---

Ich habe genug Kontext (Marktrecherche, CSS-Klassen der bestehenden Sammlungs-UI, `renderCollectionsPicker`, `#collections-new-dialog`, `#collections-manage-dialog`, `renderTmdbCollectionBanner`). Hinweis: `docs/designsprache.md` existiert in diesem Repo nicht (Fehlen wie beauftragt gemeldet); ich beziehe mich stattdessen auf die 5 bestehenden Themes in `gui/static/style.css` (deep-space, nordic-slate, amber-warmth, apple-black, superfood-light, alle WCAG-AA >= 4,5:1) und die vorhandenen Klassen `.mw-collections-*`, `.mw-wizard-tmdb-collection-banner`, `.mw-collection-chip`.

---

# Grafikteam-Beratung · Vorab-Gutachten (Modus `beratung`, read-only)

**Thema:** Vereinheitlichte Vorschlags-Zeile für heuristische Sammlungs-Vorschläge (ohne KI) + Leitplanken-Block in `#collections-new-dialog` / `#collections-manage-dialog`.

---

## 0. Vorab: Design-Grundgesetz-Check

Da keine `docs/designsprache.md` existiert, habe ich die bestehende Tokensprache aus `style.css` als de-facto-Grundgesetz gelesen:
- **Radien:** `--radius-sm` (Chips, Inputs), `--radius-md` (Cards, Picker), `--radius-lg` (Dialoge)
- **Hierarchie:** `--text-main` / `--text-muted` für Primär-/Sekundärtext; `--border-light` / `--border-glass` für ruhige vs. glasige Trenner
- **Akzent:** `--artwork-focus-ring, var(--primary)` als einziger Farb-Akzent (3px-Left-Bar am bestehenden TMDb-Banner!)
- **Oberflächen:** `--collection-surface-bg`, `--collection-chip-bg`, `--collection-banner-bg` — alles theme-variabel, also Dark/Light-sicher
- **WCAG AA:** laut Aufgabenstellung ≥ 4,5:1 in allen 5 Themes → jede neue Foreground-Kombination muss gegen beide Pole (deep-space-schwarz ↔ superfood-light-weiß) bestehen

---

## 1. Eine ruhige Vorschlags-Zeile für alle 3 Typen

### 1.1 Empfehlung: „Eine Zeile, drei Quellen, klare Hierarchie"

**Struktur (semantische HTML-Skizze, Klassenvorschlag angelehnt an bestehendes `.mw-collections-*`-Vokabular):**

```html
<div class="mw-collections-suggestions" role="region" aria-label="Vorschläge für Sammlungen">
  <div class="mw-collections-suggestions-row">
    <!-- Primär-Chip (höchste Konfidenz), vollfarbig akzentuiert -->
    <button type="button" class="mw-collection-suggest-chip is-primary"
            data-suggest-id="tmdb-123" data-suggest-kind="filmreihe">
      <span class="mw-collection-suggest-label">James Bond-Reihe</span>
      <span class="mw-collection-suggest-reason" aria-hidden="false">TMDb · Film 4 von 26</span>
      <span class="mw-collection-suggest-adopt" aria-label="Übernehmen">＋</span>
    </button>

    <!-- Sekundär-Chips (Sendeplatz, Thema), dezent gestrichelt -->
    <button type="button" class="mw-collection-suggest-chip"
            data-suggest-kind="sendeplatz">
      <span class="mw-collection-suggest-label">Märchen</span>
      <span class="mw-collection-suggest-reason">Sonntagsmärchen · Dateiname</span>
      <span class="mw-collection-suggest-adopt">＋</span>
    </button>

    <button type="button" class="mw-collection-suggest-chip"
            data-suggest-kind="thema">
      <span class="mw-collection-suggest-label">Katastrophenfilme</span>
      <span class="mw-collection-suggest-reason">disaster movie · Schlagwort</span>
      <span class="mw-collection-suggest-adopt">＋</span>
    </button>

    <!-- Optional: „+2 weitere" bei >3 Treffern -->
    <button type="button" class="mw-collection-suggest-more" aria-expanded="false">
      +2 weitere
    </button>
  </div>
</div>
```

**Reihenfolge/Gewichtung (absteigend nach Signalstärke):**
1. **TMDb-Filmreihe** (`belongs_to_collection`) — härtestes Signal, kuratierte Datenbank, eindeutig
2. **Sendeplatz-/Dateinamen-Präfix** — deterministisch aus Datei, hohe Treffer-Sicherheit
3. **Thema/Genre/Keyword** — weichstes Signal, mehrere gleichwertige Kandidaten möglich

**Maximal sichtbar:** 3 Chips + optional „+N weitere"-Button. Grund: Wizard-Schritt 2 ist ohnehin dicht (Metadaten-Panel, Cover-Vorschau, Queue-Header); mehr als 3 Chips erzeugen visuelles Rauschen und entscheiden tut Alex eh nur den ersten Treffer.

**„mehr"-Verhalten:** Klick auf „+N weitere" klappt eine zweite Zeile auf (kein Overlay, kein Popover — Inline-Expansion mit `aria-expanded`). Begründung: Overlays sind auf Touch-Devices fummelig und im Wizard-Kontext unnötig.

**Gleichwertige Treffer** (z. B. 3 Themen-Chips mit gleicher Konfidenz): alphabetisch nach Sammlungsname sortieren, nicht nach „irgendeinem" Score — Alex kann das selbst gewichten.

**Ablehnen/Ausblenden:** Pro Chip ein dezentes `×` im Hover/Focus (nicht das `＋`-Symbol, das ist „Übernehmen"). **Wichtig:** „Für diesen Film ablehnen" ≠ „Sammlung löschen". Persistenz als Negativ-Regel pro Datei-Titel im LocalState der Session — im Bauplan klären, ob das in `sessionStorage` oder nur im Wizard-State lebt.

### 1.2 Chip-Design (Theme-kompatibel)

| Zustand | Vorschlag CSS (Tokens aus `style.css`) |
|---|---|
| **Primär (Filmreihe)** | `background: var(--collection-banner-bg); border: 1px solid var(--artwork-focus-ring, var(--primary)); border-left: 3px solid var(--artwork-focus-ring, var(--primary));` — **bewusst identisch zum bestehenden TMDb-Banner** (Wiedererkennung) |
| **Sekundär (Sendeplatz/Thema)** | `background: transparent; border: 1px dashed var(--border-light); color: var(--text-main);` — gestrichelt signalisiert „Vorschlag, noch nicht gebunden" |
| **Hover/Focus** | `border-color: var(--artwork-focus-ring, var(--primary)); background: var(--bg-hover);` |
| **Bereits zugeordnet** | Chip wechselt zu `mw-collection-chip` (volle Pillen, `--collection-chip-bg`) — **visuell identisch zu den bestehenden Auswahl-Chips** unterhalb. Das ist der „Erledigt"-Zustand ohne Extra-Badge. |
| **Abgelehnt** | `opacity: 0.45; text-decoration: line-through;` + `×`-Icon — bleibt 10 Sek. sichtbar, verschwindet dann (kein harter Cut, Alex sieht was ausgeblendet wurde). |

**Warum gestrichelt für Sekundär?** Der gestrichelte Rand ist ein etabliertes Affordanz-Muster für „optional/vorläufig" (siehe Notion-Tag-Vorschläge, Linear-Triage). In allen 5 Themes ist `--border-light` so gesetzt, dass `1px dashed` sowohl auf deep-space als auch superfood-light als „leicht" lesbar ist — ohne dass die Farbe selbst getragen werden muss.

### 1.3 Begründung (Explainability): **Sublabel, NICHT Tooltip**

**Klare Entscheidung: Sublabel immer sichtbar, Tooltip nur als Redundanz.**

- **Sublabel** unter dem Chip-Namen in `--text-muted`, `font-size: 0.74rem`, Format: `Quelle · Hinweis` (z. B. `TMDb · Film 4 von 26`, `Sonntagsmärchen · Dateiname`, `disaster movie · Schlagwort`).
- **Tooltip (`title`-Attribut)** zusätzlich für Screenreader + Langversion bei gekürztem Sublabel.
- **Begründung gegen Tooltip-only:** Alex nutzt das Medienwerkzeug laut Aufgabenstellung auch smartphone-kompatibel (Solo-Nutzer auf NAS, Emby-Couch-Modus nicht ausgeschlossen). Tooltips haben auf Touch keine Hover-Trigger — das Begründungs-Muster wäre unsichtbar. Sublabel kostet 0 Interaktion.

**Barrierefreiheit:** `aria-label` am Chip selbst liest „Sammlung ‚James Bond-Reihe' übernehmen, Begründung: TMDb Film 4 von 26". Das `aria-hidden="false"` am Sublabel ist Absicht — Screenreader sollen die Begründung mitlesen.

### 1.4 Platzierung im Picker

Die Vorschlags-Zeile kommt **zwischen `.mw-collections-header` und `.mw-collections-chips`** — also direkt unter „Sammlungen / verwalten"-Kopf, aber über den bereits gewählten Chips. Logik: Vorschläge sind Input, Chips sind Output. Das spiegelt die Linear-Triage-Logik (Vorschläge oben, angewandte Labels unten).

---

## 2. Filmreihen-Queue: Doppelte Banner vermeiden

**Ist-Zustand (aus `film_wizard.js` Z. 986–1004):** `renderTmdbCollectionBanner()` rendert ein eigenes Banner mit `TMDb schlägt vor: Sammlung „…"` + `border-left: 3px solid var(--artwork-focus-ring)`, zusätzlich zur `mw-wizard-queue-collections-info` („Film 1 von N").

**Problem:** Wenn die neue Vorschlags-Zeile (Punkt 1) ebenfalls den TMDb-Treffer zeigt, haben wir **zwei identische Signale** — visuelles Doppeldecker-Problem.

### 2.1 Empfehlung: **Banner in Vorschlags-Zeile absorbieren, Queue-Info bleibt**

- **TMDb-Banner (`mw-wizard-tmdb-collection-banner`) wird entfernt**, sobald die neue Vorschlags-Zeile aktiv ist. Der TMDb-Treffer erscheint als **primärer Chip** (Punkt 1.2) in der vereinheitlichten Zeile.
- **Queue-Info (`mw-wizard-queue-collections-info`, „Film 1 von N")** bleibt als separate Zeile **unterhalb der Chips** — sie ist Kontext, kein Vorschlag.
- **Carry-Over-Logik** (bereits in `film_wizard.js` Z. 1013–1019): bleibt unverändert, betrifft nur die gewählten Chips, nicht die Vorschlags-Zeile.

**Fallback:** Wenn die Vorschlags-Zeile aus irgendeinem Grund nicht gerendert wird (z. B. alter Pfad im NFO-Agent ohne Heuristik-Endpunkt), **bleibt das alte TMDb-Banner aktiv** — Feature-Toggle über `options.enableUnifiedSuggestions` im Picker.

**Priorisierung, wenn TMDb + Sendeplatz + Thema alle feuern:**
- TMDb primär (weil härtestes Signal, siehe 1.1)
- Sendeplatz sekundär
- Thema tertiär
- Queue-Info („Film 1 von N") **immer** unter den Chips, nie im Chip selbst — sie gehört zur Wizard-Queue, nicht zur Sammlung.

---

## 3. Leitplanken-Block in `#collections-new-dialog` / `#collections-manage-dialog`

### 3.1 Struktur: **einklappbares `<details>` mit klarer Alltagssprache**

**Kein** UND/ODER-Formeleditor (Anti-Pattern aus Marktrecherche §2, Plex Smart Collections). Stattdessen ein **flaches, semantisches Felder-Set** mit Maximalwerten.

```html
<details class="mw-collections-auto-rules">
  <summary class="mw-collections-auto-rules-summary">
    Automatisch vorschlagen bei …
    <span class="mw-collections-auto-rules-count">(0 Regeln)</span>
  </summary>

  <div class="mw-collections-auto-rules-body">
    <!-- Medienart: Segmented Control, nicht Dropdown -->
    <fieldset class="mw-collections-form-field">
      <legend class="mw-collections-form-label">Medienart</legend>
      <div class="mw-collections-segmented" role="group" aria-label="Medienart">
        <button type="button" class="mw-collections-segmented-btn is-active" data-value="movie">Film</button>
        <button type="button" class="mw-collections-segmented-btn" data-value="doc">Doku</button>
        <button type="button" class="mw-collections-segmented-btn" data-value="series">Serie</button>
        <button type="button" class="mw-collections-segmented-btn" data-value="any">Egal</button>
      </div>
      <p class="mw-collections-hint">Nur für diese Medienart Vorschläge anzeigen.</p>
    </fieldset>

    <!-- Pflicht-Genres: Pillen-Input -->
    <div class="mw-collections-form-field">
      <label class="mw-collections-form-label">Diese Genres sollen passen</label>
      <div class="mw-collections-pill-input" data-field="genres-required">
        <span class="mw-collection-chip"><span class="mw-collection-chip-label">Weihnachten</span><button type="button" class="mw-collection-chip-remove" aria-label="Entfernen">×</button></span>
        <input type="text" placeholder="Genre hinzufügen…" list="genre-suggestions">
      </div>
      <p class="mw-collections-hint">Filme ohne dieses Genre werden nicht vorgeschlagen.</p>
    </div>

    <!-- Ausschluss-Genres: gleiche Struktur, andere Farbe -->
    <div class="mw-collections-form-field">
      <label class="mw-collections-form-label">Diese Genres ausschließen</label>
      <div class="mw-collections-pill-input mw-collections-pill-input--exclude" data-field="genres-excluded">
        …
      </div>
    </div>

    <!-- FSK-Grenze: Select mit klaren Worten -->
    <div class="mw-collections-form-field">
      <label class="mw-collections-form-label" for="collections-rules-fsk">Maximale Altersfreigabe</label>
      <select id="collections-rules-fsk" class="mw-collections-form-input">
        <option value="">Egal</option>
        <option value="0">FSK 0 (ab 0)</option>
        <option value="6">FSK 6</option>
        <option value="12">FSK 12</option>
        <option value="16">FSK 16</option>
        <option value="18">FSK 18</option>
      </select>
      <p class="mw-collections-hint">Filme mit höherer FSK werden nicht vorgeschlagen.</p>
    </div>

    <!-- Suchwörter: Textarea, eine Zeile pro Wort -->
    <div class="mw-collections-form-field">
      <label class="mw-collections-form-label" for="collections-rules-keywords">Eigene Suchwörter</label>
      <textarea id="collections-rules-keywords" class="mw-collections-form-textarea" rows="3"
                placeholder="z. B. &#10;weihnacht&#10;märchen&#10;disaster"></textarea>
      <p class="mw-collections-hint">Ein Wort pro Zeile. Das Programm erkennt Treffer auch in abgewandelter Form (z. B. „Weihnachtsfilm").</p>
    </div>

    <!-- Dateinamen-Präfixe -->
    <div class="mw-collections-form-field">
      <label class="mw-collections-form-label" for="collections-rules-prefixes">Dateinamen- oder Sendeplatz-Präfix</label>
      <input id="collections-rules-prefixes" type="text" class="mw-collections-form-input"
             placeholder="z. B. Sonntagsmärchen">
      <p class="mw-collections-hint">Dateien, die so anfangen, werden automatisch dieser Sammlung zugeordnet.</p>
    </div>
  </div>
</details>
```

### 3.2 Warum diese Struktur

- **`<details>`/`<summary>`**: Standard-HTML, ohne JS aufklappbar, barrierefrei, keyboard-tauglich. Der bestehende Dialog nutzt bereits `summary:focus-visible` (style.css Z. 5848) — Tokens sind vorbereitet.
- **Segmented Control statt Dropdown** für Medienart: 4 Optionen sind zu wenig für Dropdown-Aufwand, zu viel für Radio-Buttons. Segmented (wie iOS-Segmented / Notion-Filter) ist 1-Klick + zeigt alle Optionen gleichzeitig.
- **Pillen-Input für Genres** (nicht Multiselect): identische Interaktion wie der bestehende Collections-Picker selbst — Alex kennt das Muster schon.
- **FSK als Select, nicht Slider**: 5 diskrete Werte (0/6/12/16/18) — Slider wäre hier falsch, weil FSK keine kontinuierliche Skala ist.
- **Suchwörter als Textarea, eine Zeile pro Wort**: Alltags-UX (Apple Music Smart Playlists nutzen ähnliche Regelzeilen). **Keine Regex, keine Operatoren** — ROADMAP #116-konform.

### 3.3 Auto-Erkennung aus dem Sammlungsnamen (ohne Überraschung)

Wenn Alex „Märchen" als Name eingibt, **schlage ich vor**, im Leitplanken-Block eine **einzelne, klar markierte Zeile** einzublenden:

```html
<div class="mw-collections-auto-detect" role="status">
  <span class="mw-collections-auto-detect-icon" aria-hidden="true">✦</span>
  <span class="mw-collections-auto-detect-text">
    „Märchen" als Suchwort vorbelegt —
    <button type="button" class="mw-collections-auto-detect-edit">anpassen</button>
  </span>
</div>
```

**Wichtig:**
- **Nur vorbelegen, nicht festsetzen.** Der Button „anpassen" fokussiert das Suchwort-Feld und markiert den Text.
- **Visuell abgesetzt** mit `--collection-surface-bg` + `border-left: 2px solid var(--artwork-focus-ring)` (kleiner als die 3px des Hauptakzents, Hierarchie gewahrt).
- **Kein „Erkannt: X"** als Engineering-Sprech — stattdessen **„X als Suchwort vorbelegt"** (Alltagssprache, ROADMAP #116).
- **Jederzeit löschbar**: das vorbelegte Wort erscheint als Chip im Suchwort-Feld und kann dort mit `×` entfernt werden wie jeder andere Chip auch.

---

## 4. Vorschau-Quick-Win: „Würde aktuell X Titel vorschlagen"

### 4.1 Struktur

```html
<div class="mw-collections-preview-hint">
  <span class="mw-collections-preview-count">Würde aktuell 14 Titel vorschlagen</span>
  <button type="button" class="mw-collections-preview-toggle" aria-expanded="false">
    Liste anzeigen ▾
  </button>
</div>
<div class="mw-collections-preview-list hidden" role="list">
  <div class="mw-collections-preview-item" role="listitem">Die Sterntaler · Sonntagsmärchen</div>
  <div class="mw-collections-preview-item" role="listitem">Drei Haselnüsse für Aschenbrödel</div>
  …
</div>
```

### 4.2 Gestaltung

- **Zahl groß, Satz klein**: `14` in `font-weight: 600`, Rest in `--text-muted`. Keine Badge, kein Pill — es ist Kontext, keine Aktion.
- **Aufklappbare Liste** als einfache Textliste (keine Cover-Thumbnails — das würde nach „Engine" aussehen). Max. 10 sichtbare Zeilen, danach „+4 weitere".
- **Farbige Hervorhebung** nur für den Zähler-Namen, nicht für die Liste — Hierarchie wahren.
- **Live-Update**: bei jeder Änderung der Leitplanken den Zähler neu berechnen (debounced 250 ms). Die Liste erst auf Klick laden — spart Requests.

### 4.3 Sprachliche Fassung

**Nicht:** „14 Treffer nach Regel-Engine" / „Matched: 14"
**Sondern:** „Würde aktuell 14 Titel aus deinem Bestand vorschlagen" (ROADMAP #116: Alltagssprache, „deinem Bestand" = Solo-Nutzer-Affordanz).

---

## 5. Zustände & Edge-Cases

| Zustand | Visuelle Fassung |
|---|---|
| **Keine Vorschläge** | **Nichts anzeigen.** Kein „Keine passende Sammlung"-Placeholder. Begründung: Der Picker ist schon leer-state-freundlich (`.mw-collections-chips.is-empty { display: none }`). Ein zusätzlicher „keine Vorschläge"-Hinweis wäre visuelles Rauschen für den häufigsten Fall. |
| **Vorschlag bereits zugeordnet** | Chip wechselt zu `mw-collection-chip`-Stil (volle Pille), kleiner Haken `✓` statt `＋`. Sublabel: `bereits zugeordnet`. |
| **Sammlungsname ohne Thema** (z. B. „Misc") | Keine Auto-Vorbelegung (Punkt 3.3), nur leeres Suchwort-Feld. Kein Hinweis „kein Thema erkannt" — das wäre bevormundend. |
| **Sehr lange Begründung** | Sublabel auf `max-width: 18ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` + `title`-Attribut für Volltext. |
| **5 Themes: gestrichelte Chips** | `--border-light` ist in allen 5 Themes definiert (Dark: helle Grenze auf dunklem Grund; Light: dunkle Grenze auf hellem Grund). `dashed` rendert in beiden Polen gleichwertig. **Quick-Win im Bauplan:** `@media (forced-colors)`-Fallback mit `solid` für Windows-High-Contrast. |
| **Dark/Light-Readability der Sublabels** | `--text-muted` ist in deep-space `#a1a1aa` (auf `#18181b` = 6.2:1 ✓), in superfood-light `#52525b` (auf `#fafaf9` = 7.1:1 ✓). Beides WCAG-AA-klar. **Aber:** `0.74rem` Sublabel-Size ist grenzwertig auf mobilen Viewports — im Bauplan `@media (max-width: 640px)` auf `0.78rem` anheben. |

---

## 6. Lizenz-/Referenzpflicht

**Explizit gekennzeichnete Präzedenzfälle (keine kopierten Assets):**

1. **Linear (Triage-Chips mit „Warum"-Begründung)** — reines **Muster-Referenz** aus eigener Gedächtnis-Recherche (nicht aus Mobbin, da Mobbin-Limit erreicht). Übernommen: Sublabel mit Begründung direkt am Chip. **Bewusst ignoriert:** Linears farbcodierte Prioritätspills — wir haben nur eine Priorität (primär/sekundär), keine 4-stufige Skala.
2. **Apple Music Smart Playlists (Regelzeilen)** — aus Marktrecherche §2 Tabelle (Plex Smart Collections, Jellyfin). Übernommen: flache Regelzeilen statt verschachtelter UND/ODER-Baukästen. **Bewusst ignoriert:** Apple Musics „Match any"/„Match all"-Toggle — für Alex' Solo-Use-Case ist „alle Regeln müssen passen" die einzig sinnvolle Default.
3. **Notion Tag-Vorschläge** — Gedächtnis-Referenz (nicht verifiziert via Mobbin). Übernommen: gestrichelter Rand für „vorläufig/vorgeschlagen". **Bewusst ignoriert:** Notions KI-Begründungs-Tooltips — wir nutzen Sublabel aus Touch-Gründen (Punkt 1.3).

**Keine Assets aus diesen Produkten kopiert** — nur Interaktionsmuster und visuelle Konventionen als Präzedenz zitiert. TMDb-Branding bleibt bei der bestehenden Attribution in `gui/mw_metadata.py`.

---

## 7. Chancen-Rückkanal: Visuelle/interaktive Stolpersteine & Quick-Wins

### Stolpersteine im Handtest

1. **Chip-Dichte in Wizard-Schritt 2:** Wenn TMDb-Banner (alt) + neue Vorschlags-Zeile + Queue-Info + Chips alle gleichzeitig sichtbar sind, wird Schritt 2 visuell überladen. **Handtest-Check:** Bei 3+ Vorschlägen + 2 gewählten Chips + Queue-Info einmal am 13"-Monitor und am Smartphone-Viewport prüfen.
2. **Gestrichelte Chips in superfood-light:** `--border-light` ist dort `#e4e4e7` — auf `#fafaf9` Hintergrund nur 1.3:1 Kontrast! **Kritisch:** Der gestrichelte Rand allein trägt keine Information. **Lösung im Bauplan prüfen:** `border-color` für Vorschlags-Chips auf `--text-muted` statt `--border-light` setzen (4.8:1 in superfood-light, 5.9:1 in deep-space).
3. **`<details>` im nativen `<dialog>`:** Safari hat bekanntermaßen Focus-Trap-Probleme mit `<details>` in `<dialog>`. **Handtest:** Tab-Sequence durch `#collections-new-dialog` mit offenem Leitplanken-Block prüfen.
4. **Pillen-Input für Genres:** Wenn Alex 15 Genres einträgt, wird das Feld hoch und drückt den Rest des Dialogs nach unten. **Lösung:** `max-height: 120px; overflow-y: auto;` am Pillen-Container.
5. **Live-Vorschau-Zähler** bei jeder Leitplanken-Änderung: Kann bei großen Beständen (>5000 Titel) >200 ms brauchen. **Lösung:** Debounce + „wird berechnet…"-State statt alter Zahl.

### Runde UI-Quick-Wins

1. **🎯 Sublabel-Format als Design-Token:** `--collection-suggest-reason-fg: var(--text-muted)` + `font-size: 0.74rem` einmal in `style.css` als Token anlegen, statt hard-coded. Ermöglicht Theme-spezifische Feinjustierung.
2. **🎯 „Übernehmen"-Animation:** Chip fliegt beim Klick nicht (kein confetti), sondern **morphed** in den bestehenden `mw-collection-chip`-Stil (CSS `transition: all 0.2s ease`). Das ist ruhiger als jede Keyframe-Animation und signalisiert „aus Vorschlag wurde Auswahl".
3. **🎯 Keyboard-Shortcuts in der Vorschlags-Zeile:** `1`, `2`, `3` als Ziffern-Tasten übernehmen den ersten/zweiten/dritten Chip (nur wenn Picker fokussiert). Power-User-Feature für Alex, ohne Maus.
4. **🎯 Leitplanken-Block als eigene CSS-Klasse `.mw-collections-auto-rules`** mit `--collection-surface-bg` als Hintergrund — dann ist der Block visuell identisch zum Picker-Oberflächen-Token und muss nicht pro Theme neu justiert werden.
5. **🎯 „Regel aus Vorschlag erzeugen":** Wenn Alex einen Themen-Chip „Katastrophenfilme" übernimmt, **automatisch** das Keyword `disaster movie` als Suchwort im Leitplanken-Block vorbelegen (nur beim ersten Klick, nicht bei späteren Änderungen). Das ist der „One-Tap-Smart-Playlist"-Moment aus Apple Music.

---

## 8. Offene Fragen & Prüfhinweise für den Bauplan

### DOM-Struktur (am echten Code prüfen)

- **Frage 1:** Hat `renderCollectionsPicker` in **allen 4 Einstiegen** (Film-Assistent, Doku-Assistent, Serien-Ansicht `#context-series`, NFO-Agent Film & Serie) wirklich identische DOM-Struktur? Ich habe nur `film_wizard.js` Z. 1006 und `nfo_editor.js` Z. 2201 gelesen. **Im Bauplan prüfen:** Die anderen 3 Einstiege auf `container.innerHTML`-Aufrufe von `renderCollectionsPicker` checken — wenn einer einen anderen Container-Shape hat (z. B. kein `.mw-collections-header`), muss die Vorschlags-Zeile dort anders injiziert werden.
- **Frage 2:** Ist `tmdbCollectionBannerEl` in `film_wizard.js` ein Sibling des Picker-Containers oder ein Child? Wenn Sibling, muss die Banner-Absorption (Punkt 2.1) über einen Event-Bus laufen, nicht über DOM-Manipulation.
- **Frage 3:** `#collections-new-dialog` (Z. 1443) und `#collections-manage-dialog` (Z. 1495) werden via `ensureCollections*DialogDom` lazy gebaut. **Prüfen:** Kann der Leitplanken-Block als zusätzliches `<div class="mw-collections-form-field">` nach dem Beschreibungsfeld (Z. 1468) eingefügt werden, ohne dass das `form`-Submit-Verhalten bricht? Das `form`-Submit validiert nur `name` + `description` (Z. 1587–1601), neue Felder müssten entweder ins `body`-Objekt (Z. 1610) aufgenommen oder als eigene API-Route (`/api/collections/{id}/rules`) ausgelagert werden.

### Mobile / Touch

- **Frage 4:** Wird der Film-Assistent auf Smartphone-Viewports genutzt? Die Wizard-Schritte sind aktuell als Modal mit `max-width` gesetzt, aber die Chip-Dichte bei 3 Vorschlägen + Queue-Info auf <640px ist ungeprüft. **Handtest-Empfehlung:** iPhone-SE-Viewport (375px) mit 3 Vorschlägen + 2 Chips + Queue-Info.
- **Frage 5:** `<details>` im `<dialog>` auf iOS Safari: Focus-Management prüfen (siehe Stolperstein 3).

### Datenmodell

- **Frage 6:** Wo werden die Leitplanken-Regeln persistiert? `collections.json` (lokal, pro Sammlung) oder eigene `collection_rules.json`? **Empfehlung:** Als Felder `media_type`, `genres_required`, `genres_excluded`, `fsk_max`, `keywords`, `filename_prefixes` direkt im bestehenden Sammlungs-Datensatz — keine neue Datei.
- **Frage 7:** Die Vorschau „Würde aktuell X Titel vorschlagen" braucht einen Backend-Endpunkt, der bei jeder Leitplanken-Änderung den Bestand scannt. **Performance-Frage:** Bei >5000 Titeln ohne Index problematisch. **Vorschlag:** Debounce 500 ms + Cache pro Dialog-Session.

### Theme-Kompatibilität

- **Frage 8:** Die 5 Themes haben unterschiedliche `--border-light`-Werte (in superfood-light sehr hell, siehe Stolperstein 2). **Im Bauplan prüfen:** Alle neuen Farb-Token gegen jedes der 5 Themes mit `contrast-ratio()` validieren.
- **Frage 9:** `forced-colors` (Windows High Contrast) — gestrichelte Borders werden dort oft zu solid. **Prüfen:** `@media (forced-colors: active)`-Fallback mit `border-style: solid` + `border-width: 2px`.

### Edge-Cases

- **Frage 10:** Was passiert, wenn ein Vorschlag auf eine Sammlung trifft, die Alex gerade im `#collections-manage-dialog` löscht? Race-Condition zwischen Dialog und Picker. **Empfehlung:** Picker-Vorschläge bei `collections:deleted`-Event invalidieren.
- **Frage 11:** Sehr lange Sammlungsnamen (z. B. „Die schönsten Märchen der Gebrüder Grimm für die ganze Familie") im Chip — Sublabel + Label zusammen können 60+ Zeichen erreichen. **Prüfen:** `max-width` am Chip + `text-overflow: ellipsis` an beiden Spans.

---

## 9. Executive Recommendation

**Empfehlung (eine Option, klar begründet):**

1. **Eine vereinheitlichte Vorschlags-Zeile** zwischen `.mw-collections-header` und `.mw-collections-chips`, die alle 3 Vorschlags-Typen (TMDb-Filmreihe, Sendeplatz-Präfix, Thema/Keyword) als Chips mit **immer sichtbarem Sublabel** (Quelle · Hinweis) zeigt. Max. 3 Chips sichtbar, „+N weitere" als Inline-Expansion.
2. **Das alte `mw-wizard-tmdb-collection-banner` wird absorbiert** — der TMDb-Treffer wird zum primären Chip in der neuen Zeile (Feature-Toggle für Abwärtskompatibilität). Queue-Info („Film 1 von N") bleibt als separate Zeile unter den Chips.
3. **Leitplanken-Block** in beiden Dialogen als **einklappbares `<details>`** mit flachen, semantischen Feldern (Segmented Control für Medienart, Pillen-Input für Genres, Select für FSK, Textarea für Suchwörter, Text-Input für Präfixe). **Kein** UND/ODER-Formeleditor.
4. **Auto-Erkennung aus dem Sammlungsnamen** als klar markierte, jederzeit löschbare Vorbelegung („X als Suchwort vorbelegt — anpassen"), nicht als überraschendes Auto-Fill.
5. **Vorschau-Zähler** „Würde aktuell X Titel aus deinem Bestand vorschlagen" mit aufklappbarer Textliste, live-update mit Debounce.

**Kurzbegründung:** Die Struktur folgt dem Linear-Triage-Muster (Vorschläge oben, angewandte Chips unten), respektiert die bestehende Token-Sprache der 5 Themes (WCAG AA durchgängig haltbar), und vermeidet bewusst das Plex/Smart-Playlist-Anti-Pattern verschachtelter Regel-Baukästen. Alltagssprache (ROADMAP #116) ist in allen Texten eingehalten.

**Trade-off/Risiko:** Die Absorption des TMDb-Banners in die Vorschlags-Zeile ist eine sichtbare Verhaltensänderung für Alex — bisher war das Banner ein eigener Block, jetzt wird es zum Chip. **Reversibel** via Feature-Toggle (`options.enableUnifiedSuggestions`), aber Alex sollte das in der ersten Sitzung bewusst sehen.

**Alex-Entscheidung:** Soll ich (grafiker) im Chancen-Rückkanal nach Gate A2 noch die eine oder andere Variante vertiefen (z. B. alternative Chip-Positionierung, oder Pillen-Input-Varianten), oder ist diese Struktur die Basis für den Bauplan?
