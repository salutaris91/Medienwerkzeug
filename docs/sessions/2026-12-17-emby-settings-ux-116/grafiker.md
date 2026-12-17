# [grafiker] — Rohoutput (ungekürzt)

> Session: 2026-12-17-emby-settings-ux-116 · Modus: beratung · ROADMAP #116
> Folgt dem Task-Aufruf mit Faktenpaket; Wortlaut unverändert archiviert.

---

# grafiker-Beratung · ROADMAP #116 · Visuelle Hierarchie & Progressive Disclosure

## ⚠️ Vorab: Fehlende Designsprache

`docs/designsprache.md` existiert im Arbeitsverzeichnis nicht. Ich arbeite ohne sie — alle Empfehlungen stützen sich auf:
- Verifizierte Code-Fakten (index.html, app.js, Test-Invarianten)
- Best-Practice-Dossier (im Faktenpaket referenziert: natives <dialog>, aria-labelledby, KEIN redundantes role="dialog"/aria-modal)
- Allgemeine Glassmorphism/Dark-UI-Konventionen (5 Themes, WCAG AA, var() statt oklch/color-mix)

**Abweichungen von einer später nachgereichten Designsprache müssen explizit begründet werden.**

---

## 1. Sammlungs-Dialog-Hierarchie

### Aktueller Zustand (verifiziert)

Toolbar = Suchfeld + `.mw-collections-manage-toolbar-actions` mit drei **gleichrangigen** `btn-secondary btn-sm` Buttons + einem `btn-primary btn-sm`:

```
[Sammlungen filtern…] [Jetzt mit Emby abgleichen] [Aus Emby importieren…] [+ Neue Sammlung]
```

**Problem:** Visuelle Hierarchie fehlt. Drei Sekundär-Button konkurrieren um Aufmerksamkeit; der primären Aktion "+ Neue Sammlung" wird nicht gerecht, dass sie die einzige ist, die **neue Daten erzeugt** (Sync/Import sind reaktiv).

### Empfehlung: Dreistufige Hierarchie

**Stufe 1 — Primäraktion (bleibt `btn-primary`):**
- **"+ Neue Sammlung"** (unverändert, rechts in der Toolbar)
- Begründung: Einzige Aktion, die neuen Zustand erzeugt; muss visuell hervorstechen.

**Stufe 2 — Handlungsführender Sekundär-Button mit Status-Badge:**
- **"Mit Emby abgleichen"** (statt "Jetzt mit Emby abgleichen" — kürzer, Verb statt Füllwort "Jetzt")
- **Badge-Stil:** Kleiner Zähler rechts am Button, z. B. `<span class="mw-badge mw-badge-count">3</span>` mit `background: var(--accent); color: var(--bg-surface); border-radius: 10px; padding: 2px 6px; font-size: 10px; font-weight: 600;`
- **Ruhezustand:** Wenn Zähler = 0, Badge ausblenden + Button-Text ändern zu **"✓ Mit Emby aktuell"** (Statuszeile statt Handlungsbutton). Das reduziert visuelle Lautstärke im synchronisierten Zustand.
- **Bei Emby deaktiviert:** Button `disabled` + `title="Emby-Anbindung in Einstellungen aktivieren"` (kein Tooltip-Popup, nur natives title-Attribut).

**Stufe 3 — Nachgeordnete Aktion (Text-Link oder `btn-ghost`):**
- **"Aus Emby importieren…"** → **"Import aus Emby…"** (kürzer, Ellipsis bleibt für Modal-Öffnung)
- **Stil:** Statt `btn-secondary` → `btn-ghost` (transparent background, nur border + text color) oder als Text-Link mit Icon. Begründung: Import ist seltener Sync; soll nicht mit Sync konkurrieren.

### Konkrete Toolbar-Anordnung

```
[Sammlungen filtern…] .............. [Import aus Emby…] [Mit Emby abgleichen <Badge>] [+ Neue Sammlung]
```

