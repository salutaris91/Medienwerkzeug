# Resume-Faktenpaket (`--session ses_d4e74b6adffezR3pc59MJSCuXg`) — Verifizierte Antworten auf `informationsbedarf.md`

Alle Punkte aus `## A.` und `## B.` von `informationsbedarf.md` wurden direkt am echten Code, über synthetische PII-freie App-Screenshots und live auf Alex' Emby-Server (`4.9.5.0`, Einzelelement-Test vollständig rückgängig gemacht) verifiziert.

Bitte konsultiere jetzt gezielt die betroffenen Rollen (`produktberater`, `scout`, `grafiker`, `advocatus`) mit diesen harten Fakten, führe anschließend den **Welle-2-Stresstest (`Stresstest: ja`, anonymisiertes Pre-Mortem `Vorschlag A` vs. `Vorschlag B` an `advocatus`)** durch und schreibe **ausschließlich** die finale Synthese nach:
`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/synthese.md`

*(Rohoutputs `<rolle>.md` niemals manuell abtippen — `--extract-raw-dir` ergänzt sie mechanisch chronologisch. Schreibe keine neue `informationsbedarf.md`, da alle entscheidungsrelevanten Fakten jetzt vollständig vorliegen.)*

---

## Verifizierte Antworten auf `## A.` (Code & lokale UI-Screenshots)

1. **Code-Befund (`[scout]` — `match_tags` / `add_match_tag` & Pro-Titel-Ausnahmen):**
   - In `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/collections.py` (Z. 62, 338, 376) und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/collection_matcher.py` (Z. 220) sind `match_tags` / `add_match_tag` ausschließlich **TMDb-Schlagwort-Matching-Regeln** für automatische Sammlungs-Vorschläge (kein Emby-Kindersicherungs-Tag).
   - Eine pro-Titel-Freigabe-Ausnahme, ein Override-Mechanismus oder `<tag>`-Lesen/-Schreiben existiert bisher weder in `collections.py` noch in `nfo_mutation.py`.
2. **Synthetische, 100 % PII-freie Screenshots der echten Oberfläche (`[scout]`, `[grafiker]`):**
   - Bibliothek → Werkzeuge (`#view-library` / `#library-tab-tools`):
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/screenshots/library-tools.png`
   - FSK-Stapeländerungs-Dialog (`#modal-fsk-batch-preview`):
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/screenshots/fsk-batch-preview.png`
   - Film-Assistent Schritt 2 (Metadaten + Sammlungen):
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/screenshots/film-wizard-step2.png`
   - Film-Assistent Schritt 4 (Übersicht + NAS Ziel-Kategorie):
     `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/screenshots/film-wizard-step4.png`
   *(Hinweis: Serien-Wizard Schritt 2 und Schritt 5 folgen visuell exakt demselben Modal-/Card-Raster wie Film-Wizard Schritt 2 und 4, mit `NAS Ziel-Kategorie` im letzten Schritt 5.)*

---

## Verifizierte Antworten auf `## B.` (Live-Fakten von Alex' Emby `4.9.5.0`)

1. **Reale Kinderprofil-Konfiguration in Emby `4.9.5.0` (anonymisiert, von Alex per Screenshot belegt):**
   - **Höchste erlaubte Altersfreigabe:** `DE-12/FSK-12`
   - **Blockiere Inhalte mit keiner oder nicht erkannter Altersfreigabe:** `Filme = AN`, `Trailer = AN`, `Serien = AN`
   - **Beschränke den Zugriff auf Inhalte mit Tags:** Beispiel-Kind-Tag `KindA` (ein Tag je Kind; realer Name hier bewusst anonymisiert!)
   - **Stichworte-Beschränkungsmodus:** `Erlaube nur Inhalte mit diesen Stichworten` (Whitelist!)
   - **Mehrfachbeschränkungsmodus (wichtiges Emby-4.9.5.0-Feature!):** Auswählbar im Dropdown; aktuell bei Alex eingestellt auf: **`Inhalte zulassen, die sowohl der Bewertung als auch den Tag-Einschränkungen entsprechen`** (= **UND**-Verknüpfung: FSK ≤ 12 **UND** Tag `KindA` vorhanden!).

2. **Live-Test 2a — Serien-Vererbung in Emby `4.9.5.0` (von Alex live getestet):**
   - Sobald das Kinder-Tag **auf der Serie selbst** eingetragen wurde, war für das Kinderprofil sofort **die gesamte Serie (inkl. Staffeln und Folgen)** sichtbar!
   - Offener Sonderfall von Alex benannt (durch Emby-Profil oben klar einzuordnen): Was passiert, wenn innerhalb einer Serie einzelne Episoden FSK 16 tragen? Durch den eingestellten UND-Modus (`sowohl Bewertung als auch Tag`) filtert Emby eine FSK-16-Episode über ihre eigene FSK-Bewertung heraus — ein zusätzliches Staffel-/Folgen-Tag würde das weder umgehen noch ist es für die normale Sichtbarkeit der Serie nötig.

