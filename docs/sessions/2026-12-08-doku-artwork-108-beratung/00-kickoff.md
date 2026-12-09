# Kreativteam-Auftrag — `ROADMAP #108`: Beratungsrunde zum effektivsten Doku-Artwork-Weg mit den besten Ergebnissen

## 1. Modus & zu konsultierende Rollen

- **Modus:** `Modus: beratung` (**ohne** `briefing.md` / ADR, **ohne** `ALEX_ZUSAMMENFASSUNG.md`, **ohne** `plan-reviewer`, **niemals** `rechercheur` und **niemals** `repo-operator` oder `pr-operator` aufrufen!).
- **Zu konsultierende Subagenten (alle 4 Pflicht, jeweils mit vollständigem Faktenpaket im Task-Prompt aufrufen, damit kein Subagent das Repo flächig durchsucht):**
  1. `produktberater` (Nutzerwert, Effektivität im Alltag, *Table Stakes* vs. unnötiger Ballast, Gesamtkosten Eigenbau vs. Bibliothek)
  2. `grafiker` (Visuelle Qualität von `2:3`-Postern & `16:9`-Hintergründen im Medienserver-Regal, Schritt-3-Auswahl-UX, Quellen-Kennzeichnung & HTML/CSS-Skizze; Hinweis: Eine `docs/designsprache.md` existiert im Projekt aktuell nicht — orientiere dich an den bestehenden Assistenten-Klassen `.mw-wizard-*` in `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/static/js/film_wizard.js` und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/static/style.css` sowie den 5 Themes)
  3. `advocatus` (SSRF-/Redirect-/DNS-Rebinding-/CDN-Whitelist-Risiken beim Bildabruf, `ffmpeg`-Pfad-/Subprozess-/DoS-Risiken, Payload-/Speicher-Hygiene zwischen Schritt 3 und `/api/process`, Edge-Cases bei depublizierten Sendungen oder kaputten Streams)
  4. `scout` (Clevere Abkürzungen mit sofort hohem Qualitätshebel für `#108` vs. saubere Schnittstelle zur direkt folgenden KI- & Logo-Kette `#110`)

---

## 2. Alex' Frage, Ziel & Scope-Rahmen (O-Ton)

- **Aktuelle Frage von Alex für diese Beratungsrunde (Klasse-B-Go erteilt):**
  > *„Was ist denn der effektivste Weg, womit kann man die besten Ergebnisse machen? Vielleicht lässt du auch ein internes Kreativteam einmal drüber laufen, über genau diese Frage inklusive Recherche, wie es andere vielleicht machen.“*
- **Bereits gesetzte Rahmen-Entscheidung von Alex für die zwei aufeinanderfolgenden Ketten (`#108` jetzt, `#110` direkt danach):**
  > *„Ja, genau, A und B zum Einstieg finde ich gut. Und den optionalen KI-Knopf dann direkt danach, das sollten wir dann als eigene Kette planen, weil das ist ein bisschen komplizierter. Mir ist wichtig, dass wir alles da haben, also einmal Poster, dann Hintergrundbild ein oder zwei und Logo. Das Logo müsste man eigentlich wahrscheinlich eher erstellen, da können wir ja noch mal überlegen. Das sollten wir vielleicht auch erstmal ausklammern.“*
- **Scope-Abgrenzung:**
  - **In `#108` enthalten:** Bestmögliches **Poster (`2:3` Hochkant)** + **1 oder mehrere Hintergrundbilder (`16:9`)** für Dokus/Aufnahmen (insb. öffentlich-rechtliche Mediatheken `ARD`, `ZDF`, `ARTE`, `3sat`, Dritte, `ORF`, `SRF` sowie rein lokale Videodateien ohne TMDb-Eintrag) aus offiziellen Sender-Bildern und lokalen `ffmpeg`-Video-Standbildern.
  - **Bewusst ausgeklammert für Folge-Kette `#110`:** KI-Bildgenerierung (Gemini/OpenRouter) und automatische `clearlogo.png`-Erstellung (der vorhandene Logo-Reiter mit TMDb/Upload/„Kein Bild“ bleibt in `#108` unverändert funktionsfähig).

---

## 3. Verifizierter Ist-Zustand im Projekt-Worktree & Markt-/UX-Dossier

- **Git-Preflight (nur zur Kenntnis — in `beratung` keinerlei Git-Befehle vorschlagen oder ausführen):**
  - Arbeitsverzeichnis (`--dir`): `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108`
  - Branch (`git status --short --branch`): `## feat/doku-artwork-108` (abgezweigt von `main` `76740d2`).
- **Vorab erstelltes Markt-, Sender-CDN- & UX-Dossier (bitte lesen und an Subagenten weiterreichen):**
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/marktrecherche.md`
- **Verifizierte Code-Fakten (erspart Re-Crawling):**
  1. **System- & Python-Abhängigkeiten:**
     - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/Dockerfile` (Z. 4–15): `ffmpeg` und `ffprobe` sind im Container und lokal installiert (Filter `scale`, `crop`, `gblur`, `boxblur`, `overlay`, `eq`, `thumbnail`, `blackdetect` verifiziert verfügbar).
     - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/requirements.txt` (Z. 1–6): Enthält aktuell nur `Flask`, `Werkzeug`, `Flask-Cors`, `send2trash`, `waitress`, `packaging` — **kein `Pillow` und kein `smartcrop`**.
  2. **Bestehende Artwork-Persistenz & Multi-Select-Hintergrundbilder (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/mw_metadata.py`, Z. 1339–1616):**
     - `validate_tmdb_image_url(url)` (Z. 1339–1363) erlaubt für `mode == "url"` ausschließlich `https://image.tmdb.org/t/p/<size>/<file>.(jpg|jpeg|png|webp)`.
     - `decode_and_validate_uploaded_image(data_url, max_bytes=15*1024*1024)` (Z. 1365–1398) validiert für `mode == "upload"` Base64-Data-URLs inkl. echter JPEG/PNG/WebP-Magic-Bytes.
     - `apply_movie_artwork_overrides(folder_path, filename_base, artwork_overrides, settings=None)` (Z. 1535–1616) unterstützt bereits `mode == "multi"` für `backdrop` (bis `MAX_MULTI_BACKDROPS = 10`, speichert geordnet `fanart.jpg`, `fanart-1.jpg`, `fanart-2.jpg`, … bzw. server-spezifische Namen über `artwork_validators` und räumt überzählige Alt-Dateien via `_cleanup_extra_numbered_backdrops` ab). Jeder Eintrag in `items` akzeptiert heute `"url"` (nur TMDb) oder `"upload"` (Data-URL).
  3. **Bestehende Mediathek-Metadaten & SSRF-Schranke (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/mw_metadata.py`, Z. 3394–4005):**
     - `_is_public_global_ip(ip_str)` (Z. 3427–3450) und `SafeMediathekRedirectHandler(max_redirects=3)` + `_fetch_mediathek_html_safe(...)` (Z. 3488–3543) blockieren private Netze, Loopback, Link-Local, Tailscale `100.64.0.0/10`, NAT64 `64:ff9b::/96` und IPv6-Mapped-Adressen auf jedem Redirect-Hop gegen die 18 `MEDIATHEK_URL_DOMAINS` (`ardmediathek.de`, `daserste.de`, `zdf.de`, `3sat.de`, `arte.tv`, `phoenix.de`, `kika.de`, `br.de`, `ndr.de`, `wdr.de`, `swr.de`, `mdr.de`, `hr-fernsehen.de`, `rbb-online.de`, `sr-mediathek.de`, `orf.at`, `srf.ch`, `mediathekviewweb.de`).
     - `_build_mediathek_item_record(raw_item)` (Z. 3878–3906) speichert `url_website` aus der `MediathekViewWeb`-API bereits im LRU-Cache (`_MEDIATHEK_ITEM_CACHE`), und `resolve_mediathek_url_metadata(url)` (Z. 3720–3766) lädt das HTML einer Mediathek-Sendung und extrahiert Meta-Tags (`_extract_meta_tag_content`) + JSON-LD (`_extract_jsonld_video_info`), wertet `og:image` / `thumbnailUrl` aber bisher **noch nicht** aus.
     - **Wichtige Beobachtung zu Sender-Bild-CDNs:** Während `zdf.de/assets/...` unter `zdf.de` liegt, liegen Bild-CDNs bei ARTE (`api-cdn.arte.tv`), ARD (`api.ardmediathek.de`, `images.ard.de`, teils regionale Akamai-/Sender-CDNs), ORF und SRF teils auf eigenen Subdomains oder externen CDN-Hosts außerhalb von `MEDIATHEK_URL_DOMAINS`!
  4. **Bestehender Schritt 3 im Assistenten (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/static/js/film_wizard.js`, Z. 482–506, 1763–1848, 2650–3155 & `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/gui/api/search_api.py`, Z. 918–954):**
     - Beim Wechsel auf Schritt 3 ruft `ensureArtworkCandidatesForStep3()` aktuell immer `GET /api/artwork/candidates?tmdb_id=...&query=...&year=...` auf.
     - **Realer Ist-Schwachpunkt bei Nicht-TMDb-Dokus:** Hat eine Mediathek-Doku keine `tmdb_id`, sucht `resolve_movie_artwork_candidates()` (Z. 1265–1336 in `mw_metadata.py`) stattdessen per Freitext `query` auf TMDb und wählt `results[0]` automatisch vor! Das führt bei Dokus ohne TMDb-Eintrag entweder zu einem leeren Grid (bzw. Fehler ohne `TMDB_API_KEY`) **oder** zur falschen Vorauswahl eines zufälligen Spielfilms mit ähnlichem Wort im Titel.
     - Dank `#106` (`buildPreviewRequestPayload`, Z. 2005–2008 in `film_wizard.js`) wird `artwork_overrides` beim Schritt-4-Prefetch (`/api/preview_process`) bereits herausgefiltert und erst beim finalen `POST /api/process` gesendet.

