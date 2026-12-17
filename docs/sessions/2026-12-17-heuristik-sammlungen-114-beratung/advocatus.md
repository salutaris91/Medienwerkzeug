# Rohoutput `advocatus` — Kreativteam-Sitzung 2026-12-17, Modus `beratung`

> Ungekürzter Rohoutput des Subagenten `advocatus` (Risikoprüfer).
> Basis: `marktrecherche.md` + Faktenpaket des Auftrags + gezielte Lese-Stichproben an den vorgegebenen risikokritischen Stellen. Schreibgeschützte Vorab-Beratung, kein Bauplan.

---

# Advocatus-Gutachten — Heuristische Sammlungs-Vorschläge (`ROADMAP #114`), Vorab-Risikoprüfung (Modus `beratung`)

> Schreibgeschütztes Konzept- und Datenlage-Gutachten. Kein Code, keine Dateiänderungen. Befunde stützen sich auf die Pflichtlektüre (`marktrecherche.md`) und gezielte Lese-Stichproben an den vorgegebenen, risikokritischen Stellen. Alle „im Bauplan zu prüfen“-Punkte sind explizit markiert und müssen am echten Code verifiziert werden — ich rate sie nicht.

---

## 0. Zentrale Erkenntnis vorab (roter Faden)

Das Konzept ist fachlich sauber und die Datenlage (TMDb `keywords` via `append_to_response`, 0 Zusatz-Requests) ist real belastbar. Die **drei systemischen Risiken** sind:

1. **Store-Round-Trip-Verlust:** `_normalize_stored_profile()` baut das Profil-Dict **explizit aus bekannten Feldern** und verwirft unbekannte. Jedes neue Regel-Feld (`rules`, `heuristics`, `keywords` …) würde **bei jedem Laden und Wiederspeichern verloren gehen** — insbesondere über den Emby-Re-Import-Pfad (`apply_import` → `update_collection_sync_metadata` → `_normalize_stored_profile` → `_save_profile_unlocked`). Das ist ein **still-schweigender Datenverlust**, kein sichtbarer Fehler.
2. **`update_collection()` kennt die neuen Felder nicht:** Es verarbeitet nur `name`/`description`/`tmdb_collection_id`. Eine Regeländerung wird daher **nicht als `meta_changed` erkannt**, `sync_state` bleibt `synced`, und die geänderte Sammlung wird **nie zu Emby gesynct**. Das Feature würde „lokal grün, Emby veraltet“ liefern.
3. **Fan-out-Explosion beim Vorschlags-Scan:** Die Frage, ob der Matcher „flüchtig“ (nur NFOs/Metadaten im Speicher) oder „live gegen TMDb“ läuft, ist architekturentscheidend. Ohne persistierten Keyword-Cache löst ein Bibliotheks-weiter Vorschlags-Scan potenziell einen TMDb-Request **pro Film/Serie** aus — die „0 Zusatz-Requests“-Zusage gilt nur relativ zum ohnehin laufenden Einzelfetch, nicht relativ zum Scan über die ganze Bibliothek.

Diese drei Punkte sind **Blocker-Kandidaten für die Bauplan-Phase**, nicht kosmetisch. Details folgen in den Abschnitten.

---

## 1. Datenintegrität & Emby-Sync (Zyklus-Problem)

### 1.1 Der konkrete Round-Trip-Datenverlust (kritisch)

Verifiziert in `gui/core/collections.py`:

- `_normalize_stored_profile(raw, fallback_id)` (Z. 281–329) konstruiert das zurückgegebene Dict **feldweise**: `id`, `name`, `description`, `tmdb_collection_id`, `created_at`, `updated_at`, `emby_id`, `sync_state`, `connector_hint`, `cover_artwork_id`, `backdrop_artwork_id`, `items`. **Jedes Feld, das nicht in dieser Liste steht, fällt beim Laden weg.**
- `get_collection()` (Z. 403–413) und `update_collection()` (Z. 495–496) sowie `update_collection_sync_metadata()` (Z. 622–623) laden **ausschließlich über `_normalize_stored_profile`**.
- `update_collection_sync_metadata()` speichert danach **nur das normalisierte** Dict (Z. 655–657).

