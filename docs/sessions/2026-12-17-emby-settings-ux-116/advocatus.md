# [advocatus] — Rohoutput (ungekürzt)

> Session: 2026-12-17-emby-settings-ux-116 · Modus: beratung · ROADMAP #116
> Folgt dem Task-Aufruf mit Faktenpaket; Wortlaut unverändert archiviert.

---

# Advocatus-Bericht — ROADMAP #116 (Emby-Settings-UX): Gegenposition & Risikoanalyse

**Modus:** beratung (Kreativteam). **Grundlage:** Faktenpaket + gezielte Stichproben an den genannten risikokritischen Stellen (system_api.py, helpers.py, utils.py, emby_connector.py, emby_client.py, emby_pending.py). Nichts geändert, keine Pfad-/Teststruktur-Rate. Alles, was ich nicht selbst am Code belegt habe, ist explizit als **Prüfauftrag** markiert.

---

## 0. Gesamteinordnung (Gegenposition in einem Satz je Thema)

Das Feature #116 ist **drei inhaltlich getrennte Änderungen mit drei sehr unterschiedlichen Risikoklassen**: (a) Richtungs-UX + Pending-Zähler = **kosmetisch/niedrig**, aber mit zwei versteckten Rückwärts-/Performance-Kipppunkten; (b) Auto-Stammpfad-Erkennung = **das eigentliche Sprengstoffthema** (stilles Fehlmapping mit potenziellem Datenverlust statt sichtbarem Fehler); (c) Docker-Ordner-Browser = **ein Confinement-Thema, das niemals eine Backdoor öffnen darf** — der aktuelle `get_allowed_roots`-Code hat bereits eine dokumentierte Lücke, die #116 nicht verbreitern darf, sondern eher verschärfen sollte. Mein dringendster Rat: **Auto-Präfix-Erkennung als reiner, nicht-persistierender Vorschlag mit Vorschau + expliziter Bestätigung** umsetzen; alles andere ist ein stilles Misskonfigurations-Risiko auf einem produktiven NAS.

---

## 1. Auto-Stammpfad-Algorithmus (Prüffrage 1)

### 1.1 Belegter Ist-Zustand
- `map_path_prefix` (emby_connector.py:80–87): `_norm_slash` ersetzt `\`→`/`, kollabiert `//`, strippt Trailing-Slash (außer bei `len==1`); Segmentgrenzen-Prüfung `norm == src` → `dst`, sonst `norm.startswith(src + "/")`; **bei leerem `src`/`dst` oder Nicht-Match → unveränderter Rückgabewert (stiller 1:1-Fallback)**.
- Settings-Keys `emby_local_path_prefix`/`emby_remote_path_prefix` mit Default `""` (persistence.py:212–213), genutzt in `get_media_server_connector` (emby_connector.py:1014–1015).
- Test-Endpoint liefert `data.locations` (system_api.py:1384–1433) als Emby-seitige VirtualFolder-Pfade.

### 1.2 Kritische Beobachtungen am Code (belegt)
1. **`_norm_slash` macht KEIN `casefold`.** Auf dem NAS (Linux/ext4) ist das korrekt case-sensitiv; aber ein Emby auf Windows/macOS (NTFS/APFS case-insensitive) liefert Locations wie `/Media/Filme`, während lokal `/media/Filme` steht. `map_path_prefix` würde mit `src=/media` → `/kino/media/Filme` mappen, Emby kennt aber `/Media/Filme` → **nicht gefunden, still**. Der **Erkennungsalgorithmus** muss casefold nur zum *Matching* verwenden, aber das tatsächliche `src`/`dst` für die Ersetzung **im Original-Case** setzen — und im Zweifel "nicht eindeutig" melden statt raten.
2. **Root-Präfix `/` ist durch `map_path_prefix` faktisch unbrauchbar** (belegt): `src="/"` → `_norm_slash` liefert `"/"` (len==1), und `norm.startswith("/" + "/")` = `startswith("//")` trifft nach der `//`-Kollabierung nie; `norm == "/"` nur bei exaktem Root. D. h. ein als "gemeinsamer Stamm" erkannter Wert `/` mappt **nichts** — das ist sicher, aber der Algorithmus darf `/` gar nicht erst als Kandidaten ausgeben (sonst suggeriert er ein Mapping, das nicht existiert).
3. **Teilwort-Schutz ist in `map_path_prefix` korrekt** (belegt): `/media/Filme` matcht `src="/media"` über `startswith("/media/")`, `/mediabox/Filme` matcht **nicht** (`/mediabox/` ≠ `/media/`). **Aber** das gilt nur für die Ersetzung — die **Erkennung** arbeitet mit Suffix-Matching der Kategorie-Ordner, und dort ist Teilwort-/Mehrdeutigkeit das eigentliche Risiko (s. u.).
4. **Kein Existenz- oder "liegt unter Präfix"-Warnpfad**: `map_path_prefix` gibt bei Nicht-Match **stillschweigend** `norm` zurück (1:1). Das heißt: Liegt ein lokaler Pfad *nicht* unter dem konfigurierten `src`, wird er **unverändert an Emby geschickt**. Es gibt keine Warnung, keinen Log, keinen Fehler.

