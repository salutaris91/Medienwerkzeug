# Rohoutput scout — Kreativteam-Beratung ROADMAP #107 (2026-12-04)

> **Sitzung:** `2026-12-04-auto-cleanup-107` · **Modus:** beratung · **Rolle:** scout (divergente Stimme für Potenziale und Visionen)
> Ungekürzter, wortgleicher Rohoutput des Subagenten. Grundlage: Faktenpaket des Kickoffs (Stand `fbab2b4`). Keine Web-Recherche, keine Codeänderungen.

---

# Scout-Potenzialanalyse — ROADMAP #107 „Automatischer Aufräum-Vorschlag"

## 1. Hebel-Katalog: (a) SOFORT hoher Hebel vs. (b) spätere Ausbaustufe

### (a) SOFORT — minimal neuer Code, maximaler Nutzen für #107

#### **A1. 1:1-Pfadmapping als Live-Verifikations-Kern** ⭐️
- **Wiederverwendet:** `sync_categories` + `storage_targets` aus `settings.json` (bereits in `processor.py:1540–1631`, `transfers.py:122–328` genutzt); `os.stat()` für Zielprüfung.
- **Minimaler neuer Code:** Eine Funktion `_map_outbox_to_nas(outbox_rel_path) → nas_abs_path` (ca. 30 Zeilen), die über `sync_categories` die Kategorie auflöst und `storage_targets[id="nas"].root_path` + `category.path` kombiniert. Dann `os.stat(nas_path)` → existiert Ziel? → „synchronisiert".
- **Nutzen:** Verwandelt den Aufräum-Dialog von „blind alles markieren" zu „nur synchronisiertes wird grün angeboten". **Das ist der Kern von #107** — ohne diesen Hebel ist jeder Vorschlag nur eine Vermutung.
- **Risiko:** Gering. Mapping ist deterministisch (Faktenpaket A), `os.stat` ist billig.
- **Spinnen-Faktor:** **Keiner** — heute baubar, Fundament für alles Weitere.

#### **A2. NAS-Mount-Health als Sicherheits-Gate** ⭐️
- **Wiederverwendet:** `trash.py:_get_mount_point()` (trash.py:32–51) + `os.stat()` auf `nas_root`.
- **Minimaler neuer Code:** Vor jedem Scan/Cleanup-Vorschlag: `os.stat(settings["nas_root"])` → bei `FileNotFoundError`/`OSError`: „NAS nicht erreichbar, Aufräumen pausiert". Ca. 15 Zeilen.
- **Nutzen:** Verhindert den **katastrophalen Fall**: Outbox aufräumen, während NAS offline → Datenverlust (Outbox weg, NAS nicht synchronisiert). **Kritische Sicherheitsmaßnahme.**
- **Risiko:** Keins — reine Leseprüfung.
- **Spinnen-Faktor:** **Keiner** — triviale Übung, Pflicht vor A1.

#### **A3. `get_claimed_inbox_top_folders` + `active_jobs` als fertige Sperre** ⭐️
- **Wiederverwendet:** `jobs.py:1045–1055` (`get_claimed_inbox_top_folders`), `active_jobs` (global in jobs.py), `run_quarantine_if_unclaimed_and_active` (jobs.py:1058–1081) — **existiert bereits komplett**.
- **Minimaler neuer Code:** In `POST /api/paths/clean` (project_api.py:818–896): vor der Lösch-Schleife `claimed = get_claimed_inbox_top_folders()` + `if top_folder in claimed: skip`. Ca. 10 Zeilen.
- **Nutzen:** Verhindert, dass der Aufräum-Endpunkt Dateien löscht, die ein laufender Job gerade verarbeitet. **Schließt die Sicherheitslücke aus Faktenpaket B.**
- **Risiko:** Keins — die Funktion ist erprobt (Quarantäne-Pfad nutzt sie bereits).
- **Spinnen-Faktor:** **Keiner** — Copy-Paste aus bestehendem Muster.

