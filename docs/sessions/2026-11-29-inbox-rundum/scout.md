> **Archiv — ungekürzter Rohoutput** · Rolle: `scout` · Session: 2026-11-29-inbox-rundum · Modus: `beratung` · Task-ID: ses_dd9a0f4b6ffeMailq9Bf8iRyk8
> Inhalt unterhalb dieser Trennlinie wird wörtlich übernommen (Rechtschreibfehler wie „Beschung" bewusst nicht korrigiert).

---

# scout — Rohoutput (2026-11-29, Modus beratung)

## 1. Kernthesen

Die Inbox fühlt sich aktuell an wie ein schwarzes Loch: Dateien verschwinden hinein, aber der Nutzer sieht weder, was gerade passiert (Lade-Leere, geschluckte Fehler), noch was das System daraus gemacht hat (blinder 30-s-Cache ohne Invalidierung). Zwei parallele Darstellungen (Sidebar + Startseiten-Karte) erzählen dieselbe Geschichte in unterschiedlicher Sprache — das erzeugt Inkonsistenzen und kognitive Reibung. Der größte ungenutzte Hebel ist **Ehrlichkeit**: Wenn die UI jederzeit zeigt, was sie weiß, was sie gerade prüft, was sie nicht weiß und warum — dann entsteht Vertrauen statt „hat es geklappt oder hängt es?". Komfort entsteht nicht durch mehr Buttons, sondern durch weniger Rätselraten: Jede Zeile sollte dem Nutzer eine Frage vor dem Klick beantworten, nicht eine neue aufmachen.

## 2. Ideenliste

### 2.1 Zweistufiges Laden mit Skeleton + „Codec-Scan läuft…" (nah umsetzbar)
**Beschreibung:** Beim Seitenaufruf sofort Skeleton-Zeilen rendern (Ordnername + Badge-Platzhalter), parallel dazu einen leichten `/api/inbox/analyze?phase=structure` aufrufen, der nur `os.listdir` + `os.stat` zurückgibt (unter 200 ms). Die UI zeigt sofort alle Projekte mit Name, Größe, Datum, Dateianzahl. Im Hintergrund läuft Phase 2 (ffprobe-Codec-Scan, NFO-Parsing, Profil-Match) als separater Request oder SSE-Stream; Codec-Badges und Profil-Treffer ploppten einzeln nach, sobald sie vorliegen — mit dezentem Fade-in.
**Nutzen:** Der Nutzer sieht innerhalb von 200 ms „seine Welt" — auch bei 30 Projekten mit großen Ordnern. Das Gefühl „die Seite ist kaputt/leer" verschwindet komplett.
**Aufwand:** M (Backend: Endpoint aufsplitten oder `?detail=light|full`; Frontend: Skeleton + partial-update-Logik)
**Risiko:** Zwei Request-Pfade erhöhen die Testfläche; SSE ist eleganter, aber komplexer als Polling.
**Leitfrage:** 1 (Lade-Transparenz)

### 2.2 mtime-basierter Codec-Cache statt blindem 30-s-TTL (nah umsetzbar)
**Beschreibung:** Statt `if now - _inbox_cache_time < 30` einen Cache pro Datei/Ordner führen, keyed auf `(path, mtime, size)`. Ändert sich eine Datei nicht, wird der ffprobe-Wert wiederverwendet — über Seitenloads hinweg, persistent in einer kleinen JSON-Datei unter `data/inbox_codec_cache.json`. Der 30-s-TTL fliegt ganz raus; Invalidierung passiert deterministisch bei Job-Abschluss (Hook in `files[]`-Callback), Quarantäne, StreamFab-Import und manuellem „Aktualisieren"-Button.
**Nutzen:** Kaltstart nach App-Neustart bleibt schnell (letzte Codec-Ergebnisse sind noch gültig); nach Aktionen sieht die UI sofort das frische Ergebnis, nicht 30 s lang den alten Zustand.
**Aufwand:** S–M (Cache-Struktur + 4–5 Invalidierungs-Hooks)
**Risiko:** Cache-Datei muss gegen Korruption geschützt werden (atomic write); bei SMB-Freigaben ist mtime nicht immer zuverlässig → Fallback auf „force refresh"-Button vorsehe.
**Leitfrage:** 1

### 2.3 Sichtbarer Fehlerzustand mit Retry-Button (nah umsetzbar)
**Beschreibung:** Wenn `/api/inbox/analyze` fehlschlägt (Netzwerk, 500, Timeout), statt `console.error` eine sichtbare Fehlerzeile im `#smart-inbox-list` rendern: „Inbox-Analyse fehlgeschlagen — [Erneut versuchen]". Optional: letzte erfolgreiche Daten mit Zeitstempel weiter anzeigen („Zuletzt aktualisiert vor 4 Min. — neuer Versuch fehlgeschlagen").
**Nutzen:** Der Nutzer weiß, dass etwas schiefging, und hat einen klaren nächsten Schritt. Verhindert „steht die App?"-Momente.
**Aufwand:** S (reine Frontend-Änderung + Backend sollte HTTP-Status statt leerer Liste liefern)
**Leitfrage:** 1

