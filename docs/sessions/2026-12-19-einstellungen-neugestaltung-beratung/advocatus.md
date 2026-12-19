# Rohoutput — advocatus (Kreativteam-Lauf `beratung`, 2026-12-19)

> **Metadaten (keine Rollenaussage):** Session `2026-12-19-einstellungen-neugestaltung-beratung`, Modus `beratung`, Rolle `advocatus`. Folgender Text ist die ungekürzte Original-Antwort des Subagenten (task `ses_d6fed42dcffeOaIurSRNSI7heW`), ohne redaktionelle Änderung durch den Host-Agenten.

---

# Risikogutachten (advocatus) — ROADMAP #121, Einstellungsseiten-Umbau + Mount-/Ordner-Erkennung

**Gelesene Stellen (belegte Grundlage):** `gui/core/utils.py` Z. 390–452 (Forbidden-/Allowed-Root-Logik), `gui/api/onboarding_api.py` Z. 27–69, `gui/api/project_api.py` Z. 264–296 (`/list-subfolders`), `gui/api/system_api.py` Z. 225–284 (`POST /api/settings`).
**Nicht gelesen und daher explizit „am echten Code zu prüfen“:** die Funktion `is_path_allowed()` selbst (im Faktenpaket als utils.py Z. 404–452 referenziert — dort liegt faktisch `get_allowed_roots()`; die Kandidaten-Prüfung liegt davor), der Auth-Decorator/LAN-Passwort-Mechanismus, `save_settings`/`update_settings`/`save_env_keys` (Atomarität), `_find_forbidden_settings_path` und `_is_forbidden_allowed_root` (vollständiger Ausschlusskatalog), `_is_same_or_subpath`.

---

## 1. Sicherheitsinvarianten der Mount-/Wurzel-Erkennung

**Befund aus dem Code:** `get_allowed_roots()` (`utils.py` 404–452) ist die *Wurzel-Seite* der Allowlist und arbeitet bereits sauberer als die Kandidaten-Seite: Jede Wurzel wird `strip()`-t, via `os.path.realpath(os.path.expanduser(p))` aufgelöst und **vor und nach** `realpath` gegen `_is_forbidden_allowed_root` geprüft. `os.listdir`/`is_path_allowed` sind damit gegen die *resolved* Wurzeln gesichert.

**Gegenläufiger Befund:** `/list-subfolders` (`project_api.py` 275) macht auf der Kandidaten-Seite **nur** `os.path.abspath(os.path.expanduser(path_str))` — **kein** `realpath` — und ruft dann `is_path_allowed(folder_path)`. Das ist der klassische Symlink-Escape-Vektor: Ein Symlink, der *lexikalisch* (abspath) innerhalb einer erlaubten Wurzel liegt, aber per `realpath` auf `/etc` oder `DATA_DIR` zeigt (oder umgekehrt), hängt davon ab, ob `is_path_allowed` auf der Kandidaten-Seite ebenfalls `realpath` anwendet. **Am echten Code zu prüfen:** ob `is_path_allowed`/`_is_same_or_subpath` beide Seiten resolved vergleicht (Z. 390–400 zeigt das Muster nur für den *Forbidden*-Zweig, nicht für die Allow-Prüfung).

**Mindestbedingungen, damit eine Mount-Erkennung `is_path_allowed()` nie missbrauchbar macht:**

