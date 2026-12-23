# Kreativteam-Resume (`Modus: beratung`, Antwort auf `informationsbedarf.md`) — Geführter Serien- & Doku-Serien-Assistent (`ROADMAP #93` Stufe 2)

Alle angeforderten Fakten aus `## A.` (inkl. Code-Verifikation und synthetischer PII-freier Screenshots) sowie Alex' Entscheidungen aus `## B.` liegen nun vollständig vor.

- **Arbeitsverzeichnis:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93` (absolut). Schreibe ausschließlich unterhalb dieses Verzeichnisses.
- **Ablauf für diesen Resume (`c1`):** Konsultiere gezielt die betroffenen Rollen (`produktberater`, `grafiker`, `advocatus`; **niemals** `rechercheur` oder `repo-operator`) mit den untenstehenden Antworten, damit sie ihre Bewertung abschließen können, und schreibe anschließend **ausschließlich** die finale Gesamtsynthese nach:
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/synthese.md`
  *(Die ungekürzten Rohoutputs extrahiert `opencode-guarded-run.py --extract-raw-dir` mechanisch — schreibe keine `<rolle>.md` und kein weiteres `informationsbedarf.md`!)*

---

## 1. Antworten auf `## A. Vom Aufrufer recherchierbar` (am echten Code verifiziert + PII-freie Screenshots)

1. **Verifizierter SSRF-Befund bei `get_fernsehserien_episodes` & URL-Direktlinks (`[advocatus]`):**
   - **Treffer bestätigt (`gui/api/search_api.py:476-483` & `gui/mw_metadata.py:658-673`):** `handle_api_search` prüft aktuell nur per Substring `if "fernsehserien.de" in q:` und gibt die ungeprüfte Eingabe-URL `q` als `id` für `provider="fernsehserien"` zurück. Anschließend übergibt `get_fernsehserien_episodes(series_name_or_url, season)` jede mit `http` beginnende Zeichenkette direkt an `fetch_html_with_retry(urllib.request.Request(url, ...))` — **ohne** `urllib.parse`-Hostname-Prüfung, **ohne** `_is_public_global_ip`-Prüfung und **ohne** IP-Pinning (`_fetch_mediathek_html_safe`). Das ist eine echte vorbestehende SSRF-Fläche!
   - **Mediathek-Pfad:** `resolve_mediathek_url_topic(q)` (`search_api.py:517`) nutzt bereits `_fetch_mediathek_html_safe` (Domain-Allowlist, `_is_public_global_ip` inkl. Tailscale-/NAT64-/IPv6-Mapped-Sperre, max. 3 Hops mit Re-Validierung je Hop, IP-Pinning, `1,5 MiB`-Limit, `5 s`-Timeout).
   - **TMDb-TV- & TVDB-Direktlinks (`0` ausgehender Fremd-URL-Abruf):** Analog zu `_extract_tmdb_movie_id_from_url` (`search_api.py:415-427`) liest `urllib.parse.urlparse` bei `themoviedb.org/tv/<id>` bzw. `thetvdb.com/series/<slug-or-id>` ausschließlich die numerische ID bzw. den Slug aus dem String aus und fragt danach nur die fest verdrahteten offiziellen API-Endpunkte (`api.themoviedb.org`, `api4.thetvdb.com`) ab — **null SSRF-Fläche**. `fernsehserien.de` wird auf striktes `hostname in ("fernsehserien.de", "www.fernsehserien.de")` + kanonischen Slug `/<slug>` eingeschränkt und über denselben IP-gepinnten Safe-Fetcher geleitet.

2. **PII-freie Screenshots des echten `#context-series`-DOMs mit Episodenmatrix & `.duplicate-badge` (`[advocatus]`, `[grafiker]`, `[produktberater]`):**
   - Beide Screenshots wurden mit 100 % synthetischen Beispieldaten (*„Planet der Ozeane“*, Staffel 2, 5–6 Dateien inkl. gelbem `Bereits auf NAS`-Duplikat-Chip und eingeklapptem `<details>`-Episoden-NFO-Block) erzeugt und liegen unter:
     - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/ist-context-series-1440px.png` (`1440 px` Desktop)
     - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/screenshots/ist-context-series-640px.png` (`640 px` schmaler Viewport)