### 2.4 „Aktualisiert vor…" — relativer Zeitstempel im Karten-Header (nah umsetzbar)
**Beschreibung:** Im Card-Header neben „Deine Projekte" ein dezenter Hinweis: „Aktualisiert vor 12 s" oder „Stand: 14:32 Uhr". Bei laufendem Refresh animierter Punkt (Pulse). Bei veralteten Daten (>60 s) Warnfarbe.
**Nutzen:** Der Nutzer sieht auf einen Blick, ob die angezeigten Daten frisch sind oder ob ein Refresh hakt — ohne raten zu müssen.
**Aufwand:** S (Frontend: Zeitstempel beim Render speichern + `setInterval` für Relativ-Anzeige)
**Leitfrage:** 1

### 2.5 Gezielte Cache-Invalidierung bei Ereignissen (nah umsetzbar)
**Beschreibung:** Statt blindem 30-s-TTL: `_inbox_cache_time = 0` setzen, sobald (a) ein `files[]`-Job endet (Erfolg oder Abbruch), (b) ein Projekt quarantänisiert wird, (c) StreamFab-Import abgeschlossen ist, (d) „Bereinigen" ausgeführt wurde. Der nächste `loadStatus()`-Zyklus (alle 6 s) zieht dann automatisch frische Daten.
**Nutzen:** Die UI hinkt nicht mehr hinterher, wenn sich im Hintergrund etwas geändert hat. Kein Warten auf TTL-Ablauf.
**Aufwand:** S (4–5 `invalidate_inbox_cache()`-Aufrufe an bestehenden Hook-Punkten)
**Leitfrage:** 1

### 2.6 Job-Status direkt am Inbox-Projekt (nah umsetzbar)
**Beschreibung:** Wenn ein Projekt aus der Inbox gerade in der Warteschlange verarbeitet wird (`activeProjectsProcessing.has(proj)`), die Inbox-Zeile nicht nur ausgrauen, sondern einen Mini-Status zeigen: „In Verarbeitung — Queue-Position 3 von 5" oder „Pausiert". Klick → scrollt zur Warteschlange oder klappt eine Kompakt-Ansicht auf.
**Nutzen:** Der Nutzer sieht den Lebenszyklus „Inbox → Queue → Fertig" an einem Ort, ohne zwischen Karte und Queue-Panel hin- und herspringen zu müssen.
**Aufwand:** S–M (Queue-Position aus `/api/queue` mappen + UI-Badge)
**Leitfrage:** 1 + 3

