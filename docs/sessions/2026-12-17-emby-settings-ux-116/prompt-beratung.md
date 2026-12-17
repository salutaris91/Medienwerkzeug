# Kreativteam-Beratungsauftrag (`Modus: beratung`) — ROADMAP #116: Alltagssprache, Auto-Pfad-Erkennung & klare Richtungs-UX für Emby-Sammlungen und „Speicher & Sync“

## 1. Modus, Rollen & strikte Leitplanken

- **Modus:** `Modus: beratung` (reine Vorab-Beratung für Produktwert, UX/Alltagssprache, Informationshierarchie und Domänen-/Sicherheitsrisiken).
- **Zu konsultierende Subagenten (exakt diese 3, NIEMALS `rechercheur` aufrufen!):**
  1. `produktberater` (Alltagssprache ohne Programmier-/Docker-/Netzwerk-Vorwissen, mentales Modell für Richtungs-UX & Einstellungsseite, Scope-Disziplin *table stakes vs. bloat*)
  2. `grafiker` (Visuelle Hierarchie & Gruppierung im Sammlungs-Dialog `#collections-manage-dialog`, progressive Ein-/Ausblendung im Emby-Block `#settings-emby-block` und ruhige Kartenstruktur auf „Speicher & Sync“ über alle 5 bestehenden Themes inkl. WCAG-AA-Kontrast-Invarianten)
  3. `advocatus` (Grenzfälle & Sicherheitsrisiken bei automatischer Emby-Stammpfad-Erkennung `/media` ↔ `/kino/media`, `W2`-DNS-/Timeout-Entkopplung bei `POST /api/settings`, Web-Ordner-Browser-Confinement unter Docker `MW_RUNTIME=docker` ohne Aufweichung von `is_path_allowed`, sowie Rückwärtskompatibilität bestehender Settings & Frontend-Tests)
- **Strikte Pfad- & Arbeitsgrenzen:**
  - Lies und schreibe **ausschließlich** unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116` (verwende überall absolute Pfade innerhalb dieses Worktrees; greife niemals auf Pfade außerhalb dieses Ordners und niemals auf `.env*` zu!).
  - Schreibe **keine** technische `briefing.md`, rate **keine** `Erlaubte Dateien`-Listen, ändere **keinen** Produktiv- oder Testcode und triff **keine** Entscheidungen stellvertretend für Alex.

---

## 2. Zielbild von Alex & verifizierte Codebase-Fakten

### Kontext & Auftraggeber-Perspektive
Alex steuert das Medienwerkzeug ohne vorausgesetztes Programmier-/Infrastrukturwissen und betreibt es produktiv als Docker-Container (`MW_RUNTIME=docker`, `nas_root = "/media"`) auf seinem NAS, verbunden mit seinem Emby-Server (`4.9.5.0`, Bibliotheken unter `/kino/media/Filme`, `/kino/media/Serien`, `/kino/media/Dokus/...`). Nach dem Live-Rollout der Sammlungs-Verwaltung (`ROADMAP #112` / `#113` / `#114`) hat Alex für **`ROADMAP #116`** drei konkrete Schmerzpunkte aus dem echten Betrieb benannt (vollständiger Wortlaut in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/ROADMAP.md`, Abschnitt `## 116.` ab Zeile 2841) und die Umsetzung inklusive der offenen `#113`-Rückkanal-Punkte `W2` & `W5` beauftragt:

