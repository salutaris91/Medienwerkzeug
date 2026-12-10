---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-10
approval_quote: "papasst, go für die umsetzung"
roadmap_item: "113"
session: "2026-12-10-sammlungen-113-briefing"
mode: "briefing (ohne plan-reviewer — Gegenprüfung durch äußeren Agenten)"
subagents: "[produktberater, advocatus, grafiker, scout]"
---

# Technisches Briefing — ROADMAP #113: Sammlungen Stufe 2 (Emby-Anbindung, Bestands-Import, Nachreich-Liste & Sammlungs-Cover)

> **Status: Abgenommen (`status: approved`, Alex 2026-12-10).** Verbindlicher Plan-Vertrag für Gate A2 (`E1` + `E2`).

---

## Freigabe-Zitate & Prozess-Kontext

**Auftrag (Alex, wörtlich):**
> Alex: „Lies STAND.md und lass uns ROADMAP #113 (Sammlungen Stufe 2: Emby-Anbindung, Bestands-Import und Sammlungs-Cover) planen.“

**FP1-Entscheidungen (Alex, 2026-12-10, wörtlich auf die Vorab-Klärung von sicherheits-frage / design-frage / NAS-Pfadfrage):**
> Alex: „ich glaube die pfade weichen ab aber weiß es nicht genau; ansonsten wie empfohelkn; lass uns nur bei dem kreativteam etwas token sparen und nur einen Durchlauf“

Damit ist verbindlich entschieden (Rahmen dieses Briefings, nicht neu verhandelbar):
1. **`sicherheits-frage` → Option 1A:** strikter LAN-/Tailscale-only-Modus (private IP-Whitelist, harte Ablehnung öffentlicher Ziele), DNS-Rebinding-Schutz mit Socket-IP-Pinning, keine automatischen Redirects mit Token, `EMBY_API_KEY` ausschließlich in `.env` (maskiert via `mask_credential`), nur Header `X-Emby-Token`, niemals in Logs/Fehlermeldungen/`settings.json`/`data/collections/*.json`/`data/emby_pending.json`.
2. **`design-frage` → Ansatz A:** Komplett-Ausbau in 2 Etappen inkl. Besitzregel (lokale Profile führend, NFO-`<set>` als Datei-Sicherheitsnetz), nicht-blockierender Sync via `EmbyConnector` + eigener atomarer `data/emby_pending.json`, „Aus Emby importieren…“-Vorschau mit Konfliktauflösung, Cover (2:3 Primary) + Backdrop (16:9 Backdrop) mit Upload, dauerhafter lokaler Persistenz, Vorschau, Base64-Push und vorbereiteter #110-Schnittstelle.
3. **NAS-Pfad:** optionales Präfix-Mapping (`emby_local_path_prefix` ↔ `emby_remote_path_prefix`, leer = 1:1) + „Verbindung testen“ zeigt Servername, Emby-Version und Embys eigene Bibliotheks-Wurzelpfade (`GET /emby/Library/VirtualFolders` → `Locations`) + Item-Auflösungs-Fallback über `ProviderIds` (Tmdb/Tvdb/Imdb) + Titel/Jahr.

**FP2-Planfreigabe & Klasse-B-Go für Gate A2 (`standard`, `E1` + `E2`) (Alex, 2026-12-10, wörtlich):**
> Alex: „papasst, go für die umsetzung“

Damit sind die vier an FP2 vorgelegten Detailpunkte verbindlich wie empfohlen entschieden:
- **F1 → `F1-A` (Konsistent zur restlichen App + Browser-Herkunftsschutz):** Kein separater App-Passwort-Sonderzwang für Emby-Routen (wenn ein App-Passwort gesetzt ist, greifen Login + Cookie-CSRF aus `auth_middleware.py` automatisch; auch ohne App-Passwort lehnen mutierende Emby-/Sammlungs-Artwork-Routen Cross-Site-Browser-Requests mit `Sec-Fetch-Site: cross-site` oder fremdem `Origin`-Header hart mit HTTP `403` ab, ergänzt um einen Hinweistext in den Emby-Einstellungen, solange kein App-Passwort aktiv ist).
- **F2 → `169.254.0.0/16` gestrichen:** Erlaubt sind ausschließlich `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `::1`, `fc00::/7` und `fe80::/10` (ohne Zone-ID); `169.254.0.0/16` wird wie öffentliche IPs abgelehnt.
- **F3 → Strenges HTTPS + optionales `emby_allow_self_signed` nur im Heimnetz:** HTTP im privaten LAN/Tailscale funktioniert direkt; HTTPS prüft TLS-Zertifikate standardmäßig streng, unterstützt aber das optionale Einstellungs-Bool `emby_allow_self_signed` (Default `False`), das selbstsignierte Zertifikate ausschließlich für bereits gegen die Private-/Tailscale-Whitelist geprüfte IPs zulässt.
- **F4 → Freie Portwahl auf privaten/Tailscale-IPs + Rate-Limit `5/min`:** Keine harte Port-Sperre auf `8096`/`8920` (damit Sonderports funktionieren), abgesichert durch das Sliding-Window-Rate-Limit von max. 5 Aufrufen pro Minute auf Test/Sync/Import.

**Prozess-Kontext:** Modus `briefing`, ein Durchlauf, ausdrücklich `ohne plan-reviewer` (Alex: schlanker Einzellauf). Konsultiert: `produktberater`, `advocatus`, `grafiker`, `scout` — ungekürzte Rohoutputs in diesem Ordner (`produktberater.md`, `advocatus.md`, `grafiker.md`, `scout.md`), Faktenbasis `marktrecherche.md`. `rechercheur`/`repo-operator`/`pr-operator` wurden nicht gerufen (Regel). **Hinweis des Planers:** `STAND.md` existiert im Worktree nicht (Auftrag confirms Artefakt-Pfade; keine Beanstandung laut Aufrufer-Notiz). **Nachtrag (vom Planer verifiziert):** `gui/main.py:254` startet `job_queue_worker` als In-Process-`threading.Thread` (Daemon), Transfer-Threads ebenfalls in-process (`gui/workers/processor.py:1995`, `:3105`) → der von [advocatus] offene Punkt „Prozessmodell“ ist geklärt: **ein Prozess, mehrere Threads → In-Process-`RLock` genügt für `emby_pending.json`**, kein Datei-Lock.

---

## 1. Problemstellung

Stufe 1 (`#112`, erledigt 2026-12-10) liefert lokale Sammlungs-Profile, NFO-`<set>` und die komplette UI-Mechanik — aber drei harte Emby-Grenzen (NAS-verifiziert, `marktrecherche.md` §1.3):

