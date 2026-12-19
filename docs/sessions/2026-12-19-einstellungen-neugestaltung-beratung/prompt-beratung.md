# Kreativteam-Beratung (`Modus: beratung`) — Ganzheitliche, nutzerorientierte Neugestaltung der Einstellungsseite & hürdenfreie Ordner-Auswahl (inkl. `ROADMAP #121` & `#120.1`)

## 1. Modus, Rollen & strikte Leitplanken

- **Modus:** `Modus: beratung` (reine Vorab-Beratung & Meinungsrunde vor dem technischen Bauplan).
- **Zu konsultierende Subagenten (exakt diese drei, niemals `rechercheur`, niemals `repo-operator`):**
  1. `produktberater` (Nutzerwert, Informationsarchitektur, Alltags-Mentalmodell, MVP vs. Ballast)
  2. `grafiker` (Visuelle Hierarchie, Ordner-Landkarte, Progressive Disclosure, `docs/frontend-trust-redesign-audit.md`, konkrete HTML-Struktur-Mockups)
  3. `advocatus` (Sicherheitsgrenzen für Container-Mount-Erkennung & Ordner-Browser, Datenmodell-Migration `storage_targets`, Onboarding-/Save-Atomarität, Regressionsschutz für bestehende Deep-Links & DOM-IDs)
