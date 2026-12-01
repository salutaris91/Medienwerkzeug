# Rohoutput advocatus — Startseite #101

> Rolle: Gegnerposition / kalte Risikoprüfung. Session „Startseite überarbeiten & ent-KI-fizieren“ (ROADMAP #101, 2026-11-30).
> Grundlage: Faktenpaket + gezielte Stichproben (`index.html` Z. 278–437, `app.js` Z. 6706–6885 & 10245–10314, `system_api.py` Z. 736–812).
> Keine Web-Recherche, kein Repo-Crawling, keine Dateiänderungen. Fehlende Fakten sind unter „Offener Informationsbedarf“ ausgewiesen.

---

## 1. Blocker & Eskalationspunkte

Gegenposition: Die Startseite ist der **höchstgepollte und höchstdefekte** View des Projekts. Wer hier nur „optisch ent-KI-fiziert“ und tote Blöcke entfernt, ohne die Datenbindung (`updateHomepageData`/`loadDashboard`) und die Testverträge gleichzeitig zu reparieren, erzeugt eine Regression, die auf den ersten Screenshot schick aussieht und erst in der 6-Sekunden-Schleife kippt. Die folgenden Punkte müssen **vor** Umsetzung geklärt sein:

**B1 — `sicherheits-frage`: XSS-/Escaping-Entscheidung in `loadDashboard` (Blockierend vor Code).**
Verifiziert: `app.js` Z. 6771 (`data.nas.error`), Z. 6829/6862 (`item.codec`, `item.quality`) und Z. 6876 (`error.message`) werden via `innerHTML` unescaped gerendert. `codec`/`quality` stammen aus `load_konv_history()` und damit potenziell aus Mediainfo/Dateinamen — das ist **nicht** a priori nutzerunbeeinflusst. Entscheidungsfrage: Flächendeckend auf `textContent`/DOM-API umstellen (empfohlen, Review-ärmer) oder eine Escaping-Helferfunktion einführen? Diese Entscheidung gehört **nicht** in die Scope-Sammlung, weil sie die Render-Schicht der Startseite grundsätzlich betrifft und ein „nebenbei gefixt“ hier verboten ist (Scope-Treue).

**B2 — `design-frage`: Umfang der Löschung toter Blöcke.**
Verifiziert tote IDs: `#dashboard-queue-compact`, `#card-media-library-stats`, `#backup-target-*`, `#home-library-health-container`. Keine dieser IDs wird in den mir bekannten Testverträgen geprüft — **aber**: `#dashboard-*`-IDs (`nas-usage-circle`, `dashboard-history-tbody`, `dashboard-bar-chart`, `stats-*`) werden von `loadDashboard()` **aktiv befüllt** und sind *nicht* tot. Es muss vorab festgelegt werden, ob `loadDashboard()`/`loadStatus()`-Schreiber auf tote IDs **mitbereinigt** werden oder unangetastet bleiben. Ersteres ist ein funktionaler Eingriff, kein kosmetischer.

**B3 — `design-frage`: Layout-Option A/B/C.** Siehe §7. Ist eine Produktentscheidung mit unterschiedlichem Regressionsradius, nicht rein technisch.

**B4 — `design-frage`: Header-Struktur-Reparatur (`status-indicators`).**
Verifiziert: `index.html` Z. 284–290 `.header-logo`, Z. 292–295 `#header-queue-btn`, Z. 297–301 `#nas-status-container`, Z. 303–307 `#streamfab-status-container`, dann Z. 308 ein **verwaistes** `</div>`. Das öffnende `<div class="status-indicators">` fehlt. Aktuell hält `.app-header` (flex/space-between) die Status-Items als direkte Flex-Kinder — es *funktioniert*, ist aber strukturell kaputt und über CSS-Klassen wie `status-indicators` nicht ansprechbar. Reparieren ist naheliegend, **aber** es verschiebt potenziell das Flex-Layout (siehe §5). Einordnung: im Scope entscheidbar, aber mit Regressionstest-Pflicht.

**Nicht-Blocker, im Scope gesammelt entscheidbar:** Polling-Intervall, Zusammenführen der `/api/stats`-Fetches, `<details>`-Pattern, Farb-/Kontrastwerte, Cache-Busting-Bump, Reihenfolge der Karten.

---

## 2. Regressions- & Testrisiken

**R1 — Testverträge als harte Grenze.** Die folgenden Selektoren sind durch `tests/frontend/inbox_comfort_e3.test.js` (u. a. Z. 521–528) und weitere vertraglich fixiert und **dürfen nicht verschwinden**, solange die Tests nicht explizit mit angepasst werden:
- IDs: `#view-empty`, `#card-smart-inbox`, `#btn-paths-clean-trigger`, `#inbox-path-display`, `#outbox-path-display`, `#inbox-size-display`, `#outbox-size-display`, `#btn-open-inbox`, `#btn-open-outbox`.
- Klassen: `.workspace-paths-compact`, `.workspace-path-row`, `.workspace-path-label`, `.workspace-path-value`, `.workspace-path-size`.
Gegenposition: Der Wunsch „radikal entschlacken“ kollidiert direkt mit diesem Vertrag. Werden diese IDs/Klassen umbenannt oder entfernt, bricht die Suite **still** — genau die Art von Bruch, die bei einem rein optischen Umbau am leichtesten übersehen wird.

**R2 — Stille Testvertrags-Brüche sind schlimmer als laute.** Cache-Busting steht auf `style.css?v=131` / `app.js?v=131`. Jede CSS-/JS-Änderung erfordert einen Bump — wird er vergessen, liefern Tests gegen alte Artefakte grün, während das NAS alte Dateien serviert. Empfehlung: Bump als **eigener, expliziter Commit-Schritt** mit Testlauf davor/danach, nicht als Beifang.

**R3 — Tests müssen ergänzt, nicht nur erhalten werden.** Neue Risikostellen brauchen neue Verträge, sonst ist die „Prüfung“ reine Behauptung:
- Test, dass `#view-empty` beim Wechsel in den View sichtbar ist und tote Blöcke (nach Löschung) **nicht** im DOM stehen.
- Test, dass der Outbox-Status bei `outbox_bytes == 0` **neutral**, bei `> 0` **markiert** ist (rot nur, wenn es semantisch gewollt ist — siehe §4).
- Test, dass `metrics_loading === true` **kein** rotes Warnbanner mehr auslöst (siehe §4).
- Test auf Escaping: ein `codec`/`quality`-Wert mit `<img onerror=…>` oder `"><script>` darf **nicht** als HTML interpretiert werden (Regressionstest für B1).
- Test auf Header: `#nas-status-container`, `#streamfab-status-container` und `#hero-nas-badge` existieren und sind nicht doppelt sichtbar (siehe §5).

**R4 — `#view-empty` ist ein Vertrag über die ganze Startseite.** Verifiziert: `#view-empty` (Z. 378) umfasst Warnbanner, Inbox-Card, (tote) Statistik-Cards. Ein Umbau darf diesen Container als **sichtbaren Root** behalten; Tests referenzieren ihn als Anker. Ein Austausch gegen eine neue Root-ID ohne Testanpassung bricht die Suite.

**R5 — Reihenfolge vs. Tests.** Manche Tests könnten auf Reihenfolge/DOM-Struktur der Inbox-Card sensitiv sein (`.workspace-path-row`-Reihenfolge Inbox→Outbox). Beim Card-Umbau Reihenfolge nur ändern, wenn Tests explizit angepasst werden.

---

## 3. Performance- & Polling-Risiken

**P1 — Doppelter `/api/stats`-Fetch ist real und unnötig.** Verifiziert: `updateHomepageData(statusData)` (alle 6 s, via `loadStatus()`) ruft jedes Mal `fetchStats()` → `/api/stats` und schreibt in **tote Alt-Hero-IDs**; zusätzlich ruft `loadDashboard()` (einmalig) einen **zweiten** `/api/stats` ab und befüllt `#nas-usage-circle`, `#stats-*`, `#dashboard-bar-chart`, `#dashboard-history-tbody`. Konsequenz: `/api/stats` rechnet `load_konv_history()` + Aggregation **jede 6 Sekunden neu** (Verifiziert in `system_api.py` Z. 736–810: History wird bei jedem Call geladen und iteriert, bis zu 50 Einträge retourniert). Für eine lokale Ein-User-App ist das *funktional* erträglich, aber **architektonisch falsch**: Datenbindung an tote IDs = toter Rechenaufwand + doppelte Wahrheitsquelle.

**P2 — 6s-Polling der falschen Schicht.** Der Status-Poll ist für flüchtige Zustände (Queue-Badge, Scan-Status) sinnvoll, **nicht** für Speicher-/Statistikwerte, die sich nur nach Konvertierungen/Scans ändern. Empfehlung: Poll-Intervall differenzieren — flüchtige Anzeigen 6 s, Speicher-/Statistik **nur initial + nach Mutation** (Event-basiert statt Blind-Poll). Entscheidung im Scope, aber als Architektur-Entscheidung festhalten.

**P3 — Keine langsamen NAS-/rclone-Scans im Seitenaufruf — unbedingt erhalten.** Die Backends liefern gecachten Status (`SYSTEM_METRICS` unter Lock, `/api/nas/health-status` = gecachter Scan ohne Neuscan; `nas_info` fällt auf „Lade Speicherdaten…“ zurück). Jede „Verbesserung“, die einen Scan in den Render-Pfad zieht, würde die Startseite um Sekunden blockieren. **Scope-Grenze:** keine neuen Backend-Scans, keine neuen Endpoints ohne Caching.

**P4 — `/api/nas/health-status` Polling: nein.** Verifiziert liefert `nas_api.py` Z. 595 / `health.py` Z. 1285 gecachten Scan. Ein 6s-Poll dieses Endpoints bringt ohne Neuscan **keinen** Informationsgewinn, nur Last. Antwort: **nur initial**, danach entfallen lassen oder durch den bestehenden Status-Poll abdecken, falls der dessen Daten ohnehin trägt.

**P5 — Layout-Thrashing vermeiden.** `updateHomepageData` schreibt bei jedem Poll `style.color`/`style.width` direkt und `loadDashboard` baut Bar-Chart + History-Tabelle per `innerHTML`-Stringkonkatenation **komplett neu** auf (Z. 6800–6870). Bei einem Umbau: Schreibzugriffe bündeln (ein DOM-Update pro Poll), Tabelle/Chart nur bei Datenänderung neu bauen (Referenzvergleich), keine Voll-Neuzeichnung im 6s-Takt. Große Tabellen (50 History-Einträge) nach oben deckeln oder virtualisieren nur, wenn sie tatsächlich auf die Startseite wandern.

**P6 — Große Tabellen gehören nicht auf die Startseite.** Falls Option C (§7) Statistik verlagert, entfällt P5 teilweise. Falls die History-Tabelle bleibt, ist sie der teuerste DOM-Block der Seite — Review-Aufwand steigt.

---

## 4. Sicherheits-/DOM-Risiken

**S1 — XSS via `innerHTML` (kritisch, siehe B1).** Verifiziert vier Stellen. `data.nas.error` und `item.codec`/`item.quality`/`error.message` werden ohne Escaping interpretiert. Dies ist der einzige Punkt der Liste, der **über die Optik hinaus** gehende Konsequenzen hat und deshalb als Blocker klassifiziert ist.

**S2 — Pfade im DOM: aktuell safe, aber fragil.** `workspace-path-value` (Inbox/Outbox) und `data.nas.path` werden per `textContent` gesetzt → kein XSS, aber **volle Dateisystempfade** stehen im DOM (`title="Pfad"`, sichtbarer Wert). Für eine lokale Ein-User-App ist der Leak gegenüber dem Nutzer selbst irrelevant, **jedoch** ist die Information für Screenshots/Logs/Exporte relevant (Deployment-Notiz: Pfade dürfen nie ins gebackene Image/Doku wandern). Beim Umbau: Pfade weiterhin **nur** via `textContent`, nie `innerHTML`.

**S3 — Outbox-Rot ist ein Fehlalarm (semantisch falsch, nicht sicherheitsrelevant).** Verifiziert `app.js` Z. 10271–10273: `rawOutboxBytes > 0` färbt **hart rot** (`var(--danger)`), obwohl ein nicht-leerer Outbox-Ordner der *Normalzustand* nach der Verarbeitung ist und die echte Schwelle (`threshOutbox`, Default 50 GB) **separat** über `#folder-size-warning` läuft (Z. 10282–10309). Ergebnis: Dauerrot = Alarmsättigung = echte Warnungen werden ignoriert. Muss im Umbau auf die Schwellen-Logik vereinheitlicht werden.

**S4 — `metrics_loading` blendet rotes Warnbanner für reinen Hintergrundstatus ein (Fehlalarm).** Verifiziert Z. 10291–10293: Solange Größen berechnet werden, erscheint das **rote** „Speicherplatz-Warnung“-Banner („werden im Hintergrund berechnet…“). Das ist keine Warnung, sondern ein Ladezustand → gehört neutral dargestellt (oder gar nicht). Fehlalarme untergraben die Alarmsemantik.

**Relevant / nicht relevant:**
- **Relevant:** DOM-Escaping (S1), Pfad-Exposition als Daten-Exposition (S2), Alarmsemantik (S3/S4), „keine destruktiven Aktionen in #101“, „keine neuen Backend-Scans“ (Scope-Grenzen), Quarantäne-/Inbox-Zugriff bleibt read-only (keine Lösch-/Verschiebe-Aktion in #101).
- **Nicht relevant / bewusst außen vor:** CORS (Same-Origin, lokale App, kein fremder Aufrufer), Rate-Limiting (kein öffentlich erreichbarer Endpunkt; Ein-User-localhost; der Aufwand stünde in keinem Verhältnis), neue Secrets (keine neuen Credentials für #101 nötig). Diese als „bewusst nicht angefasst“ dokumentieren, damit sie nicht als stillschweigend vergessen gelten.

---

## 5. Docker-/Runtime-Risiken

**D1 — Doppelanzeige statt Lücke: die schlimmere Variante ist möglich.** Verifiziert: `style.css` Z. 2874 `body.runtime-docker #nas-status-container { display: none !important; }` blendet den **Header**-NAS-Status im Docker-Runtime aus; unten wird stattdessen `#hero-nas-badge` sichtbar. `updateHomepageData` befüllt explizit `#hero-nas-badge` (Z. 10314 ff.). Risiko beim Header-Umbau (B4): Wird der Header-Status *wieder* eingebaut **und** `#hero-nas-badge` bleibt, entsteht **Doppelanzeige** in Docker. Wird `#hero-nas-badge` entfernt, ohne den Docker-Runtime-Pfad zu ersetzen, entsteht **gar keine** Anzeige. Beides muss als eigener Runtime-Fall getestet werden (Docker vs. Desktop unterscheiden sich im DOM sichtbar).

**D2 — `runtime-docker`-Klasse ist der einzige Schalter.** Jede Header-/Badge-Logik muss über `body.runtime-docker` bzw. den Runtime-Flag laufen; hartcodierte Sichtbarkeit (`display:none` ohne Runtime-Bezug) bricht einen der beiden Modi. Gegenposition: Die aktuelle CSS-Regel ist ein `!important`-Patch — beim Umbau sollte die Sichtbarkeit **zustandsgesteuert** (JS setzt Klasse/`hidden`) statt per `!important`-Override geregelt werden, sonst erbt man einen weiteren Wartungs-Patch.

**D3 — Volume-Mount / Pfad-Divergenz Desktop↔Docker.** Inbox-/Outbox-Pfade sind im Container gemountet und können vom Desktop-Pfad abweichen. Die Startseite zeigt `workspace-path-value` an — beim Umbau sicherstellen, dass die Anzeige den **im jeweiligen Runtime gültigen** Pfad nutzt und nicht einen hartcodierten Desktop-Pfad. Kein Code-Änderungsauftrag, aber eine Verifikationspflicht (siehe §8).

**D4 — `#hero-nas-badge` ist kein Testvertrag, aber ein Runtime-Vertrag.** Es existiert kein bekannter Test dafür — genau deshalb ist es die am leichtesten still brechende Stelle. Empfehlung: als bewussten Nicht-Vertrag dokumentieren **oder** in einen Test aufnehmen.

---

## 6. Theme-/Accessibility-Risiken

**T1 — Kontrastfallen sind systematisch, nicht punktuell.** Verifizierte Problempunkte: dunkles Navy `.app-header` auch im `superfood-light`-Theme; `.status-badge.neutral` dunkel auf dunkel; `apple-black` `.btn-primary` weißer Gradient **mit weißer Schrift**; `.btn-primary:hover` global Pink-Violett; `.card:hover` spotlight/translate auf **statischen Großkarten**. Gegenposition: „ent-KI-fizieren“ heißt hier nicht „Farben tauschen“, sondern die **Kontrastmatrix je Theme** prüfen (mind. WCAG AA 4.5:1 für Text). Reine Farbänderung ohne Kontrastprüfung verschlimmert das Problem nur.

**T2 — `prefers-reduced-motion`.** `.card:hover` mit spotlight/translate ist eine Motion-Regel; bei reduzierter Bewegung muss sie entfallen (oder auf Farbe/Outline reduziert werden). Ohne `@media (prefers-reduced-motion: reduce)`-Guard ist der Hover-Effekt ein Accessibility-Regress. Auf statischen Großkarten ist der Effekt ohnehin fehl am Platz (kein Klickziel suggerieren, das es nicht gibt).

**T3 — Fokus-Sichtbarkeit.** Bei jeder Farbänderung: sichtbaren `:focus-visible`-Stil für Buttons, Filter-Chips (`aria-pressed`) und `<summary>`/interaktive Elemente erhalten/ergänzen. Die Inbox-Filter-Chips nutzen `aria-pressed` — Fokusstatus muss unterscheidbar bleiben.

**T4 — `color-mix`-Warnung.** Falls `color-mix()` für abgeleitete Farben genutzt wird/wurde: Browser-/Fallback-Prüfung für ältere WebViews (insb. NAS-zugeführte Clients). Ohne Fallback-Deklaration brechen Farben still auf `unset`.

**T5 — `<details>`/`<summary>` barrierefrei & testbar.** Wenn für einklappbare Bereiche `<details>` geplant ist:
- **Barrierefreiheit:** `<summary>` ist nativ fokussierbar und per Tastatur bedienbar, `aria-expanded` wird implizit verwaltet — gut. Aber: Fokus-Style auf `<summary>` muss sichtbar sein, und der `summary`-Text muss das Verhalten benennen (nicht „…“).
- **Testbarkeit:** jsdom unterstützt `<details>` nur eingeschränkt (kein natives Toggle-Event, `open`-Attribut muss gesetzt/gelesen werden). Empfehlung: Test auf `el.open === true/false` bzw. auf eine explizit gesetzte `data-state`/`aria-expanded`-Klasse, **nicht** auf ein Klick-Toggle-Event. Alternativ statt `<details>` ein `<button aria-expanded aria-controls>`-Pattern — dann ist der Zustand explizit und testbar. Entscheidung im Scope, aber **vor** der Umsetzung festlegen, weil sie die DOM-Struktur der Karten bestimmt.

---

## 7. Bewertung der Layout-Optionen nach Risiko

Reine Risiko-/Review-Perspektive (keine Produktpräferenz):

| Option | Regressionsradius | Review-Aufwand | Hauptrisiko |
|---|---|---|---|
| **A — Ein-Spalten (Karten stapeln)** | **klein** | **gering** | Tote Blöcke entfernen + Datenbindung entkoppeln; kaum CSS-/Grid-Änderung; Testverträge bleiben; Responsive trivial |
| **B — Zweispalten (Grid: Arbeitsbereich links, Statistik/Status rechts)** | mittel | mittel | Grid + Breakpoints + Kartenhöhenangleichung; Responsive-Fälle (schmale Fenster) müssen separat geprüft werden; höhere Chance auf Layout-Thrashing durch parallele Update-Spalten |
| **C — Radikal entschlacken / Statistik nach „Werkzeuge“ verlagern** | **groß** | **hoch** | Entfernt `#dashboard-*`/`#stats-*`/History-Tabelle von der Startseite → viele Selektoren/Tests/Navigation betroffen; größter Diff, größtes Still-Bruch-Risiko; erfordert zusätzliche Navigations-/Verlagerungs-Entscheidung |

Gegenposition/Kalte Einordnung: **A ist der risikoärmste Pfad und zugleich der, der die Kernprobleme (tote Blöcke, Doppel-Fetch, XSS) ohne Navigationsumbau löst.** C adressiert „entschlacken“ am konsequentesten, zahlt aber mit dem größten Test-/Navigationsrisiko und sollte nur gewählt werden, wenn die Statistik auf der Startseite als **konzeptionell falsch** bewertet wird — nicht als kosmetische Entscheidung. B ist ein Kompromiss ohne klaren Vorteil: mehr CSS-Risiko als A, weniger Entschlackung als C. Die Entscheidung A/B/C ist **B3/design-frage** und liegt bei Alex; die obige Tabelle ist Empfehlung, keine Entscheidung.

**Umsetzungsgrenzen (unabhängig von A/B/C):**
- Nicht verschwinden dürfen: alle in R1 genannten IDs/Klassen (Testvertrag), außer die Tests werden im selben Änderungssatz explizit mitangepasst.
- `loadDashboard()`/`loadStatus()`-Schreiber auf tote IDs: entweder mitbereinigen (funktionaler Eingriff) oder gezielt unangetastet lassen — **nicht** halb.
- Keine destruktiven Aktionen, keine neuen Backend-Scans, keine neuen Endpoints ohne Caching (Scope-Grenze).
- Cache-Busting `?v=131` → neuer Wert als eigener Schritt.

---

## 8. Verifikationsplan-Empfehlung

Dem späteren Briefing als Pflicht vorsehen (nicht selbst ausführen):

**Automatisiert (Backend):**
- `pytest` (gesamte `tests/`-Suite), insb. system-/nas-/health-Tests, um sicherzustellen, dass `/api/stats`-Signatur und gecachtes Verhalten unverändert bleiben.
- Falls `/api/stats` zusammengeführt wird: Test, dass `nas`, `stats`, `history` weiterhin dieselben Schlüssel liefern (Konsistenzvertrag).

**Automatisiert (Frontend):**
- `npm run test:frontend` — vor und nach Umbau.
- Neue/angepasste Tests gemäß R3: Sichtbarkeit `#view-empty`, Abwesenheit toter Blöcke, Outbox-neutral-vs-markiert, kein Warnbanner bei `metrics_loading`, Escaping-Regressionstest (XSS-Payload in `codec`/`quality`/`nas.error`), Header/Badge-Existenz ohne Doppelanzeige.

**Manuell (Runtime-Differenz):**
- Docker: Container starten, Startseite laden → **kein** `#nas-status-container` im Header, **ein** NAS-Status sichtbar (`#hero-nas-badge`), keine Doppelanzeige.
- Desktop: App direkt starten → Header-Status sichtbar, korrekte Inbox-/Outbox-Pfade des Desktop-Runtime.
- Pfad-Divergenz: `workspace-path-value` zeigt den im jeweiligen Runtime gültigen (gemounteten) Pfad.

**Screenshots / Visuell:**
- Je Theme (`superfood-light`, `apple-black`, default) und je Runtime (Docker, Desktop) Screenshot der Startseite; Kontrast der Badges/Buttons prüfen.
- Hover-Zustand einer statischen Karte mit und ohne `prefers-reduced-motion`.
- Fokus-Rundgang (Tastatur) über Header-Buttons, Filter-Chips, ggf. `<summary>`.

**Smoke (NAS-Deploy, falls relevant):**
- `curl -s http://localhost:5811/api/healthz` → `{"ok": true}`; Cache-Busting-Wert im gerenderten HTML gegen den gemergten Stand abgleichen (bekanntes Muster aus den Deployment-Notizen).

---

## 9. Empfehlung & Entscheidungsfragen

**Risikoempfehlung (kalte Gesamteinschätzung):**
Die Startseiten-Überarbeitung ist **durchführbar, aber nicht risikoarm**, solange sie als reines „ent-KI-fizieren“ (Optik) verstanden wird. Die drei realen Risiken sind: (1) still brechende Testverträge und Cache-Busting, (2) die ungefixten XSS/`innerHTML`-Stellen, die bei jeder Berührung der Render-Schicht mitgezogen werden, (3) die Docker/Desktop-Doppelanzeige beim Header-Umbau. **Priorität der Umsetzung:** zuerst Datenbindung/XSS/Runtime-Verträge klären, dann tote Blöcke entfernen, dann Optik/Theme. Optik zuerst wäre die riskanteste Reihenfolge.

**Empfehlung an Alex (Entscheidung liegt bei dir):**
- **Layout:** Option A (Ein-Spalten) als risikoärmster Start; C nur bei bewusster Entscheidung, dass Statistik konzeptionell nicht auf die Startseite gehört.
- **Escaping:** flächendeckend `textContent`/DOM-API statt `innerHTML` in `loadDashboard`.
- **Polling:** flüchtige Anzeigen 6 s belassen, Speicher/Statistik nur initial + eventbasiert; `/api/nas/health-status` nur initial, nicht pollen.
- **Outbox-Alarm & `metrics_loading`-Banner:** neutral statt rot; Warnung an echte Schwellen koppeln.

**Entscheidungsfragen (nur Alex beantwortet; keine stellvertretende Entscheidung):**
1. **B1 (Sicherheit):** Escaping flächendeckend auf `textContent`/DOM-API umstellen — ja, und inklusive der vier genannten Stellen in `loadDashboard`? Oder nur die neu berührten Stellen, Alt-Stellen separat?
2. **B2 (Scope):** Tote Blöcke (`#dashboard-queue-compact`, `#card-media-library-stats`, `#backup-target-*`, `#home-library-health-container`) vollständig entfernen **inklusive** der zugehörigen JS-Schreiber — oder nur die DOM-Blöcke, JS unangetastet?
3. **B3 (Layout):** A (Ein-Spalten), B (Zweispalten) oder C (radikal entschlacken/Statistik verlagern)?
4. **B4 (Header):** Verwaistes `</div>` reparieren und `status-indicators`-Wrapper wiederherstellen (strukturelle Korrektur mit Regressionstest) — ja oder bewusst beim Ist-Zustand bleiben?
5. **Polling:** Speicher-/Statistik-Werte vom 6s-Poll abkoppeln und eventbasiert aktualisieren — gewünscht, oder 6s-Poll (zusammengeführt auf einen `/api/stats`-Call) vorerst beibehalten?
6. **`<details>` vs. Button-Pattern** für einklappbare Bereiche — welche Struktur soll getestet werden?

**Offener Informationsbedarf** (nicht durch Stichproben geklärt, vor Umsetzung zu schließen):
- Vollständige Liste der Frontend-Tests, die `#dashboard-*`/`#stats-*`/`#hero-nas-badge` referenzieren (nur `inbox_comfort_e3.test.js` geprüft; andere Suiten könnten weitere Verträge enthalten).
- Datenherkunft von `codec`/`quality`/`nas.error`: inwieweit sind diese Werte durch Dateinamen/Mediainfo nutzerbeeinflusst? (entscheidet Schwere von S1).
- Ob `#hero-nas-badge` auch im Desktop-Runtime existiert/gefüllt wird oder nur im Docker-Runtime — bestimmt, ob D1 als Doppelanzeige oder Lücke schlagend wird.
- Ob weitere Dateien außerhalb der freigegebenen Pfadliste (z. B. weitere `style.css`-Regeln für `status-indicators`/Grid) den Header-/Card-Umbau beeinflussen.

VERDICT: REVISE — 1× `[kritisch]` (S1 XSS/`innerHTML`), 2× `[wichtig]` (R1/R3 still brechende Testverträge + Cache-Busting, D1 Docker/Desktop-Doppelanzeige), mehrere `[kosmetisch]` bis `[wichtig]` (T1–T5 Kontrast/Reduced-Motion/Fokus, S3/S4 Alarmsemantik, P1/P2 Polling-Architektur). Umsetzungsstart erst nach Klärung der sechs Entscheidungsfragen.
