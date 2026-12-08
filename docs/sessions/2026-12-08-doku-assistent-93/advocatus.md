# Advocatus Diaboli — Session `2026-12-08-doku-assistent-93` (Modus: Briefing)

> Ungekürzter Rohoutput des Subagenten `advocatus` (`ses_dab9c8ae8ffeda0vRNOlheN12o`), konsultiert am 2026-12-08 im Kreativteam-Briefing-Lauf (Basis-Commit `061c2a8`).

---

# Advocatus-Report — Kreativteam-Session „2026-12-08-doku-assistent-93" (Modus briefing)

Rolle: Gegenposition / Sicherheits-, Robustheits- und Regressionsprüfung.
Stichproben-Basis (gezielt nachgelesen, kein Repo-Crawling): `gui/mw_metadata.py` (Zeilen 1–75, 190–264, 1655–1714, 2035–2060, 3278–3492), `gui/api/search_api.py` (400–519), `Dockerfile` (komplett), `gui/static/js/film_wizard.js` (grep), `gui/static/js/preview_render.js` (1–135). Alle übrigen Aussagen stützen sich auf das übergebene Faktenpaket und sind entsprechend als „laut Faktenpaket, nicht nachgelesen" markiert.

---

## 1) Risikoliste nach Schwere

### [kritisch] K1 — SSRF über Redirects: `SmartRedirectHandler` ist kein SSRF-Schutz

**Befund (verifiziert):** `SmartRedirectHandler` (mw_metadata.py:3281–3288) erbt von `urllib.request.HTTPRedirectHandler` und überschreibt **ausschließlich** `http_error_308`. Alle übrigen Redirect-Codes (301/302/303/307) werden von der Parent-Klasse `HTTPRedirectHandler` behandelt, deren `redirect_request` **keinerlei Host- oder IP-Validierung** durchführt — sie folgt einem `Location`-Header blind, solange das Ziel-Schema `http`/`https` ist.

Der einzige existierende Schutz ist die Domain-Whitelist `_is_supported_mediathek_url` (search_api.py:430–437) bzw. `MEDIATHEK_URL_DOMAINS` (search_api.py:408–427). Diese prüft **nur den Hostnamen der Eingangs-URL** — nicht das Redirect-Ziel, nicht die DNS-Auflösung, nicht die tatsächlich verbundene IP. Drei konkrete Lücken:

1. **Redirect-Kette:** `https://ardmediathek.de/<irgendwas>` → 302 → `http://169.254.169.254/latest/meta-data/` wird gefolgt (Cloud-Metadata-Exfiltration).
2. **DNS-Rebinding:** Ein Angreifer kontrolliert die DNS-Zone einer der 18 Domains (Subdomain-Takeover oder kompromittierter DNS) → der Whitelist-Hostname löst auf `127.0.0.1`/`10.x`/`192.168.x` auf → urllib verbindet sich zur internen IP, die Whitelist merkt nichts, weil sie nur den Namen prüft.
3. **`resolve_mediathek_url_topic` selbst ist ungeschützt** (mw_metadata.py:3290–3362): keine Whitelist, kein Scheme-Härtung, folgt jeder http/https-URL. Der Schutz liegt zu 100 % beim Aufrufer. Das ist eine **latente Bombe**, weil jeder künftige Aufruf-Pfad, der die Funktion mit halb-validiertem Input füttert, sofort SSRF ist. Das Faktenpaket belegt, dass genau dieser Fehler in Tests bereits passiert: `tests/test_mediathek_url_resolution.py:61/:88` füttern `example.com`-URLs **direkt** hinein — der Whitelist-Schutz wird umgangen.

**Konsequenz für das Vorhaben:** Jeder neue Abruf von Mediathek-HTML, og:image/thumbnailUrl-Bildern oder Senderseiten über diesen Pfad erweitert die SSRF-Angriffsfläche. Das gilt verschärft für den geplanten **Schritt-3-Artwork-Fallback mit „serverseitig geprüftem Mediathek-Vorschaubild"**, weil dort neue, vom Nutzer nicht unmittelbar sichtbare URL-Abrufe entstehen.

### [kritisch] K2 — Kein Download-Größenlimit bei HTML/JSON/Bild-Abruf

**Befund (verifiziert):** `_open_with_retry` (mw_metadata.py:200–203) führt `response.read()` **ohne jedes Limit** aus; `fetch_html_with_retry` (232–242) und `fetch_json_with_retry` (218–229) bauen darauf auf. `_download_with_retry` (9–71, Bild-/Datei-Downloads) ebenso `r.read()` ohne Limit (21). Ein einziger Riesen-Payload (kaputtes JSON-LD mit einem 500-MB-Array, eine 2-GB-`og:image`-Antwort, ein Endlos-Stream) lädt den kompletten Speicher des Docker-Containers voll → OOM-Kill des Prozesses = DoS. Das ist beim geplanten Auswerten von fremdem HTML/JSON-LD (`@graph`, verschachtelte Arrays, Riesen-Payloads) unmittelbar relevant.

