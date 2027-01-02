# Medienwerkzeug API-Dokumentation 📡

Diese Datei dokumentiert die REST-Endpunkte des Medienwerkzeug-Backends. Die
Kommunikation erfolgt via JSON.

## Architektur

Das Backend ist eine **Flask-App** (`gui/main.py`), die ihre Endpunkte über
**Blueprints** unter dem Präfix `/api` registriert. Jede Domäne hat ein eigenes
Modul unter `gui/api/`:

| Blueprint | Modul | Zuständigkeit |
|-----------|-------|---------------|
| `system_api` | `gui/api/system_api.py` | Status, Einstellungen, Statistik, Logs, Profile |
| `project_api` | `gui/api/project_api.py` | Inbox-Projekte scannen, bereinigen, Smart Inbox |
| `nas_api` | `gui/api/nas_api.py` | NAS-Serien/-Staffeln, Duplikate, Health-Scan |
| `search_api` | `gui/api/search_api.py` | Metadaten-Suche, Episoden-Matching, Schätzung |
| `queue_api` | `gui/api/queue_api.py` | Job-Queue, Verarbeitung |
| `nas_renamer_api` | `gui/api/nas_renamer_api.py` | NAS-Renaming mit Vorschau, Ausführung und Rollback |

Server-Start und Browser-Öffnung laufen über `gui/main.py`. Lokal läuft die App
auf `http://127.0.0.1:5001`.

> **Hinweis zu Alias-Routen:** Einige Endpunkte existieren in zwei Schreibweisen
> (z. B. `/api/paths-clean` und `/api/paths/clean`) aus Kompatibilitätsgründen.
> Unten ist jeweils die kanonische Variante dokumentiert.

---

## system_api — Status & Konfiguration

### `GET /api/healthz`
Minimaler Healthcheck für Start- und Restart-Logik. Greift nicht auf Jobs,
NAS, Settings oder Dateisystem-Scans zu und soll schnell antworten.
```json
{ "ok": true }
```

### `GET|POST /api/status`
Server- und Inbox-Status. Liefert u. a. NAS-Status, Projektliste sowie die
Ordnergrößen für die Überwachung.
```json
{
  "nas_status": "connected",
  "inbox_path": "…/Medien Input",
  "outbox_path": "…/Medien Output",
  "projects": ["Projekt_1"],
  "streamfab_downloads": [],
  "inbox_size_gb": 1.52,
  "outbox_size_gb": 0.87
}
```

### `GET /api/system/mounted-roots`
Nur-Lese-Endpunkt für die Ordner-Auswahl (in `auth_before_request` strikt auf `GET` begrenzt vor `onboarded` freigegeben; bei gesetztem App-Passwort regulär mit Session-Authentifizierung geschützt). Liefert unter `MW_RUNTIME=docker` die aus `/proc/self/mountinfo` hart gefilterten, nicht-systemischen Container-Mounts (`source: "docker_mount"`, `5 s` Prozess-Cache) sowie bereits konfigurierte, existierende Nicht-Cloud-Ordnerwurzeln (`source: "configured"`, per `realpath` dedupliziert). Unter `desktop` findet kein automatischer Dateisystem-Scan statt (`docker_mount`-Liste leer).
```json
{
  "runtime": "docker",
  "roots": [
    {
      "path": "/media",
      "label": "media",
      "free_bytes": 536870912000,
      "total_bytes": 1099511627776,
      "access_state": "writable",
      "writable": true,
      "sample_subfolders": ["Filme", "Serien"],
      "source": "docker_mount"
    }
  ]
}
```