1. **Deny-vor-Allow, hart kodiert, vor `realpath` UND danach.** Ausschluss von `/`, `/proc`, `/sys`, `/dev`, `/etc`, `/run`, `/var`, `APP_ROOT`, `DATA_DIR` sowie dem Config-/Persistence-Verzeichnis (wo `settings.json`, `.env`, `rclone.conf` liegen). Docker hängt als **Einzel-Datei-Bind-Mounts** `/etc/hosts`, `/etc/hostname`, `/etc/resolv.conf` ein — die erscheinen in `mountinfo` als *file*, nicht *dir*; eine Erkennung, die nur „ist in mountinfo“ prüft, würde sonst `/etc` als „Volume“ anbieten. Erkennung muss **dir-vs-file unterscheiden** und alles unter den Deny-Prefixen verwerfen.
2. **Symmetrisches `realpath`** auf *beiden* Seiten des Vergleichs (Wurzel **und** Kandidat), plus Präfix-Prüfung mit Path-Trenner, sodass `/media` nicht `/media2` oder `/mediaXYZ` freigibt und `..`-Sequenzen nach `realpath`/Normierung neutralisiert sind. Ein reiner `startswith(root)`-Stringvergleich ist unzureichend.
3. **Case-Sensitivity ist ein echter Plattform-Spalt:** Linux/ext4 ist case-sensitiv, macOS APFS (Default) **case-insensitiv**. Dieselbe Präfix-Prüfung, die auf Linux korrekt ist, ist auf macOS löchrig (`/Media` vs `/media`). Dazu **Unicode-Normalisierung**: macOS liefert NFD, Linux NFC; ein Vergleich ohne Normalisierung lässt zwei Darstellungen desselben Pfads durch. Die Mount-Erkennung selbst betrifft vorrangig Linux/Docker, aber die *Desktop*-Variante des Browsers erbt diese macOS-Fallen.
4. **Informationspreis von `statvfs` + Unterordner-Vorschau an fremden Mounts:** Die Erkennung exponiert die **Liste aller Mounts** (= Host-/Container-Struktur) plus freien Speicher plus lesbare Unterordner. Das ist ein realer Leak. Unter LAN-only **mit aktivem LAN-Passwort** tolerierbar; **ohne** Schutz ist die Mount-Liste eine Enumerationsfläche.
5. **Race/TOCTOU:** Volume verschwindet zwischen Erkennung und Auswahl → `os.listdir`/`statvfs` wirft. `get_allowed_roots(check_exists=True)` filtert per `os.path.exists`, aber das schließt die Lücke nicht (exists-true, dann listdir-Exception). Jeder Browse-/statvfs-Aufruf muss Exception-sicher sein; ein Crash auf verschwundenem Mount ist eine DoS-/Robustheitslücke.
6. **macOS (kein `/proc`):** `mountinfo`-Parsing existiert dort nicht. Die Desktop-Variante darf das **niemals** durch „ganzes Dateisystem browsebar“ ersetzen — auch nicht als Privat-PC: Eine einzige Frontend-Schwachstelle (XSS) würde dann beliebige Systempfade browsen/wählen lassen, und `get_allowed_roots` mit `/` als Wurzel würde die Forbidden-Filter unterlaufen, falls `/` nicht explizit geblockt ist. Desktop bleibt bei expliziter Nutzerwahl (der `osascript`-Dialog existiert bereits, Z. 250 ff.) oder ausschließlich explizit bestätigten Ordnern.

**Laufzeit-Gate:** Nur `MW_RUNTIME=docker` (Headless, durch Container-Grenzen vorgefilterte Umgebung) darf automatisch erkennen; `desktop` darf **nicht** automatisch browsen.

---

## 2. Datenmodell-Migration `storage_targets`

**(a) Fehlendes `type`-Feld.** **Heuristik über `name` ist abzulehnen**: Ein Nutzer kann bewusst `type=pcloud` bei `name="NAS Server"` haben; die Klassifikation über `name`/`id` ist dann falsch. Der kanonische Schlüssel ist **`id`** (Default-Slots `nas`/`pcloud`), `type` ist ein abgeleitetes, beim Laden normalisiertes Feld — **nie** aus `name` geraten. Fallstrick `id`-Kollision: Zwei Einträge mit derselben `id` (z. B. durch das belegte Onboarding-Überschreiben) müssen dedupliziert werden, ohne einen der beiden Pfade zu verlieren.

**(b) Doppelhaltung Alt-Felder ↔ `storage_targets`.** Empfehlung: **`storage_targets[*].root_path` ist Master**; `nas_root`, `pcloud_dir` (und `nas_sub`, `pcloud_remote`) sind *rekonstruierte* Felder, die beim Laden aus dem Master regeneriert werden — **nicht umgekehrt**. Der heutige Re-Sync in `onboarding_api.py` Z. 44–48 folgt dem Muster (storage_targets → Alt-Felder), aber nur in einer Richtung und nur bei `id in {nas, pcloud}`. Divergenz-Gefahr: Wenn je ein Alt-Feld *zurück*schreibt, gewinnt der veraltete Wert. Schreibreihenfolge atomar: komplettes `settings`-Dict bauen, dann **ein** `save`. **Am echten Code zu prüfen:** ob `save_settings`/`update_settings` write-to-temp + `os.replace` ist (sonst Partial-Write = korrupte `settings.json`).

