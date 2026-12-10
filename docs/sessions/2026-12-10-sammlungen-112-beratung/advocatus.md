# Rohoutput: advocatus — ROADMAP #112 Sammlungen & Sammlungs-Profile (Beratung 2026-12-10)

> **Archiv-Hinweis:** Ungekürztes Gutachten aus der Kreativteam-Beratungsrunde `Modus: beratung`.

---

# Risikogutachten — ROADMAP #112: Sammlungen & Sammlungs-Profile

> Rolle: Risikoprüfer, Modus **beratung** (kein Briefing, kein Code, keine Dateiänderungen). Bewertet ausschließlich auf Basis des verifizierten Faktenpakets + punktueller Stichproben an den genannten Stellen. Wo Fakten fehlen, ist das explizit als „Offener Informationsbedarf" markiert — keine Annahmen.

---

## Risikolandkarte (priorisiert)

### Kritisch (Blocker oder Einzellösung mit Datenverlust-/Token-Leak-Potential)

| # | Risiko | Kernaussage |
|---|--------|-------------|
| K1 | **SSRF über nutzerkonfigurierte Emby-URL + Token-Mitversand** | Die App sendet bei jedem Emby-Aufruf ein Langzeit-Bearer-Token mit. Erlaubt die Konfiguration, beliebige Hosts/Schemas anzusteuern, wird die App selbst zum Token-Exfiltrations-Vektor (ein manipulierter Einstellungswert oder eine unsaubere URL-Validierung reicht). |
| K2 | **Token-Aufbewahrung/-Leak** | `X-Emby-Token` = voller Serverzugriff, langlebig, widerrufbar nur manuell im Emby-Dashboard. Leak-Pfade: Query-`api_key` in Proxy-Logs, Fehlermeldungen mit Request-URL, Profil-JSON, Debug-Logs, HTTP-Redirect auf fremden Host. |
| K3 | **Race Emby ↔ Medienwerkzeug auf derselben NFO** | `BaseNfoSaver` schreibt `<set>` in Film-/`tvshow.nfo` **zurück**. Zwei unkoordinierte Schreiber auf dieselbe Datei: Fingerprint-Konflikt ist der *gute* Ausgang; der schlechte ist stilles gegenseitiges Überschreiben von Metadaten. |
| K4 | **`<set>`-Mehrfach-Semantik fehlt in `patch_nfo_fields` strukturell** | Verifiziert: `_replace_or_insert_single`/`_remove_single_tag` werfen bei `len(matches) > 1` hart `ValueError`. Mehrfach-`<set>` (Kernfeature: Film + Doku + Serie in einer Sammlung) ist damit **nicht** abbildbar — eine naive Erweiterung würde Mehrfach-Zugehörigkeit zerstören oder verweigern. |
| K5 | **Stiller Datenverlust durch Timing-Falle** | Emby kennt ein Item nach `_handle_transfer_task` erst nach inotify/Scan. Ein „fire-and-forget"-Sync verliert Zuweisungen lautlos, wenn der Worker nicht warten darf. |

### Wichtig

| # | Risiko |
|---|--------|
| W1 | **BaseItemDto-Update-Falle** — `POST /Items/{Id}` mit Teil-DTO überschreibt leere Felder (Overview-Verlust). Erst GET + Merge zwingend. |
| W2 | **NFO-`<set>` allein erzeugt keine zuverlässige BoxSet** — `MinCollectionItems`(2), `ImportCollections`, 1-Titel-/Serien-Sammlungen entstehen aus NFO nicht sichtbar. |
| W3 | **Umbenennen → Namens-Divergenz NFO-`<set>` vs. Emby-BoxSet** — keine definierte Source of Truth; Emby kann beim NFO-Rückschreiben lokale Namen überschreiben/Duplikat erzeugen. |
| W4 | **Löschen einer Sammlung ohne Reverse-Index** — betroffene NFOs nur per O(N)-Scan auffindbar; ohne Index bleiben `<set>`-Reste zurück. |
| W5 | **`.bak`-Anhäufung in `nfo_mutation.py`** — bei Massen-Patch (Umbenennen → alle NFOs) entstehen unbegrenzt `.bak.<timestamp>[_n]`-Dateien; kein Cleanup vorhanden. |
| W6 | **Bestandsschwachstelle `api_profiles`** (Z. 883) — Path-Traversal, kein Lock, kein atomares Schreiben; darf nicht als Vorlage vererbt werden. |
| W7 | **`collection_id ↔ emby_item_id`-Mapping-Verfall** — Emby-DB-Reindex/Neuscan ändert Item-IDs; hart gepinnte IDs werden stumm ungültig. |

