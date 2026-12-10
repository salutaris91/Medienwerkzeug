# Zusammenfassung für Alex: Sammlungen & Sammlungs-Profile Stufe 1 — Lokale Profile, `.nfo`-Sicherung & Live-Fuzzy-Suche (`ROADMAP #112`)

*Das hier ist deine kompakte Klartext-Fassung zur Plan-Freigabe (Freigabepunkt 2). Der vollständige technische Plan mit allen Sicherheits-, Datenmodell- und Testregeln liegt separat unter `docs/sessions/2026-12-10-sammlungen-112-beratung/briefing.md`.*

## Was wird gemacht?
Du kannst Sammlungen künftig genau wie wiederverwendbare Profile dauerhaft im Medienwerkzeug (`data/collections/`) speichern, zentral verwalten (anlegen, umbenennen, Beschreibung pflegen, inklusive NFO-Dateiliste sauber löschen) und in **allen vier Einstiegen** — **Film-Assistent, Doku-Assistent, Serien-Ansicht und NFO-Agent (Film & Serie)** — über ein einheitliches **Chip-Auswahlfeld mit schneller Live-Fuzzy-Suche** (auch mehrere Sammlungen pro Titel) zuweisen oder sofort neu anlegen. Das Medienwerkzeug schreibt die gewählten Sammlungen dauerhaft in die `.nfo`-Dateien von Filmen, Einzeldokus und Serien (`tvshow.nfo` — auch beim Nachlegen weiterer Staffeln auf dem NAS), bietet bei TMDb-Spielfilmen vorhandene Filmreihen unaufdringlich per **1-Klick-Vorschlag („Übernehmen“)** an, nimmt gewählte Sammlungen in **Filmreihen („Film 1 von N“)** automatisch zu den Folgefilmen mit und legt die drei besprochenen Folgepunkte sauber auf die Roadmap (`#113` Emby-Direktanbindung & Sammlungs-Cover, `#114` automatischer Dateinamen-Sammlungsvorschlag, `#115` Sicherheits-Nachzug für alte Serien-Profile).

## Warum?
Damit du zusammengehörige Filme, Dokus und Serien direkt beim Verarbeiten (oder nachträglich im NFO-Agenten) mit wenigen Tastenanschlägen wie deine Profile in Sammlungen bündeln kannst — dauerhaft direkt bei deinen Mediendateien auf dem NAS gesichert, vor ungewolltem TMDb-Sammlungs-Müll geschützt und im Datenmodell bereits so vorbereitet, dass die Emby-Serveranbindung samt Cover-Upload (`#113`) und KI-Artwork (`#110`) später ohne Umbau andocken.

## Risiken in Klartext
- **Sichtbarkeit in Emby in Stufe 1 noch an Embys NFO-Regeln gebunden:** Weil Stufe 1 bewusst rein lokal ohne Emby-Netzwerkzugriff arbeitet, zeigt Emby neue Sammlungen aus `.nfo`-Dateien automatisch erst ab 2 Filmen an — 1-Titel-Sammlungen, reine Serien-BoxSets, Sammlungs-Beschreibungen und eigene Sammlungs-Cover überträgt erst Stufe 2 (`ROADMAP #113`) direkt an Emby (im Verwaltungsdialog wird das ehrlich als `Lokal · NFO` gekennzeichnet).
- **Umbenennen oder Löschen einer Sammlung bei gerade getrenntem NAS:** Beim Umbenennen oder Löschen einer Sammlung aktualisiert das Werkzeug automatisch die zugehörigen `.nfo`-Dateien. Liegt ein älterer Ordner gerade auf einem nicht eingehängten Laufwerk, bricht der Vorgang nicht ab, sondern meldet dir transparent, welche `.nfo`-Datei auf dem NAS nicht mitgeändert werden konnte.
- **Keine neuen Abhängigkeiten oder Außenverbindungen:** Stufe 1 installiert keinerlei neue Pakete und öffnet keine neuen Netzwerkverbindungen; Rohgutachten des Kreativteams und die unabhängigen Plan-Reviews liegen unter `docs/sessions/2026-12-10-sammlungen-112-beratung/` bereit.

## Offene Fragen & Plan-Festlegungen für deine Abnahme
Deine Vorgabe aus FP1 (Live-Fuzzy-Suche jetzt in `#112`, Dateinamen-Auto-Vorschlag als `#114` und Emby-/Artwork-Stufe als `#113` auf die Roadmap) ist komplett umgesetzt. Mit deiner Freigabe unten nimmst du zugleich diese zwei empfohlenen Detail-Festlegungen aus der Team-Debatte ab (falls du eine davon anders willst, sag kurz Bescheid):
- **Stabile interne Datei-IDs fürs Umbenennen:** Sammlungen nutzen intern eine feste ID als Dateischlüssel (Suche und Oberfläche zeigen natürlich immer deinen echten Sammlungsnamen), damit Umbenennen jederzeit ohne Dateipfad-Bruch klappt.
- **Cover- & Hintergrund-Upload gebündelt in Stufe 2 (`#113`):** In Stufe 1 werden die Bild-Felder im Profil bereits vorreserviert, der eigentliche Upload-Dialog folgt aber erst zusammen mit der Emby-Übertragung in `#113` (statt Bilder hochzuladen, die in Emby noch nicht ankommen; vor Start von `#113` klären wir dann noch kurz deine Emby-Einstellungen auf dem NAS).

## Deine Entscheidung (FP2 + Klasse-B-Go für die Umsetzung über Gate A2)
*Empfohlenes Worker-Profil: **`standard`**, weil beide Etappen (`E1` Backend-Speicher & NFO-Patching, `E2` Oberfläche über alle 4 Einstiege & 5 Themes) jeweils mehrere bestehende Produktivdateien mit Zustands- und XML-Mutationslogik berühren (zu breit für `light`, aber klar strukturiert ohne `heavy`-Bedarf).*
- [x] **Freigabe** (`Alex: „ja Freigabe“`, 2026-12-10) — Plan abnehmen und die Umsetzung von `ROADMAP #112` Stufe 1 in zwei Etappen (`E1` Backend, `E2` Oberfläche & Roadmap) über **Gate A2 (Worker-Profil `standard`)** starten
- [ ] **Änderungswunsch / Rückfrage** — Plan vor dem Start noch anpassen