**(c) Abwärtskompatibilität / Rollback.** Die Deployment-Notiz belegt: **Image-Rollback auf dem NAS ist real möglich** (altes Image liest neue `settings.json`). Konsequenz: Die Migration darf **nie Alt-Felder löschen oder umschreiben, ohne sie weiter zu spiegeln**. Richtige Strategie ist ein **Kompatibilitätslayer, keine Datenumschreibung**: neue Felder additiv, Alt-Felder bidirektional gepflegt, Start-Reconcile liest beide Richtungen und verliert nie Daten. Sonst bricht das alte Image (das `nas_root`/`pcloud_dir` liest), sobald die neue App ein Schema schreibt.

**Konkrete Datenverlust-Szenarien (wie verhindern):**
- **S1 — Onboarding überschreibt `pcloud`-Slot:** belegt (app.js Z. 1064–1074 ersetzt das ganze Array durch `[{id:"nas",…}]`). Der Re-Sync (Z. 47–48) setzt dann `pcloud_dir=""` und überschreibt den bisherigen Wert. Verhindern: Onboarding muss **merge**, nicht **replace**; fehlender `pcloud`-Eintrag darf `pcloud_dir` nicht anfassen.
- **S2 — Re-Sync nullt Alt-Feld bei leerem Master:** `storage_targets` leer/fehlend → `nas_root=""`. Verhindern: nur schreiben, wenn Master-Wert vorhanden und ungleich leer.
- **S3 — Migration löscht Alt-Felder → Rollback-Datenverlust.** Verhindern: nie löschen, additiv + Spiegel.
- **S4 — Divergenz bei parallelen Alt-Endpoints.** Verhindern: Master gewinnt, Alt-Felder nur abgeleitet.

---

## 3. Onboarding-/Save-Atomarität & Endpunkte

**Zusammenlegen `POST /api/settings` + `POST /api/api-keys`.** Der reguläre Endpoint (`system_api.py` 236–260) persistiert heute **zwei getrennte Speicher**: `save_env_keys(env_updates)` (`.env`) und `update_settings(mutate)` (`settings.json`). Das ist **keine Transaktion** — scheitert `update_settings` nach erfolgreichem `save_env_keys`, ist der Zustand halb gespeichert, **ohne Rollback**. Ein „atomarer“ Endpoint löst das nicht automatisch, er verlagert nur die Gefahr: Es braucht explizit eine Reconcile-/Rollback- oder zumindest eine **feld-genaue Fehleranzeige**, die angibt, was gespeichert wurde und was nicht (`field_feedback` existiert bereits, Z. 269 — muss auch im Fehlerpfad kommen).

- **Passwort-/Theme-Sonderpfade:** LAN-Passwort hat einen eigenen Sofort-Speichern-Button (`system_api.py` 237–270). Wandert das Passwort in den Reiter „System & Sicherheit“, darf sein Sonder-Save nicht mit der neuen Speicherleiste kollidieren (Doppel-Save/Race). `settings-app-theme` ist das **einzige** Auto-Save-Feld; die neue Speicherleiste muss entweder Theme explizit ausnehmen (Auto-Save beibehalten) oder es bewusst hineinziehen — Mischverhalten ist ein Race (Auto-Save-Theme parallel zu manuellem `POST /api/settings`).
- **Doppeltes Validieren:** Keys werden aktuell in `system_api.py` (238–246) behandelt. Ein neuer Endpoint darf die Validierung nicht duplizieren/divergeieren — eine zentrale Validierung.
- **Race aus zwei Tabs:** `load_settings → mutate → save` ist read-modify-write ohne Versionierung/Optimistic-Lock. Zwei Tabs = last-write-wins, stiller Verlust. Für Ein-Nutzer-LAN gering, aber durch Theme-Auto-Save + manuellem Save real.
- **Fehlender `_find_forbidden_settings_path` im Onboarding (`onboarding_api.py` 28–53):** Der Endpoint akzeptiert `inbox_dir`, `outbox_dir`, `storage_targets` **ungeprüft**. Heute eintragbar wären u. a. `settings.json` selbst, `.env`, `rclone.conf`, `APP_ROOT`, `DATA_DIR`, `/etc/passwd`. Konsequenzen: (i) `get_allowed_roots()` (Z. 424–426) übernimmt `storage_targets[*].root_path` als erlaubte Wurzel, **sofern** `_is_forbidden_allowed_root` nicht greift — **am echten Code zu prüfen, ob `settings.json`/`.env`/`rclone.conf`/`DATA_DIR` in dieser Liste stehen**; (ii) Secret-Leak ins Image bei dem bekannten Einback-Risiko; (iii) Selbstüberschreibung der eigenen Config über eine „erlaubte“ Wurzel. **Der Onboarding-Endpoint muss denselben `_find_forbidden_settings_path`-Check wie `POST /api/settings` bekommen — das ist der schärfste Einzelbefund.**
- **Rate-Limiting/CSRF/Auth:** Aus den vier gelesenen Stellen ist **kein** Auth-Decorator auf `onboarding`, `/list-subfolders` oder `/api/settings` sichtbar. **Am echten Code zu prüfen:** ob der LAN-Passwort-Schutz als globale `before_request`-Auth wirkt oder nur auf Teil-Endpoints. Falls `/api/list-subfolders` ungeschützt ist: **unauthentifizierte Pfad-/Unterordner-Enumeration**. Ein zukünftiger Mount-Erkennungs-Endpoint leakt Mount-/Host-Struktur und **muss** mindestens LAN-Passwort-geschützt sein. **CSRF:** Bei Cookie-basiertem Auth ohne CSRF-Token sind alle state-changing Endpoints verwundbar; unter LAN-only reduziert, aber nicht eliminiert (derselbe Browser besucht auch andere Seiten). Leak-Bewertung: Pfadlisten unter LAN-only eher akzeptabel, Mount-/Host-Strukturliste grenzwertig, Secret-Pfade als browsebar **nie**.

