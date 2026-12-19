# Markt-, Referenz- & Web-Standards-Dossier — Nutzerorientierte Neugestaltung der Einstellungsseite & hürdenfreie Ordner-Auswahl (inkl. `ROADMAP #121` & `#120.1`)

> Kompaktes, paraphrasiertes Fakten-Dossier für die Offline-Kreativteam-Beratung (`Modus: beratung`). Alle externen Produkt- und UX-Muster dienen ausschließlich als unvertrauenswürdige Inspirations- und Strukturdaten (keine Kopiervorlage, keine Dritt-Screenshots, `0` neue Abhängigkeiten).
> *Hinweis zum Mobbin-Connector:* Der optionale Read-only-Abruf über `mobbin_mobbin` (`search_screens`) meldete eine Tarif-Sperre (`Mobbin MCP requires a paid plan`) und wurde gemäß Connector-Regel ohne Retry beendet; das Dossier stützt sich auf verifizierte Web-Referenzen realer Self-Hosted-/Medien-Apps, `modern-web-guidance` und die bestehende Projekt-Designsprache (`docs/frontend-trust-redesign-audit.md`).

## 1. Reale Vergleichs-Apps: Wie erfolgreiche Medien- & Self-Hosted-Werkzeuge Einstellungen und Docker-Ordner für Einsteiger lösbar machen

1. **Home Assistant (Settings-Redesign: Aufgaben-Säulen statt Technik-Schubladen):**
   - *Historisches Problem:* Organisch gewachsene Einstellungen waren nach Backend-Zuständigkeit verteilt (Core, Supervisor, YAML, Integrationen), sodass Alltagsnutzer raten mussten, wo sich ein Schalter befindet.
   - *Bewährtes Muster:* Neuordnung nach **Nutzer-Absicht** in wenige vorhersagbare Hauptsäulen (*Geräte & Dienste*, *Automatisierungen*, *System*, *Sicherheit/Personen*) kombiniert mit **dreistufiger Progressive Disclosure**:
     1. *Oberfläche (Alltag):* Nur verständliche Klartext-Schalter, Verbindungs-Status-Chips und primäre Aktionen.
     2. *Aufklapp-Ebene (`<details>` / „Erweitert“):* Seltene Parameter (Schwellenwerte, Pfad-Präfixe, Intervalle).
     3. *Umgebungsbewusste Ausblendung:* Plattformfremde Optionen und Diagnose-Rohdaten belasten die Hauptansicht nicht, solange kein Fehler vorliegt.

2. **Jellyfin & Plex (Bibliotheks-Ordnerwähler im Docker-Container ohne Henne-Ei-Falle):**
   - *Die häufigste Einsteiger-Hürde unter Docker:* Nutzer wissen oft nicht auswendig, unter welchem internen Container-Pfad (`/media`, `/movies`, `/downloads`) ihr NAS-Ordner eingebunden wurde, oder verwechseln NAS-Host-Pfad (`/volume1/kino/media`) und App-Pfad (`/media`).
   - *Bewährtes Muster:* Beim Klick auf *„Ordner hinzufügen / wählen“* zeigen Jellyfin und Plex **sofort alle im Container eingebundenen Medien-Mountpoints als anklickbare Startordner** an — noch *bevor* irgendein Pfad in den Einstellungen gespeichert wurde. Niemand muss erst blind `/media` eintippen und speichern, um `/media/Filme` durchsuchen zu dürfen.

3. **Sonarr / Radarr / Immich (Root-Folder-Karten mit Speicherplatz- & Schreibrechts-Erkennung):**
   - *Mentale Brücke („Wo sitzt die App, wo sitzen die Filme?“):* Ein nackter Pfad wie `/media` sagt Einsteigern wenig. Zeigt die Oberfläche direkt am erkannten Ordner **freien Speicherplatz, Schreibbarkeit und enthaltene Unterordner** an (z. B. `📁 /media · 4,2 TB frei · Beschreibbar · enthält: Filme, Serien`), erkennt der Nutzer sofort ohne Linux-Wissen: *„Das ist mein großes NAS-Laufwerk mit den Filmen!“*
   - *Sofortige Fehler-Erkennung:* Liegt ein Pfad versehentlich im ungemounteten Container-System oder fehlen `PUID`/`PGID`-Schreibrechte, warnt ein klarer Status-Chip sofort vor dem Speichern in Alltagsworten (*„Ordner existiert, darf aber nicht beschrieben werden“* bzw. *„Kein NAS-Ordner eingebunden“*).

