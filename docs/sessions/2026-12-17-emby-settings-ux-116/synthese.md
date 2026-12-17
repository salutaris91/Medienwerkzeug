# Synthese — Kreativteam-Beratung (Modus: beratung) · ROADMAP #116
## Alltagssprache, Auto-Pfad-Erkennung & klare Richtungs-UX für Emby-Sammlungen und „Speicher & Sync"

> **Session:** 2026-12-17-emby-settings-ux-116 · **Datum:** 2026-12-17
> **Konsultierte Rollen:** [produktberater], [grafiker], [advocatus] (Rohoutputs ungekürzt: `produktberater.md`, `grafiker.md`, `advocatus.md` in diesem Ordner; Dossier: `marktrecherche.md`)
> **Charakter:** reine Vorab-Beratung. Kein technisches `briefing.md`, keine `Erlaubte Dateien`-Liste, keine Code-Änderungen — der Bauplan entsteht durch den Host-Agenten direkt am echten Code. Keine Git-Schreiboperation wurde vorgeschlagen oder ausgeführt (Git-Zustand wurde für diesen Lauf nicht geliefert).

---

## 1. Kernaussagen je Rolle

### [produktberater]
- Die drei Schmerzpunkte sind klar eingrenzbar; Scope-Disziplin: nur Table Stakes in #116 (Mengenzähler, Richtungserklärung, Auto-Pfad-Bestätigung, Docker-Labels), alle Nice-to-haves (Ruhezustand-Badge mit Polling, Letzter-Sync-Zeitstempel, Pfad-Existenzvalidierung, Multi-Volume) in die ROADMAP parken.
- Richtungs-UX: Button-Label dynamisch `"An Emby senden (3)"` bei N>0, sonst ohne "(0)" ("das wirkt kaputt"); 1-Satz-Kontextzeile unter der Toolbar; Import nachgeordnet als `"Bestehende aus Emby holen…"`; "+ Neue Sammlung" bleibt primary; bei Emby deaktiviert Buttons **ausgrauen + Tooltip**, nicht ausblenden.
- Emby-Block: Auto-Erkennung nur als **ruhige Bestätigung** ("Medienpfade erkannt: /media ↔ /kino/media" + "Details anpassen"-Link), kein automatisches Panel-Öffnen bei Treffer; TLS-Checkbox bei http:// ausblenden, Wert nicht zurücksetzen; .env-/Docker-Theorie raus, stattdessen 2-Schritte-Wegweiser und vereinfachte URL-Hilfe.
- Speicher & Sync: Labels/Platzhalter runtime-abhängig ("Lokaler Medienpfad:" + "z.B. /media" unter Docker); orange Warnbox → aufklappbarer Hinweis; `alert()` → bestehender Web-Ordner-Browser; pcloud-Label konfigurabhängig.
- Engpass-Trennung: KI-Umsetzung schnell; der menschliche Engpass ist Alex' Review + Live-Handtest auf dem NAS.
- Eigenes Risiko-Fallback: sollte die Backend-Auto-Erkennung unverhältnismäßig aufwendig sein, zuerst nur die UI-/Text-Verbesserungen ausliefern und die Erkennung als Folgepunkt parken.

