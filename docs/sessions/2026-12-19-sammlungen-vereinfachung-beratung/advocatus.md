# Advocatus-Risikoprüfung — „Sammlungs-Logik vereinfachen" (B1: idempotenter Zwei-Wege-Baseline-Reconciler)

> Ungekürzter Rohoutput des Subagenten `advocatus` · Kreativteam-Modus `beratung` · Session 2026-12-19 · Archiviert durch den Host-Agenten.
> Hinweis des Hosts: Die vom Advocatus eigenständig verifizierten Kernclaims (NFO-Fingerprint nicht verdrahtet, Revisions rein In-Memory, `sync_all` nur manuell via `system_api.py:1605`, API-Key nur Redaction/nicht persistiert) wurden vom Host-Agenten nachgeprüft und bestätigen sich.

Verifikationsbasis: `collections.py` (komplett), `emby_pending.py` (komplett), `persistence.py` (komplett), `auth_middleware.py` (komplett), `nfo_mutation.py` (Fingerprint/Backup/Atomic-Write-Regionen), `emby_connector.py` (Z. 620–909, 1040–1379), `main.py`-Thread-Start + `app.run`-Aufruf via gezieltes grep, `marktrecherche.md`. Keine flächige Repo-Durchsuchung, keine Testsuite-Analyse.

---

## 1. Risikokernthese

Das Vorhaben ist architektonisch richtig, aber es ersetzt ein System, das **konstruktiv keine Rück-Richtung und keine Re-Verifikation kennt** (`sync_all` überspringt `sync_state=="synced"`+`emby_id` vollständig, `preview_import`/`apply_import` schreiben `matched_items` **nicht** als `<set>` in die `.nfo` zurück) durch eines, das **beidseitig löschen darf**. Damit wird der gefährlichste Operationstyp (Löschung) zum ersten Mal automatisiert — und zwar genau über die Lücke, die der Baseline-Snapshot schließen soll, der aber bei 38 Bestands-Profilen **nicht existiert** und dessen **Revisions-Tracking rein In-Memory** ist.

Die drei zentralen Bruchstellen, an denen der Reconciler Daten zerstören kann:

1. **„Drei Wahrheiten" sind keine drei unabhängigen Wahrheiten.** Die Film-`.nfo` `<set>` wird **sowohl von MW als auch von Emby selbst** geschrieben (Emby schreibt bei Film-BoxSet-Änderungen zurück). `nfo_mutation` hat zwar einen Fingerprint (`make_nfo_fingerprint`/`assert_nfo_fingerprint`), aber **kein einziger Sammlungs-Codepfad nutzt ihn** — `patch_nfo_fields` wird in `update_collection` (Rename), `delete_collection` (Cleanup) und `sync_media_collections` **ohne `expected_fingerprint`** aufgerufen (Default `...` = keine Prüfung, `nfo_mutation.py:650`). Emby und MW können also dieselbe Datei im selben Moment lesen→ändern→schreiben und verlieren sich gegenseitig.
2. **`bump_profile_state_revision` ist rein In-Memory** (`collections.py:58–59, 73–88`, Dict `_profile_state_revisions`). Nach NAS-Neustart ist jede Revision wieder 0. Der von `reconcile_pending_and_sync_state` genutzte `expected_state_revision`-Schutz gegen „lokal hat sich während meines Syncs geändert" (`emby_pending.py:364–367`) verliert damit bei einem Neustart **mitten im Lauf** jede Aussagekraft.
3. **`apply_import` erzeugt eine stille Divergenz**: es schreibt die importierten Mitglieder in `items[]` und stempelt `sync_state="synced"` (`emby_connector.py:1140, 1157`), aber **nie** `<set>` in die `.nfo`. Ein späterer Emby-Rebuild/Scan, der aus `.nfo` aufbaut, verliert genau diese Mitglieder — während das Profil „synced" behauptet.

Solange der Kern nicht (a) NFO-Fingerprint auf allen Schreibpfaden erzwingt, (b) die Revision persistiert, und (c) „synced" erst nach vollem `<set>`-Backfill + LockData + Artwork stempelt, ist **jeder** Lauf ein potenzieller stummer Datenverlust.

---

## 2. Entscheidungstabellen & Kantenfälle (Fragen 1–2)

### 2.1 Wahrheitstypologie (vorgeschlagene, korrigierte Sicht)

Ich bestreite die Prämisse „3 gleichberechtigte Wahrheiten". Korrekt ist:

- **P (Profil `items[]`)** = MW-autoritativer *Soll*-Zustand. Unabhängige Wahrheit #1.
- **E (Emby BoxSet-Mitgliederliste via `GET /emby/Items?ParentId=<emby_id>`)** = Emby-autoritativer *Soll*-Zustand. Unabhängige Wahrheit #2.
- **N (`.nfo` `<set>`)** = **keine unabhängige Wahrheit**, sondern eine *Projektion*, die zwei Schreiber (MW **und** Emby) pflegen und die für **Serien gar nicht existiert** (Emby schreibt nie in `tvshow.nfo`). N ist nur für (a) Bootstrap/Erst-Import und (b) als von P abgeleitetes Artefakt zu verwenden — **niemals als Konflikt-/Lösch-Beweis**.

