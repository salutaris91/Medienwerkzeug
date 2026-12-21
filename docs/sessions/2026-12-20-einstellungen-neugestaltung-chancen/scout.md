# [scout] — Rohoutput Chancen-Rückkanal 2026-12-20

## 1. Chancen über den Auftrag hinaus

Das gebaute E1–E3-Ergebnis liefert mehrere Daten- und Struktur-Assets, die weit über die ursprüngliche Einstellungs-Neugestaltung hinaus wirken — teilweise, weil sie bereits im Faktenpaket stecken, teilweise weil sie als Nebenprodukt einer saubereren Architektur entstanden sind.

### 1.1 `/api/system/mounted-roots` ist mehr als ein Ordner-Browser

Die Kombination aus `access_state` (writable/readonly/unreadable), `free_bytes`, `total_bytes`, `sample_subfolders` und dem 5s-TTL-Cache ist bereits eine **Mini-Volume-Health-API**. Sie liefert genau die Signale, die ROADMAP #17 (NAS-Diagnose-Checkliste auf der Startseite) braucht, ohne dass ein neuer Endpoint gebaut werden müsste:

- „Welche Volumes sind beschreibbar?" → direkte Eingangsdiagnose statt erst beim ersten Schreibversuch.
- „Freier Speicher pro Volume" → natürlicher Anschluss an den bestehenden Speicherplatz-Wächter (Reiter „Verarbeitung & Ansicht"), aber **pro Volume** statt nur global.
- „ReadOnly-Alert" → ein einziger `access_state === "readonly"`-Check beim Start könnte Alex proaktiv warnen, bevor die erste Verarbeitung in eine Sackgasse läuft.

**Konkrete Chance:** Ein „Systemverbindungen"-Kachel-Zustand auf der Startseite (ROADMAP #17) ließe sich großteils aus derselben API speisen, die E1 bereits gebaut hat. Der „Preis" ist ein Frontend-Renderer, kein neues Backend.

### 1.2 Die Emby-Übersetzungskarte (Zone 3) als generisches Pfad-Übersetzer-Konzept

Die ↔-Pfeil-Darstellung (`/media/Filme/…` ↔ `/kino/media/Filme/…`) ist im Faktenpaket als Emby-spezifische Karte beschrieben. Das zugrundeliegende Muster — „App-interner Pfad ↔ Medienserver-Pfad, mit 1:1-identisch-Fallback" — ist jedoch **universell für jeden Medienserver** (Jellyfin, Plex, Kodi) und auch für jeden Speicherziel-Typ (NAS vs. Cloud vs. lokal) nützlich.

**Konkrete Chance:** Wenn ROADMAP #1 (Multi-Cloud) und #18 (Docker-Image veröffentlichen) zusammenlaufen, wird die Frage „Welcher Pfad sieht wer?" bei jedem Sync-Ziel relevant. Die Zone-3-Komponente könnte zu einem „Pfad-Übersetzer"-Baustein werden, der pro Speicherziel zeigt: „Medienwerkzeug schreibt nach `/outbox/Filme/…` — Cloud-Ziel `pcloud:` sieht `/Kino/Filme/…`". Das ist kein Selbstläufer (Emby-Pfad-Erkennung ist ein eigener Detect-Flow), aber das **Darstellungsprinzip** ist übertragbar.

### 1.3 Die harte Pfad-Sperrliste als Dokumentations- und Erklärungs-Asset

E1 hat eine umfassende Forbidden-Liste gebaut (`/run`, `/host_mnt`, `/grpcfuse`, `/grpcfs`, `settings.json`, `.env`, `rclone.conf`, `APP_ROOT`, `DATA_DIR`, `/proc`, `/sys`, `/dev`, …). Diese Liste ist primär Sicherheit (advocatus-Bremse aus der Vorab-Beratung, D3), aber sie ist auch **erklärungsbedürftig**: Alex wird irgendwann fragen „Warum kann ich diesen Ordner nicht auswählen?".

**Konkrete Chance:** Ein `<details>`-Block „Warum sind manche Ordner gesperrt?" im Folder-Picker — mit Alltagsworten aus der Sperrliste — verhindert Support-Fragen und macht die Sicherheitsleistung sichtbar, ohne sie aufdringlich zu machen. Passt zur Trust-Sprache aus `frontend-trust-redesign-audit.md` (Prinzip 4: „Technische Begriffe werden übersetzt").

