> **Archiv — ungekürzter Rohoutput** · Rolle: `advocatus` · Session: 2026-11-29-inbox-rundum · Modus: `beratung` · Task-ID: ses_dd9a00138ffeXui3zE3d9lw7xz
> Inhalt unterhalb dieser Trennlinie wird wörtlich übernommen (inkl. der einleitenden Verifikationsnotiz des Agenten).

---

Ich habe die kritischen Stellen gezielt verifiziert (project_api.py Z. 1193–1571, processor.py Z. 360–620 / 940–999 / 1780–1994, trash.py komplett, helpers.py Z. 798–909, mw_metadata.py Z. 2790–2859, app.js Z. 253–261 / 12491–12796 / 13947–14299). Die Fakten aus dem Paket bestätigen sich; einige Details verschärfen sich sogar. Hier mein Rohoutput.

---

# advocatus — Rohoutput (2026-11-29, Modus beratung)

## 1. Kernthesen

1. **Der blinde 30-s-TTL-Cache ist ein doppelter Lügner.** `_inbox_cache` (project_api.py Z. 1193/1323) hat weder Lock noch Invalidierung. Flask ist threaded → zwei zeitgleiche `/api/inbox/analyze` (6-s-Polling + manueller Refresh) passieren bei kaltem Cache beide die `now - _inbox_cache_time < 30`-Prüfung und feuern **zwei volle `os.walk`- + ffprobe-Kaltstarts parallel ab**. Gleichzeitig suggeriert jede geplante „Aktualisiert vor…"-Anzeige Frische, die der Server gar nicht hat: Er bedient blind die letzte Rechnung, auch wenn längst ein Job Dateien verschoben hat. Der Cache ist zugleich *unter*schutz (Races) und *über*vertrauenswürdig (falsche Frische).

2. **Der Hygiene-Fix #81/#68 wird nicht durch „Thumb mitnehmen" gelöst, sondern durch die Frage, wer wann welche Ordner löschen darf.** `_finalize_job` (Z. 382) hat den `if current_dir != inbox_root`-Guard — für `files[]`-Jobs ist `current_dir == inbox_root` (Z. 961), also wird die Endbereinigung **nie** erreicht. Die eigentliche Gefahr ist nicht der liegengebliebene Thumb, sondern dass jede Aufräum-Logik, die „leere Ordner unter `inbox_root`" löscht, zwangsläufig fremde, parallel laufende Projekte treffen kann (siehe #68: `cleanup_empty_dirs=True` über den ganzen `inbox_root`).

3. **Es gibt drei verschiedene Video-Endungslisten im selben Pfad** — und keine davon ist die Wahrheit. `get_inbox_suggestions` zählt mit 6 Extensions (`video_exts`, Z. 1340) die `video_count`, erkennt aber `single_video` über `GROUP_VIDEO_EXTENSIONS` (10 Extensions, Z. 1361). `_finalize_job` und `safe_move_recursive` nutzen wieder lokale 10er-Tupel. Ein `.m2ts`/`.flv`/`.wmv` ist in der Einzelvideo-Erkennung drin, in der Zählung aber nicht. Jede „kein weiteres Nicht-Sample-Video"-Prüfung, die auf einer *anderen* Liste basiert als der Verarbeiter, wird entweder zu viel oder zu wenig löschen.

4. **„Kein weiteres Nicht-Sample-Video" ist eine TOCTOU-Falle.** `find_sample_video_files` (helpers.py Z. 803) erkennt Sample über Namensbestandteil (`sample`, case-insensitiv) **oder** Größe <300 MB bei mind. einer Datei >300 MB. Es hat **keinen** Bezug zu laufenden Jobs (#95-Status `queued/running/pausing/paused/cancelling`, #72 Pkt. 9: Gruppenjobs melden `project_name:""` und sperren ihre Ordner nicht). Ein Job, der während der Aufräum-Prüfung noch eine Datei in demselben Quellordner hält, wird nicht gesehen.

