# Synthese — Kreativteam-Beratung `Modus: beratung` (2026-12-19)

**Thema:** Ganzheitliche, nutzerorientierte Neugestaltung der Einstellungsseite & hürdenfreie Ordner-Auswahl (ROADMAP #121, mit #120/#120.1-Hygiene)
**Konsultierte Rollen:** [produktberater], [grafiker], [advocatus] (Rohoutputs ungekürzt in diesem Ordner: `produktberater.md`, `grafiker.md`, `advocatus.md`; Marktdossier: `marktrecherche.md`)
**Charakter:** reine Vorab-Beratung. Kein Bauplan, keine `Erlaubte Dateien`-Raten, keine Code-Änderungen. Der technische Bauplan wird anschließend vom Host-Agenten direkt am echten Code geschrieben.

---

## 1. Kernthesen je Rolle

### [produktberater]
- **Der 4-Reiter-Schnitt wiederholt den alten Fehler** (Technik-Domänen statt Nutzer-Absicht). Stattdessen: **Einrichtungs-Assistent oben** (3–5 kritische Karten: Arbeitsordner, NAS-Ziel, Medienserver, Status-Chip ✓/⚠, geführter Modal pro Thema) + **nur 3 Experten-Reiter darunter** („Verarbeitung & Export", „Benachrichtigungen", „System & Diagnose").
- **Status ≠ Einstellung:** Abhängigkeitsstatus, VAAPI-Diagnose, Server-Neustart sind System-Status und gehören auf eine spätere eigene System-Seite, nicht in Settings-Tabs.
- **Ordner-Karten-Muster (Sonarr/Radarr/Immich) ist der Kern-Heiler** für Alex' Schmerz: Auswahl in ≤2 Klicks ohne Pfad-Tippen; Emby-Pfad vs. App-Pfad muss immer nebeneinander sichtbar sein.
- **MVP klar geschnitten:** Assistent + Ordner-Browser vor dem Speichern + ruhiges Speichern + minimale Umgebungs-Intelligenz. Ausdrücklich NICHT im MVP: Sync-Kategorien-Umbau, System-Status-Seite, vollständige Tab-Ablösung, Emby-Pfad-Zuordnung.
- Geisterfeld `settings-profiles-path` **löschen** (toter Code); Sync-Kategorie-IDs automatisch vergeben, nie editierbar sichtbar.

### [grafiker]
- **Grundsätzlich für absichtsorientierte Reiter, aber 5 statt 4:** „Verarbeitung & Ansicht" ist ein semantischer Mischmasch aus drei Mentalmodellen. Vorschlag: **Ordner & Bibliothek / Verbindungen & Dienste / Verarbeitung / Darstellung / System.** Keine Seitenleiste (frisst NAS-Viewport-Raum, Over-Engineering für Vanilla-JS-SPA ohne Router).
- **Drei Zonen im Reiter „Ordner & Bibliothek"** beantworten Alex' Kernfrage visuell: ⓵ Wo arbeitet das Medienwerkzeug (Inbox/Outbox) · ⓶ Wo liegen deine Medien (Speicherziel-Karten) · ⓷ Was sieht dein Medienserver (Emby-Sicht, nur bei aktivem Medienserver). Emby-Pfad↔App-Pfad als **Mapping-Zeile mit Pfeil** statt isolierter Doppel-Felder.
- **Konkrete HTML-Mockups geliefert** (in `grafiker.md` §2): Root-Karten mit Status-Chip-System, Folder-Picker als natives `<dialog>` mit immer gefüllten Wurzel-Chips + Breadcrumb + manuelle Pfad-Eingabe nur im `<details>`; Speicherziel-Anlage als zweistufiger Typ-Wahl-Flow (NAS/Lokal/Cloud-Kacheln, dann nur passende Felder).
- **Speichern als Zwei-Klassen-Modell:** Sticky-Speicherleiste + Inline-Toast (kein `alert()`) für Batch-Felder; Theme und LAN-Passwort behalten sichtbares Sofort-Speichern mit `✓ Gespeichert`-Inline-Status. „Kein dritter Weg."
- **Alias-Migration für Regressionen:** zentraler `settingsTabMap` + `navigateToLegacyTab()` für die 3 `tab-sync`-Sprungmarken; Tab-Leiste mit `role=tablist`, 3px-`::after`-Unterstreicher ohne Font-Sprung, `hidden="until-found"` für Browser-Suche.
- **Inline-Styles im 750-Zeilen-Renderer sind ein theming-Blocker** (höhere Spezifität als Klassen → hebeln die 5-Theme-Kontrastpflicht aus) — deklarativer Renderer als Vorbedingung des Karten-Redesigns.

### [advocatus]
- **Härtester Befund (Blocker-Kandidat, `sicherheits-frage`, Klasse C):** `POST /api/onboarding/setup-settings` prüft aktuell **nicht** gegen `_find_forbidden_settings_path` — verbotene Pfade (`settings.json`, `.env`, `rclone.conf`, `DATA_DIR`, `/etc/passwd`) wären eintragbar und würden von `get_allowed_roots()` ggf. als Browse-Wurzeln übernommen. **Reihenfolge zwingend: erst Pfadmodell härten, dann Mount-Erkennung.**
- **Sicherheitsinvarianten der Mount-Erkennung:** Deny-vor-Allow (hart, vor UND nach `realpath`; `/`, `/proc`, `/sys`, `/dev`, `/etc`, `/run`, `/var`, `APP_ROOT`, `DATA_DIR`, Config-Verzeichnis; Docker-Einzel-Datei-Bind-Mounts `/etc/hosts`/`/etc/hostname`/`/etc/resolv.conf` als *file* erkennen und verwerfen); symmetrisches `realpath` auf Wurzel- UND Kandidatenseite; Präfixvergleich nur mit Pfad-Trenner (`/media` ≠ `/media2`); Case-Insensitive-Falle APFS + Unicode NFD/NFC; TOCTOU-robust (jeder statvfs/listdir-Aufruf exception-sicher); **nur `MW_RUNTIME=docker` darf automatisch erkennen — Desktop niemals „ganzes Dateisystem browsebar"** (bestehender `osascript`-Dialog bleibt der explizite Weg).
- **Dissens zum vollen Mount-Autodetect:** Erkennung nur als **Kandidatenliste**, die explizit bestätigt werden muss und die Allowlist **nie still** erweitert. Der Informationspreis (Mount-/Host-Struktur + Speicher + Unterordner) ist real; `list-subfolders` leakt heute schon interne Pfade in Fehlermeldungen (`project_api.py` Z. 277/280/296) — vor jeder Erweiterung fixen.
- **Migration `storage_targets`:** Typ-Heuristik über `name` **ablehnen** (kanonisch ist `id`; `type` beim Laden normalisieren); **Kompatibilitätslayer statt Datenumschreibung** (Image-Rollback auf dem NAS ist real: altes Image liest `nas_root`/`pcloud_dir` → Alt-Felder nie löschen, additiv + bidirektional spiegeln); vier konkrete Datenverlust-Szenarien S1–S4 benannt (u. a. Onboarding-Replace löscht pcloud-Slot).
- **„Atomarer" Save ist nicht automatisch atomar:** `save_env_keys` (.env) und `update_settings` (settings.json) sind zwei Speicher ohne Transaktion — der zusammengelegte Endpoint braucht Rollback oder zumindest feld-genaue Fehleranzeige (`field_feedback` auch im Fehlerpfad); Vorsicht vor Doppel-Save-Race Theme-Auto-Save/Passwort-Sonderpfad vs. neuer Speicherleiste und read-modify-write-Race bei zwei Browser-Tabs.

---

## 2. Einigkeit des Teams

1. **Ordner-Karten + 1-Klick-Auswahl statt Pfad-Tippen ist der Kern-Heiler** für Alex' Schmerz („wo sitzt die App, wo sitzen die Filme, ohne Browser kaum lösbar"). [produktberater] „exzellent — Kern-Heilungs-Punkt", [grafiker] liefert Mockups (Root-Karten, Wurzel-Chips, Breadcrumb), [advocatus] trägt mit, solange die Auswahl eine **explizite Bestätigung** ist und die Kandidaten vor der Anzeige durch Deny-Liste + `realpath` laufen.
2. **Das Henne-Ei-Problem muss vor dem ersten Speichern lösbar sein** — alle drei Rollen bestätigen das Jellyfin/Plex/Sonarr-Muster aus dem Dossier als richtige Richtung (mit der advocatus-Bremse: gefiltert, bestätigt, desktop-seitig anders).
3. **Kein `alert()`, ein Speichern-Ablauf statt drei:** Inline-Status/Toast (`role="status"`, `aria-live="polite"`), ein Request statt settings+keys getrennt. Theme + LAN-Passwort behalten ein eigenständiges, visuell sauber ausgezeichnetes Sofort-Speichern ([produktberater] + [grafiker] einig; [advocatus] fordert, die Race-Fälle dieser Sonderpfade gegen die neue Speicherleiste explizit zu behandeln).
4. **Umgebungs-Intelligenz:** macOS-Felder (Finder-Augen, Auto-Finder, `notify_macos`, Mac-SMB-Felder auch auf Cloud-Karten) verschwinden unter Docker ersatzlos ([grafiker]: „Verschwinden statt Friedhof"; Ausgrauen nur, wenn der Mac-Nutzer die Existenz des Features erkennen muss).
5. **Interne Details raus aus der Hauptansicht:** Ziel-Schlüssel („Eindeutige ID"), Kategorie-IDs, manuelle Emby-Pfad-Feinarbeit, zusätzliche Browser-Wurzeln → `<details>` „Erweitert". Geisterfeld `settings-profiles-path` → löschen ([produktberater] direkt, [grafiker] via „Kein-Friedhof"-Regel, nur verifizieren, dass kein geplantes Feature es braucht).
6. **Regressionsschutz ist Pflicht:** die 3 `data-settings-tab="tab-sync"`-Sprünge und `#settings-sync-categories-section` sind öffentliche Schnittstellen → Alias-Mechanismus ([grafiker]) + Grep-Verifikation ([advocatus]).
7. **Designsprache & Dependencies:** 0 neue Bibliotheken; „Boring trust" (matte Flächen, 1px-Haarlinien, Lucide-Inline-SVGs statt Emoji — [grafiker] streicht auch das ✨-Sonder-Styling „Standard-Kategorien generieren"), Status-Chips immer mit Textlabel (Farbe nie alleiniges Signal), 5-Theme-Kontrastpflicht ≥ 4,5:1.

---

## 3. Dissens & verworfene Alternativen (Pflichtdokumentation)

| # | Alternative | Verworfen von | Grund | Verbleibendes Restrisiko |
|---|---|---|---|---|
| D1 | **4-Reiter-Schnitt exakt wie vorgeschlagen** | [produktberater] (reproduziere Technik-Domänen-Denken), [grafiker] („Verarbeitung & Ansicht" = Mischmasch aus Darstellung/Arbeitsverhalten/Systemwartung) | Zwei Gegenmodelle: [produktberater] will **Assistent-oben + 3 Reiter**, [grafiker] will **5 Reiter ohne Assistent-Modal-Flow** | **Unentschieden — Richtungsfrage an Alex (Frage A1).** Beide teilen die Absichts-Orientierung; der Streit ist „geführter Flow als Primärmetapher" vs. „klare Reiter + Zonen". |
| D2 | **Linkes Seitenmenü statt Tabs** | [grafiker] | Frisst auf 1280–1440px NAS-Viewports Formularraum; SPA ohne Router → Over-Engineering | — |
| D3 | **Mount-Autodetect im Stil Jellyfin/Plex (alle Mountpoints sofort voll durchsuchbar, Allowlist wird implizit befüllt)** | [advocatus] (abschwächt, nicht ablehnend) | Konterkariert die Allowlist-Sicherheitsleistung; Mount-/Host-Struktur-Leak; Desktop-Falle | [grafiker]s „Wurzel-Chips immer gefüllt" ist NUR kompatibel, wenn Backend die Kandidaten bereits gefiltert liefert und die Auswahl explizit bestätigt wird — dieser Kompromiss muss im Bauplan explizit formuliert werden. |
| D4 | **Typ-Heuristik über `name`/`id` für fehlendes `type`-Feld** | [advocatus] | Nutzer kann bewusst `type=pcloud` bei Name „NAS Server" haben; Normalisierung beim Laden über kanonische `id`, nie raten | — |
| D5 | **Datenumschreibung/Migration der Alt-Felder (`nas_root`, `pcloud_dir`, …)** | [advocatus] | NAS-Image-Rollback ist real (AGENTS.md-Deployment-Notiz): altes Image braucht die Alt-Felder → Kompatibilitätslayer, additiv, bidirektional gespiegelt | Längere doppelte Datenhaltung im Code (bewusster Preis). |
| D6 | **Obligatorischer Einrichtungs-Assistent (Sonarr-Stil) bei jedem Erststart** | [produktberater] selbst verworfen | Alex nutzt die App bereits; Pflichtflow stört bestehenden Betrieb → optional, aber prominent | — |
| D7 | **„Set as Default"-Toggle für Zielbibliotheken (Sonarr-Muster)** | [grafiker] | Sync schreibt dorthin — höhere Konsequenz verdient explizite Button-Aktion mit Bestätigung statt Toggle | — |
| D8 | **Vereinheitlichung aller Speichervorgänge auf genau einen Button** | [grafiker] + [produktberater] einig dagegen | Theme/Passwort sind Einzelfelder mit Sofort-Wirkungserwartung → Zwei-Klassen-Modell; [advocatus] ergänzt: Sonderpfade dürfen nicht mit der Speicherleiste racen | Mischverhalten bleibt komplex — Bauplan muss die Race-Fälle explizit designen. |
| D9 | **Vollständiger 6-Tab-Ersatz in einem Schritt** | [produktberater] | Risiko/Scope; MVP zuerst, alte Tabs bleiben übergangsweise | Übergangsphase zeigt gemischte Strukturen (bewusst in Kauf genommen). |
| D10 | **Drei Status-Chips-Farbvarianten ohne Textlabel / Glow-Effekte** | [grafiker] (gegen Audit verifiziert) | „Farbe darf nie der einzige Statusträger sein" (Audit Z. 160); Glassmorphism verstößt gegen Trust-Sprache | Kontrastwerte aller neuen Chips über 5 Themes sind trotzdem erst im Handtest bewiesen (kein automatisiertes Tool vorhanden). |

**Eskalations-Klassifikation (nach [advocatus], vom Host-Agenten als ausgelöst behandelt):**
- **`sicherheits-frage`-Blocker:** fehlender Forbidden-Check im Onboarding-Endpoint; Auth-/LAN-Passwort-Abdeckung von `/list-subfolders` + künftigem Mount-Endpoint; `realpath`-Symmetrie auf Kandidatenseite. → **Vor jedem Bauplan mit Alex zu klären/härten; keine Umsetzungsempfehlung, die diese Punkte überspringt.**
- **`design-frage`-Blocker:** Master-Feld-Entscheidung `storage_targets` vs. Alt-Felder + Migrationsstrategie (Kompatibilitätslayer) + Datenverlust-Szenario S1 (Onboarding überschreibt pcloud-Slot).

---

## 4. Referenz- & Lizenzhinweise (Compliance)

- **Neue Abhängigkeiten: 0** — Mount-/Speicherplatz-Erkennung mit Python-Stdlib (`os`, `statvfs`, `/proc/self/mountinfo`-Parsing im Eigenbau, Format ist Kernel-ABI, kein Drittcode).
- **Lucide-Icons (ISC):** bereits vorhanden; bei gebündelter Auslieferung der neuen SVGs Copyright-/Permission-Notice in einer `THIRD-PARTY-NOTICES`-Datei dokumentieren ([advocatus]: geringer Aufwand, formell nötig).
- **Referenz-Apps (Home Assistant, Jellyfin, Plex, Sonarr, Radarr, Immich, Synology DSM):** ausschließlich Muster/Inspiration, kein kopierter Code, keine Fremd-Screenshots. [grafiker] hat je Muster explizit „übernommen" vs. „bewusst ignoriert" dokumentiert.
- **Mobbin-Connector:** Tarif-Sperre, nicht genutzt (Dossier-Hinweis) — keine Außenwirkung, kein Lizenzbedarf.
- **Bestehendes Compliance-Risiko (aus AGENTS.md/advocatus):** `data/settings.json`, `.env`, `rclone.conf` dürfen nicht ins Image eingebacken werden (Befund 30.08.2026) — relevant für die Schwere des Onboarding-Blockers, im Bauplan zu verifizieren.

---

## Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

1. **A1 — Informationsarchitektur (Kernentscheidung, aus Dissens D1):**
   - Option A ([produktberater]): geführter Einrichtungs-Assistent (Status-Karten) oben + 3 schlanke Experten-Reiter darunter.
   - Option B ([grafiker]): 5 absichtsorientierte Reiter (Ordner & Bibliothek / Verbindungen & Dienste / Verarbeitung / Darstellung / System) mit drei Zonen im Ordner-Reiter, kein separater Assistenten-Flow.
   - Option C: Original-4-Reiter-Schnitt (von beiden Rollen aus verschiedenen Gründen abgelehnt).
   - **Empfehlung des Teams (siehe Executive Recommendation): Option B als Grundgerüst + die leichteste Variante von Option A (ein „Einrichtungsstatus"-Kartenblock obenauf) — aber das ist deine Richtungsentscheidung.**
2. **A2 — Sicherheits-Policy LAN-only (aus `sicherheits-frage`):** Sollen `/api/list-subfolders` und der neue Mount-Erkennungs-Endpoint nur mit aktivem LAN-Passwort erreichbar sein? Mount-/Host-Struktur-Auflistung ohne Auth gilt [advocatus] als grenzwertig, Secret-Pfade als nie akzeptabel. (Policy-Entscheidung, technisch nicht ableitbar.)
3. **A3 — Migrationsstrategie (aus `design-frage`):** Bestätigung des [advocatus]-Kompatibilitätslayers (`storage_targets` = Master, Alt-Felder werden nur gespiegelt und nie gelöscht) statt Datenumschreibung — mit Begründung Image-Rollback auf dem NAS.
4. **A4 — Geisterfeld `settings-profiles-path`:** löschen ([produktberater]/[grafiker]-Empfehlung) oder steckt ein geplantes Profile-Feature dahinter?
5. **A5 — Sync-Kategorien im Alltag:** Brauchst du sie überhaupt sichtbar ([produktberater] fragt, ob reines Datenmodell-Detail)? Falls ja: Tabelle oder Karten ([grafiker] schlägt Tabelle mit Kategorie-Chips + `<details>` „Interne IDs" vor).
6. **A6 — Sofort-Speicher-Klasse:** Theme + LAN-Passwort bleiben Sofort-Speichern — gibst du weitere Felder dafür frei (z. B. Medienserver-Auswahl emby/jellyfin/plex)?
7. **A7 — Emby-Pfad-Erklärungstiefe:** reicht die Mapping-Zeile mit Pfeil ([grafiker]) oder brauchst du zusätzlich eine Beispiel-Erklärung („App schreibt X → Emby erwartet Y")? Und: Emby-Pfad-Zuordnung im MVP ([grafiker] will sie als Zone 3) oder später ([produktberater] schiebt sie raus)?
8. **A8 — Scope der ersten Ausbaustufe:** [produktberater]-MVP-Liste (Assistent-Kern + Ordner-Browser + ruhiges Speichern + Umgebungs-Intelligenz) vs. großer Wurf inkl. aller 6 Tabs — Empfehlung ist das MVP (Dissens D9).

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

1. **Pfadmodell (vor allem anderen, Blocker-Vorbereitung):** Prüfen, ob `is_path_allowed()`/`_is_same_or_subpath` `realpath` **symmetrisch** auf Wurzel- und Kandidatenseite anwenden (aktuell nur Kandidatenseite mit `abspath` in `project_api.py` Z. 275 belegt — Symlink-Escape-Vektor); vollständigen Katalog von `_is_forbidden_allowed_root`/`_find_forbidden_settings_path` dokumentieren (abgedeckt: `settings.json`, `.env`, `rclone.conf`, `APP_ROOT`, `DATA_DIR`, `/etc/passwd`, `/proc`, `/sys`, `/dev`, `/`?); Mountinfo-Kandidaten müssen dir-vs-file unterscheiden (Docker-Einzel-Datei-Bind-Mounts `/etc/hosts`/`/etc/hostname`/`/etc/resolv.conf` aussieben).
2. **Onboarding-Endpoint:** `_find_forbidden_settings_path`-Check in `POST /api/onboarding/setup-settings` ergänzen (gleicher Check wie `POST /api/settings`); prüfen, ob Onboarding `storage_targets` merged statt ersetzt (Datenverlust-S1: pcloud-Slot) und ob der zweite Default-Slot `pcloud` im Default-Datenmodell existiert.
3. **Auth-Abdeckung:** Verifizieren, ob der LAN-Passwort-Schutz als globaler `before_request` wirkt oder nur auf Teil-Endpoints; CSRF-Status der state-changing Endpoints; ob `/api/list-subfolders` heute ungeschützt enumerierbar ist.
4. **Speicher-Atomarität:** Prüfen, ob `save_settings`/`update_settings` write-to-temp + `os.replace` nutzt; Reihenfolge/Rollback `save_env_keys` vs. `update_settings`; dass `field_feedback` auch im Fehlerpfad zurückgegeben wird; ob `POST /api/settings` TMDb/TVDb tatsächlich schon atomar speichert (Faktenpaket-Behauptung, Z. 238–253).
5. **Pfad-Leak in Fehlermeldungen:** `project_api.py` Z. 277/280/296 geben interne Pfade/`str(e)` zurück — vor jeder Mount-Erkennung auf Alltagswort-Fehlermeldungen umstellen.
6. **Regressions-Greps (gezielt, nicht flächig):** alle Referenzen auf `tab-paths`/`tab-sync`/`tab-docker-hardware`/`tab-notifications`/`tab-appearance`/`tab-security` (auch in Tests, Doku, Deep-Links — nicht nur die 3 bekannten app.js-Stellen); Feld-IDs (`settings-inbox-dir`, `settings-outbox-dir`, `settings-emby-*`, `settings-nas-*`, `settings-pcloud-*`) außerhalb der Settings-View; Referenzen auf `renderStorageTargets()`; Init-Reihenfolge bei Extraktion nach `gui/static/js/settings_ui.js` (analog `collections_ui.js` aus PR #209 — kein doppeltes `DOMContentLoaded`).
7. **Umgebungs-Flag:** existiert ein zuverlässiges `isDocker`/`MW_RUNTIME`-Flag in Backend und Frontend; wie wird es an das Frontend übergeben?
8. **Mountinfo-Bestand:** Gibt es bereits Mount-/Volume-Erkennungscode? Welche Volumes definiert `docker-compose.yml`/`compose.orbstack.yml` real (Alex' Umgebung: `/media`, `/downloads`, `/config` o. ä.)? Edge-Cases im Parser: `\040`-Escapes (Leerzeichen), FUSE/SHFS (Unraid), `/host_mnt`/`/grpcfs` (macOS Docker Desktop → Host-Leak), DSM-Config-Bind-Mounts.
9. **Emby-Erkennung:** Signatur/Aufrufweg von `detect_emby_path_mapping` prüfen und ob es für die Zone-3-Mapping-Zeile wiederverwendbar ist; leerer Emby-Zustand darf nicht als „keine Ordner" fehlgedeutet werden.
10. **Browser-Matrix:** `hidden="until-found"` + natives `<dialog>` gegen die Zielbrowser von Alex' NAS-Zugriffen prüfen; Fallback (`hidden` + JS, bestehende Overlay-Klasse) einplanen; bestehende Overlay-Logik des `#modal-folder-picker` auf `<dialog>`-Kompatibilität prüfen.
11. **Theming-Blocker:** Inline-Styles im 750-Zeilen-Renderer gegen Klassentheming austauschen (Spezifität hebelt 5-Theme-Pflicht aus); kurzes Kontrast-Prüfscript (CSS-Variablen × neue Chip-/Toast-/Border-Farben, Formel `(L1+0.05)/(L2+0.05)`) vor dem Handtest schreiben — besonders `amber-warmth` und `superfood-light`.
12. **Hygiene-Huckepack (#120.1):** `_scan_inbox_suggestions` (`project_api.py` Z. 2022–2035) liest Profile ohne `profiles_lock`/`resolve_confined_profile_path`/`read_json_file` — im Bauplan als eigener kleiner Punkt mitführen.
13. **Image-Hygiene:** verifizieren, dass `data/settings.json`, `.env`, `rclone.conf` nicht ins Build-Image gelangen (Dockerfile/.dockerignore prüfen) — Schwere-Einstufung des Onboarding-Blockers hängt daran.
14. **Achtung beim Bauplan:** Race Theme-Auto-Save vs. Batch-Save (ein `POST /api/settings` aus zwei Quellen), read-modify-write ohne Versionierung bei zwei offenen Tabs, TOCTOU auf verschwundene Volumes (jeder statvfs/listdir exception-sicher), `os.access(W_OK)`-Ampel ist auf NFS/SMB unzuverlässig (nicht crashen, defensiv labeln), DATA_DIR hart aus jeder Browse-/Mount-/Vorschlagsliste werfen, `statvfs` lazy/cached bei vielen Mounts.

---

## Executive Recommendation

**Reihenfolge — Blocker zuerst mit Alex klären (Vorrang der Eskalation, ausgelöste `sicherheits-frage` + `design-frage`):**

1. **Erst die Sicherheits-Härtung, dann jede Ordner-Browser-Erweiterung** (Entscheidung A2 + Prüfaufträge b1–b5). Die Mount-Erkennung vergrößert genau die Allowlist-Fläche, die heute durch den ungeprüften Onboarding-Endpoint und die asymmetrische `realpath`-Prüfung am schwächsten ist. Kurzbegründung: Ein Ordner-Browser, der zu früh „bequem" alles zeigt, macht alle Allowlist-Mühe des bestehenden Codes zunichte. Trade-off: Die Härtung ist unsichtbare Vorarbeit ohne direkten Nutzer-Lustgewinn — sie gehört trotzdem in Etappe 1.
2. **Dann Richtungsentscheidung A1 (Empfehlung des Host-Agenten, stellvertretend zusammengeführt, Entscheidung bleibt bei Alex):** [grafiker]s **5 absichtsorientierte Reiter + drei Zonen im Ordner-Reiter** als Grundgerüst, weil es die bestehende `data-settings-tab`-Architektur regressionsarm weiternutzt (Alias-Mechanismus statt Modal-Flow-Neuanlage) — **plus** die leichteste Form von [produktberater]s Assistenten als reiner **Einrichtungsstatus-Kartenblock** (✓/⚠-Chips, tiefergelinkt in die Zonen) obenauf, ohne separaten Pflicht-Modal-Flow. Verworfene Alternativen bleiben gemäß §3 dokumentiert (D1/D6/D9). Wichtigster Trade-off dieser Empfehlung: Sie verzichtet auf den konsequenteren Guided-Flow und nimmt in Kauf, dass seltene Einstellungen weiterhin gescrollt/gesucht werden müssen — dafür bleibt der Umbau in bestehenden Tabs/IDs machbar.
3. **Datenmodell nach [advocatus]:** `storage_targets` = Master, `type`-Normalisierung beim Laden über kanonische `id`, Kompatibilitätslayer mit bidirektionalem Spiegel der Alt-Felder (A3 bestätigen lassen), Onboarding auf Merge umstellen (S1).
4. **MVP-Schnitt nach [produktberater]** (A8): Ordner-Karten + bestätigte Mount-Kandidaten + Wurzel-Chips/Breadcrumb im Picker, Typ-Bug-Fix, ein atomarer Save mit Sticky-Leiste + Toasts (Theme/Passwort bleiben Sofort-Klasse, A6), Umgebungs-Intelligenz, Geisterfeld löschen (A4). Später: Sync-Kategorien-Tabelle (A5), Emby-Mapping-Zone (A7), System-Status-Seite, `settings_ui.js`-Extraktion als sauberer Anlass für den Renderer-Ersatz.
5. **Zeitschätzung in zwei getrennte Töpfe (kein Solo-Dev-Timeline-Denken):** KI-Umsetzung je Etappe ist schnell (Stunden); der echte Engpass ist **Alex' Review**: Handtest des Ordner-Flows auf dem NAS, Migrationstest an einer echten `settings.json`-Kopie (Rollback-Szenario), und der 5-Theme-Kontrastcheck — dafür bewusst Runden einplanen; das Kontrast-Script (b11) vor dem Handtest, um Review-Runden zu sparen.

**Konkreter nächster Entscheidungspunkt für Alex:** A1 (Reiter-Schnitt) + A2 (LAN-only-Schutzpolicy) + A3 (Migrationsstrategie) beantworten — danach schreibt der Host-Agent den technischen Bauplan am echten Code.
