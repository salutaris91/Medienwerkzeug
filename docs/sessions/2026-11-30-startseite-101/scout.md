# Rohoutput scout — Startseite #101

> **Rolle:** scout (divergente Stimme, Potenziale & Visionen)
> **Session:** 2026-11-30-startseite-101
> **Modus:** beratung
> **Dateipfad-Archiv:** `docs/sessions/2026-11-30-startseite-101/scout.md`

---

## 1. Sofort-Hebel (für #101)

### 1.1 Ehrliche Bibliotheksleiste aus `/api/nas/health-status`

**Nutzen:** Die vier toten `–`-Kacheln (`#media-stat-movies`, `#media-stat-series`, `#media-stat-episodes`, `#media-stat-size`) werden zu **einer** kompakten, ehrlichen Zeile verschmolzen: „142 Filme · 38 Serien · 1.204 Episoden · 12,4 TB". Wenn noch nie gescannt wurde, steht dort kein Platzhalter-Mockup, sondern ein dezenter Ein-Zeiler: „Bibliothek noch nicht geprüft — <button>Ersten Scan starten</button>". Das ist handwerklich, nicht dekorativ.

**Datenquelle:** `GET /api/nas/health-status` liefert bereits `media_structure.movies[]`, `media_structure.series[].seasons[].episodes[]`, `finished_at` (Timestamp), `status` (idle/done/running). Die Summierung ist trivial im Frontend: `movies.length`, `series.length`, Summe aller Episoden. **Kein neuer Scan** — der Endpoint liefert den gecachten Zustand sofort.

**Aufwand:** ~30 Zeilen JS (ein Fetch + DOM-Update), ~20 Zeilen CSS (eine Key-Value-Zeile statt 4 Kacheln). Keine Backend-Änderung.

**Risiko:** Minimal. Wenn `status === "idle"` und kein Cache existiert, wird der Ein-Zeiler zur Einladung. Wenn `status === "running"`, zeigt man „Scan läuft… (X%)" aus dem vorhandenen `progress`-Feld. Kein Timeout-Risiko, da gecacht.

**Ent-KI-Faktor:** ⬆⬆⬆ hoch — ersetzt vier tote Platzhalter-Kacheln durch echte Daten mit Kontext.

**Klassifikation:** **(a) #101**

---

### 1.2 „Zuletzt gescannt"-Zeitstempel statt „Noch nicht erfasst"

**Nutzen:** Der Footer `#media-stats-footer` zeigt aktuell „Letzte Aktualisierung: Noch nicht erfasst". Das ist ein Lügendetektor für „nie benutzt". Besser: „Zuletzt geprüft: vor 3 Stunden (14.2.2027, 14:32 Uhr)" — oder „Noch keine Prüfung gestartet" als ehrliche Einladung. Der Timestamp `finished_at` kommt kostenlos aus `/api/nas/health-status`.

**Datenquelle:** `finished_at` aus `GET /api/nas/health-status` (Unix-Timestamp). Wenn `null`, dann „nie gescannt". Wenn `status === "running"`, dann „Scan läuft seit …".

