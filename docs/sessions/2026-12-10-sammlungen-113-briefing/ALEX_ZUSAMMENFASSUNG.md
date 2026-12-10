# Zusammenfassung für Alex: ROADMAP #113 — Sammlungen Stufe 2 (Emby-Anbindung, Import, Nachreich-Liste & Cover)

*Das hier ist die Klartext-Kurzfassung für deine Plan-Freigabe. Das ausführliche technische Briefing liegt separat unter `docs/sessions/2026-12-10-sammlungen-113-briefing/briefing.md`; die ungekürzten Einzelgutachten des Teams liegen im selben Ordner (`produktberater.md`, `advocatus.md`, `grafiker.md`, `scout.md`).*

## Was wird gemacht?

Wir setzen Stufe 2 in zwei Etappen um (`E1` = komplette Server-Logik & Sicherheitsprüfung, `E2` = Bedienoberfläche in allen 5 Farbthemen):
1. **Sichere Emby-Verbindung & Pfad-Erkennung:** In den Einstellungen (sobald „Emby“ gewählt ist) trägst du Adresse und Schlüssel ein; ein Knopf **„Verbindung testen“** zeigt Servername, Emby-Version und die echten Ordnerpfade, die Emby intern sieht — abweichende NAS-Pfade kannst du mit einem Klick als Pfad-Übersetzung übernehmen.
2. **Sofort-Sammlungen, Nachreich-Liste & eigene Bilder:** Sammlungen erscheinen in Emby sofort ab dem 1. Titel (auch Serien und gemischte Sammlungen) inklusive Beschreibung, Hochformat-Cover (`2:3`) und Hintergrundbild (`16:9`); ist Emby beim Transfer noch beim Einscannen oder kurz nicht erreichbar, merkt eine eigene Nachreich-Liste die Zuweisung verlustfrei vor (mit ehrlichen Status-Abzeichen und Knopf **„Jetzt mit Emby abgleichen“**).
3. **Kontrollierter Bestands-Import & sicheres Löschen:** Über **„Aus Emby importieren…“** siehst du deine vorhandenen Emby-Sammlungen zuerst als schreibfreie Vorschau (inkl. Konfliktauswahl und optionaler Cover-Mitnahme); beim Löschen einer Sammlung bleibt das Häkchen *„Auch in Emby löschen (Medien bleiben erhalten)“* standardmäßig aus, und vor jedem Emby-Löschbefehl prüft das System hart, dass wirklich nur ein Sammlungs-Container betroffen ist.

## Warum?

Stufe 1 speichert Sammlungen zuverlässig in deinen lokalen Profilen und NFO-Dateien, aber Emby blendet neue 1-Titel-Sammlungen, Serien-Sammlungen, Beschreibungen und eigene Sammlungs-Cover über NFO-Dateien allein aus. Stufe 2 schließt genau diese Lücke und holt deinen vorhandenen Emby-Bestand (*Checker Tobi*, *Es war einmal...*, *Weihnachten* usw.) ohne Handarbeit ins Medienwerkzeug.

## Risiken in Klartext

- **Schreibzugriff auf deinen Emby-Server (Außenwirkung im Heimnetz):** Das Werkzeug legt Sammlungen in Emby an, aktualisiert Bilder/Beschreibungen und kann Sammlungen auf deinen ausdrücklichen Wunsch entfernen (deine Film- und Seriendateien selbst werden nie gelöscht). *Hinweis auf Stichprobenrecht:* Die ungekürzten Sicherheits- und Produktgutachten liegen unter `docs/sessions/2026-12-10-sammlungen-113-briefing/`.
- **Schutz des Emby-Schlüssels & Heimnetz-Grenze:** Unser Risikoprüfer (`advocatus`) hat sechs heikle Stellen aufgedeckt (u. a. Schutz davor, dass der maskierte Schlüssel `****…` beim Speichern den echten Schlüssel überschreibt, feste IP-Bindung gegen Namens-Umleitungen und Schutz vor doppeltem Anlegen bei Zeitüberschreitung) — alle sechs Punkte sind als automatische Pflichttests in Etappe 1 verankert.
- **Bewusste Einbahnstraße im Alltag:** Das Abzeichen „Synchronisiert“ bedeutet, dass dein Stand aus dem Medienwerkzeug bei Emby angekommen ist; änderst du später direkt in Emby ein Cover oder einen Namen, überschreibt Emby dein lokales Profil nicht ungefragt im Hintergrund.

## Offene Fragen an dich

