Modus: beratung
Stresstest: ja

## 1. Auftrag, Rolle & strikte Leitplanken

Bitte führe eine fokussierte Vorab-Beratung (`Modus: beratung` mit `Stresstest: ja` als anonymisiertem Welle-2-Pre-Mortem durch `advocatus`) zum Thema **„Warteschlangen-UI entrümpeln & schärfen: So viel Information wie nötig, aber aufgeräumt“** durch.

- **Zu konsultierende Subagenten:** `produktberater`, `grafiker`, `advocatus`, `scout` (anschließend Welle-2-Stresstest der anonymisierten Top-Vorschläge `Vorschlag A` / `Vorschlag B` durch `advocatus`).
- **VERBOTEN im Headless-Lauf:** Rufe **niemals** `rechercheur` (`webfetch: ask` führt unter `stdin=DEVNULL` zu `auto-reject` / Exit 7) und **niemals** `repo-operator` oder `pr-operator` auf!
- **Pfad-Disziplin (wichtig gegen `AUTO_REJECT`):** Arbeite und lies **ausschließlich** innerhalb dieses Projekt-Worktrees:
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity`
  Greife auf keinerlei Pfade außerhalb dieses Verzeichnisses zu!
- **Optionale Projektdateien (expliziter Ist-Status — NICHT danach suchen!):**
  - `docs/designsprache.md`: **existiert NICHT** im Projekt (maßgeblich für Tokens, 5 Themes und `forced-colors` ist `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/gui/static/style.css`).
  - `docs/ABLAUFPLAN.md`: **existiert NICHT** im Projekt.
- **Kein technisches `briefing.md` & kein Dateipfad-Raten:** Rate keine `Erlaubte Dateien`-Listen oder Testzuschnitte. Den technischen Bauplan schreibt nach eurer Synthese der Host-Agent direkt am Code.

---

## 2. Alex' Original-Anliegen & verifiziertes Faktenpaket (bitte kompakt an alle Subagenten weiterreichen!)

### Alex' Worte & Leitmotiv:
1. *„Das einzige, was ein bisschen blöd ist, ist die UI, weil das so ein bisschen in die Benennung der Sachen reingeht, also hier abgeschlossen, Hauptspur fertig, Upload-Läufe und so weiter.“*
2. *„Vielleicht können wir auch alle, die auf einen Upload warten, beim sekundären Speicherziel gruppieren. Da steht jetzt ja auch ‚1 wartend · 1 aktiv‘, und da kann man ja vielleicht einfach das so machen, dass man das vielleicht aufklappen kann, die, die warten, damit man das dann sehen kann.“*
3. *„Vielleicht könnte man auch statt diesem grünen ‚Hauptspur fertig‘ etc. irgendwie so einen Haken oder sowas an die Seite setzen, der dann einfach gelb irgendwie noch wartend ist oder sowas. Grün ist vollständig fertig, und die, die sekundären Upload haben, kriegen irgendwas dazwischen oder so. Und rot wäre abgebrochen oder was auch immer.“*
4. *„Lass uns das dann alles mal ins Kreativteam geben; Ziel ist: so viel Informationen wie nötig, aber auch aufgeräumt.“*

### Bereitgestellter PII-freier Ist-Screenshot & Markt-/UX-Dossier (unbedingt an `grafiker`, `produktberater`, `scout`, `advocatus` übergeben!):
- **Echter Ist-Screenshot des `#queue-panel` (`400 px` Slide-out-Drawer):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/screenshots/01-queue-panel-ist.png`
  *(Zeigt live 3 Karten untereinander: Karte 1 wartender Sekundär-Upload mit dreifach redundanter „Hauptspur fertig“-Beschriftung + 4-Boxen-Pipeline; Karte 2 aktiver Cloud-Upload mit hart abgeschnittenem Titel `(2HAUPTSPUR FERTIG · UPLOAD LÄUFT` und auf `0 px` zerquetschtem Icon links; Karte 3 abgeschlossener Film mit `FrABGESCHLOSSEN` und ebenfalls zerquetschtem Icon.)*
- **Vorab-Dossier (Markt-Referenzen, WCAG 1.4.1/1.4.11, 5-Theme-Kontrastfallen, Lizenzen):**
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/marktrecherche.md`

### Verifizierte Code-Stellen im Worktree (nur falls gezielte Stichproben nötig sind — kein flächiges Repo-Crawling!):
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/gui/static/index.html` (Zeilen `2204–2218`: `#queue-panel` mit `#btn-clear-queue`, `#queue-secondary-bar` und `#queue-list`).
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/gui/static/js/secondary_queue_ui.js` (Zeilen `165–394`: `computeQueueBadgeState`, `buildSecondaryQueueCardPresentation`, `renderQueueSecondaryBar`).
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/gui/static/app.js` (Zeilen `11550–11963`: `renderQueue()`, 2-Sekunden-Polling via `pollQueue()`, Karten-HTML in Zeilen `11910–11925`, Pipeline-Kacheln in Zeilen `11756–11865`, Aktionsbuttons `Jetzt hochladen` / `Pausieren` / `Fortsetzen` / `Abbrechen` / `Upload wiederholen` / `Task wiederholen`).
- `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/gui/static/style.css` (Zeilen `1–190`: 5 Themes `deep-space`, `nordic-slate`, `amber-warmth`, `apple-black`, `superfood-light`; Zeilen `2515–2565`: `#queue-panel` `width: 400px` & `.queue-card`; Zeilen `7108–7315`: `.mw-queue-secondary-bar` & `@media (forced-colors: active)`).

---

## 3. Konkrete Beratungs- & Designfragen an die 4 Rollen

