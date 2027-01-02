---
kind: plan
status: approved
approved_by: alex
approved_on: 2027-01-02
approval_quote: "ja Freigabe mit 2fachen review"
source: roadmap#134
---

# Technisches Briefing: `ROADMAP #134` Nachzug (`?v=176`) — Schritt 2 nur bei fehlenden Pflichtfeldern / Fehlern / Manuell aufklappen

- **Datum:** 2027-01-02
- **Freigabe Alex (Klasse B):** `"ja Freigabe mit 2fachen review"`
- **Fachziel:** In Schritt 2 des Film-/Doku-Assistenten (`#mw-wizard-step-2`) bleibt die kompakte Metadaten-Vorschaukarte (`#mw-wizard-meta-compact-card`) eingeklappt, sobald alle Pflichtfelder vorhanden sind — unabhängig davon, ob die Daten aus einer Quelle (`TMDB`, `OFDB`, `Mediathek`) oder aus mehreren Quellen (`TMDb + OFDb`, inkl. stillem `findCounterpartInSearchResults()`-Auto-Pairing oder Teil-Erfolg einer Quelle) stammen. Automatisch aufgeklappt wird nur bei manueller Eingabe, Gesamt-Abruffehler (`metaLoadFailed`) oder wenn nach Ladeabschluss (`!isMetaLoading`) mindestens ein Pflichtfeld leer geblieben ist (Modus `Film`: `title`, `year`, `plot`, `genres`, `fsk`; Modus `Doku`: `title`, `year`, `plot`, `genres` — fehlende FSK bleibt im Doku-Modus kompakt mit `#mw-wizard-meta-compact-fsk-missing`).

## 1. Verbindlicher Datei-Scope

- **Geänderte Fachlogik-Datei (1):**
  1. `gui/static/js/film_wizard.js` (Vollständigkeits-Check `hasMissingRequiredMetaField()`, `shouldAutoExpandMetaEditor()` ohne `selectedProviders.length > 1`, `allowCollapse = true`-Option in `syncMetaEditorDisclosure()`, `allowCollapse: false` in `applyLocalMetadataToEditor()` & beim Verbleib auf Schritt 2 in `goToStep(2)`, Schritt-2-Nachzug in `setMediaType()`, sowie `?v=175` → `?v=176` in den 3 `./`-Imports)
- **Reiner Cache-Buster-Sync `?v=175` → `?v=176` (8 Produktionsdateien, KEINE funktionale Änderung!):**
  2. `gui/static/index.html` *(ausschließlich `style.css?v=175` → `style.css?v=176` und `app.js?v=175` → `app.js?v=176`; `utilities.css?v=1` UNVERÄNDERT lassen!)*
  3. `gui/static/app.js` *(ausschließlich `?v=175` → `?v=176` in allen `./js/...`-Imports)*
  4. `gui/static/js/nfo_editor.js` *(**STRIKT ausschließlich** `?v=175` → `?v=176` in Zeilen 8–9; `0` Zeilenänderung, `1070 <= 1073` Zeilen, 7-Dateien-Budget `<= 7105` zwingend wahren!)*
  5. `gui/static/js/nfo_ui.js` *(ausschließlich `?v=175` → `?v=176`)*
  6. `gui/static/js/series_wizard.js` *(ausschließlich `?v=175` → `?v=176`)*
  7. `gui/static/js/tags_batch_ui.js` *(ausschließlich `?v=175` → `?v=176`)*
  8. `gui/static/js/tags_manage_ui.js` *(ausschließlich `?v=175` → `?v=176`)*
  9. `gui/static/js/tags_modal_ui.js` *(ausschließlich `?v=175` → `?v=176`)*
- **Doku & Tests (3):**
  10. `ROADMAP.md` *(unter `## 134.` den `?v=176`-Nachzug dokumentieren; **WICHTIG:** bestehenden `?v=174`-Vermerk im Abschnitt `## 134.` zwingend erhalten, da `AK4` `/\?v=174/` prüft!)*
  11. `tests/frontend/roadmap_134_film_wizard_step2_compact.test.js` *(AK2, AK3 & AK4 fortschreiben und um alle neuen Fälle ergänzen)*
  12. `tests/frontend/roadmap_135_inbox_group_jobs.test.js` *(ausschließlich in `AK4` Zeilen 553–572 das hartcodierte `?v=175` auf `getStaticAssetVersion()` aus `./_cache_version.js` mit `Number(v) >= 175` + dynamischem `?v=${v}` umstellen, zusätzlich `0` `?v=175`-Leftovers prüfen; Zeile 610 für den historischen `ROADMAP #135`-Eintrag `/\?v=175/` bleibt unverändert!)*

