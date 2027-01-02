<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d2ef12718ffeqIspUiJ2r8yCBu | Rolle: grafiker | Session: ses_d2ef08bb2ffe3d2seiddV1DuF7 | Modell: opencode-go/qwen3.7-plus -->

## Vorab-Beratung Welle 1: Entkoppelte Sekundär-Uploads & Parallelität

**Hinweis**: `docs/designsprache.md` fehlt explizit im Arbeitsverzeichnis — ich arbeite ohne sie und leite die Designsprache aus den 3 bereitgestellten Screenshots ab (Dark-Glassmorphism, blaue Akzente, grüne Erfolgs-States, 5 Themes, forced-colors).

---

### Kurzfassung (Alltagssprache)

Die aktuelle UI zeigt bereits eine solide Basis: 450px Queue-Drawer mit Phasenkette, Settings-Tab mit zwei Zielkarten (NAS/pCloud). Für entkoppelte Sekundär-Uploads mit Parallelität braucht es **drei konkrete Änderungen**:

1. **Settings Tab1**: Zielkarten bekommen Parallelitäts-Optionen (max. gleichzeitige Uploads pro Ziel) + Zeitplan/Soft-cutoff
2. **Queue-Drawer**: Job-Karten zeigen parallele Uploads als separate Mini-Progressbars, "Jetzt hochladen"-Button für Übersteuerung
3. **Assistent**: Ziel-Checkboxen beim Erstellen neuer Projekte (nicht nur global)

**Risiko**: Der aktuelle Worker ist sequenziell (ein Job blockiert den nächsten bis Cloud-Upload durch). Parallelität erfordert Worker-Refactoring — das ist architektonisch, nicht nur UI.

---

### Referenz-Apps/Patterns (Präzedenzfälle)

| App/Pattern | Was übernommen wird | Was bewusst ignoriert wird |
|---|---|---|
| **qBittorrent** (Globale Einstellungen + Arbeitsbereich-Override) | Muster: Globale Parallelitäts-Limits + per-Download-Override | Keine Wochenraster/Bloat (aus Dossier) |
| **Synology Hyper Backup** (Multi-Target-Backup) | Individuelle Zeitplänen pro Ziel, Übersteuerung "Jetzt sichern" | Keine komplexen Versionierungs-UIs |
| **macOS Finder Copy-Dialog** | Parallele Transfers mit individueller Pause/Fortsetzen, ruhige Badges | Keine separaten Fenster (bleibt im Drawer) |

---

### UX-Empfehlung mit HTML-Mockups

#### 1. Settings Tab1: Zielkarten mit Parallelität & Zeitplan

**Ziel**: Jede Zielkarte bekommt Optionen für Parallelität und Zeitplan, ohne die Karte zu überladen.

```html
<!-- Zielkarte: pCloud Backup (erweitert) -->
<div class="storage-target-card" data-target="pcloud">
  <div class="card-header">
    <h3>pCloud Backup</h3>
    <span class="badge badge-type">Cloud via rclone</span>
    <span class="badge badge-status active">Aktiv</span>
    <label class="toggle">
      <input type="checkbox" checked>
      <span class="toggle-slider"></span>
    </label>
  </div>

  <div class="card-body">
    <!-- Bestehende Felder (Name, Cloud-Zugang, Sync-Ordner) -->
    <div class="field-group">
      <label>Name des Speicherziels:</label>
      <input type="text" value="pCloud Backup">
    </div>
    <div class="field-group">
      <label>Cloud-Zugang (rclone):</label>
      <input type="text" value="pcloud:">
    </div>

    <!-- NEU: Parallelität & Zeitplan (eingeklappt, nur bei Bedarf sichtbar) -->
    <details class="advanced-options">
      <summary>Erweitert: Parallelität & Zeitplan</summary>

      <div class="field-group">
        <label>Max. gleichzeitige Uploads:</label>
        <input type="number" min="1" max="8" value="2">
        <span class="field-hint">Empfohlen: 2–3 für Cloud-Ziele</span>
      </div>

      <div class="field-group">
        <label>Zeitplan (optional):</label>
        <select>
          <option value="always">Immer (sofort nach Verarbeitung)</option>
          <option value="schedule">Zeitfenster</option>
          <option value="manual">Nur manuell</option>
        </select>
      </div>

      <!-- Zeitfenster nur sichtbar bei "schedule" -->
      <div class="field-group time-window" hidden>
        <label>Von–Bis:</label>
        <div class="time-range">
          <input type="time" value="22:00">
          <span>–</span>
          <input type="time" value="06:00">
        </div>
        <span class="field-hint">Soft-cutoff: Laufende Uploads werden abgeschlossen, neue pausiert</span>
      </div>

      <div class="field-group">
        <label>Bandbreiten-Limit (optional):</label>
        <input type="text" placeholder="z. B. 10 MiB/s">
      </div>
    </details>
  </div>
</div>
```

