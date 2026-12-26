---
kind: plan
status: approved
approved_by: alex
approved_on: 2026-12-26
approval_quote: "Super, das passt für mich. Der Chancenrückkanal sollte auf jeden Fall mit umfassen, wie man das am besten vielleicht für Bestandsfilme oder für eine Bestandsbibliothek anlegt, dass man irgendwie vielleicht nach bestimmten Regeln die Filme aussuchen kann oder was auch immer, um dann Tags zu vergeben."
---

# Feature Briefing: Kinder-/Freigabe-Profile, gestraffter Wizard-Schritt 2 mit Tag-Modal & Emby-Bulk-Tagging (`ROADMAP #126`)

## 1. Problemstellung

In Emby (`4.9.5.0`) lassen sich Kollektionen nicht direkt als Kindersicherung freischalten — Tags auf einem `BoxSet` werden nicht auf die enthaltenen Filme vererbt (von Alex live bestätigt). Eine zuverlässige Whitelist-Kindersicherung (*„Erlaube nur Inhalte mit diesen Stichworten“* in UND-Kombination mit der Altersfreigabe `DE-6/FSK-6` bzw. `DE-12/FSK-12` und aktivem *„Ohne Altersfreigabe blockieren“*) verlangt daher Tags direkt an jedem freigegebenen Film bzw. an jeder Serie (`tvshow`).

