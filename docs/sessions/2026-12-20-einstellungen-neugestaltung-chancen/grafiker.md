# [grafiker] — Rohoutput Chancen-Rückkanal 2026-12-20

## Vorbemerkung: Gelesene Stellen

Gezielt gelesen (alle innerhalb Worktree `feat-settings-redesign`):
- `docs/frontend-trust-redesign-audit.md` (406 Zeilen, vollständig)
- `gui/static/index.html` Zeilen 1240–1399 (Tab-Navigation + Zone 1), 1380–1479 (Zone 2 + Emby-Block), 1600–1799 (Tab 3 + Tab 4 + Papierkorb/Update), 1860–1919 (Save Bar + Duplicate-Modal), 2380–2554 (Confirm-Dialog + Folder-Picker + Login)
- `gui/static/style.css` Zeilen 6060–6199 (Save-Bar, Zonen, Mount-Karten, Speicherziel-Karten, Kategorien, Picker-CSS)
- `gui/static/app.js` Zeilen 905–938 (Theme-Autosave), 7580–7620 (Tab-Umschalt + hidden="until-found"), 7713–7761 (Confirm-Dialog-Promise), 7785–7808 (beforematch-Listener), 8670–8719 (Mount-Card-Renderer), 8970–9029 (Storage-Target-Card), 9170–9219 (NAS-Test-Renderer), 9990–10029 (Save-POST + Feedback)

---

## 1. Stolpersteine für Alltag & Handtest

### 1.1 Zwei-Klassen-Speichern: Sofort-Speichern vs. Sticky-Leiste

**Beobachtung:** Das Farbthema (`settings-app-theme`) speichert atomar über einen eigenen `POST`-Pfad sofort (`app.js:905–936`), mit eigenem „✓ Gespeichert"-Chip (`index.html:1621`), der nach 1,8 s wieder verschwindet. Alle übrigen Einstellungen (Pfade, Emby, Papierkorb, Passwort, Monitor-Schwellen) laufen über die Sticky-Save-Bar (`index.html:1867–1876`) mit „Verwerfen" + „Einstellungen speichern".

**Stolperstein:** Der Nutzer sieht im Reiter „Verarbeitung & Ansicht" **zwei parallele Save-Paradigmen** ohne expliziten Hinweis, warum das Thema anders behandelt wird. Der Hilfstext „Änderungen werden direkt übernommen und gespeichert" (`index.html:1612`) erklärt zwar das Thema — aber wer aus dem Reiter heraus die Save-Bar am viewport-bottom sieht, könnte meinen, das Theme müsse ebenfalls über „Einstellungen speichern" persistent gemacht werden. Umgekehrt: Wer in „Dienste & Verbindungen" den Emby-Key ändert und dann in „Verarbeitung & Ansicht" das Theme wechselt, sieht „✓ Gespeichert" und könnte glauben, **alles** sei gespeichert — während die Emby-Änderung noch ungesaved in der Dirty-Bar hängt.

**Prüfhinweis:** Handtest-Sequenz: (1) Emby-URL ändern → (2) in Tab 3 Theme wechseln → (3) beobachten, ob der „✓ Gespeichert"-Chip das Verständnis der Dirty-Bar untergräbt. Ggf. Mikro-Kopie: „Farbthema wird sofort angewendet · übrige Änderungen unten speichern."

**Präzedenzfall:** macOS Systemeinstellungen speichern sofort pro Widget (kein globaler Save-Button); Synology DSM Hybrid-Share-Wizard hat einen globalen „Übernehmen"-Button, bei dem Theme-Sofort-Speichern als explizite Ausnahme markiert ist. Letzteres wäre die übertragbare Pattern-Idee: eine einzeilige Kontext-Anmerkung über dem Theme-Dropdown.

### 1.2 Status-Glyphen: ✓/⚠/✕ als Unicode-Zeichen statt Lucide-SVG

**Beobachtung:** Die Mount-Status-Chips (`app.js:8676–8678`) verwenden Unicode-Zeichen:
- `"✓ Beschreibbar"` (U+2713 CHECK MARK)
- `"⚠ Nur lesbar"` (U+26A0 WARNING SIGN)
- `"✕ Kein Zugriff"` (U+2715 MULTIPLICATION X)