**Visuelle Hierarchie**:
- **Primär**: Zielname, Status-Badge, Aktiv-Toggle (immer sichtbar)
- **Sekundär**: Konfigurationsfelder (Name, Cloud-Zugang)
- **Tertiär**: Parallelität/Zeitplan (eingeklappt, nur bei Bedarf)

**Zustände**:
- `aktiv` (grün): Ziel nimmt Uploads an
- `inaktiv` (grau): Ziel übersprungen
- `offline` (rot): rclone-Verbindung fehlt
- `zeitplan-pause` (gelb): Außerhalb Zeitfenster, laufende Uploads fertig machen

---

#### 2. Queue-Drawer (450px): Parallele Uploads & Übersteuerung

**Ziel**: Job-Karten zeigen parallele Uploads als separate Fortschrittsbalken, "Jetzt hochladen"-Button für manuelle Übersteuerung.

```html
<!-- Job-Karte: Interstellar (parallele Uploads) -->
<div class="job-card" data-job-id="123" data-state="running">
  <div class="job-header">
    <div class="job-title">
      <span class="job-icon">🎬</span>
      <h4>Interstellar (2014)</h4>
    </div>
    <span class="job-status-badge running">LÄUFT</span>
  </div>

  <div class="job-description">
    Upload nach pCloud Backup: 38% (4.2 MiB/s) — blockiert nächsten Auftrag
  </div>

  <!-- Haupt-Fortschrittsbalken (gesamt) -->
  <div class="job-progress">
    <div class="progress-bar" style="width: 38%"></div>
  </div>

  <!-- NEU: Phasenkette mit parallelen Uploads -->
  <div class="phase-chain">
    <div class="phase completed">
      <span class="phase-icon">✓</span>
      <span class="phase-label">Metadaten</span>
    </div>
    <div class="phase completed">
      <span class="phase-icon">✓</span>
      <span class="phase-label">Konvertierung</span>
    </div>
    <div class="phase completed">
      <span class="phase-icon">✓</span>
      <span class="phase-label">Auf NAS speichern</span>
      <span class="phase-detail">Auf NAS gespeichert</span>
    </div>
    <!-- NEU: Parallele Uploads als separate Phasen -->
    <div class="phase active">
      <span class="phase-icon">↑</span>
      <span class="phase-label">Auf pCloud speichern</span>
      <span class="phase-detail">38% · 4.2 MiB/s</span>
      <div class="phase-progress">
        <div class="progress-bar" style="width: 38%"></div>
      </div>
    </div>
    <!-- NEU: Zweites paralleles Ziel (falls aktiv) -->
    <div class="phase pending">
      <span class="phase-icon">○</span>
      <span class="phase-label">Auf Backup-Cloud speichern</span>
      <span class="phase-detail">Wartet auf Freigabe</span>
    </div>
  </div>

  <!-- NEU: Übersteuerung-Buttons -->
  <div class="job-actions">
    <button class="btn btn-secondary">Pausieren</button>
    <button class="btn btn-primary">Jetzt hochladen</button>
    <button class="btn btn-danger">Abbrechen</button>
  </div>
</div>
```