1. **Informations-Hierarchie pro Karte („So viel wie nötig, aber aufgeräumt“):**
   - Welche Informationen braucht man in den verschiedenen Phasen (**Hauptspur aktiv**, **Hauptspur wartet**, **Sekundär-Upload aktiv**, **Sekundär-Upload wartet/pausiert**, **Fehler / Anmeldung nötig**, **Abgeschlossen**, **Abgebrochen**) *wirklich* auf den ersten Blick — und welcher heutige Ballast (doppelte Statussätze, 100-%-Fortschrittsbalken bei längst fertigen Filmen, großer 4-Kasten-Pipeline-Block bei bereits abgeschlossenen oder nur noch auf Cloud wartenden Filmen?) kann entfallen oder verschlankt werden, ohne Diagnose-Klarheit zu verlieren?
2. **Gruppierung & Einklapp-Mechanik für wartende Sekundär-Uploads:**
   - Wo sitzt die aufklappbare Gruppe am natürlichsten und ruhigsten: **(A)** direkt integriert/angedockt an die obere `#queue-secondary-bar` (*„1 wartend · 1 aktiv“* wird zum Aufklapp-Trigger), **(B)** als eigene Sammel-Karte in `#queue-list`, oder **(C)** ein noch besserer/einfacherer Weg (was ist z. B. auch mit einer Serie aus 10 fertigen Karten unten in der Liste)?
   - Welche Zustände dürfen **niemals** eingeklappt verschwinden (z. B. `uploading_secondary`, `auth_required`, `error`, aktive Hauptspur)? Wie verhält sich der Aufklapp-Zustand bei laufendem 2-Sekunden-Polling (`pollQueue()`), Tastatur-Fokus und wenn der letzte wartende Upload anläuft (`waitingCount -> 0`)?
3. **Semantisches Status-Abzeichen (Farbe + Form) rechts neben dem Titel:**
   - Wie gestalten wir das seitliche Status-Abzeichen so, dass (a) Filmtitel maximale Breite mit sauberem `…`-Ellipsis haben, (b) Alex' Farblogik (Grün = komplett fertig, Gelb/Amber = Zwischenzustand / NAS fertig & Sekundär-Upload offen/pausiert, Blau = aktiv, Grau = noch gar nicht gestartet, Rot = Fehler — und wie unterscheiden wir *bewusst vom Nutzer abgebrochen* von *echtem Fehler/Crash*?) sofort intuitiv lesbar ist und (c) WCAG 1.4.1 / 1.4.11 in **allen 5 Themes** (insb. `superfood-light` und `amber-warmth`) sowie `forced-colors` erfüllt wird?
   - `grafiker`: Bitte konkrete HTML/CSS-Struktur-Skizzen für die aufgeräumten Kartentypen + die eingeklappte/aufgeklappte Wartegruppe liefern.
4. **Alltags-Fallen, Tag-2-Betrieb & kreative Quick Wins (`advocatus` + `scout` + `produktberater`):**
   - Was passiert bei `#btn-clear-queue` (*„Leeren“*) — leert der Button versehentlich oder erwartungskonform nur fertige/abgebrochene Einträge, und ist das bei eingeklappten Wartenden klar?
   - Welche kleinen Quick Wins mit hohem Hebel passen direkt in diesen Schnitt, und was gehört strikt als spätere Idee in die `ROADMAP` (kein Scope-Bloat)?

Bitte ermutige alle Rollen ausdrücklich, offene Fragen, Unsicherheiten und konkrete Code-Prüfaufträge für den Bauplan klar auszusprechen, statt irgendetwas zu raten!

---

## 4. Zielartefakt & Formatvorgaben

- Schreibe **ausschließlich** die Datei:
  `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/synthese.md`
  *(WICHTIG: Tippe KEINE `<rolle>.md`-Dateien manuell per Write/Edit ab — der Wrapper `opencode-guarded-run.py --extract-raw-dir` extrahiert `produktberater.md`, `grafiker.md`, `advocatus.md` und `scout.md` vollautomatisch und ungekürzt!)*
- Nur falls mindestens eine Rolle unter `Offener Informationsbedarf` zwingend fehlende Fakten anfordert, ohne die eine Empfehlung blind geraten wäre, schreibe stattdessen ausschließlich `/Users/alex/Documents/Medienwerkzeug/.worktrees/feat-roadmap-138-queue-ui-clarity/docs/sessions/2027-01-02-warteschlange-ui-klarheit/informationsbedarf.md` (`## A.` / `## B.` mit `[<rolle>]`) und stoppe.
- Pflichtbestandteile von `synthese.md`:
  1. Kernthesen klar zugeordnet je Rolle (`[produktberater]`, `[grafiker]`, `[advocatus]`, `[scout]` inkl. Welle-2-Stresstest).
  2. Einigkeit & **Dissens-Pflicht** (abweichende Meinungen / verworfene Varianten mit Begründung).
  3. `## Offene Fragen & Prüfhinweise für den Bauplan` zweigeteilt in:
     - `(a) Richtungs- & Entscheidungsfragen an Alex` (maximal 2–4 priorisierte Kern-Entscheidungen, falls echte Geschmacks-/Scope-Weichen offen sind)
     - `(b) Prüf- & Achtungs-Aufträge für den Host-Agenten am echten Code`
  4. Lizenz- & Referenzhinweise (Lucide ISC, Referenzmuster).
  5. **Executive Recommendation** (1. Empfehlung, 2. Kurzbegründung, 3. Trade-off/Risiko, 4. Alex-Entscheidung) — triff keine Entscheidung stellvertretend für Alex.