### Kontrollierbar (mit Leitplanken beherrschbar)

- Rate-Limiting/Backoff gegen Selbst-DDoS von Emby.
- Base64-Image-Upload (Größenlimit, MIME-Prüfung, Fehler-Handling 401/403/404/500).
- UUID vs. Name als Schlüssel (Designentscheidung, technisch lösbar).
- Jellyfin-Kompatibilität (Divergenz-Risiko, aber nur relevant bei erklärter Unterstützung).
- `<overview>` in `<set>` wird von Emby verworfen (Faktenlage klar — UI darf keine Beschreibung über NFO versprechen).

---

## Sicherheitsleitplanken Emby-Connector (Pflichtliste)

**Pflicht = vor Umsetzung jeder Emby-Kommunikation erfüllt. Diese Punkte sind `sicherheits-frage`-relevant.**

1. **Schema-Whitelist:** Nur `http://` und `https://`. Nichts anderes (`file://`, `gopher://`, `ftp://` …) — sonst SSRF über Scheme-Smuggling.
2. **Host-Validierung bei Eingabe (nicht nur bei Nutzung):**
   - Standardfall ist LAN/Tailscale. Der Connector muss Privat-/Loopback-Bereiche erkennen (`127.0.0.0/8`, `10/8`, `172.16/12`, `192.168/16`, `169.254/16`, `::1`, `fc00::/7`, `fe80::/10`, Tailscale-`100.64/10`) und **öffentliche IPs als Warnung/Go behandeln**, nicht still akzeptieren.
   - **DNS-Rebinding-Gefahr:** Bei Hostnamen (z. B. `nas.fritz.box`, Tailscale-MagicDNS) muss der aufgelöste Host gegen die IP-Whitelist geprüft werden — und der Verbindungs-Socket auf diese geprüfte IP fixiert werden, nicht erneut aufgelöst. Sonst kann ein Hostname zwischen Validierung und Request auf eine öffentliche IP zeigen.
