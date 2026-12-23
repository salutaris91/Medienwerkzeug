# Markt-, Referenz- & Web-Standards-Dossier — Geführter Serien- & Doku-Serien-Assistent (`ROADMAP #93` Stufe 2, Ansatz 2)

> Kompaktes, paraphrasiertes Fakten-Dossier für die Offline-Kreativteam-Beratung (`Modus: beratung`). Alle externen Produkt- und UX-Muster dienen ausschließlich als unvertrauenswürdige Inspirations- und Strukturdaten (keine Kopiervorlage, keine Dritt-Screenshots, `0` neue Abhängigkeiten).
> *Hinweis zum Mobbin-Connector:* Der optionale Read-only-Abruf über `mobbin_mobbin` (`search_flows` / `search_screens`) meldete eine Tarif-Sperre (`Mobbin MCP requires a paid plan`) und wurde gemäß Connector-Regel ohne Retry beendet; das Dossier stützt sich auf verifizierte Web-Referenzen etablierter Medien-Werkzeuge, `modern-web-guidance` und die bestehende Projekt-Designsprache (`docs/frontend-trust-redesign-audit.md`, `#modal-film-wizard`).

## 1. Reale Vergleichs-Apps: Bewährte Muster für Serien-Import, Folgen-Zuordnung & Bestands-Schutz

1. **Sonarr (*Manual / Interactive Import* — Scannbare Ein-Zeilen-Zuordnung statt Formular-Wüste):**
   - *Herausforderung bei Serien:* Während ein Film genau eine Hauptdatei hat, bringt ein Serien-Import oft 6 bis 26 Episodendateien (oder gemischte Staffel-Ordner) gleichzeitig mit. Würde jede Datei sofort als mehrzeilige Formular-Karte gerendert, entstünde eine unübersichtliche Scroll-Wüste.
   - *Bewährtes Muster:* Eine kompakte, einzeilige Zuordnungs-Tabelle pro Videodatei: links der Dateiname (mit lesbarem Ende wie `S02E05`), daneben die automatisch vorgeschlagene Ziel-Episode als direkt korrigierbares Auswahlfeld sowie ein klarer Status-Chip (*Zugeordnet*, *Bereits auf NAS / Konflikt*, *Wird übersprungen*). Detail-Eingaben pro Folge (abweichender Episodentitel, Beschreibung, S/E-Override) klappen nur bei Bedarf pro Zeile auf; unzugeordnete oder doppelt vergebene Episodennummern werden vor dem Start klar markiert.

2. **tinyMediaManager (tmm — Trennung von Serien-Stammebene und Episoden-Ebene + Staffel-2+-Schutz):**
   - *Zwei-Ebenen-Mentalmodell:* Serien besitzen einmalige **Stamm-Daten** im Serien-Hauptordner (`tvshow.nfo`, Serien-Poster `2:3`, Hintergrundbilder `16:9`, `clearlogo.png`, Sammlungs-`<set>`) und wiederholte **Staffel-/Folgen-Daten** (`Staffel 02/Serie - S02E01 - Titel.mkv` + Episoden-`.nfo`).
   - *Bestands-Schutz bei Staffel 2+:* Existiert der Serienordner samt `tvshow.nfo` und kuratiertem Artwork bereits in der Bibliothek, lässt tmm vorhandene Serien-Bilder und gesperrte Stamm-Metadaten standardmäßig unangetastet (*Keep existing artwork*), erlaubt aber ein bewusstes Überschreiben, wenn der Nutzer aktiv ein neues Poster/Logo wählt oder Serien-Felder ändert.

3. **Emby & Jellyfin (*Identify* + Multi-Provider-TV-Metadaten & Artwork-Quellen):**
   - *Quellen-Stärken kombinieren:* Im deutschsprachigen Raum hat TheTVDB (`v4 /series/{id}/extended`, Artwork-Typen `2` = Poster, `3` = Background/Fanart, `23` = Clearlogo) oft die vollständigste Episoden-Ordnung (insb. bei TV-Ausstrahlungen, Dokus und Anime), während TMDb TV (`/3/tv/{id}` + `/3/tv/{id}/images`) häufig hochwertigere hochauflösende Poster, 16:9-Backdrops und deutsche FSK-/Kurzbeschreibungen liefert. Ein 1-Klick-Gegentreffer-Abgleich (TVDB ↔ TMDb TV) für Serien-Stammfelder und provider-übergreifende Artwork-Kandidaten verbindet beide Stärken.
   - *Serien vs. Doku-Serien:* Technisch erwarten Emby, Jellyfin und Plex für reguläre Serien (`/Serien`) und mehrteilige Dokumentationen (`/Dokus/Doku-Serien`) exakt dieselbe `tvshow.nfo`- und `Staffel XX`-Struktur — der Unterschied liegt in der Ziel-Kategorie und darin, dass öffentlich-rechtliche Doku-Serien oft aus Mediathek-Themen/Links oder `fernsehserien.de` ohne TMDb-Eintrag stammen (wofür Senderbilder und `ffmpeg`-Videostandbilder als Artwork-Fallback entscheidend sind).

