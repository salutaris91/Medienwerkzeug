# Kreativteam-Auftrag — Beratender Chancen- & Produkt-Rückkanal nach Gate A2 (`ROADMAP #121` + `#120.1`)

- **Modus:** `Modus: chancen` (rein beratender Chancen- & Produkt-Rückkanal nach erfolgreichem Gate-A2-Bau — **kein** `advocatus`, **kein** `ABNAHME: JA/NEIN`, **niemals** `rechercheur` aufrufen!)
- **Zu konsultierende Subagenten:** `scout`, `produktberater`, `grafiker`
- **Arbeitsverzeichnis-Grenze (strikt einhalten!):** Lies und schreibe **ausschließlich** Dateien innerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign`. Greife niemals auf Pfade außerhalb dieses Worktrees zu und lies niemals `.env*`-Dateien. Nimm **keinerlei** Änderungen an Produktiv-, Test- oder `ROADMAP.md`-Dateien vor.

## 1. Gebauter & verifizierter Stand (`main..HEAD`, Etappen `E1`–`E3` `APPROVED`)

- **Freigegebener Bauplan (Referenz):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/briefing.md`
- **Vorab-Beratungs-Synthese (Referenz):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/synthese.md`
- **Projekt-Designsprache (Referenz):** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/frontend-trust-redesign-audit.md`

### Verifizierte Fakten zum gebauten Ergebnis (damit kein Repository-Crawling nötig ist)

