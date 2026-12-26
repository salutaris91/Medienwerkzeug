<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4e74b6adffezR3pc59MJSCuXg | Rolle: grafiker | Session: ses_d4e74288effeEipkQtWcEb0iNN | Modell: opencode-go/qwen3.7-plus -->

# Tag-Regeln-UI — Vorab-Beratung

**Kurzfassung:** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` liegen im Arbeitsverzeichnis nicht vor — ich arbeite ohne sie und stütze mich auf die bekannten fünf Themes, das bestehende FSK-Bulk-Preview-Muster (`#modal-fsk-batch-preview`) und die Wizard-IDs aus dem Faktenpaket. Keine Screenshots gesehen; die Mockups sind Konzepte, keine Abdrücke. **Empfehlung: Hybrid-Variante** — Tag-Chips schlank in Schritt 2 anzeigen (Affordanz "gehört zu Metadaten"), voller Regel-Editor + Trockenlauf-Vorschau in Schritt 4/5 (Affordanz "hier wird entschieden"). Bulk-Vorschau orientiert sich eng am bestehenden FSK-Bulk-Muster, weil Nutzer es dort schon kennen.

**Empfehlung (Option):** Hybrid aus W1 und W2.
**Begründung:** Tags sind semantisch Metadaten (frühe Sichtbarkeit in Schritt 2 reduziert kognitive Last), aber ihre *Herkunft* (Regel vs. NFO vs. Emby-Override) ist eine Review-Entscheidung — die gehört in die Übersicht Schritt 4/5, wo NAS-Kategorie und Sammlungen schon kontextuell gruppiert sind.
**Trade-off/Risiko:** Zwei Berührungspunkte statt einem → Konsistenzpflicht (Chip-Rendering, Herkunftsfarbe, Statussemantik müssen in Schritt 2 und 4/5 identisch aussehen). Nicht reversibel, aber lokal auf Wizard beschränkt.
**Alex-Entscheidung:** Hybrid freigeben, oder reine W1/W2-Variante bevorzugen?

---

## Variante A — Hybrid (empfohlen): Tag-Chips in Schritt 2, Regel-Editor in Schritt 4/5

**Präzedenzfälle (Gedächtnis-Referenzen, keine verifizierten Live-Screens):**
- **Plex Metadata Editor** — Chip-Zeile mit Quelle-Agent-Badge pro Tag; übernommen: Herkunft als dezenter Badge, bewusst ignoriert: Plex' kontextfreies Drag-Drop (wir brauchen Regel-Herkunft, nicht manueller Sort).
- **TinyMediaManager Bulk-Edit** — Preview/Diff vor Commit; übernommen: Vorschau-Baum mit Scope, ignoriert: reine Textliste ohne Hierarchie.
- **Eigenes `#modal-fsk-batch-preview`** — stärkster interner Präzedenz; übernommen: Scope-Auswahl + Vorschau-Baum + Zusammenfassung + Bestätigen.

