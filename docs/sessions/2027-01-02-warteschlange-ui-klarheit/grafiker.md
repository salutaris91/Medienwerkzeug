<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d29e65b3affe1rdUCqyVa1i1Sk | Rolle: grafiker | Session: ses_d29e5e8ffffefUhgYSox0LIlzi | Modell: opencode-go/qwen3.7-plus -->

## UI-Beratung: Warteschlange — „So viel wie nötig, so ruhig wie möglich"

**`docs/designsprache.md` fehlt** im Arbeitsverzeichnis; ich arbeite ohne sie und stütze mich auf `style.css` (5 Themes + forced-colors), den Ist-Screenshot und das Marktdossier.

---

### 1. Statuskopf / Titelzeile — Ellipsis + fixes Statusglyph

**Problem im Ist-Zustand** (Screenshot): Titel und Großbuchstaben-Status kollidieren ohne Abstand; das 14-px-SVG-Icon links vom Titel wird mangels `flex-shrink: 0` auf 0 px gequetscht.

**Strukturskizze (Worte + Mini-Snippet):**

```html
<div class="queue-card__head" style="display:flex; align-items:center; gap:8px; min-width:0;">
  <!-- Fixes Statusglyph: nie schrumpfen, nie verdrängen -->
  <span class="queue-card__glyph" aria-hidden="true"
        style="flex-shrink:0; width:22px; height:22px; display:inline-flex; align-items:center; justify-content:center;">
    <!-- Lucide SVG, 18px, currentColor -->
  </span>
  <!-- Titel: nimmt Restbreite, ellipsis bei Überlauf -->
  <span class="queue-card__title"
        style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:14px; font-weight:600;">
    Ich – Einfach unverbesserlich 2 (2013)
  </span>
  <!-- Status-Chip rechts: kompakt, kein Großbuchstaben-Block -->
  <span class="queue-card__status-chip"
        style="flex-shrink:0; font-size:11px; font-weight:500; padding:2px 6px; border-radius:4px;">
    Hochladen
  </span>
</div>
```

**Präzedenzfälle:**
- **Google Drive Upload-Tray:** Einzeiliger Dateiname mit echtem `…`-Ellipsis + 24-px-Statusring rechts. Übernommen: strikte Trennung `flex:1; min-width:0` vs. `flex-shrink:0`.
- **Linear Issue-List:** Kompakter Status-Pill rechts, Titel links mit Ellipsis. Übernommen: Pill statt Großbuchstaben-Text.
- **Bewusst ignoriert:** Drive's Auto-Ausblenden fertiger Zeilen — Alex will den Verlauf bis zum manuellen „Leeren" sehen.

---

### 2. Kompakte Karten nach Statusklasse

| Status | Glyph (Lucide) | Farbe (Token) | Pipeline-Block? | Aktionsbuttons |
|---|---|---|---|---|
| **Aktiv** (`uploading_secondary`) | `upload-cloud` animiert | `var(--accent)` | Ja, mit Live-% + MiB/s | Pausieren · Abbrechen |
| **Wartend** (`waiting_secondary`) | `clock` | `var(--warning-strong)` | **Nein** — nur 1-Zeile Grund | Jetzt hochladen · Pausieren · Abbrechen |
| **Abgeschlossen** (`done`) | `check-circle` | `var(--success-strong)` | **Nein** — nur „Erfolgreich beendet" | — (kein Button) |
| **Fehler** (`error`/`auth_required`) | `alert-circle` / `key-round` | `var(--danger)` | Nein | Wiederholen · Abbrechen |
| **Abgebrochen** (`cancelled`) | `ban` (`⊘`) | `var(--text-muted)` | Nein | Wiederholen |

**Warum Pipeline nur bei aktiv:** Bei `waiting_secondary` sind Metadaten, Konvertierung und NAS-Schritt per Definition 100 % erledigt. Der 4-Kasten-Block wiederholt nur grüne Vergangenheit — das ist SABnzbd-Muster (Detailkarte nur für Aktives).

**Mini-Snippet Wartend-Karte (kompakt):**

