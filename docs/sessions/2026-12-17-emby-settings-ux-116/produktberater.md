# [produktberater] — Rohoutput (ungekürzt)

> Session: 2026-12-17-emby-settings-ux-116 · Modus: beratung · ROADMAP #116
> Folgt dem Task-Aufruf mit Faktenpaket; Wortlaut unverändert archiviert.

---

# Produktberatung ROADMAP #116 — Medienwerkzeug Emby-Settings-UX

## 1. Richtungs-UX & Pending-Transparenz im Sammlungs-Dialog

### Table Stakes (muss rein, sonst halbfertig)

**a) Klare Richtung + Mengenzähler für Sync-Button**
- **Vorschlag:** Button-Label dynamisch: `"An Emby senden (3)"` bei N>0, sonst `"An Emby senden"` (kein "(0)" — das wirkt kaputt)
- **1-Satz-Erklärung** unter der Toolbar (nicht pro Button, sondern als Kontext-Zeile): `"Neue oder geänderte Sammlungen werden an Emby übertragen. Emby-Sammlungen werden nicht automatisch überschrieben."`
- **Warum Table Stakes:** Alex sieht heute drei gleichrangige Buttons ohne Richtung — er muss raten, ob "abgleichen" bidirektional ist (ist es nicht). Das erzeugt Unsicherheit bei jedem Klick.

**b) Import-Button als nachgeordnete Aktion**
- **Vorschlag:** Label `"Bestehende aus Emby holen…"` (statt "Aus Emby importieren…") — "Bestehende" signalisiert: nur was schon existiert, kein Sync.
- **Ellipsis (…) beibehalten** — signalisiert Zusatzdialog (ist korrekt, Import-Dialog kommt).
- **1-Satz-Hinweis** im Import-Dialog (nicht im Manage-Dialog): `"Einmalig: Ausgewählte Emby-Sammlungen werden ins Medienwerkzeug übernommen. Danach kannst du sie hier weiter pflegen."`

**c) "+ Neue Sammlung" bleibt primary**
- **Begründung:** Das ist die Hauptaktion im Dialog (etwas Neues schaffen). Sync/Import sind Hilfsaktionen. Primary-Styling ist korrekt.

**d) Emby deaktiviert (0 Clutter)**
- **Vorschlag:** Wenn Emby nicht aktiviert/verbunden: Sync- und Import-Button **ausgegraut + disabled** mit Tooltip `"Emby-Anbindung in den Einstellungen aktivieren"`. Nicht ausblenden — sonst fehlt der Hinweis, dass es die Funktion gibt.
- **Warum Table Stakes:** Sonst klickt Alex drauf, bekommt Fehler, versteht nicht warum.

### Nice-to-have (Bloat-Gefahr, erst später)

- **Ruhezustand-Badge** ("Mit Emby aktuell" statt Mengenzähler): Wäre schön, aber erfordert Polling/Event-Listener. **Erst mal weglassen** — der Mengenzähler "(3)" reicht, um zu signalisieren "da ist was zu tun".
- **Letzter-Sync-Zeitstempel** ("Zuletzt abgeglichen: vor 2 Stunden"): Nützlich, aber nicht Teil von #116. In ROADMAP parken.
- **Pro-Sammlung Sync-Status** (Badge "Ausstehend" pro Zeile): Wäre konsistent mit GET /api/collections (liefert bereits sync_state), aber **visuell überladen** bei >20 Sammlungen. Erst mal nur Global-Zähler.

### Kritische Fragen an Alex

1. **Mengenzähler-Logik:** Soll "(3)" die Anzahl **geänderter Sammlungen** zeigen (pending_entries aus emby_pending.json) oder **neue + geänderte + gelöschte** getrennt? Empfehlung: Nur "ausstehende Änderungen" gesamt — Alex will wissen "muss ich was tun?", nicht "was genau".
2. **Emby deaktiviert:** Ausgegraute Buttons mit Tooltip, oder komplett ausblenden? Empfehlung: Ausgrauen (siehe oben). Alex?

---

## 2. Auto-Pfad-Erkennung & Entschlackung im Emby-Block

### Table Stakes (muss rein)

**a) Automatische Stamm-Erkennung nach erfolgreichem Verbindungstest**
- **Ablauf:** Nach `runEmbyConnectionTest` → Backend prüft bekannte Kategorie-Ordner (Filme, Serien, Dokus) gegen Emby-locations → findet gemeinsamen Stamm (z.B. `/kino/media` in Emby ↔ `/media` in MW) → zeigt **ruhige Bestätigung** (kein Popup, kein Panel-Öffnen):
  ```
  ✓ Verbindung erfolgreich
  Medienpfade erkannt: /media (Medienwerkzeug) ↔ /kino/media (Emby)
  [Details anpassen]  ← nur als Link, öffnet Pfad-Panel
  ```
- **Warum Table Stakes:** Alex musste heute manuell `/kino/media` kürzen und `/media` tippen — das ist ein Verständnis-Knick ("warum zeigt er mir den Unterordner?"). Auto-Erkennung + ruhige Bestätigung = Zero-Config bei eindeutigem Treffer.

