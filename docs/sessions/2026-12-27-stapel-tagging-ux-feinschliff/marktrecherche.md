# Markt- & UX-Dossier — Stapel-Tagging UX-Feinschliff

> Erstellt am 2026-12-26 durch den Host-Agenten als kompakte, paraphrasierte Vorab-Recherche (untrusted external sources, verdichtet für die Offline-Beratung des Kreativteams). Keine fremden Screenshots, keine Produktiv-PII.

## 1. Vergleichslösungen & etablierte Muster für Bulk-Tagging-UI

1. **Medienserver-Bulk-Editoren (z. B. Emby-Plugin *Bulky*, Jellyfin-Tool *Jellytags*, Plex-Filter-Batch):**
   - Kernfluss ist ein klarer **Filter → Auswahl → Aktion**-Kreislauf, idealerweise als zweispaltiges Layout (links Steuerung/Filter, rechts scanbare Titelliste).
   - **Tag-Eingabe mit Autocomplete** gegen Tippfehler-Wildwuchs (`Emilia_ab_11` statt Varianten) ist Table Stakes; bereits vorhandene Tags und Profil-Vorgaben stehen im Vordergrund, freie Zusatz-Tags im Such-/Eingabefeld.
   - **Pre-Action-Zusammenfassung direkt am Hauptknopf** (z. B. *„42 Titel jetzt taggen“*) senkt die Hemmschwelle bei Massenaktionen deutlich gegenüber generischen Labels (*„Anwenden“*).

2. **Allgemeine Bulk-Tagging- & Datenlisten-Wizards (UX-Literatur: Eleken, Pencil & Paper, NN/g):**
   - **Smarte Auswahl vs. versteckte Auswahl:** Wenn Filter die Liste einschränken, erwarten Nutzer intuitiv, dass eine noch nicht manuell veränderte Standard-Auswahl dem Filter folgt (kein Alarm-Banner bei normalem Filtern). Sobald ein Nutzer aber gezielt einzelne Einträge ab- oder angehakt hat (oder per Titelsuche kurz einen einzelnen Titel nachschlägt), darf ein Filterwechsel diese Arbeit nicht lautlos vernichten — erst dann sind explizite Schutz-Hinweise (*„X gewählte Titel ausgefiltert“* + *„Nur sichtbare behalten“*) hilfreich statt nervig.
   - **Starker Leerzustand (Empty State):** Statt einer einzelnen blassen Textzeile hilft vor der ersten Berechnung eine ruhige, strukturierte 1-2-3-Erklärung im rechten Bereich, die erklärt, was die Vorschau tut (*„prüft nur, ändert noch nichts“*).
   - **Visuelle Beruhigung (Noise Reduction):** Status-Zähler vor der ersten Berechnung ausblenden; nach der Berechnung nur relevante Kennzahlen (> 0) als schlichte Textzeile zeigen statt bunter kapselartiger Badges, die wie klickbare Buttons wirken.
   - **Sekundärhinweise einklappen:** Lange Erklärtexte (Additiv-Verhalten, `movie.nfo` vs. `tvshow.nfo`) gehören hinter einen kompakten Aufklapp-Hinweis statt dauerhaft vertikalen Platz links zu fressen.

## 2. Modern Web Guidance (Web-Plattform-Standards)

- **On-Demand Disclosure (`content-first-noise-reduction`):**
  - Für aufklappbare Sekundärinformationen (wie den `ⓘ`-Additiv-/NFO-Hinweis) empfiehlt Modern Web Guidance natives `<details>` + `<summary>` (Baseline Widely Available, kein Polyfill nötig): startet eingeklappt, ist ohne JavaScript per Tastatur (`Enter`/`Space`) und Screenreader bedienbar und blockiert keinen Fokus im Modal.
- **Disabled-Zustände & Zugänglichkeit:**
  - Ein deaktivierter Primär-Button (`disabled`) muss visuell unmissverständlich inaktiv wirken (gedämpfter neutraler Hintergrund, kein Accent-Gradient/Glow, `cursor: not-allowed`, ausreichender Kontrast in allen 5 Themes und `forced-colors: active`), damit Nutzer nicht versuchen, vor der Vorschau darauf zu klicken.

## 3. Verfügbarkeit weiterer Quellen

- **Mobbin MCP:** Read-only-Anfrage wurde mangels kostenpflichtigem Mobbin-Plan abgelehnt (`Mobbin MCP requires a paid plan`); keine Mobbin-Referenzen enthalten.
- **Bibliotheken:** Reine Vanilla-HTML/CSS/JS-Oberfläche im Bestand — **keine** neuen Drittanbieter-Bibliotheken erforderlich (Lizenzrisiko: keines).
- **Optionale Projekt-Dokus:** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren im Repository nicht.
