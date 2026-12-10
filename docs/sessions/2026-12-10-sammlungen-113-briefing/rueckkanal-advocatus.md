# Rohoutput advocatus — Rückkanal ROADMAP #113 (2026-12-10)

> **Archivierungsvermerk des Planers:** Der erste advocatus-Lauf erreichte mitten in der Sichtung die maximale
> Schrittzahl und meldete bereits verifizierte Teilbefunde (Whitelist/Pinning, Lock-Hierarchie, Name-Duplikat-
> Schutz, Artwork-Confinement, `.env`-Schutz) sowie die Befunde 1–5. Der Lauf wurde mit exakt diesem Kontext
> fortgesetzt; der folgende Abschlussbericht ist die ungekürzte finale Endfassung dieses (fortgesetzten) Laufs.
> Der Haupt-Reviewer hatte zusätzlich die Punkte (a) doppelte Emby-Last bei Apply, (b) `_find_boxset`-
> Duplikatrandfall, (c) `delete_emby=true` bei deaktiviertem Connector (stille Pending-Reste + fehlendes
> UI-Feedback) und (d) Theme-Auto-Save-DNS-Kopplung nachgereicht; sie sind im Bericht eingearbeitet.

## Verifizierte Übereinstimmungen

Die folgenden, vom Haupt-Reviewer bereits statisch gesicherten Befunde wurden gegen den Worktree-Code gegengeprüft und bestätigt (keine Redundanz, nur Beleg-Komprimierung):

- **Whitelist / `::ffff:`-Doppelprüfung / Pinning / Redirect-Block / Sanitizer** — `emby_client.py:96-243` (`is_allowed_emby_ip`, `resolve_and_validate_ips`), `:316-392` (IP-gepinnter Request, 3xx → `EmbyRedirectError`, `sanitize_emby_text` vor Fehlerweitergabe). 169.254/16 ist korrekt aus der Whitelist entfernt (nur 127/8, 10/8, 172.16/12, 192.168/16, 100.64/10, `::1`, `fc00::/7`, `fe80::/10`).
- **Lock-Hierarchie** — `profile_op_lock(pid) → _collections_lock → _pending_lock` in allen geprüften Pfaden eingehalten. `get_profile_operation_lock` liefert `threading.RLock` (`collections.py:55-63`), `_pending_lock = threading.RLock()` (`emby_pending.py:29`). `_mark_evicted_profiles_conflict` läuft außerhalb des Pending-Locks (`emby_pending.py:209-220`) — kein Inversions-Deadlock.
- **Name-Duplikat-Schutz** — casefold-Uniqueness unter `_collections_lock` in `create_collection` (`collections.py:446-463`) und `update_collection` (`:513-518`). Zwei Profile mit gleichem Namen sind damit lokal verhindert.
- **delete_collection-Vorrang / 500er-Cap / Revisionsschutz** — `emby_pending.py:171-220` (delete_collection ersetzt alle Profileinträge; Cap-Eviction verwirft älteste Nicht-Delete-Einträge; `PendingCapacityError` bei ausschließlich geschützten Löschaufträgen), Revisions-Guard über `expected_revision` (`:238-281`).
- **CSRF / Methoden / Herkunftsschutz** — kein PATCH; `_is_origin_protected_collection_mutation` + `_is_cross_site_browser_request` → 403 Cross-Site auch bei leerem `password_hash` (`auth_middleware.py:8-33`, `:57-60`). Bei gesetztem Passwort greift Session-Auth + `X-CSRF-Token` (`:62-111`).
- **Artwork-Pipeline** — 15 MiB / 36 MP / ffmpeg-Re-Encode, `realpath`/`commonpath`-Confinement + Symlink-Schutz (`collection_artwork.py:72-153`, `:164-207`), Ordner `0o700`, `.tmp`-Datei → `os.replace` atomar.
- **`.env`-Schutz** — `EMBY_API_KEY` in `keys_to_ensure` (`persistence.py:484`), `0o600` auf `.env` (`:445`), `ensure_env_example`/`ensure_env_gitignore` mit `APP_ROOT`-Confinement (`:451-505`), `emby_api_key` in `key_fields` von `handle_api_settings` (`system_api.py:112`, `:122-127`).
- **Processor-Hooks** — alle Emby-Hook-Aufrufe try/except-gekapselt und nicht-blockierend; Connector-Fehler killen keinen Worker-Job (Haupt-Reviewer- und Externer-Reviewer-Beleg).

