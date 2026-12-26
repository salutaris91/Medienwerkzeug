<!-- Mechanisch extrahierter Rohoutput (opencode-guarded-run.py) | Root-Session: ses_d4e74b6adffezR3pc59MJSCuXg | Rolle: advocatus | Session: ses_d4e742884ffe53lgd61x7Gchs9 | Modell: opencode-go/deepseek-v4-pro -->

Ich prüfe gezielt die risikokritischen Stellen, die das Faktenpaket benennt, bevor ich das Gutachten schreibe.



# Gutachten: Kinder-Tag-Regeln (Whitelist ∧ FSK) — Risiko- & Kantenfall-Check

Geprüft per gezielter Stichprobe (4 Dateien, keine Repo-weite Suche): `nfo_mutation.py`, `emby_connector.py`, `worker/processor.py`, `collections.py`. Grundlage sind diese Befunde plus das Faktenpaket/Dossier. Wo ich aus dem Code nicht ableiten kann, was gemeint ist, steht es explizit unter „Offener Informationsbedarf" — ich rate nicht.

## 1. Der zentrale Design-Knackpunkt: `<tag>` ist Mehrfach-Tag, und Provenienz ist ungelöst

Das vorhandene Patch-Werkzeug trennt sauber zwischen Einzel- und Mehrfachfeldern: `SINGLE_VALUE_TAGS` (title/year/plot/fsk=mpaa) vs. `_replace_or_insert_genres` (Mehrfach). `<tag>` fällt in die Mehrfach-Klasse — **und genau hier liegt die Radarr-Falle bereits im Code-Muster**: `_replace_or_insert_genres(…, allow_clear=True)` ersetzt den *gesamten* Block. Naiv für Tags wiederverwendet, löscht das fremde/manuelle Tags mit.

Konsequenz für den Bauplan:
- `<tag>`-Patching muss **add-only** sein (dedupe case-insensitive, wie `normalize_nfo_collections` das für `<set>` vormacht).
- Entfernen darf nur Tags treffen, die das Tool **selbst gesetzt** hat. Emby kennt keine Tag-Provenienz; `<tag>` in der NFO auch nicht. Ohne Kennzeichnungskonvention (eigenes Präfix wie `mw:…` oder eine Sidecar-Markierung) ist „eigene vs. fremde" **technisch nicht unterscheidbar**. Das ist keine Implementierungsdetail-Frage, sondern die Vorbedingung für alles Weitere. Wenn Regel geändert wird und ein Film aus der FSK-Whitelist fällt, *muss* der Tag wieder weg — genau dort schlägt fehlende Provenienz zu (Abschnitt 5).

## 2. Emby-Whitelist-Fallen (Granularität)

- Dossier bestätigt: Kollektionstag gewährt **keine** enthaltenen Filme; Whitelist ∧ FSK müssen pro Item greifen. Die entscheidende, aus dem Paket nicht beantwortbare Frage ist die **Filter-Granularität der Kinder-Ansicht**: Serie, Staffel oder Folge?
- Emby vererbt Serien-Tags an Staffeln/Folgen, aber inkonsistent und nicht rückwärts. Filtert die Kinder-Ansicht auf **Folgen-Ebene**, muss der Tag pro Folge gesetzt sein — das explodiert die API-Last (Abschnitt 4). Filtert sie auf **Serien-Ebene**, genügt ein Tag auf `tvshow.nfo`/Serien-Item.
- FSK (mpaa) ist ebenfalls pro Item. Eine Serie FSK 0, eine Einzelfolge FSK 16 → wird die Folge fälschlich kindertauglich, wenn FSK nur auf Serien-Ebene gepflegt ist? Das ist ein **inhaltlicher Freigabe-Gap**, kein Code-Bug, und gehört entschieden, bevor man Granularität festlegt.

## 3. season.nfo: Erstellung/Entfernung/Cache