### [kritisch] K3 — Bild-URL-Nutzung: keine Client-URL-Durchreichung ohne serverseitige Re-Validierung

**Befund (Faktenpaket, nicht nachgelesen):** `validate_tmdb_image_url` (mw_metadata.py:1318–1341) akzeptiert **nur `image.tmdb.org`**. Mediathek-Vorschaubilder (`thumbnailUrl`, `og:image`) stammen aber von Dritt-CDNs (z. B. `api.ardmediathek.de`, `bilder.ardmediathek.de`, ZDF/Arte-Bildserver). Jeder Versuch, diese URLs über den bestehenden TMDb-Validator laufen zu lassen, schlägt fehl oder erzwingt eine Aufweitung der Whitelist — genau das ist zu vermeiden. Die **einzige sichere Architektur** ist: Backend lädt das Bild (mit K2-Schranken + Magic-Byte-Prüfung wie `decode_and_validate_uploaded_image`, mw_metadata.py:1344–1376), validiert, und liefert es als **data-URL oder lokalen Pfad** zurück. Keine neue Client-URL-Whitelist, keine URL-Durchreichung an den Browser. (Details in Abschnitt 2.)

### [wichtig] W1 — `projectName` als Pfadkomponente → Path-Traversal bei ffmpeg-Standbildern

**Befund (Faktenpaket):** `get_media_info` (media.py:283–312) ignoriert `format.tags`; die geplanten ffmpeg-Standbilder lesen Videos „aus Projektordner", wobei `projectName` aus dem Inbox-Ordnernamen stammt (scan-project ~310–329). Solange der Pfad über `os.path.join`/unvalidierten `projectName` gebaut wird, ist bei manipuliertem Ordnernamen (`../`, absolute Pfade, `..`-Segmente) ein Path-Traversal denkbar. `projectName` stammt zwar normalerweise aus `scandir`, aber jede Verkettung mit Dateisystem-Pfaden **muss** normalisiert (`os.path.realpath`/`os.path.abspath` + Präfix-Prüfung auf den erlaubten Projektordner) und auf den Inbox-Root beschränkt werden. **Nie** `projectName` direkt in ein ffmpeg-`-i`-Argument oder `tempfile`-Pfad interpolieren.

### [wichtig] W2 — ffmpeg-Standbilder: Timeout, Prozess-Leichen, Degenerate-Fälle

**Befund (Faktenpaket):** Kein dokumentiertes Timeout je ffmpeg-Aufruf; `get_media_info` nutzt für ffprobe `timeout=15`. Für die Standbilder fehlt eine explizite Spec zu:
- **duration < 5 s / duration fehlt** (kaputte Datei, ffprobe liefert keine `format.duration`): 15/35/55/75 % von 0/None → Division durch Null / leeres Frame-Set.
- **0-Byte-/Extrem-Kurz-/Audio-only-Dateien:** ffmpeg liefert keine Video-Frames → leeres Ergebnis muss als „kein Standbild" statt als Fehler enden.
- **Sehr große Dateien:** Input-Seeking (`-ss` **vor** `-i`) ist schnell (Keyframe-Sprung), aber ungenau; die 15/35/55/75-%-Punkte können um Sekunden daneben liegen. Für Vorschaubilder akzeptabel, muss aber dokumentiert werden; Genauigkeit wäre nur mit `-ss` nach `-i` (langsamer, exakt) erreichbar.
- **Prozess-Leichen:** `subprocess.run` mit Timeout killt den Prozess nicht zwingend sauber (Kindprozesse von ffmpeg können hängen bleiben). `proc.wait(timeout=…)` + `proc.kill()` + `proc.communicate()` ist Pflicht.
- **Parallelität:** Mehrere Queue-Items gleichzeitig → mehrere parallele ffmpeg-Prozesse auf dem NAS (schwache CPU) = Performance-/Ressourcenrisiko. Semaphor/Begrenzung nötig.
- **ffmpeg im Image: verifiziert vorhanden** (Dockerfile:5 `ffmpeg`, Debian-Build in `python:3.12-slim`, ffprobe ist Teil desselben Pakets). Kein Blocker, aber der Debian-Build kann anders als der lokale Mac-Build sein → Standbild-Tests dürfen nicht auf exakte Encoder-/Frame-Ausgabe vertrauen.

### [wichtig] W3 — ID-Vertrag: `eps["1"]`-Annahme bricht bei Einzelsendungen

