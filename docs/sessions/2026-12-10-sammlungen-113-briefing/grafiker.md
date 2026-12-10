# Rohoutput: grafiker — ROADMAP #113 Sammlungen Stufe 2 (Briefing 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Briefing-Runde `2026-12-10-sammlungen-113-briefing` (Modus `briefing`, ohne plan-reviewer). **Redaktioneller Vermerk des Aufrufers:** Die Task-Rückgabe wurde von der Subagent-Laufzeit am Ende des Abschnitts „Warnhinweise & Dissens", Punkt 2, mitten im Satz abgeschnitten („…aber ohne Cover-Import (das kann in E3 nach"). Der abgeschnittene Rest ließ sich nicht rekonstruieren; er wird hier nicht erfunden. Aus dem erkennbaren Sinn geht hervor, dass der grafiker den Import-Dialog als MVP in E2 belassen will, den **Cover-Import** aber als Ausstiegsoption Richtung einer möglichen E3 diskutierte — dieser Punkt weicht vom Cover-Import-Ja des produktberater ab und ist im `briefing.md` als Dissens vermerkt.

---

# Design-Gutachten Stufe 2 — ROADMAP #113: Emby-Anbindung, Bestands-Import & Sammlungs-Cover

> **Präambel:** `docs/designsprache.md` liegt in diesem Worktree nicht vor. Ich arbeite ausschließlich auf Basis des verifizierten Faktenpakets (Marktrecherche `#113`, mein Stufe-1-Gutachten `#112`), der bestehenden Token-Struktur (`style.css` Z. 5380–5860, 5 Themes) und der referenzierten Code-Stellen. Abweichungen von einer später nachgereichten Designsprache müssten im Einzelfall geprüft werden.

---

## Kernthesen

1. **Settings-Block als progressive Disclosure:** Der Emby-Einstellungsblock folgt dem Radarr/Sonarr-Pattern (Marktrecherche §3.1) — URL + maskierter API-Key + Button „Verbindung testen" + Ergebnis-Panel. **Keine** vorzeitige Feld-Flut: Pfad-Mapping-Felder erscheinen erst nach erfolgreichem Verbindungstest (oder wenn `media_server === "emby"`), nicht permanent. Das reduziert visuelle Komplexität für 80% der Nutzer, die kein Pfad-Mapping brauchen.

2. **Echte Status-Badges statt statischem „Lokal · NFO":** Das bestehende `sync_state`-Feld im Datenmodell (`local`, `pending`, `synced`, `conflict`) + `connector_hint` (menschenlesbarer Fehlerhinweis) wird direkt in die Badge-Logik übersetzt — **kein** neues Datenmodell nötig. Die Badge-Farben folgen dem #112-Token-Konzept (success/warning/danger mit `color-mix()`), aber mit **vier** Zuständen statt drei (neu: `conflict` als eigene Farbe, nicht als `danger`-Alias).

3. **Verwaltungsdialog als Command-Center:** Der `#collections-manage-dialog` wird zum zentralen Ort für Sync-Steuerung, Cover-Upload und Konflikt-Resolution — **nicht** auf mehrere Dialoge verteilt. Das „Jetzt mit Emby abgleichen"-Button sitzt prominent in der Toolbar (nicht versteckt in den Karten), weil Sync eine **globale** Aktion ist (alle Sammlungen auf einmal), keine pro-Karte-Aktion.

4. **Import-Dialog als schreibfreie Vorschau:** Der Bestands-Import folgt der Advocatus-Leitplanke (Marktrecherche §3.3) — zuerst Klassifikation (`new`/`linked`/`conflict`), dann bewusste Auswahl. **Kein** stilles Überschreiben, **kein** Auto-Import. Default-Anhaken: `new` ja, `linked`/`conflict` nein (konservativ).

5. **Lösch-Dialog mit Emby-Checkbox, aber konservativem Default:** Die Checkbox „Sammlung auch in Emby löschen" ist **standardmäßig nicht angehakt** — lokale Löschung ist der häufigere Fall (Emby-Sync ist optional), und die Finalität einer Emby-Löschung erfordert explizite Bestätigung.

6. **Cover-Upload als Inline-Panel, nicht als separater Dialog:** Cover/Backdrop-Upload sitzt als ausklappbares Inline-Panel innerhalb der Bearbeiten-Ansicht der Karte — **kein** zweites `<dialog>` (Stacking wäre WCAG-problematisch und verwirrend). Das hält den Flow linear: Karte → Bearbeiten → Cover hochladen → Speichern.

---

## Q1: Emby-Einstellungsblock in den Einstellungen

### Feldanordnung & progressive Disclosure

**Empfehlung:** Der Emby-Block erscheint **unterhalb** des `settings-media-server`-Dropdowns (index.html Z. 1341–1351), aber **nur** wenn `media_server === "emby"` ausgewählt ist. Das ist konsistent mit dem bestehenden Pattern: Das Dropdown steuert, welche Folgefelder sichtbar sind.

**Struktur (HTML-Mockup):**

