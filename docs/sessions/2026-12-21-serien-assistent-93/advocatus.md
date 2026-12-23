<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d66a2e01cffefQiW4fXnzCJ7wC | Rolle: advocatus | Session: ses_d66a261fdffeYbqO6PO4H2WkGV | Modell: opencode-go/deepseek-v4-pro -->

Ich prüfe die drei risikokritischsten, konkret benannten Stellen gezielt nach (Override-Vertrag, Gruppen-State, SSRF-/Pfadfläche), um nicht aus dem Faktenpaket zu raten.



## Advokatus-Gutachten — Serien-Assistent #93 Stufe 2 (präventiv, kein Gate)

**Kurzfazit:** Der gefährlichste Punkt ist nicht die Technik, sondern ein *stiller* Bestands-Schutz ohne sichtbaren Vertrag: Heute überspringt die Transfer-Logik bestehende `tvshow.nfo`/Artwork kommentarlos und schreibt nur `mw_data/set`. Das verhindert Datenverlust, aber es *verschweigt* dem Nutzer, dass seine bewussten Änderungen verworfen werden — genau das, was eure eigenen `frontend-trust-redesign-audit.md`-Regeln verbieten. Zweitgrößtes Risiko: die URL-Direkteingabe erweitert die SSRF-Fläche, und ich habe einen konkreten Hinweis, dass `fernsehserien.de` NICHT über die gehärtete Mediathek-Validierung läuft. Drittens: `activeSeriesGroupFiles` ist globaler, client-seitig setzbarer Zustand ohne Sequenzschutz beim Gruppen-/Filmwechsel. Bevor ein Bauplan entsteht, muss Alex **drei** Dinge entscheiden (unten), der Rest sind verifizierbare Prüfaufträge.

---

### 1) Schritte & wo die Bestands-Entscheidung sichtbar wird

Ich rekonstruiere aus dem Faktenpaket: (1) Detektieren/Quelle wählen, (2) Serie identifizieren, (3) Episoden holen+matchen, (4) Bestätigen+Vorschau, (5) Übertragen. Die riskante Bestands-Entscheidung gehört in **Schritt 4** — und zwar als *eigenständiger, nicht überspringbarer* UI-Zustand („N Folgen werden angelegt; M bestehende Dateien bleiben unverändert“), nicht als Fußnote im Transfer. Der aktuelle `nas_transfer`-Pfad kopiert nur eine Einzeldatei per rsync plus `startswith(clean_title)`-Begleitdateien und hat — anders als der Movie-Pfad mit `protect_existing=True` — **keinen expliziten Schutzvertrag**, sondern verlässt sich auf „überspringt, was schon da ist“. Das ist Zufall, kein Vertrag. Zudem ist mir die exakte Schritt-Beschriftung im ROADMAP-Text nicht im Faktenpaket enthalten — falls die 4/5 Schritte anders geschnitten sind, betrifft das nur die UI-Stelle, nicht die Substanz.

### 2) Override-Vertrag für bestehende Serien (Kernstück)

Ich teile in drei Klassen mit unterschiedlichem Default — **das ist der Dissens-Punkt, nicht die Granularität**:

| Klasse | Inhalt | Default | Override |
|---|---|---|---|
| **A. Stamm-NFO** | Title, Plot, Year, Genre, Premiere, etc. | **Nie anfassen**, wenn Datei existiert | explizites Opt-in pro Feldgruppe |
| **B. Verwaltet** | `mw_data/set` (Collection-Zuordnung) | **immer schreiben** (wie heute) | — |
| **C. Artwork** | poster, backdrop, logo, banner | **Nie überschreiben**; nur fehlende ergänzen | explizit „Bild ersetzen“ je Datei |

Der entscheidende Punkt: **„nicht angefasst“ darf nie still sein.** Jede übersprungene Datei muss als „behalten (unverändert)“ sichtbar aufgelistet werden. tinyMediaManager macht es genauso — es ist nicht nur UX, es ist der einzige Weg, die `never-silently-overwrite`-Regel einzuhalten.

