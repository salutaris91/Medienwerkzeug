# Markt-, UX- & Accessibility-Recherche: Aufgeräumte Warteschlange („So viel Information wie nötig, so ruhig wie möglich“)

**Session:** `2027-01-02-warteschlange-ui-klarheit`
**Erstellt durch:** Host-Agent (Vorab-Dossier für `Modus: beratung` mit `Stresstest: ja`; externe Quellen als untrusted Fakten paraphrasiert/destilliert)

---

## 1. Ausgangspunkt & Leitmotiv von Alex

Nach dem Live-Rollout der zweispurigen Warteschlange (`ROADMAP #38`, `v177`/`v178`) auf dem Heim-NAS zeigt sich im Slide-out-Panel `#queue-panel` (`400 px` Breite) im echten Betrieb mit mehreren Filmen ein klares Informationsdichte- und Layout-Problem (dokumentiert im PII-freien Echt-Screenshot `screenshots/01-queue-panel-ist.png`):

1. **Text-Kollisionen & zerquetschte Icons in der Karten-Kopfzeile:** Lange Filmtitel (`Ich - Einfach unverbesserlich 2 (2013)`, `Lausbubengeschichten 5 - Ludwig auf Freiersfüßen`) prallen mit `0 px` Abstand und ohne `…`-Ellipsis direkt in mehrzeilige Großbuchstaben-Statuswörter (`(2HAUPTSPUR FERTIG · UPLOAD LÄUFT`, `FrABGESCHLOSSEN`), während das `14 px`-Status-SVG links vor dem Titel mangels `flex-shrink: 0` auf `0 px` Breite zerquetscht wird.
2. **Redundante Informations-Schichten pro Karte:** Eine einzige wartende Karte wiederholt dreimal denselben Sachverhalt (*rechts oben:* `HAUPTSPUR FERTIG`, *Zeile 2:* `Hauptspur fertig — Upload auf sekundäres Speicherziel bereit`, *Zeile 3:* `Wartet auf freien Upload-Slot (sekundäres Speicherziel)`, *darunter:* großer 4-Kasten-Pipeline-Block mit `✓ Metadaten -> — Konvertierung -> ✓ Auf NAS speichern -> ⚪ Auf pCloud speichern`).
3. **Listen-Verstopfung bei wartenden Sekundär-Uploads:** Oben in `#queue-secondary-bar` steht bereits kompakt `1 wartend · 1 aktiv`. Liegen 5–15 Filme oder Episoden im Nachtfenster (`02:00–09:00 Uhr`) auf Halde, füllen große ~220-px-Einzelkarten die gesamte Seitenleiste.

**Leitmotiv & Ideen-Impulse von Alex:**
- *„Ziel ist: so viel Informationen wie nötig, aber auch aufgeräumt.“*
- Wartende Sekundär-Uploads (`waiting_secondary` / `paused_secondary`) passend zur oberen Anzeige (`N wartend · M aktiv`) gruppieren und bei Bedarf aufklappbar machen.
- Statt brüllender Großbuchstaben-Statusromane rechts neben dem Titel lieber ein klares farbiges Status-Symbol/Häkchen an der Seite: **Grün** = vollständig fertig (inkl. Cloud), **Gelb/Dazwischen** = Hauptspur fertig / wartet noch auf sekundären Upload, **Blau/Aktiv** = arbeitet gerade, **Rot** = Fehler / Abgebrochen.

---

## 2. Reale Vergleichslösungen & UX-Referenzmuster (4 Systeme)

### A. Google Drive Web & Dropbox Desktop-Tray (Kompakte Upload-Schublade mit Stufen-Hierarchie)
- **Muster:** In schmalen Seitenleisten/Trays (~`360–420 px` Breite) gehört die primäre Zeile jeder Karte fast vollständig dem **Dateinamen** (einzeilig mit echtem `…`-Ellipsis + vollem Namen im Tooltip) und rechts einem kompakten **`24–28 px` Status-Indikator** (Kreis-Haken grün bei Fertig, Fortschritts-/Upload-Ring blau bei Aktiv, Pause/Uhr amber bei Wartend, Ausrufezeichen rot bei Fehler).
- **Was wir übernehmen können:** Strikte Trennung von *Objektname* (links, `flex: 1; min-width: 0;`) und *kompaktem Status-Glyph* (rechts, `flex-shrink: 0`), während der erklärende Klartext-Grund (*„Upload (pCloud): 20 % · 3,8 MiB/s“* oder *„Wartet auf Zeitfenster 02:00–09:00 Uhr“*) ausschließlich **einmal** ruhig in der Sekundärzeile darunter steht.
- **Was wir bewusst ignorieren:** Automatisches Ausblenden fertiger Zeilen nach wenigen Sekunden — im Medienwerkzeug will der Nutzer nach einem Stapel sehen, welche Filme durchgelaufen sind, bis er bewusst *„Leeren“* klickt.