```html
<div class="queue-card queue-card--waiting" style="padding:10px 12px;">
  <div class="queue-card__head">
    <span class="queue-card__glyph">🕒</span>
    <span class="queue-card__title">Ich – Einfach unverbesserlich 2 (2013)</span>
    <span class="queue-card__status-chip" style="color:var(--warning-strong); background:var(--warning-bg-subtle);">Wartet</span>
  </div>
  <div class="queue-card__sub" style="font-size:12px; color:var(--text-muted); margin-top:4px;">
    Wartet auf Zeitfenster 02:00–09:00 Uhr
  </div>
  <div class="queue-card-actions">…</div>
</div>
```

---

### 3. Eingeklappte / aufgeklappte Wartegruppe

**Empfehlung: Variante B — Sammelkarte im Listenkörper** (Linear/GitHub-Muster).

| Variante | Urteil |
|---|---|
| **A — Oberer Bar als Trigger** | ❌ Verletzt etablierte Hierarchie: Die obere Sekundärleiste (`#queue-secondary-bar`) ist bereits Summen-Anzeige + Global-Aktionen. Sie zum Aufklapp-Trigger zu machen, vermischt zwei Interaktionsmodelle. |
| **B — Sammelkarte im Listenkörper** | ✅ **Empfehlung.** Folgt Linear/GitHub: „Wartend (4) ▾" als eigene Zeile zwischen aktiven Karten und fertigen Karten. Aufklappen zeigt die Einzelzeilen. |
| **C — Einfachste Variante (keine Gruppe)** | ⚠️ Nur akzeptabel bei ≤ 3 wartenden Jobs. Bei 5–15 (Nachtstapel) verstopft die Seitenleiste. |

**Strukturskizze Sammelkarte:**

```html
<button class="queue-group-toggle" aria-expanded="false"
        style="width:100%; display:flex; align-items:center; justify-content:space-between;
               padding:8px 12px; background:var(--bg-surface); border:1px solid var(--border-glass);
               border-radius:var(--radius-sm); cursor:pointer; font-size:13px;">
  <span style="display:flex; align-items:center; gap:8px;">
    <span aria-hidden="true">🕒</span>
    <span>Wartend auf sekundären Upload</span>
    <span class="queue-group-count" style="background:var(--badge-bg); padding:1px 6px; border-radius:10px; font-size:11px;">4</span>
  </span>
  <span class="queue-group-chevron" aria-hidden="true">▾</span>
</button>
<!-- Aufgeklappt: Liste kompakter Einzelzeilen -->
<div class="queue-group-items" hidden>
  <!-- Jede Zeile: Titel + Grund + Mini-Aktionen, keine Pipeline -->
</div>
```

**Nicht einklappbare Ausnahmen** (immer sichtbar, nie in Gruppe):
- **Aktive Uploads** (`uploading_secondary`) — Nutzer muss Fortschritt sehen
- **Fehler / `auth_required`** — Handlungsbedarf, darf nicht versteckt werden
- **`pausing_secondary`** — Übergangszustand, kurzlebig aber sichtbar halten

---

### 4. Polling / Fokus-Verhalten

**Kritischer Stolperstein:** `pollQueue()` rendert per `innerHTML` komplett neu. Native `<details>` oder DOM-Toggles schnappen bei jedem Tick (alle 2 s?) wieder zu und verlieren Tastatur-Fokus.

**Lösung im Bauplan prüfen:**
- Aufklapp-Zustand als `Set<string>` im Modul-Scope von `secondary_queue_ui.js` halten (nicht im DOM).
- Nach `innerHTML`-Re-Render: `aria-expanded` + `hidden`-Attribut aus dem Set wiederherstellen.
- Fokus-Element nach Re-Render per `document.activeElement` + ID-Map zurücksetzen.
- **Alternativ:** Statt `innerHTML`-Komplett-Replace → differenzielles DOM-Update (teurer zu bauen, aber fokus-stabil).

---

### 5. Fünf Theme-Kontrast- / `forced-colors`-Regeln