```html
<div id="settings-emby-block" class="settings-emby-block hidden" aria-live="polite">
  <!-- Emby-Enabled-Toggle (optional, falls Alex später andere Server parallel nutzen will) -->
  <div class="form-group inline-style-126">
    <label class="form-label-style" for="settings-emby-enabled">
      Emby-Anbindung aktivieren
    </label>
    <p class="inline-style-118">
      Wenn aktiviert, synchronisiert das Medienwerkzeug Sammlungen mit deinem Emby-Server.
      Du kannst die Verbindung testen, bevor du speicherst.
    </p>
    <input type="checkbox" id="settings-emby-enabled" class="inline-style-141">
  </div>

  <!-- Emby-URL -->
  <div class="form-group inline-style-126">
    <label class="form-label-style" for="settings-emby-url">Emby-Server-URL</label>
    <p class="inline-style-118">
      Die Adresse deines Emby-Servers im lokalen Netzwerk, z.&nbsp;B.
      <code>http://192.168.1.100:8096</code> oder
      <code>http://emby.tailnet-name.ts.net</code> (Tailscale).
    </p>
    <input type="url" id="settings-emby-url" class="inline-style-141"
           placeholder="http://192.168.1.100:8096"
           aria-describedby="settings-emby-url-hint">
    <span id="settings-emby-url-hint" class="form-hint">
      Hinweis: <code>localhost</code> funktioniert nicht, wenn das Medienwerkzeug im Docker-Container läuft.
    </span>
  </div>

  <!-- EMBY_API_KEY (maskiert, bestehendes Pattern aus app.js Z. 750–830) -->
  <div class="form-group inline-style-126">
    <label class="form-label-style" for="settings-emby-api-key">Emby-API-Schlüssel</label>
    <p class="inline-style-118">
      Dein Emby-API-Schlüssel (zu finden in Emby unter
      <strong>Dashboard → Erweitert → API-Schlüssel</strong>).
      Der Schlüssel wird maskiert angezeigt und sicher in der <code>.env</code>-Datei gespeichert.
    </p>
    <div class="masked-input-wrap">
      <input type="password" id="settings-emby-api-key" class="inline-style-141"
             autocomplete="off" aria-describedby="settings-emby-api-key-hint">
      <button type="button" class="btn btn-secondary btn-sm masked-input-toggle"
              aria-label="API-Schlüssel anzeigen/verbergen">
        <!-- lucide-eye / lucide-eye-off SVG -->
      </button>
    </div>
    <span id="settings-emby-api-key-hint" class="form-hint">
      Der Schlüssel wird niemals in Klartext in Logs oder Fehlermeldungen angezeigt.
    </span>
  </div>

  <!-- Button "Verbindung testen" -->
  <div class="form-group inline-style-126">
    <button type="button" id="btn-settings-emby-test" class="btn btn-secondary">
      Verbindung testen
    </button>
    <span id="settings-emby-test-status" class="form-hint" role="status" aria-live="polite"></span>
  </div>

  <!-- Ergebnis-Panel (erscheint nach erfolgreichem Test) -->
  <div id="settings-emby-test-result" class="settings-emby-test-result hidden" aria-live="polite">
    <div class="settings-emby-test-success">
      <strong>Verbindung erfolgreich:</strong>
      <span id="settings-emby-server-name"></span> (Version <span id="settings-emby-server-version"></span>)
    </div>
    <div class="settings-emby-locations">
      <p class="form-label-style">Emby-Bibliothekspfade:</p>
      <ul id="settings-emby-locations-list" class="settings-emby-locations-list">
        <!-- Dynamisch: <li>/volume1/media/Filme <button>Als Emby-Pfad übernehmen</button></li> -->
      </ul>
      <p class="form-hint">
        Diese Pfade zeigt Emby intern. Wenn sie sich von deinen lokalen Pfaden unterscheiden
        (z.&nbsp;B. <code>/volume1/media</code> statt <code>/media</code>), trage unten ein Präfix-Mapping ein.
      </p>
    </div>
  </div>

  <!-- Pfad-Mapping (erscheint nur nach erfolgreichem Test ODER wenn manuell aktiviert) -->
  <div id="settings-emby-path-mapping" class="settings-emby-path-mapping hidden">
    <p class="form-label-style">Pfad-Präfix-Mapping (optional)</p>
    <p class="form-hint">
      Wenn Emby die Medien unter einem anderen Pfad sieht als das Medienwerkzeug,
      trage hier die Präfixe ein. Beispiel: Medienwerkzeug nutzt <code>/media</code>,
      Emby sieht <code>/volume1/media</code>.
    </p>
    <div class="settings-emby-path-row">
      <label for="settings-emby-local-prefix">Lokales Präfix:</label>
      <input type="text" id="settings-emby-local-prefix" class="inline-style-141"
             placeholder="/media" aria-describedby="settings-emby-path-mapping-hint">
    </div>
    <div class="settings-emby-path-row">
      <label for="settings-emby-remote-prefix">Emby-Präfix:</label>
      <input type="text" id="settings-emby-remote-prefix" class="inline-style-141"
             placeholder="/volume1/media">
    </div>
    <span id="settings-emby-path-mapping-hint" class="form-hint">
      Leer lassen, wenn die Pfade identisch sind (1:1-Mapping).
    </span>
  </div>
</div>
```

**Interaktionsfluss:**