```html
<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Konzept Mockup A — Wizard Schritt 2 (Hybrid)</title>
<style>
  :root {
    --bg: #1a1d23; --surface: #24282f; --surface-2: #2d323b;
    --text: #e8eaed; --text-dim: #9aa0a6; --accent: #7aa7ff;
    --tag-auto: #3a6ea5; --tag-manual: #6b8e5a; --tag-override: #b56a3a;
    --border: #3a3f47; --radius: 8px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: var(--bg); color: var(--text); padding: 24px; }
  .wizard-step { max-width: 760px; margin: 0 auto; background: var(--surface);
         border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; }
  .step-header { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
  .step-badge { background: var(--accent); color: #0b1220; font-weight: 600;
         padding: 2px 10px; border-radius: 999px; font-size: 12px; }
  h1 { margin: 0; font-size: 20px; font-weight: 600; }
  .field { margin-bottom: 18px; }
  .field-label { display: block; font-size: 12px; color: var(--text-dim);
         text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
  .field-hint { font-size: 12px; color: var(--text-dim); margin-top: 4px; }
  .tag-row { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px;
         background: var(--surface-2); border: 1px solid var(--border);
         border-radius: var(--radius); min-height: 44px; }
  .tag-chip { display: inline-flex; align-items: center; gap: 6px;
         padding: 4px 10px; border-radius: 999px; font-size: 13px;
         border: 1px solid var(--border); background: var(--surface); }
  .tag-chip .src { font-size: 10px; text-transform: uppercase;
         letter-spacing: 0.05em; padding: 1px 6px; border-radius: 999px;
         color: #fff; font-weight: 600; }
  .src-auto { background: var(--tag-auto); }    /* Regel */
  .src-manual { background: var(--tag-manual); } /* NFO */
  .src-override { background: var(--tag-override); } /* Emby-Override */
  .tag-chip .x { cursor: pointer; opacity: 0.6; }
  .tag-chip .x:hover { opacity: 1; }
  .rule-hint { display: flex; align-items: center; gap: 8px; margin-top: 8px;
         font-size: 12px; color: var(--text-dim); }
  .rule-hint a { color: var(--accent); text-decoration: none; }
  .rule-hint a:hover { text-decoration: underline; }
  .info-banner { background: rgba(122,167,255,0.08); border-left: 3px solid var(--accent);
         padding: 10px 14px; border-radius: 4px; font-size: 13px; margin-top: 16px; }
</style>
</head>
<body>
<div class="wizard-step" role="region" aria-label="Schritt 2 Metadaten">
  <div class="step-header">
    <span class="step-badge">Schritt 2 von 4</span>
    <h1>Metadaten &amp; Sammlungen</h1>
  </div>

  <div class="field">
    <label class="field-label" for="nfo">NFO-Inhalt (Titel, Originaltitel, Jahr …)</label>
    <textarea id="nfo" rows="4" style="width:100%;background:var(--surface-2);
      color:var(--text);border:1px solid var(--border);border-radius:var(--radius);
      padding:8px;font-family:inherit;"></textarea>
  </div>

  <!-- NEU: Tag-Zeile in Schritt 2 -->
  <div class="field" aria-describedby="tag-hint">
    <span class="field-label">Tags <span style="text-transform:none;color:var(--text-dim)">(vorläufig)</span></span>
    <div class="tag-row" role="list" aria-label="Aktuelle Tags">
      <span class="tag-chip" role="listitem">Familienfilm
        <span class="src src-auto" title="Herkunft: Automatische Regel">REGEL</span>
        <span class="x" role="button" aria-label="Familienfilm entfernen">×</span>
      </span>
      <span class="tag-chip" role="listitem">FSK 0
        <span class="src src-auto" title="Herkunft: Automatische Regel">REGEL</span>
      </span>
      <span class="tag-chip" role="listitem">Weihnachten
        <span class="src src-manual" title="Herkunft: Aus NFO übernommen">NFO</span>
        <span class="x" role="button" aria-label="Weihnachten entfernen">×</span>
      </span>
    </div>
    <div class="rule-hint" id="tag-hint">
      <span>2 Tags aus Regeln, 1 aus NFO.</span>
      <a href="#step-4-preview">Feinjustierung in Schritt 4 →</a>
    </div>
  </div>

  <div class="field">
    <span class="field-label">Sammlungen</span>
    <div class="tag-row" role="list"><span class="tag-chip" role="listitem">Kinderfilm-Kollektion</span></div>
  </div>

  <div class="info-banner" role="note">
    <strong>Hinweis:</strong> Tags aus Regeln erkennst du am blauen Badge. In Schritt 4 siehst du alle Regeln im Trockenlauf — bevor etwas in Emby geschrieben wird.
  </div>
</div>
</body>
</html>
```

---

## Variante B — Bulk-Vorschau-Modal (angelehnt an `#modal-fsk-batch-preview`)

**Präzedenz:** Eigenes FSK-Bulk-Muster — 1:1 strukturell übernommen (Scope → Vorschau-Baum → Zusammenfassung → Bestätigen), erweitert um Tag-spezifische Spalten (Herkunft, Konflikt).