Ebenso: NAS-Test-Zeilen (`app.js:9191` „✓"/„✕"), Speicherziel-Status (`app.js:8984` „✓ Aktiv" / „○ Pausiert"), Entfernen-Button (`app.js:9017` „✕ Entfernen"), Save-Feedback (`app.js:10005` „✓ Einstellungen erfolgreich gespeichert.").

**Designsprachen-Spannung:** Das Audit (`frontend-trust-redesign-audit.md:128`) sagt: „Lucide-Stil als Zielrichtung; bevorzugt inline/static SVGs." Die ✓/⚠/✕-Zeichen sind **technisch keine Emojis** (sie haben keine Farbvariante in den meisten Fonts), aber sie wirken auf vielen Systemen (Apple Color Emoji, Noto) als Emoji-ähnliche Glyphen und rendern je nach OS/Browser unterschiedlich breit. Auf einem NAS-Viewport mit 1280 px ist der vertikale Versatz zwischen dem zentrierten ✓ und dem umgebenden Pill-Chip bei kleinen Font-Größen (0.74 rem = ~11.8 px) potenziell sichtbar.

**Bewertung:** Dies ist **kein harter Bruch** — das Audit verlangt „Symbol+Text" für Status, und Text ist vorhanden. Aber es ist eine **visuelle Inkonsistenz** zum sonstigen Lucide-Inline-SVG-Set (alle Buttons, Browse-Icons, Lock/Log-out/Save-Icons sind SVG). Ein Handtest auf dem NAS-Bildschirm (nicht Retina) zeigt möglicherweise, dass die ✓-Glyphen auf 11,8 px-Chips unscharf oder zu klein wirken.

**Empfehlung (Quick Win, siehe §2):** Langfristig Lucide-Inline-SVGs (`check`, `alert-triangle`, `x`) in gleicher 12×12-Größe wie die umgebenden Lucide-Icons. Kurzfristig: auf dem 1280px-Viewport prüfen, ob die Chips visuell „sauber" sitzen.

### 1.3 Theme-<option>-Emojis im nativen Select

**Beobachtung:** `index.html:1615–1619` listet die Themes mit Emoji-Präfix:
```
🌌 Deep Space (Standard)
🏔️ Nordic Slate (Kühles Anthrazit)
🍂 Amber Warmth (Gemütliches Braun)
🍎 Apple Obsidian (MacBook Pro Schwarz)
🌸 Superfood Light (Sagenhaft Fruchtig)
```

**Designsprachen-Spannung:** Das Audit (`frontend-trust-redesign-audit.md:59`) sagt explizit: „Glow- und Light-Cone-Effekte und **Emoji-Icons** in Navigation, Buttons und Ueberschriften muessen zuruecktreten." Die Option-Emojis sind in einem nativen `<select>` technisch schwer durch SVGs zu ersetzen (Custom-Dropdown wäre ein eigener Umbau). Aber die Emojis stehen hier **im einzigen verbliebenen Settings-Bereich mit sichtbaren Emojis** — der Rest der App ist komplett Lucide-SVG.

**Pragmatische Einordnung:** Native `<select>`-Optionen können keine SVGs enthalten. Ein Custom-Dropdown (ARIA-Listbox) wäre ein eigener Baustein, der nicht „einfach nebenbei" passiert. Zwei realistische Optionen: (a) Emojis entfernen und durch Text-Präfixe ersetzen („Deep Space — Standard"), (b) belassen, weil es ein isolierter, nativer Kontrollbereich ist. Ich markiere das als **beobachtete Abweichung**, nicht als Blocker.

### 1.4 z-index-Hierarchie: 1000010 als Ausreißer

**Beobachtung:** Die gelesene z-index-Landschaft in `style.css`:
| Element | z-index |
|---|---|
| `.mw-settings-save-bar` | 20 |
| Diverse Modals (`.mw-modal-overlay`) | 1000 |
| Onboarding | 10000 |
| `#modal-folder-picker` | **1000010** |
| Unbenannt (style.css:2728) | 1000000 |
| `#login-screen` (inline) | 9999999 |

**Stolperstein:** Der Folder-Picker bei `z-index: 1000010` (`style.css:6086`) liegt **fünf Zehnerpotenzen** über den normalen Modals (1000) und nur unter dem Login-Screen. Das ist funktional begründet (Picker muss über allem liegen, auch über eventuell offenen Confirm-Dialogen), aber es ist ein **architektonischer Hotfix-Wert** — kein durchdachtes Ebenen-System. Wenn künftig ein Tooltip oder eine Notification über dem Picker liegen müsste, ginge das nur mit `1000011+`.

