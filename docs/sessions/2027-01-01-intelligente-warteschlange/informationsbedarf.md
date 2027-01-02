## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)

- [advocatus] Bitte am vorhandenen Transfer-Code (`gui/core/transfers.py` und den belegten Aufrufstellen in `gui/workers/processor.py`) verifizieren und kurz melden, welche Retry-, Pause-/Fortsetzen- und Abbruch-Semantik für NAS- und rclone-Transfers heute tatsächlich existiert. Ohne diesen Ist-Stand lässt sich nicht belastbar abgrenzen, ob eine robuste Ticket-Spur bestehende Fähigkeiten erweitern oder neu einführen müsste.
- [advocatus] Bitte die bereits vorhandenen PII-freien Ansichten unter `docs/sessions/2027-01-01-intelligente-warteschlange/screenshots/` anhand der dort lesbaren Oberfläche knapp beschreiben, soweit sie die aktuelle Versandstatus-/Pausenbedienung, Zielkarten-Toggles und Position des Outbox-Schwellenwerts klären. Die Screenshots liegen lokal im Projekt; keine neuen Screenshots mit realen Konten oder PII erzeugen.

## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)

Keine. Executive Recommendation: Erst die beiden objektiven Ist-Fakten klären; aktuell ist keine Produktentscheidung von Alex nötig. Danach kann die Beratung mit den betroffenen Rollen fortgesetzt werden.