### 1.3 Fehlertoleranter, DETERMINISTISCHER Algorithmus (Empfehlung)

Reihenfolge strikt fix, keine Heuristik mit Mehrdeutigkeitsspielraum:

1. **Eingaben normalisieren** (nicht casefolden für die Ausgabe): lokale Kategorie-Ordner = `nas_root` + `sync_categories`-Unterordner (`/Filme`, `/Serien`, `/Dokus/Einzelne Dokus`, `/Dokus/Doku-Serien`); Emby-`locations` aus `data.locations`. Beide: `\`→`/`, `//`→`/`, Trailing-Slash weg, `os.path.normpath`-artig, aber **case-erhaltend**.
2. **Suffix-Matching Segment-genau**: Ein lokaler Kategorie-Ordner `L` matcht eine Emby-Location `E` genau dann, wenn `E == L` **oder** `E.endswith("/" + L_relativ)` **oder** `L.endswith("/" + E_relativ)` — und zwar auf **ganze Segmente**, nie Teilworte. Zusätzlich einen casefold-Vergleich für die Kandidatensuche, aber Ergebnis-Ausgabe im Original-Case.
3. **Eindeutigkeitskriterium**: Aus allen gematchten Paaren `(L_i → E_i)` den gemeinsamen `source_prefix` (= längster gemeinsamer Präfix aller `L_i`) und `target_prefix` (= längster gemeinsamer Präfix aller `E_i`) ableiten. **Erst wenn ALLE `L_i` auf denselben `source_prefix` und alle `E_i` auf denselben `target_prefix` abbilden** und `source_prefix`/`target_prefix` beide ≠ `/` und ≠ leer (leer = 1:1-Kandidat, s. u.), ist das Ergebnis ein **Kandidat**.
4. **Ergebniszustände (deterministisch, jede für sich):**
   - **0 Kandidaten** → kein Vorschlag, Hinweis "Pfade nicht vergleichbar (Emby läuft evtl. auf anderem Rechner/Mount-Layout)."
   - **1:1-Kandidat** (alle `L_i == E_i`, Stammpräfix leer) → Vorschlag "Pfade identisch, keine Ersetzung nötig", Präfixe bleiben leer.
   - **Eindeutiger Kandidat** (`source_prefix` → `target_prefix`) → Vorschlag + Vorschau.
   - **Mehrdeutig** (mehrere verschiedene Stammpräfix-Paare, z. B. Multi-Volume `/volume1/media` + `/volume2/archiv`) → **kein** Vorschlag, Hinweis "mehrere Speicherorte — manuell konfigurieren". Das aktuelle **Ein-Paar-Modell kann Multi-Volume prinzipiell nicht abbilden**; jeder Versuch, das trotzdem zu "raten", erzeugt garantiert falsche Mappings für mindestens ein Volume.

### 1.4 Kantenfälle, die den Algorithmus brechen (Übersicht)

| Kantenfall | Wirkung | Abfederung |
|---|---|---|
| 1:1-Pfade (Container == Emby) | Stammpräfix ist leer; ein "erkannter" nicht-leerer Stamm wäre falsch | explizit als "identisch, leer lassen" ausgeben |
| Multi-Volume (`/volume1/...` + `/volume2/...`) | Ein Paar kann es nicht abbilden | "mehrdeutig" → manuell |
| Windows-Backslashes `D:\Media\Filme` | Laufwerkbuchstabe matcht nie `/media`; nach Normalisierung `D:/...` trotzdem unvergleichbar | als "anderes System/Laufwerk" erkennen, kein Vorschlag |
| Case (`/Media` vs `/media`) | case-sensitiv → Nicht-Finden | casefold nur zum Matching, Original-Case ausgeben; Linux default case-sensitiv |
| Trailing Slash | durch `_norm_slash` neutralisiert | konsistent normalisieren |
| Teilwort `/media` vs `/mediabox` | Suffix auf Segmentgrenze ist safe; freie Substring-Endswith ist es nicht | Segment-genau, nie rohes `endswith(substr)` |
| Emby auf anderem Host | `locations` sind Pfade auf dem Emby-Rechner, nicht auf dem NAS → Suffix-Vergleich gegen lokalen `nas_root` unzulässig | 0-Kandidaten-Pfad + Hinweis |
| 0 / mehrere Kandidaten | kein vs. falsches Mapping | deterministisch trennen, nie raten |

### 1.5 Wann NIEMALS überschrieben werden darf (belegt: Default `""`)

