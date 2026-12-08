# Zusammenfassung für Alex: Doku-Assistent, Fremdquellen & Medientyp-Umschalter (`ROADMAP #93` + `#47`)

## Was wird gemacht?
Wir ziehen Einzeldokus in **zwei aufeinanderfolgenden Etappen** in deinen geführten 4-Schritte-Assistenten um und machen ihn fit für Quellen abseits von TMDb:
1. **Etappe 1 (Unterbau & Fremdquellen):** Die Mediathek-Suche findet künftig echte **Einzelsendungen** (mit vollem Titel, Beschreibung, Jahr, Sender und Laufzeit statt nur der Sendereihe „Terra X“), eingefügte **Direkt-Links** von ARD/ZDF/ARTE/3sat & Co. behalten ihre Untertitel (`#47`, abgesichert gegen manipulierte Weiterleitungen) und auch **TMDb- sowie OFDb-Links** funktionieren direkt im Suchfeld; außerdem liest das Tool vorhandene Infos aus der Videodatei selbst oder einer beiliegenden *MediathekView*-`.txt`-Datei aus und behebt den bisherigen Absturz beim Schreiben von Mediathek-Metadatendateien.
2. **Etappe 2 (Oberfläche & Umschalter):** Einzeldokus öffnen direkt den **`Doku-Assistent`** (Zielordner Doku vorausgewählt, auch mehrere Dokus oder gemischte Film-/Doku-Stapel nacheinander per Auswahlkästchen); in `Deine Projekte` kannst du jeden Eintrag zwischen **`Film`**, **`Doku`** und **`Serie`** umstellen (und auch oben im geöffneten Assistenten mit einem Klick zwischen `Film` und `Doku` wechseln oder zu `Serie` abspringen); unter dem Suchfeld erklärt ein fester Hinweis sofort, dass dort auch Direkt-Links funktionieren, und Schritt 2 zeigt `Mediathek` sowie `Datei-Info` samt Laufzeit-Abgleich als auswählbare Quellen-Chips an.

*(Den Bilder-Fallback für Schritt 3 — automatische Video-Standbilder & Mediathek-Vorschaubild — schlagen wir als eigene, schlanke **Folge-Kette 2 (`ROADMAP #108`)** direkt im Anschluss vor; TVDB-Movies und Wikipedia/Wikidata nehmen wir wie besprochen als **`ROADMAP #109`** auf.)*

## Warum?
Viele TV-Dokus heißen im Dateinamen nicht „Doku“ und stehen weder bei TMDb noch bei OFDb. Bisher landeten sie entweder fälschlich als Kinofilm ohne schnellen Umschalter, fielen in die alte lange Scroll-Ansicht zurück, schnitten bei Mediathek-Links den eigentlichen Sendungstitel ab oder brachen beim Schreiben der Metadatendatei mit einem Fehler ab.

## Risiken in Klartext
- **Umbau von Sender-Webseiten & entfernte Alt-Sendungen:** Wenn ARD, ZDF oder ARTE ihre Webseiten ändern oder eine ältere Sendung aus der Mediathek gelöscht wird, findet die Online-Auflösung weniger Details — genau dafür fängt die neue lokale `Datei-Info` (eingebettete Video-Tags & `.txt`-Begleitdatei) plus der Rückfall auf den Dateinamen das sauber ab, ohne abzustürzen.
- **Abruf externer Mediathek-Links (Stichproben-Hinweis Außenwirkung):** Das Tool ruft Mediathek-Webseiten nur dann ab, wenn du selbst aktiv einen Link der 18 freigegebenen öffentlich-rechtlichen Sender einfügst (kein automatisches Durchsuchen im Hintergrund), und drosselt Live-Suchanfragen an die gemeinschaftliche *MediathekViewWeb*-Schnittstelle automatisch. *(Alle vier ungekürzten Kreativteam-Berichte liegen unter `docs/sessions/2026-12-08-doku-assistent-93/` bereit.)*
- **Noch keine automatischen Standbilder in Kette 1:** Falls wir den Bilder-Fallback wie empfohlen als Kette 2 abtrennen, wählst du in Kette 1 bei Dokus ohne TMDb-Eintrag vorerst entweder die separate TMDb-Bildsuche, „Kein Bild“ oder ein eigenes Bild per Datei-Upload.