Wer N als dritte Wahrheit behandelt, baut sich (1) die Emby-Rückschreib-Schleife und (2) die Serien-Asymmetrie als strukturelle Bugs ein.

### 2.2 Entscheidungstabelle Hinzufügen-vs-Löschen (Mitglied M, ohne N)

E=Mitglied in Emby-BoxSet, P=Mitglied in Profil-`items[]`, B=Mitglied in Baseline.

| E | P | B | Interpretation | Aktion | Risiko |
|---|---|---|---|---|---|
| 0 | 0 | 0 | nie da | nichts | — |
| 0 | 0 | 1 | beide weg | nichts | — |
| 0 | 1 | 0 | **lokal neu** | push nach Emby | niedrig |
| 0 | 1 | 1 | **in Emby entfernt** | lokal entfernen (aus Profil + `.nfo`) | **hoch** (s. 2.3-A) |
| 1 | 0 | 0 | **in Emby neu** | lokal übernehmen (Profil + `.nfo`) | mittel |
| 1 | 0 | 1 | **lokal entfernt** | aus Emby löschen | **hoch** (s. 2.3-B) |
| 1 | 1 | 0 | beidseitig neu | mergen/adoptieren | niedrig |
| 1 | 1 | 1 | konsistent | nichts | — |

### 2.3 Wo B1 **trotzdem** mehrdeutig bleibt

- **A — (E=0, P=1, B=1) „in Emby entfernt":** Interpretiert der Reconciler dies als *Emby-Löschung* und entfernt lokal, ist das **destruktiv falsch**, wenn die Emby-DB neu aufgebaut wurde (alle BoxSets/IDs weg), wenn Emby das BoxSet temporär nicht geliefert hat (Timeout → leerer Member-Lauf), oder wenn der `emby_id` auf ein inzwischen fremdes BoxSet zeigt. **Massendeletion-Risiko**: ein einziger „Emby lieferte 0 Mitglieder"-Fehler löscht potenziell alle 38 Profile leer.
- **B — (E=1, P=0, B=1) „lokal entfernt":** Spiegelt es nach Emby (Löschung), ist das **destruktiv falsch**, wenn das Profil-JSON lokal verloren/versehentlich gelöscht wurde (dann würde lokale Datenpanne in Emby propagiert). `delete_collection`/`update_collection` löschen die Profil-Datei **ohne** Tombstone nach Emby, wenn `delete_emby=False` (`collections.py:812–817`) → genau diese Falle.
- **Identity-Drift `emby_id`:** `emby_id` ist ein Cache. Nach Emby-DB-Rebuild oder ID-Wiederverwendung zeigt er auf ein fremdes BoxSet (falscher Name, falsche `ProviderIds`). Der Reconciler muss **vor jedem E-Vergleich** Name/`ProviderIds["Tmdb"]` gegen das Profil verifizieren; sonst adoptiert/löscht er gegen die falsche Sammlung. `_run_with_404_rebind` (`emby_connector.py:636–648`) legt bei 404 sogar **stillschweigend ein neues BoxSet an und re-bindet** — bei DB-Rebuild potenziert sich das zu „je Profil ein neues Duplikat-BoxSet".
- **Zwei Profile gleicher Name** (case-insensitive, `update_collection` blockiert es nur zur Laufzeit, Bestand kann es enthalten): Baseline-Keying über Name ist mehrdeutig; Keying muss über UUID laufen.
- **Baseline-Datei verloren/beschädigt:** alle Zeilen kollabieren auf „B unbekannt" → Hinzufügen-vs-Löschen ist **nicht** entscheidbar. Muss auf konservativ (Konflikt + manuell) zurückfallen, nie auf „wir nehmen an, es wurde gelöscht".
- **Profil auf NAS gelöscht + Emby-BoxSet geleert:** P weg (kein Profil), E leer. Der Reconciler sieht kein Profil und kann den Verlust nicht von einer gewollten Löschung unterscheiden. Es braucht einen **Profil-Tombstone** (analog `delete_collection`-Tombstone), der „diese Sammlung wurde bewusst entfernt, Emby-BoxSet ebenfalls" festhält — sonst legt der nächste Lauf das BoxSet aus einer stehen gebliebenen `.nfo` oder aus Emby-Resten neu an.

### 2.4 Die drei Einzelfragen

**(a) Emby-Scan schreibt `<set>` in Film-`.nfo`, während MW patcht:**
Fingerprint-Mechanik **existiert**, ist aber **nicht verdrahtet** (s. Kernthese 1). Selbst wenn man sie verdrahtet: Der Fingerprint wird als Snapshot *vor* der Änderung genommen; Emby kann *während* MWs Lauf zurückschreiben und MWs `patch_nfo_fields` (atomar via `os.replace`, `nfo_mutation.py:776`) überschreibt dann Embys Zeile wieder. Der Optimistic-Lock verhindert das **nur**, wenn `expected_fingerprint` unmittelbar vor dem Schreiben geprüft wird und bei Konflikt ein Retry mit frischem Lese-Snapshot erfolgt. Aktuell: **kein Schutz**. `[kritisch]`.

