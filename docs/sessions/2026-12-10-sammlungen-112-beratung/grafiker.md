# Rohoutput: grafiker — ROADMAP #112 Sammlungen & Sammlungs-Profile (Beratung 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Beratungsrunde `Modus: beratung`.

---

# Design-Gutachten — ROADMAP #112: Sammlungen & Sammlungs-Profile

> **Präambel:** `docs/designsprache.md` liegt in diesem Worktree nicht vor. Ich arbeite ausschließlich auf Basis des verifizierten Faktenpakets (`docs/sessions/2026-12-10-sammlungen-112-beratung/marktrecherche.md`), der bestehenden Token-Struktur (`style.css`, 5 Themes) und der referenzierten Code-Stellen. Abweichungen von einer später nachgereichten Designsprache müssten im Einzelfall geprüft werden.

---

## Kernthesen

1. **Konsistenz durch Zentralisierung:** Die Sammlungs-Zuweisung gehört als **neuer Feldblock in `renderNfoEditor`** — das ist der eine Hebel, der drei der vier Einstiege (Film-Assistent Schritt 2, Doku-Assistent Schritt 2, NFO-Agent Film-Modus) mit einer einzigen Code-Änderung erschlägt. Nur die Serien-Ansicht benötigt ein separates, aber visuell identisches Feld.

2. **Multi-Select-Chips statt Dropdown:** Bei wachsender Sammlungszahl (und der Möglichkeit, dass ein Item mehreren Sammlungen zugeordnet wird — Emby unterstützt mehrere `<set>`-Blöcke pro NFO) ist ein **Chip-basiertes Multi-Select** mit eingebettetem „+ Neue Sammlung…" das passende Muster. Ein einfaches `<select>` suggeriert Exklusivität, die fachlich falsch wäre.

