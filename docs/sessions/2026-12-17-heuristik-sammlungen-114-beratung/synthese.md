# Synthese — Kreativteam-Vorab-Beratung: Heuristische Sammlungs-Vorschläge ohne KI (`ROADMAP #114` Heuristik-Stufe)

> **Sitzung:** 2026-12-17 · **Modus:** `beratung` · **Rollen:** `produktberater`, `grafiker`, `advocatus`, `scout`
> **Basis:** `marktrecherche.md` (Live-TMDb-Messung an 3 echten 2026er-Inbox-Filmen + 6 Dezember-Releases, 17.12.2026) + verifiziertes Code-Faktenpaket.
> **Charakter:** Vorab-Beratung. Kein technischer Bauplan, keine `Erlaubte Dateien` — der Bauplan entsteht durch den Host-Agenten am echten Code. Ungekürzte Rohoutputs: `produktberater.md`, `grafiker.md`, `advocatus.md`, `scout.md` (nebenan).

---

## 1. Kernthesen je Rolle

**[produktberater] — Scope-Wächter / MVP:**
- **Option A als Kern:** zentrales, fest eingebautes kuratiertes DE↔EN-Themenlexikon (~30–50 Einträge, mit dem Code versioniert) + optionale, flache Leitplanken pro Sammlung. Option B (rein manuell) = „Kometa-YAML im UI-Kleid" — abgelehnt. Option C (Lernen aus Bestand) taugt **nicht** als Hauptmechanismus (braucht ~10+ Titel/Sammlung, nicht erklärbar, Ausreißer kippen den Fingerabdruck), wohl aber als 1-Klick-„Regel-Vorschlag beim Bearbeiten" ab 8 Titeln.
- **Anti-Spam-Pflichtregeln:** Genre allein triggt nie (nur Verstärker); mind. 1 lexikon-gemappter Keyword-/DE-Signal-Treffer Pflicht; Stoppwort-Liste gegen Meta-Rausch; „Ruheschwelle" gegen zu breite Regeln; max. 2–3 Chips.
- **Ehrliche KI-Grenze:** nur transparent, in einem Satz benennbare Kriterien („Weihnachten, weil Keyword `christmas` + Dateiname `Sonntagsmärchen`"); kein Gradient/Scoring-„ähnlich wie" — sonst fragiler Pseudo-KI-Regelmotor.
- **Datenbanken reichen:** TMDb keywords (0 Zusatz-Requests) + DE-Plot + Dateiname/Sendeplatz; Wikidata/MDBList aktiv abgelehnt. Ehrliche Lücke: fremdsprachige Nischenstarts ohne DE-Plot werden von der Heuristik bewusst nicht vorgeschlagen.
- **Etappen:** Etappe 1 = flüchtiger Matcher + Chips + Sendeplatz-Erkennung + `parts[0]`-Korrektur (~200 Zeilen Python + ~50 JS); Etappe 2 = Leitplanken-Editor + Bestands-Vorschau + DE-Plot-Signal + TVDB-Tags.

**[grafiker] — UI/UX:**
- **Eine vereinheitlichte Vorschlags-Zeile** im `renderCollectionsPicker` zwischen Header und Auswahl-Chips (Linear-Triage-Muster: Vorschläge oben = Input, gewählte Chips unten = Output); Priorität TMDb-Filmreihe > Sendeplatz > Thema; max. 3 Chips + „+N weitere" als Inline-Expansion.
- **Explainability als immer sichtbares Sublabel** (`Quelle · Hinweis`, z. B. „disaster movie · Schlagwort"), NICHT als Tooltip-only (Touch/Smartphone); Tooltip nur als Redundanz; Screenreader-`aria-label` inklusive Begründung.
- **Absorption des bestehenden TMDb-Banners:** der Filmreihen-Treffer wird zum Primär-Chip der neuen Zeile (Feature-Toggle `enableUnifiedSuggestions` als Fallback) — vermeidet Doppel-Signale; Queue-Info „Film 1 von N" bleibt separate Kontextzeile.
- **Leitplanken-Block** in beiden Dialogen als einklappbares `<details>` „Automatisch vorschlagen bei …" mit flachen Feldern (Segmented Control Medienart, Pillen-Input Genres, Select FSK, Textarea Suchwörter „ein Wort pro Zeile", Input Präfixe) — konkretes HTML-Skelett im Rohoutput; Auto-Erkennung aus dem Sammlungsnamen nur als klar markierte, löschbare Vorbelegung („X als Suchwort vorbelegt — anpassen").
- **Konkreter Design-Fundbefund:** gestrichelte Sekundär-Chips mit `--border-light` haben in `superfood-light` nur ~1,3:1 Kontrast → Vorschlag `--text-muted` als Border-Farbe; `forced-colors`-Fallback; Sublabel-Size auf <640px anheben.

**[advocatus] — Risikoprüfer (`VERDICT: REVISE` — Konzept tragfähig nach Klärung von 5 Blockern):**
- **Kritischster Befund — Store-Round-Trip-Verlust:** `_normalize_stored_profile()` (collections.py Z. 281–329) baut Profile feldweise aus bekannten Feldern und **verwirft unbekannte**. Ein neues `rules`-Feld würde bei jedem Lese-Schreib-Zyklus — besonders beim Emby-Re-Import (`apply_import` → `update_collection_sync_metadata`) — **still verloren gehen** (kein Fehler, kein Log). Ebenso erkennt `update_collection()` Regeländerungen nicht als `meta_changed` → `sync_state` bleibt `synced`, Emby wird nie aktualisiert („lokal grün, Emby veraltet").
- **Fan-out-Frage ist architekturentscheidend:** „0 Zusatz-Requests" gilt nur pro Einzelfetch. Ein Bibliotheks-weiter Vorschlags-Scan ohne Klärung der Keyword-Quelle (frischer Fetch vs. NFO vs. neuer Cache) löst potenziell 1 TMDb-Request pro Titel aus — mit TMDb-ToS-Grauzone bei „nie ablaufendem" Cache.
- **Sicherheitsgrenzen:** Nutzer-Regex **verbieten** (waitress single-worker → eine ReDoS-Regex legt die ganze App lahm); Längen-/Array-Limits für neue Regel-Felder; NFKC + Bindestrich-Folding vor jedem Match; Casefolding-Grenze bei türkischem `ı` bewusst dokumentieren; Präfix-Matching gegen Dateinamen muss die bestehenden `realpath`-Confinement-Muster wiederverwenden.
- **Dossier-Widerspruch gefunden:** `marktrecherche.md` nennt TVDB-`tags` „bereits angebunden" — im Code (`mw_metadata.py` Z. 2060–2087) ist **kein `tags`-Lesen** erkennbar. Vor Planung der Serien-Heuristik am Code verifizieren.
- **„ - “-Splitting existiert bereits** (project_api.py Z. 476–479 → `parts[0]`); #114 Punkt 2 ist also eine **Korrektur-/Regressionsaufgabe**, kein Neubau. Regressionstalente: `Queen - Live Aid`, `Film - 2026`, `Blade Runner 2049`, Regex-Zweig-Prioritäten.
- **Rollback:** Etappe 1 strikt flüchtig (keine Persistenz, kein NFO-/Emby-Write) → per Alt-Image rückrollbar. Größte Einzelgefahr ist nicht die Heuristik-Qualität, sondern das stille Verlieren von Regeln.

**[scout] — Chancen:**
- **Top-Chance (S/Aufwand, sehr hoher Nutzen):** Sendeplatz-/Reihen-Präfixe (`Sonntagsmärchen`, `Terra X`, `Checker Tobi`) sind das **exakteste und billigste Signal** — redaktionell gesetzt, null API-Calls; bei Doku-Serien oft das einzig Sinnvolle.
- **Anti-Spam-Lerneffekt OHNE KI:** „Diesen Film nie wieder für diese Sammlung vorschlagen" (✕ am Chip) + `data/collection_feedback.json`; nach 20–30 Ablehnungen besser als jede gepflegte Liste — und exakt die Trainingsdaten der späteren KI-Stufe.
- **KI-Billigmacher jetzt:** (1) Vorschlags-/Ablehnungs-Protokoll als JSON-Log mitschreiben (unwiederbringliche Daten), (2) kanonischer Signalvektor als einzige Schnittstelle („Model-Swap" statt Neubau), (3) Explainability-Texte = fertige Few-Shot-Promptgrundlage.
- **Altbestand:** Batch-„Bestand durchleuchten" mit 2-Schritt-Review-Liste (erst Liste, dann bestätigen; nie Auto-Zuweisung) — aber **zeitlich nach** dem Einzel-Vorschlag, weil ein Bug sich bei 500 Treffern erst dort zeigt.
- **Mutig ok:** „Neue Sammlung ‚Zug-Filme' anlegen?"-Vorschlag bei Keyword-Häufung; „Sammlung ist dünn (<3)"-Hinweis. **Konzervativ:** keine Cast/Crew-Fingerabdrücke, keine Emby-Wiedergabedaten, kein Fuzzy-Matching in der Heuristik-Stufe.

---

## 2. Konsens im Team

1. **Heuristik-Modell = Option A-Hybrid:** festes kuratiertes Kernlexikon (mit Code versioniert) als Hauptmechanismus + **flache** optionale Leitplanken pro Sammlung (Medienart, Pflicht-/Ausschluss-Genre, max. FSK, eigene Suchwörter, Präfixe) in Etappe 2; Option C nur als optionaler 1-Klick-„Regel-Vorschlag beim Bearbeiten". Signalgüte-Reihenfolge einvernehmlich: **Sendeplatz-/Dateinamen-Präfix > TMDb-Keyword (lexikon-gemappt) > DE-Plot-Wortstamm > Genre (nur Verstärker, nie Auslöser)**.
2. **Umgang mit neuen 2026er-Releases:** TMDb-Keywords + deutscher Plot + Dateiname ergänzen sich und reichen; die 5 Live-Edge-Cases (Plot-Motiv statt Keyword, generische Genres, Tippfehler/Unicode-Hyphen, Meta-Rausch, 0–2 Keywords bei Nischenstarts) sind durch NFKC-/Bindestrich-Normalisierung, Stoppwort-/Alias-Liste und Mehrkanal-Matching abgedeckt. Titel ohne jedes Signal bekommen bewusst **keinen** Vorschlag (kein Leerlauf-Hinweis in der UI).
3. **Datenbank/NFO-Strategie:** TMDb `append_to_response=...,keywords` (Film **und** TV, mit getrennter Pfad-Normalisierung `keywords.keywords` vs. `keywords.results`) + lokale DE-Signale; **keine** zusätzliche externe API; **keine** neuen Python-Pakete (PSF-Bordmittel `unicodedata`/`re`); TVDB-`tags` nur nach Code-Verifizierung. **Keywords werden in Etappe 1 nicht in NFOs geschrieben** — rein flüchtig im Matcher; kuratierte Emby-Tags wären ein eigenes, separat freizugebendes Feature.
4. **UI-Integration:** eine ruhige Vorschlags-Zeile am bestehenden Picker in allen 4 Einstiegen, immer sichtbares Alltags-Sublabel als Begründung, max. 3 Chips, Klick = 1-Klick-Zuweisung über die bestehende #112-API; kein UND/ODER-Formeleditor, kein Nutzer-Scoring, keine separate Vorschlags-Seite; Alltagssprache durchgängig (ROADMAP #116).
5. **Etappen-Schnitt:** Etappe 1 = flüchtig, keine Store-Schema-Änderung, kein NFO-/Emby-Write, vollständig rollback-fähig; Etappe 2 = Leitplanken-Persistenz (erst nach Round-Trip-Fix), Bestands-Vorschau/-Batch, DE-Plot-/TVDB-Signale, Feedback-/Signal-Protokoll. Sendeplatz-Präfixe gehören in **dieselbe** Vorschlags-Kette wie das Themen-Lexikon (gleicher Matcher, gleiche UX).

---

## 3. Dokumentierter Dissens & verworfene Alternativen

### Dissens-Punkte (nicht glattgebügelt)

| # | Thema | Positionen | Auflösungsvorschlag in dieser Synthese |
|---|---|---|---|
| D1 | **„Scoring" vs. „keine Gewichte"** | [advocatus] fordert „Scoring + Schwellenwert" gegen False-Positive; [produktberater] lehnt „Gradient/Scoring" als Pseudo-KI ab und will harte UND-Kette. | Beide meinen im Kern dasselbe Schutzziel. Auflösung: **deterministische Signalzählung** (Anzahl unabhängiger Signal-Kanäle: Präfix / Keyword / Plot) statt Gewichts-Scoring; keine Nutzer-Gewichte, keine Schwellwert-Feinjustierung. Als ADR fixieren (siehe (a) Q6). |
| D2 | **Ablehnungs-Feedback & Protokoll: Etappe 1 oder 2?** | [scout] will `collection_feedback.json` + Vorschlags-Log **jetzt** (Trainingsdaten unwiederbringlich); [advocatus] warnt, jede neue Persistenz am Collections-Store sei ohne Round-Trip-Fix stiller Datenverlust; [produktberater] streicht es aus dem MVP. | [grafiker] liefert den Ausweg: Ablehnen in Etappe 1 **nur sitzungslokal/flüchtig** (Wizard-State/`sessionStorage` pro Film), persistentes Feedback-/Signal-Protokoll als **eigener, atomarer Store** (nicht im Sammlungs-JSON) in Etappe 2. So bleibt Etappe 1 rollback-frei und die KI-Brücke ist nicht verloren. |
| D3 | **FSK-Grenze: Etappe 1 oder 2?** | [scout]: FSK ist „already in the response", harter Filter für S; [produktberater]: `max_fsk` gehört zu den Leitplanken = Etappe 2. | Auflösung: In Etappe 1 darf FSK nur als **im Lexikon hart eingebaute** Ausschlussregel erscheinen (z. B. Märchen ≤ 12), kein Nutzerfeld; die bedienbare FSK-Leitplanke kommt mit dem Leitplanken-Block in Etappe 2. |
| D4 | **TMDb-Banner absorbieren?** | [grafiker] will das bestehende `renderTmdbCollectionBanner` in die neue Chip-Zeile absorbieren (Doppel-Signale vermeiden); [produktberater]/Auftrag behandeln das Banner als bewährtes Vorbild, ohne Absorption zu fordern. | Echte sichtbare Verhaltensänderung → **Entscheidungsfrage an Alex** (siehe (a) Q2). Technisch beides machbar; grafikers Toggle-Fallback hält es reversibel. |
| D5 | **TVDB-`tags`-Planungsgrundlage** | [scout] priorisiert TVDB-Tags für Serien („stärker als TMDb-Keywords"); [advocatus] hat im Code **keinen** Tags-Lese-Pfad gefunden und widerspricht damit dem Dossier. | Serien-Signalquelle ist **ungeklärt** bis zur Code-Verifizierung (siehe (b) H3). Für Etappe 1 (Film-Fokus) ohne Konsequenz; Serien-Heuristik darf erst nach Befund fest eingeplant werden. |
| D6 | **Lexikon-Pflegeort** | [scout] schwebt pflegbares JSON (`data/sendeplatz_prefixes.json`) vor, das Alex per UI erweitern kann; [produktberater] will das Kernlexikon als Code-Dict versioniert (Review-Engpass bewusst bei Alex' Meldung + nächster Gate-Lauf). | Auflösung: **Kernlexikon = Code** (versioniert, testbar, keine Schema-Falle), **Präfix-/Suchwort-Erweiterungen pro Sammlung = UI-Leitplanken** (Etappe 2). Scouts separates Präfix-JSON ist als Middle-Way dokumentiert, aber mit Etappe-2-Leitplanken funktional abgedeckt. |

### Verworfene Alternativen (mit Begründung)

- **Option B — rein manuelle Regeln je Sammlung:** Kometa-YAML-Hölle in Kleinformat; 30+ Min Einrichtzeit, Nomenklatur-Wissen nötig (`duringcreditsstinger`, U+2011) — [produktberater], Konsens.
- **Option C als Hauptmechanismus (Fingerabdruck-Lernen):** erst ab ~10 Titeln zuverlässig, nicht erklärbar, Ausreißer-kritisch — nur als „Regel-Vorschlag beim Bearbeiten" erhalten ([produktberater]).
- **Wikidata P921 / MDBList / Trakt / IMDb-Scraping:** Latenz + bei 2026er-Titeln fast immer leer bzw. Zusatz-Key/Freemium/ToS-Bruch; Wikidata bleibt als Doku-Fallback in `ROADMAP #109` geparkt — nichts stillschweigend gelöscht ([produktberater], [advocatus], Dossier).
- **TMDb-Keywords als `<tag>` in NFOs (tinyMediaManager-Weg):** Emby-Tag-Flut, Rückimport-Duplikate, Drift bei Emby-seitiger Änderung — Etappe 1 rein flüchtig; kuratierte Tags nur als eigenes Feature mit Einzel-Freigabe ([advocatus], [produktberater]).
- **`rapidfuzz` / Fuzzy-Matching:** Falsch-Positive bei kurzen Tokens (`train`↔`brain`), C++-Wheel im NAS-/Gate-A2-Image; **`snowballstemmer`:** kein Mehrwert gegen gezielte Wortstamm-Präfixe — Python-Bordmittel gewinnen ([scout] konservativ, Dossier, [advocatus]).
- **UND/ODER-Formeleditor & Nutzer-Gewichte/Scoring:**plex-Jellyfin-Anti-Pattern; Kipppunkt zum wartungsintensiven Pseudo-KI-Regelmotor — harte Produktgrenze als ADR ([advocatus] §5.2, [produktberater]).
- **Freies Regex durch Nutzer:** ReDoS auf single-worker waitress = ganzseitiger App-Hang — unverrückbare Sicherheitsgrenze, literal nur Substring-/Token-/Präfix-Match ([advocatus] §4.1).
- **Auto-Zuweisung ohne Bestätigung; Emby-Wiedergabedaten & Cast/Crew-Fingerabdruck in der Heuristik-Stufe:** bewusst konservativ bzw. KI-Stufe ([scout]).
- **Separate „Sammlungs-Vorschläge"-Seite/-Tab:** alles lebt im bestehenden Picker ([produktberater]).

---

## 4. Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

Nur echte Produkt-/Scope-Entscheidungen — jeweils mit begründeter Default-Option, Entscheidung bleibt bei Alex:

- **Q1 — Etappe-1-Scope „rein flüchtig" bestätigen?** Soll Etappe 1 bewusst **ohne** jede Persistenz neuer Regel-Felder, ohne NFO-`<tag>`-Schreiben und ohne Emby-Write auskommen (nur Vorschlags-Chips + Zuweisung über die bestehende #112-API)?
  **Empfehlung: Ja.** Begründung: vollständige Rückrollbarkeit per altem Image; [advocatus]' Round-Trip-Blocker ist damit für Etappe 1 entschärft. Trade-off: Leitplanken und Bestands-Vorschau dauern bis Etappe 2.
- **Q2 — TMDb-Filmreihen-Banner absorbieren?** Das bestehende Banner „TMDb schlägt vor: Sammlung ‚…'" (film_wizard.js) würde [grafiker] zufolge zum Primär-Chip der neuen einheitlichen Vorschlags-Zeile (kein Doppel-Signal), mit Feature-Toggle als Fallback.
  **Empfehlung: Ja, mit Toggle.** Trade-off: sichtbare Verhaltensänderung an einem Ort, der Alex schon funktioniert — im ersten Handtest bewusst gegenprüfen.
- **Q3 — Ablehnungs-Feedback: wie persistent in Etappe 1?** [scout] drängt auf persistenten ✕-Lerneffekt + Vorschlags-Protokoll (KI-Trainingsdaten); [advocatus]/[produktberater] bremsen wegen Persistenz-Risiken.
  **Empfehlung: Etappe 1 nur session-lokales Ausblenden pro Film; persistentes Feedback-/Signal-Protokoll als eigener atomarer Store in Etappe 2.** Trade-off: einige Trainingsdaten aus der Übergangszeit fehlen — verkraftbar, da das Protokoll in Etappe 2 ohnehin erst läuft, wenn die Heuristik steht.
- **Q4 — Vollständige Liste der bestehenden Sammlungsnamen vom NAS.** Das Lexikon muss Alex' reale Sammlungen abdecken, sonst sieht er beim ersten Handtest keine Treffer. Beispiele bekannt (Weihnachten, Doku - Entdeckung der Welt (ÖR), Doku - Checker Tobi, Doku - Afrika) — die **Vollständigkeit** (und welche davon „ohne sprechenden Namen" sind) kann nur Alex/NAS liefern.
  **Empfehlung: „erst klären" — fehlende Information: `name`-Felder aller `data/collections/*.json` (oder Embys Sammlungsliste).**
- **Q5 — #114-Punkt-2-Semantik: Korrigieren statt neu bauen?** [advocatus] hat verifiziert: das „ - "-Abschneiden auf `parts[0]` **existiert bereits**. Zielkonform wäre: **bekannte Sendeplatz-Präfixe gezielt erkennen** (dann `parts[1]` als Suchtitel + Präfix als Sammlungssignal) **plus Regressionsschutz** für echte „ - "-Titel — statt die generische Splitting-Logik umzubauen.
  **Empfehlung: Ja, gezielte Präfix-Erkennung + Regressionstests; generisches Verhalten unverändert lassen.** Trade-off: `Queen - Live Aid` bleibt sicher, aber unbekannte Präfix-Muster (z. B. neue Sendeplätze) brauchen Lexikon-/Leitplanken-Nachrüstung.
- **Q6 — Produktgrenzen als ADR festzurren?** (1) kein Nutzer-Regex, (2) keine UND/ODER-Verschachtelung/Nutzer-Gewichte, (3) Genre nie Alleinauslöser, (4) keine Auto-Zuweisung ohne Klick.
  **Empfehlung: Ja, alle vier als bewusste Nicht-Anforderungen im Bauplan-ADR fixieren.** (1) ist zusätzlich Sicherheitsgrenze (`sicherheits-frage`-potential bei Aufweichung). Trade-off: mächtigere Filter bleiben bewusst der KI-Stufe vorbehalten.
- **Q7 — FSK-Leitplanke: Etappe 1 oder 2?** ([scout] vs. [produktberater], Dissens D3).
  **Empfehlung: Etappe 2** als bedienbare Leitplanke; in Etappe 1 nur lexikon-interne FSK-Ausschlüsse. Trade-off: „Kinderfilme"-Sammlungen sind in Etappe 1 noch nicht FSK-gedeckelt.

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

**Datenpfad & Store (höchste Priorität, vor jedem Persistenz-Design):**
- **H1:** `_normalize_stored_profile()` (gui/core/collections.py Z. 281–329) byte-genau gegenprüfen: Welche Felder überleben einen Lese-Schreib-Zyklus? Round-Trip-Verlust für künftige `rules`-Felder als **Testfall** festhalten (inkl. `rules` mit unerwartetem Typ / verschachtelten Objekten). Entscheidung explizit im Bauplan: unbekannte Felder durchreichen (mit Validierung) vs. explizite Feldliste — [advocatus] warnt vor beider Nebenfolgen.
- **H2:** `update_collection()` / `update_collection_sync_metadata()` / `apply_import()` (emby_connector.py Z. 923–979) und `emby_pending.py` (`reconcile_pending_and_sync_state`, Z. 323 ff.) verifizieren: `meta_changed`-Logik, erlaubte `sync_state`-Übergänge, Re-Import-Verhalten einer Sammlung mit Regeln, „Quelle der Wahrheit"-Frage (selbstverstärkender Loop Emby→Vorschlag→Emby).
- **H3:** **TVDB-`tags`:** In `mw_metadata.py` Z. 2060–2087 ist kein Tags-Lesen erkennbar — widerspricht `marktrecherche.md`. Am echten Code + Live-Response verifizieren (`/series/{id}/extended` → `tags`?), bevor Serien-Heuristik TVDB-Tags einplant (Dissens D5).
- **H4:** TMDb-`keywords`-Fehlerpfade als Testfälle: fehlt / `null` / `{"keywords": []}` (Film) vs. `{"results": []}`/`{"results": null}` (TV) / Partial-Ausfall eines `append_to_response`-Teils; expliziten getesteten Helper `_extract_tmdb_keywords(payload, media_type)` für die Film/TV-Asymmetrie einplanen; robustes Verhalten für `manual`/`mediathek`/`ofdb`/`ytdlp`-Zweige (laufen nie über TMDb → keyword-los).
- **H5:** Keyword-Durchreiche-Kette prüfen: werden Metadaten aus `fetch_movie_nfo_data` (Schritt 1) ans Frontend (Schritt 2, Picker) durchgereicht, oder braucht der Vorschlag einen eigenen Endpunkt (`/api/collections/suggest`)? Timing des TMDb-Fetches im Film-Assistenten verifizieren ([produktberater] Prüfhinweis 3).
- **H6:** Fan-out-/Cache-Entscheidung dokumentieren: Woher bezieht der Matcher seine Signale — (a) frischer Einzelfetch (Etappe 1), (b) NFO, (c) neuer Cache? Nur (a) erfüllt „0 Zusatz-Requests"; bei (c) TMDb-ToS-Refresh/Verfalls-Mechanismus einplanen ([advocatus] §3/§8).
- **H7:** Emby-Sync-Last: `resolve_item`-Cache-Verhalten im Einzel-Sync-Pfad (`sync_collection` nach `update_collection`, system_api.py Z. 1266–1267), `_check_emby_rate_limit`-Geltungsbereich (nur manuelle Endpunkte oder auch `sync_all`/Pending?), fehlendes Mengen-Limit in `_normalize_items` — Warnung/Kappung ab N Titeln vor dem Sync prüfen; NFO-Backup-IO-Burst (max 3 `.bak.*` pro Datei) bei Batch-Zuweisungen.
- **H8:** Emby-Rückschreibeverhalten auf Alex' Setup („Metadata in media folders") klären — bestimmt, ob `<tag>`-Drift-Sorgen real oder hypothetisch sind; bestätigen, dass kein anderer Codepfad als `patch_nfo_fields` jemals `<tag>` schreibt.

**Dateinamen-/Scan-Regressionen (#114 Punkt 2):**
- **H9:** Bestehendes „ - "-Splitting (project_api.py Z. 476–479) + Inbox-Präfix-Kandidat (Z. 1959–1962) mit konkreten Regressionstests abdecken: `Queen - Live Aid`, `Some Movie - 2026`, `Blade Runner 2049`, `Series - Staffel 1`, `Series - Folge 1`, `Series - S01E02`, Ordner endet nicht auf Video-Basisname (`Video - [2026]`); Regex-Zweig-Prioritäten (S01E02-Zweig vor `\s+-\s+`-Split) festhalten. Präfix-Erkennung nur bei exaktem Match + Trenner (` - `, ` – `, `: `), nie bei Teilwort ([produktberater] Prüfhinweis 4).
- **H10:** Welche Sammlungsnamen liegen real in `data/collections/*.json` (Worktree-Testdaten / NAS-Export) — Lexikon-Abdeckung dagegen prüfen, sonst Handtest taub ([produktberater] Prüfhinweis 1, hängt mit Q4 zusammen).

**Normalisierung & Grenzen ( Matcher-Härtung):**
- **H11:** Zentrale Normalisierungs-Funktion vor **jedem** Match: NFKC, alle Bindestriche `\u2010`–`\u2015`/`\u2212` → `-`, `casefold()`, Dedupe; Casefolding-Lücke bei türkischem `ı`/`İ` bewusst als dokumentierte Grenze (kein Locale-Trick); bekannte TMDb-Typos (`metereologist`) als Lexikon-Aliase statt Fuzzy.
- **H12:** Limits für alle künftigen Nutzerfelder (Anzahl Suchwörter, Länge je Wort, Präfixanzahl) nach Vorbild `_validate_name`/`_validate_description`; Präfix-/Suchwort-Eingaben **literal** behandeln (Regex-Metazeichen escaping), Control-Char-/Pfad-Muster aus collections.py wiederverwenden.
- **H13:** Stoppwort-Liste zentral pflegen (`duringcreditsstinger`, `aftercreditsstinger`, `sequel`, `prequel`, `independent film`, `based on novel or book`, `fiction`, …) — nur lexikon-gemappte Keywords zählen.

**Frontend/UI:**
- **H14:** Hat `renderCollectionsPicker` in **allen 4 Einstiegen** identische DOM-Struktur (Container-Shape, `.mw-collections-header`)? [grafiker] konnte nur film_wizard/nfo_editor-Pfade lesen — die Serien-Ansicht und den NFO-Agent am Code gegenprüfen; Injektionspunkt der Vorschlags-Zeile je Einstieg festlegen.
- **H15:** Ist `tmdbCollectionBannerEl` Sibling oder Child des Picker-Containers (Entscheidung Banner-Absorption via Event vs. DOM, Q2)?
- **H16:** `#collections-new-dialog`/`#collections-manage-dialog`: form-Submit validiert aktuell nur `name`+`description` — prüfen, ob der Leitplanken-Block ins bestehende `body`-Objekt erweiterbar ist oder eine eigene Route (`/api/collections/{id}/rules`) braucht; `<details>`-im-`<dialog>`-Focus auf Safari/iOS handtesten.
- **H17:** Kontrast der neuen Chips gegen **alle 5 Themes** validieren — insbesondere gestrichelte Border: `--border-light` ist in `superfood-light` (~1,3:1 auf `#fafaf9`) nicht tragend; [grafiker]s Alternative `--text-muted` messen; `forced-colors`-Fallback; Sublabel 0.74rem auf <640px anheben; Chip-Dichte am 375px-Viewport + 13"-Monitor handtesten.
- **H18:** Race-Condition Picker-Vorschlag vs. Löschung im Manage-Dialog (`collections:deleted`-Event-Invalidierung); langlebige Vorschau-Zähler-Debounce; „bereits zugeordnet"-Zustand visuell mit bestehender `mw-collection-chip`-Pille decken.

**Teststrategie & Betrieb:**
- **H19:** Parametrisierte Matcher-Fixtures aus den 3 Inbox-Filmen + 6 Kontrollstarts der Live-Messung (deterministisch, kein Mock-Overhead); Akzeptanzkriterium-Formulierungen: „Stop! That! Train! → Katastrophenfilme · Schlagwort", „Pickpocket → Krimi (Plot `Mafiafamilie` + Keywords)", „Pressure → Weltkrieg/Historie (Keywords + Genre Historie)", „Sonntagsmärchen - Die Sterntaler → Märchen-Sammlung + Suchtitel `Die Sterntaler`".
- **H20:** TMDb-Attribution bleibt auch für die Keyword-Nutzung sichtbar; Matcher-Laufzeit-Budget (<5 ms pro Titel, Keyword-Prüfung vor Plot-Prüfung — schnellster Pfad zuerst); Bestandsgröße (Anzahl NFOs auf dem NAS) für die Batch-Planung in Etappe 2 erfragen/messen ([scout]); optionale spätere Signale (Emby `UserData.PlayCount`, OFDb-Felder) nur als Prüfhinweise für die KI-Stufe notieren, nicht einplanen.

---

## 5. Quellen, Referenzen & Lizenzen (Compliance)

| Referenz | Verwendung | Lizenz / Status |
|---|---|---|
| TMDb API v3 (`keywords` via `append_to_response`) | Signallieferant Film/TV | TMDb Terms of Use: nicht-kommerziell + sichtbare Attribution (im Projekt vorhanden); **flüchtige Nutzung unbedenklich**, persistenter Cache nur mit Refresh/Verfall (TMDb empfiehlt ≤ 48 h) und ohne Weitergabe als Eigen-DB ([advocatus] §8) |
| TheTVDB API v4 (`extended` → `tags`?) | Geplantes Serien-Signal | Key vorhanden; **Verfügbarkeit des Tags-Felds im Code ungeklärt (H3)** — erst nach Verifizierung einplanen |
| Wikidata P921 (CC0) | **nicht genutzt** — verworfen (Latenz, bei 2026-Releases leer); bleibt als Doku-Fallback in `ROADMAP #109` | CC0, keine Probleme, da nicht angebunden |
| Kometa (Plex Meta Manager) | nur Muster-/Anti-Pattern-Referenz (Genre+Keyword+FSK als Goldstandard; YAML-Hölle als Warnung) | GPL-3.0 — **Keyword-/Themen-Listen dürfen nicht übernommen werden** (Ansteckungsrisiko); Lexikon ist eigene Schöpfung ([advocatus] §8) |
| Plex Smart Collections / Jellyfin Auto Collections / tinyMediaManager | Wettbewerbs-/Anti-Pattern-Analyse (Emby-`<tag>`-Falle) | nur Beschreibung, keine Assets/Code übernommen |
| Linear-Triage-Chips / Apple Music Smart Playlists / Notion-Tag-Vorschläge | reine Interaktionsmuster (Sublabel-Begründung, flache Regelzeilen, gestrichelter „Vorschlag"-Rand) | keine kopierten Assets; Mobbin-Connector war in dieser Sitzung plan-limitiert — Muster aus dokumentierten Web-/Produktbeschreibungen ([grafiker] §6) |
| Python-Bordmittel `unicodedata`, `re` | Normalisierung/Matching | PSF-Lizenz, 0 neue Pakete; `rapidfuzz` (MIT) & `snowballstemmer` (BSD-3) **abgelehnt** (Begründung §3) |
| `marktrecherche.md` (diese Sitzung) | Faktenbasis Live-Messung 17.12.2026 | eigene Erhebung; externe Web-Befunde paraphrasiert, keine Drittanbieter-Screenshots im Repo |
| Kuratiertes DE↔EN-Themenlexikon | geplanter Code-Inhalt | eigene Schöpfung, keine Drittlizenz |

**Offene Lizenz-/Freigabe-Blocker:** keine. (TMDb-Cache-Frage ist nur relevant, falls Etappe 2 einen persistenter Keyword-Cache will — dann H6-Refresh-Mechanismus als Bedingung.)

---

## 6. Executive Recommendation für Alex

**1. Empfehlung:** Option A-Hybrid in **zwei getrennten Gate-A2-Etappen**: Etappe 1 = rein flüchtiger Heuristik-Matcher (kuratiertes Kernlexikon ~30–50 Themen + Stoppwörter + NFKC-Bindestrich-Normalisierung) mit TMDb-Keywords am bestehenden Abruf (0 Zusatz-Requests), Sendeplatz-Präfix-Erkennung im Scan/Inbox-Flow und **einer** ruhigen Vorschlags-Zeile mit Alltags-Sublabel im bestehenden Sammlungs-Picker aller 4 Einstiege — ohne jede neue Persistenz, ohne NFO-`<tag>`, ohne Emby-Write. Etappe 2 (nach Handtest-Bewährung und nach Round-Trip-Fix des Sammlungs-Stores) = Leitplanken pro Sammlung, Bestands-Vorschau/-Batch und das persistenten Ablehnungs-/Signal-Protokoll als KI-Brücke.

**2. Kurzbegründung:** Die Live-Messung an Alex' echten 2026er-Filmen belegt, dass Keyword + deutscher Plot + Dateiname ohne KI schon scharfe, erklärbare Vorschläge liefern („Stop! That! Train!" → Katastrophenfilme; „Sonntagsmärchen" → Märchen); der Marktvergleich zeigt, dass genau diese Kombination (Genre+Keyword+FSK) der Goldstandard ist — solange man die zwei Falle meidet: Emby-`<tag>`-Flut (durch flüchtiges Matching) und Regel-Baukasten-Explosion (durch flache Leitplanken + ADR-Grenzen).

**3. Trade-off / Risiko:** Das eingebaute Lexikon bedeutet: neue Themen brauchen einen Code-Umlauf statt UI-Pflege (bewusster Engpass bei Alex, dafür deterministisch und testbar). Die Heuristik bleibt bei Nischen-/fremdsprachigen Titeln stumm — akzeptable Lücke bis zur KI-Stufe. Größtes technisches Risiko ist nicht die Heuristik, sondern der vom Risikoprüfer gefundene **stille Regel-Verlust im Sammlungs-Store** — deshalb Etappe 1 ohne Persistenz; wer die Leitplanken trotzdem sofort will, akzeptiert dieses Risiko. Zeitbild: KI-Umsetzung Etappe 1 grob ~250 Zeilen (ein schlanker Gate-Lauf); der menschliche Engpass liegt bei Alex: Lexikon-Sichtung ~15–30 Min, Handtest an 3–5 Inbox-Filmen, zwei Etappen-Freigaben.

**4. Alex-Entscheidung (konkret):** Bitte vor dem Bauplan beantworten: (Q1) Etappe 1 rein flüchtig — ja/nein? (Q2) TMDb-Banner zum Chip absorbieren — ja/nein? (Q3) Ablehnung erst session-lokal, persistent ab Etappe 2 — ok? (Q4) Vollständige Liste deiner NAS-Sammlungsnamen nachreichen? (Q5) #114 Punkt 2 als Präfix-Korrektur + Regressionstests statt Neubau — ok? (Q6) Die vier Produktgrenzen (kein Nutzer-Regex, kein UND/ODER, Genre nie Allein-Auslöser, keine Auto-Zuweisung) als ADR fixieren — ja/nein? (Q7) FSK-Leitplanke in Etappe 2 — ok?

---

*Erstellt vom Kreativteam (`ceo-planner`) am 2026-12-17 im Modus `beratung`. Kein Bauplan, keine Codeänderungen. Rohoutputs ungekürzt nebenan; alle Rollen zitierpflichtig nachvollziehbar gehalten. Normale Code-Prüfhinweise (Abschnitt (b)) stoppen den Lauf bewusst nicht — sie sind Arbeitsaufträge an den Host-Agenten am echten Code.*
