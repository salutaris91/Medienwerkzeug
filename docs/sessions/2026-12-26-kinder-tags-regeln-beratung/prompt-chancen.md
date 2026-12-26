# Kreativteam Chancen-Rückkanal (`Modus: chancen`) — `ROADMAP #126` (Kinder-/Freigabe-Profile, gestraffter Wizard-Schritt 2, Tag-Modal & Emby-Bulk-Tagging)

## 1. Modus, Rollen & strikte Leitplanken

- **Modus:** `Modus: chancen` (rein beratender Produkt-, UX- & Chancen-Rückkanal **nach** grüner Gate-A2-Umsetzung und grünem End-`HEAD`-Review — **keine** technische Code-Abnahme, **kein** `advocatus`, **kein** `ABNAHME: JA/NEIN`, **niemals** `rechercheur` oder `repo-operator` aufrufen!).
- **Zu konsultierende Subagenten (exakt diese 3):**
  1. `scout` (Chancen- & Ausbau-Perspektive — insbesondere für Alex' ausdrücklichen Schwerpunkt: **wie man Bestandsfilme / eine ganze Bestandsbibliothek künftig regelbasiert auswählen/filtern und gezielt taggen kann**)
  2. `produktberater` (Alltags- & Handtest-Blick für Familien-Betrieb, realistische Quick Wins vs. Ballast, Tag-2-Wartungslast bei Regel-Auswahl auf dem Bestand)
  3. `grafiker` (UX-/UI-Prüfung der frisch gebauten Masken — Einstellungen, gestraffter Schritt 2 + Tag-Modal, Bulk-Dialog — plus kompakte UI-Ideen für eine spätere regelbasierte Bestands-Auswahl)
- **Strikte Pfad- & Arbeitsgrenzen:**
  - Lies und schreibe **ausschließlich** unterhalb von `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung` (nutze überall exakte absolute Pfade; niemals `.env*` lesen!).
  - **Optionale Projektdateien (verifiziert):** `docs/designsprache.md` und `docs/ABLAUFPLAN.md` existieren in diesem Projekt **nicht** (nicht danach suchen!).
  - **Schreibziel:** Schreibe **ausschließlich** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/rueckkanal.md` (die Rohoutputs `<rolle>.md` extrahiert der Wächter-Wrapper mechanisch in `chancen/<rolle>.md` — niemals selbst abtippen!). Keine Code-Änderungen!

---

## 2. Gebauter Stand (`main..1b90c91`) & ausdrücklicher Schwerpunkt von Alex

### Genehmigter Plan & Kern-Ergebnis
- **Freigegebenes Briefing:** `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/briefing.md`
- **Status:** Alle 3 Etappen (`E1` `d8d8f76`, `E2` `bde1993`, `E3` `f5d9182`) in Gate A2 je in Runde 1 `APPROVED`; CSS-Nachzug (`1b90c91`, Modal-`z-index`, Bulk-Modal-Sichtbarkeit/-Breite, 5-Theme-Token-Vererbung) durch unabhängiges End-`HEAD`-Review mit `VERDICT: APPROVE` bestätigt (`793` Backend-Tests + `445/445` Frontend-Tests grün).

### Geänderte Produktionsdateien (`main..1b90c91`, ohne gitignorierte/unbeteiligte Dateien)
- **Backend & Core:**
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/persistence.py` (`tag_profiles`, `quick_tags`)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/nfo_mutation.py` (`extract_nfo_tags`, additives `tags_add`)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/emby_connector.py` (`add_item_tags` + Read-back, `fetch_library_items_with_tags`, `fetch_boxset_members_with_tags`, `get_item_tags`, Read-only Emby-User-Profil-Abruf)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/core/tags_batch.py` (neu: Trockenlauf-Preview + add-only Apply für `collection` / `category` / `folder`, `MAX_BATCH_ITEMS=200`, Serien-`tvshow.nfo`-Spiegelung)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/api/system_api.py`, `nas_api.py`, `project_api.py`, `search_api.py`, `queue_api.py`, `gui/workers/processor.py`
- **Frontend & UI:**
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/js/tags_settings_ui.js` (neu: Kinder-/Freigabe-Profile & Schnell-Tags in `#settings-tab-sync` + *„Aus Emby übernehmen“*)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/js/tags_modal_ui.js` (neu: kleines Auswahl-Modal für Schritt 2 mit FSK-Vorschlägen & Vormerken-Hinweis)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/js/tags_batch_ui.js` (neu: Trockenlauf-Bulk-Dialog `#modal-tags-batch-preview` unter `#library-tab-tools`)
  - `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/gui/static/js/film_wizard.js`, `series_wizard.js`, `collections_ui.js`, `nfo_editor.js`, `nfo_ui.js`, `app.js`, `gui/static/index.html`, `gui/static/style.css`
- **Doku:** `API.md`, `ROADMAP.md` (`## 126.`)

### Ausdrücklicher Wunsch-Schwerpunkt von Alex für diesen Rückkanal
Alex hat ausdrücklich gebeten, dass dieser Chancen-Rückkanal vertieft beleuchtet:
> *„wie man das am besten vielleicht für Bestandsfilme oder für eine Bestandsbibliothek anlegt, dass man irgendwie vielleicht nach bestimmten Regeln die Filme aussuchen kann oder was auch immer, um dann Tags zu vergeben.“*

Bitte untersucht dazu gezielt (besonders in Abschnitt 2 & 3):
- Wie kann Alex eine große **Bestandsbibliothek** (hunderte bestehende Filme & Serien auf dem NAS / in Emby) schnell und ohne mühsames Einzeldurchklicken mit passenden Kinder- & Themen-Tags versorgen?
- Welche **Auswahl- & Filter-Regeln** für den Bestand haben im Familienalltag den höchsten Hebel bei minimaler Bedien-Komplexität (z. B. Kombination aus FSK `<= 6` / `<= 12`, Genre wie *Animation/Familie/Abenteuer*, Ausschluss-Genres wie *Horror/Thriller*, *„hat Tag X noch nicht“* / *„hat noch gar kein Kinder-Tag“*, Laufzeit, Sammlung, Ordner/Kategorie, oder manuelle Checkbox-Abwahl einzelner Treffer direkt in der Bulk-Vorschau — statt blindem Alles-oder-Nichts)?
- Wie passt später eine **optionale KI-Vorschlagsrunde** (z. B. *„Prüfe 30 ungetaggte FSK-6/12-Filme anhand Titel + Handlung + Genre und schlage vor: für Kind A / Kind B / nicht geeignet — immer mit menschlicher Bestätigung“*) sauber auf dieselbe Vorschau- & Bulk-Basis?
- Wie greifen bestehende Bausteine wie `collection_matcher.py` oder die jetzt fertige `tags_batch.py`-Trockenlauf-Pipeline dabei elegant ineinander?

---

## 3. Pflicht-Struktur für `rueckkanal.md`

Schreibe `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-tag-regeln-beratung/docs/sessions/2026-12-26-kinder-tags-regeln-beratung/rueckkanal.md` strikt in genau diesen drei Abschnitten (mit klarer Rollenzuordnung `[scout]`, `[produktberater]`, `[grafiker]`):

1. `## 1. Stolpersteine für Alltag & Handtest (falls aufgefallen)` — echte Bedien-, Nutzerfluss- oder Verständnis-Stolpersteine am frisch gebauten Stand (sonst `Keine aufgefallen.`).
2. `## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)` — 1–3 kleine, sofort hochwirksame Verbesserungen (z. B. Einzel-Abwahl per Checkbox in der Bulk-Vorschau oder Schnellfilter *„Nur noch nicht getaggte“*, falls noch nicht drin).
3. `## 3. Spätere Ausbaustufen (ROADMAP-Ideen)` — fundierte, praxisnahe Vorschläge speziell zu Alex' Wunsch nach **regelbasiertem Auswählen & Taggen der Bestandsbibliothek** (inkl. klarem Zuschnitt, UX-Konzept von `[grafiker]` und Abgrenzung gegen Überladung von `[produktberater]`).