---

## Befunde

### [wichtig] B1 — Settings-Save an Live-DNS gekoppelt: Theme-/Settings-Speicherung bricht bei nicht auflösendem Emby-Host (Regressionsrisiko gegen #112)

`handle_api_settings` validiert `emby_url` bei **jedem** POST inklusive Live-DNS-Auflösung (`system_api.py:132-153` → `validate_emby_url` + `resolve_and_validate_ips`). Der Theme-Auto-Save postet `...currentSettings` und enthält damit zwangsläufig `emby_url` (`app.js:769-784`). Zwei getrennte Wirkungen:

1. **HTTP 400-Bruch:** Löst der Emby-Hostname gerade nicht auf (NAS aus, Tailscale down, MagicDNS-Fehler), liefert `resolve_and_validate_ips` einen `EmbyConnectionError` (`emby_client.py:228-230`), der in `handle_api_settings` als HTTP 400 endet (`system_api.py:152-153`). Folge: Die Theme-Änderung wird **nicht** gespeichert — und jede andere Settings-Speicherung, die `currentSettings` streut, ebenso. Das ist eine Verhaltensänderung gegenüber #112, wo eine Theme-Änderung nie von Netzwerk-DNS abhing.
2. **Blockierende Auflösung:** `socket.getaddrinfo` wird ohne Timeout aufgerufen (`emby_client.py:228`). Ein systemseitig hängender Resolver (z. B. `.local`/mDNS ohne Antwort) kann den Request-Thread für die Dauer des System-DNS-Timeouts (mehrere Sekunden bis ~30 s) blockieren. Der Save wirkt eingefroren.

**Einordnung:** Kein Datenverlust, kein Sicherheitsleck — aber ein echter UX-/Regressionsbefund. Abmilderung wäre, die Live-DNS-Prüfung nur bei *geändertem* `emby_url` auszuführen (Ist/Soll-Vergleich) oder die Auflösung mit einem kurzen Timeout zu versehen. Für einen Solo-Nutzer im LAN/Tailscale ist die Eintrittswahrscheinlichkeit (Theme wechseln während NAS offline) real. **Nicht blockierend für Abnahme, aber vor Merge mit Alex klären** — siehe „Offene Risiken".

### [wichtig] B2 — `apply_import` re-triggert vollständigen `preview_import`-Scan: doppelte Emby-Last pro Apply

`apply_import` baut `by_emby` über einen **erneuten** vollständigen `preview_import()`-Aufruf auf (`emby_connector.py:897`). Der Nutzer hat die Vorschau bereits einmal geladen (Route `/import/preview`), beim Apply wird der komplette BoxSet-Scan inkl. pro-BoxSet `GET /emby/Items?ParentId=...` (`:848`) ein zweites Mal gegen Emby gefahren. Wirkungen:

- **Doppelte Emby-Last** und verdoppelte Latenz des Apply-Schritts.
- **Rate-Limit-Verbrauch:** Der innere `preview_import` läuft **nicht** durch den HTTP-Rate-Limiter (der sitzt auf Route-Ebene, `system_api.py:22-34`), verbraucht also keinen zweiten 5/min-Slot. Aber der Effekt „Apply kostet faktisch zwei Preview-Scans" bleibt.