1. **Verwechselbare Aktionen in „Sammlungen verwalten“ (`#collections-manage-dialog`):**
   - Aktuell stehen `#btn-collections-emby-sync` (*„Jetzt mit Emby abgleichen“*) und `#btn-collections-emby-import` (*„Aus Emby importieren…“*) als gleichrangige Sekundär-Buttons nebeneinander in `.mw-collections-manage-toolbar-actions`:
     - Statisches HTML: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/index.html` (Zeilen 2269–2300)
     - Dynamischer DOM-Fallback & Event-Handler: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/js/nfo_editor.js` (Zeilen 1700–1727 und 2140–2185)
   - Ohne technisches Vorwissen klingen beide Knöpfe fast identisch; Datenrichtung (Medienwerkzeug → Emby vs. Emby → Medienwerkzeug) und Anlass werden nicht erklärt, und die Anzahl ausstehender Operationen in `data/emby_pending.json` (`W5`, vgl. `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/core/emby_pending.py` `list_pending_entries()` sowie `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/api/system_api.py` `GET /api/collections` Zeilen 1199–1214) ist im UI bisher unsichtbar.

2. **Technik-/Zertifikats-Jargon, manuelles Pfad-Kürzen & `W2`-DNS-Kopplung im Emby-Block (`#settings-emby-block`):**
   - Aktuelles Markup & Logik:
     - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/index.html` (Zeilen 1352–1376): zeigt permanent `.env`/`EMBY_API_KEY`-Interna, Docker-`localhost`-Theorie und dauerhaft `#settings-emby-allow-self-signed` (*„Selbstsigniertes Zertifikat im Heimnetz akzeptieren“*), selbst wenn eine `http://`-URL eingetragen ist.
     - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/app.js` (`updateEmbySettingsVisibility` & `runEmbyConnectionTest`, ca. Zeilen 9940–10040; suche nach `function updateEmbySettingsVisibility` und `async function runEmbyConnectionTest`): Beim Verbindungstest (`POST /api/collections/emby/test`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/api/system_api.py` Zeilen 1384–1433) liefert Emby `data.locations` aus `VirtualFolders` zurück (z. B. `["/kino/media/Filme", "/kino/media/Serien"]`). Ein Klick auf *„Als Emby-Pfad übernehmen“* kopiert aktuell den vollen Unterordner `/kino/media/Filme` in `#settings-emby-remote-prefix`, sodass Alex ihn manuell auf den Stamm `/kino/media` kürzen und `#settings-emby-local-prefix` (`/media`) selbst eintragen musste.
     - **`W2`-Befund aus `#113` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-10-sammlungen-113-briefing/rueckkanal.md` Zeile 64 & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/api/system_api.py` Zeilen 132–154 & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/core/emby_client.py` Zeilen 221–244):** `POST /api/settings` (wird auch vom Theme-Auto-Save mit `emby_url` aufgerufen!) führt bei jedem Speichern synchron `resolve_and_validate_ips()` via `socket.getaddrinfo()` ohne Timeout aus — schläft das NAS oder klemmt MagicDNS temporär, blockiert oder scheitert sogar ein bloßer Farbthemen-Wechsel mit HTTP `400`.

3. **Irreführende Mac-/Docker-Altlasten & blockierter Ordner-Browser unter „Einstellungen → Speicher & Sync“ (`#settings-tab-sync`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/index.html` (Zeilen 1305–1350): spricht pauschal von *„Mountpfad auf dem Mac“* und zeigt bei Import-Quellen eine abstrakte gelbe Warnbox (*„Import-Quellen müssen als Volumes im Docker-Container gemountet sein…“*).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/app.js` (`renderStorageTargets` & `renderImportSources`, suche nach `function renderStorageTargets` und `function renderImportSources`):
     - Beschriftet `target.root_path` auch bei `MW_RUNTIME=docker` (`window.AppCapabilities.runtime === "docker"`) als *„Lokal-Pfad (Wurzelverzeichnis auf dem Mac):“* mit Placeholder *„z.B. /Volumes/Kino“*.
     - Zeigt bei `target.id === "pcloud"` starr *„Cloud-Speicher“* zusammen mit einem lokalen Pfadfeld ohne verständliche Erklärung, wann lokaler Ordner vs. `rclone`-Remote gilt.
     - Blockiert den Durchsuchen-Button unter Docker mit einem `alert("Lokales Browsen unter Docker deaktiviert.\n\nBitte gib den Pfad manuell an.")`, obwohl die App mit `window.openFolderPicker(..., { multiRoot: true })` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/app.js` Zeilen 508–555 & 6486–6585) und `/api/list-subfolders` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/api/project_api.py` Zeilen 264–297, abgesichert durch `is_path_allowed()` in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/core/helpers.py` Zeilen 113–141) bereits einen Web-Ordner-Browser für alle freigegebenen Wurzeln besitzt!
     - Gleichzeitig prüfen `bindBrowse("btn-settings-browse-inbox", ...)` / `outbox` im Tab „Allgemein“ noch blind `/api/browse-folder` (macOS-AppleScript), statt unter Docker ebenfalls den Web-Ordner-Browser zu nutzen oder sauber auf erlaubte Wurzeln zuzugreifen.

### Destilliertes Markt- & UX-Dossier (vorab erstellt)
Lies das vorbereitete Dossier unter:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-17-emby-settings-ux-116/marktrecherche.md`