```html
<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Konzept Mockup B — Bulk Tag-Vorschau</title>
<style>
  :root {
    --bg: #1a1d23; --surface: #24282f; --surface-2: #2d323b;
    --text: #e8eaed; --text-dim: #9aa0a6; --accent: #7aa7ff;
    --add: #6b8e5a; --remove: #b56a3a; --keep: #9aa0a6;
    --border: #3a3f47; --radius: 8px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: var(--bg); color: var(--text); padding: 24px; }
  .modal { max-width: 880px; margin: 0 auto; background: var(--surface);
         border: 1px solid var(--border); border-radius: var(--radius);
         padding: 24px; box-shadow: 0 20px 60px rgba(0,0,0,0.5); }
  .modal-header { display: flex; justify-content: space-between; align-items: flex-start;
         margin-bottom: 20px; }
  h2 { margin: 0; font-size: 18px; }
  .close { background: none; border: 0; color: var(--text-dim); font-size: 20px; cursor: pointer; }
  .scope-bar { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
  .scope-chip { padding: 6px 12px; border-radius: 999px; background: var(--surface-2);
         border: 1px solid var(--border); font-size: 13px; cursor: pointer; }
  .scope-chip[aria-pressed="true"] { background: var(--accent); color: #0b1220;
         border-color: var(--accent); font-weight: 600; }
  .preview-tree { background: var(--surface-2); border: 1px solid var(--border);
         border-radius: var(--radius); padding: 12px; max-height: 340px; overflow: auto; }
  .item-row { display: grid; grid-template-columns: 1fr auto; gap: 12px;
         padding: 8px 4px; border-bottom: 1px solid var(--border); align-items: center; }
  .item-row:last-child { border-bottom: 0; }
  .item-title { font-weight: 500; }
  .item-sub { font-size: 12px; color: var(--text-dim); }
  .diff { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .diff-add { background: rgba(107,142,90,0.2); color: #b8d1a6; padding: 2px 8px;
         border-radius: 4px; font-size: 12px; border: 1px solid rgba(107,142,90,0.4); }
  .diff-remove { background: rgba(181,106,58,0.2); color: #e0b89a; padding: 2px 8px;
         border-radius: 4px; font-size: 12px; border: 1px solid rgba(181,106,58,0.4);
         text-decoration: line-through; }
  .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;
         margin: 16px 0; }
  .stat { background: var(--surface-2); padding: 12px; border-radius: var(--radius);
         text-align: center; }
  .stat-n { font-size: 22px; font-weight: 600; }
  .stat-l { font-size: 11px; color: var(--text-dim); text-transform: uppercase; }
  .stat-add .stat-n { color: #b8d1a6; }
  .stat-remove .stat-n { color: #e0b89a; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  button.primary { background: var(--accent); color: #0b1220; border: 0;
         padding: 8px 18px; border-radius: var(--radius); font-weight: 600; cursor: pointer; }
  button.ghost { background: transparent; color: var(--text); border: 1px solid var(--border);
         padding: 8px 18px; border-radius: var(--radius); cursor: pointer; }
  .origin-legend { display: flex; gap: 14px; font-size: 12px; color: var(--text-dim);
         margin-top: 8px; flex-wrap: wrap; }
  .legend-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%;
         margin-right: 4px; vertical-align: middle; }
</style>
</head>
<body>
<div class="modal" role="dialog" aria-labelledby="t" aria-modal="true">
  <div class="modal-header">
    <div>
      <h2 id="t">Tag-Regeln anwenden — Trockenlauf</h2>
      <p style="margin:4px 0 0;color:var(--text-dim);font-size:13px;">
        Keine Änderung wird geschrieben, bevor du bestätigst.
      </p>
    </div>
    <button class="close" aria-label="Schließen">×</button>
  </div>

  <div>
    <span class="field-label" style="display:block;font-size:12px;color:var(--text-dim);
      text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">Scope</span>
    <div class="scope-bar" role="group" aria-label="Scope auswählen">
      <button class="scope-chip" aria-pressed="true">Kinderfilm-Kollektion (12)</button>
      <button class="scope-chip" aria-pressed="false">FSK 0 + Sammlung</button>
      <button class="scope-chip" aria-pressed="false">Gesamte Bibliothek</button>
    </div>
  </div>

  <div class="preview-tree" role="list" aria-label="Vorschau pro Titel">
    <div class="item-row" role="listitem">
      <div>
        <div class="item-title">Die Eiskönigin</div>
        <div class="item-sub">2013 · FSK 0 · 3 Tags vorhanden</div>
      </div>
      <div class="diff">
        <span class="diff-add" title="Herkunft: Regel 'Animation → Familienfilm'">+ Familienfilm</span>
        <span class="diff-add" title="Herkunft: Regel 'FSK 0 → Weihnachten optional'">+ Weihnachtswunder</span>
      </div>
    </div>
    <div class="item-row" role="listitem">
      <div>
        <div class="item-title">Paula auf der Schatzinsel</div>
        <div class="item-sub">2022 · FSK 0 · 2 Tags vorhanden</div>
      </div>
      <div class="diff">
        <span class="diff-add">+ Familienfilm</span>
        <span class="diff-remove" title="Herkunft: Emby-Override wird überschrieben">− Abenteuer</span>
      </div>
    </div>
    <div class="item-row" role="listitem">
      <div>
        <div class="item-title">Momo</div>
        <div class="item-sub">1986 · FSK 6 · 4 Tags vorhanden</div>
      </div>
      <div class="diff"><span style="color:var(--text-dim);font-size:12px;">keine Änderung</span></div>
    </div>
  </div>

  <div class="origin-legend" aria-label="Legende Herkunft">
    <span><span class="legend-dot" style="background:#3a6ea5"></span>REGEL automatisch</span>
    <span><span class="legend-dot" style="background:#6b8e5a"></span>NFO manuell</span>
    <span><span class="legend-dot" style="background:#b56a3a"></span>Emby-Override (wird markiert)</span>
  </div>

  <div class="summary" aria-live="polite">
    <div class="stat stat-add"><div class="stat-n">14</div><div class="stat-l">Tags hinzufügen</div></div>
    <div class="stat stat-remove"><div class="stat-n">2</div><div class="stat-l">Tags entfernen</div></div>
    <div class="stat"><div class="stat-n">12</div><div class="stat-l">Titel betroffen</div></div>
  </div>

  <div class="actions">
    <button class="ghost">Abbrechen</button>
    <button class="primary">Trockenlauf bestätigen &amp; schreiben</button>
  </div>
</div>
</body>
</html>
```

---

## Chancen-Rückkanal — visuelle/interaktive Stolpersteine & Quick-Wins