Emby selbst bietet kein natives Massen-Tagging, speichert Serien-Tags nicht in `tvshow.nfo` (`MetadataSavers = []`) und ignoriert bei bereits indexierten Filmen reine `.nfo`-Änderungen auf der Platte (ein `FullRefresh` überschreibt die `.nfo` sogar wieder mit dem Emby-DB-Stand — am 26.12.2026 live auf Alex' Emby `4.9.5.0` verifiziert). Gleichzeitig sollen Nutzer Tags beim Hinzufügen neuer Medien im Film- und Serien-Assistenten sauber an einem gestrafften Metadaten-Schritt (Schritt 2) pflegen, gute Titel für jüngere Kinder bereits **vormerken** dürfen (auch wenn deren aktuelle FSK-Grenze noch niedriger liegt) und bestehende Sammlungen/Ordner sicher per Trockenlauf nachpflegen können — ohne fremde/manuelle Tags zu überschreiben.

## 2. Zielnutzer

Alex (und andere Familien-/Heimserver-Nutzer mit Emby/Jellyfin/Kodi), die das Medienwerkzeug als zentrale Ordnungs- und Vorbereitungsinstanz auf dem NAS einsetzen:
- **In den Einstellungen (`#settings-tab-sync`, unter `#settings-emby-block`):** Einmalige Pflege von Kinder-/Freigabe-Profilen (Name, exakter Emby-Tag, FSK-Obergrenze — von Hand oder per 1-Klick-Leseabruf direkt aus Emby) sowie optionalen allgemeinen Schnell-Tags (z. B. `gast-ok`, `weihnachten`, `ard-mediathek`).
- **Im Film- und Serien-Assistenten (Schritt 2):** Gestraffter Metadaten-Schritt mit kompakter Anzeige von Sammlungen & Tags sowie kleinem Auswahl-Modal für Tags (Vorschläge statt blindem Anhaken; Vormerken über FSK-Grenze jederzeit erlaubt; FSK-Hinweise ausschließlich im Modal; 1-Zeilen-Kontrollanzeige in Schritt 4/5).
- **Unter *Bibliothek → Werkzeuge*:** Trockenlauf-Bulk-Werkzeug, um ganze Sammlungen (aufgelöst in ihre einzelnen Filme/Serien) oder NAS-Ordner/Kategorien sicher und additiv nachzutaggen.

## 3. Akzeptanzkriterien

### Etappe 1 (`E1` — Profile, Emby-Import, additives NFO-`<tag>` & Emby-TagService)
- [ ] **E1-AK1 (Settings-Schema, Validierung & Partial-POST-Erhalt):** Es prüft, dass `tag_profiles` (Liste von `{id, name, tag, max_fsk}` mit `max_fsk` in `{None, 0, 6, 12, 16, 18}`, Steuerzeichen-/Längenprüfung, case-insensitiver Tag-Deduplizierung) und `quick_tags` (optionale allgemeine Schnell-Tags) in `gui/core/persistence.py` und `POST /api/settings` sicher normalisiert, validiert (ungültige Typen/Werte → HTTP `400`) und persistent gespeichert werden, bestehende `settings.json`-Felder nicht beschädigen und partielle `POST /api/settings`-Aufrufe (z. B. Theme-Autosave ohne `tag_profiles`/`quick_tags`) vorhandene Profile und Schnell-Tags unverändert erhalten.
- [ ] **E1-AK2 (Read-only Emby-Profil-Import mit Rate-Limit & Blacklist-Schutz):** Es prüft, dass `GET /api/emby/user-tag-profiles` über `_check_emby_rate_limit()` begrenzt wird, ausschließlich lesend (`GET /emby/Users` + `GET /emby/Localization/ParentalRatings`, niemals schreibend auf Benutzerkonten) Nicht-Admin-Profile liefert mit `max_fsk` (deterministisch aus `MaxParentalRating` aufgelöst; ungemappte/fehlende Werte → `max_fsk: None` plus `raw_parental_rating`/Klartext-Hinweis), `whitelist_mode` (`IsTagBlockingModeInclusive`), `tags` (bei `IsTagBlockingModeInclusive=True` aus `BlockedTags`; bei `IsTagBlockingModeInclusive=False` **Blacklist-Schutz**: `tags: []` und expliziter Hinweis, sodass Blacklist-Tags niemals still als Whitelist-Freigabetags übernommen werden), `allow_tag_or_rating` (`AllowTagOrRating`) und `block_unrated_items`, keine Passwörter/Tokens/API-Keys leakt und bei deaktiviertem/unerreichbarem Emby eine klare, sanitisierte Fehlermeldung liefert.
- [ ] **E1-AK3 (Additives, bytegenaues NFO-`<tag>`-Patching):** Es prüft, dass `extract_nfo_tags()` und `patch_nfo_fields(..., {"tags_add": [...]})` in `gui/core/nfo_mutation.py` für `<movie>` und `<tvshow>` neue `<tag>`-Elemente XML-escaped, case-insensitiv dedupliziert und bytegenau einfügt, bestehende fremde `<tag>`-Elemente sowie andere Felder/Kommentare/Encoding 100 % unverändert lässt, niemals `<tag>`-Blöcke löscht (add-only) und für `<season>`/`<episodedetails>` schreibend ablehnt.
- [ ] **E1-AK4 (Gezielte Emby-TagService-API mit Read-back & öffentlichen Lese-Helfern):** Es prüft, dass `EmbyConnector` (samt `NullMediaServerConnector`-Stubs) in `gui/core/emby_connector.py` (a) `add_item_tags(emby_id, tags)` über `POST /emby/Items/{id}/Tags/Add` (`{"Tags": [{"Name": ...}]}`) ausführt, anschließend per `GET /emby/Users/{adminId}/Items/{id}` (`TagItems`) aktiv zurückliest (Read-back) und nur dann Erfolg meldet, wenn alle angeforderten Tags tatsächlich in `TagItems` bestätigt sind (HTTP `204` allein genügt nicht; fremde Tags bleiben unberührt; saubere Fehlerklassen bei Timeout/401/404/5xx), und (b) öffentliche, N+1-freie Lese-Helfer `fetch_library_items_with_tags()`, `fetch_boxset_members_with_tags(boxset_id)` (jeweils mit `Fields="Path,ProviderIds,ProductionYear,Tags,TagItems,OfficialRating"`) sowie `get_item_tags(emby_id)` bereitstellt.
- [ ] **E1-AK5 (Einstellungs-UI in `#settings-tab-sync`, Fassaden-Import, Cache-Busting & 5-Theme-A11y):** Es prüft, dass unter *Einstellungen* **kein 5. Tab** entsteht, sondern im bestehenden Tab `#settings-tab-sync` (unter `#settings-emby-block`) ein kompakter Bereich *„Kinder-Freigaben & Tags“* (`gui/static/js/tags_settings_ui.js`, per Re-Export über `gui/static/js/nfo_ui.js` in `app.js` eingebunden, sodass `app.js` bei exakt 12 Imports bleibt) Profile anlegen/bearbeiten/löschen, Schnell-Tags pflegen und bei aktiver Emby-Anbindung per Button *„Aus Emby übernehmen“* importieren kann (mit Blacklist-Hinweis, ohne Blacklist-Tags als Whitelist anzulegen), sauber an `settings-save-bar` und Theme-Autosave-Snapshot-Isolation angebunden ist, CSS-Regeln über alle 5 Themes WCAG-AA-Kontrast + `forced-colors` einhalten (**ohne** `in oklch`, `color-mix(...)` oder `color: var(--accent)`), und `?v=161` → `?v=162` über alle statischen Dateien und die 3 `?v=161`-gepinnten Legacy-Tests konsistent (`npm run test:frontend` komplett grün) bleibt.

### Etappe 2 (`E2` — Gestraffter Wizard-Schritt 2, Tag-Modal & Transfer-Pipeline)
- [ ] **E2-AK1 (Gestraffter Schritt 2, DOM-Parität & Fassaden-Invarianten):** Es prüft, dass Schritt 2 in `film_wizard.js`, `series_wizard.js` und `index.html` (1:1 DOM-Parität zwischen `index.html` und `buildWizardDom()`) durch ein kompakteres Plot-Feld (default 2–3 Zeilen, vergrößerbar), eine gestraffte Sammlungs-Zeile (opt-in `compact`-Modus in `collections_ui.js`, sodass NFO-Agent und bestehende Sammlungs-Tests intakt bleiben) und eine neue kompakte Tags-Zeile (aktive Tag-Chips + `+ Tags wählen…`-Button) entlastet wird; `tags_modal_ui.js` (`?v=162`) wird über einen 1-Zeilen-Re-Export in `nfo_editor.js` angebunden (`film_wizard.js` bleibt bei exakt 3 Imports, `nfo_editor.js` bleibt `<= 1073` Zeilen!).
- [ ] **E2-AK2 (Kleines Tag-Auswahl-Modal mit Vorschlägen & Vormerken):** Es prüft, dass `tags_modal_ui.js` beim Öffnen aus Schritt 2 (a) passende Kinderprofile anhand der aktuellen FSK als **Vorschlag markiert, aber niemals blind anhakt**, (b) das Auswählen **jedes** Kinderprofils auch oberhalb seiner FSK-Grenze erlaubt und direkt im Modal als sachlichen Hinweis kennzeichnet (*„Vorgemerkt — aktuell über FSK X, wird ab FSK Y sichtbar“*), (c) bei fehlender FSK den Hinweis *„Ohne FSK blockt Emby diesen Titel trotz Tag“* ausschließlich im Modal (nicht neben dem FSK-Feld in Schritt 2) anzeigt, und (d) konfigurierte Schnell-Tags sowie optionale freie Tag-Eingabe unterstützt (Status per Text + Icon/Label, nicht nur Farbe; `aria-modal="true"`, ESC, Focus-Return; 5-Theme-WCAG-AA ohne `in oklch`/`color-mix`/`color: var(--accent)`).
- [ ] **E2-AK3 (1-Zeilen-Kontrollanzeige in Schritt 4/5):** Es prüft, dass im letzten Schritt des Film-Wizards (Schritt 4, inkl. `index.html`-Parität) und Serien-Wizards (Schritt 5) gewählte Tags kompakt als lesende 1-Zeilen-Zusammenfassung angezeigt werden (keine doppelte Eingabemaske).
- [ ] **E2-AK4 (Transfer-Pipeline & Bestands-`metadata_tags`-Rücklauf):** Es prüft, dass (a) `project_api.py` (`/api/scan-project`), `search_api.py` (`/api/detect-series-folder`) und `app.js` (`scanProject` / `resolveWizardProjectContext` / `openFilmWizard` / Serien-Kontext) vorhandene `metadata_tags` aus Bestands-NFOs in Film- und Serien-Wizard durchreichen, (b) `queue_api.py` und `processor.py` gewählte `tags` validieren/sanitisieren und bei neuen Filmen/Serien vor Erstindex additiv in `movie.nfo` bzw. `tvshow.nfo` schreiben (fremde `<tag>` bleiben 100 % erhalten; keine `season.nfo` / Folgen-NFOs!), und (c) bei bestehenden NAS-Serien (`nas_nfo_pre == True`) zusätzlich `EmbyConnector.add_item_tags()` mit Read-back ausführen (bei Offline-Emby non-blocking mit klarem Log-Hinweis statt stillem Erfolg; bereits archivierte Bestandsfilme werden bewusst über das Bulk-Werkzeug in E3 nachgepflegt).

### Etappe 3 (`E3` — Bestands-Bulk-Werkzeug unter *Bibliothek → Werkzeuge* & `ROADMAP.md`)
- [ ] **E3-AK1 (Bulk-Trockenlauf-Preview mit Pfad-Confinement, Rate-Limit & Scope-Auflösung):** Es prüft, dass `POST /api/nas/tags-batch/preview` (Auth/CSRF, Rate Limiting, Pfad-Confinement: `nas_root` selbst, Pfade außerhalb konfigurierter `sync_categories`/`is_path_allowed` sowie Symlink-Ausbrüche strikt `400`/`403`) sowohl `scope == "collection"` (löst lokales `collections.py`-Profil via `get_collection(id)` + `emby_id` über `fetch_boxset_members_with_tags()` bzw. Fallback auf lokale Mitglieder in die einzelnen Filme/Serien auf — niemals nur BoxSet!) als auch `scope == "category"` und `scope == "folder"` (über `fetch_library_items_with_tags()`, kein N+1) unterstützt, eine explizite Obergrenze `MAX_BATCH_ITEMS` (z. B. `200`, darüber klarer Hinweis/Begrenzung statt HTTP-Timeout) einhält und pro Titel liefert: Titel, Medientyp (`movie`/`tvshow`), Emby-Status (`will_add`, `already_present`, `not_in_emby`, `error`), Ziel-Tags und sachlichen FSK-/Vormerken-Hinweis (inkl. Hinweis bei fehlender FSK oder über Profil-Grenze; bei Serien Hinweis, dass Tag auf Serienebene sitzt und FSK pro Episode weiter gilt).
- [ ] **E3-AK2 (Idempotentes add-only Bulk-Apply mit Emby-Read-back, Serien-`tvshow.nfo`-Durability & Sicherheits-Guards):** Es prüft, dass `POST /api/nas/tags-batch/apply` (Auth/CSRF, Rate Limiting, Pfad-Confinement, `MAX_BATCH_ITEMS`) strikt **add-only** arbeitet (niemals Tags entfernt, niemals fremde Emby-/NFO-Tags berührt, niemals `FullRefresh` auslöst), für jeden Eintrag `EmbyConnector.add_item_tags()` inkl. Read-back ausführt, bei **Filmen/Dokus** `movie.nfo` **nicht** doppelt patcht (Embys NFO-Saver schreibt sie selbst — kein Fingerprint-Race!), bei **Serien** nach bestätigtem API-Add die lokale `tvshow.nfo` mit frischem Per-File-Fingerprint und 1× Retry bei `NfoConflictError` (`create_backup=True` mit bestehender Prune-Grenze `MAX_NFO_BACKUPS = 3`) additiv spiegelt und getrennten, ehrlichen Status meldet, falls Emby-API ok aber `tvshow.nfo` fehlte/schreibgeschützt war, keine `season.nfo` oder Episoden-NFOs anfasst, bei Teilfehlern/Offline-Emby jeden fehlgeschlagenen Eintrag explizit meldet und bei wiederholtem Ausführen bereits bestätigte Einträge idempotent überspringt.
- [ ] **E3-AK3 (Bulk-UI unter *Bibliothek → Werkzeuge* & 5-Theme-A11y):** Es prüft, dass unter `#library-tab-tools` eine neue Werkzeug-Karte *„Kinder-Freigaben & Tags (Stapel)“* (`gui/static/js/tags_batch_ui.js`, per Re-Export über `gui/static/js/nfo_ui.js` in `app.js` eingebunden mit `?v=162`, sodass `app.js` bei exakt 12 Imports bleibt) ein Trockenlauf-Modal (`#modal-tags-batch-preview` im Muster von `#modal-fsk-batch-preview`) öffnet, mit Scope-Wahl (Sammlung / Kategorie / Ordner), Profil-/Tag-Auswahl, Vorschau-Liste pro einzelnem Titel/Mitglied, Zählern (`werden ergänzt / bereits vorhanden / nicht in Emby / Fehler`), kurzem Summary-Hinweis zur NFO-Saver-Asymmetrie (Filme speichert Emby selbst, Serien spiegelt Medienwerkzeug in `tvshow.nfo`), deaktiviertem Anwenden-Button bis zur gültigen Vorschau, sichtbarem Teilfehler-Bericht nach Apply sowie vollständiger A11y/Responsiveness (`aria-modal="true"`, `Esc`-Schließen, Focus-Return, `sr-only`/Text-Status statt nur `title`/Farbe, `<640px`-Umbruch, 5-Theme-WCAG-AA ohne `in oklch`/`color-mix`/`color: var(--accent)`).
- [ ] **E3-AK4 (Roadmap & Doku-Synchronität):** Es prüft, dass `API.md` alle neuen Endpunkte dokumentiert und `ROADMAP.md` Item `## 126.` sauber **hinter `## 125.`** anfügt (ältere Abschnitte wie `## 93.`, `## 108.`, `## 110.`, `## 123.` bleiben unberührt!) — inklusive dokumentierter späterer Ausbaustufen (KI-Vorschläge im Auswahl-Modal, Kategorie-/Sammlungs-Regelautomatik, Entfernen mit Ownership-Register, Read-only Sichtbarkeits-Check) sowie dem offenen Folgepunkt aus der Beratung (`scout.md`: bestehender `/nas/fsk-batch/*`-Endpunkt schreibt nur lokale NFOs ohne Emby-API).

---

## Etappen

Alle drei Etappen sind so geschnitten, dass jede Etappe unter dem Diff-Budget (`<= 80 KB`), eigenständig testbar und aufeinander aufbauend prüfbar bleibt. In allen Etappen bleibt die bestehende Modul-Fassaden-Konvention erhalten (`app.js` = exakt 12 Imports, `film_wizard.js` = exakt 3 Imports, `nfo_editor.js <= 1073` Zeilen).

### E1 — Kinder-/Freigabe-Profile, Emby-Import, additives NFO-`<tag>` & Emby-TagService (`roadmap#126`)
- **Ziel:** Konfigurierbare Kinder-/Freigabe-Profile und Schnell-Tags in Settings (`#settings-tab-sync`, kein 5. Tab) + UI inkl. rein lesender 1-Klick-Übernahme aus Emby (mit Rate-Limit & Blacklist-Schutz), sicheres additives `<tag>`-Patching in `nfo_mutation.py` sowie gezieltes `Tags/Add` + Read-back + öffentliche Lese-Helfer in `emby_connector.py` bereitstellen.
- **Akzeptanzkriterien:** `E1-AK1`, `E1-AK2`, `E1-AK3`, `E1-AK4`, `E1-AK5`
- **Erlaubte Dateien:**
  - `gui/core/persistence.py`
  - `gui/core/nfo_mutation.py`
  - `gui/core/emby_connector.py`
  - `gui/api/system_api.py`
  - `gui/static/index.html`
  - `gui/static/app.js`
  - `gui/static/js/tags_settings_ui.js` (neu)
  - `gui/static/js/nfo_ui.js` (Re-Export für tags_settings_ui.js + Cache-Busting v161 → v162)
  - `gui/static/js/film_wizard.js` (nur Cache-Busting v161 → v162)
  - `gui/static/js/series_wizard.js` (nur Cache-Busting v161 → v162)
  - `gui/static/js/nfo_editor.js` (nur Cache-Busting v161 → v162)
  - `gui/static/style.css`
  - `API.md`
  - `tests/test_roadmap_126_e1_tag_profiles_and_nfo.py` (neu)
  - `tests/frontend/roadmap_126_e1_tag_settings.test.js` (neu)
  - `tests/frontend/series_wizard_artwork_e3.test.js` (nur v161 → v162 Pin-Nachzug)
  - `tests/frontend/roadmap_125_h265_estimate_ux.test.js` (nur v161 → v162 Pin-Nachzug)
  - `tests/frontend/roadmap_117_118_e3_collections_split.test.js` (nur v161 → v162 Pin-Nachzug)
- **Diff-Schätzung:** ~45–60 KB (2 neue Testdateien, 1 neues UI-Modul, gezielte Erweiterungen + 3 minimale 1-Zeilen-Pins).
- **Abbruchkriterium:** Stopp, falls `nfo_mutation.py` bestehende NFO-Tests oder Byte-Stabilität von `<set>`/`<genre>` bricht, Emby-Profil-Abruf schreibende Aufrufe nutzt, Blacklist-Tags als Whitelist importiert werden, `app.js` > 12 Imports erhält oder `npm run test:frontend` fehlschlägt.

### E2 — Gestraffter Wizard-Schritt 2, Tag-Auswahl-Modal & Transfer-Pipeline (`roadmap#126`)
- **Ziel:** Schritt 2 in Film- und Serien-Wizard samt `index.html`-Parität straffen (Plot kompakter, opt-in `compact`-Sammlungs-Zeile, neue Tags-Zeile + kleines Auswahl-Modal `tags_modal_ui.js` mit FSK-Vorschlägen und Vormerken-Erlaubnis), 1-Zeilen-Kontrollanzeige in Schritt 4/5 ergänzen und Tags über `project_api.py`/`search_api.py`/`app.js`/`queue_api.py`/`processor.py` sauber lesen und in NFO + (bei Bestandsserien) Emby durchreichen (alles auf `?v=162` konsistent).
- **Akzeptanzkriterien:** `E2-AK1`, `E2-AK2`, `E2-AK3`, `E2-AK4`
- **Erlaubte Dateien:**
  - `gui/static/js/tags_modal_ui.js` (neu, v162)
  - `gui/static/js/nfo_editor.js` (1-Zeilen-Re-Export für tags_modal_ui.js + kompakter Plot-Default; strikt <= 1073 Zeilen halten!)
  - `gui/static/js/collections_ui.js` (minimaler opt-in compact-Modus für Schritt 2, NFO-Agent unberührt)
  - `gui/static/js/film_wizard.js` (exakt 3 Imports erhalten!)
  - `gui/static/js/series_wizard.js`
  - `gui/static/app.js` (Durchreichen von metadata_tags in scanProject/resolveWizardProjectContext/openFilmWizard/Serien-Kontext; exakt 12 Imports erhalten!)
  - `gui/static/index.html` (DOM-Parität für Schritt-2-Tags-Host & Schritt-4-Tag-Zusammenfassung)
  - `gui/static/style.css`
  - `gui/api/project_api.py`
  - `gui/api/search_api.py`
  - `gui/api/queue_api.py`
  - `gui/workers/processor.py`
  - `API.md`
  - `tests/test_*.py`
  - `tests/**/test_*.py`
  - `tests/**/*.test.js`
- **Diff-Schätzung:** ~60–75 KB (knapp unter 80-KB-Richtwert: Eingriffe in `collections_ui.js`, `app.js`, `index.html`, `project_api.py`, `search_api.py` streng minimal halten und Tests kompakt auf `tests/test_roadmap_126_e2_wizard_tags.py` & `tests/frontend/roadmap_126_e2_wizard_tags.test.js` + minimal nötige Paritäts-Anpassungen begrenzen; `conftest.py` & `tests/fixtures/**` geschützt).
- **Abbruchkriterium:** Stopp, falls `nfo_editor.js` > 1073 Zeilen wächst, `film_wizard.js` > 3 Imports oder `app.js` > 12 Imports erhält, Tags im Modal Kinderprofile blind anhaken, Vormerken über FSK blockiert wird oder das Diff-Budget ohne Begründung > 80 KB steigt.

### E3 — Bestands-Bulk-Werkzeug unter *Bibliothek → Werkzeuge* & Roadmap-Doku (`roadmap#126`)
- **Ziel:** Sicheres, idempotentes add-only Trockenlauf-Bulk-Werkzeug für Sammlungs-Mitglieder und NAS-Ordner/Kategorien über Emby `Tags/Add` + Read-back + Serien-`tvshow.nfo`-Spiegelung liefern (`?v=162` konsistent) und `ROADMAP.md` (`## 126.` hinter `## 125.`) aktualisieren.
- **Akzeptanzkriterien:** `E3-AK1`, `E3-AK2`, `E3-AK3`, `E3-AK4`
- **Erlaubte Dateien:**
  - `gui/core/tags_batch.py` (neu)
  - `gui/api/nas_api.py`
  - `gui/static/js/tags_batch_ui.js` (neu, v162)
  - `gui/static/js/nfo_ui.js` (Re-Export für tags_batch_ui.js?v=162)
  - `gui/static/index.html`
  - `gui/static/app.js` (exakt 12 Imports erhalten!)
  - `gui/static/style.css`
  - `API.md`
  - `ROADMAP.md`
  - `tests/test_roadmap_126_e3_tags_batch.py` (neu)
  - `tests/frontend/roadmap_126_e3_tags_batch_ui.test.js` (neu)
- **Diff-Schätzung:** ~50–65 KB.
- **Abbruchkriterium:** Stopp, falls Bulk-Apply jemals Tags entfernt, `FullRefresh` auslöst, `movie.nfo` doppelt patcht, `season.nfo`/Folgen-NFOs anfasst, bei Teilfehlern still Erfolg meldet, Pfad-Confinement/`MAX_BATCH_ITEMS`/Rate-Limiting umgeht oder `app.js` > 12 Imports erhält.

---

## Architekturentscheidungen (ADR-Blöcke)

### ADR-1: Emby-API-first + Read-back für Bestands-Titel, NFO-first nur vor Erstindex
- **Entscheidung:** Bestehende NAS-Titel (Bulk & Bestandsserien `nas_nfo_pre == True`) werden primär über `POST /emby/Items/{Id}/Tags/Add` plus verpflichtendes Read-back (`GET /emby/Users/{adminId}/Items/{Id}` → `TagItems`) getaggt (niemals `FullRefresh`!); Neuimporte vor Emby-Erstindex erhalten `<tag>` direkt in `movie.nfo`/`tvshow.nfo`.
- **Alternativen:** (a) NFO-only mit Emby-Refresh; (b) vollständiges `POST /emby/Items/{Id}`-Payload-Überschreiben.
- **Begründung:** Live-Test auf Emby `4.9.5.0` (26.12.2026) bewies, dass NFO-only bei bestehenden Titeln von `Refresh(Default)` und `Library/Media/Updated` ignoriert und von `FullRefresh` sogar mit Emby-DB-Stand überschrieben wird. `Tags/Add` (HTTP `204`) erhält alle fremden Tags und löst bei Filmen/Dokus Embys eigenen `Nfo`-Saver aus (daher kein doppelter `movie.nfo`-Patch im Bulk).
- **Konsequenzen:** Serien haben auf Alex' Emby `MetadataSavers=[]` — deshalb spiegelt `tags_batch.py` nach bestätigtem API-Add die neuen Tags additiv mit frischem Per-File-Fingerprint + 1× Retry bei `NfoConflictError` in `tvshow.nfo` und meldet etwaige NFO-Schreibfehler explizit getrennt vom API-Erfolg.

### ADR-2: Striktes Add-only im MVP (kein automatisches Entfernen, keine Dauer-Automatik)
- **Entscheidung:** Sowohl NFO-Mutation als auch Bulk-Apply arbeiten im MVP strikt additiv (`tags_add`); es gibt weder automatisches Entfernen noch dauerhafte Kategorie-/Sammlungs-Regelautomatik.
- **Alternativen:** (a) Regel-Sync mit automatischem Entfernen nicht mehr passender Tags (Radarr-Muster); (b) sofortiges Ownership-Register pro Datei/Tag.
- **Begründung:** Stresstest-Befund (`advocatus` Welle 2): Ohne nachweisbares Ownership-Register pro Element droht die Radarr-Falle (manuelle Ausnahmen und fremde Emby-Tags gehen verloren). Add-only schützt Bestandsdaten mit minimaler Komplexität.
- **Konsequenzen:** Entfernen einzelner Tags geschieht im MVP bewusst direkt in Emby; ein späteres Ownership-Register bleibt sauber als `ROADMAP`-Ausbaustufe offen.

### ADR-3: Serien ausschließlich auf `tvshow`-Ebene (keine `season.nfo` / Episoden-NFOs)
- **Entscheidung:** Serien-Tags werden ausschließlich am Serien-Item in Emby und in `tvshow.nfo` gesetzt; `season.nfo` und `<episodedetails>` werden nicht angelegt oder geändert.
- **Alternativen:** Durchgängiges Tagging auf Serie + Staffel + jeder einzelnen Folge.
- **Begründung:** Alex' Live-Test bestätigte, dass ein Tag auf Serienebene in Emby `4.9.5.0` die gesamte Serie samt Staffeln/Folgen sichtbar macht, während einzelne FSK-16-Folgen durch den UND-Modus (`AllowTagOrRating=false`) automatisch gefiltert bleiben. Vermeidet 120+ Dateizugriffe/API-Calls pro Serie und `season.nfo`-Caching-Kantenfälle.
- **Konsequenzen:** Vorschau-UI weist bei Serien transparent darauf hin, dass das Tag auf Serienebene sitzt und die FSK-Prüfung pro Episode weiter gilt.

### ADR-4: Kinder-/Freigabe-Profile mit optionalem Read-only-Emby-Import & „Vormerken“-Modell
- **Entscheidung:** Profile (`{id, name, tag, max_fsk}`) werden in `settings.json` gespeichert und können per `GET /emby/Users` + `/emby/Localization/ParentalRatings` rein lesend aus Emby übernommen werden (mit Blacklist-Schutz: `IsTagBlockingModeInclusive=False` wird niemals als Whitelist importiert). Im Tag-Modal werden passende Profile vorgeschlagen (nie blind angehakt); jedes Profil darf jederzeit auch oberhalb seiner FSK-Grenze gewählt („vorgemerkt“) werden.
- **Alternativen:** (a) Hartes Sperren von Profilen über FSK; (b) blindes Auto-Anhaken bei FSK-Treffer; (c) reines generisches Freitext-Tagging ohne Profile.
- **Begründung:** Unterstützt zwei Kinder mit verschiedenen FSK-Stufen (z. B. FSK 6 & FSK 12) samt Alex' explizitem Vormerken-Anwendungsfall (Film heute markieren → bei späterer FSK-Anhebung in Emby sofort sichtbar) ohne versehentliches Freigeben ungeeigneter FSK-12-Titel.
- **Konsequenzen:** Rein lesender Emby-User-Abruf (keine Passwörter, kein Schreiben auf Benutzerkonten); FSK-Hinweise leben ausschließlich im Tag-Modal statt neben dem FSK-Feld.

### ADR-5: Gestraffter Wizard-Schritt 2 + kleines Auswahl-Modal (`tags_modal_ui.js`) unter Wahrung bestehender Modul-Fassaden
- **Entscheidung:** Tags bleiben fachlich bei den Metadaten in Schritt 2 (`film_wizard.js`, `series_wizard.js`, `index.html`), gestrafft durch kompakteren Plot, opt-in `compact`-Sammlungs-Zeile und kompakte Tags-Zeile mit kleinem Auswahl-Modal (`tags_modal_ui.js`), plus lesender 1-Zeilen-Zusammenfassung in Schritt 4/5. Alle neuen JS-Module werden über die bestehenden Fassaden (`nfo_ui.js` für Settings/Bulk, 1-Zeilen-Re-Export in `nfo_editor.js` für Tag-Modal) angebunden, sodass bestehende Import-Zähler (`app.js=12`, `film_wizard.js=3`) und das Zeilen-Limit (`nfo_editor.js <= 1073`) intakt bleiben.
- **Alternativen:** (a) Interaktive Chips in Schritt 4/5 neben Zielkategorie; (b) direkte Top-Level-Imports in `app.js`/`film_wizard.js` (würde 28–29 Legacy-Tests brechen).
- **Begründung:** Entscheid von Alex nach Sichtung des Kreativteam-Befunds + verifizierte Frontend-Test-Invarianten aus dem unabhängigen Plan-Review.
- **Konsequenzen:** Minimale DOM-Straffung in Schritt 2 (1 Klick mehr fürs Öffnen des Modals); volle Rückwärtskompatibilität mit der bestehenden 438-Test-Frontend-Suite.

---

## 4. Bewusst verworfen & geprüfte Beratungshinweise (Scope-Eingrenzung)

- **Verworfen für MVP:**
  - Automatische Dauer-Regeln nach Kategorie/Ordner/Sammlung (inkl. automatischem Entfernen) — erst nach Ownership-Register & Praxistest (Stresstest-Befund `synthese.md`).
  - Staffel- und Episoden-Tagging (`season.nfo`, `<episodedetails>`) sowie reines `BoxSet`-Tagging.
  - Schreiben/Verwalten von Emby-Benutzerkonten aus dem Medienwerkzeug heraus (bleibt strikt read-only).
  - KI-gestützte Tag- & Sammlungs-Vorschläge im Auswahl-Modal (bewusst als spätere `ROADMAP`-Stufe vorbereitet, nicht im MVP).
  - Vollständiger Read-only-Sichtbarkeits-Simulator (*„Was sieht Kind X live in Emby?“* inkl. Episoden-FSK) — spätere `ROADMAP`-Stufe.
  - Nachrüstung des bestehenden `/nas/fsk-batch/*`-Endpunkts auf Emby-API (`scout.md`-Befund) — als eigener offener `ROADMAP.md`-Folgepunkt dokumentiert, nicht in `#126` vermischt.
- **Geprüfte Hinweise aus `synthese.md` & Plan-Review am echten Code & Live-Emby (`4.9.5.0`):**
  1. `emby_client.py` (Z. 342–428): IP-Pinning, `4s/12s`-Timeouts, HTTP `204` (`None`), sanitisierte Fehler, keine blinden Retries → direkt nutzbar für `Tags/Add` + Read-back.
  2. `emby_pending.py` (Z. 1–55): Reiner `delete_collection`-Tombstone-Store, keine allgemeine Tag-Retry-Queue → Bulk meldet Teilfehler ehrlich statt eine nicht vorhandene Retry-Queue zu versprechen.
  3. `processor.py` (Z. 392–690) + `project_api.py` + `search_api.py` (Z. 1026–1130) + `app.js` (Z. 3436, 12918–12973): Vollständiger Datenfluss für `metadata_tags` bei Inbox-Filmen und Bestandsserien verifiziert.
  4. `nas_api.py` (Z. 1242–1289): Bestehendes `/nas/fsk-batch/preview` akzeptiert nur `single/season/series`, blockiert Kategorie-Roots (`400`) und schreibt nur lokale NFOs → UI-Muster wiederverwendet, Backend neu in `gui/core/tags_batch.py` mit eigenen Pfad-Confinement- und `MAX_BATCH_ITEMS`-Guards.
  5. Frontend-Test-Invarianten verifiziert: 4 Einstellungs-Tabs (`roadmap_121_e2_settings_ux.test.js`), `app.js=12` / `film_wizard.js=3` Imports, `nfo_editor.js <= 1073` Zeilen (aktuell 1069), `?v=161`-Pins in 3 Legacy-Tests, CSS-Verbote (`in oklch`, `color-mix`, `color: var(--accent)`), DOM-Parität `index.html` ↔ `buildWizardDom()`.
  6. `collections.py` / `collection_matcher.py`: `match_tags` / `add_match_tag` sind reine TMDb-Schlagwort-Matcher und werden nicht mit Emby-Freigabe-Tags vermischt.
  7. Live-Test auf `nas-ts` (26.12.2026): `POST /emby/Items/{Id}/Tags/Add` (HTTP `204`), `MetadataSavers` (`Filme`/`Dokus` = `['Nfo']`, `Serien`/`Kollektionen` = `[]`), `GET /emby/Users` Policy-Felder verifiziert; Test-Film `16743` bytegenau wiederhergestellt (`sha_match=True`).
  8. `docs/ABLAUFPLAN.md` und `docs/designsprache.md` existieren im Projekt nicht (`ls` verifiziert).

## 5. Quellen, Referenzen & Lizenzen

- **Referenzen / Inspirationsquellen (nur Pattern-Inspiration, keine Kopiervorlagen):**
  - Eigene Kreativteam-Beratung inkl. Stresstest: `docs/sessions/2026-12-26-kinder-tags-regeln-beratung/synthese.md` (sowie Rohoutputs `produktberater.md`, `scout.md`, `grafiker.md`, `advocatus.md`, `marktrecherche.md` und 4 synthetische PII-freie App-Screenshots unter `screenshots/`).
  - Produkt-Muster aus dem Dossier (`marktrecherche.md`): Paperless-ngx (Trennung Intake vs. bestätigter Bestands-Lauf), Radarr/Sonarr (Gegenbeispiel für gefährliches Auto-Entfernen / Manual Override Lockout), tinyMediaManager (klare Trennung Add vs. Replace/Remove), Plex Smart Collections/Kometa (Gruppendenken auf Sammlungen), eigenes FSK-Bulk-Dialogmuster (`#modal-fsk-batch-preview`).
- **Third-Party-Code / Bibliotheken (inkl. Lizenz):** `0` neue Abhängigkeiten (ausschließlich Python-Standardbibliothek, bestehender Flask/Vanilla-JS-Stack und bestehende interne Module).
- **Assets / Icons / Fonts / Screenshots / Designs:** Keine externen Assets/Fonts/Icons; bestehende Inline-Lucide-SVG-Konvention & CSS-Variablen über alle 5 Themes. Die 4 PNGs unter `docs/sessions/2026-12-26-kinder-tags-regeln-beratung/screenshots/` sind eigene synthetische, PII-freie Aufnahmen der App.
- **Lizenzstatus / offene Freigaben:** Keine offenen Drittanbieter-Lizenzen; keine `sicherheits-frage` wegen neuer Abhängigkeiten.
