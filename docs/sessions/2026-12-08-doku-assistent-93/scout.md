# Scout — Session `2026-12-08-doku-assistent-93` (Modus: Briefing)

> Ungekürzter Rohoutput des Subagenten `scout` (`ses_dab9c2e96ffeS1jAVOEOA9UXhL`), konsultiert am 2026-12-08 im Kreativteam-Briefing-Lauf (Basis-Commit `061c2a8`).

---

# Scout-Perspektive: Doku-Assistent & Typ-Umschalter (#93)

## 1) Kernthesen

**These 1: Der bestehende Code ist überraschend reif für die Erweiterung.** Die Architektur hat bereits drei media_type-Werte (movie/tv/doku) in project_api.py:1885-1904, der search_api.py:520-553 hat einen doku-Zweig, und nfo_editor.js:676 akzeptiert beliebige Provider-Keys. Die größte Hürde ist nicht fehlende Infrastruktur, sondern die harte Verdrahtung `type=movie` in film_wizard.js:2862 und die Legacy-Knoten-Synchronisation in syncOptionBackToContext (film_wizard.js:1083-1162).

**These 2: Minimale Brücken, maximale Wirkung.** Ein gemeinsamer SourceResolver für URL → {provider, external_id, media_type} recycelt 80 % bestehender Logik (resolve_mediathek_url_topic, search_ofdb, TMDb-ID-Extraktion) und kostet ~40 Zeilen. Die search_mediathek-Erweiterung zu Einzelsendungen ist ein 25-Zeiler mit optionalem serverseitigen Cache (Backend-ID `mediathek_item:<sha1>`).

**These 3: Die gefährlichste Blähung lauert im UI-Zustand.** Der Wizard nutzt Legacy-DOM-Knoten als Zustandspeicher (film_wizard.js:1083-1108 ctxConvert, ctxDelete, ctxCopyNas). Eine saubere Doku-Integration erfordert entweder die Migration zu einem expliziten state-Objekt ODER die Akzeptanz eines dritten Parallel-Pfades (movie-option-doku-*), was den Code verdoppelt.

---

## 2) Hebel-Katalog (a) — sofort hoher Hebel in dieser Kette

### (a1) SourceResolver: URL → {provider, external_id, media_type}
**Verankerung:** search_api.py:430-477 (`_is_supported_mediathek_url`, fernsehserien-Zweig, mediathek-Zweig)
**Zeilenkosten:** ~40 Zeilen neue Funktion `resolve_url_to_source(url)` + ~15 Zeilen Anpassung in handle_api_search:455-477
**Wirkung:**
- TMDb-URLs (`themoviedb.org/movie/(\d+)`) → direkte ID-Extraktion via urllib.parse, 0 Zusatz-Requests (marktrecherche.md:29)
- OFDb-URLs (`ofdb.de/film/(\d+)`) → `ofdb_<id>`, recycelt search_ofdb-Pfad komplett
- Mediathek-URLs → bestehender resolve_mediathek_url_topic (mw_metadata.py:3290-3362)
- **Architektur-Gewinn:** Ein einziger Resolver für alle URL-Typen statt verteilter Spezialfälle
**Risiko:** Niedrig — reine Erweiterungen bestehender Pfade, keine Breaking Changes

### (a2) search_mediathek zu Einzelsendungen (ohne fetch_mediathek_episodes zu brechen)
**Verankerung:** mw_metadata.py:3365-3412 (search_mediathek wirft title/description/timestamp/duration weg, dedup nur topic)
**Zeilenkosten:** ~25 Zeilen: Payload-Cache (dict mit `mediathek_item:<sha1(title+timestamp)>` → {title, description, timestamp, duration, channel}) + Treffer-Format anpassen
**Variante A (empfohlen):** Serverseitiger In-Memory-Cache (LRU, max 200 Einträge, TTL 10 min) — Treffer enthält `id: "mediathek_item:<sha1>"`, Backend löst bei fetch_mediathek_episodes auf
**Variante B (alternativ):** Signierte Basisdaten im Treffer (JSON + HMAC) — clientseitig transparent, aber komplexer
**Wirkung:** Doku-Assistent kann direkt Einzelsendungen mit vollen Metadaten anzeigen; fetch_mediathek_episodes bleibt für Serien-Modus unverändert
**Risiko:** Mittel — Cache-Konsistenz bei parallelen Requests; SHA1-Kollisionen theoretisch möglich (akzeptabel)