1. **Kein reiner Farbcode (WCAG 1.4.1):** Jede Status-Klasse hat eindeutiges Icon-Glyph + `aria-label`. Farbe ist Zusatzsignal, nie alleiniges Signal.
2. **`theme-superfood-light` Pastell-Falle:** `--accent` (`#f08a0`, ~2,2:1 auf Weiß) und Roh-`--warning`/`--success` unterschreiten 3,0:1. **Regel:** Im hellen Theme immer `--warning-strong: #b45309`, `--success-strong: #047857`, `--danger: #dc2626` oder gefüllte Badges mit heller Icon-Linie nutzen.
3. **`theme-amber-warmth` Amber-Kollision:** `--primary` ist selbst Amber. **Regel:** „Aktiv" muss sich über Symbolik/Bewegung (animierter Upload-Pfeil + laufender Balken) von „Wartend" (statische Uhr) unterscheiden, nicht nur über Farbe.
4. **`forced-colors: active`:** Alle Status-Icons als Lucide-SVG mit `stroke: currentColor` — System erzwingt eigene Farben, aber die *Form* bleibt unterscheidbar. Keine reinen `background-color`-Badges ohne Icon.
5. **Badge-Hintergrund statt Text-Farbe für schwache Themes:** Wenn `--warning` auf `--bg-card` keinen 3,0:1-Kontrast erreicht, stattdessen gefülltes Badge (`background: var(--warning-bg-subtle); color: var(--warning-strong)`) — das Badge selbst hat dann ausreichenden Binnenkontrast.

---

### 6. Form- / Label-Unterscheidung

- **Form = Icon-Glyph** (erkennbar bei `forced-colors`, Farbenblindheit, Sonnenlicht): `✓` fertig, `↻` aktiv, `🕒` wartend, `⚠` Fehler, `⊘` abgebrochen.
- **Label = Klartext-Unterzeile** (einmalig, nicht redundant): „Wartet auf Zeitfenster 02:00–09:00 Uhr" statt dreifacher Wiederholung.
- **Farbe = Zusatzsignal** für schnelle visuelle Scannbarkeit, nie allein.

---

### 7. Kernvorschläge für anonymisiertes Pre-Mortem

1. **„Die Wartegruppe klappt beim Polling immer wieder zu."** — Wenn der Aufklapp-Zustand nicht im JS-Modul-State gehalten wird, verliert der Nutzer bei 15 wartenden Jobs alle 2 Sekunden seine Position. **Gegenmaßnahme:** `expandedGroupIds: Set<string>` im Modul-Scope, nach Re-Render wiederherstellen.
2. **„Im hellen Theme sind die Status-Chips unsichtbar."** — `--warning` und `--success` haben auf `#ffffff` zu wenig Kontrast. **Gegenmaßnahme:** Theme-spezifische `*-strong` Tokens + gefüllte Badges als Fallback.

---

### Offener Informationsbedarf

**Kein zwingender Informationsbedarf** für die vorliegende Beratungsstufe. Alle entscheidungsrelevanten Fakten (Screenshot, Code-Schnitte, CSS-Tokens, Marktdossier) liegen vor.

**Optionale Vertiefung** (nicht blockierend):
- `[grafiker]` benötigt: Polling-Intervall aus `app.js` (`setInterval`-Wert) — relevant für die Fokus-Rettungs-Strategie.
- `[grafiker]` benötigt:是否存在 `theme-nordic-slate` und `theme-apple-black` spezifische `--warning`/`--success` Token-Werte — für vollständige 5-Theme-Kontrastmatrix.

---

### Offene Fragen & Prüfhinweise für den Bauplan

- **Panel-Breite:** `style.css:2514` zeigt `width: 450px`, Nutzerbriefing nennt 400 px. Im Bauplan prüfen, ob 450 px beabsichtigt ist oder ob die kompaktere Karten-Variante eine Breitenreduktion erlaubt.
- **Pipeline-Block bei `done`-Karten:** Im Screenshot zeigt auch die abgeschlossene Karte den vollen 4-Kasten-Pipeline-Block. Im Bauplan darauf achten, dass `pipelineHtml` bei Status `done`/`waiting_secondary` unterdrückt wird.
- **`mw-queue-card-secondary`-Klasse:** Wird bereits unterschieden (`app.js:11911`). Im Bauplan prüfen, ob diese Klasse als Selektor für die kompakte Wartend-Variante wiederverwendet werden kann.
