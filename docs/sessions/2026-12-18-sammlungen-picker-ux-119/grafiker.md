# Rohoutput — grafiker

> Kreativteam-Lauf `beratung`, ROADMAP #119 Option 3, 2026-12-18. Ungekürzter Rohoutput des Subagenten `grafiker` (Task ses_d77638a55ffepW1BDl7D2IzvCW). Kontext: verifiziertes Faktenpaket + `marktrecherche.md` im selben Ordner. Hinweis des Agenten: `docs/designsprache.md` existiert nicht im Worktree; Gutachten stützt auf Faktenpaket + punktuell nachgelesene CSS-Abschnitte.

---

# Gutachten — Grafiker-Rolle, Kreativteam-Beratung Option 3

**Hinweis vorab:** `docs/designsprache.md` existiert im Worktree nicht. Das Gutachten stützt sich auf das verifizierte Faktenpaket, die nachgelesenen CSS-Abschnitte (style.css Z.5363–5519 und Z.5906–5942) und die dort sichtbaren Token- und Strukturkonventionen. Abweichungen vom sonstigen Designsystem müssen im Bauplan gegen die Theme-Matrix geprüft werden.

---

## 1. Picker-Kopfzeile & Zeilenordnung

### Hauptvorschlag: Zweizeilige Kopfstruktur mit klarer Aktionshierarchie

**Zeile 1 — Feldtitel + Primäraktion rechts.** Das Label „Sammlungen" bleibt links (0.85rem/600, bestehender Token `--text-main`). Rechts daneben kommt **ausschließlich** „Sammlungen verwalten…" als Ghost-Button (transparent bg, 1px `--border-light`, Hover auf `--artwork-focus-ring`). Der Button „Schlagwörter & Zuordnung (N)…" wandert **aus der suggestionsRow heraus** und wird als **Textlink mit ↗-Glyphe** direkt unter dem Label „Sammlungen" positioniert — in derselben Zeile wie das Label, aber nach einem senkrechten Trenner (`|`, 1px `--border-light`, 0.78rem, Farbe `--text-muted`). Ergebnis: `Sammlungen | Schlagwörter & Zuordnung (4) ↗` links, `Sammlungen verwalten…` rechts. Beide Aktionen sind auf einer einzigen Header-Zeile, die suggestionsRow darunter wird frei von Button-Stapelung.

**Zeile 2 — Vorschlagszeile.** Die suggestionsRow enthält nur noch die bis zu 3 Impuls-Chips (links, `flex-wrap`) und **keinen** Button mehr. Der `margin-left:auto`-Push entfällt. Visuell entsteht eine klare Sequenz: Header-Aktionen → Vorschläge → Combobox.

**Combobox mit ▾-Chevron.** Der Chevron wird als **separater Button rechts im Input-Feld** gesetzt — nicht als reines CSS-Pseudo-Element am input (das wäre nicht klickbar und nicht tastatur-adressierbar). Konkret: `combobox-wrap` bekommt `position:relative` (hat es bereits), das input erhält `padding-right:32px`, und ein `<button type="button" aria-label="Sammlungen anzeigen" aria-expanded="false">` wird per `position:absolute; right:4px; top:50%; transform:translateY(-50%)` eingefügt. Chevron ist ein 16×16 Inline-SVG (Polyline ▾), Farbe `--text-muted`, Hover `--text-main`. Bei `aria-expanded="true"` dreht das SVG um 180° (`transform:translateY(-50%) rotate(180deg)`, `transition:transform 0.15s ease`). Klick auf den Button toggelt `aria-expanded` und öffnet/schließt die listbox; Klick ins input fokussiert und öffnet ebenfalls. Die listbox-Position (`top:calc(100%+4px)`) bleibt unverändert, weil der Button **innerhalb** des combobox-wrap liegt, nicht darunter.