## 2. Exakte Implementierungs-Spezifikation (`gui/static/js/film_wizard.js`)

### 2.1 Vollständigkeitsprüfung & `shouldAutoExpandMetaEditor()`
- `if (selectedProviders.length > 1) return true;` **vollständig entfernen**.
- Neue Hilfsfunktion direkt vor `shouldAutoExpandMetaEditor()`:
  ```js
  function hasMissingRequiredMetaField() {
      const vals = nfoEditor.getValues();
      if (!String(vals.title || "").trim()) return true;
      if (!String(vals.year || "").trim()) return true;
      if (!String(vals.plot || "").trim()) return true;
      const hasGenre = Array.isArray(vals.genres) && vals.genres.some((g) => String(g || "").trim());
      if (!hasGenre) return true;
      if (currentMediaType !== "doku" && !String(vals.fsk ?? "").trim()) return true;
      return false;
  }

  function shouldAutoExpandMetaEditor() {
      if (!selectedMovie || selectedMovie.provider === "manual") return true;
      if (metaLoadFailed) return true;
      if (!isMetaLoading && hasMissingRequiredMetaField()) return true;
      return false;
  }
  ```
- **Wichtige Details:**
  - `vals.fsk` zwingend via `String(vals.fsk ?? "").trim()` prüfen, damit `"0"` (`FSK 0`) als gültig gefüllt erkannt wird!
  - Während `isMetaLoading === true` gibt `shouldAutoExpandMetaEditor()` für Online-Treffer `false` zurück (kein Auf-/Zuklapp-Flackern während `/api/metadata/fetch` läuft).
  - Kein automatisches Fokus-Setzen beim Auto-Aufklappen (`fromUser: false`), damit parallele Eingaben in Sammlungen/Tags nicht unterbrochen werden. Fokus bleibt exklusiv bei Klick auf `#mw-wizard-meta-compact-fsk-missing` (`-> #mw-wizard-nfo-fsk`) und beim manuellen Einklappen über `#mw-wizard-meta-toggle-btn` (`-> #mw-wizard-meta-toggle-btn`).

### 2.2 Kein Zuklapp-Sprung bei verspätetem `/api/scan-project` / `setProjectContext()` (`allowCollapse`)
- `syncMetaEditorDisclosure` um `allowCollapse = true` erweitern:
  ```js
  function syncMetaEditorDisclosure({ fromUser = false, forceExpanded = null, allowCollapse = true } = {}) {
      if (fromUser) {
          userTouchedMetaEditorToggle = true;
          metaEditorExpanded = forceExpanded !== null ? Boolean(forceExpanded) : !metaEditorExpanded;
      } else if (!userTouchedMetaEditorToggle && !nfoEditor.isDirty()) {
          const nextExpanded = shouldAutoExpandMetaEditor();
          if (nextExpanded || allowCollapse) {
              metaEditorExpanded = nextExpanded;
          }
      }
      ...
  ```
- In `applyLocalMetadataToEditor()` (beide Aufrufe von `syncMetaEditorDisclosure`) übergeben:
  `syncMetaEditorDisclosure({ fromUser: false, allowCollapse: false });`
  Dadurch klappt ein bereits nach `loadMovieMetadata()` wegen fehlendem Feld automatisch geöffneter Editor niemals ruckartig zu, wenn `/api/scan-project` oder `setProjectContext()` später `local_info` nachliefert — während ein erfolgreicher Klick auf `#mw-wizard-retry-btn` (`loadMovieMetadata()` mit `allowCollapse: true`) oder ein Moduswechsel `Film -> Doku` weiterhin regulär in die Kompaktansicht einklappen darf.
- In `goToStep(nextStepNum)`: Vor `currentStep = clamped;` `const wasStep2 = currentStep === 2;` speichern und im Block `if (currentStep === 2)` `syncMetaEditorDisclosure({ fromUser: false, allowCollapse: !wasStep2 });` aufrufen.

