# Rohoutput produktberater — Startseite #101 (Briefing-Runde)

> Session `2026-11-30-startseite-101`, Modus `briefing`, 2026-11-30. Ungekürzter Rohoutput der Briefing-Ausarbeitung (getrennt von der Beratungsrunde in `produktberater.md`). Grundlage: verifiziertes Faktenpaket + FP1-Entscheidungen von Alex; kein Repo-Crawling, keine Web-Recherche.

---

# Produktberater-Scope-Prüfung · ROADMAP #101 Startseite

## 1 Nutzenthese

Alex' tägliche Jobs auf der Startseite sind hierarchisch klar:
- **P0 „Projekte verarbeiten"** → Kachel 1 `Deine Projekte` (Outbox/Queue, neutrale Farbe bis Schwelle, kein Alarm bei `metrics_loading`).
- **P1 „Bibliothekszustand auf einen Blick"** → Kachel 2 `Medienbibliothek` (Bestand, Frische, Befunde aus gecachtem health-status).
- **P2 „Speicher im Blick"** → NAS-Zeile in Kachel 2 (Schwellenfarben, Verbindungsstatus).

Die These hält: Drei Kacheln (inkl. ruhigem Seitenkopf) decken die drei Jobs ab. Alles darüber hinaus (Cloud-Backup, StreamFab-Badge, Quarantäne, Diagnose) sind **Nebenjobs**, die auf der Startseite nichts zu suchen haben — sie gehören in Settings/Diagnose-Tabs.

## 2 FP1-Prüfung: Deckung und Fallstricke

**Badge-Logik** (health-status → Kachel-2-Kopf): Das API liefert `status ∈ {idle, running, done, error, cancelled}` + `summary{critical, warning, info}` + `finished_at`. Daraus ergeben sich **fünf ehrliche Zustände**:

| Zustand | Badge | Quelle |
|---|---|---|
| nie gescannt | grau „noch kein Scan" | `finished_at` fehlt ODER `status=idle` ohne `finished_at` |
| läuft | blau-Puls „Scan läuft" | `status=running` |
| erledigt, sauber | grün „aktuell" | `status=done` + `critical=0, warning=0` |
| erledigt, Befunde | gelb/rot Zähler | `status=done` + `critical>0` oder `warning>0` |
| Fehler/Abbruch | grau „letzter Scan fehlgeschlagen" | `status=error\|cancelled` |

