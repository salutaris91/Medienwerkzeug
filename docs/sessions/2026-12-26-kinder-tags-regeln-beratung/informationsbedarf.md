## A. Vom Aufrufer recherchierbar (Code / Markt / UI / Bibliothek)

- [scout] Bitte prüfen, ob es im vorhandenen Code bereits eine pro-Titel-Freigabe-Ausnahme oder einen vergleichbaren Override gibt und wie `match_tags` / `add_match_tag` semantisch verwendet werden. Relevante bekannte Stellen: `gui/core/collections.py`, `gui/core/collection_matcher.py` und `gui/core/nfo_mutation.py`.
- [scout] Bitte lokale, PII-freie Screenshots der Bibliothek-Werkzeug-Ansicht, des FSK-Bulk-Preview-Dialogs und der Zielkategorie-Schritte der Film- und Serien-Wizards bereitstellen, sofern diese Oberflächen lokal aufrufbar sind. Benötigt werden sie, um Platzbedarf, Dichte und die Einordnung des Bulk-Dialogs belastbar zu beurteilen.
- [grafiker] Bitte lokale, PII-freie Screenshots von `#modal-fsk-batch-preview` sowie von Film-Wizard Schritt 2 bereitstellen (wenn möglich zusätzlich Zielschritt und Serien-Wizard), damit die Mockup-Platzierung und die Anpassung an die bestehende Oberfläche beurteilt werden können. Ohne Screenshots bleiben die Mockups ausdrücklich konzeptionell.

## B. Nur von Alex entscheidbar (Produkt / Scope / Blocker)

- [produktberater] Bitte bestätigen, ob die betroffenen Kinder-Konten in Alex' Emby 4.9.5.0 tatsächlich mit „Nur Inhalte mit diesen Tags erlauben“ arbeiten und wie dort die FSK-Grenze eingestellt ist. Emby verknüpft Whitelist-Tag und FSK-Grenze per UND; ohne die konkrete Profil-Einstellung lässt sich nicht beurteilen, ob das Tag allein die gewünschte Freigabe bewirkt.
- [scout] [advocatus] Bitte anhand eines geeigneten Test-Items auf Alex' Emby 4.9.5.0 klären, auf welcher Ebene die Kinder-Ansicht effektiv filtert (Film, Serie, Staffel, Folge oder Kollektion) und ob ein NFO-Rescan vorhandene, manuell in Emby gepflegte Tags ersetzt oder zusammenführt. Diese Live-Fakten bestimmen sowohl die notwendige Serien-Tag-Tiefe als auch, ob NFO-Schreiben ohne Verlust fremder/manueller Tags vertretbar ist. Keine produktive Massenänderung für diesen Test.

**Executive Recommendation:** Erst klären. Empfehlung für die technische Richtung wäre sonst von unbestätigter Emby-Filtergranularität und Tag-Zusammenführung abhängig; insbesondere darf bis dahin keine Serien-Tiefe oder schreibende Sync-Strategie als sicher angenommen werden.