- `nfo_mutation.SUPPORTED_ROOTS` erlaubt `season` bereits; aber `_build_local_nfo_index` (emby_connector) **überspringt `season.nfo` explizit** (`low_name == "season.nfo"` → skip). Es gibt also keinen Katalog/Index für Staffel-NFOs. Tag-Patching auf Staffeln liefe an der gesamten bestehenden Index-/Reverse-Infrastruktur vorbei.
- **Erstellung** einer neuen season.nfo ist im Code nirgends vorgesehen (nur tvshow.nfo wird kopiert/gepatcht). Eine minimal erzeugte `season.nfo` (`<season>` + `<tag>`) riskiert, dass Emby sie als autoritativ liest und Staffel-Poster/Plot aus der DB „leert" bzw. überschattet. Das ist ein reales Datenverlust-Risiko, kein theoretisches.
- **Cache-Edge** (Dossier): fehlt season.nfo, erbt die Staffel vom Serien-Tag. Entfernt man also einen Staffel-Tag aus einer (neu) vorhandenen season.nfo, „verschwindet" er im Emby-Cache erst nach Scan — und existierte zuvor ggf. gar nicht in der NFO, sondern nur geerbt. Erwartung „Tag weg" ≠ Beobachtung.

**Empfehlung:** season.nfo und Folgen-Granularität im MVP **komplett außen vor lassen** (Abschnitt 7).

## 4. 120-Folgen-Serie / API- & NAS-Last

- Es gibt keinen Bulk-Tag-Endpoint. Pro Item wäre das Muster analog zum BoxSet-Update: `GET /emby/Items/{id}` → Tags mergen (fremde erhalten) → `POST /emby/Items/{id}`. Für 120 Folgen = ~240 Requests, je Serie. Über Tailscale auf dem NAS kann das Minuten dauern und Emby-Saves/Scan-Events anstoßen.
- Nach NFO-Patch ist `POST /emby/Library/Media/Updated` nötig (`notify_media_updated` existiert, kann Pfade bündeln). Bei 120 Dateien gebündelt auf Ordner-Ebene statt pro Datei.
- **Konsequenz:** Tags auf Serien-Ebene = 1 NFO + 1 Emby-Call statt 120. Das ist der wichtigste Hebel gegen die Last — und ein weiteres Argument, Folgen-Tags nicht im MVP zu bauen.

## 5. Eigentum/Provenienz & Regel-Entfernungsausnahmen

- Bestehende Regel-Infrastruktur (`collections.py`): `match_tags`, `match_terms`, `media_types`, `exclude_genres`, `add_match_tag`, `add_match_term`, `rules_configured`. `exclude_genres` ist eine Negativ-Liste, aber **eine manuelle pro-Titel-Ausnahme („trotzdem kindertauglich" / „nie kindertauglich") habe ich im geprüften Code nicht gefunden** — vermutlich fehlt sie. Ohne sie überschreibt jede Regel-Änderung manuell gesetzte Ausnahmen (genau die Warnung im Dossier).
- `add_match_tag` existiert bereits als Regel-Feld — offen ist, ob `match_tags`/`add_match_tag` auf NFO-`<tag>` oder auf Emby-Tags matchen und was sie semantisch tun. Das muss der Bauplan klären, bevor ein „Tag setzen"-Feature daneben gebaut wird (Doppelung/Risiko widersprüchlicher Tag-Quellen).
- **Entfernen-Regel:** Nur über Präfix-kennzeichnete eigene Tags + zwingend Dry-Run + pro-Titel-Override, der bei Regel-Änderung unangetastet bleibt.

## 6. Parallelität, Bulk-Abbruch/Resume, Offline