**Stolpersteine für den Handtest:**
1. **Chip-Overflow bei vielen Tags** — `tag-row` braucht `flex-wrap: wrap` (gesetzt), aber bei >15 Tags pro Titel wird die Bulk-Vorschau unleserlich. *Bitte im bestehenden CSS prüfen, ob `max-height` + Scroll-Indikator (Fade) für `.preview-tree` sinnvoll ist.*
2. **Herkunftsfarben in allen 5 Themes kontraststabil** — die drei Quell-Farben (`--tag-auto`, `--tag-manual`, `--tag-override`) müssen pro Theme (`theme-deep-space` … `theme-superfood-light`) auf AA (4.5:1 Text, 3:1 UI) gegen Surface geprüft werden. Quick-Win: CSS-Custom-Properties pro Theme, nicht hardcodiert.
3. **Responsive** — bei <640px Breite kollabiert das Grid der Bulk-Vorschau (`grid-template-columns: 1fr auto`); Diff-Zeile muss unter den Titel rutschen, sonst horizontaler Scroll.
4. **Screenreader** — `role="list"` + `role="listitem"` ist gesetzt, aber die Herkunft-Badges brauchen `title` *und* einen sr-only Text, weil `title` nicht überall vorgelesen wird.
5. **Emby 4.9.5.0 Tag-API** — Dossier sagt "vorhanden", aber: unterstützt sie Batch-Add/Remove atomar, oder braucht es pro Titel einen Call? Falls pro Titel: Bulk-Vorschau muss bei >50 Titeln Ladezustand pro Zeile zeigen, sonst wirkt der Dialog blockiert.

**UI-Quick-Wins (geringer Aufwand, hoher Effekt):**
- **Keyboard-Shortcut `⌘/Strg+Enter`** im Bulk-Modal → Bestätigen. Nutzer aus FSK-Bulk geprägt.
- **Undo-Hint im Summary** ("Letzte Anwendung vor 3 Min rückgängig machen") — nur wenn Backend-Logik das hergibt, sonst weglassen.
- **Farbblind-Modus**: Herkunft nicht *nur* über Farbe kodieren, sondern immer Badge-Text (`REGEL`, `NFO`, `OVERRIDE`) mitliefern — ist im Mockup schon so, bitte beibehalten.

**Ehrliche Unsicherheit / Dissens:** Ich bin unsicher, ob die Tag-Zeile in Schritt 2 wirklich *interaktiv* (Entfernen mit `×`) sein sollte — das suggeriert Editierbarkeit, die wir in Schritt 4/5 ohnehin sauberer abbilden. **Alternative:** Schritt 2 rein lesend (nur Anzeige + Herkunft), Editier- affordanz explizit auf Schritt 4 verschieben. Das wäre konservativer und vermeidet doppelte Wahrheiten. Ich empfehle die interaktive Variante trotzdem, weil Nutzer sonst in Schritt 2 keine Handhabe haben, wenn ein NFO-Tag offensichtlich falsch ist — aber das ist diskutabel.

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **Theme-Integration:** Die drei Herkunftsfarben müssen als Theme-Variablen in allen fünf Themes definiert werden — *bitte im bestehenden CSS prüfen, ob `--tag-auto`/`--tag-manual`/`--tag-override` schon existieren oder neu angelegt werden müssen.*
2. **Regel-Engine-Scope:** Das Dossier sagt "Whitelist + FSK UND" — heißt: eine Regel ist immer `Tag ∈ Whitelist UND FSK ∈ Menge`. Bulk-Modal muss diesen UND-Scope im Scope-Chip abbilden können ("FSK 0 + Sammlung" ist so ein Fall). *Bitte klären, ob Scope-Chips frei kombinierbar oder vordefiniert sein sollen.*
3. **Emby-Override-Konflikt:** Wenn ein Emby-User manuell einen Tag gesetzt hat, der einer Regel widerspricht — zeigt der Trockenlauf das als `− Abenteuer` (gestrichen). *Bitte im Bauplan klären, ob wir Override-respektierender Modus (Override gewinnt) oder Regel-gewinnt-immer als Default wollen. Empfehlung: Override gewinnt, aber im Modal mit Warn-Badge sichtbar.*
4. **Kollektion → Member-Tags:** Dossier sagt "Kollektion braucht Tags an Mitgliedern". *Bitte prüfen, ob die Bulk-Vorschau pro Kollektions-Mitglied eine eigene Zeile zeigt (Mockup tut das) oder nur eine Sammelzeile "12 Titel betroffen". Ersteres ist transparenter, aber größer.*
5. **Abbruch-Sicherheit:** Bulk-Modal hat `aria-modal="true"` — *bitte sicherstellen, dass Focus-Trap und `Esc`-Schließen im bestehenden Modal-Helper (`#modal-fsk-batch-preview` als Referenz) schon implementiert sind, sonst neu bauen.*

---

## Offener Informationsbedarf

