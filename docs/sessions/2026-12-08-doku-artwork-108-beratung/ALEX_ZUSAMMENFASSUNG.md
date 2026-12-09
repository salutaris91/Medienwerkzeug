# Zusammenfassung für Alex: Doku-Artwork Stufe 1 — Offizielle Sender-Bilder, Datei-Cover, `2:3`-Poster-Auswahl & Video-Szenen (`ROADMAP #108`)

*Das hier ist deine kompakte Klartext-Fassung zur Plan-Freigabe (Freigabepunkt 2). Der vollständige technische Plan mit allen Sicherheits- und Testregeln liegt separat unter `docs/sessions/2026-12-08-doku-artwork-108-beratung/briefing.md`.*

## Was wird gemacht?
In Schritt 3 („Artwork“) des Assistenten lädt das Medienwerkzeug für Dokus und Mediathek-Sendungen künftig automatisch **offizielle Senderbilder** (inklusive echter `2:3`-Hochkant-Poster bei `ARTE`/`ARD`), bereits **in der Videodatei eingebettete Vorschaubilder** sowie **4 schnelle, Schwarzbild-gefilterte Szenen aus dem Video**. Für das `2:3`-Regal-Poster stehen eine optisch veredelte, unverzerrte **Poster-Karte** (vorausgewählt, schneidet nie Köpfe oder Titel ab) und ein **randloser `2:3`-Vollbild-Ausschnitt** direkt nebeneinander zur 1-Klick-Auswahl; bei den `16:9`-Hintergrundbildern werden automatisch **2 Bilder** (Senderbild + erste textfreie Video-Szene) vorausgewählt und lassen sich über **„↻ Andere Szenen“** mit einem Klick neu würfeln — während KI-Bilder und `clearlogo.png` direkt als nächster Punkt **`ROADMAP #110`** vorgemerkt werden.

## Warum?
Bei Dokus ohne TMDb-Eintrag blieb Schritt 3 bisher entweder leer oder wählte versehentlich das Plakat eines fremden Spielfilms mit ähnlichem Namen vor. Mit `#108` hat jede Doku (egal ob frisch aus `ARTE`/`ARD`/`ZDF`/`3sat` oder Jahre alt von der Festplatte) mit **0 bis 1 Klick** ein sauberes `2:3`-Poster und `1–2+` passende `16:9`-Hintergründe für Emby, Jellyfin oder Plex — ganz ohne neue Zusatz-Software im Container.

## Risiken in Klartext
- **Unbekannte Bild-Server einzelner Regionalsender oder bereits gelöschte Sendungen:** Aus Sicherheitsgründen lädt der Server Bilder nur von geprüften offiziellen Sender-Domains herunter. Liegt ein Bild auf einem unbekannten Dritt-Server oder ist die Sendung online schon depubliziert, passiert kein Fehler — das Werkzeug nutzt dann automatisch ein in der Datei eingebettetes Cover bzw. die 4 lokalen Video-Szenen.
- **Lokal gebaute Poster tragen in `#108` keinen künstlich aufgedruckten Titel:** Wo der Sender kein eigenes Hochkant-Cover mitliefert (z. B. `ZDF`/`3sat`), zeigt die Poster-Karte das echte `16:9`-Motiv ohne zusätzlichen Text-Aufdruck (verhindert doppelte Schriftzüge; echte KI-Cover und `clearlogo.png` folgen direkt danach in `#110`).
- **Kurzlebiger Vorschau-Zwischenspeicher (24 Stunden):** Die erzeugten Vorschaubilder liegen bis zu 24 Stunden (max. 200 Bilder / 150 MB) im temporären Server-Speicher, damit auch eine mehrstündige 8er-Doku-Reihe mit H.265-Umwandlung zuverlässig bis zum letzten Film durchläuft. Startet man den Container genau zwischen Auswahl und Verarbeitung neu, lädt man Schritt 3 einfach kurz neu.

## Offene Fragen an dich
Keine inhaltlichen Fragen mehr offen — deine Entscheidungen aus der Beratungsrunde (veredeltes Dual-Grid ohne Text-Aufdruck, automatische Vorauswahl von 2 Hintergrundbildern wenn Senderbild + Video-Szene vorliegen, schlichter Knopf *„↻ Andere Szenen“* ohne `MM:SS`-Feld sowie Vormerken von `#110`) sind komplett eingearbeitet.

## Deine Entscheidung (FP2 + Klasse-B-Go für die Umsetzung über Gate A2)
*Empfohlenes Worker-Profil: **`standard`**, weil beide Etappen mehrere Produktivdateien mit sicherheitskritischem Netzwerk-/Subprozess-Code bzw. zustandsbehafteter Schritt-3-Oberfläche verbinden (zu umfangreich für `light`, aber dank klarem 2-Etappen-Schnitt ohne `heavy`-Aufwand).*
- [ ] **Freigabe** — Plan abnehmen, Huckepack-Eintrag `#93` als ersten Commit in `VERLAUF.md` übernehmen und die Umsetzung in zwei überschaubaren Etappen (`E1` Backend, `E2` Oberfläche & Roadmap) über **Gate A2 (Worker-Profil `standard`)** starten
- [ ] **Änderungswunsch / Rückfrage** — Plan vor dem Start noch anpassen