**(b) Serien-Lücke:**
Für Serien ist N strukturell leer. Ein Reconciler, der N als „lokale Wahrheit" nutzt, sieht bei einer Serie immer „lokal nicht in Sammlung" und würde entweder (i) Embys Zuweisung nie erkennen, oder (ii) die Serie aus Profil/Emby entfernen. Ohne **aktives Auslesen der Emby-BoxSet-Mitgliederliste** (`GET /emby/Items?ParentId=…`) verliert der Reconciler die **einzige** Quelle für Serien-Mitgliedschaft. Konsequenz: Serien-Mitgliedschaft darf **ausschließlich** über P ↔ E abgeglichen werden; N ist für `tvshow` **kein** Beweis. `[kritisch]` — weil der Bestand laut Faktenpaket Serien-Sammlungen enthält und `media_types ∈ {movie, doku, tvshow}`.

**(c) Race → zwei BoxSets:**
Emby legt aus `<set>` (ab 2 Filmen) ein Auto-BoxSet an, während MW eines per `POST Collections` anlegt → **zwei BoxSets gleicher Name**. `preview_import` klassifiziert das dann als `conflict` (Namens-Treffer, `emby_connector.py:1078–1079`) — ein **Schein-Konflikt**. Der Reconciler muss (i) BoxSets deduplizieren können (Match über Name + `ProviderIds["Tmdb"]`), (ii) verhindern, dass er gegen das Auto-BoxSet sync't und das MW-BoxSet verwaist, and (iii) vor allem: **`_run_with_404_rebind` darf nicht einfach neu anlegen**, wenn ein namensgleiches Auto-BoxSet existiert. `[kritisch]`.

---

## 3. Migrationsrisiko Initial-Baseline (Frage 3)

38 Bestands-Profile, alle `sync_state=="synced"` + `emby_id` gesetzt, **kein Snapshot**, teils **halbleer** („synced"-Stempel ohne description/Artwork/LockData via `emby_connector.py:719–728`/`1333`; `_update_boxset_metadata` `562–576` setzt weder LockData noch LockedFields; `sync_collection` entfernt in Emby gelöschte Mitglieder nicht).

Bewertung der drei Strategien:

- **„adopt-first" (Vereinigung + Backfill, dann Baseline):** richtig für **Mitgliedschaft** (Vereinigung = auf Lauf 1 sind keine Löschungen möglich, s. 2.2), **falsch für Metadaten**, wenn man den halbleeren Emby-Zustand als Baseline übernimmt. Der halbleere Zustand darf **nicht** „in Baseline = ok" werden. Stattdessen: **Metadaten/Artwork/LockData als Soll aus dem Profil nach Emby pushen, BEVOR die Baseline geschrieben wird.** Konkret: Lauf 1 = (1) Mitglieder vereinigen, (2) für jedes Profil mit `description`/`cover`/`backdrop`/`#117-LockData`-Anspruch einen vollen `sync_collection`-artigen Push fahren, (3) `<set>`-Backfill in alle Mitglieds-`.nfo`, (4) **dann erst** Baseline schreiben. Nur so werden die halbleeren BoxSets tatsächlich nachgezogen.
- **„read-only dry-run + Alex-Freigabe":** sicherste Variante, aber 38 Profile manuell. Empfehlung als **hybrider Gate-Schritt**: Lauf 1 automatisch **read-only** (Diff-Report „was würde ich adoptieren/pushen/backfillen"), Alex gibt **eine** Freigabe für „Baseline initialisieren + Backfill", danach erst wird geschrieben. Kein Einzel-Profil-Klicken, aber ein echter Freigabepunkt vor dem ersten Schreib-Lauf.
- **„Baseline = Schnittmenge":** für Mitgliedschaft **nicht** nötig und **nicht** sicherer — es bewirkt im Ergebnis dasselbe wie Vereinigung (alles, was nicht in beiden ist, gilt als „neu auf einer Seite" → adopt/push), **aber** es verliert die Chance, bewusste frühere Löschungen zu erkennen. Schnittmenge ist eine Täuschung: sie verhindert auf Lauf 1 keine Löschung (das tut die Vereinigung ohnehin), verzichtet aber auf Information. **Verwerfen.**

**Halbleere BoxSets konkret:** Damit sie nachgezogen werden, darf die Baseline **kein** „description/artwork/LockData = leer = ok" festschreiben. Empfehlung: Baseline speichert **nicht** „Ist-Zustand Emby", sondern „Soll-Zustand Profil" für Metadaten (Profil ist bei `synced`-Profilen die reichere Quelle), plus Mitglieder-Vereinigung. Ein „leer in Emby, gefüllt im Profil" muss als **Diff** (Push nach Emby) klassifiziert werden, nicht als konsistent. `[kritisch]`.

**Zusätzlicher Migrations-Defekt:** `apply_import` hat früher `matched_items` in `items[]` geschrieben, aber nie `<set>` in `.nfo` (Kernthese 3). Der Bestand kann also **Mitglieder im Profil haben, die in keiner `.nfo` stehen**. Der Initial-Backfill muss genau diese Diskrepanz (P ≠ N) für **Filme** schließen, sonst verliert ein späterer Emby-Neuaufbau sie.