**Fallstricke, die das Briefing explizit machen muss:**
- **„Nie gescannt" darf nicht als „0 Filme/0 Serien" gerendert werden** — das wäre eine erfundene Null. Stattdessen: Text „noch kein Scan durchgeführt" + sekundärer Button `#btn-home-open-library` führt in die Bibliothek (wo der Scan angestoßen werden kann).
- **Frische-Angabe** (`finished_at`): relativ formatieren („vor 3 Stunden"), aber **Schwellwert für „veraltet" fehlt im Faktenpaket**. Empfehlung: >7 Tage = gelber Hinweis „Scan veraltet", >30 Tage = roter Hinweis. **Alex-Entscheidung nötig**, sonst baut der Worker willkürlich.
- **`ignored_count`**: im Faktenpaket erwähnt, aber nicht im Badge-Design. Weglassen oder als „+N ignoriert" im Tooltip? → **Rauslassen im MVP**, sonst Scope Creep.
- **`media_structure` (Movies/Series/Seasons/Episodes)**: liefert Stückzahlen, aber **keine Speichergröße**. Die Speichergröße kommt aus `/api/stats` `data.nas`. Das Briefing muss klar trennen: health-status = Bestand + Befunde, `/api/stats` = Speicher.

**Outbox-Neutralität**: `threshOutbox` Default 50 GB, aktuell rot bei `outbox_bytes > 0`. Neu: neutral bis Schwelle, rot erst bei Überschreitung. `metrics_loading` → **kein rotes Banner mehr**, sondern neutraler Ladezustand. Das ist ehrlicher — ein Ladezustand ist kein Alarm.

## 3 Etappenschnitt-Urteil

**E1 (Hygiene/Reparatur/XSS/Polling, `?v=132`) — sinnvoll zuerst.**
Begründung: E1 schafft die **vertrauenswürdige Datenbasis**, auf der E2 aufbaut. Wenn E2 eine Kachel baut, die health-status-Daten anzeigt, muss vorher sichergestellt sein, dass die Polling-Logik nicht mehr doppelt feuert und XSS-Lücken geschlossen sind.

**Zwingend in E1:**
- 4 `innerHTML`-Stellen in `loadDashboard()` → `textContent`/DOM-API (XSS).
- Polling-Entwirrung: 6s-`setInterval(loadStatus)` → `/api/stats`-Dopplet entfernen; `loadDashboard` nur initial/goHome/Queue-Abschluss; `loadHomeLibrarySummary` initial/goHome.
- Tote Elemente entfernen: `#dashboard-queue-compact`, `#hero-nas-progress`, `#hero-nas-usage-text`, `#hero-storage-label`, `#hero-saved-space`, `#hero-converted-files-text`, `#hero-streamfab-badge`, `#backup-target-*`.
- Header-Markatur reparieren (fehlendes Opening-`<div class="status-indicators">`, Closing `</div>` Z.308).
- Docker-NAS-Ampel im Header (`.runtime-docker` versteckt aktuell `#nas-status-container` UND `#btn-connect-nas` — das ist ein Bug, nicht Feature).
- Theme-/Hover-Ent-KI-fizierung (`.card::before` 800px-Spotlight, `.card:hover translateY(-2px)`, `.btn-primary:hover` Pink-Violett, `--accent-gradient` Weiß-auf-Weiß).
- Ordner-Warnlogik: `metrics_loading` → kein rotes Banner, `outbox_bytes` > 0 → neutral bis Schwelle.

**Zwingend in E2:**
- Seitenkopf `<h2>Dein Medienwerkzeug</h2>` + 1-Zeilen-Unterzeile (kein Hero).
- Kachel 1 `Deine Projekte` (umbenannt aus `#card-smart-inbox`, Verträge erhalten).
- Kachel 2 `Medienbibliothek` (Variante K2, komplett neu).
- 24–28 px Abstand zwischen Kacheln.
- Doku (README/API-Update falls nötig).

**Muss RAUS bleiben:**
- Scan-Trigger auf der Startseite (explizit ausgeschlossen).
- Quarantäne-Zeile (bleibt #45).
- NAS-Diagnose-Ausbau (#17).
- Cloud-Box-Rettung (`#backup-target-*` wird entfernt, Info gehört in Settings).
- StreamFab-Badge-Rettung (wird entfernt, Info gehört in Diagnose-Tab).

## 4 Akzeptanzkriterien-Vorschläge

1. **Es prüft, dass nach dem Laden der Startseite kein wiederkehrender 6s-Poll auf `/api/stats` mehr stattfindet** (nur initial, bei `goHome()` und bei Queue-Abschluss).
2. **Es prüft, dass alle ehemaligen `innerHTML`-Stellen in `loadDashboard()` durch `textContent`/DOM-API ersetzt sind** und bei `data.nas.error`, `item.codec`, `item.quality`, `error.message` keine HTML-Injektion mehr möglich ist (XSS-Test mit `<script>alert(1)</script>` in Mock-Antwort).
3. **Es prüft, dass die neue Kachel `#card-media-library` bei `status=idle` ohne `finished_at` den Zustand „noch kein Scan durchgeführt" anzeigt** und keine erfundenen Null-Werte für Filme/Serien rendert.
4. **Es prüft, dass die NAS-Speicherzeile bei ≥90 % die Schwelle-Farbe Rot, bei ≥75 % Gelb, bei <75 % Grün zeigt** und bei nicht verbundener NAS die konditionale Verbindungsinfo `#hero-nas-connection-info` erscheint.
5. **Es prüft, dass `#dashboard-queue-compact` aus `#card-smart-inbox` entfernt ist** und die verbleibenden IDs/Klassen in `inbox_comfort_e3.test.js` (Z.521–528) weiterhin passen.
6. **Es prüft, dass der Seitenkopf `<h2>Dein Medienwerkzeug</h2>` mit 1-Zeilen-Unterzeile erscheint** und kein Hero-Bereich (keine der alten `#hero-*`-Elemente außer `#hero-nas-connection-info`) mehr im DOM existiert.

**Priorität:** 1, 2, 5 sind **P0 Hygiene** (müssen in E1 grün sein). 3, 4, 6 sind **P1 Feature** (müssen in E2 grün sein).

## 5 Scope-Grenzen und Warnungen

**Scope-Creep-Gefahren unter „Go für den Rest":**

1. **Scan-Button in Kachel 2**: Naheliegend, aber explizit ausgeschlossen. Briefing muss sagen: „Kachel 2 zeigt nur gecachten health-status, kein `POST /api/nas/scan` oder ähnlicher Trigger."
2. **Quarantäne-Zeile**: Wurde in #45 diskutiert, aber für #101 ausgeschlossen. Briefing: „Keine Quarantäne-UI in Kachel 2, das bleibt #45 vorbehalten."
3. **NAS-Diagnose-Ausbau**: health-status liefert `issues[]` mit Details. Versuchung, diese in Kachel 2 anzuzeigen. Briefing: „Kachel 2 zeigt nur Summary-Zähler (critical/warning/info), keine Issue-Liste. Details gehören in die Bibliothek-Ansicht (#17)."
4. **Cloud-Box-Rettung** (`#backup-target-*`): Wurde entfernt, weil unverdrahtet. Produktpolitisch ok: Backup-Ziele gehören in Settings, nicht auf die Startseite. Briefing: „`#backup-target-*` wird ersatzlos entfernt, Info über Backup-Ziele ist in Settings verfügbar (oder wird in separater Story #XY nachgereicht)."
5. **StreamFab-Badge**: Wird entfernt, weil `renderDependencyStatus()` verwaist ist. Produktpolitisch ok: StreamFab ist ein macOS/Windows-Tool, im Docker-Container nicht relevant. Die Info über StreamFab-Status gehört in einen Diagnose-Tab (separate Story). Briefing: „`#hero-streamfab-badge` und `renderDependencyStatus()` werden entfernt, StreamFab-Status ist nicht mehr auf der Startseite sichtbar (gehört in Diagnose-Tab, separate Story)."
6. **Frische-Schwellwerte**: >7 Tage / >30 Tage sind **meine Empfehlung**, nicht Alex-Entscheidung. Briefing muss **Alex-Freigabe** für diese Schwellwerte einholen, sonst baut der Worker willkürlich.

**Wegnahme-Transparenz:**
- `#backup-target-*`: Info über Backup-Ziele → Settings (oder separate Story).
- `#hero-streamfab-badge`: Info über StreamFab-Status → Diagnose-Tab (separate Story).
- Beide sind auf der Startseite **Ballast**, weil sie nie funktionierten oder im Docker-Kontext irrelevant sind.

## 6 Zeit- und Engpass-Einschätzung

**Engpass ist Alex (Review/Entscheidungen), nicht KI-Code-Generierung.**

| Etappe | KI-Umsetzung | Alex-Review | Alex-Entscheidungen |
|---|---|---|---|
| **E1** Hygiene/Reparatur/XSS/Polling | 1–2h (4 XSS-Stellen, Polling-Logik, tote Elemente, Header-Reparatur, Theme-Ent-KI-fizierung) | 30–45min (XSS-Tests prüfen, Polling-Logik nachvollziehen, Docker-NAS-Ampel verifizieren) | keine offen (alles in FP1 beschlossen) |
| **E2** Seitenkopf + Kachel 2 K2 + Doku | 3–4h (neue Kachel mit Badge-Logik, 5 Zustände, Frische-Angabe, NAS-Zeile mit Schwellenfarben, `<details>` mit Chart + Tabelle) | 45–60min (UI-Abnahme, Badge-Logik durchklicken, Schwellenfarben visuell prüfen) | **Frische-Schwellwerte** (>7/30 Tage?), `ignored_count` anzeigen oder nicht? |
| **Gesamt** | 4–6h | 1,5–2h | 1–2 Entscheidungen |

**Empfehlung für den Ablauf:**
1. **Briefing finalisieren** (diese Scope-Prüfung einarbeiten, Frische-Schwellwerte von Alex freigeben lassen).
2. **E1 starten** (Gate-A2-Lauf mit `--worker-model light`, da eng abgegrenzt).
3. **E1 reviewen** (Alex, 30–45min, Fokus auf XSS-Tests und Polling-Logik).
4. **E2 starten** (Gate-A2-Lauf mit `--worker-model standard`, da neue Kachel mit Badge-Logik).
5. **E2 reviewen** (Alex, 45–60min, Fokus auf UI-Abnahme und Badge-Zustände).

**Risiken:**
- Frische-Schwellwerte werden während E2-Review diskutiert → Blockade. **Vorab klären.**
- `ignored_count` wird während E2-Review diskutiert → Blockade. **Vorab klären (Empfehlung: rauslassen).**
- Worker baut Scan-Button oder Quarantäne-Zeile „auf Vorrat" → Scope Creep. **Briefing muss explizit verbieten.**

---

**Rohoutput Ende.** Bereit für Integration ins Kreativteam-Briefing.