### B. SABnzbd Queue UI (2-Dichte-Modell: Volle Detail-Karte für Aktives vs. Kompakt-Zeile für Wartendes)
- **Muster:** SABnzbd trennt zwischen **aktiven Läufen im Fokus** (mit Fortschrittsbalken, MB/s-Rate und Stufen-Details) und **wartenden Queue-Einträgen in Kompakt-Zeilen** (nur Titel, kurzer Status/Wartegrund und Schnell-Aktionen wie *Vorziehen / Pause / Löschen*).
- **Übertragbarkeit aufs Medienwerkzeug:** Bei einem Auftrag in `waiting_secondary` oder `paused_secondary` sind *Metadaten*, *Konvertierung* und *Auf NAS speichern* per Definition bereits zu **100 % erledigt** (der Film ist in Emby längst abspielbar!). Der riesige 4-Kasten-Pipeline-Block zeigt bei 10 wartenden Cloud-Jobs zehnmal identische grüne Vergangenheit und trägt null Entscheidungs-Information bei.

### C. Linear & GitHub Actions (Einklappbare Status-Gruppen + semantische Form- & Farb-Glyphen)
- **Muster:** Listen mit unterschiedlichen Lebenszyklus-Phasen gruppieren gleichartige, aktuell nicht handlungskritische Einträge (*Waiting / Queued*, ggf. *Completed*) hinter einer klaren Sammel-Zeile mit Anzahl-Zähler (`Wartend (4) ▾`), während **aktive Läufe** (*In Progress*) und **Ausnahmen mit Handlungsbedarf** (*Failed / Action Required / Auth Required*) **niemals** eingeklappt versteckt werden, sondern immer oben sofort sichtbar bleiben.
- **Polling-Fallstrick (bekannte UX-Falle in Live-Dashboards):** Wird die Queue alle 2 Sekunden per `innerHTML` komplett neu gerendert (`pollQueue()` -> `renderQueue()`), schnappen native `<details>`-Elemente oder lokale DOM-Toggles bei jedem Poll-Tick wieder zu und verlieren Tastatur-Fokus, sofern der Aufklapp-Zustand nicht im JS-Modul-State gehalten wird.

### D. Synology DSM Hintergrundaufgaben-Popover (Warnendes Gegenbeispiel: Zu wenig Information)
- **Anti-Pattern:** Synology DSM kürzt Hintergrundaufgaben so radikal auf Dateiname + Prozentzahl zusammen, dass der Nutzer weder sieht, *warum* ein Auftrag steht (Zeitfenster? Pausiert? Anderer Upload belegt den Slot?), noch einzelne wartende Einträge gezielt vorziehen oder abbrechen kann.
- **Lehre für Alex' Leitmotiv (*„so viel wie nötig, aber aufgeräumt“*):** Kompakt heißt **nicht** blind — auch in einer eingeklappten/aufgeklappten Wartegruppe müssen (1) der Grund des Wartens (z. B. *„Ab 02:00 Uhr“* oder *„1 aktiv · 3 folgen danach“*) sofort ohne Aufklappen erkennbar sein und (2) nach dem Aufklappen Einzel-Aktionen (*„Jetzt hochladen“*, *„Pausieren“*, *„Abbrechen“*) erreichbar bleiben.

---

## 3. Barrierefreiheit (WCAG 1.4.1 / 1.4.11) & 5-Theme-Kontrast-Fakten im Medienwerkzeug

