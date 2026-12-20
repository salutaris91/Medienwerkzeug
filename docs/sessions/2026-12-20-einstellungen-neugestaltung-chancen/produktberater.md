# [produktberater] — Rohoutput Chancen-Rückkanal 2026-12-20

**Kontext:** Beratender Produkt-Rückkanal auf dem verifizierten Gate-A2-Ergebnis (E1–E3 APPROVED, 637 Backend- + 418 Frontend-Tests grün, 205 WCAG-AA-Kontrastchecks grün). Primärkontext ist das Faktenpaket; ergänzend gelesen: `docs/sessions/2026-12-19-einstellungen-neugestaltung-beratung/synthese.md` und `briefing.md` (gezielt, um die Delta-Linie „Beratung → gebaut" nachzuvollziehen). Keine Repository-Crawling-Touren, keine Code-Annahmen jenseits der belegten Fakten.

---

## 1. Stolpersteine für Alltag & Handtest

### 1.1 Drei-Klassen-Speichern — kognitive Last

Das Faktenpaket beschreibt zwei Klassen (Sofort-Speichern Theme/Passwort vs. Speicherleiste für den Rest). De-facto sind es **drei Modi**, die Alex im Kopf behalten muss:

| Modus | Felder | Verhalten |
|---|---|---|
| Sofort-Speichern | Farbthema, LAN-Passwort | Speichert bei Aktion, `✓ Gespeichert`-Inline-Status |
| Speicherleiste | Alles andere (Ordner, Keys, Sync, …) | `Verwerfen` oder `Einstellungen speichern` |
| Nativ-Dialog | Neustart, Papierkorb-Aktionen | `<dialog>` mit Bestätigung |

**Handtest-Szenario A — „Theme-Wechsel mit offenen Entwürfen":**
1. Alex wechselt in *Verarbeitung & Ansicht* das Farbtheme → `✓ Gespeichert` erscheint.
2. Er wechselt zu *Dienste & Verbindungen*, tippt einen neuen TMDb-Key ein, speichert **nicht**.
3. Er wechselt zurück zu *Ordner & Bibliothek*, ändert einen NAS-Pfad.
4. Er klickt *Verwerfen* in der Speicherleiste.
5. **Erwartung:** TMDb-Key und NAS-Pfad sind auf den Stand vor Schritt 2/4 zurückgesetzt; das Theme (Schritt 1) bleibt beim neuen Wert, weil es bereits gespeichert wurde.
6. **Wenn nicht:** Das `savedSettingsSnapshot` müsste nach dem Theme-Auto-Save auch das Theme mitgeschrieben haben — laut Bauplan (E2-AK2.1) tut es das (`savedSettingsSnapshot.app_theme = newTheme`). **Am Handtest prüfen**, ob der Snapshot wirklich nur das Theme aktualisiert und nicht versehentlich den ganzen Snapshot überschreibt.

**Handtest-Szenario B — „Speichern mit Fehler in einem anderen Feld":**
1. Alex ändert in *Ordner & Bibliothek* einen NAS-Pfad auf einen verbotenen Pfad (z. B. `/config/rclone/rclone.conf`).
2. Er ändert gleichzeitig in *Dienste & Verbindungen* den TMDb-Key (gültig).
3. Er klickt *Einstellungen speichern*.
4. **Erwartung:** Backend lehnt ab (`field_feedback` mit `field`-Info), UI wechselt automatisch auf den betroffenen Reiter (*Ordner & Bibliothek*), fokussiert das Pfad-Feld, zeigt die Fehlermeldung inline. Der TMDb-Key ist **nicht** gespeichert (atomarer POST — alles oder nichts).
5. **Wenn nicht:** Der atomare POST ist nicht wirklich atomar, oder das `field_feedback`-Routing funktioniert nicht. **Kritischer Handtest** — denn laut Bauplan (E1-AK2.3) gewinnt bei gleichzeitigem `storage_targets` + `nas_root` der Master, und bei JSON-Schreibfehler rollt das `.env`-Rollback die Keys zurück. Aber: Wenn das Backend den verbotenen Pfad **vor** dem `.env`-Schreiben ablehnt, ist das Rollback irrelevant. Die Reihenfolge im Backend ist hier entscheidend — **zu prüfen**, ob `update_settings(mutate)` die Pfadprüfung vor oder nach dem `.env`-Save macht.

### 1.2 Zone 1 vs. Zone 2 — begriffliche Schärfe

Zone 1 (*„Wo arbeitet das Medienwerkzeug?"*) zeigt Docker-Mounts. Zone 2 (*„Wo liegen deine fertigen Filme & Serien?"*) zeigt Speicherziele. Die begriffliche Unterscheidung ist fachlich korrekt (Container-Sicht vs. Bibliotheks-Sicht), aber für den Alltag ist die Frage: **Versteht Alex den Unterschied beim ersten Blick?**

**Handtest-Szenario C — „Als Bibliothek übernehmen":**
1. Alex sieht in Zone 1 die Docker-Mount-Karte `/media` mit Unterordner-Chips `Filme`, `Serien`.
2. Er klickt *„Als Bibliothek übernehmen"*.
3. **Erwartung unklar:** Erzeugt das ein neues Speicherziel in Zone 2? Ersetzt es das bestehende NAS-Ziel? Wird ein Dialog geöffnet, der nach dem Typ fragt?
4. **Dieser Button ist der kritischste UI-Akteur der Zone 1** — seine Aktion muss vor dem Klick erklärt werden (Tooltip oder Bestätigungs-Dialog mit Klartext: *„Erstellt ein neues NAS-Speicherziel mit dem Pfad /media"*) und nach dem Klick sichtbar in Zone 2 landen.
5. **Zu prüfen im Handtest:** Was passiert, wenn bereits ein NAS-Ziel mit demselben Pfad existiert? Duplikat-Fehler oder intelligente Erkennung?

### 1.3 `hidden="until-found"` + `beforematch` — Browser-Realität

Der Bauplan setzt `hidden="until-found"` und das `beforematch`-Event für Cmd+F ein. Das ist ein modernes Feature:

- Chrome 102+ (Mai 2022) ✓
- Firefox 133+ (Dezember 2025) ✓
- Safari 18.4+ (März 2025) ✓

**Handtest-Szenario D — „Cmd+F auf dem NAS-Browser":**
1. Alex öffnet die Einstellungen auf dem NAS-Browser (welcher Browser? Safari auf iPad? Chrome auf dem Mac im Heimnetz?).
2. Er sucht mit Cmd+F nach *„Papierkorb"*.
3. **Erwartung:** Der Reiter *System & Schutz* wird automatisch aktiviert, das Suchwort hervorgehoben.
4. **Wenn nicht:** Älterer Browser ohne `hidden="until-found"`-Support → die inaktiven Reiter sind per `hidden` attribut versteckt und Cmd+F findet den Text nicht. **Fallback-Verhalten zu prüfen:** Gibt es einen JS-Fallback für Browser ohne `beforematch`-Support? Laut Bauplan (E2-AK1.3) schaltet ein `beforematch`-Event den Reiter um — aber wenn das Event nie feuert, passiert nichts. **Das ist ein Stolperstein, wenn Alex von einem älteren iPad oder einem älteren Safari auf dem Mac zugreift.**

### 1.4 Onboarding-Schritte 4 & 5 — Ordner-Wähler im Overlay

**Handtest-Szenario E — „Onboarding Schritt 4 unter Docker":**
1. Alex startet das Onboarding neu (oder frisch).
2. In Schritt 4 (*NAS-Pfad*) klickt er *„Ordner wählen"*.
3. **Erwartung:** Der `#modal-folder-picker` öffnet sich **über** dem Onboarding-Overlay (z-index `1000010 > 1000000`), zeigt die Docker-Mount-Wurzeln als klickbare Chips, und Alex kann sich zu `/media/Filme` durchklicken.
4. **Wenn nicht:** Der Picker öffnet sich hinter dem Overlay, oder die Docker-Mount-Wurzeln sind leer (weil der Prefetch in `loadSettings()` noch nicht gelaufen ist). Laut Bauplan (E3-AK1.2) wird der Prefetch in `initOnboardingWizard()` / `loadCapabilities()` ausgelöst — **zu prüfen**, ob der Prefetch abgeschlossen ist, bevor Alex den Button drücken kann (Race Condition bei langsamer API-Antwort).

### 1.5 Legacy-Alias-Router — alte Lesezeichen

**Handtest-Szenario F — „Alter Deep-Link":**
1. Alex hat ein Lesezeichen auf `#view-settings` mit `data-settings-tab="tab-notifications"` (alter Tab-Name).
2. **Erwartung:** Der Alias-Router leitet auf `tab-sync` (*Dienste & Verbindungen*) um.
3. **Zu prüfen:** Funktioniert das auch für die 3 bekannten `tab-sync`-Sprungmarken aus `app.js:6138, 14861, 14900, 15088`? Und was passiert mit `tab-docker-hardware` → `tab-security`? Laut Bauplan (E2-AK1.3) sind die Alias-Mappings implementiert — **Handtest mit echtem alten Lesezeichen** ist hier aussagekräftiger als jeder Unit-Test.

### 1.6 Zone 3 — unsichtbar ohne Emby

Zone 3 (*„Was sieht dein Medienserver?"*) erscheint nur bei `media_server === "emby" && emby_enabled`. Wenn Alex Jellyfin nutzt oder keinen Medienserver konfiguriert hat, ist Zone 3 komplett unsichtbar.

**Handtest-Szenario G — „Emby noch nicht eingerichtet":**
1. Alex hat in *Dienste & Verbindungen* den Medienserver auf *„Keiner"* stehen.
2. Er geht zu *Ordner & Bibliothek* und wundert sich, warum Zone 3 fehlt.
3. **Erwartung:** Entweder ein dezenter Hinweis (*„Sobald du einen Medienserver wählst, siehst du hier die Pfad-Übersetzung"*) oder die Zone ist bewusst still absent. **Zu prüfen:** Fehlt der Hinweis, könnte Alex denken, die Zone sei kaputt.

---

## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)

### 2.1 ⌘S / Strg+S als Speichern-Shortcut

**Nutzen:** Alex sitzt am Mac. ⌘S ist die universelle „Speichern"-Geste. Wenn er in den Einstellungen Änderungen gemacht hat und ⌘S drückt, erwartet er, dass die Speicherleiste auslöst.

**Aufwand:** Ein `keydown`-Listener auf `document` mit `e.metaKey && e.key === 's'` → `document.getElementById('btn-save-settings').click()` wenn die Speicherleiste sichtbar/dirty ist. **~5 Zeilen JS, kein Risiko, sofortiger Alltagsnutzen.**

**Bremse:** Darf nicht mit dem Theme-Sofort-Speichern kollidieren (⌘S soll keine Doppel-Speicherung auslösen, wenn gerade ein Auto-Save läuft).

### 2.2 Tab-Übergreifender Dirty-Hinweis

**Nutzen:** Wenn Alex in Reiter 2 Änderungen gemacht hat, aber gerade in Reiter 1 steht, sieht er die Speicherleiste — aber er weiß nicht mehr, *wo* die Änderungen liegen. Ein kleiner Badge/Punkt am Reiter-Tab (z. B. ein `•` neben dem Tab-Namen *Dienste & Verbindungen*) würde das sofort sichtbar machen.

**Aufwand:** CSS-Klasse `.settings-tab-has-dirty::after` + JS, das beim `input`-Event den betroffenen Tab markiert. **~15 Zeilen JS + 5 Zeilen CSS.**

**Bremse:** Muss beim `Verwerfen` und beim erfolgreichen Speichern wieder entfernt werden.

### 2.3 Tooltip auf „Als Bibliothek übernehmen" (Zone 1)

**Nutzen:** Der Button ist die folgenreichste Aktion der Zone 1 (siehe Stolperstein 1.2). Ein `title="Erstellt ein neues NAS-Speicherziel mit diesem Pfad"` (oder besser: ein visueller Tooltip beim Hover) kostet nichts und verhindert das „Was passiert da?"-Zögern.

**Aufwand:** `title`-Attribut oder bestehendes Tooltip-System. **1 Zeile HTML.**

---

## 3. Spätere Ausbaustufen (ROADMAP-Kandidaten)

### 3.1 Verbindungs-Testbuttons für TMDb / TVDb / Emby

**Nutzen:** Alex trägt einen API-Key ein und weiß nicht, ob er funktioniert. Aktuell muss er speichern, einen Film/Serie suchen und schauen, ob Metadaten kommen. Ein *„Schlüssel prüfen"-Button* neben jedem Key-Feld (→ `GET /api/system/test-tmdb-key` o. ä.) gibt sofortige Rückmeldung.

**Komplexität:** Backend-Endpoints existieren teilweise bereits (`handle_api_nas_test` in `system_api.py:595–626` ist ein ähnliches Muster). Für TMDb gibt es vermutlich bereits eine interne Prüfung. **Mittlerer Aufwand** (3 neue Endpoints + 3 Buttons + Toast-Feedback), aber **hoher Alltagsnutzen** — besonders nach einem Key-Rollover.

**Bremse:** TVDb hat ein anderes Auth-Protokoll als TMDb; Emby-Test braucht den Emby-Pfad. Nicht trivial zu verallgemeinern. MVP: nur TMDb zuerst (häufigster Fall).

### 3.2 Mount-Gesundheitsanzeige (periodisch)

**Nutzen:** Alex' NAS hat einen Docker-Mount `/media`. Wenn der Mount plötzlich weg ist (SMB-Verbindung getrennt, Unraid-Array offline), merkt Alex das erst, wenn ein Schreibvorgang fehlschlägt. Eine periodische Prüfung (alle 5 Minuten, im Backend) mit einem dezenten Warn-Banner in den Einstellungen (*„Laufwerk /media ist nicht mehr erreichbar"*) wäre ein Frühwarnsystem.

**Komplexität:** `discover_docker_media_roots()` existiert bereits mit 5s-TTL-Cache. Ein Hintergrund-Job, der alle 5 Minuten `access_state` prüft und bei Wechsel auf `unreadable` einen Flag setzt, ist machbar. Frontend zeigt den Flag als Banner. **Mittlerer Aufwand.**

**Bremse:** Für einen Einzelnutzer auf NAS+Mac ist das vielleicht Over-Engineering. Der Speicherplatz-Wächter (Reiter 3) macht bereits etwas Ähnliches für den freien Platz. **Lohnt das wirklich?** → Entscheidung davon abhängig, ob Alex in der Vergangenheit schon mal von verschwundenen Mounts überrascht wurde.

### 3.3 Einstellungen exportieren / importieren

**Nutzen:** Vor größeren Änderungen (z. B. Wechsel von NAS zu neuer Hardware) wäre ein JSON-Export der `settings.json` + `.env`-Keys (maskiert) als Backup nützlich. Und ein Import, um die Einstellungen auf einem neuen NAS wiederherzustellen.

**Komplexität:** `settings.json` ist bereits eine Datei; `.env`-Keys sind separat. Ein Export-Endpoint, der beides zusammenführt (API-Keys maskiert), und ein Import-Endpoint, der `merge_storage_targets` + `normalize_settings_model` nutzt, ist **mittlerer Aufwand**.

**Bremse:** Alex hat nur eine Instanz. Backup ist über die `data/`-Ordner-Sicherung trivial möglich. **Low-Priority** — nützlich, aber nicht dringend.

### 3.4 Emby-Bibliothek-Scan anstoßen

**Nutzen:** Wenn Alex in Zone 3 sieht, dass die Pfad-Übersetzung stimmt, wäre ein Button *„Emby-Bibliothek jetzt aktualisieren"* der logische nächste Schritt — statt manuell in Emby den Scan anzustoßen.

**Komplexität:** Emby hat eine Remote-API (`/Library/Refresh`). Ein Backend-Endpoint + Button ist **geringer Aufwand**, wenn die Emby-Integration bereits eine API-Verbindung hat.

**Bremse:** Nur relevant wenn Emby aktiv ist. Und: Ein Scan kann lange dauern — asynchrone Rückmeldung nötig. **Nice-to-have.**

---

## 4. Über den echten Nutzen hinaus gewachsen?

### 4.1 Die 3-Zonen-Landkarte ist dicht — aber dicht am Bedarf

Die 3 Zonen im Reiter *Ordner & Bibliothek* beantworten gemeinsam die Kernfrage aus der Beratung: *„Wo sitzt die App, wo sitzen die Filme, was sieht der Medienserver?"* Das ist **nicht** über den Nutzen hinaus gewachsen — es ist der Kern-Heiler, den alle drei Rollen in der Beratung identifiziert haben.

**Aber:** Zone 1 (Docker-Mounts mit `free_bytes`, `total_bytes`, `access_state`, bis 6 `sample_subfolders`, 5s-TTL-Cache, `/proc/self/mountinfo`-Parsing mit Oktal-Escape-Dekodierung) ist **infrastrukturell aufwendig** für das, was der Nutzer damit tut: einen Ordner auswählen. Die Information „freier Speicherplatz" und „Schreibstatus" sind nützlich, aber die `sample_subfolders` sind das eigentliche Gold — sie eliminieren das Henne-Ei-Problem. **Insgesamt angemessen, aber der Mountinfo-Parser ist die fragilste Komponente** (Kernel-ABI, FUSE-Sonderfälle, Unraid-SHFS, DSM-Bind-Mounts — alles im Bauplan bedacht, aber im echten NAS-Betrieb erst zu bewähren).

### 4.2 `normalize_settings_model` — notwendige Komplexität

Die Normalisierungsfunktion mit Resurrection-Bug-Schutz, Master-zu-Alt-Feld-Spiegelung, `copy.deepcopy`-Pflicht und `env_lock` ist **nicht** über den Nutzen hinaus gewachsen — sie ist der Preis für die Rollback-Sicherheit (NAS-Image-Rollback ist real, AGENTS.md-Deployment-Notiz). **Aber:** Die Komplexität liegt im Datenmodell, nicht im UI. Alex merkt davon nichts — außer wenn ein Bug in den Edge-Cases steckt. **Hier wäre ein gezieltes Review der `normalize_settings_model`-Edge-Cases sinnvoll** (nicht von mir, sondern im Gate-Review-Prozess).

### 4.3 Was im Alltag trotzdem noch händisch nervt

**Pfad-Eingabe für Cloud-Speicher:** Die `pcloud`-Karte hat laut Bauplan (E3-AK2.1) ein Ein-Feld-Layout mit `rclone_remote`. Aber die `rclone.conf` ist eine separate Datei, die Alex manuell pflegen muss. Die Einstellungen können den rclone-Remote-Namen validieren, aber nicht die rclone.conf bearbeiten. **Das bleibt ein manueller Schritt** — und der Link *„rclone einrichten"* (`#link-rclone-setup`) ist vermutlich nur eine Doku-Seite. **Zu prüfen:** Führt der Link zu einer hilfreichen Anleitung oder ins Leere?

**Kein „Zurücksetzen auf Standard" pro Feld:** Wenn Alex einen Wert verstellt hat und zum Default zurück will, muss er den Default-Wert kennen. Ein kleiner „↩"-Button pro Feld (oder zumindest pro Gruppe) wäre ein Komfortgewinn — ist aber im Bauplan nicht vorgesehen und **bewusst im MVP-Schnitt** (A8) enthalten.

---

## Offene Fragen & Unsicherheiten [produktberater]

1. **`beforematch`-Fallback:** Gibt es einen JS-Fallback für Browser ohne `hidden="until-found"`-Support? Wenn nicht, ist Cmd+F in älteren Browsern (Safari < 18.4, Firefox < 133) auf den aktiven Reiter beschränkt. **Im Handtest auf dem NAS-Browser prüfen** — welcher Browser wird primär genutzt?

2. **„Als Bibliothek übernehmen" — Aktion unklar:** Was genau tut der Button in Zone 1? Erzeugt er ein neues Speicherziel? Ersetzt er das bestehende? Öffnet er einen Dialog? **Im Handtest prüfen und sicherstellen, dass die Aktion vor dem Klick erklärt wird** (Tooltip oder Bestätigungs-Dialog).

3. **Atomarer POST — Reihenfolge Backend:** Wenn `update_settings(mutate)` die Pfadprüfung **nach** dem `.env`-Save macht, ist das `.env`-Rollback relevant. Wenn die Pfadprüfung **vor** dem `.env`-Save kommt, ist das Rollback irrelevant (aber der TMDb-Key ist dann auch nicht gespeichert). **Die Reihenfolge im Backend ist für das Fehlerverhalten entscheidend** — im Code prüfen.

4. **Onboarding-Prefetch Race Condition:** Der Prefetch von `GET /api/system/mounted-roots` läuft in `initOnboardingWizard()` / `loadCapabilities()`. Wenn Alex den *„Ordner wählen"*-Button in Schritt 4 **sofort** drückt (vor Abschluss des Prefetch), sind die Docker-Mount-Wurzeln möglicherweise noch leer. **Im Handtest prüfen:** Lädt der Picker nach, wenn die Antwort verspätet eintrifft? Oder ist der Button disabled, bis der Prefetch abgeschlossen ist?

5. **Zone 3 ohne Emby — Empty State:** Wenn kein Medienserver konfiguriert ist, fehlt Zone 3 komplett. **Zu prüfen:** Ist das verwirrend oder erwartbar? Ein dezenter Hinweis (*„Sobald du einen Medienserver wählst, siehst du hier die Pfad-Übersetzung"*) könnte die Lücke füllen — oder bewusst weggelassen werden, wenn die Zielgruppe (Alex) weiß, dass Zone 3 nur bei Emby relevant ist.

6. **Theme-Auto-Save + Speicherleiste — Snapshot-Konsistenz:** Laut Bauplan (E2-AK2.1) aktualisiert der Theme-Handler `savedSettingsSnapshot.app_theme = newTheme`. **Zu prüfen:** Wenn Alex das Theme ändert (auto-gespeichert), dann andere Felder ändert, dann *Verwerfen* klickt — sind die anderen Felder wirklich auf den Stand **nach** dem Theme-Save zurückgesetzt (nicht auf den Stand **vor** dem Theme-Save)? Der `savedSettingsSnapshot` müsste nach dem Theme-Auto-Save den neuen Theme-Wert enthalten, aber alle anderen Felder auf dem Stand des letzten manuellen Speicherns. **Das ist ein subtiler Edge-Case** — im Handtest mit expliziter Erwartung prüfen.

7. **Mountinfo-Parser — NAS-Realität:** Der Bauplan listet viele Edge-Cases auf (`\040`-Escapes, FUSE/SHFS, `/host_mnt`/`/grpcfs`, DSM-Bind-Mounts). **Im Handtest auf dem echten NAS prüfen**, ob die erkannten Mounts den Erwartungen entsprechen. Insbesondere: Werden Unraid-SHFS-Mounts (`fuse.shfs`) korrekt erkannt? Werden DSM-Bind-Mounts (`/volume1/...`) korrekt von System-Mounts unterschieden?

8. **`classify_storage_target` — Frontend/Backend-Symmetrie:** Laut Bauplan (E3-AK2.1) spiegelt `classifyStorageTarget()` in `app.js` exakt die Backend-Regel aus E1-AK2.1. **Zu prüfen:** Wenn die Regeln divergieren (z. B. nach einem späteren Backend-Update), klassifiziert das Frontend ein Ziel anders als das Backend → falsches Badge, falscher Ordner-Wähler-Status. **Ein gemeinsamer Test, der beide Implementierungen mit denselben Inputs füttert, wäre sinnvoll** (Backend `classify_storage_target` vs. Frontend `classifyStorageTarget`).

9. **Quick-Win-Priorität:** Von den drei Quick Wins (⌘S, Tab-Dirty-Badge, Tooltip) ist der **Tooltip** der risikoärmste (1 Zeile HTML) und der **⌘S-Shortcut** der nutzenstärkste. Das Tab-Dirty-Badge ist nützlich, aber erfordert mehr JS-Logik (welcher Tab hat Änderungen?). **Empfehlung:** Tooltip sofort, ⌘S als nächster kleiner PR, Tab-Dirty-Badge wenn sich Gelegenheit ergibt.

10. **Beratungs-Delta — was wurde anders gebaut als beraten?**
    - **Beraten (produktberater):** Einrichtungs-Assistent oben + 3 Reiter. **Gebaut:** 4 Reiter ohne Assistent. → Alex hat entschieden (A1, „ja alles wie empfohlen" — aber die Empfehlung war geteilt zwischen produktberater und grafiker; Alex hat den 4-Reiter-Schnitt gewählt, den beide Rollen abgelehnt hatten). **Das ist Fakt, nicht zu verhandeln.** Aus Produktsicht: Der 4-Reiter-Schnitt ist **funktional äquivalent** zum 5-Reiter-Vorschlag (nur „Verarbeitung" und „Ansicht" sind zusammengefasst), und die 3 Zonen im Ordner-Reiter beantworten die Kernfrage. Der fehlende Assistent-oben bedeutet, dass Alex die Einstellungen **aktiv aufsuchen muss** — es gibt keinen „Willkommen, lass uns das einrichten"-Flow. Für einen bestehenden Nutzer (Alex) ist das korrekt (D6 wurde verworfen); für einen Erstnutzer bleibt das Onboarding der geführte Flow. **Passt.**
    - **Beraten (produktberater):** Sync-Kategorien evtl. ganz aus der Hauptansicht. **Gebaut:** Kategorien-Tabelle in Zone 2, aber entschlackt (ohne ID-Spalte, mit `<details>` für interne IDs). → **Kompromiss:** Die Kategorien sind sichtbar, aber nicht dominant. **Aus Produktsicht richtig** — Alex nutzt die Kategorien aktiv (Filme/Serien/Dokus), sie gehören in die Hauptansicht.
    - **Beraten (produktberater):** Status ≠ Einstellung (Hardware-Diagnose, Entwickler-Konsole, System-Werkzeuge gehören auf eine eigene System-Seite). **Gebaut:** Alles in Reiter 4 (*System & Schutz*), aber unter `<details class="mw-settings-advanced">` versteckt. → **Kompromiss:** Die Status-Elemente sind im selben Reiter wie das LAN-Passwort, aber eingeklappt. **Aus Produktsicht akzeptabel** — der `<details>`-Mechanismus ist genau die richtige Lösung für „vorhanden, aber nicht im Weg".