**Verifiziert:** `_get_series_meta_files` (processor.py:11–28) liefert nur `tvshow.nfo` + je Server *eine* Variante poster/backdrop/logo/banner. **Multi-Backdrops (`backdrop1.jpg`, …) und `webp`-Varianten sind NICHT im Satz** — d. h. der Transfer kennt sie nicht und überschreibt/verwirft sie nie (gut), aber der Vertrag muss **explizit** sagen: „Multi-Backdrop & webp liegen außerhalb des Stufe-2-Umfangs und bleiben unangetastet.“ Sonst suggeriert „Backdrop überschreiben“ eine Kontrolle, die es für `backdrop2.jpg` gar nicht gibt.

**Offene Semantik (ich rate nicht):** (a) Ist „Stamm-NFO aktualisieren“ ein Merge in die bestehende `tvshow.nfo` oder ein gezieltes Feld-Patching wie heute bei `mw_data/set`? (b) Welche Felder zählen als „Stamm“ vs. „verwaltet“? (c) Gilt der Vertrag symmetrisch für den Rückbau des alten NFO-Agenten? Diese drei muss der Bauplan definieren, nicht ich.

### 3) Sicherheits-Invarianten & Prüfaufträge (kein Exploit-Wissen nötig)

**Verifiziert stark:** Die Mediathek-URL-Abrufe sind vorbildlich gehärtet (`_validate_mediathek_url_target`, mw_metadata.py:3752): Schema-Whitelist http/https, Domain-Whitelist, DNS-Auflösung **aller** IPs mit Block von `is_global`-Verletzungen, Redirect-Re-Validierung je Hop (`SafeMediathekRedirectHandler`), Hop-/Größen-/Timeout-Grenzen und **gepinnte IP-Verbindung** (`_PinnedHTTPHandler`) gegen DNS-Rebinding.

**Konkreter Bruch gefunden:** `get_fernsehserien_episodes` (mw_metadata.py:658–672) nimmt `series_name_or_url` und ruft `fetch_html_with_retry` mit eigenem Kontext — **NICHT** über `_validate_mediathek_url_target`/`_fetch_mediathek_html_safe`. Wenn dieses Argument eine beliebige URL akzeptiert, ist das eine SSRF-fähige Fläche *neben* der gehärteten. **Prüfauftrag an den Host-Agenten (vor Bauplan):** alle Caller von `get_fernsehserien_episodes` und den neuen TMDb-TV-/TVDB-URL-Pfaden darauf prüfen, dass **jede** vom Nutzer beeinflussbare URL durch die IP-gepinnte Validierung läuft — nicht nur die Mediathek.