## Offene Fragen an dich

1. **Ketten-Schnitt (Standbilder & Link-Vorschaubild in Schritt 3):**
   - *Empfehlung:* Jetzt **Kette 1 (`Etappe 1 + Etappe 2`)** umsetzen und die Video-Standbilder + Mediathek-Vorschaubilder als eigene, kurze **Kette 2 (`ROADMAP #108`)** direkt danach schneiden.
   - *Kurzbegründung:* So bleibt Kette 1 schlank und schnell testbar, und die Bild-Erzeugung aus Videodateien samt Vorschaubild-Prüfung bremst den eigentlichen Doku-Assistenten nicht aus.
   - *Trade-off:* Direkt nach Kette 1 gibt es für Dokus ohne TMDb-Treffer noch keine automatischen Video-Standbilder in Schritt 3.
   - *Frage (`F1`):* Passt der Schnitt in **Kette 1 jetzt + Bilder-Fallback als Kette 2**, oder sollen die Standbilder sofort als dritte Etappe in diese Kette?

2. **Bedienung des `Film · Doku · Serie`-Umschalters in `Deine Projekte` (`design-frage`):**
   - *Empfehlung:* **Kompaktes Aufklapp-Abzeichen (`Film ▾` → Direktwahl `Film | Doku | Serie` + „Auf Auto zurücksetzen“)** statt reinem Blind-Durchschalten.
   - *Kurzbegründung:* Du erreichst jeden gewünschten Typ gezielt ohne doppeltes Durchklicken (`Film → Doku → Serie`), siehst sofort, wenn du etwas manuell umgestellt hast, und Tastatur-/Vorlese-Bedienung bleiben eindeutig. *(Oben im geöffneten Assistenten sitzt zusätzlich der direkte `Film | Doku`-Schalter.)*
   - *Trade-off:* Ein kleiner Klick ins Aufklapp-Menü statt eines reinen Zyklus-Knopfs.
   - *Frage (`F2`):* Möchtest du in der Projektliste das **Aufklapp-Abzeichen mit Direktwahl** (Empfehlung) oder lieber einen **1-Klick-Durchschalter** (`Film → Doku → Serie → Film`)?

3. **Schutzstufe beim Abruf eingefügter Mediathek-Links (`sicherheits-frage`):**
   - *Empfehlung:* **Solide Standard-Härtung** (nur die 18 Sender-Domains erlaubt, Sperre aller privaten/lokalen Heimnetz- und Tailscale-IP-Adressen vor dem Abruf und bei jeder Weiterleitung, maximal 3 Weiterleitungen, 1,5-MB-Größenlimit, 5-Sekunden-Zeitlimit).
   - *Kurzbegründung:* Schützt dein NAS und Heimnetz zuverlässig gegen manipulierte Weiterleitungen und übergroße Antworten, ohne fehleranfälligen Spezialcode für verschlüsselte Verbindungen selbst bauen zu müssen.
   - *Trade-off:* Gegen einen theoretischen Angreifer, der genau im Millisekunden-Fenster zwischen Namensauflösung und Verbindungsaufbau eine offizielle ARD-/ZDF-Domain kapert (*DNS-Rebinding*), würde nur ein tieferer Eigenbau-Netzwerkadapter schützen.
   - *Frage (`F3`):* Reicht dir für dein NAS-Setup die **solide Standard-Härtung** (Empfehlung), oder möchtest du den tieferen Spezial-Netzwerkadapter?

## Deine Entscheidung
- [ ] Freigabe — weiter zur Ausführung (`Etappe 1` und danach `Etappe 2` jeweils über Gate A2 mit Worker-Profil `standard`; bitte kurz `F1`, `F2`, `F3` bestätigen, z. B. „F1–F3 wie empfohlen, Freigabe“)
- [ ] Rückfragen / Anpassungswünsche