3. **Live-Test 2b — NFO-Rescan, Emby-NFO-Saver & Emby-TagService-API (live auf Alex' Emby `4.9.5.0` verifiziert, Test-Film danach 100 % byte-identisch wiederhergestellt!):**
   - **Bibliotheks-NFO-Einstellungen auf dem NAS (`GET /emby/Library/VirtualFolders`):**
     - `Filme`: `MetadataSavers = ['Nfo']` (Emby schreibt Änderungen sofort in die Film-`.nfo` zurück!)
     - `Dokus`: `MetadataSavers = ['Nfo']`
     - `Serien`: `MetadataSavers = []` (Emby speichert Änderungen an Serien **nicht** in `tvshow.nfo` zurück!)
     - `Kollektionen`: `MetadataSavers = []`
   - **Gezielte TagService-API live bestätigt (`Emby 4.9.5.0`):**
     - `POST /emby/Items/{Id}/Tags/Add` mit `{"Tags": [{"Name": "mw-test-emby"}]}` → **HTTP 204**, Tag sofort in `TagItems` sichtbar, alle anderen Tags bleiben unangetastet, und bei `Filme` (`Savers=['Nfo']`) hat Emby `<tag>mw-test-emby</tag>` **sofort selbst in die `.nfo` geschrieben**!
     - `POST /emby/Items/{Id}/Tags/Delete` mit `{"Tags": [{"Name": "..."}]}` → **HTTP 204**, entfernt gezielt **nur** die genannten Tags.
   - **KRITISCHER BEFUND — Nur `.nfo` auf Platte ändern reicht bei bestehenden Emby-Einträgen NICHT (und wird bei FullRefresh sogar rückwärts überschrieben!):**
     - Test-Ausgangslage: Emby-DB hatte `mw-test-emby`; auf der Platte wurde eine `.nfo` geschrieben, die nur `<tag>mw-test-nfo</tag>` enthielt (mit neuerer `mtime`).
     - `POST /emby/Items/{Id}/Refresh?MetadataRefreshMode=Default&ReplaceAllMetadata=false` → Emby-DB behielt nur `mw-test-emby`, `<tag>mw-test-nfo</tag>` wurde **nicht** übernommen.
     - `POST /emby/Library/Media/Updated` (mit Emby-NFO-Pfad, `UpdateType: Modified`, 5 s gewartet) → Emby-DB behielt nur `mw-test-emby`, `<tag>mw-test-nfo</tag>` wurde **nicht** übernommen.
     - `POST /emby/Items/{Id}/Refresh?MetadataRefreshMode=FullRefresh&ReplaceAllMetadata=false` → **Emby hat die `.nfo` auf der Platte mit dem Emby-DB-Stand (`mw-test-emby`) überschrieben und `<tag>mw-test-nfo</tag>` aus der `.nfo` gelöscht!**
   - **Architektur-Konsequenz für das Team:**
     - **Neu-Importe (Wizard/Transfer, vor Emby-Erstindexierung):** `<tag>` direkt in die neue `movie.nfo`/`tvshow.nfo` schreiben + optionaler `Tags/Add`-Nachlauf via `emby_pending` (für bestehende Serien, bei denen Emby die Serie bereits kennt!).
     - **Bestehende NAS-Titel (Bulk-Lauf & nachträgliche Änderungen):** Primär über Emby `POST /Items/{Id}/Tags/Add` und `POST /Items/{Id}/Tags/Delete` synchronisieren (sofort wirksam, 100 % erhaltend für alle fremden/manuellen Tags in Emby!) **plus** sicheres, additives `<tag>`-Nachführen in der `.nfo` (insbesondere für `Serien`, wo Emby `MetadataSavers = []` hat, sowie als dauerhafte Offline-Sicherung / für Emby-Offline-Betrieb).
   - **Zusätzlicher Ist-Stand von Alex' NAS-Kategorien (`settings.json`):**
     - Aktuelle Kategorien: `Filme` (`/Filme`), `Serien` (`/Serien`), `Einzel-Dokus` (`/Dokus/Einzelne Dokus`), `Doku-Serien` (`/Dokus/Doku-Serien`), `Filme 3D` (`/Filme 3D`), `Sonstiges` (`""`) — eine Kategorie `Kinder` ist derzeit noch nicht angelegt, sondern ein geplanter Anwendungsfall von Alex.

---

## Auftrag für Abschluss & Synthese

1. Konsultiere jetzt gezielt `produktberater`, `scout`, `grafiker` und `advocatus` mit diesen neuen, verifizierten Fakten & Screenshots.
2. Führe danach den **Welle-2-Stresstest** (anonymisiertes Pre-Mortem `Vorschlag A` vs. `Vorschlag B` durch `advocatus`) durch.
3. Schreibe das vollständige Ergebnis nach `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/synthese.md` inkl. aller Pflichtabschnitte (Rollen-Kernaussagen, Stresstest-Ergebnis, Dissens, MVP vs. Ausbaustufen, `(a)` max. 3–4 Alex-Entscheidungen, `(b)` Code-Prüfhinweise, Lizenzhinweis, Executive Recommendation).
