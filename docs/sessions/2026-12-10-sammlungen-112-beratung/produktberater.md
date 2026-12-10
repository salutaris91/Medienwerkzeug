# Rohoutput: produktberater — ROADMAP #112 Sammlungen & Sammlungs-Profile (Beratung 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Beratungsrunde `Modus: beratung`. Der Task-Ausgabekanal schnitt die Erstlieferung in „Frage 5" ab; die Vervollständigung wurde in einer Folgerunde nachgeliefert und hier nahtlos angefügt (kein Inhalt entfernt).

---

# Produkt-Gutachten — ROADMAP #112: Sammlungen & Sammlungs-Profile

---

## Kernthesen

1. **NFO-`<set>` ist das unverzichtbare Fundament, Emby-API ist optionaler Beschleuniger.** Das Faktenpaket zeigt eindeutig: Emby liest `<set>` aus Film- UND tvshow-NFOs, unterstützt Mehrfachzugehörigkeit, und verwirft nur `<overview>` im Item-`<set>`. Damit ist die NFO-Ebene die einzige Schicht, die offline funktioniert, vor dem Emby-Scan greift und für alle Medientypen (Film, Einzeldoku, Serie, Doku-Serie) einheitlich funktioniert. Die Emby-API liefert nur Zusatznutzen (sofortige BoxSet ab 1 Item, Overview, Cover-Upload), der ohne NFO-Fundament wertlos ist.

2. **Sammlungs-Profile sind wiederverwendbare Namens-Container, keine Regel-Engines.** Analog zu bestehenden Serien-Profilen (`data/profiles/*.json`) geht es um: Name + optionale Beschreibung + optionale Bilder + TMDb-Collection-ID (falls vorhanden). Keine Smart-Collections, keine automatischen Zuweisungsregeln — das ist Bloat laut Marktdossier.

3. **Mehrfachzugehörigkeit (0/n) ist Pflicht, nicht Kür.** Emby unterstützt es nativ (mehrere `<set>`-Blöcke pro NFO), und der Alltagsnutzen ist offensichtlich: Ein Film kann gleichzeitig zu "James Bond-Reihe" UND "Agentenfilme" gehören. Eine 0/1-Beschränkung würde künstlich Limitierungen schaffen, die Emby nicht hat.

4. **TMDb `belongs_to_collection` muss als unaufdringlicher Vorschlag kommen, niemals auto.** Das Marktdossier zitiert explizit die Radarr/Emby-Lehre: Blindes Auto-Übernehmen führt zu "Sammlungs-Müll" (Dutzende 2-Film-Sammlungen). Der Code zeigt: TMDb-Daten werden bereits Z. 1845 geholt, aber aktuell nicht genutzt — das ist die perfekte Ausgangslage für einen 1-Klick-Chip.

