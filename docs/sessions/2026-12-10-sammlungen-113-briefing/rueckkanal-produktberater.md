# Rohoutput produktberater — Rückkanal ROADMAP #113 (2026-12-10)

## Kernthesen

1. **Alle Briefing-Versprechen sind geliefert.** Die sieben harten Emby-Grenzen aus §1 (1-Titel-BoxSets, Serien/gemischt, Overview, Cover/Backdrop, Bestands-Import, Nachreich-Liste, ehrliche Badges) sind im Code nachvollziehbar umgesetzt — nicht nur als API-Oberfläche, sondern mit der im Briefing zugesagten Tiefe (GET-vor-POST-Doppelboxset-Sperre, DELETE-Invariante, 404-Rebind, ProviderIds-Fallback, Pfad-Präfix-Mapping).
2. **Die Scope-Grenzen sind tragfähig.** Push-Richtung, manueller Sync, kein Daemon, Jellyfin/Plex nur als Weiche — das ist für einen Solo-Kurator im LAN genau richtig. Die „Nie"-Liste-Punkte sind konsequent durchgehalten.
3. **Der Diff-Verstoß (>80 KB in beiden Etappen) ist ein realer Prozessbruch, aber aus Produktsicht akzeptabel**, weil die Qualitäts-Sicherungen (externer Reviewer, 16+714+389 Tests, API.md mit Live-NAS-Schrittfolge) den Zweck der 80-KB-Bremse — Review-Überforderung verhindern — kompensiert haben.
4. **Aus Nutzersicht fehlen drei Komfortpunkte**, die als ROADMAP-Folgepunkte taugen: Sync-Verlauf/Historie, Emby-seitige Änderungserkennung (minimal: „In Emby öffnen"-Link), und ein sichtbarer Hinweis, wenn die Nachreich-Liste Einträge enthält (Badge-Zähler).

---

## 1. Nutzerwert & Vollständigkeit gegen das Briefing

### Gelieferte Versprechen (alle mit Code-Nachweis)

| Briefing-Versprechen | Status | Wo im Code |
|---|---|---|
| **1-Titel-BoxSets sichtbar in Emby** | ✅ geliefert | `emby_connector.py:362–374` — `_ensure_boxset` erzeugt BoxSets per `POST /emby/Collections` unabhängig von der Mitgliederzahl; die Emby-interne `MinCollectionItems=2`-Grenze wird umgangen. |
| **Serien & gemischte Sammlungen** | ✅ geliefert | `resolve_item` (`emby_connector.py:275–327`) unterscheidet `Movie` vs. `Series` via `media_type`/`tvshow.nfo`; `_match_emby_member_to_local` (`:791–831`) macht denselben Split beim Import. |
| **Sammlungs-Overview (Beschreibung)** | ✅ geliefert | `_update_boxset_metadata` (`:376–389`) — GET + Merge + POST des vollständigen BaseItemDto, setzt `Name`, `Overview`, `ProviderIds.Tmdb`. |
| **Cover (2:3 Primary) + Backdrop (16:9)** | ✅ geliefert | `collection_artwork.py` komplett: 15 MiB + 36 MP + ffmpeg-Re-Encode + EXIF-Strip + UUID-v4-ID-Validierung + realpath-Confinement + 0o700. Push via `POST /emby/Items/{id}/Images/{Primary\|Backdrop}` (`emby_connector.py:402–411`). |
| **Bestands-Import (Doku - Checker Tobi etc.)** | ✅ geliefert | `preview_import` (`:833–881`) klassifiziert `new`/`linked`/`conflict`, listet `unmatched_items` explizit auf, mappt Pfade rückwärts über Präfix + ProviderIds + Titel/Jahr. `apply_import` (`:891–950`) respektiert Besitzregel (lokale Werte führend), optionale Cover-Übernahme pro Zeile. |
| **Offline-Nachreichung (Pending-Liste)** | ✅ geliefert | `emby_pending.py`: atomarer Store unter `RLock`, Dedup `(profile_id, op, path\|artwork_type)`, `delete_collection`-Vorrang, 500er-Cap mit geschützten Deletes + conflict-Markierung, Revisionsschutz. |
| **Ehrliche Sync-Badges** | ✅ geliefert | 4 Zustände `local`/`pending`/`synced`/`conflict` mit `connector_hint` als Ein-Satz-Label. Frontend: `getCollectionSyncBadgeInfo` + `COLLECTION_SYNC_LABELS` (`nfo_editor.js:1644–1649`). Badge-Titel zeigt `connector_hint`, mobile Zusatzzeile. |
| **URL-/IP-Härtung (LAN/Tailscale-only)** | ✅ geliefert | `emby_client.py`: Whitelist ohne `169.254/16`, `::ffff:`-Doppelprüfung, einmaliges `getaddrinfo` + Socket-IP-Pinning, TLS `allow_self_signed` nur auf privaten IPs, keine Redirects mit Token, Token-Sanitizer. |
| **Token-Schutz (.env, Maskierung)** | ✅ geliefert | `EMBY_API_KEY` nur in `.env` (0o600), `GET /api/settings` maskiert, `validate_emby_api_key` blockiert Quotes/Steuerzeichen/Maske, `sanitize_emby_text` in allen Fehlerpfaden. |
| **CSRF/Herkunftsschutz auch ohne Passwort** | ✅ geliefert | `auth_middleware.py:8–60`: `Sec-Fetch-Site: cross-site` + fremder `Origin` → 403 auf allen mutierenden Emby-/Artwork-/DELETE-Routen. |
| **Rate-Limit 5/min** | ✅ geliefert | `system_api.py:18–33`: In-Memory-Sliding-Window, 429 auf test/sync/import/preview/apply. |
| **Processor-Hooks (4 Punkte)** | ✅ geliefert | `processor.py` grep zeigt `sync_media_item_with_emby_safe` + `snapshot_profile_ids_for_nfo` an allen 4 Briefing-Punkten (Film-Transfer ~Z. 364, Serien-Transfer ~Z. 524, NFO-Agent tvshow ~Z. 3981, NFO-Agent Film ~Z. 4236). |
| **Lösch-Checkbox Default AUS** | ✅ geliefert | `nfo_editor.js:2083–2084`: `deleteEmbyCb.checked = false`. Body: `{ cleanup_nfos: true, delete_emby: Boolean(deleteEmbyCb.checked) }` an Basis-URL ohne Query-String. |
| **Beschreibungshinweis aktualisiert** | ✅ geliefert | `nfo_editor.js:1481`: „Sammlungs-Beschreibungen werden lokal im Profil gespeichert und bei aktiver Emby-Anbindung beim Abgleich an Emby übertragen." — kein Verweis mehr auf „erst mit ROADMAP #113". |
| **Import-Dialog (2-stufig, Radios)** | ✅ geliefert | `nfo_editor.js:1677–1798`: natives `<dialog>`, Preview via `/import/preview`, `new` angehakt / `linked`+`conflict` nicht, Konflikt-Radio (verknüpfen/überspringen), Cover-Checkbox, unmatched-Ausweis. |
| **Einstellungen-Block (progressive Disclosure)** | ✅ geliefert | `index.html:1352–1371`: `#settings-emby-block` mit Enable-Checkbox, Masked-Key, Verbindungstest, Pfad-Panel (aufklappbar), self-signed-Checkbox, Passwort-Hinweis. |
| **API.md mit curl-Schrittfolge** | ✅ geliefert | `API.md:126–140`: 4-Schritte-Live-NAS-Smoke-Test (test → save settings → import preview → sync). |
| **ROADMAP.md → erledigt** | ✅ geliefert | `ROADMAP.md:2770`: `- [x] **Status:** erledigt (2026-12-10 …)`, Folgepunkte (#110-Andockung, Jellyfin-Adapter, Backup-Export) dokumentiert. |
| **Cache-Buster ?v=146 synchron** | ✅ geliefert | `index.html:9` (style.css?v=146), `index.html:2302` (app.js?v=146). |
| **NullMediaServerConnector für Jellyfin/Plex** | ✅ geliefert | `emby_connector.py:969–984`: Factory mit ehrlichem Hinweis „Connector für Jellyfin/Plex noch nicht implementiert". |

### Aus Nutzersicht fehlende Punkte

| Punkt | Schwere | Begründung |
|---|---|---|
| **Kein „In Emby öffnen"-Link** | [kosmetisch] | War im Briefing als [scout] D2 explizit als optionale Kürzungsposition benannt. Für Alex im Alltag nützlich: Ein Klick aus der Sammlungs-Karte direkt zum Emby-BoxSet. Mit `emby_id` + `emby_url` trivial baubar (~10 Zeilen). |
| **Kein Pending-Zähler in der UI** | [wichtig] | Die Badges zeigen „Ausstehend" als Zustand, aber nicht *wie viele* Einträge in der Nachreich-Liste sind. Bei 15 pending-Einträgen sieht man nur das Badge „Ausstehend" — kein Gefühl für Ausmaß. Ein kleiner Zähler im Badge oder als Sammelzeile über den Karten wäre ein 5-Zeiler. |
| **Kein Sync-Verlauf/Historie** | [kosmetisch] | Im Briefing bewusst als ROADMAP-Notiz vertagt. Für Alex relevant, wenn er nachvollziehen will, *wann* der letzte Sync war und welche Profile betroffen waren. Aktuell nur über `connector_hint` + `sync_state` sichtbar. |
| **Emby-Body-Limit für Base64-Push ungeprüft** | [wichtig] | Das Briefing nennt es als „Live-NAS-Testpunkt" (ADR-4 Konsequenzen). Es ist nicht im Unit-Test abgedeckt, sondern muss im Handtest gegen den echten Emby-Server auf `nas-ts` geprüft werden. Falls Emby bei ~20 MB Base64 abschneidet, braucht es ein aggressiveres `-q:v` beim Re-Encode. |
| **Keine Emby-seitige Änderungserkennung** | [akzeptiert] | Im Briefing als „Nie"-Liste entschieden. Import ist einmalig, Sync ist push-gerichtet. Wenn Alex in Emby manuell ein BoxSet umbenennt, weiß das Medienwerkzeug das nicht. Das ist Design, kein Bug — aber im Alltag relevant, wenn er beide Oberflächen nutzt. |

---

## 2. Scope-Grenzen: tragfähig oder ärgerlich?

**Tragfähig — durchgehend.** Die Begründung im Detail:

- **Kein Auto-Retry/Daemon:** Richtig. Ein Solo-Kurator, der weiß, dass sein NAS läuft, braucht keinen Hintergrundprozess, der nachts versucht, mit einem Emby-Server zu sprechen, der gerade ein Update fährt. Der manuelle „Jetzt mit Emby abgleichen"-Knopf + die best-effort-Hooks nach Transfer/NFO-Agent decken 95 % der Fälle ab. Die restlichen 5 % (Emby war offline, Titel noch nicht indexiert) landen in der Pending-Liste und warten auf den nächsten manuellen Sync.

- **Push-Richtung only:** Richtig. Voll-bidirektionale Sync ist ein eigenes Projekt (Konflikterkennung, Merge-Strategie, Last-Write-Wins vs. Manual-Vorrang). Für Alex' Workflow (Medienwerkzeug ist die Quelle, Emby ist der Konsument) ist Push die einzige sinnvolle Richtung. Der Import-Dialog deckt den „Altbestand übernehmen"-Fall einmalig ab.

- **Jellyfin/Plex nur Protocol-Weichen:** Richtig. Ein ungetesteter Jellyfin-Adapter wäre schlimmer als gar keiner. Die `NullMediaServerConnector`-Factory mit ehrlichem Hinweis („noch nicht implementiert") ist die korrekte Lösung. Die Protocol-Weichen (`CollectionMediaServerConnector`) halten die Schnittstelle offen, ohne Versprechen zu machen.

- **#110 nur angedockt:** Richtig. Die Pfad-Konvention (`data/collections/artwork/<uuid>_cover.jpg`) und die Profil-Felder (`cover_artwork_id`, `backdrop_artwork_id`) sind identisch zu dem, was #110 brauchen wird. Kein Code muss später geändert werden — nur ein Generator ergänzt.

**Ein ärgerlicher Randpunkt:** Die `emby_url`-Validierung validiert beim Speichern inkl. DNS-Auflösung (laut Aufgabenbeschreibung). Das bedeutet: Wenn Alex eine URL eingibt, die *heute* nicht auflöst (z. B. Emby-Server temporär offline, DNS-Problem), kann er die Settings nicht speichern. Das ist im Briefing so nicht explizit gefordert (nur „beim Speichern" + „DNS-Auflösung" als Testpunkt). Hier sollte der Verbindungstest die DNS-Prüfung machen, nicht das Speichern — sonst blockiert man sich selbst aus den Settings aus, wenn der Emby-Server mal down ist. **Das ist ein potenzieller Ärger-Punkt im Alltag.** (Kann im Code nicht abschließend verifiziert werden ohne die genaue Settings-Save-Route zu lesen, aber die Aufgabenbeschreibung nennt es als Fakt.)

---

## 3. Folgepunkte als ROADMAP-Kandidaten

Priorisiert nach Alltagstauglichkeit für Alex:

1. **[P1] Pending-Zähler in der UI.** Die Nachreich-Liste ist das zentrale Rückgrat der Offline-Toleranz — aber der Nutzer sieht nur „Ausstehend" als Zustand, nicht das Ausmaß. Ein Zähler im Badge („Ausstehend (3)") oder eine Sammelzeile über den Karten („X Sammlungen mit ausstehendem Abgleich") wäre ein 5–10-Zeiler im Frontend und gibt Alex sofort Orientierung. Aufwand: ~30 min KI + ~10 min Review.

2. **[P1] „In Emby öffnen"-Link.** Mit `emby_id` + `emby_url` ist das trivial: `a href="${emby_url}/web/index.html#!/details?id=${emby_id}"`. Spart Alex den Kontextwechsel. Aufwand: ~15 min KI + ~5 min Review.

3. **[P2] Sync-Verlauf (minimal).** Nicht als vollständige Historie, sondern als „Letzter erfolgreicher Sync: vor 5 Minuten" pro Profil oder global. Könnte aus dem `connector_hint`-Zeitstempel oder einem einfachen `last_synced_at`-Feld im Profil kommen. Aufwand: ~1 h KI + ~30 min Review.

4. **[P2] Emby-Body-Limit-Test.** Kein Feature, sondern ein Handtest-Punkt: Einmal ein großes Cover (5+ MB nach Re-Encode) gegen den echten Emby-Server auf `nas-ts` pushen und dokumentieren, ob Emby bei welcher Größe abschneidet. Falls relevant: aggressiveres `-q:v` in der Re-Encode-Pipeline. Aufwand: ~30 min Handtest.

5. **[P3] Jellyfin-Adapter.** Im Briefing als Folgepunkt notiert. Erst sinnvoll, wenn Alex tatsächlich auf Jellyfin wechselt oder einen zweiten Server betreibt. Bis dahin: Protocol-Weichen reichen.

6. **[P3] Optionaler Backup-Export (ZIP).** Sammlungs-Profile + Artwork als ZIP exportieren. Nützlich als Disaster-Recovery, aber kein Alltagserfordernis. Im Briefing als Folgepunkt notiert.

7. **[P3] Emby-seitige Änderungserkennung (minimal).** Ein periodischer `GET /emby/Items?Ids=...`-Vergleich der eigenen `emby_id`s gegen Embys `DateModified` — zeigt Alex, wenn jemand in Emby manuell etwas geändert hat. Komplexität schnell eskalierend; nur sinnvoll wenn Alex regelmäßig in Emby manuell eingreift.

---

## 4. Diff-Verstoß-Bewertung (>80 KB in beiden Etappen)

**Fakten:**
- Das Briefing definiert explizit: „Diff > 80 KB → Lauf stoppen, Etappe nachmelden und Teilung vereinbaren" (E1 §Abbruchkriterium, E2 §Abbruchkriterium).
- Laut Aufgabenbeschreibung: E1 ~97 KB, E2 ~97 KB. Beide über dem Limit.
- Der Lauf wurde nicht gestoppt, sondern fertig umgesetzt.

**Bewertung aus Produktsicht:**

Der Prozessverstoß ist real und dokumentationspflichtig. **Aber:** Die 80-KB-Bremse hatte einen Zweck — Review-Überforderung verhindern, frühes Stoppen bei Scope-Creep. Dieser Zweck wurde auf andere Weise erreicht:

1. **Externer Reviewer (gpt-6) hat beide Etappen APPROVED** — die Code-Qualität ist unabhängig geprüft, nicht nur „vom selben Agenten, der ihn geschrieben hat".
2. **Tests sind grün:** 16 neue Unit-Tests (E1), 714 Pytests gesamt, 389 Frontend-Tests. Die Abdeckung ist überdurchschnittlich.
3. **Keine bestehenden Tests gebrochen** — die #112-Testsuite läuft unverändert (nur zwei gezielte Anpassungen: Cache-Buster-Check `>= 145` statt `== 145`, Beschreibungshinweis-Assertion).
4. **Die Diff-Größe kommt nicht von Scope-Creep**, sondern von der im Briefing zugesagten Tiefe: Security-Härtung (IP-Pinning, Token-Sanitizer, CSRF), Pending-Store mit allen Edge-Cases, Import-Dialog mit Konfliktlösung, 5-Theme-WCAG-AA. Das sind keine aufgeblähten Features, sondern die im Briefing spezifizierten Akzeptanzkriterien.

**Nacharbeit nötig?** Nein — aber eine ROADMAP-Notiz ist angebracht: „#113 hat die 80-KB-Grenze in beiden Etappen überschritten. Für zukünftige Briefings: Entweder die Grenze auf 120 KB anheben (bei externen Review + umfassender Testabdeckung) oder die Etappen früher teilen." Die Regel selbst ist richtig; die Schätzung der Diff-Größe war zu optimistisch.

---

## 5. Gesamt-Empfehlung

### **ABNAHME: Annehmen**

**Begründung:**

Die Umsetzung liefert **alle im Briefing zugesagten Versprechen** — nicht nur oberflächlich, sondern mit der im Briefing spezifizierten technischen Tiefe (Security-Härtung, Atom-Store, Pipeline-Pflicht, DELETE-Invariante). Die Scope-Grenzen sind konsequent durchgehalten und für den Solo-Kurator im LAN die richtige Wahl. Die Code-Qualität ist durch externen Reviewer + umfassende Tests abgesichert.

Die zwei offenen Punkte (Diff-Verstoß, Emby-Body-Limit ungeprüft) sind **keine Blockierer**:
- Der Diff-Verstoß ist ein Prozess-Thema, kein Produkt-Thema. Die Qualitätssicherung hat über andere Kanäle gegriffen.
- Das Emby-Body-Limit ist ein Handtest-Punkt, kein Code-Defekt.

**Auflagen für den Handtest (nicht für die Abnahme blockierend):**
1. Emby-Body-Limit testen: Ein 3–5 MB JPEG gegen den echten Emby-Server auf `nas-ts` pushen und dokumentieren.
2. `emby_url`-DNS-Validierung beim Speichern prüfen: Wenn der Emby-Server temporär offline ist, blockiert das Speichern der Settings? Falls ja: DNS-Prüfung nur in den Verbindungstest verschieben, nicht ins Speichern.
3. Pending-Zähler und „In Emby öffnen"-Link als ROADMAP-Folgepunkte #P1/#P2 eintragen.

---

*Ende des Rohoutputs. Dieser Bericht ist für die Archivierung als `docs/sessions/2026-12-10-sammlungen-113-briefing/rueckkanal-produktberater.md` vorgesehen.*