---

## 4. Konkrete Beratungsfragen an das Team

Bewertet kritisch, konkret und praxisnah: **Was ist der effektivste Weg für `#108`, und womit erzielt Alex im Medienserver (Emby/Jellyfin/Plex) und beim Klicken in Schritt 3 die besten Ergebnisse?**

1. **Das `2:3`-Poster-Problem (Qualität vs. Aufwand vs. Treffsicherheit):**
   - Wie schneiden die möglichen Wege im direkten Vergleich ab — und welche **Kombination / Prioritäten-Kaskade** liefert die besten Ergebnisse?
     - **Stufe A — Echte offizielle `2:3`-Hochkant-Poster der Sender ausschöpfen:** Wo `ARTE` (`api-cdn.arte.tv` `940x1410` / `2:3`), `ARD` (`api.ardmediathek.de/image-service` Portrait/2x3) oder Seiten-Metadaten ein echtes redaktionelles `2:3`-Hochkant-Cover hergeben, dieses automatisch als Top-Kandidat anbieten. Wie zuverlässig lässt sich das aus `url_website` gewinnen, ohne sich an spröden internen GraphQL-APIs zu verheben?
     - **Stufe B — Lokale `2:3`-Erzeugung aus `16:9`-Senderbildern & Video-Frames (wenn kein natives `2:3`-Senderposter existiert, z. B. `ZDF`/`3sat`/Offline-Datei):**
       - *Weg B1 (`ffmpeg`-Blur-Pad-Poster-Karte `1000×1500` ohne Text):* Scharfes `16:9`-Motiv auf weichgezeichnetem, abgedunkeltem `2:3`-Hintergrund (null neue Pakete, schneidet nie Gesichter/Bauchbinden ab — aber wie gestaltet man das Composit visuell hochwertig statt nach „billigem Screenshot-Balken“, z. B. optische Vertikal-Position, Blur-Radius, Abdunklung, dezente Trennkante?).
       - *Weg B2 (Randloser `2:3`-Crop — Center-Crop per `ffmpeg` oder Entropie-Crop per `Pillow` + `smartcrop.py`):* Wann sieht ein Vollbild-Beschnitt besser aus als Blur-Pad, und wann ruiniert er TV-Bilder? **Spannende UX-Frage:** Sollte das Backend im `Poster (2:3)`-Tab einfach **beide Varianten als wählbare Kacheln nebeneinander** anbieten (z. B. Kachel 1: *Poster-Karte unverzerrt*, Kachel 2: *Vollbild-Ausschnitt 2:3* aus dem Senderbild + Poster-Karten aus den besten Szenenbildern), sodass Alex nicht theoretisch raten muss, sondern pro Doku mit 1 Klick das schönere Poster sieht?
       - *Weg B3 (Typografische Editorial-Poster-Karte mit Titel & Sender-Badge via `Pillow` + SIL-OFL-Schrift, analog Kometa):* Lohnt sich der Zusatzaufwand (neues Paket `Pillow` + Font + Docker-/Gate-Image-Update + Zeilenumbruch-/Logo-Doppelungs-Risiko) schon in `#108`, oder gehört Text-/Cover-Design klar in die direkt folgende KI- & Logo-Kette `#110`?
