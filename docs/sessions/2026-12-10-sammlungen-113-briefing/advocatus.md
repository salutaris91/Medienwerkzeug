# Rohoutput: advocatus — ROADMAP #113 Sammlungen Stufe 2 (Briefing 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Briefing-Runde `2026-12-10-sammlungen-113-briefing` (Modus `briefing`, ohne plan-reviewer). Der Subagent meldete vorab, dass sein Lese-Budget ausgeschöpft sei; alle genannten Code-Anker habe er vollständig gelesen und ausgewertet (collections.py komplett, persistence.py 140–509, system_api.py 60–189 + 1070–1172, auth_middleware.py, app.js 20–79 + 745–834, artwork_validators.py, mw_metadata.py 1370–1419 + 4401–4584, media.py 948–977, processor.py 162–236 + 300–369 + 468–507, index.html, nfo_editor.js 1495–1754, style.css 5756–5835). Nachtrag des Aufrufers: Der von advocatus als offen benannte Prozess-Check (Worker vs. API) wurde nachträglich verifiziert — `gui/main.py:254` startet `job_queue_worker` als In-Process-`threading.Thread` (Daemon), Transfer-Threads ebenfalls in-process (`processor.py:1995/3105`) → In-Process-`RLock` genügt, kein Datei-Lock nötig.

---

**Vorab-Verdict:** Die FP1-Leitplanken sind im Kern tragfähig, aber an **sechs konkreten Stellen nicht hinreichend**, um die behaupteten Sicherheitseigenschaften („SSRF-frei", „Token-Leak-frei") auch nur im eigenen Code zu halten. Zwei davon sind `[kritisch]`, weil sie die zentrale Sicherheitszusicherung des Briefings (Token nur in `.env`) im Bestandscode bereits jetzt unterlaufen können. Kein Befund macht die Architektur V3 grundsätzlich unbrauchbar — aber E2 darf ohne Nacharbeit an diesen Stellen nicht als „sicher" freigegeben werden.

---

## 1. SSRF-Restflächen trotz Leitplanke 1A

### 1.1 [wichtig] Whitelist enthält `169.254/16` (link-local) — kein erkennbarer Nutzen, reale Restfläche
Die FP1-Whitelist führt `169.254/16` explizit auf. Link-local-Adressen sind nicht geroutet und für einen Emby-Endpunkt auf LAN/Tailscale **nie nötig**. Der einzige klassische Akteur auf `169.254.x.x` ist Cloud-Metadaten (`169.254.169.254` bei AWS/GCP/Azure). Auf einer Synology-Box ist das Risiko heute ≈ null — aber die Aufnahme in die Whitelist ist ein „Warum überhaupt?"-Punkt: Sie erweitert die SSRF-Fläche ohne jeden Mehrwert. **Empfehlung: `169.254/16` aus der Whitelist streichen.** Sollte ein konkreter Bedarf existieren (z. B. ein NAS-Dienst, der sich auf link-local bindet), ist das eine FP2-Entscheidung mit Begründung — kein Default.

### 1.2 [kritisch] IPv4-mapped IPv6 (`::ffff:x.x.x.x`) — Parsing-Falle in beide Richtungen
`http://[::ffff:127.0.0.1]/` ist eine gültige URL, deren Ziel als IPv6-Adresse geparst wird. Ein naiver Checker, der nur die IPv6-Ranges (`fc00::/7`, `fe80::/10`, `::1`) prüft, klassifiziert `::ffff:127.0.0.1` als *nicht* in der Whitelist → würde **ablehnen** (sichere Richtung). Die Gefahr ist die umgekehrte: Ein Checker, der IPv4-mapped-Adressen auf die eingebettete IPv4 **zurückführt** und dann gegen die IPv4-Whitelist prüft, kann einen Fehler bei der Rückführung machen (z. B. `::ffff:8.8.8.8` als `8.8.8.8` behandeln und korrekt ablehnen, aber `::ffff:2130706433`-artige Konstrukte fehlklassifizieren). **Pflicht:** Jede via `socket.getaddrinfo` gelöste Adresse erst `ipaddress.ip_address()` normalisieren, dann `is_private/is_loopback/is_link_local/is_reserved` plus explizit die FP1-Ranges prüfen — und `::ffff:`-Adressen **sowohl** als IPv6 als auch als eingebettete IPv4 gegen beide Whitelists validieren. Unit-Test Pflicht (siehe §9).

### 1.3 [wichtig] `http://[::1]/` und IPv6-Scope-Zonen (`fe80::1%25eth0`)
Link-local IPv6 (`fe80::/10`) erfordert in URLs eine Zone-ID (`%25eth0`). `urllib.parse.urlsplit` liefert die Zone im Hostteil. Beim Socket-Pinning (`socket.connect((ip, port))`) muss die Zone korrekt übergeben oder verworfen werden — ein naives `ipaddress.ip_address("fe80::1%25eth0")` wirft `ValueError`. Da Emby auf dem NAS über IPv6 praktisch nie via Link-Local erreicht wird, ist die sauberste Härtung: **Zone-IDs im Hostteil hart ablehnen (400/Validierungsfehler)**. `fe80::/10` in der Whitelist ist ok, aber der Parser muss die Zone abfangen.