**Befund (verifiziert):** `fetch_movie_nfo_data(provider="mediathek")` (mw_metadata.py:2040–2057) nimmt **immer `eps["1"]`** (2048–2054). Einzelsendungen haben keine Episodenstruktur → der Guard `"1" in eps` verhindert zwar einen KeyError, aber der Titel fällt still auf den Topic zurück und `plot`/`year` bleiben leer. Für das neue Einzelsendungs-ID-Format muss ein eigener Abrufpfad her, der **nicht** über `fetch_mediathek_episodes` (Serienpfad, mw_metadata.py:3414+, mit `fields:["topic"]`, `exact:True`) läuft. Details in Abschnitt 4.

### [wichtig] W4 — Orphan-Keys `movieOption*` in `data/settings.json` nach Rückbau

**Befund (Faktenpaket):** `save/loadConversionSettings` (app.js:9545–9590) persistiert `movieOption*`-Werte in `data/settings.json`. Ein naiver Rückbau von `#context-movie` hinterlässt **verwaiste Schlüssel**, die bei alten Settings weiter gelesen (und vom Wizard über `syncOptionBackToContext`, film_wizard.js:654/1083–1108/3033/3396–3441, zurückgeschrieben) werden. Muss bewusst migriert/ignoriert werden — siehe Abschnitt 3.

### [wichtig] W5 — 6-Sekunden-Rerender der Smart Inbox löscht DOM-Zustand

**Befund (Faktenpaket):** Smart Inbox re-rendert alle 6 s per `innerHTML`-Neubau. Der geplante Film·Doku·Serie-Umschalter ist **UI-Zustand**, der in den neu gebauten Knoten **nicht** überlebt, wenn er nur im DOM liegt. Der Umschalter-Zustand muss außerhalb des re-renderten Bereichs (Modul-Set, `dataset` auf einem persistenten Element, eigenes State-Objekt) gehalten und beim Re-Render wieder angewandt werden. Gleiches gilt für etwaige „unlock"-Buttons (`.btn-unlock-*`), deren Zustand heute offenbar an `unlockedMovieProjects` hängt.

### [kosmetisch] K1 — `resolve_mediathek_url_topic` Regex ohne `re.DOTALL`

**Befund (verifiziert):** mw_metadata.py:3312 `re.search(r"<title>(.*?)</title>", html, re.IGNORECASE)` ohne `re.DOTALL` — mehrzeilige `<title>`-Tags (bei Senderseiten mit Whitespace-/Template-Ausgabe) werden nicht gematched. Harmlos, aber ein Grund mehr, das neue og:/JSON-LD-Parsing nicht an diese Regex zu koppeln.

### [kosmetisch] K2 — `search_mediathek` wirft Metadaten weg