**Visuelle Hierarchie**:
- **Primär**: Job-Titel, Status-Badge, Haupt-Fortschrittsbalken
- **Sekundär**: Phasenkette (aktive Phase hervorgehoben)
- **Tertiär**: Detail-Texte (Geschwindigkeit, "blockiert nächsten Auftrag")

**Zustände**:
- `pending` (grau): Phase noch nicht erreicht
- `active` (blau): Phase läuft (mit Mini-Progressbar bei Uploads)
- `completed` (grün): Phase abgeschlossen
- `paused` (gelb): Phase pausiert
- `error` (rot): Phase fehlgeschlagen

**Ruhiges Badge**: Status-Badge oben rechts (LÄUFT/WARTET/ABGESCHLOSSEN) — keine Animation, keine pulsierenden Effekte. Bei `running` optional: dezenter blauer Rand.

**Übersteuerung**: "Jetzt hochladen"-Button springt Zeitplan/Priorität über — Upload startet sofort, auch wenn Zeitplan "Nacht" eingestellt ist. Button nur sichtbar bei `paused` oder `zeitplan-pause`.

---

#### 3. Assistent: Ziel-Checkbox beim Erstellen neuer Projekte

**Ziel**: Beim Erstellen eines neuen Films/Serie kann der Nutzer individuell wählen, welche Ziele für dieses Projekt gelten (Override der globalen Einstellungen).

```html
<!-- Assistent-Schritt: Speicherziele -->
<div class="assistant-step" data-step="storage-targets">
  <h3>Welche Speicherziele für dieses Projekt?</h3>
  <p class="step-description">
    Globale Einstellung: NAS Bibliothek + pCloud Backup aktiv
  </p>

  <div class="target-checkboxes">
    <label class="target-checkbox">
      <input type="checkbox" checked>
      <span class="checkbox-label">
        <span class="target-name">NAS Bibliothek</span>
        <span class="target-type">Primär</span>
      </span>
    </label>

    <label class="target-checkbox">
      <input type="checkbox" checked>
      <span class="checkbox-label">
        <span class="target-name">pCloud Backup</span>
        <span class="target-type">Sekundär</span>
      </span>
    </label>

    <!-- NEU: Weitere Ziele (falls konfiguriert) -->
    <label class="target-checkbox">
      <input type="checkbox">
      <span class="checkbox-label">
        <span class="target-name">Backup-Cloud</span>
        <span class="target-type">Sekundär</span>
      </span>
    </label>
  </div>

  <div class="step-actions">
    <button class="btn btn-secondary">Zurück</button>
    <button class="btn btn-primary">Weiter</button>
  </div>
</div>
```

**Visuelle Hierarchie**:
- **Primär**: Checkbox + Zielname
- **Sekundär**: Ziel-Typ (Primär/Sekundär) als Badge
- **Tertiär**: Globale Einstellung als Hinweis oben

**Zustände**:
- `checked` (blau): Ziel aktiv für dieses Projekt
- `unchecked` (grau): Ziel übersprungen
- `disabled` (durchgestrichen): Ziel nicht verfügbar (z. B. offline)

---

### forced-colors & Theme-Hinweise

**forced-colors (Windows High Contrast)**:
- Status-Badges: `border: 1px solid ButtonText` + `background: ButtonFace`
- Fortschrittsbalken: `border: 1px solid Highlight` + `background: Highlight`
- Phasenkette: `border: 1px solid ButtonText` + `color: ButtonText`
- Checkboxen: `accent-color: Highlight`

**5 Themes**:
- Alle Badges/Phasen nutzen CSS-Variablen (`--color-success`, `--color-warning`, `--color-error`, `--color-primary`)
- Glas-Effekt: `backdrop-filter: blur(10px)` + `background: rgba(var(--bg-rgb), 0.8)`
- Dunkle Themes: `--bg-rgb: 10, 14, 26` (aus Screenshot abgeleitet)
- Helle Themes: `--bg-rgb: 245, 247, 250` (Spiegelung)

