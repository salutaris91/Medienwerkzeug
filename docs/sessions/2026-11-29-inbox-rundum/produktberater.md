> **Archiv — ungekürzter Rohoutput** · Rolle: `produktberater` · Session: 2026-11-29-inbox-rundum · Modus: `beratung` · Task-ID: ses_dd9a068fdffeCK0vAMkB8J8hF3
> Inhalt unterhalb dieser Trennlinie wird wörtlich übernommen.

---

# produktberater — Rohoutput (2026-11-29, Modus beratung)

## 1. Kernthesen (3–5)

1. **Die Inbox hat ein Identitätsproblem, kein Feature-Problem.** Sidebar (`#section-project-folders`, einfache Liste) und Smart-Inbox-Karte (`#card-smart-inbox`, angereicherte Ansicht) zeigen dieselben Daten in zwei Render-Pfaden. Jede Verbesserung an der einen Stelle muss an der anderen mitgedacht werden — das ist der teuerste Hebel, nicht neue Features.

2. **Hygiene vor Komfort.** #81 (lose `-thumb.jpg` in `inbox_root`) und #68 (`safe_move_recursive` über gesamten `inbox_root` bei Einzeldatei-Auftrag) sind Datenmüll- bzw. Datenverlust-Risiken. Bevor ich Skeleton-Loader oder Typ-Filter baue, muss der Boden trocken sein. Alles andere baut auf Sand.

3. **Der 30-s-Blind-TTL ist der eigentliche Transparenz-Killer.** Nach Quarantäne, StreamFab-Import, Job-Abschluss oder Löschen zeigt die Smart Inbox bis zu 30 Sekunden alte Daten — während die Sidebar (`/api/status`) schon aktuell ist. Das erzeugt das Gefühl „die UI hinkt", ohne dass ein neues Feature nötig wäre. Ein einfacher Invalidation-Hook (Job-Ende → Cache flush) löst 80 % des Problems.

4. **Sequenzielle Kaskade ist Gift für die wahrgenommene Ladezeit.** `fetchStats()` → `fetchYoutubeSubscriptions()` → `fetchSmartInboxSuggestions()` seriell zu feuern bedeutet: Die Inbox erscheint immer als letztes, obwohl sie für Alex das wichtigste Startseiten-Element ist. Parallelisieren (oder zumindest Inbox vorziehen) ist ein 10-Zeilen-Fix mit sofortiger Wirkung.