**Einordnung:** Kein Korrektheitsfehler — im Gegenteil nutzt Apply die *frische* Vorschau (selbstheilend: zwischenzeitlich gelöschte Emby-Sammlungen landen korrekt unter „nicht mehr gefunden", `emby_connector.py:908-910`). Reines Effizienz-/Latenzproblem. Da Import ein einmaliges Werkzeug ist (ADR-6), akzeptabel; optional als Folgepunkt notieren.

### [wichtig] B3 — `_find_boxset`-Namenssuche als einziger Fallback: Duplikat-BoxSet bei stale `emby_id` + abweichendem Emby-Namen

`_ensure_boxset` sucht zuerst per `emby_id`, fällt bei 404/stale nur auf casefold-Namenssuche zurück (`emby_connector.py:346-374`, insb. `:355-360`). Kombination, die ein Duplikat erzeugt: (1) lokale `emby_id` ist stale (Emby hat neu gescannt und eine neue ID vergeben), **und** (2) der BoxSet-Name in Emby weicht vom lokalen Profilnamen ab (z. B. lokales Rename noch nicht synchronisiert oder Emby-seitig manuell umbenannt). Dann schlägt die Namenssuche fehl, `POST /emby/Collections` legt einen **zweiten** BoxSet an.

**Einordnung:** ADR-3/ADR-7 deklarieren voll-bidirektionale Sync als „nie"; Emby-seitige Manual-Änderungen sind bewusst unsichtbar. Das Duplikat-Risiko ist damit ein akzeptiertes Restrisiko dieser Randkombination, nicht ein neuer Bruch. Wichtig ist nur die Transparenz: Ein späterer Sync kann hier nicht selbstheilen, weil der neue BoxSet eine neue `emby_id` bekommt und das lokale Profil fortan „synced" gegen das Duplikat zeigt. Als dokumentiertes Restrisiko führen, nicht blockierend.

### [kosmetisch] B4 — `delete_emby=true` bei deaktiviertem Connector: stille Pending-Restbestände + fehlendes UI-Feedback

Zwei Teilaspekte:

1. **Kein UI-Feedback:** `delete_collection_in_emby_best_effort` liefert bei inaktivem Connector `{"ok": false, "skipped": true}` (`emby_connector.py:1337-1338`). Das Frontend prüft in der Lösch-Bestätigung nur `emby_delete.queued`/`.conflict` (`nfo_editor.js:2111`) — `skipped` wird weder angezeigt noch erwähnt. Alex sieht „gelöscht" ohne Hinweis, dass Emby gar nicht angesprochen wurde (was bei deaktiviertem Emby gewollt ist, aber unsichtbar bleibt).
2. **Pending-Restbestände:** Bei `delete_emby=True` wird die Pending-Räumung **übersprungen** — `clear_pending_for_profile` läuft nur im `not delete_emby`-Zweig (`collections.py:740-745`). Bei deaktiviertem Emby entsteht also **kein** `delete_collection`-Pending-Eintrag, aber **vorhandene** Resteinträge (z. B. `assign_item`) des gelöschten Profils bleiben in `emby_pending.json` liegen, bis wieder ein Sync läuft. Selbstheilung existiert: `_process_pending_entry` entfernt Einträge für nicht mehr vorhandene Profile (`emby_connector.py:616-621`) — aber erst nach Wiederaktivierung von Emby + manuellem Sync.

**Einordnung:** Harmlos (Referenzen auf gelöschte `profile_id`, werden gefiltert), aber unsauber. Empfehlung: `clear_pending_for_profile` auch im `delete_emby=True`-Pfad vor dem Emby-Löschversuch räumen, damit keine verwaisten Einträge zurückbleiben.

### [kosmetisch] B5 — `_find_boxset`/Namenssuche + Rename-Rennen (Überschneidung mit B3)

Ergänzend zu B3: Die casefold-Namenssuche (`emby_connector.py:356-360`) und die NFO-Rename-Propagation (`collections.py:537-591`) sind korrekt seriell. Das verbleibende Rennen ist deckungsgleich mit B3 (stale `emby_id` + abweichender Emby-Name) und wird dort geführt. Kein separater Befund.

---

## Fehlalarme

- **Artwork-GET unauthentifiziert / `Cache-Control: private, max-age=300` (`system_api.py:1434-1447`)** — **kein neues Informationsleck.** Bei gesetztem `password_hash` unterliegt der GET der regulären Session-Auth (`auth_middleware.py:62-97`); bei leerem Passwort ist die gesamte App bewusst offen (LAN/Tailscale-only, F1-A). `private` schließt Shared-Cache-Leaks aus. Die `max-age=300` ist ein lokaler Browser-Cache des einzigen Nutzers. Konsistent zum bestehenden Auth-Modell.
- **`.env`-Injection über `save_env_keys`** — **Fehlalarm.** `save_env_keys` schreibt zwar `f'{k}="{val}"\n'` (`persistence.py:421`, `:428`), aber `validate_emby_api_key` blockiert Quotes/Steuerzeichen (`emby_client.py:76-93`) und wird vor dem Speichern in `handle_api_settings` erzwungen (`system_api.py:122-127`). Maskierte Werte (`****`) und Leerzeichen-only werden bereits davor als 400 abgewiesen (`system_api.py:117-121`). Keine Injection für `EMBY_API_KEY` möglich.
- **Rate-Limit 5/min teilt sich test/sync/import/preview/apply** — **kein nutzerseitiger Deadlock.** Der normale Import-Dialog (preview → apply) + ein Sync-Klick = 3 Slots; die 429-Meldung wird über das `fetchCollectionJson`-Statusbanner sichtbar angezeigt (Haupt-Reviewer verifiziert). Solo-Nutzer-Szenario bleibt unter 5/min. Tight, aber funktional.

---

## Offene Risiken / Handtest-Pflichten für Alex

1. **[wichtig] Theme-/Settings-Save bei offline-DNS (B1):** Alex soll prüfen: Emby-URL auf einen Hostnamen setzen (nicht IP), NAS/Tailscale trennen, dann das Farbthema wechseln. **Erwarte:** Theme wird trotzdem gespeichert oder es erscheint eine klare Fehlermeldung. **Wenn nicht / hängt:** B1 ist real und vor Merge zu entscheiden (Option: DNS-Prüfung nur bei geänderter URL, oder Timeout auf `getaddrinfo`).
2. **[Live-NAS] Emby-Body-Limit beim Base64-Push (ADR-4):** Nur real am NAS prüfbar — ein ~15-MiB-Cover als Base64 (~20 MB) an `POST /emby/Items/{id}/Images/Primary`. Fallback laut Briefing: aggressiveres `-q:v`. Möglicher 413 nicht geraten.
3. **[Live-NAS] `ImportCollections`-Schalter / Emby-Version:** Verbindungstest und Import-Preview zeigen Servername/Version/Locations; ob die Emby-Instanz `ImportCollections` überhaupt erlaubt, zeigt erst der reale Import an 4–6 bestehenden Sammlungen.
4. **[Live-NAS] Echtes Pfadpräfix:** `emby_local_path_prefix` ↔ `emby_remote_path_prefix` bleiben leer, bis die Locations-Liste im Verbindungstest das reale Präfix zeigt; bis dahin greift der ProviderIds/Titel+Jahr-Fallback. Unverifiziert, bis Alex „Als Emby-Pfad übernehmen" real ausführt.
5. **Duplikat-BoxSet-Randfall (B3):** Vor Merge als dokumentiertes Restrisiko akzeptieren oder per Folgepunkt festhalten. Kein Handtest nötig, aber Bewusstsein: Emby-manuelle Umbenennung + Neuscan kann ein Duplikat erzeugen.
6. **Pending-Restbestände bei `delete_emby=true` + Emby deaktiviert (B4):** Nach Löschvorgang mit angehakter Checkbox bei deaktiviertem Emby einmal `emby_pending.json` sichten; Resteinträge selbstheilen erst beim nächsten Sync.

---

## VERDICT: APPROVE

Kein [kritisch]-Befund gefunden; die dokumentierten [wichtig]-Befunde (B1–B3) sind Regressions-/Effizienz-/Restrisiko-Themen, keine Abnahme-Blocker. Abnahme empfohlen unter der Bedingung, dass B1 (Theme-Save bei offline-DNS) als offener Punkt vor/nach Merge mit Alex geklärt und die Live-NAS-Handtest-Punkte 2–4 vor dem produktiven Rollout real am NAS bestätigt werden.