- **Gut vorhanden:** Fingerprint-Guard (`assert_nfo_fingerprint`, `NfoConflictError`) schützt vor parallelen NFO-Änderungen; atomares Schreiben (`mkstemp` + `os.replace`); `_collections_lock` + per-profile-Locks serialisieren den Reverse-Index.
- **Achtung Bulk-Preview→Commit:** Der Fingerprint muss **kurz vor jedem Commit frisch** erstellt werden. Wird ein Bulk-Vorschau-Fingerprint über Minuten gehalten und Emby/anderer Prozess patcht parallel, kaskadiert `NfoConflictError` über hunderte Dateien. Tag-Bulk muss pro Datei neu festern (Muster: `patch_nfo_collection_membership` macht 1 Retry auf Konflikt — gutes Vorbild).
- **Abbruch/Resume:** processor nutzt `JobCancelledError`/`wait_if_paused_or_cancelled`. Tag-Bulk muss in dieses Job-Modell, sonst Halbzustände (teilweise gepusht, teilweise nicht, kein Resume-Punkt).
- **Offline:** Für Kollektionen existiert `emby_pending` (Tombstones). Für Tags gibt es **keine** analoge Pending/Retry-Queue — ohne sie gehen Offline-Tag-Pushes verloren.
- **Bulk-Backups:** `MAX_NFO_BACKUPS = 3` pro Datei. Ein Bulk über hunderte NFOs erzeugt hunderte `.bak.*` und ständiges Prunen. Bulk sollte `create_backup=False` oder eine zentrale Vorab-Sicherung nutzen; sonst Müll + I/O-Last.

## 7. Tag-2-Alltag

- **Token/Key:** Emby nutzt einen API-Key (kein ablaufendes OAuth-User-Token sichtbar; `_get_admin_user_id` läuft über den API-Key). Primäres Risiko ist daher **Key-Rotation/Container-Re-Auth**, nicht monatlicher Ablauf. Aber: Idempotenz ist Pflicht, damit nach Key-Wechsel ein erneuter Sync nichts doppelt (Tag-Add mit dedupe reicht).
- **Backup/Wiederherstellungs-Bruch:** NFO-Backups sind pro Datei, zeitstempel-basiert, max 3. Ein fehlgeschlagener Bulk hinterlässt einen gemischten Zustand ohne Wiederherstellungspunkt „wie war es vor dem Bulk". Für den MVP genügt Dry-Run als Schutz; echtes Rollback ist Tag-2-Schuld.
- **Scan-Verzögerung:** NFO dauerhaft, Emby-Scan verzögert. Nach Bulk ist „Tag im NFO gesetzt, in Emby noch unsichtbar". Die UI muss das als Erwartungszustand kommunizieren (nicht „es hat nicht funktioniert").

## 8. Eigenbau vs. Bibliothek