3. **Redirect-Politik:** Kein automatisches Folgen von Redirects, oder — falls nötig — max. 1–2 Hops und bei **jedem** Hop erneute Host-/Schema-Validierung. Ein `30x` auf einen fremden Host ist ein klassischer Token-Leak-Vektor (`X-Emby-Token` würde mitgesendet).
4. **Timeout hart:** Verbindungs- + Lese-Timeout (z. B. 5 s / 20 s). Kein unbegrenztes Blockieren des Workers/UI-Threads.
5. **Kein automatisches Retry-Exzess:** Backoff (z. B. exponential, max. 2–3 Versuche) nur bei idempotenten GETs. `POST`-Zuweisungen/Uploads **niemals blind wiederholen** (Doppel-Request = doppelte/fehlerhafte Zuweisung). Retry nur nach explizitem Idempotenz-Nachweis.
6. **Token-Aufbewahrung:**
   - Nur `.env` via `save_env_keys` (Muster `api_settings`), **nie** im Profil-JSON, **nie** in `settings.json`, **nie** im `sync_ledger.json`/Pending-Store.
   - Maske über `mask_credential`/`is_masked` im GET-Response (Muster vorhanden, Z. 142–150).
   - Header `X-Emby-Token`, **nie** Query-`api_key` (Proxy-Log-Leak, im Faktenpaket verifiziert).
   - Token-Widerruf als dokumentierter Bedienpfad (Neu-Eingabe im UI, kein „stiller Fallback").
7. **Kein Token in Fehlermeldungen/Logs:** Bei 401/403/404/500 nur Status + kurze, token-freie Ursache loggen. Request-URLs, die Token enthalten könnten, vor dem Loggen bereinigen. (401 ≠ „Token ungültig" — Emby liefert 401 auch bei fehlender Berechtigung; klare, nicht-irreführende Meldung.)
8. **Base64-Image-Upload:**
   - Größenlimit **vor** Kodierung (z. B. 20–30 MB) und **nach** Base64-Expansion prüfen (Base64 bläht um ~33 %).
   - MIME-Prüfung auf `image/jpeg`/`image/png`, zusätzlich Magic-Bytes-Sniff (nicht nur Content-Type glauben).
   - Fehler-Mapping: 401 (Token/Berechtigung), 403, 404 (Item/Collection weg), 500 — jeweils konkrete, token-freie Meldung; 204 = Erfolg.
9. **Rate-Limiting/Backoff gegen Emby:** Mindestens: Sequenzielle Requests mit kleinem Intervall, kein paralleles Feuerwerk bei Massen-Zuweisung (z. B. 50 Titel → 50 POSTs). Faires Backoff bei 429/503.
10. **BaseItemDto-Update:** **Erst `GET` + Merge, nie blind `POST`.** Wird ein Item parallel in Emby editiert, zuletzt geschriebener Stand gewinnt — das als dokumentiertes Restrisiko führen (kein Locking über API möglich).
11. **Kein Caching des Tokens im Frontend/Browser-LocalStorage** — Token bleibt serverseitig, Frontend sieht nur Maskierung.

---

## Timing-/Datenverlust-Szenarien

| Szenario | Folge | Gegenmaßnahme | Restrisiko |
|---|---|---|---|
| Emby kennt Item direkt nach Transfer nicht (inotify/Scan noch nicht gelaufen) | Sync „ins Leere", Zuweisung lautlos verloren | **Pending-Sync-Nachreich-Liste** (eigene `data/emby_pending.json` mit Atomschreibern, nicht `sync_ledger.json` erweitern) + optional Trigger `POST /Library/Media/Updated` | Pending-Eintrag liegt bis zum nächsten erfolgreichen Durchlauf; bei längerem Emby-Offline bleibt Eintrag stehen (sichtbar, nicht still) |
| NAS/Emby offline während Sync | POST schlägt fehl, Zuweisung verloren wenn „fire-and-forget" | Pending-Liste + Retry mit Backoff; Fehlerstatus im UI | Bei dauerhaft offline bleibt Zuweisung unerledigt und muss UI-seitig sichtbar sein |
| Token widerrufen/abgelaufen | Alle Syncs 401 | Klarer Fehlerstatus „Emby-Token prüfen", kein stiller Abbruch | Solange nicht behoben, keine Emby-Syncs — NFO-`<set>`-Fallback hält lokales Wissen konsistent |
| Doppelter Queue-Eintrag fürs selbe Item | Doppelte POST-Zuweisung (idempotent in Emby: Item kann nicht 2× in derselben Collection sein → meist harmlos, aber unnötige Last) | Dedupe im Pending-Store über Item-Identität (Pfad/Provider-ID), nicht über Queue-Position | Race bei parallelen Workern; Lock/Idempotenzschlüssel nötig |
| Sammlung umbenennen | NFO-`<set>`-Name und Emby-BoxSet-Name divergieren; Emby `BaseNfoSaver` schreibt ggf. alten Namen zurück | Source of Truth **explizit** festlegen (Empfehlung: lokales Profil = Source of Truth; Emby wird per API nachgeführt) + Divergenz-Anzeige im UI | Wenn NFO-Fallback greift, bevor Emby-Sync läuft, entstehen temporär zwei Namen |
| Emby-Update/Neuindex | `emby_item_id` wird neu vergeben | Mapping **nur** als Cache führen (Pfad/Provider-ID als stabile Identität, ID bei Bedarf neu auflösen), nie als harte Wahrheit | Kurzfristige Fehl-Zuweisung bis zur Neuauflösung |
| Worker darf nach Transfer nicht minutenlang blockieren | UI/Queue-Freeze oder erzwungener Abbruch | Sync asynchron nach Transfer, UI zeigt „Sammlung wird zugewiesen…" als eigenen Schritt | Nutzer schließt App, bevor Pending verarbeitet → Eintrag bleibt, wird beim nächsten Start nachgeholt |

**Bewertung der drei Ansätze:**
- **Backoff-Polling (blockierend warten bis Emby das Item kennt):** Fragil, bindet Worker, unzuverlässig bei langsamen NAS/inotify-Latenzen. **Nicht als Primärstrategie.**
- **„Pending Emby Sync"-Nachreich-Liste:** Robusteste Wahl. Persistenz in **eigener** Datei `data/emby_pending.json` (Atomschreiber aus `persistence.py` mit Lock + `.bak` + fsync), **nicht** in `sync_ledger.json` (das gehört der Transfer-Pipeline; Vermischung erzeugt Kopplung und Kollisionen bei parallelen Workern).
- **Reiner NFO-`<set>`-Fallback als Sicherheitsnetz:** Richtig als *Fallback*, falsch als *primärer* Emby-Sync-Ersatz — weil `<set>` wegen `MinCollectionItems`/`ImportCollections` keine sichtbare BoxSet garantiert (W2). Kombination empfohlen: NFO immer schreiben (lokales Wissen), Emby-Sync über Pending-Liste (sichtbare Sammlung).

---

## NFO-Patching-Edge-Cases

Verifiziert gegen `gui/core/nfo_mutation.py` (Stand gelesen):

1. **Mehrfach-`<set>` ist der Normalfall, aber `_replace_or_insert_single`/`_remove_single_tag` werfen bei `len(matches) > 1` einen Fehler.** Eine `<set>`-Erweiterung kann dieses Muster **nicht** übernehmen — es braucht eine dedizierte Mehrfach-/List-Semantik (alle `<set>`-Blöcke erfassen, gezielt einen hinzufügen/entfernen, andere bytegenau erhalten). Das ist K4 und ein Kern-Umbau, kein „Feld ergänzen".
2. **`tmdbcolid`-Attribut:** `<set tmdbcolid="..."><name>…</name></set>` ist ein *verschachteltes* Tag. Das bestehende Single-Tag-Regex (`<tag(?:\s[^>]*)?>…</tag>`) matched keine verschachtelten `<set><name>`-Blöcke korrekt. Neue, set-spezifische Regex-/Parser-Logik nötig, inkl. Erhalt des `tmdbcolid` beim Patch und korrektem Setzen/Entfernen.
3. **XML-Escaping:** `_encode_xml_text` nutzt `xml.sax.saxutils.escape` (deckt `& < >`, **nicht** `"`/`'` in Textknoten — dort korrekt, aber bei Attribut-Werten `tmdbcolid`/`name` wäre Attribut-Escaping nötig, falls Werte in Attribute geschrieben werden). Sammlungsnamen mit `&` („Auf & Ab") müssen korrekt escapen — verifizierter Bestand deckt Textknoten ab, aber Achtung bei Attributen.
4. **Fremde/defekte NFOs:** Bereits abgedeckt: UTF-16/UTF-32 wird verweigert (Z. 76–77), Namespaces verweigert (Z. 208–209), `ET.ParseError` führt zu sauberem Abbruch (Z. 202–204), Re-Parse nach Patch validiert (Z. 268). **Nicht** abgedeckt: BOM/CRLF-Kommentar-Erhalt wird durch byte-schonendes Ersetzen implizit geleistet, aber es gibt **keinen Test** dafür im Set-Kontext; Doctype/Entity-Handling ist Angriffsfläche (eine NFO mit externer Entity wird zwar von `ET.fromstring` i. d. R. nicht aufgelöst, aber die Regex-Ebene arbeitet *vor* der Validierung auf rohen Bytes — eine bösartige NFO kann das Regex-Matching unerwartet treffen).
5. **Fingerprint-Konflikt durch `BaseNfoSaver`-Rückkopie:** Emby schreibt `<set>` zurück → Datei ändert sich → `assert_nfo_fingerprint` schlägt fehl (der *gute* Ausgang). Das bedeutet: **jede** V3-Hybrid-Interaktion erzeugt natürliche Fingerprint-Konflikte, wenn Emby und Medienwerkzeug dieselbe NFO anfassen. Lösung: klare Besitzregel — **entweder** Medienwerkzeug schreibt `<set>` **oder** Emby, nie beide gleichzeitig; oder NFO-Patch mit „letzter Stand gewinnt"-Logik + UI-Warnung statt hartem Abbruch.
6. **`.bak`-Anhäufung:** `patch_nfo_fields` legt pro Schreibvorgang ein `.bak.<timestamp>[_n]` an, ohne Cleanup (Z. 278–285). Massen-Patch (Sammlung umbenennen → alle Mitglieds-NFOs) erzeugt exponentiell viele Backups. **Pflicht:** Begrenzung/Retention der `.bak`-Dateien.
7. **season/episode-NFOs:** `<set>` ist nur in `movie`- und `tvshow`-NFOs relevant (`SUPPORTED_ROOTS` enthält auch `season`/`episodedetails`). **Pflicht:** `<set>`-Patch nur auf `movie`/`tvshow` anwenden, nie versehentlich auf `episodedetails.nfo` (dort wäre ein `<set>`-Knoten falsch und würde von Emby ignoriert/verworfen). `tvshow.nfo` existiert 1× pro Serie — die Zuweisung ist ein einzelner Patch pro Serie, kein Episoden-Batch.

---

## Datenmodell-Fallen

1. **UUID vs. Name als Schlüssel:** Name als Schlüssel ist bei Umbenennen teuer (alle NFOs neu patchen) und kollidiert bei Duplikaten; UUID ist stabil, aber menschenlesbar schlechter und beim Import bestehender Emby-Sammlungen muss erst ein Mapping aufgebaut werden. **Empfehlung:** lokale UUID als Primary Key, Name nur Anzeige + eindeutigkeitsgeprüft; `collection_id ↔ emby_item_id` als **Cache**, stabil über Pfad/Provider-ID, nicht über Emby-Item-ID.
2. **Löschen einer lokalen Sammlung bei Medien auf NAS:** Ohne Reverse-Index (Sammlung → Mitglieds-NFO-Pfade) ist das Entfernen der `<set>`-Blöcke nur per Gesamt-Scan möglich. **Reverse-Index** (bei jeder Zuweisung gepflegt) ist nötig, sonst bleiben `<set>`-Reste als „Geister-Zugehörigkeiten" in Emby nach dem nächsten Scan zurück.
3. **Import vorhandener Emby-Sammlungen:** Duplikat-Erkennung über Name ist unzuverlässig („Star Wars" vs. „Star Wars Collection"); Namensraum-Kollision Emby↔lokal (eine lokale Sammlung „Star Wars" und eine Emby-Sammlung gleichen Namens mit anderer ID). Import muss: Namensvergleich + ID-Zuordnung + Konflikt-Dialog, kein stilles Mergen.
4. **Gemischte Sammlungen (Film + Doku + Serie):** Datenmodell muss Mitglieder typunabhängig führen; `<set>`-NFO-Pfade liegen in **unterschiedlichen** Ordnern (Film-Ordner vs. Serien-`tvshow.nfo`), d. h. ein Reverse-Index-Eintrag braucht je Mitglied den konkreten NFO-Pfad.
5. **BoxSet-Metadaten/Artwork liegen zentral in Emby** (`metadata/collections/...`), nicht beim Medium. Das heißt: lokale Cover/Backdrop (2:3/16:9) können **nicht** über Film-/Serien-NFOs, sondern nur über die Emby-API (oder als lokale Profil-Artefakte + API-Push) verwaltet werden. V1 (rein NFO) kann Cover/Backdrop strukturell **nicht** liefern — Designgrenze früh klären.

---

## Bestandsrisiko `api_profiles` (system_api.py Z. 865–902, verifiziert)

**Ansteckungsgefahr: hoch.** Der Code ist die nächstliegende Vorlage für „Sammlungs-Profile", und er hat drei konkrete Schwächen:

1. **Path-Traversal:** `filename` wird nur auf `endswith('.json')` geprüft (Z. 880). `../../foo.json` passiert die Prüfung und `os.path.join(profiles_dir, filename)` landet außerhalb des Profil-Ordners. Begrenzt auf `.json`-Endung, aber dennoch ein Lese-/Schreib-/Lösch-Pfad außerhalb des vorgesehenen Verzeichnisses.
2. **Kein Lock, kein atomares Schreiben:** `open(filepath, 'w')` + `json.dump` direkt (Z. 896–897), kein `fsync`, kein `.bak`. Crash → korrupte Datei, parallele Zugriffe → verlorene Updates.
3. **Kein UUID/Slug-Schema:** Dateiname ist freie Nutzereingabe; keine Normalisierung, keine Kollisions-/Injection-Härtung.

**Minimal-Forderung an die neue Implementierung (Sammlungs-Profile):**
- UUID-basierte Dateinamen (vom Server vergeben, nie vom Client), optional `[a-z0-9-_]{1,64}`-Slug für Lesbarkeit.
- Pfad-Härtung: `os.path.realpath(os.path.join(dir, name))` muss innerhalb von `profiles_dir` liegen (Prefix-Check), sonst 400.
- `read_json_file`/`write_json_file` aus `persistence.py` (Lock + `.bak` + temp+replace+fsync, verifiziert vorhanden) — **nicht** direkt `open()`.
- Validierung des JSON-Schemas (nur erlaubte Felder, keine beliebige Nutzdaten-Durchreiche).

**Altlast:** Die Altlast `api_profiles` gehört als dokumentierte Tech-Schuld in die `ROADMAP.md` (nicht Scope-Expansion, aber schriftlich fixieren + Verweis „nicht als Muster für #112 verwenden"). Keine Umbau-Pflicht im Zuge von #112, aber die neue Implementierung darf das Muster nicht erben.

---

## Bewertung V1 / V2 / V3 aus Risikoperspektive

| Variante | Stärken (risikoseitig) | Harte Schwächen (konkrete Failure Modes) |
|---|---|---|
| **V1 (nur NFO-`<set>`)** | Kein Token, kein SSRF, keine Netzwerkfläche; byte-schonender Patch vorhanden; Wissen liegt bei den Dateien. | (a) **Keine zuverlässige sichtbare Sammlung** in Emby bei 1 Titel/Serien/`MinCollectionItems=2`; (b) **Cover/Backdrop strukturell unmöglich** (BoxSet-Artwork liegt zentral in Emby); (c) `BaseNfoSaver` schreibt `<set>` zurück → ohne Koordination Doppel-Schreiber (K3); (d) `<overview>`/Beschreibung nicht über NFO setzbar (wird verworfen). **Ergebnis: erfüllt den Nutzerwunsch „sichtbare Sammlung + Cover" nicht.** |
| **V2 (nur Live-Emby-API)** | Sichtbare Sammlungen + Artwork + Beschreibung + gemischte Typen vollständig; kein NFO-Race. | (a) Volle SSRF-/Token-/Netzwerkfläche (K1/K2) mit **keinem** Offline-Fallback; (b) Timing-Falle ungelöst (K5) — ohne NFO-Persistenz ist bei Emby-offline **alles** verloren; (c) NAS offline/Token widerrufen = Feature komplett tot, kein lokales Wissen; (d) härteste Abhängigkeit vom Emby-API-Verhalten (BaseItemDto-Falle W1 wirkt voll). **Ergebnis: höchstes Sicherheits-/Ausfallrisiko, kein Resilienz-Netz.** |
| **V3 (Hybrid)** | Lokale Profile = Source of Truth (überlebt Emby-Ausfall), NFO-`<set>` als Offline-/Datei-Wissen, Emby-API nur für Sichtbarkeit + Artwork. Beste Resilienz. | Alle Risiken beider Welten **kombiniert** — NFO-Race (K3) **plus** SSRF/Token (K1/K2) **plus** Timing (K5). Komplexität ist der Preis; ohne saubere Besitzregel und Pending-Liste wird V3 zum instabilsten Zustand (zwei Wahrheiten). |

**Fazit Risikoperspektive:** V1 und V2 scheitern je für sich an **harten Funktionsgrenzen** (V1: kein sichtbares BoxSet/Artwork; V2: kein Offline-Resilienz, volle Netzwerkfläche). V3 ist risikotechnisch die *einzige* Variante, die den Nutzerwunsch erfüllt — aber **nur**, wenn drei Dinge vorab geklärt sind: (1) NFO-Besitzregel gegen das `BaseNfoSaver`-Race, (2) Pending-Sync-Liste gegen Timing-Verlust, (3) vollständige Connector-Sicherheitsleitplanken. Ohne diese drei wird V3 zur gefährlichsten Variante.

---

## Eskalationsbedarf

**`sicherheits-frage` (Auth/Token/Netzwerk → Alex-Go nötig, vor Umsetzung):**
1. **Emby-Zugriffsmodell:** LAN-only mit Tailscale-Fallback als **harter Default** (öffentliche URL nur mit expliziter Warnung/Alex-Go) — SSRF-/Token-Grundsatzentscheidung (K1, K2).
2. **Token-Aufbewahrung in `.env` + Maskierung** — Bestätigung, dass Emby-Token analog `tmdb_api_key`/`tvdb_api_key` behandelt wird (K2). Dies ist eine Secrets-Entscheidung (Klasse C-Charakter).
3. **Redirect-/DNS-Rebinding-Politik des Connectors** (Leitplanken 2–4) — Netzwerk-Sicherheitsgrenze.

**`design-frage` (Architektur, vor Umsetzung zu lösen, aber keine Alex-Sicherheitsgrenze):**
1. **V1/V2/V3-Entscheidung** — aus Risikosicht V3 mit Pflicht-Bedingungen (siehe oben).
2. **Source of Truth bei Umbenennen** (lokales Profil vs. Emby-BoxSet) + Divergenz-UI (W3).
3. **UUID vs. Name als Schlüssel + Reverse-Index** (Datenmodell, W4/W7).
4. **NFO-Besitzregel** gegen das `BaseNfoSaver`-Race (K3) — wer schreibt `<set>` final.
5. **Pending-Sync-Store-Lage** (`data/emby_pending.json` vs. Erweiterung `sync_ledger.json`).

**Blocker vor Umsetzung (hart):** K1 (SSRF), K2 (Token), K4 (Mehrfach-`<set>`-Semantik), K5 (Timing-Verlust). Ohne diese vier ist **jede** Variante nicht freigabefähig.

**Als dokumentiertes Restrisiko in Etappe 1 vertretbar:** BaseItemDto-Race (W1, dokumentiert), `.bak`-Retention (W5, als Schuld mit Zeitstempel-Limit), `emby_item_id`-Cache-Verfall (W7), Jellyfin-Divergenz (bewusst ausgeklammert), `api_profiles`-Altlast (dokumentiert, kein Umbau jetzt).

---

## Getestete Gegenposition (stärkster Einwand gegen den Team-Hybrid-Trend)

**Einwand:** *„V3 klingt nach dem Besten aus zwei Welten, ist aber in Wahrheit das Schlechteste aus beiden: Es erbt das NFO-Race von V1 UND die komplette SSRF-/Token-Angriffsfläche von V2 — bei einem Ein-Personen-Hobbyprojekt ohne CI-Security-Scanner und ohne serverseitige Branch-Protection. Die größte reale Gefahr ist nicht ein externer Angreifer, sondern der stille Datenverlust durch zwei unkoordinierte Schreiber auf dieselbe NFO (Medienwerkzeug ↔ Emby `BaseNfoSaver`). V3 baut diese Doppel-Schreib-Situation erst herbei."*

**Prüfung des Einwands:** Er ist **sachlich berechtigt** — das NFO-Race (K3) existiert nur in V3, und die Netzwerkfläche nur in V2/V3. Der Einwand zeigt aber zugleich, dass V1 (nur NFO) den Nutzerwunsch (sichtbare Sammlung, Cover 2:3/16:9) **strukturell nicht erfüllen kann** und V2 (nur API) bei NAS-/Token-Ausfall alles verliert. Der Einwand ist daher ein Argument **gegen eine naive, unkoordinierte V3-Implementierung** — nicht gegen V3 als Ziel. Die Antwort ist eine **harte Besitzregel** (z. B.: Medienwerkzeug schreibt `<set>` lokal und pusht Sammlungen per API; Emby wird so konfiguriert/dokumentiert, dass es NFOs **nicht** zurückschreibt bzw. die Rückkopie toleriert wird) — andernfalls ist V3 tatsächlich zu verwerfen. **Der Einwand erzwingt die Besitzregel als Blocker, nicht als Nice-to-have.**

---

## Offene Fragen an Alex

> Jede mit Executive Recommendation (Empfehlung / Begründung / Trade-off / Entscheidungsfrage). Keine stellvertretende Entscheidung.

**1. Welche Emby-Variante soll Ziel sein?**
- *Empfehlung:* V3 Hybrid — aber nur mit den drei Blocker-Bedingungen (NFO-Besitzregel, Pending-Liste, volle Connector-Leitplanken).
- *Begründung:* V1 kann Cover/sichtbare Sammlungen nicht, V2 hat keinen Offline-Fallback und volle Netzwerkfläche. V3 ist die einzige Variante, die den Wunsch erfüllt und zugleich lokales Wissen bewahrt.
- *Trade-off:* V3 ist die komplexeste und trägt das kombinierte Risiko (NFO-Race + SSRF); ohne saubere Umsetzung ist sie die gefährlichste Variante.
- *Frage:* Soll #112 auf V3 Hybrid (mit den drei Pflichtbedingungen) ausgelegt werden, oder zunächst bewusst V1 als Etappe 1 und Emby-API erst später?

**2. Wie darf Emby erreichbar sein (Sicherheitsgrenze)?**
- *Empfehlung:* LAN-only + Tailscale als harter Default; öffentliche Internet-URL nur nach explizitem Alex-Go mit Warnung.
- *Begründung:* Das mitgesendete Langzeit-Token macht jede öffentliche/ungesicherte Verbindung zum Token-Leak-Risiko (SSRF, Redirect, DNS-Rebinding).
- *Trade-off:* Beschränkung auf LAN/Tailscale kostet etwas Komfort (kein Fernzugriff ohne Tailscale); öffentliche URL erhöht Risiko erheblich.
- *Frage:* Soll der Connector ausschließlich LAN/Tailscale erlauben (öffentliche URLs blockieren/warnen)?

**3. Wo liegt die Source of Truth bei Namens-/Metadata-Änderungen (Umbenennen)?**
- *Empfehlung:* Lokales Sammlungs-Profil ist Source of Truth; Emby wird per API nachgeführt; Divergenzen werden im UI angezeigt (nicht still überschrieben).
- *Begründung:* Lokal liegt das kuratierte Wissen + Offline-Fallback; Emby ist die Anzeige-/Wiedergabe-Schicht.
- *Trade-off:* Emby `BaseNfoSaver` kann bei aktivem NFO-Import den lokalen Namen zurückschreiben → temporäre Divergenz, die das UI aktiv auflösen muss.
- *Frage:* Ist das lokale Profil als Source of Truth akzeptiert, oder soll Emby bei Konflikten Vorrang haben?

**4. Schlüsselmodell der Sammlungen (UUID vs. Name)?**
- *Empfehlung:* lokale UUID als Primary Key, Name nur Anzeige; `collection_id ↔ emby_item_id` als Cache (stabil über Pfad/Provider-ID).
- *Begründung:* UUID übersteht Umbenennen ohne Massen-NFO-Patch; Emby-Item-IDs verfallen bei Reindex, daher nur Cache.
- *Trade-off:* UUID ist für manuelles Ansehen/Debuggen unhandlicher; Import bestehender Sammlungen braucht Mapping-Aufwand.
- *Frage:* UUID-basiertes Schlüsselmodell mit ID-Cache freigeben?

**5. Ist das NFO-Race (Medienwerkzeug ↔ Emby `BaseNfoSaver`) als eigener Blocker zu behandeln?**
- *Empfehlung:* Ja — Besitzregel vor Umsetzung festlegen (wer schreibt `<set>` final, und wie wird Emby-Rückkopie toleriert/unterbunden).
- *Begründung:* Ohne Regel droht stiller Metadatenverlust durch zwei unkoordinierte Schreiber (K3).
- *Trade-off:* Eine strikte „nur Medienwerkzeug schreibt"-Regel erfordert ggf. Emby-Konfiguration/Doku und reduziert Emby-Autonomie beim NFO-Import.
*Frage:* Soll die NFO-Besitzregel als harter Blocker vor Etappe 1 geklärt werden?

**6. Altlast `api_profiles` dokumentieren?**
- *Empfehlung:* Als Tech-Schuld in `ROADMAP.md` aufnehmen (Verweis „nicht als Muster für #112"), kein Umbau im Zuge von #112.
- *Begründung:* Path-Traversal/kein Lock/kein atomar sind real, aber nicht Scope von #112; Dokumentation verhindert stille Vererbung.
- *Trade-off:* Kein sofortiger Fix = Schwachstelle bleibt bestehen; aber ein Fix wäre Scope-Expansion mit eigenem Test-/Review-Aufwand.
- *Frage:* Soll die Altlast dokumentiert (nicht gefixt) werden, oder soll ein minimaler Härtungs-Fix eingeplant werden?

---

## Offener Informationsbedarf (fehlende, nicht erfundene Fakten)

1. **Nutzt `tool_nfo_agent` (processor.py 3484–3810) bereits `patch_nfo_fields`, oder schreibt er NFOs direkt?** — Entscheidend für die Einordnung des NFO-Race (K3) und ob die `<set>`-Erweiterung am bestehenden Patch-Pfad oder an einem zweiten Schreibpfad ansetzt. (Nur punktuell nicht gelesen — bewusst nicht geraten.)
2. **Konkrete Struktur von `sync_ledger.json`** — zur sicheren Abgrenzung des neuen Pending-Stores (nicht gelesen).
3. **Gibt es bereits einen Emby-/HTTP-Client im Bestand, oder ist alles neu?** — Im geprüften Umfang nicht gefunden; bei Neubau ist die Connector-Leitplanken-Liste vollständig als Pflicht zu behandeln, bei Bestand müsste dieser separat auditiert werden.
4. **Emby-Version auf dem NAS + ob `ImportCollections` dort aktiv ist** — beeinflusst, ob NFO-`<set>` dort überhaupt automatisch Sammlungen erzeugt (relevant für die V1-/Fallback-Bewertung).
5. **Exakte `belongs_to_collection`-Lesestelle in `mw_metadata.py`** (im Faktenpaket als Z. 1845 genannt; an der Stelle liegt verifiziert die TMDb-Request-URL) — für den „TMDb nur als Vorschlag"-Punkt nur kosmetisch relevant, aber der genaue Parse-Ort sollte vor Umsetzung verifiziert werden.

---

*Keine Code-, Datei- oder Repository-Änderungen vorgenommen. Das Gutachten ist vollständig und beruht auf den genannten, punktuell verifizierten Stellen zuzüglich des Faktenpakets; alle darüber hinausgehenden Punkte sind oben als offener Informationsbedarf ausgewiesen.*
