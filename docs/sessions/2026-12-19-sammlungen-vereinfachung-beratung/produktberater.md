# Produktberatung: Ganzheitliche Vereinfachung der Sammlungs-Logik

> Ungekürzter Rohoutput des Subagenten `produktberater` · Kreativteam-Modus `beratung` · Session 2026-12-19 · Archiviert durch den Host-Agenten.

## 1. Nutzer-Mentalmodell & Kernthese

**Alex denkt nicht in „Push vs. Import", sondern in: „Sind meine Sammlungen auf dem NAS und am Fernseher gleich?"**

Die heutige UI zwingt Alex in ein technisches Denkmodell (zwei Richtungs-Knöpfe, separater Import-Dialog mit 38 Zeilen), das die eigentliche Frage verschleiert: *„Haben beide Seiten denselben Stand?"* Die fünf dokumentierten Alltags-Reibungen (Schein-Konflikte nach Transfer, Namensdrift, fehlender Rückkanal bei Serien, Auto-Scraper-Verfälschung, halbleere Sync-Status) sind allesamt Symptome dieses gebrochenen Mentalmodells.

**Kernthese:** Die einfachste Lösung, die im Wohnzimmer-Alltag trägt, ist ein **zustandsbasierter Ein-Knopf-Abgleich mit Baseline-Gedächtnis** (B1). Er ist in der Umsetzung einmalig aufwändiger als B2, aber er eliminiert die laufenden Alltags-Reibungen komplett statt sie zu verwalten. B2 spart Implementationskosten, lässt aber genau den Schmerz aktiv, den Alex heute schon hat (TV-Änderungen laufen nicht zurück).

---

## 2. Beantwortung der Beratungsfragen

### Frage 1: Welches Sync- & Wahrheits-Modell ist das EINFACHSTE, das im echten Alltag trägt?

**Vergleich aus Nutzersicht:**