- **Beide Felder leer** → Auto-Vorbelegung als *Vorschlag* zulässig.
- **Mindestens ein Feld nicht leer** → **niemals automatisch ändern oder ergänzen.** Insbesondere der "halb gefüllte" Zustand (eines gesetzt, eines leer) ist mit hoher Wahrscheinlichkeit *bereits kaputt* (map_path_prefix braucht beide nicht-leer, sonst 1:1), aber das ist ein **Nutzer-Zustand, kein Auto-Reparatur-Auftrag**. Empfehlung: bei teilweise gefüllten Feldern Hinweis "Präfix-Einstellungen sind teilweise gesetzt — bitte manuell prüfen" statt sie anzufassen.
- Konkret belegt: Alex' Produktiv-Setting `"/media" ↔ "/kino/media"` ist manuell gesetzt — die Erkennung darf diese beiden Werte **unter keinen Umständen** ersetzen, nur weil sie "schöner" wäre.

### 1.6 Frontend-only vs. Backend-Validierung

**Beides, klar getrennt:** Die *Berechnung* (Kandidaten, Eindeutigkeit, Vorschau) gehört ins **Backend** (deterministisch, testbar, hat Zugriff auf `nas_root`/`sync_categories`/`data.locations` ohne das Frontend mit der settings.json-Logik zu vermengen). Das *Persistieren* erfolgt **nur über den bestehenden `POST /api/settings`** und **nur nach expliziter Nutzer-Bestätigung** im Frontend. Niemals darf der Backend-Vorschlag direkt in `emby_local_path_prefix`/`emby_remote_path_prefix` geschrieben werden.

### 1.7 Misskonfigurations-Folge & Abfederung (höchste Priorität dieses Features)

**Kernrisiko, belegt:** Ein falsches Präfix-Paar erzeugt **keine sofortige Fehlermeldung**, sondern **stille Fehlmappings**: lokale NFO-Pfade werden auf Emby-Pfade umgeschrieben, die dort nicht existieren. `map_path_prefix` prüft weder Existenz noch "liegt darunter" und fällt bei Nicht-Match still auf 1:1 zurück.

**Ungeklärt (Prüfauftrag, kritisch vor Implementierung):** Was tut der **Sync**, wenn Emby den gemappten Pfad nicht kennt?
- (a) legt Emby eine (leere) Collection mit totem Pfad an?
- (b) antwortet Emby 404 und der Eintrag landet in `pending` mit `last_error`?
- (c) **entfernt der Sync lokale Profile**, weil sie sich nicht mehr Emby zuordnen lassen (**Lösch-Risiko**)?

Dieser Punkt entscheidet über die Schwere des Features. **Pflicht-Abfederungen:**
1. **Vorschau + Bestätigung**: vor dem Speichern 2–3 Beispiel-Mappings zeigen ("`/media/Filme/…` → `/kino/media/Filme/…`"), inkl. rotem Warnhinweis, wenn ein gemapptes Ziel nicht unter einer Emby-`location` liegt.
2. **Dry-run** des Sync vor echtem Schreiben bei geändertem Präfix (mindestens die Existenz der gemappten Ziele gegen die Emby-`locations` validieren).
3. **"Pfad existiert nicht"-Warnung** direkt im Speicher-/Vorschlag-Fluss.
4. **Kein Auto-Speichern**: Der Theme-Auto-Save (`app.js:765–831`) sendet *alle* Settings — der Präfix-Vorschlag darf dort **nie** automatisch mitgeschrieben werden (siehe Frage 5).

---

## 2. W2-Fix sicherheitsneutral (Prüffrage 2)

### 2.1 Belegter Ist-Zustand
- system_api.py:134–154: **jeder** `POST /api/settings` mit `emby_url` im Payload führt **synchron** `validate_emby_url` + `resolve_and_validate_ips` aus.
- `resolve_and_validate_ips` (emby_client.py:221–243) ruft `socket.getaddrinfo(host, port, 0, socket.SOCK_STREAM)` **ohne** Timeout (Z. 228). `getaddrinfo` hat **keinen** Timeout-Parameter; ein hängender Resolver blockiert den Request-Thread.
- Belegt: `_open_pinned_socket` (emby_client.py:246–254) hat bereits `connect_timeout`/`read_timeout` — **nur** `getaddrinfo` ist ungesichert. Der Fix ist also eng begrenzbar.
- Leeres `emby_url` → `params["emby_url"] = ""` **ohne** DNS-Check (system_api.py:136–137) — dieser Pfad ist bereits korrekt und muss erhalten bleiben.

### 2.2 Bewertung der drei Optionen