---

## 4. Regressionsschutz beim UI-Umbau

**Host-Agent muss per gezieltem Grep verifizieren (kein flächiges Crawlen):**
- `[data-settings-tab="tab-sync"]` — Referenzen in app.js Z. 6138, 14861, 15088; jede Tab-Umbenennung bricht diese Sprünge.
- `#settings-sync-categories-section` — Sprungziel.
- Feld-IDs (`settings-inbox-dir`, `settings-outbox-dir`, `settings-nas-*`, `settings-pcloud-*` u. ä.) — ob sie **außerhalb** der Settings-View gelesen/geschrieben werden (z. B. `invalidate_inbox_cache`-Pfad oder andere Views).
- `#modal-folder-picker` — Event-Binder auf dessen Buttons/Breadcrumb/Chips.
- `#btn-save-settings`, Tab-Click-Handler, Auto-Save-Handler für `settings-app-theme`.
- Init-Reihenfolge: `renderStorageTargets()` (app.js Z. 8197–8954) wandert in ein ESM-Modul; prüfen, ob andere Pfade diese Funktion referenzieren oder DOM-Elemente vor Modul-Init erwarten. Kein implizites doppeltes `DOMContentLoaded`; expliziter Import + klar benannter Init-Call.

**Testabdeckung (nur „es prüft, dass …“, keine Testpfade erfunden):**
- es prüft, dass eine `settings.json` ohne `type` beim Laden ein gültiges `type` erhält, **ohne** den `pcloud`-Eintrag/`pcloud_dir` zu verlieren.
- es prüft, dass ein Onboarding-Speichervorgang, der nur `nas` übergibt, den `pcloud`-Slot **nicht** überschreibt.
- es prüft, dass `nas_root`/`pcloud_dir` nach einer `storage_targets`-Änderung korrekt rekonstruiert werden und umgekehrt (Divergenz zugunsten des Masters aufgelöst wird).
- es prüft, dass ein Image-Rollback (alte App liest neue `settings.json`) keinen Verlust an `nas_root`/`pcloud_dir` verursacht.
- es prüft, dass die Mount-/Wurzel-Filterung `/`, `/proc`, `/sys`, `/dev`, `/etc`, `APP_ROOT`, `DATA_DIR` und Einzel-Datei-Bind-Mounts ausschließt.
- es prüft, dass ein Symlink, der aus einer erlaubten Wurzel herauszeigt (und umgekehrt), nicht browsebar ist (`realpath` auf Kandidat-Seite).
- es prüft, dass ein über Onboarding gespeicherter verbotener Pfad von `get_allowed_roots()` **nicht** als browsebar übernommen wird.

---

## 5. Edge-Cases / „Was passiert wenn“