### 1.4 Das partielle Onboarding-Merge-Muster ist übertragbar

E1 hat den Onboarding-Merge so gebaut, dass `pcloud`-Slots erhalten bleiben (Datenverlust-S1 aus der Vorab-Beratung ist damit entschärft). Dieses „nur fehlende Felder ergänzen, vorhandene nie überschreiben"-Muster ist ein generisches Migrationsprinzip, das bei jeder zukünftigen Settings-Erweiterung (ROADMAP #1 Multi-Cloud, #29 Separater Zielordner) Pate stehen könnte.

**Konkrete Chance:** Ein dokumentiertes „Merge-Protokoll" in `AGENTS.md` oder einem `docs/decisions/`-Ordner, das festhält: „Neue Settings-Felder werden additiv gemergt, nie ersetzend" — das schützt vor dem nächsten S1-artigen Datenverlust, ohne dass jeder Worker das Rad neu erfindet.

### 1.5 `env_lock` + `.env`-Rollback als Transaktions-Template

E1 hat ein Rollback-Muster für `.env`-Änderungen gebaut (Faktenpaket: „env_lock + .env-Rollback"). Das ist die pragmatische Antwort auf den advocacy-Einwand „Atomarer Save ist nicht automatisch atomar" (D8, synthese.md §1). Für ROADMAP #1 (Multi-Cloud, rclone-Remote-Änderungen) und #19 (rclone-Web-Flow, OAuth-Tokens in `rclone.conf`) wird dieselbe Frage wieder auftauchen: „Was passiert, wenn halb geschrieben wurde?"

**Konkrete Chance:** Das E1-Rollback-Muster als wiederverwendbaren Helfer (`safe_write_with_rollback`) ausbauen, bevor ROADMAP #1/#19 es erneut brauchen — dann ist es getestet, bevor der Druck groß ist.

---

## 2. Quick Wins (1–3 kleine, risikoarme Abrundungen)

### QW1 — Copy-to-Clipboard für die Emby-Übersetzungspfade (Zone 3)

**Was:** Je ein kleiner Icon-Button (Lucide-Copy, bereits im Icon-Set) neben dem App-Pfad und dem Emby-Pfad in der Zone-3-Übersetzungskarte. Klick kopiert den Pfad in die Zwischenablage, kurzer `✓ Kopiert`-Inline-Status (kein `alert()`, passt zur E2-Speicherleiste-Sprache).

**Warum jetzt:** Die Daten sind schon da, die Pfade sind genau das, was Alex beim Emby-Bibliothek-Debugging braucht („Warum findet Emby meinen Ordner nicht?" → Pfad kopieren, in Emby einfügen, vergleichen). Der Hebel ist unverhältnismäßig groß zum Aufwand (vermutlich <30 Zeilen JS + 2 CSS-Regeln).

**Risiko:** Nahezu null. Clipboard-API (`navigator.clipboard.writeText`) ist in allen modernen Browsern verfügbar; Fallback über `document.execCommand('copy')` für ältere. Keine Backend-Änderung.

**Zu prüfen:** Ob die Zone-3-Pfade als reine Text-Knoten oder als strukturierte Elemente im DOM stehen — für die Copy-Button-Positionierung ist das relevant.

### QW2 — Keyboard-Navigation für die Tab-Leiste

**Was:** `keydown`-Handler auf der `role="tablist"`: Pfeil-Links/Rechts wechselt den Fokus zwischen Tabs und aktiviert den fokussierten Tab (oder nur Fokus, je nach Präferenz — ARIA erlaubt beides). Home/End springt zum ersten/letzten Tab. Enter/Space aktiviert.

**Warum jetzt:** `role="tablist"` ist schon gesetzt (Faktenpaket E2), das ARIA-Pattern ist eindeutig definiert (W3C ARIA Authoring Practices), und es ist eine der häufigsten Accessibility-Beschwerden bei Tab-Leisten. Die 205 WCAG-AA-Kontrastchecks haben Farbkontraste abgedeckt, aber Keyboard-Navigation ist ein separater WCAG-Erfolg (2.1.1 Keyboard, Level A).

**Risiko:** Gering, aber nicht null. Der Alias-Router (Legacy-Tab-Namen) muss korrekt mit der Pfeil-Navigation zusammenspielen; `hidden="until-found"` + `beforematch` darf nicht durch den Fokus-Wechsel irritiert werden.

**Zu prüfen:** Ob die Tab-Buttons bereits `tabindex`-Werte haben oder ob alle `tabindex="0"` sind (nur der aktive Tab sollte `tabindex="0"` haben, die anderen `tabindex="-1"` — das ist das Roving-Tabindex-Muster des ARIA-Patterns).

### QW3 — Fortschrittsbalken für freien Speicher auf den Docker-Laufwerkskarten (Zone 1)

**Was:** Ein dezentter, 4px hoher Fortschrittsbalken unterhalb der Speicherangabe auf jeder `.mw-mounted-root-card`. Berechnung: `(total_bytes - free_bytes) / total_bytes * 100`. Farbe: Standard unter 70%, Theme-Warning bei 70–90%, Theme-Danger über 90%.

**Warum jetzt:** `free_bytes` und `total_bytes` sind bereits im API-Payload (E1), die Karte zeigt sie schon als Text — aber Zahlen wie „4,2 TB von 8,1 TB frei" sind auf einen Blick schwerer einzuordnen als ein Balken, der bei 48% steht. Passt zur Trust-Sprache („Farbe ist Status, nicht Dekoration", Audit §Leitprinzip 2) und zum Status-Chip-System (✓/⚠/✕ wird ergänzt, nicht ersetzt).

**Risiko:** Nahezu null. Rein frontend-seitig, keine neue API, keine Backend-Änderung. Einziges Achtung: `total_bytes === 0` als Guard (einige FUSE-Mounts liefern keine Gesamtgröße).

**Zu prüfen:** Ob `total_bytes` in allen Rückgaben von `discover_docker_media_roots()` belegt ist oder ob es Mounts gibt, bei denen nur `free_bytes` bekannt ist (dann Balken weglassen, nur Text zeigen).

---

## 3. Spätere Ausbaustufen (ROADMAP-Kandidaten)

### 3.1 Selbst-Diagnose-Dashboard (Anknüpfung an ROADMAP #17)

**Was:** Eine aufklappbare Diagnose-Kachel auf der Startseite, die strukturiert prüft: Einstellungen aktiviert → Einhängepfad konfiguriert → Volume erreichbar → Schreibzugriff bestätigt → Medienserver erreichbar → freier Speicher ausreichend.

**Warum es sich lohnt:** Die Einzelteile existieren bereits: `/api/system/mounted-roots` (E1), `/api/healthz`, Speicherplatz-Wächter, Emby-Erkennung. Ein neuer „Diagnose"-Endpoint müsste diese nur orchestrieren — kein neues Rad.

**Bibliotheken:** Keine neuen nötig. Alles mit bestehendem Stack (Flask + Vanilla JS) umsetzbar.

**Offen:** Ob ROADMAP #17 noch den gleichen Scope hat wie in der Roadmap-Beschreibung — die E1-Datenlage geht darüber hinaus (access_state, sample_subfolders), was #17 präziser machen könnte als ursprünglich geplant.

### 3.2 File-System-Events statt Polling für Volume-Änderungen

**Was:** Wenn sich Docker-Volumes zur Laufzeit ändern (NAS geht offline, neues Volume wird gemountet), soll die UI das ohne manuellen Reload merken. Aktuell liefert der 5s-TTL-Cache von `discover_docker_media_roots()` frische Daten nur auf Anfrage.

**Bibliotheksempfehlung: `watchdog`**
- **Lizenz:** Apache-2.0
- **Warum statt Eigenbau:** watchdog nutzt native Betriebssystem-APIs (FSEvents unter macOS, inotify unter Linux, ReadDirectoryChangesW unter Windows). Ein Python-Eigenbau mit Polling würde entweder zu viele I/O-Requests erzeugen oder Änderungen verzögert merken. watchdog ist der etablierte Standard (wird u. a. von Sphinx, Flask-Debug-Reloader, Black verwendet).
- **Anwendungsfall:** Ein watchdog-Observer auf `/proc/self/mountinfo` (Docker) oder die relevanten Mount-Punkte invalidiert den 5s-TTL-Cache bei Änderungen sofort. Ein optionales Server-Sent-Event (SSE) an das Frontend könnte die UI ohne Reload aktualisieren.
- **⚠️ Blocker-Hinweis vor Umsetzung:** Lizenzprüfung (Apache-2.0 ist in der Regel unkritisch, aber Alex muss als Entscheider zustimmen), Installationsprüfung (Code-Ausführung bei `pip install`), und Abhängigkeits-Review (watchdog hat optionale C-Extensions — müssen die mit?).

### 3.3 Settings-Schema-Validierung mit `jsonschema`

**Was:** Ein JSON-Schema für `settings.json`, das bei jedem Laden und Speichern validiert. Statt „wir hoffen, dass alle Felder den richtigen Typ haben" → „wir wissen es".

**Bibliotheksempfehlung: `jsonschema`**
- **Lizenz:** MIT
- **Warum statt Eigenbau:** Ein eigenes Validierungs-Framework für JSON-Schema ist ein Projekt für sich (Draft-07 hat 50+ Schlüsselwörter). `jsonschema` ist der Python-Standard, wird von Jupyter, Apache Airflow, OpenAPI-Tools verwendet.
- **Anwendungsfall:** Beim Speichern (E1: atomarer POST /api/settings) wird der Payload gegen das Schema validiert → klare Fehlermeldung statt stiller Fehlschlag. Bei Migrationen (ROADMAP #1 Multi-Cloud) kann das Schema alte und neue Felder gleichzeitig beschreiben.
- **⚠️ Blocker-Hinweis vor Umsetzung:** MIT-Lizenz ist unkritisch, aber Alex muss die Abhängigkeit freigeben. `jsonschema` hat selbst Abhängigkeiten (`attrs`, `jsonschema-specifications`, `referencing`) — die müssen auch geprüft werden.

### 3.4 Automatisierte 5-Theme-Kontrastchecks

**Was:** Die 205 WCAG-AA-Kontrastchecks (Faktenpaket) sind aktuell manuell oder mit einem einmaligen Script gelaufen. Bei jedem Theme-Change oder neuen UI-Element müsste das wiederholt werden.

**Bibliotheksempfehlung: `wcag-contrast` (npm)**
- **Lizenz:** BSD-3-Clause
- **Warum statt Eigenbau:** Die WCAG-2.1-Kontrastformel `(L1 + 0.05) / (L2 + 0.05)` sieht einfach aus, hat aber Tücken (lineare vs. sRGB-Luminanz, Rundungsfehler bei Grenzwerten). `wcag-contrast` ist die etablierte Implementierung (verwendet von Storybook, Chakra UI, Material-UI-Tools).
- **Anwendungsfall:** Ein Node.js-Test-Script (`npm run test:contrast`), das alle CSS-Variablen × alle 5 Themes × alle Statusfarben durchrechnet und bei <4.5:1 fehlschlägt. Ließe sich in die CI integrieren.
- **Alternative ohne neue Abhängigkeit:** Die Formel in 20 Zeilen Python/JS nachbauen — bei nur einer Handvoll Prüfpunkte ist der Eigenbau vertretbar, aber die Tücken (sRGB-Linearisierung) muss man dann selbst richtig implementieren.
- **⚠️ Blocker-Hinweis vor Umsetzung:** BSD-3 ist unkritisch; falls Eigenbau: Kontrastformel gegen Referenzwerte (WebAIM-Checker) validieren.

### 3.5 Dialog-Polyfill für `hidden="until-found"` und natives `<dialog>`

**Was:** E2 nutzt natives `<dialog>` und `hidden="until-found"` (Browser-Suche via Cmd+F). Beides ist in Chrome/Edge/Firefox seit 2023–2024 verfügbar, aber Safari hat `hidden="until-found"` erst ab Version 17.4 (März 2024) und ältere iOS-Geräte könnten hängen.

**Bibliotheksempfehlung: `dialog-polyfill` (Google)**
- **Lizenz:** ISC
- **Warum statt Eigenbau:** Ein `<dialog>`-Polyfill ist nicht-trivial (Backdrop, Focus-Trap, Escape-Schließen, Form-Method-Dialog-Interaktion). Googles Polyfill ist der De-facto-Standard und minimal (~3 KB gzip).
- **Anwendungsfall:** Nur laden, wenn `typeof HTMLDialogElement === 'undefined'` — betrifft <2% der Browser weltweit (Stand 2026), aber Alex' NAS-Zugriffe kommen möglicherweise von älteren iPads.
- **⚠️ Blocker-Hinweis vor Umsetzung:** ISC-Lizenz ist unkritisch. Zuerst prüfen: Welche Browser nutzt Alex real auf dem NAS? Wenn nur aktuelle Chrome/Firefox: Polyfill unnötig.

### 3.6 Pfad-Übersetzer als wiederverwendbare Komponente (über Emby hinaus)

**Was:** Zone 3 (Emby-Pfad-Übersetzung) als generische „Pfad-Mapping"-Komponente ausbauen, die pro Speicherziel zeigt: „App-Pfad X ↔ Server-Pfad Y".

**Bibliotheken:** Keine neuen nötig. Aber: Für Medienserver-API-Clients (Emby/Jellyfin/Plex) gibt es inoffizielle Python-Bibliotheken. **Hier empfehle ich ausdrücklich keinen konkreten Fremd-Client**, weil:
1. Die Lizenzen inoffizieller Clients oft unklar sind (keine offizielle Emby-Python-Bibliothek).
2. Die APIs gut dokumentiert sind und `requests` + eine schlanke Abstraktionsschicht sicherer ist als eine Bibliothek, die fremde API-Antworten deserialisiert.
3. ROADMAP hat noch keine Entscheidung, welche Medienserver überhaupt unterstützt werden.

**Stattdessen:** Eine interne `MediaServerPathTranslator`-Klasse, die pro Server-Typ (emby/jellyfin/plex) eine `translate(app_path) → server_path`-Methode hat. Die Emby-Implementierung existiert bereits (`detect_emby_path_mapping`, Faktenpaket E3); Jellyfin/Plex können später nach demselben Muster ergänzt werden.

---

## 4. Vereinfachungspotenzial im gebauten Stand

### 4.1 Legacy-Alias-Router mittelfristig entschlacken

E2 hat einen Alias-Router für alte Tab-Namen gebaut (Regressionsschutz für `tab-sync`-Sprungmarken, Facts: 3 bekannte Stellen). Das ist korrekt für den Übergang, aber:

- Jede neue Sprungmarke, die in der Zukunft gebaut wird, sollte den neuen Namen verwenden.
- Nach 1–2 Releases könnte eine Prüfung zeigen, ob die 3 alten Namen noch irgendwo referenziert werden (Deep-Links in E-Mails, Lesezeichen, externe Dokumentation).
- Wenn nein: Alias-Router kann in ein `<details>` „Interne Migration" oder ganz entfernt werden.

**Zu prüfen:** Gibt es außerhalb der 3 bekannten `app.js`-Stellen Referenzen auf alte Tab-Namen? (Tests, Doku, Deep-Links in `docs/`?) — das Faktenpaket sagt „3 bekannte app.js-Stellen", aber synthese.md b6 fordert ein weiteres Grep über Tests/Doku/Deep-Links.

### 4.2 Onboarding-Schritte 4 & 5 und Einstellungen teilen den Folder-Picker

Faktenpaket E3: „Aufgewerteter `#modal-folder-picker` (z-index 1000010): sofort klickbare Docker-Mount-Wurzeln auch beim Kaltstart und im Onboarding Schritt 4 & 5". Das impliziert, dass Onboarding und Einstellungen dieselbe Komponente nutzen — das ist gut.

**Vereinfachungspotenzial:** Wenn Onboarding und Einstellungen denselben Picker teilen, könnten auch die **Validierungsregeln** (Forbidden-Liste, access_state-Check) identisch sein. Aktuell ist unklar, ob das Onboarding dieselbe `_find_forbidden_settings_path`-Prüfung nutzt wie die Einstellungen oder eine eigene, abgespeckte Variante.

**Zu prüfen:** Nutzt das Onboarding exakt denselben Backend-Endpoint (`/api/list-subfolders`) wie die Einstellungen, oder gibt es einen separaten Onboarding-Endpoint mit eigener Validierung? Falls letzteres: Vereinheitlichung reduziert Code-Duplikation und Sicherheitsrisiko.

### 4.3 `discover_docker_media_roots()` und `/api/list-subfolders` haben Overlap

Beide Endpoints durchsuchen Verzeichnisse, prüfen Zugriff, liefern Unterordner. `discover_docker_media_roots()` parst `/proc/self/mountinfo` und liefert Roots mit Metadaten; `/api/list-subfolders` liefert Unterordner eines gegebenen Pfads.

**Vereinfachungspotenzial:** Die gemeinsame Kernlogik (Pfad validieren, Zugriff prüfen, Unterordner auflisten, Forbidden-Check) könnte ein gemeinsamer Helfer sein. Wenn beide Endpoints unabhängig implementiert sind, gibt es möglicherweise doppelte Edge-Case-Behandlung (Symlinks, TOCTOU, Oktal-Unescaping).

**Zu prüfen:** Gibt es einen gemeinsamen Helfer für „Pfad validieren + Zugriff prüfen + Unterordner auflisten"? Falls nein: Extraktion reduziert das Risiko, dass ein Edge-Case in einem Endpoint gefixt wird, aber im anderen vergessen bleibt.

### 4.4 Sonder-Speicherpfade (Theme, Passwort) als deklaratives Attribut

Faktenpaket E2: „Theme mit Snapshot-isoliertem Sofort-Speichern", „LAN-Passwort" als Sofort-Speichern, Rest als Batch über die Speicherleiste. Das Zwei-Klassen-Modell ist korrekt (D8 in synthese.md), aber die Frage ist: Wo ist die Regel „dieses Feld speichert sofort" codiert?

**Vereinfachungspotenzial:** Wenn die Regel hart codiert ist (z. B. `if (field.id === 'settings-theme') { saveImmediately(); }`), dann ist jede neue Sofort-Speicher-Feld eine Code-Änderung. Wenn die Regel als Attribut am Feld deklariert ist (z. B. `data-save-mode="immediate"`), dann ist jedes neue Sofort-Speicher-Feld eine reine HTML-Änderung.

**Zu prüfen:** Wie ist die Sofort-Speicher-Regel aktuell implementiert? Falls hart codiert: Refactor auf deklaratives Attribut wäre eine saubere Vereinfachung für zukünftige Erweiterungen (z. B. ROADMAP #1 Multi-Cloud: „rclone-Remote wechseln" könnte auch Sofort-Speicher verdienen).

### 4.5 Zone-3-Sichtbarkeitsbedingung zentralisieren

Zone 3 (Emby-Übersetzungskarte) ist nur bei aktivem Emby sichtbar. Die Bedingung „Emby aktiv" muss irgendwo liegen (Frontend-JS oder Backend-Endpoint).

**Vereinfachungspotenzial:** Wenn die Bedingung im Frontend-JS hart codiert ist (`if (settings.media_server === 'emby') { showZone3(); }`), dann muss sie bei jedem neuen Medienserver (Jellyfin/Plex) angepasst werden. Wenn die Bedingung vom Backend kommt (z. B. `/api/system/media-server-status` liefert `path_translation_available: true/false`), dann ist das Frontend dumm und jeder neue Medienserver ist eine Backend-Änderung.

**Zu prüfen:** Wo liegt die Bedingung „Zone 3 anzeigen"? Frontend oder Backend? Falls Frontend: Zentralisierung auf ein Backend-Signal wäre robuster.

---

## Offene Fragen & Unsicherheiten [scout]

### Zum Faktenpaket (nicht verifiziert, nur behauptet)

1. **`detect_emby_path_mapping`-Signatur:** Das Faktenpaket behauptet, diese Funktion existiere und sei für Zone 3 wiederverwendbar. Ich habe sie nicht am Code geprüft. Falls die Signatur oder der Rückgabewert nicht zum Zone-3-Renderer passt, ist die „Pfad-Übersetzer als Komponente"-Chance (3.6) aufwändiger als beschrieben.
2. **`discover_docker_media_roots()`-Cache-Invalidierung:** Das Faktenpaket behauptet einen 5s-TTL-Cache. Ich habe nicht geprüft, ob es einen manuellen Invalidierungs-Mechanismus gibt (z. B. nach Speichern einer neuen Einstellung). Falls nein, könnte QW3 (Fortschrittsbalken) kurzzeitig alte Daten zeigen.
3. **`env_lock`-Scope:** Das Faktenpaket behauptet „env_lock + .env-Rollback". Ich habe nicht geprüft, ob der Lock global (alle `.env`-Schlüssel) oder pro Schlüssel ist. Für Chance 1.5 (Rollback-Template) ist das relevant.

### Zu den Quick Wins

4. **QW2 Keyboard-Navigation:** Ich habe nicht geprüft, ob die Tab-Buttons bereits `tabindex`-Werte haben oder ob alle `tabindex="0"` sind. Das Roving-Tabindex-Muster (nur aktiver Tab `tabindex="0"`) ist Teil des ARIA-Patterns — wenn es fehlt, muss es mitgebaut werden (kleiner Aufwand, aber nicht „nahezu null").
5. **QW3 Fortschrittsbalken:** Ich habe nicht geprüft, ob `total_bytes` in allen `discover_docker_media_roots()`-Rückgaben belegt ist. Falls einige FUSE-Mounts `total_bytes === 0` liefern, muss der Balken dort ausgeblendet werden (Guard, aber nicht komplex).

### Zu den Bibliotheksempfehlungen

6. **watchdog (Apache-2.0):** Ich habe die Lizenz nicht verifiziert (nur aus Erinnerung genannt). Vor Umsetzung muss Alex die Lizenz prüfen und die Installationsausführung freigeben (Klasse B). watchdog hat optionale C-Extensions — ob die gebraucht werden, hängt vom Anwendungsfall ab.
7. **jsonschema (MIT):** Ich habe die Lizenz nicht verifiziert. jsonschema hat Abhängigkeiten (`attrs`, `jsonschema-specifications`, `referencing`), die auch geprüft werden müssen. Ob der Nutzen (Settings-Validierung) den Preis (neue Abhängigkeiten) rechtfertigt, ist eine Alex-Entscheidung.
8. **wcag-contrast (BSD-3):** Ich habe die Lizenz nicht verifiziert. Wenn nur eine Handvoll Prüfpfade, ist der Eigenbau (20 Zeilen) vertretbar — aber die sRGB-Linearisierung muss korrekt sein (WebAIM-Referenzwerte zum Abgleich).
9. **dialog-polyfill (ISC):** Ich habe die Lizenz nicht verifiziert. Vor Umsetzung muss geprüft werden, welche Browser Alex real auf dem NAS nutzt — wenn nur aktuelle Chrome/Firefox, ist das Polyfill unnötig.

### Zu den Vereinfachungen

10. **Legacy-Alias-Router:** Ich habe nicht geprüft, ob außerhalb der 3 bekannten `app.js`-Stellen Referenzen auf alte Tab-Namen existieren (Tests, Doku, Deep-Links). Falls doch: Entschlackung ist nicht sicher.
11. **Onboarding-Endpoint:** Ich habe nicht geprüft, ob das Onboarding denselben `/api/list-subfolders`-Endpoint nutzt wie die Einstellungen oder einen eigenen. Falls eigenen: Vereinheitlichung ist nicht „nahezu null", sondern erfordert Sicherheits-Review.
12. **Sonder-Speicherpfade:** Ich habe nicht geprüft, ob die Sofort-Speicher-Regel hart codiert oder deklarativen ist. Falls deklarativen: Vereinfachung ist bereits erledigt.

### Grundsätzlich

13. **ROADMAP-Status:** Ich habe ROADMAP.md gelesen, aber nicht geprüft, ob #17 (NAS-Diagnose-Checkliste) noch den gleichen Scope hat wie in der Roadmap-Beschreibung. Die E1-Datenlage geht darüber hinaus — ob das #17 präziser macht oder den Scope verändert, ist eine Alex-Entscheidung.
14. **Multi-Cloud (#1) und Pfad-Übersetzer:** Ich habe nicht geprüft, ob ROADMAP #1 bereits eine Pfad-Übersetzungs-Komponente vorsieht. Falls ja: Chance 1.2 ist bereits Teil des Plans, kein „über den Auftrag hinaus".
15. **Browser-Matrix für `hidden="until-found"`:** Das Faktenpaket behauptet, Safari 17.4+ unterstützt es. Ich habe die Browser-Unterstützung nicht verifiziert. Falls Alex ältere iPads nutzt, ist Chance 3.5 (Dialog-Polyfill) relevanter als beschrieben.

---

*Ende des scout-Rohoutputs. Keine Abnahme, keine Code-Änderungen, keine kritisch/wichtig-Liste. Nur beratender Chancen-Rückkanal.*