### 2.7 „Was wird ignoriert?" — Transparenz-Badge pro Projekt (nah umsetzbar)
**Beschreibung:** Pro Inbox-Projekt einen ausklappbaren Info-Bereich („3 Dateien ignoriert"): Sample-Videos (#90), Begleitdateien (.txt, .jpg, .nfo), leere Unterordner (#68), Dateien mit unbekannten Endungen. Klick zeigt die Dateinamen.
**Nutzen:** Der Nutzer versteht, warum aus einem 5-Dateien-Ordner nur 2 Folgen werden. Verhindert „wo ist meine Datei?"-Rückfragen.
**Aufwand:** M (Backend: ignorierte Dateien pro Projekt mitliefern; Frontend: ausklappbare Liste)
**Leitfrage:** 3

### 2.8 „Warum nicht gruppierbar?" — Erklärung bei Einzelprojekten (nah umsetzbar)
**Beschreibung:** Wenn ein Projekt nicht in eine Serien-Gruppe einsortiert wurde, obwohl es ähnlich aussieht (z. B. „Staffel 02" vs. „Season 2" — #84 `clean_show_name`-Problem), einen dezenten Hinweis zeigen: „Nicht gruppiert mit ‚XYZ', weil unterschiedliche Schlüssel. [Trotzdem zusammenführen?]".
**Nutzen:** Macht die Gruppierungslogik nachvollziehbar und bietet einen direkten Ausweg an, ohne dass der Nutzer die KeyError selbst debuggen muss.
**Aufwand:** M (Backend: Gruppierungs-Entscheidung mitliefern; Frontend: Hinweis + optionale Override-Aktion)
**Leitfrage:** 3 (berührt #84)

### 2.9 Filter/Suchleiste in der Inbox-Karte (nah umsetzbar)
**Beschreibung:** Über der Sort-Bar ein schmales Suchfeld: filtert Projekte live nach Name, Typ-Badge, Codec, Profil-Treffer. Kombiniert mit Chip-Filtern: „Alle | Serien | Filme | Dokus | Mit Profil | Ohne Profil | Codec ineffizient".
**Nutzen:** Bei 30+ Projekten findet man sofort, was man sucht — besonders nützlich nach einem Bulk-Download, wenn man nur die neuen Dokus verarbeiten will.
**Aufwand:** S–M (reines Frontend-Filtering auf `currentSmartInboxRawSuggestions`)
**Leitfrage:** 3 (berührt #70)

### 2.10 „Inbox-Null" — Celebratory Empty State (Vision)
**Beschreibung:** Wenn die Inbox leer ist (alle Projekte verarbeitet), statt der aktuellen „Keine verarbeitbaren Projekte"-Nachricht eine freundliche Animation: „Inbox leer ✓ — alles verarbeitet. Letzte Aktualisierung vor 2 Min." Optional: Konfetti-Animation beim Erreichen des Zustands (einmalig pro Session).
**Nutzen:** Verwandelt einen toten Zustand in ein Erfolgserlebnis. Motiviert, die Inbox sauber zu halten.
**Aufwand:** S (CSS-Animation + Bedingung)
**Leitfrage:** 3

### 2.11 Inbox-Timeline / -Tagebuch (Vision)
**Beschreibung:** Eine kompakte Timeline unter der Inbox: „Heute: 3 neue Projekte hinzugekommen. Gestern: 5 verarbeitet. Diese Woche: 12 Imports, 8 verarbeitet." Zeigt die Dynamik der Inbox über Zeit.
**Nutzen:** Der Nutzer sieht Muster (z. B. „montags kommt immer viel rein") und kann besser planen, wann er Bulk-Verarbeitungen anstößt.
**Aufwand:** L (Backend: Inbox-Ereignisse loggen + aggregieren; Frontend: Timeline-Komponente)
**Leitfrage:** 3

### 2.12 Drag-and-Drop: Projekte in die Queue ziehen (Vision)
**Beschreibung:** Statt Checkboxen + Sammel-Button: Inbox-Projekte per Drag-and-Drop auf das Queue-Panel ziehen. Mehrere Projekte mit Cmd-Klick markieren und gemeinsam ziehen. Drop-Zone zeigt visuelles Feedback („2 Projekte zur Queue hinzufügen?").
**Nutzen:** Fühlt sich direkter an als Button-Klicks; nutzt eine etablierte Desktop-Interaktion.
**Aufwand:** L (HTML5 Drag-and-Drop API + Touch-Fallback für Mobile)
**Risiko:** Touch-Geräte brauchen Fallback; nicht jeder Nutzer erwartet DnD in einer Web-UI.
**Leitfrage:** 3

### 2.13 „Trockenlauf" vor der Verarbeitung (Vision)
**Beschreibung:** Vor dem Klick auf „Verarbeiten" einen Dry-Run-Modus anbieten: Zeigt für jedes ausgewählte Projekt, was passieren würde (Zielordner, Dateinamen, Schema, erwartete Größe). Kein echter Job-Start, nur Vorschau.
**Nutzen:** Verhindert „Oh nein, das wollte ich so nicht"-Momente bei Bulk-Verarbeitungen. Gibt Sicherheit vor dem Commit.
**Aufwand:** L (Backend: Dry-Run-Logik, die alle Schritte außer dem eigentlichen Schreiben ausführt; Frontend: Preview-Modal)
**Leitfrage:** 3

### 2.14 Duplicate-Detektor in der Inbox (Vision)
**Beschreibung:** Vor dem Verarbeiten prüfen, ob ähnliche/identische Dateien bereits in der Outbox oder in anderen Inbox-Projekten liegen (Hash-basiert oder Name+Größe). Warn-Badge: „Ähnliche Datei bereits in Outbox/Filme/Action".
**Nutzen:** Verhindert versehentliches Doppel-Importieren von Downloads, die man schon hat.
**Aufwand:** XL (Hash-Berechnung über große Dateien; Performance auf NAS mit SMB kritisch)
**Risiko:** Kann bei großen Inboxen sehr langsam werden; braucht Caching-Strategie.
**Leitfrage:** 3

### 2.15 Smart Defaults aus Historie lernen (Vision)
**Beschreibung:** Wenn der Nutzer bei „Serie X" immer „Staffel 3" wählt und das Profil „Destination NAS-3" nutzt, diese Defaults beim nächsten Mal vorausfüllen. Lernt aus den letzten 5–10 Verarbeitungen desselben Serientitels.
**Nutzen:** Spart Klicks bei wiederkehrenden Serien/Dokus; das System fühlt sich „intelligent" an.
**Aufwand:** XL (Backend: Verarbeitungs-Historie analysieren + Default-Engine; Frontend: Pre-Fill-Logik)
**Risiko:** Falsche Defaults können mehr Schaden anrichten als nützen → immer explizit sichtbar machen, nie stillschweigend anwenden.
**Leitfrage:** 3

### 2.16 „Fokus-Modus" — nur die neuesten 3 Projekte (Vision)
**Beschung:** Ein Toggle „Nur Neue" zeigt nur Projekte der letzten 24–48 h an. Alles Ältere wird ausgeblendet (nicht gelöscht). Hilft, sich auf das Aktuelle zu konzentrieren, wenn die Inbox voll ist.
**Nutzen:** Reduziert visuelle Last; der Nutzer sieht sofort, was seit dem letzten Check dazugekommen ist.
**Aufwand:** S (Frontend-Filter auf `modified_at`)
**Leitfrage:** 3

### 2.17 Inbox-Gesundheitsanzeige (Vision)
**Beschreibung:** Ein Mini-Dashboard im Card-Header: „15 Projekte · 4 mit veralteten Metadaten · 2 mit Sample-Resten · 1 mit leeren Unterordnern". Klick auf jeden Zähler filtert die Liste.
**Nutzen:** Macht „Unordnung" sichtbar, bevor sie zum Problem wird. Hilft, Roadmap-Themen wie #81, #68 proaktiv anzugehen.
**Aufwand:** M (Backend: Health-Checks pro Projekt; Frontend: Badge-Zähler + Filter)
**Leitfrage:** 3

### 2.18 Kontextmenü statt Button-Leiste (Vision)
**Beschreibung:** Statt 4–5 Mini-Buttons pro Projekt (Quarantäne, Verarbeiten, Details, …) ein Rechtsklick-Kontextmenü (oder 3-Punkte-Menü auf Mobile). Hält die Zeile schlank und skaliert besser bei neuen Aktionen.
**Nutzen:** Reduziert visuelle Unruhe; neue Aktionen können hinzugefügt werden, ohne die Zeile zu verbreitern.
**Aufwand:** M (Custom Context-Menu-Komponente + Touch-Fallback)
**Leitfrage:** 3

## 3. Blinde Flecken / quer gedachte Einfälle

### 3.1 „Inbox-Puls" — subtile Lebendigkeit
Die Inbox könnte einen dezenten visuellen Puls haben, wenn das System aktiv arbeitet: Ein schmaler Balken unter dem Card-Header, der sanft animiert ist, während im Hintergrund Jobs laufen oder der Cache refreshed. Wenn alles ruhig ist, verschwindet der Puls. Das gibt dem Nutzer ein **gefühltes** Verständnis des Systemzustands, ohne Zahlen lesen zu müssen. (Vision — CSS-Animation, aber UX-Design nötig)

### 3.2 „Inbox als Posteingang" — E-Mail-Metapher konsequent denken
Wenn die Inbox wie ein E-Mail-Posteingang funktioniert, warum gibt es dann kein „Als gelesen markieren" (Projekt wurde angeschaut, aber noch nicht verarbeitet), „Archivieren" (in einen Unterordner verschieben, ohne zu verarbeiten), oder „Spam" (als Sample/irrelevant markieren)? Diese Metapher ist so etabliert, dass Nutzer sie intuitiv verstehen — und sie löst das Problem „ich will das jetzt nicht verarbeiten, aber auch nicht löschen". (Vision — braucht neues Status-Konzept jenseits von „verarbeitet/nicht verarbeitet")

### 3.3 „Inbox-Rückkanal" — warum wurde was abgelehnt?
Wenn ein Projekt nach der Verarbeitung nicht in der Outbox auftaucht (Fehler, übersprungen, weil schon vorhanden), sollte die Inbox das zeigen: „Dieses Projekt wurde am 28.11. verarbeitet, aber nicht in die Outbox übernommen. Grund: Datei existiert bereits in /Filme/Action. [Details]". Derzeit verschwinden Projekte einfach — der Nutzer weiß nicht, ob sie erfolgreich waren oder still scheiterten. (nah umsetzbar — Backend: Job-Ergebnis mit Inbox-Projekt verknüpfen; Frontend: Hinweis-Zeile)

### 3.4 „Zeitkapsel" — Projekte nach Alter gewichten
Ältere Projekte (>7 Tage in der Inbox) bekommen einen dezenten Hinweis: „Liegt seit 12 Tagen hier". Nach 30 Tagen: Warnfarbe. Das schafft sanften Druck, die Inbox sauber zu halten, ohne mit harten Regeln zu arbeiten. (nah umsetzbar — Frontend: `modified_at` gegen heutiges Datum rechnen + Farb-Schwelle)

### 3.5 „Inbox-Patterns" — wiederkehrende Downloads erkennen
Wenn jede Woche dieselbe Serie in der Inbox auftaucht, könnte das System lernen: „Das ist deine wöchentliche Serie. Nächstes Video wird voraussichtlich am Freitag erwartet." Zeigt eine Prognose, wann mit Nachschub zu rechnen ist. (Vision — braucht Historie + einfache Zeitreihen-Analyse)

## 4. Was ich dem Produktteam mit auf den Weg gebe (Top-3-Potenziale)

### 🥇 Potenzial 1: Ehrliche Transparenz durch zweistufiges Laden + Zeitstempel + Fehlerzustand
**Kombiniert Ideen 2.1, 2.3, 2.4, 2.5.** Die Inbox soll vom ersten Millisekunde an zeigen: (a) was sie sieht (Skeleton mit Struktur-Daten), (b) was sie gerade prüft (Codec-Scan im Hintergrund), (c) wann sie zuletzt aktualisiert wurde (relativer Zeitstempel), und (d) was schiefging (sichtbarer Fehler mit Retry). Das ist **nah umsetzbar** (M), löst das größte Vertrauensproblem und macht die Inbox „ehrlich". Keine neue Abhängigkeit nötig — reine Frontend/Backend-Orchestrierung.

### 🥈 Potenzial 2: Job-Status + Ignorierte-Dateien direkt am Projekt
**Kombiniert Ideen 2.6, 2.7.** Jedes Inbox-Projekt zeigt nicht nur „5 Folgen, 12 GB", sondern auch „2 werden gerade verarbeitet (Queue-Platz 2)" und „2 Dateien ignoriert (1 Sample, 1 .nfo)". Das beantwortet die zwei häufigsten Fragen **vor** dem Klick: „Was passiert gerade damit?" und „Warum sind es nur 5 Folgen, ich habe doch 7 Dateien reingelegt?". **Nah umsetzbar** (M), berührt bestehende Roadmap-Themen (#95, #90) und macht die Inbox zur **einzigen Wahrheitsquelle** für den Projektstatus.

### 🥉 Potenzial 3: Filter/Suchleiste + Fokus-Modus
**Kombiniert Ideen 2.9, 2.16.** Bei 15–30 Projekten in der Inbox braucht der Nutzer schnelle Orientierung: Eine Suchleiste + Chip-Filter („nur Serien", „nur mit Profil", „nur neue der letzten 24 h") verwandeln die Inbox von einer „Liste, die man durchscrollt" in ein „Dashboard, das man bedient". **Nah umsetzbar** (S–M), rein clientseitig auf `currentSmartInboxRawSuggestions`, und skaliert mit wachsender Inbox-Größe mit. Berührt #70 (Typ-Filter) und liefert eine Basis für spätere Smart-Filter (#82 ignorierte Gruppen, #84 Gruppierungs-Kollisionen).

---

**Zusatz-Empfehlung an das Kreativteam:** Die drei Potenziale sind **orthogonal** — sie können unabhängig voneinander umgesetzt werden, verstärken sich aber gegenseitig. Potenzial 1 (Transparenz) ist die Basis; Potenzial 2 (Kontext am Projekt) baut darauf auf; Potenzial 3 (Filter) wird erst richtig wertvoll, wenn die Inbox groß genug ist (ab ~10 Projekte). Reihenfolge: 1 → 2 → 3.