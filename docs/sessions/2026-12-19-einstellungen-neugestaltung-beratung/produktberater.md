# Rohoutput — produktberater (Kreativteam-Lauf `beratung`, 2026-12-19)

> **Metadaten (keine Rollenaussage):** Session `2026-12-19-einstellungen-neugestaltung-beratung`, Modus `beratung`, Rolle `produktberater`. Folgender Text ist die ungekürzte Original-Antwort des Subagenten (task `ses_d6fedf238ffekQpddjRqX7B3S3`), ohne redaktionelle Änderung durch den Host-Agenten.

---

# Produktberatung — Neugestaltung der Einstellungsseite

## 1. Aufgabenorientierte Informationsarchitektur

**Klare Empfehlung: Nein, der 4-Reiter-Schnitt ist nicht der richtige Weg.**

Der vorgeschlagene 4-Reiter-Ansatz („Ordner & Bibliothek", „Dienste & Konten", „Verarbeitung & Ansicht", „System & Sicherheit") wiederholt den Fehler der alten 6 Technik-Tabs: Er organisiert nach **Technik-Domänen** statt nach **Nutzer-Absicht**. Alex' Schmerzpunkte zeigen zwei grundverschiedene mentale Modelle:

- **Schmerzpunkt 1** („brauche viel Wissen"): Er will nicht zwischen „Docker & Hardware" und „Benachrichtigungen" unterscheiden müssen — er will einfach, dass das System funktioniert.
- **Schmerzpunkt 2** („kann nicht browsen"): Er braucht eine **konkrete Handlung** (Ordner wählen, Ziel angeben), keine Kategorie-Navigation.

**Bewährtes Muster aus dem Dossier (Home Assistant):** Dreistufige Progressive Disclosure statt flacher Reiter:

1. **Einrichtungs-Assistent oben (immer sichtbar, geführter Flow):** Die 3-5 kritischen Erst-Einrichtungen (Arbeitsordner, NAS-Ziel, Medienserver) als Karten mit Status-Chip („✓ konfiguriert" / „⚠ nicht eingerichtet"). Klick auf eine Karte öffnet einen fokussierten Modal-Dialog mit genau diesem einen Thema — ohne Tabs, ohne Ablenkung.
2. **Experten-Einstellungen unten (reduzierte Reiter):** Nur für Dinge, die man **nach** der Ersteinrichtung selten ändert: „Verarbeitung & Export", „Benachrichtigungen", „System & Diagnose". (Das sind 3 Reiter, nicht 4 — „Sicherheit" gehört als eigener Reiter zu „System & Diagnose", weil Passwort/Telemetry selten und kontextuell mit System-Operationen verbunden sind.)
3. **Status/Diagnose gehört NICHT in Einstellungen:** Abhängigkeitsstatus (Tab 5), VAAPI-Encoding-Diagnose (Tab 3), Server-Neustart (Tab 5) sind **System-Status**, keine Einstellungen. Die gehören auf eine separate „System"-Seite oder als Status-Chips im Assistenten.

**Table Stakes (muss rein):**
- Einrichtungs-Assistent mit den 3 kritischen Pfaden (Inbox, Outbox, NAS-Ziel)
- Ordner-Browser, der **vor** dem Speichern funktioniert (Jellyfin/Plex-Muster)
- Klare Trennung: App-Pfad vs. Medienserver-Pfad (Emby sieht andere Pfade als die App)
- Ruhiges Speicher-Feedback (kein `alert()`)

**Ballast (kann raus oder später):**
- Sync-Kategorien mit editierbarem „ID (z.B. 1)"-Feld — das ist ein internes Datenmodell, das Nutzer nicht sehen sollten. Kategorien sollten sprechende Namen haben oder automatisch vergeben werden.
- Mac-SMB-Mount-Felder (`nas_ip`, `nas_share`) auf der pcloud-Karte und im Docker-Betrieb — komplett sinnlos in diesem Kontext.
- `notify_macos` unter Docker anzeigen — wird nie funktionieren, sollte umgebungsabhängig ausgeblendet werden.

**Was keine „Einstellungen" sind:**
- Abhängigkeitsstatus (Tab 5) → System-Status-Dashboard
- VAAPI-Encoding-Diagnose (Tab 3) → System-Status oder „Verarbeitung"-Reiter als aufklappbares `<details>`
- Server-Neustart (Tab 5) → System-Status (eigener Button, keine Einstellung)
- Telemetry (Tab 6) → Kann in „System & Diagnose" bleiben, ist aber eher Info als Einstellung

## 2. Hürdenfreie Ordner-Auswahl

**Bewerte die Idee als exzellent — das ist der Kern-Heilungs-Punkt für Alex' Schmerz.**

Das Dossier beschreibt genau das richtige Muster (Sonarr/Radarr/Immich): Erkannte Container-Ordner als Karten mit Speicherplatz, Schreibrecht, Unterordner-Vorschau. Das löst das Henne-Ei-Problem und die mentale Brücke („Wo sitzt die App, wo sitzen die Filme?") gleichzeitig.

**Konkrete Nutzerflüsse, die in ≤2 Interaktionen lösbar sein müssen:**

1. **Inbox/Outbox wählen (erster Start):**
   - Alex klickt auf „Arbeitsordner wählen" im Assistenten.
   - Es erscheint eine Übersicht: „Im Container eingebundene Ordner" mit Karten wie:
     - `📁 /media · 4,2 TB frei · Beschreibbar · enthält: Filme, Serien, Musik`
     - `📁 /data · 120 GB frei · Beschreibbar · enthält: inbox, outbox`
   - Alex klickt auf `/data`, sieht die Unterordner `inbox/` und `outbox/`, klickt auf `inbox/` → fertig.
   - **Kein Pfad tippen, kein Speichern zwischendurch, kein „Zugriff verweigert".**

2. **NAS-Ziel anlegen (Bibliothek hinzufügen):**
   - Alex klickt auf „NAS-Ziel hinzufügen" im Assistenten.
   - Er sieht die gleiche Karten-Übersicht, wählt `/media/Filme` (oder einen neuen Unterordner).
   - Die App prüft sofort: Schreibrechte, freier Speicher, ob Emby diesen Pfad bereits als Bibliothek kennt.
   - Falls Emby den Pfad nicht kennt: Warnung „Emby kennt diesen Ordner noch nicht — möchtest du ihn als Emby-Bibliothek hinzufügen?" (optionaler Folge-Schritt, kein Blocker).

3. **Emby-Bibliothek zuordnen (Medienserver-Pfad):**
   - Alex hat bereits ein NAS-Ziel `/media/Filme` konfiguriert.
   - Im Emby-Block sieht er: „App-Pfad: `/media/Filme` · Emby-Pfad: `/volume1/kino/media/Filme`" (automatisch erkannt beim Verbindungstest, wie im Faktenpaket erwähnt).
   - Falls die App den Emby-Pfad nicht automatisch erkennen kann: Ein Button „Emby-Pfad manuell zuordnen" öffnet einen Modal, der den App-Pfad zeigt und ein Textfeld für den Emby-Pfad mit Erklärung: „Emby sieht diesen Ordner unter einem anderen Pfad. Gib an, unter welchem Pfad Emby `/media/Filme` findet."

**Wo neue Verwirrung droht:**

- **Nutzer wählt `/` als Ziel:** Die Karten-Übersicht sollte **nur sinnvolle Mountpoints** zeigen (nicht das gesamte Container-Dateisystem). `/`, `/etc`, `/usr` etc. sollten gar nicht erst auftauchen. Nur Pfade, die in `docker-compose.yml` als Volumes definiert sind (aus `/proc/self/mountinfo` lesbar, laut Dossier mit Python-Standardbibliothek möglich).
- **Nutzer wählt App-eigenen Datenordner:** Die App sollte erkennen, wenn ein gewählter Pfad der App-Datenordner ist (`/data` oder ähnlich), und warnen: „Dieser Ordner wird von der App selbst verwendet. Bist du sicher?"
- **Emby-Pfad vs. App-Pfad:** Das ist der heikelste Punkt. Die UI muss **immer beide Pfade nebeneinander zeigen**, sobald ein Medienserver konfiguriert ist. Beispiel: „NAS-Ziel: `/media/Filme` (App) → `/volume1/kino/media/Filme` (Emby)". Wenn die Zuordnung fehlt, ist das ein expliziter Schritt im Assistenten, kein verstecktes Feld.

## 3. Entrümpelung & Umgebungs-Intelligenz

**Felder, die unter Docker schlicht WEG müssen (nicht nur verstecken):**

- `nas_ip`, `nas_share` (Mac-SMB-Mount-Felder auf der pcloud-Karte) — unter Docker irrelevant, pcloud hat nichts mit SMB zu tun.
- `notify_macos` — wird unter Docker nie funktionieren, sollte nur unter macOS angezeigt werden.
- `settings-profiles-path` (Geister-Feld) — **löschen**, nicht verstecken. Laut Faktenpaket wird es nirgends gelesen, der Button ist nicht gebunden. Das ist toter Code. Falls Alex später ein „Profile"-Feature will, kann es neu designed werden — aber nicht als Altlast.
- „ID (z.B. 1)"-Feld bei Sync-Kategorien — internes Datenmodell, Nutzer sollten Kategorien nach Namen identifizieren, nicht nach IDs. IDs automatisch vergeben, nicht editierbar.
- Abhängigkeitsstatus (Tab 5) — unter Docker im Image fixiert, keine Einstellung, gehört auf eine System-Status-Seite.

**Seltene, aber berechtigte Profi-Parameter (in `<details>` „Erweitert"):**

- VAAPI-Encoding-Diagnose (Tab 3) — nur relevant für Hardware-Encoding-Troubleshooting, gehört als aufklappbares `<details>` in „Verarbeitung & Export" oder auf eine System-Diagnose-Seite.
- Papierkorb/Quarantäne (Tab 3) — selten geändert, kann als `<details>` in „Verarbeitung & Export" leben.
- Entwickler-Konsole (Tab 5) — klar für Profis, gehört als `<details>` in „System & Diagnose".
- Smart-Conversion (Tab 5) — selten geändert, kann als `<details>` in „Verarbeitung & Export" leben.

**Umgebungs-Intelligenz (was automatisch ein/ausgeblendet werden sollte):**

- macOS-spezifische Felder (Finder-Augen-Button, `notify_macos`, Auto-Finder-Checkboxen) nur unter macOS anzeigen.
- Docker-spezifische Felder (Container-Ordner-Browser, Mountpoint-Karten) nur unter Docker anzeigen.
- Medienserver-Felder (Emby/Jellyfin/Plex) nur anzeigen, wenn ein Medienserver konfiguriert ist.
- Cloud-Speicher (pcloud, rclone) nur anzeigen, wenn Cloud-Speicher aktiv ist.

## 4. Ruhiges Speicher-Verhalten

**Aus Nutzersicht: Eine Speichern-Metapher für alles — aber mit nuanciertem Feedback.**

Alex' Schmerz mit `window.alert()` ist berechtigt. Das Dossier zitiert die Modern-Web-Guidance: „Blockierende `window.alert()`-Popups durch ruhiges Inline-Status-Feedback ersetzen."

**Empfehlung:**

- **Ein globaler Speichern-Button** für alle Einstellungen (außer Theme, das Auto-Save hat, und Passwort, das eigene Sicherheitsanforderungen hat).
- **Kein `alert()`** — stattdessen ein dezenter Inline-Status: „✓ Einstellungen gespeichert" mit `role="status"` und `aria-live="polite"`, der nach 3 Sekunden ausblendet.
- **Kein Auto-Save für kritische Einstellungen** (Pfade, Medienserver, Speicherziele) — Nutzer wollen explizit speichern, weil sie wissen wollen, wann eine Änderung aktiv wird. Auto-Save ist nur für triviale Dinge okay (Theme, Sortier-Präferenzen).
- **Passwort bleibt eigener Sofort-Speichern-Button** — das ist sicherheitskritisch und verdient eine eigene Bestätigung.
- **Atomarer Save-Request** — das Faktenpaket erwähnt, dass aktuell zwei Requests (settings + keys separat) abgesetzt werden. Das sollte ein Request sein, damit bei einem Fehler nicht halb gespeichert wird.

**Minimum an Bestätigung, damit Speichern vertrauenswürdig wirkt:**

- Nach dem Speichern: Kurzer Inline-Status („✓ Einstellungen gespeichert") + alle geänderten Felder zeigen kurz einen grünen Border (visuelles Feedback, was gespeichert wurde).
- Bei Fehlern: Inline-Fehlermeldung direkt am betroffenen Feld, nicht als `alert()`. Beispiel: „NAS-Pfad `/media/filme` ist nicht beschreibbar. Prüfe die Docker-Volume-Mounts."
- Bei Validierungsfehlern: Erst nach Interaktion anzeigen (Dossier: „Validierung erst nach Interaktion"), nicht beim Öffnen der Seite.

## 5. MVP vs. Vollausbau

**Kleinste geschlossene Ausbaustufe, die Alex' Schmerz messbar heilt:**

**MVP (heilt „kann nicht browsen" + „brauche viel Wissen"):**

1. **Einrichtungs-Assistent oben** mit 3 Karten: „Arbeitsordner", „NAS-Ziel", „Medienserver". Jede Karte zeigt Status-Chip (✓/⚠) und einen Button „Einrichten" / „Ändern".
2. **Ordner-Browser, der vor dem Speichern funktioniert:** Klick auf „Einrichten" bei „Arbeitsordner" oder „NAS-Ziel" öffnet einen Modal mit den erkannten Container-Mountpoints als Karten (Speicherplatz, Schreibrecht, Unterordner). Auswahl in ≤2 Klicks, kein Pfad tippen.
3. **Klare Pfad-Anzeige:** Nach der Auswahl zeigt die Karte: „Arbeitsordner: `/data/inbox` (App) · ✓ Beschreibbar · 120 GB frei".
4. **Ruhiges Speicher-Feedback:** Globaler Speichern-Button, Inline-Status, kein `alert()`.
5. **Umgebungs-Intelligenz (Minimum):** macOS-Felder unter Docker ausblenden, Docker-Felder unter macOS ausblenden.

**Was das MVP NICHT tut (später):**

- Keine vollständige Neugestaltung aller 6 Tabs — nur der Assistent + die 3 kritischen Pfade + Speicher-Verhalten.
- Keine Emby-Pfad-Zuordnung im MVP — das kann später kommen, wenn die Grund-Pfade funktionieren.
- Keine Sync-Kategorien-Überarbeitung im MVP — das ist ein separates Thema.
- Keine System-Status-Seite im MVP — Abhängigkeitsstatus, VAAPI-Diagnose, Server-Neustart bleiben vorübergehend in den alten Tabs.
- Keine `<details>` „Erweitert"-Ebene im MVP — Profi-Parameter bleiben vorübergehend in den alten Tabs.

**Warum dieses MVP reicht:**

- Es heilt Alex' Hauptschmerz: Er muss keine Pfade mehr tippen, er sieht sofort, welche Ordner verfügbar sind, und er versteht, was die App macht.
- Es ist in sich geschlossen: Nach dem MVP kann Alex die App vollständig einrichten, ohne Linux-Wissen.
- Es legt das Fundament für später: Die Assistenten-Karten können später um weitere Schritte erweitert werden (Emby-Pfad, Cloud-Speicher, Benachrichtigungen).

**Vollausbau (später, nach MVP):**

- Emby-Pfad-Zuordnung im Assistenten.
- System-Status-Seite (ausgelagert aus den Einstellungen).
- `<details>` „Erweitert"-Ebene für Profi-Parameter.
- Sync-Kategorien-Überarbeitung (Namen statt IDs).
- Benachrichtigungs-Assistent (Telegram/WhatsApp).
- Vollständige Ablösung der alten 6 Tabs.

## 6. Offene Fragen & Prüfhinweise

**Offene Fragen an Alex (Produkt/Scope, nur er kann entscheiden):**

1. **Einrichtungs-Assistent: Soll er obligatorisch sein?** Wenn Alex die App zum ersten Mal startet, soll der Assistent **verpflichtend** durchlaufen werden (wie bei Sonarr/Radarr), oder soll er optional sein und nur bei Klick auf „Einrichten" erscheinen? Empfehlung: Optional, aber prominent — Alex nutzt die App bereits, ein obligatorischer Assistent würde seinen bestehenden Flow stören.
2. **Sync-Kategorien: Sollen Nutzer sie überhaupt sehen?** Das Faktenpaket erwähnt „Sync-Kategorien als rohe Flex-Zeilen mit editierbarem ID-Feld". Braucht Alex diese Kategorien als Nutzer, oder sind das interne Datenmodell-Details, die gar nicht in der UI auftauchen sollten?
3. **Geister-Feld `settings-profiles-path`:** Soll es komplett gelöscht werden (Empfehlung), oder gibt es ein geplantes „Profile"-Feature, das dieses Feld braucht? Falls ja: Was ist das Feature?
4. **Passwort-Speicherung:** Das Faktenpaket erwähnt einen eigenen Sofort-Speichern-Button für das LAN-Passwort. Soll das so bleiben (eigener Button), oder soll das Passwort in den globalen Speichern-Button integriert werden? Empfehlung: Eigener Button, weil sicherheitskritisch.
5. **Theme-Auto-Save:** Das Faktenpaket erwähnt, dass Theme das einzige Auto-Save-Feld ist. Soll das so bleiben, oder soll Theme in den globalen Speichern-Button integriert werden? Empfehlung: Auto-Save behalten, weil Theme trivial und sofort visuell überprüfbar ist.

**Unsicherheiten, die der Host-Agent am Code klären muss:**

1. **Container-Mountpoints erkennen:** Das Dossier erwähnt, dass Mountpoints aus `/proc/self/mountinfo` lesbar sind. Der Host-Agent muss prüfen: (a) Gibt es bereits Code, der das macht? (b) Welche Pfade sind in `docker-compose.yml` als Volumes definiert? (c) Kann die App zuverlässig zwischen „sinnvollen Mountpoints" (z.B. `/media`, `/data`) und „System-Pfaden" (z.B. `/`, `/etc`) unterscheiden?
2. **Onboarding-Endpoint:** Das Faktenpaket erwähnt, dass der Onboarding-Setup-Endpoint aktuell nicht gegen verbotene Pfade prüft. Der Host-Agent muss prüfen: (a) Welche Pfade sind verboten? (b) Gibt es bereits eine Whitelist/Blacklist? (c) Wo ist der Endpoint implementiert (`gui/api/`)?
3. **Redundante Alt-Felder:** Das Faktenpaket erwähnt `nas_root`, `pcloud_dir`, `nas_sub`, `pcloud_remote` als redundante Alt-Felder neben `storage_targets`. Der Host-Agent muss prüfen: (a) Werden diese Felder noch irgendwo gelesen? (b) Können sie sicher gelöscht werden, oder gibt es Migrationen, die sie brauchen?
4. **Emby-Pfad-Erkennung:** Das Faktenpaket erwähnt, dass der Emby-Block bereits eine Auto-Stammpfad-Erkennung beim Verbindungstest hat. Der Host-Agent muss prüfen: (a) Wie funktioniert die Erkennung? (b) Kann sie für die MVP-Pfad-Zuordnung wiederverwendet werden? (c) Gibt es den Code in `gui/api/` oder `gui/core/`?
5. **Speicher-Requests:** Das Faktenpaket erwähnt, dass aktuell zwei Requests (settings + keys separat) abgesetzt werden. Der Host-Agent muss prüfen: (a) Welche Endpoints sind das? (b) Können sie zu einem atomaren Request zusammengefasst werden? (c) Gibt es Abhängigkeiten zwischen settings und keys, die eine Trennung erfordern?

---

**Zusammenfassung der Kern-Empfehlungen:**

1. **Kein 4-Reiter-Schnitt** — stattdessen Einrichtungs-Assistent oben + reduzierte Experten-Reiter unten (3 Reiter, nicht 4).
2. **Ordner-Browser als MVP-Kern** — erkannte Container-Mountpoints als Karten mit Speicherplatz/Schreibrecht/Unterordnern, kein Pfad tippen.
3. **Docker-spezifische Felder unter macOS ausblenden, macOS-spezifische unter Docker ausblenden** — Umgebungs-Intelligenz als Table Stake.
4. **Geister-Feld `settings-profiles-path` löschen** — toter Code, kein Feature.
5. **Ein globaler Speichern-Button, kein `alert()`** — Inline-Status-Feedback, atomarer Request.
6. **MVP heilt Alex' Hauptschmerz** — Assistent + Ordner-Browser + ruhiges Speichern, Vollausbau später.
