# Chancen- & Produkt-Rückkanal — `ROADMAP #114` Heuristik-Stufe (nach Gate A2 E1+E2 `APPROVED`)

> Modus: `chancen` (rein beratend, keine technische Code-Abnahme). Konsultiert: `scout`, `produktberater`, `grafiker`.
> Ungekürzte Rohoutputs: `rueckkanal-scout.md`, `rueckkanal-produktberater.md`, `rueckkanal-grafiker.md` (derselbe Ordner).
> Grundlage: abgenommener Plan `briefing.md` (status: approved) + gebauter Stand `origin/main..HEAD` (725/725 Backend- + 399/399 Frontend-Tests grün, Cache-Busting `?v=149`).
> Hinweis: `docs/designsprache.md` existiert in diesem Worktree NICHT — `[grafiker]` hat die Designsprache direkt aus `style.css`/`index.html`/`nfo_editor.js` abgeleitet; Konsistenz-Aussagen sind ohne normative Vorlage zu lesen.
> Alle Findings sind Beobachtungs- und Handtest-Hinweise, keine Abnahme-Befunde; Entscheidungen liegen bei Alex.

## 1. Stolpersteine für Alltag & Handtest (falls aufgefallen)

**Bedien-/Beschriftungs-Brüche:**

- **Mehrdeutiger Zähler im Button `Schlagwörter & Zuordnung (N)…`** — `[produktberater]` und `[grafiker]` unabhängig voneinander: Die Logik ist `N = nK > 0 ? nK : nM` (`nfo_editor.js:2818`). Stehen nur Sammlungs-Treffer (nM) aber keine unzugeordneten Tags (nK) bereit, zählt der Button Treffer, beschriftet sich aber mit „Schlagwörter". Erwartung vor dem Klick ist nicht erkennbar. Handtest: alle 4 Kombinationen (nK/nM je 0/>0) durchspielen.
- **Vorschlags-Panel im Sammlungs-Editor ist beim Neuanlegen standardmäßig zu** — `[produktberater]`: `nfo_editor.js:1522` öffnet das `<details>`-Panel „Automatische Vorschlags-Tags & Begleitworte" nur, wenn bereits Regeln existieren; bei einer brandneuen Sammlung bleibt der 1-Klick-Lerneffekt unsichtbar. **Dissens:** `[grafiker]` hält genau dieses Zugeklappt-Sein für konsistent mit dem Status „Power-User-Feature, das den Standard-Flow nicht dominieren darf" (siehe Abschnitt 2, Quick Win 2).
- **Empty-Dialog ohne Flucht** — `[grafiker]`: Sind alle 4 Stufen leer, zeigt das Fenster vier „Keine …"-Zeilen übereinander („Wofür habe ich das geöffnet?"); der Picker versteckt in derselben Lage die ganze Zeile — der Dialog kennt diese Zurückhaltung nicht.
- **Kontext-Zeile im Schlagwort-Fenster zeigt nur Titel ODER Dateiname** — `[produktberater]`: `nfo_editor.js:2684`; gerade bei „Sonntagsmärchen - Die Sterntaler" wäre beides nötig, um den Stufe-1-Treffer nachvollziehbar zu machen.

**Rückmeldungs-/Feedback-Lücken:**