4. **FileBot (Reibungsarmer Schnellweg für bekannte Serien):**
   - Wird eine Serie anhand bestehender NAS-`tvshow.nfo` oder eines gespeicherten Serien-Profils eindeutig wiedererkannt und die Staffel aus den Dateinamen sicher erraten, will der Nutzer im Alltag nicht jedes Mal Suche, Metadaten-Editor und Bildauswahl neu abarbeiten, sondern direkt die vorgeschlagene Folgen-Zuordnung prüfen und absenden können — bei vollem Rücksprung-Zugriff auf die anderen Schritte über die Schritt-Leiste.

## 2. Modern Web Guidance (`dialog`, `responsive-table`, `single-line-overflow`)

1. **Barrierefreie Dialog- & Schritt-Führung (`dialog`):**
   - Klare Dialog-Benennung via `aria-labelledby`, definierter Fokus beim Schrittwechsel, `overscroll-behavior: contain` (kein Scroll-Lock per `body { overflow: hidden }`, der Layout-Shifts erzeugt), kein `window.alert()` oder `window.confirm()` — stattdessen ruhige Inline-Status-/Fehlerbanner (`role="status"` / `aria-live="polite"`) und expliziter Schutz vor versehentlichem Verwerfen getätigter Zuordnungen bei `Esc`.

2. **Scannbare Tabellen & Listen mit Sticky-Kontext (`responsive-table`):**
   - Bei 10–30 Folgen hält ein `position: sticky`-Kopf (Staffelwahl, Treffer-Zusammenfassung, Spaltenköpfe) innerhalb eines tastaturfokusfähigen Scroll-Containers (`tabindex="0"`, `role="region"`, `aria-labelledby`) den Kontext sichtbar; über `@container`-Queries stapeln sich Dateiname und Episoden-Auswahl auf schmalen Breiten sauber untereinander.

3. **Lange Dateinamen ohne Informationsverlust (`single-line-overflow`):**
   - Dateinamen niemals in JavaScript hart kürzen (DOM behält immer den vollen String für Screenreader, Suche und Copy-Paste). Da bei Serien-Dateien die entscheidende Information (`S02E14`, Auflösung, Teilnummer) oft hinten steht, muss entweder das Dateinamen-Ende vor der Extension sichtbar bleiben oder der Dateiname sauber umbrechen — niemals allein auf `title`-Attribute verlassen (auf Touch und per Tastatur nicht erreichbar).

## 3. Projekt-Designsprache, Abhängigkeiten & Lizenz-Status

- **Optionale Projektdateien:** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren in diesem Projekt **nicht**. Verbindliche Referenzen sind `docs/frontend-trust-redesign-audit.md` (*„Boring trust vor wow UI“*: matte `--bg-card`/`--bg-surface`-Flächen, `1px`-Haarlinien, Monospace für Pfade und Dateinamen, sparsame semantische Statusfarben) sowie das etablierte Wizard-Design von `#modal-film-wizard` (`gui/static/js/film_wizard.js`, `gui/static/style.css`).
- **5-Theme-Kontrastpflicht:** Alle Texte, Badges, Warnboxen und Fokusringe müssen über `deep-space`, `nordic-slate`, `amber-warmth`, `apple-black` und `superfood-light` mindestens `4,5:1` Textkontrast (`:focus-visible >= 3,0:1`) einhalten.
- **Abhängigkeiten & Lizenzen:** `0` neue Python- oder JS-Bibliotheken erforderlich (Python-Stdlib + `ffmpeg`/`ffprobe` im Bestand, Vanilla-ESM im Frontend, bestehende ISC-lizenzierte Inline-Lucide-SVGs; kontextsensitive TMDb-/TheTVDB-Quellenhinweise im Artwork-Schritt).