**Tastatur:** `↓`/`↑` auf dem input öffnet die listbox und setzt `aria-expanded="true"`; `Esc` schließt listbox + dreht Chevron zurück; `Enter` auf dem Chevron-Button öffnet ebenfalls. Der Chevron-Button bekommt `tabindex="-1"`, damit Tab nicht vom input wegführt — er ist nur für Maus-/Touch-Nutzer ein zusätzliches Ziel; die ARIA-Logik bleibt am input (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-haspopup="listbox"`).

**Smale Viewports (~360–700px):** Ab <480px bricht die Header-Zeile via bestehendes `flex-wrap:wrap` in zwei Zeilen: Label+Textlink Zeile 1, „Sammlungen verwalten…" Zeile 2 rechts. Der Chevron-Button schrumpft auf 14×14, padding-right am input bleibt 32px (passt auch bei 14px Icon mit 4px right). Das ist verträglich, weil der input ohnehin 100% breit ist.

### Verworfene Alternative

**„Beide Buttons als Icon-Only-Dropdown"**: Ein `⋯`-Menü-Button rechts, der „Sammlungen verwalten" und „Schlagwörter & Zuordnung" als Menu-Items öffnet. **Verworfen**, weil (a) die Schlagwort-Funktion mit Zähler (N) eine **häufig genutzte** Sekundäraktion ist, die nicht hinter einem Hamburger verschwinden darf — Carbon Design System zeigt, dass kontextuelle Primäraktionen immer sichtbar bleiben; (b) der Zähler `(N)` als Badge im Icon-Button verloren geht; (c) Alex' Kernproblem („man sieht nicht, was man da machen kann") würde verschärft.

---

## 2. Visuelle Unterscheidung: Sammlungs-Treffer vs. Themen-Impulse

### Token-Zuordnung (ohne neue Farben, nur bestehende Variablen)

| Element | Rahmen | Füllung | Text | Präfix-Symbol |
|---|---|---|---|---|
| **Direkter Treffer** (Dropdown-Option „+ Zombies · Tag: zombie") | `1px solid var(--border-light)` (bestehend, listbox-option) | `transparent` bzw. `var(--bg-hover)` bei Hover | `var(--text-main)` 0.85rem | Keins — bleibt wie heute (reine Text-Option mit Meta-Span) |
| **Themen-Impuls-Chip** (suggestionsRow) | `1px dashed var(--collection-suggest-border)` (bestehend!) | `var(--collection-suggest-bg)` (bestehend) | Name: `var(--collection-suggest-fg)` 600, Grund: `var(--collection-suggest-sub-fg)` 0.74rem | **Neu:** Mini-SVG ⚡ (Blitz, 12×12, `var(--collection-suggest-sub-fg)`) vor dem Namen — signalisiert „Vorschlag, noch nicht zugeordnet" |

Der **entscheidende visuelle Unterschied** liegt im gestrichelten Rahmen (dashed vs. solid) — das ist bereits angelegt und muss nur konsequent gehalten werden. Das ⚡-Präfix ist eine zusätzliche semantische Klammer: „Hier kannst du etwas entdecken" vs. „Hier wählst du etwas aus."

### Aufklapp-Status „Beispiel-Filme ▾"

- **Chevron-Zustand:** Kleiner ▾-Pfeil (12×12 SVG) rechts neben dem Schlagwort-Namen im `.mw-keywords-row`, `aria-expanded` am aufklappbaren Container. Rotation 0° → 180° bei offen (gleiche Transition wie Picker-Chevron, 0.15s ease).
- **Ladezustand:** Kein Spinner (würde Layout springen lassen). Stattdessen: eine einzige Textzeile `Filme werden geladen…` (0.78rem, `var(--text-muted)`, font-style:italic) in der Aufklapp-Zone, die nach erfolgreichem Request durch die Film-Liste ersetzt wird. Bei Fehler: `Filme konnten nicht geladen werden.` (gleiche Zeile, Farbe wechselt nicht — kein Rot-Alarm für ein optionales Feature).
- **aria-expanded** sitzt am Button/Zeilen-Container, nicht am Chevron-SVG selbst (SVG ist dekorativ, `aria-hidden="true"`).

---

## 3. Inline-„Beispiel-Filme"-Liste

### (a) Im Schlagwort-Dialog (#collections-keywords-dialog)

Der Dialog-Body scrollt bereits (`.mw-collections-manage-list`). Die Aufklappung erscheint **innerhalb** der `.mw-keywords-row` — nach der bestehenden Zeile `.mw-keywords-row-top` kommt ein neuer Block `.mw-keywords-examples` (collapsed per default, `display:none`, bei `aria-expanded="true"` → `display:block`).

**Darstellung:** 6–8 Einträge als **einfache einzeilige Textliste** — `Titel (Jahr)`, 0.78rem, `var(--text-muted)`, Zeilenabstand 4px. **Keine Mini-Poster-Thumbnails** — Begründung: (a) jedes Poster wäre ein zusätzlicher TMDb-Image-Request (Faktenpaket: 0 Requests ohne Klick ist Pflicht, aber auch nach Klick sollte die Bandbreite moderat bleiben); (b) Poster in 32×48px sind auf 740px-Dialogbreite visuell verrauscht und lenken vom eigentlichen Zweck ab (Zuordnung entscheiden, nicht Film-Cover browsing); (c) Letterboxd/TMDb nutzen Poster in Kontexten, wo der Film selbst das Produkt ist — hier ist der Film nur Beleg für die Tag-Qualität.

**Max-Höhe & Scrollzone:** `max-height:160px` (passt ~6 Einträge), `overflow-y:auto` **nur für diesen Block**. Doppel-Scrollbalken vermeiden: Der Aufklapp-Block liegt innerhalb des Dialog-Bodys, und sein eigener Scrollbar ersetzt den Dialog-Scrollbar nur lokal. In der Praxis heißt das: Wenn die Aufklappung offen ist, hat `.mw-keywords-examples` `overflow-y:auto; max-height:160px`, und der Dialog-Body scrollt weiter — es gibt keinen zweiten sichtbaren Scrollbar, weil die 160px-Zone klein genug ist, um innerhalb des sichtbaren Dialogbereichs zu bleiben. **Layout-Springen vermeiden:** Die `.mw-keywords-row` hat kein `transition:height` (zu teuer), aber der Aufklapp-Block wird per `display:none` → `display:block` ohne Animation eingeblendet — das ist akzeptabel, weil die Row ohnehin nur局部 ist und der Dialog-Body an der Stelle nicht springt, sondern die nachfolgenden Rows nach unten schiebt (normales Reflow-Verhalten, kein Jump).

### (b) Im Regel-Editor (Suchtreffer)

Hier rate ich zur **bewussten Beschränkung:** „Beispiel-Filme ▾" gibt es **nur im Schlagwort-Dialog**, nicht im Regel-Editor. Begründung: Der Regel-Editor arbeitet mit flachen Pill-Zeilen (`.mw-rules-suggest-pill`, 0.78rem, dashed border) — eine Aufklappung unter jeder Pille würde die ohnehin kompakte Suchtreffer-Ansicht in einen Mini-Dialog verwandeln, der visisch und technisch (verschachtelte Scrollzonen) überfordert. Stattdessen: Wenn ein Nutzer im Regel-Editor unsicher ist, was ein Schlagwort bedeutet, kann er über den Recherche-Link (siehe §4) auf TMDb wechseln. Das ist eine bewusste Vereinfachung, kein fehlendes Feature.

---

## 4. Regel-Editor-Hilfszeile + Recherche-Links

### Platzierung

**Eine Zeile UNTER dem `<details>`-Summary** (also nach `.mw-collections-rules-summary`, vor `.mw-collections-rules-body`), als `.mw-rules-help-row`: `display:flex; flex-wrap:wrap; align-items:center; gap:8px; font-size:0.78rem; color:var(--text-muted);`. Inhalt: „Schlagwörter auf TMDb oder Google suchen, dann hier als Regel übernehmen." + zwei Textlinks:

- `Auf TMDb suchen ↗` → `https://www.themoviedb.org/search` (neuer Tab, `target="_blank"`, `rel="noopener"`)
- `Auf Google suchen ↗` → `https://www.google.com/search?q=...` (ggf. mit vorbefülltem Query aus dem letzten Suchbegriff)

**Stilistik:** Exakt wie „FSK suchen ↗" — Textlink in `var(--text-muted)`, Hover `var(--primary)`, ↗-Glyphe (Unicode U+2197, kein SVG-Ballast). `text-decoration:underline` nur bei Hover (nicht persistent — dezent). `aria-describedby` am Suchfeld verweist auf diese Hilfe-Zeile (ID z.B. `rules-help-row`), damit Screenreader den Kontext vorlesen.

### Visuelle Einordnung

Die Hilfe-Zeile liegt **innerhalb** des `<details>` (nach dem Summary), nicht außerhalb — sie erscheint also erst, wenn der Nutzer den Regel-Editor aufklappt. Das hält die geschlossene Ansicht sauber und zeigt die Hilfe genau dann, wenn sie gebraucht wird. Padding: `8px 0` (kein eigener Hintergrund, kein eigener Rahmen — reiner Text auf `var(--collection-surface-bg)` des Details-Panels).

---

## 5. A11y / Tastatur / Kontrast

### Combobox-ARIA

- `input.mw-collections-input`: `role="combobox"`, `aria-expanded="false|true"`, `aria-controls="<listbox-id>"`, `aria-haspopup="listbox"`, `aria-autocomplete="list"`.
- Chevron-Button: `tabindex="-1"`, `aria-label="Sammlungen anzeigen"`, `aria-expanded` wird synchron zum input gesetzt (oder entfällt ganz am Button, wenn er `tabindex="-1"` hat — dann reicht `aria-expanded` am input).
- Listbox: `role="listbox"`, `id` matching `aria-controls`.
- Optionen: `role="option"`, aktive Option `aria-selected="true"`.

### Impuls-Chips (Vorschlagszeile)

Jeder `.mw-collection-suggest-chip` bekommt `role="button"` (falls nicht schon vorhanden) und `aria-label="Schlagwort-Vorschlag: <Name> — öffnet Zuordnungsfenster"`. Der ⚡-SVG-Prefix: `aria-hidden="true"`.

### Kontrast-Pflichtmatrix (NEUE Textpaare, in allen 5 Themes zu messen)

| Paar | Tokens | Ziel ≥ 4.5:1 |
|---|---|---|
| Impuls-Chip Name (⚡-Prefix) | `var(--collection-suggest-sub-fg)` on `var(--collection-suggest-bg)` | Muss in deep-space, nordic-slate, amber-warmth, apple-black, superfood-light ≥ 4.5:1 sein |
| Hilfe-Zeile Regel-Editor | `var(--text-muted)` on `var(--collection-surface-bg)` | Bestehend, aber prüfen — `--text-muted` ist oft ~0.6 opacity oder ein Grau, das auf Surface-BG knapp wird |
| „Filme werden geladen…" | `var(--text-muted)` on `var(--bg-card)` (keywords-row) |同上 |
| Recherche-Links (Hover) | `var(--primary)` on `var(--collection-surface-bg)` | Bestehend — prüfen, ob `--primary` auf `--collection-surface-bg` in allen 5 Themes ≥ 4.5:1 erreicht |
| Chevron-Icon | `var(--text-muted)` on `var(--bg-input)` | Muss ≥ 3:1 für non-text (WCAG 2.1 SC 1.4.11) sein; besser ≥ 4.5:1 |

**Prüfhinweis:** `--collection-suggest-sub-fg` ist als `var(--text-muted)` definiert (Z.5909). In `theme-superfood-light` ist `--collection-suggest-border: var(--primary)` überschrieben, aber `--collection-suggest-sub-fg` nicht — es bleibt `var(--text-muted)`. Das muss im Bauplan gegen `--collection-suggest-bg: #ffffff` (superfood-light) gemessen werden: `--text-muted` auf Weiß ist häufig ~5:1 (gut), aber in `deep-space` (dunkles Theme) könnte `--text-muted` auf `--collection-suggest-bg` (dort vermutlich ein Dunkelgrau) knapp werden. **Konkret messen lassen.**

### Fokus-Ring

Bestehender Präzedenz (Z.5941): `outline:2px solid var(--artwork-focus-ring, var(--primary)); outline-offset:2px`. Gilt für Chips, Buttons, Pills. **Neu ergänzt um:** Chevron-Button (wenn er `tabindex="-1"` hat, braucht er keinen eigenen Fokus-Ring — Fokus bleibt am input), Impuls-Chip mit ⚡-Prefix (erbt bestehende Regel), Aufklapp-Button im Keywords-Dialog (`.mw-keywords-row` als Button oder `role="button"` mit `tabindex="0"` → braucht Fokus-Ring nach obigem Muster).

### forced-colors

Bestehender Block (Z.5942) deckt Chips, Buttons, Pills, Dialog. **Ergänzen um:** `.mw-keywords-examples` (Beispiel-Filme-Block), `.mw-rules-help-row` (Hilfszeile mit Links), den Chevron-Button am Picker-Input. Alle mit `border:1px solid ButtonText; forced-color-adjust:auto` — bzw. bei reinen Textelementen (Hilfe-Zeile, Beispiel-Filme) reicht `forced-color-adjust:auto` ohne Border.

---

## 6. Unsicherheiten & Prüfhinweise für den Bauplan

Folgendes kann ich ohne Browser-Screenshot und ohne laufendes Frontend **nicht** abschließend beurteilen:

1. **Exakte Wizard-Spaltenbreite.** Das Faktenpaket nennt ~360–700px, aber die tatsächliche Breite der rechten Wizard-Spalte im Standard-Fenster (1440px, 1280px, 1024px) ist mir nicht verifiziert. **Prüfen:** Bei 360px Breite muss die Header-Zeile `Label | Textlink ↗ … Verwalten…` noch passen — ggf. bricht der Textlink in eine zweite Zeile. Breakpoint empirisch im Handtest bei 360px, 480px, 700px bestimmen.

2. **Dialog-Höhe auf kleinem Notebook.** Der Keywords-Dialog ist `width:min(740px,94vw)`, aber die Höhe ist nicht explizit begrenzt (`.mw-collections-manage-list` scrollt). Wenn bei 13"-Notebooks (ca. 700–800px Viewport-Höhe) der Dialog fast den gesamten Screen einnimmt und dann noch eine Beispiel-Filme-Aufklappung (160px) dazukommt: **Prüfen**, ob die Aufklappung noch im sichtbaren Dialog-Bereich liegt oder ob der Nutzer doppelt scrollen muss (Dialog-Body + Examples-Zone). Ggf. `max-height` des Dialogs auf `min(80vh, 600px)` setzen und `overflow-y:auto` am Dialog-Body belassen.

3. **Chevron-Button und input-Padding bei sehr langen Collection-Namen.** Wenn ein ausgewählter Chip `.mw-collection-chip` sehr lang ist (z.B. „Die besten Sci-Fi-Serien der 2020er Jahre"), könnte die chipsList-Zeile die Combobox-Zeile optisch bedrängen. **Prüfen:** `max-width` am Chip + `text-overflow:ellipsis` (ist bereits angelegt, Z.5436–5439) — aber ob das bei 3–4 langen Chips in einer Zeile reicht.

4. **`--text-muted`-Kontrast in `deep-space` auf `--collection-surface-bg`.** Das ist der heikelste Kontrastpunkt. Ohne die exakten Hex-Werte der deep-space-Theme-Variablen zu kennen, kann ich nicht garantieren, dass 4,5:1 erreicht wird. **Bauplan muss alle 5 Themes × alle neuen Textpaare automatisiert messen** (das bestehende Test-Setup parsed Hex/RGB, also ist die Infrastruktur da).

5. **⚡-SVG-Prefix in forced-colors.** Das 12×12 Inline-SVG muss in forced-colors entweder verschwinden (`forced-color-adjust:auto` macht es ggf. unsichtbar) oder als `currentColor` mit `ButtonText` dargestellt werden. **Prüfen im Windows High Contrast Mode.**

6. **Tab-Reihenfolge bei offener Beispiel-Filme-Liste.** Wenn die Aufklappung offen ist: Soll Tab in die Film-Liste führen? Meine Empfehlung: **Nein** — die Film-Liste ist rein informativ, nicht interaktiv (keine klickbaren Elemente, nur Text). `tabindex` bleibt an den übergeordneten Buttons. Esc schließt die Aufklappung (nicht den Dialog). Das muss im Bauplan gegen die bestehende Dialog-Tastaturfalle geprüft werden (Esc darf nicht den Dialog schließen, wenn nur die Aufklappung offen ist).

---

## Präzedenzfälle (Referenz-Pflicht)

1. **Carbon Design System (IBM) — Combobox-Pattern:** Expliziter ▾-Button rechts im Feld, `aria-expanded` am Input, Chevron-Rotation bei offen. **Übernommen:** Chevron-Button als separates Element im Input, Rotation, ARIA-Logik. **Bewusst ignoriert:** Carbon's Multi-Select-Variante mit Checkboxen im Dropdown — zu schwer für unseren Anwendungsfall (Faktenpaket bestätigt: „Anti-Pattern: schweres Multi-Checkbox-Modal").

2. **Linear / Notion — Themen-Impuls-Chips:** Max. 2–3 Chips als „Vorschläge, basierend auf X" mit gestricheltem Rahmen und einem kleinen Icon-Präfix. **Übernommen:** Begrenzung auf 3 Chips, gestrichelter Rahmen als Unterscheidungsmerkmal, Icon-Präfix (⚡). **Bewusst ignoriert:** Linears animierte Einblendung der Chips (zu aufwändig für unseren statischen CSS-Ansatz).

3. **Letterboxd / TMDb — Beispiel-Filme als Textliste:** Letterboxd zeigt Filmtitel + Jahr als kompakte Textzeilen unter Tags. **Übernommen:** „Titel (Jahr)"-Format, 0.78rem muted, max. 6–8 Einträge. **Bewusst ignoriert:** TMDbs Poster-Thumbnails (siehe §3 — Bandbreite/Visuelles Rauschen vs. Nutzen).

---

## Zusammenfassung der verworfenen Varianten

| Variante | Verworfengrund |
|---|---|
| Icon-Only-⋯-Menü für beide Aktionen | Verschlimmert Alex' Kernproblem („man sieht nicht, was man da machen kann") |
| Mini-Poster-Thumbnails für Beispiel-Filme | Extra TMDb-Requests, visuelles Rauschen, kein Mehrwert für Zuordnungs-Entscheidung |
| Beispiel-Filme auch im Regel-Editor | Überlädt die kompakte Pill-Ansicht, verschachtelte Scrollzonen |
| Automatische Vorab-Ladung der Film-Listen | Verletzt 0-Requests-Pflicht ohne Klick (Faktenpaket) |
| `oklch()`/`color-mix()` für neue Farbnuancen | Hart verboten durch CSS-Parser-Tests (Hex/RGB only) |
| Neuer CSS-Farbtokens ohne Theme-Matrix | Jedes neue Color-Token muss in 5 Themes definiert werden — besser bestehende Variablen wiederverwenden |