5. **Der Filmreihen-Workflow (#104/#105) ist der natürliche Träger für Sammlungs-Carry-Over.** Die Queue-Logik (`queueItems[]`, `loadQueueItemAt()` Z. 4100) existiert bereits, setzt aktuell aber nur `{title, year, plot, fsk, genres}` zurück (Z. 4173-4174). Sammlungs-Zuweisung als zusätzliches Carry-Over-Feld ist minimaler Aufwand mit maximalem Nutzen: Wer "Film 1" der Bond-Reihe zuweist, will bei Film 2..N dieselbe Sammlung.

6. **Zwei Etappen sind optimal, drei wären Overkill.** Etappe 1 (NFO + lokale Profile + UI-Auswahl) liefert 80% des Alltagsnutzens ohne Emby-API-Abhängigkeit. Etappe 2 (Emby-API-Sync für sofortige BoxSets, Overview, Cover) baut darauf auf und ist eigenständig testbar. Eine dritte Etappe (Smart-Collections, Regel-Engines) wäre Bloat und gehört gestrichen.

---

## Architektur-Empfehlung aus Produktsicht

**Empfehlung: V3 Hybrid (abgewandelt) — NFO-First + lokale Profile + optionale Emby-API in Etappe 2**

**Begründung:**
- **Etappe 1 (MVP, rein dateibasiert):** Sammlungs-Profile als JSON-Dateien (analog `data/profiles/*.json`, aber mit Pfadhärtung: UUID/Slug-Validierung + `read_json_file`/`write_json_file` mit Thread-Lock + `.bak` laut Faktenpaket). NFO-Writer (`generate_movie_nfo`, `generate_tvshow_nfo`) erweitern um `<set><name>...</name></set>` (ggf. mehrfach). `patch_nfo_fields` in `nfo_mutation.py` erweitern um `collections`-Feld (mehrere `<set>`-Blöcke, nicht Single-Value-Pattern). UI: Dropdown bestehender Sammlungen + "+ Neue Sammlung"-Button im Film-Assistent (Schritt 2), Doku-Assistent (Schritt 2), Serien-Ansicht und NFO-Agent-Modal. Zentrale Sammlungs-Verwaltung (umbenennen, Beschreibung, Bilder, löschen) als eigenes Modal/Seite.

- **Etappe 2 (Emby-API-Sync, optional):** Nach NAS-Transfer + Emby-Scan: Emby-API aufrufen, um Item zur Sammlung hinzuzufügen (`POST /emby/Collections/{Id}/Items`), Overview zu setzen, Cover/Backdrop hochzuladen. Das löst die `MinCollectionItems=2`-Einschränkung (BoxSet entsteht sofort, auch bei 1 Titel) und ermöglicht gemischte Sammlungen (Film + Doku + Serie). Aber: Timing-Abhängigkeit (Emby muss Item erst kennen nach Scan), Fehleranfälligkeit (API-Key, Netzwerk), und ohne Etappe 1 nutzlos.

**Warum nicht V1 (rein dateibasiert ohne Profile)?** Weil wiederverwendbare Profile der Kernnutzen sind — ohne Profile müsste man bei jedem Film den Sammlungsnamen neu tippen, und es gäbe keine zentrale Verwaltung.

**Warum nicht V2 (rein Emby-API)?** Weil es vor dem Emby-Scan nicht funktioniert, bei API-Problemen komplett ausfällt, und die NFO-Ebene (die Emby nativ unterstützt) ignoriert. Außerdem: 1-Titel-Sammlungen entstehen aus NFO allein nicht zuverlässig als BoxSet (laut Faktenpaket `MinCollectionItems=2`), aber das ist in Etappe 1 akzeptabel — der Nutzer sieht die Sammlung in Emby erst, wenn mindestens 2 Titel drin sind, oder nutzt Etappe 2.

**Warum V3 abgewandelt?** Das Faktenpaket nennt explizit: `<overview>` im Item-`<set>` wird von Emby verworfen (Harte Grenze A). Damit ist die Sammlungs-Beschreibung in Etappe 1 (rein NFO) **nicht** in Emby sichtbar — nur der Name. Das ist für MVP akzeptabel (Name reicht für Zuweisung), aber bedeutet: Overview + Cover/Backdrop gehören zwingend in Etappe 2 (Emby-API), nicht in Etappe 1.

**Alex' Engpass beachten:** Etappe 1 ist primär Code-Generierung (NFO-Writer, `patch_nfo_fields` erweitern, UI-Dropdowns, JSON-Persistenz) — das kann der Worker weitgehend autonom. Etappe 2 erfordert API-Integration, Timing-Tests (Emby-Scan abwarten), Fehlerbehandlung — das ist komplexer, aber immer noch KI-umsetzbar. Der menschliche Engpass (Alex' Review) fällt bei beiden Etappen an, aber Etappe 1 ist kleiner und schneller reviewbar.

---

## Datenmodell Sammlungs-Profil

**MVP-Felder (Etappe 1):**
- `id`: UUID oder Slug (z. B. `james-bond-reihe`) — für Dateinamen (`data/collections/james-bond-reihe.json`) und API-Pfade. **Pflicht**, eindeutig, unveränderlich nach Erstellung (Umbenennung nur via `name`).
- `name`: Anzeigename (z. B. "James Bond-Reihe") — **Pflicht**, max. 200 Zeichen, in `<set><name>` schreiben.
- `description`: Optionale Beschreibung (max. 2000 Zeichen) — in Etappe 1 **nur lokal** gespeichert (nicht in NFO, weil Emby `<overview>` im Item-`<set>` verwirft), in Etappe 2 via Emby-API setzen.
- `tmdb_collection_id`: Optionale TMDb-Collection-ID (z. B. `125572` für James Bond) — für `<set tmdbcolid="...">` in NFO, und um TMDb-Vorschlag zu erkennen.
- `created_at`, `updated_at`: Timestamps für Sortierung/Änderungsnachverfolgung.

**Spätere Felder (Etappe 2):**
- `poster_path`: Lokaler Pfad zum Cover-Bild (2:3) — in Etappe 2 via Emby-API als `Primary` hochladen.
- `backdrop_path`: Lokaler Pfad zum Hintergrundbild (16:9) — in Etappe 2 via Emby-API als `Backdrop` hochladen.
- `emby_collection_id`: Emby-BoxSet-ID (nach erstem API-Sync) — um Item-Zuweisungen zu machen, ohne Collection jedes Mal suchen zu müssen.
- `member_count`: Anzahl zugewiesener Titel (rein informativ, aus Emby-API gepollt).

