# Markt- & UX-Dossier — Synchronisierte Bestände aufräumen & Projekt-Darstellung (`ROADMAP #107`, 2026-12-04)

> Destillierte Vorab-Recherche durch den aufrufenden Agenten (als nicht vertrauenswürdige Faktenbasis paraphrasiert; keine Roh-Dumps, keine fremden Screenshots im Repository).

## 1. Vergleichbare reale Produktmuster („Free Up Space“ & Staging-Bereinigung)

1. **Immich („Free Up Space“ für Self-Hosted-Medienbibliotheken, AGPLv3 — reine UX-Referenz):**
   - *Kernmuster:* Drei-Stufen-Vertrauensformel gegen Lösch-Angst (*Destructive Anxiety*): **(1) Verifikation vor Freigabe** (lokale Kopie wird erst als bereinigbar vorgeschlagen, wenn das Gegenstück auf dem Zielserver per Größe/Hash bestätigt ist), **(2) Klare Status-Trennung** (*Lokal & auf Ziel gesichert* vs. *Nur lokal / ungesichert*), **(3) Reversibilität** über Papierkorb/Quarantäne statt sofortigem `unlink`.
   - *Übertragbarkeit auf Medienwerkzeug:* Ideal für die Outbox (`Medien Output`), in der nach jeder Verarbeitung 100 % der fertigen Filme und Serienepisoden liegen bleiben, obwohl `rsync` (NAS) und `rclone` (Cloud) bereits durchgelaufen sind.

2. **Google Photos („Speicherplatz freigeben“ / Storage Manager — reine UX-Referenz):**
   - *Stärke:* Bündelt bereinigbare Elemente zu einer ruhigen Sammel-Empfehlung (*„X GB in N bereits gesicherten Elementen freigeben“*) statt hunderte Einzeldateien ungeordnet anzuzeigen; trennt große Brocken (Videos/Projekte) von Kleinkram.
   - *Bekannte UX-Falle (wichtiges Negativbeispiel!):* Nutzer verwechseln häufig „Lokal freigeben (Ziel bleibt erhalten)“ mit „Überall löschen“. Im Medienwerkzeug muss die Oberfläche deshalb unmissverständlich benennen: **„Nur lokale Arbeitskopie in Inbox/Outbox → Quarantäne (NAS- & Cloud-Bestand bleibt unberührt)“**.

3. **Maintainerr / Janitorr / Cleanuparr (Jellyfin-/Emby-/Radarr-/Sonarr-Ökosystem, MIT — reine UX-Referenz):**
   - *Kernmuster:* Regelbasierter **Dry-Run / Vorschau-Modus auf Medienprojekt-Ebene** (ganzer Film bzw. Serie/Staffel statt loser `.nfo`-/`poster.jpg`-/`thumb.jpg`-Dateizeilen), Schutz aktiver Queue-/Seeding-Jobs und Umleitung in einen Recycle-Bin/Quarantäne-Ordner statt hartem Löschen.
   - *Abgrenzung gegen Scope-Bloat:* Komplexe Zeitregeln („Leaving Soon“-Kollektionen, Sehverlauf-Auswertung nach 90 Tagen) gehören zur *Bibliothekspflege* auf dem NAS — **nicht** zur Inbox/Outbox-Staging-Bereinigung. Für `#107` zählt allein: *Ist das Arbeitsprojekt bereits sicher im Ziel angekommen und wird es von keinem Job mehr gebraucht?*

4. **macOS Speicherverwaltung & iCloud „Mac-Speicher optimieren“ (reine UX-Referenz):**
   - *Wichtige Erkenntnis:* Vollautomatisches stilles Abräumen im Hintergrund erzeugt Kontrollverlust („Wo ist meine Datei hin?“). Für selbstgehostete Werkzeuge schlägt **„Proaktiver, ruhiger Vorschlag + bewusster 1-Klick-Prüfdialog“** jedes stille Auto-Löschen.

## 2. Mobbin-Status & Projekt-Designsprache

- **Mobbin-Connector:** In dieser Umgebung aktuell kein verbundenes Mobbin-Konto aktiv (`list_plugin_accounts`); daher gemäß Hausregel kein Connector-Prompt ausgelöst und keine Dritt-Assets gespeichert.
- **Verbindliche Projekt-Designleitplanken (`docs/frontend-trust-redesign-audit.md` & `#99`/`#101`):**
  - *„Boring trust vor wow UI“* und *„Farbe ist Status, nicht Dekoration“*: Alle 5 Themes (`deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`) müssen ausschließlich über CSS-Tokens (`var(--bg-card)`, `var(--bg-surface)`, `var(--border-subtle)`, Status-Badges mit Kontrast ≥ 4,5:1) bedient werden.
  - Das bestehende `#paths-clean-modal` nutzt noch hartcodierte Dark-Mode-Farben (`rgba(255,255,255,0.01)`, `#ff4757`, `#2ed573`), `alert()`/`confirm()`-Browserdialoge und `innerHTML`-Konkatenation — das bricht in `superfood-light` optisch aus und widerspricht dem `#101`-Qualitätsniveau.
  - Bestehendes Banner-Vorbild in `#card-smart-inbox`: `#smart-inbox-group-banner` (kompakt, einzeilig + optional aufklappbar, Sitzungs-/Persistent-Ausblenden ohne Layout-Springen beim 6-Sekunden-Status-Takt).

## 3. Moderne Web-Plattform-Leitlinien (`modern-web-guidance`)

Abgerufen über `modern-web-guidance` (`dialog`, `accordion`, `content-first-noise-reduction`):
1. **Keine ungefragten Start-Modals (`content-first-noise-reduction`):** Niemals beim Seitenstart ungefragt ein modales Aufräum-Popup öffnen! Stattdessen eine kompakte, nicht-blockierende Vorschlagszeile innerhalb des Arbeitsbereichs (`#card-smart-inbox`) mit klarem Prüf-Button und Ausblend-Möglichkeit; Raum stabil halten (kein Layout-Shift während des Lesens).
2. **Modale Bestätigung & Fokus-Sicherheit (`dialog`):** Blockierende Dialoge gehören gezielt vor konsequenzenreiche Aktionen (Verschieben in Quarantäne). In destruktiven/aufräumenden Dialogen gehört der initiale Fokus (`autofocus`) auf eine sichere Steuerung (z. B. Schließen/Abbrechen oder Filter), `Esc` schließt sauber ohne Aktion, und Rückmeldungen laufen inline im Dialog/Banner statt über blockierende `window.alert()`/`window.confirm()`-Aufrufe.
3. **Aufklappbare Projekt-Details (`accordion` / `<details>`):** Für „Projektzeile oben, zugehörige Einzeldateien (`.mkv`, `.nfo`, `poster.jpg`, `-thumb.jpg`) bei Bedarf aufklappbar“ ist natives `<details>` + `<summary>` barrierefrei, tastaturbedienbar und kommt ohne eigene Focus-Trap-/Roving-Tabindex-Logik aus (keine `<h3>`-Überschrift innerhalb von `<summary>` verschachteln; Chevron direkt links am Projektnamen statt am rechten Rand).

## 4. Bibliotheks- & Lizenzprüfung

- **Keine neuen Drittanbieter-Abhängigkeiten erforderlich:** Pfad-Auflösung, `os.scandir`/`os.stat`, JSON-Persistenz (`gui/core/persistence.py`), Job-Sperren (`gui/core/jobs.py`) und Quarantäne (`gui/core/trash.py`) sind vollständig in der Python-Standardbibliothek und im bestehenden Projektkern vorhanden. Lizenzrisiko: keines.
