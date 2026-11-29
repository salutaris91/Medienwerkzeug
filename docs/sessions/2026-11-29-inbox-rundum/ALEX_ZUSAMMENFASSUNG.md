# Zusammenfassung für Alex: Rundum-Verbesserung & Straffziehen der Smart Inbox

*Das hier ist die kompakte Übersicht für deine Plan-Freigabe (Freigabepunkt 2). Das vollständige technische Briefing für den internen Plan-Reviewer und Gate A2 liegt unter `docs/sessions/2026-11-29-inbox-rundum/briefing.md` (Rohoutputs der Beratungsrunde und Prüfprotokolle im selben Ordner).*

## Was wird gemacht?
Wir ziehen die Inbox auf der Startseite in **drei aufeinander aufbauenden Etappen** technisch und optisch glatt:
1. **Etappe 1 (Ehrliches, schnelles Laden):** Die Inbox startet sofort parallel zu den übrigen Startseiten-Daten, zeigt beim ersten Öffnen Platzhalter-Zeilen und liefert in unter einer Sekunde die Ordnerliste (`Medienanalyse läuft…`), während die Prüfung des Videoformats (z. B. ob sich platzsparendes H.265 lohnt) im Hintergrund nachzieht und dauerhaft zwischengespeichert wird. Fehler werden mit einem `Erneut versuchen`-Knopf sichtbar, und nach Aufträgen, Quarantäne, Profil-Änderungen oder Importen aktualisiert sich die Liste sofort (inklusive `Aktualisiert vor …` und `Neu scannen`).
2. **Etappe 2 (Sauberes Aufräumen im Hintergrund):** Bei Serien-Gruppenläufen wandern Episoden-Vorschaubilder (`-thumb.jpg`) zuverlässig mit in den Zielordner statt lose in der Inbox liegenzubleiben (`#81`), Einzeldateien direkt im Hauptordner räumen keine leeren Ordner fremder Projekte mehr weg (`#68`), und fertig verarbeitete Einzelvideo-Ordner (samt übrig gebliebenem Sample-/Begleit-Beifang) wandern automatisch und abgesichert in die Quarantäne.
3. **Etappe 3 (Oberfläche straffziehen & Komfort):** Die linke Seitenleiste verliert ihren alten versteckten Doppel-Code und bekommt einen klaren Sprungpunkt `Inbox-Projekte (Anzahl)` plus die zwei Sammelansichten; Inbox-Zeilen werden ruhiger (dezentes Papierkorb-Icon mit Bestätigungsabfrage, klarer Text `Inbox & Outbox aufräumen…`, sauberer Tooltip ohne `&amp;`), zeigen laufende oder pausierte Warteschlangen-Aufträge direkt als Status-Schild am Projekt (auch für Gruppenläufe) sowie ignorierte Sample-Dateien an und erhalten eine eigene Filterleiste (`Alle`, `Filme`, `Serien`, `Dokus`, `Anime`, `H.265 empfohlen` + Schnellsuche), sortierten Banner-Start (`#87`) und automatisches Wiederanzeigen ignorierter Serien bei neuen Folgen (`#82`).

## Warum?
Damit du beim Öffnen der Startseite nie wieder vor einer stummen leeren Fläche oder bis zu 30 Sekunden veralteten Einträgen sitzt, nach Serien-Verarbeitungen keine leeren Ordner oder losen Vorschaubilder von Hand nachputzen musst und auch bei einer vollen Inbox sofort siehst, was bereitliegt, was ignoriert wird und woran die Warteschlange gerade arbeitet.

## Risiken in Klartext
- **Automatisches Aufräumen von Einzelvideo-Ordnern (Etappe 2):** Wenn ein Ordner zu früh aufgeräumt würde, könnte eine noch benötigte Videodatei in der Quarantäne landen. *Absicherung:* Es wird nie endgültig gelöscht, sondern nur in die Quarantäne verschoben — und auch nur nach vollständig fehlerfrei abgeschlossenem Auftrag, niemals auf dem Inbox-Hauptordner selbst, niemals bei laufenden oder pausierten Parallel-Aufträgen und nur, wenn im Ordner kein weiteres reguläres Video (außer vorab erkannten Samples) liegt.
- **Bestehende Layout- und Auswahl-Funktionen in der Inbox (Etappe 3):** Neue Filter und kompaktere Zeilen könnten die angeheftete Sortier- und Auswahlleiste für Filmreihen/Seriengruppen stören. *Absicherung:* Die Filterleiste sitzt als eigene Zeile oberhalb der bestehenden Leiste, sodass deren Layout unangetastet bleibt, und wird durch die automatisierten Oberflächen-Tests sowie eine echte Browser-Probe in allen 5 Farbthemen geprüft.
- **Keine Lizenz- oder Drittanbieter-Risiken:** Es werden keine neuen externen Bibliotheken oder fremden Design-Dateien eingebunden.

## Offene Fragen an dich
*(Keine — deine Richtungsentscheidungen aus Runde 1 sind vollständig eingearbeitet, und der Ein-Prozess-Betrieb im Docker-Container wurde direkt am `Dockerfile` bestätigt.)*

## Deine Entscheidung
- [x] Freigabe (FP2) — weiter zur Ausführung der Etappen E1 → E2 → E3 über Gate A2 (Alex, 2026-11-29: „ja Freigabe; läuzft npch ein anderer Gate A 2 Lauf, gerne danach#")
- [ ] Anpassungswunsch / Rückfrage