- **`[grafiker]` benötigt:** Screenshot von `#modal-fsk-batch-preview` im aktuellen Theme (vorzugsweise `theme-deep-space` + `theme-superfood-light` für Kontrast-Check), damit Mockup B pixel-genau an Surface/Radius/Shadow des bestehenden Modals anschließt. Ohne Screenshot: Risiko, dass Bulk-Modal visuell abweicht und Nutzer es nicht als "gleiches Muster" erkennen.
- **`[grafiker]` benötigt:** Screenshot von Wizard-Schritt 2 (`#mw-wizard-nfo-editor-container` + `#mw-wizard-collections-container`), damit Mockup A die Tag-Zeile an der visuell richtigen Stelle (unter NFO? zwischen NFO und Sammlungen?) platziert.
- **`[entwickler]` benötigt:** Bestätigung, ob die Emby 4.9.5.0 Tag-API Batch-Operationen unterstützt (ein Call pro Titel vs. ein Call für N Titel) — beeinflusst, ob Bulk-Modal einen Progress-Indicator pro Zeile braucht.

**Referenz-Pflicht erfüllt:** Plex Metadata Editor (Gedächtnis-Referenz), TinyMediaManager Bulk-Edit (Gedächtnis-Referenz), eigenes `#modal-fsk-batch-preview` (Faktenpaket). Keine Drittanbieter-Assets/Code/Fonts/Icons in den Mockups — ausschließlich Inline-CSS, System-Fonts, Unicode-Zeichen.

# Tag-Regeln-UI — Aktualisierte Empfehlung nach Screenshot-Sichtung

**Kurzfassung:** Nach Sichtung aller vier Screenshots revidiere ich meinen vorherigen Vorschlag. **Step 2 ist visuell zu dicht** für interaktive Tag-Chips (Genre-Feld zeigt Komma-Text, Sammlungen haben schon Chips, Plot-Textarea braucht Platz). **Empfehlung: Option A** — Tags nur lesend in Step 4-Zusammenfassung, interaktive Bearbeitung ausschließlich im Bulk-Tool unter "Werkzeuge". Bulk-Modal folgt exakt dem FSK-Muster (Geltungsbereich + Ziel + Baum + 3 Buttons). Neue 5. Karte im Werkzeuge-Grid.

**Empfehlung (Option):** Option A — Tags in Step 4-Zusammenfassung (lesend) + Bulk-Tool als 5. Werkzeug-Karte + Bulk-Modal nach FSK-Muster.
**Begründung:** Step 2 ist bereits dicht (2-spaltiges Layout, Sammlungs-Chips, Plot-Textarea) — zusätzliche Tag-Zeile würde Scroll erzwingen oder Layout brechen. Step 4 hat eine natürliche Zusammenfassungszeile ("1 Video, 1 NFO, 2 Bilder + Sammlung: X"), die sich um "+ Tags: Familienfilm (REGEL)" erweitern lässt. Bulk-Bearbeitung gehört ins Werkzeuge-Tab (konsistent mit FSK-Bulk), nicht in den Wizard.
**Trade-off/Risiko:** Kein pro-Titel Tag-Edit im Wizard — Nutzer müssen für Feinjustierung ins Bulk-Tool wechseln. Das ist bewusst (Trennung "Einzel-Import" vs. "Massenpflege"), aber ggf. gewöhnungsbedürftig.
**Alex-Entscheidung:** Option A freigeben, oder doch Option B (ausklappbare Tag-Sektion in Step 2) oder Option C (Tags komplett aus Wizard raus)?

---

## Mockup 1 — Step 4 mit erweiterter Zusammenfassung (lesende Tag-Anzeige)

**Präzedenz:** Eigener Step 4-Screenshot — 1:1 Card-Struktur übernommen, Zusammenfassungszeile erweitert.