### (a3) Lokaler Provider "local_info" (format.tags + .txt-Sidecar)
**Verankerung:** media.py:283-312 (get_media_info ignoriert format.tags), nfo_editor.js:676 (setProviderComparison akzeptiert beliebige Provider-Keys)
**Zeilenkosten:** ~60 Zeilen Backend (neue Funktion `extract_local_metadata(video_path)` in media.py oder mw_metadata.py) + ~10 Zeilen in /api/metadata/fetch (search_api.py:901-912)
**Wirkung:**
- ffprobe format.tags (title, comment, description, synopsis, date, ARTIST/network) extrahieren
- .txt-Sidecar parsen (Sender:/Thema:/Titel:/Datum:/Zeit:/Dauer:)
- In setProviderComparison als "local_info" einreihen — Schritt 2 zeigt ihn gratis an
**Risiko:** Niedrig — additive Erweiterung, keine bestehenden Pfade betroffen

### (a4) Doku-Modus im Wizard: openFilmWizard-Optionen statt #context-movie
**Verankerung:** film_wizard.js:3511-3517 (openFilmWizard), app.js:1929-1944 (Aufruf mit query/projectName/etc.)
**Zeilenkosten:** ~20 Zeilen: openOptions.targetCat + openOptions.mediaType ("doku") + ~15 Zeilen in performSearch (film_wizard.js:2862) statt hart `type=movie`
**Wirkung:**
- app.js:1929-1944 übergibt `mediaType: "doku"` statt #context-movie zu wechseln
- performSearch nutzt `type=${mediaType}` statt hardcoded `type=movie`
- **Architektur-Gewinn:** Wizard wird media_type-agnostisch, kein zweiter Wizard nötig
**Risiko:** Mittel — syncOptionBackToContext (film_wizard.js:1083-1108) liest Legacy-Knoten; bei Doku-Modus müssen ctxConvert/ctxDelete ignoriert oder separat behandelt werden

### (a5) ffmpeg-Standbilder als Backend-Endpunkt
**Verankerung:** media.py:283-312 (duration vorhanden → 15/35/55/75 % berechenbar), search_api.py:863-899 (/api/artwork/candidates)
**Zeilenkosten:** ~50 Zeilen: neuer Endpunkt `/api/artwork/local-stills` (video_path, positions=[0.15, 0.35, 0.55, 0.75]) → ffmpeg -ss -frames:v 1 → data-URLs
**Wirkung:**
- apply_movie_artwork_overrides (mw_metadata.py:1683) kann lokale Still-URLs akzeptieren
- **Architektur-Gewinn:** Neue offene URL-Whitelist für data-URLs (bisher nur http/https)
**Risiko:** Mittel — SSRF-Schutz für data-URLs prüfen; Performance bei großen Videos (ffmpeg -ss vor -i, nicht danach)

### (a6) #47-Titelerhalt: 10-Zeiler + Test
**Verankerung:** mw_metadata.py:3290-3362 (resolve_mediathek_url_topic entfernt Sender-Suffixe, splittet an Separatoren)
**Zeilenkosten:** ~10 Zeilen: Original-Titel aus <title>-Tag vor Separator-Schnitt speichern + in Rückgabe als `original_title` anhängen
**Wirkung:** Doku-Assistent kann "Terra X — Geheimnisse der Erde" statt nur "Terra X" anzeigen
**Risiko:** Niedrig — additive Erweiterung, kein Breaking Change

### (a7) "Einzeldoku aus URL" statt "Serie aus URL"
**Verankerung:** search_api.py:468-474 (res_type-Logik: "Serie aus URL" wenn res_type != "movie")
**Zeilenkosten:** 2 Zeilen: `name_suffix = "Einzeldoku aus URL" if res_type == "doku" else ...`
**Wirkung:** Klarere UI-Rückmeldung für Doku-URLs
**Risiko:** Niedrig — rein kosmetisch

---

## 3) Hebel-Katalog (b) — spätere Kette / ROADMAP

### (b1) TheTVDB v4 Movies
**Verankerung:** marktrecherche.md:31 (bewusst zurückgestellt)
**Zeilenkosten:** ~80 Zeilen (JWT-Auth, /v4/movies/<id>, /translations/deu)
**Wirkung:** Füllt Lücke für TV-Produktionen, die als Movie katalogisiert sind
**Risiko:** Mittel — API-Stabilität, Rate-Limits
**Empfehlung:** ROADMAP-Item, nach #93 Stufe 2

### (b2) Wikipedia/Wikidata (CC-Lizenzen)
**Verankerung:** marktrecherche.md:31
**Zeilenkosten:** ~100 Zeilen (REST API /api/rest_v1/page/summary/, Wikidata P1981 FSK)
**Wirkung:** CC BY-SA 4.0 / CC0-Lizenzen, keine API-Keys, stabile Verfügbarkeit
**Risiko:** Niedrig — aber User-Agent-Pflicht, Attribution nötig
**Empfehlung:** ROADMAP-Item, priorisiert wegen Lizenz-Freiheit