5. **Mut zur Lücke: Sidebar kann bleiben, aber sie muss *dasselbe* zeigen.** Statt Sidebar und Smart Inbox zusammenzuführen (großer Refactor), reicht es, die Sidebar auf einen minimalen Navigations-Anker zu reduzieren („Inbox-Projekte: 7") und den Klick in die Smart-Inbox-Karte springen zu lassen. Kein zweiter Render-Pfad, keine doppelten Quarantäne-Buttons, kein Drift.

## 2. Nutzen-/Aufwands-Matrix

| Idee | Alltagsnutzen | Review-/Bauaufwand | Risiko | Bewertung |
|------|:---:|:---:|:---:|-----------|
| **Lade-/Fehlerzustand Smart Inbox** (Skeleton oder „Inbox wird geladen…") | ★★☆ hoch — jeder Page-Load | ★☆☆ klein — 1 HTML-Template + 3 JS-Zeilen | minimal | **MVP — Etappe 1** |
| **Cache-Invalidierung** (Job-Ende/Löschen/Quarantäne/Import → `_inbox_cache_time = 0`) | ★★★ sehr hoch — beseitigt das „UI hinkt"-Gefühl | ★★☆ mittel — 4–5 Hook-Stellen im Backend suchen und patchen | mittel (falsche Stelle übersehen) | **MVP — Etappe 1** |
| **Sequenz → Parallel** (Inbox-Fetch vorziehen oder `Promise.all`) | ★★☆ hoch — Inbox erscheint 2–4 s früher | ★☆☆ klein — `updateHomepageData` umsortieren | minimal | **MVP — Etappe 1** |
| **#81: `-thumb.jpg` in `episode_allowed_files` aufnehmen** | ★★★ Pflicht — verhindert Datenmüll in `inbox_root` | ★☆☆ klein — 1 Zeile + Test | minimal | **MVP — Etappe 1 (Hygiene)** |
| **#68: `safe_move_recursive` bei `is_single_file` absichern** (`cleanup_empty_dirs` nur wenn `current_dir != inbox_root`) | ★★★ Pflicht — verhindert Fremdlöschung | ★★☆ mittel — Logik eng fassen, Test mit Einzeldatei + fremden Ordnern | mittel (Regression bei Projekt-Ordnern) | **MVP — Etappe 1 (Hygiene)** |
| **#90: Sample-Erkennung R1/R3/R5** | ★★☆ mittel — betrifft reale StreamFab-Downloads | ★☆☆ klein — Regex-Erweiterung | minimal | **MVP — Etappe 2** |
| **#81 Rest: `cleanup_empty_dirs` auf `current_dir != inbox_root` ausweiten** | ★★☆ mittel — leere Quellordner mit Sample/Release-Beifang | ★★☆ mittel — Endbereinigung Z. 382 anpassen, Test | mittel | **Etappe 2** |
| **Typ-Filter (#70)** in Smart Inbox | ★★☆ mittel — nützlich bei >20 Projekten | ★★☆ mittel — UI + Filter-Logik | minimal | **Etappe 2 — aber erst nach Hygiene** |
| **Mehrdatei-Ordner aufklappen (#71)** | ★★☆ mittel — Serie vs. Film schneller erkennbar | ★★★ groß — verschachtelte Render-Logik, Group-Banner existiert schon teilweise | mittel | **Etappe 3 — Gold-Plating-Gefahr** |
| **Sidebar-Inbox-Verschmelzung** (Sidebar zeigt nur Zähler, Klick → Smart Inbox) | ★★☆ mittel — beseitigt Drift | ★★☆ mittel — Sidebar-Render entschlacken | mittel (Sidebar-Nutzer verlieren Direktzugriff) | **Etappe 2 — aber minimal: nur `hidden` setzen wenn Smart Inbox sichtbar** |
| **Status-Spiegelung #95** (queued/running/paused in Smart Inbox) | ★★☆ mittel — konsistente Ansicht | ★★☆ mittel — Set-Pflege an 5+ Stellen | mittel | **Etappe 2 — nur wenn #95-Mirror eng bleibt** |
| **Skeleton-Loader mit Stufen-Anzeige** („Scanne Ordner… / Analysiere Codecs… / Fertig") | ★☆☆ niedrig — Over-Engineering für Einzelnutzer | ★★★ groß — Backend müsste Teilschritte liefern | hoch (neues API-Protokoll) | **verzichtbar** — einfacher Text reicht |
| **Zweistufiges Laden** (erst Projekt-Liste, dann Details pro Karte) | ★☆☆ niedrig — bei 15–30 Projekten kein Flaschenhals | ★★★ groß — N+1-API-Design, Cache-Komplexität | hoch | **verzichtbar** — Cache-Invalidierung + Parallelisieren löst das Problem billiger |
| **Quarantäne-Aufräumlogik** (automatisches Leeren der `.medienwerkzeug-trash`) | ★☆☆ niedrig — #32 existiert schon als Roadmap | ★★☆ mittel | mittel | **später — gehört nicht in Inbox-Rundum** |

## 3. Straffziehungs-Urteil

**Sidebar `#section-project-folders` vs. Smart Inbox `#card-smart-inbox`:**
→ **Zusammenführen im Minimal-Modus:** Die Sidebar zeigt aktuell eine vollständige Projektliste mit Quarantäne-Buttons — exakt dieselbe Funktion wie die Smart Inbox, nur ohne Badges/Gruppen/Checkboxen. Vorschlag: Sidebar auf einen **einzigen Eintrag** „Inbox-Projekte (N)" reduzieren, Klick scrollt zur Smart-Inbox-Karte. Der „Unsortierte Einzeldateien"- und „Alle Dateien"-Eintrag bleiben als Navigationsanker für die alte Detailansicht. Das eliminiert den Render-Drift, ohne die Sidebar-Struktur zu zerstören. **Review-Aufwand: gering, weil nur `renderProjectList` verschlankt wird.**

**BEREINIGEN-Button (`#btn-paths-clean-trigger`):**
→ **Behalten, aber umbenennen.** Der Button sitzt richtig (im Smart-Inbox-Kopf), aber „BEREINIGEN" ist zu generisch. Besser: „Leere Ordner entfernen" oder „Aufräumen". Funktion bleibt.

**Drei Import-/Speicher-Orte (StreamFab-Badge im Header, StreamFab-Button in Sidebar/Settings, Import-Quelle in Settings):**
→ **Nicht in diesem Paket anfassen.** StreamFab ist ein separater Import-Kanal, kein Inbox-Duplikat. Die drei Orte sind verwirrend, aber eine Zusammenführung wäre ein eigenes Feature (Roadmap #45). Hier nur dokumentieren, nicht ändern.

## 4. Empfohlener Etappenschnitt

### Etappe 1: Pflicht-Hygiene + Transparenz-Grundausstattung
**Inhalt:**
- #81 Kernfix: `{clean_title}-thumb.jpg` in `episode_allowed_files` aufnehmen (processor.py Z. 1960)
- #68 Kernfix: `safe_move_recursive` mit `cleanup_empty_dirs` nur aufrufen wenn `current_dir != inbox_root` (oder: bei `is_single_file` den Walk auf das konkrete Datei-Verzeichnis begrenzen)
- Cache-Invalidierung: `_inbox_cache_time = 0` setzen bei Job-Abschluss, Quarantäne, Löschung, StreamFab-Import (4–5 Stellen)
- Ladezustand: `#smart-inbox-list` zeigt initial „Inbox wird geladen…" statt leer
- Fehlerzustand: Bei `/api/inbox/analyze`-Fehler sichtbarer Hinweis statt nur `console.error`
- Sequenz → Parallel: `fetchSmartInboxSuggestions()` vor `fetchStats()` ziehen oder `Promise.all`

**Nutzen:** Datenhygiene wiederhergestellt, Inbox erscheint 2–4 s früher, kein „UI hinkt" nach Aktionen, kein leeres Loch beim Laden.

**Review-Aufwand:** ★★☆ mittel — Hygiene-Fixes eng und testbar, Cache-Invalidierung erfordert 4–5 Stellen im Backend.

**Akzeptanzkriterium:** Nach Quarantäne eines Projekts erscheint die Smart Inbox innerhalb von 2 s aktualisiert (nicht 30 s); nach einem Einzeldatei-Auftrag liegen keine `-thumb.jpg` lose in `inbox_root`; `safe_move_recursive` bei `is_single_file=True` löscht keine fremden Projektordner; beim Seitenladen steht innerhalb von 100 ms „Inbox wird geladen…" in der Smart-Inbox-Karte.

**Bewusst nicht drin:** Typ-Filter, Aufklappen, Sidebar-Verschmelzung, Sample-Erkennung R1/R3/R5, #95-Spiegelung.

### Etappe 2: Straffziehen + Sample-Hygiene
**Inhalt:**
- Sidebar-Verschmelzung (Minimal-Modus): `renderProjectList` auf Inbox-Zähler + Navigationsanker reduzieren
- #90: Sample-Erkennung R1/R3/R5 (Regex-Erweiterung)
- #81 Rest: `cleanup_empty_dirs` in Endbereinigung (Z. 382) auf `current_dir != inbox_root` ausweiten, damit leere Einzelvideo-Quellordner inkl. Sample/Release-Beifang aufgeräumt werden
- #70: Typ-Filter in Smart Inbox (Film/Serie/Doku/Unbekannt)
- #95-Spiegelung: `activeProjectsProcessing` in Smart-Inbox-Zeilen anzeigen (Status-Badge)

**Nutzen:** Eine einzige Inbox-Ansicht statt zwei; Sample-Müll wird erkannt; laufende Jobs sind in der Smart Inbox sichtbar.

**Review-Aufwand:** ★★☆ mittel — Sidebar-Verschmelzung erfordert Regression-Test (Navigations-Anker, Drag&Drop); Typ-Filter ist Frontend-only.

**Akzeptanzkriterium:** Sidebar zeigt nur noch „Inbox-Projekte (N)" + „Unsortierte Einzeldateien" + „Alle Dateien"; Klick auf „Inbox-Projekte" scrollt zur Smart-Inbox-Karte; Sample-Dateien mit R1/R3/R5 im Namen werden als Sample erkannt und beim Import/Verarbeitung korrekt behandelt; laufende/pausierte Jobs zeigen in der Smart Inbox einen Status-Badge.

**Bewusst nicht drin:** Mehrdatei-Ordner aufklappen (#71), Banner-Sofortstart sortiert (#87), `clean_show_name` &/'-Kollisionen (#84).

### Etappe 3: Komfort (optional, nach Stabilitäs-Nachweis)
**Inhalt:**
- #71: Mehrdatei-Ordner aufklappen (Staffel-Schnellauswahl existiert schon als #74 — darauf aufbauen)
- #87: Banner-Sofortstart sortiert (Gruppen-Banner nach Datum/Name)
- #82: Ignorierte Gruppen bei neuen Folgen wieder einblenden
- #84: `clean_show_name` &/'-Kollisionen

**Nutzen:** Komfort für Power-User, aber kein Blocker im Alltag.

**Review-Aufwand:** ★★★ groß — verschachtelte Render-Logik, Group-Banner-Interaktion.

**Akzeptanzkriterium:** Klick auf einen Serien-Ordner in der Smart Inbox klappt die Episodenliste auf; Gruppen-Banner zeigen die neueste Folge zuerst; ignorierte Gruppen tauchen wieder auf, wenn eine neue Episode importiert wird.

**Bewusst nicht drin:** Alles was über die Inbox hinausgeht (Multi-Cloud, JDownloader, Desktop-App).

## 5. Bewusst verworfen / später

| Idee | Begründung |
|------|------------|
| **Skeleton-Loader mit Stufen-Anzeige** | Over-Engineering. Ein Text „Inbox wird geladen…" reicht. Backend müsste sonst Teilschritte liefern — neues API-Protokoll für minimalen UX-Gewinn. |
| **Zweistufiges Laden (erst Liste, dann Details pro Karte)** | Bei 15–30 Projekten kein Flaschenhals. Cache-Invalidierung + Parallelisieren löst das Problem billiger. N+1-API-Design wäre Wartungsballast. |
| **Quarantäne-Aufräumlogik in diesem Paket** | Gehört zu #32 (automatische Papierkorb-Leerung), nicht in Inbox-Rundum. Scope creep. |
| **#45 Startseite komplett neu gestalten** | Zu groß. Die Sidebar-Verschmelzung (Etappe 2) ist der minimale Ausschnitt, der hier reinpasst. |
| **StreamFab-Import-Orte zusammenführen** | Eigener Roadmap-Punkt, eigenes Paket. Hier nur dokumentieren. |
| **Mehrdatei-Ordner aufklappen in Etappe 1** | Zu komplex für die Basis-Etappe. Group-Banner (#74) und Staffel-Schnellauswahl (#74) existieren schon — darauf kann Etappe 3 aufbauen. |
| **`clean_show_name` &/'-Kollisionen (#84) in Etappe 1/2** | Edge-Case. Erst angehen, wenn Hygiene steht und ein konkreter Fall auftritt. |

## 6. Wo ich gegen scout/grafiker-Stimmung bremse

**Erwartbare Overreach-Ideen, die ich aktiv zurückhalte:**

1. **„Komplettes Redesign der Startseite"** — Alex hat „rund um die Inbox verbessern" gesagt, nicht „Startseite neu erfinden". Etappe 2 (Sidebar-Verschmelzung) ist der maximal sinnvolle Eingriff. Alles andere gehört in ein eigenes Paket mit eigenem Gate-A2-Lauf.

2. **„Echtzeit-Updates via WebSocket/SSE für die Inbox"** — Der 6-s-Poll ist für einen Einzelnutzer völlig ausreichend. WebSocket-Infrastruktur ist ein eigenes Projekt (Auth, Reconnect, Heartbeat) und löst kein Problem, das Cache-Invalidierung nicht billiger löst.

3. **„Drag & Drop zwischen Sidebar und Smart Inbox"** — Die Sidebar hat `draggable="true"` (app.js Z. 2497), aber das ist ein Legacy-Überbleibsel. Statt Drag & Drop zwischen zwei Ansichten zu bauen, die wir zusammenführen wollen: erst verschlanken, dann sehen ob es noch gebraucht wird.

4. **„Pro-Projekt Fortschrittsbalken in der Smart Inbox"** — Die Queue-Anzeige existiert schon (`#dashboard-queue-compact`). Ein zweiter Fortschritts-Mechanismus pro Karte wäre Redundanz. #95-Spiegelung (Status-Badge) reicht.

5. **„Automatische Gruppierung nach Genre/Jahr"** — Die Gruppierung nach Show (`detectInboxGroups`) ist schon komplex genug. Genre/Jahr-Gruppierung wäre ein neues Feature mit eigenem API-Endpoint, eigenem Cache, eigenem UI. Nicht in diesem Paket.

6. **„Inbox-Preview mit Thumbnail-Grid"** — Verlockend, aber: Thumbnails generieren = ffprobe + ffmpeg-Snapshot pro Datei = Kaltstart-Vervielfachung. Der 30-s-Cache wäre dann 60+ s. Nicht bevor der Cache nicht mal invalidiert wird.

---

**Zusammenfassung für Alex:**

Etappe 1 ist Pflicht — ohne Hygiene (#81/#68) und Transparenz (Cache-Invalidierung + Ladezustand) baut alles andere auf einem lecken Fundament. Etappe 2 beseitigt die größte Dopplung (Sidebar vs. Smart Inbox) und bringt Sample-Hygiene. Etappe 3 ist Kür für Power-User-Komfort.

**Meine Empfehlung:** Etappe 1 als einzelnen Gate-A2-Lauf mit `--worker-model standard` (Hygiene-Fixes sind eng, aber die Cache-Invalidierung erfordert sorgfältiges Suchen). Etappe 2 und 3 danach, wenn Etappe 1 im Alltag stabil läuft.