### Bestehende Test- & Styling-Invarianten (wichtig für `grafiker` & `advocatus`)
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/tests/frontend/roadmap_112_collections.test.js` und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/tests/frontend/roadmap_113_emby_collections.test.js` prüfen bestehende Element-IDs (`#btn-collections-emby-sync`, `#btn-collections-emby-import`, `#settings-emby-block`, `#settings-emby-allow-self-signed`, `#btn-settings-emby-test`, `#settings-emby-local-prefix`, `#settings-emby-remote-prefix`, etc.) sowie mathematisch den 5-Theme-WCAG-AA-Kontrast (`>= 4,5:1` Text, `>= 3,0:1` `:focus-visible`, **kein** `in oklch` oder `color-mix` im Sammlungs-CSS-Abschnitt von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/gui/static/style.css`!).

---

## 3. Konkrete Beratungsfragen an die 3 Rollen

Bitte ermutigt alle Rollen ausdrücklich dazu, Unsicherheiten, Zielkonflikte, echte Kantenfälle und konkrete Code-Prüfaufträge ungeschönt offenzulegen:

1. **Richtungs-UX & Pending-Transparenz (`W5`) in `#collections-manage-dialog` (`produktberater` + `grafiker`):**
   - Wie gestalten wir Beschriftung, 1-Satz-Erklärung, Mengenzähler (`W5`) und visuelle Hierarchie zwischen **Medienwerkzeug → Emby** (`#btn-collections-emby-sync`), **Emby → Medienwerkzeug** (`#btn-collections-emby-import`) und **`+ Neue Sammlung`** (`#btn-collections-manage-new`), sodass ein Nicht-Techniker die Richtung in `< 2 Sekunden` versteht — auch wenn Emby deaktiviert ist (`0` Clutter) oder `0` vs. `N` Änderungen ausstehen?
2. **Automatische Emby-Stammpfad-Erkennung & `http://`-Entschlackung in `#settings-emby-block` (`produktberater` + `grafiker` + `advocatus`):**
   - Nach welchem exakten, fehlertoleranten Algorithmus sollte die automatische Stamm-Pfad-Erkennung (`emby_local_path_prefix` ↔ `emby_remote_path_prefix`) aus `nas_root` / `storage_targets` + `sync_categories` (`/Filme`, `/Serien`, `/Dokus/Einzelne Dokus`, `/Dokus/Doku-Serien` …) gegen Embys `locations` (`VirtualFolders`) matchen — und welche Kantenfälle muss `advocatus` absichern (z. B. `1:1`-gleiche Pfade `/media/Filme` ↔ `/media/Filme`, unterschiedliche Groß-/Kleinschreibung, Trailing Slashes, mehrere Storage-Volumes in Emby `/volume1/media/Filme` + `/volume2/archiv/Serien`, bereits manuell gesetzte Präfixe nicht ungefragt überschreiben, Windows-Backslashes in fremden Emby-Setups)?
   - Wie verhält sich `#settings-emby-allow-self-signed`, wenn der Nutzer von `https://` zurück auf `http://` wechselt (nur UI ausblenden oder Wert beim Speichern von `http://` auch sauber zurücksetzen/ignorieren)?
   - Wie lösen wir `W2` (`POST /api/settings` DNS-Check) sicherheitsneutral, ohne die LAN-/Tailscale-Whitelist aus `#113` (`FP2-F2`) aufzuweichen?
3. **Entwirrung von „Speicher & Sync“ & Docker-Ordner-Browser (`produktberater` + `grafiker` + `advocatus`):**
   - Welche konkreten Alltags-Labels, Platzhalter und kurzen Hilfen ersetzen die Mac-Altlasten (*„Wurzelverzeichnis auf dem Mac“*, *„/Volumes/Kino“*, verwirrendes *„Cloud-Speicher“* mit Lokal-Pfad, gelbe Roh-Docker-Warnbox bei Import-Quellen) abhängig von `MW_RUNTIME=docker` vs. `desktop` — ohne bestehende Settings-Keys oder das noch nicht gebaute Multi-Cloud-Datenmodell (`ROADMAP #1`) aufzureißen?
   - **Sicherheits-Kernfrage (`advocatus`) zum Docker-Ordner-Browser in den Einstellungen:** `openFolderPicker` nutzt `/api/list-subfolders`, das strikt gegen `is_path_allowed()` (`get_allowed_roots()`) prüft. Wenn ein Nutzer auf dem NAS bereits `/media` als `nas_root` gemountet hat, kann er damit sofort Unterordner wie `/media/imports` oder `/media/inbox` im Browser auswählen. Was aber, wenn ein neuer Mount (z. B. `/downloads` oder ein frisches `/media` beim Ändern des Wurzelpfads) noch *nicht* in `settings.json` gespeichert ist? Bleiben wir strikt auf `get_allowed_roots()` mit freundlichem Inline-Hinweis (*„Zeigt bereits freigegebene Ordner; neue Container-Mounts wie `/downloads` einmalig eintippen & speichern“*), oder gibt es eine eng begrenzte, sichere Lösung ohne Container-Root-Aufweichung (`/` oder `/config` niemals erlauben!)?

---

## 4. Erwartete Artefakte & Ausgabeformat

1. **Ungekürzte Rohoutputs der 3 Subagenten speichern unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-17-emby-settings-ux-116/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-17-emby-settings-ux-116/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-17-emby-settings-ux-116/advocatus.md`
2. **Synthese speichern unter:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-17-emby-settings-ux-116/synthese.md`
   - Pflichtbestandteile von `synthese.md`:
     - Kernaussagen je Rolle (`produktberater`, `grafiker`, `advocatus`)
     - Konsens & konkreter Text-/UX-Vorschlag für alle 3 Bereiche (Sammlungs-Dialog, Emby-Block inkl. Auto-Pfad-Algorithmus & `W2`, „Speicher & Sync“)
     - Transparente Dissens-Dokumentation (nichts glattbügeln)
     - `## Offene Fragen & Prüfhinweise für den Bauplan` strikt getrennt in:
       - `(a)` echte Richtungs-/Produktentscheidungen für Alex (nur falls wirklich offen; keine technischen Schein-Fragen erfinden)
       - `(b)` konkrete Code-Verifikationsaufträge für den Host-Agenten am echten Repository
     - Lizenz-/Referenzhinweis (`0` neue Abhängigkeiten)
     - Executive Recommendation (Empfehlung / Kurzbegründung / Trade-off & Risiko / ggf. Alex-Entscheidung)
3. *(Nur bei fundamentaler Blindheit, hier nicht zu erwarten, da Code & Dossier vorliegen: ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-emby-settings-ux-116/docs/sessions/2026-12-17-emby-settings-ux-116/informationsbedarf.md` mit `## A.` / `## B.` schreiben und stoppen.)*
