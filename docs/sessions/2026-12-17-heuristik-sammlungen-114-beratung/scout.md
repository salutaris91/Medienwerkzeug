# Rohoutput `scout` — Kreativteam-Sitzung 2026-12-17, Modus `beratung`

> Ungekürzter Rohoutput des Subagenten `scout` (divergente Stimme für Potenziale, kreative Chancen und Visionen).
> Basis: `marktrecherche.md` + Faktenpaket des Auftrags + ROADMAP #112–#116. Schreibgeschützte Vorab-Beratung, kein Bauplan.

---

# Scout-Gutachten: Heuristische Sammlungs-Vorschläge — Chancen, Vereinfachungen & Ausbaustufen

> **Modus:** `beratung` · **Rolle:** `scout` (divergente Stimme) · **Datum:** 2026-12-17
> **Basis:** `marktrecherche.md` (Live-TMDb-Messung 17.12.2026) + `ROADMAP.md` Z. 2748–2865 (#112–#116)
> **Status:** rein schreibgeschützt, keine Code-Änderungen, keine Datei-Pfad-Spekulation

---

## Vorab: Das schärfste Bild aus der Marktrecherche

Drei Erkenntnisse aus den Live-2026-Daten, die alles Nachfolgende tragen:

1. **Keywords + deutscher Plot sind komplementär, nicht redundant.** Der `Pickpocket`-Film hat `mafia` nicht als Keyword, aber im deutschen Plot. `Pressure` hat kein `based on a true story`, aber `world war ii` + `d-day` + Genre `Historie`. → **Die Heuristik muss beide Kanäle getrennt anzapfen und sich gegenseitig verstärken lassen.**
2. **Rausch-Keywords sind real und gefährlich.** `duringcreditsstinger`, `independent film`, `sequel`, `prequel`, `fiction` — wer die ungefiltert durchreicht, erzeugt dieselbe Emby-`<tag>`-Flut wie tinyMediaManager. → **Stoppwort-Liste ist Pflicht, nicht Kür.**
3. **Dateiname/Sendeplatz-Präfix ist das stärkste Signal für Mediathek-Titel** — und gleichzeitig der billigste, weil er null API-Calls kostet.

---

## 1. Ungehobene Signale jenseits Genre/Keyword

### 🟢 Billige Mitnahmen (in der Heuristik-Stufe sofort einbaubar)

| Signal | Nutzen für Alex | Aufwand | Begründung |
|:---|:---|:---|:---|
| **Sendeplatz-/Reihen-Präfix im Dateinamen** (`Sonntagsmärchen - …`, `Terra X …`, `Checker Tobi …`) | **Sehr hoch** — ist das exakteste Signal für Mediathek-Bestand, den Alex bereits kuratiert hat. Ein `Sonntagsmärchen`-Präfix = 100 %ig ein Märchenfilm, ohne dass irgendein Keyword das bestätigen muss. | **S** | Steht im Dateinamen, muss nur als kuratierte Präfix-Liste (DE + EN, ~20–40 Einträge zum Start) gegen den Dateinamen gematcht werden. `unicodedata` + `re` reichen. Kein API-Call. |
| **TMDb-Keywords als ODER-Signal zum Plot** (nicht als alleiniges Kriterium) | **Hoch** — `disaster movie` + `train` = Katastrophenfilm-Sammlung *oder* Zug-Filme. Die Marktrecherche zeigt: Keywords sind bei großen Releases ab Tag 1 da. | **S** | 0 Zusatz-Requests (bereits im `append_to_response`), müssen nur gegen die Lexikon-Synonymliste gematcht werden. |
| **Deutscher Plot (`overview`, `de-DE`) als Fallback-Kanal** | **Hoch** — fängt die Nischenfilme ab, die nur 0–2 Keywords haben (`Recep Ivedik 8` hat 1 Keyword, aber 487 Zeichen deutschen Plot). | **S–M** | Token-/Präfix-Matching (`weihnacht*` trifft *Weihnachten*, *Weihnachtsfilm*, *Vorweihnachtszeit*) über `unicodedata`-Normalisierung. Muss gegen Stoppwörter gehärtet werden. |
| **FSK als harter Filter** (TMDb `release_dates` DE, bereits angebunden) | **Mittel** — „Märchen ≤ FSK 6", „Katastrophenfilme ≤ FSK 12" — verhindert, dass die Heuristik einen Horrorfilm in „Familienkino" vorschlägt. | **S** | Already in the API response, just needs to be wired as a per-collection ceiling. |
| **Stoppwort-Liste für TMDb-Keywords** (`duringcreditsstinger`, `sequel`, `prequel`, `independent film`, `based on novel or book`, `fiction`, …) | **Hoch** — verhindert den tinyMediaManager-Anti-Pattern. | **S** | Statische Liste, ~20–30 Einträge, aus der Marktrecherche bereits partially bekannt. |

### 🟡 Lohnt sich in der Heuristik-Stufe, aber mit Bedacht

| Signal | Nutzen | Aufwand | Bedingung / Risiko |
|:---|:---|:---|:---|
| **„Filme, die Alex in ≥ 3 Sammlungen hat" → implizites Thema** | **Mittel** — erkennt querliegende Muster (z. B. ein Film in „Weihnachten" + „Familienkino" + „Wohlfühlfilme" = Kern eines impliziten „Gemütliche Feiertage"-Themas). | **M** | Braucht den completed collection index (#112), dann aber nur Mengen-Overlap. **Risiko:** Kann Zufallstreffer erzeugen, wenn Sammlungen breit sind. → Nur als *zusätzlicher* Chip, nie als Hauptkriterium. |
| **TMDb `belongs_to_collection` als Sammlungs-Kern** (Filmreihen) | **Mittel** — MCU, Star Wars, Harry Potter sind bereits TMDb-Filmreihen. Das bestehende Banner in `film_wizard.js` zeigt das schon. | **S** | Bereits angebunden! Nur konsequent als Sammlungs-Vorschlag nutzen, wenn die Filmreihe ≥ 2 Titel im NAS hat. |
| **Unicode-NFKC-Normalisierung + Bindestrich-Canonicalisierung** | **Hoch** (als Basis, nicht als Signal) | **S** | Die Marktrecherche hat `U+2011` (Non-Breaking Hyphen) in `high‑stakes mission` gefunden. Ohne Normalisierung matcht `high-stakes` ≠ `high‑stakes`. Muss *vor* jedem Matching laufen. |

### 🔴 Gehört in die KI-Stufe (nicht in die Heuristik)

| Signal | Warum jetzt noch nicht |
|:---|:---|
| **Cast/Crew-Überlappung („Tyler Perry"-Fingerabdruck)** | Braucht `/3/movie/{id}/credits` pro Film = 1 Extra-Request pro Titel. Bei 500 Filmen = 500 Requests (TMDb Rate Limit: 40/sec, also ~13 Sekunden — machbar, aber nicht kostenlos). Zudem: Die Heuristik kann „gleicher Regisseur" ohne KI nicht zu „ähnliche Filme" auflösen — dafür bräuchte man Cluster-Analyse. → **Erst sinnvoll, wenn die KI-Stufe die Semantik liefert** („Tyler Perry = schwarze Familiendramen mit Ensemble-Cast"), dann kann die Heuristik die Credits als *Signal* nachladen. |
| **Emby-Wiedergabedaten** („Filme, die Alex oft schaut" → Sammlung?) | **Offene Frage:** Ich kann ohne Code-Prüfung nicht bewerten, ob die Emby-API Wiedergabestats liefert, die das Medienwerkzeug bereits zieht oder ziehen könnte. → **Prüfhinweis für den Host-Agenten** (siehe Ende). |
| **OFDb-Altersfreigaben als zusätzliches Signal** | TMDb `release_dates` DE liefert bereits FSK — OFDb wäre redundant, es sei denn, OFDb hat feinere Kategorien („ab 0", „Infoprogramm"). → **Prüfhinweis:** Lohnt der OFDb-Scraper-Aufwand? Wahrscheinlich nein für die Heuristik-Stufe. |

---

## 2. Kuratiertes Lexikon: Minimale Pflege, maximale Wirkung

### Die Idee: Lexikon-Eintrag = Sammlungsthema mit Synonymen + Ausschlüssen

```
{
  "id": "weihnachten",
  "label": "Weihnachten",
  "media_types": ["film", "doku"],
  "required_genres": [],
  "excluded_genres": ["Horror"],
  "max_fsk": 12,
  "synonyms_de": ["weihnacht*", "fest der liebe", "heiliger abend", "xmas", "advent*"],
  "synonyms_en": ["christmas", "xmas", "holiday", "santa", "noel"],
  "keywords": ["christmas", "santa claus", "north pole", "winter holiday"],
  "prefixes": ["Weihnachtsfilm", "Weihnachtsgeschichte"],
  "stopwords": ["weihnachtsmann-killer", "black christmas"]
}
```

**Aufwand für Alex:** ~30 Minuten für 6 Starter-Themen (Weihnachten, Silvester, Märchen, Katastrophenfilme, Weltkrieg/Historie, Afrika). Danach: **Wachsendes System durch Ablehnungen.**

### 🌟 Die Schlüsselidee: „Diesen Film nie wieder für diese Sammlung vorschlagen" — Anti-Spam-Lerneffekt OHNE KI

**Das ist die wichtigste Vereinfachung im gesamten Entwurf.** Konkret:

1. Alex sieht einen Vorschlagschip „→ Weihnachten" für den Film `Last Christmas`.
2. Alex klickt **„Ablehnen"** (kleines ✕ am Chip, oder „Nicht für Weihnachten vorschlagen").
3. Das Medienwerkzeug speichert: `{collection: "weihnachten", rejected_title_id: "last-christmas-2019", reason: "user_rejected"}`.
4. Beim nächsten Film mit ähnlichem Keyword (`christmas`) prüft die Heuristik: Wurde ein Film mit *diesem* Keyword für *diese* Sammlung schon mal abgelehnt? → Wenn ja: Keyword für diese Sammlung auf eine **interne Blacklist** setzen.

**Was das kostet:** Eine JSON-Datei `data/collection_feedback.json` (atomar geschrieben, wie `collections/`), ein Button am Chip, ein Lookup vor dem Vorschlag. **Aufwand: S.**

**Was das bringt:**
- Das Lexikon lernt *implizit*, ohne dass Alex Synonymlisten pflegt.
- Nach 20–30 Ablehnungen pro Sammlung ist die Trefferquote dramatisch besser als jede manuell gepflegte Liste.
- **Es ist die perfekte Brücke zur KI-Stufe:** Die gesammelten Ablehnungen sind *exakt* die Trainingsdaten, die die spätere KI-Stufe braucht (siehe Punkt 5).
- **Kein KI-Provider, kein Training, kein Datenschutz-Problem** — reine lokale Regel: „Wenn Alex es abgelehnt hat, schlag es nicht nochmal vor."

### Lexikon-Pflege: Wer macht was?

| Ebene | Wer | Wie oft | Aufwand |
|:---|:---|:---|:---|
| **Starter-Lexikon (6–10 Themen)** | Alex (einmalig, mit KI-Vorschlag zum Befüllen) | 1× | ~30 Min |
| **Synonyme erweitern** | Implizit durch Ablehnungen + explizit durch „+ Suchwort hinzufügen" im Sammlungs-Profil | Laufend, nebenbei | 0 Extra-Pflege |
| **Ausschlüsse verfeinern** | Alex, wenn ein falscher Treffer auffällt | Selten | 1 Klick |
| **Komplette Regel überarbeiten** | Nur wenn Sammlung sich auflöst/zusammenführt | Sehr selten | — |

**Meine Einschätzung:** Das Lexikon-Modell ist der richtige Mittelweg zwischen „alles manuell" (Kometa/YAML-Hölle) und „alles KI" (Blackbox, teuer, Datenschutz). Es ist **wartbar von einer Person** und **lernt nebenbei**.

---

## 3. Altbestand rückwärts durchleuchten — Batch-Vorschlag mit Review-Liste

### Die Chance

Alex hat bereits importierte Sammlungen (*Weihnachten*, *Doku - Checker Tobi*, *Doku - Afrika*, …). Die Heuristik einmal über den **gesamten NAS-Bestand** laufen zu lassen und zu fragen:

> *„Diese 23 Filme passen zu ‚Weihnachten' — 8 sind schon zugewiesen, 15 sind neu. Alle 15 zuweisen?"*

…ist ein **Massen-Nutzen in einem Schritt**, statt jeden Film einzeln durchzugehen.

### Nutzen/Risiko-Abwägung

| Aspekt | Bewertung |
|:---|:---|
| **Nutzen** | **Sehr hoch** — Alex hat beschrieben, dass der NAS-Bestand teils manuell kuriert ist. Die Heuristik kann Lücken aufdecken, die manuell übersehen wurden. |
| **Risiko** | **Mittel** — Fehl-Treffer in der Batch-Liste sind weniger schlimm als Auto-Zuweisung (Alex sieht die Liste vor dem Bestätigen), aber eine 50er-Liste mit 10 Fehlern erzeugt Frust. |
| **Mitigation** | **2-Schritt-Vorschau** (wie in ROADMAP #114 Punkt 5 bereits skizziert): Erst Trefferliste zeigen, dann bestätigen. Pro Film ein ✓/✕-Häkchen. Sortiert nach Treffer-Konfidenz (Anzahl übereinstimmender Signale). |
| **Aufwand** | **M** — Backend: NFO-Scanner über alle `movie.nfo` + `tvshow.nfo`, Heuristik-Engine anwenden, Review-Liste generieren. Frontend: Ein neuer Dialog mit checkbarer Liste. |

### Meine Empfehlung

**Ja, aber zeitlich gestaffelt:**
1. **Zuerst** die Heuristik für den *Einzel-Vorschlag* beim Einpflegen bauen (ROADMAP #114 Stufe 0).
2. **Dann** (als eigener Schritt, nicht im selben Gate) den Batch-Modus als „Bestand durchleuchten"-Aktion im Sammlungs-Verwaltungsdialog.
3. **Warum getrennt?** Der Einzel-Vorschlag testet die Heuristik-Logik im Kleinen (wenige Filme, schnelles Feedback). Der Batch-Modus multipliziert dieselbe Logik × 500 — wenn die Heuristik noch Bug hat, sieht Alex es erst bei 500 Treffern.

---

## 4. Dokus & Serien: Heuristik-Chancen jenseits von Filmen

### 🟢 Die größten Chancen (sortiert nach Aufwand/Nutzen)

| Signal | Beispiel | Aufwand | Nutzen |
|:---|:---|:---|:---|
| **Titel-Präfix als Sendeplatz-Erkennung** | `Checker Tobi und …` → Sammlung „Doku - Checker Tobi"; `Terra X …` → Sammlung „Terra X" | **S** | **Sehr hoch** — Alex hat diese Sammlungen bereits importiert. Das Präfix ist das exakteste Signal, weil es *redaktionell gesetzt* ist (ZDF/ARD/KiKA kuratieren ihre Mediathek-Titel selbst). |
| **TVDB-Tags als Doku-Signal** | `tags` aus `/v4/series/{id}/extended` — bereits angebunden, 0 Zusatz-Requests | **S** | **Hoch** — TVDB-Tags enthalten Setting/Genre-Subtypen (z. B. `nature`, `science`, `travel`). Für Dokus oft präziser als TMDb-Keywords. |
| **Sendeplatz-Präfix für Doku-Serien** | `Die große Show …`, `Markus Lanz …`, `Lanz …` | **S** | **Mittel** — Doku-Talk/Sendeplatz-Sammlungen sind weniger „thematisch" als „redaktionell". Lohnt sich als eigene Präfix-Liste. |
| **TMDb-Keywords für Doku-Einzelfilme** | Wie Film-Heuristik, aber mit Doku-spezifischen Keywords (`nature`, `wildlife`, `space`, `climate change`) | **S** | **Mittel** — funktioniert identisch zur Film-Heuristik, nur andere Lexikon-Einträge. |

### 🔴 Was hier anders ist als bei Filmen

- **Serien haben Staffeln/Episoden** — die Heuristik muss entscheiden: Wird die *gesamte Serie* einer Sammlung zugeordnet (wie jetzt schon bei `#112`), oder nur einzelne Episoden? → **Empfehlung: Immer die ganze Serie**, sonst wird es unpflegbar.
- **Doku-Serien (Checker Tobi, Terra X) sind hybrid** — sie haben einen Serien-Mantel, aber jede Folge ist thematisch eigenständig. Die Sammlung „Doku - Checker Tobi" ist *redaktionell* (alle Folgen = Checker Tobi), nicht *thematisch*. → **Sendeplatz-Präfix ist hier das einzig sinnvolle Signal.**
- **TVDB-Tags sind bei Serien stärker als TMDb-Keywords** — TMDb hat bei Serien oft nur 2–3 Keywords, TVDB liefert Setting-tags (`small town`, `high school`, `medical`). → **TVDB-Tags für Serien priorisieren, TMDb-Keywords als Fallback.**

---

## 5. Etappen-Chancen: Was jetzt die KI-Stufe billiger macht

### Die 3 wichtigsten Weichenstellungen

#### ① Vorschlags-Treffer/Ablehnungen als JSON-Protokoll mitschreiben = kostenlose Trainingsdaten

**Was:** Jede Heuristik-Entscheidung wird protokolliert:
```json
{
  "timestamp": "2026-12-17T14:30:00Z",
  "title_id": "1458099",
  "title": "The Only Living Pickpocket in New York",
  "suggested_collections": ["krimi", "new-york"],
  "signals_matched": {
    "krimi": ["keyword:pickpocket", "genre:Krimi", "plot:mafia"],
    "new-york": ["keyword:new york city", "keyword:nyc subway"]
  },
  "user_action": "accepted_krimi_rejected_newyork",
  "accepted": ["krimi"],
  "rejected": ["new-york"]
}
```

**Kosten:** Ein `write_json_file()`-Aufruf pro Vorschlags-Interaktion. **Aufwand: S** (im Grunde ein Log, der ohnehin nützlich ist für Debugging).

**Nutzen für die KI-Stufe:** Wenn Alex nach 6 Monaten 200+ Filme mit Heuristik-Vorschlägen verarbeitet hat, liegen **200+ gelabelte Datensätze** vor: „Bei diesen Signalen hat Alex Ja gesagt, bei diesen Nein." Das ist *exakt*, was man braucht, um:
- Die Heuristik-Gewichte nachzukalibrieren (welches Signal wiegt schwerer?).
- Einen einfachen Klassifikator zu trainieren (scikit-learn, lokal, ohne API-Provider).
- Die Prompt-Grundlage für die KI-Stufe zu füllen („Alex mag diese Art von Vorschlägen").

**Meine starke Empfehlung:** Das Protokoll **jetzt** einbauen, auch wenn die KI-Stufe noch 6 Monate weg ist. Es kostet nichts, und die Daten sind unwiederbringlich, wenn man sie nachträglich nicht hat.

#### ② Signalkanalisierung jetzt, Modell später

**Was:** Die Heuristik-Engine erzeugt einen **kanonischen Signalvektor** pro Titel:
```
{
  "genres": ["Drama", "Thriller", "Krimi"],
  "keywords_clean": ["pickpocket", "new york city", "nyc subway", "tragic"],
  "plot_tokens_de": ["taschendieb", "mafia", "usb-stick"],
  "fsk": 6,
  "year": 2026,
  "prefix_match": null,
  "collection_overlap": []
}
```

Dieser Vektor ist die *einzige* Schnittstelle zwischen Signal-Erkennung und Sammlungs-Matching.

**Kosten:** Einmalig sauber implementieren. **Aufwand: S–M.**

**Nutzen für die KI-Stufe:** Wenn später die KI kommt, muss man **nur das Matching-Modul austauschen** (Heuristik → Klassifikator), aber die gesamte Signal-Erkennung bleibt identisch. Das ist der klassische „Model-Swap"-Trick: Die teure Arbeit (API-Calls, Normalisierung, Stoppwort-Filter) ist already done.

#### ③ Explainability-Text als Prompt-Grundlage

**Was:** Jeder Vorschlagschip zeigt nicht nur „→ Weihnachten", sondern auch *warum*:
> *„→ Weihnachten — weil: Keyword `christmas`, Plot enthält `Heiligabend`, FSK 6 ≤ 12 ✓"*

**Kosten:** Ein Template-String pro Signal-Typ. **Aufwand: S.**

**Nutzen für die KI-Stufe:** Die Explainability-Texte sind **fertige Few-Shot-Examples** für den KI-Prompt. Wenn die KI-Stufe später sagt: „Erkläre, warum dieser Film in die Sammlung passt", kann sie exakt dieselbe Struktur verwenden — nur mit KI-generierten Begründungen statt Template-Texten.

---

## 6. Wo mutig sein — wo bewusst konservativ

### 🟢 Mutig sein bei:

**Automatische Sammlungsanlage-Vorschläge bei Keyword-Häufung**

> *„Auffälligkeit: 7 deiner Filme haben das Keyword `train` oder `disaster movie` — aber keine Sammlung deckt das ab. Neue Sammlung ‚Zug-Filme' anlegen?"*

- **Warum mutig ok:** Es ist ein *Vorschlag*, keine Auto-Anlage. Alex entscheidet mit 1 Klick. Die Heuristik erkennt Lücken im Sammlungs-Bestand, die Alex selbst nicht sieht.
- **Aufwand:** S — nur eine Häufigkeitszählung über alle Keywords, die keine Sammlung abdeckt.
- **Risiko:** Niedrig — Vorschlag ist leicht ignorierbar.
- **Umsetzung:** Einmal pro Woche (oder auf Knopfdruck) alle ungedeckten Keywords zählen, Top-3 als „Neue Sammlung?"-Chips anzeigen.

**„Diese Sammlung ist dünn" — Warnung bei < 3 Titeln**

> *„‚Zug-Filme' hat nur 2 Titel — lohnt sich eine eigene Sammlung?"*

- **Aufwand:** S — simpler Count-Check.
- **Nutzen:** Verhindert Sammlungsmüll (5 Sammlungen mit je 1 Film).

### 🔴 Bewusst konservativ bei:

**Keine Auto-Zuweisung ohne explizite Bestätigung.** Immer. Ohne Ausnahme. Die Marktrecherche zeigt: Kometa's YAML-Hölle und Embys `<tag>`-Flut sind *genau* das passiert, weil jemand „automatisch" wollte.

**Keine Emby-Wiedergabedaten als Heuristik-Signal** (zumindest nicht in Stufe 0). Zu viele ungeklärte Fragen (API-Verfügbarkeit, Datenschutz, Aussagekraft). → Erst in der KI-Stufe evaluieren.

**Kein Fuzzy-Matching auf Dateinamen-Ebene** (wie `rapidfuzz`). Die Marktrecherche empfiehlt explizit: **Präzises Token-/Präfix-Matching ist besser als Edit-Distance** bei kurzen Keywords. `train` ↔ `brain` ↔ `rain` sind gefährliche Falsch-Positive. → Bei Python-Bordmitteln bleiben.

---

## Offene Fragen & Prüfhinweise für den Host-Agenten

### Ohne Code-Prüfung nicht bewertbar:

1. **Emby-API: Wiedergabedaten abrufbar?**
   - Emby hat `/emby/Users/{UserId}/Items` mit `SortBy=DatePlayed` und `Filters=IsPlayed`. Aber: Liefert es *aggregierte* Statistiken („wie oft gespielt") oder nur „zuletzt gespielt"? Für ein „Filme, die Alex oft schaut"-Signal bräuchte man Play-Count.
   - **Prüfhinweis:** `curl -s "http://{emby}/emby/Users/{UserId}/Items?SortBy=DatePlayed&Filters=IsPlayed&Limit=5" -H "X-Emby-Token: …"` — liefert das `UserData.PlayCount`? Wenn ja, wäre es ein interessantes *ergänzendes* Signal für die KI-Stufe.

2. **Besteht bereits eine Abstraktion für Signal-Vektoren?**
   - Die ROADMAP erwähnt `metadata_collections` in `/api/scan-project` und `/api/series/detect`. Gibt es dort bereits eine strukturierte Rückgabe, die man als Signal-Vektor erweitern könnte?
   - **Prüfhinweis:** `gui/api/project_api.py` Z. 477–479 und `_scan_inbox_suggestions` (Z. 1954–2004) ansehen — welche Datenstruktur liefern sie heute?

3. **OFDb-Scraper: Existiert er schon?**
   - Die ROADMAP erwähnt OFDb als Quelle. Gibt es bereits einen OFDb-Scraper im Medienwerkzeug, oder ist das nur geplant?
   - **Prüfhinweis:** `grep -r "ofdb" gui/` — wenn ja, welche Daten liefert er (FSF/FSK, Altersfreigabe, additional tags)?

4. **TVDB-Tags: Werden sie bereits im Film-/Doku-Assistenten angezeigt?**
   - Die Marktrecherche sagt: TVDB tags sind angebunden (`gui/mw_metadata.py` Z. 2060). Aber werden sie auch im Frontend gezeigt? Wenn nicht: Wo würden sie hingehören?
   - **Prüfhinweis:** `gui/static/js/film_wizard.js` — gibt es eine Stelle, die TVDB-Daten rendert?

### Offener Informationsbedarf:

- **TMDb-Keyword-IDs vs. Keyword-Namen:** Die Marktrecherche sagt: TMDb liefert numerische `id` + englischen `name`. Soll das Lexikon mit IDs oder Namen matchen? IDs sind stabiler (Namen können sich ändern), aber Namen sind lesbarer. → **Empfehlung: Lexikon speichert Namen, Matching läuft normalisiert über Namen, IDs nur als optionales Backup.**
- **Batch-Größe für den Altbestand-Scan:** Wie viele NFOs hat Alex auf dem NAS? 100? 1000? 5000? Das bestimmt, ob der Scan synchron (bei < 200) oder als Hintergrund-Job (bei > 500) laufen muss.

---

## Executive Recommendation: Top-3-Chancen mit bestem Nutzen/Aufwand-Verhältnis

### 🥇 Platz 1: Sendeplatz-Präfix-Erkennung + kuratierte Präfix-Liste (Aufwand: S, Nutzen: sehr hoch)

**Warum:** Es ist das **exakteste Signal** für Alex' Mediathek-Bestand, kostet **null API-Calls**, und Alex hat die Präfixe (*Sonntagsmärchen*, *Terra X*, *Checker Tobi*) bereits implizit kuratiert (indem er die Dateien so benannt hat). Die Marktrecherche bestätigt: Dateiname ist bei Nischen-Titeln das zuverlässigste Signal, wenn Keywords dünn sind.

**Konkret:** Eine JSON-Datei `data/sendeplatz_prefixes.json` mit ~20–40 Einträgen, ein Regex-Matcher in `/api/scan-project`, und ein 1-Klick-Chip im Film-Assistent. Fertig in einem halben Gate-A2-Lauf.

### 🥈 Platz 2: Ablehnungs-Feedback als implizites Lernen (Aufwand: S, Nutzen: hoch — auch als KI-Brücke)

**Warum:** Ein „✕ Nicht vorschlagen"-Button am Chip + `data/collection_feedback.json` = das Lexikon lernt nebenbei, ohne dass Alex Synonymlisten pflegt. Nach 20–30 Ablehnungen pro Sammlung ist die Trefferquote besser als jede manuelle Liste. Und: **Es sind die exakten Trainingsdaten für die KI-Stufe.**

**Konkret:** Feedback-Store (atomar geschrieben, wie `collections/`), Button am Chip, Lookup vor dem Vorschlag. Kein KI-Provider, kein Training, kein Datenschutz-Problem.

### 🥉 Platz 3: Signalvektor-Protokoll mitschreiben (Aufwand: S, Nutzen: hoch für die Zukunft)

**Warum:** Ein JSON-Log pro Vorschlags-Interaktion kostet praktisch nichts, und die Daten sind **unwiederbringlich**, wenn man sie nachträglich nicht hat. Nach 6 Monaten hat Alex 200+ gelabelte Datensätze — das ist der Goldstandard für jede spätere KI-Kalibrierung.

**Konkret:** `data/collection_suggestions_log.json` (rotierend, max. 1000 Einträge), geschrieben bei jeder Chip-Interaktion (akzeptiert/abgelehnt/ignoriert). Enthält: Titel-ID, vorgeschlagene Sammlungen, gematchte Signale, User-Aktion.

### Zusammenfassung in einem Satz:

> **Die Heuristik-Stufe ist nicht „weniger als KI" — sie ist das *Fundament*, auf dem die KI-Stufe aufbaut.** Sendeplatz-Präfixe + kuratiertes Lexikon + Ablehnungs-Feedback + Signalprotokoll = in 4 kleinen Schritten (je S) ein System, das ohne KI besser wird als es heute ist, und wenn die KI kommt, steht das Fundament already.

---

*Gutachten erstellt von `scout` im Kreativteam-Modus `beratung`. Rein schreibgeschützt, keine Code-Änderungen, keine Datei-Pfad-Spekulation. Alle Aufwandsschätzungen basieren auf den verifizierten Fakten aus `marktrecherche.md` und `ROADMAP.md` #112–#116. Offene Fragen sind als Prüfhinweise für den Host-Agenten gekennzeichnet.*