### 2.3 Modus-Umschaltung `Film <-> Doku` in Schritt 2 (`setMediaType()`)
- In `setMediaType(nextType, { fromUser = true } = {})` direkt vor `if (currentStep === 3)` ergänzen:
  ```js
  if (currentStep === 2) {
      renderMetaCompactPreview();
      syncMetaEditorDisclosure({ fromUser: false });
  }
  ```
  Damit zieht ein Wechsel `Doku -> Film` (bei leerer FSK: klappt auf) bzw. `Film -> Doku` (bei nur leerer FSK und unberührtem Toggle/Editor: klappt in die kompakte Doku-Karte mit `FSK fehlt · ergänzen` ein) Schritt 2 inkl. Plot-Truncation-Sync sofort nach.

## Akzeptanzkriterien

- [ ] AK 1: Es prüft, dass vollständige Online-Treffer im Modus `Film` (`title`, `year`, `plot`, `genres`, `fsk` inkl. `fsk: "0"`) kompakt eingeklappt bleiben (`#mw-wizard-nfo-editor-container.hidden === true`, `aria-expanded="false"`) — sowohl bei Einzel-Quelle (`TMDB`) als auch bei Mehr-Quellen-Abruf (`TMDb + OFDb` inkl. `findCounterpartInSearchResults()`-Auto-Pairing in Schritt 1) sowie bei Teil-Erfolg (`Teil-Erfolg`-Badge sichtbar), wobei `#mw-wizard-provider-badge` (`TMDb + OFDb`) sichtbar bleibt und Klick auf `#mw-wizard-meta-toggle-btn` den Quellenvergleich öffnet.
- [ ] AK 2: Es prüft, dass im Modus `Film` nach Ladeabschluss (`!isMetaLoading`) jedes einzelne fehlende Pflichtfeld (`title`, `year`, `plot`, `genres` leer, `fsk` leer — jeweils einzeln getestet bei sonst vollständigen 4 Feldern) den Editor automatisch ohne Lade-Flackern und ohne Fokus-Diebstahl aufklappt (`hidden === false`, `aria-expanded="true"`), und dass nach manuellem Zuklappen bei fehlender FSK `#mw-wizard-meta-compact-fsk-missing` auf der Kompaktkarte erscheint und bei Klick wieder aufklappt + `#mw-wizard-nfo-fsk` fokussiert.
- [ ] AK 3: Es prüft, dass im Modus `Doku` (`setMediaType("doku")` bzw. `open({ mediaType: "doku" })`) ein Treffer mit gefüllten `title`, `year`, `plot`, `genres` aber leerer `fsk: ""` (Mediathek-Standard) kompakt eingeklappt bleibt und `#mw-wizard-meta-compact-fsk-missing` zeigt (Klick klappt auf & fokussiert `#mw-wizard-nfo-fsk`), während fehlendes `title`, `year`, `plot` oder `genres` auch im Doku-Modus automatisch aufklappt — und dass ein Umschalten `Doku <-> Film` in Schritt 2 (`setMediaType`) den Einklapp-Zustand sofort passend nachzieht.
- [ ] AK 4: Es prüft, dass ein wegen fehlendem Pflichtfeld automatisch geöffneter Editor weder beim Eintippen des fehlenden Feldes noch durch verspätetes `/api/scan-project` (`ensureLocalProjectMetadataForStep2`) oder `setProjectContext()` zuschnappt, während ein erfolgreicher Retry (`#mw-wizard-retry-btn`) nach vorherigem Ladefehler mit nun vollständigen Daten sauber in die Kompaktansicht einklappt.
- [ ] AK 5: Es prüft, dass `?v=176` synchron über alle 9 statischen Produktionsdateien gesetzt ist (`0` `?v=174`-/`?v=175`-Reste unter `gui/static/`, `utilities.css?v=1` unverändert), `roadmap_135_inbox_group_jobs.test.js` dynamisch `getStaticAssetVersion()` nutzt, `nfo_editor.js <= 1073` Zeilen (`1070`) sowie das 7-Dateien-Budget `<= 7105` eingehalten sind und `ROADMAP.md` (`## 134.`) sowohl den bisherigen `?v=174`- als auch den neuen `?v=176`-Nachzug dokumentiert.