3. **Zusätzlicher Code-Befund zu automatischen Episoden-Thumbnails (`gui/mw_metadata.py:3144-3452`, `gui/workers/processor.py:2309-2374`):**
   - `generate_episode_nfo()` legt `<clean_title>-thumb.jpg` bisher nur an, wenn TMDb (`still_path`) oder TVDB (`ep_data['image']`) online ein Episodenbild besitzt. Bei `mediathek`, `fernsehserien`, `tvmaze`, `manual` sowie TMDb/TVDB-Folgen ohne Online-Still entsteht bisher **kein** Episoden-Thumbnail (`thumb: False`; zudem hat Zeile `3451` bei TMDb ohne `still_path` einen Rückgabewert-Bug `"thumb": needs_thumb` = `True`). Über den bereits vorhandenen `#108`-`ffmpeg`-Keyframe-Mechanismus (`BoundedSemaphore(2)`, Schwarzbild-Ausweich-Seek, `setsar=1`/`yadif`, `-map_metadata -1`) kann der Hintergrund-Worker vollautomatisch für jede verarbeitete Folge ohne Online-Still ein sauberes `16:9`-Standbild als `<clean_title>-thumb.jpg` ablegen (ohne manuellen UI-Schritt pro Folge!).

---

## 2. Antworten auf `## B. Nur von Alex entscheidbar` (Alex' Entscheidungen im O-Ton)

- **Wörtliches Freigabe-Zitat von Alex:**
  `Alex: „Also Doku-Serien, gute Frage, ob die andere Bilder oder sowas benötigen. Ich schätze mal von den Bildern her dürfte es ja so ähnlich sein wie bei den Filmen. Wäre dann super, wenn man dann eben diese automatisch generierten Bilder als Thumbnail für die einzelnen Folgen hat. Ansonsten kommt immer wieder auch vor, dass ich Folgen und Staffeln einer bereits vorhandenen Serie verarbeiten muss. Und ansonsten wegen weiteren Pflichtfeldern oder Bildern bin ich jetzt ein bisschen überfragt ehrlicherweise, weil ich das so genau noch nie verglichen habe. Ansonsten stimme ich deinen Empfehlungen in allen Punkten zu.“`

- **Verbindliche Richtungs-Entscheidungen für `synthese.md`:**
  1. **Staffel 2+ & Doku-Serien + automatische Episoden-Thumbnails:**
     - Das Nachverarbeiten neuer Folgen/Staffeln zu bestehenden Serien kommt regelmäßig im Alltag vor → **Schnellweg für erkannte Serien/Profile mit sichtbarem Erkennungs-Banner** (*„Serie erkannt: … · Staffel X · [Ändern]“*) fest vorsehen.
     - Doku-Serien haben **keine** Sonder-Pflichtfelder, laufen als Modus (`Serie | Doku-Serie`) im selben Assistenten (Ziel `/Dokus/Doku-Serien`, Serien-Artwork wie bei Filmen/Dokus inkl. `#108`-Sender-/Videobild-Fallback) — **ergänzt um automatische `ffmpeg`-Episoden-Thumbnails (`<Folge>-thumb.jpg`) im Hintergrund-Worker**, sobald eine Folge kein Online-Vorschaubild vom Metadatendienst mitbringt (kein manueller Thumbnail-Auswahldialog pro Folge nötig!).
  2. **Bestands-Schutz & gezieltes Überschreiben auf dem NAS:**
     - Vorhandene `tvshow.nfo`-Stammfelder und vorhandene Serien-Bilder bleiben bei Bestandsserien **standardmäßig unverändert geschützt**; nur aktiv im Assistenten geänderte Stammfelder bzw. aktiv neu gewählte Artwork-Rollen werden gezielt aktualisiert, und die Übersicht weist transparent aus, was *unverändert behalten* vs. *aktualisiert* wird.
  3. **Direktlinks & SSRF-Härtung:**
     - Vorbestehende `fernsehserien.de`-SSRF-Lücke sofort über den IP-gepinnten Safe-Fetcher schließen **und** TMDb-TV-/TVDB-Direktlinks per reinem `urllib.parse` (ohne ausgehenden HTTP-Fetch auf die Nutzer-URL) im Suchfeld unterstützen.
  4. **Multi-Backdrops (bis 10) & `.webp` bei Serien:**
     - Vollständig im Serien-Assistenten und im Outbox→NAS-Transfer unterstützen (inkl. sauberer Bereinigung vorhandener `fanart-1..9`/`backdrop-1..9`-Dateien ausschließlich bei aktivem Backdrop-Override).

---

## 3. Zielartefakt jetzt fertigstellen

Schreibe nach dem gezielten Einzelrollen-Abgleich **ausschließlich** die vollständige Gesamtsynthese nach:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-serien-assistent-93/docs/sessions/2026-12-21-serien-assistent-93/synthese.md`
(mit klarer Rollen-Zuordnung `[produktberater]`, `[grafiker]`, `[advocatus]`, Konsens & dokumentiertem Dissens — z. B. 4 vs. 5 Schritte, Dropdown/Suchfilter vs. Freitext bei Episodenwahl —, Lizenz-/Referenzhinweisen, `## Offene Fragen & Prüfhinweise für den Bauplan` `(a)`/`(b)` sowie Executive Recommendation).