---

## 4. Nebenläufigkeit & Ausfallszenarien (Fragen 4–5)

### 4.1 Lock-Realität
- `get_profile_operation_lock` liefert ein **per-Profil `threading.RLock`** aus Modul-Dict (`collections.py:56–70`). **Prozess-lokal.**
- Flask läuft **single-process, threaded** (`main.py:298` `app.run(…, use_reloader=False)`, Flask/Werkzeug default `threaded=True`); Worker/Jobs sind `threading.Thread(daemon=True)` (main.py, nas_api.py:2267, processor.py:2037/3147). **Innerhalb dieses einen Prozesses ist das RLock wirksam.**
- **Aber:** Es existieren **Subprozesse** (`subprocess.CompletedProcess` in `processor.py:688`, rclone/nas_renamer). Jeder Subprozess, der `.nfo` patcht oder Sammlungs-/Pending-JSON schreibt, umgeht das RLock. **Prüfauftrag:** Verifizieren, ob `nas_renamer.py`/Processor-Subprozesse `.nfo`-`<set>` oder `data/collections/*.json` direkt schreiben oder ausschließlich über die Flask-API/`transaction_log` laufen. `[wichtig]`.

### 4.2 Revisions-Tracking
**In-Memory, nicht persistiert** (`collections.py:58–59, 73–88`). Nach NAS-Neustart: alle Revisionen = 0. `reconcile_pending_and_sync_state(…, expected_state_revision=…)` (`emby_pending.py:364–367`) kann damit über einen Neustart hinweg **nicht** mehr erkennen, dass sich der lokale Soll-Zustand geändert hat. Ein Neustart **mitten im Lauf** → der nächste Lauf kann fälschlich `synced` stempeln, obwohl zwischenzeitlich lokal geändert wurde. **Prüfauftrag + Pflicht-Fix:** Revision (oder ein persistierter `updated_at`-Vergleich) in der Profil-JSON mitführen. `[kritisch]`.