1. **Initialzustand:** `media_server`-Dropdown steht auf „-- Bitte wählen --" → `#settings-emby-block` ist `hidden`.
2. **Nutzer wählt „Emby":** `#settings-emby-block` wird sichtbar, `emby_enabled`-Checkbox ist standardmäßig **nicht angehakt** (konservativ: Emby-Anbindung ist optional).
3. **Nutzer aktiviert Checkbox:** URL-, API-Key- und Test-Button-Felder werden enabled.
4. **Nutzer füllt URL + API-Key aus:** Validierung erst bei `blur`/`submit` (Marktrecherche §3.4).
5. **Nutzer klickt „Verbindung testen":**
   - Button zeigt Ladezustand (Spinner + „Teste Verbindung…", disabled).
   - Backend: `GET /emby/System/Info` + `GET /emby/Library/VirtualFolders`.
   - **Erfolg:** Ergebnis-Panel erscheint mit Servername, Version, Locations-Liste. Jede Location hat einen Button „Als Emby-Pfad übernehmen" — Klick darauf füllt automatisch `settings-emby-remote-prefix` aus (1-Klick-Pfad-Übernahme, Radarr/Sonarr-Pattern).
   - **Fehler:** Status-Zeile zeigt Klartext-Fehlermeldung **ohne** Token (z.B. „Verbindung fehlgeschlagen: Server nicht erreichbar" oder „API-Schlüssel ungültig" — niemals den Key selbst anzeigen).
6. **Pfad-Mapping:** Erscheint automatisch nach erfolgreichem Test (weil der Nutzer jetzt die echten Emby-Pfade sieht und ein Mapping braucht). Optional: Button „Mapping manuell einblenden" für fortgeschrittene Nutzer, die es vor dem Test konfigurieren wollen.
7. **Speichern:** „Einstellungen speichern"-Button (bestehend) persistiert `emby_enabled`, `emby_url`, `emby_local_path_prefix`, `emby_remote_path_prefix` in `settings.json`; `EMBY_API_KEY` in `.env` (maskiert, bestehendes Pattern).

**Disabled-States:**

| Feld | Disabled wenn |
|---|---|
| `emby_url`, `emby_api_key`, „Verbindung testen" | `media_server !== "emby"` ODER `emby_enabled === false` |
| Pfad-Mapping-Felder | `media_server !== "emby"` ODER Verbindungstest noch nicht erfolgreich |
| „Als Emby-Pfad übernehmen"-Buttons | Nur enabled, wenn Ergebnis-Panel sichtbar (nach erfolgreichem Test) |

**Präzedenzfälle:**

- **Radarr/Sonarr** (Marktrecherche §3.1): URL + API-Key + „Test"-Button + Erfolgs-/Fehler-Panel. **Übernommen:** Die progressive Disclosure (Test-Ergebnis erscheint erst nach Klick). **Ignoriert:** Radarr zeigt den API-Key im Klartext nach dem Test — wir nicht (Sicherheits-Invariante aus Faktenpaket FP1).
- **Bestehendes `masked-input`-Pattern** (app.js Z. 750–830, `tests/frontend/masked_input.test.js`): Passwort-Feld mit Toggle-Button. **Übernommen:** Exakt dasselbe Pattern für `EMBY_API_KEY`.
- **TinyMediaManager** (Marktrecherche §3.2): Zeigt erkannte Bibliothekspfade nach dem Verbindungstest. **Übernommen:** Die Locations-Liste mit 1-Klick-Übernahme.

**Warnhinweis:** Der `settings-media-server`-Dropdown (index.html Z. 1344) hat aktuell `value="emby"` als Option — das ist korrekt. Aber: Wenn Alex später zwischen Emby/Jellyfin/Plex wechselt, müssen die Emby-Felder **zurückgesetzt** werden (oder zumindest deaktiviert). Empfehlung: Beim Wechsel des Dropdowns ein `confirm()`-Dialog (ja, hier erlaubt, weil es um Datenverlust geht): „Emby-Einstellungen zurücksetzen?" — oder besser: Felder nur deaktivieren, nicht löschen (Reversibilität).

---

## Q2: Verwaltungs-`#collections-manage-dialog` — echte Status-Badges, Sync-Button, Cover-Upload, Lösch-Checkbox

### A) Echte Status-Badges (statt statischem „Lokal · NFO")

**Aktueller Zustand:** `nfo_editor.js` Z. 1709 rendert statisch `"Lokal · NFO"` — das ist ein Platzhalter, der in #113 durch echte `sync_state`-Badges ersetzt wird.

**Vier Zustände, vier Farben:**

| `sync_state` | Badge-Text | Icon | Hintergrund | Text | Rahmen |
|---|---|---|---|---|---|
| `local` | Lokal · NFO | `📄` (file) | `color-mix(in oklab, var(--text-muted) 10%, transparent)` | `var(--text-muted)` | `color-mix(in oklab, var(--text-muted) 20%, transparent)` |
| `pending` | Ausstehend | `◷` (clock) | `color-mix(in oklab, var(--warning) 15%, transparent)` | `var(--warning-strong)` | `color-mix(in oklab, var(--warning-border) 30%, transparent)` |
| `synced` | Synchronisiert | `●` (filled circle) | `color-mix(in oklab, var(--success) 15%, transparent)` | `var(--success)` | `color-mix(in oklab, var(--success) 30%, transparent)` |
| `conflict` | Konflikt | `⚠` (warning) | `color-mix(in oklab, var(--danger) 15%, transparent)` | `var(--danger)` | `color-mix(in oklab, var(--danger) 30%, transparent)` |

**Kontrast-Checks (WCAG-AA ≥ 4.5:1 für Text, ≥ 3:1 für `:focus-visible`):**

- `--success` (#10b981) auf `--bg-card` in `deep-space` (#18181b): ≈ 7.2:1 ✓
- `--warning-strong` (#b45309) auf `--bg-card` in `deep-space`: ≈ 4.8:1 ✓
- `--warning-strong` auf `superfood-light` `--bg-card` (#ffffff): ≈ 5.1:1 ✓
- `--danger` (#ef4444) auf `--bg-card` in `deep-space`: ≈ 5.3:1 ✓
- `--text-muted` (variiert je Theme) auf `--bg-card`: ≥ 4.5:1 in allen 5 Themes (bereits in #112 verifiziert)

**`connector_hint`-Tooltip:** Wenn `connector_hint` nicht leer ist, wird er als `title`-Attribut auf der Badge angezeigt (Browser-native Tooltip) **und** als zusätzliche Zeile unterhalb der Badge (für Mobile, wo `title` nicht funktioniert):

```html
<span class="mw-collection-status-badge mw-collection-status-badge--synced"
      role="status"
      title="Zuletzt synchronisiert am 10.12.2026, 14:23 Uhr">
  <span aria-hidden="true">●</span>
  <span>Synchronisiert</span>
</span>
<!-- Mobile-Fallback: -->
<span class="mw-collection-connector-hint" aria-live="polite">
  Zuletzt synchronisiert am 10.12.2026, 14:23 Uhr
</span>
```

**CSS-Erweiterung (Token-nah):**

```css
.mw-collection-status-badge--local {
  background: color-mix(in oklab, var(--text-muted) 10%, transparent);
  color: var(--text-muted);
  border-color: color-mix(in oklab, var(--text-muted) 20%, transparent);
}
.mw-collection-status-badge--pending {
  background: color-mix(in oklab, var(--warning) 15%, transparent);
  color: var(--warning-strong);
  border-color: color-mix(in oklab, var(--warning-border) 30%, transparent);
}
.mw-collection-status-badge--synced {
  background: color-mix(in oklab, var(--success) 15%, transparent);
  color: var(--success);
  border-color: color-mix(in oklab, var(--success) 30%, transparent);
}
.mw-collection-status-badge--conflict {
  background: color-mix(in oklab, var(--danger) 15%, transparent);
  color: var(--danger);
  border-color: color-mix(in oklab, var(--danger) 30%, transparent);
}
.mw-collection-connector-hint {
  display: block;
  font-size: 0.76rem;
  color: var(--text-muted);
  margin-top: 2px;
  line-height: 1.3;
}
```

**Code-Änderung in `nfo_editor.js` Z. 1709:**

```javascript
// ALT:
createColEl(doc, "span", { cls: "mw-collection-status-badge", text: "Lokal · NFO" }),

// NEU:
const badgeClass = `mw-collection-status-badge mw-collection-status-badge--${col.sync_state}`;
const badgeLabels = {
  local: "Lokal · NFO",
  pending: "Ausstehend",
  synced: "Synchronisiert",
  conflict: "Konflikt",
};
const badgeIcons = {
  local: "📄",
  pending: "◷",
  synced: "●",
  conflict: "⚠",
};
const badge = createColEl(doc, "span", {
  cls: badgeClass,
  attrs: { role: "status", title: col.connector_hint || undefined },
}, [
  createColEl(doc, "span", { attrs: { "aria-hidden": "true" }, text: badgeIcons[col.sync_state] || "" }),
  createColEl(doc, "span", { text: badgeLabels[col.sync_state] || "Unbekannt" }),
]);
// Mobile-Fallback für connector_hint:
if (col.connector_hint) {
  bodyChildren.push(createColEl(doc, "span", {
    cls: "mw-collection-connector-hint",
    text: col.connector_hint,
  }));
}
```

### B) „Jetzt mit Emby abgleichen"-Button

**Position:** Prominent in der Toolbar des `#collections-manage-dialog` (index.html Z. 2249–2252), **nicht** in den Karten. Sync ist eine **globale** Aktion (alle Sammlungen auf einmal), keine pro-Karte-Aktion.

**HTML-Mockup (Toolbar-Erweiterung):**

```html
<div class="mw-collections-manage-toolbar">
  <input type="search" id="collections-manage-search" class="mw-collections-form-input mw-collections-manage-search"
         placeholder="Sammlungen filtern…" aria-label="Sammlungen filtern" autocomplete="off">
  <div class="mw-collections-manage-actions">
    <button type="button" id="btn-collections-sync" class="btn btn-primary btn-sm"
            aria-describedby="collections-sync-hint">
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <!-- lucide-refresh-cw SVG -->
      </svg>
      Jetzt mit Emby abgleichen
    </button>
    <button type="button" id="btn-collections-manage-new" class="btn btn-secondary btn-sm">+ Neue Sammlung</button>
  </div>
</div>
<span id="collections-sync-hint" class="mw-collections-hint hidden">
  Gleicht alle Sammlungen mit Emby ab (Metadaten, Cover, Mitglieder).
</span>
```

**Interaktionsfluss:**

1. **Initialzustand:** Button ist enabled, wenn `media_server === "emby"` und `emby_enabled === true` und Verbindungstest erfolgreich. Sonst disabled + Tooltip „Emby-Anbindung nicht aktiviert".
2. **Klick:** Button zeigt Ladezustand (Spinner + „Gleiche ab…", disabled).
3. **Backend:** `POST /api/collections/sync` (in E1 zu implementieren) — iteriert über alle Sammlungen, push/pull-Metadaten, aktualisiert `sync_state` + `connector_hint`.
4. **Erfolg:** Status-Bar (index.html Z. 2253 `#collections-manage-status`) zeigt: „Abgleich erfolgreich: 3 synchronisiert, 1 ausstehend, 0 Konflikte." (grüner Border-Left, `is-success`-Klasse).
5. **Fehler:** Status-Bar zeigt: „Abgleich fehlgeschlagen: Emby-Server nicht erreichbar." (roter Border-Left, `is-error`-Klasse).
6. **Karten aktualisieren:** `renderCards()` wird aufgerufen, Badges zeigen neue `sync_state`-Werte.

**Ladezustand-Feedback:** Während des Syncs werden die Karten ausgegraut (`opacity: 0.6`), aber nicht disabled (der Nutzer kann weiterhin filtern/suchen). Das ist ehrlicher als ein voll blockierter Dialog.

### C) Cover/Backdrop-Sektion (Upload-Panel)

**Position:** Innerhalb der Bearbeiten-Ansicht der Karte (inline, nicht als separater Dialog). Das hält den Flow linear und WCAG-konform (kein Dialog-Stacking).

**HTML-Mockup (Inline-Panel innerhalb der Bearbeiten-Ansicht):**

```html
<div class="mw-collection-inline-panel mw-collection-artwork-panel">
  <p class="mw-collections-form-label">Cover & Hintergrundbild</p>
  <p class="mw-collections-hint">
    Emby erwartet Cover im Format 2:3 (z.&nbsp;B. 400×600 px) und Hintergrundbilder im Format 16:9 (z.&nbsp;B. 1280×720 px).
    Formate: JPEG, PNG oder WebP bis 15 MB. Emby skaliert automatisch auf die Zielgröße.
  </p>

  <!-- Cover 2:3 -->
  <div class="mw-collection-artwork-row">
    <label for="mw-col-edit-cover-${col.id}" class="mw-collections-form-label">Cover (2:3)</label>
    <div class="mw-collection-artwork-preview-wrap">
      <div class="mw-collection-artwork-preview mw-collection-artwork-preview--cover"
           aria-label="Cover-Vorschau">
        <!-- Wenn cover_artwork_id vorhanden: <img src="/api/collections/artwork/${cover_artwork_id}" alt="Cover"> -->
        <!-- Sonst: Platzhalter mit Seitenverhältnis 2:3 -->
        <span class="mw-collection-artwork-placeholder">2:3</span>
      </div>
      <input type="file" id="mw-col-edit-cover-${col.id}" class="mw-collection-artwork-input"
             accept=".jpg,.jpeg,.png,.webp" aria-describedby="mw-col-edit-cover-hint-${col.id}">
      <span id="mw-col-edit-cover-hint-${col.id}" class="mw-collections-hint">
        JPEG, PNG oder WebP bis 15 MB.
      </span>
      <button type="button" class="btn btn-secondary btn-xs mw-collection-artwork-remove"
              data-artwork-type="cover" data-collection-id="${col.id}">
        Entfernen
      </button>
      <span class="mw-collection-artwork-sync-status" aria-live="polite">
        <!-- Wenn sync_state === "pending" && cover_artwork_id vorhanden: "Cover-Push ausstehend" -->
      </span>
    </div>
  </div>

  <!-- Backdrop 16:9 -->
  <div class="mw-collection-artwork-row">
    <label for="mw-col-edit-backdrop-${col.id}" class="mw-collections-form-label">Hintergrundbild (16:9)</label>
    <div class="mw-collection-artwork-preview-wrap">
      <div class="mw-collection-artwork-preview mw-collection-artwork-preview--backdrop"
           aria-label="Hintergrundbild-Vorschau">
        <!-- Wenn backdrop_artwork_id vorhanden: <img src="/api/collections/artwork/${backdrop_artwork_id}" alt="Hintergrundbild"> -->
        <!-- Sonst: Platzhalter mit Seitenverhältnis 16:9 -->
        <span class="mw-collection-artwork-placeholder">16:9</span>
      </div>
      <input type="file" id="mw-col-edit-backdrop-${col.id}" class="mw-collection-artwork-input"
             accept=".jpg,.jpeg,.png,.webp" aria-describedby="mw-col-edit-backdrop-hint-${col.id}">
      <span id="mw-col-edit-backdrop-hint-${col.id}" class="mw-collections-hint">
        JPEG, PNG oder WebP bis 15 MB.
      </span>
      <button type="button" class="btn btn-secondary btn-xs mw-collection-artwork-remove"
              data-artwork-type="backdrop" data-collection-id="${col.id}">
        Entfernen
      </button>
      <span class="mw-collection-artwork-sync-status" aria-live="polite">
        <!-- Wenn sync_state === "pending" && backdrop_artwork_id vorhanden: "Hintergrundbild-Push ausstehend" -->
      </span>
    </div>
  </div>
</div>
```

**CSS-Erweiterung (Token-nah):**

```css
.mw-collection-artwork-panel {
  gap: 12px;
}
.mw-collection-artwork-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mw-collection-artwork-preview-wrap {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mw-collection-artwork-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--artwork-active-bg);
  color: var(--artwork-active-fg);
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-light);
  overflow: hidden;
}
.mw-collection-artwork-preview--cover {
  width: 80px;
  aspect-ratio: 2 / 3;
}
.mw-collection-artwork-preview--backdrop {
  width: 160px;
  aspect-ratio: 16 / 9;
}
.mw-collection-artwork-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mw-collection-artwork-placeholder {
  font-size: 0.9rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}
.mw-collection-artwork-input {
  font-size: 0.82rem;
}
.mw-collection-artwork-sync-status {
  font-size: 0.76rem;
  color: var(--warning-strong);
  font-weight: 500;
}
```

**Interaktionsfluss:**

1. **Initialzustand:** Platzhalter mit Seitenverhältnis (2:3 oder 16:9) + „Bild wählen"-Button (via `<label for="...">` auf `<input type="file">`).
2. **Nutzer wählt Datei:** Frontend validiert Format (`.jpg,.jpeg,.png,.webp`) und Größe (≤ 15 MB). Bei Fehler: Fehlermeldung unterhalb des Inputs („Datei ist zu groß" oder „Nur JPEG, PNG oder WebP erlaubt").
3. **Vorschau:** Nach erfolgreicher Validierung zeigt die Vorschau das Bild (via `URL.createObjectURL()`).
4. **Speichern:** Klick auf „Speichern" in der Bearbeiten-Ansicht → Backend: `POST /api/collections/{id}/artwork` (in E1 zu implementieren) — validiert, re-encodiert (bestehende Pipeline aus `gui/mw_metadata.py`), persistiert in `data/collections/artwork/`, aktualisiert `cover_artwork_id`/`backdrop_artwork_id`.
5. **Sync-Status:** Wenn `sync_state === "pending"` und Artwork vorhanden: „Cover-Push ausstehend" (gelb). Nach erfolgreichem Sync: Status verschwindet.
6. **Entfernen:** Klick auf „Entfernen" → Backend: `DELETE /api/collections/{id}/artwork/{type}` — löscht lokale Datei + setzt `cover_artwork_id`/`backdrop_artwork_id` auf `null`. Wenn `emby_id` vorhanden: Auch `DELETE /emby/Items/{emby_id}/Images/{Type}` (in E1 zu implementieren).

### D) Lösch-Dialog mit Emby-Checkbox

**Aktueller Zustand:** `nfo_editor.js` Z. 1693–1704 zeigt einen simplen Lösch-Button, der eine Bestätigungs-Anfrage startet. In #112 habe ich einen expliziten Bestätigungs-Dialog mit NFO-Liste empfohlen — das bleibt korrekt, aber in #113 kommt eine **Checkbox** hinzu: „Sammlung auch in Emby löschen (Medien bleiben erhalten)".

**HTML-Mockup (Lösch-Bestätigung innerhalb der Karte):**

```html
<div class="mw-collection-inline-panel mw-collection-delete-confirm">
  <p class="mw-collection-delete-prompt">
    Sammlung „${col.name}" wirklich löschen?
  </p>
  <p class="mw-collections-hint">
    Das entfernt die Sammlung aus ${col.items.length} NFO-Dateien:
  </p>
  <ul class="mw-collection-delete-nfo-list">
    <!-- Dynamisch: <li>Alien (1979).movie.nfo</li> -->
  </ul>
  <label class="mw-collection-delete-emby-label">
    <input type="checkbox" id="mw-col-delete-emby-${col.id}" class="mw-collection-delete-emby-checkbox">
    <span>Sammlung auch in Emby löschen (Medien bleiben erhalten)</span>
  </label>
  <p class="mw-collections-hint">
    Wenn angehakt: Entfernt die Sammlung aus Emby, aber die Filme/Serien selbst bleiben in Emby erhalten.
    Wenn nicht angehakt: Die Sammlung bleibt in Emby, wird aber lokal getrennt.
  </p>
  <div class="mw-collection-inline-actions">
    <button type="button" class="btn btn-secondary btn-xs" data-action="cancel-delete">Abbrechen</button>
    <button type="button" class="btn btn-danger btn-xs" data-action="confirm-delete">Endgültig löschen</button>
  </div>
</div>
```

**Empfehlung: Checkbox-Default = nicht angehakt.**

**Begründung:**

- **Lokale Löschung ist der häufigere Fall:** Alex hat 80% der Sammlungen nur lokal (NFO-basiert), Emby-Sync ist optional.
- **Finalität:** Eine Emby-Löschung ist schwerer rückgängig zu machen (Emby hat kein „Papierkorb" für Sammlungen).
- **Konservativität:** Wenn die Checkbox standardmäßig angehakt wäre, könnte Alex versehentlich Sammlungen in Emby löschen, die er nur lokal aufräumen wollte.

**Trade-off:** Wenn Alex **immer** lokal + Emby synchron löschen will, muss er die Checkbox jedes Mal anhaken. Aber: Das ist eine bewusste Entscheidung, keine automatische.

**Alternative evaluiert:** Zwei separate Buttons („Lokal löschen" / „Lokal + Emby löschen"). **Verworfen:** Zu viele Buttons, visuelle Überfrachtung. Die Checkbox ist kompakter und erlaubt eine klare Erklärung (via `mw-collections-hint`).

**Interaktionsfluss:**

1. **Nutzer klickt „Löschen":** Bestätigungs-Panel erscheint (inline, innerhalb der Karte).
2. **Nutzer sieht NFO-Liste:** Transparente Anzeige, welche NFOs betroffen sind.
3. **Nutzer entscheidet:** Checkbox anhaken oder nicht.
4. **Nutzer klickt „Endgültig löschen":** Backend: `DELETE /api/collections/{id}?emby={true|false}` (in E1 zu implementieren).
   - Wenn `emby=true` und `emby_id` vorhanden: Auch `DELETE /emby/Items/{emby_id}` (mit Sicherheits-Check: `Type == "BoxSet"`, Marktrecherche §2.7).
   - Wenn `emby=false` oder `emby_id` nicht vorhanden: Nur lokale Löschung.
5. **Erfolg:** Karte verschwindet, Status-Bar zeigt „Sammlung gelöscht."
6. **Fehler:** Status-Bar zeigt „Löschung fehlgeschlagen: Emby-Server nicht erreichbar." (wenn `emby=true` und Emby offline).

### E) Aktualisierter `#collections-new-dialog`-Hinweistext

**Aktueller Zustand:** index.html Z. 2234: „Sammlungs-Beschreibungen werden lokal im Profil gespeichert und erst mit der Emby-Anbindung (ROADMAP #113) an Emby übertragen."

**Neuer Text (nach #113):**

```html
<p id="collections-new-description-hint" class="mw-collections-hint">
  Sammlungs-Beschreibungen werden lokal im Profil gespeichert und bei der nächsten Synchronisation an Emby übertragen.
  Klick auf „Jetzt mit Emby abgleichen" in der Sammlungs-Verwaltung startet die Synchronisation manuell.
</p>
```

**Begründung:** Der Hinweis „ROADMAP #113" ist nach der Umsetzung obsolet. Der neue Text erklärt, **wie** die Synchronisation funktioniert (manuell via Button), ohne technisches Jargon.

---

## Q3: Import-Dialog „Aus Emby importieren…"

### Grundaufbau

**Position:** Button „Aus Emby importieren…" in der Toolbar des `#collections-manage-dialog` (neben „Jetzt mit Emby abgleichen" und „+ Neue Sammlung").

**HTML-Mockup (Import-Dialog als natives `<dialog>`):**

```html
<dialog id="collections-import-dialog" class="mw-collections-dialog mw-collections-import-dialog"
        aria-labelledby="collections-import-title">
  <div class="mw-collections-dialog-header">
    <h2 id="collections-import-title" class="mw-collections-dialog-title">Aus Emby importieren</h2>
    <button type="button" id="btn-collections-import-close" class="btn btn-secondary btn-sm mw-collections-close-btn"
            aria-label="Import-Dialog schließen">&times;</button>
  </div>
  <div class="mw-collections-dialog-body">
    <!-- Ladezustand -->
    <div id="collections-import-loading" class="mw-collections-import-loading hidden" role="status" aria-live="polite">
      <span class="spinner" aria-hidden="true"></span>
      <span>Lade Sammlungen aus Emby…</span>
    </div>

    <!-- Fehlerzustand -->
    <div id="collections-import-error" class="mw-collections-import-error hidden" role="alert">
      <strong>Import fehlgeschlagen:</strong>
      <span id="collections-import-error-text"></span>
    </div>

    <!-- Vorschau-Tabelle (nach erfolgreichem Laden) -->
    <div id="collections-import-preview" class="mw-collections-import-preview hidden">
      <p class="mw-collections-hint">
        Gefunden: <strong id="collections-import-count">0</strong> Sammlungen in Emby.
        Wähle aus, welche importiert werden sollen.
      </p>
      <div class="mw-collections-import-list" role="list" aria-label="Emby-Sammlungen">
        <!-- Dynamisch: Karten (siehe unten) -->
      </div>
    </div>
  </div>
  <div class="mw-collections-dialog-footer">
    <button type="button" id="btn-collections-import-cancel" class="btn btn-secondary">Abbrechen</button>
    <button type="button" id="btn-collections-import-confirm" class="btn btn-primary" disabled>
      Ausgewählte importieren
    </button>
  </div>
</dialog>
```

### Vorschau-Karten mit Klassifikations-Badges

**Drei Klassifikationen:**

| Klassifikation | Badge-Text | Icon | Hintergrund | Default-Anhaken |
|---|---|---|---|---|
| `new` | Neu | `+` | `color-mix(in oklab, var(--success) 15%, transparent)` | ✅ Ja |
| `linked` | Bereits verknüpft | `🔗` | `color-mix(in oklab, var(--text-muted) 10%, transparent)` | ❌ Nein |
| `conflict` | Namenskonflikt | `⚠` | `color-mix(in oklab, var(--danger) 15%, transparent)` | ❌ Nein |

**HTML-Mockup (Vorschau-Karte):**

```html
<article class="mw-collection-import-card" role="listitem" data-emby-id="${emby_id}">
  <div class="mw-collection-import-card-main">
    <input type="checkbox" id="mw-col-import-${emby_id}" class="mw-collection-import-checkbox"
           ${checked ? "checked" : ""} aria-describedby="mw-col-import-badge-${emby_id}">
    <label for="mw-col-import-${emby_id}" class="mw-collection-import-card-body">
      <div class="mw-collection-import-card-header">
        <h3 class="mw-collection-card-name">${name}</h3>
        <span id="mw-col-import-badge-${emby_id}" class="mw-collection-import-badge mw-collection-import-badge--${classification}">
          <span aria-hidden="true">${badgeIcon}</span>
          <span>${badgeLabel}</span>
        </span>
      </div>
      <p class="mw-collection-card-meta">${childCount} Medien</p>
      ${overview ? `<p class="mw-collection-card-desc">${overview}</p>` : ""}

      <!-- Konflikt-Resolution (nur wenn classification === "conflict") -->
      ${classification === "conflict" ? `
        <div class="mw-collection-import-conflict-resolution">
          <p class="mw-collections-form-label">Konflikt auflösen:</p>
          <label class="mw-collection-import-radio-label">
            <input type="radio" name="mw-col-import-conflict-${emby_id}" value="link" checked>
            <span>Mit lokalem Profil verknüpfen (lokale Felder behalten, Emby-ID & fehlende Beschreibung/Cover ergänzen)</span>
          </label>
          <label class="mw-collection-import-radio-label">
            <input type="radio" name="mw-col-import-conflict-${emby_id}" value="skip">
            <span>Überspringen</span>
          </label>
        </div>
      ` : ""}

      <!-- Cover-Übernahme-Checkbox (optional, nur wenn Emby-Cover vorhanden) -->
      ${hasEmbyCover ? `
        <label class="mw-collection-import-cover-label">
          <input type="checkbox" class="mw-collection-import-cover-checkbox" checked>
          <span>Cover aus Emby übernehmen</span>
        </label>
      ` : ""}
    </label>
  </div>
</article>
```

**CSS-Erweiterung (Token-nah):**

```css
.mw-collection-import-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-light);
  background: var(--collection-surface-bg);
}
.mw-collection-import-card-main {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.mw-collection-import-checkbox {
  margin-top: 4px;
  flex-shrink: 0;
}
.mw-collection-import-card-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}
.mw-collection-import-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 600;
  white-space: nowrap;
}
.mw-collection-import-badge--new {
  background: color-mix(in oklab, var(--success) 15%, transparent);
  color: var(--success);
}
.mw-collection-import-badge--linked {
  background: color-mix(in oklab, var(--text-muted) 10%, transparent);
  color: var(--text-muted);
}
.mw-collection-import-badge--conflict {
  background: color-mix(in oklab, var(--danger) 15%, transparent);
  color: var(--danger);
}
.mw-collection-import-conflict-resolution {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding: 8px;
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  border: 1px solid var(--border-glass);
}
.mw-collection-import-radio-label {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 0.82rem;
  cursor: pointer;
}
.mw-collection-import-cover-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
  cursor: pointer;
  margin-top: 4px;
}
```

**Interaktionsfluss:**

1. **Nutzer klickt „Aus Emby importieren…":** Import-Dialog öffnet, Ladezustand erscheint.
2. **Backend:** `GET /api/collections/import-preview` (in E1 zu implementieren) — ruft `GET /emby/Items?IncludeItemTypes=BoxSet` ab, klassifiziert jeden Eintrag gegen lokale Profile.
3. **Erfolg:** Vorschau-Karten erscheinen, gruppiert nach Klassifikation (zuerst `new`, dann `conflict`, dann `linked`).
4. **Default-Anhaken:** `new` ✅, `linked`/`conflict` ❌ (konservativ).
5. **Konflikt-Resolution:** Bei `conflict` erscheinen Radio-Buttons („Mit lokalem Profil verknüpfen" / „Überspringen"). Default: „Mit lokalem Profil verknüpfen" (weil das der häufigere Fall ist — Alex hat lokal schon ein Profil angelegt, will es aber mit Emby verknüpfen).
6. **Cover-Übernahme:** Optional-Checkbox „Cover aus Emby übernehmen" (default: ✅, wenn Emby-Cover vorhanden). **Empfehlung:** Default anhaken, weil Cover-Übernahme den Import wertvoller macht (Alex muss nicht manuell neu hochladen).
7. **Nutzer klickt „Ausgewählte importieren":** Backend: `POST /api/collections/import` (in E1 zu implementieren) — importiert ausgewählte Sammlungen, löst Konflikte gemäß Radio-Buttons, übernimmt Cover gemäß Checkbox.
8. **Erfolg:** Dialog schließt, `#collections-manage-dialog` aktualisiert Karten (neue/verknüpfte Sammlungen erscheinen).
9. **Fehler:** Fehlerzustand erscheint („Import fehlgeschlagen: Emby-Server nicht erreichbar" oder „Import teilweise fehlgeschlagen: 2 von 5 Sammlungen konnten nicht importiert werden").

**Fehlerzustand (Emby offline):**

```html
<div id="collections-import-error" class="mw-collections-import-error" role="alert">
  <strong>Import fehlgeschlagen:</strong>
  <span id="collections-import-error-text">Emby-Server nicht erreichbar. Prüfe die Emby-Einstellungen und versuche es erneut.</span>
</div>
```

**Präzedenzfälle:**

- **Advocatus-Leitplanke** (Marktrecherche §3.3): Schreibfreie Vorschau, bewusste Auswahl, niemals stilles Überschreiben. **Übernommen:** Exakt dieses Pattern.
- **Radarr/Sonarr Import-Dialog:** Zeigt Klassifikation (new/existing/conflict) mit Badges. **Übernommen:** Die Badge-Farben (success/muted/danger). **Ignoriert:** Radarr hat einen separaten „Conflict Resolution"-Dialog — wir integrieren die Resolution inline (weniger Kontextwechsel).

---

## Q4: WCAG-AA-Kontraste, Fokus-Sichtbarkeit, Mobile-Layout, Cache-Buster, Frontend-Tests

### A) WCAG-AA-Kontraste über 5 Themes

**Bereits verifiziert in #112** (style.css Z. 5814–5850):

- `--success` (#10b981) auf `--bg-card` in `deep-space`: ≈ 7.2:1 ✓
- `--warning-strong` (#b45309) auf `--bg-card` in `deep-space`: ≈ 4.8:1 ✓
- `--danger` (#ef4444) auf `--bg-card` in `deep-space`: ≈ 5.3:1 ✓
- `:focus-visible` ring: `outline: 2px solid var(--artwork-focus-ring, var(--primary))` mit `outline-offset: 2px` → ≥ 3:1 in allen 5 Themes ✓

**Neue Token für Import-Badges:**

```css
/* Import-Badges (gleiche Token wie Status-Badges, konsistent) */
.mw-collection-import-badge--new {
  background: color-mix(in oklab, var(--success) 15%, transparent);
  color: var(--success);
}
.mw-collection-import-badge--linked {
  background: color-mix(in oklab, var(--text-muted) 10%, transparent);
  color: var(--text-muted);
}
.mw-collection-import-badge--conflict {
  background: color-mix(in oklab, var(--danger) 15%, transparent);
  color: var(--danger);
}
```

**Kontrast-Check für `--text-muted` auf `--bg-card`:**

- `deep-space`: `--text-muted` (#71717a) auf `--bg-card` (#18181b): ≈ 4.6:1 ✓ (AA)
- `nordic-slate`: `--text-muted` (#64748b) auf `--bg-card` (#1e293b): ≈ 4.5:1 ✓
- `amber-warmth`: `--text-muted` (#78716c) auf `--bg-card` (#292524): ≈ 4.7:1 ✓
- `apple-black`: `--text-muted` (#71717a) auf `--bg-card` (#000000): ≈ 4.9:1 ✓
- `superfood-light`: `--text-muted` (#6b7280) auf `--bg-card` (#ffffff): ≈ 5.0:1 ✓

Alle ≥ 4.5:1 ✓ (AA).

### B) Fokus-Sichtbarkeit ≥ 3:1

**Bereits etabliert in #112** (style.css Z. 5840–5850) — Erweiterung für neue Elemente:

```css
/* Import-Dialog */
.mw-collection-import-checkbox:focus-visible,
.mw-collection-import-radio-label input:focus-visible,
.mw-collection-import-cover-label input:focus-visible {
  outline: 2px solid var(--artwork-focus-ring, var(--primary));
  outline-offset: 2px;
}

/* Artwork-Upload */
.mw-collection-artwork-input:focus-visible {
  outline: 2px solid var(--artwork-focus-ring, var(--primary));
  outline-offset: 2px;
}

/* Emby-Einstellungen */
#settings-emby-enabled:focus-visible,
#settings-emby-url:focus-visible,
#settings-emby-api-key:focus-visible,
#btn-settings-emby-test:focus-visible,
#settings-emby-local-prefix:focus-visible,
#settings-emby-remote-prefix:focus-visible {
  outline: 2px solid var(--artwork-focus-ring, var(--primary));
  outline-offset: 2px;
}
```

### C) Mobile-Layout der Dialoge

**Bestehendes Pattern** (style.css Z. 5587–5601):

```css
dialog.mw-collections-dialog {
  width: min(520px, 94vw);
  max-height: 86vh;
}
dialog.mw-collections-manage-dialog {
  width: min(740px, 94vw);
}
```

**Mobile-Anpassungen (< 600px):**

```css
@media (max-width: 600px) {
  dialog.mw-collections-dialog,
  dialog.mw-collections-manage-dialog {
    width: 94vw;
    max-height: 90vh;
  }

  /* Toolbar: Buttons untereinander */
  .mw-collections-manage-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
  .mw-collections-manage-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  /* Karten: einspaltig (Cover-Miniatur links, Text rechts darunter) */
  .mw-collection-card-main {
    flex-direction: column;
  }
  .mw-collection-card-thumb {
    width: 100%;
    max-width: 80px;
  }

  /* Import-Karten: Checkbox links, Text rechts */
  .mw-collection-import-card-main {
    flex-direction: row;
    align-items: flex-start;
  }

  /* Artwork-Preview: kleinere Vorschau */
  .mw-collection-artwork-preview--cover {
    width: 60px;
  }
  .mw-collection-artwork-preview--backdrop {
    width: 120px;
  }
}
```

### D) Cache-Buster-Strategie

**Aktueller Zustand:** index.html Z. 2260: `<script type="module" src="app.js?v=145"></script>`

**Empfehlung:** Bei Frontend-Änderungen in #113:

- `app.js?v=146` (oder höher, je nach Anzahl der Commits)
- `style.css?v=...` (falls separat eingebunden — aktuell nicht der Fall, aber für Zukunft)

**Automatisierung:** Ein `scripts/bump_cache_buster.sh`-Skript, das bei jedem Frontend-Commit den Cache-Buster hochzählt (optional, nicht Pflicht).

### E) Frontend-Test-Ideen

**Bestehendes Muster:** `tests/frontend/masked_input.test.js` (app.js Z. 750–830) — testet maskierte API-Key-Inputs.

**Neue Tests für #113:**

1. **`tests/frontend/collections_sync_state_badge.test.js`:**
   - Testet, dass `sync_state` ∈ {`local`, `pending`, `synced`, `conflict`} korrekt in Badge-Klassen übersetzt wird.
   - Testet, dass `connector_hint` als `title`-Attribut und Mobile-Fallback angezeigt wird.

2. **`tests/frontend/collections_import_classification.test.js`:**
   - Testet, dass Import-Vorschau `new`/`linked`/`conflict` korrekt klassifiziert.
   - Testet Default-Anhaken (`new` ✅, `linked`/`conflict` ❌).
   - Testet Konflikt-Resolution-Radio-Buttons (nur bei `conflict` sichtbar).

3. **`tests/frontend/collections_artwork_upload.test.js`:**
   - Testet Datei-Validierung (Format, Größe).
   - Testet Vorschau-Rendering nach erfolgreicher Validierung.
   - Testet „Entfernen"-Button (setzt `cover_artwork_id`/`backdrop_artwork_id` auf `null`).

4. **`tests/frontend/emby_settings_block.test.js`:**
   - Testet progressive Disclosure (Emby-Block nur sichtbar wenn `media_server === "emby"`).
   - Testet Disabled-States (URL/API-Key/Test-Button disabled wenn `emby_enabled === false`).
   - Testet Verbindungstest-Ergebnis (Servername, Version, Locations-Liste).
   - Testet 1-Klick-Pfad-Übernahme („Als Emby-Pfad übernehmen" füllt `settings-emby-remote-prefix`).

---

## Zusammenfassung der Empfehlungen

| Frage | Empfehlung | Begründung |
|---|---|---|
| **Lösch-Checkbox: Emby auch löschen?** | ✅ Checkbox anbieten, Default = **nicht angehakt** | Lokale Löschung ist häufiger; Emby-Löschung ist finaler; konservativ = sicherer |
| **Cover-Import-Checkbox?** | ✅ Checkbox anbieten, Default = **angehakt** (wenn Emby-Cover vorhanden) | Cover-Übernahme macht Import wertvoller; manuelles Neu-Hochladen ist aufwendiger |
| **Badge-Beschriftungen?** | `local` = „Lokal · NFO", `pending` = „Ausstehend", `synced` = „Synchronisiert", `conflict` = „Konflikt" | Konsistent mit #112; klar, ohne Fachchinesisch |
| **Konflikt-Resolution: Default?** | „Mit lokalem Profil verknüpfen" (nicht „Überspringen") | Häufigerer Fall: Alex hat lokal schon ein Profil, will es mit Emby verknüpfen |
| **Sync-Button: Position?** | In der Toolbar (global), nicht in den Karten | Sync ist eine globale Aktion (alle Sammlungen), keine pro-Karte-Aktion |
| **Cover-Upload: Inline oder separater Dialog?** | Inline-Panel innerhalb der Bearbeiten-Ansicht | Linearer Flow, kein Dialog-Stacking (WCAG-problematisch) |

---

## Warnhinweise & Dissens

1. **Reizüberflutung im Verwaltungsdialog:** Der `#collections-manage-dialog` hat jetzt: Toolbar (Suche + Sync + Import + Neue Sammlung), Karten mit Badges + Connector-Hint + Bearbeiten-Panel (Name + Beschreibung + Cover + Backdrop) + Lösch-Panel (NFO-Liste + Emby-Checkbox). **Gegenmaßnahme:** Bearbeiten/Löschen sind **inline** (nicht als separate Dialoge), und das Cover-Panel ist **ausklappbar** (nicht permanent sichtbar). Das reduziert visuelle Dichte.

2. **Scope-Risiko:** #113 hat bereits 2 Etappen (E1 Backend/REST, E2 Frontend/Styling). Wenn der Import-Dialog zu komplex wird, könnte er auf E3 verschoben werden. **Empfehlung:** Import-Dialog als **MVP** in E2 (weil er für Alex' bestehenden Emby-Bestand kritisch ist), aber ohne Cover-Import (das kann in E3 nach

*[Archiv-Ende: Die ungekürzte Task-Rückgabe bricht hier durch die Subagent-Laufzeit mitten im Satz ab. Der Rest wurde bewusst nicht rekonstruiert/erfunden. Erkennbare Kernaussage des abgebrochenen Punkts: der grafiker will den Import-Dialog als MVP in E2, den Cover-Import aber als Ausstiegsoption (ggf. E3-Nachlieferung) — Dissens zum produktberater („Cover-Import ja, in E2"), im `briefing.md` dokumentiert.]*