Das Feature ist **Eigenbau** auf dem vorhandenen, solide gehärteten `nfo_mutation`/`emby_connector` — es kommt **keine neue Third-Party-Dependency** ins Spiel. Damit entfallen Lieferketten-/Lizenzfragen hier weitgehend. Die Eigenbau-Fehlerklassen sind aber real und bereits teilweise abgedeckt: XML-Escaping (`_encode_xml_strict`), Encoding-Erkennung (UTF-16/32 abgelehnt, sauber), **Namespaces werden abgelehnt** (`"XML-Namespaces werden … nicht unterstützt"`) — heißt: fremde NFOs mit Namespaces schlagen beim Tag-Patch fehl (sicher, aber Watchout: „funktioniert bei manchen NFOs nicht"). Der einzige echte neue Eigenbau-Knackpunkt ist das add-only-`<tag>`-Schreiben mit Provenienz (Abschnitt 1) — kein Bibliotheksproblem.

## 9. Pre-Mortem Welle-2 — Hinweis statt Befund

Im Faktenpaket ist **kein `Stresstest: ja`-Flag und kein Vorschlag A/B** enthalten. Ich erfinde keine Vorschläge, um sie zu zerlegen. Stattdessen generisches 3-Monats-Scheitern des gesamten Features: *„Die Kinder-Ansicht ist weiterhin leer/inkonsistent, weil der Tag auf Serie gesetzt wurde, die Ansicht aber pro Folge filtert — und der erste Versuch, einen Regel-FSK-Rauswurf rückgängig zu machen, hat manuell gesetzte Emby-Tags mitgelöscht."* Genau diese beiden Punkte (Granularität + Provenienz) sind die wahrscheinlichsten Alltagsbruchstellen in Monat 2–3.

## 10. Risk-adjusted MVP-Empfehlung

1. **Nur Film- und Serien-Ebene** (`movie.nfo`/`tvshow.nfo`), add-only, eigenes Tag-Präfix, dedupe, verpflichtender Dry-Run. **Kein season.nfo, keine Folgen, kein Entfernen.**
2. FSK bleibt der bestehende Bulk-Preview-Mechanismus (existiert bereits) — Tags werden **zusätzlich** gesetzt, Whitelist ∧ FSK wird beim *Setzen* ausgewertet (nicht zur Laufzeit).
3. Entfernen eigener Tags + manuelle pro-Titel-Overrides erst in Phase 2 — nachdem Provenienz entschieden ist.
4. Folgen/Staffel-Granularität nur, wenn die Kinder-Ansicht sie nachweislich braucht (Abschnitt 2).

Begründung: minimalisiert Provenienz-Risiko (nur add), API-Last (1 statt 120 Calls), die season.nfo-Datenverlust- und Cache-Falle, und die Bulk-Abbruch/Resume-Komplexität.

---

## Offene Fragen & Prüfhinweise für den Bauplan (Watchouts, keine Stops)

1. **Payload vor Sync verifizieren:** konkrete `POST /emby/Items/{id}`-Tag-Payload gegen die reale Emby-Version (4.8 vs. 4.9) prüfen; `_EMBY_DTO_LIST_FIELDS` kennt `Tags`/`TagItems` — klären, welches Feld beim Item-Update relevant ist und ob `LockedFields` Tags einschließt (sonst überschreibt ein späterer Emby-Scan das wieder).
2. **`match_tags`/`add_match_tag` semantisch klären**, bevor ein paralleles Tag-Feature entsteht (Doppelung).
3. **Tag-Reverse-Index:** `sync_media_collections` existiert nur für `<set>`. Für Tag-Bulk braucht es ein analoges `sync_media_tags` — im geprüften Code nicht vorhanden.
4. **Bulk-Fingerprint pro Datei frisch** (nicht aus langlebiger Preview), Retry-Muster wie `patch_nfo_collection_membership`.
5. **season.nfo-Erstellung** nur mit vollständiger Übernahme bestehender Staffel-Metadaten, nie als minimales `<season>`-Skelett (Datenverlust in Emby).

## Offener Informationsbedarf

`[advocatus] benötigt:`
1. **Filter-Granularität der Kinder-Ansicht** (Serie/Staffel/Folge/Film/Kollektion?) — ohne das kann ich Last- und Whitelist-Fallen nicht abschließend gewichten. Ein Screenshot der Kinder-Ansicht bzw. der Filterdefinition.
2. **Screenshot des bestehenden FSK-Bulk-Preview-Schritts** im Wizard (Schritt 2/4/5), um zu sehen, wie Tag-Dry-Run UI-seitig andocken kann und wie Änderungen heute dargestellt werden.
3. **Ob eine pro-Titel-Ausnahme/Override-Datenstruktur existiert** (im geprüften `collections.py` nicht gefunden — falls doch vorhanden, wo).
4. **Reale Emby-Version** (4.8 oder 4.9) für die Tag-Payload-Prüfung.

Unsicherheiten, die ich offen melde: Ich habe `emby_client.py` (Rate-Limit/Retry-Details) und `collection_matcher.py` (Semantik von `match_tags`) nicht gelesen — die betreffenden Punkte sind oben als Watchout formuliert, nicht als Befund.

# Resume Welle 1: Aktualisierung der offenen Punkte

Quellen: vollständiges verifiziertes Faktenpaket (Live Emby 4.9.5.0, byte-identische Item-Restores) + meine 4 geprüften Dateien. Ich aktualisiere nur, was sich durch die neuen Fakten ändert, und korrigiere ausdrücklich meine frühere eigene Annahme, wo der Live-Befund sie widerlegt.

## 1. Meine vier früheren offenen Punkte — jetzt geklärt

| Offener Punkt (vorher) | Status jetzt |
|---|---|
| Filter-Granularität der Kinder-Ansicht | **Geklärt.** Serien-Tag macht die ganze Serie inkl. Staffeln/Folgen sichtbar; eine FSK16-Folge bleibt **trotzdem durch ihr eigenes Rating blockiert**; BoxSet-Tag gewährt keine Member. → Folgen-/Staffel-Tags sind **unnötig**. |
| Screenshot FSK-Bulk-Preview | Vorhanden (synthetic, `library-tools/fsk-batch-preview`, Wizard step2/step4). Nicht mehr entscheidungsrelevant, da Granularität live beantwortet ist. |
| pro-Titel-Override-Datenstruktur | **Geklärt: existiert nicht.** `collections.py`/`collection_matcher.py` sind TMDb-Sammlungs-Matcher; kein pro-Titel-Override, keine Tag-NFO-Mutation. |
| Reale Emby-Version | **Geklärt: 4.9.5.0.** TagService Add/Delete = 204, targeted. |

## 2. Korrektur meiner eigenen früheren Annahme (kein Rollen-Konflikt, sondern Selbstkorrektur)

Ich hatte **NFO-first** empfohlen („NFO dauerhaft, API optional"). Der Live-Befund kehrt das für **bestehende Items** um:

- **NFO-only-Tag-Update wird bei bestehenden Items NICHT importiert** — weder Default Refresh noch `Media/Updated`. Meine frühere Annahme „`notify_media_updated` genügt nach NFO-Patch" ist damit **falsch** für Tags.
- **FullRefresh überschreibt die Disk-NFO aus der Emby-DB** → ein NFO-only-Tag wird bei FullRefresh entfernt, sofern er nicht in der DB steht.

**Konsequenz: API-first ist der Primärweg.** NFO-Patch ist nur noch Durability-Backup (siehe R2), nicht der Schreibweg.

## 3. Aktualisierte Risiken nach Prüffeldern

**R1 — Mechanik-Umkehr (kritisch, neu).** Bestehende Items: `TagService Add/Delete` (204, targeted, ändert nur benannte Tags) ist der einzige zuverlässige Weg. Kein Scan nötig, kein `Media/Updated` nötig — das ist sogar **billiger** als meine frühere 240-Request-Schätzung: 1 API-Call pro Item, und für die 120-Folgen-Serie **1 Call auf Serien-Ebene** statt 120.

**R2 — MetadataSavers-Asymmetrie (kritisch, neu).** Das ist die neue Tag-2-Kernschuld:
- **Film:** `MetadataSavers=['Nfo']` → API-Tag wird von Emby in die NFO zurückgeschrieben. Dauerhaft, sauber. Ein zusätzlicher Tool-NFO-Patch für Filme ist **redundant und sogar riskant** (FullRefresh gewinnt mit DB-Stand; divergente Tool-NFO und Emby-DB erzeugen Konflikte).
- **Serie/Collection:** `saver=[]` → API-Tag lebt **nur in der DB**. Bei Bibliotheks-Neuaufbau/Neu-Import geht er verloren, weil Emby ihn nie in die NFO zurückschreibt. Gleichzeitig wird ein NFO-only-`<tag>` auf Serie nicht importiert (R1) und von FullRefresh überschrieben.
- **Für Serien gilt daher: API (DB-Zustand) + zusätzlich NFO-`<tag>` (Durability-Backup für Neu-Import).** Beide Zustände konsistent zu halten ist der eigentliche Aufwand — nicht das Setzen selbst. Neu-Imports können den Tag vor dem ersten Indexing direkt in der NFO erhalten (verifiziert) und sind damit sauber.

**R3 — Preservation fremder/manueller Tags: deutlich entschärft, aber mit Rest.** `TagService Add/Delete` ändert **nur die benannten Tags** und erhält alle anderen — das ist *nicht* das Radarr-artige Block-Überschreiben. Die Gefahr eines `allow_clear`-Blocks aus `nfo_mutation._replace_or_insert_genres` ist also **nur noch** relevant, falls das Tool Tags über den NFO-Pfad *entfernt* — genau das darf es nicht tun (R4).

**R4 — Wann ist „Remove managed Tags" sicher?**
- **Sicher**, wenn: (a) Entfernen ausschließlich über **targeted `TagService Delete`** (nicht NFO-Block-Clear) und (b) der verwaltete Tag einen **reservierten, eindeutigen Präfix** trägt (Ownership-Konvention, z. B. `mw-kinder`).
- **Nicht sicher**, wenn: ein generischer Tag-Name („Kinder") ohne Präfix verwendet wird — dann ist ein manuell gesetzter gleichnamiger Tag nicht unterscheidbar und würde mitentfernt.
- **Rest-Risiko** bleibt die Präfix-Kollision (Nutzer setzt manuell „mw-kinder"). Durch Präfix minimiert; für harte Garantie wäre ein separates „managed tags"-Register (Sidecar/DB-Liste der Tool-gesetzten Tags) nötig — pragmatisch aber Overkill; Präfix + targeted API genügt. **Verboten bleibt** jeder NFO-Block-Clear für Tags.

**R5 — 120 Folgen + season.nfo: erledigt.** Da der Serien-Tag die ganze Serie freischaltet und FSK pro Episode korrekt nachblockt, werden season.nfo und Folgen-Tags **nicht angefasst**. Die season.nfo-Cache-/Erstellungs-Falle bleibt technisch real, ist aber für diesen Use-Case **irrelevant** geworden — ein weiteres Argument, sie nicht zu bauen.

**R6 — unrated/blocked-Default.** Unrated Filme/Serien sind blockiert (deny-by-default) — sicherheitlich korrekt. Tag-2-UX-Falle: neue Imports ohne Tag+FSK sind in der Kinder-Ansicht **unsichtbar, nicht „fehlend"**. Die UI muss das als gewollten Zustand erklären und den Tag vor dem ersten Indexing setzen (Workflow-Anforderung, kein Bug).

**R7 — Bulk-Concurrency/Offline (unverändert, neu gewichtet).** Fingerprint-Guard bleibt nötig, aber der Primärweg ist jetzt API — die Race-Gefahr verlagert sich von „NFO-Patch kaskadiert" zu „API-Zustand vs. DB-Stand bei parallel laufenden Transfers". Es gibt weiterhin **keine Tag-Pending-/Retry-Queue** (analog zu `emby_pending` für Kollektionen); ohne sie gehen Offline-Tag-Pushes verloren. Da API-first nur 1 Call/Item ist, sinkt die Last, aber das Offline-Resume-Risiko bleibt vollständig bestehen.

## 4. Rollen-Konflikt

Kein Konflikt mit anderen Rollen im Paket. Ich flagge ausschließlich meine **eigene frühere NFO-first-Empfehlung als widerlegt** (R1/R2) und korrigiere sie auf **API-first mit NFO-Durability-Backup nur für Serien**.

## Offener Informationsbedarf

`Keine.` — die für meine Risikoentscheidung nötigen Fakten (Granularität, Version, Payload-Verhalten, MetadataSavers, Provenienz-Basis) sind jetzt vollständig. Verbleibende Punkte (exakte Serien-Add-Payload, „managed tags"-Register-Option, unrated-Workflow) sind **Bauplan-Prüfhinweise**, keine fehlenden Fakten für diese Risikoprüfung.

# Welle 2 — Pre-Mortem (strikt anonym, A und B als getrennte Alternativen)

Beide Vorschläge werden nur gegen die unveränderlichen Fakten geprüft, ohne Herkunfts-/Rollenbezug. Kein formales Abnahmeurteil.

---

## Vorschlag A — Explizite Freigabe ohne Regel-Automatik

**Wahrscheinlichste Scheiterkette.** A scheitert nicht an Über-Automatisierung, sondern an **Passivität plus Tag-Drift**: Der feste Whitelist-Tag wird einmal gesetzt. Wenn das Kinderprofil in Emby umbenannt wird oder der Tag-Name nicht mehr exakt mit dem im Profil erlaubten Tag übereinstimmt, meldet das Tool weiterhin „freigegeben", während die Kinder-Ansicht leer ist. Der einzige Hebel für Bestand ist der **bewusst gestartete Dry-Run** — der wird im Familien-Alltag vergessen. Gleichzeitig hängt der Intake an einem Tag, der **nur im finalen Schritt 4/5 sichtbar** ist und dort im Dichtestress durchgeklickt wird → Titel kommen ungetaggt rein und sind wegen deny-by-default (unrated/kein Tag = blockiert) unsichtbar. Zweite Bruchlinie ist die **Serien-API/NFO-Divergenz**: A schreibt Serien zusätzlich über einen additiven NFO-Durability-Pfad. Da Serien-`Saver=[]` ist, entstehen zwei Wahrheiten (DB sichtbar vs. NFO leer); ein FullRefresh oder Bibliotheks-Neuaufbau entfernt den Tag, ohne dass A einen konsistenten Stand zum Nachziehen hat (kein Retry-Queue, keine Entfernung).

**Frühe Warnzeichen.** (1) „Film/Serie fehlt in der Kinder-Ansicht" trotz grüner Freigabe im Tool. (2) Serien verschwinden nach einem FullRefresh/NAS-Wartungsfenster. (3) Die Zahl erwarteter vs. tatsächlich sichtbarer Titel driftet, ohne dass das Tool es meldet (kein Abgleich).

**Konkrete begrenzende Schutzmaßnahme.** (a) **Read-back-Pflicht nach jedem `Tags/Add`**: Nach dem 204 das Item neu laden und verifizieren, dass der erwartete Tag tatsächlich am Item hängt — 204 heißt „angenommen", nicht „sichtbar". (b) **FSK als erzwingendes Gate** im finalen Schritt (kein Durchklicken ohne bewusste Freigabe/Verweigerung). (c) Für Serien: NFO-Durability-Pfad **nur als read-only-Backup**, nie als zweite Schreibquelle; Primärzustand bleibt die Emby-DB.

**Verbleibender Trade-off.** Minimal und frei von Entfernungs-/Radarr-Risiko, aber **hohe manuelle Wartungslast**: Kind sieht Titel erst nach einem manuell gestarteten Bestands-Dry-Run; Drift wird spät erkannt. Einfachheit ist hier der Preis für fehlenden Abgleich.

---

## Vorschlag B — Begrenzte automatische Zuordnung + Bestands-Synchronisierung

**Wahrscheinlichste Scheiterkette.** B scheitert an **aktiven Nebenwirkungen**, nicht an Passivität. Erstens **„falsch automatisch erlaubte Titel" + Ownership-Lücke beim Entfernen**: Kategorie-/Sammlung→Tag-Zuordnung erzeugt viele Tags, deren Herkunft (automatisch vs. manuell) nicht mehr eindeutig ist. B erlaubt gezieltes Entfernen „eindeutig als Werkzeug-eigen registrierter" Tags — aber dieses Register ist laut Vorschlag „schlank" und **nicht als harte Vorbedingung durchgesetzt**. Ohne hartes Ownership-Register ist „eindeutig eigen" eine Annahme: Ein manuell gesetzter Tag mit gleichem Namen (oder eine Sammlung, die wie ein manueller Tag heißt) wird beim Entfernen **mitgelöscht** — die Radarr-Falle. Zweitens **Serien-API/NFO-Divergenz unter partial batches**: „auf Bestand anwenden" läuft als viele API-Calls; ein NAS-Offline-Abbruch hinterlässt einen Halbzustand (Teil der Serien getaggt, nur DB, da `Saver=[]`). Die Offline-Vormerkung ist „nur sichtbar und idempotent" — ohne persistierten, exakt wiederaufsetzbaren Fortschritt ist das kein echter Resume-Punkt; nach dem nächsten FullRefresh verschwinden Serien-Tags, die nie in der NFO ankamen. Drittens **UI-Schritt-Drift**: „automatische Herkunft knapp sichtbar" in einem bereits dichten Schritt 2 erklärt dem Nutzer nicht, warum ein Titel getaggt wurde → Überraschung → manuelle Korrekturen, die die Ownership weiter verwischen.

**Frühe Warnzeichen.** (1) Titel erscheinen in der Kinder-Ansicht, die nie bewusst freigegeben wurden. (2) Konflikte beim Entfernen: Herkunft (manuell vs. automatisch) nicht unterscheidbar. (3) Halbstände nach NAS-Unterbrechung; Serien nach Bibliotheks-Neuaufbau verschwunden. (4) Kategorie-/Sammlung-Umbenennung reißt die Zuordnung, Tag-Name driftet vom erlaubten Profil-Tag weg.

**Konkrete begrenzende Schutzmaßnahme.** (a) **Hartes Ownership-Register als Vorbedingung**: jeder Tool-gesetzte Tag wird pro Item/Name registriert; Entfernen nur erlaubt, wenn der Tag im Register steht UND der aktuelle Emby-Wert identisch ist — ohne Register kein Entfernen-Befehl. (b) **Persistierter, idempotenter Batch-Fortschritt** (nicht nur „sichtbar"), damit ein partial batch exakt wiederaufsetzbar ist. (c) **FSK-Auswertung beim Zuordnen erzwingen**: unrated/nicht-FSK wird nie automatisch getaggt, sondern als „fehlt" markiert.

**Verbleibender Trade-off.** Deckt Bestand und Intake automatisch ab (weniger manuelle Last), aber die Mechanismen, die es lösen (Ownership, idempotente Batches), sind zugleich seine Schwachstellen. Automatik ist hier der Preis für die Pflicht zu einem harten Register und sauberer Resume-Semantik — sonst wird B zur Quelle von Radarr-Falle und Halbständen.

---

## Vergleichende Empfehlung

**Empfehlung: Vorschlag A als Ausgangsbasis.**

**Wichtigster Grund — die Fehlerrichtung in einem Sicherheits-Kontext.** Das Feature ist ein Kinder-Schutz-Filter mit deny-by-default. A scheitert im schlimmsten Fall an **Unsichtbarkeit** (Kind sieht zu wenig — ärgerlich, aber der Schutz bleibt intakt). B scheitert im schlimmsten Fall an **aktiver Fehl-Freigabe und an der Zerstörung fremder/manueller Tags** (Ownership-Lücke beim Entfernen, Halbstände). In einem Szenario, in dem Eltern sich auf den Filter verlassen, ist die zweite Fehlerklasse deutlich gravierender: Sie untergräbt das Vertrauen in den Schutz und kann fremde manuelle Arbeit zerstören. Da B's Automatik ihre eigene Absicherung (hartes Ownership-Register, persistierter Batch-Fortschritt) erst voraussetzt, trägt B von Beginn an mehr ungelöste Vorbedingungen als A.

Die zwei A-spezifischen Schwächen (Passivität/Drift) sind gezielt und ohne B's Risiko adressierbar — Read-back-Verifikation nach jedem `Tags/Add` (204 ≠ sichtbar) und, falls je Entfernen nötig wird, ein hartes Ownership-Register für den *einen* festen Kind-Tag. Das ist keine Mischung der Vorschläge, sondern eine klar markierte Härtung von A; B's Kategorie-/Sammlung-Automatik und sein Entfernen im Bestand bleiben außen vor.