**Aufwand:** ~10 Zeilen JS (Intl.RelativeTimeFormat oder einfaches „vor X Minuten"), ~5 Zeilen CSS.

**Risiko:** Null. Reine Frontend-Formatierung.

**Ent-KI-Faktor:** ⬆⬆ hoch — ein konkreter Zeitstempel wirkt handwerklich, ein Platzhalter wirkt generiert.

**Klassifikation:** **(a) #101**

---

### 1.3 Befund-Ampel (kompakt, ehrlich, ohne Scan)

**Nutzen:** Statt vier toter Kacheln: eine einzige Zeile mit Ampel-Logik. „Bibliothek: 3 Befunde" (orange) oder „Bibliothek: Alles in Ordnung" (grün) oder „Noch nicht geprüft" (neutral). Klick → springt in „Bibliothek pflegen". Das ist wie der Sonarr-Status-Strip: eine Zeile, klare Farbe, echte Information.

**Datenquelle:** `summary` aus `/api/nas/health-status`: `{critical: N, warning: N, info: N}` + `ignored_count`. Ampel-Logik: `critical > 0` → rot, `warning > 0` → orange, sonst grün. `ignored_count` optional als dezentes „(N ignoriert)" dahinter.

**Aufwand:** ~20 Zeilen JS, ~15 Zeilen CSS (eine Zeile mit Icon + Text + optional Badge).

**Risiko:** Minimal. Wenn `status === "idle"` und kein Cache → neutral „Noch nicht geprüft". Kein Scan-Trigger.

**Ent-KI-Faktor:** ⬆⬆⬆ hoch — echte Information statt dekorativer Kacheln.

**Klassifikation:** **(a) #101**

---

### 1.4 Quarantäne read-only (Trash-Stats als kompakte Zeile)

**Nutzen:** `GET /api/system/trash/stats` existiert, wird aber auf der Startseite nicht genutzt. Eine einzige dezente Zeile unter der Bibliotheksleiste: „Quarantäne: 12 Dateien (3,2 GB) — <button>Ansehen</button>". Das ist handwerklich: Der Nutzer sieht, dass es einen Papierkorb gibt, ohne dass wir einen großen Block aufblasen. Kein Löschen, kein Destruktives — nur read-only.

**Datenquelle:** `GET /api/system/trash/stats` — liefert `total_files`, `total_size_bytes`, `oldest_file_age_days` (lt. `gui/core/trash.py`).

**Aufwand:** ~15 Zeilen JS (Fetch + Formatierung), ~10 Zeilen CSS. Button → Navigation zu „Werkzeuge" oder Quarantäne-View.

**Risiko:** Minimal. Read-only, keine destruktive Aktion. Wenn API fehlschlägt → Zeile ausblenden, nicht als Fehler darstellen.

**Ent-KI-Faktor:** ⬆⬆ hoch — nutzt vorhandene API, die ohnehin existiert. Wirkt wie ein durchdachtes Detail, nicht wie ein SaaS-Widget.

**Klassifikation:** **(a) #101**

---

### 1.5 Outbox neutral mit Schwellenlogik

**Nutzen:** Aktuell wird `rawOutboxBytes > 0` rot dargestellt — das ist Fehlalarm, denn eine nicht-leere Outbox ist **normal**. Besser: Neutral darstellen („Größe: 4,2 GB") bis zur Schwelle `threshOutbox` (aus Settings, default 50 GB). Erst **oberhalb** der Schwelle → orange Warnung. Das ist wie Cockpit/Beszel: Farben nur bei echten Problemen.

**Datenquelle:** `outbox_bytes` aus `/api/status` + `folder_monitor_outbox_threshold_gb` aus Settings (via `loadSettings()` bereits im Frontend).

**Aufwand:** ~5 Zeilen JS (Bedingung ändern in `updateHomepageData`), ~3 Zeilen CSS (neue Klasse `.outbox-warning` statt hartcodiertem `var(--danger)`).

**Risiko:** Null. Bestehende Logik wird nur korrigiert.

**Ent-KI-Faktor:** ⬆⬆⬆ hoch — entfernt einen typischen „KI-Dashboard-Fehler" (Farbe für Normalzustand).

**Klassifikation:** **(a) #101**

---

### 1.6 Kompakte Speicherzeile (Donut + Balken → eine Zeile)

**Nutzen:** Der 140×140-px-Donut-Ring (`#nas-usage-circle`) und der separate Fortschrittsbalken (`#hero-nas-progress`) sind redundant. Besser: **Eine** kompakte Speicherzeile im Stil von Beszel/Cockpit: „NAS: 8,2 TB von 12 TB belegt (68%) | 3,8 TB frei" mit einem schmalen horizontalen Balken (6px hoch, volle Breite). Keine Card-in-Card-Verschachtelung, kein `rgba(255,255,255,0.01)`-Inline-Style.

**Datenquelle:** `nas.used`, `nas.total`, `nas.free`, `nas.used_percent` aus `/api/stats` — alles bereits vorhanden.

**Aufwand:** ~25 Zeilen HTML/CSS (eine Zeile mit Label + Balken + Zahlen), ~10 Zeilen JS (Werte umleiten).

**Risiko:** Minimal. Keine neue Datenquelle, nur Umstrukturierung.

**Ent-KI-Faktor:** ⬆⬆ hoch — entfernt den größten „SaaS-Dashboard"-Effekt (großer Donut im Leerraum).

**Klassifikation:** **(a) #101**

---

### 1.7 Queue-Aktivität aus bestehenden Live-Badges

**Nutzen:** `#dashboard-queue-compact` ist tot (`display: none`). Aber: `#header-queue-badge` im Header zeigt bereits die Queue-Länge (alle 6s via `loadStatus()`). Wenn `queue.length > 0`, könnte man auf der Startseite eine **kompakte** Zeile zeigen: „Warteschlange: 3 Aufträge in Verarbeitung" mit Link zur Queue. Wenn `queue.length === 0`, bleibt die Zeile versteckt. Kein neuer Poll, keine neue API.

**Datenquelle:** `SYSTEM_STATUS` via `/api/status` (liefert `queue_length` implizit über die Job-Liste) oder direkt aus dem globalen `queue`-Array im Frontend (bereits in `initQueue()` befüllt).

**Aufwand:** ~15 Zeilen JS (Sichtbarkeit + Text), ~10 Zeilen CSS.

**Risiko:** Minimal. Keine neue API, nur Umleitung bestehender Daten.

**Ent-KI-Faktor:** ⬆⬆ mittel — nutzt vorhandene Live-Daten, statt tote Platzhalter zu zeigen.

**Klassifikation:** **(a) #101**

---

### 1.8 „Heute / Letzte Woche" statt 15-Balken-Chart

**Nutzen:** Das 15-Balken-Chart (`#dashboard-bar-chart`) ist visuell dominant, aber operativ nutzlos — der Nutzer sieht 15 willkürliche Konvertierungen der Vergangenheit. Besser: Eine kompakte Zusammenfassung „Heute: 2 Dateien (1,4 GB gespart) | Diese Woche: 8 Dateien (5,2 GB gespart)" als einzeilige Key-Value-Zeile. Das ist wie Immich: Bestandszahlen als Inline-Stat-Strip, nicht als raumgreifendes Diagramm.

**Datenquelle:** `history[]` aus `/api/stats` (bereits geladen). Filterung im Frontend: `timestamp > heute 0:00`, `timestamp > heute - 7 Tage`. Summierung von `size_in - size_out`.

**Aufwand:** ~20 Zeilen JS (Filter + Summierung), ~10 Zeilen CSS.

**Risiko:** Minimal. Wenn `history.length === 0`, zeigt man „Keine Konvertierungen". Kein Backend-Change.

**Ent-KI-Faktor:** ⬆⬆⬆ hoch — ersetzt dekoratives Chart durch operative Information.

**Klassifikation:** **(a) #101**

---

### 1.9 „Nächster Schritt"-Hinweis (kontextuell, ehrlich)

**Nutzen:** Statt 5 gestapelte Cards ohne Hierarchie: Eine dezente, kontextuelle Einladung am Ende der Seite: „Als Nächstes: Durchsuche deine Inbox" (wenn Inbox Dateien enthält) oder „Als Nächstes: Bibliothek prüfen" (wenn Health-Status `idle`) oder „Als Nächstes: Outbox aufräumen" (wenn `outbox_bytes > threshOutbox`). Das ist wie Linear: genau **eine** dominante Arbeitsfläche, **ein** Primär-CTA.

**Datenquelle:** Kombiniert `statusData.inbox_bytes`, `healthStatus.status`, `statusData.outbox_bytes` — alles bereits geladen.

**Aufwand:** ~20 Zeilen JS (Bedingungslogik), ~10 Zeilen CSS (eine Zeile mit Icon + Text + optionalem Button).

**Risiko:** Minimal. Wenn keine Bedingung zutrifft, bleibt der Hinweis versteckt. Keine neue API.

**Ent-KI-Faktor:** ⬆⬆ hoch — gibt der Startseite eine klare Handlungshierarchie statt „alles gleich wichtig".

**Klassifikation:** **(a) #101**

---

### 1.10 Details/Protokoll in `<details>` (Balken-Chart + Historie einklappen)

**Nutzen:** Das 15-Balken-Chart und die 6-Spalten-Historientabelle gehören nicht auf die Haupt-Startseite — aber sie sollen erhalten bleiben (für Power-User). Lösung: Native `<details>`/`<summary>`-Elemente. „Konvertierungs-Details anzeigen ▼" (geschlossen per Default). Das ist wie `modern-web-guidance` §1 empfiehlt: ohne JS tastatur- und screenreader-zugänglich, per Browser-Volltextsuche durchsuchbar.

**Datenquelle:** Keine neue Quelle — bestehende `#dashboard-bar-chart` und `#dashboard-history-tbody` werden in `<details>` verschoben.

**Aufwand:** ~10 Zeilen HTML (Wrapper), ~15 Zeilen CSS (Chevron-Animation, `summary`-Styling).

**Risiko:** Null. Reine Markup-Änderung, keine Logik.

**Ent-KI-Faktor:** ⬆⬆ mittel — reduziert visuelles Rauschen, bewahrt aber Tiefe.

**Klassifikation:** **(a) #101**

---

### 1.11 Tabular Nums für alle Zahlen

**Nutzen:** Bei 6-Sekunden-Polling springen Zahlen ohne `font-variant-numeric: tabular-nums`. Das wirkt unruhig und „generiert". Mit `tabular-nums` stehen alle Ziffern auf gleicher Grundlinie, Zahlen „wackeln" nicht beim Update. Das ist ein typisches Handwerk-Detail, das KI-generierte Dashboards ignorieren.

**Datenquelle:** Keine — reines CSS.

**Aufwand:** ~3 Zeilen CSS (`#view-empty .workspace-path-size, #view-empty .stat-label, #view-empty strong { font-variant-numeric: tabular-nums; }`).

**Risiko:** Null.

**Ent-KI-Faktor:** ⬆⬆ mittel — kleines Detail, große Wirkung für „handwerklich rund".

**Klassifikation:** **(a) #101**

---

### 1.12 Reduced Motion respektieren

**Nutzen:** Die `loading-spinner`-Animation und `transition`-Effekte laufen immer. Besser: `@media (prefers-reduced-motion: reduce)` → Animationen deaktivieren. Das ist Accessibility-Baseline und wirkt handwerklich.

**Datenquelle:** Keine — reines CSS.

**Aufwand:** ~5 Zeilen CSS.

**Risiko:** Null.

**Ent-KI-Faktor:** ⬆ mittel — Accessibility-Detail, das KI-Dashboards typisch ignorieren.

**Klassifikation:** **(a) #101**

---

### 1.13 Docker-Mount-Hinweis (ehrlich, nicht versteckt)

**Nutzen:** Unter Docker wird `#nas-status-container` im Header versteckt (`display: none` via CSS). Stattdessen gibt es unten `#hero-nas-badge`. Das ist verwirrend. Besser: Unter Docker eine **ehrliche** einzeilige Info: „Docker-Modus: NAS als Volume gemountet unter `/mnt/nas`" — oder wenn der Mount fehlt: „Volume nicht verfügbar — docker-compose.yml prüfen". Keine doppelten Badges, keine versteckten Container.

**Datenquelle:** `window.AppCapabilities.runtime === "docker"` (bereits im Frontend bekannt) + `nas_details.root_path` aus `/api/status`.

**Aufwand:** ~10 Zeilen HTML/CSS (bedingte Anzeige), ~5 Zeilen JS.

**Risiko:** Minimal. Bestehende Logik wird nur konsolidiert.

**Ent-KI-Faktor:** ⬆⬆ hoch — entfernt typische „KI-Verwirrung" (doppelte Status-Anzeigen).

**Klassifikation:** **(a) #101**

---

### 1.14 Import-Quellen kompakt (StreamFab als Zeile, nicht als Card)

**Nutzen:** `#streamfab-status-container` im Header und `#hero-streamfab-badge` unten sind redundant. Besser: Eine kompakte Zeile unter der Speicherzeile: „Import-Quellen: 3 Dateien bereit" (wenn `streamfab_downloads.length > 0`) oder „Import-Quellen: Leer" (neutral, nicht rot). Klick → „Werkzeuge > Import".

**Datenquelle:** `streamfab_downloads[]` aus `/api/status` — bereits vorhanden.

**Aufwand:** ~10 Zeilen JS, ~5 Zeilen CSS.

**Risiko:** Minimal.

**Ent-KI-Faktor:** ⬆ mittel — reduziert Redundanz.

**Klassifikation:** **(a) #101**

---

### 1.15 Empty-State als Einladung (nicht als Fehler)

**Nutzen:** Wenn die Inbox leer ist, steht dort aktuell nichts. Besser: Ein dezenter Empty-State: „Keine Projekte in der Inbox — Dateien aus deinen Import-Quellen hierher verschieben". Das ist wie Apple System Settings: Klarer Hierarchie, eine dominante Arbeitsfläche, ehrliche Einladung statt leere Fläche.

**Datenquelle:** `smartInboxRawSuggestions.length === 0` (bereits im Frontend bekannt).

**Aufwand:** ~10 Zeilen HTML/CSS (ein zentrierter Text mit Icon), ~5 Zeilen JS (bedingte Anzeige).

**Risiko:** Null.

**Ent-KI-Faktor:** ⬆⬆ hoch — verwandelt „nichts" in „hier kannst du anfangen".

**Klassifikation:** **(a) #101**

---

## 2. Spätere Ausbaustufe

### 2.1 Zeitbasierte Zusammenfassung („Diese Woche konvertiert: 12 Dateien")

**Nutzen:** Über `#101` hinaus könnte man eine rollende 7-Tage-Zusammenfassung zeigen: „Diese Woche: 12 Dateien (8,4 GB gespart, Ø Ratio 0,42x)". Das ist operatives Reporting, nicht historische Dekoration.

**Datenquelle:** `history[]` aus `/api/stats` — Frontend-Filterung nach `timestamp > now - 7d`.

**Aufwand:** ~25 Zeilen JS, ~10 Zeilen CSS.

**Risiko:** Minimal.

**Ent-KI-Faktor:** ⬆⬆ mittel — operative Information statt dekorativer Chart.

**Klassifikation:** **(b) später** (nach #101, wenn die Basis steht)

---

### 2.2 Bibliotheks-Trend („+3 Filme diese Woche")

**Nutzen:** Wenn der Health-Scan wöchentlich läuft, könnte man die Delta-Bildung zeigen: „Diese Woche: +3 Filme, +12 Episoden hinzugefügt". Das erfordert ein Diff zwischen zwei Scans.

**Datenquelle:** bräuchte `media_structure`-Snapshot vom vorherigen Scan (nicht vorhanden → Backend-Änderung nötig).

**Aufwand:** ~50 Zeilen Backend (Diff-Logik), ~30 Zeilen Frontend.

**Risiko:** Mittel (neue Backend-Logik, Cache-Erweiterung).

**Ent-KI-Faktor:** ⬆⬆ hoch — aber zu aufwendig für #101.

**Klassifikation:** **(b) später**

---

### 2.3 Speicher-Prognose („Bei aktuellem Tempo reicht der Platz für ~4 Monate")

**Nutzen:** Lineare Regression über die letzten 30 Tage NAS-Wachstum → Prognose, wann der Speicher voll ist. Das ist ein Power-User-Feature.

**Datenquelle:** bräuchte historische `nas.total`/`nas.used`-Zeitreihe (nicht vorhanden → Backend-Änderung + persistierte Zeitreihe).

**Aufwand:** ~100 Zeilen Backend (Zeitserie + Regression), ~40 Zeilen Frontend.

**Risiko:** Hoch (neue Abhängigkeit, persistierte Daten).

**Ent-KI-Faktor:** ⬆⬆⬆ hoch — aber klar außerhalb von #101.

**Klassifikation:** **(b) später**

---

### 2.4 Bibliotheks-Kategorie als aufklappbare Details

**Nutzen:** Die Bibliotheksleiste (Filme/Serien/Episoden) könnte aufklappbar sein nach Kategorie: „Filme (142) ▼" → zeigt „Action: 42, Drama: 38, Komödie: 62". Das ist Sonarr/Radarr-Stil: kompakt in der Ruhe, detailliert auf Klick.

**Datenquelle:** `media_structure.series[]` und `media_structure.movies[]` aus `/api/nas/health-status` — gruppiert nach Kategorie (sync_categories).

**Aufwand:** ~40 Zeilen JS (Gruppierung + Rendering), ~20 Zeilen CSS (aufklappbare Liste).

**Risiko:** Minimal.

**Ent-KI-Faktor:** ⬆⬆ mittel — handwerklich, nicht dekorativ.

**Klassifikation:** **(b) später**

---

### 2.5 „Nächster Schritt" mit Auto-Aktion

**Nutzen:** Der „Nächster Schritt"-Hinweis (#101) könnte direkt eine Aktion auslösen: „Als Nächstes: Bibliothek prüfen" → Klick startet den Scan (via `POST /api/nas/health-scan`). Das ist wie Linear: CTA löst direkt aus, nicht nur Navigation.

**Datenquelle:** Bestehende APIs.

**Aufwand:** ~20 Zeilen JS (Button-Handler), ~10 Zeilen CSS.

**Risiko:** Mittel (Scan-Trigger ist eine write-Aktion, aber explizit vom Nutzer ausgelöst).

**Ent-KI-Faktor:** ⬆⬆⬆ hoch — aber erst sinnvoll, wenn #101 die Basis legt.

**Klassifikation:** **(b) später**

---

## 3. Dekorative Ideen, die wir verwerfen sollten

### 3.1 Animierter „Fortschritts-Ring" für die Bibliotheks-Prüfung

**Idee:** Ein animierter Kreis, der sich füllt, während der Health-Scan läuft.
**Warum verwerfen:** Der Health-Scan läuft im Hintergrund, nicht auf der Startseite. Ein animierter Ring auf der Startseite wäre dekorativ und lenkt vom eigentlichen Arbeitsbereich (Inbox) ab. Stattdessen: Dezente Textzeile „Scan läuft… (X%)" (siehe #1.3).

---

### 3.2 Farbcodierte „Medientyp-Kacheln" (Filme blau, Serien grün, Dokus lila)

**Idee:** Jede Medientyp-Kachel hat eine eigene Farbe.
**Warum verwerfen:** Das ist typisches „SaaS Slop" — Farbe als Dekoration, nicht als Information. Die Medientypen sind bereits durch Text gekennzeichnet. Farbe bringt keinen Mehrwert, sondern visuelles Rauschen.

---

### 3.3 „Gamification"-Badge („Du hast 100 Filme konvertiert!")

**Idee:** Ein Badge, das Meilensteine feiert.
**Warum verwerfen:** Das Medienwerkzeug ist ein Arbeitsgerät, kein Spiel. Gamification wirkt hier unangemessen und „KI-generiert". Stattdessen: Nüchterne Zahlen („100 Dateien konvertiert") ohne Emojis oder Badges.

---

### 3.4 Interaktive Heatmap der Konvertierungen (Kalender-Ansicht)

**Idee:** Ein GitHub-style Contribution-Graph für Konvertierungen.
**Warum verwerfen:** Visuell dominant, operativ nutzlos. Der Nutzer will wissen „Wie viel Platz habe ich gespart?", nicht „An welchen Tagen habe ich konvertiert?". Stattdessen: Kompakte „Heute/Woche"-Zusammenfassung (siehe #1.8).

---

### 3.5 Parallax-Scroll-Effekt auf den Cards

**Idee:** Cards bewegen sich beim Scrollen leicht versetzt.
**Warum verwerfen:** Das ist ein UI-Spielerei, die die Ladezeit erhöht und die Accessibility verschlechtert. Das Medienwerkzeug ist ein Werkzeug, keine Marketing-Seite.

---

## 4. Visionäre Richtung, ohne Scope zu sprengen

### 4.1 Das „ruhige Cockpit" als Leitbild

Die langfristige Vision ist kein „Dashboard mit vielen Widgets", sondern ein **ruhiges Cockpit** nach dem Vorbild von Beszel, Cockpit (Red Hat) und Linear:

- **Eine dominante Arbeitsfläche** (Inbox/Projekte) nimmt 60% des Viewports ein.
- **Status-Zeilen** (NAS, Bibliothek, Speicher) sind kompakt, ehrlich, unaufdringlich — wie die Menüleiste eines Betriebssystems.
- **Farbe nur bei Problemen** (Warnung/Gefahr) — nicht als Dekoration.
- **Details auf Nachfrage** (`<details>`) — nicht als permanente Überforderung.
- **Tabular Nums, Reduced Motion, Accessibility** — Handwerk statt Effekte.

Diese Vision ist **kein Scope-Creep** für #101, sondern das **Leitbild**, an dem sich jede Entscheidung in #101 orientiert.

---

### 4.2 Vom „SaaS-Dashboard" zum „Werkzeug-Cockpit"

Der aktuelle `#view-empty` wirkt wie ein KI-generiertes Dashboard: viele Cards, viele Platzhalter, viele Farben. Die Vision ist ein **Werkzeug-Cockpit**:

- **Handwerklich:** Zahlen stehen auf Grundlinie (`tabular-nums`), Animationen respektieren `prefers-reduced-motion`, Pfade sind monospace.
- **Ehrlich:** Kein „–" für „nicht erfasst", sondern „Noch nicht geprüft" mit Einladung.
- **Operativ:** „Heute: 2 Dateien" statt 15-Balken-Chart.
- **Ruhig:** Eine Speicherzeile statt Donut + Balken.
- **Kontextuell:** „Als Nächstes: …" statt 5 gleichrangige Cards.

Diese Vision ist **kein neues Feature**, sondern die **Ent-KI-fizierung** des Bestehenden.

---

### 4.3 Langfristige Ausbaustufen (nach #101)

Wenn #101 die Basis legt (ruhiges Cockpit, ehrliche Zeilen, `<details>` für Details), können später aufbauen:

- **Bibliotheks-Trend** (siehe #2.2) — Delta-Bildung zwischen Scans.
- **Speicher-Prognose** (siehe #2.3) — lineare Regression.
- **Kategorie-Details** (siehe #2.4) — aufklappbare Gruppen.
- **Auto-Aktion** (siehe #2.5) — „Nächster Schritt" löst direkt aus.

Aber: **Erst #101**, dann diese Erweiterungen. Nicht umgekehrt.

---

## 5. Priorisierte Sofort-Ideen für das Briefing

### Top 5 (unbedingt ins Briefing aufnehmen):

1. **#1.5 Outbox neutral mit Schwellenlogik** — Der offensichtlichste Bug (rot für Normalzustand). Sofort-Fix, 5 Zeilen JS.
2. **#1.1 Ehrliche Bibliotheksleiste** — Ersetzt die 4 toten `–`-Kacheln durch echte Daten aus vorhandenem Cache. 30 Zeilen JS.
3. **#1.6 Kompakte Speicherzeile** — Entfernt den größten „SaaS-Effekt" (140px-Donut). 25 Zeilen HTML/CSS.
4. **#1.8 „Heute/Woche" statt 15-Balken-Chart** — Ersetzt dekoratives Chart durch operative Info. 20 Zeilen JS.
5. **#1.3 Befund-Ampel** — Eine Zeile statt vier Kacheln, mit echter Information. 20 Zeilen JS.

### Unbedingt ins Briefing aufnehmen (weil handwerklich, nicht dekorativ):

- **#1.11 Tabular Nums** — 3 Zeilen CSS, große Wirkung.
- **#1.12 Reduced Motion** — 5 Zeilen CSS, Accessibility-Baseline.
- **#1.10 Details in `<details>`** — 10 Zeilen HTML, bewahrt Tiefe ohne Rauschen.

### Ausdrücklich **nicht** ins Briefing aufnehmen:

- **#3.1–#3.5** — Alle dekorativen Ideen (animierte Ringe, Farbkacheln, Gamification, Heatmap, Parallax).
- **#2.1–#2.5** — Alle späteren Ausbaustufen (Trend, Prognose, Kategorie-Details, Auto-Aktion). Die gehören in eine **nächste** Session, nicht in #101.

---

### Zusammenfassung für das Briefing

#101 soll **kein neues Feature** liefern, sondern das Bestehende **ehrlich und handwerklich** machen:

- **Tote Kacheln** → echte Daten aus vorhandenem Cache.
- **Fehlalarm-Farben** → Schwellenlogik.
- **Dekorative Charts** → operative Zusammenfassungen.
- **Card-in-Card** → flache Zeilen mit `<details>` für Tiefe.
- **Platzhalter** → Einladungen.

Das Leitbild ist **Beszel/Cockpit/Linear**, nicht **Tdarr/SaaS-Dashboard**.

---

*Ende des Rohoutputs. Bereit zur Archivierung unter `docs/sessions/2026-11-30-startseite-101/scout.md`.*