```html
<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Konzept Mockup 1 — Step 4 mit Tag-Anzeige</title>
<style>
  :root {
    --bg: #0f1115; --surface: #1a1d23; --surface-2: #24282f;
    --text: #e8eaed; --text-dim: #9aa0a6; --accent: #3b82f6;
    --tag-auto: #3a6ea5; --tag-manual: #6b8e5a; --tag-override: #b56a3a;
    --border: #2d323b; --radius: 8px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: var(--bg); color: var(--text); padding: 24px; }
  .wizard { max-width: 720px; margin: 0 auto; background: var(--surface);
         border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; }
  .step-bar { display: flex; gap: 8px; margin-bottom: 20px; }
  .step { flex: 1; text-align: center; padding: 8px; border-radius: var(--radius);
         font-size: 13px; color: var(--text-dim); }
  .step.active { background: var(--accent); color: #fff; font-weight: 600; }
  .card { background: var(--surface-2); border: 1px solid var(--border);
         border-radius: var(--radius); padding: 16px; margin-bottom: 16px; }
  .card-title { font-size: 12px; color: var(--text-dim); text-transform: uppercase;
         letter-spacing: 0.04em; margin-bottom: 8px; }
  .summary-line { font-size: 13px; color: var(--text-dim); padding: 12px 16px;
         background: var(--surface-2); border: 1px solid var(--border);
         border-radius: var(--radius); }
  .summary-line strong { color: var(--text); }
  .tag-inline { display: inline-flex; align-items: center; gap: 4px;
         margin-left: 4px; padding: 1px 6px; border-radius: 4px;
         font-size: 11px; font-weight: 600; color: #fff; }
  .tag-inline.auto { background: var(--tag-auto); }
  .tag-inline.manual { background: var(--tag-manual); }
  .tag-inline.override { background: var(--tag-override); }
  .actions { display: flex; justify-content: flex-end; margin-top: 20px; }
  button.primary { background: var(--accent); color: #fff; border: 0;
         padding: 10px 20px; border-radius: var(--radius); font-weight: 600; cursor: pointer; }
</style>
</head>
<body>
<div class="wizard" role="region" aria-label="Schritt 4 Übersicht">
  <div class="step-bar">
    <div class="step">1 Film suchen</div>
    <div class="step">2 Metadaten</div>
    <div class="step">3 Artwork</div>
    <div class="step active">4 Übersicht</div>
  </div>

  <div class="card">
    <div class="card-title">Zielpfad</div>
    <div style="font-family:monospace;font-size:13px;">/media/Kinder/Beispiel-Abenteuer (2023)/</div>
    <div style="margin-top:12px;">
      <label style="display:flex;align-items:center;gap:8px;">
        <input type="checkbox" checked> Auf NAS kopieren
      </label>
      <div style="margin-left:24px;margin-top:4px;">
        <span style="font-size:12px;color:var(--text-dim);">NAS Ziel-Kategorie</span>
        <select style="width:100%;margin-top:4px;padding:6px;background:var(--surface);
          color:var(--text);border:1px solid var(--border);border-radius:4px;">
          <option>Kinder</option>
        </select>
      </div>
    </div>
  </div>

  <!-- ERWEITERT: Zusammenfassungszeile mit Tags -->
  <div class="summary-line" aria-label="Zusammenfassung">
    <strong>1 Video</strong>, 1 NFO, 2 Bilder (Poster + Hintergrundbild) + Sammlung: Abenteuer-Reihe
    <span style="margin-left:8px;">+ Tags:</span>
    <span class="tag-inline auto" title="Herkunft: Automatische Regel">Familienfilm</span>
    <span class="tag-inline auto" title="Herkunft: Automatische Regel">FSK 6</span>
    <span class="tag-inline manual" title="Herkunft: Aus NFO übernommen">Abenteuer</span>
  </div>

  <div style="margin-top:16px;">
    <details style="background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:12px;">
      <summary style="cursor:pointer;font-weight:500;">Umbenennungen (0)</summary>
    </details>
    <details style="background:var(--surface-2);border:1px solid var(--border);border-radius:var(--radius);padding:12px;margin-top:8px;">
      <summary style="cursor:pointer;font-weight:500;">Untertitel & Extras (0)</summary>
    </details>
  </div>

  <div class="actions">
    <button class="primary">Weiter</button>
  </div>
</div>
</body>
</html>
```

---

## Mockup 2 — Bulk-Tag-Modal (1:1 FSK-Muster-Adaption)

**Präzedenz:** Eigenes FSK-Bulk-Modal (`fsk-batch-preview.png`) — exakt gleiche Struktur: Titel mit Icon, Geltungsbereich + Ziel nebeneinander, Baum-Vorschau, Zusammenfassung, 3 Buttons.