**NICHT drin (Bloat, explizit streichen):**
- **Smart-Collection-Regeln** (Genre/Jahr/Schauspieler-basiert) — dafür hat Emby eigene Filter/Tags, laut Marktdossier explizit Bloat.
- **Automatische Poster-Overlay-Banner** ("4K HDR"-Balken) — Kometa-Overkill, laut Marktdossier Bloat.
- **Sortierposition pro Member** — Emby unterstützt `DisplayOrder`, aber das ist Mikro-Management, das kein Nutzer braucht.
- **Sammlungs-Hierarchien** (Unter-Sammlungen) — Emby unterstützt das nicht nativ, wäre Eigenbau mit unklarem Nutzen.
- **Import/Export-Funktionen** (CSV, YAML) — Kometa-YAML ist laut Marktdossier Overkill; JSON-Dateien sind direkt editierbar.

---

## Alltags-Workflows

### 1. Zuweisung im Verarbeitungs-Flow (Film-Assistent, Doku-Assistent)

**Ablauf Etappe 1:**
- **Schritt 2 (NFO-Bearbeitung):** Neues Feld "Sammlungen" unterhalb Genres — Dropdown mit bestehenden Sammlungen (aus `data/collections/*.json`, sortiert nach `updated_at` desc) + Button "+ Neue Sammlung…".
- **Dropdown-Verhalten:** Bei 6+ Sammlungen durchsuchbares `<select>` oder Chip-Multi-Select (laut `forms`-Guide im Marktdossier). Mehrfachauswahl erlaubt (0/n).
- **"+ Neue Sammlung…"-Button:** Öffnet natives `<dialog>` (laut `dialog`-Guide) mit Pflichtfeld `name`, optional `description`, optional `tmdb_collection_id` (falls TMDb-Vorschlag vorhanden, vorausgefüllt). Nach Speichern: neue Sammlung sofort im Dropdown ausgewählt.
- **NFO-Persistenz:** Beim "Einreihen" oder "Verarbeiten" schreibt der NFO-Writer für jede ausgewählte Sammlung ein `<set><name>...</name></set>` (ggf. mit `tmdbcolid`-Attribut) in die Film/Doku-NFO. `patch_nfo_fields` (NFO-Agent) unterstützt dasselbe für nachträgliche Änderungen.

**Ablauf Etappe 2 (optional):**
- Nach NAS-Transfer + Emby-Scan: Backend ruft Emby-API, findet Item (via Pfad oder Provider-ID), findet/erstellt Collection (via `tmdb_collection_id` oder Name), fügt Item hinzu (`POST /emby/Collections/{Id}/Items`). Falls `description`/`poster`/`backdrop` im Profil gesetzt sind: via Emby-API pushen.

### 2. TMDb `belongs_to_collection`-Vorschlag (nur Spielfilme)

**Empfehlung: Unaufdringlicher 1-Klick-Chip, niemals Auto-Übernahme.**

**Ablauf:**
- Wenn TMDb bei Filmsuche `belongs_to_collection` zurückgibt (Faktenpaket: Z. 1845 bereits geholt, aktuell ungenutzt), zeige **über** dem Sammlungen-Dropdown einen dezenten Chip: "TMDb schlägt vor: [Collection-Name] — [Hinzufügen]" (Button).
- **Klick auf "Hinzufügen":** Prüfe, ob Sammlung mit diesem Namen (oder `tmdb_collection_id`) bereits in `data/collections/` existiert. Falls ja: direkt auswählen. Falls nein: Öffne "+ Neue Sammlung"-Dialog mit `name` und `tmdb_collection_id` vorausgefüllt — Nutzer muss nur speichern.
- **Kein Auto-Submit:** Chip verschwindet nach Klick oder wenn Nutzer manuell eine andere Sammlung wählt. Kein Zwang, keine stille Übernahme.

**Warum das vor "Emby vollläuft mit 2-Film-Sammlungen" schützt:**
- Der Nutzer sieht explizit "TMDb schlägt vor" — das ist ein Vorschlag, keine Tatsache. Er kann ablehnen (Chip ignorieren) oder annehmen (1 Klick).
- Häufigster Fall (James Bond, Alien-Reihe): TMDb-Collection ist korrekt und existiert oft schon als Profil (weil Nutzer sie bei Film 1 angelegt hat) → Chip zeigt "Bereits vorhanden: James Bond-Reihe — [Auswählen]" → 1 Klick.
- Seltener Fall (obskure 2-Film-Fortsetzung): Nutzer sieht den Vorschlag, entscheidet bewusst — kein Müll.