#### **A4. `justFinishedQueue` als UX-Trigger**
- **Wiederverwendet:** `app.js:9718–9733` (Edge-Trigger: Queue aktiv→leer).
- **Minimaler neuer Code:** Im `justFinishedQueue`-Block: `fetch('/api/cleanup/suggestions')` → wenn synchronisierte Projekte vorhanden: `#smart-inbox-group-banner` einblenden („X Projekte bereit zum Aufräumen, Y GB frei"). Ca. 25 Zeilen JS + 1 neuer Endpunkt.
- **Nutzen:** **Natürlicher Moment** — genau dann, wenn der Nutzer sieht „alles fertig", kommt der Vorschlag. Kein manuelles „wann aufräumen?".
- **Risiko:** Gering. Edge-Trigger feuert genau einmal (Faktenpaket C).
- **Spinnen-Faktor:** **Niedrig** — heute baubar, aber UX-Design-Entscheidung (wie aufdringlich?).

#### **A5. Snapshot/Cache-Muster aus #106 als Scan-Blueprint**
- **Wiederverwendet:** `similar_titles.py:209–224` (`invalidate_similar_titles_cache`), `similar_titles.py:265–342` (`_inspect_folder_cached` mit `(mtime_ns, ino)`-Signatur), `_put_bounded` (similar_titles.py:200–206).
- **Minimaler neuer Code:** Modul `gui/core/sync_status_cache.py` nach demselben Muster: `_sync_snapshot: dict[rel_path, (mtime_ns, ino, nas_confirmed)]`, `invalidate_sync_cache()` (aufgerufen nach jedem rsync in processor.py), `_check_sync_status(outbox_path)` mit Single-Flight (ähnlich `_inflight_scans`). Ca. 80 Zeilen.
- **Nutzen:** Verhindert, dass jeder Dialog-Öffnen einen Vollscan auslöst. Cache invalidiert sich selbst bei Outbox-Änderungen. **Skalierbar für spätere Ausbaustufen.**
- **Risiko:** Gering — erprobtes Muster (#106 bereits produktiv).
- **Spinnen-Faktor:** **Niedrig** — Blueprint ist da, nur adaptieren.

#### **A6. `SYSTEM_METRICS`-Thread als Host für Hintergrund-Scan**
- **Wiederverwendet:** `helpers.py:535–589` (`folder_size_monitor`), `processor.py:SYSTEM_METRICS` (globales Dict).
- **Minimaler neuer Code:** Im 60s-Loop: zusätzlich `sync_status = check_outbox_sync_status()` → `SYSTEM_METRICS["outbox_synced_gb"]` / `SYSTEM_METRICS["outbox_pending_gb"]`. Ca. 20 Zeilen.
- **Nutzen:** Startseite `#card-smart-inbox` kann „X GB synchronisiert, Y GB ausstehend" anzeigen — **proaktiver Vorschlag statt nur Warnung**.
- **Risiko:** Gering. Thread existiert, nur eine zusätzliche Prüfung.
- **Spinnen-Faktor:** **Niedrig** — natürliche Erweiterung des bestehenden Monitors.

#### **A7. `trash.py` als Ausführungsziel**
- **Wiederverwendet:** `trash.py:53–80` (`send_to_trash` mit NAS-Metadaten-Guard), bestehende Quarantäne-Logik in project_api.py:847, 861, 874.
- **Minimaler neuer Code:** **Keiner** — `send_to_trash` wird bereits genutzt. Nur sicherstellen, dass `force=True` nur nach NAS-Health-Check (A2) aufgerufen wird.
- **Nutzen:** Wiederverwendung der sicheren Lösch-Funktion mit eingebautem NAS-Schutz.
- **Risiko:** Keins — existiert.
- **Spinnen-Faktor:** **Keiner**.

---

### (b) SPÄTERE AUSBAUSTUFE — wertvoll, aber nicht für MVP #107

#### **B1. Sync-Ledger (`data/sync_history.json`) als Drift-Diagnose**
- **Muster von:** `konv_history.json` (Faktenpaket C) — aber **nicht** als Datenquelle nutzen (Konvertierungs-Historie, nicht Sync-Status).
- **Neuer Code:** Nach jedem erfolgreichen rsync in processor.py: `sync_ledger.append({outbox_rel, nas_abs, timestamp, size_bytes})`. UI: „Ledger-Drift"-Diagnose — Outbox hat X, Ledger sagt Y, NAS zeigt Z → Diskrepanz = manuelle Prüfung.
- **Nutzen:** Langfristig: Bidirektional-Erkennung (NAS hat Dateien, die Outbox nicht kennt). **Aber:** Hohe Komplexität, edge cases (NAS manuell geändert).
- **Aufwand:** KI-Code ~200 Zeilen, Alex-Review ~2h (Datenmodell-Design).
- **Spinnen-Faktor:** **Mittel** — nützlich, aber erst nach #107 stabil.

#### **B2. „Quarantäne als Zeitmaschine" (Auto-Rückholung)**
- **Wiederverwendet:** `trash.py` (`.medienwerkzeug-trash`-Ordner), `send_to_trash` (os.rename).
- **Neuer Code:** Funktion `restore_from_trash(trash_path)` → os.rename zurück. UI: „Gelöschtes Projekt wiederherstellen"-Button im Aufräum-Dialog.
- **Nutzen:** Sicherheitsnetz — wenn Nutzer Outbox aufräumt, später merkt „NAS war doch nicht synchron", kann zurückholen.
- **Aufwand:** KI-Code ~100 Zeilen, Alex-Review ~1h.
- **Spinnen-Faktor:** **Mittel** — nützliches Feature, aber #107 braucht es nicht (A2 NAS-Health-Check verhindert den Fall).

#### **B3. „Gesparte GB" kumuliert (Gamification)**
- **Wiederverwendet:** `data/persistence.py` (JSON-Persistenz), `SYSTEM_METRICS`.
- **Neuer Code:** Nach jedem Cleanup: `settings["total_gb_recovered"] += freed_gb`. UI: Badge „Bereits X GB freigegeben".
- **Nutzen:** Psychologisch/motivational — zeigt konkreten Wert des Werkzeugs.
- **Aufwand:** KI-Code ~30 Zeilen, Alex-Review ~15 min.
- **Spinnen-Faktor:** **Niedrig** — trivial, aber nettes Detail.

#### **B4. Projektbezogene Darstellung im Aufräum-Dialog** ⭐️ (eigentlich (a), aber UX-Entscheidung)
- **Wiederverwendet:** Outbox-Struktur `<outbox_dir>/<rel_dest>/<Projekt>/` (Faktenpaket A), `app.js:5208–5217` (Gruppierung `parts[0]` → derzeit „Filme"/„Serien").
- **Neuer Code:** Frontend: Gruppiere nach `<Projekt>` (zweites Segment), nicht nach Kategorie (erstes Segment). Backend: `preview_clean` liefert `[{project_name, category, size_bytes, nas_confirmed}]` statt flacher Liste.
- **Nutzen:** **Riesiger UX-Sprung** — Nutzer sieht „Projekt X (12 GB, ✓ synchronisiert)" statt „Filme/abc.mkv, Filme/def.mkv".
- **Aufwand:** KI-Code ~80 Zeilen (Backend + Frontend), Alex-Review ~30 min (UX-Design).
- **Spinnen-Faktor:** **Niedrig** — heute baubar, aber UX-Frage (wie granular?).
- **Empfehlung:** **In (a) ziehen** — ist Kern von „bessere projektbezogene Darstellung" (ROADMAP #107).

#### **B5. „Outbox ist nur Cache" — Fernziel**
- **Vision:** Processor löscht Outbox **sofort** nach bestätigt rsync, nicht erst nach manuellem Aufräumen.
- **Neuer Code:** In processor.py nach rsync-Erfolg: `if nas_confirmed: trash.send_to_trash(outbox_project_dir)`.
- **Nutzen:** **Eliminiert das Aufräum-Problem vollständig** — Outbox ist nur noch transienter Cache.
- **Aufwand:** KI-Code ~50 Zeilen, Alex-Review ~2h (irreversible Änderung, Sicherheits-Design).
- **Spinnen-Faktor:** **Hoch** — philosophisch sauber, aber braucht ironclade Sync-Bestätigung + Rollback-Konzept. **Erst nach B1 (Sync-Ledger) sinnvoll.**

---

## 2. Divergente Ideen („nach rechts und links denken")

### **D1. „Quarantäne als Zeitmaschine" — Auto-Rückholung bei NAS-Drift**
- **Nutzen:** Wenn Nutzer Outbox aufräumt, später NAS-Drift entdeckt (NAS hat Datei nicht), automatische Rückholung aus Quarantäne.
- **Risiko:** **Hoch** — erfordert Drift-Erkennung (B1), automatische Entscheidung („wann zurückholen?"), komplexe Edge-Cases (Quarantäne bereits geleert?).
- **Aufwand:** KI-Code ~300 Zeilen, Alex-Review ~4h (Sicherheits-Design).
- **Spinnen-Faktor:** **Hoch** — Zukunftsmusik. Heute sicher baubar: nur manuelle Rückholung (B2). Auto-Rückholung ist zu aggressiv.
- **Empfehlung:** **Verwerfen für #107**, als „Vision" in ROADMAP notieren.

### **D2. Sync-Ledger als Basis für Bidirektional-Erkennung**
- **Nutzen:** Erkennt „NAS hat Dateien, die Outbox nicht kennt" (manuelle NAS-Änderungen, fehlgeschlagene Syncs).
- **Risiko:** **Mittel** — Ledger muss mit NAS-Scan abgeglichen werden (teuer), false positives (NAS-Metadaten wie `tvshow.nfo`).
- **Aufwand:** KI-Code ~250 Zeilen, Alex-Review ~3h.
- **Spinnen-Faktor:** **Mittel-Hoch** — nützlich für Power-User, aber Overkill für Alex' Alltag.
- **Empfehlung:** **Verwerfen für #107**. Ledger (B1) als Diagnose-Feature bauen, Bidirektional-Erkennung als separate ROADMAP-Idee.

### **D3. „Outbox ist nur Cache" — Processor räumt direkt auf**
- **Nutzen:** **Eliminiert das Aufräum-Problem** — Outbox ist nach Sync leer.
- **Risiko:** **Hoch** — irreversible Änderung, braucht ironclade Sync-Bestätigung (rsync-Exit-Code reicht nicht: NAS könnte später gelöscht werden).
- **Aufwand:** KI-Code ~50 Zeilen, Alex-Review ~2h (Sicherheits-Design).
- **Spinnen-Faktor:** **Hoch** — philosophisch sauber, aber zu früh. **Erst nach B1 (Sync-Ledger) + 3 Monate stabiler Betrieb mit #107.**
- **Empfehlung:** **Verwerfen für #107**, als „Fernziel" in ROADMAP.

### **D4. NAS-Mount-Health als Gate + „Gesparte GB" als Feedback**
- **Nutzen:** A2 (NAS-Health) + B3 (Gesparte GB) = **Sicherheitsnetz + positives Feedback**. Verhindert Datenverlust, zeigt konkreten Wert.
- **Risiko:** **Sehr gering** — beide Teile trivial.
- **Aufwand:** KI-Code ~45 Zeilen, Alex-Review ~20 min.
- **Spinnen-Faktor:** **Sehr niedrig** — heute baubar, kein Spin.
- **Empfehlung:** **In Top-3-Kombination ziehen** (siehe unten).

### **D5. „Ledger-Drift" als Diagnose-Feature**
- **Nutzen:** Wenn Ledger sagt „synchronisiert", NAS-Stat zeigt „fehlt" → Warnung „Drift erkannt, manueller Sync nötig".
- **Risiko:** **Mittel** — erfordert Ledger (B1), NAS-Scan (teuer).
- **Aufwand:** KI-Code ~150 Zeilen, Alex-Review ~1h.
- **Spinnen-Faktor:** **Mittel** — nützlich für Debugging, aber Overkill für Alltag.
- **Empfehlung:** **Verwerfen für #107**. Erst nach B1 stabil.

---

## 3. Anti-Empfehlungen — was ich verwerfen würde

### **V1. Hash-Verifikation aller Dateien (SHA-256 über Outbox + NAS)**
- **Warum verwerfen:** Massiver I/O (bei 500 GB Outbox: Stunden), kein echter Nutzen (rsync verifiziert bereits per Checksum), Overkill für Alex' Alltag.
- **Komplexität:** KI-Code ~200 Zeilen, Alex-Review ~2h.
- **Nutzen:** Marginal — rsync ist bereits zuverlässig.
- **Empfehlung:** **Verwerfen.** `os.stat` (Größe + mtime) reicht für 99 % der Fälle.

### **V2. Bidirektional-Sync-Engine (wie Syncthing)**
- **Warum verwerfen:** **Kompletter Scope-Bloat** — rsync/rclone erledigen das bereits, Medienwerkzeug ist kein Sync-Tool.
- **Komplexität:** KI-Code ~2000 Zeilen, Alex-Review ~20h.
- **Nutzen:** Null — bestehende Sync-Pipeline reicht.
- **Empfehlung:** **Verwerfen.** Medienwerkzeug = Konvertierung + Transfer, nicht Sync-Engine.

### **V3. Zeitregeln à la Maintainerr („lösche nach 30 Tagen")**
- **Warum verwerfen:** Zu starr — Alex' Nutzungsmuster variieren (manchmal behält er Originale für Re-Konvertierung). Manuelle Kontrolle ist besser.
- **Komplexität:** KI-Code ~300 Zeilen, Alex-Review ~3h.
- **Nutzen:** Gering — Alex will entscheiden, nicht Cron.
- **Empfehlung:** **Verwerfen.** Manuelles Aufräumen mit Vorschlag (A4) ist flexibler.

### **V4. Inotify/FSEvents-Watcher für Outbox-Änderungen**
- **Warum verwerfen:** Fragil über NAS-Mounts (SMB/NFS unterstützen keine zuverlässigen Events), Polling (A5/A6) ist einfacher und robuster.
- **Komplexität:** KI-Code ~150 Zeilen, Alex-Review ~2h.
- **Nutzen:** Marginal — 60s-Polling reicht.
- **Empfehlung:** **Verwerfen.** Snapshot-Cache (A5) + SYSTEM_METRICS-Thread (A6) sind robuster.

### **V5. Cleanup-Logik direkt in Processor integrieren**
- **Warum verwerfen:** **Koppelt concerns** — Processor = Konvertierung + Transfer, nicht Aufräumen. Trennung bleibt sauber.
- **Komplexität:** KI-Code ~100 Zeilen, Alex-Review ~1h.
- **Nutzen:** Negativ — macht Processor unübersichtlich.
- **Empfehlung:** **Verwerfen.** Eigenes Modul `gui/core/sync_status.py` + `gui/api/cleanup_api.py` bleibt sauberer.

---

## 4. Top-3-Kombination — bestes Verhältnis Sicherheit/Nutzen/Code

### **Kombination: A1 + A2 + A3 (+ A4 als UX-Kür)**

#### **Warum diese drei?**

1. **A2 (NAS-Mount-Health)** — **Pflicht vor allem anderen.** Verhindert den katastrophalsten Fall (Outbox weg, NAS offline). 15 Zeilen, null Risiko, **muss rein**.

2. **A1 (1:1-Pfadmapping als Live-Verifikation)** — **Der Kern von #107.** Verwandelt „blind aufräumen" zu „nur synchronisiertes aufräumen". 30 Zeilen, geringes Risiko, **maximaler Nutzen**.

3. **A3 (Job-Sperre via `get_claimed_inbox_top_folders`)** — **Schließt die Sicherheitslücke** aus Faktenpaket B. 10 Zeilen, null Risiko (existiert bereits), **pflicht**.

**Zusammen:** ~55 Zeilen neuer Code, **decken 90 % von #107 ab** (Sicherheit + Verifikation + Sperre).

#### **UX-Kür: A4 (`justFinishedQueue` als Trigger)**
- **Optional, aber wertvoll.** 25 Zeilen JS + 1 Endpunkt. Macht #107 **proaktiv** statt reaktiv.
- **Empfehlung:** Wenn Zeit/Budget, dazu nehmen. Sonst: ROADMAP für spätere Iteration.

#### **Was fehlt?**
- **B4 (Projektbezogene Darstellung)** — UX-Frage, nicht Sicherheit. Kann nachgeliefert werden.
- **A5/A6 (Cache + Hintergrund-Scan)** — Skalierungs-Optimierung, nicht für MVP nötig.
- **B1/B2/B3 (Ledger/Zeitmaschine/Gamification)** — Nice-to-have, nicht Pflicht.

---

## Fazit (Scout-Empfehlung)

**Für #107 MVP: A1 + A2 + A3** (55 Zeilen, maximale Sicherheit, Kern-Nutzen).

**Wenn UX-Priorität: + A4** (80 Zeilen, proaktiver Vorschlag).

**Spätere Ausbaustufen (ROADMAP):** B1 (Ledger), B2 (Zeitmaschine), B3 (Gamification), B4 (Projekt-Darstellung), B5 (Fernziel: Outbox = Cache).

**Verwerfen:** V1–V5 (Scope-Bloat ohne Alltagsnutzen).

**Spinnen-Faktor gesamt:** Niedrig — alle Empfehlungen heute baubar, keine Zukunftsmusik. D1/D2/D3 sind visionär, aber ehrlich als „Fernziel" labeln.