2. **Die `16:9`-Hintergrundbilder & lokale `ffmpeg`-Szenenextraktion:**
   - Wie holt man schnell (`< 1–1,5 s` selbst bei großen MKVs über NAS/Inbox) und treffsicher **4 wirklich brauchbare, scharfe, nicht-schwarze Szenenbilder** aus der Videodatei (Keyframe-Input-Seek `-ss` vor `-i`, Laufzeit-Verteilung, `thumbnail`-Filter vs. Luminanz-/Dateigrößen-Heuristik gegen Schwarzblenden, Einzelframe-Fallback bei sehr kurzen Videos)?
   - **Table Stakes vs. Bloat in Schritt 3:** Was macht die Auswahl in Schritt 3 rund, ohne sie zu überladen? Reichen `Offizielles 16:9-Senderbild (Platz 1) + 4 Video-Szenen` im bestehenden Multi-Select-Grid (`1`, `2`, …), oder hat ein kleiner Knopf *„Andere Szenen laden“* (versetzte Zeitpunkte, z. B. `+7 %` Offset) bzw. eine optionale *Zeitpunkt-Eingabe (`MM:SS`)* (wie Plex/Vimeo light, ohne Videoplayer/Sprite-Sheet) sofort hohen Alltags-Hebel?
   - Wie lösen wir den heutigen **TMDb-Fehl-Match bei Nicht-TMDb-Dokus** sauber: Für `provider == "mediathek"` / `"manual"` / `media_type == "doku"` ohne gewählte TMDb-ID primär Sender- + lokale `ffmpeg`-Kandidaten laden (und falsche Auto-TMDb-Vorauswahl unterbinden), während die obere Suchleiste *„Anderen Titel auf TMDb suchen…“* weiterhin jederzeit manuell nutzbar bleibt?