### (b3) Fanart.tv
**Verankerung:** marktrecherche.md (implizit)
**Zeilenkosten:** ~60 Zeilen (API-Key nötig, /v2/movies/<tmdb_id>)
**Wirkung:** Zusätzliche Artwork-Quellen (logos, clearart, disc)
**Risiko:** Mittel — API-Key-Management, Rate-Limits
**Empfehlung:** ROADMAP-Item, nach Fanart-Bedarf

### (b4) TV-Mitschnitt-Serien-Erkennung (Mediathek-API als Typ-Indiz)
**Verankerung:** mw_metadata.py:3365-3412 (search_mediathek liefert channel/topic)
**Zeilenkosten:** ~40 Zeilen (topic-Häufigkeit zählen, "Terra X" → Doku-Signal)
**Wirkung:** Automatische Doku-Klassifikation bei Mediathek-Trefferquote > 70 %
**Risiko:** Mittel — Heuristik unscharf, Falsch-Positiv-Rate
**Empfehlung:** ROADMAP-Item, Smart-Inbox-Integration

### (b5) Standbild-Mehrere-auswahl
**Verankerung:** (a5) ffmpeg-Standbilder
**Zeilenkosten:** ~80 Zeilen (UI: Grid mit 4-6 Still-Kandidaten, Checkbox-Auswahl, Drag-&-Drop-Reihenfolge)
**Wirkung:** Nutzer wählt beste Szenenbilder für poster/fanart/logo
**Risiko:** Niedrig — UI-Komplexität, aber klarer Nutzen
**Empfehlung:** ROADMAP-Item, nach (a5) implementiert

### (b6) og:image-Proxy-Caching
**Verankerung:** marktrecherche.md:28 (og:image auf Sender-CDNs außerhalb Hauptdomain)
**Zeilenkosten:** ~70 Zeilen (Proxy-Endpunkt /api/proxy/og-image, SSRF-Schutz, Cache 24h)
**Wirkung:** Umgeht CORS/Mixed-Content-Probleme bei Mediathek-Vorschaubildern
**Risiko:** Hoch — SSRF-Schutz kritisch, Cache-Invalidierung
**Empfehlung:** ROADMAP-Item, Sicherheits-Review nötig

### (b7) .nfo <uniqueid> für Mediathek-IDs
**Verankerung:** mw_metadata.py:1661-1690 (generate_movie_nfo für url_mediathek)
**Zeilenkosten:** ~15 Zeilen (uniqueid-Feld in NFO-XML, mediathek_item:<sha1>)
**Wirkung:** Jellyfin/Emby können Mediathek-IDs als stabile Referenz nutzen
**Risiko:** Niedrig — additive Erweiterung
**Empfehlung:** ROADMAP-Item, nach (a2) implementiert

### (b8) Smart-Inbox Auto-Klassifikation per Mediathek-Trefferquote
**Verankerung:** app.js:11327-11348 (getEffectiveInboxMediaType)
**Zeilenkosten:** ~50 Zeilen (MediathekViewWeb-Abgleich bei Inbox-Scan, topic/channel-Matching)
**Wirkung:** Automatische movie/tv/doku-Klassifikation ohne manuelle Zuordnung
**Risiko:** Mittel — API-Last, False-Positive-Rate
**Empfehlung:** ROADMAP-Item, nach (b4) implementiert

---

## 4) Versteckte Bläher-Warnungen

### Warnung 1: syncOptionBackToContext-Legacy-Pfad
**Verankerung:** film_wizard.js:1083-1162 (ctxConvert, ctxDelete, ctxCopyNas, ctxCopyPcloud, ctxQuality, ctxNasDest, ctxPcloudDest)
**Bläher-Risiko:** Hoch — jeder neue media_type (doku) erfordert entweder:
- (a) Ignorieren der Legacy-Knoten (Bruch mit Rückwärtskompatibilität)
- (b) Parallele doku-option-*-Knoten (Code-Verdopplung)
- (c) Migration zu explizitem state-Objekt (Refactoring-Aufwand ~150 Zeilen)
**Empfehlung:** Option (a) für #93 Stufe 1 (Doku hat keine Convert/Delete/Copy-Optionen), Option (c) als ROADMAP-Item für Stufe 3

