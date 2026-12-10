# Rohoutput: produktberater — ROADMAP #113 Sammlungen Stufe 2 (Briefing 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Briefing-Runde `2026-12-10-sammlungen-113-briefing` (Modus `briefing`, ohne plan-reviewer). Faktenbasis: `marktrecherche.md` im selben Ordner; FP1-Leitplanken von Alex (1A, Ansatz A, Pfad-Mapping).

---

# Gutachten — `produktberater` | Session `2026-12-10-sammlungen-113-briefing`

---

## Kernthesen

**1. Der vorgeschlagene E1/E2-Schnitt ist nutzerseitig richtig — aber E1 braucht ein minimales „Sichtbar-Milestone".** E1 rein als Backend ist architektonisch sauber, aber Alex sieht in E1 allein *nichts* im Browser. Der Verbindungstest-Endpunkt gehört als Backend in E1, aber ein winziger Frontend-Anhänger (Einstellungsblock mit URL + Key + „Verbindung testen"-Button) sollte *ebenfalls* in E1, damit Alex nach E1 einen echten Handtest gegen sein NAS fahren kann — nicht nur `curl`. Das verschiebt ~150 Zeilen HTML/JS von E2 nach E1, hält aber die Review-Kette lebendig: E1 = „Emby antwortet, Badges funktionieren, Pending-Datei entsteht", E2 = „alles komfortabel im Dialog".

**2. Lösch-Verhalten: Checkbox „Sammlung auch in Emby löschen" mit Standard AUS.** Datenverlust-Risiko ist asymmetrisch — ein versehentlich in Emby gelöschtes BoxSet ist schwerer zu rekonstruieren als ein verwaistes lokales Profil. Alex hat 4–6 reale Sammlungen in Emby, die teilweise manuell gepflegt sind; „nur entkoppeln" ist immer sicher.

**3. Bestands-Import mit optionalem Cover-Import — ja, aber als Checkbox pro Zeile, nicht als Automatik.** Alex' 4–6 Emby-Sammlungen haben vermutlich bereits Cover; sie beim Import mitzunehmen spart ihm reale Arbeit. Aber: niemals still überschreiben — lokale Profile, die bereits ein Cover haben, müssen explizit bestätigt werden.

**4. Pending-Store: alle 5 Operationen (assign_item, remove_item, sync_metadata, push_artwork, delete_collection), kein Auto-Retry, kein Hintergrund-Daemon.** „Jetzt mit Emby abgleichen" + best-effort nach Transfer reicht. Auto-Retry würde die „Nie"-Liste aus #112 berühren (Hintergrund-Daemon) und ist für einen Solo-Kurator unnötig.

---

## Stellungnahmen zu den Einzelfragen

### Q1 — Etappen-Schnitt

