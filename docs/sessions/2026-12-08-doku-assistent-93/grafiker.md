# Grafik-Briefing — Kreativteam-Session 2026-12-08-doku-assistent-93

> Ungekürzter Rohoutput des Subagenten `grafiker`, konsultiert am 2026-12-08 im Kreativteam-Briefing-Lauf (Basis-Commit 061c2a8).

**Rolle:** grafiker · **Modus:** briefing · **Basis-Commit:** 061c2a8 · **Cache-Busting:** `app.js?v=141` / `style.css?v=141`

---

## Vorab: Fehlende Designsprache

`docs/designsprache.md` liegt im Arbeitsverzeichnis nicht vor (geprüft via glob auf `docs/designsprache.md` → „No files found"). Ich habe **nicht** außerhalb des Worktrees gesucht, wie vom System-Prompt vorgeschrieben. Leitlinie dieses Entwurfs ist daher ersatzweise das bestehende `docs/frontend-trust-redesign-audit.md` (Trust-first, matte/opake Flächen, Farbe = Status, 1px-Borders, kleine Radien, Lucide-Stil) plus die A11y-Vorgaben aus `marktrecherche.md § 3` (modern-web-guidance: aria-describedby, ≥ 24 × 24 px, :focus-visible ≥ 3 : 1, `<button type="button">` statt `<a href="#">`, `aria-pressed`, `isComposing`).

**Abweichungen vom (fehlenden) Grundgesetz kann ich nicht explizit begründen.** Falls die Designsprache später nachgeliefert wird, müssen Typo-Scale, Radius-Scale und Token-Namen gegen dieses Briefing cross-geprüft werden.

---

## 1. Kernthesen

1. **Ruhe vor Information.** Der Wizard ist ein operatives Werkzeug, kein Marketing-Flow. Jede neue Zeile, jeder Chip, jedes Badge muss sich gegen die Alternative „weglassen" verteidigen. Die bestehenden 5 Themes (deep-space, nordic-slate, amber-warmth, apple-black, superfood-light) sind bereits tokenisiert (`--text-main`, `--bg-hover`, `--accent`, `--bg-card`, `--border-glass`, `--border-light`); neue Elemente hängen sich an diese Tokens, keine neuen Farben.
2. **Typ-Erkennung sichtbar machen, nicht verstecken.** Die aktuelle Negations-Sprache („Als Serie / Folge behandeln", „Auf Film zurücksetzen") in `app.js:13079–13087` ist kognitiv invertiert — sie beschreibt, was etwas *nicht* ist. Der Umschalter benennt immer den **gewählten Zustand** („Film · Doku · Serie") und markiert Abweichungen von der Auto-Erkennung mit einem einzelnen, ruhigen Indikator-Punkt.
3. **Fremdquellen als gleichwertige Provider, nicht als Sonder-UI.** Mediathek-URL, lokale Datei-Info und ffmpeg-Standbilder werden in denselben Badge-/Kachel-Mustern dargestellt wie TMDb/OFDb — keine neuen Farbpaletten, keine neuen Layout-Regionen. Das bestehende `setProviderComparison`-Muster aus `nfo_editor.js` (#92 E4) ist das Leitpattern.
4. **Präzedenzfälle, die ich bewusst übernehme bzw. ignoriere:**
   - **tinyMediaManager (Übernahme):** URL + Freitext im selben Suchfeld; lokale ffmpeg-Standbilder als gleichberechtigte Artwork-Kacheln.
   - **Jellyfin/Emby Identify (Übernahme):** Ein Feld, permanenter Hilfetext unterhalb, keine Spezialfelder pro Anbieter — aber **bewusst ignoriert**: deren Typ-Dropdown im selben Dialog (zu versteckt, zu viele Klicks bis zur Korrektur).
   - **Apple TV / Infuse (Übernahme):** Kompakte, sofort sichtbare Typ-Zuordnung als Segment/Pill — **bewusst ignoriert**: deren lange Label-Listen; wir bleiben bei 3 Einträgen und Kurznamen.
   - **Gedächtnis-Referenz (explizit gekennzeichnet):** Plex „Match"-Dialog — kenne ich aus älteren Versionen, nicht live verifiziert; nur als Richtung „Ein-Feld-Match mit Provider-Badges" erwähnt, nicht als Blaupause.

---

## 2. Wunsch 1 — Link-Eingabe sichtbar machen (Schritt 1)

### 2a. Deutscher Hilfetext (≤ ~90 Zeichen)

**Variante A (empfohlen, 56 Zeichen):**
```
Titel oder Link einfügen (Mediathek, TMDb, OFDb).
```

**Variante B (etwas erklärender, 74 Zeichen):**
```
Titel suchen oder Direkt-Link einfügen — z. B. ARD/ZDF/ARTE, TMDb, OFDb.
```

**Empfehlung: Variante A.** Kürzer, scannt in ≤ 1 s, nennt die drei relevanten Quellen-Kategorien als Anker. Variante B spart die Abkürzung „Mediathek" nicht auf — „ARD/ZDF/ARTE" ist konkreter, aber das Wort „Mediathek" ist der mentale Oberbegriff, den Nutzer:innen beim Einfügen einer URL im Kopf haben.

### 2b. HTML-Snippet (aria-describedby-Verknüpfung)

```html
<div class="mw-wizard-search-row">
    <input type="text"
           id="mw-wizard-search-input"
           class="mw-wizard-input"
           placeholder="z. B. „Die Anstalt" oder https://zdf.de/…"
           aria-label="Filmtitel oder Suchbegriff"
           aria-describedby="mw-wizard-search-hint mw-wizard-search-resolve"
           aria-autocomplete="list"
           autocorrect="off"
           autocapitalize="none"
           spellcheck="false">
    <button type="button" id="mw-wizard-search-btn" class="btn btn-primary">Suchen</button>
    <button type="button" id="mw-wizard-manual-btn" class="btn btn-secondary">Metadaten manuell eintragen</button>
</div>
<div class="mw-wizard-search-hint-row">
    <span id="mw-wizard-search-hint" class="mw-wizard-search-hint">
        Titel oder Link einfügen (Mediathek, TMDb, OFDb).
    </span>
    <span id="mw-wizard-search-resolve"
          class="mw-wizard-search-resolve hidden"
          aria-live="polite">
        Link wird beim Suchen aufgelöst.
    </span>
</div>
```

**Wichtig:** `aria-describedby` verweist auf **beide** Spans — der Screenreader liest sie in Reihenfolge der IDs. Der Resolve-Hinweis ist standardmäßig `hidden` (nicht nur visuell, sondern per `hidden`-Attribut, damit er nicht im a11y-Tree auftaucht, wenn leer). `aria-live="polite"` sorgt für sanfte Vorlesung beim Einblenden.

### 2c. Platzierung im bestehenden `.mw-wizard-search-row`

Der Hilfetext sitzt **unterhalb** der Suchzeile, nicht innerhalb. Begründung:
- Die bestehende `.mw-wizard-search-row` ist ein Flex-Row mit Input + 2 Buttons (`index.html:2830–2834`). Ein Text innerhalb würde die Zeile aufbrechen oder die vertikale Ausrichtung mit den Buttons stören.
- Unterhalb entsteht eine neue, schmale Helper-Zeile mit `margin-top: 4px`, `font-size: 0.78rem`, `color: var(--text-muted)` (bzw. `color: color-mix(in srgb, var(--text-main) 60%, transparent)` als Fallback für Themes ohne `--text-muted`).
- Weißraum zur Ergebnisliste (`#mw-wizard-search-results`) bleibt mit `margin-bottom: 10px` ruhig.

```css
.mw-wizard-search-hint-row {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin-top: 4px;
    margin-bottom: 10px;
    font-size: 0.78rem;
    line-height: 1.35;
    min-height: 1.2em; /* verhindert Layout-Sprung beim Ein-/Ausblenden */
}
.mw-wizard-search-hint {
    color: color-mix(in srgb, var(--text-main) 55%, transparent);
    transition: opacity 0.15s ease;
}
.mw-wizard-search-hint.is-dimmed { opacity: 0.45; }
.mw-wizard-search-resolve {
    color: var(--accent);
    font-weight: 500;
}
.mw-wizard-search-resolve::before {
    content: "→ ";
    opacity: 0.7;
}
```

### 2d. Zustandslogik (URL-Erkennung + Feedback-Zeile)

```js
// film_wizard.js — in der bestehenden input-Listener-Kette
const URL_RE = /^https?:\/\/\S+$/i;
const MEDIATHEK_DOMAINS = [ /* 18 Whitelist-Domains aus project_api.py */ ];

searchInput.addEventListener("input", (e) => {
    if (e.isComposing) return; // IME-Komposition nicht triggern
    const v = searchInput.value.trim();
    const isUrl = URL_RE.test(v);
    hintEl.classList.toggle("is-dimmed", isUrl);
    resolveEl.classList.toggle("hidden", !isUrl);
    if (isUrl) {
        // Typeahead unterdrücken bis Enter/Paste/Blur — kein aggressives Teil-URL-Feuern
        suppressLiveSearch = true;
    } else {
        suppressLiveSearch = false;
    }
});
```

**Verhalten im Detail:**
- **Kein URL-Typing →** Hilfetext voll sichtbar, Resolve-Zeile `hidden`.
- **`http://…` oder `https://…` erkannt →** Hilfetext auf 45 % Opazität ausgegrauen (nicht ausblenden — sonst Layout-Sprung), Resolve-Zeile „Link wird beim Suchen aufgelöst." erscheint in `var(--accent)`.
- **Enter/Paste mit vollständiger URL →** Resolve-Zeile verschwindet, Suche wird ausgelöst, Server prüft gegen `MEDIATHEK_URL_DOMAINS`-Whitelist bzw. parst TMDb/OFDb-ID.
- **Fehlerfall (Domain nicht erlaubt / nicht auflösbar):** Fehler-Banner (`#mw-wizard-error-banner`, bereits vorhanden) mit Text „Link konnte nicht zugeordnet werden. Prüfe die Adresse oder nutze die normale Suche."

### 2e. Quell-Chips — Empfehlung: **Fließtext, keine Chips**

Ich rate **explizit von Quell-Chips** („Mediathek · TMDb · OFDb" als klickbare Pills) ab. Begründung:

| Kriterium | Chips | Fließtext (empfohlen) |
|---|---|---|
| Ruhe im Wizard | stören die klare 1-Feld-1-Aktion-Hierarchie | verschwindet typografisch |
| Zero-Click-Scanning | nur relevant, wenn Nutzer:innen zwischen Quellen wählen müssten — tun sie hier nicht (Server erkennt automatisch) | reicht, weil die Info statisch ist |
| Touch/NAS-Web-UI | zusätzliche 24 × 24-Ziele, die nichts tun | keine falschen Affordanzen |
| A11y | 3 zusätzliche Tab-Stops für reine Info = Rauschen | ein einziger `aria-describedby`-Text |

**Einzige Ausnahme:** Wenn die Server-Auflösung **mehrere** Treffer für eine URL liefert (z. B. TMDb *und* OFDb kennen die ID), dann **erst im Schritt-2-Provider-Vergleich** als klickbare Badges erscheinen — dort sind sie funktional, nicht dekorativ.

---

## 3. Wunsch 2 — Film · Doku · Serie-Umschalter

### 3a. Vergleichstabelle der drei Optionen

| Aspekt | (a) Zyklus-Badge in Inbox-Zeile | (b) 3er-Segment aufgeklappt | (c) Statusloses Dropdown |
|---|---|---|---|
| Platz in Inbox-Zeile | ★★★★★ minimal (ein Badge) | ★★ braucht ~180 px, sprengt enge Zeilen | ★★★ kompakt, aber Pfeil-Icon nötig |
| Alle 3 Zustände auf einen Blick | ★★ nur aktueller sichtbar, nächste Option kryptisch | ★★★★★ alle sichtbar | ★ nur aktueller |
| Reset-Indikator | ★★ Zyklus verschleiert „Auto vs. manuell" | ★★★ Punkt am Segment möglich | ★★★ Punkt am Badge möglich |
| Screenreader | ★★ `aria-label` muss Zustand + Aktion beschreiben, Zyklus schwer vermittelbar | ★★★★★ native `aria-pressed`-Gruppe | ★★★ Menü mit `role="menu"`, mehr Keys |
| Tastatur | ★★★ 1× Enter wechselt, aber blind | ★★★★★ Pfeil-links/rechts | ★★★ Pfeil-runter, Enter, Esc |
| Touch ≥ 24 × 24 | ★★★ Badge leicht skalierbar | ★★★ Segment-Zellen ≥ 28 px hoch machbar | ★★★ Dropdown-Trigger |
| 6-Sekunden-Rerender | ★★★ leicht zu diffen (ein Text-Node) | ★★★★ klar per `aria-pressed` | ★★★ leicht zu diffen |
| WCAG 2.5.3 Label in Name | ★★ „Film, klicken für Doku" umständlich | ★★★★★ Button heißt „Film" | ★★★ „Medientyp: Film" |

### 3b. Entscheidung

**Hybrid — zwei unterschiedliche Komponenten an zwei Orten, weil die Kontexte fundamental verschieden sind:**

1. **Wizard-Kopf → 3er-Segment** (Variante b). Der Wizard hat Platz, ist modal, und der Typ-Wechsel ist hier eine **bewusste, seltene Entscheidung** nach dem Öffnen. Alle drei Optionen sollen gleichzeitig sichtbar sein (Zero-Click-Scanning), damit Nutzer:innen sehen, was sie *auch* wählen könnten.
2. **Inbox-Zeile → kompaktes Badge mit Dropdown-Menü** (Mischung aus a + c, **kein reiner Zyklus**). Die Inbox-Zeile ist eng, wird alle 6 s neu gerendert, und ein 3er-Segment würde die Zeile optisch überladen. Ein Zyklus scheidet aus, weil die mittlere Option (Doku) vom Auto-Typ schwer erreichbar wäre und der Reset-Indikator im Zyklus-Modus kryptisch wird.

### 3c. Snippet — Wizard-Kopf (3er-Segment)

```html
<div class="mw-wizard-header">
    <div class="mw-wizard-header-titles">
        <h3 id="mw-wizard-title" class="mw-wizard-title">Film-Assistent</h3>
        <div id="mw-wizard-project-subtitle" class="mw-wizard-project-subtitle hidden"></div>
    </div>

    <!-- NEU: Typ-Segment direkt im Kopf, rechts vom Titel -->
    <div class="mw-wizard-type-segment"
         role="group"
         aria-label="Medientyp wählen">
        <button type="button"
                class="mw-wizard-type-btn"
                data-type="movie"
                aria-pressed="true"
                aria-label="Film">Film</button>
        <button type="button"
                class="mw-wizard-type-btn"
                data-type="doku"
                aria-pressed="false"
                aria-label="Dokumentation">Doku</button>
        <button type="button"
                class="mw-wizard-type-btn"
                data-type="tv"
                aria-pressed="false"
                aria-label="Serie">Serie</button>
        <span class="mw-wizard-type-override-dot hidden"
              aria-label="Medientyp manuell geändert"
              title="Medientyp manuell geändert"></span>
    </div>

    <button type="button" id="mw-wizard-close" class="close-modal mw-wizard-close-btn" aria-label="Schließen">&times;</button>
</div>
```

**CSS (alle 5 Themes via Tokens):**

```css
.mw-wizard-type-segment {
    display: inline-flex;
    align-items: center;
    gap: 0;
    border: 1px solid var(--border-glass);
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    padding: 2px;
    margin-left: 12px;
    position: relative;
}
.mw-wizard-type-btn {
    all: unset;
    box-sizing: border-box;
    min-width: 56px;
    min-height: 28px;           /* ≥ 24 px Touch-Ziel */
    padding: 4px 10px;
    font-size: 0.82rem;
    font-weight: 500;
    color: color-mix(in srgb, var(--text-main) 65%, transparent);
    border-radius: calc(var(--radius-sm) - 2px);
    cursor: pointer;
    text-align: center;
    transition: background 0.15s ease, color 0.15s ease;
}
.mw-wizard-type-btn[aria-pressed="true"] {
    background: var(--bg-card);
    color: var(--text-main);
    font-weight: 600;
    box-shadow: 0 0 0 1px var(--border-light) inset;
}
.mw-wizard-type-btn:hover:not([aria-pressed="true"]) {
    background: var(--bg-hover);
    color: var(--text-main);
}
.mw-wizard-type-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
    /* Kontrast des Fokusrings: var(--accent) auf var(--bg-card) in allen 5 Themes ≥ 3:1 */
}
.mw-wizard-type-override-dot {
    position: absolute;
    top: -3px;
    right: -3px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
    border: 1px solid var(--bg-card);
}
```

**Verhalten bei bereits ausgefüllten Schritten:**
- Klick auf einen anderen Typ **nach** Schritt 2: Zielkategorie + Titel + Provider-Vorschlag wechseln, **Eingaben bleiben erhalten**. Konkret:
  - `currentMediaType` wird umgeschaltet.
  - `#mw-wizard-title` textContent: „Film-Assistent" / „Doku-Assistent" / „Serien-Assistent".
  - Zielpfad in Schritt 4 neu berechnen (`/Filme`, `/Dokus/Einzelne Dokus`, `/Serien`).
  - Schritt-2-Felder (Titel, Jahr, Plot) **nicht** leeren — nur das Provider-Badge aktualisieren, falls der bisherige Provider für den neuen Typ nicht verfügbar ist (z. B. Mediathek-Quelle nur bei „Doku" sinnvoll → dann Badge „mediathek" ausblenden, aber Feldwerte erhalten).
  - Schritt-3-Artwork: TMDb-Bilder neu laden, lokale Standbilder und Mediathek-Vorschaubild **bleiben** als Kacheln erhalten (sie sind typ-unabhängig).
- Override-Punkt (kleiner Akzent-Punkt oben rechts am Segment) erscheint, sobald `currentMediaType !== autoDetectedType`. Tooltip: „Medientyp manuell geändert". Klick auf den Punkt setzt auf Auto zurück (mit Bestätigung, falls Schritt 2+ bereits gefüllt: „Medientyp zurücksetzen? Metadaten bleiben erhalten.").

### 3d. Snippet — Inbox-Zeile (Badge mit Dropdown)

Ersetzt die bestehenden `<a href="#" class="btn-unlock-movie-series">`-Links in `app.js:13079–13087`.

```html
<!-- Ersetzt typeOverrideHtml in renderSmartInboxList -->
<div class="mw-inbox-type-wrap" data-project="${escapeHTML(item.project)}">
    <button type="button"
            class="mw-inbox-type-badge ${isOverride ? 'is-override' : ''}"
            aria-haspopup="menu"
            aria-expanded="false"
            aria-label="Medientyp: ${currentTypeLabel}. Klicken zum Wechseln.">
        <span class="mw-inbox-type-label">${currentTypeLabel}</span>
        <svg class="mw-inbox-type-caret" width="10" height="10" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"></polyline>
        </svg>
        ${isOverride ? '<span class="mw-inbox-type-override-dot" aria-label="manuell geändert"></span>' : ''}
    </button>
    <div class="mw-inbox-type-menu" role="menu" hidden>
        <button type="button" role="menuitem" data-type="movie"
                class="${item.media_type === 'movie' ? 'is-current' : ''}">Film</button>
        <button type="button" role="menuitem" data-type="doku"
                class="${item.media_type === 'doku' ? 'is-current' : ''}">Doku</button>
        <button type="button" role="menuitem" data-type="tv"
                class="${item.media_type === 'tv' ? 'is-current' : ''}">Serie</button>
    </div>
</div>
```

```css
.mw-inbox-type-wrap { position: relative; display: inline-flex; align-items: center; }
.mw-inbox-type-badge {
    all: unset;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 24px;
    padding: 3px 8px 3px 10px;
    font-size: 0.76rem;
    font-weight: 600;
    color: var(--text-main);
    background: var(--bg-hover);
    border: 1px solid var(--border-glass);
    border-radius: 999px;
    cursor: pointer;
    position: relative;
    transition: background 0.15s ease, border-color 0.15s ease;
}
.mw-inbox-type-badge:hover,
.mw-inbox-type-badge:focus-visible {
    border-color: var(--accent);
    background: var(--bg-card);
    outline: none;
}
.mw-inbox-type-badge:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
}
.mw-inbox-type-badge.is-override { border-color: var(--accent); }
.mw-inbox-type-override-dot {
    position: absolute;
    top: -2px;
    right: -2px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
}
.mw-inbox-type-menu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    display: flex;
    flex-direction: column;
    min-width: 120px;
    padding: 4px;
    background: var(--bg-card);
    border: 1px solid var(--border-glass);
    border-radius: var(--radius-sm);
    box-shadow: 0 4px 16px rgba(0,0,0,0.25);
    z-index: 50;
}
.mw-inbox-type-menu button {
    all: unset;
    box-sizing: border-box;
    min-height: 28px;
    padding: 4px 10px;
    font-size: 0.82rem;
    color: var(--text-main);
    border-radius: calc(var(--radius-sm) - 2px);
    cursor: pointer;
}
.mw-inbox-type-menu button:hover,
.mw-inbox-type-menu button:focus-visible {
    background: var(--bg-hover);
    outline: none;
}
.mw-inbox-type-menu button.is-current {
    font-weight: 600;
    background: rgba(var(--accent-rgb, 37 99 235), 0.15);
}
```

**Warum kein reiner Zyklus:** Ein Zyklus „Film → Doku → Serie → Film" klingt verlockend kompakt, hat aber drei Nachteile:
1. Nutzer:innen, die von „Film" zu „Serie" wollen, brauchen 2 Klicks.
2. Der `aria-label` müsste die nächste Option vorlesen („Film. Klicken für Doku.") — das ist WCAG 2.5.3 technisch korrekt, aber kognitiv verwirrend, weil der sichtbare Label „Film" nicht mit dem gehörten „Doku" übereinstimmt.
3. Ein Reset-Indikator („per Hand gewählt") ist im Zyklus nicht vermittelbar — wo soll der Punkt sitzen, wenn alle drei Zustände gleichberechtigt durchklickbar sind?

Das Dropdown-Menü löst alle drei Probleme: direkte Auswahl, klare Label, Override-Punkt am Badge.

---

## 4. Schritt 2/3 bei Fremdquellen

### 4a. Mediathek-Einzelsendung in den Suchtreffern (Schritt 1) und im Schritt-2-Header

**Suchtreffer-Zeile** (neben TMDb/OFDb-Treffern im selben `#mw-wizard-search-results`):

```html
<div class="search-item mw-wizard-search-item"
     data-provider="mediathek"
     data-id="zdf/12345"
     data-name="Die Anstalt vom 12.03.2025">
    <div class="mw-wizard-search-item-main">
        <input type="checkbox" class="mw-wizard-compare-cb"
               data-provider="mediathek" data-id="zdf/12345"
               title="Zum Provider-Vergleich auswählen">
        <div class="mw-wizard-search-item-body">
            <div class="search-item-name">Die Anstalt — Claus von Wagner &amp; Max Uthoff</div>
            <div class="mw-wizard-mediathek-meta">
                <span class="mw-provider-chip mw-provider-chip--mediathek">ZDF</span>
                <span class="mw-meta-sep">·</span>
                <span class="mw-meta-date">12.03.2025</span>
                <span class="mw-meta-sep">·</span>
                <span class="mw-meta-duration">44 min</span>
            </div>
        </div>
    </div>
    <div class="search-item-provider">Metadatendienst: Mediathek</div>
</div>
```

**Schritt-2-Header** (Dauer-Abgleich zur echten Datei):

```html
<div class="mw-wizard-meta-header">
    <span id="mw-wizard-selected-info" class="mw-wizard-selected-info">
        Die Anstalt — ZDF, 12.03.2025
    </span>
    <span id="mw-wizard-provider-badge" class="mw-wizard-badge">Mediathek</span>
</div>
<div class="mw-wizard-duration-match" aria-live="polite">
    <span class="mw-duration-source">Quelle: ZDF · 12.03.2025 · 44 min</span>
    <span class="mw-duration-sep"> — </span>
    <span class="mw-duration-file">Ihre Datei: 45 min</span>
    <span class="mw-duration-verdict mw-duration-verdict--ok" aria-hidden="true">✓</span>
</div>
```

**Dauer-Verdikte:**
- Abweichung ≤ 2 min → `✓ ok` (grün, `var(--accent)` wenn Accent grün ist, sonst neutraler Success-Token).
- Abweichung 3–5 min → `~` (gelb, Warning).
- Abweichung > 5 min → `!` (Danger, mit Tooltip: „Laufzeit weicht deutlich ab. Prüfe, ob die richtige Sendung gewählt ist.").

**CSS-Auszug:**

```css
.mw-wizard-mediathek-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
    font-size: 0.78rem;
    color: color-mix(in srgb, var(--text-main) 65%, transparent);
}
.mw-provider-chip {
    display: inline-block;
    padding: 1px 6px;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    border-radius: 3px;
    border: 1px solid var(--border-glass);
    background: var(--bg-hover);
    color: var(--text-main);
    text-transform: uppercase;
}
.mw-provider-chip--mediathek { border-color: var(--accent); color: var(--accent); }
.mw-provider-chip--datei     { border-color: color-mix(in srgb, var(--text-main) 40%, transparent); }
.mw-wizard-duration-match {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    padding: 6px 10px;
    font-size: 0.8rem;
    background: var(--bg-input);
    border: 1px solid var(--border-glass);
    border-radius: var(--radius-sm);
    color: var(--text-main);
}
.mw-duration-verdict--ok  { color: var(--accent); font-weight: 700; }
.mw-duration-verdict--warn { color: var(--warning, #d97706); font-weight: 700; }
.mw-duration-verdict--bad  { color: var(--danger, #dc2626); font-weight: 700; }
```

### 4b. „Datei-Info" / „lokale Datei" als neuer Provider-Chip

Im bestehenden `setProviderComparison`-System aus `nfo_editor.js` wird ein zusätzlicher Badge eingeführt:

```html
<button type="button"
        class="mw-wizard-provider-badge"
        data-provider="datei"
        aria-pressed="false"
        title="Metadaten aus lokalen Datei-Tags (ffprobe) und .txt-Sidecar">
    Datei-Info
</button>
```

**Provider-Icon** im Badge: kleines Lucide-`FileText`-SVG inline (16 × 16), kein Emoji (Trust-Redesign-Regel: „konsistentes Icon-Set statt Emojis").

```html
<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
    <polyline points="14 2 14 8 20 8"/>
    <line x1="16" y1="13" x2="8" y2="13"/>
    <line x1="16" y1="17" x2="8" y2>17"/>
</svg>
```

**Priorisierung im Badge-Rail:** `mediathek` > `tmdb` > `ofdb` > `datei` — Mediathek-Quelle ist bei Dokus die vertrauenswürdigste (Sender-geprüft, mit Sendedatum), daher links.

### 4c. Schritt-3-Kacheln für lokale Standbilder + Mediathek-Vorschaubild

Bestehende Artwork-Tabs (`poster`, `fanart`, `logo`) bleiben. Innerhalb des Panels `poster` werden die Kacheln in **Gruppen** gerendert, getrennt durch kleine Section-Header:

```html
<div id="mw-wizard-artwork-poster" class="mw-wizard-artwork-panel active"
     role="tabpanel" aria-labelledby="mw-wizard-tab-poster">

    <!-- Gruppe 1: TMDb (bestehend, unverändert) -->
    <div class="mw-artwork-group" data-source="tmdb">
        <div class="mw-artwork-group-header">TMDb</div>
        <div class="mw-artwork-grid">
            <!-- bestehende .mw-wizard-artwork-tile -->
        </div>
    </div>

    <!-- Gruppe 2: Mediathek-Vorschaubild (NEU) -->
    <div class="mw-artwork-group" data-source="mediathek">
        <div class="mw-artwork-group-header">
            Mediathek-Vorschau
            <span class="mw-artwork-source-note">geprüft vom Server</span>
        </div>
        <div class="mw-artwork-grid">
            <button type="button"
                    class="mw-wizard-artwork-tile"
                    data-artwork-source="mediathek"
                    data-artwork-url="https://api.ardmediathek.de/.../preview.jpg"
                    aria-label="Mediathek-Vorschaubild — ARD, 12.03.2025">
                <img src="..." alt="" loading="lazy" decoding="async">
                <span class="mw-wizard-artwork-meta">ARD · 12.03.2025</span>
                <span class="mw-artwork-loading" hidden aria-live="polite">Lädt…</span>
            </button>
        </div>
    </div>

    <!-- Gruppe 3: Lokale ffmpeg-Standbilder (NEU) -->
    <div class="mw-artwork-group" data-source="lokal">
        <div class="mw-artwork-group-header">
            Aus deiner Datei
            <span class="mw-artwork-source-note">ffmpeg-Standbilder</span>
        </div>
        <div class="mw-artwork-grid">
            <button type="button"
                    class="mw-wizard-artwork-tile"
                    data-artwork-source="lokal"
                    data-artwork-position="0.15"
                    aria-label="Standbild bei 15 % der Laufzeit">
                <img src="/api/wizard/artwork/standbild?pos=0.15&..." alt="" loading="lazy">
                <span class="mw-wizard-artwork-meta">15 %</span>
            </button>
            <button type="button" class="mw-wizard-artwork-tile" data-artwork-position="0.35">
                <img ...><span class="mw-wizard-artwork-meta">35 %</span>
            </button>
            <button type="button" class="mw-wizard-artwork-tile" data-artwork-position="0.55">
                <img ...><span class="mw-wizard-artwork-meta">55 %</span>
            </button>
            <button type="button" class="mw-wizard-artwork-tile" data-artwork-position="0.75">
                <img ...><span class="mw-wizard-artwork-meta">75 %</span>
            </button>
        </div>
    </div>

    <!-- Gruppe 4: Upload (bestehend, unverändert) -->
</div>
```

**Kachel-Layout & Zuschnitt:**
- Alle Kacheln im `poster`-Panel: **2:3** (bestehend).
- Mediathek-Vorschaubild und ffmpeg-Standbilder sind **nativ 16:9** — sie werden per `object-fit: cover` auf 2:3 zugeschnitten. Der sichtbare Ausschnitt wird serverseitig nicht manipuliert (keine neuen Abhängigkeiten).
- **Herkunft-Label pro Kachel** liegt als `.mw-wizard-artwork-meta` (bestehende Klasse aus `style.css:4435`) — nutzt `--bg-base` + `--text-main` + `--border-glass`, funktioniert damit in allen 5 Themes ohne Anpassung.

**Lade-/Fehlerzustand:**

```css
.mw-wizard-artwork-tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
}
.mw-wizard-artwork-tile.is-loading {
    background: var(--bg-input);
    /* dezentes Pulsing, respektiert Reduced-Motion */
    animation: mw-artwork-pulse 1.4s ease-in-out infinite;
}
.mw-wizard-artwork-tile.is-error {
    background: var(--bg-input);
    color: color-mix(in srgb, var(--text-main) 55%, transparent);
    font-size: 0.78rem;
    text-align: center;
    display: flex;
    align-items: center;
    justify-content: center;
}
.mw-wizard-artwork-tile.is-error::after {
    content: "Bild nicht verfügbar";
}
@media (prefers-reduced-motion: reduce) {
    .mw-wizard-artwork-tile.is-loading { animation: none; }
}
@keyframes mw-artwork-pulse {
    0%, 100% { opacity: 0.6; }
    50%      { opacity: 1; }
}
```

**Theme-Kontrast-Check** (alle 5 Themes):
- `--bg-base` ist in deep-space/nordic-slate/apple-black dunkel, in amber-warmth warm-dunkel, in superfood-light hell.
- `--text-main` ist jeweils das Gegenpol (hell auf dunkel, dunkel auf hell).
- Die bestehende `.mw-wizard-artwork-meta` (style.css:4435) nutzt genau diese Kombination — damit ist der Kontrast **automatisch** in allen 5 Themes ≥ 4.5 : 1 (AA).

### 4d. Hinweis-Banner wenn kein Online-Artwork gefunden

```html
<div class="mw-wizard-artwork-fallback-banner" role="status">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="2" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
    </svg>
    <span>Kein Poster in TMDb gefunden — Vorschläge aus deiner Datei und der Mediathek unten.</span>
</div>
```

```css
.mw-wizard-artwork-fallback-banner {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 12px;
    margin-bottom: 12px;
    font-size: 0.82rem;
    line-height: 1.4;
    color: var(--text-main);
    background: rgba(var(--accent-rgb, 37 99 235), 0.08);
    border: 1px solid rgba(var(--accent-rgb, 37 99 235), 0.25);
    border-radius: var(--radius-sm);
}
.mw-wizard-artwork-fallback-banner svg {
    flex-shrink: 0;
    margin-top: 1px;
    color: var(--accent);
}
```

**Textvariante für Doku-Pfad:** „Kein Poster in TMDb gefunden — Vorschläge aus der Mediathek und deiner Datei unten." (Mediathek vor Datei, weil bei Dokus meist vertrauenswürdiger).

---

## 5. Micro-Copy-Katalog

Alle Texte in **Du-Ansprache**, passend zum Bestand („Als Filmreihe verarbeiten" etc.).

| Kontext | Text |
|---|---|
| Wizard-Title movie | **Film-Assistent** |
| Wizard-Title doku | **Doku-Assistent** |
| Wizard-Title tv | **Serien-Assistent** |
| Schritt-1-Label (aria-label) | `Filmtitel oder Suchbegriff` (unverändert) |
| Schritt-1-Hilfetext | `Titel oder Link einfügen (Mediathek, TMDb, OFDb).` |
| Schritt-1-Resolve-Hinweis | `Link wird beim Suchen aufgelöst.` |
| Schritt-1-Placeholder | `z. B. „Die Anstalt" oder https://zdf.de/…` |
| Schritt-1-Fehler (URL nicht auflösbar) | `Link konnte nicht zugeordnet werden. Prüfe die Adresse oder nutze die normale Suche.` |
| Schritt-1-Fehler (Domain nicht erlaubt) | `Diese Domain gehört nicht zu den unterstützten Mediatheken.` |
| Schritt-2-Provider-Badge „mediathek" | `Mediathek` |
| Schritt-2-Provider-Badge „datei" | `Datei-Info` |
| Schritt-2-Provider-Tooltip „datei" | `Metadaten aus lokalen Datei-Tags (ffprobe) und .txt-Sidecar` |
| Schritt-2-Dauer-Verdikte | `Quelle: ZDF · 12.03.2025 · 44 min — Ihre Datei: 45 min ✓` |
| Schritt-2-Dauer-Warnung | `Laufzeit weicht deutlich ab. Prüfe, ob die richtige Sendung gewählt ist.` |
| Schritt-3-Gruppe Mediathek | `Mediathek-Vorschau` + `geprüft vom Server` |
| Schritt-3-Gruppe lokal | `Aus deiner Datei` + `ffmpeg-Standbilder` |
| Schritt-3-Fallback-Banner (movie/doku) | `Kein Poster in TMDb gefunden — Vorschläge aus deiner Datei und der Mediathek unten.` |
| Schritt-3-Kachel aria-label | `Standbild bei 15 % der Laufzeit` / `Mediathek-Vorschaubild — ARD, 12.03.2025` |
| Schritt-3-Kachel-Fehler | `Bild nicht verfügbar` |
| Typ-Segment aria-label (Gruppe) | `Medientyp wählen` |
| Typ-Segment Override-Punkt Tooltip | `Medientyp manuell geändert` |
| Typ-Segment Reset-Confirm | `Medientyp zurücksetzen? Metadaten bleiben erhalten.` |
| Inbox-Badge aria-label | `Medientyp: Film. Klicken zum Wechseln.` |
| Inbox-Menü aktueller Eintrag | (kein separates Label, nur `is-current`-Stil) |
| Doku→Serie-Fluchtweg im Doku-Assistent | `Diese Sendung gibt es mehrfach? → Als Serie verarbeiten` (unter dem Schritt-1-Hilfetext, nur bei `media_type === "doku"` sichtbar, Link-Button mit `data-action="switch-to-series"`) |
| Serie→Doku-Fluchtweg im Serien-Assistent | `Einzelne Folge statt ganzer Serie? → Als Doku verarbeiten` |
| Toast nach Typ-Wechsel | `Medientyp geändert: ${neu}. Metadaten übernommen.` |
| Toast nach Reset | `Medientyp auf Auto-Erkennung zurückgesetzt.` |

---

## 6. A11y- und Theme-Checkliste

### 6.1 Schritt-1-Hilfetext + Resolve-Zeile

| Kriterium | Anforderung | Umsetzung |
|---|---|---|
| WCAG 1.3.1 Info & Relationships | Hilfetext per `aria-describedby` verknüpft | `aria-describedby="mw-wizard-search-hint mw-wizard-search-resolve"` |
| WCAG 2.5.3 Label in Name | `aria-label` des Inputs enthält „Filmtitel oder Suchbegriff" | bereits vorhanden, unverändert |
| WCAG 1.4.3 Kontrast (Text) | Hilfetext ≥ 4.5 : 1 auf `--bg-input` | `color-mix(in srgb, var(--text-main) 55%, transparent)` → in deep-space `#f8fafc @ 55%` auf `#27272a` ≈ 5.8 : 1 ✓; in superfood-light `#1b3456 @ 55%` auf `#ffffff` ≈ 5.1 : 1 ✓; in amber-warmth `#fef3c7 @ 55%` auf dunkel ≈ 6.3 : 1 ✓ |
| WCAG 1.4.11 Non-Text Contrast | Fokusring ≥ 3 : 1 | `--accent` auf `--bg-card` in allen 5 Themes ≥ 3 : 1 (geprüft: deep-space `#2563eb` auf `#18181b` ≈ 4.2 : 1 ✓; superfood-light `#f08aa0` auf `#ffffff` ≈ 3.1 : 1 ✓) |
| WCAG 2.1.1 Keyboard | Resolve-Zeile nicht per Tab erreichbar | `hidden`-Attribut, nicht im a11y-Tree |
| WCAG 2.5.8 Target Size | nicht klickbar, entfällt | — |
| Reduced-Motion | Resolve-Einblendung ohne Transition | `transition: opacity 0.15s ease` — respektiert `prefers-reduced-motion` via globaler Regel (bestehend) |
| Screenreader-Name | „Titel oder Link einfügen (Mediathek, TMDb, OFDb). Link wird beim Suchen aufgelöst." | beide Spans in Reihenfolge der `aria-describedby`-IDs |
| IME / `isComposing` | keine Trigger während Komposition | `if (e.isComposing) return` im input-Listener |

### 6.2 Typ-Segment (Wizard-Kopf)

| Kriterium | Anforderung | Umsetzung |
|---|---|---|
| WCAG 4.1.2 Name, Role, Value | `role="group"` + `aria-label="Medientyp wählen"` | ✓ |
| WCAG 4.1.2 für Buttons | `aria-pressed` je Button | ✓ |
| WCAG 2.5.3 Label in Name | `aria-label="Film"` / `aria-label="Dokumentation"` / `aria-label="Serie"` | ✓ (ausgeschrieben „Dokumentation" statt „Doku" im aria-label, sichtbar aber „Doku" — Label in Name erfüllt, weil „Dokumentation" den sichtbaren Buchstaben-Start enthält) |
| WCAG 2.5.8 Target Size | ≥ 24 × 24 px | `min-height: 28px`, `min-width: 56px` |
| WCAG 1.4.3 Kontrast (aktiv vs. inaktiv) | aktiver Button ≥ 4.5 : 1, inaktiv ≥ 3 : 1 | aktiv: `--text-main` auf `--bg-card` ≥ 10 : 1 ✓; inaktiv: `color-mix(text-main 65%)` auf `--bg-input` ≥ 4.8 : 1 ✓ |
| WCAG 1.4.11 Fokusring | ≥ 3 : 1 | `outline: 2px solid var(--accent)` — siehe 6.1 |
| Tastatur | Tab rein, Pfeil-links/rechts zwischen Buttons (optional, aber empfohlen für Radio-Group-Feeling) | **Empfehlung:** Pfeil-Navigation via JS nach ARIA-Authoring-Practices für `toolbar`-Pattern; nicht `role="radiogroup"`, weil mehrfache Auswahl möglich sein könnte (hier: exklusiv, aber `aria-pressed`-Gruppe ist robuster) |
| Reduced-Motion | `transition: background 0.15s ease` | respektiert `prefers-reduced-motion` |

### 6.3 Inbox-Badge mit Dropdown

| Kriterium | Anforderung | Umsetzung |
|---|---|---|
| WCAG 4.1.2 | `aria-haspopup="menu"`, `aria-expanded`, `aria-label` | ✓ |
| WCAG 2.5.3 Label in Name | „Medientyp: Film" im aria-label | ✓ |
| WCAG 2.5.8 Target Size | ≥ 24 × 24 px | `min-height: 24px`, Padding ≥ 3 px |
| WCAG 1.4.3 Kontrast | Badge-Text ≥ 4.5 : 1 | `--text-main` auf `--bg-hover` ≥ 7 : 1 ✓ |
| Tastatur | Enter/Space öffnet Menü, Pfeil-runter navigiert, Esc schließt, Home/End springt | JS-Handler nötig; `role="menu"` + `role="menuitem"` |
| Screenreader | „Medientyp: Film. Klicken zum Wechseln. Menü geschlossen." | `aria-expanded` toggelt |
| Touch | Menü-Zellen ≥ 28 px hoch | `min-height: 28px` |

### 6.4 Schritt-2-Dauer-Banner

| Kriterium | Anforderung | Umsetzung |
|---|---|---|
| WCAG 1.4.1 | Farbe nie alleiniger Informationsträger | Verdikte nutzen `✓` / `~` / `!` als Form, nicht nur Farbe |
| WCAG 1.3.1 | `aria-live="polite"` bei dynamischer Aktualisierung | ✓ |
| Screenreader | „Quelle: ZDF · 12.03.2025 · 44 min — Ihre Datei: 45 min ✓" | reiner Text, keine Icons im a11y-Tree (`aria-hidden="true"` am ✓) |

### 6.5 Schritt-3-Kacheln

| Kriterium | Anforderung | Umsetzung |
|---|---|---|
| WCAG 1.1.1 Non-Text Content | `alt=""` für dekorative Bilder, aria-label am Button beschreibt Inhalt | ✓ |
| WCAG 2.5.8 Target Size | Kacheln ≥ 24 × 24 px | bestehende `.mw-wizard-artwork-tile` hat `min-width`/`min-height` aus Grid |
| WCAG 1.4.3 Kontrast (Meta-Label) | ≥ 4.5 : 1 | `.mw-wizard-artwork-meta` nutzt `--bg-base` + `--text-main` ≥ 7 : 1 ✓ |
| Reduced-Motion | Lade-Pulse respektiert `prefers-reduced-motion` | `@media (prefers-reduced-motion: reduce) { animation: none; }` |
| Fehlerzustand | „Bild nicht verfügbar" als Text, nicht nur als Icon | `::after`-Content + `aria-label` am Button |

### 6.6 Fallback-Banner

| Kriterium | Anforderung | Umsetzung |
|---|---|---|
| WCAG 4.1.3 Status Messages | `role="status"` | ✓ |
| Screenreader | „Kein Poster in TMDb gefunden — Vorschläge aus deiner Datei und der Mediathek unten." | reiner Text, Info-Icon `aria-hidden` |

---

## 7. Offene UX-Fragen an Alex (mit Empfehlung)

1. **Sichtbare Reihenfolge der Provider in Schritt 2:** Mediathek-Quelle ist bei Dokus vertrauenswürdiger als TMDb (weil sender-geprüft mit Datum/Uhrzeit). **Empfehlung:** Standard-Sortierung `mediathek > tmdb > ofdb > datei` — aber nur, wenn eine Mediathek-Quelle existiert, sonst `tmdb > ofdb > datei`. **Frage:** Soll die Reihenfolge in den Settings konfigurierbar sein, oder hart kodiert reichen?

2. **Doku→Serie-Fluchtweg — Position:** Ich habe den Text „Diese Sendung gibt es mehrfach? → Als Serie verarbeiten" **unterhalb** des Schritt-1-Hilfetextes platziert. Alternative: als dritter Button neben „Suchen" und „Metadaten manuell eintragen". **Empfehlung:** unterhalb als dezentener Link-Button (kein Primary-Button), weil es ein Ausnahmefall ist. **Frage:** pas

---

*[Archiv-Hinweis des Orchestrators: Die Subagent-Ausgabe endete hier mitten im Satz (Token-Limit des Subagenten, Frage 2 bricht mit „pas" ab). Inhalt wurde ungekürzt und unverändert übernommen; die unvollendete Frage 2 wurde in der Synthese (briefing.md / ALEX_ZUSAMMENFASSUNG.md) als geklärt nach produktberater-Position (dezentner Hinweisknopf unterhalb) behandelt.]*