**Invarianten, die gelten müssen:**
- **`nas_show_folder`:** exakt *ein* Pfadsegment, `clean_series_name_for_fs` + `limit_filename_length`, serverseitig unter dem Ziel-Root aufgelöst (nie absoluter Pfad — der Code wirft dafür bereits in Rename-Kontexten `RuntimeError`). Client-Eingabe darf nie als Pfadpräfix durchgereicht werden.
- **Symlinks/TOCTOU:** Ziel-Root darf Symlinks nicht aus dem Show-Ordner heraus auflösen; Validierung muss beim Konsum erneut erfolgen, nicht nur beim UI-Abschicken.
- **Gruppen `files[]`:** serverseitig re-validieren (existiert, liegt im erwarteten Inbox/Outbox-Root) — der Client kann beliebige `files[]` senden (app.js:5254 setzt `payload.files` direkt).
- **Staged-Fallback (#108) ohne `currentProject`:** darf keinen projekt-gebundenen Pfad annehmen; braucht eigenes, explizit begrenztes Root statt `currentProject`-Ableitung.

### 4) Race/Abort/Sequenz & Wechsel

`activeSeriesGroupFiles` ist module-global + `globalThis`, gesetzt nur in `startSeriesGroupWorkflow` (app.js:13598), reset an wenigen Stellen. Risiken:
- **Gruppe→Film→Gruppe:** Ein Wechsel zu Film setzt `currentProject` zurück, aber `activeSeriesGroupFiles` kann veralten und beim nächsten Gruppen-Abschicken in `payload.files` leaken (Zeile 5254). Reset muss bei **jedem** Routen-Eintritt erfolgen, nicht nur beim Gruppenstart.
- **In-flight-Fetch:** Such-/Episoden-Abrufe brauchen Request-ID/Sequenz + `AbortController`; Antworten, die nach einem Gruppenwechsel eintreffen, müssen verworfen werden (sonst übernimmt die UI Metadaten der alten Serie in den neuen Kontext).
- **`currentProject=""` als Gruppen-Sentinel** ist fragil: ein liegengebliebener `currentProject` aus dem Filmfluss darf nie als Gruppenkontext gelesen werden.

### 5) Stufenweiser Rückbau

Abhängigkeiten: `#context-movie` ist eine versteckte Brücke zu `#context-series`; `#preview-modal-overlay`, NFO-Agent Serie und Duplikat-Upgrade-Modal hängen am alten Fluss; ROADMAP #46 (Profil-Dropdown-Refresh) ist eine **geteilte** Abhängigkeit, keine serien-exklusive — deren Rückbau kann den Profil-Upload auch an anderer Stelle brechen. Reihenfolge: neuer Fluss parallel → Welle-2-Stresstest grün → erst dann `#context-movie`-Brücke, dann `#context-series`, dann Preview-Overlay, dann NFO-Agent, dann Duplikat-Modal, **#46 zuletzt** (nach explizitem Check der Dropdown-Refresh-Nutzer). Kein Rückbau-Schritt ohne Regressionstest auf die restlichen.

---

### Dissens (gewollt)

1. **URL-Direkteingabe TMDb-TV/TVDB in Stufe 2 ablehnen.** Namenssuche deckt TMDb-TV/TVDB bereits ab; Direkt-Link erweitert die SSRF-Fläche (und den Prüfaufwand) für marginalen Nutzen. Empfehlung: Stufe 2 auf fernsehserien.de/Mediathek beschränken, TMDb-TV/TVDB-URL-Link zurückstellen.
2. **„Nie überschreiben“ als Default, aber mit Sichtbarkeits-Pflicht.** Stilles Überspringen ist ein Trust-Verstoß, auch wenn es nichts kaputt macht. Der Outcome „M Dateien unverändert behalten“ muss aktiv angezeigt werden.
3. **Single-Backdrop-Logik ist ein latenter Korrektheitsfehler, kein Doku-Gap.** Wer „Backdrop ersetzen“ anbietet, aber nur `backdrop.jpg` kennt, erzeugt bei Serien mit `backdrop2.jpg`+ eine falsche Erwartung. Entweder Multi-Backdrop in den Vertrag aufnehmen oder die UI-Granularität ehrlich benennen.

### Was Alex wirklich entscheiden muss (nicht ich)

1. **Override-Default:** alles behalten (empfohlen) vs. Stamm-NFO automatisch aktualisieren — und die Granularität (A/B/C wie oben?).
2. **URL-Direkteingabe-Umfang:** TMDb-TV/TVDB jetzt oder zurückstellen?
3. **Multi-Backdrop/webp:** im Stufe-2-Umfang oder explizit ausgeschlossen?

### Offener Informationsbedarf (`[advocatus] benötigt:`)

1. **Ist `get_fernsehserien_episodes` SSRF-gehärtet?** (akzeptiert es beliebige URLs? läuft es durch die IP-gepinnte Validierung?) — entscheidungsrelevant für Q3/Scope.
2. **Exakte 4/5-Schritt-Labels** aus dem ROADMAP-Text (beeinflusst nur die UI-Stelle der Bestands-Entscheidung).
3. **Ein Screenshot der bestehenden Serien-/Duplikat-Chip-Ansicht** — ohne ihn ist die konkrete Override-UI-Bewertung spekulativ.
4. **Feldliste „Stamm-NFO“** (welche Felder gehören zu A vs. B) — der Bauplan muss sie definieren, nicht ich erraten.

**Hinweis vorab:** Die beiden Screenshots liegen vor, aber ich kann sie nicht auswerten — dieses Modell unterstützt keine Bild-Eingabe (`Cannot read image`). Screenshot-Befunde muss ich daher auslassen; das ist keine Info-Anforderung, sondern eine Modellgrenze. Ich arbeite ausschließlich mit den verifizierten A-Antworten und Alex' verbindlichen B-Entscheidungen weiter.

---

## Aktualisiertes Advokatus-Risikogutachten

### Was Alex bereits entschieden hat (verbindlich, nicht mehr offen)

1. Bestand default behalten, nur aktiv geänderte Felder/Rollen gezielt updaten, Übersicht „behalten vs. aktualisiert“.
2. fernsehserien.de-SSRF schließen + parse-only TMDb-TV/TVDB-Direktlinks, **keine** User-URL-Abrufe.
3. Multi-Backdrop (bis 10) + WebP vollständig in Wizard/Transfer; Cleanup existierender Folgen nur bei aktivem Backdrop-Override.
4. Staffel-2+-Fälle → sichtbarer known-series/profile Schnellweg-Banner.
5. Ein Wizard für Serie+Doku-Serie ohne abweichende Pflichtfelder; automatische Episode-Thumbs für fehlende Online-Bilder.

Damit ist mein früherer Dissens **Punkt 1 (TMDb-TV/TVDB-URL ablehnen)** durch Alex überholt — und zwar auf die sicherere Weise: parse-only (kein Abruf). Ich nehme den Dissens zurück. **Punkt 3 (Multi-Backdrop) hat Alex gegen meinen „ausschließen“-Vorschlag entschieden** → das erhöht den Umfang spürbar; daraus folgt unten ein konkreter Governance-Blocker, kein erneuter Dissens.

---

### 1) URL-Parser & Safe-Fetch — Invarianten (keine neuen Exploit-Details)

**Bestätigte Lage:** Mediathek-Pfad ist bereits vorbildlich (Domain-Allowlist, globale-IP-Prüfung, Redirect-Re-Validierung, IP-Pinning, Size/Timeout). `fernsehserien.de` (search_api.py:476–483 + mw_metadata.py:658–673) ist eine **bestätigte SSRF-Fläche**: roher Substring-Test, dann `fetch_html_with_retry` ohne Host-/IP-Prüfung/Pinning.

Invarianten, die der Bauplan zwingend festschreiben muss:

- **Parse-only-Trennung als Prinzip:** TMDb-TV/TVDB-Direktlinks werden *ausschließlich* mit `urllib.parse` auf ID/Slug geparst; der Abruf erfolgt **nur** gegen offizielle API-Hosts mit fester Basis-URL (nie gegen die Nutzer-URL selbst). Kein Pfad, an dem eine Nutzer-URL als Request-Ziel durchgereicht wird.
- **fernsehserien.de:** Host-Exakttest (nicht Substring, nicht `endswith`-Umgehung über `evil-fernsehserien.de`) + kanonischer Slug (whitelist-regex, `quote`/`unquote`-Roundtrip), Abruf **über** den bestehenden Safe-Fetch-Pfad (Allowlist + globale-IP + IP-Pinning + Redirect-Re-Validierung). Der heutige `fetch_html_with_retry`-Direktaufruf (Zeile 672) muss ersetzt, nicht ergänzt werden.
- **Rückwärtskompatibel harten:** Jede *neue* Fetch-Funktion muss denselben Pinning-Handler (`_PinnedHTTPHandler`) nutzen; kein neuer paralleler Fetch-Weg. Das ist die einzige Invariante, die verhindert, dass die Lücke in sechs Monaten ein zweites Mal entsteht.

**Code-first-Verifikationspflicht (Host-Agent, vor Merge):** alle Aufrufer von `get_fernsehserien_episodes` auf den Safe-Fetch migriert; Grep-Beweis, dass keine Nutzer-URL mehr an `fetch_html_with_retry`/`urlopen` durchgereicht wird.

### 2) Bestands-NFO/Artwork Override-Vertrag (initial)

Alex' Entscheidung deckt sich mit meiner A/B/C-Trennung — ich präzisiere nur die *verbindlichen* Details:

- **Default:** Datei existiert → unverändert behalten. Kein stilles Verwerfen, kein stilles Überschreiben.
- **„Aktiv geändert“ heißt:** nur Felder/Rollen, die der Nutzer im Wizard erkennbar verändert hat, werden gezielt gepatcht (nicht Merge der ganzen Stamm-NFO). `mw_data/set` bleibt immer verwaltet.
- **Übersichtspflicht:** pro Datei/Feld ein Zweizustand „behalten (unverändert)“ vs. „aktualisiert“, **vor** der Aktion sichtbar. Das ist die operative Umsetzung eurer Trust-Audit-Regel.
- **Nicht anfassen = sichtbar listen**, nie still überspringen.

Offene Semantik, die in **(b) Bauplan** geklärt werden muss (nicht von mir zu raten): exakte Feldliste „Stamm“ vs. „verwaltet“; ob der Patch in die bestehende `tvshow.nfo` inline schreibt oder `mw_data`-Block erweitert.

### 3) Multi-Backdrop/WebP + atomare/retry-sichere Übergabe

Hier liegt der **größte neue Umfang** und mein einziger Governance-Blocker:

- **Namenssatz:** `_get_series_meta_files` kennt heute nur Einzelnamen (`backdrop.jpg`, etc.). Multi-Backdrop/WebP erfordert die Erweiterung um `fanart-1..9`/`backdrop-1..9` (bzw. Server-Äquivalente) und WebP-Varianten. **Invariante:** Cleanup existierender Folgen (`fanart-2..9`, `backdrop-2..9`) darf **nur** bei aktivem Backdrop-Override laufen — nie im Default-Pfad. Ein Default-Cleanup wäre eine irreversible Bestandsänderung außerhalb jeder sichtbaren Entscheidung und verletzt Entscheidung 1.
- **Atomarität/Retry:** Die Übergabe (Kopieren + NFO-Patch + Cleanup) muss als *eine* transaktionale Einheit konzipiert sein: erst Ziel vollständig aufbauen (temp-Name), dann atomar umbenennen; NFO-Patch nach erfolgreichem Kopieren; Cleanup als **letzter, idempotenter** Schritt („löschen nur, was nachweislich ersetzt wurde“). Ein Retry nach Abbruch darf nie einen halben Zustand hinterlassen (z. B. neues Backdrop ohne zugehörigen NFO-Verweis oder umgekehrt).
- **Symlink-/Pfadgrenze bleibt:** alle Artwork-Namen weiter über `resolve_confined_profile_path`-analoge Confinement-Logik, kein Nutzer-String als Pfadbestandteil.

### 4) Automatische ffmpeg-Thumbs — operational/security safeguards

Alex hat die **Scope-Erweiterung** beschlossen (automatische Thumbs statt vorher explizit ausgeschlossenem manuellen Auswahlaufwand). Das ist ein neuer, von mir **akzeptierter, aber benennungspflichtiger** Umfangszuwachs:

- **Nur bestehende bounded Pipeline:** ffmpeg-Szenen von repräsentativer Episode ist Mechanismus #108 — Thumb-Generierung darf ausschließlich diesen bestehenden, begrenzten Mechanismus wiederverwenden (festes `-ss`, `-frames:v 1`, Größen-/Bitraten-Limit, Timeout, keine neuen ffmpeg-Flags erfinden).
- **Sicherheits-Invarianten:** Ausgabepfad zwingend `<Folge>-thumb.jpg` **im** Episoden-/Show-Ordner, serverseitig abgeleitet (nie aus Client-Dateiname); kein Shell-`subprocess` mit Nutzer-Input interpoliert (Argument-Liste, nicht String-Shell); Abbruch/Fehler → kein halbgeschriebenes `-thumb.jpg` zurücklassen (temp + rename).
- **Der bekannte `thumb`-Rückgabewert-Bug bei TMDb ohne Still** ist der eigentliche Trigger: der Bauplan muss den Bug *fixen*, nicht umgehen — sonst generiert der neue Thumb-Pfad gegen einen ständig leeren Trigger.

### 5) Race/Abort/Sequenz + Gruppenwechsel + Fallback

- **`activeSeriesGroupFiles`** bleibt module-global + `globalThis`. **Pflicht:** Reset bei *jedem* Routen-Eintritt (Film, Einzel-Serie, Gruppe), nicht nur im Gruppenstart — sonst leakt ein veraltetes `files[]` in `payload.files` (app.js:5254). Die verifizierte Stelle bestätigt die Lücke.
- **Such-/Episoden-Loads:** Request-ID/Sequenz + `AbortController`; eintreffende Antworten nach Gruppenwechsel verwerfen. Sonst Metadaten-Kreuzkontamination Serie A → Serie B.
- **Staged-Fallback (#108) bei leerem `currentProject`:** darf keinen projekt-gebundenen Pfad annehmen; braucht explizit begrenztes Root. Da Gruppen `currentProject=""` setzen, muss der Fallback als **First-Class-Zustand** („Gruppenkontext, Root = Gruppe“) behandelt werden, nicht als „kein Projekt“-Fehlerpfad.

### 6) Governance-Blocker & 4-vs-5-Schritt-Dissens

**Blocker (Stufe-Freigabe):** Entscheidung 3 (Multi-Backdrop+WebP+Cleanup) sprengt den ursprünglichen Stufe-2-Zuschnitt. Das ist kein inhaltlicher Dissens mehr, sondern ein **Stage-Governance-Punkt**: Der Umfang (Erweiterung `_get_series_meta_files`, atomare Übergabe, bedingter Cleanup, Thumb-Bugfix) ist mehr als „ein Feature-Schritt“. Empfehlung: Stufe 2 in **zwei Freigabe-Einheiten** schneiden — (2a) Wizard+Override-Vertrag+SSRF-Fix+parse-only-Links, (2b) Multi-Backdrop/WebP+Cleanup+atomare Übergabe+Thumbs. Das ist produktiv, nicht verzögernd: (2a) ist ohne (2b) sicher releasbar, (2b) braucht eigene Verifikation.

**4-vs-5-Schritt-Dissens — entscheidet Alex, nicht ich:** Der Unterschied ist rein UI-schnittlich, nicht substanziell. 4 Schritte = Detektieren/Quelle → identifizieren → matchen → bestätigen+übertragen; 5 Schritte = die Bestands-Übersicht („behalten vs. aktualisiert“) als *eigenen* Schritt herauslösen. **Meine Empfehlung: 5 Schritte**, weil Alex' Entscheidung 1 die Übersicht zwingend *sichtbar vor* der Aktion verlangt — als eigener Schritt ist sie nicht mehr überspringbar und erfüllt die Trust-Audit-Regel strukturell statt per CSS. Trade-off: ein Schritt mehr Klickweg. **Entscheidung:** Alex legt fest, ob „Bestands-Übersicht“ Schritt 4 (in der Bestätigung) oder eigener Schritt 5 ist — ich empfehle eigenen Schritt.

### Was noch in (b) Bauplan muss (nicht (a), nicht von mir zu raten)

- Exakte Feldliste Stamm vs. verwaltet NFO.
- Server-spezifische Multi-Backdrop-/WebP-Namen je Emby/Jellyfin (nicht erfinden — aus `artwork_validators` ableiten).
- Cleanup-Matching-Regel „was gilt als ersetzt“ (Namens-/Präfix-Gleichheit? ID in NFO?).

### Offener Informationsbedarf

Keiner mehr — die entscheidungsrelevanten Fakten (SSRF-Fläche, parse-only-Lage, Thumb-Bug, `files[]`-Leak) sind verifiziert, Alex' Entscheidungen liegen verbindlich vor. Die Screenshots bleiben durch die Modellgrenze (keine Bild-Eingabe) ungeprüft; da Alex die UI-Entscheidungen (1, 4, 5) bereits getroffen hat, ist das kein Blocker für die Risikobewertung.
