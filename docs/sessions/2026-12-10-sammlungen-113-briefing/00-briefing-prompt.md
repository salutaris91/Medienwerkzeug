# Auftrag an `ceo-planner` — Vollplanung (`Modus: briefing`, `ohne plan-reviewer`) für `ROADMAP #113`: Sammlungen Stufe 2 (Emby-Anbindung, Bestands-Import, Nachreich-Liste & Sammlungs-Cover)

## 1. Modus, Rollen & strikte Laufzeit-Grenzen

- **Modus:** `Modus: briefing` — **`ohne plan-reviewer`** (Alex hat ausdrücklich einen schlanken Einzellauf ohne zusätzlichen `plan-reviewer` gewünscht; die Gegenprüfung des technischen Briefings vor FP2 übernimmt der aufrufende äußere Agent).
- **Zu konsultierende Subagenten:** `produktberater`, `advocatus`, `grafiker`, `scout` (übergib jedem Subagenten im Task-Aufruf dieses verifizierte Faktenpaket + den Pfad zu `marktrecherche.md`, damit kein Subagent das Repository flächig absucht!).
- **Verbotene Subagenten:** Rufe **niemals** `rechercheur`, `repo-operator`, `pr-operator` oder `plan-reviewer` auf!
- **Strikte Pfad-Sandbox (`--dir`):** Dein Arbeitsverzeichnis ist `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113`. Lies und schreibe **ausschließlich** Pfade unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113`! Greife niemals auf Pfade außerhalb dieses Worktrees zu und lies niemals `.env`-Dateien.
- **Hinweis zu nicht existierenden optionalen Projektdateien:** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren in diesem Projekt **nicht** (bitte nicht danach suchen und nicht als fehlend beanstanden; die verbindlichen UI-/CSS-Tokens stehen in `gui/static/style.css` und in der Stufe-1-Session `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-112-beratung/grafiker.md`).
- **Git-Zustand im Worktree (verifiziert durch Aufrufer):**
  `## feat/collections-113` (frisch abgezweigt von `main` `bf10ceb`, **nicht** `main`; keine Code-Änderungen und keine Git-Operationen durch das Planungsteam — es werden ausschließlich die Session-Artefakte unter `docs/sessions/2026-12-10-sammlungen-113-briefing/` geschrieben).

---

## 2. Ziel & bereits von Alex entschiedene FP1-Leitplanken (wörtliche Zitate)

### Auftrag von Alex
- `Alex: „Lies STAND.md und lass uns ROADMAP #113 (Sammlungen Stufe 2: Emby-Anbindung, Bestands-Import und Sammlungs-Cover) planen.“`
- **FP1-Entscheidungen & Klasse-B-Planungsfreigabe von Alex (2026-12-10) auf die Vorab-Klärung von `sicherheits-frage`, `design-frage` und NAS-Pfadfrage:**
  - `Alex: „ich glaube die pfade weichen ab aber weiß es nicht genau; ansonsten wie empfohelkn; lass uns nur bei dem kreativteam etwas token sparen und nur einen Durchlauf“`

### Was Alex damit in FP1 verbindlich entschieden hat (NICHT als Blocker über `informationsbedarf.md` zurückfragen, sondern als bestätigte FP1-Grundlage ins Briefing einbauen!):
1. **`sicherheits-frage` entschieden → Option 1A (Strikter LAN-/Tailscale-only-Modus + `.env`-Maskierung):**
   - `emby_url` erlaubt ausschließlich `http://` und `https://` zu privaten LAN-, Loopback- oder Tailscale-CGNAT-IPs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `::1`, `fc00::/7`, `fe80::/10`). Öffentliche Internet-IPs/-Hosts werden hart abgewiesen (`HTTP 400` / Validierungsfehler).
   - **DNS-Rebinding-Schutz & Redirect-Sperre:** Hostnamen werden vor dem Verbindungsaufbau aufgelöst, jede aufgelöste IP wird gegen die Private-/Tailscale-Whitelist geprüft und der TCP/TLS-Socket (`http.client.HTTPConnection` / `HTTPSConnection` mit korrektem `Host`-Header bzw. TLS-SNI `server_hostname`) wird direkt an die geprüfte IP gebunden. Redirects (`301/302/303/307/308`) werden **nicht** automatisch mit `X-Emby-Token` verfolgt.
   - **Token-Schutz:** `EMBY_API_KEY` wird **ausschließlich** in `.env` über `save_env_keys` / `load_env_keys` gespeichert, in `GET /api/settings` via `mask_credential()` maskiert (`****...`), nur als Header `X-Emby-Token` gesendet (niemals Query-`?api_key=`) und niemals in Logs, Fehlermeldungen, `settings.json`, `data/collections/*.json` oder `data/emby_pending.json` geschrieben.