- **Kein Loading-Indikator für `refreshMatch()` im Dialog-Body** — `[grafiker]`: Nach einer Zuweisung sieht der Nutzer bei langsamer Antwort kurz alte Stufen; nur der Status-Text trägt das Feedback.
- **Kein visueller Übergang, wenn eine gestrichelte Vorschlags-Pille übernommen wird** (dashed → solid ohne Echo) — `[grafiker]`; korrespondiert mit `[produktberater]`' Beobachtung, dass das Hochrücken in Stufe 1 nach Tag-Zuordnung „subtil" wirkt.
- **Pillen-Entfernen-`×` im Editor hat keine eigene Hover-Fläche** — `[grafiker]`: auf dunklen Themes mit blassen Pillen könnte die Remove-Affordanz untergehen (superfood-light vermutlich ok).
- **Keine Transparenz, ob eine Sammlung im Katalog-Automatik-Modus (`rules_configured == False`) läuft** — `[scout]` (O1) und `[grafiker]` (Badge-Idee) analog: Der Nutzer kann nicht erkennen, *warum* eine Sammlung im Kaltstart-Fallback bestimmte Tags vorschlägt; ein „Automatik/Regeln"-Status-Signal fehlt im Verwalten- und im Schlagwort-Dialog.

**Zustands-/Fokus-Kanten:**

- **Stale-Dialog bei Kontextwechsel** — `[grafiker]`: Ist das Schlagwort-Fenster offen und wechselt der Picker den Titel, prüft `isCur()` nur die Generation, schließt aber nicht — veraltete Stufen bleiben bis zum manuellen Schließen sichtbar.
- **Dialog-Fokus landet auf dem ×-Close-Button** (nativer `<dialog>`-Default, kein `autofocus`) — `[grafiker]`: für Screen-Reader funktional, für Power-User unergonomisch.
- **Mobile-Enge bei ~360px** — `[grafiker]`: 94vw-Dialog + Tier-Titel + zwei Buttons + Dropdown pro Zeile können brechen; Handtest auf Telefonbreite, besonders mit geöffnetem `mw-keywords-map-panel`.
- **Superfood-light-Signalstärke** — `[grafiker]`: dort ist der Vorschlags-Rand akzentfarbig (`--primary`) statt gedeckt (`--text-muted`); „gestrichelt = leiser Vorschlag" wirkt im hellen Theme lauter als in den vier dunklen — vertretbar, aber im Handtest gegen die durchgezogenen aktiv-Chips prüfen, ob die Semantik „Vorschlag < aktiv" kippt.

**Funktionale Prüfkante für den Handtest (kein Raten, Bitte verifizieren):**

- **`rules_configured` beim „+ Neue Sammlung…"-Pfad** — `[produktberater]` (offene Frage 1): Wird beim Anlegen einer Sammlung MIT vorbelegtem Tag über `POST /api/collections` das Flag automatisch auf `true` gesetzt? Wenn nein, läuft die frisch gelernte Sammlung trotz gespeicherter Tags im Katalog-Fallback — genau der Lernmoment würde sich nicht verfestigen. *Bitte am echten Code prüfen (`collections.py` Create-Pfad), bevor Quick Wins geplant werden.*
- **Präfix-Isolation im Queue-Modus** — `[produktberater]` (offene Frage 5): `detectedCollectionPrefix` wird pro Queue-Entry mitgeführt (`film_wizard.js:1686–1688`) — mit 2+ Queue-Items testen, dass ein Sendeplatz-Präfix nicht auf Folge-Items „leckt".
- **`de_hint`-Abdeckung** — `[produktberater]`: Bei Filmen mit 15+ TMDb-Tags könnten viele „nackte" englische Tags ohne deutschen Hinweis erscheinen; im Alltag beobachten, bevor die Hint-Liste wächst.

**Noch kein Bruch, aber beobachten:** Mehrfach-Zuordnung bleibt Einzelklick-Workflow (5 Tags = 5× Dropdown + Zuordnen) — `[produktberater]`: bei Alex' typischen 1–3 Tags pro Film aktuell kein Problem; erst reagieren, wenn sich im Alltag 5+ Tags pro Film häufen.

## 2. Kleine Abrundungen mit sofort hohem Hebel (Quick Wins)