1. Emby legt NFO-Auto-Collections erst ab **2 Titeln** an (`MinCollectionItems=2`) — 1-Titel-Sammlungen (z. B. `Doku - Afrika`) bleiben unsichtbar.
2. **Serien-/gemischte Sammlungen, Sammlungs-`Overview` und Sammlungs-Artwork** (`Primary` 2:3 / `Backdrop` 16:9) sind per NFO nicht abbildbar — sie erfordern die Emby-REST-API.
3. Es existiert keine Brücke zwischen den lokalen Profilen und Embys Welt: kein `emby_id`-Befüllpfad, kein Sync-Status jenseits von „Lokal · NFO“, kein Mechanismus für die Scan-Zeitlücke nach NAS-Transfer, und Alex' bestehende Emby-Sammlungen (`Doku - Checker Tobi`, `Doku - Entdeckung der Welt (ÖR)`, `Doku - Es war einmal...`, `Weihnachten`) sind im Medienwerkzeug nicht bekannt.

Zusätzlich real: Der Medienwerkzeug-Container sieht Medien unter `/media/...`, Emby auf `nas-ts` möglicherweise unter einem anderen Präfix (Alex: „ich glaube die pfade weichen ab aber weiß es nicht genau“) — jede Pfad-Zuordnung braucht deshalb ein übersetzbares Mapping plus sichtbare Emby-Pfade im Verbindungstest.

## 2. Zielnutzer

Alex, Solo-Kurator eines privaten Medienbestands auf `nas-ts` (Synology, Docker, Tailscale). Nutzen: Sammlungen, die er im Medienwerkzeug pflegt, erscheinen **sofort und vollständig** in Emby (ab 1 Titel, inkl. Serien, Beschreibung, Cover); sein bestehender Emby-Bestand lässt sich kontrolliert übernehmen; bei Emby-Ausfall geht nichts verloren (Nachreich-Liste), und der Sync-Status ist jederzeit ehrlich sichtbar. Kein externer Nutzer, keine Mehrbenutzer-Semantik, keine Cloud.

---

## 3. Akzeptanzkriterien (ausführbar, „Es prüft, dass …“)

### Etappe E1 (Backend)

- [ ] **E1-AK1 (URL- & TLS-Härtung):** Es prüft, dass die Emby-URL-Validierung öffentliche IPs, `169.254.0.0/16` (FP2-F2), `0.0.0.0`, Dezimal-/Oktal-/Hex-Notationen (`2130706433`, `0177.0.0.1`, `127.1`), `user:pass@`-Userinfo und IPv6-Zone-IDs (`fe80::1%25eth0`) mit Validierungsfehler/HTTP 400 ablehnt, während beliebige gültige TCP-Ports (`1..65535`, FP2-F4) auf `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `::1`, `fc00::/7` und `fe80::/10` (ohne Zone) akzeptiert werden; `::ffff:`-gemappte Adressen werden gegen **beide** Listen korrekt klassifiziert (`[::ffff:127.0.0.1]` erlaubt, `[::ffff:8.8.8.8]` und `[::ffff:169.254.169.254]` abgelehnt); bei `https://` wird standardmäßig streng gegen System-CAs geprüft und nur bei `emby_allow_self_signed=True` (Default `False`, FP2-F3) ein unverified TLS-Kontext ausschließlich für bereits whitelist-geprüfte private/Tailscale-IPs verwendet.
- [ ] **E1-AK2 (DNS-Rebinding/Pinning):** Es prüft, dass bei gemocktem `getaddrinfo` (1. Anruf private IP, 2. Anruf öffentliche IP) der Socket **ausschließlich** an die zuvor geprüfte private IP gebunden wird, `Host`-Header bzw. TLS-SNI den Original-Hostnamen tragen, und bei gemischten DNS-Ergebnissen öffentliche IPs verworfen, private genutzt werden.
- [ ] **E1-AK3 (Token-Schutz & `.env.example`-Isolation):** Es prüft, dass `EMBY_API_KEY` nur über `save_env_keys` in `.env` landet (`keys_to_ensure` in `persistence.py` sowie `.env.example` um `EMBY_API_KEY` ergänzt; `.env`-Dateimodus `0o600`; `ensure_env_example()` fasst analog zu `ensure_env_gitignore()` `APP_ROOT/.env.example` niemals an, wenn `get_env_file_path()` außerhalb von `APP_ROOT` liegt, sodass Tests im `TemporaryDirectory` den Git-Worktree nie verschmutzen), `GET /api/settings` nur den `mask_credential()`-Wert liefert, `emby_api_key` in `key_fields` von `handle_api_settings` aufgenommen ist (Maske `****…` / Leerzeichen → HTTP 400), Token-Zeichen vor dem Speichern formatvalidiert werden (keine Quotes/Newlines → keine `.env`-Injection), ausgehende Requests den Token **nur** als `X-Emby-Token`-Header tragen, und in keiner Fehlermeldung, keinem `connector_hint`, keinem `settings.json`-/`collections/*.json`-/`emby_pending.json`-Feld der Token-Wert auftaucht.
- [ ] **E1-AK4 (kein Blind-Retry):** Es prüft, dass nach Timeout eines `POST /emby/Collections` zuerst per `GET` (Name/`emby_id`) gesucht wird, bevor erneut angelegt wird (kein doppeltes BoxSet), und dass 3xx-Antworten nicht mit Token verfolgt werden.
- [ ] **E1-AK5 (DELETE-Invariante):** Es prüft, dass vor jedem `DELETE /emby/Items/{id}` ein `GET` läuft und bei `Type != "BoxSet"` oder fehlendem Item **kein** DELETE abgesetzt, sondern Profil auf `conflict` + Klartext-Hint gesetzt wird; DELETE trifft nur die eben verifizierte ID.
- [ ] **E1-AK6 (Pending-Store):** Es prüft, dass `data/emby_pending.json` atomar (RMW unter eigenem `RLock`, Lock-Reihenfolge `_collections_lock` → Pending-Lock, nie umgekehrt) geschrieben wird, Einträge pro `(profile_id, op, item_path|artwork_type)` dedupliziert werden, ein `delete_collection`-Eintrag alle übrigen Einträge desselben Profils ersetzt, die Datei bei 500 Einträgen die ältesten Nicht-Delete-Einträge verwirft und dabei `conflict` + Hinweis setzt, und ein Emby-404 den `emby_id`-Cache invalidiert (Neuauflösung über Pfad/ProviderIds).
- [ ] **E1-AK7 (sync_state-Ehrlichkeit):** Es prüft die Übergänge `local→pending` (Änderung bei gesetzter `emby_id`), `pending→synced` (erfolgreicher Pass, keine offenen Einträge), `pending/synced→conflict` (permanent: 401/403, `Type != BoxSet`, Verwerfung), `synced→pending` (erneute Änderung), sowie `connector_hint` als Ein-Satz-Label (z. B. `Emby 4.8 · nas-ts` oder kurze Fehlerursache) — Validierung lehnt URL-Query-Token-Muster im Hint ab.
- [ ] **E1-AK8 (Artwork-Backend):** Es prüft, dass ein Upload (`data_url`, ≤ 15 MB) zwingend `decode_and_validate_uploaded_image(data_url, max_bytes=15 * 1024 * 1024)` → `_validate_image_bytes_for_reencode(raw_bytes, max_bytes=15 * 1024 * 1024)` (explizites `15 MiB`-Limit statt 8-MiB-Remote-Default, Magic Bytes, ≥ 320×180, ≤ 36 MP) → `reencode_artwork_to_jpeg` (EXIF-Strip) durchläuft und dauerhaft als `data/collections/artwork/<uuid>_cover.jpg` bzw. `_backdrop.jpg` landet (Ordner `0o700`; Dateiname gegen `UUID_V4_RE` + Suffix validiert; `realpath`/`commonpath`-Confinement, `../`-Manipulation über `cover_artwork_id` wird abgewiesen); `GET /api/collections/<id>/artwork/<typ>` liefert das JPEG; `DELETE` entfernt Datei + Profil-Feld; ein Emby-Bilddownload (Import) dieselbe Pipeline durchläuft.
- [ ] **E1-AK9 (CSRF/Methoden/Herkunftsschutz/Limiting — FP2-F1-A & F4):** Es prüft, dass alle neuen state-changing Routen `POST`/`PUT`/`DELETE` sind (kein `PATCH`), bei gesetztem App-Passwort die reguläre Session-Auth + Cookie-CSRF-Prüfung durchlaufen, bei leerem `password_hash` konsistent zur übrigen App ohne Login nutzbar bleiben, aber Cross-Site-Browser-Requests (`Sec-Fetch-Site: cross-site` oder ein mitgesendeter `Origin`-Header, dessen Host nicht zum Request-`Host` passt) immer hart mit HTTP 403 abweisen, und `/api/collections/emby/test|sync|import/*` einem In-Memory-Sliding-Window-Limit von 5 Aufrufen/Minute (HTTP 429 bei Überschreitung) unterliegen.
- [ ] **E1-AK10 (Processor-Hooks):** Es prüft, dass nach erfolgreichem NAS-Transfer (Film/Einzeldoku Z. 300–358, Serie Z. 470–497) und nach NFO-Agent-`<set>`-Änderungen (`tool_nfo_agent` Z. 3835–4163, insb. bei `_sync_collections_index_safe` Z. 3920 für `tvshow.nfo` und Z. 4149 für Film/Doku-NFO — Hinzufügen **und** Entfernen) bei aktiviertem Connector ein gebündelter `POST /emby/Library/Media/Updated` + Zuweisungsversuch läuft; bei Unerreichbarkeit/Fehler stattdessen Einträge in `emby_pending.json` landen, `sync_state="pending"` wird und **der Transfer selbst fehlerfrei durchläuft** (Connector-Fehler killen keinen Worker-Job).
- [ ] **E1-AK11 (Doku + Handtest-Vorbereitung):** Es prüft, dass `API.md` alle neuen/geänderten Endpunkte (Methode, Parameter, Antworten, Fehlercodes — ohne Token) dokumentiert und eine `curl`-Schrittfolge für den Live-NAS-Verbindungstest enthält.

