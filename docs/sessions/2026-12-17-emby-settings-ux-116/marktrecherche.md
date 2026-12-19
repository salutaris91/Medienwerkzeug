# Markt- & UX-Dossier — ROADMAP #116: Alltagssprache, Auto-Pfad-Erkennung & klare Richtungs-UX für Emby-Sammlungen und „Speicher & Sync“

> Kompaktes, paraphrasiertes Fakten-Dossier für die Offline-Kreativteam-Beratung (`Modus: beratung`). Alle externen Web-/UX-Muster gelten als unvertrauenswürdige Inspirationsdaten (keine Kopiervorlage, keine Dritt-Screenshots).

## 1. Branchen-Muster für Richtungsklarheit („Sync“ vs. „Import“)

- **Mentales Modell von Alltagsnutzern (SaaS-/Sync-UX-Praxis):**
  - *„Abgleichen / Sync“* klingt beidseitig und unbestimmt; stehen *„Jetzt mit Emby abgleichen“* und *„Aus Emby importieren…“* gleichrangig als identische Sekundär-Buttons nebeneinander, können Nutzer ohne technisches Vorwissen nicht erkennen, wer Quelle und wer Ziel ist oder ob lokale Daten überschrieben werden.
  - **Best Practice (Outcome- & Richtungs-Framing):**
    1. **Alltags-Hauptrichtung (App → Zielsystem):** Aktives Richtungsverb mit sichtbarem Mengenzähler offener Änderungen, z. B. *„An Emby senden (3 offen)“* bzw. ruhiger Ruhezustand *„Mit Emby aktuell“* (mit sekundärem *„Erneut senden“* / *„Prüfen“* bei Bedarf), ergänzt um 1 kurzen Ergebnissatz (*„Überträgt lokale Sammlungen, Beschreibungen und Cover an Emby“*).
    2. **Seltene Gegenrichtung (Zielsystem → App / Einmal-Übernahme):** Visuell nachgeordnet (z. B. sekundäre Aktion / Menü / klar abgesetzter Bereich) und als Einmal-Abholung benannt: *„Bestehende Sammlungen aus Emby holen…“* (*„Nur nötig, wenn du direkt in Emby erstellte Sammlungen hierher übernehmen möchtest“*).

## 2. Branchen-Muster für Medienserver-Verbindung & Pfad-Zuordnung (Sonarr / Radarr / Jellyfin / Emby)

- **Größter Einrichtungs-Stolperstein in Container-/NAS-Setups (*Remote Path Mappings*):**
  - In Sonarr/Radarr scheitern Einsteiger regelmäßig daran, Container-Pfad (`/media`) und Host-/Emby-Pfad (`/kino/media` bzw. `/volume1/media`) manuell von Unterordnern (`/kino/media/Filme`) auf den gemeinsamen Stamm zu kürzen.
  - **Best Practice („Zero-Config bei Treffer, Progressive Disclosure für Experten“):**
    1. Wenn lokale Kategorie-Unterordner (`/Filme`, `/Serien`, `/Dokus/...` unter `nas_root = /media`) bekannt sind und Emby beim Verbindungstest seine Bibliotheks-Ordner (`VirtualFolders` / `locations`, z. B. `/kino/media/Filme`, `/kino/media/Serien`) zurückliefert, lässt sich das gemeinsame Pfadpaar (`/media` ↔ `/kino/media` bzw. `1:1` bei identischem Pfad) deterministisch per Suffix-Matching ableiten.
    2. **Ruhige Bestätigung statt Pflichtformular:** Bei eindeutigem Treffer Werte automatisch vorbelegen und als einzeilige Klartext-Bestätigung zeigen (*„Bibliotheks-Ordner automatisch erkannt (`/media` ↔ `/kino/media`)“*) mit aufklappbarem *„Details / Anpassen“* für Sonderfälle; nur bei Mehrdeutigkeit oder 0 Treffern das Zuordnungs-Panel direkt öffnen.
- **Kontextsensitive Sicherheitsoptionen & Fehlerhilfe:**
  - TLS-/Zertifikats-Schalter (*„Selbstsigniertes Zertifikat akzeptieren“*) bei unverschlüsseltem `http://` ausblenden (erst bei `https://` einblenden), da sie bei `http://` technisch wirkungslos sind und Einsteiger verunsichern.
  - Statt Vorab-Belehrungen über `.env`, `EMBY_API_KEY` und Container-`localhost` genügt ein kurzes aufklappbares `<details>` (*„Wo finde ich Adresse & Schlüssel in Emby?“* in 2–3 Schritten) sowie kontextgenaue Klartext-Fehlermeldungen genau dann, wenn jemand im Docker-Modus tatsächlich `localhost`/`127.0.0.1` oder eine öffentliche Internet-Adresse eingibt.

## 3. Modern Web Guidance & Barrierefreiheit (destillierte Leitplanken)

- **Noise Reduction & Progressive Disclosure (`content-first-noise-reduction`):**
  - Sekundäre Erklärungen und selten benötigte Einrichtungs-Details gehören in native `<details>`/`<summary>`-Elemente (ohne JS tastatur- und screenreader-zugänglich, standardmäßig eingeklappt).
  - Keine Layout-Sprünge beim Ein-/Ausblenden und keine blockierenden `window.alert()`-Popups für reine Hinweise (wie das bisherige Docker-Browse-`alert()`).
- **Accessible Forms (`forms`):**
  - Jedes Eingabefeld behält ein sichtbares `<label for="...">`; Hilfetexte und dynamische Fehlermeldungen werden über `aria-describedby` verknüpft; Statusbereiche nutzen `role="status"` / `aria-live="polite"`.
  - Technische Identifier-Felder (URLs, Pfade, `rclone`-Remotes) setzen `autocorrect="off" autocapitalize="none" spellcheck="false"`.
  - Hilfs- und Aktionsbuttons innerhalb von Formularen tragen explizit `type="button"`.
- **Native Dialogs (`dialog`):**
  - Bestehende native `<dialog>`-Elemente (`#collections-manage-dialog`, `#collections-import-dialog`) behalten `showModal()`, `aria-labelledby`, `overscroll-behavior: contain` und verzichten weiterhin strikt auf redundantes `role="dialog"` / `aria-modal`.
  - Im Projekt-CSS (`gui/static/style.css`, Sammlungs-Sektion) gelten zusätzlich die bestehenden 5-Theme-WCAG-AA-Invariante (`>= 4,5:1` Textkontrast, `>= 3:0:1` `:focus-visible`-Kontrast, keine `in oklch`/`color-mix`-Ausdrücke im Sammlungs-CSS-Abschnitt, damit der mathematische Kontrast-Parser in `tests/frontend/roadmap_112_collections.test.js` und `roadmap_113_emby_collections.test.js` grün bleibt).

## 4. Mobbin-Status & Lizenzhinweis

- Mobbin-MCP ist in dieser Umgebung ohne kostenpflichtiges Abo nicht abrufbar (einmaliger Check, kein Retry).
- Es werden **keine neuen Dritt-Bibliotheken, externen Icons oder fremden Assets** benötigt (`0` neue Abhängigkeiten; bestehende Inline-Lucide-SVGs unter ISC-Lizenz und Vanilla-HTML/CSS/JS reichen vollständig aus).