### Warnung 2: JSON-LD-Vollauswertung
**Verankerung:** marktrecherche.md:28 (Schema.org VideoObject/Movie/TVEpisode)
**Bläher-Risiko:** Mittel — JSON-LD-Parsing mit json.loads + verschachtelte Felder (name, description, uploadDate, thumbnailUrl, publisher.name) kann schnell auf ~100 Zeilen anwachsen
**Empfehlung:** Für #93 Stufe 1 nur og:title/og:description/og:image (regex-basiert, ~30 Zeilen), JSON-LD als ROADMAP-Item

### Warnung 3: Doku→Serie-Fluchtweg
**Verankerung:** search_api.py:520-553 (doku-Zweig sucht tv_res + tmdb_res + mediathek_res)
**Bläher-Risiko:** Mittel — wenn Doku-Suche keine Treffer liefert, soll sie auf Serie fallbacken? Das verdoppelt die Such-Logik und führt zu unerwarteten Ergebnissen
**Empfehlung:** Kein automatischer Fallback — Nutzer kann manuell Typ wechseln (Umschalter UI)

### Warnung 4: Dauer-Abgleich ±5 %
**Verankerung:** (a3) local_info + (a2) mediathek_item
**Bläher-Risiko:** Niedrig-Mittel — Dauer-Abgleich (Mediathek duration vs. lokale Datei duration) ist ein 15-Zeiler, aber erfordert UI-Integration (Badge, Tooltip)
**Empfehlung:** Als "Bonus" in (a3) integrieren, nicht als separates Feature

---

## 5) Empfehlungen für den Etappenschnitt aus Architektur-Sicht

### Etappe 1 (≤ 80 KB Diff): Fokus auf URL-Resolver + Einzelsendungen + local_info
**Must-have:** (a1) SourceResolver, (a2) search_mediathek-Einzelsendungen, (a3) local_info, (a4) Doku-Modus via openFilmWizard-Optionen, (a6) #47-Titelerhalt, (a7) "Einzeldoku aus URL"
**Nice-to-have:** (a5) ffmpeg-Standbilder (wenn Budget übrig)
**Budget-Schätzung:** ~220 Zeilen Backend + ~35 Zeilen Frontend = ~255 Zeilen → ~15 KB Diff (inkl. Tests ~25 KB)

### Etappe 2 (ROADMAP): Standbilder + JSON-LD + TVDB v4
**Must-have:** (a5) ffmpeg-Standbilder (falls nicht in E1), (b1) TheTVDB v4, (b2) Wikipedia/Wikidata
**Nice-to-have:** (b5) Standbild-Mehrere-auswahl, (b6) og:image-Proxy-Caching
**Budget-Schätzung:** ~300 Zeilen → ~20 KB Diff

### Etappe 3 (ROADMAP): Smart-Inbox + Serien-Erkennung + NFO-UniqueID
**Must-have:** (b4) TV-Mitschnitt-Serien-Erkennung, (b7) .nfo <uniqueid>, (b8) Smart-Inbox Auto-Klassifikation
**Nice-to-have:** (b3) Fanart.tv
**Budget-Schätzung:** ~200 Zeilen → ~15 KB Diff

### Architekturentscheidung: state-Objekt statt Legacy-Knoten
**Empfehlung:** Für #93 Stufe 1 die Legacy-Knoten (film_wizard.js:1083-1162) **nicht** anfassen — Doku-Modus ignoriert sie. Als ROADMAP-Item: Migration zu explizitem state-Objekt (Refactoring ~150 Zeilen, aber reduziert zukünftige Komplexität).

### Kombinations-Chance: Dauer-Abgleich als Korrektheits-Badge
**Verankerung:** (a3) local_info + (a2) mediathek_item
**Empfehlung:** In (a3) integrieren — wenn local_info.duration und mediathek_item.duration vorhanden, ±5 %-Abgleich → "passt zu deiner Datei"-Badge. Zeilenkosten: ~15 Zeilen, Wirkung: hoch (Nutzer-Vertrauen).

---

## Zusammenfassung

Die Codebasis ist überraschend reif für die Erweiterung. Die größten Hebel liegen in:
1. **SourceResolver** (a1) — 40 Zeilen, recycelt 80 % bestehender Logik
2. **search_mediathek-Einzelsendungen** (a2) — 25 Zeilen, ermöglicht Doku-Assistent
3. **local_info-Provider** (a3) — 60 Zeilen, Schritt 2 zeigt lokale Metadaten gratis an
4. **Doku-Modus via openFilmWizard-Optionen** (a4) — 20 Zeilen, kein zweiter Wizard nötig

Die gefährlichste Blähung lauert in den Legacy-Knoten (film_wizard.js:1083-1162) — für #93 Stufe 1 ignorieren, als ROADMAP-Item migrieren.

Etappe 1 passt komfortabel in 80 KB Diff (~25 KB mit Tests), Etappe 2 und 3 als ROADMAP-Items.