- **NAS-DSM/Synology:** Roots `/volume1`, `/volume2`, `/volumeUSB…`; DSM hängt `/etc/localtime`, `/etc/hosts` als Bind-Mounts ein. `mountinfo` existiert (Linux), aber die Deny-Liste muss DSM-typische Config-Bind-Mounts abfangen.
- **Unraid:** `/mnt/user`, `/mnt/cache`, `/mnt/diskX`, `/mnt/remotes` — teils SHFS/FUSE-Mounts; `statvfs` liefert dort ggf. andere/irreführende Werte; FUSE-Mounts können in `mountinfo` abweichend aussehen.
- **macOS Docker Desktop:** im Container existiert `/proc/self/mountinfo` (Linux-VM), aber mit Einträgen wie `/grpcfs`, `/host_mnt/...` → **Host-Pfad-Leak**; native macOS: kein `/proc` → separater, nicht-automatischer Pfad.
- **Emby leer/nicht erreichbar:** Pfad-Erkennung liefert nichts; der leere Zustand darf nicht als „keine Ordner vorhanden“ fehlgedeutet werden → Fallback auf gespeicherte Pfade.
- **50+ Volumes:** pro Mount ein `statvfs`-Syscall bei jedem Öffnen = teuer; Lazy-Rendering/Virtualisierung + Cache + Debounce nötig.
- **Unicode/Leerzeichen:** `mountinfo` escapet Leerzeichen (`\040`); Parser muss dekodieren. NFC/NFD-Divergenz auf macOS. Schreibrechts-Ampel via `os.access(W_OK)` ist auf NFS/SMB (`root_squash`, ACL) unzuverlässig und darf nicht crashn.
- **Gefüllte vs. leere Bibliothek:** leere Unterordner-Vorschau muss von „keine Rechte“ unterscheidbar sein, sonst UX-Fehlschluss „kaputt“.
- **Vollzugriff vs. read-only:** read-only-Mount → Ampel rot; die App schreibt beim Sync ggf. trotzdem und scheitert erst zur Laufzeit → Schreibcheck vor dem Auswählbar-Machen.
- **`DATA_DIR` als wählbarer Medienordner:** Wenn die App ihren eigenen Datenordner (mit `settings.json`, `.env`, `rclone.conf`) als „beschreibbaren Medienordner“ anbietet und Alex ihn wählt: (i) Selbstüberschreibung — sync/cleanup könnte die eigene Config aufräumen/überschreiben; (ii) Rekursions-/Performance-Gefahr, wenn `DATA_DIR` Unterordner eines gewählten Medienordners ist (Scan über Datenbank/Caches). `DATA_DIR` muss **hart** aus Browse-Liste, Mount-Erkennung und `_is_forbidden_allowed_root` ausgeschlossen sein.

---

## 6. Lizenz-/Compliance

- **Lucide (ISC):** sehr permissiv, verlangt aber Bewahrung der Copyright-/Permission-Notice. Bei Bündelung der SVGs (nicht CDN) gehört die ISC-Notiz in eine `THIRD-PARTY-NOTICES`-Datei. Geringer Aufwand, formell korrekt.
- **`/proc/self/mountinfo`-Parser:** Eigenbau, kein Drittcode → keine Lizenzpflicht; das Format ist Kernel-ABI.
- **Referenz-Apps „nur als Muster“:** kein Copyleft-Risiko; nur wenn Code wörtlich übernommen wird, Lizenz der Quelle prüfen.
- **Formell zu dokumentieren:** eine `THIRD-PARTY-NOTICES`/Attribution mit Lucide-ISC. Mehr nicht nötig.

---

## 7. Blocker-Kandidat (die EINE Sache)

**Empfehlung: Vor dem Bauplan mit Alex klären — der fehlende `_find_forbidden_settings_path`-Check im Onboarding-Endpoint + die Härtung des Pfadmodells (`is_path_allowed`/`get_allowed_roots`) ist der Blocker.**

Begründung: Der Onboarding-Endpoint (`onboarding_api.py` 28–53) nimmt heute verbotene Pfade (`settings.json`, `.env`, `rclone.conf`, `DATA_DIR`, `/etc/passwd`) ungeprüft an; `get_allowed_roots()` (`utils.py` 424–426) würde sie als erlaubte Browse-Wurzeln übernehmen, falls die Forbidden-Liste sie nicht abdeckt (offen, am Code zu prüfen). Genau diese Allowlist-Fläche vergrößert die geplante Mount-Erkennung massiv. Reihenfolge: **erst Pfadmodell härten, dann Mount-Erkennung.** Klassifizierung: **`sicherheits-frage`-Blocker** (Sicherheitsgrenze, Klasse C).