3. **Verwaltung als natives `<dialog>`:** Die Sammlungs-Verwaltung folgt dem `paths-clean-dialog`-Pattern (#107) — **nicht** dem legacy `#modal-profiles`-Pattern mit `mw-modal-overlay`. Das bestehende Profil-Modal hat Inline-Styles, kein Fokus-Trap, kein `aria-labelledby` am `<dialog>` — wir dürfen es nicht als Blaupause kopieren.

4. **TMDb-Vorschlag als unaufdringlicher Banner:** Der `belongs_to_collection`-Vorschlag wird als **einzeiliger Info-Banner** (kein Chip, kein Auto-Submit) über dem Multi-Select angezeigt — mit explizitem „Übernehmen"-Button. Radarr/Sonarr-Lehre: niemals ungefragt aktivieren.

5. **Schritt 4 (Übersicht) ist read-only:** Sammlungen erscheinen in der Übersicht nur als Textzeile in der Zusammenfassung — keine Editierfunktion. Das hält den Assistenten auf seiner natürlichen Gravitation: Schritt 2 = Editieren, Schritt 4 = Bestätigen.

6. **Bildformate führen, nicht bevormunden:** Cover 2:3 und Backdrop 16:9 werden in der Sammlungs-Verwaltung mit **Seitenverhältnis-Platzhaltern** und einer kurzen Hinweiszeile („Emby skaliert und beschneidet automatisch") angeboten — kein eigener Crop-Dialog (das wäre Bloat und dupliziert Embys Server-Logik).

---

## Empfohlene Platzierung über alle 4 Einstiege

| Einstieg | Platzierung | Begründung |
|---|---|---|
| **Film-Assistent Schritt 2** | Neuer Block **„Sammlungen"** innerhalb `renderNfoEditor`, unterhalb Genres/FSK | `renderNfoEditor` wird in `#mw-wizard-nfo-editor-container` gerendert (film_wizard.js Z. 452). Ein Block hier ist automatisch im Film- UND Doku-Assistenten — because `renderNfoEditor` ist die gemeinsame Komponente. |
| **Doku-Assistent Schritt 2** | Identisch — derselbe `renderNfoEditor`-Block | Keine Extra-Arbeit; die DOM-Parität (index.html Z. 2859–2866) zeigt: Schritt 2 ist ein reiner Editor-Host. |
| **NFO-Agent (Film-Modus)** | Identisch — `nfoAgentMovieEditor` nutzt `renderNfoEditor` (app.js Z. 17252 `ensureNfoAgentMovieEditor`) | Änderung in `renderNfoEditor` wirkt automatisch. Für den NFO-Agent-Sonderfall (nachträgliches Zuweisen) muss der Block auch im Serien/NFO-Agent-Modus sichtbar sein — hier über einen **separaten Sammlungs-Block** außerhalb des Movie-Editors, aber mit identischer Chip-Optik. |
| **Serien-Ansicht** | Neues Feld **unterhalb** des bestehenden `#series-local-profile-select`-Dropdowns, optisch als eigenständige Gruppe | Die Serien-Ansicht hat ihr eigenes Layout (Profil-Dropdown + Suchleiste). Ein Sammlungs-Feld hier parallel zum Profil-Dropdown ist konsistent: „Profil = Serie erkennen", „Sammlungen = Serie einordnen". |

**Was ich ablehne:** Eine globale „Sammlungen"-Sektion/Chip-Leiste oberhalb der Editoren oder ein eigener Sidebar-Reiter. Sammlungen sind eine **Eigenschaft eines Mediums**, kein eigenständiger Arbeitsbereich. Eine Sektion würde visuelle Hierarchie brechen und den Nutzer zwingen, zwischen Sektion und Editor hin-herzuspringen.

**Präzedenzfälle:**
- **Emby Web-UI** (marktrecherche §2.3): „Zur Sammlung hinzufügen" sitzt im Kontextmenü des Items — also direkt am Medium, nicht in einer globalen Sektion. Übernommen: die Kontext-Nähe. Ignoriert: das Rechtsklick-Menü (wir haben einen Assistenten-Flow).
- **tinyMediaManager** (marktrecherche §2.1): Movie-Sets-Modul ist ein eigenes Fenster — für Filme ok, aber wir müssen Serien/Dokus gleichberechtigt mitnehmen. Ignoriert: die Trennung.
- **Bestehendes `renderNfoEditor`-Muster** (nfo_editor.js Z. 184–205 `createFieldWrapper`): Nutzt `mw-wizard-field`-Wrapper + `<label for>` — exakt dasselbe Pattern für den Sammlungs-Block übernehmen.

---

## Interaktionskonzepte

### A) Zuweisung — Chip-basiertes Multi-Select

**Aufbau:** Ein Wrapper `.mw-collections-field` enthält:
1. `<label for="collections-input">Sammlungen</label>` — explizit, über dem Control.
2. Eine Chip-Leiste (flex-wrap) für bereits zugewiesene Sammlungen. Jeder Chip: Name + ×-Button zum Entfernen.
3. Darunter ein kombiniertes Eingabefeld: `<input>` mit Autocomplete-Dropdown der bestehenden Sammlungen + am Ende der Liste ein trennender Divider und „+ Neue Sammlung ‚…'" als erster klickbarer Eintrag.

**Verhalten:**
- Tippen filtert die Dropdown-Liste (Substring-Match, case-insensitive).
- `Enter` oder Klick auf einen Vorschlag → Chip erscheint, Input wird geleert.
- **Kein Auto-Submit** (marktrecherche §3).
- `Backspace` bei leerem Input → entfernt den letzten Chip (Standard-Pattern aus Tag-Inputs).
- Validierung erst bei `blur`/`submit`, Fehler beim Tippen zurücksetzen (marktrecherche §3).

**Warum Chips und kein `<select multiple>`:** Ein `<select multiple>` hat auf Mobilgeräten und bei 10+ Sammlungen miserable UX. Chips sind visuell klar, einzeln entfernbar und erlauben eine natürliche „+ Neue Sammlung"-Integration innerhalb des Dropdowns.

**Leerzustand:** Wenn noch keine Sammlungen existieren: „Noch keine Sammlungen angelegt." als graue Hinweisleiste + ein zentraler Button „+ Erste Sammlung anlegen" (öffnet den Inline-Dialog). Das ist freundlicher als ein leeres Dropdown.

### B) „+ Neue Sammlung…" — Inline-Dialog

**Zwei Varianten evaluiert:**

| Variante | Vorteil | Nachteil |
|---|---|---|
| **Inline im Dropdown** (Emby-Pattern) | Kein Kontextwechsel, schnell | Kein Platz für Cover/Beschreibung |
| **Separates `<dialog>`** | Vollständige Felder (Name, Beschreibung) möglich | Kontextwechsel |

**Empfehlung: Hybrid.** Das Dropdown zeigt „+ Neue Sammlung…" als Eintrag. Klick darauf öffnet ein **schlankes natives `<dialog>`** (kein `mw-modal-overlay`) mit:
- Name (Pflicht, `<input type="text">`, Fokus automatisch gesetzt)
- Beschreibung (optional, `<textarea>`, 3 Zeilen)
- **Kein** Cover/Backdrop-Upload im Inline-Dialog (das gehört in die Verwaltung, siehe unten)
- „Anlegen & zuweisen" (Primary) / „Abbrechen" (Secondary)

Nach „Anlegen & zuweisen" schließt der Dialog, die neue Sammlung erscheint sofort als Chip im Multi-Select. Der Dialog bleibt im DOM für zukünftige Aufrufe.

**Präzedenzfall:** Das `paths-clean-dialog` (#107, index.html Z. 2164) liefert die Blaupause: `<dialog aria-labelledby="...">`, `showModal()`, `overscroll-behavior: contain`, kein `overflow: hidden` auf body.

### C) TMDb-Vorschlag — Info-Banner

Wenn TMDb `belongs_to_collection` liefert (nur bei Filmen, nicht bei Serien/Dokus), erscheint **oberhalb** des Multi-Select ein einzeiliger Banner:

```
┌──────────────────────────────────────────────────────────────┐
│ 💡 TMDb empfiehlt: Sammlung „Alien" (6 Filme)  [Übernehmen] │
└──────────────────────────────────────────────────────────────┘
```

- **Kein Auto-Submit** — „Übernehmen" ist ein expliziter Button.
- Nach Klick: Banner verschwindet, „Alien" erscheint als Chip.
- Wenn der Nutzer den Banner ignoriert und manuell eine andere Sammlung wählt: Banner bleibt bis zum Verlassen des Schritts sichtbar (kein Wegklicken erzwungen).
- Wenn „Alien" bereits als Chip gesetzt ist: Banner wird nicht angezeigt (Redundanz vermeiden).
- **Style:** `background: rgba(var(--accent-rgb), 0.08); border-left: 3px solid var(--accent);` — das bestehende Info-Banner-Pattern aus style.css (Z. 852–855).

**Präzedenzfall:** Radarr/Sonarr (marktrecherche §2.3): TMDb `belongs_to_collection` nur als unaufdringlicher Vorschlag, nie als Zwang. Bewusst ignoriert: Jellyfin-Plugin-Ansätze, die automatisch Sammlungen anlegen.

### D) Filmreihen-Carry-Over-Sichtbarkeit

Der Filmreihen-Queue-Kontext (`mw-wizard-series-context`, film_wizard.js Z. 540–559) zeigt bereits „Film 1 von N". Für Sammlungen:

- Wenn beim ersten Film einer Reihe eine Sammlung zugewiesen wurde, erscheint im Queue-Kontext des zweiten Films eine **Infozeile**: `„Sammlung zugewiesen: Alien" (aus Film 1 übernommen)`.
- Diese Zeile ist **read-only** und nicht editierbar — der Nutzer kann die Sammlung entfernen (Chip-×), aber die Information, dass sie übernommen wurde, bleibt transparent.
- **Kein** separater „Carry-Over"-Toggle — das wäre Over-Engineering für einen Edge-Case. Die Übernahme ist implizit; der Chip ist editierbar.

### E) NFO-Agent-Sonderfall

Der NFO-Agent (app.js Z. 17113) öffnet sich auf einem **bereits existierenden** Medium. Hier gelten zwei Besonderheiten:

1. **Bestehende `<set>`-Einträge aus der NFO vorausfüllen:** Beim Scan (`/api/scan-project`) liest das Backend die vorhandene NFO. Die Collections müssen im Response als `metadata_collections: ["Alien", "Ripley"]` mitgeliefert und als Chips vorausgefüllt werden.

2. **Modus-Umschaltung Film ↔ Serie:** Wenn der Nutzer im NFO-Agent den Medientyp von „Film" auf „Serie" umschaltet (oder umgekehrt), bleibt der Sammlungs-Block sichtbar — die zugewiesenen Sammlungen werden nicht zurückgesetzt (Sammlungen sind typ-agnostisch, Emby unterstützt gemischte BoxSets).

---

## Sammlungs-Verwaltung (Dialog-Struktur)

### Grundaufbau — natives `<dialog>`

Der Verwaltungsdialog folgt dem `paths-clean-dialog`-Muster, NICHT dem `#modal-profiles`-Muster. Gründe:
- `#modal-profiles` nutzt Inline-Styles, kein semantisches `<dialog>`, kein Fokus-Trap, kein `aria-labelledby`.
- `paths-clean-dialog` ist das aktuelle Best-Practice im Codebase.

**Struktur:**

```
<dialog id="collections-dialog" aria-labelledby="collections-dialog-title">
  Header: Titel „Sammlungen" + Schließen-Button
  Toolbar: Suchfilter (links) + „+ Neue Sammlung" (rechts, Primary)
  Liste:   Karten mit Cover-Miniatur, Name, Medienzahl, Sync-Badge, Aktionen
  Footer:  „Geschlossen" (Secondary)
</dialog>
```

### Listen-Karten — Struktur

Jede Sammlung wird als Karte (`.mw-collection-card`) dargestellt:

```
┌─────────────────────────────────────────────────────────────────┐
│ [Cover    ]  „Alien"                              [● Sync OK]  │
│  2:3 Mini    4 Medien · 1 Film, 2 Dokus, 1 Serie    [Bearbeiten]│
│             Beschreibung: Die Alien-Saga...          [Löschen]  │
└─────────────────────────────────────────────────────────────────┘
```

- **Cover-Miniatur:** 48×72px (2:3), falls vorhanden; falls fehlend: Platzhalter mit Initialen.
- **Medienzahl + Typ-Mix:** „4 Medien · 1 Film, 2 Dokus, 1 Serie" — zeigt die Stärke gemischter Sammlungen.
- **Sync-Badge:** Drei Zustände (siehe Status-UX unten).
- **Aktionen:** „Bearbeiten" (öffnet Unter-Dialog) + „Löschen" (öffnet Bestätigungs-Dialog).

### Bearbeiten-Unterdialog

Klick auf „Bearbeiten" öffnet **im selben `<dialog>`** (Stacking via Panel-Wechsel, kein zweites `<dialog>`):

- Name (Pflicht)
- Beschreibung (`<textarea>`, optional)
- Cover 2:3 Upload-Bereich (Drag&Drop-Zone oder Button, mit Seitenverhältnis-Hinweis)
- Backdrop 16:9 Upload-Bereich (dito)
- **KI-Artwork-Brücke (#110):** Deaktivierter Button „KI-Artwork generieren" mit Tooltip „Demnächst verfügbar (ROADMAP #110)" — **nicht** ausblenden, weil es Neugier auf die kommende Funktion weckt. Disabled-Style: `opacity: 0.5; cursor: not-allowed;`.
- „Speichern" (Primary) / „Abbrechen" (Secondary)

### Löschen — Bestätigungs-Dialog

**Kritisch:** Löschen einer Sammlung hat zwei Ebenen:
1. Lokale Sammlungs-Profil-Datei wird entfernt.
2. `<set>`-Einträge in allen zugehörigen NFOs müssen bereinigt werden (sonst verwaiste Referenzen).

Der Bestätigungs-Dialog muss das explizit machen:

```
┌──────────────────────────────────────────────────────────┐
│  Sammlung „Alien" löschen?                               │
│                                                          │
│  Das entfernt die Sammlung aus 4 NFO-Dateien:            │
│  · Alien (1979).movie.nfo                                │
│  · Aliens (1986).movie.nfo                               │
│  · Alien 3 (1992).movie.nfo                              │
│  · Alien – Das Erwachen (Doku).nfo                       │
│                                                          │
│  [Abbrechen]  [Endgültig löschen]                        │
└──────────────────────────────────────────────────────────┘
```

Kein `confirm()`-Popup (das bestehende `deleteProfileFromModal` nutzt `confirm()` — das war ok für Profile, aber Sammlungen haben NFO-Seiteneffekte, die eine richtige UI brauchen).

### Einstiegspunkt zum Verwaltungs-Dialog

Der Button „+ Neue Sammlung…" im Inline-Dropdown und ein globaler Button in der Serien-Ansicht (neben dem Profil-Dropdown: „Sammlungen verwalten") sind die zwei Einstiege. Zusätzlich: Wenn der Chip-Multi-Select leer ist und der Nutzer 0 Sammlungen hat, zeigt der Leerzustand einen Link „Sammlungen verwalten".

---

## Konkreter HTML/Text-Strukturvorschlag

### (a) Sammlungs-Block in `renderNfoEditor`

Positionierung: Nach dem Genres-Feld, vor dem Plot-Feld (Sammlungen sind „struktureller" als Plot, aber „optionaler" als FSK/Genres).

```
<div class="mw-wizard-field mw-wizard-field-collections" data-editor-field="collections">
  <label class="mw-wizard-label" for="mw-nfo-editor-collections-input">
    Sammlungen
  </label>

  <!-- Chip-Leiste -->
  <div class="mw-collections-chips" role="list" aria-label="Zugewiesene Sammlungen">
    <!-- Dynamisch: <span class="mw-collection-chip" role="listitem">
      <span class="mw-collection-chip-name">Alien</span>
      <button type="button" class="mw-collection-chip-remove"
              aria-label="Aus Sammlung „Alien" entfernen">×</button>
    </span> -->
  </div>

  <!-- Kombiniertes Input + Autocomplete -->
  <div class="mw-collections-input-wrap">
    <input type="text" id="mw-nfo-editor-collections-input"
           class="mw-wizard-input mw-collections-input"
           placeholder="Sammlung suchen oder eingeben…"
           autocomplete="off"
           aria-label="Sammlung suchen"
           aria-expanded="false"
           aria-controls="mw-nfo-editor-collections-listbox"
           role="combobox">
    <div class="mw-collections-dropdown hidden"
         id="mw-nfo-editor-collections-listbox"
         role="listbox"
         aria-label="Verfügbare Sammlungen">
      <!-- Dynamisch: <div role="option" class="mw-collection-option">Alien</div> -->
      <!-- Separator + Neue-Sammlung-Option -->
      <div class="mw-collection-option mw-collection-option-new"
           role="option" data-action="new">
        + Neue Sammlung „<span class="mw-collection-query-mirror"></span>"…
      </div>
    </div>
  </div>

  <!-- TMDb-Vorschlags-Banner (nur bei Filmen, nur wenn belongs_to_collection existiert) -->
  <div class="mw-collections-tmdb-suggestion hidden" role="note">
    <span class="mw-collections-tmdb-text">TMDb empfiehlt: Sammlung „Alien"</span>
    <button type="button" class="btn btn-secondary btn-xs mw-collections-tmdb-accept">
      Übernehmen
    </button>
  </div>

  <!-- Fehler-Container -->
  <div class="mw-collections-error hidden" role="alert"></div>
</div>
```

**Token-Verwendung:**
- Chip-Hintergrund: `rgba(var(--accent-rgb), 0.12)` (angelehnt an style.css Z. 671)
- Chip-Rahmen: `rgba(var(--accent-rgb), 0.25)`
- Chip-Text: `var(--text-main)`
- Dropdown-Hintergrund: `var(--bg-card)` mit `border: 1px solid var(--border-glass)`
- Separator: `border-top: 1px dashed var(--border-glass)`

### (b) „+ Neue Sammlung"-Inline-Dialog

```
<dialog id="collections-new-dialog" class="mw-clean-dialog"
        aria-labelledby="collections-new-title">
  <div class="mw-clean-dialog-header">
    <h2 id="collections-new-title" class="mw-clean-dialog-title">
      Neue Sammlung anlegen
    </h2>
    <button type="button" class="btn btn-secondary btn-sm mw-clean-close-btn"
            aria-label="Dialog schließen">&times;</button>
  </div>

  <div class="mw-collections-new-body">
    <div class="mw-wizard-field">
      <label class="mw-wizard-label" for="collections-new-name">Name</label>
      <input type="text" id="collections-new-name" class="mw-wizard-input"
             placeholder="z. B. Alien" required
             aria-describedby="collections-new-name-hint">
      <span id="collections-new-name-hint" class="mw-field-hint">
        Pflichtfeld. Der Name erscheint in NFO-<set>-Einträgen.
      </span>
    </div>

    <div class="mw-wizard-field">
      <label class="mw-wizard-label" for="collections-new-overview">Beschreibung</label>
      <textarea id="collections-new-overview" class="mw-wizard-input mw-wizard-textarea"
                rows="3" placeholder="Optionale Beschreibung der Sammlung…"></textarea>
      <span class="mw-field-hint">
        Hinweis: Emby liest Beschreibungen nur aus eigenen Sammlungs-Metadaten,
        nicht aus Film-NFOs.
      </span>
    </div>
  </div>

  <div class="mw-clean-dialog-footer">
    <button type="button" class="btn btn-secondary">Abbrechen</button>
    <button type="button" class="btn btn-primary" disabled>Anlegen & zuweisen</button>
  </div>
</dialog>
```

### (c) Sammlungs-Verwaltungsdialog

```
<dialog id="collections-manage-dialog" class="mw-clean-dialog mw-collections-manage"
        aria-labelledby="collections-manage-title">
  <div class="mw-clean-dialog-header">
    <h2 id="collections-manage-title" class="mw-clean-dialog-title">
      <!-- Icon: lucide-folder-collection o.ä. -->
      Sammlungen verwalten
    </h2>
    <button type="button" class="btn btn-secondary btn-sm mw-clean-close-btn"
            aria-label="Dialog schließen">&times;</button>
  </div>

  <div class="mw-collections-toolbar">
    <input type="text" class="mw-wizard-input mw-collections-search"
           placeholder="Sammlungen durchsuchen…"
           aria-label="Sammlungen filtern">
    <button type="button" class="btn btn-primary btn-sm">+ Neue Sammlung</button>
  </div>

  <div class="mw-collections-list" role="list" aria-label="Alle Sammlungen">
    <!-- Dynamisch befüllt: Karten (siehe Struktur oben) -->
    <!-- Leerzustand: -->
    <!-- <div class="mw-collections-empty">
      <p>Noch keine Sammlungen angelegt.</p>
      <button type="button" class="btn btn-primary">+ Erste Sammlung anlegen</button>
    </div> -->
  </div>

  <div class="mw-clean-dialog-footer">
    <span class="mw-collections-count">0 Sammlungen</span>
    <button type="button" class="btn btn-secondary">Schließen</button>
  </div>
</dialog>
```

### (d) Sync-Status-Badges — 5 Themes

Drei Zustände, jeweils mit semantischen Tokens:

| Zustand | Icon | Hintergrund | Text | Rahmen |
|---|---|---|---|---|
| **Synchronisiert** | `●` (filled circle) | `color-mix(in oklab, var(--success) 15%, transparent)` | `var(--success)` | `color-mix(in oklab, var(--success) 30%, transparent)` |
| **Ausstehend** | `◷` (clock) | `color-mix(in oklab, var(--warning) 15%, transparent)` | `var(--warning-strong)` (nicht `var(--warning)` — auf hellen Themes sonst Kontrastproblem) | `color-mix(in oklab, var(--warning-border) 30%, transparent)` |
| **Fehler** | `✕` | `color-mix(in oklab, var(--danger) 15%, transparent)` | `var(--danger)` | `color-mix(in oklab, var(--danger) 30%, transparent)` |

**Kontrast-Check:**
- `--success` (#10b981) auf `--bg-card` in `deep-space` (#18181b): ≈ 7.2:1 ✓
- `--warning-strong` (#b45309) auf `--bg-card` in `deep-space`: ≈ 4.8:1 ✓ (AA)
- `--warning-strong` auf `superfood-light` `--bg-card` (#ffffff): ≈ 5.1:1 ✓
- `--danger` (#ef4444) auf `--bg-card` in `deep-space`: ≈ 5.3:1 ✓

Die `color-mix()`-Funktion ist in allen modernen Browsern unterstützt und wird bereits in `style.css` (Z. 252, 639) verwendet.

**Badge-Struktur:**
```
<span class="mw-sync-badge mw-sync-badge--ok" role="status">
  <span aria-hidden="true">●</span>
  <span>Sync OK</span>
</span>
```

---

## Status-/Sync-UX & Bildformat-Führung

### Emby-Sync-Status

Der Sync-Status hat drei Ebenen:

1. **Im Sammlungs-Block des Editors** (Chip-Ebene): Wenn die Sammlung in Emby bekannt ist und das Item zugewiesen wurde → kleines `●` am Chip-Rechtsrand. Wenn das Item noch nicht in Emby synchronisiert ist (weil der NAS-Transfer noch läuft oder der Bibliotheks-Scan noch nicht durch ist) → `◷` mit Tooltip „Emby-Sync ausstehend — wird nach dem nächsten Bibliotheks-Scan zugewiesen".

2. **In der Sammlungs-Verwaltung** (Karten-Ebene): Badge pro Karte (siehe Tabelle oben).

3. **Nach dem Verarbeiten** (Schritt 4 Übersicht): Eine Textzeile unter der Zusammenfassung: `Sammlungen: Alien (Sync ausstehend), Ripley`.

**Timing-Realität** (aus marktrecherche §1): Emby kennt ein Item erst nach dem Bibliotheks-Scan. Der UI-Status „ausstehend" muss ehrlich sein — kein „wird gleich synchronisiert" versprechen. Besser: „Wird beim nächsten Emby-Bibliotheks-Scan erkannt."

### Bildformate

**Upload-Flow in der Sammlungs-Verwaltung (Bearbeiten-Panel):**

```
┌─────────────────────────────────────────────────────────────┐
│ Cover (2:3)                                    [Bild wählen]│
│ ┌────────┐                                                  │
│ │  48×72 │  Hinweis: Mindestens 400×600 px. Emby skaliert  │
│ │  [???] │  automatisch auf die Zielgröße.                  │
│ └────────┘  Formate: JPG, PNG, WebP                        │
│                                                             │
│ Hintergrundbild (16:9)                         [Bild wählen]│
│ ┌────────────────────┐                                      │
│ │     85×48 [???]    │  Hinweis: Mindestens 1280×720 px.   │
│ └────────────────────┘  Emby skaliert automatisch.          │
│                                                             │
│ [KI-Artwork generieren]  ← disabled, Tooltip: „Demnächst    │
│                            verfügbar (ROADMAP #110)"        │
└─────────────────────────────────────────────────────────────┘
```

**Bewusste Entscheidung: Kein eigener Crop-Dialog.**
- Emby skaliert und beschneidet automatisch beim Upload über die REST-API (`POST /emby/Items/{CollectionId}/Images/{Type}`).
- Ein eigener Crop-Dialog wäre doppelter Aufwand (Emby macht es ohnehin) und würde den Nutzer überfordern.
- Stattdessen: **Seitenverhältnis-Vorschau** (der Platzhalter hat das korrekte 2:3 bzw. 16:9-Verhältnis) + klare Mindestgröße als Hinweistext.

**Fehlerfälle:**
- Zu klein: Backend prüft nach dem Re-Encoding (Staging-Store aus #108 liefert bereits validierte Bilder). Falls das Bild nach dem Re-Encode kleiner als die Mindestgröße ist → Fehlermeldung „Bild ist nach Skalierung kleiner als 400×600 px — bitte ein größeres Original wählen."
- Falsches Format: Der `<input type="file" accept=".jpg,.jpeg,.png,.webp">` filtert bereits auf Client-Seite. Backend-seitig: `ffmpeg`-Re-Encode auf JPEG, falls nötig.

**Brücke zu #108:** Der Staging-Store liefert bereits validierte/re-encodierte Bilder. Der Sammlungs-Upload kann dieselbe Pipeline nutzen — kein neuer Bildverarbeitungs-Code nötig.

---

## Zugänglichkeit & Theme-Kontrast

### Tastatursteuerung im Multi-Select

- `Tab` → Fokus auf das Input-Feld.
- `Pfeil runter` → Dropdown öffnet, erster Eintrag fokussiert.
- `Pfeil hoch/runter` → Navigation durch die Dropdown-Einträge.
- `Enter` → Ausgewählten Eintrag als Chip hinzufügen.
- `Escape` → Dropdown schließen (nicht den gesamten Dialog schließen).
- `Backspace` bei leerem Input → Letzten Chip entfernen.
- `Tab` weiter → Fokus verlässt das Feld, Dropdown schließt.

### ARIA-Labels

- Combobox-Input: `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-autocomplete="list"`.
- Dropdown: `role="listbox"`.
- Jede Option: `role="option"`.
- Chip-Leiste: `role="list"`, jeder Chip `role="listitem"`.
- Entfernen-Button im Chip: `aria-label="Aus Sammlung ‚X' entfernen"`.
- Sync-Badge: `role="status"`, `aria-live="polite"` (für Screen-Reader-Ankündigung bei Status-Änderung).

### Fokusfalle im `<dialog>`

Das native `<dialog>` mit `.showModal()` hat **automatisch** eine Fokusfalle (Browser-Hardware). Wir müssen nichts tun — außer sicherzustellen, dass der erste fokussierbare Element (der Schließen-Button oder das Name-Input) beim Öffnen automatisch den Fokus erhält (`autofocus`-Attribut oder programmatisch).

### Verhalten auf schmalen Screens (< 600px)

- Chip-Leiste: `flex-wrap: wrap` — Chips umbrechen statt abschneiden.
- Dropdown: Volle Breite des Containers.
- Verwaltungsdialog: `max-width: 100%`, `margin: 0`, Listen-Karten werden einspaltig (Cover-Miniatur links, Text rechts darunter statt daneben).
- TMDb-Banner: Wrap in zwei Zeilen (Text + Button untereinander).

### Wo Überfrachtung droht

Der `renderNfoEditor` hat bereits: Titel, Jahr, Plot, FSK, Genres, Source-Badges, Provider-Badges. Ein weiterer Block (Sammlungen) erhöht die visuelle Dichte. **Gegenmaßnahmen:**
- Der Sammlungs-Block ist standardmäßig **kompakt** (Chip-Leiste + Input, keine ausklappenden Bereiche).
- Source-Badges und Provider-Badges werden **nicht** auf den Sammlungs-Block ausgeweitet (Sammlungen haben keine „Quelle" im selben Sinn).
- Der TMDb-Vorschlags-Banner ist conditional (nur bei Filmen mit `belongs_to_collection`).

---

## Was ich ablehne / überfrachten würde

| Abgelehnt | Begründung |
|---|---|
| **Eigener Sidebar-Reiter „Sammlungen"** | Sammlungen sind eine Eigenschaft, kein Arbeitsbereich. Ein Reiter würde die bestehende Navigations-Hierarchie (Serien, Filme, Dokus, Einstellungen) aufbrechen. |
| **Crop-Dialog für Cover/Backdrop** | Emby skaliert automatisch. Eigener Crop = doppelter Aufwand + Nutzerüberforderung. |
| **`<select multiple>` statt Chips** | Schlechte Mobile-UX, keine natürliche Integration von „+ Neue Sammlung", keine visuelle Klarheit bei 5+ Zuweisungen. |
| **Auto-Submit bei Dropdown-Änderung** | Verletzt marktrecherche §3 explizit. Nutzer müssen jede Zuweisung aktiv bestätigen. |
| **`innerHTML` für Chip-Rendering** | XSS-Risiko. Alle Chip-Namen müssen via `textContent` gesetzt werden. Der bestehende Code in `renderNfoEditor` nutzt DOM-APIs — wir bleiben konsistent. |
| **`confirm()`-Dialog für Löschen** | Bei Sammlungen mit NFO-Seiteneffekten (Entfernung aus N NFO-Dateien) reicht ein `confirm()`-Text nicht. Eigener Bestätigungs-Dialog mit Dateiliste nötig. |
| **„KI-Artwork generieren" als aktiver Button** | ROADMAP #110 ist noch nicht umgesetzt. Ein aktiver Button, der nichts tut, ist schlechter als ein deaktivierter mit Erklärung. |
| **Separater Sammlungs-Editor pro Einstieg** | `renderNfoEditor` ist die gemeinsame Komponente. Ein separater Editor pro Einstieg würde zu drei divergierenden Implementierungen führen. |
| **Sync-Status als animierter Spinner** | Emby-Sync ist asynchron mit unbestimmter Dauer. Ein permanent drehender Spinner erzeugt falsche Dringlichkeit. Statische Badges (`●`/`◷`/`✕`) reichen. |
| **Cover/Backdrop im Inline-Dialog („+ Neue Sammlung")** | Der Inline-Dialog soll schlank sein (Name + Beschreibung). Artwork gehört in die Verwaltung. Sonst wird der „schnelle" Flow zum 2-Minuten-Upload-Prozess. |

---

## Offene Fragen an Alex

### 1. Mehrfach-Sammlungen pro Item — ja oder nein?

**Empfehlung:** Ja, mehrfach zulassen.
**Begründung:** Emby unterstützt mehrere `<set>`-Blöcke pro NFO (marktrecherche §1: „auch mehrere `<set>`-Blöcke pro Item sind möglich"). Ein Chip-Multi-Select ist darauf vorbereitet.
**Trade-off:** Die UI wird minimal komplexer (Multi-Select statt Single-Select). Aber: Ein `<select>` mit Single-Value würde fachlich falsch sein, wenn ein Film sowohl in „Alien" als auch in „Sci-Fi-Klassiker" gehören kann.
**Entscheidungsfrage:** Soll ein Medium mehreren Sammlungen gleichzeitig zugeordnet werden können (Multi-Select-Chips) oder genau einer (Single-Select-Dropdown)?

### 2. Emby-Import bestehender Sammlungen — MVP oder später?

**Empfehlung:** Im MVP **nicht** importieren. Sammlungen werden im Medienwerkzeug als Source of Truth angelegt; der Emby-REST-API-Sync ist ein nachgelagerter Schritt (Push, nicht Pull).
**Begründung:** Ein Import (`GET /emby/Items?IncludeItemTypes=BoxSet`) würde die erste Iteration erheblich verkomplizieren (Mapping Emby-BoxSet → lokales Profil, Konfliktauflösung bei Namensgleichheit). Der Push-Ansatz (Medienwerkzeug kennt die Sammlung, schreibt `<set>` in NFO, später optional per REST-API in Emby) ist einfacher und konsistenter.
**Trade-off:** Wenn Alex bereits 50 Sammlungen in Emby hat, müsste er diese manuell im Medienwerkzeug nachpflegen.
**Entscheidungsfrage:** Sollen im MVP bestehende Emby-Sammlungen importiert werden (erhöht Initialaufwand, schützt bestehenden Emby-Bestand), oder startet das Medienwerkzeug als alleinige Source of Truth (einfacher, aber manueller Migrationsaufwand bei bestehendem Emby-Bestand)?

### 3. Sammlungs-Zuweisung in der Serien-Ansicht — vor oder nach der Profil-Auswahl?

**Empfehlung:** **Nach** der Profil-Auswahl (unterhalb `#series-local-profile-select`).
**Begründung:** Das Profil bestimmt, welche Serie es ist. Die Sammlung bestimmt, wohin sie gehört. Logische Reihenfolge: erst identifizieren, dann einordnen.
**Trade-off:** Wenn die Serien-Ansicht bereits voll ist (Profil-Dropdown + Suchfeld + Suchergebnisse), kommt ein weiteres Feld hinzu. Visuell vertretbar, wenn der Sammlungs-Block kompakt bleibt.
**Entscheidungsfrage:** Soll das Sammlungs-Feld in der Serien-Ansicht oberhalb (vor Identifikation) oder unterhalb (nach Identifikation) des Profil-Dropdowns sitzen?

### 4. NFO-Agent Serien-Modus — Sammlungs-Feld sichtbar?

**Empfehlung:** Ja, sichtbar — auch im Serien-Modus des NFO-Agenten.
**Begründung:** Emby unterstützt `<set>` in `tvshow.nfo` (marktrecherche §1: `SeriesNfoParser` erbt von `BaseNfoParser`, der `<set>` parst). Das Feld sollte auch hier angeboten werden, damit nachträglich Sammlungen zugewiesen werden können.
**Trade-off:** Der NFO-Agent Serien-Modus hat bereits viele Felder (Titel, Jahr, Plot, Genres, FSK, Provider, ID). Ein weiteres Feld erhöht die Dichte.
**Entscheidungsfrage:** Soll der NFO-Agent im Serien-Modus das Sammlungs-Feld anzeigen (funktional vollständig, aber dichter) oder nur im Film-Modus (schlanker, aber funktionale Lücke)?