5. **Der ehrlichste Zustand ist der, der nichts behauptet, was er nicht hält.** Jede Optimistic-UI („Struktur sofort, Codec später") ist dann korrekt, wenn sie „Codec: lädt…" sagt statt leer zu sein — und dann falsch, wenn die Zeile, auf die der Nutzer klickt, beim Klick schon nicht mehr existiert (Job fertig, Ordner in Quarantäne). Die geplanten Transparenz-Features sind gut, aber nur mit **Invalidierungs-Ereignissen statt Zeitstempeln** ehrlich.

## 2. Risikoregister

| # | Risiko | Klasse | Schwere | Eintrittswahrsch. | Konkrete Sicherungsmaßnahme |
|---|--------|--------|---------|-------------------|------------------------------|
| R1 | Doppelter ffprobe-Kaltstart: `_inbox_cache` ohne Lock, zwei Requests parallel | Concurrency | **wichtig** | mittel–hoch (Polling + Refresh überlappen leicht) | Single-flight-Guard: `_inbox_computing`-Flag + `threading.Lock`; zweiter Request wartet oder bekommt den in-flight-Request zurück. Verifizierbar per Log-Zeile „analyze skipped, cache computing". |
| R2 | Blindes TTL ohne Invalidierung → Frontend zeigt nach Job-Ende veraltete Inbox | Concurrency/UX | **wichtig** | hoch (jeder Job verschiebt Dateien) | Gezielte Invalidierung statt TTL: `invalidate_inbox_cache()` am Job-Ende (processor-Thread) + optional mtime-Stempel als Fallback. „Aktualisiert vor"-Anzeige **nur** aus dem tatsächlichen `_inbox_cache_time`, nie geschätzt. |
| R3 | Race „Job schreibt noch um ↔ Frontend pollt nach Invalidierung" → halb-umbenannte `_neu.mkv`/halb-verschobene Companions sichtbar | Concurrency | **wichtig** | mittel (Invalidierung zu früh) | Invalidierung **nach** vollständigem `commit_job_manifest`/Abschluss, nicht während der Moves; `_neu.mkv`-Tempfiles vom Scan ausschließen (Dateiname endet auf `_neu.mkv"). |
| R4 | #81: `{clean_title}-thumb.jpg` wird generiert (mw_metadata.py Z. 2793) aber nicht in `episode_allowed_files` (processor.py Z. 1960) → bleibt im `inbox_root` liegen | Datei-Hygiene | **wichtig** | hoch (jeder files[]-Job mit Thumb-Provider) | `episode_allowed_files.add(f"{clean_title}-thumb.jpg")` ergänzen; Achtung: Thumb wird nur bei Nicht-`manual`-Providern geschrieben → Guard, dass nur bei existierender Datei aufgenommen wird. |
| R5 | #81: `_finalize_job`-Guard `current_dir != inbox_root` (Z. 382) überspringt die Quellordner-Bereinigung für files[] komplett; Sample-/Release-Beifang (`.sfv/.txt/Sample/`) bleibt | Datei-Hygiene | **wichtig** | hoch (Standard-flow files[]) | Quellordner nach Erfolg in Quarantäne, aber **nur** unter der Bedingung in Leitfrage 4 (kein weiteres Nicht-Sample-Video, kein aktiver Job-Anspruch). Siehe §3. |
| R6 | #68: `cleanup_empty_dirs=True` bei Einzeldatei (Z. 1992) läuft über den ganzen `inbox_root` und verschacht **fremde** leere Projektordner | Datei-Hygiene | **kritisch** | mittel (nur bei Einzeldatei direkt im Inbox-Root) | `cleanup_empty_dirs` für den Einzeldatei-Fall **niemals** auf `inbox_root`-Ebene; stattdessen `src_dir` auf den konkreten Quellordner begrenzen oder `cleanup_empty_dirs` nur, wenn `current_dir != inbox_root`. |
| R7 | „Kein weiteres Nicht-Sample-Video"-Prüfung nutzt falsche/inkonsistente Endungsliste → löscht zu viel (übersieht `.m2ts` als echtes Video) oder zu wenig | Datei-Hygiene | **wichtig** | mittel | Eine gemeinsame Konstante (z. B. `GROUP_VIDEO_EXTENSIONS`) für Prozessor, `_finalize_job` und Scan verwenden; die 6er-Liste in `get_inbox_suggestions` (Z. 1340) mit der 10er-Liste konsolidieren oder explizit als „nur Anzeige-Zählung" dokumentieren. |
| R8 | Sample-Detektion inkonsistent: `sample/`, `SAMPLE`, `.sample.mkv`, Ordner „Sample" (#90 R1) vs. <300-MB-Regel (#90 R3) — Clip <300 MB wird kommentarlos ignoriert | Datei-Hygiene/UX | wichtig | mittel | `find_sample_video_files` als einzige Quelle der Wahrheit in **jede** Lösch-/Verschiebe-Entscheidung einbeziehen; Clip <300 MB nicht still ignorieren, sondern als „Sample vermutet" in der UI markieren. |
| R9 | Symlinks: `os.walk` in `_finalize_job`/`safe_move_recursive` ohne explizite Symlink-Behandlung → Symlink-File wird als regulär behandelt; Verschieben eines Symlinks ist harmlos, aber „leerer Ordner"-Berechnung kann Symlink-Ziele fälschlich als leer werten | Datei-Hygiene/Security | wichtig | niedrig–mittel | `followlinks=False` explizit setzen; vor jedem `trash`/Move `os.path.islink` prüfen; Symlinks **nie** auflösen und löschen, nur den Link selbst behandeln (Muster existiert bereits in `trash.py`). |
| R10 | EXDEV/Dateisystemwechsel bei `shutil.move`/`os.rename` über SMB (inbox→outbox, outbox→NAS) | Last | wichtig | mittel (je nach Mount-Layout) | `move_with_fallback` (processor.py Z. ~500) ist vorhanden — **verifizieren**, dass jeder Move-Pfad ihn nutzt, nicht nur einzelne; Copy+Delete-Fallback mit Erfolgs-Check und Löschung erst nach vollständigem Copy. |
| R11 | ffprobe-Last: Worst Case 30 Projekte × 10 Dateien bei jedem Cache-Verfall + 5 parallele Workers neben Transcoding/Download | Last | wichtig | mittel–hoch (bei kaltem Cache und 6-s-Polling) | mtime-basierter Codec-Cache (Codec nur neu bei `st_mtime`/`st_size`-Änderung) + zweistufiges Laden (Struktur sofort, Codec lazy im Hintergrund); `max_workers` global begrenzen (nicht nur pro `get_inbox_suggestions`-Aufruf). |
| R12 | SMB-Metadaten: `st_mtime` als Cache-Key — Granularität/Uhren-Drift SMB↔Client; bei Verschieben bleibt `mtime` gleich, Pfad ändert sich → Teil-Cache-Konsistenz | Last/Concurrency | wichtig | mittel | Cache-Key um `st_size` + `st_ino` (falls zuverlässig) ergänzen; bei Pfadwechsel (`inode`/Pfad-Mismatch) den Eintrag invalidieren, nicht den `mtime`-Vergleich allein vertrauen. |
| R13 | `_inbox_cache` prozess-global: bei mehreren Gunicorn/Flask-Workern hat jeder Worker seinen eigenen Cache → Invalidierung über Prozessgrenzen wirkungslos | Concurrency | wichtig | niedrig–mittel (abh. vom Deploy) | Klären, ob **ein** Worker läuft (Einzelnutzer-Alex, Docker). Bei >1 Worker: Invalidierung per Datei-Sentinel (`inbox/.cache-stamp`) oder Cache ganz pro Request mit kurzer TTL. |
| R14 | XSS: `itemDiv.title`/`setAttribute("title")` mit **bereits** escaped String (app.js Z. 14274–14276) → doppeltes Escaping („Law &amp; Order" im Tooltip) | Security/UX | kosmetisch | hoch (bei jedem Titel mit `&`/`<`) | `.title`-Property bekommt den **rohen** String; nur in `innerHTML`-Template-Literals escapen. Systematisch: jede Interpolation in `renderSmartInboxList` prüfen, ob sie in HTML-Kontext (escapen) oder Property/setAttribute-Kontext (nicht escapen) landet. |
| R15 | Fehlendes Escaping in noch nicht geprüften Feldern (Sortier-/Gruppenschlüssel `group_key`, `data-project`-Rücklese, `typeBadge`/`badgeColor`-Aufbau) | Security | wichtig | niedrig–mittel | `group_key`/`data-*`-Attribute durchgängig `escapeHTML`n (bereits teilweise, Z. 14022); Rücklese per `querySelectorAll('[data-project="…"]')` gegen Anführungszeichen im Dateinamen absichern (Attribut-Selektor-Escaping oder `data-*` als Set, nicht String). |
| R16 | Pfad-Confinement bei „Neu scannen"/Quarantäne-Aktionen: `…/`-Traversierung, Case-Collisions auf SMB (Groß-/Kleinschreibung), Symlink-Traversierung aus `inbox_root` | Security | **kritisch** | niedrig (aber katastrophal) | `validate_group_files` (helpers.py Z. 828–894) ist solide (Traversal-, Absolut-, Realpath-, `is_path_allowed`-Checks) — **als Vorlage für alle neuen Aktionen** nutzen. Quarantäne-Trigger für ein Projekt: `os.path.realpath` + `commonpath` gegen `inbox_root` erzwingen, bevor `send_to_trash` (das selbst nochmal `get_allowed_roots` prüft, trash.py Z. 84). Case-Collisions: SMB-case-insensitive Lookup berücksichtigen (Kollisions-Merge-Strategie, nicht stilles Überschreiben). |
| R17 | UX: Optimistic-UI „Struktur sofort" → Klick auf Zeile, die beim Klick nicht mehr existiert (Job fertig, Ordner weg) | UX | wichtig | mittel | Vor jedem Start (Serie/Film) die `project`-Referenz serverseitig revalidieren; bei 404 die Liste neu laden statt stumm fehlschlagen. Klick-Handler müssen mit „Zeile veraltet" umgehen. |
| R18 | „Aktualisiert vor X"-Anzeige lügt bei blindem TTL-Cache | UX | wichtig | hoch | Anzeige nur aus echtem `_inbox_cache_time`; bei aktivem „Neu scannen"-Lauf „wird aktualisiert…" zeigen, nicht eine alte Zeit. |
| R19 | Regression: Sidebar↔Smart-Inbox-Verschmelzung — `selectProject`/Detailansicht/Film-Wizard hängen an Sidebar | Regression | wichtig | mittel | Vor jedem Umbau die Referenzen auf Sidebar-Elemente (IDs/Handler) greppen und einen Rückwärts-Kompatibilitäts-Shim behalten oder alle Flows in einem Schritt umhängen. Nicht „entfernen und dann merken". |
| R20 | Quarantäne-Button pro Zeile ohne Undo (#72 Pkt. 10b?) — irreversibel, kein Undo bekannt | UX/Datei | wichtig | hoch (Fehlklick auf Nachbarzeile) | Quarantäne in `send_to_trash` ist technisch reversibel (Papierkorb/`.medienwerkzeug-trash`), aber kein UI-Undo. Vor Freigabe: Confirm-Dialog mit Zielordner-Namen + „Nur wenn nicht aktiv verarbeitet"-Guard. |

## 3. Edge-Cases Hygiene-Fix (#81/#68) — enumeriert, inkl. Abbruch/Pause-Matrix aus #95

**Vorab, verifiziert:** Der Kern von #81 ist zweiteilig: (a) Thumb bleibt liegen, weil `episode_allowed_files` (Z. 1960) nur `{clean_title}.nfo` kennt; (b) die Quellordner-Bereinigung wird für `files[]` nie erreicht, weil `_finalize_job` den Guard `current_dir != inbox_root` (Z. 382) hat und `files[]`-Jobs `current_dir = inbox_root` setzen (Z. 961). Beides muss getrennt gefixt werden — der Thumb-Fix ist trivial, der Ordner-Fix ist die riskante Stelle.

Die „losen Thumbs umziehen + Quellordner nach Erfolg in Quarantäne, nur wenn kein weiteres Nicht-Sample-Video"-Lösung muss diese Fälle bestehen:

1. **Zielordner hat bereits `{clean_title}-thumb.jpg`** (Kollision im Outbox-Ziel): `safe_move_recursive` → `move_with_fallback` überschreibt/überschreibt nicht; wenn der Ziel-Thumb ein anderes Bild ist (z. B. neuere Folge mit gleichem `clean_title`), wird er geklaut. **Maßnahme:** Vor dem Move `os.path.exists(outbox_thumb)` prüfen; bei Kollision nicht überschreiben, sondern umbenennen oder loggen+skippen. NFO hat bereits einen Kollisions-Schutz (Z. 1786 `raise RuntimeError`), der Thumb nicht.

2. **NFO/Thumb-Pairing im Ziel divergiert:** Thumb wird nur bei Nicht-`manual`-Providern geschrieben (mw_metadata.py Z. 2835 `return {"nfo": needs_nfo, "thumb": False}`), NFO immer. **Maßnahme:** `episode_allowed_files` nur den Thumb hinzufügen, wenn `os.path.exists(os.path.join(current_dir, f"{clean_title}-thumb.jpg"))` — sonst fängt `allowed_files` einen nie existierenden Namen und das ist harmlos, aber nicht sauber.

3. **Parallel gestarteter Job (6-s-Polling + schneller Klick) verarbeitet dieselbe Datei/Ordner:** Job A ist fertig und will den Quellordner in Quarantäne schieben, Job B (noch `running`/`paused`) hält eine Datei daraus. Der 6-s-Poll in Kombination mit einem „Alle verarbeiten"-Klick macht das nicht hypothetisch. **Maßnahme (Pflicht):** Aufräum-Logik muss vor dem `trash` die aktiven Job-Claims prüfen (Job-Registry/`activeProjectsProcessing`-Äquivalent auf Server-Seite). Solange #72 Pkt. 9 (Gruppenjobs mit `project_name:""`) nicht behoben ist, kann man sich **nicht** auf `project_name` verlassen → Datei-Claim-Liste über `files[]`-Pfade führen.

4. **„Kein weiteres Nicht-Sample-Video" zuverlässig erkennen:**
   - Endungsliste: muss **identisch** zur Prozessor-Liste sein (10 Extensions), nicht die 6er aus `video_exts`.
   - Sample-Vielfalt: `sample`-Namensbestandteil (case-insensitiv, auch Ordnersegment), `.sample.mkv`, Ordner „Sample" (#90 R1), plus <300-MB-Regel (helpers.py Z. 803–825). Die `_finalize_job`-Prüfung (Z. 384–391) kennt **nur** die Endung — keine Sample-, keine Größen-Logik. Das ist die Inkonsistenz, die hier zuschlagen kann.
   - TOCTOU: Prüfen **und** Verschieben müssen im selben kritischen Abschnitt liegen (Lock), sonst kann zwischen `os.walk` und `send_to_trash` ein paralleler Job eine Datei hineinlegen.

5. **Abbruch/Pause-Matrix (#95):**
   - **`cancelling`/lauter Abbruch:** `_neu.mkv`-Tempfiles (Z. 1856) und halb-verschobene Companions bleiben zurück (#68). Aufräum-Logik darf einen **abgebrochenen** Quellordner **nicht** in Quarantäne schieben, solange `_neu.mkv` oder halb-verschobene Video-Dateien drin sind (Datenverlustgefahr: die konvertierte Datei ist evtl. noch nicht im Outbox manifestiert).
   - **`paused`/`pausing`:** Job hält Dateien; Quellordner darf nicht als „leer" gewertet werden. Aufräumen nur für Status `done`/`failed-final`, nie für `queued/running/pausing/paused/cancelling`.
   - **`queued`:** Datei ist noch gar nicht angefasst — Quarantäne durch Nutzer (R20-Button) muss den Queued-Claim kennen, sonst verschiebt man eine Datei, die ein gleich startender Job erwartet.

6. **Symlinks im Quellordner:** Ein Symlink-File (z. B. `Show.mkv → /media/echte-datei.mkv`) wird von `os.walk` als Datei gelistet. `safe_move_recursive` würde den Symlink selbst verschieben (harmlos), aber die „leer"-Berechnung und die „kein Video mehr"-Prüfung werten ihn evtl. als echtes Video. **Maßnahme:** `followlinks=False` + `os.path.islink`-Ausschluss in der Nicht-Sample-Video-Prüfung.

7. **EXDEV:** `send_to_trash` verschiebt in `.medienwerkzeug-trash` **auf demselben Mountpoint** (trash.py `_get_mount_point`), daher dort kein EXDEV-Risiko — gut. Das Move in den Outbox (`dest_dir_outbox`) kann aber mountübergreifend sein; `move_with_fallback` existiert, muss aber für jeden Move-Pfad (nicht nur einzelne) durchgängig genutzt werden. Verifizieren.

8. **Quellordner ist `inbox_root` selbst (Einzeldatei direkt im Root):** Hier darf **niemals** der Ordner selbst in Quarantäne — die Bedingung „nur Quell-Unterordner, nie `inbox_root`" muss explizit im Code stehen (analog `cleanup_empty_dirs`-Guard Z. 612 `if root == src_dir: continue`).

## 4. Blocker-Signal: Was MUSS vor jeder Umsetzung geklärt sein

Vor dem Schreiben von Code sind diese Punkte **design-frage**- bzw. **sicherheits-frage**-Kandidaten (Alex entscheidet, nicht der Worker):

1. **[sicherheits-frage] Wer darf welche Ordner wann löschen?** Konkret: Ist es akzeptabel, dass eine Aufräum-Logik Quell-Unterordner unter `inbox_root` in die Quarantäne schiebt, obwohl dort evtl. ein *fremder* (parallel gestarteter, aber nicht über `project_name` erfasster) Job arbeitet? Antwort bestimmt, ob wir eine **Datei-Claim-Registry** einführen müssen (Aufwand) oder uns auf strikte „nur mein Quellordner, nur nach `done`, nie bei aktivem Job"-Heuristik verlassen (Restrisiko).

2. **[design-frage] Wo hängen die Invalidierungs-Hooks?** Processor-Thread vs. Flask-Request-Kontext sind getrennt. Invalidierung per `invalidate_inbox_cache()` ist einfach, aber das Race „Invalidieren *während* der Job noch umzieht" (R3) muss entschieden werden: invalidieren erst nach `commit_job_manifest`? Oder Cache pro Request neu, weil eh nur ein Nutzer? Die Wahl beeinflusst, ob der Cache überhaupt bleiben soll.

3. **[sicherheits-frage] Einzelprozess oder mehrere Flask-Worker?** Ohne diese Info ist jede Prozess-globale Invalidierung (R13) möglicherweise wirkungslos. Muss vor dem Cache-Redesign geklärt sein.

4. **[design-frage] Endungslisten-Konsolidierung:** Eine Wahrheitsquelle für „ist das ein Video" (10er-Liste) oder bewusst getrennte „Anzeige-Zählung (6er)" vs. „Verarbeitung (10er)"? Ohne diese Entscheidung bleibt R7 ein Dauerherd.

5. **[design-frage] Quarantäne-Undo:** Gibt es ein Undo für den Zeilen-Button (R20), oder ist „kein Undo, nur Confirm-Dialog" akzeptabel? Konsequenz für die UX-Entscheidung „Button in jeder Zeile".

6. **[design-frage] Was heißt „kein weiteres Nicht-Sample-Video" bei Abbruch/Pause?** Legt die Matrix aus §3 fest: nur `done`/`failed-final` wird aufgeräumt, alles andere nicht — oder gibt es Sonderfälle (z. B. `failed` mit vollständigem Outbox-Manifest darf aufräumen)?

## 5. Was ich trotz Risiken mitgehen würde (beruhigende Freigaben mit Auflagen)

Trotz der obigen Liste ist der Kern der „Rundum-Verbesserung" **nicht** riskant per se — die Grundarchitektur ist solide (pfad-geprüfter `send_to_trash`, `validate_group_files` als Vorlage, `move_with_fallback` vorhanden, `escapeHTML`-Helfer existiert). Konkret würde ich mitgehen bei:

1. **Thumb-Move-Fix (#81a)** — mit Auflage: nur wenn `os.path.exists(...-thumb.jpg)`, plus Kollisions-Guard im Ziel (kein stilles Überschreiben). *Geringes Risiko, lokal begrenzt.*

2. **Single-flight-Guard für `_inbox_cache` (R1)** — mit Auflage: Lock + „cache wird gerade berechnet"-Flag, kein Verhalten sonst ändern. *Entschärft die doppelte ffprobe-Last sofort, ohne Architektur-Umbau.*

3. **Zweistufiges Laden + mtime-basierter Codec-Cache (R11/R12)** — mit Auflage: Codec-Cache-Key = `(mtime, size)`; bei Pfadwechsel invalidieren; `_neu.mkv` vom Scan ausschließen. *Reduziert die NAS-Last messbar und ist ehrlich zur UI („Codec: lädt…").*

4. **`cleanup_empty_dirs` für Einzeldatei auf `src_dir != inbox_root` begrenzen (#68, R6)** — mit Auflage: der `if root == src_dir: continue`-Guard (Z. 612) wird um einen expliziten `inbox_root`-Schutz ergänzt. *Das ist die schärfste, aber klar abgrenzbare Korrektur; ohne sie bleibt ein kritischer Datenverlust-Pfad offen.*

5. **Doppeltes Escaping in `itemDiv.title` beheben (#72 Pkt. 10a, R14)** — mit Auflage: nur den Property-Kontext entescapen, `innerHTML`-Kontexte unverändert lassen. *Kosmetisch, risikofrei.*

6. **Sample-Markierung statt stilles Ignorieren (#90 R3)** — mit Auflage: `find_sample_video_files` als einzige Quelle; Clip <300 MB als „Sample vermutet" sichtbar machen statt kommentarlos zu verwerfen. *Verbessert Vertrauen, kein Datenverlust.*

Was ich **nicht** ohne Klärung der §4-Blöcker freigeben würde: die Quellordner-Quarantäne nach `files[]`-Erfolg (R5/R7/R8/§3) und den Zeilen-Quarantäne-Button ohne Confirm/Undo-Entscheidung (R20). Das sind die beiden Stellen, an denen „aufräumen" in Datenverlust kippt — und beide hängen an Entscheidungen, die nur Alex treffen kann.

---

**Schreibgeschützt bestätigt:** Ich habe keine Dateien verändert. Gezielt gelesen/geprüft: `gui/api/project_api.py` (1193–1571), `gui/workers/processor.py` (360–419, 505–620, 940–999, 1780–1994), `gui/core/trash.py` (komplett), `gui/core/helpers.py` (790–909), `gui/mw_metadata.py` (2790–2859), `gui/static/app.js` (253–261, 12780–12796, 13947–14126, 14260–14299). Restrisiko: `renderSmartInboxList`-Felder `typeBadge`/`metaHtml`/`badgeColor`-Aufbau (vor Z. 14260) habe ich nicht Zeile für Zeile auf Escaping geprüft — dort liegt der systematische XSS-Check (R15) als offene, konkret benannte Prüfaufgabe.