**Trennung der weiteren Punkte:**
- **`sicherheits-frage`:** Onboarding-Forbidden-Check; Auth-/LAN-Passwort-Abdeckung von `/list-subfolders` + künftigem Mount-Endpoint; Symmetrie `realpath` auf Kandidat-Seite.
- **`design-frage`:** Master-Feld-Entscheidung (`storage_targets` vs. Alt-Felder) + Datenverlust-S1 (Onboarding überschreibt `pcloud`); Migration als Kompatibilitätslayer statt Datenumschreibung.
- **Prüfaufträge (kein Blocker):** Grep nach `[data-settings-tab="tab-sync"]`/`#settings-sync-categories-section`/Feld-IDs außerhalb der Settings-View; Atomarität von `save_settings`/`save_env_keys`; ob Auth als globaler `before_request` wirkt; vollständiger `_is_forbidden_allowed_root`-Katalog.

---

## Dissens (klar benannt)

1. **Mount-Autodetect in voller Ausbaustufe ist riskanter als der Nutzen.** Die Erkennung liefert „alles, was der Kernel als Mount sieht“ — genau die Pfade, die man *nicht* browsebar machen will. Die Sicherheitsleistung der Allowlist (`get_allowed_roots`) wird durch eine Auto-Erkennung, die die Allowlist befüllt, konterkariert. Empfehlung: Mount-Erkennung nur als **Kandidatenliste/Vorschlag**, die (a) immer durch `_is_forbidden_allowed_root` + `realpath` läuft, (b) vom Nutzer **explizit bestätigt** wird und (c) nie still die Allowlist erweitert. Auf `desktop` gar nicht automatisch.
2. **Migration als Kompatibilitätslayer statt Datenumschreibung.** Alt-Felder (`nas_root`, `pcloud_dir`, …) dürfen nie gelöscht oder nur normalisierend umgeschrieben werden, weil das belegte NAS-Image-Rollback dann Daten verliert. Additiv + bidirektional spiegeln.
3. **Der Informationspreis (`statvfs` + Unterordner-Vorschau) ist real, und `list-subfolders` leakt bereits heute interne Pfade** in Fehlermeldungen (`project_api.py` Z. 277 „Pfad existiert nicht: {folder_path}“, Z. 280, Z. 296 `str(e)`). Diese Pfad-Leaks gehören **vor** einer Erkennung gefixt, die noch mehr Pfade exponiert.

## Offene Fragen & Prüfhinweise für den Bauplan (am echten Code zu verifizieren)

1. Implementierung von `is_path_allowed()`: Vergleicht sie Wurzel **und** Kandidat nach `realpath`? Oder nur eine Seite? (Symlink-Escape.)
2. Vollständiger Katalog von `_is_forbidden_allowed_root` / `_find_forbidden_settings_path`: Sind `settings.json`, `.env`, `rclone.conf`, `APP_ROOT`, `DATA_DIR`, `/etc/passwd`, `/proc`, `/sys`, `/dev`, `/` abgedeckt?
3. Atomarität von `save_settings`/`update_settings` (write-to-temp + `os.replace`?) und `save_env_keys` (Reihenfolge/Rollback bei Teilerfolg von env vs. settings).
4. Auth-Mechanismus: Wirkt der LAN-Passwort-Schutz global (`before_request`) oder nur auf Teil-Endpoints? Sind `/list-subfolders` und `onboarding` geschützt? CSRF-Token vorhanden?
5. Grep-Befunde: `[data-settings-tab="tab-sync"]`, `#settings-sync-categories-section`, Feld-IDs (`settings-inbox-dir` u. ä.) — welche app.js-Logik außerhalb der Settings-View liest sie?

## Offener Informationsbedarf

- Ob das Backend-Image heute tatsächlich `data/settings.json`/`.env`/`rclone.conf` einbacken *kann* (bestehender Befund 30.08.2026) — relevant, sobald ein verbotener Pfad als Browse-Wurzel möglich wäre; für die Schwere-Einstufung des Onboarding-Leaks zwingend.
- Ob `/list-subfolders` und der künftige Mount-Endpoint im **LAN-only**-Betrieb als ausreichend geschützt gelten sollen (Policy-Entscheidung von Alex, nicht technisch ableitbar).