### [grafiker]
- Dreistufige Hierarchie im Sammlungs-Dialog: Primary (+ Neue Sammlung) rechts · handlungsführender Sekundär-Button mit Zähler-Badge (Sync) · nachgeordnete Ghost-/Text-Aktion (Import); Ruhezustand "✓ Mit Emby aktuell" als Status statt Handlungsaufforderung; Icons nur aus bestehenden Inline-Lucide-SVGs (`refresh-cw`, `download`, `folder`).
- Emby-Block: dreistufige Disclosure — Dauerfelder (URL, Key, Test) · kontextabhängige Checkbox (nur https://, sanfte Transition `grid-template-rows: 0fr→1fr` mit `max-height`-Fallback, kein Layout-Sprung) · Experten-Hilfe als natives `<details>` ("Wo finde ich Adresse & Schlüssel?"); Locations künftig als kleine Zuordnungs-Karten ("Emby-Pfad → Medienwerkzeug-Pfad") statt roher `<code>`-Liste; "Als Emby-Pfad übernehmen" → "Details anpassen".
- Speicher & Sync: orange Warnbox ist visuell laut für eine reine Info → ruhiger Inline-Hinweis in `var(--text-muted)`/`var(--bg-surface)` mit Klickpfad "Ordner im NAS auswählen →"; pcloud "Cloud via rclone" + 4-Wort-Sublabel; rclone-Feld "rclone Remote (z. B. pcloud:)".
- Invarianten-Treue: alle gepinsten IDs behalten, nur Beschriftung/Struktur ändern; nur #hex-Farben, kein `oklch`/`color-mix` im Sammlungs-CSS-Abschnitt; WCAG-AA-Prüfauftrag an `--text-muted` in allen 5 Themes; `role="status"`/`aria-live="polite"` für Testergebnis und Zähler.
- Ehrliche Unsicherheiten: Badge-Zähler-Quelle (Frontend vs. Backend), Transition-Methode, Kontrast von `--text-muted` — als Prüfhinweise übergeben; meldet zudem, dass `docs/designsprache.md` im Arbeitsverzeichnis nicht existiert (siehe Dissens D6).

### [advocatus]
- **Auto-Stammpfad-Erkennung ist das eigentliche Sprengstoffthema** (nicht die Texte): `map_path_prefix` (emby_connector.py:80–87) fällt bei Nicht-Match **still auf 1:1 zurück** — ein falsches Präfix erzeugt keine Fehlermeldung, sondern stille Fehlmappings auf einem produktiven NAS.
- Fordert einen deterministischen Algorithmus mit vier getrennten Ergebniszuständen (0 Kandidaten / 1:1 / eindeutig / mehrdeutig), Segment-genaues Suffix-Matching (casefold nur fürs Matching, Original-Case in der Ausgabe), und **harte Überschreib-Verbote**: manuell gesetzte oder halb gefüllte Präfixfelder werden nie angefasst (Alex' Produktiv-Setting "/media" ↔ "/kino/media" ist manuell gesetzt); Berechnung im Backend, Persistierung nur über bestehenden `POST /api/settings` nach expliziter Bestätigung; Vorschau mit 2–3 Beispiel-Mappings + Warnung, wenn ein gemapptes Ziel unter keiner Emby-location liegt.
- **W2-Fix:** beide Hebel — (A) DNS-Skip nur bei identischer **kanonischer** URL (normalized_url-Vergleich gegen gespeicherten, nicht-leeren Wert) **plus** (B) Resolver-Timeout (eigener Thread mit `join(timeout)`, da `getaddrinfo` kein Timeout kennt); Whitelist-Prüfung bleibt bei echter Änderung vollständig intakt; kein DNS-Caching als Skip-Grund (TOCTOU-Falle); leer→leer bleibt DNS-frei.
- **Self-Signed:** warnt vor "nur ausblenden, Wert bleibt true" → stille TLS-Lockerung bei Rückkehr auf https; empfiehlt **deaktivieren + ausgrauen + Hinweis** statt Ausblenden und **kein Backend-Reset**; zusätzlich Save-Warnung bei `http://` + `true`.
- **Docker-Browser:** Start strikt bei `get_allowed_roots` + freundlich-Inline-Hinweis ("neuer Mount erst eintippen & speichern"); `/`-Top-Level-Anzeige nur als eng begrenzter, read-only Zusatz-Endpoint und erst nach Schließung einer **belegten, vorbestehenden Lücke**: `get_allowed_roots` (utils.py:300–345) hat **keine Sperre gegen `/`, `/config`, `/etc`** — es vertraut allein der settings.json.
- Rückwärtskompatibilität: IDs nicht ohne Not umbenennen (Tests pinnen sie); index.html↔nfo_editor.js-DOM-Fallback synchron halten; **kritischer Kipppunkt:** Theme-Auto-Save serialisiert `...currentSettings` — Präfix-Vorschlag und Self-Signed-Zustand dürfen dort nie ungefragt mitgeschrieben werden; Pending-Zähler nur on-demand (Lock + Datei-Read bei jedem Aufruf), nie im Polling-Loop; Cache-Buster-Bump Pflicht.

---

## 2. Konsens & konkreter Text-/UX-Vorschlag (je Bereich)

### 2.1 Sammlungs-Dialog `#collections-manage-dialog` — Richtung & Pending-Transparenz (W5)

**Konsens aller drei Rollen** (IDs bleiben; nur Labels/Status/Reihenfolge ändern):

- **Hierarchie:** `[Suchfeld] … [Bestehende aus Emby holen…] [An Emby senden <Badge>] [+ Neue Sammlung]` — "+ Neue Sammlung" bleibt der einzige Primary-Button [produktberater][grafiker]; Import wird nachgeordnete Ghost-/Textaktion [grafiker], Sync bleibt handlungsführender Sekundär-Button mit Zähler-Badge [grafiker].
- **Wörtliche Texte** (Verschmelzung PB+GF; finaler Wortlaut ist Alex-Entscheidung, siehe (a) A3):
  - Sync-Button aktiv: **"An Emby senden (3)"** [produktberater]; bei 0: **"An Emby senden"** ohne "(0)" [produktberater] bzw. Ruhezustand **"✓ Mit Emby aktuell"** [grafiker] — Variante ist (a)-Entscheidung A6.
  - Import-Button: **"Bestehende aus Emby holen…"** (Ellipsis bleibt, da Folgedialog) [produktberater]; GF-Variante "Import aus Emby…" verworfen zugunsten der ROADMAP-näheren Formulierung.
  - Kontextzeile unter der Toolbar (1 Satz): **"Neue oder geänderte Sammlungen werden an Emby übertragen; Emby-Sammlungen werden nicht automatisch überschrieben."** [produktberater]
  - Import-Dialog-Hinweis (1 Satz): **"Einmalig: Ausgewählte Emby-Sammlungen werden hierher übernommen. Danach kannst du sie hier weiter pflegen."** [produktberater]
  - Emby deaktiviert: beide Emby-Buttons `disabled` + `title="Emby-Anbindung in den Einstellungen aktivieren"` — **nicht** ausblenden [produktberater][grafiker].
- **Zählerquelle (W5):** gehandelt wird die Anzahl offener Einträge aus `data/emby_pending.json` (`list_pending_entries()`, emby_pending.py:121) — **nicht** nur lokal im Frontend gezählte `sync_state`-Profile, denn Einträge sind pro Operation dedupliziert und können pro Profil mehrere betreffen; das Faktenpaket belegt, dass GET /api/collections (system_api.py:1199–1214) bisher **keinen** Zähler liefert. GFs "Option A: Frontend zählt `!synced`" ist damit nur Näherung — Bauplan entscheidet zwischen On-demand-Zähler im bestehenden Collections-Laden vs. separatem Count (advocatus: on-demand, nie Polling, Zirkelimport collections↔emby_pending prüfen).
- **Layout/Icons:** Badge nur bei N>0; bestehende `refresh-cw`/`download`-Inline-SVGs (Lucide, ISC) möglich, kein neuer Icon-Set [grafiker].

### 2.2 Emby-Block `#settings-emby-block` — Auto-Pfad, http-Entschlackung, W2

**Auto-Stammpfad-Erkennung (Konsens-Algorithmus, maßgeblich [advocatus], UX-Rahmen [produktberater][grafiker]):**
1. Nach erfolgreichem `POST /api/collections/emby/test` rechnet das **Backend** (deterministisch, testbar) aus lokalen `nas_root` + `sync_categories`-Unterordnern und Embys `locations` (VirtualFolders) einen Kandidaten: normalisieren (`\`→`/`, `//`→`/`, Trailing-Slash, case-erhaltend) → **Segment-genauer** Suffix-Vergleich (casefold nur fürs Matching) → längster gemeinsamer Präfix aller Treffer-Paare.
2. Vier Ergebniszustände: **0 Kandidaten** ("Pfade nicht vergleichbar — Emby läuft evtl. auf einem anderen Rechner") · **1:1 identisch** (Präfixe bleiben leer, "keine Ersetzung nötig") · **eindeutig** (Vorschlag `/media` ↔ `/kino/media`) · **mehrdeutig** (z. B. Multi-Volume `/volume1` + `/volume2` → kein Vorschlag, "mehrere Speicherorte — bitte manuell konfigurieren"; das Ein-Paar-Modell kann das prinzipiell nicht abbilden — nicht raten).
3. **Überschreib-Verbote (Konsens, hart):** Sind beide Präfixfelder leer, darf **vorbelegt** werden (UI-Feld, nicht persistiert); ist mindestens ein Feld gefüllt (auch halb gefüllt), wird **nie** automatisch geändert — stattdessen Hinweis "Präfix-Einstellungen sind teilweise gesetzt — bitte manuell prüfen" [advocatus]. Persistiert wird ausschließlich über den bestehenden Speichern-Klick/`POST /api/settings`; der Vorschlag lebt **nie** im Theme-Auto-Save-Payload [advocatus].
4. **Bestätigungs-UX (Konsens):** ruhige einzeilige Bestätigung im Testergebnis **"Bibliotheks-Ordner automatisch erkannt: /media ↔ /kino/media"** + Link **"Details anpassen"** (öffnet bestehendes Paths-Panel, aria-expanded bleibt) — kein aufgedrängtes Panel bei eindeutigem Treffer [produktberater][grafiker]; Vorschau von 2–3 Beispiel-Mappings + Warnung, wenn ein gemapptes Ziel unter keiner Emby-location liegt [advocatus]; Locations als ruhige Zuordnungskarten statt roher `<code>`-Liste, Button "Als Emby-Pfad übernehmen" → "Details anpassen" [grafiker]. Bei 0/mehrdeutig: Panel öffnen + "Pfade manuell zuordnen" [produktberater].

**http:// ↔ Self-Signed:** echter Dissens (D1 unten). Gemeinsamer Kern: kein Schema-/Key-Bruch, kein stiller Wert-Reset; die Checkbox soll bei `http://` nicht als handlungsrelevant erscheinen.

**W2 (DNS-Kopplung, Konsens [advocatus] + #113-Rückkanal):**
- **Beide Hebel kombinieren:** (A) `resolve_and_validate_ips` nur ausführen, wenn die **kanonisch normalisierte** (`validate_emby_url.normalized_url`) URL sich vom gespeicherten, nicht-leeren Wert unterscheidet — Erstkonfiguration zählt als geändert; leer→leer bleibt DNS-frei (bestehendes Verhalten system_api.py:136–137 bleibt). **Plus** (B) Timeout für den `getaddrinfo`-Block (eigener Worker-Thread mit `join(timeout)` o. ä. — `socket.setdefaulttimeout` wirkt dort nicht), damit auch eine echte URL-Änderung bei schlafendem NAS nicht endlos blockiert.
- Die LAN-/Tailscale-Whitelist (FP2-F2) bleibt bei jeder tatsächlich ausgeführten Prüfung vollständig aktiv; keine DNS-Ergebnis-Caches als Skip-Grund; Skip-Invariante ("Skip setzt valide gespeicherte URL voraus") dokumentieren; Lost-Update bei zwei Tabs nur als Notiz [advocatus].

**Entschlackung (Konsens PB+GF):**
- URL-Hint Z.1356 → **"Nutze die Adresse deines NAS im Heimnetz, z. B. `http://192.168.178.10:8096`"** [produktberater]; Docker-/localhost-Theorie und .env-Erwähnungen raus aus dem Dauer-UI.
- API-Key-Helfer Z.1361 → natives, eingeklapptes **`<details>` "Wo finde ich Adresse & Schlüssel?"** mit 2–3 Schritten (Emby-Dashboard → Erweitert → API-Schlüssel → neuer Schlüssel → hier einfügen) [produktberater][grafiker]; gezielte Klartext-Fehlermeldung erst bei echter Fehleingabe (localhost/Internet-Adresse) statt Vorab-Belehrung [Dossier].
- Ein-/Ausblend-Technik: sanft, ohne Layout-Sprung, `display:none`-Elemente bleiben DOM-seitig kontrolliert (Prüfhinweis (b) B8); alle bestehenden IDs bleiben.

### 2.3 "Speicher & Sync" `#settings-tab-sync` — Alltagslabels & Docker-Ordner-Browser

**Konsens-Texte (runtime-abhängig via `window.AppCapabilities`; finale Details (a)-frei, da rein umsetzbar):**
- Einleitung Z.1311: "Mountpfad auf dem Mac" streichen; Docker: **"jeder Speicherorte besitzt einen Namen, einen Ordner in der App (z. B. `/media`) und optional einen Cloud-Zugang (rclone)"**; Desktop: Mac-Formulierung behalten [produktberater][grafiker].
- Karten-Label app.js:8393: Docker → **"Ordner in der App (NAS-Pfad):"** mit Placeholder **"z. B. /media"**; desktop → Mac-Label mit `/Volumes/…` [produktberater]. (GFs pauschales "Mountpfad auf dem Mac:" ist nur die Desktop-Variante — siehe D4.)
- pcloud-Karte: Typ-Badge **"Cloud via rclone"** + Sublabel **"lokaler Ordner + Cloud-Zugang"**; rclone-Feld **"Cloud-Zugang (rclone), z. B. `pcloud:`"** mit 1-Satz-Hilfe und bestehendem `#link-rclone-setup` [grafiker][produktberater].
- Orange Warnbox Z.1320–1322 → **ruhiger Inline-Hinweis** (info-Icon statt alert-triangle, `var(--text-muted)` auf `var(--bg-surface)`, kein Orange) mit Klickpfad **"Ordner im NAS auswählen →"** (öffnet Web-Ordner-Browser) [grafiker]; [produktberater] als Alternative aufklappbar — Verschmelzung: ruhiger Hinweis, Detailtiefe optional einklappbar; kein blockierendes Element.
- **Docker-Browse:** `alert()` (app.js:8452) ersatzlos streichen; Speicherziel- und (über `bindBrowse` laufende) Inbox/Outbox/NAS/pcloud-Buttons nutzen unter Docker denselben **Web-Ordner-Browser** `openFolderPicker(multiRoot)` wie bereits die Import-Quellen (app.js:8935–8946) [produktberater][grafiker][advocatus].
- **Sicherheitskern (Konsens-Linie [advocatus], von PB/GF mitgetragen):** Der Picker zeigt ausschließlich die bereits freigegebenen Wurzeln aus `get_allowed_roots()` (settings.json-geleitet); `is_path_allowed` wird **nicht** aufgeweicht, `/` und `/config` nie erreichbar. Für einen noch nicht gespeicherten neuen Mount: freundlicher Inline-Hinweis im Picker **"Zeigt bereits freigegebene Ordner. Einen neuen Container-Ordner (z. B. `/downloads`) einmalig eintippen und speichern — danach ist er hier wählbar."** Ein Top-Level-Listen-Endpoint ist nur als eng begrenzter, read-only Zusatz nach Schließung der deny_roots-Lücke vertretbar und **nicht** Teil des MVP (Dissens D5, Entscheidung (a) A5).

---

## 3. Dissens-Dokumentation (ungeglättet)

**D1 — Self-Signed-Checkbox bei `http://` (echt, ungelöst → Alex):**
- [produktberater] + [grafiker]: **ausblenden** (nur bei https:// sichtbar; Wert im Persistenz-Objekt nicht anfassen).
- [advocatus]: **nicht ausblenden, sondern deaktivieren + ausgrauen** mit Hinweis "nur für https relevant" — Begründung: ein ausgeblendeter, aber persistenter Wert `true` wird bei Rückkehr auf https **still reaktiviert** (unbemerkte TLS-Lockerung), und die Theme-Auto-Save-Serialisierung bei fehlendem DOM-Element ist unklar (stiller Reset möglich).
- Advocatus' Warnung wiegt sicherheitsrelevant; Empfehlung der Synthese ist D1-Vorschlag von [advocatus] (siehe Executive Recommendation), Entscheidung bleibt bei Alex (a A2).

**D2 — Auto-Vorbelegung vs. nur Vorschlag (weich, auflösbar):**
- [produktberater] (und ROADMAP-Text "vorbelegen"): Felder nach Eindeutigkeits-Treffer direkt befüllen + Bestätigung.
- [grafiker]: "Nur Vorschlag — Auto-Fill wäre überraschend"; [advocatus]: niemals persistieren ohne Bestätigung, Vorbelegen nur wenn beide Felder leer.
- Auflösungsvorschlag: **UI-seitiges Vorbelegen der leeren Felder (nicht gespeichert) + sichtbare Bestätigung + "Details anpassen"**; Persistierung nur über Speichern-Klick. Verbleibender Rest: ob Vorbelegen auch bei halb gefüllten Feldern verboten bleibt — ja, als harte Regel übernommen [advocatus].

**D3 — Button-Wortlaut & Ruhezustand (kosmetisch, Doku-Pflicht):**
- Sync: "An Emby senden (3)" [produktberater] vs. "Mit Emby abgleichen" + Badge [grafiker]; Import: "Bestehende aus Emby holen…" [produktberater/ROADMAP] vs. "Import aus Emby…" [grafiker]. Synthese folgt der ROADMAP-näheren, richtungsklaren Variante; [grafiker]'s Badge-Mechanik wird übernommen.
- Ruhezustand "✓ Mit Emby aktuell": [grafiker] will ihn als Button-Zustand; [produktberater] lehnt Polling-abhängige Badges als Bloat ab. Kompromisslinie: Status **nur aus dem beim Dialog-Öffnen geholten Zähler** ableiten (kein Intervall) — Umsetzungsvorbehalt (b B6).

**D4 — Mac-Label unter Docker (Redaktionskorrektur des Hosts an grafikers Rohoutput):**
- [grafiker] schlug pauschal "Mountpfad auf dem Mac:" als Kürzung vor und ein NAS-Sublabel "Lokaler Mount auf dem Mac" — das widerspricht dem Zielbild (kein Mac-Jargon im Docker-Betrieb). Korrigiert in §2.3: Mac-Formulierungen nur in der Desktop-Variante. [grafiker] hatte die Runtime-Abhängigkeit selbst gefordert ("umgebungsabhängige Labels") — die Detailtexte waren dazu inkonsistent.
- Ebenso korrigiert: [grafiker]'s offene Frage 4 ("Warum ist openFolderPicker unter Docker deaktiviert?") beruhte auf falscher Prämisse — der Picker ist unter Docker verfügbar und wird bei Import-Quellen bereits genutzt; nur `renderStorageTargets`/`bindBrowse` riefen nie auf ihn zu (belegt app.js:8935–8946 vs. 8443–8453, 9724–9750).

**D5 — Picker-Erweiterung für neue Mounts:**
- [advocatus] öffnet optional (b) einen read-only Top-Level-Endpoint; [produktberater]/[grafiker] wollen primär "Picker überall + Hinweis". Konsens-MVP = (a) strikt + Hinweis; (b) nur nach deny_roots-Schließung und als eigener ROADMAP-Kandidat, nicht still in #116 mischen.

**D6 — Fehlende Vorlage:** `docs/designsprache.md` existiert im Arbeitsverzeichnis nicht (von [grafiker] gemeldet; Regelkonform nicht außerhalb gesucht). Alle Designempfehlungen stützen sich auf Faktenpaket + Test-Invarianten; Nachreichung der Designsprache wäre für Abweichungsbegründungen nötig — als Merkposten.

**D7 — Scope-Fallback (kein Dissens, aber dokumentierte Bedingung):** [produktberater] empfiehlt, die Auto-Erkennung zugunsten der reinen UI-Verbesserungen zu verschieben, falls die Backend-Prüfung unverhältnismäßig ausfällt; [advocatus] sieht sie als potenziell riskantestes Teilfeature. Das entscheidet sich über Prüfauftrag (b B1) — Ergebnis vor Bauplan einholen.

**Festgehaltene Restrisiken (nicht glattgebügelt):**
- Stilles 1:1-Fallback von `map_path_prefix` bei falschem/fehlendem Präfix bleibt als Backend-Eigenschaft bestehen; #116 kann nur die UI-Seite absichern (Vorschau/Warnung) — Restrisiko dokumentieren.
- Lost-Update bei zwei offenen Settings-Tabs (kein ETag) — Notiz, kein Blocker [advocatus].
- Vorbestehende deny_roots-Lücke in `get_allowed_roots` wird von #116 berührt, aber nicht automatisch behoben — entweder Mitnahme-Härtung oder expliziter ROADMAP-Eintrag (a A5 / b B2).

---

## 4. Offene Fragen & Prüfhinweise für den Bauplan

### (a) Richtungs- & Entscheidungsfragen an Alex

**A1 — Zähler-Feinheit:** Reicht der globale Mengenzähler ("3 offen"), oder willst du pro Sammlung sehen, was ansteht?
→ **Empfehlung: nur global** ([produktberater]: "du willst wissen *ob* was zu tun ist, nicht *was genau*"; pro-Sammlung überlädt bei >20 Profilen). Trade-off: Details bleiben im Pending-Store unsichtbar.

**A2 — Self-Signed-Checkbox bei http:// (Dissens D1):** ausblenden ([produktberater][grafiker]) oder deaktiviert+grau mit Hinweis stehen lassen ([advocatus])?
→ **Empfehlung: deaktiviert + grau + Hinweis** ([advocatus]' Begründung: verhindert sowohl stillen Wert-Reset als auch unbemerkte Reaktivierung der TLS-Lockerung bei Rückkehr auf https). Trade-off: minimal mehr Sichtelemente.

**A3 — Finale Button-Wortlautungen:** Vorschlag aus §2.1 ("An Emby senden (3)" / "Bestehende aus Emby holen…" / "+ Neue Sammlung").
→ **Empfehlung: wie vorgeschlagen** (ROADMAP-Formulierungen, Richtung in ≤2 s lesbar). Trade-off: längere Labels; Entscheidung ist reine Kosmetik, jederzeit änderbar.

**A4 — Ruhezustand "✓ Mit Emby aktuell" bei 0 offenen Änderungen:** mitnehmen (statusbasiert, ohne Polling) oder Button einfach ohne Zähler lassen?
→ **Empfehlung: mitnehmen** (beruhigend, genau dein W5-Ziel; [grafiker]-Mechanik, [produktberater]-Polling-Vorbehalt durch On-demand-Abruf umgangen). Trade-off: Status ist nur so frisch wie das letzte Öffnen des Dialogs.

**A5 — Docker-Picker für neue Mounts:** MVP = nur freigegebene Ordner + freundlicher Hinweis (Consensus), oder zusätzlich die eng begrenzte Top-Level-Vorschlagsliste ([advocatus] Option b, erst nach deny_roots-Härtung)?
→ **Empfehlung: MVP-Hinweis jetzt; Top-Level-Idee als ROADMAP-Kandidat** (Sicherheit vor Komfort; Reversibilität hoch). Trade-off: neuen Mount musst du einmal eintippen + speichern.

**A6 — Scope-Fallback (D7):** Falls der Host beim Bauplan erkennt, dass die Auto-Pfad-Erkennung unverhältnismäßig groß wird: zuerst nur Texte/UX ohne Erkennung bauen und Erkennung als eigenen Punkt parken — dieses Vorgehen jetzt schon als Fallback autorisieren?
→ **Empfehlung: ja, Fallback autorisieren** (entscheidet sich nach (b B1); schützt vor einem überdimensionierten Misch-PR).

### (b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code

**B1 (höchste Priorität):** Verhalten des Sync bei **nicht existierendem gemapptem Emby-Pfad** verifizieren (emby_connector.py — `assign_items`/`sync_collection`-Pfade): legt Emby tote Collection an, landet der Fehler in `pending` mit `last_error`, oder gibt es einen Pfad, der **lokale Profile löscht/entkoppelt**? Ergebnis bestimmt, ob die Auto-Erkennung ohne zusätzliche Dry-run-Härtung (Vorschau + "Ziel nicht unter Emby-location"-Warnung) überhaupt releasefähig ist [advocatus 1.7].
**B2:** Existiert irgendeine Validierung, die `nas_root`/`inbox_dir`/`outbox_dir`/`storage_targets[].root_path` beim Speichern gegen `/`, `/config`, `/etc` o. ä. (auch via Symlink) sperren? Falls nein: deny_roots-Härtung in `get_allowed_roots` (utils.py:300–345) als festen Bauplan-Punkt setzen — `is_path_allowed` selbst bleibt unverändert [advocatus 4.2].
**B3:** Theme-Auto-Save (app.js:765–831) nachvollziehen: welche Keys enthält `...currentSettings` exakt; was passiert mit `emby_allow_self_signed` und den Präfix-Feldern, wenn die Checkbox im DOM fehlt/deaktiviert ist; gibt es einen Ausschlussmechanismus — und sicherstellen, dass ein Auto-Erkennungs-Vorschlag **nie** in diesen Payload gelangt [advocatus 3.2/5].
**B4:** Prüfen, ob das Projekt bereits ein Resolver-/Thread-Timeout-Muster hat (z. B. in Metadaten-Modulen), das der W2-Option B (getaddrinfo-Timeout) wiederverwendet werden kann; `socket.setdefaulttimeout` wirkt auf `getaddrinfo` nicht [advocatus 6.1.1].
**B5:** `validate_emby_url`-Kanten verifizieren (Hostname ohne Port, Trailing-Dot, IDN, IPv6-Literal, Kurz-/Oktal-Notation) und `health_check`-Timeouts (4 s/12 s) gegen schlafenden Emby-Host — der Test-Endpunkt darf bei TCP-Hang nicht länger blockieren als die bestehenden Timeouts [advocatus 6.1.2/3].
**B6:** Pending-Zählerweg wählen: existiert schon ein Count-Zugang? `list_pending_entries()` nur on-demand beim Dialog-Öffnen nutzen (Lock + JSON-Read pro Aufruf!), Zirkelimport collections↔emby_pending prüfen; Dedupe/Cap-Verhalten (MAX_PENDING_ENTRIES) im Zähler korrekt spiegeln [advocatus 5/6.2, produktberater 2].
**B7:** Bestätigen, dass **keine** bestehende Backend-Funktion locations↔Kategorie-Ordner abgleicht (grep des Hosts fand nur `map_path_prefix`; Test-Endpoint liefert nur `data.locations`) — der Erkennungs-Matcher ist neu zu bauen; Frontend-Runtime-Erkennung ist vorhanden (`window.AppCapabilities.runtime === "docker"`, `capabilities.open_local_folder = not is_docker`, utils.py:291) — keine neue API nötig [produktberater 3/5, Host-Verifikation].
**B8:** index.html↔nfo_editor.js-DOM-Fallback (1695–1727) bei jeder Markup-Änderung synchron halten; Triggerbedingung des Fallbacks verifizieren; alle von den Frontend-Tests gepinsten IDs beibehalten (neue Elemente unter neuen IDs); Cache-Buster-Bump + Konvention der `?v=`-Tests prüfen; bestehende <details>/Transition-Pattern im CSS aufgreifen und `--text-muted`-Kontrast ≥ 4,5:1 gegen `--bg-surface` in allen 5 Themes nachrechnen (nur #hex, kein oklch/color-mix im Sammlungs-Abschnitt) [advocatus 5, grafiker].
**B9:** Picker-Konsistenzen: `getConfiguredPickerRoots`/`isBrowsableStorageTarget` gegen `get_allowed_roots` (gleiche Quellen?), `loadFolderPickerDir`-Fallback bei Pfad außerhalb aller Roots (darf nie `/` werden), `bindBrowse`-Aufrufe unter Docker (erreicht `/api/browse-folder` dort wirklich nie?), Auth-Status von `/api/list-subfolders` [advocatus 4.4/6.1.4/5/7, 6.2].
**B8-Ergänzung (Achtungsregel fürs UI):** Beim Ein-/Ausblenden der Self-Signed-Zeile auf Layout-Sprünge und Tastatur-/Screenreader-Reihenfolge achten; Statusmeldungen in `role="status"`/`aria-live="polite"`; keine `window.alert()`-Popups für Hinweise [grafiker, Dossier].

---

## 5. Lizenz- & Referenzhinweis (Compliance)

- **0 neue Abhängigkeiten** — bestätigt wie im Dossier (`marktrecherche.md` Z. 38–40): kein Dritt-Code, keine neuen Icons (bestehende Inline-Lucide-SVGs, ISC-Lizenz), keine fremden Assets/Screenshots.
- Referenz-Produkte (Sonarr/Radarr/Jellyfin, GitHub/Notion/Obsidian, Stripe/Vercel/Cloudflare, Synology/TrueNAS/Portainer) dienten den Rollen **nur als Muster-Inspiration** für Richtungs-Framing, Progressive Disclosure und Badge-Mechanik; nichts wurde kopiert. Mobbin war ohne Abo nicht abrufbar (einmaliger Check, kein Retry).
- Keine unklaren Lizenzen aufgetreten; keine Lizenz-Blocker.

---

## 6. Executive Recommendation

**Empfehlung:** #116 als **einen** zusammenhängenden UX-Bauplan umsetzen — drei Bereiche, klare Table-Stakes-Linie: (1) Sammlungs-Dialog mit Richtungssprache + Pending-Zähler (löst W5), (2) Emby-Block mit deterministischer Backend-Auto-Erkennung als **nicht-persistierten Vorschlag** mit Bestätigung + W2-Fix aus Skip-bei-unveränderter-kanonischer-URL **und** Resolver-Timeout (löst W2), (3) "Speicher & Sync" mit runtime-abhängigen Labels, ruhigem Docker-Hinweis und Web-Ordner-Browser statt `alert()` — Picker strikt auf `get_allowed_roots` belassen.
**Kurzbegründung:** Alle Rollen konvergieren bei Nutzen und Machbarkeit; die einzigen substanziellen Risiken (stilles Fehlmapping, deny_roots-Lücke, Auto-Save-Serialisierung) sind durch die advocacy-Konserven (Vorschau+Bestätigung, nie überschreiben, On-demand-Zähler) beherrschbar und im Bauplan prüfbar.
**Wichtigster Trade-off:** Der sicherste Weg (Vorschlag + explizite Bestätigung statt Auto-Fill/Auto-Save) kostet einen Klick mehr — bewusst in Kauf genommen auf einem produktiven NAS.
**Risiko/Reversibilität:** UI-Texte jederzeit reversibel; die Präfix-/W2-Logik berührt Sync-Pfadzuordnung und Settings-Persistenz — deshalb B1/B2/B3 **vor** Bauplan-Freigabe klären; Fallback A6 (UI zuerst, Erkennung nachrangig) bleibt autorisierbar.
**Alex-Entscheidungen:** A1–A6 oben; keine davon blockiert den Start der Code-Verifikation (b).
**Menschlicher Engpass:** KI-Umsetzung schnell; Engpässe sind dein Review des Bauplans und der Live-Handtest auf dem NAS (Theme-Wechsel bei schlafendem NAS, http→https→http-Zyklus, Picker mit frischem Mount, Zähler nach echten Pending-Einträgen).
**Nächster Schritt:** Host-Agent klärt (b) B1–B3 am echten Code, schreibt daraus den technischen Bauplan (mit `Erlaubte Dateien`) und legt dir A1–A6 zur Entscheidung vor. Diese Synthese ersetzt kein briefing.md und trifft keine Entscheidungen für dich.

*Hinweis: Dieser Lauf hat keine Git-Schreiboperation vorgeschlagen — Git-Zustand (`git status --short --branch`) wurde nicht geliefert; für Commits/PR gilt der harte main-Stop und deine Einzel-Freigabe.*