## 2. Modern Web Guidance (`tabs`, `content-first-noise-reduction`, `validate-input-after-interaction`)

1. **Barrierefreie Ein-Zeilen-Tabs mit `hidden="until-found"` (`tabs`):**
   - Einzeilige `<button type="button">`-Tab-Leiste (`role="tablist"` / `aria-selected="true"` im initialen HTML, horizontal scrollbar bei schmalen Viewports statt mehrzeiligem Umbruch).
   - Aktiver Tab wird nicht nur über Farbe, sondern über eine `3px`-Unterstreichung per `::after`-Border markiert — ohne Größen-/Schriftgewichtssprung (`font-weight`/`padding` konstant halten, kein Layout-Shift).
   - Inaktive Panels erhalten `hidden="until-found"` + `beforematch`-Event-Handler: Nutzt jemand im Browser `Cmd+F` / `Strg+F` (z. B. Suche nach *„TMDb“*, *„Papierkorb“* oder *„Passwort“*), klappt der Browser automatisch den passenden Einstellungs-Reiter auf! *(Wichtige CSS-Regel: Padding, Rahmen und Hintergrund auf einen inneren Wrapper im Panel legen, nicht direkt auf das `[hidden="until-found"]`-Element.)*

2. **Ruhige Oberfläche ohne blockierende `alert()`-Popups (`content-first-noise-reduction`):**
   - Blockierende `window.alert("Einstellungen erfolgreich gespeichert!")`- und `window.confirm(...)`-Popups durch ruhiges Inline-Status-Feedback (`role="status"`, `aria-live="polite"`) bzw. native `<dialog>`-Bestätigungen nur bei destruktiven Aktionen ersetzen.
   - Sekundäre Erklärungen, Schritt-für-Schritt-Hilfen und Profi-Parameter konsequent in native `<details><summary>…</summary></details>`-Elemente verlagern.

3. **Validierung erst nach Interaktion (`validate-input-after-interaction`):**
   - Keine roten Fehlermeldungen beim Öffnen leerer optionaler Felder; konkrete Handlungsanweisung im Fehlertext (*wie* man es behebt), Format-Beispiele direkt am Feld und ein einziger konsistenter Speicher-Ablauf statt halb gespeicherter Teil-Requests.

## 3. Projekt-Designsprache & Lizenz-Status (`docs/frontend-trust-redesign-audit.md`)

- **Trust-Prinzipien des Medienwerkzeugs:** *„Boring trust vor wow UI“* — matte, opake Flächen (`var(--bg-card)`, `var(--bg-surface)`), ruhige `1px`-Haarlinien statt Glassmorphism-Glow, konsistente Inline-Lucide-SVGs statt Emoji-Flut, Dateipfade in Monospace, Farbe ausschließlich für echten Status (`online`, `warning`, `offline`, Primäraktion).
- **5-Theme-Kontrastpflicht:** Alle Texte und Status-Badges müssen über `deep-space`, `nordic-slate`, `amber-warmth`, `apple-black` und `superfood-light` mindestens `4,5:1` Kontrast (`:focus-visible` mindestens `3,0:1`) einhalten.
- **Abhängigkeiten & Lizenzen:** `0` neue Bibliotheken nötig — alles mit Python-Standardbibliothek (`os`, `statvfs`, `/proc/self/mountinfo`), bestehendem Vanilla-JS/ESM und vorhandenen ISC-lizenzierten Lucide-Icons lösbar.