3. **Sicherheit, CDN-Architektur & Datenfluss (`advocatus`):**
   - Wie baut man den serverseitigen Sender-Bildabruf wasserdicht gegen SSRF, DNS-Rebinding, Redirect-Tricks und kaputte Payloads, wenn Sender ihre Bilder auf externen CDN-Domains ausliefern (explizite Bild-CDN-Domain-Allowlist + Hop-für-Hop-`_is_public_global_ip` + Timeout + Byte-Limit + harter JPEG/PNG/WebP-Magic-Byte- & Dimensions-Check + Re-Encode/Strip via `ffmpeg` statt ungeprüfter Fremd-Bytes)?
   - Wie übergibt man die erzeugten Kandidaten zwischen Schritt-3-Vorschau und finalem Job-Start (`/api/process` -> `apply_movie_artwork_overrides`), ohne Base64-Speicherbomben im Browser/JSON-Request und ohne verwaiste Temp-Dateien?

---

## 5. Ergebnisformat, Informationsbedarf & harte Grenzen

1. **Rohoutputs (ungekürzt je Rolle Pflicht):**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/scout.md`
2. **Einziges Synthese-Zielartefakt:**
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/synthese.md`
   - Pflichtinhalt von `synthese.md`:
     - Kernthesen klar den jeweiligen Rollen zugeordnet (`[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]`).
     - Direktvergleich der Poster- und Szenenbild-Ansätze (Qualität, Aufwand, Risiken, Abgrenzung zu `#110`).
     - **Einigkeit** & **Dissens / verworfene Alternativen** (Dissens-Pflicht: kein Einwand darf unter den Tisch fallen!).
     - Abschnitt **Quellen, Referenzen & Lizenzen** (Compliance-Pflicht).
     - Strukturierte **Executive Recommendation** für Alex (1. Empfehlung, 2. Kurzbegründung, 3. Trade-off / Risiko, 4. Konkrete Alex-Entscheidung für den anschließenden Planungs-/Umsetzungsschritt).
3. **Falls wider Erwarten entscheidende Fakten fehlen:**
   - Schreibe ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/informationsbedarf.md` mit den zwei Abschnitten `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` und stoppe.
4. **Harte Grenzen:**
   - Schreibe ausschließlich unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-doku-artwork-108/docs/sessions/2026-12-08-doku-artwork-108-beratung/`.
   - Keinerlei Änderungen an Produktivcode, Tests, `ROADMAP.md` oder Git.
   - Triff keine Freigabe-Entscheidung stellvertretend für Alex.