### 1.4 [wichtig] Dezimal-/Oktal-/Hex-IP-Notation und `0.0.0.0`
`http://2130706433/` (Dezimal = `127.0.0.1`), `http://0177.0.0.1/` (Oktal), `http://0x7f.0.0.1/`, `http://0.0.0.0/`, `http://127.1/`. `urllib.parse` normalisiert diese Formen **nicht** einheitlich; `socket.getaddrinfo`/`inet_aton` akzeptieren einige davon. **Pflicht:** Hostteil, der **keine** gültige kanonische IPv4/IPv6-Literal oder gültiger Hostname (siehe 1.6) ist, hart ablehnen. Insbesondere `0.0.0.0` explizit blockieren (es ist zwar in `0.0.0.0/8` = nicht in der FP1-Whitelist enthalten und damit sowieso abgelehnt, aber die Ablehnung muss aus dem richtigen Grund erfolgen, nicht zufällig).

### 1.5 [wichtig] `user:pass@host` in der URL — Credential-Injection in Logs/URLs
`http://admin:geheim@192.168.1.10:8096/` — das Userinfo wird von `urlsplit` getrennt, landet aber leicht in der zusammengesetzten URL, die in Fehlermeldungen/`connector_hint` (siehe §2.3) zurückfließt. **Pflicht:** Userinfo-Teil (`username`/`password` aus `urlsplit`) hart ablehnen (ValidationError), bevor irgendetwas mit der URL passiert.

### 1.6 [kritisch] DNS-TOCTOU & „Hostname löst privat UND öffentlich auf" — Pinning-Implementierung ist der Kern der ganzen Zusicherung
Die Leitplanke sagt „DNS-Rebinding-Schutz (alle A/AAAA gegen Whitelist, Socket-Pinning auf geprüfte IP mit korrektem Host-Header/TLS-SNI)". Das ist korrekt, aber **nur wenn** die Implementierung exakt so läuft:
1. Hostname einmal via `getaddrinfo` auflösen → **alle** A/AAAA sammeln.
2. Jede IP gegen die Whitelist prüfen. **Mindestens eine** private IP muss dabei sein; öffentliche IPs im Set werden **verworfen** (nicht als Fehler, sondern gefiltert).
3. Verbinden **ausschließlich** über die geprüfte(n) private(n) IP(s) — d. h. `socket.create_connection((geprüfte_ip, port))`, NICHT erneut per Hostname auflösen.
4. Host-Header + TLS-SNI mit dem **ursprünglichen Hostnamen** setzen (damit vhosts/reverse-proxy korrekt funktionieren).

Die Gefahr der naiven Variante: `requests.get("http://host/...")` löst beim Connect **erneut** auf — zwischen Check und Connect kann DNS auf eine öffentliche IP umschwenken (Rebinding). Daher **zwingend `http.client`/`socket` mit explizit gepinntem Ziel** verwenden, nicht `requests`/`urllib.request` auf Hostnamen-Basis. Das Faktenpaket (marktrecherche §4) geht bereits auf stdlib — wichtig ist, dass kein Wrapper dazwischen nochmal resolved. **Das ist der zentrale, testpflichtige Kern (siehe §9).**

### 1.7 [wichtig] Port-Scan über den Verbindungstest
Der „Verbindung testen"-Button führt `GET /emby/System/Info` gegen nutzerkonfigurierte URL+Port aus. Damit kann Alex (oder jeder, der die Einstellungen erreicht, §8.3) beliebige interne Hosts:Ports anpingen — klassischer SSRF-Port-Scan gegen das LAN. Da Emby nur `8096` (http) bzw. `8920` (https) nutzt, ist die mildeste Härtung: **Port-Whitelist {8096, 8920} plus ggf. dokumentierte Sonder-Ports**, anstatt jeden Port zuzulassen. Ohne das bleibt der Verbindungstest ein freier interner Port-Scanner. Bei Ein-Nutzer-Betrieb moderat, aber die Leitplanke 1A verspricht „strikt LAN-only" — Port-Scan-Freiheit gehört dazu.