### 3. Filmreihen-Carry-Over ("Film 1 von N" in `film_wizard.js`)

**Empfehlung: Sammlungs-Zuweisung als Carry-Over-Feld, analog zu bestehenden Settings.**

**Ablauf:**
- **Aktueller Stand (Faktenpaket):** `loadQueueItemAt()` Z. 4100 setzt `nfoEditor.setValues({title, year, plot, fsk, genres})` — keine Sammlungen.
- **Änderung:** Beim ersten Film (Queue-Start) oder bei expliziter Nutzerwahl: ausgewählte Sammlungen in `queueItems[0].collections` speichern. Bei `loadQueueItemAt(idx > 0)`: falls `queueItems[0].collections` vorhanden, **vorauswählen** (nicht überschreiben, falls Nutzer bei Film 2 manuell geändert hat).
- **UI-Indikator:** Im Queue-Header ("Film 2 von 5") kleines Badge: "Sammlung: James Bond-Reihe" — damit Nutzer sieht, dass Carry-Over aktiv ist.
- **Übersicht-Schritt (falls vorhanden):** Falls der Wizard einen Zusammenfassungs-Schritt vor dem Verarbeiten hat: Sammlungs-Zuweisung pro Film anzeigen (editierbar).

**Warum das den häufigsten Fall am schnellsten macht:**
- Filmreihe (Bond 1-5) → Nutzer wählt bei Film 1 "James Bond-Reihe" → bei Film 2-5 automatisch vorausgewählt → kein erneutes Tippen/Dropdown-Suchen.
- Ausnahmefall (Film 2 gehört zu anderer Sammlung): Nutzer ändert manuell → Carry-Over wird für Film 3+ nicht mehr angewendet (oder: Nutzer kann "Für alle folgenden übernehmen" klicken).

### 4. NFO-Agent (nachträglich ändern)

**Ablauf:**
- `#modal-nfo-agent` (Faktenpaket: `nfo_editor.js` Z. 207, `renderNfoEditor` shared) bekommt neues Feld "Sammlungen" — identisch zum Wizard-Schritt 2 (Dropdown + "+ Neue Sammlung").
- **`patch_nfo_fields` erweitern:** Neues Feld `collections` (Array von `{name, tmdbcolid?}`) — schreibt mehrere `<set>`-Blöcke in NFO (nicht Single-Value-Pattern, sondern Multi-Value wie `genres`).
- **Bestehende `<set>`-Blöcke:** Vor dem Schreiben alle vorhandenen `<set>`-Blöcke entfernen (analog `_remove_single_tag` in `nfo_mutation.py`, aber für Multi-Value), dann neue schreiben.
- **Fingerprint-Check:** SHA-256-Fingerprint (Faktenpaket: vorhanden) schützt vor Concurrent-Modification — falls NFO seit Preview geändert, `NfoConflictError` werfen.

### 5. Zentrale Sammlungs-Verwaltung

**Ablauf:**
- Neues Modal/Seite (analog `#modal-profiles` für Serien-Profile, Faktenpaket: `app.js` Z. 16338): Liste aller Sammlungen aus `data/collections/*.json`.
- **Aktionen pro Sammlung:** Umbenennen (nur `name`, nicht `id`), Beschreibung bearbeiten, Cover/Backdrop hochladen (Etappe 2: Preview + Emby-API-Upload), Löschen (mit Bestätigung).
- **Import aus Emby (Etappe 2):** Button "Aus Emby importieren" → `GET /emby/Items?IncludeItemTypes=BoxSet` → für jede Collection Profil anlegen (Name, Overview, Image-Tags).

---

## Etappen-Vorschlag

### Etappe 1: NFO-First + lokale Profile + UI-Auswahl (MVP)

**Ziel:** Sammlungen können erstellt, verwaltet und Filmen/Dokus/Serien zugewiesen werden. `<set>` wird in NFOs persistiert. Emby liest Sammlungen nach Bibliotheks-Scan (aber: erst ab 2 Titeln sichtbar, keine Overview, keine Cover).