**Option A — "nur bei geänderter URL prüfen" (Ist/Soll-Vergleich):**
- **Sicherheitsneutral NUR unter zwei Bedingungen** (beide als Invariante dokumentieren):
  1. Der Vergleich muss auf dem **kanonischen** Wert erfolgen (lowercase-Host, Default-Port entfernt, `base_path`-normalisiert — exakt das, was `validate_emby_url.normalized_url` liefert), **nicht** auf dem Rohwert. Auf dem Rohwert zu vergleichen ist *sicher* (prüft öfter), aber auf einem **fehlerhaft normalisierten** Wert zu vergleichen ist *unsicher* (überspringt Prüfung trotz realer Änderung). Da `validate_emby_url` Dezimal-/Oktal-/Hex-/Kurz-IP-Notation bereits hart ablehnt (emby_client.py:188–189), ist das verbleibende Normalisierungs-Drift-Risiko klein, aber der Fix muss auf kanonischem Wert vergleichen.
  2. **Skip nur, wenn die gespeicherte URL bereits durch den validierten Pfad gegangen ist** (d. h. nicht leer, und aus der Persistenz, nicht aus dem Payload "wiedergeboren"). Einfachster Weg: `normalize(params["emby_url"]) == normalize(load_settings().get("emby_url", ""))` **und** letztere ≠ leer → Skip.