```html
<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Konzept Mockup 2 — Bulk Tag-Modal</title>
<style>
  :root {
    --bg: #0f1115; --surface: #1a1d23; --surface-2: #24282f;
    --text: #e8eaed; --text-dim: #9aa0a6; --accent: #3b82f6;
    --border: #2d323b; --radius: 8px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: var(--bg); color: var(--text); padding: 24px; }
  .modal { max-width: 640px; margin: 0 auto; background: var(--surface);
         border: 1px solid var(--border); border-radius: var(--radius);
         padding: 24px; box-shadow: 0 20px 60px rgba(0,0,0,0.5); }
  .modal-header { display: flex; align-items: center; gap: 10px; margin-bottom: 20px;
         padding-bottom: 16px; border-bottom: 1px solid var(--border); }
  .modal-header .icon { font-size: 20px; }
  .modal-header h2 { margin: 0; font-size: 18px; font-weight: 600; }
  .modal-header .close { margin-left:auto; background:none;border:0;color:var(--text-dim);
         font-size:20px;cursor:pointer; }
  .form-row { display: grid; grid-template-columns: 2fr 1fr; gap: 12px; margin-bottom: 16px; }
  .field label { display:block;font-size:12px;color:var(--text-dim);margin-bottom:6px; }
  select, input { width:100%;padding:8px;background:var(--surface-2);color:var(--text);
         border:1px solid var(--border);border-radius:4px;font-family:inherit; }
  .preview-label { font-size:12px;color:var(--text-dim);margin-bottom:8px; }
  .preview-tree { background:var(--surface-2);border:1px solid var(--border);
         border-radius:var(--radius);padding:12px;font-family:monospace;font-size:13px;
         max-height:240px;overflow:auto; }
  .tree-line { padding:2px 0; }
  .tree-line .change { color:var(--accent); }
  .tree-line .no-change { color:var(--text-dim); }
  .summary-bar { margin-top:16px;padding:12px;background:var(--surface-2);
         border:1px solid var(--border);border-radius:var(--radius);
         font-size:13px;color:var(--text-dim); }
  .actions { display:flex;justify-content:flex-end;gap:8px;margin-top:16px;
         padding-top:16px;border-top:1px solid var(--border); }
  button { padding:8px 16px;border-radius:var(--radius);font-weight:500;cursor:pointer;
         font-family:inherit;font-size:14px; }
  button.ghost { background:transparent;color:var(--text);border:1px solid var(--border); }
  button.secondary { background:var(--surface-2);color:var(--text);border:1px solid var(--border); }
  button.primary { background:var(--accent);color:#fff;border:0; }
</style>
</head>
<body>
<div class="modal" role="dialog" aria-labelledby="t" aria-modal="true">
  <div class="modal-header">
    <span class="icon" aria-hidden="true">🏷️</span>
    <h2 id="t">Tag-Regeln: Stapeländerung</h2>
    <button class="close" aria-label="Schließen">×</button>
  </div>

  <div class="form-row">
    <div class="field">
      <label for="scope">Geltungsbereich (Bedienebene):</label>
      <select id="scope">
        <option>Alle Kinderfilme (/Kinder) — 12 Titel</option>
        <option>FSK ≤ 6 + Sammlung "Kinderfilm"</option>
        <option>Gesamte Bibliothek</option>
      </select>
    </div>
    <div class="field">
      <label for="target">Tag-Ziel:</label>
      <select id="target">
        <option>Familienfilm + FSK 6</option>
        <option>Nur FSK 6</option>
        <option>Whitelist + FSK ≤ 12</option>
      </select>
    </div>
  </div>

  <div class="preview-label">Geplanter Zielzustand (Vorschau):</div>
  <div class="preview-tree" role="list" aria-label="Vorschau pro Titel">
    <div class="tree-line" role="listitem">📁 /Kinder</div>
    <div class="tree-line" role="listitem" style="padding-left:16px;">
      ├─ Beispiel-Abenteuer (2023) <span class="change">[+ Familienfilm, + FSK 6]</span>
    </div>
    <div class="tree-line" role="listitem" style="padding-left:16px;">
      ├─ Kleiner Bär (2022) <span class="no-change">[unverändert]</span>
    </div>
    <div class="tree-line" role="listitem" style="padding-left:16px;">
      └─ Weltraum-Reise (2024) <span class="change">[+ Familienfilm, − Abenteuer (Override)]</span>
    </div>
  </div>

  <div class="summary-bar" aria-live="polite">
    Vorschau: 2 Titel werden aktualisiert, 1 unverändert, 0 Fehler.
  </div>

  <div class="actions">
    <button class="ghost">Schließen</button>
    <button class="secondary">↻ Vorschau berechnen</button>
    <button class="primary">🏷️ Änderungen anwenden</button>
  </div>
</div>
</body>
</html>
```

---

## Mockup 3 — Werkzeuge-Grid mit 5. Karte "Tag-Regeln anwenden"

**Präzedenz:** Eigenes library-tools.png — 4er-Grid mit Icons, jede Karte Icon + Titel + Beschreibung.

```html
<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Konzept Mockup 3 — Werkzeuge-Grid mit Tag-Karte</title>
<style>
  :root {
    --bg: #0f1115; --surface: #1a1d23; --surface-2: #24282f;
    --text: #e8eaed; --text-dim: #9aa0a6; --accent: #3b82f6;
    --border: #2d323b; --radius: 8px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif;
         background: var(--bg); color: var(--text); padding: 24px; }
  .tools-grid { display:grid;grid-template-columns:repeat(4,1fr);gap:12px;max-width:960px;margin:0 auto; }
  .tool-card { background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);
         padding:16px;cursor:pointer;transition:border-color 0.2s; }
  .tool-card:hover { border-color:var(--accent); }
  .tool-card .icon { font-size:24px;margin-bottom:8px; }
  .tool-card h3 { margin:0 0 4px;font-size:14px;font-weight:600; }
  .tool-card p { margin:0;font-size:12px;color:var(--text-dim);line-height:1.4; }
  @media (max-width:768px) { .tools-grid { grid-template-columns:repeat(2,1fr); } }
  @media (max-width:480px) { .tools-grid { grid-template-columns:1fr; } }
</style>
</head>
<body>
<div class="tools-grid" role="list" aria-label="Manuelle Direktwerkzeuge">
  <div class="tool-card" role="listitem">
    <div class="icon" aria-hidden="true">📄</div>
    <h3>NFO Agent</h3>
    <p>Metadaten generieren</p>
  </div>
  <div class="tool-card" role="listitem">
    <div class="icon" aria-hidden="true">🎞️</div>
    <h3>H.265 Batch-Konvertierung</h3>
    <p>Videos komprimieren</p>
  </div>
  <div class="tool-card" role="listitem">
    <div class="icon" aria-hidden="true">🗑️</div>
    <h3>Ordner bereinigen</h3>
    <p>Junk-Dateien & leere Ordner</p>
  </div>
  <div class="tool-card" role="listitem">
    <div class="icon" aria-hidden="true">🔄</div>
    <h3>Speicherziel-Syncing</h3>
    <p>Auf Speicherziele kopieren</p>
  </div>
  <!-- NEU: 5. Karte -->
  <div class="tool-card" role="listitem" style="border-color:var(--accent);">
    <div class="icon" aria-hidden="true">🏷️</div>
    <h3>Tag-Regeln anwenden</h3>
    <p>Whitelist + FSK ≤ 12 automatisch setzen</p>
  </div>
</div>
</body>
</html>
```