### 4.3 Zwei Reconciler-Instanzen (Timer + manueller Klick + Transfer-Hook)
Alle im selben Prozess → per-Profil-RLock serialisiert **pro Profil**. Aber: Der Reconciler braucht auch **globale** Lese-Phasen (`_list_boxsets`, `_fetch_library_media_items`) und wird **mehrere Profile** nacheinander abgleichen. Zwei Instanzen können (a) dieselbe Emby-Session nutzen, (b) sich beim Baseline-Fortschreiben überschreiben, wenn die Baseline-Datei **global** ist (nicht per Profil). **Empfehlung:** eine **globale Reconciler-Sperre** (ein `threading.Lock`/Run-Idempotenz-Flag) zusätzlich zu den per-Profil-RLocks; ein laufender Lauf blockiert einen zweiten Trigger („bereits aktiv"). `[wichtig]`.

### 4.4 NAS-Neustart mitten im Lauf / Atomarität
- **Profil-JSON: atomar** (`write_json_file` → temp + `os.replace` + `fsync` File, `persistence.py:284–315`). **Pending-JSON: atomar** (gleiche Funktion). **`.nfo`: atomar** (`nfo_mutation.py:776` `os.replace`).
- **Restrisiko Atomarität:** `write_json_file` fsync't **nur die Datei, nicht das Verzeichnis** — bei Stromausfall direkt nach `os.replace` kann der Rename verloren gehen (Datei wieder alt oder `.tmp`-Rest). Bei „Backup-Kopie via `shutil.copy2`" wird das `.bak` **nicht** fsync'd. Für den privaten NAS-Betrieb tolerierbar, aber als dokumentiertes Restrisiko führen.
- **Die neue Baseline-Datei** muss **zwingend dasselbe** Atomic-Pattern (temp+replace+fsync) verwenden und **nicht** als Inline-Teil der Profil-JSON halbherzig angehängt werden.
- **Kein Transaktionsverbund:** Der Reconciler-Ablauf (Emby lesen → Diff → `.nfo` schreiben → Profil schreiben → Baseline schreiben) ist **keine** atomare Einheit. Ein Crash nach `.nfo`-Schritt, vor Baseline-Schritt, hinterlässt einen Zustand, in dem die Baseline **älter** ist als die Realität → beim nächsten Lauf werden die eben gemachten Änderungen als „neu auf einer Seite" **nochmals** angewendet (idempotent → meist harmlos) **oder** als „gelöscht" missdeutet (gefährlich). **Empfehlung:** ein persistiertes Run-Journal (Run-Id + Phase + Schrittliste), das beim Start einen abgebrochenen Lauf erkennt und zuerst die Baseline konsistent macht. `[kritisch]`.

### 4.5 Emby schläft/offline
- Connector trennt `EmbyAuthError/EmbyConflictError` (permanent → `conflict`) von `EmbyError` (transient → pending, `emby_connector.py:730–762`). Das ist **korrekt** veranlagt.
- **Aber:** Kein sichtbares Backoff/Cooldown im gelesenen Code; ein schlafender Emby wird bei jedem Trigger neu angefragt. `MAX_PENDING_ENTRIES=500` deckelt die Queue (Eviction ältester non-delete → markiert `conflict`, `emby_pending.py:194–220`), d. h. **kein unbegrenztes Anstauen** — aber **Eviction stempelt `conflict`**, was bei „nur vorübergehend nicht erreichbar" **falsch** ist. **Empfehlung:** transient-unreachable nie als `conflict`, sondern `pending` mit exponentiellem Backoff + „Emby schläft"-Hinweis; `conflict` nur bei Auth/401/403/definitiver Inkonsistenz. `[wichtig]`.

### 4.6 Lösch-Tombstones vs. Wieder-Import (#118)
- `delete_collection`-Tombstone ist **per `profile_id`** keyed (`emby_pending.py:171–178`) und geschützt vor Eviction. Der Reconciler darf ein BoxSet **nicht** wiederherstellen, solange ein offener Tombstone existiert — das ist die #118-Besitzregel.
- **Lücke:** Der Tombstone ist an die **Profil-UUID** gebunden, das Emby-BoxSet aber an **Name/`ProviderIds`/`emby_id`**. Wird das Profil gelöscht und später mit **neuer UUID** (gleicher Name/tmdb) neu angelegt, blockt der alte Tombstone nichts mehr → der Reconciler re-erstellt das BoxSet. **Identity-Entkopplung** von Tombstone und Emby-Identität nötig.
- **Endlosschleife löschen↔anlegen:** `delete_collection_in_emby_best_effort` löscht das Emby-BoxSet, entfernt aber **nicht** die `<set>`-Einträge aus den Mitglieds-`.nfo` (das macht nur `delete_collection(cleanup_nfos=True)` beim Profil-Löschen). Steht das `<set>` weiter in einer Film-`.nfo`, legt Emby das Auto-BoxSet **sofort wieder an** → Reconciler sieht „in Emby neu" → importiert → nächste Löschung → Schleife. **Root-Cause-Fix:** Löschung muss Emby-DELETE und `.nfo`-`<set>`-Entfernung **atomar/geordnet** zusammen ausführen (erst `<set>` weg, dann Emby-DELETE, dann Tombstone schließen). `[kritisch]`.
- **Tombstone-Verfall:** aktuell **kein** TTL. Ein ewiger Tombstone bei dauerhaft offline Emby blockiert den Reconciler dauerhaft. Ein zu kurzer Verfall re-animiert das BoxSet. **Empfehlung:** Verfall erst nach bestätigter Emby-Erreichbarkeit + bestätigtem Nicht-Vorhandensein, nie rein zeitbasiert.

---

## 5. #117-Integration in den einen Kern (Frage 6)

- **LockData/LockedFields (Emby 4.9.5.0):** `_update_boxset_metadata` (`562–576`) sendet heute **kein** LockData. Gefahr beim Hinzufügen: Wenn Emby bei `POST /Items/{id}` ein **vollständiges DTO-Ersetzen** macht und LockData fehlt, setzt es das Flag auf `false` — dann würde jeder MW-Update **die Sperre aufheben**, die #117 setzen will. **Prüfauftrag:** verifizieren, ob Emby 4.9.5.0 `POST` partiell merged oder ersetzt; ob LockData/LockedFields auf BoxSet überhaupt akzeptiert werden und ob ein POST **ohne** LockData das Flag zurücksetzt. **Reihenfolge-Invariante:** LockData/LockedFields **immer im selben** Request wie Name/Overview mitschicken, nie danach und nie ohne. `[kritisch]`.
- **Selbst-Sperr-Falle:** Sperrt MW `LockedFields=["Name","Overview"]`, kann MW die eigene Beschreibung (wenn Alex sie lokal ändert) **nicht mehr** nach Emby pushen (Emby ignoriert gesperrte Felder). Der Update-Pfad braucht eine definierte Prozedur: temporär entsperren → schreiben → wieder sperren, sonst bleibt die lokale Änderung dauerhaft „pending". `[wichtig]`.
- **ProviderIds-Bereinigung:** Falsche TMDb-IDs (Halloween→91361 …) entfernen heißt in Emby: `POST` mit `ProviderIds` **ohne** den Schlüssel. **Prüfauftrag:** verifizieren, ob Emby ein fehlendes ProviderIds-Key beim POST **löscht** oder **ignoriert/mergt**. Wenn ignored, bleibt die falsche ID ewig und der Hintergrund-Scraper trägt sie wieder ein. Ggf. expliziten Null-Wert/dedizierten Endpoint nötig. `[kritisch]`.
- **Provenienz-Flag / wer darf Sperren aufheben:** Wenn Alex in Emby **bewusst** entsperrt/umbenennt, darf der Reconciler das nicht mit „Name hat sich in Emby geändert → automatisch Emby übernehmen" (das würde Embys Änderung zum lokalen Soll machen) **und nicht** mit „lokal durchsetzen" (das würde Alex' Freischaltung überschreiben) beantworten. Auto-Scraper-Müll (falsche ProviderIds) ist **nicht** von Alex-Handänderungen unterscheidbar. **Provenienz ist in Emby nicht ablesbar.** Empfehlung: Änderungen, die gegen ein **gesetztes LockData** verstoßen, als **Konflikt** (nicht Auto-Auflösung) markieren; „Emby-Stand übernehmen" bleibt ein expliziter 1-Klick. `[wichtig]`.
- **Backdrop-Räumen + Push:** `push_artwork` POSTet `Images/Backdrop` **ohne** vorheriges `DELETE Backdrop/0` (`588–598`) → alte Backdrops akkumulieren; #117 will deterministischen Slot-Ersatz. Fenster: zwischen MWs `DELETE` (falls neu) und `POST` kann der Scraper ein falsches Backdrop reinschieben. Empfehlung: DELETE + POST **zusammen** in einem per-Profil-Lock, idealerweise mit LockData auf Artwork, und Rückverifikation des gesetzten Bilds. `[wichtig]`.

---

## 6. Rückbau-/Regressionsschutz (Frage 7)

- **Bestehende Abdeckung (laut Faktenpaket, nicht selbst ausgeführt):** `tests/test_roadmap_113_*.py` (Backend Emby-Pfade), `tests/frontend/roadmap_112_collections.test.js` + `roadmap_113_emby_collections.test.js` (importieren Exporte aus `nfo_editor.js`). Diese Tests prüfen **die heutigen Einzelpfade** (`sync_collection`, `_process_pending_entry`, `preview_import`, `apply_import`). Werden 4–6 Pfade zu **einem** Kern verschmolzen, sind diese Tests **Neu-Implementierungs-Ziele, kein Regressionsschutz** — sie schützen den **alten** Vertrag, nicht den neuen Kern.
- **Stille Verhaltensänderung „wer treibt den Reconciler an":** Heute gibt es **keinen** Hintergrund-Timer für Emby (main.py startet nur `job_queue_worker`, `system_metrics_worker`, `folder_size_monitor`, `trash_cleanup_worker`). Der Pending-Abfluss läuft über den manuellen Button und den Transfer-Hook. Der neue Kern braucht einen **expliziten Treiber** (Daemon-Thread mit Cooldown + „kurz nach Transfer"). Ohne Treiber bleibt der „Hintergrund-Abgleich" eine reine UI-Behauptung.
- **Abschalt-Schalter zwingend:** Wenn der eine Kern einen Bug hat, gibt es **keinen** zweiten Weg mehr. Ein `emby_auto_import_on_start`-Analog (bzw. `emby_auto_reconcile_enabled`) als **Notbremse** ist Pflicht — und er muss **beide Richtungen** der Automatik (Adopt **und** Delete) abschaltbar machen, idealerweise separat („Auto-Adopt an / Auto-Delete aus" für die Migrationsphase). `[kritisch]`.
- **Modul-Auslagerung des Sammlungs-Frontend-Codes:** `nfo_editor.js` ist ein 2.765-Zeilen-Monolith, aus dem Tests **benannte Exporte** importieren. Auslagerung bricht diese Importe → Frontend-Tests brechen. Reihenfolge: Exporte stabil halten (Re-Export-Shim), Tests zuerst grün, dann physisch verschieben. `[wichtig]`.

---

## 7. Sicherheit (Frage 8)

- **API-Key im Pending-Eintrag:** `enqueue_pending(…, token=self.api_key)` — der Token wird **nicht** persistiert. Er geht ausschließlich als `token=`-Parameter in `_clean_text(reason, token=token)` / `_clean_text(last_error, token=token)` (`emby_pending.py:160, 163`) und dient dort der **Redaction** (`sanitize_emby_text` → `cleaned.replace(token, "[REDACTED]")`, `emby_client.py:70–74`). Das Eintrags-Dict enthält **kein** `token`-Feld (`_normalize_entry`, `new_entry`). **Befund: `data/emby_pending.json` enthält den API-Key nicht.** `EMBY_API_KEY` liegt in `.env`/`settings.json`. Die ROADMAP-Regel „settings.json/.env/rclone.conf nicht ins Image" bleibt damit die relevante Schutzlinie. `[kosmetisch]` (korrekt implementiert; aber als Invariante dokumentieren + Test, dass kein `token`-Feld je serialisiert wird).
- **Residual-Inhalt im Pending-File:** `reason`/`last_error`/`item_path`/`emby_id` sind nicht sensibel; `item_path` enthält NAS-Pfade (privacy-relevant, aber lokal). Kein Secret. Ok.
- **Origin-Schutz:** `_is_origin_protected_collection_mutation` prüft `POST/PUT/DELETE` auf `/api/collections` **oder** `/api/collections/*` (Präfix, `auth_middleware.py:24–29`) + `_is_cross_site_browser_request` → 403. **Jeder neue Endpoint unter `/api/collections/*` ist damit automatisch geschützt.** Gefahr: ein neuer Trigger **außerhalb** dieses Präfix (z. B. `POST /api/system/reconcile` oder `GET /api/reconcile`) wäre **ungeschützt** bzw. über GET state-changing. **Regel:** Der „Jetzt abgleichen"-Trigger muss unter `/api/collections/*` liegen und mutierend (POST), sonst greift der Guard nicht. **Prüfauftrag:** Der Hintergrund-Reconciler selbst ist intern (Timer) und braucht keinen HTTP-Endpoint — dann **kein** neuer Endpoint, **kein** Alex-Go-Bedarf für einen neuen Port/Pfad. `[wichtig]`.
- **Kein neuer Endpoint ohne Alex-Go:** korrekt — der Kern ist ein interner Treiber, kein neuer öffentlicher Endpoint. Kein Freigabepunkt nötig, solange kein neuer HTTP-Pfad entsteht.

---

## 8. Worst-Case je Modell + Risiko-Präferenz (Frage 9)

Interpretation der Modelle (falls das Team anderes meint: bitte korrigieren):
- **B1** = voller Zwei-Wege-Baseline-Reconciler, **ein** Kern, automatischer Hintergrund-Lauf inkl. Auto-Adopt **und** Auto-Delete.
- **B2** = konservativer Zwei-Wege-Abgleich **ohne** automatischen Timer: „Vorschau-Diff + eine Freigabe", keine automatische Löschung ohne Alex-Go.
- **B3** = minimal-invasiv: bestehende Pfade behalten, nur #117/#118 punktuell pflastern.

**Worst-Case je Modell:**

- **B1 falsch:** Ein Emby-Timeout/DB-Rebuild liefert einen leeren BoxSet-Lauf → der Kern interpretiert „in Emby entfernt" und **löscht automatisch Mitglieder aus allen 38 Profilen + `.nfo`**, ohne dass Alex es merkt („Hintergrund-Abgleich"). Dazu die Serien-Lücke: Serien-Mitgliedschaft wird stumm aus dem Profil getragen. **Schadensbild: stiller, flächiger Datenverlust über Nacht.** Das ist der **höchste** Worst-Case der drei.
- **B2 falsch:** Der Kern ist komplexer als nötig, aber jeder Delete läuft über eine sichtbare Diff-Vorschau mit Freigabe. **Schadensbild:** eine Fehlklassifikation (z. B. zwei BoxSets, Schein-Konflikt) verursacht nur einen **falschen Konflikt-Dialog**, keinen Datenverlust; der Preis ist mehr manueller Aufwand. **Niedrigster** Worst-Case.
- **B3 falsch:** Die Pflaster (#117 LockData, #118 Cooldown) bleiben **Einzel-Lösungen**, die einander widersprechen (LockData blockiert den eigenen Description-Push; der Cooldown arbeitet gegen die alte Pending-Queue statt gegen einen Kern). **Schadensbild:** kein neuer Datenverlust, aber **kein Stillstand-Ende**: Schein-Konflikte (Auto-Scraper-ProviderIds, Doppel-BoxSets, Serien-Asymmetrie) bleiben dauerhaft, der Wartungsaufwand wächst weiter.

**Risiko-Präferenz-Empfehlung:** **B2 als Zielarchitektur, mit B1-Semantik als Bibliotheks-Kern, aber ohne B1-Automatik für Löschungen in Phase 1.** Konkret: Der **eine idempotente Kern** (B1-Vorteil: ein Codepfad statt 4–6) wird gebaut, aber (1) Lauf 1 = read-only Initial-Baseline + Backfill mit Alex-Freigabe, (2) danach automatisch **nur Adopt/Push/Metadaten**, (3) **Löschungen** grundsätzlich in eine sichtbare Diff-/Konflikt-Ansicht mit 1-Klick (nie automatisch, außer nach explizitem Alex-Freischalten einer „Auto-Delete erlaubt"-Stufe). Damit ist der Worst-Case von B2 der Regelfall, und B1-Auto-Delete wird ein **später, separat abschaltbarer** Ausbaustufen-Schalter. So verliert man B1s Komfort nicht endgültig, erntet aber dessen Hauptrisiko nicht am Anfang.

---

## 9. Priorisierte Risikoliste

**[kritisch]**
1. NFO-Fingerprint-Optimistic-Lock ist **nicht** in den Sammlungs-Schreibpfaden verdrahtet → Emby-Rückschreiben und MW-Patch überschreiben sich gegenseitig (Frage 1a).
2. Serien-Lücke: Ohne aktives Auslesen der Emby-BoxSet-Mitgliederliste geht Serien-Mitgliedschaft verloren/stumm verloren (Frage 1b).
3. Erst-Lauf-Deletion: `expected_state_revision` ist **In-Memory** → Neustart mitten im Lauf macht den Soll-Zustands-Schutz wirkungslos; `synced` wird fälschlich gestempelt.
4. Kein Transaktionsverbund/kein Run-Journal über `.nfo`-Schritt → Profil-Schritt → Baseline-Schritt → abgebrochener Lauf lässt Baseline älter als Realität.
5. `apply_import`-Altlast: importierte Mitglieder stehen in `items[]` aber nie in `.nfo`; „synced" lügt. Initial-Backfill muss P↔N für Filme schließen.
6. Lösch-Endlosschleife: Emby-DELETE ohne `.nfo`-`<set>`-Entfernung → Auto-BoxSet entsteht sofort neu.
7. Halbleere Bestands-BoxSets werden als „in Baseline ok" adoptiert statt nachgezogen (description/artwork/LockData nie gepusht).
8. Identity-Drift `emby_id` nach DB-Rebuild/ID-Wiederverwendung + `_run_with_404_rebind` legt stillschweigend Duplikat-BoxSets an.
9. Kein Abschalt-Schalter (Auto-Adopt/Auto-Delete getrennt) — der eine Kern ohne Notbremse.
10. LockData/ProviderIds-Emby-Semantik ungeklärt (POST ersetzt/merged? fehlendes ProviderIds-Key löscht oder nicht?) — #117 baut auf ungeprüfter API-Annahme.

**[wichtig]**
11. Zwei-Reconciler-Instanzen ohne globale Lauf-Sperre → Baseline-Überschreiben.
12. Transient-unreachable Emby wird (via Pending-Eviction) als `conflict` gestempelt; kein Backoff/Cooldown sichtbar.
13. Subprozesse (nas_renamer/processor/rclone) könnten `.nfo`/JSON ohne RLock schreiben (Cross-Process-Lücke).
14. Selbst-Sperr-Falle: LockedFields=["Overview"] blockiert MWs eigenen Description-Push.
15. Tombstone keyed by `profile_id`, nicht Emby-Identität → Neu-Profil mit gleicher tmdb re-erstellt gelöschtes BoxSet.
16. Provenienz: Alex-Freischaltung vs. Scraper-Müll in Emby nicht unterscheidbar → Auto-„Emby übernehmen" gefährlich.
17. Frontend-Modul-Auslagerung bricht benannte Exporte/Test-Importe aus `nfo_editor.js`.
18. Neuer Trigger außerhalb `/api/collections/*` wäre ohne Origin-Schutz; GET-Trigger state-changing = Anti-Pattern.
19. Backdrop DELETE/POST-Fenster → Scraper schiebt falsches Bild dazwischen.

**[kosmetisch]**
20. `_profile_op_locks`-Dict wächst unbegrenzt (Memory-Leak pro je berührter Profil-ID); für 38 Profile irrelevant, aber als Notiz.
21. `write_json_file`/`os.replace` ohne **Directory**-fsync → Rename bei Stromausfall nicht garantiert dauerhaft; `.bak` nicht fsync'd. Für Privat-NAS akzeptabel, aber dokumentieren.
22. API-Key-Redaction korrekt (Token wird nicht persistiert) — als Invariante + Test festhalten.

---

## 10. Offene Fragen / Unsicherheiten / Prüfaufträge

**(a) Offener Informationsbedarf (fundamental für die Risikoeinschätzung):**
- **Emby 4.9.5.0 `POST /Items/{id}`-Semantik:** partieller Merge oder DTO-Ersetzung? Setzt ein POST **ohne** `LockData` das Flag auf `false`? Akzeptiert Emby `LockData`/`LockedFields` auf `BoxSet` („Collection") überhaupt? (Entscheidet über #117-Kern.)
- **ProviderIds-Löschung:** entfernt ein `POST` mit fehlendem ProviderIds-Key die ID, oder wird gemergt/ignoriert? Gibt es einen dedizierten Clear-Weg?
- **Wer schreibt heute tatsächlich in die `data/collections/*.json` / `.nfo` aus Subprozessen?** (nas_renamer.py, processor.py) — umgehen sie die RLocks?

**(b) Bitte am echten Code verifizieren (konkrete Prüfaufträge):**
- `tests/test_roadmap_113_*.py` und die Frontend-Tests: welche **genauen** Exporte/Funktionen aus `nfo_editor.js` importiert werden, damit die Auslagerung diese Verträge stabil hält.
- Ob es bereits einen **persistierten** `updated_at`/Revisions-Ersatz in der Profil-JSON gibt, den man statt der In-Memory-Revision als `expected_state_revision`-Ersatz nutzen kann.
- Ob `sync_all` wirklich nur `pending`-Profile anfasst und `synced`+`emby_id` überspringt (Faktenpaket Z. 932) — und **wer** `sync_all` außer dem manuellen Button aufruft (Timer? Hook?).
- Ob `delete_collection(delete_emby=True)` den `.nfo`-`<set>`-Cleanup **vor** oder **nach** dem Emby-DELETE ausführt und ob es eine Sequenz gibt, in der das `<set>` stehen bleibt (Endlosschleifen-Grundlage).
- Wie der Reconciler-Treiber geplant ist (Timer-Thread analog `folder_size_monitor`? Hook nach Transfer?) und ob ein `emby_auto_*`-Schalter schon existiert oder neu angelegt werden muss.

**(c) Modell-Klärung:** B1/B2/B3 sind meine Interpretation (s. Abschnitt 8). Falls das Team mit B2/B3 etwas anderes meint, bitte definieren — insbesondere ob „B2" einen **automatischen** Hintergrund-Lauf einschließt oder nur den Kern ohne Timer.

**(d) Entscheidungsfrage an Alex (kein stellvertretender Vorschlag):** Ob die **Lösch-Richtung** in der ersten Ausbaustufe grundsätzlich **nie automatisch** laufen darf (meine Empfehlung, s. Abschnitt 8), oder ob Alex eine „Auto-Delete erlaubt"-Stufe von Anfang an will.