**Folge:** Wenn das Feature ein Feld `rules` (oder ähnlich) in `data/collections/<uuid>.json` legt, wird es beim nächsten beliebigen Lese-Schreib-Zyklus entfernt. Der gefährlichste Pfad ist der **Emby-Re-Import (#113)**: `apply_import()` ruft für „link“/„conflict“ `update_collection_sync_metadata(target_id, …, items=…)` auf (emby_connector.py Z. 952–957) — **dabei gehen die Regeln einer aus Emby importierten Sammlung verloren, ohne dass irgendjemand es merkt**, weil kein Diff/Log den Verlust anzeigt.

**Merkposten für den Bauplan (verifizieren, nicht raten):**
- Muss `_normalize_stored_profile` so erweitert werden, dass **unbekannte Felder round-trip-fähig durchgereicht** werden (z. B. `preserved = {k:v for k,v in raw.items() if k not in known}` und beim Speichern mitführen), oder müssen die neuen Felder **explizit** in die Normalisierung aufgenommen werden (inkl. Validation)? Beides hat Konsequenzen; ein stilles Durchreichen unbekannter Felder öffnet wiederum eine Verwundbarkeit, wenn ein Feld mal bösartig/invalid ist.
- Konkret zu prüfen: Verhalten von `_normalize_stored_profile` bei einem Feld `rules` **mit unerwartetem Typ** (z. B. `rules: "string"` statt `list`) und bei tief verschachtelten Objekten.

### 1.2 Zyklus „importiert → Regeln → Re-Import“

Verifiziert in `emby_connector.py`:

- `preview_import()` (Z. 865–913) klassifiziert BoxSets über `by_emby`, `by_name`, `by_tmdb` als `linked`/`conflict`/`new`.
- `apply_import()` (Z. 923–979) merged beim Link **nur `items`**: `items=list(local["items"]) + new_items` (Z. 956). `_normalize_items` dedupliziert anschließend per `realpath(nfo_path)` (collections.py Z. 249–278) — das ist sauber gegen Item-Duplikate.
- **Aber:** Die Merge-Logik kennt **kein Feld `rules`**. Kombiniert mit 1.1 heißt das: Re-Import einer Sammlung mit Regeln = **Regelverlust** (über die Normalisierung) bzw. Regeln werden schlicht nicht berücksichtigt.

**Weitere Zyklus-Risiken:**
- **Quelle der Wahrheit uneindeutig:** Emby kann `name`, `description`, `tmdb_collection_id` und `items` zurückschreiben. Wenn die Vorschlagsmaschine aus Emby-Daten (Namen, Genres, `ProviderIds`) wieder Vorschläge ableitet, entsteht ein **selbstverstärkender Loop**: Vorschlag → Annahme → Sync zu Emby → Emby-Daten fließen in den nächsten Vorschlag ein. Ohne explizite „Quelle der Wahrheit“-Regel (lokal gewinnt vs. Emby gewinnt) driftet die Sammlung.
- **`sync_state`-Kollisionen:** `update_collection()` setzt `sync_state="pending"` **nur** bei `meta_changed` und nur wenn `emby_id` gesetzt **und** `sync_state in ("local","synced")` (Z. 532–533). Eine Sammlung im Zustand `conflict` wird durch eine lokale Regeländerung **nicht** auf `pending` gesetzt → Regeländerung bleibt unsynchronisiert und unsichtbar.

**Merkposten für den Bauplan (verifizieren):**
- Tatsächliche `sync_state`-Überschreibungslogik in `emby_connector.py` / `emby_pending.py` (`reconcile_pending_and_sync_state`, Z. 323 ff.) genau lesen: Welche Zustandsübergänge sind erlaubt, wann wird `conflict` gesetzt, und was passiert, wenn eine **regelbasierte** Sammlung (mit `rules`-Feld) durch `reconcile_*` neu geschrieben wird?
- Wie wird `meta_changed` künftig um `rules` erweitert, damit Regeländerungen korrekt `pending` auslösen?

### 1.3 500-Titel-Anwachsen (items[]-Reverse-Index, Lock-Hierarchie, NFO-Menge)

Verifiziert:

- `_normalize_items` (Z. 249–278) hat **kein Mengen-Limit**; ein Reverse-Index über `realpath(nfo_path)` als **In-Memory-Dict** pro Sammlung. 500 Einträge sind funktional ok, aber:
- `sync_collection()` (emby_connector.py Z. 465–501) iteriert über **alle** `profile["items"]` und ruft **pro Item** `resolve_item(...)` auf (Z. 482–484), das wiederum `_fetch_library_media_items()` (Z. 268–274) trifft bzw. den Cache nutzt. Danach `assign_items(boxset_id, resolved_ids)` als **ein POST mit allen IDs** (Z. 397–398, 501).
  - **Performance-Falle:** 500 Titel → bis zu 500 `resolve_item`-Aufrufe + eine große Mutation. Je nachdem ob `cached_items` durchgereicht wird (`sync_all` Z. 715–730 reicht den Cache durch), ist das erträglich, aber der Einzel-Sync-Pfad (`sync_collection` nach `update_collection`, system_api.py Z. 1266–1267) übergibt **keinen** expliziten Cache → `resolve_item` fetched potenziell **pro Item** die Bibliothek.
- **Lock-Hierarchie** (collections.py Z. 47–51): `get_profile_operation_lock(pid)` → `_collections_lock` → `_pending_lock` → leaf locks. Ein 500-Titel-Sync hält während des gesamten Fan-outs die `_collections_lock` bzw. den Profile-Lock → **andere Sammlungs-Operationen und ggf. das UI blockieren**. `_load_all_unlocked()` (Z. 332–366) parst bei jedem `list_collections`/`create`/`update` **alle** Profile vollständig; bei vielen Sammlungen × vielen Items wächst die Latenz quadratisch-artig.
- **NFO-Menge:** Das Anlegen/Umbenennen schreibt pro betroffenem NFO einen **Backup** (`.bak.*`, max 3 via `_prune_nfo_backups`, nfo_mutation.py Z. 584–638). Eine Regel, die 500 Titel einer Sammlung zuordnet, die beim Annehmen **NFOs patcht** (wenn das Feature `<set>` schreibt), erzeugt bis zu 500 × (1 Schreib + 1 Backup) Dateioperationen. Kein Datenverlust-Risiko, aber IO-Burst + Backups.

**Merkposten für den Bauplan (verifizieren):**
- Prüfen, ob `resolve_item` im `sync_collection`-Pfad den `cached_items`-Parameter tatsächlich erhält, oder ob pro Item ein Voll-Fetch erfolgt (Z. 465–501 im Detail).
- Prüfen, ob es ein **Mengen-Limit** für `items` gibt (vermutlich nein) und ob ein Limit (z. B. Warnung ab N) die 500-Titel-Explosion abdämpft, **bevor** der Sync startet.
- Greift das Emby-Rate-Limit (`_check_emby_rate_limit`, max 5/min) auch im `sync_all`/Pending-Queue-Pfad oder nur auf den manuellen `/collections/emby/*`-Endpunkten (system_api.py Z. 1320/1371/1399/1427)? Ein 500-Titel-Sync ohne Rate-Limit kann Emby mit Requests fluten.

---

## 2. Emby-`<tag>`-Falle & NFO-Schreibstrategie

Verifiziert in `nfo_mutation.py`:

- `patch_nfo_fields` unterstützt **ausschließlich** die Felder `fsk` (`<mpaa>`), `genres`, `collections` (`<set>`), `title`, `year`, `plot` (SINGLE_VALUE_TAGS, Z. 19–24). **Es gibt keinen `<tag>`-Schreibpfad.**
- `extract_nfo_collections` / `normalize_nfo_collections` lesen **nur `<set>`** — bestehende Emby-`<tag>`-Elemente in NFOs werden weder gelesen noch verstanden, **aber byte-schonend erhalten** (das Patchen greift nur die selektierten Felder an).

### 2.1 „Flüchtig im Matcher“ + kuratierte Tag-Untermenge — ist das sicher?

**Grundsätzlich ja — unter einer Bedingung:** Die flüchtige Variante (Keywords nie in NFOs persistieren, nur im Vorschlags-Matcher matchen) ist **die einzig sichere Variante gegen die Emby-`<tag>`-Falle**. Sie erzeugt keine Tag-Flut, keine Rückimport-Duplikate, kein Löschrisiko. Die Marktrecherche (tinyMediaManager-Fall) bestätigt genau das.

**Risiken bleiben trotzdem:**

1. **Optionale kuratierte Tag-Untermenge schreiben** = der riskante Teil. Sobald *irgendein* Keyword als `<tag>` in ein NFO geschrieben wird, gilt:
   - **Emby-Tag-Flut** ist durch die Kuratierung *begrenzt*, aber nicht null: Schon ein einziger falsch kuratierter Tag (`metereologist`, `independent film`) landet dauerhaft in Embys globaler Tag-Ansicht.
   - **Rückimport-Duplikate:** Emby importiert `<tag>` in seine UI; schreibt Emby Tags zurück in die NFO (je nach Emby-Konfig), entstehen Duplikate, weil das Medienwerkzeug die Tags nicht merge-tauglich kennt (kein `<tag>`-Pfad).
   - **Löschen bei Emby-seitiger Änderung:** Das ist der gefährlichste Fall: Wenn Emby ein Tag entfernt/umbenennt und die NFO zurückschreibt, und das Medienwerkzeug später ein `<set>`-Patch macht, bleibt das `<tag>`-Feld **unberührt erhalten** (byte-schonend) — es gibt also keine Zerstörung, aber auch **keine Wiederherstellung/Harmonisierung**. Der Zustand „Emby hat es entfernt, NFO hat es noch“ driftet.

2. **Bestehende NFOs, die bereits Emby-Tags tragen:** Diese werden vom `<set>`-Patch **nicht angefasst** (gut), aber die Vorschlagsmaschine **sieht sie auch nicht** als Quelle (nur `<set>` wird extrahiert). D. h. bereits vorhandene Emby-Tags sind für den Matcher **unsichtbar** → verpasste Vorschläge, keine Duplikat-Erzeugung. Das ist sicher, aber ein Feature-Gap.

**Empfehlung (Advocatus-Position):** In **Etappe 1 keinerlei `<tag>`-Schreibzugriff** — rein flüchtiges Matching. Falls Alex Tags in NFOs will, muss das als **eigene, separat freigegebene Etappe** mit eigener Merge-/Conflict-Logik für `<tag>` gebaut werden (nicht im selben PR wie der Matcher).

**Merkposten für den Bauplan (verifizieren):**
- Bestätigen, dass `patch_nfo_fields` wirklich keinen `<tag>`-Pfad hat und dass kein anderer Codepfad (z. B. Emby-Sync-Rückweg) `<tag>` in NFOs schreibt.
- Prüfen, ob Emby im aktuellen Setup überhaupt NFOs zurückschreibt (Emby „Save metadata to media folders“), sonst ist die „Löschen bei Emby-seitiger Änderung“-Sorge hypothetisch — aber im Bauplan festhalten.

---

## 3. TMDb-API-Risiken

Verifiziert in `mw_metadata.py`:

- Film-TMDb (Z. 2226–2250): `append_to_response=release_dates` — **noch kein `keywords`**. Liest `title`, `overview`, `year`, `fsk` (aus `release_dates`), `genres`, `belongs_to_collection`.
- TV-TMDb (Z. 2088–2108): `append_to_response=content_ratings` — **kein `keywords`**. Liest `title/name`, `overview`, `first_air_date`, `fsk` (DE), `genres`.
- TVDB v4 (Z. 2060–2087): `extended` — liest `name`, `overview`, Übersetzungen (deu), `firstAired`, `contentRatings` (deu), `genres`. **Das `tags`-Feld wird im Rückgabewert nicht abgefragt**, obwohl die Marktrecherche annimmt, dass `extended` es liefert. **Das muss am Code verifiziert werden** — hier klafft eine Lücke zwischen Dossier und Implementierung.

### 3.1 Filme/Serien OHNE TMDb-ID (Fehlerpfade)

Die `fetch_movie_nfo_data`-Verzweigung ist eindeutig: `manual`/`local_info` (Z. 2114–2135), `mediathek` (Z. 2136–2195), `ytdlp`/`youtube`/URL (Z. 2196–2199), `ofdb` (Z. 2200–2225) **durchlaufen nie den TMDb-Zweig**. Ihr Rückgabewert enthält **kein `keywords`-Feld** (bzw. liefert `genres` aus anderen Quellen).

**Folgen für die Heuristik:**
- Manuelle Treffer, Mediathek, OFDb, frische Starts ohne TMDb-Eintrag → **0 Keywords**. Der Matcher muss auf `None`/fehlend/leer robust sein, sonst `KeyError`/`TypeError` auf `data["keywords"]["keywords"]`.
- Die Marktrecherche bestätigt: gerade diese Titel (fremdsprachige Nischen, Mediathek) haben 0–2 Keywords, aber Genres + deutschen Plot. **Die Heuristik muss also zwingend Genres + deutschen Plot als gleichberechtigte Signalquelle behandeln**, nicht nur Keywords — sonst versagt sie genau bei der Zielgruppe „nicht-TMDb-gestützte Titel“.

**Merkposten für den Bauplan (verifizieren):**
- Exakte Fehlerbehandlung: Was passiert bei `keywords` **fehlt**, `keywords: null`, `keywords: {"results": []}` (TV) vs. `keywords: {"keywords": []}` (Film), oder `keywords: {"results": null}`? Partial-Antworten von TMDb (z. B. wenn ein `append_to_response`-Teil fehlschlägt) müssen abgefangen werden.
- Latenz/Rate-Limit: `make_tmdb_request` + `fetch_json_with_retry` sind vorhanden, aber es gibt **kein erkennbares Keyword-Cache**. Wenn der Vorschlags-Scan **live** TMDb anfragt, ist das ein Bibliotheks-weiter Fan-out. **Entscheidend zu klären:** Liest der Matcher Keywords aus (a) frisch gefetchtem Einzelfetch, (b) bereits in NFOs persistierten Daten, oder (c) einem neuen Cache? Nur (a)/(b) erfüllt „0 Zusatz-Requests“; (c) wirft Lizenz-/Refresh-Fragen auf (siehe §8).

### 3.2 API-Asymmetrie Film/TV als Stolperfalle (wichtig)

- Film: `data["keywords"]["keywords"]` (Liste von `{id, name}`).
- TV: `data["keywords"]["results"]` (Liste von `{id, name}`).

Ein einziger gemeinsamer Helper, der `keywords["keywords"]` liest, **wirft bei Serien `KeyError`**. Das ist die klassische Stolperfalle. Im Bauplan als **explizite, getestete Normalisierungsfunktion** fordern (`_extract_tmdb_keywords(payload, media_type)`), plus die TVDB-`tags`-Asymmetrie (`extended` → `tags`, Liste von Strings, **ohne IDs**).

**Merkposten für den Bauplan (verifizieren):**
- Existiert die TVDB-`tags`-Abfrage im `extended`-Aufruf wirklich und mit welchem exakten JSON-Pfad? (Z. 2060–2087 lesen — dort sehe ich **kein** `tags`.)

---

## 4. Benutzerdefinierte Suchwörter/Regeln (Sicherheitsgrenzen)

### 4.1 ReDoS (kritisch, wenn freie Regex erlaubt)

- Deployment ist `waitress` (single-worker laut `requirements.txt`). Ein **ReDoS** (katastrophales Backtracking bei Nutzer-Regex wie `(a+)+$`) blockiert den **einzigen** Worker → gesamte App hängt, kein zweiter Worker fängt es auf.
- **Empfehlung (hart):** Nutzer-Eingaben **niemals als Regex** kompilieren. Nur **literale Substring-/Token-/Wortstamm-Präfix-Matches** mit fixer, begrenzter Länge. Regex (falls überhaupt) nur für **interne, kuratierte** Muster, nie für Nutzer-Strings. Das ist eine Sicherheitsgrenze, kein Komfortdetail.

### 4.2 Eingabelängen-/Array-Limits (wichtig)

- `_validate_name` (max 200), `_validate_description` (max 2000), `validate_connector_hint` (max 240) existieren als Muster. **Neue Regel-Felder brauchen eigene Limits**: max. Anzahl Suchwörter pro Sammlung, max. Stringlänge pro Suchwort, max. Anzahl Regelblöcke, max. Tiefe. Ohne Limits: JSON-Store-Overflow, UI-Performance, DOS via riesigem Payload.
- `_normalize_items` (Z. 249–278) hat **kein** Mengen-Limit — siehe §1.3.

### 4.3 Unicode-Normalisierung (wichtig, aus Live-Befund)

- **Live-Befund U+2011** (`high‑stakes mission`) → **NFKC + Bindestrich-Normalisierung Pflicht** (alle `\u2010`–`\u2015`, `\u2212` → `-`).
- **Casefolding:** Python `str.casefold()` ist deterministisch und **nicht** locale-abhängig — die „TR-Probleme“ (türkisches `ı`/`İ`, deutsches `ß`) sind **kein Locale-Bug, aber ein Matching-Bug**: `casefold` bildet `ß → ss`, `ı` bleibt `ı` (foldet nicht zu `i`), `İ` → `i̇`. Für DE/EN-Themen meist unkritisch, aber bei türkischen Titeln (Marktrecherche: *Recep Ivedik 8*!) können `ı`-haltige Suchwörter/Titel **nicht** matchen. Im Bauplan als bewusste Entscheidung dokumentieren (nicht stillschweigend ignorieren).
- **Community-Tippfehler** (`metereologist`): keine Fuzzy-Matching-Pflicht — stattdessen **kuratiertes Lexikon** mit Synonym-/Tippfehler-Einträgen (deterministisch, erklärbar).

### 4.4 Injection in Dateinamen-Präfix-Matching (wichtig)

- Wenn Suchwörter/Präfixe gegen **Dateinamen** matchen, sind sie Nutzer-kontrollierter Input, der gegen Dateisystem-Pfade geprüft wird. Es gibt bereits `is_path_allowed`, `realpath`-Confinement (collections.py Z. 158–174) und Control-Char-Regex — **die müssen für Präfix-Matching wiederverwendet werden**. Regex-Metazeichen (`.*`, `[`, `\`) in Nutzer-Präfixen müssen literal behandelt werden (siehe §4.1).

### 4.5 Store-Schema-Erweiterung & Abwärtskompatibilität (kritisch)

- **Abwärtskompatibilität zu #112/#113-Dateien:** Bestehende Dateien haben **kein** `rules`-Feld. Der Matcher/Loader muss `rules` fehlend = „keine Regeln“ (leere Liste) behandeln. Das ist trivial, aber siehe §1.1: **der Round-Trip-Verlust** ist die eigentliche Gefahr.
- **Emby-Import-Overwrite der neuen Regel-Felder:** `apply_import` (emby_connector.py Z. 952–957, 970) schreibt über `update_collection_sync_metadata` und `create_collection`. **Beide Pfade kennen `rules` nicht** → bei Re-Import wird (via `_normalize_stored_profile`) das `rules`-Feld verworfen. Das ist der konkrete „Emby-Import-Overwrite“ — er passiert als **stilles Entfernen**, nicht als Überschreiben mit Emby-Daten.

**Merkposten für den Bauplan:** Byte-genaues Verhalten von `_normalize_stored_profile` bei einer Datei, die `rules` enthält, und bei `update_collection_sync_metadata` über diesen Pfad — ich habe es aus dem Code abgeleitet, aber der Bauplan muss es als Testfall festhalten.

---

## 5. Heuristik-Falsch-Positive als Vertrauensrisiko

### 5.1 Das „Thriller → 40 Sammlungen“-Problem (wichtig)

Die Marktrecherche zeigt die Kipppunkte konkret: `Action, Komödie` bei *Stop! That! Train!* ist blind; Keywords sind scharf, **aber** Genres allein sind generisch. Ein Vorschlag „Genre Thriller“ trifft 40 Sammlungen → die Funktion ist sofort diskreditiert.

**Architektur-Entscheidungen, die das verhindern (als Pflicht im Bauplan):**
1. **Genre allein erzeugt keinen Vorschlag** — Genre darf nur **in Kombination** mit einem Keyword/Lexikon-/Plot-Treffer zählen („Genre bestätigt, löst aber nicht aus“). Explizit als Regel festhalten.
2. **Stoppwort-Liste (Pflicht):** `duringcreditsstinger`, `aftercreditsstinger`, `sequel`, `prequel`, `independent film`, `based on novel or book`, `fiction`, `metereologist` (Tippfehler), formale Meta-Keywords. Zentral gepflegt, kuratiert.
3. **Scoring + Schwellenwert:** Nur Vorschläge **über** einem Schwellenwert anzeigen, mit **Explainability** („weil: Keyword `train` + Genre `Komödie`“). Unter-Schwellenwert: **nicht anzeigen**, nicht „schwach anzeigen“.
4. **Max. N Vorschläge pro Pick** und **Deduplizierung** über Schreibweisen (NFKC-Normalisierung vor dem Vergleich).

### 5.2 Kipppunkt in den „Pseudo-KI-Regelmotor“ (kritisch als Anti-Ziel)

Das Anti-Ziel ist real: Nutzerfreundliche „Leitplanken“ (Pflicht-/Ausschluss-Genres, eigene Suchwörter, Präfixe) **sind bereits ein Regel-Baukasten**. Kometa/Plex zeigen, dass genau dort die Komplexität explodiert (YAML-Hölle, UND/ODER-Verschachtelung).

**Advocatus-Empfehlung:** Hard deckeln:
- **Stufe 1 (Matcher):** festes, kuratiertes Lexikon (30–60 Themen) + Stoppwörter + Scoring. Kein Nutzer-UND/ODER.
- **Stufe 2 (optionale Leitplanken):** **flache** Einzelbedingungen (Medienart, max FSK, Pflicht-/Ausschluss-Genres als je **eine** flache Liste, eigene Suchwörter als **flache** Wortliste). **Keine** Verschachtelung, **keine** boolesche Kombinatorik, **kein** „(A OR B) AND NOT C“-Ausdruck. Sobald Nutzer Verschachtelung brauchen, ist die Grenze des Nicht-KI-Features erreicht → als bewusste Nicht-Anforderung dokumentieren, nicht „soft“ einführen.
- **Kein Nutzer-definiertes Scoring/Gewichte** — das ist der erste Schritt Richtung Regelmotor.

**Merkposten für den Bauplan:** Wo genau die Grenze „flache Leitplanke“ vs. „Regelmotor“ liegt, muss als **Architektur-Entscheidung (ADR)** fixiert werden, bevor Code entsteht.

---

## 6. Dateinamen-Präfix-Änderung („ - “-Abschneiden, ROADMAP #114 Punkt 2)

Verifiziert in `project_api.py`:

- Z. 476–479: `parts = re.split(r'\s+-\s+', normalized)`; bei `len(parts) > 1` → `suggested_query = parts[0].strip()`. **Das „ - “-Abschneiden ist bereits aktiv.**
- Z. 1959–1962 (Inbox-Erkennung): `if is_dir and video_base_no_ext and item.lower().endswith(" - " + video_base_no_ext.lower())` → `prefix_candidate = item[:-(len(video_base_no_ext)+3)].strip()`.

**Regressionen für bestehende Flows (wichtig, nicht raten — verifizieren):**

1. **Echte Titel mit „ - “:** `Queen - Live Aid` → `parts[0]` = `Queen` → **falsche TMDb-Suche**, Film wird als „Queen“ gematched statt „Queen - Live Aid“. Der Heuristik-Vorschlag würde auf einem **bereits falsch gekürzten** `suggested_query` aufsetzen → Folgefehler.
2. **„Film - 2026“-Muster:** `Some Movie - 2026` → parts[0] = `Some Movie`. Das Jahr geht verloren. Wenn der Match auf den Titel *ohne* Jahr abzielt, ist das oft gewollt (Jahr ist Suffix), **aber** bei Filmen, deren Titel tatsächlich ein Jahr enthält (`1984`, `Blade Runner 2049` → `2049`), oder bei `Film - 2026` als *echtem* Titelbestandteil, schlägt die Heuristik fehl.
3. **Staffelpfade:** `Series - Staffel 1` → parts[0] = `Series` (gewollt, Serie korrekt). Aber `Series - S01E02` wird **vorher** durch den `\s+s\d+e\d+`-Zweig (Z. 472–474) abgefangen — Reihenfolge beachten. Was ist mit `Series - 1x02` oder `Series - Folge 1`? Der `\s+-\s+`-Split greift, bevor `Folge 1`/`Staffel 1` (Z. 487–489) erkannt wird → `Series - Folge 1` → parts[0] = `Series` (ok), aber `Series - Staffel 1` → `Series` (ok). **Nicht** offensichtlich falsch, aber die Prioritäts-Reihenfolge der Regex-Zweige ist fragil und muss als Regressionstest fixiert werden.
4. **`query_source_item`-Logik (Z. 1959–1962):** `endswith(" - " + video_base)` setzt voraus, dass der Ordner exakt auf den Video-Basisnamen endet. Abweichende Benennungen (`Video - [2026]`) brechen das Präfix-Slicing stillschweigend.

**Merkposten für den Bauplan (Host-Agent verifizieren):**
- Genaue Absicht von #114 Punkt 2: Geht es um **neues** Abschneiden oder um **Korrigieren** des bereits vorhandenen? Der Code zeigt, dass „ - “-Splitting **schon da ist** — das Dossier sollte nicht „neu bauen“, sondern das bestehende Verhalten prüfen und gezielt die Regressionen (echte Titel mit „ - “) schließen.
- Konkrete Regressionstests benennen: `Queen - Live Aid`, `Film - 2026`, `Blade Runner 2049`, `Series - Staffel 1`, `Series - Folge 1`, `Series - S01E02`, Ordnername endet nicht auf Video-Basisname.

---

## 7. Etappierung & Rollback

### Riskanteste Teile (Reihenfolge):

1. **Store-Schema-Erweiterung** (kritisch, still-schweigender Datenverlust, §1.1/§4.5) — hier ist der größte Schaden bei einem Fehler, weil er **nicht sichtbar** ist (Regeln verschwinden, Emby synct nicht, kein Fehler-Log).
2. **Emby-Sync-Interaktion** (kritisch, Außenwirkung aufs NAS, §1) — jede fehlerhafte `sync_state`- oder `items`-Änderung wirkt direkt auf Embys BoxSets.
3. **Dateinamen-Präfix-Änderung** (wichtig, Regressionen auf Scan-/Inbox-Flows, §6).
4. **Reiner Matcher-/Heuristik-Code** (niedriger — erzeugt nur *Vorschläge*, keine persistierten Daten, solange „flüchtig“).

### Rollback-Fähigkeit je Etappe (ohne Datenverlust auf dem NAS):

- **Etappe 1 (Matcher flüchtig, nur Vorschlags-Chips):** Keine Persistenz, kein Emby-Write, kein NFO-Write → **vollständig rollback-fähig** (Deploy-Altes-Image reicht). Empfohlener Einstieg.
- **Etappe 2 (Store-Schema `rules`):** Muss **additiv** sein: neue Felder **optional, default leer**; alte Dateien bleiben gültig; Round-Trip-Preservation via §1.1 lösen. Rollback = altes Image (das die `rules`-Felder schlicht ignoriert). **Kein Migrationsschritt** darf `data/collections/*.json` destruktiv umschreiben. Da kein DB-Migrationslauf existiert (Deployment-Notizen), gibt es kein Schema-Migrations-Rollback-Risiko — **aber** auch keine Versionskontrolle über das Schema: ein fehlerhaftes neues Feld wird beim Laden (durch `_normalize_stored_profile`) einfach **verworfen** — das ist „Rollback by data loss“. Deshalb §1.1 zuerst fixen.
- **Etappe 3 (Emby-Sync der Regeln):** `meta_changed`-Erweiterung (§1.2) erst nach §1.1. Rollback = altes Image; Emby-Zustand bleibt, solange keine destruktiven `delete_emby`/`assign_items`-Aufrufe fehlerhaft laufen. **Vorab** `preview_import` als read-only Vorschau nutzen, nie blind `apply_import`.
- **Etappe 4 (optional `<tag>`-Schreiben):** Nur mit separater Alex-Freigabe (Klasse C-Charakter wegen Emby-Außenwirkung), eigene Conflict-/Merge-Logik, und dokumentiertem Rollback (NFO-Backups via `_prune_nfo_backups` sind da, max 3).

**Merkposten für den Bauplan:** Jede Etappe einzeln freigeben, keine „alles auf einmal“-Umsetzung. Store-Schema-Erweiterung strikt **non-destruktiv**.

---

## 8. Lizenz/Compliance

### TMDb-ToS bei persistierter Keyword-Nutzung (wichtig)

- **Flüchtig im Matcher (kein Cache):** unproblematisch — ToS-konform, keine Speicherung, Attribution bereits vorhanden.
- **Persistenter Cache auf dem NAS:** TMDb-ToS **erlaubt Caching**, verlangt aber (a) sichtbare Attribution (vorhanden), (b) **keine Weitergabe/Redistribution der TMDb-Daten als eigenständige DB**, (c) empfohlene, nicht dauerhafte Speicherung (TMDb empfiehlt ≤ 48 h; länger ist mit Attribution toleriert, aber eine „nie ablaufende“ Keyword-Kopie ist ToS-grau). **Konsequenz:** Wenn Keywords persistiert werden, muss es einen **Refresh-/Verfalls-Mechanismus** geben und die Keywords dürfen **nicht** als eigenständige, exportierbare Datenbank weitergegeben werden.
- **TMDb-Attribution:** bereits im Produkt vorhanden (Marktrecherche) — im Bauplan bestätigen, dass sie auch für die *neue* Keyword-Nutzung sichtbar bleibt.

### Kuratiertes Lexikon (DE↔EN-Themen)

**Eigene Schöpfung, unkritisch.** Lediglich sauber halten: Keine Übernahme größerer fremder Keyword-Listen (z. B. Kometa-Defaults) ohne deren Lizenz zu prüfen — Kometa ist GPL-3.0; **ein Kopieren von Kometa-Keyword-/Themen-Listen würde GPL-Ansteckung riskieren**. Eigenes Lexikon oder CC0-Quellen (Wikidata) sind sauber.

### Neue Abhängigkeiten

**Bleibe dabei: keine neuen Pakete Pflicht.** `unicodedata` + `re` (PSF-Bordmittel) decken NFKC, Bindestrich-Normalisierung, Casefolding, Wortstamm-Präfixe deterministisch ab. `snowballstemmer` (BSD-3) und `rapidfuzz` (MIT, C++-Wheel) sind **nicht** nötig und `rapidfuzz` sogar **riskant** (Falsch-Positive bei kurzen Tokens, Binär-Wheel im NAS-/Gate-A2-Image). **Keine Pflicht zu einem Paket** — Eigenbau mit Bordmitteln ist hier die sicherere Wahl (triviale, deterministische Logik; gleiche Begründungspflicht erfüllt).

---

## Offener Informationsbedarf (fundamentale Fakten, die ich NICHT raten konnte)

1. **TVDB-`tags`:** Ob und mit welchem JSON-Pfad `extended` die `tags` tatsächlich liefert und abfragt — in `mw_metadata.py` Z. 2060–2087 sehe ich **kein** `tags` im Rückgabewert, obwohl die Marktrecherche es als „bereits angebunden“ annimmt. **Muss am Code verifiziert werden, bevor TVDB-tags in die Heuristik eingeplant werden.**
2. **`sync_state`-Übergänge:** Exakte Zustandsmaschine in `emby_pending.py` (`reconcile_pending_and_sync_state`, Z. 323 ff.) und ob ein Re-Import den Zustand einer regelbasierten Sammlung korrekt respektiert. Nicht vollständig gelesen.
3. **Emby-Rate-Limit im Sync-Pfad:** Ob `_check_emby_rate_limit` (5/min) auch `sync_all`/Pending-Queue greift oder nur die manuellen Endpunkte. Relevant für 500-Titel-Sync.
4. **`resolve_item`-Cache im Einzel-Sync:** Ob `sync_collection` (nach `update_collection`) den `cached_items`-Parameter erhält oder pro Item die Bibliothek voll fetched.
5. **Emby-NFO-Rückschreibeverhalten:** Ob Emby „Metadata in media folders speichern“ aktiv ist (relevant für §2.1 „Löschen bei Emby-seitiger Änderung“).
6. **Keyword-Cache-Strategie:** Woher der Vorschlags-Scan seine Keywords bezieht (frischer Fetch vs. NFO vs. Cache) — entscheidet über Fan-out und Lizenz (§3, §8).

---

## Executive Recommendation

### Blocker, die VOR dem Bauplan mit Alex geklärt werden müssen (keine davon ist „nur“ technisch):

1. **Store-Round-Trip-Fix als Vorbedingung** (§1.1, §4.5): Alex muss entscheiden bzw. freigeben, dass `_normalize_stored_profile` / `update_collection` / `update_collection_sync_metadata` so erweitert werden, dass neue `rules`-Felder **nicht still verloren gehen**. Ohne diese Entscheidung ist jede Store-Schema-Arbeit ein Datenverlust-Risiko. → **Freigabepunkt (Klasse B, Plan-Freigabe).**
2. **„Flüchtig oder persistiert“** (§2, §3, §8): Klare Alex-Entscheidung, ob Keywords **ausschließlich flüchtig** gematcht werden (Empfehlung: ja, Etappe 1) und ob ein persistenter Keyword-Cache gewünscht ist (Lizenz-/Verfalls-Folge). → **Freigabepunkt.**
3. **Grenze „flache Leitplanke“ vs. „Regelmotor“** (§5.2): Als ADR fixieren, dass keine UND/ODER-Verschachtelung und kein Nutzer-Scoring kommt. Das ist eine Produkt-Entscheidung, keine Implementierungs-Freiheit. → **Freigabepunkt.**
4. **Regex-Verbot für Nutzer-Eingaben** (§4.1): Sicherheitsgrenze (single-worker ReDoS). Muss als unverrückbare Vorgabe in den Bauplan, sonst ist es eine `sicherheits-frage`. → **Freigabepunkt.**
5. **#114-Punkt-2-Semantik klären** (§6): Was genau soll am „ - “-Abschneiden geändert werden — es existiert bereits. Missverständnis vermeiden, bevor Aufwand entsteht. → **Freigabepunkt.**

### Reine Host-Prüfaufgaben (am echten Code, keine Alex-Entscheidung nötig):

- §1.3: `resolve_item`-Cache-Verhalten + Mengen-Limit-Prüfung; §1.2/§3: exakte `sync_state`-Zustandsmaschine in `emby_pending.py`.
- §3.1/§3.2: TVDB-`tags`-JSON-Pfad verifizieren; TMDb `keywords`-Fehlerpfade (fehlt/null/leer/partial) als Testfälle.
- §6: Bestehendes „ - “-Splitting mit Regressionstests abdecken (echte Titel mit „ - “).
- §8: TMDb-Attribution für die neue Keyword-Nutzung bestätigen.

### Advocatus-Gesamturteil

Das Konzept ist tragfähig, die Datenlage belastbar, und die Wahl „keine neuen Pakete, Bordmittel + kuratiertes Lexikon“ ist richtig. Die Funktion ist **nur dann sicher**, wenn die drei systemischen Punkte (Round-Trip-Verlust, `update_collection` kennt `rules` nicht, Fan-out-/Cache-Frage) **vor** dem Bauplan als Blocker adressiert sind und Etappe 1 strikt flüchtig/non-persistent bleibt. Größte Einzelgefahr ist **nicht** die Heuristik-Qualität, sondern das **stille Verlieren von Regeln** über den bestehenden Store- und Re-Import-Pfad.

`VERDICT: REVISE` (Konzept freigabefähig nach Klärung der 5 Blocker; Umsetzung zwingend etappiert, Etappe 1 ohne Persistenz/Emby-Write).