### `GET|POST /api/settings`
Liest (GET) bzw. speichert (POST) die Konfiguration (`settings.json`).
**Security:** Sensitive Felder (`telegram_token`, `whatsapp_apikey`, `tmdb_api_key`, `tvdb_api_key`, `emby_api_key`) werden beim Lesen maskiert (z. B. `****abcd`). Werden maskierte Werte oder Leerzeichen gepostet, lehnt das Backend sie mit HTTP `400` ab. API-Keys für TMDB, TVDB und Emby (`EMBY_API_KEY`) werden ausschließlich in `.env` (`0o600`, geschützt durch `env_lock`) gespeichert — niemals in `settings.json`; schlägt das Schreiben von `settings.json` fehl, werden zuvor geänderte `.env`-Keys (inkl. neu gesetzter Keys) vollständig zurückgerollt. Alle mutierenden `/api/*`-Routen (`POST`, `PUT`, `DELETE`, `PATCH`) blockieren Cross-Site-Browser-Requests (`Sec-Fetch-Site: cross-site` oder fremder `Origin`) unabhängig vom App-Passwort mit HTTP `403`.
**Pfad-Härtung (ROADMAP #116 / #121):** Nicht-leere Pfade in `inbox_dir`, `outbox_dir`, `nas_root`, `pcloud_dir`, `storage_targets[*].root_path`/`.path`, `import_sources` und `local_download_folders`, die (direkt oder per Symlink) auf `/`, System-/Container-Konfigurationsbäume (`/config`, `/etc`, `/private/etc`, `/proc`, `/sys`, `/dev`, `/run`, `/bin`, `/sbin`, `/usr`, `/boot`, `/root`, `/host_mnt`, `/grpcfuse`, `/grpcfs`), das App-Quellverzeichnis (`APP_ROOT`), die konkreten Konfigurationsdateien (`settings.json`, `.env`, `RCLONE_CONFIG`) oder das Persistenzverzeichnis (`DATA_DIR` exakt sowie `collections`, `profiles`, `backups`, `logs`, `quarantine`, `rclone`) zeigen, werden vor dem Schreiben von `.env` und `settings.json` (und ebenso in `/api/onboarding/setup-settings` bzw. `/api/onboarding/test-nas-connection`) mit HTTP `400` abgewiesen (identische Sperre gilt in `get_allowed_roots()` und `is_path_allowed()`).
**Emby-Felder (ROADMAP #113 / #116):** `emby_enabled` (`bool`, Default `false`), `emby_url` (`str`, beim Speichern immer gegen die private LAN-/Tailscale-IP-Whitelist validiert → HTTP `400` bei Verstoß; DNS-Auflösung für Hostnamen ist über einen gekapselten Worker-Thread auf `2,5 s` begrenzt und wird übersprungen, wenn `emby_url` kanonisch unverändert zu einer bereits validen gespeicherten URL ist), `emby_allow_self_signed` (`bool`, Default `false`, strikte Boolean-Prüfung `400` läuft immer zuerst; ist die effektive `emby_url` leer oder `http://`, wird `emby_allow_self_signed` beim Persistieren auf `false` zurückgesetzt; bei `https://` gilt es nur für whitelist-geprüfte private/Tailscale-IPs), `emby_local_path_prefix` (`str`), `emby_remote_path_prefix` (`str`) sowie `emby_api_key` (`.env` → `EMBY_API_KEY`, ohne Anführungszeichen/Steuerzeichen).
**Steuerung für sekundäre Speicherziele (ROADMAP #38):** `secondary_upload_mode` (`"immediate" | "window" | "after_primary"`, Default `"immediate"`), `secondary_upload_window_start` (`HH:MM`, Default `"01:00"`), `secondary_upload_window_end` (`HH:MM`, Default `"07:00"`, darf im Modus `"window"` nicht identisch mit `start` sein, unterstützt Mitternachts-Überlauf z. B. `22:30`–`06:30`) und `secondary_upload_paused` (`bool`, Default `false`). Ungültige Werte liefern HTTP `400` mit `{"error": ..., "field": ...}`; gültiges Speichern weckt den `secondary_transfer_worker`.

### `POST /api/nas/connect`
Versucht das konfigurierte NAS sofort per SMB einzubinden und aktualisiert den
gecachten NAS-Status. Falls das direkte AppleScript-Mounting fehlschlägt, darf
dieser manuelle Endpunkt den Finder-Fallback über den konfigurierten Servernamen
öffnen. Automatische Verarbeitungsläufe unterdrücken diesen Fallback. Liefert eine
verständliche Meldung, wenn Netzwerk, Tailscale oder die im macOS-Schlüsselbund
gespeicherten Zugangsdaten geprüft werden müssen. Wiederholte Mount-Versuche
werden für fünf Sekunden begrenzt.

### `GET|POST /api/stats`
NAS-Speicherbelegung und Konvertierungs-Statistik (gesparter Platz etc.).

### `GET /api/conversion/recommendations` *(Feature 2)*
Empfohlene Encoding-Einstellungen pro Content-Typ, aus der Konvertierungs-Historie.
```json
{
  "recommendations": { "anime": {"optimal_quality": 55, "avg_ratio": 0.38, "sample_count": 42, "confidence": "high"} },
  "global": { "avg_ratio": 0.48, "total_conversions": 301, "total_saved_bytes": 123456 }
}
```

### `GET|POST /api/profile`, `GET|POST /api/profiles`
Einzel-Profil laden/speichern bzw. alle lokalen Profile auflisten.

### `GET|POST /api/collections` · `GET|PUT|POST|DELETE /api/collections/<collection_id>`
- **Regeln, Heuristik & Sendeplatz-Erkennung (`ROADMAP #114`):**
  - **Profil-Regeln:** Optional `match_tags`/`match_terms` (je `<=60`×`80` Z., NFKC/Bindestrich, `match_terms` literal mit End-`*`, kein Regex), `media_types` (`movie|doku|tvshow`), `exclude_genres` (`<=20`×`60` Z.), `rules_configured` (`bool`, Default `false`). `PUT|POST /api/collections/<id>` akzeptiert `add_match_tag`/`add_match_term`, liefert `emby_meta_changed` (reine Regel-Updates lassen `sync_state` unverändert & rufen Emby nicht auf; Schreib-Validierung `400`, Disk-Lese-Fallback `[]`/`false`).
  - **Schutz:** Mutierende `POST`/`PUT`/`DELETE`-Routen unter `/api/collections` blockieren Cross-Site-Requests (`Sec-Fetch-Site: cross-site` / fremder `Origin`) auch ohne Passwort (`403`); `PATCH` → `405`.
  - **`POST /api/collections/match`:** 4-Stufen-Heuristik ohne Sperrlisten → `200 {status, tier1_tag_matches, tier2_text_matches, tier3_core_tags, tier4_other_tags, total_keywords}`.
  - **`POST /api/collections/suggest-rules`:** DE↔EN-Katalog (`name`, Präfix-Strip `"Doku - Afrika"` → `suggested_media_types: ["doku"]`), optional `description` (`str`, `<= 2000` Z., keine Steuerzeichen außer `\t\r\n` → sonst `400`; rein lokale Wortgrenzen-Themenanalyse ohne TMDb-Aufruf und ohne Einfluss auf `cleaned_name`/`suggested_media_types`), optional `selected_tags` (`list[str]`, `<= 60`×`80` Z. ohne Steuerzeichen → sonst `400`; erkennt Geschwister-Tags im Katalog und filtert bereits gewählte Tags kanonisch aus `suggested_tags`), liefert additiv `suggested_word_terms` (max. `8` deduplizierte Einzelwörter `>= 4` Buchstaben aus `name` und `description` ohne DE/EN-Stoppwörter; mehrteilige Namen mit Leerzeichen/`&`/`/` werden nicht als Direkt-Eintrag in `suggested_terms` aufgenommen) + optional `include_items: true` (Lock-frei, `<=15` erlaubte NFOs `<=2 MiB`, `^\d{1,12}$`, `api_key`-/`Bearer`-Maskierung, `10/min` → `429`).
  - **`GET /api/collections/keywords/search?q=<Begriff>&limit=<1..30>`:** DE→EN-Katalog + TMDb `/3/search/keyword` (`30/min` → `429`) → `200 {status, query, keywords, results: [{tag, de_hint}]}`.
  - **`GET /api/collections/keywords/preview?tag=<Schlagwort>&limit=<1..8>` (`ROADMAP #119`):** On-Demand-Beispiel-Filme (Film-only, `discover/movie`, `language=de-DE`, Default `limit=6`, gekappt auf `1..8`). Nur `GET` erlaubt (`POST`/`PUT`/`PATCH`/`DELETE` → `405`). Prüfreihenfolge: (1) Validierung (`tag` mit Steuerzeichen oder `> 80` Z. → `400`; leerer `tag` → `200 {status: "success", tag: "", keyword_id: null, found: false, reason: "empty", movies: []}` ohne Rate-Limit-Verbrauch), (2) eigenes Sliding-Window-Rate-Limit (`15/min` → `429`), (3) lock-freier Prozess-TTL-Cache (`OrderedDict`, max. `128` Einträge, `3600 s`, keine Disk-Persistenz), (4) strikter `casefold`-Keyword-Match gegen TMDb `/3/search/keyword` (kein `results[0]`-/Substring-Match; bei mehreren identischen Treffern kleinste positive `id`; ohne exakten Treffer `200 {..., keyword_id: null, found: false, reason: "no_exact_match", movies: []}`) + `/3/discover/movie` → `200 {status: "success", tag, keyword_id, found, reason: "ok"|"no_movies", movies: [{id, title, year}]}`. Bei fehlendem `TMDB_API_KEY` oder TMDb-Fehler: kein Caching, `api_key`-/`Bearer`-Maskierung im Log und `503 {"status": "error", "error": "Beispiel-Filme derzeit nicht verfügbar."}`.
  - **`/api/metadata/fetch` & Scan-Präfixe:** TMDb-Film/TV (`keywords,translations`) & TVDB (`/extended` `tags`) liefern `0`-Zusatz-Request-`keywords`/`plot_en`/`title_en` (Mediathek ggf. `showcase_prefix`; nie `<tag>` in `.nfo`). Optionale Parameter `filename`/`project_name`, `showcase_prefix`, `include_suggestions` betten `collection_suggestions` neben dem 5-Key-`fields` ein (Single-Provider nur bei `"keywords" in result` oder Opt-in). `/api/scan-project` & `/api/inbox/analyze` liefern zusätzlich `detected_collection_prefix` (`str | null`).
Verwaltet wiederverwendbare, gehärtete Sammlungs-Profile (Emby-Collections) unter `data/collections/<uuid>.json` (Verzeichnismodus `0o700`, serververgebene UUID v4, strikte UUID-/Pfad-Confinement-Prüfung mit HTTP `400` bei Verstoß, `threading.RLock` + atomare `.bak`-Persistenz).
- **CSRF-Schutz:** Ausschließlich über `GET`, `POST`, `PUT`, `DELETE` erreichbar — ausdrücklich **kein `PATCH`** (HTTP `405`).
- **Profil-Schema:** `{id, name, description, tmdb_collection_id, created_at, updated_at, emby_id, sync_state, connector_hint, cover_artwork_id, backdrop_artwork_id, last_synced, pending_conflict, items}` mit kanonischem Reverse-Index `items[]` (`{nfo_path, media_type, title, updated_at}`, nach `realpath` dedupliziert; nach NAS-Transfer in-place von Outbox → NAS promotet), optionalem Baseline-Snapshot `last_synced` (`{emby_id, name, description, tmdb_collection_id, cover_sha256, backdrop_sha256, item_paths, mw_locked, synced_at}`) und optionalem `pending_conflict` (`kind` in `emby_removed_items|emby_renamed|name_drift|unlinked_collision|emby_members_missing|emby_deleted`).
- **`GET /api/collections`:** Strikter Read-Only-Endpunkt ohne Hintergrund-Mutation. Liefert `{"collections": [...], "emby_pending_count": <int>, "media_server": "<str>", "emby_enabled": <bool>, "emby_auto_sync": <bool>}` sortiert nach `updated_at` absteigend (Tie-Breaker `name.casefold()`). `emby_pending_count` summiert offene Lösch-Tombstones aus `data/emby_pending.json` und Profile im Zustand `sync_state == "pending"`; `media_server`, `emby_enabled` und `emby_auto_sync` (Boolean, Default `true`, in `POST /api/settings` konfigurierbar) liefern den aktuellen Medienserver-Kontext.
- **`POST /api/collections`:** Legt ein Profil an (`HTTP 201`, `{"status": "success", "collection": {...}}`; `name` `1..200` Zeichen, case-insensitiv eindeutig → `409`; `description` `0..2000` Zeichen; `tmdb_collection_id` `^\d{1,12}$` oder `null`). Bei `"if_exists": "return"` liefert ein vorhandenes Profil gleicher `tmdb_collection_id` oder gleichen Namens idempotent `HTTP 200` (ergänzt ggf. fehlende `tmdb_collection_id`).
- **`PUT|POST /api/collections/<collection_id>`:** Aktualisiert `name`, `description` und/oder `tmdb_collection_id` (`400` ungültige UUID, `404` unbekannt, `409` Namenskollision). Ändert sich `name`, werden alle regulären, erlaubten NFOs in `items[]` Fingerprint-gesichert (`make_nfo_fingerprint` + 1× Retry bei `NfoConflictError`) unter Erhalt übriger `<set>`-Einträge nachgezogen; nicht mehr vorhandene `outbox_dir`-Pfade werden still bereinigt, unerreichbare Zielpfade erscheinen in `unpatched_paths`.
- **`DELETE /api/collections/<collection_id>`:** Entfernt bei `cleanup_nfos != false` (Default `true`, Body oder Query) genau den `<set>`-Block dieser Sammlung Fingerprint-gesichert aus allen erlaubten NFOs in `items[]` (andere `<set>`-Blöcke bleiben erhalten; fehlende `outbox_dir`-Pfade erzeugen keinen Fehlalarm), löscht `<id>.json`, `.bak` sowie zugehörige lokale Artwork-Dateien (`data/collections/artwork/<id>_*.jpg`) und antwortet mit `{"status": "success", "cleaned_nfo_count": <int>, "unpatched_paths": [...]}`. Optionales `delete_emby` (`bool`, Default `false`, JSON-Body oder Query `?delete_emby=1|0`): löscht bei `true` zusätzlich das Emby-BoxSet — zwingend erst nach `GET`-Verifikation `Type == "BoxSet"` (bei Deaktivierung oder Nichterreichbarkeit als Lösch-Tombstone `delete_collection` in `data/emby_pending.json`, bei `Type != "BoxSet"` blockiert).

### Emby-Anbindung, Zwei-Wege-Reconciler & Sammlungs-Artwork (ROADMAP #113, #117, #118)
Alle Emby-Endpunkte arbeiten strikt im LAN-/Tailscale-only-Modus (Whitelist: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `::1`, `fc00::/7`, `fe80::/10` ohne Zone-ID; öffentliche IPs und `169.254.0.0/16` werden mit HTTP `400` abgelehnt), mit einmaliger DNS-Auflösung + Socket-IP-Pinning, ohne automatische Redirect-Verfolgung und ausschließlich mit `X-Emby-Token`-Header (Token erscheint niemals in Logs, Antworten oder JSON-Stores).
- **Herkunfts- & CSRF-Schutz:** Ausschließlich `GET`/`POST`/`PUT`/`DELETE` (kein `PATCH`, HTTP `405`). Mutierende Anfragen auf `/api/collections/emby/*`, `/api/collections/<id>/resolve`, `/api/collections/<id>/artwork/*` und `DELETE /api/collections/<id>` weisen Cross-Site-Browser-Requests (`Sec-Fetch-Site: cross-site` oder fremder `Origin`) immer mit HTTP `403` ab (auch ohne gesetztes App-Passwort; bei gesetztem App-Passwort greifen zusätzlich Session-Auth + `X-CSRF-Token`).
- **Rate-Limit:** `/api/collections/emby/test`, `/api/collections/emby/sync` und `/api/collections/<collection_id>/resolve` sind auf max. `5` Aufrufe pro `60 s` begrenzt (HTTP `429`).

#### `POST /api/collections/emby/test`
Prüft die Verbindung zu Emby (`GET /emby/System/Info` + `GET /emby/Library/VirtualFolders`). Akzeptiert optional ungespeicherte Parameter `{"emby_url"?, "emby_api_key"?, "emby_allow_self_signed"?}` (leerer/maskierter Key nutzt gespeicherten `EMBY_API_KEY` aus `.env`) sowie rein lesende In-Memory-Vorschaufelder `{"nas_root"?, "storage_targets"?, "sync_categories"?}` für die automatische Stammpfad-Erkennung ohne Persistierung in `settings.json`.
- **Antwort `200`:** `{"status": "success", "ok": true, "connector_id": "emby", "server_name": "...", "version": "...", "server_id": "...", "locations": ["/kino/media/Filme", ...], "locations_ok": true, "locations_error": null, "hint": "Emby 4.8 · nas-ts", "path_mapping": {"status": "detected|identical|ambiguous|no_match", "local_prefix": "...", "remote_prefix": "...", "examples": [{"category", "local_path", "emby_path"}], "candidates": [...], "unmatched_categories": [...]}}`.
- **Fehlercodes:** `400` (ungültige/öffentliche URL, Whitelist-Verstoß, fehlender/ungültiger API-Key, Nicht-Boolean für `emby_allow_self_signed`), `403` (Cross-Site), `429` (Rate-Limit), `502` (Emby nicht erreichbar / Auth abgelehnt / Teilfehler beim Abruf von `/emby/Library/VirtualFolders` mit `ok: false`, `partial: true`, `locations_ok: false`, `locations_error`).

#### `POST /api/collections/emby/sync`
Startet den idempotenten Zwei-Wege-Reconciler (`reconcile_all`): arbeitet zuerst offene Lösch-Tombstones aus `data/emby_pending.json` ab, gleicht alle lokalen Sammlungs-Profile gegen ihre `last_synced`-Baseline ab (`GET + Merge + POST` inkl. `#117`-`LockData`/TMDb-ID-Schutz für freie Themen-Sammlungen, Mitglieder-Abgleich, deterministischem `Backdrop/0`-Ersatz nach `assign_items`, `.nfo`/`tvshow.nfo`-Backfill; noch unverknüpfte Profile ohne in Emby aufgelöste Titel überspringen `POST /emby/Collections` fehlerfrei — im Status `local` bei `0` NAS-Titeln bzw. `pending` bei noch nicht von Emby indexierten NAS-Titeln — jeweils mit Klartext-`connector_hint`, bis mindestens ein Titel aufgelöst ist), übernimmt eindeutig neue Emby-BoxSets automatisch inkl. Cover/Backdrop und `.nfo`-Rückschrieb und markiert echte Widersprüche (Entfernung/Umbenennung/Löschung in Emby, unverknüpfte Kollision, Massendeletions-Bremse) als `pending_conflict` statt stiller Überschreibung.
- **Antwort `200`:** `{"status": "success", "synced": <int>, "pending": <int>, "conflict": <int>, "imported": <int>, "failed": [...]}`.
- **Fehlercodes:** `400` (Emby-Connector inaktiv/unvollständig), `403`, `429`, `502`.

#### `POST /api/collections/<collection_id>/resolve`
Löst einen offenen `pending_conflict` per 1-Klick-Entscheidung auf (`{"action": "accept_emby" | "keep_local"}`). Nur `POST` erlaubt (`GET`/`PUT`/`DELETE`/`PATCH` → `405` mit `Allow: POST, OPTIONS`).
- **`accept_emby`:** Übernimmt den Emby-Stand (bei `emby_deleted`: löscht lokales Profil inkl. `.nfo`-Bereinigung und liefert `{"status": "success", "deleted_local": true, ...}`; bei `emby_renamed`/`name_drift`: benennt Profil + `.nfo`s um → `409` bei Kollision mit drittem Profil; bei `emby_removed_items`/`emby_members_missing`: entfernt Titel lokal + aus `.nfo`s; bei `unlinked_collision`: verknüpft Emby-BoxSet inkl. `.nfo`-Backfill).
- **`keep_local`:** Setzt den lokalen Profil-Stand in Emby durch (bei `emby_deleted`: legt BoxSet inkl. Metadaten, `LockData`, Mitgliedern und Artwork neu an bzw. stellt die Neuanlage bei `0` in Emby aufgelösten Titeln im Status `local`/`pending` bis zum ersten aufgelösten Titel zurück; bei `unlinked_collision` mit bestehender anderer `local_profile_emby_id`: behält bestehende Verknüpfung bei).
- **Antwort `200`:** `{"status": "success", "deleted_local": <bool>, "collection"?: {...}, "reconcile"?: {...}}`.
- **Fehlercodes:** `400` (ungültige UUID/Aktion, kein offener Konflikt, Emby inaktiv), `403` (Cross-Site), `404` (Sammlung fehlt), `405`, `409` (Namenskollision), `429` (Rate-Limit), `502` (Emby-Fehler).

#### `GET|POST|DELETE /api/collections/<collection_id>/artwork/<cover|backdrop>`
Verwaltet dauerhaftes Sammlungs-Artwork unter `data/collections/artwork/<uuid>_cover.jpg` bzw. `_backdrop.jpg` (`0o700`, `realpath`-Confinement).
- **`GET`:** Liefert das re-encodierte JPEG (`Content-Type: image/jpeg`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`; `404` wenn nicht vorhanden).
- **`POST`:** Payload `{"data_url": "data:image/(jpeg|png|webp);base64,..."}` (≤ `15 MiB`, ≥ `320×180`, ≤ `36 MP`, zwingend via `ffmpeg` als EXIF-bereinigtes JPEG gespeichert). Bei aktivem Emby stößt der Upload direkt den zentralen Reconciler an (bei `backdrop` inkl. deterministischem Abräumen alter `Backdrop/0`-Slots vor dem Upload). Antwort `200`: `{"status": "success", "artwork_id", "size_bytes", "width", "height", "collection", "emby_sync"}`.
- **`DELETE`:** Entfernt die lokale Datei, leert das Profil-Feld und stößt bei verknüpfter `emby_id` den zentralen Reconciler zum Entfernen in Emby an. Antwort `200`: `{"status": "success", "deleted": <bool>, "collection", "emby_sync"}`.
- **Fehlercodes:** `400` (ungültige UUID/Typ/Bilddaten), `403` (Cross-Site), `404` (Sammlung/Bild fehlt), `405` (`PATCH`).

#### Live-NAS-Smoke-Test (`curl`-Schrittfolge, ohne echte Secrets)
```bash
# 1. Verbindungstest gegen Emby (ohne vorheriges Speichern)
curl -sS -X POST http://localhost:5811/api/collections/emby/test \
  -H 'Content-Type: application/json' \
  -d '{"emby_url":"http://<nas-lan-oder-tailscale-ip>:8096","emby_api_key":"<EMBY_API_KEY>"}'

# 2. Emby-Einstellungen speichern (API-Key landet ausschließlich in .env)
curl -sS -X POST http://localhost:5811/api/settings \
  -H 'Content-Type: application/json' \
  -d '{"media_server":"emby","emby_enabled":true,"emby_auto_sync":true,"emby_url":"http://<nas-lan-oder-tailscale-ip>:8096","emby_api_key":"<EMBY_API_KEY>","emby_local_path_prefix":"/media","emby_remote_path_prefix":"<emby-location-aus-schritt-1>"}'

# 3. Zwei-Wege-Abgleich mit Emby auslösen
curl -sS -X POST http://localhost:5811/api/collections/emby/sync

# 4. Offenen Konflikt per 1-Klick auflösen (optional, bei pending_conflict)
curl -sS -X POST http://localhost:5811/api/collections/<collection-uuid>/resolve \
  -H 'Content-Type: application/json' \
  -d '{"action":"keep_local"}'
```

### `GET|POST /api/check-dependencies`
Prüft Verfügbarkeit/Versionen externer Tools (`ffmpeg`, `rclone`).

### `POST /api/system-open-folder`
Öffnet einen Ordner im macOS-Finder. Payload (JSON): `path` (absoluter Pfad) oder `category_id` (und optional `folder_name`).

### `POST /api/system-restart` · `POST /api/system/restart`
Startet den Server-Prozess neu.

### `POST /api/auth/login`
Meldet den Benutzer mit dem Passwort an. Payload (JSON): `{"password": "<passwort>"}`.

### `POST /api/auth/logout`
Meldet den Benutzer ab und löscht die Session-Daten sowie Cookies.

### `GET /api/auth/status`
Liefert den aktuellen Authentifizierungsstatus der Anwendung.
Liefert:
```json
{
  "auth_required": true,
  "authenticated": false
}
```

### `POST /api/settings/password`
Ändert das bestehende Passwort oder löscht es. Payload (JSON): `{"current_password": "<altes_passwort>", "new_password": "<neues_passwort>"}` (falls `new_password` leer oder nicht vorhanden ist, wird das Passwort gelöscht).

### `GET /api/logs`
Server-Sent-Events-Stream der Live-Logs.

---

## project_api — Inbox & Projekte

### `GET /api/scan-project?project=<Ordner>`
Scannt einen Inbox-Projektordner nach Videos, Untertiteln, Junk; erkennt Doku und
liefert `suggested_query`, `has_inefficient_video` sowie `codec_checked` (`bool`, `true`, wenn
mindestens ein ineffizienter Codec erkannt wurde oder alle geprüften Hauptvideos einen gültigen
Codec geliefert haben; `false` bei `ffprobe`-Fehlern). Bei Ordnern (`is_single_file: false`)
werden über `find_sample_video_files` erkannte Sample-Dateien von der Codec-Prüfung
ausgeschlossen (bis zu 10 Nicht-Sample-Hauptvideos; eingebettete Cover-Streams `attached_pic`
werden ignoriert). Zusätzlich ermittelt der Scan pfad-confined über `extract_local_project_metadata`
die Felder `file_duration_seconds` (`int | null`, ausschließlich per `ffprobe` gemessene `format.duration` des primären Nicht-Sample-Videos; bleibt `null` bei `ffprobe`-Fehler)
und `local_metadata` (`object | null` mit `title`, `plot`, `year`, `release_date`, `channel`, `sources` sowie optional `duration_seconds` als nominelle Laufzeit aus der `.txt`-Begleitdatei
aus eingebetteten `ffprobe`-Container-Tags sowie optional einer passenden oder im Ordner eindeutigen
MediathekView-`.txt`-Infodatei `<= 64 KiB` mit mindestens 2 Kopfzeilen aus `Sender:`, `Thema:`,
`Titel:`, `Datum:`; Symlinks außerhalb des Projektordners und reguläre Release-READMEs werden ignoriert).
Vorhandene `<set>`-Blöcke der Haupt-NFO (`tvshow.nfo` bzw. Film-/Doku-NFO) werden zusätzlich als `metadata_collections` (`[{"name": str, "tmdb_collection_id": str | null}, ...]`) ausgeliefert.
Liest den Parameter aus der **Query** (GET).

### `GET /api/inbox/analyze` *(Feature 1 — Smart Inbox)*
Analysiert alle Inbox-Projekte im 2-Phasen-Modus (`?phase=structure|full`, Default `full`; `?force=1|true` zum Umgehen von In-Memory- und Disk-Codec-Cache) und liefert Vorschläge mit Typ, Profil-Match, Codec-Status, Begründungs-Chips (`reasons`), Änderungsdatum, Gesamtgröße, Verzeichnis-Status sowie Server-Zeitstempel (`updated_at`) und Codec-Vollständigkeit (`codecs_complete`). Temporäre Konvertierungsdateien auf `*_neu.mkv` sowie Symlinks (`followlinks=False`, `os.path.islink`) werden beim Scan ignoriert; die Video-Zählung erfolgt einheitlich über `GROUP_VIDEO_EXTENSIONS` (10 Endungen). Bei internen Ausnahmefehlern antwortet der Endpunkt mit HTTP `500` und `{"error": "...", "suggestions": []}`.
```json
{
  "suggestions": [{
    "project": "Heroes.S01E05.720p",
    "media_type": "tv",
    "confidence": "high",
    "profile_match": true,
    "suggested_query": "Heroes",
    "video_count": 1,
    "has_inefficient_codec": true,
    "codec_checked": true,
    "reasons": ["Profil gefunden", "Serie erkannt", "Codec ineffizient (H.265 empfohlen)"],
    "modified_at": 1728381200,
    "total_size": 1548291000,
    "is_dir": false,
    "video_filenames": [],
    "video_relpaths": [],
    "ignored_sample_count": 0,
    "ignored_samples": []
  }],
  "updated_at": 1728381250.123,
  "codecs_complete": true
}
```
Query-Parameter & Envelope-Felder:
- `phase=structure`: Liest nur Dateisystem und übernimmt bereits im persistenten Disk-Cache (`<data_dir>/inbox_codec_cache.json`, keyed nach `(relpath, mtime_ns, size)`) vorhandene Codecs (`codec_checked: true`); unbekannte Dateien erhalten `codec_checked: false` (`codecs_complete: false`), ohne `ffprobe` zu starten. Sind alle Dateien im Disk-Cache vorhanden, kehrt bereits `phase=structure` mit `codecs_complete: true` zurück.
- `phase=full` (Default): Ermittelt fehlende Codecs via `ffprobe` (`max_workers=4`), speichert `inbox_codec_cache.json` atomar, entfernt verwaiste `relpath`-Einträge nicht mehr vorhandener Dateien und liefert `codec_checked: true` / `codecs_complete: true`.
- `force=1` (`true`): Umgeht sowohl den In-Memory-Cache als auch vorhandene Disk-Cache-Einträge (`phase=structure&force=1` liefert `codec_checked: false` / `codecs_complete: false`; `phase=full&force=1` misst Codecs frisch per `ffprobe` und überschreibt `inbox_codec_cache.json`).
- `updated_at` (`number` Unix-Sekunden): Server-Zeitstempel der tatsächlichen Cache-Berechnung.
- `codecs_complete` (`bool`): `true`, wenn für sämtliche zurückgegebenen Projekte die Codec-Prüfung abgeschlossen ist.

Liefert pro Eintrag zusätzlich:
- `has_inefficient_codec` (`bool`): `true`, sobald mindestens ein geprüftes Hauptvideo keinen effizienten Codec (`av1`, `av01`, `hevc`, `h265`, `hvc1`, `x265`, `vp9`, `vp09`) nutzt. Bei Ordnern (`is_dir: true`) werden per `find_sample_video_files` erkannte Sample-Videos von der Codec-Prüfung ausgeschlossen (sofern mindestens ein Nicht-Sample-Video existiert); eingebettete Cover-Streams (`attached_pic`) werden per `-select_streams V:0` ignoriert.
- `codec_checked` (`bool`): `true`, wenn der Codec aller zu prüfenden Nicht-Sample-Hauptvideos aus dem Disk-Cache oder per `ffprobe` geprüft wurde; `false`, wenn in `phase=structure` noch eine `ffprobe`-Prüfung aussteht oder eine Prüfung fehlgeschlagen ist.
- `modified_at` (`int` Unix-Sekunden oder `null`): Größte `st_mtime` aller Videodateien im Projekt.
- `total_size` (`int` in Bytes): Summe aller Dateigrößen (`st_size`) der Videodateien im Projekt.
- `is_dir` (`bool`): `true` für Verzeichnisse (auch mit nur 1 Video), `false` für einzelne Videodateien in der Inbox-Root.
- `video_filenames` (`list[str]`): Sortierte Basisdateinamen der Nicht-Sample-Videodateien im Projektordner (`[]` bei Einzeldateien).
- `video_relpaths` (`list[str]`): Relative Pfade (mit `/`) der Nicht-Sample-Videodateien relativ zum Projektordner in exakt derselben Reihenfolge wie `video_filenames` (`[]` bei `is_dir: false`), z. B. `["The.Fast.and.the.Furious.1-7.../funxd1.mkv", ...]`.
- `ignored_sample_count` (`int`): Anzahl der im Projektordner über `find_sample_video_files` als Sample erkannten und ignorierten Videodateien (`0` bei keinen Samples oder Einzeldateien).
- `ignored_samples` (`list[str]`): Alphabetisch sortierte kurze Pfadnamen relativ zum Projektordner für ignorierte Sample-Dateien (maximal 5 Einträge, `[]` bei keinen Samples).
- `single_video_relpath` (`string` oder abwesend): Relativer Pfad zur einzigen Videodatei nach Abzug von Samples bei Einzelvideo-Ordnern (nach 10er-Liste `GROUP_VIDEO_EXTENSIONS`; als Sample gelten Videos mit `sample` im Dateinamen/Pfadsegment oder < 300 MB neben einer Videodatei > 300 MB), z. B. `"ShowS01E01/Show.S01E01.mkv"`.
- **Live-Ausblendung entleerter Sample-Quellordner (`ROADMAP #135`):** `get_inbox_suggestions()` filtert beim Lesen (außerhalb von `_inbox_state_lock`, ohne `_inbox_cache` zu vergiften) Sample-Only-Ordner (`is_dir: true`, `video_count > 0`, `video_filenames: []`) heraus, deren Top-Level-Ordner zu einem aktiven `files[]`-Gruppen-Job (`queued`, `running`, `pausing`, `paused`, `cancelling`) oder zu einem per Schritt-0-Rename (`retry_state.tv_renamed`) bereits entleerten `error`/`cancelled`-Gruppen-Job gehört. Unbeanspruchte Sample-Only-Ordner bleiben unverändert sichtbar.
- `single_video_query` (`string` oder abwesend): Aus dem inneren Dateinamen extrahierter Serienname (mit Fallback auf `suggested_query` des Ordners, falls kein Episodenmuster im Dateinamen matcht).

### `GET|POST /api/paths-preview-clean` · `GET|POST /api/paths/preview_clean`
Projektbezogene Aufräum-Vorschau für Inbox und Outbox inkl. Live-NAS-Abgleich (`resolve_target_destination`, Größe + Video-`mtime` ±2 s, Teildatei-Ausschluss ohne macOS-`._*`/`.DS_Store`-Fehlalarme) und bidirektionaler Job-Sperren (`ACTIVE_JOB_STATUSES`).
- **Parameter (Query oder JSON-Body):** `inbox` (`bool`), `output` (`bool`). Werden weder `inbox` noch `output` übergeben, werden standardmäßig **beide** Bereiche (`inbox=true`, `output=true`) gescannt.
- **Antwort (HTTP `200`):**
  - `nas_state` (`"connected" | "offline" | "unconfigured"`), `nas_message` (`string`), `cloud_targets_active` (`list[str]`)
  - `outbox_projects` (`list[object]`): Gruppiert nach echten Filmen/Dokus (`kind: "movie"`), Serien (`kind: "series"` mit `seasons[]` und `show_metadata` gemäß F5-Regel) sowie losen Dateien (`kind: "loose_file"`); Statuswerte: `synced` (bei aktivem Cloud-Ziel erst nach NAS-Live- UND Cloud-Ledger-Bestätigung pro Hauptvideo bzw. Serien-Hauptdateien in `data/sync_ledger.json`), `nas_only_cloud_unverified` (F2 bei fehlendem Cloud-Ledger-Nachweis), `local_only`, `incomplete`, `empty_dir` (leere bzw. nur OS-Metadateien wie `.DS_Store` enthaltende Projekt-/Staffel-Ordnerhüllen, `preselected: true`), `in_progress` (`locked: true`), `unverified_offline`.
    - **`.nfo.bak*`-Sibling-Deckung (`ROADMAP #136`):** Vorhandene lokale `*.nfo.bak` / `*.nfo.bak.<YYYYMMDD_HHMMSS>[_<n>]`-Begleitreste in Outbox-Einheiten (Serien & Filme) verbleiben in `files[]` und lösen kein `local_only` aus, sobald die zugehörige Basis-NFO echt case-sensitiv als reguläre Nicht-Symlink-Datei (`> 0` Bytes) auf dem NAS vorhanden ist (fehlt sie oder ist sie `0` Bytes/Symlink, bleibt die Einheit strikt fail-closed).
    - **Rollenäquivalenz & Cloud-Ledger für `show_metadata` (`ROADMAP #136`):** Bei Bestandsserien erkennt `show_metadata` abweichende Bild-Endungen/Varianten je Medienserver-Validator (`poster`/`folder`/`show`, `fanart`/`backdrop`/`background`/`art`, `logo`/`clearlogo`, `banner`, exakt gleich indizierte `fanart-<n>`/`backdrop-<n>` ohne Fehl-Match gegen unnummeriertes `fanart.jpg`, sowie `seasonXX`/`season-specials`-Poster inkl. Staffel-Unterordner ohne Präfix-Fehlmatch `season01` vs. `season10`). `record_outbox_target_sync()` verbucht auf Serien-Stammordnern zusätzlich die direkten Serien-Hauptdateien im `sync_ledger.json`, sodass `show_metadata` nach bereits weggeräumten Staffelordnern (`seasons == []`) bei aktivem Cloud-Ziel `synced` (`preselected: true`) erreicht (F2 ohne Cloud-Beweis und F5 bei noch vorhandenen unsynced/leeren Schwester-Staffeln bleiben unverändert).
  - `inbox_projects` (`list[object]`): Gruppiert nach `synced_original` (`status: "synced_inbox_original"`, `preselected: true` für verifizierte konvertierte Nicht-`.mkv`-Originale mit Live-NAS-Nachweis), `junk` (`preselected: true`), `empty_dir` (leere bzw. nur OS-Metadateien enthaltende Unterordner, `group: "junk"`, `preselected: true`), `unprocessed` (`preselected: false`, F4) und `in_progress` (`locked: true`).
    - **Verwaiste lose Inbox-Begleitbilder & Job-/Download-Schutz (`ROADMAP #136`):** Verwaiste lose Begleitbilder (`*-thumb.*`, `*-fanart.*`, `*-backdrop.*`, `*-clearlogo.*` sowie `*-poster.*`/`*-logo.*`/`*-banner.*`/`*-landscape.*` nur mit Medien-Kennung `SxxExx` oder `(YYYY)`) werden als `junk` (`preselected: true`, von `POST /api/paths/clean` mit `require_synced: true` akzeptiert) eingestuft, sofern kein unverarbeitetes Video, kein laufender Temp-/Teildownload (`.part`, `.tmp`, `.mwtmp`, `_neu.mkv`, Rsync-Temp) und kein aktiver Job denselben Videostamm beansprucht (bereits als `synced_inbox_original` bestätigte Nicht-`.mkv`-Originale blockieren nicht; private Bilder ohne Medien-Kennung wie `vereins-logo.png` oder `urlaub-landscape.jpg` bleiben `unprocessed`). Aktive `files[]`-Gruppen- sowie Einzeldatei-Root-Jobs (`media_type: "tv"|"movie"` ohne `files[]`, inkl. In-Place-Rename via `retry_state.tv_renamed`/`movie_renamed`, `explicit_renames`, `manifest` und `movie_name`, auch nachdem das Video `inbox_root` bereits verlassen hat) sperren das umbenannte Video und passende Top-Level-Sidecars (`*-thumb.*`, `.nfo`, Untertitel, `_neu.mkv`) über `_get_claimed_cleanup_scopes_for_cleanup()` und `is_inbox_rel_claimed()` mechanisch als `in_progress` (HTTP `409`), ohne dass normale Unterordner-Jobs oder gleichnamige Ordner ohne Video-Endung fremde Root-Dateien fehl-sperren.
  - `summary`: `{preselected_projects, preselected_files, preselected_bytes, outbox_preselected_projects, inbox_preselected_projects}`.
  - `inbox_files`, `output_files` (`list[{rel_path, size_bytes}]`): Abwärtskompatible flache Dateilisten.

### `GET /api/cleanup/suggest`
Liefert eine gecachte Zusammenfassung aufräumbarer (synchronisierter oder als Junk eingestufter) Inbox- und Outbox-Projekte für das ruhige Startseiten-Banner (`#cleanup-suggestion-banner`).
- **Query-Parameter:** `force` (`bool`, optional, z. B. `?force=1` erzwingt einen frischen Scan unter Umgehung des 15-Minuten-TTL-Caches).
- **Caching & Konsistenz:** 15-Minuten-RAM-Snapshot mit Single-Flight-Schutz und zentraler Invalidierung über `invalidate_inbox_cache()`, `POST /api/settings` sowie nach `process_worker`; jeder Lesezugriff filtert den gecachten Snapshot zusätzlich live im RAM gegen `get_claimed_cleanup_scopes()`, sodass frisch gestartete oder eingereihte Jobs sofort herausfallen.
- **Antwort (HTTP `200`):**
  - `suggest` (`bool`): `true` ab `project_count >= 1`
  - `project_count` (`int`), `file_count` (`int`), `reclaimable_bytes` (`int`)
  - `outbox_project_count` (`int`), `inbox_project_count` (`int`)
  - `nas_state` (`"connected" | "offline" | "unconfigured"`), `nas_message` (`string`), `cloud_targets_active` (`list[str]`), `updated_at` (`float`)

### `POST /api/paths-clean` · `POST /api/paths/clean`
Verschiebt ausgewählte lokale Arbeitskopien aus Inbox und/oder Outbox über `trash.send_to_trash(..., force=False)` in die Quarantäne und räumt anschließend leere (oder nur noch harmlose OS-Metadateien wie `.DS_Store`, `Thumbs.db`, `desktop.ini`, `._*` enthaltende), ungesperrte Unterordner mit `followlinks=False` auf.
- **Payload:** `inbox_files` (`list[str]`), `output_files` (`list[str]`), optional `require_synced` (`bool`, Default `false`; bei `true` prüft der Server jede angeforderte Datei vorab gegen den frischen Sync-/Junk-Status).
- **Statuscodes:**
  - `200`: `{"status": "ok", "deleted_files": [...], "deleted_dirs": [...]}`
  - `400`: Ungültiger Pfad (Traversal `..`, absolut, Nullbyte, `.medienwerkzeug-trash`, direkter oder zwischengeschalteter Symlink, `realpath` außerhalb Inbox/Outbox, konfigurierter Outbox-Kategorie-Stammordner) — vorab nebenwirkungsfrei abgelehnt.
  - `409`: Konflikt mit aktivem/wartendem/pausiertem Job (vorab und per Schleifen-TOCTOU-Re-Check), fehlende Sync-/Junk-Bestätigung bei `require_synced: true` oder zwischenzeitlich nicht mehr leerer Ordner beim Verschieben einer `empty_dir`-Ordnerhülle.
  - `500`: Quarantäne-Ausnahme (`"Quarantäne-Fehler bei inbox/<f>: <err>"` bzw. `"Quarantäne-Fehler bei output/<f>: <err>"` inkl. bisheriger `deleted_files`/`deleted_dirs`).

### `GET|POST /api/browse-folder`, `/api/list-subfolders`
Dateisystem-Browser für die Pfadauswahl. `/api/list-subfolders?path=<Ordner>` prüft die Zugriffsfreigabe strikt vor `exists`/`isdir` (kein Pfad-Existenz-Orakel, stets JSON-Fehler `400`/`403` ohne Rohpfad-Echo), filtert versteckte Einträge, Symlinks und verbotene Unterpfade heraus und erlaubt im Docker-Modus (`MW_RUNTIME=docker`) rein lesend neben konfigurierten Wurzeln auch über `discover_docker_media_roots()` erkannte Mount-Pfade (`GET /api/list-subfolders` ist vor `onboarded` ohne Passwort-Bypass freigegeben).

### `POST /api/clean-project` · `POST /api/delete-project` · `POST /api/split-project-file`
- `POST /api/clean-project` · `POST /api/delete-project`: Projekt bereinigen oder in die Quarantäne verschieben.
- `POST /api/split-project-file`: Spaltet einzelne Videodateien (`{"project": "...", "file_name": "Sub/video.mkv"}`, auch in Unterordnern) oder alle Nicht-Sample-Hauptvideos eines Mehrvideo-Projektordners (`{"project": "...", "split_all": true}`, erfordert mindestens 2 Hauptvideos) inkl. passender Nicht-Video-Begleitdateien im selben Elternordner in eigene Inbox-Einzelprojekte mit kontext-erhaltender Ordnerbenennung und case-insensitiver Kollisionsauflösung (`_1`, `_2`, …) ab. Antwort (HTTP `200`): `{"status": "success", "new_project": "...", "new_projects": [...], "source_quarantined": true|false}`. Enthält der Quellordner danach keine Hauptvideos, Symlinks, Temp-Dateien oder versteckten Videos mehr (Samples inkl. vorab erfasster Kriterium-2-Samples und Restdateien wie `.URL`/`.sfv` gelten als erschöpft), wird er über `trash.send_to_trash` in die Quarantäne verschoben und der Inbox-Cache invalidiert. Fehlercodes: `400` (ungültiger Pfad, Traversal, Symlink, Dotfile, Temp-/Nicht-Videodatei oder `< 2` Hauptvideos bei `split_all`), `404` (Projekt/Datei nicht gefunden), `409` (Projektordner durch aktiven/wartenden/pausierten Job beansprucht).

---

## nas_api — NAS-Bibliothek

### `GET|POST /api/nas-series?destination_id=<id|all>`
Listet vorhandene Serien-/Film-Ordner einer Kategorie auf dem NAS (+ Outbox).
Liest `destination_id` aus **Query und Body**.

### `GET|POST /api/nas-seasons?folder=<Show>&destination_id=<id>`
Vorhandene Staffeln + Episodenzahlen einer Show.

### `GET|POST /api/check-nas-duplicate`, `/api/media-compare`, `POST /api/resolve-duplicate`
Einzel-Duplikat-Prüfung beim Verarbeiten, ffprobe-Vergleich, Auflösung (POST).

### `GET /api/streamfab-import/preview`
Scannt die konfigurierten lokalen Import-Quellen und liefert eine Vorschau der importierbaren Medienordner und Dateien.

### `POST /api/streamfab-import`
Importiert ausgewählte lokale Medien aus konfigurierten Quellen in die Inbox und löscht abgewiesene Elemente. Payload (JSON): `import_items`, `delete_items`.

### Feature 3 — Media Health Dashboard
* `POST /api/nas/health-scan` — startet den Bibliotheks-Scan im Hintergrund.
* `GET /api/nas/health-status` — Fortschritt + Ergebnis (gecacht). Issues nach
  Schwere (`critical`/`warning`/`info`): fehlende NFOs/Artwork, Episodenlücken,
  Codec-Inkonsistenz, leere Ordner, kleine Dateien, doppelt verschachtelte
  Filmordner (`nested_duplicate`), kryptische/unbenannte Ordner (`bad_folder_name`),
  Ordner-/Dateiname-Mismatches (`name_mismatch`).
* `POST /api/nas/health-fix` — Quick-Fix für Health-Issues. Actions:
  `flatten` (Verschachtelung auflösen), `rename_folder`, `rename_file`,
  `rename_folder_to_file`, `rename_file_to_folder`, `rename_both`, `set_fsk`.
  Payload: `{"action": "...", "path": "...", "new_name": "...", "new_fsk": "..."}`.
  Nur innerhalb NAS-Root, nie überschreibend. Einzelne FSK-Befunde öffnen den
  NFO-Agenten, damit Altersfreigabe und weitere NFO-Metadaten gemeinsam geprüft
  werden. Staffel- und Serien-Stapelaktionen ändern weiterhin ausschließlich das
  `<mpaa>`-Feld der zuvor angezeigten NFO-Dateien und prüfen vor dem Schreiben
  deren Fingerprints.

Das `health-status`-Ergebnis enthält zusätzlich `issue_catalog` (Gruppen +
registrierte Hinweisarten aus `health_issue_registry.py`); jedes Issue trägt
`group`, `label`, `ignoreable` sowie strukturierte Besitzpfade
(`scope_kind`, `scope_path`, `series_path`, `season_path`, `episode_path`).

### Befunde dauerhaft ignorieren
* `POST /api/findings/ignore` — blendet einen einzelnen Befund-Schlüssel aus.
  Payload: `{"key": "health:<typ>:<pfad>"}` (auch `dup:<gruppe>` für Duplikate).
* `POST /api/findings/unignore` — macht einen einzelnen Schlüssel wieder sichtbar.
* `POST /api/findings/ignore-rules` — speichert eine bereichsbezogene Regel.
  Payload: `{"scope_kind": "movie|series|season|episode", "scope_path": "...",
  "issue_types": ["incomplete_nfo", ...]}`. **Sicherheit:** Pfad muss kanonisch
  innerhalb der freigegebenen Bibliothek liegen; nur registrierte, ignorierbare
  Hinweisarten werden akzeptiert. Regeln erfassen ausschließlich die genannten
  Typen — später registrierte Typen bleiben sichtbar.
* `GET /api/findings/ignored` — persistierter Zustand
  (`{"ignored": [...], "rules": [...], "version": 2}`).
* `DELETE /api/findings/ignored` — stellt **alle** ausgeblendeten Befunde wieder
  her (exakte Schlüssel, Regeln und Duplikat-Ignorierungen).

### NFO-Agent — gemeinsamer Metadaten-Workflow
* `GET /api/scan-project` liefert für die Haupt-NFO und Episoden-NFOs den
  vorhandenen Inhalt sowie einen Fingerprint der Vorschau.
* `POST /api/process` mit `media_type: "tool_nfo_agent"` unterscheidet die
  Schreibmodi `create`, `patch` und `replace`. `patch` verändert nur ausdrücklich
  gewählte Felder (`title`, `year`, `plot`, `genre`, `mpaa` sowie `collections` für `<set>`-Blöcke auf `movie`/`tvshow`) und erhält alle
  übrigen XML-Bytes (`collections_explicit: true` erlaubt das gezielte Entfernen aller `<set>`-Blöcke bei leerer Liste `[]`; bei `tvshow` ohne `mappings` entfällt der Episoden-Netzwerkabruf). `replace` muss im Modal ausdrücklich gewählt werden.
* Stimmen die Fingerprints beim Schreiben nicht mehr, wird der Job sichtbar
  abgebrochen. Fehlende Angaben des Metadatendienstes sind ein nicht blockierender
  Hinweis und können manuell ergänzt oder bewusst leer gelassen werden.

### Feature 4 — NAS-weite Duplikat-Erkennung
* `POST /api/nas/scan-duplicates` — startet die Erkennung im Hintergrund.
* `GET /api/nas/duplicates` — Gruppen doppelter Episoden + Empfehlung (HEVC >
  Auflösung > Größe) + rückgewinnbarer Platz.
* `POST /api/nas/resolve-duplicate-global` — löscht eine gewählte Datei.
  Payload: `{"path": "<absoluter NAS-Pfad>"}`. **Sicherheit:** nur Videodateien
  unterhalb der NAS-Root werden gelöscht.

### NAS-Renamer
* `GET|POST /api/nas-renamer/preview` — erzeugt eine Dry-Run-Vorschau für
  geplante Episoden-Umbenennungen.
* `POST /api/nas-renamer/apply` — wendet ausgewählte Umbenennungen an und
  schreibt ein Transaktionslog.
* `POST /api/nas-renamer/rollback` — rollt eine gespeicherte Umbenennungs-
  Transaktion zurück.

---

## search_api — Metadaten

### `GET|POST /api/search?type=<movie|doku|tv>&q=<Begriff|URL>`
Sucht Filme, Einzeldokus und Serien über TMDb, OFDb, TVDB, TVmaze und MediathekViewWeb sowie über Direkt-Links:
- **`type=movie`:** Parallele Suche über TMDb-Filme (`provider: "tmdb"`) und OFDb (`provider: "ofdb"`).
- **`type=doku`:** Parallele Suche über TMDb-Filme (`provider: "tmdb"`, `media_type: "movie"`), OFDb (`provider: "ofdb"`, `media_type: "movie"`) und Mediathek-Einzelsendungen (`provider: "mediathek"`, `media_type: "doku"`, ID `mediathek_item:api:<token>` inkl. `channel`, `release_date`, `year`, `duration_seconds` und Dubletten-Zusammenfassung).
- **`type=tv`:** Serien-Suche über TVDB/TMDb/TVmaze + freie Mediathek-Suche (`url_mediathek:<query>`).
- **Direkt-Links (`http(s)://`):**
  - `themoviedb.org/movie/<id>...` (inkl. Sprachpräfix `/de/` oder Slug) → reine URL-ID-Extraktion ohne Scraping, liefert TMDb-Treffer (`provider: "tmdb"`, `media_type: "movie"`).
  - `ofdb.de/film/<id>,...` und `ofdb.de/view.php?page=film&fid=<id>` → liefert `ofdb_<id>` (`provider: "ofdb"`, `media_type: "movie"`).
  - Whitelist-Mediathek-URLs (18 öffentlich-rechtliche Sender-Domains, SSRF-/IP-/Redirect-geprüft mit max. 3 Hops, 5 s Timeout und 1,5 MiB HTML-Limit): bei `type=doku` bzw. `type=movie` über `resolve_mediathek_url_metadata` mit vollständig erhaltenen Untertiteln (`ROADMAP #47`), ID `mediathek_item:url:<token>` und Suffix `(Mediathek Einzeldoku aus URL)` bzw. `(Mediathek Film aus URL)`; bei `type=tv` weiterhin `url_mediathek:<topic>` (`(Mediathek Serie aus URL)`).
  - `fernsehserien.de` → `provider: "fernsehserien"`, `media_type: "tv"`. Nicht gelistete Domains (z. B. `example.com`) liefern `[]` (HTTP `200`).

### `GET|POST /api/metadata/fetch`
Lädt Detail-Metadaten für einen einzelnen Provider (`media_type` in `movie`, `doku`, `tv`, `episode`; flache Antwort mit `title`, `plot`, `year`, `fsk`, `genres`, bei TMDb-Filmen mit `belongs_to_collection` zusätzlich `tmdb_collection: {"id": str, "name": str}` sowie bei Mediathek-Einzelsendungen zusätzlich `channel`, `release_date`, `duration_seconds`) oder im ungemergten Provider-Vergleich (`providers` für `media_type` in `movie`, `doku` oder leer; je Provider `status`, `error`, `fields: {title, year, plot, fsk, genres}` sowie auf Provider-Ebene ggf. `tmdb_collection: {"id": str, "name": str}` bei TMDb bzw. `channel`, `release_date`, `duration_seconds` bei Mediathek-Einzelsendungen). Unterstützt für `movie`/`doku` u. a. `tmdb`, `ofdb` (inkl. `ofdb_<id>`), `mediathek` (re-auflösbare `mediathek_item:url:...` und `mediathek_item:api:...`-IDs mit LRU-Cache `max 300` / `TTL 1800 s`), `manual` und `local_info`.

### `GET|POST /api/artwork/candidates`
Liefert Bildkandidaten (`posters`, `backdrops`, `logos`) für Schritt 3 des Film-/Doku-Assistenten:
- **TMDb-Pfad (Standard bei numerischer `tmdb_id`/`movie_id` oder klassischen Film-Anfragen):** Akzeptiert `tmdb_id` (direkte numerische TMDb-ID oder `tmdb:<id>`) oder `query` (+ optional `year`) für die automatische TMDb-Titelsuche bei OFDb-/Manuell-Importen. Antwortet mit `tmdb_id`, `matched_title`, `matches` (`[{id, name}]`) sowie je Rolle Original-URL (`url`), Thumbnail-URL (`thumb_url`, `w185`/`w300`), Sprache (`lang`) und Abmessungen (`width`, `height`) in Sprachreihenfolge `de` → sprachneutral → `en`.
- **Doku-/Lokal-Pfad (`source_mode=doku|local`, `media_type=doku`, `provider=mediathek|local_info` oder `movie_id` beginnend mit `mediathek_item:`/`url_mediathek:` ohne numerische `tmdb_id`):** Führt keine TMDb-Freitextsuche aus (kein `TMDB_API_KEY` nötig) und kombiniert stattdessen IP-gepinnte offizielle Senderbilder (inkl. CDN-Upgrader für ARTE/ARD/ZDF/3sat/SRF), lokale Projekt-Sidecars/`attached_pic`-Cover, bis zu 4 schnelle `ffmpeg`-Keyframe-Szenen (rotierbar über `scene_offset` `0..4`) sowie veredelte `2:3`-Dual-Poster (Poster-Karte + Vollbild-Ausschnitt). Zusätzliche Parameter: `project` (Inbox-Projektname), `media_type`, `provider`, `movie_id`, `source_mode`, `scene_offset`. Jeder gestagete Kandidat enthält `id`, `staged_id`, `override` (`{"mode": "staged", "id": "<32-hex>"}`), `url`/`thumb_url`/`preview_url` (`/api/artwork/staged/<32-hex>`), `source`, `badge`, `width`, `height`, `timestamp_sec`. Zusätzliche Top-Level-Felder: `source_mode` (`"doku"`), `source_label`, `has_video_scenes` (`bool`), `scene_offset` (`0..4`) und `recommended_backdrop_count` (`2`, wenn sowohl ein `16:9`-Sender-/Coverbild als auch mindestens eine Video-Szene vorliegen, sonst `1` bzw. `0`).

### `GET /api/artwork/staged/<candidate_id>`
Liefert ein serverseitig im Ephemeral-Staging-Store (`<tempdir>/mw_artwork_stage`, `TTL 24 h`, max. `200` Dateien / `150 MiB`, LRU-Eviction) hinterlegtes, re-encodiertes Artwork-Bild unter opaker 32-stelliger Hex-ID (`^[a-f0-9]{32}$`). Ungültige IDs, Pfad-Traversals sowie abgelaufene/verdrängte IDs werden ohne Dateisystemzugriff bzw. nach `realpath`-Confinement mit HTTP `404` abgewiesen. Erfolgreiche Antworten senden `Content-Type: image/jpeg` (bzw. `image/png`), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'` und `Cache-Control: private, max-age=900`.

### `GET|POST /api/fetch-show-info`, `/api/fetch-episodes`, `/api/match-episodes`, `/api/series-detect` (`/api/series/detect`), `/api/guess-season`
Serien-Details, Episodenlisten, Episoden-Zuordnung, Serien-Erkennung (inkl. `metadata_collections: [{"name": str, "tmdb_collection_id": str | null}, ...]` aus bestehender NAS-/Outbox-`tvshow.nfo` für Staffel-2+-Importe), Staffel-Schätzung.

### `GET|POST /api/estimate-conversion`
Schätzt die H.265-Zielgröße über eine 3-Punkt-Stichprobe (`20 % / 50 % / 80 %`, je `5 s` bei Videos `>= 60 s`, Einzelprobe bei `< 60 s`) mit automatischem VAAPI→`libx265`- und Verlaufs-Fallback (Payload: `project_name`, `filenames`, `quality`). Unterstützt Ordner-, Einzeldatei- und Gruppenprojekte (`project_name: ""`). Erzwingt striktes `inbox_dir`-/`realpath`-/`commonpath`- und segmentweises Symlink-Confinement inkl. Video-Endungsprüfung (`GROUP_VIDEO_EXTENSIONS`); Verstöße (Path-Traversal, Symlinks, Fremdpfade, Nicht-Videos) werden ohne Pfad-Leak mit HTTP `400` abgewiesen. Geschützt durch Rate Limiting (max. `20` Anfragen / `60 s` je Client-IP) und Parallelitätsbegrenzung (max. `2` gleichzeitige `ffmpeg`-Schätzläufe; Überschreitung → HTTP `429`). Pro Datei liefert `estimates[filename]` neben `ratio`, `size_in` und `size_out` additiv `method` (`"sample"` | `"history_fallback"`), `is_fallback` (`bool`), `samples_count` (`int`), `audio_tracks` (`int | null`) und `subtitle_tracks` (`int | null`).

### `POST /api/toggle-visibility`
Sichtbarkeits-Toggle für erlaubte Medienpfade.

### Serien-Assistent Backend (`ROADMAP #93` E1 & E4)
- `GET /api/search?type=tv`: Direkt-URLs (`fernsehserien.de/<slug>`, `themoviedb.org/tv/<id>`, `thetvdb.com/series/<slug-or-id>`) rein per `urllib.parse` (`0` DNS/HTTP); `fernsehserien.de`-Episoden HTTPS-/IP-gepinnt via `_fetch_pinned_bytes` (Verstoß → `400`).
- `GET|POST /api/metadata/fetch` (`media_type="tv"`): alle 7 Serien-Provider (inkl. `tvmaze`/`fernsehserien` ohne TMDb-Fallthrough) + Multi-Provider-Vergleich (`providers`, inkl. `collection_suggestions`).
- `GET|POST /api/artwork/candidates` (`media_type` in `tv|series|doku_series`, optional `season` ≥ 0): TMDb-TV (`/3/tv/{id}/images` & `/3/tv/{id}/season/{s}/images`), TVDB v4 (`artworks[]` Typ `2`/`3`/`23` + Typ `7` je Staffel, `deu`→neutral→`eng`, `/banners/...` normalisiert), `#108`-Staged-Fallback (inkl. confiniertem `files[]` → `400` bei Verstoß) sowie additiv `media_server`, `supports_season_posters` und `season_posters[]`.
- `POST /api/artwork/episode-thumbs`: max. `30` unter `inbox_dir` confinierte Nicht-Symlink-/Nicht-Sample-Videos (`project`, `items[]`/`files[]`, `provider`, `show_id`, `scene_offset` `0..4`, `force_scene` → `400` bei Verstoß); liefert Online-Still oder gestagte `ffmpeg`-Szene + `nas_exists` + `nas_preview_url` (bei `nas_exists=true`).
- `GET /api/series/detect`: additiv `media_server`, `supports_season_posters`, `matched_destination_id`, `existing_nfo` (`title`/`year`/`plot`/`fsk`/`genres`), `existing_artwork` (`poster`/`backdrop`/`backdrops`/`backdrop_count`/`logo`/`season_posters`; `backdrops` in natürlicher, deterministischer Reihenfolge ohne Symlinks).
- `GET /api/series/existing-artwork`: gehärteter Read-Only-Bildabruf für vorhandenen NAS-/Outbox-Bestand (`show_folder`, optional `nas_destination_id`, `role` in `poster|backdrop|logo|season_poster|episode_thumb`, optional `index=<0..N-1>` für `role=backdrop`, optional `season`/`episode`/`clean_title`). Strikte Confinement-Prüfung per `realpath`/`commonpath`/`is_path_allowed`, segmentweise Symlink-Abwehr, `stat.S_ISREG`, ≤ 15 MiB, echte JPEG-/PNG-/WebP-Magic-Bytes (Verstöße → HTTP `400`/`404`) sowie `Content-Security-Policy: default-src 'none'` und `X-Content-Type-Options: nosniff`.
- `POST /api/preview-process` & `/api/process` (`media_type="tv"`): `nas_show_folder`-Confinement (`400` bei Traversal/Steuerzeichen), `series_existing_status` (`keep|update|create`, inkl. `artwork.season_posters` bei `supports_season_posters=true`), gepinnte `artwork_overrides` (`.webp`, Multi-Backdrop, medienservergerechte `season_posters` für Emby/Jellyfin/Plex, Uploads ≤ 15 MiB), selektives `dirty_fields`-Patching ohne Überschreiben bei Default/`keep`/`none` sowie `episode_artwork_overrides` + `#108`-Thumb-Fallback vor Konvertierung.
- `GET /api/inbox/suggestions`: erkennt Serien-Muster (`SxxExx`, `1x01`, `Staffel/Season/Folge/Episode`) auch an enthaltenen Nicht-Sample-Videodateien, liefert additiv `is_doku` (inkl. `"Doku-Serie erkannt"` bei Doku-Serien-Ordnern und Profilen mit `nas_destination_id == "4"`).

---

## queue_api — Verarbeitung

### `GET|POST /api/preview-process`
Erzeugt die detaillierte Zuordnungs-Vorschau (Umbenennung/Ziele) vor dem Job.
Optionaler Parameter `files` (Array relativer Pfade): Behandelt eine Liste von Einzeldateien als virtuellen Serien-Auftrag auf Basis des Inbox-Roots. Nur für `media_type` `'tv'` erlaubt (andere Medientypen werden mit HTTP 400 abgewiesen). Alle Einträge in `mappings` müssen in `files` enthalten sein. Ungültige Pfade (Traversals, Ordner, Nicht-Videos, fehlende Dateien) werden mit HTTP 400 abgewiesen.

Für `media_type == "movie"` enthält die Response zusätzlich das nicht-blockierende Hinweisfeld `similar_existing` (immer mit beiden Keys `exact` und `similar`; bei `media_type == "tv"` nicht gesetzt):
- `exact` (Stufe 1, max. 5 Einträge): Vorhandene Filmordner in der NAS-Zielkategorie (bis max. 2 Ebenen: `<Kategorie>/<Film>` und `<Kategorie>/<Genre>/<Film>`) mit derselben TMDb-ID (Payload-Provider `tmdb`/`tmdb_movie`, NFO-Label `tmdb`/`tmdb_movie`/`tmdb_tv`), ohne den geplanten Zielordner selbst.
- `similar` (Stufe 2, max. 10 Einträge): Namens-Heuristik über Ordnernamen in der NAS-Zielkategorie (absteigend nach `overlap`, ohne Ordner aus `exact` und ohne den Zielordner selbst).
```json
{
  "renames": [{"old": "input.mkv", "new": "X-Men (2000).mkv"}],
  "subs": [],
  "junk": [],
  "destination": "NAS: /mnt/nas/Filme/X-Men (2000)\n☁️ pCloud: (nicht aktiv)",
  "similar_existing": {
    "exact": [{"folder": "X-Men - Der Film", "relative_path": "Action/X-Men - Der Film"}],
    "similar": [{"folder": "X-Men 2", "relative_path": "X-Men 2", "overlap": 2}]
  }
}
```

### `POST /api/process`
Reiht einen Verarbeitungs-Job in die Queue ein (Payload: `media_type`,
`mappings`, Ziel-IDs, `copy_to_nas`/`copy_to_pcloud`, `is_anime`, optional `files` etc.).
Der optionale Parameter `files` ist nur für `media_type` `'tv'` erlaubt (andere Medientypen werden mit HTTP 400 abgewiesen). Bei gesetztem `files`-Parameter wird der Job mit striktem Scope auf die übergebenen Dateien und deren Begleitdateien ausgeführt (`<stem>.nfo` und `<stem>.sfv` gelten nicht als Begleitdateien und verbleiben im Quellordner). Bei Aufträgen mit `files` dürfen explizite Zielangaben (`new` in `explicit_renames` oder `explicit_subs`) keine Pfadtrennzeichen (`/` oder `\`) enthalten und nicht leer sein; andernfalls bricht der Job vor jeder Dateibewegung laut ab.
Für `media_type` `'movie'` steuert das optionale Objekt `artwork_overrides` (`poster`, `backdrop`, `logo`) die Bildspeicherung unabhängig vom gewählten NFO-Provider (`auto`, `none`, `url` nur für validierte `https://image.tmdb.org/t/p/...`-URLs, `upload` für lokale Base64-Data-URLs bis 15 MB mit Magic-Byte-Prüfung auf JPEG/PNG/WebP, `staged` für serverseitig gestagete Bilder `{"mode": "staged", "id": "<32-hex>"}` [kompatibel auch mit `artifact_id`/`candidate_id`, Kopie via `.part` + `os.replace` ohne Löschung für Job-Retries] sowie ausschließlich für `backdrop` zusätzlich `multi` mit bis zu 10 geordneten `items` aus `url`/`upload`/`staged` als `fanart.*` + `fanart-1.*`… bzw. `backdrop.*` + `backdrop-1.*`…).
Über `nfo_overrides.movie.collections` (Filme/Einzeldokus) bzw. `nfo_overrides.show.collections` (Serien/Doku-Serien inkl. Staffel-2+-Outbox-/NAS-Durchstich) können `0..n` Sammlungen (`str` oder `{"name": str, "tmdb_collection_id"?: str | null}`) als `<set>`-Blöcke geschrieben und im Reverse-Index `items[]` (inkl. Promotion Outbox → NAS) synchronisiert werden; `collections_explicit: true` leert bestehende `<set>`-Blöcke gezielt bei leerer Liste `[]`.
```json
{ "status": "ok", "task_id": "<uuid>" }
```

### `GET /api/queue` · `POST /api/queue/clear` (`/api/queue-clear`) · `POST /api/queue/pause` (`/api/queue-pause`) · `POST /api/queue/resume` (`/api/queue-resume`) · `POST /api/queue/cancel` (`/api/queue-cancel`) · `POST /api/queue/retry` (`/api/queue-retry`) · `POST /api/queue/upload-now` (`/api/queue-upload-now`) · `POST /api/queue/secondary-pause` (`/api/queue-secondary-pause`)
- `GET /api/queue`: Liefert alle Jobs (`queued`, `running`, `pausing`, `paused`, `cancelling`, `waiting_secondary`, `uploading_secondary`, `pausing_secondary`, `paused_secondary`, `auth_required`, `done`, `error`, `cancelled`) sowie Top-Level `secondary_lane` (`{mode, window_start, window_end, paused, within_window, next_window_label, waiting_count, uploading_count, auth_required_count}`). Jobs enthalten bedingt `paused_from` (`"queued"` | `"running"` | `"waiting_secondary"` | `"uploading_secondary"`), `files` bei Gruppen-Jobs, `renamed_files` (`list[str]`, nur bei `files`-Jobs sobald `retry_state.tv_renamed` nach `inbox_root` hochgezogene Arbeitsdateien enthält, inkl. `.mkv`-Konvertierungsziel bei `convert=true` und Nicht-`.mkv`-Quelle) sowie bei Jobs mit Sekundärphase das bedingte Objekt `secondary` (`{phase, wait_reason, next_window_label, force_immediate, can_upload_now, can_retry_secondary_only, targets_done, targets_total, units_done, units_total}`).
- `POST /api/queue/pause` (`/api/queue-pause`): Payload `{"task_id": "<id>"}`. Pausiert einen wartenden (`queued` → `paused`, nachfolgende Jobs überholen sofort), laufenden (`running` → `pausing` → `paused` am nächsten Phasen-/Dateigrenz-Checkpoint) oder in der Sekundärphase befindlichen (`waiting_secondary` → `paused_secondary`, `uploading_secondary` → `pausing_secondary` → `paused_secondary`) Job. Antwort: `200 {"status": "success", "job_status": "paused"|"pausing"|"paused_secondary"|"pausing_secondary"}` (`400`/`404` sonst).
- `POST /api/queue/resume` (`/api/queue-resume`): Payload `{"task_id": "<id>"}`. Setzt einen `paused`-/`pausing`- oder `paused_secondary`-/`pausing_secondary`-Job fort (`queued` bei `paused_from == "queued"`, `waiting_secondary`/`uploading_secondary` in der Sekundärphase, sonst `running`). Antwort: `200 {"status": "success", "job_status": "queued"|"running"|"waiting_secondary"|"uploading_secondary"}` (`400`/`404` sonst).
- `POST /api/queue/cancel` (`/api/queue-cancel`): Payload `{"task_id": "<id>"}`. Bricht einen wartenden, pausierten, laufenden oder in der Sekundärphase befindlichen Job ab (aktive Subprozess-Gruppen inkl. laufender `rclone`-Uploads erhalten `SIGTERM` und nach `1.5 s` `SIGKILL`; unvollständige Zieldateien werden vorbestandssicher bereinigt). Antwort: `200 {"status": "success", "job_status": "cancelled"|"cancelling"}` (`400` bei fehlender `task_id` oder bereits terminalem Status `done`/`error`/`cancelled`, `404` bei unbekannter ID).
- `POST /api/queue/retry` (`/api/queue-retry`): Payload `{"task_id": "<id>"}`. Reiht einen Job im Status `error`, `cancelled`, `auth_required` oder `done` erneut ein und behält bereits erledigte (`done`) oder übersprungene (`skipped`) Pipeline-Schritte bei; nicht wiederholbare Spezialtypen (`normalize`, `unknown`) werden mit HTTP `400` abgelehnt. **Transfer-only-Retry *(ROADMAP #38)*:** Besitzt der Job in `error`, `cancelled` oder `auth_required` offene Upload-Units für sekundäre Speicherziele mit vorhandenen Outbox-Quellen bei bereits abgeschlossener Hauptspur, reiht `retry` ihn ohne Neu-Konvertierung und ohne erneute NAS-Kopie direkt zurück in `waiting_secondary` ein (bei `auth_required` inkl. `force_immediate: true`).
- `POST /api/queue/upload-now` (`/api/queue-upload-now`) *(ROADMAP #38)*: Payload `{"task_id": "<id>"}` (einzelner Auftrag) **oder** `{"all_waiting": true}` (alle wartenden Aufträge für sekundäre Speicherziele). Setzt `force_immediate: true`, startet die Übertragung auf das sekundäre Speicherziel sofort ohne den gespeicherten Grundmodus zu verändern und weckt den `secondary_transfer_worker`. Striktes JSON-Objekt erforderlich (`400`/`404` sonst).
- `POST /api/queue/secondary-pause` (`/api/queue-secondary-pause`) *(ROADMAP #38)*: Payload `{"paused": true | false}` (strikter Boolean, sonst `400`). Pausiert oder setzt die gesamte Upload-Spur für sekundäre Speicherziele fort (`secondary_upload_paused`). Bei `paused: true` wird `force_immediate` auf allen Jobs in `SECONDARY_JOB_STATUSES` zurückgesetzt und ein laufender Transfer kooperativ nach der aktuellen Datei/Episode geparkt.
- `POST /api/queue/clear` (`/api/queue-clear`): Entfernt ausschließlich abgeschlossene Endzustände (`done`, `error`, `cancelled`) aus der Liste; laufende, wartende, pausierte und auf Upload/Anmeldung für ein sekundäres Speicherziel wartende Jobs bleiben erhalten.

### Kinder-/Freigabe-Profile & Emby-Import *(ROADMAP #126)*
- **`POST /api/settings` (`tag_profiles`, `quick_tags`):** `tag_profiles` (≤ `30` Einträge `{id, name, tag, max_fsk}` mit `max_fsk` in `{null, 0, 6, 12, 16, 18}`, Steuerzeichen-/Längenprüfung ≤ `60` Z., Auto-Slug-ID, case-insensitive Tag-Deduplizierung) und `quick_tags` (≤ `60` Strings à ≤ `60` Z., case-insensitiv dedupliziert). Ungültige Typen/Werte → HTTP `400` (`field`); partielle POSTs ohne diese Felder erhalten bestehende Werte.
- **`GET /api/emby/user-tag-profiles`:** Rein lesend (`GET /emby/Users` + `GET /emby/Localization/ParentalRatings`), Rate-Limit `5/60s` (`429`), keine Secrets/Passwörter. Liefert `200 {"status": "success", "profiles": [{emby_user_id, name, max_fsk, raw_parental_rating, rating_hint, whitelist_mode, tags, blacklist_warning, allow_tag_or_rating, block_unrated_items, hints}]}` für Nicht-Admin-Profile. **Blacklist-Schutz:** Bei `IsTagBlockingModeInclusive=false` immer `tags: []` + `blacklist_warning`; ungemappte/fehlende `MaxParentalRating` → `max_fsk: null` + `raw_parental_rating`/`rating_hint`. Fehler: `400` (Emby aus), `429`, `502` (sanitisiert).
- **`GET /api/scan-project` & `GET /api/series/detect` (`metadata_tags`):** Liefern zusätzlich `metadata_tags` (`list[str]`, direkte `<tag>`-Werte aus bestehender `movie.nfo` bzw. `tvshow.nfo`) zur Vorbelegung in Film- und Serien-Assistent.
- **`POST /api/process` (`tags` / `nfo_overrides.<movie|show>.tags`):** Validiert und dedupliziert optionale Tags (Liste aus Strings ≤ `60` Z., keine Steuerzeichen; sonst HTTP `400` mit `field: "tags"`). Neue Filme/Serien erhalten `<tag>` strikt additiv in `movie.nfo`/`tvshow.nfo` (fremde `<tag>` bleiben erhalten; keine `season.nfo` oder Episoden-NFOs). Bei bestehenden NAS-Serien (`nas_nfo_pre == True`) führt der Transfer-Thread zusätzlich `EmbyConnector.add_item_tags()` inkl. `TagItems`-Read-back aus (bei Offline-/deaktiviertem Emby non-blocking mit klarem Log-Hinweis).
- **`POST /api/nas/tags-batch/preview`:** Auth/CSRF, Rate-Limit `15/60s` (`429`), Pfad-Confinement (`nas_root`, außerhalb `sync_categories`/`is_path_allowed`, Symlinks → `400`/`403`), Limit `MAX_BATCH_ITEMS = 200` (`truncated`/`limit_warning`). Body: `{"scope": "collection"|"category"|"folder", "collection_id"|"category_id"|"path": str, "tags"?: list[str], "profile_ids"?: list[str]}`. Löst `collection` via `get_collection` + `fetch_boxset_members_with_tags()` (bzw. lokales Fallback) in einzelne Filme/Serien auf (nie BoxSet) und `category`/`folder` via `fetch_library_items_with_tags()` (kein N+1). Liefert pro Titel `status` (`will_add`/`already_present`/`not_in_emby`/`error`), FSK-/Vormerken-/Serien-Hinweise, `summary` & `nfo_asymmetry_note`.
- **`POST /api/nas/tags-batch/apply`:** Auth/CSRF, Rate-Limit `5/60s` (`429`), gleiches Pfad-Confinement & `MAX_BATCH_ITEMS = 200`. Strikt **add-only** (kein Entfernen, kein `FullRefresh`), `EmbyConnector.add_item_tags()` mit `TagItems`-Read-back, idempotentes Überspringen (`already_present`). Filme: `movie.nfo` unberührt (Emby-NFO-Saver); Serien: additive `tvshow.nfo`-Spiegelung (frischer Fingerprint + 1× `NfoConflictError`-Retry, `create_backup=True`, `MAX_NFO_BACKUPS = 3`, keine Staffel-/Episoden-NFOs) mit getrenntem Status (`applied_nfo_warning`) bei fehlender/schreibgeschützter `tvshow.nfo`; Teilfehler/Offline-Emby explizit in `items[]`/`failed_items[]`.
- **`GET /api/emby/tags` *(ROADMAP #127)*:** Rein lesender Einzelabruf bestehender Emby-Tags (`GET /emby/Tags`), eigenes Rate-Limit `20/60s` (`429`), Normalisierung ohne `MAX_QUICK_TAGS`-Kappung (`<= 60` Z., case-insensitiv dedupliziert, `casefold`-sortiert, Limit `MAX_EMBY_TAGS = 1000`). Degradiert bei deaktiviertem Emby mit `200 {"ok": true, "emby_available": false, "tags": [], "reason": "..."}`; sonst `200 {"ok": true, "emby_available": true, "tags": [...]}` bzw. sanitisierte `502`. `POST /api/settings` gibt bei übergebenen `tag_profiles`/`quick_tags` die normalisierten Felder (inkl. erzeugter `id`-Slugs) abwärtskompatibel in der `200`-Antwort mit zurück.
- **Erweiterungen `/api/nas/tags-batch/preview` & `/apply` *(ROADMAP #127 E2)*:** Emby-Items enthalten `Genres` (NFO-`<genre>`-Fallback) und Emby-only-Pfad-Confinement (`_has_symlink` + `is_path_allowed`, `tvshow.nfo`-FSK-Fallback inkl. Hinweis). Preview unterstützt `offset` (`int >= 0`, Default `0`, sonst `400`; `limit_warning` `Zeige X–Y von N`) und liefert in `summary` zusätzlich `prebooked`, `missing_fsk`, `available_genres`, `offset`, `has_more`. Neuer Scope `scope: "profile_gap"` (*Familien-Check / Profil-Lücke*): erfordert `profile_id` mit `max_fsk` (`0/6/12/16/18`, abweichende `tags`/`profile_ids` → `400`), optional `category_id`, scannt pfad-konfinierte `sync_categories` (`emby_id`-dedupliziert), filtert vor Slicing auf offene Lücken (`fsk <= max_fsk`, `will_add`) und meldet `gap_excluded_missing_fsk`, `gap_excluded_above_fsk`, `gap_already_tagged` (Emby-Offline: `items: []`, `emby_available: false`, `emby_error`). Apply validiert `emby_ids` streng (nicht-leere String-Liste, dedupliziert `<= 200`, max. 1×/ID; sonst `400`) gegen die gesamte Scope-Menge (auch `offset > 0`).
- **Erweiterung `POST /api/nas/tags-batch/preview` (`only_missing`):** Optionaler Parameter `only_missing` (`bool`, Default `false`; `null` oder fehlend → `false`, jeder andere Nicht-`bool`-Wert → HTTP `400`). Bei `only_missing: true` auf den Scopes `collection`, `category` und `folder` werden bereits getaggte Titel (`status == "already_present"`) vor dem `MAX_BATCH_ITEMS = 200`-Block-Schnitt ausgeblendet, sodass ungetaggte Titel (`will_add`, `not_in_emby`, `error`) aus Position `> 200` in Block 1 nachrücken (`total_found`, `truncated`, `has_more` und `limit_warning` beziehen sich auf die verbleibende Kandidatenmenge). Das neue Antwortfeld `summary.hidden_already_present` (`int >= 0`, Default `0`) meldet die Anzahl ausgeblendeter Titel; bei `scope: "profile_gap"` bleibt `hidden_already_present: 0` (bereits getaggte Titel bleiben in `gap_already_tagged`). `POST /api/nas/tags-batch/apply` bleibt unverändert add-only.
- **Erweiterungen `/api/nas/tags-batch/preview` & `/apply` *(ROADMAP #128 E1 — „Tag im Mittelpunkt“ & gezieltes Entfernen)*:**
  - **Scope `all_categories`:** Neuer Scope `scope: "all_categories"` (*„Alle Kategorien (Bibliothek)“*) scannt alle aktiven, symlink-freien, erlaubten `sync_categories` über den gemeinsamen konfinierten Scanner (dedupliziert nach `realpath`/`emby_id`); gesetztes `path` oder `category_id` wird mit HTTP `400` abgelehnt, Symlinks / verbotene Roots mit HTTP `403` blockiert.
  - **Pre-Slice-Filter `presence_filter` & Item-Feld `tags_to_remove`:** Optionaler Preview-Parameter `presence_filter` (`"all" | "missing" | "present"`, abwärtskompatibel zu `only_missing: bool`; ungültige Werte oder widersprüchliche Kombinationen aus `presence_filter` und explizitem `only_missing` → HTTP `400`). Filterung erfolgt vor dem `MAX_BATCH_ITEMS = 200`-Schnitt (nicht bei `profile_gap`): `"missing"` blendet `already_present` aus (`summary.hidden_already_present`), `"present"` behält ausschließlich Titel mit nicht-leerem `tags_to_remove` sowie `status == "error"` (Emby-Offline-Fehler bleiben sichtbar) und zählt ausgeblendete Titel in `summary.hidden_missing` (`int >= 0`). Jedes Item liefert abwärtskompatibel `tags_to_remove` (Schnittmenge aus `target_tags` und `current_tags` bei gesetzter `emby_id` ohne Fehler); `summary` ergänzt `presence_filter`, `hidden_missing` und `removable` (`int >= 0`).
  - **Gezieltes & kombiniertes Entfernen (`remove_emby_ids`):** `POST /api/nas/tags-batch/apply` akzeptiert optional `remove_emby_ids` (nicht-leere String-Liste; `emby_ids` darf dann `[]` oder weggelassen sein; bei `emby_ids: []` ohne `remove_emby_ids` bleibt HTTP `400`). **Harte Sicherheitsgrenzen (`400`):** strikte **1-Tag-Schranke** (`len(tags) == 1`), verboten auf `scope: "profile_gap"`, keine Überschneidung `emby_ids ∩ remove_emby_ids`, Gesamtsumme `len(emby_ids) + len(remove_emby_ids) <= MAX_BATCH_ITEMS = 200`; IDs außerhalb des aufgelösten Scopes (`all_items`) werden nie bearbeitet. Fehlt das Tag am Titel bereits, erfolgt idempotentes Überspringen (`status: "not_present"`, `emby_ok: true`, `removed_tags: []`). Sonst ruft das Backend `EmbyConnector.remove_item_tags()` (`POST /emby/Items/{id}/Tags/Delete` + verpflichtendes `TagItems`-Read-back) auf; Filme lassen `movie.nfo` unberührt (`status: "removed"`, `nfo_status: "emby_managed"`), Serien entfernen das `<tag>` gezielt und byte-genau aus `tvshow.nfo` (`patch_nfo_fields(..., {"tags_remove": ...})`, frischer Fingerprint, 1× `NfoConflictError`-Retry, `create_backup=True`, `MAX_NFO_BACKUPS = 3`; Status `"removed"` bzw. `"removed_nfo_warning"`). `summary` ergänzt `removed`, `removed_nfo_warning` und `not_present` (`removed + removed_nfo_warning` zählen in `emby_succeeded`, `removed_nfo_warning` zählt in `partial` und `failed_items`).
- **Erweiterungen `/api/nas/tags-batch/*` *(ROADMAP #129 E1 — Vorgemerkt-Pre-Slice, exakte FSK / fremde Einstufungen & dauerhafter lokaler Übersprungen-Merker)*:**
  - **Pre-Slice-Filter `only_prebooked` & `fsk_filter` sowie `other_rating` in `POST /api/nas/tags-batch/preview`:**
    - `only_prebooked` (`bool | null`, Default `false`; Nicht-`bool` → HTTP `400`; auf `scope: "profile_gap"` wirkungslos mit `summary.only_prebooked: false`, `summary.hidden_not_prebooked: 0`).
    - `fsk_filter` (`str | null`, Default `"all"`; erlaubt: `"all"`, `"0"`, `"6"`, `"12"`, `"16"`, `"18"`, `"eq:0"`, `"eq:6"`, `"eq:12"`, `"eq:16"`, `"eq:18"`, `"missing"`, `"unrated"`, `"other"`; `int`/`bool`/unbekannter Wert → HTTP `400`). Beide Filter sind frei kombinierbar, wirken **vor** dem `MAX_BATCH_ITEMS = 200`-Schnitt (Treffer aus Position `> 200` rücken in Block 1 nach) und halten Emby-`error`-Items immer sichtbar.
    - **Fremde Einstufungen (`other_rating`):** `raw_rating` wird vorab von Steuerzeichen bereinigt (`null`, wenn danach leer). Jedes Item ergänzt `other_rating` (`bool`: `fsk is None and raw_rating is not None`; `missing_fsk` bleibt unverändert `fsk is None`, und `profile_gap` schließt fremde Einstufungen weiterhin streng über `gap_excluded_missing_fsk` aus). Bei `other_rating: true` lautet der Hinweis `Keine deutsche FSK („<raw_rating[:40]>“) — in Emby/NFO prüfen.` (mit `…` bei `> 40` Zeichen).
    - **Gesamt- vs. Seitenzähler in `summary`:** `prebooked_total`, `missing_fsk_total` und `other_rating_total` zählen über die aufgelöste Basis-Menge **vor** `only_prebooked`, `fsk_filter` und dem 200er-Schnitt; `prebooked`, `missing_fsk` und `other_rating` zählen weiterhin den aktuellen Block. Ergänzt um `only_prebooked`, `fsk_filter`, `hidden_not_prebooked`, `hidden_fsk`, `hidden_skipped` und `skipped_total_for_tag`.
  - **Lokaler Übersprungen-Merker (`data/tags_batch_skipped.json`):** Strikt read-only geladen im Preview (inkl. rein lesendem `.bak`-Fallback bei Korruption oder Nicht-`dict`-JSON; `preview` schreibt niemals auf Disk), atomar via `.tmp` + `flush` + `fsync` + `os.replace` und Valid-Dict-`.bak`-Schutz unter `tags_batch_skipped_lock` gespeichert (Obergrenzen `MAX_SKIPPED_TAGS = 200`, `MAX_SKIPPED_PER_TAG = 5000` mit deterministischer Eviction nach ältestem `skipped_at`; leere Tag-Buckets werden entfernt).
    - **Im Preview (`POST /api/nas/tags-batch/preview`):** Bei genau `1` gewähltem Tag liefert die Antwort `skipped_items` (`[{emby_id, title, media_type, fsk, raw_rating, other_rating, skipped_at}]`, sortiert nach `(title.casefold(), media_type, emby_id)`, ohne bereits im Scope getaggte `already_present`-Titel; `summary.skipped_total_for_tag == len(skipped_items)`). Im Ergänzen-Modus (`scope == "profile_gap"` oder `presence_filter == "missing"`) werden gemerkte `will_add`-Titel vor dem 200er-Schnitt ausgeblendet (`summary.hidden_skipped`; Emby-`error`-Items bleiben sichtbar; bei Offline-Emby werden `skipped_items` weiterhin read-only mit `hidden_skipped: 0` geliefert). Bei `presence_filter` `"present"`/`"all"` bleibt `hidden_skipped: 0`; bei `>= 2` Tags gilt `skipped_items: []`, `skipped_total_for_tag: 0`, `hidden_skipped: 0`.
    - **Im Apply (`POST /api/nas/tags-batch/apply`):** Optionales `skipped_emby_ids` (nicht-leere String-Liste, Roh-Länge `<= 800`, dedupliziert `1..200`, strikte 1-Tag-Schranke, paarweise disjunkt zu `emby_ids` und `remove_emby_ids`; `len(emby_ids) + len(remove_emby_ids) <= 200`; erlaubt auch auf `profile_gap`). Fehlt `emby_ids` bei gesetztem `remove_emby_ids` oder `skipped_emby_ids`, werden **0** Titel hinzugefügt (kein Legacy-All-Add; Skip-only führt 0 Emby-/NFO-Schreibzugriffe aus). Gespeichert werden ausschließlich `will_add`-Titel im aufgelösten Scope (`summary.skipped_recorded`); Emby und NFOs bleiben dafür unberührt. Alle erfolgreich getaggten (`applied`, `applied_nfo_warning`) oder bereits vorhandenen (`already_present`) Titel werden automatisch aus dem Merker des/der betroffenen Tags bereinigt (No-op ohne Disk-Write, wenn nicht gemerkt). Schreibfehler (`OSError`) werden sichtbar propagiert (HTTP `500` bei Skip-only, explizites `ok: false`/`partial: true`/`skipped_error` im Kombilauf).
  - **`POST /api/nas/tags-batch/skipped/restore`:** Auth/CSRF-geschützt, eigenes Rate-Limit `15/60s` (`429`), rein lokal (kein Emby-/NFO-Zugriff). Payload: `{"tag": "<str>", "restore_all": true}` **oder** `{"tag": "<str>", "emby_ids": ["<id>", ...]}` (`emby_ids`: Roh-Länge `<= 2000`, `1..500` eindeutige nicht-leere Strings; leeres/ungültiges `tag`, beide Optionen gleichzeitig, keine Option oder `restore_all: false` ohne `emby_ids` → HTTP `400`). Entfernt die gewählten bzw. alle Merker-Einträge atomar mit `.bak` (bei `restored == 0` kein Disk-Write; leere Tag-Buckets werden entfernt; `OSError` → HTTP `500`). Antwort `200`: `{"ok": true, "tag": "<tag>", "restored": <int>, "remaining": <int>, "skipped_items": [...]}`.
- **Erweiterungen `POST /api/nas/tags-batch/preview` *(ROADMAP #130 E1 — wählbare Blockgröße & Pre-Slice für Medientyp, Genres & Tag-Ausschluss)*:**
  - **Wählbare Blockgröße `page_size`:** Optionaler Parameter `page_size` (`int | null`; fehlend/`null` nutzt `MAX_BATCH_ITEMS = 200`; gesetzter Wert muss strikt `int` [kein `bool`] in `VALID_PAGE_SIZES = (50, 100, 200)` sein, effektiv `min(page_size, MAX_BATCH_ITEMS)`, sonst HTTP `400`). Steuert Slicing, `offset`, `has_more`, `truncated`, `limit_warning` (`Zeige X–Y von N Titeln (Limit: <page_size> pro Block).`) und `summary.page_size`, während `summary.max_batch_items` unverändert `MAX_BATCH_ITEMS = 200` bleibt. `POST /api/nas/tags-batch/apply` ignoriert `page_size` sowie alle weiteren Preview-Filterparameter und erzwingt weiterhin das harte Schreiblimit `MAX_BATCH_ITEMS = 200`.
  - **Kombinierbare Pre-Slice-Filter `media_type`, `include_genres`, `exclude_genres`, `exclude_tags`:**
    - `media_type` (`str | null`, Default `"all"`; erlaubt: `"all"`, `"movie"`, `"tvshow"`; andere Typen/Werte → HTTP `400`).
    - `include_genres`, `exclude_genres`, `exclude_tags` (je `list[str] | null`, Default `[]`; Roh-Länge `<= 200`, jedes Element String nach Steuerzeichen-Strip + `.strip()` nicht leer und `<= 60` Zeichen, case-insensitiv dedupliziert auf `<= 60` Einträge; sonst HTTP `400`).
    - Alle Filter wirken frei kombinierbar mit `presence_filter`, lokalem Übersprungen-Merker, `only_prebooked` und `fsk_filter` **vor** dem Block-Schnitt (auch auf `scope: "profile_gap"`), sodass Treffer aus Position `> 200` (bzw. `> page_size`) in Block 1 nachrücken. Bei Genres schlägt `exclude_genres` immer `include_genres`; `exclude_tags` prüft case-insensitiv gegen `item.current_tags`. Emby-`error`-Items bleiben unter allen Filtern sichtbar; der Endpunkt bleibt strikt **read-only**.
  - **Neue `summary`-Felder (abwärtskompatibel):** `page_size`, `media_type_filter`, `include_genres`, `exclude_genres`, `exclude_tags`, `hidden_media_type`, `hidden_genres`, `hidden_excluded_tags`, `available_genres_all` und `available_tags_all`. `available_genres_all` und `available_tags_all` werden über die gesamte Basis-Menge **vor** allen Ansichtsfiltern (`only_prebooked`, `fsk_filter`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags`) und dem Block-Schnitt berechnet (case-insensitiv dedupliziert, `casefold`-sortiert), während `available_genres` unverändert die Genres der aktuellen Seite liefert.
- **Präzisierung `POST /api/nas/tags-batch/preview` *(ROADMAP #132 — echtes „Vorgemerkt“ & `above_profile_fsk`)*:**
  - **Strikte Trennung `prebooked` vs. `above_profile_fsk`:** Für jedes Ziel-Profil `p` mit `max_fsk` und `fsk > p.max_fsk` gilt `prebooked: true` (und Hinweis `Vorgemerkt (<Profil>): FSK <X> > FSK <Y> — erst ab FSK <X> sichtbar.`) nur noch dann, wenn das Profil-Tag im Emby-Item **bereits vorhanden** ist (`emby_id` gesetzt, kein `error`, `p.tag` in `current_tags`). Trägt der Titel das Profil-Tag noch nicht (oder fehlt Emby / Offline), setzt das Item additiv `above_profile_fsk: true` (`prebooked` bleibt für dieses Profil `false`) und liefert den Konjunktiv-Hinweis `Über FSK-Grenze (<Profil>): FSK <X> > FSK <Y> — wäre erst ab FSK <X> sichtbar.`. Bei `fsk: null` sind sowohl `prebooked` als auch `above_profile_fsk` `false`; bei Multi-Tag-Kombinationen können beide Flags unabhängig `true` sein.
  - **Auswirkung auf Zähler, Filter & Apply:** `summary.prebooked_total`, `summary.prebooked` und `only_prebooked: true` zählen und filtern unverändert über `item.prebooked` (Emby-`error`-Items bleiben unter `only_prebooked: true` sichtbar) und erfassen damit exakt die wirklich bereits vorgemerkten Titel (im Modus `presence_filter: "missing"` mit 1 Profil-Tag gilt `prebooked_total: 0`). `POST /api/nas/tags-batch/apply` bleibt unverändert (bewusst ausgewählte `above_profile_fsk`-Titel lassen sich weiterhin taggen).
- **Erweiterung `/api/nas/tags-batch/preview` & `/apply` *(ROADMAP #133 — Scope `source_tag` „Titel eines vorhandenen Tags“)*:**
  - **Neuer pfad-konfinierter Scope `scope: "source_tag"`:** Erfordert Pflichtparameter `source_tag` (String nach Steuerzeichen-Entfernung und `.strip()` nicht leer und `<= 60` Zeichen; fehlend/leer/zu lang/Nicht-String sowie fremde Scope-Parameter `path`, `category_id` oder `collection_id` → deterministisches HTTP `400` bereits vor jedem Emby-Aufruf).
  - **Auflösung & Filterung:** Scannt alle aktiven, symlink-freien, erlaubten `sync_categories` identisch zu `all_categories` (`scope_label: "Quell-Tag: <source_tag>"`) und filtert bei erreichbarem Emby case-insensitiv gegen `current_tags` vor `presence_filter`, lokalem Übersprungen-Merker, Pre-Slice-Filtern (`only_prebooked`, `fsk_filter`, `media_type`, `include_genres`, `exclude_genres`, `exclude_tags`) und dem Block-Schnitt (`page_size`/`offset`). Bei Offline-Emby bleiben lokale `error`-Items samt `emby_available: false`/`emby_error` sichtbar. In `preview` ergänzt `summary.source_tag` ausschließlich bei `scope: "source_tag"` den bereinigten Quell-Tag-Wert (alle anderen Scopes und `apply` bleiben schema-unverändert).
  - **Sicheres `apply_tags_batch()`:** Nutzt unverändert `_resolve_scope()`, sodass übergebene `emby_ids`, `remove_emby_ids` und `skipped_emby_ids` ausschließlich auf pfad-konfinierte Titel mit vorhandenem `source_tag` wirken (fremde IDs werden ignoriert; das ursprüngliche `source_tag` und fremde Tags bleiben unberührt, `tvshow.nfo` wird bei Serien additiv gespiegelt).