**Flexbox-Logik:**
- Suchfeld: `flex: 1` (nimmt verfügbaren Platz)
- Actions: `display: flex; gap: 8px; align-items: center;`
- Import: `margin-right: auto` (oder als erster in der Actions-Gruppe)

### Badge-Zähler: Woher kommt die Zahl?

**Entscheidungsabhängig:** Der Zähler müsste aus dem Sync-Status kommen (Anzahl pending collections). Falls diese Info bereits im Frontend verfügbar ist (z. B. via `collectionsData.pendingSyncCount`), ist das trivial. Falls nicht: **Backend-Endpoint erweitern** oder **Frontend selbst zählen** (collections mit `synced === false`).

**Offene Frage:** Soll der Badge-Zähler **nur lokale Änderungen** zeigen (neue/geänderte Collections, die noch nicht sync'd sind) oder **bidirektional** (auch Emby-seitige Änderungen, die noch nicht importiert sind)? Empfehlung: **Nur lokale pending changes** — das ist die handlungsrelevante Zahl für "Abgleichen".

### Verhalten bei Emby deaktiviert

- **Beide Emby-Buttons** (`#btn-collections-emby-sync`, `#btn-collections-emby-import`) → `disabled` + `title="Emby-Anbindung in Einstellungen aktivieren"`
- **NICHT komplett ausblenden** — sonst fehlt dem Nutzer die Orientierung, dass es diese Funktionen gibt. Disabled + Tooltip ist besser als unsichtbar.
- **Test-Invariante:** IDs bleiben erhalten, nur `disabled`-Attribut + `title` ändern.

### Präzedenzfälle

1. **GitHub Repository Actions:** Primary-Button "New workflow" rechts, sekundäre Actions als Dropdown oder Ghost-Buttons links. Badge-Zähler für "X runs pending" nur bei Bedarf.
2. **Notion Database-Sync:** "Sync"-Button mit Status-Indicator (✓/●), "Import"-Button als Ghost-Button links davon.
3. **Obsidian Sync:** "Sync" mit Badge "3 changes", "Import" als Text-Link im Settings-Panel.

**Was übernommen wird:** Badge-Zähler für pending changes, Ghost-Button für seltenerere Aktionen, Status-Text statt Button im Ruhezustand.

**Was bewusst ignoriert wird:** Dropdown-Menü für Sync/Import (zu versteckt für diese Kernfunktionen), komplette Ausblendung bei Emby deaktiviert (Orientierungsverlust).

---

## 2. Progressive Disclosure im Emby-Block

### Aktueller Zustand (verifiziert)

Alle Felder dauerhaft sichtbar:
- URL + Hint "Nur LAN-/Tailscale-IPs…"
- API-Key (masked) + Helper "In .env als EMBY_API_KEY gespeichert…"
- **Self-signed Checkbox DAUERHAFT sichtbar** (auch bei http://)
- Test-Button + Paths-Panel-Toggle
- Testergebnis-Box mit roher `<ul>` aus `<code>`-Pfaden + "Als Emby-Pfad übernehmen"-Buttons

### Empfehlung: Dreistufige Disclosure

**Stufe 1 — Dauer-Elemente (immer sichtbar, wenn Emby aktiviert):**
- **URL** (Label: "Emby-Server-URL:")
- **API-Key** (Label: "Emby API-Key:")
- **Test-Button** (Label: "Verbindung testen")
- **Testergebnis-Box** (nur nach Test, mit `aria-live="polite"`)

**Stufe 2 — Kontextabhängig einblenden (sanft, ohne Layout-Sprung):**
- **Self-signed Checkbox:** Nur sichtbar, wenn URL mit `https://` beginnt. Sonst `display: none` (nicht nur `hidden`-class, damit kein Layout-Sprung).
  - **Label:** "Selbstsigniertes Zertifikat im Heimnetz akzeptieren" (unverändert)
  - **Transition:** `opacity: 0 → 1` über 150ms, `max-height: 0 → auto` (oder `grid-template-rows: 0fr → 1fr` für smooth animation).
- **Paths-Panel:** Bleibt als Toggle (bereits implementiert via `aria-expanded`/`aria-controls`).

**Stufe 3 — Experten-Details via `<details>`:**
- **Neues `<details>`-Element** zwischen API-Key und Test-Button:
  ```html
  <details class="mw-emby-help-details">
    <summary class="mw-emby-help-summary">Wo finde ich Adresse & Schlüssel?</summary>
    <div class="mw-emby-help-content">
      <p><strong>Adresse:</strong> Öffne Emby Dashboard → "Netzwerk" → "Lokale HTTP-Port" (Standard: 8096). Nutze die NAS-IP, z. B. <code>http://192.168.178.10:8096</code>.</p>
      <p><strong>API-Schlüssel:</strong> Emby Dashboard → "Erweitert" → "API-Schlüssel" → "Neuer Schlüssel" → Kopieren.</p>
    </div>
  </details>
  ```
  - **Stil:** `<summary>` mit `cursor: pointer; color: var(--text-muted); font-size: 12px;` + Chevron-Icon (inline-Lucide). Content mit `padding: 12px; background: var(--bg-surface); border-radius: var(--radius-sm); margin-top: 8px;`.

### Erfolgs-Bestätigung nach Test

**Aktuell:** "Verbunden: Emby · Version 4.7.9" + "Erkannte Emby-Bibliothekspfade:" + `<ul>` mit `<code>/volume1/media</code>` + "Als Emby-Pfad übernehmen"-Buttons.

**Empfehlung: Strukturierte Darstellung**

```
✓ Verbunden: Emby · Version 4.7.9

Bibliotheks-Ordner automatisch erkannt:
┌─────────────────────────────────────────────┐
│ 📁 /volume1/media                           │
│    → Medienwerkzeug: /media                 │
│    [Details anpassen]                       │
└─────────────────────────────────────────────┘
```

**Konkrete Umsetzung:**
- **Titel:** "✓ Verbunden: <Server> · <Version>" (unverändert, aber mit Checkmark-Icon statt nur "Verbunden:")
- **Locations-Liste:** Statt roher `<code>`-Pfade, **Karten-ähnliche Darstellung**:
  ```html
  <div class="mw-emby-location-card">
    <div class="mw-emby-location-path">
      <svg>...</svg> <!-- folder icon -->
      <code>/volume1/media</code>
    </div>
    <div class="mw-emby-location-mapping">
      <span class="mw-emby-location-label">→ Medienwerkzeug:</span>
      <code>/media</code> (oder "nicht zugeordnet" wenn leer)
    </div>
    <button class="btn btn-ghost btn-xs">Details anpassen</button>
  </div>
  ```
- **"Details anpassen"** öffnet das Paths-Panel (statt "Als Emby-Pfad übernehmen" — das ist zu technisch). Falls der Nutzer nur einen Pfad hat, kann der Button auch **"Pfad-Zuordnung prüfen"** heißen.

**Entscheidungsabhängig:** Sollen die erkannten Pfade **automatisch** in die Paths-Felder eingetragen werden (Auto-Fill), oder nur als Vorschlag angezeigt werden? Empfehlung: **Nur Vorschlag** — Auto-Fill wäre überraschend und könnte falsche Zuordnungen erzeugen.

### Layout-Sprung vermeiden

- **Self-signed Checkbox:** `grid-template-rows: 0fr → 1fr` mit `transition: grid-template-rows 150ms ease-out` (modern, smooth, aber Safari < 16 nicht unterstützt). Fallback für ältere Browser: `max-height: 0 → 100px` mit `overflow: hidden`.
- **Testergebnis-Box:** Bleibt `hidden` bis Test abgeschlossen, dann `display: block` mit `opacity: 0 → 1` fade-in.

### Tastatur-/Screenreader-Reihenfolge

- **`<details>`-Element:** Native Tastatur-Navigation (Enter/Space zum Öffnen). `aria-expanded` wird automatisch gesetzt.
- **Self-signed Checkbox:** Wenn `display: none`, wird sie von Screenreadern **nicht** vorgelesen. Das ist korrekt — wenn sie nicht relevant ist (http://), soll sie nicht stören.
- **Testergebnis-Box:** `role="status" aria-live="polite"` (bereits vorhanden) — Screenreader liest die Bestätigung vor, ohne den Fokus zu stehlen.

### Präzedenzfälle

1. **Stripe Dashboard:** API-Key-Eingabe mit "Learn more"-Link (öffnet Inline-Help, kein Modal). Self-signed Checkbox nur bei https:// sichtbar.
2. **Vercel Environment Variables:** "Learn more about environment variables" als `<details>` unter dem Eingabefeld.
3. **Cloudflare Zero Trust:** Connection-Test mit "✓ Connected" + "Detected paths: 3" + "Configure mapping"-Link.

**Was übernommen wird:** Inline-Help via `<details>`, kontextabhängige Checkbox (nur bei https://), strukturierte Pfad-Darstellung.

**Was bewusst ignoriert wird:** Auto-Fill der Paths-Felder (zu überraschend), Modal für "Wo finde ich…" (zu unterbrechend).

---

## 3. "Speicher & Sync" Kartenruhe

### Aktueller Zustand (verifiziert)

- **ORANGE Warnbox** (index.html:1320–1322) mit `inline-style: rgba(255,165,0,.1), border: orange, color: orange` + alert-triangle-SVG. Text: "Docker-Hinweis: Import-Quellen müssen als Volumes im Docker-Container gemountet sein…"
- **Docker-alert()** (app.js:8452): `alert("Lokales Browsen unter Docker deaktiviert.\n\nBitte gib den Pfad manuell an.")`
- **pcloud-Karte:** Label "Cloud-Speicher" (app.js:8334), keine Erklärung was "rclone" ist.
- **Karten-Titel:** "Ziel: <name>" in `accent-farbig uppercase` (app.js:8228), 11px-Labels `var(--text-muted)`.

### Empfehlung: Ruhige Kartenstruktur

#### A) Weg der orangen Roh-Warnbox

**Aktuell:** Orange ist visuell laut, signalisiert "Gefahr" — aber der Docker-Hinweis ist nur eine **Info**, keine Warnung.

**Empfehlung: Ruhiger Inline-Hinweis mit Klickpfad**

```html
<div class="mw-docker-hint" style="display: flex; align-items: flex-start; gap: 8px; padding: 10px; background: var(--bg-surface); border: 1px solid var(--border-glass); border-radius: var(--radius-sm); font-size: 12px; color: var(--text-muted);">
  <svg>...</svg> <!-- info icon, nicht alert-triangle -->
  <div>
    <strong>Docker-Umgebung erkannt.</strong> Import-Quellen müssen als Volumes gemountet sein.
    <a href="#" class="mw-docker-hint-link">Ordner im NAS auswählen →</a>
  </div>
</div>
```

**Konkrete Texte:**
- **Label:** "Docker-Umgebung erkannt." (statt "Docker-Hinweis:")
- **Text:** "Import-Quellen müssen als Volumes gemountet sein, damit das Medienwerkzeug darauf zugreifen kann."
- **Link:** "Ordner im NAS auswählen →" (öffnet den Web-Ordner-Browser, siehe unten)

**Farbe:** `var(--text-muted)` für Text, `var(--border-glass)` für Border, `var(--bg-surface)` für Background. **KEIN Orange** — das ist keine Warnung, nur eine Info.

**Theme-Kontrast:** `var(--text-muted)` muss in allen 5 Themes ≥ 4.5:1 Kontrast zu `var(--bg-surface)` haben. **Bitte im bestehenden CSS prüfen**, ob `--text-muted` diese Anforderung erfüllt. Falls nicht: Spezifischen Farbton für Hinweise definieren (z. B. `--text-hint`), aber **nur als #hex**, nicht als `oklch()` oder `color-mix()`.

#### B) Ersatz des Docker-alert() durch Web-Ordner-Browser

**Aktuell:** `alert("Lokales Browsen unter Docker deaktiviert…")` (app.js:8452) — das ist ein **Anti-Pattern** (unterbricht den Flow, keine Handlungsoption).

**Empfehlung: Inline-Hinweis + Web-Ordner-Browser**

Statt `alert()`:
1. **Browse-Button** zeigt weiterhin das info-Icon (app.js:8448), aber **ohne `alert()`**.
2. **Tooltip:** `title="Lokales Browsen unter Docker deaktiviert. Nutze den Web-Ordner-Browser."` (unverändert, aber aussagekräftiger).
3. **Klick auf Button** öffnet den **Web-Ordner-Browser** (bereits implementiert via `window.openFolderPicker`, siehe app.js:8942).
4. **Fallback:** Falls `window.openFolderPicker` nicht verfügbar ist (z. B. in älteren Browsern), **Inline-Hinweis** statt `alert()`:
   ```html
   <div class="mw-inline-hint" role="status">
     Lokales Browsen unter Docker deaktiviert. Bitte gib den Pfad manuell ein oder nutze den Web-Ordner-Browser.
   </div>
   ```

**Entscheidungsabhängig:** Soll der Web-Ordner-Browser **immer** verfügbar sein (auch unter Docker), oder nur wenn `window.openFolderPicker` definiert ist? Empfehlung: **Immer verfügbar machen** — der Docker-Hint (siehe A) erklärt ja, dass Volumes gemountet sein müssen. Wenn der Nutzer den Web-Browser nutzt, kann er nur gemountete Ordner sehen — das ist korrekt.

#### C) pcloud-Karte: "Cloud via rclone" + Erklärung

**Aktuell:** Label "Cloud-Speicher" (app.js:8334) — keine Erklärung, was "rclone" ist.

**Empfehlung: Umgebungsabhängige Labels**

**Für pcloud-Karte (target.id === "pcloud"):**
- **Label:** "Cloud via rclone" (statt "Cloud-Speicher")
- **Sublabel:** "Lokaler Cache + Remote-Speicher" (erklärt das Prinzip in 4 Worten)
- **rclone-Feld:** Label "rclone Remote Name (Optional für Cloud-Fallbacks)" → **"rclone Remote (z. B. pcloud:)"** (kürzer, mit Beispiel)
- **Help-Text:** "rclone synchronisiert Daten zwischen lokalem Cache und Cloud-Speicher. [rclone einrichten →]" (Link zu rclone-Setup, bereits vorhanden als `#link-rclone-setup`)

**Für NAS-Karte (target.id === "nas"):**
- **Label:** "NAS (Netzwerkordner)" (unverändert)
- **Sublabel:** "Lokaler Mount auf dem Mac" (erklärt, dass es ein Mount ist)
- **Lokal-Pfad-Feld:** Label "Lokal-Pfad (Wurzelverzeichnis auf dem Mac):" → **"Mountpfad auf dem Mac:"** (kürzer, klarer)
- **Placeholder:** "z. B. /Volumes/Kino" (unverändert)

**Für Custom-Karten (target.type === "cloud"):**
- **Label:** "Sonstige Cloud (rclone)" (unverändert)
- **Help-Text:** "z. B. GDrive, Dropbox via rclone" (Beispiele nennen)

#### D) Docker-alert in renderStorageTargets (app.js:8447–8453)

**Aktuell:** Wenn `!openLocalEnabled` (Docker), zeigt Browse-Button info-Icon + `alert()`.

**Empfehlung:**
- **Button:** Bleibt info-Icon, aber **öffnet den Web-Ordner-Browser** (via `window.openFolderPicker`, siehe app.js:8942).
- **Tooltip:** `title="Web-Ordner-Browser öffnen (lokales Browsen unter Docker deaktiviert)"`
- **Fallback:** Falls `window.openFolderPicker` nicht verfügbar, **Inline-Hinweis** unter dem Eingabefeld (nicht `alert()`):
   ```html
   <div class="mw-inline-hint" role="status" style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">
     Lokales Browsen unter Docker deaktiviert. Nutze den Web-Ordner-Browser oder gib den Pfad manuell ein.
   </div>
   ```

### Theme-Kontrast: Welche Farbtöne sind erlaubt?

**Verbot (laut Test-Invariante):** `oklch()` und `color-mix()` im Sammlungs-Abschnitt (gui/static/style.css).

**Erlaubt:** Nur `#hex`-Variablen (z. B. `#ff6b6b`, `var(--text-muted)`).

**Empfehlung für Status-/Hinweiselemente:**
- **Erfolg:** `var(--accent)` (bereits definiert, wahrscheinlich `#00b894` oder ähnlich)
- **Fehler:** `#ff6b6b` (oder `var(--danger)` falls definiert)
- **Warnung:** **NICHT Orange** — stattdessen `var(--text-muted)` für Infos, `#ffa502` nur für **echte Warnungen** (z. B. Datenverlust).
- **Info:** `var(--text-muted)` (siehe A)

**Bitte im bestehenden CSS prüfen:**
- Definiert `--text-muted` in allen 5 Themes ≥ 4.5:1 Kontrast zu `var(--bg-surface)`?
- Gibt es eine Variable `--hint` oder `--info` für dezente Hinweise? Falls nicht: In allen 5 Themes als `#hex` nachrüsten.

### Präzedenzfälle

1. **Synology DSM:** Storage-Manager mit ruhigen Karten, Info-Hinweise in `var(--text-muted)`, keine orangen Warnboxen für Konfigurations-Hinweise.
2. **TrueNAS:** Docker-Hinweise als Inline-Info mit "Learn more"-Link, keine `alert()`.
3. **Portainer:** Container-Config mit "Docker environment detected" als dezenter Badge, Web-UI für Volume-Browser.

**Was übernommen wird:** Ruhige Inline-Hinweise statt orangen Warnboxen, Web-Ordner-Browser statt `alert()`, umgebungsabhängige Labels.

**Was bewusst ignoriert wird:** Orange Warnbox (zu laut für Info), `alert()` (Anti-Pattern), technische Labels ohne Erklärung.

---

## Chancen-Rückkanal: Visuelle/interaktive Stolpersteine für den Handtest

### Stolperstein 1: Layout-Sprung bei Self-signed Checkbox

**Risiko:** Wenn die Checkbox bei `https://` eingeblendet wird, kann es zu einem Layout-Sprung kommen (Höhe ändert sich plötzlich).

**Handtest:**
1. URL ändern von `http://` → `https://`
2. **Erwarte:** Checkbox blendet sanft ein (opacity + max-height transition), **kein** Sprung der darunterliegenden Elemente.
3. **Wenn nicht:** Transition-Dauer prüfen (150ms empfohlen), `grid-template-rows: 0fr → 1fr` statt `display: none → block`.

### Stolperstein 2: Badge-Zähler ohne Backend-Daten

**Risiko:** Badge-Zähler zeigt "0" oder undefined, wenn Backend keine pending-sync-count liefert.

**Handtest:**
1. Collections-Dialog öffnen
2. **Erwarte:** Badge zeigt "3" (oder andere Zahl) wenn pending changes existieren, **oder** Badge fehlt wenn Zähler = 0.
3. **Wenn nicht:** Frontend-Logik prüfen (zählt es `collections.filter(c => !c.synced).length`?), oder Backend-Endpoint erweitern.

### Stolperstein 3: Docker-alert() ersetzt durch Web-Ordner-Browser

**Risiko:** Web-Ordner-Browser (`window.openFolderPicker`) ist nicht verfügbar oder zeigt keine gemounteten Volumes.

**Handtest:**
1. In Docker-Umgebung: Speicherziel-Karte → Lokal-Pfad → Browse-Button (info-Icon) klicken
2. **Erwarte:** Web-Ordner-Browser öffnet, zeigt gemountete Volumes (z. B. `/media`, `/volume1`)
3. **Wenn nicht:** Fallback auf Inline-Hinweis prüfen, oder `window.openFolderPicker`-Verfügbarkeit sicherstellen.

### Stolperstein 4: Theme-Kontrast für Hinweistexte

**Risiko:** `var(--text-muted)` hat in einem der 5 Themes < 4.5:1 Kontrast zu `var(--bg-surface)`.

**Handtest:**
1. Durch alle 5 Themes switchen
2. Docker-Hinweis (siehe A) ansehen
3. **Erwarte:** Text gut lesbar, Kontrast ≥ 4.5:1 (WCAG AA)
4. **Wenn nicht:** Spezifischen Farbton `--text-hint` definieren (nur `#hex`, kein `oklch()`).

---

## Runde UI-Quick-Wins

1. **Button-Texte kürzen:**
   - "Jetzt mit Emby abgleichen" → "Mit Emby abgleichen" (5 Zeichen gespart, Verb statt Füllwort)
   - "Aus Emby importieren…" → "Import aus Emby…" (klarere Richtung)
   - "Lokal-Pfad (Wurzelverzeichnis auf dem Mac):" → "Mountpfad auf dem Mac:" (15 Zeichen gespart)

2. **Icons für Orientierung:**
   - Sync-Button: `refresh-cw`-Icon (Lucide) links vom Text
   - Import-Button: `download`-Icon (Lucide) links vom Text
   - Locations-Liste: `folder`-Icon vor jedem Pfad (statt nur `<code>`)

3. **Whitespace erhöhen:**
   - Karten-Abstand: `margin-bottom: 15px` → `20px` (mehr Luft zwischen Karten)
   - Feld-Abstand: `gap: 4px` → `6px` (zwischen Label und Input)

4. **Status-Text statt Button im Ruhezustand:**
   - Wenn Sync-Zähler = 0: Button-Text "✓ Mit Emby aktuell" (Statuszeile), nicht "Mit Emby abgleichen" (Handlungsaufforderung).

---

## Offene Fragen & Prüfhinweise für den Bauplan

### Offene Frage 1: Badge-Zähler-Quelle

**Frage:** Woher kommt der Zähler für "3 offen"?
- **Option A:** Frontend zählt `collections.filter(c => !c.synced).length` (trivial, aber nur lokal pending)
- **Option B:** Backend liefert `pendingSyncCount` via Endpoint (bidirektional, aber Backend-Änderung nötig)

**Empfehlung:** Option A (Frontend) — schneller umsetzbar, lokal pending ist handlungsrelevant.

**Bitte im Bauplan prüfen:** Gibt es bereits ein `collectionsData.pendingSyncCount` oder ähnliches? Falls nein: Frontend-Logik implementieren.

### Offene Frage 2: Self-signed Checkbox — Transition-Methode

**Frage:** Welche CSS-Technik für sanftes Ein-/Ausblenden?
- **Option A:** `grid-template-rows: 0fr → 1fr` (modern, smooth, aber Safari < 16 nicht unterstützt)
- **Option B:** `max-height: 0 → 100px` + `overflow: hidden` (Fallback, aber unscharfe Übergänge)
- **Option C:** `display: none → block` + `opacity: 0 → 1` (einfach, aber Layout-Sprung möglich)

**Empfehlung:** Option A mit Option B als Fallback (via `@supports`).

**Bitte im bestehenden CSS prüfen:** Gibt es bereits Transitions-Pattern für ein-/ausblendbare Elemente? Falls ja: Gleiche Technik verwenden (Konsistenz).

### Offene Frage 3: Docker-Hinweis — Immer sichtbar oder nur bei Docker?

**Frage:** Soll der Docker-Hinweis (siehe 3A) **immer** sichtbar sein (auch auf Desktop), oder nur wenn Docker erkannt wird?

**Empfehlung:** Nur bei Docker (via `window.AppCapabilities.capabilities.open_local_folder === false` erkennen). Sonst ist der Hinweis irrelevant.

**Bitte im Bauplan prüfen:** Wie wird Docker aktuell erkannt? Via `AppCapabilities`? Falls ja: Gleiche Logik für Docker-Hinweis verwenden.

### Offene Frage 4: Web-Ordner-Browser — Immer verfügbar?

**Frage:** Soll `window.openFolderPicker` **immer** verfügbar sein (auch unter Docker), oder nur wenn `open_local_folder` capability gesetzt?

**Empfehlung:** Immer verfügbar — der Docker-Hint erklärt ja, dass Volumes gemountet sein müssen. Wenn der Nutzer den Web-Browser nutzt, sieht er nur gemountete Ordner.

**Bitte im bestehenden Code prüfen:** Warum ist `openFolderPicker` unter Docker deaktiviert? Technische Limitation oder nur Policy? Falls technische Limitation: Kann sie umgangen werden?

### Offene Frage 5: Theme-Kontrast für `--text-muted`

**Frage:** Erfüllt `var(--text-muted)` in allen 5 Themes ≥ 4.5:1 Kontrast zu `var(--bg-surface)`?

**Bitte im bestehenden CSS prüfen:** `gui/static/style.css` nach `--text-muted` durchsuchen, Kontrast berechnen (z. B. mit WebAIM Contrast Checker). Falls < 4.5:1 in einem Theme: Spezifischen Farbton `--text-hint` definieren.

---

## Offener Informationsbedarf

1. **Designsprache fehlt:** `docs/designsprache.md` existiert nicht. Alle Empfehlungen basieren auf Code-Fakten + allgemeinen Konventionen. **Nachreichung erforderlich**, um Abweichungen zu begründen.
2. **Badge-Zähler-Quelle unklar:** Frontend oder Backend? Siehe Offene Frage 1.
3. **Docker-Erkennung unklar:** Wie wird Docker erkannt? Via `AppCapabilities`? Siehe Offene Frage 3.
4. **Web-Ordner-Browser unter Docker deaktiviert:** Warum? Technische Limitation oder Policy? Siehe Offene Frage 4.
5. **Theme-Kontrast für `--text-muted` ungeprüft:** Erfüllt es WCAG AA in allen 5 Themes? Siehe Offene Frage 5.

---

## Zusammenfassung

| Bereich | Empfehlung | Risiko | Prüfhinweis |
|---------|-----------|--------|-------------|
| **Sammlungs-Dialog** | 3-stufige Hierarchie: Primary (+ Neue), Secondary mit Badge (Sync), Ghost (Import) | Badge-Zählerquelle unklar | Frontend-Logik für pending-sync-count prüfen |
| **Emby-Block** | Progressive Disclosure: Self-signed nur bei https://, `<details>` für Help, strukturierte Locations-Liste | Layout-Sprung bei Checkbox | Transition-Methode im CSS prüfen |
| **Speicher & Sync** | Ruhige Inline-Hinweise statt orange Warnbox, Web-Ordner-Browser statt `alert()`, umgebungsabhängige Labels | Docker-Erkennung unklar | `AppCapabilities`-Logik prüfen |
| **Theme-Kontrast** | Nur `#hex`, kein `oklch()`/`color-mix`, `--text-muted` auf WCAG AA prüfen | Kontrast < 4.5:1 in einem Theme möglich | Alle 5 Themes gegentesten |

**Nächster Schritt:** Alex entscheidet über Badge-Zählerquelle (Frontend vs. Backend), Transition-Methode (grid-template-rows vs. max-height), und Docker-Hinweis-Sichtbarkeit (immer vs. nur bei Docker). Danach Bauplan mit konkreten CSS/JS-Änderungen.