**Empfehlung:** E1/E2-Layer-Schnitt beibehalten, **aber** den Emby-Einstellungsblock (URL, API-Key, Pfad-Präfix, „Verbindung testen") *noch in E1* liefern — nicht erst in E2.

**Begründung:**
- E1 ohne jedes UI-Signal bedeutet: Alex reviewt 4–6 Hauptschritte Backend-Code „auf Verdacht", kann aber erst in E2 sehen, ob der Connector wirklich gegen sein NAS funktioniert. Das ist verschwendete Review-Kapazität am Engpass.
- Der Einstellungsblock ist klein (~150 Zeilen HTML + ~80 Zeilen JS: Input-Felder, „Verbindung testen"-Button, Ergebnis-Anzeige Servername/Version/Bibliothekspfade). Er nutzt *nur* den E1-Endpunkt `POST /api/collections/emby/test` und braucht weder Cover-Upload noch Import-Dialog.
- Diff-Budget: E1 wächst um ~10 KB, E2 schrumpft entsprechend — beide bleiben unter 80 KB.

**Was in E1 bleibt (Backend + minimaler UI-Anhänger):**
- Sicherheits-HTTP-Client (LAN-Whitelist, DNS-Rebinding, Socket-Pinning, Redirect-Politik)
- `EmbyConnector` (health_check, create/update/delete BoxSet, add/remove members, push artwork)
- `.env`-Integration (`EMBY_API_URL`, `EMBY_API_KEY`) + Settings-Maske + Persistenz-Helfer
- `data/emby_pending.json` (atomarer Reader/Writer)
- `data/collections/artwork/` (lokale Bildpersistenz, UUID-getauft, JPEG-Re-Encode)
- REST-Endpunkte: `test`, `sync`, `import-preview`, `import-apply`, `artwork-upload`, `artwork-delete`
- `processor.py`-Hooks (`POST /Library/Media/Updated` im Success-Branch, Pending-Eintrag bei Fehler)
- `API.md`-Update
- Backend-Tests `tests/test_roadmap_113_e1_emby_connector.py`
- **Neu:** Emby-Einstellungsblock in `index.html` + JS (URL/Key/Pfad-Präfix + „Verbindung testen" + Ergebnis-Anzeige)

**Was in E2 bleibt (Frontend-Komfort):**
- Status-Badges (`local`/`pending`/`synced`/`conflict`) im Verwaltungsdialog + Chip-Anzeige
- „Jetzt mit Emby abgleichen"-Button + Fortschrittsanzeige
- Cover/Backdrop-Upload mit Vorschau, Entfernen-Button, Base64-Push-Trigger
- Import-Konfliktdialog (2-stufig: Preview-Tabelle → Apply mit Checkboxen)
- 5-Theme-Kontrastprüfung (WCAG AA) + Cache-Buster für Cover-Bilder
- Frontend-Tests
- `ROADMAP.md`-Update

**Trade-off:** Der UI-Anhänger in E1 bedeutet, dass E1 nicht mehr „rein Backend" ist — aber er macht E1 *reviewbar*. Ohne ihn müsste Alex entweder blind vertrauen oder `curl`-Skripte schreiben. Alternative (reiner Layer-Schnitt ohne UI in E1) verworfen: der Aufpreis ist minimal, der Review-Gewinn ist erheblich.

**Alternative Schnitte geprüft und verworfen:**
- *Feature-Schnitt (E1a: Connection+Health, E1b: Sync+Import+Artwork):* erzeugt eine zusätzliche Merge-Fuge, die Pending-Datei müsste in E1a als leere Hülle angelegt und in E1b befüllt werden — unnötige Komplexität für 2 Etappen.
- *Artwork komplett in E2:* verworfen, weil das Backend die Bilder validieren, persistieren und an Emby pushen muss — die Frontend-UI ist nur der Upload-Trigger. Eine Trennung „Backend speichert, Frontend zeigt" *innerhalb* einer Etappe ist natürlich, aber *zwischen* Etappen wäre es ein künstlicher Bruch.
- *Import komplett in E2:* verworfen, weil der Preview-Endpunkt Backend-Logik ist (Emby-API abrufen, klassifizieren) und der Apply-Endpunkt Profile schreibt — beides E1.

---

### Q2 — Lösch-Verhalten

**Empfehlung:** Checkbox **„Sammlung auch in Emby löschen (Medien bleiben erhalten)"** mit **Standard AUS**.

**Begründung aus Alltagsnutzen + Datenverlust-Risiko:**
- **Asymmetrisches Risiko:** Ein in Emby gelöschtes BoxSet ist *weg* — die Mitgliedsfilme bleiben zwar erhalten, aber die Sammlungszuordnung, das Overview, das Cover und die `ProviderIds.Tmdb` sind verloren. Ein lokal entkoppeltes Profil hingegen ist *noch da* und kann jederzeit neu verknüpft werden.
- **Alex' Realität:** Er hat 4–6 Sammlungen in Emby, teilweise manuell gepflegt (z. B. „Doku - Es war einmal..." als Serien-Sammlung). Wenn er lokal ein Profil löscht, das mit einer dieser Sammlungen verknüpft ist, *weiß das Medienwerkzeug nicht*, ob Emby noch manuell hinzugefügte Mitglieder hat, die lokal nicht getrackt sind.
- **Standard AUS** bedeutet: „Löschen" im Medienwerkzeug = lokale Profil-Datei weg + `emby_id` im Profil war gesetzt → Connector ruft `DELETE /emby/Items/{Id}` **nur wenn Checkbox an**. Standardmäßig wird nur lokal gelöscht und der Emby-Eintrag bleibt unberührt.
- **Harte Invariante bleibt:** Vor jedem `DELETE /emby/Items/{Id}` zwingend `GET` + `Type == "BoxSet"`-Prüfung (bereits im Faktenpaket verankert).

**UI-Ablauf:**
1. Alex klickt „Löschen" im Verwaltungsdialog.
2. `<dialog>` fragt: „Sammlung ‚Weihnachten' lokal löschen?" + Checkbox „☐ Auch in Emby löschen (Medien bleiben erhalten)".
3. Bestätigung mit Profilname-Eingabe (bestehendes Muster aus `#collections-manage-dialog`).
4. Backend: lokale Profil-Datei löschen. Falls Checkbox an: `DELETE /emby/Items/{emby_id}` nach `Type=="BoxSet"`-Verifikation.

**Trade-off:** „Standard AUS" bedeutet, dass verwaiste BoxSets in Emby entstehen können, wenn Alex vergisst, die Checkbox zu setzen. Das ist *gewollt* — ein verwaistes BoxSet in Emby ist mit einem Klick in der Emby-UI gelöscht, aber ein versehentlich gelöschtes BoxSet ist nicht rekonstruierbar. Die Alternative „Standard AN" hätte das höhere Schadenspotenzial.

**Verworfene Alternativen:**
- *Immer mitlöschen:* zu aggressiv, Datenverlust-Risiko.
- *Nie mitlöschen (nur entkoppeln):* hinterlässt systematisch verwaiste BoxSets; Alex müsste manuell in Emby aufräumen. Die Checkbox-Lösung gibt ihm die Wahl pro Fall.

---

### Q3 — Bestands-Import

**Empfehlung:** 2-stufiger Import (Preview → Apply) mit **optionalem Cover-Import pro Zeile** (Checkbox), Namenskonflikt-Auflösung wie im Faktenpaket beschrieben, **kein** stilles Überschreiben.

**Cover-Import — ja, als Option:**
- Alex hat 4–6 reale Sammlungen in Emby, davon mindestens einige mit Cover (Emby zeigt BoxSet-Poster in der UI). Wenn er diese importiert, wäre es ärgerlich, die Cover manuell neu hochladen zu müssen.
- **Implementierung:** Preview-Tabelle zeigt pro Emby-BoxSet: Name, Klassifikation (new/linked/conflict), Miniatur-Vorschau des Emby-Covers (via `GET /emby/Items/{Id}/Images/Primary`), Checkbox „Cover übernehmen". Standard: Checkbox AN bei `new`, AUS bei `linked`/`conflict` (weil lokale Profile bei `linked`/`conflict` bereits eigene Cover haben könnten).
- **Technischer Ablauf:** Backend lädt das Emby-Bild, leitet es durch `decode_and_validate_uploaded_image` + `reencode_artwork_to_jpeg` (bestehende Pipeline), speichert es unter `data/collections/artwork/{uuid}.jpg`, setzt `cover_artwork_id` im Profil.
- **Kosten:** ~40 Zeilen Backend (Download + Validierung + Persistenz), ~30 Zeilen Frontend (Checkbox + Miniatur in der Preview-Tabelle). Moderat, aber kein Bloat.

**Konfliktauflösung — bewährtes Muster:**
- `new`: standardmäßig angehakt, Import erzeugt lokales Profil + setzt `emby_id`.
- `linked` (gleiche `emby_id`): standardmäßig *nicht* angehakt (bereits verknüpft); optional „Metadaten aktualisieren" (Emby-Overview → lokale Beschreibung, falls lokal leer).
- `conflict` (gleicher Name `casefold` oder gleiche `tmdb_collection_id` ohne `emby_id`): **nie automatisch**. Preview zeigt beide Seiten (lokal vs. Emby), Alex wählt explizit: „Mit lokalem Profil verknüpfen (lokale Felder behalten, Emby-ID + fehlende Beschreibung/Cover ergänzen)" oder „Überspringen".
- **Harte Invariante:** Import schreibt *niemals* über ein bestehendes lokales Profil ohne explizite Bestätigung.

**Braucht Alex das überhaupt?** Ja — er hat mindestens 4–6 reale Sammlungen in Emby, die er sonst manuell im Medienwerkzeug nachbauen müsste. Der Import spart ihm ~30 Minuten Tipparbeit und stellt sicher, dass `emby_id` und lokale Profil-UUID von Anfang an korrekt verknüpft sind (statt nachträglich mühsam zuzuordnen).

**Trade-off:** Der optionale Cover-Import erhöht den E2-Umfang um ~70 Zeilen. Das ist vertretbar, weil es ein natürlicher Teil des Import-Flows ist (die Preview-Tabelle zeigt das Cover ohnehin als Miniatur an — die Checkbox ist nur ein „auch lokal speichern"-Toggle). Alternative (Cover separat nach dem Import hochladen) verworfen: unnötiger zweiter Arbeitsgang.

---

### Q4 — Nachreich-/Status-Lebenszyklus

**Empfehlung:** Alle 5 Operationen landen in `data/emby_pending.json`, Badges sind ehrlich für die Push-Richtung, **kein** Auto-Retry.

**Operationen in `data/emby_pending.json`:**

| Operation | Wann entsteht der Pending-Eintrag? | Was wird gespeichert? |
|---|---|---|
| `assign_item` | Transfer erfolgreich, aber `POST /Library/Media/Updated` oder `POST /Collections/{Id}/Items` fehlgeschlagen (Emby offline, Timeout) | `{op: "assign_item", profile_id, item_path, emby_item_id (falls bekannt), created_at, attempts: 0}` |
| `remove_item` | Item aus Sammlung entfernt (lokal), aber `DELETE /Collections/{Id}/Items` fehlgeschlagen | `{op: "remove_item", profile_id, item_path, emby_item_id}` |
| `sync_metadata` | Profil geändert (Name/Beschreibung/TMDb-ID), aber `POST /Items/{Id}` fehlgeschlagen | `{op: "sync_metadata", profile_id, fields: ["name", "description", "tmdb_collection_id"]}` |
| `push_artwork` | Cover/Backdrop hochgeladen, aber `POST /Items/{Id}/Images/Primary` fehlgeschlagen | `{op: "push_artwork", profile_id, image_type: "Primary"|"Backdrop", artwork_id}` |
| `delete_collection` | Lokales Profil gelöscht mit Checkbox „auch in Emby", aber `DELETE /Items/{Id}` fehlgeschlagen | `{op: "delete_collection", profile_id, emby_id}` |

**Badge-Ehrlichkeit:**
- `local`: Profil hat keine `emby_id`, wurde nie mit Emby verknüpft → **ehrlich** (Push-Richtung: nichts zu syncen).
- `pending`: Profil hat `emby_id`, aber `emby_pending.json` enthält Einträge für dieses Profil → **ehrlich** (Push-Richtung: es gibt offene Operationen).
- `synced`: Profil hat `emby_id`, `emby_pending.json` enthält *keine* Einträge für dieses Profil → **ehrlich in Push-Richtung** (wir haben alles erfolgreich gepusht). *Einschränkung:* Wenn Emby unabhängig geändert wurde (z. B. Alex hat das Cover in Emby manuell getauscht), weiß das Medienwerkzeug das nicht. Das ist *akzeptiert* — voll-bidirektionale Sync steht auf der „Nie"-Liste.
- `conflict`: Sync-Versuch ist fehlgeschlagen (z. B. `Type != "BoxSet"` bei DELETE, oder Emby hat die Sammlung zwischenzeitlich gelöscht) → **ehrlich** (etwas ist schiefgelaufen, manueller Eingriff nötig).

**Auto-Retry: nein.**
- Begründung 1: Die „Nie"-Liste aus #112 verbietet explizit den Hintergrund-Daemon.
- Begründung 2: Ein Solo-Kurator (Alex) braucht keinen automatischen Retry — er sieht das Badge „Ausstehend" und klickt „Jetzt mit Emby abgleichen", wenn er bereit ist.
- Begründung 3: Auto-Retry erfordert eine Scheduling-Infrastruktur (Intervall, Max-Versuche, Backoff, Fehler-Benachrichtigung), die für diesen Use-Case unverhältnismäßig ist.
- **Best-effort nach Transfer:** Die `processor.py`-Hooks versuchen den Sync *einmal* direkt nach dem Transfer. Bei Erfolg: Badge = `synced`. Bei Fehlschlag: Eintrag in `emby_pending.json`, Badge = `pending`. Der manuelle „Jetzt mit Emby abgleichen"-Button holt alle Pending-Einträge nach.

**„Jetzt mit Emby abgleichen" — Ablauf:**
1. Alex klickt den Button (im Verwaltungsdialog oder global in den Einstellungen).
2. Backend liest `emby_pending.json`, verarbeitet jeden Eintrag in Erstellungsreihenfolge.
3. Pro Eintrag: Versuch → bei Erfolg Eintrag entfernen, bei Fehlschlag `attempts` erhöhen und Eintrag behalten.
4. Ergebnis: „X von Y Operationen erfolgreich. Fehlgeschlagen: [Liste]."
5. Alex sieht die verbleibenden Pending-Einträge mit Badge „Konflikt" und kann einzeln entscheiden (erneut versuchen, Eintrag verwerfen, Problem in Emby manuell beheben).

**Trade-off:** Kein Auto-Retry bedeutet, dass Pending-Einträge *liegen bleiben*, bis Alex aktiv wird. Das ist *gewollt* — es entspricht der „Nie"-Liste und hält die Komplexität niedrig. Alternative (Auto-Retry mit max. 3 Versuchen im Worker-Intervall) verworfen: berührt die „Nie"-Liste und erzeugt eine implizite Hintergrundaktivität, die Alex nicht kontrolliert.

---

## Scope-Wächter-Urteil

### MVP (muss in #113 rein)

| Bereich | Umfang | Begründung |
|---|---|---|
| Sicherheits-HTTP-Client | LAN-Whitelist, DNS-Rebinding, Socket-Pinning, Redirect-Politik, Token nur `.env` + Header | **sicherheits-frage** — nicht verhandelbar, von Alex in FP1 verbindlich entschieden (Option 1A) |
| EmbyConnector | health_check, create/update/delete BoxSet, add/remove members, push artwork | Kern der Emby-Anbindung; ohne das ist #113 wertlos |
| Settings-Integration | `EMBY_API_URL`, `EMBY_API_KEY` in `.env`, maskiert in `GET /api/settings`, Pfad-Präfix-Mapping | Von Alex in FP1 entschieden; Table Stake |
| `data/emby_pending.json` | atomarer Reader/Writer, 5 Operationstypen | Verlustfreier Async-Sync; ohne das wäre jeder Emby-Ausfall = Datenverlust |
| `data/collections/artwork/` | lokale Bildpersistenz (UUID-Dateinamen), JPEG-Re-Encode via bestehende Pipeline | Table Stake für Cover/Backdrop; ohne lokale Persistenz sind Cover „tot" wenn Emby offline ist |
| REST-Endpunkte | test, sync, import-preview, import-apply, artwork-upload, artwork-delete | API-Oberfläche für E2-Frontend |
| Processor-Hooks | `POST /Library/Media/Updated` nach Transfer, Pending-Eintrag bei Fehler | Timing-Lösung; von #112-Konsens gedeckt |
| Emby-Einstellungsblock (UI) | URL + Key + Pfad-Präfix + „Verbindung testen" + Ergebnis-Anzeige | **Review-Milestone für E1** — ohne das kann Alex E1 nicht handtesten |
| Status-Badges (UI) | `local`/`pending`/`synced`/`conflict` im Verwaltungsdialog | Table Stake; ohne Badges sieht Alex nicht, was synced ist |
| „Jetzt mit Emby abgleichen" (UI) | Button + Ergebnis-Anzeige | Einziger Mechanismus, Pending-Einträge aufzulösen (kein Auto-Retry) |
| Cover/Backdrop-Upload (UI) | Datei-Input + Vorschau + Entfernen + Push-Trigger | Table Stake aus #112-Konsens; von Alex in FP1 bestätigt (Ansatz A) |
| Import-Konfliktdialog (UI) | 2-stufig: Preview-Tabelle → Apply mit Checkboxen | Table Stake; von Alex in FP1 bestätigt (Ansatz A, „Aus Emby importieren…") |
| Lösch-Dialog mit Checkbox | „Sammlung auch in Emby löschen" (Standard AUS) | Datenverlust-Schutz; siehe Q2 |
| 5-Theme-Kontrast (UI) | WCAG AA für Badges, Buttons, Dialoge | Bestehendes Designsystem-Muster; muss mitgeliefert werden |
| API.md + Backend-Tests | Dokumentation + `tests/test_roadmap_113_e1_emby_connector.py` | Pflicht gemäß Hausregeln |

### Bewusst raus (ROADMAP-Folgepunkte oder Vision)

| Bereich | Wohin? | Begründung |
|---|---|---|
| Jellyfin-Connector | `ROADMAP.md` als Folgepunkt | Interface-Weiche ist vorbereitet (`MediaServerConnector`-Protocol), aber Implementierung ist ein eigenes Projekt; von Alex nicht angefordert |
| KI-Cover-Generierung | `ROADMAP #110` | Bereits als spätere Vision markiert; #113 liefert nur die `cover_artwork_id`-Schnittstelle |
| `collection.nfo`-Deckblatt | `ROADMAP.md` als Folgepunkt | NFO-`<set>` reicht für Emby; ein zusätzliches `collection.nfo` pro Sammlungsordner ist ein Komfort-Feature, kein MVP |
| Emby-Import-Ausbau (Mitglieder-Ebene) | `ROADMAP.md` als Folgepunkt | #113 importiert BoxSets als Ganzes; ein detaillierter Mitglieder-Import (inkl. Pfad-Zuordnung) ist ein eigener Scope |
| Sync-Protokoll / Verlauf | `ROADMAP.md` als Folgepunkt | `emby_pending.json` ist transient (erfolgreiche Einträge werden gelöscht); ein historisches Sync-Protokoll wäre nett, aber nicht MVP |
| Emby-URL-Validierung mit Auto-Erkennung (z. B. „http://emby.local:8096" automatisch erkennen) | `ROADMAP.md` | Alex trägt die URL manuell ein; Auto-Erkennung ist Komfort, kein MVP |

### „Nie"-Liste (aus #112-Synthese §2.4, bekräftigt)

- Voll bidirektionale Sync (Medienwerkzeug ↔ Emby als gleichberechtigte Quellen)
- Emby C#-Plugin
- Smart Collections (Regel-Engines)
- Multi-Server-Mehrzahl
- Browser-Cropper für Cover
- Hintergrund-Daemon / Auto-Retry
- CSV/YAML-Import-Export
- Staffeln-Sammel-Vererbung
- Cloud-Profil-Sync

---

## Zeitschätzung

### Etappe 1 (Backend + Emby-Einstellungsblock)

| Anteil | Schätzung | Begründung |
|---|---|---|
| **KI-Umsetzung** | ~5–7 Hauptschritte | Sicherheits-HTTP-Client (~1 Schritt), EmbyConnector (~1 Schritt), Settings/.env (~0.5 Schritt), `emby_pending.json` (~0.5 Schritt), Artwork-Persistenz (~0.5 Schritt), REST-Endpunkte (~1 Schritt), Processor-Hooks (~0.5 Schritt), Einstellungsblock-UI (~0.5 Schritt), API.md + Tests (~1 Schritt) |
| **Alex-Engpass** | ~3–4 h | Sicherheits-Review des HTTP-Clients (LAN-Whitelist, DNS-Rebinding — das ist der kritischste Teil), Handtest „Verbindung testen" gegen NAS, Review der Pending-Datei-Logik, API.md-Review, Backend-Test-Review |

### Etappe 2 (Frontend-Komfort)

| Anteil | Schätzung | Begründung |
|---|---|---|
| **KI-Umsetzung** | ~4–5 Hauptschritte | Status-Badges (~0.5 Schritt), „Jetzt mit Emby abgleichen" (~0.5 Schritt), Cover/Backdrop-Upload + Vorschau (~1 Schritt), Import-Konfliktdialog (~1 Schritt), Lösch-Dialog mit Checkbox (~0.5 Schritt), 5-Theme-Kontrast + Cache-Buster (~0.5 Schritt), Frontend-Tests + ROADMAP-Update (~0.5 Schritt) |
| **Alex-Engpass** | ~3–4 h | UI-Handtest aller 5 Themes, Import-Handtest gegen NAS (mindestens 4–6 reale Sammlungen), Cover-Upload-Handtest, Lösch-Handtest, Review der Konfliktauflösung, ROADMAP-Update prüfen |

### Gesamt

| | Schätzung |
|---|---|
| **KI-Umsetzung (beide Etappen)** | ~9–12 Hauptschritte |
| **Alex-Engpass (beide Etappen)** | ~6–8 h (Review + Handtest + NAS-Abnahme) |
| **Kalenderdauer (bei ~1 Session/Tag)** | ~2–3 Werktage (KI-Umsetzung E1 → Alex-Review E1 → KI-Umsetzung E2 → Alex-Review E2 → NAS-Live-Abnahme) |

**Hinweis zum Engpass:** Die KI-Umsetzung ist nicht der Flaschenhals. Alex' Review-Zeit (insbesondere der Sicherheits-Review des HTTP-Clients und der NAS-Live-Handtest) bestimmt die Kalenderdauer. Empfehlung: E1-Sicherheits-Review als *eigene Session* einplanen, nicht nebenbei.

---

## Offener Informationsbedarf (nur Alex kann entscheiden)

### FP2-Entscheidung 1 — Lösch-Standard

**Frage:** Soll die Checkbox „Sammlung auch in Emby löschen" standardmäßig **AUS** (Empfehlung) oder **AN** sein?

**Executive Recommendation:**
1. **Empfehlung:** Standard AUS.
2. **Begründung:** Datenverlust-Risiko ist asymmetrisch — ein in Emby gelöschtes BoxSet ist schwerer zu rekonstruieren als ein verwaistes lokales Profil. Alex' 4–6 reale Emby-Sammlungen sind teilweise manuell gepflegt; „nur entkoppeln" ist immer sicher.
3. **Trade-off/Risiko:** Verwaiste BoxSets in Emby können entstehen, wenn Alex vergisst, die Checkbox zu setzen. Ein verwaistes BoxSet ist in Emby mit einem Klick gelöscht; ein versehentlich gelöschtes BoxSet ist nicht rekonstruierbar.
4. **Alex-Entscheidung:** Standard AUS oder AN?

### FP2-Entscheidung 2 — Cover-Import beim Bestands-Import

**Frage:** Sollen beim „Aus Emby importieren" vorhandene Emby-Cover optional als lokale Profil-Vorschau übernommen werden (Empfehlung: ja, Checkbox pro Zeile)?

**Executive Recommendation:**
1. **Empfehlung:** Ja, optionale Checkbox pro Zeile (Standard AN bei `new`, AUS bei `linked`/`conflict`).
2. **Begründung:** Alex' 4–6 Emby-Sammlungen haben vermutlich bereits Cover; sie beim Import mitzunehmen spart ~30 Minuten manuelles Nachuploaden. Die Checkbox verhindert, dass bestehende lokale Cover still überschrieben werden.
3. **Trade-off/Risiko:** +70 Zeilen Code in E2 (Preview-Tabelle mit Miniatur + Checkbox + Download/Validierung/Persistenz). Kein Sicherheitsrisiko (bild durchläuft bestehende Validierungspipeline).
4. **Alex-Entscheidung:** Cover-Import als Option (ja) oder weglassen (nein)?

### FP2-Entscheidung 3 — Pfad-Präfix: bekannt oder unbekannt?

**Frage:** Alex hat im Faktenpaket geschrieben: „ich glaube die pfade weichen ab aber weiß es nicht genau." — Weiß Alex *jetzt*, ob die Emby-Bibliothekspfade auf dem NAS von `/media` (Docker-Container-Mount) abweichen? Falls ja: welches Präfix?

**Executive Recommendation:**
1. **Empfehlung:** Die Pfad-Präfix-Felder in den Einstellungen (`emby_local_path_prefix`, `emby_remote_path_prefix`) als **optionale Felder** anlegen, die im Normalfall leer bleiben. Der Verbindungstest zeigt die von Emby gemeldeten Bibliotheks-Wurzelpfade an — wenn Alex dort `/volume1/media/...` statt `/media/...` sieht, trägt er das Präfix ein.
2. **Begründung:** Das Feld *muss* existieren (sonst funktioniert die Item-Auflösung nicht), aber es muss nicht vorausgefüllt werden. Der Verbindungstest liefert die Information, die Alex braucht, um das Feld zu befüllen.
3. **Trade-off/Risiko:** Wenn Alex das Präfix *nie* einträgt und die Pfade weichen ab, schlägt die Item-Auflösung fehl (Fallback über ProviderIds Tmdb/Tvdb/Imdb fängt den häufigsten Fall ab). Kein Datenverlust, nur Komfort-Einschränkung.
4. **Alex-Entscheidung:** Weißt du *jetzt*, ob die Pfade abweichen? Falls ja: welches Präfix? Falls nein: Verbindungstest in E1 wird es zeigen, Felder bleiben vorerst leer.

### FP2-Entscheidung 4 — Emby-Version und `ImportCollections`-Schalter

**Frage:** Welche Emby-Version läuft auf dem NAS, und ist „Sammlungsinformationen importieren" (`ImportCollections`) aktiv? (Diese Frage wurde in #112 Synthese §5.3 als D7 gestellt und ist teilweise im Faktenpaket beantwortet: Emby 4.8/4.9 wird als API-Referenz genannt, aber der `ImportCollections`-Schalter ist nicht verifiziert.)

**Executive Recommendation:**
1. **Empfehlung:** Alex prüft das einmalig in der Emby-Web-UI (Einstellungen → Bibliotheken → [Film-Bibliothek] → „Sammlungsinformationen importieren").
2. **Begründung:** Wenn `ImportCollections` AN ist, scannt Emby bestehende `<set>`-Blöcke in NFOs und legt BoxSets an — das bedeutet, dass die 1-Titel-Sammlungen aus #112 (`Doku - Afrika`, `Doku - Tiere`) *nicht* als BoxSet in Emby erscheinen (weil `MinCollectionItems=2`), aber alle Sammlungen mit ≥2 Titeln *schon*. Das beeinflusst, wie viele `conflict`-Einträge beim Bestands-Import auftauchen.
3. **Trade-off/Risiko:** Die Information ändert nichts an der Architektur, aber sie hilft, den Import-Handtest realistisch einzuschätzen.
4. **Alex-Entscheidung:** `ImportCollections` AN oder AUS? (Falls unbekannt: kein Blocker, der Import-Handtest in E2 wird es zeigen.)

---

*Ende des Gutachtens. Die vier FP2-Entscheidungen sind die einzigen offenen Punkte, die vor dem Briefing/A2-Lauf geklärt sein müssen. Alle anderen Fragen sind durch das Faktenpaket und die #112-Synthese gedeckt.*