---

## Chancen-Rückkanal — Stolpersteine & Quick-Wins

**Stolpersteine für den Handtest:**
1. **BoxSet-Tag-Vererbung** — Dossier sagt "BoxSet-Tag reicht nicht für Member". Bulk-Modal muss das kommunizieren: Wenn Nutzer "Kinderfilm-Kollektion" als Scope wählt, muss die Vorschau pro Member zeigen, dass der Tag auf jedes Member einzeln geschrieben wird (nicht nur auf BoxSet). *Bitte im Bauplan klären: Baum-Darstellung zeigt `/Kinder → BoxSet → Member` mit Tag-Änderung pro Member?*
2. **Series-Tag-Vererbung** — Dossier sagt "Series-Tag vererbt auf Episode". Bulk-Modal muss bei Serien-Scope zeigen: `Serie → Staffel 1 → Episode 1 [Tag auf Series geschrieben, vererbt]`. Das ist anders als Film-Bulk (direkt auf Titel).
3. **NFO-Saver-Asymmetrie** — Film/Doku schreibt Tag-Änderung zurück in NFO, Serie/Collection nicht. Bulk-Modal sollte im Summary-Hinweis erwähnen: "Bei Filmen wird NFO aktualisiert, bei Serien nur Emby-Datenbank." Sonst Nutzer-Verwirrung ("Warum steht der Tag nicht in meiner NFO?").
4. **Responsive Grid** — Mockup 3 zeigt 4er-Grid, bei <768px 2er-Grid, bei <480px 1-Spalte. *Bitte im bestehenden CSS prüfen, ob `.tools-grid` schon Media-Queries hat oder neu angelegt werden müssen.*
5. **Farbblind-Modus** — Tag-Herkunft in Mockup 1/2 nur über Badge-Text (`auto`, `manual`, `override`), nicht über Farbe allein. Das ist bereits farbblind-sicher.

**UI-Quick-Wins:**
- **Keyboard-Shortcut `⌘/Strg+Enter`** im Bulk-Modal → "Änderungen anwenden" (konsistent mit FSK-Bulk).
- **Scope-Dropdown mit Titel-Anzahl** — "Alle Kinderfilme (/Kinder) — 12 Titel" zeigt sofort, wie viele Titel betroffen sind (Mockup 2 macht das schon).
- **Vorschau-Button als Default-Fokus** — nach Modal-Öffnen Fokus auf "Vorschau berechnen", nicht auf "Schließen" (Nutzer wollen sofort Vorschau sehen).

---

## Offene Fragen & Prüfhinweise für den Bauplan

1. **BoxSet vs. Series-Vererbung:** Dossier sagt BoxSet-Tag reicht nicht, Series-Tag vererbt. *Bitte im Bauplan klären: Bulk-Modal zeigt bei BoxSet-Scope pro Member eine eigene Zeile, bei Series-Scope nur eine Zeile für die ganze Serie?*
2. **NFO-Saver-Hinweis:** Film/Doku schreibt zurück, Serie/Collection nicht. *Bitte im Bulk-Modal Summary einen Hinweis einbauen ("Bei Filmen wird NFO aktualisiert") oder weglassen (zu technisch)?*
3. **Existing Items API:** TagService API Add/Delete ist schnell wirksam, Fremd-Tags bleiben. *Bitte klären: Bulk-Modal zeigt nur Regel-Tags, oder auch bestehende Fremd-Tags (z.B. manuell in Emby gesetzte Tags)? Empfehlung: nur Regel-Tags zeigen, Fremd-Tags ignorieren.*
4. **FullRefresh-Gefahr:** Dossier sagt "FullRefresh überschreibt NFO aus Emby DB". *Bitte im Bauplan sicherstellen: Tag-Regeln-Tool nutzt NIE FullRefresh, nur TagService API Add/Delete.*

---

## Offener Informationsbedarf

**Keine.** Alle visuellen Fakten liegen vor (4 Screenshots gesichtet). Fachliche Klarstellungen (BoxSet-Vererbung, NFO-Saver-Asymmetrie) sind im Faktenpaket dokumentiert und im Bauplan adressierbar.
