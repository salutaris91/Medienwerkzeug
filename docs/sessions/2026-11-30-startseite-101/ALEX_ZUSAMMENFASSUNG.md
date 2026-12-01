# Zusammenfassung für Alex: Startseite überarbeiten & ent-KI-fizieren (`ROADMAP #101`)

*Das hier ist deine kompakte Übersicht für Freigabepunkt 2 (Plan-Freigabe). Das vollständige technische Briefing für Gate A2 liegt unter `docs/sessions/2026-11-30-startseite-101/briefing.md` (alle ungekürzten Rohoutputs und das Prüfprotokoll liegen im selben Ordner).*

## Was wird gemacht?

Wir setzen deine festgelegte Startseiten-Gestaltung (**Option A in Variante K2**) in **zwei sauberen Etappen** um:

1. **Etappe 1 (Unterbau reparieren, Fehlalarme & Deko-Effekte abschalten):**
   - Die verschobene Kopfzeile wird repariert und zeigt auch im Docker-Betrieb oben rechts direkt die ehrliche NAS-Verbindungsampel (die doppelten Status-Boxen weiter unten und der nie genutzte Cloud-Backup-Kasten entfallen).
   - Die Farbfehler in den Designs werden behoben (kein dunkler Kopfbalken mehr im hellen `Superfood Light`-Design, kein unlesbarer Weiß-auf-Weiß-Knopf in `Apple Obsidian`, kein pink-violetter Maus-Farbverlauf und kein Leucht-/Hüpf-Effekt mehr auf ruhigen Hauptkacheln).
   - Eine normal gefüllte Outbox wird nicht mehr rot als Fehler markiert (Warnung erst ab der echten 50-GB-Schwelle), beim Berechnen im Hintergrund blitzt kein rotes Warnbanner mehr auf, unnötige doppelte 6-Sekunden-Abrufe entfallen und vier Stellen im Statistik-Verlauf werden gegen fehlerhafte Sonderzeichen in Dateinamen abgesichert.
2. **Etappe 2 (Ruhiger Seitenkopf + neue Kachel „Medienbibliothek“ in Variante K2):**
   - Ganz oben steht schlicht **„Dein Medienwerkzeug“** mit einer ruhigen Unterzeile (ohne Kasten oder Farbverlauf).
   - Darunter stehen mit klarem Abstand genau **zwei kontrastreiche Kacheln**: oben unverändert **„Deine Projekte“**, darunter **„Medienbibliothek“** (mit Titel, Prüf-Ampel, „Zuletzt geprüft vor …“ und dezentem Knopf „Bibliothek pflegen öffnen →“).
   - Im Inneren ist „Medienbibliothek“ ohne Unter-Kästchen über feine Linien in drei Zeilen gegliedert: **Erfasster Bestand** (Filme · Serien · Episoden aus dem vorhandenen Prüf-Zwischenspeicher, ohne neuen Scan beim Öffnen), **NAS-Speicherplatz** als flacher Balken statt großem Kreisring (mit Verbindungshinweis nur dann, wenn das NAS nicht verbunden ist) und unten die standardmäßig zugeklappte Zeile **„Konvertierung & Optimierung“** (zeigt zugeklappt die Gesamtersparnis, aufgeklappt Diagramm und Tabelle).

## Warum?

Damit die Startseite nicht mehr wie eine zusammengewürfelte KI-Werbevorlage mit Platzhalter-Strichen (`–`), Schachtel-in-Schachtel-Rahmen und falschen roten Warnungen wirkt, sondern wie ein ruhiges, handwerklich gebautes Arbeits-Cockpit.

## Risiken in Klartext

- **Bestehende Funktionen in „Deine Projekte“ schützen:** Rund um die Projektliste prüfen viele automatisierte Tests exakte Bezeichnungen. *Absicherung:* „Deine Projekte“ bleibt strukturell unangetastet; jede Etappe bricht sofort ab, falls ein bestehender Inbox-Test rot wird.
- **Umzug des NAS-Verbindungshinweises (Etappe 2):** Wenn beim Umhängen des Hinweises für ein getrenntes NAS ein Knopf-Verweis fehlt, könnte die 6-Sekunden-Aktualisierung der Seite abbrechen. *Absicherung:* Bereits in Etappe 1 werden Sicherheitsprüfungen vor jeden Zugriff gesetzt und automatisiert getestet.
- **Optik über alle 5 Farbdesigns:** Kontraste und Abstände lassen sich nicht allein durch Text-Tests beweisen. *Absicherung:* Nach der Umsetzung folgt eine echte Sichtprüfung im Browser über alle 5 Designs (`Deep Space`, `Superfood Light`, `Apple Obsidian`, `Nordic Slate`, `Amber Warmth`).
- **Keine Drittanbieter- oder Lizenzrisiken:** Es werden null neue externe Pakete, Schriftarten oder fremde Grafiken eingebunden.

## Offene Fragen an dich

1. **Hinweis bei lange zurückliegender Bibliotheksprüfung (`[produktberater]`-Rückfrage):** Soll „Zuletzt geprüft vor …“ bewusst **immer ruhig grau** bleiben *(Empfehlung — keine willkürlichen Tagesgrenzen, kein neuer Farb-Fehlalarm)*, oder möchtest du ab z. B. > 7 / > 30 Tagen eine gelbe/rote Erinnerung?

## Deine Entscheidung (Freigabepunkt 2)

- [x] **Freigabe (FP2)** für den Plan (`briefing.md`, ohne Veraltet-Färbung wie empfohlen) **inkl. Klasse-B-Go zum Start der Gate-A2-Kette** (`E1` → `E2`, `--worker-model standard`; Alex, 2026-12-01: „ja go“)
- [ ] **Anpassungswunsch / Rückfrage**