- **Lücken, die ich benenne:**
  - **Erstkonfiguration** (gespeichert leer → neu gesetzt): zählt als "geändert" → Prüfung läuft. Korrekt.
  - **Race bei zwei Tabs**: Tab A speichert X, Tab B (alter DOM-Wert Y) speichert später → Vergleich Y ≠ gespeichert X → prüft Y erneut. **Sicherheitsneutral**, aber ein Lost-Update-Problem (Tab B überschreibt X). Kein ETag/Versionierungsschutz vorhanden — als Notiz aufnehmen, nicht Blocker.
  - **"Gespeicherte URL bereits problematisch"**: Wenn die gespeicherte URL eine Nicht-LAN-URL *ist* (z. B. vor #113 gesetzt oder manuell in settings.json), wird sie bei "unverändert" **nie** revalidiert. Das ist **kein durch den Fix neues** Risiko — wer settings.json direkt schreiben kann, kann die Whitelist ohnehin umgehen (die API-Whitelist schützt gegen *API-basierte* unbefugte Änderung, nicht gegen Dateisystem-Zugriff). Aber es ist eine **Doku-/Invarianten-Frage**, keine stille Annahme: "Skip setzt voraus, dass die gespeicherte URL valide ist."
  - **TOCTOU/DNS-Caching**: `getaddrinfo`-Ergebnisse werden nicht gecacht; jeder Skip/durchgeführte Call ist ein frischer Resolve. Ein "gecachtes DNS-Ergebnis als Skip-Grund" wäre eine **zusätzliche** TOCTOU-Falle — **nicht** einführen. Der Ist/Soll-Vergleich darf sich **nie** auf ein zwischengespeichertes Resolve-Ergebnis stützen, nur auf den String-Vergleich.

**Option B — Timeout auf `getaddrinfo`:**
- Die **robusteste** und einzige Lösung, die das Blockieren *grundsätzlich* beseitigt (nicht nur im Theme-Fall, sondern auch bei geänderter URL mit schlafendem Resolver). Technisch: `getaddrinfo` respektiert **keinen** `socket.setdefaulttimeout`; sauber sind (a) Resolve in einem Worker-Thread mit `join(timeout)` + Abbruch, oder (b) ein festes Gesamtbudget über einen externen Mechanismus. **Prüfauftrag:** Ob das Projekt bereits ein Resolver-Timeout-/Thread-Muster hat, und ob `signal.alarm` (nur Unix-Mainthread) praktikabel ist — nicht raten, am Code prüfen.

**Empfehlung:** **Beides, in dieser Reihenfolge:** (1) Option A als günstige Sofort-Entschärfung des Theme-Falls (Skip bei unveränderter kanonischer URL), **plus** (2) Option B als eigentliche Härtung des Resolver-Blocks. Option A **allein** schließt die Blockade bei tatsächlicher URL-Änderung nicht. Beide lassen die **Whitelist-Prüfung bei tatsächlicher Änderung vollständig intakt** (belegt: `validate_emby_url` prüft IP-Literale, `resolve_and_validate_ips` prüft Hostnamen-Auflösung gegen `_ALLOWED_V4_NETS`/`_ALLOWED_V6_NETS`, emby_client.py:18–22 + 96–111).

### 2.3 Leeres `emby_url`
Behalten wie heute: leer → `""` setzen, **kein** DNS, keine Whitelist-Prüfung (belegt system_api.py:136–137). Der "nur bei geänderter URL"-Fix muss diesen Pfad **nicht** als "geändert" behandeln (leer → leer ist "unverändert leer").

---

## 3. `http://` ↔ Self-Signed (Prüffrage 3)

### 3.1 Belegter Ist-Zustand
- `emby_allow_self_signed` ist ein reiner Bool (system_api.py:155–161), Checkbox dauerhaft sichtbar (#settings-emby-allow-self-signed, index.html:1364).
- Test-Endpoint übernimmt ihn als Override (system_api.py:1407–1413), bei `http://` wirkungslos (kein TLS).
- `allow_self_signed` (emby_connector.py:1013) erlaubt nur, ein selbst-signiertes Zertifikat auf **privater LAN-/Tailscale-IP** zu akzeptieren — die IP-Whitelist bleibt **unabhängig** aktiv (belegt emby_client.py:96–111). Die Lockerung ist also **begrenzt** auf MitM *innerhalb* des LAN/Tailscale.

### 3.2 Risiken der Variante "nur ausblenden, Wert bleibt `true`"
- **Stille TLS-Lockerung bei Rückkehr zu https:** Nutzer stellt auf `http://` um (denkt, TLS ist irrelevant), Checkbox bleibt im Persistenzzustand `true`; bei späterem Wechsel zurück auf `https://` ist die Zertifikats-Lockerung **wieder aktiv, ohne dass er es bemerkt**. Das ist ein **still wirksamer Sicherheitszustand** — genau die Art "leiser" Regression, die #116 vermeiden soll.
- **Theme-Auto-Save-Kreuzpunkt (belegt, app.js:765–831 sendet `...currentSettings`):** Wenn die UI die Checkbox *entfernt* (nicht im DOM), serialisiert der Auto-Save den Wert evtl. als `false` oder gar nicht. Zwei gegensätzliche Gefahren: (a) Auto-Save schreibt `false` zurück → **stiller Verlust** der Lockerung; (b) Auto-Save lässt den Schlüssel weg → Backend lässt den gespeicherten Wert unangetastet (belegt: Bool-Verarbeitung nur bei `bool_key in params`). **Prüfauftrag:** exakt klären, wie der Theme-Auto-Save `emby_allow_self_signed` serialisiert, wenn die Checkbox im DOM fehlt — das entscheidet zwischen "sicher zufällig" und "stiller Reset".

### 3.3 Empfehlung (ohne Schema-Bruch)
- **UI: Checkbox bei `http://` deaktivieren + ausgrauen** (nicht ausblenden, nicht Wert zurücksetzen), mit Hinweis "nur für https relevant". Damit bleibt der Wert `true` **bewusst sichtbar und persistent**, aber der Nutzer sieht, dass er gerade wirkungslos ist.
- **Kein Backend-Reset** bei `http://` (das wäre ein Datenverlust bei bewusstem https-Plan).
- **Optional, enger Zusatz:** beim Speichern eine **Warnung**, wenn `emby_allow_self_signed == true` **und** `emby_url` mit `http://` beginnt ("Self-Signed ist bei http wirkungslos und wird bei Rückkehr zu https wieder aktiv"). Reine Warnung, kein Schreibverhalten.
- Abgrenzung: `allow_self_signed` **niemals** mit "http erlaubt unverschlüsselt" gleichsetzen — das ist eine **andere** Lockerung und wäre eine echte Sicherheitsgrenze (nicht Teil von #116).

---

## 4. Docker-Ordner-Browser (Prüffrage 4)

### 4.1 Belegter Ist-Zustand
- `is_path_allowed` (helpers.py:113–140): `realpath(expanduser(target))` + `os.path.commonpath([target_real, root_real]) == root_real` gegen `get_allowed_roots(check_exists=False)`. **Gegen Traversal und Symlink-Breakout solide** (realpath + commonpath).
- `get_allowed_roots` (utils.py:300–345): sammelt `realpath` von `inbox_dir`, `outbox_dir`, `nas_root`, `storage_targets[].root_path/path`, `import_sources[]`, `local_download_folders[].path`, dedupliziert.
- `capabilities.open_local_folder = not is_docker` (utils.py:291) — unter Docker ist der macOS-AppleScript-Pfad (`/api/browse-folder`, bindBrowse app.js:9724–9750) deaktiviert.

### 4.2 Belegte Lücke (wichtig, wird von #116 berührt)
`get_allowed_roots` enthält **keine** explizite Sperre gegen Container-Root `/`, `/config`, `/etc` o. ä. — es **vertraut der settings.json**. Ist `nas_root="/"` (oder ein Symlink dorthin) gesetzt, wird `/` ein erlaubter Root, und `is_path_allowed` gibt für **alles** unter `/` `True`. Das Faktenpaket fordert zu Recht "`/` und `/config` dürfen NIEMALS erlaubt werden" — **im aktuellen Code existiert diese Sperre nicht in `get_allowed_roots`**. **Prüfauftrag (kritisch):** Wo wird verhindert, dass `nas_root`/`inbox_dir`/… auf `/`, `/config` oder via Symlink dorthin gesetzt wird? Gibt es eine Validierung beim Speichern der Pfade (z. B. in `POST /api/settings` oder beim `storage_targets`-Anlegen)? Falls nicht, ist das eine **vorbestehende** Lücke, die #116 mindestens dokumentieren, besser mit einem harten `deny_roots = {"/", "/config", "/etc", "/proc", "/sys", "/dev", "/run", "/var", "/tmp", "/root"}` in `get_allowed_roots` schließen sollte — **ohne** `is_path_allowed` selbst aufzuweichen.

### 4.3 "Neuer Mount noch nicht in settings.json" — Bewertung der Optionen

**(a) strikt `get_allowed_roots` + Inline-Hinweis** ("Pfad zuerst eintragen & speichern, dann wird er durchsuchbar"):
- **Sicher, deterministisch, fail-closed.** Bei leerer/kaputter settings.json → `get_allowed_roots` leer → Browser zeigt nichts (kein Fallback auf `/`). Genau das darf man nicht "reparieren", indem man bei leerem Root `/` anbietet.
- Nachteil: UX-Reibung (Pfad manuell eintippen). Für Alex als Nicht-Techniker real, aber **vertretbar**, solange der Hinweis klar ist.

**(b) eng begrenzte Zusatzlösung** (z. B. einmalige Anzeige der `/`-Top-Level-Ordner *nur* zum Eintippen, keine Inhalte):
- **Nur vertretbar** als **eigener, read-only, nicht-rekursiver** Endpoint, der **ausschließlich die Namen der direkten Unterverzeichnisse von `/`** zurückgibt, **nichts** davon als "erlaubt" markiert und dessen Ergebnis **nur** zur Vorauswahl eines einzutippenden Pfads dient. `is_path_allowed`/`get_allowed_roots` bleiben **unverändert**; nach dem Eintippen+Speichern ist der Pfad in settings.json und damit picker-bar.
- **Gefahren, die jede Zusatzlösung hart adressieren muss:**
  - **Pfad-Enumeration** des Container-Dateisystems (Angreifer/Neugier lernt Struktur). Im Homelab moderat, aber die API ist lokal gebunden — **Prüfauftrag**, ob `/api/list-subfolders`/neuer Endpoint auth-frei ist; Enumeration sollte auf eine **harte Deny-Liste** (`/config`, `/etc`, `/proc`, `/sys`, `/dev`, `/run`, `/root`, `/tmp`, `/var`, `/home`) + nur-Verzeichnisse + keine Rekursion begrenzt werden.
  - **Symlink-Fallen**: `realpath` auflösen, Symlinks **nicht** folgen bzw. deren Ziel gegen `deny_roots` prüfen; niemals einen Symlink-inhalt als "wählbar" anzeigen.
  - **realpath-Escape**: Ergebnis der Anzeige darf **nie** direkt als "erlaubter Root" verwendet werden — es ist nur Anzeige.
- **Meine advocatus-Empfehlung:** **Start mit (a)**. (b) nur als eng begrenzter Zusatz-Endpoint, und erst nachdem die `deny_roots`-Lücke aus 4.2 geschlossen ist. **Keine** UX-Verbesserung darf `is_path_allowed` lockern oder `/`/`/config` erreichbar machen.

### 4.4 MW_RUNTIME-Konsistenzen (Prüfaufträge, am Code verifizieren)
- **bindBrowse vs. openFolderPicker unter Docker:** `renderImportSources` nutzt bereits `openFolderPicker` (app.js:8935–8946, korrekt), aber `renderStorageTargets` unter Docker zeigt **nur `alert()`** (app.js:8443–8470) — d. h. Storage-Targets haben unter Docker **keinen** Ordner-Browser, obwohl der Picker verfügbar wäre. **Inkonsistenz**, die #116 konsolidieren sollte (gleicher Picker für Storage-Targets wie für Import-Sources).
- **`isOpenLocalFolderEnabled` / AppCapabilities:** Prüfen, ob das Frontend `capabilities.open_local_folder` korrekt auswertet und der Docker-Ordner-Browser-Pfad wirklich nur unter `MW_RUNTIME=docker` aktiviert wird — sonst Double-Path oder fehlender Pfad auf Desktop.
- **`loadFolderPickerDir` bei Pfad außerhalb aller Roots:** Verhalten prüfen — darf nicht auf `/` zurückfallen.

---

## 5. Rückwärtskompatibilität & Tests (Prüffrage 5)

- **ID-Treue vs. Umbenennung:** Die Frontend-Tests pinnen konkrete IDs (`#btn-collections-emby-sync`, `#settings-emby-block`, `#settings-emby-allow-self-signed`, `#settings-emby-local-prefix`, `#settings-emby-remote-prefix`, `#btn-settings-emby-test`). Jede Umbenennung **ist** ein bewusster Test-Änderungspunkt — nicht still "nur" umbenennen. Für #116 heißt das: **bestehende IDs nicht ohne Not ändern**; neue Felder/Zähler unter **neuen** IDs einführen.
- **index.html ↔ nfo_editor.js-DOM-Fallback-Drift (nfo_editor.js:1695–1727):** Der DOM-Fallback muss mit dem `index.html`-Markup synchron bleiben. Jede Verschiebung der Self-Signed-Checkbox, neue Prefix-Felder oder Zähler-Elemente im Emby-Block kann den Fallback brechen. **Prüfauftrag:** den Fallback-Mechanismus und seine Triggerbedingung am Code verifizieren; bei Markup-Änderungen beides in einem Schritt anpassen.
- **Theme-Auto-Save-Payload (belegt, app.js:765–831 sendet `...currentSettings`):** **Kritischer Rückwärts-Kipppunkt für #116.** Der Auto-Save sendet **alle** Settings — damit auch `emby_allow_self_signed`, die Prefix-Felder und ggf. neue Keys. Zwei konkrete Gefahren:
  1. Ein UI-"Reset"/Ausblenden von `emby_allow_self_signed` (Frage 3) könnte **ungefragt** `false` mitschreiben.
  2. Die neuen Prefix-Felder könnten durch den Auto-Save **stillschweigend** mit leeren/falschen Werten überschrieben werden, wenn die Auto-Erkennung (Frage 1) ihre Werte im selben Settings-Objekt hält. **Der Präfix-Vorschlag darf nie im Auto-Save-Payload leben.**
  **Prüfauftrag:** exakt nachvollziehen, welche Felder `...currentSettings` enthält und ob es einen Mechanismus gibt, bestimmte Keys vom Auto-Save auszunehmen.
- **Pending-Zähler-Performance:** `list_pending_entries` (emby_pending.py:121–123) nimmt `_pending_lock` (Thread-Lock) und **lädt die JSON-Datei bei jedem Aufruf neu**. `GET /api/collections` (system_api.py:1199–1214) → `list_collections()` (collections.py:464) liefert **keinen** Zähler. Zwei Umsetzungswege, beide mit Kosten: (a) separater API-Call für den Count → **nur on-demand bei Dialog-Öffnen**, nie im Polling-Loop; (b) `list_collections` um einen Count erweitern → **Kopplung** collections↔emby_pending. **Empfehlung:** (a) on-demand, oder den Count dort anbinden, wo die Collection-Liste ohnehin lädt — **nicht** als neuer Dauer-Read. **Prüfauftrag:** ob es bereits einen pending-count-Endpoint gibt; ob `list_collections` schon emby_pending importiert (Vermeidung von Zirkelimport).
- **Cache-Buster-Pflicht (`?v=`):** Jede Frontend-Änderung (neue IDs, neue Felder, Zähler-Text, CSS) muss den Cache-Buster in `index.html` bumpen, sonst lädt der Browser altes `app.js`. Dauer-Testpunkt; Tests, die auf `?v=` prüfen, dürfen durch den Bump nicht "zufällig" grün bleiben (Konvention prüfen).

---

## 6. Konkrete Code-Verifikationsaufträge für den Host-Agenten + Kantenfälle für Tests (Prüffrage 6)

### 6.1 Code-Verifikationsaufträge (nicht von mir belegt → am echten Code prüfen)

1. **`resolve_and_validate_ips` / `getaddrinfo`-Timeout:** Existiert im Projekt bereits ein Resolver-Timeout- oder Thread-with-join-Muster (z. B. in `mw_metadata.py`), das für `emby_client.py:228` wiederverwendbar ist? Respektiert `socket.setdefaulttimeout` irgendwo `getaddrinfo` (Antwort: nein, aber verifizieren)?
2. **`validate_emby_url` bei Hostnamen ohne Port** (belegt emby_client.py:132–136 → `port=default_port`): Zusätzlich prüfen — Hostname mit Trailing-Dot, IDN/Umlaut-Domains, Hostname mit führendem/trailing Bindestrich, reine IPv6-Literal ohne Port. Werden sie sauber normalisiert/abgelehnt?
3. **`EmbyConnector.health_check`-Timeouts:** Nutzt `health_check` (aufgerufen in system_api.py:1419) tatsächlich `DEFAULT_CONNECT_TIMEOUT=4.0`/`DEFAULT_READ_TIMEOUT=12.0`? Blockiert der Test-Endpoint bei schlafendem Emby-Host (nicht DNS, sondern TCP) angemessen kurz?
4. **`getConfiguredPickerRoots` (app.js:508–555):** Wie filtert `isBrowsableStorageTarget` — werden Storage-Targets korrekt ein-/ausgeschlossen, und stimmt das mit `get_allowed_roots` (utils.py) überein (gleiche Quellen)?
5. **`loadFolderPickerDir` bei Pfad außerhalb aller Roots:** Fällt es auf `/` zurück (Breakout) oder auf einen erlaubten Root? Darf nicht `/` werden.
6. **`deny_roots`-Lücke:** Wo (wenn überhaupt) wird verhindert, dass `nas_root`/`inbox_dir`/`outbox_dir`/`storage_targets[].root_path` auf `/`, `/config` oder via Symlink dorthin gesetzt wird? Gibt es eine Pfad-Validierung beim Speichern?
7. **`bindBrowse` (app.js:9724–9750) Aufrufpfad unter Docker:** Wird `/api/browse-folder` (AppleScript) unter Docker wirklich **nie** aufgerufen, oder gibt es einen Fallback, der unter `MW_RUNTIME=docker` fehlschlägt?
8. **Theme-Auto-Save-Felder:** Welche Keys enthält `...currentSettings` exakt, und gibt es einen Ausschlussmechanismus für `emby_allow_self_signed` und die Prefix-Felder?
9. **`nfo_editor.js:1695–1727` DOM-Fallback:** Triggerbedingung und Synchronitätsanforderung zu `index.html` verifizieren.
10. **Pending-count-Endpoint:** Existiert bereits ein Endpoint/Zähler für pending entries, oder muss er neu gebaut werden? Importiert `collections.py` bereits `emby_pending` (Zirkelimport-Gefahr)?

### 6.2 Kantenfälle, die Tests brauchen (qualitativ, keine Dateipfade)

**Auto-Präfix:**
- 1:1 (Container == Emby) → leerer Präfix, kein Mapping.
- Multi-Volume (`/volume1/...` + `/volume2/...`) → "mehrdeutig", kein Vorschlag.
- Windows-Backslashes / Laufwerksbuchstaben → "anderes System", kein Vorschlag.
- Case-Unterschied `/Media` vs `/media` → Matching korrekt, Ausgabe im Original-Case.
- Trailing Slash in lokal **und** Emby → konsistent.
- Teilwort `/media` vs `/mediabox` → kein Fehlmatch.
- Emby auf anderem Host → 0 Kandidaten + Hinweis.
- 0 Kandidaten / mehrere Kandidaten → deterministische, unterschiedliche Ergebniszustände.
- Halb gefüllte Felder (ein Prefix gesetzt, eines leer) → **kein** Auto-Überschreiben.
- Manuell gesetztes Paar → **kein** Überschreiben.
- Falsches Präfix → gemapptes Ziel existiert nicht → **Warnung, kein stilles Mapping**.

**W2:**
- Unveränderte kanonische URL → kein DNS-Call (Skip).
- Geänderte URL → Whitelist-Prüfung läuft vollständig (IP-Literal + Hostname).
- Leer → leer → kein DNS.
- Race zwei Tabs → kein Sicherheitsleck (Prüfung läuft erneut), Lost-Update nur als Notiz.
- Gespeicherte problematische URL + "unverändert" → Skip-Invariante dokumentiert, kein Neu-Check.

**Self-Signed:**
- `http://` + `true` → Wert bleibt `true` (kein stiller Reset), UI deaktiviert + Hinweis.
- https → http → https → `true` bleibt sichtbar wirksam (keine stille Lockerung).

**Docker-Browser:**
- settings.json leer/kaputt → Browser leer (fail-closed), **kein** Fallback auf `/`.
- Neuer Mount nicht in settings.json → nicht picker-bar, Hinweis.
- Symlink innerhalb erlaubtem Root zeigt auf `/etc` → `is_path_allowed` = False.
- `nas_root` = Symlink auf `/` → darf nicht erlaubt werden (deny_roots).
- Ziel außerhalb aller Roots → False.
- `/config`/`/etc`/`/proc` … nie erlaubt/anzeigbar.

**Pending-Zähler:**
- Leere Liste → "Mit Emby aktuell" / Zähler 0.
- Dedupe: doppelte Einträge zählen 1×.
- `MAX_PENDING_ENTRIES`-Cap korrekt im Zähler gespiegelt.
- Lock-Contention: Zähler on-demand, kein Polling-Read.

---

## Offener Informationsbedarf (nicht verifiziert, für den Bauplan entscheidend)

1. **Sync-Verhalten bei nicht existierendem gemapptem Emby-Pfad** (Frage 1.7) — entscheidet über Lösch-Risiko vs. nur-Pending-Fehler. **Höchste Priorität.**
2. **Existenz einer Pfad-Validierung gegen `/`/`/config` beim Speichern** (Frage 4.2) — vorbestehende Lücke oder bereits geschlossen?
3. **Exakte Serialisierung des Theme-Auto-Save** für `emby_allow_self_signed` und die Prefix-Felder (Frage 5).
4. **Ob `getaddrinfo`-Timeout bereits an anderer Stelle im Projekt gelöst ist** (Frage 6.1.1) — für den W2-Fix wiederverwendbar.
5. **Auth-Status von `/api/list-subfolders`** und des ggf. neuen Top-Level-Endpoints (Enumeration-Schutz, Frage 4.3).

Ich habe ausschließlich auf Basis des Faktenpakets und der oben belegten Code-Stellen argumentiert; alle darüber hinausgehenden Punkte sind ausdrücklich als Prüfauftrag/offener Informationsbedarf markiert.