- **Strikte Verbote:**
  - Schreibe **keine** technische `briefing.md`, rate **keine** `Erlaubte Dateien`-Listen oder Testdatei-Zuschnitte und führe **keine** Code-Änderungen aus.
  - Durchsuche das Repository nicht flächig — arbeite primär mit diesem verifizierten Faktenpaket und dem Dossier `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/marktrecherche.md` (max. 2–4 gezielte Datei-Reads pro Subagent ausschließlich innerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/`).
  - Rufe niemals Pfade außerhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/` auf und lies niemals `.env`-Dateien.

---

## 2. Alex' Auftrag & Alltags-Schmerzpunkte (O-Ton)

Alex steuert das Medienwerkzeug im Alltag auf seinem NAS im Docker-Container (mit angebundenem Emby-Medienserver) und möchte `ROADMAP #121` bewusst zu einer **nutzerorientierten Neugestaltung der gesamten Einstellungsseite** ausweiten:

1. **Zu viel vorausgesetztes Technik-Wissen auf der gesamten Einstellungsseite:**
   - *„Betrifft das jetzt diese ganze Einstellungsseite, dass wir die noch mal neu gestalten, weil ich finde, sie ist nicht sehr nutzerorientiert, sondern man braucht schon sehr viel Wissen dafür?“*
2. **Orientierungsverlust („Wo sitzt das Medienwerkzeug, wo sitzen die Filme, was muss ich eingeben?“) & fehlender durchgängiger Ordner-Browser:**
   - *„Vor allen Dingen auch, was mir eben auch aufgefallen ist, dass ich jetzt gar nicht immer direkt unterscheiden konnte, wo sitzt das Medienwerkzeug, wo sitzen die Filme, also was muss ich da eingeben. Vor allen Dingen ohne irgendwie einen Browser zu haben, war das für mich ziemlich schwer und ich könnte mir vorstellen, dass das für manche auch halt einfach ziemlich schwer ist, wenn man da nicht groß browsen kann. Also wir müssen eigentlich einen Weg finden, damit man alles ganz leicht eigentlich eintragen kann.“*

---

## 3. Verifizierte Ist-Fakten aus der Codebasis (bereits vom Host-Agenten geprüft)

### A. Historisch gewachsene 6-Tab-Struktur in `#view-settings` (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/index.html` Z. 1227–1808)
- **Tab 1 `tab-paths` (*Lokale Arbeitsordner*):**
  - `settings-inbox-dir` + macOS-Finder-Augen-Button (`btn-settings-toggle-inbox`), `settings-outbox-dir` + macOS-Finder-Augen-Button (`btn-settings-toggle-outbox`).
  - **Geister-Feld `settings-profiles-path` (Z. 1265–1272):** `btn-settings-browse-profiles` ist in `app.js` nirgends gebunden, und `btn-save-settings` liest `#settings-profiles-path` beim Speichern überhaupt nicht aus!
  - `settings-local-folders-container` (*Zusätzliche lokale Ordner für Ordner-Browser*, `local_download_folders`) sowie 3 reine macOS-Auto-Finder-Checkboxen (`open_outbox_finder`, `open_nas_finder`, `open_pcloud_finder`) — werden heute auch unter Docker angezeigt.
- **Tab 2 `tab-sync` (*Speicher & Sync*):**
  - `settings-storage-targets-container`: 750-zeiliger imperativer Renderer `renderStorageTargets()` in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/gui/static/app.js` (Z. 8197–8954) mit Inline-Styles, offen sichtbarem internem Feld *„Eindeutige ID (Schlüssel): z.B. nas_dokus“*, doppelten Pfad-Eingabefeldern (`pathInput` + `guidedInput` auf der NAS-Karte) und Mac-SMB-Mount-Feldern (`nas_ip`, `nas_ip_backup`, `nas_share`), die sogar auf der `pcloud`-Karte (`app.js:8930-8932`) und im Docker-Betrieb gerendert werden!
  - `settings-import-sources-container` (*Globale Import-Quellen*) + Docker-Hinweisbox (`btn-docker-import-pick`).
  - `settings-sync-categories-section` (*Sync-Kategorien*): Rohe Flex-Zeilen mit editierbarem `ID (z.B. 1)`-Feld, `Name` und Unterordner-Pfaden je Ziel + `✨ Standard-Kategorien generieren`.
  - `settings-media-server` (`emby` / `jellyfin` / `plex`) + `#settings-emby-block` (in `#116`/`#209` bereits modernisiert mit Auto-Stammpfad-Erkennung `detect_emby_path_mapping` beim Verbindungstest, `http://`-Zertifikats-Ausblendung und `emby_auto_sync`).
- **Tab 3 `tab-docker-hardware` (*Docker & Hardware*):**
  - VAAPI-Hardware-Encoding-Diagnose (`#hardware-diagnostics-container`) + Anwendungs-Papierkorb / Quarantäne (`trash_auto_empty`, `trash_retention_days`, `#btn-trash-probe`, `#btn-trash-cleanup`).
- **Tab 4 `tab-notifications` (*Benachrichtigungen*):**
  - macOS-/Telegram-/WhatsApp-Job-Meldungen (`notify_macos` wird auch unter Docker gezeigt!), **mitten darin fachfremd versteckt die Metadaten-API-Keys (`settings-tmdb-key`, `settings-tvdb-key`, Z. 1582–1620)** sowie darunter die **Ordner-Größenüberwachung für Inbox/Outbox** (`set-monitor-enabled`, Schwellenwerte + macOS-/Telegram-/WhatsApp-Warnhaken).
- **Tab 5 `tab-appearance` (*Darstellung & Tools*):**
  - `settings-app-theme` (speichert als einziges Feld per Auto-Save sofort bei Auswahl!), `settings-smart-conversion-default` (H.265-Automatik), `settings-show-console` (Entwickler-Konsole), `btn-reset-merge-confirm`, `settings-group-system-update` (`btn-check-app-update`), `dependency-status-list` (`settings-check-dependency-updates` — unter Docker im Image fixiert) und `btn-restart-server`.
- **Tab 6 `tab-security` (*Sicherheit*):**
  - LAN-Passwortschutz (`btn-update-password` mit eigenem Sofort-Speichern + `btn-logout`) sowie `settings-telemetry-enabled`.

### B. Die 4 konkreten Ursachen für Alex' Ordner- & Browser-Blockade
1. **`ROADMAP #121` Klassifikations-Bug & Doppelhaltung:**
   - Onboarding (`btn-onboarding-next-4` in `app.js:1064-1074`) speichert `storage_targets = [{ id: "nas", name: "NAS Server", root_path: nasRoot, ... }]` **ohne `type: "nas"`** (und überschreibt dabei den zweiten Default-Slot `pcloud`).
   - `renderStorageTargets()` prüft an 6 Stellen strikt `target.type === "nas"`. Fehlt `type`, erscheint die `NAS Server`-Karte fälschlich als *„Cloud via rclone“*, sperrt den Ordner-Wähler (`browseBtn.disabled = true`) und blendet `.nas-guided-setup` + *„NAS-Verbindung prüfen“* komplett aus!
   - Parallel pflegen `gui/core/persistence.py` (Z. 145–207, 540–644), `onboarding_api.py` (Z. 39–49) und `app.js` redundante Alt-Felder (`nas_root`, `pcloud_dir`, `nas_sub`, `pcloud_remote`) neben `storage_targets[*].root_path` und `sync_categories[*].targets`. Zudem prüft `POST /api/onboarding/setup-settings` (`onboarding_api.py:28-53`) aktuell noch **nicht** gegen `_find_forbidden_settings_path`!
2. **Die Henne-Ei-Sperre im Docker-Ordner-Browser (`gui/core/utils.py:404-452`, `gui/api/project_api.py:264-296`, `gui/static/app.js:508-555`):**
   - `/api/list-subfolders` erlaubt nur Pfade innerhalb von `is_path_allowed()`, und `get_allowed_roots()` kennt ausschließlich Pfade, die **bereits in `settings.json` gespeichert** sind!
   - Hat ein Nutzer im Docker-Container z. B. `/media` oder `/downloads` als Volume eingebunden, ist dieser Pfad vor dem ersten manuellen Abtippen **nicht durchsuchbar** (`"Zugriff verweigert"`), und `#folder-picker-roots` bleibt leer, wenn weniger als 2 Wurzeln gespeichert sind.
3. **Fehlende Übersetzung „Wo sitzt das Medienwerkzeug vs. wo sitzen meine Filme?“:**
   - Dem Nutzer wird nirgends anschaulich gezeigt, welche Ordner für die App aktuell überhaupt eingebunden/sichtbar sind (inkl. freiem Speicherplatz, Schreibrecht und vorhandenen Unterordnern wie `Filme`, `Serien`), was der Unterschied zwischen **Arbeitsordnern der App** (Eingang/Inbox & Zwischenablage/Outbox), **Ziel-Bibliothek** (NAS / Cloud) und **Sicht des Medienservers** (Emby-Pfad vs. App-Pfad) ist.
4. **Uneinheitliches Speichern & `alert()`-Unterbrechungen (`gui/static/app.js:9511-9655`, `gui/api/system_api.py:237-270`):**
   - Klick auf `#btn-save-settings` feuert erst `POST /api/settings` und danach separat `POST /api/keys` für TMDb/TVDb (obwohl `POST /api/settings` in `system_api.py:238-253` `tmdb_api_key` und `tvdb_api_key` längst atomar mitspeichern kann!) und blockiert anschließend mit `window.alert("Einstellungen erfolgreich gespeichert!")`.
- **Zusätzlicher Mini-Hygiene-Punkt (`ROADMAP #120` Punkt 1):**
  - In `gui/api/project_api.py:2022-2035` (`_scan_inbox_suggestions`) liest der Inbox-Fuzzy-Fallback Serien-Profile noch direkt per `open()` ohne `profiles_lock` / `resolve_confined_profile_path` / `read_json_file`.
- **Bestehende Querverweise im restlichen Frontend:**
  - `gui/static/app.js` springt an 3 Stellen (`Z. 6138`, `Z. 14861`, `Z. 15088`) per `[data-settings-tab="tab-sync"]` und `#settings-sync-categories-section` gezielt zu den Kategorie-Zuordnungen.

---

## 4. Konkrete Beratungsfragen an das Team (Table Stakes vs. Ballast & Risiken)

Bitte beantwortet aus eurer jeweiligen Rollenperspektive kritisch und konkret (inkl. Benennung offener Fragen, Unsicherheiten und Prüfaufträge statt Glattbügeln):

1. **Aufgabenorientierte Informationsarchitektur (statt 6 Technik-Tabs):**
   - Welcher Tab-Zuschnitt (z. B. **4 klare Alltags-Reiter**: `1. Ordner & Bibliothek`, `2. Dienste & Konten` [TMDb/TVDb, Emby/Jellyfin/Plex, Telegram/WhatsApp], `3. Verarbeitung & Ansicht`, `4. System & Sicherheit` — oder ein noch klarerer Schnitt?) macht sofort ohne Vorwissen auffindbar, wo was liegt?
   - Wie halten wir die bestehenden Sprungmarken (`tab-sync` / `#settings-sync-categories-section`) und wichtigen Feld-IDs regressionsfrei kompatibel?
2. **Hürdenfreie Ordner-Auswahl & Lösung des „Wo sitzt die App vs. wo sitzen die Filme?“-Problems:**
   - Wie gestalten wir im Reiter *Ordner & Bibliothek* (und im `#modal-folder-picker`) eine **sofort verständliche Ordner-Übersicht & 1-Klick-Wahl**, sodass Nutzer im Docker- wie im Mac-Betrieb niemals Pfade blind abtippen müssen? (z. B. automatische Erkennung sicherer eingebundener Container-Volumes mit Speicherplatz-Anzeige, Schreibrechts-Ampel & Beispiel-Unterordnern + anklickbare Wurzel-Chips im Ordner-Wähler + 1-Klick-Unterordner-Erkennung für `Filme`, `Serien`, `Einzel-Dokus`, `Doku-Serien` unterhalb des gewählten Bibliotheks-Stammordners).
   - **Speziell für `advocatus`:** Welche exakten Sicherheits-Invariante muss eine automatische Mount-/Wurzel-Erkennung erfüllen (`/proc/self/mountinfo`-Filterung nur unter `MW_RUNTIME=docker` vs. Desktop-Verhalten, strikter Ausschluss von `/`, Systempfaden, `/config`, `APP_ROOT`, `DATA_DIR`, Docker-internen Bind-Mounts wie `/etc/hosts`/`/etc/resolv.conf`, Symlink-Escape-Schutz, Schließung der Validierungslücke in `onboarding_api.py`), damit `is_path_allowed()` niemals für Path-Traversal oder Informations-Leaks missbraucht werden kann?
3. **Radikale Entrümpelung & Umgebungs-Intelligenz (`MW_RUNTIME=docker` vs. `desktop`):**
   - Welche Felder/Buttons blenden wir unter Docker komplett aus (macOS-Finder-Augen, Auto-Finder, macOS-Meldungen, Mac-SMB-Felder auf NAS/Cloud, Homebrew-Abhängigkeits-Updatehaken)?
   - Was gehört in ruhige `<details>`-„Erweitert“-Bereiche (interne Kategorie-/Ziel-Schlüssel, manuelle Emby-Pfad-Übersetzung, Ordner-Größenwächter-Details, zusätzliche Browser-Wurzeln), und wie gehen wir mit dem unverdrahteten Geister-Feld `#settings-profiles-path` um?
   - Wie strukturieren wir die Speicherziel-Karten (`NAS / Lokale Bibliothek` vs. `Cloud-Speicher via rclone`) so sauber um, dass der 750-Zeilen-Spaghetti-Block aus `app.js` verschwindet (z. B. Extraktion nach `gui/static/js/settings_ui.js` analog zu `collections_ui.js` aus PR `#209`)?
4. **Ruhiges, vertrauenswürdiges Speicher- & Prüf-Verhalten:**
   - Wie lösen wir das Nebeneinander von globalem `Speichern`-Button (mit `alert()`), Theme-Auto-Save und Passwort-Button sauber und barrierefrei auf (z. B. sichtbare Sticky-Speicherleiste bei ungespeicherten Änderungen + Inline-Toast/Banner statt `alert()` + ein einziger atomarer `POST /api/settings` inkl. TMDb/TVDb-Keys)?

---

## 5. Erwartete Artefakte & Format-Pflichten

1. Lege die ungekürzten Original-Antworten jedes konsultierten Subagenten einzeln ab unter:
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/advocatus.md`
2. Schreibe die Gesamtsynthese mit klarer Rollen-Zuordnung (`[produktberater]`, `[grafiker]`, `[advocatus]`), dokumentiertem Dissens / verworfenen Alternativen, Referenz- & Lizenzhinweisen, dem Pflichtabschnitt `## Offene Fragen & Prüfhinweise für den Bauplan` — sauber getrennt in `(a) Richtungs- & Entscheidungsfragen an Alex` und `(b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code` — sowie einer **Executive Recommendation** nach:
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/synthese.md`
3. Nur bei fundamentalem Blindflug (falls trotz Faktenpaket keine seriöse Beratung möglich wäre): schreibe ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-settings-redesign/docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/informationsbedarf.md` (`## A.` / `## B.`) und stoppe; normale Code-Prüfaufträge gehören in Abschnitt `(b)` von `synthese.md`.