**Empfehlung:** Kein sofortiger Umbau, aber als Merkposten: Ein kommentiertes z-index-Register (z. B. CSS-Custom-Properties `--z-modal`, `--z-picker`, `--z-login`) würde zukünftige Kollisionen vermeiden.

### 1.5 `<dialog>` Focus-Management im Confirm-Dialog

**Beobachtung:** `openSettingsConfirmDialog` (`app.js:7713–7761`) nutzt `dlg.showModal()` — das ist korrekt und erzeugt einen nativen Focus-Trap. Aber: Es wird **kein expliziter Initialfokus** gesetzt. `showModal()` fokussiert standardmäßig das `<dialog>`-Element selbst, nicht den Cancel- oder OK-Button.

**Stolperstein:** Tastatur-Nutzer landen auf dem Dialog-Container statt auf einem Button. Screen-Reader-Nutzer hören „Bestätigung, Dialog" aber der erste Tab-Stop ist unklar. Die WAI-ARIA-Praxis für Bestätigungsdialoge empfiehlt Fokus auf der **sicheren Option** (Cancel) oder der primären Aktion (OK), je nach Destruktivität.

**Prüfhinweis:** Handtest mit Tab-Taste nach Dialog-Öffnung: Wo landet der Fokus? Wenn nicht auf „Abbrechen" (sichere Option bei destruktiven Aktionen wie „Speicherziel entfernen"), wäre ein `cancelBtn?.focus?.()` nach `showModal()` ein einfacher Fix.

### 1.6 `hidden="until-found"` + beforematch: Browser-Abdeckung

**Beobachtung:** Die inaktiven Tab-Panels tragen `hidden="until-found"` (`index.html:1386, 1608, 1688`), und `app.js:7795–7799` registriert `beforematch`-Listener, die den Tab bei Cmd+F-Treffer aktivieren.

**Stolperstein:** `hidden="until-found"` ist eine HTML-Spec-Erweiterung (Chrome 125+, Safari 18.4+). Auf älteren Browsern wird das Attribut als unbekanntes Attribut ignoriert — das Panel wäre dann **sichtbar** statt hidden, weil das CSS `.hidden { display: none }` durch das JS-timing-basierte `removeAttribute("hidden")` korrekt funktioniert, aber das `until-found`-Verhalten (automatisches Aufdecken bei Suche) fehlt. Der beforematch-Listener ist der Fallback für Browser, die das Attribut kennen, aber **nur Chrome und Edge** haben currently volle `beforematch`-Unterstützung (Stand Mitte 2026: Safari experimentell).

**Einordnung:** Kein Bug, aber ein **Progressive-Enhancement-Merkposten**. Auf Safari/Firefox funktioniert Cmd+F in den Settings nur, wenn der Nutzer manuell durch die Tabs klickt. Das ist akzeptabel, sollte aber im Handtest-Protokoll als bekannte Einschränkung vermerkt sein.

### 1.7 Zone 3 „Was sieht dein Medienserver?" — conditional visibility

**Beobachtung:** Zone 3 trägt die Klasse `hidden` (`index.html:1341`: `<section ... class="mw-settings-zone hidden" ...>`). Sie wird vermutlich nur bei aktiviertem Emby-Medienserver eingeblendet.