### Etappe E2 (Frontend & Styling)

- [ ] **E2-AK1 (Einstellungsblock):** Es prüft, dass der Emby-Block in den Einstellungen nur bei `media_server === "emby"` sichtbar ist, `emby_enabled` die Folgefelder (inkl. optionaler Checkbox `emby_allow_self_signed` für selbstsignierte Heimnetz-HTTPS-Zertifikate und Hinweis bei inaktivem App-Passwort gemäß FP2-F1-A/F3) ein-/ausschaltet, der API-Key das bestehende Masked-Input-Muster (`app.js:750–830`) nutzt, „Verbindung testen“ Servername + Version + `Locations`-Liste anzeigt, „Als Emby-Pfad übernehmen“ das `emby_remote_path_prefix` füllt, und Fehlermeldungen keinen Token enthalten.
- [ ] **E2-AK2 (echte Badges):** Es prüft, dass `nfo_editor.js` (statt Z. 1709 statisch „Lokal · NFO“) das `sync_state`-Badge in allen vier Zuständen (`local` → `"Lokal · NFO"`, `pending` → `"Ausstehend"`, `synced` → `"Synchronisiert"`, `conflict` → `"Konflikt"`) rendert und `connector_hint` als `title` + Mobile-Zeile anzeigt.
- [ ] **E2-AK3 (Sync-Button):** Es prüft, dass „Jetzt mit Emby abgleichen“ `POST /api/collections/emby/sync` aufruft, den Report „X synchronisiert · Y ausstehend · Z Konflikte“ anzeigt und die Karten-Badges aktualisiert.
- [ ] **E2-AK4 (Artwork-UI):** Es prüft, dass Cover/Backdrop als ausklappbares Inline-Panel (2:3-/16:9-Platzhalter, Format-Hinweis, Vorschau, Entfernen, „Push ausstehend“-Status) funktioniert.
- [ ] **E2-AK5 (Import-Dialog):** Es prüft, dass „Aus Emby importieren…“ als natives `<dialog>` ohne redundantes `role="dialog"`/`aria-modal` die Vorschau mit `new`/`linked`/`conflict` lädt, Defaults setzt (`new` angehakt, `linked`/`conflict` nicht), Konflikte nur per Radio („verknüpfen“ vs. „überspringen“) auflöst, nicht zuordenbare Mitglieder ausweist, die Cover-Checkbox (Default AN bei `new`, AUS bei `linked`/`conflict`) respektiert und bei Emby-offline einen Klartext-Fehlerzustand zeigt.
- [ ] **E2-AK6 (Lösch-Dialog):** Es prüft, dass der Lösch-Schritt die NFO-Dateiliste + Checkbox „Sammlung auch in Emby löschen (Medien bleiben erhalten)“ **standardmäßig nicht angehakt** zeigt und die Wahl im JSON-Body (`{"cleanup_nfos": true, "delete_emby": true|false}`) an die Basis-URL `DELETE /api/collections/<id>` ohne Query-String übergibt (sodass `tests/frontend/roadmap_112_collections.test.js:416–421` unverändert grün bleibt).
- [ ] **E2-AK7 (Hinweistext):** Es prüft, dass `#collections-new-dialog` (`index.html` Z. 2234 + dynamischer Fallback in `nfo_editor.js`) nicht mehr auf „erst mit der Emby-Anbindung (ROADMAP #113)“ verweist, sondern den echten Sync-Ablauf beschreibt (inkl. Nachführung der Bestands-Assertion in `tests/frontend/roadmap_112_collections.test.js:439`).
- [ ] **E2-AK8 (a11y/Themes & CSS-Parser-Kompatibilität):** Es prüft, dass alle neuen Badge-/Dialog-/Einstellungs-Regeln in `gui/static/style.css` im Sammlungs-Abschnitt hinter `ROADMAP #112 E2:` liegen, ausschließlich auflösbare Theme-Variablen / `#hex` / `rgba(...)` nutzen (**kein** `in oklch` und **kein** `color-mix(...)`, damit der mathematische 5-Theme-Kontrastparser in `tests/frontend/roadmap_112_collections.test.js:1223–1235` alle Farben direkt auflösen kann, wobei `.mw-collection-status-badge` als Basis für `local` erhalten bleibt) und in allen 5 Themes WCAG-AA-Textkontrast (≥ 4,5:1) sowie `:focus-visible` ≥ 3:1 erfüllen.
- [ ] **E2-AK9 (Cache-Buster & Import-Grenzen):** Es prüft, dass `style.css?v=145`→`146` und `app.js?v=145`→`146` in `gui/static/index.html`, alle `12` relativen `./js/...`-Imports in `gui/static/app.js` sowie alle `3` relativen `./...`-Imports in `gui/static/js/film_wizard.js` synchron auf `?v=146` stehen (`utilities.css?v=1` unverändert, keine neuen Modul-Imports über `12`/`3` hinaus; `tests/frontend/roadmap_112_collections.test.js:1123–1131` von festem `'145'` auf `>= 145` analog `roadmap_108_doku_artwork.test.js` angepasst).
- [ ] **E2-AK10 (ROADMAP):** Es prüft, dass `ROADMAP.md` Abschnitt `## 113.` unter Beibehaltung der exakten Überschrift und der bestehenden Architektur-Dokumentationsbegriffe (`sicherheits-frage`, `design-frage`, `data/emby_pending.json`, `emby`/`jellyfin`/`plex`, `Plex NFO Agent`, `X-Plex-Token` — geprüft durch `roadmap_112_collections.test.js:1356–1368`) auf `- [x] **Status:** erledigt (...)` gesetzt wird und die Folgepunkte (#110-Artwork-Andockung, Jellyfin-Adapter, optionaler Backup-Export) dokumentiert bleiben.

---

## Architektur-Entscheidungen (ADR-Blöcke)

### ADR-1 — Connector-Architektur & Modulzuschnitt
**Entscheidung:** Neue Module `gui/core/emby_client.py` (sicherer HTTP-Client: URL-Validierung, IP-Whitelist, Pinning, Header/Timeouts, Fehlerklassen) und `gui/core/emby_connector.py` (`EmbyConnector` + `NullMediaServerConnector` + schlanke Factory nach Vorbild `artwork_validators.get_validator()`, gesteuert durch `media_server == "emby"` **und** `emby_enabled`; sonst Null-Connector mit klarem UI-Hinweis — **keine** ungetesteten Jellyfin/Plex-Versprechen). Das bestehende 3-Methoden-Basis-Protocol `MediaServerConnector` in `gui/core/collections.py:55–72` bleibt unverändert (damit bestehende Duck-Typing-Tests wie `tests/test_roadmap_112_e1_collections.py:98–110` zu 100 % abwärtskompatibel bleiben) und erhält daneben ein abgeleitetes `@runtime_checkable` Sub-Protocol `CollectionMediaServerConnector(MediaServerConnector, Protocol)` mit `import_collection(collection)`, `push_artwork(collection, artwork_type, jpeg_bytes)` und `resolve_item(local_path)` ([scout] Weiche A).
**Alternativen:** Alles in `collections.py` (verworfen — bereits 732 Zeilen, Diff-Budget, [advocatus] §10); Registry-/Plugin-Framework (verworfen — [scout] Over-Engineering-Warnung 1, ein Connector).
**Begründung:** Trennung von Transport-Härtung (testbar, mockbar) und API-Semantik; Protocol-Seichen halten #110/Jellyfin/Plex ohne Umbau andockbar.
**Konsequenzen:** E1-Tests mocken ausschließlich `emby_client`; `API.md` dokumentiert nur Connector-Verhalten.

### ADR-2 — Sicherheits-HTTP-Client (1A-Operationalisierung)
**Entscheidung:** Kanonische Validierung (nur `http`/`https`; Host muss gültiger Hostname oder kanonischer IP-Literal sein; Userinfo, nicht-kanonische Notationen, IPv6-Zone-IDs → 400). Einmalige `getaddrinfo`-Auflösung; **jede** IP via `ipaddress.ip_address()` normalisiert gegen die FP1-Whitelist (inkl. `::ffff:`-Doppelprüfung); öffentliche IPs im Ergebnis verworfen; Socket-Pinning auf geprüfte IP(s) über `http.client`/`socket` mit Original-`Host`-Header bzw. TLS-SNI; **keine** Redirect-Verfolgung mit Token; Connect-Timeout 3–5 s, Read 10 s; kein Blind-Retry nicht-idempotenter POSTs (erst `GET`-Existenzprüfung); Exception-Sanitizing vor jeder Weitergabe (Token-Muster werden entfernt).
**Alternativen:** `urllib.request`/`requests` auf Hostname-Basis (verworfen — Re-Resolution = DNS-Rebinding-Lücke, [advocatus] 1.6 [kritisch]); neue Drittbibliothek (verworfen — 0 neue Abhängigkeiten, stdlib genügt, `marktrecherche.md` §4).
**Begründung:** Die 1A-Zusicherung ist nur mit Pinning real; [advocatus] §9 macht sie mit 10 mocked Tests belegbar (E1-AK1–AK4).
**Konsequenzen:** An FP2 verbindlich entschieden: `169.254.0.0/16` ist aus der Whitelist gestrichen (F2); HTTPS prüft standardmäßig streng und erlaubt optional `emby_allow_self_signed` (Default `False`) ausschließlich auf whitelist-geprüften privaten/Tailscale-IPs (F3); freie TCP-Portwahl (`1..65535`) auf privaten/Tailscale-IPs mit Rate-Limit `5/min` (F4).

### ADR-3 — `data/emby_pending.json` & Sync-Lebenszyklus
**Entscheidung:** Eigener Atomstore (getrennt von `sync_ledger.json` — #112-Konsens 3.3), Schema `{"version": 1, "entries": [...]}` mit Ops `assign_item | remove_item | sync_metadata | push_artwork | delete_artwork | delete_collection` und Feldern `{op, profile_id, emby_id?, item_path?, artwork_type?, reason, attempts, created_at, last_error}`; Dedup pro `(profile_id, op, item_path|artwork_type)`; `delete_collection` ersetzt alle sonstigen Einträge des Profils (last-write-wins, [advocatus] 4.3); Kapazität 500 + Verwerf-Hinweis; Abarbeitung: (a) best-effort direkt nach Transfer/Profil-Update (ein Versuch, nicht blockierend), (b) manuell „Jetzt mit Emby abgleichen“ in Erstellungsreihenfolge mit Report; **kein Auto-Retry, kein Daemon** („Nie“-Liste; [produktberater] Q4 + [scout]). Statusmaschine = 4 `if`-Zweige ([scout] Warnung 2): transient (Timeout/5xx) → Eintrag bleibt, `pending`; permanent (401/403, `Type!=BoxSet`) → Eintrag raus, `conflict` + `connector_hint`; 404 → `emby_id` invalidieren, re-resolvieren; Erfolg → `synced`. Lock: eigener `RLock`, In-Process-Modell verifiziert (`main.py:254`).
**Alternativen:** Pending in `sync_ledger.json` (verworfen — Kopplung an Transfer-Pipeline, #112-Dissens 3.3); Retry-Queue mit Backoff (verworfen — Nie-Liste, Solo-Kurator).
**Konsequenzen:** `sync_state`-Badges sind ehrlich **nur für die Push-Richtung** (Emby-seitige Manual-Änderungen bleiben unsichtbar — akzeptiert, voll-bidirektionale Sync ist „nie“).

### ADR-4 — Sammlungs-Artwork (dauerhaft, pipeline-pflichtig)
**Entscheidung:** Dateien **sind** die Quelle: `data/collections/artwork/<profile-uuid>_cover.jpg` / `_backdrop.jpg`; Profilfelder `cover_artwork_id`/`backdrop_artwork_id` speichern den Datei-Stamm (z. B. `"<uuid>_cover"`), beim Lesen hart gegen `UUID_V4_RE` + Suffix validiert ([advocatus] 6.3 — schließt `../`-Traversal über manipulierte IDs); Ordner `0o700`, `realpath`/`commonpath`-Confinement analog `collections.py`. **Jedes** Bild — Browser-Upload **und** Emby-Download — durchläuft zwingend `decode_and_validate_uploaded_image(..., max_bytes=15 * 1024 * 1024)` → `_validate_image_bytes_for_reencode(..., max_bytes=15 * 1024 * 1024)` (explizit `15 MiB` statt 8-MiB-Remote-Default + 36-MP-Cap!) → `reencode_artwork_to_jpeg` (EXIF-Strip); nie rohe Bytes persistieren oder pushen ([advocatus] 6.1). Push: `POST /emby/Items/{id}/Images/{Primary|Backdrop}` mit rohem Base64-JPEG-Body; Löschen: `DELETE` lokal + (wenn `emby_id`) Emby-`DELETE /Images/...`, sonst Pending-Op `delete_artwork`. #110-Schnittstelle: gleiche Pfad-Konvention + Felder, keine Registry ([scout] Weiche B/Sackgasse S2).
**Alternativen:** persistente Artwork-Registry (verworfen — zweite Fehlerquelle); Reuse des flüchtigen `/tmp`-Stagings (verworfen — 15-min-TTL überlebt keinen Neustart).
**Konsequenzen:** Embys Body-Limit für ~20 MB Base64 bleibt Live-NAS-Testpunkt (E2-Handtest; Fallback: aggressiveres `-q:v`), nicht geraten.

### ADR-5 — REST-Oberfläche (CSRF-konform, kein PATCH)
**Entscheidung:** Neue Routen in `gui/api/system_api.py`, ausschließlich `GET/POST/PUT/DELETE` (`auth_middleware.py:66` + `app.js:35` decken nur diese drei Mutationsmethoden ab — PATCH wäre CSRF-frei, [advocatus] 8.1):
- `POST /api/collections/emby/test` → `{server_name, version, locations[]}` (nie Token; 400 bei Whitelist-Verstoß)
- `POST /api/collections/emby/sync` → Report `{synced, pending, conflict, failed[]}`
- `GET  /api/collections/emby/import/preview` → Klassifikation `new/linked/conflict` (schreibfrei)
- `POST /api/collections/emby/import/apply` → Auswahl + Konfliktentscheidungen + Cover-Flags
- `GET/POST/DELETE /api/collections/<id>/artwork/<cover|backdrop>`
- Bestehendes `DELETE /api/collections/<id>` ergänzt um `delete_emby` (Default `False`; analog zu `cleanup_nfos` in `system_api.py:1155–1161` sowohl im JSON-Body `{"delete_emby": bool}` als auch als optionaler Query-Parameter `?delete_emby=1|0` akzeptiert, wobei das Frontend den JSON-Body an die reine Basis-URL `/api/collections/<id>` sendet)
Settings-Felder `emby_enabled`, `emby_url`, `emby_allow_self_signed`, `emby_local_path_prefix`, `emby_remote_path_prefix` laufen über bestehendes `handle_api_settings` (Neutral-Defaults in `DEFAULT_SETTINGS`), `EMBY_API_KEY` über `key_fields`→`.env` ([advocatus] 2.1/2.2 — sonst Selbst-Korruption durch Maske). Rate-Limit 5/min auf test/sync/import. Gemäß FP2-Entscheidung `F1-A` verhalten sich Emby-Routen beim App-Passwort wie die restliche App, ergänzt um einen Cross-Site-Herkunftsschutz (`Sec-Fetch-Site: cross-site` / fremder `Origin` → HTTP 403) auch bei leerem `password_hash`.
**Konsequenzen:** `API.md`-Pflicht in E1; E2-Frontend nutzt nur diese Verträge.

### ADR-6 — Bestands-Import (2-stufig, selbstheilend)
**Entscheidung:** Preview lädt `GET /emby/Items?Recursive=true&IncludeItemTypes=BoxSet&Fields=Overview,ProviderIds,ImageTags,ChildCount` + Mitglieder (`ParentId`), klassifiziert gegen lokale Profile (`linked` = `emby_id`-Treffer; `conflict` = `name.casefold()`- oder `tmdb_collection_id`-Treffer ohne `emby_id`), mappt Mitglieder-Pfade rückwärts (Emby-`Path` → Präfix-Mapping → kanonischer lokaler NFO-Pfad; Fallback `ProviderIds`+Titel/Jahr) und meldet **nicht zuordenbare Mitglieder explizit in der Vorschau** (kein stilles Weglassen). Apply schreibt Profile (`emby_id`, `items[]`, `sync_state="synced"`), ergänzt bei `conflict`-„verknüpfen“ nur fehlende Felder (lokale Werte bleiben führend — Besitzregel), optional Cover-Übernahme pro Zeile durch die ADR-4-Pipeline. Nie stilles Überschreiben ([advocatus] #112-Leitplanke, [grafiker] Kernthese 4).
**Konsequenzen:** ~80–120 Zeilen Backend (E1) + Dialog (E2); Import ist einmaliges Werkzeug, keine Dauer-Sync.

### ADR-7 — Löschverhalten (lokal-first, Emby-Opt-in)
**Entscheidung:** Löschen erfolgt **immer sofort lokal**; ist die Checkbox „Sammlung auch in Emby löschen (Medien bleiben erhalten)“ (Default **AUS**) angehakt, wird `DELETE` nach `GET`+`Type=="BoxSet"`-Verifikation versucht — bei Unerreichbarkeit als Pending-`delete_collection` (idempotent: 404 = Erfolg; vor Abarbeitung erneut Typ-Check). Team-Konsens [produktberater]+[grafiker]+[advocatus]; verworfen: „immer mitlöschen“ (Datenverlust-Risiko), „nie mitlöschen“ (systematisch verwaiste BoxSets), „blockieren bis Emby bestätigt“ (widerspricht Offline-Netz).
**Konsequenzen:** Restrisiko verwaister BoxSets ist gewollt und im Dialogtext benannt.

---

## Etappen

### E1 — Emby-Backend: Sicherheits-Client, Connector, Pending-Store, Artwork-Persistenz, REST & Hooks (roadmap#113)

- **Ziel:** Die komplette Emby-Fähigkeit serverseitig, gehärtet und getestet bereitstellen — ohne einzigen Frontend-Griff; danach ist `curl` gegen die API als Live-NAS-Smoke-Test möglich (`API.md`).
- **Akzeptanzkriterien:** `E1-AK1`, `E1-AK2`, `E1-AK3`, `E1-AK4`, `E1-AK5`, `E1-AK6`, `E1-AK7`, `E1-AK8`, `E1-AK9`, `E1-AK10`, `E1-AK11`
- **Erlaubte Dateien:** `.env.example`, `gui/core/emby_client.py`, `gui/core/emby_connector.py`, `gui/core/emby_pending.py`, `gui/core/collection_artwork.py`, `gui/core/collections.py`, `gui/core/persistence.py`, `gui/core/auth_middleware.py`, `gui/api/system_api.py`, `gui/workers/processor.py`, `API.md`, `tests/test_roadmap_113_e1_emby_connector.py`
- **Scope-Leitplanken (E1):** `.env.example` nur für den `EMBY_API_KEY`-Platzhalter; `gui/core/collections.py` lässt `MediaServerConnector` unverändert und ergänzt nur das Sub-Protocol `CollectionMediaServerConnector`, `connector_hint`-/Artwork-ID-Validierung und `delete_emby`-Durchreichung; `gui/core/persistence.py` nur für `DEFAULT_SETTINGS`-Emby-Keys, `keys_to_ensure` (`EMBY_API_KEY`), `APP_ROOT`-Confinement-Guard in `ensure_env_example()` (analog `ensure_env_gitignore()`) und `0o600` auf `.env`; `gui/core/auth_middleware.py` und `gui/api/system_api.py` nur für Herkunfts-/Passwort-Guard (gemäß FP2-F1), neue Emby-/Artwork-Routen, `key_fields` und Rate-Limit; `gui/workers/processor.py` nur an den drei verifizierten Hook-Punkten (Z. 300–358, 470–497, `tool_nfo_agent` Z. 3835–4163). Verboten in E1: `gui/static/**`, `conftest.py`, `tests/fixtures/**` und bestehende Testdateien.
- **Diff-Schätzung:** Produktiv ~35–45 KB + `tests/test_roadmap_113_e1_emby_connector.py` (≤ 40 KB, `unittest.TestCase`, `tempfile.TemporaryDirectory`, gemocktes `http.client`/`socket`/`ssl`/`getaddrinfo`) ~20–30 KB → **≤ 75 KB** (unter dem 80-KB-Richtwert).
- **Abbruchkriterium:** (1) Diff > 80 KB → Lauf stoppen, Etappe nachmelden und Teilung E1a (Client+Connector+Settings) / E1b (Pending+Artwork+Import+Hooks) mit Alex vereinbaren; (2) E1-AK1–AK4 (SSRF/Pinning/Token) nicht grün → **Stopp, nicht „später“** ([advocatus] §10); (3) E1 ist nicht mehr rein additiv (bestehende #112-Tests brechen) → Stopp.

### E2 — Frontend & Styling: Einstellungen, Badges, Sync, Artwork-UI, Import-Dialog (roadmap#113)

- **Ziel:** Emby-Einstellungsblock (progressive Disclosure, Masked-Key, Verbindungstest mit 1-Klick-Pfadübernahme), echte Status-Badges, „Jetzt mit Emby abgleichen“, Cover/Backdrop-Upload+Vorschau, „Aus Emby importieren…“-Konfliktdialog, Lösch-Checkbox, aktualisierter Beschreibungshinweis (`index.html` Z. 2234), 5-Theme-WCAG-AA-Styling, synchroner Cache-Buster `?v=146` und `ROADMAP.md`-Nachführung umsetzen.
- **Akzeptanzkriterien:** `E2-AK1`, `E2-AK2`, `E2-AK3`, `E2-AK4`, `E2-AK5`, `E2-AK6`, `E2-AK7`, `E2-AK8`, `E2-AK9`, `E2-AK10`
- **Erlaubte Dateien:** `gui/static/index.html`, `gui/static/app.js`, `gui/static/js/nfo_editor.js`, `gui/static/js/film_wizard.js`, `gui/static/style.css`, `ROADMAP.md`, `tests/frontend/roadmap_112_collections.test.js`, `tests/frontend/roadmap_113_emby_collections.test.js`
- **Scope-Leitplanken (E2):** `gui/static/js/film_wizard.js` wird ausschließlich für das synchrone Hochzählen der 3 relativen ES-Modul-Import-Cache-Buster (`?v=145` → `?v=146`) angefasst; `tests/frontend/roadmap_112_collections.test.js` nur für die Entkopplung des festen `'145'`-Checks auf `>= 145` (Z. 1123–1131) und den aktualisierten `#collections-new-description-hint` (Z. 439). Alle übrigen bestehenden Frontend- und Backend-Testsuiten (`nfo_editor.test.js`, `film_wizard.test.js`, `cache_busting.test.js`, `inbox_comfort_e3.test.js`, `conftest.py`, `tests/fixtures/**`) sowie alle Backend-Produktivdateien bleiben schreibgeschützt.
- **Diff-Schätzung:** HTML/JS/CSS ~35–48 KB + `tests/frontend/roadmap_113_emby_collections.test.js` (≤ 30 KB) ~15–25 KB → **≤ 75 KB**.
- **Abbruchkriterium:** (1) Diff > 80 KB → **zuerst Cover-Import-Checkbox, dann „In Emby öffnen“-Link (scout D2), dann Rest-Import-Komfort** aus E2 streichen (Reihenfolge der Kürzung ist vorab festgelegt); reicht das nicht → Import-Dialog als E3 ausgliedern und stoppen; (2) WCAG-AA-Check eines der 5 Themes rot oder Bruch der Modul-Import-Grenzen (`12` in `app.js`, `3` in `film_wizard.js`) → Stopp; (3) E2-AK5 zeigt einen E1-Backend-Vertragsdefekt → Stopp + eigener Mini-Fix-Lauf statt Backend-Mitänderung in E2.

---

## Team-Dissens & verworfene Alternativen (Pflicht, mit Rollen-Zuordnung)

| # | Thema | Positionen | Auflösung in diesem Briefing |
|---|---|---|---|
| D1 | **E1-UI-Meilenstein** | [produktberater] will den Emby-Einstellungsblock (~230 Zeilen) schon in E1, damit E1 handtestbar ist. [advocatus] warnt, dass E1 das 80-KB-Budget reißen kann (§10). Auftragsschnitt: E1 = rein Backend. | **E1 bleibt Backend-only** (Beschleuniger: `curl`-Schrittfolge in API.md, E1-AK11; E2 beginnt mit dem Einstellungsblock). Verworfene Alternative dokumentiert: „Settings-UI in E1“ — verworfen wegen Diff-Budget-Risiko und Etappen-Klarheit. |
| D2 | **Cover-Import in E2?** | [produktberater]: ja, Checkbox pro Zeile (+70 Zeilen). [grafiker] (Rückgabe mitten im Satz abgeschnitten, s. Archiv-Vermerk in `grafiker.md`): Import-Dialog ja in E2, Cover-Import eher als E3-Ausstiegsoption. [advocatus]: ja, aber nur mit Pflicht-Pipeline. | **Ja in E2** (Default AN bei `new`, AUS bei `linked`/`conflict`, Pipeline-Zwang ADR-4) — aber **erste Kürzungsposition** im E2-Abbruchkriterium, falls das Diff-Budget kippt. |
| D3 | **`169.254/16` in der Whitelist** | FP1-Auftragstext enthält das Range; [advocatus] 1.1: nutzenlos (Cloud-Metadata-Range), nur Restfläche → streichen. | **FP2-Frage F2 an Alex** (Empfehlung: streichen). Bis zur Entscheidung ist das Range als auskommentierbare Konstante gekapselt. |
| D4 | **Scout-E1-Frame** | [scout] beschrieb „E1 = lokal + NFO, keine HTTP-Requests“ (Frame der #112-Synthese) — auf #113 falsch. | Protokoll-/Schnittstellen-Empfehlungen (Weichen A–C, Selbstheilung 1–3, Over-Engineering-Warnungen) **übernommen und in das korrekte E1/E2-Raster übersetzt**; Framing-Fehler als Archiv-Vermerk in `scout.md` dokumentiert. |
| D5 | **Port-Whitelist** | [advocatus] 1.7: Verbindungstest = freier interner Port-Scanner → Whitelist {8096, 8920}. Gegenargument: Alex könnte Emby auf Sonderport betreiben; Ein-Nutzer-LAN. | **FP2-Frage F4** (Empfehlung: keine harte Port-Whitelist, stattdessen Rate-Limit 5/min + Passwort-Pflicht F1). |
| D6 | **HTTPS/self-signed** | [advocatus] 1.8: harte Validierung macht self-signed-Emby unbenutzbar; `verify=False` pauschal erlaubt LAN-MitM. | **FP2-Frage F3** (Empfehlung: HTTP als Primärpfad; HTTPS mit strenger Validierung; optionale „selbstsigniert akzeptieren“-Checkbox **nur** für whitelist-geprüfte private IPs). |
| D7 | **Auto-Retry/Daemon** | [scout]/[produktberater] ablehnend („Nie“-Liste); implizite Gegenposition: Komfort. | **Verworfen** — Pending bleibt bis zum manuellen Sync/Transfer-Versuch. |
| D8 | **Lösch-Kaskade offline** | [advocatus] 5.2: lokal sofort + Pending-Delete vs. blockierendes Warten. | **Konsens übernommen** (ADR-7), keine Alex-Frage nötig. |
| — | **Verworfene Gesamtalternativen** | Reiner NFO-Weg ohne API (kann 1-Titel/Serien/Overview/Cover nicht — #112-Synthese); voll-bidirektionale Sync, Multi-Server, Browser-Cropper, Hintergrund-Daemon („Nie“-Liste); Jellyfin/Plex-Implementierung jetzt (ungetestete Versprechen — Null-Connector + Hinweis stattdessen). | — |

**Offene Risiken (nicht blockierend, dokumentiert):** NFO-Concurrent-Write-Restrisiko ([advocatus] 7.1 — Besitzregel: MW patcht **nur** `<set>`, regeneriert nie Emby-Felder auf Bestands-NFOs); Emby-Body-Limit fürs Base64-Push (Live-Test); `synced`-Badge gilt nur für die Push-Richtung; verwaiste BoxSets bei nicht angehakter Lösch-Checkbox sind Design, nicht Bug.

---

## 4. Bewusst verworfen (Scope-Eingrenzung)

- **Jellyfin-/Plex-Connector-Implementierung** — nur Protocol-Weichen + Factory mit `NullMediaServerConnector` und ehrlichem UI-Hinweis (kein ungetestetes Versprechen); Adapter als eigener ROADMAP-Folgepunkt.
- **#110 KI-Cover-Generierung** — nur Pfad-/Feld-Schnittstelle (`data/collections/artwork/`, `cover_artwork_id`), kein Generator-Code, kein „alle ohne Cover generieren“-Batch.
- **Voll bidirektionale Sync / Emby-Änderungserkennung** — „Nie“-Liste; Import ist einmalig, Sync ist push-gerichtet.
- **Auto-Retry, Hintergrund-Daemon, Scheduling** — „Nie“-Liste; manuell + best-effort.
- **Browser-Crop-Dialog** — Emby skaliert selbst; `ffmpeg`-Re-Encode genügt.
- **Multi-Server-Mehrzahl, Smart Collections, Staffeln-Vererbung, CSV/YAML-Import-Export, Cloud-Sync** — „Nie“-Liste #112.
- **Sync-Verlauf/Protokoll als Historie** — Pending ist transient; Historie → ROADMAP-Notiz.
- **Backup-Export (ZIP) & „In Emby öffnen“-Link** ([scout] D1/D2) — nur als optionale Kürzungs-/Nachrüstpositionen, nicht im Pflichtumfang.
- **`api_profiles`-Härtung** — bleibt #115, hier nicht anfassen.

## 5. Quellen, Referenzen & Lizenzen

**Referenzen / Inspirationsquellen (nur Pattern, kein Code-Übertrag):**
- Emby Server 4.8/4.9 REST-API (`CollectionService`, `ItemsService`, `ItemUpdateService`, `ImageService`, `LibraryService`) — Verträge paraphrasiert in `marktrecherche.md` §2; offizielles NFO-Plugin `MediaBrowser/NfoMetadata` (C#) nur als Faktenreferenz.
- Radarr/Sonarr (Verbindungstest + Remote-Path-Mapping-Pattern), tinyMediaManager v5 / Kometa (lokale Artwork-Persistenz + 1-Klick-Push), Emby Web-UI (Kontextnähe der Zuweisung), Modern Web Guidance (`dialog`/`forms`).

**Third-Party-Code / Bibliotheken (inkl. Lizenz):**
- **0 neue Drittbibliotheken.** Python-stdlib `http.client`/`socket`/`ssl`/`ipaddress`/`urllib.parse`/`base64` (PSF-Lizenz); vorhandene `ffmpeg`-Integration (`gui/core/media.py`, System-Binary, unverändert wie im Bestand); vorhandene Helfer aus `gui/mw_metadata.py`/`gui/core/persistence.py` (Projekteigen). Kein Lockfile-/Gate-A2-Image-Neubau nötig.

**Assets / Icons / Fonts / Screenshots / Designs:**
- Keine neuen Assets. Badges/Buttons nutzen bestehende Inline-`lucide`-SVGs (ISC, bereits im Projekt). Sammlungs-Cover/Backdrops sind ausschließlich Eigen-Uploads von Alex bzw. Emby-Downloads seines eigenen Bestands.

**Lizenzstatus / offene Freigaben:**
- Keine unklaren Lizenzen im #113-Umfang (blockierend wäre nur KI-Artwork — bewusst auf **#110** vertagt; dort ist die Bildlizenz vor Umsetzung zu klären).
- Bestehende Deploy-Schutzplanke bleibt: `.env` (jetzt mit `EMBY_API_KEY`), `data/settings.json` und `rclone.conf` dürfen nicht ins Image (Projektblock `AGENTS.md`); `data/collections/artwork/` liegt wie die Profile im `data`-Volume.

---

## Zeitschätzung (KI-Umsetzung vs. menschlicher Engpass — Hausregel)

| | KI-Umsetzung | Alex-Engpass (Review/Abnahme) |
|---|---|---|
| **E1** | ~5–7 Hauptschritte (Client, Connector, Settings/.env, Pending, Artwork, Routen, Hooks, API.md+Tests) | ~2–3 h: Sicherheits-Review Client/Pinning + mocked-Testinsicht; ~30–60 min `curl`-Live-Smoke gegen NAS |
| **E2** | ~4–5 Hauptschritte (Settings-UI, Badges+Sync-Button, Artwork-UI, Import-Dialog, Themes/Buster/Tests) | ~2–3 h: UI-Handtest 5 Themes, Import an 4–6 echten Sammlungen, Cover-/Lösch-Handtest, ROADMAP-Prüfung |
| **Gesamt** | ~9–12 Hauptschritte, 2 Gate-A2-Etappen-Läufe | **~5–6 h Alex-Zeit = Kalender-Engpass** (~2–3 Werktage) |

Empfehlung [produktberater]: E1-Sicherheits-Review als eigene Session einplanen, nicht nebenbei.

## Offene Fragen für Freigabepunkt 2 (gesammelt statt einzeln gestellt)

1. **F1 🛑 `sicherheits-frage`-Rest (App-Passwort bei Emby-Routen):** `[advocatus]` 8.3 `[kritisch]` weist darauf hin, dass bei leerem `password_hash` (`auth_middleware.py:77–80`) die Session-Auth & das Cookie-CSRF-Token inaktiv sind (wie heute bereits für `/api/settings`, `/api/process` und `/api/cleanup`). Unabhängig von F1 blockiert E1-AK9 Cross-Site-Browser-Aufrufe (`Sec-Fetch-Site: cross-site` / fremder `Origin`) immer mit HTTP 403. Zwei Optionen für F1:
   - **F1-A (Konsistent zur restlichen App + Herkunftsschutz):** Emby-Routen verhalten sich wie die übrige App (mit App-Passwort voller Login+CSRF-Zwang; ohne App-Passwort im eigenen LAN/Tailscale nutzbar + Cross-Site-Herkunftsschutz + Hinweis in den Emby-Einstellungen).
   - **F1-B (Strikte Passwort-Pflicht laut `[advocatus]`):** Emby-Routen liefern HTTP 401, solange in den Einstellungen kein App-Passwort gesetzt ist.
2. **F2 ⚠️ `169.254.0.0/16` (Link-Local) in der IP-Whitelist:** War in der FP1-Standardliste privater Netze enthalten, hat auf Synology/Tailscale aber keinen praktischen Nutzen (`[advocatus]` 1.1). **Empfehlung:** `169.254.0.0/16` streichen.
3. **F3 ⚠️ HTTPS zu Emby mit selbstsigniertem Zertifikat (`[advocatus]` 1.8):** **Empfehlung:** HTTP im privaten LAN/Tailscale als Standard; HTTPS standardmäßig mit strenger TLS-Zertifikatsprüfung + optionale Checkbox „Selbstsigniertes Zertifikat im Heimnetz akzeptieren“ ausschließlich für whitelist-geprüfte private/Tailscale-IPs.
4. **F4 ⚠️ Port-Wahl (`[advocatus]` 1.7):** **Empfehlung:** Freie Portwahl auf privaten/Tailscale-IPs erlauben (damit Sonderports/Reverse-Proxies funktionieren), abgesichert durch Rate-Limit (5/Min auf Test/Sync/Import) statt harter Sperre auf `{8096, 8920}`.

**Nicht blockierend, als Handtest-Punkte notiert (kein Alex-Entscheid nötig):** tatsächliches Emby-Body-Limit beim Bild-Push; `ImportCollections`-Schalter + Emby-Version (zeigt der Verbindungstest/Import automatisch); reales Pfad-Präfix (zeigt die Locations-Liste im Verbindungstest — Felder bleiben bis dahin leer, Fallback ProviderIds greift).

---

*Ende des technischen Briefings (status: draft). Umsetzung (Gate A2, Klasse B) startet erst nach `status: approved` + wörtlichem `approval_quote` aus Alex' FP2-Antwort. Rohoutputs: `produktberater.md`, `advocatus.md`, `grafiker.md`, `scout.md` in diesem Ordner; Faktenbasis `marktrecherche.md`.*