### 1.8 [wichtig] HTTPS zu self-signed Emby — Zertifikat-Validierung vs. LAN-Realität (FP2-Entscheidung)
Emby im LAN läuft typischerweise auf **plain `http://192.168.x.x:8096`** oder mit **self-signed Zertifikat** auf `8920`. Eine harte Zertifikat-Validierung macht HTTPS-zu-self-signed-Emby unbenutzbar. **Empfehlung (aus Risikosis):** Primärpfad ist **HTTP im privaten Netz** (kein Zertifikat nötig, kein TOFU-Problem). Für HTTPS bietet sich an: Zertifikat-Validierung **nur für explizit geprüfte private IPs abschaltbar** machen (per Checkbox „Selbstsigniertes Zertifikat akzeptieren" — und selbst dann **niemals** bei öffentlicher IP, die ja ohnehin abgelehnt wird). Der Trade-off: `verify=False` ohne Einschränkung würde MitM im LAN ermöglichen (Tailscale ist zwar verschlüsselt, aber ein kompromittiertes LAN-Device könnte abhören). Das ist eine echte FP2-Entscheidung für Alex — die Leitplanke lässt sie offen.

---

## 2. Token-Leak-Pfade

### 2.1 [kritisch] `emby_token` fehlt in `key_fields` (system_api.py Z.93) → maskierter Wert überschreibt echtes Token
`handle_api_settings` lehnt maskierte Werte nur für Felder in `key_fields = ["tmdb_api_key", "tvdb_api_key", "telegram_token", ...]` ab (Z.93–104). Der neue Emby-Token muss dort **zwingend** ergänzt werden, sonst gilt: Frontend lädt Einstellungen mit maskiertem Token (`****abcd`), User speichert irgendein anderes Feld → der maskierte String wird als echter Token gespeichert und der echte Token ist **zerstört**. Das ist kein hypothetisches Leak, sondern ein garantierter Selbst-Korruptionspfad, den die Bestandslogik (Z.101) für TMDB/TVDB bereits abfängt — für Emby aber noch nicht existiert. **Pflicht: `emby_token` in `key_fields` + eigene `env_updates["EMBY_API_KEY"]`-Behandlung analog Z.107–118.**

### 2.2 [kritisch] `ensure_env_example()` dokumentiert `EMBY_API_KEY` nicht (persistence.py Z.467)
`keys_to_ensure = ["TMDB_API_KEY", "TVDB_API_KEY"]` — ohne `EMBY_API_KEY` entsteht keine `.env.example`-Zeile, der Token-Typ wird nicht dokumentiert, und die Compliance-Zusage „Token nur in `.env`" ist im Beispiel nicht sichtbar. Zusätzlich: **Backup-Exklusion prüfen** — `save_env_keys` schreibt via `.tmp` + `os.replace` (Z.430–438), erzeugt also **kein** `.env.bak` (gut, kein Token-Backup). Aber es wird **kein `os.chmod(0o600)`** auf `.env` gesetzt — die Datei erbt die umask. Auf einem Docker-Ein-Nutzer-Container marginal, aber die FP1-Zusage „Token nur `.env` + mask_credential" sollte um eine explizite `0o600`-Absicherung ergänzt werden. [wichtig]

### 2.3 [wichtig] `connector_hint` als menschenlesbares Feld (collections.py Z.227) — darf niemals URL mit Token tragen
`connector_hint` wird in `list_collections()`/`GET /api/collections` **unmaskiert** an den Browser zurückgegeben (Z.299–302, Z.227). Es ist per Schema ein Freitext. Wenn E2 dort die Verbindungs-URL ablegt, landet die URL (inkl. Port/Host) im Browser — Host/IP ist vertretbar, aber **ein `?api_key=` oder ein versehentlich eingebautes Token wäre ein Leak**. **Empfehlung:** `connector_hint` strikt als *Label* definieren (z. B. `"Emby 4.8 · 192.168.1.10"` — Servername+Version aus `GET /System/Info`), **nie** die vollständige URL, und eine Validierung ergänzen, die Token-Muster (`api_key=`, 32+-Hex nach `?`) ablehnt. Aktuell wird `connector_hint` nur control-char-gestrippt (Z.227) — unzureichend, sobald der Connector es befüllt.

### 2.4 [wichtig] Token-Formatvalidierung vor `.env`-Schreiben — `.env`-Injection über Quote/Newline
`save_env_keys` schreibt `f'{k}="{val}"\n'` (Z.416). Enthält der Token ein `"` oder `\n`, injiziert er in die `.env`-Datei (weitere Zeilen, kaputtes Parsing beim `load_env_keys` Z.375–387). Emby-API-Keys sind üblicherweise alphanumerisch, aber **Pflicht:** Token vor dem Speichern auf erlaubte Zeichen validieren (keine Leerzeichen, Quotes, `=`-freie Führung, keine Newlines) — sonst ist `.env` korrumpierbar.

### 2.5 [kosmetisch→wichtig] Stacktraces/`requests`-URLs in Fehlertexten
Da Token als **Header** (`X-Emby-Token`) übertragen wird und nie als Query, taucht es in keiner URL auf (gute FP1-Entscheidung). Aber Exception-Objekte von `http.client` können den Host, nicht den Header, loggen — unkritisch. **Pflicht bleibt:** alle `log_message`-Stellen im Connector auf Header-Reflektion prüfen; Token-Wert niemals in `log_message`/`jsonify({"error": ...})`. Der Bestandscode nutzt breit `str(exc)` in Fehlerantworten (z. B. system_api Z.1093, Z.1109) — wenn ein Connector-Fehler den Token im Exception-Text trüge (passiert bei Header nicht, aber bei Pseudo-Query `?api_key` schon), würde er über `jsonify` an den Client gehen. Daher: kein `api_key`-Fallback zulassen (Leitplanke schon gesetzt), und Connector-Exceptions vor Weitergabe sanitisieren.

---

## 3. Redirect-/Retry-Politik

### 3.1 [kritisch] Kein POST-Blind-Retry — doppelte BoxSet-Anlage
`POST /emby/Collections?Name=...` ist **nicht idempotent**. Ein Timeout nach dem Senden („war das POST angekommen?") darf **nicht** blind wiederholt werden, sonst entstehen zwei gleichnamige BoxSets. **Pflicht:** Vor (Re-)Anlegen erst `GET` nach bestehendem BoxSet mit gleichem Namen (oder via gespeichertem `emby_id`) abfragen; nur wenn nicht vorhanden, POST. Und: automatische Redirects (301/302/307/308) **nie** mit Token weiterverfolgen — weder Header noch Host. `http.client` folgt Redirects nicht automatisch (gut), aber jeder manuelle Redirect-Follow muss Token **und** neue Ziel-IP erneut prüfen.

### 3.2 [wichtig] Statusklassen im Pending-Store: transient vs. permanent
- **401/403** = Token ungültig / fehlende Admin-Rechte → **permanent**, nicht retryen, `sync_state = "conflict"` + klare Meldung.
- **404** = Item/Collection in Emby nicht (mehr) vorhanden → `emby_id` verwerfen, per Pfad/ProviderIds **neu auflösen**, nicht blind als Fehler terminieren.
- **5xx / Timeout / Netzwerkfehler** = **transient** → in `emby_pending.json` als `pending` belassen, best-effort nach Transfer + manuell abarbeiten.
- **Zeitlimits:** Connect-Timeout kurz (~3–5 s), Read-Timeout moderat (~10 s), damit ein hängendes Emby den Worker-Thread nicht blockiert (der Transfer-Thread in processor.py läuft ohnehin schon in einem `try/except` um die Collections-Hooks herum, Z.355–356 — gut, dass ein Connector-Fehler den Transfer nicht killt).

---

## 4. `data/emby_pending.json` — Parallelzugriff, Korruption, Wachstum

### 4.1 [wichtig] Lock-Reichweite: `threading.RLock` schützt **nur einen Prozess**
`read_json_file`/`write_json_file` (persistence.py Z.246–309) synchronisieren über einen übergebenen `threading.Lock`/`RLock`. Wenn der Emby-Sync aus dem **Worker-Prozess** und der **API-Request** (Flask) parallel auf `emby_pending.json` schreiben, schützt ein Prozess-lokaler Lock nicht. **Offener Informationsbedarf (nicht geraten):** Laufen Worker und API im selben Prozess (Threads) oder als getrennte Prozesse? Die `collections.py` nutzt bereits ein `threading.RLock` (`_collections_lock`, Z.40) — konsistent mit In-Prozess-Threads. Solange das Modell einprozessig ist, reicht ein **eigener** Lock für den Pending-Store; andernfalls Datei-Lock nötig. **Empfehlung:** Pending-Store auf `update_json_file` (echtes RMW unter Lock, Z.311–363) aufsetzen, eigener Lock, und **Lock-Reihenfolge** dokumentieren (nie `_collections_lock` und Pending-Lock verschachtelt in unterschiedlicher Reihenfolge → Deadlock).

### 4.2 [wichtig] Unbegrenztes Wachstum + Dedup
Der Store muss (a) **deduplizieren** (ein Eintrag pro `collection_id` bzw. pro `(collection_id, operation)`), (b) eine **Max-Eintrags-Obergrenze** + **TTL** für Alt-Einträge haben, sonst wächst die Datei bei dauerhaft offline-Emby unbegrenzt. Die `.bak`-Datei des Atomschreibers verdoppelt den Platten-Fußabdruck — `.bak`-Retention begrenzen (bereits als advocatus-Punkt in #112 genannt).

### 4.3 [wichtig] Reihenfolge & `emby_id`-Staleness
`remove_item` nach `delete_collection`: Wenn ein Delete lokal sofort erfolgt, Emby aber offline ist, muss die Pending-Reihenfolge garantieren, dass ein späterer Sync **nicht** das gelöschte Item wieder anlegt (Kollision lokal↔pending). **Empfehlung:** Pro Collection ein **last-write-wins**-Eintrag (keine Append-Queue) + `emby_id` nie als Wahrheit, sondern **immer** per Pfad/ProviderIds re-auflösen (Emby-DB-Reindex ändert IDs). Der `emby_id`-Cache (collections.py Z.225) muss bei 404 invalidierbar sein (§3.2).

---

## 5. DELETE-Invariante (`GET` + `Type == "BoxSet"`)

### 5.1 [wichtig] TOCTOU-Restrisiko akzeptabel — aber mit zwei Auflagen
Die `GET`+`Type=="BoxSet"`-Prüfung vor `DELETE /emby/Items/{id}` (marktrecherche §2.7) schließt das **Haupt**risiko (stale `emby_id` → Movie/Series löschen) praktisch aus: Ein vertauschtes `emby_id` liefert beim GET `Type="Movie"`/`"Series"` → DELETE wird verweigert. Das verbleibende TOCTOU-Fenster (zwischen GET und DELETE ein DB-Reindex, der die ID neu vergibt) ist Millisekunden groß und erfordert einen gleichzeitigen Reindex — **akzeptabel als Restrisiko, aber:** (a) DELETE nur gegen die **gerade per GET verifizierte** ID, nicht gegen eine ältere Cache-Kopie; (b) im Lösch-Dialog die Konsequenz klar anzeigen.

### 5.2 [wichtig] Lösch-Kaskade bei offline-Emby — Empfehlung: lokal sofort, Emby als pending delete
Zwei Modelle: (a) lokales Löschen blockieren, bis Emby bestätigt — schlecht, da ein offline-Emby dann lokale Verwaltung blockiert (widerspricht dem Offline-Netz von V3); (b) **lokal sofort löschen + Pending-Delete-Eintrag**, bei späterer Abarbeitung: `DELETE` idempotent behandeln (Emby `404` = bereits weg → Erfolg), und **vor** dem DELETE erneut `GET`+`Type=="BoxSet"` prüfen (falls Emby das BoxSet per Reindex neu angelegt hat). **Empfehlung klar: (b).** Das ist der Punkt, an dem die Pending-Reihenfolge (§4.3) greifen muss.

---

## 6. Artwork (Cover 2:3 / Backdrop 16:9)

### 6.1 [wichtig] Upload-Pfad ohne Re-Encode umgeht den 36-MP-Cap
`decode_and_validate_uploaded_image` (mw_metadata.py Z.1382) prüft nur **15 MB + Magic-Bytes**, **keine** Pixel-Dimensionen. Der 36-MP-Cap existiert nur in `_validate_image_bytes_for_reencode` (Z.4561–4577) und in `ffmpeg -max_pixels 36000000` (media.py Z.954). **Pflicht:** Der **Emby-Push-Pfad** muss jedes Bild durch `_validate_image_bytes_for_reencode` **und** `reencode_artwork_to_jpeg` schleusen — nie das rohe Upload-Byte-Array direkt als Base64 an Emby schicken. Das schließt gleichzeitig die Decompression-Bomb (Pixel-Cap) **und** EXIF/Privacy (ffmpeg `-map_metadata -1`, media.py Z.955) ab. Reines Metadaten-Strippen macht EXIF irrelevant — nur wenn immer re-encodiert wird.

### 6.2 [wichtig] Base64-Push-Body-Limit gegen Emby/Kestrel
15 MB Bild → ~20 MB Base64-String als **roher Request-Body** (kein JSON, kein data-URI, marktrecherche §2.8). Kestrel-Default ~30 MB ist grenzwertig; Emby kann den Body-Limit niedriger setzen. **Offener Informationsbedarf:** Embys tatsächliches Request-Limit verifizieren (Live-NAS-Test). Falls es klemmt: Max-Upload für den Push senken oder das Bild vor dem Push aggressiver komprimieren (`-q:v`). Nicht raten — testen.

### 6.3 [wichtig] Dauerhafte lokale Persistenz `data/collections/artwork/<uuid>_cover.jpg` — Confinement nachbauen
Die neue permanente Ablage (FP1, statt flüchtigem `/tmp`-Staging Z.4401–4485) muss das bestehende Muster aus `collections.py` (`UUID_V4_RE` Z.27 + `realpath`/`commonpath` Z.100–116 + `0o700` Z.85–89) **exakt** kopieren. Das Staging-Registry (`_STAGED_ARTWORK_REGISTRY`) ist flüchtig mit 15-min-TTL — die permanente Ablage braucht eigene Validierung des `<uuid>_cover.jpg`-Dateinamens gegen `UUID_V4_RE`, damit kein `../`-Traversal über manipulierte `cover_artwork_id` (collections.py Z.228) entsteht. Das Profil-Feld `cover_artwork_id` wird aktuell nur `_normalize_optional_str`-bereinigt (Z.228) — **nicht** UUID-validiert. [wichtig]

### 6.4 [kosmetisch] Seitenverhältnis wird nicht erzwungen
`_meets_min_artwork_dimensions` prüft nur Mindestgröße (Z.4554–4558), kein 2:3/16:9. Da Emby selbst skaliert/zentriert (marktrecherche §3.1), ist das vertretbar — aber der Frontend-Hinweis sollte das ehrlich kommunizieren („wird ggf. zugeschnitten"), sonst UX-Diskrepanz.

---

## 7. NFO-Race (`BaseNfoSaver` ↔ Medienwerkzeug)

### 7.1 [wichtig] NAS-Befund (`<set>` bleibt unverändert) entkräftet das Hauptrisiko — Restrisiko bleibt concurrent write
Der verifizierte Befund, dass Emby `<set>`-Blöcke unverändert lässt, ist die Basis der Besitzregel (Ansatz A). **Verbleibendes Restrisiko:** Emby schreibt trotzdem `dateadded`/`fileinfo` zurück. Schreiben Medienwerkzeug **und** Emby gleichzeitig (MW-Patch `<set>` im selben Moment wie Embys NFO-Rückschreiben), gewinnt der letzte Schreiber und verliert die Änderung des anderen. Der MW-Patch via `patch_nfo_fields` liest vorher neu (`extract_nfo_collections` vor Patch, collections.py Z.438/Z.514) — gut — aber echtes cross-container File-Locking über einen Netzwerk-Mount (`/media`) ist nicht sauber möglich. **Bewertung:** Akzeptabel, **wenn** (a) MW `<set>` nur auf MW-getriggerte Events schreibt (Transfer, NFO-Agent) und nicht zeitgleich mit einem Emby-Vollscan, und (b) MW beim Patchen **nur** `<set>` anfasst, nie Emby-eigene Felder (das `generate_*_nfo`-Regenerieren ganzer NFOs darf in E2 **nicht** auf bereits-Emby-beschriebene Bestands-NFOs losgelassen werden — dann würden Embys Felder überschrieben, nicht umgekehrt). Die Besitzregel „MW = Source of Truth für `<set>`, Emby = Source of Truth für eigene Felder" muss im Connector **und** im NFO-Agent durchgehalten werden. [wichtig]

---

## 8. CSRF / PATCH / Rate-Limiting / Cache-Buster

### 8.1 [wichtig] PATCH ist CSRF-frei — hartes Designverbot für alle neuen Emby-Routen
`auth_middleware.py` Z.66 prüft CSRF **nur** für `POST/PUT/DELETE`; `app.js` Z.35 setzt das Token **nur** für dieselben Methoden. Jede neue `/api/collections/emby/*`-Route, die als `PATCH` (oder `OPTIONS`-Bypass) angelegt wird, läuft **ohne CSRF-Schutz**. Leitplanke „niemals PATCH" ist gesetzt — dies ist der verifizierte Code-Anker dafür, dass es kein optionales Stilmittel, sondern eine Sicherheitsgrenze ist. Die Emby-Routen (Verbindungstest, Sync-Trigger, Push-Trigger, Delete-Trigger) sind **alle** state-changing und müssen `POST`/`DELETE` sein.

### 8.2 [wichtig] Rate-Limiting fehlt komplett
Die Collections-Routen (system_api.py Z.1080–1172) haben **kein** Rate-Limiting. Der Verbindungstest ist der SSRF-Trigger (§1.7) — ohne Limiting ist er ein ungebremster interner Scanner. **Empfehlung:** mindestens für die Emby-Endpunkte ein simples In-Memory-Sliding-Window-Limiting (z. B. max. 5 Verbindungstests/min). Für Ein-Nutzer moderat, aber bei LAN-Erreichbarkeit (§8.3) relevant.

### 8.3 [kritisch] Das gesamte Sicherheitsmodell hängt am gesetzten Passwort — ohne Passwort ist CSRF **und** Auth aus
`auth_middleware.py` Z.77–79: **„No password set: Allowlist routes bypass everything completely"**. Wenn Alex die App ohne Passwort betreibt (möglich, `password_hash` default `""`, persistence Z.209), gibt es **weder** Auth **noch** CSRF — dann kann jeder im LAN/Tailscale die Emby-Endpunkte (inkl. Verbindungstest-SSRF und Sync-Trigger) ansteuern. Die FP1-Zusicherung „strikt LAN/Tailscale-only" begrenzt das auf das vertrauenswürdige Netz, aber **jeder LAN-Teilnehmer** hätte dann de-facto Emby-Admin-Zugriff über das Medienwerkzeug. **FP2-Entscheidung nötig:** Sollen die Emby-Endpunkte auch ohne Passwort erreichbar sein? Empfehlung: nein — Emby-Konfiguration erzwingt Passwortsetzung, oder die Endpunkte liefern 401 solange `password_hash` leer ist.

### 8.4 [kosmetisch] Cache-Buster-Pflicht
`app.js?v=145` (index.html Z. 2260) und `nfo_editor.js?v=145` (app.js Z.23) — jede E2-Änderung an JS/CSS muss den Buster hochziehen, sonst stale Frontend gegen neues Backend. Mechanisch, aber im Diff-Budget einplanen.

---

## 9. Testlücken — was geprüft werden MUSS, damit die Zusicherung nicht nur behauptet ist

Ohne diese (mocked `http.client`/`socket`/`ssl`) Tests ist „IP-Whitelist/Pinning" **behauptet, nicht belegt**. Pflicht-Akzeptanztests:

1. **IPv4-Whitelist:** `192.168.x`, `10.x`, `172.16-31.x`, `127.x`, `100.64.x` → erlaubt; `8.8.8.8`, `1.1.1.1` → abgelehnt.
2. **IPv6-Edge:** `http://[::1]/` (erlaubt), `http://[fe80::1%25eth0]/` (Zone → abgelehnt), `http://[::ffff:127.0.0.1]/` und `http://[::ffff:8.8.8.8]/` (korrekt klassifiziert: mapped-loopback erlaubt, mapped-public abgelehnt).
3. **Exotische Notationen:** `http://2130706433/`, `http://0177.0.0.1/`, `http://0.0.0.0/` → abgelehnt bzw. korrekt normalisiert.
4. **Userinfo:** `http://user:pass@192.168.1.10/` → abgelehnt.
5. **Rebinding/TOCTOU:** Mock-`getaddrinfo`, das beim 2. Aufruf eine andere (öffentliche) IP liefert → der Client verbindet trotzdem nur zur geprüften privaten IP (Socket-Pinning belegt, nicht der Hostname neu aufgelöst).
6. **Mixed-DNS:** Hostname löst privat+öffentlich auf → nur private IP genutzt, öffentliche verworfen.
7. **Redirect:** 302 auf `http://169.254.169.254/` oder öffentliche IP → nicht gefolgt (bzw. Token nicht mitgenommen).
8. **DELETE-Invariante:** `GET` liefert `Type="Movie"` → `DELETE` wird verweigert (kein Emby-Call).
9. **POST-Blind-Retry:** Timeout nach POST → kein zweites POST ohne vorheriges GET.
10. **Token-Sanitizing:** Fehlerantwort enthält nie den Token-Wert.

**Live-NAS-Abnahme bleibt menschlicher Engpass** (§5.4 der Synthese) — diese Tests sind der maschinenprüfbare Ersatz, der verhindert, dass die Abnahme das Einzige ist, was die Sicherheit überhaupt je prüft.

---

## 10. E1/E2-Diff-Budget & Abbruchkriterien

- **≤80 KB je Etappe** ist realistisch, **aber** `collections.py` ist bereits 732 Zeilen (~25–30 KB). E2 addiert: Emby-Connector (inkl. Pinning/IP-Whitelist, das allein ist substanziell), Pending-Store, Artwork-Persistenz, Emby-API-Routen, Status-Badges, Import-Dialog. Das kann die 80 KB reißen.
- **Abbruchkriterien-Empfehlung je Etappe:** (1) Diff > 80 KB → Etappe teilen (z. B. E2a „Connector+Pending ohne Artwork", E2b „Artwork+Import"); (2) SSRF-Tests (§9) nicht grün → **Stopp**, nicht als „später" nachschieben; (3) E1 nicht mehr rein additiv zu #112 (bricht Bestands-UI) → Stopp. E1 als „rein additiv/kompatibel" ist mit den bereits vorhandenen #112-Ankern (`collections-new-dialog` Z.2220, `collections-manage-dialog` Z.2244, Badges style.css Z.5756) plausibel machbar.

---

## 11. Positionierung Q2b (Lösch-Checkbox) und Q3 (Cover-Import)

### Q2b — Lösch-Dialog: **Default „nur lokal entkoppeln", Emby-Löschen als expliziter Opt-in**
**Empfehlung:** Checkbox **standardmäßig NICHT** angehakt. Begründung: V3 verspricht ein Offline-Netz — ein lokales Löschen darf nicht an Emby hängen (§5.2). Emby-Löschen ist zwar (BoxSet-Delete nur Container) risikoarm, aber der Opt-in erzwingt die bewusste Entscheidung **und** erlaubt, den `GET`+`Type=="BoxSet"`-Check als sichtbaren Schritt zu fahren. Bei angehakter Box: Verifikation ausführen, bei Nicht-BoxSet hart verweigern (409 + Meldung), bei offline-Emby in Pending-Delete übergehen. Trade-off: Ein vorangehaktes „auch in Emby löschen" wäre bequemer, aber riskanter (versehentliches Fremd-Löschen im Worst Case). Reversibel ist nur der lokale Teil; der Emby-Teil ist ein externer Seiteneffekt → Opt-in.

### Q3 — Cover-Import (Emby→lokal) + ffmpeg-Re-Encode: **Ja, mit Pipeline-Zwang**
**Empfehlung:** Import des vorhandenen Emby-Covers beim Bestands-Import ist sinnvoll und risikoarm, **wenn** jeder heruntergeladene Bildstream (a) über die gepinnte, whitelist-geprüfte Emby-URL läuft (derselbe SSRF-Schutz wie der Verbindungstest), (b) durch `_validate_image_bytes_for_reencode` (Magic+36 MP) **und** `reencode_artwork_to_jpeg` (EXIF-Strip, Pixel-Cap) geschleust wird, bevor er lokal persistiert wird. **Nie** rohe Emby-Bytes speichern. So ist auch der Download keine eigene SSRF-Fläche (Basis-URL bereits whitelisted) und Privacy (EXIF) unkritisch. Das deckt sich mit marktrecherche §2.3 Punkt 3.

---

## 12. Offener Informationsbedarf (FP2 — nur Alex entscheidet / klärt)

1. **`169.254/16` in der Whitelist:** streichen oder begründeten Bedarf nennen? (Empfehlung: streichen.)
2. **HTTPS-zu-self-signed-Emby:** Plain-HTTP im LAN als Primärpfad + „Selbstsigniert akzeptieren" nur für private IPs — oder strikte Zertifikat-Validierung (dann HTTPS zu self-signed unbenutzbar)?
3. **Passwort-Pflicht für Emby-Endpunkte:** ohne gesetztes Passwort sind Auth+CSRF komplett aus (auth_middleware Z.77–79) — Emby-Routen trotzdem offen lassen oder Passwort erzwingen?
4. **Port-Whitelist** {8096, 8920} für den Verbindungstest (gegen Port-Scan) — ja/nein?
5. **Lösch-Kaskade** bei offline-Emby: lokales Sofort-Löschen + Pending-Delete (meine Empfehlung) vs. blockierendes Warten — bestätigen?
6. **Prozessmodell** (In-Prozess-Threads vs. getrennte Prozesse) — bestimmt, ob `threading.RLock` für `emby_pending.json` reicht oder Datei-Lock nötig (§4.1). Muss aus dem Codebestand verifiziert werden, nicht geraten.
7. **Embys Request-Body-Limit** für den Base64-Push (Live-NAS-Test) — bestimmt das effektive Cover-Maximum.
8. **`connector_hint`-Semantik** (Label vs. URL) — Empfehlung: Label, nie URL (§2.3).

### Zusammenfassung der Schweregrade (Anzahl)
- **`[kritisch]` 5:** IPv4-mapped-IPv6-Parsing (1.2) · DNS-TOCTOU/Pinning-Kern (1.6) · `emby_token` fehlt in `key_fields` → Selbst-Korruption (2.1) · `EMBY_API_KEY` fehlt in `.env.example` (2.2) · POST-Blind-Retry/doppelte BoxSet-Anlage (3.1) · Passwort-weg → Auth+CSRF weg (8.3).
- **`[wichtig]` ~18:** 169.254-Whitelist (1.1) · IPv6-Zone (1.3) · Dezimal/Oktal/0.0.0.0 (1.4) · userinfo (1.5) · Port-Scan (1.7) · HTTPS/self-signed (1.8) · `.env`-0o600 (2.2) · connector_hint (2.3) · Token-Format/`.env`-Injection (2.4) · Statusklassen transient/permanent (3.2) · Lock-Reichweite (4.1) · Pending-Wachstum/Dedup (4.2) · Reihenfolge/Staleness (4.3) · DELETE-TOCTOU-Auflagen (5.1) · Lösch-Kaskade (5.2) · Upload ohne Re-Encode umgeht Pixel-Cap (6.1) · Base64-Body-Limit (6.2) · Artwork-Confinement (6.3) · NFO-concurrent-write (7.1) · PATCH-Verbot (8.1) · Rate-Limiting fehlt (8.2).
- **`[kosmetisch]` 2:** Seitenverhältnis (6.4) · Cache-Buster (8.4).

**Gesamtposition:** Architektur V3 mit den FP1-Leitplanken ist tragfähig und die richtige Wahl. Die Leitplanken sind aber **kein fertiger Sicherheitsnachweis** — sie beschreiben das Ziel. Sechs Stellen müssen im E2-Code exakt umgesetzt **und** per mocked Tests belegt werden (§9), bevor E2 als sicher freigegeben werden darf. Die drei `[kritisch]`-Punkte im **Bestandscode** (key_fields, .env.example, Passwort-Modell) sind unabhängig vom Connector-Design und können schon in E1/E2-Vorbereitung behoben werden.
