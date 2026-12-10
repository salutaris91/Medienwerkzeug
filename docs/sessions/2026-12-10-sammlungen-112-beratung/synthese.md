# Synthese — Kreativteam-Beratung `ROADMAP #112`: Sammlungen & Sammlungs-Profile (Film, Einzeldoku, Serie/Doku-Serie)

> **Session:** 2026-12-10, Modus `beratung` (Kurzberatung, kein Briefing/ADR, kein plan-reviewer).
> **Konsultierte Rollen:** `produktberater`, `grafiker`, `advocatus`, `scout` — ungekürzte Rohoutputs in diesem Ordner (`produktberater.md`, `grafiker.md`, `advocatus.md`, `scout.md`), Faktenbasis `marktrecherche.md`.
> **Auftragsgemäß ergebnisoffen beantwortet:** „Welches Wie ist das beste?“ — Architektur, Datenmodell, Etappen-Schnitt.
> **Status:** Empfehlung an Alex, **keine** Umsetzungsfreigabe. Entscheidungen trifft ausschließlich Alex (Abschnitt 5).

---

## 1. Kernthesen je Rolle

### [produktberater]
- NFO-`<set>` ist das unverzichtbare Fundament; die Emby-API ist nur ein optionaler Beschleuniger, der ohne NFO-Fundament wertlos ist.
- Sammlungs-Profile sind wiederverwendbare Namens-Container (Name, Beschreibung, TMDb-ID, später Bilder) — keine Regel-Engines.
- Mehrfachzugehörigkeit (0/n) ist Pflicht, weil Emby sie nativ unterstützt und künstliche 0/1-Limits den Nutzer bestrafen.
- TMDb `belongs_to_collection` nur als 1-Klick-Vorschlag — die Radarr/Emby-Lehre „Sammlungs-Müll bei Auto-Übernahme“ gilt.
- Der Filmreihen-Queue (#104/#105, `loadQueueItemAt()` Z. 4100 setzt bisher nur `{title, year, plot, fsk, genres}`) ist der natürliche, fast gratis Träger für Sammlungs-Carry-Over.
- Zwei Etappen optimal (Etappe 1 NFO+Profile+UI, Etappe 2 Emby-API); drei wären Overkill. Cover/Backdrop gehören zwingend in Etappe 2, weil sie in Etappe 1 in Emby „tot“ wären.

### [grafiker]
- Ein Sammlungs-Feldblock im gemeinsamen `renderNfoEditor` erschlägt drei der vier Einstiege (Film Schritt 2, Doku Schritt 2, NFO-Agent); nur die Serien-Ansicht braucht ein separates, optisch identisches Feld.
- Chip-basiertes Multi-Select mit integriertem „+ Neue Sammlung…“ statt `<select multiple>` (Exklusivitäts-Suggestion, schlechte Mobile-UX).
- Sammlungs-Verwaltung als **natives `<dialog>` nach `paths-clean-dialog`-Muster (#107)** — bewusst NICHT als Kopie des Legacy-`#modal-profiles` (Inline-Styles, kein Fokus-Trap, kein `aria-labelledby`).
- TMDb-Vorschlag als einzeiliger Info-Banner mit explizitem „Übernehmen“-Button; Schritt 4 (Übersicht) bleibt read-only.
- Kein eigener Crop-Dialog (Emby skaliert beim API-Upload selbst); Cover/Backdrop gehören in die Verwaltung, nicht in den schlanken Inline-Neuanlage-Dialog.
- Konkrete HTML-/Token-Skizzen geliefert (Block a–d inkl. Sync-Badge-Farben mit WCAG-AA-Kontrastnachweis über die 5 Themes).

### [advocatus]
- **Fünf kritische Risiken (K1–K5):** SSRF über nutzerkonfigurierte Emby-URL, Token-Leak-Pfade, NFO-Race Emby `BaseNfoSaver` ↔ Medienwerkzeug, fehlende Mehrfach-`<set>`-Semantik in `patch_nfo_fields` (verifiziert: `_replace_or_insert_single`/`_remove_single_tag` werfen bei `len(matches) > 1` hart `ValueError` — kein „Feld ergänzen“, sondern neuer Multi-Value-Handler), stiller Datenverlust durch die Timing-Falle.
- V3-Hybrid ist die **einzige** Variante, die den Nutzerwunsch erfüllt — aber nur mit drei Pflichtbedingungen: NFO-Besitzregel, Pending-Sync-Liste, vollständige Connector-Sicherheitsleitplanken (11-Punkte-Pflichtliste: Schema-Whitelist, DNS-Rebinding-Fixierung, Redirect-Politik, Timeout, kein POST-Blind-Retry, Token nur `.env`+Maskierung, kein Token in Logs, Base64-Upload-Limits, Rate-Limiting, GET+Merge statt blindem BaseItemDto-POST, kein Token im Browser).
- Pending-Store gehört in eine **eigene** `data/emby_pending.json` (Atomschreiber aus `persistence.py`), **nicht** in `sync_ledger.json` (Kopplung/Kollision mit Transfer-Pipeline).
- Bestandschwachstelle `api_profiles` (Z. 880–897: Path-Traversal möglich, kein Lock, kein atomares Schreiben) hat hohe Ansteckungsgefahr — Sammlungs-Profile dürfen das Muster nicht erben; Altlast als Tech-Schuld dokumentieren.
- Datenmodell-Fallen: UUID statt Name als Schlüssel (Umbenennen ohne Massen-NFO-Patch), `emby_item_id` nur als Cache (Reindex-Verfall), Reverse-Index Sammlung→NFO-Pfade fürs Löschen Pflicht, `<set>`-Patch nur auf `movie`/`tvshow`-Roots (nie `episodedetails`), `.bak`-Retention begrenzen.
- Benennt 5 offene Verifikationspunkte (siehe Abschnitt 5.3), die vor einem Briefing zu klären sind — bewusst nicht geraten.

### [scout]
- „Das Medienwerkzeug hat bereits 80 % der Sammlungs-Infrastruktur — es weiß es nur nicht“: `belongs_to_collection` wird bei TMDb schon geholt und ignoriert (1-Zeiler-Geschenk), `_replace_or_insert_genres` ist das Kopiermuster für einen `<set>`-Handler (~40 Zeilen), `_STAGED_ARTWORK_REGISTRY` (#108) trägt Sammlungs-Cover ohne neue Pipeline, `#modal-profiles` ist das CRUD-Kopiermuster, `artwork_validators.get_validator()` (Emby/Jellyfin/Plex-Factory) ist das vorgezeichnete Connector-Muster.
- Timing billigst lösen: Fire-and-Forget + Pending-Liste + `POST /Library/Media/Updated` im Success-Branch des Transfers; blockierendes Backoff-Polling verwerfen; NFO-Agent als Selbstheilung + Sync-Report im Queue-Ergebnis als Ergänzung.
- Jellyfin-Kompatibilität ist „ein 15-Zeiler, kein Projekt“, wenn jetzt ein `MediaServerConnector`-Interface (Protocol/ABC) gezeichnet wird — zusammen mit den Pflicht-Weichen im Datenmodell (`emby_id: null`, `sync_state`, `cover_artwork_id`/`backdrop_artwork_id`), damit Etappe 2/3 nicht umbauen muss.
- Unkonventioneller Vorschlag: Review-Schritt „Sammlung abschließen“ (`draft → review → published`) — macht aus dem Timing-Limit ein Kuratier-UX-Feature und Andockpunkt für #110.
- Klare „Nie“-Liste: voll bidirektionale Emby-Sync, Emby-C#-Plugin, Smart Collections, Multi-Server-Mehrzahl, Staffeln-Vererbung, Cloud-Profil-Sync.

---

## 2. Konsens im Team

### 2.1 Empfohlene Architektur: gestufter Hybrid (V3), Etappe 1 ohne Emby-API

Alle vier Rollen laufen auf **V3 Hybrid** zu — in der zeitlichen Entschärfung, dass **Etappe 1 komplett ohne Emby-API** auskommt:

- **Source of Truth** sind lokale Sammlungs-Profile (`data/collections/*.json`, gehärtet über `read_json_file`/`write_json_file` mit Lock + `.bak` aus `persistence.py` — **nicht** das `api_profiles`-Muster).
- **Persistenz bei den Dateien:** `<set [tmdbcolid]><name>…</name></set>` in `generate_movie_nfo` (Film + Einzeldoku), `generate_tvshow_nfo` (Serie/Doku-Serie) und als neuer Multi-Value-Handler in `patch_nfo_fields` (NFO-Agent, Bestand).
- **Emby-REST-API erst in Etappe 2** — sie ist alternativlos für: BoxSet ab 1 Item (`MinCollectionItems=2` umgehen), Serien-/gemischte Sammlungen, Sammlungs-`<overview>` (NFO-`<set>`-Overview wird von Emby verworfen), Cover 2:3 / Backdrop 16:9 (BoxSet-Artwork liegt zentral in Emby). [advocatus: V1 kann das strukturell nicht; V2 hat kein Offline-Netz — V3 nur mit den drei Pflichtbedingungen.]
- **Jellyfin-Option** wird durch ein dünnes `MediaServerConnector`-Interface (Factory-Muster analog `artwork_validators.get_validator()`, gesteuert über bestehendes `media_server`-Setting) zum Nulltarif mitvorbereitet, aber nicht versprochen. [scout]

### 2.2 Datenmodell (Konsens-Kern)

- Profilfelder Etappe 1: `id` (Schlüssel — UUID vs. Slug ist Dissens, siehe 3.1), `name` (Pflicht), `description` (optional, nur lokal; Emby-Overview erst Etappe 2), `tmdb_collection_id` (optional, für `tmdbcolid` + Vorschlagserkennung), `created_at`/`updated_at`.
- Vorreservierte Weichen (damit Etappe 2/3 nicht migriert): `emby_id` (nullable, nur Cache), `sync_state` (`local`/`pending`/`synced`/`conflict`), `cover_artwork_id`/`backdrop_artwork_id` (nullable, Referenz auf Staging/NAS), strukturierte Mitgliederliste `items[]` mit `{path, media_type, nfo_fingerprint}` (Reverse-Index fürs Löschen/Umbenennen). [scout Weichen + advocatus Reverse-Index/Cache-Regel]
- **Mehrfachzugehörigkeit 0/n** fachlich ja (Emby unterstützt mehrere `<set>` pro Item).
- **TMDb `belongs_to_collection`:** nur 1-Klick-Vorschlag (Banner/Chip), niemals Auto-Übernahme. [alle vier]
- **Filmreihen-Carry-Over:** beim 1. Film gewählte Sammlung reist automatisch zu Film 2..N mit, setzt aus, wenn der Nutzer manuell ändert. [produktberater + scout + grafiker (read-only-Infozeile im Queue-Kontext)]

### 2.3 UI-Konsens

- Sammlungs-Block im gemeinsamen `renderNfoEditor` (deckt Film Schritt 2, Doku Schritt 2, NFO-Agent ab) + gleiches Chip-Muster in der Serien-Ansicht unterhalb des Profil-Dropdowns; Übersicht-Schritt read-only; „+ Neue Sammlung…“ als natives `<dialog>` (paths-clean-Muster); Verwaltung als Dialog, **keine** eigene Hauptseite/kein Sidebar-Reiter. [grafiker, von produktberater im Grundsatz mitgetragen — Dialogform-Detail siehe Dissens 3.6]

### 2.4 Etappen-Schnitt (Konsens: 2 Umsetzungsetappen + Visionsetappe)

| Etappe | Inhalt | Akzeptanzkriterium (entlehnt [produktberater], verschärft um [advocatus]-Leitplanken) | Engpass-Mix |
|---|---|---|---|
| **1 — Lokal + NFO (MVP)** | Profile (gehärtet), `<set>`-Writer in `generate_movie_nfo`/`generate_tvshow_nfo`, Multi-Value-`<set>`-Handler in `patch_nfo_fields` (nur `movie`/`tvshow`), UI-Chips in allen 4 Einstiegen, „+ Neue Sammlung“-Dialog, Verwaltungsdialog, TMDb-1-Klick-Vorschlag, Filmreihen-Carry-Over, Datenmodell-Weichen für Etappe 2 | „Es prüft, dass eine neu angelegte Sammlung im Film-Assistent wählbar ist, die Film-NFO danach `<set tmdbcolid=…><name>…</name></set>` enthält, die Zuweisung im NFO-Agent nachträglich änderbar ist, bei einer 3-Film-Reihe die Sammlung ab Film 2 vorausgewählt reist — und Mehrfach-`<set>`-Blöcke bestehender NFOs beim Patchen byte-genau erhalten bleiben.“ | KI: ~3–5 Hauptschritte. Alex: Datenmodell-Freigabe, UI-Review, Handtest mit echtem Emby-Scan (~1–2 h) |
| **2 — Emby-API-Sync + Artwork** | `MediaServerConnector` (Emby), `POST /Library/Media/Updated` nach Transfer, Pending-Liste, BoxSet ab 1 Item, Overview, Cover 2:3 / Backdrop 16:9 (Base64-Upload), Sync-Status-Badges, optional „Aus Emby importieren“ | „Es prüft, dass ein frisch transferierter Film auch als 1-Titel-Sammlung sofort als BoxSet in Emby erscheint, ein hochgeladenes Sammlungs-Cover in Emby sichtbar wird und bei Emby-Unerreichbarkeit die Zuweisung sichtbar ‚pending‘ bleibt statt verloren zu gehen.“ | KI: ~4–6 Hauptschritte. Alex: **sicherheits-frage-Blocker VOR Start klären** (URL-Modell, Token), Live-Test gegen NAS (~2–3 h) |
| **3 — Vision (kein Commit)** | #110-KI-Artwork-Batch („alle Sammlungen ohne Cover generieren“), Jellyfin-Connector, Emby-Import-Ausbau, ggf. lokales `collection.nfo`-Deckblatt | — | nur Weichen sind in Etappe 1 vorreserviert |

- **Nie-Liste (Team-Konsens, verworfen):** Smart-Collection-Regel-Engines, Poster-Overlay-Banner, Emby-C#-Plugin, voll bidirektionale Sync, Multi-Server-Mehrzahl, CSV/YAML-Import-Export, eigener Crop-Dialog, Staffeln-Sammel-Vererbung.

---

## 3. Dokumentierter Dissens & verworfene Alternativen

Pflichtgemäß — das Team war **nicht** überall einig. Zu jedem Punkt steht die Auflösung als Entscheidungsvorschlag bereit; entschieden wird immer von Alex.

| # | Thema | Positionen | Auflösung / Empfehlung fürs Briefing |
|---|---|---|---|
| 3.1 | **Schlüssel: Slug vs. UUID** | [produktberater]: lesbarer Slug mit Validierung + Kollisionsprüfung, UUID „Overkill“. [advocatus]: UUID als Primary Key zwingend — Slug/Umbenennung = Massen-NFO-Patch + Kollisionsgefahr; Emby-ID nur Cache. | **Kompromißvorschlag:** interne UUID als Dateiname/Primary Key + sichtbarer, eindeutigkeitsgeprüfter `name`; optionaler Lesbarkeitsslug nur als Anzeigehilfe. Argument von [advocatus] wiegt, weil Umbenennen zum Alltagsfall gehört. **Alex entscheidet.** |
| 3.2 | **Mehrfach-Sammlungen im UI** | [produktberater]/[grafiker]/[advocatus]: volle Multi-Select-Chips (0/n). [scout]: technisch 0/n, aber UI auf „1 primär + optional weitere“ bremsen (kognitive Last). | Fachlich 0/n unstrittig; Streit nur über UI-Gewichtung. Empfehlung: Chips wie von [grafiker] skizziert (die Chip-Optik nimmt [scouts] Sorge teilweise vorweg, weil eine leere Zweit-Auswahl unauffällig bleibt). **Alex entscheidet.** |
| 3.3 | **Pending-Store-Lage** | [scout]: Pending im `sync_ledger.json`-Muster (bestehende Struktur mit Lock/Pfad-Einträgen). [advocatus]: **eigene** `data/emby_pending.json` — `sync_ledger.json` gehört der Transfer-Pipeline; Vermischung erzeugt Kopplung und Race-Probleme bei parallelen Workern. | [advocatus]-Trennung empfohlen (Muster darf kopiert werden, Datei nicht). Betrifft erst Etappe 2; als `design-frage` ins Briefing. |
| 3.4 | **NFO-Race (Emby `BaseNfoSaver` schreibt NFOs zurück)** | [advocatus]: **harter Blocker** — ohne Besitzregel (wer schreibt `<set>` final?) erzeugen zwei Schreiber stille Metadatenverluste bzw. Dauer-Fingerprint-Konflikte; stärkster Gegen-Einwand gegen naive V3. Andere Rollen: Risiko nicht explizit adressiert. | Übernahme als **Pflichtbedingung für Etappe 2** + verifizierbarer Vorab-Check: schreibt der Emby auf dem NAS NFOs tatsächlich zurück (Einstellung „NFO-Metadaten speichern“)? Bis zur Klärung gilt: Etappe 1 (nur Medienwerkzeug schreibt) ist vom Race nicht betroffen. **Alex-Info nötig** (Emby-Konfiguration) + `design-frage`. |
| 3.5 | **Review-Schritt „Sammlung abschließen“ (draft/review/published)** | [scout]: empfohlen — macht Timing-Limit zum Kuratier-Feature, natürlicher #110-Andockpunkt. [produktberater]-Logik (implizit): zusätzlicher Status = Komplexität; Pending-Liste löst das Technik-Problem bereits. [grafiker]/[advocatus]: nicht adressiert. | **Mittellinie:** Statusfeld `sync_state` wird in Etappe 1 ohnehin vorreserviert; ein bewusster „Jetzt zu Emby“-Abschließ-Button kann in Etappe 2 als schlanke Variante mitlaufen, die volle draft/review/published-Maschine ist **nicht** nötig. **Alex entscheidet über den Umfang.** |
| 3.6 | **Cover/Backdrop: Etappe 1 oder 2? / Verwaltungs-Dialogform** | [produktberater]: Upload erst Etappe 2, sonst „tote Datei“. [scout]: Browser-Upload schon Etappe 1 (→ Staging → NAS-Pfad). [grafiker]: lehnt `#modal-profiles`-Kopie ab, will natives `<dialog>` (paths-clean-Muster); [produktberater] wollte „Modal analog `#modal-profiles`“. | Cover: **lokale Hinterlegung + Vorschau schon Etappe 1 möglich** (v. a. für die Verwaltungs-Karten und #110-Vorbereitung), **Emby-Push erst Etappe 2** — so ist kein Bild „tot“, weil die Emby-Sichtbarkeit ehrlich als ausstehend gekennzeichnet wird ([grafiker] Status-Badge-Konzept). Dialogform: [grafiker] folgt dem neueren `<dialog>`-Best-Practice; beide einig „kein eigener Seiten-Reiter“. |
| 3.7 | **Import bestehender Emby-Sammlungen** | [grafiker]: nicht im MVP (Push statt Pull). [produktberater]: „Aus Emby importieren“ in Etappe 2. [scout]: Etappe 2/3. [advocatus]: nur mit Konflikt-Dialog (Namensraum-Kollision), nie stilles Mergen. | Konsens-Linie „nicht Etappe 1“. Ob Import überhaupt nötig ist, hängt vom realen Emby-Bestand ab — **Alex-Info nötig** (wie viele Sammlungen hat er bereits in Emby?). |
| — | **Verworfene Architektur-Alternativen (mit Grund)** | **V1 rein dateibasiert:** verworfen — erfüllt den Alex-Wunsch nicht (keine BoxSets ab 1 Item/Serien, keine Overview, kein Cover, da BoxSet zentral in Emby liegt [advocatus/produktberater]). **V2 rein Live-API:** verworfen — kein Offline-Fallback, volle SSRF-/Token-Fläche ohne Sicherheitsnetz, Timing-Verlust wäre endgültig [advocatus]. **V3 ohne Bedingungen:** verworfen — „Schlechteste aus beiden Welten“ (Doppel-Schreiber + Netzfläche) [advocatus, geprüfte Gegenposition]. **Emby-Plugin / Smart-Collections / Multi-Server / bidirektionaler Sync:** verworfen als Sackgassen [scout] bzw. Bloat [marktrecherche §2.4, produktberater]. | — |

---

## 4. Quellen, Referenzen & Lizenzen (Compliance)

- **Neue Drittbibliotheken: keine.** HTTP via Python-stdlib (`urllib.request`, PSF-Lizenz), XML via `xml.etree`/`re` (PSF), Bildvalidierung/-Re-Encode via vorhandenem `ffmpeg` + Staging-Store #108, JSON-Persistenz via vorhandenem `persistence.py`. Kein Lockfile-/Image-Neubau nötig. [marktrecherche §4, bestätigt durch alle Rollen]
- **Emby-Quellcode (`MediaBrowser/NfoMetadata`, C#):** nur als **Faktenreferenz** (Zeilenangaben in `marktrecherche.md`) ausgewertet — kein Code übernommen. Referenzdoku ohne Kopier-Anteil.
- **Referenzprodukte (tinyMediaManager, Kometa, Radarr/Sonarr, Emby/Jellyfin-Web-UI):** ausschließlich Pattern-Inspiration (TMDb-Vorschlag statt Auto, Inline-„+ Neue Sammlung“), kein Code/Asset übernommen.
- **Assets:** Sammlungs-Cover/Backdrops sind künftige **Eigen-Uploads von Alex**; Icons/Badges nutzen den bestehenden `lucide`-Bestand der UI (keine neuen Assets). **Offener Compliance-Punkt (angelegt, nicht neu):** die Bildlizenz von KI-generiertem #110-Artwork ist bei #110 selbst zu klären — für #112 nur als Referenzfeld (`cover_artwork_id`) vorgemerkt.
- **Divergenz-Risiko Jellyfin:** API-Ähnlichkeit ist im Dossier verifiziert, aber nicht für Emby 4.8/4.9 **und** Jellyfin parallel getestet — deshalb nur Interface-Weiche, kein Kompatibilitätsversprechen. [advocatus: „bewusst ausgeklammert“]

---

## 5. Executive Recommendation für Alex

### 5.1 Gesamt-Empfehlung

1. **Empfehlung:** `ROADMAP #112` als **gestuften Hybrid (V3)** festlegen: **Etappe 1 = rein lokal** (gehärtete Sammlungs-Profile + NFO-`<set>` für Film/Einzeldoku/Serie/Doku-Serie + Chip-UI in allen 4 Einstiegen + TMDb-1-Klick-Vorschlag + Filmreihen-Carry-Over + Datenmodell-Weichen für später). **Etappe 2 = Emby-Connector** (BoxSet ab 1 Item, Overview, Cover/Backdrop, Pending-Liste) — **getrennt freigeben** und erst nach Klärung der Sicherheits-Blocker starten.
2. **Kurzbegründung:** Alle vier Rollen konvergieren hierhin; Etappe 1 liefert ~80 % des Alltagsnutzens ohne jegliche Netzwerk-/Token-Angriffsfläche, ist in ~1–2 Stunden Alex-Review überschaubar und macht die Emby-API in Etappe 2 zum nachrüstbaren Bonus statt zum Risiko-Fundament.
3. **Trade-off/Risiko:** Etappe 1 allein zeigt Sammlungen in Emby erst ab 2 Titeln, ohne Serien-/gemischte BoxSets, ohne Overview/Cover (`MinCollectionItems`/`ImportCollections`-Grenze) und Emby kann bei aktivem NFO-Rückspielen mit ins NFO schreiben (Race, 3.4). Wer das sofort nicht ertragen will, müsste Etappe 2 mitdenken — dann aber um den Preis der vollen Connector-Sicherheitsdebatte jetzt.
4. **Reihenfolge-Pflicht (Vorrang der Eskalation):** Die Emby-Umsetzung (Etappe 2) ist eine **sicherheits-frage** (Token, LAN-Netzwerkzugriff, Nutzer-URL) — Empfehlung ist hier konsequent „Blocker zuerst mit Alex klären“ (5.2 Fragen D2/D3), **keine** Umsetzungsempfehlung, die sie überspringt. Etappe 1 ist davon nicht betroffen (rein lokal).

### 5.2 Konkrete Entscheidungen an Alex (vor dem Briefing)

| # | Entscheidung | Empfehlung (mit Restbegründung aus §1–3) |
|---|---|---|
| **D1** | Architektur: gestufter Hybrid V3 mit Etappe-1-ohne-API-Schnitt freigebig? | **Ja** — Team-Konsens §2.1. |
| **D2** | 🛑 `sicherheits-frage`: Emby-Erreichbarkeit im Connector — nur LAN/Tailscale (öffentliche URL blockieren/Verwarnung) und Token ausschließlich `.env` + Maskierung (analog TMDB/TVDB)? | **Ja, LAN/Tailscale-only + `.env`** [advocatus K1/K2, produktberater F7] — Klasse-C-Charakter, Einzel-Go von Alex. |
| **D3** | 🛑 `design-frage`/Blocker Etappe 2: NFO-Besitzregel gegen `BaseNfoSaver`-Rückkopie akzeptieren (Medienwerkzeug = Source of Truth, Emby-Rückschreiben prüfen/unterbinden oder Divergenz sichtbar tolerieren)? | **Ja, Besitzregel als Vorbedingung Etappe 2** [advocatus 3.4]; dafür braucht Alex nur die Antwort auf D7 (Emby-Einstellung). |
| **D4** | Schlüsselmodell: interne UUID + klarer `name` (advocatus) oder lesbarer Slug als Dateiname (produktberater)? | **UUID + name** — Umbenennen ohne Massen-NFO-Patch wiegt mehr als Dateinamen-Lesbarkeit (Dissens 3.1). |
| **D5** | Mehrfach-Sammlungen: 0/n mit Chip-Multi-Select (Konsens-Linie) oder scout-Bremse „1 primär + optional“? | **0/n mit Chips** [grafiker-Skizze]; scout-Einwand als UI-Gewichtungs-Hinweis notiert (Dissens 3.2). |
| **D6** | TMDb `belongs_to_collection`: 1-Klick-Vorschlag-Banner (ja/nein) und Filmreihen-Carry-Over automatisch mit Aussetzen bei manueller Änderung (ja/nein)? | **Beides ja** — Konsens aller Rollen; schützt vor Sammlungs-Müll und macht Reihen-Fälle 1-klickig. |
| **D7** | Info nur von Alex nötig: Welche Emby-Version läuft auf dem NAS, ist „Sammlungsinformationen importieren“ (`ImportCollections`) aktiv, und wie viele Sammlungen hat Alex bereits manuell in Emby angelegt? | Beantwortet, ob **Emby-Import** (Dissens 3.7) überhaupt Etappe-2-Nöte braucht und wie real das NFO-Race (D3) ist. |
| **D8** | Cover/Backdrop: lokale Hinterlegung + Vorschau schon in Etappe 1, Emby-Push in Etappe 2 (Auflösung 3.6) — oder komplett erst Etappe 2? | **Lokal ab Etappe 1** (nutzt #108-Staging, kein toter Upload, #110-Weiche), Emby-Sichtbarkeit ehrlich als „ausstehend“ gebadged. |
| **D9** | „Sammlung abschließen“-Review-Schritt (scout): volle draft/review/published-Maschine, schlanker „Jetzt zu Emby“-Button in Etappe 2, oder gar nicht? | **Schlanke Variante in Etappe 2** (Statusfeld ist ohnehin vorreserviert) — volle Maschine ist für ein Solo-Kuratorium Overkill (Dissens 3.5). |
| **D10** | Altlast `api_profiles` (Path-Traversal/kein Lock): nur als Tech-Schuld in `ROADMAP.md` dokumentieren oder Mini-Härtungsfix mit einplanen? | **Nur dokumentieren** [advocatus] — kein Scope-Upload von #112; neue Sammlungs-Profile bauen ohnehin gehärtet. |
| **D11** | Etappen-Freigabe-Prozess: Etappe 1 jetzt ins Briefing/Gate A2, Etappe 2 später als eigener Lauf? | **Ja, getrennt** — entspricht produktberater F4 und hält Etappe 2 hinter den D2/D3-Blockern. |

### 5.3 Verifikations-Checkliste vor dem Briefing (nicht blockierend für diese Beratung, aber Pflicht vor Etappen-Plan)

Aus [advocatus] „Offener Informationsbedarf“ — teils vom Aufrufer/Code recherierbar, teils nur Alex (D7):
1. Nutzt `tool_nfo_agent` (`processor.py` Z. 3484–3810) bereits `patch_nfo_fields` oder schreibt er NFOs direkt? → bestimmt, wo der `<set>`-Handler ansetzt.
2. Konkrete Struktur von `sync_ledger.json` → Abgrenzung des neuen Pending-Stores (Dissens 3.3).
3. Existiert bereits ein HTTP-/Emby-Client im Bestand (scout nennt `artwork_validators`-Factory als Muster-Anker) → bei Bestand separat zu auditieren.
4. Emby-Version + `ImportCollections`-Schalter auf dem NAS → Alex (D7).
5. Exakte `belongs_to_collection`-Parse-Stelle in `mw_metadata.py` (Faktenpaket Z. 1845 = TMDb-Request-URL; Lesestelle verifizieren) → nur für die Vorschlags-Implementierung relevant.

### 5.4 Zeitschätzung (KI vs. menschlicher Engpass, Hausregel)

- **Etappe 1:** KI-Umsetzung ~3–5 Hauptschritte (Datenmodell/Persistenz, zwei NFO-Writer, `patch_nfo_fields`-Handler, UI-Block ×4 Einstiege, Carry-Over) — **Engpass ist Alex**: Datenmodell-Freigabe (D4/D5), UI-Handtest, Review ~1–2 h.
- **Etappe 2:** KI-Umsetzung ~4–6 Hauptschritte (Connector + Leitplanken, Pending-Liste, Processor-Haken, Upload-Flow, Status-UI) — **Engpass ist Alex**: Sicherheitsfreigaben D2/D3 (Klasse C), Live-Test gegen das NAS, Review ~2–3 h. Vor D2/D3-Klärung kein Umsetzungslauf.

---

*Ende der Synthese. Bei Rückfragen zu einzelnen Gutachten: die vier Rohoutputs in diesem Ordner sind ungekürzt. Diese Beratung enthält bewusst kein Briefing/ADR und keinen plan-reviewer — Modus `beratung`.*