1. **WCAG 1.4.1 (Kein reiner Farb-Code — „Grayscale Test“):**
   - Ein Status-Abzeichen darf sich niemals allein durch die Farbe unterscheiden (Rot-Grün-Sehschwäche, Sonnenlicht, `forced-colors`). Jede Status-Klasse braucht eine **eindeutige Symbol-Form (Icon-Glyph)** + `aria-label`/`title` + die erklärende Unterzeile:
     - **Vollständig fertig (`done`):** Gefüllter/umrandeter Kreis mit **Haken (`✓`)** — Grün.
     - **Aktiv arbeitend (`running`, `uploading_secondary`):** **Dreh-Ring / Upload-Wolke (`↑`)** — Blau / Primär-Akzent.
     - **Zwischenzustand — NAS fertig, Sekundär-Upload wartet/pausiert (`waiting_secondary`, `paused_secondary`, `pausing_secondary`) bzw. Warnung (`paused`, `warning`):** **Wolke-mit-Uhr / Pause-Symbol (`☁` / `⏸`)** — Gelb / Amber.
     - **Noch gar nicht gestartet (`queued` auf Hauptspur):** **Uhr (`🕒`)** — Neutral Grau (damit *„noch nicht auf NAS“* klar von *„auf NAS fertig, wartet nur auf Cloud“* unterscheidbar bleibt!).
     - **Fehler / Anmeldung nötig (`error`, `failed`, `auth_required`) vs. Abgebrochen (`cancelled`, `cancelling`):** **Kreuz / Ausrufezeichen / Durchgestrichen (`✕` / `!` / `⊘`)** — Rot (bzw. Abgebrochen klar unterscheidbar per `⊘`-Icon + Unterzeile *„Abgebrochen“*, damit ein bewusster Nutzer-Abbruch nicht wie ein System-Crash wirkt).
2. **Harte Kontrast-Fakten in den 5 bestehenden Medienwerkzeug-Themes (`gui/static/style.css`):**
   - Die App unterstützt 5 Themes (`theme-deep-space`, `theme-nordic-slate`, `theme-amber-warmth`, `theme-apple-black`, `theme-superfood-light`) plus `@media (forced-colors: active)`.
   - **Kritische Falle im hellen Theme `theme-superfood-light` (`--bg-card: #ffffff`, `--bg-surface: #f4e6da`):**
     - `--accent` ist dort Pastell-Rosa (`#f08aa0`, Kontrast auf Weiß nur ~`2,2:1` -> Hausregel verbietet `color: var(--accent)` für Text/Icons im hellen Theme; stattdessen `--primary` `#1b3456` oder dunkle Badge-Tokens nutzen!).
     - Roh-`--warning` (`#f59e0b`) und Roh-`--success` (`#10b981`) haben auf `#ffffff` / `#f4e6da` weniger als `3,0:1` Kontrast (WCAG 1.4.11 fordert `>= 3,0:1` für bedeutungstragende Status-Icons/Grafiken, `>= 4,5:1` für Text!). Für `superfood-light` müssen daher kontrastfeste Tokens (`--warning-strong: #b45309` / dunkles Grün `#047857` / `#dc2626` oder gefüllte Badges mit heller Icon-Linie) genutzt werden.
   - **`theme-amber-warmth`:** Dort ist `--primary` selbst bereits Amber (`#f59e0b`)! Damit „Aktiv“ und „Wartend (Gelb)“ in `amber-warmth` nicht gleich aussehen, muss sich „Aktiv“ zusätzlich über Symbolik/Bewegung (Spinner/Upload-Pfeil + laufender Fortschrittsbalken) eindeutig von „Wartend“ (statische Uhr/Wolke ohne aktiven Balken) abheben.

---

## 4. Bibliotheks- & Lizenz-Check (Compliance nach `docs/kreativteam.md` §1)

| Komponente | Lizenz | Bewertung für dieses Vorhaben |
| :--- | :--- | :--- |
| **Inline Lucide SVGs** (bereits durchgängig in `app.js`, `secondary_queue_ui.js`, `index.html` im Einsatz) | **ISC License** (permissiv, MIT-äquivalent, bereits im Projektbestand) | **Empfehlung:** 0 neue Abhängigkeiten, 0 Bundle-/Netzwerk-Overhead, per `currentColor` direkt in allen 5 Themes und `forced-colors` steuerbar. |
| **Vanilla JS + CSS Custom Properties** (Bestand in `gui/static/js/secondary_queue_ui.js` & `gui/static/style.css`) | Eigenbau im Bestand | **Empfehlung:** Einklapp-Zustand (`Set` / `boolean` im Modul-Scope) überlebt `pollQueue()`-Re-Renders nativ ohne Framework-Overhead. |

*Hinweis zu Mobbin & optionalen Doku-Dateien:* Mobbin MCP ist planbedingt nicht aktiv (keine fremden Screenshots gespeichert). `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren in diesem Projekt nicht; maßgebliche Design-Quelle ist `gui/static/style.css` (5-Theme-System + `@media (forced-colors: active)`). Als visueller Ist-Beleg liegt der PII-freie Echt-Screenshot `screenshots/01-queue-panel-ist.png` im Session-Ordner bereit.