**Befund (verifiziert):** mw_metadata.py:3365–3409 wirft `title` (im dedup-Branch), `description`, `duration`, `timestamp` weg und dedupliziert nur nach `topic`. Für Untertitel-Erhalt (#47) und NFO-Generierung (Beschreibung, Laufzeit) reicht das nicht — muss um die Rückgabe von `description`/`duration`/`timestamp`/`urlWebsite` erweitert werden. Das ist gewollte Neuerung, aber ein früher Hinweis, dass der bestehende Abruf nicht unverändert übernommen werden kann.

---

## 2) Sicherheitsanforderungen als konkrete, testbare Schranken

Diese Anforderungen sind als **abnahmepflichtige Schranken** (jeweils mit Test abzusichern) gemeint, nicht als Optionen.

### S1 — SSRF-Schranke für ALLE neuen Fremd-Abrufe (Mediathek-HTML, og:image, thumbnailUrl, Bild-Download)

1. **DNS-Auflösung serverseitig prüfen:** Jede Ziel-IP des Ziel-Hosts gegen private/Link-Local/Loopback-Ranges ablehnen: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (inkl. `169.254.169.254` Cloud-Metadata), `0.0.0.0`, `224.0.0.0/4` (Multicast), IPv6 `::1`, `fc00::/7`, `fe80::/10`, `::ffff:`-gemappte private IPv4.
2. **Redirect-Politik hart begrenzen:** Eigener Redirect-Handler, der **jedes** Redirect-Ziel (nicht nur 308) erneut durch Scheme- **und** DNS/IP-Prüfung schickt und auf max. N Redirects begrenzt (Empfehlung 3). Der bestehende `SmartRedirectHandler` (mw_metadata.py:3281) ist dafür **ungeeignet** und muss ersetzt oder mit einem vorgeschalteten Validator versehen werden.
3. **Connection-Host-Pinning gegen TOCTOU-Rebinding:** Nach DNS-Prüfung Verbindung über die **geprüfte IP** aufbauen (nicht erneut per Hostname auflösen lassen) oder zumindest `ssl`-Server-Hostname-Verifikation + IP-Check unmittelbar vor `urlopen`. Reine Vorab-Prüfung des Namens reicht nicht (klassisches DNS-Rebinding-Fenster).
4. **Scheme-Check:** nur `http`/`https`; `file://`, `ftp://`, `gopher://` etc. verwerfen.
5. **Keine Umgehung durch `resolve_mediathek_url_topic`:** Die Funktion selbst muss die Schranke erzwingen (nicht nur der Aufrufer), oder sie wird durch eine gehärtete Variante ersetzt. Der aktuelle Zustand (Schutz nur im Caller) ist der Kernfehler von K1.

### S2 — Größen- und Laufzeit-Limits

- **HTML ≤ 1–2 MB**, **JSON ≤ 5 MB**, **Bild ≤ 15 MB** (konsistent mit `decode_and_validate_uploaded_image`), jeweils **streaming-abgebrochen** (chunkweises Lesen, Abbruch bei Überschreitung — nicht erst nach `r.read()`). Betrifft `_open_with_retry` (mw_metadata.py:200–203) und `_download_with_retry` (mw_metadata.py:19–21).
- **Timeouts:** HTML-Scrape 5 s (wie `resolve_mediathek_url_topic`), JSON-API 10 s (wie `search_mediathek`), Bild-Download 10 s, ffprobe 15 s (bestehend), **ffmpeg-Standbilder eigenes Timeout** (Empfehlung 30 s je Aufruf, plus Gesamt-Budget je Queue-Item).

### S3 — JSON-LD/og:-Auswertung robust

- Nur `json.loads` auf validiertem UTF-8; bei `JSONDecodeError`/kaputtem JSON-LD **leer zurückkehren, nie crashen**.
- `@graph`-Arrays und verschachtelte Arrays abwickeln; `"@type"`-Listen (nicht nur String) abfangen; Unicod-Entitäten normalisieren.
- Riesen-Payloads werden durch S2 bereits abgefangen; zusätzlich Rekursions-/Tiefenbegrenzung beim JSON-LD-Walk (Verweis auf bestehendes `_MAX_BRACKET_DEPTH`-Muster in `similar_titles.py:148` als Vorbild).

### S4 — Bild-Verarbeitung ausschließlich serverseitig, mit Magic-Byte-Prüfung

- **Keine Client-URL-Whitelist, keine URL-Durchreichung** an den Browser. Backend lädt (S1+S2), prüft Magic-Bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`), begrenzt Größe, liefert **data-URL oder lokalen Pfad** (analog `decode_and_validate_uploaded_image`, mw_metadata.py:1344–1376).
- og:image/thumbnailUrl werden **nie** als `<img src="https://…">` direkt aus Fremdquelle gerendert.

### S5 — XML/XSS-Escaping lückenlos

- **Besteht (verifiziert):** `generate_movie_nfo` nutzt `escape_xml` für `title`/`plot`/`year` (mw_metadata.py:1673–1677, 1709–1713). Frontend-Suchtreffer werden per `mkEl(..., {text: …})` → `textContent` gerendert (film_wizard.js:52, 2916); `preview_render.js` escaped alle dynamischen Werte über `escapeHTML` (preview_render.js:1–9, 37–47, 99–106).
- **Neue Pflichtfelder:** `description`/`plot` aus Mediathek-JSON/HTML/og:, `.txt`-Sidecar-Felder, **`format.tags`-Werte (Angreifer kontrolliert MP4-Tags!)** und `projectName`-Komponenten müssen denselben Escaping-Pfad nehmen. Insbesondere `format.tags` (title/artist/comment aus einer fremden MP4-Datei) ist unprivilegierter Fremdinput und **muss** `escape_xml` durchlaufen, wenn er in NFO (`<title>`/`<plot>`) oder in die Vorschau fließt.

### S6 — Temp-/Pfad-Confinement für ffmpeg

- Temp-Dateien nur in `tempfile.mkdtemp` unter dem System-Temp **oder** `MW_DATA_DIR`, **nie** in Inbox, **nie** unter `projectName`.
- `projectName`/Pfad-Komponenten normalisieren und gegen den erlaubten Projekt-Root prüfen (siehe W1). Kein `shell=True` für ffmpeg/ffprobe; Argumente als Liste übergeben.

---

## 3) Rückbau-Regressionsliste `#context-movie` (a/b/c)

Laut Faktenpaket (app.js-Zugriffsstellen, nicht alle nachgelesen):

**(a) Wirklich löschen** (Film-nur-Pfad, den der Wizard nicht mehr braucht):
- `#context-movie`-Panel in `index.html:633–734` samt zugehöriger Leser/Schreiber in app.js.
- `executeMovieWorkflow` (app.js:4844–4849) und die davon abhängigen Film-Workflow-Knoten, sofern der Wizard vollständig ersetzt.
- Reine Legacy-Leser, die nur noch die toten `movie-option-*`/`movie-nas-destination`/`movie-pcloud-destination`-Knoten bedienen (app.js:689/693, 1431/1440, 1905–1946, 2746, 2765, 3013, 3249, 3425–3486, 4471, 4616–4617, 6943, 7781–7782, 7837–7838, 12179–12181).
- `searchMovie`/`selectMovie`-Altpfade, die nur den Legacy-Movie-Kontext füllen (soweit der Wizard `selectMovieInWizard` nutzt).
- `preview-modal`-Movie-Zweig, sofern er auf den Legacy-Kontext liest.

**(b) Zwingend umhängen** (Wizard braucht eigenen Options-Zustand + Settings-Persistenz **ohne** Legacy-Knoten):
- `save/loadConversionSettings` (app.js:9545–9590, 9624–9645): Der Wizard muss einen **eigenen, typsicheren Settings-Schlüssel** erhalten (z. B. `wizardOptions` / `conversionSettings.v2`), der `media_type` (film/doku/serie) enthält. Die `movieOption*`-Keys **nicht** mehr schreiben.
- `film_wizard.js` `syncOptionBackToContext` (654, 1083–1108, 3033, 3396–3441): Rückkanal in die Legacy-Knoten **entfernen**; der Wizard schreibt nur noch in den eigenen Zustand.
- `updateSizeEstimation("movie")`-Aufrufe: auf den neuen Typ-Schlüssel umstellen.
- **Frage (design-frage):** Was passiert mit bestehenden `movieOption*`-Einträgen in `data/settings.json` (Orphan-Keys)? Empfehlung: beim Laden **ignorieren** und nicht migrieren (Reversibilität: alte Werte bleiben unangetastet, kein Datenverlust); eine Einmal-Migration auf den neuen Schlüssel nur, wenn Alex es will. Klärung nötig.

**(c) Doku-Ausweichpfad bis Stufe 2:**
- `/api/search` (`res_type != "movie"` → „Serie aus URL", search_api.py:468–474) ist heute **doku-falsch**; bis der Umschalter live ist, muss `media_type` (Queryparam, kommt vom Frontend) korrekt durchgereicht und die Namens-Suffix-Logik (`„Serie aus URL"` vs. `„Film aus URL"`) um „Doku" erweitert werden.
- `processor.py:2953–2968` (laut Faktenpaket): `provider=="mediathek"` ohne `url_mediathek:`-Präfix → TMDb-404. Der Doku-Ausweichpfad braucht einen Mediathek-Einzelsendungs-Zweig **vor** dem TMDb-Fallback, sonst bricht jede Doku-Verarbeitung bis Stufe 2 auf den falschen Provider.

**Verbleibende hart verdrahtete Film-Annahmen (siehe Abschnitt 6):** `selectedInboxMovieProjects`, `#btn-bulk-queue-movies`, `resolveWizardProjectContext` sind Teil des Umbaus; der Umschalter muss diese vom „nur Film" auf „Film+Doku" erweitern.

---

## 4) ID-Vertrag-Empfehlung

**Empfehlung:** Neues, eindeutig unterscheidbares Präfix `mediathek_item:<…>` **neben** `url_mediathek:<topic>` einführen. Begründung:

- `url_mediathek:` trägt heute die **Topic-Semantik** (Serien-/Sendungsreihen-Kennung), die `fetch_mediathek_episodes` (mw_metadata.py:3414+) und der NFO-Zweig (1661–1690) exklusiv annehmen. Ein Einzelsendungs-Datensatz (konkrete Folge, eigener `title`/`plot`/`duration`/`timestamp`/`urlWebsite`) ist eine **andere Entität** und darf den Serienpfad nicht kontaminieren.
- **Rückwärtskompatibilität:** Bestehende NFOs mit `url_mediathek:`-Werten und topic-only-IDs bleiben unangetastet; `fetch_mediathek_episodes` (Serienpfad) wird **nicht** verändert.
- **Als ID-Inhalt** empfehle ich den **stabilen `urlWebsite`/Sendungs-URL** (eindeutig, rückauflösbar, prüfbar über `_is_supported_mediathek_url`) plus — falls die API keine stabile URL liefert — einen Hash über `(channel, title, timestamp)`. Ein Hash allein ist nicht rückauflösbar und erschwert Debugging/Attribution.

**Weiterreichungspfade, die das neue Format kennen müssen** (teils verifiziert, teils Faktenpaket):
1. `generate_movie_nfo` (mw_metadata.py:1661–1690) — neuer Zweig analog zum `url_mediathek:`-Zweig, **zusätzlich** `<id>`/`<uniqueid>` befüllen und `<lockdata>true</lockdata>` beibehalten. **Hinweis:** Der bestehende Mediathek-Zweig schreibt **kein `<id>`-Element** (verifiziert, nur title/plot/year/mw_provider) — für den ID-Vertrag ist das eine Lücke, die für Einzelsendungen geschlossen werden sollte.
2. `fetch_movie_nfo_data` (mw_metadata.py:2040–2057) — neuer Zweig, der **nicht** `eps["1"]` annimmt, sondern den Einzelsendungs-Datensatz direkt liest.
3. `processor.py:2953–2968` — Provider-Dispatch vor TMDb-Fallback.
4. NFO `<id>`/`<uniqueid>`/`<mw_provider>` — mit `escape_xml`.
5. `/api/search` Rückgabe-`id` (search_api.py:465–475) und `/api/artwork/candidates` (search_api.py:863–899).
6. `apply_movie_artwork_overrides` (data-URL-Pfad) — muss Einzelsendungs-Artwork akzeptieren.

**Laufzeit-Drift / API-Ausfall (mediathekviewweb.de):** Einzelsendungs-Datensatz enthält API-`duration`/`timestamp`, die von der lokalen Datei-Dauer abweichen können. Empfehlung: lokale ffprobe-Dauer (Abschnitt 2, `format.tags`/`format.duration`) als Wahrheitsquelle, API-Werte nur als Fallback; bei API-Ausfall **leere Metadaten statt TMDb-Fehlgriff** (sonst landet eine Doku als Film beim falschen Provider).

---

## 5) Test-Kollisionsliste + Testplan

### Kollisions-Einordnung (keine Regelverletzung)

Die Anpassung folgender Tests ist **kein** Verstoß gegen die Regel „Tests anpassen statt Code-Backdoor" (AGENTS.md). Diese Regel verbietet, dass **Produktivcode** die Testumgebung erkennt und sich anders verhält. Hier ändert sich **die Produktfunktion selbst** (Umschalter Film/Doku/Serie ersetzt das bisherige „nur Film"-Verhalten); die Tests assertieren das **alte** Verhalten und müssen an die **neuen Akzeptanzkriterien** angepasst werden — das ist legitime Testpflege, nicht Test-Fälschung. Entscheidend ist, dass die neuen Asserts **echtes neues Verhalten** prüfen (z. B. „Doku-Zeile hat jetzt einen Umschalter statt keines Unlock-Links") und nicht einfach umgedreht werden, um grün zu werden.

### Müssen angepasst werden (Kollision mit NEUER Funktionalität)

- `tests/frontend/inbox_group.test.js:918/954/995/1028` — **„Dokus must not have unlock link"** steht in direktem Widerspruch zum Umschalter; muss auf „Doku-Zeile zeigt Umschalter, aber keinen Unlock-Link" umformuliert werden. `:1487` prüfen.
- `tests/frontend/film_queue.test.js:291–292/379/806–916/980–981` — `.btn-unlock-*`-Selektoren und die **style.css-Hover-Regel-Regex**; die Regex auf `.btn-unlock-movie-series` bleibt nur gültig, wenn der Umschalter dieselbe Klasse behält oder die Regex auf den neuen Zustand erweitert wird.
- `tests/frontend/inbox_selection.test.js:625/960`, `tests/frontend/inbox_group_seasons.test.js:685`, `tests/frontend/inbox_group_banner.test.js:712` — prüfen, ob sie auf `movie`-nur-Härtung aufsetzen.
- `tests/frontend/series_search_timeout.test.js:648` — nutzt ein `globalThis.unlockedMovieProjects`-Harness. **Konflikt mit `docs/sessions/2026-11-06-film-assistent/e6b-task.md:32` („keine neuen globalThis-Zuweisungen im Produktivcode")**. Der Umschalter-Zustand darf **nicht** als neues `globalThis.*` im Produktivcode landen; das Harness muss auf eine injizierbare/intern exportierte Zustandsquelle umgestellt werden.
- `tests/test_conversion_recommendation_ui.py:22` — assertiert `movie-option-convert` in app.js; kollidiert mit dem Rückbau der `movie-option-*`-Knoten (Abschnitt 3b). Muss auf den neuen Wizard-Options-Schlüssel zeigen.
- `cache_busting.test.js` — prüft `v=141`-Sync; jeder Asset-Hash-Bump (`app.js`/`film_wizard.js`) zieht die Versionsnummer nach → Test muss auf den **neuen** `v=`-Wert synchron angepasst werden.

### Bleiben unverändert

- `tests/test_mediathek_url_resolution.py` — prüft `resolve_mediathek_url_topic` isoliert; bleibt, **aber** die `example.com`-Direkt-Fütterung (`:61/:88`) dokumentiert die Caller-Abhängigkeit (K1). Wenn S1 die Funktion selbst härtet, muss dieser Test um die neuen SSRF-Fälle **erweitert** (nicht gelöscht) werden.
- `tests/test_remove_youtube_e1.py:219–241` — zementiert „fremde Domains → HTTP 200 `[]` ohne resolve-Aufruf"; bleibt gültig und ist die Referenz für das Whitelist-Verhalten.

### Testplan (neue Dateien, `conftest.py`/`tests/fixtures/**` unangetastet)

**Backend (`tests/test_*.py`):**
- `tests/test_mediathek_ssrf_guard.py` — Redirect auf `169.254.169.254`/`127.0.0.1`/private Ranges ablehnen; Redirect-Kette begrenzen; Scheme-Verweigerung; DNS-Rebinding-Fall (Name auflöst auf private IP).
- `tests/test_mediathek_fetch_limits.py` — HTML/JSON/Bild über Größenlimit → Abbruch (S2).
- `tests/test_mediathek_single_item.py` — Einzelsendungs-ID `mediathek_item:*`: `fetch_movie_nfo_data`-Zweig, NFO mit `<id>`/`<uniqueid>`/`escape_xml`, `duration`-Drift (API vs. ffprobe), API-Ausfall → leere Metadaten statt TMDb-Fehlgriff.
- `tests/test_jsonld_og_parse.py` — `@graph`, verschachtelte Arrays, kaputtes JSON, Unicode, Riesen-Payload; leere Rückgabe statt Crash.
- `tests/test_artwork_mediathek_fallback.py` — og:image/thumbnailUrl serverseitig laden, Magic-Bytes, data-URL-Rückgabe; keine Client-URL-Durchreichung.
- `tests/test_ffmpeg_standbilder.py` — duration<5s/fehlt, Audio-only, 0-Byte, Timeout/Prozess-Kill, Temp-Confinement (keine Inbox-Artefakte), Base64-Größenlimit je Frame, `projectName`-Traversal-Abwehr.
- `tests/test_format_tags_nfo.py` — `format.tags`-Werte (title/artist/comment) korrekt `escape_xml`-escaped.

**Frontend (`tests/frontend/*.test.js`):**
- `tests/frontend/wizard_mode_switch.test.js` — Film·Doku·Serie-Umschalter in Smart Inbox + Wizard-Kopf; Zustand übersteht 6-s-Rerender; `media_type`-Queryparam korrekt gesendet.
- `tests/frontend/doku_modal_open.test.js` — Doku öffnet `#modal-film-wizard` im Doku-Modus; Link-Hinweis in Schritt 1 sichtbar.
- `tests/frontend/context_movie_teardown.test.js` — keine `movie-option-*`-Lese/Schreibzugriffe mehr; Wizard-Persistenz auf neuem Schlüssel; `syncOptionBackToContext`-Rückkanal entfernt.

**Touchierte Bestandsdateien:** `tests/frontend/inbox_group.test.js`, `film_queue.test.js`, `inbox_selection.test.js`, `inbox_group_seasons.test.js`, `inbox_group_banner.test.js`, `series_search_timeout.test.js`, `cache_busting.test.js`, `tests/test_conversion_recommendation_ui.py`, `tests/test_mediathek_url_resolution.py` (Erweiterung um SSRF).

---

## 6) Stichproben-pflichtige Themen + Eskalations-Marker

### `sicherheits-frage` (design-offene Sicherheitsgrenze, nicht selbst schließbar)

- **S1-Umfang DNS-Rebinding:** Ob ein vollwertiges Host-Pinning (Verbindung über geprüfte IP + TLS-Server-Name-Verifikation) eingebaut wird oder ob eine „gute genug"-Lösung (IP-Prüfung + Redirect-Limit) reicht, ist eine bewusste Risiko-Entscheidung mit Implementierungsaufwand. **Diese Grenze kann ich nicht selbst festlegen — Alex muss entscheiden**, ob das Projekt für interne Mediathek-Abrufe ein volles SSRF-Härtungs-Budget trägt oder das Risiko (Single-User-Homelab, NAS hinter NAT) akzeptiert.
- **Artwork-Fallback `og:image`/`thumbnailUrl`:** Die Architektur (Backend lädt + validiert + data-URL) ist klar empfohlen; die **Erweiterung von `validate_tmdb_image_url` auf Fremd-CDNs** wäre eine eigene Sicherheitsgrenze — explizit **nicht** machen, aber die Entscheidung, ob der Fallback nur auf die MediathekviewWeb-eigene API beschränkt bleibt (keine Senderseiten-Scrapes), ist eine Abwägung.

### `design-frage`

- **ID-Format-Wahl** (Abschnitt 4): `mediathek_item:<urlWebsite>` vs. Hash; und ob das NFO-`<id>`-Feld für Einzelsendungen befüllt wird.
- **Settings-Migration** (Abschnitt 3b): Orphan-`movieOption*` ignorieren vs. migrieren.
- **Umschalter-Zustands-Haltung** ohne neue `globalThis`-Zuweisungen (e6b-task.md:32) — konkrete Kapselung (Modul-Set, `dataset`, State-Objekt) ist design-offen.

### Stichproben-pflichtig (Geld/Außenwirkung/Recht)

- **Mediathek-Scraping von Senderseiten:** Der Abruf von `ardmediathek.de`/`zdf.de`-HTML zur Titel-Auflösung ist ein **Scraping-Dritter-Websites**; rechtlich/Nutzungsbedingungen-kritisch. Der bestehende Whitelist-Pfad macht das bereits — das Vorhaben **erweitert** es (og:/JSON-LD-Auswertung, Artwork-Fallback). Stichprobe vor jeder Außenwirkung: Umfang begrenzen, **Debounce** gegen die `mediathekviewweb.de`-Community-API einhalten (die ist als gemeinschaftliche Infrastruktur nicht auf Last ausgelegt; `search_mediathek` macht heute bereits ungedrosselte POSTs).
- **TMDb-Attribution:** Bestehende Attribution (TMDb-Logo, film_wizard.js:273) muss bei erweiterter Artwork-Nutzung konsistent bleiben — rechtlich/ToS-relevant.
- **Mediathek-Artwork-Lizenzen:** Fremd-Vorschaubilder haben eigene Bildrechte; serverseitiges Kopieren in die Medienbibliothek (NFO/Artwork) kann Rechteverletzungen auslösen, wenn es außerhalb privater Nutzung weiterverteilt wird (relevant, sobald das Image je geteilt wird — siehe bestehender Sicherheitsbefund 30.08.2026 zu `settings.json`/`.env`/`rclone.conf` im Image).

---

## 7) Ungelöste Blocker

Keine harten, unabhängig von Alex entscheidbaren Blocker — aber zwei **Eskalationspflichten**:

1. **`sicherheits-frage` SSRF-Härtungs-Umfang (S1)** muss vor Implementierung der Fremd-Abrufe entschieden sein. Ohne diese Entscheidung ist jeder Mediathek-HTML-/Artwork-Abruf ein bekannter SSRF-Vektor (K1), den ich als Advocatus nicht still durchwinke.
2. **`design-frage` ID-Format + Settings-Migration** (Abschnitt 3b/4) muss vor Etappe E1/E2 geklärt sein, sonst riskiert die Kette einen inkonsistenten ID-Vertrag und verwaiste `movieOption*`-Schlüssel.

**Empfehlung (Executive-Kurzform):** E1 (Backend-Fremdquellen) nur mit S1–S4 als Pflichtschranken starten; E2-Rückbau in zwei Zügen (erst Umhängen der Persistenz auf neuen Wizard-Schlüssel, dann Legacy-Knoten löschen) und E3-Artwork-Fallback **ausschließlich** über serverseitigen Download + data-URL. Der Umschalter darf keinen neuen `globalThis`-Zustand einführen.

---

## Offener Informationsbedarf (nicht nachgelesen, explizit benannt)

- `gui/api/processor.py:2953–2968` (Mediathek-ohne-Präfix → TMDb-404): Behauptung aus Faktenpaket, nicht verifiziert; vor E1 nachlesen.
- `gui/api/project_api.py:1848–1921` (media_type-Erkennung „doku nur bei wörtlichem Keyword") und `scan-project ~310–329`: nicht verifiziert; relevant für die Frage, ob Doku-Projekte über den Inbox-Ordnernamen sicher als `doku` erkannt werden.
- `gui/media.py:283–312` (`get_media_info`, ffprobe ohne `format.tags`): nicht verifiziert; für Standbild-Spec (S2/W2) nachlesen.
- `gui/mw_metadata.py:1318–1376` (`validate_tmdb_image_url`/`decode_and_validate_uploaded_image`): Existenz aus Faktenpaket übernommen, Implementierung nicht geprüft; für S4 (Magic-Bytes, 15-MB-Limit) nachlesen.
- app.js-Zugriffsstellen (689/693, 1431/1440, …): aus Faktenpaket übernommen, nicht einzeln verifiziert; vor dem Rückbau (Abschnitt 3) per gezieltem grep bestätigen.
- Lizenz-/Lieferketten-Frage: Für die Fremd-Abrufe wird **keine neue Bibliothek** benötigt (urllib + stdlib `json`/`re` reichen) — daher keine neue Abhängigkeits-/Lizenzprüfung nötig. Sollte doch eine JSON-LD-Bibliothek erwogen werden: Lizenz + Hash-Pinning + Gate-A2-Image-Nachzug wären Pflicht (Klasse B).