2. **`design-frage` entschieden → Ansatz A (Komplett-Ausbau in 2 Etappen inkl. Besitzregel, `data/emby_pending.json`, Bestands-Import-Dialog mit Konfliktauflösung & Sammlungs-Cover/-Hintergrund-Upload):**
   - **Besitzregel:** Lokale Sammlungs-Profile (`data/collections/<uuid>.json`) sind die führende Quelle im Medienwerkzeug; NFO-`<set>` bleibt das dauerhafte Datei-Sicherheitsnetz auf dem NAS (Alex' Emby schreibt NFOs via `BaseNfoSaver` zurück und erhält `<set>`-Blöcke unverändert). Emby wird nicht-blockierend über `EmbyConnector` + eigene atomare Nachreich-Liste `data/emby_pending.json` (getrennt von `sync_ledger.json`) synchronisiert.
   - **Bestands-Import:** Eigener „Aus Emby importieren…“-Vorschau- und Konfliktauflösungs-Flow im Sammlungs-Verwaltungsdialog (holt bestehende Emby-Sammlungen wie `Doku - Checker Tobi`, `Doku - Entdeckung der Welt (ÖR)`, `Doku - Es war einmal...`, `Weihnachten` inkl. `Overview`, Mitgliedern und optional bereits in Emby vorhandenen Bildern kontrolliert herein — niemals stilles Überschreiben).
   - **Sammlungs-Cover (`2:3` `Primary`) & Hintergrund (`16:9` `Backdrop`):** Upload + lokale Persistenz + Vorschau im Verwaltungsdialog + Base64-Push an Emby + vorbereitete Datei-/ID-Schnittstelle für spätere KI-Cover (`ROADMAP #110`).
3. **NAS-Pfad-Unsicherheit berücksichtigt → Optionales Pfad-Präfix-Mapping + Pfad-Anzeige beim Verbindungstest:**
   - Da Alex vermutet, dass die Pfade zwischen Medienwerkzeug-Container (`/media/...`) und Emby auf `nas-ts` abweichen, es aber nicht auswendig weiß, braucht die Emby-Konfiguration in den Einstellungen:
     - ein optionales Pfad-Mapping (`emby_local_path_prefix`, z. B. `/media`, und `emby_remote_path_prefix`, z. B. `/volume1/media` — wenn leer oder identisch: 1:1-Durchreichung),
     - beim Button **„Verbindung testen“** neben Servername & Emby-Version auch die Rückgabe/Anzeige der von Emby selbst gemeldeten Bibliotheks-Wurzelpfade (`GET /emby/Library/VirtualFolders` → `Locations`), damit Alex sofort sieht, wie Emby seine Ordner sieht (und ggf. ein Ein-Klick-Übernehmen oder klares Ausfüllen möglich ist), plus einen robusten Item-Auflösungs-Fallback (primär gemappter Pfad, sekundär `ProviderIds` `Tmdb`/`Tvdb`/`Imdb` + Titel/Jahr-Abgleich, falls Pfad-Präfix noch leer ist).

---

## 3. Verifizierter Codebase-Ist-Zustand & Dossier (damit kein Subagent crawlen muss!)

Lies zuerst das vorbereitete Dossier:
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/marktrecherche.md`
- Optional bei Bedarf der Rückblick auf `#112`: `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/ROADMAP.md` (Zeilen `2748–2803`) und `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-112-beratung/synthese.md`.

### Exakte bestehende Code-Anker im Worktree (`/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/...`):

1. **Sammlungs-Profil-Store & Connector-Protocol (`gui/core/collections.py`, Zeilen `1–732`):**
   - `VALID_SYNC_STATES = {"local", "pending", "synced", "conflict"}` (Z. 34).
   - `MediaServerConnector(Protocol)` (Z. 56–72): hat bereits `connector_id: str`, `sync_collection(self, collection: dict) -> dict`, `delete_collection(self, collection: dict) -> dict`, `health_check(self) -> dict` (darf für `#113` bei Bedarf abwärtskompatibel um Import-/Pending-/Artwork-Methoden ergänzt oder in ein neues Modul `gui/core/media_server_connectors.py` bzw. `gui/core/emby_connector.py` implementiert werden).
   - Gespeichertes Profil-Schema (`_normalize_stored_profile`, Z. 198–232):
     `id` (UUID-v4), `name`, `description`, `tmdb_collection_id`, `created_at`, `updated_at`, `emby_id` (`str | None`), `sync_state` (`local|pending|synced|conflict`), `connector_hint` (`str`), `cover_artwork_id` (`str | None`), `backdrop_artwork_id` (`str | None`), `items` (`[{"nfo_path": canonical_realpath, "media_type": "movie"|"doku"|"tvshow", "title": str, "updated_at": str}]`).
   - CRUD & Reverse-Index: `list_collections()` (Z. 299), `get_collection()` (Z. 305), `create_collection()` (Z. 318), `update_collection()` (Z. 379 — benennt bereits `<set>` in allen `items[]`-NFOs um), `delete_collection()` (Z. 486 — bereinigt `<set>` in allen `items[]`-NFOs), `sync_media_collections()` (Z. 554), `promote_collection_item_path()` (Z. 658).
   - **Wichtiger Architektur-Hinweis zu Sammlungs-Artwork-Speicherung:** `_STAGED_ARTWORK_REGISTRY` in `gui/mw_metadata.py:4401–4485` ist ein **flüchtiger** `/tmp`-Speicher (15 Minuten TTL, für Schritt-3-Kandidaten). Ein gespeichertes Sammlungs-Cover/-Backdrop muss dagegen **dauerhaft** im `data/`-Volume überleben (z. B. unter `data/collections/artwork/<collection_uuid>_cover.jpg` und `<collection_uuid>_backdrop.jpg` mit `0o700`-Ordner und strengem `UUID_V4_RE`- + `realpath`/`commonpath`-Confinement!), damit Vorschau im Verwaltungsdialog und ein späterer Nachreich-Push an Emby auch nach Container-Neustart funktionieren. Für die Validierung & Konvertierung beim Upload stehen `decode_and_validate_uploaded_image(data_url, max_bytes=15*1024*1024)` (`gui/mw_metadata.py:1382`), `_validate_image_bytes_for_reencode(raw_bytes)` (`gui/mw_metadata.py:4561`, prüft Magic Bytes, Mindestgröße `>= 320x180` und Decompression-Bomb-Cap `<= 36 MP`) sowie `reencode_artwork_to_jpeg(in_path, out_path)` (`gui/core/media.py`) fix und fertig bereit!

2. **Settings, `.env`-Maskierung & CSRF-Routen (`gui/core/persistence.py`, `gui/api/system_api.py`, `gui/core/auth_middleware.py`):**
   - `DEFAULT_SETTINGS` (`gui/core/persistence.py:143–228`): hat bereits `"media_server": ""` (Z. 207). Hier können neutralisierte Defaults wie `"emby_url": ""`, `"emby_enabled": False`, `"emby_local_path_prefix": ""`, `"emby_remote_path_prefix": ""` ergänzt werden.
   - `.env`-Handling (`gui/core/persistence.py:369–499`): `load_env_keys()`, `save_env_keys()`, `ensure_env_example()` (`keys_to_ensure = ["TMDB_API_KEY", "TVDB_API_KEY"]` → um `"EMBY_API_KEY"` ergänzen), `mask_credential()`, `is_masked()`.
   - `handle_api_settings()` (`gui/api/system_api.py:81–153`): validiert `key_fields` (lehnt `****`-Maskenwerte und reine Leerzeichen mit `HTTP 400` ab), extrahiert `env_updates` nach `.env` und hängt in `GET /api/settings` maskierte Keys an.
   - **CSRF-Pflicht (`gui/core/auth_middleware.py:66` & `gui/static/app.js:35`):** Die zentrale CSRF-Prüfung und der Frontend-Fetch-Wrapper prüfen `('POST', 'PUT', 'DELETE')` — **niemals `PATCH`-Routen definieren**, sondern ausschließlich `GET`, `POST`, `PUT`, `DELETE`!
   - Bestehende Sammlungs-Endpunkte in `gui/api/system_api.py:1080–1172`: `GET|POST /api/collections` und `GET|PUT|POST|DELETE /api/collections/<collection_id>`.

3. **Worker-Transfer-Hooks (`gui/workers/processor.py`):**
   - Film-/Einzeldoku-NAS-Transfer: Zeilen `300–358` (direkt nach `promote_collection_item_path(...)` und `_sync_collections_index_safe(...)`, wenn `nas_nfo_path` auf dem NAS liegt).
   - Serien-/Doku-Serien-NAS-Transfer (`show_metadata_nas_transfer`): Zeilen `470–497` (direkt nach `promote_collection_item_path(outbox_tvshow_nfo, nas_tvshow_nfo, ...)` und `_sync_collections_index_safe(...)`).
   - NFO-Agent (`tool_nfo_agent`, Zeilen `3484–3810`): patcht bestehende NAS-/Outbox-NFOs direkt vor Ort und ruft `_sync_collections_index_safe` auf — auch hier soll bei aktivem Emby-Connector die geänderte Sammlungs-Zuweisung (Hinzufügen **und** Entfernen aus abgewählten Sammlungen!) angestoßen bzw. bei Nichterreichbarkeit in `data/emby_pending.json` eingereiht werden.

4. **Profil-Weiche Medienserver (`gui/core/artwork_validators.py:1–65, 430–456`):**
   - `get_validator(server_name)` schaltet anhand von `settings.get("media_server")` zwischen `emby`, `jellyfin` und `plex`. Analog dazu soll eine Connector-Factory anhand `media_server` + `emby_enabled` arbeiten (`emby` → `EmbyConnector`; `jellyfin`/`plex`/deaktiviert → sauberer `NullMediaServerConnector` bzw. klarer Hinweis im UI, ohne falsche Versprechen für ungetestetes Jellyfin/Plex).

5. **Frontend-Bestand (`gui/static/index.html`, `gui/static/app.js`, `gui/static/js/nfo_editor.js`, `gui/static/style.css`):**
   - Einstellungen Medienserver-Dropdown: `gui/static/index.html:1341–1351` (`<select id="settings-media-server">`), geladen in `gui/static/app.js:7957`, gespeichert in `gui/static/app.js:9247`; Maskierte Input-Helfer für API-Keys existieren in `gui/static/app.js:750–830` (getestet in `tests/frontend/masked_input.test.js`).
   - Sammlungs-Dialoge: `#collections-new-dialog` (`gui/static/index.html:2220–2242`, Hinweis-Text Z. 2234 verweist noch auf „erst mit der Emby-Anbindung (ROADMAP #113)“ → in `#113` passend aktualisieren!) und `#collections-manage-dialog` (`gui/static/index.html:2244–2258` sowie `gui/static/js/nfo_editor.js:1495–1910`, wo Z. 1709 aktuell statisch `"Lokal · NFO"` rendert!).
   - Sammlungs-CSS & 5 Themes: `gui/static/style.css:5380–5860` (`.mw-collection-status-badge` ab Z. 5756). Cache-Buster in `gui/static/index.html` (`style.css?v=...` und `app.js?v=145`, Z. 2260) muss bei Frontend-Änderungen synchron hochgezählt werden!

---

## 4. Konkrete Planungsfragen an das Team (für `briefing.md` & Etappen-Schnitt)

1. **Sauberer 2-Etappen-Schnitt unter Einhaltung des Diff-Budgets (`<= 80 KB` Gesamt-Diff je Etappe, neue Testdateien je `<= 40 KB`):**
   - Wie schneiden wir **`E1` (Backend: Sicherheits-HTTP-Client mit IP-Pinning, `EmbyConnector`, `.env`/`settings`, `data/emby_pending.json`, persistentes Sammlungs-Artwork-Backend, REST-Endpunkte für Test/Sync/Import-Preview/Import-Apply/Artwork & `processor.py`-Hooks + `API.md` + Backend-Tests)** und **`E2` (Frontend & Styling: Emby-Einstellungsblock inkl. maskiertem Key, Pfad-Mapping & „Verbindung testen“ mit erkannten Emby-Pfaden, Erweiterung `#collections-manage-dialog` um echte Status-Badges, „Jetzt mit Emby abgleichen“, Cover/Backdrop-Upload & Vorschau, „Aus Emby importieren…“-Konfliktdialog, 5-Theme-WCAG-AA-Kontraste, Cache-Buster & Frontend-Tests + `ROADMAP.md`-Update)** so präzise, dass `E1` rein additiv/kompatibel zum bestehenden `#112`-Frontend ist und jede Etappe sicher unter `80 KB` Diff bleibt?
2. **Exakter Synchronisations- & Pending-Lebenszyklus (`data/emby_pending.json`):**
   - Welche Operationen landen in `data/emby_pending.json` (z. B. `assign_item`, `remove_item`, `sync_metadata`, `push_artwork`, `delete_collection`), wie werden Einträge dedupliziert, wann werden sie abgearbeitet (direkt best-effort nicht-blockierend nach Transfer/Profil-Update + manuell über „Jetzt mit Emby abgleichen“ + ggf. harmloser Nachhol-Versuch), und wann wechselt `sync_state` eines Profils ehrlich zwischen `local`, `pending`, `synced` und `conflict` (inkl. `connector_hint` als menschenlesbarer letzter Status-/Fehlerhinweis)?
   - Was passiert beim **Löschen** einer bereits mit Emby verknüpften Sammlung (`emby_id` gesetzt)? Soll der In-Dialog-Löschschritt eine klare Checkbox bieten (*„Sammlung auch in Emby löschen (Medien bleiben erhalten)“*, abgesichert durch den harten `Type == "BoxSet"`-Vorab-Check), oder standardmäßig in Emby mitlöschen? (Von `produktberater`/`grafiker`/`advocatus` sauber abwägen; falls eine offene Detailfrage für Alex bleibt, für FP2 in `ALEX_ZUSAMMENFASSUNG.md` sammeln.)
3. **Bestands-Import & Selbstheilung (`Aus Emby importieren…`):**
   - Wie läuft der 2-stufige Import (`GET / POST preview` → Nutzer prüft Liste & Konflikte → `POST apply`) ab, wie werden bestehende Emby-Mitglieder über das (ggf. gemappte) Pfad-Präfix den lokalen NAS-NFOs in `items[]` zugeordnet, und sollen bereits in Emby gesetzte Sammlungs-Cover (`ImageTags.Primary` / `BackdropImageTags`) beim Import optional gleich als lokale Profil-Vorschau heruntergeladen & per `ffmpeg` re-encodiert werden?

---

## 5. Pflicht-Artefakte & exaktes Ausgabeformat

1. **Ungekürzte Rohoutputs aller 4 Subagenten** speichern unter:
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/produktberater.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/advocatus.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/grafiker.md`
   - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/scout.md`

2. **Technisches Briefing (`--expect`):**
   `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/briefing.md`
   Exakt nach dem Plan-Vertrag (Frontmatter mit `kind: plan`, `status: draft`, `approved_by: alex`, `approved_on: YYYY-MM-DD`, `approval_quote: "<Alex' Freigabe wörtlich nach Freigabepunkt 2>"`), mit:
   - `## Freigabe-Zitate & Prozess-Kontext` (inkl. wörtlicher FP1-Zitate von Alex),
   - `## 1. Problemstellung`,
   - `## 2. Zielnutzer`,
   - `## 3. Akzeptanzkriterien` (als ausführbare Testfälle formuliert: „Es prüft, dass …“, nummeriert nach Etappen `E1-AK1..`, `E2-AK1..`),
   - `## Etappen` (`### E1 — ... (roadmap#113)` und `### E2 — ... (roadmap#113)`, jeweils mit `Ziel`, `Akzeptanzkriterien`, eng benannten `Erlaubte Dateien` — Produktivdateien einzeln, Tests bei additivem `E1` als neue Einzel-Testdatei `tests/test_roadmap_113_e1_emby_connector.py` und bei UI-Etappe `E2` mit Test-Globs `tests/test_*.py`, `tests/**/test_*.py`, `tests/**/*.test.js` ohne `conftest.py`/`tests/fixtures/**` — sowie `Diff-Schätzung` `<= 80 KB` und `Abbruchkriterium`),
   - dokumentiertem Team-Dissens & verworfenen Alternativen mit Rollen-Zuordnung (`[produktberater]`, `[advocatus]`, `[grafiker]`, `[scout]`),
   - `## 4. Bewusst verworfen (Scope-Eingrenzung)`,
   - `## 5. Quellen, Referenzen & Lizenzen` (`Referenzen / Inspirationsquellen`, `Third-Party-Code / Bibliotheken (inkl. Lizenz)`, `Assets / Icons / Fonts / Screenshots / Designs`, `Lizenzstatus / offene Freigaben`),
   - Zeitschätzung getrennt nach KI-Umsetzung vs. menschlicher Review-/Live-NAS-Abnahmezeit.

3. **Klartext-Zusammenfassung für Alex (`--expect`):**
   `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/ALEX_ZUSAMMENFASSUNG.md`
   Maximal eine Bildschirmseite, Alltagssprache ohne unerklärte Fachbegriffe, exakt mit den Abschnitten:
   - `# Zusammenfassung für Alex: ...` (+ kurzer kursiver Hinweis auf das separate technische `briefing.md` unter `docs/sessions/2026-12-10-sammlungen-113-briefing/briefing.md`),
   - `## Was wird gemacht?`,
   - `## Warum?`,
   - `## Risiken in Klartext`,
   - `## Offene Fragen an dich` (falls Detailfragen für FP2 offen sind, jeweils mit kurzer Executive Recommendation; sonst klar sagen, dass keine offenen Fragen bestehen),
   - `## Deine Entscheidung` (`- [ ] Freigabe — weiter zur Ausführung` / `- [ ] Rückfragen (siehe oben) — Session geht in eine weitere Runde`).

4. **Nur im Notfall bei wirklich fehlender blockierender Grundlage (`--info-request`):**
   Schreibe ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-collections-113/docs/sessions/2026-12-10-sammlungen-113-briefing/informationsbedarf.md` mit `## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)` und `## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)` und stoppe ohne `briefing.md`. (Wenn alle Fakten oben und in `marktrecherche.md` ausreichen, lege `informationsbedarf.md` **nicht** an!)

Stoppe sauber bei Freigabepunkt 2 (`status: draft` in `briefing.md`) und triff keine Entscheidungen anstelle von Alex.