**b) TLS-Checkbox nur bei https:// sichtbar**
- **Vorschlag:** Checkbox `#settings-emby-allow-self-signed` per CSS/JS ausblenden, wenn URL mit `http://` beginnt (nicht `https://`). **Wert nicht zurücksetzen** — falls Alex später auf https wechselt, soll die Einstellung erhalten bleiben.
- **Warum Table Stakes:** Sonst denkt Alex "muss ich das anhaken?" bei http — Verwirrung.

**c) .env-Jargon raus, Wegweiser rein**
- **Heute (Z.1361):** `"In .env als EMBY_API_KEY gespeichert (Emby-Dashboard → API-Schlüssel)."`
- **Vorschlag:** Ersetzen durch aufklappbaren 2-Schritte-Wegweiser (Standard-<details>):
  ```
  API-Key einrichten
  ▸ 1. Im Emby-Dashboard → "Erweitert" → "API-Schlüssel" → "Neuen Schlüssel erstellen"
  ▸ 2. Schlüssel hier einfügen und speichern
  ```
- **Warum Table Stakes:** Alex weiß nicht, was `.env` ist. Der Hinweis ist für ihn nutzlos. Wegweiser = konkrete Handlung.

**d) Docker-localhost-Hinweis entschärfen**
- **Heute (Z.1356):** `"Nur LAN-/Tailscale-IPs (in Docker zeigt localhost auf den Container, nutze die NAS-IP z. B. http://192.168.x.x:8096)."`
- **Vorschlag:** Vereinfachen zu: `"Nutze die IP deines NAS im Netzwerk, z. B. http://192.168.178.10:8096"` — Docker-Erklärung raus (Alex weiß nicht, was Docker ist, und muss es auch nicht wissen).
- **Warum Table Stakes:** Docker-Jargon verwirrt mehr als er hilft. Die NAS-IP-Beispiel-URL reicht.

### Nice-to-have (Bloat-Gefahr)

- **Pfad-Panel automatisch öffnen** bei Auto-Erkennung: **Nein** — ruhige Bestätigung + "Details anpassen"-Link reicht. Panel öffnen = visueller Bruch.
- **Mehrfach-Pfade unterstützen** (verschiedene Stämme pro Bibliothek): **Nein** — Alex hat einen Stamm (`/kino/media`). Komplexität nicht nötig.
- **Pfad-Validierung vor Speichern** (Backend prüft, ob Pfad existiert): Wäre schön, aber nicht Teil von #116. In ROADMAP parken.

### Kritische Fragen an Alex

1. **Auto-Erkennung: Was bei keinem Treffer?** Wenn Backend keinen gemeinsamen Stamm findet (z.B. Emby zeigt `/volume1/Filme`, `/volume1/Serien` — kein gemeinsamer Eltern-Ordner): Panel automatisch öffnen + Hinweis `"Pfade manuell zuordnen"`? Empfehlung: Ja.
2. **TLS-Checkbox:** Ausblenden bei http (mein Vorschlag), oder immer sichtbar aber mit Tooltip "nur für https relevant"? Empfehlung: Ausblenden (weniger Clutter). Alex?

---

## 3. "Speicher & Sync" im Docker-Betrieb

### Table Stakes (muss rein)

**a) "Mac"-Altlasten in Labels/Platzhaltern ersetzen**
- **Heute:** `"Lokal-Pfad (Wurzelverzeichnis auf dem Mac):"` + Placeholder `"z.B. /Volumes/Kino"`
- **Vorschlag:** `"Lokaler Medienpfad:"` + Placeholder `"z.B. /media"` (unter Docker) oder `"z.B. /Volumes/Kino"` (ohne Docker). **Dynamisch** basierend auf `MW_RUNTIME=docker`.
- **Warum Table Stakes:** Alex nutzt Docker — "/Volumes/Kino" existiert für ihn nicht. Falsches Beispiel = Verwirrung.

**b) Orange Docker-Warnbox entschärfen**
- **Heute (Z.1320-1322):** `"Import-Quellen müssen als Volumes im Docker-Container gemountet sein, damit das Medienwerkzeug darauf zugreifen kann."`
- **Vorschlag:** Ersetzen durch **aufklappbaren Hinweis** (Standard-<details>):
  ```
  ℹ Hinweis für Docker-Nutzer
  ▸ Import-Quellen müssen im Container sichtbar sein. Falls du den offiziellen Docker-Setup nutzt, sind /media und /import bereits eingebunden.
  ▸ Eigene Ordner hinzufügen? In compose.orbstack.yml unter "volumes:" ergänzen.
  ```
- **Warum Table Stakes:** Die heutige Warnbox ist blockierend ("müssen gemountet sein") — Alex denkt "muss ich was tun?". Besser: Erklären, dass es schon passt (für Standard-Setup), und nur bei Bedarf vertiefen.