1. 🛑 **F1 (`sicherheits-frage`) — App-Passwort für Emby-Funktionen erzwingen oder wie restliche App behandeln?**
   *(Hintergrund: Ohne gesetztes App-Passwort ist das Medienwerkzeug in deinem Heimnetz/Tailscale direkt bedienbar — fremde Webseiten im Browser blockieren wir ohnehin automatisch.)*
   - **Empfehlung:** **Option F1-A** (gleiches Verhalten wie die restliche App + automatischer Browser-Herkunftsschutz + Hinweis in den Einstellungen; falls du ein App-Passwort gesetzt hast, greift es automatisch auch hier) — *Alternativ Option F1-B: Emby-Funktionen komplett sperren, solange kein App-Passwort gesetzt ist.*
   - **Kurzbegründung:** In der übrigen App (auch beim NAS-Transfer und Aufräumen) entscheidest du selbst, ob dir dein Heimnetz-/Tailscale-Schutz reicht oder ob du ein App-Passwort setzt; ein Sonderzwang nur für Emby würde im Alltag überraschend blockieren.
   - **Trade-off / Risiko:** Bei F1-A kann jedes Gerät, das bereits Zugriff auf dein Heimnetz/Tailscale und das Medienwerkzeug hat, auch den Emby-Abgleich auslösen; bei F1-B musst du zwingend ein App-Passwort aktivieren.
   - **Deine Entscheidung:** Wählst du **F1-A** (wie restliche App + Browser-Herkunftsschutz) oder **F1-B** (strikte App-Passwort-Pflicht für Emby)?

2. ⚠️ **F2 — Ungenutzten Link-Local-Adressbereich (`169.254.x.x`) aus der Heimnetz-Freigabeliste streichen?**
   - **Empfehlung:** **Ja, streichen** (nur echte Heimnetz-Adressen `192.168.x`, `10.x`, `172.16–31.x`, `127.x`, `::1`, `fc00::`/`fe80::` und Tailscale `100.64–127.x` erlauben).
   - **Kurzbegründung:** Auf deinem Synology-NAS und über Tailscale wird `169.254.x.x` für Emby nie genutzt; Weglassen verkleinert die Angriffsfläche ohne jeden Funktionsverlust.
   - **Trade-off / Risiko:** Keiner im normalen Heimnetz-/Tailscale-Betrieb (jederzeit per Konfiguration ergänzbar).
   - **Deine Entscheidung:** `169.254.x.x` streichen (**Ja / Nein**)?

3. ⚠️ **F3 — Verschlüsselte Verbindung (`https://`) mit selbstsigniertem Heimnetz-Zertifikat:**
   - **Empfehlung:** Standard ist `http://` im Heimnetz/Tailscale bzw. streng geprüftes `https://`, ergänzt um ein optionales Häkchen *„Selbstsigniertes Zertifikat im Heimnetz akzeptieren“* (standardmäßig aus, wirkt nur für geprüfte private/Tailscale-Adressen).
   - **Kurzbegründung:** Emby läuft im Heimnetz meist per `http://...:8096` oder mit einem selbst ausgestellten Zertifikat auf Port `8920`; mit dem optionalen Häkchen bleibt beides nutzbar, ohne die Prüfung pauschal abzuschalten.
   - **Trade-off / Risiko:** Wenn du das Häkchen aktivierst, wird im eigenen Heimnetz nicht geprüft, ob das Zertifikat von einer offiziellen Stelle stammt.
   - **Deine Entscheidung:** So umsetzen (**Ja / Nein**)?

4. ⚠️ **F4 — Emby-Port frei wählbar lassen (mit Tempobremse 5 Tests/Minute) statt fester Port-Sperre (`8096`/`8920`)?**
   - **Empfehlung:** **Ja, Port frei wählbar lassen** + Begrenzung auf maximal 5 Test-/Import-/Sync-Aufrufe pro Minute.
   - **Kurzbegründung:** Falls dein Emby auf dem NAS hinter einem eigenen Port läuft, funktioniert er sofort ohne Codeänderung, während die Tempobremse schnelles Durchprobieren fremder Ports verhindert.
   - **Trade-off / Risiko:** Andere Ports auf derselben privaten Heimnetz-IP sind theoretisch bis zu 5× pro Minute anfragbar (statt hart auf 8096/8920 begrenzt).
   - **Deine Entscheidung:** Freie Portwahl mit Tempobremse (**Ja / Nein**)?

## Deine Entscheidung

- [x] Freigabe — weiter zur Ausführung (Etappe 1 + Etappe 2 über Gate A2; `F1-A` + `F2–F4` wie empfohlen — Alex, 2026-12-10: `„papasst, go für die umsetzung“`)
- [ ] Rückfragen / Anpassungswünsche (siehe oben)