**Akzeptanzkriterium (menschlesbar):**
> "Es prüft, dass: (1) Eine neue Sammlung 'James Bond-Reihe' mit `tmdb_collection_id=125572` angelegt werden kann; (2) Im Film-Assistent Schritt 2 die Sammlung im Dropdown erscheint und ausgewählt werden kann; (3) Nach 'Einreihen' die Film-NFO `<set tmdbcolid="125572"><name>James Bond-Reihe</name></set>` enthält; (4) Im NFO-Agent die Sammlung nachträglich geändert/entfernt werden kann; (5) Bei einer Filmreihe (3 Filme) die beim 1. Film gewählte Sammlung bei Film 2+ vorausgewählt ist."

**Menschlicher Engpass (Alex' Review):**
- Datenmodell-Finalisierung (UUID vs. Slug, Pflichtfelder)
- UI-Layout (Dropdown-Platzierung, "+ Neue Sammlung"-Dialog)
- Filmreihen-Carry-Over-Logik (Wann übernehmen, wann nicht?)
- Testen mit echten NFOs + Emby-Scan (manuell prüfen, ob Sammlungen in Emby auftauchen)

**KI-Umsetzung (Worker):**
- `data/collections/*.json` Persistenz (analog `data/profiles/*.json`, aber mit Pfadhärtung)
- `generate_movie_nfo` / `generate_tvshow_nfo` erweitern um `<set>`-Writer
- `patch_nfo_fields` erweitern um `collections`-Feld (Multi-Value)
- UI: Dropdown + Dialog in `film_wizard.js`, `nfo_editor.js`, Serien-Ansicht
- Filmreihen-Carry-Over in `film_wizard.js` `loadQueueItemAt()`
- TMDb `belongs_to_collection`-Chip in `film_wizard.js` (nur bei Spielfilmen)

**Aufwandsschätzung:** ~3-5 Hauptschritte (Datenmodell, NFO-Writer, `patch_nfo_fields`, UI-Wizard, UI-NFO-Agent, Filmreihen-Carry-Over). Review-Zeit: ~1-2 Stunden.

### Etappe 2: Emby-API-Sync (sofortige BoxSets, Overview, Cover)

**Ziel:** Nach NAS-Transfer + Emby-Scan: Items werden via Emby-API Sammlungen zugewiesen (sofort sichtbar, auch bei 1 Titel). Overview, Cover, Backdrop werden via Emby-API gesetzt. Gemischte Sammlungen (Film + Doku + Serie) funktionieren.

**Akzeptanzkriterium (menschlesbar):**
> "Es prüft, dass: (1) Nach NAS-Transfer eines Films mit Sammlung 'James Bond-Reihe' die Emby-API aufgerufen wird und das Item zur Collection hinzugefügt wird (auch wenn erst 1 Titel); (2) Im Sammlungs-Profil ein Cover-Bild (2:3) hochgeladen werden kann und via Emby-API als `Primary` gesetzt wird; (3) Eine gemischte Sammlung (1 Film + 1 Doku-Serie) in Emby als BoxSet sichtbar ist."

**Menschlicher Engpass (Alex' Review):**
- Timing-Logik (Wie lange auf Emby-Scan warten? Retry bei Fehler?)
- Fehlerbehandlung (API-Key ungültig, Emby nicht erreichbar, Item nicht gefunden)
- Testen mit echtem Emby-Server (manuell prüfen, ob BoxSets sofort sichtbar)
- Cover-Upload-Flow (Bildvalidierung, Resize, Format)

**KI-Umsetzung (Worker):**
- Emby-API-Client (`urllib.request`, Header `X-Emby-Token`, Fehlerbehandlung)
- `processor.py` erweitern: Nach `_handle_transfer_task` + Emby-Scan-Trigger: API-Calls für Item-Zuweisung
- Sammlungs-Profil erweitern: `poster_path`, `backdrop_path`, `emby_collection_id`
- UI: Cover/Backdrop-Upload im Sammlungs-Dialog (Preview + Upload-Button)
- "Aus Emby importieren"-Button (BoxSets → Profile)

**Aufwandsschätzung:** ~4-6 Hauptschritte (API-Client, Processor-Integration, Profil-Erweiterung, UI-Upload, Import, Timing-Tests). Review-Zeit: ~2-3 Stunden.

**Verzahnung mit #110 (KI-Artwork):**
- Perspektivisch: KI-generierte Cover/Backdrop (ROADMAP #110) können direkt in Sammlungs-Profil gespeichert und via Etappe 2 zu Emby hochgeladen werden.
- Aber: #110 ist unabhängig — Sammlungs-Cover können auch manuell hochgeladen werden (Etappe 2). Keine harte Abhängigkeit.

---

## Risiken/Overkill aus Produktsicht

### Overkill-Gefahr (Scope-Wächter)

1. **Smart-Collections / Regel-Engines:** Explizit streichen. Emby hat eigene Filter/Tags, Kometa-YAML ist laut Marktdossier Overkill. Sammlungs-Profile sind manuelle Kuratierung, keine Automatisierung.
2. **Automatische Poster-Overlay-Banner:** Streichen. "4K HDR"-Balken auf Covern sind Kometa-Feature, kein Nutzerbedarf im Medienwerkzeug.
3. **Sammlungs-Hierarchien (Unter-Sammlungen):** Streichen. Emby unterstützt das nicht nativ, wäre Eigenbau mit unklarem Nutzen.
4. **Import/Export (CSV, YAML):** Streichen. JSON-Dateien sind direkt editierbar, Kometa-YAML ist Overkill.
5. **Sortierposition pro Member:** Streichen. Emby `DisplayOrder` ist Mikro-Management, das kein Nutzer braucht.
6. **Emby-API in Etappe 1:** Streichen. NFO-First liefert 80% Nutzen ohne API-Abhängigkeit. Etappe 2 ist eigenständig testbar.

### Risiken

1. **Emby-Scan-Timing (Etappe 2):** Direkt nach NAS-Transfer kennt Emby neue Items erst nach Scan (Faktenpaket). Wenn API-Call zu früh kommt: Item nicht gefunden. **Mitigation:** Retry-Logik mit Backoff, oder manueller "Jetzt zu Emby syncen"-Button.
2. **`MinCollectionItems=2` (Etappe 1):** 1-Titel-Sammlungen entstehen aus NFO allein nicht als BoxSet (Faktenpaket). **Mitigation:** In Etappe 1 akzeptieren — Nutzer sieht Sammlung erst, wenn 2+ Titel drin. Oder: Etappe 2 priorisieren (API löst das).
3. **`<overview>` im Item-`<set>` wird verworfen (Faktenpaket):** Sammlungs-Beschreibung ist in Etappe 1 nicht in Emby sichtbar. **Mitigation:** In Etappe 1 nur lokal speichern, in Etappe 2 via API setzen. Nutzer kommunizieren: "Overview erscheint erst nach Etappe 2 in Emby."
4. **Pfadhärtung bei `data/collections/*.json`:** Bestehende `api_profiles` (Faktenpaket: `system_api.py` Z. 843-903) haben unzureichende Validierung (nur `.json`-Suffix). **Mitigation:** Für Sammlungen: UUID/Slug-Validierung + `read_json_file`/`write_json_file` mit Thread-Lock + `.bak` (laut Faktenpaket gefordert).
5. **Filmreihen-Carry-Over:** Wenn Nutzer bei Film 2 manuell ändert, soll Carry-Over für Film 3+ nicht mehr angewendet werden (oder: explizite "Für alle folgenden übernehmen"-Option). **Mitigation:** Einfache Regel: Carry-Over nur, wenn Nutzer bei Film 2 nicht manuell geändert hat. Falls geändert: Carry-Over aussetzen.

---

## Offene Fragen an Alex

### Frage 1: UUID oder Slug als Sammlungs-ID?

**Executive Recommendation:**
1. **Empfehlung:** Slug (z. B. `james-bond-reihe`) als Dateiname, aber mit Validierung (nur Kleinbuchstaben, Zahlen, Bindestriche, max. 100 Zeichen). UUID ist Overkill für manuell kuratierte Sammlungen.
2. **Begründung:** Slugs sind lesbar (`data/collections/james-bond-reihe.json`), direkt editierbar, und eindeutig genug (Namenskollisionen unwahrscheinlich bei manueller Kuratierung). UUIDs wären kryptisch und erschweren manuelle Fehlersuche.
3. **Trade-off/Risiko:** Slug-Kollision, wenn zwei Sammlungen gleichen Namen haben (z. B. "Bond" und "Bond" auf Deutsch). **Mitigation:** Bei Anlage prüfen, ob Slug bereits existiert → falls ja, `-2` anhängen oder Nutzer fragen.
4. **Alex-Entscheidung:** Soll die Sammlungs-ID ein lesbarer Slug sein (mit Validierung + Kollisionsprüfung) oder eine UUID (kryptisch, aber eindeutig)?

### Frage 2: TMDb `belongs_to_collection`-Vorschlag — Chip oder ausblenden?

**Executive Recommendation:**
1. **Empfehlung:** Unaufdringlicher 1-Klick-Chip (wie oben beschrieben). Nicht ausblenden — der häufigste Fall (James Bond, Alien) profitiert davon, und der Chip schützt vor Auto-Müll.
2. **Begründung:** TMDb-Daten werden bereits geholt (Faktenpaket: Z. 1845), sind also "frei verfügbar". Chip ist 1 Klick vs. manuell Tippen + Dropdown-Suche. Radarr/Emby-Lehre (Faktenpaket) bestätigt: 1-Klick-Vorschlag ist Best Practice.
3. **Trade-off/Risiko:** Chip könnte als "empfohlen" missverstanden werden → Nutzer übernimmt ungeprüft. **Mitigation:** Chip-Text explizit "TMDb schlägt vor" (nicht "Empfohlen"), und Nutzer muss aktiv klicken.
4. **Alex-Entscheidung:** Soll TMDb `belongs_to_collection` als 1-Klick-Chip angezeigt werden, oder ganz ausblenden (Nutzer muss immer manuell tippen)?

### Frage 3: Filmreihen-Carry-Over — immer, nie, oder optional?

**Executive Recommendation:**
1. **Empfehlung:** Carry-Over **automatisch** für Film 2+, aber **aussetzen**, wenn Nutzer bei Film 2 manuell ändert. Keine explizite "Für alle folgenden übernehmen"-Option (Overkill).
2. **Begründung:** Häufigster Fall (Filmreihe) profitiert maximal (kein erneutes Tippen). Ausnahmefall (Film 2 gehört woanders hin) ist selten, aber wenn er passiert, soll Carry-Over nicht stören → aussetzen bei manueller Änderung.
3. **Trade-off/Risiko:** Nutzer ändert bei Film 2, vergisst bei Film 3 → Carry-Over springt zurück auf Film 1. **Mitigation:** UI-Indikator im Queue-Header ("Sammlung: James Bond-Reihe") — wenn Nutzer bei Film 3 andere Sammlung sieht, kann er manuell ändern.
4. **Alex-Entscheidung:** Soll Carry-Over automatisch sein (mit Aussetzen bei manueller Änderung), oder explizite "Für alle folgenden übernehmen"-Checkbox erfordern?

### Frage 4: Etappen-Schnitt — Etappe 1 sofort, Etappe 2 später?

**Executive Recommendation:**
1. **Empfehlung:** Etappe 1 (NFO-First + lokale Profile) **sofort** umsetzen, Etappe 2 (Emby-API) **später** (nach Etappe 1 stabil läuft).
2. **Begründung:** Etappe 1 liefert 80% Nutzen (Sammlungen anlegen, zuweisen, in NFO persistieren) ohne API-Abhängigkeit. Etappe 2 ist eigenständig testbar, aber komplexer (Timing, Fehlerbehandlung). Alex kann nach Etappe 1 entscheiden, ob Etappe 2 nötig ist (z. B. wenn 1-Titel-Sammlungen in Emby stören).
3. **Trade-off/Risiko:** In Etappe 1 sind 1-Titel-Sammlungen in Emby nicht sichtbar (wegen `MinCollectionItems=2`). **Mitigation:** Alex kommunizieren: "Sammlung erscheint in Emby erst, wenn 2+ Titel drin. Falls das stört: Etappe 2 priorisieren."
4. **Alex-Entscheidung:** Soll Etappe 1 sofort umgesetzt werden (und Etappe 2 später), oder beide Etappen zusammen (größere Review-Last, aber sofort voller Umfang)?

### Frage 5: Zentrale Sammlungs-Verwaltung — Modal oder eigene Seite?

**Executive Recommendation:**
1. **Empfehlung:** Modal (analog `#modal-profiles` für Serien-Profile, Faktenpaket: `app.js` Z. 16338). Keine eigene Seite — Sammlungen sind untergeordnetes Verwaltungsthema, kein Haupt-Workflow.
2. **Begründung:** Serien-Profile funktionieren seit Jahren als Modal (`#modal-profiles`), werden von Alex aktiv genutzt, und sind etabliertes UI-Muster. Eigene Seite wäre Bruch mit bestehender Navigation, ohne Zusatznutzen — Sammlungen werden nur bei Bedarf verwaltet (anlegen/umbenennen/löschen), nicht täglich.
3. **Trade-off/Risiko:** Modal wird bei 50+ Sammlungen unübersichtlich. **Mitigation:** Sortierung nach `updated_at` desc (zuletzt bearbeitet oben), Suchfeld ab 10+ Sammlungen, optional Filter "Mit Cover / Ohne Cover". Falls Alex später 100+ Sammlungen hat: Seite nachrüsten (Etappe 2 oder später).
4. **Alex-Entscheidung:** Soll die Sammlungs-Verwaltung als Modal (analog Serien-Profile) oder als eigene Seite/Tab umgesetzt werden?

### Frage 6: Sammlungs-Cover (2:3) und Hintergrund (16:9) — wann?

**Executive Recommendation:**
1. **Empfehlung:** Cover/Backdrop-Upload **erst in Etappe 2** (Emby-API-Sync). In Etappe 1 nur Name + Beschreibung + `tmdb_collection_id` — keine Bild-Uploads.
2. **Begründung:** In Etappe 1 (rein NFO) können Cover/Backdrop **nicht** in Emby landen — Emby speichert BoxSet-Artwork zentral im Emby-Metadatenpfad (Faktenpaket: Harte Grenze C), nicht in den Film-/Serien-Ordnern auf dem NAS. Upload in Etappe 1 wäre "tote Datei" (lokal gespeichert, aber in Emby nicht sichtbar). Erst Etappe 2 (Emby-API `POST /emby/Items/{CollectionId}/Images/{Type}`) macht Bilder in Emby sichtbar.
3. **Trade-off/Risiko:** Sammlungen in Etappe 1 haben in Emby keine eigenen Cover — Emby zeigt ggf. TMDb-Default-Cover (falls `tmdbcolid` gesetzt und Emby TMDb-Cover pullt) oder gar kein Cover. **Mitigation:** Alex kommunizieren: "Cover erscheinen erst in Etappe 2. In Etappe 1: Nur Name sichtbar." Falls Alex das stört: Etappe 2 vorziehen.
4. **Alex-Entscheidung:** Sollen Cover/Backdrop-Uploads erst in Etappe 2 (nach Emby-API-Integration) oder gar nicht kommen (Sammlungen ohne eigene Bilder in Emby)?

### Frage 7: Emby-API-Key — wo hinterlegen?

**Executive Recommendation:**
1. **Empfehlung:** In `.env`-Datei (nicht in `data/settings.json`), analog zu anderen Credentials (Faktenpaket: `AGENTS.md` Sicherheitsregeln: "API-Keys, Passwörter und Tokens gehören in `.env`-Dateien, niemals in den Code"). Key-Name: `EMBY_API_KEY`.
2. **Begründung:** `.env` ist gitignored, nicht im Code, und kann via `save_env_keys` (Faktenpaket: `system_api.py`) verwaltet werden. `settings.json` wäre falsch (wäre im Backup, ggf. im Docker-Image, wenn `data/` eingebacken wird — Faktenpaket warnt explizit vor diesem Sicherheitsbefund aus Kreativteam-Session 30.08.2026).
3. **Trade-off/Risiko:** Nutzer muss API-Key manuell aus Emby-Dashboard kopieren (Erweitert → API-Schlüssel) und in `.env` eintragen. **Mitigation:** Settings-UI: Neues Feld "Emby API-Key" (maskiert angezeigt, analog `mask_credential`/`is_masked` in `system_api.py` Z. 78-160), das `.env` schreibt. Optional: "API-Key testen"-Button (GET `/emby/System/Info` → 200 = OK).
4. **Alex-Entscheidung:** Soll der Emby-API-Key in `.env` (via Settings-UI, maskiert) oder in `data/settings.json` (einfacher, aber unsicherer) hinterlegt werden?

---

**Zusammenfassung der offenen Entscheidungen (7 Fragen, alle mit Empfehlung):**

1. **Slug vs. UUID** → Empfehlung: Slug (lesbar, mit Validierung)
2. **TMDb-Vorschlag Chip vs. ausblenden** → Empfehlung: 1-Klick-Chip
3. **Filmreihen-Carry-Over automatisch vs. optional** → Empfehlung: automatisch mit Aussetzen bei manueller Änderung
4. **Etappe 1 sofort, Etappe 2 später** → Empfehlung: getrennt (Etappe 1 zuerst)
5. **Sammlungs-Verwaltung Modal vs. Seite** → Empfehlung: Modal (analog Serien-Profile)
6. **Cover/Backdrop in Etappe 1 oder 2** → Empfehlung: erst Etappe 2 (sonst tot in Etappe 1)
7. **Emby-API-Key in `.env` oder `settings.json`** → Empfehlung: `.env` (Sicherheit)

Alle 7 Fragen sind mit klarer Empfehlung + Begründung + Trade-off versehen — Alex entscheidet, nie stellvertretend. Keine Spekulation, alle Empfehlungen basieren auf Faktenpaket + Codebasis.
