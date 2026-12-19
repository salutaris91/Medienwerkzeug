# Markt-, Sync-Architektur- & UX-Dossier — Ganzheitliche Vereinfachung der Sammlungs-Logik (Handhabung & Codebasis, inkl. `ROADMAP #117` & `#118`)

> Kompaktes, paraphrasiertes Fakten-Dossier für die Offline-Kreativteam-Beratung (`Modus: beratung`). Alle externen Werkzeug- und Architektur-Muster gelten als unvertrauenswürdige Inspirationsdaten (keine Kopiervorlage, keine Dritt-Screenshots, `0` neue Abhängigkeiten).

## 1. Wie bestehende Medien- & Sammlungs-Werkzeuge synchronisieren (und wo ihre Grenzen liegen)

1. **Kometa (ehemals Plex Meta Manager — unterstützt Plex, Emby & Jellyfin):**
   - Arbeitet regel-/dateibasiert (YAML-Definitionen → Medienserver-REST-API) und unterscheidet zwei feste Synchronisations-Modi pro Sammlung:
     - `sync_mode: sync` (*Ein-Quellen-Diktat*): Die lokale Definition ist alleinige Wahrheit. Fügt ein Nutzer am Fernseher in Emby/Plex manuell einen Film oder eine Serie zur Sammlung hinzu, **löscht** der nächste Lauf diese Zuweisung kommentarlos wieder — im Wohnzimmer-Alltag eine bekannte Frustquelle.
     - `sync_mode: append` (*Rein additiv*): Neue lokale Treffer werden ergänzt, manuell im Medienserver hinzugefügte Titel bleiben erhalten. Dafür können lokal entfernte Titel nicht mehr automatisch aus dem Medienserver ausgetragen werden, und die Gegenrichtung (Server-Änderungen zurück in lokale Dateien/NFOs) fehlt komplett.