| Aspekt | B1 (Stateful 2-Wege mit Baseline) | B2 (Asymmetrisch additiv) |
|--------|-----------------------------------|---------------------------|
| **TV-Änderung läuft zurück** | ✅ Automatisch (Serie am TV entfernt → beim nächsten Sync auch lokal weg) | ❌ Taucht beim nächsten Sync wieder auf (genau der heutige Schmerz) |
| **Lokale Änderung läuft zu Emby** | ✅ Automatisch | ✅ Automatisch |
| **Echte Widersprüche** | 1-Klick-Konflikt-UI (selten, <1% der Fälle) | Keine Widersprüche, aber auch keine Rückkanal-Lösung |
| **Implementationsaufwand** | Mittel (Baseline-Snapshot + Diff-Logik + Konflikt-UI) | Niedrig (nur additive Merge-Logik) |
| **Laufende Alltagskosten** | Null („es funktioniert einfach") | Hoch (Alex muss TV-Änderungen manuell nachpflegen) |
| **Nutzer-Mentalmodell** | „Beide Seiten bleiben gleich" | „MW ist Chef, Emby darf nur hinzufügen" |

**Ist Zwei-Wege-Sync Table Stakes für Alex' Alltag?**

**Ja.** Die Begründung liegt in den dokumentierten Reibungen:
- Reibung (3) — *„In Emby am TV hinzugefügte/entfernte Mitglieder laufen nie zurück"* — ist explizit als Schmerz genannt. B2 würde diesen Schmerz **nicht** lösen.
- Reibung (2) — *„BoxSet am TV umbenannt → MW legt zweites Mini-BoxSet an"* — erfordert zwingend, dass MW den Emby-Stand als Änderung erkennt und übernimmt. B2 kann das nur teilweise (additiv, aber nicht bei Umbenennungen).
- Reibung (5) — *„Nach erstem Transfer halbleer ohne Beschreibung/Artwork/LockData"* — erfordert, dass MW nach dem initialen Push auch den Emby-Zustand als „nicht vollständig" erkennt und nachbessert. B2 würde das ignorieren.

**Wo kippt B1 im Alltag in neue Verwirrung?**

B1 kippt nur dann in Verwirrung, wenn die Baseline **falsche Erwartungen** erzeugt:
- **Szenario „Warum ist meine am TV gelöschte Serie wieder weg?":** Passiert bei B1 **nicht** — B1 erkennt die TV-Löschung als eindeutige Änderung und übernimmt sie lokal. Das ist genau das, was Alex will.
- **Szenario „Warum taucht meine lokal gelöschte Serie in Emby wieder auf?":** Passiert bei B1 **nicht** — B1 erkennt die lokale Löschung als eindeutige Änderung und entfernt sie aus Emby.
- **Echter Kipp-Punkt:** Nur bei **gleichzeitiger beidseitiger Änderung** (Alex ändert lokal UND am TV denselben Wert unterschiedlich). Das ist der seltene Konfliktfall (<1%), der eine explizite Nutzerentscheidung braucht.

**Kritische Rückfrage an Alex:** Wie oft änderst du Sammlungen am TV, **nachdem** sie einmal initial synchronisiert sind? Wenn die Antwort „nie, ich curiere nur im MW" wäre, könnte B2 reichen. Aber die dokumentierten Reibungen deuten auf regelmäßige TV-Nutzung hin.

**B3 — Eigener Gegenvorschlag: „Metadata-Owner + Membership-Shared"**

Ein noch schlankerer Zuschnitt wäre ein **klar geteiltes Verantwortungsmodell**:
- **MW ist alleiniger Owner für Metadata** (Name, Beschreibung, Artwork, LockData, Provider-IDs) — Emby darf hier nie überschreiben (LockData-Pflicht).
- **Beide Seiten sind gleichberechtigt für Membership** (welche Titel gehören dazu) — Änderungen laufen in beide Richtungen, Baseline löst Ambiguitäten.
- **Konflikte nur bei Metadata** (Alex ändert Beschreibung lokal UND am TV) — extrem selten, 1-Klick-UI reicht.

Dieses Modell ist **mentally simpler** als volles 2-Wege, weil es eine klare Regel hat: *„Metadata kommt aus MW, Mitglieder kommen von überall."* Es ist technisch fast identisch zu B1, aber die UX-Regeln sind einfacher zu erklären.

**Meine Empfehlung: B3 (Metadata-Owner + Membership-Shared) mit Baseline-Snapshot.** Es ist die einfachste mentale Regel, die alle fünf dokumentierten Reibungen löst.

---

### Frage 2: Wie radikal lässt sich die Alltags-Handhabung vereinfachen?

**Ein Status- & Abgleich-Bereich statt zwei Richtungs-Knöpfe: JA, zwingend.**

Heutiger Zustand:
- Knopf 1: *„An Emby senden"* → einseitiger Push
- Knopf 2: *„Emby-Sammlungen abrufen…"* → öffnet 38-Zeilen-Import-Dialog

Zielzustand:
- **Ein Statuschip:** *„Mit Emby synchron"* / *„Wartet auf Emby (N offen)"* / *„1 Konflikt — entscheiden"*
- **Ein Knopf:** *„Jetzt abgleichen"* (triggert sofort, sonst gedrosselter Hintergrund-Abgleich)
- **Konflikt-UI nur bei echten Widersprüchen:** Zeigt nur die 1–2 betroffenen Sammlungen mit Klartext-Grund und zwei Buttons (*„Emby-Stand übernehmen"* vs. *„Lokalen Stand durchsetzen"*)

**Braucht es den 38-Zeilen-Importdialog als Dauer-Einrichtung?**

**Nein.** Der Dialog ist ein Relikt aus der Initial-Setup-Phase. Wenn 38/38 Sammlungen bereits verknüpft sind, ist er tägliches Rauschen ohne Nutzen. Er wird ersetzt durch:
- **Konflikt-Dialog** (nur bei echten Widersprüchen, zeigt nur die betroffenen Zeilen)
- **Ersteinrichtungs-Assistent** (nur beim ersten Mal, nachdem er durchgelaufen ist, verschwindet er)

**Was muss für die ERSTE Einrichtung erhalten bleiben?**

Für Neu-Nutzer ohne Emby-Verknüpfung braucht es:
1. **Einmalige Verknüpfung:** Emby-URL + API-Key testen → Verbindung herstellen
2. **Initiales Matching:** Zeige alle Emby-BoxSets + lokale Sammlungen, lass den Nutzer (oder Auto-Matching nach Name/tmdb_id) die Paare verknüpfen
3. **Baseline-Capture:** Nach der Verknüpfung einmalig den aktuellen Zustand beider Seiten als Baseline speichern (keine Änderungen, nur Snapshot)
4. **Erster Sync-Run:** Einmalig alle Metadata (Beschreibung, Artwork, LockData) von MW nach Emby pushen

Danach ist die Einrichtung abgeschlossen und der Nutzer sieht nur noch den Statuschip + „Jetzt abgleichen"-Knopf.

**Kritische Rückfrage:** Soll der Ersteinrichtungs-Assistent **automatisch** nach Name/tmdb_id matchen und nur bei Unklarheiten nachfragen? Oder soll er **immer** die volle Tabelle zeigen? Automatisch ist schneller, aber bei Namens-Ähnlichkeiten (z. B. „Halloween" vs. „Halloween (2018)") riskant.

---

### Frage 3: Was ist Bloat, was ist Table Stakes?

**Table Stakes (zwingend erhalten/verbessern):**

| Feature | Begründung |
|---------|-----------|
| Einseitiger Metadata-Push (MW → Emby) | Kernnutzen: Beschreibung, Artwork, LockData nach Emby bringen |
| Membership-Sync bidirektional | Löst Reibungen (2), (3), (5) |
| Baseline-Snapshot im Profil-JSON | Ermöglicht eindeutige Änderungserkennung ohne Zeitstempel-Raten |
| LockData-Setzung beim Push | Schützt vor Auto-Scraper-Verfälschung (Reibung 4) |
| Konflikt-UI (1-Klick-Entscheidung) | Für seltene beidseitige Widersprüche |
| Statuschip (synced / pending / conflict) | Erfüllt das Nutzer-Mentalmodell „Sind sie synchron?" |
| Ersteinrichtungs-Assistent (Matching + Baseline-Capture) | Für Neu-Nutzer |
| „Jetzt abgleichen"-Knopf | Für sofortiges Nachziehen auf Wunsch |
| NFO-Backfill bei Serien (tvshow.nfo schreiben) | Schließt die Serien-Lücke (Reibung 3) |

**Bloat (streichen/vereinfachen):**

| Feature | Begründung |
|---------|-----------|
| Zwei separate Richtungs-Knöpfe („An Emby senden" + „Emby abrufen") | Ersetzt durch Ein-Knopf-Abgleich |
| 38-Zeilen-Importdialog als Dauer-UI | Ersetzt durch Konflikt-Dialog (zeigt nur 1–2 Zeilen) |
| Separate `emby_pending`-Queue im UI | Nutzer denkt nicht in Push-Queues, sondern in „synchron?" |
| Separate `preview_import`-Tabelle im UI | Nutzer denkt nicht in Import-Previews, sondern in „synchron?" |
| Manuelle Sync-Richtungswahl | Automatischer Ein-Knopf-Abgleich reicht |

**Grauzone (entscheiden):**

| Feature | Frage |
|---------|-------|
| Gedrosselter Hintergrund-Abgleich (automatisch beim Öffnen / nach NAS-Transfer) | Will Alex das, oder reicht „Jetzt abgleichen" auf Knopfdruck? Hintergrund-Sync ist bequemer, aber braucht Cooldown-Logik. |
| Automatische NFO-Backfill bei Serien (tvshow.nfo schreiben, wenn Emby-BoxSet geändert wurde) | Soll das **immer** passieren, oder nur nach expliziter Bestätigung? NFO-Schreibung ist irreversibel. |

---

### Frage 4: Bestands-Profile beim ersten Lauf nach dem Update

**Ausgangslage:**
- Profile haben `sync_state="synced"` + `emby_id`
- Aber **KEIN** Baseline-Snapshot (keine `baseline_members`, `baseline_name`, `baseline_description_hash`)

**Was darf der Nutzer NICHT bemerken?**

1. **Keine falschen Konflikte:** Der erste Lauf darf nicht plötzlich 38 Konflikte melden, nur weil die Baseline fehlt.
2. **Keine Datenverlust:** Weder in MW noch in Emby dürfen Mitglieder/Metadata verloren gehen.
3. **Keine sichtbare Migration:** Der Nutzer soll keinen „Migration-Dialog" sehen, der ihn überfordert.

**Lösung: „Silent Baseline Capture" beim ersten Lauf**

Der erste Sync-Run nach dem Update erkennt Profile ohne Baseline und macht folgendes:
1. **Snapshot des aktuellen Emby-Stands** (Mitglieder, Name, Beschreibung) → speichere als `baseline_emby_*`
2. **Snapshot des aktuellen MW-Stands** (Mitglieder, Name, Beschreibung) → speichere als `baseline_local_*`
3. **Kein Sync, nur Capture:** In diesem Lauf werden **keine** Änderungen übertragen, nur die Baseline gespeichert.
4. **Statuschip zeigt:** *„Initiales Setup: Stand erfasst — bereit für Sync"* (oder ähnlich ruhig)
5. **Nächster Sync-Run** (manuell oder automatisch): Erst jetzt findet der eigentliche Abgleich statt, mit voller Baseline.

**Alternative (schneller, aber riskanter):** „Optimistic Baseline" — nimm den aktuellen Emby-Stand als Baseline für beide Seiten, unter der Annahme, dass „synced" bedeutet, dass beide Seiten gleich sind. Das ist schneller (kein zweiter Lauf nötig), aber wenn die Annahme falsch ist (z. B. Emby hat seit letztem Sync geändert, ohne dass MW es wusste), gibt es beim ersten echten Sync Überraschungen.

**Meine Empfehlung: Silent Baseline Capture (konservativ).** Es kostet den Nutzer einen zusätzlichen Klick auf „Jetzt abgleichen", aber es eliminiert das Risiko falscher Annahmen.

**Kritischer Prüfhinweis:** Bitte am echten Code prüfen, ob `sync_state="synced"` tatsächlich bedeutet, dass beide Seiten **zum Zeitpunkt des letzten Syncs** gleich waren, oder ob es nur bedeutet, dass der letzte Push erfolgreich war (ohne zu prüfen, ob Emby seitdem geändert hat). Wenn Letzteres, ist die „Optimistic Baseline" riskant.

---

### Frage 5: KI-Umsetzungsgeschwindigkeit vs. menschlicher Engpass

**Trennung der Kosten:**

| Phase | KI-Geschwindigkeit | Menschlicher Engpass (Alex) |
|-------|-------------------|-----------------------------|
| **Backend-Logik** (Baseline-Snapshot, Diff-Algorithmus, Konflikt-Erkennung) | Schnell (1–2 Sessions) | Review der Logik (30 min), aber **kein** TV-Test nötig |
| **Unit-Tests** (Diff-Logik mit simulierten Baselines) | Schnell (parallel zur Backend-Logik) | Review der Testfälle (15 min) |
| **UI-Umbau** (Statuschip, Ein-Knopf-Abgleich, Konflikt-Dialog) | Mittel (2–3 Sessions) | Review der UI (30 min), **kein** TV-Test nötig |
| **Ersteinrichtungs-Assistent** (Matching-UI, Baseline-Capture) | Mittel (1–2 Sessions) | Review der UI (20 min) |
| **Live-Integration mit Emby** (REST-API-Calls, NFO-Backfill, LockData) | Mittel (2–3 Sessions) | **TV-Test zwingend** (1–2 Stunden): Jeder Sync-Run muss am TV verifiziert werden |
| **Regression-Tests** (alle 38 Sammlungen nach Update) | Schnell (automatisiert) | **TV-Test zwingend** (1 Stunde): Alle 38 Sammlungen am TV prüfen |
| **Dokumentation** (ROADMAP, STAND, Handtest-Anleitung) | Schnell (30 min) | Review (15 min) |

**Gesamtkosten-Schätzung:**
- **KI-Umsetzung:** 8–12 Sessions (à 1–2 Stunden)
- **Alex' Engpass:** 4–6 Stunden Review + 3–4 Stunden TV-Testing (über mehrere Tage verteilt)

**Risiken am menschlichen Engpass:**
1. **TV-Testing ist nicht parallelisierbar:** Alex muss physisch am TV stehen und jeden Sync-Run verifizieren. Das ist der Flaschenhals.
2. **Regression bei 38 Sammlungen:** Wenn der erste Live-Test Fehler zeigt, muss die Backend-Logik nachgebessert werden → neuerlicher TV-Test.
3. **Emby-spezifische Edge-Cases:** Embys NFO-Parser hat bekannte Eigenheiten (verwirft `<overview>` in `<set>`, legt Auto-BoxSets erst ab 2 Filmen an). Diese müssen live getestet werden, nicht nur simuliert.

**Empfehlung für die Planung:**
- **Phase 1 (Backend + Tests):** KI-Umsetzung + Alex-Review am Code, **kein** TV-Test nötig.
- **Phase 2 (UI-Umbau):** KI-Umsetzung + Alex-Review an der lokalen UI, **kein** TV-Test nötig.
- **Phase 3 (Live-Integration):** KI-Umsetzung + **Alex' TV-Testing** (hier liegt der Engpass).
- **Phase 4 (Regression + Doku):** KI-Umsetzung + Alex' finaler TV-Test + Review.

**Kritischer Hinweis:** Phase 3 sollte **inkrementell** getestet werden (erst 1–2 Sammlungen, dann alle 38), nicht „alles auf einmal". Das reduziert das Risiko großer Rollbacks.

---

## 3. Table Stakes vs. Bloat (zusammenfassende Liste)

**Table Stakes (zwingend):**
- ✅ Baseline-Snapshot im Profil-JSON
- ✅ Bidirektionaler Membership-Sync
- ✅ Metadata-Owner-Modell (MW → Emby, mit LockData)
- ✅ Konflikt-UI (1-Klick-Entscheidung)
- ✅ Statuschip (synced / pending / conflict)
- ✅ „Jetzt abgleichen"-Knopf
- ✅ Ersteinrichtungs-Assistent (Matching + Baseline-Capture)
- ✅ NFO-Backfill für Serien (tvshow.nfo)
- ✅ Auto-Scraper-Schutz (LockData-Pflicht)

**Bloat (streichen):**
- ❌ Zwei Richtungs-Knöpfe
- ❌ 38-Zeilen-Importdialog als Dauer-UI
- ❌ Separate `emby_pending`-Queue im UI
- ❌ Separate `preview_import`-Tabelle im UI
- ❌ Manuelle Sync-Richtungswahl

**Grauzone (Alex-Entscheidung):**
- ⚠️ Gedrosselter Hintergrund-Abgleich (automatisch) vs. nur manueller Knopf
- ⚠️ Automatische NFO-Backfill bei Serien vs. nur nach Bestätigung

---

## 4. Empfehlung mit Trade-off

**Empfehlung: B3 (Metadata-Owner + Membership-Shared) mit Baseline-Snapshot**

**Kurzbegründung:**
- Löst alle fünf dokumentierten Alltags-Reibungen
- Einfachstes mentales Modell für Alex: *„Metadata kommt aus MW, Mitglieder kommen von überall"*
- Baseline-Snapshot ist ein bewährtes Muster (vdirsyncer, Unison, rclone bisync)
- Ein-Knopf-UI + Statuschip + Konflikt-Dialog ersetzen die heutige Zwei-Richtungs-UI

**Trade-off / Risiko:**
- **Implementationskosten:** Mittel (Baseline-Logik + Diff-Algorithmus + Konflikt-UI), aber einmalig
- **TV-Testing-Engpass:** 3–4 Stunden über mehrere Tage (nicht parallelisierbar)
- **Emby-Edge-Cases:** NFO-Parser-Eigenheiten müssen live getestet werden
- **Migration:** Silent Baseline Capture kostet einen zusätzlichen Klick, eliminiert aber falsche Annahmen

**Alternative (wenn TV-Testing zu teuer):** B2 (asymmetrisch additiv) — billiger in der Umsetzung, lässt aber Reibung (3) aktiv. Nur empfehlenswert, wenn Alex TV-Änderungen **nie** macht.

**Alex-Entscheidung:**
1. Bist du einverstanden mit B3 (Metadata-Owner + Membership-Shared)?
2. Willst du einen gedrosselten Hintergrund-Abgleich (automatisch beim Öffnen / nach NAS-Transfer) oder reicht „Jetzt abgleichen" auf Knopfdruck?
3. Soll NFO-Backfill bei Serien **immer** automatisch passieren oder nur nach Bestätigung?

---

## 5. Offene Fragen / Unsicherheiten / Prüfhinweise

**Offene Fragen:**

1. **Häufigkeit von TV-Änderungen:** Wie oft änderst du Sammlungen am TV, nachdem sie einmal synchronisiert sind? Wenn „nie", könnte B2 reichen. Wenn „regelmäßig", ist B1/B3 zwingend.

2. **Ersteinrichtungs-Assistent:** Soll er automatisch nach Name/tmdb_id matchen und nur bei Unklarheiten nachfragen? Oder immer die volle Tabelle zeigen?

3. **Hintergrund-Abgleich:** Willst du automatischen Hintergrund-Sync (beim Öffnen / nach NAS-Transfer) oder nur manuellen „Jetzt abgleichen"-Knopf?

4. **NFO-Backfill bei Serien:** Immer automatisch oder nur nach Bestätigung? NFO-Schreibung ist irreversibel.

**Unsicherheiten:**

1. **`sync_state="synced"`-Bedeutung:** Bedeutet es „beide Seiten sind gleich" oder nur „letzter Push war erfolgreich"? Bitte am echten Code prüfen — das bestimmt, ob die „Optimistic Baseline" sicher ist.

2. **Emby-Edge-Cases:** Embys NFO-Parser verwirft `<overview>` in `<set>` und legt Auto-BoxSets erst ab 2 Filmen an. Diese Eigenheiten müssen live getestet werden. Bitte am echten Emby-Server verifizieren, ob diese Limitationen noch in 4.9.5.0 bestehen.

3. **Konflikt-Häufigkeit:** Die Dossier schätzt <1% echte Widersprüche. Ist das realistisch für Alex' 38 Sammlungen? Wenn häufiger, braucht die Konflikt-UI mehr Polish.

**Prüfhinweise für den Bauplan:**

1. **Bitte am echten Code prüfen, ob** `sync_state="synced"` tatsächlich bedeutet, dass beide Seiten gleich sind, oder nur dass der letzte Push erfolgreich war.

2. **Bitte am echten Code prüfen, ob** die heutige Import-Logik bereits ein Baseline-ähnliches Muster verwendet (z. B. `last_synced_*`-Felder), das sich erweitern lässt.

3. **Bitte am echten Code prüfen, ob** die NFO-Schreib-Logik für Filme bereits existiert und nur auf Serien erweitert werden muss, oder ob sie komplett neu geschrieben werden muss.

4. **Bitte am echten Emby-Server testen, ob** `<lockdata>true</lockdata>` in der Film-`.nfo` den Auto-Scraper zuverlässig stoppt, oder ob zusätzlich `LockedFields` nötig sind.

5. **Darauf achten, dass** die Baseline atomar gespeichert wird (erst nach erfolgreichem Sync fortschreiben), damit bei Netzwerk-Abbruch keine inkonsistente Baseline entsteht.

6. **Darauf achten, dass** der Ersteinrichtungs-Assistent auch dann funktioniert, wenn Alex noch gar keine Sammlungen in Emby hat (nur MW-Sammlungen → initiale Push-Direction).