---

### Offene Fragen & Prüfhinweise für den Bauplan

1. **Parallelität Worker-seitig**: Aktuell sequenzieller Worker (`jobs.py:L1416-1447` interrupted jobs → error). Parallelität erfordert Refactoring des Job-Dispatchers — wie viele gleichzeitige Uploads pro Ziel? Global oder pro Ziel konfigurierbar?

2. **Zeitplan/Soft-cutoff**: Wie wird das UI-technisch abgebildet? Zeitfenster (Von–Bis) oder komplexe Wochenraster? Dossier sagt "keine Wochenraster" — also einfaches Von–Bis?

3. **Übersteuerung "Jetzt hochladen"**: Wo genau? Im Queue-Drawer (pro Job) oder global (alle pausierten Jobs)? Button nur bei `paused`/`zeitplan-pause` oder immer sichtbar?

4. **Badge-Logik**: Zeigt das Badge nur aktive Uploads oder alle Jobs (inkl. Konvertierung/NAS)? Aktuell `Warteschlange 2` — was bedeutet die 2? (2 Jobs insgesamt oder 2 aktive Uploads?)

5. **Assistent-Checkbox**: Wo genau im Assistenten? Beim Erstellen eines neuen Projekts (Film/Serie) oder beim Import? Override der globalen Einstellungen oder additive Auswahl?

6. **Job-State bei Parallelität**: Wenn Upload A fertig, Upload B läuft noch — ist der Job `running` oder `partial`? Cleanup-Logik (`cleanup.py:L168-219` ledger pro Datei/target) muss angepasst werden.

7. **pCloud-spezifische Labels**: `storage_targets` ist generisch, aber Labels noch pCloud-spezifisch ("Auf pCloud speichern"). Sollen Labels dynamisch aus Zielname generiert werden?

---

### Offener Informationsbedarf

**Keine.** Alle entscheidungsrelevanten Fakten liegen vor (3 Screenshots, Dossier, Code-Fakten). Die Empfehlung ist nicht geraten, sondern basiert auf den bereitgestellten UI-Zuständen und dem Dossier.

---

### Dissent / Risiken

1. **Architektonisches Risiko**: Parallelität ist nicht nur UI — der Worker muss von sequenziell auf parallel umgebaut werden. Das ist ein Backend-Refactoring, kein Frontend-Feature. **Empfehlung**: Backend-Refactoring zuerst, dann UI.

2. **Komplexitäts-Risiko**: Zeitplan + Parallelität + Übersteuerung + Assistent-Override = viele Kombinationen. **Empfehlung**: MVP ohne Zeitplan (nur Parallelität + Übersteuerung), Zeitplan als Follow-up.

3. **Label-Generisierung**: "Auf pCloud speichern" → "Auf [Zielname] speichern". Das ist eine kleine, aber wichtige Änderung — betrifft alle bestehenden Jobs in der Queue. **Empfehlung**: Migration-Script für bestehende Job-Labels.

4. **Cleanup-Logik**: `cleanup.py:L168-219` ledger pro Datei/target — bei Parallelität müssen Locks/Mutexes eingeführt werden, um Race Conditions zu vermeiden. **Empfehlung**: Backend-Review vor UI-Umsetzung.

---

### Nächster Schritt

**Entscheidung von Alex benötigt**:
- Soll das MVP nur Parallelität + Übersteuerung umfassen (ohne Zeitplan)?
- Soll Backend-Refactoring (Worker parallel) vor UI-Umsetzung erfolgen?
- Sollen Assistent-Checkboxen im MVP enthalten sein oder als Follow-up?

Nach Entscheidung: Welle 2 (detaillierte Mockups mit CSS-Variablen, State-Machine-Diagramm für Job-States, Backend-Refactoring-Plan).