**Stolperstein:** Wenn der Nutzer in Tab 1 („Ordner & Bibliothek") arbeitet, aber in Tab 2 noch keinen Medienserver gewählt hat, ist Zone 3 unsichtbar — ohne dass ein Leerzustand oder Hinweis erklärt, warum. Ein kurzer dezentler Hinweis („Sobald du in „Dienste & Verbindungen" einen Medienserver wählst, erscheint hier die Pfad-Übersetzung.") wäre im Sinne des Audit-Prinzips „Technische Begriffe werden uebersetzt" (`frontend-trust-redesign-audit.md:53`).

### 1.8 Hardcoded-Farben im Passwort-Block

**Beobachtung:** `index.html:1697` enthält `style="color: #ef4444;"` für „Ungeschützt", `index.html:1711` `style="color: #10b981;"` für Erfolg. Diese Hex-Werte sind **nicht** über CSS-Custom-Properties gekapselt und umgehen damit das Theme-System.

**Designsprachen-Spannung:** Das Audit (`frontend-trust-redesign-audit.md:142–143`) fordert Design Tokens für Statusfarben. Die Hardcoded-Werte funktionieren visuell nur, weil `#ef4444` und `#10b981` zufällig in allen 5 Themes ähnlich aussehen. Im Superfood-Light-Theme (heller Hintergrund) wäre `#10b981` als grüne Erfolgsmeldung möglicherweise kontrastarm.

**Prüfhinweis:** Kontrastcheck `#10b981` auf hellem Hintergrund (Superfood Light: `--bg-card` vermutlich > #f0f0f0) — das sind nur ~3.9:1, unter WCAG-AA 4.5:1 für normalen Text. **Bitte im bestehenden Theme-CSS prüfen, ob die Variable `--success` oder `--collection-badge-synced-fg` hier eingesetzt werden sollte.**

---

## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)

### 2.1 Theme-Autosave: Kontextzeile statt stilles „✓ Gespeichert"

**Vorschlag:** Unter dem Theme-Dropdown eine einzeilige, statische Anmerkung: „Das Farbthema wird sofort übernommen. Übrige Einstellungen unten mit „Einstellungen speichern" sichern." — einmalig sichtbar, kein dynamischer Chip. Das eliminiert die Zwei-Klassen-Verwirrung ohne Strukturumbau.

**Begründung:** Entspricht dem Audit-Prinzip „Konsequenzklarheit" (`frontend-trust-redesign-audit.md:49`). Der Nutzer versteht auf einen Blick, welche Aktion welchen Speicherauslöser hat.

### 2.2 Leerzustand für Zone 1 ohne Docker

**Beobachtung:** Die Mount-Karten-Sektion (`index.html:1258`) trägt `mw-docker-only-block hidden` — sie erscheint nur unter `body.runtime-docker`. Ohne Docker fehlt ein Hinweis, dass die eingebundenen Laufwerke eine Docker-spezifische Ansicht sind.

**Vorschlag:** Ein einziger Satz als dezentrale Note unter der Zone-1-Überschrift, wenn `!runtime-docker`: „Die Ansicht der eingebundenen Laufwerke ist nur in der Docker-Version verfügbar." — oder die Zone komplett ausblenden und nur Inbox/Outbox/Import-Quellen zeigen (was vermutlich ohnehin passiert, aber der Nutzer sieht dann nur Zone 2 + 3 ohne zu wissen, dass Zone 1 existiert).

### 2.3 Fokusring-Konsistenz am Save-Bar-Button

**Beobachtung:** Der „Einstellungen speichern"-Button (`index.html:1874`) hat `class="btn btn-accent btn-lg"` mit Inline-Style `display: inline-flex; align-items: center; gap: 8px;`. Die CSS-Klasse `.mw-storage-browse-btn:focus-visible` (`style.css:6161`) hat einen `outline: 2px solid var(--artwork-focus-ring, var(--primary))`, aber der Save-Button selbst hat keinen expliziten `:focus-visible`-Ring in den gelesenen CSS-Blöcken.

**Vorschlag:** Ein globaler `.btn-accent:focus-visible { outline: 2px solid var(--artwork-focus-ring, var(--primary)); outline-offset: 2px; }` — falls nicht bereits vorhanden — wäre ein 2-Zeilen-Quick-Win für Tastatur-Nutzer.

**Prüfhinweis:** Bitte in `style.css` prüfen, ob `.btn-accent:focus-visible` oder `.btn:focus-visible` bereits existiert (nicht im gelesenen Ausschnitt gefunden, aber möglicherweise außerhalb von 6060–6199).

---

## 3. Spätere Ausbaustufen

### 3.1 Einstellungs-Dashboard: Konfigurations-Health-Check

**Idee:** Ein kompakter „Status deiner Einrichtung"-Block am Anfang von Tab 1, der in 4–5 Zeilen zeigt:
- ✓ NAS-Ziel konfiguriert & beschreibbar
- ✓ Emby verbunden (letzte Sync: vor 2 Min.)
- ⚠ TMDb-Key fehlt (wird für Cover-Download benötigt)
- ✕ Inbox-Pfad nicht beschreibbar

**Designsprachen-Begründung:** Entspricht direkt dem Audit-Flow „Erstkonfiguration" (`frontend-trust-redesign-audit.md:203–221`): „Sind Lese-/Schreibrechte sichtbar pruefbar?" — ein Health-Dashboard macht den Konfigurationszustand auf einen Blick scannbar, ohne dass der Nutzer alle 4 Tabs durchklicken muss.

**Umsetzbarkeit:** Die Einzel-Ergebnisse liegen bereits vor (Mount-Status, NAS-Test, Emby-Test-Result). Es wäre ein reiner Aggregations-Renderer.

### 3.2 Self-Service-Diagnose: „Warum sieht Emby diesen Ordner nicht?"

**Idee:** In Zone 3 (Medienserver-Pfad-Übersetzung) bei rot markierten Pfaden ein Button „Diagnose starten", der den Pfad Schritt für Schritt auflöst: Container-Pfad → Mount-Quelle → Host-Pfad → Emby-Pfad, mit ✓/✕ an jeder Stufe.

**Designsprachen-Begründung:** Entspricht dem Audit-Prinzip „Technische Begriffe werden uebersetzt" und dem Flow „NAS / pCloud / rclone Sync" (`frontend-trust-redesign-audit.md:263–270`): „Verbindungstest und Schreibtest" — die Diagnose würde nicht nur „rot/grün" zeigen, sondern den **genauen Punkt** benennen, an dem die Pfad-Übersetzung scheitert.

### 3.3 Sticky-Save-Bar mit ungeöffneten Tab-Hinweis

**Idee:** Wenn die Dirty-Bar sichtbar ist, aber der Nutzer in einem anderen Tab als dem der Änderung ist, ein dezenter Text: „Änderungen in „Dienste & Verbindungen" — jetzt speichern oder später." — verhindert, dass der Nutzer die Bar sieht, aber nicht weiß, wo die Änderung war.

---

## 4. Designsprachen-Audit: Beobachtete Abweichungen

| Beobachtung | Audit-Regel | Einordnung |
|---|---|---|
| ✓/⚠/✕ als Unicode-Glyphen in Status-Chips (`app.js:8676–8678`) statt Lucide-SVGs | „Lucide-Stil als Zielrichtung" (Audit:128) | **Beobachtete Abweichung** — funktional korrekt (Symbol+Text erfüllt), visuell inkonsistent zum Lucide-Rest. Kein harter Bruch, aber ein Kandidat für spätere Vereinheitlichung. |
| Theme-Emojis 🌌🏔️🍂🍎🌸 im `<select>` (`index.html:1615–1619`) | „Emoji-Icons muessen zuruecktreten" (Audit:59) | **Isolierte Abweichung** — nativer `<select>` erlaubt keine SVGs; pragmatisch akzeptabel, aber der einzige sichtbare Emoji-Rest in den Settings. |
| `z-index: 1000010` für Folder-Picker (`style.css:6086`) | Kein explizites z-index-System im Audit | **Architektonischer Merkposten** — kein Regelbruch (Audit erwähnt z-index nicht), aber ein Hotfix-Wert ohne Ebenen-System. |
| Hardcoded `#ef4444` / `#10b981` im Passwort-Block (`index.html:1697, 1711`) | „Statusfarben semantisch definieren" (Audit:142) | **Beobachtete Abweichung** — umgeht das Token-System. Kontrastproblem im Light-Theme möglich (siehe §1.8). |
| `✕ Entfernen` als Button-Text (`app.js:9017`) | „Buttons sollen Verb + Objekt nennen" (Audit:296) | **Beobachtete Abweichung** — „Entfernen" allein ist Verb ohne Objekt. Besser: „Speicherziel entfernen" oder „Ziel entfernen". |

**Keine Abweichung** (bewusst bestätigt):
- Status nie nur über Farbe: ✓ alle Chips haben Text-Label.
- Matte Flächen, 1px-Haarlinien: ✓ `.mw-mounted-root-card`, `.mw-storage-target-card`, `.mw-settings-zone` nutzen durchgehend `border: 1px solid var(--border-light)` und `background: var(--bg-card)` — keine Glassmorphism-, Glow- oder Gradient-Effekte.
- `<dialog>` für Neustart/Lösch-Bestätigung: ✓ natives `<dialog>` mit `showModal()` statt Custom-Modal-Overlay — entspricht dem Audit-Ziel „neuer Confirm-Dialog-Standard" (wenn auch in Phase 1 noch nicht geplant, hier bereits umgesetzt).

---

## Referenzen & Präzedenzfälle

1. **Synology DSM 7 — Hybrid-Share-Wizard:** 3-Zonen-Layout (Quelle → Arbeitsordner → Ziel) mit klaren Zonen-Überschriften und dezenter Nummerierung. **Übernomen im gebauten Stand:** Die „1./2./3."-Nummerierung der Zonen in `index.html:1255, 1301, 1342` folgt diesem Muster. **Bewusst ignoriert:** Synology nutzt einen Wizard mit „Weiter"-Button; das Medienwerkzeug bleibt bei der Settings-Seiten-Metapher (alle Zonen auf einer Seite), was für ein Konfigurations-Tool angemessener ist als ein linearer Wizard.

2. **macOS Systemeinstellungen ( Ventura+):** Sidebar-Navigation statt Tabs, Sofort-Speichern pro Widget. **Übernommen:** Sofort-Speichern des Themes als isolierte Ausnahme. **Bewusst ignoriert:** Sidebar-Navigation wäre ein größerer IA-Bruch; die 4-Tab-Struktur ist für die Informationsdichte des Medienwerkzeugs besser geeignet (jeder Tab hat 3–5 Sektionen).

3. **Immich (Self-Hosted Photo Manager) — Admin Settings:** Sticky-Save-Bar mit „Verwerfen" + „Speichern", `aria-live="polite"` für Feedback. **Übernomen:** Das Sticky-Save-Bar-Pattern (`style.css:6070`) mit `role="status"` und `aria-live="polite"` (`index.html:1870`) folgt diesem etablierten Pattern. **Nicht geprüft:** Ob Immich ebenfalls Zwei-Klassen-Speichern hat (Gedächtnis-Referenz, nicht verifiziert).

---

## Offene Fragen & Unsicherheiten [grafiker]

1. **Theme-Sofort-Speichern:** Speichert das Theme über denselben `/api/settings`-Endpoint oder über einen separaten `/api/theme`-Endpoint? (`app.js:905` zeigt `fetch(...)` aber die URL ist im gelesenen Ausschnitt nicht sichtbar.) Wenn separater Endpoint: Zwei-Klassen-Speichern ist architektonisch sauberer als es aussieht. Wenn gleicher Endpoint: Dirty-Bar-Snapshot müsste das Theme ausschließen, sonst wäre es beim „Verwerfen" bereits gespeichert.

2. **`hidden="until-found"` auf Safari < 18.4:** Ist die Browser-Abdeckung für den NAS-Viewport bekannt? Wenn Safari-Nutzer betroffen sind, wäre der `beforematch`-Listener der aktive Fallback — aber nur, wenn Safari `beforematch` unterstützt (experimentell). **Bitte im Handtest-Protokoll als bekannte Einschränkung vermerken.**

3. **Zone 3 Sichtbarkeit:** Wird Zone 3 (`settings-zone-mediaserver-paths`) per JS eingeblendet, wenn Emby aktiv ist? (`index.html:1341` hat `class="... hidden"`). Wenn ja: Fehlt ein Leerzustand-Hinweis für Nutzer ohne Medienserver.

4. **Kontrast `#10b981` in Superfood Light:** Bitte im bestehenden Theme-CSS nachprüfen, ob die Passwort-Erfolgsmeldung (`index.html:1711`) im Light-Theme WCAG-AA-konform ist. Falls nicht: CSS-Variable `--success` statt Hardcoded-Hex einsetzen.

5. **Fokus-Management `<dialog>`:** `showModal()` ohne expliziten `cancelBtn.focus()` — bitte im Handtest mit Tab-Taste prüfen, wo der Fokus nach Dialog-Öffnung landet.

6. **z-index-Register:** Die fünf Zehnerpotenzen-Sprünge (20 → 1000 → 10000 → 1000000 → 1000010 → 9999999) sind funktional, aber nicht dokumentiert. Kein sofortiger Handlungsbedarf, aber ein Merkposten für `ROADMAP.md`.

7. **Unicode-Glyphen vs. Lucide:** Die ✓/⚠/✕-Glyphen sind **nicht** die größte Designsprachen-Abweichung, aber die am häufigsten gerenderten Status-Elemente. Eine spätere Vereinheitlichung auf Lucide-SVGs (`check`, `alert-triangle`, `x`, `circle`) in 12×12 px wäre der konsistente Abschluss.