**c) Blockierenden alert() beim Browse-Button ersetzen**
- **Heute:** `alert("Lokales Browsen unter Docker deaktiviert. Bitte gib den Pfad manuell an.")`
- **Vorschlag:** Browse-Button unter Docker **durch Web-Ordner-Browser ersetzen** (wie bei Import-Quellen: `openFolderPicker(multiRoot)` über `/api/list-subfolders`).
- **Warum Table Stakes:** `alert()` ist blockierend + unhöflich. Web-Browser funktioniert bereits woanders — konsistent nutzen.

**d) pcloud-Ziel: "Cloud-Speicher"-Label korrigieren**
- **Heute:** pcloud-Ziel zeigt statisch `"Cloud-Speicher"` über einem lokalen Pfadfeld.
- **Vorschlag:** Label dynamisch basierend auf Konfiguration: Wenn rclone-remote gesetzt → `"Cloud-Speicher (pcloud)"`, sonst → `"Lokaler Pfad"`.
- **Warum Table Stakes:** "Cloud-Speicher" über einem leeren Pfadfeld = "muss ich was eintragen?". Besser: Klar labeln, was gemeint ist.

### Nice-to-have (Bloat-Gefahr, später)

- **Multi-Cloud-Datenmodell** (ROADMAP #1): **Nicht anfassen** — bestehende Settings-Keys bleiben.
- **Automatische Volume-Erkennung** (Backend listet verfügbare Mounts): Wäre schön, aber komplex (Docker-API, Berechtigungen). **Nicht Teil von #116.**
- **Pfad-Validierung** (Backend prüft, ob Pfad existiert + schreibbar): Wäre schön, aber nicht Teil von #116. In ROADMAP parken.

### Kritische Fragen an Alex

1. **Browse-Button unter Docker:** Web-Ordner-Browser (mein Vorschlag), oder Button ausblenden + Hinweis "Pfad manuell eingeben"? Empfehlung: Web-Browser (konsistent mit Import-Quellen). Alex?
2. **Docker-Warnbox:** Aufklappbarer Hinweis (mein Vorschlag), oder komplett entfernen (weil Standard-Setup schon passt)? Empfehlung: Aufklappbar (für Sonderfälle nützlich). Alex?

---

## Offene Fragen & Prüfhinweise für den Bauplan

### An Alex (Entscheidungen)

1. **Mengenzähler-Logik:** Nur "ausstehende Änderungen" gesamt, oder aufgeschlüsselt (neu/geändert/gelöscht)?
2. **Emby deaktiviert:** Buttons ausgrauen + Tooltip, oder ausblenden?
3. **Auto-Pfad-Erkennung:** Bei keinem Treffer Panel automatisch öffnen?
4. **TLS-Checkbox:** Ausblenden bei http, oder immer sichtbar + Tooltip?
5. **Browse-Button unter Docker:** Web-Ordner-Browser, oder ausblenden + Hinweis?
6. **Docker-Warnbox:** Aufklappbarer Hinweis, oder komplett entfernen?

### An Host-Agent (am Code prüfen)

1. **Sammlungs-Dialog:** Wo wird `#btn-collections-emby-sync` gebunden? Gibt es bereits eine Logik, die bei deaktiviertem Emby die Buttons disabled? (Sonst muss das neu gebaut werden.)
2. **Pending-Entries:** `emby_pending.py:121 list_pending_entries()` — liefert das die Anzahl pro Profil oder global? Brauche ich für Mengenzähler.
3. **Auto-Pfad-Erkennung:** Gibt es bereits eine Backend-Funktion, die Emby-locations gegen bekannte Kategorie-Ordner abgleicht? (Sonst muss das neu gebaut werden — Aufwand schätzen.)
4. **Web-Ordner-Browser:** `openFolderPicker(multiRoot)` — welche API-Route nutzt das? Kann ich die auch für Speicherziele nutzen, oder brauche ich eine neue Route?
5. **Docker-Erkennung:** Wie erfährt das Frontend, ob `MW_RUNTIME=docker`? Gibt es bereits ein globales Flag (z.B. `window.MW_RUNTIME`), oder muss ich das per API abfragen?

---

## Zusammenfassung & Empfehlung

**Scope-Einschätzung:** Die drei Schmerzpunkte sind klar eingrenzbar. Table-Stakes-Maßnahmen sind in 2–3 Tagen Umsetzung machbar (KI-Umsetzung schnell, Alex' Review/Handtest = Engpass). Nice-to-haves würde ich **nicht** in #116 ziehen — ROADMAP parken.

**Empfehlung an Alex:**
1. **Table Stakes zuerst** (Mengenzähler, Richtungserklärung, Auto-Pfad, Docker-Labels) — das behebt die akuten Knickstellen.
2. **Nice-to-haves später** (Ruhezustand-Badge, Letzter-Sync-Zeitstempel, Pfad-Validierung) — wenn #116 stabil läuft.
3. **Kein Veto** bei den Table Stakes — alles eng begrenzt, keine Architektur-Änderungen.

**Risiko:** Auto-Pfad-Erkennung könnte komplexer sein als gedacht (Backend-Logik, Edge Cases bei Mehrfach-Bibliotheken). **Empfehlung:** Wenn Backend-Prüfung >1 Tag Aufwand → erst mal nur UI-Verbesserungen, Auto-Erkennung in ROADMAP parken.