1. **Etappe `E1` (Backend-Sicherheit, Speichermodell `#121`, Docker-Mount-Erkennung & `#120.1`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/core/utils.py` & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/core/helpers.py`: Harte Pfad-Sperrliste inkl. `/run`, `/host_mnt`, `/grpcfuse`, `/grpcfs` und exakter Config-Dateien (`settings.json`, `.env`, `rclone.conf`); `discover_docker_media_roots()` parst unter `MW_RUNTIME=docker` `/proc/self/mountinfo` (mit Oktal-Unescaping, Symlink-/System-FS-Filter, `free_bytes`, `total_bytes`, `access_state: writable|readonly|unreadable`, bis zu 6 `sample_subfolders`, 5s-TTL-Cache).
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/core/auth_middleware.py`: Cross-Site-Browser-Guard (`_is_cross_site_browser_request()`) auf allen mutierenden `/api/*`-Routen; `GET`-Allowlist vor Onboarding für `/api/system/mounted-roots` und `/api/list-subfolders`.
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/core/persistence.py`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/api/onboarding_api.py`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/api/system_api.py`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/api/project_api.py`: Deterministische Ziel-Klassifikation (`classify_storage_target` nie über `name`), partieller Onboarding-Merge (`pcloud` bleibt erhalten), autoritative Master-zu-Alt-Feld-Spiegelung ohne Resurrection-Bug beim Leeren von Pfaden, `env_lock` + `.env`-Rollback, JSON-Fehlervertrag ohne Pfad-Orakel in `/api/list-subfolders`, `profiles_lock` im Inbox-Fuzzy-Fallback (`#120.1`) sowie `GET /api/system/mounted-roots` (dokumentiert in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/API.md`).
2. **Etappe `E2` (4 Alltags-Reiter, Mac/Docker-Entrümpelung & Zwei-Klassen-Speicherleiste ohne `alert()`):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/index.html`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/app.js`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/style.css`:
     - Umbau von 6 Technik-Tabs auf **4 selbsterklärende Alltags-Reiter** (`role="tablist"`, `hidden="until-found"` + `beforematch`-Aufdeckung für `Cmd+F`, Legacy-Alias-Router `activateSettingsTab`/`openSettingsSection`):
       1. `Ordner & Bibliothek` (`#settings-tab-paths`)
       2. `Dienste & Verbindungen` (`#settings-tab-sync`: TMDb/TVDb ganz oben + Medienserver/Emby + Benachrichtigungen)
       3. `Verarbeitung & Ansicht` (`#settings-tab-appearance`: Farbthema mit Snapshot-isoliertem Sofort-Speichern, Smart-H.265, Speicherplatz-Wächter)
       4. `System & Schutz` (`#settings-tab-security`: LAN-Passwort, Papierkorb & Quarantäne, Update & Neustart via nativem `<dialog id="settings-confirm-dialog">`, `<details>` für Hardware/Konsole/Werkzeuge/Telemetrie).
     - Entfernung des Geisterfelds `#settings-profiles-path`; Ausblendung aller macOS-exklusiven Schalter unter `body.runtime-docker`.
     - Sticky-Speicherleiste `#settings-save-bar` (*Verwerfen* & *Einstellungen speichern*, `role="status"`, `aria-live="polite"`) mit einem einzigen atomaren `POST /api/settings` inkl. API-Keys und `0` `window.alert()`-Aufrufen.
3. **Etappe `E3` (3-Zonen-Ordnerlandkarte, 1-Klick-Container-Ordnerwahl & Renderer-Entschlackung `-370` Zeilen):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/index.html`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/app.js`, `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/style.css`:
     - **Zone 1 (*Wo arbeitet das Medienwerkzeug?*):** Anklickbare Docker-Laufwerkskarten (`.mw-mounted-root-card`) mit Pfad, Symbol+Text-Statuschip (`✓ Beschreibbar`, `⚠ Nur lesbar`, `✕ Kein Zugriff`), freiem Speicherplatz, bis zu 6 Unterordner-Chips, *Durchsuchen…* und *Als Bibliothek übernehmen*.
     - **Zone 2 (*Wo liegen deine fertigen Filme & Serien?*):** Entschlackte `.mw-storage-target-card` ohne Inline-Farbstyles, zusammengeführtes Ein-Feld-NAS-Pfadlayout, 2-Typ-Vorauswahl beim Hinzufügen, `.mw-sync-categories-table` ohne sichtbare ID-Spalte (IDs unter `<details>`) und 1-Klick-Unterordner-Erkennung (*Standard-Ordner zuordnen*). Einstellungs-Renderer-Block in `app.js` von `1.105` auf `735` Zeilen reduziert (`-370` Zeilen).
     - **Zone 3 (*Was sieht dein Medienserver?*):** Live-Übersetzungs-Karte mit `↔`-Pfeil (`/media/Filme/… ↔ /kino/media/Filme/…` bzw. `1:1 identisch`) + Sprungbutton zu `#settings-emby-block`.
     - **Aufgewerteter `#modal-folder-picker` (`z-index: 1000010`):** Sofort klickbare Docker-Mount-Wurzeln auch beim Kaltstart und im Onboarding Schritt 4 & 5, klickbare Brotkrümel (`#folder-picker-breadcrumbs`), `<details id="folder-picker-manual-details">` und `Escape`-Schließen; `205` mathematische WCAG-AA-Kontrastchecks über alle 5 Themes grün (`637` Backend-Tests + `418` Frontend-Tests grün).

*(Hinweis zur Token-Disziplin: Nutzt gezielte Stichproben-Reads an den oben genannten Dateien nur wo wirklich nötig — kein flächiges Durchsuchen des Repositories oder der Testsuiten!)*

## 2. Konkrete Leitfragen an `scout`, `produktberater` und `grafiker`

1. **Alltags- & Handtest-Blick (`produktberater` & `grafiker`):** Gibt es im neuen 4-Reiter-Fluss, in der 3-Zonen-Ordnerlandkarte, beim Zwei-Klassen-Speichern oder im neuen Ordner-Wähler (inkl. Onboarding Schritt 4/5) subtile Bedien- oder Verständlichkeits-Stolpersteine, auf die Alex beim Handtest auf dem Mac und auf dem NAS achten sollte?
2. **Kleine Abrundungen mit hohem Hebel — Quick Wins (`produktberater`, `grafiker`, `scout`):** Welche 1–3 sehr kleinen, risikoarmen Abrundungen würden die Einstellungs- und Einrichtungs-Erfahrung im Alltag noch spürbar runder machen?
3. **Spätere Ausbaustufen für die `ROADMAP` (`scout` & `produktberater`):** Welche weiterführenden Produkt-Chancen rund um Selbst-Diagnose, Einrichtungs-Komfort oder Medienbibliotheks-Verwaltung (ggf. inkl. etablierter, lizenzsauberer Bibliotheken) lohnen sich als optionale Kandidaten für spätere Roadmap-Punkte?

## 3. Verbindliches Ausgabeformat & Zielpfade

1. Speichere die **ungekürzten Rohoutputs** der drei konsultierten Rollen einzeln unter:
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-20-einstellungen-neugestaltung-chancen/scout.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-20-einstellungen-neugestaltung-chancen/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-20-einstellungen-neugestaltung-chancen/grafiker.md`
2. Schreibe die zusammengeführte, rollenzugeordnete Synthese (`[scout]`, `[produktberater]`, `[grafiker]`) ohne `ABNAHME: JA/NEIN` exakt nach:
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-20-einstellungen-neugestaltung-chancen/rueckkanal.md`
   strikt gegliedert in diese drei Überschriften:
   - `## 1. Stolpersteine für Alltag & Handtest (falls aufgefallen)` *(falls keine: `Keine aufgefallen.`)*
   - `## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)`
   - `## 3. Spätere Ausbaustufen (ROADMAP-Ideen)`
