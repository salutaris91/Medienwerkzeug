# Interner Plan-Review (Runde 2): „Rundum-Verbesserung & Straffziehen der Smart Inbox"

Geprüft wurden die überarbeiteten Fassungen von `briefing.md` und `ALEX_ZUSAMMENFASSUNG.md` gegen sämtliche 10 Findings aus Runde 1 (`plan-review-r1.md`) sowie per erneuter Gegenprobe gegen die betroffenen Backend-Endpunkte (`project_api.py`, `system_api.py`, `processor.py`) und Frontend-Tests.

---

## Ergebnis des Nachprüfungs-Abgleichs (#1–#10 aus Runde 1)

Alle 10 Einwände aus Runde 1 sind vollständig, technisch korrekt und widerspruchsfrei eingearbeitet (`film_wizard.js` im `?v=`-Scope von E1/E3; alle drei Vor-#68/#81-Tests in `test_inbox_group_files.py` + `_finalize_job`-Reihenfolge mit `exclude_job_id`; `API.md` in E1/E3; `get_inbox_suggestions() -> list[dict]` + dynamisches `persistence.get_data_dir_path()`; Geschwister-Zeile `#smart-inbox-filter-bar` oberhalb von `#smart-inbox-sort-bar`; symmetrische `#72 Pkt. 9`-Sperre + Status-Priorität; bedingtes `phase=full` + `?force=1`-Durchgriff + Cache-Pruning; `existed_ep_thumb_before`- & `dst_thumb`-Schutz + Erhalt von `.m4v` in `INBOX_VIDEO_EXT_RE`; Alltagssprache in `ALEX_ZUSAMMENFASSUNG.md` sowie `advocatus R15`-Escaping).

---

## Urteil & Hinweise (Runde 2)

VERDICT: APPROVE
1. [kosmetisch] Ausführungs-Hinweis zu `E1-AK2` (`briefing.md` Z. 52): In der bereits erlaubten Datei `gui/api/system_api.py` neben `_post_profile_logic` (Z. 230) auch die Profil-Verwaltungsroute `api_profiles` (`/api/profiles` POST `save`/`delete`, Z. 865–885) an `invalidate_inbox_cache()` anbinden, damit auch das Löschen eines Serienprofils den Inbox-Cache sofort invalidiert (direkt noch in `briefing.md` ergänzt).