**Quick Win 1 — Button-Zähler entschärfen.** Zusammengeführter Top-Fund beider Rollen (`[produktberater]` QW2, `[grafiker]` QW2, `[scout]` implizit via O1). Optionen: (a) Zahl ganz weglassen — der Button erscheint ohnehin nur bei Treffer/Tag-Grundlage; (b) aufschlüsseln („3 Treffer · 12 Tags"); (c) nur Tooltip/`title` ergänzen. **Empfehlung: (a) weglassen** — ein Zeilen-Aufwand, beseitigt die Mehrdeutigkeit vollständig; (b) ist die Alternative, falls Alex die Größenordnung vor dem Klick behalten will. *Entscheidungspunkt: (a) oder (b).*

**Quick Win 2 — Vorschlags-Panel beim Neuanlegen öffnen — nach Alex' Geschmacksurteil.** `[produktberater]` drängt dazu (Entdeckbarkeit des Kern-Features, 1 Zeile `openByDefault`); `[grafiker]` warnt (Panel soll den Standard-Flow nicht dominieren). **Empfehlung: beim NEUANLEGEN offen, beim BEARBEITEN ohne Regeln zu** — das ist der Kompromiss beider Positionen (erster Kontakt sichtbar, Alltags-Dialog ruhig). Trade-off: leicht unruhigerer Neuanlegen-Dialog. *Entscheidungspunkt: Kompromiss, durchgehend offen, oder alles zu wie heute.*

**Quick Win 3 — „Das System hat gelernt"-Moment sichtbar machen.** Bündelt `[produktberater]` QW3 + `[grafiker]` QW1/QW3/Blinder Fleck 3: (i) kurze CSS-only-Hervorhebung (highlight-fade ~1–1,5 s) auf der Zeile, die nach einer Tag-Zuordnung in Stufe 1 hochrückt; (ii) dezenten Loading-Zustand für `refreshMatch()` im Dialog; (iii) bei vier leeren Stufen EINEN gebündelten Empty-State mit Handlungsempfehlung statt vier „Keine …"-Zeilen. **Empfehlung: alle drei als ein Mini-Frontend-Schritt** (nur `nfo_editor.js`/`style.css`, keine neuen Module, Kontrast-Parser-Invarianten `oklch`/`color-mix`-Verbot beachten). Aufwand klein; Nutzen: der Lerneffekt — Herzstück des Features — wird gefühlt, nicht nur gelesen.

## 3. Spätere Ausbaustufen (ROADMAP-Ideen)

Rein optionale Vorschläge für Alex; nichts beschlossen. KI-Umsetzung ist schnell (Gate-Läufe), **menschlicher Engpass ist Alex' Review-/Sichtzeit** — wo relevant vermerkt.

**Brücke zur KI-Stufe (`#114` Punkt 4–7):**

- **Kanonischer Signalvektor als einzige Schnittstelle** — `[scout]` RS1: `build_signal_vector(metadata, match_result)` jetzt auskopeln (~30 min), damit die KI-Stufe Matcher-Daten ohne Umbau bekommt; Vorschlag liegt in `[scout]` O7 (Felder inkl. `tier`, `matched_via`, `plot_en`, `showcase_prefix`). *Entscheidungspunkt für die KI-Planung: Feldmenge bestätigen/ergänzen (`duration`, `fsk`, `original_language`?).*
- **Ablehnungs-Feedback als Trainingsdaten-Saat** — `[scout]` QW1: Chip-`✕` („diesen Vorschlag nicht mehr", session-lokal) + JSON-Log in `sessionStorage`, später importierbar nach `data/collection_feedback.json` — heute keine Persistenz-Entscheidung nötig. *Dissens-Festhaltung:* Die Synthese hatte persistiertes Ablehnungs-Feedback bewusst auf „später" verschoben (D2) — `[scout]`' Vorziehen ist ein Gegenentwurf, nicht umgesetzter Plan.
- **Review-Kapazität statt Technik als Engpass** — `[scout]` O8: KI-Stufe in Mini-Batches (10 → 50 → 200 Titel) mit je eigenem Alex-Review-Zyklus; bei 500 Titeln ≈ ein Nachmittag Sichtarbeit.
- **Visuelle KI-Vorbereitungen** — `[grafiker]`: fünfte Tier „KI-Vorschläge" mit eigenem Border-Akzent (regelbasiert 1.–4. vs. KI 5.), „Warum dieser Vorschlag?"-Expandable pro Zeile, Confidence-Andeutung im Chip-Hintergrund, Mini-Dashboard im Dialog-Header (löst den Zähler-Quick-Win mittelfristig architectural).
- **Erwartungs-Hinweis bei 0–2 TMDb-Keywords** — `[scout]` O2: Zeile wie „wenige Schlagwörter — spätere KI-Analyse könnte mehr erkennen". *Dissens-Festhaltung:* `[produktberater]` lehnt „KI-Stufe jetzt" grundsätzlich ab (Scope) — ein Hinweis auf eine nicht existierende Funktion könnte Frustration statt Erwartungsmanagement erzeugen. Offene Geschmacksfrage an Alex; Empfehlung: erst mit der KI-Stufe selbst einführen.

**Brücke zu `#117`/`#118` (Emby):**

- **Reihenfolge #117 vor/mit #118** — `[scout]` O5: ohne LockData-Schutz würde der #118-Auto-Import ungeschützte BoxSets importieren, die Embys Scraper verfälscht. Empfehlung: #117 zuerst oder gekoppelt planen. *(Im Scout-Rohoutput steht versehentlich „#118 vor #118"; gemeint ist laut Kontext „#118 vor #117".)*
- **`emby_hints` im #118-Import** — `[scout]` RS2: Emby-`<set>`-Beschreibungen/Tags beim Import als *Vorschläge zum Aktivieren* mitbringen (nicht als Regeln) — Besitzregel aus #118 bleibt gewahrt.
- **`rules_configured == True` ⇒ LockData-Signal in #117** — `[scout]` RS3: kuratierte Sammlungen beim Sync automatisch schützen; logische Konsequenz aus ADR-1.

**Pflege/Aufräum-Ideen (klein, bei nächster Gelegenheit):**

- „Hat Regeln"-Badge im Verwalten-Dialog — `[scout]` QW3 (deckt sich mit `[grafiker]`' Status-Sichtbarkeits-Punkt aus Abschnitt 1).
- Keyboard-Shortcut für das Schlagwort-Fenster — `[scout]` QW4 (~10 Zeilen; erst bauen, wenn Alex den Dialog oft nutzt).
- Stufe 4 standardmäßig eingeklappt („N weitere Schlagwörter zeigen") — `[scout]` V2: Zensur-frei bleibt gewahrt („nichts weg, nur ruhig"); *Spannungsfeld:* die Synthese wollte Stufe 4 bewusst sichtbar-unzensiert — eher Handtest-abwarten.
- NFO-Lockere `15 → 30` erst nach realer Nutzung — `[scout]` V3; Katalog-Doppelpflege `SHOWCASE_PREFIXES`/`TOPICS_DE` vereinheitlichen — `[scout]` V4; „bewusst kein suggest-rules-Cache" als Nicht-Entscheidung dokumentieren — `[scout]` V5.
- Eigene Themen ohne Code-Umlauf via `data/custom_topics.json` — `[scout]` RS5; **neue Abhängigkeit nur als Validierungs-Idee** — siehe Lizenz-/Referenzblock unten.
- Collection-Merge/Dedup und Export/Import der Regel-Felder — `[produktberater]`: später denkbar, aktuell kein Bedarf.

**Bewusst NICHT (Scope-Wächter-Consensus, als verworfene Alternativen dokumentiert):**

- Bulk-/Checkbox-Tag-Zuordnung jetzt — `[produktberater]` verworfen (zweiter Interaktionsmodus weicht 1-Klick-Mentalität auf; erst bei nachgewiesenem Bedarf).
- KI-Stufe, externe Datenbanken (Wikidata/MDBList/Trakt), Dritt-Pakete (`rapidfuzz`, `snowballstemmer`), Sperrlisten, Nutzer-Regex, automatischer Emby-Sync bei Regeländerungen — `[produktberater]` wie bereits in `briefing.md` § 4: bleibt verworfen/zurückgestellt.
- Vorschlags-Pillen beim Neuanlegen *vorab ausgewählt* setzen — `[scout]` QW2: **verworfen als Default**, weil es der Plan-Prämisse „an-/abwählbar, nichts aufgezwungen" (E2-AK3) widerspricht; vertretbar höchstens als opt-in, wenn Alex das Anklicken im Alltag als lästig meldet.
- `rules_configured`-Weiche ganz streichen (Immer-Prellen beim Import) — `[scout]` V1: nur als Refactoring-Kandidat für die KI-Stufe notiert; widerspricht heute ADR-1 (Kaltstart ohne Pflicht-Nacharbeit) und `[produktberater]`' Kernargument („ab dem ersten Film ohne Vorarbeit").

**Abweichung im Scout-Rohoutput:** `[scout]` datiert „ADR-6" — der abgenommene Plan enthält nur ADR-1 bis ADR-4; Aussage inhaltlich trotzdem gegen ADR-3/§ 4 prüfbar gehalten.

**Lizenz- & Referenzpflicht (Compliance):**

- `jsonschema` (Python-Paket) — von `[scout]` RS5 als Validierungs-Hilfe für `data/custom_topics.json` ins Spiel gebracht; **neue Abhängigkeit → nur mit Alex-Go (Klasse B) umsetzbar**. Optionen-Tabelle:

  | Option | Inhalt | Pro | Contra |
  |---|---|---|---|
  | **Eigenbau (empfohlen)** | ~10 Zeilen Validierung (Typen, Längen, Duplikate) in `collection_matcher.py` | 0 neue Abhängigkeiten, wie bisher bei allen #114-Trivialhilfern; triviale Helfer sind laut Hausregeln Eigenbau-Terrain | Eigenlogik pflegen |
  | `jsonschema` | JSON-Schema-Validierung | ausgereift, weit verbreitet | neuer Eintrag in `requirements.txt`, Hash/Lockfile-Pinning, ggf. Gate-A2-Worker-Image nachziehen; Lizenzangabe im Rohoutput („BSD") **vor jeder Nutzung verifizieren** (unklare Lizenz = Blocker) |

  Inhaltliche Empfehlung: **Eigenbau**, da die zu validierende Struktur minimal ist — die Bibliothek lohnt erst, wenn das Schema wächst.
- UI-Referenzen (`[grafiker]`: Apple Music Smart-Playlist-Editor, Notion Filter-Panel, Spotify/Tidal-Filterchips; `briefing.md`: Linear Triage-Chips) — ausschließlich gedächtnisbasierte Interaktionsmuster als Inspiration, **keine** kopierten Designs, Assets, Icons, Fonts oder Screenshots im Vorschlagsmaterial; nichts einzubinden.
- Der gesamte Rückkanal schlägt **keine** neuen Assets/Fonts/Icons/Screenshots vor; `requirements.txt` bleibt bei Befolgung der Empfehlungen unverändert.

**Executive Recommendation (gesamt):** Das Feature trägt im Alltag — die drei Quick Wins (Zähler, Panel-Öffnung, Lern-Feedback) als EINEN kleinen Frontend-Nachzieh-Schritt bündeln (≤ 2 Dateien, Direkt-Fix statt Gate), die funktionalen Prüfkanten (`rules_configured`-Create-Pfad, Queue-Präfix-Isolation) vorher am echten Code verifizieren, und alle #117/#118-/KI-Ideen als ROADMAP-Kandidaten stehen lassen, bis der Handtest Bedarf zeigt.