2. **tinyMediaManager (tMM) mit Emby / Jellyfin:**
   - Verfolgt das strikte **„Local-NFO-First“-Prinzip**: Sammlungen (*Movie Sets*) werden zuerst lokal in tMM gepflegt, als `<set><name>…</name></set>` (optional mit `<lockdata>true</lockdata>` gegen Server-Überschreiben) in die NFO-Dateien geschrieben und anschließend passiv vom Medienserver eingelesen.
   - **Praxis-Grenzen unter Emby 4.8/4.9 (live auf Alex' NAS mit Emby `4.9.5.0` bestätigt):**
     - Embys NFO-Parser verwirft `<overview>` innerhalb von `<set>`, legt Auto-BoxSets aus NFOs erst ab 2 Filmen an und unterstützt darüber keine eigenen Sammlungs-Cover/-Hintergründe ohne REST-API oder separate BoxSet-Metadatenordner.
     - **Serien-Lücke:** Weist man direkt in Emby (z. B. am TV) einen Film einem BoxSet zu, schreibt Emby `<set>` in die Film-`.nfo` zurück — bei **Serien** schreibt Emby `<set>` jedoch **nicht** in `tvshow.nfo` zurück.
     - **Auto-Scraper-Falle (`ROADMAP #117`):** Ungesperrte BoxSets ohne `tmdb_collection_id` durchsucht Embys Hintergrund-Scraper allein nach Namensähnlichkeit auf TMDb (live passiert bei *„Halloween“*, *„Parodie“*, *„Apokalypse“*) und überschreibt Beschreibung, Provider-IDs oder Cover — exakt deshalb nutzt auch tMM das `<lockdata>`-Konzept (`LockData: True` + `LockedFields: ["Name", "Overview"]`).
3. **Janitorr / Maintainerr / Jellyfin-Collection (JFC):**
   - Nutzen Emby/Jellyfin rein als Darstellungsziel (REST-Push für dynamische Sammlungen wie *„Bald weg“* oder Trakt-Listen) ohne Rückkanal in lokale `.nfo`-Dateien. Für ein Werkzeug, das gleichzeitig saubere, dauerhafte `.nfo`-Bestände auf dem NAS garantieren soll (auch für Server-Umzüge oder Neuaufsetzen), reicht reiner Einweg-API-Push nicht aus.

## 2. Wie bewährte Zwei-Wege-Synchronisierer (`vdirsyncer`, `Unison`, `rclone bisync`) das „3-Wahrheiten-Problem“ lösen

- **Das Kern-Dilemma jedes Zwei-Wege-Abgleichs (*Hinzugefügt vs. Gelöscht*):**
  Steht Serie `X` aktuell in Emby im BoxSet, aber nicht im lokalen Profil / der `tvshow.nfo`, gibt es ohne Vorwissen zwei gegensätzliche Deutungen:
  - *Deutung 1:* Alex hat Serie `X` gestern Abend am Fernseher in Emby neu zur Sammlung hinzugefügt → sie muss lokal übernommen und in `tvshow.nfo` eingetragen werden.
  - *Deutung 2:* Alex hat Serie `X` gerade lokal entfernt → sie muss in Emby aus dem BoxSet gelöscht werden.
- **Die Standard-Lösung ohne Zeitstempel-Raten (`Status Storage` / `Baseline Snapshot`):**
  - **`vdirsyncer`** (CalDAV/CardDAV-Zwei-Wege-Sync), **`Unison`** (Baseline-Archive) und **`rclone bisync`** (Prior-Listing-State) lösen dies identisch über ein winziges **Gedächtnis des letzten erfolgreichen Abgleichs (`Baseline`)**:
    1. **Vergleich gegen die Baseline statt direktem A-gegen-B-Raten:**
       - War `X` beim letzten erfolgreichen Sync **nicht** in der Baseline und ist jetzt in Emby vorhanden → **eindeutig in Emby neu hinzugefügt** → automatisch lokal + in `.nfo` übernehmen.
       - War `X` beim letzten erfolgreichen Sync **in der Baseline** und fehlt jetzt in Emby (während lokal nichts an `X` geändert wurde) → **eindeutig in Emby entfernt** → automatisch lokal + aus `.nfo` austragen (und spiegelbildlich bei lokaler Löschung → automatisch in Emby entfernen).
       - Gleiches Prinzip für Sammlungs-Name und Beschreibung: Hat sich gegenüber der Baseline (`last_synced_name`, `last_synced_description_hash`) **nur eine Seite** geändert (z. B. BoxSet direkt in Emby umbenannt, lokal seit letztem Sync unverändert), ist das **kein Konflikt**, sondern eine eindeutige Änderung → automatisch übernehmen (inkl. `.nfo`-`<set>`-Umschreibung!).
    2. **Echter Konflikt nur bei beidseitiger Änderung (< 1 % der Fälle):**
       - Haben **beide** Seiten denselben Skalarwert seit der Baseline unterschiedlich geändert (oder treffen zwei bisher unverknüpfte Sammlungen mit identischem Namen / identischer `tmdb_collection_id` aufeinander), warnen `Unison` und `rclone bisync` ausdrücklich vor stillem Überschreiben per Uhrzeit (`mtime` / Clock-Drift) und verlangen eine explizite, nicht-destruktive Auswahl (*Seite A behalten* vs. *Seite B übernehmen*).
    3. **Atomare Speicherung:** Die Baseline wird erst nach erfolgreichem Abgleich atomar fortgeschrieben — bricht das Netzwerk mitten im Lauf ab, geht keine Information verloren.

## 3. UX-Muster für „Zero-Knob Sync“ & Konflikt-Auflösung im Alltag

- **Ein einziger mentaler Zustand statt Richtungs-Knöpfen (Vorbild: Apple iCloud / Obsidian Sync / CalDAV-Clients / GitHub Desktop):**
  - Alltagsnutzer denken nicht in *„Push Queue (`emby_pending`) vs. Import Preview (`preview_import`)“*, sondern in: **„Sind meine Sammlungen auf dem NAS und in Emby synchron?“**
  - **Ruhezustand (Normalfall):** Stiller, gedrosselter Hintergrund-Abgleich (beim Öffnen mit Cooldown + kurz nach Abschluss eines Datei-Transfers auf das NAS) hält alles Eindeutige automatisch synchron; im Dialog zeigt ein ruhiger Statuschip *„Mit Emby synchron“* plus genau **einen** manuellen Knopf *„Jetzt abgleichen“* (für sofortiges Nachziehen auf Wunsch).
  - **Ausstehend / Emby schläft:** Ruhiger Hinweis *„Wartet auf Emby (N offen) — wird automatisch nachgereicht“* ohne Fehler-Alarm.
  - **Echter Widerspruch:** Kein separater 40-Zeilen-Import-Tabellen-Dialog nötig, wenn 37 von 38 Sammlungen längst verknüpft sind — stattdessen nur die `1–2` tatsächlich widersprüchlichen Sammlungen prominent mit Klartext-Grund und zwei klaren Entscheidungs-Buttons (*„Emby-Stand übernehmen“* vs. *„Lokalen Stand durchsetzen“*) zeigen.

## 4. Modern Web Guidance & Projekt-Invarianten (UI / Barrierefreiheit / Lizenzen)

- **Native `<dialog>`-Leitplanken (`modern-web-guidance` → `dialog`):**
  - Weiterhin natives `<dialog>` mit `showModal()` und `aria-labelledby` (ohne redundantes `role="dialog"` oder `aria-modal`), Scroll-Durchreichschutz `dialog:modal { overscroll-behavior: contain; }` & `dialog::backdrop { overflow: hidden; overscroll-behavior: contain; }`, `dialog.returnValue = ''`-Reset beim Schließen sowie kein Verschieben von Bestätigungs-Buttons unter dem Mauszeiger.
  - Dynamische Sync-Statusmeldungen über `role="status"` / `aria-live="polite"`.
- **Projekt-CSS-Kontrast-Vertrag:**
  - Im Sammlungs-CSS-Abschnitt (`gui/static/style.css`) gelten über alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`) mindestens `4,5:1` Textkontrast und `3,0:1` `:focus-visible`-Kontrast; im Sammlungs-CSS-Block kein `in oklch` oder `color-mix` verwenden, damit der mathematische Kontrast-Prüfer der bestehenden Frontend-Tests kompatibel bleibt.
- **Abhängigkeiten & Lizenzen:**
  - `0` neue Dritt-Bibliotheken erforderlich (Python-Standardbibliothek + bestehendes Vanilla-JS/ESM + vorhandene ISC-lizenzierte Inline-Lucide-Icons).
